import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SIM_DT } from '../../src/config';
import { hyp, rot, wrapAngle } from '../../src/math';
import type { Alliance, Physics, RobotCommand, RobotSpec, RobotState, World } from '../../src/types';
import { DEFAULT_ASSISTS, coerceSpec, type RobotSetup } from '../../src/sim/spawn';
import { moduleFor } from '../../src/games';
import { DEFAULT_BINDINGS, cloneBindings, setActionMode } from '../../src/input/bindings';
import { InputManager } from '../../src/input/input';
import { TUTORIAL_FLOW_S, TUTORIAL_LEAVE_S, TUTORIAL_MIN_HOLD_S, TutorialRunner, type TutorialTick } from '../../src/tutorial/runner';
import { markTutorialSeen, tutorialSeen } from '../../src/tutorial/flag';
import { TUTORIAL_SEEN_KEY } from '../../src/storageKeys';
import { control, driveHint, hintText } from '../../src/tutorial/hints';
import type { Hint, TutorialHintCtx, TutorialSpec, TutorialStep, TutorialTarget } from '../../src/tutorial/types';
import { BIOBUZZ_TUTORIAL } from '../../src/games/biobuzz/tutorial';
import { createBiobuzzWorld } from '../../src/games/biobuzz/spawn';
import { biobuzzStep } from '../../src/games/biobuzz/step';
import { BB_DEFAULT_SPEC } from '../../src/games/biobuzz/robotConfig';
import { BB_PRESETS } from '../../src/games/biobuzz/config';
import { bbCarriesNectar, bbIntakeKindOf, bbLiftOf } from '../../src/games/biobuzz/mechs';
import { bbFlowerInReach, bbHopperCap } from '../../src/games/biobuzz/robot';
import { bbKindOf } from '../../src/games/biobuzz/play';
import { bbParkedNow } from '../../src/games/biobuzz/score';
import { DECODE_TUTORIAL } from '../../src/games/decode/tutorial';
import { createWorld as createDecodeWorld, DEFAULT_SPEC } from '../../src/sim/spawn';
import { step as decodeStep } from '../../src/sim/world';
import { robotInLaunchZone } from '../../src/sim/robot';
import { baseZone } from '../../src/sim/field';
import { wheelContacts } from '../../src/sim/physics';
import type { Check } from './harness';

/**
 * THE TUTORIAL LANE — roadmap item 6's verification.
 *
 * Two halves, and they fail for different reasons:
 *
 *  • THE ENGINE (`src/tutorial/`): the runner's state machine (a success is HELD, a lesson FLOWS,
 *    a rebuild happens under a fade), the per-device flag, the held-input mask, and that every
 *    hint names the PLAYER's bindings rather than the defaults. Pure, fast, no physics.
 *
 *  • THE CONTENT (`src/games/<id>/tutorial.ts`): each game's lesson is DRIVEN END TO END by a
 *    scripted driver in ONE world, the way a player meets it, and every step is also driven from
 *    its OWN stage, the way Skip and Reset reach it. BIOBUZZ under BOTH physics pipelines, both
 *    games for BOTH alliances.
 *
 * ── THE THREE CLAIMS THAT MATTER, AND WHY ALL ARE NEEDED ──────────────────────
 * A step check that only asserted "the predicate went true" would pass for a step that was
 * ALREADY true on the staged world, and that failure is invisible in play: the card flashes
 * past and the player learns nothing. So every step is asserted —
 *
 *    NON-VACUOUS  `done` is FALSE on the freshly staged world;
 *    COMPLETABLE  `done` becomes TRUE within the budget, driven by commands, from its own stage; and
 *    CONTINUOUS   the whole lesson completes in the world step 1 staged, with nothing rebuilt,
 *                 by a driver that reads only the robot's pose and the step's own `target()`.
 *
 * The first one has already earned its place: the SHOOT step's predicate was
 * `contents.length > 0`, and the field stages three NECTAR in every up CELL, so it was true at
 * tick 0 for both alliances. The third is the one the redesign added: a lesson whose steps each
 * work from their own pose can still be impossible as a route (the marker sends the robot through
 * a HIVE, the hopper the collect step fills is too small to tip the cell).
 *
 * ── THE SCRIPTED DRIVER IS NOT A BOT, AND IT FOLLOWS THE MARKER ───────────────
 * `bot.ts`'s policy plays the GAME; a tutorial step asks for one specific thing, and a policy
 * that decided to go and collect POLLEN instead would make a completable step look impossible.
 * So the driver here steers at whatever `target()` marks — which is the claim a player's eyes
 * test: the marker on the field is enough to finish the step. It drives HOLONOMICALLY
 * (`driveY` forward, `driveX` strafe) with the heading held (turning only to put its intake on
 * an element it is collecting), because two of the steps are
 * staged with a mechanism pointed at a FLOWER and a driver that turned toward its target would
 * swing that mechanism off it — which is exactly the bug this lane caught while it was being
 * written. Robot-centric, on purpose: `DEFAULT_ASSISTS` is field-centric, which routes a stick
 * through `viewAngleOf(alliance)`, and the same command would then mean two different things
 * for the two alliances.
 */

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

/** a section heading in the log — the suite is read as a transcript, like smoke.ts */
function section(title: string): void {
  console.log(`\n---- ${title} ${'-'.repeat(Math.max(0, 70 - title.length))}`);
}

function cmd(p: Partial<RobotCommand>): RobotCommand {
  return {
    driveX: 0,
    driveY: 0,
    rotate: 0,
    leftDrive: 0,
    rightDrive: 0,
    intake: false,
    fire: false,
    ...p,
  };
}

/**
 * The tutorial's own robot setup: the player's assists, minus the two that would answer a step
 * FOR the player.
 *
 * `autoIntake` and `autoFire` are off HERE so that what this lane proves is that the step is
 * completable BY DRIVING, which is the claim. Aim assist stays on because it is not switchable at
 * all (`coerceAssists` forces it, `docs/area/ui.md`), so a check that turned it off would be
 * measuring a configuration nobody can play.
 */
function tutorialSetup(alliance: Alliance, spec: RobotSpec): RobotSetup {
  return {
    id: 0,
    alliance,
    spec,
    assists: { ...DEFAULT_ASSISTS, fieldCentric: false, autoIntake: false, autoFire: false },
    startIndex: 0,
  };
}

/** the world the controller builds for a tutorial run: FREE DRIVE, one robot, no bots. */
function tutorialWorld(alliance: Alliance, spec: RobotSpec, physics: Physics): World {
  return createBiobuzzWorld('free', 20260918, [tutorialSetup(alliance, spec)], undefined, physics);
}

function decodeWorld(alliance: Alliance, spec: RobotSpec): World {
  return createDecodeWorld('free', 20260918, [tutorialSetup(alliance, { ...spec })]);
}

/**
 * Hold toward a world point with the HEADING UNCHANGED — see the header.
 *
 * The gain is SCALED BY DISTANCE inside the last two feet. A default build tops out at ~94 in/s,
 * so a flat full-stick pursuit of a target twelve inches away overshoots it and keeps going — in
 * DECODE that walked the robot across the field and into the OPPONENT GATE, which billed a G417
 * MAJOR and made a perfectly completable step look impossible. A driver that arrives is the point.
 */
function toward(r: RobotState, tx: number, ty: number, gain = 1): RobotCommand {
  const dx = tx - r.pos.x;
  const dy = ty - r.pos.y;
  const d = Math.sqrt(dx * dx + dy * dy);
  if (d < 0.4) return cmd({});
  gain *= Math.min(1, Math.max(0.2, d / 24));
  // robot-centric: `driveY` is forward (+x robot) and `driveX` strafes RIGHT (−y robot) —
  // `src/sim/robot.ts`'s own comment on the stick vector.
  const l = rot({ x: dx / d, y: dy / d }, -r.heading);
  return cmd({ driveY: l.x * gain, driveX: -l.y * gain });
}

/** the middle of a marker: a spot's centre, a zone's centre. */
function centreOf(t: TutorialTarget): { x: number; y: number } {
  return t.kind === 'spot' ? { x: t.x, y: t.y } : { x: (t.x0 + t.x1) / 2, y: (t.y0 + t.y1) / 2 };
}

/**
 * THE TWO HIVES STAND IN THE MIDDLE OF THE BIOBUZZ FIELD, and a straight line from the shooting
 * spot to the LOADING ZONE runs through them. A player steers round; a pursuit that does not sat
 * against a base bar for fifteen seconds before it slid off (measured, 2D, blue: park took 23 s).
 * So the driver goes round a keep-out box that covers both structures plus half a chassis, by way
 * of whichever corner makes the shorter trip. Not path planning: one box, four corners.
 */
const KEEP_OUT = { x: 38, y: 34 };
function crossesKeepOut(ax: number, ay: number, bx: number, by: number): boolean {
  for (let i = 1; i < 40; i++) {
    const x = ax + ((bx - ax) * i) / 40;
    const y = ay + ((by - ay) * i) / 40;
    if (Math.abs(x) < KEEP_OUT.x && Math.abs(y) < KEEP_OUT.y) return true;
  }
  return false;
}
function routed(r: RobotState, tx: number, ty: number): { x: number; y: number } {
  const inside = Math.abs(r.pos.x) < KEEP_OUT.x && Math.abs(r.pos.y) < KEEP_OUT.y;
  if (inside || !crossesKeepOut(r.pos.x, r.pos.y, tx, ty)) return { x: tx, y: ty };
  let best: { x: number; y: number } | null = null;
  let bestD = Infinity;
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      const c = { x: sx * (KEEP_OUT.x + 4), y: sy * (KEEP_OUT.y + 4) };
      if (crossesKeepOut(r.pos.x, r.pos.y, c.x, c.y)) continue;
      const d = hyp(c.x - r.pos.x, c.y - r.pos.y) + hyp(tx - c.x, ty - c.y) + (crossesKeepOut(c.x, c.y, tx, ty) ? 200 : 0);
      if (d < bestD) {
        bestD = d;
        best = c;
      }
    }
  }
  return best ?? { x: tx, y: ty };
}

/** a Box-Tube build that can also CARRY a nectar — what the `nectar` step needs, and what no
 *  shipped preset happens to be (they are all single turrets, which feed POLLEN only). */
function boxTubeSpec(): RobotSpec {
  return coerceSpec(
    {
      ...BB_DEFAULT_SPEC,
      bbMech: {
        launcher: { kind: 'dumper', mount: 'back', hoodDeg: 45 },
        lift: { kind: 'vslide', mount: 'front' },
      },
    },
    BB_DEFAULT_SPEC,
    'biobuzz',
  );
}

/** a SIDE-ROLLER build with no Box Tube — the only kind of build the `retrieve` step is offered
 *  to now that nothing is lent, and again not a shipped preset (they are all sweepers). */
function sideRollerSpec(): RobotSpec {
  return coerceSpec(
    { ...BB_DEFAULT_SPEC, bbMech: { launcher: { kind: 'turret', mount: 'center', hoodDeg: 75 }, lift: null, intake: { kind: 'siderollers' } } },
    BB_DEFAULT_SPEC,
    'biobuzz',
  );
}

/**
 * THE BIOBUZZ DRIVER, per tick: steer at the step's own marker, and work the one control the step
 * is about. It knows nothing about where anything is; `target` is its whole map.
 */
function bbPilot(step: TutorialStep, world: World, r: RobotState, target: TutorialTarget | null): RobotCommand {
  if (!target) return cmd({});
  const c = centreOf(target);
  // the two FLOWER steps are staged with a mechanism already pointed at the ring, so they close
  // the last few inches slowly and in a straight line
  if (step.id === 'nectar') return { ...toward(r, c.x, c.y, 0.35), bbPlaceNectar: bbFlowerInReach(world, r) !== null };
  if (step.id === 'retrieve') return { ...toward(r, c.x, c.y, 0.35), intake: true };
  // OUT OF POLLEN WITH SHOTS STILL IN THE AIR: wait and watch them land, as a player does. The
  // marker moves to a loose POLLEN the instant the hopper is dry, and a script that obeyed at once
  // collected a fourth before the third had landed, which reads as a miss when there was none.
  if (step.id === 'shoot' && target.label === 'Pollen' && world.balls.some((b) => b.state.kind === 'flight')) return cmd({});
  const via = routed(r, c.x, c.y);
  const out = toward(r, via.x, via.y);
  // a marker on a POLLEN is a request to collect it, in the collect step and when the shoot step
  // has run the hopper dry
  // NOSE FIRST: the intake is at the front, and in 2D a POLLEN met side-on is pushed along the
  // floor instead of taken. The first run of the row laid ACROSS the approach strafed into the
  // second POLLEN and shoved it and the next one to the far wall (measured: 2 of 3, then 118 s of
  // chasing). A driver turns to face what it is collecting, so the script does.
  if (target.label === 'Pollen') {
    out.intake = true;
    const err = wrapAngle(Math.atan2(c.y - r.pos.y, c.x - r.pos.x) - r.heading);
    out.rotate = Math.max(-1, Math.min(1, err * 2));
    if (Math.abs(err) > 0.5) {
      out.driveX *= 0.3;
      out.driveY *= 0.3;
    }
  }
  // "stop on the marker and hold fire": only once the robot is on it
  else if (step.id === 'shoot' && hyp(c.x - r.pos.x, c.y - r.pos.y) < 4) out.fire = true;
  return out;
}

/**
 * THE DECODE DRIVER. Same rule, one difference: DECODE's intake takes at its front mouth only, so
 * a marker on an ARTIFACT is driven at NOSE FIRST (the turn is the robot's own, a marker cannot
 * say it). Fire is held only while the marker is the GOAL, which the step shows exactly when the
 * robot is in a launch zone with something to launch — so the script cannot launch illegally.
 */
function decodePilot(r: RobotState, target: TutorialTarget | null): RobotCommand {
  if (!target) return cmd({});
  if (target.label === 'Your goal') return cmd({ fire: true });
  const c = centreOf(target);
  const out = toward(r, c.x, c.y);
  if (target.label === 'Artifact') {
    const err = wrapAngle(Math.atan2(c.y - r.pos.y, c.x - r.pos.x) - r.heading);
    out.rotate = Math.max(-1, Math.min(1, err * 2));
    if (Math.abs(err) > 0.5) {
      out.driveX *= 0.3;
      out.driveY *= 0.3;
    }
    out.intake = true;
  }
  return out;
}

/** how many POLLEN robot 0 is carrying. */
function heldPollen(w: World): number {
  return w.balls.filter((b) => b.state.kind === 'held' && b.state.robot === 0 && bbKindOf(b) === 'pollen').length;
}

/** how many POLLEN are in the alliance's HIVE right now. */
function hivePollen(w: World, a: Alliance): number {
  const kind = new Map(w.balls.map((b) => [b.id, bbKindOf(b)] as const));
  return (w.biobuzz?.hives[a].contents ?? []).filter((id) => kind.get(id) === 'pollen').length;
}

/** what one continuous run did, step by step. */
interface LessonLog {
  /** ids in the order they latched */
  latched: string[];
  /** sim ticks each step was ACTIVE for before it latched */
  activeTicks: Record<string, number>;
  /** every distinct value `progress().have` took while its step was active, in order */
  tally: Record<string, number[]>;
  /** what each `advance()` answered */
  advances: { more: boolean; rebuild: boolean }[];
  /** `tick` said 'advance' on its own (the flow pace), by step id */
  flowed: string[];
  finished: boolean;
  ticks: number;
  /** BIOBUZZ: launches, POLLEN the script had to go back for before the third landed, and the most
   *  POLLEN the cell ever held */
  shots: number;
  recollected: number;
  maxHive: number;
  /** ticks a step's tally read below its need AFTER having reached it, by step id */
  fellBack: Record<string, number>;
  ballsStart: number;
  ballsEnd: number;
}

/**
 * DRIVE A WHOLE LESSON IN ONE WORLD, exactly as `GameController` does it: step, `tick`, and on
 * `'advance'` call `advance()`. `pressNext` is the player's Next: pressed every tick it is
 * offered, or never (the flow pace alone) except on the last step, which only Next ends.
 *
 * ⚠️ IT NEVER REBUILDS. If `advance()` asks for a rebuild the run stops there and says so: the
 * claim under test is that a lesson is one staged world.
 */
function runLesson(
  spec: TutorialSpec,
  robotSpec: RobotSpec,
  w: World,
  stepWorld: (w: World, c: RobotCommand) => void,
  pilot: (step: TutorialStep, w: World, r: RobotState, t: TutorialTarget | null) => RobotCommand,
  pressNext: boolean,
  budgetS: number,
): LessonLog {
  const runner = new TutorialRunner(spec, robotSpec);
  runner.stage(w, 0);
  const a = w.robots[0]!.alliance;
  const log: LessonLog = {
    latched: [], activeTicks: {}, tally: {}, advances: [], flowed: [], finished: false, ticks: 0,
    shots: 0, recollected: 0, maxHive: 0, fellBack: {}, ballsStart: w.balls.length, ballsEnd: 0,
  };
  const bb = !!w.biobuzz;
  let prevHeld = bb ? heldPollen(w) : 0;
  const reached = new Set<string>();
  const limit = Math.round(budgetS / SIM_DT);
  for (let t = 0; t < limit && !runner.isFinished; t++) {
    const step = runner.step!;
    const r = w.robots[0]!;
    const c = pilot(step, w, r, runner.target(w, 0));
    stepWorld(w, c);
    log.ticks = t + 1;
    const active = runner.phase === 'active';
    if (active) log.activeTicks[step.id] = (log.activeTicks[step.id] ?? 0) + 1;
    if (bb) {
      const h = heldPollen(w);
      const hive = hivePollen(w, a);
      if (h < prevHeld && c.fire) log.shots += prevHeld - h;
      if (h > prevHeld && step.id === 'shoot' && log.maxHive < 3) log.recollected += h - prevHeld;
      prevHeld = h;
      log.maxHive = Math.max(log.maxHive, hive);
    }
    // the tally AS THE CARD SHOWS IT (`view`), which may keep a best the raw count gives back
    const p = active ? runner.view(LOG_CTX, w, 0).progress : null;
    if (p) {
      const seen = (log.tally[step.id] ??= []);
      if (seen[seen.length - 1] !== p.have) seen.push(p.have);
      if (p.have >= p.need) reached.add(step.id);
      else if (reached.has(step.id)) log.fellBack[step.id] = (log.fellBack[step.id] ?? 0) + 1;
    }
    const ev = runner.tick(w, 0);
    if (ev === 'success') log.latched.push(step.id);
    let move = ev === 'advance';
    if (move) log.flowed.push(step.id);
    const last = runner.index === runner.steps.length - 1;
    if (!move && runner.phase === 'success' && (pressNext || last) && runner.next()) move = true;
    if (move) {
      const res = runner.advance(false);
      log.advances.push(res);
      if (res.rebuild) break;
    }
  }
  log.finished = runner.isFinished;
  log.ballsEnd = w.balls.length;
  return log;
}

/** seconds of scripted driving a step gets from its OWN stage. The slowest is BIOBUZZ's shoot
 *  step under 3D (6.0 s: the see-saw takes its time to go over), so this is 2× headroom — enough
 *  that a real regression fails rather than a slow tick. */
const BUDGET_S = 12;

/** the device a lesson log reads the card on: a keyboard with the default map. */
const LOG_CTX: TutorialHintCtx = { bindings: DEFAULT_BINDINGS, gamepad: false, touch: false };

const secs = (ticks: number): string => `${(ticks * SIM_DT).toFixed(2)}s`;
const words = (s: string): number => s.trim().split(/\s+/).filter(Boolean).length;

export function tutorialChecks(check: Check): void {
  const kb: TutorialHintCtx = { bindings: DEFAULT_BINDINGS, gamepad: false, touch: false };
  const pad: TutorialHintCtx = { bindings: DEFAULT_BINDINGS, gamepad: true, touch: false };
  const touch: TutorialHintCtx = { bindings: DEFAULT_BINDINGS, gamepad: false, touch: true };

  // ═══════════════════════════════════════════════════════════════════════════
  section('the seam: which games offer a tutorial');
  // ═══════════════════════════════════════════════════════════════════════════
  {
    const bb = moduleFor('biobuzz').tutorial;
    check('BIOBUZZ registers a tutorial on its module', !!bb);
    check("…and it declares itself BIOBUZZ's", bb?.game === 'biobuzz', String(bb?.game));
    // Chain Reaction has none and is not expected to; DECODE's is asserted by name so that
    // ADDING one cannot silently go unchecked, and REMOVING one is visible here.
    check(
      'Chain Reaction offers no tutorial (nothing is registered for it)',
      moduleFor('chain').tutorial === undefined,
    );
    const dec = moduleFor('decode').tutorial;
    check(
      `DECODE: ${dec ? `a tutorial with ${dec.steps.length} steps` : 'none registered'}`,
      dec === undefined || (dec.game === 'decode' && dec.steps.length > 0),
      dec ? dec.steps.map((s) => s.id).join(',') : '',
    );
  }

  // ═══════════════════════════════════════════════════════════════════════════
  section('the engine: the runner state machine');
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // SYNTHETIC STEPS, so each transition is driven by a flag this block owns rather than by
  // physics: the content sections below prove the real lessons, this one proves the machine.
  const HOLD = Math.round(TUTORIAL_MIN_HOLD_S / SIM_DT);
  const FLOW = Math.round(TUTORIAL_FLOW_S / SIM_DT);
  const LEAVE = Math.round(TUTORIAL_LEAVE_S / SIM_DT);
  const dummy = tutorialWorld('blue', BB_DEFAULT_SPEC, '2d');
  /** a spec of synthetic steps: `flags[id]` is the predicate, `reads[id]` counts its evaluations */
  const synth = (
    defs: (Partial<TutorialStep> & { id: string })[],
    extra: Partial<TutorialSpec> = {},
  ): { spec: TutorialSpec; flags: Record<string, boolean>; reads: Record<string, number> } => {
    const flags: Record<string, boolean> = {};
    const reads: Record<string, number> = {};
    const steps: TutorialStep[] = defs.map((d) => ({
      title: `Step ${d.id}`,
      hint: () => ['Do it.'],
      done: () => {
        reads[d.id] = (reads[d.id] ?? 0) + 1;
        return flags[d.id] === true;
      },
      ...d,
    }));
    return { spec: { game: 'biobuzz', steps, ...extra }, flags, reads };
  };
  const tickN = (runner: TutorialRunner, n: number): TutorialTick[] => {
    const out: TutorialTick[] = [];
    for (let i = 0; i < n; i++) out.push(runner.tick(dummy, 0));
    return out;
  };
  {
    check(
      'runner: the three paces are whole ticks and in order (hold < flow, and the fade outlasts one 10 Hz poll)',
      HOLD > 0 && HOLD < FLOW && LEAVE >= Math.round(0.1 / SIM_DT) + 1,
      `hold ${HOLD}, flow ${FLOW}, leave ${LEAVE} ticks`,
    );
  }
  {
    // ── THE REAL STEP LIST: numbering, and the finished card ──
    const runner = new TutorialRunner(BIOBUZZ_TUTORIAL, BB_DEFAULT_SPEC);
    const n = runner.steps.length;
    check('runner: the step list is non-empty for the default build', n > 0, `${n} steps`);
    check('runner: it starts on step 0, active, not finished', runner.index === 0 && !runner.isFinished && runner.phase === 'active');
    const v0 = runner.view(kb);
    check('runner: the view numbers the ACTIVE steps', v0.count === n && v0.index === 0, `${v0.index + 1}/${v0.count}`);
    check('runner: the view carries the step id and a composed hint', v0.id === runner.steps[0].id && v0.hint.length > 0);
    // SKIP every step. `advance` answers an object now, so the old `while (runner.advance())`
    // walk never ends: the loop is bounded by the step count and reads `more`.
    const answers: { more: boolean; rebuild: boolean }[] = [];
    for (let i = 0; i < n + 2 && !runner.isFinished; i++) answers.push(runner.advance(true));
    check('runner: skipping walks every step and then reports finished', answers.length === n && runner.isFinished, `${answers.length} skips of ${n}`);
    check(
      'runner: a SKIP always asks for a rebuild, even into a step that would have continued',
      answers.slice(0, -1).every((x) => x.more && x.rebuild) && runner.steps.slice(1).some((s) => s.continues === true),
      answers.map((x) => (x.rebuild ? 'R' : '-')).join(''),
    );
    check('runner: …except the skip that FINISHES, which asks for none (the player stays where they are)', answers[n - 1]?.more === false && answers[n - 1]?.rebuild === false);
    const vEnd = runner.view(kb, dummy, 0);
    check('runner: the finished view says so and holds a sign-off line', vEnd.finished && vEnd.phase === 'finished' && vEnd.hint.length > 0, vEnd.title);
    // 12-16: the card's eyebrow says "Tutorial complete", so the title is the NEXT ACTION, not a
    // second way of saying it, and the hint carries no dash appositive or reassurance.
    check('runner: the finished title points at Solo Practice rather than repeating "complete"', /Solo practice/i.test(vEnd.title) && !/complete/i.test(vEnd.title), vEnd.title);
    check('runner: the finished hint has no dash', !/[—–]/.test(hintText(vEnd.hint)), hintText(vEnd.hint));
    check(
      'runner: the finished view offers nothing to continue, mark, tally, coach or pulse',
      !vEnd.canContinue && vEnd.nextKey === null && vEnd.progress === null && vEnd.coach === null && vEnd.touchCue === null && vEnd.why === '' && !vEnd.stuck,
    );
    check('runner: the finished view carries the recap lines', vEnd.recap.length > 0 && vEnd.recap === BIOBUZZ_TUTORIAL.recap, `${vEnd.recap.length} lines`);
    const past = runner.advance();
    check('runner: advance() past the end stays finished rather than throwing', past.more === false && past.rebuild === false && runner.isFinished);
    check('runner: tick(), next() and target() are inert once finished', runner.tick(dummy, 0) === null && runner.next() === false && runner.target(dummy, 0) === null);
    // STAGING IS A NO-OP ONCE FINISHED — this is what makes the world after the last step an
    // ordinary free drive rather than one more staged step.
    const w = tutorialWorld('blue', BB_DEFAULT_SPEC, '2d');
    const before = JSON.stringify(w);
    runner.stage(w, 0);
    check('runner: stage() on a finished tutorial changes nothing', JSON.stringify(w) === before);
  }
  {
    // ── THE LATCH: 'success' exactly once, and the predicate is never read again ──
    const { spec, flags, reads } = synth([{ id: 'a', why: 'Because.' }, { id: 'b' }]);
    const runner = new TutorialRunner(spec, BB_DEFAULT_SPEC);
    runner.stage(dummy, 0);
    const idle = tickN(runner, 20);
    check('latch: tick() answers null while the predicate is false', idle.every((e) => e === null) && runner.phase === 'active');
    flags.a = true;
    const first = runner.tick(dummy, 0);
    check("latch: the tick the predicate goes true answers 'success'", first === 'success' && runner.phase === 'success', String(first));
    const readsAtLatch = reads.a;
    flags.a = false; // the thing it watched for is tidied away (a tipped cell is emptied)
    const after = tickN(runner, 600);
    check("latch: 'success' is answered exactly once", after.every((e) => e !== 'success'), `${after.filter((e) => e === 'success').length} more`);
    check('latch: done() is not read again once latched', reads.a === readsAtLatch, `${reads.a - readsAtLatch} reads after the latch`);
    check('latch: a predicate that goes false again does not un-complete the step', runner.phase === 'success' && runner.index === 0);
    check('latch: the same step is still the current one (nothing moved on by itself)', runner.step?.id === 'a');
  }
  {
    // ── NEXT is refused until the success has been seen ──
    const { spec, flags } = synth([{ id: 'a', why: 'Because.' }, { id: 'b' }]);
    const runner = new TutorialRunner(spec, BB_DEFAULT_SPEC);
    runner.stage(dummy, 0);
    check('next: refused while the step is still active', runner.next() === false && runner.phase === 'active');
    flags.a = true;
    runner.tick(dummy, 0);
    check('next: refused on the tick of the latch (the press that finished the step cannot dismiss it)', runner.next() === false && runner.phase === 'success' && !runner.view(kb, dummy, 0).canContinue);
    tickN(runner, HOLD - 1);
    check(`next: still refused one tick short of ${TUTORIAL_MIN_HOLD_S}s`, runner.next() === false && runner.phase === 'success' && !runner.view(kb, dummy, 0).canContinue, `${HOLD - 1} ticks held`);
    tickN(runner, 1);
    check(`next: the view offers Continue at ${TUTORIAL_MIN_HOLD_S}s`, runner.view(kb, dummy, 0).canContinue, `${HOLD} ticks held`);
    // ── a step whose successor needs a NEW world: Next starts the fade, tick ends it ──
    const took = runner.next();
    check("next: accepted after the hold; into a step that needs a new world it answers false and starts 'leaving'", took === false && runner.phase === 'leaving');
    const vLeave = runner.view(kb, dummy, 0);
    check('leaving: the view keeps the reason line and stops offering Continue', vLeave.phase === 'leaving' && vLeave.why === 'Because.' && !vLeave.canContinue);
    check('leaving: a second Next during the fade is ignored', runner.next() === false && runner.phase === 'leaving');
    const fade = tickN(runner, LEAVE);
    check(
      `leaving: lasts ${TUTORIAL_LEAVE_S}s (${LEAVE} ticks), then tick() answers 'advance'`,
      fade.slice(0, -1).every((e) => e === null) && fade[LEAVE - 1] === 'advance',
      fade.map((e) => (e === 'advance' ? 'A' : '.')).join(''),
    );
    const res = runner.advance();
    check('leaving: the advance after a fade asks for a rebuild', res.more && res.rebuild && runner.index === 1 && runner.phase === 'active');
  }
  {
    // ── A FLOWING STEP: the next step keeps the world, so it moves on by itself ──
    const { spec, flags } = synth([{ id: 'a' }, { id: 'b', continues: true }, { id: 'c', continues: true }]);
    const runner = new TutorialRunner(spec, BB_DEFAULT_SPEC);
    runner.stage(dummy, 0);
    flags.a = true;
    runner.tick(dummy, 0);
    const held = tickN(runner, FLOW);
    check(
      `flow: with no Next at all, tick() answers 'advance' after ${TUTORIAL_FLOW_S}s (${FLOW} ticks) and not before`,
      held.slice(0, -1).every((e) => e === null) && held[FLOW - 1] === 'advance',
      `first 'advance' at tick ${held.indexOf('advance') + 1}`,
    );
    const res = runner.advance();
    check('flow: a flow advance asks for NO rebuild (the world stays)', res.more && !res.rebuild && runner.index === 1 && runner.phase === 'active');
    check('flow: the new step starts its own clocks', runner.view(kb, dummy, 0).elapsedS === 0);
    // and Next takes it at once, after the hold, without a fade
    flags.b = true;
    runner.tick(dummy, 0);
    tickN(runner, HOLD);
    const took = runner.next();
    check('flow: Next on a flowing step answers true (advance now) and does not fade', took === true && runner.phase === 'success');
    const res2 = runner.advance();
    check('flow: …and that advance asks for no rebuild either', res2.more && !res2.rebuild && runner.index === 2);
    // the last step: nothing follows it, so it waits for Next however long that takes
    flags.c = true;
    runner.tick(dummy, 0);
    const waited = tickN(runner, 5 * 60 * 60);
    check('finish: the LAST step never ends by itself (five minutes of ticks)', waited.every((e) => e === null) && runner.phase === 'success' && !runner.isFinished);
    check('finish: Next on the last step answers true', runner.next() === true);
    const fin = runner.advance();
    check('finish: finishing asks for NO rebuild and reports no more steps', !fin.more && !fin.rebuild && runner.isFinished && runner.phase === 'finished' && runner.step === null);
  }
  {
    // ── A NON-FLOWING STEP NEVER MOVES ON WITHOUT NEXT ──
    // The rule the redesign exists for: a tutorial that moves on while somebody is still looking
    // at what they did has decided for them. Ten minutes of sim time, and nothing.
    const { spec, flags } = synth([{ id: 'a' }, { id: 'b' }]);
    const runner = new TutorialRunner(spec, BB_DEFAULT_SPEC);
    runner.stage(dummy, 0);
    flags.a = true;
    runner.tick(dummy, 0);
    const waited = tickN(runner, 10 * 60 * 60);
    check(
      'hold: a step whose successor needs a new world NEVER advances without Next (ten minutes of ticks)',
      waited.every((e) => e === null) && runner.phase === 'success' && runner.index === 0,
      `${waited.filter((e) => e !== null).length} non-null ticks of ${waited.length}`,
    );
    check('hold: …and Next is still taken after all that time', runner.next() === false && runner.phase === 'leaving');
  }
  {
    // ── settleS: the predicate has to HOLD, continuously ──
    const settle = 0.5;
    const N = Math.round(settle / SIM_DT);
    const { spec, flags } = synth([{ id: 'a', settleS: settle }, { id: 'b' }]);
    const runner = new TutorialRunner(spec, BB_DEFAULT_SPEC);
    runner.stage(dummy, 0);
    flags.a = true;
    const almost = tickN(runner, N - 1);
    flags.a = false; // clipped the zone at speed and left it
    const gap = tickN(runner, 1);
    flags.a = true;
    const again = tickN(runner, N);
    check(`settle: ${N - 1} ticks true, one false, does not latch`, [...almost, ...gap].every((e) => e === null));
    check(
      `settle: the count starts over, and latches on the ${N}th CONSECUTIVE true tick`,
      again.slice(0, -1).every((e) => e === null) && again[N - 1] === 'success',
      `'success' at tick ${again.indexOf('success') + 1} of the second run`,
    );
    const { spec: s0, flags: f0 } = synth([{ id: 'a' }]);
    const r0 = new TutorialRunner(s0, BB_DEFAULT_SPEC);
    f0.a = true;
    check('settle: a step with no settleS latches on the first true tick', r0.tick(dummy, 0) === 'success');
  }
  {
    // ── THE VIEW, phase by phase ──
    const progress = { have: 1, need: 3 };
    let coachCalls = 0;
    const tgt: TutorialTarget = { kind: 'spot', x: 1, y: 2, r: 3, label: 'Here' };
    const { spec, flags } = synth(
      [
        {
          id: 'a',
          why: 'It scores 5.',
          touchCue: 'shoot',
          coachS: 2,
          progress: () => progress,
          target: () => tgt,
          coach: () => {
            coachCalls++;
            return ['Try the other side.'];
          },
        },
        { id: 'b', coach: () => ['Default delay.'] },
      ],
      { recap: ['One: 1'] },
    );
    const runner = new TutorialRunner(spec, BB_DEFAULT_SPEC);
    runner.stage(dummy, 0);
    const a0 = runner.view(kb, dummy, 0);
    check('view/active: phase is active, Continue is not offered, nothing is stuck', a0.phase === 'active' && !a0.canContinue && !a0.stuck && !a0.finished);
    check('view/active: the tally is the step’s own', a0.progress?.have === 1 && a0.progress?.need === 3);
    check('view/active: with no world (a headless caller) there is no tally and no coach', runner.view(kb).progress === null && runner.view(kb).coach === null);
    check('view/active: the touch cue is the step’s', a0.touchCue === 'shoot', String(a0.touchCue));
    check('view/active: target() is the step’s marker', runner.target(dummy, 0) === tgt);
    tickN(runner, Math.round(2 / SIM_DT) - 1);
    check('coach: silent before coachS, and not even asked', runner.view(kb, dummy, 0).coach === null && coachCalls === 0, `${runner.view(kb, dummy, 0).elapsedS.toFixed(2)}s`);
    tickN(runner, 1);
    const a1 = runner.view(kb, dummy, 0);
    check('coach: speaks once the step is coachS old', a1.coach !== null && hintText(a1.coach) === 'Try the other side.', `${a1.elapsedS.toFixed(2)}s`);
    // the Next control: Enter / START by the player's own bindings, the card's button on touch
    check('view: nextKey is the player’s Start key on a keyboard', a1.nextKey?.key === control(kb, 'start', 'start').key && (a1.nextKey?.key.length ?? 0) > 0, a1.nextKey?.key);
    check('view: nextKey is the pad’s Start button with a pad connected', runner.view(pad, dummy, 0).nextKey?.key === control(pad, 'start', 'start').key, runner.view(pad, dummy, 0).nextKey?.key);
    check('view: nextKey is null on touch (the card’s own button is the way)', runner.view(touch, dummy, 0).nextKey === null);
    check('view: …but a pad on a tablet still names its button', runner.view({ ...touch, gamepad: true }, dummy, 0).nextKey?.key === control(pad, 'start', 'start').key);
    const noStart = cloneBindings(DEFAULT_BINDINGS);
    noStart.keys.start = [];
    check('view: an unbound Start gives no nextKey rather than an empty keycap', runner.view({ bindings: noStart, gamepad: false, touch: false }, dummy, 0).nextKey === null);
    flags.a = true;
    runner.tick(dummy, 0);
    const s0 = runner.view(kb, dummy, 0);
    check('view/success: phase is success and the reason line is the step’s', s0.phase === 'success' && s0.why === 'It scores 5.', s0.why);
    tickN(runner, HOLD);
    const s1 = runner.view(kb, dummy, 0);
    check('view/success: Continue is not offered at the latch, and is after the hold', !s0.canContinue && s1.canContinue);
    check('view/success: the coach is silent, the cue stops pulsing, the step is not stuck', s1.coach === null && s1.touchCue === null && s0.touchCue === null && !s1.stuck);
    check('view/success: the tally reads full once the step is done (need of need)', s1.progress?.have === 3 && s1.progress?.need === 3, JSON.stringify(s1.progress));
    check('view/success: target() is null (the marker goes when the step is done)', runner.target(dummy, 0) === null);
    runner.next();
    const l0 = runner.view(kb, dummy, 0);
    check('view/leaving: phase is leaving, with no Continue, no cue and no marker', l0.phase === 'leaving' && !l0.canContinue && l0.touchCue === null && runner.target(dummy, 0) === null);
    tickN(runner, LEAVE);
    runner.advance();
    const b0 = runner.view(kb, dummy, 0);
    check('view: a step with no cue, tally, reason or marker gives null / empty, not undefined', b0.touchCue === null && b0.progress === null && b0.why === '' && runner.target(dummy, 0) === null);
    tickN(runner, Math.round(8 / SIM_DT) - 1);
    const b1 = runner.view(kb, dummy, 0).coach;
    tickN(runner, 1);
    check('coach: the default delay is 8 s', b1 === null && runner.view(kb, dummy, 0).coach !== null);
    check('view: the recap rides every view', b0.recap.length === 1 && a0.recap[0] === 'One: 1');
  }
  {
    // ── stage(): seedWorld first, then the step's own, and the clocks start over ──
    const order: string[] = [];
    const { spec, flags } = synth([{ id: 'a', stage: () => void order.push('stage') }, { id: 'b' }], { seedWorld: () => void order.push('seed') });
    const runner = new TutorialRunner(spec, BB_DEFAULT_SPEC);
    tickN(runner, 30);
    runner.stage(dummy, 0);
    check('stage: seedWorld runs before the step’s own stage', order.join() === 'seed,stage', order.join());
    check('stage: staging starts the step clock over', runner.view(kb).elapsedS === 0);
    flags.a = true;
    runner.tick(dummy, 0);
    runner.replay();
    check('replay: Reset from a held success returns the step to active', runner.phase === 'active' && runner.index === 0);
    runner.abandon();
    check('abandon: Exit finishes the run', runner.isFinished && runner.step === null && runner.phase === 'finished');
  }
  {
    // the NUDGE fires on the step's own `nudgeS`, and never advances by itself
    const one: TutorialSpec = {
      game: 'biobuzz',
      steps: [{ id: 'never', title: 'Never', hint: () => ['x'], done: () => false, nudgeS: 1 }],
    };
    const runner = new TutorialRunner(one, BB_DEFAULT_SPEC);
    const w = tutorialWorld('blue', BB_DEFAULT_SPEC, '2d');
    runner.stage(w, 0);
    for (let t = 0; t < 30; t++) runner.tick(w, 0);
    check('runner: not stuck before nudgeS', !runner.view(kb).stuck, `${runner.view(kb).elapsedS.toFixed(2)}s`);
    for (let t = 0; t < 40; t++) runner.tick(w, 0);
    const v = runner.view(kb);
    check('runner: stuck once nudgeS has passed', v.stuck, `${v.elapsedS.toFixed(2)}s`);
    check('runner: …and it has NOT advanced on its own', runner.index === 0 && !runner.isFinished);
    runner.replay();
    check('runner: replay() resets the nudge clock', !runner.view(kb).stuck);
  }
  {
    // a spec every step refuses ⇒ FINISHED, not broken
    const none: TutorialSpec = {
      game: 'biobuzz',
      steps: [{ id: 'nope', title: 'Nope', hint: () => ['x'], done: () => true, applies: () => false }],
    };
    const runner = new TutorialRunner(none, BB_DEFAULT_SPEC);
    check(
      'runner: a spec with no applicable step is FINISHED, not a zero-step run in progress',
      runner.steps.length === 0 && runner.isFinished && runner.step === null,
    );
  }
  {
    // `continues` is read off the steps THIS robot was given: when the step that continued is
    // filtered out, the step after it decides for itself
    const { spec } = synth([{ id: 'a' }, { id: 'b', continues: true, applies: () => false }, { id: 'c' }]);
    const runner = new TutorialRunner(spec, BB_DEFAULT_SPEC);
    const res = runner.advance();
    check('runner: a filtered-out step does not lend its continues to the one after it', runner.steps.length === 2 && res.rebuild);
  }

  // ═══════════════════════════════════════════════════════════════════════════
  section('the engine: hints name the PLAYER’s bindings');
  // ═══════════════════════════════════════════════════════════════════════════
  const bbStep = (id: string): TutorialStep => BIOBUZZ_TUTORIAL.steps.find((s) => s.id === id)!;
  const decStep = (id: string): TutorialStep => DECODE_TUTORIAL.steps.find((s) => s.id === id)!;
  const allSteps = [...BIOBUZZ_TUTORIAL.steps, ...DECODE_TUTORIAL.steps];
  const capOf = (h: Hint, k: string): boolean => h.some((p) => typeof p !== 'string' && p.key === k);
  {
    const shoot = bbStep('shoot');
    check('hint: the default fire binding renders as SPACE', hintText(shoot.hint(kb)).includes('SPACE'), hintText(shoot.hint(kb)));
    // REBIND IT. This is the whole reason a hint is a function of the bindings: a tutorial that
    // told a player to press a key they had moved would be worse than one with no hints at all.
    const rebound = cloneBindings(DEFAULT_BINDINGS);
    rebound.keys.fire = ['j'];
    const reb: TutorialHintCtx = { bindings: rebound, gamepad: false, touch: false };
    check('hint: a rebound fire key renders as the NEW key', hintText(shoot.hint(reb)).includes('J') && !hintText(shoot.hint(reb)).includes('SPACE'), hintText(shoot.hint(reb)));
    // A PAD IN THEIR HANDS ⇒ name the button, not the key.
    check('hint: with a pad connected it names the pad button (RT)', hintText(shoot.hint(pad)).includes('RT'), hintText(shoot.hint(pad)));
    check('hint: …and does not also name the key', !hintText(shoot.hint(pad)).includes('SPACE'));
    // HOLD OR TOGGLE (`ControlBindings.modes`): a player who set Shoot or Intake to Toggle is told to
    // press it, not hold it. The on-screen pad's buttons are always held, so touch keeps "held".
    {
      const capture = bbStep('capture');
      const dIntake = decStep('intake');
      const dScore = decStep('score');
      const tog = setActionMode(setActionMode(DEFAULT_BINDINGS, 'fire', 'toggle'), 'intake', 'toggle');
      const ctx = (gamepad: boolean, isTouch: boolean): TutorialHintCtx => ({ bindings: tog, gamepad, touch: isTouch });
      const t = (s: TutorialStep, c: TutorialHintCtx): string => hintText(s.hint(c));
      check(
        'hint: on the native Hold the copy says hold (hold SPACE, SHIFT held)',
        t(shoot, kb).includes('hold SPACE') && t(capture, kb).includes('with SHIFT held') &&
          t(dScore, kb).startsWith('Hold SPACE') && t(dIntake, kb).includes('with SHIFT held'),
        `${t(shoot, kb)} | ${t(capture, kb)} | ${t(dScore, kb)} | ${t(dIntake, kb)}`,
      );
      check(
        'hint: Shoot on Toggle says press, on the keyboard and on a pad',
        t(shoot, ctx(false, false)).includes('press SPACE') &&
          t(dScore, ctx(false, false)).startsWith('Press SPACE') && t(shoot, ctx(true, false)).includes('press RT') &&
          !/hold/i.test(t(shoot, ctx(false, false)) + t(dScore, ctx(false, false))),
        `${t(shoot, ctx(false, false))} | ${t(dScore, ctx(true, false))}`,
      );
      check(
        'hint: Intake on Toggle says "toggled on" instead of "held"',
        t(capture, ctx(false, false)).includes('with SHIFT toggled on') && t(dIntake, ctx(false, false)).includes('with SHIFT toggled on'),
        t(capture, ctx(false, false)),
      );
      check(
        'hint: the on-screen pad keeps the hold wording whatever the mode (its buttons are held)',
        t(capture, ctx(false, true)).includes('with INTAKE held') && t(shoot, ctx(false, true)).includes('hold SHOOT') && t(dScore, ctx(false, true)).startsWith('Hold SHOOT'),
        `${t(capture, ctx(false, true))} | ${t(shoot, ctx(false, true))}`,
      );
      // AUTO-INTAKE runs the intake by itself, so a hint must not ask for a hold of it
      const auto: TutorialHintCtx = { ...kb, autoIntake: true };
      const asks = [capture, bbStep('retrieve'), dIntake].filter((s) => /SHIFT|held/.test(t(s, auto)) || !/runs by itself/.test(t(s, auto)));
      check('hint: with Auto-intake on, no intake step asks for a hold (both games)', asks.length === 0, asks.map((s) => `${s.id}: ${t(s, auto)}`).join(' | '));
    }
    // An UNBOUND action says so rather than printing `undefined`.
    const unbound = cloneBindings(DEFAULT_BINDINGS);
    unbound.keys.fire = [];
    check(
      'hint: an UNBOUND action is named, with where to bind it — never "unbound" or "undefined" in a sentence (12-09)',
      hintText(shoot.hint({ bindings: unbound, gamepad: false, touch: false })).startsWith('Shoot has no key. Bind one in Controls.'),
      hintText(shoot.hint({ bindings: unbound, gamepad: false, touch: false })),
    );
    // a NESTED hint (driveHint inside a step's sentence) with an unbound key collapses to the one
    // line too — it once resolved inside the inner `say` and was pasted mid-sentence
    const noUp = cloneBindings(DEFAULT_BINDINGS);
    noUp.keys.driveUp = [];
    let nested = 0;
    for (const s of allSteps) {
      const t = hintText(s.hint({ bindings: noUp, gamepad: false, touch: false }));
      if (!/has no key/.test(t)) continue;
      nested++;
      check(`hint: ${s.id} with an unbound nested key is exactly the one line`, /^\w[\w ]* has no key\. Bind one in Controls\.$/.test(t), t);
    }
    check('hint: …and a step in each game nests the drive line (the case exists)', nested >= 2, `${nested} steps`);
    // the DRIVE hint: the four translation keys on a keyboard, the stick pick on a pad
    const dk = hintText(driveHint(kb));
    check('hint: the drive line names the four bound translation keys', ['W', 'A', 'S', 'D'].every((k) => dk.includes(k)), dk);
    const dp = hintText(driveHint(pad));
    check('hint: on a pad it names the chosen drive stick instead', /left stick/i.test(dp) && /right stick/i.test(dp), dp);
    /* ⚠️ 'C', NOT 'Z': `bbPlace` shares Chain Reaction's claw key now (owner, 2026-09-22 —
       the defaults must be allowed duplicates across games, by ROLE, or they run out of keys). */
    check('control(): a keyboard context names the bound KEY', control(kb, 'bbPlace').key === 'C', control(kb, 'bbPlace').key);
    // A PHONE HAS NO KEYBOARD. A hint that said "hold SHIFT" under two on-screen joysticks is the
    // same failure as naming an unbound key, one device further along — measured at 375px while
    // this was being built, which is why `touch` is in the context at all.
    check('hint: on touch the fire control is the on-screen SHOOT button', hintText(shoot.hint(touch)).includes('SHOOT') && !hintText(shoot.hint(touch)).includes('SPACE'), hintText(shoot.hint(touch)));
    // the two sticks carry their NAMES on screen (DRIVE, TURN), so the hint names them as keycaps
    // and is the same whichever thumb drives
    const dt = driveHint(touch);
    check(
      'hint: on touch the drive line names the two on-screen sticks as keycaps, not WASD',
      capOf(dt, 'DRIVE') && capOf(dt, 'TURN') && dt.filter((p) => typeof p !== 'string').length === 2 && /stick/.test(hintText(dt)),
      hintText(dt),
    );
    check('hint: …and it does not change with the driving thumb', hintText(driveHint({ ...touch, touchRight: true })) === hintText(dt));
    check('hint: a PAD still wins over touch (a pad on a tablet is what is in their hands)', hintText(shoot.hint({ bindings: DEFAULT_BINDINGS, gamepad: true, touch: true })).includes('RT'));
    // TOUCH NAMES ON-SCREEN BUTTONS, NEVER A KEY. The nectar step's control has a button of its
    // own now (NECTAR), and PARK has one too, so no clause has to be dropped on a phone any more.
    const nectar = bbStep('nectar');
    const nectarKey = control(kb, 'bbPlaceNectar', 'bbPlaceNectar').key;
    check(
      'hint: on touch the nectar step names the NECTAR button, not the keyboard key',
      capOf(nectar.hint(touch), 'NECTAR') && !capOf(nectar.hint(touch), nectarKey) && capOf(nectar.hint(kb), nectarKey) && nectarKey !== 'NECTAR',
      `${hintText(nectar.hint(touch))} | ${hintText(nectar.hint(kb))}`,
    );
    const ret = decStep('return');
    const parkKey = control(kb, 'park', 'park').key;
    check(
      'hint: DECODE’s return step keeps its park clause on touch and names the PARK button there',
      capOf(ret.hint(touch), 'PARK') && capOf(ret.hint(kb), parkKey) && parkKey !== 'PARK' && hintText(ret.hint(touch)).replace('PARK', parkKey) === hintText(ret.hint(kb)),
      `${hintText(ret.hint(touch))} | ${hintText(ret.hint(kb))}`,
    );
    const park = bbStep('park');
    check('hint: BIOBUZZ’s park step names no control at all, so it reads the same on every device', [kb, pad, touch].every((c) => park.hint(c).every((p) => typeof p === 'string') && hintText(park.hint(c)) === hintText(park.hint(kb))), hintText(park.hint(touch)));
    const touchKeys: string[] = [];
    for (const s of allSteps) {
      for (const p of s.hint(touch)) {
        // every control a touch hint names is an on-screen label: an upper-case word, not a key
        if (typeof p !== 'string' && !/^[A-Z]{4,}$/.test(p.key)) touchKeys.push(`${s.id}: ${p.key}`);
      }
    }
    check('hint: on touch every control named is an on-screen button label, in both games', touchKeys.length === 0, touchKeys.join(' | '));
    // CONTROLS ARRIVE AS PARTS, drawn as keycaps on the card (12-10) — the drive keys one cap each
    check('hint: a control is a keycap PART, not text run into the sentence', capOf(shoot.hint(kb), 'SPACE'));
    check('hint: the keyboard drive line is six caps (four translate, two turn)', driveHint(kb).filter((p) => typeof p !== 'string').length === 6);
    // an unbound PAD bind says "button", not "key"
    const noPad = cloneBindings(DEFAULT_BINDINGS);
    noPad.pad.buttons.fire = [];
    noPad.pad.combos.fire = [];
    const np = hintText(shoot.hint({ bindings: noPad, gamepad: true, touch: false }));
    check('hint: an unbound PAD action says the action has no button', np.startsWith('Shoot has no button.'), np);
    const rightStick = cloneBindings(DEFAULT_BINDINGS);
    rightStick.pad.driveStick = 'right';
    // TURN WITH TRIGGERS: the drive line says so, and Shoot names its other button, because RT is
    // turning the robot. A trigger-turner's saved map keeps Shoot on RT and A; a NEW map has only
    // RT since 2026-11-01 (the duplicates went), so its hint says Shoot has no button.
    const triggers = cloneBindings(DEFAULT_BINDINGS);
    triggers.pad.turnWith = 'triggers';
    triggers.pad.buttons.fire = [7, 0];
    const trig: TutorialHintCtx = { bindings: triggers, gamepad: true, touch: false };
    const newTriggers = cloneBindings(DEFAULT_BINDINGS);
    newTriggers.pad.turnWith = 'triggers';
    const newTrig = hintText(shoot.hint({ bindings: newTriggers, gamepad: true, touch: false }));
    check(
      'hint: with the triggers turning, the drive line names LT and RT and Shoot names its other button',
      hintText(driveHint(trig)) === 'Left stick to drive, LT and RT to turn' &&
        hintText(shoot.hint(trig)).includes('A') && !hintText(shoot.hint(trig)).includes('RT'),
      `${hintText(driveHint(trig))} | ${hintText(shoot.hint(trig))}`,
    );
    check(
      'hint: ...and on a new map, where RT was the only Shoot button, it says Shoot has no button',
      newTrig.startsWith('Shoot has no button.'),
      newTrig,
    );

    // ── THE COPY RULES, EVERY STEP, BOTH GAMES, EVERY DEVICE ──
    // 16 words, down from 25: the card sits across the joysticks on a phone, and a hint is read
    // while driving. Checked with Auto-intake on AND off, because that switches a whole sentence.
    const devices: [string, TutorialHintCtx][] = [
      ['kb', kb], ['pad', pad], ['touch', touch], ['touch-right', { ...touch, touchRight: true }],
      ['pad-right-stick', { bindings: rightStick, gamepad: true, touch: false }], ['pad-triggers', trig],
    ];
    const ctxs: [string, TutorialHintCtx][] = devices.flatMap(([n, c]) => [[n, { ...c, autoIntake: false }], [`${n}+auto`, { ...c, autoIntake: true }]] as [string, TutorialHintCtx][]);
    const lower: string[] = [];
    const long: string[] = [];
    const caps: string[] = [];
    const stops: string[] = [];
    const punct: string[] = [];
    let longest = 0;
    const proseOf = (h: Hint): string => h.filter((p): p is string => typeof p === 'string').join(' ');
    for (const s of allSteps) {
      for (const [name, c] of ctxs) {
        const t = hintText(s.hint(c));
        longest = Math.max(longest, words(t));
        if (!/^[A-Z]/.test(t)) lower.push(`${s.id}/${name}: ${t}`);
        if (words(t) > 16) long.push(`${s.id}/${name} (${words(t)} words)`);
        if (!t.endsWith('.') || /\s\./.test(t) || /\.\./.test(t) || /\s{2,}/.test(t) || /\s$/.test(t)) stops.push(`${s.id}/${name}: "${t}"`);
        if (/'|\.\.\.|[—–]| - /.test(t)) punct.push(`${s.id}/${name}: ${t}`);
        // the PROSE only: a keycap part (SPACE, SHOOT) is a control name and keeps its caps
        const shout = proseOf(s.hint(c)).match(/[A-Z]{3,}/g);
        if (shout?.length) caps.push(`${s.id}/${name}: ${shout.join(',')}`);
      }
    }
    check('hint: every hint opens with a capital, on every device (12-08)', lower.length === 0, lower.join(' | '));
    check(`hint: every hint is 16 words or fewer, on every device, Auto-intake on and off (longest ${longest})`, long.length === 0, long.join(', '));
    check('hint: every hint ends with one full stop and has no stray space, on every device', stops.length === 0, stops.join(' | '));
    check('hint: typographic punctuation only, and no dash, on every device (’ and …)', punct.length === 0, punct.join(' | '));
    // 19-24: game nouns are lowercase in prose (the step title beside the hint already is); the
    // caps belong to the HUD chips only.
    check('hint: no all-caps game noun in hint prose, on every device (19-24)', caps.length === 0, caps.join(' | '));
    // 12-17: aim assist is ONE idea, so it is one sentence in both games
    const aim = allSteps.filter((s) => /turret/i.test(hintText(s.hint(kb))));
    check(
      'hint: both games word aim assist the same way (12-17)',
      aim.length === 2 && aim.every((s) => hintText(s.hint(kb)).endsWith('The turret aims for you.')) && aim.some((s) => BIOBUZZ_TUTORIAL.steps.includes(s)) && aim.some((s) => DECODE_TUTORIAL.steps.includes(s)),
      aim.map((s) => s.id).join(','),
    );

    // TITLES: sentence case, no full stop, six words at most (a heading read at a glance)
    const titleBad = allSteps.filter((s) => !/^[A-Z][^.]*$/.test(s.title) || words(s.title) > 6 || /[A-Z]{3,}/.test(s.title) || /\s[A-Z][a-z]/.test(s.title) || /'|\.\.\.|[—–]/.test(s.title));
    check('title: sentence case, no full stop, at most 6 words, both games (docs/area/ui.md)', titleBad.length === 0, titleBad.map((s) => `${s.title} (${words(s.title)})`).join(' | '));
    // WHY: the line the success card shows. Every step has one, it is whole sentences, short, and
    // it has no dash (a dash appositive is how a reason line turns into two).
    const whyBad = allSteps.filter((s) => {
      const y = s.why ?? '';
      return y.length < 8 || !/^[A-Z]/.test(y) || !y.endsWith('.') || words(y) > 16 || /[—–]| - |'|\.\.\./.test(y) || /[A-Z]{3,}/.test(y);
    });
    check('why: every step, both games, has a reason line: sentences, at most 16 words, no dash, nouns lowercase', whyBad.length === 0, whyBad.map((s) => `${s.id}: "${s.why ?? ''}" (${words(s.why ?? '')})`).join(' | '));
    // the scoring steps say what they SCORE — the number is the point of the line
    const scoring = ['garden', 'shoot', 'park', 'nectar'].map(bbStep).concat(['score', 'return'].map(decStep));
    const noNumber = scoring.filter((s) => !/\d/.test(s.why ?? ''));
    check('why: every scoring step’s reason line carries its points', noNumber.length === 0, noNumber.map((s) => s.id).join(','));
    // RECAP: one short line per thing learned
    const recapBad = [...(BIOBUZZ_TUTORIAL.recap ?? []), ...(DECODE_TUTORIAL.recap ?? [])].filter((l) => !/^[A-Z]/.test(l) || !/\d/.test(l) || words(l) > 10 || /[—–]|'/.test(l));
    check('recap: both games list what was learned with what it scores, no dash', (BIOBUZZ_TUTORIAL.recap?.length ?? 0) > 0 && (DECODE_TUTORIAL.recap?.length ?? 0) > 0 && recapBad.length === 0, recapBad.join(' | '));
    // every touch cue is one the step's own hint is about
    const cueBad = allSteps.filter((s) => {
      const t = hintText(s.hint(touch));
      if (s.touchCue === 'shoot') return !t.includes('SHOOT');
      if (s.touchCue === 'intake') return !t.includes('INTAKE');
      if (s.touchCue === 'nectar') return !t.includes('NECTAR');
      if (s.touchCue === 'sticks') return !t.includes('DRIVE');
      return /SHOOT|INTAKE|NECTAR|DRIVE/.test(t);
    });
    check('touch cue: the control a step pulses is the one its touch hint names, and a step that names one pulses it', cueBad.length === 0, cueBad.map((s) => `${s.id}: cue ${s.touchCue ?? 'none'} vs "${hintText(s.hint(touch))}"`).join(' | '));
    // COACH LINES are held to the same copy rules as hints. Each is asked for in the situation it
    // speaks in: the BIOBUZZ shoot step staged far from its spot, then with the hopper run dry.
    {
      const lines: string[] = [];
      const w = tutorialWorld('blue', BB_DEFAULT_SPEC, '2d');
      shoot.stage?.(w, 0);
      for (const c of [kb, touch, { ...kb, autoIntake: true }]) {
        const far = shoot.coach?.(w, 0, c);
        if (far) lines.push(hintText(far));
      }
      for (let t = 0; t < 600 && heldPollen(w) > 0; t++) biobuzzStep(w, SIM_DT, new Map([[0, cmd({ fire: true })]]));
      for (const c of [kb, touch, { ...kb, autoIntake: true }]) {
        const dry = shoot.coach?.(w, 0, c);
        if (dry) lines.push(hintText(dry));
      }
      const dw = decodeWorld('blue', DEFAULT_SPEC);
      const dScore = decStep('score');
      dScore.stage?.(dw, 0);
      dw.robots[0]!.pos = { x: dw.robots[0]!.pos.x, y: -30 };
      const outside = dScore.coach?.(dw, 0, kb);
      if (outside) lines.push(hintText(outside));
      dw.robots[0]!.hopper.length = 0;
      for (const c of [kb, touch, { ...kb, autoIntake: true }]) {
        const dry = dScore.coach?.(dw, 0, c);
        if (dry) lines.push(hintText(dry));
      }
      const coachBad = lines.filter((l) => !/^[A-Z]/.test(l) || !l.endsWith('.') || words(l) > 16 || /[—–]| - |'|\s\.|\s{2,}/.test(l));
      check(`coach: every coach line is sentences, at most 16 words, no dash (${new Set(lines).size} distinct lines, both games)`, new Set(lines).size >= 4 && coachBad.length === 0, coachBad.join(' | ') || [...new Set(lines)].join(' | '));
    }
  }

  // ═══════════════════════════════════════════════════════════════════════════
  section('the engine: the per-device flag, and the source rules');
  // ═══════════════════════════════════════════════════════════════════════════
  {
    // NODE HAS NO `localStorage`, which is exactly the fail-open case: a read that throws must
    // answer "not seen" (so the offer appears) and a write that throws must not propagate.
    check('flag: tutorialSeen() is false where storage is unavailable (fail-open)', tutorialSeen() === false);
    let threw = false;
    try {
      markTutorialSeen();
    } catch {
      threw = true;
    }
    check('flag: markTutorialSeen() swallows a storage failure', !threw);
  }
  {
    // PER-GAME, with the legacy '1' read as "every game" (12-12). A Map stands in for storage for
    // the length of this block only, so the fail-open checks above still see no `localStorage`.
    const store = new Map<string, string>();
    const g = globalThis as { localStorage?: unknown };
    g.localStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    };
    try {
      markTutorialSeen('decode');
      check('flag: finishing DECODE’s tutorial marks DECODE seen', tutorialSeen('decode'));
      check('flag: …and does NOT hide BIOBUZZ’s offer', !tutorialSeen('biobuzz'));
      markTutorialSeen('biobuzz');
      markTutorialSeen('decode');
      check('flag: both games seen, each id written once', tutorialSeen('biobuzz') && [...store.values()][0] === 'decode,biobuzz', [...store.values()].join());
      store.clear();
      store.set(TUTORIAL_SEEN_KEY, '1');
      check('flag: the legacy "1" reads as seen for every game (no re-nag after the upgrade)', tutorialSeen('decode') && tutorialSeen('biobuzz') && tutorialSeen());
      markTutorialSeen('decode');
      check('flag: marking a game over the legacy value keeps it', [...store.values()][0] === '1');
    } finally {
      delete g.localStorage;
    }
  }
  {
    /**
     * `src/tutorial/` IS NOT UNDER `smoke.ts`'s DETERMINISM GUARD, which only walks `src/sim`
     * and `src/games`. The staging functions it runs are held to the same contract — they are
     * applied to a world at tick 0 and a world has to be reproducible — so the rule is asserted
     * here instead of being assumed.
     */
    const files = readdirSync(join(root, 'src/tutorial')).filter((f) => f.endsWith('.ts'));
    const bad: string[] = [];
    for (const f of files) {
      readFileSync(join(root, 'src/tutorial', f), 'utf8')
        .split(/\r?\n/)
        .forEach((line, i) => {
          const code = line.replace(/\/\/.*$/, '').replace(/^\s*\*.*$/, '');
          if (/\bMath\.random\s*\(|\bDate\.now\s*\(|\bnew Date\s*\(|performance\.now\s*\(/.test(code)) {
            bad.push(`${f}:${i + 1}`);
          }
        });
    }
    check('src/tutorial/ reads no clock and no Math.random — a staged world must be reproducible', bad.length === 0, bad.join(', '));
    // and the ENGINE must not import a game: content lives behind the module slot
    const leaks: string[] = [];
    for (const f of files) {
      const src = readFileSync(join(root, 'src/tutorial', f), 'utf8');
      for (const m of src.matchAll(/from\s+'([^']+)'/g)) {
        if (m[1].includes('games/') && !m[1].endsWith('games/types')) leaks.push(`${f} → ${m[1]}`);
      }
    }
    check('src/tutorial/ imports no game module (content hangs off the slot, not the engine)', leaks.length === 0, leaks.join(', '));
  }


  // ═══════════════════════════════════════════════════════════════════════════
  section('the engine: the held-input mask (InputManager.suppressHeld)');
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // A step change builds a new world under the player's hands. Measured on the first tutorial: W
  // held from step 1 finished step 2 a quarter of a second later, and Space held from the shoot
  // step fired the tipping shot of the next with no new input. `suppressHeld` is called from
  // `GameController.rebuildForTutorial`; this drives it with synthetic key events and a
  // synthetic clock, the way smoke.ts drives the press modes.
  {
    const listeners: Record<string, ((e: unknown) => void)[]> = {};
    const g = globalThis as { window?: unknown };
    const realWindow = g.window;
    const im = new InputManager(cloneBindings(DEFAULT_BINDINGS));
    g.window = {
      addEventListener: (type: string, fn: (e: unknown) => void) => {
        (listeners[type] ??= []).push(fn);
      },
      removeEventListener: () => {},
    };
    im.keyboard.attach();
    if (realWindow === undefined) delete g.window;
    else g.window = realWindow;
    const canvas = { tagName: 'CANVAS', isContentEditable: false };
    const key = (type: 'keydown' | 'keyup', k: string, code: string): void => {
      for (const fn of listeners[type] ?? []) fn({ key: k, code, target: canvas, repeat: false, metaKey: false, preventDefault: () => {} });
    };
    let clock = 1000;
    const poll = (): RobotCommand => im.poll(undefined, (clock += 16));

    key('keydown', 'w', 'KeyW');
    key('keydown', ' ', 'Space');
    key('keydown', 'Shift', 'ShiftLeft');
    const live = poll();
    check('mask: before the call, held keys read through (forward, fire, intake)', live.driveY === 1 && live.fire && live.intake, JSON.stringify({ driveY: live.driveY, fire: live.fire, intake: live.intake }));
    im.suppressHeld();
    const m1 = poll();
    check('mask: after suppressHeld() everything that was held reads zero / false', m1.driveY === 0 && !m1.fire && !m1.intake, JSON.stringify({ driveY: m1.driveY, fire: m1.fire, intake: m1.intake }));
    let leaked = '';
    for (let i = 0; i < 120; i++) {
      const c = poll();
      if (c.driveY !== 0 || c.fire || c.intake) leaked = `poll ${i}: driveY ${c.driveY} fire ${c.fire} intake ${c.intake}`;
    }
    check('mask: …and stays so for as long as the keys stay down (two seconds of polls)', leaked === '', leaked);
    // A KEY PRESSED AFTER THE CALL IS LIVE AT ONCE, and the mask is PER FIELD: strafe is a
    // different axis from the forward one that is still masked.
    key('keydown', 'd', 'KeyD');
    const m2 = poll();
    check('mask: a key pressed AFTER the call is live at once (strafe), while the held axis stays masked', m2.driveX === 1 && m2.driveY === 0 && !m2.fire, JSON.stringify({ driveX: m2.driveX, driveY: m2.driveY, fire: m2.fire }));
    key('keyup', 'd', 'KeyD');
    // RELEASE one, and only that one comes back
    key('keyup', ' ', 'Space');
    const m3 = poll();
    key('keydown', ' ', 'Space');
    const m4 = poll();
    check('mask: a button is live again once it has been released and pressed', !m3.fire && m4.fire && m4.driveY === 0 && !m4.intake, JSON.stringify({ released: m3.fire, pressed: m4.fire, driveY: m4.driveY, intake: m4.intake }));
    key('keyup', 'w', 'KeyW');
    const m5 = poll();
    key('keydown', 'w', 'KeyW');
    const m6 = poll();
    check('mask: an axis is live again once it has centred and been pushed', m5.driveY === 0 && m6.driveY === 1 && !m6.intake, JSON.stringify({ centred: m5.driveY, pushed: m6.driveY, intake: m6.intake }));
    key('keyup', 'Shift', 'ShiftLeft');
    poll();
    key('keydown', 'Shift', 'ShiftLeft');
    check('mask: …and the last masked button the same way', poll().intake === true);
    key('keyup', 'w', 'KeyW');
    key('keyup', ' ', 'Space');
    key('keyup', 'Shift', 'ShiftLeft');
    const rest = poll();
    check('mask: with everything released the command is at rest', rest.driveY === 0 && rest.driveX === 0 && !rest.fire && !rest.intake);
    // with NOTHING held, the call masks nothing: the next press is live on its first poll
    im.suppressHeld();
    poll();
    key('keydown', ' ', 'Space');
    check('mask: called with nothing held, it masks nothing', poll().fire === true);
    key('keyup', ' ', 'Space');
    poll();
    // THE TOUCH PAD goes through the same mask (its sticks are not keys, and were live too)
    im.setVirtualInput({ driveX: 1, rotate: -1, fire: true });
    const v0 = poll();
    im.suppressHeld();
    const v1 = poll();
    im.setVirtualInput({ rotate: 0 });
    const v2 = poll();
    im.setVirtualInput({ rotate: -1 });
    const v3 = poll();
    check(
      'mask: a held touch stick and button are masked too, per field (the turn stick centres and comes back, the drive stick stays dead)',
      v0.driveX === 1 && v0.rotate === -1 && v0.fire && v1.driveX === 0 && v1.rotate === 0 && !v1.fire && v2.rotate === 0 && v3.rotate === -1 && v3.driveX === 0 && !v3.fire,
      JSON.stringify({ before: [v0.driveX, v0.rotate, v0.fire], masked: [v1.driveX, v1.rotate, v1.fire], after: [v3.driveX, v3.rotate, v3.fire] }),
    );
    im.releaseVirtual();
    poll();
    // a SECOND call while a mask is still up keeps what is held dead
    key('keydown', 'w', 'KeyW');
    poll();
    im.suppressHeld();
    poll();
    im.suppressHeld();
    const again = poll();
    check('mask: a second call while the first mask is still up keeps the held key dead', again.driveY === 0, String(again.driveY));
    // THE OPPOSITE KEY DOES NOT HAND A MASKED KEY BACK. Masked per axis, W + a tap of S read 0, the
    // mask took that for a release, and W was live again without ever being let go (measured:
    // driveY 0, 0, 1). The keyboard is muted by KEY now.
    key('keydown', 's', 'KeyS');
    const o1 = poll();
    key('keyup', 's', 'KeyS');
    const o2 = poll();
    const o3 = poll();
    check('mask: tapping the opposite key does not un-mask a key that is still held', o1.driveY === -1 && o2.driveY === 0 && o3.driveY === 0, JSON.stringify([o1.driveY, o2.driveY, o3.driveY]));
    key('keyup', 'w', 'KeyW');
    poll();
    // A KEY PRESSED BETWEEN THE CALL AND THE NEXT POLL IS THE PLAYER'S OWN: armed at the next poll,
    // the mask swallowed it until it was let go.
    key('keydown', 'w', 'KeyW');
    poll();
    im.suppressHeld();
    key('keydown', ' ', 'Space');
    const p1 = poll();
    check('mask: a key pressed between the call and the next poll is live, and the held one is not', p1.fire === true && p1.driveY === 0, JSON.stringify({ fire: p1.fire, driveY: p1.driveY }));
    key('keyup', ' ', 'Space');
    key('keyup', 'w', 'KeyW');
    poll();
  }
  {
    // A STEP'S BASELINE: the five BIOBUZZ steps share one world, so a hive tipped during an earlier
    // step must not finish the shoot step on arrival.
    for (const alliance of ['blue', 'red'] as const) {
      const w = tutorialWorld(alliance, BB_DEFAULT_SPEC, '2d');
      const runner = new TutorialRunner(BIOBUZZ_TUTORIAL, BB_DEFAULT_SPEC);
      while (runner.step && runner.step.id !== 'shoot') runner.advance(true);
      runner.stage(w, 0);
      const hive = w.biobuzz!.hives[alliance];
      hive.tips = 1;
      const t1 = runner.tick(w, 0);
      const t2 = runner.tick(w, 0);
      const tally = runner.view({ bindings: cloneBindings(DEFAULT_BINDINGS), gamepad: false, touch: false } as never, w, 0).progress;
      hive.tips = 2;
      const t3 = runner.tick(w, 0);
      check(
        `baseline: a hive tipped BEFORE the shoot step opened does not finish it; the next tip does (${alliance})`,
        runner.step?.id === 'shoot' && t1 === null && t2 === null && t3 === 'success' && !!tally && tally.have < tally.need,
        JSON.stringify({ t1, t2, t3, tally }),
      );
    }
  }
  {
    // and the controller CALLS it on every tutorial rebuild — a source rule, because the
    // controller needs a canvas and cannot be constructed here
    const game = readFileSync(join(root, 'src/game.ts'), 'utf8');
    const body = /private rebuildForTutorial\(\): void \{([\s\S]*?)\n  \}/.exec(game)?.[1] ?? '';
    check('mask: GameController.rebuildForTutorial calls input.suppressHeld() (and resetModes)', body.includes('this.input.suppressHeld()') && body.includes('this.input.resetModes()'));
    // THE FINISHED CARD'S BUTTON SHOWS A BLOCKED START. `guardStart`'s dialogs are drawn on the menu
    // screens only, so on the game screen a refused start has to leave for the menu (a source rule:
    // App needs a DOM).
    const appSrc = readFileSync(join(root, 'src/ui/App.tsx'), 'utf8');
    const practice = /onPracticeMatch=\{([\s\S]*?)\n        testDrive=/.exec(appSrc)?.[1] ?? '';
    check(
      'finish card: a practice match that guardStart refuses leaves for the menu, where the reason is drawn',
      /if \(!guardStart\(go\)\) exitGame\(\);/.test(practice) && /const guardStart = \(go: \(\) => void\): boolean =>/.test(appSrc),
    );
  }

  // ═══════════════════════════════════════════════════════════════════════════
  section('BIOBUZZ content: the step list and the applies partition');
  // ═══════════════════════════════════════════════════════════════════════════
  const LESSON = ['drive', 'capture', 'garden', 'shoot', 'park'];
  {
    const steps = BIOBUZZ_TUTORIAL.steps;
    const ids = steps.map((s) => s.id);
    check('steps: ids are unique', new Set(ids).size === ids.length, ids.join(','));
    check('steps: ids are kebab-case', ids.every((i) => /^[a-z][a-z0-9-]*$/.test(i)), ids.join(','));
    const hintBad = steps.filter((s) => hintText(s.hint(kb)).length < 12);
    check('steps: every hint is a sentence, not a word', hintBad.length === 0, hintBad.map((s) => s.id).join(','));
    // ONE WORLD: the lesson's first step stages it and the next four keep it. The FLOWER step is a
    // second world (the robot is handed a NECTAR, which is staging), so it must NOT continue.
    check('steps: the lesson is drive, capture, garden, shoot, park, in that order', ids.slice(0, 5).join() === LESSON.join(), ids.join(','));
    check('steps: the first step stages the world and the next four CONTINUE it', steps[0].continues !== true && steps.slice(1, 5).every((s) => s.continues === true), steps.map((s) => (s.continues ? 'c' : '-')).join(''));
    check('steps: neither FLOWER step continues (each needs its own staged world)', steps.filter((s) => s.id === 'nectar' || s.id === 'retrieve').every((s) => s.continues !== true));
    // …and every step still has a stage of its own, because Skip and Reset land on it cold
    const bare = steps.filter((s) => !s.stage || !s.target || !s.why);
    check('steps: every step has its OWN stage (for Skip and Reset), a marker and a reason line', bare.length === 0, bare.map((s) => s.id).join(','));
  }
  {
    /**
     * THE `applies` PARTITION, under the rule that NOTHING IS LENT. The first version gave a
     * ground-intake build side rollers for the lesson, and players left believing their own robot
     * could take POLLEN out of a FLOWER. So a build is offered a FLOWER step only if its own
     * hardware can do one: AT MOST one of them, and a default build none.
     */
    const specs: { name: string; spec: RobotSpec }[] = [
      ...BB_PRESETS.map((s) => ({ name: s.name, spec: s })),
      { name: 'default', spec: BB_DEFAULT_SPEC },
      { name: 'box-tube dumper', spec: boxTubeSpec() },
      { name: 'side rollers', spec: sideRollerSpec() },
    ];
    const bad: string[] = [];
    const shape: string[] = [];
    for (const { name, spec } of specs) {
      const offered = new TutorialRunner(BIOBUZZ_TUTORIAL, spec).steps.map((s) => s.id);
      const flower = offered.filter((i) => i === 'nectar' || i === 'retrieve');
      if (flower.length > 1) bad.push(`${name}: ${flower.join('+')}`);
      if (offered.slice(0, 5).join() !== LESSON.join() || offered.length !== 5 + flower.length) shape.push(`${name}: ${offered.join(',')}`);
    }
    check(`applies: all ${specs.length} builds are offered AT MOST one FLOWER step`, bad.length === 0, bad.join(' | '));
    check('applies: every build gets the five-step lesson, plus its FLOWER step if it has one', shape.length === 0, shape.join(' | '));
    const presetFlowers = BB_PRESETS.filter((s) => new TutorialRunner(BIOBUZZ_TUTORIAL, s).steps.length !== 5);
    check('applies: the default build gets exactly 5 steps and NO flower step', new TutorialRunner(BIOBUZZ_TUTORIAL, BB_DEFAULT_SPEC).steps.map((s) => s.id).join() === LESSON.join());
    check('applies: so does every shipped preset (none has a Box Tube that carries nectar, none has side rollers)', presetFlowers.length === 0, presetFlowers.map((s) => s.name).join(','));
    const bt = boxTubeSpec();
    const sr = sideRollerSpec();
    const idsOf = (s: RobotSpec): string[] => new TutorialRunner(BIOBUZZ_TUTORIAL, s).steps.map((x) => x.id);
    check('applies: a Box Tube that can carry NECTAR gets the PLACE step, and not the retrieve step', idsOf(bt).includes('nectar') && !idsOf(bt).includes('retrieve'));
    check('applies: …and that build really has both pieces of hardware', !!bbLiftOf(bt) && bbCarriesNectar(bt));
    check('applies: a side-roller build without a Box Tube gets the RETRIEVE step, and not the place step', idsOf(sr).includes('retrieve') && !idsOf(sr).includes('nectar'));
    check('applies: …and that build really is side rollers with no tube', bbIntakeKindOf(sr) === 'siderollers' && !bbLiftOf(sr));
  }

  // ═══════════════════════════════════════════════════════════════════════════
  section('BIOBUZZ content: the lesson, driven end to end in ONE world');
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // THE CHECK THAT THE LESSON IS COMPLETABLE. Step 1 is staged, and from there the script only
  // ever steps the world, ticks the runner and presses Next: drive → capture → garden → shoot →
  // park, with nothing rebuilt. BOTH PHYSICS and BOTH ALLIANCES — the alliances are not a
  // formality on this field: it is POINT-symmetric, so every pose in `tutorial.ts` is written once
  // for blue and mirrored, and a marker written with an x-mirror instead would send red to the
  // wrong half — internally consistent and wrong, which is the failure `bbMirror`'s own header
  // warns about.
  const bbStepWorld = (w: World, c: RobotCommand): void => biobuzzStep(w, SIM_DT, new Map([[0, c]]));
  for (const physics of ['2d', '3d'] as const) {
    for (const alliance of ['blue', 'red'] as const) {
      const tag = `(${physics}, ${alliance})`;
      const w = tutorialWorld(alliance, BB_DEFAULT_SPEC, physics);
      const specBefore = JSON.stringify(w.robots[0]!.spec);
      const log = runLesson(BIOBUZZ_TUTORIAL, BB_DEFAULT_SPEC, w, bbStepWorld, bbPilot, true, 120);
      const r = w.robots[0]!;
      const times = LESSON.map((id) => `${id} ${log.activeTicks[id] === undefined ? 'never' : secs(log.activeTicks[id])}`).join(', ');
      check(`lesson ${tag}: every step latches, in order, and the tutorial finishes`, log.finished && log.latched.join() === LESSON.join(), `latched ${log.latched.join(',') || 'none'}; ${times}; total ${secs(log.ticks)}`);
      check(
        `lesson ${tag}: NOTHING is rebuilt between steps, and finishing asks for no rebuild`,
        log.advances.length === LESSON.length && log.advances.every((x) => !x.rebuild) && log.advances.slice(0, -1).every((x) => x.more) && log.advances[log.advances.length - 1]?.more === false,
        log.advances.map((x) => `${x.more ? 'more' : 'end'}${x.rebuild ? '+REBUILD' : ''}`).join(' '),
      );
      const cap = log.tally.capture ?? [];
      check(
        `lesson ${tag}: the collect tally starts at 0 and RISES to 3, one POLLEN at a time`,
        cap[0] === 0 && cap[cap.length - 1] === 3 && cap.every((v, i) => i === 0 || v === cap[i - 1] + 1),
        cap.join('>'),
      );
      const sh = log.tally.shoot ?? [];
      const firstFull = sh.indexOf(3);
      check(
        `lesson ${tag}: the shoot tally starts at 0 and rises to 3 as POLLEN land`,
        sh[0] === 0 && firstFull > 0 && sh.slice(0, firstFull + 1).every((v, i) => i === 0 || v > sh[i - 1]),
        sh.join('>'),
      );
      // ONCE REACHED, A TALLY STAYS. The tip EMPTIES the cell before `tips` counts it, so a tally
      // read off the cell's contents alone showed 3 / 3, then 0 / 3 for the length of the swing
      // (65 to 89 ticks, measured), then 3 / 3 again. `progressKeeps` holds the card at its best.
      check(
        `lesson ${tag}: the shoot tally on the card never falls back below 3 once it has reached it`,
        (log.fellBack.shoot ?? 0) === 0,
        `read below 3 for ${log.fellBack.shoot ?? 0} ticks (${secs(log.fellBack.shoot ?? 0)}) after reaching it; tally ${sh.join('>')}`,
      );
      check(
        `lesson ${tag}: the HIVE tips, from POLLEN the script launched (at least 3 shots, at least 3 landed)`,
        (w.biobuzz?.hives[alliance].tips ?? 0) > 0 && log.shots >= 3 && log.maxHive >= 3,
        `tips ${w.biobuzz?.hives[alliance].tips}, ${log.shots} shots, ${log.maxHive} in the cell at most`,
      );
      // THE THREE THE COLLECT STEP ASKED FOR ARE ENOUGH: they tip the cell without a trip back for
      // more. If a shot from the marked spot ever misses, this fails.
      check(
        `lesson ${tag}: the hopper the collect step filled is enough to tip (no POLLEN re-collected before the third landed)`,
        log.recollected === 0 && log.maxHive >= 3,
        `${log.recollected} re-collected, ${log.shots} shots in all`,
      );
      check(`lesson ${tag}: the run ends PARKED`, bbParkedNow(r), `${r.pos.x.toFixed(1)},${r.pos.y.toFixed(1)}`);
      check(`lesson ${tag}: world.balls is conserved across the whole run`, log.ballsStart === log.ballsEnd, `${log.ballsStart} → ${log.ballsEnd}`);
      check(`lesson ${tag}: the robot’s spec is untouched by the whole run (nothing lent)`, JSON.stringify(r.spec) === specBefore);
    }
  }
  {
    // THE FLOW PACE ALONE: a player who never presses Next is still carried through the four steps
    // that keep their world, and is left on the last one with Next to press.
    const w = tutorialWorld('red', BB_DEFAULT_SPEC, '2d');
    const log = runLesson(BIOBUZZ_TUTORIAL, BB_DEFAULT_SPEC, w, bbStepWorld, bbPilot, false, 120);
    check(
      'lesson (flow only): with Next never pressed, the four continuing steps move on by themselves',
      log.finished && log.flowed.join() === LESSON.slice(0, 4).join() && log.advances.every((x) => !x.rebuild),
      `flowed ${log.flowed.join(',')}; total ${secs(log.ticks)}`,
    );
  }

  // ═══════════════════════════════════════════════════════════════════════════
  section('BIOBUZZ content: every step on its OWN stage (Skip and Reset)');
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // A step reached by Skip or Reset is staged cold, so each one is asserted from its own pose:
  // conserved, non-vacuous, seated clear of every solid, and completable by following its marker.
  // The default build runs all five; the two FLOWER builds run their FLOWER step (their first five
  // are the same code on a different chassis, and the applies section above holds the list).
  const stageRuns: { name: string; spec: RobotSpec; only?: string }[] = [
    { name: 'default', spec: BB_DEFAULT_SPEC },
    { name: 'box tube', spec: boxTubeSpec(), only: 'nectar' },
    { name: 'side rollers', spec: sideRollerSpec(), only: 'retrieve' },
  ];
  for (const physics of ['2d', '3d'] as const) {
    for (const alliance of ['blue', 'red'] as const) {
      for (const { name, spec, only } of stageRuns) {
        for (const step of new TutorialRunner(BIOBUZZ_TUTORIAL, spec).steps) {
          if (only && step.id !== only) continue;
          const tag = `${step.id} (${physics}, ${alliance}, ${name})`;
          const w = tutorialWorld(alliance, spec, physics);
          const ballsBefore = w.balls.length;
          const specBefore = JSON.stringify(w.robots[0]!.spec);
          BIOBUZZ_TUTORIAL.seedWorld?.(w, 0);
          step.stage?.(w, 0);
          // CONSERVATION. `world.balls` is this game's one conservation authority, so staging may
          // MOVE an element between states but never create or destroy one.
          check(`stage: ${tag} conserves world.balls`, w.balls.length === ballsBefore, `${ballsBefore} → ${w.balls.length}`);
          check(`stage: ${tag} is NON-VACUOUS (done is false at tick 0)`, !step.done(w, 0));
          // NOTHING IS LENT: a stage may move the robot and its cargo, never change what it is
          check(`stage: ${tag} leaves the robot’s spec exactly as built`, JSON.stringify(w.robots[0]!.spec) === specBefore);
          const r0 = w.robots[0]!;
          const posOk = Number.isFinite(r0.pos.x) && Number.isFinite(r0.pos.y) && Math.abs(r0.pos.x) < 71 && Math.abs(r0.pos.y) < 71;
          check(`stage: ${tag} seats the robot inside the field`, posOk, `${r0.pos.x.toFixed(1)},${r0.pos.y.toFixed(1)}`);
          // NOT INSIDE A SOLID: a pose that overlaps a wall, a HIVE or a FLOWER is pushed out by the
          // first ticks of the solve, so a robot left alone must stay where it was put.
          {
            const still = tutorialWorld(alliance, spec, physics);
            step.stage?.(still, 0);
            const p0 = { ...still.robots[0]!.pos };
            const h0 = still.robots[0]!.heading;
            for (let t = 0; t < 30; t++) biobuzzStep(still, SIM_DT, new Map([[0, cmd({})]]));
            const moved = hyp(still.robots[0]!.pos.x - p0.x, still.robots[0]!.pos.y - p0.y);
            const turned = Math.abs(wrapAngle(still.robots[0]!.heading - h0));
            check(`stage: ${tag} seats the robot clear of every solid (left alone for half a second it does not move)`, moved < 0.25 && turned < 0.02, `moved ${moved.toFixed(3)} in, turned ${turned.toFixed(4)} rad`);
            check(`stage: ${tag} is still not done after that half second (nothing completes it but the player)`, !step.done(still, 0));
          }

          let at = -1;
          const ticks = Math.round(BUDGET_S / SIM_DT);
          for (let t = 0; t < ticks; t++) {
            const r = w.robots[0]!;
            biobuzzStep(w, SIM_DT, new Map([[0, bbPilot(step, w, r, step.target?.(w, 0) ?? null)]]));
            if (step.done(w, 0)) {
              at = t;
              break;
            }
          }
          check(
            `drive: ${tag} completes within ${BUDGET_S}s of following its own marker`,
            at >= 0,
            at >= 0 ? secs(at) : 'never',
          );
          // and the robot survived it: a staged pose overlapping a static explodes the solve, and
          // the symptom is a position in the thousands rather than an exception.
          const rEnd = w.robots[0]!;
          check(
            `drive: ${tag} leaves the robot on the field`,
            Number.isFinite(rEnd.pos.x) && Math.abs(rEnd.pos.x) < 80 && Math.abs(rEnd.pos.y) < 80,
            `${rEnd.pos.x.toFixed(1)},${rEnd.pos.y.toFixed(1)}`,
          );
        }
      }
      /**
       * THE RETRIEVE STEP, DRIVEN THE WAY ITS HINT SAYS: "drive a side roller onto the opening".
       * A player reads that as FORWARD with the intake running. The pursuit above strafes along
       * the world x axis and so cannot tell whether the staged pose needs a diagonal; this drives
       * straight ahead in the robot's own frame, which is the only thing a first-time driver will
       * try.
       */
      {
        const spec = sideRollerSpec();
        const step = BIOBUZZ_TUTORIAL.steps.find((s) => s.id === 'retrieve')!;
        const w = tutorialWorld(alliance, spec, physics);
        step.stage?.(w, 0);
        const r = w.robots[0]!;
        const tgt = step.target?.(w, 0);
        const c = tgt ? centreOf(tgt) : { x: 0, y: 0 };
        // how far off the robot's own forward axis the FLOWER is, at the staged pose
        const off = wrapAngle(Math.atan2(c.y - r.pos.y, c.x - r.pos.x) - r.heading);
        let at = -1;
        for (let t = 0; t < Math.round(BUDGET_S / SIM_DT) && at < 0; t++) {
          biobuzzStep(w, SIM_DT, new Map([[0, cmd({ driveY: 0.4, intake: true })]]));
          if (step.done(w, 0)) at = t;
        }
        check(
          `drive: retrieve (${physics}, ${alliance}) completes by driving STRAIGHT FORWARD with the intake on, from its staged pose`,
          at >= 0,
          at >= 0 ? secs(at) : `never: staged with the flower ${((off * 180) / Math.PI).toFixed(1)}° off the robot’s forward axis, ended at ${r.pos.x.toFixed(1)},${r.pos.y.toFixed(1)} with the flower at ${c.x.toFixed(1)},${c.y.toFixed(1)}`,
        );
      }
    }
  }

  // ═══════════════════════════════════════════════════════════════════════════
  section('BIOBUZZ content: the markers');
  // ═══════════════════════════════════════════════════════════════════════════
  {
    const inField = (t: TutorialTarget): boolean =>
      t.kind === 'spot'
        ? Math.abs(t.x) <= 72 && Math.abs(t.y) <= 72 && t.r > 0
        : t.x0 < t.x1 && t.y0 < t.y1 && Math.abs(t.x0) <= 72 && Math.abs(t.x1) <= 72 && Math.abs(t.y0) <= 72 && Math.abs(t.y1) <= 72;
    // red's marker is blue's turned 180° about the centre: this field is POINT-symmetric
    const mirrors = (b: TutorialTarget, r: TutorialTarget): boolean => {
      const eq = (p: number, q: number): boolean => Math.abs(p - q) < 1e-6;
      if (b.kind === 'spot' && r.kind === 'spot') return eq(r.x, -b.x) && eq(r.y, -b.y) && eq(r.r, b.r) && r.label === b.label;
      if (b.kind === 'zone' && r.kind === 'zone') return eq(r.x0, -b.x1) && eq(r.x1, -b.x0) && eq(r.y0, -b.y1) && eq(r.y1, -b.y0) && r.label === b.label;
      return false;
    };
    const show = (t: TutorialTarget | null): string => (t === null ? 'null' : t.kind === 'spot' ? `${t.label}@${t.x.toFixed(1)},${t.y.toFixed(1)}` : `${t.label}[${t.x0.toFixed(1)}..${t.x1.toFixed(1)}, ${t.y0.toFixed(1)}..${t.y1.toFixed(1)}]`);
    for (const { name, spec, only } of stageRuns) {
      const missing: string[] = [];
      const outside: string[] = [];
      const unmirrored: string[] = [];
      const unlabelled: string[] = [];
      for (const step of new TutorialRunner(BIOBUZZ_TUTORIAL, spec).steps) {
        // one build per step, as above: the first five are the same markers on every chassis
        if (only && step.id !== only) continue;
        const t: Partial<Record<Alliance, TutorialTarget | null>> = {};
        for (const alliance of ['blue', 'red'] as const) {
          const w = tutorialWorld(alliance, spec, '2d');
          step.stage?.(w, 0);
          t[alliance] = step.target?.(w, 0) ?? null;
          const m = t[alliance];
          if (!m) missing.push(`${step.id}/${alliance}`);
          else {
            if (!inField(m)) outside.push(`${step.id}/${alliance}: ${show(m)}`);
            if (!/^[A-Z][a-z]/.test(m.label) || words(m.label) > 3) unlabelled.push(`${step.id}: "${m.label}"`);
          }
        }
        if (t.blue && t.red && !mirrors(t.blue, t.red)) unmirrored.push(`${step.id}: blue ${show(t.blue)} vs red ${show(t.red)}`);
      }
      check(`target (${name}): every step marks a place on its staged world, for both alliances`, missing.length === 0, missing.join(','));
      check(`target (${name}): every marker lies inside the field`, outside.length === 0, outside.join(' | '));
      check(`target (${name}): red’s marker is the point-mirror of blue’s`, unmirrored.length === 0, unmirrored.join(' | '));
      check(`target (${name}): every marker’s label is a plain noun phrase, sentence case, three words at most`, unlabelled.length === 0, unlabelled.join(' | '));
    }
    // THE MARKER FOLLOWS THE WORLD. The collect step marks the nearest loose POLLEN, and the shoot
    // step does the same once the hopper is dry — the measured dead end of the first version was
    // "out of pollen" with the marker still on the shooting spot.
    const nearest = (w: World, r: RobotState): { x: number; y: number } | null => {
      let best: { x: number; y: number } | null = null;
      let bd = Infinity;
      for (const b of w.balls) {
        if (b.state.kind !== 'ground' || bbKindOf(b) !== 'pollen') continue;
        const d = hyp(b.pos.x - r.pos.x, b.pos.y - r.pos.y);
        if (d < bd) {
          bd = d;
          best = { x: b.pos.x, y: b.pos.y };
        }
      }
      return best;
    };
    const on = (t: TutorialTarget | null, p: { x: number; y: number } | null): boolean => !!t && !!p && t.kind === 'spot' && t.label === 'Pollen' && Math.abs(t.x - p.x) < 1e-9 && Math.abs(t.y - p.y) < 1e-9;
    for (const alliance of ['blue', 'red'] as const) {
      const capture = BIOBUZZ_TUTORIAL.steps.find((s) => s.id === 'capture')!;
      const shoot = BIOBUZZ_TUTORIAL.steps.find((s) => s.id === 'shoot')!;
      const w = tutorialWorld(alliance, BB_DEFAULT_SPEC, '2d');
      capture.stage?.(w, 0);
      const r = w.robots[0]!;
      const here = capture.target?.(w, 0) ?? null;
      const okHere = on(here, nearest(w, r));
      // put the robot somewhere else (a smoke scene may; a stage may not) and the marker moves
      r.pos = { x: -r.pos.x, y: -r.pos.y };
      const there = capture.target?.(w, 0) ?? null;
      check(
        `target: the collect marker is the loose POLLEN nearest the robot, and follows the robot (${alliance})`,
        okHere && on(there, nearest(w, r)) && show(here) !== show(there),
        `${show(here)} then ${show(there)}`,
      );
      const w2 = tutorialWorld(alliance, BB_DEFAULT_SPEC, '2d');
      shoot.stage?.(w2, 0);
      const r2 = w2.robots[0]!;
      const loaded = shoot.target?.(w2, 0) ?? null;
      const hadPollen = heldPollen(w2);
      // run the hopper dry by launching it: the real way it empties
      for (let t = 0; t < 600 && heldPollen(w2) > 0; t++) biobuzzStep(w2, SIM_DT, new Map([[0, cmd({ fire: true })]]));
      const dry = shoot.target?.(w2, 0) ?? null;
      check(
        `target: the shoot marker is the shooting spot while POLLEN is held, and the nearest loose POLLEN once the hopper is dry (${alliance})`,
        hadPollen > 0 && loaded?.kind === 'spot' && loaded.label !== 'Pollen' && heldPollen(w2) === 0 && on(dry, nearest(w2, r2)),
        `${hadPollen} held: ${show(loaded)}; dry: ${show(dry)}`,
      );
    }
  }

  // ═══════════════════════════════════════════════════════════════════════════
  section('BIOBUZZ content: staging is deterministic');
  // ═══════════════════════════════════════════════════════════════════════════
  {
    // Two worlds of the same seed, staged the same way, must be byte-identical: staging runs at
    // tick 0 of a world a replay would have to rebuild, so a draw from a clock or from
    // `Math.random` here would make a tutorial step a thing that cannot be reproduced.
    const diff: string[] = [];
    for (const { name, spec } of stageRuns) {
      for (const alliance of ['blue', 'red'] as const) {
        for (const step of new TutorialRunner(BIOBUZZ_TUTORIAL, spec).steps) {
          const a = tutorialWorld(alliance, spec, '2d');
          const b = tutorialWorld(alliance, spec, '2d');
          step.stage?.(a, 0);
          step.stage?.(b, 0);
          if (JSON.stringify(a) !== JSON.stringify(b)) diff.push(`${step.id}/${alliance}/${name}`);
        }
      }
    }
    check('stage: two worlds of one seed stage identically, every step, every build, both alliances', diff.length === 0, diff.join(', '));
  }
  {
    // and the HOPPER MIRROR holds: `r.hopper` is the colour list that mirrors every `held` ball
    // pointing at that robot, and a staging that drops one without the other leaves a pip the
    // driver can never fire (`stageBiobuzz`'s own note).
    let bad = '';
    let n = 0;
    for (const { spec } of stageRuns) {
      for (const step of new TutorialRunner(BIOBUZZ_TUTORIAL, spec).steps) {
        for (const alliance of ['blue', 'red'] as const) {
          const w = tutorialWorld(alliance, spec, '2d');
          step.stage?.(w, 0);
          n++;
          const r = w.robots[0]!;
          const held = w.balls.filter((b) => b.state.kind === 'held' && b.state.robot === r.id);
          if (held.length !== r.hopper.length) bad = `${step.id}/${alliance}: held ${held.length} vs hopper ${r.hopper.length}`;
          if (r.hopper.length > bbHopperCap(spec)) bad = `${step.id}/${alliance}: hopper over cap`;
          // a `held` ball with no local offset is the NaN that reaches Rapier as a collider
          // translation — see `giveNectar`'s header.
          for (const b of held) {
            if (b.state.kind === 'held' && (!Number.isFinite(b.state.lx) || !Number.isFinite(b.state.ly))) {
              bad = `${step.id}/${alliance}: held ball ${b.id} has no lx/ly`;
            }
          }
        }
      }
    }
    check(`stage: the hopper mirrors the held set, under the cap, with finite offsets (${n} staged worlds)`, bad === '', bad);
  }
  {
    // THE LESSON'S OWN ARITHMETIC: the collect step asks for 3 and the tip needs 3, so the hopper
    // the first world opens must hold at least 3 once it is full, on every build offered it.
    const short = [...BB_PRESETS, BB_DEFAULT_SPEC, boxTubeSpec(), sideRollerSpec()].filter((s) => bbHopperCap(s) < 3);
    check('stage: every build’s hopper holds the 3 POLLEN the tip needs', short.length === 0, short.map((s) => `${s.name}: ${bbHopperCap(s)}`).join(','));
    const w = tutorialWorld('blue', BB_DEFAULT_SPEC, '2d');
    BIOBUZZ_TUTORIAL.steps[0].stage?.(w, 0);
    const capture = BIOBUZZ_TUTORIAL.steps.find((s) => s.id === 'capture')!;
    const p = capture.progress?.(w, 0);
    check('stage: the first world opens with the collect tally at 0 of 3', p?.have === 0 && p?.need === 3, JSON.stringify(p));
  }

  // ═══════════════════════════════════════════════════════════════════════════
  section('DECODE content: the lesson, the stages, the markers and the copy');
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // ⚠️ DECODE CHECKS IN THE BIOBUZZ SUITE, and it is a deliberate exception with a precedent:
  // `sponsor.ts` rides this suite for the same reason. `scripts/smoke.ts` is SHARDED across
  // processes by `smokeshard.mjs`, which parses it and deals its top-level blocks out — so a new
  // block there wants a cost-table recalibration and a careful read of the no-shared-state rule,
  // for checks that belong beside the engine they exercise. The TUTORIAL lane is one feature's
  // lane, not one game's.
  //
  // DECODE's field is a REFLECTION in x (not point-symmetric like BIOBUZZ's), and its LAUNCH ZONE
  // spans the whole far half rather than belonging to a side, so both alliances are driven here
  // too — a pose written with the wrong mirror lands on the opponent's half.
  {
    const dec = DECODE_TUTORIAL;
    const ids = dec.steps.map((s) => s.id);
    const NONE = coerceSpec({ ...DEFAULT_SPEC, intake: 'none' }, DEFAULT_SPEC, 'decode');
    const builds: { name: string; spec: RobotSpec; lesson: string[] }[] = [
      { name: 'default', spec: DEFAULT_SPEC, lesson: ['drive', 'score', 'intake', 'return'] },
      { name: 'no intake', spec: NONE, lesson: ['drive', 'score', 'load', 'return'] },
    ];
    check('DECODE: ids are unique and kebab-case', new Set(ids).size === ids.length && ids.every((i) => /^[a-z][a-z0-9-]*$/.test(i)), ids.join(','));
    check('DECODE: the no-intake build really has no intake', NONE.intake === 'none' && DEFAULT_SPEC.intake !== 'none', `${NONE.intake} / ${DEFAULT_SPEC.intake}`);
    for (const b of builds) {
      const got = new TutorialRunner(dec, b.spec).steps;
      check(`DECODE (${b.name}): the lesson is ${b.lesson.join(', ')}`, got.map((s) => s.id).join() === b.lesson.join(), got.map((s) => s.id).join(','));
      check(`DECODE (${b.name}): the first step stages the world and every later one CONTINUES it`, got[0].continues !== true && got.slice(1).every((s) => s.continues === true), got.map((s) => (s.continues ? 'c' : '-')).join(''));
    }
    const bare = dec.steps.filter((s) => !s.stage || !s.target || !s.why);
    check('DECODE: every step has its OWN stage (for Skip and Reset), a marker and a reason line', bare.length === 0, bare.map((s) => s.id).join(','));
    const tallied = dec.steps.filter((s) => !!s.progress).map((s) => s.id);
    check('DECODE: the two fill-the-hopper steps carry a tally', tallied.join() === 'intake,load', tallied.join(','));

    const decStepWorld = (w: World, c: RobotCommand): void => decodeStep(w, SIM_DT, new Map([[0, c]]));
    const decPilot = (_s: TutorialStep, _w: World, r: RobotState, t: TutorialTarget | null): RobotCommand => decodePilot(r, t);
    const wheelsInBase = (w: World, a: Alliance): number => {
      const bz = baseZone(a);
      return wheelContacts(w.robots[0]!).filter((p) => p.x > bz.x0 && p.x < bz.x1 && p.y > bz.y0 && p.y < bz.y1).length;
    };

    // ── THE LESSON, END TO END, IN ONE WORLD ──
    for (const b of builds) {
      for (const alliance of ['blue', 'red'] as const) {
        const tag = `(decode, ${alliance}, ${b.name})`;
        const w = decodeWorld(alliance, b.spec);
        const specBefore = JSON.stringify(w.robots[0]!.spec);
        const log = runLesson(dec, b.spec, w, decStepWorld, decPilot, true, 90);
        const times = b.lesson.map((id) => `${id} ${log.activeTicks[id] === undefined ? 'never' : secs(log.activeTicks[id])}`).join(', ');
        check(`lesson ${tag}: every step latches, in order, and the tutorial finishes`, log.finished && log.latched.join() === b.lesson.join(), `latched ${log.latched.join(',') || 'none'}; ${times}; total ${secs(log.ticks)}`);
        check(`lesson ${tag}: NOTHING is rebuilt between steps, and finishing asks for no rebuild`, log.advances.length === b.lesson.length && log.advances.every((x) => !x.rebuild) && log.advances[log.advances.length - 1]?.more === false, log.advances.map((x) => `${x.more ? 'more' : 'end'}${x.rebuild ? '+REBUILD' : ''}`).join(' '));
        const fill = log.tally[b.lesson[2]] ?? [];
        check(
          `lesson ${tag}: the hopper tally starts short and rises to 3, and never falls back`,
          fill.length > 1 && fill[0] < 3 && fill[fill.length - 1] === 3 && fill.every((v, i) => i === 0 || v > fill[i - 1]) && (log.fellBack[b.lesson[2]] ?? 0) === 0,
          fill.join('>'),
        );
        check(`lesson ${tag}: an artifact the script launched was CLASSIFIED`, w.goals[alliance].classifiedCount > 0, `${w.goals[alliance].classifiedCount} classified`);
        check(`lesson ${tag}: the run ends with a wheel in BASE and a full hopper`, wheelsInBase(w, alliance) > 0 && w.robots[0]!.hopper.length === 3, `${wheelsInBase(w, alliance)} wheels, hopper ${w.robots[0]!.hopper.length}`);
        check(`lesson ${tag}: the robot’s spec is untouched by the whole run`, JSON.stringify(w.robots[0]!.spec) === specBefore);
        // A TUTORIAL MUST NOT HAND OUT FOULS. DECODE's penalty engine runs in `freeplay`
        // (`src/sim/penalties.ts` says so in as many words), unlike BIOBUZZ's — so a marker that
        // led through the gate zone, or a launch from outside a launch zone, would bill the player
        // for doing as they were told, in the one mode where nothing is meant to count against them.
        const f = w.match.fouls[alliance];
        check(`lesson ${tag}: following the markers bills no foul against the player`, f.minor === 0 && f.major === 0, `${f.minor} minor, ${f.major} major`);
        check(`lesson ${tag}: no step is over before it can be read (each is active for at least a quarter second)`, b.lesson.every((id) => (log.activeTicks[id] ?? 0) >= 15), times);
      }
    }
    {
      const w = decodeWorld('blue', DEFAULT_SPEC);
      const log = runLesson(dec, DEFAULT_SPEC, w, decStepWorld, decPilot, false, 90);
      check(
        'lesson (decode, flow only): with Next never pressed, the three continuing steps move on by themselves',
        log.finished && log.flowed.join() === 'drive,score,intake' && log.advances.every((x) => !x.rebuild),
        `flowed ${log.flowed.join(',')}; total ${secs(log.ticks)}`,
      );
    }

    // ── EVERY STEP ON ITS OWN STAGE ──
    for (const b of builds) {
      for (const alliance of ['blue', 'red'] as const) {
        for (const step of new TutorialRunner(dec, b.spec).steps) {
          const tag = `${step.id} (decode, ${alliance}, ${b.name})`;
          const w = decodeWorld(alliance, b.spec);
          const ballsBefore = w.balls.length;
          const specBefore = JSON.stringify(w.robots[0]!.spec);
          step.stage?.(w, 0);
          check(`stage: ${tag} conserves world.balls`, w.balls.length === ballsBefore, `${ballsBefore} → ${w.balls.length}`);
          check(`stage: ${tag} is NON-VACUOUS (done is false at tick 0)`, !step.done(w, 0));
          check(`stage: ${tag} leaves the robot’s spec exactly as built`, JSON.stringify(w.robots[0]!.spec) === specBefore);
          const r0 = w.robots[0]!;
          const heldBalls = w.balls.filter((x) => x.state.kind === 'held' && x.state.robot === r0.id).length;
          check(`stage: ${tag} keeps the hopper mirroring the held set`, heldBalls === r0.hopper.length, `held ${heldBalls} vs hopper ${r0.hopper.length}`);
          {
            // clear of every solid AND of every artifact: nothing the stage put down, and nothing
            // the field staged, is shoved by the first half second
            const still = decodeWorld(alliance, b.spec);
            step.stage?.(still, 0);
            const p0 = { ...still.robots[0]!.pos };
            const ground = still.balls.filter((x) => x.state.kind === 'ground').map((x) => ({ id: x.id, x: x.pos.x, y: x.pos.y }));
            for (let t = 0; t < 30; t++) decodeStep(still, SIM_DT, new Map([[0, cmd({})]]));
            const moved = hyp(still.robots[0]!.pos.x - p0.x, still.robots[0]!.pos.y - p0.y);
            let shoved = 0;
            for (const gnd of ground) {
              const now = still.balls.find((x) => x.id === gnd.id);
              // one the human player has since picked off the loading zone's floor is not a shove
              if (now && now.state.kind === 'ground') shoved = Math.max(shoved, hyp(now.pos.x - gnd.x, now.pos.y - gnd.y));
            }
            check(`stage: ${tag} seats the robot clear of every solid and every artifact`, moved < 0.25 && shoved < 0.05, `robot moved ${moved.toFixed(3)} in, an artifact ${shoved.toFixed(3)} in`);
          }
          let at = -1;
          const ticks = Math.round(BUDGET_S / SIM_DT);
          for (let t = 0; t < ticks; t++) {
            decodeStep(w, SIM_DT, new Map([[0, decodePilot(w.robots[0]!, step.target?.(w, 0) ?? null)]]));
            if (step.done(w, 0)) {
              at = t;
              break;
            }
          }
          check(
            `drive: ${tag} completes within ${BUDGET_S}s of following its own marker`,
            at >= 0,
            at >= 0 ? secs(at) : `never (launchZone=${robotInLaunchZone(w.robots[0]!)}, classified=${w.goals[alliance].classifiedCount}, hopper=${w.robots[0]!.hopper.length}, wheelsInBase=${wheelsInBase(w, alliance)})`,
          );
          const f = w.match.fouls[alliance];
          check(`drive: ${tag} bills no foul against the player`, f.minor === 0 && f.major === 0, `${f.minor} minor, ${f.major} major`);
        }
      }
    }
    {
      // the score step is staged INSIDE a launch zone for every chassis (the old pose had one
      // corner of an 18 in robot in it, and none of a smaller one), so its marker is the goal
      const out: string[] = [];
      for (const b of builds) {
        for (const alliance of ['blue', 'red'] as const) {
          const w = decodeWorld(alliance, b.spec);
          const score = dec.steps.find((s) => s.id === 'score')!;
          score.stage?.(w, 0);
          if (!robotInLaunchZone(w.robots[0]!) || score.target?.(w, 0)?.label !== 'Your goal') out.push(`${b.name}/${alliance}`);
        }
      }
      check('stage: DECODE’s score step opens inside a launch zone with the goal marked, on every build', out.length === 0, out.join(','));
    }

    // ── THE MARKERS ──
    {
      const inField = (t: TutorialTarget): boolean =>
        t.kind === 'spot' ? Math.abs(t.x) <= 72 && Math.abs(t.y) <= 72 && t.r > 0 : t.x0 < t.x1 && t.y0 < t.y1 && Math.abs(t.x0) <= 72 && Math.abs(t.x1) <= 72 && Math.abs(t.y0) <= 72 && Math.abs(t.y1) <= 72;
      // DECODE reflects in x: red's marker is blue's with x negated and y untouched
      const mirrors = (bl: TutorialTarget, rd: TutorialTarget): boolean => {
        const eq = (p: number, q: number): boolean => Math.abs(p - q) < 1e-6;
        if (bl.kind === 'spot' && rd.kind === 'spot') return eq(rd.x, -bl.x) && eq(rd.y, bl.y) && eq(rd.r, bl.r) && rd.label === bl.label;
        if (bl.kind === 'zone' && rd.kind === 'zone') return eq(rd.x0, -bl.x1) && eq(rd.x1, -bl.x0) && eq(rd.y0, bl.y0) && eq(rd.y1, bl.y1) && rd.label === bl.label;
        return false;
      };
      const show = (t: TutorialTarget | null | undefined): string => (!t ? 'null' : `${t.label}@${centreOf(t).x.toFixed(1)},${centreOf(t).y.toFixed(1)}`);
      const bad: string[] = [];
      for (const b of builds) {
        for (const step of new TutorialRunner(dec, b.spec).steps) {
          const t: Partial<Record<Alliance, TutorialTarget | null>> = {};
          for (const alliance of ['blue', 'red'] as const) {
            const w = decodeWorld(alliance, b.spec);
            step.stage?.(w, 0);
            t[alliance] = step.target?.(w, 0) ?? null;
            const m = t[alliance];
            if (!m) bad.push(`${step.id}/${alliance}/${b.name}: no marker`);
            else if (!inField(m)) bad.push(`${step.id}/${alliance}/${b.name}: ${show(m)} is off the field`);
            else if (!/^[A-Z][a-z]/.test(m.label) || words(m.label) > 3) bad.push(`${step.id}: label "${m.label}"`);
          }
          if (t.blue && t.red && !mirrors(t.blue, t.red)) bad.push(`${step.id}/${b.name}: blue ${show(t.blue)} vs red ${show(t.red)}`);
        }
      }
      check('target (decode): every step marks a place inside the field for both alliances, and red’s is the x-mirror of blue’s', bad.length === 0, bad.join(' | '));
      // the marker never sends a robot across the field: an artifact marked is on its own half and
      // outside both loading zones, whatever is nearer
      const stray: string[] = [];
      for (const alliance of ['blue', 'red'] as const) {
        const w = decodeWorld(alliance, DEFAULT_SPEC);
        const intake = dec.steps.find((s) => s.id === 'intake')!;
        intake.stage?.(w, 0);
        const r = w.robots[0]!;
        const side = Math.sign(r.pos.x);
        for (const p of [{ x: 0, y: 0 }, { x: -side * 50, y: -10 }, { x: -side * 60, y: -60 }, { x: side * 60, y: -60 }]) {
          r.pos = { ...p };
          const m = intake.target?.(w, 0) ?? null;
          if (!m || m.kind !== 'spot' || m.x * side < 0 || (Math.abs(m.x) > 49 && m.y < -49)) stray.push(`${alliance} from ${p.x},${p.y}: ${show(m)}`);
        }
      }
      check('target (decode): the artifact marked is always on the robot’s own half and outside the loading zones', stray.length === 0, stray.join(' | '));
      // and the score marker follows the situation: the goal with something to launch in a zone,
      // the zone when outside one, an artifact when the hopper is dry
      for (const alliance of ['blue', 'red'] as const) {
        const score = dec.steps.find((s) => s.id === 'score')!;
        const w = decodeWorld(alliance, DEFAULT_SPEC);
        score.stage?.(w, 0);
        const r = w.robots[0]!;
        const inZone = score.target?.(w, 0)?.label;
        const keep = { ...r.pos };
        r.pos = { x: keep.x, y: -30 };
        const outZone = score.target?.(w, 0)?.label;
        r.pos = keep;
        let dryInFlight: string | undefined;
        for (let t = 0; t < 600 && r.hopper.length > 0; t++) {
          decodeStep(w, SIM_DT, new Map([[0, cmd({ fire: true })]]));
          if (r.hopper.length === 0) dryInFlight = score.target?.(w, 0)?.label;
        }
        for (let t = 0; t < 600; t++) decodeStep(w, SIM_DT, new Map([[0, cmd({})]]));
        const dry = score.target?.(w, 0)?.label;
        check(
          `target (decode, ${alliance}): the score marker is the goal, the launch zone when outside one, and an artifact only once the hopper is dry AND the shots have landed`,
          inZone === 'Your goal' && outZone === 'Launch zone' && dryInFlight === 'Your goal' && dry === 'Artifact',
          `in zone: ${inZone}; outside: ${outZone}; dry with shots in the air: ${dryInFlight}; dry: ${dry}`,
        );
      }
    }
    {
      // staging is deterministic here too
      const diff: string[] = [];
      for (const b of builds) {
        for (const step of new TutorialRunner(dec, b.spec).steps) {
          const a = decodeWorld('blue', b.spec);
          const c = decodeWorld('blue', b.spec);
          step.stage?.(a, 0);
          step.stage?.(c, 0);
          if (JSON.stringify(a) !== JSON.stringify(c)) diff.push(`${step.id}/${b.name}`);
        }
      }
      check('stage: two DECODE worlds of one seed stage identically', diff.length === 0, diff.join(','));
    }
  }
}

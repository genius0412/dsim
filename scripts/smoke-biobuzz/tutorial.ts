import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROBOT_PRESETS, SIM_DT } from '../../src/config';
import { rot, wrapAngle } from '../../src/math';
import type { Alliance, Physics, RobotCommand, RobotSpec, RobotState, World } from '../../src/types';
import { PLAYER_ASSISTS, coerceAssists, coerceSpec, type RobotSetup } from '../../src/sim/spawn';
import { moduleFor } from '../../src/games';
import { DEFAULT_BINDINGS, cloneBindings, setActionMode } from '../../src/input/bindings';
import { TutorialRunner, tutorialAssists } from '../../src/tutorial/runner';
import { markTutorialSeen, tutorialSeen } from '../../src/tutorial/flag';
import { TUTORIAL_SEEN_KEY } from '../../src/storageKeys';
import { control, driveHint, hintText } from '../../src/tutorial/hints';
import type { TutorialHintCtx, TutorialSpec, TutorialStep } from '../../src/tutorial/types';
import { BIOBUZZ_TUTORIAL } from '../../src/games/biobuzz/tutorial';
import { createBiobuzzWorld } from '../../src/games/biobuzz/spawn';
import { biobuzzStep } from '../../src/games/biobuzz/step';
import { BB_DEFAULT_SPEC } from '../../src/games/biobuzz/robotConfig';
import { BB_FLOWERS, BB_GARDEN, BB_HIVE_CELL_DY, BB_HIVE_X, BB_LZ } from '../../src/games/biobuzz/config';
import { bbCarriesNectar, bbIntakeKindOf, bbLiftOf } from '../../src/games/biobuzz/mechs';
import { BB_INTAKE_MOUNTS, bbIntakeEdges } from '../../src/games/biobuzz/mounts';
import { bbFlowerInReach } from '../../src/games/biobuzz/robot';
import { bbHopperCap } from '../../src/games/biobuzz/robot';
import { DECODE_TUTORIAL } from '../../src/games/decode/tutorial';
import { createWorld as createDecodeWorld, DEFAULT_SPEC } from '../../src/sim/spawn';
import { step as decodeStep } from '../../src/sim/world';
import { robotInLaunchZone } from '../../src/sim/robot';
import { baseZone, goalCenter, loadZone, viewAngleOf } from '../../src/sim/field';
import { wheelContacts } from '../../src/sim/physics';
import { BB_PRESET_LIST } from '../../src/games/biobuzz/presets';
import { touchButtonsFor } from '../../src/ui/mobileActions';
import type { Check } from './harness';

/**
 * THE TUTORIAL LANE — roadmap item 6's verification.
 *
 * Two halves, and they fail for different reasons:
 *
 *  • THE ENGINE (`src/tutorial/`): the runner's state machine, the `applies` partition, the
 *    per-device flag, and that every hint names the PLAYER's bindings rather than the defaults.
 *    Pure, fast, no physics.
 *
 *  • THE CONTENT (`src/games/biobuzz/tutorial.ts`): every step is STAGED and then DRIVEN to
 *    completion by a scripted driver, under BOTH physics pipelines and for BOTH alliances.
 *
 * ── THE TWO CLAIMS THAT MATTER, AND WHY BOTH ARE NEEDED ───────────────────────
 * A step check that only asserted "the predicate went true" would pass for a step that was
 * ALREADY true on the staged world, and that failure is invisible in play: the card flashes
 * past and the player learns nothing. So every step is asserted twice —
 *
 *    NON-VACUOUS  `done` is FALSE on the freshly staged world; and
 *    COMPLETABLE  `done` becomes TRUE within the budget, driven by commands.
 *
 * The first one has already earned its place: the SHOOT step's predicate was
 * `contents.length > 0`, and the field stages three NECTAR in every up CELL, so it was true at
 * tick 0 for both alliances. It is `cellPollen(...) > 0` now.
 *
 * ── THE SCRIPTED DRIVER IS NOT A BOT ──────────────────────────────────────────
 * `bot.ts`'s policy plays the GAME; a tutorial step asks for one specific thing, and a policy
 * that decided to go and collect POLLEN instead would make a completable step look impossible.
 * So each step has a few lines of pursuit here. It drives HOLONOMICALLY (`driveY` forward,
 * `driveX` strafe) with the heading held, because two of the steps are staged with a mechanism
 * pointed at a FLOWER and a driver that turned toward its target would swing that mechanism off
 * it — which is exactly the bug this lane caught while it was being written.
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
 * The robot setup `GameController` builds for a step: the assists a player who loaded this build has
 * (`coerceAssists`, every one on unless the build says otherwise), through the app's own
 * `tutorialAssists`. It was a hand-written set with auto fire and auto intake off while the app left
 * them on, and DECODE's pick-up step could not be finished by a real player with this lane green.
 */
function tutorialSetup(alliance: Alliance, spec: RobotSpec): RobotSetup {
  return {
    id: 0,
    alliance,
    spec,
    assists: tutorialAssists(coerceAssists(spec.assists, PLAYER_ASSISTS)),
    startIndex: 0,
  };
}

/** the world the controller builds for a tutorial run: FREE DRIVE, one robot, no bots. */
function tutorialWorld(alliance: Alliance, spec: RobotSpec, physics: Physics): World {
  return createBiobuzzWorld('free', 20260918, [tutorialSetup(alliance, spec)], undefined, physics);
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
  if (r.spec.drivetrain === 'tank') {
    // a tank turns onto its target, nose or tail first, and then drives
    const to = wrapAngle(Math.atan2(dy, dx) - r.heading);
    const back = Math.abs(to) > Math.PI / 2;
    const err = back ? wrapAngle(to + Math.PI) : to;
    const turn = Math.max(-1, Math.min(1, err * 2)) * 0.6;
    const fwd = Math.abs(err) < 0.35 ? (back ? -gain : gain) * 0.8 : 0;
    return cmd({ leftDrive: fwd - turn, rightDrive: fwd + turn });
  }
  // field-centric: the stick is the world bearing seen from the driver's side of the field
  if (r.fieldCentric) {
    const f = rot({ x: dx / d, y: dy / d }, viewAngleOf(r.alliance));
    return cmd({ driveX: f.x * gain, driveY: f.y * gain });
  }
  // robot-centric: `driveY` is forward (+x robot) and `driveX` strafes RIGHT (−y robot) —
  // `src/sim/robot.ts`'s own comment on the stick vector.
  const l = rot({ x: dx / d, y: dy / d }, -r.heading);
  return cmd({ driveY: l.x * gain, driveX: -l.y * gain });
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

/**
 * STRAIGHT ON, which is all a FLOWER step asks: it stages the mechanism in line with the FLOWER. A tank
 * drives along its own heading, toward the wall or (a mechanism on its flank) along it.
 */
function intoFlower(r: RobotState, gain: number): RobotCommand {
  const sgn = r.alliance === 'blue' ? 1 : -1;
  if (r.spec.drivetrain !== 'tank') return toward(r, r.pos.x + sgn * 24, r.pos.y, gain);
  const g = Math.cos(r.heading) * sgn < -0.5 ? -gain : gain;
  return cmd({ leftDrive: g, rightDrive: g });
}

/** the kit's default in tank form, and a ramp on every mouth the builder offers one on */
const BB_TANK: RobotSpec = coerceSpec({ ...BB_DEFAULT_SPEC, name: 'default tank', drivetrain: 'tank' }, BB_DEFAULT_SPEC, 'biobuzz');
const BB_TROWEL = BB_PRESET_LIST.find((p) => p.name === 'Trowel')!;
const BB_RAMPS: RobotSpec[] = BB_INTAKE_MOUNTS.flatMap((mount) =>
  bbIntakeEdges(mount).flatMap((edge) =>
    (['mecanum', 'tank'] as const).map((drivetrain) =>
      coerceSpec(
        {
          ...BB_TROWEL,
          name: `${drivetrain} ramp ${mount}/${edge}`,
          drivetrain,
          intakeMount: mount,
          bbMech: { ...BB_TROWEL.bbMech!, intake: { kind: 'ramp', feed: 'mixed', rampEdge: edge } },
        },
        BB_DEFAULT_SPEC,
        'biobuzz',
      ),
    ),
  ),
);
/** a Box Tube on a flank and on a corner, on a drivetrain that cannot strafe onto a FLOWER */
const BB_TANK_TUBES: RobotSpec[] = (['left', 'frontright'] as const).map((mount) =>
  coerceSpec({ ...BB_TANK, name: `tank tube ${mount}`, bbMech: { ...BB_TROWEL.bbMech!, lift: { kind: 'vslide', mount }, intake: { kind: 'sweeper', feed: 'mixed' } } }, BB_DEFAULT_SPEC, 'biobuzz'),
);

/** ten seconds with nobody at the controls: true when the step finished itself */
function finishesAlone(step: TutorialStep, w: World, tick: typeof biobuzzStep): boolean {
  step.stage?.(w, 0);
  for (let t = 0; t < Math.round(10 / SIM_DT); t++) {
    tick(w, SIM_DT, new Map([[0, cmd({})]]));
    if (step.done(w, 0)) return true;
  }
  return false;
}

/**
 * THE BUTTONS THE CARD DOES NOT NAME, of the ones the scripted driver just used: "following the card"
 * is only proven if every press it made is one the card asked for, on a keyboard, a pad and a phone.
 */
function unnamed(step: TutorialStep, spec: RobotSpec, used: ReadonlySet<TeachKey>): string[] {
  return DEVICES.flatMap(([device, d]) => {
    const c = { bindings: DEFAULT_BINDINGS, spec, ...d };
    const keys = step.hint(c).flatMap((p) => (typeof p === 'string' ? [] : [p.key]));
    return [...used].filter((k) => !keys.includes(control(c, k, k).key)).map((k) => `${device}: ${k}`);
  });
}
const TEACH_KEYS = ['intake', 'fire', 'bbRamp', 'bbPlaceNectar'] as const;
type TeachKey = (typeof TEACH_KEYS)[number];
const DEVICES = [
  ['keyboard', { gamepad: false, touch: false }],
  ['gamepad', { gamepad: true, touch: false }],
  ['touch', { gamepad: false, touch: true }],
] as const;

/** the scripted driver for one step, per tick. */
function driveFor(step: TutorialStep, world: World, r: RobotState): RobotCommand {
  const a = r.alliance;
  const sgn = a === 'blue' ? 1 : -1;
  switch (step.id) {
    case 'drive': {
      const g = BB_GARDEN[a];
      return toward(r, (g.x0 + g.x1) / 2, (g.y0 + g.y1) / 2);
    }
    case 'capture': {
      const g = BB_GARDEN[a];
      const cx = (g.x0 + g.x1) / 2;
      const cy = (g.y0 + g.y1) / 2;
      // the nearest GROUND element in the alliance's own garden corner — the staged line of four
      // plus the POLLEN the step's own staging dropped there to free a hopper slot
      const near = world.balls
        .filter((b) => b.state.kind === 'ground')
        .filter((b) => Math.abs(b.pos.x - cx) < 30 && Math.abs(b.pos.y - cy) < 24)
        .sort(
          (p, q) =>
            (p.pos.x - r.pos.x) ** 2 + (p.pos.y - r.pos.y) ** 2 -
            ((q.pos.x - r.pos.x) ** 2 + (q.pos.y - r.pos.y) ** 2),
        )[0];
      return { ...(near ? toward(r, near.pos.x, near.pos.y) : cmd({})), intake: true };
    }
    case 'shoot':
    case 'tip': {
      // close to a standoff on the up CELL's own (outboard) side and hold fire; the turret aims
      const cx = sgn * BB_HIVE_X;
      const cy = sgn * (BB_HIVE_CELL_DY + 22);
      return { ...toward(r, cx, cy, 0.6), fire: true };
    }
    case 'nectar':
      return { ...intoFlower(r, 0.35), bbPlaceNectar: bbFlowerInReach(world, r) !== null };
    case 'retrieve': {
      // a ramp build presses its ramp button first and gives it the second a person would
      const ramp = bbIntakeKindOf(r.spec) === 'ramp';
      const down = !ramp || world.time > 1;
      return { ...(down ? intoFlower(r, 0.35) : cmd({})), intake: true, bbRamp: ramp && world.time < 0.2 };
    }
    case 'park': {
      const z = BB_LZ[a];
      return toward(r, (z.x0 + z.x1) / 2, (z.y0 + z.y1) / 2);
    }
    default:
      return cmd({});
  }
}

/** seconds of scripted driving each step gets. Every step currently completes inside 4 s of
 *  perfect driving (the slowest is the TIP, whose 4-second swing it has to wait out), so this is
 *  2× headroom — enough that a real regression fails rather than a slow tick. */
const BUDGET_S = 10;

export function tutorialChecks(check: Check): void {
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
  {
    const runner = new TutorialRunner(BIOBUZZ_TUTORIAL, BB_DEFAULT_SPEC);
    const n = runner.steps.length;
    check('runner: the step list is non-empty for the default build', n > 0, `${n} steps`);
    check('runner: it starts on step 0, not finished', runner.index === 0 && !runner.isFinished);
    const ctx: TutorialHintCtx = { bindings: DEFAULT_BINDINGS, gamepad: false, touch: false };
    const v0 = runner.view(ctx);
    check('runner: the view numbers the ACTIVE steps', v0.count === n && v0.index === 0, `${v0.index + 1}/${v0.count}`);
    check('runner: the view carries the step id and a composed hint', v0.id === runner.steps[0].id && v0.hint.length > 0);
    // walk it to the end
    let advances = 0;
    while (runner.advance()) advances++;
    check('runner: advance() walks every step and then reports finished', advances === n - 1 && runner.isFinished, `${advances} advances of ${n}`);
    const vEnd = runner.view(ctx);
    check('runner: the finished view says so and holds a sign-off line', vEnd.finished && vEnd.hint.length > 0, vEnd.title);
    // 12-16: the card's eyebrow says "Tutorial complete", so the title is the NEXT ACTION, not a
    // second way of saying it, and the hint carries no dash appositive or reassurance.
    check('runner: the finished title points at Solo Practice rather than repeating "complete"', /Solo practice/i.test(vEnd.title) && !/complete/i.test(vEnd.title), vEnd.title);
    check('runner: the finished hint has no dash', !/[—–]/.test(hintText(vEnd.hint)), hintText(vEnd.hint));
    check('runner: advance() past the end stays finished rather than throwing', runner.advance() === false);
    {
      // the last card says what the assists will do, only when this robot has them on
      const end = (c: Partial<TutorialHintCtx>): string => hintText(runner.view({ ...ctx, ...c }).hint);
      const both = end({ autoFire: true, autoIntake: true, spec: DEFAULT_SPEC });
      check('runner: the finished card says the robot fires and picks up by itself in a match, and where to change it', /In a match, your robot fires and picks up for you\. Change that in Configure\.$/.test(both) && both.split(/\s+/).length <= 25, both);
      check('runner: …names only the assist that is on', /your robot picks up for you/.test(end({ autoIntake: true, spec: DEFAULT_SPEC })) && /your robot fires for you/.test(end({ autoFire: true, autoIntake: true, spec: { ...DEFAULT_SPEC, intake: 'none' } })));
      check('runner: …and says nothing of them when both are off', !/your robot/.test(end({})), end({}));
    }
    {
      const own = { ...PLAYER_ASSISTS };
      const run = tutorialAssists(own);
      check('assists: a step runs with auto fire and auto intake off, and the player’s own are untouched', !run.autoFire && !run.autoIntake && run.fieldCentric === own.fieldCentric && own.autoFire && own.autoIntake);
      const game = readFileSync(join(root, 'src/game.ts'), 'utf8');
      check('assists: the app builds a step’s robot through the same helper as this lane, and hands the player’s back after the last step', /assists: this\.tutorial && !this\.tutorial\.isFinished \? tutorialAssists\(s\.assists\) : s\.assists,/.test(game));
      const view = readFileSync(join(root, 'src/ui/GameView.tsx'), 'utf8');
      check('a 3D physics chunk that fails to load leaves the tutorial a tutorial (the run’s settings, not the saved ones)', /effectiveSettings = \{ \.\.\.effectiveSettings, practicePhysics: '2d' \}/.test(view));
    }
    // STAGING IS A NO-OP ONCE FINISHED — this is what makes the last rebuild an ordinary free
    // drive rather than a seventh staged step.
    const w = tutorialWorld('blue', BB_DEFAULT_SPEC, '2d');
    const before = JSON.stringify(w);
    runner.stage(w, 0);
    check('runner: stage() on a finished tutorial changes nothing', JSON.stringify(w) === before);
  }
  {
    // the NUDGE fires on the step's own `nudgeS`, and never advances by itself
    const one: TutorialSpec = {
      game: 'biobuzz',
      steps: [{ id: 'never', title: 'Never', hint: () => ['x'], done: () => false, nudgeS: 1 }],
    };
    const runner = new TutorialRunner(one, BB_DEFAULT_SPEC);
    const w = tutorialWorld('blue', BB_DEFAULT_SPEC, '2d');
    const ctx: TutorialHintCtx = { bindings: DEFAULT_BINDINGS, gamepad: false, touch: false };
    runner.stage(w, 0);
    for (let t = 0; t < 30; t++) runner.tick(w, 0);
    check('runner: not stuck before nudgeS', !runner.view(ctx).stuck, `${runner.view(ctx).elapsedS.toFixed(2)}s`);
    for (let t = 0; t < 40; t++) runner.tick(w, 0);
    const v = runner.view(ctx);
    check('runner: stuck once nudgeS has passed', v.stuck, `${v.elapsedS.toFixed(2)}s`);
    check('runner: …and it has NOT advanced on its own', runner.index === 0 && !runner.isFinished);
    runner.replay();
    check('runner: replay() resets the nudge clock', !runner.view(ctx).stuck);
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

  // ═══════════════════════════════════════════════════════════════════════════
  section('the engine: hints name the PLAYER’s bindings');
  // ═══════════════════════════════════════════════════════════════════════════
  {
    const shoot = BIOBUZZ_TUTORIAL.steps.find((s) => s.id === 'shoot')!;
    const kb: TutorialHintCtx = { bindings: DEFAULT_BINDINGS, gamepad: false, touch: false };
    check('hint: the default fire binding renders as SPACE', hintText(shoot.hint(kb)).includes('SPACE'), hintText(shoot.hint(kb)));
    // REBIND IT. This is the whole reason a hint is a function of the bindings: a tutorial that
    // told a player to press a key they had moved would be worse than one with no hints at all.
    const rebound = cloneBindings(DEFAULT_BINDINGS);
    rebound.keys.fire = ['j'];
    const reb: TutorialHintCtx = { bindings: rebound, gamepad: false, touch: false };
    check('hint: a rebound fire key renders as the NEW key', hintText(shoot.hint(reb)).includes('J') && !hintText(shoot.hint(reb)).includes('SPACE'), hintText(shoot.hint(reb)));
    // A PAD IN THEIR HANDS ⇒ name the button, not the key.
    const pad: TutorialHintCtx = { bindings: DEFAULT_BINDINGS, gamepad: true, touch: false };
    check('hint: with a pad connected it names the pad button (RT)', hintText(shoot.hint(pad)).includes('RT'), hintText(shoot.hint(pad)));
    check('hint: …and does not also name the key', !hintText(shoot.hint(pad)).includes('SPACE'));
    // HOLD OR TOGGLE (`ControlBindings.modes`): a player who set Shoot or Intake to Toggle is told to
    // press it, not hold it. The on-screen pad's buttons are always held, so touch keeps "held".
    {
      const capture = BIOBUZZ_TUTORIAL.steps.find((s) => s.id === 'capture')!;
      const tip = BIOBUZZ_TUTORIAL.steps.find((s) => s.id === 'tip')!;
      const dIntake = DECODE_TUTORIAL.steps.find((s) => s.id === 'intake')!;
      const dScore = DECODE_TUTORIAL.steps.find((s) => s.id === 'score')!;
      const tog = setActionMode(setActionMode(DEFAULT_BINDINGS, 'fire', 'toggle'), 'intake', 'toggle');
      const ctx = (gamepad: boolean, touch: boolean): TutorialHintCtx => ({ bindings: tog, gamepad, touch });
      const t = (s: TutorialStep, c: TutorialHintCtx): string => hintText(s.hint(c));
      check(
        'hint: on the native Hold the copy is unchanged (hold SPACE, SHIFT held)',
        t(shoot, kb).includes('hold SPACE') && t(tip, kb).includes('Hold SPACE') && t(capture, kb).includes('with SHIFT held') &&
          t(dScore, kb).startsWith('Hold SPACE') && t(dIntake, kb).includes('with SHIFT held'),
        `${t(shoot, kb)} | ${t(capture, kb)}`,
      );
      check(
        'hint: Shoot on Toggle says press, on the keyboard and on a pad',
        t(shoot, ctx(false, false)).includes('press SPACE') && t(tip, ctx(false, false)).includes('Press SPACE') &&
          t(dScore, ctx(false, false)).startsWith('Press SPACE') && t(shoot, ctx(true, false)).includes('press RT') &&
          !/hold/i.test(t(shoot, ctx(false, false)) + t(tip, ctx(false, false))),
        `${t(shoot, ctx(false, false))} | ${t(tip, ctx(true, false))}`,
      );
      check(
        'hint: Intake on Toggle says "toggled on" instead of "held"',
        t(capture, ctx(false, false)).includes('with SHIFT toggled on') && t(dIntake, ctx(false, false)).includes('with SHIFT toggled on'),
        t(capture, ctx(false, false)),
      );
      check(
        'hint: the on-screen pad keeps the hold wording whatever the mode (its buttons are held)',
        t(capture, ctx(false, true)).includes('with INTAKE held') && t(tip, ctx(false, true)).includes('Hold SHOOT'),
        `${t(capture, ctx(false, true))} | ${t(tip, ctx(false, true))}`,
      );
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
    for (const s of [...BIOBUZZ_TUTORIAL.steps, ...DECODE_TUTORIAL.steps]) {
      const t = hintText(s.hint({ bindings: noUp, gamepad: false, touch: false }));
      if (!/has no key/.test(t)) continue;
      check(`hint: ${s.id} with an unbound nested key is exactly the one line`, /^\w[\w ]* has no key\. Bind one in Controls\.$/.test(t), t);
    }
    // the DRIVE hint: the four translation keys on a keyboard, the stick pick on a pad
    const dk = hintText(driveHint(kb));
    check('hint: the drive line names the four bound translation keys', ['W', 'A', 'S', 'D'].every((k) => dk.includes(k)), dk);
    const dp = hintText(driveHint(pad));
    check('hint: on a pad it names the chosen drive stick instead', /left stick/i.test(dp) && /right stick/i.test(dp), dp);
    /* ⚠️ 'C', NOT 'Z': `bbPlace` shares Chain Reaction's claw key now (owner, 2026-09-22 —
       the defaults must be allowed duplicates across games, by ROLE, or they run out of keys).
       The old NAME of this check was "falls back to the key when the action has no pad twin",
       which describes a case that no longer exists at all: `bbPass` was the last action with no
       pad button and it shares L3 now, so `PAD_DEFAULT_EXEMPT` is empty and the shared suite
       asserts it. What this actually tests is that a KEYBOARD context names the key. */
    check('control(): a keyboard context names the bound KEY', control(kb, 'bbPlace').key === 'C', control(kb, 'bbPlace').key);
    // A PHONE HAS NO KEYBOARD. A hint that said "hold SHIFT" under two on-screen joysticks is the
    // same failure as naming an unbound key, one device further along — measured at 375px while
    // this was being built, which is why `touch` is in the context at all.
    const touch: TutorialHintCtx = { bindings: DEFAULT_BINDINGS, gamepad: false, touch: true };
    check('hint: on touch the fire control is the on-screen SHOOT button', hintText(shoot.hint(touch)).includes('SHOOT') && !hintText(shoot.hint(touch)).includes('SPACE'), hintText(shoot.hint(touch)));
    check('hint: on touch the drive line names the sticks, not WASD', hintText(driveHint(touch)).includes('stick') && !hintText(driveHint(touch)).includes('W’’'.slice(0, 1) + 'ASD'), hintText(driveHint(touch)));
    check('hint: a PAD still wins over touch (a pad on a tablet is what is in their hands)', hintText(shoot.hint({ bindings: DEFAULT_BINDINGS, gamepad: true, touch: true })).includes('RT'));
    // and the PARK clause, which names a key with no on-screen button, is DROPPED on touch
    const park = BIOBUZZ_TUTORIAL.steps.find((s) => s.id === 'park')!;
    check('hint: the PARK key clause is dropped on touch (there is no on-screen PARK button)', !hintText(park.hint(touch)).includes(' P ') && hintText(park.hint(kb)).includes('P '), hintText(park.hint(touch)));
    // CONTROLS ARRIVE AS PARTS, drawn as keycaps on the card (12-10) — the drive keys one cap each
    check('hint: a control is a keycap PART, not text run into the sentence', shoot.hint(kb).some((p) => typeof p !== 'string' && p.key === 'SPACE'));
    check('hint: the keyboard drive line is six caps (four translate, two turn)', driveHint(kb).filter((p) => typeof p !== 'string').length === 6);
    // an unbound PAD bind says "button", not "key"
    const noPad = cloneBindings(DEFAULT_BINDINGS);
    noPad.pad.buttons.fire = [];
    noPad.pad.combos.fire = [];
    const np = hintText(shoot.hint({ bindings: noPad, gamepad: true, touch: false }));
    check('hint: an unbound PAD action says the action has no button', np.startsWith('Shoot has no button.'), np);
    // EVERY HINT, BOTH GAMES, EVERY DEVICE: opens with a capital (12-08, the pad drive line was
    // "left stick to drive…" at the start of a sentence) and stays short enough not to grow the
    // card across the joysticks on a phone (12-05 — BIOBUZZ's retrieve hint was 55 words).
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
      'hint: ...and on a new map, where RT was Shoot\'s only button, it says Shoot has no button',
      newTrig.startsWith('Shoot has no button.'),
      newTrig,
    );
    // ...and for the builds whose own hint differs: a tank driven one side each, a ramp, side rollers
    const sides = { spec: BB_TANK, tankSides: true };
    const rollers = coerceSpec({ ...BB_TROWEL, bbMech: { ...BB_TROWEL.bbMech!, intake: { kind: 'siderollers' } } }, BB_DEFAULT_SPEC, 'biobuzz');
    const ctxs: TutorialHintCtx[] = [kb, pad, touch, { bindings: rightStick, gamepad: true, touch: false }, trig];
    for (const c of [kb, pad, touch]) ctxs.push({ ...c, ...sides }, { ...c, spec: BB_TANK }, { ...c, spec: BB_TROWEL }, { ...c, spec: rollers });
    {
      const line = (c: TutorialHintCtx): string => hintText(driveHint(c));
      check('hint: a tank on One side each is told what its two sides are on', /^WS drive the left wheels, .+ the right wheels$/.test(line({ ...kb, ...sides })) && /^Each stick/.test(line({ ...pad, ...sides })), `${line({ ...kb, ...sides })} | ${line({ ...pad, ...sides })}`);
      check('hint: a tank on One stick each is not told to strafe', line({ ...kb, spec: BB_TANK }).startsWith('WS to drive, '), line({ ...kb, spec: BB_TANK }));
      const take = BIOBUZZ_TUTORIAL.steps.find((s) => s.id === 'retrieve')!;
      const t = (c: TutorialHintCtx): string => hintText(take.hint(c));
      check(
        'hint: a ramp build is told to lower its own ramp, by the control in the driver’s hands',
        t({ ...kb, spec: BB_TROWEL }).startsWith('Press Z to lower your flower ramp') && t({ ...pad, spec: BB_TROWEL }).startsWith('Press RS to lower') && t({ ...touch, spec: BB_TROWEL }).startsWith('Press DEPLOY to lower'),
        [kb, pad, touch].map((c) => t({ ...c, spec: BB_TROWEL })).join(' | '),
      );
      check('hint: only a sweeper is told it is lent side rollers', /lends you/.test(t({ ...kb, spec: BB_DEFAULT_SPEC })) && !/lends you/.test(t({ ...kb, spec: rollers }) + t({ ...kb, spec: BB_TROWEL })));
      const off = TEACH_KEYS.filter((k) => touchButtonsFor('biobuzz').find((b) => b.action === k)?.label !== control(touch, k).key);
      check('hint: every on-screen button a card names is called what the button says', off.length === 0, off.join(', '));
    }
    const lower: string[] = [];
    const long: string[] = [];
    const caps: string[] = [];
    for (const s of [...BIOBUZZ_TUTORIAL.steps, ...DECODE_TUTORIAL.steps]) {
      for (const c of ctxs) {
        const t = hintText(s.hint(c));
        if (/^[a-z]/.test(t)) lower.push(`${s.id}: ${t}`);
        if (t.split(/\s+/).length > 25) long.push(`${s.id} (${t.split(/\s+/).length} words)`);
        // the PROSE only: a keycap part (SPACE, SHOOT) is a control name and keeps its caps
        const prose = s.hint(c).filter((p): p is string => typeof p === 'string').join(' ');
        const shout = prose.match(/[A-Z]{3,}/g);
        if (shout) caps.push(`${s.id}: ${shout.join(',')}`);
      }
    }
    check('hint: every hint opens with a capital, on every device (12-08)', lower.length === 0, lower.join(' | '));
    check('hint: every hint is 25 words or fewer, on every device (12-05)', long.length === 0, long.join(', '));
    // 19-24: game nouns are lowercase in prose (the step title beside the hint already is); the
    // caps belong to the HUD chips only.
    check('hint: no all-caps game noun in hint prose, on every device (19-24)', caps.length === 0, caps.join(' | '));
    // 12-17: aim assist is ONE idea, so it is one sentence in both games
    const aim = [...BIOBUZZ_TUTORIAL.steps, ...DECODE_TUTORIAL.steps].filter((s) => /aims/i.test(hintText(s.hint(kb))));
    check('hint: both games word aim assist the same way (12-17)', aim.length === 2 && aim.every((s) => hintText(s.hint(kb)).endsWith('Your robot aims for you.')), aim.map((s) => s.id).join(','));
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
  section('BIOBUZZ content: the step list and the applies partition');
  // ═══════════════════════════════════════════════════════════════════════════
  {
    const steps = BIOBUZZ_TUTORIAL.steps;
    const ids = steps.map((s) => s.id);
    check('steps: ids are unique', new Set(ids).size === ids.length, ids.join(','));
    check('steps: ids are kebab-case', ids.every((i) => /^[a-z][a-z0-9-]*$/.test(i)), ids.join(','));
    // `docs/area/ui.md`: sentence case for every heading, and no full stop on a title.
    const caseBad = steps.filter((s) => !/^[A-Z][^.]*$/.test(s.title));
    check('steps: titles are sentence case with no full stop (docs/area/ui.md)', caseBad.length === 0, caseBad.map((s) => s.title).join(' | '));
    const kb: TutorialHintCtx = { bindings: DEFAULT_BINDINGS, gamepad: false, touch: false };
    const hintBad = steps.filter((s) => {
      const h = hintText(s.hint(kb));
      return h.length < 12 || !h.endsWith('.');
    });
    check('steps: every hint is a sentence and ends with a full stop', hintBad.length === 0, hintBad.map((s) => s.id).join(','));
    // no ASCII apostrophes or three-dot ellipses in player-facing copy
    const punct = steps.filter((s) => /'|\.\.\./.test(s.title + hintText(s.hint(kb))));
    check('steps: typographic punctuation only (’ and …)', punct.length === 0, punct.map((s) => s.id).join(','));
  }
  {
    /**
     * THE `applies` PARTITION. The two FLOWER steps are complementary by construction, and this
     * is the check that keeps them that way: every build must be offered EXACTLY ONE of them.
     * Offered both, a player does the FLOWER twice; offered neither, the tutorial silently drops
     * a step from its own count.
     */
    const specs: { name: string; spec: RobotSpec }[] = [
      ...BB_PRESET_LIST.map((s) => ({ name: s.name, spec: s })),
      { name: 'box-tube dumper', spec: boxTubeSpec() },
    ];
    let bad = 0;
    for (const { name, spec } of specs) {
      const offered = new TutorialRunner(BIOBUZZ_TUTORIAL, spec).steps.map((s) => s.id);
      const flower = offered.filter((i) => i === 'nectar' || i === 'retrieve');
      if (flower.length !== 1) {
        bad++;
        check(`applies: ${name} is offered exactly one FLOWER step`, false, flower.join(','));
      }
    }
    check(
      `applies: all ${specs.length} builds are offered exactly one FLOWER step`,
      bad === 0,
      `${specs.length} builds`,
    );
    const bt = boxTubeSpec();
    check('applies: a Box Tube that can carry NECTAR gets the PLACE step', new TutorialRunner(BIOBUZZ_TUTORIAL, bt).steps.some((s) => s.id === 'nectar'));
    check('applies: …and that build really has both pieces of hardware', !!bbLiftOf(bt) && bbCarriesNectar(bt));
    check('applies: the default build (single turret, no tube) gets the RETRIEVE step', new TutorialRunner(BIOBUZZ_TUTORIAL, BB_DEFAULT_SPEC).steps.some((s) => s.id === 'retrieve'));
  }

  // ═══════════════════════════════════════════════════════════════════════════
  section('BIOBUZZ content: every step staged, non-vacuous and completable');
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // BOTH PHYSICS and BOTH ALLIANCES. The alliances are not a formality on this field: it is
  // POINT-symmetric, so every pose in `tutorial.ts` is written once for blue and mirrored, and a
  // step written with an x-mirror instead would be staged on the wrong half for red — internally
  // consistent and wrong, which is the failure `bbMirror`'s own header warns about.
  for (const physics of ['2d', '3d'] as const) {
    for (const alliance of ['blue', 'red'] as const) {
      // every step for every offered build in 2D; in 3D, and for the ramp and tank-tube variants, the
      // FLOWER step alone, which is the one whose staging reads the build
      const base = [{ ...BB_DEFAULT_SPEC, name: 'default' }, { ...boxTubeSpec(), name: 'box tube' }];
      const whole = physics === '2d' ? [...base, BB_TANK, ...BB_PRESET_LIST] : base;
      for (const spec of [...whole, ...BB_RAMPS, ...BB_TANK_TUBES, ...(physics === '3d' ? [BB_TANK] : [])]) {
        const runner = new TutorialRunner(BIOBUZZ_TUTORIAL, spec);
        for (const step of runner.steps) {
          if (!whole.includes(spec) && step.id !== 'retrieve' && step.id !== 'nectar') continue;
          const tag = `${step.id} (${physics}, ${alliance}, ${spec.name})`;
          const w = tutorialWorld(alliance, spec, physics);
          const ballsBefore = w.balls.length;
          BIOBUZZ_TUTORIAL.seedWorld?.(w, 0);
          step.stage?.(w, 0);
          // CONSERVATION. `world.balls` is this game's one conservation authority, so staging may
          // MOVE an element between states but never create or destroy one.
          check(`stage: ${tag} conserves world.balls`, w.balls.length === ballsBefore, `${ballsBefore} → ${w.balls.length}`);
          check(`stage: ${tag} is NON-VACUOUS (done is false at tick 0)`, !step.done(w, 0));
          const r0 = w.robots[0]!;
          const posOk = Number.isFinite(r0.pos.x) && Number.isFinite(r0.pos.y) && Math.abs(r0.pos.x) < 71 && Math.abs(r0.pos.y) < 71;
          check(`stage: ${tag} seats the robot inside the field`, posOk, `${r0.pos.x.toFixed(1)},${r0.pos.y.toFixed(1)}`);

          let at = -1;
          const used = new Set<TeachKey>();
          const ticks = Math.round(BUDGET_S / SIM_DT);
          for (let t = 0; t < ticks; t++) {
            const r = w.robots[0]!;
            const c = driveFor(step, w, r);
            for (const k of TEACH_KEYS) if (c[k]) used.add(k);
            biobuzzStep(w, SIM_DT, new Map([[0, c]]));
            if (step.done(w, 0)) {
              at = t;
              break;
            }
          }
          check(
            `drive: ${tag} completes within ${BUDGET_S}s of scripted driving`,
            at >= 0,
            at >= 0 ? `${(at * SIM_DT).toFixed(1)}s` : 'never',
          );
          const dumb = unnamed(step, spec, used);
          check(`card: ${tag} names every button it takes, on a keyboard, a pad and a phone`, dumb.length === 0, dumb.join(', '));
          // what a step does untouched comes from its staging and the assists: one build of each kind says it
          if (physics === '2d' && alliance === 'blue' && [...base, BB_TANK, BB_TROWEL].includes(spec))
            check(`idle: ${tag} does not complete by itself in 10 s`, !finishesAlone(step, tutorialWorld(alliance, spec, physics), biobuzzStep));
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
    }
  }

  // ═══════════════════════════════════════════════════════════════════════════
  section('DECODE content: every step staged, non-vacuous and completable');
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // ⚠️ DECODE CHECKS IN THE BIOBUZZ SUITE, and it is a deliberate exception with a precedent:
  // `sponsor.ts` rides this suite for the same reason. `scripts/smoke.ts` is SHARDED across
  // processes by `smokeshard.mjs`, which parses it and deals its top-level blocks out — so a new
  // block there wants a cost-table recalibration and a careful read of the no-shared-state rule,
  // for four checks that belong beside the engine they exercise. The TUTORIAL lane is one
  // feature's lane, not one game's.
  //
  // DECODE's field is a REFLECTION in x (not point-symmetric like BIOBUZZ's), and its LAUNCH ZONE
  // spans the whole far half rather than belonging to a side, so both alliances are driven here
  // too — a pose written with the wrong mirror lands on the opponent's half.
  {
    const dec = DECODE_TUTORIAL;
    const ids = dec.steps.map((s) => s.id);
    check('DECODE: ids are unique and kebab-case', new Set(ids).size === ids.length && ids.every((i) => /^[a-z][a-z0-9-]*$/.test(i)), ids.join(','));
    const kb: TutorialHintCtx = { bindings: DEFAULT_BINDINGS, gamepad: false, touch: false };
    check(
      'DECODE: titles are sentence case, hints are sentences with typographic punctuation',
      dec.steps.every((s) => /^[A-Z][^.]*$/.test(s.title) && hintText(s.hint(kb)).endsWith('.') && !/'|\.\.\./.test(hintText(s.hint(kb)))),
      dec.steps.map((s) => s.title).join(' | '),
    );

    for (const alliance of ['blue', 'red'] as const) {
      for (const spec of [{ ...DEFAULT_SPEC, name: 'default' }, { ...DEFAULT_SPEC, name: 'default tank', drivetrain: 'tank' as const }, { ...DEFAULT_SPEC, name: 'no intake', intake: 'none' as const }, ...ROBOT_PRESETS])
      for (const step of new TutorialRunner(dec, spec).steps) {
        const tag = `${step.id} (decode, ${alliance}, ${spec.name})`;
        const w = createDecodeWorld('free', 20260918, [tutorialSetup(alliance, { ...spec })]);
        const ballsBefore = w.balls.length;
        step.stage?.(w, 0);
        check(`stage: ${tag} conserves world.balls`, w.balls.length === ballsBefore, `${ballsBefore} \u2192 ${w.balls.length}`);
        check(`stage: ${tag} is NON-VACUOUS (done is false at tick 0)`, !step.done(w, 0));
        let at = -1;
        const used = new Set<TeachKey>();
        const ticks = Math.round(BUDGET_S / SIM_DT);
        const g = goalCenter(alliance);
        const bz = baseZone(alliance);
        // the artifact the INTAKE step is driven at: the nearest one on the tiles to the staged
        // pose, which is the one a player would reach for too.
        const r0 = w.robots[0]!;
        const intakeTarget =
          w.balls
            .filter((b) => b.state.kind === 'ground')
            .sort(
              (p, q) =>
                (p.pos.x - r0.pos.x) ** 2 + (p.pos.y - r0.pos.y) ** 2 -
                ((q.pos.x - r0.pos.x) ** 2 + (q.pos.y - r0.pos.y) ** 2),
            )[0]?.id ?? null;
        for (let t = 0; t < ticks; t++) {
          const r = w.robots[0]!;
          let c: RobotCommand;
          if (step.id === 'drive') c = toward(r, 0, 30);
          else if (step.id === 'intake') {
            // ONE target, chosen at STAGE time and then chased by id. Re-picking "whatever is
            // nearest this tick" made the driver hop between the loading-zone row and the preload
            // this step put down, and each hop restarted the approach — it never arrived.
            const b = intakeTarget === null ? undefined : w.balls.find((x) => x.id === intakeTarget);
            c = { ...(b ? toward(r, b.pos.x, b.pos.y) : cmd({})), intake: true };
          } else if (step.id === 'load') {
            const z = loadZone(alliance);
            c = toward(r, (z.x0 + z.x1) / 2, (z.y0 + z.y1) / 2);
          } else if (step.id === 'score') c = cmd({ fire: true });
          else c = toward(r, (bz.x0 + bz.x1) / 2, (bz.y0 + bz.y1) / 2);
          for (const k of TEACH_KEYS) if (c[k]) used.add(k);
          decodeStep(w, SIM_DT, new Map([[0, c]]));
          if (step.done(w, 0)) {
            at = t;
            break;
          }
        }
        const dumb = unnamed(step, spec, used);
        check(`card: ${tag} names every button it takes, on a keyboard, a pad and a phone`, dumb.length === 0, dumb.join(', '));
        if (alliance === 'blue' && ['default', 'no intake', 'StarterBot'].includes(spec.name))
          check(
            `idle: ${tag} does not complete by itself in 10 s`,
            !finishesAlone(step, createDecodeWorld('free', 20260918, [tutorialSetup(alliance, { ...spec })]), decodeStep),
          );
        check(
          `drive: ${tag} completes within ${BUDGET_S}s of scripted driving`,
          at >= 0,
          at >= 0 ? `${(at * SIM_DT).toFixed(1)}s` : `never (launchZone=${robotInLaunchZone(w.robots[0]!)}, classified=${w.goals[alliance].classifiedCount}, wheelsInBase=${wheelContacts(w.robots[0]!).filter((p) => p.x > bz.x0 && p.x < bz.x1 && p.y > bz.y0 && p.y < bz.y1).length}, goal=${g.x.toFixed(0)},${g.y.toFixed(0)})`,
        );
        // A TUTORIAL MUST NOT HAND OUT FOULS. DECODE's penalty engine runs in `freeplay`
        // (`src/sim/penalties.ts` says so in as many words), unlike BIOBUZZ's — so a step staged
        // in the gate zone or leaning on a structure could bill the player for doing as they were
        // told, in the one mode where nothing they do is meant to count against them.
        const f = w.match.fouls[alliance];
        check(`drive: ${tag} bills no foul against the player`, f.minor === 0 && f.major === 0, `${f.minor} minor, ${f.major} major`);
      }
    }
  }

  // ═══════════════════════════════════════════════════════════════════════════
  section('BIOBUZZ content: staging is deterministic');
  // ═══════════════════════════════════════════════════════════════════════════
  {
    // Two worlds of the same seed, staged the same way, must be byte-identical: staging runs at
    // tick 0 of a world a replay would have to rebuild, so a draw from a clock or from
    // `Math.random` here would make a tutorial step a thing that cannot be reproduced.
    const runner = new TutorialRunner(BIOBUZZ_TUTORIAL, BB_DEFAULT_SPEC);
    let diff = '';
    for (const step of runner.steps) {
      const a = tutorialWorld('blue', BB_DEFAULT_SPEC, '2d');
      const b = tutorialWorld('blue', BB_DEFAULT_SPEC, '2d');
      step.stage?.(a, 0);
      step.stage?.(b, 0);
      if (JSON.stringify(a) !== JSON.stringify(b)) diff = step.id;
    }
    check('stage: two worlds of one seed stage identically', diff === '', diff);
  }
  {
    // and the HOPPER MIRROR holds: `r.hopper` is the colour list that mirrors every `held` ball
    // pointing at that robot, and a staging that drops one without the other leaves a pip the
    // driver can never fire (`stageBiobuzz`'s own note).
    const specs = [BB_DEFAULT_SPEC, boxTubeSpec()];
    let bad = '';
    for (const spec of specs) {
      for (const step of new TutorialRunner(BIOBUZZ_TUTORIAL, spec).steps) {
        for (const alliance of ['blue', 'red'] as const) {
          const w = tutorialWorld(alliance, spec, '2d');
          step.stage?.(w, 0);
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
    check('stage: the hopper mirrors the held set, under the cap, with finite offsets', bad === '', bad);
  }
}

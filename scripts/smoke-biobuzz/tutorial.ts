import { readFileSync, readdirSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CLASSIFIER_W, PTS_BASE_FULL, PTS_BASE_PARTIAL, PTS_CLASSIFIED, PTS_OVERFLOW, PTS_PATTERN, SIM_DT } from '../../src/config';
import { hyp, rot, wrapAngle } from '../../src/math';
import type { Alliance, Physics, RobotCommand, RobotSpec, RobotState, World } from '../../src/types';
import { DEFAULT_ASSISTS, PLAYER_ASSISTS, coerceSpec, type RobotSetup } from '../../src/sim/spawn';
import { moduleFor } from '../../src/games';
import { DEFAULT_BINDINGS, cloneBindings, keyLabel, setActionMode } from '../../src/input/bindings';
import { InputManager, resolveTankSides } from '../../src/input/input';
import { PAD_DROPOUT_GRACE_MS, resetPadPicker } from '../../src/input/padSelect';
import { AutoFireReturn, TUTORIAL_FLOW_S, TUTORIAL_LEAVE_S, TUTORIAL_MIN_HOLD_S, TUTORIAL_MIN_SHOW_S, TUTORIAL_SKIP_HOLD_S, TUTORIAL_STEADY_S, TutorialRunner, isAutoGraphicsLine, tutorialAssists, type TutorialTick } from '../../src/tutorial/runner';
import { markTutorialSeen, tutorialSeen } from '../../src/tutorial/flag';
import { TUTORIAL_SEEN_KEY } from '../../src/storageKeys';
import { control, driveHint, hintText, turnHint } from '../../src/tutorial/hints';
import type { Hint, TutorialHintCtx, TutorialSpec, TutorialStep, TutorialTarget, TutorialView } from '../../src/tutorial/types';
import { TutorialCard, cardAtFoot } from '../../src/ui/TutorialCard';
import { SOLO_GAME_SUB, soloRunSettings, startBlock, turnHasHome } from '../../src/ui/soloRun';
import { DEFAULT_MOBILE_LAYOUT, defaultSettings } from '../../src/settings';
import { createCameras } from '../../src/games/biobuzz/scene/renderCameras';
import { buildBiobuzzReticle, updateBiobuzzReticle } from '../../src/games/biobuzz/scene/renderReticle';
import { drawBiobuzzBalls } from '../../src/games/biobuzz/draw';
import { SHOT_DASH } from '../../src/games/biobuzz/shotPath';
import { Renderer } from '../../src/render/renderer';
import { BIOBUZZ_TUTORIAL } from '../../src/games/biobuzz/tutorial';
import { createBiobuzzWorld } from '../../src/games/biobuzz/spawn';
import { biobuzzStep } from '../../src/games/biobuzz/step';
import { biobuzzColliders } from '../../src/games/biobuzz/colliders';
import { hiveWillTip } from '../../src/games/biobuzz/hive';
import { footSpan, packTouchControls, visibleTouchButtons, withDriveThumb } from '../../src/ui/mobileActions';
import * as touchPadLib from '../../src/ui/mobileActions';
import * as eventLineLib from '../../src/ui/eventLine';
import { EVENT_LINE_FADE_MS, EVENT_LINE_MIN_MS, READ_WORDS_PER_S, eventLineLifeMs, eventLineReadMs, eventLineWords } from '../../src/ui/eventLine';
import { foulEventText, warningEventText } from '../../src/sim/penaltyLog';
import { MobileControls, tightLabel } from '../../src/ui/MobileControls';
import { BB_DEFAULT_SPEC } from '../../src/games/biobuzz/robotConfig';
import { BB3_HIVE_PIVOT_Z, BB_FLOWERS, BB_FRAME_BAR_IN, BB_FRAME_BAR_OUT, BB_FRAME_Y, BB_GARDEN, BB_HALF_X, BB_HIVE_CELL_DY, BB_HIVE_OPEN_Z, BB_HIVE_X, BB_LZ, BB_PRESETS, BB_PTS } from '../../src/games/biobuzz/config';
import { bbCarriesNectar, bbIntakeKindOf, bbLauncherOf, bbLiftOf } from '../../src/games/biobuzz/mechs';
import { Camera, PHONE_FOOT_BAR } from '../../src/render/camera';
import { boxGap, drawTutorialMarker, flatProject, markerMemo, robotBox, sizeMarkerView, zonePad, type MarkerBox, type MarkerRobot, type MarkerView } from '../../src/render/tutorialMarker';
import { bbFlowerInReach, bbFootprint, bbHopperCap } from '../../src/games/biobuzz/robot';
import { bbBillG409 } from '../../src/games/biobuzz/penalties';
import { bbKindOf } from '../../src/games/biobuzz/play';
import { capturePollen } from '../../src/games/biobuzz/elements';
import { bbParkedNow } from '../../src/games/biobuzz/score';
import { DECODE_TUTORIAL } from '../../src/games/decode/tutorial';
import { createWorld as createDecodeWorld, DEFAULT_SPEC } from '../../src/sim/spawn';
import { step as decodeStep } from '../../src/sim/world';
import { robotInLaunchZone } from '../../src/sim/robot';
import { baseZone, classifierRect, convexOverlap, footprintCorners, gateArmRect, footprintExtents, goalTriangle, launchTriangles, rectCorners, viewAngleOf, goalCenter } from '../../src/sim/field';
import { wheelContacts } from '../../src/sim/physics';
import type { Check } from './harness';

/** the marker, drawn into a context that only takes notes. Paths of arcs are the lead's dots; a
 *  plate and the text on it are one label; a filled triangle is the pointer. CSS px. */
interface MarkerShot {
  labels: { text: string; box: MarkerBox; alpha: number; px: number }[];
  dots: { x: number; y: number; r: number }[];
  pointer: { x: number; y: number; alpha: number } | null;
  /** closed shapes stroked: the rings and the zone */
  shapes: number;
}
/** a robot as the renderer hands it to the marker */
const bodyFor = (r: RobotState): MarkerRobot => ({ ...r.pos, heading: r.heading, ...footprintExtents(r.spec) });
function markerShot(t: TutorialTarget, robot: MarkerRobot | null, view: MarkerView, memo = markerMemo(), tMs = 0): MarkerShot {
  const got: MarkerShot = { labels: [], dots: [], pointer: null, shapes: 0 };
  let path: { x: number; y: number }[] = [];
  let arcs = 0;
  let box: MarkerBox = { x: 0, y: 0, w: 0, h: 0 };
  const ctx = {
    globalAlpha: 1, font: '', fillStyle: '', strokeStyle: '', lineWidth: 1, lineDashOffset: 0, lineJoin: '', lineCap: '', textAlign: '', textBaseline: '',
    save() {}, restore() {}, setTransform() {}, closePath() {}, setLineDash() {},
    beginPath() { path = []; arcs = 0; },
    moveTo(x: number, y: number) { path.push({ x, y }); },
    lineTo(x: number, y: number) { path.push({ x, y }); },
    arc(x: number, y: number, r: number) { arcs++; got.dots.push({ x, y, r }); },
    roundRect(x: number, y: number, w: number, h: number) { box = { x, y, w, h }; path = []; },
    stroke() { if (path.length >= 4) got.shapes++; },
    fill(this: { globalAlpha: number }) { if (path.length === 3 && arcs === 0) got.pointer = { ...path[0], alpha: this.globalAlpha }; },
    // system-ui bold runs about 0.56 em a character
    measureText(this: { font: string }, s: string) { return { width: s.length * parseFloat(this.font.split(' ')[1]) * 0.56 }; },
    fillText(this: { globalAlpha: number; font: string }, text: string) { got.labels.push({ text, box, alpha: this.globalAlpha, px: parseFloat(this.font.split(' ')[1]) }); },
  };
  drawTutorialMarker(ctx as unknown as CanvasRenderingContext2D, t, robot, view, memo, tMs);
  return got;
}
/** the real 2D camera and its marker view on a screen of this size. `coarse` is a touch screen. `footClearIn`
 *  is a lesson's own (`TutorialSpec.footClearIn`): the camera a DECODE lesson is really drawn through. */
function flatMarkerView(w: number, h: number, alliance: Alliance, coarse: boolean, card: MarkerBox | null, bounds?: Parameters<Camera['configure']>[2], footClearIn?: number): { view: MarkerView; cam: Camera } {
  const cam = new Camera();
  const g = globalThis as Record<string, unknown>;
  const had = [g.window, g.matchMedia];
  g.window = { devicePixelRatio: coarse ? 3 : 1 };
  g.matchMedia = () => ({ matches: coarse });
  try {
    cam.configure({ clientWidth: w, clientHeight: h, width: 0, height: 0 } as unknown as HTMLCanvasElement, alliance, bounds, footClearIn);
  } finally {
    if (had[0] === undefined) delete g.window;
    else g.window = had[0];
    if (had[1] === undefined) delete g.matchMedia;
    else g.matchMedia = had[1];
  }
  const view: MarkerView = { project: flatProject(cam), w, h, dpr: 1, keepOut: card, font: 0, weight: 1, reach: 0 };
  sizeMarkerView(view, cam, true);
  return { view, cam };
}
/** the tutorial card on each screen (tutorial.css, phone.css), at its tallest */
const MARKER_SCREENS: readonly { name: string; w: number; h: number; coarse: boolean; card: MarkerBox }[] = [
  { name: 'phone sideways', w: 844, h: 390, coarse: true, card: { x: 254, y: 12, w: 360, h: 100 } },
  { name: 'phone upright', w: 390, h: 844, coarse: true, card: { x: 8, y: 64, w: 310, h: 100 } },
  { name: 'desktop', w: 1440, h: 900, coarse: false, card: { x: 480, y: 68, w: 480, h: 130 } },
];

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
 *    scripted driver, the way a player meets it (a new world only where the lesson itself asks
 *    for one), and every step is also driven from its OWN stage, the way Skip and Reset reach it.
 *    BIOBUZZ under BOTH physics pipelines, both games for BOTH alliances.
 *
 * ── THE THREE CLAIMS THAT MATTER, AND WHY ALL ARE NEEDED ──────────────────────
 * A step check that only asserted "the predicate went true" would pass for a step that was
 * ALREADY true on the staged world, and that failure is invisible in play: the card flashes
 * past and the player learns nothing. So every step is asserted —
 *
 *    NON-VACUOUS  `done` is FALSE on the freshly staged world;
 *    COMPLETABLE  `done` becomes TRUE within the budget, driven by commands, from its own stage; and
 *    CONTINUOUS   the whole lesson completes as the runner hands it out, rebuilding ONLY where
 *                 the step list says a new world is needed, by a driver that reads only the
 *                 robot's pose and the step's own `target()`.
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
 * WHERE THE MARKER'S DOTTED LEAD GOES FIRST: its first bend, or the marker itself.
 *
 * The two HIVES stand in the middle of the BIOBUZZ field, and a pursuit straight at the LOADING ZONE
 * sat against a base bar for fifteen seconds before it slid off (measured, 2D, blue: park took 23 s).
 * This driver used to have a route of its own round them, which a player following the lead on the
 * field did not. The lead has it now (`TutorialTarget.via`), so the driver follows what is drawn.
 */
function leadPoint(t: TutorialTarget): { x: number; y: number } {
  return t.via?.[0] ?? centreOf(t);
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
  // "point your intake at the marker": on the spot, and every build this drives collects at the front
  if (step.id === 'turn') {
    const off = wrapAngle(Math.atan2(c.y - r.pos.y, c.x - r.pos.x) - r.heading);
    return cmd({ rotate: Math.max(-1, Math.min(1, off * 2)) });
  }
  const via = leadPoint(target);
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
  /** `world.balls` at the start and the end of EVERY world the lesson ran in */
  balls: [number, number][];
  /** the steps a new world was built and staged for (never the first) */
  rebuiltInto: string[];
  /** the tally the card showed on a step's FIRST active tick, by step id */
  opened: Record<string, number>;
  /** the world the lesson ended in */
  world: World;
}

/**
 * DRIVE A WHOLE LESSON exactly as `GameController` does it: step, `tick`, and on `'advance'` call
 * `advance()`; when that answers `rebuild`, build a new world from `mk` and stage it, which is
 * `rebuildForTutorial`. Every rebuild is LOGGED (`rebuiltInto`), so a check can say exactly where
 * a lesson may change worlds and that it changes them nowhere else.
 *
 * `pressNext` is the player's Next: pressed every tick it is offered, or (the flow pace alone)
 * only where nothing else would move the lesson on: the last step, and a step whose successor
 * needs a new world, both of which wait for Next however long that takes.
 */
function runLesson(
  spec: TutorialSpec,
  robotSpec: RobotSpec,
  mk: () => World,
  stepWorld: (w: World, c: RobotCommand) => void,
  pilot: (step: TutorialStep, w: World, r: RobotState, t: TutorialTarget | null) => RobotCommand,
  pressNext: boolean,
  budgetS: number,
): LessonLog {
  const runner = new TutorialRunner(spec, robotSpec);
  let w = mk();
  runner.stage(w, 0);
  const a = w.robots[0]!.alliance;
  const log: LessonLog = {
    latched: [], activeTicks: {}, tally: {}, advances: [], flowed: [], finished: false, ticks: 0,
    shots: 0, recollected: 0, maxHive: 0, fellBack: {}, balls: [], rebuiltInto: [], opened: {}, world: w,
  };
  const bb = !!w.biobuzz;
  let prevHeld = bb ? heldPollen(w) : 0;
  let ballsStart = w.balls.length;
  /** Next was pressed and the fade is running: the `'advance'` that ends it is not the flow pace */
  let asked = false;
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
      if (log.opened[step.id] === undefined) log.opened[step.id] = p.have;
      const seen = (log.tally[step.id] ??= []);
      if (seen[seen.length - 1] !== p.have) seen.push(p.have);
      if (p.have >= p.need) reached.add(step.id);
      else if (reached.has(step.id)) log.fellBack[step.id] = (log.fellBack[step.id] ?? 0) + 1;
    }
    const ev = runner.tick(w, 0);
    if (ev === 'success') log.latched.push(step.id);
    let move = ev === 'advance';
    if (move && !asked) log.flowed.push(step.id);
    // nothing but Next moves these on: the last step, and one whose successor needs a new world
    const waits = runner.steps[runner.index + 1]?.continues !== true;
    if (!move && runner.phase === 'success' && (pressNext || waits)) {
      if (runner.next()) move = true;
      else if (runner.phase === 'leaving') asked = true;
    }
    if (move) {
      const res = runner.advance(false);
      log.advances.push(res);
      asked = false;
      if (res.rebuild) {
        log.balls.push([ballsStart, w.balls.length]);
        w = mk();
        runner.stage(w, 0);
        log.rebuiltInto.push(runner.step?.id ?? 'none');
        ballsStart = w.balls.length;
        prevHeld = bb ? heldPollen(w) : 0;
      }
    }
  }
  log.finished = runner.isFinished;
  log.balls.push([ballsStart, w.balls.length]);
  log.world = w;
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
/** a source body with its comments taken out: a rule that greps code must not be met by a commented-out line */
const codeOf = (s: string): string => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/ .*$/gm, '');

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
  const SHOW = Math.round(TUTORIAL_MIN_SHOW_S / SIM_DT);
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
    check('runner: the finished view says so', vEnd.finished && vEnd.phase === 'finished', vEnd.title);
    // 12-16: the card's eyebrow says "Tutorial complete", so the title is the NEXT ACTION, not a
    // second way of saying it. The card draws this title, so it is read there and written once.
    check('runner: the finished title points at a match rather than repeating "complete", and is the one the card shows', /play a match/i.test(vEnd.title) && !/complete/i.test(vEnd.title) && readFileSync(join(root, 'src/ui/TutorialCard.tsx'), 'utf8').split('{view.title}').length >= 2 && !readFileSync(join(root, 'src/ui/TutorialCard.tsx'), 'utf8').includes(vEnd.title), vEnd.title);
    check(
      'runner: the finished view offers nothing to continue, mark, tally, coach or pulse',
      !vEnd.canContinue && vEnd.progress === null && vEnd.coach === null && vEnd.touchCue === null && vEnd.why === '' && !vEnd.stuck,
    );
    check('runner: the finished view carries the recap lines', vEnd.recap.length > 0 && vEnd.recap === runner.recap, `${vEnd.recap.length} lines`);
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
    // ── A STEP MAY HOLD ITS CARD LONGER THAN THE REST (`flowS`) ──
    const { spec, flags } = synth([{ id: 'a' }, { id: 'b', continues: true }]);
    const runner = new TutorialRunner({ ...spec, steps: spec.steps.map((s, i) => (i === 0 ? { ...s, flowS: 8 } : s)) }, BB_DEFAULT_SPEC);
    runner.stage(dummy, 0);
    flags.a = true;
    runner.tick(dummy, 0);
    const LONG = Math.round(8 / SIM_DT);
    const evs = tickN(runner, LONG);
    check('flow: a step with its own flowS moves on after that long and not before', evs.slice(0, -1).every((e) => e === null) && evs[LONG - 1] === 'advance', `${evs.indexOf('advance') + 1} of ${LONG} ticks`);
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
    // and Next takes it at once, after the hold, without a fade (a step reached by flow has been
    // on screen for `TUTORIAL_MIN_SHOW_S` by the time it latches: the block below)
    flags.b = true;
    tickN(runner, SHOW);
    tickN(runner, HOLD);
    const took = runner.next();
    check('flow: Next on a flowing step answers true (advance now) and does not fade', took === true && runner.phase === 'success');
    const res2 = runner.advance();
    check('flow: …and that advance asks for no rebuild either', res2.more && !res2.rebuild && runner.index === 2);
    // the last step: nothing follows it, so it waits for Next however long that takes
    flags.c = true;
    tickN(runner, SHOW);
    const waited = tickN(runner, 5 * 60 * 60);
    check('finish: the LAST step never ends by itself (five minutes of ticks)', waited.every((e) => e === null) && runner.phase === 'success' && !runner.isFinished);
    check('finish: Next on the last step answers true', runner.next() === true);
    const fin = runner.advance();
    check('finish: finishing asks for NO rebuild and reports no more steps', !fin.more && !fin.rebuild && runner.isFinished && runner.phase === 'finished' && runner.step === null);
  }
  {
    // ── A STEP REACHED BY FLOW IS SHOWN BEFORE IT CAN BE DONE ──
    // The world of a held success keeps stepping with live input, so the next step's goal can be
    // met while the card still says Done. Seen in the real app: "Pick up 3 pollen" opened as
    // "Done: pick up 3 pollen". The step is an instruction for `TUTORIAL_MIN_SHOW_S` first.
    const { spec, flags } = synth([{ id: 'a' }, { id: 'b', continues: true, progress: () => ({ have: 3, need: 3 }) }, { id: 'c' }]);
    const runner = new TutorialRunner(spec, BB_DEFAULT_SPEC);
    runner.stage(dummy, 0);
    flags.a = true;
    runner.tick(dummy, 0);
    flags.b = true; // the player met the next goal while this card still said Done
    tickN(runner, FLOW);
    runner.advance();
    const early = tickN(runner, SHOW - 1);
    const vShown = runner.view(kb, dummy, 0);
    check(
      `flow: a step that is already true when it opens by flow stays an instruction for ${TUTORIAL_MIN_SHOW_S}s`,
      early.every((e) => e === null) && runner.phase === 'active' && runner.index === 1 && !vShown.completed && vShown.progress?.have === 3,
      `first non-null at tick ${early.findIndex((e) => e !== null) + 1} of ${SHOW}`,
    );
    check('flow: ...and latches on the tick after', runner.tick(dummy, 0) === 'success');
    // one that becomes true partway through the floor waits for the rest of it, and no longer
    const { spec: s3, flags: f3 } = synth([{ id: 'a' }, { id: 'b', continues: true }, { id: 'c' }]);
    const r3 = new TutorialRunner(s3, BB_DEFAULT_SPEC);
    r3.stage(dummy, 0);
    f3.a = true;
    r3.tick(dummy, 0);
    tickN(r3, FLOW);
    r3.advance();
    tickN(r3, 30);
    f3.b = true;
    const rest = tickN(r3, SHOW - 30);
    check('flow: a step done half a second after it opened by flow latches when the floor is up, not later', rest.slice(0, -1).every((e) => e === null) && rest[rest.length - 1] === 'success', `latched at tick ${30 + rest.indexOf('success') + 1} of ${SHOW}`);
    // past the floor there is no wait at all
    const { spec: s4, flags: f4 } = synth([{ id: 'a' }, { id: 'b', continues: true }, { id: 'c' }]);
    const r4 = new TutorialRunner(s4, BB_DEFAULT_SPEC);
    r4.stage(dummy, 0);
    f4.a = true;
    r4.tick(dummy, 0);
    tickN(r4, FLOW);
    r4.advance();
    tickN(r4, SHOW + 5);
    f4.b = true;
    check('flow: ...and one done after the floor latches on the tick it is done', r4.tick(dummy, 0) === 'success');
    // reached by Skip or Reset it is a STAGED world, which this lane holds to be false at tick 0: no wait
    const r2 = new TutorialRunner(spec, BB_DEFAULT_SPEC);
    r2.advance(true);
    r2.stage(dummy, 0);
    check('flow: a step reached by Skip or Reset (staged) latches on its first true tick, as before', r2.tick(dummy, 0) === 'success');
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
        t(shoot, kb).includes('Hold SPACE') && t(capture, kb).includes('with SHIFT held') &&
          t(dScore, kb).startsWith('Hold SPACE') && t(dIntake, kb).includes('with SHIFT held'),
        `${t(shoot, kb)} | ${t(capture, kb)} | ${t(dScore, kb)} | ${t(dIntake, kb)}`,
      );
      check(
        'hint: Shoot on Toggle says press, on the keyboard and on a pad',
        t(shoot, ctx(false, false)).includes('Press SPACE') &&
          t(dScore, ctx(false, false)).startsWith('Press SPACE') && t(shoot, ctx(true, false)).includes('Press RT') &&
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
        t(capture, ctx(false, true)).includes('with INTAKE held') && t(shoot, ctx(false, true)).includes('Hold SHOOT') && t(dScore, ctx(false, true)).startsWith('Hold SHOOT'),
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
    check('hint: BIOBUZZ’s park step names no control on a keyboard or a pad', [kb, pad].every((c) => park.hint(c).every((p) => typeof p === 'string')) && hintText(park.hint(kb)) === hintText(park.hint(pad)), hintText(park.hint(kb)));
    check('hint: ...and on touch, where PARK is a lit button that parks nothing, it says so', capOf(park.hint(touch), 'PARK') && /You do not need PARK: it only slows you down\.$/.test(hintText(park.hint(touch))), hintText(park.hint(touch)));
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
    // "Your robot", not "the turret": not every build has one, and for the rest aim assist turns
    // the whole chassis (the kit robot swings 99 degrees on the spot)
    const aim = allSteps.filter((s) => /aims/i.test(hintText(s.hint(kb))));
    check(
      'hint: both games word aim assist the same way (12-17)',
      aim.length === 2 && aim.every((s) => hintText(s.hint(kb)).endsWith('Your robot aims for you.')) && aim.some((s) => BIOBUZZ_TUTORIAL.steps.includes(s)) && aim.some((s) => DECODE_TUTORIAL.steps.includes(s)),
      aim.map((s) => s.id).join(','),
    );
    const turret = allSteps.filter((s) => /turret/i.test(hintText(s.hint(kb)))).map((s) => s.id);
    check('hint: no hint promises a turret, which two of the five BIOBUZZ presets do not have', turret.length === 0, turret.join(','));

    // TITLES: sentence case, no full stop, six words at most (a heading read at a glance)
    const titleBad = allSteps.filter((s) => !/^[A-Z][^.]*$/.test(s.title) || words(s.title) > 6 || /[A-Z]{3,}/.test(s.title) || /\s[A-Z][a-z]/.test(s.title) || /'|\.\.\.|[—–]/.test(s.title));
    check('title: sentence case, no full stop, at most 6 words, both games (docs/area/ui.md)', titleBad.length === 0, titleBad.map((s) => `${s.title} (${words(s.title)})`).join(' | '));
    // THE PHONE BAR HAS ONE TITLE LINE. 'Done: <title>' gets 286 px of the 360 px bar, and DECODE's
    // 'Get loaded by your human player' (31) needed 306: the bar grew a line the moment the step was
    // done. 28 characters is a proxy for the width, not a guarantee (the longest shipped is 27).
    const titleLong = allSteps.filter((s) => s.title.length > 28);
    check('title: 28 characters or fewer, so "Done: <title>" stays on the phone bar’s one line, both games', titleLong.length === 0, titleLong.map((s) => `${s.title} (${s.title.length})`).join(' | '));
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
    // ...the spec's own lines and each step's own (`TutorialStep.recap`), which a build is shown
    // only when it was offered the step
    const stepRecaps = allSteps.flatMap((s) => (s.recap ? [s.recap] : []));
    const recapBad = [...(BIOBUZZ_TUTORIAL.recap ?? []), ...(DECODE_TUTORIAL.recap ?? []), ...stepRecaps].filter((l) => !/^[A-Z]/.test(l) || !/\d/.test(l) || words(l) > 10 || /[—–]|'/.test(l));
    check('recap: both games list what was learned with what it scores, no dash', (BIOBUZZ_TUTORIAL.recap?.length ?? 0) > 0 && (DECODE_TUTORIAL.recap?.length ?? 0) > 0 && recapBad.length === 0, recapBad.join(' | '));
    // every touch cue is one the step's own hint is about
    const cueBad = allSteps.filter((s) => {
      const t = hintText(s.hint(touch));
      if (s.touchCue === 'shoot') return !t.includes('SHOOT');
      if (s.touchCue === 'intake') return !t.includes('INTAKE');
      if (s.touchCue === 'nectar') return !t.includes('NECTAR');
      if (s.touchCue === 'sticks') return !t.includes('DRIVE');
      // the TURN stick alone: pulsing DRIVE too says to push it
      if (s.touchCue === 'turn') return !t.includes('TURN') || t.includes('DRIVE');
      return /SHOOT|INTAKE|NECTAR|DRIVE|TURN/.test(t);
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
    try {
      im.keyboard.attach();
    } finally {
      if (realWindow === undefined) delete g.window;
      else g.window = realWindow;
    }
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
    // ── THE PAD ACROSS A REBUILD (`GamepadInput.muteHeld`) ───────────────────────
    // Muted by BUTTON and by STICK in the sampler, the keyboard's `muteHeld` over again. The mask
    // used to sit on the merged command, where (1) a pad button on a sim toggle played as Hold, or
    // on Flip front / Park mode played as Hold, was not a live field and was never masked, and
    // (2) a tap of the opposite KEY zeroed a held stick's axis and handed the stick back.
    const nav = globalThis.navigator as unknown as { getGamepads?: () => unknown[] };
    const had = Object.getOwnPropertyDescriptor(nav, 'getGamepads');
    const pad = { index: 0, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
    Object.defineProperty(nav, 'getGamepads', { value: () => [pad], configurable: true, writable: true });
    resetPadPicker();
    const listeners: Record<string, ((e: unknown) => void)[]> = {};
    const g = globalThis as { window?: unknown };
    const realWindow = g.window;
    const make = (b: ReturnType<typeof cloneBindings>): InputManager => {
      const im = new InputManager(b);
      for (const k of Object.keys(listeners)) listeners[k] = [];
      g.window = {
        addEventListener: (type: string, fn: (e: unknown) => void) => {
          (listeners[type] ??= []).push(fn);
        },
        removeEventListener: () => {},
      };
      try {
        im.keyboard.attach();
      } finally {
        if (realWindow === undefined) delete g.window;
        else g.window = realWindow;
      }
      return im;
    };
    const canvas = { tagName: 'CANVAS', isContentEditable: false };
    const key = (type: 'keydown' | 'keyup', k: string, code: string): void => {
      for (const fn of listeners[type] ?? []) fn({ key: k, code, target: canvas, repeat: false, metaKey: false, preventDefault: () => {} });
    };
    const press = (i: number, on: boolean): void => {
      pad.buttons[i] = { pressed: on, value: on ? 1 : 0 };
    };
    const rest = (): void => {
      pad.axes = [0, 0, 0, 0];
      for (let i = 0; i < pad.buttons.length; i++) press(i, false);
    };
    /** a robot whose sim toggles are all off, as a freshly staged one is */
    const fresh = { bbRampOut: false, bbRampHeld: false, bbBarOut: false, bbBarHeld: false, butterflyTank: false, driveModeHeld: false } as unknown as RobotState;
    let clock = 5000;
    const poll = (im: InputManager, r?: RobotState): RobotCommand => im.poll(r, (clock += 16));
    /** what `GameController.rebuildForTutorial` does to the input */
    const rebuild = (im: InputManager): void => {
      im.resetModes();
      im.suppressHeld();
    };
    try {
      {
        // A WORN STICK THAT RESTS PAST THE DEADZONE (0.14 against 0.12) IS NOT HELD. Muted at the
        // rebuild it never came back inside the deadzone, and the pad drove nothing from then on.
        const im = make(cloneBindings(DEFAULT_BINDINGS));
        pad.axes = [0, 0.14, 0, 0];
        poll(im);
        rebuild(im);
        pad.axes = [0, -1, 0, 0];
        const push = poll(im).driveY;
        // ...while one held hard over is muted, and letting it go to that same rest hands it back
        rebuild(im);
        const heldOver = poll(im).driveY;
        pad.axes = [0, 0.14, 0, 0];
        poll(im);
        pad.axes = [0, -1, 0, 0];
        const back = poll(im).driveY;
        check('mask: a stick resting at 0.14 still drives after a rebuild, and one held over is muted until it is let go', push > 0.9 && heldOver === 0 && back > 0.9, JSON.stringify({ push, heldOver, back }));
        rest();
      }
      // a button bound to each action under test, whatever the defaults are
      const withPad = (b: ReturnType<typeof cloneBindings>): ReturnType<typeof cloneBindings> => {
        const out = cloneBindings(b);
        out.pad.buttons.bbRamp = [11];
        out.pad.buttons.flyPreset = [];
        out.pad.buttons.bbBar = [1];
        out.pad.buttons.driveMode = [3];
        out.pad.buttons.flipFront = [2];
        out.pad.buttons.park = [0];
        out.pad.buttons.fire = [7];
        out.pad.buttons.intake = [6];
        return out;
      };
      const RAMP = 11, BAR = 1, MODE = 3, FLIP = 2, PARK = 0, FIRE = 7;

      // 1. SIM TOGGLES PLAYED AS HOLD: ramp, bar, drive mode
      for (const [action, button, field] of [['bbRamp', RAMP, 'bbRamp'], ['bbBar', BAR, 'bbBar'], ['driveMode', MODE, 'driveMode']] as const) {
        rest();
        const im = make(withPad(setActionMode(DEFAULT_BINDINGS, action, 'hold')));
        poll(im, fresh);
        press(button, true);
        const before = poll(im, fresh)[field];
        // the robot answers the press (ramp out, wheels down), so the follower stops pressing and the
        // command field goes quiet with the button still down: the state a field mask could not see
        const out = { ...(fresh as unknown as Record<string, boolean>), bbRampOut: true, bbBarOut: true, butterflyTank: true } as unknown as RobotState;
        let quiet = false;
        for (let i = 0; i < 6; i++) quiet = !poll(im, out)[field];
        rebuild(im);
        let leaked = -1;
        for (let i = 0; i < 60 && leaked < 0; i++) if (poll(im, fresh)[field]) leaked = i;
        press(button, false);
        for (let i = 0; i < 6; i++) poll(im, fresh);
        press(button, true);
        const again = poll(im, fresh)[field];
        check(
          `pad mute: ${action} on Hold, its button held across a rebuild, does not press in the new world; let go and pressed, it does`,
          before === true && quiet && leaked < 0 && again === true,
          JSON.stringify({ before, quiet, leakedAtPoll: leaked, again }),
        );
      }

      // 2. FLIP FRONT AND PARK MODE PLAYED AS HOLD: levels the controller reads, never command fields
      {
        rest();
        const im = make(withPad(setActionMode(setActionMode(DEFAULT_BINDINGS, 'flipFront', 'hold'), 'park', 'hold')));
        poll(im, fresh);
        press(FLIP, true);
        press(PARK, true);
        poll(im, fresh);
        const before = im.flipHeld && im.parkHeld;
        rebuild(im);
        let leaked = '';
        for (let i = 0; i < 60; i++) {
          poll(im, fresh);
          if (im.flipHeld || im.parkHeld || im.flipPressed || im.parkPressed) leaked = `poll ${i}: flip ${im.flipHeld} park ${im.parkHeld}`;
        }
        press(FLIP, false);
        press(PARK, false);
        poll(im, fresh);
        press(FLIP, true);
        press(PARK, true);
        poll(im, fresh);
        check(
          'pad mute: Flip front and Park mode on Hold, held across a rebuild, read as let go; let go and pressed, they are live',
          before && leaked === '' && im.flipHeld && im.parkHeld,
          JSON.stringify({ before, leaked, flip: im.flipHeld, park: im.parkHeld }),
        );
      }

      // 3. A HELD STICK IS NOT HANDED BACK BY THE OPPOSITE KEY
      {
        rest();
        const im = make(withPad(cloneBindings(DEFAULT_BINDINGS)));
        poll(im);
        pad.axes = [0, -1, 0, 0]; // left stick full forward
        const before = poll(im).driveY;
        rebuild(im);
        const m1 = poll(im).driveY;
        key('keydown', 's', 'KeyS');
        const o1 = poll(im).driveY;
        key('keyup', 's', 'KeyS');
        const o2 = poll(im).driveY;
        const o3 = poll(im).driveY;
        check(
          'pad mute: a stick held across a rebuild stays dead, and a tap of the opposite KEY does not hand it back',
          before > 0.9 && m1 === 0 && o1 === -1 && o2 === 0 && o3 === 0,
          JSON.stringify({ before, masked: m1, opposite: [o1, o2, o3] }),
        );
        // the stick is muted WHOLE: sliding it to another direction without centring is still the old hold
        pad.axes = [1, 0, 0, 0];
        const slid = poll(im);
        pad.axes = [0, 0, 0, 0];
        const centred = poll(im);
        pad.axes = [0, -1, 0, 0];
        const pushed = poll(im);
        check(
          'pad mute: the stick is muted whole (sliding it sideways is not a release), and is live once centred and pushed',
          slid.driveX === 0 && slid.driveY === 0 && centred.driveY === 0 && pushed.driveY > 0.9,
          JSON.stringify({ slid: [slid.driveX, slid.driveY], centred: centred.driveY, pushed: pushed.driveY }),
        );
        // ...and the OTHER stick, at rest at the call, was never muted
        rebuild(im);
        pad.axes = [0, -1, 1, 0];
        const other = poll(im);
        check('pad mute: the stick that was at rest at the call is live at once (turn), the held one is not', other.driveY === 0 && Math.abs(other.rotate) > 0.9, JSON.stringify({ driveY: other.driveY, rotate: other.rotate }));
      }

      // 4. A KEY PRESSED RIGHT AFTER THE CALL, OPPOSITE A HELD ONE, IS LIVE (the field mask swallowed it)
      {
        rest();
        const im = make(withPad(cloneBindings(DEFAULT_BINDINGS)));
        key('keydown', 'w', 'KeyW');
        poll(im);
        rebuild(im);
        key('keydown', 's', 'KeyS');
        const back = poll(im).driveY;
        key('keyup', 's', 'KeyS');
        key('keyup', 'w', 'KeyW');
        poll(im);
        check('mask: the opposite key pressed right after the call is live (W still held and dead, S drives back)', back === -1, String(back));
      }

      // 5. A PLAIN HELD BUTTON, AND ONE PRESSED BETWEEN THE CALL AND THE NEXT POLL
      {
        rest();
        const im = make(withPad(cloneBindings(DEFAULT_BINDINGS)));
        poll(im);
        press(6, true); // intake, held across
        const before = poll(im).intake;
        rebuild(im);
        press(FIRE, true); // pressed after the call, before the next sample
        const c = poll(im);
        check('pad mute: a button held across is dead, a button pressed between the call and the next poll is live', before && !c.intake && c.fire, JSON.stringify({ before, intake: c.intake, fire: c.fire }));
      }

      // 6. TRIGGERS THAT TURN
      {
        rest();
        const b = withPad(cloneBindings(DEFAULT_BINDINGS));
        b.pad.turnWith = 'triggers';
        const im = make(b);
        poll(im);
        press(6, true); // LT turns left
        const before = poll(im).rotate;
        rebuild(im);
        const masked = poll(im).rotate;
        press(6, false);
        poll(im);
        press(6, true);
        const again = poll(im).rotate;
        check('pad mute: a trigger that turns, held across a rebuild, is dead until it is let go', before > 0.9 && masked === 0 && again > 0.9, JSON.stringify({ before, masked, again }));
      }

      // 7. the touch stick is one control too: muted whole
      {
        rest();
        const im = make(withPad(cloneBindings(DEFAULT_BINDINGS)));
        im.setVirtualInput({ driveX: 1 });
        poll(im);
        rebuild(im);
        im.setVirtualInput({ driveX: 0, driveY: 1 }); // the thumb slides round without lifting
        const slid = poll(im);
        im.setVirtualInput({ driveX: 0, driveY: 0 });
        poll(im);
        im.setVirtualInput({ driveY: 1 });
        const pushed = poll(im);
        check('mask: the touch drive stick is muted whole (a thumb sliding round is not a release)', slid.driveX === 0 && slid.driveY === 0 && pushed.driveY === 1, JSON.stringify({ slid: [slid.driveX, slid.driveY], pushed: pushed.driveY }));
        im.releaseVirtual();
      }

      // 7b. A THUMB RESTING on a touch stick is not holding it: at the bare 0.05 it was muted by the
      // rebuild, and the stick was dead until the thumb was lifted. The pad's 0.14 check, for touch.
      {
        rest();
        const im = make(cloneBindings(DEFAULT_BINDINGS));
        const thumb = (d: number, t: number): RobotCommand => {
          im.setVirtualInput({ driveX: 0, driveY: d, rotate: t });
          return poll(im);
        };
        thumb(0.14, 0.14);
        rebuild(im);
        const push = thumb(1, 1);
        rebuild(im);
        const over = thumb(0.9, 0.9);
        const overDriving = im.touchDriving;
        thumb(0.14, 0.14); // back to rest, never lifted
        const back = thumb(1, 1);
        check(
          'mask: a thumb resting at 0.14 on a touch stick still drives and turns after a rebuild, and one held over is muted until it comes back to rest',
          push.driveY === 1 && push.rotate === 1 && over.driveY === 0 && over.rotate === 0 && !overDriving && back.driveY === 1 && back.rotate === 1,
          JSON.stringify({ push: [push.driveY, push.rotate], over: [over.driveY, over.rotate], back: [back.driveY, back.rotate] }),
        );
        // the drive stick is measured as a whole: 0.2 on both axes is 0.28 off centre
        im.releaseVirtual();
        im.setVirtualInput({ driveX: 0.2, driveY: 0.2 });
        poll(im);
        rebuild(im);
        const diag = poll(im);
        check('mask: a touch drive stick held diagonally is judged by how far it is off centre, not by one axis', diag.driveX === 0 && diag.driveY === 0, JSON.stringify([diag.driveX, diag.driveY]));
        im.releaseVirtual();
      }

      // 7c. A TANK, ON EVERY DEVICE AND BOTH STICK SETTINGS: what the card names really does it, through
      // the real input, the controller's own side mix (`resolveTankSides`) and the sim.
      {
        const kit = BB_PRESETS.find((s) => s.drivetrain === 'tank') ?? { ...BB_DEFAULT_SPEC, drivetrain: 'tank' as const };
        const rigs = [
          { game: 'biobuzz', tut: BIOBUZZ_TUTORIAL, spec: kit, mk: () => tutorialWorld('blue', kit, '2d'), step: biobuzzStep },
          { game: 'decode', tut: DECODE_TUTORIAL, spec: { ...DEFAULT_SPEC, drivetrain: 'tank' as const }, mk: () => decodeWorld('blue', { ...DEFAULT_SPEC, drivetrain: 'tank' }), step: decodeStep },
        ];
        // a rebound map, so a hint that named a default would press a dead key
        const moved = cloneBindings(DEFAULT_BINDINGS);
        moved.keys.driveUp = ['i'];
        moved.keys.tankRightDown = ['l'];
        const caps = (h: Hint): string[] => h.flatMap((p) => (typeof p === 'string' ? [] : [p.key]));
        const bad: string[] = [];
        const lines = new Set<string>();
        for (const rig of rigs) {
          /** hold one input for a second on the drive step's world: inches forward, degrees left */
          const go = (b: ReturnType<typeof cloneBindings>, mode: 'normal' | 'traditional', hold: (im: InputManager) => void): { fwd: number; turn: number } => {
            rest();
            const w = rig.mk();
            rig.tut.steps[0]!.stage?.(w, 0);
            const r = w.robots[0]!;
            // off the wall it is staged against, so back is as free as forward
            r.pos = { x: r.pos.x + 30 * Math.cos(r.heading), y: r.pos.y + 30 * Math.sin(r.heading) };
            const from = { ...r.pos, heading: r.heading };
            const im = make(b);
            poll(im);
            hold(im);
            let turn = 0;
            let last = r.heading;
            for (let t = 0; t < 40; t++) {
              const c = poll(im, r);
              resolveTankSides(c, mode, im.touchDriving);
              rig.step(w, SIM_DT, new Map([[0, c]]));
              turn += wrapAngle(r.heading - last);
              last = r.heading;
            }
            im.releaseVirtual();
            rest();
            return { fwd: (r.pos.x - from.x) * Math.cos(from.heading) + (r.pos.y - from.y) * Math.sin(from.heading), turn: (turn * 180) / Math.PI };
          };
          const expect = (what: string, got: { fwd: number; turn: number }, want: 'forward' | 'back' | 'left' | 'right'): void => {
            const ok =
              want === 'forward' ? got.fwd > 8 && Math.abs(got.turn) < 5
              : want === 'back' ? got.fwd < -2 && Math.abs(got.turn) < 5
              : want === 'left' ? got.turn > 30
              : got.turn < -30;
            if (!ok) bad.push(`${rig.game} ${what} should go ${want}: ${got.fwd.toFixed(1)} in, ${got.turn.toFixed(0)} deg`);
          };
          for (const b of [cloneBindings(DEFAULT_BINDINGS), moved]) {
            const keyOf = (cap: string): string => Object.values(b.keys).flat().find((k) => keyLabel(k) === cap) ?? cap;
            const down = (...names: string[]) => (): void => names.forEach((n) => key('keydown', keyOf(n), `T-${n}`));
            const c: TutorialHintCtx = { bindings: b, gamepad: false, touch: false };
            // one stick each: two keys to drive, two to turn, and no strafe key
            const arcade = caps(driveHint({ ...c, tank: 'arcade' }));
            lines.add(hintText(driveHint({ ...c, tank: 'arcade' })));
            if (arcade.length !== 4) bad.push(`arcade names ${arcade.join()}`);
            (['forward', 'back', 'left', 'right'] as const).forEach((want, i) => expect(`arcade ${arcade[i]}`, go(b, 'normal', down(arcade[i]!)), want));
            // one side each: left forward, left back, right forward, right back
            const sides = caps(driveHint({ ...c, tank: 'sides' }));
            lines.add(hintText(driveHint({ ...c, tank: 'sides' })));
            if (sides.length !== 4) bad.push(`sides names ${sides.join()}`);
            else {
              (['right', 'left', 'left', 'right'] as const).forEach((want, i) => expect(`sides ${sides[i]} alone`, go(b, 'traditional', down(sides[i]!)), want));
              expect('sides, both forward', go(b, 'traditional', down(sides[0]!, sides[2]!)), 'forward');
              expect('sides, both back', go(b, 'traditional', down(sides[1]!, sides[3]!)), 'back');
            }
            const turn = caps(turnHint({ ...c, tank: 'sides' }));
            lines.add(hintText(turnHint({ ...c, tank: 'sides' })));
            if (turn.length !== 4) bad.push(`sides turn names ${turn.join()}`);
            else {
              expect(`sides turn ${turn[0]} ${turn[1]}`, go(b, 'traditional', down(turn[0]!, turn[1]!)), 'right');
              expect(`sides turn ${turn[2]} ${turn[3]}`, go(b, 'traditional', down(turn[2]!, turn[3]!)), 'left');
            }
          }
          // THE PAD, one side each: the left stick is the left side whatever the player drives with
          for (const stick of ['left', 'right'] as const) {
            const b = cloneBindings(DEFAULT_BINDINGS);
            b.pad.driveStick = stick;
            const c: TutorialHintCtx = { bindings: b, gamepad: true, touch: false, tank: 'sides' };
            lines.add(hintText(driveHint(c)));
            lines.add(hintText(turnHint(c)));
            if (!/^Left stick .*left side, right stick the right$/.test(hintText(driveHint(c))) || !/both sticks.*opposite/.test(hintText(turnHint(c)))) bad.push(`pad line: ${hintText(driveHint(c))}`);
            const push = (l: number, r: number) => (): void => void (pad.axes = [0, -l, 0, -r]);
            expect('pad left stick', go(b, 'traditional', push(1, 0)), 'right');
            expect('pad right stick', go(b, 'traditional', push(0, 1)), 'left');
            expect('pad both sticks', go(b, 'traditional', push(1, 1)), 'forward');
            expect('pad sticks opposite', go(b, 'traditional', push(-1, 1)), 'left');
            // one stick each: the drive stick up drives, the other sideways turns
            const [dx, tx] = stick === 'left' ? [1, 2] : [3, 0];
            const one = (i: number, v: number) => (): void => void (pad.axes = pad.axes.map((_, j) => (j === i ? v : 0)));
            expect('pad arcade drive', go(b, 'normal', one(dx, -1)), 'forward');
            expect('pad arcade turn', go(b, 'normal', one(tx, -1)), 'left');
          }
          // THE TOUCH PAD has DRIVE and TURN on either setting: "One side each" did not move at all
          for (const mode of ['normal', 'traditional'] as const) {
            const b = cloneBindings(DEFAULT_BINDINGS);
            expect(`touch ${mode} DRIVE`, go(b, mode, (im) => im.setVirtualInput({ driveY: 1 })), 'forward');
            expect(`touch ${mode} DRIVE back`, go(b, mode, (im) => im.setVirtualInput({ driveY: -1 })), 'back');
            expect(`touch ${mode} TURN`, go(b, mode, (im) => im.setVirtualInput({ rotate: 1 })), 'left');
            for (const tank of ['arcade', 'sides'] as const) {
              const c: TutorialHintCtx = { bindings: b, gamepad: false, touch: true, tank };
              if (caps(driveHint(c)).join() !== 'DRIVE,TURN' || caps(turnHint(c)).join() !== 'TURN') bad.push(`touch ${tank}: ${hintText(driveHint(c))}`);
            }
          }
          // ...and a tank on that setting finishes the first step on touch
          {
            rest();
            const w = rig.mk();
            const runner = new TutorialRunner(rig.tut, rig.spec);
            runner.stage(w, 0);
            const im = make(cloneBindings(DEFAULT_BINDINGS));
            im.setVirtualInput({ driveY: 1 });
            let t = 0;
            for (; t < 600 && runner.phase === 'active'; t++) {
              if (runner.step!.done(w, 0)) im.releaseVirtual(); // there: the thumb comes off
              const c = poll(im, w.robots[0]!);
              resolveTankSides(c, 'traditional', im.touchDriving);
              rig.step(w, SIM_DT, new Map([[0, c]]));
              runner.tick(w, 0);
            }
            if (runner.phase === 'active') bad.push(`${rig.game}: a "One side each" tank did not finish step 1 on touch`);
            im.releaseVirtual();
          }
        }
        check('tank: every key and stick the card names drives or turns the robot, on a keyboard, a pad and touch, both stick settings, both games', bad.length === 0, bad.join(' | ') || [...lines].join(' | '));
        // the keyboard's own side command is not remixed: that is what "One side each" means
        const raw = cmd({ driveY: 1, leftDrive: 1 });
        resolveTankSides(raw, 'traditional', false);
        check('tank: on "One side each" the keyboard and the pad keep their raw sides', raw.leftDrive === 1 && raw.rightDrive === 0, JSON.stringify(raw));
        // ...and with a palm on the glass too (a tablet with a keyboard): the keys spinning the robot were
        // turned into driving straight
        {
          rest();
          const b = cloneBindings(DEFAULT_BINDINGS);
          const im = make(b);
          poll(im);
          key('keydown', b.keys.driveUp[0]!, 'T-palm-l');
          key('keydown', b.keys.tankRightDown[0]!, 'T-palm-r');
          im.setVirtualInput({ rotate: 0.02 });
          const c = poll(im);
          resolveTankSides(c, 'traditional', im.touchDriving);
          check('tank: on "One side each" a palm on the touch pad does not take the sides off the keyboard', im.touchDriving && c.leftDrive === 1 && c.rightDrive === -1, JSON.stringify([c.leftDrive, c.rightDrive]));
          im.releaseVirtual();
          rest();
        }
        const src = codeOf(readFileSync(join(root, 'src/game.ts'), 'utf8'));
        check(
          'tank: GameController mixes the sides after Flip front and Park mode, and tells the hints "sides" only for a device that has them',
          /cmd\.rotate \*= k;[\s\S]*if \(this\.drivesAsTank\(lr\)\) resolveTankSides\(cmd, this\.settings\.tankControlMode, this\.input\.touchDriving\);/.test(src) && /tankControlMode === 'traditional' && \(gamepad \|\| !touch\)/.test(src),
        );
        // the copy rules for a tank's lines, in every step of both games
        const wordy: string[] = [];
        for (const s of [...BIOBUZZ_TUTORIAL.steps, ...DECODE_TUTORIAL.steps])
          for (const tank of ['arcade', 'sides'] as const)
            for (const gamepad of [false, true])
              for (const fieldCentric of [false, true]) {
                const t = hintText(s.hint({ bindings: DEFAULT_BINDINGS, gamepad, touch: false, tank, fieldCentric, alliance: 'blue' }));
                if (words(t) > 25 || !/^[A-Z]/.test(t) || !t.endsWith('.') || /[—–]/.test(t)) wordy.push(`${s.id} (${words(t)}): ${t}`);
              }
        check('tank: every step’s hint stays a short sentence for a tank, 25 words at most', wordy.length === 0, wordy.join(' | '));
      }

      // 8. THE RESOLVER'S MEMORY IS OF THE OLD WORLD TOO (a combo is bound: `padChords.ts` rules 2 and 4)
      {
        rest();
        const b = withPad(cloneBindings(DEFAULT_BINDINGS));
        b.pad.combos.bbPlaceNectar = [[FIRE, 12]]; // RT + D-UP, with RT alone still Shoot
        b.pad.chordGraceMs = 200; // the widest wait: the polls below are microseconds apart
        const im = make(b);
        poll(im);
        press(FIRE, true);
        const waiting = !poll(im).fire; // a prefix inside its combo wait: not fired yet
        rebuild(im);
        let leaked = -1;
        for (let i = 0; i < 6 && leaked < 0; i++) if (poll(im).fire) leaked = i; // RT is never let go
        check('pad mute: a combo prefix still inside its wait at the rebuild is not fired as a tap by the mute', leaked < 0, JSON.stringify({ waiting, leakedAtPoll: leaked }));
        // ...and a tap whose latch (PAD_TAP_HOLD_MS) is live at the call does not play on into the new world
        rest();
        const im2 = make(b);
        poll(im2);
        press(FIRE, true);
        poll(im2);
        press(FIRE, false);
        const tapped = poll(im2).fire;
        rebuild(im2);
        const after = poll(im2).fire;
        check('pad mute: a tap still asserted at the rebuild is dropped with it', !after, JSON.stringify({ tapped, after }));
      }

      // 9. THE DROPOUT GRACE DOES NOT HAND THE OLD SAMPLE BACK
      {
        rest();
        const im = make(withPad(cloneBindings(DEFAULT_BINDINGS)));
        poll(im);
        press(FIRE, true);
        pad.axes = [0, -1, 0, 0];
        const before = poll(im);
        rebuild(im);
        Object.defineProperty(nav, 'getGamepads', { value: () => [], configurable: true, writable: true }); // gone for a frame
        const gap = poll(im);
        Object.defineProperty(nav, 'getGamepads', { value: () => [pad], configurable: true, writable: true });
        const back = poll(im);
        check(
          'pad mute: a pad that drops out for a frame right after a rebuild does not replay the sample from before it',
          before.fire && before.driveY > 0.9 && !gap.fire && gap.driveY === 0 && !back.fire && back.driveY === 0,
          JSON.stringify({ gap: [gap.driveY, gap.fire], back: [back.driveY, back.fire] }),
        );
      }

      // 10. A DEADZONE OF 0 (the slider's minimum): a stick at REST is not a held stick
      {
        rest();
        const b = withPad(cloneBindings(DEFAULT_BINDINGS));
        b.pad.deadzone = 0;
        const im = make(b);
        pad.axes = [0.0039, -0.0039, 0.0039, 0.0039]; // an 8-bit stick at rest never reads 0
        poll(im);
        rebuild(im);
        poll(im);
        pad.axes = [0.0039, -1, 1, 0.0039];
        const c = poll(im);
        check('pad mute: with the deadzone at 0, sticks at rest at the rebuild are not muted for good', c.driveY > 0.9 && Math.abs(c.rotate) > 0.9, JSON.stringify({ driveY: c.driveY, rotate: c.rotate }));
        rebuild(im); // both sticks really held now
        const dead = poll(im);
        pad.axes = [0.0039, -0.0039, 0.0039, 0.0039];
        poll(im);
        pad.axes = [0.0039, -1, 0.0039, 0.0039];
        const live = poll(im);
        check('pad mute: ...a stick held out is still muted there, and is live once it has rested', dead.driveY === 0 && dead.rotate === 0 && live.driveY > 0.9, JSON.stringify({ dead: [dead.driveY, dead.rotate], live: live.driveY }));
      }

      // 11. A BLUR DOES NOT UN-MUTE WHAT IS STILL HELD
      {
        rest();
        const im = make(withPad(cloneBindings(DEFAULT_BINDINGS)));
        key('keydown', 'w', 'KeyW');
        poll(im);
        rebuild(im);
        poll(im);
        for (const fn of listeners.blur ?? []) fn({});
        poll(im);
        for (const fn of listeners.focus ?? []) fn({});
        // W was never let go: the first the page hears of it again is the OS auto-repeat
        for (const fn of listeners.keydown ?? []) fn({ key: 'w', code: 'KeyW', target: canvas, repeat: true, metaKey: false, preventDefault: () => {} });
        const back = poll(im).driveY;
        key('keyup', 'w', 'KeyW');
        poll(im);
        key('keydown', 'w', 'KeyW');
        const again = poll(im).driveY;
        key('keyup', 'w', 'KeyW');
        poll(im);
        check('mask: a muted key held through a blur and a refocus stays muted (its auto-repeat is not a press); let go and pressed, it is live', back === 0 && again === 1, JSON.stringify({ back, again }));
        // the pad's half: the page loses focus (`GamepadInput.letGo`), then the pad reads anything else
        press(FIRE, true);
        pad.axes = [0, -1, 0, 0];
        poll(im);
        rebuild(im);
        poll(im);
        (im as unknown as { gamepad: { letGo(): void } }).gamepad.letGo();
        poll(im);
        pad.axes = [0, -0.98, 0, 0];
        const moved = poll(im);
        check('pad mute: a blur does not un-mute a button and a stick that are still held', !moved.fire && moved.driveY === 0, JSON.stringify({ fire: moved.fire, driveY: moved.driveY }));
      }

      // 12. START AND RESTART: no edge from a button held across, exactly one when pressed again
      {
        rest();
        const im = make(withPad(cloneBindings(DEFAULT_BINDINGS)));
        poll(im);
        press(9, true);
        press(8, true);
        poll(im);
        const before = im.startPressed && im.restartPressed;
        rebuild(im);
        let leaked = 0;
        for (let i = 0; i < 30; i++) {
          poll(im);
          if (im.startPressed || im.restartPressed) leaked++;
        }
        press(9, false);
        press(8, false);
        poll(im);
        const onRelease = im.startPressed || im.restartPressed;
        press(9, true);
        press(8, true);
        let starts = 0;
        let restarts = 0;
        for (let i = 0; i < 10; i++) {
          poll(im);
          if (im.startPressed) starts++;
          if (im.restartPressed) restarts++;
        }
        check('pad mute: Start and Restart held across a rebuild give no edge, none on release, and exactly one when pressed again', before && leaked === 0 && !onRelease && starts === 1 && restarts === 1, JSON.stringify({ before, leaked, onRelease, starts, restarts }));
      }

      // 13. FLIP FRONT AND PARK ON TOGGLE (their default): the edge the Hold checks above cannot reach
      {
        rest();
        const im = make(withPad(cloneBindings(DEFAULT_BINDINGS)));
        poll(im);
        press(2, true);
        press(0, true);
        poll(im);
        const before = im.flipPressed && im.parkPressed;
        rebuild(im);
        let leaked = 0;
        for (let i = 0; i < 30; i++) {
          poll(im);
          if (im.flipPressed || im.parkPressed) leaked++;
        }
        press(2, false);
        press(0, false);
        poll(im);
        const onRelease = im.flipPressed || im.parkPressed;
        press(2, true);
        press(0, true);
        let flips = 0;
        let parks = 0;
        for (let i = 0; i < 10; i++) {
          poll(im);
          if (im.flipPressed) flips++;
          if (im.parkPressed) parks++;
        }
        check('pad mute: Flip front and Park on Toggle held across a rebuild give no edge, none on release, and exactly one when pressed again', before && leaked === 0 && !onRelease && flips === 1 && parks === 1, JSON.stringify({ before, leaked, onRelease, flips, parks }));
      }

      // 14. A SECOND REBUILD WHILE A CONTROL IS STILL MUTED (Skip pressed twice with the stick held)
      {
        rest();
        const im = make(withPad(cloneBindings(DEFAULT_BINDINGS)));
        poll(im);
        press(FIRE, true);
        pad.axes = [0, -1, 0, 0];
        poll(im);
        rebuild(im);
        poll(im);
        rebuild(im);
        const still = poll(im);
        rest();
        poll(im);
        press(FIRE, true);
        pad.axes = [0, -1, 0, 0];
        const live = poll(im);
        check('pad mute: a second rebuild while a button and a stick are still muted keeps them muted; let go and pressed, they are live', !still.fire && still.driveY === 0 && live.fire && live.driveY > 0.9, JSON.stringify({ still: [still.driveY, still.fire], live: [live.driveY, live.fire] }));
      }

      // 15. THE ⌘ SWEEP IS A GUESS, LIKE A BLUR: macOS sends no keyup for a key let go under ⌘, so
      // when ⌘ comes up every key that went down under it is taken out of `down`. A key that is in
      // fact still held then comes back on its auto-repeat, and must still be muted.
      {
        rest();
        const im = make(withPad(cloneBindings(DEFAULT_BINDINGS)));
        const ev = (type: 'keydown' | 'keyup', k: string, code: string, o: { repeat?: boolean; meta?: boolean } = {}): void => {
          for (const fn of listeners[type] ?? []) fn({ key: k, code, target: canvas, repeat: o.repeat ?? false, metaKey: o.meta ?? false, preventDefault: () => {} });
        };
        ev('keydown', 'Meta', 'MetaLeft', { meta: true });
        ev('keydown', 'w', 'KeyW', { meta: true });
        poll(im);
        rebuild(im);
        poll(im);
        ev('keyup', 'Meta', 'MetaLeft');
        poll(im);
        ev('keydown', 'w', 'KeyW', { repeat: true });
        const repeat = poll(im).driveY;
        ev('keyup', 'w', 'KeyW');
        poll(im);
        ev('keydown', 'w', 'KeyW');
        const again = poll(im).driveY;
        ev('keyup', 'w', 'KeyW');
        poll(im);
        check('mask: a muted key that went down under ⌘ stays muted when ⌘ comes up (its auto-repeat is not a press); let go and pressed, it is live', repeat === 0 && again === 1, JSON.stringify({ repeat, again }));
      }

      // 16. A REBUILD THAT LANDS WHILE THE PAD IS AWAY (past the dropout grace) still mutes what it
      // was last seen holding: it comes back with the button down and the stick out, never let go
      {
        rest();
        const perf = globalThis.performance as { now: () => number };
        const hadNow = Object.getOwnPropertyDescriptor(perf, 'now');
        let t = perf.now();
        Object.defineProperty(perf, 'now', { value: () => t, configurable: true, writable: true });
        try {
          const im = make(withPad(cloneBindings(DEFAULT_BINDINGS)));
          const step = (): RobotCommand => {
            t += 16;
            return poll(im);
          };
          step();
          press(FIRE, true);
          pad.axes = [0, -1, 0, 0];
          const before = step();
          Object.defineProperty(nav, 'getGamepads', { value: () => [], configurable: true, writable: true });
          step();
          t += 5000; // well past any grace
          const gone = step();
          rebuild(im);
          Object.defineProperty(nav, 'getGamepads', { value: () => [pad], configurable: true, writable: true });
          const back = step();
          rest();
          step();
          press(FIRE, true);
          pad.axes = [0, -1, 0, 0];
          const live = step();
          check(
            'pad mute: a rebuild while the pad was away mutes what it was last seen holding, until it is let go',
            before.fire && before.driveY > 0.9 && !gone.fire && gone.driveY === 0 && !back.fire && back.driveY === 0 && live.fire && live.driveY > 0.9,
            JSON.stringify({ gone: [gone.driveY, gone.fire], back: [back.driveY, back.fire], live: [live.driveY, live.fire] }),
          );
        } finally {
          if (hadNow) Object.defineProperty(perf, 'now', hadNow);
          else delete (perf as { now?: unknown }).now;
          Object.defineProperty(nav, 'getGamepads', { value: () => [pad], configurable: true, writable: true });
        }
      }

      // 17. THE OTHER STICK. Only the left one was ever held across: the right stick turns by default,
      // and both drive a tank (`leftDrive` / `rightDrive`).
      {
        rest();
        const im = make(withPad(cloneBindings(DEFAULT_BINDINGS)));
        poll(im);
        pad.axes = [0, -1, 1, -1]; // left stick forward; right stick right and forward
        const before = poll(im);
        rebuild(im);
        const masked = poll(im);
        pad.axes = [0, -1, 0, -1]; // the right thumb slides off its turn axis without centring
        poll(im);
        pad.axes = [0, -1, -1, 0]; // ...and round to the other side: still the old hold
        const slid = poll(im);
        pad.axes = [0, -1, 0, 0];
        poll(im);
        pad.axes = [0, -1, 1, -1];
        const pushed = poll(im);
        check(
          'pad mute: the right stick held across a rebuild is dead whole (turn and the tank side), sliding round is not a release, and it is live once centred',
          Math.abs(before.rotate) > 0.9 && before.rightDrive > 0.9 && before.leftDrive > 0.9 &&
            masked.rotate === 0 && masked.rightDrive === 0 && masked.leftDrive === 0 && masked.driveY === 0 &&
            slid.rotate === 0 && slid.rightDrive === 0 &&
            Math.abs(pushed.rotate) > 0.9 && pushed.rightDrive > 0.9 && pushed.leftDrive === 0 && pushed.driveY === 0,
          JSON.stringify({ before: [before.rotate, before.leftDrive, before.rightDrive], masked: [masked.rotate, masked.leftDrive, masked.rightDrive], slid: [slid.rotate, slid.rightDrive], pushed: [pushed.rotate, pushed.leftDrive, pushed.rightDrive] }),
        );
      }

      // 18. A PAD THAT IS GONE PAST THE GRACE AND COMES BACK STILL HELD is still the old hold: the
      // mutes outlive the unplug (the sampler reads `performance.now`, stubbed as in 16)
      {
        rest();
        const perf = globalThis.performance as { now: () => number };
        const hadNow = Object.getOwnPropertyDescriptor(perf, 'now');
        let t = perf.now();
        Object.defineProperty(perf, 'now', { value: () => t, configurable: true, writable: true });
        try {
          const im = make(withPad(cloneBindings(DEFAULT_BINDINGS)));
          const step = (): RobotCommand => {
            t += 16;
            return poll(im);
          };
          step();
          pad.axes = [0, -1, 0, 0];
          press(FIRE, true);
          step();
          rebuild(im);
          step();
          Object.defineProperty(nav, 'getGamepads', { value: () => [], configurable: true, writable: true });
          step();
          t += PAD_DROPOUT_GRACE_MS + 30;
          const lost = step();
          Object.defineProperty(nav, 'getGamepads', { value: () => [pad], configurable: true, writable: true });
          const back = step();
          const back2 = step();
          pad.axes = [0, 0, 0, 0];
          press(FIRE, false);
          step();
          pad.axes = [0, -1, 0, 0];
          press(FIRE, true);
          const again = step();
          check(
            'pad mute: a pad that disconnects after a rebuild and comes back still held is still dead; let go and pushed, it is live',
            lost.driveY === 0 && !lost.fire && back.driveY === 0 && !back.fire && back2.driveY === 0 && !back2.fire && again.driveY > 0.9 && again.fire,
            JSON.stringify({ back: [back.driveY, back.fire], back2: [back2.driveY, back2.fire], again: [again.driveY, again.fire] }),
          );
        } finally {
          if (hadNow) Object.defineProperty(perf, 'now', hadNow);
          else delete (perf as { now?: unknown }).now;
          Object.defineProperty(nav, 'getGamepads', { value: () => [pad], configurable: true, writable: true });
        }
      }

      // 19. THE OTHER WAY ROUND FROM 3: a KEY held across, the stick pulled the opposite way after the call
      {
        rest();
        const im = make(withPad(cloneBindings(DEFAULT_BINDINGS)));
        key('keydown', 'w', 'KeyW');
        const before = poll(im).driveY;
        rebuild(im);
        const m1 = poll(im).driveY;
        pad.axes = [0, 1, 0, 0]; // pulled back after the call: the player's own
        const o1 = poll(im).driveY;
        pad.axes = [0, 0, 0, 0];
        const o2 = poll(im).driveY;
        const o3 = poll(im).driveY;
        key('keyup', 'w', 'KeyW');
        poll(im);
        check(
          'mask: a key held across stays dead when the stick is pulled the opposite way and let go, and the stick itself is live',
          before === 1 && m1 === 0 && o1 < -0.9 && o2 === 0 && o3 === 0,
          JSON.stringify({ before, masked: m1, stick: o1, after: [o2, o3] }),
        );
      }

      // 20. the touch pad: a thumb that slides ALL the way round and back, and a button let go and pressed
      {
        rest();
        const im = make(withPad(cloneBindings(DEFAULT_BINDINGS)));
        im.setVirtualInput({ driveX: 1, fire: true, intake: true });
        poll(im);
        rebuild(im);
        im.setVirtualInput({ driveX: 0, driveY: 1 });
        poll(im);
        im.setVirtualInput({ driveX: 1, driveY: 0 }); // back where it started, never lifted
        const round = poll(im);
        im.setVirtualInput({ fire: false });
        poll(im);
        im.setVirtualInput({ fire: true });
        const again = poll(im);
        check(
          'mask: a touch thumb that slides round and back is still the old hold; a touch button let go and pressed is live, the one still held is not',
          round.driveX === 0 && round.driveY === 0 && !round.fire && again.fire === true && again.intake === false && again.driveX === 0,
          JSON.stringify({ round: [round.driveX, round.driveY, round.fire], again: [again.fire, again.intake, again.driveX] }),
        );
        im.releaseVirtual();
      }

      // 21. A SECOND REBUILD WHILE THE PAGE IS BLURRED does not forget what the first one muted
      // (`Keyboard.muteHeld` is a union: a blur takes the key out of `down`, not out of the player's hand)
      {
        rest();
        const im = make(withPad(cloneBindings(DEFAULT_BINDINGS)));
        key('keydown', 'w', 'KeyW');
        poll(im);
        rebuild(im);
        poll(im);
        for (const fn of listeners.blur ?? []) fn({});
        poll(im);
        rebuild(im); // W is still held, and is not in `down` right now
        for (const fn of listeners.focus ?? []) fn({});
        for (const fn of listeners.keydown ?? []) fn({ key: 'w', code: 'KeyW', target: canvas, repeat: true, metaKey: false, preventDefault: () => {} });
        const back = poll(im).driveY;
        key('keyup', 'w', 'KeyW');
        poll(im);
        key('keydown', 'w', 'KeyW');
        const again = poll(im).driveY;
        key('keyup', 'w', 'KeyW');
        poll(im);
        check('mask: a key muted by one rebuild is still muted after a second rebuild that happened while the page was blurred', back === 0 && again === 1, JSON.stringify({ back, again }));
      }

      // 22. FIRE HELD ACROSS A SWITCH OF WINDOW is still the old hold when it repeats: it shoots, and it is
      // not the new press that turns Auto-fire back on after a lesson. The next real press is, also when
      // the key was let go while the window was away.
      {
        rest();
        const im = make(withPad(cloneBindings(DEFAULT_BINDINGS)));
        const repeat = (): void => {
          for (const fn of listeners.keydown ?? []) fn({ key: ' ', code: 'Space', target: canvas, repeat: true, metaKey: false, preventDefault: () => {} });
        };
        const away = (): void => {
          for (const fn of listeners.blur ?? []) fn({});
          for (let i = 0; i < 5; i++) frame();
          for (const fn of listeners.focus ?? []) fn({});
          for (let i = 0; i < 5; i++) frame();
        };
        let back = new AutoFireReturn();
        let armed = 0;
        const frame = (): boolean => {
          const fire = poll(im).fire;
          if (back.press(fire, im.fireHeldOver)) armed++;
          return fire;
        };
        key('keydown', ' ', 'Space');
        frame();
        away();
        let shoots = true;
        for (let i = 0; i < 10; i++) {
          repeat();
          shoots = frame() && shoots;
        }
        const byRepeat = armed;
        key('keyup', ' ', 'Space');
        frame();
        key('keydown', ' ', 'Space');
        frame();
        const byPress = armed;
        // let go while the window was away: no repeat, and the first press back counts
        back = new AutoFireReturn();
        armed = 0;
        frame();
        away();
        key('keydown', ' ', 'Space');
        frame();
        const afterAway = armed;
        key('keyup', ' ', 'Space');
        poll(im);
        // THE PAD'S HALF, and a Toggle: the pad reads as let go until any of it moves (`GamepadInput.letGo`),
        // then the held button acts again. It shoots and arms nothing, and neither device flips a latch
        for (const mode of ['hold', 'toggle'] as const) {
          const two = make(setActionMode(cloneBindings(DEFAULT_BINDINGS), 'fire', mode));
          const leave = (): void => {
            for (const fn of listeners.blur ?? []) fn({});
            (two as unknown as { gamepad: { letGo(): void } }).gamepad.letGo();
          };
          for (const device of ['pad', 'keyboard'] as const) {
            rest();
            two.resetModes();
            const ret = new AutoFireReturn();
            let on = 0;
            const run = (n: number): boolean => {
              let fire = false;
              for (let i = 0; i < n; i++) if (ret.press((fire = poll(two).fire), two.fireHeldOver)) on++;
              return fire;
            };
            const down = (): void => (device === 'pad' ? press(FIRE, true) : key('keydown', ' ', 'Space'));
            const up = (): void => (device === 'pad' ? press(FIRE, false) : key('keyup', ' ', 'Space'));
            down();
            const held = run(5);
            leave();
            run(10);
            for (const fn of listeners.focus ?? []) fn({});
            if (device === 'pad') pad.axes = [0.3, 0, 0, 0];
            else for (const fn of listeners.keydown ?? []) fn({ key: ' ', code: 'Space', target: canvas, repeat: true, metaKey: false, preventDefault: () => {} });
            const returned = run(5);
            const unasked = on;
            up();
            run(5);
            down();
            const pressed = run(5);
            up();
            run(5);
            check(
              `window switch (${device}, fire on ${mode}): a fire control held through it still shoots, is no new press, and the next real press is one`,
              held && returned && unasked === 0 && (mode === 'hold' ? pressed && on > 0 : !pressed),
              JSON.stringify({ held, returned, unasked, pressed, on }),
            );
          }
        }
        check('exit: a fire key held through a switch of window does not turn Auto-fire on by its auto-repeat, and the next real press does', shoots && byRepeat === 0 && byPress === 1 && afterAway === 1, JSON.stringify({ shoots, byRepeat, byPress, afterAway }));
      }

      // 23. A PAD BUTTON THAT IS ALSO PART OF A COMBO, HELD THROUGH A SWITCH OF WINDOW, IS NOT PRESSED AGAIN.
      // The resolver is reset while the pad reads as let go, so the button waited out the combo wait a second
      // time and came back as a new edge: Flip flipped, Park toggled, Restart restarted, with nothing pressed.
      // Let go inside that second wait it fired as a tap instead. (The sampler reads `performance.now`.)
      {
        rest();
        const perf = globalThis.performance as { now: () => number };
        const hadNow = Object.getOwnPropertyDescriptor(perf, 'now');
        let t = perf.now();
        Object.defineProperty(perf, 'now', { value: () => t, configurable: true, writable: true });
        try {
          const out: Record<string, unknown> = {};
          let ok = true;
          for (const [action, button, read] of [
            ['flipFront', 3, (m: InputManager) => m.flipPressed],
            ['park', 2, (m: InputManager) => m.parkPressed],
            ['start', 9, (m: InputManager) => m.startPressed],
            ['restart', 8, (m: InputManager) => m.restartPressed],
          ] as const) {
            for (const letGoEarly of [false, true]) {
              rest();
              const b = cloneBindings(DEFAULT_BINDINGS);
              if (action === 'flipFront' || action === 'park') setActionMode(b, action, 'toggle');
              b.pad.buttons[action] = [button];
              // the same button with LB is a combo for something else, so alone it is a prefix that waits
              b.pad.combos.bbReverse = [[4, button]];
              const im = make(b);
              let edges = 0;
              const run = (ms: number): void => {
                for (let spent = 0; spent < ms; spent += 16) {
                  t += 16;
                  poll(im);
                  if (read(im)) edges++;
                }
              };
              run(64);
              press(button, true);
              run(400);
              const first = edges;
              for (const fn of listeners.blur ?? []) fn({});
              (im as unknown as { gamepad: { letGo(): void } }).gamepad.letGo();
              run(400);
              for (const fn of listeners.focus ?? []) fn({});
              pad.axes = [0.3, 0, 0, 0]; // the pad reads something else: it is live again, the button still down
              if (letGoEarly) {
                run(32);
                press(button, false);
                run(400);
              } else run(800);
              const back = edges - first;
              press(button, false);
              run(64);
              press(button, true);
              run(400);
              const again = edges - first - back;
              press(button, false);
              run(64);
              out[`${action}${letGoEarly ? ' let go early' : ''}`] = [first, back, again];
              ok = ok && first === 1 && back === 0 && again === 1;
            }
          }
          check('window switch (pad, a button that is also in a combo): Flip, Park, Start and Restart held through it are not pressed again, let go early or late, and the next real press is one', ok, JSON.stringify(out));
        } finally {
          if (hadNow) Object.defineProperty(perf, 'now', hadNow);
          else delete (perf as { now?: unknown }).now;
        }
      }
    } finally {
      rest();
      if (had) Object.defineProperty(nav, 'getGamepads', had);
      else delete nav.getGamepads;
      resetPadPicker();
    }
  }
  {
    // ── SKIP AND RESET FADE FIRST ────────────────────────────────────────────────
    // Seen in the real app: the veil was raised by Next alone, so Skip and Reset rebuilt on the
    // press and the robot jumped across the field in plain sight.
    const { spec, flags } = synth([{ id: 'a', why: 'Because.' }, { id: 'b' }, { id: 'c' }]);
    const runner = new TutorialRunner(spec, BB_DEFAULT_SPEC);
    runner.stage(dummy, 0);
    tickN(runner, 5);
    const now = runner.skip();
    const vSkip = runner.view(kb, dummy, 0);
    check("skip: it starts the fade ('leaving') and does not ask for an advance yet", now === false && runner.phase === 'leaving' && runner.index === 0);
    check('skip: the fading card is not a completed one (no tick, no Next)', !vSkip.completed && !vSkip.canContinue);
    check('skip: a second Skip, a Reset and a Next during the fade are ignored', runner.skip() === false && (runner.reset(), runner.next()) === false && runner.phase === 'leaving');
    const fade = tickN(runner, LEAVE);
    check(`skip: after ${TUTORIAL_LEAVE_S}s tick() answers 'skip'`, fade.slice(0, -1).every((e) => e === null) && fade[LEAVE - 1] === 'skip', fade.map((e) => e ?? '.').join(''));
    const res = runner.advance(true);
    check('skip: the advance asks for a rebuild and opens the next step', res.more && res.rebuild && runner.index === 1 && runner.phase === 'active');
    // RESET
    runner.stage(dummy, 0);
    tickN(runner, 5);
    runner.reset();
    check("reset: it starts the fade and stays on the step", runner.phase === 'leaving' && runner.index === 1);
    const fade2 = tickN(runner, LEAVE);
    check(`reset: after ${TUTORIAL_LEAVE_S}s tick() answers 'replay'`, fade2.slice(0, -1).every((e) => e === null) && fade2[LEAVE - 1] === 'replay', fade2.map((e) => e ?? '.').join(''));
    runner.replay();
    runner.stage(dummy, 0);
    check('reset: replay() puts the same step back to active', runner.phase === 'active' && runner.index === 1);
    // a completed step fades for Next and says so
    flags.b = true;
    runner.tick(dummy, 0);
    check('completed: a latched success says completed', runner.view(kb, dummy, 0).completed === true);
    // SKIP ON THE LAST STEP ends the tutorial at once: nothing is rebuilt, so nothing is hidden
    runner.advance(true);
    runner.stage(dummy, 0);
    const last = runner.skip();
    check('skip: on the last step it answers true (advance now) with no fade', last === true && runner.phase === 'active' && runner.index === 2);
    const fin = runner.advance(true);
    check('skip: ...and that advance finishes with no rebuild', !fin.more && !fin.rebuild && runner.isFinished);
    check('skip / reset: inert once finished', runner.skip() === false && (runner.reset(), runner.phase) === 'finished');
    {
      // ── SKIP AND RESET ON A COMPLETED STEP, and what the fading card shows ──
      const { spec: sp, flags: fl } = synth([{ id: 'a', why: 'W', progress: () => ({ have: 1, need: 3 }), target: () => ({ kind: 'spot', x: 0, y: 0, r: 1, label: 'x' }) }, { id: 'b', continues: true }, { id: 'c' }]);
      const rn = new TutorialRunner(sp, BB_DEFAULT_SPEC);
      rn.stage(dummy, 0);
      // from ACTIVE: the fading card is the working card, with its live tally and no marker
      rn.skip();
      const vA = rn.view(kb, dummy, 0);
      check('skip from active: the tally is the live one through the fade (not forced full), and the marker is gone', vA.progress?.have === 1 && !vA.completed && rn.target(dummy, 0) === null, JSON.stringify(vA.progress));
      rn.replay();
      rn.stage(dummy, 0);
      fl.a = true;
      rn.tick(dummy, 0);
      tickN(rn, FLOW - 1); // one tick short of flowing on by itself
      check('skip in success: accepted (it fades)', rn.skip() === false && rn.phase === 'leaving');
      const v = rn.view(kb, dummy, 0);
      check('skip in success: the card keeps its tick and full tally through the fade, Next is off', v.completed && v.progress?.have === 3 && !v.canContinue);
      const fd = tickN(rn, LEAVE);
      check("skip in success: the flow timer does not cut the fade short, and tick() answers 'skip'", fd.slice(0, -1).every((e) => e === null) && fd[LEAVE - 1] === 'skip', fd.map((e) => e ?? '.').join(''));
      const rs = rn.advance(true);
      check('skip in success: lands on the very next step, rebuilt', rs.rebuild && rn.index === 1);
      rn.stage(dummy, 0);
      fl.b = true;
      rn.tick(dummy, 0);
      rn.reset();
      const vR = rn.view(kb, dummy, 0);
      check('reset in success: the card keeps its tick through the fade', vR.completed && rn.phase === 'leaving' && !vR.canContinue);
      tickN(rn, LEAVE);
      rn.replay();
      rn.stage(dummy, 0);
      fl.b = false;
      check('reset in success: the step is active again and no longer completed', rn.phase === 'active' && !rn.view(kb, dummy, 0).completed && rn.index === 1);
    }
    // A SKIP OR A RESET PART-WAY THROUGH A FADE does not start it over or change what it is for
    // (the check above presses them on the tick the fade starts, where a restart cannot be told
    // apart: a Skip that restarted the fade kept the veil up for as long as the player kept tapping)
    {
      const { spec: s2 } = synth([{ id: 'a' }, { id: 'b' }]);
      const r2 = new TutorialRunner(s2, BB_DEFAULT_SPEC);
      r2.stage(dummy, 0);
      r2.skip();
      const head = tickN(r2, 10);
      const again = r2.skip();
      r2.reset();
      const tail = tickN(r2, LEAVE - 10);
      check(
        'skip: a Skip or a Reset part-way through the fade neither restarts it nor changes its answer',
        again === false && head.every((e) => e === null) && tail.slice(0, -1).every((e) => e === null) && tail[tail.length - 1] === 'skip',
        [...head, ...tail].map((e) => e ?? '.').join(''),
      );
    }
    // and the controller routes them: a source rule, because the controller needs a canvas
    const game = readFileSync(join(root, 'src/game.ts'), 'utf8');
    // Read as CODE (comments out) and by the SHAPE of each arm: `includes('t.skip()')` was met by a
    // Skip that rebuilt on the press, by a 'replay' arm that never rebuilt, and by a commented-out call.
    const skipBody = codeOf(/tutorialSkip\(stepId\?: string\): void \{([\s\S]*?)\n  \}/.exec(game)?.[1] ?? '');
    const replayBody = codeOf(/tutorialReplay\(stepId\?: string\): void \{([\s\S]*?)\n  \}/.exec(game)?.[1] ?? '');
    check(
      'skip / reset: GameController goes through the fade (runner.skip / runner.reset), never a rebuild on the press',
      // the advance is CONDITIONAL on skip()'s answer and is the only one; Reset neither advances, replays nor rebuilds
      /if \(t\.skip\(\)\) this\.advanceTutorial\(true\);/.test(skipBody) && (skipBody.match(/advanceTutorial\(/g) ?? []).length === 1 && !skipBody.includes('rebuildForTutorial') &&
        /\.reset\(\);/.test(replayBody) && !/rebuildForTutorial|advanceTutorial|\.replay\(\)/.test(replayBody),
      JSON.stringify({ skip: skipBody.trim().split('\n').pop(), reset: replayBody.trim().split('\n').pop() }),
    );
    // the loop's own arm for each answer: 'replay' replays AND rebuilds AND stops the loop; 'skip'
    // reaches advanceTutorial(true) through the same condition 'advance' does
    const loop = codeOf(/if \(this\.tutorial\) \{\s*const ev = this\.tutorial\.tick\([\s\S]*?\n      \}\n/.exec(game)?.[0] ?? '');
    const replayArm = /ev === 'replay'\) \{([\s\S]*?)\}/.exec(loop)?.[1] ?? '';
    check(
      "skip / reset: the step loop handles tick()'s 'skip' and 'replay'",
      /\.replay\(\);/.test(replayArm) && /this\.rebuildForTutorial\(\);/.test(replayArm) && /return;/.test(replayArm) &&
        /\(ev === 'advance' \|\| ev === 'skip'\) && this\.advanceTutorial\(ev === 'skip'\)\) return;/.test(loop),
      loop.replace(/\s+/g, ' ').slice(0, 300),
    );
    // THE GAME'S OWN RESET (the HUD button, the Restart key) IS THE SAME RESET in a running tutorial.
    // It went straight to restart()'s rebuild: no fade, and no held-input mute.
    const restartBody = /\n  restart\(\): void \{([\s\S]*?)\n  \}/.exec(game)?.[1] ?? '';
    const guard = restartBody.indexOf('this.tutorial && !this.tutorial.isFinished');
    const routed = restartBody.indexOf('this.tutorialReplay()');
    const rebuilt = restartBody.indexOf('this.makeWorld(');
    check(
      'skip / reset: restart() in a running tutorial goes through the Reset-step fade, before anything is rebuilt',
      guard >= 0 && routed > guard && rebuilt > routed && /this\.tutorialReplay\(\);\s*return;/.test(restartBody),
      JSON.stringify({ guard, routed, rebuilt }),
    );
  }
  {
    // FORWARD IS UP THE SCREEN. Every pose of the first world faces away from the driver's wall
    // (blue's is +x, red's -x), and the first marker and the pollen are straight ahead. Staged
    // facing along the wall, W on Robot-centric drove the robot sideways across the screen.
    for (const alliance of ['blue', 'red'] as const) {
      const away = alliance === 'blue' ? { x: -1, y: 0 } : { x: 1, y: 0 };
      const bad: string[] = [];
      for (const id of ['drive', 'turn', 'capture', 'garden', 'shoot', 'park']) {
        const w = tutorialWorld(alliance, BB_DEFAULT_SPEC, '2d');
        const runner = new TutorialRunner(BIOBUZZ_TUTORIAL, BB_DEFAULT_SPEC);
        while (runner.step && runner.step.id !== id) runner.advance(true);
        runner.stage(w, 0);
        const r = w.robots[0];
        const facing = Math.cos(r.heading) * away.x + Math.sin(r.heading) * away.y;
        if (facing < 0.999) bad.push(`${id}: heading ${r.heading.toFixed(2)}`);
        if (id === 'drive' || id === 'capture') {
          const t = runner.target(w, 0);
          const c = t ? centreOf(t) : { x: NaN, y: NaN };
          const d = hyp(c.x - r.pos.x, c.y - r.pos.y);
          const ahead = ((c.x - r.pos.x) * away.x + (c.y - r.pos.y) * away.y) / d;
          if (!(ahead > 0.999)) bad.push(`${id}: marker not straight ahead (${ahead.toFixed(3)})`);
          if (id === 'drive' && !(d - 13 >= 20)) bad.push(`drive: only ${(d - 13).toFixed(0)} in to where the step is done`);
        }
      }
      check(`stage: every pose of the BIOBUZZ lesson faces away from the driver, with the first marker and the pollen straight ahead (${alliance})`, bad.length === 0, bad.join('; '));
    }
  }
  {
    // ...AND IT DRIVES THAT WAY. The pose is half the claim: forward on the stick has to carry the robot
    // UP THE SCREEN and onto the first marker with no other input, in both drive frames. "Up" is read off
    // the camera's own rule (`viewAngleOf`: rotate by it, then flip y), not typed a second time here.
    for (const alliance of ['blue', 'red'] as const) {
      for (const fieldCentric of [false, true]) {
        const w = createBiobuzzWorld('free', 20260918, [{ ...tutorialSetup(alliance, BB_DEFAULT_SPEC), assists: tutorialAssists({ ...PLAYER_ASSISTS, fieldCentric }) }], undefined, '2d');
        const runner = new TutorialRunner(BIOBUZZ_TUTORIAL, BB_DEFAULT_SPEC);
        runner.stage(w, 0);
        const r = w.robots[0]!;
        const p0 = { ...r.pos };
        const up = rot({ x: 0, y: 1 }, -viewAngleOf(alliance));
        let at = -1;
        for (let t = 0; t < Math.round(2 / SIM_DT) && at < 0; t++) {
          biobuzzStep(w, SIM_DT, new Map([[0, cmd({ driveY: 1 })]]));
          if (runner.tick(w, 0) === 'success') at = t;
        }
        const mx = r.pos.x - p0.x;
        const my = r.pos.y - p0.y;
        const along = (mx * up.x + my * up.y) / Math.max(1e-9, hyp(mx, my));
        check(
          `drive: forward alone finishes the first step, and moves the robot straight up the screen (${alliance}, ${fieldCentric ? 'Field-centric' : 'Robot-centric'})`,
          at >= 0 && along > 0.999,
          `${at >= 0 ? `done in ${secs(at)}` : 'never done'}; moved ${mx.toFixed(1)},${my.toFixed(1)}, ${along.toFixed(3)} of it up the screen`,
        );
      }
    }
  }
  {
    // THE COLLECT STEP'S ROW, AND THE WORLD BEFORE IT. Straight ahead of a robot that does not turn
    // is the only place a new driver collects from (the intake is at the front), so every pollen of
    // the row is on the robot's own line; and the driving step's lane holds none at all, because a
    // robot with Auto-intake collects whatever it is driven over.
    const loose = (w: World): { x: number; y: number }[] => w.balls.filter((b) => b.state.kind === 'ground' && bbKindOf(b) === 'pollen').map((b) => ({ x: b.pos.x, y: b.pos.y }));
    for (const alliance of ['blue', 'red'] as const) {
      const away = alliance === 'blue' ? { x: -1, y: 0 } : { x: 1, y: 0 };
      /** a point as (inches ahead of the robot, inches off its line) */
      const rel = (r: RobotState, q: { x: number; y: number }): { ahead: number; off: number } => ({
        ahead: (q.x - r.pos.x) * away.x + (q.y - r.pos.y) * away.y,
        off: Math.abs((q.x - r.pos.x) * -away.y + (q.y - r.pos.y) * away.x),
      });
      const capture = BIOBUZZ_TUTORIAL.steps.find((s) => s.id === 'capture')!;
      const fresh = tutorialWorld(alliance, BB_DEFAULT_SPEC, '2d');
      const before = loose(fresh).map((q) => `${q.x.toFixed(2)},${q.y.toFixed(2)}`);
      const w = tutorialWorld(alliance, BB_DEFAULT_SPEC, '2d');
      capture.stage?.(w, 0);
      const r = w.robots[0]!;
      // the row is what the stage laid: every loose pollen the unstaged field did not already have
      const row = loose(w).filter((q) => !before.includes(`${q.x.toFixed(2)},${q.y.toFixed(2)}`)).map((q) => rel(r, q)).sort((p, q) => p.ahead - q.ahead);
      const gaps = row.slice(1).map((q, i) => q.ahead - row[i].ahead);
      const front = bbFootprint(BB_DEFAULT_SPEC).front;
      check(
        `collect: the row is the hopper's ${bbHopperCap(BB_DEFAULT_SPEC)} pollen, every one dead ahead of the staged robot (${alliance})`,
        row.length === bbHopperCap(BB_DEFAULT_SPEC) && row.every((q) => q.off < 0.01 && q.ahead > 0),
        row.map((q) => `${q.ahead.toFixed(1)} ahead, ${q.off.toFixed(2)} off`).join(' | '),
      );
      // NOT IN THE INTAKE AT TICK 0, AND NOT ONE PUSH LONG: at 5 in apart starting 12 in out, the
      // three were in the hopper 0.37 s after the stick moved
      check(
        `collect: the first pollen is clear of the intake and the row is spaced out, at least 12 in apart (${alliance})`,
        row.length > 2 && row[0].ahead - front >= 6 && gaps.every((g) => g >= 12),
        `first ${(row[0]?.ahead - front).toFixed(1)} in past the front edge; gaps ${gaps.map((g) => g.toFixed(1)).join(', ')}`,
      );
      // the lane ends short of the far wall: the opponent's loading zone and its staged pollen are there
      const farthest = row[row.length - 1]?.ahead ?? Infinity;
      const toFarWall = 72 + Math.abs(r.pos.x); // the robot is staged on its own side of the centre line
      check(`collect: the row stops at least 30 in short of the far wall (${alliance})`, Math.abs(r.pos.x) < 72 && toFarWall - farthest >= 30, `${(toFarWall - farthest).toFixed(1)} in short`);
      const d = tutorialWorld(alliance, BB_DEFAULT_SPEC, '2d');
      const onFloor = new Set(d.balls.filter((b) => b.state.kind === 'ground').map((b) => b.id));
      BIOBUZZ_TUTORIAL.steps[0].stage?.(d, 0);
      const rd = d.robots[0]!;
      // the lane the driving step is driven along, out to where the collect row ends
      const inLane = loose(d).map((q) => rel(rd, q)).filter((q) => q.off < 14 && q.ahead > -12 && q.ahead < 110);
      check(
        `drive: the driving step's world has NO pollen in the lane ahead (nothing to collect before the collect step) (${alliance})`,
        inLane.length === 0 && heldPollen(d) === 0,
        `${inLane.length} in the lane, ${heldPollen(d)} held`,
      );
      // what the stage put down (the field's own staging is not this file's to judge)
      const put = d.balls.filter((b) => b.state.kind === 'ground' && !onFloor.has(b.id));
      const stacked = put.filter((q) => d.balls.some((o) => o.id !== q.id && o.state.kind === 'ground' && hyp(o.pos.x - q.pos.x, o.pos.y - q.pos.y) < 2.5));
      check(
        `drive: the ${put.length} pollen taken out of the hopper are put down clear of every other element (${alliance})`,
        put.length === bbHopperCap(BB_DEFAULT_SPEC) && stacked.length === 0,
        stacked.map((q) => `${q.pos.x.toFixed(1)},${q.pos.y.toFixed(1)}`).join(' '),
      );
    }
  }
  {
    // THE CARD ITSELF (`TutorialCard`). `completed`, not the phase, puts the tick on it: a Skip and a
    // Reset fade too, and drawn from the phase they showed "Done" for a step nobody did. The static
    // import also puts the card in this lane's cache graph, and the reads below put GameView,
    // tutorial.css and shell.css there, so `test:changed` re-runs the lane when one of them changes.
    const { spec, flags } = synth([{ id: 'a', why: 'Because it scores.', progress: () => ({ have: 1, need: 3 }) }, { id: 'b' }]);
    const runner = new TutorialRunner(spec, BB_DEFAULT_SPEC);
    runner.stage(dummy, 0);
    const noop = (): void => {};
    const draw = (v: TutorialView): string => renderToStaticMarkup(createElement(TutorialCard, { view: v, onNext: noop, onSkip: noop, onReplay: noop, onExit: noop }));
    const nextButton = (h: string): string => /<button[^>]*ds-tut-next[^>]*>/.exec(h)?.[0] ?? '';
    const active = draw(runner.view(kb, dummy, 0));
    runner.skip();
    const skipping = draw(runner.view(kb, dummy, 0));
    runner.replay();
    flags.a = true;
    runner.tick(dummy, 0);
    tickN(runner, HOLD);
    const done = draw(runner.view(kb, dummy, 0));
    runner.next();
    const leaving = draw(runner.view(kb, dummy, 0));
    const isDone = (h: string): boolean => h.includes('ds-tut ok') && h.includes('ds-tut-tick') && h.includes('Done: step a') && h.includes('Because it scores.') && !h.includes('ds-tut-tally') && !h.includes('Do it.');
    const isStep = (h: string): boolean => !h.includes('ds-tut ok') && !h.includes('ds-tut-tick') && !h.includes('Done:') && nextButton(h) === '' && h.includes('Step a') && h.includes('Do it.') && h.includes('1 / 3');
    check('card: an active step is drawn as the instruction, its hint and its tally, with no tick and no Next', isStep(active));
    check('card: a step being skipped or reset is drawn the same way while it fades, never as "Done"', isStep(skipping));
    check('card: a completed step is drawn done, with what it scores and Next, and without the tally', isDone(done) && nextButton(done) !== '' && !nextButton(done).includes('disabled'), nextButton(done));
    check('card: ...and stays drawn done while it fades for Next, with the button withdrawn', isDone(leaving) && nextButton(leaving).includes('disabled'), nextButton(leaving));
    // THE FINISHED CARD IS NOT A HUD BAND: it is taller than a step's card, and as a band its arrival
    // re-fitted the 3D camera and moved the whole field under the player's last result
    while (!runner.isFinished) runner.advance(true);
    const fin = draw(runner.view(kb, dummy, 0));
    const stepRoot = /<div[^>]*class="ds-tut[ "][^>]*>/.exec(active)?.[0] ?? '';
    const finRoot = /<div[^>]*class="ds-tut done"[^>]*>/.exec(fin)?.[0] ?? '';
    check('card: a step’s card is a HUD band and the finished card is not (its arrival must not re-fit the field)', stepRoot.includes('data-hud-band') && finRoot !== '' && !fin.includes('data-hud-band'), JSON.stringify({ stepRoot, finRoot }));
    // the veil is raised by the PHASE, for all three fades
    const view = readFileSync(join(root, 'src/ui/GameView.tsx'), 'utf8');
    check("veil: GameView raises it whenever the tutorial is 'leaving' (Next, Skip and Reset alike)", /hud\.tutorial\.phase === 'leaving' \? 'ds-tut-veil on' : 'ds-tut-veil'/.test(view));
    const css = readFileSync(join(root, 'src/ui/tutorial.css'), 'utf8');
    const shell = readFileSync(join(root, 'src/ui/shell.css'), 'utf8');
    const veil = /\.ds-tut-veil \{([\s\S]*?)\n\}/.exec(css)?.[1].replace(/\/\*[\s\S]*?\*\//g, '') ?? '';
    const veilOn = /\.ds-tut-veil\.on \{([\s\S]*?)\n\}/.exec(css)?.[1] ?? '';
    // OPAQUE: one solid colour, through a token that is itself a plain hex everywhere it is defined
    const bg = /background:\s*([^;]+);/.exec(veil)?.[1].trim() ?? '';
    const token = /^var\((--[a-z0-9-]+)\)$/.exec(bg)?.[1] ?? '';
    const defs = token ? [...shell.matchAll(new RegExp(`${token}:\\s*([^;]+);`, 'g'))].map((m) => m[1].trim()) : [];
    check(
      'veil: it is OPAQUE when raised (one solid colour at opacity 1; every scrim tried let the jump show through)',
      defs.length > 0 && defs.every((v) => /^#[0-9a-f]{6}$/i.test(v)) && /opacity:\s*1;/.test(veilOn),
      `background ${bg || 'none'} = ${defs.join(' / ') || 'undefined'}`,
    );
    const durMs = Number(/--ds-dur-screen:\s*(\d+)ms/.exec(shell)?.[1] ?? NaN);
    check('veil: it fades in over --ds-dur-screen, and the runner’s fade outlasts one HUD poll plus that, so the rebuild lands on a covered field', /transition:\s*opacity var\(--ds-dur-screen\)/.test(veil) && TUTORIAL_LEAVE_S * 1000 >= 100 + durMs, `${TUTORIAL_LEAVE_S * 1000} ms against 100 + ${durMs}`);
  }
  {
    // ── THE START CONTROL (`TutorialRunner.start`): Next, a HOLD to skip, and the finished card ──
    const SKIP = Math.round(TUTORIAL_SKIP_HOLD_S / SIM_DT);
    /** one frame a tick with the control down, `pressed` on the first of them only */
    const hold = (r: TutorialRunner, n: number, pressed: boolean): { evs: TutorialTick[]; next: boolean } => {
      const evs: TutorialTick[] = [];
      let next = false;
      for (let i = 0; i < n; i++) {
        next = r.start(pressed && i === 0, true) || next;
        evs.push(r.tick(dummy, 0));
      }
      return { evs, next };
    };
    const { spec, flags } = synth([{ id: 'a' }, { id: 'b', continues: true }, { id: 'c' }]);
    const r = new TutorialRunner(spec, BB_DEFAULT_SPEC);
    r.stage(dummy, 0);
    const short = hold(r, SKIP - 1, true);
    const cue = r.view(kb, dummy, 0).skipping;
    r.start(false, false);
    tickN(r, SKIP * 2);
    check('skip hold: letting go one tick early does nothing, however long it is then left', cue && short.evs.every((e) => e === null) && r.phase === 'active' && r.index === 0 && !r.view(kb, dummy, 0).skipping);
    hold(r, SKIP * 2, false);
    check('skip hold: a control that was already down when the step opened never skips it (no press on this step)', r.phase === 'active' && r.index === 0);
    r.start(false, false);
    hold(r, SKIP, true);
    const fade = r.phase;
    const evs = tickN(r, LEAVE);
    check(`skip hold: ${TUTORIAL_SKIP_HOLD_S}s from a press on the step starts the Skip fade, and the caller hears 'skip' at its end`, fade === 'leaving' && !r.view(kb, dummy, 0).completed && evs[LEAVE - 1] === 'skip', `${fade}, ${String(evs[LEAVE - 1])}`);
    // the press that is NEXT, kept down through the step it opened
    const n = new TutorialRunner(spec, BB_DEFAULT_SPEC);
    n.stage(dummy, 0);
    flags.a = true;
    n.tick(dummy, 0);
    tickN(n, HOLD);
    const took = n.start(true, true);
    n.advance();
    hold(n, SKIP * 3, false);
    check('skip hold: Next, with the control kept down after it, does not skip the step it opened', took && n.index === 1 && n.phase === 'active', `${n.index} ${n.phase}`);
    // a step finished halfway through the hold is done, not skipped, and that hold is not Next either
    const m = new TutorialRunner(spec, BB_DEFAULT_SPEC);
    m.stage(dummy, 0);
    flags.a = false;
    hold(m, SKIP >> 1, true);
    flags.a = true;
    const rest = hold(m, SKIP, false);
    check('skip hold: a step done partway through the hold is Done, and staying down neither skips nor continues', rest.evs[0] === 'success' && !rest.next && m.phase === 'success' && m.index === 0, `${m.phase} ${m.index}`);
    // THE FINISHED CARD: the press that ended the last step is not an answer to it
    while (!m.isFinished) m.advance(true);
    const early = m.finishSeen;
    tickN(m, HOLD - 1);
    const almost = m.finishSeen;
    tickN(m, 1);
    check('finish: the Start control means the practice match only once the finished card has been up for the minimum hold', !early && !almost && m.finishSeen && m.view(kb, dummy, 0).canContinue && !m.start(true, true));
    // the last step, skipped by the hold, ends the lesson at once: there is no world to fade to
    const one = synth([{ id: 'z' }]);
    const l = new TutorialRunner(one.spec, BB_DEFAULT_SPEC);
    l.stage(dummy, 0);
    check("skip hold: on the last step the hold answers 'skip' at once (nothing to fade to)", hold(l, SKIP, true).evs[SKIP - 1] === 'skip' && l.phase === 'active');
  }
  {
    // ── THE CARD NAMES ITS KEYS, by binding and device ──
    const { spec } = synth([{ id: 'a' }], { recap: ['One: 1'], extras: (c) => [[control(c, 'intake', 'intake'), ' picks up.']] });
    const slow = { ...spec, steps: spec.steps.map((s) => ({ ...s, nudgeS: 1 })) };
    const noop = (): void => {};
    const draw = (v: TutorialView, practice = true): string =>
      renderToStaticMarkup(createElement(TutorialCard, { view: v, onNext: noop, onSkip: noop, onReplay: noop, onExit: noop, onPractice: practice ? noop : undefined }));
    const text = (h: string): string => h.replace(/<span class="ds-sr">.*?<\/span>/g, '').replace(/<[^>]+>/g, '');
    const nudge = (h: string): string => text(/<p class="ds-tut-nudge"[^>]*>(.*?)<\/p>/.exec(h)?.[1] ?? 'none');
    const r = new TutorialRunner(slow, BB_DEFAULT_SPEC);
    r.stage(dummy, 0);
    const quiet = nudge(draw(r.view(kb, dummy, 0)));
    tickN(r, Math.round(1 / SIM_DT));
    const reb = cloneBindings(DEFAULT_BINDINGS);
    reb.keys.start = ['g'];
    reb.keys.restart = [];
    const said = [kb, { ...kb, bindings: reb }, pad, touch].map((c) => nudge(draw(r.view(c, dummy, 0))));
    check(
      'nudge: silent at first, then names Restart and the Start hold by the player’s own controls, and the menu’s words on touch',
      quiet === '' &&
        said[0] === `Stuck? Press ${control(kb, 'restart', 'restart').key} to put the field back. Hold ${control(kb, 'start', 'start').key} to skip.` &&
        said[1] === 'Stuck? Reset step puts the field back. Hold G to skip.' &&
        said[2] === `Stuck? Press ${control(pad, 'restart', 'restart').key} to put the field back. Hold ${control(pad, 'start', 'start').key} to skip.` &&
        said[3] === 'Stuck? Reset step puts the field back. Skip moves on.',
      said.join(' | '),
    );
    r.start(true, true);
    tickN(r, Math.round(0.3 / SIM_DT));
    check('nudge: while the Start control is held it says what staying on it does', nudge(draw(r.view(kb, dummy, 0))) === 'Keep holding ENTER to skip this step.', nudge(draw(r.view(kb, dummy, 0))));
    r.advance(true);
    tickN(r, HOLD);
    const buttons = (h: string): string[] => [...h.matchAll(/<button[^>]*>(.*?)<\/button>/g)].map((m) => text(m[1]));
    const fin = draw(r.view(kb, dummy, 0));
    const finPad = draw(r.view(pad, dummy, 0));
    const finTouch = draw(r.view(touch, dummy, 0));
    check(
      'finish card: both buttons carry their control on a keyboard and a pad, and none on touch',
      buttons(fin).join() === 'Keep drivingESC,Play a practice matchENTER' && buttons(finPad)[1] === `Play a practice match${control(pad, 'start', 'start').key}` && buttons(finPad)[0].length > 'Keep driving'.length && buttons(finTouch).join() === 'Keep driving,Play a practice match',
      [buttons(fin), buttons(finPad), buttons(finTouch)].map((b) => b.join()).join(' | '),
    );
    check(
      'finish card: the extras are a second list with keycaps, and a game with none has no heading for them',
      fin.includes('More controls') && /<li><kbd class="ds-key fixed">/.test(fin) && finTouch.includes('INTAKE') && !draw({ ...r.view(kb, dummy, 0), extras: [] }).includes('More controls') && buttons(draw(r.view(kb, dummy, 0), false)).length === 1,
    );
    // the finished title must land in the live region the step card already had, at the same place in the tree
    const order = (h: string): string => [...h.matchAll(/<div class="(ds-tut-[a-z]+)[^"]*"/g)].map((m) => m[1]).slice(0, 2).join();
    check('finish card: its title is the same live region the steps used (second child, role status), and every card owns its buttons’ keys', order(fin) === 'ds-tut-head,ds-tut-row' && order(draw(new TutorialRunner(slow, BB_DEFAULT_SPEC).view(kb, dummy, 0))) === 'ds-tut-head,ds-tut-row' && /ds-tut-row" role="status"/.test(fin) && /class="ds-tut done" data-own-keys/.test(fin));
    // the buttons never scroll: the lists are the only part that shrinks
    const css = codeOf(readFileSync(join(root, 'src/ui/tutorial.css'), 'utf8'));
    check('finish card: only its lists scroll, under a height that stops above the screen’s edge (css)', /\.ds-tut-lists \{[^}]*min-height: 0;[^}]*overflow-y: auto;/.test(css) && /\.ds-tut-foot \{[^}]*flex: 0 0 auto;/.test(css) && /\.ds-tut\.done \{[^}]*max-height: calc\(100%/.test(css));
    // 568x320 with a pad: two capped buttons wrapped to two rows, which the lists paid for
    const phone = codeOf(readFileSync(join(root, 'src/ui/phone.css'), 'utf8'));
    check('finish card: on a phone the two buttons are one row, and the shortest one gives its gaps to the lists (css)', /\.ph-match \.ds-tut-foot \{\s*flex-wrap: nowrap;/.test(phone) && /@media \(max-height: 340px\) \{\s*\.ph-match \.ds-tut\.done \{\s*gap: var\(--ds-s-1\);/.test(phone));
    // the turn cue rings the TURN stick alone, by the attribute the touch pad really writes
    const sticks = codeOf(readFileSync(join(root, 'src/ui/MobileControls.tsx'), 'utf8'));
    check('cue: "turn" pulses only the TURN stick (css and the touch pad’s own attribute)', (css.match(/\[data-cue='turn'\]\) \.mobile-joystick-base\[data-stick='turn'\]::after/g) ?? []).length === 2 && !/\[data-cue='turn'\]\) \.mobile-joystick-base::after/.test(css) && /type Which = 'drive' \| 'turn';/.test(sticks) && /data-stick=\{which\}/.test(sticks) && BIOBUZZ_TUTORIAL.steps.find((s) => s.id === 'turn')?.touchCue === 'turn');
    const pad2 = codeOf(readFileSync(join(root, 'src/ui/styles.css'), 'utf8'));
    check('pad: during a step the utilities no step names are ghosted like an idle button, and PARK, which the park steps name, is not (css)', /\.mobile-btn\.idle,\s*\.game-root:has\(> \.ds-tut\[data-hud-band\]\) \.mobile-btn:is\(\.flip, \.drivemode, \.flypreset\):not\(\.pressed\) \{/.test(pad2));
    check('cue: the pulse is on a layer of its own, so the button keeps its shadow (css)', (css.match(/\[data-cue='[a-z]+'\]\) \.mobile-[a-z.-]+/g) ?? []).length === 10 &&!/\[data-cue='[a-z]+'\]\) \.mobile-[a-z.-]+(?!::after)[ ,{]/.test(css));
  }
  {
    // ── THE CARD AND THE PAD ON SMALL SCREENS (css, and the pad's real geometry) ──
    const at = (f: string): string => codeOf(readFileSync(join(root, 'src/ui', f), 'utf8'));
    const tut = at('tutorial.css');
    const phone = at('phone.css');
    const pad3 = at('styles.css');
    const rule = (css: string, sel: string): string =>
      [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => m[1].split(/,(?![^(]*\))/).some((x) => x.trim() === sel)).map((m) => m[2]).join(' ');
    check('small: the step counter is one line, and the pips are what shrinks', /white-space: nowrap;/.test(rule(tut, '.ds-tut-step')) && /min-width: 0;/.test(rule(tut, '.ds-tut-pips')) && /flex: 0 1 auto;/.test(rule(tut, '.ds-tut-pips > span')));
    check('small: a keycap in the finished card’s lists is as tall as its line, so none touches the next or is cut off', /display: inline-block;/.test(rule(tut, '.ds-tut-lists .ds-key.fixed')));
    const card = at('TutorialCard.tsx');
    check(
      'small: what is under the card on a phone is placed from its real bottom edge, which the card writes and clears',
      /setProperty\('--tut-bottom', `\$\{el\.offsetTop \+ el\.offsetHeight\}px`\)/.test(card) && /removeProperty\('--tut-bottom'\)/.test(card) && (card.match(/ref=\{box\}/g) ?? []).length === 2 && /top: calc\(var\(--tut-bottom, 112px\)/.test(rule(at('shell.css'), 'body:has(.ph-match > .ds-tut) .ds-queuechip')),
    );
    check('tablet: free drive’s bar is a 44px tab, not the score bar’s 85', /height: 44px;/.test(rule(phone, '.tb-match .hud .scorebar:not(:has(.score-panel))')));
    check(
      'pad: FLIP is hidden, not moved, on a phone’s park step only, and that step is called park',
      /^\s*visibility: hidden;\s*$/.test(rule(pad3, ".game-root.ph-match:has(> .ds-tut[data-step='park']) .mobile-btn.flip")) && /data-step=\{view\.id\}/.test(card) && BIOBUZZ_TUTORIAL.steps.some((x) => x.id === 'park'),
    );
    // HUMAN at 11px crossed its ring on the two small phones and fits at 844x390
    const human = [{ w: 844, h: 390 }, { w: 667, h: 375 }, { w: 568, h: 320 }].map((vp) => {
      const set = visibleTouchButtons('biobuzz', { spec: BB_DEFAULT_SPEC, autoIntake: true, autoFire: false, fieldCentric: false, aimAssist: true });
      const b = packTouchControls(set, DEFAULT_MOBILE_LAYOUT, vp).buttons.find((x) => x.button.label === 'HUMAN');
      return b ? tightLabel('HUMAN', b.size) : null;
    });
    check('pad: HUMAN takes the smaller label on the two small phones and the full one at 844x390', human.join() === 'false,true,true' && /font-size: 0\.82em;/.test(rule(pad3, '.mobile-btn.tight .mb-lbl')), human.join());
    // ...and the ordinary sizes between them, where the first measure let the text cross the ring
    const tightAt = (label: string, w: number, h: number): boolean | null => {
      const spec = coerceSpec({ ...BB_DEFAULT_SPEC, drivetrain: 'butterfly' } as RobotSpec, BB_DEFAULT_SPEC, 'biobuzz');
      const b = packTouchControls(visibleTouchButtons('biobuzz', { spec, autoIntake: true, autoFire: false, fieldCentric: false, aimAssist: true }), DEFAULT_MOBILE_LAYOUT, { w, h }).buttons.find((x) => x.button.label === label);
      return b ? tightLabel(label, b.size) : null;
    };
    check(
      'pad: HUMAN takes it on a 740x360 phone and WHEELS at 844x390, where both crossed the ring; PARK keeps the full size at both',
      tightAt('HUMAN', 740, 360) === true && tightAt('WHEELS', 844, 390) === true && tightAt('PARK', 740, 360) === false && tightAt('PARK', 844, 390) === false,
      [tightAt('HUMAN', 740, 360), tightAt('WHEELS', 844, 390), tightAt('PARK', 740, 360), tightAt('PARK', 844, 390)].join(),
    );
    // the light letterbox under a phone's pad: DRIVE, TURN and an idle SHOOT were grey on grey
    check('pad: a stick’s label and an idle button’s stand on their own dark plate (npm run contrast measures it)', [rule(pad3, '.mobile-joystick-label'), rule(pad3, '.mobile-btn.idle .mb-lbl')].every((b) => /background: var\(--pad-plate\);/.test(b)) && /--pad-fill:/.test(rule(pad3, ":root[data-theme='light'] .mobile-overlay")));
  }
  {
    // ── WHAT SIX NEW PLAYERS MET ON SCREEN: slow mode unseen, the card over DECODE's goal, no offer on a phone ──
    const at = (f: string): string => codeOf(readFileSync(join(root, 'src/ui', f), 'utf8'));
    const rule = (css: string, sel: string): string =>
      [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => m[1].trim() === sel).map((m) => m[2]).join(' ');
    const view = at('GameView.tsx');
    const tut = at('tutorial.css');
    const phone = at('phone.css');

    // PARK, drawn by the real pad: parked and not
    const parkButton = (game: string, parked: boolean): string => {
      const g = globalThis as unknown as Record<string, unknown>;
      const had = [g.window, g.document, g.getComputedStyle];
      g.window = { innerWidth: 844, innerHeight: 390 };
      g.document = { documentElement: {} };
      g.getComputedStyle = () => ({ getPropertyValue: () => '' });
      try {
        const hud = {
          game, parked, phase: 'freeplay', mode: 'free', alliance: 'blue', hopper: [], hopperCap: 3, inLaunchZone: true, robotsEnabled: true,
          autoIntake: true, autoFire: false, fieldCentric: false, aimAssist: true,
        };
        const spec = game === 'biobuzz' ? BB_DEFAULT_SPEC : DEFAULT_SPEC;
        const html = renderToStaticMarkup(createElement(MobileControls, { inputManager: {}, hud, spec, layout: DEFAULT_MOBILE_LAYOUT } as unknown as Parameters<typeof MobileControls>[0]));
        return `${/<button[^>]*mobile-btn park[^>]*>/.exec(html)?.[0]} ${(html.match(/aria-pressed/g) ?? []).length}`;
      } finally {
        for (const [i, k] of ['window', 'document', 'getComputedStyle'].entries()) {
          if (had[i] === undefined) delete g[k];
          else g[k] = had[i];
        }
      }
    };
    for (const game of ['decode', 'chain', 'biobuzz']) {
      const on = parkButton(game, true);
      const off = parkButton(game, false);
      check(`park (${game}): the touch button says park mode is on, and is the only one that is a switch`, /park on["' ]/.test(on) && /aria-pressed="true".* 1$/.test(on) && !/park on/.test(off) && /aria-pressed="false".* 1$/.test(off), `${on} | ${off}`);
    }
    check('park: ...with a filled button (css; npm run contrast measures its label)', /background: var\(--ds-on-field-accent\);/.test(rule(at('styles.css'), '.mobile-btn.park.on')));
    check(
      'park: a keyboard or a pad gets a SLOW chip, by itself if nothing else is on the card, and not beside the touch button',
      /const slow = hud\.parked && !touchPad && !hud\.spectator;/.test(view) && /\{\(slow \|\| hud\.frontFlipped/.test(view) && /\{slow && \([\s\S]{0,260}sub-hud-lbl keep[\s\S]{0,60}SLOW/.test(view) && /touchPad=\{touchPad\}/.test(view),
    );

    // THE CARD AT THE FOOT: which step, and when
    const v = (p: Partial<TutorialView>): TutorialView => ({ id: 'score', index: 1, count: 4, title: 'Score', hint: ['Shoot.'], coach: null, why: 'It scores.', completed: false, finished: false, progress: null, recap: [], extras: [], ...p }) as TutorialView;
    check('foot: DECODE has the score step it is written for', DECODE_TUTORIAL.steps.some((x) => x.id === 'score'));
    check(
      'foot: DECODE’s score step only, held through its Done card, and back at the top when the robot is sent for more artifacts',
      cardAtFoot('decode', v({}), 3, false) && cardAtFoot('decode', v({ coach: ['This speed misses.'] }), 2, true) && cardAtFoot('decode', v({}), 0, true) && cardAtFoot('decode', v({ completed: true }), 0, true) &&
        !cardAtFoot('decode', v({ coach: ['Out of artifacts.'] }), 0, true) && !cardAtFoot('decode', v({ id: 'intake' }), 1, true) && !cardAtFoot('biobuzz', v({}), 3, true) && !cardAtFoot('decode', v({ finished: true }), 3, true),
    );
    const noop = (): void => {};
    const drawn = (foot: Parameters<typeof TutorialCard>[0]['foot']): string => /<div[^>]*>/.exec(renderToStaticMarkup(createElement(TutorialCard, { view: v({}), foot, onNext: noop, onSkip: noop, onReplay: noop, onExit: noop })))?.[0] ?? '';
    check('foot: the card takes its place from the span it is given, and none without one', /class="ds-tut foot"[^>]*style="left:242px;width:360px"/.test(drawn({ left: 242, width: 360 })) && /class="ds-tut foot"/.test(drawn('middle')) && !/style=|foot/.test(drawn(null)), drawn({ left: 242, width: 360 }));

    // A PHONE'S BAR AT THE FOOT, from its own rules: the body's 44px and two of border, 2px off the screen's
    // edge, with the counter gone and the title clipped. Without those rules it is the card (100px and more)
    const footRule = rule(phone, '.ph-match .ds-tut.foot');
    const footBody = rule(phone, '.ph-match .ds-tut.foot > .ds-tut-body');
    const footTitle = rule(phone, '.ph-match .ds-tut.foot > .ds-tut-row');
    const caption =
      /padding-block: 0;/.test(footRule) && /gap: 0;/.test(footRule) && /min-height: 0;/.test(rule(phone, '.ph-match .ds-tut.foot > .ds-tut-head')) &&
      /display: none;/.test(rule(phone, '.ph-match .ds-tut.foot :is(.ds-tut-step, .ds-tut-pips)')) && /position: absolute;[^}]*clip-path: inset\(50%\);/.test(footTitle);
    const barH = caption ? Number(/min-height: (\d+)px;/.exec(footBody)?.[1] ?? NaN) + 2 : null;
    const barGap = caption && /bottom: var\(--ds-s-0\);/.test(footRule) ? 2 : 12;
    check('foot: on a phone it is a caption of 46px, 2px off the edge, which is what the camera is told it takes (css)', barH === 46 && barH + barGap === PHONE_FOOT_BAR, `${barH} + ${barGap} against ${PHONE_FOOT_BAR}`);
    check(
      'foot: the caption keeps the title for a screen reader (clipped, never display: none), and its counter is the line given up (css)',
      caption && !/display/.test(footTitle) && /role="status"/.test(renderToStaticMarkup(createElement(TutorialCard, { view: v({}), foot: { left: 0, width: 279 }, onNext: noop, onSkip: noop, onReplay: noop, onExit: noop }))),
    );
    check(
      'foot: the caption’s result is the tick, three 12px lines at 1.2 in Next’s 44, and Next where the ⋯ button was (css)',
      /display: none;/.test(rule(phone, '.ph-match .ds-tut.foot.ok .ds-tut-more')) && /padding-right: 0;/.test(rule(phone, '.ph-match .ds-tut.foot.ok > .ds-tut-body')) && /padding-right: var\(--ds-s-6\);/.test(footBody) &&
        /font-size: var\(--ds-t-sm\);/.test(rule(phone, '.ph-match .ds-tut.foot.ok .ds-tut-hint')) && /line-height: var\(--ds-lh-heading\);/.test(rule(phone, '.ph-match .ds-tut.foot .ds-tut-hint')) && 3 * 12 * 1.2 <= 44 &&
        /content: '✓ ';/.test(rule(phone, '.ph-match .ds-tut.foot.ok .ds-tut-hint::before')),
    );
    // A NARROW BAR: 568 wide with INTAKE and FLIP in the row leaves 223px, and the hint's third line at 13px was 47px in the bar's 44
    {
      const narrow = packTouchControls(visibleTouchButtons('decode', { spec: DEFAULT_SPEC, autoIntake: false, autoFire: false, fieldCentric: false, aimAssist: true }), DEFAULT_MOBILE_LAYOUT, { w: 568, h: 320 });
      const wide = packTouchControls(visibleTouchButtons('decode', { spec: DEFAULT_SPEC, autoIntake: true, autoFire: false, fieldCentric: true, aimAssist: true }), DEFAULT_MOBILE_LAYOUT, { w: 568, h: 320 });
      const a = footSpan([narrow.drive, narrow.turn, ...narrow.buttons], { w: 568, h: 320 });
      const b = footSpan([wide.drive, wide.turn, ...wide.buttons], { w: 568, h: 320 });
      check(
        'foot: a bar too narrow for two lines of its hint takes it a size down (three 12px lines in the 44), and a new player’s 279px does not',
        !!a && !!b && a.width < 230 && b.width > 270 && /class="ds-tut foot tight"/.test(drawn(a)) && /class="ds-tut foot"/.test(drawn(b)) && !/tight/.test(drawn('middle')) &&
          /font-size: var\(--ds-t-sm\);/.test(rule(phone, '.ph-match .ds-tut.foot.tight :is(.ds-tut-hint, .ds-key.fixed)')) && 3 * 12 * 1.2 <= 44 && 3 * 13 * 1.2 > 44,
        `${a?.width.toFixed(0)} and ${b?.width.toFixed(0)}: ${drawn(a ?? null)}`,
      );
    }
    check('foot: where a phone draws a home indicator over the bar, its two 13px lines stand above it in the same 44 (css)', /padding-bottom: min\(var\(--ds-s-3\), env\(safe-area-inset-bottom\)\);/.test(rule(phone, '.ph-match .ds-tut.foot .ds-tut-hint')) && 2 * 13 * 1.2 + 12 <= 44);
    check('foot: the lesson says how much floor along the driver’s wall holds no robot, and a match’s camera is told nothing', DECODE_TUTORIAL.footClearIn === CLASSIFIER_W && BIOBUZZ_TUTORIAL.footClearIn === undefined && /camera\.configure\(this\.canvas, this\.viewAlliance\(\), this\.mod\.bounds, this\.footClearIn\);/.test(codeOf(readFileSync(join(root, 'src/game.ts'), 'utf8'))) && /this\.footClearIn = opts\.tutorial\.footClearIn;/.test(codeOf(readFileSync(join(root, 'src/game.ts'), 'utf8'))));

    // EVERY PLACE THE ROBOT CAN STAND WITH PART OF ITSELF IN A LAUNCH ZONE (the shooter's own test), 2 in apart
    // and at twelve headings: inside the field, off both goals and both classifier channels
    const standing: { x: number; y: number }[][] = [];
    {
      const probe = decodeWorld('blue', DEFAULT_SPEC).robots[0]!;
      const solids = [goalTriangle('blue'), goalTriangle('red'), rectCorners(classifierRect('blue')), rectCorners(classifierRect('red'))];
      for (let x = -72; x <= 72; x += 2) {
        for (let y = -72; y <= 72; y += 2) {
          for (let d = 0; d < 360; d += 30) {
            const heading = (d * Math.PI) / 180;
            const body = footprintCorners(DEFAULT_SPEC, { x, y }, heading);
            if (!body.every((c) => Math.abs(c.x) <= 72 && Math.abs(c.y) <= 72) || solids.some((q) => convexOverlap(body, q))) continue;
            if (robotInLaunchZone({ ...probe, pos: { x, y }, heading })) standing.push(body);
          }
        }
      }
    }
    check('foot: the places tried are in both launch zones, and reach the classifier along either driver’s wall', standing.length > 15000 && launchTriangles().length === 2 && standing.some((b) => b.some((c) => c.x > 65)) && standing.some((b) => b.some((c) => c.x < -65)) && standing.some((b) => b.every((c) => c.y < -40)), `${standing.length}`);
    /** how many of those places have some of the robot under this box, and the deepest it goes, in px */
    const hidden = (cam: Camera, box: MarkerBox): { n: number; deep: number } => {
      const bar = rectCorners({ x0: box.x + 0.5, x1: box.x + box.w - 0.5, y0: box.y + 0.5, y1: box.y + box.h });
      let n = 0;
      let deep = 0;
      for (const body of standing) {
        const scr = body.map((c) => cam.worldToScreen(c));
        const low = Math.max(...scr.map((c) => c.y));
        if (low <= box.y + 0.5 || !convexOverlap(scr, bar)) continue;
        n++;
        deep = Math.max(deep, low - box.y);
      }
      return { n, deep };
    };

    // ...clear of the goal, the ramp, the robot where the step stages it, and every thumb control
    for (const [w, h, coarse, tall] of [[844, 390, true, 100], [667, 375, true, 120], [568, 320, true, 122], [640, 360, true, 122], [740, 360, true, 120], [932, 430, true, 100], [1180, 820, true, 112], [1024, 768, true, 112], [1440, 900, false, 146], [1280, 720, false, 146]] as const) {
      const phoneBar = coarse && h < 600;
      for (const alliance of ['blue', 'red'] as const) {
        const { cam } = flatMarkerView(w, h, alliance, coarse, null, undefined, DECODE_TUTORIAL.footClearIn);
        const pad = packTouchControls(visibleTouchButtons('decode', { spec: DEFAULT_SPEC, autoIntake: false, autoFire: false, fieldCentric: false, aimAssist: true }), DEFAULT_MOBILE_LAYOUT, { w, h });
        const controls = [pad.drive, pad.turn, ...pad.buttons];
        const span = coarse ? footSpan(controls, { w, h }) : { left: (w - 480) / 2, width: 480 };
        const lift = phoneBar ? barGap : coarse ? 12 : 52;
        const high = phoneBar ? (barH ?? tall) : tall;
        const card: MarkerBox = { x: span?.left ?? 0, y: h - lift - high, w: span?.width ?? 0, h: high };
        if (phoneBar) {
          // THE PLAYER'S ROBOT IS NEVER UNDER IT, wherever in a launch zone it stands. As the card it was, in a fifth
          // of these places at 568x320; and a phone under about 380px tall needs the field stood higher as well
          const under = hidden(cam, card);
          // ...and none could between the places tried: the bar starts no higher than the classifier's inner edge
          const edge = Math.max(cam.worldToScreen({ x: 72 - CLASSIFIER_W, y: 0 }).y, cam.worldToScreen({ x: CLASSIFIER_W - 72, y: 0 }).y);
          check(`foot (${w}x${h}, ${alliance}): no robot standing in a launch zone has any part under the phone’s bar`, !!span && under.n === 0 && edge <= card.y + 0.05, `${under.n} of ${standing.length} places, ${under.deep.toFixed(1)}px deep; bar from ${card.y.toFixed(0)}, the classifier’s edge at ${edge.toFixed(1)}`);
          const top = Math.min(cam.worldToScreen({ x: -72, y: -72 }).y, cam.worldToScreen({ x: 72, y: 72 }).y);
          const plain = flatMarkerView(w, h, alliance, coarse, null).cam.cy - cam.cy;
          check(`foot (${w}x${h}, ${alliance}): ...and the field is stood no higher for it than the bar needs, and never off the top of the screen`, top >= 3.9 && plain >= 0 && plain < 8 && (h >= 390 ? plain === 0 : plain > 0), `field from ${top.toFixed(1)}, ${plain.toFixed(1)}px higher`);
          // ...NOR IN THE VIEW THAT FOLLOWS THE ROBOT (a phone's "Follow robot"), which stops near the field's edge:
          // 12px short as in a match, 14px of a robot pressed on the classifier were under the bar at 568x320.
          // The robot's centre `back` inches off the classifier, and the lowest any part of an 18 in robot can
          // then be: 13 in nearer the driver's wall, or the classifier's inner edge
          const side = alliance === 'blue' ? 1 : -1;
          const near = flatMarkerView(w, h, alliance, coarse, null, undefined, DECODE_TUTORIAL.footClearIn).cam;
          let lowest = 0;
          for (let y = -72; y <= 72; y += 6) {
            for (let back = 0; back <= 132; back += 1) {
              near.follow({ x: side * (72 - CLASSIFIER_W - back), y });
              lowest = Math.max(lowest, near.worldToScreen({ x: side * (72 - CLASSIFIER_W - back + Math.min(back, 13)), y }).y);
            }
          }
          const match = flatMarkerView(w, h, alliance, coarse, null).cam;
          match.follow({ x: side * 60, y: 50 });
          const matchWall = match.worldToScreen({ x: side * 72, y: 0 }).y;
          check(`foot (${w}x${h}, ${alliance}): ...nor in the view that follows the robot, and a match’s follow view stops where it did`, lowest <= card.y + 0.05 && Math.abs(matchWall - (h - 12)) < 0.05, `a robot off the classifier as low as ${lowest.toFixed(1)}, bar from ${card.y.toFixed(0)}; a match’s wall at ${matchWall.toFixed(1)}`);
        }
        const world = decodeWorld(alliance, DEFAULT_SPEC);
        DECODE_TUTORIAL.steps.find((x) => x.id === 'score')!.stage?.(world, 0);
        const r = world.robots[0];
        const p = cam.worldToScreen(r.pos);
        const reach = 9 * Math.SQRT2 * cam.scale;
        const goal = goalCenter(alliance);
        const goalFoot = cam.worldToScreen(goal).y + 14 * cam.scale;
        const hit = coarse ? controls.filter((c) => boxGap({ x: c.x - c.size / 2, y: c.y - c.size / 2, w: c.size, h: c.size }, card) < 7.9).length : 0;
        check(`foot (${w}x${h}, ${alliance}): the card is under the goal and the staged robot and touches no thumb control`, !!span && span.width >= 195 && goalFoot < card.y && p.y + reach <= card.y + 1 && hit === 0, `card ${card.x.toFixed(0)},${card.y.toFixed(0)} ${card.w.toFixed(0)}x${high}; robot to ${(p.y + reach).toFixed(0)}, goal to ${goalFoot.toFixed(0)}, ${hit} hit`);
      }
    }
    const huge = packTouchControls(visibleTouchButtons('decode', { spec: DEFAULT_SPEC, autoIntake: false, autoFire: false, fieldCentric: false, aimAssist: true }), { ...DEFAULT_MOBILE_LAYOUT, scale: 1.3 }, { w: 568, h: 320 });
    check('foot: a pad too big to leave room for a card keeps it at the top', footSpan([huge.drive, huge.turn, ...huge.buttons], { w: 568, h: 320 }) === null);
    check(
      'foot: the queue chip keeps its own place (css), and its menu opens upward',
      /top: calc\(max\(10px/.test(rule(at('shell.css'), 'body:has(.game-root > .ds-tut.foot) .ds-queuechip')) &&
        /top: auto;\s*bottom:/.test(rule(tut, '.ds-tut.foot')) && /top: auto;[^}]*bottom: var\(--ds-s-3\);/.test(rule(phone, ':is(.ph-match, .tb-match) .ds-tut.foot')) && /\.ds-tut\.foot \.ds-tut-quiet\.open \{\s*top: auto;\s*bottom: 100%;/.test(tut),
    );
    check('finish card: its ground is solid, dark over the 3D view (css)', /background: var\(--ds-panel\);/.test(rule(tut, '.ds-tut.done')) && /background: var\(--ds-stage-bg\);/.test(rule(tut, '.game-root.view-3d .ds-tut.done')));

    // A PHONE'S PLAY
    const modes = at('ModeSelect.tsx');
    const foot = /<div className="ph-play-foot">[\s\S]*?<div className="ph-play-row">/.exec(modes)?.[0] ?? '';
    check(
      'offer: a phone’s Play has the tutorial’s offer with a way to say no, until it is answered and never beside Rejoin or in Ranked',
      /\{!activeGame && !ranked && onTutorial && !seen && \(/.test(foot) && /onClick=\{onTutorial\}/.test(foot) && /onClick=\{notNow\}/.test(foot) && /const notNow = \(\): void => \{\s*markTutorialSeen\(settings\.game\);\s*setSeen\(true\);/.test(modes),
    );
    check('offer: two 44px buttons that wrap in what the modes card leaves, and a 2D robot card moves up for them (css)', /flex-wrap: wrap;[^}]*max-width: 100%;/.test(rule(phone, '.ph-tut-offer')) && /padding-bottom: 124px;/.test(rule(phone, '.ph-play:has(.ph-tut-offer) .ph-play-view')));
  }
  {
    // ── THE CONTROLLER AND THE SCREEN, by source (they need a canvas) ──
    const game = codeOf(readFileSync(join(root, 'src/game.ts'), 'utf8'));
    const solo = /private stepSolo\([\s\S]*?const local = localizeCommand/.exec(game)?.[0] ?? '';
    check(
      'start: a tutorial never reaches startMatch, and the finished card’s press waits for finishSeen',
      /if \(!lesson\) \{\s*if \(this\.input\.startPressed\) this\.startMatch\(\);\s*\}/.test(solo) && /lesson\.start\(this\.input\.startPressed, this\.input\.startHeld\)/.test(solo) && /startPressed && lesson\.finishSeen\) this\.onTutorialPractice\?\.\(\)/.test(solo) && (solo.match(/startMatch/g) ?? []).length === 1,
    );
    const view = codeOf(readFileSync(join(root, 'src/ui/GameView.tsx'), 'utf8'));
    check('start: GameView hands the controller the same callback the card’s button runs, and the pad’s menu button on the finished card keeps driving', /controller\.onTutorialPractice = practiceMatchRef\.current \?/.test(view) && /onPractice=\{onPracticeMatch\}/.test(view) && /getTutorial\(\)\?\.finished\) c\.tutorialExit\(\);/.test(view));
    // ── AUTO GRAPHICS LINES, read off the file that writes them ──
    const auto = readFileSync(join(root, 'src/games/biobuzz/graphics/auto.ts'), 'utf8');
    const scene = readFileSync(join(root, 'src/games/biobuzz/scene/renderScene.ts'), 'utf8') + readFileSync(join(root, 'src/games/biobuzz/scene/renderEnvironment.ts'), 'utf8');
    const tuning = [...auto.matchAll(/`(Graphics: [^\n]*)`/g)].map((x) => x[1]);
    const kept = [...auto.matchAll(/`(Graphics lowered[^\n]*)`/g), ...scene.matchAll(/onQualityEvent\?\.\([`'](.*?)[`']\)/g), ...scene.matchAll(/onEvent\?\.\([`'](.*?)[`']\)/g)].map((x) => x[1]);
    check('events: every line Auto writes about itself is an automatic graphics line, and no fallback or lowered notice is', tuning.length >= 8 && tuning.every(isAutoGraphicsLine) && kept.length >= 6 && !kept.some(isAutoGraphicsLine), `${tuning.length} hidden, ${kept.length} kept`);
    const bare = new TutorialRunner(synth([{ id: 'a' }]).spec, BB_DEFAULT_SPEC);
    check('events: the runner hushes them for any game’s lesson, and lets the rest through', tuning.every((l) => bare.hushes(l)) && !kept.some((l) => bare.hushes(l)) && !bare.hushes('TUTORIAL COMPLETE'));
  }
  {
    // ── A BUTTON REACHED WITH TAB OWNS ITS ENTER AND SPACE (`data-own-keys`) ──
    const on = new Map<string, (e: unknown) => void>();
    const g = globalThis as unknown as { window?: unknown };
    const had = g.window;
    g.window = { addEventListener: (t: string, f: (e: unknown) => void) => void on.set(t, f), removeEventListener: () => {} };
    try {
      const im = new InputManager(cloneBindings(DEFAULT_BINDINGS));
      im.keyboard.attach();
      const el = (own: boolean) => ({ tagName: 'BUTTON', closest: (q: string) => (own && q === '[data-own-keys] button' ? {} : null) });
      const body = { tagName: 'BODY', closest: () => null };
      const send = (type: 'keydown' | 'keyup', key: string, target: unknown, repeat = false): boolean => {
        let stopped = false;
        on.get(type)!({ type, key, code: key === ' ' ? 'Space' : key, target, repeat, metaKey: false, preventDefault: () => (stopped = true) });
        return stopped;
      };
      const stopped = [send('keydown', 'Enter', el(true)), send('keydown', ' ', el(true))];
      const c1 = im.poll(undefined, 1);
      const quiet = !im.startPressed && !im.startHeld && !c1.fire;
      // the click let the focus go: the auto-repeat of the same press lands on the page
      send('keydown', 'Enter', body, true);
      send('keydown', ' ', body, true);
      const c2 = im.poll(undefined, 2);
      const still = !im.startPressed && !im.startHeld && !c2.fire;
      send('keyup', 'Enter', body);
      send('keyup', ' ', body);
      send('keydown', 'Enter', body);
      send('keydown', ' ', body);
      const c3 = im.poll(undefined, 3);
      check('keys: Enter and Space on a focused card button are left to the button, and their auto-repeat after it lets go drives nothing', stopped.every((x) => !x) && quiet && still);
      check('keys: ...and the next real press is the player’s own, level and edge', im.startPressed && im.startHeld && c3.fire);
      im.poll(undefined, 4);
      check('keys: the Start level stays while the edge is spent', im.startHeld && !im.startPressed);
      send('keyup', 'Enter', body);
      send('keydown', 'Enter', el(false));
      im.poll(undefined, 5);
      check('keys: a button that did not ask for its keys (a HUD button clicked with the mouse) still leaves Enter to the game', im.startPressed);
      send('keydown', 'w', el(true));
      check('keys: ...and a focused card button takes no other key from the driver', im.poll(undefined, 6).driveY === 1);
      // Exit keeps the focus for its second press, and a browser clicks again on every auto-repeat
      check('keys: holding Enter on a card button is one click, not a second one that ends the lesson', !send('keydown', 'Enter', el(true)) && send('keydown', 'Enter', el(true), true));
      // back to driving: the next Space is the launcher's, not Exit's
      let blurs = 0;
      const exit = { tagName: 'BUTTON', closest: () => exit, blur: () => void blurs++ };
      send('keydown', 'Shift', exit);
      send('keydown', 'Tab', exit);
      send('keydown', 'w', exit, true);
      const kept = blurs === 0;
      send('keydown', 'w', exit);
      check('keys: a driving key pressed on a focused card button takes the focus off it; Tab, Shift and an auto-repeat do not', kept && blurs === 1, `${blurs}`);
    } finally {
      if (had === undefined) delete g.window;
      else g.window = had;
    }
  }
  {
    // ── A START HELD FROM THE SCREEN BEFORE IS NOT A PRESS ON THIS ONE ──
    // START on the finished card mounts a new game screen, whose own input read the same press as an
    // edge and started the practice match behind its pre-match card.
    const nav = globalThis.navigator as unknown as { getGamepads?: () => unknown[] };
    const had = Object.getOwnPropertyDescriptor(nav, 'getGamepads');
    const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }));
    const p = { index: 0, id: 'P', connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons };
    const down = (d: boolean): void => void (buttons[9] = { pressed: d, value: d ? 1 : 0 });
    let pads: unknown[] = [p];
    Object.defineProperty(nav, 'getGamepads', { value: () => pads, configurable: true, writable: true });
    resetPadPicker();
    try {
      down(true);
      const im = new InputManager(cloneBindings(DEFAULT_BINDINGS));
      im.poll(undefined, 0);
      const carried = im.startPressed;
      down(false);
      im.poll(undefined, 20);
      down(true);
      im.poll(undefined, 40);
      check('pad: START already down on the first read is no press; pressed again it is', !carried && im.startPressed && im.startHeld);
      // a combo with START in it makes the resolver report START late: after the wait, or on the release
      const combo = cloneBindings(DEFAULT_BINDINGS);
      combo.pad.combos.flipFront = [[9, 0]];
      const real = performance.now;
      let clock = 1000;
      performance.now = () => clock;
      try {
        for (const early of [false, true]) {
          resetPadPicker();
          down(true);
          const cm = new InputManager(combo);
          let presses = 0;
          for (let i = 0; i < 40; i++) {
            clock += 16;
            if (early && i === 2) down(false);
            cm.poll(undefined, clock);
            if (cm.startPressed) presses++;
          }
          down(false);
          cm.poll(undefined, (clock += 16));
          down(true);
          let again = 0;
          for (let i = 0; i < 40; i++) {
            cm.poll(undefined, (clock += 16));
            if (cm.startPressed) again++;
          }
          check(`pad: ...nor with a combo that includes START, ${early ? 'let go inside the combo wait' : 'kept down past it'}; the next press counts once`, presses === 0 && again === 1, `${presses}/${again}`);
        }
      } finally {
        performance.now = real;
      }
      // a browser reveals a pad on its first button press: that press still counts
      pads = [];
      resetPadPicker();
      const late = new InputManager(cloneBindings(DEFAULT_BINDINGS));
      late.poll(undefined, 0);
      pads = [p];
      late.poll(undefined, 20);
      check('pad: the press that reveals a pad to the page is still a press', late.startPressed);
    } finally {
      if (had) Object.defineProperty(nav, 'getGamepads', had);
      else delete nav.getGamepads;
      resetPadPicker();
    }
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
    check('mask: GameController.rebuildForTutorial calls input.suppressHeld() (and resetModes)', /^\s*this\.input\.suppressHeld\(\);$/m.test(codeOf(body)) && /^\s*this\.input\.resetModes\(\);$/m.test(codeOf(body)));
    // EXIT GIVES THE PLAYER'S OWN AUTO-FIRE BACK, on the robot being driven and in the settings a
    // later RESET builds from. The lesson turns it off, and "Keep driving" left it off all session.
    const exit = codeOf(/\n  tutorialExit\(\): void \{([\s\S]*?)\n  \}/.exec(game)?.[1] ?? '');
    check(
      'exit: leaving the tutorial restores the player’s own assists (stored by the constructor, passed by GameView)',
      /this\.assistsAfterTutorial = opts\?\.assistsAfterTutorial \?\? null;/.test(codeOf(game)) &&
        /assists: own/.test(exit) &&
        // ...in the SETTINGS. The robot on the field waits for the player's own next shot (`AutoFireReturn`)
        !/r\.autoFire/.test(exit) &&
        /this\.autoFireReturn = own\.autoFire \? new AutoFireReturn\(\) : null;/.test(exit) &&
        /if \(this\.autoFireReturn\?\.press\(cmd\.fire, this\.input\.fireHeldOver\)\) \{\s*this\.autoFireReturn = null;\s*const r = this\.localRobot\(\);\s*if \(r\) r\.autoFire = true;/.test(codeOf(game)) &&
        /\n  restart\(\): void \{[\s\S]*?this\.adoptWorld\(this\.makeWorld\(\)\);\s*this\.autoFireReturn = null;/.test(codeOf(game)) &&
        /assistsAfterTutorial: runTutorial \? settings\.assists : undefined/.test(readFileSync(join(root, 'src/ui/GameView.tsx'), 'utf8')),
    );
    // ...and what "their own next shot" is
    const back = new AutoFireReturn();
    const seen = [true, true, false, false, true].map((f) => back.press(f));
    check('exit: Auto-fire comes back on a NEW press of fire, never on one still held from the lesson, nor unasked', seen.join() === 'false,false,false,false,true', seen.join());
    // THE FINISHED CARD'S BUTTON SHOWS A BLOCKED START. `guardStart`'s dialogs are drawn on the menu
    // screens only, so on the game screen a refused start has to leave for the menu (a source rule:
    // App needs a DOM).
    const appSrc = readFileSync(join(root, 'src/ui/App.tsx'), 'utf8');
    const practice = /onPracticeMatch=\{([\s\S]*?)\n        testDrive=/.exec(appSrc)?.[1] ?? '';
    check(
      'finish card: a practice match that guardStart refuses leaves for the menu, where the reason is drawn',
      /if \(!guardStart\(go\)\) exitGame\(\);/.test(practice) && /const guardStart = \(go: \(\) => void, placesRobot = false\): boolean =>/.test(appSrc),
    );
  }

  {
    // ── GETTING IN AND OUT (`src/ui/soloRun.ts`, and source rules where App needs a DOM) ──
    const mine = { ...defaultSettings(), mode: 'match' as const, practicePhysics: '3d' as const, startPose: { x: 10, y: 10, heading: 0 }, practiceSeats: { biobuzz: ['off'] } as never };
    const lesson = soloRunSettings(mine, { tutorial: true });
    const flat = soloRunSettings(mine, { tutorial: true, flat: true });
    check(
      'entry: a lesson whose 3D physics failed to load is still the lesson (free drive, no practice robots, Auto-fire off), only on 2D',
      flat.mode === 'free' && flat.practicePhysics === '2d' && flat.assists.autoFire === false && Object.keys(flat.practiceSeats ?? {}).length === 0 && JSON.stringify({ ...flat, practicePhysics: '3d' }) === JSON.stringify(lesson),
      JSON.stringify({ mode: flat.mode, physics: flat.practicePhysics }),
    );
    check('entry: ...the importer’s test drive keeps its robot the same way', soloRunSettings(mine, { drive: { mode: 'free', spec: DEFAULT_SPEC }, flat: true }).spec === DEFAULT_SPEC && soloRunSettings(mine, { drive: { mode: 'free' }, flat: true }).mode === 'free');
    check('entry: ...and an ordinary practice keeps the player’s own setup', JSON.stringify(soloRunSettings(mine, { flat: true })) === JSON.stringify({ ...mine, practicePhysics: '2d' }));
    check('entry: a lesson carries no saved start position, so RESET after "Keep driving" cannot use one that does not fit', lesson.startPose === null && mine.startPose !== null);

    // ...and GameView really plays on them: the functions above hold whatever the screen does with them
    {
      const wired = (src: string): boolean => {
        const boots = codeOf(src);
        return (
          /catch \(err\) \{\s*if \(cancelled\) return;\s*console\.warn\('BIOBUZZ 3D[^\n]*\s*flat = true;/.test(boots) &&
          /new GameController\(canvas, soloRunSettings\(settings, \{ tutorial: runTutorial, drive, flat \}\), session,/.test(boots) &&
          !/\.\.\.settings, practicePhysics/.test(boots)
        );
      };
      const gv = readFileSync(join(root, 'src/ui/GameView.tsx'), 'utf8');
      check(
        'entry: GameView plays on those settings, and a failed 3D load only marks the run flat (dropping either is caught)',
        wired(gv) && !wired(gv.replace('flat = true;', "effectiveSettings = { ...settings, practicePhysics: '2d' };")) && !wired(gv.replace('drive, flat })', 'drive })')),
      );
    }

    const free = { active: false, closed: false, poseOk: true, stale: false };
    check('entry: a start position that does not fit stops a match and not the tutorial', startBlock({ ...free, poseOk: false }) === 'pose' && startBlock({ ...free, poseOk: false, placesRobot: true }) === null);
    check(
      'entry: every other reason stops the tutorial too',
      startBlock({ ...free, active: true, placesRobot: true }) === 'active' && startBlock({ ...free, closed: true, placesRobot: true }) === 'closed' && startBlock({ ...free, stale: true, placesRobot: true }) === 'update',
    );
    const app = codeOf(readFileSync(join(root, 'src/ui/App.tsx'), 'utf8'));
    check('entry: App starts the tutorial as a run that places the robot, and answers whether it started', /const startTutorial = \(\): boolean =>\s*guardStart\(\(\) => \{\s*setTutorialRun\(true\);\s*navigate\('game'\);\s*\}, true\);/.test(app));
    const fromSetup = /<PhoneSetup([\s\S]*?)onDone=/.exec(app)?.[1] ?? '';
    check('entry: phone setup is marked done only when its tutorial button really starts the lesson', /if \(startTutorial\(\)\) setSetupPending\(false\);\s*setSetup\(false\);/.test(fromSetup) && !/finishSetup/.test(fromSetup));

    check(
      'entry: the turn screen has a way Home over a solo run and never over an online one or a ready-up',
      turnHasHome('game', SOLO_GAME_SUB, false, 'sideways') && !turnHasHome('game', null, false, 'sideways') && !turnHasHome('matchmaking', null, true, 'sideways') && turnHasHome('modes', null, false, 'sideways') && !turnHasHome('home', null, false, 'upright'),
    );
    check('entry: App marks the match screen solo only when there is no session', /sub: screen === 'game' && !session \? SOLO_GAME_SUB : route\.sub/.test(app) && /turnHasHome\(screen, sub, ready, turn\) &&/.test(readFileSync(join(root, 'src/ui/PhoneScreens.tsx'), 'utf8')));

    // THE QUEUE CHIP GOES UNDER THE CARD: each rule's top is past the bar's own top plus its height
    const shell = codeOf(readFileSync(join(root, 'src/ui/shell.css'), 'utf8'));
    const px = (v: string): number =>
      [...v.matchAll(/var\((--ds-s-\d)\)|(\d+)px/g)].reduce((n, m) => n + Number(m[2] ?? new RegExp(`${m[1]}:\\s*(\\d+)px`).exec(shell)?.[1] ?? NaN), 0);
    const topOf = (css: string, sel: string): number[] =>
      [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => m[1].split(',').some((x) => x.trim() === sel)).flatMap((m) => { const t = /(?:^|\s)top:\s*([^;]+);/.exec(m[2]); return t ? [px(t[1])] : []; });
    const tut = codeOf(readFileSync(join(root, 'src/ui/tutorial.css'), 'utf8'));
    const phone = codeOf(readFileSync(join(root, 'src/ui/phone.css'), 'utf8'));
    const chip = [...topOf(shell, 'body:has(.ds-tut) .ds-queuechip'), ...topOf(shell, 'body:has(.ph-match > .ds-tut) .ds-queuechip'), ...topOf(shell, 'body:has(.tb-match > .ds-tut) .ds-queuechip')];
    const card = [...topOf(tut, '.ds-tut'), ...topOf(phone, '.ph-match .ds-tut'), ...topOf(phone, '.tb-match .ds-tut')];
    check('entry: the ranked queue chip sits under the tutorial card in every layout (desktop, touch, upright, phone, tablet)', chip.length === 5 && card.length === 5 && chip.every((c, i) => c >= card[i] + (i === 0 ? 150 : 100)), `${chip} under ${card}`);
    check('entry: ...the chip waits behind the card’s open menu and the finished card', /body:has\(\.ds-tut-quiet\.open, \.ds-tut\.done\) \.ds-queuechip \{\s*visibility: hidden;/.test(shell));
  }

  // ═══════════════════════════════════════════════════════════════════════════
  section('BIOBUZZ content: the step list and the applies partition');
  // ═══════════════════════════════════════════════════════════════════════════
  const LESSON = ['drive', 'turn', 'capture', 'garden', 'shoot', 'park'];
  /** what the collect step asks the default build for: read off the step, never typed */
  const FULL = ((): number => {
    const w = tutorialWorld('blue', BB_DEFAULT_SPEC, '2d');
    const s = BIOBUZZ_TUTORIAL.steps.find((x) => x.id === 'capture')!;
    BIOBUZZ_TUTORIAL.seedWorld?.(w, 0);
    s.stage?.(w, 0);
    return s.progress?.(w, 0)?.need ?? 0;
  })();
  {
    const steps = BIOBUZZ_TUTORIAL.steps;
    const ids = steps.map((s) => s.id);
    check('steps: ids are unique', new Set(ids).size === ids.length, ids.join(','));
    check('steps: ids are kebab-case', ids.every((i) => /^[a-z][a-z0-9-]*$/.test(i)), ids.join(','));
    const hintBad = steps.filter((s) => hintText(s.hint(kb)).length < 12);
    check('steps: every hint is a sentence, not a word', hintBad.length === 0, hintBad.map((s) => s.id).join(','));
    // THE RUN IS ONE WORLD: collect stages it and garden, shoot and park keep it. DRIVING (and turning,
    // which continues it) is a world of its own before it, and that is the fix for a measured failure, so it is pinned: sharing
    // one, the push that reached the first marker swept the pollen during the success hold and the
    // collect step opened already done. The FLOWER step is a world too (the robot is handed a
    // NECTAR, which is staging).
    check('steps: the lesson is drive, turn, capture, garden, shoot, park, in that order', ids.slice(0, LESSON.length).join() === LESSON.join(), ids.join(','));
    check(
      'steps: drive and collect each stage a world of their own; turn CONTINUES drive’s, and garden, shoot and park collect’s',
      LESSON.filter((id) => bbStep(id).continues === true).join() === 'turn,garden,shoot,park',
      steps.map((s) => (s.continues ? 'c' : '-')).join(''),
    );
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
      if (offered.slice(0, LESSON.length).join() !== LESSON.join() || offered.length !== LESSON.length + flower.length) shape.push(`${name}: ${offered.join(',')}`);
    }
    check(`applies: all ${specs.length} builds are offered AT MOST one FLOWER step`, bad.length === 0, bad.join(' | '));
    check('applies: every build gets the six-step lesson, plus its FLOWER step if it has one', shape.length === 0, shape.join(' | '));
    const presetFlowers = BB_PRESETS.filter((s) => new TutorialRunner(BIOBUZZ_TUTORIAL, s).steps.length !== LESSON.length);
    check('applies: the default build gets exactly those 6 steps and NO flower step', new TutorialRunner(BIOBUZZ_TUTORIAL, BB_DEFAULT_SPEC).steps.map((s) => s.id).join() === LESSON.join());
    check('applies: so does every shipped preset (none has a Box Tube that carries nectar, none has side rollers)', presetFlowers.length === 0, presetFlowers.map((s) => s.name).join(','));
    const bt = boxTubeSpec();
    const sr = sideRollerSpec();
    const idsOf = (s: RobotSpec): string[] => new TutorialRunner(BIOBUZZ_TUTORIAL, s).steps.map((x) => x.id);
    check('applies: a Box Tube that can carry NECTAR gets the PLACE step, and not the retrieve step', idsOf(bt).includes('nectar') && !idsOf(bt).includes('retrieve'));
    check('applies: …and that build really has both pieces of hardware', !!bbLiftOf(bt) && bbCarriesNectar(bt));
    check('applies: a side-roller build without a Box Tube gets the RETRIEVE step, and not the place step', idsOf(sr).includes('retrieve') && !idsOf(sr).includes('nectar'));
    check('applies: …and that build really is side rollers with no tube', bbIntakeKindOf(sr) === 'siderollers' && !bbLiftOf(sr));
    // THE FINISHED CARD LISTS WHAT THIS ROBOT WAS TAUGHT. The nectar line was in the spec's list,
    // so every build was told a nectar in a flower scores 5, the default build included, which is
    // never shown a flower and cannot place one.
    const recapOf = (s: RobotSpec): readonly string[] => new TutorialRunner(BIOBUZZ_TUTORIAL, s).view(kb).recap;
    const nectarLine = (l: string): boolean => /nectar/i.test(l);
    check(
      'recap: only a build offered the nectar step is told what a nectar in a flower scores',
      recapOf(bt).filter(nectarLine).length === 1 && !recapOf(BB_DEFAULT_SPEC).some(nectarLine) && !recapOf(sr).some(nectarLine),
      JSON.stringify({ boxTube: recapOf(bt), standard: recapOf(BB_DEFAULT_SPEC), sideRollers: recapOf(sr) }),
    );
    check(
      'recap: every build is told the four things the shared lesson scored (garden, hive, tip, park), in the lesson’s order, with the game’s own points',
      [bt, sr, BB_DEFAULT_SPEC].every((s) => recapOf(s).slice(0, 4).join('|') === (BIOBUZZ_TUTORIAL.recap ?? []).join('|')) &&
        [['in your garden at the end', BB_PTS.garden], ['Tip', BB_PTS.tip], ['in your hive at the end', BB_PTS.cell], ['Parked at the end', BB_PTS.parkTele]].every(([word, pts], i) => {
          const l = (BIOBUZZ_TUTORIAL.recap ?? [])[i] ?? '';
          return l.includes(String(word)) && new RegExp(`:\\s${pts}\\b`).test(l);
        }) &&
        (BIOBUZZ_TUTORIAL.recap ?? []).length === 4,
      (BIOBUZZ_TUTORIAL.recap ?? []).join(' | '),
    );
  }

  // ═══════════════════════════════════════════════════════════════════════════
  section('BIOBUZZ content: turning, whose is whose, the lead, and what the lesson did not ask for');
  // ═══════════════════════════════════════════════════════════════════════════
  /** every way an intake is mounted, on a chassis that strafes and one that does not */
  const mountedSpecs: { name: string; spec: RobotSpec }[] = (['front', 'back', 'side', 'frontback'] as const).flatMap((intakeMount) =>
    (['mecanum', 'tank'] as const).map((drivetrain) => ({
      name: `${drivetrain}/${intakeMount}`,
      spec: coerceSpec({ ...BB_DEFAULT_SPEC, drivetrain, intakeMount } as RobotSpec, BB_DEFAULT_SPEC, 'biobuzz'),
    })),
  );
  const poseAt = (r: RobotState, x: number, y: number, heading: number): void => {
    const s = r.alliance === 'blue' ? 1 : -1;
    r.pos = { x: s * x, y: s * y };
    r.heading = heading + (r.alliance === 'blue' ? 0 : Math.PI);
  };
  {
    // THE TURN STEP, EVERY MOUNT. It asks for an INTAKE to face the marker, so a marker that was right
    // for a front intake is one a side intake may be facing before the player has touched anything.
    const turn = bbStep('turn');
    const bad: string[] = [];
    for (const { name, spec } of [...mountedSpecs, ...BB_PRESETS.map((s) => ({ name: s.name, spec: s }))]) {
      for (const alliance of ['blue', 'red'] as const) {
        const w = tutorialWorld(alliance, spec, '2d');
        const r = w.robots[0]!;
        BIOBUZZ_TUTORIAL.seedWorld?.(w, 0);
        turn.stage?.(w, 0);
        const t = turn.target?.(w, 0);
        const c = t ? centreOf(t) : { x: NaN, y: NaN };
        if (turn.applies?.(spec) !== true || turn.baseline?.(w, 0) !== 0 || turn.done(w, 0, 0)) bad.push(`${name}/${alliance}: not offered, or done on arrival`);
        // on the driver's half, which is also what a sideways phone's bar leaves clear
        if (!((alliance === 'blue' ? 1 : -1) * c.x > 25 + 8)) bad.push(`${name}/${alliance}: marker at ${c.x},${c.y}`);
        // one full turn on the spot has to pass through "done"
        let hits = 0;
        const h0 = r.heading;
        for (let i = 0; i < 360; i++) {
          r.heading = wrapAngle(h0 + (i * Math.PI) / 180);
          if (turn.done(w, 0, 0)) hits++;
        }
        if (hits < 30) bad.push(`${name}/${alliance}: done for ${hits} of 360 degrees`);
      }
    }
    check('turn: for every intake mount, drivetrain and preset it is offered, not done on arrival, and a turn on the spot finishes it', bad.length === 0, bad.join('; '));

    // ALREADY FACING IT when the step opens (the player turned on the way). Facing cannot count then,
    // and must not become impossible either: the marker itself is what is asked for.
    const w = tutorialWorld('blue', BB_DEFAULT_SPEC, '2d');
    const r = w.robots[0]!;
    turn.stage?.(w, 0);
    const c = centreOf(turn.target!(w, 0)!);
    r.heading = Math.atan2(c.y - r.pos.y, c.x - r.pos.x);
    const base = turn.baseline?.(w, 0) ?? 0;
    const onOpen = turn.done(w, 0, base);
    const line = turn.coach?.(w, 0, kb);
    r.pos = { x: c.x + 6, y: c.y + 6 };
    check(
      'turn: a robot already facing the marker as the step opens is asked to drive to it instead, and that finishes it',
      base === 1 && !onOpen && !!line && /drive to the marker/.test(hintText(line)) && turn.done(w, 0, base),
      JSON.stringify({ base, onOpen, line: line ? hintText(line) : null }),
    );
  }
  {
    // A SLOW TURNER, READ OFF THE CARD. Half a stick of turn, first touched after the coach line is up:
    // with a settle in place of a speed the card said "Now drive to the marker" on every pass, and
    // at that rate the step was never done at all.
    const said: string[] = [];
    const ends: string[] = [];
    const quick = coerceSpec({ ...BB_DEFAULT_SPEC, length: 12, width: 12, massLb: 20 } as RobotSpec, BB_DEFAULT_SPEC, 'biobuzz');
    for (const [alliance, spec] of [['blue', BB_DEFAULT_SPEC], ['red', BB_DEFAULT_SPEC], ['blue', quick]] as const) {
      const run = new TutorialRunner(BIOBUZZ_TUTORIAL, spec);
      while (run.step?.id !== 'turn') run.advance(true);
      const w = tutorialWorld(alliance, spec, '2d');
      run.stage(w, 0);
      let coached = 0;
      for (let t = 0; t < 900 && run.phase === 'active'; t++) {
        biobuzzStep(w, SIM_DT, new Map([[0, cmd({ rotate: t > 300 ? 0.5 : 0 })]]));
        run.tick(w, 0);
        const l = run.view({ ...kb, alliance, fieldCentric: false }, w, 0).coach;
        if (l) coached++;
        if (l && /drive to the marker/.test(hintText(l))) said.push(`${alliance} at ${secs(t)}`);
      }
      ends.push(`${run.phase}/${coached > 0}`);
    }
    check('turn: a slow turn finishes it, and the card never says to drive to a marker that only has to be faced', said.length === 0 && ends.every((e) => e === 'success/true'), `${ends.join(' ')}; ${said.slice(0, 3).join(', ')}`);

    // THE LINE IS WHERE TO POINT: straight from anywhere the drive step can end, bar or no bar. It bent
    // to a corner 11 in off from (18, 42), and at half an inch of sway it did and did not.
    const w = tutorialWorld('blue', BB_DEFAULT_SPEC, '2d');
    const r = w.robots[0]!;
    const turn = bbStep('turn');
    let bent = 0;
    for (let x = 8; x <= 38; x += 2)
      for (let y = 28; y <= 56; y += 2) {
        poseAt(r, x, y, Math.PI);
        if (turn.target?.(w, 0)?.via) bent++;
      }
    // …and one that faces it already is asked to DRIVE there, so its line goes round the bar
    poseAt(r, 11, 42, Math.PI);
    const c = centreOf(turn.target!(w, 0)!);
    r.heading = Math.atan2(c.y - r.pos.y, c.x - r.pos.x);
    check('turn: its line is straight while the robot still has to turn, and goes round the frame for one that is asked to drive', bent === 0 && (turn.target?.(w, 0)?.via?.length ?? 0) > 0, `${bent} bent`);
  }
  {
    // A TANK GOES WHERE ITS NOSE POINTS ON EITHER DRIVE STYLE, and a phone's first-run set-up leaves
    // Field-centric on: the drive step said nothing to it.
    const tank = coerceSpec({ ...BB_DEFAULT_SPEC, drivetrain: 'tank' } as RobotSpec, BB_DEFAULT_SPEC, 'biobuzz');
    const w = tutorialWorld('blue', tank, '2d');
    const r = w.robots[0]!;
    const drive = bbStep('drive');
    drive.stage?.(w, 0);
    r.fieldCentric = true;
    const ask = (): string => hintText(drive.coach?.(w, 0, { ...kb, fieldCentric: true }) ?? []);
    const atStart = ask();
    r.heading = Math.PI / 2;
    const turned = ask();
    const from = { ...r.pos };
    for (let t = 0; t < 30; t++) biobuzzStep(w, SIM_DT, new Map([[0, cmd({ driveY: 1, leftDrive: 1, rightDrive: 1 })]]));
    check('forward: a tank that has turned is told where forward is on Field-centric too, because that is where it goes', atStart === '' && turned.startsWith('You drive the way your robot faces.') && r.pos.y - from.y > 6 && Math.abs(r.pos.x - from.x) < 1, `"${turned}" moved ${(r.pos.x - from.x).toFixed(1)}, ${(r.pos.y - from.y).toFixed(1)}`);
  }
  {
    // NECTAR ABOARD AT THE SHOOT STEP is ammunition, not an empty hopper. A hive tipped on the way here
    // spills nectar and a build that carries it takes it in; with four aboard the card said "Out of
    // pollen. Drive over more" to a robot with no room for one, over a SHOOT that had stopped pulsing.
    const shoot = bbStep('shoot');
    const spec = BB_PRESETS.find(bbCarriesNectar)!;
    const w = tutorialWorld('blue', spec, '2d');
    const r = w.robots[0]!;
    shoot.stage?.(w, 0);
    for (const b of w.balls) if (b.state.kind === 'held' && b.state.robot === 0) b.color = 'blue';
    r.hopper = r.hopper.map(() => 'blue' as const);
    const t = shoot.target?.(w, 0);
    const spot = t ? centreOf(t) : { x: 0, y: 0 };
    r.pos = { ...spot };
    const line = shoot.coach?.(w, 0, kb) ?? null;
    check('shoot: a hopper of nectar is sent to shoot it, not told it is out and sent for pollen it has no room for', r.hopper.length > 0 && heldPollen(w) === 0 && t?.label === 'Shoot from here' && line === null && shoot.cueIdle?.(w, 0) === false, JSON.stringify({ label: t?.label, line, held: r.hopper }));
  }
  {
    // WHICH WAY IS FORWARD, said only where it is true. On Field-centric the stick's up is up the screen
    // whichever way the robot faces, and the sentence would teach the opposite of what happens.
    const has = (c: TutorialHintCtx): boolean => /You drive the way your robot faces\./.test(hintText(bbStep('turn').hint(c)));
    const devs = [kb, pad, touch];
    check('forward: the turn step says which way forward is on Robot-centric, and never on Field-centric or when it is not known', devs.every((d) => has({ ...d, fieldCentric: false }) && !has({ ...d, fieldCentric: true }) && !has(d)));
    check('forward: every shipped build drives Robot-centric, so a new player off a phone is told', BB_DEFAULT_SPEC.assists?.fieldCentric === false && BB_PRESETS.every((s) => s.assists?.fieldCentric === false));
    // ...and the drive step says it to the player who has turned away from its marker
    const drive = bbStep('drive');
    const bad: string[] = [];
    for (const alliance of ['blue', 'red'] as const) {
      const w = tutorialWorld(alliance, BB_DEFAULT_SPEC, '2d');
      drive.stage?.(w, 0);
      const ask = (fieldCentric: boolean): string => {
        const l = drive.coach?.(w, 0, { ...kb, fieldCentric });
        return l ? hintText(l) : '';
      };
      if (ask(false) !== '') bad.push(`${alliance}: speaks at the start`);
      w.robots[0]!.heading += Math.PI / 2;
      if (!/^You drive the way your robot faces\./.test(ask(false))) bad.push(`${alliance}: silent once turned`);
      if (ask(true) !== '') bad.push(`${alliance}: speaks on Field-centric`);
    }
    check('forward: the drive step says it once the robot has turned off its marker, on Robot-centric only', bad.length === 0, bad.join('; '));
  }
  {
    // WHOSE IS WHOSE. The two hives stand side by side and look alike.
    const bad: string[] = [];
    for (const alliance of ['blue', 'red'] as const) {
      const c = { ...touch, alliance };
      if (!hintText(bbStep('drive').hint(c)).startsWith(`You are ${alliance}. `)) bad.push(`${alliance}: the drive step does not name the colour`);
      if (!hintText(bbStep('shoot').hint(c)).includes(`the ${alliance} hive`)) bad.push(`${alliance}: the shoot step does not say which hive`);
      const w = tutorialWorld(alliance, BB_DEFAULT_SPEC, '2d');
      bbStep('shoot').stage?.(w, 0);
      const hive = w.biobuzz!.hives[alliance];
      for (const up of ['north', 'south'] as const) {
        hive.up = up;
        const t = bbStep('shoot').target?.(w, 0);
        const a = t?.aim;
        const own = Math.abs((a?.x ?? 0) - (alliance === 'blue' ? BB_HIVE_X : -BB_HIVE_X)) < 1e-9;
        const cell = Math.abs((a?.y ?? 0) - (up === 'north' ? BB_HIVE_CELL_DY : -BB_HIVE_CELL_DY)) < 1e-9;
        const side = !!t && Math.sign(centreOf(t).y) === (up === 'north' ? 1 : -1);
        if (!own || !cell || !side || a?.label !== 'Your hive') bad.push(`${alliance}/${up}: ${JSON.stringify(a ?? null)}`);
      }
    }
    check('colour: the card names the player’s colour at the start and their hive at the shot, and the second marker is their own UP cell', bad.length === 0, bad.join('; '));
  }
  {
    // THE COPY RULES WITH THE CARD KNOWING EVERYTHING IT KNOWS IN THE APP. The rule block above asks
    // without a colour or a drive style, and both add words. 88 characters is two lines of the
    // sideways phone bar, whose room is about 45 a line.
    const bad: string[] = [];
    let longest = '';
    for (const dev of [kb, pad, touch])
      for (const alliance of ['blue', 'red'] as const)
        for (const fieldCentric of [false, true])
          for (const autoIntake of [false, true])
            for (const s of BIOBUZZ_TUTORIAL.steps) {
              const t = hintText(s.hint({ ...dev, alliance, fieldCentric, autoIntake }));
              if (dev === touch && t.length > longest.length) longest = t;
              if (words(t) > 16 || !/^[A-Z]/.test(t) || !t.endsWith('.') || /[—–]|\s{2,}/.test(t) || (dev === touch && t.length > 88)) bad.push(`${s.id}: "${t}" (${words(t)} words, ${t.length})`);
            }
    check(`hint: 16 words or fewer with the colour and the drive style known too, and two lines on a phone (longest ${longest.length})`, bad.length === 0, bad[0] ?? longest);
  }
  {
    // THE LEAD GOES ROUND WHAT A ROBOT CANNOT DRIVE THROUGH. From every open spot of a 6 in grid, to
    // the garden, the shooting spot and the loading zone: no leg passes within 8 in of a base bar or a
    // flower foot (or no nearer than the robot already is), and the straight line it replaces often did.
    const solids = [
      ...[1, -1].map((s) => ({ x: (s * (BB_FRAME_BAR_IN + BB_FRAME_BAR_OUT)) / 2, y: 0, hx: (BB_FRAME_BAR_OUT - BB_FRAME_BAR_IN) / 2, hy: BB_FRAME_Y })),
      ...biobuzzColliders.statics.slice(-4).map((s) => ({ x: s.tx, y: s.ty, hx: s.hx, hy: s.hy })),
    ];
    const gap = (x: number, y: number): number => Math.min(...solids.map((s) => Math.max(Math.abs(x - s.x) - s.hx, Math.abs(y - s.y) - s.hy)));
    const along = (a: { x: number; y: number }, b: { x: number; y: number }): number => {
      let m = Infinity;
      for (let i = 0; i <= 80; i++) m = Math.min(m, gap(a.x + ((b.x - a.x) * i) / 80, a.y + ((b.y - a.y) * i) / 80));
      return m;
    };
    const bad: string[] = [];
    let bent = 0;
    let straightHits = 0;
    let legs = 0;
    const stage = (alliance: Alliance): World => tutorialWorld(alliance, BB_DEFAULT_SPEC, '2d');
    const wb = stage('blue');
    const wr = stage('red');
    for (const id of ['garden', 'shoot', 'park']) {
      for (let x = -60; x <= 60; x += 6) {
        for (let y = -60; y <= 60; y += 6) {
          if (gap(x, y) < 6) continue;
          poseAt(wb.robots[0]!, x, y, Math.PI);
          poseAt(wr.robots[0]!, x, y, Math.PI);
          const t = bbStep(id).target!(wb, 0)!;
          const tr = bbStep(id).target!(wr, 0)!;
          const mirrored = (tr.via ?? []).length === (t.via ?? []).length && (t.via ?? []).every((p, i) => Math.abs(p.x + tr.via![i].x) < 1e-6 && Math.abs(p.y + tr.via![i].y) < 1e-6);
          if (!mirrored) bad.push(`${id} from ${x},${y}: red's lead is not blue's turned round`);
          const pts = [{ x, y }, ...(t.via ?? []), centreOf(t)];
          if (along(pts[0], pts[pts.length - 1]) < 0) straightHits++;
          if (t.via) bent++;
          const floor = Math.min(8, gap(x, y), gap(pts[pts.length - 1].x, pts[pts.length - 1].y)) - 0.05;
          for (let i = 1; i < pts.length; i++) {
            legs++;
            if (along(pts[i - 1], pts[i]) < floor) bad.push(`${id} from ${x},${y}: leg ${i} passes ${along(pts[i - 1], pts[i]).toFixed(1)} in away`);
          }
        }
      }
    }
    check(`lead: from anywhere on the floor it keeps clear of the hive frame and the flowers, for both alliances (${legs} legs, ${bent} bent)`, bad.length === 0 && straightHits > 50, `${straightHits} straight lines ran through one; ${bad.slice(0, 4).join('; ')}`);

    // ...AND IT HOLDS STILL. Followed at 1 in a tick from the far side of both hives to the loading zone,
    // no part of the line drawn this tick is more than 1.5 in from the line drawn the tick before. A
    // bend may come and go, and it does so only where it lies on the straight line already.
    const offLine = (p: { x: number; y: number }, line: { x: number; y: number }[]): number => {
      let m = Infinity;
      for (let i = 1; i < line.length; i++) {
        const a = line[i - 1];
        const dx = line[i].x - a.x;
        const dy = line[i].y - a.y;
        const k = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / Math.max(1e-9, dx * dx + dy * dy)));
        m = Math.min(m, hyp(p.x - a.x - k * dx, p.y - a.y - k * dy));
      }
      return m;
    };
    let worst = 0;
    const wobble: string[] = [];
    for (const [x0, y0] of [[-60, 10], [-50, 40], [0, 0], [0, 45], [19, 51], [12, -51], [-40, -8]]) {
      const r = wb.robots[0]!;
      poseAt(r, x0, y0, Math.PI);
      let prev: { x: number; y: number }[] | null = null;
      for (let t = 0; t < 400; t++) {
        const m = bbStep('park').target!(wb, 0)!;
        const drawn = [{ ...r.pos }, ...(m.via ?? []), centreOf(m)];
        if (prev) {
          const moved = Math.max(...drawn.map((p) => offLine(p, prev!)), ...prev.slice(1).map((p) => offLine(p, drawn)));
          worst = Math.max(worst, moved);
          if (moved > 1.5) wobble.push(`from ${x0},${y0} at ${r.pos.x.toFixed(0)},${r.pos.y.toFixed(0)}: ${moved.toFixed(1)} in`);
        }
        prev = drawn;
        const p = leadPoint(m);
        const d = hyp(p.x - r.pos.x, p.y - r.pos.y);
        if (d < 1) break;
        // a hand on a stick is not a ruler: half an inch of sway to either side of the line
        const sway = (t % 2 ? 0.5 : -0.5) / d;
        r.pos = { x: r.pos.x + (p.x - r.pos.x) / d - (p.y - r.pos.y) * sway, y: r.pos.y + (p.y - r.pos.y) / d + (p.x - r.pos.x) * sway };
      }
    }
    check('lead: it holds still while the robot follows it, bends included', wobble.length === 0, `${worst.toFixed(2)} in at most; ${wobble.slice(0, 3).join('; ')}`);
  }
  {
    // THE FINISHED CARD'S SECOND LIST: controls this robot and this device really have.
    const builds = [...mountedSpecs, ...BB_PRESETS.map((s) => ({ name: s.name, spec: s })), { name: 'box tube', spec: boxTubeSpec() }, { name: 'side rollers', spec: sideRollerSpec() }];
    const bad: string[] = [];
    for (const { name, spec } of builds) {
      for (const [dn, dev] of [['kb', kb], ['pad', pad], ['touch', touch]] as const) {
        for (const fieldCentric of [false, true]) {
          const lines = BIOBUZZ_TUTORIAL.extras?.({ ...dev, alliance: 'red', fieldCentric, autoIntake: true }, spec) ?? [];
          const tag = `${name}/${dn}/${fieldCentric ? 'field' : 'robot'}`;
          if (lines.length < 2 || lines.length > 4) bad.push(`${tag}: ${lines.length} lines`);
          const shown = visibleTouchButtons('biobuzz', { spec, autoIntake: true, autoFire: false, fieldCentric, aimAssist: true }).map((b) => b.label);
          for (const l of lines) {
            const t = hintText(l);
            const keys = l.flatMap((p) => (typeof p === 'string' ? [] : [p.key]));
            if (t.length > 60 || !t.endsWith('.') || /[—–]/.test(t)) bad.push(`${tag}: "${t}" (${t.length})`);
            if (dn === 'touch' && keys.some((k) => !shown.includes(k))) bad.push(`${tag}: "${t}" names a button that is not on the pad`);
            if (fieldCentric && /the front/.test(t)) bad.push(`${tag}: offers Flip, which does nothing on Field-centric`);
          }
        }
      }
    }
    check(`extras: two to four lines of 60 characters or fewer, and on a phone only buttons that are on it (${builds.length} builds, three devices)`, bad.length === 0, bad.slice(0, 4).join('; '));
    const noPark = cloneBindings(DEFAULT_BINDINGS);
    noPark.keys.park = [];
    noPark.keys.flipFront = [];
    const gone = (BIOBUZZ_TUTORIAL.extras?.({ ...kb, bindings: noPark, fieldCentric: false }, BB_DEFAULT_SPEC) ?? []).map(hintText);
    check('extras: a control the player has unbound is left out, not listed as having no key', gone.length > 0 && gone.every((l) => !/no key|slows|the front/.test(l)), gone.join(' | '));

    // ...AND WHAT IT CLAIMS IS WHAT THE GAME DOES
    check('extras: nectar does help tip the hive (3 pollen tip a cell with 3 nectar in it, and not an empty one)', hiveWillTip({ pollen: 3, nectar: 3 }) && !hiveWillTip({ pollen: 3, nectar: 0 }));
    const shoot = bbStep('shoot');
    // the nectar line splits on whether this build can hold one: those that can shoot it into the hive
    // from the same marker with the same control, and those that cannot refuse it at the intake
    const nectarBad: string[] = [];
    for (const s of BB_PRESETS) {
      const line = (BIOBUZZ_TUTORIAL.extras?.({ ...kb, alliance: 'blue', fieldCentric: false }, s) ?? []).map(hintText)[0] ?? '';
      const carries = bbCarriesNectar(s);
      if (/adds a blue ball \(nectar\)/.test(line) !== carries) nectarBad.push(`${s.name}: "${line}"`);
      const nw = tutorialWorld('blue', s, '2d');
      const nr = nw.robots[0]!;
      const loose = nw.balls.find((b) => b.color === 'blue')!;
      nr.hopper.pop();
      const slot = nr.hopper.length;
      nw.balls = nw.balls.filter((b) => !(b.state.kind === 'held' && b.state.robot === 0 && b.state.slot === slot));
      loose.state = { kind: 'ground' };
      if (capturePollen(nw, nr, loose) !== carries) nectarBad.push(`${s.name}: the intake disagrees`);
      if (!carries) continue;
      const fw = tutorialWorld('blue', s, '2d');
      const fr = fw.robots[0]!;
      shoot.stage?.(fw, 0);
      // read before the swap: with no pollen aboard the step marks the next pollen instead
      const spot = shoot.target?.(fw, 0) ?? null;
      for (const b of fw.balls) if (b.state.kind === 'held' && b.state.robot === 0) b.color = 'blue';
      fr.hopper = fr.hopper.map(() => 'blue' as const);
      for (let t = 0; t < 1200 && fr.hopper.length > 0; t++) biobuzzStep(fw, SIM_DT, new Map([[0, bbPilot(shoot, fw, fr, spot)]]));
      for (let t = 0; t < 300; t++) biobuzzStep(fw, SIM_DT, new Map([[0, cmd({})]]));
      if (fr.hopper.length > 0 || fw.biobuzz!.hives.blue.tips < 1) nectarBad.push(`${s.name}: ${fr.hopper.length} nectar left aboard, ${fw.biobuzz!.hives.blue.tips} tips`);
    }
    check('extras: the human player’s nectar is the first control only for a build that can carry and shoot one',nectarBad.length === 0 && BB_PRESETS.some(bbCarriesNectar), nectarBad.join('; '));
    // A TANK WITH ITS ROLLERS ON THE SIDES cannot close on a flower sideways: 0 of 12 finished the
    // step over both alliances and both physics, so it is not offered. One that strafes, or has a front, is.
    const rollers = (drivetrain: 'tank' | 'mecanum', intakeMount: 'side' | 'front'): boolean =>
      bbStep('retrieve').applies?.(coerceSpec({ ...sideRollerSpec(), drivetrain, intakeMount } as RobotSpec, BB_DEFAULT_SPEC, 'biobuzz')) === true;
    check('applies: side rollers on a tank’s sides are not asked to reach a flower; on a strafing chassis, or at the front, they are', !rollers('tank', 'side') && rollers('mecanum', 'side') && rollers('tank', 'front'));
    const w = tutorialWorld('blue', BB_DEFAULT_SPEC, '2d');
    shoot.stage?.(w, 0);
    const press =(on: boolean): void => biobuzzStep(w, SIM_DT, new Map([[0, cmd({ bbNectar: on })]]));
    const stock = (): number => w.biobuzz!.nectarStock.blue;
    const s0 = stock();
    press(true);
    press(false);
    const before = stock();
    for (let t = 0; t < 1200 && !shoot.done(w, 0, 0); t++) biobuzzStep(w, SIM_DT, new Map([[0, bbPilot(shoot, w, w.robots[0]!, shoot.target?.(w, 0) ?? null)]]));
    press(true);
    press(false);
    const after = stock();
    press(true);
    check('extras: the human player adds one nectar after a tip, and none before it or for a second press', s0 === before && after === before - 1 && stock() === after, JSON.stringify([s0, before, after, stock()]));
  }

  // ═══════════════════════════════════════════════════════════════════════════
  section('BIOBUZZ content: the lesson, driven end to end');
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // THE CHECK THAT THE LESSON IS COMPLETABLE. Step 1 is staged, and from there the script only
  // ever steps the world, ticks the runner and presses Next: drive, then (one new world, behind
  // the fade) capture → garden → shoot → park with nothing rebuilt. BOTH PHYSICS and BOTH
  // ALLIANCES — the alliances are not a
  // formality on this field: it is POINT-symmetric, so every pose in `tutorial.ts` is written once
  // for blue and mirrored, and a marker written with an x-mirror instead would send red to the
  // wrong half — internally consistent and wrong, which is the failure `bbMirror`'s own header
  // warns about.
  const bbStepWorld = (w: World, c: RobotCommand): void => biobuzzStep(w, SIM_DT, new Map([[0, c]]));
  for (const physics of ['2d', '3d'] as const) {
    for (const alliance of ['blue', 'red'] as const) {
      const tag = `(${physics}, ${alliance})`;
      const specBefore = JSON.stringify(tutorialWorld(alliance, BB_DEFAULT_SPEC, physics).robots[0]!.spec);
      const log = runLesson(BIOBUZZ_TUTORIAL, BB_DEFAULT_SPEC, () => tutorialWorld(alliance, BB_DEFAULT_SPEC, physics), bbStepWorld, bbPilot, true, 120);
      const w = log.world;
      const r = w.robots[0]!;
      const times = LESSON.map((id) => `${id} ${log.activeTicks[id] === undefined ? 'never' : secs(log.activeTicks[id])}`).join(', ');
      check(`lesson ${tag}: every step latches, in order, and the tutorial finishes`, log.finished && log.latched.join() === LESSON.join(), `latched ${log.latched.join(',') || 'none'}; ${times}; total ${secs(log.ticks)}`);
      check(
        `lesson ${tag}: ONE new world, for the collect step; nothing is rebuilt after it, and finishing asks for no rebuild`,
        log.advances.length === LESSON.length &&
          log.rebuiltInto.join() === 'capture' &&
          log.advances.map((x) => x.rebuild).join() === 'false,true,false,false,false,false' &&
          log.advances.slice(0, -1).every((x) => x.more) &&
          log.advances[log.advances.length - 1]?.more === false,
        `${log.advances.map((x) => `${x.more ? 'more' : 'end'}${x.rebuild ? '+REBUILD' : ''}`).join(' ')}; rebuilt into ${log.rebuiltInto.join(',') || 'nothing'}`,
      );
      // the collect step is met at 0 with its card up, whatever the driving step did
      check(`lesson ${tag}: the collect step opens at 0 / ${FULL}`, log.opened.capture === 0, String(log.opened.capture));
      check(`lesson ${tag}: no step is over before it can be read (each is active for at least a quarter second)`, LESSON.every((id) => (log.activeTicks[id] ?? 0) >= 15), times);
      const cap = log.tally.capture ?? [];
      check(
        `lesson ${tag}: the collect tally starts at 0 and RISES to a full hopper (${FULL}), one POLLEN at a time`,
        cap[0] === 0 && cap[cap.length - 1] === FULL && cap.every((v, i) => i === 0 || v === cap[i - 1] + 1),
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
      // WHAT THE COLLECT STEP ASKED FOR IS ENOUGH: it tips the cell without a trip back for more.
      // It asks for a full hopper, one more than the tip needs, so one shot may miss.
      check(
        `lesson ${tag}: the hopper the collect step filled is enough to tip (no POLLEN re-collected before the third landed)`,
        log.recollected === 0 && log.maxHive >= 3,
        `${log.recollected} re-collected, ${log.shots} shots in all`,
      );
      check(`lesson ${tag}: the run ends PARKED`, bbParkedNow(r), `${r.pos.x.toFixed(1)},${r.pos.y.toFixed(1)}`);
      check(`lesson ${tag}: world.balls is conserved in every world of the run`, log.balls.length === 2 && log.balls.every(([s, e]) => s === e), log.balls.map(([s, e]) => `${s} → ${e}`).join('; '));
      check(`lesson ${tag}: the robot’s spec is untouched by the whole run (nothing lent)`, JSON.stringify(r.spec) === specBefore);
    }
  }
  {
    // THE FLOW PACE ALONE: a player who presses Next only where the lesson waits for it (into the
    // collect step's new world, and at the very end) is carried through everything between.
    const log = runLesson(BIOBUZZ_TUTORIAL, BB_DEFAULT_SPEC, () => tutorialWorld('red', BB_DEFAULT_SPEC, '2d'), bbStepWorld, bbPilot, false, 120);
    check(
      'lesson (flow only): with Next pressed only where a new world waits for it, drive, collect, garden and shoot move on by themselves',
      log.finished && log.flowed.join() === 'drive,capture,garden,shoot' && log.rebuiltInto.join() === 'capture',
      `flowed ${log.flowed.join(',')}; rebuilt into ${log.rebuiltInto.join(',')}; total ${secs(log.ticks)}`,
    );
  }
  {
    /**
     * THE DRIVER WHO NEVER LETS GO OF FORWARD. This is the player the collect step was failing: on
     * a phone one push of the DRIVE stick reached the first marker and carried on over the pollen
     * while "Done" was still on the card, and the next thing they saw was "Done: pick up 3 pollen".
     *
     * Auto-intake ON, as a new player has it, and the stick held from tick 0 to the end, through
     * every hold and every fade (the held-input mute is the controller's, so here it is not even
     * helping). The collect step must still open at 0 / 3 and stay on screen while the tally counts.
     */
    for (const physics of ['2d', '3d'] as const) {
      for (const alliance of ['blue', 'red'] as const) {
        const mk = (): World =>
          createBiobuzzWorld('free', 20260918, [{ ...tutorialSetup(alliance, BB_DEFAULT_SPEC), assists: { ...DEFAULT_ASSISTS, fieldCentric: false, autoIntake: true, autoFire: false } }], undefined, physics);
        const runner = new TutorialRunner(BIOBUZZ_TUTORIAL, BB_DEFAULT_SPEC);
        let w = mk();
        runner.stage(w, 0);
        let heldAtOpen = -1;
        let openTally = -1;
        let activeTicks = 0;
        let latchedAt = -1;
        const seen: number[] = [];
        for (let t = 0; t < 1200 && latchedAt < 0; t++) {
          const id = runner.step?.id;
          // the turn step is the one that forward alone cannot finish: the other thumb turns, forward stays down
          const turning = id === 'turn' ? bbPilot(runner.step!, w, w.robots[0]!, runner.target(w, 0)).rotate : 0;
          bbStepWorld(w, cmd({ driveY: 1, rotate: turning }));
          if (id === 'capture' && runner.phase === 'active') {
            const p = runner.view(LOG_CTX, w, 0).progress;
            if (openTally < 0) openTally = p?.have ?? -1;
            if (p && seen[seen.length - 1] !== p.have) seen.push(p.have);
            activeTicks++;
          }
          const ev = runner.tick(w, 0);
          if (id === 'capture' && ev === 'success') latchedAt = t;
          let move = ev === 'advance';
          if (!move && runner.phase === 'success' && (id === 'drive' || id === 'turn') && runner.next()) move = true;
          if (move && runner.advance(false).rebuild) {
            w = mk();
            runner.stage(w, 0);
            heldAtOpen = heldPollen(w);
          }
        }
        check(
          `held stick (${physics}, ${alliance}): forward held from the first tick and never let go, the collect step still opens at 0 / ${FULL}`,
          heldAtOpen === 0 && openTally === 0,
          JSON.stringify({ heldAtOpen, openTally }),
        );
        check(
          `held stick (${physics}, ${alliance}): ...and its card is up for at least half a second while the tally counts up to ${FULL}`,
          latchedAt >= 0 && activeTicks >= 30 && seen.join() === Array.from({ length: FULL + 1 }, (_, i) => i).join(),
          `${secs(activeTicks)} active; tally ${seen.join('>')}`,
        );
      }
    }
  }

  {
    // ── THE ASSISTS A NEW PLAYER HAS ──
    // `tutorialSetup` turns Auto-intake off so the runs above prove a step can be done by driving.
    // Every BIOBUZZ preset and the default build load with it ON (`BB_DEFAULT_SPEC.assists`), so this
    // is the configuration a first run is actually played in; and a Field-centric robot takes its
    // stick in the driver's frame (`viewAngleOf`), which no run above does either. The assists go
    // through `tutorialAssists`, as the app's do.
    const mine = (alliance: Alliance, physics: Physics, fieldCentric: boolean): World =>
      createBiobuzzWorld('free', 20260918, [{ ...tutorialSetup(alliance, BB_DEFAULT_SPEC), assists: tutorialAssists({ ...DEFAULT_ASSISTS, ...BB_DEFAULT_SPEC.assists, fieldCentric }) }], undefined, physics);
    check('lesson (player defaults): every shipped build loads with Auto-intake ON, so that is what a first run is', BB_DEFAULT_SPEC.assists?.autoIntake === true && BB_PRESETS.every((s) => s.assists?.autoIntake === true));
    /** the same script for a FIELD-CENTRIC robot: its stick is in the driver's frame */
    const anyFrame = (step: TutorialStep, w: World, r: RobotState, t: TutorialTarget | null): RobotCommand => {
      const c = bbPilot(step, w, r, t);
      if (!r.fieldCentric) return c;
      const stick = rot(rot({ x: c.driveY, y: -c.driveX }, r.heading), viewAngleOf(r.alliance));
      return { ...c, driveX: stick.x, driveY: stick.y };
    };
    for (const physics of ['2d', '3d'] as const) {
      for (const alliance of ['blue', 'red'] as const) {
        for (const fieldCentric of [false, true]) {
          const tag = `(${physics}, ${alliance}, Auto-intake on, ${fieldCentric ? 'Field-centric' : 'Robot-centric'})`;
          const log = runLesson(BIOBUZZ_TUTORIAL, BB_DEFAULT_SPEC, () => mine(alliance, physics, fieldCentric), bbStepWorld, anyFrame, true, 120);
          const times = LESSON.map((id) => `${id} ${log.activeTicks[id] === undefined ? 'never' : secs(log.activeTicks[id])}`).join(', ');
          const cap = log.tally.capture ?? [];
          check(
            `lesson ${tag}: every step latches in order, the collect step opens at 0 and counts to a full hopper, and the run ends parked`,
            log.finished && log.latched.join() === LESSON.join() && log.rebuiltInto.join() === 'capture' && log.opened.capture === 0 && cap[cap.length - 1] === FULL && bbParkedNow(log.world.robots[0]!),
            `latched ${log.latched.join(',') || 'none'}; ${times}; collect ${cap.join('>')}; total ${secs(log.ticks)}`,
          );
          check(`lesson ${tag}: no step is over before it can be read (each is active for at least a quarter second)`, LESSON.every((id) => (log.activeTicks[id] ?? 0) >= 15), times);
        }
      }
    }
    // and nothing finishes ITSELF: each step on its own stage, the default assists, no input at all
    for (const alliance of ['blue', 'red'] as const) {
      const self: string[] = [];
      for (const step of new TutorialRunner(BIOBUZZ_TUTORIAL, BB_DEFAULT_SPEC).steps) {
        const w = mine(alliance, '2d', false);
        BIOBUZZ_TUTORIAL.seedWorld?.(w, 0);
        step.stage?.(w, 0);
        const base = step.baseline?.(w, 0) ?? 0;
        let at = -1;
        for (let t = 0; t < Math.round(5 / SIM_DT) && at < 0; t++) {
          bbStepWorld(w, cmd({}));
          if (step.done(w, 0, base)) at = t;
        }
        if (at >= 0) self.push(`${step.id} at ${secs(at)}`);
      }
      check(`stage (${alliance}): with the default assists no step finishes itself, left alone for 5 s`, self.length === 0, self.join(', '));
    }
    // `layPollenRow` has a line for a hopper deeper than the row. No shipped build reaches it, so
    // where it puts pollen has never been staged: a raised ceiling must fail HERE, by name.
    check('collect: no shipped build holds more than the row lays (the overflow line beside the lane has never been staged)', [...BB_PRESETS, BB_DEFAULT_SPEC, boxTubeSpec(), sideRollerSpec()].every((s) => bbHopperCap(s) <= 4));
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
    // THE MARKER FOLLOWS THE WORLD. The collect step marks the LANE its pollen lie in, drawn round
    // the ones still there (and the nearest loose POLLEN anywhere once the lane is empty), and the
    // shoot step marks the nearest loose POLLEN once the hopper is dry — the measured dead end of
    // the first version was "out of pollen" with the marker still on the shooting spot.
    const nearest = (w: World, r: RobotState): { x: number; y: number } | null => {
      let best: { x: number; y: number } | null = null;
      let bd = Infinity;
      for (const b of w.balls) {
        if (b.state.kind !== 'ground' || bbKindOf(b) !== 'pollen') continue;
        // one in the open comes before one at a wall, where the garden is (`nearestPollen`)
        const d = hyp(b.pos.x - r.pos.x, b.pos.y - r.pos.y) + (Math.max(Math.abs(b.pos.x), Math.abs(b.pos.y)) > 66 ? 200 : 0);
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
      const staged = new Set(w.balls.filter((b) => b.state.kind === 'ground').map((b) => b.id));
      capture.stage?.(w, 0);
      const r = w.robots[0]!;
      // the row: the pollen the stage took out of the hopper
      const row = w.balls.filter((b) => b.state.kind === 'ground' && bbKindOf(b) === 'pollen' && !staged.has(b.id));
      const holds = (t: TutorialTarget | null, bs: typeof row): boolean =>
        !!t && t.kind === 'zone' && t.label === 'Pollen' && bs.length > 0 && bs.every((b) => b.pos.x > t.x0 && b.pos.x < t.x1 && b.pos.y > t.y0 && b.pos.y < t.y1);
      const span = (t: TutorialTarget | null): number => (t && t.kind === 'zone' ? Math.max(t.x1 - t.x0, t.y1 - t.y0) : NaN);
      const whole = capture.target?.(w, 0) ?? null;
      // A ZONE ROUND THE ROW, not a ring on the nearest one: a ring's label stands above it, which
      // up the screen is where the rest of the row is, and it hid the next two pollen
      check(`target: the collect marker is a lane holding every pollen of the row (${alliance})`, row.length === 4 && holds(whole, row), show(whole));
      // take the nearest two the way a robot does (off the floor) and the lane shortens to the rest
      const byNear = [...row].sort((p, q) => hyp(p.pos.x - r.pos.x, p.pos.y - r.pos.y) - hyp(q.pos.x - r.pos.x, q.pos.y - r.pos.y));
      const lift = (b: (typeof row)[number]): void => {
        b.pos = { x: r.pos.x, y: r.pos.y };
        capturePollen(w, r, b);
      };
      lift(byNear[0]);
      lift(byNear[1]);
      const rest = capture.target?.(w, 0) ?? null;
      check(
        `target: ...and it shortens to the pollen still lying there as the row is collected (${alliance})`,
        heldPollen(w) === 2 && holds(rest, byNear.slice(2)) && span(rest) < span(whole) - 20,
        `${show(whole)} then ${show(rest)}`,
      );
      // one nudged along the lane is still in it; one knocked clean out is not, and with the lane
      // empty the marker is the nearest loose POLLEN anywhere, so it is never left on bare floor
      const side = alliance === 'blue' ? 1 : -1;
      byNear[2].pos = { x: byNear[2].pos.x + 3 * side, y: byNear[2].pos.y + 2 };
      const nudged = capture.target?.(w, 0) ?? null;
      const nudgedOk = holds(nudged, byNear.slice(2));
      byNear[2].pos = { x: byNear[2].pos.x, y: byNear[2].pos.y + 20 * side };
      byNear[3].pos = { x: byNear[3].pos.x, y: byNear[3].pos.y - 20 * side };
      const empty = capture.target?.(w, 0) ?? null;
      check(
        `target: ...a pollen nudged along the lane stays marked, and with the lane empty the marker is the nearest loose POLLEN (${alliance})`,
        nudgedOk && on(empty, nearest(w, r)),
        `${show(nudged)} then ${show(empty)}`,
      );
      const w2 = tutorialWorld(alliance, BB_DEFAULT_SPEC, '2d');
      shoot.stage?.(w2, 0);
      const r2 = w2.robots[0]!;
      const loaded = shoot.target?.(w2, 0) ?? null;
      const hadPollen = heldPollen(w2);
      // run the hopper dry by launching it: the real way it empties
      for (let t = 0; t < 600 && heldPollen(w2) > 0; t++) biobuzzStep(w2, SIM_DT, new Map([[0, cmd({ fire: true })]]));
      const flying = w2.balls.some((b) => b.state.kind === 'flight');
      const during = shoot.target?.(w2, 0) ?? null;
      const duringLine = shoot.coach?.(w2, 0, touch) ?? null;
      check(
        `target: with the hopper dry and shots still in the air the marker stays on the shooting spot, and nobody is sent for more (${alliance})`,
        flying && during?.kind === 'spot' && during.label === 'Shoot from here' && (duringLine === null || /^Drive to the marker first/.test(hintText(duringLine))),
        `in the air ${flying}; ${show(during)}; ${duringLine ? hintText(duringLine) : 'silent'}`,
      );
      check(`touch cue: SHOOT does not pulse on an empty hopper, and does on a full one (${alliance})`, shoot.cueIdle?.(w2, 0) === true && shoot.cueIdle?.(tutorialWorld(alliance, BB_DEFAULT_SPEC, '2d'), 0) === false);
      // every one of them down and swallowed or not, nothing has tipped: take the cell's pollen away
      // (down means on the floor: one at rest up on the hive frame is not marked, `FLOOR_Z`)
      for (const b of w2.balls)
        if (b.state.kind === 'flight') {
          b.state = { kind: 'ground' };
          b.z = 0;
        }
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
    // ── A TANK WHOSE INTAKES ARE ON ITS SIDES COLLECTS THE ROW BY DRIVING PAST IT ──
    // Staged mouth-first like every other build, forward ran it along the wall into the garden, and
    // the coach told it to turn to face a row it takes sideways.
    const collect = bbStep('capture');
    for (const alliance of ['blue', 'red'] as const) {
      for (const physics of ['2d', '3d'] as const) {
        for (const [length, width] of [[18, 18], [15, 15]]) {
          for (const speed of [1, 0.6]) {
            const spec = coerceSpec({ ...BB_DEFAULT_SPEC, drivetrain: 'tank', intakeMount: 'side', length, width } as RobotSpec, BB_DEFAULT_SPEC, 'biobuzz');
            const w = tutorialWorld(alliance, spec, physics);
            const runner = new TutorialRunner(BIOBUZZ_TUTORIAL, spec);
            while (runner.step && runner.step.id !== 'capture') runner.advance(true);
            runner.stage(w, 0);
            let said = 0;
            let t = 0;
            for (; t < 300 && !collect.done(w, 0); t++) {
              biobuzzStep(w, SIM_DT, new Map([[0, cmd({ driveY: speed, leftDrive: speed, rightDrive: speed, intake: true })]]));
              if (collect.coach?.(w, 0, touch)) said++;
            }
            check(
              `collect: a tank with side intakes takes all four by driving straight ahead, and is never told to turn (${alliance}, ${physics}, ${length}x${width}, speed ${speed})`,
              runner.step?.id === 'capture' && collect.done(w, 0) && said === 0,
              `held ${heldPollen(w)} after ${secs(t)}, coach on ${said} ticks`,
            );
          }
        }
      }
    }
  }
  {
    // ── ...AND ITS MARKER IS THE LANE IT DRIVES, NOT THE ROW ──
    // The lane was the row's, as it is for a build that drives over the pollen: the dots ran from the
    // robot into the row, 17 degrees off its nose, over "Drive over the yellow balls". A driver that
    // goes where the marker is rammed the row inside a second and then chased four pollen about the
    // field with a band an inch wide (3D: 8 of 32 scripted lessons still collecting at 90 s).
    const collect = bbStep('capture');
    const said = (c: TutorialHintCtx, spec: RobotSpec): string => hintText(new TutorialRunner(BIOBUZZ_TUTORIAL, spec).steps.find((s) => s.id === 'capture')!.hint(c, spec));
    const show = (t: TutorialTarget | null): string => (t === null ? 'null' : t.kind === 'spot' ? `${t.label}@${t.x.toFixed(1)},${t.y.toFixed(1)}` : `${t.label}[${t.x0.toFixed(1)}..${t.x1.toFixed(1)}, ${t.y0.toFixed(1)}..${t.y1.toFixed(1)}]`);
    for (const alliance of ['blue', 'red'] as const) {
      for (const [length, width] of [[18, 18], [15, 17], [14, 14]]) {
        const spec = coerceSpec({ ...BB_DEFAULT_SPEC, drivetrain: 'tank', intakeMount: 'side', length, width } as RobotSpec, BB_DEFAULT_SPEC, 'biobuzz');
        const w = tutorialWorld(alliance, spec, '2d');
        collect.stage?.(w, 0);
        const r = w.robots[0]!;
        const t = collect.target?.(w, 0) ?? null;
        const c = t ? centreOf(t) : { x: 0, y: 0 };
        // how far off the robot's nose the dotted lead leaves it, and how far to its side the lane's middle is
        const off = Math.abs(wrapAngle(Math.atan2(c.y - r.pos.y, c.x - r.pos.x) - r.heading));
        const row = w.balls.filter((b) => b.state.kind === 'ground' && bbKindOf(b) === 'pollen' && Math.abs(b.pos.y - r.pos.y) < 16 && Math.abs(b.pos.x - r.pos.x) < 60);
        const f = bbFootprint(spec);
        const inLane = t?.kind === 'zone' && row.every((b) => b.pos.x > t.x0 && b.pos.x < t.x1 && b.pos.y - 1.4 > t.y0 && b.pos.y + 1.4 < t.y1);
        const fits = t?.kind === 'zone' && r.pos.y - f.half > t.y0 && r.pos.y + f.half < t.y1;
        check(
          `collect (${alliance}, ${length}x${width}): a tank with side intakes has its marker straight ahead, the robot and the row both inside it`,
          t?.kind === 'zone' && t.lane === true && t.label === 'Pollen' && off < (1 * Math.PI) / 180 && row.length === 4 && inLane && fits && !t.via,
          `${show(t)}; robot ${r.pos.x.toFixed(1)},${r.pos.y.toFixed(1)}; lead ${((off * 180) / Math.PI).toFixed(1)} degrees off its nose; ${row.length} pollen beside it, in the lane ${inLane}, robot in the lane ${fits}`,
        );
      }
      for (const physics of ['2d', '3d'] as const) {
        for (const speed of [1, 0.6]) {
          // the lane's own kind of driver: it turns its nose to the middle of the marker and drives there
          const spec = coerceSpec({ ...BB_DEFAULT_SPEC, drivetrain: 'tank', intakeMount: 'side' } as RobotSpec, BB_DEFAULT_SPEC, 'biobuzz');
          const w = tutorialWorld(alliance, spec, physics);
          const runner = new TutorialRunner(BIOBUZZ_TUTORIAL, spec);
          while (runner.step && runner.step.id !== 'capture') runner.advance(true);
          runner.stage(w, 0);
          const r = w.robots[0]!;
          let t = 0;
          let line = 0;
          for (; t < 300 && !collect.done(w, 0); t++) {
            const m = collect.target?.(w, 0) ?? null;
            const c = m ? centreOf(m) : r.pos;
            const err = hyp(c.x - r.pos.x, c.y - r.pos.y) > 6 ? wrapAngle(Math.atan2(c.y - r.pos.y, c.x - r.pos.x) - r.heading) : 0;
            const drive = cmd({ driveY: speed, rotate: Math.max(-1, Math.min(1, err * 2)), intake: true });
            resolveTankSides(drive, 'normal', false);
            biobuzzStep(w, SIM_DT, new Map([[0, drive]]));
            if (collect.coach?.(w, 0, touch)) line++;
          }
          check(
            `collect: a tank with side intakes that steers at the middle of its marker takes all four (${alliance}, ${physics}, speed ${speed})`,
            collect.done(w, 0) && line === 0,
            `held ${heldPollen(w)} after ${secs(t)}, coach on ${line} ticks, robot at ${r.pos.x.toFixed(1)},${r.pos.y.toFixed(1)}`,
          );
        }
      }
    }
    // the card: it cannot "drive over" a pollen, and with those words the row was rammed
    const tankSide = coerceSpec({ ...BB_DEFAULT_SPEC, drivetrain: 'tank', intakeMount: 'side' } as RobotSpec, BB_DEFAULT_SPEC, 'biobuzz');
    const strafes = coerceSpec({ ...BB_DEFAULT_SPEC, intakeMount: 'side' } as RobotSpec, BB_DEFAULT_SPEC, 'biobuzz');
    const tankFront = coerceSpec({ ...BB_DEFAULT_SPEC, drivetrain: 'tank' } as RobotSpec, BB_DEFAULT_SPEC, 'biobuzz');
    const devices = [kb, pad, touch].flatMap((c) => [{ ...c, tank: 'arcade' as const, autoIntake: true }, { ...c, tank: 'arcade' as const, autoIntake: false }]);
    const passes = devices.map((c) => said(c, tankSide));
    const others = [BB_DEFAULT_SPEC, strafes, tankFront].flatMap((spec) => devices.map((c) => said(c, spec)));
    check(
      'collect: the card tells a tank with side intakes to drive straight ahead, close past the yellow balls, and every other build to drive over them',
      passes.every((l) => /^Drive straight ahead, close past the yellow balls[ .]/.test(l) && !/over/.test(l) && words(l) <= 16 && l.length <= 88 && l.endsWith('.')) &&
        others.every((l) => /^Drive over the yellow balls[ .]/.test(l)) &&
        /^Drive over the yellow balls/.test(hintText(collect.hint(touch))),
      `${passes.join(' | ')} || ${others[0]} || ${hintText(collect.hint(touch))}`,
    );
    // ...AND THE CARD GETS IT FROM THE RUNNER (`TutorialRunner.view` hands the step the robot). The check above asks
    // the step itself, so it passed with the runner still calling `hint(ctx)` and the card saying "Drive over".
    // The rule block for every hint asks with no robot either, so this line's copy rules are held here.
    const card = (spec: RobotSpec, c: TutorialHintCtx): Hint => {
      const runner = new TutorialRunner(BIOBUZZ_TUTORIAL, spec);
      while (runner.step && runner.step.id !== 'capture') runner.advance(true);
      const w = tutorialWorld('blue', spec, '2d');
      runner.stage(w, 0);
      return runner.view(c, w, 0).hint;
    };
    const shown = devices.map((c) => card(tankSide, c));
    const lines = shown.map((h) => hintText(h));
    const prose = shown.map((h) => h.filter((p): p is string => typeof p === 'string').join(' '));
    check(
      'collect: the card on screen shows a tank with side intakes that line, through the runner, and it keeps the copy rules on every device',
      lines.every((l, i) => /^Drive straight ahead, close past the yellow balls[ .]/.test(l) && l === passes[i] && !/\s\.|\.\.|\s{2,}|\s$|'|[—–]| - /.test(l)) &&
        prose.every((p) => !/[A-Z]{3,}/.test(p)) &&
        [BB_DEFAULT_SPEC, strafes, tankFront].every((spec) => devices.every((c) => /^Drive over the yellow balls[ .]/.test(hintText(card(spec, c))))),
      lines.join(' | '),
    );
  }
  {
    // ── ...AND ONCE IT HAS MISSED, ITS CARD NAMES THE FAST WAY BACK: RESET, AND THEN STRAIGHT AHEAD ──
    // One touch of the turn control loses the pass, and the pollen then have to be taken one at a time through a
    // band an inch wide. Every long lesson this build still had was in that. Reset step lays the row again with
    // the robot beside it, and forward only takes it in 0.8 to 2.6 s.
    const said = (h: Hint | null | undefined): string => (h ? hintText(h) : '');
    const sideTank = (kind: string, length = 15, width = 17): RobotSpec =>
      coerceSpec({ ...BB_DEFAULT_SPEC, drivetrain: 'tank', intakeMount: 'side', length, width, bbMech: { ...BB_DEFAULT_SPEC.bbMech!, intake: { kind } } } as RobotSpec, BB_DEFAULT_SPEC, 'biobuzz');
    const sweeper = sideTank('sweeper');
    const openAt = (spec: RobotSpec, id: string, w: World): TutorialRunner => {
      const run = new TutorialRunner(BIOBUZZ_TUTORIAL, spec);
      while (run.step && run.step.id !== id) run.advance(true);
      run.stage(w, 0);
      return run;
    };
    const drive = (y: number, turn = 0, fire = false): RobotCommand => {
      const c = cmd({ driveY: y, rotate: turn, intake: true, fire });
      resolveTankSides(c, 'normal', false);
      return c;
    };
    /** the collect step with the pass lost: the robot is past the row and has taken none of it */
    const missed = (spec: RobotSpec, alliance: Alliance): { w: World; run: TutorialRunner } => {
      const w = tutorialWorld(alliance, spec, '2d');
      const run = openAt(spec, 'capture', w);
      const side = alliance === 'blue' ? 1 : -1;
      w.robots[0]!.pos = { x: 15 * side, y: 20 * side };
      return { w, run };
    };
    /** the card, read on every tick: when its own line first comes up, and what the hint under it was */
    const firstLine = (run: TutorialRunner, w: World, c: TutorialHintCtx): { at: number; line: string; hint: string } => {
      for (let t = 1; t <= 600; t++) {
        run.tick(w, 0);
        const v = run.view(c, w, 0);
        if (v.coach) return { at: t * SIM_DT, line: said(v.coach), hint: hintText(v.hint) };
      }
      return { at: Infinity, line: '', hint: '' };
    };
    const arcade = { tank: 'arcade' as const };
    const reb = cloneBindings(DEFAULT_BINDINGS);
    reb.keys.restart = ['t'];
    const unbound = cloneBindings(DEFAULT_BINDINGS);
    unbound.keys.restart = [];
    const key = control(kb, 'restart', 'restart').key;
    const button = control(pad, 'restart', 'restart').key;
    const LINE = 'Your intakes are on your sides. Drive close past the pollen, or ';
    const DRY = 'Out of pollen. Drive close past more, or ';
    /** the house copy rules for a line: sentences, 16 words, no dash, two lines of a phone's bar (88), and 80 where the pad is the screen's own */
    const fits = (l: string, onTouch: boolean): boolean => /^[A-Z]/.test(l) && l.endsWith('.') && words(l) <= 16 && l.length <= (onTouch ? 80 : 88) && !/[—–]| - |'|\s\.|\.\.|\s{2,}/.test(l);

    // THE WORDS, by the player's own control: a key, a key they moved, no key at all, a pad, a touch screen
    for (const alliance of ['blue', 'red'] as const) {
      const { w, run } = missed(sweeper, alliance);
      for (let t = 0; t < 300; t++) run.tick(w, 0);
      const devices: TutorialHintCtx[] = [kb, { ...kb, bindings: reb }, { ...kb, bindings: unbound }, pad, touch].map((c) => ({ ...c, ...arcade }));
      const cards = devices.map((c) => run.view(c, w, 0).coach);
      const lines = cards.map(said);
      // the control is a keycap of its own and never part of the prose
      const caps = cards.map((h) => (h ?? []).filter((p) => typeof p !== 'string').map((p) => (typeof p === 'string' ? p : p.key)).join());
      const prose = cards.map((h) => (h ?? []).filter((p): p is string => typeof p === 'string').join(' '));
      // ...AND IT DOES NOT COME AND GO: the robot wanders about the field after its miss, and the card is read on every tick
      const r = w.robots[0]!;
      const side = alliance === 'blue' ? 1 : -1;
      const seen = new Set<string>();
      for (let t = 0; t < 360; t++) {
        r.pos = { x: (15 + 30 * Math.sin(t * 0.05)) * side, y: (20 + 25 * Math.cos(t * 0.031)) * side };
        r.heading = wrapAngle(t * 0.07);
        run.tick(w, 0);
        seen.add(said(run.view(devices[0], w, 0).coach));
      }
      check(
        `collect (${alliance}): a tank with side intakes that has missed is told the fast way back, Reset, by its own control on a keyboard, a pad and a touch screen, in one line that stays`,
        lines[0] === `${LINE}press ${key} to reset.` && lines[1] === `${LINE}press T to reset.` && lines[2] === `${LINE}use Reset step.` && lines[3] === `${LINE}press ${button} to reset.` && lines[4] === `${LINE}use Reset step.` &&
          caps.join('|') === `${key}|T||${button}|` && prose.every((p) => !/[A-Z]{3,}/.test(p)) && lines.every((l, i) => fits(l, i === 4)) && seen.size === 1 && seen.has(lines[0]) && run.target(w, 0)?.kind === 'spot',
        `${lines.join(' | ')} (${lines.map((l) => `${words(l)} words, ${l.length}`).join('; ')}); wandering: ${seen.size} line(s)`,
      );
    }

    // THE HINT FIRST: the line takes its place, and a pass can be lost half a second in. Three words a second
    {
      const waits: string[] = [];
      let ok = true;
      for (const dev of [kb, pad, touch])
        for (const autoIntake of [true, false]) {
          const { w, run } = missed(sweeper, 'blue');
          const c = { ...dev, ...arcade, autoIntake };
          const before = run.view(c, w, 0);
          const first = firstLine(run, w, c);
          const read = words(hintText(before.hint)) / 3;
          if (before.coach !== null || !(first.at >= read) || first.at > 5 || !first.line.startsWith(LINE) || first.hint !== hintText(before.hint)) ok = false;
          waits.push(`${words(hintText(before.hint))} words, line at ${first.at.toFixed(2)} s`);
        }
      check('collect: that line leaves the hint its reading time first (three words a second) on every device, and is up inside 5 s', ok, waits.join('; '));
    }

    // RESET IS NAMED ONLY WHERE A STRAIGHT PASS TAKES THE WHOLE ROW. Side rollers under 3D physics leave one behind
    // in about half of them however straight the robot is driven: named there, a player who did everything right
    // would reset for good.
    {
      const out: string[] = [];
      let ok = true;
      for (const kind of ['sweeper', 'ramp', 'siderollers']) {
        let left = 0;
        let runs = 0;
        for (const physics of ['2d', '3d'] as const)
          for (const [length, width] of [[15, 17], [14, 14], [18, 18]])
            for (const stick of [1, 0.6]) {
              const spec = sideTank(kind, length, width);
              const w = tutorialWorld('blue', spec, physics);
              const run = openAt(spec, 'capture', w);
              for (let t = 0; t < 240 && run.phase === 'active'; t++) {
                biobuzzStep(w, SIM_DT, new Map([[0, drive(stick)]]));
                run.tick(w, 0);
              }
              runs++;
              if (run.phase === 'active') left++;
            }
        const { w, run } = missed(sideTank(kind), 'blue');
        for (let t = 0; t < 300; t++) run.tick(w, 0);
        const line = said(run.view({ ...kb, ...arcade }, w, 0).coach);
        const names = /reset\.$/.test(line);
        if (names !== (left === 0) || !line.startsWith('Your intakes are on your sides. Drive close past the pollen, ') || (!names && line !== 'Your intakes are on your sides. Drive close past the pollen, not at it.')) ok = false;
        out.push(`${kind}: ${left} of ${runs} straight passes left one behind, line "${line}"`);
      }
      check('collect: the line names Reset for exactly the side intakes whose straight pass takes the whole row (a sweeper and a ramp; not side rollers, which leave one behind under 3D physics)', ok && /siderollers: [1-9]/.test(out[2]), out.join('; '));
    }

    // ...AND IT IS THE FAST WAY BACK: a player who turned on the first pass, read the card, used Reset and then
    // only pushed forward. And one who is doing fine never sees the line, however slowly they drive
    for (const alliance of ['blue', 'red'] as const)
      for (const physics of ['2d', '3d'] as const) {
        let w = tutorialWorld(alliance, sweeper, physics);
        const run = openAt(sweeper, 'capture', w);
        const c = { ...kb, ...arcade };
        let told = -1;
        let pressed = -1;
        let back = -1;
        let lost = 0;
        let k = 0;
        for (; k < 1500 && run.phase !== 'success'; k++) {
          const line = run.phase === 'active' ? said(run.view(c, w, 0).coach) : '';
          if (told < 0 && /or press \S+ to reset\.$/.test(line)) {
            told = k;
            lost = heldPollen(w);
          }
          // two seconds to read it, then the key
          if (told >= 0 && pressed < 0 && k - told >= 120) {
            run.reset();
            pressed = k;
          }
          // forward with the turn control touched for 8 ticks, then hands off; after the Reset, forward and nothing else
          const input = back >= 0 ? drive(0.7) : k < 90 ? drive(1, k >= 9 && k < 17 ? 1 : 0) : cmd({});
          biobuzzStep(w, SIM_DT, new Map([[0, input]]));
          if (run.tick(w, 0) === 'replay') {
            run.replay();
            w = tutorialWorld(alliance, sweeper, physics);
            run.stage(w, 0);
            back = k;
          }
        }
        check(
          `collect (${alliance}, ${physics}): a tank with side intakes that turned on its pass, then did what the card says (Reset, forward only), has all four inside 3 s of the row coming back`,
          told >= 0 && lost < 4 && back > pressed && run.phase === 'success' && heldPollen(w) === 4 && (k - back) * SIM_DT <= 3 && k * SIM_DT <= 12,
          `held ${lost} of 4 when told at ${secs(told)}, Reset at ${secs(pressed)}, row back at ${secs(back)}, done ${run.phase === 'success' ? secs(k - back) + ' later' : 'never'} (${heldPollen(w)} held)`,
        );
      }
    {
      const slow: string[] = [];
      let ok = true;
      for (const physics of ['2d', '3d'] as const)
        for (const stick of [0.2, 0.3, 1]) {
          const w = tutorialWorld('blue', sweeper, physics);
          const run = openAt(sweeper, 'capture', w);
          let spoke = 0;
          let t = 0;
          for (; t < 600 && run.phase === 'active'; t++) {
            biobuzzStep(w, SIM_DT, new Map([[0, drive(stick)]]));
            run.tick(w, 0);
            if (run.phase === 'active' && run.view({ ...kb, ...arcade }, w, 0).coach) spoke++;
          }
          if (run.phase === 'active' || spoke > 0) ok = false;
          slow.push(`${physics} stick ${stick}: ${secs(t)}, line on ${spoke} ticks`);
        }
      check('collect: a tank with side intakes that drives straight is done before the line could speak, at any stick from 0.2 up, and is never shown it', ok, slow.join('; '));
    }

    // THE SHOOT STEP: short of pollen there, this build is sent to take single pollen in passing, the same inch.
    // Reset hands it its four back with the shooting spot straight ahead
    for (const alliance of ['blue', 'red'] as const) {
      const lines: string[] = [];
      for (const [kind, keep] of [['sweeper', 0], ['sweeper', 1], ['siderollers', 0]] as const) {
        const spec = sideTank(kind);
        const w = tutorialWorld(alliance, spec, '2d');
        const run = openAt(spec, 'shoot', w);
        const r = w.robots[0]!;
        // shot away: all of it, or all but one (the cell asks for three)
        const held = w.balls.filter((b) => b.state.kind === 'held' && b.state.robot === 0);
        for (const b of held.slice(keep)) b.state = { kind: 'stock', alliance };
        r.hopper.length = keep;
        for (let t = 0; t < 120; t++) run.tick(w, 0);
        for (const c of [kb, pad, touch]) lines.push(said(run.view({ ...c, ...arcade }, w, 0).coach));
      }
      const want = (lead: string): string[] => [`${lead}press ${key} to reset.`, `${lead}press ${button} to reset.`, `${lead}use Reset step.`];
      check(
        `shoot (${alliance}): a tank with side intakes that is out of pollen, or short of it, is told Reset by its own control, whatever its intake`,
        lines.join('|') === [...want(DRY), ...want(LINE), ...want(DRY)].join('|') && lines.every((l, i) => fits(l, i % 3 === 2)),
        lines.map((l) => `${l} (${words(l)}, ${l.length})`).join(' | '),
      );
      for (const physics of ['2d', '3d'] as const) {
        // what Reset stages, and a player who then drives forward only and shoots on the marker
        const w = tutorialWorld(alliance, sweeper, physics);
        const run = openAt(sweeper, 'shoot', w);
        const r = w.robots[0]!;
        const t0 = run.target(w, 0);
        const spot = t0 ? centreOf(t0) : { x: 0, y: 0 };
        const full = heldPollen(w);
        const off = Math.abs(wrapAngle(Math.atan2(spot.y - r.pos.y, spot.x - r.pos.x) - r.heading));
        const far = hyp(spot.x - r.pos.x, spot.y - r.pos.y);
        let k = 0;
        let spoke = 0;
        for (; k < 900 && run.phase === 'active'; k++) {
          const there = hyp(spot.x - r.pos.x, spot.y - r.pos.y) < 4;
          biobuzzStep(w, SIM_DT, new Map([[0, there ? drive(0, 0, true) : drive(0.6)]]));
          run.tick(w, 0);
          if (run.phase === 'active' && /reset/i.test(said(run.view({ ...kb, ...arcade }, w, 0).coach))) spoke++;
        }
        check(
          `shoot (${alliance}, ${physics}): Reset hands a tank with side intakes a full hopper with the shooting spot straight ahead, and forward and fire from there tips the hive inside 8 s with no line about Reset`,
          full === bbHopperCap(sweeper) && full >= 4 && t0?.label === 'Shoot from here' && off < (3 * Math.PI) / 180 && far < 40 && run.phase === 'success' && k * SIM_DT <= 8 && spoke === 0,
          `${full} held, spot ${far.toFixed(1)} in ahead and ${((off * 180) / Math.PI).toFixed(1)} degrees off the nose; ${run.phase === 'success' ? `tipped at ${secs(k)}` : 'not tipped'}, Reset named on ${spoke} ticks`,
        );
      }
    }
  }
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
    const capture = BIOBUZZ_TUTORIAL.steps.find((s) => s.id === 'capture')!;
    capture.stage?.(w, 0);
    const p = capture.progress?.(w, 0);
    check(`stage: the collect step’s world opens with the tally at 0 of a full hopper (${FULL})`, p?.have === 0 && p?.need === FULL, JSON.stringify(p));
    // ONE MORE THAN THE TIP NEEDS. It asked for 3, which is what the tip needs, and under 3D physics
    // one of the three missed the cell from a fifth of the shoot ring, its centre included.
    check('stage: the collect step asks for more POLLEN than the staged cell needs to tip, so a shot may miss', FULL > 3, String(FULL));
    check('stage: the collect step’s title names no number (the tally beside it does, and a small hopper’s is not four)', !/\d/.test(capture.title), capture.title);
  }

  // ═══════════════════════════════════════════════════════════════════════════
  section('BIOBUZZ content: builds that are not the default');
  // ═══════════════════════════════════════════════════════════════════════════
  {
    const mk = (over: Partial<RobotSpec>): RobotSpec => coerceSpec({ ...BB_DEFAULT_SPEC, ...over } as RobotSpec, BB_DEFAULT_SPEC, 'biobuzz');
    const stepOf = (id: string): TutorialStep => BIOBUZZ_TUTORIAL.steps.find((s) => s.id === id)!;
    /** a fresh tutorial world with `id` staged on it, as `TutorialRunner.stage` does */
    const staged = (id: string, alliance: Alliance, spec: RobotSpec, physics: Physics, assists: Partial<RobotSetup['assists']> = {}): World => {
      const w = createBiobuzzWorld('free', 20260918, [{ ...tutorialSetup(alliance, spec), assists: { ...tutorialSetup(alliance, spec).assists, ...assists } }], undefined, physics);
      BIOBUZZ_TUTORIAL.seedWorld?.(w, 0);
      stepOf(id).stage?.(w, 0);
      return w;
    };
    const loose = (w: World): Map<number, { x: number; y: number }> => new Map(w.balls.filter((b) => b.state.kind === 'ground').map((b) => [b.id, { ...b.pos }]));

    {
      // ── THE SHOOT RING IS A PLACE THIS BUILD CAN SCORE FROM, ALL OF IT ──
      // "Stop on the marker" is all the card says, so the centre and eight points of the rim of the
      // ring the step DRAWS for a build must each tip the hive with the hopper the lesson fills.
      // Measured before this: with the 3 the collect step used to ask for, the default build missed
      // from the ring's centre under 3D; a dumper fired nothing from the outer half of a launcher's
      // ring; the kit robot's fixed launcher fell short from its outermost point.
      const ringBuilds: { name: string; spec: RobotSpec }[] = [
        { name: 'default', spec: BB_DEFAULT_SPEC },
        ...BB_PRESETS.map((s) => ({ name: s.name ?? 'preset', spec: coerceSpec(s, BB_DEFAULT_SPEC, 'biobuzz') })),
        ...(['back', 'front', 'left'] as const).map((mount) => ({ name: `dumper-${mount}`, spec: mk({ bbMech: { launcher: { kind: 'dumper', mount, hoodDeg: 45 }, lift: null } }) })),
        ...(['back', 'front', 'left'] as const).map((mount) => ({ name: `fixed-${mount}`, spec: mk({ bbMech: { launcher: { kind: 'fixed', mount, hoodDeg: 68 }, lift: null } }) })),
      ];
      const kinds = new Set(ringBuilds.map((b) => bbLauncherOf(b.spec, 0).kind));
      check('shoot ring: the builds tried cover every launcher kind', ['turret', 'twinturret', 'dumper', 'fixed'].every((k) => kinds.has(k as never)), [...kinds].join(','));
      const shoot = stepOf('shoot');
      for (const physics of ['2d', '3d'] as const) {
        const bad: string[] = [];
        let trials = 0;
        for (const b of ringBuilds) {
          for (let i = 0; i < 9; i++) {
            const w = staged('shoot', 'blue', b.spec, physics);
            const t = shoot.target?.(w, 0);
            const r = w.robots[0]!;
            if (!t || t.kind !== 'spot') {
              bad.push(`${b.name}: no ring`);
              break;
            }
            const a = ((i - 1) * Math.PI) / 4;
            r.pos = i === 0 ? { x: t.x, y: t.y } : { x: t.x + t.r * Math.cos(a), y: t.y + t.r * Math.sin(a) };
            const base = shoot.baseline?.(w, 0) ?? 0;
            let tipped = false;
            for (let k = 0; k < 720 && !tipped; k++) {
              bbStepWorld(w, cmd({ fire: true }));
              tipped = shoot.done(w, 0, base);
            }
            trials++;
            if (!tipped) bad.push(`${b.name} p${i} (${heldPollen(w)} left)`);
          }
        }
        check(`shoot ring (${physics}): every launcher kind tips the hive from the centre and eight rim points of its own ring, with the hopper the lesson fills (${trials} trials)`, bad.length === 0, bad.join('; '));
      }
      const rings = ringBuilds.map((b) => {
        const w = staged('shoot', 'blue', b.spec, '2d');
        const t = shoot.target?.(w, 0);
        return { kind: bbLauncherOf(b.spec, 0).kind, r: t && t.kind === 'spot' ? t.r : -1 };
      });
      const rOf = (k: string): number[] => [...new Set(rings.filter((x) => x.kind === k).map((x) => x.r))];
      check('shoot ring: a dumper’s and a fixed launcher’s are tighter than a turret’s, and one size per kind', rOf('dumper').length === 1 && rOf('fixed').length === 1 && rOf('turret').length === 1 && rOf('dumper')[0] < rOf('fixed')[0] && rOf('fixed')[0] < rOf('turret')[0], JSON.stringify({ dumper: rOf('dumper'), fixed: rOf('fixed'), turret: rOf('turret') }));
    }

    {
      // ── THE FIELD IS TIDIED BEFORE ANY STEP STAGES ON IT (`tidyField`) ──
      // A one-robot world stages the opposing alliance's two no-shows on the SAME four points of its
      // loading zone, the far end of the lesson's lane: eight pollen burst apart at tick 0 of every
      // world (12 in under 2D, 17 under 3D), and a robot that held forward past the first marker
      // reached them and left the DRIVING step with a loaded hopper.
      for (const physics of ['2d', '3d'] as const) {
        for (const alliance of ['blue', 'red'] as const) {
          const worst: string[] = [];
          for (const id of LESSON) {
            const w = staged(id, alliance, BB_DEFAULT_SPEC, physics);
            const at = loose(w);
            for (let t = 0; t < 120; t++) bbStepWorld(w, cmd({}));
            let far = 0;
            for (const [bid, q] of at) {
              const b = w.balls.find((x) => x.id === bid)!;
              if (b.state.kind === 'ground') far = Math.max(far, hyp(b.pos.x - q.x, b.pos.y - q.y));
            }
            if (far > 0.25) worst.push(`${id}: ${far.toFixed(2)} in`);
          }
          check(`tidy (${physics}, ${alliance}): no loose element ANYWHERE on the field moves in the first 2 s of any step’s world with no input`, worst.length === 0, worst.join('; '));
          // the driving step leaves nothing to collect ahead: forward held for 5 s, Auto-intake on
          const w = staged('drive', alliance, BB_DEFAULT_SPEC, physics, { autoIntake: true });
          for (let t = 0; t < 300; t++) bbStepWorld(w, cmd({ driveY: 1 }));
          check(`tidy (${physics}, ${alliance}): forward held for 5 s in the DRIVING step’s world, with Auto-intake on, ends with an empty hopper`, heldPollen(w) === 0, `${heldPollen(w)} held; robot ${w.robots[0]!.pos.x.toFixed(0)},${w.robots[0]!.pos.y.toFixed(0)}`);
        }
      }
      const w = tutorialWorld('blue', BB_DEFAULT_SPEC, '2d');
      const n0 = w.balls.length;
      BIOBUZZ_TUTORIAL.seedWorld?.(w, 0);
      const once = JSON.stringify(w.balls.map((b) => [b.id, b.state.kind, b.pos.x, b.pos.y]));
      const spots = w.balls.filter((b) => b.state.kind === 'ground').map((b) => `${b.pos.x.toFixed(1)},${b.pos.y.toFixed(1)}`);
      BIOBUZZ_TUTORIAL.seedWorld?.(w, 0);
      check('tidy: nothing is removed (world.balls conserved), no two loose elements share a point, and tidying twice changes nothing', w.balls.length === n0 && new Set(spots).size === spots.length && JSON.stringify(w.balls.map((b) => [b.id, b.state.kind, b.pos.x, b.pos.y])) === once, `${n0} → ${w.balls.length}; ${spots.length - new Set(spots).size} shared`);
    }

    {
      // ── A REAR INTAKE IS NOT STAGED THROUGH THE DRIVER'S WALL ──
      // The opening pose was typed (x = 60) and a rear intake reaches up to 12.5 in behind the
      // centre with the wall 10.7 behind: under 2D the solve pushed the robot out, and the first
      // thing the tutorial showed was the robot moving by itself (1.7 in in the first second).
      const rear = [
        { name: 'triangle intake on the back', spec: mk({ intake: 'triangle', intakeMount: 'back' } as Partial<RobotSpec>) },
        { name: '18 x 18 with a back intake', spec: mk({ length: 18, width: 18, intakeMount: 'back' } as Partial<RobotSpec>) },
        { name: 'vector intake front and back', spec: mk({ intake: 'vector', intakeMount: 'frontback' } as Partial<RobotSpec>) },
      ];
      const bad: string[] = [];
      for (const b of rear) {
        for (const physics of ['2d', '3d'] as const) {
          for (const alliance of ['blue', 'red'] as const) {
            const w = staged('drive', alliance, b.spec, physics);
            const r = w.robots[0]!;
            const p0 = { ...r.pos };
            const clear = 70.674 - Math.abs(p0.x) - bbFootprint(b.spec).rear;
            if (clear < 0) bad.push(`${b.name} ${alliance}: rear ${(-clear).toFixed(2)} in through the wall`);
            for (let t = 0; t < 60; t++) bbStepWorld(w, cmd({}));
            const moved = hyp(r.pos.x - p0.x, r.pos.y - p0.y);
            if (moved > 0.05) bad.push(`${b.name} ${physics} ${alliance}: moved ${moved.toFixed(2)} in`);
            if (stepOf('drive').done(w, 0)) bad.push(`${b.name} ${physics} ${alliance}: done by itself`);
          }
        }
      }
      check('stage: a build with a rear intake opens clear of the driver’s wall and does not move with no input (3 builds, both physics, both alliances)', bad.length === 0, bad.join('; '));
    }

    {
      // ── THE COLLECT STEP IS STAGED INTAKE-FIRST ──
      // Facing away from the driver is right for a front intake, the default and every preset. A
      // build with its intake on the back or a side was staged nose-first too: driving at the row
      // shoved all of it into the far wall and collected nothing. It is turned so the mouth leads.
      const builds = [
        { name: 'back intake', spec: mk({ intakeMount: 'back' } as Partial<RobotSpec>) },
        { name: 'side intakes', spec: mk({ intakeMount: 'side' } as Partial<RobotSpec>) },
        { name: 'triangle intake on the back', spec: mk({ intake: 'triangle', intakeMount: 'back' } as Partial<RobotSpec>) },
      ];
      const capture = stepOf('capture');
      for (const physics of ['2d', '3d'] as const) {
        const bad: string[] = [];
        for (const b of builds) {
          for (const alliance of ['blue', 'red'] as const) {
            // Field-centric, so "up the screen" is one stick direction whichever way the chassis faces
            const w = staged('capture', alliance, b.spec, physics, { fieldCentric: true, autoIntake: true });
            const need = capture.progress?.(w, 0)?.need ?? 0;
            let at = -1;
            for (let t = 0; t < 240 && at < 0; t++) {
              bbStepWorld(w, cmd({ driveY: 1 }));
              if (capture.done(w, 0)) at = t;
            }
            if (at < 0) bad.push(`${b.name} ${alliance}: ${heldPollen(w)} of ${need} after 4 s`);
          }
        }
        check(`collect (${physics}): a build with no front intake fills its hopper from the staged pose by driving up the screen at the row (3 builds, both alliances)`, bad.length === 0, bad.join('; '));
      }
      // and the default is exactly as it was: facing away
      const w = staged('capture', 'blue', BB_DEFAULT_SPEC, '2d');
      check('collect: a front-intake build is still staged facing away from the driver', Math.abs(Math.cos(w.robots[0]!.heading) + 1) < 1e-9, w.robots[0]!.heading.toFixed(3));
    }

    {
      // ── A HOPPER SMALLER THAN FOUR ──
      // The preloads it cannot hold are left loose at the start anchor, which is under the garden
      // step's pose: the robot opened on top of two pollen and shoved one aside. `tidyField` re-lays
      // them on the garden row. And the tally is the hopper's own.
      const bad: string[] = [];
      const needs: string[] = [];
      for (const n of [1, 2, 3]) {
        const spec = mk({ ballStorage: n } as Partial<RobotSpec>);
        const runner = new TutorialRunner(BIOBUZZ_TUTORIAL, spec);
        for (const step of runner.steps) {
          for (const alliance of ['blue', 'red'] as const) {
            const w = staged(step.id, alliance, spec, '2d');
            const r = w.robots[0]!;
            const f = bbFootprint(spec);
            const c = Math.cos(r.heading);
            const s = Math.sin(r.heading);
            for (const b of w.balls) {
              if (b.state.kind !== 'ground') continue;
              const dx = b.pos.x - r.pos.x;
              const dy = b.pos.y - r.pos.y;
              const lx = dx * c + dy * s;
              const ly = -dx * s + dy * c;
              if (lx < f.front + 1 && lx > -f.rear - 1 && Math.abs(ly) < f.half + 1) bad.push(`storage ${n} ${step.id} ${alliance}: #${b.id} under the robot`);
            }
            const at = loose(w);
            for (let t = 0; t < 30; t++) bbStepWorld(w, cmd({}));
            for (const [bid, q] of at) {
              const b = w.balls.find((x) => x.id === bid)!;
              if (b.state.kind === 'ground' && hyp(b.pos.x - q.x, b.pos.y - q.y) > 0.25) bad.push(`storage ${n} ${step.id} ${alliance}: #${bid} moved`);
            }
          }
        }
        const w = staged('capture', 'blue', spec, '2d');
        const p = stepOf('capture').progress?.(w, 0);
        needs.push(`${n}:${p?.have}/${p?.need}`);
        if (p?.need !== n || p?.have !== 0) bad.push(`storage ${n}: tally ${p?.have} / ${p?.need}`);
      }
      check('stage: with a hopper of 1, 2 or 3 no element lies under the robot or is shoved at tick 0 of any step, and the collect tally is the hopper’s own', bad.length === 0, bad.join('; ') || needs.join(' '));
    }

    {
      // ── THE 2D LABEL ──
      // Above the shape with the pointer over it, except a LANE: its far end is under the tutorial
      // card in the 2D view (seen in the real app: "Pollen" half hidden behind the card).
      for (const alliance of ['blue', 'red'] as const) {
        const { view, cam } = flatMarkerView(1440, 900, alliance, false, null, moduleFor('biobuzz').bounds);
        const bounds = (t: TutorialTarget): { x0: number; x1: number; y0: number; y1: number } => {
          const o = { x: 0, y: 0, visible: false };
          const xs: number[] = [];
          const ys: number[] = [];
          for (const [x, y] of t.kind === 'zone' ? [[t.x0 - zonePad(t), t.y0 - zonePad(t)], [t.x1 + zonePad(t), t.y1 + zonePad(t)]] : [[t.x - t.r, t.y - t.r], [t.x + t.r, t.y + t.r]]) {
            view.project(x, y, 0, o);
            xs.push(o.x);
            ys.push(o.y);
          }
          return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
        };
        const w = staged('capture', alliance, BB_DEFAULT_SPEC, '2d');
        const lane = stepOf('capture').target!(w, 0)!;
        const shot = markerShot(lane, null, view);
        const b = shot.labels[0].box;
        const z = bounds(lane);
        const right = (z.x0 + z.x1) / 2 >= 720;
        check(
          `marker 2D (${alliance}): the pollen lane’s label stands BESIDE it, level with its middle, on the side away from the field’s centre, inside the screen`,
          lane.kind === 'zone' && lane.lane === true && !shot.pointer && Math.abs(b.y + b.h / 2 - (z.y0 + z.y1) / 2) < 1 && (right ? b.x >= z.x1 : b.x + b.w <= z.x0) && b.x >= 0 && b.x + b.w <= 1440,
          JSON.stringify({ b, z }),
        );
        const above: string[] = [];
        for (const id of ['drive', 'garden', 'shoot', 'park']) {
          const t = stepOf(id).target?.(staged(id, alliance, BB_DEFAULT_SPEC, '2d'), 0);
          if (!t) {
            above.push(`${id}: no marker`);
            continue;
          }
          const q = markerShot(t, null, view);
          const at = q.labels[q.labels.length - 1].box;
          const k = bounds(t);
          // a shape taller than 60 in keeps its label inside it, at most 30 in above its middle
          const top = Math.max(k.y0, (k.y0 + k.y1) / 2 - 30 * cam.scale);
          if (at.y + at.h > top || !q.pointer || q.pointer.y <= at.y + at.h || q.pointer.y > top + 1) above.push(`${id}: ${JSON.stringify({ at, k, pointer: q.pointer })}`);
        }
        check(`marker 2D (${alliance}): every other marker’s label stands above it with the pointer between them`, above.length === 0, above.join('; '));
      }
    }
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
        const specBefore = JSON.stringify(decodeWorld(alliance, b.spec).robots[0]!.spec);
        const log = runLesson(dec, b.spec, () => decodeWorld(alliance, b.spec), decStepWorld, decPilot, true, 90);
        const w = log.world;
        const times = b.lesson.map((id) => `${id} ${log.activeTicks[id] === undefined ? 'never' : secs(log.activeTicks[id])}`).join(', ');
        check(`lesson ${tag}: every step latches, in order, and the tutorial finishes`, log.finished && log.latched.join() === b.lesson.join(), `latched ${log.latched.join(',') || 'none'}; ${times}; total ${secs(log.ticks)}`);
        check(`lesson ${tag}: NOTHING is rebuilt between steps, and finishing asks for no rebuild`, log.advances.length === b.lesson.length && log.rebuiltInto.length === 0 && log.advances.every((x) => !x.rebuild) && log.advances[log.advances.length - 1]?.more === false, log.advances.map((x) => `${x.more ? 'more' : 'end'}${x.rebuild ? '+REBUILD' : ''}`).join(' '));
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
      const log = runLesson(dec, DEFAULT_SPEC, () => decodeWorld('blue', DEFAULT_SPEC), decStepWorld, decPilot, false, 90);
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
      // ── DECODE: FORWARD IS UP THE SCREEN, AND NO MARKER LEADS INTO A FOUL ──
      // The driver stands at a SIDE wall, so "up the screen" is read off the camera's own angle. The
      // opponent's gate is on that wall too (a G417 MAJOR to touch): sent to the nearest artifact, a
      // rough player (30 degrees of wander, 15 in over) took it in half of all runs.
      const at = (id: string): TutorialStep => dec.steps.find((s) => s.id === id)!;
      /** put the robot somewhere, on a world nothing has stepped */
      const seat = (w: World, x: number, y: number, heading: number): RobotState => {
        const r = w.robots[0]!;
        r.pos = { x: r.alliance === 'blue' ? x : -x, y };
        r.heading = r.alliance === 'blue' ? heading : Math.PI - heading;
        return r;
      };
      for (const alliance of ['blue', 'red'] as const) {
        const up = rot({ x: 0, y: 1 }, -viewAngleOf(alliance));
        const side = alliance === 'blue' ? 1 : -1;
        const off: string[] = [];
        for (const b of builds) {
          for (const step of new TutorialRunner(dec, b.spec).steps) {
            const w = decodeWorld(alliance, b.spec);
            step.stage?.(w, 0);
            const r = w.robots[0]!;
            if (Math.cos(r.heading) * up.x + Math.sin(r.heading) * up.y < 0.999) off.push(`${step.id}/${b.name}`);
            if (step.id !== 'drive' && step.id !== 'intake') continue;
            const c = centreOf(step.target!(w, 0)!);
            const ahead = ((c.x - r.pos.x) * up.x + (c.y - r.pos.y) * up.y) / hyp(c.x - r.pos.x, c.y - r.pos.y);
            if (ahead < 0.9) off.push(`${step.id}/${b.name}: marker ${ahead.toFixed(2)} ahead`);
          }
        }
        check(`stage (decode, ${alliance}): every pose faces up the driver’s screen, with the first marker and the staged artifacts ahead`, off.length === 0, off.join('; '));

        // a new player's first push, any way at all, for over half a second and then hands off
        const billed: string[] = [];
        for (let k = 0; k < 16; k++) {
          const w = decodeWorld(alliance, DEFAULT_SPEC);
          at('drive').stage!(w, 0);
          const a = (k / 16) * Math.PI * 2;
          for (let t = 0; t < 96; t++) decStepWorld(w, cmd(t < 36 ? { driveX: Math.sin(a), driveY: Math.cos(a) } : {}));
          const f = w.match.fouls[alliance];
          if (f.minor + f.major > 0) billed.push(`${(a * 57.3).toFixed(0)} deg: ${f.minor}/${f.major}`);
        }
        check(`stage (decode, ${alliance}): from the opening pose, no direction held for 0.6 s bills a foul`, billed.length === 0, billed.join('; '));

        // emptied on the launch spot, the player is sent to the row beside base, not to the two by the gate
        const dry = decodeWorld(alliance, DEFAULT_SPEC);
        at('score').stage!(dry, 0);
        dry.robots[0]!.hopper.length = 0;
        dry.balls = dry.balls.filter((b) => b.state.kind !== 'held');
        const row = centreOf(at('intake').target!(dry, 0)!);
        check(`target (decode, ${alliance}): with every spike row down, the artifact marked is in the row beside base, away from the opponent’s gate`, row.y < -30, `${row.x.toFixed(1)},${row.y.toFixed(1)}`);
        // ...and one by the gate, when it is all there is, is led to from the open floor
        dry.balls = dry.balls.filter((b) => !(b.state.kind === 'ground' && b.pos.y < -20));
        seat(dry, 57, -30, Math.PI / 2);
        const gated = at('intake').target!(dry, 0)!;
        check(`target (decode, ${alliance}): an artifact by the gate is led to round the open floor, never up the wall`, gated.via?.length === 2 && gated.via.every((p) => Math.abs(p.x) < 30) && centreOf(gated).y > -20, JSON.stringify(gated));

        // ...but never one the robot can only take with its bumper on the gate's arm: a G417 MAJOR
        {
          const g = gateArmRect(alliance === 'blue' ? 'red' : 'blue');
          const gx = Math.sign(g.x0) * 60;
          const lone = dry.balls.find((b) => b.state.kind === 'ground')!;
          const beside: string[] = [];
          for (const y of [-8, 0, 9]) {
            const gw = decodeWorld(alliance, DEFAULT_SPEC);
            gw.robots[0]!.hopper.length = 0;
            gw.balls = [{ ...lone, pos: { x: gx, y } }];
            seat(gw, 20, y, alliance === 'blue' ? 0 : Math.PI);
            const marked = at('intake').target!(gw, 0);
            const line = hintText(at('intake').coach!(gw, 0, kb) ?? []);
            if (marked || !/^No artifacts left to pick up/.test(line)) beside.push(`y ${y}: ${JSON.stringify(marked)} ${line}`);
          }
          check(`target (decode, ${alliance}): an artifact beside the opponent’s gate is never marked, and alone it reads as none left`, beside.length === 0, beside.join('; '));

          // SCORE, emptied with nothing scored: facing away from the artifacts it says to turn, with the edge lit
          const sw = decodeWorld(alliance, DEFAULT_SPEC);
          at('score').stage!(sw, 0);
          sw.robots[0]!.hopper.length = 0;
          sw.balls = sw.balls.filter((b) => b.state.kind !== 'held');
          const said = [kb, pad, touch].map((c) => hintText(at('score').coach!(sw, 0, c) ?? []));
          const lit = at('score').target!(sw, 0)!;
          const c0 = centreOf(lit);
          sw.robots[0]!.heading = Math.atan2(c0.y - sw.robots[0]!.pos.y, c0.x - sw.robots[0]!.pos.x);
          const faced = hintText(at('score').coach!(sw, 0, kb) ?? []);
          const unlit = at('score').target!(sw, 0)!;
          check(
            `score (decode, ${alliance}): out of artifacts and facing away, it says to turn with the intake lit; facing them, to drive over them`,
            said.every((l) => /^Out of artifacts\. Turn the green side to more with /.test(l) && l.length <= 80) && (lit.edges?.length ?? 0) === 1 && /^Out of artifacts\. Drive over more/.test(faced) && !unlit.edges,
            `${said.join(' | ')} | ${faced}`,
          );
        }

        // the FULL robot's way home from beyond the spike rows: straight, it shoves a fourth artifact
        // (G408) or meets the gate; round the lead's corners it bills nothing
        const home = (follow: boolean): { minor: number; major: number; done: boolean; corners: number } => {
          const w = decodeWorld(alliance, DEFAULT_SPEC);
          const r = seat(w, 46, 26, Math.PI);
          const corners = at('return').target!(w, 0)!.via?.length ?? 0;
          let done = false;
          let leg = 0;
          const path = follow ? [...at('return').target!(w, 0)!.via!] : [];
          for (let t = 0; t < 900 && !done; t++) {
            const to = path[leg] ?? centreOf(at('return').target!(w, 0)!);
            if (path[leg] && hyp(to.x - r.pos.x, to.y - r.pos.y) < 5) leg++;
            decStepWorld(w, toward(r, to.x, to.y));
            done = at('return').done(w, 0);
          }
          const f = w.match.fouls[alliance];
          return { minor: f.minor, major: f.major, done, corners };
        };
        const round = home(true);
        const straight = home(false);
        check(
          `lead (decode, ${alliance}): a full robot is led round the loose artifacts to base with no foul, where the straight line bills one`,
          round.corners === 2 && round.done && round.minor + round.major === 0 && straight.minor + straight.major > 0,
          `round ${JSON.stringify(round)}; straight ${JSON.stringify(straight)}`,
        );
        const pushing = decodeWorld(alliance, DEFAULT_SPEC);
        const pr = seat(pushing, 28, -12.8, 0);
        pr.vel = { x: side * 40, y: 0 };
        const warn = at('return').coach?.(pushing, 0, touch) ?? null;
        // a world of its own: the warning stays up a moment after its cause (`WARN_S`)
        const leaving = decodeWorld(alliance, DEFAULT_SPEC);
        seat(leaving, 28, -12.8, 0).vel = { x: -side * 40, y: 0 };
        const away = at('return').coach?.(leaving, 0, touch) ?? null;
        check(`coach (decode, ${alliance}): a full robot heading into a loose artifact is told to go around it, and one driving away is not`, !!warn && /around loose artifacts/.test(hintText(warn)) && words(hintText(warn)) <= 18 && away === null, warn ? hintText(warn) : 'silent');

        // the intake step ends beside base: opening with a wheel in must not tick the step by itself
        const inb = decodeWorld(alliance, DEFAULT_SPEC);
        const ir = seat(inb, 45, -39, 0);
        const base0 = at('return').baseline!(inb, 0);
        const early = at('return').done(inb, 0, base0);
        const line = at('return').coach?.(inb, 0, kb) ?? null;
        ir.pos = { x: side * 33, y: -39 };
        check(`DECODE: a return step that opens with wheels already in base asks for the rest, and is done with all of them (${alliance})`, base0 > 0 && base0 < 4 && !early && !!line && at('return').done(inb, 0, base0), `${base0} wheels in at the start; ${line ? hintText(line) : 'silent'}`);

        // sent back to the launch zone, the player still sees which goal is theirs
        const outz = decodeWorld(alliance, DEFAULT_SPEC);
        at('score').stage!(outz, 0);
        seat(outz, 28, -20, Math.PI);
        const back = at('score').target!(outz, 0)!;
        const drv = at('drive').target!(outz, 0)!;
        check(`target (decode, ${alliance}): outside the launch zone with something to shoot, the player’s own goal is the second marker, and only then`, back.label === 'Launch zone' && back.aim?.label === 'Your goal' && Math.sign(back.aim.x) === -side && drv.aim === undefined, JSON.stringify(back.aim));
        const named = hintText(at('score').hint({ ...kb, alliance }));
        check(`hint (decode, ${alliance}): the score step says which goal is theirs, by colour`, named.includes(`the ${alliance} goal`) && words(named) <= 16, named);
      }

      const rc = [kb, pad, touch].map((c) => hintText(at('drive').hint({ ...c, fieldCentric: false })));
      const fc = [kb, pad, touch].map((c) => hintText(at('drive').hint({ ...c, fieldCentric: true })));
      check('hint (decode): the drive step says what forward means Robot-centric, and not Field-centric', rc.every((t) => t.endsWith('You drive the way your robot faces.') && words(t) <= 16 && t.length <= 80) && fc.every((t) => !/faces/.test(t)), rc.join(' | '));

      // the first turn of the lesson: named on the step's first frame, not two seconds into shoving
      const turnW = decodeWorld('blue', DEFAULT_SPEC);
      at('score').stage!(turnW, 0);
      turnW.robots[0]!.hopper.length = 0;
      turnW.balls = turnW.balls.filter((b) => b.state.kind !== 'held');
      const tr = new TutorialRunner(dec, DEFAULT_SPEC);
      tr.advance();
      tr.advance();
      const opening = tr.view(touch, turnW, 0).coach;
      check('DECODE: the intake step opens by naming the TURN control when the artifact is behind the robot', tr.step?.id === 'intake' && !!opening && hintText(opening).includes('TURN') && hintText(opening).length <= 80, opening ? hintText(opening) : 'silent');

      {
        // ── WHAT THE CARD SAYS TO THE BUILDS AND BINDINGS THAT ARE NOT THE DEFAULT ──
        // Park is a help in the return step: unbound, it took the whole instruction with it
        const parkless = cloneBindings(DEFAULT_BINDINGS);
        parkless.keys.park = [];
        const bare = hintText(at('return').hint({ ...kb, bindings: parkless }));
        check('hint (decode): with nothing bound to Park the return step still says what to do', bare === 'Get a wheel in the marked square.' && /slows you down/.test(hintText(at('return').hint(kb))), bare);

        // an ordinary arrival, read off the card on every tick: the "partly in base" line is for a step
        // that opened with a wheel in, and it used to flash through the settle
        const w = decodeWorld('blue', DEFAULT_SPEC);
        const run = new TutorialRunner(dec, DEFAULT_SPEC);
        while (run.step && run.step.id !== 'return') run.advance(true);
        run.stage(w, 0);
        let spoke = 0;
        let ticks = 0;
        for (; ticks < 600 && run.phase === 'active'; ticks++) {
          const r = w.robots[0]!;
          // straight down the clear lane, slowing as the first wheel goes in
          decStepWorld(w, r.pos.y > -24 ? toward(r, r.pos.x, -40, 0.6) : cmd({}));
          run.tick(w, 0);
          if (run.view(kb, w, 0).coach) spoke++;
        }
        check('return coach (decode): a robot that arrives with one end in base is never told it did it wrong', run.phase === 'success' && ticks > 36 && spoke === 0, `${spoke} ticks of ${ticks}, ${run.phase}`);
        const full = decodeWorld('blue', DEFAULT_SPEC);
        seat(full, 33, -39, Math.PI);
        const all = at('return').baseline!(full, 0);
        check('return coach (decode): opening with all four wheels in base, it does not call that partly in', all === 4 && (at('return').coach?.(full, 0, kb) ?? null) === null, `${all} wheels`);

        // a tank is nose-forward whatever the drive style, and has no strafe keys
        const TANK = coerceSpec({ ...DEFAULT_SPEC, drivetrain: 'tank' }, DEFAULT_SPEC, 'decode');
        const told = [kb, pad, touch].map((c) => hintText(at('drive').hint({ ...c, fieldCentric: true, tank: 'arcade' })));
        check(
          'drive hint (decode): a tank is told forward is its nose, Field-centric or not, with no strafe key named, and no other robot is',
          TANK.drivetrain === 'tank' && told.every((t) => t.endsWith('You drive the way your robot faces.') && words(t) <= 18 && t.length <= 82) && !/WASD/.test(told[0]) && !/robot faces/.test(hintText(at('drive').hint({ ...kb, fieldCentric: true }))),
          told.join(' | '),
        );

        // a set flywheel speed that cannot reach the goal: the line agrees with what the shots do
        const wheelOf = (rpm: number[]): RobotSpec => coerceSpec({ ...DEFAULT_SPEC, flywheel: { mode: 'presets', wheelMm: 96, rpm, feedS: 0.3 } } as RobotSpec, DEFAULT_SPEC, 'decode');
        const wrongLine: string[] = [];
        for (const [name, spec, want] of [['slow then fast', wheelOf([2000, 3500]), 'speed'], ['fast then slow', wheelOf([3500, 2000]), null], ['both slow', wheelOf([1500, 2000]), 'spot'], ['solves its own', DEFAULT_SPEC, null]] as const) {
          for (const alliance of ['blue', 'red'] as const) {
            const fw = decodeWorld(alliance, spec);
            at('score').stage!(fw, 0);
            const l = at('score').coach?.(fw, 0, touch) ?? null;
            const text = l ? hintText(l) : 'silent';
            for (let t = 0; t < 420; t++) decStepWorld(fw, cmd({ fire: true }));
            const scored = fw.goals[alliance].classifiedCount > 0;
            if (scored !== (want === null) || (want === null ? l !== null : want === 'speed' ? text !== 'This speed misses from here. SPEED picks the next one.' : !/another spot/.test(text)) || text.length > 80) wrongLine.push(`${name}/${alliance}: ${text}, scored ${scored}`);
          }
        }
        check('score coach (decode): a flywheel speed that misses from here is said, with the control that changes it, exactly when the shots do miss', wrongLine.length === 0, wrongLine.join('; '));
      }

      {
        // THE LEAD BENDS ROUND WHAT IS AHEAD ONLY. An artifact the robot was touching behind it counted as
        // in the way, so for one backing through a spike row the corners came and went, up to every tick
        const bends = (dx: number): number => {
          const w = decodeWorld('blue', DEFAULT_SPEC);
          const r = seat(w, 40, 20, Math.PI);
          const loose = w.balls.filter((b) => b.state.kind === 'ground');
          w.balls = w.balls.filter((b) => b.state.kind === 'held' || b === loose[0]);
          loose[0].pos = { x: r.pos.x + dx, y: 21 };
          return at('drive').target!(w, 0)!.via?.length ?? 0;
        };
        check('lead (decode): a full robot’s lead bends for an artifact ahead of it, and not for one touching it behind', bends(-20) > 0 && bends(10) === 0, `ahead ${bends(-20)} corners, behind ${bends(10)}`);
      }

      // ── THE FINISHED CARD'S OTHER CONTROLS: each one is really there ──
      const wheel = { ...DEFAULT_SPEC, drivetrain: 'butterfly', flywheel: { mode: 'presets', rpm: [2000, 3000] } } as unknown as RobotSpec;
      const wrong: string[] = [];
      for (const [name, spec] of [['default', DEFAULT_SPEC], ['butterfly, preset wheel', wheel]] as const) {
        for (const fieldCentric of [true, false]) {
          const drawn = new Set(visibleTouchButtons('decode', { spec, autoIntake: true, autoFire: true, fieldCentric, aimAssist: true }).map((b) => b.label));
          for (const c of [kb, pad, touch]) {
            const list = dec.extras!({ ...c, fieldCentric }, spec);
            const text = list.map(hintText);
            const tag = `${name}/${c.touch ? 'touch' : c.gamepad ? 'pad' : 'kb'}/${fieldCentric ? 'field' : 'robot'}`;
            if (list.length < 1 || list.length > 4 || text.some((t) => t.length > 60 || !t.endsWith('.'))) wrong.push(`${tag}: ${text.join(' ')}`);
            if (text.some((t) => /back of your robot/.test(t)) === fieldCentric) wrong.push(`${tag}: flip front`);
            if (text.some((t) => /wheel sets/.test(t)) !== (spec === wheel)) wrong.push(`${tag}: wheel swap`);
            if (c.touch) for (const p of list.flat()) if (typeof p !== 'string' && !drawn.has(p.key)) wrong.push(`${tag}: no ${p.key} button`);
          }
        }
      }
      const noPark = cloneBindings(DEFAULT_BINDINGS);
      noPark.keys.park = [];
      const without = dec.extras!({ ...kb, bindings: noPark }, DEFAULT_SPEC).map(hintText);
      check('extras (decode): at most four short lines, only controls this robot and device have, and none with nothing bound', wrong.length === 0 && without.length > 0 && without.every((t) => !/has no/.test(t)), [...wrong, ...without].join(' | '));
      check(
        'recap (decode): the points are the ones the sim scores by',
        (dec.recap ?? []).join() === [`Artifact in your goal: ${PTS_CLASSIFIED}\u00a0each`, `If your ramp is full: ${PTS_OVERFLOW}\u00a0each`, `Ramp matches the motif dots: +${PTS_PATTERN}\u00a0each`, `One wheel in base at the end: ${PTS_BASE_PARTIAL}`, `Fully in base at the end: ${PTS_BASE_FULL}`].join(),
        (dec.recap ?? []).join(' | '),
      );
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

    {
      // ── WITH THE ASSISTS A NEW PLAYER HAS, THE ROBOT DOES NOT PLAY THE LESSON FOR THEM ──
      // `tutorialSetup` turns Auto-intake and Auto-fire off, which is a configuration the app never
      // runs. A new DECODE robot has BOTH on (`PLAYER_ASSISTS`, which is `DEFAULT_SPEC.assists`),
      // and free drive lets Auto-fire launch from anywhere (`zoneOk` in `sim/robot.ts`). On those
      // assists the robot fired its three preloads at 0.00, 0.25 and 0.50 s of the first step with
      // no input, and the Score step was ticked Done for a player who never pressed fire. A lesson
      // is run on `tutorialAssists`: the player's own, minus Auto-fire.
      check('DECODE: the default build loads with Auto-fire and Auto-intake ON, so that is what a first run starts from', DEFAULT_SPEC.assists?.autoFire === true && DEFAULT_SPEC.assists?.autoIntake === true);
      const lessonAssists = tutorialAssists({ ...PLAYER_ASSISTS });
      check(
        'assists: a tutorial run is the player’s own assists with Auto-fire off and nothing else changed',
        lessonAssists.autoFire === false && JSON.stringify({ ...lessonAssists, autoFire: true }) === JSON.stringify({ ...PLAYER_ASSISTS, autoFire: true }) && tutorialAssists({ ...PLAYER_ASSISTS, fieldCentric: false, autoIntake: false }).fieldCentric === false,
        JSON.stringify(lessonAssists),
      );
      const view = readFileSync(join(root, 'src/ui/GameView.tsx'), 'utf8');
      check(
        'assists: GameView builds the tutorial run through soloRunSettings, which applies tutorialAssists (a source rule: the view needs a DOM)',
        /new GameController\(canvas, soloRunSettings\(settings, \{ tutorial: runTutorial, drive, flat \}\), session,/.test(codeOf(view)) &&
          JSON.stringify(soloRunSettings(defaultSettings(), { tutorial: true }).assists) === JSON.stringify(tutorialAssists(defaultSettings().assists)),
      );
      const mine = (alliance: Alliance): World => createDecodeWorld('free', 20260918, [{ ...tutorialSetup(alliance, { ...DEFAULT_SPEC }), assists: lessonAssists }]);
      /** the DECODE script for whichever frame the robot drives in: a Field-centric stick is the driver's */
      const framed = (_s: TutorialStep, _w: World, r: RobotState, t: TutorialTarget | null): RobotCommand => {
        const c = decodePilot(r, t);
        const stick = r.fieldCentric ? rot(rot({ x: c.driveY, y: -c.driveX }, r.heading), viewAngleOf(r.alliance)) : { x: c.driveX, y: c.driveY };
        return { ...c, driveX: stick.x, driveY: stick.y };
      };
      for (const alliance of ['blue', 'red'] as const) {
        // the first card says "Shoot only from a launch zone": nothing leaves the robot before the player fires
        const w0 = mine(alliance);
        new TutorialRunner(dec, DEFAULT_SPEC).stage(w0, 0);
        const loaded = w0.robots[0]!.hopper.length;
        for (let t = 0; t < Math.round(2 / SIM_DT); t++) decStepWorld(w0, cmd({}));
        check(
          `assists (decode, ${alliance}): on the first step, with a new player’s assists and no input, nothing is launched`,
          loaded === 3 && w0.robots[0]!.hopper.length === loaded && w0.goals[alliance].classifiedCount === 0,
          `hopper ${loaded} → ${w0.robots[0]!.hopper.length}, ${w0.goals[alliance].classifiedCount} classified`,
        );
        const self: string[] = [];
        for (const step of new TutorialRunner(dec, DEFAULT_SPEC).steps) {
          const w = mine(alliance);
          step.stage?.(w, 0);
          const base = step.baseline?.(w, 0) ?? 0;
          let at = -1;
          for (let t = 0; t < Math.round(5 / SIM_DT) && at < 0; t++) {
            decStepWorld(w, cmd({}));
            if (step.done(w, 0, base)) at = t;
          }
          if (at >= 0) self.push(`${step.id} at ${secs(at)}`);
        }
        check(`assists (decode, ${alliance}): with a new player’s assists no step finishes itself, left alone for 5 s`, self.length === 0, self.join(', '));
        const log = runLesson(dec, DEFAULT_SPEC, () => mine(alliance), decStepWorld, framed, true, 90);
        const f = log.world.match.fouls[alliance];
        check(
          `lesson (decode, ${alliance}, a new player’s assists): the lesson completes Field-centric with Auto-intake on, in order, with no foul`,
          log.finished && log.latched.join() === 'drive,score,intake,return' && f.minor === 0 && f.major === 0,
          `latched ${log.latched.join(',')}; ${Object.entries(log.activeTicks).map(([k, v]) => `${k} ${secs(v)}`).join(', ')}; fouls ${f.minor}/${f.major}`,
        );
        // the lesson as it was met: the script drives to every marker and NEVER presses fire
        const never = runLesson(dec, DEFAULT_SPEC, () => mine(alliance), decStepWorld, (s, w, r, t) => ({ ...framed(s, w, r, t), fire: false }), true, 20);
        check(
          `lesson (decode, ${alliance}, a new player’s assists): the score step waits for the player’s own fire`,
          !never.latched.includes('score') && never.world.robots[0]!.hopper.length === 3,
          `latched ${never.latched.join(',') || 'none'}; hopper ${never.world.robots[0]!.hopper.length}`,
        );
      }
    }
    // ── THE COLLECT STEP: A THUMB THAT IS NOT STRAIGHT, AND THE LINE FOR THE PLAYER WHO MISSED ──
    {
      const capture = BIOBUZZ_TUTORIAL.steps.find((s) => s.id === 'capture')!;
      // THE ROW FORGIVES 10 DEGREES, AND THAT IS ALL IT FORGIVES. A touch stick is not pushed dead
      // straight, a robot that strafes drifts by as much as the stick is off, and the last pollen of
      // the row is where the drift is largest. One it slides past is left BESIDE the robot, where a
      // stick pushed at it only shoves it to a wall. Pinned so a longer row, a wider gap or a
      // narrower intake cannot take this away unseen (at 15 degrees the default build already leaves
      // the fourth behind in half the runs).
      for (const physics of ['2d', '3d'] as const) {
        for (const alliance of ['blue', 'red'] as const) {
          for (const side of [1, -1]) {
            const w = tutorialWorld(alliance, BB_DEFAULT_SPEC, physics);
            const before = new Set(w.balls.filter((b) => b.state.kind === 'ground').map((b) => b.id));
            const runner = new TutorialRunner(BIOBUZZ_TUTORIAL, BB_DEFAULT_SPEC);
            while (runner.step && runner.step.id !== 'capture') runner.advance(true);
            runner.stage(w, 0);
            const row = w.balls.filter((b) => b.state.kind === 'ground' && !before.has(b.id)).map((b) => ({ b, x: b.pos.x, y: b.pos.y }));
            const a = (side * 10 * Math.PI) / 180;
            let pushed = 0;
            let t = 0;
            for (; t < 150 && !capture.done(w, 0); t++) {
              // the heading never changes, so this is the same push on Robot-centric and on Field-centric
              biobuzzStep(w, SIM_DT, new Map([[0, cmd({ driveY: Math.cos(a), driveX: Math.sin(a), intake: true })]]));
              for (const q of row) if (q.b.state.kind === 'ground') pushed = Math.max(pushed, hyp(q.b.pos.x - q.x, q.b.pos.y - q.y));
            }
            check(
              `collect: a stick 10 degrees off straight ahead still takes the whole row and shoves none of it (${physics}, ${alliance}, to the ${side > 0 ? 'right' : 'left'})`,
              row.length === bbHopperCap(BB_DEFAULT_SPEC) && capture.done(w, 0) && pushed < 3,
              `${heldPollen(w)} of ${row.length} held after ${(t * SIM_DT).toFixed(2)} s; a pollen moved ${pushed.toFixed(1)} in along the floor`,
            );
          }
        }
      }
      // THE COACH LINE. Silent while the marked pollen is in front of an intake, which on the staged
      // world it always is; it speaks once the row is beside the robot or behind it, and names the
      // control that turns as this player has it.
      const lines: string[] = [];
      for (const alliance of ['blue', 'red'] as const) {
        const w = tutorialWorld(alliance, BB_DEFAULT_SPEC, '2d');
        capture.stage?.(w, 0);
        const r = w.robots[0]!;
        const h0 = r.heading;
        const said = (turn: number, c: TutorialHintCtx): string | null => {
          r.heading = h0 + turn;
          const l = capture.coach?.(w, 0, c) ?? null;
          r.heading = h0;
          return l ? hintText(l) : null;
        };
        const staged = [kb, touch, pad].map((c) => said(0, c));
        check(`collect coach: the step has one, and it is silent on the staged world, where the row is dead ahead (${alliance})`, !!capture.coach && staged.every((l) => l === null), staged.map((l) => l ?? 'null').join(' | '));
        // 30 degrees off the mouth a stick pushed straight at the pollen still collects it; from 50 it is shoved
        const near = [said(Math.PI / 6, touch), said(-Math.PI / 6, touch)];
        check(`collect coach: still silent with the row 30 degrees off the intake (${alliance})`, !!capture.coach && near.every((l) => l === null), near.map((l) => l ?? 'null').join(' | '));
        const deg70 = (70 * Math.PI) / 180;
        const off = [said(deg70, touch), said(-deg70, touch), said(Math.PI / 2, touch), said(-Math.PI / 2, touch), said(Math.PI, touch)];
        check(`collect coach: speaks with the row 70 degrees off, beside the robot, and behind it (${alliance})`, off.every((l) => l !== null), off.map((l) => l ?? 'null').join(' | '));
        const turned = cloneBindings(DEFAULT_BINDINGS);
        turned.keys.rotateCCW = ['j'];
        turned.keys.rotateCW = ['l'];
        const triggers = cloneBindings(DEFAULT_BINDINGS);
        triggers.pad.turnWith = 'triggers';
        const tLine = said(Math.PI / 2, touch) ?? '';
        const kLine = said(Math.PI / 2, kb) ?? '';
        const jLine = said(Math.PI / 2, { bindings: turned, gamepad: false, touch: false }) ?? '';
        const pLine = said(Math.PI / 2, pad) ?? '';
        const gLine = said(Math.PI / 2, { bindings: triggers, gamepad: true, touch: false }) ?? '';
        const keys = `${hintText([control(kb, 'rotateCCW')])} and ${hintText([control(kb, 'rotateCW')])}`;
        check(
          `collect coach: names the control that turns, as this player has it (${alliance})`,
          tLine.includes('the TURN stick') && kLine.includes(keys) && jLine.includes('J and L') && !jLine.includes(keys) && pLine.includes('the right stick') && gLine.includes('LT and RT'),
          [tLine, kLine, jLine, pLine, gLine].join(' | '),
        );
        lines.push(tLine, kLine, jLine, pLine, gLine);
        // A BUILD WITH AN INTAKE AT EACH END is facing a pollen that is behind it: told to turn only off its side
        for (const two of BB_PRESETS.filter((s) => s.intakeMount === 'frontback')) {
          const w2 = tutorialWorld(alliance, two, '2d');
          capture.stage?.(w2, 0);
          const r2 = w2.robots[0]!;
          const h2 = r2.heading;
          r2.heading = h2 + Math.PI;
          const behind = capture.coach?.(w2, 0, kb) ?? null;
          r2.heading = h2 + Math.PI / 2;
          const beside = capture.coach?.(w2, 0, kb) ?? null;
          check(`collect coach: a build with an intake at each end is not told to turn round, only to turn off its side (${alliance}, ${two.name})`, !!capture.coach && behind === null && beside !== null, `${behind ? hintText(behind) : 'null'} | ${beside ? hintText(beside) : 'null'}`);
        }
      }
      check('collect coach: a preset with an intake at each end exists to ask (the case above ran)', BB_PRESETS.some((s) => s.intakeMount === 'frontback'));
      // the copy rules every coach line is held to (the check before this block asks the other steps')
      const bad = lines.filter((l) => !/^[A-Z]/.test(l) || !l.endsWith('.') || words(l) > 16 || /[—–]| - |'|\s\.|\s{2,}/.test(l));
      check(`collect coach: sentences, at most 16 words, no dash (${new Set(lines).size} distinct lines)`, new Set(lines).size >= 5 && bad.length === 0, bad.join(' | ') || [...new Set(lines)].join(' | '));
      // ON THE CARD ONCE THE STEP IS 1.5 S OLD, not the default 8: by then the pollen is against a wall
      {
        const w = tutorialWorld('blue', BB_DEFAULT_SPEC, '2d');
        const runner = new TutorialRunner(BIOBUZZ_TUTORIAL, BB_DEFAULT_SPEC);
        while (runner.step && runner.step.id !== 'capture') runner.advance(true);
        runner.stage(w, 0);
        w.robots[0]!.heading += Math.PI / 2;
        for (let t = 0; t < Math.round(1.3 / SIM_DT); t++) runner.tick(w, 0);
        const early = runner.view(touch, w, 0).coach;
        for (let t = 0; t < Math.round(0.4 / SIM_DT); t++) runner.tick(w, 0);
        const late = runner.view(touch, w, 0).coach;
        check('collect coach: the card shows it once the step is 1.5 s old, and not before', early === null && late !== null && hintText(late).includes('TURN'), `${early ? hintText(early) : 'null'} | ${late ? hintText(late) : 'null'}`);
      }
      // AND NEVER TO A PLAYER WHO DRIVES STRAIGHT, however late they start: the whole row, from a
      // card that has been up five seconds, with the line asked for on every tick of the way
      for (const physics of ['2d', '3d'] as const) {
        const w = tutorialWorld('blue', BB_DEFAULT_SPEC, physics);
        const runner = new TutorialRunner(BIOBUZZ_TUTORIAL, BB_DEFAULT_SPEC);
        while (runner.step && runner.step.id !== 'capture') runner.advance(true);
        runner.stage(w, 0);
        for (let t = 0; t < Math.round(5 / SIM_DT); t++) runner.tick(w, 0);
        let spoke = 0;
        let t = 0;
        for (; t < 240 && runner.phase === 'active'; t++) {
          biobuzzStep(w, SIM_DT, new Map([[0, cmd({ driveY: 1, intake: true })]]));
          runner.tick(w, 0);
          if (runner.phase === 'active' && runner.view(touch, w, 0).coach) spoke++;
        }
        check(`collect coach: silent the whole way for a robot driven straight down the row (${physics})`, runner.phase !== 'active' && spoke === 0, `${heldPollen(w)} held after ${(t * SIM_DT).toFixed(2)} s; the line was up on ${spoke} ticks`);
      }
    }

    // ── CLEAR OF A SIDEWAYS PHONE'S TUTORIAL BAR ──
    // The bar floats over the far quarter of the field there (past about x = -33, blue frame) and the
    // camera takes no inset for it. The row ran out to x = -36: the last pollen, and the robot that
    // had just collected it, were under the bar.
    {
      const capture = BIOBUZZ_TUTORIAL.steps.find((s) => s.id === 'capture')!;
      for (const physics of ['2d', '3d'] as const) {
        const bad: string[] = [];
        const ends: string[] = [];
        for (const spec of [BB_DEFAULT_SPEC, ...BB_PRESETS]) {
          for (const alliance of ['blue', 'red'] as const) {
            const side = alliance === 'blue' ? 1 : -1;
            const w = tutorialWorld(alliance, spec, physics);
            const before = new Set(w.balls.filter((b) => b.state.kind === 'ground').map((b) => b.id));
            capture.stage?.(w, 0);
            const r = w.robots[0]!;
            const row = w.balls.filter((b) => b.state.kind === 'ground' && !before.has(b.id));
            if (row.length === 0 || row.some((b) => b.pos.x * side < 0)) bad.push(`${spec.name} ${alliance}: a pollen past the centre line`);
            const start = r.pos.x * side;
            let t = 0;
            for (; t < 240 && !capture.done(w, 0); t++) biobuzzStep(w, SIM_DT, new Map([[0, cmd({ driveY: 1, intake: true })]]));
            // let go, and coast to rest
            for (let k = 0; k < 60; k++) biobuzzStep(w, SIM_DT, new Map([[0, cmd({})]]));
            const far = r.pos.x * side - bbFootprint(spec).front;
            ends.push(far.toFixed(0));
            if (!capture.done(w, 0) || far < -30) bad.push(`${spec.name} ${alliance}: staged at ${start.toFixed(1)}, front edge ends at ${far.toFixed(1)}`);
          }
        }
        check(`collect (${physics}): the whole row is on the driver's side of the centre line, and a robot that lets go once it is full stops short of a phone's tutorial bar (every preset, both alliances)`, bad.length === 0, bad.join('; ') || `front edges end at x = ${ends.join(', ')}`);
      }
      // staged against the driver's wall, whichever side the build's intake turned to the row
      const bad: string[] = [];
      const extra = (['back', 'side'] as const).map((intakeMount) => coerceSpec({ ...BB_DEFAULT_SPEC, intakeMount } as RobotSpec, BB_DEFAULT_SPEC, 'biobuzz'));
      for (const spec of [BB_DEFAULT_SPEC, ...BB_PRESETS, boxTubeSpec(), sideRollerSpec(), ...extra]) {
        const w = tutorialWorld('blue', spec, '2d');
        capture.stage?.(w, 0);
        const r = w.robots[0]!;
        const f = bbFootprint(spec);
        const xs = [[f.front, f.half], [f.front, -f.half], [-f.rear, f.half], [-f.rear, -f.half]].map(([x, y]) => r.pos.x + x * Math.cos(r.heading) - y * Math.sin(r.heading));
        if (Math.max(...xs) > 72) bad.push(`${spec.name}: ${Math.max(...xs).toFixed(1)}`);
      }
      check('collect: no build is staged through the driver’s wall', bad.length === 0, bad.join('; '));
    }

    // ── DECODE'S INTAKE STEP SAYS TO TURN ──
    // It flows on from the score step with the robot facing up the screen and the artifacts behind
    // it. Driven at them without a turn it collected 0 of 3 in 22 s (real app), untold.
    for (const alliance of ['blue', 'red'] as const) {
      const step = DECODE_TUTORIAL.steps.find((q) => q.id === 'intake')!;
      const arrived = decodeWorld(alliance, DEFAULT_SPEC);
      DECODE_TUTORIAL.steps.find((q) => q.id === 'score')!.stage?.(arrived, 0);
      const ra = arrived.robots[0]!;
      ra.hopper.length = 0;
      arrived.balls = arrived.balls.filter((b) => b.state.kind !== 'held');
      const say = (c: TutorialHintCtx): string => {
        const l = step.coach?.(arrived, 0, c) ?? null;
        return l ? hintText(l) : '';
      };
      const lines = [kb, touch, pad].map(say);
      check(
        `decode intake coach: arriving from the score step it says to turn, with the player's own control (${alliance})`,
        lines[0].includes(hintText([control(kb, 'rotateCCW')])) && lines[1].includes('TURN') && lines[2].includes('the right stick') && lines.every((l) => words(l) <= 18 && l.endsWith('.')),
        lines.join(' | '),
      );
      const t = step.target!(arrived, 0) as Extract<TutorialTarget, { kind: 'spot' }>;
      ra.heading = Math.atan2(t.y - ra.pos.y, t.x - ra.pos.x);
      check(`decode intake coach: silent once the robot faces the marked artifact (${alliance})`, say(kb) === '', say(kb));
      const own = decodeWorld(alliance, DEFAULT_SPEC);
      step.stage?.(own, 0);
      check(`decode intake coach: silent on the step's own staged world, where the artifacts are dead ahead (${alliance})`, (step.coach?.(own, 0, kb) ?? null) === null);
    }

    // ── THE LESSON DOES NOT WARN A PLAYER FOR DOING WHAT IT SAYS ──
    // The shoot marker is beside the player's own hive, so its spill can land on them: G409 came up
    // as a WARNING under "Done". Only that line; anything else the referee says is still shown.
    {
      const w = tutorialWorld('blue', BB_DEFAULT_SPEC, '3d');
      const from = w.events.length;
      bbBillG409(w, 'blue', 0);
      const line = w.events[from] ?? '';
      const h = BIOBUZZ_TUTORIAL.hushes;
      check('events: the lesson hushes the G409 warning its own tip can cause, and no other line', line.includes('G409') && !!h?.(line) && !h('BLUE HIVE TIP') && !h('WARNING - BLUE (G407 CONTROL of 5+ elements)') && !h('TUTORIAL COMPLETE'), line);
      const src = codeOf(readFileSync(join(root, 'src/game.ts'), 'utf8'));
      const hush = src.indexOf('.filter((e) => !lesson.hushes(e))');
      check('events: ...before the penalty sound and the toasts read the list, in solo only', hush > 0 && hush < src.indexOf('this.handlePenaltyAudio();') && /const lesson = this\.session \? null : this\.tutorial;/.test(src));
    }

    // ── THE LANE'S LABEL IN 3D ──
    // Beside the lane, as in 2D. Over its far end it was under the phone's bar.
    {
      for (const alliance of ['blue', 'red'] as const) {
        const w = tutorialWorld(alliance, BB_DEFAULT_SPEC, '2d');
        BIOBUZZ_TUTORIAL.steps.find((s) => s.id === 'capture')!.stage?.(w, 0);
        const lane = BIOBUZZ_TUTORIAL.steps.find((s) => s.id === 'capture')!.target!(w, 0)!;
        const k = alliance === 'blue' ? 1 : -1;
        // the phone's overhead shot: 2.34 px an inch, away from the driver is up the screen
        const project = (x: number, y: number, _z: number, o: { x: number; y: number; visible: boolean }): void => {
          o.x = 422 + y * k * 2.34;
          o.y = 195 + x * k * 2.34;
          o.visible = true;
        };
        const view: MarkerView = { project, w: 844, h: 390, dpr: 3, keepOut: null, font: 15, weight: 1, reach: Infinity };
        const drawn = (t: TutorialTarget): { box: number[] } => {
          const b = markerShot(t, null, view).labels[0].box;
          return { box: [b.x, b.y, b.w, b.h] };
        };
        const { box } = drawn(lane);
        const z = lane as Extract<TutorialTarget, { kind: 'zone' }>;
        const right = 422 + Math.max(z.y0 * k, z.y1 * k) * 2.34;
        const top = 195 + Math.min(z.x0 * k, z.x1 * k) * 2.34;
        const bottom = 195 + Math.max(z.x0 * k, z.x1 * k) * 2.34;
        check(
          `marker 3D (${alliance}): the pollen lane’s label stands beside it, clear of the lane, level with it, and below a phone's tutorial bar`,
          box[0] >= right && box[1] >= top && box[1] + box[3] <= bottom && box[1] > 112,
          `label ${box.map((v) => v.toFixed(0)).join(',')}; lane right ${right.toFixed(0)}, ${top.toFixed(0)}..${bottom.toFixed(0)}`,
        );
        const spot = drawn({ kind: 'spot', x: 24 * k, y: 42 * k, r: 9, label: 'Drive here' });
        check(`marker 3D (${alliance}): a ring’s label still stands above it`, spot.box[1] + spot.box[3] < 195 + (24 - 9) * 2.34, spot.box.map((v) => v.toFixed(0)).join(','));
      }
    }

    // ── THE MARKER'S LABELS, LEAD AND SECOND RING ──
    {
      const inside = (b: MarkerBox, v: MarkerView): boolean => b.x >= 0 && b.y >= 0 && b.x + b.w <= v.w && b.y + b.h <= v.h;
      const O = { x: 0, y: 0, visible: false };
      const bodyOf = (v: MarkerView, r: MarkerRobot): MarkerBox => {
        const b = { x: 0, y: 0, w: 0, h: 0 };
        robotBox(v, r, O, b);
        return b;
      };
      const say = (b: MarkerBox): string => [b.x, b.y, b.w, b.h].map((q) => q.toFixed(0)).join(',');
      // every step as it opens, on every screen: the name is there, readable, and off the card and the robot
      const bad: string[] = [];
      let n = 0;
      for (const game of ['biobuzz', 'decode'] as const) {
        const mod = moduleFor(game);
        const spec = game === 'biobuzz' ? BB_DEFAULT_SPEC : DEFAULT_SPEC;
        for (const alliance of ['blue', 'red'] as const) {
          for (const scr of MARKER_SCREENS) {
            const { view } = flatMarkerView(scr.w, scr.h, alliance, scr.coarse, scr.card, mod.bounds);
            for (const step of mod.tutorial!.steps) {
              if (step.applies && !step.applies(spec)) continue;
              const w = game === 'biobuzz' ? tutorialWorld(alliance, spec, '2d') : decodeWorld(alliance, spec);
              mod.tutorial!.seedWorld?.(w, 0);
              step.stage?.(w, 0);
              const t = step.target?.(w, 0);
              if (!t) continue;
              const r = bodyFor(w.robots[0]!);
              const q = markerShot(t, r, view);
              const main = q.labels.find((l) => l.text === t.label);
              const at = `${game} ${step.id} ${alliance} ${scr.name}`;
              n++;
              if (!main || main.alpha < 0.5) bad.push(`${at}: ${main ? `faint (${main.alpha.toFixed(2)}) ${say(main.box)} robot ${say(bodyOf(view, r))}` : 'no label'}`);
              for (const l of q.labels) {
                if (!inside(l.box, view)) bad.push(`${at}: ${l.text} off the canvas ${say(l.box)}`);
                if (boxGap(l.box, scr.card) < 0) bad.push(`${at}: ${l.text} under the card ${say(l.box)}`);
                if (l.px < (l === main ? 15 : 13)) bad.push(`${at}: ${l.text} is ${l.px}px`);
              }
              if (q.labels.length === 2 && boxGap(q.labels[0].box, q.labels[1].box) < 0) bad.push(`${at}: the two labels overlap`);
            }
          }
        }
      }
      check('marker: as every step opens, on a phone both ways up and a desktop, its name is on the canvas, clear of the tutorial card and the robot, and at least 15 px', bad.length === 0 && n >= 40, bad.join('; ') || `${n} views`);

      // a tank with side intakes has a collect lane as wide as itself, and stands at its near end (`pollenLane`)
      const wide: string[] = [];
      let lanes = 0;
      for (const [length, width] of [[18, 18], [15, 17], [14, 14]]) {
        const spec = coerceSpec({ ...BB_DEFAULT_SPEC, drivetrain: 'tank', intakeMount: 'side', length, width } as RobotSpec, BB_DEFAULT_SPEC, 'biobuzz');
        const mod = moduleFor('biobuzz');
        const step = mod.tutorial!.steps.find((s) => s.id === 'capture')!;
        for (const alliance of ['blue', 'red'] as const) {
          for (const scr of MARKER_SCREENS) {
            const { view } = flatMarkerView(scr.w, scr.h, alliance, scr.coarse, scr.card, mod.bounds);
            const w = tutorialWorld(alliance, spec, '2d');
            mod.tutorial!.seedWorld?.(w, 0);
            step.stage?.(w, 0);
            const t = step.target?.(w, 0);
            const at = `${length}x${width} ${alliance} ${scr.name}`;
            if (!t || t.kind !== 'zone') {
              wide.push(`${at}: no lane`);
              continue;
            }
            const r = bodyFor(w.robots[0]!);
            const q = markerShot(t, r, view);
            const main = q.labels.find((l) => l.text === t.label);
            lanes++;
            if (!main || main.alpha < 0.5) wide.push(`${at}: ${main ? `faint (${main.alpha.toFixed(2)}) ${say(main.box)}` : 'no label'}`);
            else if (!inside(main.box, view) || boxGap(main.box, scr.card) < 0 || boxGap(main.box, bodyOf(view, r)) < 0 || main.px < 15)
              wide.push(`${at}: label ${say(main.box)} ${main.px}px, robot ${say(bodyOf(view, r))}`);
          }
        }
      }
      check('marker: the lane a tank with side intakes drives has its name on the canvas, clear of the card and of the robot at its near end', wide.length === 0 && lanes === 18, wide.join('; ') || `${lanes} views`);

      // anywhere at all on the field, both sides, and zoomed in on the robot
      const lost: string[] = [];
      let named = 0;
      let hidden = 0;
      for (const alliance of ['blue', 'red'] as const) {
        for (const scr of MARKER_SCREENS) {
          for (const near of [false, true]) {
            const { view, cam } = flatMarkerView(scr.w, scr.h, alliance, scr.coarse, scr.card);
            for (let x = -72; x <= 72; x += 12) {
              for (let y = -72; y <= 72; y += 12) {
                if (near) cam.follow({ x: 0, y: 0 });
                sizeMarkerView(view, cam, true);
                const q = markerShot({ kind: 'spot', x, y, r: 7, label: 'Shoot from here', aim: { x: x * 0.8, y: y * 0.8 - 6, r: 6, label: 'Your hive' } }, null, view);
                const l = q.labels;
                const main = l[l.length - 1];
                named++;
                // left out only where every place left would lie on the thing to hit
                if (main?.text !== 'Shoot from here') {
                  hidden++;
                  if (markerShot({ kind: 'spot', x, y, r: 7, label: 'Shoot from here' }, null, view).labels.length !== 1) lost.push(`${x},${y} main`);
                } else if (main.px > 20) lost.push(`${x},${y} main`);
                if (l.some((k) => !inside(k.box, view) || boxGap(k.box, scr.card) < 0)) lost.push(`${alliance} ${scr.name}${near ? ' follow' : ''} ${x},${y}: ${l.map((k) => say(k.box)).join(' / ')}`);
                if (l.length === 2 && boxGap(l[0].box, l[1].box) < 0) lost.push(`${x},${y}: labels overlap`);
              }
            }
          }
        }
      }
      check('marker: wherever the target is, both sides, whole field and follow view, no label leaves the canvas, goes under the card or meets the other one', lost.length === 0 && hidden < named * 0.06, `${hidden} of ${named} left out; ${lost.length}: ${lost.slice(0, 4).join('; ')}`);

      // THE ROBOT'S OWN FOOTPRINT, turned with it, and not a square round its origin: an import may sit
      // 17 in to one side of that, and the label stood on the rest of it
      {
        const { view } = flatMarkerView(1440, 900, 'blue', false, null);
        const long: MarkerRobot = { x: 0, y: 0, front: 1, rear: 17, half: 8 };
        const t: TutorialTarget = { kind: 'spot', x: 0, y: 0, r: 5, label: 'Artifact' };
        const over: string[] = [];
        let told = 0;
        for (let x = -40; x <= 40; x += 4) {
          for (let y = -40; y <= 40; y += 4) {
            for (const heading of [0, Math.PI / 2, 2.4, -Math.PI / 2]) {
              const l = markerShot(t, { ...long, x, y, heading }, view).labels[0];
              if (!l || l.alpha < 0.05) continue;
              told++;
              for (const [f, h] of [[1, 8], [1, -8], [-17, 8], [-17, -8], [-8, 0], [-17, 0]]) {
                view.project(x + f * Math.cos(heading) - h * Math.sin(heading), y + f * Math.sin(heading) + h * Math.cos(heading), 0, O);
                if (boxGap(l.box, { x: O.x, y: O.y, w: 0, h: 0 }) < 0) over.push(`${x},${y} at ${heading.toFixed(1)}`);
              }
            }
          }
        }
        check('marker: the label keeps off the whole of a robot that sits to one side of its own origin, whichever way it faces', over.length === 0 && told > 800, `${over.length} of ${told}: ${over.slice(0, 4).join('; ')}`);
        const src = codeOf(readFileSync(join(root, 'src/render/renderer.ts'), 'utf8'));
        check('marker: ...and the renderer gives it that footprint and the heading', /Object\.assign\(b, footprintExtents\(r\.spec\)\)/.test(src) && /b\.heading = r\.heading/.test(src));
      }

      // the quiet ring takes nothing from the main one
      {
        const { view } = flatMarkerView(844, 390, 'blue', true, MARKER_SCREENS[0].card);
        const t: TutorialTarget = { kind: 'spot', x: 30, y: 10, r: 9, label: 'Shoot from here' };
        const alone = markerShot(t, { x: 60, y: 40 }, view);
        // clear of the label's own place: on it, the label makes way (the block at the end of this file)
        const both = markerShot({ ...t, aim: { x: 30, y: -25, r: 8, label: 'Your hive' } }, { x: 60, y: 40 }, view);
        const [aim, main] = both.labels;
        check(
          'marker aim: a second ring and a smaller, weaker label; the main label, pointer and lead are exactly what they were without it',
          both.shapes === alone.shapes + 1 && aim?.text === 'Your hive' && aim.px < main.px && aim.alpha < main.alpha && JSON.stringify([main, both.pointer, both.dots]) === JSON.stringify([alone.labels[0], alone.pointer, alone.dots]),
          JSON.stringify(both.labels),
        );
      }

      // ── the robot drives over it ──
      // Every frame of a drive straight through the target, from four sides: the label never covers
      // the robot, and nothing jumps.
      {
        const rude: string[] = [];
        let sides = 0;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          for (const scr of MARKER_SCREENS) {
            const { view } = flatMarkerView(scr.w, scr.h, 'blue', scr.coarse, scr.card);
            const memo = markerMemo();
            const t: TutorialTarget = { kind: 'spot', x: 10, y: 0, r: 9, label: 'Drive here' };
            let last: { box: MarkerBox; alpha: number } | null = null;
            let moving = false;
            for (let f = 0; f < 240; f++) {
              // 45 in a second, about a robot's own speed
              const r = { x: 10 + dx * (f * 0.75 - 90), y: dy * (f * 0.75 - 90) };
              const q = markerShot(t, r, view, memo, f * (1000 / 60));
              const l = q.labels[0] ?? null;
              const body = bodyOf(view, r);
              if (l && l.alpha > 0.05 && boxGap(l.box, body) < 0) rude.push(`${scr.name} ${dx},${dy} f${f}: covers the robot at ${l.alpha.toFixed(2)}`);
              if (q.pointer && q.pointer.alpha > 0.05 && boxGap({ x: q.pointer.x - 1, y: q.pointer.y - 1, w: 2, h: 2 }, body) < -8) rude.push(`${scr.name} ${dx},${dy} f${f}: the pointer covers the robot`);
              if (l && last) {
                const step = Math.hypot(l.box.x - last.box.x, l.box.y - last.box.y);
                if (step > 24 && Math.min(l.alpha, last.alpha) > 0.2) rude.push(`${scr.name} ${dx},${dy} f${f}: label jumped ${step.toFixed(0)} px`);
                if (step > 0.01 && !moving) sides++;
                moving = step > 0.01;
              }
              if (last && Math.abs((l?.alpha ?? 0) - last.alpha) > 0.45) rude.push(`${scr.name} ${dx},${dy} f${f}: alpha ${last.alpha.toFixed(2)} to ${(l?.alpha ?? 0).toFixed(2)}`);
              last = l;
            }
          }
        }
        check('marker: a robot driven through the target from any side is never covered by its label or pointer, and neither ever jumps', rude.length === 0, `${rude.length}: ${rude.slice(0, 4).join('; ')}`);
        check('marker: ...and the label changes sides at most twice a pass', sides <= 24, `${sides} moves in 12 passes`);
        // sitting on the boundary, shaking
        const { view } = flatMarkerView(1440, 900, 'blue', false, null);
        const t: TutorialTarget = { kind: 'spot', x: 0, y: 0, r: 9, label: 'Drive here' };
        let most = 0;
        for (let off = -60; off <= 60; off += 1) {
          const memo = markerMemo();
          let moves = 0;
          let was = NaN;
          let still = true;
          for (let f = 0; f < 120; f++) {
            const y = markerShot(t, { x: off + (f % 2 ? 0.8 : -0.8), y: 0 }, view, memo, f * (1000 / 60)).labels[0]?.box.y ?? was;
            if (Math.abs(y - was) > 0.01 && still) moves++;
            still = !(Math.abs(y - was) > 0.01);
            was = y;
          }
          most = Math.max(most, moves);
        }
        check('marker: a robot shaking 1.6 in on the edge of the label moves it once at most, never to and fro', most <= 1, `${most} moves in 2 s`);
      }

      // ── the lead ──
      {
        const { view, cam } = flatMarkerView(1440, 900, 'red', false, null);
        const via = [{ x: 40, y: -40 }, { x: -40, y: -40 }];
        const t: TutorialTarget = { kind: 'spot', x: -40, y: 40, r: 9, label: 'Your goal', via };
        const start = { x: 40, y: 30 };
        const leg = (p: { x: number; y: number }, a: { x: number; y: number }, b: { x: number; y: number }): number => {
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const k = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy)));
          return Math.hypot(p.x - a.x - dx * k, p.y - a.y - dy * k);
        };
        const onLine = (dots: MarkerShot['dots'], pts: { x: number; y: number }[]): number => {
          const px = pts.map((p) => (view.project(p.x, p.y, 0, O), { x: O.x, y: O.y }));
          return Math.max(...dots.map((d) => Math.min(...px.slice(1).map((b, i) => leg(d, px[i], b)))));
        };
        const near = (dots: MarkerShot['dots'], p: { x: number; y: number }): number => (view.project(p.x, p.y, 0, O), Math.min(...dots.map((d) => Math.hypot(d.x - O.x, d.y - O.y))) / cam.scale);
        const q = markerShot(t, start, view).dots;
        check('marker lead: the dots run through every corner in order and end at the target', onLine(q, [start, ...via, t]) < 0.01 && near(q, via[0]) < 3 && near(q, via[1]) < 3 && near(q, t) <= 5.01, `${q.length} dots, ${onLine(q, [start, ...via, t]).toFixed(2)} px off`);
        // reach the leg after the first corner without touching the corner, and it is gone; past the second,
        // the line is straight
        const memo = markerMemo();
        const cut = { x: 20, y: -38 };
        // a corner that goes swings straight over a quarter second and one that comes back is waited for,
        // so each is read two seconds later
        let clock = 0;
        const settled = (p: { x: number; y: number }): MarkerShot['dots'] => {
          markerShot(t, p, view, memo, (clock += 1000));
          markerShot(t, p, view, memo, (clock += 1000));
          return markerShot(t, p, view, memo, (clock += 1000)).dots;
        };
        const c = settled(cut);
        const drift = { x: 0, y: -36 };
        const d = settled(drift);
        const fresh = markerShot(t, drift, view).dots;
        const last = { x: -38, y: 0 };
        const e = settled(last);
        const back = settled(start);
        check('marker lead: a corner is dropped once passed, cut or not', onLine(c, [cut, via[1], t]) < 0.01 && onLine(e, [last, t]) < 0.01);
        check('marker lead: a dropped corner stays dropped while the robot drifts off the line, and is back when it is driven back', onLine(d, [drift, via[1], t]) < 0.01 && onLine(fresh, [drift, ...via, t]) < 0.01 && onLine(fresh, [drift, via[1], t]) > 1 && onLine(back, [start, ...via, t]) < 0.01);
        // NEAR a leg is not on it: 12 in off, the line goes by the corner still. It did not, and the check
        // below is what that did on the field
        const off = markerShot(t, { x: 20, y: -28 }, view).dots;
        check('marker lead: a foot off the next leg, the corner is still ahead', onLine(off, [{ x: 20, y: -28 }, ...via, t]) < 0.01 && near(off, via[0]) < 3, `${near(off, via[0]).toFixed(1)} in from the corner`);

        // THE LINE THAT IS DRAWN, not the one the step asked for: from a 4 in grid of the floor it
        // passes no nearer to a base bar than 8 in, or than the robot and the target already are
        const bars = [1, -1].map((k) => ({ x: (k * (BB_FRAME_BAR_IN + BB_FRAME_BAR_OUT)) / 2, hx: (BB_FRAME_BAR_OUT - BB_FRAME_BAR_IN) / 2 }));
        const gap = (x: number, y: number): number => Math.min(...bars.map((b) => Math.max(Math.abs(x - b.x) - b.hx, Math.abs(y) - BB_FRAME_Y)));
        const plan: MarkerView = { project: (x, y, _z, o) => { o.x = x; o.y = y; o.visible = true; }, w: 1000, h: 1000, dpr: 1, keepOut: null, font: 15, weight: 1, reach: Infinity };
        const cuts: string[] = [];
        let bent = 0;
        for (const id of ['garden', 'shoot', 'park']) {
          const w = tutorialWorld('blue', BB_DEFAULT_SPEC, '2d');
          const step = BIOBUZZ_TUTORIAL.steps.find((q) => q.id === id)!;
          for (let x = -60; x <= 60; x += 4) {
            for (let y = -60; y <= 60; y += 4) {
              if (gap(x, y) < 8.5) continue;
              w.robots[0]!.pos = { x, y };
              const m = step.target!(w, 0)!;
              if (!m.via?.length) continue;
              bent++;
              const end = m.kind === 'spot' ? m : { x: (m.x0 + m.x1) / 2, y: (m.y0 + m.y1) / 2 };
              const least = Math.min(...markerShot(m, { x, y }, plan).dots.map((d) => gap(d.x, d.y)));
              if (least < Math.min(8, gap(x, y), gap(end.x, end.y)) - 0.05) cuts.push(`${id} from ${x},${y}: ${least.toFixed(1)} in`);
            }
          }
        }
        check('marker lead: the line as drawn stays off the hive frame from anywhere on the floor', cuts.length === 0 && bent > 500, `${cuts.length} of ${bent}: ${cuts.slice(0, 4).join('; ')}`);

        // ANOTHER WAY ROUND, 66 in wide of the first: the line swings out to it over a quarter second and
        // back, and a list that flips every frame (DECODE's did, for a robot on the edge between two
        // answers) does not take it along. Read off the dot farthest out.
        {
          const far: TutorialTarget = { kind: 'spot', x: -40, y: 40, r: 9, label: 'Base' };
          const round: TutorialTarget = { ...far, via: [{ x: 26, y: -40 }, { x: 26, y: 40 }] };
          const ride = (pick: (f: number) => TutorialTarget): { most: number; last: number; widest: number } => {
            const mem = markerMemo();
            let was = NaN;
            let most = 0;
            let widest = -Infinity;
            for (let k = 0; k < 120; k++) {
              const out = Math.max(...markerShot(pick(k), { x: -40, y: -40 }, plan, mem, k * (1000 / 60)).dots.map((d) => d.x));
              if (k > 0) most = Math.max(most, Math.abs(out - was));
              if (k > 30) widest = Math.max(widest, out);
              was = out;
            }
            return { most, last: was, widest };
          };
          const once = ride((k) => (k < 30 ? far : round));
          const gone = ride((k) => (k < 30 ? round : far));
          const both = ride((k) => (k % 2 ? round : far));
          check('marker lead: another way round is swung to, there and back, never jumped to', once.last > 25 && gone.last < -39 && Math.max(once.most, gone.most) < 9, JSON.stringify({ once, gone }));
          check('marker lead: ...and a list flipping every frame does not take the line with it', both.widest < -39 && both.most < 0.1, JSON.stringify(both));
        }

        // the whole route at 60 fps: a dot is where it was a frame ago (0.14 in on as it marches, up to
        // 1.6 in while a corner swings straight; they are 5 apart), and one that comes or goes is too
        // small to see
        let jump = 0;
        let pop = 0;
        const run = markerMemo();
        let was: MarkerShot['dots'] = [];
        const route = [start, ...via, t];
        let f = 0;
        for (let i = 0; i < 3; i++) {
          const len = Math.hypot(route[i + 1].x - route[i].x, route[i + 1].y - route[i].y);
          for (let s = 0; s < len; s += 0.75, f++) {
            const k = s / len;
            const now = markerShot(t, { x: route[i].x + (route[i + 1].x - route[i].x) * k, y: route[i].y + (route[i + 1].y - route[i].y) * k }, view, run, f * (1000 / 60)).dots;
            for (const p of now) {
              if (!was.length) break;
              const g = was.reduce((m, o) => (Math.hypot(o.x - p.x, o.y - p.y) < Math.hypot(m.x - p.x, m.y - p.y) ? o : m));
              const move = Math.hypot(g.x - p.x, g.y - p.y);
              if (move > cam.scale * 1.6) pop = Math.max(pop, p.r);
              else jump = Math.max(jump, Math.abs(g.r - p.r));
            }
            was = now;
          }
        }
        check('marker lead: along a whole route no dot jumps, and none appears or changes at more than a speck', pop < 0.9 && jump < 0.9, `new dots up to ${pop.toFixed(2)} px, size steps up to ${jump.toFixed(2)} px`);
      }

      // ── a chase camera ──
      // Real perspective: 60 in behind the robot, 45 up, looking down the field's +x. A ring half off
      // the picture is still drawn and named; one behind the camera is neither.
      {
        const eye = { x: -60, z: 45 };
        const tilt = Math.atan2(30, 60);
        const project = (x: number, y: number, z: number, o: { x: number; y: number; visible: boolean }): void => {
          const fx = x - eye.x;
          const fz = z - eye.z;
          const depth = fx * Math.cos(tilt) - fz * Math.sin(tilt);
          if (depth < 1e-3) {
            o.visible = false;
            return;
          }
          const up = fx * Math.sin(tilt) + fz * Math.cos(tilt);
          o.x = 422 - (y / depth) * 340;
          o.y = 195 - (up / depth) * 340;
          o.visible = o.x >= 0 && o.x <= 844 && o.y >= 0 && o.y <= 390;
        };
        const view: MarkerView = { project, w: 844, h: 390, dpr: 3, keepOut: MARKER_SCREENS[0].card, font: 15, weight: 1, reach: Infinity };
        const spot = (x: number, y: number): TutorialTarget => ({ kind: 'spot', x, y, r: 9, label: 'Launch zone' });
        const robot = { x: 0, y: 0 };
        const edge = markerShot(spot(20, 98), robot, view);
        const behind = markerShot(spot(-120, 0), robot, view);
        check('marker 3D: a ring crossing the edge of the view is still drawn and named, and one behind the camera is not', edge.shapes === 2 && edge.labels.length === 1 && inside(edge.labels[0].box, view) && behind.shapes === 0 && behind.labels.length === 0 && !behind.pointer, `edge ${edge.shapes} shapes, ${edge.labels.map((l) => say(l.box)).join()}; behind ${behind.shapes}`);
        const bad3: string[] = [];
        const memo = markerMemo();
        let last: { box: MarkerBox; alpha: number } | null = null;
        // the change of sides is a fade out and in, so a frame or four has no name at all
        let gone = 0;
        let longest = 0;
        for (let f = 0; f <= 400; f++) {
          // the target swings across the picture, over its left and right edges and under the card
          const l = markerShot(spot(70 + 40 * Math.sin(f / 60), 110 * Math.cos(f / 90)), robot, view, memo, f * (1000 / 60)).labels[0];
          if (!l) {
            longest = Math.max(longest, ++gone);
            last = null;
            continue;
          }
          gone = 0;
          if (!inside(l.box, view) || boxGap(l.box, MARKER_SCREENS[0].card) < 0) bad3.push(`f${f} ${say(l.box)}`);
          if (l.alpha > 0.05 && boxGap(l.box, bodyOf(view, robot)) < 0) bad3.push(`f${f} on the robot`);
          if (last && Math.min(l.alpha, last.alpha) > 0.2 && Math.hypot(l.box.x - last.box.x, l.box.y - last.box.y) > 24) bad3.push(`f${f} jumped from ${say(last.box)} to ${say(l.box)}`);
          last = l;
        }
        check('marker 3D: a target swinging across a chase shot keeps its name on the canvas, off the card and the robot, without a jump', bad3.length === 0 && longest <= 4, `${bad3.length} (unnamed for ${longest} frames): ${bad3.slice(0, 4).join('; ')}`);
      }
    }

    // ── THE MARKER KEEPS OFF THE TOUCH CONTROLS ──
    // 'Shoot from here' was behind PASS and SHOOT on a 568 px phone, and 'Garden' under the TURN stick.
    // The pad is the real packer's; each step as it opens, both games and sides.
    {
      const on: string[] = [];
      let unaware = 0;
      let n = 0;
      for (const [w, h] of [[568, 320], [667, 375], [844, 390]]) {
        for (const game of ['biobuzz', 'decode'] as const) {
          const mod = moduleFor(game);
          const spec = game === 'biobuzz' ? BB_DEFAULT_SPEC : DEFAULT_SPEC;
          const pad = packTouchControls(visibleTouchButtons(game, { spec, autoIntake: true, autoFire: false, fieldCentric: true, aimAssist: true }), DEFAULT_MOBILE_LAYOUT, { w, h });
          const controls = [pad.drive, pad.turn, ...pad.buttons].map((c) => ({ x: c.x - c.size / 2, y: c.y - c.size / 2, w: c.size, h: c.size }));
          // between the score stack and the hopper card (52 px, DECODE's 85), 360 at most, in the middle (phone.css)
          const span = w - 142 - 24 - (game === 'biobuzz' ? 52 : 85);
          const cw = Math.min(360, span);
          const card = { x: 142 + (span - cw) / 2, y: 12, w: cw, h: 100 };
          for (const alliance of ['blue', 'red'] as const) {
            const { view } = flatMarkerView(w, h, alliance, true, card, mod.bounds);
            for (const step of mod.tutorial!.steps) {
              if (step.applies && !step.applies(spec)) continue;
              const world = game === 'biobuzz' ? tutorialWorld(alliance, spec, '2d') : decodeWorld(alliance, spec);
              mod.tutorial!.seedWorld?.(world, 0);
              step.stage?.(world, 0);
              const t = step.target?.(world, 0);
              if (!t) continue;
              n++;
              const hits = (v: MarkerView): string[] =>
                markerShot(t, bodyFor(world.robots[0]!), v).labels.filter((l) => controls.some((c) => boxGap(l.box, c) < 0) || boxGap(l.box, card) < 0).map((l) => l.text);
              for (const l of hits({ ...view, controls })) on.push(`${w} ${game} ${step.id} ${alliance}: ${l}`);
              unaware += hits(view).length;
            }
          }
        }
      }
      check('marker: on three phone sizes no step opens with a label behind a stick, a button or the card', on.length === 0 && n >= 40, on.join('; ') || `${n} views`);
      check('marker: ...and there is something to keep off: told of no controls, some label is under one', unaware > 0, `${unaware}`);
      const src = codeOf(readFileSync(join(root, 'src/render/renderer.ts'), 'utf8'));
      check('marker: ...and the renderer reads those boxes with the card, behind the same half-second gate', /mobile-joystick-base, \.mobile-btn/.test(src) && src.indexOf('this.markerReadAt = now;') > 0 && src.indexOf('this.markerReadAt = now;') < src.indexOf('querySelectorAll(MARKER_KEEP_OFF)'));
    }

    // ── A SHAPE UNDER THE CARD KEEPS ITS ARROW ──
    // DECODE's goal is in the corner the card covers. Its label stood off the field with no pointer.
    {
      const bad: string[] = [];
      for (const [w, h, coarse, card] of [[844, 390, true, { x: 254, y: 12, w: 360, h: 100 }], [1280, 720, false, { x: 400, y: 72, w: 480, h: 146 }]] as const) {
        for (const quiet of [false, true]) {
          const { view } = flatMarkerView(w, h, 'blue', coarse, card, moduleFor('decode').bounds);
          const world = decodeWorld('blue', DEFAULT_SPEC);
          const step = DECODE_TUTORIAL.steps.find((q) => q.id === 'score')!;
          step.stage?.(world, 0);
          const goal = step.target!(world, 0) as Extract<TutorialTarget, { kind: 'spot' }>;
          const t: TutorialTarget = quiet ? { kind: 'spot', x: 0, y: -40, r: 9, label: 'Launch zone', aim: { x: goal.x, y: goal.y, r: 9, label: goal.label } } : goal;
          const o = { x: 0, y: 0, visible: false };
          view.project(goal.x, goal.y, 0, o);
          const q = markerShot(t, quiet ? null : bodyFor(world.robots[0]!), view);
          const l = q.labels.find((k) => k.text === goal.label);
          const under = o.y < card.y + card.h && o.x > card.x && o.x < card.x + card.w;
          // `pointer` is the last triangle drawn, which with a main marker too is the main one's
          const main = quiet ? markerShot({ ...t, aim: undefined }, null, view).pointer : null;
          const tip = q.pointer;
          const at = `${w}${quiet ? ' aim' : ''}`;
          if (!under) bad.push(`${at}: the goal is not under the card`);
          if (!l || l.alpha < 0.5 || l.box.y < card.y + card.h) bad.push(`${at}: label ${l ? `${l.alpha.toFixed(2)} at ${l.box.y.toFixed(0)}` : 'missing'}`);
          else if (Math.abs(l.box.x + l.box.w / 2 - o.x) > l.box.w / 2) bad.push(`${at}: the label is not below the goal`);
          if (!quiet && (!tip || tip.alpha < 0.5 || !l || tip.y >= l.box.y || Math.abs(tip.x - o.x) > 4)) bad.push(`${at}: arrow ${JSON.stringify(tip)}, goal at ${o.x.toFixed(0)}`);
          if (quiet && !main) bad.push(`${at}: no main pointer to compare`);
        }
      }
      check('marker: with the goal under the card, its name stands below the card with an arrow up at it', bad.length === 0, bad.join('; '));
      // with the robot right under it, below is taken: the name goes to a corner that still has the arrow,
      // not beside a goal it has been pushed down past
      const { view } = flatMarkerView(844, 390, 'blue', true, { x: 254, y: 12, w: 360, h: 100 }, moduleFor('decode').bounds);
      const goal = DECODE_TUTORIAL.steps.find((q) => q.id === 'score')!.target!(decodeWorld('blue', DEFAULT_SPEC), 0) as Extract<TutorialTarget, { kind: 'spot' }>;
      const o = { x: 0, y: 0, visible: false };
      view.project(goal.x, goal.y, 0, o);
      const inch = { x: 0, y: 0, visible: false };
      view.project(goal.x + 1, goal.y, 0, inch);
      const px = Math.hypot(inch.x - o.x, inch.y - o.y);
      // 100 px down the screen and 45 in from the goal, in field inches
      const cam = viewAngleOf('blue');
      const down = rot({ x: -45 / px, y: -100 / px }, -cam);
      const q = markerShot({ ...goal, via: undefined }, { x: goal.x + down.x, y: goal.y + down.y, front: 9, rear: 9, half: 9 }, view);
      const l = q.labels[0];
      check('marker: ...and with the robot there too, it is never left beside a goal it cannot point at', !!l && l.alpha > 0.5 && !!q.pointer && q.pointer.alpha > 0.5 && Math.abs(q.pointer.x - o.x) < 4, JSON.stringify({ l, p: q.pointer, o }));
    }

    // ── THE SCENE'S OWN CAMERAS ──
    {
      const cams = createCameras();
      const sceneView = (world: World, alliance: Alliance, w: number, h: number, card: MarkerBox | null): MarkerView => {
        const cam = cams.update({ alpha: 0, viewAngle: viewAngleOf(alliance), camera: 'driver', width: w, height: h, dpr: 1, insets: { top: 230, right: 0, bottom: 40, left: 0 } }, world, 'driver');
        cam.updateMatrixWorld(true);
        const e = cam.matrixWorldInverse.elements;
        const m = cam.projectionMatrix.elements;
        const project: MarkerView['project'] = (x, y, z, o) => {
          const v = [0, 1, 2].map((i) => e[i] * x + e[i + 4] * y + e[i + 8] * z + e[i + 12]);
          if (v[2] > -1e-3) return;
          const c = [0, 1, 3].map((i) => m[i] * v[0] + m[i + 4] * v[1] + m[i + 8] * v[2] + m[i + 12]);
          o.x = ((c[0] / c[2]) * 0.5 + 0.5) * w;
          o.y = ((-c[1] / c[2]) * 0.5 + 0.5) * h;
          o.visible = o.x >= 0 && o.x <= w && o.y >= 0 && o.y <= h;
        };
        return { project, w, h, dpr: 1, keepOut: card, font: 15, weight: 1, reach: Infinity };
      };
      /** the last closed shape stroked in each frame is the quiet ring: its box */
      const ringOf = (t: TutorialTarget, view: MarkerView): MarkerBox => {
        let path: { x: number; y: number }[] = [];
        let ring: MarkerBox = { x: 0, y: 0, w: 0, h: 0 };
        const noop = (): void => undefined;
        const ctx = {
          save: noop, restore: noop, setTransform: noop, closePath: noop, setLineDash: noop, arc: noop, fill: noop, fillText: noop, measureText: () => ({ width: 60 }),
          beginPath: () => { path = []; }, roundRect: () => { path = []; },
          moveTo: (x: number, y: number) => path.push({ x, y }), lineTo: (x: number, y: number) => path.push({ x, y }),
          stroke: () => {
            if (path.length < 20) return;
            const xs = path.map((q) => q.x);
            const ys = path.map((q) => q.y);
            ring = { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
          },
        };
        drawTutorialMarker(ctx as unknown as CanvasRenderingContext2D, t, null, view, markerMemo(), 0);
        return ring;
      };
      for (const alliance of ['blue', 'red'] as const) {
        const k = alliance === 'blue' ? 1 : -1;
        const world = tutorialWorld(alliance, BB_DEFAULT_SPEC, '2d');
        BIOBUZZ_TUTORIAL.steps.find((q) => q.id === 'shoot')!.stage?.(world, 0);
        const card = { x: 400, y: 72, w: 480, h: 146 };
        const view = sceneView(world, alliance, 1280, 720, card);
        const o = { x: 0, y: 0, visible: false };
        const at = { x: BB_HIVE_X * k, y: BB_HIVE_CELL_DY * k };
        const mk = (z?: number): TutorialTarget => ({ kind: 'spot', x: 40 * k, y: 40 * k, r: 9, label: 'Shoot from here', aim: { ...at, r: 9, label: 'Your hive', ...(z === undefined ? {} : { z }) } });
        const high = ringOf(mk(50), view);
        const low = ringOf(mk(), view);
        view.project(at.x, at.y, 50, o);
        const off = Math.hypot(high.x + high.w / 2 - o.x, high.y + high.h / 2 - o.y);
        view.project(at.x, at.y, 0.6, o);
        const floor = Math.abs(low.y + low.h / 2 - o.y);
        const name = markerShot(mk(50), null, view).labels.find((l) => l.text === 'Your hive');
        check(
          `marker 3D (${alliance}): an aim with a height is an upright ring round the point up there, its name beside it; without one it is on the floor as before`,
          off < 0.5 && Math.abs(high.w - high.h) < 1 && floor < 4 && low.w > low.h * 1.5 && low.y > high.y + 60 && !!name && boxGap(name.box, high) >= 0 && boxGap(name.box, high) < 40 && boxGap(name.box, card) >= 0,
          `ring ${JSON.stringify(high)} ${off.toFixed(1)} px off; floor ${JSON.stringify(low)}; name ${JSON.stringify(name)}`,
        );
        // and the flat view, which has no height, does not care
        const flat = flatMarkerView(1280, 720, alliance, false, card).view;
        check(`marker 2D (${alliance}): the height changes nothing there`, JSON.stringify(ringOf(mk(50), flat)) === JSON.stringify(ringOf(mk(), flat)));

        // the pollen lane, from the driver's station: its name is on the far side of the lane from the
        // driver's own flower, which stands in front of the lane's near end
        const cap = BIOBUZZ_TUTORIAL.steps.find((q) => q.id === 'capture')!;
        const w2 = tutorialWorld(alliance, BB_DEFAULT_SPEC, '2d');
        cap.stage?.(w2, 0);
        const lane = cap.target!(w2, 0)!;
        const v2 = sceneView(w2, alliance, 1280, 720, card);
        const l = markerShot(lane, bodyFor(w2.robots[0]!), v2).labels[0];
        const c = centreOf(lane);
        const spot = BB_FLOWERS.reduce((a, b) => (Math.hypot(b.x - 60 * k, b.y - c.y) < Math.hypot(a.x - 60 * k, a.y - c.y) ? b : a));
        v2.project(spot.x, spot.y, 25, o);
        const flower = { x: o.x - 20, y: o.y, w: 40, h: 60 };
        v2.project(c.x, c.y, 0, o);
        const side = Math.sign(o.x - flower.x - 20);
        check(`marker 3D (${alliance}): the pollen lane's name is on the lane's side of the driver's own flower, clear of it`, !!l && l.alpha > 0.5 && side > 0 && l.box.x + l.box.w / 2 > flower.x + 20 && boxGap(l.box, flower) > 24, `${JSON.stringify(l)} flower ${JSON.stringify(flower)}`);
      }
    }

    // ── THE INTAKE'S EDGES ──
    {
      const strokes = (edges: TutorialTarget['edges'], view: MarkerView, tMs: number): { d: number[][]; ink: string; width: number; alpha: number }[] => {
        const got: { d: number[][]; ink: string; width: number; alpha: number }[] = [];
        let d: number[][] = [];
        const noop = (): void => undefined;
        const ctx = {
          globalAlpha: 1, strokeStyle: '', lineWidth: 1,
          save: noop, restore: noop, setTransform: noop, closePath: noop, setLineDash: noop, arc: noop, fill: noop, fillText: noop, measureText: () => ({ width: 60 }),
          beginPath: () => { d = []; }, roundRect: () => { d = []; },
          moveTo: (x: number, y: number) => d.push([x, y]), lineTo: (x: number, y: number) => d.push([x, y]),
          stroke(this: { strokeStyle: string; lineWidth: number; globalAlpha: number }) { if (d.length === 2 || d.length === 4) got.push({ d, ink: this.strokeStyle, width: this.lineWidth, alpha: this.globalAlpha }); },
        };
        drawTutorialMarker(ctx as unknown as CanvasRenderingContext2D, { kind: 'spot', x: 40, y: 0, r: 9, label: 'Face here', edges }, null, view, markerMemo(), tMs);
        return got;
      };
      const { view } = flatMarkerView(844, 390, 'blue', true, null);
      const solid: MarkerView = { ...view, reach: Infinity, project: (x, y, z, o) => { o.x = 400 + y * 2; o.y = 200 + x * 2 - z * 2; o.visible = true; } };
      const edges = [[{ x: 9, y: -7 }, { x: 9, y: 7 }], [{ x: -9, y: -7 }, { x: -9, y: 7 }]] as const;
      const o = { x: 0, y: 0, visible: false };
      const none = strokes(undefined, view, 0).length;
      const ends = [view, solid].map((v) => {
        const g = strokes(edges, v, 0);
        const ink = g[g.length - 1];
        return g.length === 2 && ink.width >= 4 && ink.width < g[0].width && edges.flat().every((e, i) => (v.project(e.x, e.y, 3, o), Math.hypot(ink.d[i][0] - o.x, ink.d[i][1] - o.y) < 0.01));
      });
      const a = strokes(edges, view, 0)[1];
      const b = strokes(edges, view, 500)[1];
      check('marker edges: both intake edges are thick bars in the ink over a dark one, on the robot in both views, and none without them', none === 0 && ends.every(Boolean) && a?.ink === '#8CF6C9', JSON.stringify({ none, ends, a }));
      check('marker edges: ...with a gentle pulse, never fainter than 0.6', !!a && !!b && a.alpha !== b.alpha && Math.min(a.alpha, b.alpha) >= 0.6 && Math.abs(b.width - a.width) <= 3, JSON.stringify([a?.alpha, b?.alpha, a?.width, b?.width]));
    }

    // ── THE LABEL UNDER A MOVING PAD, CARD AND CAMERA ──
    {
      // a stick's base goes to the thumb: tapped on and off the label's best place, it moves it once
      const { view } = flatMarkerView(844, 390, 'blue', true, null);
      const t: TutorialTarget = { kind: 'spot', x: 0, y: 0, r: 9, label: 'Drive here' };
      const at = markerShot(t, null, view).labels[0].box;
      const on = [{ x: at.x, y: at.y - 40, w: at.w, h: at.h + 30 }];
      const memo = markerMemo();
      let sides = 0;
      let was = memo.main.side;
      for (let f = 0; f < 480; f++) {
        markerShot(t, null, { ...view, controls: Math.floor(f / 18) % 2 ? on : [] }, memo, f * (1000 / 60));
        if (was && memo.main.side !== was) sides++;
        was = memo.main.side;
      }
      check('marker: a stick tapped on and off the label’s place moves the label once, not with every tap', sides === 1, `${sides} moves in 8 s`);
      let back = -1;
      for (let f = 480; f < 640 && back < 0; f++) {
        markerShot(t, null, { ...view, controls: [] }, memo, f * (1000 / 60));
        if (memo.main.side === 'above') back = f - 480;
      }
      check('marker: ...and it goes back once the place has stayed free', back > 0 && back < 120, `${back} frames`);

      // no free place at all: the name goes, and not in one frame
      const all = [{ x: 0, y: 0, w: view.w, h: view.h }];
      const m2 = markerMemo();
      let step = 0;
      let last = 1;
      for (let f = 0; f < 90; f++) {
        const a = markerShot(t, null, { ...view, controls: f < 30 ? [] : all }, m2, f * (1000 / 60)).labels[0]?.alpha ?? 0;
        // the change of sides is a fade of its own
        if (f > 0) step = Math.max(step, Math.abs(a - last));
        last = a;
      }
      check('marker: a label with nowhere to go but under a control fades out, and never in one frame', last < 0.05 && step < 0.45, `${last.toFixed(2)}, largest step ${step.toFixed(2)}`);
    }
    {
      // a target rolling past the card's edge near the side of the field: held off the card on one side of
      // that line and not on the other, the label jumped sideways
      const jumps: string[] = [];
      for (const alliance of ['blue', 'red'] as const) {
        for (const [w, h, card] of [[390, 844, { x: 8, y: 64, w: 310, h: 100 }], [844, 390, { x: 254, y: 12, w: 360, h: 100 }]] as const) {
          const { view, cam } = flatMarkerView(w, h, alliance, true, card, moduleFor('biobuzz').bounds);
          const half = moduleFor('biobuzz').bounds.halfX * cam.scale;
          view.field = { x: cam.cx - half, y: cam.cy - half, w: 2 * half, h: 2 * half };
          for (const y of [cam.cy - half * 0.7, cam.cy - half * 0.3, cam.cy + half * 0.3]) {
            const memo = markerMemo();
            let prev: MarkerBox | null = null;
            let f = 0;
            for (let x = cam.cx - half; x <= cam.cx + half; x += 0.5) {
              const p = rot({ x: (x - cam.cx) / cam.scale, y: (cam.cy - y) / cam.scale }, -cam.viewAngle);
              const l = markerShot({ kind: 'spot', x: p.x, y: p.y, r: 5, label: 'Shoot from here' }, null, view, memo, f++ * (1000 / 60)).labels[0];
              if (l && prev && l.alpha > 0.25 && Math.abs(l.box.x - prev.x) > 12) jumps.push(`${w} ${alliance} at ${x.toFixed(0)},${y.toFixed(0)}: ${(l.box.x - prev.x).toFixed(0)} px`);
              prev = l && l.alpha > 0.25 ? l.box : null;
            }
          }
        }
      }
      check('marker: a target rolling past the card’s edge takes its label along without a jump', jumps.length === 0, jumps.slice(0, 4).join('; '));

      // the quiet ring sliding off the canvas (follow and chase cameras): its name goes with it
      const { view } = flatMarkerView(844, 390, 'blue', true, null);
      const memo = markerMemo();
      let was = NaN;
      let step = 0;
      let seen = 0;
      for (let f = 0; f < 200; f++) {
        const x = 800 + f * 0.5;
        const p = { x: 0, y: 0, visible: true };
        const v: MarkerView = { ...view, project: (a, b, _z, o) => { o.x = (a > 50 ? x : 200) + (a > 50 ? a - 100 : a); o.y = 200 - b; o.visible = true; } };
        v.project(100, 0, 0, p);
        const l = markerShot({ kind: 'spot', x: 0, y: 0, r: 9, label: 'Drive here', aim: { x: 100, y: 0, r: 9, label: 'Your hive' } }, null, v, memo, f * (1000 / 60)).labels.find((q) => q.text === 'Your hive');
        const a = l?.alpha ?? 0;
        if (a > 0.8) seen++;
        if (f > 0) step = Math.max(step, Math.abs(a - was));
        was = a;
      }
      check('marker aim: the second name goes out with its ring at the edge of the picture, not in one frame', seen > 20 && was === 0 && step < 0.45, `${seen} frames whole, largest step ${step.toFixed(2)}, ends ${was}`);
    }
    {
      // THE BOXES ARE READ TWICE A SECOND, at once when the canvas changes size, and a screen with no pad is fine
      const rend = new Renderer();
      const inner = rend as unknown as { marker: MarkerView; readTutorialCard(c: HTMLCanvasElement, now: number): void };
      const g = globalThis as Record<string, unknown>;
      const had = g.document;
      let reads = 0;
      let pad = [{ left: 700, top: 200, width: 100, height: 100 }];
      const rect = <T,>(r: T): { getBoundingClientRect(): T } => ({ getBoundingClientRect: () => (reads++, r) });
      g.document = { querySelectorAll: () => pad.map(rect), querySelector: () => rect({ left: 254, top: 12, width: 360, height: 100 }) };
      const canvas = rect({ left: 0, top: 0, width: 844, height: 390 }) as unknown as HTMLCanvasElement;
      try {
        Object.assign(inner.marker, { w: 844, h: 390 });
        for (let f = 0; f < 60; f++) inner.readTutorialCard(canvas, f * (1000 / 60));
        reads = 0;
        for (let f = 60; f < 360; f++) inner.readTutorialCard(canvas, f * (1000 / 60));
        const steady = reads / 3;
        // turned upright 17 ms after a read: the very next frame has the new boxes
        pad = [{ left: 20, top: 600, width: 100, height: 100 }];
        Object.assign(inner.marker, { w: 390, h: 844 });
        inner.readTutorialCard(canvas, 6000 + 1);
        const turned = inner.marker.controls?.[0]?.y;
        pad = [];
        inner.readTutorialCard(canvas, 9000);
        check('marker: the boxes are read about twice a second, and at once when the phone is turned', steady >= 8 && steady <= 12 && turned === 600, `${steady} reads in 5 s, stick at ${turned}`);
        check('marker: ...and a screen with no touch controls keeps off the card alone', inner.marker.controls?.length === 0 && inner.marker.keepOut?.w === 360);
      } finally {
        if (had === undefined) delete g.document;
        else g.document = had;
      }
      const late = { hideShotPath: false } as unknown as NonNullable<Parameters<Renderer['setScene']>[0]>;
      rend.setTutorialTarget({ kind: 'spot', x: 0, y: 0, r: 9, label: 'Garden' }, true);
      rend.setScene(late);
      check('shot path: a scene that finishes loading in the middle of such a step is told at once', late.hideShotPath === true);
    }

    // ── THE SHOT PATH IS OUT OF THE LEAD'S WAY ──
    // Two green dotted lines left the robot on the garden step, one of them to the hive.
    {
      const w = tutorialWorld('blue', BB_DEFAULT_SPEC, '2d');
      BIOBUZZ_TUTORIAL.steps.find((q) => q.id === 'shoot')!.stage?.(w, 0);
      const r = w.robots[0]!;
      r.hopper = ['yellow'];
      // wherever the turret is on target from
      const drawn = (hide: boolean): boolean => {
        let path = false;
        const noop = (): void => undefined;
        const ctx = new Proxy({} as Record<string, unknown>, {
          get: (q, key) => (key === 'setLineDash' ? (v: number[]) => { if (v.length === 2 && v[0] === SHOT_DASH) path = true; } : key in q ? q[key as string] : key === 'createLinearGradient' || key === 'createRadialGradient' ? () => ({ addColorStop: noop }) : key === 'measureText' ? () => ({ width: 10 }) : noop),
          set: (q, key, v) => { q[key as string] = v; return true; },
        });
        // the canopy is drawn through a canvas of its own
        const g = globalThis as Record<string, unknown>;
        const had = g.document;
        g.document = { createElement: () => ({ width: 0, height: 0, getContext: () => ctx, style: {} }) };
        try {
          drawBiobuzzBalls(ctx as unknown as CanvasRenderingContext2D, w, { x: 0, y: 1 }, 0, hide);
        } finally {
          if (had === undefined) delete g.document;
          else g.document = had;
        }
        return path;
      };
      let ready = false;
      for (let f = 0; f < 240 && !ready; f++) {
        biobuzzStep(w, SIM_DT, new Map([[0, cmd({})]]));
        ready = drawn(false);
      }
      const ret = buildBiobuzzReticle();
      const line = ret.group.userData.path as { visible: boolean };
      updateBiobuzzReticle(ret, w, 0, true, false);
      const shown3 = line.visible;
      updateBiobuzzReticle(ret, w, 0, true, true);
      check('shot path: a made shot draws it in both views, and a step not about shooting hides it in both', ready && !drawn(true) && shown3 && !line.visible, JSON.stringify({ ready, hid: !drawn(true), shown3, now3: line.visible }));
      ret.dispose();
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
      // ── NO INTAKE AND NOTHING LEFT TO SHOOT: BACK TO THE LOADING ZONE, NOT TO THE TILES ──
      // The marker went to the nearest loose artifact, which such a robot can only shove about: the
      // step had no way out, and shoving them drew fouls.
      for (const alliance of ['blue', 'red'] as const) {
        const w = decodeWorld(alliance, NONE);
        const runner = new TutorialRunner(dec, NONE);
        runner.advance(true);
        runner.stage(w, 0);
        const r = w.robots[0]!;
        const id = runner.step?.id;
        // every preload spent and off the field
        const gone = new Set(w.balls.filter((b) => b.state.kind === 'held' && b.state.robot === 0).map((b) => b.id));
        w.balls = w.balls.filter((b) => !gone.has(b.id));
        r.hopper.length = 0;
        const t0 = runner.target(w, 0);
        const line = runner.step?.coach?.(w, 0, touch) ?? null;
        const idle = runner.step?.cueIdle?.(w, 0) === true;
        let t = 0;
        for (; t < 60 * 60 && runner.phase === 'active'; t++) {
          decStepWorld(w, decPilot(runner.step!, w, r, runner.target(w, 0)));
          runner.tick(w, 0);
        }
        const f = w.match.fouls[alliance];
        check(
          `DECODE: a robot with no intake that misses with everything is sent to its loading zone, reloads, scores, and is billed nothing (${alliance})`,
          id === 'score' && t0?.kind === 'zone' && t0.label === 'Loading zone' && !!line && /loading zone/.test(hintText(line)) && idle && runner.phase !== 'active' && f.minor === 0 && f.major === 0,
          `${id}: ${t0?.label}; ${line ? hintText(line) : 'silent'}; ${runner.phase} after ${secs(t)}; ${f.minor}/${f.major}`,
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
  {
    // ── THE LESSON TEXT AND MARKERS, AFTER THE 2026-12-27 AUDIT ──
    const said = (h: Hint | null | undefined): string => (h ? hintText(h) : '');
    const decAt = (id: string): TutorialStep => DECODE_TUTORIAL.steps.find((s) => s.id === id)!;
    const shootStep = bbStep('shoot');
    for (const alliance of ['blue', 'red'] as const) {
      const side = alliance === 'blue' ? 1 : -1;
      {
        // A HIVE TIPPED ON THE WAY HERE: the cell that is up starts empty and needs 8. One pollen aboard
        // turned the marker back to the ring, so the player carried them over one at a time.
        const w = tutorialWorld(alliance, BB_DEFAULT_SPEC, '2d');
        shootStep.stage?.(w, 0);
        const r = w.robots[0]!;
        w.biobuzz!.hives[alliance].contents = [];
        const ring = centreOf(shootStep.target!(w, 0)!);
        const held = w.balls.filter((b) => b.state.kind === 'held' && b.state.robot === 0);
        const cap = held.length;
        for (const b of held.slice(1)) {
          b.state = { kind: 'ground' };
          b.pos = { x: 20 * side, y: 20 * side };
          b.z = 0;
        }
        r.hopper.length = 1;
        const one = shootStep.target?.(w, 0)?.label;
        const idle = shootStep.cueIdle?.(w, 0);
        const bumped = held[1];
        r.heading = Math.atan2(20 * side - r.pos.y, 20 * side - r.pos.x);
        const line = said(shootStep.coach?.(w, 0, kb));
        // under 3D physics a ball riding up the intake is 'flight' too: it is not a shot
        bumped.state = { kind: 'flight', target: alliance };
        const riding = shootStep.target?.(w, 0)?.label;
        bumped.state = { kind: 'flight', target: alliance, by: alliance };
        const shot = shootStep.target?.(w, 0)?.label;
        bumped.state = { kind: 'ground' };
        const was = { ...r.pos };
        r.pos = { ...ring };
        const volley = shootStep.target?.(w, 0)?.label;
        r.pos = was;
        for (const b of held.slice(1)) capturePollen(w, r, b);
        const full = shootStep.target?.(w, 0)?.label;
        // full, and still short of the ring: it is the marker's turn, not SHOOT's
        const early = shootStep.cueIdle?.(w, 0);
        r.pos = { ...ring };
        check(
          `shoot: after an early tip the marker stays on pollen until the hopper is full, the card says why it is 8, and SHOOT does not pulse (${alliance})`,
          cap === 4 && one === 'Pollen' && idle === true && line === 'The hive has tipped. This side needs 8 pollen, so pick up 3 more.' && riding === 'Pollen' && shot === 'Shoot from here' && volley === 'Shoot from here' && r.hopper.length === 4 && full === 'Shoot from here' && early === true && shootStep.cueIdle?.(w, 0) === false,
          JSON.stringify({ cap, one, idle, line, riding, shot, volley, full }),
        );
      }
      {
        // it opens in the garden's corner: the balls there score where they lie, and there is no room to turn
        const w = tutorialWorld(alliance, BB_DEFAULT_SPEC, '2d');
        shootStep.stage?.(w, 0);
        const r = w.robots[0]!;
        w.biobuzz!.hives[alliance].contents = [];
        const loose = w.balls.filter((b) => b.state.kind === 'held' && b.state.robot === 0);
        for (const b of loose) {
          b.state = { kind: 'ground' };
          b.pos = { x: 10 * side, y: 55 * side };
        }
        r.hopper.length = 0;
        r.pos = { x: 60 * side, y: 62 * side };
        const t = shootStep.target?.(w, 0);
        check(`shoot: out of pollen beside the garden, the marker is a ball in the open and not one that already scores (${alliance})`, t?.label === 'Pollen' && Math.abs(centreOf(t).x) < 12, JSON.stringify(t));
      }
      {
        // THE NECTAR STEP went quiet, and could not be finished, once the nectar was shot or the tube turned
        const step = bbStep('nectar');
        const w = tutorialWorld(alliance, boxTubeSpec(), '2d');
        step.stage?.(w, 0);
        const r = w.robots[0]!;
        const h0 = r.heading;
        const quiet = step.coach?.(w, 0, kb) ?? null;
        const pulses = step.cueIdle?.(w, 0) === false;
        r.heading = h0 + 1;
        const turned = said(step.coach?.(w, 0, touch));
        r.heading = h0;
        r.hopper = r.hopper.filter((c) => c !== alliance);
        const gone = [kb, pad, touch].map((c) => said(step.coach?.(w, 0, c)));
        const key = control(kb, 'restart', 'restart').key;
        check(
          `nectar: silent as staged, says to turn the box tube when it is off the flower, and how to get a lost nectar back (${alliance})`,
          quiet === null && pulses && step.coachS === 1.5 && turned === 'Turn your box tube to the flower with the TURN stick.' && gone[0] === `Your nectar is gone. Press ${key} to get it back.` && gone[2] === 'Your nectar is gone. Reset step gives it back.' && step.cueIdle?.(w, 0) === true,
          JSON.stringify({ quiet: said(quiet), pulses, turned, gone }),
        );
      }
      {
        // PLACING IT IS NOT LOSING IT: under 3D physics the hopper is one tick ahead of the flower's stack
        const step = bbStep('nectar');
        const w = tutorialWorld(alliance, boxTubeSpec(), '3d');
        step.stage?.(w, 0);
        const r = w.robots[0]!;
        const wrong: string[] = [];
        let k = 0;
        for (; k < 20 * 60 && !step.done(w, 0); k++) {
          biobuzzStep(w, SIM_DT, new Map([[0, bbPilot(step, w, r, step.target?.(w, 0) ?? null)]]));
          if (step.done(w, 0)) break;
          const line = said(step.coach?.(w, 0, kb));
          if (/gone/.test(line) || step.cueIdle?.(w, 0)) wrong.push(`tick ${k}: ${line}`);
        }
        check(`nectar: a player who places it is never told it is gone (${alliance}, 3D)`, step.done(w, 0) && wrong.length === 0, `${k} ticks; ${wrong.join('; ')}`);
      }
      {
        // THE OTHER GARDEN IS THE SAME CORNER: a scripted player was pinned in it for 15 s
        const w = tutorialWorld(alliance, BB_DEFAULT_SPEC, '2d');
        shootStep.stage?.(w, 0);
        const r = w.robots[0]!;
        w.biobuzz!.hives[alliance].contents = [];
        for (const b of w.balls.filter((q) => q.state.kind === 'held' && q.state.robot === 0)) {
          b.state = { kind: 'ground' };
          b.pos = { x: 50 * side, y: 45 * side };
        }
        // and one in a corner with no garden in it
        const spare = w.balls.find((q) => q.state.kind === 'ground' && q.pos.x === 50 * side)!;
        spare.pos = { x: 68 * side, y: -69 * side };
        r.hopper.length = 0;
        const from = [
          { x: -52 * side, y: -57 * side },
          { x: 57 * side, y: -57 * side },
        ];
        const at = from.map((p) => {
          r.pos = p;
          const t = shootStep.target?.(w, 0);
          return t ? centreOf(t) : { x: 0, y: 0 };
        });
        check(`shoot: out of pollen beside the other garden or an empty corner, the marker is not a ball in that corner (${alliance})`, at.every((c) => c.x !== 0 && Math.min(Math.abs(c.x), Math.abs(c.y)) < 58), JSON.stringify(at));
      }
      {
        // SIDE ROLLERS, 3D, A POLLEN ON THE WALL: met between the rollers it never goes in, and the card was silent
        const w = tutorialWorld(alliance, sideRollerSpec(), '3d');
        shootStep.stage?.(w, 0);
        const r = w.robots[0]!;
        const held = w.balls.filter((b) => b.state.kind === 'held' && b.state.robot === 0);
        w.balls = w.balls.filter((b) => b.state.kind !== 'ground' && (b === held[0] || !held.includes(b)));
        held[0].state = { kind: 'ground' };
        held[0].pos = { x: 0, y: 69.27 * side };
        held[0].z = 0;
        r.hopper.length = 0;
        r.pos = { x: 0, y: 50 * side };
        r.heading = (Math.PI / 2) * side;
        const far = said(shootStep.coach?.(w, 0, kb));
        for (let k = 0; k < 180; k++) biobuzzStep(w, SIM_DT, new Map([[0, cmd({ driveY: 0.6, intake: true })]]));
        const lines = [shootStep, bbStep('capture')].map((s) => said(s.coach?.(w, 0, kb)));
        check(`pollen: side rollers held against one on the wall are told to line a roller up, and only then (${alliance}, 3D)`, r.hopper.length === 0 && !/side roller/.test(far) && lines.every((l) => l.startsWith('Line up a side roller')), JSON.stringify({ hop: r.hopper.length, far, lines }));
      }
      {
        // THE LOADING-ZONE LEAD POINTED BACKWARDS: level with the zone and past the lane, a loose artifact
        // in the way bent it back to the lane, which lies on the same line
        const step = decAt('load');
        const w = decodeWorld(alliance, coerceSpec({ ...DEFAULT_SPEC, intake: 'none' } as RobotSpec, DEFAULT_SPEC, 'decode'));
        step.stage?.(w, 0);
        const r = w.robots[0]!;
        r.pos = { x: 32 * side, y: -60 };
        const b = w.balls.find((q) => q.state.kind === 'ground')!;
        b.pos = { x: 44 * side, y: -60 };
        const t = step.target?.(w, 0) ?? null;
        r.pos = { x: 32 * side, y: -20 };
        b.pos = { x: 46 * side, y: -40 };
        const bent = step.target?.(w, 0) ?? null;
        check(`DECODE: the lead to the loading zone never bends back behind a robot that is level with it (${alliance})`, t?.label === 'Loading zone' && !t.via?.length && !!bent?.via?.length, `${JSON.stringify(t)}; ${JSON.stringify(bent)}`);
      }
      {
        // THE ROBOT'S OWN HALF HAS NONE LEFT: the marker and the line both went away at 2 / 3
        const step = decAt('intake');
        const w = decodeWorld(alliance, DEFAULT_SPEC);
        step.stage?.(w, 0);
        w.balls = w.balls.filter((b) => b.state.kind === 'ground' && b.pos.x * side < 0);
        const t = step.target?.(w, 0) ?? null;
        for (let k = 0; k < 40 * 60 && !step.done(w, 0); k++) decodeStep(w, SIM_DT, new Map([[0, decodePilot(w.robots[0]!, step.target?.(w, 0) ?? null)]]));
        const f = w.match.fouls[alliance];
        check(`DECODE: with nothing left on the robot’s own half the marker goes to the other one, and following it finishes the step with no foul (${alliance})`, t?.label === 'Artifact' && centreOf(t).x * side < 0 && step.done(w, 0) && f.minor + f.major === 0, `${JSON.stringify(t)}; ${w.robots[0]!.hopper.length} held; ${f.minor}/${f.major}`);
        w.balls = [];
        w.robots[0]!.hopper.length = 1;
        const none = [said(step.coach?.(w, 0, kb)), said(step.coach?.(w, 0, touch))];
        w.robots[0]!.hopper.length = 0;
        none.push(said(decAt('score').coach?.(w, 0, touch)));
        check(`DECODE: with no loose artifact anywhere the card says how to put them back (${alliance})`, step.target?.(w, 0) === null && none.every((l) => /^No artifacts left to pick up\. (Press .+ to put|Reset step puts) them back\.$/.test(l)), none.join(' | '));
      }
      {
        // THE AUDIT'S G417 PILOT: from the launch zone, empty, at the marker on a full stick, and let go of a
        // reaction time after the third one is in. Sent to the row beside the gate it drew the MAJOR.
        const bad: string[] = [];
        for (const intake of ['sloped', 'vector', 'triangle'] as const)
          for (const late of [12, 24]) {
            const spec = coerceSpec({ ...DEFAULT_SPEC, intake } as RobotSpec, DEFAULT_SPEC, 'decode');
            const w = decodeWorld(alliance, spec);
            const r = w.robots[0]!;
            w.balls = w.balls.filter((b) => b.state.kind !== 'held');
            r.hopper.length = 0;
            r.pos = { x: 26 * side, y: 36 };
            r.heading = Math.PI / 2;
            const step = decAt('intake');
            let last = cmd({});
            let full = -1;
            for (let k = 0; k < 20 * 60 && (full < 0 || k - full < 90); k++) {
              const t = step.target?.(w, 0) ?? null;
              if (full < 0 && t) {
                const c = centreOf(t);
                const err = wrapAngle(Math.atan2(c.y - r.pos.y, c.x - r.pos.x) - r.heading);
                last = cmd({ intake: true, rotate: Math.max(-1, Math.min(1, err * 2)), driveY: Math.abs(err) < 0.35 ? 1 : 0 });
              } else if (k - full > late) last = cmd({});
              decodeStep(w, SIM_DT, new Map([[0, last]]));
              if (full < 0 && step.done(w, 0)) full = k;
            }
            if (full < 0 || w.match.fouls[alliance].major > 0) bad.push(`${intake}/${late}: full at ${full}, ${w.match.fouls[alliance].major} major`);
          }
        check(`DECODE: the collect marker followed at full stick and let go of late never costs the opponent’s gate (${alliance})`, bad.length === 0, bad.join('; '));
      }
    }

    // WHICH WAY IS FORWARD, in both games. Flip front makes it the back; a tank is driven off its nose on
    // either drive style; and a tank on one side each never passes through the flip, except on touch.
    // one sentence in both games: it covers left and right as well
    const face = 'You drive the way your robot faces.';
    const back = 'Forward is your robot’s back now.';
    const forwardIn = [bbStep('turn'), decAt('drive')];
    const wrongWay: string[] = [];
    for (const s of forwardIn)
      for (const [name, c, want] of [
        ['robot-centric', { ...kb, fieldCentric: false }, face],
        ['flipped', { ...kb, fieldCentric: false, flipped: true }, back],
        ['tank, field-centric', { ...kb, fieldCentric: true, tank: 'arcade' }, face],
        ['tank, flipped', { ...kb, fieldCentric: false, flipped: true, tank: 'arcade' }, back],
        ['tank by sides, flipped', { ...kb, fieldCentric: false, flipped: true, tank: 'sides' }, face],
        ['tank by sides, flipped, touch', { ...touch, fieldCentric: false, flipped: true, tank: 'sides' }, back],
        ['field-centric', { ...kb, fieldCentric: true }, ''],
      ] as [string, TutorialHintCtx, string][]) {
        const t = hintText(s.hint(c));
        if (want ? !t.endsWith(want) : /Forward|You drive/.test(t)) wrongWay.push(`${s.id}/${name}: ${t}`);
      }
    const fw = tutorialWorld('blue', BB_DEFAULT_SPEC, '2d');
    bbStep('drive').stage?.(fw, 0);
    const askFlip = (flipped: boolean): string => said(bbStep('drive').coach?.(fw, 0, { ...kb, fieldCentric: false, flipped }));
    const flippedAtStart = askFlip(true);
    fw.robots[0]!.heading += Math.PI;
    check('forward: both games say it is the back with Flip front on, the nose for a tank on either drive style, and nothing on Field-centric', wrongWay.length === 0 && flippedAtStart.startsWith(back) && askFlip(true) === '' && askFlip(false).startsWith(face), wrongWay.join('; ') || flippedAtStart);

    // A TANK ON ONE SIDE EACH: every line that names a turn reads as a sentence and names no dead key
    const sides: string[] = [];
    const dead = [control(kb, 'rotateCCW').key, control(kb, 'rotateCW').key];
    for (const dev of [kb, pad])
      for (const s of [...BIOBUZZ_TUTORIAL.steps, ...DECODE_TUTORIAL.steps]) {
        const c: TutorialHintCtx = { ...dev, fieldCentric: false, tank: 'sides', alliance: 'blue' };
        const t = hintText(s.hint(c));
        if (words(t) > 25 || /with (and|or|,)|\s{2,}|\.\./.test(t) || (dev === kb && s.id === 'turn' && dead.every((k) => t.includes(k)) && !t.includes(' or '))) sides.push(`${s.id}: ${t}`);
      }
    check('hint: for a tank on one side each every line is 25 words or fewer and names controls that work', sides.length === 0, sides.join('; '));

    // PARK IS NOT NEEDED TO PARK: a pad in hand on a tablet, with Park unbound, lost the whole instruction
    const noPark = cloneBindings(DEFAULT_BINDINGS);
    noPark.pad.park = [];
    const held = hintText(bbStep('park').hint({ ...pad, touch: true, bindings: noPark }));
    check('hint: BIOBUZZ’s park step keeps its instruction with Park unbound on a tablet with a pad, and names PARK only where it is on screen', held === 'Drive any part of your robot onto the marked zone.' && /PARK: it only slows/.test(hintText(bbStep('park').hint(touch))), held);

    // WHEN IT PAYS. Base, the cell and the garden are read once, when the match ends; the nectar bonus is the
    // lowest nectar's, and one placed early goes in and is a foul.
    const nectarStep = bbStep('nectar');
    check(
      'why: every line whose points wait for the end says so, and the nectar line says early is a foul',
      [bbStep('garden'), bbStep('park'), decAt('return')].every((s) => /when the match ends/i.test(s.why ?? '')) &&
        /left in your hive at the end/.test((BIOBUZZ_TUTORIAL.recap ?? []).join()) &&
        /lowest nectar/.test(nectarStep.why ?? '') && /last minute is a foul/.test(nectarStep.why ?? '') && !/bottom/.test(`${nectarStep.why}${nectarStep.recap}`),
      [nectarStep.why, shootStep.why, decAt('return').why].join(' | '),
    );
    check('why (decode): the two scoring words the HUD uses are explained where they first appear', /\(classified\).*ramp by your goal is full \(overflow\)/.test(decAt('score').why ?? ''), decAt('score').why);
  }
  {
    // ── THE INTAKE LIT UP, AND THE LINES THAT SAY SO ──
    const said = (h: Hint | null | undefined): string => (h ? hintText(h) : '');
    const at = (spec: TutorialSpec, id: string): TutorialStep => spec.steps.find((s) => s.id === id)!;
    type Edge = readonly [{ x: number; y: number }, { x: number; y: number }];
    /** an edge back in the robot's own frame, its ends in order */
    const local = (r: RobotState, e: Edge): number[] => {
      const q = e.map((p) => rot({ x: p.x - r.pos.x, y: p.y - r.pos.y }, -r.heading)).sort((a, b) => (Math.abs(a.x - b.x) > 0.01 ? a.x - b.x : a.y - b.y));
      return [q[0].x, q[0].y, q[1].x, q[1].y];
    };
    const same = (a: number[], b: number[]): boolean => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) < 0.05);
    const hull = [{ x: -8, y: -4 }, { x: 8, y: -4 }, { x: 8, y: 9 }, { x: -8, y: 9 }];
    const imported = { v: 1, id: 'b3b3b3b3b3b3b3b3', hull, heightIn: 14, mech: { intakes: [{ edge: 'front', from: -3, to: 7 }] } } as RobotSpec['imported'];

    // BIOBUZZ: one edge a mouth, on the outside of the robot, whichever way the robot is turned
    const bad: string[] = [];
    for (const alliance of ['blue', 'red'] as const)
      for (const intakeMount of ['front', 'back', 'side', 'frontback'] as const) {
        const spec = coerceSpec({ ...BB_DEFAULT_SPEC, intakeMount } as RobotSpec, BB_DEFAULT_SPEC, 'biobuzz');
        const w = tutorialWorld(alliance, spec, '2d');
        const r = w.robots[0]!;
        r.heading = 0.7;
        const f = bbFootprint(spec);
        const got = (at(BIOBUZZ_TUTORIAL, 'turn').target?.(w, 0)?.edges ?? []).map((e) => local(r, e));
        const want = { front: [f.front], back: [-f.rear], frontback: [f.front, -f.rear], side: [f.half, -f.half] }[intakeMount];
        const k = intakeMount === 'side' ? 1 : 0;
        const long = (e: number[]): number => Math.abs(e[3 - k] - e[1 - k]);
        if (got.length !== want.length || !want.every((v) => got.some((e) => Math.abs(e[k] - v) < 0.05 && Math.abs(e[k + 2] - v) < 0.05 && long(e) > 8 && long(e) < 20 && Math.abs(e[1 - k] + e[3 - k]) < 0.05))) bad.push(`${alliance}/${intakeMount}: ${JSON.stringify(got)}`);
      }
    {
      const w = tutorialWorld('blue', coerceSpec({ ...BB_DEFAULT_SPEC, intakeMount: 'front', imported } as RobotSpec, BB_DEFAULT_SPEC, 'biobuzz'), '2d');
      const r = w.robots[0]!;
      const got = (at(BIOBUZZ_TUTORIAL, 'turn').target?.(w, 0)?.edges ?? []).map((e) => local(r, e));
      if (!r.spec.imported || got.length !== 1 || !same(got[0], [8, -3, 8, 7])) bad.push(`imported: ${JSON.stringify(got)}`);
    }
    check('turn: every intake edge of the robot is lit, on its outside, for each mount, both alliances and an off-centre import', bad.length === 0, bad.join('; '));

    // ...and on the collect steps exactly while the card says to turn
    const lit: string[] = [];
    for (const [name, spec, id, w] of [
      ['biobuzz', BIOBUZZ_TUTORIAL, 'capture', tutorialWorld('blue', BB_DEFAULT_SPEC, '2d')],
      ['decode', DECODE_TUTORIAL, 'intake', decodeWorld('red', DEFAULT_SPEC)],
    ] as const) {
      const step = at(spec, id);
      step.stage?.(w, 0);
      const r = w.robots[0]!;
      // DECODE says nothing about turning with any artifact ahead, so its spike rows are off the floor here
      if (name === 'decode') w.balls = w.balls.filter((b) => b.state.kind !== 'ground' || Math.abs(b.pos.x) < 34);
      const h0 = r.heading;
      let on = 0;
      for (let d = 0; d < 360; d += 5) {
        r.heading = wrapAngle(h0 + (d * Math.PI) / 180);
        const turns = /^(Only|Turn to face).*\bTURN\b/.test(said(step.coach?.(w, 0, touch)));
        const edges = step.target?.(w, 0)?.edges;
        if (turns !== !!edges?.length) lit.push(`${name} at ${d}: line ${turns}, edges ${edges?.length ?? 0}`);
        if (turns) on++;
      }
      if (on < 20 || on > 60) lit.push(`${name}: ${on} of 72`);
    }
    check('collect: the intake edge is lit exactly while the card says to turn it, both games', lit.length === 0, lit.slice(0, 4).join('; '));
    {
      const w = decodeWorld('blue', DEFAULT_SPEC);
      const step = at(DECODE_TUTORIAL, 'intake');
      const clear = (q: World): void => void (q.balls = q.balls.filter((b) => b.state.kind !== 'ground' || Math.abs(b.pos.x) < 34));
      step.stage?.(w, 0);
      clear(w); // none ahead of it once it is turned round
      w.robots[0]!.heading = 0.3;
      const e = step.target?.(w, 0)?.edges ?? [];
      const f = footprintExtents(DEFAULT_SPEC);
      const q = e.length === 1 ? local(w.robots[0]!, e[0]) : [];
      const iw = decodeWorld('blue', coerceSpec({ ...DEFAULT_SPEC, imported } as RobotSpec, DEFAULT_SPEC, 'decode'));
      step.stage?.(iw, 0);
      clear(iw);
      iw.robots[0]!.heading = 0.3;
      const ie = step.target?.(iw, 0)?.edges ?? [];
      const iq = ie.length === 1 ? local(iw.robots[0]!, ie[0]) : [];
      check('DECODE: the lit edge is the front of the robot, centred on it, and on an import where its own mouth is', q.length === 4 && Math.abs(q[0] - f.front) < 0.05 && Math.abs(q[2] - f.front) < 0.05 && Math.abs(q[1] + q[3]) < 0.05 && q[3] - q[1] > 6 && q[3] <= f.half + 0.05 && iq.length === 4 && Math.abs(iq[0] - 8) < 0.05 && iq[1] + iq[3] > 1, JSON.stringify([q, iq]));
    }

    // THE PLAYER WHO HAS NOT TURNED IS TOLD WITH WHAT, on every device, before and after the coach speaks
    const turn = at(BIOBUZZ_TUTORIAL, 'turn');
    const tw = tutorialWorld('blue', BB_DEFAULT_SPEC, '2d');
    turn.stage?.(tw, 0);
    const mute: string[] = [];
    for (const c of [kb, pad, touch])
      for (const fieldCentric of [false, true])
        for (const line of [said(turn.hint({ ...c, fieldCentric })), said(turn.coach?.(tw, 0, { ...c, fieldCentric }))])
          if (!line.includes(hintText(turnHint(c))) || !/green side/.test(line) || line.length > 90) mute.push(line);
    const pulses = turn.cueIdle?.(tw, 0) === false;
    const tc = centreOf(turn.target!(tw, 0)!);
    const tr = tw.robots[0]!;
    tr.heading = Math.atan2(tc.y - tr.pos.y, tc.x - tr.pos.x);
    check('turn: hint and coach both name the turn control and the green side, on every device', mute.length === 0, mute.join(' | '));
    check('turn: the TURN stick pulses until the robot faces the marker, and not after', pulses && turn.cueIdle?.(tw, 0) === true);

    // THE 3D RING IS ROUND THE CELL THAT IS UP: its middle is the arm's end, raised by the hive's tilt
    const sw = tutorialWorld('red', BB_DEFAULT_SPEC, '3d');
    at(BIOBUZZ_TUTORIAL, 'shoot').stage?.(sw, 0);
    const z = at(BIOBUZZ_TUTORIAL, 'shoot').target?.(sw, 0)?.aim?.z ?? 0;
    check('shoot: "Your hive" is marked at the height of the up cell', Math.abs(z - (BB3_HIVE_PIVOT_Z + BB_HIVE_CELL_DY * Math.tan(Math.PI / 6))) < 0.1 && z > 45 && z < BB_HIVE_OPEN_Z[1], String(z));

    // THE CONTROLS LIST: a keycap, then what it does, no colon, on one line of a phone's 280 px column. The
    // widths are read off the 844x390 screenshot: 5.4 px a character, and a cap 7.7 px a character and 16.
    const toggle = cloneBindings(DEFAULT_BINDINGS);
    setActionMode(toggle, 'park', 'toggle');
    const wide: string[] = [];
    let most = 0;
    for (const [spec, base, builds] of [
      [BIOBUZZ_TUTORIAL, 'biobuzz', [BB_DEFAULT_SPEC, ...BB_PRESETS, boxTubeSpec(), sideRollerSpec()]],
      [DECODE_TUTORIAL, 'decode', [DEFAULT_SPEC, { ...DEFAULT_SPEC, drivetrain: 'butterfly', flywheel: { mode: 'presets', rpm: [2000, 3000] } } as unknown as RobotSpec]],
    ] as const)
      for (const build of builds)
        for (const c of [kb, pad, touch, { ...kb, bindings: toggle }])
          for (const l of spec.extras!({ ...c, alliance: 'blue', fieldCentric: false }, build)) {
            const px = l.reduce((n, p) => n + (typeof p === 'string' ? p.length * 5.4 : p.key.length * 7.7 + 16), 0);
            most = Math.max(most, px);
            const does = l.slice(1).join('');
            if (typeof l[0] === 'string' || !/^ [a-z][^:]*\.$/.test(does) || px > 280) wide.push(`${base}: ${said(l)} (${px.toFixed(0)})`);
          }
    check(`extras: both games start each line with its keycap, with no colon, and fit a 280 px column (widest ${most.toFixed(0)})`, wide.length === 0, [...new Set(wide)].join(' | '));
    const loose = [...BIOBUZZ_TUTORIAL.recap!, ...DECODE_TUTORIAL.recap!].filter((l) => / each$/.test(l));
    check('recap: a number and its "each" stay on one line', loose.length === 0, loose.join(' | '));
    const long = DECODE_TUTORIAL.steps.filter((s) => s.title.length > 23);
    check('title (decode): 23 characters or fewer, for "Done: <title>" on the 667 px phone’s narrower bar', long.length === 0, long.map((s) => s.title).join(' | '));

    for (const alliance of ['blue', 'red'] as const) {
      const side = alliance === 'blue' ? 1 : -1;
      {
        // THE BASE LINE, for a step that opened partly in: one line, whatever the wheels do at the edge,
        // and the count it names is the count that passes
        const step = at(DECODE_TUTORIAL, 'return');
        const w = decodeWorld(alliance, DEFAULT_SPEC);
        const r = w.robots[0]!;
        r.pos = { x: 45 * side, y: -39 };
        r.heading = 0;
        const base = step.baseline!(w, 0);
        const z = baseZone(alliance);
        const wheels = (): number => wheelContacts(r).filter((p) => p.x > z.x0 && p.x < z.x1 && p.y > z.y0 && p.y < z.y1).length;
        const lines = new Set<string>();
        const wrong: string[] = [];
        const counts = new Set<number>();
        for (let x = 60; x >= 10; x -= 0.5) {
          r.pos.x = x * side;
          lines.add(said(step.coach?.(w, 0, kb)));
          counts.add(wheels());
          const asked = Number(/(\d) wheels/.exec([...lines][0])?.[1] ?? 99);
          if (step.done(w, 0, base) !== wheels() >= asked) wrong.push(`${x}: ${wheels()} in, asked ${asked}`);
        }
        check(`return (decode, ${alliance}): opening partly in base, one steady line names the number of wheels that finishes the step`, base > 0 && base < 4 && step.coachS === 0 && counts.size >= 3 && lines.size === 1 && wrong.length === 0, `${base} in at the start, seen ${[...counts].join()}; ${[...lines].join(' | ')}; ${wrong.slice(0, 3).join('; ')}`);
      }
      {
        // THE FULL-ROBOT WARNING HOLDS: driven beside loose artifacts with a wandering heading, its cause comes and
        // goes tick by tick, and the line must not. It goes for good once the robot stops.
        const step = at(DECODE_TUTORIAL, 'return');
        const w = decodeWorld(alliance, DEFAULT_SPEC);
        const r = w.robots[0]!;
        r.pos = { x: 28 * side, y: -12.8 };
        let last = false;
        let since = -999;
        let short = 0;
        let ups = 0;
        for (let k = 0; k < 300; k++) {
          w.tick = k;
          // 3 ticks at the artifact, 3 away from it, for 3 s, then still
          r.vel = { x: k < 180 ? side * (k % 6 < 3 ? 40 : -40) : 0, y: 0 };
          const up = /around loose/.test(said(step.coach?.(w, 0, kb)));
          if (up !== last) {
            if (up) ups++;
            if (k - since < 60) short++;
            since = k;
            last = up;
          }
        }
        check(`return (decode, ${alliance}): the full-robot warning does not flicker with the robot's path, and goes once it stops`, ups === 1 && short === 0 && !last, `up ${ups} times, ${short} changes inside a second of the last, ${last ? 'still up' : 'gone'} at the end`);
      }
      {
        // OPENED WITH EVERY WHEEL IN, and rolled out: the hint asks for a wheel, so a wheel passes. And the line
        // a partly-in robot gets is there before the runner's first tick has read the baseline.
        const step = at(DECODE_TUTORIAL, 'return');
        const w = decodeWorld(alliance, DEFAULT_SPEC);
        const r = w.robots[0]!;
        r.pos = { x: 33 * side, y: -39 };
        r.heading = 0;
        const base = step.baseline!(w, 0);
        r.pos = { x: 5 * side, y: -39 };
        const out = step.done(w, 0, base);
        r.pos = { x: 45 * side, y: -39 };
        const some = step.done(w, 0, base);
        const line = said(step.coach?.(w, 0, kb));
        const fresh = decodeWorld(alliance, DEFAULT_SPEC);
        fresh.robots[0]!.pos = { x: 45 * side, y: -39 };
        fresh.robots[0]!.heading = 0;
        const first = said(step.coach?.(fresh, 0, kb));
        step.baseline!(fresh, 0);
        const second = said(step.coach?.(fresh, 0, kb));
        check(`return (decode, ${alliance}): opened with all four wheels in, one wheel passes as the hint says; opened partly in, the line is the same before and after the first tick`, base === 4 && !out && some && line === '' && /wheels in the/.test(first) && first === second, `${base} in; out ${out}, some ${some}, "${line}"; "${first}" then "${second}"`);
      }
      {
        // THE COLLECT MARKER HOLDS STILL: from the launch zone, facing the row and sliding into it, it
        // hardly ever leaves a loose artifact for another (7 times in these 12 runs before, 2 now)
        const step = at(DECODE_TUTORIAL, 'intake');
        const jumpy: string[] = [];
        let jumps = 0;
        for (const intake of ['sloped', 'vector', 'triangle'] as const)
          for (const [x, y] of [[0, 20], [10, 30], [20, 34], [0, 40]]) {
            const w = decodeWorld(alliance, coerceSpec({ ...DEFAULT_SPEC, intake } as RobotSpec, DEFAULT_SPEC, 'decode'));
            const r = w.robots[0]!;
            w.balls = w.balls.filter((b) => b.state.kind !== 'held');
            r.hopper.length = 0;
            r.pos = { x: x * side, y };
            r.heading = Math.PI / 2 + (side * Math.PI) / 2; // as the score step leaves it: up the screen
            let faced = false;
            const seen: number[] = [];
            let left = 0;
            let k = 0;
            for (; k < 12 * 60 && !step.done(w, 0); k++) {
              const t = step.target?.(w, 0);
              if (!t) break;
              const c = centreOf(t);
              const id = w.balls.find((b) => b.state.kind === 'ground' && hyp(b.pos.x - c.x, b.pos.y - c.y) < 0.01)?.id ?? -1;
              const last = seen[seen.length - 1];
              if (id !== last) {
                if (last !== undefined && w.balls.find((b) => b.id === last)?.state.kind === 'ground') left++;
                seen.push(id);
              }
              const p = leadPoint(t);
              const err = wrapAngle(Math.atan2(p.y - r.pos.y, p.x - r.pos.x) - r.heading);
              if (Math.abs(err) < 0.2) faced = true;
              decodeStep(w, SIM_DT, new Map([[0, faced ? cmd({ intake: true, driveY: Math.cos(err), driveX: -Math.sin(err) }) : cmd({ intake: true, rotate: Math.max(-1, Math.min(1, err * 2)) })]]));
            }
            jumps += left;
            if (!step.done(w, 0) || left > 1) jumpy.push(`${intake} from ${x},${y}: ${seen.join('>')} (${left} left loose), ${secs(k)}`);
          }
        check(`DECODE: the collect marker does not jump about while the robot goes through the row (${alliance})`, jumpy.length === 0 && jumps <= 2, `${jumps} jumps; ${jumpy.join('; ')}`);
      }
    }
  }

  // ═══════════════════════════════════════════════════════════════════════════
  section('a marker on a loose ball stays on it, and a line at a limit does not blink');
  // ═══════════════════════════════════════════════════════════════════════════
  {
    const said = (h: Hint | null | undefined): string => (h ? hintText(h) : '');
    const at = (w: World, run: TutorialRunner): string => {
      const t = run.target(w, 0);
      if (!t) return 'none';
      if (t.kind !== 'spot') return t.label;
      return String(w.balls.find((b) => hyp(b.pos.x - t.x, b.pos.y - t.y) < 0.01)?.id ?? t.label);
    };
    const opened = (spec: TutorialSpec, robot: RobotSpec, id: string, w: World): TutorialRunner => {
      const run = new TutorialRunner(spec, robot);
      while (run.step && run.step.id !== id) run.advance(true);
      run.stage(w, 0);
      return run;
    };
    for (const alliance of ['blue', 'red'] as const) {
      const side = alliance === 'blue' ? 1 : -1;
      const put = (b: World['balls'][number], x: number, y: number): void => {
        b.state = { kind: 'ground' };
        b.pos = { x: x * side, y: y * side };
        b.z = 0;
      };
      const pollen = (w: World): World['balls'] => w.balls.filter((b) => b.state.kind === 'ground' && bbKindOf(b) === 'pollen');
      {
        // the last pollen of the row rides up the intake: 3D physics has it in 'flight' for some ticks
        const w = tutorialWorld(alliance, BB_DEFAULT_SPEC, '2d');
        const run = opened(BIOBUZZ_TUTORIAL, BB_DEFAULT_SPEC, 'capture', w);
        const r = w.robots[0]!;
        const row = pollen(w).filter((b) => Math.abs(b.pos.y * side - 42) < 1 && Math.abs(b.pos.x) < 50);
        for (const b of row.slice(1)) {
          b.pos = { ...r.pos };
          capturePollen(w, r, b);
        }
        put(row[0], 0, 42);
        r.pos = { x: -2 * side, y: 30 * side };
        const before = at(w, run);
        row[0].state = { kind: 'flight' };
        row[0].z = 4;
        const riding = at(w, run);
        row[0].z = 30;
        const high = at(w, run);
        check(`marker (${alliance}): a pollen on its way up the intake keeps the marker, and one high in the air has none`, before === String(row[0].id) && riding === before && high !== before, `${before} ${riding} ${high}`);
      }
      {
        // the shoot step, hopper empty, two pollen at like distances and the robot swaying between them
        const w = tutorialWorld(alliance, BB_DEFAULT_SPEC, '2d');
        const run = opened(BIOBUZZ_TUTORIAL, BB_DEFAULT_SPEC, 'shoot', w);
        const r = w.robots[0]!;
        const [a, b] = pollen(w);
        for (const h of w.balls) if (h.state.kind === 'held') h.state = { kind: 'stock', alliance };
        r.hopper.length = 0;
        put(a, 30, 0);
        put(b, 50, 0);
        const seen: string[] = [];
        for (let t = 0; t < 120; t++) {
          r.pos = { x: (40 + 3 * Math.sin(t * 0.4)) * side, y: 10 * side };
          const m = at(w, run);
          if (seen[seen.length - 1] !== m) seen.push(m);
        }
        check(`marker (${alliance}): the shoot step's pollen marker does not swap between two at like distances`, seen.length === 1 && [String(a.id), String(b.id)].includes(seen[0]), seen.join('>'));
      }
      {
        // "Drive to the marker first" comes at 26 in and goes at the spot
        const w = tutorialWorld(alliance, BB_DEFAULT_SPEC, '2d');
        const run = opened(BIOBUZZ_TUTORIAL, BB_DEFAULT_SPEC, 'shoot', w);
        const r = w.robots[0]!;
        const c = centreOf(run.target(w, 0)!);
        const seen: string[] = [];
        for (let t = 0; t < 400; t++) {
          const d = t < 300 ? 26 + 2 * Math.sin(t * 0.7) : 5;
          r.pos = { x: c.x, y: c.y + d * Math.sign(c.y) * -1 };
          run.tick(w, 0);
          const line = said(run.view(kb, w, 0).coach);
          if (t > 120 && seen[seen.length - 1] !== line) seen.push(line);
        }
        check(`shoot (${alliance}): a robot at the limit of "Drive to the marker first" does not see it blink, and at the spot it is gone`, seen.length === 2 && /^Drive to the marker/.test(seen[0]) && seen[1] === '', seen.join(' > '));
      }
      {
        // a tank with side intakes that has driven past one of the row
        const spec = coerceSpec({ ...BB_DEFAULT_SPEC, drivetrain: 'tank', intakeMount: 'side' } as RobotSpec, BB_DEFAULT_SPEC, 'biobuzz');
        const w = tutorialWorld(alliance, spec, '2d');
        const run = opened(BIOBUZZ_TUTORIAL, spec, 'capture', w);
        const r = w.robots[0]!;
        // five seconds: this build's line waits for its hint to be read (`PASS_READ_S`)
        for (let t = 0; t < 300; t++) run.tick(w, 0);
        const staged = [said(run.view(touch, w, 0).coach), at(w, run)];
        r.pos = { x: 15 * side, y: 20 * side };
        const missed = [said(run.view(touch, w, 0).coach), run.target(w, 0)?.kind];
        const v = tutorialWorld(alliance, spec, '2d');
        const shoot = opened(BIOBUZZ_TUTORIAL, spec, 'shoot', v);
        const q = v.robots[0]!;
        for (const h of v.balls) if (h.state.kind === 'held') h.state = { kind: 'stock', alliance };
        q.hopper.length = 0;
        for (let t = 0; t < 120; t++) shoot.tick(v, 0);
        const dry = said(shoot.view(touch, v, 0).coach);
        check(
          `collect (${alliance}): a tank with side intakes that missed one is told to drive close past it, and is never told to turn a side to it`,
          staged[0] === '' && staged[1] === 'Pollen' && /^Your intakes are on your sides\. Drive close past/.test(String(missed[0])) && missed[1] === 'spot' && /^Out of pollen\. Drive close past/.test(dry) && Math.max(words(String(missed[0])), words(dry)) <= 16,
          JSON.stringify([staged, missed, dry]),
        );
      }
      {
        // DECODE: one rolling to and fro over the line past which an artifact counts as at the wall
        const w = decodeWorld(alliance, DEFAULT_SPEC);
        const run = opened(DECODE_TUTORIAL, DEFAULT_SPEC, 'intake', w);
        const r = w.robots[0]!;
        const d = Math.sign(r.pos.x);
        const [a, b] = w.balls.filter((x) => x.state.kind === 'ground');
        w.balls = [a, b];
        r.pos = { x: 45 * d, y: -50 };
        a.pos = { x: 63 * d, y: -45 };
        b.pos = { x: 30 * d, y: -62 };
        r.heading = d > 0 ? 0 : Math.PI;
        const first = at(w, run);
        const seen: string[] = [first];
        for (let t = 0; t < 120; t++) {
          a.pos.x = (64 + 1.5 * Math.sin(t * 0.5)) * d;
          const m = at(w, run);
          if (seen[seen.length - 1] !== m) seen.push(m);
        }
        // and two at like distances
        a.pos = { x: 30 * d, y: -62 };
        b.pos = { x: 30 * d, y: -38 };
        r.heading = d > 0 ? Math.PI : 0;
        const pair: string[] = [];
        for (let t = 0; t < 120; t++) {
          r.pos = { x: 45 * d, y: -50 + 0.8 * Math.sin(t * 0.4) };
          const m = at(w, run);
          if (pair[pair.length - 1] !== m) pair.push(m);
        }
        check(`DECODE marker (${alliance}): it does not leave and come back for an artifact at the edge of the wall, nor swap between two at like distances`, seen.length === 1 && first === String(a.id) && pair.length === 1, `${seen.join('>')} | ${pair.join('>')}`);
      }
    }
  }

  // ═══════════════════════════════════════════════════════════════════════════
  section('turn advice is steady, and the collect marker can always be driven at');
  // ═══════════════════════════════════════════════════════════════════════════
  {
    const STEADY = Math.round(TUTORIAL_STEADY_S / SIM_DT);
    const said = (h: Hint | null | undefined): string => (h ? hintText(h) : '');
    /** the shortest time, in ticks, between two changes; Infinity with fewer than two */
    const shortest = (at: number[]): number => at.slice(1).reduce((m, t, i) => Math.min(m, t - at[i]), Infinity);

    {
      // THE MACHINE: a yes or no that flips every 3 ticks, read off the card and the marker each tick
      let raw = false;
      let gone = false;
      const { spec, flags } = synth([
        {
          id: 'a',
          coachS: 1,
          turn: () => raw,
          coach: (_w, _id, _c, turn) => (gone ? ['Gone.'] : turn ? ['Turn.'] : null),
          target: (_w, _id, turn) => ({ kind: 'spot', x: 0, y: 0, r: 5, label: 'Here', ...(turn ? { edges: [[{ x: 0, y: 0 }, { x: 1, y: 0 }]] as const } : {}) }),
        },
      ]);
      const run = new TutorialRunner(spec, BB_DEFAULT_SPEC);
      run.stage(dummy, 0);
      const line = (): string => said(run.view(kb, dummy, 0).coach);
      const lit = (): boolean => !!run.target(dummy, 0)?.edges;
      raw = true;
      let early = false;
      let apart = 0;
      for (let t = 1; t < 60; t++) {
        run.tick(dummy, 0);
        if (line() !== '' || lit()) early = true;
      }
      raw = false;
      for (let t = 0; t < 60; t++) run.tick(dummy, 0);
      raw = true;
      run.tick(dummy, 0);
      const atOnce = line() === 'Turn.' && lit();
      const changes: number[] = [0];
      let was = line();
      for (let t = 1; t < 600; t++) {
        raw = t % 6 < 3;
        run.tick(dummy, 0);
        const now = line();
        if ((now === 'Turn.') !== lit()) apart++;
        if (now !== was) changes.push(t);
        was = now;
      }
      check('steady: neither the turn line nor the edges show before the line may speak, and a first change shows at once', !early && atOnce, `early ${early}, at once ${atOnce}`);
      check(`steady: an answer that flips every 3 ticks changes the card at most every ${TUTORIAL_STEADY_S}s, and the line and the edges always agree`, changes.length > 2 && shortest(changes) >= STEADY && apart === 0, `${changes.length} changes, shortest ${shortest(changes)} ticks, ${apart} ticks apart`);
      // wait for a fresh yes, then: another line is not held back by it, and success clears it all
      raw = true;
      for (let t = 0; t < 40; t++) run.tick(dummy, 0);
      raw = false;
      for (let t = 0; t < 40; t++) run.tick(dummy, 0);
      raw = true;
      run.tick(dummy, 0);
      const fresh = line();
      gone = true;
      const other = line();
      gone = false;
      flags.a = true;
      run.tick(dummy, 0);
      check('steady: a different line speaks the moment it is true, and a done step keeps neither line nor edges', fresh === 'Turn.' && other === 'Gone.' && line() === '' && !lit() && run.phase === 'success', `${fresh} ${other} "${line()}" ${lit()}`);
    }

    // THE REAL STEPS: at the limit, and circling a ball. Before: the line changed on almost every crossing
    for (const alliance of ['blue', 'red'] as const)
      for (const [game, spec, id, robot, mk] of [
        ['biobuzz', BIOBUZZ_TUTORIAL, 'capture', BB_DEFAULT_SPEC, () => tutorialWorld(alliance, BB_DEFAULT_SPEC, '2d')],
        ['decode', DECODE_TUTORIAL, 'intake', DEFAULT_SPEC, () => decodeWorld(alliance, DEFAULT_SPEC)],
      ] as const) {
        const drive = (off: (t: number) => number): { at: number[]; apart: number; w: World; run: TutorialRunner } => {
          const w = mk();
          const run = new TutorialRunner(spec, robot);
          while (run.step && run.step.id !== id) run.advance(true);
          run.stage(w, 0);
          const r = w.robots[0]!;
          if (game === 'decode') w.balls = w.balls.filter((b) => b.state.kind !== 'ground' || Math.abs(b.pos.x) < 34); // no spike row ahead as it swings
          const c = centreOf(run.target(w, 0)!);
          const to = Math.atan2(c.y - r.pos.y, c.x - r.pos.x);
          const at: number[] = [];
          let was = '';
          let apart = 0;
          for (let t = 0; t < 600; t++) {
            r.heading = wrapAngle(to + (off(t) * Math.PI) / 180);
            run.tick(w, 0);
            const now = said(run.view(touch, w, 0).coach);
            if (/(lit|green) side/.test(now) !== !!run.target(w, 0)?.edges?.length) apart++;
            if (t > 120 && now !== was) at.push(t);
            was = now;
          }
          return { at, apart, w, run };
        };
        const limit = drive((t) => 60 + 4 * Math.sin(t * 0.9));
        const round = drive((t) => 60 + 60 * Math.sin(t * 0.35));
        check(`steady (${game}, ${alliance}): a robot sitting at the turn limit sees no blinking line`, limit.at.length <= 1 && limit.apart === 0, `${limit.at.length} changes, ${limit.apart} ticks apart`);
        check(`steady (${game}, ${alliance}): a robot swinging across it sees no change undone within ${TUTORIAL_STEADY_S}s, and the lit edge goes with the line`, round.at.length > 1 && shortest(round.at) >= STEADY && round.apart === 0, `${round.at.length} changes, shortest ${shortest(round.at)} ticks, ${round.apart} ticks apart`);
        if (game === 'decode') {
          // the last loose artifact goes: said on that tick, whatever was up
          const { w, run } = drive(() => 120);
          const before = said(run.view(kb, w, 0).coach);
          w.balls = w.balls.filter((b) => b.state.kind !== 'ground');
          const after = said(run.view(kb, w, 0).coach);
          check(`steady (decode, ${alliance}): "No artifacts left" does not wait for the turn line`, /^Turn to face/.test(before) && /^No artifacts left/.test(after) && !run.target(w, 0), `${before} | ${after}`);
        }
      }

    for (const alliance of ['blue', 'red'] as const) {
      const side = alliance === 'blue' ? 1 : -1;
      /** the collect step with the two middle pollen taken, the robot between the two left */
      const ends = (): { w: World; run: TutorialRunner; r: RobotState; left: World['balls'] } => {
        const w = tutorialWorld(alliance, BB_DEFAULT_SPEC, '2d');
        const run = new TutorialRunner(BIOBUZZ_TUTORIAL, BB_DEFAULT_SPEC);
        while (run.step && run.step.id !== 'capture') run.advance(true);
        const staged = new Set(w.balls.filter((b) => b.state.kind === 'ground').map((b) => b.id));
        run.stage(w, 0);
        const r = w.robots[0]!;
        const row = w.balls.filter((b) => b.state.kind === 'ground' && bbKindOf(b) === 'pollen' && !staged.has(b.id)).sort((p, q) => (q.pos.x - p.pos.x) * side);
        for (const b of row.slice(1, 3)) {
          b.pos = { ...r.pos };
          capturePollen(w, r, b);
        }
        r.pos = { x: 23 * side, y: 30 * side };
        r.heading = alliance === 'blue' ? 0 : Math.PI; // along the row
        return { w, run, r, left: [row[0], row[3]] };
      };
      {
        const { w, run, r, left } = ends();
        const marks: number[] = [];
        for (let t = 0; t < 120; t++) {
          r.pos.x = (23 + 3 * Math.sin(t * 0.4)) * side;
          const c = centreOf(run.target(w, 0)!);
          const id = left.find((b) => hyp(b.pos.x - c.x, b.pos.y - c.y) < 0.01)?.id ?? -1;
          if (marks[marks.length - 1] !== id) marks.push(id);
        }
        check(`collect marker (${alliance}): with a pollen at each end of the row it is on one of them, and swaying between the two does not move it`, marks.length === 1 && marks[0] !== -1, marks.join('>'));
      }
      {
        // a driver who never slows down and turns no faster than half stick, aiming at the marker
        const { w, run, r } = ends();
        let t = 0;
        for (; t < 30 * 60 && run.phase === 'active'; t++) {
          const target = run.target(w, 0);
          const c = target ? centreOf(target) : r.pos;
          const err = wrapAngle(Math.atan2(c.y - r.pos.y, c.x - r.pos.x) - r.heading);
          biobuzzStep(w, SIM_DT, new Map([[0, cmd({ intake: true, driveY: Math.abs(err) < 0.6 ? 0.6 : 0.15, rotate: Math.max(-1, Math.min(1, err * 2)) })]]));
          run.tick(w, 0);
        }
        check(`collect marker (${alliance}): a robot between the last two pollen that only ever drives at the marker collects them both`, run.phase === 'success', `${heldPollen(w)} held after ${secs(t)}`);
      }
    }
  }

  // ── WHAT IS DRAWN IS WHAT COUNTS, THE QUIET LABEL AND THE RING, A CARD AT THE BOTTOM ──
  {
    // Six simulated players: two of them stopped on a dashed outline 3 in outside the zone and nothing happened.
    {
      const bad: string[] = [];
      const seen = new Set<string>();
      for (const game of ['biobuzz', 'decode'] as const) {
        for (const alliance of ['blue', 'red'] as const) {
          const spec = game === 'biobuzz' ? BB_DEFAULT_SPEC : DEFAULT_SPEC;
          for (const step of moduleFor(game).tutorial!.steps) {
            if (step.applies && !step.applies(spec)) continue;
            const w = game === 'biobuzz' ? tutorialWorld(alliance, spec, '2d') : decodeWorld(alliance, spec);
            step.stage?.(w, 0);
            const t = step.target?.(w, 0);
            if (t?.kind !== 'zone' || t.lane) continue;
            const xs: number[] = [];
            const ys: number[] = [];
            const { view } = flatMarkerView(1440, 900, alliance, false, null, moduleFor(game).bounds);
            // no robot, so every point asked for is the outline's
            markerShot({ kind: 'zone', x0: t.x0, y0: t.y0, x1: t.x1, y1: t.y1, label: t.label }, null, { ...view, project: (x, y, z, o) => { xs.push(x); ys.push(y); view.project(x, y, z, o); } });
            const out = [Math.min(t.x0, t.x1) - Math.min(...xs), Math.min(t.y0, t.y1) - Math.min(...ys), Math.max(...xs) - Math.max(t.x0, t.x1), Math.max(...ys) - Math.max(t.y0, t.y1)];
            const want = Math.min(Math.abs(t.x1 - t.x0), Math.abs(t.y1 - t.y0)) < 4 ? 3 : 0;
            seen.add(t.label);
            if (out.some((d) => Math.abs(d - want) > 1e-6)) bad.push(`${game} ${alliance} ${t.label}: ${out.map((d) => d.toFixed(1)).join('/')} in out, not ${want}`);
          }
        }
      }
      check('marker: a zone is outlined at the size that counts, and only the garden\u2019s 2 in strip is grown', bad.length === 0 && ['Base', 'Loading zone', 'Garden'].every((l) => seen.has(l)), bad.join('; ') || [...seen].join());
    }

    // 'Your hive' lay over the left of the 'Shoot from here' ring at 667x375, looking straight down in 3D
    {
      const bad: string[] = [];
      let weak = 0;
      let jumps = 0;
      let n = 0;
      for (const [sw, sh, coarse, card] of [[667, 375, true, { x: 254, y: 12, w: 337, h: 100 }], [844, 390, true, { x: 254, y: 12, w: 360, h: 100 }], [1024, 768, true, { x: 272, y: 72, w: 480, h: 130 }]] as const) {
        for (const alliance of ['blue', 'red'] as const) {
          for (const raised of [false, true]) {
            const flat = flatMarkerView(sw, sh, alliance, coarse, card, moduleFor('biobuzz').bounds).view;
            const view: MarkerView = raised ? { ...flat, reach: Infinity, field: null, font: 15 } : flat;
            const w = tutorialWorld(alliance, BB_DEFAULT_SPEC, '2d');
            const step = BIOBUZZ_TUTORIAL.steps.find((q) => q.id === 'shoot')!;
            step.stage?.(w, 0);
            const t = step.target!(w, 0) as Extract<TutorialTarget, { kind: 'spot' }>;
            const from = { ...w.robots[0]!.pos };
            const c = { x: 0, y: 0, visible: false };
            const e = { x: 0, y: 0, visible: false };
            view.project(t.x, t.y, 0, c);
            view.project(t.x + t.r, t.y, 0, e);
            const r = Math.hypot(e.x - c.x, e.y - c.y);
            const ring = { x: c.x - r, y: c.y - r, w: 2 * r, h: 2 * r };
            const memo = markerMemo();
            let last: MarkerShot['labels'][number] | undefined;
            for (let f = 0; f < 240; f++) {
              const k = Math.min(1, f / 180);
              const l = markerShot(t, { ...bodyFor(w.robots[0]!), x: from.x + (t.x - from.x) * k, y: from.y + (t.y - from.y) * k }, view, memo, f * (1000 / 60)).labels.find((q) => q.text === 'Your hive');
              n++;
              if (!l || l.alpha < 0.4) weak++;
              if (l && l.alpha > 0.1 && boxGap(l.box, ring) < 0) bad.push(`${sw} ${alliance}${raised ? ' 3D' : ''} f${f}`);
              if (l && last && Math.min(l.alpha, last.alpha) > 0.2 && Math.hypot(l.box.x - last.box.x, l.box.y - last.box.y) > 24) jumps++;
              last = l;
            }
          }
        }
      }
      check('marker: driving to the shooting spot, "Your hive" is never on the "Shoot from here" ring', bad.length === 0, `${bad.length}: ${bad.slice(0, 5).join('; ')}`);
      check('marker: ...and it does not pay for that by going out or jumping', weak <= n * 0.05 && jumps === 0, `weak on ${weak} of ${n} frames, ${jumps} jumps`);
      // the ring takes every side: the name stays where it was, whole
      const { view } = flatMarkerView(844, 390, 'blue', true, null, moduleFor('biobuzz').bounds);
      const l = markerShot({ kind: 'spot', x: 0, y: 0, r: 45, label: 'Shoot from here', aim: { x: 0, y: 0, r: 5, label: 'Your hive' } }, null, view).labels.find((q) => q.text === 'Your hive');
      check('marker: ...and inside a ring with no way out of it, the name is still drawn', !!l && l.alpha > 0.5, JSON.stringify(l));
    }

    // DECODE's score step puts the card at the BOTTOM, off the goal. The same rules, upside down.
    {
      const LOW = [
        { w: 844, h: 390, coarse: true, card: { x: 242, y: 250, w: 360, h: 100 } },
        { w: 667, h: 375, coarse: true, card: { x: 174, y: 235, w: 320, h: 110 } },
        { w: 1440, h: 900, coarse: false, card: { x: 480, y: 700, w: 480, h: 140 } },
      ] as const;
      const under: string[] = [];
      const arrows: string[] = [];
      let covered = 0;
      let jumps = 0;
      for (const { w, h, coarse, card } of LOW) {
        for (const alliance of ['blue', 'red'] as const) {
          const { view } = flatMarkerView(w, h, alliance, coarse, card, moduleFor('decode').bounds);
          const o = { x: 0, y: 0, visible: false };
          for (let x = -66; x <= 66; x += 6) {
            for (let y = -66; y <= 66; y += 6) {
              view.project(x, y, 0, o);
              const inside = o.x > card.x + 12 && o.x < card.x + card.w - 12 && o.y > card.y + 12 && o.y < card.y + card.h;
              const at = `${w} ${alliance} (${x},${y})`;
              const far = { x: -x, y: -y };
              for (const aim of [false, true]) {
                const t: TutorialTarget = aim ? { kind: 'spot', ...far, r: 6, label: 'Shoot here', aim: { x, y, r: 6, label: 'Your goal' } } : { kind: 'spot', x, y, r: 6, label: 'Your goal' };
                const q = markerShot(t, null, view);
                for (const l of q.labels) if (l.alpha > 0.1 && boxGap(l.box, card) < 0) under.push(`${at} ${l.text}`);
                if (!inside || aim) continue;
                covered++;
                const l = q.labels[0];
                if (!l || l.alpha < 0.5 || l.box.y + l.box.h > card.y || !q.pointer || q.pointer.alpha < 0.5 || q.pointer.y < l.box.y + l.box.h || Math.abs(q.pointer.x - o.x) > 4) arrows.push(`${at} ${JSON.stringify({ l: l?.box, p: q.pointer })}`);
              }
            }
          }
          // a target sliding in and out of the card, both ways
          for (const across of [false, true]) {
            const memo = markerMemo();
            let last: MarkerShot['labels'][number] | undefined;
            for (let f = 0; f < 900; f++) {
              const p = rot(across ? { x: 60 * Math.sin(f / 90), y: -45 } : { x: 5, y: 60 * Math.cos(f / 90) }, -viewAngleOf(alliance));
              const l = markerShot({ kind: 'spot', ...p, r: 6, label: 'Your goal' }, null, view, memo, f * (1000 / 60)).labels[0];
              if (l && last && Math.min(l.alpha, last.alpha) > 0.2 && Math.hypot(l.box.x - last.box.x, l.box.y - last.box.y) > 24) jumps++;
              if (l && l.alpha > 0.1 && boxGap(l.box, card) < 0) under.push(`${w} ${alliance} f${f}`);
              last = l;
            }
          }
        }
      }
      check('marker: with the card at the bottom no label is under it, wherever the target is', under.length === 0, `${under.length}: ${under.slice(0, 4).join('; ')}`);
      check('marker: ...a shape under it has its name above the card and the arrow down at it', arrows.length === 0 && covered > 50, `${arrows.length} of ${covered}: ${arrows.slice(0, 3).join('; ')}`);
      check('marker: ...and a target crossing it does not jump its name', jumps === 0, `${jumps}`);
    }

    // The boxes are read twice a second, so for half a second after a step change labels kept off where the card WAS.
    {
      const g = globalThis as Record<string, unknown>;
      const had = g.document;
      let top = 12;
      g.document = { querySelectorAll: () => [], querySelector: () => ({ getBoundingClientRect: () => ({ left: 254, top, width: 360, height: 100 }) }) };
      try {
        const rend = new Renderer();
        const inner = rend as unknown as { marker: MarkerView; readTutorialCard(c: unknown, now: number): void };
        Object.assign(inner.marker, { w: 844, h: 390 });
        const canvas = { getBoundingClientRect: () => ({ left: 0, top: 0 }) };
        const spot: TutorialTarget = { kind: 'spot', x: 0, y: 0, r: 9, label: 'Artifact' };
        const now = performance.now();
        rend.setTutorialTarget(spot, true);
        inner.readTutorialCard(canvas, now + 10);
        inner.readTutorialCard(canvas, now + 5000); // settled: the next look is half a second off
        rend.setTutorialTarget({ ...spot, label: 'Your goal' }, true);
        inner.readTutorialCard(canvas, now + 20);
        top = 250; // the HUD moves it a tick later
        inner.readTutorialCard(canvas, now + 90);
        check('marker: a step whose card stands elsewhere is seen within a tenth of a second', inner.marker.keepOut?.y === 250, `${inner.marker.keepOut?.y}`);
      } finally {
        if (had === undefined) delete g.document;
        else g.document = had;
      }
    }
  }
  {
    // ── THE CARD CHANGES ENDS ONLY WHEN IT SHOULD: DECODE's score step through its real runner, polled as the HUD does ──
    const ctx: TutorialHintCtx = { bindings: DEFAULT_BINDINGS, gamepad: false, touch: true };
    for (const alliance of ['blue', 'red'] as const) {
      const w = decodeWorld(alliance, DEFAULT_SPEC);
      const run = new TutorialRunner(DECODE_TUTORIAL, DEFAULT_SPEC);
      run.advance(true); // the drive step
      run.stage(w, 0);
      const r = w.robots[0]!;
      const spot = { ...r.pos };
      let low = false;
      let last: string | undefined;
      let split = 0;
      /** a tenth of a second of the runner and one HUD poll. Every move has to come with a new target label,
       *  which is what sends the renderer to look for the card (`setTutorialTarget`), or with none at all */
      const poll = (n = 1): boolean => {
        for (let i = 0; i < n; i++) {
          for (let k = 0; k < 6; k++) run.tick(w, 0);
          const next = cardAtFoot('decode', run.view(ctx, w, 0), r.hopper.length, low);
          const label = run.target(w, 0)?.label;
          if (next !== low && label !== undefined && label === last) split++;
          low = next;
          last = label;
        }
        return low;
      };
      const opened = poll(20);
      const held = w.balls.filter((b) => b.state.kind === 'held');
      const hopper = r.hopper.splice(0);
      for (const b of held) {
        b.state = { kind: 'ground' };
        b.pos = { x: 0, y: -60 };
      }
      const empty = poll(20);
      // the artifact it is sent to, and the first one picked up there
      const at = run.target(w, 0) as Extract<TutorialTarget, { kind: 'spot' }>;
      r.pos = { x: at.x, y: at.y };
      held[0]!.state = { kind: 'held', robot: 0 } as (typeof held)[0]['state'];
      r.hopper.push(hopper[0]!);
      const picked = poll(3);
      // (the phone's card used to reach that row, 100px tall; its caption ends short of it, and no other screen's
      // card got there. The card still waits: one artifact is no reason to cross the screen and come back)
      r.pos = { ...spot };
      const back = poll(3);
      check(`foot (${alliance}): with one artifact picked up out on the rows, the card stays at the top until the robot is back in the launch zone`, opened && !empty && at.label === 'Artifact' && !picked && back && split === 0, JSON.stringify({ opened, empty, at: at.label, picked, back, split }));

      // Skip and Reset fade with no line on the card: it must not drop to the foot for the half second
      const moved: string[] = [];
      for (const why of ['skip', 'reset'] as const) {
        for (const full of [true, false]) {
          r.hopper.splice(0);
          held[0]!.state = full ? ({ kind: 'held', robot: 0 } as (typeof held)[0]['state']) : { kind: 'ground' };
          held[0]!.pos = { x: 0, y: -60 };
          if (full) r.hopper.push(hopper[0]!);
          run.replay();
          low = full;
          last = undefined;
          const before = poll(20);
          run[why]();
          if (before !== full || cardAtFoot('decode', run.view(ctx, w, 0), r.hopper.length, low) !== before) moved.push(`${why} ${full ? 'full' : 'empty'}`);
        }
      }
      check(`foot (${alliance}): a Skip or a Reset leaves the card where it is while the field fades`, moved.length === 0, moved.join());
    }
    // a step that opens on an empty robot (all three shot in the drive step) is sending it for more from the start
    const seen = (p: Partial<TutorialView>): TutorialView => ({ id: 'score', phase: 'active', coach: null, completed: false, finished: false, ...p }) as TutorialView;
    check('foot: opened on an empty robot, the card does not drop and come back when its line arrives', !cardAtFoot('decode', seen({}), 0, false) && !cardAtFoot('decode', seen({ coach: ['Out of artifacts.'] }), 0, false));
    check('foot: GameView hands back the last answer', /cardLow\.current = !!hud\?\.tutorial && cardAtFoot\(hud\.game, hud\.tutorial, hud\.hopper\.length, cardLow\.current\);/.test(codeOf(readFileSync(join(root, 'src/ui/GameView.tsx'), 'utf8'))));
  }
  // ── WHAT TO HIT IS NEVER UNDER A NAME, THE PAD STOPS AT THE WALLS, NAMES STAY ON THE FIELD ──
  {
    // The phone's overhead 3D view of BIOBUZZ, measured off the real app: an orthographic camera straight down, so
    // height moves nothing. World y runs to the right for blue. The boxes are the card and the controls in those pictures.
    const PHONES = [
      { w: 568, h: 320, k: 1.95, cx: 284, cy: 159.5, card: { x: 254, y: 12, w: 238, h: 132 }, controls: [{ x: 432, y: 160, w: 44, h: 44 }, { x: 488, y: 136, w: 68, h: 68 }, { x: 460, y: 212, w: 96, h: 96 }, { x: 12, y: 212, w: 96, h: 96 }, { x: 120, y: 207, w: 45, h: 45 }, { x: 120, y: 264, w: 45, h: 45 }, { x: 177, y: 264, w: 45, h: 45 }] },
      { w: 667, h: 375, k: 2.29, cx: 332, cy: 187, card: { x: 254, y: 12, w: 337, h: 100 }, controls: [{ x: 523, y: 206, w: 46, h: 46 }, { x: 583, y: 180, w: 72, h: 72 }, { x: 552, y: 262, w: 102, h: 102 }, { x: 12, y: 262, w: 102, h: 102 }, { x: 126, y: 256, w: 48, h: 48 }, { x: 126, y: 315, w: 48, h: 48 }, { x: 186, y: 315, w: 48, h: 48 }] },
      { w: 844, h: 390, k: 2.42, cx: 418.6, cy: 193.6, card: { x: 254, y: 12, w: 360, h: 100 }, controls: [{ x: 668, y: 180, w: 60, h: 60 }, { x: 740, y: 148, w: 92, h: 92 }, { x: 702, y: 248, w: 130, h: 130 }, { x: 12, y: 248, w: 130, h: 130 }, { x: 154, y: 174, w: 60, h: 60 }, { x: 154, y: 246, w: 60, h: 60 }, { x: 154, y: 318, w: 60, h: 60 }] },
    ] as const;
    const onHive: string[] = [];
    const wrongCell: string[] = [];
    const rough: string[] = [];
    const named: Record<number, number> = {};
    for (const p of PHONES)
      for (const alliance of ['blue', 'red'] as const) {
        const s = alliance === 'blue' ? 1 : -1;
        const project: MarkerView['project'] = (x, y, _z, o) => {
          o.x = p.cx + s * y * p.k;
          o.y = p.cy + s * x * p.k;
          o.visible = o.x >= 0 && o.x <= p.w && o.y >= 0 && o.y <= p.h;
        };
        const view: MarkerView = { project, w: p.w, h: p.h, dpr: 1, keepOut: p.card, controls: p.controls, field: null, walls: moduleFor('biobuzz').bounds, font: 15, weight: 1, reach: Infinity };
        const w = tutorialWorld(alliance, BB_DEFAULT_SPEC, '2d');
        const step = BIOBUZZ_TUTORIAL.steps.find((q) => q.id === 'shoot')!;
        step.stage?.(w, 0);
        const t = step.target!(w, 0) as Extract<TutorialTarget, { kind: 'spot' }>;
        const o = { x: 0, y: 0, visible: false };
        const box = (x: number, y: number, hx: number, hy: number): MarkerBox => {
          project(x, y, 0, o);
          return { x: o.x - hy * p.k, y: o.y - hx * p.k, w: 2 * hy * p.k, h: 2 * hx * p.k };
        };
        const hit = box(t.aim!.x, t.aim!.y, 10, 9);
        const twin = box(t.aim!.x, -t.aim!.y, 10, 5);
        const from = { ...w.robots[0]!.pos };
        const memo = markerMemo();
        let last: MarkerShot['labels'] = [];
        for (let f = 0; f < 420; f++) {
          const k = Math.min(1, f / 180);
          const at = { ...bodyFor(w.robots[0]!), x: from.x + (t.x - from.x) * k, y: from.y + (t.y - from.y) * k };
          const l = markerShot(t, at, view, memo, f * (1000 / 60)).labels;
          const main = l.find((q) => q.text === t.label);
          const aim = l.find((q) => q.text === 'Your hive');
          if (main && main.alpha > 0.1 && boxGap(main.box, hit) < 0) onHive.push(`${p.w} ${alliance} f${f}`);
          if (!aim || aim.alpha < 0.8 || boxGap(aim.box, hit) < 0 || boxGap(aim.box, twin) < 0) wrongCell.push(`${p.w} ${alliance} f${f}: ${aim ? `${aim.box.x.toFixed()},${aim.box.y.toFixed()} at ${aim.alpha.toFixed(2)}` : 'none'}`);
          for (const q of l) {
            const was = last.find((r) => r.text === q.text);
            if (was && Math.min(q.alpha, was.alpha) > 0.25 && Math.hypot(q.box.x - was.box.x, q.box.y - was.box.y) > 12) rough.push(`${p.w} ${alliance} f${f} ${q.text} jumps`);
            // the plate goes as the robot comes near, by distance; anything quicker is a blink
            if (Math.abs(q.alpha - (was?.alpha ?? (f === 0 ? q.alpha : 0))) > 0.45) rough.push(`${p.w} ${alliance} f${f} ${q.text} blinks`);
          }
          if (f === 0 || f === 419) named[p.w] = (named[p.w] ?? 0) + (main && main.alpha > 0.9 ? 1 : 0);
          last = l;
        }
      }
    check('marker: on three phones "Shoot from here" is never on the hive to hit', onHive.length === 0, `${onHive.length}: ${onHive.slice(0, 4).join('; ')}`);
    check('marker: ...it is there where there is room: always at 667 and 844, and at 568 once the robot has left the floor under the ring', named[667] === 4 && named[844] === 4 && named[568] >= 2, JSON.stringify(named));
    check('marker: seen from above, "Your hive" is on the empty floor under the hive, off the ring and off the hive’s other cell', wrongCell.length === 0, `${wrongCell.length}: ${wrongCell.slice(0, 4).join('; ')}`);
    check('marker: ...and neither name jumps or blinks on the way there', rough.length === 0, `${rough.length}: ${rough.slice(0, 4).join('; ')}`);

    // the garden's grown outline went through the walls, onto the floor outside
    {
      const bad: string[] = [];
      const bounds = moduleFor('biobuzz').bounds;
      for (const alliance of ['blue', 'red'] as const) {
        const w = tutorialWorld(alliance, BB_DEFAULT_SPEC, '2d');
        const step = BIOBUZZ_TUTORIAL.steps.find((q) => q.id === 'garden')!;
        step.stage?.(w, 0);
        const t = step.target!(w, 0) as Extract<TutorialTarget, { kind: 'zone' }>;
        const xs: number[] = [];
        const ys: number[] = [];
        const { view } = flatMarkerView(1440, 900, alliance, false, null, bounds);
        const { via: _via, ...bare } = t;
        markerShot(bare, null, { ...view, walls: bounds, project: (x, y, z, q) => { xs.push(x); ys.push(y); view.project(x, y, z, q); } });
        if (Math.max(...xs.map(Math.abs)) > bounds.halfX || Math.max(...ys.map(Math.abs)) > bounds.halfY) bad.push(`${alliance}: past the wall`);
        // still whole, and still grown on the field's side
        if (Math.min(...xs) > t.x0 || Math.max(...xs) < t.x1 || Math.min(...ys) > t.y0 || Math.max(...ys) < t.y1) bad.push(`${alliance}: cuts the strip`);
        if (Math.abs(Math.min(...ys.map(Math.abs)) - (Math.min(Math.abs(t.y0), Math.abs(t.y1)) - 3)) > 1e-6) bad.push(`${alliance}: not grown inward`);
      }
      check('marker: the garden’s grown outline stops at the field’s walls', bad.length === 0, bad.join('; '));
      check('marker: ...and the renderer hands over the walls, in both views', /this\.marker\.walls = gameOf\(world\)\.bounds;/.test(codeOf(readFileSync(join(root, 'src/render/renderer.ts'), 'utf8'))));
    }

    // DECODE at 568x320 after one pickup: "Launch zone" ran off the field over the motif
    {
      const bad: string[] = [];
      let n = 0;
      const drive: string[] = [];
      for (const alliance of ['blue', 'red'] as const) {
        const { view, cam } = flatMarkerView(568, 320, alliance, true, { x: 254, y: 12, w: 205, h: 100 }, moduleFor('decode').bounds, DECODE_TUTORIAL.footClearIn);
        const a = { x: 0, y: 0, visible: false };
        const b = { x: 0, y: 0, visible: false };
        view.project(-72, -72, 0, a);
        view.project(72, 72, 0, b);
        const field = { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) };
        const w = decodeWorld(alliance, DEFAULT_SPEC);
        const step = DECODE_TUTORIAL.steps.find((q) => q.id === 'score')!;
        step.stage?.(w, 0);
        w.robots[0]!.pos = { x: alliance === 'blue' ? 40 : -40, y: -36 }; // on the artifacts, out of the launch zone
        const t = step.target!(w, 0) as Extract<TutorialTarget, { kind: 'spot' }>;
        const full: MarkerView = { ...view, field, controls: PHONES[0].controls.slice(1, 5) };
        view.project(t.x, t.y, 0, a);
        // the drive back from each artifact row to the ring, as it is played
        for (const row of [-36, -30, -24]) {
          const memo = markerMemo();
          const from = { x: alliance === 'blue' ? 40 : -40, y: row };
          let moves = 0;
          let path = '';
          let side = memo.main.side;
          let off = 0;
          let last: MarkerShot['labels'][number] | undefined;
          for (let f = 0; f < 240; f++) {
            const k = Math.min(1, f / 120);
            const l = markerShot(t, { ...bodyFor(w.robots[0]!), x: from.x + (t.x - from.x) * k, y: from.y + (t.y - from.y) * k }, full, memo, f * (1000 / 60)).labels.find((q) => q.text === 'Launch zone');
            if (side && memo.main.side !== side) moves++;
            if (memo.main.side !== side) path += ` ${memo.main.side}@${f}`;
            side = memo.main.side;
            if (l && l.alpha > 0.1 && (l.box.x < field.x || l.box.x + l.box.w > field.x + field.w)) off++;
            if (l && last && Math.min(l.alpha, last.alpha) > 0.25 && Math.hypot(l.box.x - last.box.x, l.box.y - last.box.y) > 12) off += 1000;
            last = l;
          }
          if (off > 0 || moves > 3) drive.push(`${alliance} from ${row}: ${off} frames off or jumping, ${moves} moves ${path}`);
        }
        for (let dx = -110; dx <= 0; dx += 5)
          for (let dy = 20; dy <= 100; dy += 5) {
            // the robot anywhere down the screen from the ring, over the artifact rows
            const c = Math.cos(cam.viewAngle);
            const s = Math.sin(cam.viewAngle);
            const [vx, vy] = [dx / cam.scale, -dy / cam.scale];
            const l = markerShot(t, { ...bodyFor(w.robots[0]!), x: t.x + vx * c + vy * s, y: t.y - vx * s + vy * c }, full).labels.find((q) => q.text === 'Launch zone');
            if (!l || l.alpha < 0.5) continue;
            n++;
            if (l.box.x < field.x || l.box.x + l.box.w > field.x + field.w) bad.push(`${alliance} ${dx},${dy}: ${l.box.x.toFixed()} to ${(l.box.x + l.box.w).toFixed()} at ${l.box.y.toFixed()}, field ${field.x.toFixed()} to ${(field.x + field.w).toFixed()}, ring ${a.x.toFixed()},${a.y.toFixed()}`);
          }
      }
      // the room under the ring is 6 px short of the label with the robot half under it, and there is none elsewhere
      check('marker: on the smallest phone "Launch zone" stays on the field wherever the robot leaves room for it', bad.length < n * 0.05 && n > 600, `${bad.length} of ${n}: ${bad.slice(0, 4).join('; ')}`);
      check('marker: ...and on the drive back from the artifacts it never leaves the field, never jumps, and moves three times at most', drive.length === 0, drive.join('; '));
    }
  }
  {
    // ── THE SMALLEST PHONES (568x320, 640x360): where the lines, the sponsor, the card and the game's name go ──
    const at = (f: string): string => codeOf(readFileSync(join(root, 'src/ui', f), 'utf8'));
    const phone = at('phone.css');
    const shell = at('shell.css');
    /** a rule's body: from the sheet proper, or from the @media block that opens with `query` */
    const inner = (query: string): string => [...phone.matchAll(/(@media [^{]+)\{((?:[^{}]+\{[^{}]*\})*)\s*\}/g)].filter((m) => m[1].trim() === `@media ${query}`).map((m) => m[2]).join('');
    const base = phone.replace(/@media [^{]+\{(?:[^{}]+\{[^{}]*\})*\s*\}/g, '');
    const body = (css: string, sel: string): string => [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => m[1].trim() === sel).map((m) => m[2]).join(' ');
    const len = (css: string, prop: string): number => {
      const t = new RegExp(`(?:^|[\\s;])${prop}:\\s*([^;]+);`).exec(css)?.[1] ?? '';
      return t === '' ? NaN : [...t.replace(/var\(--ph-[lr]\)/g, '12px').matchAll(/([-+])?\s*(?:var\((--ds-s-\d)\)|(\d+)px)/g)].reduce((n, m) => n + (m[1] === '-' ? -1 : 1) * Number(m[3] ?? new RegExp(`${m[2]}:\\s*(\\d+)px`).exec(shell)?.[1] ?? NaN), 0);
    };
    const small = inner('(max-width: 660px), (max-height: 340px)');
    const short = inner('(max-height: 340px)');
    const LOG = '.ph-match:has(> .ds-tut) .eventlog';
    const CHIP = '.ph-match:has(> .ds-tut) .sponsor-chip';
    const hits = (a: MarkerBox, b: MarkerBox): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
    // the last is a phone with a 47px notch, which the left column starts at (`--ph-l`)
    for (const [w, h, notch] of [[568, 320, 0], [640, 360, 0], [667, 375, 0], [740, 360, 0], [844, 390, 0], [844, 390, 47]] as const) {
      const tight = w <= 660;
      const dx = Math.max(0, notch - 12);
      // two lines, as in the pictures: 20px each and 4 between
      const log: MarkerBox = { x: dx + len(body(base, LOG), 'left'), y: len(body(base, LOG), 'top'), w: len(body(tight ? small : base, LOG), 'max-width'), h: 44 };
      const card: MarkerBox = { x: dx + len(body(base, '.ph-match .ds-tut'), 'left'), y: 12, w: 360, h: 100 };
      const tab: MarkerBox = { x: dx + 12, y: 68, w: 118, h: 44 };
      // the chip is placed in the menu's row, which is 12px in from both edges; without a rule of its own it is in it
      const own = body(base, CHIP);
      const chip: MarkerBox = own ? { x: dx + 12 + len(own, 'left'), y: 12 + len(own, 'top'), w: len(own, 'width'), h: 44 } : { x: dx + 68, y: 12, w: 174, h: 44 };
      for (const alliance of ['blue', 'red'] as const) {
        const { cam } = flatMarkerView(w, h, alliance, true, null, undefined, DECODE_TUTORIAL.footClearIn);
        const world = decodeWorld(alliance, DEFAULT_SPEC);
        DECODE_TUTORIAL.steps.find((x) => x.id === 'score')!.stage?.(world, 0);
        const p = cam.worldToScreen(world.robots[0].pos);
        const reach = 9 * cam.scale;
        const robot: MarkerBox = { x: p.x - reach, y: p.y - reach, w: 2 * reach, h: 2 * reach };
        const g = cam.worldToScreen(goalCenter(alliance));
        const goal: MarkerBox = { x: g.x - 12 * cam.scale, y: g.y - 12 * cam.scale, w: 24 * cam.scale, h: 24 * cam.scale };
        const met = Object.entries({ robot, goal, card, tab, chip }).filter(([, b]) => hits(log, b)).map(([k]) => k);
        check(`small (${w}x${h}, ${alliance}): two event lines hide neither the robot nor the goal, and stand clear of the card, the tab and the sponsor`, met.length === 0 && Number.isFinite(log.x + log.y + log.w), `${JSON.stringify(log)} on ${met}`);
        check(`small (${w}x${h}${notch ? ' with a notch' : ''}, ${alliance}): the sponsor is off the goal the score step points at`, !hits(chip, goal), `${JSON.stringify(chip)} on ${JSON.stringify(goal)}`);
        check(`small (${w}x${h}, ${alliance}): the card at the top is clear of the robot by 8px and more, and of the sponsor and the tab`, robot.y >= card.y + card.h + 8 && !hits(card, chip) && !hits(card, tab) && !hits(chip, tab), `robot from ${robot.y.toFixed(0)}, chip ${JSON.stringify(chip)}`);
      }
      // the sponsor's new place is one no thumb control takes, whichever thumb drives
      for (const game of ['decode', 'biobuzz']) {
        for (const right of [false, true]) {
          const set = visibleTouchButtons(game, { spec: game === 'biobuzz' ? BB_DEFAULT_SPEC : DEFAULT_SPEC, autoIntake: false, autoFire: false, fieldCentric: false, aimAssist: true });
          const pad = packTouchControls(set, withDriveThumb(DEFAULT_MOBILE_LAYOUT, right), { w, h, ...(notch ? { l: notch } : {}) });
          const under = [pad.drive, pad.turn, ...pad.buttons].filter((c) => hits(chip, { x: c.x - c.size / 2, y: c.y - c.size / 2, w: c.size, h: c.size }));
          check(`small (${w}x${h}, ${game}, ${right ? 'right' : 'left'} thumb drives): no control on the sponsor`, under.length === 0, `${under.length}`);
        }
      }
    }
    // 291px of text at 568 wide, where it had 179: two hint lines instead of three
    check('small: at 568 wide the top card has 300px and more beside DECODE’s hopper card', 568 - 12 - 85 - 12 - len(body(base, '.ph-match .ds-tut'), 'left') >= 300);
    check('small: the sponsor moves in a lesson only, so a match keeps its row (css)', !/sponsor-chip/.test(small) && !/108px/.test(body(base, '.ph-match .sponsor-chip')) && /flex-direction: column;/.test(body(base, CHIP)));
    check('small: no other sheet moves the lines of a lesson', !/\.ds-tut[^{}]*\.eventlog/.test(shell) && !/\.ds-tut\.foot[^{}]*\.eventlog/.test(phone));
    check('small: the bar at the foot is one size on every phone, with no rule of its own for a small one (css)', !/\.ds-tut\.foot/.test(small) && !/\.ds-tut\.foot/.test(short) && len(body(base, '.ph-match .ds-tut.foot'), 'bottom') === 2 && /font-size: var\(--ds-t-sm\);/.test(body(base, '.ph-match .ds-tut.foot.ok .ds-tut-hint')));
    check('small: the finished card starts in the sponsor’s old row and shows its “More controls” heading (css)', len(body(base, '.ph-match .ds-tut.done'), 'top') === 12 && !/\.ds-tut-sub/.test(phone));
    // PLAY'S TOP ROW: Back, Friends, the game. The room beside the modes card, less what the first two take
    const narrow = inner('(max-width: 660px)');
    const PLAY = '.ph-play-app > .ds-friends.collapsed';
    for (const w of [568, 600, 640, 660, 667, 740]) {
      const tight = w <= 660;
      const row = w - 12 - Math.min(328, 0.54 * w) - 24;
      const friends = len(body(tight ? narrow : phone, PLAY), 'width');
      const gap = len(body(tight ? narrow : phone, '.ph-play-app .ph-play-top > .ph-key:first-child').replace('calc(', ''), 'margin-right');
      const left = row - 44 - gap - 12;
      // BIOBUZZ is 62px of text, and the arrow, its gap and the edges are 20 more, plus the padding
      const need = 62 + 20 + 2 * (tight ? len(body(narrow, '.ph-play-app .ph-play-top > .ph-pick'), 'padding-inline') : 16);
      check(`small (${w} wide): Play’s top row shows the game’s whole name beside Friends`, left >= need && gap === friends + 12, `${left.toFixed(0)} for ${need}`);
    }
    check('small: ...Friends is its glyph there and its word is still read out (css)', /display: block;/.test(body(narrow, `${PLAY} .fr-toggle-icon > svg`)) && /clip-path: inset\(50%\);/.test(body(narrow, `${PLAY} .fr-toggle-label`)) && !/display: none/.test(narrow));
  }
  {
    // ── DECODE: WHAT SIX NEW PLAYERS TRIPPED OVER (scratch/fin/play4.json) ──
    const at = (id: string): TutorialStep => DECODE_TUTORIAL.steps.find((q) => q.id === id)!;
    const line = (h: Hint | null | undefined): string => (h ? hintText(h) : '');
    for (const alliance of ['blue', 'red'] as const) {
      const side = alliance === 'blue' ? 1 : -1;
      // NOSE-ON TO THE ROW BY THE GATE, WITH THE MARKER ON THE ROW BESIDE BASE: nothing to turn for
      {
        const w = decodeWorld(alliance, DEFAULT_SPEC);
        const r = w.robots[0]!;
        r.hopper.length = 0;
        w.balls = w.balls.filter((b) => b.state.kind !== 'held');
        const near = w.balls.filter((b) => b.state.kind === 'ground' && b.pos.x * side > 34 && b.pos.y > 0 && b.pos.y < 24).sort((a, b) => Math.abs(a.pos.x) - Math.abs(b.pos.x))[0]!;
        r.pos = { x: near.pos.x - side * 18, y: near.pos.y };
        r.heading = alliance === 'blue' ? 0 : Math.PI;
        const t = at('intake').target!(w, 0)!;
        const marked = centreOf(t);
        const ahead = line(at('intake').coach!(w, 0, kb));
        const lit = !!t.edges?.length;
        r.heading += Math.PI; // its back to all of them: now it does have to turn
        const behind = line(at('intake').coach!(w, 0, kb));
        check(`intake (decode, ${alliance}): a robot about to take an artifact is not told to turn to the marked one, and with its back to them it is`, marked.y < -30 && ahead === '' && !lit && /^Turn to face/.test(behind), `marker at ${marked.y.toFixed(0)}: "${ahead}" "${behind}"`);
      }
      // THE SCORE STEP OPENED ON AN EMPTY ROBOT: the card's first picture says what is missing, except
      // while a shot is still in the air
      {
        const w = decodeWorld(alliance, DEFAULT_SPEC);
        const run = new TutorialRunner(DECODE_TUTORIAL, DEFAULT_SPEC);
        run.advance(true);
        run.stage(w, 0);
        const full = run.view(kb, w, 0).coach;
        const shot = w.balls.find((b) => b.state.kind === 'held')!;
        w.robots[0]!.hopper.length = 0;
        w.balls = w.balls.filter((b) => b.state.kind !== 'held');
        const dry = line(run.view(kb, w, 0).coach);
        shot.state = { kind: 'flight' } as typeof shot.state;
        w.balls.push(shot);
        const flying = run.view(kb, w, 0).coach;
        check(`score (decode, ${alliance}): opened on an empty robot the card says so at once, and not with a shot in the air or a full robot`, run.step?.id === 'score' && full === null && /^Out of artifacts/.test(dry) && flying === null, `${line(full)} | ${dry} | ${line(flying)}`);
      }
      // A SHOT FROM OUTSIDE THE ZONE: the lesson takes it, a match does not, and the drive step says which
      {
        const leaves = (mode: World['mode']): boolean => {
          const w = decodeWorld(alliance, DEFAULT_SPEC);
          w.mode = mode;
          w.match.phase = mode === 'match' ? 'teleop' : w.match.phase;
          w.match.phaseTimeLeft = 60;
          w.robots[0]!.pos = { x: 26 * side, y: -20 };
          const had = w.robots[0]!.hopper.length;
          for (let t = 0; t < 90; t++) decodeStep(w, SIM_DT, new Map([[0, cmd({ fire: true })]]));
          return w.robots[0]!.hopper.length < had;
        };
        const free = leaves('free');
        const match = leaves('match');
        check(`zone (decode, ${alliance}): the lesson fires from outside a launch zone and a match does not, which the drive step says`, free && !match && /^In a match .* only shoots from inside a launch zone\.$/.test(at('drive').why ?? ''), `${free} ${match} ${at('drive').why}`);
      }
    }
    // AUTO-FIRE IS BACK IN THE PRACTICE MATCH, and with it a phone has no SHOOT button
    {
      const has = (c: TutorialHintCtx): boolean => DECODE_TUTORIAL.extras!(c, DEFAULT_SPEC).some((l) => /shoots by itself \(Auto fire\)/.test(hintText(l)));
      const devices = [kb, pad, touch];
      const first = DECODE_TUTORIAL.extras!({ ...touch, autoFireAfter: true }, DEFAULT_SPEC)[0]!;
      const shoot = (autoFire: boolean): boolean => visibleTouchButtons('decode', { spec: DEFAULT_SPEC, autoIntake: true, autoFire, fieldCentric: true, aimAssist: true }).some((b) => b.label === 'SHOOT');
      const px = hintText(first).length * 5.4;
      check('extras (decode): with the player’s Auto fire on, the finished card opens its list with it, on one 280 px line, and not with it off', devices.every((c) => has({ ...c, autoFireAfter: true }) && !has({ ...c, autoFireAfter: false }) && !has(c)) && /Auto fire/.test(hintText(first)) && px <= 280 && shoot(false) && !shoot(true), `${hintText(first)} (${px.toFixed(0)})`);
      check('extras (decode): the controller says so from the assists the player gets back', /autoFireAfter: this\.assistsAfterTutorial\?\.autoFire \?\? false,/.test(codeOf(readFileSync(join(root, 'src/game.ts'), 'utf8'))));
      check('hints: the controller tells the lesson the robot’s own drive style and whether its front is flipped', ['fieldCentric: r?.fieldCentric ?? true,', "flipped: !!r && !r.fieldCentric && tank !== 'sides' && this.flippedNow(),"].every((t) => readFileSync(join(root, 'src/game.ts'), 'utf8').includes(t)));
    }
    // PARK STAYS ON after one press wherever it is a toggle, and the step that hands it over says so
    {
      const holds = setActionMode(DEFAULT_BINDINGS, 'park', 'hold');
      const say = (c: TutorialHintCtx): string => hintText(at('return').hint(c));
      const stays = [kb, pad, touch, { ...touch, bindings: holds }].map(say);
      const held = [{ ...kb, bindings: holds }, { ...pad, bindings: holds }].map(say);
      check('hint (decode): the return step says PARK stays on until pressed again exactly where it does', stays.every((t) => t.endsWith('slows you down until you press it again.') && words(t) <= 16) && held.every((t) => t.endsWith('slows you down.')), [...stays, ...held].join(' | '));
      check('hint (decode): ...and on touch it keeps to the bar’s 80 characters', stays[2].length <= 80, `${stays[2].length}`);
    }
  }
  {
    // ── WHAT SIX NEW PLAYERS TRIPPED ON IN BIOBUZZ (2026-12-27) ──
    const said = (h: Hint | null | undefined): string => (h ? hintText(h) : '');
    const nose = { ...kb, fieldCentric: false, alliance: 'blue' } as TutorialHintCtx;
    const fit = (l: string): boolean => words(l) <= 16 && /^[A-Z].*\.$/.test(l) && !/[—–']|\s{2,}/.test(l);

    for (const alliance of ['blue', 'red'] as const) {
      // THE GARDEN COUNTS AS IT IS DRAWN: its outline stands off the tape, and stopping on it did nothing
      const g = BB_GARDEN[alliance];
      const w = tutorialWorld(alliance, BB_DEFAULT_SPEC, '2d');
      const r = w.robots[0]!;
      const garden = bbStep('garden');
      const shortOf = (gap: number): boolean => {
        const f = bbFootprint(r.spec);
        r.heading = 0;
        r.pos = { x: (g.x0 + g.x1) / 2, y: alliance === 'blue' ? g.y0 - gap - f.half : g.y1 + gap + f.half };
        return garden.done(w, 0);
      };
      check(`garden (${alliance}): a robot 2 in short of the tape, on the outline drawn, is there; 4 in short is not`, zonePad(g) === 3 && shortOf(2) && !shortOf(4) && shortOf(-1));

      // THE STICK AND THE SCREEN DISAGREE on the way to the two zones
      for (const id of ['garden', 'park']) {
        const step = bbStep(id);
        const zw = tutorialWorld(alliance, BB_DEFAULT_SPEC, '2d');
        step.stage?.(zw, 0);
        const zr = zw.robots[0]!;
        const run = new TutorialRunner(BIOBUZZ_TUTORIAL, BB_DEFAULT_SPEC);
        while (run.step && run.step.id !== id) run.advance(true);
        const t = step.target!(zw, 0)!;
        const p = leadPoint(t);
        const way = Math.atan2(p.y - zr.pos.y, p.x - zr.pos.x);
        const card = (c: TutorialHintCtx, off: number, v = 0): string => {
          zw.tick += 120; // each on its own: a robot that was going there a moment ago is left alone
          zr.heading = way + off;
          zr.vel = { x: v * Math.cos(way), y: v * Math.sin(way) };
          return said(step.coach?.(zw, 0, c));
        };
        const lost = [nose, { ...nose, ...touch }, { ...nose, ...pad }, { ...nose, fieldCentric: true, tank: 'arcade' }].map((c) => card(c as TutorialHintCtx, 2));
        check(`${id} (${alliance}): a robot that does not face the way to go is told it drives the way it faces, and what turns it`, lost.every((l) => l.startsWith('You drive the way your robot faces. Turn it along the dots with ') && fit(l)), lost.join(' | '));
        const quiet = [card(nose, 0.3), card(nose, 2, 40), card({ ...nose, fieldCentric: true }, 2), card({ ...nose, flipped: true }, Math.PI)];
        check(`${id} (${alliance}): ...and nothing to one that does, that is strafing there, on Field-centric, or flipped with its back to it`, quiet.every((l) => l === ''), quiet.join(' | '));
        const flips = [nose, touch].map((c) => card({ ...nose, ...c, fieldCentric: false, flipped: true }, 0));
        check(`${id} (${alliance}): with the front flipped it names the button that puts it back, unless a phone hides it there`, /Press F to switch it back\.$/.test(flips[0]) && (id === 'park' ? /Turn it along the dots/.test(flips[1]) && !/FLIP/.test(flips[1]) : /Press FLIP to switch it back\.$/.test(flips[1])) && flips.every(fit), flips.join(' | '));
        // in the runner: 3 s first, and steady at the limit
        run.view(nose, zw, 0);
        const at: number[] = [];
        let was = '';
        for (let k = 0; k < 480; k++) {
          card(nose, (60 * Math.PI) / 180 + 0.08 * Math.sin(k * 0.9));
          run.tick(zw, 0);
          const now = said(run.view(nose, zw, 0).coach);
          if (now !== was) at.push(k);
          was = now;
        }
        check(`${id} (${alliance}): the line waits 3 s and does not blink at its limit`, at.length === 1 && at[0] >= 170, at.join());
      }

      // THE SHOT PATH AND THE SHOOT PULSE are there only while a shot is the thing to do
      const run = new TutorialRunner(BIOBUZZ_TUTORIAL, BB_DEFAULT_SPEC);
      const shown: string[] = [];
      let sw = tutorialWorld(alliance, BB_DEFAULT_SPEC, '2d');
      while (run.step && run.step.id !== 'shoot') {
        sw = tutorialWorld(alliance, BB_DEFAULT_SPEC, '2d');
        run.stage(sw, 0);
        if (!run.hidesShot(sw, 0)) shown.push(run.step.id);
        run.advance(true);
      }
      sw = tutorialWorld(alliance, BB_DEFAULT_SPEC, '2d');
      run.stage(sw, 0);
      const sr = sw.robots[0]!;
      const spot = centreOf(run.target(sw, 0)!);
      const from = { ...sr.pos };
      const upWas = sw.biobuzz!.hives[alliance].up;
      const look = (): string => `${run.hidesShot(sw, 0) ? 'hidden' : 'shown'}/${run.view(touch, sw, 0).touchCue ?? 'still'}`;
      // the hive's other side, hopper full: the aim is at the cell that is down
      sr.pos = { x: spot.x, y: -spot.y };
      const wrong = look();
      sr.pos = { ...spot };
      const right = look();
      sr.pos = from;
      let done = '';
      let tipping = '';
      for (let k = 0; k < 2400 && run.phase === 'active'; k++) {
        biobuzzStep(sw, SIM_DT, new Map([[0, bbPilot(run.step!, sw, sr, run.target(sw, 0))]]));
        if (run.tick(sw, 0) === 'success') done = look();
        else if (sw.biobuzz!.hives[alliance].tipping > 0) tipping = look();
      }
      check(`shot path (${alliance}): hidden on every step before the shot, and with SHOOT still on the hive’s wrong side`, shown.length === 0 && wrong === 'hidden/still', `${shown.join()} ${wrong}`);
      check(`shot path (${alliance}): shown, with SHOOT pulsing, on the marker with pollen aboard; gone while the hive tips and on Done`, right === 'shown/shoot' && tipping === 'hidden/still' && done === 'hidden/still', JSON.stringify({ right, tipping, done }));

      // WHAT THE DONE CARD SAYS OF THE NEXT TIP is what this world now holds
      const hive = sw.biobuzz!.hives[alliance];
      const need = bbStep('shoot').progress!(sw, 0, hive.tips);
      const why = bbStep('shoot').why ?? '';
      check(`shoot (${alliance}): the reason line’s 20, next 8 and other side are the sim’s`, hive.tips === 1 && hive.contents.length === 0 && why.includes(`scores ${BB_PTS.tip}.`) && why.includes(`the next ${need.need} pollen`) && need.have === 0 && /from its other side\.$/.test(why) && hive.up !== upWas, `${JSON.stringify(need)} ${why}`);

      while (run.step) {
        if (!run.hidesShot(sw, 0)) shown.push(run.step.id);
        run.advance(true);
      }
      check(`shot path (${alliance}): hidden to the end of the lesson, and back on the finished card`, shown.length === 0 && run.isFinished && !run.hidesShot(sw, 0), shown.join());
    }

    // FLIP PRESSED IN STEP 1: the line names the button, and its hold and unbound forms do not
    const dw = tutorialWorld('blue', BB_DEFAULT_SPEC, '2d');
    bbStep('drive').stage?.(dw, 0);
    const holdFlip = setActionMode(cloneBindings(DEFAULT_BINDINGS), 'flipFront', 'hold');
    const noFlip = cloneBindings(DEFAULT_BINDINGS);
    noFlip.keys.flipFront = [];
    const flipped = [kb, touch, { ...kb, bindings: holdFlip }, { ...kb, bindings: noFlip }].map((c) => said(bbStep('drive').coach?.(dw, 0, { ...c, fieldCentric: false, flipped: true })));
    check('drive: a flipped front says which button switches it back; a held or unbound one says to turn', /Press F to switch it back\.$/.test(flipped[0]) && /Press FLIP to switch it back\.$/.test(flipped[1]) && flipped.slice(2).every((l) => /^Forward is your robot’s back now\. Turn it to the marker with /.test(l)) && flipped.every(fit), flipped.join(' | '));

    // THE FINISHED CARD, TO A PLAYER WITH NO TEAMMATE AND NO WORD FOR A BLUE BALL
    const list = (spec: RobotSpec): string[] => BIOBUZZ_TUTORIAL.extras!({ ...nose, ...touch, fieldCentric: false }, spec).map(hintText);
    const own = list(BB_DEFAULT_SPEC);
    check('extras: HUMAN names the ball by colour and says only teammates can use it, and a pass is for a teammate', !bbCarriesNectar(BB_DEFAULT_SPEC) && own.includes('HUMAN gives teammates a blue ball each tip.') && own.includes('PASS throws a ball past the hive to a teammate.'), own.join(' | '));
    // WHEN IT WORKS, ON EVERY HUMAN LINE: with no tip owed the button does nothing (`bbHumanPlayerTick`), and a line
    // that left that out sent a player to a button that ignored the second press. Every build, colour and device.
    const humans: string[] = [];
    for (const build of [BB_DEFAULT_SPEC, ...BB_PRESETS, boxTubeSpec(), sideRollerSpec()])
      for (const c of [kb, pad, touch])
        for (const alliance of ['blue', 'red', undefined] as const)
          for (const l of BIOBUZZ_TUTORIAL.extras!({ ...c, alliance, fieldCentric: false }, build).map(hintText))
            if (/ball|nectar/.test(l) && /^\S+ (adds|gives)/.test(l)) humans.push(l);
    const carriers = new Set([BB_DEFAULT_SPEC, ...BB_PRESETS, boxTubeSpec(), sideRollerSpec()].map((b) => bbCarriesNectar(b)));
    check('extras: every HUMAN line says a tip is what it takes, for a robot that carries nectar and one that does not', humans.length > 0 && carriers.size === 2 && humans.every((l) => / (after a|each) tip\.$/.test(l)) && humans.some((l) => /teammates/.test(l)) && humans.some((l) => /\(nectar\)/.test(l)), [...new Set(humans.filter((l) => !/ (after a|each) tip\.$/.test(l)))].join(' | '));
    const picked = [{ bbPassPreset: 'centre' }, { bbPassTarget: { x: 10, y: 10 } }].map((p) => list({ ...BB_DEFAULT_SPEC, ...p } as RobotSpec).join(' | '));
    check('extras: a pass with a spot of the player’s own does not claim to go past the hive', picked.every((l) => l.includes('PASS throws a ball to the spot you picked.') && !l.includes('past the hive')), picked.join(' || '));
  }
  {
    // ── THE SHOT PATH FROM THE LESSON TO THE PICTURE, AND THE "WAY" LINE FOR A PLAYER WHO ONLY STRAFES ──
    const rend = new Renderer();
    const scene = { hideShotPath: false } as unknown as NonNullable<Parameters<Renderer['setScene']>[0]>;
    rend.setScene(scene);
    rend.setTutorialTarget(null, true);
    const onDone = scene.hideShotPath;
    const late = { hideShotPath: false } as unknown as typeof scene;
    rend.setScene(late);
    rend.setScene(scene);
    rend.setTutorialTarget({ kind: 'spot', x: 0, y: 0, r: 9, label: 'Shoot from here', aim: { x: 0, y: 0, r: 9, label: 'Your hive' } }, true);
    const wrongSide = scene.hideShotPath;
    rend.setTutorialTarget(null, false);
    check('shot path: the renderer hides it when the lesson says so, with no marker (Done, a scene that loads then) and with a hive ringed', onDone === true && late.hideShotPath === true && wrongSide === true && scene.hideShotPath === false);
    check('shot path: ...and the controller hands it the lesson’s answer every frame', /setTutorialTarget\([^;]*this\.tutorial\?\.hidesShot\(this\.world, this\.localRobotId\) \?\? false\);/.test(codeOf(readFileSync(join(root, 'src/game.ts'), 'utf8'))));

    const c = { ...touch, fieldCentric: false, alliance: 'blue' } as TutorialHintCtx;
    for (const id of ['garden', 'park']) {
      const w = tutorialWorld('blue', BB_DEFAULT_SPEC, '2d');
      const run = new TutorialRunner(BIOBUZZ_TUTORIAL, BB_DEFAULT_SPEC);
      while (run.step && run.step.id !== id) run.advance(true);
      run.stage(w, 0);
      const r = w.robots[0]!;
      const p = leadPoint(run.target(w, 0)!);
      const way = Math.atan2(p.y - r.pos.y, p.x - r.pos.x);
      r.heading = way + 2;
      /** seconds of the line over `s` seconds of going there sideways, or of standing still */
      const spoke = (s: number, v: number): number => {
        let n = 0;
        for (let k = 0; k < s * 60; k++) {
          w.tick++;
          r.vel = { x: v * Math.cos(way), y: v * Math.sin(way) };
          run.tick(w, 0);
          if (run.view(c, w, 0).coach) n++;
        }
        return n / 60;
      };
      const going = spoke(6, 40);
      const pause = spoke(0.7, 0) + spoke(1, 40);
      const lost = spoke(3, 0);
      check(`${id}: a player strafing there who stops for a moment is not told to turn, and one who has stopped for good is`, going === 0 && pause === 0 && lost > 1.5, JSON.stringify({ going, pause, lost }));
    }
    // the way line takes the hint's place, so the hint is up long enough to be read: three words a second
    const parkStep = bbStep('park');
    check('park: on touch the hint about PARK can be read before any line takes its place', words(hintText(parkStep.hint(touch))) / 3 <= (parkStep.coachS ?? 0), `${words(hintText(parkStep.hint(touch)))} words, ${parkStep.coachS} s`);
  }

  {
    // ── WHAT SIX MORE PLAYERS TRIPPED ON (2026-12-27) ──
    const said = (h: Hint | null | undefined): string => (h ? hintText(h) : '');
    const open = (spec: TutorialSpec, robot: RobotSpec, w: World, id: string): TutorialRunner => {
      const run = new TutorialRunner(spec, robot);
      while (run.step && run.step.id !== id) run.advance(true);
      run.stage(w, 0);
      return run;
    };
    const taps = setActionMode(cloneBindings(DEFAULT_BINDINGS), 'fire', 'toggle');
    for (const alliance of ['blue', 'red'] as const) {
      const side = alliance === 'blue' ? 1 : -1;
      // DECODE: FIRE STILL HELD WHILE COLLECTING. Every artifact went straight out, with 0 / 3 and no reason on the card
      for (const [id, intake] of [['intake', DEFAULT_SPEC.intake], ['load', 'none']] as const) {
        const play = (fire: (k: number) => boolean, ticks = 600): { lines: string[]; best: number; last: string; mixed: number; phase: string; shortest: number } => {
          const robot = { ...DEFAULT_SPEC, intake } as RobotSpec;
          const w = decodeWorld(alliance, robot);
          const run = open(DECODE_TUTORIAL, robot, w, id);
          const lines: string[] = [];
          let best = 0;
          let mixed = 0;
          let up = 0;
          let shortest = Infinity;
          let was = '';
          for (let k = 0; k < ticks && run.phase === 'active'; k++) {
            decodeStep(w, SIM_DT, new Map([[0, { ...decodePilot(w.robots[0]!, run.target(w, 0)), fire: fire(k) }]]));
            run.tick(w, 0);
            const v = run.view(kb, w, 0);
            const now = said(v.coach);
            if (/^Let go/.test(now) && run.target(w, 0)?.edges) mixed++;
            if (now !== was) {
              if (/^Let go/.test(was)) shortest = Math.min(shortest, k - up);
              up = k;
            }
            was = now;
            if (!lines.includes(now)) lines.push(now);
            if (run.phase === 'active') best = Math.max(best, v.progress?.have ?? 0);
          }
          return { lines, best, last: was, mixed, phase: run.phase, shortest };
        };
        const held = play(() => true);
        const none = play(() => false, 1800);
        const stopped = play((k) => k < 200, 3600);
        const line = `Let go of ${control(kb, 'fire', 'fire').key}. Your robot has to hold all 3 at once.`;
        check(
          `${id} (decode, ${alliance}): with fire held the card says to let go, for ${words(line)} words’ time at least, and never to a player who is not shooting`,
          held.phase === 'active' && held.lines.includes(line) && held.mixed === 0 && held.shortest / 60 >= words(line) / 4 && !none.lines.some((l) => /^Let go/.test(l)) && none.phase === 'success' && (stopped.phase === 'success' || (id === 'load' && /^Your human player has none left\. Press R to put them back\.$/.test(stopped.last))) && !none.lines.some((l) => /none left/.test(l)),
          JSON.stringify({ held, none, stopped }),
        );
      }
      {
        // a shot from the step before is not this step's, and each device is told in its own words
        const w = decodeWorld(alliance, DEFAULT_SPEC);
        const run = open(DECODE_TUTORIAL, DEFAULT_SPEC, w, 'intake');
        const r = w.robots[0]!;
        const step = run.step!;
        r.lastFireAt = w.time;
        run.tick(w, 0);
        const before = said(step.coach!(w, 0, kb));
        w.time += 0.5;
        r.lastFireAt = w.time;
        const by = [kb, { ...kb, bindings: taps }, pad, { ...touch, bindings: taps }].map((c) => said(step.coach!(w, 0, c)));
        check(
          `intake (decode, ${alliance}): the last shot of the step before does not bring the line up, and a toggle’s line does not say to press it`,
          !/shoot|Let go/.test(before) && /^Let go of SPACE/.test(by[0]) && /^Do not shoot yet: SPACE turns it on and off\./.test(by[1]) && /^Let go of /.test(by[2]) && /^Let go of SHOOT/.test(by[3]) && by.every((l) => words(l) <= 18 && l.length <= 80),
          [before, ...by].join(' | '),
        );
        // a shot just after the line lapsed does not leave the hint up for a few ticks between two of it
        const gone: number[] = [];
        let off = 0;
        for (let k = 0; k < 900; k++) {
          w.time += SIM_DT;
          if (w.time - r.lastFireAt > 3.1) r.lastFireAt = w.time;
          if (/^Let go/.test(said(step.coach!(w, 0, kb)))) {
            if (off) gone.push(off);
            off = 0;
          } else off++;
        }
        check(`intake (decode, ${alliance}): the line does not blink between two shots`, gone.length > 1 && Math.min(...gone) >= Math.round(TUTORIAL_STEADY_S / SIM_DT) - 1, gone.join());
      }

      // BIOBUZZ: THE POLLEN MARKER STAYS OFF THE FAR END while there is one to take nearer home
      for (const physics of ['2d', '3d'] as const) {
        const w = tutorialWorld(alliance, BB_DEFAULT_SPEC, physics);
        const run = open(BIOBUZZ_TUTORIAL, BB_DEFAULT_SPEC, w, 'shoot');
        const r = w.robots[0]!;
        r.hopper.length = 0;
        w.balls = w.balls.filter((b) => b.state.kind !== 'held');
        const floor = w.balls.filter((b) => b.state.kind === 'ground' && bbKindOf(b) === 'pollen');
        const [mine, far] = floor;
        w.balls = w.balls.filter((b) => !floor.includes(b) || b === mine || b === far);
        r.pos = { x: 10 * side, y: 30 * side };
        r.heading = alliance === 'blue' ? Math.PI : 0;
        mine!.pos = { x: 69.2 * side, y: -35 * side }; // the wall row of its own loading zone
        far!.pos = { x: -40 * side, y: 30 * side }; // in the open, much nearer
        const on = (): string => {
          const c = centreOf(run.target(w, 0)!);
          return [mine!, far!].map((b) => (hyp(b.pos.x - c.x, b.pos.y - c.y) < 0.01 ? (b === mine ? 'mine' : 'far') : '')).join('');
        };
        const first = on();
        // rolling to and fro just past the centre line, it does not take the marker with it
        const w2 = tutorialWorld(alliance, BB_DEFAULT_SPEC, physics);
        const run2 = open(BIOBUZZ_TUTORIAL, BB_DEFAULT_SPEC, w2, 'shoot');
        w2.robots[0]!.hopper.length = 0;
        w2.balls = w2.balls.filter((b) => b.state.kind !== 'held' && !(b.state.kind === 'ground' && bbKindOf(b) === 'pollen'));
        w2.robots[0]!.pos = { x: 30 * side, y: 0 };
        w2.balls.push(mine!, far!);
        let moves = 0;
        for (let k = 0; k < 240; k++) {
          far!.pos = { x: (5 * Math.sin(k * 0.3) - 9) * side, y: 10 * side };
          const c = centreOf(run2.target(w2, 0)!);
          if (hyp(c.x - far!.pos.x, c.y - far!.pos.y) > 0.01) moves++;
        }
        far!.pos = { x: -40 * side, y: 30 * side };
        w.balls = w.balls.filter((b) => b !== mine);
        const only = on();
        check(`shoot (${alliance}, ${physics}): the Pollen marker takes one by the player’s own wall before one at the far end, the far one when it is the last, and stays on one rolling near the centre line`, first === 'mine' && only === 'far' && moves === 0, JSON.stringify({ first, only, moves }));

        // "Turn the green side": and there is one. In sight: the last one under the card has a line of its own
        far!.pos = { x: -10 * side, y: 30 * side };
        r.heading = alliance === 'blue' ? 0 : Math.PI;
        const turned = { line: said(run.view(touch, w, 0).coach), lit: run.target(w, 0)?.edges?.length ?? 0 };
        r.heading += Math.PI;
        for (let k = 0; k < 60; k++) run.tick(w, 0);
        const faced = { line: said(run.view(touch, w, 0).coach), lit: run.target(w, 0)?.edges?.length ?? 0 };
        check(`shoot (${alliance}, ${physics}): the intake is lit exactly while the card says to turn the green side`, /Turn the green side to more with the TURN stick\.$/.test(turned.line) && turned.lit === 1 && /^Out of pollen\. Drive over more/.test(faced.line) && faced.lit === 0, JSON.stringify({ turned, faced }));
        // with one aboard, on a keyboard: at 1440x900 a longer line left the last arrow's keycap alone on a second line
        r.hopper.push(far!.color);
        const next = said(BIOBUZZ_TUTORIAL.steps.find((q) => q.id === 'shoot')!.coach!(w, 0, LOG_CTX, true));
        check(`shoot (${alliance}, ${physics}): "Get 2 more" fits one line of the desktop card`, /^Get 2 more\. Turn the green side to the next with /.test(next), next);
      }

      // ARRIVING FROM THE GARDEN the card opens on where to go, and does not swap a hint half read
      {
        const w = tutorialWorld(alliance, BB_DEFAULT_SPEC, '2d');
        const run = open(BIOBUZZ_TUTORIAL, BB_DEFAULT_SPEC, w, 'shoot');
        const r = w.robots[0]!;
        const spot = centreOf(run.target(w, 0)!);
        r.pos = { x: 58 * side, y: 58 * side };
        if (hyp(r.pos.x - spot.x, r.pos.y - spot.y) < 27) r.pos = { x: 62 * side, y: 62 * side };
        const seen: string[] = [said(run.view(kb, w, 0).coach)];
        for (let k = 0; k < 180; k++) {
          run.tick(w, 0);
          const now = said(run.view(kb, w, 0).coach);
          if (now !== seen[seen.length - 1]) seen.push(now);
        }
        r.pos = { ...spot };
        const there = said(run.view(kb, w, 0).coach);
        check(`shoot (${alliance}): from the garden the first line is “Drive to the marker first”, it stays, and the hint comes at the marker`, seen.length === 1 && /^Drive to the marker first/.test(seen[0]) && there === '', `${seen.join(' > ')} | ${there}`);
        // its last pollen shot from the garden: "Hold SPACE" came up over an empty robot until the shot landed
        r.pos = { x: 62 * side, y: 62 * side };
        const last = r.hopper.length;
        r.hopper.length = 0;
        const shot = w.balls.find((b) => b.state.kind === 'held')!;
        w.balls = w.balls.filter((b) => b === shot || b.state.kind !== 'held');
        shot.state = { kind: 'flight', target: alliance, by: alliance };
        const flying = said(run.view(kb, w, 0).coach);
        r.pos = { ...spot };
        const near = said(run.view(kb, w, 0).coach);
        check(`shoot (${alliance}): far from the marker with the last shot in the air the line is still where to go, and at the marker nothing is said`, last > 0 && /^Drive to the marker first/.test(flying) && near === '', `${flying} | ${near}`);
      }

      // THE GREEN IS OUT once the turn step is done, so its reason line does not speak of it as there
      {
        const w = tutorialWorld(alliance, BB_DEFAULT_SPEC, '2d');
        const run = open(BIOBUZZ_TUTORIAL, BB_DEFAULT_SPEC, w, 'turn');
        const r = w.robots[0]!;
        const c = centreOf(run.target(w, 0)!);
        const lit = !!run.target(w, 0)?.edges?.length;
        run.tick(w, 0);
        r.heading = Math.atan2(c.y - r.pos.y, c.x - r.pos.x);
        for (let k = 0; k < 180 && run.phase === 'active'; k++) run.tick(w, 0);
        const v = run.view(kb, w, 0);
        check(`turn (${alliance}): the reason line names the side that was green, as nothing is lit by then`, lit && run.phase === 'success' && run.target(w, 0) === null && /side that was green/.test(v.why) && !/green side is/.test(v.why), v.why);
      }
    }
    const cap = /\.ds-tut \.ds-key\.fixed \{([^}]*)\}/.exec(codeOf(readFileSync(join(root, 'src/ui/tutorial.css'), 'utf8')))?.[1] ?? '';
    check('keycap: one in a hint never breaks over two lines', /white-space:\s*nowrap;/.test(cap), cap.trim());
  }

  // ── WHAT THE FINAL REVIEW FOUND ──
  {
    // an early tip in the pick-up step spills nectar, and one of those in the hopper leaves no room for the fourth pollen
    const spec = BB_PRESETS.find((q) => bbCarriesNectar(q))!;
    const w = tutorialWorld('blue', spec, '2d');
    const step = bbStep('capture');
    step.stage?.(w, 0);
    const r = w.robots[0]!;
    const cap = bbHopperCap(spec);
    const before = step.done(w, 0);
    r.hopper = [...Array<'yellow'>(cap - 1).fill('yellow')];
    const short = step.done(w, 0);
    r.hopper.push('blue');
    const tally = step.progress!(w, 0);
    check('collect: a robot filled up by a nectar has finished, and its tally says so', !before && !short && step.done(w, 0) && tally.have === tally.need, JSON.stringify({ before, short, tally }));
  }
  {
    // the whole picture, through Renderer.render: with the draw call gone every check on the marker's own code still passed
    const w = tutorialWorld('blue', BB_DEFAULT_SPEC, '2d');
    const noop = (): void => undefined;
    let strokes = 0;
    const ctx = new Proxy({} as Record<string, unknown>, {
      get: (q, key) =>
        key === 'stroke' || key === 'fill' ? () => void strokes++
        : key === 'canvas' ? { width: 844, height: 390, clientWidth: 844, clientHeight: 390, getBoundingClientRect: () => ({ left: 0, top: 0, width: 844, height: 390 }) }
        : key in q ? q[key as string]
        : key === 'createLinearGradient' || key === 'createRadialGradient' ? () => ({ addColorStop: noop })
        : key === 'getTransform' ? () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 })
        : key === 'measureText' ? () => ({ width: 10 })
        : noop,
      set: (q, key, v) => { q[key as string] = v; return true; },
    }) as unknown as CanvasRenderingContext2D;
    const g = globalThis as Record<string, unknown>;
    const had = g.document;
    g.document = { documentElement: { dataset: {} }, querySelector: () => null, querySelectorAll: () => [], createElement: () => ({ width: 0, height: 0, getContext: () => ctx, style: {} }) };
    try {
      const drawn = (t: TutorialTarget | null, over: boolean): number => {
        const rend = new Renderer();
        if (over) rend.setScene({ project: (x: number, y: number, _z: number, o: { x: number; y: number }) => { o.x = 400 + x; o.y = 200 - y; return true; } } as unknown as Parameters<Renderer['setScene']>[0]);
        rend.setTutorialTarget(t, true);
        strokes = 0;
        rend.render(ctx, w, null, 0, over);
        return strokes;
      };
      const spot: TutorialTarget = { kind: 'spot', x: 0, y: 0, r: 9, label: 'Drive here' };
      const got = [false, true].map((over) => [drawn(null, over), drawn(spot, over)]);
      check('marker: the renderer draws it, over the flat field and over a 3D scene', got.every(([none, one]) => one! > none!), JSON.stringify(got));
    } finally {
      if (had === undefined) delete g.document;
      else g.document = had;
    }
  }
  {
    // ── NOTHING THE POLLEN MARKER POINTS AT IS UNDER THE CARD (2026-12-27) ──
    // The card covers the field's far end from wall to wall in every flat view: measured in the real app, its
    // lower edge is at x = -24.7 (the player's own frame) on a 568x320 phone, -32 at 667x375, -34 at 844x390 and
    // -35 on a 1280x720 desktop in the 2D view. `tidyField` laid the opposing alliance's eight preloads in a row
    // along that far wall, and a player who had tipped the hive early (the next cell needs 8) was led to it once
    // the loading zone's wall row was gone: robot and marker both where nothing can be seen.
    const CARD_X = -24.7;
    const RING = 5;
    const inside = (p: { x: number; y: number }, z: { x0: number; y0: number; x1: number; y1: number }): boolean => p.x >= z.x0 && p.x <= z.x1 && p.y >= z.y0 && p.y <= z.y1;
    const openAt = (w: World, id: string): TutorialRunner => {
      const run = new TutorialRunner(BIOBUZZ_TUTORIAL, BB_DEFAULT_SPEC);
      while (run.step && run.step.id !== id) run.advance(true);
      run.stage(w, 0);
      return run;
    };
    const said = (h: Hint | null | undefined): string => (h ? hintText(h) : '');
    const pollenOnFloor = (w: World) => w.balls.filter((b) => b.state.kind === 'ground' && bbKindOf(b) === 'pollen');
    /** the hopper emptied and what it held taken off the field: a robot that has shot everything */
    const emptied = (w: World): void => {
      w.robots[0]!.hopper.length = 0;
      w.balls = w.balls.filter((b) => b.state.kind !== 'held');
    };
    for (const alliance of ['blue', 'red'] as const) {
      const side = alliance === 'blue' ? 1 : -1;
      const other = alliance === 'blue' ? 'red' : 'blue';
      const mine = (p: { x: number; y: number }): { x: number; y: number } => ({ x: p.x * side, y: p.y * side });
      for (const physics of ['2d', '3d'] as const) {
        // WHERE THE TIDY PUTS THEM: in sight on the smallest phone, a fair pick-up, in no step's way
        {
          const w = tutorialWorld(alliance, BB_DEFAULT_SPEC, physics);
          const was = new Map(pollenOnFloor(w).map((b) => [b.id, { ...b.pos }]));
          BIOBUZZ_TUTORIAL.seedWorld?.(w, 0);
          const floor = pollenOnFloor(w);
          const moved = floor.filter((b) => hyp(b.pos.x - was.get(b.id)!.x, b.pos.y - was.get(b.id)!.y) > 0.01);
          const bad: string[] = [];
          for (const b of moved) {
            const q = mine(b.pos);
            const at = `${q.x.toFixed(1)},${q.y.toFixed(1)}`;
            if (q.x - RING <= CARD_X + 2) bad.push(`${at} is under the card`);
            if (Math.max(Math.abs(q.x), Math.abs(q.y)) > BB_HALF_X - 8) bad.push(`${at} is on a wall`);
            if (BB_FLOWERS.some((f) => hyp(f.x - b.pos.x, f.y - b.pos.y) < 20)) bad.push(`${at} is at a flower`);
            if (Math.abs(q.y - 42) < 14) bad.push(`${at} is in the lane or its run-on`);
            if ([BB_LZ.blue, BB_LZ.red, BB_GARDEN.blue, BB_GARDEN.red].some((z) => inside(b.pos, z))) bad.push(`${at} is in a zone`);
            // a robot stopped anywhere in either shooting ring (11 in at the widest) does not stand on one
            if ([1, -1].some((k) => hyp(q.x - (BB_HIVE_X + 6), q.y - k * (BB_HIVE_CELL_DY + 38)) < 11 + 9)) bad.push(`${at} is at a shooting spot`);
            if (floor.some((o) => o !== b && hyp(o.pos.x - b.pos.x, o.pos.y - b.pos.y) < 8)) bad.push(`${at} is in a pile`);
          }
          const hidden = floor.filter((b) => mine(b.pos).x < CARD_X + RING && !inside(b.pos, BB_GARDEN[other]));
          check(
            `tidy (${physics}, ${alliance}): the opposing preloads are laid in sight of every screen, off the walls, apart, and out of every step’s way; only the far garden’s own pollen is under the card`,
            moved.length === 8 && bad.length === 0 && hidden.length === 0,
            `${moved.length} moved; ${bad.slice(0, 4).join('; ')}; ${hidden.length} under the card: ${hidden.slice(0, 3).map((b) => `${mine(b.pos).x.toFixed(0)},${mine(b.pos).y.toFixed(0)}`).join(' ')}`,
          );
        }

        // TIPPED EARLY, THE LOADING ZONE'S ROW ALREADY TAKEN: the next eight the marker asks for can all be seen
        {
          const w = tutorialWorld(alliance, BB_DEFAULT_SPEC, physics);
          const run = openAt(w, 'shoot');
          const r = w.robots[0]!;
          emptied(w);
          w.biobuzz!.hives[alliance].contents = [];
          w.balls = w.balls.filter((b) => !(b.state.kind === 'ground' && bbKindOf(b) === 'pollen' && inside(b.pos, BB_LZ[alliance])));
          r.pos = { x: 60 * side, y: -35 * side };
          const asked: string[] = [];
          const unseen: string[] = [];
          for (let k = 0; k < 8; k++) {
            const t = run.target(w, 0);
            if (!t || t.label !== 'Pollen') break;
            const c = centreOf(t);
            const q = mine(c);
            asked.push(`${q.x.toFixed(0)},${q.y.toFixed(0)}`);
            if (q.x < CARD_X + RING || inside(c, { x0: BB_GARDEN[alliance].x0 - 8, y0: BB_GARDEN[alliance].y0 - 8, x1: BB_GARDEN[alliance].x1 + 8, y1: BB_GARDEN[alliance].y1 + 8 })) unseen.push(asked[k]!);
            // taken and shot: it is off the floor, and the robot is where it was
            w.balls = w.balls.filter((b) => hyp(b.pos.x - c.x, b.pos.y - c.y) > 0.01 || b.state.kind !== 'ground');
            r.pos = { ...c };
          }
          check(
            `shoot (${alliance}, ${physics}): after an early tip, with the loading zone’s row gone, the next 8 pollen the marker asks for are in sight and none is in the garden`,
            asked.length === 8 && unseen.length === 0,
            `${asked.length} asked: ${asked.join(' ')}; not in sight or in the garden: ${unseen.join(' ')}`,
          );
        }

        // ONE UNDER THE CARD IS THE LAST THE MARKER TAKES, in the shoot step and in the collect step, with two limits
        {
          const w = tutorialWorld(alliance, BB_DEFAULT_SPEC, physics);
          const run = openAt(w, 'shoot');
          const r = w.robots[0]!;
          emptied(w);
          const [corner, under] = pollenOnFloor(w);
          w.balls = w.balls.filter((b) => !(b.state.kind === 'ground' && bbKindOf(b) === 'pollen') || b === corner || b === under);
          // one in the player's own garden, the hardest pick-up in sight, and one in the open under the card, far nearer
          corner!.pos = { x: 65 * side, y: 69.3 * side };
          under!.pos = { x: -40 * side, y: 30 * side };
          r.pos = { x: -10 * side, y: 30 * side };
          const on = (): string => {
            const c = centreOf(run.target(w, 0)!);
            return hyp(c.x - under!.pos.x, c.y - under!.pos.y) < 0.01 ? 'under' : hyp(c.x - corner!.pos.x, c.y - corner!.pos.y) < 0.01 ? 'corner' : '?';
          };
          const first = on();
          // it rolls up the field: the marker stays on it to the card's edge, leaves it there, and does not come
          // back for one rolling to and fro just short of the edge
          const seen: string[] = [];
          const note = (x: number): void => {
            under!.pos = { x: x * side, y: 30 * side };
            const now = `${on()}@${x.toFixed(1)}`;
            if (seen[seen.length - 1]?.split('@')[0] !== now.split('@')[0]) seen.push(now);
          };
          for (let x = 0; x >= -23; x -= 0.5) note(x);
          for (let k = 0; k < 120; k++) note(-21.5 + 2 * Math.sin(k * 0.3));
          const held = seen.join(' ');
          for (let x = -23; x >= -30; x -= 0.5) note(x);
          for (let k = 0; k < 120; k++) note(-21.5 + 2 * Math.sin(k * 0.3));
          const left = seen.join(' ');
          for (let x = -23; x <= -10; x += 0.5) note(x);
          const back = seen.join(' ');
          under!.pos = { x: -40 * side, y: 30 * side };
          w.balls = w.balls.filter((b) => b !== corner);
          const last = on();
          check(
            `shoot (${alliance}, ${physics}): a pollen under the card is marked after every one in sight, its own garden’s too, and only when it is the last; one rolling at the card’s edge is kept to x = -24 and taken back at -19`,
            first === 'corner' && held === 'under@0.0' && left === 'under@0.0 corner@-24.5' && back === 'under@0.0 corner@-24.5 under@-19.0' && last === 'under',
            JSON.stringify({ first, held, left, back, last }),
          );
        }
        // ...AND THEN THE CARD SAYS WHERE IT IS, and how to get the step's own pollen back
        {
          const w = tutorialWorld(alliance, BB_DEFAULT_SPEC, physics);
          const run = openAt(w, 'shoot');
          const r = w.robots[0]!;
          emptied(w);
          const [near, under] = pollenOnFloor(w);
          w.balls = w.balls.filter((b) => !(b.state.kind === 'ground' && bbKindOf(b) === 'pollen') || b === near || b === under);
          under!.pos = { x: -50 * side, y: 20 * side };
          near!.pos = { x: 30 * side, y: -20 * side };
          // the robot beside the hive with its intake turned away from both
          r.pos = { x: 0, y: -40 * side };
          r.heading = (-Math.PI / 2) * side;
          const shoot = bbStep('shoot');
          const read = (c: TutorialHintCtx): { line: string; lit: number } => ({ line: said(shoot.coach!(w, 0, c)), lit: shoot.target!(w, 0)?.edges?.length ?? 0 });
          /** the world's clock run on, the card read every tick: every line and edge count seen, in order */
          const watch = (ticks: number, each?: (k: number) => void): string[] => {
            const seen: string[] = [];
            for (let k = 0; k < ticks; k++) {
              w.tick++;
              each?.(k);
              const q = read(kb);
              const now = `${/far end/.test(q.line) ? 'far' : /green side/.test(q.line) ? 'turn' : 'other'}${q.lit}`;
              if (seen[seen.length - 1] !== now) seen.push(now);
            }
            return seen;
          };
          const inSight = read(kb);
          w.balls = w.balls.filter((b) => b !== near);
          // half a second after the last one in sight has gone, and not before
          const comes = watch(40).join();
          const gone = [read(kb), read(touch), read(pad)];
          // rolling at the card's edge, the line does not come and go
          const flips = watch(160, (k) => (under!.pos = { x: (-21.5 + 2 * Math.sin(k * 0.3)) * side, y: 20 * side })).join();
          // one that lands in sight for a few ticks and is gone again does not take the line away
          under!.pos = { x: -50 * side, y: 20 * side };
          const blip = watch(40, (k) => (under!.pos = { x: (k >= 10 && k < 14 ? 30 : -50) * side, y: 20 * side })).join();
          under!.pos = { x: -10 * side, y: 20 * side };
          const goes = watch(40).join();
          const back = read(kb);
          check(
            `shoot (${alliance}, ${physics}): with only a pollen under the card left the card says it is at the far end and names Reset, with no green edge; not while one is in sight, and not flickering at the card’s edge or for one that lands in sight for a few ticks`,
            /^Out of pollen\. Turn the green side to more with /.test(inSight.line) && inSight.lit === 1 &&
              /^The last pollen is at the far end\. Drive there, or press \S+ to reset\.$/.test(gone[0]!.line) && gone[1]!.line === 'The last pollen is at the far end. Drive there, or use Reset step.' && /^The last pollen is at the far end\. Drive there, or press \S+ to reset\.$/.test(gone[2]!.line) &&
              gone.every((g) => g.lit === 0 && words(g.line) <= 16 && g.line.length <= 80) && comes === 'turn1,far0' && flips === 'far0' && blip === 'far0' && goes === 'far0,turn1' && /^Out of pollen\. Turn the green side/.test(back.line) && back.lit === 1,
            JSON.stringify({ inSight, gone, comes, flips, blip, goes, back }),
          );
        }
        {
          const w = tutorialWorld(alliance, BB_DEFAULT_SPEC, physics);
          const run = openAt(w, 'capture');
          const r = w.robots[0]!;
          const capture = bbStep('capture');
          const kept = pollenOnFloor(w).filter((b) => Math.abs(b.pos.y * side - 42) < 1 && b.pos.x * side > 0 && b.pos.x * side < 50)[0]!;
          w.balls = w.balls.filter((b) => !(b.state.kind === 'ground' && bbKindOf(b) === 'pollen') || b === kept);
          // the one pollen left on the floor, shoved to the far wall, and the robot turned away from it
          kept.pos = { x: -60 * side, y: 42 * side };
          r.pos = { x: -10 * side, y: 42 * side };
          r.heading = alliance === 'blue' ? 0 : Math.PI;
          // it has been there for a second
          for (let k = 0; k < 60; k++) {
            w.tick++;
            capture.coach!(w, 0, kb);
          }
          const t = run.target(w, 0);
          const line = [kb, touch].map((c) => said(capture.coach!(w, 0, c)));
          check(
            `collect (${alliance}, ${physics}): with only a pollen under the card left the card says so in place of the turn line, with no green edge`,
            t?.label === 'Pollen' && !t.edges && /^The last pollen is at the far end\. Drive there, or press \S+ to reset\.$/.test(line[0]!) && line[1] === 'The last pollen is at the far end. Drive there, or use Reset step.',
            JSON.stringify({ label: t?.label, lit: t?.edges?.length ?? 0, line }),
          );
        }
        // ...AND THAT ANSWER DOES NOT OPEN THE SHOOT STEP. The collect step's world runs on through the garden, where
        // nothing asks: a player who took that last pollen from under the card had "The last pollen is at the far end"
        // on the shoot step's card for its first half second, over a marker on a pollen in plain sight
        {
          const w = tutorialWorld(alliance, BB_DEFAULT_SPEC, physics);
          openAt(w, 'capture');
          const r = w.robots[0]!;
          const capture = bbStep('capture');
          const shoot = bbStep('shoot');
          const kept = pollenOnFloor(w).filter((b) => Math.abs(b.pos.y * side - 42) < 1 && b.pos.x * side > 0 && b.pos.x * side < 50)[0]!;
          w.balls = w.balls.filter((b) => !(b.state.kind === 'ground' && bbKindOf(b) === 'pollen') || b === kept);
          kept.pos = { x: -60 * side, y: 42 * side };
          r.pos = { x: -10 * side, y: 42 * side };
          r.heading = alliance === 'blue' ? 0 : Math.PI;
          for (let k = 0; k < 60; k++) {
            w.tick++;
            capture.coach!(w, 0, kb);
          }
          const was = said(capture.coach!(w, 0, kb));
          // the garden step, five seconds of it, and the next pollen is in sight, behind the robot
          w.tick += 300;
          kept.pos = { x: 30 * side, y: 42 * side };
          r.heading = alliance === 'blue' ? Math.PI : 0;
          const seen: string[] = [];
          for (let k = 0; k < 40; k++) {
            const line = said(shoot.coach!(w, 0, kb));
            const now = `${/far end/.test(line) ? 'far' : /green side/.test(line) ? 'turn' : 'other'}${shoot.target!(w, 0)?.edges?.length ?? 0}`;
            if (seen[seen.length - 1] !== now) seen.push(now);
            w.tick++;
          }
          check(
            `shoot (${alliance}, ${physics}): the collect step’s far-end line does not open the shoot step; with a pollen in sight its card says to turn to it from the first tick`,
            /far end/.test(was) && seen.join() === 'turn1',
            JSON.stringify({ was, seen }),
          );
        }
        {
          const w = tutorialWorld(alliance, BB_DEFAULT_SPEC, physics);
          const run = openAt(w, 'capture');
          const r = w.robots[0]!;
          const before = new Set(pollenOnFloor(w).map((b) => b.id));
          // three of the row taken, and the fourth shoved up the lane to the far wall with the robot behind it
          const row = pollenOnFloor(w).filter((b) => Math.abs(b.pos.y * side - 42) < 1 && b.pos.x * side > 0 && b.pos.x * side < 50);
          for (const b of row.slice(1)) capturePollen(w, r, b);
          row[0]!.pos = { x: -45 * side, y: 42 * side };
          r.pos = { x: -28 * side, y: 42 * side };
          const t = run.target(w, 0);
          const c = t ? mine(centreOf(t)) : { x: NaN, y: NaN };
          check(
            `collect (${alliance}, ${physics}): a pollen shoved up the lane under the card is left for one in sight`,
            row.length === 4 && before.size > 4 && t?.label === 'Pollen' && c.x - RING > CARD_X,
            `row ${row.length}; marker ${t?.label} at ${c.x.toFixed(0)},${c.y.toFixed(0)}`,
          );
        }
        // ONE AT REST ON TOP OF THE HIVE FRAME IS NOT ON THE FLOOR: under 3D physics a shot leaves it there,
        // 'ground' and 51 in up, and the marker stood on it between the hives with the robot under it
        for (const id of ['capture', 'shoot'] as const) {
          const w = tutorialWorld(alliance, BB_DEFAULT_SPEC, physics);
          const run = openAt(w, id);
          const r = w.robots[0]!;
          emptied(w);
          const floor = pollenOnFloor(w);
          const top = floor[0]!;
          const low = floor[1]!;
          w.balls = w.balls.filter((b) => b === top || b === low || bbKindOf(b) !== 'pollen');
          top.pos = { x: 0.01, y: 7.8 * side };
          top.z = 51;
          low.pos = { x: 10 * side, y: -40 * side };
          r.pos = { x: 2 * side, y: 6 * side };
          const up = run.target(w, 0);
          const at = up ? mine(centreOf(up)) : { x: NaN, y: NaN };
          top.z = 0;
          const down = run.target(w, 0);
          const on = down ? mine(centreOf(down)) : { x: NaN, y: NaN };
          check(
            `${id === 'capture' ? 'collect' : 'shoot'} (${alliance}, ${physics}): a pollen at rest on top of the hive frame is not marked, the one on the floor is; the same pollen on the floor is`,
            up?.label === 'Pollen' && hyp(at.x - 10, at.y + 40) < 0.1 && down?.label === 'Pollen' && hyp(on.x - 0.01 * side, on.y - 7.8) < 0.1,
            `up ${up?.label} at ${at.x.toFixed(1)},${at.y.toFixed(1)}; down ${down?.label} at ${on.x.toFixed(1)},${on.y.toFixed(1)}`,
          );
        }
      }
    }
  }
  {
    // ── A REAL MATCH ON A SIDEWAYS PHONE: the event lines at the foot and up for long enough to read, DECODE's
    //    notes off its goal. Read from the sheets, the pad's own packer and the real 2D camera. ──
    const at = (f: string): string => codeOf(readFileSync(join(root, f), 'utf8'));
    const phone = at('src/ui/phone.css');
    const styles = at('src/ui/styles.css');
    const shell = at('src/ui/shell.css');
    const view = at('src/ui/GameView.tsx');
    const game = at('src/game.ts');
    const inner = (query: string): string => [...phone.matchAll(/(@media [^{]+)\{((?:[^{}]+\{[^{}]*\})*)\s*\}/g)].filter((m) => m[1].trim() === `@media ${query}`).map((m) => m[2]).join('');
    const base = phone.replace(/@media [^{]+\{(?:[^{}]+\{[^{}]*\})*\s*\}/g, '');
    const body = (css: string, sel: string): string => [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => m[1].trim() === sel).map((m) => m[2]).join(' ');
    const decl = (css: string, prop: string): string => new RegExp(`(?:^|[\\s;])${prop}:\\s*([^;]+);`).exec(css)?.[1]?.trim() ?? '';
    /** a length made of px and spacing tokens, added up */
    const len = (css: string, prop: string): number => {
      const t = decl(css, prop);
      return t === '' ? NaN : [...t.replace(/var\(--ph-[lr]\)/g, '12px').matchAll(/([-+])?\s*(?:var\((--ds-s-\d)\)|(\d+)px)/g)].reduce((n, m) => n + (m[1] === '-' ? -1 : 1) * Number(m[3] ?? new RegExp(`${m[2]}:\\s*(\\d+)px`).exec(shell)?.[1] ?? NaN), 0);
    };
    const hits = (a: MarkerBox, b: MarkerBox): boolean => a.x < b.x + b.w - 0.5 && b.x < a.x + a.w - 0.5 && a.y < b.y + b.h - 0.5 && b.y < a.y + a.h - 0.5;
    const pad = touchPadLib as unknown as {
      LOG_STRIP?: number;
      LESSON_LOG?: { top: number; lane: number };
      logSpan?: (c: readonly { x: number; y: number; size: number }[], vp: { w: number; h: number; l?: number; r?: number }) => { left: number; width: number } | null;
      logFloor?: (c: readonly { x: number; y: number; size: number }[], vp: { w: number; h: number; l?: number; r?: number }) => number;
    };
    const boxOf = (c: { x: number; y: number; size: number }): MarkerBox => ({ x: c.x - c.size / 2, y: c.y - c.size / 2, w: c.size, h: c.size });
    const PHONES = [[568, 320], [640, 360], [667, 375], [740, 360], [844, 390]] as const;
    const LOG = '.ph-match .eventlog';
    const LESSON = '.ph-match:has(> .ds-tut) .eventlog';

    // ── HOW LONG A LINE IS UP: three words a second, and never less than the 2 s every line had ──
    const g402 = foulEventText('major', 'red', 20, 'G402 taking a SCORING ELEMENT from the opponent’s half in AUTO');
    const g425 = foulEventText('minor', 'red', 5, 'G425 contact in the secret tunnel');
    const real = [g402, g425, foulEventText('major', 'red', 15, 'G417 opponent gate'), foulEventText('minor', 'blue', 5, 'G422 pinning'), warningEventText('blue', 'G407 CONTROL of 5+ elements'), 'AUTO', 'GATE OPEN', 'BLUE HIVE SPILLS 12', 'AUTO PATTERN +2'];
    const slow = real.filter((t) => eventLineReadMs(t) < Math.max(EVENT_LINE_MIN_MS, (eventLineWords(t) * 1000) / READ_WORDS_PER_S) || eventLineLifeMs(t) !== eventLineReadMs(t) + EVENT_LINE_FADE_MS);
    const el = eventLineLib as unknown as { eventLineUntil?: (text: string, at: number, before?: number) => number; EVENT_LINE_TURN_MS?: number; EVENT_LINE_WAIT_MS?: number };
    const until = (text: string, at: number, before?: number): number => el.eventLineUntil?.(text, at, before) ?? NaN;
    const drop = /this\.toasts = this\.toasts\.filter\(\(x\) => ([^;]+?)\)\.slice\(-5\);/.exec(game)?.[1] ?? '';
    const given = /this\.toasts\.push\(\{ id: \+\+this\.toastId, text: e, at, until: ([^}]+?) \}\);/.exec(game)?.[1] ?? '';
    check(
      'match log: a line is up for as long as it takes to read (three words a second, 2 s at least), and the controller drops it then and not at a flat 2.5 s',
      slow.length === 0 && eventLineWords(g402) === 15 && eventLineReadMs(g402) === 5000 && eventLineReadMs(g425) === 3334 && eventLineReadMs('AUTO') === 2000 && eventLineReadMs('BLUE HIVE SPILLS 12') === 2000 && until(g402, 1000) === 6500 && until('AUTO', 1000) === 3500 && drop === 'performance.now() < x.until' && given === 'eventLineUntil(e, at, this.toasts[this.toasts.length - 1]?.until)',
      `dropped at "${drop}", given "${given}", too short: ${slow.join(' | ')}`,
    );
    const anim = /^log-out ([\d.]+)s ease-in var\(--log-read, ([\d.]+)s\) forwards$/.exec(decl(body(styles, '.eventlog-line'), 'animation'));
    check(
      'match log: ...and it fades when its own time is over: the sheet waits for `--log-read`, which the HUD gives each line from the same number the controller drops it at, with the old 2 s and the half-second fade as the two fixed numbers',
      !!anim && Number(anim[1]) * 1000 === EVENT_LINE_FADE_MS && Number(anim[2]) * 1000 === EVENT_LINE_MIN_MS && /className=\{showEventLog \? 'eventlog-line' : 'ds-sr'\} style=\{\{ '--log-read': `\$\{Math\.round\(t\.until - t\.at - EVENT_LINE_FADE_MS\)\}ms` \}/.test(view),
      decl(body(styles, '.eventlog-line'), 'animation'),
    );
    {
      // LINES TAKE TURNS: one written while another is up has its own reading time after that one is gone
      const warn = warningEventText('blue', 'G407 CONTROL of 5+ elements');
      const first = until(g402, 0);
      const second = until(warn, 400, first);
      const words = (t: string): number => Math.max(el.EVENT_LINE_TURN_MS ?? NaN, Math.ceil((eventLineWords(t) * 1000) / READ_WORDS_PER_S));
      // the three of a phase change, written in one tick
      const burst = ['AUTO COMPLETE', 'AUTO PATTERN +2', 'DRIVER-CONTROLLED'].reduce<number[]>((got, t) => [...got, until(t, 0, got[got.length - 1])], []);
      check(
        'match log: lines take turns. A warning written 0.4 s after the longest foul line is up for its own reading time after that line is gone (on a phone that is when it is first seen), and a line written when nothing is up is not held',
        first === 5500 && second === first + words(warn) + EVENT_LINE_FADE_MS && second - first - EVENT_LINE_FADE_MS >= (eventLineWords(warn) * 1000) / READ_WORDS_PER_S && until(warn, 9000, first) === 9000 + eventLineLifeMs(warn) && until(warn, 400, 0) === 400 + eventLineLifeMs(warn) && el.EVENT_LINE_TURN_MS === 1000,
        `${first} then ${second}`,
      );
      check('match log: ...and the three lines of a phase change go one after another, a second apart, not all at 2.5 s and not 2.5 s each', burst.join() === '2500,4000,5500', burst.join());
      // a rough 2v2 writes a line a second for a minute: the turns must not run away from the match
      let last = 0;
      let worst = 0;
      for (let t = 0; t < 60_000; t += 1000) {
        last = until(g425, t, last);
        worst = Math.max(worst, last - t);
      }
      check('match log: ...and with a foul a second for a minute no line waits more than six seconds for a whole turn or is up more than twelve after it was written, so the last is gone twelve seconds after the match goes quiet', el.EVENT_LINE_WAIT_MS === 6000 && worst === 12_000 && last - 59_000 <= 12_000, `${worst} ms`);
      // IN THE ORDER THEY WERE WRITTEN. A phone shows a line with no room only when the ones ahead of it have
      // gone, so a line taken away before the one ahead of it can go unseen. Four in a second on a 568 phone
      // (measured in the app, BIOBUZZ) lost the fourth; a lesson's 140px lane lost the third and the fourth.
      const elLast = eventLineLib as unknown as { EVENT_LINE_LAST_MS?: number };
      const least = (el.EVENT_LINE_TURN_MS ?? 1000) + EVENT_LINE_FADE_MS;
      const oldest = elLast.EVENT_LINE_LAST_MS ?? 12_000;
      const four: (readonly [string, number])[] = [[g402, 140], [foulEventText('major', 'blue', 20, 'G402 crossing into the opponent’s half in AUTO'), 470], [warn, 810], ['RED HIVE SPILLS 12', 1230]];
      const leave = (lines: readonly (readonly [string, number])[]): number[] => lines.reduce<number[]>((got, [t, at]) => [...got, until(t, at, got[got.length - 1])], []);
      /** the first line that leaves before the one ahead of it has been gone a second and its fade, without being `oldest` old */
      const jumps = (lines: readonly (readonly [string, number])[]): string => {
        const u = leave(lines);
        const i = u.findIndex((x, k) => k > 0 && (x < u[k - 1]! || (x < u[k - 1]! + least && x < lines[k]![1] + oldest)));
        return i < 0 ? '' : `"${lines[i]![0].slice(0, 28)}" written at ${lines[i]![1]} leaves at ${u[i]}, the line ahead of it at ${u[i - 1]}`;
      };
      // every burst of the real lines, three to eight of them, each 0.1 to 1.5 s after the one before
      let rnd = 20261227;
      const next = (n: number): number => {
        rnd = (Math.imul(rnd, 1664525) + 1013904223) >>> 0;
        return rnd % n;
      };
      let bad = jumps(four);
      let longest = 0;
      for (let k = 0; k < 500 && bad === ''; k++) {
        let at = 0;
        const lines = Array.from({ length: 3 + next(6) }, () => [real[next(real.length)]!, (at += 100 + next(1400))] as const);
        bad = jumps(lines);
        leave(lines).forEach((x, i) => (longest = Math.max(longest, x - lines[i]![1])));
      }
      check(
        'match log: ...and they leave in the order they were written: no line is taken away before the one ahead of it has been gone a second and its fade (so one that waited unseen on a phone is shown), unless it is twelve seconds old; four in a second lose none',
        bad === '' && elLast.EVENT_LINE_LAST_MS === 12_000 && longest <= 12_000,
        bad || `longest ${longest} ms, limit ${elLast.EVENT_LINE_LAST_MS}`,
      );
    }

    // ── WHERE THEY STAND IN A MATCH: at the foot between the thumbs, under nothing and on no control ──
    const log = body(base, LOG);
    const strip = pad.LOG_STRIP ?? NaN;
    const atFoot = /(?:^|[\s;])bottom:/.test(log) && !/top: var\(--ds-s-3\)/.test(log);
    check(
      'match log (css): a phone’s lines stand at the foot in the span the pad leaves, no higher than the strip the span is measured for, and a line with no room is outside the box and not on a control',
      atFoot && len(log, 'bottom') === 4 && /^var\(--log-left, /.test(decl(log, 'left')) && /^var\(--log-width, /.test(decl(log, 'width')) && len(log, 'max-height') === strip - 4 && decl(log, 'flex-wrap') === 'wrap' && decl(log, 'overflow') === 'hidden' && decl(body(base, `${LOG}::before`), 'width') === '100%' && decl(log, 'gap') === 'var(--ds-s-1)' && decl(body(base, `${LOG}::before`), 'margin-bottom') === 'calc(-1 * var(--ds-s-1))' && !/transform/.test(log),
      `${log.replace(/\s+/g, ' ').trim()} | strip ${strip}`,
    );
    check(
      'match log: ...and `GameView` gives that span from the pad on screen (`logSpan`), which it lays out for a match as well as a lesson, in a match only: a lesson keeps its own place and gets the floor under it',
      // the pad was laid out for a lesson alone (`hud?.tutorial`): asked for a match the span came back empty and the lines went to the sheet's fallback
      /const placed = touchPad && stage && hud \? packTouchControls\(touchButtonsOf\(hud, settings\.spec\), settings\.mobileLayout, vp\) : null;/.test(view) &&
        /: logAt && \(\{ '--log-left': `\$\{Math\.round\(logAt\.left\)\}px`, '--log-width': `\$\{Math\.round\(logAt\.width\)\}px`/.test(view) && /logSpan\(placed \? \[placed\.drive, placed\.turn, \.\.\.placed\.buttons\] : \[\], vp\)/.test(view) && /hud\?\.tutorial\s*\? placed && \(\{ '--log-floor':/.test(view) && /style=\{logRoom \|\| undefined\}/.test(view),
    );
    /** where the sheet puts a phone's lines in a match: the strip at the foot, or (as it was) two rows top centre */
    const logBox = (w: number, h: number, span: { left: number; width: number } | null | undefined): MarkerBox =>
      atFoot && span ? { x: span.left, y: h - strip, w: span.width, h: strip - 4 } : { x: w / 4, y: len(log, 'top'), w: w / 2, h: 34 };
    const sponsor: MarkerBox = { x: 68, y: 12, w: 174, h: 44 };
    const score: MarkerBox = { x: 12, y: 68, w: 118, h: 140 };
    {
      // a pad of the player's own: a button dragged into the middle of the foot leaves a sliver on its left
      const p = packTouchControls(visibleTouchButtons('decode', { spec: DEFAULT_SPEC, autoIntake: true, autoFire: true, fieldCentric: true, aimAssist: true }), DEFAULT_MOBILE_LAYOUT, { w: 568, h: 320 });
      const all = [p.drive, p.turn, ...p.buttons];
      const whole = pad.logSpan?.(all, { w: 568, h: 320 });
      const span = (x: number): { left: number; width: number } | null | undefined => pad.logSpan?.([...all, { x, y: 290, size: 44 }], { w: 568, h: 320 });
      check(
        'match log: with a button of the player’s own in the middle of the foot the lines take the middle half (the sheet’s fallback), not a sliver the longest line could never stand in; one further along just shortens the span',
        !!whole && span(300) === null && /^var\(--log-left, 25%\)$/.test(decl(log, 'left')) && /^var\(--log-width, 50%\)$/.test(decl(log, 'width')) && span(420)?.left === whole.left && Math.abs((span(420)?.width ?? 0) - (420 - 22 - 8 - whole.left)) < 0.01,
        `${JSON.stringify(whole)} / ${JSON.stringify(span(300))} / ${JSON.stringify(span(420))}`,
      );
    }
    for (const [w, h] of PHONES) {
      const onPad: string[] = [];
      let narrowest = Infinity;
      for (const gameId of ['decode', 'biobuzz'] as const) {
        const spec = gameId === 'biobuzz' ? BB_DEFAULT_SPEC : DEFAULT_SPEC;
        // a new player's pad (everything automatic) and the fullest one, with either thumb driving
        for (const auto of [true, false])
          for (const right of [false, true]) {
            const set = visibleTouchButtons(gameId, { spec, autoIntake: auto, autoFire: auto, fieldCentric: auto, aimAssist: true });
            const p = packTouchControls(set, withDriveThumb(DEFAULT_MOBILE_LAYOUT, right), { w, h });
            const all = [p.drive, p.turn, ...p.buttons];
            const span = pad.logSpan?.(all, { w, h });
            const box = logBox(w, h, span);
            narrowest = Math.min(narrowest, box.w);
            const under = all.filter((c) => hits(box, boxOf(c))).length;
            const card: MarkerBox = { x: w - 12 - (gameId === 'decode' ? 85 : 52), y: 12, w: gameId === 'decode' ? 85 : 52, h: 126 };
            const met = Object.entries({ sponsor, score, card }).filter(([, b]) => hits(box, b)).map(([k]) => k);
            if (under > 0 || met.length > 0) onPad.push(`${gameId} ${auto ? 'auto' : 'full'} ${right ? 'right' : 'left'}: ${under} controls, ${met.join(' ')}`);
          }
      }
      check(`match log (${w}x${h}): the lines’ strip is clear of every thumb control, the sponsor, the score and the hopper card, in both games, on a new player’s pad and the fullest, whichever thumb drives`, onPad.length === 0, onPad.slice(0, 3).join('; '));
      // the longest line there is (BIOBUZZ's G402, 86 letters at 5.7px in a row of the width less 18): its rows, one over for words that break early
      const rows = Math.ceil((86 * 5.7) / (narrowest - 18)) + 1;
      check(`match log (${w}x${h}): ...and it is wide enough that the longest foul line there is, and a short one after it, stand whole in the strip`, narrowest >= 190 && rows * 14 + 6 + 4 + 20 <= strip - 4, `${narrowest.toFixed(0)}px, ${rows} rows`);
      for (const alliance of ['blue', 'red'] as const) {
        const { cam } = flatMarkerView(w, h, alliance, true, null);
        const world = createDecodeWorld('match', 20260918, [tutorialSetup(alliance, { ...DEFAULT_SPEC })]);
        const p = cam.worldToScreen(world.robots[0]!.pos);
        const reach = 9 * cam.scale;
        const robot: MarkerBox = { x: p.x - reach, y: p.y - reach, w: 2 * reach, h: 2 * reach };
        const gc = cam.worldToScreen(goalCenter(alliance));
        const corners = [cam.worldToScreen({ x: -72, y: -72 }), cam.worldToScreen({ x: 72, y: 72 })];
        const field = { top: Math.min(corners[0]!.y, corners[1]!.y), bottom: Math.max(corners[0]!.y, corners[1]!.y), left: Math.min(corners[0]!.x, corners[1]!.x), right: Math.max(corners[0]!.x, corners[1]!.x) };
        // the goal's mouth: two feet about its centre, as much of that as is inside the field's outline (a pixel)
        const gy = Math.max(field.top + 1, gc.y - 12 * cam.scale);
        const goal: MarkerBox = { x: gc.x - 12 * cam.scale, y: gy, w: 24 * cam.scale, h: gc.y + 12 * cam.scale - gy };
        const set = visibleTouchButtons('decode', { spec: DEFAULT_SPEC, autoIntake: true, autoFire: true, fieldCentric: true, aimAssist: true });
        const p0 = packTouchControls(set, DEFAULT_MOBILE_LAYOUT, { w, h });
        const box = logBox(w, h, pad.logSpan?.([p0.drive, p0.turn, ...p0.buttons], { w, h }));
        // one row of a line is 20px (11px type, its padding and edge)
        const oneRow = atFoot ? h - 4 - 20 >= field.bottom - 1 : len(log, 'top') + 20 <= field.top + 1;
        check(
          `match log (${w}x${h}, decode ${alliance}): the lines are off the robot where it starts and off its goal, and one row of them is off the field altogether`,
          !hits(box, robot) && !hits(box, goal) && oneRow,
          `lines ${JSON.stringify(box)}, robot ${JSON.stringify(robot)}, goal ${JSON.stringify(goal)}, field ${field.top.toFixed(0)} to ${field.bottom.toFixed(0)}`,
        );

        // ── DECODE'S NOTES: beside the hopper card where the gutter holds them, one row over the field where it does not ──
        const narrow = inner('(max-width: 739px)');
        const ROW = '.ph-match:has(.dec-hud-left) .hud .breakdown-row';
        const one = '.ph-match:has(.dec-hud-left) .breakdown-row >';
        const rowed =
          w <= 739 &&
          decl(body(narrow, ROW), 'flex-direction') === 'row-reverse' &&
          decl(body(narrow, ROW), 'align-items') === 'flex-start' &&
          decl(body(narrow, `${one} .tally`), 'display') === 'none' &&
          // one row and no more: a chip with no room is not shown. That is the fouls, never the pace (the block below)
          len(body(narrow, ROW), 'max-height') === 24 && decl(body(narrow, ROW), 'overflow') === 'hidden' && 18 + len(body(narrow, ROW), 'row-gap') >= 24 && decl(body(narrow, `${one} .pace`), 'order') === '1';
        // widths as the app draws them (measured on a 568 phone: RAMP 3/9 is 65, FOULS 2 MIN · 1 MAJ is 119,
        // and the widest of the four, PATTERN 0 PTS, is 92), each with a little over
        const RAMP = 68;
        const FOULS = 124;
        const WIDEST = 98;
        const rightEdge = w - 12 - 85 - 12;
        const notes: MarkerBox = { x: rightEdge - RAMP - 4 - FOULS, y: 12, w: RAMP + 4 + FOULS, h: 18 };
        const four: MarkerBox = { x: rightEdge - WIDEST, y: 12, w: WIDEST, h: 4 * 18 + 3 * 4 };
        const shown = rowed ? notes : four;
        const onField = shown.x < field.right - 0.5 && shown.y + shown.h > field.top + 1;
        check(
          `notes (${w}x${h}, decode ${alliance}): the notes are off the field inside its outline, so off the goal and the robot starting beside it${rowed ? ': RAMP in one row over it, with room beside it for fouls of both kinds' : ': the four in their column beside the card'}`,
          !onField && !hits(shown, robot) && !hits(shown, goal) && (!rowed || notes.x >= 254),
          `notes ${JSON.stringify(shown)}, field from y ${field.top.toFixed(0)} to x ${field.right.toFixed(0)}, robot ${JSON.stringify(robot)}`,
        );
      }
    }
    const row = body(inner('(max-width: 739px)'), '.ph-match:has(.dec-hud-left) .hud .breakdown-row');
    check(
      'notes: the three the score adds up are marked in the HUD and RAMP is not, they are hidden only in a phone’s DECODE match under 740 wide, and the row there ends where the sponsor’s does',
      /<span className="tally">CLASSIFIED \{hud\.classifiedCount\}<\/span>\s*<span className="tally">OVERFLOW \{hud\.overflowCount\}<\/span>\s*<span className="tally">\s*PATTERN/.test(view) && /<span>RAMP \{hud\.rampCount\}\/9<\/span>/.test(view) && (phone.match(/\.tally/g) ?? []).length === 1 && !/\.tally/.test(styles) && !/\.tally/.test(base) && /^calc\(100% - 254px - var\(--ph-r\) - var\(--ph-card\) - var\(--ds-s-3\)\)$/.test(decl(row, 'width')) && decl(row, 'max-width') === '' && decl(row, 'justify-content') === 'flex-start',
      row.replace(/\s+/g, ' ').trim(),
    );
    // ── UNDER 740 THE PACE CHIP IS ALWAYS THERE AND WHOLE, AND IT IS THE FOULS THAT GIVE WAY ──
    // The pace was last in the row, so on a 568 phone one foul of each kind took it off, and the rule is that a
    // refusal is said on the chip. Now: RAMP, the pace, then the fouls in the room that is left, short of their
    // word where that is all there is room for, and not there at all under 100, whatever the tally.
    {
      const narrow = inner('(max-width: 739px)');
      const one = '.ph-match:has(.dec-hud-left) .breakdown-row >';
      const fouls = body(narrow, `${one} .warn`);
      const pill = body(narrow, `${one} .warn > [aria-hidden]`);
      const HIDE = `${one} .foul-both .foul-word`;
      // the widest screen whose paced row has no fouls chip, read off the query itself
      const pacedQuery = /@media \(max-width: (\d+)px\) \{\s*\.ph-match:has\(\.dec-hud-left\) \.breakdown-row:has\(> \.pace\) > \.warn \{\s*display: none;\s*\}\s*\}/.exec(phone);
      const pacedMax = pacedQuery ? Number(pacedQuery[1]) : NaN;
      const word = [...phone.matchAll(/@container foul-room \(min-width: (\d+)px\) \{\s*([^{}]+)\{([^{}]*)\}\s*\}/g)].map((m) => ({ min: Number(m[1]), sel: m[2]!.trim(), css: m[3]! }));
      const basis = /^1 1 (\d+)px$/.exec(decl(fouls, 'flex'));
      const BASIS = basis ? Number(basis[1]) : NaN;
      /** how many classes and pseudo-classes a selector names: with no ids and no elements, that is its weight */
      const weight = (sel: string): number => (sel.match(/\.[\w-]+|\[[^\]]+\]/g) ?? []).length + (sel.match(/:has\(/g) ?? []).length;
      const chip = at('src/ui/FoulChip.tsx');
      check(
        'notes: under 740 the pace is beside RAMP and the fouls come after it, in a chip as wide as the room that is left, with its pill one element down',
        decl(body(narrow, `${one} .pace`), 'order') === '1' && decl(fouls, 'order') === '2' && BASIS === 100 && decl(fouls, 'container') === 'foul-room / inline-size' && decl(fouls, 'display') === 'flex' && decl(fouls, 'flex-direction') === 'row-reverse' &&
          decl(fouls, 'padding') === '0' && decl(fouls, 'border') === '0' && decl(pill, 'flex') === 'none' && decl(pill, 'border') === '1px solid' && decl(pill, 'background') === 'var(--ds-hud-soft)' && decl(body(narrow, HIDE), 'display') === 'none',
        `${fouls.replace(/\s+/g, ' ').trim()} | ${pill.replace(/\s+/g, ' ').trim()}`,
      );
      check(
        'notes: the fouls chip says which width it is (both kinds, ten or more of one) and its word is a span of its own, so the word can go before the chip does',
        /f\.minor > 0 && f\.major > 0 \? ' foul-both' : ''/.test(chip) && /f\.minor > 9 \|\| f\.major > 9 \? ' foul-wide' : ''/.test(chip) && /<span className="foul-word">FOULS <\/span>\s*\{parts\}/.test(chip) && /<span className=\{`warn\$\{width\}`\}>/.test(chip),
      );
      // THE BUG THIS WAS WRITTEN WITH: the two rules that bring the word back were shorter than the one that takes
      // it out, so they lost to it and `2 MIN · 1 MAJ` was all a 736 phone with 179px of room ever showed
      check(
        'notes: the word comes back at 122 of room (136 with ten or more of a kind), by rules that outrank the one that takes it out',
        word.length === 2 && word[0]!.min === 122 && word[1]!.min === 136 && word[0]!.sel === `${one} .foul-both:not(.foul-wide) .foul-word` && word[1]!.sel === `${one} .foul-both.foul-wide .foul-word` &&
          word.every((r) => decl(r.css, 'display') === 'inline' && weight(r.sel) > weight(HIDE)) && phone.indexOf('@container foul-room (min-width: 122px)') > phone.indexOf(HIDE),
        word.map((r) => `${r.min}: ${r.sel} (${weight(r.sel)} against ${weight(HIDE)})`).join(' | '),
      );

      // WIDTHS AS THE APP DRAWS THEM (a real paced match at 640x360, figures tabular; px). The widest of each form
      const RAMP = 65;
      const GAP = 4;
      const VALUES: Record<string, number> = { '0 PB': 37.5, '— PB': 40.2, '— WR': 43, '+12 PB': 51.2, '+123 PB': 58, '−123 WR': 60.8, '— REPLAY': 65, '+123 REPLAY': 82.8 };
      const REFUSALS: Record<string, number> = { 'PB · SIGN IN': 73.2, 'PB · NONE YET': 86.3, 'WR · NONE YET': 89.2, 'PB · OLD VERSION': 103.5, 'PB · UNAVAILABLE': 105.6, 'WR · OLD VERSION': 106.4, 'WR · UNAVAILABLE': 108.5, 'REPLAY · NOT PICKED': 121, 'REPLAY · OLD VERSION': 128.2, 'REPLAY · UNAVAILABLE': 130.3 };
      /** a tally: is it both kinds, has it ten or more of one, and how wide it is with its word and without */
      const TALLIES = [
        { name: 'one kind', both: false, wide: false, full: 83.4, short: 83.4 },
        { name: 'ten of one kind', both: false, wide: true, full: 90.2, short: 90.2 },
        { name: 'both kinds', both: true, wide: false, full: 121.3, short: 85.2 },
        { name: 'both, ten of one', both: true, wide: true, full: 135.3, short: 99.2 },
      ];
      /** what the row shows: the CSS above, by its own numbers */
      const shows = (w: number, pace: number | null, t: (typeof TALLIES)[number]): { paceWhole: boolean; room: number; form: 'none' | 'word' | 'short'; clipped: boolean } => {
        const rowW = w - 254 - 12 - 85 - 12;
        const paceWhole = pace === null || RAMP + GAP + pace <= rowW;
        const room = rowW - RAMP - GAP - (pace === null ? 0 : pace + GAP);
        // a flex item whose basis does not fit goes to a second row, and the row is one row high
        if ((pace !== null && w <= pacedMax) || room < BASIS) return { paceWhole, room, form: 'none', clipped: false };
        const withWord = !t.both || room >= (t.wide ? word[1]!.min : word[0]!.min);
        return { paceWhole, room, form: withWord ? 'word' : 'short', clipped: (withWord ? t.full : t.short) > room + 0.01 };
      };
      const SIZES = [568, 600, 619, 620, 640, 667, 700, 736, 739];
      const PACES: [string, number | null][] = [['off', null], ...Object.entries(VALUES), ...Object.entries(REFUSALS)];
      const bad: string[] = [];
      for (const w of SIZES)
        for (const [name, pace] of PACES) {
          const all = TALLIES.map((t) => shows(w, pace, t));
          // the pace is whole whatever the fouls are; no form of the fouls is ever cut; and whether there is a
          // fouls chip does not turn on the tally, so one never goes away as a foul is added
          if (!all.every((r) => r.paceWhole)) bad.push(`${w} ${name}: the pace does not fit beside RAMP`);
          if (all.some((r) => r.clipped)) bad.push(`${w} ${name}: a fouls chip is cut (${all.map((r) => r.form).join()}, room ${all[0]!.room.toFixed(1)})`);
          if (new Set(all.map((r) => r.form === 'none')).size !== 1) bad.push(`${w} ${name}: the fouls chip comes and goes with the tally (${all.map((r) => r.form).join()})`);
          // ...nor on the pace's digits: at one width every VALUE gives the same answer
          if (pace !== null && name in VALUES && (all[0]!.form === 'none') !== (shows(w, VALUES['0 PB']!, TALLIES[0]!).form === 'none')) bad.push(`${w} ${name}: the fouls chip comes and goes with the pace's digits`);
        }
      check('notes: at every width under 740, with every pace chip there is, the pace is whole beside RAMP, no fouls chip is cut, and whether there is one turns on neither the tally nor the pace’s digits', bad.length === 0, bad.slice(0, 6).join('; '));
      const at568 = TALLIES.map((t) => shows(568, null, t).form).join();
      const paced568 = PACES.filter(([, p]) => p !== null).every(([, p]) => TALLIES.every((t) => shows(568, p, t).form === 'none'));
      const values620 = Object.values(VALUES).every((p) => TALLIES.every((t) => shows(620, p, t).form !== 'none'));
      const refusals667 = Object.values(REFUSALS).every((p) => TALLIES.every((t) => shows(667, p, t).form !== 'none'));
      const both640 = shows(640, REFUSALS['PB · NONE YET']!, TALLIES[2]!).form;
      const wr640 = shows(640, REFUSALS['WR · OLD VERSION']!, TALLIES[0]!).form;
      check(
        'notes: a 568 phone shows the fouls with their word when the pace is off and the pace alone when it is on; from 620 every pace value leaves the fouls their place, and from 667 every refusal does',
        pacedMax === 619 && at568 === 'word,word,word,word' && paced568 && values620 && refusals667 && both640 === 'short' && wr640 === 'none',
        `568 with no pace: ${at568}; paced row has no fouls chip to ${pacedMax}; 640 with PB · NONE YET and both kinds: ${both640}; 640 with WR · OLD VERSION: ${wr640}`,
      );
    }

    // 740 is where the gutter beside DECODE's 85px card first holds the widest note: half the screen, less half
    // the field (0.4082 of the height on the phone's camera). The 16:9 phones end at 736, the long ones start at 740
    const fits = ([w, h]: readonly [number, number]): boolean => w / 2 - flatMarkerView(w, h, 'blue', true, null).cam.scale * 72 >= 12 + 85 + 12 + 98 - 0.5;
    check('notes: the phones from 740 wide up (740x360 to 932x430) have the room for the column beside the card, and 568, 640, 667 and 736 do not', ([[740, 360], [780, 360], [812, 375], [844, 390], [852, 393], [896, 414], [932, 430]] as const).every(fits) && !([[568, 320], [640, 360], [667, 375], [736, 414]] as const).some(fits));

    // ── A LESSON'S LINES KEEP THEIR PLACE, AND STOP AT THE STICK ──
    const lesson = body(base, LESSON);
    const small = body(inner('(max-width: 660px), (max-height: 340px)'), LESSON);
    const top = len(lesson, 'top');
    const offStick: string[] = [];
    const past: string[] = [];
    // the box is never shorter than the tallest line there is (BIOBUZZ's G402): five rows in the 140 lane, three in the 208 one
    const least = (css: string): number => Number(/^max\((\d+)px, calc\(var\(--log-floor\) - 172px \+ var\(--ds-s-2\)\)\)$/.exec(decl(css, 'max-height'))?.[1] ?? NaN);
    for (const [w, h] of [...PHONES, [800, 360]] as const)
      for (const gameId of ['decode', 'biobuzz'] as const)
        for (const right of [false, true]) {
          const set = visibleTouchButtons(gameId, { spec: gameId === 'biobuzz' ? BB_DEFAULT_SPEC : DEFAULT_SPEC, autoIntake: false, autoFire: false, fieldCentric: false, aimAssist: true });
          const p = packTouchControls(set, withDriveThumb(DEFAULT_MOBILE_LAYOUT, right), { w, h });
          const left = right ? p.turn : p.drive;
          const floor = Math.round(pad.logFloor?.([p.drive, p.turn], { w, h }) ?? NaN);
          const tallest = w <= 660 || h <= 340 ? least(small) : least(lesson);
          // what the sheet allows: to the floor and the ring's 8px rim, or the tallest line
          const room = Math.max(tallest, floor - top + 8);
          // two short lines (20 each, 4 between) are the pictures; a wrapped line (34) and another are what stood on the stick
          const twoShort = 44;
          const ok = floor === Math.round(left.y - left.size / 2) && room >= twoShort && room >= tallest;
          if (!ok) offStick.push(`${w}x${h} ${gameId} ${right ? 'right' : 'left'}: floor ${floor}, stick from ${(left.y - left.size / 2).toFixed(0)}, room ${room}`);
          if (top + room > floor + 8 && !past.includes(`${w}x${h} by ${top + room - floor - 8}`)) past.push(`${w}x${h} by ${top + room - floor - 8}`);
        }
    check(
      'lesson log: on a sideways phone the lines stop at the stick under them (8px of its rim, where two short lines have always reached) and the next line waits its turn, so a foul line and another are no longer on DRIVE and its label; the box still holds the tallest line there is',
      offStick.length === 0 && least(lesson) === 5 * 14 + 6 && least(small) === 3 * 14 + 6 && top === pad.LESSON_LOG?.top && len(small, 'max-width') === pad.LESSON_LOG?.lane && len(lesson, 'width') === len(lesson, 'max-width') && len(small, 'width') === len(small, 'max-width') && len(lesson, 'max-width') === 140 && decl(lesson, 'bottom') === 'auto' && /left: var\(--ph-l\)/.test(lesson),
      offStick.slice(0, 3).join('; ') || lesson.replace(/\s+/g, ' ').trim(),
    );
    check(
      'lesson log: ...which only on the 360-tall phones over 660 wide is taller than the room to the rim: that one line still ends 6 to 12px past it there, as it always did, and nothing does on a 568, 640, 667 or 844 phone',
      past.join() === '740x360 by 6,800x360 by 12',
      past.join(),
    );
    check(
      'match log: nothing else moves (css): a tablet’s lines and a desktop’s are where they were, the foot and its filler are a phone’s alone, and the lines of a lesson are still named by this sheet only',
      /^\s*top: 116px;\s*left: var\(--ds-s-3\);\s*$/.test(body(base, '.tb-match .eventlog')) && /left: 14px;\s*top: 52px;/.test(body(styles, '.eventlog')) && !/::before/.test(body(styles, '.eventlog::before')) && [...phone.matchAll(/([^{}]+)\{[^{}]*\}/g)].map((m) => m[1].trim()).filter((sel) => /\.eventlog/.test(sel)).every((sel) => /^(@media[^{]*\{\s*)?\.(ph|tb)-match/.test(sel)) && !/\.ds-tut[^{}]*\.eventlog/.test(shell) && atFoot,
    );
  }
}

import type {
  Alliance,
  Artifact,
  GameMode,
  GameSettings,
  GoalState,
  Physics,
  RobotSpec,
  RobotState,
  StartPose,
  Vec2,
  World,
} from '../../types';
import * as C from '../../config';
import { clamp, datan2, dcos, dsin, nextRandom, rot, wrapAngle } from '../../math';
import {
  MOTIFS,
  coerceSetup,
  type RobotSetup,
} from '../../sim/spawn';
import { emptyScore } from '../../sim/scoring';
import {
  BB_FLOWERS,
  BB_GARDEN,
  BB_HALF_X,
  BB_HALF_Y,
  BB_HIVE_CELL_DY,
  BB_HIVE_OPEN_Z,
  BB_HIVE_X,
  BB_NECTAR_R,
  BB_POLLEN_R,
  BB_START_POSES,
  bbArchetypeWallExtra,
  bbLoadingZoneSpot,
  bbMirror,
} from './config';
import { capturePollen } from './elements';
import { bbFlowerDropSlack, bbFlowerScatter, flowerStackZ } from './flower';
import { bbCoerceSpec } from './robotConfig';
import { bbFixedTilts, bbFootprint } from './robot';
import { rotatedPolyBounds } from '../../sim/imported';
import { bbIntakeMountOf } from './mounts';
import { bbSnapStart, bbStartFootprint } from './start';
import { bbFoldedFootprint, bbStageAtStart } from './intakeStage';
import { bbWallsAtStart } from './score';
import { biobuzzPhysics, emptyBiobuzzState, type BiobuzzState } from './state';
import { flySeed } from '../../sim/flywheel';
import { clampTurretYaw } from '../../sim/sandbox';
import { bbStartsAimed } from './legal';
import { BB_HOOD_DEFAULT_DEG, BB_TURRET_PITCH_REST } from './config';
import { bbIntakeKindOf, bbIsTurreted, bbLauncherOf } from './mechs';

/**
 * BIOBUZZ world spawn — a PLAYABLE, UNSCORED match.
 *
 * Robots start at their alliance's two anchors; the field is STAGED to Fig 10-2 by
 * `stageBiobuzz`. BIOBUZZ state rides `world.biobuzz`, and the shared
 * `goals`/`scores`/`motif`/`match` are kept INERT-BUT-PRESENT because `worldHash`, the
 * snapshot diff and the HUD all read them and a missing field is a crash rather than a zero.
 *
 * DETERMINISM. The staging layout is FIXED — every element's place comes from the manual's
 * figures and the constants, not from a draw — so the world is identical for every seed, and
 * the mulberry32 chain off `seed` is advanced once and stored back on `world.rngState` for
 * the match to continue. Nothing here reads a clock, the DOM or `Math.random`: same seed,
 * same world, on the client and on the server, which is what makes a replay and a
 * multiplayer match agree.
 *
 * ⚠️ **ONE EXCEPTION, AND IT IS STILL NOT A DRAW: a `'3d'` world's four FLOWER columns are
 * SCATTERED off the bore axis** (`flowerStack`). The offset is a pure HASH of `world.rngState`
 * — read as a mix, never advanced — with the element's id and its flower's index, so the chain
 * is untouched, a 2D world takes no offset at all and keeps its exact previous bytes, and two
 * peers with the same seed still stage the same field.
 */

interface Pose {
  pos: Vec2;
  heading: number;
}

/**
 * SANITIZE ONE SETUP — the shared `coerceSetup`, plus this game's spec base.
 *
 * This used to be a full FORK of `coerceSetup`, and both reasons its header gave are gone:
 * the `startIndex` clamp reads `simModuleFor(game).startPoseCount` (per game, so
 * `BB_START_POSE_COUNT` here), and the DECODE G304 repair is gated on the module's
 * `startLegality`, which is false for this game. What is left is genuinely ours — the SPEC
 * BASE: `bbCoerceSpec` resolves this game's own size envelope and mount lists, where the
 * shared coercer would resolve DECODE's.
 *
 * So: one chokepoint, one override. Everything else (alliance enum, `startIndex` range,
 * `coerceStartPose`, the auto path with `autoPathEnabled` forced false when there is no
 * usable path, per-flag assists, and the PRESERVED `id` that keys the command map) comes
 * from the shared function and stays in step with it.
 */
function coerceBiobuzzSetup(s: RobotSetup): RobotSetup {
  return { ...coerceSetup(s, 'biobuzz'), spec: bbCoerceSpec(s.spec) };
}

/**
 * THE FOOTPRINT FITS INSIDE THE FIELD — the containment invariant a start pose has to satisfy,
 * enforced on the FINAL pose (after the alliance mirror) by sliding the chassis in.
 *
 * A custom pose used to be validated on its CENTRE ALONE: `coerceStartPose` (`src/sim/
 * spawn.ts`) clamps `x`/`y` to ±`FIELD_HALF` and nothing else, so a pose at the corner spawned
 * a robot with half its frame — and all of its sweeper — through the wall. BIOBUZZ has no
 * published start legality (`startLegality: false`), so there is no G304 analogue to snap to
 * the way `coerceSetup` does for DECODE; what there IS, and what does not need a manual, is
 * that a robot must begin the match inside the field. Rapier will not fix it either: the
 * perimeter invariant in `solveRobots` clamps GROWTH past the wall and deliberately leaves a
 * body that was ALREADY outside alone, so an out-of-bounds spawn simply stays out of bounds.
 *
 * The FOOTPRINT, not the chassis box, for the same reason `footprintExtents` is what the
 * solver collides on: the sweeper is a physical part of the robot and `bbFootprint` grows the
 * box by its reach on whichever edge(s) it is mounted. And the ROTATED footprint, measured as
 * the axis-aligned box the turned rectangle actually occupies — a robot at 45° reaches further
 * toward a wall than its half-length.
 *
 * It SLIDES rather than rejects: a translation is the smallest repair that keeps the driver's
 * chosen heading and their intent (a pose against the wall stays against the wall), and the
 * AABB translates exactly with the centre, so the fix is a single subtraction with no search.
 * A footprint too large for the field at all cannot be made to fit, so it is centred on that
 * axis — unreachable today (the size envelope is an 18in cube on a 144in field) and it must
 * not silently produce an inverted clamp.
 *
 * Applied to the ANCHORS too, deliberately: they are hand-placed `APPROX` numbers, and this is
 * a no-op for them (`npm run test:bb` asserts every anchor's footprint is already inside) but
 * it means there is no spawn path left that can place a robot through a wall. Deterministic
 * and idempotent — `f(f(x)) === f(x)`, so it cannot walk a pose across repeated coercion.
 */
function bbFitPose(spec: RobotSpec, pose: Pose, footprint: { front: number; rear: number; half: number } = bbFootprint(spec)): Pose {
  const e = footprint;
  const c = dcos(pose.heading);
  const s = dsin(pose.heading);
  // an IMPORTED robot is fitted by the box its HULL occupies at this heading (its centre and
  // half-extents), not by its bounding box turned — the hull is the whole robot, sweeper included
  const hb = spec.imported ? rotatedPolyBounds(spec.imported.hull, c, s) : null;
  // the footprint's own centre — offset from the robot's origin whenever the sweeper makes it
  // asymmetric fore-and-aft (a front-only mount), and it rotates with the chassis
  const half = (e.front + e.rear) / 2;
  const off = (e.front - e.rear) / 2;
  const cx = hb ? pose.pos.x + (hb.minX + hb.maxX) / 2 : pose.pos.x + off * c;
  const cy = hb ? pose.pos.y + (hb.minY + hb.maxY) / 2 : pose.pos.y + off * s;
  // the axis-aligned half-extents of the rotated rectangle
  const ax = hb ? (hb.maxX - hb.minX) / 2 : Math.abs(half * c) + Math.abs(e.half * s);
  const ay = hb ? (hb.maxY - hb.minY) / 2 : Math.abs(half * s) + Math.abs(e.half * c);
  const limX = Math.max(0, BB_HALF_X - ax);
  const limY = Math.max(0, BB_HALF_Y - ay);
  return {
    pos: { x: pose.pos.x + (clamp(cx, -limX, limX) - cx), y: pose.pos.y + (clamp(cy, -limY, limY) - cy) },
    heading: pose.heading,
  };
}

/**
 * ⚠️ **THE FOLDED ARCHETYPE'S OWN REACH HARDWARE, GROWN INTO THE CONTAINMENT FOOTPRINT — 3D
 * ONLY** (owner, 2026-09-20: "It should be a collider."). `bbFootprint` itself is UNCHANGED
 * (2D has no archetype collider to protect and stays exactly as drawn — see
 * `docs/area/biobuzz.md`'s "2D stays drawing-only" bullet); this is ADDITIVE, at the one place a
 * robot is placed against a wall, using `bbArchetypeWallExtra`'s plain scalar (`config.ts`) on
 * whichever edge(s) the archetype's own mount already grows (the SAME front/rear/half
 * conditional `bbFootprint` uses, since the extra hardware sits on exactly the edge the reach
 * itself does).
 *
 * Why here and not a spawn-time SIMULATION: a `siderollers` wheel sitting low and near the floor
 * puts Rapier's own SAT pick between "push it out sideways" and "push it out through the floor"
 * close enough that the floor wins, the two corrections cancel, and the robot never settles at
 * all (measured — see `bbArchetypeWallExtra`'s own header). Backing the pose off BEFORE the
 * engine ever builds a collider is deterministic by construction (no solver, no settle time) and
 * sidesteps that failure mode outright rather than tuning around it.
 */
function bb3dStartFootprint(spec: RobotSpec): { front: number; rear: number; half: number } {
  const fe = bbFootprint(spec);
  const extra = bbArchetypeWallExtra(bbIntakeKindOf(spec));
  if (extra <= 0) return bbFoldedFootprint(spec, fe);
  const mount = bbIntakeMountOf(spec);
  const ends = mount === 'front' || mount === 'frontback';
  const rearMounted = mount === 'back' || mount === 'frontback';
  // ...then the mouths that start folded are drawn in to what is there (`intakeStage.ts`)
  return bbFoldedFootprint(spec, {
    front: fe.front + (ends ? extra : 0),
    rear: fe.rear + (rearMounted ? extra : 0),
    half: fe.half + (mount === 'side' ? extra : 0),
  });
}

/**
 * A robot's start pose. The named `BB_START_POSES` anchors are CANONICAL for BLUE; RED is the
 * POINT MIRROR of them, and the mirror is applied HERE and nowhere else so no other file has
 * to know which alliance is which side.
 *
 * THE MIRROR IS `bbMirror` — a 180° ROTATION about the origin (`x → −x`, `y → −y`,
 * `heading → heading + π`), not the x-reflection this used to do. BIOBUZZ's layout is
 * point-symmetric (§9.3): red's LOADING ZONE is on the far half of the left wall and blue's
 * is the diagonal opposite, so reflecting in x alone puts a red robot beside BLUE's zone at
 * blue's y — the right side of the field, the wrong end of it. Every other mirrored thing on
 * this field (zones, gardens, garden lines) goes through the same helper, which is the point:
 * one definition of "the other alliance's version of this".
 *
 * A CUSTOM pose wins over the anchor index (the same contract DECODE uses) and is stored in
 * the canonical blue frame, so it is mirrored on the same path.
 *
 * ONLY THE ANCHORS ARE SNAPPED TO G304 (`bbSnapStart`, `./start`). An anchor is a NAMED SEAT
 * — "against the rear wall, facing the FIELD" — and the exact inch it lands on depends on the
 * chassis, so re-seating it per build is what the name means rather than a repair of a wrong
 * number. A CUSTOM pose is the opposite: a deliberate placement by a scene author, a driver or
 * a replay, and a spawner that dragged it to the nearest legal wall would make "put the robot
 * under the HIVE" or "put the robot 18 in off a FRAME leg" impossible to express. DECODE does
 * not do it either (`coerceStartPose` clamps to the field and nothing more), and BIOBUZZ
 * publishes `startLegality: false`, so nothing here claims to enforce G304 on a pose someone
 * asked for by name — `bbEvalStart` is available to anything that wants to ASK.
 *
 * Both paths are still fitted inside the perimeter (`bbFitPose`) — containment is not a rule
 * from the manual, it is what makes the pose representable at all.
 */
function bbStartPose(
  spec: RobotSpec,
  alliance: Alliance,
  index: number,
  custom: StartPose | null | undefined,
  physics: Physics,
): Pose {
  const base: Pose = custom
    ? { pos: { x: custom.x, y: custom.y }, heading: (custom.headingDeg * Math.PI) / 180 }
    : (() => {
        const n = BB_START_POSES.length;
        const p = BB_START_POSES[((index % n) + n) % n];
        return { pos: { ...p.pos }, heading: p.heading };
      })();
  const m = alliance === 'blue' ? { ...base.pos, heading: base.heading } : bbMirror({ ...base.pos, heading: base.heading });
  const actual: Pose = { pos: { x: m.x, y: m.y }, heading: wrapAngle(m.heading ?? base.heading) };
  // Both on the folded intake. 3D also stands a `siderollers` build off by what its rollers
  // stand past the tip line (`bb3dStartFootprint`); 2D has nothing solid there.
  const footprint = physics === '3d' ? bb3dStartFootprint(spec) : bbStartFootprint(spec);
  if (custom) return bbFitPose(spec, actual, footprint);
  // `bbSnapStart` speaks `StartPose` (degrees), which is what every other start surface in the
  // repo speaks — the editor, `coerceStartPose`, DECODE's `evalStartPose`. The radians are this
  // spawner's own internal `Pose`, so the conversion belongs HERE and not in the rule file.
  const snapped = bbSnapStart(
    spec,
    { x: actual.pos.x, y: actual.pos.y, headingDeg: (actual.heading * 180) / Math.PI },
    alliance,
    footprint,
  );
  return bbFitPose(
    spec,
    {
      pos: { x: snapped.x, y: snapped.y },
      heading: wrapAngle((snapped.headingDeg * Math.PI) / 180),
    },
    footprint,
  );
}

/** the shared goal state, present and INERT. BIOBUZZ has no goal — Section 9 lands at
 * Kickoff — but `worldHash`, the snapshot diff and the score HUD all read `world.goals`, so
 * the field is populated with zeroes rather than omitted. */
function inertGoal(alliance: Alliance): GoalState {
  return {
    alliance,
    gateOpen: false,
    gatePos: 0,
    gateVel: 0,
    gateHoldTime: 0,
    gateLatch: 0,
    classifiedCount: 0,
    overflowCount: 0,
  };
}

function stageField(spec: RobotSpec): { bbStage?: number[] } {
  const bbStage = bbStageAtStart(spec);
  return bbStage ? { bbStage } : {};
}

function makeBiobuzzRobot(setup: RobotSetup, nth: number, physics: Physics): RobotState {
  const spec: RobotSpec = setup.spec;
  const assists = setup.assists;
  // honour the chosen start (the selector's `startIndex`); default a 2-robot alliance to its
  // two anchors, so the pair never stacks
  const pose = bbStartPose(spec, setup.alliance, setup.startIndex ?? nth, setup.startPose, physics);
  // A TURRET starts ALREADY POINTED. It slews at a finite rate (`BB_TURRET_SLEW`), so a
  // turreted robot that spawned on the chassis heading would spend the first second of auto
  // swinging round. There is no target to point AT yet, so it points at the field CENTRE —
  // the one direction that is equally wrong for every target Section 9 might add, and the one
  // a human would pick. Turretless launchers keep the chassis heading, which IS their aim.
  //
  // A DOUBLE turret has TWO individual turrets, so its NECTAR turret (`bbTurret2Heading` /
  // `bbTurret2Pitch`) is seeded the same way. Those two fields are written ONLY for that build,
  // so no other robot carries them on the wire.
  //
  // THE ELEVATION IS SEEDED TOO, at `BB_TURRET_PITCH_REST` — an angle the HIVE aim actually uses.
  // It was absent (read as 0, LEVEL), which is the hood's tallest pose and one no HIVE shot takes,
  // so every turret sat there until its first aim tick and then swung ~69° up (owner, 2026-09-24).
  // A FIXED launcher that solves its own hood starts there too. Every other turretless build carries
  // no pitch at all.
  const launcher = bbLauncherOf(spec, BB_HOOD_DEFAULT_DEG);
  const turreted = bbIsTurreted(launcher);
  // ...but dead ahead where the head, turned, would hang out of R102's 18 in cube (`bbStartsAimed`)
  const turretHeading = turreted && bbStartsAimed(spec) ? clampTurretYaw(spec, pose.heading, datan2(0 - pose.pos.y, 0 - pose.pos.x)) : pose.heading;
  const pitch = turreted || bbFixedTilts(spec) ? { bbTurretPitch: BB_TURRET_PITCH_REST } : {};
  const twin = launcher.kind === 'twinturret' ? { bbTurret2Heading: turretHeading, bbTurret2Pitch: BB_TURRET_PITCH_REST } : {};
  return {
    id: setup.id,
    alliance: setup.alliance,
    spec,
    pos: { ...pose.pos },
    heading: pose.heading,
    vel: { x: 0, y: 0 },
    angVel: 0,
    turretHeading,
    ...pitch,
    ...twin,
    // `catalystRail` is DELIBERATELY ABSENT. It is Chain Reaction's rail-carriage position
    // and BIOBUZZ has no catalyst; it used to be written as an INERT-BUT-PRESENT 0 only
    // because the shared `RobotState` required it. It is optional now, absent reads as 0
    // everywhere, and a BIOBUZZ robot no longer carries a field describing hardware it does
    // not have.
    moduleAngles: [0, 0, 0, 0],
    moduleTargets: [0, 0, 0, 0],
    // BUTTERFLY starts on its MECANUM set — a robot that begins holonomic can always drop
    // traction, and the reverse costs a driver a surprise on tick one.
    butterflyTank: false,
    driveModeHeld: false,
    // required by the SHARED type (Chain Reaction's alternating barrels); BIOBUZZ never reads
    // it — a double turret here is two turrets, not two barrels.
    twinBarrel: false,
    // the intake starts folded, and comes down on its own once the match runs (`intakeStage.ts`)
    ...stageField(spec),
    hopper: [],
    fieldCentric: assists.fieldCentric,
    aimAssist: assists.aimAssist,
    autoIntake: assists.autoIntake,
    // BIOBUZZ HAS NO AUTO-FIRE (owner, 2026-09-13): the driver fires and Aim Assist only lets a
    // shot go when it would land (`bbLaunch`). Forced false rather than ignored so the HUD and the
    // touch SHOOT button, which read this flag, do not show an assist that does nothing.
    autoFire: false,
    passive: setup.passive,
    lastFireAt: -10,
    lastIntakeAt: -10,
    fireReadyAt: 0,
    flywheelSpin: 0,
    flywheelSpinRate: 0,
    powerDraw: 0,
    autoPathActive: false,
    currentPathSegmentIndex: 0,
    pathSegmentProgress: 0,
    pathWaitTimer: 0,
    pathWaitedBefore: -1,
    pathSequenceIndex: 0,
    pathTargetPoint: null,
    pathTargetHeading: null,
    isAligningHeading: false,
    targetAlignmentHeading: null,
  };
}

/**
 * THE STAGED FIELD (§10.3.1, Fig 10-2 p83; §10.3.4 p85) — all 56 scoring elements.
 *
 * 40 POLLEN: 4 stacked in each of the four FLOWERS (16), 4 in each GARDEN (8), 4 pre-loaded
 * per ROBOT (16). 16 NECTAR: 3 in each alliance's upward-facing CELL (6), 5 per alliance in
 * the human player's hands (10). Nothing is drawn from the RNG — every position is a figure
 * or a constant, so the staged field is the same for every seed.
 *
 * ONE ARRAY, FIVE STATES. Every element lives in `world.balls` for its whole life and moves
 * between `ground`, `held`, `flight`, `element` (parked inside a FLOWER stack or a HIVE CELL)
 * and `stock` (in a human player's hands, off-field). That is the invariant the rest of the
 * game is built on: `world.balls.length` is constant at 56 from staging to the buzzer, so
 * "did an element leak" is one comparison rather than a sum over a ball array, two hoppers,
 * four flower stacks and a pair of cells.
 *
 * WHICH MEANS THERE IS NO SEPARATE STACK ARRAY. A FLOWER's contents are exactly the balls
 * whose `state.el` is `flower:<i>`, ordered by `slot`; a CELL's are the ones with
 * `hive:<alliance>`. Deriving the stack from the balls rather than mirroring it into
 * `BiobuzzState` means the two can never disagree — the failure mode where a pollen is in a
 * flower's id list and also rolling around on the tiles simply has nowhere to live.
 *
 * POINT SYMMETRY, NOT REFLECTION. Blue's half of the layout is `bbMirror` of red's — a 180°
 * rotation about the origin (§9.3) — so it is written once per alliance and mirrored, never
 * typed twice. An x-reflection would put red's GARDEN on the wrong wall.
 */

/** POLLEN are yellow and NECTAR carries its alliance colour (§9.8). */
const POLLEN_COLOR = 'yellow' as const;

/** how many POLLEN each ROBOT starts holding (§10.3.4, and G407 caps CONTROL at 4). */
const PRELOAD_PER_ROBOT = C.MAX_PRELOAD;

/** ROBOTS per alliance the staging budgets POLLEN for. The preload count has to be a
 * CONSTANT of the field rather than a function of who turned up: 40 POLLEN are on the field
 * whether or not both robots showed, and a no-show's four go to its LOADING ZONE. */
const ROBOTS_PER_ALLIANCE = 2;

/** POLLEN per FLOWER and NECTAR per CELL at staging (Fig 10-2). */
const POLLEN_PER_FLOWER = 4;
const NECTAR_PER_CELL = 3;

/** NECTAR per alliance in the human player's hands at setup (§10.3.1). */
const NECTAR_STOCK = 5;

/** one POLLEN diameter — the spacing of every staged line of POLLEN. */
const POLLEN_D = BB_POLLEN_R * 2;

/** make one element. Radius is carried PER BALL (`Artifact.r`) because BIOBUZZ has two sizes
 * on the floor and the renderer has to tell them apart; the shared solve still runs one
 * radius per call (owner item — see `docs/biobuzz/HANDOFF-field.md`). */
function element(
  id: number,
  color: Artifact['color'],
  r: number,
  pos: Vec2,
  state: Artifact['state'],
  z = 0,
): Artifact {
  return { id, color, r, state, pos: { ...pos }, vel: { x: 0, y: 0 }, z, vz: 0 };
}

/**
 * The four POLLEN stacked in FLOWER `i`, bottom (`slot` 0) to top.
 *
 * SEATED FROM THE BOTTOM, THROUGH `flowerStackZ` — the same function the scorer and the
 * renderer read the column from, so a staged stack cannot disagree with a played one about
 * where its elements are. It used to be placed DOWNWARD from the top ring one diameter at a
 * time, because `BB_FLOWER_TOP_Z` was the only column height this file had a constant for; the
 * APPROX note there asked for exactly this re-seat once the lower geometry landed, and the
 * middle-ring sorter ruling (field-plan §2.2) is that geometry.
 *
 * The four staged POLLEN pass the middle ring, so they rest on the LOWER ring (0.43) and the
 * bottom one is BELOW the scoring volume: a staged FLOWER reads 3 elements in volume and 0
 * points, which is the outcome the seat rule exists to produce.
 *
 * ⚠️ **AND IN A `'3d'` WORLD THE COLUMN IS SCATTERED OFF THE BORE AXIS — `scatter` IS `null` FOR
 * EVERY 2D WORLD AND THE 2D BYTES DO NOT MOVE.** These are the first four columns a driver sees
 * every match, and on the axis they are a mathematically perfect vertical line (the owner's
 * "placing balls in a flower is too uniform" is about the same picture the played path had).
 * `stageBiobuzz` decides, off `biobuzzPhysics(world)`; the draw is the SAME `bbFlowerScatter`
 * the 3D placement path takes, bounded by the SAME `bbFlowerDropSlack` — 0.158 in for a POLLEN,
 * against the 0.318 the peanut supports leave at the bottom element's own staged height, which
 * is the clearance whose violation ejected a placed POLLEN 8–28 in out of the flower. Nothing is
 * drawn from `world.rngState`: it is READ as the mix, so a 2D world's chain is untouched too.
 */
function flowerStack(startId: number, scatter: ((id: number, i: number) => Vec2) | null): Artifact[] {
  const out: Artifact[] = [];
  let id = startId;
  // every staged element is a POLLEN, so the kind lookup is a constant here
  const zs = flowerStackZ(
    Array.from({ length: POLLEN_PER_FLOWER }, (_, k) => k),
    () => 'pollen',
  );
  BB_FLOWERS.forEach((f, i) => {
    for (let slot = 0; slot < POLLEN_PER_FLOWER; slot++) {
      const off = scatter ? scatter(id, i) : null;
      out.push(
        element(
          id++,
          POLLEN_COLOR,
          BB_POLLEN_R,
          off ? { x: f.x + off.x, y: f.y + off.y } : { x: f.x, y: f.y },
          { kind: 'element', el: `flower:${i}`, slot },
          zs[slot],
        ),
      );
    }
  });
  return out;
}

/**
 * The four GARDEN POLLEN for one alliance: "in a line starting in the corner closest to the
 * ALLIANCE AREA and contacting the audience or rear perimeter wall" (§10.3.1).
 *
 * Red's GARDEN runs along the AUDIENCE wall from the red (−x) corner, so the line starts at
 * the corner end of the strip and steps inward by one POLLEN diameter. Both coordinates are
 * pulled one POLLEN RADIUS off the walls they touch: "contacting the wall" in the manual is a
 * body touching it, which for a circle solved at its centre means a centre one radius clear.
 * A centre placed ON the tape line would start the match one radius inside a wall collider,
 * and the solve's first job would be to eject it.
 */
function gardenLine(startId: number, a: Alliance): Artifact[] {
  const out: Artifact[] = [];
  let id = startId;
  const g = BB_GARDEN.red;
  for (let k = 0; k < 4; k++) {
    // RED is the canonical half: the strip runs along the AUDIENCE wall from the red corner,
    // so the line starts at the corner end of `BB_GARDEN.red` and steps inward by a diameter.
    // BLUE is the point mirror of it, which lands on the rear wall running back toward the
    // blue corner — the same rule, never a second set of numbers.
    const base = { x: g.x0 + BB_POLLEN_R + k * POLLEN_D, y: g.y0 + BB_POLLEN_R };
    const p = a === 'red' ? base : bbMirror(base);
    out.push(element(id++, POLLEN_COLOR, BB_POLLEN_R, { x: p.x, y: p.y }, { kind: 'ground' }));
  }
  return out;
}


/**
 * PRELOADS — four POLLEN per ROBOT, through the real capture path.
 *
 * `capturePollen` is called rather than a `held` state being written here, so a preload is
 * subject to exactly the rule a mid-match intake is: it refuses once the hopper is full. That
 * matters because the hopper cap is a Lane B DIAL, and G407 caps CONTROL at 4 — a robot built
 * with a smaller hopper cannot legally hold four, and the manual's answer (§10.3.4, G304.G)
 * is that a preload may be "in or ON" the robot. So the overflow goes on the TILES TOUCHING
 * the robot, in front of the mouth, which is both legal and what a team actually does.
 *
 * A MISSING ROBOT still costs its alliance four POLLEN: they go to the centre of its LOADING
 * ZONE against the wall, in a line (§10.3.4). The field has 40 POLLEN in a 1v1 and in a 2v2,
 * which is what keeps conservation a constant rather than a function of the lineup.
 *
 * A BOT GIVEN A SMALLER LOAD (`loads`, by robot id; absent = all four) leaves the rest in the same
 * zone, by the same rule: next to a no-show's line where there is one, then row by row toward the
 * field. Ids, order and the count of 40 do not change with it.
 *
 * `capturePollen` reads `world.balls` only through the ball handed to it, but it is the REAL
 * entry point and may grow a lookup, so each preload is pushed onto `world.balls` before it
 * is captured and the array is handed back to the caller intact.
 */
function preloads(world: World, startId: number, loads: Readonly<Record<number, number>>): Artifact[] {
  const out: Artifact[] = [];
  let id = startId;
  for (const a of ['red', 'blue'] as const) {
    const mine = world.robots.filter((r) => r.alliance === a).sort((p, q) => p.id - q.id);
    const spot = bbLoadingZoneSpot(a);
    /** the next free place in the zone's rows of four; a no-show's line is the first row */
    let left = mine.length < ROBOTS_PER_ALLIANCE ? PRELOAD_PER_ROBOT : 0;
    for (let n = 0; n < ROBOTS_PER_ALLIANCE; n++) {
      const r = mine[n];
      if (!r) {
        // no-show: its four go to the LOADING ZONE centre, spaced along the zone's long axis
        for (let k = 0; k < PRELOAD_PER_ROBOT; k++) {
          const y = spot.y + (k - (PRELOAD_PER_ROBOT - 1) / 2) * POLLEN_D;
          out.push(element(id++, POLLEN_COLOR, BB_POLLEN_R, { x: spot.x, y }, { kind: 'ground' }));
        }
        continue;
      }
      const e = bbFootprint(r.spec);
      for (let k = 0; k < PRELOAD_PER_ROBOT; k++) {
        if (k >= (loads[r.id] ?? PRELOAD_PER_ROBOT)) {
          const y = spot.y + ((left % PRELOAD_PER_ROBOT) - (PRELOAD_PER_ROBOT - 1) / 2) * POLLEN_D;
          const x = spot.x - Math.sign(spot.x) * Math.floor(left / PRELOAD_PER_ROBOT) * POLLEN_D;
          left++;
          const loose = element(id++, POLLEN_COLOR, BB_POLLEN_R, { x, y }, { kind: 'ground' });
          out.push(loose);
          world.balls.push(loose);
          continue;
        }
        // born on the tiles at the robot's own centre, then captured — the same two steps a
        // POLLEN driven over goes through, so nothing here can produce a hopper the intake
        // could not have produced itself
        const ball = element(
          id++,
          POLLEN_COLOR,
          BB_POLLEN_R,
          { x: r.pos.x, y: r.pos.y },
          { kind: 'ground' },
        );
        out.push(ball);
        world.balls.push(ball);
        if (capturePollen(world, r, ball)) continue;
        // hopper full: park it on the tiles against the front face, spread across the mouth —
        // or against the REAR face when the front one would put it over the centre line. TU06
        // (§10.3.4): a pre-load on the tiles is "fully contained on its own ALLIANCE side of the
        // FIELD" (red plays x < 0). A start hard on the line facing across has neither face clear,
        // and the element is moved onto its own side, still against the line.
        const ly = (k - (PRELOAD_PER_ROBOT - 1) / 2) * POLLEN_D;
        const own = a === 'red' ? -1 : 1;
        const at = (lx: number): Vec2 => {
          const w = rot({ x: lx, y: ly }, r.heading);
          return { x: r.pos.x + w.x, y: r.pos.y + w.y };
        };
        const ownSide = (p: Vec2): boolean => own * p.x >= BB_POLLEN_R;
        let p = at(e.front + BB_POLLEN_R);
        if (!ownSide(p)) p = at(-(e.rear + BB_POLLEN_R));
        if (!ownSide(p)) p = { x: own * BB_POLLEN_R, y: p.y };
        ball.pos = p;
      }
    }
  }
  return out;
}

/**
 * NECTAR IN THE CELLS — three of each alliance's colour in that alliance's UPWARD-FACING
 * CELL (§10.3.1): each HIVE is tilted so the CELL pointing at a FLOWER is DOWN, putting red's
 * south cell and blue's north up.
 *
 * WHICH CELL IS UP COMES FROM THE STATE, `hives[a].up`, not from `BB_HIVE_UP_STAGED`. The
 * constant is the STAGED pose and `emptyBiobuzzState` already builds the hives in it, so at
 * t = 0 the two agree — but the state is what a TIP moves, and the constant is not. Staging a
 * world whose hives had been tipped (a scene, a restored snapshot) against the constant would
 * put the three NECTAR in the cell facing the floor.
 *
 * The CELL centre is `BB_HIVE_CELL_DY` from the pivot along y, on whichever side is up, and
 * the pivots sit at x = −/+`BB_HIVE_X` (Fig 9-10, centre to centre 25.5). The three are laid
 * across the cell one NECTAR diameter apart; z is the mid-height of the opening. Neither is a
 * measured seat — an `element` ball is neither solved nor drawn as a loose ball — but the
 * count and the ORDER are read, by `hives[a].contents`.
 */
function cellNectar(startId: number, hives: BiobuzzState['hives']): Artifact[] {
  const out: Artifact[] = [];
  let id = startId;
  const z = (BB_HIVE_OPEN_Z[0] + BB_HIVE_OPEN_Z[1]) / 2;
  for (const a of ['red', 'blue'] as const) {
    const x0 = a === 'red' ? -BB_HIVE_X : BB_HIVE_X;
    const y = hives[a].up === 'south' ? -BB_HIVE_CELL_DY : BB_HIVE_CELL_DY;
    for (let slot = 0; slot < NECTAR_PER_CELL; slot++) {
      const x = x0 + (slot - (NECTAR_PER_CELL - 1) / 2) * BB_NECTAR_R * 2;
      out.push(element(id++, a, BB_NECTAR_R, { x, y }, { kind: 'element', el: `hive:${a}`, slot }, z));
    }
  }
  return out;
}

/**
 * THE HUMAN PLAYERS' NECTAR — five per alliance, `state: 'stock'`, OFF-FIELD (§10.3.1).
 *
 * `stock` is a real ball state rather than a counter on `BiobuzzState` for the same reason
 * everything else is a ball: it keeps the count in ONE array. A nectar entered by a human
 * player during the match is then a state change on an existing ball, not a spawn — so the
 * conservation check cannot be satisfied by a leak in one bucket and a creation in another.
 *
 * `pos` is the LOADING ZONE spot it will enter at. Nothing reads it while the ball is
 * `stock` (an off-field ball is not solved and not drawn), but a position that is already
 * where the element appears means entry is a state flip with no teleport.
 */
function stockNectar(startId: number): Artifact[] {
  const out: Artifact[] = [];
  let id = startId;
  for (const a of ['red', 'blue'] as const) {
    // at the NECTAR radius, not the POLLEN one: this is where `play.ts` puts the element down
    // when the human player enters it, and "no teleport" is only true if the two agree.
    const spot = bbLoadingZoneSpot(a, BB_NECTAR_R);
    for (let k = 0; k < NECTAR_STOCK; k++) {
      out.push(element(id++, a, BB_NECTAR_R, spot, { kind: 'stock', alliance: a }));
    }
  }
  return out;
}

/**
 * THE STATE BAG IS A VIEW OF `world.balls`, and this is the one place that builds it.
 *
 * `flowers[i].stack` and `hives[a].contents` hold BALL IDS and `nectarStock[a]` is a COUNT, so
 * every one of them is a second way of saying something `world.balls` already says. They exist
 * because the renderer and the scorer ask questions the array answers slowly: `drawField.ts`
 * wants a FLOWER's depth and a CELL's count every frame, and both scoring rules for a FLOWER
 * are about the ORDER of its stack (§10.5.2 — the owner is the top-most NECTAR, the bonus is
 * the bottom-most), which a set of positions cannot express.
 *
 * DERIVED, NOT WRITTEN ALONGSIDE. The alternative — each builder appending its own ids as it
 * goes — is one edit away from a stack that lists a ball the array does not have, and the
 * failure is silent: a FLOWER that draws 4 deep and conserves 3. Reading the ids back off the
 * finished array makes disagreement unrepresentable at staging, and `field.ts` asserts the
 * same equality afterwards so a RUNTIME writer cannot drift either.
 *
 * BOTTOM TO TOP, by `slot` rather than by array order. The builders happen to emit ascending
 * slots, but "bottom-most" is a scoring rule and it should not rest on the order a loop
 * happened to push in.
 *
 * Stage the whole field onto `world`. Called by `createBiobuzzWorld`, after the robots exist
 * (the preloads need them) and before anything steps.
 *
 * IDEMPOTENT, and asserted so: staging a world twice leaves exactly the state staging it once
 * does. Everything it touches — `world.balls`, the state-bag views, every robot's hopper — is
 * REBUILT rather than added to, because the second caller is real (a scene rebuilding, a smoke
 * fixture, a restored snapshot) and the failure mode of a partial reset is a robot whose
 * hopper counts elements the array no longer holds.
 *
 * ORDER IS PART OF THE CONTRACT: flowers, gardens, preloads, cell nectar, stock nectar. Ball
 * ids are handed out in that sequence, so the id of any given staged element is stable across
 * builds and a hash captured today still means something tomorrow.
 */
export function stageBiobuzz(world: World, loads: Readonly<Record<number, number>> = {}): void {
  const bb = world.biobuzz;
  let id = bb ? bb.nextBallId : 1;
  const take = (batch: Artifact[]): Artifact[] => {
    id += batch.length;
    return batch;
  };

  world.balls = [];
  // THE HOPPERS GO WITH THE ARRAY. `r.hopper` is the colour list that MIRRORS every `held`
  // ball pointing at that robot, so the assignment above — which drops the previous staging's
  // held POLLEN along with everything else — has already invalidated it. Staging is not
  // incremental (the same reason `indexInto` rebuilds each view rather than appending to it),
  // and a world staged TWICE is a real case: a scene rebuilding, a smoke fixture, a restored
  // snapshot re-laid onto the same robots.
  //
  // Leaving them standing is not a cosmetic drift, because `capturePollen` refuses a ball once
  // `r.hopper.length` reaches `bbHopperCap` — so the stale entries EAT the second pass's
  // preloads, which then park on the tiles as `ground` against the front face. Reproduced: a
  // second `stageBiobuzz` left hopper 4 / held 0 on a default robot. That disagreement is the
  // one state `takeHeld` refuses to act on (it returns `null` rather than invent an element),
  // so the hopper HUD draws four POLLEN the driver can never fire.
  for (const r of world.robots) r.hopper = [];
  const staged: Artifact[] = [];
  /**
   * ⚠️ **THE ONE 3D-ONLY LINE IN THIS FILE, AND IT IS GATED THE WAY EVERY OTHER READER GATES.**
   * `biobuzzPhysics(world)` is the single reader of `world.biobuzz.physics` (`state.ts`), and an
   * absent key reads `'2d'` — so a 2D world takes `null` here and every staged POLLEN keeps the
   * exact bytes it had before this existed. `world.rngState` is the MIX and is not advanced, so
   * a 2D world's chain does not move either; staging has always taken zero draws and still does.
   *
   * Every peer agrees because every peer builds this from the same inputs: `createBiobuzzWorld`
   * seeds `rngState` from the match seed before calling here, the server sends the result as the
   * initial snapshot, and a replay re-creates the world from the same (seed, setups, physics).
   * Re-staging a world whose chain has since advanced gives a DIFFERENT layout — that is true of
   * a re-stage generally (it is a full reset, not an increment) and it is still a pure function
   * of the world's own JSON.
   */
  const scatter =
    biobuzzPhysics(world) === '3d'
      ? (ballId: number, i: number) => bbFlowerScatter(world.rngState, ballId, i, bbFlowerDropSlack(BB_POLLEN_R))
      : null;
  staged.push(...take(flowerStack(id, scatter)));
  staged.push(...take(gardenLine(id, 'red')));
  staged.push(...take(gardenLine(id, 'blue')));
  staged.push(...take(preloads(world, id, loads)));
  staged.push(...take(cellNectar(id, bb ? bb.hives : emptyBiobuzzState().hives)));
  staged.push(...take(stockNectar(id)));

  world.balls = staged;
  // continue the id sequence past the staged set, so a runtime spawn can never alias one
  if (bb) bb.nextBallId = id;
  if (bb) bbIndexElements(world);
}

/**
 * Read `flowers[i].stack`, `hives[a].contents` and `nectarStock[a]` back off `world.balls`.
 *
 * EXPORTED because `world.balls` has a second writer: `bbWorld` in `scenes.ts` replaces the
 * whole array with a scene's own POLLEN layout after staging has run, and a state bag left
 * over from the staged set then describes elements the world no longer has — which is exactly
 * what a gallery cell captioned `0 pollen` under four FLOWERS badged `4` is showing. `bbWorld`
 * now calls this straight after its replace, and so should anything else that assigns
 * `world.balls` wholesale. `scripts/smoke-biobuzz/field.ts` asserts the invariant the call
 * buys: every id in a FLOWER stack or an up-CELL resolves to a ball in the array.
 *
 * Every field is REBUILT rather than appended to: staging is not incremental, and a world
 * staged twice (a scene rebuilding, a smoke fixture) would otherwise carry both passes' ids.
 *
 * An `el` tag naming a FLOWER or HIVE that does not exist is DROPPED rather than thrown on.
 * The tags are `string`s on `BallState`, so an out-of-range index is a type-legal value this
 * function can be handed; taking it would push an id into a stack nothing renders, and
 * throwing would take a whole world down over one mislabelled ball.
 */
export function bbIndexElements(world: World): void {
  const bb = world.biobuzz;
  if (!bb) return;
  indexInto(bb, world.balls);
}

function indexInto(bb: BiobuzzState, staged: readonly Artifact[]): void {
  for (const f of bb.flowers) f.stack = [];
  for (const a of ['red', 'blue'] as const) {
    bb.hives[a].contents = [];
    bb.nectarStock[a] = 0;
  }

  // slot is carried alongside the id so the sort below is by the STACK's own order
  const byFlower: { id: number; slot: number }[][] = [[], [], [], []];
  const byHive: Record<Alliance, { id: number; slot: number }[]> = { red: [], blue: [] };

  for (const b of staged) {
    if (b.state.kind === 'stock') {
      bb.nectarStock[b.state.alliance] += 1;
      continue;
    }
    if (b.state.kind !== 'element') continue;
    const { el, slot } = b.state;
    if (el.startsWith('flower:')) {
      const i = Number(el.slice(7));
      if (Number.isInteger(i) && i >= 0 && i < byFlower.length) byFlower[i].push({ id: b.id, slot });
    } else if (el === 'hive:red' || el === 'hive:blue') {
      byHive[el === 'hive:red' ? 'red' : 'blue'].push({ id: b.id, slot });
    }
  }

  const ids = (xs: { id: number; slot: number }[]): number[] =>
    xs.sort((p, q) => p.slot - q.slot || p.id - q.id).map((x) => x.id);
  byFlower.forEach((xs, i) => {
    bb.flowers[i].stack = ids(xs);
  });
  for (const a of ['red', 'blue'] as const) bb.hives[a].contents = ids(byHive[a]);
}

export function createBiobuzzWorld(
  mode: GameMode,
  seed: number,
  setups: RobotSetup[],
  gameSettings?: GameSettings,
  // Day 1 seam (`docs/biobuzz/plan-3d.md`). Trailing and optional so every existing 2/3/4-arg
  // call site (the smoke suite, `scenes.ts`) is untouched. Defaults `'2d'` and is written onto
  // `world.biobuzz.physics` ONLY when `'3d'` — see the field's own header for why a `'2d'`
  // world must never carry the key at all.
  physics: Physics = '2d',
): World {
  // The staged layout takes no draws (every position is a figure or a constant), but the
  // chain is still advanced once and stored on the world so the MATCH continues a seeded
  // stream — a spill, a human-player jitter or anything else added later inherits it.
  const rng = nextRandom(seed || 1);

  // SORTED BY ID before spawning. The setups arrive from a Map or a wire array whose order is
  // not guaranteed, and the spawn order decides the order of RNG draws — so an unsorted list
  // is a hash divergence between two peers with the same seed.
  const robots: RobotState[] = [];
  const allianceCount: Record<Alliance, number> = { red: 0, blue: 0 };
  const loads: Record<number, number> = {};
  for (const s of [...setups].sort((p, q) => p.id - q.id)) {
    const safe = coerceBiobuzzSetup(s);
    if (safe.preload !== undefined) loads[safe.id] = safe.preload;
    const made = makeBiobuzzRobot(safe, allianceCount[safe.alliance]++, physics);
    // a FIXED launcher's setpoint wheel starts at its setpoint; nothing for any other build
    flySeed(made);
    robots.push(made);
  }

  const biobuzz = emptyBiobuzzState();
  // set ONLY for '3d' — a '2d' world's JSON must stay byte-identical to before this param
  // existed (stored hashes, snapshots and replays all depend on that).
  if (physics === '3d') biobuzz.physics = physics;
  // THE WALLS EACH ROBOT STARTS AGAINST — what LEAVE is measured against (`bbLeftNow`). Seeded
  // here as well as on every `pre` tick (`step.ts`) so a world that never runs one — a headless
  // run that calls `startMatch` straight off this function — still has the masks.
  for (const r of robots) biobuzz.startWalls[r.id] = bbWallsAtStart(r);

  const world: World = {
    game: 'biobuzz',
    biobuzz,
    mode,
    time: 0,
    tick: 0,
    rngState: rng.state,
    motif: MOTIFS[0], // inert: BIOBUZZ has no motif, but the HUD and the hash read the field
    robots,
    balls: [],
    goals: { red: inertGoal('red'), blue: inertGoal('blue') },
    humanPlayers: {
      red: { box: [], nextPlaceAt: 0 },
      blue: { box: [], nextPlaceAt: 0 },
    },
    match: {
      phase: mode === 'match' ? 'pre' : 'freeplay',
      phaseTimeLeft: mode === 'match' ? C.AUTO_DURATION : 0,
      scores: { red: emptyScore(), blue: emptyScore() },
      provisionalPattern: { red: 0, blue: 0 },
      fouls: { red: { minor: 0, major: 0 }, blue: { minor: 0, major: 0 } },
    },
    events: [],
    rrContacts: [],
    penalties: {
      episodes: {},
      pins: {},
      pinFouls: {},
      possession: {},
      possessionBilled: {},
      possessionRebill: {},
      controlHeld: {},
      ballHold: {},
      ballAnchor: {},
      controlInstances: {},
      carded: {},
      gateCulprit: { red: null, blue: null },
      rampBallIds: { red: [], blue: [] },
    },
    gameSettings,
  };

  // STAGED LAST, and onto the finished world: the preloads run through `capturePollen`, which
  // takes a `World` — so the field cannot be laid out until there is one to lay it out on.
  stageBiobuzz(world, loads);
  return world;
}

import type { Alliance, Artifact, RobotSpec, RobotState, Vec2, World } from '../../types';
import type { TutorialSpec, TutorialStep, TutorialTarget } from '../../tutorial/types';
import { actionMode } from '../../input/bindings';
import { control, driveHint, holdControl, inReach, keyOrNull, say, turnHint, withHeld } from '../../tutorial/hints';
import type { TutorialHintCtx, Hint } from '../../tutorial/types';
import type { KeyAction, PadAction } from '../../input/bindings';
import { robotIntersectsRect } from '../../sim/physics';
import { driveParams } from '../../sim/drivetrain';
import { datan2, dcos, dsin, hyp } from '../../math';
import { SIM_DT } from '../../config';
import {
  BB3_HIVE_ARM,
  BB3_HIVE_PIVOT_Z,
  BB_FLOWERS,
  BB_GARDEN,
  BB_HALF_X,
  BB_HIVE_CELL_DY,
  BB_HIVE_TILT_DEG,
  BB_HIVE_X,
  BB_LZ,
  BB_TIP_POLLEN,
  bbMirror,
  bbSideRollerY,
} from './config';
import { bbFootprint, bbHopperCap, bbMouths, bbPlacePoint, bbPlacePointLocal, mouthAxes } from './robot';
import { biobuzzColliders } from './colliders';
import { bbSideRollerOffsets } from './importMech';
import { bbCarriesNectar, bbIntakeKindOf, bbLauncherOf, bbLiftOf } from './mechs';
import { bbIndexElements } from './spawn';
import { capturePollen } from './elements';
import { bbParkedNow } from './score';
import { bbKindOf } from './play';
import { hiveLoad, hiveWillTip } from './hive';
import { BB_TOUCH } from './mobile';
import { BB_PASS_PRESET_DEFAULT, isBbPassPreset } from './passTargets';
import { zonePad } from '../../render/tutorialMarker';

/**
 * THE BIOBUZZ TUTORIAL, hung on `GameModule.tutorial` (`src/games/biobuzz/index.ts`).
 *
 * ── ONE RUN, NOT SIX POSES ────────────────────────────────────────────────────
 * Collect, reach the garden, score until the hive tips, park: ONE staged world driven end to end.
 * That is the route of a real match, and each of those steps after the first `continues` the one
 * before, so the player is never moved. Their own `stage` is used only when a step is reached by
 * Skip or Reset. Turning is the same way a continuation of the drive.
 *
 * TWO STEPS HAVE A WORLD OF THEIR OWN, entered through the fade: the flower step (the robot is
 * handed a nectar), and the COLLECT step, which opens the run above. Driving and turning come
 * before it in a world of their own, and the reason is measured (`POLLEN_SPOTS`): a success is held on
 * screen with the robot still live, so in one shared world the push that reached the first marker
 * carried on over the pollen and the collect step was done before its card was shown.
 *
 * Every step marks its target ON THE FIELD (`target`) and says what the action scores when it
 * is done (`why`). The measured failure of the first version was that it did neither: the card
 * described places in words, and a step was cut on the tick it succeeded.
 *
 * EVERY WORLD IS TIDIED FIRST (`tidyField`, the spec's `seedWorld`): the loose pollen a one-robot
 * field leaves piled at the far end of the lesson's lane, and under its poses, is re-laid where the
 * player can see it and no step drives (`SPARE_SPOTS`).
 *
 * Read `src/tutorial/types.ts` before changing anything here. The rule that shapes every
 * `stage` below is that a step's situation goes into a world AT CONSTRUCTION, at tick 0,
 * before the robot may move — never into a running world, because solo practice is recorded
 * and a replay rebuilds from `{seed, setups, commands}` alone. Moving to the next step
 * rebuilds the world; `GameController` owns that.
 *
 * ── WHY IT RUNS AS FREE DRIVE ─────────────────────────────────────────────────
 * `GameController` puts the tutorial in `mode: 'free'`, and three separate things follow from
 * that, all of them wanted:
 *   • the robot is drivable from tick 0 — no four-second countdown and no thirty-second AUTO
 *     to sit through six times;
 *   • G410 (a NECTAR in a FLOWER before 1:00 of TELEOP remains) and G402 are inert there, so the
 *     nectar step cannot hand the player a MAJOR for doing as they were told. ⚠️ THE REST OF THE
 *     PENALTY ENGINE RUNS IN FREE DRIVE: a pile the robot herds bills G407 up to a MAJOR and a
 *     card, and G408, G409 and G421 are live. Do not stage a pile in the robot's way;
 *   • free drive is never recorded (`startMatch` returns on a phase that is not `pre`), which
 *     is the honest answer to "could a replay reproduce a staged world" — it could not, so
 *     none is kept.
 *
 * ── THE POSES ARE CANONICAL, IN THE BLUE FRAME ────────────────────────────────
 * This field is POINT-SYMMETRIC (180° about the origin), not mirrored: red's LOADING ZONE is
 * at y > 0 and its GARDEN is the audience-left corner, and blue's are the diagonal opposites
 * (`docs/biobuzz-reference.md` §2.1). So every pose below is written once, for BLUE, and red
 * gets `bbMirror` — the same discipline `BB_START_POSES` and `gardenLine` follow. Writing a
 * second set of numbers for red is how one alliance's tutorial silently ends up staged on the
 * other alliance's half.
 */

/**
 * Point the robot at a canonical (BLUE-frame) pose, mirrored onto red.
 *
 * Velocity is zeroed: this runs at tick 0 on a world nothing has stepped, and a staged robot
 * that is already moving is a robot the player did not put in motion. `startWalls` is zeroed
 * with it — LEAVE is measured against the walls a robot STARTED against, free drive never runs
 * a `pre` tick to re-read them, and a staged pose clear of the perimeter has no start wall.
 */
function place(world: World, robotId: number, x: number, y: number, heading: number): void {
  const r = world.robots.find((q) => q.id === robotId);
  if (!r) return;
  const p = r.alliance === 'blue' ? { x, y, heading } : bbMirror({ x, y, heading });
  r.pos = { x: p.x, y: p.y };
  r.heading = p.heading ?? heading;
  r.vel = { x: 0, y: 0 };
  r.angVel = 0;
  if (world.biobuzz) world.biobuzz.startWalls[r.id] = 0;
}

/** the robot this tutorial is about, or null in a world that has lost it. */
function me(world: World, robotId: number): RobotState | null {
  return world.robots.find((r) => r.id === robotId) ?? null;
}

/**
 * DROP held elements until the hopper has `want` free slots, onto the tiles in the alliance's
 * own GARDEN — a legal, tidy place for them that also keeps `world.balls` conserved.
 *
 * Deleting them would be simpler and wrong: `world.balls` is the ONE conservation authority
 * this game is checked against (`scripts/smoke-biobuzz/field.ts`), and a tutorial that made
 * four POLLEN vanish would be the only thing in the repo that does.
 */
function freeHopper(world: World, r: RobotState, want: number, dropAt?: (k: number) => Vec2): void {
  const g = BB_GARDEN[r.alliance];
  let k = 0;
  while (bbHopperCap(r.spec) - r.hopper.length < want) {
    const ball = [...world.balls]
      .reverse()
      .find((b) => b.state.kind === 'held' && b.state.robot === r.id);
    if (!ball) break;
    ball.state = { kind: 'ground' };
    // counted from the garden's own inboard end, so red's row is the point-mirror of blue's
    ball.pos = dropAt?.(k) ?? { x: r.alliance === 'blue' ? g.x0 + 4 + k * 4 : g.x1 - 4 - k * 4, y: (g.y0 + g.y1) / 2 };
    ball.z = 0;
    ball.vel = { x: 0, y: 0 };
    ball.vz = 0;
    // the hopper MIRRORS the held set: dropping a ball without dropping its colour leaves a
    // pip the driver can never fire (`stageBiobuzz`'s own note about the same disagreement).
    const at = r.hopper.lastIndexOf(ball.color);
    if (at >= 0) r.hopper.splice(at, 1);
    else r.hopper.pop();
    k++;
  }
}

/**
 * Put one of the alliance's off-field NECTAR into the robot's hopper, dropping a POLLEN to make
 * room. Returns it, or null when the alliance has none left in stock.
 *
 * THROUGH `capturePollen`, never by writing `state` here, and it is worth saying why: a `held`
 * ball carries `lx/ly/side` as well as `robot/slot`, and a hand-written state that omits them
 * puts `undefined` through `rot()` on the first tick `positionHeldBalls` runs. That is a NaN
 * position, which reaches Rapier as a collider translation and throws out of the solve — measured,
 * while writing this file. The real capture path is also the one that enforces the rules a preload
 * has to obey (the hopper cap, G408, and whether this launcher carries NECTAR at all), which is
 * exactly what `stageBiobuzz` uses it for.
 */
function giveNectar(world: World, r: RobotState): Artifact | null {
  const ball = world.balls.find((b) => b.state.kind === 'stock' && b.state.alliance === r.alliance);
  if (!ball) return null;
  freeHopper(world, r, 1);
  ball.state = { kind: 'ground' };
  ball.pos = { x: r.pos.x, y: r.pos.y };
  ball.z = 0;
  ball.vel = { x: 0, y: 0 };
  ball.vz = 0;
  if (!capturePollen(world, r, ball)) {
    // refused (no NECTAR capacity, or a full hopper): put it back off-field rather than
    // leaving a loose NECTAR under the robot that the solve will shove out through the frame.
    ball.state = { kind: 'stock', alliance: r.alliance };
    return null;
  }
  return ball;
}

/**
 * CAN THIS BUILD PLACE A NECTAR IN A FLOWER AT ALL? Two pieces of hardware, and both are
 * required:
 *  · a BOX TUBE — `placeInFlower` refuses at its first line without one; and
 *  · an intake that CARRIES NECTAR (`bbCarriesNectar`: a POLLEN-only intake refuses one), or
 *    the intake refuses the NECTAR the step would have to hand it.
 *
 * It is ONE predicate used by both FLOWER steps, negated for the second (`canRetrieve`), so no build is
 * offered both. A build that can do neither (a ground intake with no Box Tube) is offered neither.
 */
function canPlaceNectar(spec: RobotSpec): boolean {
  return !!bbLiftOf(spec) && bbCarriesNectar(spec);
}

/** does any FLOWER hold a NECTAR of this alliance? The staged FLOWERS hold POLLEN only, so a
 *  nectar in a stack can only be one the player put there — which is what makes this
 *  predicate self-contained rather than a comparison against a remembered baseline. */
function nectarPlaced(world: World, a: Alliance): boolean {
  const bb = world.biobuzz;
  if (!bb) return false;
  const kind = new Map<number, string>();
  for (const b of world.balls) kind.set(b.id, bbKindOf(b));
  return bb.flowers.some((f) => f.stack.some((id) => kind.get(id) === a));
}

/**
 * HOW MANY ELEMENTS THE FOUR FLOWERS HOLD WHEN THE FIELD IS STAGED — 4 POLLEN each (§10.3.1).
 *
 * The retrieve step's predicate is a drop BELOW this, which is the only self-contained way to
 * ask "did this robot pull one out": the count cannot rise during that step (nothing there can
 * place), so a lower number is an element in the hopper that used to be in a FLOWER.
 */
const BB_FLOWER_POLLEN = 16;

/** how many elements are in the four FLOWERS right now. */
function flowerCount(world: World): number {
  const bb = world.biobuzz;
  if (!bb) return 0;
  return bb.flowers.reduce((n, f) => n + f.stack.length, 0);
}

/**
 * THE TUTORIAL'S FLOWER — F3, on the right wall, the one nearest BLUE.
 *
 * Canonical like every pose here: `bbMirror` maps it onto F1 on the left wall, which is the one
 * nearest RED. The wall's OUTWARD direction in the blue frame is therefore +x, and that is the
 * axis both FLOWER steps back the robot off along.
 */
const FLOWER = BB_FLOWERS[2];

/**
 * Stage the robot short of the FLOWER with the named MECHANISM POINTED AT IT — a few inches
 * short, so the last of the approach is the player's.
 *
 * ⚠️ THE POSE IS DERIVED FROM THE BUILD, NOT TYPED. Both FLOWER steps act through a mechanism
 * whose position is a builder choice: a Box Tube may be bolted to any of the eight perimeter
 * cells, and a sweeper to any edge. A staged pose that assumed the front of the chassis put the
 * mechanism on the wrong side of the robot for every other mount — measured, with a dumper build
 * whose Box Tube the coercer had relocated to a flank: the tube pointed at open floor 10 in from
 * the ring and the step was impossible.
 *
 * So the caller hands in WHERE THE MECHANISM IS in the robot frame, and this turns the chassis
 * until that offset points along the wall's outward axis and backs it off by its own length plus
 * `standoff`. It works out because `bbPlacePointLocal` and `bbMouths` both reach to the
 * COLLISION footprint: a robot pressed against the FLOWER's foot has its mechanism exactly on the
 * ring, whichever edge that mechanism is on.
 */
function stageAtFlower(world: World, robotId: number, local: Vec2, standoff: number, normal: Vec2 = local): void {
  // the direction that must face the wall, in the robot's own frame; the chassis turns by the
  // negative of it so that direction becomes the blue frame's +x (the right wall's outward normal).
  //
  // ⚠️ `normal` IS THE MECHANISM'S FACING, NOT THE LINE TO IT. A side roller sits off the centreline,
  // so turning the chassis until the roller itself pointed at the flower left the mouth 33° askew,
  // and driving forward slid past the opening (measured by the TUTORIAL lane: never completed).
  // With the edge's normal the mouth is square to the wall and the robot is shifted sideways.
  const ang = datan2(normal.y, normal.x);
  const c = dcos(-ang);
  const s = dsin(-ang);
  place(world, robotId, FLOWER.x - (local.x * c - local.y * s) - standoff, FLOWER.y - (local.x * s + local.y * c), -ang);
}

/** which way a build's FIRST intake mouth faces, in the robot frame. */
function mouthNormal(spec: RobotSpec): Vec2 {
  const m = bbMouths(spec)[0];
  if (spec.imported && m) return mouthAxes(m, 0, 0).n;
  const edge = m?.edge ?? 'front';
  return edge === 'front' ? { x: 1, y: 0 } : edge === 'back' ? { x: -1, y: 0 } : { x: 0, y: edge === 'left' ? 1 : -1 };
}

/** where a build's FIRST intake mouth reaches, in the robot frame — the `local` `stageAtFlower`
 *  wants for the retrieval step. An edge's outward direction times that edge's own footprint
 *  extent, so a side-mounted sweeper is staged on the side.
 *
 * ⚠️ **SIDE ROLLERS ARE `edgeGrip`, NOT THE CENTRELINE** (owner, 2026-09-20: "situated on the
 * edges of the robot, not near the center"). For a `siderollers` build the
 * point is offset by
 * `bbSideRollerY` along the mouth's LATERAL axis so the lesson's pose actually has a wheel on the
 * opening rather than resting on a line neither wheel reaches. */
function mouthPoint(spec: RobotSpec): Vec2 {
  const f = bbFootprint(spec);
  const m = bbMouths(spec)[0];
  if (spec.imported && m) {
    // an IMPORTED robot: on ITS mouth's roller line and off its own centre (`mouthAxes`' `vc`)
    const ax = mouthAxes(m, 0, 0);
    const v = ax.vc + (bbIntakeKindOf(spec) === 'siderollers' ? bbSideRollerOffsets(spec, ax)[0] : 0);
    return { x: ax.n.x * ax.uOut + ax.p.x * v, y: ax.n.y * ax.uOut + ax.p.y * v };
  }
  const edge = m?.edge ?? 'front';
  const lateral = m && bbIntakeKindOf(spec) === 'siderollers' ? bbSideRollerY(mouthAxes(m, spec.length / 2, spec.width / 2).half) : 0;
  if (edge === 'front') return { x: f.front, y: lateral };
  if (edge === 'back') return { x: -f.rear, y: lateral };
  return { x: lateral, y: edge === 'left' ? f.half : -f.half };
}

/**
 * HOW MANY POLLEN THE COLLECT STEP ASKS FOR: a full hopper, which is the row it lays (`POLLEN_SPOTS`).
 *
 * It asked for 3, the number the tip needs, and that left the shoot step no shot to spare. Measured
 * under 3D physics (what a new player gets), default build: with exactly 3 held, one of the three
 * misses the cell from 13 of 61 points inside the "Shoot from here" ring, the ring's centre among
 * them, so a player who did everything the card said read 2 / 3 and "Out of pollen" with the
 * nearest loose one 50 in away. With 4 held the hive tips from all 61.
 */
const COLLECT_N = 4;

/** how many POLLEN the tip needs: the field stages 3 NECTAR in the up CELL, and the measured tip
 *  table (`docs/biobuzz-reference.md` §4.1) tips that cell at 3 POLLEN. */
const TIP_POLLEN = 3;

/** a canonical (BLUE-frame) point in the robot's own alliance frame. */
function own(r: RobotState, x: number, y: number): Vec2 {
  return r.alliance === 'blue' ? { x, y } : bbMirror({ x, y });
}

/**
 * EVERY STAGED POSE FACES AWAY FROM THE DRIVER: up the screen, in the 2D view and in both 3D views.
 *
 * The opening pose used to face along the driver's wall, so the first marker was to one side. Seen
 * in the real app (2026-12-26): on the default Robot-centric drive W, and the touch stick pushed
 * up, moved the robot SIDEWAYS across the screen, and the first thing the tutorial taught was that
 * forward is not forward. Facing away, "forward" is up the screen on Robot-centric and
 * Field-centric alike, so the first input does what it looks like it will.
 */
const AWAY = Math.PI;

/** where the lesson opens: against the driver's wall, beside the hive, with open floor ahead. */
const OPEN_POSE = { x: 60, y: 42 };

/**
 * `OPEN_POSE.x`, pulled in until THIS build's rear is clear of the driver's wall. The wall is 10.7 in
 * behind the typed pose and a rear intake reaches up to 12.5, so such a build was staged with its
 * intake through the wall: under 2D physics the solve pushed it out, and the first thing the
 * tutorial showed was the robot creeping forward by itself (1.7 in over the first second).
 */
function openX(r: RobotState | null): number {
  return r ? Math.min(OPEN_POSE.x, BB_HALF_X - bbFootprint(r.spec).rear - 0.25) : OPEN_POSE.x;
}

/** the first marker: straight ahead of the opening pose, on open tiles */
const FIRST_SPOT = { x: 24, y: 42 };

/**
 * WHERE TO STAND TO SHOOT: on the OUTBOARD side of the up CELL, the side it is open on.
 *
 * Read off the live `up` side rather than typed, so it is right for both alliances and stays
 * right if the hive has already tipped (a Skip into this step, or a tip mid-step).
 */
function standSpot(world: World, r: RobotState): Vec2 {
  const cell = upCell(world, r.alliance);
  return { x: cell.x + (r.alliance === 'blue' ? 6 : -6), y: cell.y + (cell.y > 0 ? 1 : -1) * shootRing(r.spec).off };
}

/** the middle of an alliance's UP cell, in plan: the one a shot goes into. Read live, so it moves to
 *  the other end when the hive goes over. The two hives stand 25.5 in apart and look alike, so the
 *  shoot step rings this one as the player's (`TutorialTarget.aim`). */
function upCell(world: World, a: Alliance): Vec2 {
  const up = world.biobuzz?.hives[a].up ?? (a === 'blue' ? 'north' : 'south');
  return { x: a === 'blue' ? BB_HIVE_X : -BB_HIVE_X, y: up === 'north' ? BB_HIVE_CELL_DY : -BB_HIVE_CELL_DY };
}

/** how high the middle of an UP cell is, in: its arm, raised by the hive's tilt. The 3D view's ring goes
 *  there (`TutorialTarget.aim.z`); on the tiles below it read as a second place to drive to */
const UP_CELL_Z = BB3_HIVE_PIVOT_Z + BB3_HIVE_ARM * dsin((BB_HIVE_TILT_DEG * Math.PI) / 180);

/**
 * HOW FAR FROM THE HIVE LINE THE SHOOT MARKER IS, AND HOW WIDE: every point of the ring has to be a
 * place this build can score from, because "Stop on the marker" is all the card says.
 *
 * A DUMPER reaches about as far as the centre of the ring a launcher gets. On the outer half of
 * that ring a dumper build turned to face the hive and fired nothing for as long as fire was held,
 * with no line on the card to say move closer (measured: the Forager preset under 2D physics and
 * every custom dumper under both). So a dumper is brought 6 in closer and its ring is tighter:
 * from the centre and eight points of the rim, every dumper build tips with a full hopper in both
 * physics. Closer than about 26 in a launcher's shots overshoot under 3D, so the two do not share
 * one ring of a size worth aiming for. The TUTORIAL lane holds every launcher kind to its own ring.
 */
function shootRing(spec: RobotSpec): { off: number; r: number } {
  const kind = bbLauncherOf(spec, 0).kind;
  if (kind === 'dumper') return { off: 32, r: 7 };
  // a FIXED launcher (the kit robot's) turns the whole chassis to aim and fell just short from the
  // outermost point of the turret's ring; inside 9 in it tips from everywhere
  return { off: 38, r: kind === 'fixed' ? 9 : 11 };
}

/**
 * WHAT THE UP CELL HOLDS AND WHAT IT STILL NEEDS, off the game's own tip table.
 *
 * POLLEN is counted, not `contents.length`: the field STAGES three NECTAR in every up CELL (§10.3.1),
 * so a bare length was already true on the staged world and the card flashed past.
 *
 * Not a constant: the staged cell holds 3 NECTAR and tips at 3 POLLEN, but a player who tipped the
 * hive before the shoot step opened is shooting into the OTHER cell, which is empty and needs 8.
 * A tally and a coach line that still said 3 told that player the hive was tipping when it was not.
 */
function cellNeeds(world: World, a: Alliance): { pollen: number; need: number; tipping: boolean } {
  const hive = world.biobuzz?.hives[a];
  if (!hive) return { pollen: 0, need: TIP_POLLEN, tipping: false };
  const kind = new Map<number, ReturnType<typeof bbKindOf>>();
  for (const b of world.balls) kind.set(b.id, bbKindOf(b));
  const load = hiveLoad(hive.contents, (id) => kind.get(id) ?? 'pollen');
  return {
    pollen: load.pollen,
    need: BB_TIP_POLLEN[Math.min(load.nectar, BB_TIP_POLLEN.length - 1)],
    tipping: hive.tipping > 0 || hiveWillTip(load),
  };
}

/** no room for another ball of any kind */
const hopperFull = (r: RobotState): boolean => r.hopper.length >= bbHopperCap(r.spec);

/** how many POLLEN this robot is carrying. */
function heldPollen(world: World, r: RobotState): number {
  let n = 0;
  for (const b of world.balls) if (b.state.kind === 'held' && b.state.robot === r.id && bbKindOf(b) === 'pollen') n++;
  return n;
}

/** is a shot still in the air? The hopper is empty for half a second before the last ones land, and in
 *  that time a player who did everything right was told "Out of pollen" and sent away. A SHOT is one with a
 *  `by`: under 3D physics a ball that is only bumped, or riding up an intake, is 'flight' too, and the
 *  marker flicked between the pollen and the ring as each one went in. */
function inFlight(world: World): boolean {
  return world.balls.some((b) => b.state.kind === 'flight' && b.state.by !== undefined);
}

/**
 * HOW MANY MORE BALLS THE ROBOT SHOULD PICK UP BEFORE IT GOES TO SHOOT; 0 when it should shoot.
 *
 * A hopper full, or what the cell still needs if that is less. It was "until it holds one", and a
 * player who had tipped the hive on the way here (the other cell is up, and needs 8) was sent to the
 * ring and back with one pollen each time: five trips, 27 to 29 s. BALLS and not pollen, because a
 * nectar aboard is a shot too and fills a slot. A robot in the ring with something left finishes its
 * volley first, and nothing is asked while a shot is in the air or the hive is going over.
 */
function shortBy(world: World, r: RobotState): number {
  const cell = cellNeeds(world, r.alliance);
  if (cell.tipping || inFlight(world)) return 0;
  const p = standSpot(world, r);
  if (r.hopper.length > 0 && hyp(r.pos.x - p.x, r.pos.y - p.y) <= shootRing(r.spec).r) return 0;
  return Math.max(0, Math.min(bbHopperCap(r.spec), cell.need - cell.pollen) - r.hopper.length);
}

/** is one of the robot's own NECTAR aboard? */
const holdsNectar = (r: RobotState): boolean => r.hopper.some((c) => c === r.alliance);

/**
 * is it neither aboard nor in a flower? Under 3D physics the hopper lets go one tick before the flower's
 * stack lists the ball, and on that tick a player placing it was told it was gone.
 */
const nectarGone = (world: World, r: RobotState): boolean =>
  !holdsNectar(r) && !world.balls.some((b) => b.state.kind === 'element' && b.state.el.startsWith('flower') && bbKindOf(b) === r.alliance);

/** how much farther a POLLEN against a wall counts as being, and one in a corner a robot cannot turn in */
const WALL_IN = 60;
const CORNER_IN = 200;
/** and, in the SHOOT step, one on the way to the opponent's end: past the wall row in the robot's own loading
 *  zone. Ramped, so a ball rolling that way does not send the marker off in one frame. Not in the collect step:
 *  the wall row is the harder pick-up, and with this a player who shoots what they collect ran past 90 s there
 *  twice as often (2D) */
const FAR_IN = 100;
const farCost = (r: RobotState, p: Vec2): number => FAR_IN * Math.max(0, Math.min(1, (-own(r, p.x, p.y).x - 15) / 15));

/**
 * WHERE THE TUTORIAL CARD ENDS, canonical (BLUE frame): a pollen farther up the field than this is UNDER it, and
 * is marked only when the floor has no other, in the collect step and the shoot step (`UNDER_IN`).
 *
 * Measured in the real app, step card up, the field's whole width in each: the card's lower edge is at x = -24.7
 * on a 568x320 phone, -32 at 667x375, -34 at 844x390 and -35 on a 1280x720 desktop in the 2D view (no flat view
 * takes an inset for the card; the desktop 3D camera does). ONE line for every screen, the smallest phone's: a
 * lesson's content does not know the screen it is on.
 *
 * `FAR_IN` did not do it. It put the far end after the loading zone's wall row and before a corner, so with that
 * row collected the marker went to the far wall, and a ball 35 in away in the far half beat the row at 100.
 * Scripted players who tip the hive early or fire all the time (528 lessons, 2D and 3D): the marker was under
 * the card for 13,600 and 22,400 ticks of the shoot step (41 and 52 lessons) and 55,300 and 98,500 of the collect
 * step (147 and 160), the robot with it. With this and `SPARE_SPOTS`: 0 and 1,400 (3 lessons, nothing else on the
 * floor), and 0 and 1,200 (4).
 *
 * TWO LIMITS (`BAR_BACK_X`): the marker leaves a pollen that rolls past the first, and takes one up only this
 * side of the second.
 */
const BAR_X = -24;
const BAR_BACK_X = -19;
/** more than any pollen in sight can cost: the field's diagonal and a corner */
const UNDER_IN = 1000;
const underCard = (r: RobotState, p: Vec2, kept: boolean): boolean => own(r, p.x, p.y).x < (kept ? BAR_X : BAR_BACK_X);

/**
 * The loose POLLEN nearest the robot, as a marker; null when the floor has none. One in the open comes
 * before one against a wall, where a robot has to turn with no room to. One in a GARDEN comes last: the
 * step before has just said each ball in the robot's own scores, and a scripted player whose hive had
 * tipped early was pinned in that corner turning at them (2D, 120 s), then in the other one, across the
 * field (red, 15 s). So does one in a corner with no garden, and one wedged between a flower's foot and the
 * wall (3D, the same).
 */
function nearestPollen(world: World, r: RobotState, home = false): TutorialTarget | null {
  const b = nearestLoose(world, r, kept.get(world), home);
  if (b) kept.set(world, b.id);
  return b ? ring(b) : null;
}
/** the pollen a marker is on, or was last on. By world, so a Reset starts clean */
const kept = new WeakMap<World, number>();

/**
 * is this a POLLEN on the floor for a player to drive at? Under 3D physics one that is bumped, or on its way
 * up the intake, is 'flight' for a few ticks: the marker left for one across the field and came back, and as
 * the last of the row went in it flashed up at the far wall. And one a shot leaves at rest on top of the hive
 * frame is 'ground' 51 in up: the marker stood on it, between the hives, with the robot under it and nothing
 * to pick up (3D, 6 of 1,056 lessons once the spare pollen was laid by the hives). So `FLOOR_Z` binds both.
 */
const FLOOR_Z = 10;
const loose = (b: Artifact): boolean =>
  bbKindOf(b) === 'pollen' && b.z < FLOOR_Z && (b.state.kind === 'ground' || (b.state.kind === 'flight' && b.state.by === undefined));

const ring = (b: Artifact): TutorialTarget => ({ kind: 'spot', x: b.pos.x, y: b.pos.y, r: 5, label: 'Pollen' });

/** how much nearer another pollen has to be before a marker leaves the one it is on, in */
const KEEP_IN = 8;

/** the ball `nearestPollen` marks. `keep` is the id of the one marked now (`KEEP_IN`), `home` puts the far end
 *  later (`FAR_IN`). What the card covers is last of all, in both steps (`BAR_X`) */
function nearestLoose(world: World, r: RobotState, keep?: number, home = false): Artifact | null {
  let best: Artifact | null = null;
  let bestD = Infinity;
  // a garden and the few inches round it: a ball rolled off its edge is in the same corner
  const nooks = [BB_GARDEN.blue, BB_GARDEN.red].map((g) => ({ x0: g.x0 - 8, x1: g.x1 + 8, y0: g.y0 - 8, y1: g.y1 + 8 }));
  for (const b of world.balls) {
    if (!loose(b)) continue;
    const ax = Math.abs(b.pos.x);
    const ay = Math.abs(b.pos.y);
    const d =
      hyp(b.pos.x - r.pos.x, b.pos.y - r.pos.y) -
      (b.id === keep ? KEEP_IN : 0) +
      (home ? farCost(r, b.pos) : 0) +
      (underCard(r, b.pos, b.id === keep) ? UNDER_IN : 0) +
      (nooks.some((n) => inRect(b.pos, n)) || Math.min(ax, ay) > BB_HALF_X - 12 || BB_FLOWERS.some((f) => hyp(f.x - b.pos.x, f.y - b.pos.y) < 12) ? CORNER_IN : Math.max(ax, ay) > BB_HALF_X - 6 ? WALL_IN : 0);
    if (d < bestD) {
      bestD = d;
      best = b;
    }
  }
  return best;
}

/** how far a lead keeps off a solid, in: a 17 in chassis' half width, its intake, and room. ONE number
 *  for "is the straight line clear" and "where do the corners stand", so at the moment a bend appears
 *  or goes its corner is ON the straight line and nothing is seen to jump. With 10 for the first and
 *  12 for the second it flickered from the shooting spot, whose line to the loading zone passes 10 in
 *  from a base bar (TUTORIAL lane, half an inch of sway). */
const ROUTE_CLEAR = 12;

/**
 * WHAT A ROBOT CANNOT DRIVE THROUGH: the hive frame's two base bars and the four flower feet, off the
 * game's own collider list (the walls are left out: nothing here is on the far side of one). The
 * hives themselves are overhead, and a robot between the bars is free to move.
 */
const ROUTE_SOLIDS = biobuzzColliders.statics.filter((s) => Math.abs(s.tx) < BB_HALF_X && Math.abs(s.ty) < BB_HALF_X);

/** how far outside a solid a point is, by its nearest pair of faces (negative inside it) */
const outside = (p: Vec2, s: (typeof ROUTE_SOLIDS)[number]): number => Math.max(Math.abs(p.x - s.tx) - s.hx, Math.abs(p.y - s.ty) - s.hy);

/**
 * Does the line a-b keep `clear` in from every solid? An end that is already nearer than that (a
 * robot against a bar, a flower that IS the target) is only asked not to get nearer still.
 */
function clearLine(a: Vec2, b: Vec2, clear: number): boolean {
  for (const s of ROUTE_SOLIDS) {
    const m = Math.min(clear, outside(a, s), outside(b, s)) - 0.01;
    if (m < 0) continue;
    let t0 = 0;
    let t1 = 1;
    for (const [p, d, lo, hi] of [
      [a.x, b.x - a.x, s.tx - s.hx - m, s.tx + s.hx + m],
      [a.y, b.y - a.y, s.ty - s.hy - m, s.ty + s.hy + m],
    ]) {
      if (Math.abs(d) < 1e-9) {
        if (p <= lo || p >= hi) t1 = -1;
        continue;
      }
      const u = (lo - p) / d;
      const v = (hi - p) / d;
      t0 = Math.max(t0, Math.min(u, v));
      t1 = Math.min(t1, Math.max(u, v));
    }
    if (t1 - t0 > 1e-6) return false;
  }
  return true;
}

/** the corners a routed line may bend at, and the shortest way between each pair of them */
const ROUTE = ((): { at: Vec2[]; dist: number[][]; next: number[][] } => {
  const at: Vec2[] = [];
  for (const s of ROUTE_SOLIDS)
    for (const sx of [-1, 1])
      for (const sy of [-1, 1]) {
        const p = { x: s.tx + sx * (s.hx + ROUTE_CLEAR), y: s.ty + sy * (s.hy + ROUTE_CLEAR) };
        if (Math.abs(p.x) < BB_HALF_X - 9 && Math.abs(p.y) < BB_HALF_X - 9) at.push(p);
      }
  const dist = at.map((p) => at.map((q) => (clearLine(p, q, ROUTE_CLEAR) ? hyp(p.x - q.x, p.y - q.y) : Infinity)));
  const next = at.map(() => at.map((_, j) => j));
  for (let k = 0; k < at.length; k++)
    for (let i = 0; i < at.length; i++)
      for (let j = 0; j < at.length; j++)
        if (dist[i][k] + dist[k][j] < dist[i][j] - 1e-9) {
          dist[i][j] = dist[i][k] + dist[k][j];
          next[i][j] = next[i][k];
        }
  return { at, dist, next };
})();

/**
 * THE SAME MARKER WITH ITS LEAD BENT ROUND WHAT IS IN THE WAY (`TutorialTarget.via`).
 *
 * The dotted line used to be straight, and after a tip it ran from the robot through a hive frame's
 * base bar to the loading zone: a player who followed it drove into the bar and sat there (the
 * lane's own driver did, 15 s, before it was taught to go round).
 *
 * The shortest way over a FIXED set of corners, so a corner does not slide about as the robot moves:
 * it is there until the robot can see past it, and then it is gone. Worked out in the BLUE frame,
 * so red's line is blue's turned round. `slack` is how near a straight line may pass and stay straight.
 */
function lead(r: RobotState, t: TutorialTarget, slack = ROUTE_CLEAR): TutorialTarget {
  const from = own(r, r.pos.x, r.pos.y);
  const to = t.kind === 'spot' ? own(r, t.x, t.y) : own(r, (t.x0 + t.x1) / 2, (t.y0 + t.y1) / 2);
  if (clearLine(from, to, slack)) return t;
  const { at, dist, next } = ROUTE;
  const out = at.map((p) => (clearLine(from, p, ROUTE_CLEAR) ? hyp(p.x - from.x, p.y - from.y) : Infinity));
  const home = at.map((p) => (clearLine(p, to, ROUTE_CLEAR) ? hyp(p.x - to.x, p.y - to.y) : Infinity));
  let best = Infinity;
  let i = -1;
  let j = -1;
  for (let a = 0; a < at.length; a++)
    for (let b = 0; b < at.length; b++) {
      const d = out[a] + dist[a][b] + home[b];
      if (d < best - 1e-9) {
        best = d;
        i = a;
        j = b;
      }
    }
  if (i < 0) return t;
  const via = [own(r, at[i].x, at[i].y)];
  while (i !== j) {
    i = next[i][j];
    via.push(own(r, at[i].x, at[i].y));
  }
  return { ...t, via };
}

const zone = (rect: { x0: number; y0: number; x1: number; y1: number }, label: string): TutorialTarget => ({
  kind: 'zone',
  x0: rect.x0,
  y0: rect.y0,
  x1: rect.x1,
  y1: rect.y1,
  label,
});

/** the intake line: a hold, or nothing to hold when Auto-intake runs it. */
function intakeHint(c: TutorialHintCtx, lead: string): Hint {
  return c.autoIntake ? [`${lead}. Your intake runs by itself.`] : say`${lead} ${withHeld(c, 'intake', 'intake')}.`;
}

/**
 * EMPTY the hopper on a staged world and lay what it held at `spots` (canonical, BLUE frame).
 *
 * Empty, so the collect step counts from zero and so the driving step has nothing to shoot: a
 * hopper left full there could tip the hive before the player had been told what a hive is.
 */
function emptyHopperOnto(w: World, id: number, spots: readonly Vec2[], spare: (k: number) => Vec2): void {
  const r = me(w, id);
  if (!r) return;
  freeHopper(w, r, bbHopperCap(r.spec), (k) => {
    const p = spots[k] ?? spare(k - spots.length);
    return own(r, p.x, p.y);
  });
}

/** the line the lesson's first two steps are laid along: straight out from the driver's wall */
const LANE_Y = 42;

/** where the collect step stages the robot: at the driver's wall, at the near end of the row */
const COLLECT_X = 58;

/** `COLLECT_X`, pulled in for a build too long for it (`openX`'s reason). By the LARGEST reach of
 *  the footprint and not the rear's: this step turns the chassis until its intake leads, so any
 *  side can be the one at the wall. */
function collectX(r: RobotState | null): number {
  if (!r) return COLLECT_X;
  const f = bbFootprint(r.spec);
  return Math.min(COLLECT_X, BB_HALF_X - Math.max(f.front, f.rear, f.half) - 0.25);
}

/**
 * THE COLLECT STEP'S POLLEN, canonical (BLUE frame): ONE STRAIGHT ROW, dead ahead of the robot,
 * which that step stages at the driver's wall facing up the screen (`collectX`).
 *
 * Every other arrangement has been tried and measured, so before moving these read why:
 *  · BESIDE the robot (a row across its path): a mecanum robot strafing into it pushes the pollen
 *    along the floor instead of collecting it (TUTORIAL lane, 2D: 2 of 3, then a 118 s chase);
 *  · SPREAD to either side of the line: a robot that strafed at the second pollen pushed it to the
 *    wall and never collected it (real app, red: 40 s stuck at 1 / 3). The intake is at the front
 *    and a new driver does not turn, so the only pollen they collect is the pollen dead ahead;
 *  · A TIGHT ROW IN THE DRIVING STEP'S WORLD (5 in apart, 12 in past the first marker): one push
 *    of the stick reached the marker and swept all of it during the success hold, so this step
 *    opened already done (real app, phone, 2026-12-27: "Done: pick up 3 pollen" was the first the
 *    player saw of it). No spacing fixes that in a shared world: the robot covers the whole lane
 *    in under a second and the hold is at least 0.9 s. So this step is staged in a world of its
 *    own, behind the fade, where whatever was held is muted until it is let go.
 *
 * 12 IN APART, the first 17 in ahead: from rest at full stick they are taken at 0.27, 0.48, 0.67
 * and 0.83 s (measured, default build, both physics), so the tally is seen to count. One per
 * hopper slot, and the step asks for all of them (`COLLECT_N`).
 *
 * NO LONGER THAN THAT, and the reason is a thumb, not the far wall. A touch stick is not pushed
 * dead straight, a robot that strafes drifts off the row by as much as the stick is off, and the
 * last pollen is where the drift is largest. Every one is needed, so one the robot slides past has
 * to be gone back for, and by then it is BESIDE the robot: the spread layout again (above).
 * Measured with the stick held a fixed angle off straight ahead (phone, both drive modes, the four
 * builds that strafe, both physics, both alliances, 64 runs an angle): at 14 in apart with the
 * first 18 in ahead a pollen was shoved along the floor in 4 runs at 5 degrees and 20 at 10; at
 * 12 and 17, in none at 5 and 8 at 10. From 15 degrees no spacing helps (10, 12 and 14 in were all
 * tried), and the step's coach line is for that player.
 *
 * AT THE DRIVER'S END OF THE FIELD, all of it on the driver's side of the centre line. A phone held
 * sideways has no room to frame the field clear of the tutorial bar, which floats over its far
 * quarter (past about x = -33 at 667 wide, and -25 at 568: `BAR_X`). The row used to run from the first marker out to x = -36, so the
 * last pollen, and the robot that had just collected it, were under the bar (real app, 844x390).
 */
const POLLEN_SPOTS: readonly Vec2[] = [
  { x: COLLECT_X - 17, y: LANE_Y },
  { x: COLLECT_X - 29, y: LANE_Y },
  { x: COLLECT_X - 41, y: LANE_Y },
  { x: COLLECT_X - 53, y: LANE_Y },
];

/** the collect step's row: the hopper's own pollen, one per slot. No build holds more than the row
 *  has spots (`BB_STORAGE_MAX`); the spare is where one would go if that ever changed, beside the
 *  lane's near end and clear of it */
function layPollenRow(w: World, id: number): void {
  emptyHopperOnto(w, id, POLLEN_SPOTS, (k) => ({ x: POLLEN_SPOTS[0].x + 6 * (k + 1), y: 66 }));
}

/**
 * WHERE THE DRIVING STEP PUTS THE POLLEN IT TAKES OUT OF THE HOPPER: on the inboard end of the
 * robot's own garden, carrying on the row the field stages there (2.8 in pitch, the staged four
 * end at x = 60.9). Out of the lane on purpose: that step is about the sticks and nothing else,
 * and pollen ahead of the first marker is pollen a robot with Auto-intake collects on the way.
 */
function stowPollen(w: World, id: number): void {
  emptyHopperOnto(w, id, [], stowSpot);
}

/** the k-th place on the inboard end of the robot's own garden row (canonical, BLUE frame) */
function stowSpot(k: number): Vec2 {
  return { x: 58.1 - 2.8 * k, y: 69.3 };
}

/** is this point inside the rectangle? */
function inRect(p: Vec2, z: { x0: number; y0: number; x1: number; y1: number }): boolean {
  return p.x >= z.x0 && p.x <= z.x1 && p.y >= z.y0 && p.y <= z.y1;
}

/**
 * TIDY THE FIELD A ONE-ROBOT WORLD IS BUILT WITH, before any step stages on it (`seedWorld`).
 * Two piles of loose pollen are in the lesson's way, and both are re-laid, never removed
 * (`world.balls` is conserved, `freeHopper`):
 *
 *  · THE OPPOSING ALLIANCE'S PRELOADS. It has two no-shows, and the field stages both robots'
 *    four pollen on the SAME four points of its loading zone, which is the far end of this
 *    lesson's lane. Eight pollen burst apart there at tick 0 of every world (up to 17 in, still
 *    moving a second later), and a robot with Auto-intake that held forward past the first
 *    marker reached them and left the DRIVING step with a loaded hopper, the one thing that
 *    step's `stowPollen` is there to prevent. They go on open floor beside the hive (`SPARE_SPOTS`),
 *    clear of the lane, of that zone and of each other.
 *  · THIS ROBOT'S PRELOADS THAT DID NOT FIT. A hopper smaller than four leaves the rest loose at
 *    its start anchor, which is under the garden step's pose: staged there, the robot opened on
 *    top of two pollen and shoved one aside. They go on the garden row with the stowed ones.
 *
 * The second is told from the field's own pollen by where it lies: everything the field stages
 * loose is in a garden or a loading zone. What this lays on `SPARE_SPOTS` is left alone too, so
 * tidying a world twice changes nothing.
 */
function tidyField(w: World, id: number): void {
  const r = me(w, id);
  if (!r) return;
  const theirs = BB_LZ[r.alliance === 'blue' ? 'red' : 'blue'];
  const staged = [BB_LZ.blue, BB_LZ.red, BB_GARDEN.blue, BB_GARDEN.red];
  let far = 0;
  let spare = bbHopperCap(r.spec);
  for (const ball of w.balls) {
    if (ball.state.kind !== 'ground' || bbKindOf(ball) !== 'pollen') continue;
    // in the BLUE frame, where the far wall is x = -BB_HALF_X
    const q = own(r, ball.pos.x, ball.pos.y);
    if (inRect(ball.pos, theirs)) {
      // a field with more than the eight keeps the rest at the far wall, out of the way
      const p = SPARE_SPOTS[far] ?? { x: FAR_ROW_X, y: 2 + 2.9 * (far - SPARE_SPOTS.length) };
      far++;
      ball.pos = own(r, p.x, p.y);
    } else if (SPARE_SPOTS.some((p) => hyp(p.x - q.x, p.y - q.y) < 0.5)) continue;
    else if (q.x > FAR_ROW_X + 3 && !staged.some((z) => inRect(ball.pos, z))) {
      const p = stowSpot(spare++);
      ball.pos = own(r, p.x, p.y);
    } else continue;
    ball.vel = { x: 0, y: 0 };
  }
}

/** the far wall's row (`tidyField`), canonical BLUE frame: a pollen's radius off the wall, as the
 *  field's own loading-zone column is */
const FAR_ROW_X = -69.3;

/**
 * WHERE THE OPPOSING ALLIANCE'S EIGHT PRELOADS GO (`tidyField`), canonical (BLUE frame): two columns of
 * four on the open floor past the south end of the hives, beside the spot a hive that has tipped is shot
 * from.
 *
 * They were a row along the FAR WALL, and that is under the tutorial card: on every sideways phone and in
 * the desktop's 2D view the card covers the field's far end from wall to wall (`BAR_X`). A player who tips
 * the hive before the shoot step needs 8 more pollen. The floor in sight had the three the hive spills and
 * the four on the loading zone's wall, so the marker took them up the field to that row, robot and all,
 * where nothing can be seen (real app, 844x390 and desktop 2D).
 *
 * Here because every other stretch of the driver's half is in a step's way: the lane and its run-on
 * (y = 42), both shooting spots (x = 18.75, y = 51 and -51), the turn marker, the loading zone and the
 * poses at the flower. Every spot is
 *  · IN SIGHT on the smallest phone, ring and all (x >= -15; the card ends at -24.7 on 568x320);
 *  · A FAIR PICK-UP: 9 in or more from a wall (`WALL_IN`) and 29 from the flower on that wall;
 *  · NOT A PILE: 8.5 in and 10 in apart, so a robot takes them one or two at a time. A full robot that
 *    herds more is fouled (G407), and the far-wall row was 2.9 in apart;
 *  · CLEAR OF THE SHOOTING SPOT: 12 in and more from the widest ring's edge, more than half a robot.
 *
 * The same scripted lessons with these and `BAR_X` (2D twice and 3D twice, 528 each): the marker under the
 * card in the shoot step for 0, 0, 1,400 and 0 ticks (13,600, 9,400, 22,400 and 13,800 before), and lessons
 * past 90 s in that step 3, 3, 3 and 4 (26, 18, 11 and 12). Fouls 0, 4, 0 and 1 (0, 0, 5 and 0): two of the
 * four are one side-intake tank that took its fourth through these at speed, so do not lay them closer.
 * Without this row and with `BAR_X` alone the next pollen in sight is in the garden's corner, and the first
 * 2D count went from 26 to 27.
 */
const SPARE_SPOTS: readonly Vec2[] = [-36, -44.5, -53, -61.5].flatMap((y) => [-5, -15].map((x) => ({ x, y })));

/** how far to either side of the lane's line a pollen still counts as lying in it */
const LANE_HALF = 5;

/** pollen farther apart than this are not one row: the pitch is 12, and one taken out leaves 24 */
const ROW_GAP = 18;
/** the worlds whose row is a row no longer (`pollenLane`). By world, so a Reset starts clean */
const strayed = new WeakSet<World>();

/**
 * THE COLLECT STEP'S MARKER: the lane, drawn round the pollen still lying in it.
 *
 * A ZONE and not a ring on the nearest one: a ring's label stands above it, which up the screen is
 * exactly where the rest of the row is, so the label and its pointer covered the next two pollen
 * (seen in both views). A zone's label stands past its far end, and stays put while the near end
 * shortens as the row is collected.
 *
 * Read off the world, in the BLUE frame, so it follows a pollen that was nudged along the lane.
 * One knocked clean out of it is no longer marked here; with the lane empty the marker falls back
 * to the nearest loose pollen anywhere.
 *
 * ONLY WHILE THE ROW IS STILL A ROW, WITH THE ROBOT AT ITS NEAR END: then driving at the lane's middle
 * takes the pollen on the way. Once one is missing out of the middle, or the robot is in among them,
 * the middle is bare floor, and a rough scripted driver circled it for good with a pollen at each end.
 * From then on the marker is ONE pollen, the nearest, until the step is over: going back to the lane, or
 * from one to another at a like distance, would make it jump. A tank that collects in passing
 * (`sideOnlyTank`) keeps the lane until it is `PAST_IN` past a pollen it missed: its intake is at its middle.
 *
 * THAT TANK'S LANE IS THE ONE IT DRIVES, NOT THE ROW: as wide as the robot, its middle on the line the
 * robot is staged on (`passY`), the row just inside one edge. Its lane was the row's, like every other
 * build's, so the dots ran from the robot into the row 17 degrees off its nose, over a card that said to
 * drive over the balls. Every scripted driver steered where the dots went and had rammed the row within
 * 0.7 s; in 3D the pollen went as far as the far wall and against the hive frame, and 24 of 96 lessons
 * were still collecting at 90 s. With this lane a driver that holds the line takes all four in 2 to 7 s
 * (1 of 96 left, 13 to 5 in 2D). The band that takes a pollen is about an inch wide (`SIDE_REACH`), so
 * the one thing that works is to drive dead straight, and the marker and the card both have to say so.
 *
 * ONE THAT WEAVES STILL MISSES, AND THIS LANE DOES NOT HELP IT. Steering at the lane's middle with the
 * scripted drivers' rough hand, 12 of 60 lessons were still collecting at 90 s in 3D (21 with the old
 * lane) and 14 of 60 in 2D (8); with a fifth of that weave, 12 (8) and 7 (5). After a miss the marker is
 * a ring on one pollen and the band is still an inch (`PASS_LINE`): that part is not solved.
 */
const PAST_IN = 10;
function pollenLane(world: World, r: RobotState): TutorialTarget | null {
  const near = POLLEN_SPOTS[0].x + 8;
  const far = POLLEN_SPOTS[POLLEN_SPOTS.length - 1].x - 8;
  const xs: number[] = [];
  for (const b of world.balls) {
    if (!loose(b)) continue;
    const q = r.alliance === 'blue' ? b.pos : bbMirror({ x: b.pos.x, y: b.pos.y });
    if (Math.abs(q.y - LANE_Y) > LANE_HALF || q.x > near || q.x < far) continue;
    xs.push(q.x);
  }
  xs.sort((p, q) => p - q);
  const lo = xs[0];
  const hi = xs[xs.length - 1];
  const passing = sideOnlyTank(r.spec);
  const broken = own(r, r.pos.x, r.pos.y).x < hi - (passing ? PAST_IN : 0) || (!passing && xs.some((x, i) => i > 0 && x - xs[i - 1] > ROW_GAP));
  if (xs.length === 0 || broken) strayed.add(world);
  if (strayed.has(world)) return nearestPollen(world, r);
  // a build that collects in passing gets the lane it DRIVES, with the row along one side of it (`passY`)
  const y = passing ? passY(r.spec) : LANE_Y;
  const half = passing ? sideReach(r.spec) + 3 : 3;
  const a = own(r, lo - 2, y - half);
  const b = own(r, hi + 2, y + half);
  // a LANE: it runs away from the driver, so its 2D label stands beside it and not above its far
  // end, which is under the card in that view (`TutorialTarget.lane`)
  return { kind: 'zone', x0: Math.min(a.x, b.x), y0: Math.min(a.y, b.y), x1: Math.max(a.x, b.x), y1: Math.max(a.y, b.y), label: 'Pollen', lane: true };
}

/**
 * THE POLLEN THE COLLECT MARKER IS SENDING THE PLAYER TO: the nearest loose one inside the marked
 * lane, or the ring itself once the lane is empty. Read off `pollenLane`, so the coach line and the
 * marker cannot disagree about which pollen is meant.
 */
function markedPollen(world: World, r: RobotState): Vec2 | null {
  const t = pollenLane(world, r);
  if (!t) return null;
  if (t.kind === 'spot') return { x: t.x, y: t.y };
  let best: Vec2 | null = null;
  let bestD = Infinity;
  for (const b of world.balls) {
    if (!loose(b)) continue;
    // as wide as the lane counts (`LANE_HALF`), not as it is drawn: one 4 in off its line was in the lane
    // and marked by nobody, and the turn line dropped out while it rolled there
    if (b.pos.x < t.x0 || b.pos.x > t.x1 || Math.abs(own(r, b.pos.x, b.pos.y).y - LANE_Y) > LANE_HALF) continue;
    const d = hyp(b.pos.x - r.pos.x, b.pos.y - r.pos.y);
    if (d < bestD) {
      bestD = d;
      best = { x: b.pos.x, y: b.pos.y };
    }
  }
  return best;
}

/** which way EVERY intake mouth of a build faces, in the robot frame (`mouthNormal` is the first). */
function mouthNormals(spec: RobotSpec): Vec2[] {
  const ms = bbMouths(spec);
  if (ms.length === 0) return [mouthNormal(spec)];
  return ms.map((m) => {
    if (spec.imported) return mouthAxes(m, 0, 0).n;
    return m.edge === 'front' ? { x: 1, y: 0 } : m.edge === 'back' ? { x: -1, y: 0 } : { x: 0, y: m.edge === 'left' ? 1 : -1 };
  });
}

/**
 * EVERY INTAKE EDGE OF THE ROBOT, field frame (`TutorialTarget.edges`): each mouth's roller line, end to
 * end. Off `mouthAxes`, so it is the edge the sim collects at, an import's off-centre one included.
 */
function intakeEdges(r: RobotState): NonNullable<TutorialTarget['edges']> {
  const c = dcos(r.heading);
  const s = dsin(r.heading);
  return bbMouths(r.spec).map((m) => {
    const { n, p, vc, uOut, half } = mouthAxes(m, r.spec.length / 2, r.spec.width / 2);
    const at = (v: number): Vec2 => {
      const x = n.x * uOut + p.x * v;
      const y = n.y * uOut + p.y * v;
      return { x: r.pos.x + x * c - y * s, y: r.pos.y + x * s + y * c };
    };
    return [at(vc - half), at(vc + half)] as const;
  });
}

/**
 * A TANK WITH ITS INTAKES ON ITS SIDES ONLY cannot lead with one: it does not strafe, and turned
 * mouth-first at the row its forward ran along the wall into the garden. It drives up the lane beside
 * the row and collects in passing, so it is staged that way and never told to face the pollen.
 */
function sideOnlyTank(spec: RobotSpec): boolean {
  return spec.drivetrain === 'tank' && mouthNormals(spec).every((n) => Math.abs(n.y) > 0.9);
}

/**
 * how much CLOSER than its intake's outer edge such a robot passes the row, in. The band is narrow:
 * swept -4 to +1 over three sizes, three intakes, both physics and both alliances at full and 0.6
 * speed, a sweeper or ramp takes all four from -1.5 to -0.5 and next to nothing at 0 or at -2.5.
 * Side rollers in 3D can leave one of the four behind at any offset; the player goes back for it.
 */
const SIDE_REACH = -1;

/** how far to its side such a robot has the row */
function sideReach(spec: RobotSpec): number {
  return Math.abs(mouthPoint(spec).y) + SIDE_REACH;
}

/** the line such a robot drives to take the row, canonical (BLUE frame): the row is on its first intake's side.
 *  The collect step stages it there, and its marker's middle is this line (`pollenLane`) */
function passY(spec: RobotSpec): number {
  return LANE_Y + mouthNormal(spec).y * sideReach(spec);
}

/**
 * HOW SQUARELY AN INTAKE FACES A POINT, as a cosine: 1 dead ahead of a mouth, 0 beside the robot,
 * -1 behind it. The best of the build's mouths, so a robot that collects at both ends is facing a
 * pollen that is behind it.
 */
function intakeFacing(r: RobotState, p: Vec2): number {
  const dx = p.x - r.pos.x;
  const dy = p.y - r.pos.y;
  const d = hyp(dx, dy);
  if (d < 1e-6) return 1;
  const c = dcos(r.heading);
  const s = dsin(r.heading);
  let best = -1;
  for (const n of mouthNormals(r.spec)) best = Math.max(best, (dx * (n.x * c - n.y * s) + dy * (n.x * s + n.y * c)) / d);
  return best;
}

/**
 * cos 60 degrees: THE COACH LINE'S LIMIT, and it is past the point where a stick pushed straight at
 * a pollen stops collecting it. Measured on the default build, both physics, Field-centric at full
 * and half stick and Robot-centric on eight keys, from 14 to 44 in away, with no turn: collected at
 * every bearing up to 40 degrees off the mouth, slow at 45, and from 50 the pollen is shoved along
 * the floor. Ten degrees past that on purpose: a pollen taken at the roller's END by a robot that
 * is strafing is well off the mouth's axis on its way in, and the line must not flash up for it.
 */
const IN_FRONT = 0.5;
/** cos 50 degrees: how far round a robot that has been told to turn has to come before the line lets go */
const IN_FRONT_OFF = 0.64;
const offIntake = (r: RobotState, p: Vec2, on = false): boolean => intakeFacing(r, p) < (on ? IN_FRONT_OFF : IN_FRONT);

/**
 * IS A SIDE-ROLLER ROBOT PRESSED AT A POLLEN ON THE WALL BETWEEN ITS TWO ROLLERS? Driven straight at one
 * under 3D physics it takes it only 5 to 7 in off its own middle, and held there for 75 s it never did,
 * with the marker on the pollen, the intake facing it and nothing on the card to say what was wrong.
 */
function betweenRollers(r: RobotState, p: Vec2): boolean {
  return (
    bbIntakeKindOf(r.spec) === 'siderollers' &&
    Math.max(Math.abs(p.x), Math.abs(p.y)) > BB_HALF_X - 6 &&
    hyp(r.vel.x, r.vel.y) < 6 &&
    hyp(p.x - r.pos.x, p.y - r.pos.y) < 18 &&
    intakeFacing(r, p) >= IN_FRONT
  );
}
/** does the robot have to TURN to take this pollen? The collect step's turn line and its lit intake
 *  edges both ask this, so they come and go together. */
const mustTurn = (r: RobotState, p: Vec2, on = false): boolean => !sideOnlyTank(r.spec) && !betweenRollers(r, p) && offIntake(r, p, on);

/** is the driving step's robot pointed away from its marker, by the end that is "forward"? */
function offFirstSpot(r: RobotState, c: TutorialHintCtx | undefined, on = false): boolean {
  const p = own(r, FIRST_SPOT.x, FIRST_SPOT.y);
  const dx = p.x - r.pos.x;
  const dy = p.y - r.pos.y;
  const ahead = dx * dcos(r.heading) + dy * dsin(r.heading);
  return (c && noseFlipped(c) ? -ahead : ahead) < hyp(dx, dy) * (on ? IN_FRONT_OFF : IN_FRONT);
}

/**
 * IS THE ROBOT TOO FAR FROM THE SHOOTING SPOT TO BE TOLD TO SHOOT? From 26 in out, and then until it is there:
 * with one limit for both, a robot at it had the line come and go within a tick or two.
 */
const farOff = new WeakSet<World>();
function farFromSpot(world: World, r: RobotState): boolean {
  const p = standSpot(world, r);
  const d = hyp(r.pos.x - p.x, r.pos.y - p.y);
  if (d > 26) farOff.add(world);
  else if (d <= shootRing(r.spec).r) farOff.delete(world);
  return farOff.has(world);
}

/**
 * IS SHOOTING THE THING TO DO RIGHT NOW? The shot path and the pulsing SHOOT button both ask this. On the
 * hive's other side the path ran to the cell that is DOWN (the aim takes the nearer one), over a card that
 * said to drive to the marker: a playtester shot four from there and missed four.
 */
function shootNow(world: World, r: RobotState): boolean {
  return r.hopper.length > 0 && shortBy(world, r) === 0 && !farFromSpot(world, r) && !cellNeeds(world, r.alliance).tipping;
}

/** the loose pollen the shoot step is sending a robot for, or null while it has enough to shoot */
function wantedPollen(w: World, r: RobotState): Vec2 | null {
  const t = shortBy(w, r) > 0 ? nearestPollen(w, r, true) : null;
  return t?.kind === 'spot' ? t : null;
}

/**
 * IS THE POLLEN THE MARKER IS ON UNDER THE CARD? The marker takes one there only when the floor has none in
 * sight (`UNDER_IN`), so the card then says where it is and how to get the step back (`FAR_LINE`), in place of
 * every line about turning to a pollen nobody can see, and the intake's edges stay unlit with it. Reached by a
 * scripted player who fires all the time, under 3D physics, in 2 to 7 lessons of 528.
 *
 * From `BAR_X`, and then until the marked one is back this side of `BAR_BACK_X`: with one limit the line came
 * and went as a pollen rolled at the card's edge. And only once either answer has stood for `UNSEEN_S`: a shot
 * that lands in sight takes the marker for a few ticks before it is picked up, and the line flashed (two of
 * those lessons). By world, so a Reset starts clean.
 *
 * AND BY STEP (`step`): the collect step's world runs on through the garden to the shoot step, and nothing asks
 * in between. A player who took that last pollen from under the card left the answer standing at yes, and the
 * shoot step opened on "The last pollen is at the far end" for its first half second, over a marker in sight.
 */
const UNSEEN_S = 0.5;
const unseen = new WeakMap<World, { step: string; on: boolean; now: boolean; since: number }>();
function outOfSight(world: World, r: RobotState, p: Vec2 | null, step: string): boolean {
  let m = unseen.get(world);
  if (!m || m.step !== step) unseen.set(world, (m = { step, on: false, now: false, since: world.tick }));
  const x = p ? own(r, p.x, p.y).x : Infinity;
  const now = x < BAR_X || (x < BAR_BACK_X && m.now);
  if (now !== m.now) {
    m.now = now;
    m.since = world.tick;
  }
  if (m.on !== m.now && (world.tick - m.since) * SIM_DT >= UNSEEN_S) m.on = m.now;
  return m.on;
}
/** "the last": the marker is on it because no other is in sight. Reset step lays the step's own pollen again */
function farLine(c: TutorialHintCtx): Hint {
  const reset = keyOrNull(c, 'restart');
  return reset ? say`The last pollen is at the far end. Drive there, or press ${reset} to reset.` : ['The last pollen is at the far end. Drive there, or use Reset step.'];
}

/** for a tank with its intakes on its sides (`sideOnlyTank`): it cannot take a pollen it drives at, nor one
 *  it has turned a side to, and with no line of its own it shoved the one it had missed about for good */
const PASS_LINE: Hint = ['Your intakes are on your sides. Drive close past the pollen, not at it.'];

/** `PASS_LINE` WITH THE FAST WAY BACK IN IT (`passLine`) */
function passLine(c: TutorialHintCtx): Hint {
  const reset = keyOrNull(c, 'restart');
  return reset ? say`Your intakes are on your sides. Drive close past the pollen, or press ${reset} to reset.` : ['Your intakes are on your sides. Drive close past the pollen, or use Reset step.'];
}
/** the shoot step's, for one that has shot everything away: Reset there hands back a full hopper (`passLine`) */
function dryPassLine(c: TutorialHintCtx): Hint {
  const reset = keyOrNull(c, 'restart');
  return reset ? say`Out of pollen. Drive close past more, or press ${reset} to reset.` : ['Out of pollen. Drive close past more, or use Reset step.'];
}
/** does a pass straight up the staged line take the whole row, so that Reset is a way back for this build? */
function passTakesRow(spec: RobotSpec): boolean {
  return !spec.imported && bbIntakeKindOf(spec) !== 'siderollers';
}
/** how long the collect step's hint is up before such a tank's line may take its place, s (`passLine`) */
const PASS_READ_S = 4.5;
const ROLLER_LINE: Hint = ['Line up a side roller with the pollen, not the middle of your robot.'];

/** CAN THIS BUILD TAKE A POLLEN OUT OF A FLOWER WITH ITS OWN INTAKE? Side rollers reach the
 *  opening as built (`bbFlowerReachOf`). A ramp reaches it only once deployed, which is a second
 *  control, and a ground intake never does, so neither is asked. Nothing is lent: the first
 *  version gave a ground-intake build side rollers for the lesson, and players left believing
 *  their own robot could do it.
 *
 *  Nor a tank whose rollers are on its sides only: the step stages the roller pointed at the flower and
 *  a tank cannot move sideways, so it never got there (three sizes, both physics: 0 of 12). */
function canRetrieve(spec: RobotSpec): boolean {
  return !canPlaceNectar(spec) && bbIntakeKindOf(spec) === 'siderollers' && !sideOnlyTank(spec);
}

/**
 * WHERE THE TURN STEP'S MARKER MAY STAND, canonical (BLUE frame), in order of preference: beside the
 * lane on the open floor between the hive and the driver's wall, or back at that wall.
 *
 * The step is done when an INTAKE faces the marker, so it has to be somewhere no intake of the build
 * faces when the step opens. The first is 115 degrees off the nose and 65 off the tail, which does
 * for front, back and both; a build that collects at both SIDES has a mouth within 25 degrees of it
 * and gets the second, square behind. Both are on the driver's half, clear of a sideways phone's
 * bar, the hive frame, the flowers and the zones.
 */
const TURN_SPOTS: readonly Vec2[] = [
  { x: 48, y: -10 },
  { x: 58, y: LANE_Y },
];

/** the turn step's marker for this build, or null when one of its intakes faces every one of them
 *  already (an imported robot that collects all round has nothing to turn) */
function turnSpot(spec: RobotSpec): Vec2 | null {
  const c = dcos(AWAY);
  const s = dsin(AWAY);
  return (
    TURN_SPOTS.find((p) => {
      const dx = p.x - FIRST_SPOT.x;
      const dy = p.y - FIRST_SPOT.y;
      const d = hyp(dx, dy);
      return mouthNormals(spec).every((n) => (dx * (n.x * c - n.y * s) + dy * (n.x * s + n.y * c)) / d < IN_FRONT);
    }) ?? null
  );
}

/** cos 23 degrees: how squarely an intake has to face the turn step's marker. Wide enough to stop in
 *  on two keys, and narrow enough that a robot that ran on up the lane from the drive step is not
 *  facing it with its back intake (25.7 degrees off, from the far wall) */
const FACING = 0.92;

/** a robot turning faster than this share of its own top rate is passing the marker, not pointing at
 *  it. A share and not a rate: half a stick is 3.5 rad/s on one build and 6.0 on another, and half a
 *  stick is a player looking for the marker carefully, who has found it. */
const TURN_PASSING = 0.7;

/**
 * is an intake pointed at the turn step's marker, and not just swinging past it?
 *
 * The step's `done`, its `baseline` and its coach line all ask THIS, and it holds by speed and not by
 * `settleS`: `coach` is not told the baseline, so in the quarter second a settle ran every slow player
 * read "You are facing it. Now drive to the marker." and then Done (and at half stick, 0.2 s on the
 * marker a turn, read it on every pass and was never done).
 */
function facesTurnSpot(r: RobotState): boolean {
  const p = turnSpot(r.spec);
  return !!p && Math.abs(r.angVel) < TURN_PASSING * driveParams(r.spec).maxTurn && intakeFacing(r, own(r, p.x, p.y)) >= FACING;
}

/**
 * WHICH WAY "FORWARD" IS, for a robot driven off its own nose. With Flip front on it is the back. A tank
 * on one stick a side never passes through the flip (`GameController.frameLogic`), but the on-screen
 * pad drives every tank as one stick to drive and one to turn, so there it does.
 */
const noseFlipped = (c: TutorialHintCtx): boolean => !!c.flipped && (c.tank !== 'sides' || (c.touch && !c.gamepad));
/** left and right follow the robot too, so it is "the way", and not only where forward is */
const forwardLine = (c: TutorialHintCtx): string => (noseFlipped(c) ? 'Forward is your robot’s back now.' : 'You drive the way your robot faces.');

/** is this robot driven from its own point of view? A tank is on either drive style: it has no sideways, so
 *  the sim drives it off its nose with Field-centric on too (`driveIntent`) */
const drivesByNose = (r: RobotState, c: TutorialHintCtx): boolean => c.fieldCentric === false || !!c.tank || r.spec.drivetrain === 'tank';

/**
 * THE LINE FOR A PLAYER WHOSE STICK AND SCREEN NO LONGER AGREE. With Flip front on it names the button that did
 * it. Not where Flip is played as a hold (letting go is the way back; the on-screen button is always a tap),
 * nor where the button is unbound or off the screen (`flipShown`).
 */
function wayLine(c: TutorialHintCtx, where: string, flipShown = true): Hint {
  const flip = control(c, 'flipFront', 'flipFront');
  const tap = (c.touch && !c.gamepad) || actionMode(c.bindings, 'flipFront') === 'toggle';
  if (noseFlipped(c) && flipShown && tap && flip.missing === undefined) return say`${forwardLine(c)} Press ${flip} to switch it back.`;
  return say`${forwardLine(c)} Turn it ${where} with ${turnHint(c)}.`;
}

/**
 * IS THE PLAYER LOST ON THE WAY TO A ZONE: the way to go is not ahead of the robot, and the robot is not
 * going that way? One that strafes or backs up to it needs no help. By the lead's FIRST leg, which is
 * what is on the floor to follow: straight at the zone may be through a hive's frame.
 *
 * NOR ONE THAT WAS A MOMENT AGO (`PAUSE_S`): a thumb lets go to look, and in 128 scripted drives by a player who
 * only strafes the line came up for half a second 40 times. By world, so a Reset starts clean.
 */
const PAUSE_S = 1;
const wentAt = new WeakMap<World, number>();
function offLead(world: World, r: RobotState, rect: { x0: number; y0: number; x1: number; y1: number }, c: TutorialHintCtx | undefined, on = false): boolean {
  if (!c || !drivesByNose(r, c)) return false;
  const p = lead(r, zone(rect, '')).via?.[0] ?? { x: (rect.x0 + rect.x1) / 2, y: (rect.y0 + rect.y1) / 2 };
  const dx = p.x - r.pos.x;
  const dy = p.y - r.pos.y;
  const d = hyp(dx, dy);
  const ahead = (dx * dcos(r.heading) + dy * dsin(r.heading)) * (noseFlipped(c) ? -1 : 1);
  if (r.vel.x * dx + r.vel.y * dy >= d * (on ? 20 : 10)) {
    wentAt.set(world, world.tick);
    return false;
  }
  return ahead < d * (on ? IN_FRONT_OFF : IN_FRONT) && (on || (world.tick - (wentAt.get(world) ?? -Infinity)) * SIM_DT >= PAUSE_S);
}

/** the player's own hive by its colour ("the blue hive"), once the card knows it */
const myHive = (c: TutorialHintCtx): string => (c.alliance ? `the ${c.alliance} hive` : 'your hive');

/**
 * THE FINISHED CARD'S SECOND LIST: what this robot can do that no step asked for, most useful first,
 * four lines at most. What a build HAS is read off the touch pad's own table (`BB_TOUCH`), so a line
 * here and a button on the pad cannot disagree about it. A control with no key is left out: this is
 * a list of things to try.
 *
 * EVERY LINE IS A CONTROL: keycap first, then what it does, no colon, in both games, short enough for one
 * line of a phone's 280 px column. (A line about nectar was here, and named none.)
 *
 * Every claim is the sim's: a tip is owed one nectar
 * entry (`bbHumanPlayerTick`), a pass goes to a set point and never tracks the partner (`bbPassPoint`):
 * past the hive, unless the player picked another. Both are for a TEAMMATE, which a beginner alone on the
 * field has to be told, and the first is where a robot that takes pollen only learns what the other balls are.
 */
function extras(c: TutorialHintCtx, spec: RobotSpec): readonly Hint[] {
  const pad = c.touch && !c.gamepad;
  const has = (action: KeyAction): boolean => {
    const b = BB_TOUCH.buttons.find((x) => x.action === action);
    const ctx = { game: 'biobuzz' as const, spec, autoIntake: !!c.autoIntake, autoFire: false, aimAssist: true, fieldCentric: !!c.fieldCentric };
    return !!b && (b.present?.(ctx) ?? true);
  };
  const line = (action: KeyAction & PadAction, does: string): Hint | null => {
    // the shared touch labels (`hints.ts`) hold only what a step names; this game's own buttons
    // print theirs in `mobile.ts`, and WHEELS is the shared pad's
    const label = BB_TOUCH.buttons.find((x) => x.action === action)?.label ?? (action === 'driveMode' ? 'WHEELS' : null);
    if (!inReach(c, action)) return null;
    const k = pad && label ? { key: label } : control(c, action, action);
    return k.missing === undefined ? say`${k} ${does}` : null;
  };
  const nectar = c.alliance ? `a ${c.alliance} ball` : 'a nectar';
  const carries = bbCarriesNectar(spec);
  const pastHive = !spec.bbPassTarget && (isBbPassPreset(spec.bbPassPreset) ? spec.bbPassPreset : BB_PASS_PRESET_DEFAULT) === 'pastGoal';
  const lines: (Hint | null | false)[] = [
    carries && line('bbNectar', `adds ${nectar}${c.alliance ? ' (nectar)' : ''} after a tip.`),
    c.fieldCentric === false && (c.tank !== 'sides' || pad) && line('flipFront', 'makes the back of your robot the front.'),
    spec.drivetrain === 'butterfly' && line('driveMode', 'swaps between your two wheel sets.'),
    has('bbPlace') && line('bbPlace', 'puts a pollen in a flower.'),
    has('bbRamp') && line('bbRamp', 'lowers your ramp to a flower.'),
    has('bbPass') && line('bbPass', pastHive ? 'throws a ball past the hive to a teammate.' : 'throws a ball to the spot you picked.'),
    has('bbBar') && line('bbBar', 'lowers a bar that keeps nectar out.'),
    has('bbReverse') && line('bbReverse', 'spits balls back out.'),
    // on touch the park step has already said what PARK does
    !pad && line('park', `slows you down ${actionMode(c.bindings, 'park') === 'toggle' ? 'until you press it again' : 'while you hold it'}.`),
    // last for a build that takes pollen only: the nectar it brings in is a teammate's to collect. It says WHEN
    // as the carrier's line does: with no tip owed the button does nothing, and "for teammates only" alone left
    // the second press unexplained. "each tip", because "after a tip" is 284 px behind a pad's D-LEFT cap
    !carries && line('bbNectar', `gives teammates a ${c.alliance ? `${c.alliance} ball` : 'nectar'} each tip.`),
  ];
  return lines.filter((l): l is Hint => !!l).slice(0, 4);
}

/** the nectar step's coach: how near the flower it speaks, centre to centre, and the cosine (41 degrees) past which
 *  the tube does not reach: driven at the flower 46 degrees off it still placed, at 59 it never did */
const TUBE_NEAR = 40;
const TUBE_FACING = 0.75;
/** is the box tube near the flower and turned away from it? */
function tubeOff(r: RobotState, on = false): boolean {
  const at = bbPlacePoint(r);
  if (!at) return false;
  const f = own(r, FLOWER.x, FLOWER.y);
  const d = hyp(f.x - r.pos.x, f.y - r.pos.y);
  const reach = hyp(at.x - r.pos.x, at.y - r.pos.y);
  const facing = (f.x - r.pos.x) * (at.x - r.pos.x) + (f.y - r.pos.y) * (at.y - r.pos.y);
  return d <= TUBE_NEAR && facing < d * reach * (on ? TUBE_FACING + 0.1 : TUBE_FACING);
}

const steps: TutorialStep[] = [
  // ── 1. DRIVE ────────────────────────────────────────────────────────────────
  // Staged against the driver's wall, facing away from it (`AWAY`). The first goal is a marker
  // straight ahead, up the screen, so the first thing learned is which control is forward.
  // A world of its own, with nothing in the lane but the marker (`stowPollen`).
  {
    id: 'drive',
    title: 'Drive to the marker',
    touchCue: 'sticks',
    // the colour is named once, here, before anything on the field is called theirs
    hint: (c) => say`${c.alliance ? `You are ${c.alliance}. ` : ''}${driveHint(c)}.`,
    why: 'Next, turn your robot.',
    stage: (w, id) => {
      place(w, id, openX(me(w, id)), OPEN_POSE.y, AWAY);
      stowPollen(w, id);
    },
    target: (w, id) => {
      const r = me(w, id);
      if (!r) return null;
      const p = own(r, FIRST_SPOT.x, FIRST_SPOT.y);
      return lead(r, { kind: 'spot', x: p.x, y: p.y, r: 9, label: 'Drive here' });
    },
    // 4 in past the drawn ring: a robot stopped half over it reads as being there (a playtester sat on
    // it twice, told nothing, and took it for broken)
    done: (w, id) => {
      const r = me(w, id);
      if (!r) return false;
      const p = own(r, FIRST_SPOT.x, FIRST_SPOT.y);
      return hyp(r.pos.x - p.x, r.pos.y - p.y) < 13;
    },
    // A ROBOT-CENTRIC PLAYER WHO HAS TURNED: forward no longer goes up the screen, which was the
    // playtests' biggest confusion. Every preset is Robot-centric (`BB_PRESET_ASSISTS`); only a
    // phone's first-run set-up opens on Field-centric. Said when the nose has left the marker, and
    // on the turn step for everyone it is true for; at the start, facing up the screen, it says nothing.
    // A TANK is told on either setting (`drivesByNose`): a phone's first-run set-up leaves Field-centric on.
    coachS: 3,
    turn: (w, id, on, c) => {
      const r = me(w, id);
      return !!r && offFirstSpot(r, c, on);
    },
    coach: (w, id, c, turn) => {
      const r = me(w, id);
      if (!r || !drivesByNose(r, c)) return null;
      return (turn ?? offFirstSpot(r, c)) ? wayLine(c, 'to the marker') : null;
    },
    nudgeS: 40,
  },

  // ── 2. TURN ─────────────────────────────────────────────────────────────────
  // Nothing taught turning, and an intake only takes what it faces: a player who never turned pushed
  // pollen along the floor for the rest of the lesson. The same world as the drive, so it costs no fade.
  //
  // FACING IS ENOUGH, and reaching is not asked for. Asked for both, a robot that strafed onto the
  // marker first is standing on the thing it has to face, and there is no longer a way to face it.
  //
  // ALREADY FACING IT when the step opens (the player turned during the drive, or a build with an
  // intake at each end ran on up the lane): `baseline` notes it, and the step then asks for the
  // marker itself, so it is never done on arrival and never impossible.
  {
    id: 'turn',
    title: 'Turn to face the marker',
    touchCue: 'turn',
    continues: true,
    applies: (spec) => turnSpot(spec) !== null,
    // GREEN is the edges' own ink (`edges`): fixed, over both views, in both themes. The word "intake" waits
    // for the reason line, because in here it was a second new thing. The title names the marker, and
    // beside the line about forward there is no room to name it twice
    hint: (c) =>
      c.fieldCentric === false || c.tank
        ? say`Point a green side there with ${turnHint(c)}. ${forwardLine(c)}`
        : say`Point a green side at the marker with ${turnHint(c)}.`,
    // "was": the edges go out as this line comes up
    why: 'The side that was green is your intake.',
    stage: (w, id) => {
      place(w, id, FIRST_SPOT.x, FIRST_SPOT.y, AWAY);
      stowPollen(w, id);
    },
    // STRAIGHT WHILE THE ROBOT IS STILL TURNING: the line is where to point, and one bent round the
    // frame points somewhere else. Bent only for a robot that faces the marker already, which is asked
    // to drive there. Asked of every robot, the line jumped 11 in at half an inch of sway from (18, 42),
    // inside the ring the drive step had just ended on.
    target: (w, id) => {
      const r = me(w, id);
      const q = r ? turnSpot(r.spec) : null;
      if (!r || !q) return null;
      const p = own(r, q.x, q.y);
      const t: TutorialTarget = { kind: 'spot', x: p.x, y: p.y, r: 8, label: 'Face here', edges: intakeEdges(r) };
      return facesTurnSpot(r) ? lead(r, t, 4) : t;
    },
    baseline: (w, id) => {
      const r = me(w, id);
      return r && facesTurnSpot(r) ? 1 : 0;
    },
    done: (w, id, base = 0) => {
      const r = me(w, id);
      const q = r ? turnSpot(r.spec) : null;
      if (!r || !q) return false;
      if (base === 0) return facesTurnSpot(r);
      const p = own(r, q.x, q.y);
      return hyp(r.pos.x - p.x, r.pos.y - p.y) < 13;
    },
    // past the moment a step reached by flow may latch: before that a player who has done it would be
    // told to drive as well
    coachS: 4,
    turn: (w, id) => {
      const r = me(w, id);
      return !!r && !facesTurnSpot(r);
    },
    // It names the control again: the player it speaks to is the one who has not turned, and a line that
    // only said what an intake is took "with the TURN stick" off the card (real app, phone and desktop)
    coach: (w, id, c, turn) => {
      const r = me(w, id);
      if (!r) return null;
      if (!(turn ?? !facesTurnSpot(r))) return ['You are facing it. Now drive to the marker.'];
      return say`Turn with ${turnHint(c)} until ${mouthNormals(r.spec).length > 1 ? 'a' : 'the'} green side faces the marker. It picks up balls.`;
    },
    // facing it already, the player is asked to drive, and a pulsing TURN stick says otherwise
    cueIdle: (w, id, turn) => {
      const r = me(w, id);
      return !!r && !(turn ?? !facesTurnSpot(r));
    },
    nudgeS: 40,
  },

  // ── 3. COLLECT ──────────────────────────────────────────────────────────────
  // A hopper full, with a tally (`COLLECT_N`): the first version asked for one, staged eight inches
  // away, and it was over in a third of a second. The title names no number, because the tally
  // beside it does and a small hopper's is not four: "Pick up 3 pollen" stood over "0 / 1".
  // ITS OWN WORLD, NOT A CONTINUATION OF THE DRIVE (`POLLEN_SPOTS` has the measurement): the robot
  // is put back at the driver's wall, behind the fade, with its INTAKE facing the row.
  // That is AWAY for every build whose first intake is on the front, the default and every preset
  // among them. A build with its intake on the back or a side was staged nose-first too, and
  // driving at the row shoved all of it into the far wall and collected nothing; it is turned so
  // the mouth leads, as `stageAtFlower` turns a build to a flower.
  {
    id: 'capture',
    title: 'Pick up pollen',
    touchCue: 'intake',
    // a tank that collects in passing cannot drive over them (`sideOnlyTank`): told to, it rams the row
    hint: (c, spec) => intakeHint(c, spec && sideOnlyTank(spec) ? 'Drive straight ahead, close past the yellow balls' : 'Drive over the yellow balls'),
    why: 'The yellow balls are pollen. You score with them.',
    stage: (w, id) => {
      const r = me(w, id);
      const n = r ? mouthNormal(r.spec) : { x: 1, y: 0 };
      if (r && sideOnlyTank(r.spec)) place(w, id, collectX(r), passY(r.spec), AWAY);
      else place(w, id, collectX(r), LANE_Y, AWAY - datan2(n.y, n.x));
      layPollenRow(w, id);
    },
    turn: (w, id, on) => {
      const r = me(w, id);
      const p = r ? markedPollen(w, r) : null;
      return !!r && !!p && mustTurn(r, p, on);
    },
    target: (w, id, turn) => {
      const r = me(w, id);
      const t = r ? pollenLane(w, r) : null;
      if (!r || !t) return null;
      const p = markedPollen(w, r);
      return lead(r, p && !outOfSight(w, r, p, 'capture') && (turn ?? mustTurn(r, p)) ? { ...t, edges: intakeEdges(r) } : t);
    },
    // HELD POLLEN, counted from an empty hopper (`layPollenRow`), so the tally is what the player
    // picked up. "Hopper full" read 2 / 3 after three pickups for anyone who had fired one first.
    progress: (w, id) => {
      const r = me(w, id);
      const need = r ? Math.min(COLLECT_N, bbHopperCap(r.spec)) : COLLECT_N;
      return { have: r ? (hopperFull(r) ? need : Math.min(need, heldPollen(w, r))) : 0, need };
    },
    // OR A FULL HOPPER, whatever is in it: a player who tips the hive early here can pick up a nectar
    // it spills, and three pollen and a nectar left the tally at 3 / 4 with no room for the fourth
    done: (w, id) => {
      const r = me(w, id);
      return !!r && (hopperFull(r) || heldPollen(w, r) >= Math.min(COLLECT_N, bbHopperCap(r.spec)));
    },
    // SPEAKS ONLY WHEN THE MARKED POLLEN IS BESIDE OR BEHIND EVERY INTAKE, which on the staged world
    // it never is. That is the player whose thumb was not straight: the robot slid past a pollen, and
    // the stick pushed back at it runs the frame into it and shoves it ahead of the robot for as long
    // as the stick is held (all the way to the driver's wall in the worst runs measured). Turning is
    // the only way out, and nothing else on the card says so.
    // Armed at 1.5 s, not the default 8: no player doing fine meets the condition, and by 8 s the
    // pollen is against a wall.
    coachS: (spec) => (sideOnlyTank(spec) ? PASS_READ_S : 1.5),
    coach: (w, id, c, turn) => {
      const r = me(w, id);
      const p = r ? markedPollen(w, r) : null;
      if (r && outOfSight(w, r, p, 'capture')) return farLine(c);
      if (r && sideOnlyTank(r.spec)) {
        if (hopperFull(r) || pollenLane(w, r)?.kind !== 'spot') return null;
        return passTakesRow(r.spec) ? passLine(c) : PASS_LINE;
      }
      if (!r || !p) return null;
      if (turn ?? mustTurn(r, p)) return say`Only the green side picks up. Turn it to the pollen with ${turnHint(c)}.`;
      return betweenRollers(r, p) ? ROLLER_LINE : null;
    },
  },

  // ── 4. THE GARDEN ───────────────────────────────────────────────────────────
  // After the pollen, not before it: the field stages four pollen IN the garden, and a robot with
  // Auto-intake that reached them first had finished the collect step before it was shown.
  {
    id: 'garden',
    title: 'Drive into your garden',
    continues: true,
    hint: () => ['Follow the marker to the corner.'],
    why: 'Each ball in your garden when the match ends scores 1.',
    stage: (w, id) => {
      place(w, id, 30, 44, AWAY);
    },
    target: (w, id) => {
      const r = me(w, id);
      return r ? lead(r, zone(BB_GARDEN[r.alliance], 'Garden')) : null;
    },
    done: (w, id) => {
      const r = me(w, id);
      if (!r) return false;
      // the strip AS IT IS DRAWN (`zonePad`): a robot stopped on the outline was told nothing
      const g = BB_GARDEN[r.alliance];
      const pad = zonePad(g);
      return robotIntersectsRect(r, { x0: g.x0 - pad, y0: g.y0 - pad, x1: g.x1 + pad, y1: g.y1 + pad });
    },
    coachS: 3,
    turn: (w, id, on, c) => {
      const r = me(w, id);
      return !!r && offLead(w, r, BB_GARDEN[r.alliance], c, on);
    },
    coach: (w, id, c, turn) => {
      const r = me(w, id);
      return r && (turn ?? offLead(w, r, BB_GARDEN[r.alliance], c)) ? wayLine(c, 'along the dots') : null;
    },
    settleS: 0.25,
  },

  // ── 5. SCORE, UNTIL IT TIPS ─────────────────────────────────────────────────
  // The CELL is left as the field stages it (3 NECTAR), so three POLLEN tip it. The player lands
  // all three: the first version put two in for them and called the third a tip. They arrive
  // with four (`COLLECT_N`), so one shot may miss.
  // "Your robot aims", not "the turret": two of the five presets have no turret, and for those
  // aim assist turns the whole chassis (99 degrees on the spot, for the StarterBot).
  {
    id: 'shoot',
    title: 'Shoot pollen into your hive',
    touchCue: 'shoot',
    continues: true,
    hint: (c) => say`Stop on the marker. ${holdControl(c, 'fire', 'fire', true)} to fill ${myHive(c)}. Your robot aims for you.`,
    // the lesson's hive tips at 3 and the player's next one asks for 8, on the side that has just come up: players
    // who were only given the number shot again from where they stood, and missed. What a ball left in it scores is on
    // the finished card
    why: 'Tipping the hive scores 20. Shoot the next 8 pollen from its other side.',
    stage: (w, id) => place(w, id, 50, 52, AWAY),
    target: (w, id, turn) => {
      const r = me(w, id);
      if (!r) return null;
      if (shortBy(w, r) > 0) {
        const more = nearestPollen(w, r, true);
        // the intake is lit for as long as the card says to turn it (`coach`)
        if (more?.kind === 'spot') return lead(r, !sideOnlyTank(r.spec) && !outOfSight(w, r, more, 'shoot') && (turn ?? offIntake(r, more)) ? { ...more, edges: intakeEdges(r) } : more);
        if (r.hopper.length === 0) return null;
      }
      const p = standSpot(w, r);
      const cell = upCell(w, r.alliance);
      return lead(r, { kind: 'spot', x: p.x, y: p.y, r: shootRing(r.spec).r, label: 'Shoot from here', aim: { ...cell, z: UP_CELL_Z, r: 9, label: 'Your hive' } });
    },
    // A TIP SINCE THIS STEP OPENED, not a tip ever: the collect step's world runs on to the park, and a player who
    // tipped the hive during the collect step found this one done before its card was shown.
    baseline: (w, id) => {
      const r = me(w, id);
      return r ? (w.biobuzz?.hives[r.alliance].tips ?? 0) : 0;
    },
    progressKeeps: true,
    progress: (w, id, base = 0) => {
      const r = me(w, id);
      if (!r) return { have: 0, need: TIP_POLLEN };
      const tipped = (w.biobuzz?.hives[r.alliance].tips ?? 0) > base;
      // once it has gone over, the cell is the other one: the tally is simply full
      if (tipped) return { have: TIP_POLLEN, need: TIP_POLLEN };
      const cell = cellNeeds(w, r.alliance);
      return { have: Math.min(cell.need, cell.pollen), need: Math.max(1, cell.need) };
    },
    turn: (w, id, on) => {
      const r = me(w, id);
      const p = r ? wantedPollen(w, r) : null;
      return !!r && !!p && offIntake(r, p, on);
    },
    coach: (w, id, c, turn) => {
      const r = me(w, id);
      if (!r) return null;
      if (cellNeeds(w, r.alliance).tipping) return ['Wait for it. The hive is tipping.'];
      const short = shortBy(w, r);
      const near = wantedPollen(w, r);
      if (outOfSight(w, r, near, 'shoot')) return farLine(c);
      if (near) {
        const dry = r.hopper.length === 0;
        if (sideOnlyTank(r.spec)) return dry ? dryPassLine(c) : passLine(c);
        if (turn ?? offIntake(r, near)) return say`${dry ? 'Out of pollen.' : `Get ${short} more.`} Turn the green side to ${dry ? 'more' : 'the next'} with ${turnHint(c)}.`;
        if (betweenRollers(r, near)) return ROLLER_LINE;
        // the side that is up after a tip starts empty, and the tally jumps from 3 to 8 with no reason given
        const { need } = cellNeeds(w, r.alliance);
        if (need > TIP_POLLEN) return [`The hive has tipped. This side needs ${need} pollen, so pick up ${short} more.`];
        return dry ? intakeHint(c, 'Out of pollen. Drive over more') : [`Pick up ${short} more pollen before you shoot.`];
      }
      if (r.hopper.length === 0 && !inFlight(w)) return intakeHint(c, 'Out of pollen. Drive over more');
      // with the last shot still in the air too: an empty robot far from the marker was told "Hold SHOOT" until it landed
      if (farFromSpot(w, r)) return [`Drive to the marker first: ${myHive(c)} is open on that side.`];
      return null;
    },
    // from the first frame: the garden is far from the marker, so the hint was up for 1.5 s and then swapped for
    // "Drive to the marker first". It comes back at the marker, where there is time to read it
    coachS: 0,
    shot: (w, id) => {
      const r = me(w, id);
      return !!r && shootNow(w, r);
    },
    cueIdle: (w, id) => {
      const r = me(w, id);
      return !!r && !shootNow(w, r);
    },
    // the longest reason of the lesson, and the hive is still swinging when it comes up: at the
    // usual pace a slow reader lost it (playtest)
    flowS: 8,
    done: (w, id, base = 0) => {
      const r = me(w, id);
      return !!r && (w.biobuzz?.hives[r.alliance].tips ?? 0) > base;
    },
    nudgeS: 75,
  },

  // ── 6. PARK ─────────────────────────────────────────────────────────────────
  // PARK is "at least partially in the LOADING ZONE", its OWN one (Table 10-2, Fig 10-7): 5 at
  // the end of AUTO and 5 again at the end of the MATCH.
  {
    id: 'park',
    title: 'Park in your loading zone',
    continues: true,
    // PARK is a printed, lit button on touch, and the step is called Park: two of three playtesters
    // pressed it, it parks nothing, and one was left crawling with no idea why. Only while that button is
    // on screen: with a pad in hand and Park unbound, naming it cost the player the whole hint. A tap on
    // it stays on, whatever Park is set to for keys (`InputManager.poll`)
    hint: (c) =>
      c.touch && !c.gamepad && inReach(c, 'park')
        ? say`Drive onto the marked zone. You do not need ${control(c, 'park', 'park')}: it only slows you down.`
        : ['Drive any part of your robot onto the marked zone.'],
    why: 'Parking here when the match ends scores 5.',
    stage: (w, id) => place(w, id, 28, -35, AWAY),
    target: (w, id) => {
      const r = me(w, id);
      return r ? lead(r, zone(BB_LZ[r.alliance], 'Loading zone')) : null;
    },
    done: (w, id) => {
      const r = me(w, id);
      return !!r && bbParkedNow(r);
    },
    // later than the garden's 3: the line takes the hint's place, and on touch the hint is 15 words, the ones
    // about PARK last
    coachS: 5,
    turn: (w, id, on, c) => {
      const r = me(w, id);
      return !!r && offLead(w, r, BB_LZ[r.alliance], c, on);
    },
    // a phone hides FLIP on this step (`data-step='park'` in the CSS), so the line cannot name it there
    coach: (w, id, c, turn) => {
      const r = me(w, id);
      return r && (turn ?? offLead(w, r, BB_LZ[r.alliance], c)) ? wayLine(c, 'along the dots', !c.touch || c.gamepad) : null;
    },
    settleS: 0.4,
  },

  // ── 7a. PLACE A NECTAR (Box Tube builds) ────────────────────────────────────
  // `placeInFlower` refuses at its first line without a Box Tube, so this step is only OFFERED
  // to a build that has one. Its own world: the robot is handed a NECTAR, which is staging.
  {
    id: 'nectar',
    title: 'Place a nectar in a flower',
    touchCue: 'nectar',
    applies: canPlaceNectar,
    // nothing before this step says what a nectar is: it is the ball of the player's own colour
    hint: (c) => say`${c.alliance ? `The ${c.alliance} ball is your nectar. ` : ''}Drive up to the flower and press ${control(c, 'bbPlaceNectar', 'bbPlaceNectar')}${inReach(c, 'bbPlaceNectar') ? '' : ' in the match menu'}.`,
    // the bonus is the LOWEST NECTAR's, wherever it lies in the stack (`flowerScoreZ`), and nothing
    // stops an early one: it goes in and bills a MAJOR (G410)
    why: 'The lowest nectar in a flower scores 5. Placing before the last minute is a foul.',
    recap: 'Lowest nectar in a flower: 5',
    stage: (w, id) => {
      const r = me(w, id);
      if (!r) return;
      stageAtFlower(w, id, bbPlacePointLocal(r.spec) ?? { x: bbFootprint(r.spec).front, y: 0 }, 14);
      giveNectar(w, r);
      bbIndexElements(w);
    },
    target: (w, id) => {
      const r = me(w, id);
      if (!r) return null;
      const p = own(r, FLOWER.x, FLOWER.y);
      return lead(r, { kind: 'spot', x: p.x, y: p.y, r: 7, label: 'Flower' });
    },
    done: (w, id) => {
      const r = me(w, id);
      return !!r && nectarPlaced(w, r.alliance);
    },
    // The two ways this step went quiet and could not be finished: the nectar shot away with the button
    // the lesson had just taught, and a robot turned so its box tube no longer reaches the flower.
    coachS: 1.5,
    turn: (w, id, on) => {
      const r = me(w, id);
      return !!r && tubeOff(r, on);
    },
    coach: (w, id, c, turn) => {
      const r = me(w, id);
      if (!r || !bbPlacePoint(r)) return null;
      if (nectarGone(w, r)) {
        const reset = keyOrNull(c, 'restart');
        return reset ? say`Your nectar is gone. Press ${reset} to get it back.` : ['Your nectar is gone. Reset step gives it back.'];
      }
      return (turn ?? tubeOff(r)) ? say`Turn your box tube to the flower with ${turnHint(c)}.` : null;
    },
    cueIdle: (w, id) => {
      const r = me(w, id);
      return !!r && nectarGone(w, r);
    },
  },

  // ── 7b. TAKE A POLLEN OUT OF A FLOWER (side-roller builds without a Box Tube) ─
  // G418.B: a ROBOT may only remove POLLEN from the BOTTOM of a FLOWER, through the retrieval
  // opening at the foot.
  {
    id: 'retrieve',
    title: 'Take a pollen from a flower',
    touchCue: 'intake',
    applies: canRetrieve,
    hint: (c) => intakeHint(c, 'Drive a side roller onto the opening low on the flower'),
    why: 'Robots take pollen from the bottom of a flower, never the top.',
    stage: (w, id) => {
      const r = me(w, id);
      if (!r) return;
      stageAtFlower(w, id, mouthPoint(r.spec), 8, mouthNormal(r.spec));
      freeHopper(w, r, 1);
    },
    target: (w, id) => {
      const r = me(w, id);
      if (!r) return null;
      const p = own(r, FLOWER.x, FLOWER.y);
      return lead(r, { kind: 'spot', x: p.x, y: p.y, r: 7, label: 'Flower' });
    },
    done: (w) => flowerCount(w) < BB_FLOWER_POLLEN,
  },
];

export const BIOBUZZ_TUTORIAL: TutorialSpec = {
  game: 'biobuzz',
  steps,
  seedWorld: tidyField,
  // G409, catching a spilling element. The shoot step stands the robot beside its own hive and has it
  // tip it, so the spill lands on the robot: seen in the real app as two WARNING lines under "Done:
  // shoot pollen into your hive". A warning costs nothing and is billed in free drive too.
  hushes: (line) => /\bG409\b/.test(line),
  // what every build was taught. The nectar line is on the nectar step (`TutorialStep.recap`), so a
  // robot that cannot place one, and was never shown a flower, is not told about it here.
  // In the lesson's own order. The garden scores ANY ball in it, whoever left it there (`bbInGarden`).
  // AT THE END where that is when it counts (`matchOver` in `score.ts`): a shot into the hive moves no
  // score, and a ball that goes over in a tip never pays the 2.
  // non-breaking before the points, so a number is never alone on a line
  recap: ['Each ball in your garden at the end:\u00a01', 'Tip the hive:\u00a020', 'Each ball left in your hive at the end:\u00a02', 'Parked at the end:\u00a05'],
  extras,
};

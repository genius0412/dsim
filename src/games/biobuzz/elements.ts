import type { Alliance, Artifact, RobotSpec, RobotState, StartPose, Vec2, World } from '../../types';
import { rot } from '../../math';
import { simPatchAtLeast } from '../../config';
import {
  BB_FLOWER_OPEN_R,
  BB_FLOWER_TOP_Z,
  BB_FLOWERS,
  BB_HIVE_CELL_DY,
  BB_HIVE_OPEN_Z,
  BB_HIVE_UP_STAGED,
  BB_HIVE_X,
  BB_POLLEN_R,
  FLOWER_MOUTH,
  bbHopperCap,
} from './config';
import { otherSide } from './hive';
import { bbIntakeAccepts, bbLauncherOf } from './mechs';
import { shotSpin } from '../../sim/sandbox';
import { bbDumpZ } from './importMech';
import { rectContains, type BbCellSide, type LocalRect, type ScoreTarget, type Vec3 } from './state';
import { bbEvalStart } from './start';

/**
 * BIOBUZZ ELEMENTS — the contract surface Lane A exports to Lane B
 * (`docs/biobuzz-contract.md` §3).
 *
 * Everything about a POLLEN that is not its physics lives behind these six functions. Lane B's
 * mechanisms never touch `world.balls` or `world.biobuzz` directly; they ask here. That is
 * what lets Lane A change how a POLLEN is stored, scored or spawned without a single edit in
 * `robot.ts`, `drawRobot.ts` or the builder.
 *
 * ── WHAT IS REAL AND WHAT IS A STUB, AND WHY ────────────────────────────────
 * REAL: `pollenIn`, `capturePollen`, `releasePollen`, `scoreTargets` and `evalStart`. Each of
 * them was writable the moment the V1 manual gave it geometry — the mount and R102's 18" cube
 * for the first three, Fig 9-12's FLOWERS and the HIVE for the fourth, G304 and the zone
 * tables for the fifth. The smoke lane drives all five.
 *
 * A STUB, deliberately: `actOnElement` says false. There is no BIOBUZZ action that is neither
 * a capture nor a release nor the HIVE's own TIP, so the hook has nothing to dispatch yet; it
 * exists so the first one that arrives is a case in a switch rather than a new path through
 * four files. A hook that returns nothing is honest, and a guessed action bound to a guessed
 * button is a thing that LOOKS finished.
 */

// ─────────────────────────────────────────────────────────────────────────────
// CAPTURE
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Every POLLEN currently inside `mouth` — a ROBOT-LOCAL rect, which is why the world-frame
 * position has to be rotated back into the robot frame here rather than by the caller.
 *
 * The POLLEN radius pads only the mouth's OUTWARD lip (see `rectContains`), so a POLLEN just
 * touching the roller counts as in while the inner and lateral bounds stay exact — a mouth
 * must never reach THROUGH the chassis and swallow something from behind the robot.
 *
 * Only GROUND pollen are candidates: one already held by a robot, or in flight, is not
 * something a roller can pick up, and letting a held POLLEN match would let two robots claim
 * the same one on the same tick.
 */
export function pollenIn(world: World, r: RobotState, mouth: LocalRect): Artifact[] {
  const found: Artifact[] = [];
  for (const b of world.balls) {
    if (b.state.kind !== 'ground') continue;
    const local = rot({ x: b.pos.x - r.pos.x, y: b.pos.y - r.pos.y }, -r.heading);
    if (rectContains(mouth, local.x, local.y, BB_POLLEN_R)) found.push(b);
  }
  return found;
}

/**
 * Take one POLLEN off the ground and into `r`'s hopper. Returns whether it happened.
 *
 * FALSE when the hopper is full or the POLLEN is not on the ground — both are ordinary
 * outcomes rather than errors, and returning a boolean (rather than throwing, or silently
 * doing nothing) is what lets the intake loop decide whether to keep looking.
 *
 * THE POLLEN STAYS IN `world.balls`, with `state.kind === 'held'`. Chain Reaction instead
 * DROPS the ball object on capture and tracks the count in `robot.hopper` alone, which makes
 * "is the count conserved" a sum over two places and a snapshot's ball array silently
 * incomplete. Keeping it in the array means `world.balls.length` is an invariant of the whole
 * match — which is exactly the thing `smoke-biobuzz` asserts over 600 ticks under both ball
 * solvers, and a far stronger check than CR can make.
 *
 * `r.hopper` still gets a colour pushed, because the shared renderer, HUD and wire all read
 * hopper LENGTH; the two are mirrored, and `releasePollen` unmirrors them in the same step.
 *
 * ── WHICH ELEMENTS AN INTAKE REFUSES ───────────────────────────────────────
 * A NECTAR (colour `red`/`blue`) is refused when this build's intake is sized for POLLEN only
 * (`bbIntakeFeedOf`, `mechs.ts`). A POLLEN + NECTAR intake takes EITHER alliance's NECTAR from
 * `SIM_PATCH` 10 (2026-10-24): a roller cannot see colour, so holding the opponent's is a G408
 * matter for `penalties.ts` and a sorting matter for `nectarReject.ts`, not something the intake can
 * decline. Before 10 the opponent's was refused here for every build, and a replay recorded then
 * still is. All of it is the one pure predicate `bbIntakeAccepts`. A refused element is simply not
 * taken: it stays on the floor for the solve to push, exactly like one meeting a full hopper.
 *
 * `lowFlight` takes one tagged `flight` too: in 3D, an element hopping in the mouth
 * (`sim3d/elements3d.ts`, `SIM_PATCH` 16).
 */
export function capturePollen(world: World, r: RobotState, ball: Artifact, lowFlight = false): boolean {
  if (ball.state.kind !== 'ground' && !(lowFlight && ball.state.kind === 'flight')) return false;
  if (!bbIntakeAccepts(r.spec, r.alliance, ball.color, simPatchAtLeast(world, 10))) return false;
  if (r.hopper.length >= bbHopperCap(r.spec)) return false;
  ball.state = { kind: 'held', robot: r.id, slot: r.hopper.length, lx: 0, ly: 0, side: 0 };
  ball.vel = { x: 0, y: 0 };
  ball.z = 0;
  ball.vz = 0;
  // POLLEN are YELLOW (§9.8). `r.hopper` is the colour array the shared hopper HUD renders,
  // so it has to carry the element's real colour rather than a placeholder — a hopper full of
  // DECODE green under a BIOBUZZ robot is the kind of wrong that only shows up in a screenshot.
  r.hopper.push(ball.color);
  r.lastIntakeAt = world.time;
  return true;
}

// ─────────────────────────────────────────────────────────────────────────────
// RELEASE
// ─────────────────────────────────────────────────────────────────────────────

/**
 * TAKE ONE HELD ELEMENT OF `color` OUT OF `r` — the ONE place the hopper and the held set are
 * unmirrored, used by the launch (`releasePollen`) and the Box Tube's placement (`play.ts`).
 *
 * Removes the LAST occurrence of `color` from `r.hopper` and returns the held ball of THIS robot
 * with THAT colour at the highest `world.balls` index. It changes NOTHING and returns `null` when
 * either half is missing: hopper and held set out of sync means something wrote one without the
 * other, and inventing an element would break the conservation invariant this game's smoke
 * proves. The returned ball is still `held` — the caller decides where it goes.
 */
export function takeHeld(world: World, r: RobotState, color: Artifact['color']): Artifact | null {
  const j = r.hopper.lastIndexOf(color);
  if (j < 0) return null;
  for (let i = world.balls.length - 1; i >= 0; i--) {
    const b = world.balls[i];
    if (b.state.kind === 'held' && b.state.robot === r.id && b.color === color) {
      r.hopper.splice(j, 1);
      return b;
    }
  }
  return null;
}

/**
 * Throw one held POLLEN back out, with velocity `v`.
 *
 * THE CALLER SOLVES THE ARC, NOT THIS FUNCTION. `scoreTargets()` returns the up-CELL, and the
 * launcher (`robot.ts`, `bbSolveShot` / the hood) works the velocity out against it before
 * calling here; this only puts a held element on that trajectory. `target` is accepted for
 * the contract's signature and deliberately unused, and it is optional so a caller with
 * nothing to aim at (a turret or dumper firing into open floor) still works.
 *
 * `origin` is an extension past the contract signature (which is `(world, r, v, target?)`) and
 * is optional for that reason: a turret fires from its ring and a turretless launcher from a
 * point along its edge, and without it every archetype's POLLEN would be born at the chassis
 * centre — inside the robot, which the separation pass then has to shove out through the
 * frame. Callers that do not care omit it and get the chassis centre.
 *
 * LIFO — the last element in is the first out. A hopper is a stack, not a queue: the feed path
 * is at the top.
 *
 * ⚠️ THE HELD ELEMENT RELEASED IS THE ONE WHOSE COLOUR LEAVES THE HOPPER (`takeHeld`). This
 * used to release the held ball with the highest `world.balls` index while popping the hopper's
 * last colour, which is the same ball only while every element is a POLLEN. Once NECTAR and
 * POLLEN mix, the two drifted: a NECTAR could leave the robot while the hopper said a POLLEN
 * had.
 *
 * `color` (trailing, optional) names which colour to release; absent, it is the hopper's top.
 *
 * `z` (trailing, optional) is the RELEASE HEIGHT, and it is the same extension-past-the-contract
 * that `origin` is, for the same reason: a TURRET's muzzle is the hood lip, which swings about
 * the flywheel axle, so its release drops as the barrel elevates (`bbMuzzleLocal`, `robot.ts` —
 * the one function the sim and the 3D scene both read). A caller that omits it releases at
 * `bbDumpZ`, which is what a DUMPER does: a tipping tray has no hood and its lip does not
 * move. ⚠️ Whatever a caller passes here MUST be what it solved its arc against, or every shot
 * arrives off by the difference — that bug shipped once already, at 2 in.
 */
export function releasePollen(
  world: World,
  r: RobotState,
  v: Vec3,
  target?: ScoreTarget,
  origin?: Vec2,
  color?: Artifact['color'],
  z?: number,
): void {
  void target; // the caller has already solved the arc
  if (r.hopper.length === 0) return;
  const held = takeHeld(world, r, color ?? r.hopper[r.hopper.length - 1]);
  if (!held) return;
  // launched while still holding six (G407, `penalties.ts`)
  const over = world.biobuzz?.g407hold?.[r.id];
  if (over?.six !== undefined) over.shot = true;
  const o = origin ?? { x: r.pos.x, y: r.pos.y };
  // `by` is what makes the opponent's CELL refuse this element (`play.ts`, owner ruling
  // 2026-09-12). It is stamped HERE, at the one place a POLLEN becomes a flight, so no launcher
  // archetype can forget it.
  held.state = { kind: 'flight', target: r.alliance, by: r.alliance };
  // a sandbox launcher's SPIN rides the flight (`spinStep`); a dumper throws none
  const spin = shotSpin(r.spec);
  if (spin && bbLauncherOf(r.spec, 0).kind !== 'dumper') held.state.spin = spin;
  held.pos = { x: o.x, y: o.y };
  held.vel = { x: v.x, y: v.y };
  // a dumper's tray lip (`bbDumpZ`: a standard robot's, or an IMPORT's placed one)
  held.z = z ?? bbDumpZ(r.spec);
  held.vz = v.z;
}

// ─────────────────────────────────────────────────────────────────────────────
// SCORE TARGETS, START LEGALITY AND THE ACTION HOOK
// ─────────────────────────────────────────────────────────────────────────────

/** the mid-height of the up-CELL opening (in) — Fig 9-10 gives the opening as a band from
 * 53.5 to 65.6, and an arc solves for one number. */
const CELL_AIM_Z = (BB_HIVE_OPEN_Z[0] + BB_HIVE_OPEN_Z[1]) / 2;

/**
 * ACCEPTING RADIUS of a CELL opening (in).
 *
 * APPROX: the opening is a 20 x 10.43 rect (`BB_CELL_OPEN`: `w` 20 by `d` = `BB_HIVE_CELL_LEN`,
 * Fig 9-11), and `ScoreTarget` carries one radius. 8 is the inscribed-ish compromise — under the
 * 10 half-width so a shot at the radius limit is still over the opening, over the 5.2 half-depth
 * so the target is not artificially harder than the real mouth. Replace with the rect when
 * `ScoreTarget` grows one.
 */
const CELL_ACCEPT_R = 8;

/**
 * The CELL of `a`'s HIVE that a launcher should be POINTED AT.
 *
 * Settled, that is the one facing up — `world.biobuzz.hives[a].up`.
 *
 * ⚠️ THROUGH A SWING IT IS THE INCOMING CELL, FROM THE FIRST TICK OF THE TIP (owner feedback,
 * 2026-09-12). `up` goes on naming the tray that is going DOWN until the swing settles, so a
 * target list built off `up` held every turret on the emptying cell for four seconds and then
 * snapped across the pivot at the settle — which is the opposite of tracking. A TIP is a
 * four-second announcement that the target is moving, and the aim should start moving with it
 * immediately; by the time the bar is level the turret is already on the cell that will be
 * taking elements.
 *
 * AIM IS NOT CAPTURE, and the two answers are deliberately different for the first half of the
 * swing: `hiveTakingSide` (`hive.ts`) still says `up` until the release, because a shot already
 * in the air belongs to the tray that is still holding its load. So a volley in flight lands in
 * the old cell while the new one is already the list's target.
 *
 * ⚠️ AIM ASSIST DOES NOT READ THIS (owner, 2026-09-13). A robot cannot sense which cell is up or
 * swinging, so `play.ts` `bbAimTarget` aims at the NEARER cell of the own HIVE and pretends it is
 * up. This list is the field's own answer, for the capture pass and the gallery.
 *
 * `world.biobuzz` is optional on `World` (it is absent in a DECODE or Chain Reaction world),
 * and the STAGED pose is the fallback for that one case rather than a `!`: a missing bag means
 * the caller is not in a BIOBUZZ match at all, and the field's own t = 0 tilt (§10.3.1
 * Fig 10-2) is the only honest answer to "which cell is up" when there is no match to ask.
 */
function aimCell(world: World, a: Alliance): BbCellSide {
  const hive = world.biobuzz?.hives[a];
  if (!hive) return BB_HIVE_UP_STAGED[a];
  return hive.tipping > 0 ? otherSide(hive.up) : hive.up;
}

/**
 * `owner`'s CELL on `side` as a target — where its opening is and which way it opens IF IT WERE
 * THE UP CELL, whichever way the HIVE is actually tilted. ONE geometry for both readers:
 * `scoreTargets` passes the cell that really is up, and Aim Assist (`play.ts` `bbAimTarget`)
 * passes the NEARER cell and pretends it is up (owner, 2026-09-13).
 *
 * The mouth is the cell's own offset direction: an up cell opens AWAY from its pivot, back down
 * the +y or −y it was raised along, so position and direction cannot disagree.
 */
export function hiveCellTarget(owner: Alliance, side: BbCellSide): ScoreTarget {
  const s = side === 'south' ? -1 : 1;
  return {
    id: `hive:${owner}`,
    alliance: owner,
    pos: { x: owner === 'red' ? -BB_HIVE_X : BB_HIVE_X, y: s * BB_HIVE_CELL_DY },
    z: CELL_AIM_Z,
    r: CELL_ACCEPT_R,
    mouth: { x: 0, y: s },
  };
}

/**
 * Every place `a` can aim POLLEN, nearest-in-value first: its OWN up-CELL, then the four
 * FLOWER tops.
 *
 * ⚠️ **THE OPPONENT'S CELL IS NOT ON THIS LIST** (owner ruling 2026-09-12, field-plan §2.1).
 * It used to be, on the reading that it was a legal shot which simply scored nothing. The
 * ruling is stronger than that: an element launched by the other alliance does NOT ENTER at
 * all — it misses and lands as ground, and it is not penalised. So the opponent's opening is
 * not a place `a` can put a POLLEN, and a list of "where may `a` score" that carries it is
 * telling a launcher about a target that cannot exist. `play.ts` enforces the same ruling at
 * the capture end, off the flight element's `by`; this is the AIM end of one rule.
 *
 * The consequence for a caller that wants EVERY opening on the field — the capture pass is the
 * only one — is that it must ask for both alliances and merge. `play.ts` does, by id.
 *
 * The FLOWERS are `alliance: null` and appear for both: a FLOWER is owned at run time by
 * whoever holds the top-most NECTAR in it (§10.5.2), so it belongs to nobody at aim time.
 *
 * STATIC GEOMETRY ONLY. Positions come from the constants and from which CELL is up; nothing
 * here runs the tip, counts contents or decides whether a shot went in. A CELL centre sits
 * `BB_HIVE_CELL_DY` from its pivot along y (15.4 along the assembly, foreshortened by the 30°
 * tilt — Fig 9-9/9-10), and the pivots are at x = -/+`BB_HIVE_X` for red/blue (Fig 9-10,
 * centre to centre 25.5).
 */
export function scoreTargets(world: World, a: Alliance): ScoreTarget[] {
  // THE CELL'S MOUTH IS ITS TILT DIRECTION. Both CELLS sit on the same pivot, offset along y
  // by ±`BB_HIVE_CELL_DY`, and the one facing UP opens AWAY from that pivot — the see-saw has
  // lifted its far end, so the opening looks back down the +y or −y the cell was raised along.
  // It is the SAME sign as the cell's own offset, which is why this reads off `aimCell` once
  // and uses it for both the position and the direction: they cannot disagree.
  const cell = (owner: Alliance): ScoreTarget => hiveCellTarget(owner, aimCell(world, owner));
  return [
    cell(a),
    ...BB_FLOWERS.map((f, i) => ({
      id: `flower:${i}`,
      alliance: null,
      pos: { x: f.x, y: f.y },
      z: BB_FLOWER_TOP_Z,
      r: BB_FLOWER_OPEN_R,
      mouth: { ...FLOWER_MOUTH[f.wall] },
    })),
  ];
}

/**
 * Is this robot's start pose legal? REAL NOW — `bbEvalStart` (`./start`) assesses G304 A/C/D/E
 * against this field's own geometry, and this is the frozen-contract face of it.
 *
 * IT WAS A STUB THAT SAID YES, and the reason it was is gone: G304 is a rule about the
 * perimeter, the LOADING ZONES and the FLOWER feet, Section 9 had not published any of those,
 * and a fabricated zone would have rejected poses the real rule allows. The V1 manual
 * published all four, so the honest answer is now an assessment rather than a shrug.
 *
 * ⚠️ **THE SERVER STILL DOES NOT GATE ON IT** — `startLegality` stays `false` in `sim.ts`, and
 * that is not an oversight. `server/room.ts` gates a ready-up on `activeStartLegal`, which is
 * DECODE's `evalStartPose` and is NOT dispatched per game: flipping the flag would have a
 * BIOBUZZ pose judged against DECODE's launch lines and goal triangles, which is a worse
 * answer than no answer. The flag flips when that gate learns to ask the module.
 *
 * WHY THE SHAPE IS DIFFERENT from `BbStartLegality`: this is the LANE CONTRACT
 * (`docs/biobuzz-contract.md` §3), so Lane B sees `{ legal, reason? }` and nothing about
 * which clause failed. Anything that wants the per-clause breakdown — the start editor, the
 * smoke lane — calls `bbEvalStart` directly.
 */
export function evalStart(
  spec: RobotSpec,
  a: Alliance,
  pose: StartPose,
): { legal: boolean; reason?: string } {
  const v = bbEvalStart(spec, pose, a);
  return v.reason === null ? { legal: true } : { legal: false, reason: v.reason };
}

/**
 * Perform a named game ACTION on a field element — the generic hook for "press the button",
 * "release the gate", "seat the thing on the other thing". Returns whether anything happened.
 *
 * ALWAYS FALSE: Section 10 has not said what BIOBUZZ's actions are. The hook exists now so
 * that the command plumbing, the mobile button slot and the penalty engine's edge triggers
 * all have something to call, and so adding the first real action is a case in a switch rather
 * than a new path through four files.
 */
export function actOnElement(world: World, r: RobotState, act: string): boolean {
  void world;
  void r;
  void act;
  return false;
}

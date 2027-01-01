import type { Alliance, RobotSpec, RobotState, Vec2, World } from '../../types';
import type { Hint, HintKey, TutorialHintCtx, TutorialSpec, TutorialStep, TutorialTarget } from '../../tutorial/types';
import { control, driveHint, holdControl, inReach, keyOrNull, say, turnHint, withHeld } from '../../tutorial/hints';
import { actionMode } from '../../input/bindings';
import { baseZone, driverSide, footprintExtents, gateArmRect, goalCenter, inLaunchZone, loadZone, other } from '../../sim/field';
import { dcos, dsin, hyp } from '../../math';
import { decodeImportMouth } from '../../sim/importedMech';
import { BALL_RADIUS, CLASSIFIER_W, SIM_DT, intakeMouth } from '../../config';
import { decodeFixedAim, decodeFixedShotScores, decodeShotSpecial } from '../../sim/fixedShot';
import { flySetpoint } from '../../sim/flywheel';
import { robotInLaunchZone } from '../../sim/robot';
import { wheelContacts } from '../../sim/physics';

/**
 * THE DECODE TUTORIAL — four steps: drive, score, intake, return. A robot with NO intake gets a
 * LOAD step (drive into the loading zone, the human player loads it) in the intake step's place.
 *
 * ── ONE RUN, NOT FOUR POSES ───────────────────────────────────────────────────
 * The four steps are ONE staged world driven end to end, in the order of a real cycle: drive into
 * a launch zone with the preload, launch it, collect three more, go home. Each step after the
 * first `continues` the one before, so the player is never moved; a step's own `stage` is used
 * only when it is reached by Skip or Reset. SCORE comes before INTAKE for that reason: a robot
 * starts a match full, so the first thing its hopper can teach is emptying, and an empty hopper is
 * what makes "pick up 3" a real request instead of a top-up of one.
 *
 * Every step marks its target ON THE FIELD (`target`) and says what the action scores when it is
 * done (`why`), with the values `src/config.ts` scores by (`PTS_CLASSIFIED` 3, `PTS_OVERFLOW` 1,
 * `PTS_BASE_PARTIAL` 5, `PTS_BASE_FULL` 10).
 *
 * The short equivalent of BIOBUZZ's (`src/games/biobuzz/tutorial.ts`), and that file's header is
 * the one to read first: the rule that shapes every `stage` here is that a step's situation goes
 * into a world AT CONSTRUCTION, at tick 0, never into one that is already running, because solo
 * practice is recorded and a replay rebuilds from `{seed, setups, commands}` alone.
 *
 * ── WHY FOUR AND NOT SIX ──────────────────────────────────────────────────────
 * DECODE's driver loop is intake → launch → return, and the three things a new driver needs to
 * be told are that launching is only legal inside a LAUNCH ZONE, that the intake is a held
 * button, and that going home at the end is worth points. The gate, the classifier channel, the
 * motif and the pattern are all worth knowing and none of them is a first lesson — they are
 * things a driver meets in their second match, not in their first four minutes.
 *
 * ── THE FIELD MIRRORS IN X, IT IS NOT POINT-SYMMETRIC ─────────────────────────
 * The opposite of BIOBUZZ (whose poses are canonical-and-mirrored about the origin). DECODE's
 * halves are a REFLECTION in x, so a pose here is written with `driverSide(alliance)` as its x
 * sign and its y untouched — and `robotInLaunchZone` is the same test for both alliances,
 * because the big launch triangle spans the whole far half rather than belonging to a side.
 *
 * ── EVERY STAGED POSE FACES AWAY FROM THE DRIVER (`AWAY`) ─────────────────────
 * The driver stands at a SIDE wall, so "up the screen" is −x for blue and +x for red. The poses used
 * to face ALONG that wall: stick up drove a Robot-centric robot sideways across the screen, and on
 * Field-centric it went up the screen at a right angle to the marker. Facing away, forward is up the
 * screen in both drive styles.
 *
 * ── THE OPPONENT'S GATE IS ON THE PLAYER'S OWN WALL ───────────────────────────
 * Touching it is a G417 MAJOR, in free drive too, and the far and middle spike rows are 11 and 13 in
 * either side of it. Measured with a rough player (30 degrees of wander, 15 in of over-driving,
 * mashing shoot; the default robot, 48 runs): sent to the NEAREST artifact, 24 runs drew a foul, nearly
 * all of them this one, in the intake step. Sent to the row beside BASE, none did. So where a marker
 * sends the player is chosen here, and is not simply whatever is closest (`nearestArtifact`, `lead`).
 */

/** is any wheel contact patch inside `zone`? `inRect` is not exported from `field.ts`, and a
 *  plain rect test is not worth widening its surface for. */
function wheelsIn(r: RobotState, zone: { x0: number; x1: number; y0: number; y1: number }): number {
  return wheelContacts(r).filter((c) => c.x > zone.x0 && c.x < zone.x1 && c.y > zone.y0 && c.y < zone.y1)
    .length;
}

/** the robot this tutorial is about, or null in a world that has lost it. */
function me(world: World, robotId: number): RobotState | null {
  return world.robots.find((r) => r.id === robotId) ?? null;
}

/**
 * Seat the robot at `(driverSide · x, y)` facing `heading`.
 *
 * Velocity is zeroed — this runs at tick 0 on a world nothing has stepped, and a staged robot
 * that is already moving is a robot the player did not put in motion.
 */
function place(world: World, robotId: number, x: number, y: number, heading: number): void {
  const r = world.robots.find((q) => q.id === robotId);
  if (!r) return;
  const d = driverSide(r.alliance);
  r.pos = { x: d * x, y };
  // the heading mirrors with the field: a reflection in x maps a bearing to π − itself
  r.heading = d === 1 ? heading : Math.PI - heading;
  r.vel = { x: 0, y: 0 };
  r.angVel = 0;
}

/** the point `(driverSide · x, y)`: a pose written once for blue, reflected in x for red. */
function own(r: RobotState, x: number, y: number): Vec2 {
  return { x: driverSide(r.alliance) * x, y };
}

/**
 * FACING AWAY FROM THE DRIVER, in the blue frame `place` is written in: −x, up the screen. `place`
 * reflects it to 0 for red. See the header.
 */
const AWAY = Math.PI;

/**
 * WHERE THE DRIVE STEP SENDS THE PLAYER: the middle of the big launch triangle (`y ≥ |x|`), up the
 * screen from the opening pose. Its 10 in ring is wholly inside the zone, which ends 14 in away, and
 * 15 in past it in any direction still leaves part of the robot in.
 */
const LAUNCH_SPOT = { x: 0, y: 20 };

/**
 * THE OPENING POSE'S y, picked by what a WRONG first push costs: each of 16 stick directions held,
 * both alliances and drive styles, over a 1.4 in patch of poses (384 runs a figure). Held 0.6 s none
 * draws a foul; 1 s, 18 do; 1.5 s, 27. The pose this replaced: 0, 24 and 32. Level with the gate
 * (y = 2) it is 36, 48 and 56.
 */
const OPEN_Y = 10;

/**
 * x of a pose in the open floor between the spike marks (their inner artifacts start at 40.4) and the
 * middle of the field: the robot's REAR at 35.5, whatever its length, so an import 17 in behind its
 * origin stays off them and one 18 in ahead still has the three dropped artifacts on its own half.
 */
function openX(world: World, robotId: number): number {
  const r = me(world, robotId);
  return 35.5 - (r ? footprintExtents(r.spec).rear : 9);
}

/** the clear lane down the robot's own half, 14 in inside the spike marks */
const LANE_X = 26;

/**
 * THE CORNERS OF THE DOTTED LEAD, when the straight line to `to` crosses the opponent's gate or, for
 * a robot that may not touch another artifact, a loose one: across to the clear lane, down it, then
 * over. A full robot PUSHING an artifact controls a fourth, which is a G408 MINOR.
 */
function lead(world: World, r: RobotState, to: Vec2): Vec2[] {
  const half = footprintExtents(r.spec).half + 1;
  const home = loadZone(r.alliance as Alliance);
  const g = gateArmRect(other(r.alliance as Alliance));
  const laden = r.hopper.length >= PRELOAD || r.spec.intake === 'none';
  const from = r.pos;
  /** does the straight run from the robot to `end` cross one of them? */
  const crosses = (end: Vec2): boolean => {
    const dx = end.x - from.x;
    const dy = end.y - from.y;
    const len2 = Math.max(1, dx * dx + dy * dy);
    const near = (p: Vec2, reach: number): boolean => {
      const t = Math.min(1, ((p.x - from.x) * dx + (p.y - from.y) * dy) / len2);
      if (t <= 0) return false; // behind: driving at `end` leaves it, even one the robot is touching
      return hyp(from.x + dx * t - p.x, from.y + dy * t - p.y) < reach;
    };
    return (
      near({ x: (g.x0 + g.x1) / 2, y: (g.y0 + g.y1) / 2 }, half + (g.x1 - g.x0) / 2) ||
      (laden && world.balls.some((b) => b.state.kind === 'ground' && !inZone(b.pos, home) && near(b.pos, half + BALL_RADIUS)))
    );
  };
  if (!crosses(to)) return [];
  const x = driverSide(r.alliance) * LANE_X;
  // level with it and past the lane already: the corner is on this same line, BEHIND the robot
  if (Math.abs(from.y - to.y) < 4 && (x - from.x) * (to.x - from.x) <= 0) return [];
  const down = { x, y: to.y };
  // the first corner goes as soon as the second can be driven at straight
  return crosses(down) ? [{ x, y: from.y }, down] : [down];
}

const inZone = (p: Vec2, z: { x0: number; x1: number; y0: number; y1: number }): boolean => p.x > z.x0 && p.x < z.x1 && p.y > z.y0 && p.y < z.y1;

/** the launch spot, as a marker, with the player's own goal ringed quietly beside it if `aim` */
function launchTarget(world: World, r: RobotState, aim: boolean): TutorialTarget {
  const p = own(r, LAUNCH_SPOT.x, LAUNCH_SPOT.y);
  const g = goalCenter(r.alliance as Alliance);
  return {
    kind: 'spot',
    x: p.x,
    y: p.y,
    r: 10,
    label: 'Launch zone',
    via: lead(world, r, p),
    ...(aim ? { aim: { x: g.x, y: g.y, r: 9, label: 'Your goal' } } : {}),
  };
}

/**
 * The loose ARTIFACT to drive at, as a marker; null when the tiles have none in reach. The nearest
 * one, except that the far and middle spike rows, either side of the opponent's gate, come last
 * (`GATE_SIDE_IN`, see the header): the row left is the one beside BASE, where the next step goes.
 * One lying against the wall comes after any other in the open (`WALL_IN`): it is the hard one.
 *
 * STEADY WHILE THE ROBOT PLOWS THROUGH THE ROW. `gateSide` used to be a yes or no at y = -24, and an
 * artifact of the middle row, shoved toward base by the robot's own side, became the nearest one the
 * moment it rolled over that line: the marker jumped to it and off the row being collected. So the cost
 * ends nearer base, over 3 in and not at a line (`gateCost`), and close up the one in line with the intake wins (`offAxis`). In 144
 * scripted runs from the launch zone, both alliances, the marker left a loose artifact for another 52
 * times before and 8 after; in 576 rougher ones it came back to one it had left 216 times, and now 72.
 *
 * NEVER ONE IN A LOADING ZONE. The penalty engine runs in free drive (`src/sim/penalties.ts`), and an
 * artifact on a loading zone's floor is the human player's, who clears it into the box before a robot
 * gets there (`humanPlayer.ts`). THE OTHER HALF ONLY WHEN THE ROBOT'S OWN HAS NONE LEFT
 * (`FAR_HALF_IN`): scored artifacts come out on that side, so the robot's own half only drains, and a
 * clumsy player was left at 2 / 3 with no marker and no help. The opponent's gate is not over there,
 * and one beside their loading zone comes last of all (`THEIR_ZONE_IN`).
 */
const FAR_HALF_IN = 1000;
const THEIR_ZONE_IN = 500;
const GATE_SIDE_IN = 60;
const WALL_IN = 80;
/** how much nearer another has to count as being before the marker leaves the one it is on: the marker came
 *  back to one it had just left 1087 times in 576 rough lessons, and now 253, with the same fouls. At 8
 *  (BIOBUZZ's) it was 153, and more of the lessons whose player shoots everything away went over 90 s.
 *  The wall starts farther out for it too, or one rolling along x = 64 is left and taken up again. */
const KEEP_IN = 3;
/** the artifact the marker is on. By world, so a Reset starts clean */
const kept = new WeakMap<World, number>();
function nearestArtifact(world: World, r: RobotState): TutorialTarget | null {
  const d = driverSide(r.alliance);
  const zones = [loadZone('red'), loadZone('blue')];
  const theirs = loadZone(other(r.alliance as Alliance));
  const keep = kept.get(world);
  let best: Vec2 | null = null;
  let bestD = Infinity;
  for (const b of world.balls) {
    if (b.state.kind !== 'ground') continue;
    if (zones.some((z) => inZone(b.pos, z)) || atTheirGate(r, b.pos)) continue;
    const away = b.pos.x * d < 0 ? FAR_HALF_IN + (nearZone(b.pos, theirs) ? THEIR_ZONE_IN : 0) : 0;
    const near = hyp(b.pos.x - r.pos.x, b.pos.y - r.pos.y);
    const dist = near + offAxis(r, b.pos, near) + away + gateCost(b.pos, d) + (Math.abs(b.pos.x) > (b.id === keep ? 67 : 64) ? WALL_IN : 0) - (b.id === keep ? KEEP_IN : 0);
    if (dist < bestD) {
      kept.set(world, b.id);
      bestD = dist;
      best = b.pos;
    }
  }
  if (!best) return null;
  let via = lead(world, r, best);
  // One by the gate is driven at from the open floor, outward along its own row, never up the wall
  if (gateSide(best, d) && (r.pos.x * d > best.x * d || Math.abs(r.pos.y - best.y) > 14)) {
    via = [{ x: d * LANE_X, y: r.pos.y }, { x: d * LANE_X, y: best.y }];
  }
  return { kind: 'spot', x: best.x, y: best.y, r: 5, label: 'Artifact', via };
}

/** is this point within a robot's length of a zone? */
const nearZone = (p: Vec2, z: { x0: number; x1: number; y0: number; y1: number }): boolean => inZone(p, { x0: z.x0 - 18, x1: z.x1 + 18, y0: z.y0 - 18, y1: z.y1 + 18 });

/**
 * IS THIS ARTIFACT ONE THE ROBOT CANNOT TAKE WITHOUT TOUCHING THE OPPONENT'S GATE? Touching the arm is a
 * MAJOR (G417), and the marker sent a player who had shot everything away to one lying beside it. The intake
 * is at the front, so the robot arrives with its front at the artifact and its whole width either side of it:
 * 2 in to spare across, and 5 in short of the arm. Never marked, even when it is all there is.
 */
function atTheirGate(r: RobotState, p: Vec2): boolean {
  const g = gateArmRect(other(r.alliance as Alliance));
  const side = footprintExtents(r.spec).half + 2;
  return inZone(p, { x0: g.x0 - 5, x1: g.x1 + 5, y0: g.y0 - side, y1: g.y1 + side });
}

/** nothing left on the floor to send the player to: the one way on is to put the step back */
function noneLeft(c: TutorialHintCtx): Hint {
  const reset = keyOrNull(c, 'restart');
  return reset ? say`No artifacts left to pick up. Press ${reset} to put them back.` : ['No artifacts left to pick up. Reset step puts them back.'];
}

/** is this artifact by the driver's wall, level with the opponent's gate or beyond it? */
const gateSide = (p: Vec2, d: number): boolean => p.x * d > 34 && p.y > -24;

/** how much farther an artifact by the gate counts as being: all of it in the rows by the gate and
 *  up to y = -28, none of it by -31. The row beside base is at -35.5, and the middle row's artifacts
 *  roll as far as -25 when a robot brushes past them */
function gateCost(p: Vec2, d: number): number {
  return p.x * d > 34 ? Math.max(0, Math.min(1, (p.y + 31) / 3)) * (GATE_SIDE_IN + 3 * p.x * d) : 0;
}

/** how much farther an artifact off the line of the intake counts as being. Only close up: from across
 *  the field a robot turning on the spot would sweep the marker along the row. */
function offAxis(r: RobotState, p: Vec2, dist: number): number {
  const c = dcos(r.heading);
  const s = dsin(r.heading);
  const dx = p.x - r.pos.x;
  const dy = p.y - r.pos.y;
  const off = dx * c + dy * s > 0 ? Math.abs(dy * c - dx * s) : dist;
  return 0.3 * off * Math.max(0, Math.min(1, (36 - dist) / 12));
}

/** THE INTAKE'S EDGE, field frame (`TutorialTarget.edges`): the roller line, as wide as the mouth. Every
 *  DECODE intake is on the front; an import's is where its hull ends, and may be off its centre. */
function intakeEdge(r: RobotState): NonNullable<TutorialTarget['edges']> {
  const imp = r.spec.imported ? decodeImportMouth(r.spec) : null;
  const x = imp ? imp.tip : footprintExtents(r.spec).front;
  const yc = imp ? imp.yc : 0;
  const half = (imp ? imp.mouth : intakeMouth(r.spec)).mouthHalf;
  const c = dcos(r.heading);
  const s = dsin(r.heading);
  const at = (y: number): Vec2 => ({ x: r.pos.x + x * c - y * s, y: r.pos.y + x * s + y * c });
  return [[at(yc - half), at(yc + half)]];
}

/**
 * IS THE MARKED ARTIFACT OUT OF THE INTAKE'S REACH WITHOUT A TURN: more than 60 degrees off the
 * robot's front, where every DECODE intake is. The limits are BIOBUZZ's (`IN_FRONT`, `IN_FRONT_OFF`
 * there): told to turn (`on`), the robot has to come round to 50 before it is let off.
 */
function mustTurn(r: RobotState, t: TutorialTarget | null, on = false): boolean {
  if (!t || t.kind !== 'spot') return false;
  const dx = t.x - r.pos.x;
  const dy = t.y - r.pos.y;
  return dx * dcos(r.heading) + dy * dsin(r.heading) < (on ? 0.64 : 0.5) * hyp(dx, dy);
}

/**
 * IS ANY LOOSE ARTIFACT JUST AHEAD OF THE INTAKE, the marked one or not? The marker stays off the rows by the
 * opponent's gate (`nearestArtifact`), so a player taking one of those head on had the marker elsewhere and
 * was told to turn away from the ball in front of them. A narrower cone than `mustTurn`'s, because one well
 * off to the side is shoved and not picked up, and wider once it holds.
 */
const AHEAD_IN = 24;
function oneAhead(world: World, r: RobotState, wide: boolean): boolean {
  const zones = [loadZone('red'), loadZone('blue')];
  return world.balls.some((b) => {
    if (b.state.kind !== 'ground' || zones.some((z) => inZone(b.pos, z)) || atTheirGate(r, b.pos)) return false;
    const dx = b.pos.x - r.pos.x;
    const dy = b.pos.y - r.pos.y;
    const dist = hyp(dx, dy);
    return dist < AHEAD_IN + (wide ? 4 : 0) && dx * dcos(r.heading) + dy * dsin(r.heading) > (wide ? 0.77 : 0.87) * dist;
  });
}

/** the intake step's turn advice: the marked artifact is off to the side, and none is ahead */
const turnToPickUp = (world: World, r: RobotState, on = false): boolean => mustTurn(r, nearestArtifact(world, r), on) && !oneAhead(world, r, !on);

/**
 * IS A FULL ROBOT ABOUT TO PUSH A FOURTH ARTIFACT: one within half a second of travel, in its path?
 * The G408 clock allows about that long after contact, so the line is up before the foul is.
 */
function pushingWhileFull(world: World, r: RobotState): boolean {
  const speed = hyp(r.vel.x, r.vel.y);
  if (r.hopper.length < PRELOAD || speed < 6) return false;
  const e = footprintExtents(r.spec);
  const ux = r.vel.x / speed;
  const uy = r.vel.y / speed;
  return world.balls.some((b) => {
    if (b.state.kind !== 'ground') return false;
    const dx = b.pos.x - r.pos.x;
    const dy = b.pos.y - r.pos.y;
    const along = dx * ux + dy * uy;
    return along > 0 && along < e.front + BALL_RADIUS + Math.max(4, speed * 0.5) && Math.abs(dx * uy - dy * ux) < e.half + BALL_RADIUS;
  });
}

/**
 * WOULD A SHOT FROM WHERE THIS ROBOT STANDS MISS, however well it is aimed? Only a build that does not
 * solve its own shot can (`decodeShotSpecial`): a 2000 rpm first preset never reached the goal, and its
 * player emptied and refilled the hopper for as long as they tried (58 s of a 60 s run) under a card that
 * said only that the robot aims for them. Judged at rest, on its aim, with the wheel at its setpoint, so a
 * robot still turning onto the goal or spinning up is not told it will miss.
 */
function shotMisses(r: RobotState): boolean {
  if (!decodeShotSpecial(r.spec)) return false;
  const still: RobotState = { ...r, vel: { x: 0, y: 0 }, angVel: 0, ...(r.spec.flywheel ? { flyRpm: flySetpoint(r) } : {}) };
  const aim = decodeFixedAim(still);
  still.heading = r.spec.launcher === 'fixed' ? aim.heading : r.heading;
  still.turretHeading = aim.yaw;
  return !decodeFixedShotScores(still, SIM_DT);
}

/**
 * WHICH WAY "FORWARD" IS, for a robot driven off its own nose: the back with Flip front on. A tank on one
 * stick a side never passes through the flip (`GameController.frameLogic`); the on-screen pad drives
 * every tank as one stick to drive and one to turn, so there it does. BIOBUZZ's sentence: left and right
 * follow the robot too, which "Forward is where your robot faces" did not say.
 */
const flipWorks = (c: TutorialHintCtx): boolean => c.fieldCentric === false && (c.tank !== 'sides' || (c.touch && !c.gamepad));
const forwardLine = (c: TutorialHintCtx): string => (c.flipped && flipWorks(c) ? 'Forward is your robot’s back now.' : 'You drive the way your robot faces.');

/** the wheel swap and the flywheel speed, by the label on their button: `control` has no touch name for
 *  these two (`mobileActions.ts` does) */
const orTouch = (c: TutorialHintCtx, label: string, action: 'driveMode' | 'flyPreset'): HintKey => (c.touch && !c.gamepad ? { key: label } : control(c, action, action));

/** does this build have another flywheel speed to go to? */
const hasSpeeds = (spec: RobotSpec): boolean => spec.flywheel?.mode === 'presets' && spec.flywheel.rpm.length > 1;

/** does Park stay on after one press? The on-screen PARK does, whatever the mode is */
const parkStays = (c: TutorialHintCtx): boolean => (c.touch && !c.gamepad) || actionMode(c.bindings, 'park') === 'toggle';

/** wheels in BASE when the return step opened, for its `coach`, which is not handed the baseline */
const openedInBase = new WeakMap<World, number>();

/**
 * HOW MANY WHEELS IN BASE FINISH THE RETURN STEP, one number for the line that asks and the test that
 * passes: one, or one more than it opened with. With all four in there is no more to ask for, and any
 * wheel passes: it asked for four under a hint that said "a wheel", so a player who rolled out and back
 * in on one did what the card said and got nothing.
 */
const wheelsToPass = (opened: number): number => (opened > 3 ? 1 : opened + 1);

/**
 * THE FULL-ROBOT WARNING STAYS UP `WARN_S` AFTER ITS CAUSE. `pushingWhileFull` goes by the robot's speed and
 * path, so in a rough player's hands it was true for a tick or two at a time, and the line came and went up
 * to 8 times in 2 s. Keyed on the world, whose clock it reads: a Reset is a new world, and starts clean.
 */
const WARN_S = 1.5;
const warnedAt = new WeakMap<World, number>();
function warnFull(world: World, r: RobotState): boolean {
  if (pushingWhileFull(world, r)) warnedAt.set(world, world.tick);
  const at = warnedAt.get(world);
  return at !== undefined && r.hopper.length >= PRELOAD && (world.tick - at) * SIM_DT < WARN_S;
}

/**
 * IS THE PLAYER SHOOTING WHAT THEY ARE ASKED TO COLLECT? The step before has just taught them to hold fire, and
 * the lesson fires from anywhere, so each artifact picked up went straight out and the tally sat at 0 / 3 with
 * nothing on the card to say why. A shot since the step opened (`openedAt`), and for `SHOT_S` after it: long
 * enough to read the line. World time, by world, so a Reset starts clean.
 */
const SHOT_S = 3;
const openedAt = new WeakMap<World, number>();
const noteOpening = (world: World): number => {
  openedAt.set(world, world.time);
  return 0;
};
/** the line up or not, and since when: gone, it stays gone `GAP_S` (the runner's
 *  `TUTORIAL_STEADY_S`), or a shot just after it lapsed
 *  showed the hint for a few ticks between two of it */
const GAP_S = 0.5;
const shotLine = new WeakMap<World, { on: boolean; at: number }>();
function shootsAway(world: World, r: RobotState): boolean {
  const want = r.hopper.length < PRELOAD && r.lastFireAt > (openedAt.get(world) ?? Infinity) && world.time - r.lastFireAt < SHOT_S;
  const was = shotLine.get(world) ?? { on: false, at: -Infinity };
  if (want === was.on || (want && world.time - was.at < GAP_S)) return was.on;
  shotLine.set(world, { on: want, at: world.time });
  return want;
}
/** A toggle's line is true with it on or off: it is still up just after the press, and "press it" would turn it back on */
const stopShooting = (c: TutorialHintCtx): Hint =>
  (c.touch && !c.gamepad) || actionMode(c.bindings, 'fire') !== 'toggle'
    ? say`Let go of ${control(c, 'fire', 'fire')}. Your robot has to hold all 3 at once.`
    : say`Do not shoot yet: ${control(c, 'fire', 'fire')} turns it on and off. Your robot has to hold all 3.`;

/** has the human player nothing left to load, in the box or on the zone's floor? Shot away, the preload and the
 *  box do not come back while the ramp holds them, and the robot waited in the zone for good */
const handEmpty = (world: World, r: RobotState): boolean =>
  world.humanPlayers[r.alliance].box.length === 0 && !inbound(world) && !world.balls.some((b) => b.state.kind === 'ground' && inZone(b.pos, loadZone(r.alliance as Alliance)));
const noneToLoad = (c: TutorialHintCtx): Hint => {
  const reset = keyOrNull(c, 'restart');
  return reset ? say`Your human player has none left. Press ${reset} to put them back.` : ['Your human player has none left. Reset step puts them back.'];
};

/** the robot's own goal, as a marker. */
function goalTarget(r: RobotState): TutorialTarget {
  const g = goalCenter(r.alliance as Alliance);
  return { kind: 'spot', x: g.x, y: g.y, r: 9, label: 'Your goal' };
}

/** is a launched artifact still on its way to being classified (in the air, in a basin, or on a
 *  rail and not yet up against the stack)? */
function inbound(world: World): boolean {
  return world.balls.some((b) => b.state.kind === 'flight' || b.state.kind === 'basin' || (b.state.kind === 'rail' && b.state.pending === true));
}

const zoneTarget = (z: { x0: number; x1: number; y0: number; y1: number }, label: string): TutorialTarget => ({
  kind: 'zone',
  x0: z.x0,
  y0: z.y0,
  x1: z.x1,
  y1: z.y1,
  label,
});

/** the player's own loading zone, as a marker. */
function loadTarget(world: World, r: RobotState): TutorialTarget {
  const z = loadZone(r.alliance as Alliance);
  return { ...zoneTarget(z, 'Loading zone'), via: lead(world, r, { x: (z.x0 + z.x1) / 2, y: (z.y0 + z.y1) / 2 }) };
}

/** the intake line: a hold, or nothing to hold when Auto-intake runs it. */
function intakeHint(c: TutorialHintCtx, lead: string, tail = ''): Hint {
  if (c.autoIntake) return [`${lead}. Your intake runs by itself.`];
  return say`${lead} ${withHeld(c, 'intake', 'intake')}.${tail ? ` ${tail}` : ''}`;
}

/**
 * DROP one held ARTIFACT onto the tiles in front of the robot, so the hopper has a slot and the
 * intake step has something to drive at.
 *
 * `world.balls` keeps the element — dropping it is a STATE change, not a deletion, for the same
 * reason BIOBUZZ's staging says so: the ball array is what a conservation check counts, and a
 * tutorial that made an artifact disappear would be the only thing in the repo that does.
 */
function dropOneAhead(world: World, r: RobotState, ahead: number, lateral = 0): void {
  const ball = [...world.balls]
    .reverse()
    .find((b) => b.state.kind === 'held' && b.state.robot === r.id);
  if (!ball) return;
  ball.state = { kind: 'ground' };
  // straight out of the mouth, in the robot's own frame. `dcos`/`dsin` are not needed: the pose
  // this is called from faces `AWAY`, so ahead is −d·x. The robot's LEFT (`lateral`, an import's
  // mouth centre) is then −d·y: the robot is not mirrored with the field, only its pose is.
  const d = driverSide(r.alliance);
  ball.pos = { x: r.pos.x - d * ahead, y: r.pos.y - d * lateral };
  ball.z = 0;
  ball.vel = { x: 0, y: 0 };
  ball.vz = 0;
  const at = r.hopper.lastIndexOf(ball.color);
  if (at >= 0) r.hopper.splice(at, 1);
  else r.hopper.pop();
}

/**
 * PUT one held ARTIFACT on the floor in the middle of the robot's own LOADING ZONE — the hand-loading
 * step's twin of `dropOneAhead`: a robot with NO intake gets it back from its human player
 * (`handLoad`, `humanPlayer.ts`), who takes from the box or the zone's floor. A state change, not a
 * deletion, for `dropOneAhead`'s reason.
 */
function dropInLoadingZone(world: World, r: RobotState): void {
  const ball = [...world.balls]
    .reverse()
    .find((b) => b.state.kind === 'held' && b.state.robot === r.id);
  if (!ball) return;
  const z = loadZone(r.alliance as Alliance);
  ball.state = { kind: 'ground' };
  ball.pos = { x: (z.x0 + z.x1) / 2, y: (z.y0 + z.y1) / 2 };
  ball.z = 0;
  ball.vel = { x: 0, y: 0 };
  ball.vz = 0;
  const at = r.hopper.lastIndexOf(ball.color);
  if (at >= 0) r.hopper.splice(at, 1);
  else r.hopper.pop();
}

/** how many artifacts this robot's hopper holds when the field is staged (G304.G's preload). */
const PRELOAD = 3;

/** centre-to-centre spacing of the artifacts the intake step lays out: a diameter and an inch,
 *  so none rests against the next and the solve has nothing to push apart at tick 0. */
const DROP_PITCH = BALL_RADIUS * 2 + 1;

const steps: TutorialStep[] = [
  // ── 1. DRIVE ────────────────────────────────────────────────────────────────
  // Staged in open floor facing away from the driver (`AWAY`, `openX`, `OPEN_Y`), with its CENTRE
  // outside every launch zone (a front corner is over the line) — the spawn anchors all are inside
  // (they sit in the goal corner by design, and a step staged there would already be complete). The marker is up the screen, so the first thing
  // learned is which control is forward. The preload stays in the hopper for the step after.
  //
  // DONE IS THE ROBOT'S CENTRE IN A ZONE, not any part of it (`robotInLaunchZone`, the shooter's
  // test): a front corner is over the line first, before the player has steered at all.
  {
    id: 'drive',
    title: 'Drive to a launch zone',
    touchCue: 'sticks',
    // Robot-centric, "up" stops being up the screen at the first turn, which is worth the line more
    // than the zone rule: `why` says that one either way. A TANK is driven by its own nose whatever the
    // drive style says, and the default is Field-centric.
    hint: (c) => say`${driveHint(c)}. ${c.fieldCentric === false || c.tank ? forwardLine(c) : 'Shoot only from a launch zone.'}`,
    // the lesson is free drive, where a shot from anywhere counts (`zoneOk` in `sim/robot.ts`): say what a
    // match does, or the lesson contradicts its own rule
    why: 'In a match your robot only shoots from inside a launch zone.',
    stage: (w, id) => place(w, id, openX(w, id), OPEN_Y, AWAY),
    target: (w, id) => {
      const r = me(w, id);
      return r ? launchTarget(w, r, false) : null;
    },
    done: (w, id) => {
      const r = me(w, id);
      return !!r && inLaunchZone(r.pos, r.alliance as Alliance);
    },
    settleS: 0.25,
    nudgeS: 40,
  },

  // ── 2. SCORE ────────────────────────────────────────────────────────────────
  // On the launch spot (the old pose at y = 12 had only a corner of an 18 in chassis in the zone, and
  // a smaller robot none), facing away from the driver, with the preload intact. The turret tracks
  // on its own (Aim Assist is always on, `docs/area/ui.md`), so what is being taught is the RANGE
  // and the zone, not the aim. The marker is the goal itself while there is something to launch
  // from a legal place, and otherwise whatever is missing: the zone, or an artifact.
  {
    id: 'score',
    title: 'Score in your goal',
    touchCue: 'shoot',
    continues: true,
    // there are two goals and only one is theirs: by its colour, which is how the field paints it
    hint: (c) => say`${holdControl(c, 'fire', 'fire', true)}${c.alliance ? ` to shoot at the ${c.alliance} goal` : ''}. Your robot aims for you.`,
    // the HUD's own two words, each beside what it means: the ramp holds nine (`RAMP_SLOTS`)
    why: 'Each artifact scores 3 (classified), or 1 if the ramp by your goal is full (overflow).',
    stage: (w, id) => place(w, id, LAUNCH_SPOT.x, LAUNCH_SPOT.y, AWAY),
    // emptied before anything scored, the player is where the intake step finds them, and one who drove at the
    // artifacts without a turn pushed them along and picked up none: the same advice, and the same lit edge
    turn: (w, id, on) => {
      const r = me(w, id);
      return !!r && r.hopper.length === 0 && r.spec.intake !== 'none' && !inbound(w) && turnToPickUp(w, r, on);
    },
    target: (w, id, turn) => {
      const r = me(w, id);
      if (!r) return null;
      // an empty hopper sends the player for more, but not while a shot is still on its way in:
      // three launches leave in a second and the first is classified a second after that
      if (r.hopper.length === 0) {
        if (inbound(w)) return goalTarget(r);
        if (r.spec.intake === 'none') return loadTarget(w, r);
        const t = nearestArtifact(w, r);
        return t && (turn ?? turnToPickUp(w, r)) ? { ...t, edges: intakeEdge(r) } : t;
      }
      return robotInLaunchZone(r) ? goalTarget(r) : launchTarget(w, r, true);
    },
    coach: (w, id, c, turn) => {
      const r = me(w, id);
      if (!r) return null;
      if (r.hopper.length === 0) {
        if (inbound(w)) return null;
        // a robot with NO intake was sent to the nearest artifact: it shoved them about, into fouls
        if (r.spec.intake === 'none') return ['Out of artifacts. Stop in your loading zone to be loaded.'];
        if (!nearestArtifact(w, r)) return noneLeft(c);
        if (turn ?? turnToPickUp(w, r)) return say`Out of artifacts. Turn the green side to more with ${turnHint(c)}.`;
        return intakeHint(c, 'Out of artifacts. Drive over more');
      }
      if (!robotInLaunchZone(r)) return ['Drive back into the launch zone, then shoot.'];
      if (shotMisses(r)) {
        // another speed only when one of them reaches from here; otherwise it is the spot that is wrong
        const other = hasSpeeds(r.spec) && r.spec.flywheel!.rpm.some((_, i) => !shotMisses({ ...r, flyPreset: i }));
        return other ? say`This speed misses from here. ${orTouch(c, 'SPEED', 'flyPreset')} picks the next one.` : ['Shots from here miss. Try another spot in the launch zone.'];
      }
      return null;
    },
    // from the first frame: the drive step has fire live, so this one can open on an empty robot, and
    // "Hold SHOOT" stood over it for 1.5 s. Each line is false in the ordinary opening
    coachS: 0,
    cueIdle: (w, id) => me(w, id)?.hopper.length === 0,
    // classified SINCE this step opened: the drive step holds the same world for a few seconds
    // with fire live, and a preload classified in that time finished this step before it was shown
    baseline: (w, id) => {
      const r = me(w, id);
      return r ? w.goals[r.alliance].classifiedCount : 0;
    },
    done: (w, id, base = 0) => {
      const r = me(w, id);
      return !!r && w.goals[r.alliance].classifiedCount > base;
    },
    nudgeS: 60,
  },

  // ── 3. INTAKE ───────────────────────────────────────────────────────────────
  // "Fill the hopper": a full hopper is the state the driver has to recognise anyway, because
  // the intake stops taking at three. Arriving from the score step the hopper is whatever the
  // player left in it; on its own stage all three preloads are laid out in a line ahead, up the screen.
  {
    id: 'intake',
    // a robot with NO intake is loaded by hand instead (the step below)
    applies: (spec) => spec.intake !== 'none',
    title: 'Pick up 3 artifacts',
    touchCue: 'intake',
    continues: true,
    hint: (c) => intakeHint(c, 'Drive over the purple and green balls', 'Your robot holds 3.'),
    why: 'Your robot is full. 3 artifacts is the limit.',
    stage: (w, id) => {
      place(w, id, openX(w, id), OPEN_Y, AWAY);
      const r = me(w, id);
      if (!r) return;
      // 14 in clears every standard chassis; an IMPORT's front is its hull's, up to 18 in long and
      // off-centre, so the first is dropped a radius and 2 in past that, in line with its mouth
      const first = r.spec.imported ? footprintExtents(r.spec).front + BALL_RADIUS + 2 : 14;
      const lateral = r.spec.imported ? decodeImportMouth(r.spec).yc : 0;
      for (let k = 0; k < PRELOAD; k++) dropOneAhead(w, r, first + k * DROP_PITCH, lateral);
    },
    // no count: `done` does not read it
    baseline: noteOpening,
    turn: (w, id, on) => {
      const r = me(w, id);
      return !!r && turnToPickUp(w, r, on);
    },
    target: (w, id, turn) => {
      const r = me(w, id);
      const t = r ? nearestArtifact(w, r) : null;
      // the front is lit for as long as the card says to turn it (`coach`)
      return r && t && !shootsAway(w, r) && (turn ?? turnToPickUp(w, r)) ? { ...t, edges: intakeEdge(r) } : t;
    },
    progress: (w, id) => ({ have: Math.min(PRELOAD, me(w, id)?.hopper.length ?? 0), need: PRELOAD }),
    done: (w, id) => {
      const r = me(w, id);
      return !!r && r.hopper.length >= PRELOAD;
    },
    // Arriving from the score step the robot faces up the screen and the artifacts are behind it. Driven
    // at them without a turn it shoved them about with its side and collected none (real app,
    // 2026-12-27: 0 / 3 after 22 s, phone and desktop), and the card only said to drive over them.
    // THE FIRST TURN OF THE LESSON IS HERE, so it is the step's opening line and not help that comes
    // later: it gives way to the hint as the nose comes round.
    coachS: 0,
    coach: (w, id, c, turn) => {
      const r = me(w, id);
      if (!r) return null;
      if (!nearestArtifact(w, r)) return noneLeft(c);
      if (shootsAway(w, r)) return stopShooting(c);
      if (!(turn ?? turnToPickUp(w, r))) return null;
      return say`Turn to face the artifacts with ${turnHint(c)}. Only the green side picks up.`;
    },
  },

  // ── 3. LOAD (a robot with NO intake) ────────────────────────────────────────
  // The kit robot has no intake: the human player drops artifacts into it while any part of it is
  // in its LOADING ZONE (G432). On its own stage one preload goes onto the zone's floor, and the
  // robot is staged a short drive out along the audience wall, clear of the spike marks and the base,
  // so the step is "drive in and wait for the human". The zone is in the driver's own corner, so a
  // robot facing away has it straight behind: stick down, which the kit robot's tank can do too.
  {
    id: 'load',
    applies: (spec) => spec.intake === 'none',
    // short, like every title here: at 667x375 this game's phone bar has about 210 px for 'Done: <title>',
    // some 23 characters of title, and one that wraps grows the bar as the step completes
    title: 'Get 3 more artifacts',
    continues: true,
    hint: () => ['Stop in your loading zone. Your human player loads you there.'],
    why: 'Your robot is full. 3 artifacts is the limit.',
    stage: (w, id) => {
      place(w, id, 34, -60, AWAY);
      const r = me(w, id);
      if (r) dropInLoadingZone(w, r);
    },
    target: (w, id) => {
      const r = me(w, id);
      return r ? loadTarget(w, r) : null;
    },
    baseline: noteOpening,
    coachS: 0,
    coach: (w, id, c) => {
      const r = me(w, id);
      if (!r) return null;
      if (shootsAway(w, r)) return stopShooting(c);
      return handEmpty(w, r) ? noneToLoad(c) : null;
    },
    progress: (w, id) => ({ have: Math.min(PRELOAD, me(w, id)?.hopper.length ?? 0), need: PRELOAD }),
    done: (w, id) => {
      const r = me(w, id);
      return !!r && r.hopper.length >= PRELOAD;
    },
  },

  // ── 4. RETURN ───────────────────────────────────────────────────────────────
  // BASE is an 18 × 18 square on the driver side (`baseZone`), and only the WHEEL contact patches
  // count — intake and turret overhang neither earn nor spoil the credit (`assessMatchEnd`). One
  // wheel in is the partial return; this step asks for that rather than for all four, because the
  // lesson is where BASE is.
  {
    id: 'return',
    title: 'Return to your base',
    continues: true,
    // Park is a help here and not the lesson: with nothing bound to it, the whole line became "Park mode
    // has no key" (`resolveHint`) and the step no longer said what to do
    hint: (c) => {
      const park = control(c, 'park', 'park');
      return park.missing === undefined && inReach(c, 'park') ? say`Get a wheel in the marked square. ${park} slows you down${parkStays(c) ? ' until you press it again' : ''}.` : ['Get a wheel in the marked square.'];
    },
    why: 'When the match ends, one wheel in base scores 5, all four 10.',
    stage: (w, id) => place(w, id, LANE_X, 0, AWAY),
    target: (w, id) => {
      const r = me(w, id);
      if (!r) return null;
      const z = baseZone(r.alliance as Alliance);
      // the lead is judged to 3 in short of the middle: a robot on the middle itself touches the
      // spike row beside base, and every line to it read as blocked
      return { ...zoneTarget(z, 'Base'), via: lead(w, r, own(r, 30, (z.y0 + z.y1) / 2)) };
    },
    // The intake step ends beside base, so this one may open with a wheel already in. It then asks for
    // one more than that (`wheelsToPass`), and `coach` says how many: a step that ticks itself teaches nothing.
    baseline: (w, id) => {
      const r = me(w, id);
      const n = r ? wheelsIn(r, baseZone(r.alliance as Alliance)) : 0;
      openedInBase.set(w, n);
      return n;
    },
    done: (w, id, base = 0) => {
      const r = me(w, id);
      return !!r && wheelsIn(r, baseZone(r.alliance as Alliance)) >= wheelsToPass(base);
    },
    settleS: 0.4,
    // from the first frame: the hint asks for "a wheel", which is wrong for the step this one speaks to
    coachS: 0,
    coach: (w, id) => {
      const r = me(w, id);
      if (!r) return null;
      if (warnFull(w, r)) return ['Your robot is full. Drive around loose artifacts, or you get a foul.'];
      // Only for a step that OPENED with a wheel in, and it names the count `done` waits for. It does not
      // look at the wheels: a line that came and went with them changed four times in 1.3 s as a robot
      // slid over the edge, and with none in the hint asked for one, which did not pass.
      // The card can be drawn before the step's first tick has read the baseline: it is the same count then.
      const need = wheelsToPass(openedInBase.get(w) ?? wheelsIn(r, baseZone(r.alliance as Alliance)));
      return need > 1 ? [`Get ${need === 4 ? 'all 4' : need} wheels in the marked square.`] : null;
    },
  },
];

/**
 * THE CONTROLS THE LESSON NEVER ASKED FOR, only those that would do something here: Flip front is
 * read only when driving Robot-centric (`GameController.frameLogic`), the wheel swap only by a
 * Butterfly, the speed only by a wheel with presets. The on-screen labels are `mobileActions.ts`'s;
 * WHEELS and SPEED are written out (`orTouch`). Restart has no line on
 * touch, where it is not on the pad. One with nothing bound is left out: it is not a control yet.
 * Keycap first, then what it does, no colon, in both games, short enough for one line of a phone's
 * 280 px column. The Auto fire line alone has no keycap.
 */
function extras(c: TutorialHintCtx, spec: RobotSpec): readonly Hint[] {
  const pad = c.touch && !c.gamepad; // the on-screen one
  const park = control(c, 'park', 'park');
  const out: Hint[] = [];
  // The lesson had them hold SHOOT, and with their own Auto-fire back on a match has no SHOOT button on a
  // phone and needs none. First, and with no keycap: it is about the control that is not there
  if (c.autoFireAfter) out.push(['In a match your robot shoots by itself (Auto fire).']);
  if (inReach(c, 'park')) out.push(say`${park} slows you down ${parkStays(c) ? 'until you press it again' : 'while you hold it'}.`);
  if (flipWorks(c) && inReach(c, 'flipFront')) out.push(say`${control(c, 'flipFront', 'flipFront')} makes the back of your robot the front.`);
  if (spec.drivetrain === 'butterfly' && inReach(c, 'driveMode')) out.push(say`${orTouch(c, 'WHEELS', 'driveMode')} swaps between your two wheel sets.`);
  if (hasSpeeds(spec) && inReach(c, 'flyPreset')) out.push(say`${orTouch(c, 'SPEED', 'flyPreset')} picks the next flywheel speed.`);
  if (!pad) out.push(say`${control(c, 'restart', 'restart')} starts over from the beginning.`);
  return out.filter((h) => !h.some((p) => typeof p !== 'string' && p.missing !== undefined)).slice(0, 4);
}

export const DECODE_TUTORIAL: TutorialSpec = {
  game: 'decode',
  extras,
  steps,
  // The score step's card is at the foot, over the driver's wall. Both launch zones meet that wall only
  // where the OPPONENT'S classifier runs along it, a solid, so a robot in one is never nearer than this.
  // Not so in the player's own loading zone, which is no launch zone.
  footClearIn: CLASSIFIER_W,
  // a non-breaking space: "3 / each" over two lines on a small phone
  // Plain words here: `why` has given the HUD's (classified, overflow). The motif gets this one line: each
  // of the ramp's nine places that matches the dots, in order, adds `PTS_PATTERN` (`patternPoints`)
  recap: ['Artifact in your goal: 3\u00a0each', 'If your ramp is full: 1\u00a0each', 'Ramp matches the motif dots: +2\u00a0each', 'One wheel in base at the end: 5', 'Fully in base at the end: 10'],
};

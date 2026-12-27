import type { Alliance, RobotState, Vec2, World } from '../../types';
import type { Hint, TutorialHintCtx, TutorialSpec, TutorialStep, TutorialTarget } from '../../tutorial/types';
import { control, driveHint, holdControl, say, withHeld } from '../../tutorial/hints';
import { baseZone, driverSide, footprintExtents, goalCenter, loadZone } from '../../sim/field';
import { hyp } from '../../math';
import { decodeImportMouth } from '../../sim/importedMech';
import { BALL_RADIUS } from '../../config';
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
 * WHERE THE DRIVE STEP SENDS THE PLAYER: a spot well inside the big launch triangle (`y ≥ |x|`) on
 * the robot's own side. The step completes when any part of the robot is in a launch zone, which
 * happens on the way to it; the marker is the place to aim for, not a line to cross.
 */
const LAUNCH_SPOT = { x: 26, y: 36 };

/**
 * The loose ARTIFACT nearest the robot, as a marker; null when the tiles have none in reach.
 *
 * ONLY ONES ON THE ROBOT'S OWN HALF AND OUTSIDE BOTH LOADING ZONES. The penalty engine runs in
 * free drive (`src/sim/penalties.ts`), so a marker must never point across the field at the
 * opponent's gate or loading zone; and an artifact on a loading zone's floor is the human
 * player's, who clears it into the box before a robot gets there (`humanPlayer.ts`).
 */
function nearestArtifact(world: World, r: RobotState): TutorialTarget | null {
  const d = driverSide(r.alliance);
  const zones = [loadZone('red'), loadZone('blue')];
  let best: Vec2 | null = null;
  let bestD = Infinity;
  for (const b of world.balls) {
    if (b.state.kind !== 'ground' || b.pos.x * d < 0) continue;
    if (zones.some((z) => b.pos.x > z.x0 && b.pos.x < z.x1 && b.pos.y > z.y0 && b.pos.y < z.y1)) continue;
    const dist = hyp(b.pos.x - r.pos.x, b.pos.y - r.pos.y);
    if (dist < bestD) {
      bestD = dist;
      best = b.pos;
    }
  }
  return best ? { kind: 'spot', x: best.x, y: best.y, r: 5, label: 'Artifact' } : null;
}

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
  // this is called from faces +y in the blue frame, so the offset is along y and mirrors with it,
  // and the robot's LEFT (`lateral`, an import's mouth centre) is −x.
  ball.pos = { x: r.pos.x - lateral, y: r.pos.y + ahead };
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
  // Staged on the audience half, below both diagonals, so the robot is NOT in a launch zone —
  // which the spawn anchors all are (they sit in the goal corner by design, and a step staged
  // there would already be complete), and clear of the spike marks at x ≥ 40: at x = 34 a corner of
  // the chassis sat on one and the solve shoved it a third of an inch on tick 1. The preload stays
  // in the hopper for the step after.
  {
    id: 'drive',
    title: 'Drive into a launch zone',
    touchCue: 'sticks',
    hint: (c) => say`${driveHint(c)}. Shoot only from a launch zone.`,
    why: 'Launching is only legal from inside a launch zone.',
    stage: (w, id) => place(w, id, 28, -20, Math.PI / 2),
    target: (w, id) => {
      const r = me(w, id);
      if (!r) return null;
      const p = own(r, LAUNCH_SPOT.x, LAUNCH_SPOT.y);
      return { kind: 'spot', x: p.x, y: p.y, r: 10, label: 'Launch zone' };
    },
    done: (w, id) => {
      const r = me(w, id);
      return !!r && robotInLaunchZone(r);
    },
    settleS: 0.25,
    nudgeS: 40,
  },

  // ── 2. SCORE ────────────────────────────────────────────────────────────────
  // Well inside the big launch triangle (the old pose at y = 12 had only a corner of an 18 in chassis
  // in it, and a smaller robot none), facing the far wall, with the preload intact. The turret tracks
  // on its own (Aim Assist is always on, `docs/area/ui.md`), so what is being taught is the RANGE
  // and the zone, not the aim. The marker is the goal itself while there is something to launch
  // from a legal place, and otherwise whatever is missing: the zone, or an artifact.
  {
    id: 'score',
    title: 'Score in your goal',
    touchCue: 'shoot',
    continues: true,
    hint: (c) => say`${holdControl(c, 'fire', 'fire', true)}. The turret aims for you.`,
    why: 'A classified artifact scores 3. One that overflows scores 1.',
    stage: (w, id) => place(w, id, 28, 30, Math.PI / 2),
    target: (w, id) => {
      const r = me(w, id);
      if (!r) return null;
      // an empty hopper sends the player for more, but not while a shot is still on its way in:
      // three launches leave in a second and the first is classified a second after that
      if (r.hopper.length === 0) return inbound(w) ? goalTarget(r) : nearestArtifact(w, r);
      if (!robotInLaunchZone(r)) {
        const p = own(r, LAUNCH_SPOT.x, LAUNCH_SPOT.y);
        return { kind: 'spot', x: p.x, y: p.y, r: 10, label: 'Launch zone' };
      }
      return goalTarget(r);
    },
    coach: (w, id, c) => {
      const r = me(w, id);
      if (!r) return null;
      if (r.hopper.length === 0) return inbound(w) ? null : intakeHint(c, 'Out of artifacts. Drive over more');
      if (!robotInLaunchZone(r)) return ['Drive back into the launch zone, then shoot.'];
      return null;
    },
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
  // player left in it; on its own stage all three preloads are laid out in a line ahead.
  {
    id: 'intake',
    // a robot with NO intake is loaded by hand instead (the step below)
    applies: (spec) => spec.intake !== 'none',
    title: 'Pick up 3 artifacts',
    touchCue: 'intake',
    continues: true,
    hint: (c) => intakeHint(c, 'Drive over the artifacts', 'The hopper holds 3.'),
    why: 'Your robot is full. It may hold 3 artifacts, never more.',
    stage: (w, id) => {
      place(w, id, 28, -20, Math.PI / 2);
      const r = me(w, id);
      if (!r) return;
      // 14 in clears every standard chassis; an IMPORT's front is its hull's, up to 18 in long and
      // off-centre, so the first is dropped a radius and 2 in past that, in line with its mouth
      const first = r.spec.imported ? footprintExtents(r.spec).front + BALL_RADIUS + 2 : 14;
      const lateral = r.spec.imported ? decodeImportMouth(r.spec).yc : 0;
      for (let k = 0; k < PRELOAD; k++) dropOneAhead(w, r, first + k * DROP_PITCH, lateral);
    },
    target: (w, id) => {
      const r = me(w, id);
      return r ? nearestArtifact(w, r) : null;
    },
    progress: (w, id) => ({ have: Math.min(PRELOAD, me(w, id)?.hopper.length ?? 0), need: PRELOAD }),
    done: (w, id) => {
      const r = me(w, id);
      return !!r && r.hopper.length >= PRELOAD;
    },
  },

  // ── 3. LOAD (a robot with NO intake) ────────────────────────────────────────
  // The kit robot has no intake: the human player drops artifacts into it while any part of it is
  // in its LOADING ZONE (G432). On its own stage one preload goes onto the zone's floor, and the
  // robot is staged a short drive out along the audience wall, facing the zone and clear of the
  // spike marks and the base, so the step is "drive in and wait for the human".
  {
    id: 'load',
    applies: (spec) => spec.intake === 'none',
    title: 'Get loaded by your human player',
    continues: true,
    hint: () => ['Stop in your loading zone. Your human player loads you there.'],
    why: 'Your robot is full. It may hold 3 artifacts, never more.',
    stage: (w, id) => {
      place(w, id, 34, -60, 0);
      const r = me(w, id);
      if (r) dropInLoadingZone(w, r);
    },
    target: (w, id) => {
      const r = me(w, id);
      return r ? zoneTarget(loadZone(r.alliance as Alliance), 'Loading zone') : null;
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
    hint: (c) => say`Get a wheel inside the marked square. ${control(c, 'park', 'park')} caps your speed.`,
    why: 'One wheel in base scores 5. All of them in scores 10.',
    stage: (w, id) => place(w, id, 22, 6, -Math.PI / 2),
    target: (w, id) => {
      const r = me(w, id);
      return r ? zoneTarget(baseZone(r.alliance as Alliance), 'Base') : null;
    },
    done: (w, id) => {
      const r = me(w, id);
      return !!r && wheelsIn(r, baseZone(r.alliance as Alliance)) > 0;
    },
    settleS: 0.4,
  },
];

export const DECODE_TUTORIAL: TutorialSpec = {
  game: 'decode',
  steps,
  recap: ['Classified artifact: 3 each', 'Overflow artifact: 1 each', 'One wheel in base: 5', 'Fully in base: 10'],
};

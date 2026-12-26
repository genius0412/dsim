import type { Artifact, RobotCommand, RobotState, Vec2, World } from '../../../types';
import { SIM_DT, PHYS_FRICTION, PHYS_WALL_FRICTION, GRAVITY, PHYS_SOLVER_ITERS, PHYS_ALLOWED_ERROR, simPatchAtLeast } from '../../../config';
import { updateRobot } from '../../../sim/robot';
import { robotsEnabled } from '../../../sim/match';
import { chassisInertia } from '../../../sim/robot';
import { shoveMass } from '../../../sim/drivetrain';
import { robotExtents, robotHullWorld, squareUpTurnsWalls } from '../../../sim/physics';
import { polySatGap, rotatedPolyBounds } from '../../../sim/imported';
import { dcos, dsin } from '../../../math';
import { spinStep } from '../../../sim/sandbox';
import {
  BB3_CCD_SPEED,
  BB3_CHASSIS_TOP_Z,
  BB3_CONTACT_FREQ,
  BB_HALF_X,
  BB_HALF_Y,
  BB_POLLEN_R,
  PREDICT_ELEMENT_KEEP_SPEED,
  PREDICT_ELEMENT_RADIUS,
  PREDICT_MAX_TICKS,
  bbHeightNow,
} from '../config';
import { bbStageKey } from '../intakeStage';
import { bbRampSettled } from '../robot';
import { rapier3d, type Rapier3d } from './engine';
import {
  buildHiveTray3d,
  trayOuterSkin,
  buildStatics3d,
  chassisBoxDesc,
  chassisMechDesc,
  chassis3dMechShapes,
  chassis3dPocketShapes,
  chassis3dShapes,
  import3dShapes,
  chassis3dReachShapes,
  clearChassis3dColliders,
  skirtColliderDesc,
  swapChassis3dReachColliders,
  reshapeSlots,
  stageSlots,
  type Slot,
  elementMass,
  reachColliderDesc,
  tileGroups,
  ELEMENT_FRICTION,
  ELEMENT_RESTITUTION,
  ELEMENT_ROLL_DAMP,
  GROUP_ELEMENT,
  GROUP_POCKET,
} from './bodies';
import { hiveTiltAngle } from './hive3d';
import { hyp3, QUAT_IDENTITY, round4, tiltQuatX, yawQuat, yawOfQuat } from './math3';
import { GROUP_CHASSIS, GROUP_NECTAR } from './groups';

/**
 * BIOBUZZ 3D — CLIENT-SIDE PREDICTION WORLDS (Day 2, `docs/biobuzz/plan-3d.md` §5).
 *
 * A networked client renders its own robot from inputs it has not had acknowledged yet, and then
 * RECONCILES: when the authoritative snapshot arrives it adopts that world and re-steps every
 * input newer than the snapshot's tick. `src/game.ts` does that today by replaying the WHOLE
 * game step, which is the honest thing for a 2D-physics room and much too expensive for a 3D
 * one — 56 spheres, four chassis and a hive, forty times, inside one frame.
 *
 * So this file offers two cheaper worlds that answer the ONE question a reconcile actually asks:
 * **where is MY robot after re-stepping these inputs?**
 *
 *  · **LIGHT** — the shared drive model and the walls, plus the other robots on their held
 *    commands with a footprint push-out between them (`separateLight`). No wasm, no elements. Exact on open floor, which is where a driver spends the match; the server
 *    corrects the moment they touch something.
 *  · **FULL** — a small persistent Rapier 3D world re-seated from each snapshot: the statics, the
 *    trays at their snapshot angle, the other robots dynamic on their held commands, the
 *    elements within `PREDICT_ELEMENT_RADIUS` plus every MOVING one dynamic, and the local robot
 *    dynamic. Right through a push, at the cost of the physics chunk and ~15 bodies.
 *
 * ── THE CONTRACT (`Predictor`) ──────────────────────────────────────────────────────────────
 * `reset(authoritativeWorld, serverTick)` adopts a snapshot; `step(cmd)` re-steps ONE buffered
 * input and returns the local robot's predicted pose; `dispose()` frees the wasm world. Lane C
 * calls `reset` once per snapshot and `step` once per buffered input, and feeds the final pose
 * into `game.ts`'s existing `localSmooth` offset — the correction machinery does not change at
 * all, only what computes the pose it is correcting against.
 *
 * ⚠️ **NEITHER PREDICTOR IS AUTHORITATIVE AND NEITHER TRIES TO BE.** They never write to the
 * world they were reset from, they never run gameplay (no capture, no launch, no scoring, no
 * penalties), and they may be WRONG — that is what reconciliation is for. Everything they omit
 * is omitted in the direction of "the server will correct it", never "the client decides".
 *
 * ⚠️ **AND NEITHER MAY BE THE SERVER'S STEP.** `step3d` stays the one authority; nothing here is
 * imported by `step3d.ts` and nothing here is reachable from the server.
 */

/** the local robot's pose after a re-step — everything `game.ts` needs to place it and to
 * compute its own smoothing offset. */
export interface PredictedPose {
  pos: Vec2;
  vel: Vec2;
  heading: number;
  angVel: number;
  z: number;
  vz: number;
}

/** one predicted REMOTE robot's pose (`Predictor.robots`). */
export interface PredictedRobot {
  id: number;
  x: number;
  y: number;
  heading: number;
}

/** one predicted element, in the SAME frame `Artifact` uses: `z` is the sphere's BOTTOM. */
export interface PredictedElement {
  id: number;
  x: number;
  y: number;
  z: number;
}

export interface Predictor {
  /** `'light'` or `'full'` — what the Prediction setting names it by. */
  readonly kind: 'light' | 'full';
  /** the server tick this predictor was last reset to. */
  readonly tick: number;
  /**
   * THE ELEMENTS THIS PREDICTOR IS CARRYING, at its current tick — `null` when it carries none
   * (LIGHT always; FULL before its first reset).
   *
   * ⚠️ **THIS IS A RENDER READ, NOT A SIM ONE.** The FULL predictor has always pushed the near
   * elements with the predicted chassis and then thrown the answer away, which is what made a
   * pushed POLLEN the most visible netcode artifact in the game: `displayWorld` drew the local
   * robot from the prediction (≈ the newest server tick) and the ball it was shoving from the
   * INTERPOLATION (`INTERP_DELAY_TICKS` behind it), so the two were ~6 ticks out of step inside
   * one frame — measured at 8.4 in of a POLLEN drawn INSIDE the chassis that was pushing it, at
   * every RTT including zero. Nothing here is authoritative and nothing here reaches `World`;
   * the server still owns every element's real position and corrects it on the next snapshot.
   */
  elements(): PredictedElement[] | null;
  /** adopt an authoritative snapshot. Cheap for LIGHT (one pose copy); for FULL this is where
   * the bodies are re-seated and the near-element set is rebuilt. */
  reset(world: World, serverTick: number): void;
  /**
   * re-step ONE buffered input and return the local robot's predicted pose. `others` is each
   * REMOTE robot's held command — the one the server last said it ran (`snapshot.cmds`), which is
   * the same guess a 2D room steps its remote robots on. A remote with no entry gets ZERO.
   */
  step(cmd: RobotCommand, others?: ReadonlyMap<number, RobotCommand>): PredictedPose;
  /**
   * THE OTHER ROBOTS at this predictor's current tick — `null` when it carries none (LIGHT). A
   * RENDER read, like `elements()`: `displayWorld` draws a remote robot next to the local one from
   * here, so the two are the same moment (`src/net/contactDraw.ts`).
   */
  robots(): PredictedRobot[] | null;
  /** free any wasm world. Idempotent; a disposed predictor must not be stepped again. */
  dispose(): void;
}

/** the pose out of a `RobotState`, rounded the way the readback rounds — so a predicted pose and
 * an authoritative one are comparable without a tolerance argument about representation. */
function poseOf(r: RobotState): PredictedPose {
  return {
    pos: { x: round4(r.pos.x), y: round4(r.pos.y) },
    vel: { x: round4(r.vel.x), y: round4(r.vel.y) },
    heading: round4(r.heading),
    angVel: round4(r.angVel),
    z: round4(r.z ?? 0),
    vz: round4(r.vz ?? 0),
  };
}

/** what `step3d` stage 1 hands a DISABLED robot. */
const ZERO_CMD: RobotCommand = {
  driveX: 0,
  driveY: 0,
  rotate: 0,
  leftDrive: 0,
  rightDrive: 0,
  intake: false,
  fire: false,
};

/**
 * THE COMMAND AS THE AUTHORITY WOULD APPLY IT. `step3d` zeroes every command while the robots are
 * disabled (pre-match, the auto→teleop transition, after the buzzer); a predictor that re-stepped
 * the raw stick anyway drove the local robot a few inches ON SCREEN ONLY, every frame, until the
 * next snapshot pulled it back (owner, 2026-09-20: "in a server-required game, the robot can move
 * slightly VISUALLY"). The phase read is the scratch world's, which is the last snapshot's — a
 * predicted 3D room never advances its own match clock — so the local robot wakes one snapshot
 * after the server enables it rather than a round trip before.
 */
const liveCmd = (w: World, cmd: RobotCommand): RobotCommand => (robotsEnabled(w) ? cmd : ZERO_CMD);

/**
 * A SCRATCH WORLD holding one robot.
 *
 * `updateRobot` takes a `World` (it reads the match phase and the robot-robot contact list), so a
 * predictor that re-steps the shared drive model needs one — but it must not be the real world,
 * because a predictor that mutated the world it was reset from would be writing client opinion
 * into the state the server owns. This is a SHALLOW clone with its own robot array, its own
 * empty `balls` and its own empty `rrContacts`; everything else is shared by reference and never
 * written.
 */
function scratchWorld(from: World, local: RobotState, others: RobotState[] = []): World {
  return { ...from, robots: [local, ...others], balls: [], rrContacts: [] } as World;
}

/** a deep-enough copy of one robot: every field the drive model writes gets its own object, the
 * rest rides by reference (`spec` is frozen-by-convention and never mutated by a step). */
function cloneRobot(r: RobotState): RobotState {
  return {
    ...r,
    pos: { x: r.pos.x, y: r.pos.y },
    vel: { x: r.vel.x, y: r.vel.y },
    hopper: [...r.hopper],
  };
}

/**
 * THE ANALYTIC WALL CLAMP the LIGHT predictor needs and the FULL one does not.
 *
 * In the real 3D solve the perimeter is four cuboid colliders, so a robot simply cannot leave the
 * field. LIGHT has no colliders at all, and a 40-tick re-step at 82 in/s covers 55 in — enough to
 * put a robot through the wall and leave the correction larger than `SMOOTH_MAX_DIST`, which
 * SNAPS instead of smoothing. So the footprint is clamped inside the perimeter by hand, using
 * `robotExtents` (the intake-reach footprint the 2D solve and the 3D collider both use), and the
 * velocity into the wall is zeroed so the next tick does not push straight back into it.
 */
function clampToField(r: RobotState): void {
  const c = dcos(r.heading);
  const s = dsin(r.heading);
  /**
   * AN IMPORT: its HULL turned to the heading. `robotExtents` is the hull's box with a SYMMETRIC
   * `half` (the larger flank both ways), and the origin is the wheelbase centre, not the box's
   * middle — so an asymmetric import strafed into a wall was held 5 in off it, the larger flank's
   * worth, and corrected on every snapshot (integration review 2026-10-02).
   */
  if (r.spec.imported) {
    const b = rotatedPolyBounds(r.spec.imported.hull, c, s);
    if (r.pos.x + b.maxX > BB_HALF_X) {
      r.pos.x = BB_HALF_X - b.maxX;
      if (r.vel.x > 0) r.vel.x = 0;
    } else if (r.pos.x + b.minX < -BB_HALF_X) {
      r.pos.x = -BB_HALF_X - b.minX;
      if (r.vel.x < 0) r.vel.x = 0;
    }
    if (r.pos.y + b.maxY > BB_HALF_Y) {
      r.pos.y = BB_HALF_Y - b.maxY;
      if (r.vel.y > 0) r.vel.y = 0;
    } else if (r.pos.y + b.minY < -BB_HALF_Y) {
      r.pos.y = -BB_HALF_Y - b.minY;
      if (r.vel.y < 0) r.vel.y = 0;
    }
    return;
  }
  const fe = robotExtents(r);
  // the footprint's half-extents projected onto the world axes: a box `front`/`rear` long and
  // `half` wide, rotated by the heading. `forward` is the offset of its centre from the origin.
  const hx = (fe.front + fe.rear) / 2;
  const forward = (fe.front - fe.rear) / 2;
  const cx = r.pos.x + forward * c;
  const cy = r.pos.y + forward * s;
  const spanX = Math.abs(hx * c) + Math.abs(fe.half * s);
  const spanY = Math.abs(hx * s) + Math.abs(fe.half * c);
  const limX = BB_HALF_X - spanX;
  const limY = BB_HALF_Y - spanY;
  if (cx > limX) {
    r.pos.x -= cx - limX;
    if (r.vel.x > 0) r.vel.x = 0;
  } else if (cx < -limX) {
    r.pos.x += -limX - cx;
    if (r.vel.x < 0) r.vel.x = 0;
  }
  if (cy > limY) {
    r.pos.y -= cy - limY;
    if (r.vel.y > 0) r.vel.y = 0;
  } else if (cy < -limY) {
    r.pos.y += -limY - cy;
    if (r.vel.y < 0) r.vel.y = 0;
  }
}

/** one robot, one tick of the Light model: the drive wrench integrated by hand (see LIGHT). */
function integrateLight(scratch: World, r: RobotState, cmd: RobotCommand): void {
  const wr = updateRobot(scratch, r, liveCmd(scratch, cmd), SIM_DT);
  const m = shoveMass(r.spec, r.butterflyTank, r.powerDraw);
  const inertia = chassisInertia(m, r.spec);
  r.vel.x += (wr.fx / m) * SIM_DT;
  r.vel.y += (wr.fy / m) * SIM_DT;
  r.angVel += (wr.tau / inertia) * SIM_DT;
  r.pos.x += r.vel.x * SIM_DT;
  r.pos.y += r.vel.y * SIM_DT;
  r.heading += r.angVel * SIM_DT;
}

/** the `robotExtents` footprint as a centre, two unit axes and two half-extents */
function footprint(r: RobotState): { cx: number; cy: number; ux: number; uy: number; hx: number; hy: number } {
  const fe = robotExtents(r);
  const c = dcos(r.heading);
  const sn = dsin(r.heading);
  const forward = (fe.front - fe.rear) / 2;
  return { cx: r.pos.x + forward * c, cy: r.pos.y + forward * sn, ux: c, uy: sn, hx: (fe.front + fe.rear) / 2, hy: fe.half };
}

/**
 * TWO ROBOTS' FOOTPRINTS PUSHED APART, split by mass, and their closing speed along the contact
 * normal removed (perfectly inelastic, momentum kept). LIGHT has no solver; without this it drove
 * the local robot straight through a remote one, and once the prediction ran a round trip ahead
 * that drew one chassis ~10 in inside the other. Separating-axis on the four footprint axes; the
 * shallowest one is the normal.
 */
function separateLight(a: RobotState, b: RobotState): void {
  let best = Infinity;
  let nx = 0;
  let ny = 0;
  if (a.spec.imported || b.spec.imported) {
    // a pair with an IMPORT: the two FOOTPRINT POLYGONS (the hull, or a standard robot's
    // rectangle), every edge direction of both — the shared SAT the 2D contact fouls use. The
    // centred box below is wrong for a hull whose origin is not its middle.
    const sat = polySatGap(robotHullWorld(a), robotHullWorld(b));
    if (sat.gap >= 0) return; // separated (or just touching): nothing to push
    best = -sat.gap;
    nx = -sat.nx; // `polySatGap`'s normal points from a to b; this one from B to A
    ny = -sat.ny;
  } else {
    const A = footprint(a);
    const B = footprint(b);
    const dx = A.cx - B.cx;
    const dy = A.cy - B.cy;
    for (const [ax, ay] of [[A.ux, A.uy], [-A.uy, A.ux], [B.ux, B.uy], [-B.uy, B.ux]]) {
      const ra = A.hx * Math.abs(A.ux * ax + A.uy * ay) + A.hy * Math.abs(-A.uy * ax + A.ux * ay);
      const rb = B.hx * Math.abs(B.ux * ax + B.uy * ay) + B.hy * Math.abs(-B.uy * ax + B.ux * ay);
      const d = dx * ax + dy * ay;
      const overlap = ra + rb - Math.abs(d);
      if (overlap <= 0) return; // a separating axis: not touching
      if (overlap < best) {
        best = overlap;
        const sgn = d >= 0 ? 1 : -1; // the normal points from B to A
        nx = ax * sgn;
        ny = ay * sgn;
      }
    }
  }
  const ma = shoveMass(a.spec, a.butterflyTank, a.powerDraw);
  const mb = shoveMass(b.spec, b.butterflyTank, b.powerDraw);
  const wa = mb / (ma + mb);
  const wb = ma / (ma + mb);
  a.pos.x += nx * best * wa;
  a.pos.y += ny * best * wa;
  b.pos.x -= nx * best * wb;
  b.pos.y -= ny * best * wb;
  const vn = (a.vel.x - b.vel.x) * nx + (a.vel.y - b.vel.y) * ny;
  if (vn < 0) {
    const j = -vn / (1 / ma + 1 / mb);
    a.vel.x += (j / ma) * nx;
    a.vel.y += (j / ma) * ny;
    b.vel.x -= (j / mb) * nx;
    b.vel.y -= (j / mb) * ny;
  }
}

/**
 * LIGHT — the shared drive model, integrated, plus the walls.
 *
 * `updateRobot` returns a WRENCH (a force and a yaw torque), because in both real pipelines a
 * solver is what turns it into motion. Here the integration is done by hand, and it is the same
 * integration Rapier does for a body with no contacts and no damping: `v += F/m·dt`,
 * `p += v·dt`, `ω += τ/I·dt`, `θ += ω·dt`, with the SAME mass and inertia `engine.ts` hands the
 * real body (`shoveMass`, `chassisInertia`). So on open floor Light is not an approximation of
 * the 3D solve — it IS the 3D solve, with the parts that only matter in contact left out.
 *
 * The wall square-up is worked out on the pose the tick starts from and added after the
 * integration, which is what `step3d` stage 6b's extra yaw rate comes to with no contacts in the
 * way, so a robot driving along a wall gets the same contact torque the real pipeline gives it.
 */
export function createLightPredictor(world: World, localRobotId: number): Predictor {
  let local: RobotState | null = null;
  let scratch: World | null = null;
  let tick = 0;
  /** the other robots, on their held commands — see `separateLight` for why LIGHT carries them */
  const remotes = new Map<number, RobotState>();

  const self: Predictor = {
    kind: 'light',
    get tick() {
      return tick;
    },
    // LIGHT has no elements at all — the shared drive model and the walls, nothing else. `null`
    // rather than an empty list, so a caller can tell "I carry none" from "none are near".
    elements: () => null,
    robots(): PredictedRobot[] | null {
      if (remotes.size === 0) return null;
      const out: PredictedRobot[] = [];
      for (const r of remotes.values()) out.push({ id: r.id, x: r.pos.x, y: r.pos.y, heading: r.heading });
      return out;
    },
    reset(w: World, serverTick: number): void {
      const src = w.robots.find((r) => r.id === localRobotId);
      local = src ? cloneRobot(src) : null;
      remotes.clear();
      for (const r of w.robots) if (r.id !== localRobotId) remotes.set(r.id, cloneRobot(r));
      scratch = local ? scratchWorld(w, local, [...remotes.values()]) : null;
      tick = serverTick;
    },
    step(cmd: RobotCommand, otherCmds?: ReadonlyMap<number, RobotCommand>): PredictedPose {
      if (!local || !scratch) return { pos: { x: 0, y: 0 }, vel: { x: 0, y: 0 }, heading: 0, angVel: 0, z: 0, vz: 0 };
      const preVels = new Map<number, Vec2>([[local.id, { x: local.vel.x, y: local.vel.y }]]);
      for (const r of remotes.values()) preVels.set(r.id, { x: r.vel.x, y: r.vel.y });
      const turns = squareUpTurnsWalls(scratch, preVels, BB_HALF_X, BB_HALF_Y);
      integrateLight(scratch, local, cmd);
      for (const r of remotes.values()) integrateLight(scratch, r, otherCmds?.get(r.id) ?? ZERO_CMD);
      for (const r of [local, ...remotes.values()]) {
        const t = turns.get(r.id);
        if (!t) continue;
        r.heading += t.dHeading;
        r.angVel += t.dAngVel;
      }
      for (const r of remotes.values()) separateLight(local, r);
      clampToField(local);
      for (const r of remotes.values()) {
        clampToField(r);
        r.pos.x = round4(r.pos.x);
        r.pos.y = round4(r.pos.y);
        r.heading = round4(r.heading);
        r.vel.x = round4(r.vel.x);
        r.vel.y = round4(r.vel.y);
        r.angVel = round4(r.angVel);
      }
      /**
       * ROUNDED EVERY TICK, the way the real pipeline's readback rounds — not just on the way
       * out. `step3d` writes `round4` into the JSON after every step, so the state the NEXT tick's
       * drive model reads is a rounded one; a predictor that carried full precision internally
       * would be re-stepping a slightly different history from the one it is predicting against,
       * and the difference compounds over a forty-tick window.
       */
      local.pos.x = round4(local.pos.x);
      local.pos.y = round4(local.pos.y);
      local.heading = round4(local.heading);
      local.vel.x = round4(local.vel.x);
      local.vel.y = round4(local.vel.y);
      local.angVel = round4(local.angVel);
      tick++;
      return poseOf(local);
    },
    dispose(): void {
      local = null;
      scratch = null;
      remotes.clear();
    },
  };
  // SEEDED, so a caller that creates one and steps it without waiting for a snapshot gets the
  // world it asked for rather than an empty predictor. Lane C's first `reset` overwrites it.
  self.reset(world, world.tick);
  return self;
}

/**
 * FULL — a small persistent Rapier 3D world, RE-SEATED from each snapshot.
 *
 * ⚠️ **PERSISTENT, NOT REBUILT.** The plan says "rebuilds a small 3D world per reconcile", and
 * what is rebuilt per reconcile is its CONTENT: every body is re-seated and the near-element set
 * is replaced. The world object and its ~80 STATIC colliders (the perimeter, the floor, the hive
 * frames, the flower supports and the twelve ring-plate trimeshes) are built ONCE, at creation,
 * because building them is most of the cost and none of it changes between snapshots. A literal
 * per-reconcile rebuild would spend the whole budget on geometry that is identical every time.
 *
 * What the world carries, and what each omission costs:
 *  · **statics** — the field. Not optional: a prediction that can drive through a wall produces
 *    a correction bigger than `SMOOTH_MAX_DIST`, which snaps.
 *  · **the two hive TRAYS**, KINEMATIC at the snapshot's own `hives[a].angle`. Kinematic because
 *    a client has no business predicting a TIP — the server decides that, and a tray the client
 *    swung independently would fight every snapshot.
 *  · **the other ROBOTS**, DYNAMIC, each driven on its HELD command through the same drive model
 *    and wrench the local robot uses. They used to be KINEMATIC at the snapshot pose — "holding
 *    it still is the only honest guess" — which was harmless while the client's clock sat on the
 *    server's. Once the prediction runs a round trip AHEAD (`src/net/leadControl.ts`), a frozen
 *    opponent is an immovable wall a full round trip out of date: intercepting a moving robot,
 *    the local robot's correction went p95 0.6 → 2.8 in and its drawn error 0.6 → 5.4 in (66 ms).
 *    The held command is the guess a 2D room has always made (`GameController.cmdMap`), and a
 *    DYNAMIC body is the authority's own model of a robot, so a shove resolves at both masses
 *    instead of against infinite mass.
 *  · **ELEMENTS within `PREDICT_ELEMENT_RADIUS`**, dynamic, **and every MOVING element wherever it
 *    is** — a far one cannot reach the robot inside the window, but it is DRAWN from here, and
 *    drawn from the interpolation it sat a round trip plus `INTERP_DELAY_TICKS` behind the local
 *    robot (see the carried-set loop in `reset`).
 */
export function createFullPredictor(world: World, localRobotId: number): Predictor {
  const RAPIER = rapier3d();
  const world3d = new RAPIER.World({ x: 0, y: 0, z: -GRAVITY });
  world3d.integrationParameters.lengthUnit = 10;
  world3d.integrationParameters.numSolverIterations = PHYS_SOLVER_ITERS;
  // ⚠️ THE SAME FOUR PARAMETERS AS THE AUTHORITATIVE WORLD (`engineImpl.ts`'s `buildEngine`),
  // and `contact_natural_frequency` is BIOBUZZ's own `BB3_CONTACT_FREQ`, not the shared
  // `PHYS_CONTACT_FREQ` the robot solve uses -- see that function's comment for why the 3D
  // world needs a stiffer contact than DECODE's chassis shove does. This block is HAND-COPIED,
  // so moving one and not the other predicts contacts at a different stiffness from the
  // authority and reconciles with a snap on every landed shot; the SIM3D lane asserts the two
  // worlds agree rather than trusting the copy.
  world3d.integrationParameters.contact_natural_frequency = BB3_CONTACT_FREQ;
  world3d.integrationParameters.normalizedAllowedLinearError = PHYS_ALLOWED_ERROR;
  buildStatics3d(RAPIER, world3d, PHYS_WALL_FRICTION, simPatchAtLeast(world, 7));
  // the trays are KINEMATIC here whatever `BB3_HIVE_DYNAMIC` says — see the header.
  const trays = {
    red: buildKinematicTray(RAPIER, world3d, 'red', trayOuterSkin(world)),
    blue: buildKinematicTray(RAPIER, world3d, 'blue', trayOuterSkin(world)),
  };

  let localBody: InstanceType<Rapier3d['RigidBody']> | null = null;
  let local: RobotState | null = null;
  let scratch: World | null = null;
  /** the height each chassis collider was actually BUILT to — `Engine3d.robotHeights`' job, done
   * here for the predictor's own world. READBACK subtracts the same half-height the build added,
   * so recomputing it instead of recording it is how a robot's z jumps on the deploy tick. */
  let localHeight = 0;
  const otherHeights = new Map<number, number>();
  /** the RAMP-READY state each chassis was last built with — `Engine3d.robotRampReady`'s twin
   * here, so a predicted wall/flower contact with a deployed ramp matches the authority's
   * collider set at the same settle edge (`bbRampSettled`) rather than one tick's worth of
   * "the server has a crossbar there and I don't". */
  let localRampReady = false;
  const otherRampReady = new Map<number, boolean>();
  /** where each robot's intake mouths were when it was last fitted (`bbStageKey`), local and others. A mouth is
   *  never let down here: only the authority knows whether there is room */
  const stages = new Map<number, string>();
  const others = new Map<number, InstanceType<Rapier3d['RigidBody']>>();
  /** each remote robot's own copy, stepped by the drive model exactly like `local` */
  const remotes = new Map<number, RobotState>();
  /** the near elements, plus the RADIUS each body was built with — the readback subtracts it to
   *  get back to `Artifact.z` (the sphere's BOTTOM), the same way the chassis readback subtracts
   *  the half-height it added. */
  const elements = new Map<number, { body: InstanceType<Rapier3d['RigidBody']>; r: number; spin: number }>();
  let tick = 0;
  let disposed = false;

  function clearElements(): void {
    for (const e of elements.values()) world3d.removeRigidBody(e.body);
    elements.clear();
  }

  const self: Predictor = {
    kind: 'full',
    get tick() {
      return tick;
    },
    /**
     * READ LAZILY, ONCE PER FRAME — not accumulated per `step`. A reconcile re-steps up to
     * `PREDICT_MAX_TICKS` times and only the LAST pose is ever drawn, so reading inside `step`
     * would do forty times the work for one answer. See the interface's own note for what this
     * is for and what it deliberately is not.
     */
    elements(): PredictedElement[] | null {
      if (disposed || elements.size === 0) return null;
      const out: PredictedElement[] = [];
      for (const [id, e] of elements) {
        const t = e.body.translation();
        out.push({ id, x: round4(t.x), y: round4(t.y), z: round4(t.z - e.r) });
      }
      return out;
    },
    robots(): PredictedRobot[] | null {
      if (disposed || remotes.size === 0) return null;
      const out: PredictedRobot[] = [];
      for (const r of remotes.values()) out.push({ id: r.id, x: r.pos.x, y: r.pos.y, heading: r.heading });
      return out;
    },
    reset(w: World, serverTick: number): void {
      if (disposed) return;
      tick = serverTick;
      const src = w.robots.find((r) => r.id === localRobotId);
      local = src ? cloneRobot(src) : null;
      remotes.clear();
      for (const r of w.robots) if (r.id !== localRobotId) remotes.set(r.id, cloneRobot(r));
      scratch = local ? scratchWorld(w, local, [...remotes.values()]) : null;

      for (const a of ['red', 'blue'] as const) {
        trays[a].setNextKinematicRotation(tiltQuatX(hiveTiltAngle(w, a)));
      }

      // the LOCAL robot: created once, RE-FITTED across the deploy edge (and the ramp-settle
      // edge, now), re-seated every reset.
      if (local) {
        const h = bbHeightNow(w, local.spec);
        const ramp = bbRampSettled(local, w.time);
        const stage = bbStageKey(local, w.time);
        if (!localBody) {
          localBody = makeRobotBody(RAPIER, world3d, local, true, h, ramp, stage);
          localHeight = h;
          localRampReady = ramp;
        } else {
          const fit = refitRobotBody(RAPIER, world3d, localBody, local, localHeight, h, localRampReady, ramp, stages.get(local.id) ?? '', stage);
          localHeight = fit.height;
          localRampReady = fit.ramp;
        }
        stages.set(local.id, stage);
        seatRobot(localBody, local, localHeight);
      }
      // the others: DYNAMIC (see the header), created on first sight, re-fitted and re-seated
      // every reset.
      for (const r of remotes.values()) {
        const h = bbHeightNow(w, r.spec);
        const ramp = bbRampSettled(r, w.time);
        const stage = bbStageKey(r, w.time);
        let body = others.get(r.id);
        if (!body) {
          body = makeRobotBody(RAPIER, world3d, r, true, h, ramp, stage);
          others.set(r.id, body);
          otherRampReady.set(r.id, ramp);
        } else {
          const fit = refitRobotBody(RAPIER, world3d, body, r, otherHeights.get(r.id) ?? h, h, otherRampReady.get(r.id) ?? false, ramp, stages.get(r.id) ?? '', stage);
          otherRampReady.set(r.id, fit.ramp);
        }
        otherHeights.set(r.id, h);
        stages.set(r.id, stage);
        seatRobot(body, r, h);
      }

      // the carried elements: replaced outright. Fifteen-ish bodies is cheaper to rebuild than to
      // diff, and a diff would have to answer "did this id leave the set" anyway.
      // ⚠️ EVERY MOVING ELEMENT IS CARRIED, WHEREVER IT IS — not only the near ones. A far element
      // is drawn from the INTERPOLATION, and once the prediction runs a round trip ahead
      // (`src/net/leadControl.ts`) that clock is the lead plus `INTERP_DELAY_TICKS` behind the
      // local robot: measured through a real `Room` at 66 ms, a moving element was drawn a median
      // 13 ticks (≈220 ms) and 4–10 in behind where it was at the local robot's moment (owner,
      // 2026-09-27: "balls in server-required games are all very laggy and behind"). A resting
      // far element does not move, so the clock it is drawn at cannot show; it stays interpolated.
      clearElements();
      if (local) {
        const r2 = PREDICT_ELEMENT_RADIUS * PREDICT_ELEMENT_RADIUS;
        const keep2 = PREDICT_ELEMENT_KEEP_SPEED * PREDICT_ELEMENT_KEEP_SPEED;
        for (const b of w.balls) {
          if (b.state.kind === 'held' || b.state.kind === 'stock') continue;
          const dx = b.pos.x - local.pos.x;
          const dy = b.pos.y - local.pos.y;
          const moving = b.vel.x * b.vel.x + b.vel.y * b.vel.y + b.vz * b.vz > keep2;
          if (dx * dx + dy * dy > r2 && !moving) continue;
          /**
           * ⚠️ A STRUCTURE-SEATED ELEMENT IS KINEMATIC, FOR THE REASON THE TRAYS AND THE REMOTE
           * ROBOTS ARE — and it used to be DYNAMIC, which put every one of them in FREE FALL.
           *
           * An `element` tag means the AUTHORITY is holding it: latched in a HIVE cell or seated
           * in a FLOWER's bore. What holds it there is the server's own derived structure, not a
           * contact this world reproduces — nothing here catches a hive cell's element — so a
           * dynamic body dropped at the snapshot pose simply fell for the whole replay window.
           * MEASURED against a settled match world, six hive-seated elements, 100 consecutive
           * reconciles at a 6-tick window: the predicted body sat **-1.76 in mean (-1.96 worst)**
           * under an authoritative z whose own range was **0.000**, which is ½gt² for the window
           * exactly — i.e. unsupported, every time.
           *
           * That is what the owner saw as elements "drooping downwards and teleporting back up"
           * inside the hive: the drooped pose reaches the screen whenever the drawn source is
           * the predictor, and the next snapshot puts it back. `drawPredictedElements`
           * (`game.ts`) already states the rule this restores — a seated element "is the
           * authority's derived structure rather than a free body the local chassis is about to
           * hit" — but it can only choose not to DRAW the prediction; it cannot stop the
           * predictor from making one, and `noteElementCorrection` accumulates the error into a
           * visual offset that is applied whether or not the draw used it.
           *
           * Kinematic rather than skipped, so the local chassis still feels a flower column as a
           * solid: the choice is the same one the header makes for a remote robot — hold it where
           * the authority last had it, because this client has no business predicting it.
           */
          const seated = b.state.kind === 'element';
          elements.set(b.id, { body: makeElementBody(RAPIER, world3d, b, seated), r: b.r ?? BB_POLLEN_R, spin: b.state.kind === 'flight' ? (b.state.spin ?? 0) : 0 });
        }
      }
    },
    step(cmd: RobotCommand, otherCmds?: ReadonlyMap<number, RobotCommand>): PredictedPose {
      if (disposed || !local || !scratch || !localBody) {
        return { pos: { x: 0, y: 0 }, vel: { x: 0, y: 0 }, heading: 0, angVel: 0, z: 0, vz: 0 };
      }
      const preVels = new Map<number, Vec2>([[local.id, { x: local.vel.x, y: local.vel.y }]]);
      // the remote robots first, on their HELD commands, through the same wrench path
      for (const r of remotes.values()) {
        const body = others.get(r.id);
        if (!body) continue;
        preVels.set(r.id, { x: r.vel.x, y: r.vel.y });
        const rw = updateRobot(scratch, r, liveCmd(scratch, otherCmds?.get(r.id) ?? ZERO_CMD), SIM_DT);
        const rm = shoveMass(r.spec, r.butterflyTank, r.powerDraw);
        const ri = chassisInertia(rm, r.spec);
        body.setAdditionalMassProperties(rm, { x: 0, y: 0, z: 0 }, { x: ri, y: ri, z: ri }, QUAT_IDENTITY, true);
        body.resetForces(true);
        body.resetTorques(true);
        if (rw.fx !== 0 || rw.fy !== 0) body.addForce({ x: rw.fx, y: rw.fy, z: 0 }, true);
        if (rw.tau !== 0) body.addTorque({ x: 0, y: 0, z: rw.tau }, true);
      }
      // the wall square-up as one solve's extra yaw rate, worked out on the pose this tick starts
      // from — `step3d` stage 6b, same reason
      const turns = squareUpTurnsWalls(scratch, preVels, BB_HALF_X, BB_HALF_Y);
      const wr = updateRobot(scratch, local, liveCmd(scratch, cmd), SIM_DT);
      const m = shoveMass(local.spec, local.butterflyTank, local.powerDraw);
      const inertia = chassisInertia(m, local.spec);
      localBody.setAdditionalMassProperties(
        m,
        { x: 0, y: 0, z: 0 },
        { x: inertia, y: inertia, z: inertia },
        QUAT_IDENTITY,
        true,
      );
      localBody.resetForces(true);
      localBody.resetTorques(true);
      if (wr.fx !== 0 || wr.fy !== 0) localBody.addForce({ x: wr.fx, y: wr.fy, z: 0 }, true);
      if (wr.tau !== 0) localBody.addTorque({ x: 0, y: 0, z: wr.tau }, true);
      const squareRate = new Map<number, number>();
      for (const [id, t] of turns) {
        const body = id === local.id ? localBody : others.get(id);
        if (!body) continue;
        const rate = t.dHeading / SIM_DT;
        body.setAngvel({ x: 0, y: 0, z: body.angvel().z + t.dAngVel + rate }, true);
        if (rate !== 0) squareRate.set(id, rate);
      }
      // a sandbox robot's shot curves here as it does on the authority (`step3d` stage 4b)
      for (const e of elements.values()) {
        if (!e.spin) continue;
        const ev = e.body.linvel();
        const flat = { x: ev.x, y: ev.y };
        const vz = spinStep(flat, ev.z, e.spin, SIM_DT);
        e.body.setLinvel({ x: flat.x, y: flat.y, z: vz }, true);
      }
      world3d.step();
      const t = localBody.translation();
      const v = localBody.linvel();
      const av = localBody.angvel();
      // the height the collider was BUILT to, not `robotHeightIn` — see `localHeight`.
      local.pos.x = round4(t.x);
      local.pos.y = round4(t.y);
      local.z = round4(t.z - localHeight / 2);
      local.heading = round4(yawOfQuat(localBody.rotation()));
      local.vel.x = round4(v.x);
      local.vel.y = round4(v.y);
      local.vz = round4(v.z);
      local.angVel = round4(av.z);
      for (const r of remotes.values()) {
        const body = others.get(r.id);
        if (!body) continue;
        const h = otherHeights.get(r.id) ?? 0;
        const rt = body.translation();
        const rv = body.linvel();
        r.pos.x = round4(rt.x);
        r.pos.y = round4(rt.y);
        r.z = round4(rt.z - h / 2);
        r.heading = round4(yawOfQuat(body.rotation()));
        r.vel.x = round4(rv.x);
        r.vel.y = round4(rv.y);
        r.vz = round4(rv.z);
        r.angVel = round4(body.angvel().z);
      }
      // the SAME stage 8a the real pipeline runs: the square-up's rate turned this tick's
      // chassis and is not spin. (`seatRobot` below puts the result on the bodies.)
      for (const r of [local, ...remotes.values()]) {
        const rate = squareRate.get(r.id);
        if (rate !== undefined) r.angVel = round4(r.angVel - rate);
      }
      seatRobot(localBody, local, localHeight);
      for (const r of remotes.values()) {
        const body = others.get(r.id);
        if (body) seatRobot(body, r, otherHeights.get(r.id) ?? 0);
      }
      tick++;
      return poseOf(local);
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      clearElements();
      world3d.free();
      localBody = null;
      local = null;
      scratch = null;
      others.clear();
      remotes.clear();
    },
  };
  self.reset(world, world.tick); // seeded, same reasoning as the LIGHT predictor's
  return self;
}

function buildKinematicTray(
  RAPIER: Rapier3d,
  world3d: InstanceType<Rapier3d['World']>,
  alliance: 'red' | 'blue',
  outerSkin: number | undefined,
): InstanceType<Rapier3d['RigidBody']> {
  // `buildHiveTray3d` honours `BB3_HIVE_DYNAMIC`; a prediction world always wants the kinematic
  // shape, so the dynamic branch's joint is simply discarded and the body driven by hand. That
  // is cheaper than a second collider builder and cannot drift from the real tray's geometry.
  const built = buildHiveTray3d(RAPIER, world3d, alliance, 0, outerSkin);
  return built.body;
}

/**
 * ⚠️ **SUPERSEDED 2026-09-24 FOR ANY CHASSIS WITH A MOUTH** — see `fitChassis`: it builds the
 * authority's compound now, because the cuboid lifted the robot over a wall row of POLLEN, and the
 * cost below no longer measures what it did. What follows is the record of the original trade.
 *
 * ⚠️ **THE PREDICTOR'S CHASSIS IS ONE `robotExtents` CUBOID, AND THAT IS A MEASURED TRADE, NOT
 * AN OVERSIGHT.** The authority solves a compound with an open intake mouth (`chassis3dShapes`,
 * `bodies.ts`); this predictor does not, so a predicted element can bounce off a mouth the real
 * one rolls into, and the reconcile corrects it. Giving the predictor the same compound was
 * tried on 2026-09-19 and costs what it looks like it would cost: the forty-tick reconcile went
 * from 3–6 ms to 9–11 ms with the compound on the LOCAL robot alone, and to 16–17 ms on all four
 * (dev box, best of five, alternated A/B against the tree without it). `PREDICT_FULL_BUDGET_MS`
 * is 8, Auto reads that probe, and it would have picked LIGHT on nearly every machine — the
 * fidelity fix would have switched Full prediction OFF. The mismatch is real, small (the
 * compound ends exactly where `robotExtents` ends, so walls, robots and the hive meet the same
 * surfaces; only the pocket differs) and cheaper to reconcile than to predict. If the budget or
 * the compound ever gets cheaper, `fitChassis` is the one place to change.
 *
 * What IS taken from the authority is the HEIGHT rule: `heightIn` comes from the CALLER, which
 * reads `bbHeightNow(world, spec)` — stowed before the match, deployed after — exactly as
 * `syncRobots` does, and the body is re-fitted across the deploy edge. It used to be
 * `robotHeightIn` (deployed, whatever the phase), so the predicted robot stood at the wrong
 * height for the whole of `pre` and its readback subtracted a half-height it had not added.
 *
 * ⚠️ **THE ARCHETYPE REACH HARDWARE IS NOT PART OF THAT TRADE, AND IS ADDED ANYWAY** (owner,
 * 2026-09-20: "It should be a collider."). It is not the mouth-pocket compound this note is
 * about — it is a handful of SMALL shapes (`chassis3dReachShapes`: two cylinders for side
 * rollers, or two wedge boxes plus two rails for a settled ramp — `GROUP_POCKET`, same as the
 * authority), and skipping them would leave a driver with side rollers or a deployed ramp
 * rubber-banding at every wall the authority stands them off from and the predictor does not
 * (1.9 in for side rollers, 2.17 for a settled ramp — see this file's measurement in the PREDICT
 * lane for the actual reconcile-cost delta this added).
 */
function makeRobotBody(
  RAPIER: Rapier3d,
  world3d: InstanceType<Rapier3d['World']>,
  r: RobotState,
  dynamic: boolean,
  heightIn: number,
  rampReady: boolean,
  stage: string,
): InstanceType<Rapier3d['RigidBody']> {
  const desc = dynamic
    ? RAPIER.RigidBodyDesc.dynamic().enabledRotations(false, false, true)
    : RAPIER.RigidBodyDesc.kinematicPositionBased();
  const body = world3d.createRigidBody(desc);
  fitChassis(RAPIER, world3d, body, r, heightIn, rampReady, stage);
  return body;
}

/**
 * The one `robotExtents` cuboid — see the note above `makeRobotBody` for why it is not the
 * authority's compound. Density 0: the predictor writes the body's mass itself.
 *
 * ⚠️ **ITS EDGES ARE BROKEN THE SAME WAY THE AUTHORITY'S ARE** (`chassisBoxDesc`,
 * `bodies.ts`). The two chassis shapes are allowed to differ about the MOUTH POCKET, because
 * only an element fits through it and a mispredicted element is a cheap reconcile; they are
 * NOT allowed to differ about the outer corner, because that is the driver's own pose. With a
 * square predictor corner against a rounded authority one, a graze at 0.25–0.45 in of overlap
 * is a CATCH locally and a clean slide on the server — the client stops dead and is then
 * snapped forward, which is the worst-looking disagreement the reconcile can produce. Measured
 * by putting THIS shape on the authority's own body and running the flower-column graze, so the
 * only variable is the corner: at 0.35 in of overlap a square cuboid keeps **0.33** of a free
 * run and yaws **107°**, an edge-broken one keeps **1.00** and yaws **0°** — 70+ in of
 * divergence from the compound the server actually solves, every time a driver clips a column.
 * It is ONE collider on each body and it is still a plain cuboid (the break is a contact skin,
 * see `chassisBoxDesc`), so it costs nothing `PREDICT_FULL_BUDGET_MS` can see; the COMPOUND is
 * what that budget refused, not the edge break.
 */
function fitChassis(
  RAPIER: Rapier3d,
  world3d: InstanceType<Rapier3d['World']>,
  body: InstanceType<Rapier3d['RigidBody']>,
  r: RobotState,
  heightIn: number,
  rampReady: boolean,
  stage: string,
): void {
  /**
   * ⚠️ **AN IMPORTED ROBOT IS ITS BANDS** (`import3dShapes`, `bodies.ts`). The LOCAL robot gets the
   * authority's own compound — the mouth carved below the slot, its pocket filler, the reach
   * hardware — because an uncarved mouth is what predicts the wall-row lift below. A REMOTE robot
   * gets the bands UNCARVED: at most three convex prisms, the import's analogue of the one cuboid
   * plus mechanism shapes a standard remote robot gets.
   */
  if (r.spec.imported) {
    const shapes = import3dShapes(r.spec, heightIn);
    const local = body.isDynamic();
    for (const sh of local ? shapes.chassis : shapes.remote) {
      world3d.createCollider(
        chassisMechDesc(RAPIER, sh).setTranslation(sh.cx, sh.cy, sh.cz).setDensity(0).setFriction(PHYS_FRICTION).setRestitution(0).setCollisionGroups(tileGroups(GROUP_CHASSIS, sh)),
        body,
      );
    }
    if (local) {
      // the pocket fillers and the box foot, on the tiles by the authority's rule (`tileGroups`)
      for (const pk of shapes.pocket) {
        world3d.createCollider(
          chassisMechDesc(RAPIER, pk).setTranslation(pk.cx, pk.cy, pk.cz).setDensity(0).setFriction(PHYS_FRICTION).setRestitution(0).setCollisionGroups(tileGroups(GROUP_POCKET, pk)),
          body,
        );
      }
      // ...and the skirt and NECTAR gate, as the authority builds them from `SIM_PATCH` 14
      for (const sk of shapes.skirt) world3d.createCollider(skirtColliderDesc(RAPIER, sk), body);
    }
    for (const sh of chassis3dReachShapes(r.spec, heightIn, rampReady)) world3d.createCollider(reachColliderDesc(RAPIER, sh), body);
    return;
  }
  const fe = robotExtents(r);
  const hx = (fe.front + fe.rear) / 2;
  const forward = (fe.front - fe.rear) / 2;
  /**
   * ⚠️ **THE HEIGHT PROFILE IS NOT PART OF THE TRADE — IT IS COPIED EXACTLY** (owner's invisible
   * corner, 2026-09-21). The cuboid runs floor-to-`BB3_CHASSIS_TOP_Z`, not floor-to-`heightIn`,
   * and the SAME tall mechanism shapes the authority builds (`chassis3dMechShapes`) go on top of
   * it. The mouth pocket is a cheap reconcile; the height profile decides WHICH CONTACTS HAPPEN
   * AT ALL, so a predictor that still thought it was `heightIn` tall everywhere would predict the
   * catch under the hive that the authority no longer has — the largest class of disagreement
   * there is, and exactly the one the driver feels.
   */
  const bodyTop = Math.min(BB3_CHASSIS_TOP_Z, heightIn);
  const bodyCz = -heightIn / 2 + bodyTop / 2;
  /**
   * ⚠️ **THE MOUTH IS OPEN TO ELEMENTS HERE TOO — THE ONE PART OF THE POCKET THAT IS NOT A CHEAP
   * RECONCILE** (owner, 2026-09-24: "When my robot is full of balls (intake stopped) and I drive
   * into a row of pollen that are against the field wall, my whole robot jumps upwards").
   *
   * With one `robotExtents` cuboid, a POLLEN the server lets into the mouth pocket is, in the
   * prediction, in front of a solid face. Free, it is pushed away and corrected. PINNED against
   * the wall it cannot move, so the solver moves the chassis, and a body whose z is free rides UP
   * over the row. MEASURED (`scratch/jump3.ts`), wall row, full hopper, three of the seven builds:
   * the authority's z stayed at 0.00 while the predictor's reached 0.94–1.04 in at a 6-tick lead
   * and 2.08–2.23 in at 20 ticks, every reconcile.
   *
   * So the LOCAL chassis, when it has a mouth, is the authority's compound (`chassis3dShapes`,
   * `chassis3dPocketShapes`, `chassis3dReachShapes`) with one change: each lintel is folded into
   * its pocket filler, which is taken up to the chassis top (`predictChassisShapes`). Over the seven
   * bot builds at a 6-tick lead: no lift at all, p95 error 0.25 → 0.06 in, worst 2.88 → 2.48. A
   * remote robot keeps the cuboid (`usesCompound`).
   *
   * THE AUTHORITY'S SIDE ARMS (`chassis3dArmShapes`) ARE LEFT OUT. While they were solid to an
   * element (before `SIM_PATCH` 16) the predictor had to carry them: they pinned a wall row's END
   * elements. An element passes them now, and to a wall or a robot they are inside the filler.
   *
   * ⚠️ **THE COST THAT REFUSED THE COMPOUND ON 2026-09-19 IS NOT WHAT IT COSTS NOW.** That note
   * (above `makeRobotBody`) measured 9–11 ms per forty-tick reconcile against an 8 ms budget. The
   * PREDICT lane's push scene, best of five, isolated: 3 ms with the cuboid, 4 ms with this, 5 ms
   * with the full compound. Re-measure there if the compound grows: Auto drops a machine to Light
   * past `PREDICT_FULL_BUDGET_MS`, and Light predicts no elements at all.
   */
  if (usesCompound(body, r, heightIn)) {
    // the frame and the mechanisms, exactly as the authority builds them
    // (a prism or cylinder off the tiles, `tileGroups`, as the authority builds it from patch 15)
    for (const sh of predictChassisShapes(r.spec, heightIn)) {
      world3d.createCollider(
        chassisMechDesc(RAPIER, sh).setTranslation(sh.cx, sh.cy, sh.cz).setDensity(0).setFriction(PHYS_FRICTION).setRestitution(0).setCollisionGroups(tileGroups(GROUP_CHASSIS, sh)),
        body,
      );
    }
    // ...and what stands in front of the mouths
    for (const { desc } of predictMouthSlots(RAPIER, r.spec, heightIn, rampReady, stage)) world3d.createCollider(desc, body);
    return;
  }
  world3d.createCollider(
    chassisBoxDesc(RAPIER, hx, fe.half, bodyTop / 2)
      .setTranslation(forward, 0, bodyCz)
      .setDensity(0)
      .setFriction(PHYS_FRICTION)
      .setRestitution(0)
      .setCollisionGroups(GROUP_CHASSIS),
    body,
  );
  for (const s of chassis3dMechShapes(r.spec, heightIn, { front: fe.front, back: fe.rear, left: fe.half, right: fe.half })) {
    world3d.createCollider(
      chassisMechDesc(RAPIER, s)
        .setTranslation(s.cx, s.cy, s.cz)
        .setDensity(0)
        .setFriction(PHYS_FRICTION)
        .setRestitution(0)
        .setCollisionGroups(tileGroups(GROUP_CHASSIS, s)),
      body,
    );
  }
  // the SAME reach shapes the authority builds (`chassis3dReachShapes`, `bodies.ts`) — see
  // `makeRobotBody`'s own note on why this is added despite the predictor otherwise keeping one
  // bare cuboid.
  for (const s of chassis3dReachShapes(r.spec, heightIn, rampReady)) {
    world3d.createCollider(reachColliderDesc(RAPIER, s), body);
  }
}

/** how many colliders `fitChassis` puts on before the reach hardware — the cuboid plus one per
 * standing mechanism. `refitRobotBody`'s `keep` for a RAMP-only edge; it was a bare `1`. */
function predictBaseColliderCount(body: InstanceType<Rapier3d['RigidBody']>, r: RobotState, heightIn: number): number {
  if (r.spec.imported) {
    const shapes = import3dShapes(r.spec, heightIn);
    return body.isDynamic() ? shapes.chassis.length + shapes.pocket.length + shapes.skirt.length : shapes.remote.length;
  }
  if (usesCompound(body, r, heightIn)) {
    return predictChassisShapes(r.spec, heightIn).length + chassis3dPocketShapes(r.spec, heightIn).length;
  }
  return 1 + chassis3dMechShapes(r.spec, heightIn).length;
}

/**
 * THE AUTHORITY'S COMPOUND, FOR THE LOCAL ROBOT ONLY — see `fitChassis`. A REMOTE robot here is
 * kinematic and held where the snapshot put it, so its mouth pocket decides nothing the driver
 * feels, and giving every robot the compound doubled the reconcile (3 → 5 ms in the PREDICT
 * lane's push scene, best of five) where the local robot alone costs a fraction of that.
 */
/**
 * The authority's `chassis3dShapes` WITHOUT the lintels: the frame, then one shape per standing
 * mechanism, then a lintel per mouth, in that order (`bodies.ts`). The predictor
 * folds each lintel into its pocket filler instead (`fitChassis`). Measured against the full
 * compound over the seven bot builds: the same accuracy (p95 0.06 in) at 4 ms against 5 in the
 * PREDICT lane's push scene, best of five, where the old cuboid was 3.
 */
function predictChassisShapes(spec: RobotState['spec'], heightIn: number) {
  return chassis3dShapes(spec, heightIn).slice(0, 1 + chassis3dMechShapes(spec, heightIn).length);
}

/**
 * What stands in front of the mouths: the authority's lintel and pocket filler as ONE box a mouth, not solid to an
 * element, then the reach hardware. An intake that moves RESHAPES these (`chassis3dSlots`, `bodies.ts`, has why):
 * replacing them left a 40-tick reconcile 30 % dearer for the rest of the match (8.7 to 11.8 ms, measured).
 */
function predictMouthSlots(RAPIER: Rapier3d, spec: RobotState['spec'], heightIn: number, rampReady: boolean, stage: string): Slot[] {
  const top = Math.min(BB3_CHASSIS_TOP_Z, heightIn);
  const pockets = chassis3dPocketShapes(spec, heightIn, false, false, false, false, false, stage);
  const lintels = chassis3dShapes(spec, heightIn, false, false, false, false, false, false, stage).slice(1 + chassis3dMechShapes(spec, heightIn).length);
  const out = lintels.map((lintel, i): Slot => {
    const pocket = pockets.find((p) => p.mouth === i);
    const from = stage ? Math.min(lintel.cz - lintel.hz, pocket ? pocket.cz - pocket.hz : Infinity) + heightIn / 2 : 0;
    const at = { ...lintel, cz: -heightIn / 2 + from + (top - from) / 2, hz: (top - from) / 2 };
    return {
      desc: chassisBoxDesc(RAPIER, at.hx, at.hy, at.hz).setTranslation(at.cx, at.cy, at.cz).setDensity(0).setFriction(PHYS_FRICTION).setRestitution(0).setCollisionGroups(GROUP_POCKET),
      at,
    };
  });
  for (const [at, here] of stageSlots((st) => chassis3dReachShapes(spec, heightIn, rampReady, false, st), stage)) {
    const desc = reachColliderDesc(RAPIER, at);
    out.push({ desc: here ? desc : desc.setCollisionGroups(0), at });
  }
  return out;
}

function usesCompound(body: InstanceType<Rapier3d['RigidBody']>, r: RobotState, heightIn: number): boolean {
  return body.isDynamic() && chassis3dPocketShapes(r.spec, heightIn).length > 0;
}

/**
 * Re-fit an existing chassis body to `heightIn`/`rampReady` if it was built to something else —
 * the R102 DEPLOY EDGE and the ramp's own SETTLE EDGE, seen from the predictor. A collider cannot
 * be resized in place, so the shape is dropped and rebuilt, which is what the authority does at
 * the same edges. Returns what the body now carries, so the caller can record it and read back
 * against the SAME half-height it added (get the height wrong and the predicted robot sinks a
 * few inches for one tick).
 */
function refitRobotBody(
  RAPIER: Rapier3d,
  world3d: InstanceType<Rapier3d['World']>,
  body: InstanceType<Rapier3d['RigidBody']>,
  r: RobotState,
  builtHeight: number,
  heightIn: number,
  builtRamp: boolean,
  rampReady: boolean,
  builtStage: string,
  stage: string,
): { height: number; ramp: boolean } {
  if (Math.abs(builtHeight - heightIn) <= 1e-9 && builtRamp === rampReady && builtStage === stage) return { height: builtHeight, ramp: builtRamp };
  if (Math.abs(builtHeight - heightIn) <= 1e-9) {
    // a RAMP edge: keep the one chassis cuboid (and its floor contact) and swap only the
    // reach hardware, exactly as the authority does — a full clear sinks the robot 0.28 in.
    if (builtRamp !== rampReady) swapChassis3dReachColliders(RAPIER, world3d, body, predictBaseColliderCount(body, r, heightIn), r.spec, heightIn, rampReady);
    // an INTAKE edge: only what stands in front of the mouths, which every robot with one has as a compound
    if (builtStage !== stage || stage) reshapeSlots(body, 1 + chassis3dMechShapes(r.spec, heightIn).length, predictMouthSlots(RAPIER, r.spec, heightIn, rampReady, stage));
    return { height: heightIn, ramp: rampReady };
  }
  clearChassis3dColliders(world3d, body);
  fitChassis(RAPIER, world3d, body, r, heightIn, rampReady, stage);
  return { height: heightIn, ramp: rampReady };
}

function seatRobot(body: InstanceType<Rapier3d['RigidBody']>, r: RobotState, heightIn: number): void {
  body.setTranslation({ x: r.pos.x, y: r.pos.y, z: (r.z ?? 0) + heightIn / 2 }, true);
  body.setRotation(yawQuat(r.heading), true);
  body.setLinvel({ x: r.vel.x, y: r.vel.y, z: r.vz ?? 0 }, true);
  body.setAngvel({ x: 0, y: 0, z: r.angVel }, true);
}

function makeElementBody(
  RAPIER: Rapier3d,
  world3d: InstanceType<Rapier3d['World']>,
  b: Artifact,
  seated = false,
): InstanceType<Rapier3d['RigidBody']> {
  const r = b.r ?? BB_POLLEN_R;
  // `seated` — the authority has this one in a HIVE cell or a FLOWER bore, so it is pinned where
  // the snapshot put it rather than simulated. See the near-set loop for the measurement.
  const desc = seated
    ? RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(b.pos.x, b.pos.y, b.z + r)
    : RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(b.pos.x, b.pos.y, b.z + r)
        .setLinvel(b.vel.x, b.vel.y, b.vz)
        .setAngularDamping(ELEMENT_ROLL_DAMP)
        .setCcdEnabled(hyp3(b.vel.x, b.vel.y, b.vz) > BB3_CCD_SPEED);
  const body = world3d.createRigidBody(desc);
  // the same narrowed memberships the authority gives an element (`GROUP_ELEMENT`). This world
  // has no pocket filler to filter against — the predictor's chassis is one cuboid — but the
  // groups are part of what an element IS, and two worlds that disagree about them would be a
  // reconcile difference nobody would think to look for.
  world3d.createCollider(
    RAPIER.ColliderDesc.ball(r)
      .setMass(elementMass(b.color === 'red' || b.color === 'blue'))
      .setFriction(ELEMENT_FRICTION)
      .setRestitution(ELEMENT_RESTITUTION)
      .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Max)
      .setCollisionGroups(b.color === 'red' || b.color === 'blue' ? GROUP_NECTAR : GROUP_ELEMENT),
    body,
  );
  return body;
}

/**
 * THE AUTO PROBE (plan §5): how long ONE full reconcile of `PREDICT_MAX_TICKS` costs, in ms, on
 * THIS machine, measured against THIS world.
 *
 * The PERF lanes hold it under `PREDICT_FULL_BUDGET_MS`. It is a measurement and not a benchmark: it builds a real predictor,
 * resets it to the real world and re-steps a real forty-tick window with a straight-ahead
 * command, then disposes it. The build cost is EXCLUDED from the timing on purpose — it is paid
 * once when the predictor is created, not once per reconcile.
 *
 * ⚠️ **`now` IS REQUIRED, AND HAS NO DEFAULT, BECAUSE THIS MODULE MAY NOT READ A CLOCK.**
 * `scripts/smoke.ts`'s source guard scans `sim3d/` for `Date`/`performance` — "replays must be
 * pure" — and it is right to: a sim file that can read the wall clock is a sim file that can make
 * a replay diverge from the run that produced it. A first pass here defaulted the parameter to
 * a wall-clock default (`() => Date` dot `now()`), which reads exactly as harmless and is exactly the thing the guard exists
 * to catch; the guard caught it on the first `npm test`.
 *
 * So the CALLER supplies the clock. `game.ts` passes `performance.now`, and a smoke lane passes
 * whatever it is timing with — both of them modules that have already decided they are measuring
 * rather than simulating.
 */
export function probeFullReconcileMs(
  world: World,
  localRobotId: number,
  now: () => number,
  ticks: number = PREDICT_MAX_TICKS,
): number {
  const p = createFullPredictor(world, localRobotId);
  try {
    p.reset(world, world.tick);
    const cmd: RobotCommand = {
      driveX: 0,
      driveY: 1,
      rotate: 0,
      leftDrive: 1,
      rightDrive: 1,
      intake: false,
      fire: false,
    };
    const t0 = now();
    for (let i = 0; i < ticks; i++) p.step(cmd);
    return now() - t0;
  } finally {
    p.dispose();
  }
}

/**
 * THE MOVING-PART SEARCH, FROM PLAIN INPUTS (`docs/area/robot-import.md`, "Workers"): the build a
 * model shows (`readBuild`) and every kind of moving part in it, run where the model is held. That is
 * the measure worker (`engine/measureWorker.ts`); this thread runs it only when no worker can start.
 * On a big robot it is seconds of work, and on the page's thread it froze the editor (Offset, 2.8 s
 * after 205 s was cut, 2026-11-09). DOM-free and game-free: the editor turns its build into the flags
 * below, so the worker chunk carries no game.
 */
import type { DrivetrainType, ImportedEdge, Vec2 } from '../types';
import { withoutBodies, type MeshPart, isRectangle, WHEEL_SQUARE_TOL_IN } from './geometry';
import {
  wheelAxleBodies,
  bodyStats,
  boxTubeGroups,
  findBoxTubes,
  findDeployedGroup,
  findDriveGears,
  findEdgeRollers,
  findFlywheelGroups,
  findIntakeArm,
  findStowedArm,
  findLauncherFeed,
  findOverhang,
  transmissionShaft,
  findRollerGroups,
  findSpokedRollers,
  findStageRollers,
  findBeltDriven,
  findTurretGears,
  turretAxis,
  turretThrow,
  turretThrows,
  deriveMotion,
  findTurretGroup,
  findTurretRing,
  findWheelGroups,
  fitRound,
  liftPayload,
  readBuild,
  readLauncher,
  ridersOf,
  spinLine,
  wheelAxleVotes,
  type CadBuild,
} from './motion';
import { motorFromName, motorKey, stageFromName } from './motorNames';
import { strayParts } from './floating';
import { findHood } from './hood';
import type { HoodSetup, MotionGroup, MotionPart, MotorChoice } from './types';

type V3 = [number, number, number];

/** a roller's axle this close to an empty corner's spot (in plan) and to the wheels' axle height is that
 *  corner's wheel, inches (`findMoving`) */
const SPOT_IN = 0.5;

/** an odometry pod (`findMoving`): a lone level wheel no longer than this along its axle, no wider in
 *  radius, whose tread stands within `POD_GAP_IN` of the drive wheels' ground, inches */
const POD_LEN_IN = 1.5;
const POD_R_IN = 1;
const POD_GAP_IN = 0.75;

/** where the drive wheels are, and what they are: the wheel search's inputs */
export interface WheelInputs {
  /** the wheel spots the measurement uses (MODEL frame), or null when it has none */
  wheels: Vec2[] | null;
  drivetrain: DrivetrainType;
  wheelDiaIn: number;
  /** the spots are a guess (no wheel was found or placed): the rows found there are not known drive wheels */
  guessed?: boolean;
}

/**
 * the wheel rows are DRIVE wheels, which a fold never carries (`wheelAxleBodies`): the spots were found or
 * placed, four in a rectangle. Four contacts in no rectangle are what a file with no drive wheels stands
 * on (an imported robot's odometry pods and a deployed arm's wheels), and its fold took that arm's wheels
 * as riders before this rule and must still
 */
const driveWheelsKnown = (s: WheelInputs): boolean => !s.guessed && !!s.wheels && s.wheels.length === 4 && isRectangle(s.wheels, WHEEL_SQUARE_TOL_IN);

/** read the build the model shows (`readBuild`), with the drive wheels' bodies left out */
export interface BuildSearch extends WheelInputs {
  kind: 'build';
  /** an element's diameter, inches (`launchElementD`) */
  elementD: number;
  /** also count the wheels' axles (`wheelAxleVotes`): a front the geometry left assumed */
  axles: boolean;
  /** the read's CAD solids of more than one body (`ImportSetup.solids`): a solid running the robot's length is no deployed part */
  solids?: number[][];
}

/** every kind of moving part, among the bodies `have` does not hold (`findMoving`) */
export interface MotionSearch extends WheelInputs {
  kind: 'motion';
  have: MotionGroup[];
  intakes: { edge: ImportedEdge; from: number; to: number; ramp?: boolean }[];
  /** the launcher's placed point (MODEL frame), when the build has a launcher */
  shooter: V3 | null;
  /** the launcher sits on a turret, so one is worth looking for */
  turret: boolean;
  /** the build is a double turret (BIOBUZZ), so a second turret is looked for: rows and build agree on the count */
  twin?: boolean;
  /** the build's intake is a ramp (BIOBUZZ), so a deployed or tucked-in arm is one */
  rampIntake: boolean;
  elementD: number;
  /** the read's CAD solids of more than one body (`ImportSetup.solids`): the hood's travel counts each whole */
  solids?: number[][];
  /** the model's motor-named bodies (`PreparedModel.motorNames`): a new import's drive motor (`driveMotorFromNames`) */
  motors?: { name: string; bodies: number[] }[];
  /** bodies no finder may take: the found rows the player removed and the parts they took out of found rows
   *  (`searchStill` in `ui/motionEdits.ts`). Absent: none, and the search is as before */
  still?: number[];
}

export type Search = BuildSearch | MotionSearch;
export type Found =
  | { kind: 'build'; cad: CadBuild; axles: { x: number; y: number } }
  | { kind: 'motion'; motion: MotionGroup[]; driveMotor?: MotorChoice; externalRatio?: number; drivetrain?: DrivetrainType; hood?: HoodSetup };

/** a body whose top is no higher than this above the floor is under the robot, inches (a face of a wheel
 *  read face by face can lie that low, and turns with it) */
const UNDER_FLOOR_IN = 0.001;

/**
 * ⚠️ **WHAT LIES WHOLLY UNDER THE FLOOR IS NOT LOOKED AT** (2026-12-19, an imported robot drawn on a field
 * tile). The model frame's floor is where the wheels stand (`standFloor`), so a body whose top is at or
 * below it is a ground plate or a marker drawn under the robot, offered for deleting: its box set the
 * edges the rollers are looked for at, and the 18 in lines. A part that reaches the floor from above (a
 * ramp deployed, a pod's wheel) is not under it.
 */
function underFloor(parts: readonly MeshPart[]): number[] {
  const st = bodyStats(parts);
  return st.ids.filter((b) => st.max[3 * b + 2] <= UNDER_FLOOR_IN);
}

/**
 * ⚠️ **A SERVO'S GEAR TRAIN TO THE HOOD IS NO FEED ROLLER** (2026-12-19, review of an imported robot: a
 * shaft carrying the gear that meshes a tilting hood's sector was stored as a roller). Of the feed rows
 * found, those holding a body of the hood (`findHood`) or of a gear it drives are dropped; feed rollers
 * a motor, a belt or the flywheel drives keep their rows.
 */
export function withoutHoodDrive(feed: MotionGroup[], hood: HoodSetup | null): MotionGroup[] {
  if (!hood) return feed;
  const train = new Set([...hood.bodies, ...(hood.gears ?? []).flatMap((g) => g.bodies)]);
  return feed.filter((g) => !g.bodies.some((b) => train.has(b)));
}

/** run `s` on MODEL-frame `parts` */
export function runSearch(all: readonly MeshPart[], s: Search): Found {
  const under = underFloor(all);
  const parts = under.length ? withoutBodies(all, under) : all;
  if (s.kind === 'motion') {
    const read: { hood?: HoodSetup | null } = {};
    const motion = findMoving(parts, s, read);
    const drive = s.motors?.length ? driveMotorFromNames(parts, [...s.have, ...motion], s.motors) : null;
    // a hood that tilts with the shot: a turreted launcher's only (a fixed launcher's hood stays put); read
    // once, by the turret's feed search when it ran
    const hood = s.turret ? (read.hood !== undefined ? read.hood : findHood(parts, [...s.have, ...motion], s.elementD, undefined, s.solids).hood) : null;
    const tank = sixWheelTank(parts, [...s.have, ...motion]);
    return { kind: 'motion', motion, ...(drive ? { driveMotor: drive.motor } : {}), ...(drive?.ratio ? { externalRatio: drive.ratio } : {}), ...(tank ? { drivetrain: 'tank' as const } : {}), ...(hood ? { hood } : {}) };
  }
  const rows = wheelGroups(parts, s);
  const wheels = new Set(rows.flatMap((g) => g.bodies));
  const wheelAxles = rows.length ? wheelAxleBodies(parts, rows) : new Set<number>();
  const cad = readBuild(parts, wheels, s.elementD, { solids: s.solids, keep: driveWheelsKnown(s) ? wheelAxles : new Set(), wheelAxles });
  const axles = s.axles && s.wheels ? wheelAxleVotes(parts, s.wheels) : { x: 0, y: 0 };
  return { kind: 'build', cad, axles };
}

/** wheels whose axles are this near one line along the robot are one side's, inches */
const SIDE_LINE_IN = 1;

/**
 * SIX WHEELS IN TWO LINES OF THREE ARE A TANK DRIVE (2026-12-19, an imported robot: a six-wheel drop-centre
 * tank opened as the default mecanum). A mecanum or an X drive runs four wheels; a third on each side,
 * between the corners on their line, is a tank's centre wheel. True when there are exactly six wheel rows,
 * three each side of the robot's middle, each side's axles within `SIDE_LINE_IN` of one another across it.
 */
export function sixWheelTank(parts: readonly MeshPart[], rows: readonly MotionGroup[]): boolean {
  const wheels = rows.filter((g) => g.role === 'wheel' && g.bodies.length);
  if (wheels.length !== 6) return false;
  const st = bodyStats(parts);
  const at = wheels.map((g) => {
    const lo = [Infinity, Infinity];
    const hi = [-Infinity, -Infinity];
    for (const b of g.bodies) for (let k = 0; k < 2; k++) {
      lo[k] = Math.min(lo[k], st.min[3 * b + k]);
      hi[k] = Math.max(hi[k], st.max[3 * b + k]);
    }
    return [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2];
  });
  const mid = at.reduce((s, c) => s + c[1], 0) / at.length;
  const sides = [at.filter((c) => c[1] > mid), at.filter((c) => c[1] <= mid)];
  return sides.every((side) => side.length === 3 && Math.max(...side.map((c) => c[1])) - Math.min(...side.map((c) => c[1])) <= SIDE_LINE_IN);
}

// (rows at spots that are no known drive say so: a fold may carry them, `planFolds`)
const wheelGroups = (parts: readonly MeshPart[], w: WheelInputs): MotionGroup[] =>
  w.wheels ? findWheelGroups(parts, w.wheels, w.drivetrain, w.wheelDiaIn).map((g) => (driveWheelsKnown(w) ? g : { ...g, guessed: true as const })) : [];

/**
 * EVERY KIND OF MOVING PART the model shows, among the bodies `s.have` does not hold: the drive wheels
 * (when there are none yet) and the gears they drive, the intake rollers on the intake spans, any
 * other spoked roller, flywheels by the launcher, a turret under it (a turreted build), and a part
 * the file shows deployed past 18 in at an intake edge (BIOBUZZ's ramp, else a folding part).
 * Suggestions, marked `found`.
 */
export function findMoving(parts: readonly MeshPart[], s: MotionSearch, read: { hood?: HoodSetup | null } = {}): MotionGroup[] {
  const have = s.have;
  const out: MotionGroup[] = [];
  // bodies no finder may take: an odometry pod's, below, and the ones the player said do not move
  const still = new Set<number>(s.still ?? []);
  const taken = (): Set<number> => new Set([...still, ...[...have, ...out].flatMap((g) => g.bodies)]);
  // a wheel per corner no row has yet (a player's own wheel row keeps its corner); a 6WD's middle
  // pair has no corner, and the bodies a kept row holds already keep it from coming back twice
  for (const w of wheelGroups(parts, s)) {
    if (w.corner !== undefined && have.some((g) => g.role === 'wheel' && g.corner === w.corner)) continue;
    const t = taken();
    const bodies = w.bodies.filter((b) => !t.has(b));
    if (bodies.length) out.push({ ...w, bodies });
  }
  // the gears the wheels drive (a motor's pinion), each geared to its wheel; their leaders are
  // indices into the rows before them, which is `[...have, ...out]` as the caller lays it out
  out.push(...findDriveGears(parts, [...have, ...out], taken()));
  // box tubes before the rollers: a slide's pulleys and bearings ride on its stages
  // (their moving stages, numbered where they land in the setup's motion)
  const tubes = have.some((g) => g.role === 'slide') ? [] : findBoxTubes(parts, taken());
  out.push(...boxTubeGroups(tubes, have.length + out.length));
  const intakes = s.intakes;
  // the drive wheels and their axles: a deployed part never carries them
  // (a fold never carries a drive wheel: `driveWheelsKnown`)
  const axles = driveWheelsKnown(s) ? wheelAxleBodies(parts, [...have, ...out]) : new Set<number>();
  // (the strays read once for every overhang look)
  const overOpts = { solids: s.solids, keep: axles, strays: new Set(strayParts(parts)) };
  // the edges the rollers are looked for at are the robot's own, not a ramp's the file shows down
  const over = findOverhang(parts, taken(), 18, intakes.map((i) => i.edge), overOpts);
  if (intakes.length) {
    out.push(...findRollerGroups(parts, intakes, taken(), new Set(over?.bodies ?? [])));
    // and the intake-sized rollers at the other edges (a robot that takes in at both ends)
    out.push(...findEdgeRollers(parts, intakes, taken(), new Set(over?.bodies ?? [])));
  }
  // ⚠️ A ROLLER ON A WHEEL SPOT'S AXLE IS THAT CORNER'S WHEEL (2026-11-29). A CAD can draw a drive wheel
  // without its tyre: nothing there reaches the floor, so the wheel search leaves the corner empty, and its
  // core at the robot's edge was taken as an intake roller that turned with the intake. A roller whose
  // level axle runs through a corner's spot (within `SPOT_IN` in plan) at the wheels' own axle height turns
  // as that corner's wheel
  if (s.wheels && s.wheels.length === 4) {
    const rows = [...have, ...out];
    const axleZ = rows.filter((g) => g.role === 'wheel' && g.bodies.length).map((g) => fitRound(parts, g.bodies)?.pivot[2] ?? NaN).filter(Number.isFinite);
    if (axleZ.length) {
      const z = axleZ.reduce((a, b) => a + b, 0) / axleZ.length;
      s.wheels.forEach((spot, corner) => {
        if (rows.some((g) => g.role === 'wheel' && g.corner === corner)) return;
        const i = out.findIndex((g) => {
          if (g.role !== 'roller' || !g.bodies.length) return false;
          const f = fitRound(parts, g.bodies);
          return !!f && Math.abs(f.axis[2]) < 0.1 && Math.abs(f.pivot[2] - z) <= SPOT_IN && Math.hypot(f.pivot[0] - spot.x, f.pivot[1] - spot.y) <= SPOT_IN;
        });
        if (i >= 0) out[i] = { ...out[i], role: 'wheel', corner };
      });
    }
  }
  // ⚠️ AN ODOMETRY POD IS NO ROLLER (2026-12-02). A dead wheel at the robot's edge is a short round
  // part on a level axle, so the edge search took one for an intake roller that turned with the intake.
  // It stands down at the drive wheels' ground (an intake roller rides well clear of the tiles so an
  // element passes under it), it is short and small (one omni wheel, its encoder), and nothing else turns
  // on its line (a roller made of single wheels has its others on the same shaft). Such a roller is left
  // static, and no later finder takes it back
  {
    const rows = [...have, ...out];
    const wheels = rows.filter((g) => g.role === 'wheel' && g.bodies.length).map((g) => fitRound(parts, g.bodies)).filter((f) => !!f);
    if (wheels.length) {
      const ground = Math.min(...wheels.map((f) => f.pivot[2] - f.radius));
      const st = bodyStats(parts);
      const lines = rows.filter((g) => (g.role === 'roller' || g.role === 'wheel' || g.role === 'flywheel') && g.bodies.length).map((g) => ({ g, f: fitRound(parts, g.bodies) }));
      const pods = new Set<MotionGroup>();
      for (const { g, f } of lines) {
        if (g.role !== 'roller' || !f || Math.abs(f.axis[2]) > 0.1 || f.radius > POD_R_IN) continue;
        let len = 0;
        const mn = [Infinity, Infinity, Infinity];
        const mx = [-Infinity, -Infinity, -Infinity];
        for (const b of g.bodies) {
          if (b >= st.n.length || !st.n[b]) continue;
          for (let k = 0; k < 3; k++) {
            mn[k] = Math.min(mn[k], st.min[3 * b + k]);
            mx[k] = Math.max(mx[k], st.max[3 * b + k]);
          }
        }
        for (let k = 0; k < 3; k++) len += Math.abs(f.axis[k]) * (mx[k] - mn[k]);
        if (mn[2] - ground > POD_GAP_IN || len > POD_LEN_IN) continue;
        const shared = lines.some(({ g: h, f: o }) => {
          if (h === g || !o || Math.abs(f.axis[0] * o.axis[0] + f.axis[1] * o.axis[1] + f.axis[2] * o.axis[2]) < 0.998) return false;
          const d = [o.pivot[0] - f.pivot[0], o.pivot[1] - f.pivot[1], o.pivot[2] - f.pivot[2]];
          const t = d[0] * f.axis[0] + d[1] * f.axis[1] + d[2] * f.axis[2];
          return Math.hypot(d[0] - f.axis[0] * t, d[1] - f.axis[1] * t, d[2] - f.axis[2] * t) < 0.3;
        });
        if (!shared) pods.add(g);
      }
      for (let i = out.length - 1; i >= 0; i--) {
        if (!pods.has(out[i])) continue;
        for (const b of out[i].bodies) still.add(b);
        out.splice(i, 1);
      }
    }
  }
  // spoked axles anywhere else (a transfer column of surgical tubing)
  out.push(...findSpokedRollers(parts, taken()));
  // where an element is carried to: the flywheel the model shows, where there is one; else the
  // launcher's placed point
  let launcherAt: V3 | null = null;
  // each turret row found (its index in `out`) and the way its shot leaves (`turretThrow`)
  const throws: { at: number; dir: readonly number[] }[] = [];
  if (s.shooter) {
    const cad = readLauncher(parts, taken(), s.elementD);
    const at: V3 = cad ? cad.at : s.shooter;
    launcherAt = at;
    // every turret the launcher read (a double turret's second has its own ring, wheel and hood), in the
    // order the build places them (`shooter`, then `shooter2`), each from the bodies the ones before left
    const turret = s.turret && !have.some((g) => g.role === 'turret');
    const heads = [{ at, exit: cad?.shot?.release, dir: cad?.shot?.dir }, ...(turret && s.twin && cad?.second ? [{ at: cad.second.at, exit: cad.second.shot.release, dir: cad.second.shot.dir }] : [])];
    for (const [hi, h] of heads.entries()) {
      // the flywheels before the turret: they stand on it, and it would take them (a transfer roller
      // under a ring was offered as its flywheel, 2026-10-04); on a turret, none below its ring (a ring
      // over the exit has them under it, on the frame)
      const ring = turret ? findTurretRing(parts, h.at, taken(), h.exit, s.elementD) : null;
      // a second head whose ring the first turret took is that turret's: no second row
      if (hi > 0 && !ring) break;
      const wheels = have.some((g) => g.role === 'flywheel') ? [] : findFlywheelGroups(parts, h.at, taken(), ring && !ring.above ? ring.z0 : -Infinity);
      if (turret) {
        const t = findTurretGroup(parts, h.at, new Set([...taken(), ...wheels.flatMap((g) => g.bodies)]), h.exit, s.elementD);
        if (t) {
          // the frame's gears meshed with its ring turn as it turns, and do not ride it (`findTurretGears`)
          // about the axis the turret turns on (its truest circle, `turretAxis`), not its ring's box: a sector
          // gear's box is off its axis, and the pinion's ratio was read off the wrong centre
          const axis = ring ? (turretAxis(parts, t.bodies) ?? ([ring.c[0], ring.c[1]] as const)) : null;
          const gears = axis ? findTurretGears(parts, have.length + out.length, t.bodies, axis, new Set([...taken(), ...wheels.flatMap((g) => g.bodies)])) : [];
          const off = new Set(gears.flatMap((g) => g.bodies));
          if (h.dir) throws.push({ at: out.length, dir: h.dir });
          out.push({ ...t, bodies: t.bodies.filter((b) => !off.has(b)) }, ...gears);
        }
      }
      out.push(...wheels);
    }
  }
  // what stays with the robot though a moving part's box holds it (an intake's own arm beside a ramp)
  const fixed = new Set<number>([...still, ...axles]);
  if (intakes.length && !have.some((g) => g.role === 'ramp' || g.role === 'fold')) {
    const dep = findDeployedGroup(parts, intakes, s.rampIntake ? 'ramp' : 'fold', taken(), 18, overOpts);
    if (dep) {
      out.push(dep);
      // a part the file shows deployed at each end (a ramp at the front, a part at the back): with the first
      // left out the robot is still too long, and the other end's is a second (2026-12-19, an imported robot)
      const two = findDeployedGroup(parts, intakes, s.rampIntake ? 'ramp' : 'fold', taken(), 18, overOpts);
      if (two) out.push(two.role === 'ramp' && dep.role === 'ramp' ? { ...two, role: 'fold' } : two);
    } else if (s.rampIntake) {
      // a ramp the file shows tucked in: a wedge's arms swinging on an intake roller's shaft beside the
      // arm that carries the outer roller, which stays (Offset's front)
      const rollers = [...have, ...out].filter((g) => g.role === 'roller');
      const flagged = intakes.filter((i) => i.ramp);
      for (const i of flagged.length ? flagged : intakes) {
        const arm = findIntakeArm(parts, rollers, i.edge, taken());
        if (!arm) continue;
        out.push({ role: 'ramp', bodies: arm.bodies, filePose: 'folded', deployDeg: arm.deployDeg, ...(arm.shaft >= 0 ? { axisBody: arm.shaft } : {}), found: true });
        for (const b of arm.intake) fixed.add(b);
        break;
      }
    }
    // a ramp stood up on a pair of pivots at the robot's sides (`findStowedArm`): on a ramp intake only, which is
    // what the build read makes of one (`readBuild`), so a build with no ramp is not searched twice
    if (s.rampIntake && !out.some((g) => g.role === 'ramp' || g.role === 'fold')) {
      const flagged = intakes.filter((i) => i.ramp);
      for (const i of flagged.length ? flagged : intakes) {
        // a roller row may hold its pivot (its arms turn on the roller's hub), so rollers are not left out of the
        // search, and the roller's own bodies stay in its row (wheel axles stay out)
        const ax = wheelAxleBodies(parts, [...have, ...out]);
        const rl = new Set([...have, ...out].filter((g) => g.role === 'roller').flatMap((g) => g.bodies));
        const arm = findStowedArm(parts, i.edge, new Set([...taken(), ...ax].filter((b) => !rl.has(b) || ax.has(b))));
        if (!arm || !arm.bodies.some((b) => !rl.has(b))) continue;
        out.push({ role: 'ramp', bodies: arm.bodies.filter((b) => !rl.has(b)), filePose: 'folded', deployDeg: arm.deployDeg, axisBody: arm.shaft, found: true });
        break;
      }
    }
  }
  // what a lift's stages push up as they rise: the payload hung from them (a chute on a Box Tube),
  // and the rollers it holds ride with it
  const payload = liftPayload(parts, [...have, ...out], tubes);
  for (const [gi, add] of payload.carried) {
    if (gi < have.length) continue;
    const g = out[gi - have.length];
    out[gi - have.length] = { ...g, bodies: [...new Set([...g.bodies, ...add])].sort((a, b) => a - b) };
  }
  for (const [gi, on] of payload.riders) if (gi >= have.length) out[gi - have.length] = { ...out[gi - have.length], rideOn: on };
  // what a turret, a ramp or a slide carries that its finder missed (it would stay put as it moved)
  const rows = [...have, ...out];
  const foundAt = new Set(out.map((_, i) => have.length + i));
  for (const [gi, add] of ridersOf(parts, rows, foundAt, fixed)) {
    const g = out[gi - have.length];
    out[gi - have.length] = { ...g, bodies: [...new Set([...g.bodies, ...add])].sort((a, b) => a - b) };
  }
  // the rollers that feed the flywheel inside each found turret: out of the turret, riding it
  const turretAt = out.flatMap((g, i) => (g.role === 'turret' ? [i] : []));
  // the hood first: a shaft whose gear drives the hood's sector is the hood's drive, not a feed roller
  const hood = turretAt.length ? findHood(parts, [...have, ...out], s.elementD, undefined, s.solids).hood : null;
  if (turretAt.length) read.hood = hood;
  for (const ti of turretAt) {
    const turretRow = out[ti];
    const others = new Set([...have, ...out].filter((g) => g !== turretRow).flatMap((g) => g.bodies));
    // (and a shaft that only carries gears is a transmission, not a feed roller: it stays with the turret)
    const feed = withoutHoodDrive(findLauncherFeed(parts, turretRow.bodies, [...have, ...out].filter((g) => g.role === 'flywheel'), others, s.elementD), hood).filter((g) => !transmissionShaft(parts, g.bodies));
    if (feed.length) {
      const gone = new Set(feed.flatMap((g) => g.bodies));
      out[ti] = { ...turretRow, bodies: turretRow.bodies.filter((b) => !gone.has(b)) };
      out.push(...feed);
    }
  }
  // the intake's later stages inside the robot, on the way from a roller found to the launcher; last,
  // so a turret, a flywheel, a slide and a ramp have their parts first
  if (intakes.length) out.push(...findStageRollers(parts, [...have, ...out].filter((g) => g.role === 'roller'), taken(), s.elementD, launcherAt));
  // the pulleys belts drive from a spinning row (a motor's, on another axle); a turret gives up the ones it
  // took (its launcher's motors ride it), and carries them (`deriveMotion`)
  {
    const rows = [...have, ...out];
    const turrets = new Set(rows.flatMap((g, gi) => (g.role === 'turret' && gi >= have.length ? [gi] : [])));
    const ride = new Map<number, number[]>();
    const belts = findBeltDriven(parts, rows, taken(), turrets, ride);
    const off = new Set(belts.flatMap((g) => g.bodies));
    for (const gi of turrets) {
      const t = out[gi - have.length];
      const own = t.bodies.filter((b) => !off.has(b));
      // the motors of the belts it carries ride it too
      const add = (ride.get(gi) ?? []).filter((b) => !off.has(b) && !own.includes(b));
      out[gi - have.length] = { ...t, bodies: add.length ? [...own, ...add].sort((x, y) => x - y) : own };
    }
    out.push(...belts);
  }
  // which way each turret throws at rest, off its own hood's exit (`turretThrow`): the 3D scene draws it so
  // (the rows measured once for every turret)
  const found = [...have, ...out];
  let measured: MotionPart[] | undefined;
  for (const t of throws) {
    if (out[t.at]?.role !== 'turret' || !turretThrows(t.dir)) continue;
    const f = turretThrow(parts, found, have.length + t.at, t.dir, (measured ??= deriveMotion(parts, found, [], [0, 0, 0])));
    if (f !== null) out[t.at] = { ...out[t.at], face: f };
  }
  return out;
}

/** a motor body's centre this near a drive line is on it, inches (a can's or gearbox's centre is on its axle) */
const ON_LINE_IN = 0.3;
/** and along it, this far from the part's centre at most: past a motor's length and a belt's offset, inches */
const ALONG_IN = 8;

/** a number's cartridge parts within this along the motor's line are one run, inches */
const RUN_JOIN_IN = 0.05;
/** two parts of one number are copies of one part when their lengths along the line and their reaches
 *  across it agree to this, inches */
const COPY_TOL_IN = 0.02;
/** a reduction this near 1:1 is none (a belt's two equal pulleys read a little apart) */
const RATIO_ONE_TOL = 0.05;
/** wheels' reductions within this share of one another are one reduction read a little off */
const RATIO_AGREE = 0.05;

/**
 * THE DRIVE MOTOR THE NAMES SAY (MODEL-frame `parts`, inches): each wheel's motor is a named motor
 * (`motors`, `namedBodies`) on its axle, or on the axle of a part that follows it (its belt's or gear's
 * other end, `findBeltDriven`, `findDriveGears`). Null unless every wheel that has one names the same
 * motor; a wheel whose motor is nameless or renamed says nothing, and the drive keeps its default.
 *
 * ⚠️ **A GEARBOX IS PARTS, AND SO IS THE REDUCTION TO THE WHEEL** (2026-12-19, two imported robots). A bare
 * HD Hex motor's part number says no gearbox: its UltraPlanetary cartridges are parts of their own on its
 * line (`stageFromName`), and they are its stages (the fewest copies of any one of a number's parts along
 * the line: two of one ratio stacked are two). And a motor on a part that follows the wheel turns
 * `|ratio|` times for each turn of it (the gear pair's pitch radii, `findDriveGears`): that is the external
 * ratio, read when every such wheel agrees (`ratio`; absent when 1:1 or not read: through a belt it is not).
 */
export function driveMotorFromNames(
  parts: readonly MeshPart[],
  motion: readonly MotionGroup[],
  motors: readonly { name: string; bodies: readonly number[] }[],
): { motor: MotorChoice; ratio?: number } | null {
  const named = motors.map((m) => ({ choice: motorFromName(m.name), bodies: m.bodies })).filter((m): m is { choice: MotorChoice; bodies: readonly number[] } => m.choice !== null);
  if (!named.length) return null;
  const stages = motors.map((m) => ({ stage: stageFromName(m.name), bodies: m.bodies })).filter((m): m is { stage: 3 | 4 | 5; bodies: readonly number[] } => m.stage !== null);
  const st = bodyStats(parts);
  const centre = (b: number): V3 | null => (b < st.n.length && st.n[b] > 0 ? [(st.min[3 * b] + st.max[3 * b]) / 2, (st.min[3 * b + 1] + st.max[3 * b + 1]) / 2, (st.min[3 * b + 2] + st.max[3 * b + 2]) / 2] : null);
  type Line = NonNullable<ReturnType<typeof spinLine>> & { ratio: number };
  /** where body `b` sits along `l`, or null when it is off the line */
  const along = (b: number, l: Line): number | null => {
    const c = centre(b);
    if (!c) return null;
    const d: V3 = [c[0] - l.pivot[0], c[1] - l.pivot[1], c[2] - l.pivot[2]];
    const al = d[0] * l.axis[0] + d[1] * l.axis[1] + d[2] * l.axis[2];
    return Math.abs(al) <= ALONG_IN && Math.hypot(d[0] - al * l.axis[0], d[1] - al * l.axis[1], d[2] - al * l.axis[2]) <= ON_LINE_IN ? al : null;
  };
  /** the turns a part makes for one of the wheel's: its `follows` ratios down to the wheel. NaN through a
   *  belt (`findBeltDriven`, a row on its pulley `axisBody`): a pulley's radii are its flanges' and its hub's,
   *  not its teeth's, so the ratio is not read */
  const turns = (gi: number, wi: number): number => {
    let r = 1;
    for (let g = motion[gi], n = 0; g && g.follows && gi !== wi && n < 8; n++) {
      if (g.axis === 'part' && g.axisBody !== undefined) return NaN;
      r *= g.follows.ratio;
      gi = g.follows.group;
      g = motion[gi];
    }
    return Math.abs(r);
  };
  const votes = new Map<string, { motor: MotorChoice; ratio: number; n: number }>();
  let wheels = 0;
  const read: { motor: MotorChoice; line: Line }[] = [];
  motion.forEach((w, wi) => {
    if (w.role !== 'wheel' || !w.bodies.length) return;
    const lines: Line[] = [];
    const follows = (gi: number): boolean => {
      for (let g = motion[gi], n = 0; g?.follows && n < 8; n++) {
        if (g.follows.group === wi) return true;
        g = motion[g.follows.group];
      }
      return false;
    };
    motion.forEach((g, gi) => {
      if (gi !== wi && !follows(gi)) return;
      const l = spinLine(parts, g.bodies, g.role);
      if (l) lines.push({ ...l, ratio: gi === wi ? 1 : turns(gi, wi) });
    });
    const here = new Map<string, { motor: MotorChoice; line: Line }>();
    for (const m of named)
      for (const b of m.bodies) {
        if (here.has(motorKey(m.choice))) continue;
        const l = lines.find((x) => along(b, x) !== null);
        if (l) here.set(motorKey(m.choice), { motor: m.choice, line: l });
      }
    if (here.size === 1) {
      wheels++;
      read.push([...here.values()][0]);
    } else if (here.size > 1) votes.set('?', { motor: { kind: 'custom', freeRpm: 0 }, ratio: 1, n: 1 });
  });
  // a bare HD Hex: the cartridges named on its line. A number's parts make runs along the line (two of one
  // ratio stacked run on end to end). In a run each part of the cartridge comes once per cartridge, so the
  // count is the fewest copies of any one part (2026-12-19, review: the shortest run read as one cartridge's
  // length counted four drive motors' doubled stacks once). Copies are told by their size, length along the
  // line and reach across it, whatever they are named or however finely they are meshed. Counts that are no whole multiple of it: null, and no
  // cartridges are read. (Spans do not tell the cartridges apart: a cartridge's widest parts are its two end
  // plates, and its ring reaches into the next cartridge along the line.)
  const cartsOf = (stage: number, line: Line): number | null => {
    const iv: { lo: number; hi: number; r: number }[] = [];
    for (const sg of stages) {
      if (sg.stage !== stage) continue;
      for (const b of sg.bodies) {
        const at = along(b, line);
        if (at === null) continue;
        let h = 0;
        let r = 0;
        for (let k = 0; k < 3; k++) {
          const e = (st.max[3 * b + k] - st.min[3 * b + k]) / 2;
          h += e * Math.abs(line.axis[k]);
          if (Math.abs(line.axis[k]) < 0.5) r = Math.max(r, e);
        }
        iv.push({ lo: at - h, hi: at + h, r });
      }
    }
    iv.sort((x, y) => x.lo - y.lo);
    const runs: (typeof iv)[] = [];
    let end = -Infinity;
    for (const v of iv) {
      if (runs.length && v.lo <= end + RUN_JOIN_IN) {
        runs[runs.length - 1].push(v);
        end = Math.max(end, v.hi);
      } else {
        runs.push([v]);
        end = v.hi;
      }
    }
    let n = 0;
    for (const run of runs) {
      const kinds: { len: number; r: number; count: number }[] = [];
      for (const v of run) {
        const len = v.hi - v.lo;
        const k = kinds.find((x) => Math.abs(x.len - len) <= COPY_TOL_IN && Math.abs(x.r - v.r) <= COPY_TOL_IN);
        if (k) k.count++;
        else kinds.push({ len, r: v.r, count: 1 });
      }
      const per = Math.min(...kinds.map((k) => k.count));
      if (kinds.some((k) => k.count % per)) return null;
      n += per;
    }
    return n;
  };
  for (const { motor: m0, line } of read) {
    let motor = m0;
    if (motor.kind === 'revHdHex' && !motor.cartridges.length && stages.length) {
      const found: (3 | 4 | 5)[] = [];
      let clear = true;
      for (const s of [3, 4, 5] as const) {
        const n = cartsOf(s, line);
        if (n === null) clear = false;
        else for (let k = 0; k < n; k++) found.push(s);
      }
      if (clear && found.length && found.length <= 3) motor = { kind: 'revHdHex', cartridges: found.sort((a, b) => b - a) };
    }
    // (a belt's: not read, and the drive keeps its default)
    const ratio = !Number.isFinite(line.ratio) || Math.abs(line.ratio - 1) <= RATIO_ONE_TOL ? 1 : Math.round(line.ratio * 100) / 100;
    const key = JSON.stringify([motorKey(motor), ratio]);
    votes.set(key, { motor, ratio, n: (votes.get(key)?.n ?? 0) + 1 });
  }
  if (!wheels || votes.size !== 1 || votes.has('?')) {
    // wheels that agree on the motor and not on the reduction keep the motor; reductions within
    // `RATIO_AGREE` of one another are one read a little off on a wheel, and the most wheels' wins
    const ms = new Set([...votes.values()].map((v) => motorKey(v.motor)));
    if (!wheels || votes.has('?') || ms.size !== 1) return null;
    const vs = [...votes.values()].sort((a, b) => b.n - a.n);
    const rs = vs.map((v) => v.ratio);
    const close = Math.max(...rs) <= Math.min(...rs) * (1 + RATIO_AGREE);
    if (close && vs[0].n > vs[1].n && vs[0].ratio !== 1) return { motor: vs[0].motor, ratio: vs[0].ratio };
    return { motor: vs[0].motor };
  }
  const v = [...votes.values()][0];
  return { motor: v.motor, ...(v.ratio !== 1 ? { ratio: v.ratio } : {}) };
}

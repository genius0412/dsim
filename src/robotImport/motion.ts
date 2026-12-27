/**
 * MOVING PARTS — the geometry behind the importer's moving parts (`docs/area/robot-import.md`,
 * "Moving parts"). DOM-free and three-free: the measurement (`geometry.ts`, in the measure worker
 * too), the editor and the tests all run it.
 *
 * A moving part is a set of CAD BODIES (`MeshPart.body`) with a role. This file turns those bodies
 * into an axis and a pivot (a spinning part's axle, a turret's vertical, a ramp's hinge), finds the
 * drive wheels from the floor contacts, grows a click on one body into everything on its axle, and
 * FOLDS a ramp the file shows deployed, so the footprint that is measured is the starting one.
 */
import { turretFaceFromWheel } from './turretFace';
import type { DrivetrainType, Vec2 } from '../types';
import type { MeshPart } from './geometry';
import { floatsAndStrays, strayParts } from './floating';
import { DEFAULT_DEPLOY_DEG, ROBOT_TOL_IN, HINGE_ROLES, JOINT_DEFAULT_AMOUNT, JOINT_ROLES, SPIN_ROLES, wrapPi, type MotionGroup, type MotionPart, type MotionRole } from './types';

type V3 = [number, number, number];

const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scale = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const norm = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/**
 * The finders' version (`ImportSetup.motionFinder`). Raise it with any change to what they find, so a
 * draft found by the old ones is looked for again. 1: STEP body ids kept, motors off axles, 6WD
 * middle wheels, the build read from the model (2026-10-04). 2: surgical-tubing spokes and staged
 * spoked rollers, what a wheel's shaft carries, gears meshed with a wheel's, a wheel's axle along x
 * (2026-10-04, Offset Robotics' concept robot). 3: a flywheel's thickness read along its own axle, a turret
 * ring reaching its launcher, box tubes (2026-10-04). 4: flywheels found before the turret that carries
 * them, a turret's plates by their own reach, a deployed part at whichever end sticks out, a wheel only
 * where something comes down to the floor (2026-10-04). 5: a deployed part's members by contact, not
 * by its box; rings of rollers round a turning hub; rollers at every edge, not only the intake's
 * (2026-11-06). 6: the intake's later stages inside the robot, compliant wheels on plain shafts as well
 * as spoked ones (`findStageRollers`, 2026-11-06). 7: what a turret, ramp or slide carries that its own
 * rule missed (`ridersOf`), a hinged part on its rod (`hingeRod`), both ends of a two-ended intake
 * (2026-11-06). 8: what a lift's stage carries up and the rollers riding it (`liftPayload`), a turret's
 * parts only where they stand on its ring (`onTheRing`), a box tube's last insert on its own stage
 * (2026-11-07). 9: an intake arm the file shows tucked in is the ramp (`findIntakeArm`), swinging on
 * the shaft it names (2026-11-08). 10: that ramp is the wedge's arms beside the intake's arm, which
 * stays with its roller, and the roller on the ramp's shaft does not ride it (2026-11-09). 11: a wheel
 * read from the level it stands at (`wheelGround`), a wheel row only where a ring stands (`wheelRim`),
 * a corner whose spot held no wheel takes the wheel on its side, an intake roller kept beside a wheel's
 * pieces (`rollerOn`) (2026-11-27). 12: a roller's seed no more out of round than a hub (`roundSeeds`), and what
 * stands off an axle and is not round turns only inside a rotor's span (`spinAxle`), a roller on an empty
 * wheel spot's axle is that corner's wheel (`findMoving`), a ball is no flywheel or fold (`dome`), a hinge may be a spinning part's shaft (`planFolds`) (2026-11-29), an odometry pod is no
 * roller (`findMoving`, 2026-12-02). 13: an upright roller reaches down to the element (`findRollerGroups`), a
 * disc on a turret is the launcher's (`readLauncher`), a disc turned in the file is grown along its shaft
 * (`discShaft`), the frame's gear meshed with a turret's ring turns geared to it (`findTurretGears`), and a
 * belt turns the pulley at its other end (`findBeltDriven`) and the motor it runs to from a turret's part rides
 * the turret (`motorBehind`), an intake's mouth is as wide as its rollers (`readBuild`) (2026-12-16); of the
 * discs on a turret one with a hood wins, the hood's slice is the tread's span, a feed cannot cut through the
 * flywheel, and a gear modelled as faces meshes (2026-12-17). 14: a turreted launcher's hood pinned to its
 * mount and driven by a gear or a link tilts with the shot (`findHood`, `ImportSetup.hood`, 2026-12-18).
 * 15: a fold is the deployed part alone, a ring over the flywheels' exit, what rests on a ring, gears read
 * by their teeth, a roller whose shaft runs through a fold's plates (2026-12-19). 16: a turret's throw read off
 * its hood (`turretThrow`, the row's `face`), a ramp stood up on a pair of pivots (`findStowedArm`), a second
 * turret (`readLauncher`'s `second`) (2026-12-20).
 */
export const MOTION_FINDER = 16;

export const isSpin = (r: MotionRole): boolean => SPIN_ROLES.includes(r);
export const isHinge = (r: MotionRole): boolean => HINGE_ROLES.includes(r);
export const isJoint = (r: MotionRole): boolean => JOINT_ROLES.includes(r);

// ---- per-body statistics ------------------------------------------------------------------------

/**
 * Sums over every vertex of every body: count, the coordinate sums, the box and the second moments,
 * indexed by body id. One pass over the parts; what every fit and every "which bodies are near here"
 * question reads before it looks at a single vertex.
 */
export interface BodyStats {
  /** ids that have at least one vertex, ascending */
  ids: number[];
  n: Float64Array;
  /** x, y, z sums */
  s: Float64Array;
  /** xx, xy, xz, yy, yz, zz sums */
  q: Float64Array;
  min: Float64Array;
  max: Float64Array;
  /**
   * WHERE EACH BODY'S VERTICES ARE: runs of consecutive vertices of one body in one part, numbered in
   * the model's own order (part, then vertex). Body b's runs are `runIdx[runStart[b] .. runStart[b+1])`.
   * A question about a few bodies reads only their vertices, not the whole model: on a 7 M-triangle
   * robot a pass over every vertex is ~40 ms, and the roller search asks dozens of them.
   */
  runStart: Uint32Array;
  runIdx: Uint32Array;
  runPart: Uint32Array;
  runFrom: Uint32Array;
  runTo: Uint32Array;
}

const statsCache = new WeakMap<readonly MeshPart[], BodyStats>();

/** the per-body statistics of `parts` (memoised on the array) */
export function bodyStats(parts: readonly MeshPart[]): BodyStats {
  const hit = statsCache.get(parts);
  if (hit) return hit;
  let top = -1;
  for (const p of parts) if (p.body) for (let i = 0; i < p.body.length; i++) if (p.body[i] > top) top = p.body[i];
  const N = top + 1;
  const n = new Float64Array(N);
  const s = new Float64Array(3 * N);
  const q = new Float64Array(6 * N);
  const min = new Float64Array(3 * N).fill(Infinity);
  const max = new Float64Array(3 * N).fill(-Infinity);
  for (const p of parts) {
    if (!p.body) continue;
    const a = p.positions;
    for (let v = 0; v < p.body.length; v++) {
      const b = p.body[v];
      const x = a[3 * v];
      const y = a[3 * v + 1];
      const z = a[3 * v + 2];
      n[b]++;
      s[3 * b] += x;
      s[3 * b + 1] += y;
      s[3 * b + 2] += z;
      q[6 * b] += x * x;
      q[6 * b + 1] += x * y;
      q[6 * b + 2] += x * z;
      q[6 * b + 3] += y * y;
      q[6 * b + 4] += y * z;
      q[6 * b + 5] += z * z;
      if (x < min[3 * b]) min[3 * b] = x;
      if (y < min[3 * b + 1]) min[3 * b + 1] = y;
      if (z < min[3 * b + 2]) min[3 * b + 2] = z;
      if (x > max[3 * b]) max[3 * b] = x;
      if (y > max[3 * b + 1]) max[3 * b + 1] = y;
      if (z > max[3 * b + 2]) max[3 * b + 2] = z;
    }
  }
  const ids: number[] = [];
  for (let b = 0; b < N; b++) if (n[b] > 0) ids.push(b);
  // the runs: counted, then laid out per body (counting sort), each body's in the model's order
  let runs = 0;
  for (const p of parts) if (p.body) for (let v = 0; v < p.body.length; v++) if (v === 0 || p.body[v] !== p.body[v - 1]) runs++;
  const runPart = new Uint32Array(runs);
  const runFrom = new Uint32Array(runs);
  const runTo = new Uint32Array(runs);
  const perBody = new Uint32Array(N + 1);
  let r = -1;
  parts.forEach((p, pi) => {
    if (!p.body) return;
    for (let v = 0; v < p.body.length; v++) {
      if (v === 0 || p.body[v] !== p.body[v - 1]) {
        r++;
        runPart[r] = pi;
        runFrom[r] = v;
        perBody[p.body[v] + 1]++;
      }
      runTo[r] = v + 1;
    }
  });
  for (let b = 0; b < N; b++) perBody[b + 1] += perBody[b];
  const runIdx = new Uint32Array(runs);
  const fill = perBody.slice(0, N);
  for (let k = 0; k < runs; k++) {
    const b = parts[runPart[k]].body![runFrom[k]];
    runIdx[fill[b]++] = k;
  }
  const out = { ids, n, s, q, min, max, runStart: perBody, runIdx, runPart, runFrom, runTo };
  statsCache.set(parts, out);
  return out;
}

/** a set of bodies' summed statistics: count, centroid, covariance (xx xy xz yy yz zz), box */
/** the centre of a set's box: unlike the vertex mean, it does not lean toward where the mesh is dense
 *  (a fanned cap puts half a cylinder's vertices on one point of its rim) */
const boxCentre = (mo: { min: V3; max: V3 }): V3 => [(mo.min[0] + mo.max[0]) / 2, (mo.min[1] + mo.max[1]) / 2, (mo.min[2] + mo.max[2]) / 2];

function setMoments(st: BodyStats, bodies: Iterable<number>): { n: number; c: V3; cov: number[]; min: V3; max: V3 } {
  let n = 0;
  const S = [0, 0, 0];
  const Q = [0, 0, 0, 0, 0, 0];
  const mn: V3 = [Infinity, Infinity, Infinity];
  const mx: V3 = [-Infinity, -Infinity, -Infinity];
  for (const b of bodies) {
    if (b >= st.n.length || !st.n[b]) continue;
    n += st.n[b];
    for (let k = 0; k < 3; k++) {
      S[k] += st.s[3 * b + k];
      mn[k] = Math.min(mn[k], st.min[3 * b + k]);
      mx[k] = Math.max(mx[k], st.max[3 * b + k]);
    }
    for (let k = 0; k < 6; k++) Q[k] += st.q[6 * b + k];
  }
  if (!n) return { n: 0, c: [0, 0, 0], cov: [0, 0, 0, 0, 0, 0], min: [0, 0, 0], max: [0, 0, 0] };
  const c: V3 = [S[0] / n, S[1] / n, S[2] / n];
  const cov = [
    Q[0] / n - c[0] * c[0],
    Q[1] / n - c[0] * c[1],
    Q[2] / n - c[0] * c[2],
    Q[3] / n - c[1] * c[1],
    Q[4] / n - c[1] * c[2],
    Q[5] / n - c[2] * c[2],
  ];
  return { n, c, cov, min: mn, max: mx };
}

/** eigen-decomposition of a symmetric 3×3 (xx xy xz yy yz zz), Jacobi; values descending */
export function eigenSym3(m: readonly number[]): { values: V3; vectors: [V3, V3, V3] } {
  const a = [
    [m[0], m[1], m[2]],
    [m[1], m[3], m[4]],
    [m[2], m[4], m[5]],
  ];
  const v = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ];
  for (let sweep = 0; sweep < 32; sweep++) {
    const off = Math.abs(a[0][1]) + Math.abs(a[0][2]) + Math.abs(a[1][2]);
    if (off < 1e-14 * (Math.abs(a[0][0]) + Math.abs(a[1][1]) + Math.abs(a[2][2]) + 1e-30)) break;
    for (const [p, r] of [
      [0, 1],
      [0, 2],
      [1, 2],
    ] as const) {
      if (Math.abs(a[p][r]) < 1e-300) continue;
      const theta = (a[r][r] - a[p][p]) / (2 * a[p][r]);
      const t = Math.sign(theta || 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
      const c = 1 / Math.sqrt(t * t + 1);
      const s = t * c;
      for (let k = 0; k < 3; k++) {
        const akp = a[k][p];
        const akr = a[k][r];
        a[k][p] = c * akp - s * akr;
        a[k][r] = s * akp + c * akr;
      }
      for (let k = 0; k < 3; k++) {
        const apk = a[p][k];
        const ark = a[r][k];
        a[p][k] = c * apk - s * ark;
        a[r][k] = s * apk + c * ark;
      }
      for (let k = 0; k < 3; k++) {
        const vkp = v[k][p];
        const vkr = v[k][r];
        v[k][p] = c * vkp - s * vkr;
        v[k][r] = s * vkp + c * vkr;
      }
    }
  }
  const order = [0, 1, 2].sort((i, j) => a[j][j] - a[i][i]);
  return {
    values: order.map((i) => a[i][i]) as V3,
    vectors: order.map((i) => norm([v[0][i], v[1][i], v[2][i]])) as [V3, V3, V3],
  };
}

/** snap a direction to the nearest model axis when it is within `deg` of one */
export function snapAxis(a: V3, deg = 10): V3 {
  const cos = Math.cos((deg * Math.PI) / 180);
  for (let k = 0; k < 3; k++) {
    if (Math.abs(a[k]) >= cos) {
      const out: V3 = [0, 0, 0];
      out[k] = Math.sign(a[k]);
      return out;
    }
  }
  return a;
}

/**
 * THE AXLE OF A ROUND PART from its second moments: a part turned about an axis spreads EQUALLY in
 * the two directions across it, so the axis is the principal direction whose spread differs from
 * the other two — the LONGEST for a roller (a long thin cylinder), the SHORTEST for a wheel or a
 * flywheel (a disc). Snapped to a model axis within 10°, since a robot is built square.
 */
export function roundAxis(cov: readonly number[]): V3 {
  const { values, vectors } = eigenSym3(cov);
  const a = values[0] - values[1] > values[1] - values[2] ? vectors[0] : vectors[2];
  return snapAxis(a);
}

/**
 * THE AXIS A PART IS ROUNDEST ABOUT, of its moments' axle (`roundAxis`) and the three model axes: as
 * wide one way across it as the other, with no corner past that width. The moments alone mislead on a
 * part with fins or a dense patch of mesh (2026-10-04: every full-resolution 48 mm Gecko wheel of
 * goBILDA's BIOBUZZ intake came out turning about a near-vertical axis). The moments' axle wins a tie.
 */
function roundestAxis(parts: readonly MeshPart[], bodies: readonly number[], cov: readonly number[]): V3 {
  const first = roundAxis(cov);
  const cands: V3[] = [first];
  for (const a of [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ] as V3[]) {
    if (Math.abs(dot(a, first)) < 0.999) cands.push(a);
  }
  const frames = cands.map((axis) => {
    const e1 = norm(Math.abs(axis[2]) < 0.9 ? cross(axis, [0, 0, 1]) : cross(axis, [1, 0, 0]));
    return { e1, e2: cross(axis, e1), lo: [Infinity, Infinity], hi: [-Infinity, -Infinity], r: 0 };
  });
  const set = new Set(bodies);
  eachVertex(parts, set, (x, y, z) => {
    for (const f of frames) {
      const u = x * f.e1[0] + y * f.e1[1] + z * f.e1[2];
      const v = x * f.e2[0] + y * f.e2[1] + z * f.e2[2];
      if (u < f.lo[0]) f.lo[0] = u;
      if (u > f.hi[0]) f.hi[0] = u;
      if (v < f.lo[1]) f.lo[1] = v;
      if (v > f.hi[1]) f.hi[1] = v;
    }
  });
  eachVertex(parts, set, (x, y, z) => {
    for (const f of frames) {
      const u = x * f.e1[0] + y * f.e1[1] + z * f.e1[2] - (f.lo[0] + f.hi[0]) / 2;
      const v = x * f.e2[0] + y * f.e2[1] + z * f.e2[2] - (f.lo[1] + f.hi[1]) / 2;
      const r = u * u + v * v;
      if (r > f.r) f.r = r;
    }
  });
  const score = frames.map((f) => {
    const w1 = (f.hi[0] - f.lo[0]) / 2;
    const w2 = (f.hi[1] - f.lo[1]) / 2;
    const w = Math.max(w1, w2, 1e-9);
    return Math.abs(w1 - w2) / w + Math.max(0, Math.sqrt(f.r) / w - 1);
  });
  let best = 0;
  for (let k = 1; k < cands.length; k++) if (score[k] < score[best] - 0.02) best = k;
  // ...but a model axis within 20° of the moments' axle that the part is about as round about (0.03)
  // is the axle: a robot is built square, and a gear's teeth or a set screw lean its moments
  // (goBILDA's 6WD drive gears fit 12° off their shaft, and a click on one took a chain and a gearbox)
  if (best === 0) {
    for (let k = 1; k < cands.length; k++) if (Math.abs(dot(cands[k], first)) >= SQUARE_COS && score[k] <= score[0] + 0.03) return cands[k];
  }
  return cands[best];
}

/** within 20° of a model axis (`roundestAxis`) */
const SQUARE_COS = Math.cos((20 * Math.PI) / 180);

/**
 * visit every vertex of the bodies in `set`: (x, y, z, body), in the model's own order (part, then
 * vertex), reading only those bodies' runs (`BodyStats.runIdx`)
 */
export function eachVertex(parts: readonly MeshPart[], set: ReadonlySet<number>, f: (x: number, y: number, z: number, b: number) => void): void {
  if (!set.size) return;
  const st = bodyStats(parts);
  const runs: number[] = [];
  for (const b of set) if (b < st.n.length) for (let k = st.runStart[b]; k < st.runStart[b + 1]; k++) runs.push(st.runIdx[k]);
  // runs are numbered in the model's order, so sorted they visit the vertices as a full pass would
  runs.sort((x, y) => x - y);
  for (const k of runs) {
    const p = parts[st.runPart[k]];
    const a = p.positions;
    const body = p.body!;
    for (let v = st.runFrom[k]; v < st.runTo[k]; v++) f(a[3 * v], a[3 * v + 1], a[3 * v + 2], body[v]);
  }
}

/** a round part's axle: its direction, the point on it mid-way along the part, and its radius */
export function fitRound(parts: readonly MeshPart[], bodies: readonly number[], axisHint?: V3): { axis: V3; pivot: V3; radius: number } | null {
  const st = bodyStats(parts);
  const mo = setMoments(st, bodies);
  if (mo.n < 3) return null;
  const axis = axisHint ?? roundestAxis(parts, bodies, mo.cov);
  // the centre: mid-way along the axis, and across it the middle of the box the part spans in the
  // two directions square to the axis (the centroid of a lopsided hub is off its own axle)
  const e1 = norm(Math.abs(axis[2]) < 0.9 ? cross(axis, [0, 0, 1]) : cross(axis, [1, 0, 0]));
  const e2 = cross(axis, e1);
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  const set = new Set(bodies);
  eachVertex(parts, set, (x, y, z) => {
    const p: V3 = [x, y, z];
    const d = [dot(p, axis), dot(p, e1), dot(p, e2)];
    for (let k = 0; k < 3; k++) {
      if (d[k] < lo[k]) lo[k] = d[k];
      if (d[k] > hi[k]) hi[k] = d[k];
    }
  });
  const mid = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2];
  const pivot = add(add(scale(axis, mid[0]), scale(e1, mid[1])), scale(e2, mid[2]));
  let radius = 0;
  eachVertex(parts, set, (x, y, z) => {
    const r = sub([x, y, z], pivot);
    const along = dot(r, axis);
    const rr = Math.hypot(r[0] - axis[0] * along, r[1] - axis[1] * along, r[2] - axis[2] * along);
    if (rr > radius) radius = rr;
  });
  return { axis, pivot, radius };
}

/** a shaft carrying a spinning part: across its axle no wider than this, inches */
const OWN_SHAFT_ACROSS_IN = 0.7;
/** ...at least this long */
const OWN_SHAFT_MIN_IN = 1;
/** ...its centreline within this of the fitted axle (a box-middle fit is off by a fraction of the part) */
const OWN_SHAFT_NEAR_IN = 0.6;

/**
 * ⚠️ **A SPINNING PART TURNS ABOUT ITS SHAFT, NOT ABOUT THE MIDDLE OF ITS BOX** (owner, 2026-11-06:
 * "One of the intake rollers are also spinning around the wrong axis"). `fitRound`'s centre is the
 * middle of the box the part spans across its axle, and a part that is not centrally symmetric has
 * its box off its axle: three paddles 120° apart put a roller's box off its shaft, and it
 * orbited instead of spinning in place (an odd-count mecanum wheel does the same, by less). A shaft is
 * centrally symmetric (round, hex, REX), so when the group carries one, a slender body along the
 * axle (no wider than `OWN_SHAFT_ACROSS_IN`, at least `OWN_SHAFT_MIN_IN` long, within
 * `OWN_SHAFT_NEAR_IN` of the fit), the axle runs down its centreline, and the radius is measured
 * from there. Without one, the fit stands.
 *
 * ⚠️ **AND ALONG THE SHAFT'S DIRECTION** (owner, 2026-11-29: a flywheel spinning "at a weird point").
 * The fit's direction comes from the group's second moments, which count VERTICES, so dense hardware
 * off the axle (threaded bolts, a hub's set screws) leans it; snapping to a model axis catches that only
 * on an axle built square, and a launcher on a turret turned in the file is not square. The shaft's own
 * long axis is its centreline whatever is round it, so the axle takes that direction (snapped to a
 * model axis within `OWN_SHAFT_SNAP_DEG`) when it is within `OWN_SHAFT_TILT_DEG` of the fit. A leaned
 * fit does not see a long shaft as slender, so when none is slender across the fit, one is looked for
 * across its own long axis. A part whose fit already runs along its shaft is unchanged.
 */
function onOwnShaft(parts: readonly MeshPart[], st: BodyStats, bodies: readonly number[], fit: { axis: V3; pivot: V3; radius: number }): { axis: V3; pivot: V3; radius: number } {
  const tiltMax = Math.cos((OWN_SHAFT_TILT_DEG * Math.PI) / 180);
  const longAxis = (b: number): V3 => shaftAxis(parts, st, b, fit.axis);
  // the shaft as the fit sees it; else one read along its own axis, which a leaned fit does not see as
  // slender (a 5-in shaft 8° off is an inch across the fit's line)
  let shaft = ownShaft(parts, bodies, fit, fit.axis);
  if (!shaft) {
    // each body slender along its own axis near the fit's; then all of them read together along the
    // longest one's axis, so a bolt circle is still seen as a pattern
    const lean: { b: number; v: V3; len: number }[] = [];
    for (const b of bodies) {
      if (b >= st.n.length || !st.n[b]) continue;
      if (Math.max(st.max[3 * b] - st.min[3 * b], st.max[3 * b + 1] - st.min[3 * b + 1], st.max[3 * b + 2] - st.min[3 * b + 2]) < OWN_SHAFT_MIN_IN) continue;
      const v = longAxis(b);
      if (dot(v, fit.axis) < tiltMax) continue;
      const s = ownShaft(parts, [b], fit, v);
      if (s) lean.push({ b, v, len: s.len });
    }
    if (lean.length) {
      const top = lean.reduce((x, y) => (y.len > x.len ? y : x));
      shaft = ownShaft(parts, lean.map((x) => x.b), fit, top.v);
    }
  }
  if (!shaft) return fit;
  // the axle runs along the shaft's own direction when that is within the gate of the fit
  const dir = longAxis(shaft.b);
  const a = dot(dir, fit.axis) >= tiltMax ? dir : fit.axis;
  // its centreline across that direction
  const line = ownShaft(parts, [shaft.b], fit, a, false) ?? shaft;
  const e1 = norm(Math.abs(a[2]) < 0.9 ? cross(a, [0, 0, 1]) : cross(a, [1, 0, 0]));
  const e2 = cross(a, e1);
  const pivot = add(add(scale(a, dot(fit.pivot, a)), scale(e1, line.m1)), scale(e2, line.m2));
  let radius = 0;
  eachVertex(parts, new Set(bodies), (x, y, z) => {
    const r = sub([x, y, z], pivot);
    const along = dot(r, a);
    const rr = Math.hypot(r[0] - a[0] * along, r[1] - a[1] * along, r[2] - a[2] * along);
    if (rr > radius) radius = rr;
  });
  return { axis: a, pivot, radius };
}

/**
 * a body's own long axis, the same way up as `toward`, snapped: the line through the middles of its two
 * end sections (a shaft is centrally symmetric at every section, so a groove, a flat or a denser end
 * leaves it alone; its vertex moments lean a fraction of a degree on them)
 */
function shaftAxis(parts: readonly MeshPart[], st: BodyStats, b: number, toward: V3): V3 {
  let v = eigenSym3(setMoments(st, [b]).cov).vectors[0];
  for (let pass = 0; pass < 2; pass++) v = endsLine(parts, b, v) ?? v;
  return snapAxis(dot(v, toward) < 0 ? scale(v, -1) : v, OWN_SHAFT_SNAP_DEG);
}

/**
 * ⚠️ **A DISC TURNED IN THE FILE IS GROWN ALONG ITS SHAFT** (2026-12-16). `fitRound` takes a model axis
 * within 20° of a part's moments when the part is about as round about it (`roundestAxis`), and a finned
 * flywheel on a turret turned in the file is: its axle was read along the model axis, `spinAxle` grew
 * it along that line and left its own shaft behind, and the spin then leaned on the fins' vertices
 * (a few degrees off). The shaft through the disc says where its axle is: a slender body, at least
 * `OWN_SHAFT_MIN_IN` long, whose box holds the disc's centre, whose own long axis is within 20° of the fit
 * (`SQUARE_COS`) and whose centreline passes within `OWN_SHAFT_NEAR_IN` of it (`ownShaft`). Its line, when
 * it is more than `OWN_SHAFT_SNAP_DEG` off the fit; null when there is none or it runs along the fit (a
 * robot built square is unchanged).
 */
function discShaft(parts: readonly MeshPart[], st: BodyStats, disc: number, used: ReadonlySet<number>): { axis: V3; pivot: V3 } | null {
  const fit = fitRound(parts, [disc]);
  if (!fit) return null;
  const p = fit.pivot;
  const slack = OWN_SHAFT_NEAR_IN;
  let best: { axis: V3; pivot: V3; len: number } | null = null;
  for (const b of st.ids) {
    if (b === disc || used.has(b)) continue;
    let inside = true;
    for (let k = 0; k < 3 && inside; k++) inside = st.min[3 * b + k] - slack <= p[k] && p[k] <= st.max[3 * b + k] + slack;
    if (!inside) continue;
    if (Math.max(st.max[3 * b] - st.min[3 * b], st.max[3 * b + 1] - st.min[3 * b + 1], st.max[3 * b + 2] - st.min[3 * b + 2]) < OWN_SHAFT_MIN_IN) continue;
    const v = shaftAxis(parts, st, b, fit.axis);
    const cos = dot(v, fit.axis);
    if (cos < SQUARE_COS || cos >= Math.cos((OWN_SHAFT_SNAP_DEG * Math.PI) / 180)) continue;
    const s = ownShaft(parts, [b], fit, v);
    if (!s || (best && s.len <= best.len)) continue;
    const e1 = norm(Math.abs(v[2]) < 0.9 ? cross(v, [0, 0, 1]) : cross(v, [1, 0, 0]));
    const e2 = cross(v, e1);
    best = { axis: v, pivot: add(add(scale(v, dot(p, v)), scale(e1, s.m1)), scale(e2, s.m2)), len: s.len };
  }
  return best ? { axis: best.axis, pivot: best.pivot } : null;
}

/** a shaft's end sections: this share of its length at each end (`endsLine`) */
const SHAFT_END_SHARE = 0.15;

/**
 * the direction from the middle of body `b`'s section at one end to the middle of its section at the other,
 * along about `v`: each section is the vertices within `SHAFT_END_SHARE` of the length of that end, its
 * middle the middle of their box across `v`; null when either end has no vertex
 */
function endsLine(parts: readonly MeshPart[], b: number, v: V3): V3 | null {
  const a = norm(v);
  const e1 = norm(Math.abs(a[2]) < 0.9 ? cross(a, [0, 0, 1]) : cross(a, [1, 0, 0]));
  const e2 = cross(a, e1);
  const set = new Set([b]);
  let lo = Infinity;
  let hi = -Infinity;
  eachVertex(parts, set, (x, y, z) => {
    const t = x * a[0] + y * a[1] + z * a[2];
    if (t < lo) lo = t;
    if (t > hi) hi = t;
  });
  const cut = (hi - lo) * SHAFT_END_SHARE;
  if (!(cut > 0)) return null;
  // per end: along sum and count, and the box across
  const ends = [0, 1].map(() => ({ t: 0, n: 0, u0: Infinity, u1: -Infinity, w0: Infinity, w1: -Infinity }));
  eachVertex(parts, set, (x, y, z) => {
    const t = x * a[0] + y * a[1] + z * a[2];
    const k = t <= lo + cut ? 0 : t >= hi - cut ? 1 : -1;
    if (k < 0) return;
    const s = ends[k];
    const u = x * e1[0] + y * e1[1] + z * e1[2];
    const w = x * e2[0] + y * e2[1] + z * e2[2];
    s.t += t;
    s.n++;
    if (u < s.u0) s.u0 = u;
    if (u > s.u1) s.u1 = u;
    if (w < s.w0) s.w0 = w;
    if (w > s.w1) s.w1 = w;
  });
  if (!ends[0].n || !ends[1].n) return null;
  const mid = (s: (typeof ends)[number]): V3 => add(add(scale(a, s.t / s.n), scale(e1, (s.u0 + s.u1) / 2)), scale(e2, (s.w0 + s.w1) / 2));
  const d = sub(mid(ends[1]), mid(ends[0]));
  const l = Math.hypot(d[0], d[1], d[2]);
  return l > 1e-9 ? scale(d, 1 / l) : null;
}

/** a shaft's direction is taken within this of the group's fitted axle, degrees (`onOwnShaft`): as far as
 *  `roundestAxis` may have moved the fit onto a model axis (`SQUARE_COS`). A stored axle is read again on
 *  load only within the same (`restoreSpinLines`) */
export const OWN_SHAFT_TILT_DEG = 20;
/** ...snapped to a model axis within this, degrees (a mesh's own asymmetry; a robot is built square) */
const OWN_SHAFT_SNAP_DEG = 1;

/**
 * the longest shaft among `bodies` along `a` (slender across it, long along it, its centreline near the
 * fit's), and that centreline across `a`; `strict` false reads one body's centreline however it lies
 */
function ownShaft(parts: readonly MeshPart[], bodies: readonly number[], fit: { pivot: V3 }, a: V3, strict = true): { b: number; len: number; m1: number; m2: number } | null {
  const e1 = norm(Math.abs(a[2]) < 0.9 ? cross(a, [0, 0, 1]) : cross(a, [1, 0, 0]));
  const e2 = cross(a, e1);
  // the box of each body in the axle's own frame, from its vertices (a box in the model's axes is not
  // one in the axle's when the axle is skewed)
  const set = new Set(bodies);
  const lo = new Map<number, V3>();
  const hi = new Map<number, V3>();
  eachVertex(parts, set, (x, y, z, b) => {
    const p: V3 = [x, y, z];
    const d: V3 = [dot(p, a), dot(p, e1), dot(p, e2)];
    const l = lo.get(b);
    const h = hi.get(b);
    if (!l || !h) {
      lo.set(b, [...d]);
      hi.set(b, [...d]);
      return;
    }
    for (let k = 0; k < 3; k++) {
      if (d[k] < l[k]) l[k] = d[k];
      if (d[k] > h[k]) h[k] = d[k];
    }
  });
  const c1 = dot(fit.pivot, e1);
  const c2 = dot(fit.pivot, e2);
  const found: { b: number; len: number; m1: number; m2: number; w: number }[] = [];
  for (const b of bodies) {
    const l = lo.get(b);
    const h = hi.get(b);
    if (!l || !h) continue;
    const len = h[0] - l[0];
    const m1 = (l[1] + h[1]) / 2;
    const m2 = (l[2] + h[2]) / 2;
    if (strict && (h[1] - l[1] > OWN_SHAFT_ACROSS_IN || h[2] - l[2] > OWN_SHAFT_ACROSS_IN || len < OWN_SHAFT_MIN_IN || Math.hypot(m1 - c1, m2 - c2) > OWN_SHAFT_NEAR_IN)) continue;
    found.push({ b, len, m1, m2, w: Math.max(h[1] - l[1], h[2] - l[2]) });
  }
  // ⚠️ A BOLT CIRCLE IS NOT A SHAFT: bolts or standoffs through a hub, parallel to its axle, are slender and
  // near it too (2026-11-29: a team robot's mecanum wheel turned about one of its hub bolts instead of
  // its axle). Alike bodies standing off the fit's line in different directions are a pattern round
  // the axle, and none of them is the shaft
  const pattern = (x: (typeof found)[number]): boolean => {
    const ox = Math.hypot(x.m1 - c1, x.m2 - c2);
    if (ox < BOLT_CIRCLE_MIN_IN) return false;
    return found.some((y) => {
      if (y === x) return false;
      const oy = Math.hypot(y.m1 - c1, y.m2 - c2);
      if (Math.abs(oy - ox) > BOLT_CIRCLE_ALIKE_IN || Math.abs(y.len - x.len) > BOLT_CIRCLE_ALIKE_IN || Math.abs(y.w - x.w) > BOLT_CIRCLE_ALIKE_IN) return false;
      const cos = ((x.m1 - c1) * (y.m1 - c1) + (x.m2 - c2) * (y.m2 - c2)) / (ox * oy);
      return cos < BOLT_CIRCLE_COS;
    });
  };
  let best: { b: number; len: number; m1: number; m2: number } | null = null;
  for (const x of found) {
    if (strict && pattern(x)) continue;
    if (!best || x.len > best.len) best = { b: x.b, len: x.len, m1: x.m1, m2: x.m2 };
  }
  return best;
}

/** a body this far off the fit's line can be one of a pattern round the axle (`ownShaft`), inches */
const BOLT_CIRCLE_MIN_IN = 0.15;
/** ...alike to another (its distance from the line, its length and its width) within this, inches */
const BOLT_CIRCLE_ALIKE_IN = 0.05;
/** ...that stands off the line in a direction at least 30° from its own */
const BOLT_CIRCLE_COS = Math.cos((30 * Math.PI) / 180);

// ---- picking: a click on one body → everything on its axle ---------------------------------------

/** how far a body's centre may sit off the seed's axle and still be on it, inches */
const COAXIAL_TOL_IN = 0.4;
/** a roller's or flywheel's axle carries nothing wider than this from its line, inches */
const AXLE_RADIUS_IN = 3.25;
/** the parts on one shaft follow each other along it: one more than this past the rest is on another
 *  shaft that only shares the line (the far side of the robot), inches */
const AXLE_GAP_IN = 0.4;
/** a SHAFT: on the axle and no wider than this from its line, inches (a 1/2-in hex is 0.29) */
const SHAFT_R_IN = 0.35;
/** a wheel's shaft is at most this long, inches */
const SHAFT_MAX_IN = 10;

/**
 * The bodies that turn WITH `seed` (a click while picking a spinning part), read off the biggest round
 * part on its line or around it (`leadOnAxle`). A WHEEL is what turns with it in its own cylinder
 * (`wheelBodies`; the other side's wheel is often on the same line); a roller or a flywheel takes its
 * shaft and everything on it (`spinAxle`), never the motor that drives it. The clicked body is always
 * in it, but for a click on a motor's own part, which takes that part alone.
 */
export function coaxialBodies(parts: readonly MeshPart[], seed: number, role: MotionRole): number[] {
  const st = bodyStats(parts);
  // a click on a SPOKE is read off its star's axle
  if (role !== 'wheel') {
    const star = starAxle(parts, seed);
    const hub = star ? bodyOnLine(st, star.pivot, star.axis, new Set()) : -1;
    if (star && hub >= 0) {
      const g = spinAxle(parts, hub, star);
      if (!g.motor) return [...new Set([...g.bodies, seed])].sort((a, b) => a - b);
    }
  }
  const fit = fitRound(parts, [seed]);
  if (!fit) return [seed];
  // a click on a small part of it (its shaft, its hub, a screw) is read off the biggest round part on
  // that part's line: from the shaft alone, the gearbox it runs into looked attached (measured)
  const lead = leadOnAxle(parts, st, seed, fit);
  const lf = lead === seed ? fit : (fitRound(parts, [lead]) ?? fit);
  if (role === 'wheel') {
    // a gear, sprocket or pulley the wheel's shaft carries is read off the wheel itself; its radius is
    // read off the part, so the measured slack (a catalogue wheel's took the frame screws beside Offset
    // Robotics' mecanum wheels, 0.1 in past their rollers)
    const wf = wheelOnLine(parts, st, seed, lf) ?? wheelAround(parts, st, seed) ?? lf;
    const keep = new Set(wheelBodies(parts, st, wf.pivot, wf.axis, wf.radius, new Set(), WHEEL_SLACK_IN.measured));
    keep.add(seed);
    return [...keep].sort((a, b) => a - b);
  }
  const g = spinAxle(parts, seed);
  // a click on the motor itself takes that one part: the player asked for it
  if (g.motor) return [seed];
  if (lead === seed) return g.bodies;
  const h = spinAxle(parts, lead);
  return h.motor ? g.bodies : [...new Set([...h.bodies, seed])].sort((a, b) => a - b);
}

/**
 * The WHEEL on `fit`'s line, for a click on something its shaft carries: the biggest part round about
 * that line that stands on the floor (within 0.35 in of it), within `SHAFT_CARRY_IN` and
 * `LEAD_REACH_IN` of the clicked part along it. Only on a level line, and only bigger than what was
 * clicked: a motor on the line never stands on the floor. Null when there is none.
 */
function wheelOnLine(parts: readonly MeshPart[], st: BodyStats, seed: number, fit: { axis: V3; pivot: V3; radius: number }): { axis: V3; pivot: V3; radius: number } | null {
  const { axis, pivot } = fit;
  if (Math.abs(axis[2]) > 0.2) return null;
  const lo = dot(sub([st.min[3 * seed], st.min[3 * seed + 1], st.min[3 * seed + 2]], pivot), axis);
  const hi = dot(sub([st.max[3 * seed], st.max[3 * seed + 1], st.max[3 * seed + 2]], pivot), axis);
  const reach = Math.max(Math.abs(lo), Math.abs(hi)) + LEAD_REACH_IN + SHAFT_CARRY_IN;
  let best: { axis: V3; pivot: V3; radius: number } | null = null;
  for (const b of st.ids) {
    if (st.min[3 * b + 2] > 0.35) continue;
    const d = sub([(st.min[3 * b] + st.max[3 * b]) / 2, (st.min[3 * b + 1] + st.max[3 * b + 1]) / 2, (st.min[3 * b + 2] + st.max[3 * b + 2]) / 2], pivot);
    const al = dot(d, axis);
    if (Math.abs(al) > reach || Math.hypot(d[0] - axis[0] * al, d[1] - axis[1] * al, d[2] - axis[2] * al) > COAXIAL_TOL_IN) continue;
    const f = axleFits(parts, st, new Set([b]), pivot, axis).get(b)!;
    if (f.rMax <= Math.max(fit.radius, best?.radius ?? 0) || !roundAboutAxle(f)) continue;
    best = { axis, pivot: add(pivot, scale(axis, (f.lo + f.hi) / 2)), radius: f.rMax };
  }
  return best;
}

/**
 * The WHEEL a clicked part lies in when it is on no wheel's line (a mecanum's roller, its pin: their
 * own axles lean 45°): the biggest part standing on the floor, round about a level model axis, whose
 * cylinder (its radius and 0.2 in, its span along the axle) holds the clicked part's centre. On
 * Offset Robotics' mecanum wheels a roller's own line ran into the odometry pod beside the wheel.
 */
function wheelAround(parts: readonly MeshPart[], st: BodyStats, seed: number): { axis: V3; pivot: V3; radius: number } | null {
  const c: V3 = [(st.min[3 * seed] + st.max[3 * seed]) / 2, (st.min[3 * seed + 1] + st.max[3 * seed + 1]) / 2, (st.min[3 * seed + 2] + st.max[3 * seed + 2]) / 2];
  let best: { axis: V3; pivot: V3; radius: number } | null = null;
  for (const b of st.ids) {
    if (st.min[3 * b + 2] > 0.35) continue;
    const h = st.max[3 * b + 2] - st.min[3 * b + 2];
    const bc: V3 = [(st.min[3 * b] + st.max[3 * b]) / 2, (st.min[3 * b + 1] + st.max[3 * b + 1]) / 2, (st.min[3 * b + 2] + st.max[3 * b + 2]) / 2];
    if (h < 1 || Math.hypot(c[0] - bc[0], c[1] - bc[1], c[2] - bc[2]) > h / 2 + 0.5) continue;
    for (const axis of [
      [0, 1, 0],
      [1, 0, 0],
    ] as V3[]) {
      const f = axleFits(parts, st, new Set([b]), bc, axis).get(b)!;
      if (!roundAboutAxle(f) || f.rMax < 0.4 * h || (best && f.rMax <= best.radius)) continue;
      const d = sub(c, bc);
      const al = dot(d, axis);
      if (al < f.lo - WHEEL_HALF_WIDTH_IN || al > f.hi + WHEEL_HALF_WIDTH_IN || Math.hypot(d[0] - axis[0] * al, d[1] - axis[1] * al, d[2] - axis[2] * al) > f.rMax + WHEEL_SLACK_IN.measured) continue;
      best = { axis, pivot: bc, radius: f.rMax };
    }
  }
  return best;
}

/** how far along a clicked part's axle its lead part may be, past its own span, inches */
const LEAD_REACH_IN = 1.5;
/** a small clicked part this far outside a round part's box is still against it (a hub screw), inches */
const LEAD_PAD_IN = 0.3;

/** the biggest part ROUND about `seed`'s axle (`fit`) near it along it, else `seed` itself */
function leadOnAxle(parts: readonly MeshPart[], st: BodyStats, seed: number, fit: { axis: V3; pivot: V3 }): number {
  const { axis, pivot } = fit;
  const lo = dot(sub([st.min[3 * seed], st.min[3 * seed + 1], st.min[3 * seed + 2]], pivot), axis);
  const hi = dot(sub([st.max[3 * seed], st.max[3 * seed + 1], st.max[3 * seed + 2]], pivot), axis);
  const reach = Math.max(Math.abs(lo), Math.abs(hi)) + LEAD_REACH_IN;
  const cand = new Set<number>([seed]);
  for (const b of st.ids) {
    const d = sub([(st.min[3 * b] + st.max[3 * b]) / 2, (st.min[3 * b + 1] + st.max[3 * b + 1]) / 2, (st.min[3 * b + 2] + st.max[3 * b + 2]) / 2], pivot);
    const al = dot(d, axis);
    if (Math.abs(al) <= reach && Math.hypot(d[0] - axis[0] * al, d[1] - axis[1] * al, d[2] - axis[2] * al) <= COAXIAL_TOL_IN) cand.add(b);
  }
  const fits = axleFits(parts, st, cand, pivot, axis);
  let best = seed;
  let top = fits.get(seed)!.rMax;
  for (const [b, f] of fits) if (f.rMax > top + 0.05 && f.off <= COAXIAL_TOL_IN && roundAboutAxle(f)) {
    top = f.rMax;
    best = b;
  }
  // a small part OFF the axle (a screw through a gear, a mecanum's roller) is on no line of its own:
  // its lead is the round part it lies inside, about that part's own axle
  const sc: V3 = [(st.min[3 * seed] + st.max[3 * seed]) / 2, (st.min[3 * seed + 1] + st.max[3 * seed + 1]) / 2, (st.min[3 * seed + 2] + st.max[3 * seed + 2]) / 2];
  const ext = (b: number): number => Math.max(st.max[3 * b] - st.min[3 * b], st.max[3 * b + 1] - st.min[3 * b + 1], st.max[3 * b + 2] - st.min[3 * b + 2]);
  if (ext(seed) >= FASTENER_IN) return best;
  for (const b of st.ids) {
    if (b === seed || ext(b) <= ext(seed) || ![0, 1, 2].every((k) => sc[k] >= st.min[3 * b + k] - LEAD_PAD_IN && sc[k] <= st.max[3 * b + k] + LEAD_PAD_IN)) continue;
    const f = fitRound(parts, [b]);
    if (!f || f.radius <= top + 0.05) continue;
    const ff = axleFits(parts, st, new Set([b, seed]), f.pivot, f.axis);
    const own = ff.get(b)!;
    const s = ff.get(seed)!;
    // inside its radius, and in or against its span (a hub screw stands out of a flywheel's face)
    if (roundAboutAxle(own) && s.hi >= own.lo - 0.05 && s.lo <= own.hi + 0.05 && s.rMax <= own.rMax + 0.05) {
      top = f.radius;
      best = b;
    }
  }
  return best;
}

/**
 * EVERYTHING ON `seed`'s AXLE THAT TURNS WITH IT (a roller, a flywheel, a gear): the shaft and what is
 * on it, as one run along the axle (`AXLE_GAP_IN`). A body larger than a fastener turns with it only
 * when it is ROUND about the axle (2026-10-03, owner: "the auto-detector combines a static channel and
 * a gear into one component": a channel the shaft runs along is centred on it too). A MOTOR on the
 * axle never does (`axleMotors`, 2026-10-04): its can, gearbox, shield and end cap stay, its output
 * shaft turns. Nor do its SPOKES stand still (`spokesAbout`: surgical tubing on hubs). `motor` says the
 * seed is itself part of a motor. `line`: the axle when it is known (a star of spokes'), else the
 * seed's own (`fitRound`). `driven`: the seed is known to turn (it meshes with a wheel's gear), so it
 * is never taken for a motor's part.
 */
export function spinAxle(parts: readonly MeshPart[], seed: number, line?: { axis: V3; pivot: V3 }, driven = false): { bodies: number[]; motor: boolean } {
  const st = bodyStats(parts);
  const fit = line ? { ...line, radius: axleFits(parts, st, new Set([seed]), line.pivot, line.axis).get(seed)!.rMax } : fitRound(parts, [seed]);
  if (!fit) return { bodies: [seed], motor: false };
  const { axis, pivot } = fit;
  const reach = Math.max(AXLE_RADIUS_IN, fit.radius + 0.25);
  const cand = new Set<number>();
  for (const b of st.ids) {
    if (b === seed) continue;
    // on the axle by its BOX centre (a motor can's vertices crowd round its terminals, off its axle)
    const bd = sub([(st.min[3 * b] + st.max[3 * b]) / 2, (st.min[3 * b + 1] + st.max[3 * b + 1]) / 2, (st.min[3 * b + 2] + st.max[3 * b + 2]) / 2], pivot);
    const bal = dot(bd, axis);
    // (whether it turns ABOUT this axle is its roundness about it, below: its own principal axes are
    // no guide for a part as long as it is wide, a gearbox barrel, a shield)
    if (Math.hypot(bd[0] - axis[0] * bal, bd[1] - axis[1] * bal, bd[2] - axis[2] * bal) <= COAXIAL_TOL_IN) cand.add(b);
  }
  const fits = axleFits(parts, st, new Set([seed, ...cand]), pivot, axis);
  // nothing that reaches past the axle's own radius: a side plate the shaft runs through is centred
  // on it too, and it does not turn
  const near = [...cand].filter((b) => fits.get(b)!.rMax <= reach);
  const nearFits = new Map([seed, ...near].map((b) => [b, fits.get(b)!]));
  const sf = fits.get(seed)!;
  // the seed is a motor's own part (its can, gearbox, face, shield, end cap) or inside one (a bearing);
  // a seed known to be DRIVEN (a gear meshed with a wheel's) is never one, however close to the face
  if (axleMotors(nearFits, new Set(driven ? [seed] : [])).some((m) => m.members.has(seed) || (sf.lo >= m.lo - 0.05 && sf.hi <= m.hi + 0.05))) return { bodies: [seed], motor: true };
  const motors = axleMotors(nearFits, attachedTo(nearFits, seed));
  const out = motorExclusions(nearFits, motors, sf.lo, sf.hi);
  // ⚠️ WHAT STANDS OFF THE AXLE AND IS NOT ROUND TURNS ONLY INSIDE A ROTOR'S SPAN (2026-11-29). A motor
  // too small for `axleMotors` (a gearmotor a half inch across) has its gearbox screws and its connector
  // within `COAXIAL_TOL_IN` of its output axle, and they passed as fasteners: they turned with the
  // pinion and leaned its fitted axle. A screw that turns is held IN something that turns (a hub's,
  // a collar's, a pulley's); one beside every rotor along the axle is the frame's or the motor's
  // the rotors: the seed and what is centred on the axle, wider than a shaft, short along it or sleeved
  // over the shaft (a gear, a hub, a pulley, a collar, a coupler); the bare shaft holds no screw
  const centred = near.filter((b) => !out.has(b) && fits.get(b)!.off <= OFF_AXLE_IN);
  const long = (f: AxleFit): boolean => f.rMax <= SHAFT_R_IN && f.hi - f.lo > ROTOR_SHORT_IN;
  const bare = Math.min(Infinity, ...centred.map((b) => fits.get(b)!).filter(long).map((f) => f.rMax));
  const rotors = [seed, ...centred.filter((b) => !long(fits.get(b)!) || fits.get(b)!.rMax > bare + ROTOR_SLEEVE_IN)]
    .map((b) => ({ lo: fits.get(b)!.lo, hi: fits.get(b)!.hi, r: fits.get(b)!.rMax }))
    .sort((a, b) => a.lo - b.lo);
  // stacked ones are one (a pulley against a wheel: a screw runs through both)
  const stacks: { lo: number; hi: number; r: number }[] = [];
  for (const x of rotors) {
    const last = stacks[stacks.length - 1];
    if (last && x.lo <= last.hi + ROTOR_JOIN_IN) {
      last.hi = Math.max(last.hi, x.hi);
      last.r = Math.max(last.r, x.r);
    } else stacks.push({ ...x });
  }
  // in one: within its span (and a head's height past it) and its reach
  const inSpan = (f: AxleFit): boolean => stacks.some((r) => f.lo >= r.lo - ROTOR_PROUD_IN && f.hi <= r.hi + ROTOR_PROUD_IN && f.rMax <= r.r + ROTOR_REACH_IN);
  // beside the axle: off it, not round about it, outside every rotor's span, and on ONE side of it (a
  // piece that wraps round the axle, a lobed spacer, a hub's own parts, is on it however it is centred)
  const beside = new Set(near.filter((b) => {
    const f = fits.get(b)!;
    return !out.has(b) && f.off > OFF_AXLE_IN && !roundAboutAxle(f) && !inSpan(f);
  }));
  if (beside.size) for (const b of wrapsAxle(parts, beside, pivot, axis)) beside.delete(b);
  // larger than a fastener, it is round about the axle (a gear, a wheel, a spacer) or small (a hub
  // with a square flange): a channel or a pillow block is neither
  const round = near.filter((b) => {
    const f = fits.get(b)!;
    return !out.has(b) && !beside.has(b) && (f.ext < FASTENER_IN || f.rMax <= HUB_R_IN || roundAboutAxle(f));
  });
  const res = alongAxle(fits, seed, round);
  const turning = [...res].map((b) => fits.get(b)!);
  for (const b of insideRotors(parts, st, turning, pivot, axis, (x) => res.has(x) || out.has(x) || fits.has(x))) res.add(b);
  // its SPOKES, which stand out past every round part on it
  const lo = Math.min(...turning.map((f) => f.lo));
  const hi = Math.max(...turning.map((f) => f.hi));
  const rAt = (al: number): number => Math.max(SHAFT_R_IN, ...turning.filter((f) => al >= f.lo - 0.1 && al <= f.hi + 0.1).map((f) => f.rMax));
  for (const b of spokesAbout(parts, st, axis, pivot, lo, hi, rAt, (x) => res.has(x) || out.has(x) || fits.has(x))) res.add(b);
  // and the RINGS round it: the rollers of a mecanum or omni wheel on the shaft
  for (const b of ringsAbout(parts, st, [...res], fits, pivot, axis, (x) => res.has(x) || out.has(x) || fits.has(x))) res.add(b);
  return { bodies: [...res].sort((a, b) => a - b), motor: false };
}

/** a body whose box centre is this far off the axle, and is not round about it, turns only inside a
 *  rotor's span (`spinAxle`), inches */
const OFF_AXLE_IN = 0.15;
/** ...that span grown by this at each end (a cap screw's head stands proud of a hub's face), inches */
const ROTOR_PROUD_IN = 0.25;
/** ...rotors this close along the axle are one stack (a pulley against a wheel), inches */
const ROTOR_JOIN_IN = 0.1;
/** ...and within its reach from the axle and this (a screw head on a collar's face), inches */
const ROTOR_REACH_IN = 0.1;
/** a centred body no wider than a shaft holds screws when it is no longer than this (a collar), inches */
const ROTOR_SHORT_IN = 1;
/** ...or when it is this much wider than the barest such body (a sleeve over the shaft), inches */
const ROTOR_SLEEVE_IN = 0.03;

/** the bodies of `bodies` whose points go round the axle through `pivot` along `axis`: no half-plane
 *  through the axle holds them all (36 bins round it, no run of 18 empty) */
function wrapsAxle(parts: readonly MeshPart[], bodies: ReadonlySet<number>, pivot: V3, axis: V3): number[] {
  const e1 = norm(Math.abs(axis[2]) < 0.9 ? cross(axis, [0, 0, 1]) : cross(axis, [1, 0, 0]));
  const e2 = cross(axis, e1);
  const bins = new Map<number, Uint8Array>();
  eachVertex(parts, bodies, (x, y, z, b) => {
    const d = [x - pivot[0], y - pivot[1], z - pivot[2]];
    const u = d[0] * e1[0] + d[1] * e1[1] + d[2] * e1[2];
    const w = d[0] * e2[0] + d[1] * e2[1] + d[2] * e2[2];
    let s = bins.get(b);
    if (!s) bins.set(b, (s = new Uint8Array(36)));
    s[Math.min(35, Math.floor(((Math.atan2(w, u) + Math.PI) / (2 * Math.PI)) * 36))] = 1;
  });
  const out: number[] = [];
  for (const [b, s] of bins) {
    let run = 0;
    let gap = 0;
    for (let k = 0; k < 72; k++) {
      run = s[k % 36] ? 0 : run + 1;
      gap = Math.max(gap, run);
    }
    if (gap < 18) out.push(b);
  }
  return out;
}

/** a ring member reaches at most this past the radius of what turns where it is, inches */
const RING_REACH_IN = 0.35;
/** ring members are alike about the axle to this, inches (their reach in and out, their span along it) */
const RING_TOL_IN = 0.03;
/** a ring member is at least this big, inches: a screw head's knurl, modelled ridge by ridge, is not */
const RING_MIN_IN = 0.15;

/**
 * RINGS ROUND A TURNING PART: three or more bodies ALIKE about the axle (the same reach in and out from
 * it and the same span along it) that go round it (`goesRound`), within the span of the round parts
 * that turn (`turning`), reaching into their radius and at most `RING_REACH_IN` past it. The rollers
 * of a mecanum or omni wheel on an intake shaft are bodies of their own at 45° or tangent, standing
 * past the hub, so neither the axle (`spinAxle`) nor the cylinder (`insideRotors`) takes them, and the
 * hubs turned while their rollers stood still (2026-11-06). Rotational symmetry is what says they turn
 * together, as for a star of spokes. And a ring TOUCHES what turns (its hub, or a ring that does,
 * `touchingPairs`): a motor's face screws round the shaft of the gear on it are alike and go round it,
 * and touch only the motor and its mount (AndyMark's RoBits bots, ridge by ridge of their knurled heads).
 */
function ringsAbout(parts: readonly MeshPart[], st: BodyStats, turningIds: readonly number[], fits: ReadonlyMap<number, AxleFit>, pivot: V3, axis: V3, skip: (b: number) => boolean): number[] {
  const turning = turningIds.map((x) => fits.get(x)).filter((f): f is AxleFit => !!f);
  const rotors = turning.filter((f) => f.rMax > SHAFT_R_IN);
  if (!rotors.length) return [];
  const top = Math.max(...rotors.map((f) => f.rMax));
  const lo = Math.min(...rotors.map((f) => f.lo));
  const hi = Math.max(...rotors.map((f) => f.hi));
  const near = new Set<number>();
  for (const b of st.ids) {
    if (skip(b)) continue;
    const ext = Math.max(st.max[3 * b] - st.min[3 * b], st.max[3 * b + 1] - st.min[3 * b + 1], st.max[3 * b + 2] - st.min[3 * b + 2]);
    if (ext < RING_MIN_IN || ext > 2 * (top + RING_REACH_IN)) continue;
    const d = sub([(st.min[3 * b] + st.max[3 * b]) / 2, (st.min[3 * b + 1] + st.max[3 * b + 1]) / 2, (st.min[3 * b + 2] + st.max[3 * b + 2]) / 2], pivot);
    const al = dot(d, axis);
    if (al < lo - 0.05 || al > hi + 0.05) continue;
    const rc = Math.hypot(d[0] - axis[0] * al, d[1] - axis[1] * al, d[2] - axis[2] * al);
    if (rc >= 0.05 && rc <= top + RING_REACH_IN) near.add(b);
  }
  if (near.size < STAR_MIN) return [];
  const e1 = norm(Math.abs(axis[2]) < 0.9 ? cross(axis, [0, 0, 1]) : cross(axis, [1, 0, 0]));
  const e2 = cross(axis, e1);
  // the STACKS of rotors: rotors that touch along the axle are one (a mecanum wheel's hub plates; a
  // roller spans two of them), each with its largest radius. A gap is a bearing or a spacer, where
  // what is round the axle is the frame's (the screws of a bearing's retainer, 2026-11-06)
  const stacks: { lo: number; hi: number; r: number }[] = [];
  for (const f of [...rotors].sort((a, b) => a.lo - b.lo)) {
    const last = stacks[stacks.length - 1];
    if (last && f.lo <= last.hi + 0.05) {
      last.hi = Math.max(last.hi, f.hi);
      last.r = Math.max(last.r, f.rMax);
    } else stacks.push({ lo: f.lo, hi: f.hi, r: f.rMax });
  }
  // each candidate's fit about the axle: it lies within a stack's span and reaches into its radius
  const cand: { b: number; f: AxleFit; ang: number }[] = [];
  for (const [b, f] of axleFits(parts, st, near, pivot, axis)) {
    if (!stacks.some((s) => f.lo >= s.lo - 0.05 && f.hi <= s.hi + 0.05 && f.rMin < s.r && f.rMax <= s.r + RING_REACH_IN)) continue;
    const d = sub([(st.min[3 * b] + st.max[3 * b]) / 2, (st.min[3 * b + 1] + st.max[3 * b + 1]) / 2, (st.min[3 * b + 2] + st.max[3 * b + 2]) / 2], pivot);
    cand.push({ b, f, ang: Math.atan2(dot(d, e2), dot(d, e1)) });
  }
  // alike: the same span along the axle and the same reach in and out, each to `RING_TOL_IN`
  cand.sort((x, y) => x.f.lo - y.f.lo || x.f.rMin - y.f.rMin || x.b - y.b);
  const alike = (x: AxleFit, y: AxleFit): boolean =>
    Math.abs(x.lo - y.lo) <= RING_TOL_IN && Math.abs(x.hi - y.hi) <= RING_TOL_IN && Math.abs(x.rMin - y.rMin) <= RING_TOL_IN && Math.abs(x.rMax - y.rMax) <= RING_TOL_IN;
  const used = new Set<number>();
  const rings: number[][] = [];
  for (const c of cand) {
    if (used.has(c.b)) continue;
    const ring = cand.filter((o) => !used.has(o.b) && alike(c.f, o.f));
    if (ring.length < STAR_MIN || !goesRound(ring.map((o) => o.ang))) continue;
    for (const o of ring) used.add(o.b);
    rings.push(ring.map((o) => o.b));
  }
  if (!rings.length) return [];
  // each ring touches what turns, or a ring that does: the turning bodies near the rings, by box
  const members = rings.flat();
  const lo3 = [0, 1, 2].map((k) => Math.min(...members.map((b) => st.min[3 * b + k])) - CONTACT_IN);
  const hi3 = [0, 1, 2].map((k) => Math.max(...members.map((b) => st.max[3 * b + k])) + CONTACT_IN);
  const nearTurning = turningIds.filter((b) => b < st.n.length && [0, 1, 2].every((k) => st.min[3 * b + k] <= hi3[k] && st.max[3 * b + k] >= lo3[k]));
  const ci = contactIndex(parts);
  const held = new Set(nearTurning);
  const out: number[] = [];
  for (let grew = true; grew; ) {
    grew = false;
    for (const ring of rings) {
      if (held.has(ring[0]) || !ring.some((b) => ci.near(b).some((x) => held.has(x) && ci.touches(b, x)))) continue;
      for (const b of ring) held.add(b);
      out.push(...ring);
      grew = true;
    }
  }
  return out;
}

/**
 * SMALL PARTS INSIDE TURNING ONES: a fastener or a sliver of a gear lying wholly inside one of
 * `turning`'s own cylinder (its span along the axle, its radius) is that part's, however far off the
 * axle it sits (the screws through a gear, a hub's set screw): nothing static can be there. Without
 * this a sliver 0.4 in off the axle was in or out with the triangle count (2026-10-04, AndyMark's
 * gears). Shafts (`SHAFT_R_IN`) hold nothing. `skip`: bodies already decided.
 */
function insideRotors(parts: readonly MeshPart[], st: BodyStats, turning: readonly AxleFit[], pivot: V3, axis: V3, skip: (b: number) => boolean): number[] {
  const rotors = turning.filter((f) => f.rMax > SHAFT_R_IN);
  if (!rotors.length) return [];
  const top = Math.max(...rotors.map((f) => f.rMax));
  const lo = Math.min(...rotors.map((f) => f.lo));
  const hi = Math.max(...rotors.map((f) => f.hi));
  const inner = new Set<number>();
  for (const b of st.ids) {
    if (skip(b)) continue;
    if (Math.max(st.max[3 * b] - st.min[3 * b], st.max[3 * b + 1] - st.min[3 * b + 1], st.max[3 * b + 2] - st.min[3 * b + 2]) >= FASTENER_IN) continue;
    const bd = sub([(st.min[3 * b] + st.max[3 * b]) / 2, (st.min[3 * b + 1] + st.max[3 * b + 1]) / 2, (st.min[3 * b + 2] + st.max[3 * b + 2]) / 2], pivot);
    const bal = dot(bd, axis);
    if (bal >= lo && bal <= hi && Math.hypot(bd[0] - axis[0] * bal, bd[1] - axis[1] * bal, bd[2] - axis[2] * bal) <= top + Math.max(0.05, 0.03 * top)) inner.add(b);
  }
  // the radius with a little slack: a Gecko wheel modelled fin by fin has its fin tips as slivers
  // 0.09 in long that stand ~0.03 in past the round part they belong to, and at 0.02 a side roller
  // kept 20 of its 140 bodies (goBILDA's BIOBUZZ mecanum bot, 2026-10-04)
  const out: number[] = [];
  for (const [b, f] of axleFits(parts, st, inner, pivot, axis)) {
    if (rotors.some((r) => f.lo >= r.lo - 0.05 && f.hi <= r.hi + 0.05 && f.rMax <= r.rMax + Math.max(0.05, 0.03 * r.rMax))) out.push(b);
  }
  return out;
}

// ---- spokes: surgical tubing on a hub ---------------------------------------------------------------

/**
 * A SPOKE is a ROD at least twice as long as it is thick: Offset Robotics' surgical tubing is 0.89 and
 * 1.48 in long on 0.37 in tube (2.4 and 4 to 1). Its long axis is square to its axle (within
 * `SPOKE_SQUARE`, a cosine) and its line runs through the axle (`SPOKE_RADIAL_IN`), from the hub it
 * is pushed into (its inner end within 0.15 in of the hub's radius: 0.30 in on a 0.34 in hex hub) out
 * to at least `SPOKE_REACH_IN`. On their own a mecanum's roller pins (45° to the axle), an omni
 * wheel's (tangent: their line misses the axle by the wheel's radius) and a screw (too short) are not.
 */
const SPOKE_SQUARE = 0.15;
const SPOKE_RADIAL_IN = 0.12;
const SPOKE_ASPECT = 2;
const SPOKE_MIN_LEN_IN = 0.5;
const SPOKE_REACH_IN = 0.8;
/** no spoke's box is longer than this, inches (and a seed's spokes start within this of the axle) */
const SPOKE_MAX_IN = 3;
/** a spoke's two smaller second moments are under this share of the largest: long and thin (a tube
 *  whose vertices sit on its two end rings has (L/2)² against ρ²/2: Offset's tubing 0.09 and 0.03) */
const SPOKE_THIN = 0.25;
/**
 * A STAR: spokes in one plane across the axle (their centres within `STAR_SLICE_IN` along it), at
 * least `STAR_MIN` of them, round it with no gap wider than `STAR_GAP_DEG` (Offset's tubing: six at
 * 60°, every 0.79 in along the shaft). Rotational symmetry is what says they turn together: a lone
 * radial screw, or two, does not make one.
 */
const STAR_SLICE_IN = 0.12;
const STAR_MIN = 3;
const STAR_GAP_DEG = 150;

/** a body's long direction and its length and thickness along and across it, when it is ROD-like */
interface Rod {
  b: number;
  c: V3;
  u: V3;
  len: number;
  rho: number;
}

/** each body's rod measurement, or null when it is no rod (memoised on the parts, like `bodyStats`:
 *  the roller search asks about the same bodies once per edge and per axle) */
const rodCache = new WeakMap<readonly MeshPart[], Map<number, Rod | null>>();

/** of `bodies`, the rods (`SPOKE_THIN`, then measured: `SPOKE_ASPECT`, `SPOKE_MIN_LEN_IN`) square to `axis` */
function rodsSquareTo(parts: readonly MeshPart[], st: BodyStats, bodies: Iterable<number>, axis: V3): Rod[] {
  let cache = rodCache.get(parts);
  if (!cache) rodCache.set(parts, (cache = new Map()));
  const asked: number[] = [];
  const fresh = new Map<number, { r: Rod; lo: number; hi: number }>();
  for (const b of bodies) {
    asked.push(b);
    if (cache.has(b) || fresh.has(b)) continue;
    const ext = Math.max(st.max[3 * b] - st.min[3 * b], st.max[3 * b + 1] - st.min[3 * b + 1], st.max[3 * b + 2] - st.min[3 * b + 2]);
    const mo = ext > SPOKE_MAX_IN || ext < SPOKE_MIN_LEN_IN ? null : setMoments(st, [b]);
    const e = mo && mo.n >= 6 ? eigenSym3(mo.cov) : null;
    if (!mo || !e || !(e.values[0] > 0) || e.values[1] > SPOKE_THIN * e.values[0]) {
      cache.set(b, null);
      continue;
    }
    fresh.set(b, { r: { b, c: boxCentre(mo), u: e.vectors[0], len: 0, rho: 0 }, lo: Infinity, hi: -Infinity });
  }
  // its length along its long axis and its thickness across it: one pass over the new ones' vertices
  if (fresh.size) {
    eachVertex(parts, new Set(fresh.keys()), (x, y, z, b) => {
      const k = fresh.get(b)!;
      const d: V3 = [x - k.r.c[0], y - k.r.c[1], z - k.r.c[2]];
      const t = dot(d, k.r.u);
      if (t < k.lo) k.lo = t;
      if (t > k.hi) k.hi = t;
      const q = Math.hypot(d[0] - k.r.u[0] * t, d[1] - k.r.u[1] * t, d[2] - k.r.u[2] * t);
      if (q > k.r.rho) k.r.rho = q;
    });
    for (const [b, k] of fresh) {
      k.r.len = k.hi - k.lo;
      cache.set(b, k.r.len >= Math.max(SPOKE_MIN_LEN_IN, SPOKE_ASPECT * 2 * k.r.rho) ? k.r : null);
    }
  }
  const out: Rod[] = [];
  for (const b of asked) {
    const r = cache.get(b);
    if (r && Math.abs(dot(r.u, axis)) <= SPOKE_SQUARE) out.push(r);
  }
  return out;
}

/** do these angles (radians) go round: at least `STAR_MIN`, no gap over `STAR_GAP_DEG` */
function goesRound(angles: number[]): boolean {
  if (angles.length < STAR_MIN) return false;
  const a = [...angles].sort((x, y) => x - y);
  let gap = a[0] + 2 * Math.PI - a[a.length - 1];
  for (let k = 1; k < a.length; k++) gap = Math.max(gap, a[k] - a[k - 1]);
  return gap < (STAR_GAP_DEG * Math.PI) / 180;
}

/**
 * THE SPOKES ON A KNOWN AXLE (`spinAxle`): rods square to it whose line runs through it, centred
 * along it within [lo − 0.3, hi + 0.3] (what turns there), the inner end within 0.15 in of `rAt` (the
 * radius of what turns at that place), the outer end at least `SPOKE_REACH_IN` out, in stars.
 */
function spokesAbout(parts: readonly MeshPart[], st: BodyStats, axis: V3, pivot: V3, lo: number, hi: number, rAt: (al: number) => number, skip: (b: number) => boolean): number[] {
  const near: number[] = [];
  for (const b of st.ids) {
    if (skip(b)) continue;
    const d = sub([(st.min[3 * b] + st.max[3 * b]) / 2, (st.min[3 * b + 1] + st.max[3 * b + 1]) / 2, (st.min[3 * b + 2] + st.max[3 * b + 2]) / 2], pivot);
    const al = dot(d, axis);
    if (al < lo - 0.3 || al > hi + 0.3) continue;
    const rc = Math.hypot(d[0] - axis[0] * al, d[1] - axis[1] * al, d[2] - axis[2] * al);
    if (rc >= 0.15 && rc <= SPOKE_MAX_IN) near.push(b);
  }
  if (!near.length) return [];
  const e1 = norm(Math.abs(axis[2]) < 0.9 ? cross(axis, [0, 0, 1]) : cross(axis, [1, 0, 0]));
  const e2 = cross(axis, e1);
  const spokes: { b: number; al: number; ang: number }[] = [];
  for (const r of rodsSquareTo(parts, st, near, axis)) {
    const d = sub(r.c, pivot);
    const al = dot(d, axis);
    // its line runs through the axle: the two lines' distance apart
    if (Math.abs(dot(d, norm(cross(axis, r.u)))) > SPOKE_RADIAL_IN) continue;
    const rc = Math.hypot(d[0] - axis[0] * al, d[1] - axis[1] * al, d[2] - axis[2] * al);
    if (rc - r.len / 2 > rAt(al) + 0.15 || rc + r.len / 2 < SPOKE_REACH_IN) continue;
    spokes.push({ b: r.b, al, ang: Math.atan2(dot(d, e2), dot(d, e1)) });
  }
  return starsOf(spokes).flat();
}

/** spokes (along the axle, angle round it) grouped into planes; the planes that are stars */
function starsOf(spokes: { b: number; al: number; ang: number }[]): number[][] {
  const s = [...spokes].sort((x, y) => x.al - y.al || x.b - y.b);
  const out: number[][] = [];
  for (let i = 0; i < s.length; ) {
    let j = i + 1;
    while (j < s.length && s[j].al - s[j - 1].al <= STAR_SLICE_IN) j++;
    const plane = s.slice(i, j);
    if (goesRound(plane.map((p) => p.ang))) out.push(plane.map((p) => p.b));
    i = j;
  }
  return out;
}

/**
 * STARS OF SPOKES ANYWHERE, about axles along `axis` (a model axis: a robot is built square), among
 * bodies `used` does not hold and whose centre `where` allows: the rods square to it, paired where
 * their lines cross behind both inner ends (within 0.8 in: the hub they are pushed into), the crossings
 * that agree (0.2 in) taken as one axle, kept when its rods go round it (`goesRound`). Each star with
 * a point on its axle and its spokes; nearest the start of `axis` first.
 */
export function spokeStars(parts: readonly MeshPart[], axis: V3, used: ReadonlySet<number>, where?: (c: V3) => boolean): { pivot: V3; spokes: number[] }[] {
  const st = bodyStats(parts);
  const e1 = norm(Math.abs(axis[2]) < 0.9 ? cross(axis, [0, 0, 1]) : cross(axis, [1, 0, 0]));
  const e2 = cross(axis, e1);
  const pool = st.ids.filter((b) => !used.has(b) && (!where || where(boxCentre({ min: [st.min[3 * b], st.min[3 * b + 1], st.min[3 * b + 2]], max: [st.max[3 * b], st.max[3 * b + 1], st.max[3 * b + 2]] }))));
  const rods = rodsSquareTo(parts, st, pool, axis).map((r) => {
    const v = [dot(r.u, e1), dot(r.u, e2)];
    const l = Math.hypot(v[0], v[1]) || 1;
    return { ...r, al: dot(r.c, axis), p: [dot(r.c, e1), dot(r.c, e2)], v: [v[0] / l, v[1] / l] };
  });
  // pairs in one plane whose lines cross behind both: a candidate axle each
  const cell = 2;
  const grid = new Map<string, number[]>();
  const key = (al: number, x: number, y: number): string => `${Math.round(al / 0.5)},${Math.floor(x / cell)},${Math.floor(y / cell)}`;
  rods.forEach((r, i) => {
    const k = key(r.al, r.p[0], r.p[1]);
    const l = grid.get(k);
    if (l) l.push(i);
    else grid.set(k, [i]);
  });
  const hits: { q: [number, number]; al: number; i: number; j: number }[] = [];
  const behind = (r: (typeof rods)[number], q: [number, number]): boolean => {
    const s = Math.hypot(q[0] - r.p[0], q[1] - r.p[1]);
    return s >= r.len / 2 - 0.3 && s <= r.len / 2 + 0.8;
  };
  rods.forEach((a, i) => {
    const ka = Math.round(a.al / 0.5);
    const cx = Math.floor(a.p[0] / cell);
    const cy = Math.floor(a.p[1] / cell);
    for (let da = -1; da <= 1; da++) for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      for (const j of grid.get(`${ka + da},${cx + dx},${cy + dy}`) ?? []) {
        if (j <= i) continue;
        const b = rods[j];
        if (Math.abs(a.al - b.al) > STAR_SLICE_IN) continue;
        const den = a.v[0] * b.v[1] - a.v[1] * b.v[0];
        if (Math.abs(den) < 0.25) continue; // nearly parallel: opposite spokes, or a row of screws
        const s = ((b.p[0] - a.p[0]) * b.v[1] - (b.p[1] - a.p[1]) * b.v[0]) / den;
        const q: [number, number] = [a.p[0] + s * a.v[0], a.p[1] + s * a.v[1]];
        if (behind(a, q) && behind(b, q)) hits.push({ q, al: (a.al + b.al) / 2, i, j });
      }
    }
  });
  // crossings that agree are one axle; its rods are every rod that crosses there
  const taken = new Set<number>();
  const stars: { pivot: V3; spokes: number[]; al: number }[] = [];
  const order = hits.map((_, k) => k).sort((x, y) => hits[x].al - hits[y].al || hits[x].q[0] - hits[y].q[0] || hits[x].q[1] - hits[y].q[1]);
  const seen = new Set<number>();
  for (const k of order) {
    if (seen.has(k)) continue;
    const h = hits[k];
    const members = new Set<number>();
    let qx = 0;
    let qy = 0;
    let al = 0;
    let n = 0;
    for (const m of order) {
      const o = hits[m];
      if (seen.has(m) || Math.abs(o.al - h.al) > STAR_SLICE_IN || Math.hypot(o.q[0] - h.q[0], o.q[1] - h.q[1]) > 0.2) continue;
      seen.add(m);
      members.add(o.i);
      members.add(o.j);
      qx += o.q[0];
      qy += o.q[1];
      al += o.al;
      n++;
    }
    const q = [qx / n, qy / n];
    // every member points at the agreed centre, and they go round it
    const ok = [...members].filter((i) => !taken.has(i) && Math.abs((q[0] - rods[i].p[0]) * rods[i].v[1] - (q[1] - rods[i].p[1]) * rods[i].v[0]) <= SPOKE_RADIAL_IN && Math.hypot(q[0] - rods[i].p[0], q[1] - rods[i].p[1]) + rods[i].len / 2 >= SPOKE_REACH_IN);
    if (!goesRound(ok.map((i) => Math.atan2(rods[i].p[1] - q[1], rods[i].p[0] - q[0])))) continue;
    for (const i of ok) taken.add(i);
    const a = al / n;
    stars.push({ pivot: add(add(scale(e1, q[0]), scale(e2, q[1])), scale(axis, a)), spokes: ok.map((i) => rods[i].b).sort((x, y) => x - y), al: a });
  }
  return stars.sort((x, y) => x.al - y.al || x.spokes[0] - y.spokes[0]).map(({ pivot, spokes }) => ({ pivot, spokes }));
}

/** the body on the line (`pivot`, `axis`) nearest `pivot` along it: a star's hub, else its shaft; -1 when none */
function bodyOnLine(st: BodyStats, pivot: V3, axis: V3, skip: ReadonlySet<number>): number {
  let best = -1;
  let bestD = Infinity;
  for (const b of st.ids) {
    if (skip.has(b)) continue;
    const d = sub([(st.min[3 * b] + st.max[3 * b]) / 2, (st.min[3 * b + 1] + st.max[3 * b + 1]) / 2, (st.min[3 * b + 2] + st.max[3 * b + 2]) / 2], pivot);
    const al = dot(d, axis);
    if (Math.hypot(d[0] - axis[0] * al, d[1] - axis[1] * al, d[2] - axis[2] * al) > COAXIAL_TOL_IN) continue;
    // a body spanning the star's plane (its hub, its shaft) before one beside it
    const lo = dot(sub([st.min[3 * b], st.min[3 * b + 1], st.min[3 * b + 2]], pivot), axis);
    const hi = dot(sub([st.max[3 * b], st.max[3 * b + 1], st.max[3 * b + 2]], pivot), axis);
    const dist = Math.min(lo, hi) <= 0 && Math.max(lo, hi) >= 0 ? 0 : Math.abs(al);
    if (dist < bestD - 1e-9) {
      bestD = dist;
      best = b;
    }
  }
  return bestD <= 1 ? best : -1;
}

/**
 * The axle of the star `seed` is a spoke of (a click on surgical tubing): its own line runs through
 * the axle, so its own round fit is the tube's, and grew the radial line into a stray group. Null when
 * it is in no star.
 */
function starAxle(parts: readonly MeshPart[], seed: number): { axis: V3; pivot: V3 } | null {
  const st = bodyStats(parts);
  const c = boxCentre({ min: [st.min[3 * seed], st.min[3 * seed + 1], st.min[3 * seed + 2]], max: [st.max[3 * seed], st.max[3 * seed + 1], st.max[3 * seed + 2]] });
  for (const axis of [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ] as V3[]) {
    if (!rodsSquareTo(parts, st, [seed], axis).length) continue;
    const star = spokeStars(parts, axis, new Set(), (p) => Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]) <= SPOKE_MAX_IN).find((s) => s.spokes.includes(seed));
    if (star) return { axis, pivot: star.pivot };
  }
  return null;
}

/** a body no wider than this from the axle that is not round is a hub or a collar, inches */
const HUB_R_IN = 0.7;

/** `seed` and what is ATTACHED to it along the axle: on the axle and overlapping it, or overlapping
 *  something short that does (its hub, the screws in the hub). Never a motor's part, however close the
 *  motor sits. A shaft overlaps everything on it, so it attaches nothing further (nor does anything
 *  longer than the part and an inch: AndyMark's motor shaft has a shoulder, and reached the motor). */
function attachedTo(fits: ReadonlyMap<number, AxleFit>, seed: number): Set<number> {
  const out = new Set([seed]);
  const sf = fits.get(seed)!;
  let lo = sf.lo;
  let hi = sf.hi;
  const short = Math.max(1, hi - lo);
  // a SHAFT runs through everything on it: only what grips it is attached (goBILDA's 6WD pinion's
  // output shaft runs back into its gearbox, and attached the gearbox's face to it)
  const shaft = sf.rMax <= SHAFT_R_IN;
  for (let grew = true; grew; ) {
    grew = false;
    for (const [b, f] of fits) {
      if (out.has(b) || f.off > ON_AXLE_IN || Math.min(f.hi, hi) - Math.max(f.lo, lo) < 0.02) continue;
      if (shaft && f.rMin > sf.rMax + GRIP_IN) continue;
      out.add(b);
      if (f.rMax > SHAFT_R_IN && f.hi - f.lo <= short) {
        lo = Math.min(lo, f.lo);
        hi = Math.max(hi, f.hi);
        grew = true;
      }
    }
  }
  return out;
}

/** `seed` and the bodies of `pool` that follow on from it along the axle, each within `AXLE_GAP_IN` of
 *  the run so far: one shaft's parts, not another shaft's that shares its line */
function alongAxle(fits: ReadonlyMap<number, AxleFit>, seed: number, pool: readonly number[]): Set<number> {
  const out = new Set([seed]);
  let lo = fits.get(seed)!.lo;
  let hi = fits.get(seed)!.hi;
  for (let grew = true; grew; ) {
    grew = false;
    for (const b of pool) {
      if (out.has(b)) continue;
      const f = fits.get(b)!;
      if (f.hi < lo - AXLE_GAP_IN || f.lo > hi + AXLE_GAP_IN) continue;
      out.add(b);
      lo = Math.min(lo, f.lo);
      hi = Math.max(hi, f.hi);
      grew = true;
    }
  }
  return out;
}

// ---- a motor on the axle -------------------------------------------------------------------------

/** a motor's CAN: round, this wide from its axle (goBILDA 5203 and REV HD Hex are 36–38 mm), inches */
const CAN_R_IN: readonly [number, number] = [0.55, 0.95];
/** ...and at least this long, inches */
const CAN_LEN_IN = 1;
/** the gearbox, shield, end cap and mount that stack on it: on the axle, this wide from it, inches */
const MOTOR_PART_R_IN: readonly [number, number] = [0.45, 1.35];
/** a motor's parts follow each other along the axle with gaps under this, inches */
const MOTOR_GAP_IN = 0.3;
/** a motor with its gearbox is this long, inches */
const MOTOR_LEN_IN: readonly [number, number] = [1.6, 7.5];
/** its back end is FREE: nothing round carries the axle on within this of it, inches */
const MOTOR_FREE_IN = 1;
/** a part of a motor that is not round is a plate no thicker than this (a mount, a face), inches */
const MOTOR_PLATE_IN = 0.6;

/** can-shaped: round about the axle, `CAN_R_IN` from it, at least `CAN_LEN_IN` long */
const isCan = (f: AxleFit): boolean => f.off <= ON_AXLE_IN && f.rMax >= CAN_R_IN[0] && f.rMax <= CAN_R_IN[1] && f.hi - f.lo >= CAN_LEN_IN && roundAboutAxle(f);

interface AxleMotor {
  members: Set<number>;
  lo: number;
  hi: number;
  /** its free end: −1 at `lo`, +1 at `hi`, 0 both */
  free: number;
}

/**
 * THE MOTORS ON AN AXLE (2026-10-04, owner: "You are still combining the motor into the wheel";
 * measured on goBILDA's BIOBUZZ bots, the intake motor came with the intake gear and the launcher
 * motor with the flywheel: a 5203 is a dozen round bodies on the shaft's line, can, gearbox barrel,
 * face, bearings, shield, end cap, label). Among `fits`, the bodies centred on the axle:
 *  · a CAN: round, 1.1–1.9 in across (`CAN_R_IN`), at least `CAN_LEN_IN` long, and no shaft runs
 *    through it and out both ends (a roller tube on its shaft fails here);
 *  · grown along the axle through what stacks on it (`MOTOR_PART_R_IN`, gaps under `MOTOR_GAP_IN`;
 *    round, or a plate no thicker than `MOTOR_PLATE_IN`: the channel a motor sits in is neither),
 *    never through `protect` (the part being picked and what is attached to it, `attachedTo`) nor
 *    past it;
 *  · 1.6–7.5 in long in all (`MOTOR_LEN_IN`), with a FREE end: at one end nothing round carries the
 *    axle on within `MOTOR_FREE_IN` (a motor's back is its end cap; a can-sized roller in the middle
 *    of a shaft has a shaft and bearings past both ends);
 *  · and not alone on its axle: more than one part, or touching something (its output shaft).
 * Shafts (`SHAFT_R_IN`) are never a motor's part: its output shaft turns with what it drives.
 */
function axleMotors(fits: ReadonlyMap<number, AxleFit>, protect: ReadonlySet<number>): AxleMotor[] {
  const on = [...fits].filter(([, f]) => f.off <= ON_AXLE_IN);
  const thin = (f: AxleFit): boolean => f.rMax <= SHAFT_R_IN;
  const cans = on
    .filter(([b, f]) => !protect.has(b) && isCan(f) && !on.some(([, t]) => thin(t) && t.lo < f.lo - 0.3 && t.hi > f.hi + 0.3))
    .sort((a, b) => b[1].hi - b[1].lo - (a[1].hi - a[1].lo) || a[0] - b[0]);
  const guarded = [...protect].flatMap((b) => (fits.has(b) ? [fits.get(b)!] : []));
  const past = (f: AxleFit, lo: number, hi: number): boolean =>
    guarded.some((p) => (f.lo > hi ? p.hi > hi && p.hi <= f.lo + 0.05 : f.hi < lo ? p.lo < lo && p.lo >= f.hi - 0.05 : false));
  const out: AxleMotor[] = [];
  const used = new Set<number>();
  for (const [cb, cf] of cans) {
    if (used.has(cb)) continue;
    const members = new Set([cb]);
    let lo = cf.lo;
    let hi = cf.hi;
    for (let grew = true; grew; ) {
      grew = false;
      for (const [b, f] of on) {
        if (members.has(b) || protect.has(b) || thin(f) || f.rMax < MOTOR_PART_R_IN[0] || f.rMax > MOTOR_PART_R_IN[1]) continue;
        // round (a gearbox, a shield) or a thin plate (a mount, a face): the channel round the motor
        // is neither, and runs on past it
        if (!roundAboutAxle(f) && f.hi - f.lo > MOTOR_PLATE_IN) continue;
        if (f.hi < lo - MOTOR_GAP_IN || f.lo > hi + MOTOR_GAP_IN) continue;
        // never past a protected part: a bearing beyond the pinion a motor drives is not the motor's (it
        // stretched the motor over the pinion, and the pinion read as the motor's own, 2026-12-19)
        if (past(f, lo, hi)) continue;
        members.add(b);
        lo = Math.min(lo, f.lo);
        hi = Math.max(hi, f.hi);
        grew = true;
      }
    }
    if (hi - lo < MOTOR_LEN_IN[0] || hi - lo > MOTOR_LEN_IN[1]) continue;
    const carried = (side: number): boolean =>
      on.some(([b, f]) => !members.has(b) && !thin(f) && f.ext >= 0.3 && roundAboutAxle(f) && (side < 0 ? f.lo < lo - 0.05 && f.hi > lo - MOTOR_FREE_IN : f.hi > hi + 0.05 && f.lo < hi + MOTOR_FREE_IN));
    const atLo = carried(-1);
    const atHi = carried(1);
    if (atLo && atHi) continue;
    // and it is not ALONE on its axle: a motor is a stack of parts, or drives a shaft. A plain
    // cylinder with nothing on its line (a side roller turned by a servo below it) is a roller.
    if (members.size < 2 && !on.some(([b, f]) => !members.has(b) && f.hi >= lo - MOTOR_GAP_IN && f.lo <= hi + MOTOR_GAP_IN)) continue;
    for (const b of members) used.add(b);
    out.push({ members, lo, hi, free: atLo ? 1 : atHi ? -1 : 0 });
  }
  return out;
}

/**
 * What of `fits` belongs to `motors` and so does not turn with a part spanning [lo, hi] along the
 * axle: each motor's members, anything wholly inside its span (its bearings, its own short shafts),
 * and anything past its free end on the far side from the part (an encoder, a connector). A shaft that
 * comes out of the motor toward the part is its output shaft, and turns.
 */
function motorExclusions(fits: ReadonlyMap<number, AxleFit>, motors: readonly AxleMotor[], lo: number, hi: number): Set<number> {
  const out = new Set<number>();
  for (const m of motors) {
    const toward = (lo + hi) / 2 < (m.lo + m.hi) / 2 ? -1 : 1;
    for (const [b, f] of fits) {
      if (m.members.has(b)) {
        out.add(b);
        continue;
      }
      if (f.rMax <= SHAFT_R_IN && (toward < 0 ? f.lo < m.lo - 0.2 : f.hi > m.hi + 0.2)) continue;
      const inside = f.lo >= m.lo - 0.05 && f.hi <= m.hi + 0.05;
      const tail = (m.free === -toward || m.free === 0) && (toward < 0 ? f.lo >= m.hi - 0.05 : f.hi <= m.lo + 0.05);
      if (inside || tail) out.add(b);
    }
  }
  return out;
}

// ---- the drive wheels, from the floor contacts ----------------------------------------------------

/** half a drive wheel's width along its axle, at most, inches (a 104 mm mecanum is 1.8 in wide) */
const WHEEL_HALF_WIDTH_IN = 1.4;
/** a body whose box centre is this close to an axle is ON it (a hub, a spacer, a clamp screw), inches */
const ON_AXLE_IN = 0.35;
/** how far a part on the axle may stand out of the wheel's own width and still turn with it, inches
 *  (a hub through the bore does; a motor, a bearing block or a collar inside the frame does not) */
const HUB_PROUD_IN = 0.6;
/** a body smaller than this (its box's longest side) may be a fastener, inches */
const FASTENER_IN = 1.2;
/** a body on the axle this close to a wheel's width touches it (a screw head on the hub's face), inches */
const TOUCH_IN = 0.05;

interface AxleFit {
  /** its points' span along the axle */
  lo: number;
  hi: number;
  /** the largest distance of its points from the axle */
  rMax: number;
  /** the smallest: a bore's radius, for a part the axle runs through */
  rMin: number;
  /** its box centre's distance from the axle */
  off: number;
  /** its box's longest side */
  ext: number;
  /** its half widths across the axle, in two directions square to it and each other */
  w1: number;
  w2: number;
}

/** where each of `bodies` sits about the axle through `centre` along unit `axis` */
function axleFits(parts: readonly MeshPart[], st: BodyStats, bodies: ReadonlySet<number>, centre: V3, axis: V3): Map<number, AxleFit> {
  const out = new Map<number, AxleFit>();
  for (const b of bodies) {
    const mo = { min: [st.min[3 * b], st.min[3 * b + 1], st.min[3 * b + 2]] as V3, max: [st.max[3 * b], st.max[3 * b + 1], st.max[3 * b + 2]] as V3 };
    const d = sub(boxCentre(mo), centre);
    const rv = sub(d, scale(axis, dot(d, axis)));
    out.set(b, {
      lo: Infinity,
      hi: -Infinity,
      rMax: 0,
      rMin: Infinity,
      off: Math.hypot(rv[0], rv[1], rv[2]),
      ext: Math.max(mo.max[0] - mo.min[0], mo.max[1] - mo.min[1], mo.max[2] - mo.min[2]),
      w1: 0,
      w2: 0,
    });
  }
  const e1 = norm(Math.abs(axis[2]) < 0.9 ? cross(axis, [0, 0, 1]) : cross(axis, [1, 0, 0]));
  const e2 = cross(axis, e1);
  const span = new Map<number, number[]>();
  eachVertex(parts, bodies, (x, y, z, b) => {
    const f = out.get(b)!;
    const r = sub([x, y, z], centre);
    const along = dot(r, axis);
    const rr = Math.hypot(r[0] - axis[0] * along, r[1] - axis[1] * along, r[2] - axis[2] * along);
    if (along < f.lo) f.lo = along;
    if (along > f.hi) f.hi = along;
    if (rr > f.rMax) f.rMax = rr;
    if (rr < f.rMin) f.rMin = rr;
    let sp = span.get(b);
    if (!sp) span.set(b, (sp = [Infinity, -Infinity, Infinity, -Infinity]));
    const u = dot(r, e1);
    const v = dot(r, e2);
    if (u < sp[0]) sp[0] = u;
    if (u > sp[1]) sp[1] = u;
    if (v < sp[2]) sp[2] = v;
    if (v > sp[3]) sp[3] = v;
  });
  for (const [b, sp] of span) {
    const f = out.get(b)!;
    f.w1 = (sp[1] - sp[0]) / 2;
    f.w2 = (sp[3] - sp[2]) / 2;
  }
  return out;
}

/** is a body ROUND about the axle: as wide one way across it as the other, with no corner past the
 *  circle (a gear, a hub, a shaft, a roller pass; a channel or a plate the shaft runs through fails) */
function roundAboutAxle(f: AxleFit): boolean {
  const w = Math.max(f.w1, f.w2);
  if (!(w > 1e-6)) return false;
  const ratio = f.w1 / Math.max(f.w2, 1e-9);
  return ratio >= 0.8 && ratio <= 1.25 && f.rMax <= 1.12 * w;
}

/**
 * WHAT OF `fits` TURNS WITH A WHEEL of radius `R` (2026-10-03, owner: "the motor or the motor
 * cover/shield spins with the wheel sometimes"). The wheel's own WIDTH is the along-axle span of its
 * ring (`wheelRing`). Then:
 *  · a body ON the axle (a hub, a spacer, a clamp screw) must touch that width (`TOUCH_IN`) and stand
 *    out of it by no more than `HUB_PROUD_IN`: a motor, a bearing block, a collar inside the frame do
 *    not turn; its SHAFT does, however far it runs;
 *  · a body OFF the axle must lie within the width (`margin`).
 * A rule that dropped small bodies pointing at the axle (a frame screw beside it, round two) came out:
 * on the seven starter bots it never dropped a screw, only the wheels' own omni pieces and tread nubs,
 * and which of those it dropped changed with the triangle count (2026-10-04).
 * With no outer ring found, every body passes (the cylinder test alone).
 */
export function turnsWithWheel(fits: ReadonlyMap<number, AxleFit>, R: number): Set<number> {
  const keep = new Set<number>();
  const ring = wheelRing(fits, R);
  if (!ring) {
    for (const b of fits.keys()) keep.add(b);
    return keep;
  }
  const { lo, hi } = ring;
  const margin = 0.15;
  for (const [b, f] of fits) {
    if (f.off <= ON_AXLE_IN) {
      // beside the wheel (a shield, a bearing), not touching it (a screw head on its face does)
      if (f.hi < lo - TOUCH_IN || f.lo > hi + TOUCH_IN) continue;
      // its SHAFT turns with it however far it runs (2026-10-04: the owner's list of what a wheel is)
      if (f.rMax <= SHAFT_R_IN && f.hi - f.lo <= SHAFT_MAX_IN) {
        keep.add(b);
        continue;
      }
      if (f.lo < lo - HUB_PROUD_IN || f.hi > hi + HUB_PROUD_IN) continue; // a motor, a long collar
      keep.add(b);
      continue;
    }
    if (f.lo < lo - margin || f.hi > hi + margin) continue;
    keep.add(b);
  }
  return keep;
}

/**
 * A wheel's RING among `fits`: big bodies CENTRED on the axle (a tyre, a rim, a mecanum's side plates),
 * the ones near the largest such radius (a shield or a pulley beside the wheel is centred and big too,
 * and must not widen it), and the span they cover along the axle. Off the axle a body can reach 0.6 R
 * and be a frame screw beside the wheel (measured), so only when nothing centred is that big does the
 * off-axle ring count. Null when there is none.
 */
function wheelRing(fits: ReadonlyMap<number, AxleFit>, R: number): { lo: number; hi: number; bodies: Set<number> } | null {
  for (const centred of [true, false]) {
    let top = 0;
    for (const f of fits.values()) if (f.rMax >= 0.6 * R && (!centred || f.off <= ON_AXLE_IN)) top = Math.max(top, f.rMax);
    let lo = Infinity;
    let hi = -Infinity;
    const bodies = new Set<number>();
    for (const [b, f] of fits) {
      if (f.rMax >= Math.max(0.6 * R, 0.85 * top) && (!centred || f.off <= ON_AXLE_IN)) {
        lo = Math.min(lo, f.lo);
        hi = Math.max(hi, f.hi);
        bodies.add(b);
      }
    }
    if (hi > lo) return { lo, hi, bodies };
  }
  return null;
}

/**
 * THE WHEEL'S OWN RADIUS among `fits`, or null when nothing there is a wheel: the outer radius of its
 * ring CENTRED on the axle (`wheelRing`'s first pass, never its off-axle fallback, which a frame plate
 * beside the spot can make), at least one of whose bodies is round about the axle (`roundAboutAxle`: a
 * square beam or a plate that happens to sit on the axle line is not).
 */
function wheelRim(fits: ReadonlyMap<number, AxleFit>, R: number): number | null {
  const centred = new Map([...fits].filter(([, f]) => f.off <= ON_AXLE_IN));
  const ring = wheelRing(centred, R);
  if (!ring) return null;
  let top = 0;
  let round = false;
  for (const b of ring.bodies) {
    const f = fits.get(b)!;
    top = Math.max(top, f.rMax);
    if (roundAboutAxle(f)) round = true;
  }
  return round ? top : null;
}

/** how far along a wheel's axle its motor is looked for, inches (the wheel's width and a motor's length) */
const WHEEL_MOTOR_REACH_IN = WHEEL_HALF_WIDTH_IN + MOTOR_LEN_IN[1] + MOTOR_FREE_IN;

/**
 * THE BODIES OF ONE WHEEL of radius `R` about the axle through `centre` along unit `axis`: those wholly
 * inside its own cylinder (a wheel's width along the axle, `R` + `slack` from it: never a frame plate,
 * which runs past it) and its shaft, of which what turns with it (`turnsWithWheel`), less any motor on
 * the axle (`axleMotors`: a gearbox face against the hub stands inside the hub's allowance, and is the
 * motor's). Bodies in `taken` are never used.
 *
 * `bounded` (the wheel search, not a click): A WHEEL ROW NEEDS A WHEEL (2026-11-27). At a spot with no
 * wheel the cylinder above held whatever chassis was inside it (measured on a real team assembly,
 * 2026-11-27). The spot must hold a RING, round and centred on the axle (`wheelRim`: a
 * tyre, a rim, a mecanum's side plates), or no row is offered there. The members are then chosen as
 * before. The ring is NOT a radial bound: a mecanum's rollers reach past its side plates to the tread, so
 * bounding by the ring dropped every roller, and the whole row when the plates stop above
 * `WHEEL_FLOOR_IN`; chassis beside the wheel is kept out by `turnsWithWheel`'s width rule as it was.
 */
function wheelBodies(parts: readonly MeshPart[], st: BodyStats, centre: V3, axis: V3, R: number, taken: ReadonlySet<number>, slack: number = WHEEL_SLACK_IN.catalogue, bounded = false): number[] {
  const near = new Set<number>();
  const reach = R + 0.5;
  for (const b of st.ids) {
    if (taken.has(b)) continue;
    const lo: V3 = [st.min[3 * b], st.min[3 * b + 1], st.min[3 * b + 2]];
    const hi: V3 = [st.max[3 * b], st.max[3 * b + 1], st.max[3 * b + 2]];
    // the wheel's own cylinder, by its box
    if (lo[0] <= centre[0] + reach && hi[0] >= centre[0] - reach && lo[1] <= centre[1] + reach && hi[1] >= centre[1] - reach && lo[2] <= centre[2] + reach && hi[2] >= centre[2] - reach) {
      near.add(b);
      continue;
    }
    // or centred on the axle further along it: a shaft, a motor
    const d = sub(boxCentre({ min: lo, max: hi }), centre);
    const al = dot(d, axis);
    if (Math.abs(al) <= WHEEL_MOTOR_REACH_IN && Math.hypot(d[0] - axis[0] * al, d[1] - axis[1] * al, d[2] - axis[2] * al) <= ON_AXLE_IN + 0.15) near.add(b);
  }
  const fits = axleFits(parts, st, near, centre, axis);
  const pool = new Map<number, AxleFit>();
  for (const [b, f] of fits) {
    const inside = f.rMax <= R + slack && f.lo >= -WHEEL_HALF_WIDTH_IN && f.hi <= WHEEL_HALF_WIDTH_IN;
    const shaft = f.off <= ON_AXLE_IN && f.rMax <= SHAFT_R_IN && f.hi - f.lo <= SHAFT_MAX_IN && f.lo <= WHEEL_HALF_WIDTH_IN && f.hi >= -WHEEL_HALF_WIDTH_IN;
    if (inside || shaft) pool.set(b, f);
  }
  if (bounded) {
    if (wheelRim(pool, R) === null) return [];
  }
  const keep = turnsWithWheel(pool, R);
  const ring = wheelRing(pool, R);
  if (ring) {
    const onAxle = new Map([...fits].filter(([, f]) => f.off <= ON_AXLE_IN));
    // the ring and what overlaps it on the axle (its hub) are never a motor's
    const protect = new Set(ring.bodies);
    for (const [b, f] of onAxle) if (Math.min(f.hi, ring.hi) - Math.max(f.lo, ring.lo) >= 0.02) protect.add(b);
    const motors = axleMotors(onAxle, protect);
    for (const b of motorExclusions(pool, motors, ring.lo, ring.hi)) keep.delete(b);
    // WHAT ITS SHAFT CARRIES past the wheel: a sprocket, a gear, a pulley, a collar
    const motorParts = motorExclusions(onAxle, motors, ring.lo, ring.hi);
    const carried = shaftCarries(fits, keep, ring, R, (b) => taken.has(b) || motorParts.has(b));
    for (const b of carried) keep.add(b);
    // and the screws in them (what lies on the axle was judged above: a bearing's rings beside a
    // collar are not the collar's)
    const turning = carried.map((b) => fits.get(b)!);
    for (const b of insideRotors(parts, st, turning, centre, axis, (x) => keep.has(x) || taken.has(x) || motorParts.has(x) || onAxle.has(x))) keep.add(b);
  }
  return [...keep].sort((a, b) => a - b);
}

/** a part GRIPS a shaft when its bore comes within this of the shaft's own radius, inches */
const GRIP_IN = 0.01;
/** how far along its shaft past the wheel a carried part may be, inches */
const SHAFT_CARRY_IN = 4;
/** a carried part is smaller than the wheel (under this share of its radius) and bigger than a
 *  bearing, a washer or a screw head (`CARRY_R_MIN_IN`: an 8 mm bearing's outer race is 0.30 in from
 *  the axle, goBILDA's collar 0.48, AndyMark's pulley 0.47, goBILDA's 6WD pinion 0.52) */
const CARRY_R_SHARE = 0.85;
const CARRY_R_MIN_IN = 0.4;

/**
 * WHAT A WHEEL'S SHAFT CARRIES past the wheel's own width (2026-10-04, owner: "gears for drivetrain"
 * are not found): on goBILDA's 6WD BIOBUZZ bot the gear the motor drives and the chain sprocket sit
 * 0.5 to 1.4 in inboard of each wheel, across the frame from it, and stood still while it turned;
 * AndyMark's wheels carry their belt pulleys the same way, goBILDA's mecanum its clamping collar. A
 * part ON THE AXLE that GRIPS a shaft of the wheel's (`keep`): its bore within `GRIP_IN` of the
 * shaft's radius, which only a bore shaped to the shaft does (goBILDA's 8 mm REX: the shaft 0.16 in,
 * a gear's and a sprocket's bore 0.14, a bearing's outer race 0.19; AndyMark's 3/8 hex: 0.22, its
 * pulley 0.19), round about the axle or a hub (`HUB_R_IN`: a split collar's halves and their screws),
 * `CARRY_R_MIN_IN` to `CARRY_R_SHARE` of the wheel, within `SHAFT_CARRY_IN` of it, no motor's, and in
 * no HOUSING: a bigger round part around it that is not turning (REV's UltraPlanetary output stage
 * grips the wheel's hex shaft inside its cartridges, and its motor is not found where its encoder sits
 * behind a gap). A bearing's outer race, a pillow block and the frame clear the shaft and stay.
 */
function shaftCarries(fits: ReadonlyMap<number, AxleFit>, keep: ReadonlySet<number>, ring: { lo: number; hi: number }, R: number, skip: (b: number) => boolean): number[] {
  const shafts = [...keep].map((b) => fits.get(b)).filter((f): f is AxleFit => !!f && f.off <= ON_AXLE_IN && f.rMax <= SHAFT_R_IN && f.hi - f.lo >= 0.3);
  if (!shafts.length) return [];
  const onAxle = [...fits].filter(([, f]) => f.off <= ON_AXLE_IN);
  const out: number[] = [];
  for (const [b, f] of onAxle) {
    if (keep.has(b) || skip(b) || f.rMax < CARRY_R_MIN_IN || f.rMax > CARRY_R_SHARE * R) continue;
    if (f.lo > ring.hi + SHAFT_CARRY_IN || f.hi < ring.lo - SHAFT_CARRY_IN) continue;
    if (!shafts.some((s) => f.lo <= s.hi + 0.05 && f.hi >= s.lo - 0.05 && f.rMin <= s.rMax + GRIP_IN)) continue;
    if (!roundAboutAxle(f) && f.rMax > HUB_R_IN) continue;
    const housed = onAxle.some(([h, hf]) => h !== b && !keep.has(h) && hf.rMax > f.rMax + 0.05 && hf.rMin >= f.rMax - 0.05 && Math.min(hf.hi, f.hi) - Math.max(hf.lo, f.lo) >= 0.05 && roundAboutAxle(hf));
    if (!housed) out.push(b);
  }
  return out;
}

// ---- gears that mesh with a wheel's --------------------------------------------------------------

/** a gear is at least this big from its axle, inches (goBILDA's 6WD pinion: 0.52) */
const GEAR_R_MIN_IN = 0.3;
/**
 * ⚠️ ...and a drive pinion that meshes a wheel's gear at least this big (2026-12-19): a small fine-pitch
 * motor pinion is under `GEAR_R_MIN_IN` from its axle, so a motor geared straight to a wheel's gear was
 * never found, and the drive read neither its motor nor its reduction. Only on a wheel's gear
 * (`findDriveGears`), and never a bolt head (`boltHead`).
 */
const PINION_R_MIN_IN = 0.15;
/**
 * TWO GEARS MESH when their outer circles cross by a tooth's depth (twice the addendum): two solids
 * in one plane cannot overlap, teeth can. Measured: goBILDA's 6WD pinion and wheel gear 0.09 in
 * (0.52 + 0.51 in on 0.94 in centres), AndyMark's 40T 20DP pair 0.10 (1.05 + 1.05 on 2.00: 20DP's
 * addendum is 0.05 in). At most `MESH_DEPTH_IN` and `MESH_DEPTH_SHARE` of the smaller gear.
 */
const MESH_DEPTH_IN = 0.25;
/** (an 8-tooth pinion's teeth cross 0.4 of its outer radius; the rest is the mesh's measuring) */
const MESH_DEPTH_SHARE = 0.45;
/** a body this thin along its axle is a face (a part modelled as surfaces), inches */
const FACE_SPAN_IN = 0.01;
/** ...and a face is a gear's only as a band this deep across its axle, inches (a tooth is 0.05 to 0.2) */
const TOOTH_BAND_IN = 0.05;

/**
 * Does body `b` mesh with the gear `gf` (an `axleFits` entry about `axis` through `pivot`)? Round about an
 * axle of its own parallel to it, in its plane, the two outer circles crossing by a tooth's depth
 * (`MESH_DEPTH_IN`), neither inside the other. Its axle's point and the ratio it turns at against the gear
 * (the pitch radii's, the outer radius less half the crossing; negative: meshed gears turn opposite ways).
 */
function meshes(parts: readonly MeshPart[], st: BodyStats, gf: AxleFit, pivot: V3, axis: V3, b: number, rMin = GEAR_R_MIN_IN): { pivot: V3; ratio: number; teeth: boolean; err: number; r: number } | null {
  const ext = Math.max(st.max[3 * b] - st.min[3 * b], st.max[3 * b + 1] - st.min[3 * b + 1], st.max[3 * b + 2] - st.min[3 * b + 2]);
  if (ext < 2 * rMin) return null;
  const d = sub([(st.min[3 * b] + st.max[3 * b]) / 2, (st.min[3 * b + 1] + st.max[3 * b + 1]) / 2, (st.min[3 * b + 2] + st.max[3 * b + 2]) / 2], pivot);
  const al = dot(d, axis);
  const rc = Math.hypot(d[0] - axis[0] * al, d[1] - axis[1] * al, d[2] - axis[2] * al);
  if (al < gf.lo - 0.5 || al > gf.hi + 0.5 || rc < 0.5 * gf.rMax || rc > gf.rMax + 3) return null;
  // along a model axis a body's box says most of it: as wide both ways across the axle, and its circle
  // near this gear's (the vertex passes below are for the few that are)
  const k = axis.findIndex((v) => Math.abs(v) > 0.999);
  if (k >= 0) {
    const w = [0, 1, 2].filter((j) => j !== k).map((j) => (st.max[3 * b + j] - st.min[3 * b + j]) / 2);
    const cross = gf.rMax + Math.max(w[0], w[1]) - rc;
      if (w[0] < 0.8 * w[1] || w[1] < 0.8 * w[0] || cross < -0.2 || cross > 0.5) return null;
  }
  // round about an axle parallel to it (its own fit can lean: a gear's teeth tilt its moments 10° on
  // goBILDA's 6WD pinion)
  const own = fitRound(parts, [b], axis);
  if (!own) return null;
  const of = axleFits(parts, st, new Set([b]), own.pivot, axis).get(b)!;
  if (of.rMax < rMin || !roundAboutAxle(of)) return null;
  // in its plane, and the two circles cross by a tooth's depth (neither inside the other)
  const dv = sub(own.pivot, pivot);
  const shift = dot(dv, axis);
  // (a gear modelled as surfaces is a face per body, no span along its axle: a face inside the other's
  // span is in its plane when it is a band at least a tooth deep, not a bare circle, 2026-12-17)
  if (Math.min(of.hi + shift, gf.hi) - Math.max(of.lo + shift, gf.lo) < Math.min(0.05, of.hi - of.lo, gf.hi - gf.lo) - 1e-3) return null;
  if ([of, gf].some((f) => f.hi - f.lo < FACE_SPAN_IN && f.rMax - f.rMin < TOOTH_BAND_IN)) return null;
  const dist = Math.hypot(dv[0] - axis[0] * shift, dv[1] - axis[1] * shift, dv[2] - axis[2] * shift);
  const depth = gf.rMax + of.rMax - dist;
  if (dist <= Math.abs(gf.rMax - of.rMax) || depth <= 0.01 || depth > Math.min(MESH_DEPTH_IN, MESH_DEPTH_SHARE * Math.min(gf.rMax, of.rMax))) return null;
  const t = toothRatio(gf.rMax, of.rMax, dist);
  // ⚠️ A BOLT HEAD IS NO PINION (2026-12-19): under `GEAR_R_MIN_IN` a round part beside a gear is as likely a
  // screw head as a pinion. One that small meshes only as a gear of its own (`isGear`: whole teeth, evenly
  // spaced; a round, domed or hex head has none)
  if (of.rMax < GEAR_R_MIN_IN && !isGear(parts, b, own.pivot, axis)) return null;
  return { pivot: own.pivot, ratio: -t.ratio, teeth: t.teeth, err: t.err, r: of.rMax };
}

/** what a shaft carries that is no gear and reaches under this many times the shaft's radius, and under a
 *  roller's least radius (`ROLLER_R_MIN_IN`), is a collar, a hub or a bearing; past it, a roller */
const SHAFT_HARDWARE_SHARE = 3;
/** a gear is at most this long along its axle, its hub with it, inches (a roller sleeve is longer) */
const GEAR_FACE_MAX_IN = 0.75;
/** a gear's own part (a web, a hub) reaches past the gear by this at most, inches */
const GEAR_PART_SLACK_IN = 0.02;
/** a gear meshes a body with at least this many points in its tooth ring */
const MESH_POINTS = 6;
/** a gear's tooth ring: from this share of its outer radius out */
const TOOTH_RING_SHARE = 0.84;

/**
 * ⚠️ **A SHAFT THAT ONLY CARRIES GEARS IS A TRANSMISSION, NOT A ROLLER** (2026-12-19, review: a shaft whose
 * gears turn a hood's sector was stored as a spinning roller). Its shaft is its longest body no wider than a
 * shaft (`SHAFT_R_IN`), and every size is read against that shaft's radius, never a fixed one. Every other
 * body on it is a gear (`isGear`: whole, evenly spaced teeth, at most `GEAR_FACE_MAX_IN` long) that meshes
 * another body (points of a body off the row in its tooth ring, along its face), a gear's own part (its web
 * or hub: short, along its face and no wider), or a collar, hub or bearing (short, and under both
 * `SHAFT_HARDWARE_SHARE` times the shaft's radius and `ROLLER_R_MIN_IN`). Anything else (a feed wheel, a silicone sleeve, an intake wheel) is a roller, and
 * the row is one. False when it is not one (no gear, or a roller on it).
 */
export function transmissionShaft(parts: readonly MeshPart[], bodies: readonly number[]): boolean {
  const fit = fitRound(parts, bodies);
  if (!fit) return false;
  const st = bodyStats(parts);
  const own = new Set(bodies);
  const fits = axleFits(parts, st, own, fit.pivot, fit.axis);
  let shaft: AxleFit | null = null;
  for (const f of fits.values()) if (f.off <= ON_AXLE_IN && f.rMax <= SHAFT_R_IN && (!shaft || f.hi - f.lo > shaft.hi - shaft.lo)) shaft = f;
  if (!shaft) return false;
  const gears: AxleFit[] = [];
  const rest: AxleFit[] = [];
  for (const [b, f] of fits) {
    if (f === shaft) continue;
    if (f.hi - f.lo <= GEAR_FACE_MAX_IN && isGear(parts, b, fit.pivot, fit.axis)) gears.push(f);
    else rest.push(f);
  }
  if (!gears.length) return false;
  // the rest is a collar, a hub or a bearing (short, and under `SHAFT_HARDWARE_SHARE` of the shaft's
  // radius), or a gear's own part (its web or hub: along its face and no wider); anything else is a roller
  for (const f of rest) {
    if (f.hi - f.lo > GEAR_FACE_MAX_IN) return false;
    if (f.rMax <= Math.min(SHAFT_HARDWARE_SHARE * shaft.rMax, ROLLER_R_MIN_IN)) continue;
    if (gears.some((g) => f.lo < g.hi && f.hi > g.lo && f.rMax <= g.rMax + GEAR_PART_SLACK_IN)) continue;
    return false;
  }
  // each gear's tooth ring holds points of a body off the row
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (const b of bodies) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], st.min[3 * b + k]); hi[k] = Math.max(hi[k], st.max[3 * b + k]); }
  const near = st.ids.filter((b) => !own.has(b) && [0, 1, 2].every((k) => st.min[3 * b + k] <= hi[k] && st.max[3 * b + k] >= lo[k]));
  const hits = gears.map(() => 0);
  eachVertex(parts, new Set(near), (x, y, z) => {
    const d = [x - fit.pivot[0], y - fit.pivot[1], z - fit.pivot[2]];
    const al = d[0] * fit.axis[0] + d[1] * fit.axis[1] + d[2] * fit.axis[2];
    const r = Math.hypot(d[0] - fit.axis[0] * al, d[1] - fit.axis[1] * al, d[2] - fit.axis[2] * al);
    gears.forEach((g, i) => {
      if (al >= g.lo && al <= g.hi && r <= g.rMax && r >= TOOTH_RING_SHARE * g.rMax) hits[i]++;
    });
  });
  return hits.every((n) => n >= MESH_POINTS);
}

/** a body's outline round its axle is read in this many sectors */
const OUTLINE_SECTORS = 720;
/** points read along each edge of a triangle at most (an outline from the vertices alone dips between a
 *  dome's); two per sector it crosses */
const EDGE_SAMPLES_MAX = 1440;
/** a side wall's normal is this square to the axle at least (its cosine to the axle at most) */
const WALL_TILT = 0.3;
/** an outline under the first share of its depth is between teeth, over the second a tooth (a simplified
 *  pinion's roots and tips come out uneven) */
const TOOTH_BAND: readonly [number, number] = [0.4, 0.6];
/** a gap between two teeth is a whole number of pitches to this share of one */
const PITCH_TOL = 0.25;
/** a gear has at least this many teeth */
const GEAR_TEETH_MIN = 8;
/** a gear's tooth depth over its outer radius is 4.5 / (N + 2) (2.25 modules over m(N + 2) / 2); read to
 *  within these shares of it (a polygon's flats are shallower, a finned wheel's fins deeper) */
const TOOTH_DEPTH_SHARE: readonly [number, number] = [0.5, 1.4];

/**
 * The TEETH round body `b`'s outline about `axis`, about the outline's own centre: its farthest point in each
 * sector, read along the edges of its side walls (triangles square to the axle, `WALL_TILT`). A tooth is a
 * run of sectors over `TOOTH_BAND` between runs under it; `n` counts them, 0 unless
 * they are evenly spaced round the whole circle (one in eight may be missing). `depth`: the outline's depth
 * over its outer radius.
 */
function gearTeeth(parts: readonly MeshPart[], b: number, pivot: V3, axis: V3): { n: number; depth: number } {
  const st = bodyStats(parts);
  const u = Math.abs(axis[0]) < 0.9 ? norm(cross([1, 0, 0], axis)) : norm(cross([0, 1, 0], axis));
  const v = cross(axis, u);
  // the side walls' points across the axle (a, c), read along their edges
  const pts: number[] = [];
  if (b >= st.n.length) return { n: 0, depth: 0 };
  const seenPart = new Set<number>();
  for (let r = st.runStart[b]; r < st.runStart[b + 1]; r++) seenPart.add(st.runPart[st.runIdx[r]]);
  const ac = (pos: Float32Array, k: number): [number, number] => {
    const dx = pos[k] - pivot[0], dy = pos[k + 1] - pivot[1], dz = pos[k + 2] - pivot[2];
    return [dx * u[0] + dy * u[1] + dz * u[2], dx * v[0] + dy * v[1] + dz * v[2]];
  };
  for (const pi of seenPart) {
    const p = parts[pi];
    const pos = p.positions;
    const body = p.body!;
    const tris = p.indices ? p.indices.length / 3 : pos.length / 9;
    for (let t = 0; t < tris; t++) {
      const i0 = p.indices ? p.indices[3 * t] : 3 * t;
      if (body[i0] !== b) continue;
      const ix = p.indices ? [p.indices[3 * t], p.indices[3 * t + 1], p.indices[3 * t + 2]] : [3 * t, 3 * t + 1, 3 * t + 2];
      // only its side walls: a face's diagonals cross inside its outline
      const e1: V3 = [pos[3 * ix[1]] - pos[3 * ix[0]], pos[3 * ix[1] + 1] - pos[3 * ix[0] + 1], pos[3 * ix[1] + 2] - pos[3 * ix[0] + 2]];
      const e2: V3 = [pos[3 * ix[2]] - pos[3 * ix[0]], pos[3 * ix[2] + 1] - pos[3 * ix[0] + 1], pos[3 * ix[2] + 2] - pos[3 * ix[0] + 2]];
      const nm = cross(e1, e2);
      const nl = Math.hypot(nm[0], nm[1], nm[2]);
      if (!(nl > 0) || Math.abs(dot(nm, axis)) > WALL_TILT * nl) continue;
      for (let e = 0; e < 3; e++) {
        const [a0, c0] = ac(pos, 3 * ix[e]);
        const [a1, c1] = ac(pos, 3 * ix[(e + 1) % 3]);
        // (a point in every sector the edge crosses: a sector the outline skips would read an inner edge's)
        let da = Math.abs(Math.atan2(c1, a1) - Math.atan2(c0, a0));
        if (da > Math.PI) da = 2 * Math.PI - da;
        const steps = Math.min(EDGE_SAMPLES_MAX, 2 + Math.ceil((4 * da * OUTLINE_SECTORS) / (2 * Math.PI)));
        for (let q = 0; q <= steps; q++) pts.push(a0 + ((a1 - a0) * q) / steps, c0 + ((c1 - c0) * q) / steps);
      }
    }
  }
  // the outline about a centre: its farthest point in each sector
  const outline = (ca: number, cc: number): { far: Float64Array; fa: Float64Array; fc: Float64Array } => {
    const far = new Float64Array(OUTLINE_SECTORS).fill(-1);
    const fa = new Float64Array(OUTLINE_SECTORS);
    const fc = new Float64Array(OUTLINE_SECTORS);
    for (let i = 0; i < pts.length; i += 2) {
      const a = pts[i] - ca;
      const c = pts[i + 1] - cc;
      const k = Math.min(OUTLINE_SECTORS - 1, Math.floor(((Math.atan2(c, a) + Math.PI) / (2 * Math.PI)) * OUTLINE_SECTORS));
      const r = Math.hypot(a, c);
      if (r > far[k]) {
        far[k] = r;
        fa[k] = pts[i];
        fc[k] = pts[i + 1];
      }
    }
    return { far, fa, fc };
  };
  // ...about its own centre, the mean of that outline (a box's centre is off an odd count's axle)
  let ca = 0;
  let cc = 0;
  let o = outline(0, 0);
  for (let it = 0; it < 2; it++) {
    let sa = 0;
    let sc = 0;
    let m = 0;
    for (let k = 0; k < OUTLINE_SECTORS; k++) if (o.far[k] >= 0) { sa += o.fa[k]; sc += o.fc[k]; m++; }
    if (!m) break;
    ca = sa / m;
    cc = sc / m;
    o = outline(ca, cc);
  }
  const far = o.far;
  let top = 0;
  let low = Infinity;
  let seen = 0;
  for (const r of far) if (r >= 0) { seen++; top = Math.max(top, r); low = Math.min(low, r); }
  if (seen < OUTLINE_SECTORS / 4 || !(top > low)) return { n: 0, depth: 0 };
  const depth = (top - low) / top;
  const up = low + TOOTH_BAND[1] * (top - low);
  const dn = low + TOOTH_BAND[0] * (top - low);
  const s0 = far.findIndex((r) => r >= 0 && r <= dn);
  const tips: number[] = [];
  let high = false;
  for (let i = 1; i <= OUTLINE_SECTORS; i++) {
    const k = (s0 + i) % OUTLINE_SECTORS;
    const r = far[k];
    if (r < 0) continue;
    if (!high && r >= up) {
      high = true;
      tips.push(k);
    } else if (high && r <= dn) high = false;
  }
  if (tips.length < 2) return { n: 0, depth };
  // evenly spaced: every gap a whole number of one pitch (the median gap); a tooth or so may be missing,
  // simplified away (an imported 9-tooth pinion read eight)
  const gaps = tips.map((t, i) => (tips[(i + 1) % tips.length] - t + OUTLINE_SECTORS) % OUTLINE_SECTORS || OUTLINE_SECTORS);
  const pitch = [...gaps].sort((x, y) => x - y)[Math.floor(gaps.length / 2)];
  const n = Math.round(OUTLINE_SECTORS / pitch);
  let missing = 0;
  for (const g of gaps) {
    const m = Math.round(g / pitch);
    if (m < 1 || Math.abs(g / pitch - m) > PITCH_TOL) return { n: 0, depth };
    missing += m - 1;
  }
  if (tips.length + missing !== n || missing > Math.max(1, Math.floor(n / 8))) return { n: 0, depth };
  return { n, depth };
}

/**
 * ⚠️ IS BODY `b` A GEAR (2026-12-19, review: a button head's dome or a chamfer ring passed a count of points
 * between root and tip)? At least `GEAR_TEETH_MIN` whole teeth evenly spaced round it (`gearTeeth`), as deep
 * as that many teeth are (`TOOTH_DEPTH_SHARE`): a hex or round head has no teeth, a finned intake wheel's
 * fins run down to its hub.
 */
function isGear(parts: readonly MeshPart[], b: number, pivot: V3, axis: V3): boolean {
  const t = gearTeeth(parts, b, pivot, axis);
  const want = 4.5 / (t.n + 2);
  return t.n >= GEAR_TEETH_MIN && t.depth >= TOOTH_DEPTH_SHARE[0] * want && t.depth <= TOOTH_DEPTH_SHARE[1] * want;
}

/** standard gear modules, inches: metric 0.5 to 1.5 mm, and 48, 32, 24 and 20 diametral pitch */
const GEAR_MODULES_IN = [0.5, 0.6, 0.75, 0.8, 1, 1.25, 1.5].map((m) => m / 25.4).concat([48, 32, 24, 20].map((p) => 1 / p));
/** a tooth count read off a module is whole to this */
const TOOTH_TOL = 0.2;
/** the follower's outer circle gives its count to this, teeth (its tips are read off a mesh) */
const FOLLOW_TOOTH_TOL = 0.5;

/**
 * ⚠️ THE RATIO OF TWO MESHED GEARS IS THEIR TOOTH COUNTS' (2026-12-19). Pitch radii read as "outer less
 * half the crossing" are off by a tooth on a small pinion (its outer circle is about a fifth past its
 * pitch circle), so a pair with a small pinion read well short of its ratio. With one module m both outer radii are m(N+2)/2 and the centres
 * m(N1+N2)/2 apart: the standard module that makes both counts whole, with the follower's outer circle
 * within half a tooth, gives them (`teeth`); of several, the least total error. None does
 * (a pair placed off its centres): the pitch radii's.
 */
function toothRatio(lead: number, follow: number, dist: number): { ratio: number; teeth: boolean; err: number } {
  // every module that fits, the one with the least error in all three readings wins (not the first: a
  // finer module can make the counts whole too, a tooth off)
  let best: { ratio: number; teeth: boolean; err: number } | null = null;
  for (const m of GEAR_MODULES_IN) {
    const n1 = (2 * lead) / m - 2;
    const n2 = (2 * dist) / m - n1;
    const r1 = Math.round(n1);
    const r2 = Math.round(n2);
    const f = Math.abs((2 * follow) / m - 2 - r2);
    if (r1 < 6 || r2 < 6 || Math.abs(n1 - r1) > TOOTH_TOL || Math.abs(n2 - r2) > TOOTH_TOL || f > FOLLOW_TOOTH_TOL) continue;
    const err = Math.abs(n1 - r1) + Math.abs(n2 - r2) + f;
    if (!best || err < best.err) best = { ratio: r1 / r2, teeth: true, err };
  }
  if (best) return best;
  const depth = lead + follow - dist;
  return { ratio: (lead - depth / 2) / (follow - depth / 2), teeth: false, err: Infinity };
}

/**
 * ⚠️ **A GEAR MESHED WITH A TURRET'S RING STAYS ON THE FRAME AND TURNS** (2026-12-16). A turret takes what
 * stands on its ring and within its reach (`findTurret`), and its ring's piece grows through every contact,
 * so the frame's pinion, whose teeth touch the ring gear's, was taken into the turret and swung round its
 * axis with it. Each body round about an upright axle of its own that meshes with a gear on the turret's
 * axis (`meshes`: a round turret body centred on the axis) is grown to its axle (`spinAxle`, a driven
 * part) and becomes a `spin` geared to the turret (`follows`, group `gi`): out of the turret, turning on
 * its own axle as the turret turns; the caller takes their bodies out of the turret. `ring`: the turret's
 * axis (x, y). Bodies in `taken` are never used.
 */
export function findTurretGears(parts: readonly MeshPart[], gi: number, turret: readonly number[], ring: readonly [number, number], taken: ReadonlySet<number>): MotionGroup[] {
  const st = bodyStats(parts);
  const axis: V3 = [0, 0, 1];
  const pivot: V3 = [ring[0], ring[1], 0];
  const own = new Set(turret);
  const fits = axleFits(parts, st, own, pivot, axis);
  const gears = [...fits.values()].filter((f) => f.off <= ON_AXLE_IN && f.rMax >= GEAR_R_MIN_IN && roundAboutAxle(f));
  const onAxis = new Set([...fits].filter(([, f]) => f.off <= ON_AXLE_IN).map(([b]) => b));
  const used = new Set([...taken].filter((b) => !own.has(b)));
  for (const b of onAxis) used.add(b);
  // what lies inside the ring gear's teeth is the turret's: a gear split into its faces leaves its teeth
  // as bodies of their own, and they touch the pinion's
  const tip = Math.max(0, ...gears.map((f) => f.rMax));
  for (const b of own) if (Math.hypot((st.min[3 * b] + st.max[3 * b]) / 2 - ring[0], (st.min[3 * b + 1] + st.max[3 * b + 1]) / 2 - ring[1]) <= tip) used.add(b);
  const out: MotionGroup[] = [];
  for (const gf of gears) {
    for (const b of st.ids) {
      if (used.has(b)) continue;
      const m = meshes(parts, st, gf, pivot, axis, b);
      if (!m) continue;
      const g = spinAxle(parts, b, { axis, pivot: m.pivot }, true);
      if (g.motor) continue;
      const bodies = g.bodies.filter((x) => !used.has(x));
      if (!bodies.includes(b)) continue;
      for (const x of bodies) used.add(x);
      // the ratio from the pinion: the largest round body on its axle in the ring gear's plane (the body
      // that met the ring may be a bearing beside it), its pitch circle a tooth inside its tips, and the
      // ring's pitch circle the rest of the centre distance (a ring gear's outer radius can be a hub's)
      const D = Math.hypot(m.pivot[0] - ring[0], m.pivot[1] - ring[1]);
      const pf = axleFits(parts, st, new Set(bodies), [m.pivot[0], m.pivot[1], 0], axis);
      let rp = 0;
      for (const f of pf.values()) if (f.off <= ON_AXLE_IN && roundAboutAxle(f) && f.hi >= gf.lo - 0.05 && f.lo <= gf.hi + 0.05 && f.rMax < D) rp = Math.max(rp, f.rMax);
      const depth = Math.min(Math.max(gf.rMax + rp - D, 0), MESH_DEPTH_SHARE * rp);
      const pitch = rp - depth / 2;
      // whole tooth counts when one module makes them (`toothRatio`), else the pitch circles'
      const tr = rp > 0 ? toothRatio(gf.rMax, rp, D) : null;
      const ratio = tr?.teeth ? -tr.ratio : rp > 0 && pitch > 0 ? -(D - pitch) / pitch : m.ratio;
      out.push({ role: 'spin', bodies: bodies.sort((x, y) => x - y), follows: { group: gi, ratio: Math.round(ratio * 100) / 100 }, found: true });
    }
  }
  return out;
}

/**
 * GEARS DRIVEN BY THE WHEELS (and gears they drive in turn, two deep: an idler train): for every gear
 * on a wheel group's axle (round about it, under 0.9 of the tyre's radius: the tyre meshes nothing)
 * each body not in `taken`, round about its own axle parallel to it, in its plane, meshing with it,
 * grown to its own axle (`spinAxle`, never a motor's part: the motor that drives the train stays).
 * Each is a `spin` group geared to its leader (`follows`), the ratio the pitch radii's (the outer
 * radius less half the crossing, the same module), negative: meshed gears turn opposite ways. Leaders
 * are indices into `motion`; the groups returned go after it in order (their own indices follow on).
 */
export function findDriveGears(parts: readonly MeshPart[], motion: readonly MotionGroup[], taken: ReadonlySet<number>): MotionGroup[] {
  const st = bodyStats(parts);
  const used = new Set(taken);
  const out: MotionGroup[] = [];
  // each pair's two radii, and whether its ratio is read off whole tooth counts
  const pairs: { at: number; lead: number; r: number; err: number }[] = [];
  const queue = motion.flatMap((g, gi) => (g.role === 'wheel' && g.bodies.length ? [{ gi, bodies: g.bodies, depth: 0 }] : []));
  while (queue.length) {
    const q = queue.shift()!;
    // its axle, from the bodies centred on it (a wheel's hundreds of rollers are not: reading their
    // vertices cost a mecanum bot 0.1 s)
    const hint = q.depth === 0 ? wheelAxisHint(parts, q.bodies) : undefined;
    const box = boxCentre(setMoments(st, q.bodies));
    const centred = hint
      ? q.bodies.filter((b) => {
          const d = sub([(st.min[3 * b] + st.max[3 * b]) / 2, (st.min[3 * b + 1] + st.max[3 * b + 1]) / 2, (st.min[3 * b + 2] + st.max[3 * b + 2]) / 2], box);
          const al = dot(d, hint);
          return Math.hypot(d[0] - hint[0] * al, d[1] - hint[1] * al, d[2] - hint[2] * al) <= ON_AXLE_IN;
        })
      : q.bodies;
    const fit = fitRound(parts, centred.length ? centred : q.bodies, hint);
    if (!fit) continue;
    const { axis, pivot } = fit;
    const fits = axleFits(parts, st, new Set(centred), pivot, axis);
    // ⚠️ the tyre's radius is the wheel row's own reach across its axle: the bodies centred on the axle
    // can stop short of it (a mecanum wheel's side plates, its rollers off the axle), and 0.85 of those
    // left out a wheel gear about as large as the wheel (2026-12-19)
    let tyre = Math.max(...[...fits.values()].map((f) => f.rMax));
    if (q.depth === 0) {
      const lo = [Infinity, Infinity, Infinity];
      const hi = [-Infinity, -Infinity, -Infinity];
      for (const b of q.bodies) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], st.min[3 * b + k]); hi[k] = Math.max(hi[k], st.max[3 * b + k]); }
      const across = [0, 1, 2].filter((k) => Math.abs(axis[k]) < 0.5).map((k) => (hi[k] - lo[k]) / 2);
      if (across.length === 2) tyre = Math.max(tyre, Math.min(...across));
    }
    const gears = [...fits.values()].filter((f) => f.off <= ON_AXLE_IN && f.rMax >= GEAR_R_MIN_IN && roundAboutAxle(f) && (q.depth > 0 || f.rMax < 0.9 * tyre));
    for (const [gb, wf] of fits) {
      if (!gears.includes(wf)) continue;
      // ⚠️ measured about its own centre, not the wheel's axle: a gear a little off it read its radius as
      // much over as its teeth cross, and its pinion did not mesh (2026-12-19, an imported robot)
      const self = wf.off > GEAR_OFF_IN ? fitRound(parts, [gb], axis) : null;
      const dv = self ? sub(self.pivot, pivot) : null;
      const along = dv ? dot(dv, axis) : 0;
      const near = dv && Math.hypot(dv[0] - axis[0] * along, dv[1] - axis[1] * along, dv[2] - axis[2] * along) <= ON_AXLE_IN;
      const gp: V3 = near ? [pivot[0] + dv![0] - axis[0] * along, pivot[1] + dv![1] - axis[1] * along, pivot[2] + dv![2] - axis[2] * along] : pivot;
      const gf = gp === pivot ? wf : (axleFits(parts, st, new Set([gb]), gp, axis).get(gb) ?? wf);
      for (const b of st.ids) {
        if (used.has(b)) continue;
        const m = meshes(parts, st, gf, gp, axis, b, PINION_R_MIN_IN);
        if (!m) continue;
        // meshed, it is driven: a pinion 0.16 in off its gearbox face (goBILDA's 6WD) is not the motor's
        const g = spinAxle(parts, b, { axis, pivot: m.pivot }, true);
        if (g.motor) continue;
        const bodies = g.bodies.filter((x) => !used.has(x));
        if (!bodies.includes(b)) continue;
        for (const x of bodies) used.add(x);
        const ratio = m.ratio;
        const gi = motion.length + out.length;
        pairs.push({ at: out.length, lead: gf.rMax, r: m.r, err: m.err });
        out.push({ role: 'spin', bodies, follows: { group: q.gi, ratio: Math.round(ratio * 100) / 100 }, found: true });
        if (q.depth < 2) queue.push({ gi, bodies, depth: q.depth + 1 });
      }
    }
  }
  // a pair placed off its centres turns as the pair of the same two gears whose counts read the most whole
  // (2026-12-19, an imported robot: some pinions sat a little out of their centres, and one snapped whole
  // on another module, a tooth off)
  for (const p of pairs) {
    let twin: (typeof pairs)[number] | null = null;
    for (const o of pairs) if (o.err < (twin ?? p).err && Math.abs(o.lead - p.lead) <= SAME_GEAR_IN && Math.abs(o.r - p.r) <= SAME_GEAR_IN) twin = o;
    if (twin) out[p.at].follows = { ...out[p.at].follows!, ratio: out[twin.at].follows!.ratio };
  }
  return out;
}
/** a wheel's gear further than this off its axle is measured about its own centre, inches */
const GEAR_OFF_IN = 0.01;
/** two gears this close in outer radius are one gear, inches */
const SAME_GEAR_IN = 0.02;

/**
 * the motor on a pulley's shaft: the run of bodies round about the axle and no wider than a can, along it
 * from the pulley's span with gaps under `AXLE_GAP_IN` (its can, gearbox stages), on whichever side holds a
 * can-sized one (`CAN_R_IN`); then all that lies along that run within a can's reach of the axle, round or
 * not (a square gearbox, its face, the bolts in it)
 */
function motorBehind(parts: readonly MeshPart[], st: BodyStats, pivot: V3, axis: V3, span: AxleFit, may: (b: number) => boolean): number[] {
  const wide = CAN_R_IN[1] + 0.3;
  const reach = 8;
  const near = new Set<number>();
  for (const b of st.ids) {
    if (!may(b)) continue;
    const c: V3 = [(st.min[3 * b] + st.max[3 * b]) / 2 - pivot[0], (st.min[3 * b + 1] + st.max[3 * b + 1]) / 2 - pivot[1], (st.min[3 * b + 2] + st.max[3 * b + 2]) / 2 - pivot[2]];
    const al = dot(c, axis);
    if (Math.abs(al) < reach && Math.hypot(c[0] - axis[0] * al, c[1] - axis[1] * al, c[2] - axis[2] * al) < wide) near.add(b);
  }
  const fits = axleFits(parts, st, near, pivot, axis);
  const on = [...near].filter((b) => {
    const f = fits.get(b)!;
    return f.off <= ON_AXLE_IN && roundAboutAxle(f) && f.rMax <= wide;
  });
  const side = (dir: 1 | -1): number[] => {
    const run: number[] = [];
    let edge = dir > 0 ? span.hi : span.lo;
    const left = on.slice().sort((x, y) => dir * (fits.get(x)!.lo - fits.get(y)!.lo));
    for (let more = true; more; ) {
      more = false;
      for (const b of left) {
        const f = fits.get(b)!;
        if (run.includes(b) || (dir > 0 ? f.lo > edge + AXLE_GAP_IN || f.hi <= edge : f.hi < edge - AXLE_GAP_IN || f.lo >= edge)) continue;
        run.push(b);
        edge = dir > 0 ? Math.max(edge, f.hi) : Math.min(edge, f.lo);
        more = true;
      }
    }
    if (!run.some((b) => fits.get(b)!.rMax >= CAN_R_IN[0])) return [];
    const lo = Math.min(...run.map((b) => fits.get(b)!.lo), dir > 0 ? span.hi : Infinity) - AXLE_GAP_IN;
    const hi = Math.max(...run.map((b) => fits.get(b)!.hi), dir > 0 ? -Infinity : span.lo) + AXLE_GAP_IN;
    return [...near].filter((b) => {
      const f = fits.get(b)!;
      return f.rMax <= wide && f.lo >= lo && f.hi <= hi && (dir > 0 ? f.lo >= span.hi - AXLE_GAP_IN : f.hi <= span.lo + AXLE_GAP_IN);
    });
  };
  return [...new Set([...side(1), ...side(-1)])];
}

/** a pulley's own bodies about its axle: round about it, within its rim, along its span or beside it by as
 *  much again (a pulley split into its faces, or in two halves), without the shaft past it or the motor
 *  behind it */
function pulleyOf(parts: readonly MeshPart[], st: BodyStats, b: number, pivot: V3, axis: V3, r: number, span: AxleFit): number[] {
  const w = span.hi - span.lo + 0.05;
  const near = new Set<number>();
  const lo = [0, 1, 2].map((k) => st.min[3 * b + k] - 0.05 - w * Math.abs(axis[k]));
  const hi = [0, 1, 2].map((k) => st.max[3 * b + k] + 0.05 + w * Math.abs(axis[k]));
  for (const x of st.ids) if ([0, 1, 2].every((k) => st.min[3 * x + k] >= lo[k] && st.max[3 * x + k] <= hi[k])) near.add(x);
  const fits = axleFits(parts, st, near, pivot, axis);
  return [...near].filter((x) => {
    const f = fits.get(x)!;
    return x === b || (f.off <= ON_AXLE_IN && roundAboutAxle(f) && f.rMax <= r + 0.05 && f.lo >= span.lo - w && f.hi <= span.hi + w && f.rMin > 0.05);
  });
}

/** a belt's pulley is this big from its axle, inches: a 12T GT2 pulley is 0.15, a 60T HTD5 1.9 */
const PULLEY_R_IN: readonly [number, number] = [0.15, 2];
/** a belt hugs a pulley within this of its outer radius, inches (a belt is 0.06 to 0.2 thick) */
const BELT_HUG_IN = 0.3;
/** ...and wraps at least this many of `BELT_BINS` bins round it */
const BELT_WRAP_BINS = 9;
const BELT_BINS = 36;
/** a belt is no thicker than this along the axle, inches (an HTD5 belt is 0.59 wide) */
const BELT_WIDE_IN = 1;
/** every point of a belt lies this close to the run round its two pulleys' rims, inches: outside by its
 *  thickness, inside by a flange's height and a tooth's depth, and inside by no more than `BELT_IN_SHARE`
 *  of the rim's radius (a link plate round a shaft and a screw fills the run between them) */
const BELT_BAND_IN: readonly [number, number] = [-0.45, 0.3];
const BELT_IN_SHARE = 0.6;

/**
 * ⚠️ **A BELT TURNS THE PULLEY AT ITS OTHER END** (2026-12-16). An imported robot drives every wheel, its
 * transfer and its flywheel through timing belts from motors on other axles, and models the belts. The
 * wheel's pulley turned with the wheel (`shaftCarries`) and the motor's stood still. For every pulley on a
 * spinning row's axle (`spinLine`; round about it, within `PULLEY_R_IN`, smaller than the row's largest part)
 * a BELT is a body not in `taken`, no wider than `BELT_WIDE_IN` along the axle, across the pulley's plane,
 * with no point inside the pulley and points within `BELT_HUG_IN` of its rim in at least `BELT_WRAP_BINS` of
 * `BELT_BINS` bins round it. Its far end holds the other pulley: a body round about a parallel axle of its
 * own, in the belt's plane, on the line to the belt's farthest point, whose rim the belt hugs there. That
 * pulley is grown to its axle (`spinAxle`, a driven part, never a motor's) and becomes a `spin` geared to
 * the row (`follows`, the radii's ratio, positive: a belt turns both pulleys the same way). A pulley on a
 * turret may be the turret's (a launcher's motor rides it): `turrets` are rows whose bodies it may take; the
 * caller takes them out of the turret, which then carries the pulley (`deriveMotion`). Leaders are indices
 * into `motion`; the rows returned go after it in order.
 */
export function findBeltDriven(parts: readonly MeshPart[], motion: readonly MotionGroup[], taken: ReadonlySet<number>, turrets: ReadonlySet<number> = new Set(), ride?: Map<number, number[]>): MotionGroup[] {
  const st = bodyStats(parts);
  const mayTake = new Set(motion.flatMap((g, gi) => (turrets.has(gi) ? g.bodies : [])));
  // the turret a row rides: its centre inside the turret's box, the same test `deriveMotion` makes
  const carrierOf = (g: MotionGroup): number | undefined => {
    const c = boxCentre(setMoments(st, g.bodies));
    for (const ti of turrets) {
      const t = motion[ti];
      if (g === t || !t.bodies.length) continue;
      const mo = setMoments(st, t.bodies);
      if ([0, 1, 2].every((k) => c[k] >= mo.min[k] - 0.5 && c[k] <= mo.max[k] + 0.5)) return ti;
    }
    return undefined;
  };
  const used = new Set([...taken].filter((b) => !mayTake.has(b)));
  const out: MotionGroup[] = [];
  motion.forEach((g, gi) => {
    if (!g.bodies.length || !(g.role === 'wheel' || g.role === 'roller' || g.role === 'flywheel')) return;
    const mine = new Set(g.bodies);
    const line = spinLine(parts, g.bodies, g.role);
    if (!line) return;
    const { axis, pivot } = line;
    const e1 = norm(Math.abs(axis[2]) < 0.9 ? cross(axis, [0, 0, 1]) : cross(axis, [1, 0, 0]));
    const e2 = cross(axis, e1);
    const fits = axleFits(parts, st, new Set(g.bodies), pivot, axis);
    const top = Math.max(...[...fits.values()].map((f) => f.rMax));
    const pulleys = [...fits.values()].filter((f) => f.off <= ON_AXLE_IN && f.rMax >= PULLEY_R_IN[0] && f.rMax <= PULLEY_R_IN[1] && f.rMax < 0.85 * top && roundAboutAxle(f));
    // the plane coordinates of a point about the leader's axle: along it, and across it in two directions
    const local = (x: number, y: number, z: number): V3 => {
      const d: V3 = [x - pivot[0], y - pivot[1], z - pivot[2]];
      return [dot(d, axis), dot(d, e1), dot(d, e2)];
    };
    for (const pf of pulleys) {
      // belts by their boxes first: across the pulley's plane, round its axle
      const cand = new Set<number>();
      for (const b of st.ids) {
        if (used.has(b) || mine.has(b)) continue;
        const c = local((st.min[3 * b] + st.max[3 * b]) / 2, (st.min[3 * b + 1] + st.max[3 * b + 1]) / 2, (st.min[3 * b + 2] + st.max[3 * b + 2]) / 2);
        const ext = Math.max(st.max[3 * b] - st.min[3 * b], st.max[3 * b + 1] - st.min[3 * b + 1], st.max[3 * b + 2] - st.min[3 * b + 2]);
        if (c[0] < pf.lo - BELT_WIDE_IN || c[0] > pf.hi + BELT_WIDE_IN || ext < 2 * pf.rMax + 0.5 || Math.hypot(c[1], c[2]) > ext) continue;
        cand.add(b);
      }
      if (!cand.size) continue;
      const facts = new Map<number, { lo: number; hi: number; inside: boolean; bins: Set<number>; far: number; fu: number; fw: number }>();
      eachVertex(parts, cand, (x, y, z, b) => {
        const [al, u, w] = local(x, y, z);
        const k = facts.get(b) ?? { lo: Infinity, hi: -Infinity, inside: false, bins: new Set<number>(), far: 0, fu: 0, fw: 0 };
        facts.set(b, k);
        k.lo = Math.min(k.lo, al);
        k.hi = Math.max(k.hi, al);
        const r = Math.hypot(u, w);
        if (r < 0.5 * pf.rMax) k.inside = true;
        else if (r <= pf.rMax + BELT_HUG_IN) k.bins.add(Math.min(BELT_BINS - 1, Math.floor(((Math.atan2(w, u) + Math.PI) / (2 * Math.PI)) * BELT_BINS)));
        if (r > k.far) {
          k.far = r;
          k.fu = u;
          k.fw = w;
        }
      });
      for (const [belt, k] of facts) {
        // across the pulley's plane: within its span, or beside it by a belt's width (a pulley split into its
        // faces can leave its toothed face apart from its flange)
        if (k.inside || k.bins.size < BELT_WRAP_BINS || k.hi - k.lo > BELT_WIDE_IN || k.hi < pf.lo - BELT_WIDE_IN || k.lo > pf.hi + BELT_WIDE_IN) continue;
        // the pulley at the far end: on the line to the belt's farthest point, under the belt (their spans
        // along the axle overlap: a gear beside the pulley is not), its rim there (the closest rim: a motor's
        // face behind the pulley is round and larger)
        const dir = [k.fu / k.far, k.fw / k.far];
        let other: { b: number; pivot: V3; r: number; miss: number } | null = null;
        for (const b of st.ids) {
          if (used.has(b) || mine.has(b) || b === belt) continue;
          const c = local((st.min[3 * b] + st.max[3 * b]) / 2, (st.min[3 * b + 1] + st.max[3 * b + 1]) / 2, (st.min[3 * b + 2] + st.max[3 * b + 2]) / 2);
          if (c[0] < k.lo - 0.5 || c[0] > k.hi + 0.5) continue;
          const along = c[1] * dir[0] + c[2] * dir[1];
          if (along < pf.rMax || along > k.far || Math.abs(c[1] * dir[1] - c[2] * dir[0]) > 0.5) continue;
          const own = fitRound(parts, [b], axis);
          if (!own) continue;
          const of = axleFits(parts, st, new Set([b]), own.pivot, axis).get(b)!;
          const o = local(own.pivot[0], own.pivot[1], own.pivot[2]);
          if (of.rMax < PULLEY_R_IN[0] || of.rMax > PULLEY_R_IN[1] || !roundAboutAxle(of) || Math.min(o[0] + of.hi, k.hi) - Math.max(o[0] + of.lo, k.lo) < Math.min(0.05, (k.hi - k.lo) / 2)) continue;
          const reach = o[1] * dir[0] + o[2] * dir[1] + of.rMax;
          const miss = Math.abs(k.far - reach);
          if (Math.abs(c[1] * dir[1] - c[2] * dir[0]) > 0.5 || miss > BELT_HUG_IN) continue;
          if (!other || miss < other.miss) other = { b, pivot: own.pivot, r: of.rMax, miss };
        }
        if (!other) continue;
        // the whole belt runs round the two rims (a bent sheet that touches one rim does not)
        const B = local(other.pivot[0], other.pivot[1], other.pivot[2]);
        const ab = Math.hypot(B[1], B[2]);
        // ...and the radius it wraps at each end, midway through the belt behind that pulley: the ratio (its
        // pitch line, to a tenth of a millimetre; a flange on one pulley and not the other leaves the outer
        // radii's off)
        let off = false;
        const wrap = [Infinity, 0, Infinity, 0];
        eachVertex(parts, new Set([belt]), (x, y, z) => {
          if (off) return;
          const [, u, w] = local(x, y, z);
          let sd = Infinity;
          let rt = pf.rMax;
          for (let t = 0; t <= 1.0001; t += 0.02) {
            const r = pf.rMax + t * (other!.r - pf.rMax);
            const d = Math.hypot(u - t * B[1], w - t * B[2]) - r;
            if (d < sd) (sd = d), (rt = r);
          }
          if (sd < Math.max(BELT_BAND_IN[0], -BELT_IN_SHARE * rt) || sd > BELT_BAND_IN[1]) off = true;
          const t = (u * B[1] + w * B[2]) / (ab * ab);
          const e = t < 0 ? 0 : t > 1 ? 2 : -1;
          if (e < 0) return;
          const r = e ? Math.hypot(u - B[1], w - B[2]) : Math.hypot(u, w);
          wrap[e] = Math.min(wrap[e], r);
          wrap[e + 1] = Math.max(wrap[e + 1], r);
        });
        // its inside lies on both rims: a belt round a larger pulley is not round a spacer on its axle
        const onRim = (inner: number, r: number): boolean => inner <= r + 0.05 && inner >= r + Math.max(BELT_BAND_IN[0], -BELT_IN_SHARE * r);
        if (off || !onRim(wrap[0], pf.rMax) || !onRim(wrap[2], other.r)) continue;
        const ratio = wrap[0] < wrap[1] && wrap[2] < wrap[3] ? (wrap[0] + wrap[1]) / (wrap[2] + wrap[3]) : pf.rMax / other.r;
        // a pulley on a motor's shaft turns and the motor stays: then only the pulley, what is round about its
        // axle within its rim and its span (`spinAxle` keeps nothing of a motor's it knows).
        // A motor `spinAxle` did not know (a can read as one body, or a gearbox read in pieces) shows as a
        // round can on the axle (`CAN_R_IN`): the same.
        const grown = spinAxle(parts, other.b, { axis, pivot: other.pivot }, true);
        const gfit = axleFits(parts, st, new Set(grown.bodies), other.pivot, axis);
        const can = [...gfit].some(([x, f]) => x !== other!.b && f.off <= ON_AXLE_IN && roundAboutAxle(f) && f.rMax >= CAN_R_IN[0] && f.rMax <= CAN_R_IN[1]);
        const span = axleFits(parts, st, new Set([other.b]), other.pivot, axis).get(other.b)!;
        const near = (grown.motor || can ? pulleyOf(parts, st, other.b, other.pivot, axis, other.r, span) : grown.bodies).filter((x) => !used.has(x) && !mine.has(x));
        // past its own rim only what is round about its axle turns with it (a roller it drives does; the
        // bolts round a motor's face do not)
        const fit = axleFits(parts, st, new Set(near), other.pivot, axis);
        const bodies = near.filter((x) => {
          const f = fit.get(x)!;
          return x === other!.b || f.rMax <= other!.r + 0.05 || (f.off <= ON_AXLE_IN && roundAboutAxle(f));
        });
        if (!bodies.includes(other.b)) continue;
        for (const x of bodies) used.add(x);
        used.add(belt);
        // a belt keeps its pulleys' axles apart: a motor driving a part a turret carries is on the turret,
        // with what is on its shaft within a can's reach (its gearbox, the bolts on its face)
        const carrier = ride ? carrierOf(g) : undefined;
        if (ride && carrier !== undefined) {
          const motor = motorBehind(parts, st, other.pivot, axis, span, (x) => !bodies.includes(x) && !used.has(x) && !mine.has(x) && !mayTake.has(x));
          if (motor.length) ride.set(carrier, [...(ride.get(carrier) ?? []), ...motor]);
          for (const x of motor) used.add(x);
        }
        out.push({ role: 'spin', bodies: bodies.sort((x, y) => x - y), axis: 'part', axisBody: other.b, follows: { group: gi, ratio: Math.round(ratio * 100) / 100 }, found: true });
      }
    }
  });
  return out;
}

/**
 * A WHEEL'S RADIUS from the geometry at its floor contact `w`: the axle height (box centre) of the
 * round bodies standing on the floor there (a tyre, an omni's plate, a mecanum's side plate). The
 * drivetrain's wheel is what the player picked for the sim, often the default, and a 104 mm cylinder
 * on a 72 mm wheel takes in its frame (AndyMark's bot). `fallback` when nothing round stands there.
 * Heights are read from `ground`, the level the wheel stands at (`wheelGround`), not the model's floor.
 */
function wheelRadiusAt(st: BodyStats, w: Vec2, axis: V3, fallback: number, ground = 0): { R: number; measured: boolean } {
  let best = 0;
  const tx = Math.abs(axis[1]);
  const ty = Math.abs(axis[0]);
  for (const b of st.ids) {
    const z0 = st.min[3 * b + 2] - ground;
    const z1 = st.max[3 * b + 2] - ground;
    if (z0 > 0.35 || z1 - z0 < 1 || z1 - z0 > 8) continue;
    // centred over the contact (a sheet that runs down to the floor there is not: AndyMark's hood)
    if (Math.hypot((st.min[3 * b] + st.max[3 * b]) / 2 - w.x, (st.min[3 * b + 1] + st.max[3 * b + 1]) / 2 - w.y) > 0.6) continue;
    const roll = tx * (st.max[3 * b] - st.min[3 * b]) + ty * (st.max[3 * b + 1] - st.min[3 * b + 1]);
    const wide = ty * (st.max[3 * b] - st.min[3 * b]) + tx * (st.max[3 * b + 1] - st.min[3 * b + 1]);
    if (roll < 0.8 * (z1 - z0) || roll > 1.8 * (z1 - z0) || wide > 2 * WHEEL_HALF_WIDTH_IN + 0.4) continue;
    best = Math.max(best, (z0 + z1) / 2);
  }
  return best >= 0.4 * fallback && best <= 2 * fallback ? { R: best, measured: true } : { R: fallback, measured: false };
}

/**
 * A WHEEL'S AXLE: level, along the model's y (square to its front), else along x when only that way
 * is something round standing at the contact (`wheelRadiusAt`). A model whose CAD front is not the
 * robot's has its axles along x until the player turns it: Offset Robotics' concept robot drives
 * along the CAD's left, its front is assumed, and read along y its wheels took in the motors' gearboxes
 * beside them. Along x its mecanum's side plates stand there (2.83 in tall, 0.30 thick).
 */
/** how many wheel contacts have something round standing there about x only, and about y only */
export function wheelAxleVotes(parts: readonly MeshPart[], wheels: readonly Vec2[]): { x: number; y: number } {
  const st = bodyStats(parts);
  let x = 0;
  let y = 0;
  for (const w of wheels) {
    const ay = wheelRadiusAt(st, w, [0, 1, 0], 2).measured;
    const ax = wheelRadiusAt(st, w, [1, 0, 0], 2).measured;
    if (ax && !ay) x++;
    else if (ay && !ax) y++;
  }
  return { x, y };
}

function wheelAxleAt(st: BodyStats, w: Vec2, fallback: number, ground = 0): V3 {
  if (wheelRadiusAt(st, w, [0, 1, 0], fallback, ground).measured) return [0, 1, 0];
  return wheelRadiusAt(st, w, [1, 0, 0], fallback, ground).measured ? [1, 0, 0] : [0, 1, 0];
}

/** the deepest a floor contact can sit above the model's floor, inches (the measurement's widest slab,
 *  `WHEEL_SLABS_IN` in `geometry.ts`: no wheel is found standing higher) */
const WHEEL_CONTACT_MAX_IN = 0.5;

/**
 * THE LEVEL A WHEEL STANDS AT (2026-11-27): the lowest point of what stands at its contact `w` (a
 * body whose box comes within 0.6 in of it, the reach `wheelRadiusAt` reads in), when that is no more
 * than `WHEEL_CONTACT_MAX_IN` above the model's floor; else 0, the floor. Even a little above it counts
 * (2026-12-19): a mecanum's rollers a little up put its side plates past the 0.35 in a wheel's round
 * bodies must stand within, and two of an imported robot's four wheels got no row. The model's floor is its LOWEST point, and that need not be a drive wheel: an odometry
 * pod drawn sprung down can sit below the drive wheels. The measurement still finds them (its 0.5-in
 * slab), but every wheel rule here read heights from the floor (stands within 0.35 in of it; its axle
 * at its radius), so all four were left out and none turned in the match (measured on a real team
 * assembly, 2026-11-27).
 */
function wheelGround(st: BodyStats, w: Vec2): number {
  let g = Infinity;
  for (const b of st.ids) {
    const z0 = st.min[3 * b + 2];
    if (z0 > WHEEL_CONTACT_MAX_IN || z0 >= g) continue;
    if (st.min[3 * b] > w.x + 0.6 || st.max[3 * b] < w.x - 0.6 || st.min[3 * b + 1] > w.y + 0.6 || st.max[3 * b + 1] < w.y - 0.6) continue;
    g = z0;
  }
  return g <= WHEEL_CONTACT_MAX_IN ? g : 0;
}

/** what the wheel search reads at a wheel spot (MODEL frame): the level it stands at, its axle, its
 *  radius and whether that was read off the geometry. For checks and probes. */
export function wheelSpot(parts: readonly MeshPart[], w: Vec2, wheelDiaIn: number): { ground: number; axis: V3; R: number; measured: boolean } {
  const st = bodyStats(parts);
  const R0 = Number.isFinite(wheelDiaIn) && wheelDiaIn > 0.5 ? wheelDiaIn / 2 : 2;
  const ground = wheelGround(st, w);
  const axis = wheelAxleAt(st, w, R0, ground);
  return { ground, axis, ...wheelRadiusAt(st, w, axis, R0, ground) };
}

/** how far past its radius a wheel's parts may reach, inches: its own axle height measured, a tyre's
 *  bulge and the mesh's chords; or the drivetrain's catalogue wheel, which may be the wrong one */
const WHEEL_SLACK_IN = { measured: 0.2, catalogue: 0.35 } as const;
/** a wheel stands on the floor: one of its bodies comes down to within this of it, inches */
const WHEEL_FLOOR_IN = 0.35;

/**
 * THE DRIVE WHEELS: for each wheel contact (MODEL frame, FL FR BL BR), the bodies of the wheel there
 * (`wheelBodies`; its axle square to the robot, radial for an X-drive, at its own radius above the
 * floor, `wheelRadiusAt`). A corner with nothing there is left out, and so is one where nothing found
 * comes down to the floor: at a contact the editor guessed (a model with no wheels shown, its spots at
 * the footprint's corners) the catalogue wheel's outline took a roller's ends standing off the floor. Then any MORE wheels on a side
 * (a 6WD's middle pair, goBILDA's BIOBUZZ bot): a round wheel-sized body standing on the floor on the
 * side's line between its front and back wheels, found the same way, with no corner (it turns at its
 * own place's speed), unless a corner of that side found no wheel (below). Every row is bounded by its
 * wheel (`wheelBodies`, `bounded`), and its heights are read from the level it stands at (`wheelGround`).
 */
export function findWheelGroups(parts: readonly MeshPart[], wheels: readonly Vec2[], drivetrain: DrivetrainType, wheelDiaIn: number): MotionGroup[] {
  const st = bodyStats(parts);
  const R0 = Number.isFinite(wheelDiaIn) && wheelDiaIn > 0.5 ? wheelDiaIn / 2 : 2;
  const cx = wheels.reduce((s, w) => s + w.x, 0) / Math.max(1, wheels.length);
  const cy = wheels.reduce((s, w) => s + w.y, 0) / Math.max(1, wheels.length);
  const taken = new Set<number>();
  const out: MotionGroup[] = [];
  const radii: number[] = [];
  const grounds: number[] = [];
  let square = true;
  wheels.forEach((w, corner) => {
    // heights from the level this wheel stands at (`wheelGround`: 0, the floor, unless something
    // under the floor contact's slab set the floor below it)
    const g = wheelGround(st, w);
    grounds[corner] = g;
    const axis: V3 = drivetrain === 'xdrive' ? norm([w.x - cx, w.y - cy, 0]) : wheelAxleAt(st, w, R0, g);
    if (axis[1] !== 1) square = false;
    const { R, measured } = wheelRadiusAt(st, w, axis, R0, g);
    radii[corner] = R;
    const bodies = wheelBodies(parts, st, [w.x, w.y, g + R], axis, R, taken, measured ? WHEEL_SLACK_IN.measured : WHEEL_SLACK_IN.catalogue, true);
    if (!bodies.some((b) => st.min[3 * b + 2] <= g + WHEEL_FLOOR_IN)) return;
    for (const b of bodies) taken.add(b);
    out.push({ role: 'wheel', bodies, corner, found: true });
  });
  if (wheels.length !== 4 || drivetrain === 'xdrive' || drivetrain === 'swerve' || !square) return out;
  for (const [f, k] of [
    [0, 2],
    [1, 3],
  ]) {
    const side = (wheels[f].y + wheels[k].y) / 2;
    const R = (radii[f] + radii[k]) / 2;
    const gs = (grounds[f] + grounds[k]) / 2;
    const xLo = Math.min(wheels[f].x, wheels[k].x) + R;
    const xHi = Math.max(wheels[f].x, wheels[k].x) - R;
    const cands = st.ids
      .filter((b) => {
        if (taken.has(b)) return false;
        const z0 = st.min[3 * b + 2];
        const zx = st.max[3 * b + 2] - z0;
        const xx = st.max[3 * b] - st.min[3 * b];
        const yc = (st.min[3 * b + 1] + st.max[3 * b + 1]) / 2;
        const xc = (st.min[3 * b] + st.max[3 * b]) / 2;
        return z0 <= gs + 0.35 && zx >= 1.2 * R && zx <= 2.6 * R && xx >= 0.8 * zx && xx <= 1.25 * zx && Math.abs(yc - side) <= 1 && st.max[3 * b + 1] - st.min[3 * b + 1] <= 2 * WHEEL_HALF_WIDTH_IN && xc >= xLo && xc <= xHi;
      })
      .sort((a, b) => st.max[3 * b + 2] - st.min[3 * b + 2] - (st.max[3 * a + 2] - st.min[3 * a + 2]) || a - b);
    const middle: { row: MotionGroup; x: number }[] = [];
    for (const b of cands) {
      if (taken.has(b)) continue;
      const r = (st.min[3 * b + 2] + st.max[3 * b + 2]) / 2;
      const c: V3 = [(st.min[3 * b] + st.max[3 * b]) / 2, (st.min[3 * b + 1] + st.max[3 * b + 1]) / 2, r];
      const bodies = wheelBodies(parts, st, c, [0, 1, 0], r - gs, taken, WHEEL_SLACK_IN.measured, true);
      if (!bodies.includes(b)) continue;
      for (const x of bodies) taken.add(x);
      const row: MotionGroup = { role: 'wheel', bodies, found: true };
      out.push(row);
      middle.push({ row, x: c[0] });
    }
    // A CORNER WHOSE SPOT HELD NO WHEEL takes the wheel on its side nearest it (2026-11-27). The spots are
    // the measurement's outermost floor contacts, and with a ramp the file shows down they can be the
    // ramp's own small wheels (measured on a real team assembly, 2026-11-27). Those hold no ring a drive
    // wheel's size, so no row, and the drive wheel between the spots is that corner's: it turns as the
    // corner it is, not at a middle wheel's speed, which is wrong for a mecanum strafing.
    for (const corner of [f, k]) {
      if (out.some((g) => g.corner === corner)) continue;
      let best: { row: MotionGroup; x: number } | null = null;
      for (const m of middle) if (m.row.corner === undefined && (!best || Math.abs(m.x - wheels[corner].x) < Math.abs(best.x - wheels[corner].x))) best = m;
      if (best) best.row.corner = corner;
    }
  }
  return out;
}

// ---- the intake rollers, from the intake spans ----------------------------------------------------

/** how far in from the robot's edge an intake roller's axle may sit, inches */
const ROLLER_DEPTH_IN = 4;
/** an intake roller's axle is no higher than this, inches (a folded ramp's far roller is up near it) */
const ROLLER_TOP_IN = 10;
/** an UPRIGHT roller's lowest point stands no higher than this over the robot's, inches: a side roller
 *  grips an element lying on the floor, and the largest element is 5 in across */
const ROLLER_UPRIGHT_LOW_IN = 5;
/** a roller group's radius, inches: under it is a bare shaft, over it is not a roller */
const ROLLER_R_MIN_IN = 0.35;
const ROLLER_R_MAX_IN = 2.5;
/** a body that seeds a roller is at least this far across its axle from it, inches (a 3/4-in roller;
 *  under it the nuts, washers and screw heads at a mouth, measured on goBILDA's kits) */
const ROLLER_SEED_R_IN = 0.375;
/** seeds are ranked by size to this, inches: the full mesh and the 250k one differ by a thou, and
 *  another seed on the same axle can see a hub piece just inside or just outside the axle's tolerance */
const SEED_STEP_IN = 0.05;
export const seedSize = (r: number): number => Math.round(r / SEED_STEP_IN);
/** a roller bar this long along its axle needs no shaft of its own, inches */
const ROLLER_BAR_IN = 2;
/** a seed's outline is read in this many bins round its axle (`roundSeeds`) */
const OUTLINE_BINS = 72;
/** ...along every triangle edge, a point at least this often, inches (a coarse cylinder has no vertex
 *  between its corners, and a finned one none at its rim in most bins) */
const OUTLINE_STEP_IN = 0.02;
/** ...and none of its 2nd to 4th harmonics (an oval, three lobes, a square) is over this share of its
 *  mean radius */
const OUTLINE_HARMONIC_MAX = 0.3;

/**
 * ⚠️ **A ROLLER'S SEED IS NO MORE OUT OF ROUND THAN A HUB** (`roundSeeds`, 2026-11-29). The box tests (as
 * wide one way across the axle as the other, no vertex past 1.12 of that) pass a servo case: its outline
 * with its flange is about as wide as it is tall and its corners are cut, so a servo at an
 * intake's mouth seeded a "roller" and tumbled while the intake ran. Now the outline across the axle (the
 * farthest point in each of `OUTLINE_BINS` bins round the box centre, every triangle edge sampled
 * `OUTLINE_STEP_IN` apart) has no 2nd, 3rd or 4th harmonic over `OUTLINE_HARMONIC_MAX` of its mean radius.
 * Measured: wheels, pulleys, gears, sprockets and tubes are 0.01 and under (teeth are harmonics of 10 and
 * up); square and two-lobed hubs about 0.2 and three-lobed spacers about 0.4 (a hub-only drive shaft on
 * goBILDA's BIOBUZZ mecanum bot is seeded by one, so a hub must pass); a servo case over 0.5. Returns the
 * bodies of `cand` that pass, about `axis` (one pass over the triangles for all of them).
 */
function roundSeeds(parts: readonly MeshPart[], st: BodyStats, cand: Iterable<number>, axis: V3): Set<number> {
  const e1 = norm(Math.abs(axis[2]) < 0.9 ? cross(axis, [0, 0, 1]) : cross(axis, [1, 0, 0]));
  const e2 = cross(axis, e1);
  const rim = new Map<number, { c1: number; c2: number; r: Float64Array }>();
  for (const b of cand) {
    const c: V3 = [(st.min[3 * b] + st.max[3 * b]) / 2, (st.min[3 * b + 1] + st.max[3 * b + 1]) / 2, (st.min[3 * b + 2] + st.max[3 * b + 2]) / 2];
    rim.set(b, { c1: dot(c, e1), c2: dot(c, e2), r: new Float64Array(OUTLINE_BINS) });
  }
  const out = new Set<number>();
  if (!rim.size) return out;
  const put = (k: { c1: number; c2: number; r: Float64Array }, u: number, w: number): void => {
    const du = u - k.c1;
    const dw = w - k.c2;
    const bin = Math.min(OUTLINE_BINS - 1, Math.floor(((Math.atan2(dw, du) + Math.PI) / (2 * Math.PI)) * OUTLINE_BINS));
    const d = Math.hypot(du, dw);
    if (d > k.r[bin]) k.r[bin] = d;
  };
  for (const p of parts) {
    const body = p.body;
    if (!body) continue;
    const a = p.positions;
    const ix = p.indices;
    const n = ix ? ix.length : a.length / 3;
    for (let t = 0; t + 2 < n; t += 3) {
      const i0 = ix ? ix[t] : t;
      const k = rim.get(body[i0]);
      if (!k) continue;
      for (let e = 0; e < 3; e++) {
        const i = ix ? ix[t + e] : t + e;
        const j = ix ? ix[t + ((e + 1) % 3)] : t + ((e + 1) % 3);
        const u0 = a[3 * i] * e1[0] + a[3 * i + 1] * e1[1] + a[3 * i + 2] * e1[2];
        const w0 = a[3 * i] * e2[0] + a[3 * i + 1] * e2[1] + a[3 * i + 2] * e2[2];
        const u1 = a[3 * j] * e1[0] + a[3 * j + 1] * e1[1] + a[3 * j + 2] * e1[2];
        const w1 = a[3 * j] * e2[0] + a[3 * j + 1] * e2[1] + a[3 * j + 2] * e2[2];
        const m = Math.max(1, Math.ceil(Math.hypot(u1 - u0, w1 - w0) / OUTLINE_STEP_IN));
        for (let s = 0; s < m; s++) put(k, u0 + ((u1 - u0) * s) / m, w0 + ((w1 - w0) * s) / m);
      }
    }
  }
  for (const [b, k] of rim) {
    let mean = 0;
    for (const x of k.r) mean += x;
    mean /= OUTLINE_BINS;
    if (!(mean > 0)) continue;
    let ok = true;
    for (let q = 2; q <= 4 && ok; q++) {
      let cs = 0;
      let sn = 0;
      for (let i = 0; i < OUTLINE_BINS; i++) {
        const th = ((i + 0.5) / OUTLINE_BINS) * 2 * Math.PI;
        cs += k.r[i] * Math.cos(q * th);
        sn += k.r[i] * Math.sin(q * th);
      }
      if ((2 * Math.hypot(cs, sn)) / OUTLINE_BINS / mean > OUTLINE_HARMONIC_MAX) ok = false;
    }
    if (ok) out.add(b);
  }
  return out;
}
/** two axles within 10° are one direction */
const AXLE_PARALLEL = Math.cos((10 * Math.PI) / 180);

/** `bodies` turn on a shaft (a thin body on the axle through `pivot`) or are a bar `ROLLER_BAR_IN` long */
function onShaft(parts: readonly MeshPart[], bodies: readonly number[], axis: V3, pivot: V3): boolean {
  const fits = axleFits(parts, bodyStats(parts), new Set(bodies), pivot, axis);
  let lo = Infinity;
  let hi = -Infinity;
  for (const f of fits.values()) {
    // a shaft, or the screw a servo-driven wheel is held on by (goBILDA's side rollers)
    if (f.off <= ON_AXLE_IN && f.rMax <= SHAFT_R_IN && f.hi - f.lo >= 0.3) return true;
    if (f.rMax > SHAFT_R_IN) {
      lo = Math.min(lo, f.lo);
      hi = Math.max(hi, f.hi);
    }
  }
  return hi - lo >= ROLLER_BAR_IN;
}

/**
 * THE INTAKE ROLLERS: on each intake span (`ImportedMech.intakes`, MODEL frame), every axle that runs
 * along the edge within `ROLLER_DEPTH_IN` of it, under `ROLLER_TOP_IN`, inside the span. An axle is
 * seeded by a ROUND body along the edge (its cross-section as wide one way as the other, and no
 * corner past the circle: a square tube fails, a hex shaft passes), then grown to everything on it
 * (`coaxialBodies`). Bodies in `taken` (the wheels) are never used. A suggestion: the player removes
 * what is not a roller.
 */
/** a roller at an edge the intake is not placed at spans at least this share of the robot along it */
const EDGE_ROLLER_SPAN = 0.5;

/**
 * ROLLERS AT THE OTHER EDGES (2026-11-06): the edges `intakes` does not name, searched as
 * `findRollerGroups` does, keeping only a group as long along its edge as an intake's roller is (at
 * least `EDGE_ROLLER_SPAN` of the robot): a robot that takes in at both ends turns both, whichever end
 * the build places its intake at, and a slide's belt spools near an edge (Offset Robotics' concept
 * robot) are not offered as intake rollers.
 */
export function findEdgeRollers(
  parts: readonly MeshPart[],
  intakes: readonly { edge: Edge }[],
  taken: ReadonlySet<number>,
  outside: ReadonlySet<number> = new Set(),
): MotionGroup[] {
  const st = bodyStats(parts);
  if (!st.ids.length) return [];
  const lo = [Infinity, Infinity];
  const hi = [-Infinity, -Infinity];
  for (const b of st.ids) {
    if (outside.has(b)) continue;
    for (let k = 0; k < 2; k++) {
      lo[k] = Math.min(lo[k], st.min[3 * b + k]);
      hi[k] = Math.max(hi[k], st.max[3 * b + k]);
    }
  }
  const out: MotionGroup[] = [];
  const used = new Set(taken);
  for (const edge of ['front', 'back', 'left', 'right'] as const) {
    if (intakes.some((i) => i.edge === edge)) continue;
    const along = edge === 'front' || edge === 'back' ? 1 : 0;
    for (const g of findRollerGroups(parts, [{ edge, from: -1e3, to: 1e3 }], used, outside)) {
      const mo = setMoments(st, g.bodies);
      if (mo.max[along] - mo.min[along] < EDGE_ROLLER_SPAN * (hi[along] - lo[along])) continue;
      out.push(g);
      for (const b of g.bodies) used.add(b);
    }
  }
  return out;
}

export function findRollerGroups(
  parts: readonly MeshPart[],
  intakes: readonly { edge: 'front' | 'back' | 'left' | 'right'; from: number; to: number }[],
  taken: ReadonlySet<number>,
  outside: ReadonlySet<number> = new Set(),
): MotionGroup[] {
  const st = bodyStats(parts);
  if (!st.ids.length) return [];
  // the edges are the robot's own: a part the file shows deployed (`outside`, `findOverhang`) moves
  // its edge out past the roller behind it
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (const b of st.ids) {
    if (outside.has(b)) continue;
    for (let k = 0; k < 3; k++) {
      lo[k] = Math.min(lo[k], st.min[3 * b + k]);
      hi[k] = Math.max(hi[k], st.max[3 * b + k]);
    }
  }
  const used = new Set(taken);
  const out: MotionGroup[] = [];
  for (const span of intakes) {
    const along: 0 | 1 = span.edge === 'front' || span.edge === 'back' ? 1 : 0;
    const across = along === 1 ? 0 : 1;
    const outward = span.edge === 'front' || span.edge === 'left' ? 1 : -1;
    const edgeAt = outward > 0 ? hi[across] : lo[across];
    // two ways a roller stands at a mouth: its axle ALONG the edge (a sweeper, a roller bar), or
    // UPRIGHT (side rollers, which pull an element in from beside it). Each is judged round in the
    // plane square to its axle.
    const orients: { axis: V3; d1: number; d2: number }[] = [
      { axis: along === 1 ? [0, 1, 0] : [1, 0, 0], d1: across, d2: 2 },
      { axis: [0, 0, 1], d1: 0, d2: 1 },
    ];
    for (const o of orients) {
      // the axles found on this edge this way (a point on each), for the next stage in
      const lines: V3[] = [];
      // ⚠️ AN UPRIGHT ROLLER REACHES DOWN TO THE ELEMENT (2026-12-16). A turret's drive gears stand upright
      // near the back edge, high up, round and on shafts, and together they outvoted the real intake
      // roller at the front: the build read side rollers at the back. A side roller grips an element
      // lying on the floor, so its lowest point is within `ROLLER_UPRIGHT_LOW_IN` of the robot's
      const reachesDown = (bodies: readonly number[]): boolean => o.axis[2] !== 1 || setMoments(st, bodies).min[2] - lo[2] <= ROLLER_UPRIGHT_LOW_IN;
      // the candidates by their boxes: near the edge, low, within the span, round about the axle's
      // direction (equal spread across it)
      const cand = new Map<number, { c: number[]; h1: number; h2: number; r: number }>();
      for (const b of st.ids) {
        if (used.has(b)) continue;
        const c = [0, 1, 2].map((k) => (st.min[3 * b + k] + st.max[3 * b + k]) / 2);
        if ((edgeAt - c[across]) * outward > ROLLER_DEPTH_IN || c[2] > ROLLER_TOP_IN) continue;
        if (c[along] < Math.min(span.from, span.to) - 1 || c[along] > Math.max(span.from, span.to) + 1) continue;
        const h1 = (st.max[3 * b + o.d1] - st.min[3 * b + o.d1]) / 2;
        const h2 = (st.max[3 * b + o.d2] - st.min[3 * b + o.d2]) / 2;
        if (h1 < 0.05 || h2 < 0.05 || h1 / h2 < 0.85 || h1 / h2 > 1.18) continue;
        // a roller is something to grip with: a nut, a washer or a screw head is round too
        if (Math.max(h1, h2) < ROLLER_SEED_R_IN) continue;
        cand.set(b, { c, h1, h2, r: 0 });
      }
      // and no corner past the circle: ONE pass over the candidates' vertices
      eachVertex(parts, new Set(cand.keys()), (x, y, z, b) => {
        const k = cand.get(b)!;
        const p = [x, y, z];
        const d = Math.hypot(p[o.d1] - k.c[o.d1], p[o.d2] - k.c[o.d2]);
        if (d > k.r) k.r = d;
      });
      // and no more out of round than a hub (`roundSeeds`: a servo case passes the box tests)
      const round = roundSeeds(parts, st, [...cand].filter(([, k]) => k.r <= 1.12 * Math.max(k.h1, k.h2)).map(([b]) => b), o.axis);
      // the biggest first: a roller wheel seeds its axle before the hub on it does
      // (sizes to the nearest SEED_STEP_IN, so the same seed leads on any triangle count)
      const order = [...cand].sort((a, b) => seedSize(Math.max(b[1].h1, b[1].h2)) - seedSize(Math.max(a[1].h1, a[1].h2)) || a[0] - b[0]);
      for (const [b, k] of order) {
        if (used.has(b)) continue;
        if (k.r > 1.12 * Math.max(k.h1, k.h2) || !round.has(b)) continue;
        // its own axle is the orientation's (a square hub's box is round, its axle is anywhere), and it
        // has a thickness along it (a flat face drawn as a surface does not)
        const own = fitRound(parts, [b]);
        if (!own || Math.abs(dot(own.axis, o.axis)) < AXLE_PARALLEL) continue;
        if (Math.abs(o.axis[0]) * (st.max[3 * b] - st.min[3 * b]) + Math.abs(o.axis[1]) * (st.max[3 * b + 1] - st.min[3 * b + 1]) + Math.abs(o.axis[2]) * (st.max[3 * b + 2] - st.min[3 * b + 2]) < 0.1) continue;
        const g = rollerOn(parts, b, o.axis, taken, used);
        if (!g || !reachesDown(g.bodies)) continue;
        for (const x of g.bodies) used.add(x);
        lines.push(g.pivot);
        out.push({ role: 'roller', bodies: g.bodies, found: true });
      }
      // SPOKED AXLES (surgical tubing on hubs, Offset Robotics' concept robot): a star of spokes is a
      // roller however small its hub. Within `ROLLER_DEPTH_IN` of the edge it seeds one; deeper, it is
      // the intake's NEXT STAGE when its axle is within `ROLLER_STAGE_IN` of a roller found on this edge
      // (Offset's three run 1.9, 5.1 and 7.1 in in from its edge, 3.2 and 2.0 in apart; the six of its
      // transfer stand 8.5 in on, square to the edge, `findSpokedRollers`)
      const stars = spokeStars(parts, o.axis, used, (c) => c[2] <= ROLLER_TOP_IN && c[along] >= Math.min(span.from, span.to) - 1 && c[along] <= Math.max(span.from, span.to) + 1);
      const across2 = (p: V3, q: V3): number => {
        const d = sub(p, q);
        const al = dot(d, o.axis);
        return Math.hypot(d[0] - o.axis[0] * al, d[1] - o.axis[1] * al, d[2] - o.axis[2] * al);
      };
      for (let grew = true; grew; ) {
        grew = false;
        for (const star of stars) {
          if (star.spokes.some((x) => used.has(x))) continue;
          const depth = (edgeAt - star.pivot[across]) * outward;
          if (depth > ROLLER_DEPTH_IN && !lines.some((p) => across2(p, star.pivot) <= ROLLER_STAGE_IN)) continue;
          const hub = bodyOnLine(st, star.pivot, o.axis, used);
          if (hub < 0) continue;
          const g = rollerOn(parts, hub, o.axis, taken, used, { axis: o.axis, pivot: star.pivot });
          if (!g || !star.spokes.every((x) => g.bodies.includes(x)) || !reachesDown(g.bodies)) continue;
          for (const x of g.bodies) used.add(x);
          lines.push(g.pivot);
          out.push({ role: 'roller', bodies: g.bodies, found: true });
          grew = true;
        }
      }
    }
  }
  return out;
}

/** a roller's next stage is within this of it, axle to axle, inches (an element handed on: BIOBUZZ's
 *  POLLEN is 2.8 in across) */
const ROLLER_STAGE_IN = 4;

/**
 * The roller on `seed`'s axle (`spinAxle`, or along `line`), its axle along `axis`: none when the seed
 * is a motor's part (its can, face and end cap are round and can sit at a mouth: goBILDA's BIOBUZZ
 * bots), when the axle carries a drive wheel (`taken`: goBILDA's DECODE bot's front axle), when it is
 * no roller's size (`ROLLER_R_MIN_IN`, `ROLLER_R_MAX_IN`) or turns on no shaft and is not a bar
 * (`onShaft`: goBILDA's round pattern mounts). Its bodies `used` does not hold, and its axle's point.
 */
function rollerOn(parts: readonly MeshPart[], seed: number, axis: V3, taken: ReadonlySet<number>, used: ReadonlySet<number>, line?: { axis: V3; pivot: V3 }): { bodies: number[]; pivot: V3 } | null {
  const g = spinAxle(parts, seed, line);
  if (g.motor) return null;
  let grown = g.bodies;
  const held = grown.filter((x) => taken.has(x));
  if (held.length) {
    // THE AXLE CARRIES A DRIVE WHEEL only when a body of one is centred on it and round about it (its
    // hub, tyre or side plate: goBILDA's DECODE bot's front axle). Pieces of a wheel beside the axle are
    // not (2026-11-27): an intake shaft passing near a mecanum wheel's rim takes the wheel's roller
    // bodies whose box centres sit within `ON_AXLE_IN` of it, and with the wheel's row found first the
    // whole intake roller was dropped (measured on a real team assembly).
    const own = grown.filter((x) => !taken.has(x));
    const fit = own.length ? fitRound(parts, own, axis) : null;
    if (!fit) return null;
    const onIt = axleFits(parts, bodyStats(parts), new Set(held), fit.pivot, fit.axis);
    if ([...onIt.values()].some((f) => f.off <= ON_AXLE_IN && roundAboutAxle(f))) return null;
    grown = own;
  }
  const bodies = grown.filter((x) => !used.has(x));
  const whole = fitRound(parts, bodies, axis);
  if (!whole || whole.radius < ROLLER_R_MIN_IN || whole.radius > ROLLER_R_MAX_IN) return null;
  if (!onShaft(parts, bodies, whole.axis, whole.pivot)) return null;
  return { bodies, pivot: whole.pivot };
}

/**
 * EVERY OTHER SPOKED AXLE (`spokeStars` about the three model axes), among bodies `taken` does not
 * hold: rollers that are not at an intake edge, such as Offset Robotics' six-roller transfer column.
 * Surgical tubing in a star is a roller wherever it is; the intake's own are found first, on their
 * edge (`findRollerGroups`). Role `roller`: it turns while the intake runs.
 */
export function findSpokedRollers(parts: readonly MeshPart[], taken: ReadonlySet<number>): MotionGroup[] {
  const st = bodyStats(parts);
  const used = new Set(taken);
  const out: MotionGroup[] = [];
  for (const axis of [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ] as V3[]) {
    for (const star of spokeStars(parts, axis, used)) {
      if (star.spokes.some((x) => used.has(x))) continue;
      const hub = bodyOnLine(st, star.pivot, axis, used);
      if (hub < 0) continue;
      const g = rollerOn(parts, hub, axis, taken, used, { axis, pivot: star.pivot });
      if (!g || !star.spokes.every((x) => g.bodies.includes(x))) continue;
      for (const x of g.bodies) used.add(x);
      out.push({ role: 'roller', bodies: g.bodies, found: true });
    }
  }
  return out;
}

/** an axle as a segment: through `p`, along a model axis `k`, from `lo` to `hi` along it */
interface AxleSeg {
  k: 0 | 1;
  p: V3;
  lo: number;
  hi: number;
}

/** the closest two points of segments [p1, q1] and [p2, q2], apart (Ericson, Real-Time Collision Detection 5.1.9) */
function segDist(p1: V3, q1: V3, p2: V3, q2: V3): number {
  const d1 = sub(q1, p1);
  const d2 = sub(q2, p2);
  const r = sub(p1, p2);
  const a = dot(d1, d1);
  const e = dot(d2, d2);
  const f = dot(d2, r);
  const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
  let s: number;
  let t: number;
  if (a <= 1e-12 && e <= 1e-12) return Math.hypot(...r);
  if (a <= 1e-12) {
    s = 0;
    t = clamp01(f / e);
  } else {
    const c = dot(d1, r);
    if (e <= 1e-12) {
      t = 0;
      s = clamp01(-c / a);
    } else {
      const b = dot(d1, d2);
      const den = a * e - b * b;
      s = den > 1e-12 ? clamp01((b * f - c * e) / den) : 0;
      t = (b * s + f) / e;
      if (t < 0) {
        t = 0;
        s = clamp01(-c / a);
      } else if (t > 1) {
        t = 1;
        s = clamp01((b - c) / a);
      }
    }
  }
  return Math.hypot(...sub(add(p1, scale(d1, s)), add(p2, scale(d2, t))));
}

const segEnds = (g: AxleSeg): [V3, V3] => {
  const a: V3 = [...g.p];
  const b: V3 = [...g.p];
  a[g.k] = g.lo;
  b[g.k] = g.hi;
  return [a, b];
};

/** a stage's own shaft is at least this long, inches: it spans the bearings either side of what it
 *  carries (a servo-driven spool turns on the servo's screw, 0.66 in; an odometry pod on a pin, 0.61) */
const STAGE_SHAFT_MIN_IN = 1.5;
/** a stage's rim is at least this far from its axle, inches: something to grip an element with (a
 *  slide's belt spool is 0.55 in, a pulley 0.41; Offset's transfer rollers 0.94) */
const STAGE_R_MIN_IN = 0.6;
/** how far off the path from an intake roller to the launcher a stage may stand, in element diameters */
const STAGE_PATH_SHARE = 1.25;

/** the longest SHAFT among `bodies`: a thin body on the axle through `pivot`, as `onShaft` reads one */
function shaftLength(parts: readonly MeshPart[], st: BodyStats, bodies: readonly number[], axis: V3, pivot: V3): number {
  let best = 0;
  for (const f of axleFits(parts, st, new Set(bodies), pivot, axis).values()) {
    if (f.off <= ON_AXLE_IN && f.rMax <= SHAFT_R_IN) best = Math.max(best, f.hi - f.lo);
  }
  return best;
}

/** a roller group's axle as a segment, when it runs level along x or y (else null) */
function axleSegOf(parts: readonly MeshPart[], st: BodyStats, bodies: readonly number[]): AxleSeg | null {
  const fit = fitRound(parts, bodies);
  if (!fit) return null;
  const k: 0 | 1 | null = Math.abs(fit.axis[0]) >= AXLE_PARALLEL ? 0 : Math.abs(fit.axis[1]) >= AXLE_PARALLEL ? 1 : null;
  if (k === null) return null;
  const mo = setMoments(st, bodies);
  return { k, p: fit.pivot, lo: mo.min[k], hi: mo.max[k] };
}

/**
 * THE INTAKE'S LATER STAGES (owner, 2026-11-06: "You still missed part of the intake/transfer rollers
 * further inside the robot"). A roller deeper than `ROLLER_DEPTH_IN` from its edge was found only as a
 * spoked axle chained to one on that edge, so a transfer of compliant wheels on plain shafts, inside
 * the frame, was found nowhere. Here a LEVEL axle (along x or y) is seeded by a round body exactly as
 * `findRollerGroups` seeds one, under `ROLLER_TOP_IN`, and is a roller when it comes within
 * `ROLLER_STAGE_IN` of a roller already found: axle to axle, each a segment over its bodies' length,
 * so a stage square to the one before it (an element turned to run across the robot) counts as well
 * as one beside it. Each stage taken can hand on to the next, so a transfer is followed from the mouth
 * inward however it turns. `rollers`: the rollers found so far (the intake's). Bodies in `taken` (every
 * part already moving: wheels, a turret, a slide) are never used, and an axle that reaches one is not
 * a stage.
 *
 * ⚠️ **NEAR A ROLLER IS NOT ENOUGH.** Near-and-round alone, on a dense robot (Offset Robotics' concept
 * robot), took its two transfer rollers and twelve things that are not stages: odometry pods, servo-
 * driven spools, a slide's belt spools, a pulley, a gear blank. A stage is also:
 *  · ON THE ELEMENT'S PATH: within `STAGE_PATH_SHARE` element diameters (`elementD`) of the line from
 *    an intake roller's middle to the `launcher` (no launcher, no stages). A transfer carries an
 *    element from the mouth to the launcher; a spool on the side plate or a pod under the frame stands
 *    off that path (on Offset: pods and side spools 4.1–5.3 in, its transfer rollers 0.1–0.5);
 *  · ON A SHAFT of its own at least `STAGE_SHAFT_MIN_IN` long (`shaftLength`): it spans bearings either
 *    side. A servo-driven spool turns on the servo's screw and a pod on a pin, both under 0.7 in;
 *  · something to grip with: its rim at least `STAGE_R_MIN_IN` from its axle (a belt spool, a pulley).
 * Tried and dropped: an element-sized ball clear of structure beside each stage (a real transfer's
 * timing belts and guide plates stand within half an inch of its wheels), and a drive link to the
 * intake (a transfer is often driven apart from it, and contact over a few thousand bodies takes
 * minutes).
 */
export function findStageRollers(parts: readonly MeshPart[], rollers: readonly MotionGroup[], taken: ReadonlySet<number>, elementD: number, launcher: V3 | null): MotionGroup[] {
  if (!launcher) return [];
  const st = bodyStats(parts);
  const lines: AxleSeg[] = [];
  for (const g of rollers) {
    const s = g.bodies.length ? axleSegOf(parts, st, g.bodies) : null;
    if (s) lines.push(s);
  }
  if (!lines.length) return [];
  // the paths an element takes: from each intake roller's middle to the launcher
  const paths = lines.map((l): [V3, V3] => {
    const [a, b] = segEnds(l);
    return [scale(add(a, b), 0.5), launcher];
  });
  const onPath = (seg: AxleSeg): boolean => {
    const [a, b] = segEnds(seg);
    return paths.some(([p, q]) => segDist(a, b, p, q) <= STAGE_PATH_SHARE * elementD);
  };
  // the seeds, as `findRollerGroups` takes them: round about a level axle, big enough to grip with
  type Seed = { b: number; c: V3; size: number; axis: V3; k: 0 | 1 };
  const seeds: Seed[] = [];
  for (const k of [0, 1] as const) {
    const d1 = k === 0 ? 1 : 0;
    const cand = new Map<number, { c: V3; h1: number; h2: number; r: number }>();
    for (const b of st.ids) {
      if (taken.has(b)) continue;
      const c: V3 = [0, 1, 2].map((j) => (st.min[3 * b + j] + st.max[3 * b + j]) / 2) as V3;
      if (c[2] > ROLLER_TOP_IN) continue;
      const h1 = (st.max[3 * b + d1] - st.min[3 * b + d1]) / 2;
      const h2 = (st.max[3 * b + 2] - st.min[3 * b + 2]) / 2;
      if (h1 < 0.05 || h2 < 0.05 || h1 / h2 < 0.85 || h1 / h2 > 1.18 || Math.max(h1, h2) < ROLLER_SEED_R_IN) continue;
      cand.set(b, { c, h1, h2, r: 0 });
    }
    eachVertex(parts, new Set(cand.keys()), (x, y, z, b) => {
      const q = cand.get(b)!;
      const p = [x, y, z];
      const d = Math.hypot(p[d1] - q.c[d1], p[2] - q.c[2]);
      if (d > q.r) q.r = d;
    });
    const axis: V3 = k === 0 ? [1, 0, 0] : [0, 1, 0];
    const boxed = [...cand].filter(([b, q]) => q.r <= 1.12 * Math.max(q.h1, q.h2) && st.max[3 * b + k] - st.min[3 * b + k] >= 0.1);
    // no more out of round than a hub (`roundSeeds`)
    const round = roundSeeds(parts, st, boxed.map(([b]) => b), axis);
    for (const [b, q] of boxed) if (round.has(b)) seeds.push({ b, c: q.c, size: seedSize(Math.max(q.h1, q.h2)), axis, k });
  }
  // the biggest first (a wheel seeds its axle before the hub on it does), the same order on any mesh
  seeds.sort((a, b) => b.size - a.size || a.b - b.b || a.k - b.k);
  const used = new Set(taken);
  const out: MotionGroup[] = [];
  // an axle measured once per seed, again only when a body of it has been used since
  const axleOf = new Map<Seed, { bodies: number[]; seg: AxleSeg } | null>();
  const near = (c: V3): boolean =>
    lines.some((l) => {
      const [a, b] = segEnds(l);
      return segDist(c, c, a, b) <= ROLLER_STAGE_IN + ROLLER_R_MAX_IN;
    });
  for (let grew = true; grew; ) {
    grew = false;
    for (const s of seeds) {
      if (used.has(s.b) || !near(s.c)) continue;
      let got = axleOf.get(s);
      if (got === undefined || (got && got.bodies.some((x) => used.has(x)))) {
        const g = rollerOn(parts, s.b, s.axis, taken, used);
        const fit = g ? fitRound(parts, g.bodies, s.axis) : null;
        const seg = g && fit && fit.radius >= STAGE_R_MIN_IN && shaftLength(parts, st, g.bodies, s.axis, g.pivot) >= STAGE_SHAFT_MIN_IN ? axleSegOf(parts, st, g.bodies) : null;
        got = g && seg && seg.k === s.k && onPath(seg) ? { bodies: g.bodies, seg } : null;
        axleOf.set(s, got);
      }
      if (!got) continue;
      const [a, b] = segEnds(got.seg);
      if (!lines.some((l) => segDist(a, b, ...segEnds(l)) <= ROLLER_STAGE_IN)) continue;
      for (const x of got.bodies) used.add(x);
      lines.push(got.seg);
      out.push({ role: 'roller', bodies: got.bodies, found: true });
      grew = true;
    }
  }
  return out;
}

/** how far a feed's tread may press into the flywheel's (a squeezed gecko wheel), inches */
const FEED_CUT_SLACK_IN = 0.25;
/**
 * THE LAUNCHER'S FEED, INSIDE ITS TURRET (owner, 2026-11-06: "Mechanism detection isnt even detecting
 * everything properly"). The flywheel finder takes at most two discs within \`FLYWHEEL_REACH_IN\` of the
 * launcher, and the turret then takes everything else that stands on its ring, so the rollers that hand
 * an element on to the flywheel inside a turret turned with it and never spun.
 * Here, among \`carrier\`'s bodies (a turret group), an axle PARALLEL to the flywheel's (a feed turns the
 * way the flywheel does) is a roller when it is seeded by a round body at least \`ROLLER_SEED_R_IN\`
 * across, is no motor's (\`spinAxle\`), lies wholly inside the carrier, has a roller's radius and turns
 * on a shaft of its own at least \`STAGE_SHAFT_MIN_IN\` long (a screw holding a round part is not one).
 * Role \`roller\`; it rides the turret (\`deriveMotion\`). Bodies in \`taken\` are never used. The
 * groups found; the caller takes their bodies out of the carrier. With \`elementD\` (> 0) a feed must
 * also reach the element: its tread comes within half an element of the flywheel's mid-plane.
 */
export function findLauncherFeed(parts: readonly MeshPart[], carrier: readonly number[], flywheels: readonly MotionGroup[], taken: ReadonlySet<number>, elementD = 0): MotionGroup[] {
  const fly = flywheels.find((g) => g.bodies.length);
  if (!fly || !carrier.length) return [];
  const fit = fitRound(parts, fly.bodies);
  if (!fit) return [];
  const axis = fit.axis;
  const st = bodyStats(parts);
  const inside = new Set(carrier);
  // ⚠️ A FEED CANNOT CUT THROUGH THE FLYWHEEL (2026-12-17). Two wheels turning side by side in one slab
  // stand at least their radii apart; an imported robot's turret held a large surface-modelled part beside
  // the flywheel whose round bodies fitted a "roller" nearer its axle than the two radii
  // each wheel's slab is its tread's (its bodies out near its own rim), not its shaft's; along the flywheel's axle
  const span = (bodies: readonly number[], w: { pivot: V3; radius: number }): [number, number] => {
    const at = dot(sub(w.pivot, fit.pivot), axis);
    let lo = Infinity;
    let hi = -Infinity;
    for (const f of axleFits(parts, st, new Set(bodies), w.pivot, axis).values()) {
      if (f.rMax < 0.8 * w.radius) continue;
      lo = Math.min(lo, at + f.lo);
      hi = Math.max(hi, at + f.hi);
    }
    return [lo, hi];
  };
  const flySpan = span(fly.bodies, fit);
  const cutsWheel = (bodies: readonly number[], w: { pivot: V3; radius: number }): boolean => {
    const d = sub(w.pivot, fit.pivot);
    const off = Math.hypot(...sub(d, scale(axis, dot(d, axis))));
    if (off >= fit.radius + w.radius - FEED_CUT_SLACK_IN) return false;
    const [lo, hi] = span(bodies, w);
    return lo < flySpan[1] && hi > flySpan[0];
  };
  const seeds: { b: number; size: number }[] = [];
  for (const b of carrier) {
    if (taken.has(b)) continue;
    const f = fitRound(parts, [b]);
    if (!f || f.radius < ROLLER_SEED_R_IN || f.radius > ROLLER_R_MAX_IN) continue;
    if (Math.abs(dot(f.axis, axis)) < AXLE_PARALLEL) continue;
    seeds.push({ b, size: seedSize(f.radius) });
  }
  seeds.sort((a, b) => b.size - a.size || a.b - b.b);
  const used = new Set(taken);
  const out: MotionGroup[] = [];
  for (const { b } of seeds) {
    if (used.has(b)) continue;
    const g = spinAxle(parts, b);
    if (g.motor || g.bodies.some((x) => !inside.has(x) || used.has(x))) continue;
    const whole = fitRound(parts, g.bodies, axis);
    if (!whole || whole.radius < ROLLER_R_MIN_IN || whole.radius > ROLLER_R_MAX_IN) continue;
    if (shaftLength(parts, st, g.bodies, axis, whole.pivot) < STAGE_SHAFT_MIN_IN) continue;
    if (cutsWheel(g.bodies, whole)) continue;
    // a feed touches the element, which rides in the flywheel's plane (2026-12-17, an imported robot: a
    // surface-modelled part a ball's half-width clear of the flywheel's tread, on a parallel line)
    if (elementD > 0) {
      const [lo, hi] = span(g.bodies, whole);
      const mid = (flySpan[0] + flySpan[1]) / 2;
      if (lo > mid + elementD / 2 || hi < mid - elementD / 2) continue;
    }
    for (const x of g.bodies) used.add(x);
    out.push({ role: 'roller', bodies: [...g.bodies].sort((p, q) => p - q), found: true });
  }
  return out;
}

// ---- flywheels, a turret and a deployed ramp, from the placements ---------------------------------

/** a flywheel's centre is within this of the launcher's placed point, inches */
const FLYWHEEL_REACH_IN = 5;
/** a flywheel's radius, inches */
const FLYWHEEL_R_MIN_IN = 0.6;
const FLYWHEEL_R_MAX_IN = 2.6;

/** the bodies that could be a flywheel: a round DISC (thinner along its axle than across it) with a
 *  level axle and a flywheel's radius, centred where `where` allows; each with its radius and centre */
/** a dome's points lie in a shell this thick under one sphere (a share of its radius: a hollow ball's
 *  wall), or on its flat face within `DOME_TOL` of the radius */
const DOME_SHELL = 0.15;
const DOME_TOL = 0.03;
/** ...this share of them */
const DOME_SHARE = 0.95;

/**
 * Is body `b` part of a BALL (`flywheelDiscs`): a hemisphere or a whole sphere about `axis` through
 * `pivot`, its span along the axis [lo, hi]. Its points lie in a shell `DOME_SHELL` of the radius thick
 * under one sphere centred at either end of the span or at its middle (a hollow ball has an inner wall), or
 * on the flat face at that end, for `DOME_SHARE` of them, and some reach in toward the pole. A flywheel's
 * hub stands inside any such shell, and a plain cylinder's far rim is all at its full radius.
 */
function dome(parts: readonly MeshPart[], b: number, pivot: V3, axis: V3, lo: number, hi: number): boolean {
  const centres = [lo, (lo + hi) / 2, hi];
  const hits = [0, 0, 0];
  const R = [0, 0, 0];
  let n = 0;
  const set = new Set([b]);
  // the radius about each centre: the farthest point
  eachVertex(parts, set, (x, y, z) => {
    const d = sub([x, y, z], pivot);
    const al = dot(d, axis);
    const rr = Math.hypot(d[0] - axis[0] * al, d[1] - axis[1] * al, d[2] - axis[2] * al);
    centres.forEach((c, k) => {
      const r = Math.hypot(rr, al - c);
      if (r > R[k]) R[k] = r;
    });
  });
  // ...and the sphere's own points reach in toward its pole (a cylinder's far rim is at the same distance
  // from its near face's centre, but all at its full radius)
  const pole = [0, 0, 0];
  const curved = [0, 0, 0];
  let wide = 0;
  eachVertex(parts, set, (x, y, z) => {
    const d = sub([x, y, z], pivot);
    const al = dot(d, axis);
    const rr = Math.hypot(d[0] - axis[0] * al, d[1] - axis[1] * al, d[2] - axis[2] * al);
    n++;
    if (rr > wide) wide = rr;
    centres.forEach((c, k) => {
      const tol = DOME_TOL * R[k];
      if (Math.hypot(rr, al - c) >= (1 - DOME_SHELL) * R[k]) {
        hits[k]++;
        curved[k]++;
        if (rr < 0.7 * R[k]) pole[k]++;
      } else if (k !== 1 && Math.abs(al - c) <= tol) hits[k]++;
    });
  });
  // ...and a ball is as wide across its axis as its radius: a plate drawn along the axis has its far face
  // on the sphere about its near face's centre, and a ramp read as a ball was never folded
  return n > 0 && hits.some((h, k) => h >= DOME_SHARE * n && pole[k] >= 0.1 * curved[k] && wide >= (1 - DOME_SHELL) * R[k]);
}

export function flywheelDiscs(parts: readonly MeshPart[], used: ReadonlySet<number>, where: (c: V3) => boolean): { b: number; r: number; c: V3; axis: V3 }[] {
  const st = bodyStats(parts);
  const cands: { b: number; r: number; c: V3; axis: V3 }[] = [];
  for (const b of st.ids) {
    if (used.has(b)) continue;
    const mo = setMoments(st, [b]);
    const c = boxCentre(mo);
    if (!where(c)) continue;
    const ext = [0, 1, 2].map((k) => mo.max[k] - mo.min[k]);
    const big = Math.max(...ext);
    if (big < 2 * FLYWHEEL_R_MIN_IN || big > 2 * FLYWHEEL_R_MAX_IN) continue;
    const fit = fitRound(parts, [b]);
    if (!fit || Math.abs(fit.axis[2]) > 0.3) continue; // a level axle
    // a disc: thinner along the axle than across, and round across it. The thickness is read along
    // the axle itself: off the box it took a disc's own diameter in when the axle is not along a model
    // axis (Offset's flywheel, on a turret turned 22°: 1.85 in "thick" at a 1.09 radius, 2026-10-04)
    const f = axleFits(parts, st, new Set([b]), fit.pivot, fit.axis).get(b)!;
    if (f.hi - f.lo > fit.radius * 1.2) continue;
    if (!roundAboutAxle(f) || fit.radius < FLYWHEEL_R_MIN_IN) continue;
    // and not part of a ball: a game element modelled as two halves is two domes, each a disc as thick
    // as its radius (2026-11-29: a game element by a launcher was found as the flywheel)
    if (dome(parts, b, fit.pivot, fit.axis, f.lo, f.hi)) continue;
    cands.push({ b, r: fit.radius, c, axis: fit.axis });
  }
  return cands;
}

/**
 * THE FLYWHEELS: round DISCS (thinner along their axle than across) with a level axle, centred within
 * `FLYWHEEL_REACH_IN` of the launcher's placed point (`at`, MODEL frame: a fixed launcher's lip, a
 * turret's axis at its release height) and no lower than `floor` (a turret's ring: a flywheel on a
 * turret stands on it, and a transfer roller under the ring is not one), each grown to its axle
 * (`coaxialBodies`). The two largest axles at most (a double wheel), the second PARALLEL to the first:
 * a double shooter's wheels turn the same way round, and a round side plate beside Offset's flywheel
 * stood across it (2026-10-04). Bodies in `taken` are never used. A suggestion.
 */
export function findFlywheelGroups(parts: readonly MeshPart[], at: V3, taken: ReadonlySet<number>, floor = -Infinity): MotionGroup[] {
  const used = new Set(taken);
  const cands = flywheelDiscs(parts, used, (c) => c[2] >= floor && Math.hypot(c[0] - at[0], c[1] - at[1], c[2] - at[2]) <= FLYWHEEL_REACH_IN);
  // the disc the launcher was read at leads (`readLauncher` gives its centre), and a second must be
  // parallel to it: a larger round part beside it on a turret, across its axle, was taken first and
  // the flywheel then refused as not parallel (2026-12-17)
  const lead = (c: V3): number => (Math.hypot(c[0] - at[0], c[1] - at[1], c[2] - at[2]) < 1e-3 ? 0 : 1);
  cands.sort((a, b) => lead(a.c) - lead(b.c) || seedSize(b.r) - seedSize(a.r) || a.b - b.b);
  const out: MotionGroup[] = [];
  const st = bodyStats(parts);
  let first: V3 | null = null;
  for (const { b, axis } of cands) {
    if (used.has(b) || out.length >= 2) continue;
    if (first && Math.abs(dot(first, axis)) < AXLE_PARALLEL) continue;
    const g = spinAxle(parts, b, discShaft(parts, st, b, used) ?? undefined);
    // a gearbox face or an end cap is a round disc too (2026-10-04, goBILDA's BIOBUZZ bots)
    if (g.motor) continue;
    first ??= axis;
    const bodies = g.bodies.filter((x) => !used.has(x));
    for (const x of bodies) used.add(x);
    out.push({ role: 'flywheel', bodies, found: true });
  }
  return out;
}

/**
 * THE TURRET: the largest round body with an UPRIGHT axis, below the launcher's placed point (`at`), whose
 * own radius (or 1.5 in) reaches that point across its axis (a bearing ring, a lazy-susan
 * plate, 1.5 to 6 in across its radius), and everything standing on it: bodies that lie within
 * the ring's radius plus 3 in of that axis and start no lower than the ring's own bottom. A
 * suggestion; null when no such ring is there. Look for the flywheels first (`findFlywheelGroups`,
 * above `findTurretRing`'s bottom) and leave them out: a flywheel stands on the turret, so this takes
 * it otherwise, and a flywheel row of its own rides the turret (`deriveMotion`).
 */
export function findTurretGroup(parts: readonly MeshPart[], at: V3, taken: ReadonlySet<number>, exit?: V3, elementD = 0): MotionGroup | null {
  return findTurret(parts, at, taken, true, exit, elementD)?.group ?? null;
}

/** the turret's ring `findTurretGroup` would stand on: its centre (on the axis), radius and bottom, and
 *  `above`: a ring over the flywheel's exit (`ringOverExit`) */
export function findTurretRing(parts: readonly MeshPart[], at: V3, taken: ReadonlySet<number>, exit?: V3, elementD = 0): { c: V3; r: number; z0: number; above?: boolean } | null {
  const ring = turretRing(parts, at, taken, exit, elementD);
  return ring ? { c: ring.c, r: ring.r, z0: ring.z0, ...(ring.above ? { above: true } : {}) } : null;
}

/** `findTurretGroup`, with the ring it found: its centre (on the turret's axis) and radius */
function findTurret(parts: readonly MeshPart[], at: V3, taken: ReadonlySet<number>, pieces = true, exit?: V3, elementD = 0): { group: MotionGroup; ring: { c: V3; r: number } } | null {
  const st = bodyStats(parts);
  const ring = turretRing(parts, at, taken, exit, elementD);
  if (!ring) return null;
  const reach = ring.r + 3;
  const bodies: number[] = [];
  // what stands on the ring, by its own reach from the axis: a body whose box is inside is, and one
  // whose box only pokes out is read by its vertices. A turret turned in the file has diagonal plates
  // whose box corners stand past every point of them, and they were left behind when it turned
  const check = new Set<number>();
  for (const b of st.ids) {
    if (taken.has(b)) continue;
    if (st.min[3 * b + 2] < ring.z0 - 0.05) continue;
    let far = 0;
    for (const x of [st.min[3 * b], st.max[3 * b]]) for (const y of [st.min[3 * b + 1], st.max[3 * b + 1]]) far = Math.max(far, Math.hypot(x - ring.c[0], y - ring.c[1]));
    if (far <= reach) bodies.push(b);
    else {
      const nx = Math.max(st.min[3 * b], Math.min(ring.c[0], st.max[3 * b]));
      const ny = Math.max(st.min[3 * b + 1], Math.min(ring.c[1], st.max[3 * b + 1]));
      if (Math.hypot(nx - ring.c[0], ny - ring.c[1]) < reach) check.add(b);
    }
  }
  const out = new Map<number, number>();
  eachVertex(parts, check, (x, y, _z, b) => {
    const d = Math.hypot(x - ring.c[0], y - ring.c[1]);
    if (d > (out.get(b) ?? 0)) out.set(b, d);
  });
  const past: number[] = [];
  for (const b of check) ((out.get(b) ?? Infinity) <= reach ? bodies : past).push(b);
  // (the build only asks whether there is a turret and where its ring is: no pieces, `readBuild`)
  const kept = pieces ? onTheRing(parts, st, bodies, ring.b, taken) : bodies;
  if (pieces && kept.length) {
    const on = new Set(kept);
    kept.push(...mountedPast(parts, kept, [...bodies.filter((b) => !on.has(b)), ...past], taken));
  }
  return kept.length ? { group: { role: 'turret', bodies: kept.sort((a, b) => a - b), found: true }, ring: { c: ring.c, r: ring.r } } : null;
}

/**
 * WHAT STANDS ON THE RING, of what stands within its reach (owner, 2026-11-07, Offset's robot: the
 * turret took the top frame of the Box Tube's carriage beside it, which is above the ring and inside
 * its reach). The candidates fall into pieces that touch one another; a piece is kept when it holds
 * the ring, or touches nothing else (a loose screw rides with what it sits in). A piece that touches
 * a body outside the turret, and not the ring's piece, is bolted to something else.
 */
function onTheRing(parts: readonly MeshPart[], st: BodyStats, bodies: readonly number[], ring: number, taken: ReadonlySet<number>): number[] {
  const set = new Set(bodies);
  if (!set.has(ring) || set.size < 2) return [...bodies];
  const ci = contactIndex(parts);
  const seen = new Set<number>();
  const kept: number[] = [];
  // (fixed: touching a body outside the turret that stands clear of the ring in plan, the frame's,
  const rr = Math.max(st.max[3 * ring] - st.min[3 * ring], st.max[3 * ring + 1] - st.min[3 * ring + 1]) / 2;
  const clear = (o: number): boolean =>
    Math.hypot((st.min[3 * o] + st.max[3 * o] - st.min[3 * ring] - st.max[3 * ring]) / 2, (st.min[3 * o + 1] + st.max[3 * o + 1] - st.min[3 * ring + 1] - st.max[3 * ring + 1]) / 2) > rr;
  // and UNDER it, holding it up: a hard stop or a limit switch touching it from the side or above does not)
  const under = (b: number, o: number): boolean =>
    st.max[3 * o + 2] <= st.min[3 * b + 2] + RING_REST_IN && [0, 1].every((k) => st.min[3 * o + k] < st.max[3 * b + k] && st.max[3 * o + k] > st.min[3 * b + k]);
  const rests = restingOn(st, bodies, ring, (b) => ci.near(b).some((o) => o !== ring && !set.has(o) && !taken.has(o) && clear(o) && under(b, o) && ci.touches(b, o)));
  // the ring's piece first, which is kept whatever else it touches; then each other piece, which is
  // given up at its first contact with something outside the turret
  for (const start of [ring, ...bodies]) {
    if (seen.has(start)) continue;
    const piece: number[] = [];
    const holdsRing = start === ring;
    let bolted = false;
    const queue = holdsRing ? [start, ...rests] : [start];
    seen.add(start);
    for (const b of rests) if (holdsRing) seen.add(b);
    while (queue.length) {
      const b = queue.pop()!;
      piece.push(b);
      for (const o of ci.near(b)) {
        if (set.has(o)) {
          if (!seen.has(o) && ci.touches(b, o)) {
            seen.add(o);
            queue.push(o);
          }
        } else if (!bolted && !holdsRing && !taken.has(o) && ci.touches(b, o)) bolted = true;
      }
    }
    if (holdsRing || !bolted) kept.push(...piece);
  }
  return kept;
}

/** a body whose bottom is this near the ring's top rests on it, inches */
const RING_REST_IN = 0.1;

/**
 * ⚠️ WHAT RESTS ON THE RING IS THE RING'S PIECE, TOUCHING OR NOT (2026-12-19, an imported robot): a
 * bearing's top race modelled a hair under the plate it carries touched nothing, so the ring's piece was
 * the race alone, every piece on it was given up at a clamp under it, and the turret turned one body.
 * Of `bodies`, those whose bottom is within `RING_REST_IN` of the ring's top, standing over it and touching
 * nothing outside the turret (`fixed`).
 */
function restingOn(st: BodyStats, bodies: readonly number[], ring: number, fixed: (b: number) => boolean): number[] {
  const top = st.max[3 * ring + 2];
  const cx = (st.min[3 * ring] + st.max[3 * ring]) / 2;
  const cy = (st.min[3 * ring + 1] + st.max[3 * ring + 1]) / 2;
  const r = Math.max(st.max[3 * ring] - st.min[3 * ring], st.max[3 * ring + 1] - st.min[3 * ring + 1]) / 2;
  // ...from the turning race's side: it stands over the ring (its plan centre over the bore or the
  // annulus), and it is not fixed to the frame as well (a plate the ring hangs from, review 2026-12-19)
  return bodies.filter(
    (b) =>
      b !== ring &&
      Math.abs(st.min[3 * b + 2] - top) <= RING_REST_IN &&
      Math.hypot((st.min[3 * b] + st.max[3 * b]) / 2 - cx, (st.min[3 * b + 1] + st.max[3 * b + 1]) / 2 - cy) <= r &&
      !fixed(b),
  );
}

/**
 * ⚠️ WHAT IS MOUNTED ON THE TURRET RIDES IT, HOWEVER FAR IT REACHES (2026-12-19, review). A body that
 * stands over the ring but past its reach (`findTurret`) was left behind: an imported robot's launcher
 * side plates, which carry its flywheel and hood, reached just past it, and stayed put while the
 * turret turned, and every screw in them with it (`onTheRing` gives up a piece that touches anything
 * outside the turret). Of those (`cands`: over the ring and not kept), each piece that touches the
 * turret (`kept`) and nothing else outside it rides it.
 */
function mountedPast(parts: readonly MeshPart[], kept: readonly number[], cands: readonly number[], taken: ReadonlySet<number>): number[] {
  if (!cands.length) return [];
  const on = new Set(kept);
  const cand = new Set(cands);
  const ci = contactIndex(parts);
  const seen = new Set<number>();
  const out: number[] = [];
  for (const start of cands) {
    if (seen.has(start)) continue;
    const piece: number[] = [];
    let holds = false;
    let bolted = false;
    const queue = [start];
    seen.add(start);
    while (queue.length) {
      const b = queue.pop()!;
      piece.push(b);
      for (const o of ci.near(b)) {
        if (!ci.touches(b, o)) continue;
        if (cand.has(o)) {
          if (!seen.has(o)) {
            seen.add(o);
            queue.push(o);
          }
        } else if (on.has(o)) holds = true;
        else if (!taken.has(o)) bolted = true;
      }
    }
    if (holds && !bolted) out.push(...piece);
  }
  return out;
}

/** a turret ring's shape: an upright round body 1.5 to 6 in across its radius, no taller than that */
/** each body's `ringShaped` read, by the parts' stats: every launcher disc and turret search asks it again */
const ringCache = new WeakMap<BodyStats, Map<number, { c: V3; r: number; z0: number } | null>>();

function ringShaped(parts: readonly MeshPart[], st: BodyStats, b: number): { c: V3; r: number; z0: number } | null {
  const byBody = ringCache.get(st) ?? ringCache.set(st, new Map()).get(st)!;
  if (!byBody.has(b)) byBody.set(b, readRingShaped(parts, st, b));
  const r = byBody.get(b)!;
  return r && { c: [...r.c] as V3, r: r.r, z0: r.z0 };
}

function readRingShaped(parts: readonly MeshPart[], st: BodyStats, b: number): { c: V3; r: number; z0: number } | null {
  const mo = setMoments(st, [b]);
  const c = boxCentre(mo);
  const wx = (mo.max[0] - mo.min[0]) / 2;
  const wy = (mo.max[1] - mo.min[1]) / 2;
  const h = mo.max[2] - mo.min[2];
  const r = Math.max(wx, wy);
  if (r < 1.5 || r > 6 || h > r || wx / Math.max(wy, 1e-9) < 0.85 || wx / Math.max(wy, 1e-9) > 1.18) return null;
  const f = axleFits(parts, st, new Set([b]), [c[0], c[1], 0], [0, 0, 1]).get(b)!;
  return roundAboutAxle(f) ? { c, r, z0: mo.min[2] } : null;
}

/**
 * the axis (x, y) of the largest ring among a turret's `bodies`: the centre of the truest circle round it
 * (`ringAxis`), else its box centre; null when none is ring-shaped
 */
function ringIn(parts: readonly MeshPart[], st: BodyStats, bodies: readonly number[]): [number, number] | null {
  let best: { b: number; c: V3; r: number; z0: number } | null = null;
  for (const b of bodies) {
    const ring = ringShaped(parts, st, b);
    if (ring && (!best || ring.r > best.r)) best = { b, ...ring };
  }
  return best ? (ringAxis(parts, st, best, bodies) ?? [best.c[0], best.c[1]]) : null;
}

/**
 * A TURRET'S AXIS (x, y) off its own `bodies` and what stands round its ring in `parts`: what `deriveMotion`
 * pivots a turret on (`ringIn`), and what the 3D scene reads again off a stored mesh whose turret was baked
 * before `SPIN_LINE` (`restoreSpinLines`). Null when none of its bodies is ring-shaped.
 */
export function turretAxis(parts: readonly MeshPart[], bodies: readonly number[]): [number, number] | null {
  return ringIn(parts, bodyStats(parts), bodies);
}

/**
 * Where a turret was pivoted BEFORE the bearing rule (`ringAxis`): the box centre of the largest ring among
 * its `bodies`. The 3D scene asks it of a stored mesh to tell a launcher placed on that measurement from one
 * placed anywhere else (`restoreSpinLines`). Null when none of its bodies is ring-shaped.
 */
export function turretRingBox(parts: readonly MeshPart[], bodies: readonly number[]): [number, number] | null {
  const st = bodyStats(parts);
  let best: { c: V3; r: number } | null = null;
  for (const b of bodies) {
    const ring = ringShaped(parts, st, b);
    if (ring && (!best || ring.r > best.r)) best = ring;
  }
  return best ? [best.c[0], best.c[1]] : null;
}

/** a rim is read in this many bins round a body (`rimCircle`) */
const RIM_BINS = 72;
/** ...a bin is on the circle within this, inches, plus `RIM_TOL_SHARE` of the radius */
const RIM_TOL_IN = 0.03;
const RIM_TOL_SHARE = 0.01;
/** ...and a body is a circle when at least this share of the bins its rim falls in is on one, and at
 *  least `RIM_MIN_BINS` of them (a coarse mesh leaves bins empty) */
const RIM_MIN_SHARE = 0.8;
const RIM_MIN_BINS = 24;
/** a body round a turret's ring: its box centre within this of the ring's, its heights within
 *  `RING_NEAR_Z_IN` of the ring's, inches */
const RING_NEAR_IN = 0.6;
const RING_NEAR_Z_IN = 1;
/** ...and its circle's centre within this of the ring's box centre, inches */
const RING_AXIS_SHIFT_IN = 0.35;

/**
 * ⚠️ **A TURRET TURNS ON ITS BEARING, NOT ON ITS RING'S BOX** (2026-11-29). A turret turned about the box
 * centre of the largest ring among its bodies, and a ring's box centre is its axis only when the ring is
 * symmetric: a tab, a flat or a notch moves the box and not the axis, and the plate a turret is built on
 * need not be round about its bearing at all. The parts that define the axis are the truest circles: a
 * bearing race, the gear the turret is driven by, whether they turn with it or are the frame's. So the
 * axis is the centre of the TRUEST CIRCLE (`rimCircle`: at least `RIM_MIN_SHARE` of its rim on one circle,
 * the smallest spread for its radius, the larger on a tie) among the ring and the round, upright bodies
 * round it: box centre within `RING_NEAR_IN` of the ring's, heights within `RING_NEAR_Z_IN` of the ring's,
 * circle centre within `RING_AXIS_SHIFT_IN` of the ring's box centre. Null when none is a circle (the box
 * stands).
 */
function ringAxis(parts: readonly MeshPart[], st: BodyStats, ring: { b: number; c: V3; r: number; z0: number }, bodies: readonly number[]): [number, number] | null {
  const z1 = st.max[3 * ring.b + 2];
  const cands = new Set<number>([ring.b]);
  const near = (b: number): boolean => {
    const cx = (st.min[3 * b] + st.max[3 * b]) / 2;
    const cy = (st.min[3 * b + 1] + st.max[3 * b + 1]) / 2;
    return Math.hypot(cx - ring.c[0], cy - ring.c[1]) <= RING_NEAR_IN && st.max[3 * b + 2] >= ring.z0 - RING_NEAR_Z_IN && st.min[3 * b + 2] <= z1 + RING_NEAR_Z_IN;
  };
  for (const b of bodies) if (near(b)) cands.add(b);
  for (const b of st.ids) if (near(b)) cands.add(b);
  let best: { c: [number, number]; r: number; spread: number } | null = null;
  for (const b of cands) {
    if (b !== ring.b && !ringShaped(parts, st, b)) continue;
    const f = rimCircle(parts, st, b);
    if (!f || Math.hypot(f.c[0] - ring.c[0], f.c[1] - ring.c[1]) > RING_AXIS_SHIFT_IN) continue;
    const spread = f.rms / f.r;
    if (!best || spread < best.spread - 1e-4 || (Math.abs(spread - best.spread) <= 1e-4 && f.r > best.r)) best = { c: f.c, r: f.r, spread };
  }
  return best ? best.c : null;
}

/**
 * a body's RIM as a circle about an upright axis: its outermost point in each of `RIM_BINS` bins round its
 * box centre, fitted to a circle (least squares, trimmed: each fit to the bins nearest the last); its centre,
 * radius and the rms of the bins on it. Null when under `RIM_MIN_SHARE` of the bins it falls in are on one
 * circle.
 */
function rimCircle(parts: readonly MeshPart[], st: BodyStats, b: number): { c: [number, number]; r: number; rms: number } | null {
  const c: [number, number] = [(st.min[3 * b] + st.max[3 * b]) / 2, (st.min[3 * b + 1] + st.max[3 * b + 1]) / 2];
  const far = new Float64Array(RIM_BINS);
  const at = new Float64Array(2 * RIM_BINS);
  const seen = new Uint8Array(RIM_BINS);
  eachVertex(parts, new Set([b]), (x, y) => {
    const dx = x - c[0];
    const dy = y - c[1];
    const k = Math.min(RIM_BINS - 1, Math.floor(((Math.atan2(dy, dx) + Math.PI) / (2 * Math.PI)) * RIM_BINS));
    const r = dx * dx + dy * dy;
    if (!seen[k] || r > far[k]) {
      seen[k] = 1;
      far[k] = r;
      at[2 * k] = x;
      at[2 * k + 1] = y;
    }
  });
  let pts: [number, number][] = [];
  for (let k = 0; k < RIM_BINS; k++) if (seen[k]) pts.push([at[2 * k], at[2 * k + 1]]);
  const need = Math.max(RIM_MIN_BINS, Math.ceil(RIM_MIN_SHARE * pts.length));
  if (pts.length < need) return null;
  // trimmed: each pass refits to the bins nearest the last circle (at least `need` of them, so a lug or a
  // flat cannot drag the first fit off the rest), then the bins within tolerance must be `need`
  const all = pts;
  let fit = circleFit(all, c);
  for (let pass = 0; pass < 6 && fit; pass++) {
    const f = fit;
    const res = all.map(([x, y]) => Math.abs(Math.hypot(x - f.c[0], y - f.c[1]) - f.r));
    const tol = RIM_TOL_IN + RIM_TOL_SHARE * f.r;
    const cut = Math.max(tol, [...res].sort((a, b) => a - b)[need - 1]);
    const next = all.filter((_, i) => res[i] <= cut);
    if (next.length === pts.length && pass > 0) break;
    pts = next;
    fit = circleFit(pts, c);
  }
  if (!fit) return null;
  const f = fit;
  const tol = RIM_TOL_IN + RIM_TOL_SHARE * f.r;
  const on = all.filter(([x, y]) => Math.abs(Math.hypot(x - f.c[0], y - f.c[1]) - f.r) <= tol);
  if (on.length < need) return null;
  let ss = 0;
  for (const [x, y] of on) ss += (Math.hypot(x - f.c[0], y - f.c[1]) - f.r) ** 2;
  return { c: f.c, r: f.r, rms: Math.sqrt(ss / on.length) };
}
type Vec2Like = readonly [number, number] | readonly number[];

/** the least-squares circle through `pts` (algebraic: centre and radius), worked about `o` so the
 *  numbers stay small; null when they are on a line */
function circleFit(pts: readonly (readonly [number, number])[], o: Vec2Like): { c: [number, number]; r: number } | null {
  let sx = 0;
  let sy = 0;
  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  let sz = 0;
  let sxz = 0;
  let syz = 0;
  for (const [px, py] of pts) {
    const x = px - o[0];
    const y = py - o[1];
    const z = -(x * x + y * y);
    sx += x;
    sy += y;
    sxx += x * x;
    syy += y * y;
    sxy += x * y;
    sz += z;
    sxz += x * z;
    syz += y * z;
  }
  const n = pts.length;
  const det = (m: readonly (readonly number[])[]): number =>
    m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
  const M = [
    [sxx, sxy, sx],
    [sxy, syy, sy],
    [sx, sy, n],
  ];
  const B = [sxz, syz, sz];
  const d0 = det(M);
  if (!(Math.abs(d0) > 1e-12)) return null;
  const s = [0, 1, 2].map((k) => det(M.map((row, i) => row.map((v, j) => (j === k ? B[i] : v)))) / d0);
  const cx = -s[0] / 2;
  const cy = -s[1] / 2;
  const r2 = cx * cx + cy * cy - s[2];
  if (!(r2 > 0)) return null;
  return { c: [cx + o[0], cy + o[1]], r: Math.sqrt(r2) };
}

/** a ring over a flywheel's exit has a bore radius at least this share of the element's diameter (the
 *  element passes up through it) */
const RING_BORE_R_SHARE = 0.5;

/**
 * ⚠️ **A TURRET'S RING CAN STAND OVER THE FLYWHEELS** (2026-12-19, an imported robot). Its two wheels stay
 * on the frame and shoot straight up through a bearing, and what turns is above it: the ring was looked
 * for only under the flywheel, and the launcher read fixed. A ring over the exit is one whose bore (at least
 * `RING_BORE_R_SHARE` of the element's diameter in radius, so the element passes) holds the shot's release point (`exit`, `readShot`) in plan, starts
 * above the flywheel's centre, and is DRIVEN: a gear on its axis meshes a gear on another upright axle
 * (`meshes`). A bare bearing up there with nothing to turn it is part of a fixed launcher.
 */
function ringOverExit(parts: readonly MeshPart[], st: BodyStats, at: V3, exit: V3, taken: ReadonlySet<number>, elementD: number): { b: number; c: V3; r: number; z0: number } | null {
  if (!(elementD > 0)) return null;
  let ring: { b: number; c: V3; r: number; z0: number } | null = null;
  for (const b of st.ids) {
    if (taken.has(b) || st.min[3 * b + 2] < at[2]) continue;
    const sh = ringShaped(parts, st, b);
    if (!sh || (ring && sh.r <= ring.r)) continue;
    const f = axleFits(parts, st, new Set([b]), [sh.c[0], sh.c[1], 0], [0, 0, 1]).get(b)!;
    if (f.rMin < RING_BORE_R_SHARE * elementD || Math.hypot(exit[0] - sh.c[0], exit[1] - sh.c[1]) > f.rMin) continue;
    if (!ringDriven(parts, st, { b, ...sh }, taken)) continue;
    ring = { b, ...sh };
  }
  return ring;
}

/** a gear on the ring's axis, round and upright, near its height, meshes a gear on another upright axle */
function ringDriven(parts: readonly MeshPart[], st: BodyStats, ring: { b: number; c: V3; r: number; z0: number }, taken: ReadonlySet<number>): boolean {
  const axis: V3 = [0, 0, 1];
  const z1 = st.max[3 * ring.b + 2];
  const near = (b: number): boolean => {
    const cx = (st.min[3 * b] + st.max[3 * b]) / 2;
    const cy = (st.min[3 * b + 1] + st.max[3 * b + 1]) / 2;
    return Math.hypot(cx - ring.c[0], cy - ring.c[1]) <= RING_NEAR_IN && st.max[3 * b + 2] >= ring.z0 - RING_NEAR_Z_IN && st.min[3 * b + 2] <= z1 + RING_NEAR_Z_IN;
  };
  const onAxis = st.ids.filter((b) => !taken.has(b) && near(b));
  const pivot: V3 = [ring.c[0], ring.c[1], 0];
  const fits = axleFits(parts, st, new Set(onAxis), pivot, axis);
  const gears = [...fits].filter(([, f]) => f.off <= ON_AXLE_IN && f.rMax >= GEAR_R_MIN_IN && roundAboutAxle(f));
  if (!gears.length) return false;
  const own = new Set(onAxis);
  for (const [, gf] of gears) {
    const reach = gf.rMax + 3;
    for (const b of st.ids) {
      if (own.has(b) || taken.has(b)) continue;
      const cx = (st.min[3 * b] + st.max[3 * b]) / 2;
      const cy = (st.min[3 * b + 1] + st.max[3 * b + 1]) / 2;
      if (Math.hypot(cx - ring.c[0], cy - ring.c[1]) > reach) continue;
      if (meshes(parts, st, gf, pivot, axis, b)) return true;
    }
  }
  return false;
}

/** the ring `findTurret` stands on: the body, its centre, radius and bottom; with `exit`, a ring over it
 *  when there is none under the flywheel (`ringOverExit`, `above`) */
function turretRing(parts: readonly MeshPart[], at: V3, taken: ReadonlySet<number>, exit?: V3, elementD = 0): { b: number; c: V3; r: number; z0: number; above?: boolean } | null {
  const st = bodyStats(parts);
  let ring: { b: number; c: V3; r: number; z0: number } | null = null;
  for (const b of st.ids) {
    if (taken.has(b)) continue;
    const mo = setMoments(st, [b]);
    const c = boxCentre(mo);
    if (mo.max[2] > at[2]) continue;
    const r = Math.max(mo.max[0] - mo.min[0], mo.max[1] - mo.min[1]) / 2;
    // the launcher stands on the ring, not always on its axis: Offset's flywheel is 2.1 in off its
    // 3.17-in turret gear's (2026-10-04)
    if (Math.hypot(c[0] - at[0], c[1] - at[1]) > Math.max(1.5, r)) continue;
    if (!ringShaped(parts, st, b)) continue;
    if (!ring || r > ring.r) ring = { b, c, r, z0: mo.min[2] };
  }
  if (ring || !exit) return ring;
  const over = ringOverExit(parts, st, at, exit, taken, elementD);
  return over ? { ...over, above: true } : null;
}

// ---- what the model is built with, before anything is placed ------------------------------------

/** a launcher's flywheel is centred at least this high, inches: an intake's rollers sit lower */
const LAUNCHER_MIN_Z_IN = 4;

/** the hood is read in bins this wide round the flywheel, degrees */
const HOOD_BIN_DEG = 3;
/** material is the hood where it stands this many element diameters off the wheel: one element,
 *  less what it is squeezed by, and no wider than a loose fit */
const HOOD_GAP_LO = 0.5;
const HOOD_GAP_HI = 1.15;
/** a hood wraps at least this much of the wheel, degrees */
const HOOD_MIN_DEG = 15;
/** bins with nothing in them a hood may skip (a perforated sheet) */
const HOOD_HOLE_BINS = 2;
/** past the squeeze the hood goes on while its surface steps by no more than this a bin, inches */
const HOOD_STEP_IN = 0.5;
/** an exit whose direction rises less than this (sine) is no launch */
const HOOD_MIN_RISE = 0.05;
/** edges are sampled this finely, inches */
const HOOD_SAMPLE_IN = 0.05;
/** the hood is looked for this many element diameters off the wheel (the starter bots release
 *  within 1.5) */
const HOOD_REACH = 2;

/** the element's ride along the hood is read off its section in bins this fine, degrees */
const HOOD_FINE_DEG = 0.5;
/** and stepped this finely, inches */
const HOOD_RIDE_STEP = 0.02;
/** material this much past the element's radius from where the hood turned it is what it touched, inches */
const HOOD_TOUCH_IN = 0.05;
/** the planes the pinch is read on, as shares of the tread's width off its middle; and its edges' */
const PINCH_PLANES = [0, 1 / 3];
const PINCH_EDGE = 0.45;
/** a pinch this short, degrees round the wheel, is a part in the way, not a drive */
const PINCH_RUN_DEG = 10;
/** the hood's nearest point moving less than this share of the element's centre's step is an edge it rolls over */
const PINCH_ROLL = 0.5;
/** ...and moving more than this many element diameters, has jumped to another part */
const PINCH_JUMP = 0.25;
/** the element leaving the pinch runs free out to this many diameters off the wheel */
const PINCH_FREE = 3;
/** another wheel's axle this near parallel to the flywheel's (cosine) turns with it, and is no hood */
const WHEEL_PARALLEL = 0.98;
/** the pinch is read round the wheel in steps this fine, degrees, and out from the rim this finely, inches */
const PINCH_DEG = 0.25;
const PINCH_STEP_IN = 0.02;
/** the element is held while the hood stands at least twice this share of its diameter off the rim (nearer
 *  is structure by the rim it never reaches) and no more than its diameter */
const PINCH_MIN = 0.175;
/** the hood's way is read over this many steps before it lets go (2°) */
const PINCH_TANGENT_STEPS = 8;
/** a step that lands it further than this many diameters past the hood's limit has gone behind it */
const HOOD_RIDE_MEET = 0.1;

/**
 * THE ELEMENT RIDES THE HOOD (2026-12-18). `fu`/`fv`: the hood's section round the axle, the nearest
 * material in each `HOOD_FINE_DEG` bin (NaN where none). The element's centre may come no nearer the
 * hood than its radius: `rho(φ)`, how far out along each ray its centre can go. It is set off at
 * `from` (radians round the axle), moving round the wheel the `turn` way, and runs straight unless that
 * would carry it past `rho`, where the hood turns it. It is fast, so it follows the hood only where the
 * hood curves round it, and leaves it at the first edge the hood turns away at: a flared tail, a
 * standoff, a roller at the end. Returns where and which way it last touched the hood, within `span`
 * radians of travel; null if it never did.
 */
export function rideHood(
  fu: Float64Array,
  fv: Float64Array,
  R: number,
  elementD: number,
  from: number,
  turn: 1 | -1,
  span: number,
  path?: [number, number][],
  touch?: [number, number][],
): { p: [number, number]; d: [number, number] } | null {
  const M = fu.length;
  const bin = (2 * Math.PI) / M;
  const b = elementD / 2;
  const rho = new Float64Array(M).fill(Infinity);
  const reach = Math.ceil(Math.PI / 2 / bin);
  for (let k = 0; k < M; k++) {
    if (!Number.isFinite(fu[k])) continue;
    const q = Math.hypot(fu[k], fv[k]);
    // nearer the wheel than a hood stands is structure the element never reaches
    if (q - R < HOOD_GAP_LO * elementD) continue;
    const al = Math.atan2(fv[k], fu[k]);
    for (let j = k - reach; j <= k + reach; j++) {
      const i = ((j % M) + M) % M;
      const dl = (i + 0.5) * bin - al;
      const c = Math.cos(dl);
      const sn = q * Math.sin(dl);
      if (c <= 0 || Math.abs(sn) > b) continue;
      const r = q * c - Math.sqrt(b * b - sn * sn);
      if (r > 0 && r < rho[i]) rho[i] = r;
    }
  }
  const rhoAt = (phi: number): number => {
    const x = phi / bin - 0.5;
    const i0 = Math.floor(x);
    const f = x - i0;
    const a0 = rho[((i0 % M) + M) % M];
    const a1 = rho[(((i0 + 1) % M) + M) % M];
    if (!Number.isFinite(a0) || !Number.isFinite(a1)) return Math.min(a0, a1);
    return a0 + (a1 - a0) * f;
  };
  const r0 = rhoAt(from);
  const fwd = from + turn * bin;
  const r1 = rhoAt(fwd);
  if (!Number.isFinite(r0) || !Number.isFinite(r1)) return null;
  let p: [number, number] = [r0 * Math.cos(from), r0 * Math.sin(from)];
  // set off along the hood there
  let d: [number, number] = [r1 * Math.cos(fwd) - p[0], r1 * Math.sin(fwd) - p[1]];
  const l0 = Math.hypot(d[0], d[1]);
  d = [d[0] / l0, d[1] / l0];
  let last: { p: [number, number]; d: [number, number] } | null = null;
  let phi = from;
  let gone = 0;
  const far = R + HOOD_REACH * elementD;
  // the element's centre comes no nearer the axle than this: squeezed to half, against the rim
  const inner = R + (HOOD_GAP_LO * elementD) / 2;
  for (let n = 0; n < 100000 && gone < span; n++) {
    let q: [number, number] = [p[0] + d[0] * HOOD_RIDE_STEP, p[1] + d[1] * HOOD_RIDE_STEP];
    const phiQ = Math.atan2(q[1], q[0]);
    let dphi = phiQ - phi;
    if (dphi > Math.PI) dphi -= 2 * Math.PI;
    if (dphi < -Math.PI) dphi += 2 * Math.PI;
    gone += dphi * turn;
    phi = phiQ;
    const r = Math.hypot(q[0], q[1]);
    if (r > far) break;
    const lim = rhoAt(phi < 0 ? phi + 2 * Math.PI : phi);
    // the hood turns it, met only coming up to it: an element far past `rho` has gone round the far
    // side of what set it. The wheel's rim turns it too, where the hood leaves it room
    const lo = Math.min(inner, lim);
    const to = r > lim && r - lim < HOOD_RIDE_MEET * elementD ? lim : r < lo ? lo : r;
    if (to !== r) {
      q = [(q[0] / r) * to, (q[1] / r) * to];
      const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (l > 1e-9) d = [(q[0] - p[0]) / l, (q[1] - p[1]) / l];
      if (to === lim) {
        last = { p: q, d };
        touch?.push(q);
      }
    } else if (lim - r < HOOD_RIDE_STEP / 4) {
      // running along a straight hood it touches without being turned
      last = { p: q, d };
      touch?.push(q);
    }
    p = q;
    path?.push(q);
  }
  return last;
}

/**
 * what `shotAndHood` read, for a person checking it: the section round the axle (across the axle, up;
 * from the wheel's centre, inches): the wheel's radius, the nearest material round it, the hood's share
 * of that, the element centre's ridden path and where it left. Not used by the import.
 */
export interface ShotTrace {
  R?: number;
  near?: [number, number][];
  hood?: [number, number][];
  path?: [number, number][];
  exit?: { p: [number, number]; d: [number, number] } | null;
  /** where the ride left the hood, and the pinch's medial way on from there (`pinchOn`) */
  ride?: { p: [number, number]; d: [number, number] };
  pinch?: [number, number][];
  /** the pinch looked for back from `end` toward `from` (radians round the axle), the ride's way `turn` */
  back?: { end: number; from: number; turn: number; found: number | null };
  /** the section the pinch is read on, as segments (x0, y0, x1, y1, …) */
  segs?: number[];
}

/** a disc's own fit is taken over its shaft's line within this angle, degrees */
const DISC_SHAFT_DEG = 25;

/**
 * ⚠️ A DISC TURNS ABOUT ITS SHAFT (2026-12-19, review). `fitRound` snaps a disc to a model axis it is
 * nearly as round about, and a disc is nearly as round about any axis near its own: an imported robot's
 * flywheel, on a turret turned in the file, was fitted square, so its hood's section was cut on the
 * slant and the bearings its hood turns on read well off its axle. The axle of the shaft it turns on
 * (`spinLine`, as the scene spins it) and the disc's own unsnapped moments' axle are tried too, within
 * `DISC_SHAFT_DEG` of the fit: the one it is roundest about (`roundness`) wins, the fit a tie.
 */
export function discAxle(parts: readonly MeshPart[], disc: number): { axis: V3; pivot: V3; radius: number } | null {
  const fit = fitRound(parts, [disc]);
  if (!fit) return null;
  const line = spinLine(parts, spinAxle(parts, disc).bodies, 'flywheel');
  const st = bodyStats(parts);
  // the candidates: the fit, its moments' own axle unsnapped, and the shaft's line; the one the disc is
  // roundest about wins, the fit a tie
  const near = Math.cos((DISC_SHAFT_DEG * Math.PI) / 180);
  const cands: V3[] = [];
  const mo = setMoments(st, [disc]);
  const { values, vectors } = eigenSym3(mo.cov);
  cands.push(values[0] - values[1] > values[1] - values[2] ? vectors[0] : vectors[2]);
  if (line) cands.push(norm(line.axis));
  let best = fit;
  let bestScore = roundness(parts, [disc], fit.axis);
  for (const c0 of cands) {
    const c = dot(c0, fit.axis) < 0 ? scale(c0, -1) : c0;
    if (dot(c, norm(fit.axis)) < near) continue;
    const sc = roundness(parts, [disc], c);
    if (!(sc < bestScore - DISC_ROUNDER)) continue;
    const f = fitRound(parts, [disc], c);
    if (!f) continue;
    best = f;
    bestScore = sc;
  }
  return best;
}

/** a disc is taken round about another axis than its fit when rounder about it by this (`roundness`) */
const DISC_ROUNDER = 0.01;

/** how far a part is from round about `axis`: as wide one way across it as the other, no corner past that */
export function roundness(parts: readonly MeshPart[], bodies: readonly number[], axis: V3): number {
  const e1 = norm(Math.abs(axis[2]) < 0.9 ? cross(axis, [0, 0, 1]) : cross(axis, [1, 0, 0]));
  const e2 = cross(axis, e1);
  const lo = [Infinity, Infinity];
  const hi = [-Infinity, -Infinity];
  const set = new Set(bodies);
  eachVertex(parts, set, (x, y, z) => {
    const u = x * e1[0] + y * e1[1] + z * e1[2];
    const v = x * e2[0] + y * e2[1] + z * e2[2];
    if (u < lo[0]) lo[0] = u;
    if (u > hi[0]) hi[0] = u;
    if (v < lo[1]) lo[1] = v;
    if (v > hi[1]) hi[1] = v;
  });
  let r = 0;
  eachVertex(parts, set, (x, y, z) => {
    const u = x * e1[0] + y * e1[1] + z * e1[2] - (lo[0] + hi[0]) / 2;
    const v = x * e2[0] + y * e2[1] + z * e2[2] - (lo[1] + hi[1]) / 2;
    r = Math.max(r, u * u + v * v);
  });
  const w1 = (hi[0] - lo[0]) / 2;
  const w2 = (hi[1] - lo[1]) / 2;
  const w = Math.max(w1, w2, 1e-9);
  return Math.abs(w1 - w2) / w + Math.max(0, Math.sqrt(r) / w - 1);
}

/** the shot a launcher's hood gives (`readShot`) */
export interface CadShot {
  /** the way the element leaves the hood, MODEL frame, unit, z up */
  dir: V3;
  /** degrees above level */
  elevDeg: number;
  /** the element's centre where it leaves the hood, MODEL frame */
  release: V3;
}

/**
 * THE SHOT, READ OFF THE HOOD (2026-10-04, owner: "Based on the flywheel, I think it should be able to
 * determine what type of shooter it is and where it is"). A flywheel throws an element along the
 * channel between it and its hood: material one element across off the wheel, less the squeeze
 * (`HOOD_GAP_LO`..`HOOD_GAP_HI` diameters). In a slice through the wheel's tread, square to its level
 * axle, the nearest material is found in `HOOD_BIN_DEG` bins round it; the longest run of bins at
 * the hood's distance is the hood, carried on past the squeeze while its surface runs on smoothly.
 * The element leaves at the run's HIGHER end, along the hood there, and that end must point up: a
 * hood is there to lift (the longest run that does; a turret's ring under the wheel is a flat run). goBILDA's BIOBUZZ bot: a straight sheet over the wheel, 1.9 in off it,
 * rising to the back at 35°. REV's DECODE bot: a hood wrapped one element out round the wheel's
 * underside, throwing forward over the top. Null when the axle is not level, the element size is
 * unknown, or no hood is found (AndyMark's bots, whose round part there is a gear).
 *
 * ⚠️ This is the shot every build stores. The ride along the hood below (`shotAndHood`, `rideHood`,
 * `pinchOn`) only picks the hood's bodies for `findHood`; it never writes a shot (2026-12-19, review:
 * four rounds of exit rules, none right on both the robots and the plain shapes).
 */
export function readShot(parts: readonly MeshPart[], disc: number, elementD: number): CadShot | null {
  if (!(elementD > 0)) return null;
  const fit = fitRound(parts, [disc]);
  if (!fit) return null;
  const a = norm(fit.axis);
  if (Math.abs(a[2]) > 0.3) return null;
  const c = fit.pivot;
  const R = fit.radius;
  const u = norm(cross(a, [0, 0, 1]));
  // the tread: the disc's own extent along the axle. Not its box: on an axle off the model's axes (a
  // turret turned in the file) the box takes the disc's diameter in, and the slab then held the wheel's
  // own pulleys and plates beside it, which hid the hood (2026-12-17, an imported robot)
  const st = bodyStats(parts);
  const tread = axleFits(parts, st, new Set([disc]), c, a).get(disc)!;
  const s0 = (tread.lo + tread.hi) / 2;
  const half = Math.max(0.15, (tread.hi - tread.lo) / 2);
  // the wheel and what turns with it are not the hood
  const skip = new Set(spinAxle(parts, disc).bodies);
  skip.add(disc);
  const N = Math.round(360 / HOOD_BIN_DEG);
  const rmin = new Float64Array(N).fill(Infinity);
  const rLo = R + 0.15;
  const rHi = R + HOOD_REACH * elementD;
  // only bodies whose box comes within reach of the wheel are walked
  const near = new Uint8Array(st.n.length);
  const reach = rHi + half + Math.abs(s0);
  for (const b of st.ids) {
    let ok = !skip.has(b);
    for (let k = 0; k < 3 && ok; k++) ok = st.min[3 * b + k] <= c[k] + reach && st.max[3 * b + k] >= c[k] - reach;
    if (ok) near[b] = 1;
  }
  const binOf = (pu: number, pv: number): number => {
    let th = Math.atan2(pv, pu);
    if (th < 0) th += 2 * Math.PI;
    return Math.min(N - 1, Math.floor((th * 180) / Math.PI / HOOD_BIN_DEG));
  };
  const put = (pu: number, pv: number): void => {
    const r = Math.hypot(pu, pv);
    if (r < rLo || r > rHi) return;
    const k = binOf(pu, pv);
    if (r < rmin[k]) rmin[k] = r;
  };
  // a triangle clipped to the tread's slab, as (s, u, v) corners
  const clipS = (poly: V3[], keep: (q: V3) => number): V3[] => {
    const out: V3[] = [];
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i];
      const q = poly[(i + 1) % poly.length];
      const dp = keep(p);
      const dq = keep(q);
      if (dp >= 0) out.push(p);
      if ((dp >= 0) !== (dq >= 0)) {
        const t = dp / (dp - dq);
        out.push([p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1]), p[2] + t * (q[2] - p[2])]);
      }
    }
    return out;
  };
  // (s, u, v) of a triangle's corners: s along the axle from the tread's middle
  const Q = new Float64Array(9);
  for (const p of parts) {
    const P = p.positions;
    const idx = p.indices;
    const n = idx ? idx.length : P.length / 3;
    const B = p.body;
    for (let t = 0; t + 2 < n; t += 3) {
      const i0 = idx ? idx[t] : t;
      if (B && !near[B[i0]]) continue;
      let sLo = Infinity;
      let sHi = -Infinity;
      let uLo = Infinity;
      let uHi = -Infinity;
      let vLo = Infinity;
      let vHi = -Infinity;
      for (let k = 0; k < 3; k++) {
        const v = k === 0 ? i0 : idx ? idx[t + k] : t + k;
        const dx = P[3 * v] - c[0];
        const dy = P[3 * v + 1] - c[1];
        const dz = P[3 * v + 2] - c[2];
        const s = dx * a[0] + dy * a[1] + dz * a[2] - s0;
        const w = dx * u[0] + dy * u[1] + dz * u[2];
        Q[3 * k] = s;
        Q[3 * k + 1] = w;
        Q[3 * k + 2] = dz;
        sLo = Math.min(sLo, s);
        sHi = Math.max(sHi, s);
        uLo = Math.min(uLo, w);
        uHi = Math.max(uHi, w);
        vLo = Math.min(vLo, dz);
        vHi = Math.max(vHi, dz);
      }
      if (sLo > half || sHi < -half || uLo > rHi || uHi < -rHi || vLo > rHi || vHi < -rHi) continue;
      const q: V3[] = [
        [Q[0], Q[1], Q[2]],
        [Q[3], Q[4], Q[5]],
        [Q[6], Q[7], Q[8]],
      ];
      const cl = sLo >= -half && sHi <= half ? q : clipS(clipS(q, (x) => half - x[0]), (x) => x[0] + half);
      for (let i = 0; i < cl.length; i++) {
        const A = cl[i];
        const B = cl[(i + 1) % cl.length];
        const len = Math.hypot(B[1] - A[1], B[2] - A[2]);
        const steps = Math.max(1, Math.ceil(len / HOOD_SAMPLE_IN));
        for (let k = 0; k < steps; k++) put(A[1] + ((B[1] - A[1]) * k) / steps, A[2] + ((B[2] - A[2]) * k) / steps);
      }
    }
  }
  const hood = (k: number): boolean => rmin[k] - R >= HOOD_GAP_LO * elementD && rmin[k] - R <= HOOD_GAP_HI * elementD;
  // the runs of hood bins round the circle, skipping short holes; from a bin that is not hood
  let start = -1;
  for (let k = 0; k < N; k++) if (!hood(k)) start = k;
  if (start < 0) return null; // hood all round: no ends to read
  const runs: [number, number][] = [];
  let run: [number, number] | null = null;
  let miss = 0;
  for (let i = 1; i <= N; i++) {
    const k = (start + i) % N;
    if (hood(k)) {
      run = run ? [run[0], start + i] : [start + i, start + i];
      miss = 0;
    } else if (run && ++miss > HOOD_HOLE_BINS) {
      runs.push(run);
      run = null;
      miss = 0;
    }
  }
  if (run) runs.push(run);
  const at = (i: number): number => rmin[((i % N) + N) % N];
  // the longest run whose exit rises: a turret's ring or a deck under the wheel is a run too, a flat one
  runs.sort((p, q) => q[1] - q[0] - (p[1] - p[0]) || p[0] - q[0]);
  for (const r of runs) {
    if ((r[1] - r[0] + 1) * HOOD_BIN_DEG < HOOD_MIN_DEG) break;
    const shot = shotOff(r);
    if (shot) return shot;
  }
  return null;
  function shotOff(best: [number, number]): CadShot | null {
  // past the squeeze: on while the surface runs on smoothly
  const extend = (i: number, step: 1 | -1, stop: number): number => {
    let last = i;
    for (let j = i + step, holes = 0; Math.abs(j - stop) > 0 && Math.abs(j - i) < N / 2; j += step) {
      const r = at(j);
      if (!Number.isFinite(r)) {
        if (++holes > HOOD_HOLE_BINS) break;
        continue;
      }
      if (Math.abs(r - at(last)) > HOOD_STEP_IN * (Math.abs(j - last))) break;
      last = j;
      holes = 0;
    }
    return last;
  };
  const e0 = extend(best[0], -1, best[1] - N);
  const e1 = extend(best[1], 1, best[0] + N);
  const pt = (i: number): [number, number] => {
    const th = (((((i % N) + N) % N) + 0.5) * HOOD_BIN_DEG * Math.PI) / 180;
    return [at(i) * Math.cos(th), at(i) * Math.sin(th)];
  };
  // the direction off an end: from a finite bin a few in, out to the end
  const outward = (end: number, inward: 1 | -1): [number, number] | null => {
    const span = Math.max(1, Math.min(5, Math.floor((e1 - e0) / 3)));
    for (let k = span; k >= 1; k--) {
      const j = end + inward * k;
      if (!Number.isFinite(at(j))) continue;
      const [x0, y0] = pt(j);
      const [x1, y1] = pt(end);
      const l = Math.hypot(x1 - x0, y1 - y0);
      if (l > 1e-6) return [(x1 - x0) / l, (y1 - y0) / l];
    }
    return null;
  };
  const ends = [
    { p: pt(e0), d: outward(e0, 1) },
    { p: pt(e1), d: outward(e1, -1) },
  ];
  const exit = ends[0].p[1] > ends[1].p[1] ? ends[0] : ends[1];
  if (!exit.d || exit.d[1] < HOOD_MIN_RISE) return null;
  // the element's centre: half a diameter off the hood, toward the wheel
  let nx = -exit.d[1];
  let ny = exit.d[0];
  if (nx * -exit.p[0] + ny * -exit.p[1] < 0) {
    nx = -nx;
    ny = -ny;
  }
  const ru = exit.p[0] + (nx * elementD) / 2;
  const rv = exit.p[1] + (ny * elementD) / 2;
  const release: V3 = add(add(c, scale(a, s0)), add(scale(u, ru), [0, 0, rv]));
  const dir = norm(add(scale(u, exit.d[0]), [0, 0, exit.d[1]]));
  return { dir, elevDeg: (Math.atan2(exit.d[1], Math.abs(exit.d[0])) * 180) / Math.PI, release };
  }
}

/**
 * THE HOOD'S BODIES (`findHood` only): the element ridden along the hood, and the nearest material round
 * the wheel over the run it rode, carried on to its ends. Its `shot` is this ride's own way out, used to
 * find the hood and nowhere else: a build stores `readShot`'s.
 */
export function shotAndHood(parts: readonly MeshPart[], disc: number, elementD: number, trace?: ShotTrace): { shot: CadShot; hood: number[] } | null {
  if (!(elementD > 0)) return null;
  const fit = discAxle(parts, disc);
  if (!fit) return null;
  const a = norm(fit.axis);
  if (Math.abs(a[2]) > 0.3) return null;
  const c = fit.pivot;
  const R = fit.radius;
  const u = norm(cross(a, [0, 0, 1]));
  // the tread: the disc's own extent along the axle. Not its box: on an axle off the model's axes (a
  // turret turned in the file) the box takes the disc's diameter in, and the slab then held the wheel's
  // own pulleys and plates beside it, which hid the hood (2026-12-17, an imported robot)
  const st = bodyStats(parts);
  const tread = axleFits(parts, st, new Set([disc]), c, a).get(disc)!;
  const s0 = (tread.lo + tread.hi) / 2;
  const half = Math.max(0.15, (tread.hi - tread.lo) / 2);
  // the wheel and what turns with it are not the hood
  const skip = new Set(spinAxle(parts, disc, fit).bodies);
  skip.add(disc);
  // ⚠️ NOR IS ANOTHER WHEEL BESIDE IT (2026-12-19, review): a second flywheel over the first, on an
  // axle of its own, spins; read as hood, it held the element 10° further round than the hood does
  const by = R + HOOD_REACH * elementD;
  for (const d of flywheelDiscs(parts, skip, (q) => Math.hypot(q[0] - c[0], q[1] - c[1], q[2] - c[2]) <= by)) {
    const line = discAxle(parts, d.b);
    if (!line || Math.abs(dot(norm(line.axis), a)) < WHEEL_PARALLEL) continue;
    for (const b of spinAxle(parts, d.b, line).bodies) skip.add(b);
  }
  const N = Math.round(360 / HOOD_BIN_DEG);
  const rmin = new Float64Array(N).fill(Infinity);
  const NF = Math.round(360 / HOOD_FINE_DEG);
  const fu = new Float64Array(NF).fill(NaN);
  const fv = new Float64Array(NF).fill(NaN);
  // the body the nearest material in each fine bin is
  const fb = new Int32Array(NF).fill(-1);
  let atBody = -1;
  const rLo = R + 0.15;
  const rHi = R + HOOD_REACH * elementD;
  // the element runs free out to this far, turned by what it meets (`pinchOn`)
  const rFree = R + PINCH_FREE * elementD;
  // only bodies whose box comes within reach of the wheel are walked
  const near = new Uint8Array(st.n.length);
  const reach = rFree + half + Math.abs(s0);
  for (const b of st.ids) {
    let ok = !skip.has(b);
    for (let k = 0; k < 3 && ok; k++) ok = st.min[3 * b + k] <= c[k] + reach && st.max[3 * b + k] >= c[k] - reach;
    if (ok) near[b] = 1;
  }
  const binOf = (pu: number, pv: number): number => {
    let th = Math.atan2(pv, pu);
    if (th < 0) th += 2 * Math.PI;
    return Math.min(N - 1, Math.floor((th * 180) / Math.PI / HOOD_BIN_DEG));
  };
  // the material's section on planes across the tread, as segments (u0, v0, u1, v1) and their bodies:
  // the pinch is read off these (`pinchOn`), on its middle three (`PINCH_PLANES`), and where they show
  // none, on its edges too (`PINCH_EDGE`): a hood narrower than the tread, at one side of it
  const segs: number[] = [];
  const segB: number[] = [];
  const edgeSegs: number[] = [];
  const edgeB: number[] = [];
  const W = tread.hi - tread.lo;
  const planes = [...PINCH_PLANES.flatMap((f) => (f ? [-f * W, f * W] : [0])), -PINCH_EDGE * W, PINCH_EDGE * W];
  const edgeFrom = planes.length - 2;
  const put = (pu: number, pv: number): void => {
    const r = Math.hypot(pu, pv);
    if (r < rLo || r > rHi) return;
    const k = binOf(pu, pv);
    if (r < rmin[k]) rmin[k] = r;
    let th = Math.atan2(pv, pu);
    if (th < 0) th += 2 * Math.PI;
    const f = Math.min(NF - 1, Math.floor((th * 180) / Math.PI / HOOD_FINE_DEG));
    if (!(Math.hypot(fu[f], fv[f]) <= r)) {
      fu[f] = pu;
      fv[f] = pv;
      fb[f] = atBody;
    }
  };
  // a triangle clipped to the tread's slab, as (s, u, v) corners
  const clipS = (poly: V3[], keep: (q: V3) => number): V3[] => {
    const out: V3[] = [];
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i];
      const q = poly[(i + 1) % poly.length];
      const dp = keep(p);
      const dq = keep(q);
      if (dp >= 0) out.push(p);
      if ((dp >= 0) !== (dq >= 0)) {
        const t = dp / (dp - dq);
        out.push([p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1]), p[2] + t * (q[2] - p[2])]);
      }
    }
    return out;
  };
  // (s, u, v) of a triangle's corners: s along the axle from the tread's middle
  const Q = new Float64Array(9);
  for (const p of parts) {
    const P = p.positions;
    const idx = p.indices;
    const n = idx ? idx.length : P.length / 3;
    const B = p.body;
    for (let t = 0; t + 2 < n; t += 3) {
      const i0 = idx ? idx[t] : t;
      if (B && !near[B[i0]]) continue;
      atBody = B ? B[i0] : -1;
      let sLo = Infinity;
      let sHi = -Infinity;
      let uLo = Infinity;
      let uHi = -Infinity;
      let vLo = Infinity;
      let vHi = -Infinity;
      for (let k = 0; k < 3; k++) {
        const v = k === 0 ? i0 : idx ? idx[t + k] : t + k;
        const dx = P[3 * v] - c[0];
        const dy = P[3 * v + 1] - c[1];
        const dz = P[3 * v + 2] - c[2];
        const s = dx * a[0] + dy * a[1] + dz * a[2] - s0;
        const w = dx * u[0] + dy * u[1] + dz * u[2];
        Q[3 * k] = s;
        Q[3 * k + 1] = w;
        Q[3 * k + 2] = dz;
        sLo = Math.min(sLo, s);
        sHi = Math.max(sHi, s);
        uLo = Math.min(uLo, w);
        uHi = Math.max(uHi, w);
        vLo = Math.min(vLo, dz);
        vHi = Math.max(vHi, dz);
      }
      if (uLo > rFree || uHi < -rFree || vLo > rFree || vHi < -rFree) continue;
      for (let pi = 0; pi < planes.length; pi++) {
        const pl = planes[pi];
        if (sLo > pl || sHi <= pl) continue;
        const into = pi < edgeFrom ? segs : edgeSegs;
        let m = 0;
        let x0 = 0;
        let y0 = 0;
        for (let k = 0; k < 3; k++) {
          const A = 3 * k;
          const B = 3 * ((k + 1) % 3);
          if (Q[A] <= pl === Q[B] <= pl) continue;
          const w = (Q[A] - pl) / (Q[A] - Q[B]);
          const x = Q[A + 1] + w * (Q[B + 1] - Q[A + 1]);
          const y = Q[A + 2] + w * (Q[B + 2] - Q[A + 2]);
          if (m++ === 0) {
            x0 = x;
            y0 = y;
          } else into.push(x0, y0, x, y);
        }
        if (m === 2) (pi < edgeFrom ? segB : edgeB).push(atBody);
      }
      if (sLo > half || sHi < -half || uLo > rHi || uHi < -rHi || vLo > rHi || vHi < -rHi) continue;
      const q: V3[] = [
        [Q[0], Q[1], Q[2]],
        [Q[3], Q[4], Q[5]],
        [Q[6], Q[7], Q[8]],
      ];
      const cl = sLo >= -half && sHi <= half ? q : clipS(clipS(q, (x) => half - x[0]), (x) => x[0] + half);
      for (let i = 0; i < cl.length; i++) {
        const A = cl[i];
        const B = cl[(i + 1) % cl.length];
        const len = Math.hypot(B[1] - A[1], B[2] - A[2]);
        const steps = Math.max(1, Math.ceil(len / HOOD_SAMPLE_IN));
        for (let k = 0; k < steps; k++) put(A[1] + ((B[1] - A[1]) * k) / steps, A[2] + ((B[2] - A[2]) * k) / steps);
      }
    }
  }
  const hood = (k: number): boolean => rmin[k] - R >= HOOD_GAP_LO * elementD && rmin[k] - R <= HOOD_GAP_HI * elementD;
  // the runs of hood bins round the circle, skipping short holes; from a bin that is not hood
  let start = -1;
  for (let k = 0; k < N; k++) if (!hood(k)) start = k;
  if (start < 0) return null; // hood all round: no ends to read
  const runs: [number, number][] = [];
  let run: [number, number] | null = null;
  let miss = 0;
  for (let i = 1; i <= N; i++) {
    const k = (start + i) % N;
    if (hood(k)) {
      run = run ? [run[0], start + i] : [start + i, start + i];
      miss = 0;
    } else if (run && ++miss > HOOD_HOLE_BINS) {
      runs.push(run);
      run = null;
      miss = 0;
    }
  }
  if (run) runs.push(run);
  const at = (i: number): number => rmin[((i % N) + N) % N];
  // the longest run whose exit rises: a turret's ring or a deck under the wheel is a run too, a flat one
  runs.sort((p, q) => q[1] - q[0] - (p[1] - p[0]) || p[0] - q[0]);
  for (const r of runs) {
    if ((r[1] - r[0] + 1) * HOOD_BIN_DEG < HOOD_MIN_DEG) break;
    const shot = shotOff(r);
    if (shot) return shot;
  }
  return null;
  /**
   * ⚠️ THE ELEMENT IS DRIVEN ON WHILE THE WHEEL STILL PINCHES IT (2026-12-19, review). Where the ride
   * leaves the hood (`rideHood`), the hood may flare off while the gap to the rim still holds the element
   * (its centre `t` off the rim with material within `t`, the medial curve, and 2t no more than its
   * diameter): the wheel drives it on round. It leaves at the last place that holds toward the exit, along
   * the medial curve there, then runs free, turned only where the hood would cut into it. An imported
   * robot's hood flared before the pinch let go and read the shot low. Null where no pinch holds at or
   * back of the ride's exit, or where all of it past there is the element rolled over the edge the ride
   * left the hood at (a hood ending 50° up read 53°).
   */
  function pinchOn(at0: { p: [number, number]; d: [number, number] }, turn: 1 | -1, from: number, segs: readonly number[], segB: readonly number[]): { p: [number, number]; d: [number, number]; touch: [number, number][]; bodies: number[] } | null {
    const G = 0.25;
    const grid = new Map<number, number[]>();
    const gk = (i: number, j: number): number => (i + 4096) * 8192 + (j + 4096);
    for (let k = 0; k < segs.length; k += 4) {
      for (let i = Math.floor(Math.min(segs[k], segs[k + 2]) / G); i <= Math.floor(Math.max(segs[k], segs[k + 2]) / G); i++)
        for (let j = Math.floor(Math.min(segs[k + 1], segs[k + 3]) / G); j <= Math.floor(Math.max(segs[k + 1], segs[k + 3]) / G); j++) {
          const l = grid.get(gk(i, j));
          if (l) l.push(k);
          else grid.set(gk(i, j), [k]);
        }
    }
    let nx = 0;
    let ny = 0;
    /** the distance from (x, y) to the nearest material within about `lim` (else Infinity); (nx, ny) is it */
    const dist = (x: number, y: number, lim: number, hit?: Set<number>): number => {
      let best = Infinity;
      const g = Math.ceil(lim / G) + 1;
      const ci = Math.floor(x / G);
      const cj = Math.floor(y / G);
      for (let i = ci - g; i <= ci + g; i++)
        for (let j = cj - g; j <= cj + g; j++)
          for (const k of grid.get(gk(i, j)) ?? []) {
            const ax = segs[k];
            const ay = segs[k + 1];
            const dx = segs[k + 2] - ax;
            const dy = segs[k + 3] - ay;
            const l2 = dx * dx + dy * dy;
            const w = l2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2)) : 0;
            const dd = Math.hypot(x - ax - w * dx, y - ay - w * dy);
            if (hit && dd <= lim && segB[k / 4] >= 0) hit.add(segB[k / 4]);
            if (dd < best) {
              best = dd;
              nx = ax + w * dx;
              ny = ay + w * dy;
            }
          }
      return best;
    };
    /** the medial curve at `phi`: how far off the rim the element's centre is when material is as near */
    const tAt = (phi: number): number => {
      const cx = Math.cos(phi);
      const cy = Math.sin(phi);
      let prev = 0;
      let hit = NaN;
      for (let t = PINCH_STEP_IN; t <= 0.75 * elementD; t += PINCH_STEP_IN) {
        if (dist((R + t) * cx, (R + t) * cy, t) <= t) {
          hit = t;
          break;
        }
        prev = t;
      }
      if (!Number.isFinite(hit)) return NaN;
      let lo = prev;
      let hi = hit;
      for (let n = 0; n < 16; n++) {
        const m = (lo + hi) / 2;
        if (dist((R + m) * cx, (R + m) * cy, m) <= m) hi = m;
        else lo = m;
      }
      return hi;
    };
    const held = (t: number): boolean => t >= PINCH_MIN * elementD && t <= elementD / 2;
    const dPhi = (PINCH_DEG * Math.PI) / 180;
    // from where the ride left the hood: back to the pinch, no further back than where the ride set off,
    // then on while it holds. ⚠️ A pinch shorter than `PINCH_RUN_DEG` is a part standing in the way,
    // not one the element is driven along: it is passed over, back to the next
    const end = Math.atan2(at0.p[1], at0.p[0]);
    let backBy = (end - from) * turn;
    backBy = ((backBy % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
    const runMin = Math.round(PINCH_RUN_DEG / PINCH_DEG);
    const pos = (h: { phi: number; t: number }): [number, number] => [(R + h.t) * Math.cos(h.phi), (R + h.t) * Math.sin(h.phi)];
    /** the hood where the element's centre is `h`: the material nearest it */
    const foot = (h: { phi: number; t: number }): [number, number] => {
      dist(...pos(h), h.t + PINCH_STEP_IN);
      return [nx, ny];
    };
    let way: { phi: number; t: number }[] = [];
    for (let n = 0; n * dPhi <= backBy; ) {
      const phi0 = end - turn * n * dPhi;
      const t0 = tAt(phi0);
      if (!held(t0)) {
        n++;
        continue;
      }
      const back: { phi: number; t: number }[] = [];
      for (let k = 1; k * dPhi < 2 * Math.PI; k++) {
        const q = phi0 - turn * k * dPhi;
        const tq = tAt(q);
        if (!held(tq)) break;
        back.unshift({ phi: q, t: tq });
      }
      const on: { phi: number; t: number }[] = [{ phi: phi0, t: t0 }];
      for (let k = 1; k * dPhi < Math.PI; k++) {
        const q = phi0 + turn * k * dPhi;
        const tq = tAt(q);
        if (!held(tq)) break;
        on.push({ phi: q, t: tq });
      }
      if (back.length + on.length > runMin) {
        way = [...back, ...on];
        break;
      }
      n += back.length + 1;
    }
    // ⚠️ WHERE THE HOOD'S NEAREST POINT STANDS STILL, THE ELEMENT ROLLS OVER AN EDGE (2026-12-19, review).
    // Along a hood that curves round the element its nearest point moves on as the element does; it stands
    // still only on an edge turning away. The pinch holds on past an edge the hood ends at (the edge is
    // within the element's reach): the way ends where that point last moved. Past an edge to a tail of the
    // same hood the point moves off it again, and the way goes on; where, past the ride's exit, it JUMPS
    // from the edge to material further on, that is a part the element never reaches (a plate past a
    // hood's end read 13° low), and the way ends before it
    if (way.length > 1) {
      const feet = way.map(foot);
      const cs = way.map(pos);
      const step = (k: number): number => Math.hypot(feet[k][0] - feet[k - 1][0], feet[k][1] - feet[k - 1][1]);
      // over an edge (sharp or rounded) the hood's nearest point moves much less than the element's centre;
      // along a flat or concave hood, as far or further
      const rolls = (k: number): boolean => step(k) < PINCH_ROLL * Math.hypot(cs[k][0] - cs[k - 1][0], cs[k][1] - cs[k - 1][1]);
      const past = (phi: number): boolean => {
        const x = (((phi - end) * turn) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI);
        return x > 0 && x < Math.PI;
      };
      let last = way.length - 1;
      for (let k = 1; k < way.length; k++) {
        if (past(way[k].phi) && step(k) > PINCH_JUMP * elementD) {
          last = k - 1;
          break;
        }
      }
      while (last > 0 && rolls(last)) last--;
      way = way.slice(0, last + 1);
    }
    if (trace) trace.back = { end, from, turn, found: way.length ? way[way.length - 1].phi : null };
    if (trace) trace.segs = [...segs];
    if (way.length <= PINCH_TANGENT_STEPS) return null;
    if (trace) trace.pinch = way.map(pos);
    // ⚠️ THE ELEMENT LEAVES ALONG THE HOOD (2026-12-19, review), not along the medial curve: past where the
    // hood stops following the wheel, the medial curve bends toward the wheel (a straight run-out read 15°
    // low). The medial curve's way halves the angle between the wheel's way and the hood's, so the hood's is
    // the wheel's turned by twice the medial curve's turn from it: read off the medial curve over the last
    // `PINCH_TANGENT_STEPS` (smooth, where the hood's own nearest points jump across holes and the planes it
    // is read on), and the wheel's there. It sets off half an element in from the hood, square to it
    const tail = way.slice(-PINCH_TANGENT_STEPS - 1);
    if (tail.length < 3) return null;
    // the medial curve's turn from the wheel's way over each half of that stretch, carried on to its end
    const turnOver = (i: number, j: number): number => {
      const pa = pos(tail[i]);
      const pb = pos(tail[j]);
      let span = tail[j].phi - tail[i].phi;
      span -= 2 * Math.PI * Math.round(span / (2 * Math.PI));
      const w = tail[i].phi + span / 2 + (turn * Math.PI) / 2;
      let x = Math.atan2(pb[1] - pa[1], pb[0] - pa[0]) - w;
      x -= 2 * Math.PI * Math.round(x / (2 * Math.PI));
      return x;
    };
    const half = Math.floor((tail.length - 1) / 2);
    const dA = turnOver(0, half);
    const dB = turnOver(half, tail.length - 1);
    const dm = dB + (dB - dA) / 2;
    // ...turned so from the wheel's way where it lets go
    const wEnd = tail[tail.length - 1].phi + (turn * Math.PI) / 2;
    let d: [number, number] = [Math.cos(wEnd + 2 * dm), Math.sin(wEnd + 2 * dm)];
    const h1 = foot(tail[tail.length - 1]);
    const nIn: [number, number] = -d[1] * -h1[0] + d[0] * -h1[1] >= 0 ? [-d[1], d[0]] : [d[1], -d[0]];
    const p1: [number, number] = [h1[0] + (nIn[0] * elementD) / 2, h1[1] + (nIn[1] * elementD) / 2];
    const bodies = new Set<number>();
    const touch: [number, number][] = [];
    for (const h of way) dist(...pos(h), h.t + HOOD_TOUCH_IN, bodies);
    // free: straight on, turned where the hood would cut into it (as squeezed as where it let go)
    const ballR = elementD / 2;
    let p = p1;
    let last = { p: p1, d };
    for (let n = 0; n < 100000; n++) {
      let q: [number, number] = [p[0] + d[0] * HOOD_RIDE_STEP, p[1] + d[1] * HOOD_RIDE_STEP];
      if (Math.hypot(q[0], q[1]) > rFree) break;
      const dd = dist(q[0], q[1], ballR);
      if (dd < ballR - 1e-4) {
        const k = ballR / Math.max(dd, 1e-9);
        q = [nx + (q[0] - nx) * k, ny + (q[1] - ny) * k];
        const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
        if (l > 1e-9) d = [(q[0] - p[0]) / l, (q[1] - p[1]) / l];
        last = { p: q, d };
        touch.push(q);
        dist(q[0], q[1], ballR + HOOD_TOUCH_IN, bodies);
      } else if (dd < ballR + HOOD_RIDE_STEP / 4) {
        // running along the hood it touches without being turned: it leaves at the last of it
        last = { p: q, d };
        touch.push(q);
      }
      p = q;
    }
    for (const b of skip) bodies.delete(b);
    return { p: last.p, d: last.d, touch, bodies: [...bodies] };
  }
  function shotOff(best: [number, number]): { shot: CadShot; hood: number[] } | null {
  // past the squeeze: on while the surface runs on smoothly
  const extend = (i: number, step: 1 | -1, stop: number): number => {
    let last = i;
    for (let j = i + step, holes = 0; Math.abs(j - stop) > 0 && Math.abs(j - i) < N / 2; j += step) {
      const r = at(j);
      if (!Number.isFinite(r)) {
        if (++holes > HOOD_HOLE_BINS) break;
        continue;
      }
      if (Math.abs(r - at(last)) > HOOD_STEP_IN * (Math.abs(j - last))) break;
      last = j;
      holes = 0;
    }
    return last;
  };
  const e0 = extend(best[0], -1, best[1] - N);
  const e1 = extend(best[1], 1, best[0] + N);
  const pt = (i: number): [number, number] => {
    const th = (((((i % N) + N) % N) + 0.5) * HOOD_BIN_DEG * Math.PI) / 180;
    return [at(i) * Math.cos(th), at(i) * Math.sin(th)];
  };
  // ⚠️ THE ELEMENT LEAVES WHERE THE HOOD STOPS TURNING IT, along its path THERE (2026-12-18). The run
  // carried on past the squeeze (`extend`) only says which end is the exit, the higher one. The way out
  // is ridden (`rideHood`) along it: read as a chord out to the carried-on end, a hood
  // that flares at its tail, or a bolt past it, turned the shot by 20° and more on imported robots.
  const hiEnd = pt(e0)[1] > pt(e1)[1];
  const turn: 1 | -1 = hiEnd ? -1 : 1;
  // set off one element's length back from the run's exit end, along the hood there (no further back
  // than its middle: the far end may be where it meets the deck or a plate)
  const binRad = (HOOD_BIN_DEG * Math.PI) / 180;
  const ball = elementD / (R + elementD / 2);
  const exitEnd = hiEnd ? best[0] : best[1];
  const back = Math.min(ball / binRad, (best[1] - best[0]) / 2);
  const entry = exitEnd - turn * back;
  const exitBin = hiEnd ? e0 : e1;
  // the hood itself climbs where it ends: a deck under the wheel, ridden round the rim, would read rising
  const inward = turn === 1 ? -1 : 1;
  let rises = false;
  for (let k = Math.max(1, Math.min(5, Math.floor((e1 - e0) / 3))); k >= 1 && !rises; k--) {
    if (!Number.isFinite(at(exitBin + inward * k))) continue;
    const [x0, y0] = pt(exitBin + inward * k);
    const [x1, y1] = pt(exitBin);
    const l = Math.hypot(x1 - x0, y1 - y0);
    if (l > 1e-6) rises = (y1 - y0) / l >= HOOD_MIN_RISE;
    else continue;
    break;
  }
  if (!rises) return null;
  const from = ((((entry % N) + N) % N) + 0.5) * binRad;
  const span = Math.abs(exitBin - entry) * binRad + ball;
  // the hood is the run carried on to its ends: what stands past them (another wheel, a plate across the
  // way out) is not ridden
  const per = HOOD_BIN_DEG / HOOD_FINE_DEG;
  const hu = new Float64Array(fu.length).fill(NaN);
  const hv = new Float64Array(fv.length).fill(NaN);
  for (let i = Math.min(e0, e1) * per; i < (Math.max(e0, e1) + 1) * per; i++) {
    const k = ((i % fu.length) + fu.length) % fu.length;
    hu[k] = fu[k];
    hv[k] = fv[k];
  }
  const path: [number, number][] | undefined = trace ? [] : undefined;
  const touch: [number, number][] = [];
  const ride = rideHood(hu, hv, R, elementD, from, turn, span, path, touch);
  if (trace) {
    trace.R = R;
    trace.hood = [];
    for (let k = 0; k < hu.length; k++) if (Number.isFinite(hu[k])) trace.hood.push([hu[k], hv[k]]);
    trace.near = [];
    for (let k = 0; k < fu.length; k++) if (Number.isFinite(fu[k])) trace.near.push([fu[k], fv[k]]);
    trace.path = path!;
    trace.exit = ride;
  }
  if (!ride) return null;
  if (trace) trace.ride = { p: [...ride.p], d: [...ride.d] };
  let pinch = pinchOn(ride, turn, from, segs, segB);
  if (!pinch && edgeSegs.length) pinch = pinchOn(ride, turn, from, [...segs, ...edgeSegs], [...segB, ...edgeB]);
  if (pinch) {
    ride.p = pinch.p;
    ride.d = pinch.d;
    for (const t of pinch.touch) touch.push(t);
    if (trace) trace.exit = ride;
  }
  if (ride.d[1] < HOOD_MIN_RISE) return null;
  // the hood's bodies: what the element touched on its ride (material within its radius of where it was
  // turned or ran along), not all the material round the run (a plate under the wheel, a frame rail)
  const hood = new Set<number>();
  const b2 = (elementD / 2 + HOOD_TOUCH_IN) ** 2;
  for (let k = 0; k < hu.length; k++) {
    if (fb[k] < 0 || !Number.isFinite(hu[k])) continue;
    if (touch.some((t) => (t[0] - hu[k]) ** 2 + (t[1] - hv[k]) ** 2 <= b2)) hood.add(fb[k]);
  }
  if (pinch) for (const b of pinch.bodies) hood.add(b);
  for (const b of skip) hood.delete(b);
  // the element's centre where it leaves, and its way
  const ru = ride.p[0];
  const rv = ride.p[1];
  const release: V3 = add(add(c, scale(a, s0)), add(scale(u, ru), [0, 0, rv]));
  const dir = norm(add(scale(u, ride.d[0]), [0, 0, ride.d[1]]));
  return { shot: { dir, elevDeg: (Math.atan2(ride.d[1], Math.abs(ride.d[0])) * 180) / Math.PI, release }, hood: [...hood].sort((x, y) => x - y) };
  }
}

/** what the model shows it is built with (`readBuild`) */
export interface CadBuild {
  /**
   * the edge with the most intake rollers, whether one of them stands upright (side rollers), and
   * whether there is a ramp: one the file shows deployed past them (`findOverhang` at that edge, down to
   * the floor), or an arm it shows tucked in that swings on one roller's shaft carrying another
   * (`findIntakeArm`)
   */
  intake: { edge: 'front' | 'back' | 'left' | 'right'; upright: boolean; ramp?: boolean; rampEdge?: 'front' | 'back' | 'left' | 'right'; both?: boolean } | null;
  /**
   * each edge's rollers, as the span along that edge they cover (MODEL frame: y for the front and
   * back, x for the sides), where it has any. `intake.both`: the edge opposite the intake's has an
   * intake roller too (at least `EDGE_ROLLER_SPAN` of the robot along it, as the intake's is), so the
   * robot takes in at both ends (owner, 2026-11-06: "There are also two intakes: front and back")
   */
  spans?: Partial<Record<'front' | 'back' | 'left' | 'right', [number, number]>>;
  /** each edge's score in that search: its roller groups, and half a point more at the edge a part the
   *  file shows deployed sticks out of (`intake` is the best one; the others say how clear it is) */
  edges?: Record<'front' | 'back' | 'left' | 'right', number>;
  /**
   * the launcher's largest flywheel (its centre, MODEL frame), whether a turret ring is under it and
   * where that ring's axis is (MODEL frame, at the ring), and the shot its hood gives (`readShot`)
   */
  launcher: { at: V3; turret: boolean; axis?: V3; shot?: CadShot; second?: CadTurret } | null;
  /** the box tubes (`findBoxTubes`): the outer tubes' base, between them (MODEL frame), and how many */
  lift?: { base: V3; count: number } | null;
  /** the model's footprint box, MODEL frame: x0, y0, x1, y1 */
  box?: [number, number, number, number];
}

// ---- box tubes: telescoping slides ----------------------------------------------------------------

/** a box tube's stage is at least this long, inches */
const TUBE_MIN_LEN_IN = 6;
/** ...and no wider across than this, inches */
const TUBE_MAX_ACROSS_IN = 2.5;
/** ...and at least this many times as long as it is wide */
const TUBE_SLENDER = 4;
/** a stage's two sides across agree within this ratio (a square or round tube) */
const TUBE_SQUARE = 0.75;
/** a stage nests in the one round it: centres within this across, inches */
const TUBE_NEST_OFF_IN = 0.25;
/** ...each stage at least this much narrower than the last, inches, and no less than this share of
 *  it (a shaft in a tube is not a stage) */
const TUBE_NEST_STEP_IN = 0.15;
const TUBE_NEST_SHARE = 0.5;
/** ...and the two overlapping along the axis by at least this, inches */
const TUBE_NEST_OVERLAP_IN = 2;
/** a body inside a stage's box, grown by this, rides on it, inches */
const TUBE_RIDE_PAD_IN = 0.25;
/** ...and the box reaches this far past the stage's base end: its bottom insert stands below the tube
 *  (Offset's middle and final inserts, 2026-10-04; the final one stands 0.600 in below, so 0.6 left it
 *  to the middle stage by a rounding, 2026-11-07), inches */
const TUBE_BASE_END_IN = 0.65;

/** one telescoping slide (`findBoxTubes`) */
export interface BoxTube {
  /** the model axis it runs along: 0 x, 1 y, 2 z */
  k: 0 | 1 | 2;
  /** the bodies of each stage, the fixed outer one first */
  stages: number[][];
  /** each stage's tube body, outer first */
  tubes: number[];
  /** the outer tube's base: the middle of its end nearer the floor (or, level, its inner end), MODEL frame */
  base: V3;
  /** how far each moving stage slides out of the one round it, inches (stage 1 first) */
  travel: number[];
}

/**
 * THE BOX TUBES: telescoping slides (2026-10-04, owner on Offset Robotics' concept robot: "boxtubes
 * (plural)" were not detected). A stage is a long, slender body, square or round across
 * (`TUBE_*`); stages NEST: each inside the one round it (centres together across, narrower by a step
 * but not a shaft's worth), both running along the same model axis and overlapping along it. A run
 * of two or more is a slide; its widest stage is fixed, the rest slide. Every other body whose box
 * lies inside a stage's (grown by `TUBE_RIDE_PAD_IN`, and `TUBE_BASE_END_IN` past its base end) rides on
 * the innermost such stage. Offset's
 * robot: two upright slides at its back corners, outer 1.57 in, middle 1.18, final 0.79 across.
 * Bodies in `taken` are left out.
 */
export function findBoxTubes(parts: readonly MeshPart[], taken: ReadonlySet<number>): BoxTube[] {
  const st = bodyStats(parts);
  const lo = (b: number, k: number): number => st.min[3 * b + k];
  const hi = (b: number, k: number): number => st.max[3 * b + k];
  const tubes: { b: number; k: 0 | 1 | 2; across: number; c: [number, number] }[] = [];
  for (const b of st.ids) {
    if (taken.has(b)) continue;
    const ext = [0, 1, 2].map((k) => hi(b, k) - lo(b, k));
    const k = ext.indexOf(Math.max(...ext)) as 0 | 1 | 2;
    const [i, j] = ([0, 1, 2] as const).filter((x) => x !== k);
    const a = Math.max(ext[i], ext[j]);
    if (ext[k] < TUBE_MIN_LEN_IN || a > TUBE_MAX_ACROSS_IN || ext[k] < TUBE_SLENDER * a || Math.min(ext[i], ext[j]) < TUBE_SQUARE * a) continue;
    tubes.push({ b, k, across: a, c: [(lo(b, i) + hi(b, i)) / 2, (lo(b, j) + hi(b, j)) / 2] });
  }
  // the widest first: each tube joins the nest of the narrowest tube it fits in
  tubes.sort((p, q) => q.across - p.across || p.b - q.b);
  const nests: (typeof tubes)[] = [];
  for (const t of tubes) {
    const home = nests.find((n) => {
      const o = n[n.length - 1];
      if (o.k !== t.k) return false;
      if (Math.hypot(o.c[0] - t.c[0], o.c[1] - t.c[1]) > TUBE_NEST_OFF_IN) return false;
      if (o.across - t.across < TUBE_NEST_STEP_IN || t.across < TUBE_NEST_SHARE * o.across) return false;
      return Math.min(hi(o.b, t.k), hi(t.b, t.k)) - Math.max(lo(o.b, t.k), lo(t.b, t.k)) >= TUBE_NEST_OVERLAP_IN;
    });
    if (home) home.push(t);
    else nests.push([t]);
  }
  const out: BoxTube[] = [];
  const all = nests.filter((n) => n.length >= 2);
  const inTube = new Set(all.flatMap((n) => n.map((t) => t.b)));
  const inside = (b: number, s: number, along: number): boolean => {
    for (let k = 0; k < 3; k++) if (lo(b, k) < lo(s, k) - (k === along ? TUBE_BASE_END_IN : TUBE_RIDE_PAD_IN) || hi(b, k) > hi(s, k) + TUBE_RIDE_PAD_IN) return false;
    return true;
  };
  const owned = new Set<number>();
  for (const n of all) {
    const k = n[0].k;
    const stages: number[][] = n.map((t) => [t.b]);
    for (const b of st.ids) {
      if (taken.has(b) || inTube.has(b) || owned.has(b)) continue;
      // the innermost stage whose box holds it
      for (let s = n.length - 1; s >= 0; s--) {
        if (!inside(b, n[s].b, s > 0 ? k : -1)) continue;
        stages[s].push(b);
        owned.add(b);
        break;
      }
    }
    for (const s of stages) s.sort((a, b) => a - b);
    const outer = n[0].b;
    const [i, j] = ([0, 1, 2] as const).filter((x) => x !== k);
    const base: V3 = [0, 0, 0];
    base[i] = (lo(outer, i) + hi(outer, i)) / 2;
    base[j] = (lo(outer, j) + hi(outer, j)) / 2;
    base[k] = lo(outer, k);
    // each moving stage slides out of the one round it by its own length less what stays inside
    const travel = n.slice(1).map((t, s) => Math.max(0, Math.min(hi(t.b, k) - lo(t.b, k), hi(n[s].b, k) - lo(n[s].b, k)) - TUBE_NEST_OVERLAP_IN));
    out.push({ k, stages, tubes: n.map((t) => t.b), base, travel });
  }
  return out;
}

/**
 * A box tube's moving stages as slide groups, numbered from `first` (their index in the setup's
 * motion): each driven by placing (`place`) along the tube's axis, the first stage of the first tube
 * leading and every other stage following it, a stage `s` out by `s` times as far (a cascade: every
 * stage slides its own travel out of the last). The fixed outer stages are not moving parts.
 */
export function boxTubeGroups(tubes: readonly BoxTube[], first: number): MotionGroup[] {
  const out: MotionGroup[] = [];
  if (!tubes.length) return out;
  const lead = first;
  for (const t of tubes) {
    for (let s = 1; s < t.stages.length; s++) {
      const g: MotionGroup = { role: 'slide', bodies: t.stages[s], axis: 'part', axisBody: t.tubes[s], found: true };
      if (out.length === 0) {
        g.drive = 'place';
        g.amount = Math.round(Math.min(...t.travel) * 4) / 4;
      } else g.follows = { group: lead, ratio: s };
      out.push(g);
    }
  }
  return out;
}

/**
 * THE LAUNCHER `readBuild` reads, alone: the largest flywheel disc centred above `LAUNCHER_MIN_Z_IN` that
 * is not a motor's part, whether a turret ring is under it, and its hood's shot. The moving-part search
 * asks only this, and used to read the whole build for it (the rollers on every edge, the box tubes, an
 * intake arm), on the page's thread (2026-11-08). `used`: bodies already taken.
 */
export function readLauncher(parts: readonly MeshPart[], used: ReadonlySet<number>, elementD = 0): CadBuild['launcher'] {
  const discs = flywheelDiscs(parts, used, (c) => c[2] >= LAUNCHER_MIN_Z_IN).sort((a, b) => seedSize(b.r) - seedSize(a.r) || a.b - b.b);
  // ⚠️ A DISC ON A TURRET IS THE LAUNCHER'S, WHATEVER ITS SIZE (2026-12-16). An imported robot's transfer
  // wheels under its turret were larger than the flywheel on top of it, so the launcher was read at the
  // transfer, with no turret. The largest disc standing over a turret's ring wins; with none, the largest.
  // ⚠️ AND OF THE DISCS ON A TURRET, ONE THROWN ALONG A HOOD WINS (2026-12-17). An imported robot's turret
  // carried a larger round part across the flywheel's axle, over one of the frame's turret gears, and it
  // was read as the launcher: the turret's ring became that gear and the flywheel that part. A
  // launcher's wheel has a hood to throw along (`readShot`); with none that has one, the first on a turret
  type Pick = { d: (typeof discs)[number]; turret: ReturnType<typeof findTurret>; shot: CadShot | null };
  let pick: Pick | null = null;
  let onTurret: Pick | null = null;
  for (const d of discs) {
    if (spinAxle(parts, d.b).motor) continue;
    const turret = findTurret(parts, d.c, used, false);
    pick ??= { d, turret, shot: null };
    if (!turret) continue;
    const shot = readShot(parts, d.b, elementD);
    onTurret ??= { d, turret, shot };
    if (shot) {
      onTurret = { d, turret, shot };
      break;
    }
  }
  if (onTurret) pick = onTurret;
  if (!pick) return null;
  const { d } = pick;
  let { turret } = pick;
  const shot = pick.shot ?? readShot(parts, d.b, elementD);
  // no ring under it: a driven ring over its exit (`ringOverExit`)
  if (!turret && shot) turret = findTurret(parts, d.c, used, false, shot.release, elementD);
  // ⚠️ A SECOND TURRET (2026-12-20, an imported robot): another disc with its own hood over a ring of its
  // own. Not the first ring (its centre clear of it by both radii, so two gears meshed to turn one turret
  // are one), not over it, and not standing on the first turret (one turret carrying two launchers is one
  // turret). A double turret is all a build holds: a third is left on the frame. Not asked: that the ring is
  // driven (`ringDriven`): a turret can be turned by a drive that test does not read, so a fixed launcher over
  // a round plate still reads as a turret, as the first ring always has.
  let second: CadTurret | undefined;
  if (turret) {
    const r1 = turret.ring;
    // what the first turret carries (`findTurret`, the moving-part search's own read)
    let first: Set<number> | null = null;
    const onFirst = (b: number): boolean => (first ??= new Set(findTurret(parts, d.c, used, true, shot?.release, elementD)?.group.bodies ?? [])).has(b);
    // (on the robot: not among the parts drawn apart from it, a spare turret beside it among them)
    let apart: Set<number> | null = null;
    const loose = (b: number): boolean => (apart ??= new Set(floatsAndStrays(parts).floating.flatMap((g) => g.bodies))).has(b);
    // (the cheap tests first: a disc's motor is read last)
    for (const d2 of discs) {
      if (d2.b === d.b || Math.hypot(d2.c[0] - r1.c[0], d2.c[1] - r1.c[1]) <= r1.r) continue;
      // (the ring alone: what rides it is the moving-part search's)
      const r2 = turretRing(parts, d2.c, used);
      if (!r2 || Math.hypot(r2.c[0] - r1.c[0], r2.c[1] - r1.c[1]) <= r1.r + r2.r + TWIN_RING_CLEAR_IN) continue;
      if (spinAxle(parts, d2.b).motor || onFirst(r2.b) || onFirst(d2.b)) continue;
      const s2 = readShot(parts, d2.b, elementD);
      if (!s2 || loose(d2.b) || loose(r2.b)) continue;
      second = { at: d2.c, axis: r2.c, shot: s2 };
      break;
    }
  }
  return { at: d.c, turret: !!turret, ...(turret ? { axis: turret.ring.c } : {}), ...(shot ? { shot } : {}), ...(second ? { second } : {}) };
}

/** a second turret's ring stands clear of the first by both radii and this, inches (two meshed gears do not) */
const TWIN_RING_CLEAR_IN = 0.5;

/** a second turreted launcher (`readLauncher`): its largest flywheel, its ring's centre, its shot */
export interface CadTurret {
  at: V3;
  axis: V3;
  shot: CadShot;
}

/** an intake's mouth spans the parts of its rollers at least this share of their radius from the axle */
const SPAN_ROLLER_SHARE = 0.5;

/**
 * WHAT THE MODEL IS BUILT WITH, read before anything is placed (2026-10-04, owner on goBILDA's BIOBUZZ
 * mecanum bot: "side rollers are not selected by default, single static shooter is not selected by
 * default, offset boxtube is selected even though I dont have it"). An import started from the
 * player's current robot, so its mechanisms, and the placements every finder searches from, were
 * that robot's. Here the rollers are looked for along all four edges (`findRollerGroups`, wheels in
 * `taken` left out) and the edge with the most is the intake's; one standing upright makes them side
 * rollers. The launcher is the largest flywheel disc (`flywheelDiscs`) centred above
 * `LAUNCHER_MIN_Z_IN` that is not a motor's part, a turret is a ring under it (`findTurretGroup`), and
 * the shot is read off its hood (`readShot`, given the element's diameter, `elementD`). Null where
 * nothing is there.
 */
export function readBuild(parts: readonly MeshPart[], taken: ReadonlySet<number>, elementD = 0, opts: { solids?: readonly (readonly number[])[]; keep?: ReadonlySet<number>; wheelAxles?: ReadonlySet<number> } = {}): CadBuild {
  const used = new Set(taken);
  let intake: CadBuild['intake'] = null;
  let most = 0;
  // a part the file shows deployed is not where the edges are, and the edge it sticks out of wins a tie
  const over = findOverhang(parts, used, 18, [], opts);
  const outside = new Set(over?.bodies ?? []);
  const edges = { front: 0, back: 0, left: 0, right: 0 };
  const spans: NonNullable<CadBuild['spans']> = {};
  const longest = { front: 0, back: 0, left: 0, right: 0 };
  const byEdge: Partial<Record<Edge, MotionGroup[]>> = {};
  const stB = bodyStats(parts);
  for (const edge of ['front', 'back', 'left', 'right'] as const) {
    const groups = findRollerGroups(parts, [{ edge, from: -1e3, to: 1e3 }], used, outside);
    byEdge[edge] = groups;
    let upright = false;
    const k = edge === 'front' || edge === 'back' ? 1 : 0;
    for (const g of groups) {
      for (const b of g.bodies) used.add(b);
      const f = fitRound(parts, g.bodies);
      if (f && Math.abs(f.axis[2]) > AXLE_PARALLEL) upright = true;
      // the mouth is as wide as the rollers, not the shaft they ride on (it runs on into the side plates)
      const fits = f ? axleFits(parts, stB, new Set(g.bodies), f.pivot, f.axis) : null;
      const big = fits ? g.bodies.filter((b) => fits.get(b)!.rMax >= SPAN_ROLLER_SHARE * f!.radius) : [];
      const mo = setMoments(stB, big.length ? big : g.bodies);
      const prev = spans[edge];
      spans[edge] = prev ? [Math.min(prev[0], mo.min[k]), Math.max(prev[1], mo.max[k])] : [mo.min[k], mo.max[k]];
      longest[edge] = Math.max(longest[edge], mo.max[k] - mo.min[k]);
    }
    const score = groups.length + (groups.length && over?.edge === edge ? 0.5 : 0);
    edges[edge] = score;
    if (score > most) {
      most = score;
      intake = { edge, upright };
    }
  }
  // both ends: the opposite edge has a roller as long along it as an intake roller is, and so has the
  // intake's own (the robot's extent left out of what the file shows deployed)
  if (intake) {
    const opposite = ({ front: 'back', back: 'front', left: 'right', right: 'left' } as const)[intake.edge];
    const k = intake.edge === 'front' || intake.edge === 'back' ? 1 : 0;
    let lo = Infinity;
    let hi = -Infinity;
    for (const b of stB.ids) {
      if (outside.has(b)) continue;
      lo = Math.min(lo, stB.min[3 * b + k]);
      hi = Math.max(hi, stB.max[3 * b + k]);
    }
    const need = EDGE_ROLLER_SPAN * (hi - lo);
    if (longest[intake.edge] >= need && longest[opposite] >= need) intake.both = true;
  }
  // a ramp: the deployed part sticks out past an intake's rollers and comes down to the floor (either
  // end of a two-ended intake: `rampEdge` says which)
  const opposite = intake ? ({ front: 'back', back: 'front', left: 'right', right: 'left' } as const)[intake.edge] : null;
  if (intake && over && (over.edge === intake.edge || (intake.both && over.edge === opposite))) {
    const st0 = bodyStats(parts);
    let floor = Infinity;
    for (const b of st0.ids) floor = Math.min(floor, st0.min[3 * b + 2]);
    if (Math.min(...over.bodies.map((b) => st0.min[3 * b + 2])) - floor <= RAMP_FLOOR_IN) {
      intake.ramp = true;
      intake.rampEdge = over.edge;
    }
  }
  // ...or one the file shows tucked in: arms swinging on an intake roller's shaft beside the arm that
  // carries the roller outside it (`findIntakeArm`; owner, 2026-11-08, Offset's front arms)
  if (intake && !intake.ramp && !intake.upright) {
    for (const edge of intake.both && opposite ? [intake.edge, opposite] : [intake.edge]) {
      if (!findIntakeArm(parts, byEdge[edge] ?? [], edge, used)) continue;
      intake.ramp = true;
      intake.rampEdge = edge;
      break;
    }
  }
  // ...or one stood up on a pair of pivots at the intake's edge (`findStowedArm`): a ramp intake, as if picked
  if (intake && !intake.ramp && !intake.upright) {
    // (never on a wheel row's axle, at spots found or guessed: its hubs, sprockets and motor are no ramp's pivot;
    // the edge's own rollers may hold it: a ramp's arms often turn on the intake roller's hub)
    const off = opts.wheelAxles?.size ? new Set([...used, ...opts.wheelAxles]) : used;
    for (const edge of intake.both && opposite ? [intake.edge, opposite] : [intake.edge]) {
      const own = new Set((byEdge[edge] ?? []).flatMap((g) => g.bodies));
      if (!findStowedArm(parts, edge, new Set([...off].filter((b) => !own.has(b) || opts.wheelAxles?.has(b))))) continue;
      intake.ramp = true;
      intake.rampEdge = edge;
      break;
    }
  }
  const launcher = readLauncher(parts, used, elementD);
  const tubes = findBoxTubes(parts, taken);
  const lift = tubes.length
    ? { base: scale(tubes.reduce((s, t) => add(s, t.base), [0, 0, 0] as V3), 1 / tubes.length), count: tubes.length }
    : null;
  // the footprint the lift's cell is read in: the 2nd to 98th percentile of the bodies' centres, so a
  // stray part off the robot (Offset's floating cube) does not move it
  const st = bodyStats(parts);
  const cx = st.ids.map((b) => (st.min[3 * b] + st.max[3 * b]) / 2).sort((a, b) => a - b);
  const cy = st.ids.map((b) => (st.min[3 * b + 1] + st.max[3 * b + 1]) / 2).sort((a, b) => a - b);
  const pc = (a: number[], f: number): number => (a.length ? a[Math.min(a.length - 1, Math.floor(f * a.length))] : 0);
  return { intake, edges, spans, launcher, lift, box: [pc(cx, 0.02), pc(cy, 0.02), pc(cx, 0.98), pc(cy, 0.98)] };
}

/** a deployed part that comes down to within this of the model's lowest point is a ramp, inches */
const RAMP_FLOOR_IN = 1;
/** a part the file shows deployed is fewer than this share of the bodies: more is the robot itself
 *  (a model in the wrong units runs past 18 in at both ends) */
const OVERHANG_MAX_SHARE = 0.25;
/** a deployed part reaches at least this far past the ends of a frame that runs the robot's length, inches */
const OVERHANG_FRAME_IN = 0.5;
/** a deployed part is ATTACHED: one of its bodies' boxes comes within this of the robot's, inches */
const OVERHANG_ATTACH_IN = 0.25;
type Edge = 'front' | 'back' | 'left' | 'right';

/**
 * WHAT THE FILE SHOWS DEPLOYED past `maxIn`: along a horizontal axis the model is longer than that,
 * the END THAT STICKS OUT. Each end's part is every body whose box reaches past the line `maxIn` in
 * from the other end; the end with FEWER such bodies is the deployed part (a ramp is a handful of
 * plates, the chassis behind it hundreds), with the smaller bodies mounted on them
 * (`mountedBodies`). Ties go to the first of `prefer`. The intake's edge is not assumed: a ramp the
 * file shows down moves its own edge out past the roller behind it, so the intake can read at the other
 * end, and that end's half of the chassis was offered as the part to fold. A part that touches
 * nothing else is not deployed but floating (Offset's stray cube, offered for deleting instead,
 * `findFloatingParts`). Null when the model fits, or when neither end is under `OVERHANG_MAX_SHARE` of
 * the bodies and attached.
 *
 * ⚠️ **THE LINES ARE THE ROBOT'S OWN, AND A FOLD IS NEVER THE FRAME** (2026-12-19, two imported robots).
 * The extent the lines are drawn from is the free bodies' (not `taken`) less the ones that float apart:
 * stray bodies set one robot's lines, and its fold took most of the robot. A body, or a CAD solid read
 * face by face (`opts.solids`), whose box crosses BOTH lines runs the robot's length: frame plates past
 * both lines seeded a fold of the whole frame. It is never past, and never grown into. Neither is
 * `opts.keep` (the drive wheels' rows and the bodies on their axles, `wheelAxleBodies`): a fold never
 * carries a drive wheel.
 */
export function findOverhang(
  parts: readonly MeshPart[],
  taken: ReadonlySet<number>,
  maxIn = 18,
  prefer: readonly Edge[] = [],
  opts: { solids?: readonly (readonly number[])[]; keep?: ReadonlySet<number>; strays?: ReadonlySet<number> } = {},
): { edge: Edge; bodies: number[] } | null {
  const st = bodyStats(parts);
  if (!st.ids.length) return null;
  const extent = (ids: readonly number[]): { lo: number[]; hi: number[] } => {
    const lo = [Infinity, Infinity];
    const hi = [-Infinity, -Infinity];
    for (const b of ids) for (let k = 0; k < 2; k++) {
      lo[k] = Math.min(lo[k], st.min[3 * b + k]);
      hi[k] = Math.max(hi[k], st.max[3 * b + k]);
    }
    return { lo, hi };
  };
  const keep = opts.keep ?? new Set<number>();
  let free = st.ids.filter((b) => !taken.has(b) && !keep.has(b));
  const all = extent(st.ids);
  // (a side within the tolerance, `ROBOT_TOL_IN`, fits: it saves as it is and drives as 18 in, nothing folded)
  if (all.hi[0] - all.lo[0] < maxIn + ROBOT_TOL_IN && all.hi[1] - all.lo[1] < maxIn + ROBOT_TOL_IN) return null;
  // a stray is not the robot (offered for deleting, never folded): small and clear of it (`strayParts`)
  const floats = opts.strays ?? new Set(strayParts(parts));
  if (floats.size) free = free.filter((b) => !floats.has(b));
  if (!free.length) return null;
  const { lo, hi } = extent(free);
  // each body's solid's box (a body of no solid is its own)
  const solidOf = new Map<number, number>();
  (opts.solids ?? []).forEach((s, si) => {
    for (const b of s) solidOf.set(b, si);
  });
  const sBox = (opts.solids ?? []).map((s) => {
    const live = s.filter((b) => b < st.n.length && st.n[b] > 0);
    return live.length ? extent(live) : null;
  });
  // ...when its bodies run unbroken along the axis: a solid of separate pieces (a pattern) spans the gaps
  // between them, and its box took a robot's pillow blocks out of its fold
  const solidRuns = (si: number, k: number): boolean => {
    const live = (opts.solids ?? [])[si].filter((b) => b < st.n.length && st.n[b] > 0).sort((a, b) => st.min[3 * a + k] - st.min[3 * b + k]);
    let reach = -Infinity;
    for (const b of live) {
      if (reach > -Infinity && st.min[3 * b + k] > reach + OVERHANG_ATTACH_IN) return false;
      reach = Math.max(reach, st.max[3 * b + k]);
    }
    return true;
  };
  const runs = new Map<string, boolean>();
  const boxOf = (b: number, k: number): [number, number] => {
    const si = solidOf.get(b);
    const sb = si === undefined ? null : sBox[si];
    if (!sb) return [st.min[3 * b + k], st.max[3 * b + k]];
    const key = `${si}:${k}`;
    if (!runs.has(key)) runs.set(key, solidRuns(si!, k));
    return runs.get(key) ? [sb.lo[k], sb.hi[k]] : [st.min[3 * b + k], st.max[3 * b + k]];
  };
  const axes = [0, 1].sort((a, b) => {
    const pa = prefer.some((e) => (e === 'front' || e === 'back' ? 0 : 1) === a) ? 0 : 1;
    const pb = prefer.some((e) => (e === 'front' || e === 'back' ? 0 : 1) === b) ? 0 : 1;
    return pa - pb || a - b;
  });
  for (const k of axes) {
    // (the free bodies' own reach: the whole model is past the tolerance, so a part past 18 in among them folds)
    if (hi[k] - lo[k] <= maxIn + 0.05) continue;
    const front = lo[k] + maxIn;
    const back = hi[k] - maxIn;
    // the robot's length: a body (or its solid) past both lines. A body that is (a plate, not a solid's
    // box, which spans the gaps between its pieces) is the frame, and what is deployed reaches past its
    // ends (by `OVERHANG_FRAME_IN`): a plate under the frame's back end is past the line 18 in from a
    // ramp's tip, and is the frame's
    const spans = new Set(free.filter((b) => {
      const [a, z] = boxOf(b, k);
      return z > front && a < back;
    }));
    let frameLo = Infinity;
    let frameHi = -Infinity;
    for (const b of spans) {
      if (st.max[3 * b + k] <= front || st.min[3 * b + k] >= back) continue;
      frameLo = Math.min(frameLo, st.min[3 * b + k]);
      frameHi = Math.max(frameHi, st.max[3 * b + k]);
    }
    const ends = ([1, -1] as const).map((outward) => {
      const edge: Edge = k === 0 ? (outward > 0 ? 'front' : 'back') : outward > 0 ? 'left' : 'right';
      const line = outward > 0 ? Math.max(front, frameHi + OVERHANG_FRAME_IN) : Math.min(back, frameLo - OVERHANG_FRAME_IN);
      return { edge, past: free.filter((b) => !spans.has(b) && (outward > 0 ? st.max[3 * b + k] > line : st.min[3 * b + k] < line)) };
    });
    const rank = (e: (typeof ends)[number]): number => (e.past.length ? e.past.length : Infinity);
    ends.sort((a, b) => rank(a) - rank(b) || (prefer.includes(a.edge) ? 0 : 1) - (prefer.includes(b.edge) ? 0 : 1));
    const end = ends[0];
    if (!end.past.length || end.past.length >= OVERHANG_MAX_SHARE * free.length) continue;
    const skip = new Set<number>([...taken, ...keep, ...floats, ...spans]);
    const bodies = new Set(mountedOn(parts, end.past, skip));
    const gap = (a: number, b: number): number => {
      let g = 0;
      for (let i = 0; i < 3; i++) g = Math.max(g, st.min[3 * a + i] - st.max[3 * b + i], st.min[3 * b + i] - st.max[3 * a + i]);
      return g;
    };
    const rest = free.filter((b) => !bodies.has(b));
    if (![...bodies].some((a) => rest.some((b) => gap(a, b) <= OVERHANG_ATTACH_IN))) continue;
    return { edge: end.edge, bodies: [...bodies].sort((a, b) => a - b) };
  }
  return null;
}

/**
 * The DRIVE WHEELS and what is on their axles: each `wheel` row's bodies, and every body in no row whose
 * box is centred on that wheel's level axle (within `ON_AXLE_IN`) and no bigger across it than the wheel
 * (its shaft, hub, bearings, the sprocket or gear driving it). A fold never carries them (`findOverhang`).
 */
export function wheelAxleBodies(parts: readonly MeshPart[], rows: readonly MotionGroup[]): Set<number> {
  const out = new Set<number>();
  const wheels = rows.filter((g) => g.role === 'wheel' && g.bodies.length);
  if (!wheels.length) return out;
  const st = bodyStats(parts);
  const inRow = new Set(rows.flatMap((g) => g.bodies));
  for (const w of wheels) {
    for (const b of w.bodies) out.add(b);
    const f = fitRound(parts, w.bodies);
    if (!f) continue;
    const k = f.axis.findIndex((v) => Math.abs(v) > 0.99);
    if (k < 0 || k === 2) continue;
    const across = [0, 1, 2].filter((j) => j !== k);
    for (const b of st.ids) {
      if (inRow.has(b) || out.has(b)) continue;
      if (across.every((j) => {
        const c = (st.min[3 * b + j] + st.max[3 * b + j]) / 2;
        return Math.abs(c - f.pivot[j]) <= ON_AXLE_IN && (st.max[3 * b + j] - st.min[3 * b + j]) / 2 <= f.radius * 1.05;
      })) out.add(b);
    }
  }
  return out;
}

/** an intake arm's pivot roller stands at most this far inside its outer roller, inches */
const ARM_PIVOT_MAX_IN = 8;
/** ...and the arm reaches no further inside its pivot than this: more is the chassis, inches */
const ARM_BEHIND_IN = 1.5;
/** an arm is at most this many bodies (more is the robot, reached through a contact) */
const ARM_MAX_BODIES = 600;
/** a body stops an arm swinging when at least this many contact points stand across the swing */
const ARM_STOP_POINTS = 3;
/** a stowed ramp deploys until its lowest point is this high off the floor, inches: the standard
 * ramp's blade on a FLOWER's lower plate (BIOBUZZ's `BB_RAMP_FLOOR_Z`) */
const ARM_DEPLOY_CLEAR_IN = 0.4;
/** ...turning at least this far (less: the file shows it down already) and at most this far, degrees */
const ARM_DEPLOY_MIN_DEG = 10;
const ARM_DEPLOY_MAX_DEG = 75;

/** a stowed flower ramp on an intake roller's shaft (`findIntakeArm`) */
export interface IntakeArm {
  /** the ramp's bodies: what swings on the pivot roller's shaft beside the intake's own arm */
  bodies: number[];
  /** the intake's own arm, which carries the outer roller and stays with the robot as the ramp
   * swings (`ridersOf` must not hand it to the ramp) */
  intake: number[];
  /** the pivot: a point on the shaft it swings on, MODEL frame */
  pivot: V3;
  /** the shaft (its body: the hinge `planFolds` turns it on, as the group's `axisBody`), or -1 */
  shaft: number;
  /** degrees it swings down to deploy */
  deployDeg: number;
}

/**
 * ⚠️ **A FLOWER RAMP THE FILE SHOWS TUCKED IN, BESIDE AN INTAKE ARM** (owner, 2026-11-08, Offset's
 * robot: "do they not have a flower ramp? I thought they did"). Offset's front roller rides arms on
 * the inner roller's shaft, and a second pair of arms on that shaft carries a wedge (the CAD's "flower
 * arm" and "Flower intake wedge"). The file shows both raised inside 18 in, so `findOverhang` (a part
 * shown deployed past the frame) never saw a ramp and the intake read as a Ground intake, which takes
 * nothing from a FLOWER.
 *
 * ⚠️ **THE RAMP IS THE WEDGE'S ARMS ALONE.** The first version made both arm pairs the ramp, so the
 * front roller swung down with it (owner, 2026-11-09: "The flower ramp is moving with the intake
 * rollers. That should not happen."). It is BIOBUZZ's own ramp intake: a frame swinging on the
 * sweeper's shaft while the rollers stay where they are. An arm that carries an intake roller is the
 * intake, and stays with the robot.
 *
 * At `edge`, among its intake `rollers` (axles along the edge), the OUTER roller rides an arm when what
 * holds it, followed through contacts that would stop the arm swinging on an INNER roller's shaft (up
 * to `ARM_PIVOT_MAX_IN` inside), stays a part of its own: it never reaches a body that runs out of the
 * front of the robot (`ARM_BEHIND_IN` behind the pivot), and stays under `ARM_MAX_BODIES`. A contact
 * across faces square to the shaft (an arm plate flat against the frame beside it) only slides as it
 * swings, so it does not join the frame to the arm. The RAMP is whatever else swings on that shaft and
 * stands alone the same way without joining that arm. It deploys until its lowest point is
 * `ARM_DEPLOY_CLEAR_IN` off the floor; one shown down already (under `ARM_DEPLOY_MIN_DEG`) is not
 * stowed. Null when there is no such ramp: a roller on an arm with nothing else on the shaft is a
 * drop-down intake. `taken`: bodies of other moving parts, left out.
 */
export function findIntakeArm(parts: readonly MeshPart[], rollers: readonly MotionGroup[], edge: Edge, taken: ReadonlySet<number>): IntakeArm | null {
  const st = bodyStats(parts);
  const along: 0 | 1 = edge === 'front' || edge === 'back' ? 1 : 0;
  const across: 0 | 1 = along === 1 ? 0 : 1;
  const outward = edge === 'front' || edge === 'left' ? 1 : -1;
  // the rollers with an axle along the edge: long along it, outermost first
  const rows = rollers
    .filter((g) => g.bodies.length)
    .map((g) => {
      const mo = setMoments(st, g.bodies);
      const ext = [0, 1, 2].map((k) => mo.max[k] - mo.min[k]);
      return { g, mo, c: boxCentre(mo), ok: ext[along] >= 2 * Math.max(ext[across], ext[2]) };
    })
    .filter((r) => r.ok)
    .sort((p, q) => outward * (q.c[across] - p.c[across]));
  if (rows.length < 2) return null;
  const floor = Math.min(...st.ids.map((b) => st.min[3 * b + 2]));
  const outer = rows[0];
  const moving = new Set(taken);
  for (const r of rows) for (const b of r.g.bodies) moving.add(b);
  for (const inner of rows.slice(1)) {
    const gap = outward * (outer.c[across] - inner.c[across]);
    if (gap < 1 || gap > ARM_PIVOT_MAX_IN) continue;
    // the pivot: the inner roller's own shaft, the thinnest body in it running its whole length
    let shaft = -1;
    let thin = Infinity;
    for (const b of inner.g.bodies) {
      const len = st.max[3 * b + along] - st.min[3 * b + along];
      const w = Math.max(st.max[3 * b + across] - st.min[3 * b + across], st.max[3 * b + 2] - st.min[3 * b + 2]);
      if (len >= 0.6 * (inner.mo.max[along] - inner.mo.min[along]) && w < thin) (thin = w), (shaft = b);
    }
    const pivot: V3 = shaft >= 0 ? boxCentre(setMoments(st, [shaft])) : inner.c;
    const axis: V3 = along === 1 ? [0, 1, 0] : [1, 0, 0];
    const sPivot = outward * pivot[across];
    // the parts round the edge, and what runs on from them into the robot
    const lo = sPivot - ARM_BEHIND_IN;
    const near = new Set<number>();
    const beyond = new Set<number>();
    for (const b of st.ids) {
      if (moving.has(b) && !outer.g.bodies.includes(b) && !inner.g.bodies.includes(b)) continue;
      const smax = Math.max(outward * st.min[3 * b + across], outward * st.max[3 * b + across]);
      const smin = Math.min(outward * st.min[3 * b + across], outward * st.max[3 * b + across]);
      if (smax < lo - 0.5) continue;
      near.add(b);
      if (smin < lo) beyond.add(b);
    }
    // a point's motion as the arm swings on the shaft: round it, in the plane square to it
    const c = lazyContacts(parts, near, CONTACT_IN, (x, y, z) => {
      const p: V3 = [x - pivot[0], y - pivot[1], z - pivot[2]];
      const v = cross(axis, p);
      const len = Math.hypot(v[0], v[1], v[2]);
      return len < 0.1 ? [0, 0, 0] : [v[0] / len, v[1] / len, v[2] / len];
    });
    // ...stopped by a body only where points of it stand on faces across the swing alone (a plate flat
    // on another touches the other's edge faces too, at its own edge: that slides)
    // (the other way round is read only when this way has too few)
    const stops = (a: number, o: number): boolean => {
      const one = c.along(a, o)?.[2] ?? 0;
      return one >= ARM_STOP_POINTS || one + (c.along(o, a)?.[2] ?? 0) >= ARM_STOP_POINTS;
    };
    const touches = (a: number, o: number): boolean => !!c.along(a, o) || !!c.along(o, a);
    // a part standing alone from a seed: everything that would stop it swinging comes with it; it may
    // not reach the robot behind the pivot
    const claimed = new Set<number>();
    const alone = (seed: number): number[] | null => {
      const part = new Set([seed]);
      const queue = [seed];
      while (queue.length) {
        const a = queue.pop()!;
        if (beyond.has(a) || part.size > ARM_MAX_BODIES) return null;
        for (const o of c.near(a)) {
          if (part.has(o) || moving.has(o) || !near.has(o) || !stops(a, o)) continue;
          part.add(o);
          queue.push(o);
        }
      }
      return [...part];
    };
    const seedsOf = (g: MotionGroup): number[] => {
      const out = new Set<number>();
      for (const b of g.bodies) for (const o of c.near(b)) if (!moving.has(o) && near.has(o) && touches(b, o)) out.add(o);
      return [...out].sort((a, b) => a - b);
    };
    // the outer roller's arm first: without one there is nothing here
    const arm = new Set<number>();
    for (const seed of seedsOf(outer.g)) {
      if (arm.has(seed)) continue;
      const part = alone(seed);
      if (!part) {
        arm.clear();
        break;
      }
      for (const b of part) arm.add(b);
    }
    if (!arm.size || !inner.g.bodies.some((b) => c.near(b).some((o) => arm.has(o) && touches(b, o)))) continue;
    for (const b of arm) claimed.add(b);
    // ...then the ramp: whatever else swings on the same shaft standing alone (a wedge on its own
    // arms); a part that joins the roller's arm is that arm, and carries the roller
    const ramp = new Set<number>();
    for (const seed of seedsOf(inner.g)) {
      if (claimed.has(seed)) continue;
      const part = alone(seed);
      if (!part || part.some((b) => arm.has(b))) continue;
      for (const b of part) (ramp.add(b), claimed.add(b));
    }
    if (!ramp.size) continue;
    // ...with what hangs from it (the wedge on the rod across its tips: it only slides on the rod as
    // the arms swing, so it stands alone from no seed), the roller's arm staying with the robot
    const riders = ridersOf(parts, [{ role: 'ramp', bodies: [...ramp] }, { role: 'roller', bodies: [...moving] }], new Set([0]), arm).get(0) ?? [];
    for (const b of riders) ramp.add(b);
    // how far it swings down: until its lowest point is `ARM_DEPLOY_CLEAR_IN` off the floor, the first
    // of its points to get there (each turns about the shaft on its own circle)
    const want = floor + ARM_DEPLOY_CLEAR_IN - pivot[2];
    let deployDeg = Infinity;
    eachVertex(parts, ramp, (x, y, z) => {
      const du = outward * ((across === 0 ? x : y) - pivot[across]);
      const dz = z - pivot[2];
      const r = Math.hypot(du, dz);
      if (r < 1e-6 || Math.abs(want / r) > 1) return;
      const deg = ((Math.atan2(dz, du) - Math.asin(want / r)) * 180) / Math.PI;
      if (deg >= 0 && deg < deployDeg) deployDeg = deg;
    });
    if (!Number.isFinite(deployDeg) || deployDeg < ARM_DEPLOY_MIN_DEG) continue;
    const sorted = (s: Set<number>): number[] => [...s].sort((a, b) => a - b);
    return { bodies: sorted(ramp), intake: sorted(arm), pivot, shaft, deployDeg: Math.min(ARM_DEPLOY_MAX_DEG, Math.round(deployDeg)) };
  }
  return null;
}

/** a stowed arm's pivots: round bodies no wider than this (a servo's hub or horn, a bearing), inches in radius */
const STOWED_PIVOT_MAX_R = 1.25;
/** ...each this far off the centreline at least, inches (a pair at the robot's sides) */
const STOWED_PIVOT_SIDE_IN = 2;
/** ...mirrored across it within this, inches */
const STOWED_PAIR_TOL_IN = 0.3;
/** ...and no smaller round: a hub, a horn or a bearing an arm turns on, not a screw through a plate (2026-12-20:
 *  a frame's screws made thousands of mirrored pairs, and a servo hub is well above this) */
const STOWED_PIVOT_MIN_R = 0.25;
/** a stowed ramp is an arm each side and what joins them, with their hardware and what rides it: no more
 *  bodies than this (an arm pair is a handful); past it is a mechanism, not an arm */
const STOWED_MAX_BODIES = 40;

/**
 * ⚠️ **A RAMP STOWED UPRIGHT ON A PAIR OF PIVOTS AT THE ROBOT'S SIDES** (2026-12-20, a real team assembly; owner:
 * "The ramp is just not detected"). Two arms on mirrored outputs low at an intake edge (a servo's hub each
 * side), joined across the robot at their tips, stood up inside 18 in. `findOverhang` sees nothing (it is
 * not deployed), and `findIntakeArm` looks only on an intake roller's shaft.
 *
 * At `edge`: a PAIR of round bodies in no row (`STOWED_PIVOT_MIN_R` to `STOWED_PIVOT_MAX_R`: hubs, not screws), in the
 * robot's lower half, on one axle along the edge, mirrored
 * across the centreline (`STOWED_PAIR_TOL_IN`, each at least `STOWED_PIVOT_SIDE_IN` off it), outward of the
 * robot's middle. The part is what stands alone round that axle from the bodies touching the pivots on their
 * outer sides (what turns a pivot, a servo or a bearing's housing, is inboard of it),
 * followed through contacts that would stop it swinging (as `findIntakeArm`'s): a body that runs into the
 * robot more than `ARM_BEHIND_IN` behind the pivots' edge, or is half the robot long, is the robot, so there
 * is no part. It must be one piece across the robot (its bodies, what hangs from it included, joined by
 * contact from one pivot to the other; not an arm each side), and
 * stand up: its top above the axle by more than it reaches out past it, and by more than the axle's
 * height, so that swung outward and down it reaches the floor: a ramp. It deploys until its lowest point is `ARM_DEPLOY_CLEAR_IN` off the floor (at most 180°).
 * Null when there is no such part. `taken`: bodies of other moving parts, left out.
 */
export function findStowedArm(parts: readonly MeshPart[], edge: Edge, taken: ReadonlySet<number>): IntakeArm | null {
  const st = bodyStats(parts);
  if (!st.ids.length) return null;
  const along: 0 | 1 = edge === 'front' || edge === 'back' ? 1 : 0;
  const across: 0 | 1 = along === 1 ? 0 : 1;
  const outward = edge === 'front' || edge === 'left' ? 1 : -1;
  const floor = Math.min(...st.ids.map((b) => st.min[3 * b + 2]));
  let lo = Infinity;
  let hi = -Infinity;
  for (const b of st.ids) (lo = Math.min(lo, st.min[3 * b + across])), (hi = Math.max(hi, st.max[3 * b + across]));
  const mid = (lo + hi) / 2;
  // the round bodies on an axle along the edge, outward of the middle, off the centreline
  const round: { b: number; c: V3; r: number }[] = [];
  for (const b of st.ids) {
    if (taken.has(b)) continue;
    const ext = [0, 1, 2].map((k) => st.max[3 * b + k] - st.min[3 * b + k]);
    if (Math.max(...ext) > 2 * STOWED_PIVOT_MAX_R + 0.1) continue;
    const c: V3 = [(st.min[3 * b] + st.max[3 * b]) / 2, (st.min[3 * b + 1] + st.max[3 * b + 1]) / 2, (st.min[3 * b + 2] + st.max[3 * b + 2]) / 2];
    if (outward * (c[across] - mid) <= 0 || Math.abs(c[along]) < STOWED_PIVOT_SIDE_IN) continue;
    const f = fitRound(parts, [b]);
    if (!f || f.radius > STOWED_PIVOT_MAX_R || f.radius < STOWED_PIVOT_MIN_R || Math.abs(f.axis[along]) < 0.98) continue;
    round.push({ b, c: f.pivot, r: f.radius });
  }
  const pairs: [number, number, V3, number][] = [];
  // a part standing taller above its axle than the axle stands off the floor: the axle is in the lower half (the
  // part's own reach test asks as much; this only skips the pair before a contact is read)
  const ceiling = Math.max(...st.ids.map((b) => st.max[3 * b + 2]));
  for (let i = 0; i < round.length; i++)
    for (let j = i + 1; j < round.length; j++) {
      const p = round[i].c;
      const q = round[j].c;
      if (Math.abs(p[along] + q[along]) > 2 * STOWED_PAIR_TOL_IN || Math.abs(p[across] - q[across]) > STOWED_PAIR_TOL_IN || Math.abs(p[2] - q[2]) > STOWED_PAIR_TOL_IN) continue;
      if ((p[2] + q[2]) / 2 - floor >= (ceiling - floor) / 2) continue;
      const c: V3 = [0, 0, (p[2] + q[2]) / 2];
      c[across] = (p[across] + q[across]) / 2;
      pairs.push([round[i].b, round[j].b, c, Math.max(round[i].r, round[j].r)]);
    }
  const axis: V3 = along === 1 ? [0, 1, 0] : [1, 0, 0];
  // ⚠️ EACH CONTACT IS READ ONCE (2026-12-20): a frame's mirrored screws make thousands of pairs, and a contact
  // read per pair took minutes on regression robots. Which vertex rests on which face is read once a body pair
  // (`contactsVia`); round each axle line only the normals are read again, over every body any of its pairs
  // could reach (each pair still keeps to its own)
  // each body's reach along the edge's normal, outward positive (by body id)
  const sLo = new Float64Array(st.n.length);
  const sHi = new Float64Array(st.n.length);
  for (const b of st.ids) {
    const u = outward * st.min[3 * b + across];
    const v = outward * st.max[3 * b + across];
    sLo[b] = Math.min(u, v);
    sHi[b] = Math.max(u, v);
  }
  const lines = new Map<string, { pivot: V3; sMin: number; c: ReturnType<typeof contactsVia> | null }>();
  // (kept with the parts: the build read and the moving-part search ask the same pairs, both edges some)
  const points = stowedPoints.get(parts) ?? stowedPoints.set(parts, new Map()).get(parts)!;
  const lineKey = (pv: V3): string => `${Math.round(pv[across] / STOWED_PAIR_TOL_IN)}:${Math.round(pv[2] / STOWED_PAIR_TOL_IN)}`;
  for (const [, , pivot, pinR] of pairs) {
    const k = lineKey(pivot);
    const l = lines.get(k);
    const s0 = outward * pivot[across] - pinR;
    if (!l) lines.set(k, { pivot, sMin: s0, c: null });
    else l.sMin = Math.min(l.sMin, s0);
  }
  const contactsOn = (pv: V3): ReturnType<typeof contactsVia> => {
    const l = lines.get(lineKey(pv))!;
    if (l.c) return l.c;
    const edgeAt = l.sMin - ARM_BEHIND_IN - 0.5;
    const reach = { has: (b: number): boolean => b < st.n.length && st.n[b] > 0 && !taken.has(b) && sHi[b] >= edgeAt };
    const at = l.pivot;
    const byLine = stowedAcross.get(parts) ?? stowedAcross.set(parts, new Map()).get(parts)!;
    const lk = `${axis.join()}|${at.join()}`;
    const counts = byLine.get(lk) ?? byLine.set(lk, new Map()).get(lk)!;
    return (l.c = contactsVia(parts, points, reach, (x, y, z) => {
      const v = cross(axis, [x - at[0], y - at[1], z - at[2]]);
      const len = Math.hypot(v[0], v[1], v[2]);
      return len < 0.1 ? [0, 0, 0] : [v[0] / len, v[1] / len, v[2] / len];
    }, counts));
  };
  // a body as long as half the robot is the frame
  const frame = (b: number): boolean => st.max[3 * b + across] - st.min[3 * b + across] > (hi - lo) / 2;
  // what is fastened on a pivot's outer side (the servo that turns it, or a bearing's housing, is inboard)
  const side = (b: number): number => Math.abs((st.min[3 * b + along] + st.max[3 * b + along]) / 2);
  const pinsOn = new Map<string, Set<number>>();
  for (const [a, b, pv] of pairs) {
    const k = lineKey(pv);
    const set = pinsOn.get(k) ?? pinsOn.set(k, new Set()).get(k)!;
    set.add(a).add(b);
  }
  // ⚠️ EACH PIVOT'S PART IS FLOODED ONCE (2026-12-20): a pair's part is the two pivots' floods together (what is
  // reachable from both seeds is what is reachable from either), so a pivot in many pairs is read once.
  // From what touches it on its outer side, through contacts that would stop the swing, among the bodies
  // not behind its own edge (an arm's end wraps its hub); none if it reaches the robot or nothing
  type Flood = { part: Set<number>; near: (b: number) => boolean } | null;
  const floods = new Map<number, Flood>();
  // a pivot's rules: what its part may hold (`nearOf`: not behind its own edge) and what is the robot
  const rulesOf = (h: number, pv: V3) => {
    const hr = round.find((r) => r.b === h)!;
    const sPivot = outward * hr.c[across] - hr.r;
    const skip = pinsOn.get(lineKey(pv))!;
    const nearOf = (b: number): boolean => b === h || (b < st.n.length && st.n[b] > 0 && !taken.has(b) && !skip.has(b) && sHi[b] >= sPivot - ARM_BEHIND_IN - 0.5);
    const beyond = (b: number): boolean => sLo[b] < sPivot - ARM_BEHIND_IN;
    // what turns the pivot holds its axle inboard of it (a servo, a motor's gearbox): the robot too
    const hc = hr.c;
    const drive = (b: number): boolean => side(b) < side(h) && st.min[3 * b + across] <= hc[across] && st.max[3 * b + across] >= hc[across] && st.min[3 * b + 2] <= hc[2] && st.max[3 * b + 2] >= hc[2];
    return { nearOf, robot: (b: number): boolean => beyond(b) || frame(b) || drive(b) };
  };
  // ⚠️ BOXES FIRST (2026-12-20): what a pivot's part could hold at most, by boxes that come within contact
  // reach (no contact read): every body its flood could join is in it. A pair whose two reaches together
  // stand no taller above the axle than the axle stands off the floor has no stowed ramp, and its contacts
  // are never read (the contact test was three quarters of the search)
  const reachTop = new Map<number, number>();
  const topOf = (h: number, pv: V3): number => {
    const hit = reachTop.get(h);
    if (hit !== undefined) return hit;
    const { nearOf, robot } = rulesOf(h, pv);
    const c = contactsOn(pv);
    const seen = new Set<number>();
    const queue: number[] = [];
    for (const o of c.near(h)) if (o !== h && side(o) > side(h) && nearOf(o) && !robot(o)) (seen.add(o), queue.push(o));
    let top = seen.size ? -Infinity : NaN;
    while (queue.length) {
      const a = queue.pop()!;
      top = Math.max(top, st.max[3 * a + 2]);
      for (const o of c.near(a)) if (!seen.has(o) && o !== h && nearOf(o) && !robot(o)) (seen.add(o), queue.push(o));
    }
    reachTop.set(h, top);
    return top;
  };
  const floodOf = (h: number, pv: V3): Flood => {
    if (floods.has(h)) return floods.get(h)!;
    const { nearOf, robot } = rulesOf(h, pv);
    const near = { has: nearOf };
    const c = contactsOn(pv);
    const touches = c.touches;
    // (counted only as far as it needs, and the other way round only when this way has too few)
    const stops = (a: number, o: number): boolean => {
      const one = c.across(a, o, ARM_STOP_POINTS);
      return one >= ARM_STOP_POINTS || one + c.across(o, a, ARM_STOP_POINTS - one) >= ARM_STOP_POINTS;
    };
    const part = new Set<number>();
    const queue: number[] = [];
    // (a body that reaches the robot fails it the moment it joins: everything joined is read in the end)
    for (const o of c.near(h)) if (o !== h && side(o) > side(h) && near.has(o) && touches(h, o)) (part.add(o), queue.push(o));
    let ok = part.size > 0 && ![...part].some(robot);
    while (queue.length && ok) {
      const a = queue.pop()!;
      const next = c.near(a).filter((o) => !part.has(o) && o !== h && near.has(o));
      // what would reach the robot first: one that stops it ends the flood, and the rest need no reading
      if (next.some((o) => robot(o) && stops(a, o))) {
        ok = false;
        break;
      }
      for (const o of next) {
        if (robot(o) || !stops(a, o)) continue;
        if (part.size >= STOWED_MAX_BODIES) {
          ok = false;
          break;
        }
        part.add(o);
        queue.push(o);
      }
    }
    const out: Flood = ok ? { part, near: nearOf } : null;
    floods.set(h, out);
    return out;
  };
  for (const [ha, hb, pivot] of pairs) {
    const pins = new Set([ha, hb]);
    // (NaN: a pivot with nothing to flood from)
    const ta = topOf(ha, pivot);
    const tb = topOf(hb, pivot);
    if (Number.isNaN(ta) || Number.isNaN(tb) || Math.max(ta, tb) - pivot[2] < pivot[2] - floor) continue;
    const fa = floodOf(ha, pivot);
    const fb = fa && floodOf(hb, pivot);
    if (!fa || !fb) continue;
    const part = new Set([...fa.part, ...fb.part]);
    if (part.size > STOWED_MAX_BODIES) continue;
    const near = { has: (b: number): boolean => fa.near(b) || fb.near(b) };
    const c = contactsOn(pivot);
    const touches = c.touches;
    // (each pivot's flood starts from what touches it, so the part holds both pins)
    const onPin = (b: number): number => (near.has(b) && c.near(ha).includes(b) && touches(ha, b) ? 1 : 0) | (near.has(b) && c.near(hb).includes(b) && touches(hb, b) ? 2 : 0);
    // stood up, and long enough to reach the floor swung out
    let top = -Infinity;
    let out = -Infinity;
    eachVertex(parts, part, (x, y, z) => {
      const du = outward * ((across === 0 ? x : y) - pivot[across]);
      const dz = z - pivot[2];
      top = Math.max(top, dz);
      out = Math.max(out, du);
    });
    if (top <= out || top < pivot[2] - floor) continue;
    const want = floor + ARM_DEPLOY_CLEAR_IN - pivot[2];
    let deployDeg = Infinity;
    eachVertex(parts, part, (x, y, z) => {
      const du = outward * ((across === 0 ? x : y) - pivot[across]);
      const dz = z - pivot[2];
      const r = Math.hypot(du, dz);
      if (r < 1e-6 || Math.abs(want / r) > 1) return;
      let deg = ((Math.atan2(dz, du) - Math.asin(want / r)) * 180) / Math.PI;
      if (deg < 0) deg += 360;
      if (deg < deployDeg) deployDeg = deg;
    });
    if (!Number.isFinite(deployDeg) || deployDeg < ARM_DEPLOY_MIN_DEG) continue;
    const riders = ridersOf(parts, [{ role: 'ramp', bodies: [...part] }], new Set([0]), new Set([...taken, ...pins])).get(0) ?? [];
    for (const b of riders) part.add(b);
    if (part.size > STOWED_MAX_BODIES) continue;
    // one part joined across the robot (by any contact, what hangs from it included), not an arm each side
    const reached = new Set<number>([[...part].find((b) => onPin(b) & 1)!]);
    const walk = [...reached];
    while (walk.length) {
      const a = walk.pop()!;
      for (const o of c.near(a)) if (part.has(o) && !reached.has(o) && touches(a, o)) (reached.add(o), walk.push(o));
    }
    if (![...reached].some((b) => onPin(b) & 2)) continue;
    return { bodies: [...part].sort((a, b) => a - b), intake: [], pivot, shaft: ha, deployDeg: Math.min(180, Math.round(deployDeg)) };
  }
  return null;
}

/**
 * A RAMP (or any part) THE FILE SHOWS DEPLOYED (`findOverhang`, the intake's edges first on a tie). The
 * owner's case: a robot imported with its ramp down "says it is too big". `role` is what a part at an
 * intake edge is (`ramp` on a build with BIOBUZZ's ramp intake, else `fold`); one at any other edge
 * is a `fold`. Null when the model fits.
 */
export function findDeployedGroup(
  parts: readonly MeshPart[],
  intakes: readonly { edge: Edge }[],
  role: 'ramp' | 'fold',
  taken: ReadonlySet<number>,
  maxIn = 18,
  opts: { solids?: readonly (readonly number[])[]; keep?: ReadonlySet<number>; strays?: ReadonlySet<number> } = {},
): MotionGroup | null {
  const over = findOverhang(parts, taken, maxIn, intakes.map((i) => i.edge), opts);
  if (!over) return null;
  // a ball sticking out is a game element the file shows held, not a part to fold (2026-11-29: a DECODE
  // artifact on a team's robot was folded up); the Model step offers it for deleting
  if (over.bodies.every((b) => {
    const f = fitRound(parts, [b]);
    if (!f) return false;
    const fit = axleFits(parts, bodyStats(parts), new Set([b]), f.pivot, f.axis).get(b)!;
    return dome(parts, b, f.pivot, f.axis, fit.lo, fit.hi);
  })) return null;
  return { role: intakes.some((i) => i.edge === over.edge) ? role : 'fold', bodies: over.bodies, found: true };
}

// ---- folding: a ramp the file shows deployed ------------------------------------------------------

/**
 * How one hinged part is folded for the starting configuration, in the frame it was planned in (the
 * measurement's ROTATED frame: inches, +x front, +z up, not yet centred).
 */
export interface FoldPlan {
  /** index into the setup's `motion` */
  group: number;
  /** every body the fold turns: the part's own and those of the spinning parts riding on it */
  bodies: number[];
  /** the spinning groups that ride on it */
  riders: number[];
  hinge: V3;
  /** the hinge's direction: a POSITIVE turn about it swings the part out and down (deploys it) */
  axis: V3;
  /** radians, file pose → starting pose (≤ 0: folding is a turn up) */
  angle: number;
  /** radians, starting pose → deployed (≥ 0) */
  deploy: number;
}

/** how far past a hinged part's innermost point the hinge's height is read from, inches */
const HINGE_BAND_IN = 0.75;
/** a hinge rod (a bolt, a shoulder screw, a standoff) is no wider across than this, inches */
const HINGE_ROD_ACROSS_IN = 0.8;
/** ...at least this long along the hinge */
const HINGE_ROD_MIN_IN = 0.2;
/** the part's bore round a rod: its rim within this of the rod's own radius, inches (less for a tight fit) */
const HINGE_BORE_OVER_IN = 0.12;
const HINGE_BORE_UNDER_IN = 0.03;
/** ...with at least this many rim vertices in each quarter round the rod */
const HINGE_BORE_MIN = 4;

/**
 * ⚠️ **A HINGED PART TURNS ON ITS ROD, NOT ON ITS INNERMOST POINT** (owner, 2026-11-06: "The flower
 * ramp's pivot is incorrect"). The rule below takes the part's innermost point at its mean height
 * there, and a ramp's arms reach back past their bolt as a lever: the hinge came out off the
 * shoulder bolts the arms turn on, so the folded ramp swung out of its own bolt holes. The rod is a
 * slender body along the hinge (no wider than `HINGE_ROD_ACROSS_IN`) in no moving part, inside the
 * part's box, that the part is BORED round: its own vertices stand in a ring just outside the rod's
 * radius in all four quarters (`HINGE_BORE_MIN` each). Two such rods: the innermost along `u`, where
 * a deployed part's pivot is (the other is a crossbar that belongs to the part; `ridersOf` adds it).
 * Its position along `u` and its height, or null.
 */
function hingeRod(parts: readonly MeshPart[], st: BodyStats, bodies: readonly number[], u: V3, axis: V3, moving: ReadonlySet<number>, pick?: (c: { s: number; z: number }) => number): { s: number; z: number } | null {
  const mo = setMoments(st, bodies);
  const k = Math.abs(axis[0]) > 0.5 ? 0 : 1; // the hinge runs along x or y
  const ku = k === 0 ? 1 : 0;
  const cands: { s: number; z: number; r: number }[] = [];
  for (const b of st.ids) {
    if (moving.has(b)) continue;
    const across = st.max[3 * b + ku] - st.min[3 * b + ku];
    const up = st.max[3 * b + 2] - st.min[3 * b + 2];
    if (across > HINGE_ROD_ACROSS_IN || up > HINGE_ROD_ACROSS_IN || st.max[3 * b + k] - st.min[3 * b + k] < HINGE_ROD_MIN_IN) continue;
    if (![0, 1, 2].every((j) => st.min[3 * b + j] <= mo.max[j] && st.max[3 * b + j] >= mo.min[j])) continue;
    const cu = (st.min[3 * b + ku] + st.max[3 * b + ku]) / 2;
    cands.push({ s: cu * u[ku], z: (st.min[3 * b + 2] + st.max[3 * b + 2]) / 2, r: Math.max(across, up) / 2 });
  }
  if (!cands.length) return null;
  const quads = cands.map(() => [0, 0, 0, 0]);
  eachVertex(parts, new Set(bodies), (x, y, z) => {
    const s = (k === 0 ? y : x) * u[ku];
    cands.forEach((c, i) => {
      const ds = s - c.s;
      const dz = z - c.z;
      const d = Math.hypot(ds, dz);
      if (d < c.r - HINGE_BORE_UNDER_IN || d > c.r + HINGE_BORE_OVER_IN) return;
      quads[i][(dz >= 0 ? 0 : 2) + (ds >= 0 ? 0 : 1)]++;
    });
  });
  let best: { s: number; z: number } | null = null;
  cands.forEach((c, i) => {
    if (quads[i].some((q) => q < HINGE_BORE_MIN)) return;
    if (pick ? !best || pick(c) < pick(best) : !best || c.s < best.s) best = { s: c.s, z: c.z };
  });
  return best;
}

/** a hinged part's rod is read again this close to where it was stored, inches (`hingeNear`) */
const HINGE_MOVE_MAX_IN = 0.75;

/**
 * THE ROD A HINGED PART IS BORED ROUND, nearest the line through the origin along `axis` (a level robot
 * axis): what the 3D scene reads again for a ramp or fold stored before `SPIN_LINE` (`restoreSpinLines`),
 * `parts` in the hinge node's own frame. The rod's point on the plane through the origin square to the
 * axis, or null when none is bored round within `HINGE_MOVE_MAX_IN`.
 */
export function hingeNear(parts: readonly MeshPart[], bodies: readonly number[], axis: V3, others: ReadonlySet<number>): V3 | null {
  const st = bodyStats(parts);
  const k = Math.abs(axis[0]) > 0.5 ? 0 : 1;
  const u: V3 = k === 0 ? [0, 1, 0] : [1, 0, 0];
  const rod = hingeRod(parts, st, bodies, u, axis, others, (c) => Math.hypot(c.s, c.z));
  if (!rod || Math.hypot(rod.s, rod.z) > HINGE_MOVE_MAX_IN) return null;
  return [u[0] * rod.s, u[1] * rod.s, rod.z];
}
/** a spinning part whose centre is within this of a hinged part's box rides on it, inches */
const RIDE_PAD_IN = 0.75;
/** ...when it touches the part within this, inches: the fold is planned on the MEASURED copy, whose
 *  simplified surfaces sit up to a few hundredths off the full mesh's */
const RIDE_CONTACT_IN = 0.08;

/** a plate a shaft runs through is at most this thick along it, inches */
const SHAFT_PLATE_IN = 0.5;

/**
 * ⚠️ A ROLLER WHOSE SHAFT RUNS THROUGH THE FOLD'S PLATES IS CARRIED BY THEM (2026-12-19, an imported
 * robot): an intake's wheels on a shaft through a folding part's two side plates stood clear of them (a
 * bore's clearance, over `RIDE_CONTACT_IN`), stayed out when the part folded, and still set the robot's
 * length. For a part the file shows deployed: its spin line crosses a fold body thin along it
 * (`SHAFT_PLATE_IN`) inside that body's box, at least the row's radius out from the fold's innermost point
 * along `u` (a roller there is the one the part swings on, and stays), and the row reaches as far out
 * along `u` as the part does (it is the end that sticks out with it). A stowed part's rollers ride by
 * contact only: an intake arm's roller beside it crosses its plates' boxes and stays.
 */
function shaftThrough(parts: readonly MeshPart[], st: BodyStats, row: MotionGroup, fold: readonly number[], u: V3): boolean {
  const line = spinLine(parts, row.bodies, row.role);
  if (!line) return false;
  const k = [0, 1, 2].find((i) => Math.abs(line.axis[i]) > 0.95);
  if (k === undefined) return false;
  let inner = Infinity;
  for (const b of fold) inner = Math.min(inner, u[0] > 0.5 ? st.min[3 * b] : u[0] < -0.5 ? -st.max[3 * b] : u[1] > 0.5 ? st.min[3 * b + 1] : -st.max[3 * b + 1]);
  if (line.pivot[0] * u[0] + line.pivot[1] * u[1] < inner + line.radius) return false;
  const out = (bs: readonly number[]): number => Math.max(...bs.map((b) => (u[0] > 0.5 ? st.max[3 * b] : u[0] < -0.5 ? -st.min[3 * b] : u[1] > 0.5 ? st.max[3 * b + 1] : -st.min[3 * b + 1])));
  if (out(row.bodies) < out(fold) - 1e-6) return false;
  return fold.some((b) => {
    if (st.max[3 * b + k] - st.min[3 * b + k] > SHAFT_PLATE_IN) return false;
    const t = ((st.min[3 * b + k] + st.max[3 * b + k]) / 2 - line.pivot[k]) / line.axis[k];
    const p = [0, 1, 2].map((i) => line.pivot[i] + line.axis[i] * t);
    return [0, 1, 2].every((i) => i === k || (p[i] >= st.min[3 * b + i] && p[i] <= st.max[3 * b + i]));
  });
}

/** a fold turns on past upright in steps this fine, radians, while it stands out past the robot */
const TUCK_STEP = Math.PI / 90;
/** ...or above this, inches (the starting cube's side) */
const FOLD_TOP_IN = 18;
/** ...by more than this, inches (what sits under its hinge at the robot's end never quite turns in) */
const TUCK_SLACK_IN = 0.1;

/**
 * ⚠️ **A FOLDED PART STAYS INSIDE THE ROBOT'S ENDS** (2026-12-19, two imported robots). Stood straight up,
 * a part that hangs below its hinge swings that part out past the frame, and a robot whose deployed parts
 * fold away measured over 18 in. From `base` (its farthest point straight above the hinge) the fold turns on,
 * up to a half turn, to the first angle at which no point of it reaches past the rest of the robot along `u`
 * nor above 18 in (by `TUCK_SLACK_IN`); `base` when none does.
 */
function tuckAngle(parts: readonly MeshPart[], st: BodyStats, bodies: readonly number[], rest: readonly number[], hinge: V3, u: V3, base: number): number {
  const hs = hinge[0] * u[0] + hinge[1] * u[1];
  let reach = -Infinity;
  let top = FOLD_TOP_IN;
  const own = new Set(bodies);
  for (const b of rest) {
    if (own.has(b)) continue;
    reach = Math.max(reach, u[0] + u[1] > 0 ? (u[0] ? st.max[3 * b] : st.max[3 * b + 1]) : -(u[0] ? st.min[3 * b] : st.min[3 * b + 1]));
    top = Math.max(top, st.max[3 * b + 2]);
  }
  const pts: number[] = [];
  eachVertex(parts, own, (x, y, z) => pts.push(x * u[0] + y * u[1] - hs, z - hinge[2]));
  const fits = (a: number): boolean => {
    const c = Math.cos(a);
    const s = Math.sin(a);
    for (let i = 0; i < pts.length; i += 2) {
      if (hs + pts[i] * c + pts[i + 1] * s > reach + TUCK_SLACK_IN || hinge[2] - pts[i] * s + pts[i + 1] * c > top + TUCK_SLACK_IN) return false;
    }
    return true;
  };
  if (!Number.isFinite(reach) || fits(base)) return base;
  for (let a = base - TUCK_STEP; a >= -Math.PI; a -= TUCK_STEP) if (fits(a)) return a;
  return base;
}

/**
 * THE FOLD of every hinged group (`ramp`, `fold`) in `motion`, planned on `parts` (rotated frame).
 *
 *  · OUTWARD is the horizontal model axis along which the part sits furthest from the rest of the
 *    robot (a front ramp: +x). The HINGE runs square to it and level (along the edge), through the
 *    part's innermost point, at the mean height of the part within `HINGE_BAND_IN` of that point.
 *  · A part the file shows DEPLOYED folds up about it until its farthest point stands straight above
 *    the hinge (or by `foldDeg`), and deploys back to the file's pose; one the file shows FOLDED stays,
 *    and deploys by `deployDeg`.
 *  · A spinning part whose centre is inside the hinged part's box rides on it: a roller on a ramp folds
 *    with the ramp. A drive wheel row does not, unless found at guessed spots (`guessed`) and `wheelsGuessed`.
 */
export function planFolds(parts: readonly MeshPart[], motion: readonly MotionGroup[], opts: { wheelsGuessed?: boolean; olderFinder?: boolean } = {}): FoldPlan[] {
  const st = bodyStats(parts);
  const hinged = new Set<number>();
  motion.forEach((g) => {
    if (isHinge(g.role)) for (const b of g.bodies) hinged.add(b);
  });
  const rest = st.ids.filter((b) => !hinged.has(b));
  const restC = setMoments(st, rest).c;
  // a hinge's rod is in no other moving part, but a SPINNING part's shaft is a fixed line all the same: a ramp
  // swings on its intake roller's shaft (2026-11-29: a ramp bored round it swung on
  // its innermost point, off the shaft)
  const inAnyGroup = new Set(motion.filter((g) => !isSpin(g.role)).flatMap((g) => g.bodies));
  const plans: FoldPlan[] = [];
  motion.forEach((g, gi) => {
    if (!isHinge(g.role) || !g.bodies.length) return;
    const mo = setMoments(st, g.bodies);
    if (mo.n < 3) return;
    const d = sub(mo.c, restC);
    const u: V3 = Math.abs(d[0]) >= Math.abs(d[1]) ? [Math.sign(d[0]) || 1, 0, 0] : [0, Math.sign(d[1]) || 1, 0];
    // ẑ × u: a positive turn takes u toward −ẑ. Flipped by the player, the other way: the part folds and deploys
    // the other way about the same hinge (a part the file shows folded swings the other way to deploy)
    const axis: V3 = g.flip ? [u[1], -u[0], 0] : [-u[1], u[0], 0];
    // riders: spinning groups whose centre is inside this part's box and that TOUCH it (its bearings
    // in the part's plates). The box alone took an intake roller held by the chassis between a ramp's
    // arms, and folded it up with the ramp (2026-11-06)
    const riders: number[] = [];
    const bodies = [...g.bodies];
    const inBox = motion
      .map((o, oi) => ({ o, oi }))
      .filter(({ o, oi }) => {
        // not the roller whose shaft it swings on (`axisBody`): turning with it, that roller's own
        // tubing swung round by the whole deploy angle
        if (oi === gi || !isSpin(o.role) || !o.bodies.length || (g.axisBody !== undefined && o.bodies.includes(g.axisBody))) return false;
        // a part the player put on another row rides that row's plan only (`rideOn`, below)
        if (o.rideOn !== undefined && o.rideOn !== gi) return false;
        // a drive wheel row never rides a fold (by touch or by a shaft through it), unless it was found at
        // guessed spots and no wheels are placed (2026-12-19, review: a shaft through a fold's plates took a
        // wheel row; how the wheels were set says so, not how many corner rows were found)
        // (motion saved by an older finder carries no flag: its rows rode as before)
        if (o.role === 'wheel' && !(opts.wheelsGuessed && (o.guessed ?? !!opts.olderFinder))) return false;
        const c = boxCentre(setMoments(st, o.bodies));
        return [0, 1, 2].every((k) => c[k] >= mo.min[k] - RIDE_PAD_IN && c[k] <= mo.max[k] + RIDE_PAD_IN);
      });
    if (inBox.length) {
      const own = new Set(g.bodies);
      const touch = touchingPairs(parts, new Set([...g.bodies, ...inBox.flatMap(({ o }) => o.bodies)]), RIDE_CONTACT_IN);
      for (const { o, oi } of inBox) {
        if (!o.bodies.some((b) => [...(touch.get(b) ?? [])].some((x) => own.has(x))) && !(g.filePose !== 'folded' && shaftThrough(parts, st, o, g.bodies, u))) continue;
        riders.push(oi);
        bodies.push(...o.bodies);
      }
    }
    // ⚠️ A PART THE PLAYER PUT ON IT RIDES IT, whatever the geometry says (`rideOn`, 2026-12-20): it folds with it
    // into the starting pose, as `deriveMotion` hangs it on it, and so does what rides that part in turn (a roller
    // on an arm on the fold). A hinged part on a hinged part is left to its own fold
    for (let grew = true; grew; ) {
      grew = false;
      motion.forEach((o, oi) => {
        if (oi === gi || riders.includes(oi) || isHinge(o.role) || !o.bodies.length || o.rideOn === undefined) return;
        if (o.rideOn !== gi && !riders.includes(o.rideOn)) return;
        riders.push(oi);
        bodies.push(...o.bodies);
        grew = true;
      });
    }
    // the hinge. Deployed: at the part's innermost point along u, at the height of what is there.
    // Folded (standing up): at its foot, where the lowest band of it is.
    const own = new Set(g.bodies);
    const folded = g.filePose === 'folded';
    let sMin = Infinity;
    let zMin = Infinity;
    eachVertex(parts, own, (x, y, z) => {
      const s = x * u[0] + y * u[1];
      if (s < sMin) sMin = s;
      if (z < zMin) zMin = z;
    });
    let sSum = 0;
    let zSum = 0;
    let n = 0;
    eachVertex(parts, own, (x, y, z) => {
      const s = x * u[0] + y * u[1];
      if (folded ? z <= zMin + HINGE_BAND_IN : s <= sMin + HINGE_BAND_IN) {
        sSum += s;
        zSum += z;
        n++;
      }
    });
    const lateral = sub(mo.c, scale(u, dot(mo.c, u)));
    const sHinge = folded && n ? sSum / n : sMin;
    // the rod it turns on, where the model shows one; else its innermost point
    // a shaft named for it (`axisBody`: an intake arm on its inner roller's shaft, `findIntakeArm`),
    // else the rod it is bored round
    const pin = g.axisBody !== undefined && g.axisBody < st.n.length && st.n[g.axisBody] > 0 ? boxCentre(setMoments(st, [g.axisBody])) : null;
    const rod = pin ? { s: pin[0] * u[0] + pin[1] * u[1], z: pin[2] } : hingeRod(parts, st, g.bodies, u, axis, inAnyGroup);
    const hinge: V3 = rod
      ? [lateral[0] + u[0] * rod.s, lateral[1] + u[1] * rod.s, rod.z]
      : [lateral[0] + u[0] * sHinge, lateral[1] + u[1] * sHinge, n ? zSum / n : mo.min[2]];
    // the lever: from the hinge to the part's farthest point, in the vertical plane through u
    let far = -1;
    let phi = 0;
    eachVertex(parts, own, (x, y, z) => {
      const du = (x - hinge[0]) * u[0] + (y - hinge[1]) * u[1];
      const dz = z - hinge[2];
      const r2 = du * du + dz * dz;
      if (r2 > far) {
        far = r2;
        phi = Math.atan2(dz, du);
      }
    });
    let angle = 0;
    let deploy = 0;
    const rad = Math.PI / 180;
    if ((g.filePose ?? 'deployed') === 'deployed') {
      if (g.foldDeg !== undefined && Number.isFinite(g.foldDeg)) angle = -Math.max(0, Math.min(180, g.foldDeg)) * rad;
      else if (phi < Math.PI / 2 - 2 * rad) angle = tuckAngle(parts, st, bodies, rest, hinge, u, phi - Math.PI / 2);
      deploy = -angle;
    }
    if (deploy < 1e-3) {
      // the file is the starting pose: it deploys by the player's angle, else a quarter turn
      angle = 0;
      const dd = g.deployDeg !== undefined && Number.isFinite(g.deployDeg) ? g.deployDeg : DEFAULT_DEPLOY_DEG;
      deploy = Math.max(0, Math.min(180, dd)) * rad;
    }
    plans.push({ group: gi, bodies: bodies.sort((a, b) => a - b), riders, hinge, axis, angle, deploy });
  });
  return plans;
}

/** turn `p` about the line (`o`, unit `k`) by `c = cos θ`, `s = sin θ` (Rodrigues) */
function turn(p: V3, o: V3, k: V3, c: number, s: number): V3 {
  const v = sub(p, o);
  const kv = dot(k, v);
  const kxv = cross(k, v);
  return [
    o[0] + v[0] * c + kxv[0] * s + k[0] * kv * (1 - c),
    o[1] + v[1] * c + kxv[1] * s + k[1] * kv * (1 - c),
    o[2] + v[2] * c + kxv[2] * s + k[2] * kv * (1 - c),
  ];
}

/**
 * Apply `plans` to `parts` IN PLACE (positions, and normals when there are): each fold turns its
 * bodies about its hinge by its `angle`. The measurement does it in the rotated frame before it
 * centres the model, and `toModelFrame` does the same at the same step, so both get the same floats.
 */
export function applyFolds(parts: readonly MeshPart[], plans: readonly FoldPlan[]): void {
  if (!plans.length) return;
  const of = new Map<number, { plan: FoldPlan; c: number; s: number }>();
  for (const plan of plans) {
    if (Math.abs(plan.angle) < 1e-12) continue;
    const e = { plan, c: Math.cos(plan.angle), s: Math.sin(plan.angle) };
    for (const b of plan.bodies) of.set(b, e);
  }
  if (!of.size) return;
  for (const p of parts) {
    if (!p.body) continue;
    const a = p.positions;
    const nrm = p.normals ?? null;
    for (let v = 0; v < p.body.length; v++) {
      const e = of.get(p.body[v]);
      if (!e) continue;
      const q = turn([a[3 * v], a[3 * v + 1], a[3 * v + 2]], e.plan.hinge, e.plan.axis, e.c, e.s);
      a[3 * v] = q[0];
      a[3 * v + 1] = q[1];
      a[3 * v + 2] = q[2];
      if (nrm) {
        const n = turn([nrm[3 * v], nrm[3 * v + 1], nrm[3 * v + 2]], [0, 0, 0], e.plan.axis, e.c, e.s);
        nrm[3 * v] = n[0];
        nrm[3 * v + 1] = n[1];
        nrm[3 * v + 2] = n[2];
      }
    }
  }
}

/**
 * The setup's moving parts as the STORED MESH has them. It is baked in the starting pose, so a hinged
 * part the file showed deployed is folded in it: saved as `filePose: 'folded'`, deploying by what
 * was measured, so reopening the saved robot does not fold it a second time.
 */
export function motionAsStored(motion: readonly MotionGroup[] | undefined, measured: readonly MotionPart[] | undefined): MotionGroup[] | undefined {
  if (!motion) return undefined;
  return motion.map((g, gi) => {
    if (!isHinge(g.role) || g.filePose === 'folded') return g;
    const p = measured?.find((q) => q.group === gi);
    const { foldDeg: _fold, ...rest } = g;
    void _fold;
    return { ...rest, filePose: 'folded', deployDeg: p ? Math.round((p.deploy * 180) / Math.PI) : DEFAULT_DEPLOY_DEG };
  });
}

/** how far past a picked body's box a smaller body still counts as mounted on it, inches */
const MOUNT_PAD_IN = 0.4;

/**
 * `seed` and the bodies MOUNTED ON it (`mountedOn`): a plate's screws, standoffs and brackets. A click
 * on a ramp's side plate takes its hardware with it.
 */
export function mountedBodies(parts: readonly MeshPart[], seed: number): number[] {
  return mountedOn(parts, [seed], new Set());
}

/**
 * `seeds` and the bodies MOUNTED ON them: a body smaller than a seed whose box lies inside that seed's,
 * padded by `MOUNT_PAD_IN`, and that TOUCHES a seed or another such body (the `touchingPairs` rule, asked
 * through `contactIndex`: a nut on a screw through the plate). `skip`: bodies that are never taken
 * (another row's).
 *
 * ⚠️ BY CONTACT, NOT BY THE BOX ALONE (2026-11-06). A deployed ramp's arm can be a diagonal truss whose
 * box holds the chassis under it, and the box rule took chassis plates and the rollers of an intake
 * shaft beside the arm, which then folded up with the ramp. None of them touches the arm.
 */
export function mountedOn(parts: readonly MeshPart[], seeds: readonly number[], skip: ReadonlySet<number>): number[] {
  const st = bodyStats(parts);
  const live = seeds.filter((s) => s < st.n.length && st.n[s] > 0);
  if (!live.length) return [...seeds].sort((a, b) => a - b);
  const ext = (b: number): number => Math.max(st.max[3 * b] - st.min[3 * b], st.max[3 * b + 1] - st.min[3 * b + 1], st.max[3 * b + 2] - st.min[3 * b + 2]);
  const seedSet = new Set(live);
  const cand = new Set<number>();
  for (const s of live) {
    const own = ext(s);
    const lo = [0, 1, 2].map((k) => st.min[3 * s + k] - MOUNT_PAD_IN);
    const hi = [0, 1, 2].map((k) => st.max[3 * s + k] + MOUNT_PAD_IN);
    for (const b of st.ids) {
      if (seedSet.has(b) || skip.has(b) || cand.has(b) || ext(b) >= own) continue;
      if ([0, 1, 2].every((k) => st.min[3 * b + k] >= lo[k] && st.max[3 * b + k] <= hi[k])) cand.add(b);
    }
  }
  const out = new Set(live);
  if (cand.size) {
    // asked pair by pair (`contactIndex`), from the seeds out
    const ci = contactIndex(parts);
    const queue = [...live];
    while (queue.length) {
      const b = queue.pop()!;
      for (const o of ci.near(b)) {
        if (out.has(o) || !cand.has(o) || !ci.touches(b, o)) continue;
        out.add(o);
        queue.push(o);
      }
    }
  }
  return [...out].sort((a, b) => a - b);
}

// ---- what a lift's stage carries ----------------------------------------------------------------

/** a lift's payload is looked for this far round its tubes, inches */
const LIFT_REACH_IN = 4;
/** a face pushes along the lift when its outward normal is within this (a cosine) of the lift's axis */
const LIFT_PUSH_COS = 0.8;
/** a tube's column is its outer stage's box grown this much across and past its ends, inches */
const LIFT_COLUMN_PAD_IN = 0.3;
const LIFT_COLUMN_END_IN = 1.2;

/**
 * Contact between bodies of `bodies`, worked out only for the pairs asked about (a lift's flood
 * reaches a few hundred of the thousands round it). `along(a, o)`: a vertex of `a` lies within `eps`
 * of a triangle of `o`; the least and the most of those triangles' outward normals along `d` (a unit
 * direction, or one per point: a hinge's motion is round its axis), and how many of those vertices
 * stand only on faces across it (|normal · d| over `LIFT_PUSH_COS`), or null.
 * A body's triangles are turned outward by its own signed volume: a mirrored instance in a STEP file
 * winds the other way round. `near(b)`: the bodies whose boxes come within `eps` of `b`'s.
 */
function lazyContacts(parts: readonly MeshPart[], bodies: ReadonlySet<number>, eps: number, d: V3 | ((x: number, y: number, z: number) => V3)) {
  const dirAt = typeof d === 'function' ? d : (): V3 => d;
  const st = bodyStats(parts);
  // the model's own contact index holds each body's faces, gridded when first asked for (`contactIndex`)
  const ci = contactIndex(parts);
  void eps;
  const nearCache = new Map<number, number[]>();
  const near = (b: number): number[] => {
    let out = nearCache.get(b);
    if (!out) nearCache.set(b, (out = ci.near(b).filter((o) => bodies.has(o))));
    return out;
  };
  const alongCache = new Map<number, [number, number, number] | null>();
  const N = st.n.length;
  const A: V3 = [0, 0, 0];
  const B: V3 = [0, 0, 0];
  const C: V3 = [0, 0, 0];
  const along = (a: number, o: number): [number, number, number] | null => {
    const ck = a * N + o;
    if (alongCache.has(ck)) return alongCache.get(ck)!;
    let r: [number, number, number] | null = null;
    if (bodies.has(a) && bodies.has(o) && a !== o) {
      const F = ci.faces(o);
      const { g, sign, cell, nrm } = F;
      const lo = [0, 1, 2].map((k) => st.min[3 * o + k] - CONTACT_IN);
      const hi = [0, 1, 2].map((k) => st.max[3 * o + k] + CONTACT_IN);
      ci.vertsIn(a, lo, hi, (x, y, z) => {
        const l = g.get(gridKey(Math.floor(x / cell), Math.floor(y / cell), Math.floor(z / cell)));
        if (!l) return false;
        // the vertex stands ACROSS the motion only when every face of `o` it is on does: one on a
        // plate's face and on the edge beside it (two plates lying flat on each other) slides
        let on = false;
        let across = true;
        for (const t of l) {
          if (!onFace(x, y, z, t, F, A, B, C)) continue;
          const nx = nrm[4 * t], ny = nrm[4 * t + 1], nz = nrm[4 * t + 2];
          if (nx === 0 && ny === 0 && nz === 0) continue;
          const dd = dirAt(x, y, z);
          const al = sign * (nx * dd[0] + ny * dd[1] + nz * dd[2]);
          on = true;
          if (Math.abs(al) <= LIFT_PUSH_COS) across = false;
          if (!r) r = [al, al, 0];
          else {
            if (al < r[0]) r[0] = al;
            if (al > r[1]) r[1] = al;
          }
        }
        if (on && across && r) r[2]++;
        return false;
      });
    }
    alongCache.set(ck, r);
    return r;
  };
  return { near, along };
}

/** where body `a` rests on faces of `o` (`lazyContacts`): each such vertex, then each face's outward normal there */
type ContactPoints = Map<number, Float64Array[] | null>;

/** each parts array's contact points (`contactsVia`), shared by every `findStowedArm` asked of it */
const stowedPoints = new WeakMap<readonly MeshPart[], ContactPoints>();
/** a pair's count of contact points pushing across one swing (`contactsVia`'s `across`), and the cap it was counted to */
type AcrossCounts = Map<number, { n: number; cap: number }>;
/** the same, kept with the parts per axle line (its axis and the point the swing is read about) */
const stowedAcross = new WeakMap<readonly MeshPart[], Map<string, AcrossCounts>>();

/**
 * `lazyContacts` for many directions over one model: which vertex stands on which face does not depend on
 * the direction, so it is read once per pair into `points` and only the normals' reading is per direction
 * (`findStowedArm` asks it round every pivot line it tries).
 */
function contactsVia(parts: readonly MeshPart[], points: ContactPoints, bodies: { has(b: number): boolean }, d: (x: number, y: number, z: number) => V3, acrossCache: AcrossCounts = new Map()) {
  const st = bodyStats(parts);
  const ci = contactIndex(parts);
  const N = st.n.length;
  const nearCache = new Map<number, number[]>();
  const near = (b: number): number[] => {
    let out = nearCache.get(b);
    if (!out) nearCache.set(b, (out = ci.near(b).filter((o) => bodies.has(o))));
    return out;
  };
  const A: V3 = [0, 0, 0];
  const B: V3 = [0, 0, 0];
  const C: V3 = [0, 0, 0];
  const pointsOf = (a: number, o: number): Float64Array[] | null => {
    const ck = a * N + o;
    if (points.has(ck)) return points.get(ck)!;
    const out: Float64Array[] = [];
    const F = ci.faces(o);
    const { g, sign, cell, nrm } = F;
    const lo = [0, 1, 2].map((k) => st.min[3 * o + k] - CONTACT_IN);
    const hi = [0, 1, 2].map((k) => st.max[3 * o + k] + CONTACT_IN);
    ci.vertsIn(a, lo, hi, (x, y, z) => {
      const l = g.get(gridKey(Math.floor(x / cell), Math.floor(y / cell), Math.floor(z / cell)));
      if (!l) return false;
      const ns: number[] = [];
      for (const t of l) {
        if (!onFace(x, y, z, t, F, A, B, C)) continue;
        const nx = nrm[4 * t], ny = nrm[4 * t + 1], nz = nrm[4 * t + 2];
        if (nx === 0 && ny === 0 && nz === 0) continue;
        ns.push(sign * nx, sign * ny, sign * nz);
      }
      if (ns.length) out.push(Float64Array.from([x, y, z, ...ns]));
      return false;
    });
    const r = out.length ? out : null;
    points.set(ck, r);
    return r;
  };
  const alongCache = new Map<number, [number, number, number] | null>();
  const along = (a: number, o: number): [number, number, number] | null => {
    const ck = a * N + o;
    if (alongCache.has(ck)) return alongCache.get(ck)!;
    let r: [number, number, number] | null = null;
    const pts = bodies.has(a) && bodies.has(o) && a !== o ? pointsOf(a, o) : null;
    for (const q of pts ?? []) {
      const dd = d(q[0], q[1], q[2]);
      let across = true;
      for (let i = 3; i < q.length; i += 3) {
        const al = q[i] * dd[0] + q[i + 1] * dd[1] + q[i + 2] * dd[2];
        if (Math.abs(al) <= LIFT_PUSH_COS) across = false;
        if (!r) r = [al, al, 0];
        else {
          if (al < r[0]) r[0] = al;
          if (al > r[1]) r[1] = al;
        }
      }
      if (across && r) r[2]++;
    }
    alongCache.set(ck, r);
    return r;
  };
  // whether two bodies touch at all: the first vertex on a face of the other answers it (a dense housing has
  // tens of thousands round its hub), unless the pair was read in full already
  const touchCache = new Map<number, boolean>();
  const meets = (a: number, o: number): boolean => {
    if (points.has(a * N + o)) return !!points.get(a * N + o);
    const F = ci.faces(o);
    const { g, cell } = F;
    const lo = [0, 1, 2].map((k) => st.min[3 * o + k] - CONTACT_IN);
    const hi = [0, 1, 2].map((k) => st.max[3 * o + k] + CONTACT_IN);
    return ci.vertsIn(a, lo, hi, (x, y, z) => {
      const l = g.get(gridKey(Math.floor(x / cell), Math.floor(y / cell), Math.floor(z / cell)));
      if (!l) return false;
      for (const t of l) {
        if (!onFace(x, y, z, t, F, A, B, C)) continue;
        const nx = F.nrm[4 * t], ny = F.nrm[4 * t + 1], nz = F.nrm[4 * t + 2];
        if (nx !== 0 || ny !== 0 || nz !== 0) return true;
      }
      return false;
    });
  };
  const touches = (a: number, o: number): boolean => {
    if (!bodies.has(a) || !bodies.has(o) || a === o) return false;
    const ck = a < o ? a * N + o : o * N + a;
    let t = touchCache.get(ck);
    if (t === undefined) touchCache.set(ck, (t = meets(a, o) || meets(o, a)));
    return t;
  };
  // how many of `a`'s contact points on `o` push across (`along`'s count), counted no further than `cap`: the
  // walk ends there, where `along` reads every vertex of a dense body. A pair read in full is answered by it
  // (each pair's count and the cap it was counted to, `acrossCache`, kept by the caller for the same `d`: one
  // that stopped at a lower cap is counted again)
  const across = (a: number, o: number, cap: number): number => {
    if (!bodies.has(a) || !bodies.has(o) || a === o) return 0;
    const ck = a * N + o;
    if (points.has(ck)) return Math.min(cap, along(a, o)?.[2] ?? 0);
    const had = acrossCache.get(ck);
    if (had && (had.n < had.cap || cap <= had.cap)) return Math.min(had.n, cap);
    const F = ci.faces(o);
    const { g, sign, cell, nrm } = F;
    const lo = [0, 1, 2].map((k) => st.min[3 * o + k] - CONTACT_IN);
    const hi = [0, 1, 2].map((k) => st.max[3 * o + k] + CONTACT_IN);
    let n = 0;
    ci.vertsIn(a, lo, hi, (x, y, z) => {
      const l = g.get(gridKey(Math.floor(x / cell), Math.floor(y / cell), Math.floor(z / cell)));
      if (!l) return false;
      let dd: V3 | null = null;
      let any = false;
      let all = true;
      for (const t of l) {
        if (!onFace(x, y, z, t, F, A, B, C)) continue;
        const nx = nrm[4 * t], ny = nrm[4 * t + 1], nz = nrm[4 * t + 2];
        if (nx === 0 && ny === 0 && nz === 0) continue;
        dd ??= d(x, y, z);
        any = true;
        if (Math.abs(sign * (nx * dd[0] + ny * dd[1] + nz * dd[2])) <= LIFT_PUSH_COS) all = false;
      }
      if (any && all) n++;
      return n >= cap;
    });
    acrossCache.set(ck, { n, cap });
    return n;
  };
  return { near, along, touches, across };
}

/**
 * ⚠️ **WHAT A LIFT'S STAGE CARRIES: WHAT IT WOULD PUSH UP** (owner, 2026-11-07, Offset's robot: "Does
 * the Offset robot work FULLY?" — its FLOWER box, a 15-in chute of rollers hung from the tops of the
 * Box Tube's last stages, stayed on the floor while the tubes rose out of it). The chute reaches from
 * its brackets at the top of the tubes down to the floor, so it is not inside any stage's box, and it
 * rests on the chassis at its foot, so it does not hang in the air either (`ridersOf`).
 *
 * The rule is the motion itself. A stage moving up runs into what is above it: a body it touches
 * through a face looking DOWN at it (a bracket over the tube's end, a part on a ledge of the next), and
 * a body resting on one of its faces looking UP. Those come along, and so does everything they in turn
 * push. What it only slides past (faces looking sideways) or sits on (the chute's foot on the chassis
 * plate under it) stays. Never pushed: another moving part; any stage of any tube, or anything inside
 * a tube's column (a stage's own top plate and guide bearings are that stage's, by `findBoxTubes`); and a
 * body held, across faces looking up or down, by the FIXED stage (a belt clamped to the outer tube) or by
 * one reaching out of the lift's surroundings (the tubes' box grown by `LIFT_REACH_IN`): a linear guide's
 * block on a rail that runs on under the robot. Faces looking sideways only slide past (the chute's front
 * plate beside the chassis's transfer plates). A stage whose push takes half of those surroundings is
 * given nothing: that is the robot, not a payload. Upright lifts only; the innermost stage first, and a
 * body goes to the first stage that pushes it.
 *
 * Measured on Offset's model: the chute, its rollers' plates, its two servos and the belts they drive,
 * and the brackets to the tubes ride the last stage; the plate under the chute and the guided ramp on
 * it, the stages' own top plates and the chassis do not.
 *
 * A spinning part RIDES a payload when most of what it touches outside itself (other moving parts
 * aside) is that payload — a roller's bearings sit in the chute's plates — and what only those parts
 * and the payload hold (the belt round a column's pulleys) rides with them.
 */
export function liftPayload(parts: readonly MeshPart[], groups: readonly MotionGroup[], tubes: readonly BoxTube[]): LiftPayload {
  const out: LiftPayload = { carried: new Map(), riders: new Map() };
  const up = tubes.filter((t) => t.k === 2 && t.stages.length >= 2);
  if (!up.length) return out;
  const st = bodyStats(parts);
  // each slide group's stage, by the tube body its axis is read off
  const stageOf = new Map<number, { t: BoxTube; s: number }>();
  for (const t of up) t.tubes.forEach((b, s) => stageOf.set(b, { t, s }));
  const lifts = groups
    .map((g, gi) => ({ g, gi, at: g.role === 'slide' && g.axisBody !== undefined ? stageOf.get(g.axisBody) : undefined }))
    .filter((x): x is { g: MotionGroup; gi: number; at: { t: BoxTube; s: number } } => !!x.at && x.at.s > 0 && x.g.bodies.length > 0)
    .sort((p, q) => q.at.s - p.at.s || p.gi - q.gi);
  if (!lifts.length) return out;
  const tubeBodies = up.flatMap((t) => t.stages.flat());
  const mo = setMoments(st, tubeBodies);
  const lo: V3 = [mo.min[0] - LIFT_REACH_IN, mo.min[1] - LIFT_REACH_IN, mo.min[2] - LIFT_REACH_IN];
  const hi: V3 = [mo.max[0] + LIFT_REACH_IN, mo.max[1] + LIFT_REACH_IN, mo.max[2] + LIFT_REACH_IN];
  const inside = (b: number): boolean => [0, 1, 2].every((k) => st.min[3 * b + k] >= lo[k] && st.max[3 * b + k] <= hi[k]);
  const overlaps = (b: number): boolean => [0, 1, 2].every((k) => st.min[3 * b + k] <= hi[k] && st.max[3 * b + k] >= lo[k]);
  // what a payload could be: inside the surroundings and in no other moving part (a wheel's rollers are
  // most of a chassis corner's triangles, and no payload is one); and what reaches out of them (the
  // chassis), whose contacts are read too: a body touching one is bolted to the robot (a linear guide's
  // block on its rail, which runs on under the robot)
  const own = new Set(lifts.flatMap((l) => l.g.bodies));
  const moving = new Set(groups.flatMap((g) => g.bodies));
  // the spinning parts that could ride a payload: inside the surroundings, not a wheel
  const spins = groups.map((g, gi) => ({ g, gi })).filter(({ g }) => isSpin(g.role) && g.role !== 'wheel' && g.rideOn === undefined && g.bodies.length > 0 && g.bodies.every(inside));
  const spinBodies = new Set(spins.flatMap(({ g }) => g.bodies));
  const within = new Set<number>();
  const beyond = new Set<number>();
  for (const b of st.ids) {
    if (moving.has(b) && !own.has(b)) continue;
    if (!overlaps(b)) continue;
    if (inside(b)) within.add(b);
    else beyond.add(b);
  }
  const c = lazyContacts(parts, new Set([...within, ...beyond, ...spinBodies]), CONTACT_IN, [0, 0, 1]);
  const touches = (a: number, o: number): boolean => !!c.along(a, o) || !!c.along(o, a);
  // the tubes' own columns: their fittings (a stage's top plate, its guide bearings, an idler) are the
  // stages' by their boxes (`findBoxTubes`), and a payload stands beside them
  const columns = up.map((t) => {
    const m = setMoments(st, t.stages[0]);
    return { min: [m.min[0] - LIFT_COLUMN_PAD_IN, m.min[1] - LIFT_COLUMN_PAD_IN, m.min[2] - LIFT_COLUMN_END_IN], max: [m.max[0] + LIFT_COLUMN_PAD_IN, m.max[1] + LIFT_COLUMN_PAD_IN, m.max[2] + LIFT_COLUMN_END_IN] };
  });
  const inColumn = (b: number): boolean => columns.some((m) => [0, 1, 2].every((k) => st.min[3 * b + k] >= m.min[k] && st.max[3 * b + k] <= m.max[k]));
  const pushes = (a: number, o: number): boolean => {
    const ao = c.along(a, o);
    if (ao && ao[0] < -LIFT_PUSH_COS) return true;
    const oa = c.along(o, a);
    return !!oa && oa[1] > LIFT_PUSH_COS;
  };
  const fixed = new Set(up.flatMap((t) => t.stages[0]));
  const staged = new Set(tubeBodies);
  // held up or down by a fixed body: a contact across faces looking up or down (a block on its rail, a
  // belt clamped to the outer tube). Faces looking sideways only slide past each other as it rises.
  const across = (r: readonly number[] | null): boolean => !!r && (r[0] < -LIFT_PUSH_COS || r[1] > LIFT_PUSH_COS);
  const bolted = (o: number): boolean => c.near(o).some((f) => (fixed.has(f) || beyond.has(f)) && (across(c.along(o, f)) || across(c.along(f, o))));
  const claimed = new Set<number>();
  for (const { g, gi } of lifts) {
    const mine = new Set(g.bodies);
    const carried = new Set<number>();
    const queue = [...g.bodies];
    let robot = false;
    while (queue.length && !robot) {
      const a = queue.pop()!;
      for (const o of c.near(a)) {
        if (mine.has(o) || carried.has(o) || claimed.has(o) || moving.has(o) || staged.has(o) || !within.has(o) || inColumn(o)) continue;
        if (!pushes(a, o) || bolted(o)) continue;
        carried.add(o);
        queue.push(o);
        // half the lift's surroundings is the robot, not a payload
        if (2 * carried.size > within.size) {
          robot = true;
          break;
        }
      }
    }
    if (robot || !carried.size) continue;
    for (const b of carried) claimed.add(b);
    out.carried.set(gi, carried);
  }
  if (!out.carried.size) return out;
  // the spinning parts on a payload: most of what they touch outside themselves (other moving parts
  // aside) is that payload — a roller's bearings sit in the chute's plates, and the belt that drives the
  // column touches only its pulleys
  const owner = new Map<number, number>();
  for (const [gi, bodies] of out.carried) for (const b of bodies) owner.set(b, gi);
  const riding = new Set<number>();
  for (const { g, gi } of spins) {
    const mine = new Set(g.bodies);
    const votes = new Map<number, number>();
    let other = 0;
    const seen = new Set<number>();
    for (const b of g.bodies)
      for (const o of c.near(b)) {
        if (mine.has(o) || seen.has(o) || spinBodies.has(o) || !touches(b, o)) continue;
        seen.add(o);
        const at = owner.get(o);
        if (at !== undefined) votes.set(at, (votes.get(at) ?? 0) + 1);
        else if (!moving.has(o)) other++;
      }
    let best = -1;
    let most = 0;
    for (const [at, n] of votes) if (n > most) (best = at), (most = n);
    if (best >= 0 && most > other) {
      out.riders.set(gi, best);
      for (const b of g.bodies) riding.add(b);
    }
  }
  // ...and what only those parts and the payload hold (the belt round a column's pulleys): it rides
  // the same stage, unless it is bolted to the robot
  for (const { g, gi } of spins) {
    const at = out.riders.get(gi);
    if (at === undefined) continue;
    const add = out.carried.get(at)!;
    for (const b of g.bodies)
      for (const o of c.near(b)) {
        if (moving.has(o) || claimed.has(o) || !within.has(o) || inColumn(o) || bolted(o) || !touches(b, o)) continue;
        const holds = c.near(o).filter((x) => x !== o && touches(o, x));
        if (holds.every((x) => riding.has(x) || owner.has(x) || own.has(x))) {
          add.add(o);
          claimed.add(o);
          owner.set(o, at);
        }
      }
  }
  return out;
}

/** what `liftPayload` finds: the bodies each lift stage carries (by group index), and the spinning
 *  groups that ride one (group index → the stage's group index) */
export interface LiftPayload {
  carried: Map<number, Set<number>>;
  riders: Map<number, number>;
}

/** a moving group's riders are looked for this far round its box, inches */
const RIDER_PAD_IN = 1.5;
/** the roles whose groups carry what is bolted to them (a spinning part's own hardware is its axle's) */
const CARRIER_ROLES: readonly MotionRole[] = ['turret', 'ramp', 'fold', 'swing', 'slide'];

/**
 * ⚠️ **WHAT A MOVING PART CARRIES THAT ITS GROUP DOES NOT HOLD** (owner, 2026-11-06: "there are
 * floating parts"). Each finder picks its members its own way (a turret by reach above its ring, a
 * deployed part by contact inside one member's box), and what those rules miss stays put when the
 * part moves, hanging in the air: screws hanging under a turret's ring, or a ramp's crossbar, which runs
 * between its two arms and so lies in neither arm's box. Here, round each group of a \`CARRIER_ROLES\`
 * role (its box grown by \`RIDER_PAD_IN\`), the bodies in no moving group are split into clusters by
 * contact (\`touchingPairs\`). A cluster with a member that reaches out of that box is the robot,
 * bolted elsewhere; a cluster wholly inside it that touches the group is carried by it, and joins it.
 * One that touches nothing is a floating part, which \`findFloatingParts\` reports. \`only\` limits it
 * to those groups (the found ones: a row the player edited is theirs). \`fixed\`: bodies known to stay
 * with the robot (an intake's own arm beside a flower ramp, \`findIntakeArm\`), so a cluster joining
 * one is the robot too. The bodies to add, per group.
 */
export function ridersOf(parts: readonly MeshPart[], groups: readonly MotionGroup[], only?: ReadonlySet<number>, fixed?: ReadonlySet<number>): Map<number, number[]> {
  const st = bodyStats(parts);
  const moving = new Set(groups.flatMap((g) => g.bodies));
  const out = new Map<number, number[]>();
  groups.forEach((g, gi) => {
    if ((only && !only.has(gi)) || !CARRIER_ROLES.includes(g.role) || !g.bodies.length) return;
    const mo = setMoments(st, g.bodies);
    const lo = [0, 1, 2].map((k) => mo.min[k] - RIDER_PAD_IN);
    const hi = [0, 1, 2].map((k) => mo.max[k] + RIDER_PAD_IN);
    const mine = new Set(g.bodies);
    const near: number[] = [];
    for (const b of st.ids) {
      if (moving.has(b)) continue;
      if ([0, 1, 2].every((k) => st.min[3 * b + k] <= hi[k] && st.max[3 * b + k] >= lo[k])) near.push(b);
    }
    if (!near.length) return;
    const nearSet = new Set(near);
    const inside = (b: number): boolean => [0, 1, 2].every((k) => st.min[3 * b + k] >= lo[k] && st.max[3 * b + k] <= hi[k]);
    // asked pair by pair (`contactIndex`): a cluster starts only at a body touching the group, and is
    // given up at its first member reaching out of the box (the robot: everything after it is too)
    const ci = contactIndex(parts);
    const bolted = new Set<number>(fixed);
    const seen = new Set<number>();
    const add: number[] = [];
    for (const start of near) {
      if (seen.has(start) || bolted.has(start) || !inside(start) || !ci.near(start).some((o) => mine.has(o) && ci.touches(start, o))) continue;
      const cluster: number[] = [];
      const queue = [start];
      seen.add(start);
      let out = false;
      while (queue.length && !out) {
        const b = queue.pop()!;
        cluster.push(b);
        if (bolted.has(b) || !inside(b)) {
          out = true;
          break;
        }
        for (const o of ci.near(b)) {
          if (!(nearSet.has(o) || fixed?.has(o)) || !ci.touches(b, o)) continue;
          // a cluster given up already is the robot, and so is this one, joined to it
          if (bolted.has(o)) {
            out = true;
            break;
          }
          if (seen.has(o)) continue;
          seen.add(o);
          queue.push(o);
        }
      }
      if (out) for (const b of [...cluster, ...queue]) bolted.add(b);
      else add.push(...cluster);
    }
    if (add.length) out.set(gi, add.sort((a, b) => a - b));
  });
  return out;
}

// ---- contact: which bodies touch -------------------------------------------------------------------

/**
 * Two bodies TOUCH when a vertex of one is within this of a triangle of the other, inches. A CAD
 * assembly's mated faces coincide (a screw head on a plate, a bearing in its bore: thousandths of an
 * inch apart in the occt mesh); a part that turns has clearance. The tessellation (0.5 mm chords) and
 * the Light simplification move a surface by a few hundredths.
 */
export const CONTACT_IN = 0.04;
/** the contact grid's cell, inches */
const CONTACT_CELL_IN = 0.3;

/** the distance from (px, py, pz) to the triangle a, b, c (closest point, Ericson's regions) */
function pointTriangle(px: number, py: number, pz: number, a: V3, b: V3, c: V3): number {
  const ab = sub(b, a);
  const ac = sub(c, a);
  const ap: V3 = [px - a[0], py - a[1], pz - a[2]];
  const d1 = dot(ab, ap);
  const d2 = dot(ac, ap);
  if (d1 <= 0 && d2 <= 0) return Math.hypot(ap[0], ap[1], ap[2]);
  const bp: V3 = [px - b[0], py - b[1], pz - b[2]];
  const d3 = dot(ab, bp);
  const d4 = dot(ac, bp);
  if (d3 >= 0 && d4 <= d3) return Math.hypot(bp[0], bp[1], bp[2]);
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) {
    const v = d1 / (d1 - d3);
    return Math.hypot(ap[0] - v * ab[0], ap[1] - v * ab[1], ap[2] - v * ab[2]);
  }
  const cp: V3 = [px - c[0], py - c[1], pz - c[2]];
  const d5 = dot(ab, cp);
  const d6 = dot(ac, cp);
  if (d6 >= 0 && d5 <= d6) return Math.hypot(cp[0], cp[1], cp[2]);
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) {
    const w = d2 / (d2 - d6);
    return Math.hypot(ap[0] - w * ac[0], ap[1] - w * ac[1], ap[2] - w * ac[2]);
  }
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
    const w = (d4 - d3) / (d4 - d3 + (d5 - d6));
    return Math.hypot(bp[0] - w * (c[0] - b[0]), bp[1] - w * (c[1] - b[1]), bp[2] - w * (c[2] - b[2]));
  }
  const den = 1 / (va + vb + vc);
  const v = vb * den;
  const w = vc * den;
  return Math.hypot(ap[0] - ab[0] * v - ac[0] * w, ap[1] - ab[1] * v - ac[1] * w, ap[2] - ab[2] * v - ac[2] * w);
}

/**
 * Which of `bodies` TOUCH each other (`eps`, both ways: a vertex of either within `eps` of a triangle
 * of the other), as each body's set of the others. One pass over the triangles collects those of
 * `bodies`; they go into a grid, and each body's vertices are tested against the triangles of the
 * others in their cell. Bodies whose boxes are further apart than `eps` are never compared.
 */
export function touchingPairs(parts: readonly MeshPart[], bodies: ReadonlySet<number>, eps: number): Map<number, Set<number>> {
  const st = bodyStats(parts);
  const out = new Map<number, Set<number>>();
  if (bodies.size < 2) return out;
  const want = new Uint8Array(st.n.length);
  for (const b of bodies) if (b < st.n.length) want[b] = 1;
  // the triangles of `bodies`: part, its three vertices (an unindexed part's are 3t, 3t+1, 3t+2)
  const triPart: number[] = [];
  const triV: number[] = [];
  const triBody: number[] = [];
  parts.forEach((p, pi) => {
    if (!p.body) return;
    const ix = p.indices;
    const n = ix ? ix.length : p.positions.length / 3;
    for (let t = 0; t + 2 < n; t += 3) {
      const v0 = ix ? ix[t] : t;
      const b = p.body[v0];
      if (want[b]) {
        triPart.push(pi);
        triV.push(v0, ix ? ix[t + 1] : t + 1, ix ? ix[t + 2] : t + 2);
        triBody.push(b);
      }
    }
  });
  const cell = Math.max(CONTACT_CELL_IN, 2 * eps);
  // a number per cell (a model far out of range only shares cells, and every pair is still measured)
  const key = (i: number, j: number, k: number): number => ((i & 2047) * 2048 + (j & 2047)) * 2048 + (k & 2047);
  const grid = new Map<number, number[]>();
  const corner = (pi: number, v: number): V3 => {
    const a = parts[pi].positions;
    return [a[3 * v], a[3 * v + 1], a[3 * v + 2]];
  };
  for (let t = 0; t < triPart.length; t++) {
    const A = corner(triPart[t], triV[3 * t]);
    const B = corner(triPart[t], triV[3 * t + 1]);
    const C = corner(triPart[t], triV[3 * t + 2]);
    const lo = [0, 1, 2].map((k) => Math.floor((Math.min(A[k], B[k], C[k]) - eps) / cell));
    const hi = [0, 1, 2].map((k) => Math.floor((Math.max(A[k], B[k], C[k]) + eps) / cell));
    for (let i = lo[0]; i <= hi[0]; i++)
      for (let j = lo[1]; j <= hi[1]; j++)
        for (let k = lo[2]; k <= hi[2]; k++) {
          const kk = key(i, j, k);
          const l = grid.get(kk);
          if (l) l.push(t);
          else grid.set(kk, [t]);
        }
  }
  const near = (a: number, b: number): boolean => [0, 1, 2].every((k) => st.min[3 * a + k] <= st.max[3 * b + k] + eps && st.min[3 * b + k] <= st.max[3 * a + k] + eps);
  const link = (a: number, b: number): void => {
    let s = out.get(a);
    if (!s) out.set(a, (s = new Set()));
    s.add(b);
    let r = out.get(b);
    if (!r) out.set(b, (r = new Set()));
    r.add(a);
  };
  eachVertex(parts, bodies, (x, y, z, b) => {
    const l = grid.get(key(Math.floor(x / cell), Math.floor(y / cell), Math.floor(z / cell)));
    if (!l) return;
    const mine = out.get(b);
    for (const t of l) {
      const o = triBody[t];
      if (o === b || mine?.has(o) || !near(b, o)) continue;
      const pi = triPart[t];
      if (pointTriangle(x, y, z, corner(pi, triV[3 * t]), corner(pi, triV[3 * t + 1]), corner(pi, triV[3 * t + 2])) <= eps) link(b, o);
    }
  });
  return out;
}

// ---- contact on demand ---------------------------------------------------------------------------

/** the bodies' boxes are gridded this coarse for `ContactIndex.near`, inches */
const NEAR_CELL_IN = 1;

/**
 * CONTACT, ASKED PAIR BY PAIR (`touchingPairs`' rule: a vertex of one within `CONTACT_IN` of a
 * triangle of the other), answered once and remembered for the model (memoised on `parts`).
 *
 * ⚠️ **WHY THIS EXISTS: THE IMPORTER FROZE FOR 3½ MINUTES** (owner, 2026-11-08: "It is so laggy once I
 * import and it freezes and i cant click any buttons"). Profiled on Offset's robot, the moving-part
 * search was one 205-s task on the page's thread, nearly all of it `touchingPairs` over every pair of
 * bodies in a big box: the riders pass (104 s, a Box Tube's stage with its payload is most of the back
 * of the robot), the ring test under the intake-stage search (81 s, asked again for every candidate
 * axle) and the turret's piece filter (18 s). Each of them needs a handful of pairs, and most can stop
 * at the first contact that settles it. Here a body's triangles are gridded only when it is first
 * asked about, and a pair is tested only when asked.
 */
export interface ContactIndex {
  /** the bodies whose boxes come within `CONTACT_IN` of `b`'s */
  near(b: number): readonly number[];
  /** `a` and `o` touch */
  touches(a: number, o: number): boolean;
  /** `o`'s triangles: corners (9 per triangle), their grid (cells of `cell` inches, keyed by `gridKey`),
   *  and the sign that turns their normals outward (the body's signed volume: a mirrored STEP instance
   *  winds the other way round) */
  faces(o: number): Faces;
  /** each vertex of `a` inside the box `lo`..`hi`, until `f` answers true (then true) */
  vertsIn(a: number, lo: readonly number[], hi: readonly number[], f: (x: number, y: number, z: number) => boolean): boolean;
}

/** a grid cell's key (a model far out of range only shares cells; every pair is still measured) */
function gridKey(i: number, j: number, k: number): number {
  return ((i & 2047) * 2048 + (j & 2047)) * 2048 + (k & 2047);
}

/** a body's triangles as `ContactIndex.faces` gives them: corners (9 per triangle), unit normals with
 *  each plane's offset (4; a degenerate triangle's normal is zero), boxes (6: min then max), a grid over
 *  them (cells of `cell` inches by `gridKey`), and the sign that turns the normals outward (the body's
 *  signed volume: a mirrored STEP instance winds the other way round; 0 until asked for) */
export interface Faces {
  c: Float64Array;
  nrm: Float64Array;
  bb: Float64Array;
  g: Map<number, number[]>;
  sign: number;
  cell: number;
}

/** triangle `n`'s unit normal, plane offset and box, from its corners in `c` */
function faceFacts(c: Float64Array, n: number, nrm: Float64Array, bb: Float64Array): void {
  const o = 9 * n;
  const ux = c[o + 3] - c[o], uy = c[o + 4] - c[o + 1], uz = c[o + 5] - c[o + 2];
  const vx = c[o + 6] - c[o], vy = c[o + 7] - c[o + 1], vz = c[o + 8] - c[o + 2];
  let nx = uy * vz - uz * vy;
  let ny = uz * vx - ux * vz;
  let nz = ux * vy - uy * vx;
  const len = Math.hypot(nx, ny, nz);
  if (len > 1e-12) ((nx /= len), (ny /= len), (nz /= len));
  else nx = ny = nz = 0;
  nrm[4 * n] = nx;
  nrm[4 * n + 1] = ny;
  nrm[4 * n + 2] = nz;
  nrm[4 * n + 3] = nx * c[o] + ny * c[o + 1] + nz * c[o + 2];
  for (let k = 0; k < 3; k++) {
    bb[6 * n + k] = Math.min(c[o + k], c[o + 3 + k], c[o + 6 + k]);
    bb[6 * n + 3 + k] = Math.max(c[o + k], c[o + 3 + k], c[o + 6 + k]);
  }
}

/** the point lies within `CONTACT_IN` of triangle `t`: its box and its plane first, which turn away
 *  most of the triangles a cell holds, then the exact distance (`A`..`C`: scratch) */
function onFace(x: number, y: number, z: number, t: number, F: Faces, A: V3, B: V3, C: V3): boolean {
  const e = CONTACT_IN;
  const b = F.bb;
  if (x < b[6 * t] - e || y < b[6 * t + 1] - e || z < b[6 * t + 2] - e || x > b[6 * t + 3] + e || y > b[6 * t + 4] + e || z > b[6 * t + 5] + e) return false;
  const nr = F.nrm;
  const nx = nr[4 * t], ny = nr[4 * t + 1], nz = nr[4 * t + 2];
  if ((nx !== 0 || ny !== 0 || nz !== 0) && Math.abs(nx * x + ny * y + nz * z - nr[4 * t + 3]) > e) return false;
  const c = F.c;
  for (let q = 0; q < 3; q++) ((A[q] = c[9 * t + q]), (B[q] = c[9 * t + 3 + q]), (C[q] = c[9 * t + 6 + q]));
  return pointTriangle(x, y, z, A, B, C) <= e;
}

const contactCache = new WeakMap<readonly MeshPart[], ContactIndex>();

export function contactIndex(parts: readonly MeshPart[]): ContactIndex {
  const hit = contactCache.get(parts);
  if (hit) return hit;
  const st = bodyStats(parts);
  const N = st.n.length;
  const eps = CONTACT_IN;
  const key = gridKey;
  // each body's triangles: runs of consecutive triangles of one body in one part, laid out per body
  let triStart: Uint32Array | null = null;
  let triPart: Uint32Array;
  let triT0: Uint32Array;
  let triT1: Uint32Array;
  const triRuns = (): void => {
    if (triStart) return;
    let runs = 0;
    for (const p of parts) {
      if (!p.body) continue;
      const ix = p.indices;
      const n = (ix ? ix.length : p.positions.length / 3) / 3;
      let prev = -1;
      for (let t = 0; t < n; t++) {
        const b = p.body[ix ? ix[3 * t] : 3 * t];
        if (b !== prev) (runs++, (prev = b));
      }
    }
    const perBody = new Uint32Array(N + 1);
    const rb = new Uint32Array(runs);
    const rp = new Uint32Array(runs);
    const r0 = new Uint32Array(runs);
    const r1 = new Uint32Array(runs);
    let r = -1;
    parts.forEach((p, pi) => {
      if (!p.body) return;
      const ix = p.indices;
      const n = (ix ? ix.length : p.positions.length / 3) / 3;
      let prev = -1;
      for (let t = 0; t < n; t++) {
        const b = p.body[ix ? ix[3 * t] : 3 * t];
        if (b !== prev) {
          r++;
          rb[r] = b;
          rp[r] = pi;
          r0[r] = t;
          perBody[b + 1]++;
          prev = b;
        }
        r1[r] = t + 1;
      }
    });
    for (let b = 0; b < N; b++) perBody[b + 1] += perBody[b];
    const fill = perBody.slice(0, N);
    triPart = new Uint32Array(runs);
    triT0 = new Uint32Array(runs);
    triT1 = new Uint32Array(runs);
    for (let i = 0; i < runs; i++) {
      const at = fill[rb[i]]++;
      triPart[at] = rp[i];
      triT0[at] = r0[i];
      triT1[at] = r1[i];
    }
    triStart = perBody;
  };
  // a body's triangles' corners, and a grid over them, made when it is first asked about
  const grids = new Map<number, Faces>();
  const cell = Math.max(CONTACT_CELL_IN, 2 * eps);
  const gridOf = (o: number): Faces => {
    const had = grids.get(o);
    if (had) return had;
    triRuns();
    let count = 0;
    for (let i = triStart![o]; i < triStart![o + 1]; i++) count += triT1[i] - triT0[i];
    const c = new Float64Array(9 * count);
    const nrm = new Float64Array(4 * count);
    const bb = new Float64Array(6 * count);
    const g = new Map<number, number[]>();
    let n = 0;
    for (let i = triStart![o]; i < triStart![o + 1]; i++) {
      const p = parts[triPart[i]];
      const a = p.positions;
      const ix = p.indices;
      for (let t = triT0[i]; t < triT1[i]; t++, n++) {
        for (let k = 0; k < 3; k++) {
          const v = ix ? ix[3 * t + k] : 3 * t + k;
          c[9 * n + 3 * k] = a[3 * v];
          c[9 * n + 3 * k + 1] = a[3 * v + 1];
          c[9 * n + 3 * k + 2] = a[3 * v + 2];
        }
        faceFacts(c, n, nrm, bb);
        const lo = [0, 1, 2].map((k) => Math.floor((bb[6 * n + k] - eps) / cell));
        const hi = [0, 1, 2].map((k) => Math.floor((bb[6 * n + 3 + k] + eps) / cell));
        for (let x = lo[0]; x <= hi[0]; x++)
          for (let y = lo[1]; y <= hi[1]; y++)
            for (let z = lo[2]; z <= hi[2]; z++) {
              const kk = key(x, y, z);
              const l = g.get(kk);
              if (l) l.push(n);
              else g.set(kk, [n]);
            }
      }
    }
    const made: Faces = { c, g, nrm, bb, sign: 0, cell };
    grids.set(o, made);
    return made;
  };
  const boxesMeet = (a: number, o: number): boolean => [0, 1, 2].every((k) => st.min[3 * a + k] <= st.max[3 * o + k] + eps && st.min[3 * o + k] <= st.max[3 * a + k] + eps);
  // each body's vertices, gridded coarsely when first asked for: a check against a neighbour reads only
  // the vertices inside the neighbour's box (a 16-in plate has tens of thousands)
  const VERT_CELL_IN = 1;
  const verts = new Map<number, { p: Float64Array; g: Map<number, number[]> | null }>();
  const vertsOf = (a: number): { p: Float64Array; g: Map<number, number[]> | null } => {
    const had = verts.get(a);
    if (had) return had;
    const p = new Float64Array(3 * (st.n[a] || 0));
    let n = 0;
    for (let k = st.runStart[a]; k < st.runStart[a + 1]; k++) {
      const run = st.runIdx[k];
      const pos = parts[st.runPart[run]].positions;
      for (let v = st.runFrom[run]; v < st.runTo[run]; v++, n++) ((p[3 * n] = pos[3 * v]), (p[3 * n + 1] = pos[3 * v + 1]), (p[3 * n + 2] = pos[3 * v + 2]));
    }
    let g: Map<number, number[]> | null = null;
    if (n > 256) {
      g = new Map();
      for (let i = 0; i < n; i++) {
        const kk = key(Math.floor(p[3 * i] / VERT_CELL_IN), Math.floor(p[3 * i + 1] / VERT_CELL_IN), Math.floor(p[3 * i + 2] / VERT_CELL_IN));
        const l = g.get(kk);
        if (l) l.push(i);
        else g.set(kk, [i]);
      }
    }
    const made = { p, g };
    verts.set(a, made);
    return made;
  };
  const vertsIn = (a: number, lo: readonly number[], hi: readonly number[], f: (x: number, y: number, z: number) => boolean): boolean => {
    const { p, g } = vertsOf(a);
    const test = (i: number): boolean => {
      const x = p[3 * i];
      const y = p[3 * i + 1];
      const z = p[3 * i + 2];
      return x >= lo[0] && y >= lo[1] && z >= lo[2] && x <= hi[0] && y <= hi[1] && z <= hi[2] && f(x, y, z);
    };
    if (!g) {
      for (let i = 0; i < p.length / 3; i++) if (test(i)) return true;
      return false;
    }
    const c0 = [0, 1, 2].map((k) => Math.floor(Math.max(lo[k], st.min[3 * a + k]) / VERT_CELL_IN));
    const c1 = [0, 1, 2].map((k) => Math.floor(Math.min(hi[k], st.max[3 * a + k]) / VERT_CELL_IN));
    for (let x = c0[0]; x <= c1[0]; x++)
      for (let y = c0[1]; y <= c1[1]; y++)
        for (let z = c0[2]; z <= c1[2]; z++) for (const i of g.get(key(x, y, z)) ?? []) if (test(i)) return true;
    return false;
  };
  // a vertex of `a` on a triangle of `o`; the first one found answers
  const onIt = (a: number, o: number): boolean => {
    const F = gridOf(o);
    const g = F.g;
    const lo = [0, 1, 2].map((k) => st.min[3 * o + k] - eps);
    const hi = [0, 1, 2].map((k) => st.max[3 * o + k] + eps);
    const A: V3 = [0, 0, 0];
    const B: V3 = [0, 0, 0];
    const C: V3 = [0, 0, 0];
    return vertsIn(a, lo, hi, (x, y, z) => {
      const l = g.get(key(Math.floor(x / cell), Math.floor(y / cell), Math.floor(z / cell)));
      if (!l) return false;
      for (const t of l) if (onFace(x, y, z, t, F, A, B, C)) return true;
      return false;
    });
  };
  const pairs = new Map<number, boolean>();
  const touches = (a: number, o: number): boolean => {
    if (a === o || a >= N || o >= N || !st.n[a] || !st.n[o] || !boxesMeet(a, o)) return false;
    const k = a < o ? a * N + o : o * N + a;
    const had = pairs.get(k);
    if (had !== undefined) return had;
    const yes = onIt(a, o) || onIt(o, a);
    pairs.set(k, yes);
    return yes;
  };
  // the bodies' boxes in a coarse grid
  let boxGrid: Map<number, number[]> | null = null;
  const nearCache = new Map<number, number[]>();
  const near = (b: number): readonly number[] => {
    const had = nearCache.get(b);
    if (had) return had;
    if (!boxGrid) {
      boxGrid = new Map();
      for (const o of st.ids) {
        const lo = [0, 1, 2].map((k) => Math.floor(st.min[3 * o + k] / NEAR_CELL_IN));
        const hi = [0, 1, 2].map((k) => Math.floor(st.max[3 * o + k] / NEAR_CELL_IN));
        for (let x = lo[0]; x <= hi[0]; x++)
          for (let y = lo[1]; y <= hi[1]; y++)
            for (let z = lo[2]; z <= hi[2]; z++) {
              const kk = key(x, y, z);
              const l = boxGrid.get(kk);
              if (l) l.push(o);
              else boxGrid.set(kk, [o]);
            }
      }
    }
    const out = new Set<number>();
    if (b < N && st.n[b]) {
      const lo = [0, 1, 2].map((k) => Math.floor((st.min[3 * b + k] - eps) / NEAR_CELL_IN));
      const hi = [0, 1, 2].map((k) => Math.floor((st.max[3 * b + k] + eps) / NEAR_CELL_IN));
      for (let x = lo[0]; x <= hi[0]; x++)
        for (let y = lo[1]; y <= hi[1]; y++)
          for (let z = lo[2]; z <= hi[2]; z++) for (const o of boxGrid.get(key(x, y, z)) ?? []) if (o !== b && boxesMeet(b, o)) out.add(o);
    }
    const list = [...out];
    nearCache.set(b, list);
    return list;
  };
  const faces = (o: number): Faces => {
    const F = gridOf(o);
    if (F.sign === 0) {
      const c = F.c;
      let vol = 0;
      for (let q = 0; q + 8 < c.length; q += 9) vol += c[q] * (c[q + 4] * c[q + 8] - c[q + 5] * c[q + 7]) - c[q + 1] * (c[q + 3] * c[q + 8] - c[q + 5] * c[q + 6]) + c[q + 2] * (c[q + 3] * c[q + 7] - c[q + 4] * c[q + 6]);
      F.sign = vol < 0 ? -1 : 1;
    }
    return F;
  };
  const made: ContactIndex = { near, touches, faces, vertsIn };
  contactCache.set(parts, made);
  return made;
}

/** the setup keys a fold depends on: what `orientKey` adds so a new fold re-measures */
export function foldKey(motion: readonly MotionGroup[] | undefined): string {
  if (!motion || !motion.some((g) => isHinge(g.role) && g.bodies.length)) return '';
  return JSON.stringify(
    // (a part the player put on another rides a fold whatever it is: `planFolds`)
    motion.map((g) =>
      isHinge(g.role)
        ? [g.role, g.bodies, g.filePose ?? 'deployed', g.foldDeg ?? null, g.deployDeg ?? null, ...(g.axisBody !== undefined ? [g.axisBody] : []), ...(g.flip ? ['flip'] : [])]
        : g.rideOn !== undefined
          ? [g.bodies, 'on', g.rideOn]
          : isSpin(g.role)
            ? [g.bodies]
            : [],
    ),
  );
}

// ---- what the measurement reports ----------------------------------------------------------------

/**
 * The moving parts as measured (`MotionPart`): MODEL frame, STARTING pose (`modelParts` is already
 * folded), each with its axis turned so a positive turn is its role's own sense. `plans` are the
 * folds `orientParts` made (rotated frame) and `t` that frame's shift to the model frame.
 */
export function deriveMotion(modelParts: readonly MeshPart[], motion: readonly MotionGroup[], plans: readonly FoldPlan[], t: V3): MotionPart[] {
  const st = bodyStats(modelParts);
  const out: MotionPart[] = [];
  const index = new Map<number, number>(); // setup index → output index
  const rideOn = new Map<number, number>(); // setup index → carrier setup index
  // a part the player put on another (an arm on a slide) rides it, whatever the geometry says
  motion.forEach((g, gi) => {
    if (g.rideOn !== undefined && Number.isInteger(g.rideOn) && g.rideOn !== gi && motion[g.rideOn]?.bodies.length) rideOn.set(gi, g.rideOn);
  });
  for (const p of plans) for (const r of p.riders) if (!rideOn.has(r)) rideOn.set(r, p.group);
  // turrets carry what is inside them (a flywheel on a turret)
  motion.forEach((g, gi) => {
    if (g.role !== 'turret' || !g.bodies.length) return;
    const mo = setMoments(st, g.bodies);
    motion.forEach((o, oi) => {
      // (a gear geared to the turret is the frame's: it turns as the turret turns past it, `findTurretGears`)
      if (oi === gi || !isSpin(o.role) || rideOn.has(oi) || !o.bodies.length || o.follows?.group === gi) return;
      const c = boxCentre(setMoments(st, o.bodies));
      if ([0, 1, 2].every((k) => c[k] >= mo.min[k] - 0.5 && c[k] <= mo.max[k] + 0.5)) rideOn.set(oi, gi);
    });
  });
  // a gear or a pulley the finders found keeps its distance from the part it follows, so it rides what that
  // part rides (a pulley belted to a flywheel on a turret), unless it follows the carrier itself
  for (let pass = 0; pass < motion.length; pass++) {
    let more = false;
    motion.forEach((o, oi) => {
      const lead = o.follows?.group;
      if (!o.found || lead === undefined || rideOn.has(oi) || !isSpin(o.role) || !o.bodies.length) return;
      const carrier = rideOn.get(lead);
      if (carrier === undefined || carrier === oi || o.follows?.group === carrier) return;
      rideOn.set(oi, carrier);
      more = true;
    });
    if (!more) break;
  }
  motion.forEach((g, gi) => {
    const bodies = g.bodies.filter((b) => b < st.n.length && st.n[b] > 0);
    if (!bodies.length) return;
    let part: MotionPart | null = null;
    if (isJoint(g.role)) {
      part = jointPart(modelParts, st, g, gi, bodies);
      if (!part) return;
    } else if (isHinge(g.role)) {
      const plan = plans.find((p) => p.group === gi);
      if (!plan) return;
      part = { role: g.role, bodies, pivot: add(plan.hinge, t), axis: plan.axis, radius: 0, deploy: plan.deploy, parent: -1, group: gi };
      // a fold the player gave a drive deploys in a match as that drive goes (the 3D scene, `poseImportMotion`)
      if (g.role === 'fold' && g.drive) part.drive = g.drive;
    } else if (g.role === 'turret') {
      const mo = setMoments(st, bodies);
      // it turns about its ring, not the middle of its box: a launcher stands off the ring's axis, and
      // a turret turned in the file has its box off it too, so it swung wide as it turned
      // ...or about the bearing the player picked (`axisBody`): that part's centre in plan
      const ab = g.axisBody !== undefined && g.axisBody < st.n.length && st.n[g.axisBody] > 0 ? boxCentre(setMoments(st, [g.axisBody])) : null;
      const ring = ab ? null : ringIn(modelParts, st, bodies);
      const pivot: V3 = ab ? [ab[0], ab[1], mo.min[2]] : ring ? [ring[0], ring[1], mo.min[2]] : [(mo.min[0] + mo.max[0]) / 2, (mo.min[1] + mo.max[1]) / 2, mo.min[2]];
      part = { role: 'turret', bodies, pivot, axis: [0, 0, 1], radius: 0, deploy: 0, parent: -1, group: gi };
    } else {
      // on its shaft's line, position and direction (`spinLine`); or on the axle the player picked (`axisBody`):
      // that part's round axis, with the part's own radius about it
      // ...or on the line through the two parts the player picked (`axisLine`), read first
      const ln = axleLine(st, g, bodies);
      const ab = !ln && g.axisBody !== undefined && g.axisBody < st.n.length && st.n[g.axisBody] > 0 ? fitRound(modelParts, [g.axisBody]) : null;
      const lf = ln ? { axis: ln.axis, pivot: ln.pivot, radius: fitRound(modelParts, bodies, ln.axis)?.radius ?? 0 } : null;
      const on = lf ? { ...lf, fit: lf } : ab ? { axis: ab.axis, pivot: ab.pivot, radius: fitRound(modelParts, bodies, ab.axis)?.radius ?? ab.radius, fit: ab } : spinLine(modelParts, bodies, g.role);
      if (!on) return;
      const fit = on.fit;
      let axis = on.axis;
      const t3 = cross(axis, [0, 0, 1]); // a positive turn moves the part's BOTTOM along −t3 and its TOP along +t3
      let sense = 1;
      if (g.role === 'wheel') sense = t3[0] < -1e-9 || (Math.abs(t3[0]) <= 1e-9 && t3[1] < 0) ? -1 : 1;
      // ⚠️ AN UPRIGHT ROLLER HAS A SENSE TOO (2026-12-03): its face toward the centreline moves toward
      // the robot's middle, as a lying roller's contact face does, so a mirrored pair turns opposite
      // ways. It used to keep whatever sign the fit gave, so a pair could turn the same way, or each
      // way by the file's own vertex order. On the centreline it points up.
      else if (g.role === 'roller' && Math.abs(axis[2]) > 0.7) {
        const [px, py] = fit.pivot;
        sense = (Math.abs(px) > 0.1 && Math.abs(py) > 0.1 ? axis[2] * px * py > 0 : axis[2] < 0) ? -1 : 1;
      } else if (g.role === 'roller') sense = t3[0] * fit.pivot[0] + t3[1] * fit.pivot[1] >= 0 ? 1 : -1;
      else if (g.role === 'flywheel') sense = Math.abs(axis[2]) > 0.7 ? 1 : t3[0] >= 0 ? 1 : -1;
      axis = scale(axis, sense);
      part = { role: g.role, bodies, pivot: on.pivot, axis, radius: on.radius, deploy: 0, parent: -1, group: gi };
    }
    // (a hinge's flip is in its plan: it folds and deploys the other way, `planFolds`)
    if (g.flip && !isHinge(g.role)) part.axis = scale(part.axis, -1);
    if (g.corner !== undefined) part.corner = g.corner;
    index.set(gi, out.length);
    out.push(part);
  });
  // parents, once every part has its index; a chain that comes back on itself is cut where it closes
  for (const [gi, carrier] of rideOn) {
    const i = index.get(gi);
    const c = index.get(carrier);
    if (i !== undefined && c !== undefined) out[i].parent = c;
  }
  out.forEach((p, i) => {
    let at = p.parent;
    for (let n = 0; at >= 0 && n <= out.length; n++) {
      if (at === i) {
        p.parent = -1;
        break;
      }
      at = out[at].parent;
    }
  });
  // gearing: a part that follows another moves as it does, times the ratio (never itself, never a
  // loop: a follow that comes back round is dropped)
  motion.forEach((g, gi) => {
    const i = index.get(gi);
    const f = g.follows;
    if (i === undefined || !f || !Number.isFinite(f.ratio)) return;
    const j = index.get(f.group);
    if (j === undefined || j === i) return;
    out[i].follows = { index: j, ratio: Math.max(-100, Math.min(100, f.ratio)) };
  });
  out.forEach((p, i) => {
    let at = p.follows?.index;
    for (let n = 0; at !== undefined && n <= out.length; n++) {
      if (at === i) {
        delete p.follows;
        break;
      }
      at = out[at].follows?.index;
    }
  });
  // A RATIO IS AGAINST THE LEADER'S OWN SENSE: a part turning about an axle parallel to its leader's
  // is given the leader's direction before its own flip, so −1 turns it the other way (two meshed
  // gears) and +1 the same way (a belt). A round part's axle comes out of `fitRound` either way up,
  // and a ratio's sign changed with it. Within `GEARED_PARALLEL` of parallel it IS parallel, and is
  // fitted again about the leader's axle: a spur gear, a belt or a chain turns about a parallel axle
  // (a bevel square to it), and goBILDA's 6WD pinion and its shaft fit 13° off, which turned it
  // wobbling. Leaders before followers, so a train settles in one pass.
  const flipped = new Map<number, boolean>();
  // a follower the finders found turns about an axle parallel to its leader's by construction (a meshed
  // gear's, a belt's far pulley): it takes the leader's however far its own fit leans (a small pulley's
  // is as wide as it is round, and its fit can come out square to its axle)
  const parallel = new Set<number>();
  motion.forEach((g, gi) => {
    const i = index.get(gi);
    if (i !== undefined) flipped.set(i, !!g.flip);
    if (i !== undefined && g.found && g.follows) parallel.add(i);
  });
  const done = new Set<number>();
  const align = (i: number, depth: number): void => {
    const f = out[i].follows;
    if (done.has(i) || depth > out.length) return;
    done.add(i);
    if (!f || isHinge(out[i].role) || out[i].role === 'slide') return;
    align(f.index, depth + 1);
    const lead = out[f.index].axis;
    const own = flipped.get(i) ? scale(out[i].axis, -1) : out[i].axis;
    if (Math.abs(dot(own, lead)) < GEARED_PARALLEL && !parallel.has(i)) return;
    if (isSpin(out[i].role)) {
      const fit = fitRound(modelParts, out[i].bodies, lead);
      if (fit) {
        out[i].pivot = fit.pivot;
        out[i].radius = fit.radius;
      }
    }
    out[i].axis = flipped.get(i) ? scale(lead, -1) : [...lead];
  };
  out.forEach((_, i) => align(i, 0));
  // a turret's throw at rest: its row's (`turretThrow`), off the way its lead flywheel stands now, else the guess off
  // its largest flywheel (`turretGuessFace`), turned by the player's `aimDeg`. Stored as its `face` whenever it is
  // known, so the 3D match draws what the editor shows and never guesses again from where the bake put the pivot
  out.forEach((p, i) => {
    if (p.role !== 'turret') return;
    const row = motion[p.group];
    const f = row?.face;
    let found: number | undefined;
    if (f !== undefined && Number.isFinite(f)) {
      const off = leadFlywheelOff(out, i);
      if (off) found = wrapPi(Math.atan2(off[1], off[0]) + (f * Math.PI) / 180);
    }
    const known = found ?? turretGuessFace(out, i) ?? undefined;
    const base = known ?? 0;
    const aim = row?.aimDeg;
    if (aim !== undefined && Number.isFinite(aim)) p.face = wrapPi(base + (aim * Math.PI) / 180);
    else if (known !== undefined) p.face = known;
    p.throwDir = base;
  });
  return out;
}

/**
 * A TURRET'S FACING GUESSED FROM ITS LARGEST FLYWHEEL (`turretFaceFromWheel`, the one rule the 3D scene's fallback
 * also uses), on measured parts: its flywheels are the ones that ride it directly. Null when none rides it or the
 * rule says none: the turret then throws toward the robot's front, as the file has it.
 */
export function turretGuessFace(parts: readonly MotionPart[], ti: number): number | null {
  const t = parts[ti];
  if (!t || t.role !== 'turret') return null;
  let fly: MotionPart | null = null;
  for (const p of parts) if (p.role === 'flywheel' && p.parent === ti && (!fly || p.radius > fly.radius)) fly = p;
  if (!fly) return null;
  return turretFaceFromWheel({ x: t.pivot[0], y: t.pivot[1] }, { x: fly.pivot[0], y: fly.pivot[1] }, { x: fly.axis[0], y: fly.axis[1] });
}

/** a shot this far off upright in plan (a share of its direction) has a facing `turretThrow` reads */
const TURRET_THROW_MIN_PLAN = 0.2;

/** whether a shot's direction leans far enough off upright for a turret's facing to be read off it */
export function turretThrows(dir: readonly number[]): boolean {
  return Math.hypot(dir[0], dir[1]) >= TURRET_THROW_MIN_PLAN;
}

/** a turret's largest flywheel must stand this far off its axis for its throw to be told from it, in */
const TURRET_THROW_MIN_IN = 0.25;

/**
 * The plan offset of turret part `ti`'s largest flywheel from its axis; null under `TURRET_THROW_MIN_IN`.
 * Its own flywheel: one riding a turret whose axis is nearest this one's (a turret's box can grow over the
 * other turret's wheel, which then rides it, and the face was read off the other turret's wheel).
 */
function leadFlywheelOff(parts: readonly MotionPart[], ti: number): [number, number] | null {
  const turrets = parts.flatMap((p, i) => (p.role === 'turret' ? [i] : []));
  const nearest = (q: MotionPart): number => {
    let best = -1;
    let bd = Infinity;
    for (const t of turrets) {
      const dd = Math.hypot(q.pivot[0] - parts[t].pivot[0], q.pivot[1] - parts[t].pivot[1]);
      if (dd < bd) [best, bd] = [t, dd];
    }
    return best;
  };
  let fly: MotionPart | null = null;
  for (const p of parts) {
    if (p.role !== 'flywheel' || p.parent < 0 || parts[p.parent]?.role !== 'turret' || nearest(p) !== ti) continue;
    if (!fly || p.radius > fly.radius) fly = p;
  }
  if (!fly) return null;
  const off: [number, number] = [fly.pivot[0] - parts[ti].pivot[0], fly.pivot[1] - parts[ti].pivot[1]];
  return Math.hypot(off[0], off[1]) >= TURRET_THROW_MIN_IN ? off : null;
}

/**
 * ⚠️ **A TURRET THROWS WHERE ITS HOOD SENDS THE ELEMENT, NOT TOWARD THE SIDE ITS FLYWHEEL STANDS** (2026-12-20,
 * owner: "The shooter points the other direction"). The 3D scene drew a turret throwing square to its
 * flywheel's axle on the side that flywheel stands off the pivot (`turretFace`). A launcher whose wheel sits
 * behind the ring and throws forward over it was drawn backwards. The shot read off the hood (`readShot`) says
 * which way it leaves; this is that way as a row's `face`: degrees counter-clockwise in plan from the way the
 * turret's largest flywheel stands off its axis, so it turns with the model. Null when the shot is near
 * upright (under 0.2 of it in plan), no flywheel rides the turret, or it stands within `TURRET_THROW_MIN_IN`.
 */
export function turretThrow(parts: readonly MeshPart[], rows: readonly MotionGroup[], ti: number, dir: readonly number[], measured?: readonly MotionPart[]): number | null {
  if (!turretThrows(dir)) return null;
  // (`measured`: `rows` already measured, so turrets read together measure once)
  const mp = measured ?? deriveMotion(parts, rows, [], [0, 0, 0]);
  const i = mp.findIndex((p) => p.group === ti);
  if (i < 0) return null;
  const off = leadFlywheelOff(mp, i);
  if (!off) return null;
  const deg = ((wrapPi(Math.atan2(dir[1], dir[0]) - Math.atan2(off[1], off[0])) * 180) / Math.PI);
  return Math.round(deg * 10) / 10;
}

/**
 * A SPINNING PART'S AXLE off its own bodies alone: `fitRound` (a drive wheel with its level hint), then
 * onto its own shaft (`onOwnShaft`). What `deriveMotion` gives a wheel, roller or flywheel before its
 * sense, and what the 3D scene reads again off a stored mesh baked before `SPIN_LINE`
 * (`restoreSpinLines`, `renderSpinLines.ts`), so a robot saved before a rule here changed turns as a new
 * bake would without being imported again. Raise `SPIN_LINE` with any change to what this returns.
 */
export function spinLine(parts: readonly MeshPart[], bodies: readonly number[], role: MotionRole): { axis: V3; pivot: V3; radius: number; fit: { axis: V3; pivot: V3; radius: number } } | null {
  const fit = fitRound(parts, bodies, role === 'wheel' ? wheelAxisHint(parts, bodies) : undefined);
  if (!fit) return null;
  return { ...onOwnShaft(parts, bodyStats(parts), bodies, fit), fit };
}

/** a robot axis as a unit vector (MODEL frame: +x front, +y left, +z up) */
const ROBOT_AXIS: Readonly<Record<'forward' | 'left' | 'up', V3>> = { forward: [1, 0, 0], left: [0, 1, 0], up: [0, 0, 1] };

/** a geared part's axle within this (a cosine, 20°) of its leader's is parallel to it (`deriveMotion`) */
const GEARED_PARALLEL = Math.cos((20 * Math.PI) / 180);

/**
 * A GENERIC JOINT as measured (`spin`, `swing`, `slide`). Its direction is a robot axis, or the picked
 * body's own: its round axle (`fitRound`) for a spin or a swing, its long side for a slide. Where it
 * turns about: a spin, its own axle through its bodies (`fitRound` along that direction); a swing, the
 * picked body's axle when there is one, else the end of the swinging part nearer the robot's middle
 * (an arm pivots at its root); a slide does not turn, and sits at its box's centre.
 */
function jointPart(modelParts: readonly MeshPart[], st: BodyStats, g: MotionGroup, gi: number, bodies: number[]): MotionPart | null {
  const role = g.role as 'spin' | 'swing' | 'slide';
  const amount = g.amount !== undefined && Number.isFinite(g.amount) && g.amount >= 0 ? g.amount : JOINT_DEFAULT_AMOUNT[role];
  const drive = g.drive ?? (role === 'spin' ? 'always' : 'intake');
  const ab = g.axis === 'part' && g.axisBody !== undefined && g.axisBody < st.n.length && st.n[g.axisBody] > 0 ? g.axisBody : null;
  const mo = setMoments(st, bodies);
  let axis: V3 | null = g.axis && g.axis !== 'part' ? ROBOT_AXIS[g.axis] : null;
  let pivot: V3 | null = null;
  // the line through two picked parts (`axisLine`), read first: its direction, and a swing turns on it
  const ln = axleLine(st, g, bodies);
  if (ln) {
    axis = ln.axis;
    if (role === 'swing') pivot = ln.pivot;
  } else if (ab !== null) {
    if (role === 'slide') {
      const v = eigenSym3(setMoments(st, [ab]).cov).vectors[0];
      const k = Math.abs(v[0]) >= Math.abs(v[1]) && Math.abs(v[0]) >= Math.abs(v[2]) ? 0 : Math.abs(v[1]) >= Math.abs(v[2]) ? 1 : 2;
      axis = snapAxis(v[k] < 0 ? scale(v, -1) : v);
    } else {
      const f = fitRound(modelParts, [ab]);
      if (f) {
        axis = f.axis;
        if (role === 'swing') pivot = f.pivot;
      }
    }
  }
  if (role === 'spin') {
    const f = fitRound(modelParts, bodies, axis ?? undefined);
    if (!f) return null;
    return { role, bodies, pivot: f.pivot, axis: axis ?? f.axis, radius: f.radius, deploy: 0, parent: -1, group: gi, drive, amount };
  }
  if (role === 'slide') {
    return { role, bodies, pivot: boxCentre(mo), axis: axis ?? [0, 0, 1], radius: 0, deploy: 0, parent: -1, group: gi, drive, amount };
  }
  // a swing: the hinge line
  const ax = axis ?? ROBOT_AXIS.left;
  if (!pivot) {
    // its long direction square to the hinge, and of its two ends the one nearer the robot's middle
    const v = eigenSym3(mo.cov).vectors;
    let d = v.map((w) => sub(w, scale(ax, dot(w, ax)))).reduce((best, w) => (Math.hypot(w[0], w[1], w[2]) > Math.hypot(best[0], best[1], best[2]) ? w : best));
    const dl = Math.hypot(d[0], d[1], d[2]);
    d = dl > 1e-6 ? scale(d, 1 / dl) : ([1, 0, 0] as V3);
    const c = boxCentre(mo);
    let lo = Infinity;
    let hi = -Infinity;
    eachVertex(modelParts, new Set(bodies), (x, y, z) => {
      const t = dot(sub([x, y, z], c), d);
      if (t < lo) lo = t;
      if (t > hi) hi = t;
    });
    const a = add(c, scale(d, lo));
    const b = add(c, scale(d, hi));
    pivot = Math.hypot(a[0], a[1]) <= Math.hypot(b[0], b[1]) ? a : b;
  }
  return { role, bodies, pivot, axis: ax, radius: 0, deploy: (amount * Math.PI) / 180, parent: -1, group: gi, drive, amount: (amount * Math.PI) / 180 };
}

/**
 * THE AXLE THROUGH TWO PICKED PARTS (`MotionGroup.axisLine`): the line through their box centres, pointing from the
 * first to the second, and the point on it nearest the middle of `bodies` (the row's parts). Null: no line, a part
 * not in the model, or two centres closer than a hundredth of an inch.
 */
export function axleLine(st: BodyStats, g: MotionGroup, bodies: readonly number[]): { axis: V3; pivot: V3 } | null {
  const l = g.axisLine;
  if (!l || l.length !== 2 || !l.every((b) => Number.isInteger(b) && b >= 0 && b < st.n.length && st.n[b] > 0)) return null;
  const a = boxCentre(setMoments(st, [l[0]]));
  const d = sub(boxCentre(setMoments(st, [l[1]])), a);
  const n = Math.hypot(d[0], d[1], d[2]);
  if (n < 0.01) return null;
  const axis = scale(d, 1 / n);
  const live = bodies.filter((b) => b < st.n.length && st.n[b] > 0);
  const c = live.length ? boxCentre(setMoments(st, live)) : a;
  return { axis, pivot: add(a, scale(axis, dot(sub(c, a), axis))) };
}

/** a drive wheel turns about a LEVEL axle: the fit's own direction, laid flat */
function wheelAxisHint(parts: readonly MeshPart[], bodies: readonly number[]): V3 | undefined {
  const st = bodyStats(parts);
  // read it off the wheel's biggest round body (its tyre or a plate): the shaft and the gear on it
  // (a wheel's group has them since 2026-10-04) pull the whole group's moments askew
  let disc = -1;
  let best = 0;
  for (const b of bodies) {
    if (b >= st.n.length || !st.n[b]) continue;
    const e = [0, 1, 2].map((k) => st.max[3 * b + k] - st.min[3 * b + k]).sort((x, y) => x - y);
    if (e[1] < 0.75) continue; // a rod
    const d = Math.hypot(e[0], e[1], e[2]);
    if (d > best) {
      best = d;
      disc = b;
    }
  }
  const mo = setMoments(st, disc >= 0 ? [disc] : bodies);
  if (mo.n < 3) return undefined;
  const a = roundAxis(mo.cov);
  const flat = norm([a[0], a[1], 0]);
  return Math.hypot(a[0], a[1]) > 0.2 ? snapAxis(flat, 12) : undefined;
}

/** every body of `group` and of the groups riding on it (what a pick highlights together) */
export function groupBodies(motion: readonly MotionGroup[], gi: number): number[] {
  return [...(motion[gi]?.bodies ?? [])];
}

/**
 * A HOOD THAT TILTS WITH THE SHOT (`docs/area/robot-import.md`, "Moving parts"). A turreted launcher
 * aims its shot by its turret's pitch (`bbTurretPitch`); on a robot whose hood is pinned to the turret
 * and pushed by an actuator, the hood is drawn turning with it. Found only where all of it is proven
 * (`findHood`): the hood `readShot` rides, a round pin, shaft or bolt it turns on, parallel to the
 * flywheel's axle and bored through both the hood and what holds it, and an actuator touching it (a
 * gear, a link or a servo). Anything missing and there is no hood: it stays fixed with its turret.
 *
 * Its tilt is held to the travel it has room for: turned about its pin, the hood stays clear of every
 * body but its own joints (the pin, what is bored round its line, the actuator) and the flywheel's rim.
 */
import type { MeshPart } from './geometry';
import { fromRanges } from './solids';
import { bodyStats, contactIndex, discAxle, eachVertex, fitRound, flywheelDiscs, isSpin, readShot, roundness, seedSize, shotAndHood, spinAxle } from './motion';
import type { HoodSetup, MeasuredHood, MotionGroup } from './types';

type V3 = [number, number, number];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scale = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const norm = (a: V3): V3 => scale(a, 1 / (Math.hypot(a[0], a[1], a[2]) || 1));
const DEG = Math.PI / 180;

/** a pin's line lies within this of parallel to the flywheel's axle (cosine of 5°) */
const PIN_PARALLEL = Math.cos(5 * DEG);
/** two lines this close are one, inches */
const COAXIAL_IN = 0.05;
/** a body bored round a line has vertices this far inside..outside the pin's radius, inches */
const BORE_UNDER_IN = 0.03;
const BORE_OVER_IN = 0.12;
/** ...in each quarter round it, at least this many */
const BORE_MIN = 4;
/** the hood's middle lies this far off its pin across the axle, at least, to say which way is up, inches */
const SIDE_MIN_IN = 0.05;
/** the tilt is tried in steps this fine, and no further than `HOOD_TRAVEL_MAX` either way */
const HOOD_STEP = 0.5 * DEG;
const HOOD_TRAVEL_MAX = 60 * DEG;
/** a hood with less travel than this, all told, is left still: a degree or two is not seen in play */
export const HOOD_MIN_TRAVEL = 3 * DEG;

/** a body's vertices in a frame round a line: (along, across u, across v) */
function lineFrame(axis: V3): { u: V3; v: V3 } {
  const ref: V3 = Math.abs(axis[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  const u = norm(cross(axis, ref));
  return { u, v: cross(axis, u) };
}

/**
 * Do `bodies` have material bored round the line (`p`, `a`) at radius `r`: vertices from `r` less
 * `BORE_UNDER_IN` to `r` plus `BORE_OVER_IN` off it, in all four quarters round it, within `span` along it?
 */
export function boredRound(parts: readonly MeshPart[], bodies: ReadonlySet<number>, p: V3, a: V3, r: number, span: [number, number]): boolean {
  const { u, v } = lineFrame(a);
  const quads = [0, 0, 0, 0];
  eachVertex(parts, bodies, (x, y, z) => {
    const d: V3 = [x - p[0], y - p[1], z - p[2]];
    const s = dot(d, a);
    if (s < span[0] - BORE_OVER_IN || s > span[1] + BORE_OVER_IN) return;
    const du = dot(d, u);
    const dv = dot(d, v);
    const rr = Math.hypot(du, dv);
    if (rr < r - BORE_UNDER_IN || rr > r + BORE_OVER_IN) return;
    quads[(du >= 0 ? 0 : 1) + (dv >= 0 ? 0 : 2)]++;
  });
  return quads.every((q) => q >= BORE_MIN);
}

/**
 * The hood's axis, turned so its middle lies on the positive side of the pin across the axle (`a × up`):
 * a rule a turn of the whole model about its up axis keeps, so `HoodSetup.sign` keeps its meaning on any
 * read of the robot. Null when its middle is too near straight above or below the pin to say.
 */
export function hoodAxis(parts: readonly MeshPart[], bodies: readonly number[], pin: { axis: V3; pivot: V3 }): V3 | null {
  const st = bodyStats(parts);
  const lo: V3 = [Infinity, Infinity, Infinity];
  const hi: V3 = [-Infinity, -Infinity, -Infinity];
  for (const b of bodies) {
    if (b >= st.n.length || !st.n[b]) continue;
    for (let k = 0; k < 3; k++) {
      lo[k] = Math.min(lo[k], st.min[3 * b + k]);
      hi[k] = Math.max(hi[k], st.max[3 * b + k]);
    }
  }
  if (!Number.isFinite(lo[0])) return null;
  const a = norm(pin.axis);
  const mid = scale(add(lo, hi), 0.5);
  const beta = dot(sub(mid, pin.pivot), norm(cross(a, [0, 0, 1])));
  if (Math.abs(beta) < SIDE_MIN_IN) return null;
  return beta > 0 ? a : scale(a, -1);
}

/** the hood as measured (MODEL frame), from its setup; null when its pin no longer reads round */
export function deriveHood(parts: readonly MeshPart[], hood: HoodSetup): MeasuredHood | null {
  const pin = discAxle(parts, hood.pin);
  if (!pin) return null;
  const a = hoodAxis(parts, hood.bodies, pin);
  if (!a) return null;
  const axis = scale(a, hood.sign);
  const gears: MeasuredHood['gears'] = [];
  for (const g of hood.gears ?? []) {
    const f = fitRound(parts, g.bodies, axis);
    if (f) gears.push({ bodies: g.bodies, pivot: f.pivot, axis, ratio: g.ratio });
  }
  return { bodies: hood.bodies, pivot: pin.pivot, axis, file: hood.fileDeg * DEG, lo: hood.lo * DEG, hi: hood.hi * DEG, gears };
}

/** `p` turned by `th` about the line (`o`, unit `a`) (Rodrigues) */
function turn(p: V3, o: V3, a: V3, c: number, s: number): V3 {
  const d = sub(p, o);
  const k = dot(a, d);
  const x = cross(a, d);
  return [o[0] + d[0] * c + x[0] * s + a[0] * k * (1 - c), o[1] + d[1] * c + x[1] * s + a[1] * k * (1 - c), o[2] + d[2] * c + x[2] * s + a[2] * k * (1 - c)];
}

/** a point's distance to triangle (a, b, c) (Ericson, "Real-Time Collision Detection" 5.1.5) */
function pointTri(p: V3, a: V3, b: V3, c: V3): number {
  const ab = sub(b, a);
  const ac = sub(c, a);
  const ap = sub(p, a);
  const d1 = dot(ab, ap);
  const d2 = dot(ac, ap);
  if (d1 <= 0 && d2 <= 0) return Math.hypot(ap[0], ap[1], ap[2]);
  const bp = sub(p, b);
  const d3 = dot(ab, bp);
  const d4 = dot(ac, bp);
  if (d3 >= 0 && d4 <= d3) return Math.hypot(bp[0], bp[1], bp[2]);
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) {
    const t = d1 / (d1 - d3);
    return Math.hypot(ap[0] - t * ab[0], ap[1] - t * ab[1], ap[2] - t * ab[2]);
  }
  const cp = sub(p, c);
  const d5 = dot(ab, cp);
  const d6 = dot(ac, cp);
  if (d6 >= 0 && d5 <= d6) return Math.hypot(cp[0], cp[1], cp[2]);
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) {
    const t = d2 / (d2 - d6);
    return Math.hypot(ap[0] - t * ac[0], ap[1] - t * ac[1], ap[2] - t * ac[2]);
  }
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
    const t = (d4 - d3) / (d4 - d3 + (d5 - d6));
    return Math.hypot(bp[0] - t * (c[0] - b[0]), bp[1] - t * (c[1] - b[1]), bp[2] - t * (c[2] - b[2]));
  }
  const den = 1 / (va + vb + vc);
  const v = vb * den;
  const w = vc * den;
  return Math.hypot(ap[0] - ab[0] * v - ac[0] * w, ap[1] - ab[1] * v - ac[1] * w, ap[2] - ab[2] * v - ac[2] * w);
}

/** a set of triangles, gridded for nearness queries */
interface Tris {
  c: Float64Array;
  /** each triangle's body */
  b: Int32Array;
  g: Map<number, number[]>;
  cell: number;
}

function trisOf(parts: readonly MeshPart[], keep: (b: number) => boolean, cell: number, keepTri?: (b: number, q: readonly number[]) => boolean): Tris {
  const c: number[] = [];
  const bs: number[] = [];
  // body by body (`bodyTris`): only the kept bodies' triangles are read
  for (const b of bodyStats(parts).ids) {
    if (!keep(b)) continue;
    eachTriOf(parts, b, (q) => {
      if (keepTri && !keepTri(b, q)) return;
      for (let k = 0; k < 9; k++) c.push(q[k]);
      bs.push(b);
    });
  }
  return grid(Float64Array.from(c), Int32Array.from(bs), cell);
}

/** a grid cell's key, exact for cells within 2^16 of the origin each way */
const cellKey = (i: number, j: number, k: number): number => ((i + 65536) * 131072 + (j + 65536)) * 131072 + (k + 65536);

function grid(arr: Float64Array, b: Int32Array, cell: number): Tris {
  const g = new Map<number, number[]>();
  for (let t = 0; t < arr.length / 9; t++) {
    const lo = [0, 1, 2].map((k) => Math.floor(Math.min(arr[9 * t + k], arr[9 * t + 3 + k], arr[9 * t + 6 + k]) / cell));
    const hi = [0, 1, 2].map((k) => Math.floor(Math.max(arr[9 * t + k], arr[9 * t + 3 + k], arr[9 * t + 6 + k]) / cell));
    for (let i = lo[0]; i <= hi[0]; i++)
      for (let j = lo[1]; j <= hi[1]; j++)
        for (let k = lo[2]; k <= hi[2]; k++) {
          const key = cellKey(i, j, k);
          const l = g.get(key);
          if (l) l.push(t);
          else g.set(key, [t]);
        }
  }
  return { c: arr, b, g, cell };
}

/** each body's triangles: `at[start[b] .. start[b+1])` are its first corners' places in `part`'s index */
type BodyTris = { start: Uint32Array; part: Uint32Array; at: Uint32Array };
const bodyTrisCache = new WeakMap<readonly MeshPart[], BodyTris>();

/** every body's triangles, found in one pass and kept (a body's own triangles are then read alone) */
function bodyTris(parts: readonly MeshPart[]): BodyTris {
  const hit = bodyTrisCache.get(parts);
  if (hit) return hit;
  const N = bodyStats(parts).n.length;
  const count = new Uint32Array(N + 1);
  const first = (p: MeshPart, t: number): number => (p.indices ? p.indices[t] : t);
  for (const p of parts) {
    if (!p.body) continue;
    const n = p.indices ? p.indices.length : p.positions.length / 3;
    for (let t = 0; t + 2 < n; t += 3) count[p.body[first(p, t)] + 1]++;
  }
  for (let b = 0; b < N; b++) count[b + 1] += count[b];
  const start = Uint32Array.from(count);
  const fill = Uint32Array.from(count);
  const part = new Uint32Array(start[N]);
  const at = new Uint32Array(start[N]);
  parts.forEach((p, k) => {
    if (!p.body) return;
    const n = p.indices ? p.indices.length : p.positions.length / 3;
    for (let t = 0; t + 2 < n; t += 3) {
      const i = fill[p.body[first(p, t)]]++;
      part[i] = k;
      at[i] = t;
    }
  });
  const out = { start, part, at };
  bodyTrisCache.set(parts, out);
  return out;
}

/** visit body `b`'s triangles as nine coordinates */
function eachTriOf(parts: readonly MeshPart[], b: number, f: (q: readonly number[]) => void): void {
  const T = bodyTris(parts);
  if (b + 1 >= T.start.length) return;
  const q = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  for (let i = T.start[b]; i < T.start[b + 1]; i++) {
    const p = parts[T.part[i]];
    const t = T.at[i];
    for (let k = 0; k < 3; k++) {
      const v = p.indices ? p.indices[t + k] : t + k;
      q[3 * k] = p.positions[3 * v];
      q[3 * k + 1] = p.positions[3 * v + 1];
      q[3 * k + 2] = p.positions[3 * v + 2];
    }
    f(q);
  }
}

/** body `b`'s triangles, gridded */
function trisOfBody(parts: readonly MeshPart[], b: number, cell: number): Tris {
  const c: number[] = [];
  eachTriOf(parts, b, (q) => c.push(...q));
  return grid(Float64Array.from(c), Int32Array.from({ length: c.length / 9 }, () => b), cell);
}

/**
 * HOW THICK A BODY IS: twice its volume over its surface (a plate's thickness), the volume taken from its
 * vertices' middle, so a face the file carries as a body of its own, flat or curved, with no solid behind
 * it, comes out near nothing whether or not it closes
 */
export function thickness(parts: readonly MeshPart[], b: number): number {
  const st = bodyStats(parts);
  if (!(st.n[b] > 0)) return 0;
  const o = [st.s[3 * b] / st.n[b], st.s[3 * b + 1] / st.n[b], st.s[3 * b + 2] / st.n[b]];
  let vol = 0;
  let area = 0;
  eachTriOf(parts, b, (q) => {
    const a: V3 = [q[0] - o[0], q[1] - o[1], q[2] - o[2]];
    const u: V3 = [q[3] - o[0], q[4] - o[1], q[5] - o[2]];
    const w: V3 = [q[6] - o[0], q[7] - o[1], q[8] - o[2]];
    vol += dot(a, cross(u, w)) / 6;
    const n = cross(sub(u, a), sub(w, a));
    area += Math.hypot(n[0], n[1], n[2]) / 2;
  });
  return area > 0 ? (2 * Math.abs(vol)) / area : 0;
}

/** the nearest of `T`'s triangles to `p`, if nearer than `T.cell` */
function nearest(T: Tris, p: V3, seen: Int32Array, stamp: number): number {
  const cell = T.cell;
  const ci = [0, 1, 2].map((k) => Math.floor(p[k] / cell));
  let best = Infinity;
  for (let i = ci[0] - 1; i <= ci[0] + 1; i++)
    for (let j = ci[1] - 1; j <= ci[1] + 1; j++)
      for (let k = ci[2] - 1; k <= ci[2] + 1; k++) {
        const l = T.g.get(cellKey(i, j, k));
        if (!l) continue;
        for (const t of l) {
          if (seen[t] === stamp) continue;
          seen[t] = stamp;
          const o = 9 * t;
          const d = pointTri(p, [T.c[o], T.c[o + 1], T.c[o + 2]], [T.c[o + 3], T.c[o + 4], T.c[o + 5]], [T.c[o + 6], T.c[o + 7], T.c[o + 8]]);
          if (d < best) best = d;
        }
      }
  return best;
}

/** a body thinner than this, inches, does not stop the hood (`thickness`): a sheet, a face the file carries as a body, a decal */
export const HOOD_THIN_IN = 0.03;

/** parts this near, inches, touch: a segment crosses a triangle only with an end this far past each side */
const CROSS_IN = 1e-4;

/** does segment p→q pass through triangle `t` of `T`: its ends on either side of its plane, past `CROSS_IN`, and through it */
function segTri(p: V3, q: V3, T: Tris, t: number): boolean {
  const o = 9 * t;
  const a: V3 = [T.c[o], T.c[o + 1], T.c[o + 2]];
  const e1 = sub([T.c[o + 3], T.c[o + 4], T.c[o + 5]], a);
  const e2 = sub([T.c[o + 6], T.c[o + 7], T.c[o + 8]], a);
  const n = cross(e1, e2);
  const nl = Math.hypot(n[0], n[1], n[2]);
  if (!(nl > 0)) return false;
  const dp = dot(sub(p, a), n) / nl;
  const dq = dot(sub(q, a), n) / nl;
  if (!((dp > CROSS_IN && dq < -CROSS_IN) || (dp < -CROSS_IN && dq > CROSS_IN))) return false;
  // where it meets the plane, inside the triangle
  const w = dp / (dp - dq);
  const x: V3 = [p[0] + w * (q[0] - p[0]) - a[0], p[1] + w * (q[1] - p[1]) - a[1], p[2] + w * (q[2] - p[2]) - a[2]];
  const d00 = dot(e1, e1);
  const d01 = dot(e1, e2);
  const d11 = dot(e2, e2);
  const d20 = dot(x, e1);
  const d21 = dot(x, e2);
  const den = d00 * d11 - d01 * d01;
  if (!den) return false;
  const u = (d11 * d20 - d01 * d21) / den;
  const v = (d00 * d21 - d01 * d20) / den;
  return u >= 0 && v >= 0 && u + v <= 1;
}

/** the body of a triangle of `T` that segment p→q crosses, else −1 */
function segHits(p: V3, q: V3, T: Tris, seen: Int32Array, stamp: number): number {
  const cell = T.cell;
  const lo = [0, 1, 2].map((k) => Math.floor(Math.min(p[k], q[k]) / cell));
  const hi = [0, 1, 2].map((k) => Math.floor(Math.max(p[k], q[k]) / cell));
  for (let i = lo[0]; i <= hi[0]; i++)
    for (let j = lo[1]; j <= hi[1]; j++)
      for (let k = lo[2]; k <= hi[2]; k++) {
        const l = T.g.get(cellKey(i, j, k));
        if (!l) continue;
        for (const t of l) {
          if (seen[t] === stamp) continue;
          seen[t] = stamp;
          if (segTri(p, q, T, t)) return T.b[t];
        }
      }
  return -1;
}

/**
 * HOW FAR THE HOOD CAN TILT, each way from the file's pose within [`lo0`, `hi0`] (radians: where its
 * sector stays in mesh with the pinion), before it INTERSECTS a body it does not carry (2026-12-19,
 * review): an edge of the hood, turned about the pin, through a triangle of theirs, or an edge of theirs
 * turned back through one of the hood's. Not nearness: a body the hood is built tight against (a slide, a
 * spacer) is no stop until it runs into it. `skip`: bodies that do not stop it (the pin and its mount, what
 * turns round the pin's line, the pinion, the slides, sheets and bodies thinner than `HOOD_THIN_IN`).
 * Returns the travel (`lo` ≤ 0 ≤ `hi`), the least distance over it from the hood to what is counted,
 * inches (capped at the grid's reach, 0.5 in; NaN without `measure`: a third of the time on an imported
 * robot, and nothing stored reads it), and the bodies that stop it each way (−1: the mesh limit).
 */
export function hoodTravel(parts: readonly MeshPart[], hood: readonly number[], skip: (b: number) => boolean, pivot: V3, axis: V3, lo0: number, hi0: number, measure = true): { lo: number; hi: number; clear: number; by: number; stops: [number, number]; overlap: number[] } {
  const st = bodyStats(parts);
  const H = new Set(hood);
  // what the hood can reach: its farthest point from the line, round it, along its own span
  let reach = 0;
  let sLo = Infinity;
  let sHi = -Infinity;
  const hv: number[] = [];
  // a mesh repeats a vertex in every triangle round it: each point is tried once
  const seen = new Set<string>();
  const once = (x: number, y: number, z: number): boolean => {
    const k = `${Math.round(x * 1e4)},${Math.round(y * 1e4)},${Math.round(z * 1e4)}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  };
  eachVertex(parts, H, (x, y, z) => {
    if (!once(x, y, z)) return;
    const d: V3 = [x - pivot[0], y - pivot[1], z - pivot[2]];
    const s = dot(d, axis);
    reach = Math.max(reach, Math.hypot(d[0] - s * axis[0], d[1] - s * axis[1], d[2] - s * axis[2]));
    sLo = Math.min(sLo, s);
    sHi = Math.max(sHi, s);
    hv.push(x, y, z);
  });
  const CELL = 0.5;
  const pad = CELL;
  const inReach = (b: number): boolean => {
    // the body's box against the hood's swept cylinder (as a box round the line, padded)
    const lo = [st.min[3 * b], st.min[3 * b + 1], st.min[3 * b + 2]];
    const hi = [st.max[3 * b], st.max[3 * b + 1], st.max[3 * b + 2]];
    const c: V3 = [(lo[0] + hi[0]) / 2 - pivot[0], (lo[1] + hi[1]) / 2 - pivot[1], (lo[2] + hi[2]) / 2 - pivot[2]];
    const half = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2;
    const s = dot(c, axis);
    const r = Math.hypot(c[0] - s * axis[0], c[1] - s * axis[1], c[2] - s * axis[2]);
    return r - half <= reach + pad && s + half >= sLo - pad && s - half <= sHi + pad;
  };
  const counted = new Set<number>();
  for (const b of st.ids) if (!H.has(b) && b < st.n.length && st.n[b] > 0 && inReach(b) && !skip(b)) counted.add(b);
  // the hood sweeps the ring between its nearest and farthest points from the line, along its own span:
  // only a triangle that reaches into that ring can meet it
  let near = Infinity;
  for (let i = 0; i < hv.length; i += 3) {
    const d: V3 = [hv[i] - pivot[0], hv[i + 1] - pivot[1], hv[i + 2] - pivot[2]];
    const s = dot(d, axis);
    near = Math.min(near, Math.hypot(d[0] - s * axis[0], d[1] - s * axis[1], d[2] - s * axis[2]));
  }
  const inRing = (_b: number, q: readonly number[]): boolean => {
    let rLo = Infinity;
    let rHi = -Infinity;
    let aLo = Infinity;
    let aHi = -Infinity;
    let edge = 0;
    for (let k = 0; k < 3; k++) {
      const d: V3 = [q[3 * k] - pivot[0], q[3 * k + 1] - pivot[1], q[3 * k + 2] - pivot[2]];
      const s = dot(d, axis);
      const r = Math.hypot(d[0] - s * axis[0], d[1] - s * axis[1], d[2] - s * axis[2]);
      rLo = Math.min(rLo, r);
      rHi = Math.max(rHi, r);
      aLo = Math.min(aLo, s);
      aHi = Math.max(aHi, s);
      const j = (k + 1) % 3;
      edge = Math.max(edge, Math.hypot(q[3 * j] - q[3 * k], q[3 * j + 1] - q[3 * k + 1], q[3 * j + 2] - q[3 * k + 2]));
    }
    // a triangle passes no nearer the line than its nearest corner less its longest edge
    return rLo - edge <= reach + CROSS_IN && rHi >= near - CROSS_IN && aHi >= sLo - CROSS_IN && aLo <= sHi + CROSS_IN;
  };
  let O = trisOf(parts, (b) => counted.has(b), CELL, inRing);
  const Hh = trisOf(parts, (b) => H.has(b), CELL);
  const ov: number[] = [];
  /** the corners of what is counted that can meet the hood (`O`'s), each once */
  const cornersOf = (T: Tris): void => {
    ov.length = 0;
    const got = new Set<string>();
    for (let i = 0; i < T.c.length; i += 3) {
      const k = `${Math.round(T.c[i] * 1e4)},${Math.round(T.c[i + 1] * 1e4)},${Math.round(T.c[i + 2] * 1e4)}`;
      if (got.has(k)) continue;
      got.add(k);
      ov.push(T.c[i], T.c[i + 1], T.c[i + 2]);
    }
  };
  cornersOf(O);
  let seenO = new Int32Array(O.c.length / 9);
  const seenH = new Int32Array(Hh.c.length / 9);
  let stamp = 0;
  /** a counted body the hood turned by `th` runs into, else −1; with `all`, every one, into it */
  const hits = (th: number, all?: Set<number>): number => {
    const c = Math.cos(th);
    const s = Math.sin(th);
    const edges = (T: Tris, sn: number, other: Tris, mark: Int32Array, mine: boolean): number => {
      for (let t = 0; t < T.c.length / 9; t++) {
        const o = 9 * t;
        const v = [0, 1, 2].map((k) => turn([T.c[o + 3 * k], T.c[o + 3 * k + 1], T.c[o + 3 * k + 2]], pivot, axis, c, sn));
        for (let k = 0; k < 3; k++) {
          const b = segHits(v[k], v[(k + 1) % 3], other, mark, ++stamp);
          if (b < 0) continue;
          const x = mine ? b : T.b[t];
          if (!all) return x;
          all.add(x);
        }
      }
      return -1;
    };
    const a = edges(Hh, s, O, seenO, true);
    return a >= 0 ? a : edges(O, -s, Hh, seenH, false);
  };
  /** the least distance from the hood turned by `th` to what is counted (points against triangles, both ways) */
  let seenO2 = new Int32Array(O.c.length / 9);
  const seenH2 = new Int32Array(Hh.c.length / 9);
  const gap = (th: number): number => {
    const c = Math.cos(th);
    const s = Math.sin(th);
    let m = CELL;
    for (let i = 0; i < hv.length; i += 3) m = Math.min(m, nearest(O, turn([hv[i], hv[i + 1], hv[i + 2]], pivot, axis, c, s), seenO2, ++stamp));
    for (let i = 0; i < ov.length; i += 3) m = Math.min(m, nearest(Hh, turn([ov[i], ov[i + 1], ov[i + 2]], pivot, axis, c, -s), seenH2, ++stamp));
    return m;
  };
  // ⚠️ A PART THE FILE ALREADY HAS PASSING INTO THE HOOD IS NO STOP (2026-12-19): one that did not move
  // with the hood could not be there; it is the file's own overlap (a face modelled a hair into another)
  const overlap = new Set<number>();
  hits(0, overlap);
  if (overlap.size) {
    for (const b of overlap) counted.delete(b);
    O = trisOf(parts, (b) => counted.has(b), CELL, inRing);
    seenO = new Int32Array(O.c.length / 9);
    seenO2 = new Int32Array(O.c.length / 9);
    cornersOf(O);
  }
  let clear = measure ? gap(0) : NaN;
  let by = -1;
  const stops: [number, number] = [-1, -1];
  const side = (dir: 1 | -1, limit: number): number => {
    let at = 0;
    for (let th = HOOD_STEP; ; th += HOOD_STEP) {
      const t = Math.min(th, limit);
      const b = t > 0 ? hits(dir * t) : -1;
      if (b >= 0) {
        // where between the last clear step and this one it meets it
        let ok = at;
        let bad = t;
        for (let n = 0; n < 8; n++) {
          const m = (ok + bad) / 2;
          if (hits(dir * m) >= 0) bad = m;
          else ok = m;
        }
        at = ok;
        stops[dir < 0 ? 0 : 1] = b;
        by = b;
        break;
      }
      at = t;
      if (t >= limit) break;
    }
    // the least distance over the travel, at each step and at its end
    if (measure) {
      for (let th = HOOD_STEP; th < at; th += HOOD_STEP) clear = Math.min(clear, gap(dir * th));
      if (at > 0) clear = Math.min(clear, gap(dir * at));
    }
    return dir * at;
  };
  const lo = side(-1, Math.max(0, -lo0));
  const hi = side(1, Math.max(0, hi0));
  return { lo, hi, clear, by, stops, overlap: [...overlap] };
}

/** a hood's bodies come no further than this from the flywheel's axle, in element diameters past its rim */
const HOOD_REACH_D = 3;
/** ...and are no more than this many bodies: past it, the growth has run into the turret's frame */
const HOOD_BODIES_MAX = 600;
/** a round part within this of the axle (cosine) is tried on a line parallel to it (`lineOf`)... */
const SQUARE_TRY = Math.cos(15 * DEG);
/** ...and taken there when it is about as round about it (`roundness`) */
const ROUND_TIE = 0.03;
/** a round part is this much longer across one way than the other at most (a pin, a bearing, a gear) */
const ROUND_ASPECT = 1.25;
/** ...with material near its rim in this many of `ROUND_BINS` directions round its line */
const ROUND_SIDES = 6;
const ROUND_BINS = 24;
/** two bodies touch where a vertex of one is this near a face of the other, inches */
const TOUCH_IN = 0.04;
/** a contact blocks the turn where the face's normal lies this far along the motion (cosine) */
const BLOCK_COS = 0.3;
/** a contact lets the hood turn when no more than this share of its points block, and this many */
const BLOCK_SHARE = 0.05;
const BLOCK_FEW = 2;
/** ...over at least this many points: a part touching it where no vertex of either lies on a face of
 *  the other (a screw threaded into it, the two meshes through each other) is not shown to slide, and
 *  moves with it */
const SLIDE_POINTS = 1;
/** a pinion is no smaller than this in radius, inches, and the sector no more than `RATIO_MAX` times it */
const PINION_MIN_IN = 0.15;
const RATIO_MAX = 20;
/** a body thinner than this (`thickness`), inches, is a sheet (`findHood`)... */
const SHEET_IN = 0.015;
/** ...and the hood's own when it shares this many times as many corners with it as with the rest */
const SHEET_OWN = 2;

/** the nearest triangle of `T` to `p` within `T.cell`: its distance, index, and whether the nearest
 *  point is inside the triangle rather than on an edge or corner (only there does its normal say how the
 *  two bodies meet) */
function nearestTri(T: Tris, p: V3): { d: number; t: number; inside: boolean } {
  const cell = T.cell;
  const ci = [0, 1, 2].map((k) => Math.floor(p[k] / cell));
  let best = { d: Infinity, t: -1, inside: false };
  for (let i = ci[0] - 1; i <= ci[0] + 1; i++)
    for (let j = ci[1] - 1; j <= ci[1] + 1; j++)
      for (let k = ci[2] - 1; k <= ci[2] + 1; k++) {
        const l = T.g.get(cellKey(i, j, k));
        if (!l) continue;
        for (const t of l) {
          const o = 9 * t;
          const A: V3 = [T.c[o], T.c[o + 1], T.c[o + 2]];
          const B: V3 = [T.c[o + 3], T.c[o + 4], T.c[o + 5]];
          const C: V3 = [T.c[o + 6], T.c[o + 7], T.c[o + 8]];
          const d = pointTri(p, A, B, C);
          if (d >= best.d) continue;
          const ab = sub(B, A);
          const ac = sub(C, A);
          const ap = sub(p, A);
          const d00 = dot(ab, ab);
          const d01 = dot(ab, ac);
          const d11 = dot(ac, ac);
          const d20 = dot(ap, ab);
          const d21 = dot(ap, ac);
          const den = d00 * d11 - d01 * d01;
          const v = den ? (d11 * d20 - d01 * d21) / den : -1;
          const w = den ? (d00 * d21 - d01 * d20) / den : -1;
          best = { d, t, inside: v > 0.02 && w > 0.02 && v + w < 0.98 };
        }
      }
  return best;
}

/**
 * DOES A CONTACT LET THE HOOD TURN about the line (`pivot`, `axis`)? Each point where a vertex of one
 * side lies on a face of the other (inside it, `nearestTri`): the face's normal against the way that
 * point moves. A face the motion runs along (a flat face square to the axis sliding in its own plane, a
 * round face or a cone about it) lets it; one the motion runs into blocks it, and which way: a face's
 * normal points out of its body, so the hood turning a positive way runs into a face of `y` it moves
 * against, and `y` into a face of the hood it moves against. Returns the points and how many block each
 * way.
 */
function turnsFreely(parts: readonly MeshPart[], st: ReturnType<typeof bodyStats>, X: ReadonlySet<number>, y: number, pivot: V3, axis: V3, cache: Map<number, Tris>): { points: number; plus: number; minus: number } {
  const tris = (b: number): Tris => {
    let T = cache.get(b);
    if (!T) cache.set(b, (T = trisOfBody(parts, b, 0.25)));
    return T;
  };
  let points = 0;
  let plus = 0;
  let minus = 0;
  // `way`: +1 when `from` is the hood (it moves by v), −1 when it is `y` (it moves by −v against the hood)
  const side = (from: ReadonlySet<number>, onto: readonly number[], way: 1 | -1): void => {
    const lo = [Infinity, Infinity, Infinity];
    const hi = [-Infinity, -Infinity, -Infinity];
    for (const b of onto)
      for (let k = 0; k < 3; k++) {
        lo[k] = Math.min(lo[k], st.min[3 * b + k] - TOUCH_IN);
        hi[k] = Math.max(hi[k], st.max[3 * b + k] + TOUCH_IN);
      }
    const seen = new Set<string>();
    eachVertex(parts, from, (x, yy, z) => {
      if (x < lo[0] || x > hi[0] || yy < lo[1] || yy > hi[1] || z < lo[2] || z > hi[2]) return;
      const key = `${Math.round(x * 1e4)},${Math.round(yy * 1e4)},${Math.round(z * 1e4)}`;
      if (seen.has(key)) return;
      seen.add(key);
      const p: V3 = [x, yy, z];
      for (const b of onto) {
        const T = tris(b);
        const n = nearestTri(T, p);
        if (!(n.d <= TOUCH_IN) || !n.inside) continue;
        const o = 9 * n.t;
        const nrm = norm(cross([T.c[o + 3] - T.c[o], T.c[o + 4] - T.c[o + 1], T.c[o + 5] - T.c[o + 2]], [T.c[o + 6] - T.c[o], T.c[o + 7] - T.c[o + 1], T.c[o + 8] - T.c[o + 2]]));
        const v = cross(axis, sub(p, pivot));
        const vl = Math.hypot(v[0], v[1], v[2]);
        if (!(vl > 1e-6)) break;
        points++;
        const c = (way * dot(nrm, v)) / vl;
        // moving against an outward normal runs into the face
        if (c < -BLOCK_COS) plus++;
        else if (c > BLOCK_COS) minus++;
        break;
      }
    });
  };
  side(X, [y], 1);
  side(new Set([y]), [...X], -1);
  return { points, plus, minus };
}

/** why a turreted robot has no hood that tilts, or what it has */
export type HoodFind = { hood: HoodSetup | null; why: string };

type Line = { pivot: V3; axis: V3; radius: number; lo: number; hi: number };

/**
 * THE HOOD THAT TILTS, on a turreted launcher (`rows`: the moving parts as found; MODEL frame, inches).
 * Strict, each step a proof, else none (`why` says which failed):
 *  1. the hood: the largest body the element rides (`shotAndHood`) on the flywheel, on the turret; its
 *     pitch in the file is the shot the build stores (`readShot`).
 *  2. its PIVOT: a line parallel to the flywheel's axle the hood is bored round, through a round part
 *     on it (a bearing, a shaft, a pin): the flywheel's own axle (the hood turns on the flywheel's shaft
 *     through bearings, and the turret holds the shaft), or any other with something besides the hood
 *     bored round it too (its mount).
 *  3. what moves with it: everything it touches is a JOINT (a part round about the pivot's line, or
 *     spinning), the ACTUATOR (below), a body it SLIDES on (every point of the contact lets it turn
 *     about the pivot: a flat face square to the axis, a round one or a cone about it; `turnsFreely`),
 *     or moves
 *     with it: grown through, on the turret, within `HOOD_REACH_D` elements of the wheel. A hood that
 *     grows into a part the turret does not carry, or past that reach, is fastened, and does not tilt;
 *     a part through it on a second parallel line is a second pin, and holds it.
 *  4. its ACTUATOR: a pinion it touches (a round part on another parallel line, not through it) meshed
 *     with a toothed sector on the hood: the hood's material reaches out to the pinion's pitch from the
 *     pivot, so the ratio is proven (the sector's radius over the pinion's). None, and it does not tilt.
 *  5. its TRAVEL: as far as the sector stays in mesh with the pinion, cut down where it would run into
 *     a part it does not carry (`hoodTravel`). Under `HOOD_MIN_TRAVEL` all told, it does not tilt.
 */
export function findHood(parts: readonly MeshPart[], rows: readonly MotionGroup[], elementD: number, trace?: string[], solids?: readonly (readonly number[])[]): HoodFind {
  const no = (why: string): HoodFind => ({ hood: null, why });
  const ti = rows.findIndex((g) => g.role === 'turret' && g.bodies.length);
  if (ti < 0) return no('no turret');
  const turret = new Set(rows[ti].bodies);
  const spin = new Set(rows.filter((g) => isSpin(g.role)).flatMap((g) => g.bodies));
  const fly = new Set(rows.filter((g) => g.role === 'flywheel').flatMap((g) => g.bodies));
  let got: ReturnType<typeof shotAndHood> = null;
  let disc = -1;
  // ⚠️ THE WHEEL THE LAUNCHER'S SHOT IS READ OFF (2026-12-19, review), in `readLauncher`'s order: the
  // largest on the flywheel's row, a motor's own not counted. A hub beside it is a disc too, and the first
  // one listed read the shot off a hub half the wheel's size.
  // only the flywheel row's own discs are tried (each disc is fitted, and a big model has tens of thousands of bodies)
  const notFly = new Set(bodyStats(parts).ids.filter((b) => !fly.has(b)));
  for (const d of flywheelDiscs(parts, notFly, () => true).sort((x, y) => seedSize(y.r) - seedSize(x.r) || x.b - y.b)) {
    if (!fly.has(d.b) || spinAxle(parts, d.b).motor) continue;
    got = shotAndHood(parts, d.b, elementD);
    if (got) {
      disc = d.b;
      break;
    }
  }
  if (!got) return no('no hood read off a flywheel');
  // the shot the build stores: the hood's pitch in the file, and which way is up
  const stored = readShot(parts, disc, elementD);
  if (!stored) return no('no stored shot');
  const wheel = discAxle(parts, disc);
  if (!wheel) return no('no hood read off a flywheel');
  const a = norm(wheel.axis);
  const st = bodyStats(parts);
  const size = (b: number): number => (b < 0 ? 0 : Math.hypot(st.max[3 * b] - st.min[3 * b], st.max[3 * b + 1] - st.min[3 * b + 1], st.max[3 * b + 2] - st.min[3 * b + 2]));
  const ridden = got.hood.filter((b) => !spin.has(b) && turret.has(b)).sort((x, y) => size(y) - size(x) || x - y);
  if (!ridden.length) return no(got.hood.length ? `the hood is not on the turret (part ${got.hood[0]})` : 'no hood read off a flywheel');
  // round parts on a line parallel to the axle
  const lines = new Map<number, Line | null>();
  const lineOf = (b: number): Line | null => {
    if (lines.has(b)) return lines.get(b)!;
    let out: Line | null = null;
    // the plain fit, not `discAxle`: that one also searches the part's shaft through contact, which on an
    // imported robot was most of the hood's time, over the parts round the hood (2026-12-19, review); a part
    // near parallel to the axle is tried on the axle's own direction just below
    let f = fitRound(parts, [b]);
    // ⚠️ a part near parallel to the axle is tried on a line parallel to it too: a launcher is built
    // square to its own axle, and a pinion's teeth lean its fit (an imported robot's, by degrees)
    if (f && Math.abs(dot(norm(f.axis), a)) >= SQUARE_TRY) {
      const g = fitRound(parts, [b], a);
      if (g && roundness(parts, [b], a) <= roundness(parts, [b], norm(f.axis)) + ROUND_TIE) f = g;
    }
    if (f && Math.abs(dot(norm(f.axis), a)) >= PIN_PARALLEL) {
      const ax = dot(norm(f.axis), a) > 0 ? norm(f.axis) : scale(norm(f.axis), -1);
      const { u, v } = lineFrame(ax);
      const ext = [Infinity, -Infinity, Infinity, -Infinity, Infinity, -Infinity];
      let far = 0;
      const round: [number, number][] = [];
      eachVertex(parts, new Set([b]), (x, y, z) => {
        const d: V3 = [x - f.pivot[0], y - f.pivot[1], z - f.pivot[2]];
        const q = [dot(d, ax), dot(d, u), dot(d, v)];
        for (let k = 0; k < 3; k++) {
          ext[2 * k] = Math.min(ext[2 * k], q[k]);
          ext[2 * k + 1] = Math.max(ext[2 * k + 1], q[k]);
        }
        far = Math.max(far, Math.hypot(q[1], q[2]));
        round.push([q[1], q[2]]);
      });
      // and round in section: material out near its rim in `ROUND_SIDES` directions round the line at least
      // (a hex shaft has six; a square bar, four, is a bar)
      const dirs = new Set<number>();
      for (const [p, q] of round) if (Math.hypot(p, q) >= far / 2) dirs.add(Math.floor(((Math.atan2(q, p) + Math.PI) / (2 * Math.PI)) * ROUND_BINS) % ROUND_BINS);
      const sided = dirs.size >= ROUND_SIDES;
      const wu = ext[3] - ext[2];
      const wv = ext[5] - ext[4];
      // round: as wide every way as its farthest point from the line (a box's extents square to the frame
      // can match while an arm reaching off the line at a slant does not)
      if (sided && Math.max(wu, wv) <= ROUND_ASPECT * Math.min(wu, wv) && 2 * far <= ROUND_ASPECT * Math.min(wu, wv)) out = { pivot: f.pivot, axis: ax, radius: f.radius, lo: ext[0], hi: ext[1] };
    }
    lines.set(b, out);
    return out;
  };
  const offLine = (p: V3, l: { pivot: V3; axis: V3 }): number => {
    const d = sub(p, l.pivot);
    const s = dot(d, l.axis);
    return Math.hypot(d[0] - s * l.axis[0], d[1] - s * l.axis[1], d[2] - s * l.axis[2]);
  };
  const onLine = (l: Line, m: { pivot: V3; axis: V3 }): boolean => offLine(l.pivot, m) <= COAXIAL_IN;
  const ci = contactIndex(parts);
  const touching = (b: number): number[] => ci.near(b).filter((o) => o !== b && ci.touches(b, o));
  const seed = ridden[0];
  // 2. its pivot: a round part it, or a part fastened to it, is bored round (the hood's own guide is
  // often held on a plate that turns on the pin)
  const axle = { pivot: wheel.pivot, axis: a };
  type Pivot = { b: number; line: Line; mount: number; carrier: number };
  let pivot: Pivot | null = null;
  const tried: Pivot[] = [];
  const carriers = [seed, ...touching(seed).filter((k) => turret.has(k) && !spin.has(k))];
  for (const k of carriers) {
    for (const j of touching(k)) {
      if (j === seed || j === k) continue;
      const line = lineOf(j);
      if (!line || !boredRound(parts, new Set([k]), line.pivot, line.axis, line.radius, [line.lo, line.hi])) continue;
      // on the flywheel's own axle: the shaft holds it
      if (onLine(line, axle)) {
        if (!pivot || (pivot.carrier !== seed && k === seed)) pivot = { b: j, line, mount: -1, carrier: k };
        continue;
      }
      // elsewhere: something besides the hood bored round it too (a screw or a spacer on its own line is
      // its fastener, not what holds it)
      let mount = -1;
      for (const o of touching(j)) {
        if (o === k || o === seed || spin.has(o) || carriers.includes(o)) continue;
        const ol = lineOf(o);
        if (ol && onLine(ol, line)) continue;
        if (boredRound(parts, new Set([o]), line.pivot, line.axis, line.radius, [line.lo, line.hi]) && (mount < 0 || size(o) > size(mount))) mount = o;
      }
      if (mount >= 0) tried.push({ b: j, line, mount, carrier: k });
    }
  }
  if (!pivot) pivot = tried.sort((p, q) => Number(q.carrier === seed) - Number(p.carrier === seed) || size(q.mount) - size(p.mount))[0] ?? null;
  if (!pivot) return no('no pin through the hood and its mount');
  const P = pivot;
  trace?.push(`seed ${seed} pivot ${P.b} mount ${P.mount} carrier ${P.carrier}`);
  const pl = { pivot: P.line.pivot, axis: P.line.axis };
  // a part round about the pivot's line is a joint (a bearing, a spacer, the shaft), whatever its fit
  const aboutPivot = (b: number): boolean => {
    const l = lineOf(b);
    return !!l && onLine(l, pl);
  };
  // 3. what moves with it
  const farR = wheel.radius + HOOD_REACH_D * elementD;
  const within = (b: number): boolean => {
    for (const x of [st.min[3 * b], st.max[3 * b]])
      for (const y of [st.min[3 * b + 1], st.max[3 * b + 1]])
        for (const z of [st.min[3 * b + 2], st.max[3 * b + 2]]) if (offLine([x, y, z], axle) > farR) return false;
    return true;
  };
  const sheet = (b: number): boolean => thickness(parts, b) < SHEET_IN;
  const sheets = new Set<number>();
  const H = new Set<number>([seed]);
  const joints = new Set<number>([P.b]);
  if (P.mount >= 0) joints.add(P.mount);
  const pinions = new Set<number>();
  const slides = new Set<number>();
  const cache = new Map<number, Tris>();
  // a sheet that is a face of the hood's own (sharing its corners with the hood, `SHEET_OWN` times as many
  // as with everything else: a face shares its edges with the faces round it) moves with it (below)
  const keysOf = (b: number): Set<string> => {
    const k = new Set<string>();
    eachVertex(parts, new Set([b]), (x, y, z) => k.add(`${Math.round(x * 1e4)},${Math.round(y * 1e4)},${Math.round(z * 1e4)}`));
    return k;
  };
  const keyCache = new Map<number, Set<string>>();
  const keys = (b: number): Set<string> => {
    let k = keyCache.get(b);
    if (!k) keyCache.set(b, (k = keysOf(b)));
    return k;
  };
  const shared = (a: Set<string>, b: Set<string>): number => {
    let n = 0;
    for (const x of a) if (b.has(x)) n++;
    return n;
  };
  const queue = [seed];
  do {
    while (queue.length) {
      const h = queue.pop()!;
      for (const o of touching(h)) {
        if (H.has(o) || joints.has(o) || pinions.has(o)) continue;
        if (spin.has(o) || aboutPivot(o)) {
          joints.add(o);
          continue;
        }
        // ⚠️ A SHEET HOLDS NOTHING (2026-12-19): a body with no thickness (`thickness`: a face the file
        // carries as a body of its own, flat or curved, with no solid behind it) touches whatever it lies
        // on. On an imported robot a flat one reached from the hood's rim to the turret's deck, and a
        // curved one round the flywheel's axle from the hood to the flywheel's belt; it is neither grown
        // through nor kept clear of
        if (sheet(o)) {
          trace?.push(`${o} sheet`);
          sheets.add(o);
          continue;
        }
        const l = lineOf(o);
        if (l) {
          // a part through the hood on another parallel line: a second pin (it moves with the hood, and
          // what it holds is examined in turn); one beside it is a pinion
          if (boredRound(parts, H, l.pivot, l.axis, l.radius, [l.lo, l.hi])) {
            if (P.mount >= 0 && touching(o).includes(P.mount)) return no(`the hood is held to its mount at two pins (parts ${P.b} and ${o})`);
          } else {
            pinions.add(o);
            continue;
          }
        }
        const k = turnsFreely(parts, st, H, o, pl.pivot, pl.axis, cache);
        trace?.push(`${h}>${o} pts ${k.points} block ${k.plus}+${k.minus}-`);
        // ⚠️ FREE BOTH WAYS, OR IT MOVES WITH THE HOOD (2026-12-19). A contact blocking one way only reads
        // as a stop, but a bolted part in a clearance hole touches one side of it, and on an imported robot
        // every part bolted to the hood blocked one way: a stop is taken as a fastening, the strict side
        if (k.points >= SLIDE_POINTS && k.plus + k.minus <= Math.max(BLOCK_FEW, BLOCK_SHARE * k.points)) {
          slides.add(o);
          continue;
        }
        trace?.push(`+${o}<${h}`);
        if (!turret.has(o)) return no(`the hood touches part ${o}, which the turret does not carry`);
        if (!within(o) || H.size >= HOOD_BODIES_MAX) return no(`the hood is fastened to the turret through part ${o}`);
        H.add(o);
        slides.delete(o);
        queue.push(o);
      }
    }
    // a sheet that is a face of the hood's own moves with it, and what it touches is examined in turn
    for (const b of [...sheets]) {
      const mine = keys(b);
      let toHood = 0;
      let toOther = 0;
      for (const o of touching(b)) {
        if (o === b || joints.has(o) || pinions.has(o)) continue;
        const n = shared(mine, keys(o));
        if (H.has(o)) toHood += n;
        else toOther += n;
      }
      if (!(toHood > SHEET_OWN * toOther)) continue;
      trace?.push(`+${b}<sheet ${toHood}>${toOther}`);
      sheets.delete(b);
      H.add(b);
      queue.push(b);
    }
  } while (queue.length);
  if (!H.has(P.carrier)) return no(`the part bored round the pin (${P.carrier}) does not turn with the hood`);
  // a slide found before the part it slides on joined the hood is no slide
  for (const b of H) slides.delete(b);

  // ...nor is one that touches nothing but the hood and its joints: with nothing else to hold it, it is
  // the hood's own (a fragment of it, a rivet)
  for (let moved = true; moved; ) {
    moved = false;
    for (const b of slides) {
      if (touching(b).some((o) => !H.has(o) && !joints.has(o) && !pinions.has(o))) continue;
      trace?.push(`+${b} own`);
      slides.delete(b);
      H.add(b);
      moved = true;
    }
  }
  // 4. its actuator: a pinion meshed with a sector on the hood
  const gears: { bodies: number[]; ratio: number; sector: number; at: V3 }[] = [];
  for (const j of pinions) {
    const g = lineOf(j);
    if (!g || onLine(g, pl)) continue;
    const d = offLine(g.pivot, pl);
    const sector = d - g.radius;
    // a pinion is a gear a servo turns: not a screw head beside the hood
    if (!(sector > 0) || !(g.radius >= PINION_MIN_IN) || sector / g.radius > RATIO_MAX) continue;
    let meets = false;
    eachVertex(parts, H, (x, y, z) => {
      if (!meets && Math.abs(offLine([x, y, z], pl) - sector) <= BORE_OVER_IN && offLine([x, y, z], g) <= g.radius + BORE_OVER_IN) meets = true;
    });
    if (meets) gears.push({ bodies: [j], ratio: -sector / g.radius, sector, at: g.pivot });
  }
  if (!gears.length) return no('no actuator');
  // which way is up: a small turn about the axis raises the shot, or lowers it
  const up = hoodAxis(parts, [...H], pl);
  if (!up) return no('the hood is straight above its pin');
  const dir = stored.dir as V3;
  const elev = (d: V3): number => Math.atan2(d[2], Math.hypot(d[0], d[1]));
  const eps = 1e-3;
  const sign: 1 | -1 = elev(turn(dir, [0, 0, 0], up, Math.cos(eps), Math.sin(eps))) > elev(dir) ? 1 : -1;
  const axis = scale(up, sign);
  // 5. its travel: first as far as the pinion stays within the sector's teeth (the hood's material at the
  // sector's radius, along the pinion's own span) as the hood turns
  let lo = -HOOD_TRAVEL_MAX;
  let hi = HOOD_TRAVEL_MAX;
  const { u, v } = lineFrame(axis);
  for (const g of gears) {
    const gl = lineOf(g.bodies[0])!;
    const ang = (p: V3): number => {
      const d = sub(p, P.line.pivot);
      return Math.atan2(dot(d, v), dot(d, u));
    };
    const at = ang(g.at);
    let dLo = Infinity;
    let dHi = -Infinity;
    const sLo = dot(sub(gl.pivot, P.line.pivot), axis) + Math.min(gl.lo, gl.hi) * Math.sign(dot(gl.axis, axis) || 1);
    const sHi = dot(sub(gl.pivot, P.line.pivot), axis) + Math.max(gl.lo, gl.hi) * Math.sign(dot(gl.axis, axis) || 1);
    const s0 = Math.min(sLo, sHi) - BORE_OVER_IN;
    const s1 = Math.max(sLo, sHi) + BORE_OVER_IN;
    eachVertex(parts, H, (x, y, z) => {
      const p: V3 = [x, y, z];
      const s = dot(sub(p, P.line.pivot), axis);
      if (s < s0 || s > s1 || Math.abs(offLine(p, pl) - g.sector) > BORE_OVER_IN) return;
      let d = ang(p) - at;
      d -= 2 * Math.PI * Math.round(d / (2 * Math.PI));
      if (Math.abs(d) > Math.PI / 2) return;
      dLo = Math.min(dLo, d);
      dHi = Math.max(dHi, d);
    });
    if (!(dHi >= 0 && dLo <= 0)) return no('the hood is not in mesh with its pinion');
    // turned by th, the sector's teeth span [dLo + th, dHi + th] round the pivot: the pinion stays in it
    lo = Math.max(lo, -dHi);
    hi = Math.min(hi, -dLo);
  }
  if (!(hi > lo)) return no('the hood has no travel in mesh');
  // ...then cut down where it would run INTO a part it does not carry (`hoodTravel`). ⚠️ NOT WHERE IT COMES
  // NEAR ONE (2026-12-19, review): an imported robot's hood stopped at a thin body and another's at rings
  // beside its pivot, and moved under a degree in play. What does not stop it:
  // the pin and its mount; what turns round the pin's own line (a race, a spacer, a body of revolution
  // on it, and with the pin on the flywheel's axle the flywheel's row, which keeps its distance to all the
  // hood sweeps); the pinion it is geared to (a round part beside it that meshes nothing, a screw, counts);
  // the faces it slides on (a CAD often has them pass a hair into each other);
  // every sheet and every body thinner than `HOOD_THIN_IN`.
  // ⚠️ A SOLID READ FACE BY FACE IS STILL ONE SOLID (2026-12-19, review). A solid too big for a STEP piece is
  // read a body per face (`solids`: the read's own table, `ImportSetup.solids`), and a flat face reads no
  // thickness. Taken as sheets, a fixed solid read that way stopped nothing; taken face by face, the
  // hood's own solid, half grown into it, stopped it within a hundredth of a degree (an imported robot). A
  // solid with a body in the hood moves with it whole; any other is counted whole, whatever its faces'
  // thickness reads. (An open-surface test does not tell them apart: a solid's faces are meshed apart,
  // and on an imported robot nearly every body read open.)
  const faceOfSolid = new Set<number>();
  let joined = 0;
  for (const r of solids ?? []) {
    const ids = fromRanges(r);
    if (ids.length < 2) continue;
    for (const b of ids) faceOfSolid.add(b);
    if (!ids.some((b) => H.has(b))) continue;
    for (const b of ids) if (!H.has(b)) {
      H.add(b);
      joined++;
    }
  }
  if (joined) trace?.push(`+${joined} bodies of the hood's own solids`);
  const thin = new Map<number, boolean>();
  const coaxial = (b: number): boolean => {
    // only a body the pin's line passes through its box can be round it (`lineOf` reads every vertex)
    const c: V3 = [(st.min[3 * b] + st.max[3 * b]) / 2 - pl.pivot[0], (st.min[3 * b + 1] + st.max[3 * b + 1]) / 2 - pl.pivot[1], (st.min[3 * b + 2] + st.max[3 * b + 2]) / 2 - pl.pivot[2]];
    const s = dot(c, pl.axis);
    const half = size(b) / 2;
    if (Math.hypot(c[0] - s * pl.axis[0], c[1] - s * pl.axis[1], c[2] - s * pl.axis[2]) > half) return false;
    const l = lineOf(b);
    return !!l && onLine(l, pl);
  };
  const onAxle = onLine(P.line, axle);
  const skip = (b: number): boolean => {
    if (b === P.b || b === P.mount || joints.has(b) || slides.has(b) || (onAxle && fly.has(b))) return true;
    if (gears.some((g) => g.bodies.includes(b))) return true;
    if (faceOfSolid.has(b)) return coaxial(b);
    if (sheets.has(b)) return true;
    let t = thin.get(b);
    if (t === undefined) thin.set(b, (t = thickness(parts, b) < HOOD_THIN_IN));
    return t || coaxial(b);
  };
  const travel = hoodTravel(parts, [...H], skip, P.line.pivot, axis, lo, hi, !!trace);
  trace?.push(`teeth ${(lo / DEG).toFixed(1)}..${(hi / DEG).toFixed(1)}`, `hood ${[...H].join(',')}`);
  // a pin through the hood into a face it slides on holds it there (a bolt through its arm into its side
  // plate): a round part, square to the face, off the pivot's line, that the hood carries or the file has
  // passing into it
  const boxesMeet = (x: number, y: number): boolean => [0, 1, 2].every((k) => st.min[3 * x + k] <= st.max[3 * y + k] && st.min[3 * y + k] <= st.max[3 * x + k]);
  for (const o of [...H, ...travel.overlap]) {
    const near = [...slides].filter((x) => boxesMeet(o, x));
    if (!near.length) continue;
    const l = lineOf(o);
    if (!l || onLine(l, pl)) continue;
    const into = hoodTravel(parts, [o], (b) => !near.includes(b), P.line.pivot, axis, 0, 0, false).overlap;
    if (into.length) return no(`the hood is pinned to part ${into[0]} (part ${o})`);
  }
  lo = travel.lo;
  hi = travel.hi;
  if (!(hi - lo >= HOOD_MIN_TRAVEL)) return no(`the hood turns under ${HOOD_MIN_TRAVEL / DEG}° (${(lo / DEG).toFixed(1)}..${(hi / DEG).toFixed(1)}°): parts ${travel.stops.join(' and ')} stop it`);
  const r1 = (x: number): number => Math.round(x * 10) / 10;
  return {
    hood: {
      bodies: [...H].sort((x, y) => x - y),
      pin: P.b,
      fileDeg: r1(stored.elevDeg),
      sign,
      lo: r1(lo / DEG),
      hi: r1(hi / DEG),
      gears: gears.map((g) => ({ bodies: g.bodies, ratio: g.ratio })),
      found: true,
    },
    why: `pin ${P.b}${P.mount < 0 ? ' (the flywheel shaft)' : ''}, ${gears.length} gear ${gears.map((g) => g.ratio.toFixed(2)).join(',')}, ${slides.size} slide, travel ${r1(lo / DEG)}..${r1(hi / DEG)}° (stops ${travel.stops.join(',')}), clear ${travel.clear.toFixed(3)} in, ${travel.overlap.length} overlapping in the file`,
  };
}

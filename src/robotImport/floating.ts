/**
 * PARTS THAT FLOAT APART FROM THE ROBOT (`docs/area/robot-import.md`, "Deleting parts"). DOM-free and
 * three-free. A CAD file can carry a body that is not on the robot at all: a reference cube, a part
 * parked beside the assembly. It inflates the footprint and the size, and it would be stored and
 * drawn with the robot. The editor offers to delete what this finds; it never deletes on its own.
 *
 * The rule is on the bodies' boxes (`bodyStats`): two bodies are joined when their boxes come within
 * `FLOAT_GAP_IN` of each other, the joined group with the most surface is the robot, and every other
 * group floats. A box is larger than its body, so this only ever errs toward joining: a part it flags
 * is at least `FLOAT_GAP_IN` from every box on the robot. Measured 2026-10-04 on eight real STEP
 * files: the Offset Robotics concept robot's one stray part (a 0.6 in node with its two screws,
 * 9.2 in from the robot) is flagged, and nothing on goBILDA's three, REV's or AndyMark's three starter
 * bots, read at Full or at Light (whose left-out fasteners leave gaps), even with boxes joined only
 * when they come within 0.05 in.
 */
import type { MeshPart } from './geometry';
import { bodyStats, touchingPairs } from './motion';
import type { FloatingGroup } from './types';

/** bodies whose boxes come this close are one group, inches */
export const FLOAT_GAP_IN = 0.5;

/** the box gap between bodies `a` and `b` (Euclidean; 0 when they overlap) */
function boxGap(min: Float64Array, max: Float64Array, a: number, b: number): number {
  let s = 0;
  for (let k = 0; k < 3; k++) {
    const d = Math.max(0, min[3 * b + k] - max[3 * a + k], min[3 * a + k] - max[3 * b + k]);
    s += d * d;
  }
  return Math.sqrt(s);
}

/**
 * Every group of bodies that floats apart from the robot, nearest first. `parts` are in inches (the
 * MODEL frame); a model of one body, or with no body ids, has none.
 */
export function findFloatingParts(parts: readonly MeshPart[], gapIn = FLOAT_GAP_IN): FloatingGroup[] {
  return floatGroups(parts, gapIn).out;
}

/** each body's surface area, in the parts' own units squared */
function bodyAreas(parts: readonly MeshPart[], n: number): Float64Array {
  const area = new Float64Array(n);
  for (const p of parts) {
    const a = p.positions;
    const body = p.body;
    if (!body) continue;
    const idx = p.indices;
    const tris = idx ? idx.length / 3 : a.length / 9;
    for (let t = 0; t < tris; t++) {
      const i0 = idx ? idx[3 * t] : 3 * t;
      const i1 = idx ? idx[3 * t + 1] : 3 * t + 1;
      const i2 = idx ? idx[3 * t + 2] : 3 * t + 2;
      const ux = a[3 * i1] - a[3 * i0], uy = a[3 * i1 + 1] - a[3 * i0 + 1], uz = a[3 * i1 + 2] - a[3 * i0 + 2];
      const vx = a[3 * i2] - a[3 * i0], vy = a[3 * i2 + 1] - a[3 * i0 + 1], vz = a[3 * i2 + 2] - a[3 * i0 + 2];
      const b = body[i0];
      if (b < n) area[b] += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
    }
  }
  return area;
}

/** a stray is at most this share of the robot's plan box and of its surface */
const STRAY_SHARE = 0.1;
/** ...at least this far from it, inches */
export const STRAY_GAP_IN = 1;
/** a wheel-like body: a disc (two sides within this share of each other, the third under `STRAY_DISC_THIN` of
 *  them) a wheel's size, inches */
const STRAY_ROUND = 0.15;
const STRAY_DISC_THIN = 0.8;
const STRAY_WHEEL_D_IN: readonly [number, number] = [1.5, 6];

/**
 * ⚠️ **ONLY A SMALL PART CLEAR OF THE ROBOT IS LEFT OUT** when the up axis, the floor and a fold's lines are
 * read (2026-12-19, review of an imported-robot round). A robot drawn in two pieces that do not touch (a
 * drive base under a heavier deck, wheel pods clear of the chassis: the fasteners left out) is still the
 * robot. A stray is a group of `findFloatingParts` (the robot: the group of the most surface) that is under
 * `STRAY_SHARE` of the robot's plan box and of its surface, `STRAY_GAP_IN` or more from it, holds no
 * wheel-like disc that holds the robot up (`stands`), and does not stand over the robot's plan (wholly under it, it is a stray: spare parts
 * drawn under the wheels). `plan`: the plan is x, y (the MODEL frame); without it (the up axis not chosen
 * yet) every pair of axes is a plan for the size share, and over and under cannot be told apart.
 * `unit`: inches per unit of `parts`. Its bodies.
 */
export function strayParts(parts: readonly MeshPart[], unit = 1, plan = true): number[] {
  return floatsAndStrays(parts, unit, plan).strays;
}

/** each parts array's reads (`floatsAndStrays`), by unit and plan: an import reads the same parts several times */
const floatsCache = new WeakMap<readonly MeshPart[], Map<string, { floating: FloatingGroup[]; strays: number[] }>>();

/** `findFloatingParts` and `strayParts` off one read of the groups (the measure needs both); a copy, so a caller may change it */
export function floatsAndStrays(parts: readonly MeshPart[], unit = 1, plan = true): { floating: FloatingGroup[]; strays: number[] } {
  const byKey = floatsCache.get(parts) ?? floatsCache.set(parts, new Map()).get(parts)!;
  const k = `${unit}|${plan}`;
  const r = byKey.get(k) ?? byKey.set(k, readFloatsAndStrays(parts, unit, plan)).get(k)!;
  return { floating: r.floating.map((g) => ({ ...g, bodies: [...g.bodies], size: [...g.size] as [number, number, number] })), strays: [...r.strays] };
}

function readFloatsAndStrays(parts: readonly MeshPart[], unit: number, plan: boolean): { floating: FloatingGroup[]; strays: number[] } {
  const { st, robot, out } = floatGroups(parts, FLOAT_GAP_IN / unit);
  if (!out.length) return { floating: out, strays: [] };
  const area = bodyAreas(parts, st.n.length);
  const boxOf = (g: readonly number[]) => {
    const lo = [Infinity, Infinity, Infinity];
    const hi = [-Infinity, -Infinity, -Infinity];
    for (const b of g) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], st.min[3 * b + k]); hi[k] = Math.max(hi[k], st.max[3 * b + k]); }
    return { lo, hi };
  };
  const surf = (g: readonly number[]) => g.reduce((s, b) => s + area[b], 0);
  const rb = boxOf(robot);
  const rs = surf(robot);
  const pairs: [number, number][] = plan ? [[0, 1]] : [[0, 1], [0, 2], [1, 2]];
  const planArea = (b: { lo: number[]; hi: number[] }, [i, j]: [number, number]) => (b.hi[i] - b.lo[i]) * (b.hi[j] - b.lo[j]);
  const meets = (b: { lo: number[]; hi: number[] }, k: number) => b.lo[k] <= rb.hi[k] && b.hi[k] >= rb.lo[k];
  // over the robot's plan is the robot's, in the MODEL frame, unless wholly under it (spare parts drawn
  // under the wheels); with no up axis yet, under and over cannot be told apart, and size decides
  const over = (b: { lo: number[]; hi: number[] }) => plan && meets(b, 0) && meets(b, 1) && b.hi[2] > rb.lo[2];
  const wheelLike = (b: number): boolean => {
    const d = [0, 1, 2].map((k) => (st.max[3 * b + k] - st.min[3 * b + k]) * unit).sort((x, y) => y - x);
    for (const [a, c, t] of [[d[0], d[1], d[2]], [d[1], d[2], d[0]]]) {
      if (a <= c * (1 + STRAY_ROUND) && t <= STRAY_DISC_THIN * c && c >= STRAY_WHEEL_D_IN[0] && a <= STRAY_WHEEL_D_IN[1]) return true;
    }
    return false;
  };
  // ⚠️ A CLEAR PART'S DISCS KEEP IT ON THE ROBOT ONLY IF THEY CAN HOLD IT UP (2026-12-19): wheel pods drawn
  // clear of the chassis are the robot, two spare small wheels parked behind it are not. The floor contacts
  // of every wheel-like disc, the robot's and the clear parts' (their boxes' centres across the up axis,
  // those whose low end is within `STRAY_CONTACT_IN` of the floor), must hold the centre of the robot's plan
  // box, where the robot's own discs alone do not (a robot on its own wheels needs no spare one). With no up
  // axis yet, any of the six directions may be down
  const robotDiscs = robot.filter(wheelLike);
  const clearDiscs = out.flatMap((g) => g.bodies.filter(wheelLike));
  const ups: [number, number][] = plan ? [[2, -1]] : [0, 1, 2].flatMap((k) => [[k, -1], [k, 1]] as [number, number][]);
  const all = { lo: [0, 1, 2].map((k) => Math.min(rb.lo[k], ...clearDiscs.map((b) => st.min[3 * b + k]))), hi: [0, 1, 2].map((k) => Math.max(rb.hi[k], ...clearDiscs.map((b) => st.max[3 * b + k]))) };
  const stands = (discs: readonly number[]): boolean =>
    ups.some(([k, sg]) => {
      const floor = sg < 0 ? all.lo[k] : all.hi[k];
      const [i, j] = [0, 1, 2].filter((x) => x !== k);
      const pts: [number, number][] = [];
      for (const b of discs) {
        const end = sg < 0 ? st.min[3 * b + k] : st.max[3 * b + k];
        if (Math.abs(end - floor) * unit > STRAY_CONTACT_IN) continue;
        pts.push([(st.min[3 * b + i] + st.max[3 * b + i]) / 2, (st.min[3 * b + j] + st.max[3 * b + j]) / 2]);
      }
      return hullHolds(pts, [(rb.lo[i] + rb.hi[i]) / 2, (rb.lo[j] + rb.hi[j]) / 2]);
    });
  const held = clearDiscs.length > 0 && stands([...robotDiscs, ...clearDiscs]) && !stands(robotDiscs);
  const left: number[] = [];
  for (const g of out) {
    const gb = boxOf(g.bodies);
    // (a lone body is clear at the float gap: an assembly drawn without its fasteners is several bodies;
    // one body with nothing within `FLOAT_GAP_IN` was fastened to nothing, 2026-12-19, an imported robot's
    // wheel insert drawn without its wheel or shaft)
    if (g.bodies.length > 1 && g.gapIn * unit < STRAY_GAP_IN) continue;
    if (surf(g.bodies) > STRAY_SHARE * rs) continue;
    if (pairs.some((pr) => planArea(gb, pr) > STRAY_SHARE * planArea(rb, pr)) || over(gb)) continue;
    if (g.bodies.some(wheelLike) && held) continue;
    left.push(...g.bodies);
  }
  return { floating: out, strays: left };
}

/** a disc's low end this near the floor is a floor contact, inches */
const STRAY_CONTACT_IN = 0.5;

/** does the convex hull of `pts` hold `c`? (fewer than three points hold nothing) */
function hullHolds(pts: readonly [number, number][], c: readonly [number, number]): boolean {
  if (pts.length < 3) return false;
  const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: readonly number[], a: readonly number[], b: readonly number[]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (q: [number, number][]) => {
    const h: [number, number][] = [];
    for (const x of q) {
      while (h.length >= 2 && cross(h[h.length - 2], h[h.length - 1], x) <= 0) h.pop();
      h.push(x);
    }
    h.pop();
    return h;
  };
  const hull = [...half(p), ...half(p.slice().reverse())];
  if (hull.length < 3) return false;
  for (let i = 0; i < hull.length; i++) if (cross(hull[i], hull[(i + 1) % hull.length], c) < 0) return false;
  return true;
}

/** the groups `findFloatingParts` reads, the robot's bodies with them */
function floatGroups(parts: readonly MeshPart[], gapIn: number): { st: ReturnType<typeof bodyStats>; robot: number[]; out: FloatingGroup[] } {
  const st = bodyStats(parts);
  const ids = st.ids;
  if (ids.length < 2) return { st, robot: ids.slice(), out: [] };
  const { min, max } = st;
  // join boxes within the gap: a sweep along x, then a union-find over the bodies
  const order = ids.slice().sort((a, b) => min[3 * a] - min[3 * b] || a - b);
  const parent = new Int32Array(st.n.length);
  for (const b of ids) parent[b] = b;
  const find = (x: number): number => {
    let r = x;
    while (parent[r] !== r) r = parent[r];
    while (x !== r) {
      const n = parent[x];
      parent[x] = r;
      x = n;
    }
    return r;
  };
  for (let i = 0; i < order.length; i++) {
    const a = order[i];
    const reach = max[3 * a] + gapIn;
    for (let j = i + 1; j < order.length; j++) {
      const b = order[j];
      if (min[3 * b] > reach) break;
      const ra = find(a);
      const rb = find(b);
      if (ra === rb || boxGap(min, max, a, b) > gapIn) continue;
      parent[ra] = rb;
    }
  }
  const groups = new Map<number, number[]>();
  for (const b of ids) {
    const r = find(b);
    const g = groups.get(r);
    if (g) g.push(b);
    else groups.set(r, [b]);
  }
  if (groups.size < 2) return { st, robot: ids.slice(), out: [] };
  // the robot: the group of the most surface (the first, ids ascending, on a tie). Not the most vertices: a
  // finely meshed deck drawn clear of its drive base outnumbered it
  const area = bodyAreas(parts, st.n.length);
  const surf = (g: number[]): number => g.reduce((s, b) => s + area[b], 0);
  let robot: number[] = [];
  let best = -1;
  for (const g of groups.values()) if (surf(g) > best) [robot, best] = [g, surf(g)];
  const out: FloatingGroup[] = [];
  for (const g of groups.values()) {
    if (g === robot) continue;
    let gap = Infinity;
    for (const a of g) for (const b of robot) gap = Math.min(gap, boxGap(min, max, a, b));
    const lo = [Infinity, Infinity, Infinity];
    const hi = [-Infinity, -Infinity, -Infinity];
    for (const b of g) {
      for (let k = 0; k < 3; k++) {
        lo[k] = Math.min(lo[k], min[3 * b + k]);
        hi[k] = Math.max(hi[k], max[3 * b + k]);
      }
    }
    out.push({ bodies: g.slice().sort((x, y) => x - y), gapIn: gap, size: [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]] });
  }
  return { st, robot, out: out.sort((x, y) => x.gapIn - y.gapIn || x.bodies[0] - y.bodies[0]) };
}

/**
 * PARTS THAT HANG BELOW THE FLOOR THE ROBOT STANDS ON (2026-11-27; `standFloor`, `geometry.ts`): when a
 * small part below the wheels would have been the floor, the floor is raised to the wheels and that part
 * is offered for deleting like a floating part, with the same Keep and Delete (kept, it stays below the
 * floor and the robot still stands on its wheels). `bodies` are what lies below the raised floor; those
 * whose boxes come within `FLOAT_GAP_IN` of each other are one group, as floating parts are. Each group
 * says how far it hangs below the floor (`hangIn`, from the MODEL frame's z = 0) and its gap to the rest
 * of the robot (often 0: it is attached). Deepest first.
 */
export function hangingParts(parts: readonly MeshPart[], bodies: readonly number[], gapIn = FLOAT_GAP_IN): FloatingGroup[] {
  const st = bodyStats(parts);
  const below = bodies.filter((b) => b < st.n.length && st.n[b] > 0);
  if (!below.length) return [];
  const { min, max } = st;
  const set = new Set(below);
  const parent = new Map<number, number>(below.map((b) => [b, b]));
  const find = (x: number): number => {
    while (parent.get(x)! !== x) x = parent.get(x)!;
    return x;
  };
  for (let i = 0; i < below.length; i++) {
    for (let j = i + 1; j < below.length; j++) {
      if (boxGap(min, max, below[i], below[j]) > gapIn) continue;
      const a = find(below[i]);
      const b = find(below[j]);
      if (a !== b) parent.set(Math.max(a, b), Math.min(a, b));
    }
  }
  const groups = new Map<number, number[]>();
  for (const b of below) {
    const r = find(b);
    const g = groups.get(r);
    if (g) g.push(b);
    else groups.set(r, [b]);
  }
  const rest = st.ids.filter((b) => !set.has(b));
  const out: FloatingGroup[] = [];
  for (const g of groups.values()) {
    const lo = [Infinity, Infinity, Infinity];
    const hi = [-Infinity, -Infinity, -Infinity];
    for (const b of g) {
      for (let k = 0; k < 3; k++) {
        lo[k] = Math.min(lo[k], min[3 * b + k]);
        hi[k] = Math.max(hi[k], max[3 * b + k]);
      }
    }
    let gap = Infinity;
    for (const a of g) for (const b of rest) gap = Math.min(gap, boxGap(min, max, a, b));
    out.push({ bodies: g.slice().sort((x, y) => x - y), gapIn: Number.isFinite(gap) ? gap : 0, size: [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]], hangIn: Math.max(0, -lo[2]) });
  }
  return out.sort((x, y) => (y.hangIn ?? 0) - (x.hangIn ?? 0) || x.bodies[0] - y.bodies[0]);
}

/** bodies this close touch (`floorFixture`), inches */
export const FIXTURE_TOUCH_IN = 0.02;

/**
 * THE FLOOR FIXTURE WITH A GROUND PLATE (2026-12-19): of `below` (the bodies that reach below the floor
 * the wheels stand on, MODEL frame), those wholly below it and not joined to the robot. Bodies that touch
 * are one group; a group that touches nothing but the plate and each other sits on the plate, not on the
 * robot. A part below the floor that touches the robot is not one.
 */
export function floorFixture(parts: readonly MeshPart[], below: readonly number[], plate: readonly number[]): number[] {
  const st = bodyStats(parts);
  const fixed = new Set(plate);
  // wholly below the floor (MODEL frame: z = 0)
  const cand = below.filter((b) => !fixed.has(b) && b < st.n.length && st.n[b] > 0 && st.max[3 * b + 2] <= FIXTURE_TOUCH_IN);
  if (!cand.length) return [];
  const inBelow = new Set([...cand, ...plate]);
  const { min, max } = st;
  // the robot's bodies within touching distance of a candidate's box
  const near = st.ids.filter((b) => !inBelow.has(b) && cand.some((c) => boxGap(min, max, b, c) <= FIXTURE_TOUCH_IN));
  const touch = touchingPairs(parts, new Set([...cand, ...near]), FIXTURE_TOUCH_IN);
  const isCand = new Set(cand);
  const parent = new Map<number, number>(cand.map((b) => [b, b]));
  const find = (x: number): number => {
    while (parent.get(x)! !== x) x = parent.get(x)!;
    return x;
  };
  const joined = new Set<number>();
  for (const c of cand) {
    for (const o of touch.get(c) ?? []) {
      if (!isCand.has(o)) joined.add(c);
      else {
        const a = find(c);
        const b = find(o);
        if (a !== b) parent.set(Math.max(a, b), Math.min(a, b));
      }
    }
  }
  const bad = new Set([...joined].map(find));
  return cand.filter((c) => !bad.has(find(c))).sort((a, b) => a - b);
}

/**
 * A BODY THAT IS A GAME BALL (2026-11-27): teams model the season's balls in their robot, sitting in
 * the hopper, so the robot always looks loaded. Such a body is offered for deleting like a floating
 * part (nothing goes without a click). It must be ONE body, as close to a sphere as a mesh of one is,
 * and as big as one of `diameters` (the games' own balls, inches; `GAME_BALL_DIAMETERS_IN` in
 * `measureSession.ts`):
 *  · its box is within `PIECE_CUBE` of a cube, and its mean side within `PIECE_D_SHARE` (or
 *    `PIECE_D_MIN_IN`) of a diameter;
 *  · every vertex lies between `PIECE_R_IN` and `PIECE_R_OUT` of that side from the box's centre
 *    (a hollow ball's inner wall included), and some lie on the shell in each of the eight octants.
 * Names never reach the measurement, so they play no part. The vertex test is what keeps a wheel out:
 * a wheel as wide as it is tall has a near-cubic box, but its hub and bore sit far inside the shell
 * (measured on real team assemblies, 2026-11-27).
 */
const PIECE_CUBE = 1.06;
const PIECE_D_SHARE = 0.05;
const PIECE_D_MIN_IN = 0.1;
const PIECE_R_IN = 0.4;
const PIECE_R_OUT = 0.54;

export function findGamePieces(parts: readonly MeshPart[], diameters: readonly number[]): FloatingGroup[] {
  const ds = diameters.filter((d) => Number.isFinite(d) && d > 0);
  if (!ds.length) return [];
  const st = bodyStats(parts);
  const cands = new Map<number, { c: number[]; side: number; d: number; lo: number; hi: number; oct: number }>();
  for (const b of st.ids) {
    const e = [0, 1, 2].map((k) => st.max[3 * b + k] - st.min[3 * b + k]);
    if (!(Math.min(...e) > 0) || Math.max(...e) / Math.min(...e) > PIECE_CUBE) continue;
    const side = (e[0] + e[1] + e[2]) / 3;
    let d = 0;
    for (const x of ds) if (Math.abs(side - x) <= Math.max(PIECE_D_SHARE * x, PIECE_D_MIN_IN) && (!d || Math.abs(side - x) < Math.abs(side - d))) d = x;
    if (!d) continue;
    cands.set(b, { c: [0, 1, 2].map((k) => (st.min[3 * b + k] + st.max[3 * b + k]) / 2), side, d, lo: Infinity, hi: 0, oct: 0 });
  }
  if (!cands.size) return [];
  for (const p of parts) {
    if (!p.body) continue;
    const a = p.positions;
    for (let i = 0; i < p.body.length; i++) {
      const f = cands.get(p.body[i]);
      if (!f) continue;
      const dx = a[3 * i] - f.c[0];
      const dy = a[3 * i + 1] - f.c[1];
      const dz = a[3 * i + 2] - f.c[2];
      const r = Math.hypot(dx, dy, dz);
      if (r < f.lo) f.lo = r;
      if (r > f.hi) f.hi = r;
      if (r >= 0.45 * f.side) f.oct |= 1 << ((dx > 0 ? 1 : 0) + (dy > 0 ? 2 : 0) + (dz > 0 ? 4 : 0));
    }
  }
  const out: FloatingGroup[] = [];
  for (const [b, f] of cands) {
    if (f.lo < PIECE_R_IN * f.side || f.hi > PIECE_R_OUT * f.side || f.oct !== 0xff) continue;
    out.push({ bodies: [b], gapIn: 0, size: [0, 1, 2].map((k) => st.max[3 * b + k] - st.min[3 * b + k]) as [number, number, number], pieceIn: f.d });
  }
  return out.sort((x, y) => x.bodies[0] - y.bodies[0]);
}

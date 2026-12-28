/**
 * ⚠️ **A DETAIL CHANGE KEEPS THE PLAYER'S WORK (Phase 4, 2026-12-20).** The same file read at another Detail numbers
 * its bodies again: Light leaves small solids out and a solid read by its faces splits into other pieces, so about
 * half the ids name another solid (measured on real team assemblies). Every body-keyed field is therefore carried
 * BY POSITION, never by id or name: each body's box (centre and size, the file's own frame, the same for both
 * reads) is matched to the other read's (`matchBodies`), and the setup is rewritten through that map
 * (`carrySetup`). A body with no match at the new Detail is dropped from what held it and counted (`lost`).
 * DOM-free; the editor runs it when the new model lands, then searches again (`edits.landCarried`).
 */
import { fromRanges } from '../solids';
import { canonRow } from './motionList';
import { foldAway, replay, sourcesOf, type Noted } from './awayEdits';
import { changesOf, copied, hoodChanges, linkParts, mineOf, partsAsFound, partsMoved, searched, seenOf, cleanRecords, tidyEdits, TRUST_KEYS, trustOf, trustSeen } from './motionEdits';
import type { CarryFrom, CarryLinks, CarryMine, CarryWas, DetailNote, HoodSetup, ImportSetup, MotionGroup, MotionRole, PartColor, RemovedRow } from '../types';

/** a body's box: its centre and its size per axis, the file's frame */
export interface BodyBox {
  c: [number, number, number];
  e: [number, number, number];
}

/** every body of a model's parts, by id (`MeshPart.body`; a part with none is body 0) */
export function bodyBoxes(parts: readonly { positions: ArrayLike<number>; body?: ArrayLike<number> | null }[]): Map<number, BodyBox> {
  const lo = new Map<number, number[]>();
  for (const p of parts) {
    const n = Math.floor(p.positions.length / 3);
    for (let v = 0; v < n; v++) {
      const b = p.body ? p.body[v] : 0;
      let r = lo.get(b);
      if (!r) lo.set(b, (r = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]));
      for (let k = 0; k < 3; k++) {
        const x = p.positions[v * 3 + k];
        if (x < r[k]) r[k] = x;
        if (x > r[k + 3]) r[k + 3] = x;
      }
    }
  }
  const out = new Map<number, BodyBox>();
  for (const id of [...lo.keys()].sort((a, b) => a - b)) {
    const r = lo.get(id)!;
    if (!Number.isFinite(r[0])) continue;
    out.set(id, { c: [(r[0] + r[3]) / 2, (r[1] + r[4]) / 2, (r[2] + r[5]) / 2], e: [r[3] - r[0], r[4] - r[1], r[5] - r[2]] });
  }
  return out;
}

/**
 * THE TOLERANCES, as fractions: a body matches one whose centre is within `CARRY_CENTRE` of its largest side and
 * whose size differs by at most `CARRY_SIZE` of it on every axis, each never under `CARRY_FLOOR` (`× 2` for the size)
 * of the whole model's largest side. Measured: Light's simplifier moves a small part's centre by up to about 6 % of
 * its size and its size by up to about 20 %.
 */
export const CARRY_CENTRE = 0.08;
export const CARRY_SIZE = 0.3;
export const CARRY_FLOOR = 1e-3;

const big = (b: BodyBox): number => Math.max(b.e[0], b.e[1], b.e[2]);
const lo = (b: BodyBox, k: number, g = 0): number => b.c[k] - b.e[k] / 2 - g;
const hi = (b: BodyBox, k: number, g = 0): number => b.c[k] + b.e[k] / 2 + g;

/** a box's volume, never zero (a face read alone is flat) */
const vol = (b: BodyBox): number => Math.max(b.e[0], 1e-12) * Math.max(b.e[1], 1e-12) * Math.max(b.e[2], 1e-12);
/** the volume two boxes share */
const overlap = (a: BodyBox, b: BodyBox): number => [0, 1, 2].reduce((v, k) => v * Math.max(0, Math.min(hi(a, k), hi(b, k)) - Math.max(lo(a, k), lo(b, k))), 1);

/**
 * THE BODY MAP, `from` (the read the setup names) to `to` (the new read): each body to the bodies it is now,
 * none when it is not there. Deterministic (score, then the lower ids):
 * 1. one to one: every pair within the tolerances, assigned by ascending score (centre and size, each over its
 *    tolerance) over ALL pairs, then improved by swapping two assignments when that lowers their summed score (two
 *    identical parts close together that the other Detail shifts by more than half their gap stay each its own);
 * 2. a body still unmatched is the bodies of `to` still unmatched that lie in its box, none half inside bigger ones,
 *    and fill it (a solid split into pieces at that Detail). The candidates are scanned in a list sorted along x, so
 *    a body the size of the model costs one pass over the unmatched bodies;
 * 3. the same the other way round: a body of `to` still unmatched takes the unmatched bodies of `from` that lie in its
 *    box and fill it, each of which is that body there.
 * Not a "smallest body around it" rule: a small part Light leaves out sits inside a bigger body, and is gone, not it.
 * A copy read once at the other Detail is gone too (the copy matched is the only one there). Then `bySolid`.
 */
export function matchBodies(from: ReadonlyMap<number, BodyBox>, to: ReadonlyMap<number, BodyBox>): Map<number, number[]> {
  let D = 0;
  for (let k = 0; k < 3; k++) {
    let a = Infinity;
    let b = -Infinity;
    for (const m of [from, to])
      for (const x of m.values()) {
        a = Math.min(a, lo(x, k));
        b = Math.max(b, hi(x, k));
      }
    if (b > a) D = Math.max(D, b - a);
  }
  const floor = CARRY_FLOOR * (D || 1);
  const tolC = (b: BodyBox): number => Math.max(floor, CARRY_CENTRE * big(b));
  const tolE = (b: BodyBox): number => Math.max(2 * floor, CARRY_SIZE * big(b));
  // a grid over `to`'s centres (a cell is 8 floors; a radius is a tolerance, at most 8 % of the model)
  const cell = Math.max(8 * floor, 1e-9);
  const grid = new Map<string, number[]>();
  const toIds = [...to.keys()].sort((a, b) => a - b);
  const keyOf = (c: readonly number[]): [number, number, number] => [Math.floor(c[0] / cell), Math.floor(c[1] / cell), Math.floor(c[2] / cell)];
  for (const j of toIds) {
    const k = keyOf(to.get(j)!.c).join();
    const l = grid.get(k);
    if (l) l.push(j);
    else grid.set(k, [j]);
  }
  const near = (c: readonly number[], r: number): number[] => {
    const n = Math.ceil(r / cell);
    const k0 = keyOf(c);
    const out: number[] = [];
    for (let a = -n; a <= n; a++) for (let b = -n; b <= n; b++) for (let z = -n; z <= n; z++) for (const j of grid.get(`${k0[0] + a},${k0[1] + b},${k0[2] + z}`) ?? []) out.push(j);
    return out;
  };
  const fromIds = [...from.keys()].sort((a, b) => a - b);
  // 1. every pair within the tolerances, and each body's candidates with their scores
  const pairs: [number, number, number][] = [];
  const cand = new Map<number, Map<number, number>>();
  for (const i of fromIds) {
    const A = from.get(i)!;
    const tc = tolC(A);
    const te = tolE(A);
    for (const j of near(A.c, tc)) {
      const B = to.get(j)!;
      const dc = Math.hypot(A.c[0] - B.c[0], A.c[1] - B.c[1], A.c[2] - B.c[2]);
      const de = Math.max(Math.abs(A.e[0] - B.e[0]), Math.abs(A.e[1] - B.e[1]), Math.abs(A.e[2] - B.e[2]));
      if (dc > tc || de > te) continue;
      const sc = dc / tc + de / te;
      pairs.push([sc, i, j]);
      let m = cand.get(i);
      if (!m) cand.set(i, (m = new Map()));
      m.set(j, sc);
    }
  }
  pairs.sort((p, q) => p[0] - q[0] || p[1] - q[1] || p[2] - q[2]);
  const at = new Map<number, number>();
  const owner = new Map<number, number>();
  for (const [, i, j] of pairs) {
    if (at.has(i) || owner.has(j)) continue;
    at.set(i, j);
    owner.set(j, i);
  }
  // ...improved by swaps: i->j and k->l become i->l and k->j when both are candidates and the sum is lower
  for (let pass = 0; pass < 8; pass++) {
    let swapped = false;
    for (const i of fromIds) {
      const j = at.get(i);
      const ci = cand.get(i);
      if (j === undefined || !ci) continue;
      for (const [l, sil] of [...ci].sort((x, y) => x[1] - y[1] || x[0] - y[0])) {
        const k = owner.get(l);
        if (l === j || k === undefined || k === i) continue;
        const skj = cand.get(k)?.get(j);
        if (skj === undefined) continue;
        if (sil + skj < ci.get(j)! + cand.get(k)!.get(l)! - 1e-12) {
          at.set(i, l);
          at.set(k, j);
          owner.set(l, i);
          owner.set(j, k);
          swapped = true;
          break;
        }
      }
    }
    if (!swapped) break;
  }
  // ...and, where few bodies compete (look-alikes close together), the best assignment outright: the most pairs, then
  // the least summed score (so a body whose best match a neighbour took still gets its own)
  bestInGroups(fromIds, cand, at, owner);
  const out = new Map<number, number[]>();
  const used = new Set<number>();
  for (const i of fromIds) {
    const j = at.get(i);
    if (j === undefined) continue;
    out.set(i, [j]);
    used.add(j);
  }
  // 2. a solid split into pieces at that Detail, and 3. the reverse: pieces here that are one body there
  for (const [i, js] of piecesOf(from, fromIds.filter((i) => !out.has(i)), to, toIds.filter((j) => !used.has(j)), tolE)) {
    out.set(i, js);
    for (const j of js) used.add(j);
  }
  for (const [j, is] of piecesOf(to, toIds.filter((j) => !used.has(j)), from, fromIds.filter((i) => !out.has(i)), tolE)) if (is.length > 1) for (const i of is) out.set(i, [j]);
  return out;
}

/**
 * ONE BODY THAT IS SEVERAL AT THE OTHER DETAIL (`matchBodies` steps 2 and 3): each body of `wholes` (of `W`), in
 * order, to the bodies of `open` (of `P`) that lie in its box and together fill it, none half inside bigger ones. Each
 * piece is one whole's.
 */
function piecesOf(W: ReadonlyMap<number, BodyBox>, wholes: readonly number[], P: ReadonlyMap<number, BodyBox>, open0: readonly number[], tolE: (b: BodyBox) => number): Map<number, number[]> {
  const out = new Map<number, number[]>();
  const used = new Set<number>();
  // along x, so a body the size of the model costs one pass
  const open = [...open0].sort((a, b) => lo(P.get(a)!, 0) - lo(P.get(b)!, 0) || a - b);
  const openLo = open.map((j) => lo(P.get(j)!, 0));
  const first = (x: number): number => {
    let a = 0;
    let b = openLo.length;
    while (a < b) {
      const m = (a + b) >> 1;
      if (openLo[m] < x) a = m + 1;
      else b = m;
    }
    return a;
  };
  for (const i of wholes) {
    const A = W.get(i)!;
    const g = tolE(A);
    const inside: number[] = [];
    for (let q = first(lo(A, 0, g)); q < open.length && openLo[q] <= hi(A, 0, g); q++) {
      const j = open[q];
      if (used.has(j)) continue;
      const B = P.get(j)!;
      if ([0, 1, 2].every((k) => lo(B, k) >= lo(A, k, g) && hi(B, k) <= hi(A, k, g))) inside.push(j);
    }
    if (!inside.length) continue;
    // pieces tile, they do not nest: a body half or more of which lies in bigger pieces is a part beside them (a small
    // part the other Detail keeps inside a solid it split), never a piece
    inside.sort((a, b) => vol(P.get(b)!) - vol(P.get(a)!) || a - b);
    const pieces: number[] = [];
    for (const j of inside) {
      const Bj = P.get(j)!;
      const shared = pieces.reduce((n, k) => n + overlap(Bj, P.get(k)!), 0);
      if (shared < 0.5 * vol(Bj)) pieces.push(j);
    }
    const fills = [0, 1, 2].every((k) => Math.abs(Math.min(...pieces.map((j) => lo(P.get(j)!, k))) - lo(A, k)) <= g && Math.abs(Math.max(...pieces.map((j) => hi(P.get(j)!, k))) - hi(A, k)) <= g);
    if (!fills) continue;
    pieces.sort((a, b) => a - b);
    out.set(i, pieces);
    for (const j of pieces) used.add(j);
  }
  return out;
}

/** the groups of bodies that compete for the same matches (linked by candidate pairs) of at most `GROUP_MAX` a side
 *  get their best assignment (`matchBodies` pass 1): the most pairs, then the least summed score, then lower ids */
const GROUP_MAX = 8;
function bestInGroups(fromIds: readonly number[], cand: ReadonlyMap<number, ReadonlyMap<number, number>>, at: Map<number, number>, owner: Map<number, number>): void {
  const parent = new Map<string, string>();
  const find = (x: string): string => {
    let r = x;
    while (parent.get(r) !== r) r = parent.get(r)!;
    parent.set(x, r);
    return r;
  };
  const join = (a: string, b: string): void => {
    if (!parent.has(a)) parent.set(a, a);
    if (!parent.has(b)) parent.set(b, b);
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent.set(ra < rb ? rb : ra, ra < rb ? ra : rb);
  };
  for (const i of fromIds) for (const j of cand.get(i)?.keys() ?? []) join(`f${i}`, `t${j}`);
  const groups = new Map<string, { f: number[]; t: Set<number> }>();
  for (const i of fromIds) {
    if (!cand.get(i)?.size) continue;
    const r = find(`f${i}`);
    let g = groups.get(r);
    if (!g) groups.set(r, (g = { f: [], t: new Set() }));
    g.f.push(i);
    for (const j of cand.get(i)!.keys()) g.t.add(j);
  }
  for (const g of groups.values()) {
    if (g.f.length < 2 || g.f.length > GROUP_MAX || g.t.size > GROUP_MAX) continue;
    const T = [...g.t].sort((a, b) => a - b);
    const F = g.f.length;
    const W = 1 << T.length;
    // best(k, mask): the most pairs, then the least score, for bodies k.. with the matches in `mask` taken; a tie
    // goes to the lower ids (this body's match first, the lower one first; none only when strictly better)
    const nOf = new Int8Array((F + 1) * W).fill(-1);
    const costOf = new Float64Array((F + 1) * W);
    const pickOf = new Int8Array((F + 1) * W);
    const sc = g.f.map((i) => T.map((j) => cand.get(i)!.get(j)));
    const best = (k: number, mask: number): number => {
      const key = k * W + mask;
      if (nOf[key] >= 0) return key;
      if (k === F) {
        nOf[key] = 0;
        return key;
      }
      let bn = -1;
      let bc = 0;
      let bp = -1;
      for (let q = 0; q < T.length; q++) {
        const v = sc[k][q];
        if (v === undefined || mask & (1 << q)) continue;
        const r = best(k + 1, mask | (1 << q));
        const n = nOf[r] + 1;
        const cost = costOf[r] + v;
        if (bn < 0 || n > bn || (n === bn && cost < bc - 1e-12)) {
          bn = n;
          bc = cost;
          bp = q;
        }
      }
      const r = best(k + 1, mask);
      if (bn < 0 || nOf[r] > bn || (nOf[r] === bn && costOf[r] < bc - 1e-12)) {
        bn = nOf[r];
        bc = costOf[r];
        bp = -1;
      }
      nOf[key] = bn;
      costOf[key] = bc;
      pickOf[key] = bp;
      return key;
    };
    best(0, 0);
    for (const i of g.f) {
      const j = at.get(i);
      if (j !== undefined) owner.delete(j);
      at.delete(i);
    }
    let mask = 0;
    for (let k = 0; k < F; k++) {
      const q = pickOf[k * W + mask];
      if (q < 0) continue;
      at.set(g.f[k], T[q]);
      owner.set(T[q], g.f[k]);
      mask |= 1 << q;
    }
  }
}

/** the smallest of `ids` whose box holds `b`'s, within its tolerance (`CARRY_SIZE`) */
function around(b: BodyBox | undefined, ids: readonly number[], of: ReadonlyMap<number, BodyBox>): number | undefined {
  if (!b) return undefined;
  let best: number | undefined;
  for (const i of ids) {
    const A = of.get(i)!;
    const g = CARRY_SIZE * big(A) * 0.5;
    if (![0, 1, 2].every((k) => lo(b, k) >= lo(A, k, g) && hi(b, k) <= hi(A, k, g))) continue;
    if (best === undefined || vol(A) < vol(of.get(best)!)) best = i;
  }
  return best;
}

/**
 * THE MAP BY CAD SOLID (`ImportSetup.solids`, each read's own): a solid read by its faces is many bodies, split
 * differently at each Detail, so a piece can have no match while its solid's other pieces do. A piece matched keeps
 * its match (the finders may split one solid between two moving parts, so a solid is never handed out whole); a
 * piece with none takes the pieces of the new solids its siblings reached that no body matched. Then, of one solid only
 * and by the boxes: with nothing of the new solid left, a piece with none is the sibling's body it lies in (several
 * pieces here, one body there); with every piece matched, a body of the new solid no piece matched goes to the piece it
 * lies in (one body here, several there); the smallest such body. Never a body of another solid. Absent solid tables
 * (a read before 2026-12-16): the map as it is.
 */
export function bySolid(map: ReadonlyMap<number, readonly number[]>, fromSolids: readonly number[][] | undefined, toSolids: readonly number[][] | undefined, boxes?: { from: ReadonlyMap<number, BodyBox>; to: ReadonlyMap<number, BodyBox> }): Map<number, number[]> {
  const out = new Map<number, number[]>([...map].map(([k, v]) => [k, [...v]]));
  const toOf = new Map<number, number[]>();
  // a solid's table names every body of the file, the ones a lighter read left out too: those are no body here
  const here = (r: readonly number[], of?: ReadonlyMap<number, BodyBox>): number[] => fromRanges(r).filter((b) => !of || of.has(b));
  for (const r of toSolids ?? []) {
    const ids = here(r, boxes?.to);
    for (const b of ids) toOf.set(b, ids);
  }
  const claimed = new Set([...map.values()].flat());
  for (const r of fromSolids ?? []) {
    const ids = here(r, boxes?.from);
    const open = ids.filter((b) => !map.get(b)?.length);
    const reached = new Set(ids.flatMap((b) => map.get(b) ?? []).flatMap((t) => toOf.get(t) ?? []));
    const left = [...reached].filter((t) => !claimed.has(t)).sort((x, y) => x - y);
    if (left.length && open.length) for (const b of open) out.set(b, left);
    else if (!boxes) continue;
    else if (left.length) {
      const have = ids.filter((b) => boxes.from.has(b));
      for (const t of left) {
        const b = around(boxes.to.get(t), have, boxes.from);
        if (b !== undefined) out.set(b, [...out.get(b)!, t].sort((x, y) => x - y));
      }
    } else {
      const have = [...new Set(ids.flatMap((b) => map.get(b) ?? []))].filter((t) => boxes.to.has(t));
      for (const b of open) {
        const t = around(boxes.from.get(b), have, boxes.to);
        if (t !== undefined) out.set(b, [t]);
      }
    }
  }
  return out;
}

/** how many of the old read's PARTS (CAD solids, `fromSolids`) `lost` names with nothing of them carried: a solid
 *  with any piece in the map is not lost */
export function lostParts(lost: readonly number[], map: ReadonlyMap<number, readonly number[]>, fromSolids: readonly number[][] | undefined): number {
  const solidOf = new Map<number, number>();
  (fromSolids ?? []).forEach((r, k) => fromRanges(r).forEach((b) => solidOf.set(b, k)));
  const carried = new Set<number>();
  for (const [b, v] of map) if (v.length && solidOf.has(b)) carried.add(solidOf.get(b)!);
  const gone = new Set<string>();
  for (const b of lost) {
    const k = solidOf.get(b);
    if (k === undefined) gone.add(`b${b}`);
    else if (!carried.has(k)) gone.add(`s${k}`);
  }
  return gone.size;
}

/** the identity map over `ids` (the same read: nothing moves) */
export const identityMap = (ids: Iterable<number>): Map<number, number[]> => new Map([...ids].map((b) => [b, [b]]));

// ---- the setup through the map ------------------------------------------------------------------------------------

/** a list of bodies through the map: each to what it is now, none dropped twice, ascending; `lost` gets the ones gone */
function through(map: ReadonlyMap<number, readonly number[]>, list: readonly number[], lost: Set<number>): number[] {
  const out = new Set<number>();
  for (const b of list) {
    const now = map.get(b);
    if (!now?.length) lost.add(b);
    else for (const x of now) out.add(x);
  }
  return [...out].sort((a, b) => a - b);
}

/** a list of bodies through the map (each to what it is now, ascending), the gone ones left out: hidden parts, a
 *  remembered turret's parts, the parts names are on */
export const mapBodies = (map: ReadonlyMap<number, readonly number[]>, list: readonly number[]): number[] => through(map, list, new Set());

/** one body (an axle, a pin) through the map: the first it is now, or undefined (counted gone) */
function one(map: ReadonlyMap<number, readonly number[]>, b: number, lost: Set<number>): number | undefined {
  const now = map.get(b);
  if (!now?.length) {
    lost.add(b);
    return undefined;
  }
  return now[0];
}

/** a row's body fields through the map: its parts, its axle part or two-point axle, and the same in `foundAs` */
function rowThrough(g: MotionGroup, map: ReadonlyMap<number, readonly number[]>, lost: Set<number>): MotionGroup {
  const out: MotionGroup = { ...g, bodies: through(map, g.bodies, lost) };
  if (g.axisBody !== undefined) {
    const b = one(map, g.axisBody, lost);
    if (b === undefined) {
      delete out.axisBody;
      // a part axle with no part: the kind's own axle
      if (out.axis === 'part') delete out.axis;
    } else out.axisBody = b;
  }
  if (g.axisLine) {
    const a = one(map, g.axisLine[0], lost);
    const b = one(map, g.axisLine[1], lost);
    if (a === undefined || b === undefined || a === b) delete out.axisLine;
    else out.axisLine = [a, b];
  }
  if (g.foundAs) {
    const fa: Record<string, unknown> = { ...g.foundAs };
    // the found values name bodies of the old read too; a gone one is not counted (it is no longer anywhere)
    const quiet = new Set<number>();
    if (Array.isArray(fa.bodies)) fa.bodies = through(map, fa.bodies as number[], quiet);
    if (typeof fa.axisBody === 'number') fa.axisBody = one(map, fa.axisBody, quiet) ?? null;
    if (Array.isArray(fa.axisLine)) {
      const [x, y] = fa.axisLine as number[];
      const a = one(map, x, quiet);
      const b = one(map, y, quiet);
      fa.axisLine = a === undefined || b === undefined || a === b ? null : [a, b];
    }
    out.foundAs = fa;
  }
  return out;
}

/** a record with these as removed under another launcher choice (`was` carried by `f`), less any with no part here (a
 *  row the player emptied had none, and stays, as its record does) */
function underAt(r: RemovedRow, was: RemovedRow['under'], f: (rec: RemovedRow) => RemovedRow): RemovedRow {
  const left = was?.map((u) => ({ ...u, rec: f(u.rec) })).filter((u, i) => u.rec.row.bodies.length || !was[i].rec.row.bodies.length);
  if (!left?.length && !r.under) return r;
  const out = { ...r };
  if (left?.length) out.under = left;
  else delete out.under;
  return out;
}

/** a removed row's record through the map: the row, and its links named by parts */
function recordThrough(r: RemovedRow, map: ReadonlyMap<number, readonly number[]>, lost: Set<number>): RemovedRow {
  const quiet = new Set<number>();
  const out: RemovedRow = { ...r, row: rowThrough(r.row, map, lost) };
  if (r.follows) out.follows = { ...r.follows, bodies: through(map, r.follows.bodies, quiet) };
  if (r.rideOn) out.rideOn = through(map, r.rideOn, quiet);
  if (r.foundFollows) out.foundFollows = { ...r.foundFollows, bodies: through(map, r.foundFollows.bodies, quiet) };
  if (r.foundRideOn) out.foundRideOn = through(map, r.foundRideOn, quiet);
  if (r.inbound) out.inbound = r.inbound.map((x) => ({ ...x, bodies: through(map, x.bodies, quiet) }));
  return underAt(out, r.under, (u) => recordThrough(u, map, quiet));
}

/** the hood through the map; none when its pin or every part is gone */
function hoodThrough(h: HoodSetup, map: ReadonlyMap<number, readonly number[]>, lost: Set<number>): HoodSetup | undefined {
  const bodies = through(map, h.bodies, lost);
  const pin = one(map, h.pin, lost);
  if (!bodies.length || pin === undefined) return undefined;
  const out: HoodSetup = { ...h, bodies, pin };
  if (h.gears) {
    const gears = h.gears.map((x) => ({ ...x, bodies: through(map, x.bodies, lost) })).filter((x) => x.bodies.length);
    if (gears.length) out.gears = gears;
    else delete out.gears;
  }
  return out;
}

/** an edited row none of whose found parts is in this read: nothing at this Detail is what it was found as, so it
 *  is the player's own row now (as added, every field as they left it); left edited, the normalising pass would
 *  call it found the moment it matched its emptied found values */
function ownRow(g: MotionGroup): MotionGroup {
  if (!g.edited) return g;
  const was = g.foundAs?.bodies;
  const parts = Array.isArray(was) ? (was as number[]) : g.bodies;
  if (parts.length) return g;
  const out = { ...g };
  delete out.edited;
  delete out.foundAs;
  delete out.found;
  return out;
}

/** a list or none */
const listOrNone = (l: readonly number[]): number[] | undefined => (l.length ? [...l] : undefined);

/** a list as found without the rows that have no part left, the links of the rest renumbered (one to such a row goes) */
function withoutEmpty(rows: readonly MotionGroup[]): MotionGroup[] {
  const at = new Map<number, number>();
  rows.forEach((g, i) => g.bodies.length && at.set(i, at.size));
  return rows
    .filter((g) => g.bodies.length)
    .map((g) => {
      const o: MotionGroup = { ...g };
      const f = o.follows && at.get(o.follows.group);
      if (f === undefined) delete o.follows;
      else o.follows = { ...o.follows!, group: f };
      const r = o.rideOn === undefined ? undefined : at.get(o.rideOn);
      if (r === undefined) delete o.rideOn;
      else o.rideOn = r;
      return o;
    });
}

/**
 * THE SETUP THROUGH THE BODY MAP: every field that names a body of the old read (`REREAD_KEEPS`' `'drop'` fields)
 * rewritten to the new read's bodies: the rows (parts, axle part, two-point axle, their found values), the removed
 * rows and their links, the still list, the hood, the list as found (its exit point kept: the placements follow
 * the frame on their own, `followFrame`), the deleted, left-out and kept-floating parts. `solids` is the new
 * read's (the caller's). `lost`: the old read's bodies the player's moving-part choices named that are not in
 * this read (counted in CAD solids and said in one line). Rows keep their order and links; a row left with no parts follows the empty-row rule.
 */
export function carrySetup(s: ImportSetup, map: ReadonlyMap<number, readonly number[]>): { setup: ImportSetup; lost: number[] } {
  const lost = new Set<number>();
  const quiet = new Set<number>();
  const out: ImportSetup = { ...s };
  if (s.motion) out.motion = s.motion.map((g) => ownRow(rowThrough(g, map, lost)));
  if (s.removedRows) {
    // a removed row with no part left has nothing to restore: it goes (its parts counted gone)
    const recs = cleanRecords(s.removedRows.map((r) => recordThrough(r, map, lost)).filter((r) => r.row.bodies.length));
    if (recs.length) out.removedRows = recs;
    else delete out.removedRows;
  }
  if (s.notMoving) {
    const n = listOrNone(through(map, s.notMoving, lost));
    if (n) out.notMoving = n;
    else delete out.notMoving;
  }
  if (s.hood) {
    const h = hoodThrough(s.hood, map, lost);
    if (h) out.hood = h;
    else delete out.hood;
  }
  if (s.foundMotion) {
    const fm = { ...s.foundMotion, motion: withoutEmpty(s.foundMotion.motion.map((g) => rowThrough(g, map, quiet))) };
    if (s.foundMotion.hood) {
      const h = hoodThrough(s.foundMotion.hood, map, quiet);
      if (h) fm.hood = h;
      else delete fm.hood;
    }
    out.foundMotion = fm;
  }
  for (const k of ['removed', 'apart', 'keepFloating'] as const) {
    if (!s[k]) continue;
    const n = listOrNone(through(map, s[k]!, quiet));
    if (n) out[k] = n;
    else delete out[k];
  }
  // the editor's count of found rows removed since the last search: the rows are carried, so nothing to count
  delete out.removedFound;
  // which bodies are one CAD solid: the new read's own, set by the caller (none when it has no table)
  delete out.solids;
  return { setup: out, lost: [...lost].sort((a, b) => a - b) };
}

// ---- the reads a setup names, and the carry that loses nothing --------------------------------------------------

/**
 * ONE READ'S BODIES (device only): every body's box, by id, and the read's CAD solids. `at` is the read's Detail
 * (`ImportSetup.triBudget`); the same file read at the same Detail gives the same ids, so `at` names the read. Kept
 * by the editor for every Detail the setup still names a body of (`readsNamed`), so a Detail change is matched from
 * the read a thing was named at, never from the read before (A -> B -> C is A -> C).
 */
export interface DetailRead {
  at: number;
  ids: number[];
  /** six per id: centre x, y, z, then size x, y, z (the file's frame) */
  box: Float64Array;
  solids?: number[][];
}

/** a model's read as a `DetailRead` */
export function readOf(parts: Parameters<typeof bodyBoxes>[0], at: number, solids: number[][] | undefined): DetailRead {
  const m = bodyBoxes(parts);
  const ids = [...m.keys()];
  const box = new Float64Array(ids.length * 6);
  ids.forEach((id, k) => {
    const b = m.get(id)!;
    box.set([...b.c, ...b.e], k * 6);
  });
  return { at, ids, box, ...(solids ? { solids } : {}) };
}

/** a read's boxes, by id */
export function readBoxes(r: DetailRead): Map<number, BodyBox> {
  const out = new Map<number, BodyBox>();
  r.ids.forEach((id, k) => {
    const o = k * 6;
    out.set(id, { c: [r.box[o], r.box[o + 1], r.box[o + 2]], e: [r.box[o + 3], r.box[o + 4], r.box[o + 5]] });
  });
  return out;
}

function bodyMap(from: DetailRead, to: DetailRead): Map<number, number[]> {
  const boxes = { from: readBoxes(from), to: readBoxes(to) };
  return bySolid(matchBodies(boxes.from, boxes.to), from.solids, to.solids, boxes);
}

const mapCache = new WeakMap<DetailRead, WeakMap<DetailRead, Map<number, number[]>>>();
/** the body map from one read to another (`matchBodies` then `bySolid`): a pure function of the two, kept */
export function detailMap(from: DetailRead, to: DetailRead): Map<number, number[]> {
  let m = mapCache.get(from);
  if (!m) mapCache.set(from, (m = new WeakMap()));
  let out = m.get(to);
  if (!out) m.set(to, (out = bodyMap(from, to)));
  return out;
}

/** a Detail change: from the read the setup names (`D`) to the new one (`E`); `mapOf(at)` maps a read the setup
 *  names to the new one (null: that read is not known, and what it names stays parked) */
export interface CarryCtx {
  D: number;
  E: number;
  /** the key of the list as found at `E` for the build as it is now (`findKey`; null: not known) */
  key?: string | null;
  mapOf: (at: number) => ReadonlyMap<number, readonly number[]> | null;
}

type BodyMap = ReadonlyMap<number, readonly number[]>;
/** the map for a thing named at `at`: none needed at the new read itself */
const IDENT = 'same' as const;
const mapAt = (ctx: CarryCtx, at: number): BodyMap | typeof IDENT | null => (at === ctx.E ? IDENT : ctx.mapOf(at));
const J = (v: unknown): string => JSON.stringify(v);
const sortNum = (l: Iterable<number>): number[] => [...new Set(l)].sort((a, b) => a - b);

/** a list through a map: what it is now, and what has no body here */
function split(m: BodyMap | typeof IDENT | null, list: readonly number[]): { live: number[]; parked: number[] } {
  if (m === IDENT) return { live: sortNum(list), parked: [] };
  if (!m) return { live: [], parked: sortNum(list) };
  const live: number[] = [];
  const parked: number[] = [];
  for (const b of list) {
    const now = m.get(b);
    if (now?.length) live.push(...now);
    else parked.push(b);
  }
  return { live: sortNum(live), parked: sortNum(parked) };
}
/** one body through a map: the first it is now */
function oneAt(m: BodyMap | typeof IDENT | null, b: number): number | undefined {
  if (m === IDENT) return b;
  return m?.get(b)?.[0];
}

/**
 * THE CARRY OF ONE THING (a row, a removed row, the hood, a list): its parts are taken from where they were NAMED.
 * Untouched since the last Detail change (`seen` is its parts now), that is `was.from` exactly, so going back gives
 * it back byte for byte and A -> B -> C is A -> C; changed since, it is its parts now plus what was parked. Each
 * source goes through its own read's map; what has no body here is parked, with the thing (so whatever replaces or
 * removes the thing takes its parked parts with it). Back where everything was named: no `was`.
 */
/** a thing's own carry (a removed row's is its row's) */
const wasOf = (thing: unknown): CarryWas | undefined => {
  const t = thing as { was?: CarryWas; row?: { was?: CarryWas } };
  return t.was ?? t.row?.was;
};
/** a thing as it is, to keep as its `home`: with its carry, the thing in that one's home without (so homes never nest
 *  further) */
function oneDeep(thing: object): object {
  const w = wasOf(thing);
  if (!w?.home) return thing;
  const inner = w.home.thing as { was?: unknown; row?: { was?: unknown } };
  if (!wasOf(inner)) return thing;
  const { was: _was, ...bare } = inner;
  if (bare.row) {
    const { was: _w, ...row } = bare.row;
    bare.row = row;
  }
  const was = { ...w, home: { ...w.home, thing: bare } };
  const t = thing as { was?: unknown; row?: object };
  return t.was ? { ...thing, was } : { ...thing, row: { ...t.row, was } };
}

function carryWas<R>(cur: R, thing: object, was: CarryWas<R> | undefined, ctx: CarryCtx, through: (r: R, m: BodyMap | typeof IDENT | null) => { live: R; parked: R | null }, merge: (a: R, b: R) => R, same?: { take: (r: R) => R; rest: (r: R) => R }): { refs: R; was: CarryWas<R> | undefined; home?: unknown; base?: unknown } {
  // unchanged since it came from another Detail (one that is at home here has no `home`: it starts from here)
  const untouched = !!was?.home && !was.own && was.seen !== undefined && was.seen === seenOf(thing);
  // back where it was last changed, with no change since: the thing as it was there, with what it had parked there
  const h0 = untouched ? was!.home : undefined;
  if (h0 && h0.at === ctx.E) {
    const refs = was!.from[0]?.at === ctx.E ? was!.from.slice(1).reduce((a, s) => merge(a, through(s.refs, mapAt(ctx, s.at)).live), was!.from[0].refs) : cur;
    const w = wasOf(h0.thing) as CarryWas<R> | undefined;
    const t = h0.thing as { bodies?: number[]; row?: { bodies: number[] } };
    const now = t.bodies ?? t.row?.bodies;
    return { refs, was: w && { ...w, ...(now && partsMoved(w, now) ? { from: [] } : {}), own: true }, home: h0.thing };
  }
  const home = untouched ? h0 : { at: ctx.D, thing: oneDeep(thing) };
  // changed since it came: what was changed starts from here, and what is as it came (`same`) still starts from where
  // it was named, so a body that is several there and one here comes back as itself
  const kept = same && was?.home && was.from.length ? same : undefined;
  const srcs: CarryFrom<R>[] = untouched
    ? was!.from
    : kept
      ? [{ at: ctx.D, refs: kept.rest(cur) }, ...was!.from.map((x) => ({ at: x.at, refs: kept.take(x.refs) })), ...(was!.parked ?? []).map((x) => ({ at: x.at, refs: kept.rest(x.refs) }))]
      : [{ at: ctx.D, refs: cur }, ...(was?.parked ?? [])];
  let live: R | undefined;
  const parked: CarryFrom<R>[] = [];
  for (const s of srcs) {
    const r = through(s.refs, mapAt(ctx, s.at));
    live = live === undefined ? r.live : merge(live, r.live);
    if (r.parked) parked.push({ at: s.at, refs: r.parked });
  }
  const refs = live ?? cur;
  // unchanged since it landed: carried as it was where it was last changed (so A -> B -> C is A -> C)
  const base = untouched && was!.home ? was!.home.thing : undefined;
  if (srcs.every((s) => s.at === ctx.E)) return { refs, was: undefined, base };
  return { refs, was: { from: srcs, ...(parked.length ? { parked } : {}), ...(home ? { home } : {}) }, base };
}

// a row's parts: its bodies, its axle part (with `axis: 'part'`), its two-point axle, and the same three as found
// (`foundAs`), so a row edited away from what was found keeps what it came from across a Detail and back
interface RowRefs {
  bodies: number[];
  axisBody?: number;
  axisPart?: true;
  axisLine?: [number, number];
  /** the fields the player changed of the found row, and its kind (`changesOf`; no kind: the player's own row) */
  fields?: string[];
  role?: MotionRole;
  /** the parts it was found with */
  fBodies?: number[];
  fAxisBody?: number;
  fAxisLine?: [number, number];
  /** the parts of the rows its links name (an emptied row's as found) */
  follows?: number[];
  ratio?: number;
  rideOn?: number[];
  followsEmpty?: true;
  rideEmpty?: true;
}
/** a removed row's parts: its row's, and the parts its links name */
interface RecordRefs {
  row: RowRefs;
  follows?: number[];
  rideOn?: number[];
  foundFollows?: number[];
  foundRideOn?: number[];
  inbound?: number[][];
  /** of its row's parts, those a live row holds too */
  shared?: number[];
}
const asRow = (r: RowRefs | RecordRefs): RowRefs => ('row' in r ? r.row : r);
const asRecord = (r: RowRefs | RecordRefs): RecordRefs => ('row' in r ? r : { row: r });

const pair = (v: unknown): [number, number] | undefined => (Array.isArray(v) && v.length === 2 ? [v[0] as number, v[1] as number] : undefined);
/** the axle, pin or rail: three fields that are one choice */
const AXLE = ['axis', 'axisBody', 'axisLine'];
/** an axle the player set (a found row's own comes with the found row at the other Detail) */
const axleMine = (r: RowRefs): boolean => !r.role || !!r.fields?.some((k) => AXLE.includes(k));
function rowRefs(g: MotionGroup, rows?: readonly MotionGroup[]): RowRefs {
  const fa = g.foundAs as Record<string, unknown> | undefined;
  const fl = pair(fa?.axisLine);
  const c = changesOf(g, rows);
  return {
    bodies: [...g.bodies],
    fields: [...c.fields],
    ...(c.role ? { role: c.role, fBodies: partsAsFound(g, c) } : {}),
    ...(g.axisBody !== undefined ? { axisBody: g.axisBody } : {}),
    ...((g.axisBody !== undefined || g.axisLine) && g.axis === 'part' ? { axisPart: true as const } : {}),
    ...(g.axisLine ? { axisLine: [g.axisLine[0], g.axisLine[1]] as [number, number] } : {}),
    ...(typeof fa?.axisBody === 'number' ? { fAxisBody: fa.axisBody } : {}),
    ...(fl ? { fAxisLine: fl } : {}),
    ...((f) => (f ? { follows: f, ratio: g.follows!.ratio, ...(rows![g.follows!.group].bodies.length ? {} : { followsEmpty: true as const }) } : {}))(linkParts(rows, g.follows?.group)),
    ...((r) => (r ? { rideOn: r, ...(rows![g.rideOn!].bodies.length ? {} : { rideEmpty: true as const }) } : {}))(linkParts(rows, g.rideOn)),
  };
}
function withRowRefs(g: MotionGroup, r: RowRefs): MotionGroup {
  const out: MotionGroup = { ...g, bodies: [...r.bodies] };
  delete out.axisBody;
  delete out.axisLine;
  if (r.axisBody !== undefined) {
    out.axisBody = r.axisBody;
    if (r.axisPart) out.axis = 'part';
  } else if (out.axis === 'part') delete out.axis;
  if (r.axisLine) {
    out.axisLine = r.axisLine;
    if (r.axisPart) out.axis = 'part';
  }
  if (g.foundAs) {
    // the found values: a gone one goes (none was found), and the tags are worked out again on landing
    const fa: Record<string, unknown> = { ...g.foundAs };
    if (Array.isArray(fa.bodies)) fa.bodies = r.fBodies ?? [];
    if (typeof fa.axisBody === 'number') fa.axisBody = r.fAxisBody ?? null;
    if (pair(fa.axisLine)) fa.axisLine = r.fAxisLine ?? null;
    out.foundAs = fa;
  } else if ((r.fBodies && r.fBodies.join() !== r.bodies.join()) || r.fAxisBody !== undefined || r.fAxisLine) {
    // back where it was found from: what it came from, for the tags to read (`tagRows`)
    out.foundAs = { ...(r.fBodies ? { bodies: r.fBodies } : {}), ...(r.fAxisBody !== undefined ? { axisBody: r.fAxisBody } : {}), ...(r.fAxisLine ? { axisLine: r.fAxisLine } : {}) };
  }
  return out;
}
function rowRefsThrough(r0: RowRefs | RecordRefs, m: BodyMap | typeof IDENT | null): { live: RowRefs; parked: RowRefs | null } {
  const r = asRow(r0);
  const b = split(m, r.bodies);
  const live: RowRefs = { bodies: b.live, ...(r.fields ? { fields: r.fields } : {}), ...(r.role ? { role: r.role } : {}) };
  const parked: RowRefs = { bodies: b.parked, ...(r.role ? { role: r.role } : {}) };
  if (r.axisBody !== undefined) {
    const x = oneAt(m, r.axisBody);
    const into = x === undefined ? parked : live;
    into.axisBody = x ?? r.axisBody;
    if (r.axisPart) into.axisPart = true;
  }
  if (r.axisLine) {
    const a = oneAt(m, r.axisLine[0]);
    const c = oneAt(m, r.axisLine[1]);
    if (a !== undefined && c !== undefined && a !== c) live.axisLine = [a, c];
    else parked.axisLine = [r.axisLine[0], r.axisLine[1]];
    if (r.axisPart) (live.axisLine ? live : parked).axisPart = true;
  }
  if (r.fBodies) {
    const f = split(m, r.fBodies);
    live.fBodies = f.live;
    if (f.parked.length) parked.fBodies = f.parked;
  }
  if (r.fAxisBody !== undefined) {
    const x = oneAt(m, r.fAxisBody);
    if (x === undefined) parked.fAxisBody = r.fAxisBody;
    else live.fAxisBody = x;
  }
  if (r.fAxisLine) {
    const a = oneAt(m, r.fAxisLine[0]);
    const c = oneAt(m, r.fAxisLine[1]);
    if (a !== undefined && c !== undefined && a !== c) live.fAxisLine = [a, c];
    else parked.fAxisLine = [r.fAxisLine[0], r.fAxisLine[1]];
  }
  // a link is parked whole, when none of the parts it names is here (part of them is enough to name the row)
  if (r.follows) {
    const x = split(m, r.follows).live;
    const into = x.length ? live : parked;
    into.follows = x.length ? x : r.follows;
    into.ratio = r.ratio;
    if (r.followsEmpty) into.followsEmpty = true;
  }
  if (r.rideOn) {
    const x = split(m, r.rideOn).live;
    const into = x.length ? live : parked;
    into.rideOn = x.length ? x : r.rideOn;
    if (r.rideEmpty) into.rideEmpty = true;
  }
  // an axle the player set on a part that is not here waits with it; until then the found row's stands
  if (r.role && axleMine(r) && (parked.axisBody !== undefined || parked.axisLine)) {
    parked.fields = AXLE.filter((k) => r.fields!.includes(k));
    live.fields = r.fields!.filter((k) => !AXLE.includes(k));
  }
  const any = parked.follows || parked.rideOn || parked.bodies.length || parked.axisBody !== undefined || parked.axisLine || parked.fBodies || parked.fAxisBody !== undefined || parked.fAxisLine;
  return { live, parked: any ? parked : null };
}
function mergeRow(a: RowRefs, b: RowRefs): RowRefs {
  const role = a.role ?? b.role;
  const out: RowRefs = { bodies: sortNum([...a.bodies, ...b.bodies]), ...(role ? { role } : {}), ...(a.fields || b.fields ? { fields: [...new Set([...(a.fields ?? []), ...(b.fields ?? [])])] } : {}) };
  // the axle set last: this read's when the player changed it here, else the one that waited
  if (role) {
    const none = { axisBody: undefined, axisLine: undefined, axisPart: undefined };
    if (axleMine(a)) b = { ...b, ...none };
    else if (axleMine(b)) a = { ...a, ...none };
  }
  const ax = a.axisBody !== undefined ? a : b.axisBody !== undefined ? b : null;
  if (ax) {
    out.axisBody = ax.axisBody;
    if (ax.axisPart) out.axisPart = true;
  }
  const al = a.axisLine ? a : b.axisLine ? b : null;
  if (al) {
    out.axisLine = al.axisLine;
    if (al.axisPart) out.axisPart = true;
  }
  if (a.fBodies || b.fBodies) out.fBodies = sortNum([...(a.fBodies ?? []), ...(b.fBodies ?? [])]);
  const fx = a.fAxisBody ?? b.fAxisBody;
  if (fx !== undefined) out.fAxisBody = fx;
  const fl = a.fAxisLine ?? b.fAxisLine;
  if (fl) out.fAxisLine = fl;
  const f = a.follows ? a : b.follows ? b : null;
  if (f) (out.follows = f.follows), (out.ratio = f.ratio);
  if (f?.followsEmpty) out.followsEmpty = true;
  const ride = a.rideOn ? a : b.rideOn ? b : null;
  if (ride) out.rideOn = ride.rideOn;
  if (ride?.rideEmpty) out.rideEmpty = true;
  return out;
}

/** a row as it was at home, its links as they are now (links are places in the list, which another Detail moves) */
function homeRow(home: MotionGroup, g: MotionGroup): MotionGroup {
  const out = { ...home };
  delete out.follows;
  delete out.rideOn;
  if (g.follows) out.follows = g.follows;
  if (g.rideOn !== undefined) out.rideOn = g.rideOn;
  return canonRow(out);
}

/** a thing whose parts are the ones it came with (`CarryMine.row`): they, and the parts it was found with, start from
 *  where they were named (`carryWas`) */
function sameParts<R extends { bodies: number[]; fBodies?: number[] }>(now: readonly number[], was: CarryWas | undefined): { take: (r: R) => R; rest: (r: R) => R } | undefined {
  const then = (was?.mine?.row as { bodies?: number[] } | undefined)?.bodies;
  if (!then || J(sortNum(then)) !== J(sortNum(now))) return undefined;
  return {
    take: (r) => {
      const x = asRow(r as unknown as RowRefs | RecordRefs);
      return { bodies: x.bodies, ...(x.fBodies ? { fBodies: x.fBodies } : {}), ...(x.role ? { role: x.role } : {}) } as unknown as R;
    },
    rest: (r) => {
      const { fBodies: _f, ...x } = asRow(r as unknown as RowRefs | RecordRefs);
      return { ...x, bodies: [] } as unknown as R;
    },
  };
}

function carryRow(g: MotionGroup, ctx: CarryCtx, rows: readonly MotionGroup[]): MotionGroup {
  // a row the player never touched only waits for the search, which finds it again
  if (g.found && !g.was) return withRowRefs(g, rowRefsThrough(rowRefs(g), mapAt(ctx, ctx.D)).live);
  // nor one it only re-linked (`CarryWas.search`), as long as it is as it landed
  if (g.was?.search && searched(g)) {
    const { was: _was, edited: _edited, foundAs: _foundAs, ...rest } = g;
    const f = canonRow({ ...rest, found: true } as MotionGroup);
    return withRowRefs(f, rowRefsThrough(rowRefs(f), mapAt(ctx, ctx.D)).live);
  }
  const r = carryWas<RowRefs>(rowRefs(g, rows), g, g.was as CarryWas<RowRefs> | undefined, ctx, rowRefsThrough, mergeRow, sameParts(g.bodies, g.was));
  // a row restored from Removed keeps the was its record had (and Remove the reverse): its home is the record's row
  const asRowOf = (h: unknown): MotionGroup => homeRow('row' in (h as object) ? (h as RemovedRow).row : (h as MotionGroup), g);
  const back: CarryLinks = { ...(r.refs.follows ? { follows: { bodies: r.refs.follows, ratio: r.refs.ratio ?? 1 } } : {}), ...(r.refs.rideOn ? { rideOn: r.refs.rideOn } : {}), ...(r.refs.followsEmpty ? { followsEmpty: true } : {}), ...(r.refs.rideEmpty ? { rideEmpty: true } : {}) };
  const mine = mineFrom(r.refs);
  if (r.home) return canonRow({ ...asRowOf(r.home), was: { ...(r.was ?? { from: [] }), back, mine } });
  const out = withRowRefs(r.base ? asRowOf(r.base) : g, r.refs);
  out.was = { ...(r.was ?? { from: [] }), back, mine };
  return out;
}

/** the player's changes of a carried row, in the new read's ids (`CarryMine`; the row is written down once every one
 *  is carried, `carryDetail`) */
function mineFrom(r: RowRefs): CarryMine {
  const f = r.fBodies ? new Set(r.fBodies) : null;
  const now = new Set(r.bodies);
  return { fields: r.fields ?? [], add: f ? r.bodies.filter((b) => !f.has(b)) : [], take: f ? r.fBodies!.filter((b) => !now.has(b)) : [], ...(r.role ? { role: r.role } : {}), row: {} };
}

function recordRefs(rec: RemovedRow, live: ReadonlySet<number>): RecordRefs {
  const shared = rec.row.bodies.filter((b) => live.has(b));
  return {
    row: rowRefs(rec.row),
    ...(shared.length ? { shared } : {}),
    ...(rec.follows ? { follows: [...rec.follows.bodies] } : {}),
    ...(rec.rideOn ? { rideOn: [...rec.rideOn] } : {}),
    ...(rec.foundFollows ? { foundFollows: [...rec.foundFollows.bodies] } : {}),
    ...(rec.foundRideOn ? { foundRideOn: [...rec.foundRideOn] } : {}),
    ...(rec.inbound ? { inbound: rec.inbound.map((x) => [...x.bodies]) } : {}),
  };
}
function withRecordRefs(rec: RemovedRow, r: RecordRefs): RemovedRow {
  const out: RemovedRow = { ...rec, row: withRowRefs(rec.row, r.row) };
  if (rec.follows) out.follows = { ...rec.follows, bodies: r.follows ?? [] };
  if (rec.rideOn) out.rideOn = r.rideOn ?? [];
  if (rec.foundFollows) out.foundFollows = { ...rec.foundFollows, bodies: r.foundFollows ?? [] };
  if (rec.foundRideOn) out.foundRideOn = r.foundRideOn ?? [];
  if (rec.inbound) out.inbound = rec.inbound.map((x, k) => ({ ...x, bodies: r.inbound?.[k] ?? [] }));
  return out;
}
const LINK_LISTS = ['follows', 'rideOn', 'foundFollows', 'foundRideOn'] as const;
const REC_LISTS = [...LINK_LISTS, 'shared'] as const;
function recordRefsThrough(r0: RowRefs | RecordRefs, m: BodyMap | typeof IDENT | null): { live: RecordRefs; parked: RecordRefs | null } {
  const r = asRecord(r0);
  const row = rowRefsThrough(r.row, m);
  const live: RecordRefs = { row: row.live };
  const parked: RecordRefs = { row: row.parked ?? { bodies: [] } };
  let any = !!row.parked;
  for (const k of REC_LISTS) {
    const l = r[k];
    if (!l) continue;
    const x = split(m, l);
    live[k] = x.live;
    if (x.parked.length) (parked[k] = x.parked), (any = true);
  }
  if (r.inbound) {
    const xs = r.inbound.map((l) => split(m, l));
    live.inbound = xs.map((x) => x.live);
    if (xs.some((x) => x.parked.length)) (parked.inbound = xs.map((x) => x.parked)), (any = true);
  }
  return { live, parked: any ? parked : null };
}
function mergeRecord(a: RecordRefs, b0: RecordRefs): RecordRefs {
  const b = asRecord(b0);
  const out: RecordRefs = { ...a, row: mergeRow(a.row, b.row) };
  for (const k of REC_LISTS) if (a[k] || b[k]) out[k] = sortNum([...(a[k] ?? []), ...(b[k] ?? [])]);
  if (a.inbound) out.inbound = a.inbound.map((l, i) => sortNum([...l, ...(b.inbound?.[i] ?? [])]));
  return out;
}

/** a removed row carried; null when none of its row's parts is here (it is parked whole, `ImportSetup.parkedRows`) */
function carryRecord(rec: RemovedRow, ctx: CarryCtx, live: ReadonlySet<number>): RemovedRow | null {
  const cur = recordRefs(rec, live);
  const r = carryWas<RecordRefs>(cur, rec, rec.row.was as CarryWas<RecordRefs> | undefined, ctx, recordRefsThrough, mergeRecord);
  // which of its parts a live row holds is asked now, never of the record as it came: that row may be gone since
  const shared = cur.shared ? split(mapAt(ctx, ctx.D), cur.shared).live : [];
  const asRecOf = (h: unknown): RemovedRow => ('row' in (h as object) ? (h as RemovedRow) : { ...rec, row: homeRow(h as MotionGroup, rec.row) });
  // what was removed under another launcher is asked of the record as it is now: a switch since rewrote it
  const tags = (u: RemovedRow['under']): string => JSON.stringify(u?.map((x) => [x.turrets, x.rec.row.role]));
  const noted = (o0: RemovedRow, was: CarryWas | undefined, exact: boolean): RemovedRow => {
    const o = exact && tags(o0.under) === tags(rec.under) ? o0 : underAt(o0, rec.under, (u) => withRecordRefs(u, recordRefsThrough(recordRefs(u, new Set()), mapAt(ctx, ctx.D)).live));
    const links: Record<string, unknown> = {};
    for (const k of [...LINK_LISTS, 'inbound'] as const) {
      const v = k === 'inbound' ? o.inbound?.filter((x) => x.bodies.length) : o[k];
      // a list with nothing here is no link (it is parked); null says there was none as found
      if (v === undefined || (v !== null && !(Array.isArray(v) ? v : v.bodies).length)) continue;
      links[k] = v;
    }
    return { ...o, row: canonRow({ ...o.row, was: { ...(was ?? { from: [] }), mine: mineFrom(asRow(r.refs)), back: { record: { exact, ...(shared.length ? { shared } : {}), links } } } }) };
  };
  if (r.home) return noted(asRecOf(r.home), r.was, true);
  // none of its parts is here: parked whole (a row the player emptied held none, and is carried empty: asked of it as
  // it was where it was last changed, since a piece only this Detail has is not one the player left in it)
  const asked = r.base ? asRecOf(r.base).row : rec.row;
  const held = asked.bodies.length || (asked.was as CarryWas<RecordRefs | RowRefs> | undefined)?.parked?.some((p) => asRow(p.refs).bodies.length);
  if (!r.refs.row.bodies.length && held) return null;
  return noted(withRecordRefs(r.base ? asRecOf(r.base) : rec, r.refs), r.was, false);
}

// the hood's parts: its bodies, its pin, each gear's bodies
// ...and, of a hood changed from a found one, the fields changed and the parts it was found with
interface HoodRefs {
  bodies: number[];
  pin?: number;
  gears?: number[][];
  fields?: string[];
  fBodies?: number[];
}
const hoodRefs = (h: HoodSetup, found?: HoodSetup): HoodRefs => {
  const c = hoodChanges(h, found);
  return { bodies: [...h.bodies], pin: h.pin, ...(h.gears ? { gears: h.gears.map((x) => [...x.bodies]) } : {}), ...(c.role ? { fields: [...c.fields], fBodies: sortNum([...h.bodies, ...c.take]).filter((b) => !c.add.has(b)) } : {}) };
};
function hoodRefsThrough(r: HoodRefs, m: BodyMap | typeof IDENT | null): { live: HoodRefs; parked: HoodRefs | null } {
  const b = split(m, r.bodies);
  const f = r.fBodies && split(m, r.fBodies);
  const live: HoodRefs = { bodies: b.live, ...(f ? { fields: r.fields, fBodies: f.live } : {}) };
  const parked: HoodRefs = { bodies: b.parked, ...(f ? { fBodies: f.parked } : {}) };
  if (r.pin !== undefined) {
    const p = oneAt(m, r.pin);
    if (p === undefined) parked.pin = r.pin;
    else live.pin = p;
  }
  let gp = false;
  if (r.gears) {
    const xs = r.gears.map((l) => split(m, l));
    live.gears = xs.map((x) => x.live);
    if (xs.some((x) => x.parked.length)) (parked.gears = xs.map((x) => x.parked)), (gp = true);
  }
  return { live, parked: parked.bodies.length || parked.fBodies?.length || parked.pin !== undefined || gp ? parked : null };
}
const mergeHood = (a: HoodRefs, b: HoodRefs): HoodRefs => ({
  bodies: sortNum([...a.bodies, ...b.bodies]),
  ...(a.fBodies ? { fields: a.fields, fBodies: sortNum([...a.fBodies, ...(b.fBodies ?? [])]) } : {}),
  ...(a.pin !== undefined || b.pin !== undefined ? { pin: a.pin ?? b.pin } : {}),
  ...(a.gears ? { gears: a.gears.map((l, i) => sortNum([...l, ...(b.gears?.[i] ?? [])])) } : {}),
});
/** the player's hood carried; or, its pin or every part of it not here, itself with its carry (parked whole,
 *  `ImportSetup.parkedHood`) */
function carryHood(h: HoodSetup, ctx: CarryCtx, found?: HoodSetup): { live: HoodSetup | null; parked: HoodSetup } {
  const r = carryWas<HoodRefs>(hoodRefs(h, found), h, h.was as CarryWas<HoodRefs> | undefined, ctx, hoodRefsThrough, mergeHood, sameParts(h.bodies, h.was));
  const parked: HoodSetup = r.was ? { ...h, was: { ...r.was, seen: seenOf(h), ...(h.was?.mine ? { mine: h.was.mine } : {}) } } : h;
  const mine = (row: HoodSetup): CarryMine => {
    const m = mineFrom({ bodies: r.refs.bodies, fields: r.refs.fields, fBodies: r.refs.fBodies, ...(r.refs.fBodies ? { role: 'turret' as const } : {}) });
    const { was: _was, ...rest } = row;
    return { ...m, row: rest };
  };
  if (r.home) {
    const o = r.home as HoodSetup;
    return { live: { ...o, was: { ...(r.was ?? { from: [] }), mine: mine(o) } }, parked };
  }
  if (r.refs.pin === undefined || !r.refs.bodies.length) return { live: null, parked };
  const hb = (r.base as HoodSetup | undefined) ?? h;
  const out: HoodSetup = { ...hb, bodies: r.refs.bodies, pin: r.refs.pin };
  if (hb.gears) {
    const gears = hb.gears.map((x, k) => ({ ...x, bodies: r.refs.gears?.[k] ?? [] })).filter((x) => x.bodies.length);
    if (gears.length) out.gears = gears;
    else delete out.gears;
  }
  delete out.was;
  out.was = { ...(r.was ?? { from: [] }), mine: mine(out) };
  return { live: out, parked };
}

/** a list set still, deleted or left out: a body that is several here and one there goes on it only when every piece
 *  is on it (one piece set still does not still the whole) */
const listThrough = (r: number[], m: BodyMap | typeof IDENT | null): { live: number[]; parked: number[] | null } => {
  const on = new Set(r);
  const part = m && m !== IDENT ? r.filter((b) => m.get(b)?.some((t) => sourcesOf(m).get(t)!.some((o) => !on.has(o)))) : [];
  const x = split(m, part.length ? r.filter((b) => !part.includes(b)) : r);
  x.parked.push(...part);
  return { live: x.live, parked: x.parked.length ? x.parked : null };
};
const mergeList = (a: number[], b: number[]): number[] => sortNum([...a, ...b]);
function carryList(list: number[] | undefined, was: CarryWas<number[]> | undefined, ctx: CarryCtx): { list: number[] | undefined; was: CarryWas<number[]> | undefined } {
  if (!list?.length && !was) return { list: undefined, was: undefined };
  const r = carryWas<number[]>(list ? [...list] : [], { list: list ?? [], ...(was ? { was } : {}) }, was, ctx, listThrough, mergeList);
  if (r.home) {
    const h = (r.home as { list: number[] }).list;
    return { list: h.length ? [...h] : undefined, was: r.was };
  }
  return { list: r.refs.length ? r.refs : undefined, was: r.was };
}

/** the part colours, each carried as a list. A part that is several bodies there and one here takes a colour only when
 *  every one of them has it. A body two colours claim (one of them parked while its part was given the other) is the
 *  one's that has it now */
function carryColors(s: ImportSetup, out: ImportSetup, ctx: CarryCtx): void {
  const holder = new Map<number, number>();
  (s.colors ?? []).forEach((c, i) => listThrough(c.bodies, mapAt(ctx, ctx.D)).live.forEach((b) => holder.set(b, i)));
  const next = (s.colors ?? []).flatMap((c, i): PartColor[] => {
    const r = carryList(c.bodies, c.was, ctx);
    const bodies = (r.list ?? []).filter((b) => {
      if (!holder.has(b)) holder.set(b, i);
      return holder.get(b) === i;
    });
    return bodies.length || r.was ? [{ color: c.color, bodies, ...(r.was ? { was: { ...r.was, seen: seenOf({ list: bodies }) } } : {}) }] : [];
  });
  if (next.length) out.colors = next;
  else delete out.colors;
}

/** every part a removed row's row names, and a hood's */
const rowParts = (g: MotionGroup): number[] => [...g.bodies, ...(g.axisBody !== undefined ? [g.axisBody] : []), ...(g.axisLine ?? [])];
const hoodParts = (h: HoodSetup): number[] => [...h.bodies, h.pin, ...(h.gears ?? []).flatMap((x) => x.bodies)];
/** the parts of `list` with no body through `m` */
const missingAt = (list: readonly number[], m: BodyMap | typeof IDENT | null): number[] => sortNum(list.filter((b) => oneAt(m, b) === undefined));

/** a parked thing at the read it was named at: the carry run from there (`D` is its read) */
const fromItsRead = (ctx: CarryCtx, at: number): CarryCtx => ({ ...ctx, D: at });

/**
 * THE SETUP CARRIED TO ANOTHER DETAIL, LOSING NOTHING (`carryWas` for each thing the player named): the rows, the
 * removed rows, the still list, the player's hood, the deleted, left-out and kept-floating parts. A removed row or a
 * hood with nothing here is parked whole on the setup, and comes back where its parts are. The list as found is
 * carried as it is (`carrySetup`'s way) until the search at the new Detail replaces it; a found hood likewise.
 * `stampSeen` runs once the rows have landed.
 */
export function carryDetail(s: ImportSetup, ctx: CarryCtx): ImportSetup {
  // back at the Detail before: the choices as they were there, with what was changed here (I3)
  if (cameHome(s, ctx.E, ctx.key)) return comeHome(s, ctx);
  const mD = mapAt(ctx, ctx.D);
  const quietMap: BodyMap = mD === IDENT ? identityMap([]) : (mD ?? new Map());
  const legacy = mD === IDENT ? null : carrySetup({ ...s, motion: undefined, removedRows: undefined, notMoving: undefined, hood: s.hood?.found ? s.hood : undefined, removed: undefined, apart: undefined, keepFloating: undefined }, quietMap).setup;
  const out: ImportSetup = { ...s };
  if (legacy) {
    if (legacy.foundMotion) out.foundMotion = legacy.foundMotion;
    else delete out.foundMotion;
  }
  const foundHood = s.foundMotion?.hood;
  if (s.motion) out.motion = s.motion.map((g) => carryRow(g, ctx, s.motion!));
  // removed rows: carried, or parked whole; the parked ones carried from their own read
  const recs: RemovedRow[] = [];
  // ...and which each came from: the removed rows, then the parked ones
  const from: number[] = [];
  const liveNow = new Set((s.motion ?? []).flatMap((g) => g.bodies));
  const parkedRows: CarryFrom<RemovedRow>[] = [];
  const parkedFrom: number[] = [];
  for (const [k, r] of (s.removedRows ?? []).entries()) {
    const c = carryRecord(r, ctx, liveNow);
    if (c) recs.push(c), from.push(k);
    else parkedFrom.push(k), parkedRows.push({ at: ctx.D, refs: r, ...((x) => (x.length ? { shared: x } : {}))(recordRefs(r, liveNow).shared ?? []), missing: missingAt(rowParts(r.row), mapAt(ctx, ctx.D)) });
  }
  for (const [k, p] of (s.parkedRows ?? []).entries()) {
    const c = carryRecord(p.refs, fromItsRead(ctx, p.at), new Set(p.shared ?? []));
    if (c) recs.push(c), from.push((s.removedRows?.length ?? 0) + k);
    else parkedFrom.push((s.removedRows?.length ?? 0) + k), parkedRows.push({ at: p.at, refs: p.refs, ...(p.shared ? { shared: p.shared } : {}), missing: missingAt(rowParts(p.refs.row), mapAt(ctx, p.at)) });
  }
  if (recs.length) out.removedRows = recs;
  else delete out.removedRows;
  if (parkedRows.length) out.parkedRows = parkedRows;
  else delete out.parkedRows;
  const still = carryList(s.notMoving, s.stillWas as CarryWas<number[]> | undefined, ctx);
  if (still.list) out.notMoving = still.list;
  else delete out.notMoving;
  if (still.was) out.stillWas = still.was;
  else delete out.stillWas;
  // the hood: the player's carried (or parked whole), a found one as the list as found is
  let parkedHood: CarryFrom<HoodSetup> | undefined = s.parkedHood;
  let justParked = false;
  delete out.hood;
  if (s.hood && !s.hood.found) {
    const h = carryHood(s.hood, ctx, foundHood);
    if (h.live && out.motion?.some((g) => g.role === 'turret' && g.bodies.length)) out.hood = h.live;
    else {
      parkedHood = { at: ctx.D, refs: h.parked, missing: missingAt(hoodParts(s.hood), mapAt(ctx, ctx.D)) };
      justParked = true;
    }
  } else if (s.hood) {
    const h = mD === IDENT ? s.hood : legacy?.hood;
    if (h) out.hood = h;
  }
  // a parked hood comes back where its pin and a part are, over a found one (never over the player's)
  if (parkedHood && !justParked && (!out.hood || out.hood.found)) {
    const h = carryHood(parkedHood.refs, fromItsRead(ctx, parkedHood.at));
    if (h.live && out.motion?.some((g) => g.role === 'turret' && g.bodies.length)) {
      out.hood = h.live;
      parkedHood = undefined;
    } else parkedHood = { at: parkedHood.at, refs: parkedHood.refs, missing: missingAt(hoodParts(parkedHood.refs), mapAt(ctx, parkedHood.at)) };
  }
  if (parkedHood) out.parkedHood = parkedHood;
  else delete out.parkedHood;
  // the player took the found hood out: it stays out, here and back (a Detail with no hood found keeps the note)
  if (!s.hood && !s.parkedHood && (s.foundMotion ? s.foundMotion.hood || s.hoodOut : false)) out.hoodOut = true;
  else delete out.hoodOut;
  // the Model step's lists
  const lw: NonNullable<ImportSetup['listWas']> = {};
  for (const k of ['removed', 'apart', 'keepFloating'] as const) {
    const c = carryList(s[k], s.listWas?.[k], ctx);
    if (c.list) out[k] = c.list;
    else delete out[k];
    if (c.was) lw[k] = c.was;
  }
  if (Object.keys(lw).length) out.listWas = lw;
  else delete out.listWas;
  carryColors(s, out, ctx);
  delete out.removedFound;
  delete out.solids;
  // the list as found is the old one's here until this Detail's lands (`FoundAsk.carried`): only the parts something
  // holds, so an edit made meanwhile sets nothing else still
  if (out.foundMotion) {
    const { ask, ...fm } = out.foundMotion;
    const held = new Set([...(out.motion ?? []).flatMap((g) => g.bodies), ...recs.flatMap((r) => r.row.bodies), ...(out.notMoving ?? [])]);
    out.foundMotion = { ...fm, motion: withoutEmpty(fm.motion.map((g) => ({ ...g, bodies: g.bodies.filter((b) => held.has(b)) }))), ask: { ...(ask?.twin !== undefined ? { twin: ask.twin } : {}), ...(ask?.turrets !== undefined ? { turrets: ask.turrets } : {}), ...(ask?.build !== undefined ? { build: ask.build } : {}), carried: true, at: ctx.E } };
  }
  // a part the player's things hold is theirs, not a row's that only waits for the search (two bodies there can be one
  // here, and the other way round)
  const theirs = new Set([...(out.motion ?? []).flatMap((g, i) => (searched(s.motion![i]) ? [] : g.bodies)), ...recs.flatMap((r) => r.row.bodies), ...(out.notMoving ?? [])]);
  if (out.motion && theirs.size) out.motion = out.motion.map((g, i) => (searched(s.motion![i]) && g.bodies.some((b) => theirs.has(b)) ? { ...g, bodies: g.bodies.filter((b) => !theirs.has(b)) } : g));
  // two of the player's rows with one body here (one of them held a body that is several here): it is the row's that
  // names it from this very read, else the one it was put into, else the first
  if (out.motion) {
    const here = new Set(out.motion.filter((_, i) => ((w, g) => !!w?.home && !w.own && w.home.at === ctx.E && w.seen === seenOf(g))(s.motion![i].was, s.motion![i])));
    const rank = (g: MotionGroup, b: number): number => (here.has(g) || !g.was || g.was.from.some((x) => x.at === ctx.E && (x.refs as RowRefs).bodies?.includes(b)) || !g.was.from.length ? 0 : g.was.mine?.add.includes(b) ? 1 : 2);
    const holder = new Map<number, MotionGroup>();
    out.motion.forEach((g, i) => {
      if (searched(s.motion![i])) return;
      for (const b of g.bodies) {
        const h = holder.get(b);
        if (!h || rank(g, b) < rank(h, b)) holder.set(b, g);
      }
    });
    out.motion = out.motion.map((g) => (g.bodies.some((b) => holder.has(b) && holder.get(b) !== g) ? { ...g, bodies: g.bodies.filter((b) => !holder.has(b) || holder.get(b) === g) } : g));
  }
  // one part in one row, the tags worked out: what an edit made while the search runs starts from
  const t = tidyEdits(trustOf(out));
  if (out.motion) out.motion = t.motion;
  for (const k of TRUST_KEYS) {
    if (t[k] === undefined) delete out[k];
    else (out as unknown as Record<string, unknown>)[k] = t[k];
  }
  // each row written down as it stands: a change from here on is the player's (`changesOf`)
  if (out.motion)
    out.motion = out.motion.map((g, i, all) => {
      if (g.was?.mine) return canonRow({ ...g, was: { ...g.was, mine: { ...mineOf(g, { fields: new Set(), add: new Set(), take: new Set() }, all), fields: g.was.mine.fields, add: g.was.mine.add, take: g.was.mine.take, ...(g.was.mine.role ? { role: g.was.mine.role } : {}) } } });
      return g.found || g.was ? g : canonRow({ ...g, was: { from: [], search: true, mine: mineOf(g, { fields: new Set(), add: new Set(), take: new Set(), role: s.motion![i].role }, all) } });
    });
  if (out.removedRows) out.removedRows = out.removedRows.map((r) => (r.row.was?.mine ? { ...r, row: canonRow({ ...r.row, was: { ...r.row.was, mine: { ...r.row.was.mine, row: mineOf(r.row, { fields: new Set(), add: new Set(), take: new Set() }).row } } }) } : r));
  // the choices as they are here, for the change back (`comeHome`): only on a list that landed here, under its key
  delete out.detailHome;
  if (!s.foundMotion?.ask?.carried) {
    const home = copyOf(s, ctx.D);
    const rows = (s.motion ?? []).map((_, i) => i);
    out.detailHome = { ...home, rows, recs: from.map((k) => rows.length + k), ...(parkedFrom.length ? { parked: parkedFrom.map((k) => rows.length + k) } : {}), next: copied(home), log: [], lists: listsOf(out), ...(out.keepFloating ? { float: out.keepFloating } : {}) };
  }
  // each thing as carried: unchanged until the search lands (which stamps again), it is carried from where it was named
  return stampSeen(out);
}

/** the setup fields a change of Detail carries (the moving-part choices and the Model step's part lists) */
const HOME_KEYS = ['motion', 'removedRows', 'notMoving', 'hood', 'foundMotion', 'motionFinder', 'removed', 'apart', 'keepFloating', 'stillWas', 'listWas', 'parkedRows', 'parkedHood', 'hoodOut'] as const;
/** the setup's choices kept as they are (`ImportSetup.detailHome`) */
function copyOf(s: ImportSetup, at: number): DetailNote {
  const setup: Record<string, unknown> = {};
  for (const k of HOME_KEYS) if (s[k] !== undefined) setup[k] = s[k];
  const key = s.foundMotion?.ask?.key;
  return { at, ...(key !== undefined ? { key } : {}), setup: setup as Partial<ImportSetup> };
}
/** the deleted and left-out parts: every search reads them, so another set is another list (K1) */
const listsOf = (s: ImportSetup): string => J([s.removed ?? [], s.apart ?? []]);

/** whether a change to Detail `E` comes back to the choices as left there (`ImportSetup.detailHome`): the Detail before,
 *  the list as found there answering the search the build asks for now (`key`: another drivetrain, launcher or deleted
 *  part is another), and every change made here written down (`DetailNote.seen`). No search is needed then */
export function cameHome(s: ImportSetup, E: number, key?: string | null): boolean {
  const n = s.detailHome;
  return !!n?.log && n.at === E && n.key === key && n.lists === listsOf(s) && n.seen === trustSeen(s);
}

/** the read of the model on screen (`readOf`), kept with the model: the editor asks after every edit (`foldHome`) */
export function readHere(model: { full?: Parameters<typeof readOf>[0] | null; parts: Parameters<typeof readOf>[0]; solids?: number[][] }, at: number): DetailRead {
  let r = hereCache.get(model);
  if (r?.at !== at) hereCache.set(model, (r = readOf(model.full ?? model.parts, at, model.solids)));
  return r!;
}
const hereCache = new WeakMap<object, DetailRead>();

/** AFTER EVERY EDIT: `s` with what was changed since the Detail before made to the copy of it (`foldAway`). `here`: the read
 *  the changes were made at; `reads`: the ones kept (the other one not among them: the changes wait) */
export function foldHome(s: ImportSetup, here: () => DetailRead, reads: readonly DetailRead[] | undefined): ImportSetup {
  const n = s.detailHome;
  const to = n?.log?.length ? reads?.find((r) => r.at === n.at) : undefined;
  if (!to) return s;
  const from = here();
  return { ...s, detailHome: foldAway(n as Noted, from.at, detailMap(from, to)) };
}

/** THE CHOICES AS LEFT AT `ctx.E`, WITH WHAT WAS CHANGED SINCE (I3, `replay`) */
function comeHome(s: ImportSetup, ctx: CarryCtx): ImportSetup {
  const n = s.detailHome as Noted;
  const out: ImportSetup = { ...s };
  const o = out as unknown as Record<string, unknown>;
  for (const k of HOME_KEYS) {
    if (n.setup[k] === undefined) delete o[k];
    else o[k] = n.setup[k];
  }
  delete out.detailHome;
  const m = mapAt(ctx, ctx.D);
  const map: BodyMap = m === IDENT || !m ? new Map() : m;
  const changed = n.log.length > 0 || !!n.done;
  const r = changed ? replay(trustOf(out), n, ctx.D, map) : { t: trustOf(out), rows: (out.motion ?? []).map((_, i) => i), recs: (out.removedRows ?? []).map((_, k) => (out.motion?.length ?? 0) + k), parked: (out.parkedRows ?? []).map((_, k) => (out.motion?.length ?? 0) + (out.removedRows?.length ?? 0) + k), next: n.next };
  if (changed) {
    out.motion = r.t.motion;
    for (const k of TRUST_KEYS) {
      if (r.t[k] === undefined) delete o[k];
      else o[k] = r.t[k];
    }
  }
  // the kept-floating parts (no search reads them): the ones added and taken out here
  const was = new Set(n.float ?? []);
  const now = new Set(s.keepFloating ?? []);
  const add = [...now].filter((b) => !was.has(b));
  const take = new Set([...was].filter((b) => !now.has(b)).flatMap((b) => map.get(b) ?? []));
  if (add.length || take.size) {
    const float = listOrNone(sortNum([...(out.keepFloating ?? []).filter((b) => !take.has(b)), ...add.flatMap((b) => map.get(b) ?? [])]));
    if (float) out.keepFloating = float;
    else delete out.keepFloating;
  }
  // the part colours are no moving-part choice and no search reads them: the ones here, carried
  carryColors(s, out, ctx);
  // the exit point Clear puts back is a placement: it follows the frame with the placements (`followFrame` moves it
  // after this), so it is the one here, not the one as it was there
  if (out.foundMotion) {
    const fm = { ...out.foundMotion };
    if (s.foundMotion?.exit) fm.exit = s.foundMotion.exit;
    else delete fm.exit;
    // ...and the intake is the one chosen now: the Mechanisms step's, another one there being another search (I1)
    if (s.foundMotion?.intake) fm.intake = s.foundMotion.intake;
    out.foundMotion = fm;
  }
  delete out.removedFound;
  delete out.solids;
  // and the Detail left is kept the same way: its rows by the numbers they had, one of them the other has not got a new one
  if (s.foundMotion && !s.foundMotion.ask?.carried) {
    const home = copyOf(s, ctx.D);
    const there = new Map([...n.rows, ...n.recs, ...(n.parked ?? [])].map((id, i) => [id, i]));
    let next = copied(home);
    const no = (id: number): number => there.get(id) ?? next++;
    out.detailHome = { ...home, rows: r.rows.map(no), recs: r.recs.map(no), ...(r.parked.length ? { parked: r.parked.map(no) } : {}), next: 0, log: [], lists: listsOf(out), ...(out.keepFloating ? { float: out.keepFloating } : {}) };
    out.detailHome.next = next;
    out.detailHome.seen = trustSeen(out);
  }
  return out;
}

/** BEFORE A LIST LANDS: a thing the player changed since it was carried is marked theirs from here (`CarryWas.own`). The landing stamps everything (`stampSeen`), and an edit made
 *  while the search ran, stamped as it landed, was put back to what it was at the Detail before */
export function ownChanged(s: ImportSetup): ImportSetup {
  const own = <W extends CarryWas>(w: W | undefined, thing: object): W | undefined => (w && !w.own && w.seen !== undefined && w.seen !== seenOf(thing) ? { ...w, own: true } : w);
  const out: ImportSetup = { ...s };
  const row = (g: MotionGroup, thing: object): MotionGroup => (own(g.was, thing) === g.was ? g : { ...g, was: own(g.was, thing) });
  if (s.motion) out.motion = s.motion.map((g) => row(g, g));
  if (s.removedRows) out.removedRows = s.removedRows.map((r) => (row(r.row, r) === r.row ? r : { ...r, row: row(r.row, r) }));
  if (s.hood?.was) out.hood = { ...s.hood, was: own(s.hood.was, s.hood) };
  if (s.stillWas) out.stillWas = own(s.stillWas, { list: s.notMoving ?? [] });
  if (s.listWas) {
    const lw: NonNullable<ImportSetup['listWas']> = { ...s.listWas };
    for (const k of ['removed', 'apart', 'keepFloating'] as const) if (lw[k]) lw[k] = own(lw[k], { list: s[k] ?? [] });
    out.listWas = lw;
  }
  if (s.colors?.some((c) => c.was)) out.colors = s.colors.map((c) => (c.was ? { ...c, was: own(c.was, { list: c.bodies }) } : c));
  // a change no step was written for: the note cannot give the copy back with it
  if (s.detailHome?.seen !== undefined && s.detailHome.seen !== trustSeen(s)) delete out.detailHome;
  else if (s.detailHome) out.detailHome = { ...s.detailHome, seen: trustSeen(out) };
  return out;
}

/** every thing's `seen` set to its parts now: run once the rows carried by a Detail change have landed, so a thing
 *  left as it landed is carried from where it was named next time */
export function stampSeen(s: ImportSetup): ImportSetup {
  const row = (g: MotionGroup, thing: object): MotionGroup => (g.was && g.was.seen !== seenOf(thing) ? { ...g, was: { ...g.was, seen: seenOf(thing) } } : g);
  const out: ImportSetup = { ...s };
  if (s.motion?.some((g) => g.was)) out.motion = s.motion.map((g) => row(g, g));
  if (s.removedRows?.some((r) => r.row.was)) out.removedRows = s.removedRows.map((r) => (r.row.was ? { ...r, row: row(r.row, r) } : r));
  if (s.hood?.was && s.hood.was.seen !== seenOf(s.hood)) out.hood = { ...s.hood, was: { ...s.hood.was, seen: seenOf(s.hood) } };
  if (s.stillWas) out.stillWas = { ...s.stillWas, seen: seenOf({ list: s.notMoving ?? [] }) };
  if (s.listWas) {
    const lw: NonNullable<ImportSetup['listWas']> = {};
    for (const k of ['removed', 'apart', 'keepFloating'] as const) {
      const w = s.listWas[k];
      if (w) lw[k] = { ...w, seen: seenOf({ list: s[k] ?? [] }) };
    }
    out.listWas = lw;
  }
  if (s.colors?.some((c) => c.was)) out.colors = s.colors.map((c) => (c.was ? { ...c, was: { ...c.was, seen: seenOf({ list: c.bodies }) } } : c));
  if (out.detailHome) out.detailHome = { ...out.detailHome, seen: trustSeen(out) };
  return out;
}

/** the parked parts of every thing, by the read they were named at */
function parkedBodies(s: ImportSetup): Map<number, Set<number>> {
  const out = new Map<number, Set<number>>();
  const add = (at: number, l: Iterable<number | undefined>): void => {
    let set = out.get(at);
    if (!set) out.set(at, (set = new Set()));
    for (const b of l) if (b !== undefined) set.add(b);
  };
  const rowParts2 = (r: unknown): (number | undefined)[] => {
    const x = asRow(r as RowRefs | RecordRefs);
    return [...x.bodies, x.axisBody, ...(x.axisLine ?? [])];
  };
  const fromWas = (w: CarryWas | undefined, parts: (r: unknown) => (number | undefined)[]): void => {
    for (const p of w?.parked ?? []) add(p.at, parts(p.refs));
  };
  for (const g of s.motion ?? []) fromWas(g.was, rowParts2);
  for (const r of s.removedRows ?? []) fromWas(r.row.was, rowParts2);
  // parked whole: the parts that have no body here
  for (const p of s.parkedRows ?? []) add(p.at, p.missing ?? rowParts2(rowRefs(p.refs.row)));
  const hoodRefParts = (r: unknown): (number | undefined)[] => {
    const h = r as HoodRefs;
    return [...h.bodies, h.pin, ...(h.gears ?? []).flat()];
  };
  fromWas(s.hood?.was, hoodRefParts);
  if (s.parkedHood) add(s.parkedHood.at, s.parkedHood.missing ?? hoodRefParts(hoodRefs(s.parkedHood.refs)));
  const listParts = (r: unknown): number[] => r as number[];
  fromWas(s.stillWas, listParts);
  for (const k of ['removed', 'apart', 'keepFloating'] as const) fromWas(s.listWas?.[k], listParts);
  for (const [at, set] of out) if (!set.size) out.delete(at);
  return out;
}

/** how many PARTS (CAD solids of the read each was named at; a body in no solid is one) are parked: the one line on
 *  the Moving parts step, gone at none */
export function parkedParts(s: ImportSetup, solidsAt: (at: number) => readonly number[][] | undefined): number {
  let n = 0;
  for (const [at, set] of parkedBodies(s)) {
    const solidOf = new Map<number, number>();
    (solidsAt(at) ?? []).forEach((r, k) => fromRanges(r).forEach((b) => solidOf.set(b, k)));
    const seen = new Set<string>();
    for (const b of set) seen.add(solidOf.has(b) ? `s${solidOf.get(b)}` : `b${b}`);
    n += seen.size;
  }
  return n;
}

/** every read the setup names a body of, other than its own: the reads the editor keeps (`DetailRead`) */
export function readsNamed(s: ImportSetup): Set<number> {
  const out = new Set<number>();
  const was = (w: CarryWas | undefined): void => {
    for (const f of w?.from ?? []) out.add(f.at);
    for (const f of w?.parked ?? []) out.add(f.at);
    // back at its home it is carried from where that one was named
    if (w?.home) was(wasOf(w.home.thing));
  };
  for (const g of s.motion ?? []) was(g.was);
  for (const r of s.removedRows ?? []) was(r.row.was);
  for (const p of s.parkedRows ?? []) {
    out.add(p.at);
    was(p.refs.row.was);
  }
  was(s.hood?.was);
  if (s.parkedHood) {
    out.add(s.parkedHood.at);
    was(s.parkedHood.refs.was);
  }
  was(s.stillWas);
  for (const k of ['removed', 'apart', 'keepFloating'] as const) was(s.listWas?.[k]);
  for (const c of s.colors ?? []) was(c.was);
  // the Detail before's own read too: what is changed here is made to the choices kept of it (`foldHome`)
  if (s.detailHome) out.add(s.detailHome.at);
  if (s.detailHome) for (const at of readsNamed({ ...(s.detailHome.setup as ImportSetup), triBudget: s.detailHome.at })) out.add(at);
  if (s.triBudget !== undefined) out.delete(s.triBudget);
  return out;
}

/** a row with nothing of another Detail (`was` gone): Reset, Clear */
export function withoutWas<T extends { was?: unknown }>(x: T): T {
  if (!('was' in x)) return x;
  const out = { ...x };
  delete out.was;
  return out;
}

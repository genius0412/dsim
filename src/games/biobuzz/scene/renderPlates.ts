/**
 * THE POCKETED ALUMINIUM PLATES ROUND A ROBOT, on every tier.
 *
 * Owner, 2026-12-26: "why are the wheels fully exposed? what happened to the old plates that actually looked cool?"
 * and "all of the pocketted aluminum plates that we had ... were pretty nice". So a robot's outside is, a side:
 *  · THE POD PLATE at the frame line, outboard of the wheels, from just off the tiles to the low deck: a bearing boss at
 *    each axle, a rib from it to each corner of its cell, and the wheel behind them;
 *  · THE UPPER PLATE behind the pod plate's top edge, up to the shoulder: ribs over the closed body (`renderBody.ts`),
 *    which stands `BB_PLATE_IN` behind it, so a pocket never shows the inside.
 * An end is the same truss.
 *
 * Every tier cuts the same pockets in the same places. Low's have square corners and no bearings or screws.
 */
import * as THREE from 'three';
import type { RobotSpec } from '../../../types';
import { BB_DECK_Z } from '../config';
import { bbMouths } from '../robot';
import { BB_BODY_TOE, BB_RAKE_X, BB_RAKE_Z, BB_SHOULDER, bbBodyLayout, type BbPt, bbRakes, bbSideThroat, bbSignPlace, clipLine, notch, pocketSize } from './renderBody';
import { axleXs, BB_SIGN_H, BB_SIGN_W, BB_WHEEL_PARTS, type BbWheelDetail, driveWheelScale, wheelKindOf } from './renderRobots';

/** the pod plates' heights: clear of the tile, up to the low deck (in) */
export const BB_SIDE_PLATE_Z: readonly [number, number] = [0.5, BB_DECK_Z];
/** the pod plate's thickness, and how far its face is in from the frame line: a bearing or a screw head stands on it
 *  and is still inside the robot's footprint. The wheels start 0.42 in. */
export const BB_POD_T = 0.2;
export const BB_POD_OUT = 0.06;
/** ...and an end plate's */
export const BB_END_OUT = 0.05;
/** the upper plate's thickness, and how far behind its face the closed body stands */
export const BB_UPPER_T = 0.16;
/** a rib's width, the solid band along a plate's edges, and the boss round a bearing */
const WEB = 0.4;
const BAND = 0.42;
const BOSS_R = 0.62;
/** ⚠️ NO POCKET SMALLER THAN THIS ACROSS: at the chase camera's 13 px/in it would shimmer (owner, 2026-09-28) */
export const BB_PLATE_MIN_CUT = 0.4;
/** the upper plate's rows of ribs: the least one is worth cutting, and the most before it is split in two (an 18 in robot's
 *  one row had pockets three times a 14 in one's) */
const ROW_LEAST = 0.7;
const ROW_MOST = 4;
/** the printed border the sign's window leaves round it, the cut across its top corners, and how deep the sign's backing
 *  is set in the plate */
export const BB_SIGN_BORDER = 0.16;
export const BB_SIGN_CUT = 0.3;
export const BB_SIGN_SUNK = 0.08;

/** convex `P` less the disc round `c`, as one piece with a curved side, or as the two ends (toward `ends`) when the disc
 *  cuts it through */
function lessDisc(P: readonly BbPt[], c: BbPt, r: number, ends: readonly BbPt[], arc: number): BbPt[][] {
  const at = (a: BbPt, b: BbPt): number[] => {
    const [d0, d1] = [b[0] - a[0], b[1] - a[1]];
    const [f0, f1] = [a[0] - c[0], a[1] - c[1]];
    const [A, B, C] = [d0 * d0 + d1 * d1, f0 * d0 + f1 * d1, f0 * f0 + f1 * f1 - r * r];
    const D = B * B - A * C;
    return D <= 0 ? [] : [(-B - Math.sqrt(D)) / A, (-B + Math.sqrt(D)) / A];
  };
  const out: BbPt[] = [];
  let split = 0;
  let from: BbPt | null = null;
  // where the outline goes into the disc and comes out, walked from a corner outside it
  const n = P.length;
  const start = P.findIndex((p) => Math.hypot(p[0] - c[0], p[1] - c[1]) >= r);
  if (start < 0) return [];
  for (let k = 0; k < n; k++) {
    const [p, q] = [P[(start + k) % n], P[(start + k + 1) % n]];
    if (Math.hypot(p[0] - c[0], p[1] - c[1]) >= r) out.push(p);
    const [t0, t1] = at(p, q);
    const pt = (t: number): BbPt => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
    if (t0 > 0 && t0 < 1) out.push((from = pt(t0)));
    if (t1 > 0 && t1 < 1 && from) {
      split++;
      const [e, x]: BbPt[] = [from, pt(t1)];
      const a0 = Math.atan2(e[1] - c[1], e[0] - c[0]);
      let da = Math.atan2(x[1] - c[1], x[0] - c[0]) - a0;
      while (da > 0) da -= 2 * Math.PI;
      // the first and last step are the fillets' room
      const s0 = Math.min(0.2 / r, -da / 4);
      for (let i = 0; i <= arc; i++) {
        const th = a0 - s0 + (da + 2 * s0) * (i / arc);
        out.push([c[0] + r * Math.cos(th), c[1] + r * Math.sin(th)]);
      }
      out.push(x);
      from = null;
    }
  }
  if (split < 2) return [out];
  return ends.map((e) => {
    const l = Math.hypot(e[0] - c[0], e[1] - c[1]);
    const [nx, ny] = [(e[0] - c[0]) / l, (e[1] - c[1]) / l];
    return clipLine(P, [c[0] + nx * r, c[1] + ny * r], [c[0] + nx * r + ny, c[1] + ny * r - nx], 0);
  });
}

/** the pockets of convex `C` between ribs that run node to node, left to right */
function zigzag(C: readonly BbPt[], nodes: readonly BbPt[], web: number): BbPt[][] {
  const out: BbPt[][] = [];
  const cut = (P: BbPt[], a: BbPt, b: BbPt, left: boolean): BbPt[] => {
    const [lo, hi] = a[1] < b[1] ? [a, b] : [b, a];
    return P.length < 3 ? P : left ? clipLine(P, lo, hi, web / 2) : clipLine(P, hi, lo, web / 2);
  };
  nodes.forEach((p, i) => {
    let P = [...C];
    if (i > 0) P = cut(P, nodes[i - 1], p, false);
    if (i + 1 < nodes.length) P = cut(P, p, nodes[i + 1], true);
    if (P.length > 2 && pocketSize(P) >= BB_PLATE_MIN_CUT) out.push(P);
  });
  return out;
}
const box = (u0: number, u1: number, v0: number, v1: number): BbPt[] => [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
/** ribs at about 60 degrees from `u0` to `u1`, the first and the last starting at the top or the bottom edge as told */
function run(C: readonly BbPt[], u0: number, u1: number, v0: number, v1: number, topFirst = false, topLast: boolean | null = topFirst): BbPt[][] {
  const h = v1 - v0;
  let n = Math.round((u1 - u0) / Math.max(0.95, 0.6 * h));
  if (u1 - u0 < 1.3) n = 0;
  else if (u1 - u0 < 0.65 * h) n = 1;
  else if (topLast !== null) n = topFirst === topLast ? Math.max(2, 2 * Math.round(n / 2)) : Math.max(1, 2 * Math.floor(n / 2) + 1);
  return zigzag(C, n ? Array.from({ length: n + 1 }, (_, i): BbPt => [u0 + ((u1 - u0) * i) / n, i % 2 === (topFirst ? 1 : 0) ? v0 : v1]) : [[u0, v0]], WEB);
}
/** round a bearing: a rib from its boss to each corner of the cell. `C` is the cell less a raked corner */
function hubCell(C: readonly BbPt[], K: readonly BbPt[], c: BbPt, arc: number): BbPt[][] {
  return K.flatMap((p, i) => {
    const q = K[(i + 1) % 4];
    const P = clipLine(clipLine(C, c, p, WEB / 2), q, c, WEB / 2);
    if (P.length < 3) return [];
    // which pieces are big enough is read off the finest curve, so every tier keeps the same ones
    const fine = lessDisc(P, c, BOSS_R, [p, q], 6);
    return lessDisc(P, c, BOSS_R, [p, q], arc).filter((_, k) => fine[k].length > 2 && pocketSize(fine[k]) >= BB_PLATE_MIN_CUT);
  });
}

export interface BbPlate {
  outline: BbPt[];
  pockets: BbPt[][];
  /** the cut-out the sign is set in */
  window: BbPt[] | null;
  /** where an axle's bearing is */
  bosses: BbPt[];
  /** the outer face, off the middle */
  y: number;
  t: number;
}
/** the sign's window, its two top corners cut, or `more` than it all round */
function signWindow(spec: RobotSpec, more = 0): BbPt[] {
  const s = bbSignPlace(spec);
  const m = s.border + more;
  const [w, h, c] = [s.k * (BB_SIGN_W / 2) + m, s.k * (BB_SIGN_H / 2) + m, BB_SIGN_CUT * s.k];
  return ([[-w, -h], [w, -h], [w, h - c], [w - c, h], [c - w, h], [-w, h - c]] as BbPt[]).map(([u, v]) => [s.x + u, s.z + v]);
}

/** THE POD PLATE, in (x, z) */
export function bbPodPlate(spec: RobotSpec, detail: BbWheelDetail): BbPlate {
  const hl = spec.length / 2;
  const [z0, z1] = BB_SIDE_PLATE_Z;
  const [u1, v0, v1] = [hl - BAND, z0 + BAND, z1 - BAND];
  const sign = bbSignPlace(spec);
  const low = !sign.high;
  const edge = sign.k * (BB_SIGN_W / 2) + BB_SIGN_BORDER;
  const along = spec.drivetrain !== 'swerve' && spec.drivetrain !== 'xdrive';
  const a = Math.max(...axleXs(spec));
  const h = driveWheelScale(spec) * BB_WHEEL_PARTS[wheelKindOf(spec.drivetrain)].r;
  // (a sandbox wheel so small its axle is at the plate's bottom edge has no boss, nor one behind the sign)
  const boss = along && h > z0 + 0.42 && (!low || a - 0.5 > edge);
  const inner = low ? edge + 0.36 : boss ? Math.max(WEB / 2, 2 * a - u1) : 0;
  const rakes = bbRakes(spec);
  const outline: BbPt[] = [];
  const pockets: BbPt[][] = [];
  const bosses: BbPt[] = [];
  const top: BbPt[][] = [];
  for (const s of [1, -1] as const) {
    const flip = (P: BbPt[]): BbPt[] => (s > 0 ? P : P.map(([u, v]): BbPt => [-u, v]).reverse());
    const raked = rakes[s > 0 ? 0 : 1];
    const [p, q]: BbPt[] = [[hl - BB_RAKE_X, z1], [hl, z1 - BB_RAKE_Z]];
    top.push(flip(raked ? [[hl, z0], q, p] : [[hl, z0], [hl, z1]]));
    const trim = (P: BbPt[]): BbPt[] => (raked ? clipLine(P, q, p, BAND) : P);
    if (inner > 0) {
      const K = box(inner, u1, v0, v1);
      const C = trim(K);
      if (u1 - inner > 0.5) pockets.push(...(boss ? hubCell(C, K, [a, h], detail === 'low' ? 2 : 3) : run(C, inner, u1, v0, v1, false, null)).map(flip));
    } else if (s > 0) pockets.push(...run(rakes[1] ? clipLine(trim(box(-u1, u1, v0, v1)), [-p[0], p[1]], [-q[0], q[1]], BAND) : trim(box(-u1, u1, v0, v1)), -u1, u1, v0, v1));
    if (boss) bosses.push([s * a, h]);
  }
  // between two cells with no sign there
  const m = inner - WEB;
  if (!low && inner && m > 0.3) pockets.push(...run(box(-m, m, v0, v1), -m, m, v0, v1));
  outline.push(...top[0], ...top[1]);
  return {
    outline,
    pockets,
    window: low ? signWindow(spec) : null,
    bosses,
    y: spec.width / 2 - BB_POD_OUT,
    t: BB_POD_T,
  };
}

/** THE UPPER PLATE on one side, in (x, z), or `null` on a robot with no upper body */
export function bbUpperPlate(spec: RobotSpec, s: 1 | -1): BbPlate | null {
  const { box: B, run: [f, r], tube, face } = bbBodyLayout(spec);
  if (!B || !face) return null;
  const y = face[s > 0 ? 1 : 0];
  // (its foot is inside the deck over the wheels)
  const [foot, zt] = [BB_DECK_Z - 0.1, B.z1 - BB_SHOULDER];
  const th = bbMouths(spec).some((m) => m.edge === (s > 0 ? 'left' : 'right')) ? bbSideThroat(spec)! : null;
  const cx = (B.x0 + B.x1) / 2;
  const hull: BbPt[] = [[B.x0, foot], [B.x1, foot], ...(f ? ([[B.x1, BB_BODY_TOE], [B.x1 - f, zt]] as BbPt[]) : ([[B.x1, zt]] as BbPt[])), ...(r ? ([[B.x0 + r, zt], [B.x0, BB_BODY_TOE]] as BbPt[]) : ([[B.x0, zt]] as BbPt[]))];
  let outline: BbPt[] = th ? [hull[0], [cx - th[0], foot], [cx - th[0], th[1]], [cx + th[0], th[1]], [cx + th[0], foot], ...hull.slice(1)] : hull;
  const t = tube && (s > 0 ? tube.y1 > y - BB_UPPER_T : -tube.y0 > y - BB_UPPER_T) ? tube : null;
  if (t) outline = notch(outline, { x0: t.x0, x1: t.x1, y0: BB_DECK_Z - 0.04, y1: 99 });
  const sign = bbSignPlace(spec);
  const window = sign.high && !th && sign.z > BB_DECK_Z ? signWindow(spec) : null;
  const [v0, v1] = [BB_DECK_Z + 0.34, zt - 0.36];
  const inset = (P: BbPt[]): BbPt[] => hull.reduce((Q, a, i) => (Q.length > 2 ? clipLine(Q, a, hull[(i + 1) % hull.length], i ? BAND : 0) : Q), P);
  // what stands in the truss: the sign's window or a doorway, with a row of ribs over and under it where one fits
  const cut = window ? { x0: Math.min(...window.map((p) => p[0])), x1: Math.max(...window.map((p) => p[0])), z0: window[0][1], z1: Math.max(...window.map((p) => p[1])) } : th && { x0: cx - th[0], x1: cx + th[0], z0: v0, z1: th[1] };
  const rows: { z0: number; z1: number; cut?: boolean }[] = [];
  if (cut) {
    const [under, over] = [cut.z0 - WEB - v0 > ROW_LEAST, v1 - cut.z1 - WEB > ROW_LEAST];
    if (under) rows.push({ z0: v0, z1: cut.z0 - WEB });
    rows.push({ z0: under ? cut.z0 : v0, z1: over ? cut.z1 : v1, cut: true });
    if (over) rows.push({ z0: cut.z1 + WEB, z1: v1 });
  } else {
    const n = v1 - v0 > ROW_MOST ? 2 : 1;
    const h = (v1 - v0 - WEB * (n - 1)) / n;
    for (let i = 0; i < n; i++) rows.push({ z0: v0 + i * (h + WEB), z1: v0 + i * (h + WEB) + h });
  }
  const pockets: BbPt[][] = [];
  for (const { z0, z1, cut: beside } of rows) {
    // the ribs meet a row's top edge where the slope passes it
    const k = Math.max(0, Math.min(1, (z1 + 0.36 - BB_BODY_TOE) / (zt - BB_BODY_TOE)));
    const gaps = [...(t ? [[t.x0, t.x1]] : []), ...(beside && cut ? [[cut.x0 + 0.02, cut.x1 - 0.02]] : [])].sort((p, q) => p[0] - q[0]);
    const ends = [...gaps, [B.x1, B.x1]];
    let u = B.x0 + BAND;
    ends.forEach(([g0, g1], i) => {
      const e = g0 - BAND;
      const [a, b] = [i || !r ? u : Math.max(u, B.x0 + r * k), i < ends.length - 1 || !f ? e : Math.min(e, B.x1 - f * k)];
      if (e - u > 0.6 && z1 - z0 > 0.45) pockets.push(...run(inset(box(u, e, z0, z1)), a, Math.max(a, b), z0, z1, a > u, b < e));
      u = Math.max(u, g1 + BAND);
    });
  }
  return { outline, pockets, window, bosses: [], y, t: BB_UPPER_T };
}

/** what makes a plate: `flat`, or the kit's, which rounds the outline by `r` and is also handed the pockets its back shows */
export type BbPlateCut = (outline: readonly BbPt[], pockets: Loops, window: BbPt[] | null, s: 1 | -1, y: number, t: number, r: number, back: Loops | null) => THREE.BufferGeometry[];
type Loops = readonly (readonly BbPt[])[];
type V3 = readonly number[];
/** a flat-shaded surface, a triangle or a four-sided strip at a time */
export function plateFacets(): { tri(a: V3, b: V3, d: V3, n: V3): void; strip(s: 1 | -1, A: BbPt, B: BbPt, ya: number, C: BbPt, D: BbPt, yb: number, n: V3): void; done(): THREE.BufferGeometry } {
  const pos: number[] = [];
  const nrm: number[] = [];
  const tri = (a: V3, b: V3, d: V3, n: V3): void => {
    pos.push(...a, ...b, ...d);
    nrm.push(...n, ...n, ...n);
  };
  return {
    tri,
    // A, B on the outer line, C, D behind them
    strip(s, A, B, ya, C, D, yb, n) {
      const [a, b, d, e] = [[A[0], ya, A[1]], [B[0], ya, B[1]], [D[0], yb, D[1]], [C[0], yb, C[1]]];
      if (s > 0) (tri(a, b, d, n), tri(a, d, e, n));
      else (tri(a, d, b, n), tri(a, e, d, n));
    },
    done() {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(Array.from({ length: (pos.length / 3) * 2 }, (_, i) => pos[(i >> 1) * 3 + (i % 2 ? 2 : 0)]), 2));
      // which way it is thin: what the kit reads to leave its cut edges brighter than its face
      g.userData.plate = 1;
      return g;
    },
  };
}
/**
 * A PLATE IN THE x-z PLANE, its outer face at `s * y` and its outline `t` deep: no walls in its pockets and no back, which
 * is all Low shows. Holes are CCW like the outline. High's are cut in its own chunk (`renderKitChassis.ts`, `cutPlate`).
 */
export function plateSolid(outline: readonly BbPt[], holes: Loops, s: 1 | -1, y: number, t: number): THREE.BufferGeometry {
  const { tri, strip, done } = plateFacets();
  const loops = [outline, ...holes.map((h) => [...h].reverse())];
  const v2 = loops.map((L) => L.map(([x, z]) => new THREE.Vector2(x, z)));
  const all = loops.flat();
  for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(v2[0], v2.slice(1))) {
    const [a, b, d] = [all[i], all[j], all[k]];
    const ccw = (b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0]) > 0;
    // (x, z) counterclockwise faces -y
    const [q, w] = ccw === s < 0 ? [b, d] : [d, b];
    tri([a[0], s * y, a[1]], [q[0], s * y, q[1]], [w[0], s * y, w[1]], [0, s, 0]);
  }
  if (t) outline.forEach((p, i) => {
    const q = outline[(i + 1) % outline.length];
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (l > 1e-6) strip(s, p, q, s * y, p, q, s * (y - t), [(q[1] - p[1]) / l, 0, (p[0] - q[0]) / l]);
  });
  return done();
}
const flat: BbPlateCut = (P, H, W, s, y, t) => [plateSolid(P, W ? [...H, W] : H, s, y, t)];
const cuts = (p: BbPlate): BbPt[][] => (p.window ? [...p.pockets, p.window] : p.pockets);

/** all of a robot's side plates */
export function sidePlates(spec: RobotSpec, detail: BbWheelDetail): { s: 1 | -1; p: BbPlate }[] {
  const pod = bbPodPlate(spec, detail);
  return ([1, -1] as const).flatMap((s) => {
    const up = bbUpperPlate(spec, s);
    return [{ s, p: pod }, ...(up ? [{ s, p: up }] : [])];
  });
}
/** AN END: a closed one is a truss right across, an intake's is a frame in front of each wheel. In (y, z) */
export function bbEndPlates(spec: RobotSpec, s: 1 | -1): { outline: BbPt[]; pockets: BbPt[][]; open: boolean }[] {
  const open = bbMouths(spec).some((m) => m.edge === (s > 0 ? 'front' : 'back'));
  const y = spec.width / 2 - BB_POD_OUT - BB_POD_T;
  const [z0, z1] = [BB_SIDE_PLATE_Z[0], BB_DECK_Z - (bbRakes(spec)[s > 0 ? 0 : 1] ? BB_RAKE_Z : 0)];
  const wall = bbBodyLayout(spec).wall;
  return (open ? ([[wall, y], [-y, -wall]] as const) : ([[-y, y]] as const)).filter(([a, b]) => b - a > 0.4).map(([a, b]) => {
    const e = open ? 0.34 : BAND;
    const C = box(a + e, b - e, z0 + e, z1 - e);
    const pockets = b - a > 1.1 ? run(C, a + e, b - e, z0 + e, z1 - e, false, open ? null : false) : [];
    return { outline: box(a, b, z0, z1), pockets, open };
  });
}
/** THE CHASSIS' METAL PLATES: both sides and both ends */
export function plateParts(spec: RobotSpec, detail: BbWheelDetail, cut = flat): THREE.BufferGeometry[] {
  const out = sidePlates(spec, detail).flatMap(({ s, p }) => cut(p.outline, p.pockets, p.window, s, p.y, p.t, p.t === BB_POD_T ? 0.35 : 0.2, p.t === BB_POD_T ? cuts(bbPodPlate(spec, 'low')) : null));
  for (const s of [1, -1] as const)
    bbEndPlates(spec, s).forEach(({ outline, pockets }) => {
      // drawn facing y and turned a quarter: x goes to -y, y to x
      const turn = (P: readonly BbPt[]): BbPt[] => P.map(([v, z]): BbPt => [-v, z]).reverse();
      const H = pockets.map(turn);
      for (const g of cut(turn(outline), H, null, s, spec.length / 2 - BB_END_OUT, BB_POD_T, 0, H)) {
        g.rotateZ(-Math.PI / 2).userData.plate = 0;
        out.push(g);
      }
    });
  return out;
}
/** the printed backing in each sign window, a little wider than the cut */
export function signBacks(spec: RobotSpec, detail: BbWheelDetail): THREE.BufferGeometry[] {
  return sidePlates(spec, detail).flatMap(({ s, p }) => (p.window ? [plateSolid(signWindow(spec, 0.05), [], s, p.y - BB_SIGN_SUNK, 0)] : []));
}
/** the dark middle of each bearing: all of it on Low */
export function hubDots(spec: RobotSpec, detail: BbWheelDetail): THREE.BufferGeometry[] {
  const p = bbPodPlate(spec, 'low');
  const n = detail === 'low' ? 6 : 8;
  return ([1, -1] as const).flatMap((s) => p.bosses.map(([u, v]) => plateSolid(Array.from({ length: n }, (_, i): BbPt => [u + 0.28 * Math.cos((i * 2 * Math.PI) / n), v + 0.28 * Math.sin((i * 2 * Math.PI) / n)]), [], s, p.y + 0.03, 0)));
}

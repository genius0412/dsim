/**
 * THE CLOSED ROBOT BODY, on every tier: opaque sheet panels over the frame, and nothing inside them.
 *
 * Owner, 2026-12-26: "the game looks more like Ai-slop and looks very unprofessional to users if the
 * internals are shown AND they look off ... I would figure out a way to hide the internals with panels."
 * So the drawing models no motor, hub, battery, wiring or feed. What a camera can see into (the intake's
 * throat, a turret's bore, a wheel arch) ends in a plain dark wall.
 *
 *  · LOWER CHASSIS: a side panel a side at the frame line with an arch over each wheel, a panel between the
 *    wheels across an end with no intake, and a fender over them at one that has it. The wheels are in sight
 *    from every side.
 *  · UPPER BODY: `bbUpperBody`'s box, its corners cut to flat facets over an intake (`bbBodyRun`), a top
 *    panel with the turret's bore in it, and a printed line where the two halves meet.
 *
 * The lower chassis is aluminium, the upper body the player's chassis colour, and the line between them and the
 * wheel arches' lips the printed one.
 */
import * as THREE from 'three';
import { INTAKE_RAIL_T } from '../../../config';
import type { RobotSpec } from '../../../types';
import { BB_DECK_Z, bbBodyLift, bbHead, BB_INTAKE_ARM_INSET, BB_TURRET_RING_H, bbUpperBody } from '../config';
import { bbIsTurreted, bbLauncherOf } from '../mechs';
import { turretRadius } from '../mounts';
import { bbBodyRun, bbChassisKeepOuts, bbMarkDeck, bbShapeKey } from '../parts';
import { bbMouths } from '../robot';
import { bbSpecKey } from '../specKey';
import {
  axleXs,
  butterflyTraction,
  driveWheelScale,
  BB_PAN_T,
  BB_PAN_Z,
  BB_PLATE_GAP,
  BB_PLATE_T,
  BB_POD_INSET,
  BB_POD_WHEEL_R,
  BB_SIGN_H,
  BB_SIGN_LAND_HALF,
  BB_SIGN_W,
  BB_WHEEL_PARTS,
  BB_XDRIVE_INSET_X,
  BB_XDRIVE_INSET_Y,
  BB_XDRIVE_REACH,
  type BbWheelDetail,
  cast,
  chamferBoxAt,
  edgeFor,
  framePart,
  plateExtrude,
  solidMat,
  wheelKindOf,
} from './renderRobots';

export type BbPt = [number, number];

// ── flat polygons ────────────────────────────────────────────────────────────────────────────
/** the part of convex `P` where `n·p ≥ c` */
export function clipPoly(P: readonly BbPt[], nx: number, ny: number, c: number): BbPt[] {
  const out: BbPt[] = [];
  P.forEach((p, i) => {
    const q = P[(i + 1) % P.length];
    const a = nx * p[0] + ny * p[1] - c;
    const b = nx * q[0] + ny * q[1] - c;
    if (a >= 0) out.push(p);
    if (a * b < 0) out.push([p[0] + ((q[0] - p[0]) * a) / (a - b), p[1] + ((q[1] - p[1]) * a) / (a - b)]);
  });
  return out;
}
/** ...on the left of `a → b`, at least `d` from it */
export function clipLine(P: readonly BbPt[], a: BbPt, b: BbPt, d: number): BbPt[] {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const nx = (a[1] - b[1]) / l;
  const ny = (b[0] - a[0]) / l;
  return clipPoly(P, nx, ny, nx * a[0] + ny * a[1] + d);
}
/** a polygon's corners rounded to `r` with `seg` chords; a sampled curve's points stay */
export function filletPoly(P: readonly BbPt[], r: number, seg: number): BbPt[] {
  return P.flatMap((p, i): BbPt[] => {
    const a = P[(i + P.length - 1) % P.length];
    const b = P[(i + 1) % P.length];
    const la = Math.hypot(a[0] - p[0], a[1] - p[1]);
    const lb = Math.hypot(b[0] - p[0], b[1] - p[1]);
    const turn = Math.acos(Math.max(-1, Math.min(1, ((p[0] - a[0]) * (b[0] - p[0]) + (p[1] - a[1]) * (b[1] - p[1])) / (la * lb))));
    if (turn < 0.5) return [p];
    const t = Math.min(r * Math.tan(turn / 2), la * 0.45, lb * 0.45);
    return Array.from({ length: seg + 1 }, (_, k): BbPt => {
      const u = k / seg;
      const [x, y, z] = [(1 - u) * (1 - u), 2 * u * (1 - u), u * u];
      return [0, 1].map((q) => x * (p[q] + ((a[q] - p[q]) / la) * t) + y * p[q] + z * (p[q] + ((b[q] - p[q]) / lb) * t)) as BbPt;
    });
  });
}
/** a closed polygon path, `cw` for a hole */
export function polyPath<T extends THREE.Path>(p: T, pts: readonly BbPt[], cw: boolean): T {
  const list = cw ? [...pts].reverse() : pts;
  list.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y)));
  p.closePath();
  return p;
}
/** polygon `P` (CCW) less the box `b` where the box crosses its edge once; `P` itself when it does
 *  not reach it */
function notch(P: BbPt[], b: { x0: number; x1: number; y0: number; y1: number }): BbPt[] {
  let enter: { i: number; p: BbPt } | null = null;
  let leave: { i: number; p: BbPt } | null = null;
  P.forEach((p, i) => {
    const q = P[(i + 1) % P.length];
    let [t0, t1] = [0, 1];
    for (const [k, lo, hi] of [[0, b.x0, b.x1], [1, b.y0, b.y1]] as const) {
      const d = q[k] - p[k];
      if (Math.abs(d) < 1e-9) {
        if (p[k] <= lo || p[k] >= hi) t1 = -1;
        continue;
      }
      const [a, c] = [(lo - p[k]) / d, (hi - p[k]) / d];
      t0 = Math.max(t0, Math.min(a, c));
      t1 = Math.min(t1, Math.max(a, c));
    }
    if (t1 <= t0 + 1e-9) return;
    const at = (t: number): BbPt => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
    if (t0 > 1e-9) enter = { i, p: at(t0) };
    if (t1 < 1 - 1e-9) leave = { i, p: at(t1) };
  });
  if (!enter || !leave) return P;
  const [E, L] = [enter as { i: number; p: BbPt }, leave as { i: number; p: BbPt }];
  const [w, h] = [b.x1 - b.x0, b.y1 - b.y0];
  const per = ([x, y]: BbPt): number => (Math.abs(y - b.y0) < 1e-6 ? (x - b.x0) / w : Math.abs(x - b.x1) < 1e-6 ? 1 + (y - b.y0) / h : Math.abs(y - b.y1) < 1e-6 ? 2 + (b.x1 - x) / w : 3 + (b.y1 - y) / h);
  const corner: BbPt[] = [[b.x0, b.y0], [b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1]];
  const [e, l] = [per(E.p), per(L.p)];
  const out: BbPt[] = [];
  for (let k = L.i + 1; k <= E.i + (E.i <= L.i ? P.length : 0); k++) out.push(P[k % P.length]);
  out.push(E.p);
  const to = l < e ? l : l - 4;
  for (let k = Math.ceil(e - 1e-6) - 1; k > to; k--) out.push(corner[((k % 4) + 4) % 4]);
  out.push(L.p);
  return out;
}

// ── solids ───────────────────────────────────────────────────────────────────────────────────
/** a box with its eight corners placed by `at` (each sign ±1): a leaning or tapered slab */
export function hexa(at: (sx: number, sy: number, sz: number) => [number, number, number]): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(2, 2, 2).toNonIndexed();
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) p.setXYZ(i, ...at(p.getX(i), p.getY(i), p.getZ(i)));
  g.computeVertexNormals();
  return g;
}
/** triangles as they are listed, flat shaded */
export function facets(tris: readonly (readonly [number, number, number])[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(tris.flat(), 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(tris.length * 2), 2));
  g.computeVertexNormals();
  return g;
}
type P3 = readonly [number, number, number];
const quad = (a: P3, b: P3, c: P3, d: P3): P3[] => [a, b, c, a, c, d];
/** a panel cut from `P`, `t` thick, its outer face on `at` across the axis `n` points along */
function panel(P: readonly BbPt[], n: 'x' | 'y', s: 1 | -1, at: number, t: number, c: number, holes: readonly BbPt[][] = []): THREE.BufferGeometry {
  const shape = polyPath(new THREE.Shape(), P, false);
  for (const h of holes) shape.holes.push(polyPath(new THREE.Path(), h, true));
  // the slab's own z runs into the robot from the face, or out to it
  const g = plateExtrude(shape, t, c, 4);
  if (n === 'y') return g.rotateX(Math.PI / 2).translate(0, s > 0 ? at : at + t, 0); // y in [at - t, at] or [at, at + t]
  // (u, v, depth) to (y, z, x)
  g.applyMatrix4(new THREE.Matrix4().set(0, 0, 1, s > 0 ? at - t : at, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1));
  return g;
}

// ── the layout ───────────────────────────────────────────────────────────────────────────────
/** the lower panels' heights: clear of the tile, up to the low deck (in) */
export const BB_SIDE_PLATE_Z: readonly [number, number] = [0.5, BB_DECK_Z];
/** THE FENDER at an intake end: over the wheels the deck stops this far short of the frame line and
 *  falls from there to this far below it (in). The wheel clears it by 0.2. */
export const BB_RAKE_X = 2.2;
export const BB_RAKE_Z = 1.6;
const GUARD_T = 0.2;
/** the panels' thickness, the top panel's, and how high the front facets start over an intake (in) */
export const BB_BODY_T = 0.16;
export const BB_BODY_TOP_T = 0.2;
/** the folded shoulder between the sides and the top panel, as high as it is deep: the edge that catches the light */
export const BB_SHOULDER = 0.42;
export const BB_BODY_TOE = 4.9;
/** the printed line where the body meets the chassis: its height, and how far it stands in */
export const BB_SPLIT_H = 0.2;
const SPLIT_IN = 0.05;
/** the arch's gap round the wheel, and its printed lip's thickness and depth */
const ARCH_GAP = 0.2;
const ARCH_LIP = 0.13;
const ARCH_DEEP = 0.5;
/** how deep a turret's bore is drawn (less on a low body, whose intake wheels turn just under it) */
const WELL = 0.3;

export const bodyKey = (spec: RobotSpec): string => (spec.imported ? bbSpecKey(spec) : bbShapeKey(spec));

export interface BbBodyLayout {
  /** the upper body, or `null` on a replay's flat robot */
  box: { x0: number; x1: number; y0: number; y1: number; z1: number } | null;
  /** how far back from the front and the rear edge the facets' tops are */
  run: [number, number];
  /** the wheel wells' inner walls, off the middle */
  wall: number;
  tube: { x0: number; x1: number; y0: number; y1: number } | null;
  /** a launcher's ring: its middle, its radius and its bore */
  discs: { x: number; y: number; r: number; bore: number }[];
}
const LAYOUTS = new Map<string, BbBodyLayout>();
/** WHERE THE PANELS GO, in pure numbers. Cached per build. */
export function bbBodyLayout(spec: RobotSpec): BbBodyLayout {
  const key = bodyKey(spec);
  const hit = LAYOUTS.get(key);
  if (hit) return hit;
  const hw = spec.width / 2;
  const U = spec.imported ? null : bbUpperBody(spec);
  const keep = spec.imported ? [] : bbChassisKeepOuts(spec);
  const zTop = U ? U.z1 : BB_DECK_Z;
  const dt = spec.drivetrain;
  const wall = Math.max(0.6, dt === 'swerve' ? hw - 2 * BB_POD_INSET - 0.1 : dt === 'xdrive' ? hw - BB_XDRIVE_INSET_Y - BB_XDRIVE_REACH - 0.1 : hw - BB_PLATE_T * 2 - BB_PLATE_GAP);
  // the Box Tube's tower, all its boxes that pass through the body as one
  const tb = keep.filter((k) => k.what === 'tube' && k.z0 < zTop);
  const tube = tb.length
    ? { x0: Math.min(...tb.map((k) => k.cx - k.hx!)) - 0.12, x1: Math.max(...tb.map((k) => k.cx + k.hx!)) + 0.12, y0: Math.min(...tb.map((k) => k.cy - k.hy!)) - 0.12, y1: Math.max(...tb.map((k) => k.cy + k.hy!)) + 0.12 }
    : null;
  const ring = turretRadius(spec);
  const lay: BbBodyLayout = {
    box: U && { x0: U.x0, x1: U.x1, y0: U.y0, y1: U.y1, z1: U.z1 },
    run: U ? bbBodyRun(spec) : [0, 0],
    wall,
    tube: U && tube,
    discs: keep.filter((k) => k.what === 'turretRing').map((k, i) => ({ x: k.cx, y: k.cy, r: k.r!, bore: Math.min(bbHead(i > 0 ? 1 : 0).elemR + 0.25, Math.max(0.2, ring - 0.45)) })),
  };
  if (LAYOUTS.size > 96) LAYOUTS.clear();
  LAYOUTS.set(key, lay);
  return lay;
}

/** WHICH ENDS HAVE FENDERS, `[front, rear]`: an intake end of a chassis with a wheel channel, unless a
 *  mechanism stands on either corner. */
export function bbRakes(spec: RobotSpec): [boolean, boolean] {
  if (spec.imported || spec.drivetrain === 'swerve' || spec.drivetrain === 'xdrive') return [false, false];
  const keep = bbChassisKeepOuts(spec).filter((k) => k.z0 < BB_DECK_Z + 0.05);
  const x0 = spec.length / 2 - BB_RAKE_X - 0.1;
  const y0 = bbBodyLayout(spec).wall;
  return (['front', 'back'] as const).map(
    (edge, i) =>
      bbMouths(spec).some((m) => m.edge === edge) &&
      !keep.some((k) => (i ? -k.cx : k.cx) + (k.r ?? k.hx!) > x0 && Math.abs(k.cy) + (k.r ?? k.hy!) > y0),
  ) as [boolean, boolean];
}

/** a body too short for a full plate and its wheels, that only the sandbox builds: under 10 in, or under 12 with a height
 *  or a wheel no match allows */
const small = (spec: RobotSpec): boolean => spec.length < (spec.sandbox?.wheelMm || (spec.heightIn ?? 18) < 14 ? 11.95 : 9.95);
/** WHERE THE ROBOT SIGN IS. `high`: clear of the wheels, on the upper body where both its sides are flat and big
 *  enough; else it is between the wheels. `k` is its size: a full one (R401) on every robot a match
 *  allows, smaller on a sandbox body too short to carry one without hiding its wheels. */
export function bbSignPlace(spec: RobotSpec): { x: number; y: number; z: number; high: boolean; k: number } {
  const { box: B, run: [f, r], tube } = bbBodyLayout(spec);
  // (between the wheels: what leaves 1.4 in of each arch beside it)
  const low = { x: 0, y: spec.width / 2, z: 2.35, high: false, k: small(spec) ? Math.min(1, (spec.length / 2 - 2.2) / (BB_SIGN_W / 2)) : 1 };
  // (or, where a short one's wheels are small, over them)
  const over = 2 * driveWheelScale(spec) * BB_WHEEL_PARTS.mecanum.r + ARCH_GAP + 0.15;
  const k0 = Math.min(0.6, (BB_DECK_Z - 0.1 - over) / BB_SIGN_H);
  if (small(spec) && k0 >= 0.24) Object.assign(low, { z: (BB_DECK_Z - 0.1 + over) / 2, high: true, k: k0 });
  if (!B || bbMouths(spec).some((m) => m.edge === 'left' || m.edge === 'right')) return low;
  const [v0, v1] = [BB_DECK_Z + BB_SPLIT_H, B.z1 - BB_SHOULDER];
  for (const k of small(spec) ? [1, 0.85, 0.7, 0.58, 0.46, 0.38, 0.3, 0.24] : [1]) {
    const [w, h] = [k * BB_SIGN_W, k * BB_SIGN_H];
    if (v1 - v0 < h + 0.28 * k) continue;
    // as near the middle as it fits: a short robot's front facets leave it more room further down
    const [z0, z9] = [v0 + h / 2 + 0.1, (v0 + v1) / 2];
    for (let z = z9; z > z0 - 0.1; z = z > z0 ? Math.max(z0, z - 0.1) : -1) {
      // between the facets at the sign's own top corners
      const u = Math.max(0, (z + h / 2 + 0.05 - BB_BODY_TOE) / (v1 - BB_BODY_TOE));
      let [x0, x1] = [B.x0 + r * u + 0.1, B.x1 - f * u - 0.1];
      if (tube && (tube.y1 > B.y1 - 0.3 || tube.y0 < B.y0 + 0.3)) {
        if (tube.x0 + tube.x1 < x0 + x1) x0 = Math.max(x0, tube.x1 + 0.25);
        else x1 = Math.min(x1, tube.x0 - 0.25);
      }
      if (x1 - x0 < w) continue;
      return { x: Math.max(x0 + w / 2, Math.min(x1 - w / 2, (B.x0 + B.x1) / 2)), y: Math.min(B.y1, -B.y0), z, high: true, k };
    }
  }
  return low;
}

/** how low an end's lip comes over the wheels: lower on a fender, and over a swerve's smaller wheels */
export const bbEndLip = (spec: RobotSpec, rake: boolean): number => (rake ? BB_DECK_Z - BB_RAKE_Z - 0.75 : BB_DECK_Z - (spec.drivetrain === 'swerve' ? 1.85 : 1.3));

export interface BbArch {
  /** the opening, clockwise from its foot nearest the rear: up, over and down again */
  over: BbPt[];
}
/** THE WHEEL ARCHES of one side panel, open at the bottom: round each wheel, cut back to leave an end
 *  post, the sign's own panel and the fender's edge. `n` steps over the top. */
export function bbArches(spec: RobotSpec, n: number): BbArch[] {
  const hl = spec.length / 2;
  const [z0, z1] = BB_SIDE_PLATE_Z;
  const dt = spec.drivetrain;
  const k = driveWheelScale(spec);
  const at: { x: number; r: number }[] =
    dt === 'swerve' ? [1, -1].map((s) => ({ x: s * (hl - BB_POD_INSET), r: k * (BB_POD_WHEEL_R + 0.1) }))
    : dt === 'xdrive' ? [1, -1].map((s) => ({ x: s * (hl - BB_XDRIVE_INSET_X), r: k * BB_WHEEL_PARTS.omni.r }))
    : axleXs(spec).map((x) => ({ x, r: k * BB_WHEEL_PARTS[wheelKindOf(dt)].r }));
  const sign = bbSignPlace(spec);
  const low = !sign.high;
  const land = sign.k * (BB_SIGN_W / 2) + BB_SIGN_LAND_HALF - BB_SIGN_W / 2;
  // a butterfly's inboard set, which is drawn up off the tiles
  if (dt === 'butterfly') for (const s of [1, -1]) {
    const t = butterflyTraction(spec, s);
    if (t) at.push({ x: t.x, r: BB_WHEEL_PARTS[t.kind].r });
  }
  const rakes = bbRakes(spec);
  // from the front back; two that meet, or leave only a sliver of panel between them, are one opening
  const groups: { x: number; r: number }[][] = [];
  // (the sign's own panel covers what is inboard, and parts the front ones from the rear)
  for (const w of at.filter((q, i) => !low || (Math.abs(q.x) >= 1 && i < 4 && (dt !== 'butterfly' || i < 2))).sort((p, q) => q.x - p.x)) {
    const last = groups.at(-1)?.at(-1);
    if (last && !(low && last.x * w.x < 0) && last.x - last.r - (w.x + w.r) < 2 * ARCH_GAP + 0.5) groups.at(-1)!.push(w);
    else groups.push([w]);
  }
  return groups.flatMap((G) => {
    let P: BbPt[] = G.flatMap((w, j): BbPt[] => {
      const R = w.r + ARCH_GAP;
      const [front, back] = [G[j - 1], G[j + 1]];
      const inside = (p: BbPt, q: typeof w | undefined): boolean => !!q && Math.hypot(p[0] - q.x, p[1] - q.r) < q.r + ARCH_GAP;
      const arc = Array.from({ length: n + 1 }, (_, i): BbPt => [w.x + R * Math.cos((Math.PI * i) / n), w.r + R * Math.sin((Math.PI * i) / n)]).filter((p) => !inside(p, front) && !inside(p, back));
      // where it runs into the next one's
      const d = back ? w.x - back.x : 0;
      const R2 = back ? back.r + ARCH_GAP : 0;
      const u = back ? Math.atan2(back.r - w.r, -d) : 0;
      const c = back ? Math.hypot(d, back.r - w.r) : 0;
      const cos = back ? (R * R + c * c - R2 * R2) / (2 * R * c) : 2;
      const q = u - Math.acos(Math.min(1, cos));
      return [...(front ? [] : [[w.x + R, z0 - 2] as BbPt]), ...arc, ...(cos < 1 ? [[w.x + R * Math.cos(q), w.r + R * Math.sin(q)] as BbPt] : []), ...(back ? [] : [[w.x - R, z0 - 2] as BbPt])];
    });
    P = clipPoly(P, 0, 1, z0);
    P = clipPoly(P, 0, -1, -(z1 - 0.3));
    const ends = ([1, -1] as const).filter((s) => G.some((w) => s * w.x > 1 && s * w.x > hl - 4.5));
    for (const s of ends) {
      P = clipPoly(P, -s, 0, -(hl - 0.42));
      if (low) P = clipPoly(P, s, 0, land);
      if (rakes[s > 0 ? 0 : 1]) {
        const a: BbPt = [s * (hl - BB_RAKE_X), z1];
        const b: BbPt = [s * hl, z1 - BB_RAKE_Z];
        P = s > 0 ? clipLine(P, b, a, 0.42) : clipLine(P, a, b, 0.42);
      }
    }
    if (P.length < 4 || Math.max(...P.map((p) => p[0])) - Math.min(...P.map((p) => p[0])) < 0.8) return [];
    // CCW from here on; start it at the foot on the front side
    const i = P.reduce((b, p, j) => (p[1] < z0 + 1e-6 && (P[b][1] > z0 + 1e-6 || p[0] > P[b][0]) ? j : b), 0);
    const over = [...P.slice(i), ...P.slice(0, i)];
    // next to an end there is no post down to the floor in front of the wheel: the panel stops at the lip
    for (const s of ends) {
      const lip = bbEndLip(spec, rakes[s > 0 ? 0 : 1]);
      if (hl - Math.abs(over[s > 0 ? 0 : over.length - 1][0]) > 1) continue;
      if (s < 0) over.reverse();
      const j = over.findIndex((p) => p[1] > lip + 0.05);
      const [a, b] = [over[j - 1], over[j]];
      if (j > 0) over.splice(0, j, [a[0] + ((b[0] - a[0]) * (lip - a[1])) / (b[1] - a[1]), lip]);
      if (s < 0) over.reverse();
    }
    return [{ over }];
  }).sort((a, b) => a.over[0][0] - b.over[0][0]);
}

/** ONE LOWER SIDE PANEL's outline, CCW, in (x, z) */
export function bbSidePanel(spec: RobotSpec, detail: BbWheelDetail): { outline: BbPt[]; arches: BbArch[] } {
  const hl = spec.length / 2;
  const [z0, z1] = BB_SIDE_PLATE_Z;
  const arches = bbArches(spec, detail === 'low' ? 5 : 14);
  const [f, r] = bbRakes(spec);
  const seg = detail === 'low' ? 1 : 4;
  const top: BbPt[] = [
    ...(f ? ([[hl, z1 - BB_RAKE_Z], [hl - BB_RAKE_X, z1]] as BbPt[]) : ([[hl, z1]] as BbPt[])),
    ...(r ? ([[BB_RAKE_X - hl, z1], [-hl, z1 - BB_RAKE_Z]] as BbPt[]) : ([[-hl, z1]] as BbPt[])),
  ];
  const foot = (p: BbPt | undefined): number => (p && p[1] > z0 + 0.01 ? p[1] : z0);
  const outline: BbPt[] = [[-hl, foot(arches[0]?.over.at(-1))]];
  // along the bottom, up over each arch and down again
  for (const a of arches) outline.push(...[...a.over].reverse());
  outline.push([hl, foot(arches.at(-1)?.over[0])]);
  const round = filletPoly([[-hl, z0], [hl, z0], ...top], 0.3, seg).filter((p) => p[1] > z0 + 0.31);
  return { outline: [...outline, ...round], arches };
}

export interface BbTopPlate {
  z: number;
  t: number;
  outline: BbPt[];
  /** a turret's bore, and nothing else */
  bores: BbPt[][];
}
/** the upper body's plan `d` in from its faces, CCW from the rear right: its corners cut back by the facets */
function bodyPlan({ box, run: [f, r] }: BbBodyLayout, d: number): BbPt[] {
  const B = box!;
  return ([[B.x0, B.y0, r], [B.x1, B.y0, f], [B.x1, B.y1, f], [B.x0, B.y1, r]] as const).flatMap(([x, y, c]): BbPt[] => {
    const [sx, sy] = [x > 0 ? 1 : -1, y > 0 ? 1 : -1];
    if (c < 0.01) return [[x - sx * d, y - sy * d]];
    const k = c + d * (Math.SQRT2 - 1);
    const [a, b]: BbPt[] = [[x - sx * d, y - sy * k], [x - sx * k, y - sy * d]];
    return sx * sy > 0 ? [a, b] : [b, a];
  });
}
const TOP_PLATES = new Map<string, BbTopPlate>();
/**
 * THE TOP PANEL the launcher stands on: solid but for a turret's bore. Its corners are cut back to where the
 * body's facets end, a ring at an edge carries its own lobe of it, and a Box Tube stands in a notch. On a
 * replay's flat robot it is the low deck. EXPORTED for the RENDER lane.
 */
export function bbTopPlate(spec: RobotSpec, detail: BbWheelDetail): BbTopPlate {
  const key = `${detail}|${bodyKey(spec)}`;
  const hit = TOP_PLATES.get(key);
  if (hit) return hit;
  const lay = bbBodyLayout(spec);
  const B = lay.box;
  const q = detail === 'low' ? 3 : 9;
  const disc = (d: { x: number; y: number }, r: number): BbPt[] => Array.from({ length: q * 4 }, (_, i): BbPt => [d.x + r * Math.cos((i / q / 2) * Math.PI), d.y + r * Math.sin((i / q / 2) * Math.PI)]);
  let outline: BbPt[];
  if (B) {
    const R = bodyPlan(lay, BB_SHOULDER);
    outline = R;
    if (lay.discs.length) {
      const inR = (p: BbPt): boolean => R.every((a, i) => {
        const b = R[(i + 1) % R.length];
        return (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) >= -1e-6;
      });
      // the points are put in order round a middle that is inside both: a turret on a short edge has its
      // own centre outside the plate, and the plate drawn round that crossed itself
      const c: BbPt = [0, 1].map((k) => {
        const [lo, hi] = k ? [B.y0, B.y1] : [B.x0, B.x1];
        return Math.max(lo + 0.3, Math.min(hi - 0.3, lay.discs.reduce((s, d) => s + (k ? d.y : d.x), 0) / lay.discs.length));
      }) as BbPt;
      const lobes = lay.discs.flatMap((d) => disc(d, d.r)).filter((p) => !inR(p));
      if (lobes.length) {
        const cross: BbPt[] = lay.discs.flatMap((d) =>
          R.flatMap((a, i) => {
            const b = R[(i + 1) % R.length];
            const [ux, uy] = [b[0] - a[0], b[1] - a[1]];
            const [fx, fy] = [a[0] - d.x, a[1] - d.y];
            const [qa, qb, qc] = [ux * ux + uy * uy, fx * ux + fy * uy, fx * fx + fy * fy - d.r * d.r];
            const D = qb * qb - qa * qc;
            return D <= 0 ? [] : [-1, 1].map((s) => (-qb + s * Math.sqrt(D)) / qa).filter((t) => t > 0 && t < 1).map((t): BbPt => [a[0] + ux * t, a[1] + uy * t]);
          }),
        );
        outline = [...R.filter((p) => lay.discs.every((d) => Math.hypot(p[0] - d.x, p[1] - d.y) > d.r + 1e-6)), ...lobes, ...cross]
          .filter((p) => lay.discs.every((d) => Math.hypot(p[0] - d.x, p[1] - d.y) > d.r - 1e-6))
          .sort((a, b) => Math.atan2(a[1] - c[1], a[0] - c[0]) - Math.atan2(b[1] - c[1], b[0] - c[0]));
      }
    }
  } else {
    const hw = spec.width / 2;
    const [y, hl] = [guardBand(spec)[0], spec.length / 2];
    const [x0, x1] = capSpan(spec);
    outline = [
      ...(x1 < hl ? ([[x1, -hw], [x1, -y], [hl, -y], [hl, y], [x1, y], [x1, hw]] as BbPt[]) : ([[hl, -hw], [hl, hw]] as BbPt[])),
      ...(x0 > -hl ? ([[x0, hw], [x0, y], [-hl, y], [-hl, -y], [x0, -y], [x0, -hw]] as BbPt[]) : ([[-hl, hw], [-hl, -hw]] as BbPt[])),
    ];
  }
  if (lay.tube) outline = notch(outline, lay.tube);
  // a fixed shooter stands on a closed plinth
  const bores = bbIsTurreted(bbLauncherOf(spec, 0)) ? lay.discs.map((d) => disc(d, d.bore)) : [];
  const plate: BbTopPlate = { z: B ? B.z1 : BB_DECK_Z, t: BB_BODY_TOP_T, outline, bores };
  if (TOP_PLATES.size > 96) TOP_PLATES.clear();
  TOP_PLATES.set(key, plate);
  return plate;
}

/** a fender's band over the wheel: from the well's inner wall to the intake arm's inner face */
function guardBand(spec: RobotSpec): [number, number] {
  return [bbBodyLayout(spec).wall, spec.width / 2 - BB_INTAKE_ARM_INSET - INTAKE_RAIL_T - 0.06];
}
/** where the decks over the wheel wells end, `[x0, x1]` */
function capSpan(spec: RobotSpec): [number, number] {
  const [f, r] = bbRakes(spec);
  return [-spec.length / 2 + (r ? BB_RAKE_X : 0), spec.length / 2 - (f ? BB_RAKE_X : 0)];
}

/** THE LOWER CHASSIS: side panels, end panels, the low deck and the fenders */
function chassisParts(spec: RobotSpec, detail: BbWheelDetail): THREE.BufferGeometry[] {
  const [hl, hw] = [spec.length / 2, spec.width / 2];
  const lay = bbBodyLayout(spec);
  const [z0, z1] = BB_SIDE_PLATE_Z;
  const c = edgeFor(detail, 0.035);
  const { outline } = bbSidePanel(spec, detail);
  const out = ([1, -1] as const).map((s) => panel(outline, 'y', s, s * hw, BB_PLATE_T, c));
  const rakes = bbRakes(spec);
  const mouths = bbMouths(spec);
  const y = hw - BB_PLATE_T;
  const [x0, x1] = capSpan(spec);
  const [g0, g1] = guardBand(spec);
  for (const s of [1, -1] as const) {
    const end = s > 0 ? 'front' : 'back';
    const open = mouths.some((m) => m.edge === end);
    const top = rakes[s > 0 ? 0 : 1] ? z1 - BB_RAKE_Z : z1;
    // the wheels are in sight from behind and in front: a lip over each, and a closed end's middle between
    const lip = bbEndLip(spec, rakes[s > 0 ? 0 : 1]);
    const w = lay.wall + 0.05;
    const seg = detail === 'low' ? 1 : 5;
    const P: BbPt[] = open ? [] : filletPoly([[-y, lip], [-w, lip], [-w, z0], [w, z0], [w, lip], [y, lip], [y, top], [-y, top]], 0.45, seg);
    if (!open) out.push(panel(P, 'x', s, s * hl, BB_PLATE_T, c));
    else if (y - lay.wall > 0.1) for (const sy of [1, -1]) out.push(panel(sy > 0 ? [[lay.wall, lip], [y, lip], [y, top], [lay.wall, top]] : [[-y, lip], [-lay.wall, lip], [-lay.wall, top], [-y, top]], 'x', s, s * hl, BB_PLATE_T, c));
    if (rakes[s > 0 ? 0 : 1])
      for (const sy of [1, -1] as const)
        out.push(hexa((x, v, z) => {
          const low = s * x > 0;
          return [s * (low ? hl : hl - BB_RAKE_X), sy * (sy * v > 0 ? g1 : g0 + 0.04), BB_DECK_Z - (low ? BB_RAKE_Z : 0) - (z > 0 ? 0 : GUARD_T)];
        }));
    // the low deck across a closed end, in to under the upper body
    if (lay.box && !open) {
      const [e0, e1] = [(s > 0 ? lay.box.x1 : -lay.box.x0) - 0.6, hl - BB_PLATE_T];
      out.push(chamferBoxAt(e1 - e0, 2 * lay.wall, 0.2, (s * (e0 + e1)) / 2, 0, BB_DECK_Z - 0.1, 0));
    }
  }
  if (lay.box) for (const sy of [1, -1] as const) out.push(chamferBoxAt(x1 - x0 - (x1 < hl ? 0 : BB_PLATE_T) - (x0 > -hl ? 0 : BB_PLATE_T), y - lay.wall, 0.2, (x0 + x1) / 2 + ((x0 > -hl ? 0 : BB_PLATE_T) - (x1 < hl ? 0 : BB_PLATE_T)) / 2, (sy * (y + lay.wall)) / 2, BB_DECK_Z - 0.1, 0));
  return out;
}

/** a flank mouth's opening in the body's side, `[half its length, its top]` */
export function bbSideThroat(spec: RobotSpec): [number, number] | null {
  const B = bbBodyLayout(spec).box;
  return B && [Math.min((B.x1 - B.x0) / 2 - 0.7, 5.2), Math.min(8.4, B.z1 - BB_BODY_TOP_T - 0.35)];
}

/** what lifts a launcher off the low deck on a robot too short to have an upper body (only the sandbox's: under
 *  0.75 in of it, `bbUpperBody`): a step under each ring and foot */
function riserParts(spec: RobotSpec, detail: BbWheelDetail): THREE.BufferGeometry[] {
  const t = bbBodyLift(spec);
  if (t < 0.02) return [];
  const bores = bbTopPlate(spec, detail).bores;
  return bbChassisKeepOuts(spec).filter((k) => k.z0 < BB_DECK_Z + t + 0.05 && k.what !== 'turretHead' && /turret|dumper/i.test(k.what)).map((k) => {
    const n = detail === 'low' ? 16 : 40;
    const [hx, hy] = [1.6, 0.35];
    const outline: BbPt[] = k.r !== undefined
      ? Array.from({ length: n }, (_, i): BbPt => [k.cx + k.r! * Math.cos((2 * Math.PI * i) / n), k.cy + k.r! * Math.sin((2 * Math.PI * i) / n)])
      : [[-hx, -hy], [hx, -hy], [hx, hy], [-hx, hy]].map(([x, y]): BbPt => [k.cx + x, k.cy + y]);
    return topPlateGeo({ outline, bores: k.r === undefined ? [] : bores.filter((b) => Math.hypot(...[0, 1].map((a) => b.reduce((q, p) => q + p[a], 0) / b.length - (a ? k.cy : k.cx))) < 0.5), z: BB_DECK_Z + t, t: t + 0.02 }, 0).translate(0, 0, BB_DECK_Z - 0.02);
  });
}
/** THE UPPER BODY's panels, but the top one and what `markParts` draws */
function bodyParts(spec: RobotSpec, detail: BbWheelDetail): THREE.BufferGeometry[] {
  const lay = bbBodyLayout(spec);
  const B = lay.box;
  if (!B) return riserParts(spec, detail);
  const [f, r] = lay.run;
  const zb = BB_DECK_Z + BB_SPLIT_H;
  const zt = B.z1 - BB_SHOULDER;
  const c = edgeFor(detail, 0.03);
  const out: THREE.BufferGeometry[] = [];
  const t = lay.tube;
  const mouths = bbMouths(spec);
  for (const s of [1, -1] as const) {
    const y = s > 0 ? B.y1 : B.y0;
    const P: BbPt[] = [[B.x0, zb], [B.x1, zb], ...(f ? ([[B.x1, BB_BODY_TOE], [B.x1 - f, zt]] as BbPt[]) : ([[B.x1, zt]] as BbPt[])), ...(r ? ([[B.x0 + r, zt], [B.x0, BB_BODY_TOE]] as BbPt[]) : ([[B.x0, zt]] as BbPt[]))];
    const th = mouths.some((m) => m.edge === (s > 0 ? 'left' : 'right')) ? bbSideThroat(spec)! : null;
    const cx = (B.x0 + B.x1) / 2;
    // a flank mouth's throat is a doorway: the panel goes round it
    const door: BbPt[] = th ? [[B.x0, zb], [cx - th[0], zb], [cx - th[0], th[1]], [cx + th[0], th[1]], [cx + th[0], zb], ...P.slice(1)] : P;
    const cut = !!t && (s > 0 ? t.y1 > B.y1 - BB_BODY_T : t.y0 < B.y0 + BB_BODY_T);
    for (const Q of th ? [door] : cut ? beside(P, t.x0, t.x1) : [P]) out.push(panel(Q, 'y', s, y, BB_BODY_T, c));
  }
  for (const s of [1, -1] as const) {
    const x = s > 0 ? B.x1 : B.x0;
    const k = s > 0 ? f : r;
    const e = BB_BODY_T;
    // (between the side panels, whose facet's edge it meets a panel's thickness up)
    const toe = BB_BODY_TOE + (k ? (e / k) * (zt - BB_BODY_TOE) : 0);
    const P: BbPt[] = k ? [[B.y0 + e, zb], [B.y1 - e, zb], [B.y1 - e, toe], [B.y1 - k, zt], [B.y0 + k, zt], [B.y0 + e, toe]] : [[B.y0 + e, zb], [B.y1 - e, zb], [B.y1 - e, zt], [B.y0 + e, zt]];
    for (const Q of slot(lay, s, P)) out.push(panel(Q, 'x', s, x, BB_BODY_T, c));
  }
  return out;
}

/** the shoulder round the top panel, less the Box Tube's slot */
function shoulderParts(spec: RobotSpec): THREE.BufferGeometry[] {
  const lay = bbBodyLayout(spec);
  if (!lay.box) return [];
  const [P, Q] = [bodyPlan(lay, 0), bodyPlan(lay, BB_SHOULDER - 0.05)];
  const [z0, z1] = [lay.box.z1 - BB_SHOULDER, lay.box.z1 - 0.03];
  const t = lay.tube;
  return P.flatMap((a, i): THREE.BufferGeometry[] => {
    const j = (i + 1) % P.length;
    const [b, c, d] = [P[j], Q[j], Q[i]];
    // along x or y, or a cut corner
    const cut = Math.abs(a[0] - b[0]) > 1e-6 && Math.abs(a[1] - b[1]) > 1e-6;
    const k = Math.abs(a[1] - b[1]) < 1e-6 ? 0 : 1;
    const strip = (u: number, v: number): THREE.BufferGeometry => {
      const at = (p: BbPt, q: BbPt, w: number): BbPt => [p[0] + (q[0] - p[0]) * w, p[1] + (q[1] - p[1]) * w];
      const [A, B, C, D] = [at(a, b, u), at(a, b, v), at(d, c, v), at(d, c, u)];
      return facets(quad([...A, z0], [...B, z0], [...C, z1], [...D, z1]));
    };
    const slot = !t || cut ? null : k ? [t.y0, t.y1, t.x0, t.x1] : [t.x0, t.x1, t.y0, t.y1];
    if (!slot || slot[2] > Math.max(a[1 - k]!, d[1 - k]!) || slot[3] < Math.min(a[1 - k]!, d[1 - k]!)) return [strip(0, 1)];
    const l = b[k] - a[k];
    const [g0, g1] = [(slot[0] - a[k]) / l, (slot[1] - a[k]) / l].sort((p, q) => p - q);
    return [...(g0 > 0.02 ? [strip(0, Math.min(1, g0))] : []), ...(g1 < 0.98 ? [strip(Math.max(0, g1), 1)] : [])];
  });
}

/** THE BODY'S GRAPHIC, in the robot's accent (its alliance's colour when the player picked none): the shoulder all
 *  round, and at each end one shape that breaks up its big flat face: an intake end's two cut corners, and a
 *  raised panel that hangs from the shoulder at a plain one */
function markParts(spec: RobotSpec, detail: BbWheelDetail): THREE.BufferGeometry[] {
  const lay = bbBodyLayout(spec);
  const B = lay.box;
  if (!B) return [];
  const out = shoulderParts(spec);
  const [zb, zt] = [BB_DECK_Z + BB_SPLIT_H + 0.3, B.z1 - BB_SHOULDER];
  for (const s of [1, -1] as const) {
    const x = s > 0 ? B.x1 : B.x0;
    const k = lay.run[s > 0 ? 0 : 1];
    if (k)
      for (const sy of [1, -1] as const) {
        const yy = sy > 0 ? B.y1 : B.y0;
        const tri: P3[] = [[x, yy, BB_BODY_TOE], [x - s * k, yy, zt], [x, yy - sy * k, zt]];
        out.push(facets(s * sy > 0 ? tri : [tri[0], tri[2], tri[1]]));
      }
    else if (zt - zb > 0.4) {
      const m = (B.y0 + B.y1) / 2;
      const [w0, w1] = [0.4, 0.8].map((q) => q * ((B.y1 - B.y0) / 2 - 0.8));
      for (const Q of slot(lay, s, [[m - w0, zb], [m + w0, zb], [m + w1, zt], [m - w1, zt]])) out.push(panel(Q, 'x', s, x + s * 0.06, 0.055, edgeFor(detail, 0.02)));
    }
  }
  return out;
}
/** a front or rear face's outline less the Box Tube's slot down through it: one piece, or the two beside it */
const slot = ({ box, tube: t }: BbBodyLayout, s: 1 | -1, P: BbPt[]): BbPt[][] => (t && (s > 0 ? t.x1 > box!.x1 - BB_BODY_T : t.x0 < box!.x0 + BB_BODY_T) ? beside(P, t.y0, t.y1) : [P]);
/** what is left of the outline `P` either side of `a` to `b` */
const beside = (P: BbPt[], a: number, b: number): BbPt[][] => [clipPoly(P, -1, 0, -a), clipPoly(P, 1, 0, b)].filter((Q) => Q.length > 2 && Math.max(...Q.map((p) => p[0])) - Math.min(...Q.map((p) => p[0])) > 0.05);

/** THE PRINTED TRIM: the line between the two halves, and a lip round each wheel arch */
function trimParts(spec: RobotSpec, detail: BbWheelDetail): THREE.BufferGeometry[] {
  const lay = bbBodyLayout(spec);
  const B = lay.box;
  const hw = spec.width / 2;
  const out: THREE.BufferGeometry[] = [];
  if (B) {
    const [x0, x1, y0, y1] = [B.x0 + SPLIT_IN, B.x1 - SPLIT_IN, B.y0 + SPLIT_IN, B.y1 - SPLIT_IN];
    const [z0, z1] = [BB_DECK_Z, BB_DECK_Z + BB_SPLIT_H];
    const t = lay.tube;
    const wall = (a: BbPt, b: BbPt): void => void out.push(facets(quad([a[0], a[1], z0], [b[0], b[1], z0], [b[0], b[1], z1], [a[0], a[1], z1])));
    /** along one side, less the tube's slot and a throat's */
    const run = (a: BbPt, b: BbPt, k: 0 | 1, gaps: readonly (readonly [number, number])[]): void => {
      const s = Math.sign(b[k] - a[k]);
      let at = a[k];
      const pt = (v: number): BbPt => (k ? [a[0], v] : [v, a[1]]);
      for (const [g0, g1] of [...gaps].sort((p, q) => s * (p[0] - q[0]))) {
        const [n, m] = s > 0 ? [g0, g1] : [g1, g0];
        if (s * (n - at) > 0.05) wall(pt(at), pt(n));
        at = s * (m - at) > 0 ? m : at;
      }
      if (s * (b[k] - at) > 0.05) wall(pt(at), pt(b[k]));
    };
    const cx = (B.x0 + B.x1) / 2;
    const th = bbSideThroat(spec)!;
    const door = (e: 'left' | 'right'): [number, number][] => (bbMouths(spec).some((m) => m.edge === e) ? [[cx - th[0], cx + th[0]]] : []);
    run([x0, y0], [x1, y0], 0, [...door('right'), ...(t && t.y0 < B.y0 + 0.2 ? [[t.x0, t.x1] as const] : [])]);
    run([x1, y0], [x1, y1], 1, t && t.x1 > B.x1 - 0.2 ? [[t.y0, t.y1]] : []);
    run([x1, y1], [x0, y1], 0, [...door('left'), ...(t && t.y1 > B.y1 - 0.2 ? [[t.x0, t.x1] as const] : [])]);
    run([x0, y1], [x0, y0], 1, t && t.x0 < B.x0 + 0.2 ? [[t.y0, t.y1]] : []);
  }
  const { arches } = bbSidePanel(spec, detail);
  for (const a of arches) {
    const P = a.over;
    // the same curve a lip's thickness in, met square at the feet
    const cx = (P[0][0] + P[P.length - 1][0]) / 2;
    const off = P.map((p, i): BbPt => {
      if (i === 0 || i === P.length - 1) return [p[0] + Math.sign(cx - p[0]) * ARCH_LIP, p[1]];
      const [u, v] = [P[i - 1], P[i + 1]];
      const [d1, d2] = [Math.atan2(p[1] - u[1], p[0] - u[0]), Math.atan2(v[1] - p[1], v[0] - p[0])];
      const h = Math.atan2(Math.sin((d1 + d2) / 2), Math.cos((d1 + d2) / 2));
      const l = ARCH_LIP / Math.max(0.5, Math.cos((d2 - d1) / 2));
      return [p[0] - Math.sin(h) * l, p[1] + Math.cos(h) * l];
    });
    for (const s of [1, -1] as const) {
      const [yo, yi] = [s * (hw - 0.03), s * (hw - ARCH_DEEP)];
      const tris: P3[] = [];
      for (let i = 0; i + 1 < P.length; i++) {
        const [p, q, u, v] = [P[i], P[i + 1], off[i], off[i + 1]];
        const face = quad([p[0], yo, p[1]], [q[0], yo, q[1]], [v[0], yo, v[1]], [u[0], yo, u[1]]);
        const under = quad([u[0], yo, u[1]], [v[0], yo, v[1]], [v[0], yi, v[1]], [u[0], yi, u[1]]);
        // (Low's four arches a side do without the underside, which no camera is low enough to see)
        for (const T of detail === 'low' && arches.length > 2 ? [face] : [face, under]) tris.push(...(s > 0 ? T : [T[0], T[2], T[1], T[3], T[5], T[4]]));
      }
      out.push(facets(tris));
    }
  }
  return out;
}

/** WHAT A CAMERA CAN SEE INTO, as plain dark walls: the wheel wells, the throat behind an intake, a
 *  turret's bore and the slot a Box Tube stands in */
function darkParts(spec: RobotSpec, detail: BbWheelDetail): THREE.BufferGeometry[] {
  const hl = spec.length / 2;
  const lay = bbBodyLayout(spec);
  const B = lay.box;
  const [, z1] = BB_SIDE_PLATE_Z;
  const out: THREE.BufferGeometry[] = [];
  const L = 2 * (hl - BB_PLATE_T - 0.05);
  for (const s of [1, -1] as const) out.push(chamferBoxAt(L, 0.12, z1 - 0.24 - BB_PAN_Z, 0, s * (lay.wall + 0.06), (z1 - 0.24 + BB_PAN_Z) / 2, 0));
  out.push(chamferBoxAt(L, 2 * lay.wall + 0.2, BB_PAN_T, 0, 0, BB_PAN_Z, 0));
  const pan = BB_PAN_Z + BB_PAN_T / 2;
  /** a sheet that turns an element up into the body: from `[d, z]` near the mouth to far in, `half` wide */
  const scoop = (dir: BbPt, C: BbPt, P: readonly BbPt[], half: number): void => {
    const at = (p: BbPt, v: number): P3 => [C[0] + dir[0] * p[0] - dir[1] * v, C[1] + dir[1] * p[0] + dir[0] * v, p[1]];
    for (let i = 0; i + 1 < P.length; i++) out.push(facets(quad(at(P[i], -half), at(P[i], half), at(P[i + 1], half), at(P[i + 1], -half))));
  };
  const curve = (d: number, z: number, top: number, n: number): BbPt[] => Array.from({ length: n + 1 }, (_, i): BbPt => [d - 2.6 * Math.sin((i / n) * (Math.PI / 2)), z + (top - z) * (1 - Math.cos((i / n) * (Math.PI / 2)))]);
  const n = detail === 'low' ? 3 : 7;
  if (B)
    for (const m of bbMouths(spec)) {
      const dir: BbPt = m.edge === 'front' ? [1, 0] : m.edge === 'back' ? [-1, 0] : m.edge === 'left' ? [0, 1] : [0, -1];
      if (dir[0]) {
        const e = dir[0] > 0 ? B.x1 : -B.x0;
        scoop(dir, [0, 0], curve(e - 0.6, pan + 0.03, B.z1 - 0.4, n), lay.wall);
        // ...and what it hangs from, behind the body's front panel
        scoop([-dir[0], 0], [0, 0], [[0.35 - e, BB_DECK_Z + 0.05], [0.35 - e, B.z1 - 0.3]], lay.wall);
      } else {
        const [half, top] = bbSideThroat(spec)!;
        const cx = (B.x0 + B.x1) / 2;
        const e = dir[1] > 0 ? B.y1 : -B.y0;
        // a floor over the well, the back, and the two cheeks
        scoop(dir, [cx, 0], [[e + 0.02, BB_DECK_Z + 0.03], [e - 0.5, BB_DECK_Z + 0.03], ...curve(e - 0.5, BB_DECK_Z + 0.03, top + 0.2, n).slice(1)], half + 0.02);
        const c = curve(e - 0.5, BB_DECK_Z + 0.03, top + 0.2, n);
        for (const s of [1, -1] as const) out.push(facets(c.slice(1).flatMap((p, i) => {
          const q = c[i];
          const y = (d: number): number => dir[1] * d;
          const x = cx + s * half;
          const T = quad([x, y(q[0]), q[1]], [x, y(p[0]), p[1]], [x, y(p[0]), top + 0.2], [x, y(q[0]), top + 0.2]);
          return [...T, ...T.flatMap((_, k) => (k % 3 ? [] : [T[k], T[k + 2], T[k + 1]]))];
        })));
      }
    }
  if (B) for (const b of bbTopPlate(spec, detail).bores) {
    const [z, d] = [B.z1 - 0.02, Math.max(0.1, Math.min(WELL, B.z1 - 7))];
    const tris: P3[] = [];
    const c: BbPt = [b.reduce((s, p) => s + p[0], 0) / b.length, b.reduce((s, p) => s + p[1], 0) / b.length];
    b.forEach((p, i) => {
      const q = b[(i + 1) % b.length];
      const [well, liner] = [1.03, 0.985].map((k) => [p, q].map((v): BbPt => [c[0] + (v[0] - c[0]) * k, c[1] + (v[1] - c[1]) * k]));
      // the well stands just outside the panel's own bore, under it
      const [u, v] = well;
      tris.push(...quad([v[0], v[1], z - d], [u[0], u[1], z - d], [u[0], u[1], z], [v[0], v[1], z]), [c[0], c[1], z - d], [u[0], u[1], z - d], [v[0], v[1], z - d]);
      // ...and a liner goes up through the bearing
      const [P, Q] = liner;
      const top = B.z1 + BB_TURRET_RING_H - 0.03;
      tris.push(...quad([Q[0], Q[1], z], [P[0], P[1], z], [P[0], P[1], top], [Q[0], Q[1], top]));
    });
    out.push(facets(tris));
  }
  const t = lay.tube;
  if (B && t) {
    // the slot's walls, facing into it, down to the low deck; just outside the panels' own cut
    const [x0, x1, y0, y1] = [Math.max(t.x0 - 0.04, B.x0), Math.min(t.x1 + 0.04, B.x1), Math.max(t.y0 - 0.04, B.y0), Math.min(t.y1 + 0.04, B.y1)];
    const wall = (a: BbPt, b: BbPt): void => void out.push(facets(quad([b[0], b[1], BB_DECK_Z], [a[0], a[1], BB_DECK_Z], [a[0], a[1], B.z1 - 0.03], [b[0], b[1], B.z1 - 0.03])));
    if (x1 > x0 && y1 > y0) {
      if (t.y0 > B.y0) wall([x0, y0], [x1, y0]);
      if (t.x1 < B.x1) wall([x1, y0], [x1, y1]);
      if (t.y1 < B.y1) wall([x1, y1], [x0, y1]);
      if (t.x0 > B.x0) wall([x0, y1], [x0, y0]);
      out.push(facets(quad([x0, y0, BB_DECK_Z + 0.04], [x1, y0, BB_DECK_Z + 0.04], [x1, y1, BB_DECK_Z + 0.04], [x0, y1, BB_DECK_Z + 0.04])));
    }
  }
  return out;
}

/** the panels' faces the player's colour covers, in one mesh */
export function topPlateGeo(p: BbTopPlate, c: number): THREE.BufferGeometry {
  const s = polyPath(new THREE.Shape(), p.outline, false);
  for (const h of p.bores) s.holes.push(polyPath(new THREE.Path(), h, true));
  return plateExtrude(s, p.t, c, 4);
}

/** the dark a camera sees behind the panels */
export const BB_INSIDE = '#0b0d10';

/** the lower chassis's panels: satin aluminium, a shade under the launcher's */
export const BB_CHASSIS = '#7d8792';

/** THE BODY'S FINISH for the player's colour: that colour, but a very dark one is a satin charcoal of it, so its
 *  faces still read apart in a dark venue. Their pick itself is not touched */
export function bbSkin(fill: string): string {
  const c = [1, 3, 5].map((i) => parseInt(fill.slice(i, i + 2), 16));
  const y = 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2];
  const up = Math.max(0, SKIN_FLOOR - y) * 0.85;
  return `#${c.map((v) => Math.round(v + up).toString(16).padStart(2, '0')).join('')}`;
}
const SKIN_FLOOR = 62;
/** the graphic's colour on that body: the accent, or a shade off it where the two are one colour */
export function bbMark(fill: string, print: string): string {
  const [a, b] = [fill, print].map((h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)));
  if (Math.hypot(...a.map((v, i) => v - b[i])) > 60) return print;
  const dark = 0.3 * b[0] + 0.59 * b[1] + 0.11 * b[2] < 100;
  return `#${b.map((v) => Math.round(dark ? v + (255 - v) * 0.4 : v * 0.5).toString(16).padStart(2, '0')).join('')}`;
}

/** THE BODY's four meshes: `robot:frame:chassis`, the lower panels; `robot:frame:skin`, the upper body's in the
 *  player's colour; `robot:frame:trim`, the printed line and lips; `robot:frame:inside`, the dark behind the
 *  openings */
export function buildBody(spec: RobotSpec, detail: BbWheelDetail, fill: string, print: string): THREE.Mesh[] {
  const key = `${detail}|${bodyKey(spec)}`;
  const top = bbTopPlate(spec, detail);
  const chassis = new THREE.Mesh(framePart(`chassis|${key}`, () => chassisParts(spec, detail)), solidMat(BB_CHASSIS, 0.45, 0.4));
  chassis.name = 'robot:frame:chassis';
  const skin = new THREE.Mesh(framePart(`panels|${key}`, () => [...bodyParts(spec, detail), topPlateGeo(top, edgeFor(detail, 0.04)).translate(0, 0, top.z - top.t)]), solidMat(bbSkin(fill), 0.45, 0.1));
  skin.name = 'robot:frame:skin';
  const trim = new THREE.Mesh(framePart(`trim|${key}`, () => [...trimParts(spec, detail), ...markParts(spec, detail)]), solidMat(bbMark(fill, print), 0.6, 0));
  trim.name = 'robot:frame:trim';
  trim.userData.printed = true;
  const inside = new THREE.Mesh(framePart(`inside|${key}`, () => darkParts(spec, detail)), solidMat(BB_INSIDE, 0.95, 0));
  inside.name = 'robot:frame:inside';
  return [cast(chassis, 'alu'), cast(skin, 'fill'), cast(trim, 'nylon'), cast(inside, 'dark')];
}

/** THE FRONT ARROW, painted along the top panel's front edge: apex, base, half width and centre, or
 *  `null` where a mechanism stands on all of it */
export function bbDeckMark(spec: RobotSpec): { apex: number; base: number; half: number; cy: number } | null {
  const [, x1, z] = bbMarkDeck(spec);
  const [len, half] = [0.8, 1.2];
  const lay = bbBodyLayout(spec);
  const { box: B, run } = lay;
  // (the upper body's top stands in from its faces by the shoulder)
  const apex = x1 - 0.2 - (B ? BB_SHOULDER : 0);
  const base = apex - len;
  const lim = (B ? Math.min(B.y1, -B.y0) - run[0] : spec.width / 2) - 0.2 - half;
  // (a turret's head turns over the panel out to its table's corners)
  const swept = Math.max(...[0, 1].slice(0, Math.max(1, lay.discs.length)).map((i) => Math.hypot(bbHead(i as 0 | 1).plateFrontX, bbHead(i as 0 | 1).plateHalfW)));
  const keep = bbChassisKeepOuts(spec).filter((k) => k.z0 < z + 0.05 && k.z1 > z).map((k) => (k.r === undefined ? k : { ...k, r: Math.max(k.r, swept) }));
  const bores = bbTopPlate(spec, 'low').bores;
  const clear = (cy: number): boolean =>
    keep.every((k) => {
      const [dx, dy] = [Math.max(base - k.cx, 0, k.cx - apex), Math.max(Math.abs(k.cy - cy) - half, 0)];
      return k.r !== undefined ? Math.hypot(dx, dy) > k.r + 0.1 : dx > k.hx! + 0.1 || dy > k.hy! + 0.1;
    }) && !bores.some((b) => b.some((p) => p[0] > base - 0.1 && Math.abs(p[1] - cy) < half + 0.1));
  for (let i = 0; i * 0.25 <= lim; i++) for (const cy of i ? [i * 0.25, -i * 0.25] : [0]) if (clear(cy)) return { apex, base, half, cy };
  return null;
}

/** the diameter of the circle a pocket holds (2 × area / half-perimeter: exact for a triangle) */
export function pocketSize(P: readonly BbPt[]): number {
  let a = 0;
  let l = 0;
  P.forEach((p, i) => {
    const q = P[(i + 1) % P.length];
    a += p[0] * q[1] - q[0] * p[1];
    l += Math.hypot(q[0] - p[0], q[1] - p[1]);
  });
  return (2 * a) / l;
}

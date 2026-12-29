/**
 * THE CLOSED ROBOT BODY, on every tier: opaque sheet panels behind the pocketed plates, and nothing inside them.
 *
 * Owner, 2026-12-26: "the game looks more like Ai-slop and looks very unprofessional to users if the
 * internals are shown AND they look off ... I would figure out a way to hide the internals with panels."
 * So the drawing models no motor, hub, battery, wiring or feed. What a camera can see into (the intake's
 * throat, a turret's bore, a wheel's well) ends in a plain dark wall.
 *
 *  · THE PLATES (`renderPlates.ts`): the pocketed aluminium outside, the same day's "what happened to the old plates
 *    that actually looked cool?".
 *  · LOWER CHASSIS: the deck over the wheels, and a fender over them at an intake end.
 *  · UPPER BODY: `bbUpperBody`'s box less the plates on its sides, its corners cut to flat facets over an intake
 *    (`bbBodyRun`), a top panel with the turret's bore in it, and a printed line where the two halves meet.
 *
 * The plates are aluminium, the upper body the player's chassis colour, and the line, the facets and the shoulder
 * between them the printed one.
 */
import * as THREE from 'three';
import { INTAKE_RAIL_T } from '../../../config';
import type { RobotSpec } from '../../../types';
import { BB_DECK_Z, bbBodyLift, bbHead, BB_INTAKE_ARM_INSET, BB_TURRET_RING_H, bbUpperBody } from '../config';
import { bbHeadSize, bbIsTurreted, bbLauncherOf, bbRampMouth } from '../mechs';
import { BB_PLATE_IN, BB_POST_R, BB_SHOULDER, bbDeck, bbPlatePosts, turretRadius } from '../deck';
import type { BbEdge } from '../mounts';
import { bbBodyRun, bbChassisKeepOuts, bbMarkDeck, bbShapeKey } from '../parts';
import { bbMouths } from '../robot';
import { bbSpecKey } from '../specKey';
import { BB_END_OUT, BB_POD_OUT, BB_POD_T, BB_SIDE_PLATE_Z, BB_SIGN_BORDER, BB_SIGN_CUT, BB_SIGN_SUNK, type BbPlateCut, hubDots, plateParts, signBacks } from './renderPlates';
import {
  ALU,
  axleXs,
  BB_PAN_T,
  BB_PAN_Z,
  BB_PLATE_GAP,
  BB_PLATE_T,
  BB_POD_INSET,
  BB_SIGN_H,
  BB_SIGN_W,
  BB_XDRIVE_INSET_Y,
  BB_XDRIVE_REACH,
  type BbWheelDetail,
  cast,
  chamferBoxAt,
  edgeFor,
  framePart,
  plateExtrude,
  solidMat,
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
export function filletPoly(P: readonly BbPt[], r: number, seg: number, square = (_: BbPt): boolean => false): BbPt[] {
  return P.flatMap((p, i): BbPt[] => {
    const a = P[(i + P.length - 1) % P.length];
    const b = P[(i + 1) % P.length];
    const la = Math.hypot(a[0] - p[0], a[1] - p[1]);
    const lb = Math.hypot(b[0] - p[0], b[1] - p[1]);
    const turn = Math.acos(Math.max(-1, Math.min(1, ((p[0] - a[0]) * (b[0] - p[0]) + (p[1] - a[1]) * (b[1] - p[1])) / (la * lb))));
    if (turn < 0.5 || square(p)) return [p];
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
/** THE FENDER at an intake end: over the wheels the deck stops this far short of the frame line and
 *  falls from there to this far below it (in). The wheel clears it by 0.2. */
export const BB_RAKE_X = 2.2;
export const BB_RAKE_Z = 1.6;
const GUARD_T = 0.2;
/** the panels' thickness, the top panel's, and how high the front facets start over an intake (in) */
export const BB_BODY_T = 0.16;
export const BB_BODY_TOP_T = 0.2;
export { BB_SHOULDER } from '../deck';
export const BB_BODY_TOE = 4.9;
/** the printed line where the body meets the chassis: its height, and how far it stands in */
export const BB_SPLIT_H = 0.2;
const SPLIT_IN = 0.05;
/** how much is cut off the corners of a tongue that carries a double's bearing, and what holds the tongue up: two
 *  ribs under it from the body's face and its own edge folded down, this deep and this thick (in) */
const TONGUE_CUT = 0.85;
/** the corners cut off a panel that stands on posts */
const POSTED_CUT = 0.8;
export const BB_TONGUE_RIB = 0.3;
const TONGUE_RIB_T = 0.12;
/** how deep a turret's bore is drawn (less on a low body, whose intake wheels turn just under it) */
const WELL = 0.3;

export const bodyKey = (spec: RobotSpec): string => (spec.imported ? bbSpecKey(spec) : bbShapeKey(spec));

export interface BbBodyLayout {
  /** the upper plates' outer faces, right and left, off the middle */
  face: [number, number] | null;
  /** the upper body's panels, or `null` on a replay's flat robot */
  box: { x0: number; x1: number; y0: number; y1: number; z1: number } | null;
  /** how far back from the front and the rear edge the facets' tops are */
  run: [number, number];
  /** the wheel wells' inner walls, off the middle */
  wall: number;
  /** the square hole in the top panel a Box Tube comes up through */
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
  const dt = spec.drivetrain;
  const wall = Math.max(0.6, dt === 'swerve' ? hw - 2 * BB_POD_INSET - 0.1 : dt === 'xdrive' ? hw - BB_XDRIVE_INSET_Y - BB_XDRIVE_REACH - 0.1 : hw - BB_PLATE_T * 2 - BB_PLATE_GAP);
  const mast = U && keep.find((k) => k.what === 'tube');
  const [mx, my] = mast ? [mast.hx! - 0.02, mast.hy! - 0.02] : [0, 0];
  const ring = turretRadius(spec);
  const lay: BbBodyLayout = {
    face: U && [-U.y0, U.y1],
    box: U && { x0: U.x0, x1: U.x1, y0: U.y0 + BB_PLATE_IN, y1: U.y1 - BB_PLATE_IN, z1: U.z1 },
    run: U ? bbBodyRun(spec) : [0, 0],
    wall,
    tube: mast ? { x0: mast.cx - mx, x1: mast.cx + mx, y0: mast.cy - my, y1: mast.cy + my } : null,
    discs: keep.filter((k) => k.what === 'turretRing').map((k, i) => ({ x: k.cx, y: k.cy, r: k.r!, bore: Math.min(bbHead(bbHeadSize(spec, i > 0 ? 1 : 0)).elemR + 0.25, Math.max(0.2, ring - 0.45)) })),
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
/** WHERE THE ROBOT SIGN IS: set in the pod plate between the wheels, or `high`, in the upper plate, where it would hide a
 *  wheel: a butterfly's inboard ones, and a short chassis' own axles. `y` is its backing's face, off the middle. `k` is its
 *  size: a full one (R401) on every robot a match allows, smaller on a sandbox body too short to carry one. */
export function bbSignPlace(spec: RobotSpec): { x: number; y: number; z: number; high: boolean; k: number; border: number } {
  const { box: B, run: [f, r], face } = bbBodyLayout(spec);
  const tiny = small(spec);
  const low = { x: 0, y: spec.width / 2 - BB_POD_OUT - BB_SIGN_SUNK, z: 2.42, high: false, k: tiny ? Math.min(1, (spec.length / 2 - 2.2) / (BB_SIGN_W / 2)) : 1, border: BB_SIGN_BORDER };
  const swung = spec.drivetrain === 'swerve' || spec.drivetrain === 'xdrive';
  const hides = !swung && axleXs(spec)[0] < BB_SIGN_W / 2 + 0.6;
  if (!B || !face || (!tiny && !hides && spec.drivetrain !== 'butterfly') || bbMouths(spec).some((m) => m.edge === 'left' || m.edge === 'right')) return low;
  const [v0, v1] = [BB_DECK_Z + 0.12, B.z1 - BB_SHOULDER - 0.2];
  // (R401 fixes the sign's size, so its border is what gives way to the ribs round it)
  for (const [k, border] of [[1, BB_SIGN_BORDER / 2], ...(tiny ? [0.85, 0.7, 0.58, 0.46].map((v) => [v, BB_SIGN_BORDER]) : [])]) {
    const [w, h] = [k * BB_SIGN_W + 2 * border, k * BB_SIGN_H + 2 * border];
    if (v1 - v0 < h || k < low.k * 0.8) continue;
    // in the middle, or as high as it goes where that leaves a row of ribs under it and the middle would leave none
    const mid = (v0 + v1) / 2;
    const spare = v1 - v0 - h;
    const from = !tiny && spare > 1.3 && spare < 2.5 ? v1 - h / 2 - 0.16 : mid;
    // (a short robot's front slope leaves it more room further down; a smaller one looks better near the middle)
    const least = tiny ? Math.max(v0 + h / 2, mid - 0.4) : v0 + h / 2;
    for (let z = from; z >= least; z = z > least ? Math.max(least, z - 0.1) : -1) {
      // between the slopes where the window's top corners are cut
      const u = Math.max(0, (z + h / 2 - BB_SIGN_CUT * k - BB_BODY_TOE) / (B.z1 - BB_SHOULDER - BB_BODY_TOE));
      const [x0, x1] = [B.x0 + r * u + 0.2, B.x1 - f * u - 0.2];
      if (x1 - x0 < w) continue;
      return { x: Math.max(x0 + w / 2, Math.min(x1 - w / 2, (B.x0 + B.x1) / 2)), y: Math.min(...face) - BB_SIGN_SUNK, z, high: true, k, border };
    }
  }
  return low;
}

export interface BbTopPlate {
  z: number;
  t: number;
  outline: BbPt[];
  /** a turret's bore, or the Box Tube's square hole */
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
 * THE TOP PANEL the launcher stands on (`bbDeck`): solid but for a turret's bore and the Box Tube's hole. Its
 * corners are cut back to where the body's facets end, and a short robot's runs out over its intake far enough
 * to carry a turret's whole ring. On a robot with no upper body it is the low deck. EXPORTED for the RENDER lane.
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
    outline = bodyPlan(lay, BB_SHOULDER);
    const { lip, tongue } = bbDeck(spec);
    // (each a tongue out of the straight part of its edge, a double's no wider than its bearing needs, its corners cut)
    // (one that stands on posts is the whole width of the deck, its corners cut)
    const E = bbDeck(spec);
    const edgeOf = (a: BbPt, b: BbPt): BbEdge | null => {
      const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
      return Math.abs(dy) < 1e-6 ? (dx > 0 ? 'right' : 'left') : Math.abs(dx) < 1e-6 ? (dy > 0 ? 'front' : 'back') : null;
    };
    const posted = (i: number): boolean => {
      const e = edgeOf(outline[(i + outline.length) % outline.length], outline[(i + 1) % outline.length]);
      return e !== null && bbPlatePosts(spec, e) !== null;
    };
    const flat = outline.map((_, i) => posted(i));
    outline = outline.flatMap((a, i) => {
      const b = outline[(i + 1) % outline.length];
      if (flat[i]) {
        const c = POSTED_CUT;
        const R: BbPt[] = [[E.x1 - c, E.y0], [E.x1, E.y0 + c], [E.x1, E.y1 - c], [E.x1 - c, E.y1], [E.x0 + c, E.y1], [E.x0, E.y1 - c], [E.x0, E.y0 + c], [E.x0 + c, E.y0]];
        const k = { front: 0, left: 2, back: 4, right: 6 }[edgeOf(a, b)!];
        return [0, 1, 2, 3].map((j) => R[(k + j) % 8]);
      }
      if (flat[(i + outline.length - 1) % outline.length]) return [];
      const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
      const l = Math.abs(dy) < 1e-6 ? (dx > 0 ? lip.right : lip.left) : Math.abs(dx) < 1e-6 ? (dy > 0 ? lip.front : lip.back) : 0;
      const [nx, ny] = [Math.sign(dy) * l, -Math.sign(dx) * l];
      if (l <= 0.001) return [a];
      if (tongue === undefined) return [a, [a[0] + nx, a[1] + ny], [b[0] + nx, b[1] + ny]];
      const long = Math.hypot(dx, dy);
      const [ux, uy] = [dx / long, dy / long];
      // the middle of the edge is the robot's own middle line
      const mid = -(a[0] * ux + a[1] * uy);
      const c = Math.min(TONGUE_CUT, l * 0.8);
      const at = (u: number, v: number): BbPt => [a[0] + ux * u + (nx / l) * v, a[1] + uy * u + (ny / l) * v];
      const [t0, t1] = [Math.max(0, mid - tongue), Math.min(long, mid + tongue)];
      return [a, ...(t0 > 0.01 ? [at(t0, 0)] : []), at(t0, l - c), at(t0 + c, l), at(t1 - c, l), at(t1, l - c), ...(t1 < long - 0.01 ? [at(t1, 0)] : [])];
    });
  } else {
    const hw = spec.width / 2;
    const [y, hl] = [guardBand(spec)[0], spec.length / 2];
    const [x0, x1] = capSpan(spec);
    outline = [
      ...(x1 < hl ? ([[x1, -hw], [x1, -y], [hl, -y], [hl, y], [x1, y], [x1, hw]] as BbPt[]) : ([[hl, -hw], [hl, hw]] as BbPt[])),
      ...(x0 > -hl ? ([[x0, hw], [x0, y], [-hl, y], [-hl, -y], [x0, -y], [x0, -hw]] as BbPt[]) : ([[-hl, hw], [-hl, -hw]] as BbPt[])),
    ];
  }
  // a fixed shooter stands on a closed plinth
  const bores = bbIsTurreted(bbLauncherOf(spec, 0)) ? lay.discs.map((d) => disc(d, d.bore)) : [];
  const t = lay.tube;
  if (t) bores.push([[t.x0, t.y0], [t.x1, t.y0], [t.x1, t.y1], [t.x0, t.y1]]);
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

/** THE LOWER CHASSIS: the plates, the low deck and the fenders */
export function chassisParts(spec: RobotSpec, detail: BbWheelDetail, cut?: BbPlateCut): THREE.BufferGeometry[] {
  const [hl, hw] = [spec.length / 2, spec.width / 2];
  const lay = bbBodyLayout(spec);
  const out = plateParts(spec, detail, cut);
  const rakes = bbRakes(spec);
  const mouths = bbMouths(spec);
  const y = hw - BB_POD_OUT - BB_POD_T;
  const [x0, x1] = capSpan(spec);
  const [g0, g1] = guardBand(spec);
  for (const s of [1, -1] as const) {
    if (rakes[s > 0 ? 0 : 1])
      for (const sy of [1, -1] as const)
        out.push(hexa((x, v, z) => {
          const low = s * x > 0;
          return [s * (low ? hl : hl - BB_RAKE_X), sy * (sy * v > 0 ? g1 : g0 + 0.04), BB_DECK_Z - (low ? BB_RAKE_Z : 0) - (z > 0 ? 0 : GUARD_T)];
        }));
    // the low deck across a closed end, in to under the upper body
    if (lay.box && !mouths.some((m) => m.edge === (s > 0 ? 'front' : 'back'))) {
      const [e0, e1] = [(s > 0 ? lay.box.x1 : -lay.box.x0) - 0.6, hl - BB_END_OUT - BB_POD_T];
      out.push(chamferBoxAt(e1 - e0, 2 * lay.wall, 0.2, (s * (e0 + e1)) / 2, 0, BB_DECK_Z - 0.1, 0));
    }
  }
  const end = BB_END_OUT + BB_POD_T;
  const [e0, e1] = [x0 + (x0 > -hl ? 0 : end), x1 - (x1 < hl ? 0 : end)];
  if (lay.box) for (const sy of [1, -1] as const) out.push(chamferBoxAt(e1 - e0, y - lay.wall, 0.2, (e0 + e1) / 2, (sy * (y + lay.wall)) / 2, BB_DECK_Z - 0.1, 0));
  return [...out, ...postParts(spec, detail, false)];
}

/** a flank mouth's opening in the body's side, `[half its length, its top]` */
export function bbSideThroat(spec: RobotSpec): [number, number] | null {
  const { box: B, run: [f, r] } = bbBodyLayout(spec);
  if (!B) return null;
  const zt = B.z1 - BB_SHOULDER;
  const top = Math.min(8.4, zt - 0.36);
  // room for a pocketed jamb each side. (a ramp's body slopes at its ends too: its doorway's top corners are inside that)
  return [Math.min((B.x1 - B.x0) / 2 - (f || r ? 0.6 : 1.6) - (Math.max(f, r) * (top - BB_BODY_TOE)) / (zt - BB_BODY_TOE), 5.2), top];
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
  const ends = ([1, -1] as const).filter((s) => !bbMouths(spec).some((m) => m.edge === (s > 0 ? 'front' : 'back')));
  // behind a closed end's ribs, between the wheels
  const sheets = ends.map((s) => panel([[-lay.wall, BB_SIDE_PLATE_Z[0] + 0.1], [lay.wall, BB_SIDE_PLATE_Z[0] + 0.1], [lay.wall, BB_DECK_Z - 0.21], [-lay.wall, BB_DECK_Z - 0.21]], 'x', s, s * (spec.length / 2 - BB_END_OUT - BB_POD_T - 0.05), 0.05, 0));
  if (!B) return [...sheets, ...riserParts(spec, detail)];
  const [f, r] = lay.run;
  const zb = BB_DECK_Z + BB_SPLIT_H;
  const zt = B.z1 - BB_SHOULDER;
  const c = edgeFor(detail, 0.03);
  const out = sheets;
  const mouths = bbMouths(spec);
  for (const s of [1, -1] as const) {
    const y = s > 0 ? B.y1 : B.y0;
    const P: BbPt[] = [[B.x0, zb], [B.x1, zb], ...(f ? ([[B.x1, BB_BODY_TOE], [B.x1 - f, zt]] as BbPt[]) : ([[B.x1, zt]] as BbPt[])), ...(r ? ([[B.x0 + r, zt], [B.x0, BB_BODY_TOE]] as BbPt[]) : ([[B.x0, zt]] as BbPt[]))];
    const th = mouths.some((m) => m.edge === (s > 0 ? 'left' : 'right')) ? bbSideThroat(spec)! : null;
    const cx = (B.x0 + B.x1) / 2;
    // a flank mouth's throat is a doorway: the panel goes round it
    const door: BbPt[] = th ? [[B.x0, zb], [cx - th[0], zb], [cx - th[0], th[1]], [cx + th[0], th[1]], [cx + th[0], zb], ...P.slice(1)] : P;
    out.push(panel(door, 'y', s, y, BB_BODY_T, c));
  }
  for (const s of [1, -1] as const) {
    const x = s > 0 ? B.x1 : B.x0;
    const k = s > 0 ? f : r;
    const e = BB_BODY_T;
    // (between the side panels, whose facet's edge it meets a panel's thickness up)
    const toe = BB_BODY_TOE + (k ? (e / k) * (zt - BB_BODY_TOE) : 0);
    const P: BbPt[] = k ? [[B.y0 + e, zb], [B.y1 - e, zb], [B.y1 - e, toe], [B.y1 - k, zt], [B.y0 + k, zt], [B.y0 + e, toe]] : [[B.y0 + e, zb], [B.y1 - e, zb], [B.y1 - e, zt], [B.y0 + e, zt]];
    out.push(panel(P, 'x', s, x, BB_BODY_T, c));
  }
  return out;
}

/** WHAT HOLDS UP A LIP that runs out over an intake: the panel's edge folded down round it, and two ribs back to
 *  the body's face */
function lipParts(spec: RobotSpec): THREE.BufferGeometry[] {
  const { box: B } = bbBodyLayout(spec);
  if (!B) return [];
  const { lip, tongue, x0, x1, y0, y1 } = bbDeck(spec);
  const [zt, zb] = [B.z1 - BB_BODY_TOP_T + 0.01, B.z1 - BB_BODY_TOP_T - BB_TONGUE_RIB];
  const out: THREE.BufferGeometry[] = [];
  for (const [edge, end, face] of [['front', x1, B.x1], ['back', -x0, -B.x0], ['left', y1, B.y1], ['right', -y0, -B.y0]] as const) {
    if (lip[edge] < 0.2 + BB_SHOULDER || bbPlatePosts(spec, edge)) continue;
    const ends = edge === 'front' || edge === 'back';
    const half = tongue ?? (ends ? (y1 - y0) / 2 - bbDeck(spec).cut[edge === 'front' ? 0 : 1] : (x1 - x0) / 2);
    const c = tongue === undefined ? 0 : Math.min(TONGUE_CUT, lip[edge] * 0.8);
    const s = edge === 'front' || edge === 'left' ? 1 : -1;
    const slab = (u0: number, u1: number, v0: number, v1: number): THREE.BufferGeometry => {
      const [a0, a1] = [s > 0 ? u0 : -u1, s > 0 ? u1 : -u0];
      return ends ? hexa((x, y, z) => [x > 0 ? a1 : a0, y > 0 ? v1 : v0, z > 0 ? zt : zb]) : hexa((x, y, z) => [x > 0 ? v1 : v0, y > 0 ? a1 : a0, z > 0 ? zt : zb]);
    };
    // (its edge, a little in from the panel's, then a rib each side back to the body)
    out.push(slab(end - 0.06 - TONGUE_RIB_T, end - 0.06, 0.06 + c - half, half - c - 0.06));
    for (const q of [1, -1]) out.push(slab(face - 0.05, end - Math.max(c, 0.06 + TONGUE_RIB_T), q * (half - 0.12 - TONGUE_RIB_T / 2) - TONGUE_RIB_T / 2, q * (half - 0.12 - TONGUE_RIB_T / 2) + TONGUE_RIB_T / 2));
  }
  return out;
}

/** THE POSTS a panel run out over an intake stands on (`bbPlatePosts`): each a tube from the chassis up to the panel, in
 *  a printed socket at either end */
function postParts(spec: RobotSpec, detail: BbWheelDetail, sockets: boolean): THREE.BufferGeometry[] {
  const { box: B } = bbBodyLayout(spec);
  if (!B) return [];
  const n = detail === 'low' ? 10 : 24;
  const up = (r: number, z0: number, z1: number, p: { x: number; y: number }): THREE.BufferGeometry => new THREE.CylinderGeometry(r, r, z1 - z0, n).rotateX(Math.PI / 2).translate(p.x, p.y, (z0 + z1) / 2);
  const rakes = bbRakes(spec);
  return (['front', 'back', 'left', 'right'] as const).flatMap((edge) => (bbPlatePosts(spec, edge) ?? []).flatMap((p) => {
    // (over the wheels the chassis falls away to its edge)
    const raked = edge === 'front' ? rakes[0] : edge === 'back' ? rakes[1] : false;
    const foot = raked ? BB_DECK_Z - (Math.max(0, Math.abs(p.x) - spec.length / 2 + BB_RAKE_X) * BB_RAKE_Z) / BB_RAKE_X : BB_DECK_Z;
    const top = B.z1 - BB_BODY_TOP_T;
    // (the tube ends inside its sockets, not flush with them)
    if (!sockets) return [up(BB_POST_R, foot, top - 0.1, p)];
    const w = BB_POST_R + 0.14;
    return [up(w, foot - 0.45, foot + 0.55, p), up(w, top - 0.5, top + 0.02, p), up(w + 0.14, top - 0.16, top + 0.02, p)];
  }));
}

/** the shoulder round the top panel */
function shoulderParts(spec: RobotSpec): THREE.BufferGeometry[] {
  const lay = bbBodyLayout(spec);
  if (!lay.box) return [];
  const [P, Q] = [bodyPlan(lay, 0), bodyPlan(lay, BB_SHOULDER - 0.05)];
  const [z0, z1] = [lay.box.z1 - BB_SHOULDER, lay.box.z1 - 0.03];
  return P.map((a, i) => {
    const j = (i + 1) % P.length;
    return facets(quad([...a, z0], [...P[j], z0], [...Q[j], z1], [...Q[i], z1]));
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
        // (just inside the side panel's bevel, which is in the same plane on a tall robot: outside it, a gap shows)
        const [px, py] = [x - s * 0.04, yy - sy * 0.04];
        const tri: P3[] = [[px, py, BB_BODY_TOE], [px - s * k, py, zt], [px, py - sy * k, zt]];
        out.push(facets(s * sy > 0 ? tri : [tri[0], tri[2], tri[1]]));
      }
    else if (zt - zb > 0.4) {
      const m = (B.y0 + B.y1) / 2;
      const [w0, w1] = [0.4, 0.8].map((q) => q * ((B.y1 - B.y0) / 2 - 0.8));
      // (nearly flush where a flank's FLOWER ramp has its arms beside it)
      const ramp = bbRampMouth(spec);
      out.push(panel([[m - w0, zb], [m + w0, zb], [m + w1, zt], [m - w1, zt]], 'x', s, x + s * (ramp === 'left' || ramp === 'right' ? 0.012 : 0.06), 0.055, edgeFor(detail, 0.02)));
    }
  }
  return out;
}
/** THE PRINTED TRIM: the line between the two halves, and what the signs are set on */
function trimParts(spec: RobotSpec, detail: BbWheelDetail): THREE.BufferGeometry[] {
  const lay = bbBodyLayout(spec);
  const B = lay.box;
  const out = signBacks(spec, detail);
  if (B) {
    const [x0, x1, y0, y1] = [B.x0 + SPLIT_IN, B.x1 - SPLIT_IN, B.y0 + SPLIT_IN, B.y1 - SPLIT_IN];
    const [z0, z1] = [BB_DECK_Z, BB_DECK_Z + BB_SPLIT_H];
    const wall = (a: BbPt, b: BbPt): void => void out.push(facets(quad([a[0], a[1], z0], [b[0], b[1], z0], [b[0], b[1], z1], [a[0], a[1], z1])));
    const cx = (B.x0 + B.x1) / 2;
    const th = bbSideThroat(spec)!;
    // (beside a wheel's deck an upper plate stands in front of it)
    const deep = spec.width / 2 - 1;
    for (const [e, y, s] of [['right', y0, 1], ['left', y1, -1]] as const) {
      if (s * -y >= deep) continue;
      const [a, b] = s > 0 ? [x0, x1] : [x1, x0];
      if (bbMouths(spec).some((m) => m.edge === e)) (wall([a, y], [cx - s * th[0], y]), wall([cx + s * th[0], y], [b, y]));
      else wall([a, y], [b, y]);
    }
    wall([x1, y0], [x1, y1]);
    wall([x0, y1], [x0, y0]);
  }
  return out;
}

/** WHAT A CAMERA CAN SEE INTO, as plain dark walls: the wheel wells, the throat behind an intake, a
 *  turret's bore */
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
  /** a sheet that turns an element up into the body: from `[d, z]` near the mouth to far in, `half` wide, or what `up` says over the deck */
  const scoop = (dir: BbPt, C: BbPt, P: readonly BbPt[], half: number, up = (_: BbPt): number => half): void => {
    const h = (p: BbPt): number => (p[1] < BB_DECK_Z ? half : up(p));
    const at = (p: BbPt, v: number): P3 => [C[0] + dir[0] * p[0] - dir[1] * v, C[1] + dir[1] * p[0] + dir[0] * v, p[1]];
    for (let i = 0; i + 1 < P.length; i++) out.push(facets(quad(at(P[i], -h(P[i])), at(P[i], h(P[i])), at(P[i + 1], h(P[i + 1])), at(P[i + 1], -h(P[i + 1])))));
  };
  const curve = (d: number, z: number, top: number, n: number): BbPt[] => Array.from({ length: n + 1 }, (_, i): BbPt => [d - 2.6 * Math.sin((i / n) * (Math.PI / 2)), z + (top - z) * (1 - Math.cos((i / n) * (Math.PI / 2)))]);
  const n = detail === 'low' ? 3 : 7;
  if (B)
    for (const m of bbMouths(spec)) {
      const dir: BbPt = m.edge === 'front' ? [1, 0] : m.edge === 'back' ? [-1, 0] : m.edge === 'left' ? [0, 1] : [0, -1];
      if (dir[0]) {
        const e = dir[0] > 0 ? B.x1 : -B.x0;
        // (a ramp's body is narrower than the wells under it, and its corners are cut)
        const k = lay.run[dir[0] > 0 ? 0 : 1] / (B.z1 - BB_SHOULDER - BB_BODY_TOE);
        const up = ([d, z]: BbPt): number => Math.min(lay.wall, Math.min(-B.y0, B.y1) - BB_BODY_T - 0.04 - Math.max(0, k * (z - BB_BODY_TOE) - (e - Math.abs(d))));
        scoop(dir, [0, 0], curve(e - 0.6, pan + 0.03, B.z1 - 0.4, n), lay.wall, up);
        // ...and what it hangs from, behind the body's front panel
        scoop([-dir[0], 0], [0, 0], [[0.35 - e, BB_DECK_Z + 0.05], [0.35 - e, BB_BODY_TOE], [0.35 - e, B.z1 - BB_SHOULDER - 0.05]], lay.wall, up);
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
  if (B) for (const b of bbTopPlate(spec, detail).bores.slice(0, bbIsTurreted(bbLauncherOf(spec, 0)) ? lay.discs.length : 0)) {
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

/** THE BODY's four meshes: `robot:frame:chassis`, the aluminium plates and the low deck; `robot:frame:skin`, the upper body's in the
 *  player's colour; `robot:frame:trim`, the printed line and facets; `robot:frame:inside`, the dark behind the
 *  openings */
export function buildBody(spec: RobotSpec, detail: BbWheelDetail, fill: string, print: string): THREE.Mesh[] {
  const key = `${detail}|${bodyKey(spec)}`;
  const top = bbTopPlate(spec, detail);
  const chassis = new THREE.Mesh(framePart(`chassis|${key}`, () => chassisParts(spec, detail)), solidMat(ALU, 0.45, 0.35));
  chassis.name = 'robot:frame:chassis';
  const skin = new THREE.Mesh(framePart(`panels|${key}`, () => [...bodyParts(spec, detail), ...lipParts(spec), topPlateGeo(top, edgeFor(detail, 0.04)).translate(0, 0, top.z - top.t)]), solidMat(bbSkin(fill), 0.45, 0.1));
  skin.name = 'robot:frame:skin';
  const trim = new THREE.Mesh(framePart(`trim|${key}`, () => [...trimParts(spec, detail), ...markParts(spec, detail), ...postParts(spec, detail, true)]), solidMat(bbMark(fill, print), 0.6, 0));
  trim.name = 'robot:frame:trim';
  trim.userData.printed = true;
  const inside = new THREE.Mesh(framePart(`inside|${key}`, () => [...darkParts(spec, detail), ...hubDots(spec, detail)]), solidMat(BB_INSIDE, 0.95, 0));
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
  const lim = (B ? Math.min(B.y1, -B.y0) - Math.max(run[0], BB_SHOULDER) : spec.width / 2) - 0.2 - half;
  // (a turret's head turns over the panel out to its table's corners)
  const swept = Math.max(...[0, 1].slice(0, Math.max(1, lay.discs.length)).map((i) => Math.hypot(bbHead(bbHeadSize(spec, i as 0 | 1)).plateFrontX, bbHead(bbHeadSize(spec, i as 0 | 1)).plateHalfW)));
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

/**
 * THE HIGH ROBOT'S BUILD KIT: the open deck, the channel, the shooter's, intake's, dumper's and Box
 * Tube's hardware, drawn on High, Ultra and Extreme only. Ships in the bay's lazy chunk
 * (`renderBay.ts` registers it), so Low and Medium neither download nor draw any of it.
 *
 * It works on a finished group: `deck` gives `buildFrame` the High deck, `dress` swaps the geometry
 * of named meshes and adds a few merged ones. Node names, pivots and the footprint are
 * `renderRobots.ts`'s and stay as they were. No part glows.
 */
import * as THREE from 'three';
import type { Alliance, RobotSpec, SandboxShot } from '../../../types';
import {
  BB_DECK_Z,
  BB_DUMP_SEAT_PITCH,
  BB_FLYWHEEL_R,
  BB_LAUNCH_Z0,
  BB_NECTAR_R,
  BB_POLLEN_R,
  BB_SHOOTER_PLATE_T,
  BB_SIDE_PLATE_BOTTOM_Z,
  BB_SIDE_PLATE_FRONT_X,
  BB_SIDE_ROLLER_H,
  BB_SIDE_ROLLER_HUB_R,
  BB_SIDE_ROLLER_R,
  BB_TURRET_BRACES,
  BB_TURRET_RING_H,
  BB_BOX_TUBE_SECTIONS,
  bbHead,
} from '../config';
import { bbShooterEdgeOf, edgeGeom, turretRadius, type BbMountPos } from '../mounts';
import { bbIsTurreted, bbLauncherOf } from '../mechs';
import { bbSpecKey } from '../specKey';
import { BB_END_BAR_H, bbChassisKeepOuts, bbEndBarPieces, bbEndBarSegments, bbFrontMarks, bbRailGaps, bbRailSegments } from '../parts';
import {
  ALU,
  BB_DECK_T,
  BB_PROUD,
  bbDeflectorHinge,
  bbInnerHalfWidth,
  bbShotWheel,
  cast,
  chamferBox,
  chamferBoxAt,
  chamferRing,
  framePart,
  intakeArmKeepOuts,
  MM,
  plateExtrude,
  SHARED_GEO,
  SHARED_MAT,
  solidMat,
  tag,
} from './renderRobots';

const f = (v: number): string => v.toFixed(3);

// ── materials ────────────────────────────────────────────────────────────────────────────────

/** goBILDA's grid: 4 mm holes on 8 mm, a 14 mm hole every 24 mm (in) */
const GRID = 24 * MM;
const HOLE_TEX = 96;
let holeTex: THREE.DataTexture | null = null;
/** the hole grid as a colour map: white metal, dark bores with a lit lower lip. Mip-mapped, so at
 *  match range it is an even grey rather than a moiré. Sampled in the parts' inch UVs. */
function holeTexture(): THREE.DataTexture {
  if (holeTex) return holeTex;
  const N = HOLE_TEX;
  const px = new Uint8Array(N * N * 4);
  const holes: [number, number, number][] = [[12, 12, 6.4]];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) if (i !== 1 || j !== 1) holes.push([4 + 8 * i, 4 + 8 * j, 2.1]);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const mx = ((x + 0.5) / N) * 24;
      const my = ((y + 0.5) / N) * 24;
      let v = 1;
      for (const [hx, hy, r] of holes) {
        const d = Math.hypot(mx - hx, my - hy) - r;
        // the bore, and a bright chamfer round it
        const floor = r > 3 ? 0.4 : 0.7;
        if (d < 0.3) v = Math.min(v, floor + (1 - floor) * Math.max(0, d + 0.3) / 0.6);
      }
      const o = (y * N + x) * 4;
      px[o] = px[o + 1] = px[o + 2] = Math.round(v * 255);
      px[o + 3] = 255;
    }
  }
  const t = new THREE.DataTexture(px, N, N);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.repeat.set(1 / GRID, 1 / GRID);
  t.offset.set(0.5, 0.5);
  t.needsUpdate = true;
  holeTex = t;
  return t;
}

const MATS = new Map<string, THREE.MeshStandardMaterial>();
/** a material every robot shares: never disposed with a group, and twinned once by the physical
 *  tier even though it carries a map (`userData.bbShared`, `renderSurfaceRobots.ts`) */
function kitMat(key: string, p: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial {
  let m = MATS.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial(p);
    m.userData.bbShared = true;
    MATS.set(key, m);
    SHARED_MAT.add(m);
  }
  return m;
}
const holedMat = (color: string, roughness: number, metalness: number): THREE.MeshStandardMaterial =>
  kitMat(`holed|${color}|${roughness}|${metalness}`, { color, roughness, metalness, map: holeTexture() });
/** small parts of many colours in one mesh */
export const mixMat = (): THREE.MeshStandardMaterial => kitMat('mix', { vertexColors: true, roughness: 0.55, metalness: 0.15 });
const POLY_OPACITY = 0.14;
const polyMat = (): THREE.MeshStandardMaterial =>
  kitMat('poly', { color: '#dce8f2', roughness: 0.12, metalness: 0, transparent: true, opacity: POLY_OPACITY, depthWrite: false });

const TINT = new THREE.Color();
/** paint a part for `mixMat` */
export function paint(g: THREE.BufferGeometry, hex: string): THREE.BufferGeometry {
  TINT.set(hex);
  const n = g.getAttribute('position').count;
  const c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) TINT.toArray(c, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}

const BLACK = '#15181d';
const STEEL = '#b9c0c9';
const PRINT = '#23282f';
const RIB = '#7a838f';

/** a disc or post about an axis: `x`, `y` or `z` */
function rod(r: number, len: number, axis: 'x' | 'y' | 'z', x: number, y: number, z: number, seg = 14): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(r, r, len, seg);
  if (axis === 'x') g.rotateZ(Math.PI / 2);
  else if (axis === 'z') g.rotateX(Math.PI / 2);
  return g.translate(x, y, z);
}

// ── the deck ─────────────────────────────────────────────────────────────────────────────────

type Pt = [number, number];
interface Rect {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}
/** a deck window's smallest side, its margin inside the frame's ends, and the web between two (in) */
const WIN_MIN = 1.3;
const WIN_END = 1.35;
const WIN_WEB = 0.6;
/** the web either side of a turret, and the flange of deck its ring is bolted to */
const SPOKE = 0.9;
const RING_FLANGE = 0.4;
const RAIL_W = 24 * MM;
const RAIL_H = 12 * MM;

/** what stands on the deck: discs (a turret's ring) and plan rectangles (everything else) */
function standing(spec: RobotSpec): { discs: { x: number; y: number; r: number }[]; boxes: Rect[] } {
  const discs: { x: number; y: number; r: number }[] = [];
  const boxes: Rect[] = [];
  const turreted = bbIsTurreted(bbLauncherOf(spec, 0));
  for (const k of bbChassisKeepOuts(spec)) {
    if (k.z0 > BB_DECK_Z + 0.05 || k.z1 < BB_DECK_Z - BB_DECK_T) continue;
    if (k.r !== undefined && turreted) discs.push({ x: k.cx, y: k.cy, r: k.r + RING_FLANGE });
    else {
      // a fixed shooter's keep-out is its ring's disc; what stands there is the square riser
      const hx = (k.r !== undefined ? k.r * 0.7 : k.hx!) + 0.5;
      const hy = (k.r !== undefined ? k.r * 0.7 : k.hy!) + 0.5;
      boxes.push({ x0: k.cx - hx, x1: k.cx + hx, y0: k.cy - hy, y1: k.cy + hy });
    }
  }
  return { discs, boxes };
}

/** `r` less every box, as rectangles with a web between them */
function carve(r0: Rect, boxes: readonly Rect[]): Rect[] {
  let free = [r0];
  for (const b of boxes) {
    free = free
      .flatMap((r) => {
        if (b.x1 <= r.x0 || b.x0 >= r.x1 || b.y1 <= r.y0 || b.y0 >= r.y1) return [r];
        const x0 = Math.max(r.x0, b.x0) + WIN_WEB;
        const x1 = Math.min(r.x1, b.x1) - WIN_WEB;
        return [
          { ...r, x1: b.x0 },
          { ...r, x0: b.x1 },
          { x0, x1, y0: r.y0, y1: b.y0 },
          { x0, x1, y0: b.y1, y1: r.y1 },
        ];
      })
      .filter((r) => r.x1 - r.x0 >= WIN_MIN && r.y1 - r.y0 >= WIN_MIN);
  }
  return free;
}

/** the part of `r` in one quadrant of a disc and outside it: a corner panel with a curved inner edge */
function quadrant(r: Rect, d: { x: number; y: number; r: number }, sx: 1 | -1, sy: 1 | -1): Pt[] | null {
  const X = sx > 0 ? r.x1 - d.x : d.x - r.x0;
  const Y = sy > 0 ? r.y1 - d.y : d.y - r.y0;
  const h = SPOKE / 2;
  const low = (u: number): number => Math.max(h, u < d.r ? Math.sqrt(d.r * d.r - u * u) : 0);
  // from the first station with a cut worth making
  const u0 = Math.max(h, Y - 0.5 < d.r ? Math.sqrt(Math.max(0, d.r * d.r - Math.max(0, Y - 0.5) ** 2)) : h);
  if (Y < h + WIN_MIN * 0.7 || X - u0 < WIN_MIN * 0.7) return null;
  const inner: Pt[] = [];
  const uArc = Math.min(X, Math.sqrt(Math.max(0, d.r * d.r - h * h)));
  const N = 12;
  if (uArc > u0) for (let i = 0; i <= N; i++) inner.push([u0 + ((uArc - u0) * i) / N, low(u0 + ((uArc - u0) * i) / N)]);
  else inner.push([u0, low(u0)]);
  if (X > uArc) inner.push([X, low(X)]);
  const pts: Pt[] = [...inner, [X, Y], [u0, Y]];
  const out = pts.map(([u, v]): Pt => [d.x + sx * u, d.y + sy * v]);
  return sx * sy > 0 ? out : out.reverse();
}

const WINDOWS = new Map<string, Pt[][]>();
/** THE DECK'S WINDOWS over the electronics bay, clear of everything that stands on it: CCW outlines
 *  in the robot frame. EXPORTED for the RENDER lane. */
export function bbDeckWindows(spec: RobotSpec): Pt[][] {
  const key = bbSpecKey(spec);
  const hit = WINDOWS.get(key);
  if (hit) return hit;
  const hl = spec.length / 2 - WIN_END;
  const hy = bbInnerHalfWidth(spec) - 0.25;
  const { discs, boxes } = standing(spec);
  const box = (r: Rect): Pt[] => [
    [r.x0, r.y0],
    [r.x1, r.y0],
    [r.x1, r.y1],
    [r.x0, r.y1],
  ];
  const full: Rect = { x0: -hl, x1: hl, y0: -hy, y1: hy };
  let zones: { r: Rect; d?: (typeof discs)[number] }[] = [{ r: full, d: discs[0] }];
  if (discs.length > 1) {
    // each turret owns the half of the bay on its side
    const ax = Math.abs(discs[0].y - discs[1].y) >= Math.abs(discs[0].x - discs[1].x) ? 'y' : 'x';
    const mid = (discs[0][ax] + discs[1][ax]) / 2;
    zones = discs.map((d) => ({ d, r: d[ax] > mid ? { ...full, [`${ax}0`]: mid + WIN_WEB / 2 } : { ...full, [`${ax}1`]: mid - WIN_WEB / 2 } }));
  }
  const out: Pt[][] = [];
  for (const z of zones) {
    const d = z.d;
    const at = (r: Rect): boolean => !!d && d.x > r.x0 && d.x < r.x1 && d.y > r.y0 && d.y < r.y1;
    // a disc whose centre is outside the piece it cuts is cut as its box
    const cut = carve(z.r, boxes).flatMap((r) => (d && !at(r) ? carve(r, [{ x0: d.x - d.r, x1: d.x + d.r, y0: d.y - d.r, y1: d.y + d.r }]) : [r]));
    for (const r of cut) {
      if (d && at(r)) {
        for (const sx of [1, -1] as const) for (const sy of [1, -1] as const) {
          const q = quadrant(r, d, sx, sy);
          if (q) out.push(q);
        }
        continue;
      }
      // a long window gets a cross web
      const n = Math.ceil((r.x1 - r.x0) / 7);
      const w = (r.x1 - r.x0 - (n - 1) * WIN_WEB) / n;
      for (let i = 0; i < n; i++) out.push(box({ ...r, x0: r.x0 + i * (w + WIN_WEB), x1: r.x0 + i * (w + WIN_WEB) + w }));
    }
  }
  if (WINDOWS.size > 128) WINDOWS.clear();
  WINDOWS.set(key, out);
  return out;
}

/** the two fore-aft channel rails on the deck, in pieces that clear every mechanism */
function deckRails(spec: RobotSpec): { y: number; a0: number; a1: number }[] {
  const keep = [...bbChassisKeepOuts(spec), ...intakeArmKeepOuts(spec)];
  const hl = spec.length / 2 - 1.15;
  const y = bbInnerHalfWidth(spec) + RAIL_W / 2 + 0.05;
  const z: [number, number] = [BB_DECK_Z, BB_DECK_Z + RAIL_H];
  return ([1, -1] as const).flatMap((s) =>
    bbRailSegments(-hl, hl, bbRailGaps(keep, 'x', [s * y - RAIL_W / 2, s * y + RAIL_W / 2], z)).filter((g) => g.a1 - g.a0 > 1.2).map((g) => ({ y: s * y, ...g })),
  );
}

/** the round holes over the wheels, between the rail and the plate's top cap */
function fenderHoles(spec: RobotSpec): { x: number; y: number; r: number }[] {
  const y0 = bbInnerHalfWidth(spec) + RAIL_W + 0.3;
  const y1 = spec.width / 2 - 0.9;
  const r = Math.min(0.5, (y1 - y0) / 2);
  if (r < 0.25) return [];
  const { discs, boxes } = standing(spec);
  const out: { x: number; y: number; r: number }[] = [];
  const hl = spec.length / 2 - 1.6;
  const n = Math.floor((2 * hl) / 1.5);
  for (let i = 0; i <= n; i++) {
    const x = (i - n / 2) * 1.5;
    for (const s of [1, -1] as const) {
      const y = (s * (y0 + y1)) / 2;
      if (discs.some((d) => Math.hypot(x - d.x, y - d.y) < d.r + r + 0.1)) continue;
      if (!boxes.some((b) => x > b.x0 - r && x < b.x1 + r && y > b.y0 - r && y < b.y1 + r)) out.push({ x, y, r });
    }
  }
  return out;
}

/** the bore a turret's ring is fed through (`buildTurret`'s own radius) */
function feedBores(spec: RobotSpec): { x: number; y: number; r: number }[] {
  const ring = turretRadius(spec);
  return standing(spec).discs.map((d, i) => ({ x: d.x, y: d.y, r: Math.min(bbHead(i > 0 ? 1 : 0).elemR + 0.25, Math.max(0.2, ring - 0.45)) }));
}

/** an outline as a path with its corners rounded; `cw` for a hole */
function pathOf<T extends THREE.Path>(p: T, pts: readonly Pt[], cw: boolean): T {
  const q = cw ? [...pts].reverse() : pts;
  const n = q.length;
  q.forEach(([x, y], i) => {
    const [px, py] = q[(i + n - 1) % n];
    const [nx, ny] = q[(i + 1) % n];
    const lp = Math.hypot(px - x, py - y);
    const ln = Math.hypot(nx - x, ny - y);
    const turn = ((x - px) * (ny - y) - (y - py) * (nx - x)) / (lp * ln);
    // only a real corner is rounded; a sampled curve keeps its points
    const c = Math.abs(turn) > 0.4 ? Math.min(0.3, lp / 2, ln / 2) : 0;
    const a: Pt = [x + ((px - x) / lp) * c, y + ((py - y) / lp) * c];
    const b: Pt = [x + ((nx - x) / ln) * c, y + ((ny - y) / ln) * c];
    if (i === 0) p.moveTo(a[0], a[1]);
    else p.lineTo(a[0], a[1]);
    if (c > 0) p.quadraticCurveTo(x, y, b[0], b[1]);
  });
  p.closePath();
  return p;
}

const deckKey = (spec: RobotSpec): string =>
  `D${bbDeckWindows(spec).map((w) => w.map((p) => p.map(f).join(':')).join(';')).join(',')}|${fenderHoles(spec).map((h) => `${f(h.x)}:${f(h.y)}`).join(',')}`;

/** High's deck, in place of the plain slab: same outline, same planes, with the bay's windows and
 *  the fender holes cut out of it (`buildFrame`) */
export function kitDeck(spec: RobotSpec): { key: string; parts: () => THREE.BufferGeometry[] } {
  return {
    key: deckKey(spec),
    parts: () => {
      const hl = spec.length / 2;
      const hw = spec.width / 2;
      const shape = new THREE.Shape();
      shape.moveTo(-hl, -hw).lineTo(hl, -hw).lineTo(hl, hw).lineTo(-hl, hw).closePath();
      for (const w of bbDeckWindows(spec)) shape.holes.push(pathOf(new THREE.Path(), w, true));
      // the feed bore under each turret
      feedBores(spec).forEach((h) => {
        const p = new THREE.Path();
        p.absarc(h.x, h.y, h.r, 0, Math.PI * 2, true);
        shape.holes.push(p);
      });
      for (const h of fenderHoles(spec)) {
        const p = new THREE.Path();
        p.absarc(h.x, h.y, h.r, 0, Math.PI * 2, true);
        shape.holes.push(p);
      }
      return [plateExtrude(shape, BB_DECK_T, 0.05, 3).translate(0, 0, BB_DECK_Z - BB_DECK_T)];
    },
  };
}

// ── the parts ────────────────────────────────────────────────────────────────────────────────

/** a gear blank `[0, h]` tall with `n` teeth, bored where `rIn` is over 0 */
function gear(rOut: number, rIn: number, n: number, depth: number, h: number): THREE.BufferGeometry {
  const s = new THREE.Shape();
  const step = (Math.PI * 2) / n;
  for (let i = 0; i < n; i++) {
    for (const [k, r] of [
      [0, rOut - depth],
      [0.28, rOut],
      [0.52, rOut],
      [0.8, rOut - depth],
    ] as const) {
      const a = (i + k) * step;
      if (i === 0 && k === 0) s.moveTo(r * Math.cos(a), r * Math.sin(a));
      else s.lineTo(r * Math.cos(a), r * Math.sin(a));
    }
  }
  s.closePath();
  if (rIn > 0) {
    const bore = new THREE.Path();
    bore.absarc(0, 0, rIn, 0, Math.PI * 2, true);
    s.holes.push(bore);
  }
  return new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: 12 });
}

/** a flanged bearing on a plate, its boss toward `s` along y */
function bearing(x: number, z: number, y: number, s: 1 | -1, r = 0.42): THREE.BufferGeometry[] {
  return [
    paint(rod(r, 0.09, 'y', x, y + s * 0.045, z, 18), STEEL),
    paint(rod(r * 0.68, 0.05, 'y', x, y + s * 0.11, z, 16), '#3a4049'),
    paint(rod(r * 0.42, 0.24, 'y', x, y + s * 0.12, z, 6), STEEL),
  ];
}
/** a socket-head screw on a plate along y */
const screwY = (x: number, z: number, y: number, s: 1 | -1, r = 0.13): THREE.BufferGeometry => paint(rod(r, 0.12, 'y', x, y + s * 0.06, z, 8), '#2b3038');

/** a tube round a polyline, for wire and tubing */
function cable(pts: [number, number, number][], r: number, seg = 14): THREE.BufferGeometry {
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), seg, r, 5);
}

/** the flywheel's tyre: ribbed across, on the same radius and width */
function ribbedTyre(r: number, w: number): THREE.BufferGeometry {
  const g = gear(r, r * 0.4, 30, 0.07, w);
  return g.translate(0, 0, -w / 2).rotateX(Math.PI / 2);
}

const LED: Record<Alliance, string> = { red: '#ff2b2b', blue: '#2f7bff' };

/** ONE SHOOTER HEAD's hardware, on the fixed axle node: bearings, screws, feet, the hood servo and
 *  its lead, and the alliance LED strip. Nothing cuts or splits a side plate. */
function dressHead(axle: THREE.Object3D, which: 0 | 1, alliance: Alliance, shot: SandboxShot): void {
  const H = bbHead(which);
  const yOut = H.plateGap / 2 + BB_SHOOTER_PLATE_T;
  const z0 = BB_SIDE_PLATE_BOTTOM_Z;
  const x1 = BB_SIDE_PLATE_FRONT_X;
  // topspin and flat stand in a short yoke (`shotPlate`), so only the pivot's own hardware fits it
  const yoke = shot === 'topspin' || shot === 'flat';
  const xFoot0 = yoke ? -1.1 : -H.wallR;
  const geo = framePart(`kit:head|${which}|${alliance}${shot === 'backspin' ? '' : `|${shot}`}`, () => {
    const p: THREE.BufferGeometry[] = [];
    for (const s of [1, -1] as const) {
      const y = s * yOut;
      p.push(...bearing(0, 0, y, s, s > 0 ? 0.36 : 0.5));
      for (const b of BB_TURRET_BRACES) p.push(screwY(Math.cos(b.th) * b.r, Math.sin(b.th) * b.r, y, s, 0.17));
      // the feed wall's screws
      if (shot === 'backspin') for (const z of [-1.1, -0.2, 0.6]) p.push(screwY(-H.wallR - 0.12, z, y, s, 0.1));
      // the plate's foot: an angle along its bottom edge
      const len = x1 - 0.3 - (xFoot0 + 0.3);
      const cx = (x1 - 0.3 + xFoot0 + 0.3) / 2;
      p.push(paint(chamferBoxAt(len, 0.09, 0.42, cx, y + s * 0.045, z0 + 0.21, 0.02), ALU));
      p.push(paint(chamferBoxAt(len, 0.3, 0.09, cx, y + s * 0.15, z0 + 0.045 + BB_PROUD, 0.02), ALU));
      // the LED strip above it: the alliance, bright but unlit
      p.push(paint(chamferBoxAt(len - 0.3, 0.05, 0.3, cx, y + s * 0.025, z0 + 0.68, 0.01), BLACK));
      p.push(paint(chamferBoxAt(len - 0.4, 0.06, 0.2, cx, y + s * 0.075, z0 + 0.68, 0.02), LED[alliance]));
    }
    if (yoke) return p;
    // motor face screws round the motor's boss, drive side
    for (let i = 0; i < 4; i++) {
      const a = Math.PI / 4 + (i * Math.PI) / 2;
      p.push(screwY(-H.motorR + Math.cos(a) * 0.62, Math.sin(a) * 0.62, yOut, 1, 0.08));
    }
    // the hood's servo on the plain side, its horn on the axle line
    const ys = -yOut;
    const sx = -2.1;
    const sz = 0.1;
    p.push(paint(chamferBoxAt(1.57, 0.8, 0.79, sx, ys - 0.4 - BB_PROUD, sz, 0.05), BLACK));
    p.push(paint(chamferBoxAt(2.1, 0.1, 0.69, sx, ys - 0.62, sz, 0.02), '#2b3038'));
    p.push(paint(chamferBoxAt(1.1, 0.03, 0.5, sx - 0.1, ys - 0.8 - BB_PROUD - 0.015, sz, 0.005), '#c9ced6'));
    p.push(paint(rod(0.4, 0.14, 'y', sx + 0.45, ys - 0.95, sz, 20), PRINT));
    if (shot === 'deflector') {
      // the servo's pushrod runs up to a horn on the plate's hinge pin
      const h = bbDeflectorHinge(H);
      const a: [number, number] = [sx + 0.45, sz];
      const b: [number, number] = [h.x + 0.65, h.z];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      p.push(paint(chamferBoxAt(0.1, 0.1, l, 0, 0, 0, 0.02).rotateY(Math.atan2(b[0] - a[0], b[1] - a[1])).translate((a[0] + b[0]) / 2, ys - 1.08, (a[1] + b[1]) / 2), STEEL));
      p.push(paint(chamferBoxAt(0.95, 0.14, 0.34, h.x + 0.35, ys - 0.95, h.z, 0.04), PRINT));
      p.push(paint(rod(0.14, 1.1, 'y', h.x, ys - 0.5, h.z, 12), STEEL));
      for (const s of [1, -1] as const) p.push(paint(rod(0.3, 0.1, 'y', h.x, s * (yOut + 0.05), h.z, 18), STEEL));
    } else {
      p.push(paint(chamferBoxAt(1.7, 0.1, 0.22, sx + 1.2, ys - 0.95, sz - 0.02, 0.03), ALU));
      p.push(paint(rod(0.3, 0.7, 'y', 0, ys - 0.6, 0, 16), PRINT));
    }
    // its lead, and the motor's, down to the turret plate
    p.push(paint(cable([[sx - 0.8, ys - 0.4, sz], [sx - 1.15, ys - 0.45, sz - 0.3], [sx - 1.2, ys - 0.3, z0 + 0.6], [sx - 0.9, ys - 0.2, z0 + 0.12]], 0.06), BLACK));
    return p;
  });
  const m = cast(new THREE.Mesh(geo, mixMat()), 'nylon');
  m.name = 'bb-kit:head';
  axle.add(m);
  if (shot !== 'backspin') dressShot(axle, which, shot);
}

/** the hardware on the part a sandbox shot tilts (`addShotArm`): it moves with it */
function dressShot(axle: THREE.Object3D, which: 0 | 1, shot: Exclude<SandboxShot, 'backspin'>): void {
  const H = bbHead(which);
  const geo = framePart(`kit:shot|${which}|${shot}`, () => {
    const p: THREE.BufferGeometry[] = [];
    if (shot === 'deflector') {
      const k = H.elemR / 1.4;
      const w = H.plateGap / 2 - 0.35;
      // knuckles on the pin, two stiffening ribs up the back, and the screws through to the face
      for (const y of [-w, 0, w]) p.push(paint(rod(0.24, 0.5, 'y', 0, y, 0, 16), PRINT));
      for (const y of [-w * 0.55, w * 0.55]) p.push(paint(chamferBoxAt(2.5 * k, 0.16, 0.3, -0.4 * k, y, 0.32, 0.03), PRINT));
      for (const y of [-w, w]) for (const x of [-1.55 * k, -0.75 * k, 0.75 * k]) p.push(paint(rod(0.12, 0.08, 'z', x, y, 0.24, 8), '#2b3038'));
      return p;
    }
    const w = bbShotWheel(H, shot);
    const y0 = H.plateGap / 2 - 0.12;
    if (shot === 'topspin') {
      for (const s of [1, -1] as const) {
        // a flanged collar inside the belt, the wheel's bearing and the cheek's screws
        p.push(...bearing(w.x, w.z, s * y0, s, 0.4));
        for (const [x, z] of [[-1.35, w.z + 0.25], [-0.2, 0.75], [-0.7, 0.75], [-0.45, w.z - 0.9]]) p.push(screwY(x, z, s * y0, s, 0.09));
      }
      return p;
    }
    // a hex nut and washer on each wheel, its hub's screws, and the motors' screws through the plate
    const top = w.z + 0.55;
    for (const s of [1, -1] as const) {
      p.push(paint(rod(0.32, 0.06, 'z', w.x, s * w.y, top + 0.03, 18), STEEL), paint(rod(0.2, 0.2, 'z', w.x, s * w.y, top + 0.15, 6), STEEL));
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3;
        p.push(paint(rod(0.09, 0.08, 'z', w.x + Math.cos(a) * 0.85, s * w.y + Math.sin(a) * 0.85, w.z + 0.53, 8), STEEL));
        if (i % 3) p.push(paint(rod(0.08, 0.07, 'z', w.x + Math.cos(a) * 0.5, s * w.y + Math.sin(a) * 0.5, H.pathR - H.elemR + 0.005, 8), '#2b3038'));
      }
    }
    return p;
  });
  const node = axle.getObjectByName(shot === 'deflector' ? 'bb-deflector' : 'bb-turret-exit')!;
  const m = cast(new THREE.Mesh(geo, mixMat()), 'nylon');
  m.name = 'bb-kit:shot';
  (shot === 'deflector' ? node : node.parent!).add(m);
}

/** swap a named mesh's geometry, if the build has it */
function swap(root: THREE.Object3D, name: string, geo: () => THREE.BufferGeometry, mat?: THREE.Material): void {
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || m.name !== name) return;
    m.geometry = geo();
    if (mat) m.material = mat;
  });
}

function dressRing(group: THREE.Object3D, spec: RobotSpec, which: 0 | 1, accent: string): void {
  const ring = turretRadius(spec);
  const H = bbHead(which);
  const bore = Math.min(H.elemR + 0.25, Math.max(0.2, ring - 0.45));
  // the printed ring gear, in the accent, round a bearing's steel race
  swap(group, 'bb-turret-ring', () =>
    framePart(`kit:ring|${f(ring)}|${which}`, () => [gear(ring, bore + 0.2, Math.round(ring * 18), 0.17, BB_TURRET_RING_H - 0.12), chamferRing(bore, Math.max(bore + 0.3, ring - 0.75), BB_TURRET_RING_H, 0.04, 40)]), solidMat(accent, 0.6, 0.05));
}

/** the intake roller: compliant wheels on a hex shaft, and tubing flaps on the wheels */
function dressIntake(group: THREE.Object3D): void {
  group.traverse((o) => {
    if (!/^robot:(sweeper|transfer):/.test(o.name)) return;
    const isT = (o as THREE.Mesh).isMesh;
    const hub = (isT ? o : o.children[0]) as THREE.Mesh;
    hub.geometry.computeBoundingBox();
    const bb = hub.geometry.boundingBox!;
    const barrel = bb.max.y - bb.min.y;
    const r = bb.max.z;
    const n = Math.max(3, Math.round(barrel / 1.45));
    const pitch = barrel / n;
    const at = (i: number): number => (i / (n - 1) - 0.5) * (barrel - 0.1 - pitch * 0.55);
    hub.geometry = framePart(`kit:roller|${f(barrel)}|${f(r)}`, () => {
      const p: THREE.BufferGeometry[] = [rod(0.24, barrel - 0.1, 'y', 0, 0, 0, 6).rotateY(Math.PI / 12)];
      for (let i = 0; i < n; i++) p.push(gear(r, 0, 10, r * 0.16, pitch * 0.5).translate(0, 0, -pitch * 0.25).rotateX(Math.PI / 2).translate(0, at(i), 0));
      return p;
    });
    if (isT) return;
    for (const flap of o.children.slice(1)) {
      const m = flap.children[0] as THREE.Mesh;
      m.geometry.computeBoundingBox();
      const fb = m.geometry.boundingBox!;
      const len = fb.max.x - fb.min.x;
      const t = fb.max.z - fb.min.z;
      m.geometry = framePart(`kit:flap|${f(barrel)}|${f(len)}`, () => Array.from({ length: n }, (_, i) => chamferBoxAt(len, pitch * 0.55, t, len / 2, at(i), 0, 0.03)));
    }
  });
}

/** THE DUMPER: channel posts and arms, a printed floor, clear walls and a hood of ribs under it, in
 *  the plain bucket's envelope (`buildDumper`, whose numbers these are) */
function dressDumper(group: THREE.Object3D, spec: RobotSpec, mount: BbMountPos): void {
  const root = group.getObjectByName('robot:dumper');
  const arm = root?.userData.dumpArm as THREE.Object3D | undefined;
  if (!root || !arm) return;
  const { dist, span } = edgeGeom(spec, bbShooterEdgeOf({ shooterMount: mount }));
  const half = span * 0.86;
  const pivot = dist - Math.min(8, dist * 0.8);
  const len = dist - 0.7 - pivot;
  const shaftZ = BB_LAUNCH_Z0 - 2.3;
  const dz = 2.3;
  const key = `${f(half)}|${f(pivot)}|${f(len)}`;
  const posts = root.children[0] as THREE.Mesh;
  posts.geometry = framePart(`kit:dumpposts|${key}`, () => {
    const p: THREE.BufferGeometry[] = [paint(rod(0.2, half * 2, 'y', pivot, 0, shaftZ, 6), STEEL)];
    for (const s of [1, -1] as const) {
      const y = s * (half - 0.3);
      p.push(paint(chamferBoxAt(0.6, 0.6, shaftZ - BB_DECK_Z, pivot, y, (shaftZ + BB_DECK_Z) / 2, 0.04), ALU));
      // a diagonal brace, the bearing blocks, and the drive sprocket inside each post
      const b = chamferBox(2.6, 0.18, 0.32, 0.03);
      b.rotateY(-Math.PI / 4);
      p.push(paint(b.translate(pivot - 0.95, y, BB_DECK_Z + 1.05), ALU));
      p.push(paint(rod(0.5, 0.2, 'y', pivot, s * (half - 0.7), shaftZ, 18), '#2b3038'));
      p.push(...bearing(pivot, shaftZ, s * half, s, 0.27));
    }
    // the arm's motor across the deck, belted up to the shaft
    p.push(paint(rod(0.71, 3.4, 'y', pivot - 0.4, -(half - 3), BB_DECK_Z + 0.78, 20), '#2b313a'));
    p.push(paint(rod(0.74, 1.4, 'y', pivot - 0.4, -(half - 1.9), BB_DECK_Z + 0.78, 20), STEEL));
    p.push(paint(rod(0.45, 0.4, 'y', pivot - 0.4, -(half - 1), BB_DECK_Z + 0.78, 16), BLACK));
    for (const s of [1, -1] as const) p.push(paint(chamferBoxAt(0.08, 0.3, shaftZ - BB_DECK_Z - 0.8, pivot - 0.2 + s * 0.44, -(half - 1), (shaftZ + BB_DECK_Z + 0.8) / 2, 0), BLACK));
    return p;
  });
  posts.material = mixMat();
  tag(posts, 'nylon');
  const tray = arm.children[0] as THREE.Mesh;
  // the tray's own frame: +x out along the floor, tilted as the plain one is
  const tilt = (g: THREE.BufferGeometry, x: number, y: number, z: number): THREE.BufferGeometry => g.rotateY(-0.22).translate(x, y, z);
  tray.geometry = framePart(`kit:tray|${key}`, () => {
    const p: THREE.BufferGeometry[] = [paint(tilt(chamferBox(len, half * 2 - 0.6, 0.12, 0.02), len / 2, 0, dz - 1.5), PRINT)];
    // printed ribs under the floor
    const n = Math.max(3, Math.round(half / 1.4));
    for (let i = 0; i < n; i++) p.push(paint(tilt(chamferBox(len * 0.94, 0.12, 0.34, 0.02), len / 2, (i - (n - 1) / 2) * ((half * 2 - 1.6) / (n - 1)), dz - 1.72), PRINT));
    for (const s of [1, -1] as const) {
      p.push(paint(tilt(chamferBox(len, 0.3, 0.94, 0.04), len / 2, s * (half - 0.15), dz - 1.35), ALU));
      // the wall's corner posts and top rail
      const zTop = dz - 1.2 + BB_DUMP_SEAT_PITCH;
      p.push(paint(chamferBoxAt(0.2, 0.24, BB_DUMP_SEAT_PITCH, len * 0.05 + 0.1, s * (half - 0.04), zTop - BB_DUMP_SEAT_PITCH / 2, 0.03), ALU));
      p.push(paint(chamferBoxAt(0.2, 0.24, BB_DUMP_SEAT_PITCH, len * 0.85 - 0.1, s * (half - 0.04), zTop - BB_DUMP_SEAT_PITCH / 2, 0.03), ALU));
      p.push(paint(chamferBoxAt(len * 0.8, 0.26, 0.2, len * 0.45, s * (half - 0.04), zTop - 0.1, 0.03), ALU));
      p.push(...bearing(0, 0, s * (half + 0.02), s, 0.3));
    }
    p.push(paint(rod(0.22, half * 2 - 0.4, 'y', len, 0, dz - 0.25, 14), STEEL));
    p.push(paint(chamferBoxAt(0.24, half * 2, 0.24, 0.4, 0, dz - 1.1, 0.03), ALU));
    return p;
  });
  tray.material = mixMat();
  tag(tray, 'nylon');
  const walls = framePart(`kit:traypoly|${key}`, () => {
    const p = [chamferBoxAt(0.1, half * 2 - 0.4, 2.3, 0.4, 0, dz - 2.35, 0)];
    for (const s of [1, -1] as const) p.push(chamferBoxAt(len * 0.8 - 0.4, 0.06, BB_DUMP_SEAT_PITCH - 0.2, len * 0.45, s * (half - 0.09), dz - 1.3 + BB_DUMP_SEAT_PITCH / 2, 0));
    return p;
  });
  const m = tag(new THREE.Mesh(walls, polyMat()), 'poly');
  m.name = 'bb-kit:walls';
  arm.add(m);
  // four across the floor, against the back wall
  const pitch = Math.min(3.75, (half * 2 - 0.8) / 4);
  (group.userData.kitHeld as HeldSite[]).push(
    heldSite(arm, 'all', 4, (i, r) => {
      const x = 0.5 + r;
      return [x, (i - 1.5) * pitch, dz - 1.44 + Math.tan(0.22) * (x - len / 2) + r / Math.cos(0.22)];
    }),
  );
}

/** a side roller's tread: a compliant wheel's fingers on the plain tread's radius and height */
function finTread(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  const n = 20;
  const rIn = BB_SIDE_ROLLER_R - 0.34;
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2;
    const w = (Math.PI * 2) / n;
    // a finger swept back from its root: the tip corners land on the plain tread's radius
    for (const [r, a] of [
      [rIn, a0 - w * 0.62],
      [BB_SIDE_ROLLER_R, a0 - w * 0.2],
      [BB_SIDE_ROLLER_R, a0 + w * 0.2],
      [rIn, a0 + w * 0.1],
    ] as const) {
      if (i === 0 && a < a0 - w * 0.5) s.moveTo(r * Math.cos(a), r * Math.sin(a));
      else s.lineTo(r * Math.cos(a), r * Math.sin(a));
    }
  }
  s.closePath();
  const bore = new THREE.Path();
  bore.absarc(0, 0, BB_SIDE_ROLLER_HUB_R - 0.05, 0, Math.PI * 2, true);
  s.holes.push(bore);
  return plateExtrude(s, BB_SIDE_ROLLER_H, 0.04, 14).translate(0, 0, -BB_SIDE_ROLLER_H / 2);
}

/** the ramp's blade (`mixMat` parts are all 'nylon': the bare-metal twins take a vertex colour for a
 *  metal's own and go black in it): the same 0.08-in sheet, its top half the skin, with folded ribs under it (their
 *  feet 0.04 below the plain sheet's underside) */
function dressRamp(group: THREE.Object3D): void {
  group.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !/^robot:ramp:bar:.*:deck$/.test(m.name)) return;
    m.geometry.computeBoundingBox();
    const b = m.geometry.boundingBox!.getSize(new THREE.Vector3());
    m.geometry = framePart(`kit:ramp|${f(b.x)}|${f(b.y)}|${f(b.z)}`, () => {
      const p = [paint(chamferBoxAt(b.x, b.y, b.z / 2, 0, 0, b.z / 4, 0), ALU)];
      const n = Math.max(4, Math.round(b.y / 1.8));
      const w = 0.16;
      for (let i = 0; i < n; i++) p.push(paint(chamferBoxAt(b.x - 0.3, w, b.z, 0, (i / (n - 1) - 0.5) * (b.y - w - 0.1), -b.z / 2, 0), RIB));
      for (const s of [1, -1]) p.push(paint(chamferBoxAt(0.16, b.y - 0.1, b.z * 0.6, s * (b.x / 2 - 0.14), 0, -b.z * 0.3, 0), RIB));
      return p;
    });
    m.material = mixMat();
    tag(m, 'nylon');
  });
}

/** inch UVs on a box-built part, along the two axes each face lies in */
function inchUv(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const pos = g.getAttribute('position');
  const nor = g.getAttribute('normal');
  const uv = g.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const ax = Math.abs(nor.getX(i)) > 0.7 ? 0 : Math.abs(nor.getY(i)) > 0.7 ? 1 : 2;
    uv.setXY(i, ax === 0 ? pos.getY(i) : pos.getX(i), ax === 2 ? pos.getY(i) : pos.getZ(i));
  }
  return g;
}

/** THE BOX TUBE: drilled tubes, the lift string down the mast and its bearings at the mouth */
function dressTube(group: THREE.Object3D, id: number): void {
  for (let i = 0; i < BB_BOX_TUBE_SECTIONS.length; i++) {
    const m = group.getObjectByName(`robot:${id}:tube:s${i}`) as THREE.Mesh | undefined;
    if (!m) return;
    m.geometry.computeBoundingBox();
    const b = m.geometry.boundingBox!;
    const src = m.geometry;
    const [z0, z1, w] = [b.min.z, b.max.z, BB_BOX_TUBE_SECTIONS[i]];
    if (i < 2) {
      m.geometry = framePart(`kit:tube|${i}|${f(z1 - z0)}`, () => [inchUv(src.clone())]);
      m.material = holedMat('#b4bcc6', 0.36, 0.45);
    }
    if (i > 0) continue;
    const g = framePart(`kit:tubekit|${f(z1 - z0)}`, () => {
      const p: THREE.BufferGeometry[] = [];
      for (const s of [1, -1] as const) {
        const y = s * (w / 2 + 0.04);
        p.push(paint(rod(0.035, z1 - z0 - 0.6, 'z', 0.2, y, (z0 + z1) / 2, 5), '#e8ebef'));
        p.push(paint(rod(0.17, 0.08, 'y', 0.2, y, z1 - 0.32, 14), STEEL));
        p.push(paint(rod(0.07, 0.11, 'y', 0.2, y, z1 - 0.32, 6), BLACK));
      }
      return p;
    });
    const k = tag(new THREE.Mesh(g, mixMat()), 'nylon');
    k.name = `robot:${id}:kit:tube`;
    m.add(k);
  }
}

// ── the elements a robot holds ───────────────────────────────────────────────────────────────

/** a place a held element is drawn: its node's mesh, and where element `i` of `n` sits */
interface HeldSite {
  mesh: THREE.InstancedMesh;
  /** which hopper entries it shows: all, or the next to leave of one kind (`null` = any) */
  pick: 'all' | 'next' | 'pollen' | 'nectar';
  at: (i: number, r: number) => [number, number, number];
}
const HELD_COLORS: Record<string, number> = { yellow: 0xf2d14b, red: 0xe2564d, blue: 0x007be1 };
let heldGeo: THREE.SphereGeometry | null = null;
function heldSite(parent: THREE.Object3D, pick: HeldSite['pick'], n: number, at: HeldSite['at']): HeldSite {
  if (!heldGeo) {
    heldGeo = new THREE.SphereGeometry(1, 20, 14);
    SHARED_GEO.add(heldGeo);
  }
  const mesh = new THREE.InstancedMesh(heldGeo, kitMat('held', { roughness: 0.5, metalness: 0.02 }), n);
  mesh.name = 'bb-kit:held';
  mesh.count = 0;
  mesh.visible = false;
  mesh.frustumCulled = false;
  parent.add(mesh);
  return { mesh, pick, at };
}
const M4 = new THREE.Matrix4();
const HC = new THREE.Color();
/** DRAW WHAT THE ROBOT HOLDS (`sync`, High): a dumper's bucket shows its whole load, a shooter the
 *  element next to leave, standing in its feed. Off `r.hopper` alone, redone when it changes. */
export function poseHeld(group: THREE.Object3D, hopper: readonly string[]): void {
  const sites = group.userData.kitHeld as HeldSite[] | undefined;
  if (!sites) return;
  const key = hopper.join();
  if (group.userData.kitHeldKey === key) return;
  group.userData.kitHeldKey = key;
  for (const s of sites) {
    const list = s.pick === 'all' ? hopper : hopper.filter((c) => s.pick === 'next' || (c === 'yellow') === (s.pick === 'pollen')).slice(-1);
    const n = Math.min(list.length, s.mesh.instanceMatrix.count);
    for (let i = 0; i < n; i++) {
      const r = list[i] === 'yellow' ? BB_POLLEN_R : BB_NECTAR_R;
      const [x, y, z] = s.at(i, r);
      s.mesh.setMatrixAt(i, M4.makeScale(r, r, r).setPosition(x, y, z));
      s.mesh.setColorAt(i, HC.setHex(HELD_COLORS[list[i]] ?? HELD_COLORS.yellow));
    }
    s.mesh.count = n;
    s.mesh.visible = n > 0;
    s.mesh.instanceMatrix.needsUpdate = true;
    if (s.mesh.instanceColor) s.mesh.instanceColor.needsUpdate = true;
  }
}

/** THE END BARS as slotted angle instead of solid blocks: the same outer face, top face and spans */
function dressBars(group: THREE.Object3D, spec: RobotSpec, id: number): void {
  const marks = bbFrontMarks(spec);
  const keep = [...bbChassisKeepOuts(spec), ...intakeArmKeepOuts(spec)];
  for (const [end, bar, s] of [['front', marks.front, 1], ['rear', marks.rear, -1]] as const) {
    const pieces = bbEndBarSegments({ pieces: bbEndBarPieces(keep, bar.x0, bar.x1, bar.halfY) });
    const xOut = s > 0 ? bar.x1 : bar.x0;
    const T = 0.2;
    swap(group, `robot:${id}:${end}:bar`, () =>
      framePart(`kit:bar|${end}|${f(xOut)}|${pieces.map((p) => `${f(p.y0)}:${f(p.y1)}:${f(p.h)}`).join(',')}`, () =>
        pieces.flatMap((p) => {
          const w = p.y1 - p.y0;
          const zb = -BB_END_BAR_H / 2;
          const face = new THREE.Shape();
          face.moveTo(p.y0, zb).lineTo(p.y1, zb).lineTo(p.y1, zb + p.h).lineTo(p.y0, zb + p.h).closePath();
          const n = p.h > 1.3 ? Math.floor((w - 0.5) / 2.5) : 0;
          for (let i = 0; i < n; i++) {
            const y = (p.y0 + p.y1) / 2 + (i - (n - 1) / 2) * 2.5;
            const z = zb + p.h * 0.45;
            const slot = new THREE.Path();
            slot.absarc(y + 0.55, z, 0.4, Math.PI / 2, -Math.PI / 2, true);
            slot.absarc(y - 0.55, z, 0.4, -Math.PI / 2, -1.5 * Math.PI, true);
            slot.closePath();
            face.holes.push(slot);
          }
          // y, z in the shape's plane; its thickness along x, inboard of the outer face
          const g = plateExtrude(face, T, 0.04, 4);
          g.rotateX(Math.PI / 2).rotateZ(Math.PI / 2);
          g.translate(s > 0 ? xOut - T : xOut, 0, 0);
          const t = bar.x1 - bar.x0;
          const out: THREE.BufferGeometry[] = [g, chamferBoxAt(t - T, w, T, (bar.x0 + bar.x1) / 2 - (s * T) / 2, (p.y0 + p.y1) / 2, zb + p.h - T / 2, 0.04)];
          // gussets under the flange
          for (const y of [p.y0 + 0.1, p.y1 - 0.1]) out.push(chamferBoxAt(t - T, 0.2, p.h - T, (bar.x0 + bar.x1) / 2 - (s * T) / 2, y, zb + (p.h - T) / 2, 0.03));
          return out;
        }),
      ),
    );
  }
}

/** two cables beside a rail, tied down */
function loomParts(r: { y: number; a0: number; a1: number }): THREE.BufferGeometry[] {
  const s = Math.sign(r.y);
  const y = r.y + s * (RAIL_W / 2 + 0.14);
  const z = BB_DECK_Z + 0.1;
  const [a, b] = [r.a0 + 0.3, r.a1 - 0.3];
  const p = [0, 1].map((k) => {
    const dz = k * 0.13;
    const pts: [number, number, number][] = [[a, y - s * 0.3, z + RAIL_H], [a + 0.5, y, z + dz + 0.05]];
    for (let x = a + 1.6; x < b - 1.2; x += 1.6) pts.push([x, y + s * (k ? -0.03 : 0.03), z + dz]);
    pts.push([b - 0.5, y, z + dz + 0.05], [b, y - s * 0.3, z + RAIL_H]);
    return paint(cable(pts, 0.085, 16), k ? '#a8272d' : BLACK);
  });
  for (let x = a + 1.4; x < b - 1; x += 2.2) p.push(paint(chamferBoxAt(0.12, 0.26, 0.36, x, y, z + 0.08, 0.03), '#d5dae0'));
  return p;
}

/** half the camera's length along the rail, and its top (level with the end bars) */
const CAM_HX = 0.75;
const CAM_TOP = BB_DECK_Z + BB_END_BAR_H;
/** where a camera fits on a rail, clear of every mechanism and turret sweep: the end nearest the
 *  front first */
function cameraSpot(spec: RobotSpec, rails: readonly { y: number; a0: number; a1: number }[]): { x: number; y: number } | null {
  const keep = [...bbChassisKeepOuts(spec), ...intakeArmKeepOuts(spec)].filter((k) => k.z0 < CAM_TOP && k.z1 > BB_DECK_Z);
  for (const r of rails) {
    for (const x of [r.a1 - CAM_HX - 0.15, r.a0 + CAM_HX + 0.15]) {
      if (r.a1 - r.a0 < 2 * CAM_HX + 0.3) continue;
      const hit = keep.some((k) => {
        const dx = Math.max(0, Math.abs(x - k.cx) - CAM_HX - (k.hx ?? 0));
        const dy = Math.max(0, Math.abs(r.y - k.cy) - RAIL_W / 2 - (k.hy ?? 0));
        return Math.hypot(dx, dy) < (k.r ?? 0) + 0.2;
      });
      if (!hit) return { x, y: r.y };
    }
  }
  return null;
}
/** a webcam on a bent bracket, looking out over the side */
function cameraParts(c: { x: number; y: number }): THREE.BufferGeometry[] {
  const s = Math.sign(c.y);
  const z0 = BB_DECK_Z + RAIL_H;
  const zc = CAM_TOP - 0.45;
  return [
    paint(chamferBoxAt(0.7, 0.6, 0.08, c.x, c.y, z0 + 0.04 + BB_PROUD, 0.02), ALU),
    paint(chamferBoxAt(0.5, 0.08, zc - z0 - 0.1, c.x, c.y - s * 0.22, (zc + z0) / 2, 0.02), ALU),
    paint(chamferBoxAt(CAM_HX * 2, 0.36, 0.78, c.x, c.y + s * 0.02, zc, 0.12), '#1b1e23'),
    paint(rod(0.25, 0.14, 'y', c.x, c.y + s * 0.26, zc, 16), '#3a4049'),
    paint(rod(0.17, 0.06, 'y', c.x, c.y + s * 0.34, zc, 14), '#0d1524'),
    paint(rod(0.05, 0.02, 'y', c.x + 0.5, c.y + s * 0.21, zc + 0.15, 6), '#dfe6ee'),
  ];
}

/** the closed back plate's hardware, under 0.1 in proud: corner angles, screws, the power switch */
function backParts(spec: RobotSpec): THREE.BufferGeometry[] {
  const x = -spec.length / 2;
  const hy = spec.width / 2 - 0.75;
  const out: THREE.BufferGeometry[] = [];
  const screw = (y: number, z: number): void => void out.push(paint(rod(0.15, 0.08, 'x', x - 0.04, y, z, 8), '#2b3038'));
  for (const s of [1, -1]) {
    out.push(paint(chamferBoxAt(0.05, 0.42, 3.2, x - 0.025, s * hy, 2.2, 0.01), ALU));
    for (const z of [0.95, 2.2, 3.45]) screw(s * hy, z);
  }
  const n = Math.max(2, Math.round((2 * hy) / 3.2));
  for (let i = 1; i < n; i++) for (const z of [0.55, 3.9]) screw((i / n - 0.5) * 2 * hy, z);
  // the main switch, in its plate
  const y = hy - 1.7;
  out.push(paint(chamferBoxAt(0.05, 1.7, 1.2, x - 0.025, y, 2.2, 0.01), '#1b1e23'));
  out.push(paint(chamferBoxAt(0.04, 0.62, 0.86, x - 0.075, y + 0.35, 2.2, 0.01), '#c22a2a'));
  out.push(paint(chamferBoxAt(0.04, 0.5, 0.34, x - 0.075, y - 0.42, 2.2, 0.01), '#d5dae0'));
  return out;
}

/** DRESS a finished High group. `renderRobots.ts` calls it last; imports never reach it. */
export function dressRobot(group: THREE.Group, spec: RobotSpec, id: number, alliance: Alliance, accent: string): void {
  const windows = bbDeckWindows(spec);
  const add = (name: string, geo: THREE.BufferGeometry, mat: THREE.Material, family: Parameters<typeof tag>[1], shadow = false): THREE.Mesh => {
    const m = shadow ? cast(new THREE.Mesh(geo, mat), family) : tag(new THREE.Mesh(geo, mat), family);
    m.name = `robot:${id}:kit:${name}`;
    group.add(m);
    return m;
  };

  // the deck's clear panels, flush inside their windows
  if (windows.length) {
    const g = framePart(`kit:poly|${deckKey(spec)}`, () => windows.map((w) => new THREE.ShapeGeometry(pathOf(new THREE.Shape(), w, false), 5).translate(0, 0, BB_DECK_Z - 0.06)));
    add('panel', g, polyMat(), 'poly').renderOrder = -1; // under the decal, which writes depth
  }

  // the channel rails
  const rails = deckRails(spec);
  if (rails.length) {
    const g = framePart(`kit:rails|${rails.map((r) => `${f(r.y)}:${f(r.a0)}:${f(r.a1)}`).join(',')}`, () =>
      rails.map((r) => chamferBoxAt(r.a1 - r.a0, RAIL_W, RAIL_H, (r.a0 + r.a1) / 2, r.y, BB_DECK_Z + RAIL_H / 2, 0.04)),
    );
    add('rails', g, holedMat('#b4bcc6', 0.38, 0.45), 'alu', true);
  }

  // one mesh in several colours: the wiring loom, the camera and the back plate's hardware
  const loom = rails.filter((r) => r.a1 - r.a0 > 3);
  const cam = cameraSpot(spec, rails);
  const back = !!group.getObjectByName(`robot:${id}:endplate:back`);
  if (loom.length || cam || back) {
    const key = `kit:fit|${loom.map((r) => `${f(r.y)}:${f(r.a0)}:${f(r.a1)}`).join(',')}|${cam ? `${f(cam.x)}:${f(cam.y)}` : ''}|${back ? `${f(spec.length)}:${f(spec.width)}` : ''}`;
    add('fit', framePart(key, () => [...loom.flatMap(loomParts), ...(cam ? cameraParts(cam) : []), ...(back ? backParts(spec) : [])]), mixMat(), 'nylon');
  }
  dressBars(group, spec, id);
  dressIntake(group);
  dressRamp(group);
  group.traverse((o) => {
    // the wheel's tread is its first mesh, the hub its second (`buildIntake`)
    if (/^robot:sideroller:[a-z]+:[lr]$/.test(o.name)) (o.children[0] as THREE.Mesh).geometry = framePart('kit:tread', () => [finTread()]);
  });
  dressTube(group, id);

  const held: HeldSite[] = [];
  group.userData.kitHeld = held;
  const launcher = bbLauncherOf(spec, 0);
  const shot = spec.sandbox?.shot ?? 'backspin';
  let which: 0 | 1 = 0;
  for (const t of [...group.children]) {
    if (t.name === 'bb-turret') {
      dressRing(t, spec, which, accent);
      dressHead(t.userData.axle as THREE.Object3D, which, alliance, shot);
      const pick = launcher.kind === 'twinturret' ? (which ? 'nectar' : 'pollen') : 'next';
      held.push(heldSite(t.userData.head as THREE.Object3D, pick, 1, () => [0, 0, 1]));
      which = 1;
    } else if (t.name === 'bb-fixed-shooter') {
      const axle = t.getObjectByName('bb-fixed-axle');
      if (axle) dressHead(axle, 0, alliance, shot);
      const head = t.getObjectByName('bb-fixed-head');
      if (head) held.push(heldSite(head, 'next', 1, () => [0, 0, 1]));
    }
  }
  if (launcher.kind === 'dumper') dressDumper(group, spec, launcher.mount);
  // the tyre, each at its own head's width
  group.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || m.name !== 'bb-turret-flywheel') return;
    m.geometry.computeBoundingBox();
    const { min, max } = m.geometry.boundingBox!;
    const w = max.y - min.y;
    const r = max.z;
    m.geometry = framePart(`kit:tyre|${f(w)}${r < BB_FLYWHEEL_R - 0.01 ? `|${f(r)}` : ''}`, () => [ribbedTyre(r, w)]);
  });
}

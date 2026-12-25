/**
 * THE HIGH CHASSIS: the side plates' machined finish and hardware, the pocketed deck and its smoked
 * covers, the end panels, the front chevron, the Box Tube and the dumper. High, Ultra and Extreme
 * only, in the bay's lazy chunk; `renderKit.ts`'s `dressRobot` calls it.
 *
 * THE RULE (owner, 2026-12-25: "The details are extremely forced"): every part here holds, turns,
 * guides or drives something you can see, and joins what it holds. The layout of a plate is
 * `renderRobots.ts`'s, shared with Low; this file adds what bolts to it.
 */
import * as THREE from 'three';
import type { RobotSpec } from '../../../types';
import { clampCosmetics } from '../../../cosmetics';
import {
  BB_BOX_TUBE_DRUM_R,
  BB_BOX_TUBE_DRUM_T,
  BB_BOX_TUBE_PLATE_GAP,
  BB_BOX_TUBE_PLATE_T,
  BB_BOX_TUBE_SECTIONS,
  BB_DECK_Z,
  bbBodyLift,
  BB_DUMP_SEAT_PITCH,
  BB_LAUNCH_Z0,
  bbHead,
} from '../config';
import { bbShooterEdgeOf, edgeGeom, turretRadius, type BbMountPos } from '../mounts';
import { bbIsTurreted, bbLauncherOf } from '../mechs';
import { bbSpecKey } from '../specKey';
import { bbChassisKeepOuts, bbFrontMarks, bbRailGaps, bbRailSegments } from '../parts';
import {
  BB_DECK_T,
  BB_DRIVE_MOTOR,
  BB_PLATE_BAND,
  BB_PLATE_T,
  BB_RAKE_X,
  BB_RAKE_Z,
  BB_SIDE_PLATE_Z,
  BB_SIGN_H,
  BB_SIGN_W,
  BB_TOP_CAP_Z,
  bbCapSpan,
  bbTopCapBand,
  intakeArmKeepOuts,
  MM,
  SCREW,
  solidMat,
  BB_PROUD,
  type BbPt,
  bbDeckOutline,
  bbEndBars,
  bbGuardBand,
  bbInnerHalfWidth,
  bbRakes,
  bbSidePlate,
  bbSidePlateWheels,
  butterflyTraction,
  chamferBoxAt,
  clipLine,
  filletPoly,
  framePart,
  plateExtrude,
  polyPath,
  sidePlateGeo,
  tag,
  trussCell,
  turnedPart,
} from './renderRobots';
import { heldSite, type HeldSite, kitMat, mixMat, paint, PRINT, rod, STEEL } from './renderKit';

const f = (v: number): string => v.toFixed(3);

// ── the metal ────────────────────────────────────────────────────────────────────────────────

/** machined aluminium on High's standard material, tinted per face (`machined`) */
const aluMat = (): THREE.MeshStandardMaterial => kitMat('machined', { color: '#dfe4ea', vertexColors: true, roughness: 0.38, metalness: 0.62 });
/** the satin face of a plate, and what a cutter left bright: its edges and pocket walls. Near white,
 *  because Extreme's finish multiplies them by the metal's own colour. */
const FACE = new THREE.Color('#e0e3e6');
const EDGE = new THREE.Color('#ffffff');
/** a plate's faces satin and every cut edge bright. `ax` is the axis the plate is thin along. */
function machined(g: THREE.BufferGeometry, ax: 0 | 1 | 2): THREE.BufferGeometry {
  const n = g.getAttribute('normal');
  const c = new Float32Array(n.count * 3);
  for (let i = 0; i < n.count; i++) (Math.abs(n.getComponent(i, ax)) > 0.95 ? FACE : EDGE).toArray(c, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}
const DARK_STEEL = '#565d66';
/** a button-head screw standing on a face at `at`, out along `s`·axis */
function bolt(at: readonly [number, number, number], ax: 'x' | 'y' | 'z', s: 1 | -1, r = 0.15): THREE.BufferGeometry {
  const g = turnedPart([[0, r], [0.08, r * 0.62], [0.08, 0]], 9).rotateZ(Math.PI / 2);
  if (s < 0) g.rotateX(Math.PI);
  if (ax === 'x') g.rotateZ(-Math.PI / 2);
  else if (ax === 'z') g.rotateX(Math.PI / 2);
  return paint(g.translate(...at), DARK_STEEL);
}
const slab = (pts: readonly BbPt[], holes: readonly (readonly BbPt[])[], t: number, c = 0.03): THREE.BufferGeometry => {
  const s = polyPath(new THREE.Shape(), pts, false);
  for (const h of holes) s.holes.push(polyPath(new THREE.Path(), h, true));
  return plateExtrude(s, t, c, 4);
};
/** `slab` standing in the x–z plane, `t` thick from `y` toward `+y` */
const slabXZ = (pts: readonly BbPt[], holes: readonly (readonly BbPt[])[], t: number, y: number, c = 0.03): THREE.BufferGeometry =>
  slab(pts, holes, t, c).rotateX(Math.PI / 2).translate(0, y + t, 0);

// ── the side plates ──────────────────────────────────────────────────────────────────────────

const STANDOFF_R = 0.17;
/** a round post along y whose ends are inside what it joins */
const post = (r: number, len: number, x: number, y: number, z: number): THREE.BufferGeometry => paint(new THREE.CylinderGeometry(r, r, len, 12, 1, true).translate(x, y, z), '#d3d8dd');
/** where a standoff ties the outer plate to the inner one, `[u, v]`: on the chords, at the truss's
 *  nodes, clear of every wheel */
export function bbStandoffs(spec: RobotSpec): BbPt[] {
  const wheels = bbSidePlateWheels(spec);
  if (!wheels.length) return [];
  const tr = spec.drivetrain === 'butterfly' ? wheels.flatMap((w) => butterflyTraction(spec, w.x) ?? []).map((t) => ({ x: t.x, r: 1.95 })) : [];
  const all = [...wheels.map((w) => ({ ...w, z: w.r })), ...tr.map((t) => ({ ...t, z: t.r }))];
  const hl = spec.length / 2;
  const top = BB_SIDE_PLATE_Z[1] - BB_PLATE_BAND / 2;
  const bot = BB_SIDE_PLATE_Z[0] + BB_PLATE_BAND / 2;
  const [front, rear] = bbRakes(spec);
  const at: BbPt[] = [[0, bot], [hl - 0.5, bot], [-hl + 0.5, bot], [0, top]];
  for (const s of [1, -1] as const) {
    at.push([s * 3.0, bot], [s * 3.0, top]);
    if (!(s > 0 ? front : rear)) at.push([s * (hl - 0.5), top]);
  }
  return at.filter(([u, v]) => all.every((w) => Math.hypot(u - w.x, v - w.z) > w.r + STANDOFF_R + 0.12));
}

function plateParts(spec: RobotSpec): THREE.BufferGeometry[] {
  const hw = spec.width / 2;
  const hl = spec.length / 2;
  const { bosses } = bbSidePlate(spec, 'high');
  const off = bbStandoffs(spec);
  const gap = hw - BB_PLATE_T - (bbInnerHalfWidth(spec) + BB_PLATE_T);
  const out: THREE.BufferGeometry[] = [];
  const classic = clampCosmetics(spec).plate === 'classic';
  // the web beside the sign, where its panel is bolted
  const zs = BB_DECK_Z / 2;
  for (const s of [1, -1] as const) {
    out.push(machined(sidePlateGeo(spec, 'high').translate(0, s * (hw - BB_PLATE_T / 2), 0), 1));
    for (const [u, v] of off) {
      out.push(post(STANDOFF_R, gap, u, s * (hw - BB_PLATE_T - gap / 2), v), bolt([u, s * hw, v], 'y', s));
    }
    // no inner plate to tie to: the plate is bolted to the cross members' ends
    if (!off.length) for (const e of [1, -1]) for (const dx of [0.45, 0.95]) out.push(bolt([e * (hl - dx), s * hw, BB_SIDE_PLATE_Z[1] - 0.45], 'y', s));
    for (const b of bosses) {
      // the axle's flanged bearing, and the hex shaft in it
      const race = (r0: number, r1: number, t: number, hex: string): THREE.BufferGeometry =>
        paint(turnedPart([[t, 0], [t, r0], [t, r1 - 0.03], [t - 0.03, r1], [0, r1]].reverse().map(([a, r]): [number, number] => [a, r]), 18).rotateZ(s > 0 ? Math.PI / 2 : -Math.PI / 2).translate(b.u, s * hw, b.v), hex);
      out.push(race(0.1, 0.42, 0.06, '#dfe3e7'), race(0.1, 0.29, 0.075, '#43494f'));
      out.push(paint(rod(0.17, 0.2, 'y', b.u, s * (hw + 0.02), b.v, 6), '#c9ced4'));
    }
    // the sign's own panel, a plain sheet
    const w = BB_SIGN_W / 2 + (classic ? 0.36 : 0);
    const h = BB_SIGN_H / 2 + (classic ? 0.05 : 0);
    out.push(machined(chamferBoxAt(w * 2, 0.045, h * 2, 0, s * (hw - 0.0025), zs, 0.01), 1));
    if (classic) for (const u of [1, -1]) for (const v of [1, -1]) out.push(bolt([u * (BB_SIGN_W / 2 + 0.19), s * (hw + 0.02), zs + v * 0.95], 'y', s, 0.12));
  }
  return out;
}

// ── the deck ─────────────────────────────────────────────────────────────────────────────────

interface Rect {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}
/** a deck pocket cell's smallest side, its margin inside the frame's ends, and the web between two (in) */
const WIN_MIN = 1.5;
const WIN_END = 1.2;
const WIN_WEB = 0.55;
/** the flange of deck a turret's ring is bolted to */
const RING_FLANGE = 0.35;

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
  // the chevron is painted on the deck, so there is deck under it
  const a = bbFrontMarks(spec).arrow;
  if (a) boxes.push({ x0: a.base - 0.25, x1: a.apex + 0.1, y0: a.cy - a.half - 0.25, y1: a.cy + a.half + 0.25 });
  return { discs, boxes };
}

/** `r` less every box, as rectangles with a web between them */
function carve(r0: Rect, boxes: readonly Rect[]): Rect[] {
  let free = [r0];
  for (const b of boxes) {
    free = free
      .flatMap((r) => {
        if (b.x1 <= r.x0 || b.x0 >= r.x1 || b.y1 <= r.y0 || b.y0 >= r.y1) return [r];
        const x0 = Math.max(r.x0, b.x0) + WIN_WEB / 2;
        const x1 = Math.min(r.x1, b.x1) - WIN_WEB / 2;
        return [
          { ...r, x1: b.x0 - WIN_WEB / 2 },
          { ...r, x0: b.x1 + WIN_WEB / 2 },
          { x0, x1, y0: r.y0, y1: b.y0 },
          { x0, x1, y0: b.y1, y1: r.y1 },
        ];
      })
      .filter((r) => r.x1 - r.x0 >= WIN_MIN && r.y1 - r.y0 >= WIN_MIN);
  }
  return free;
}

const WINDOWS = new Map<string, BbPt[][]>();
/** THE DECK'S POCKETS over the bay, in the side plates' language: a turret's ring is a boss with a
 *  web to each corner of its half of the deck, and what is left is a zigzag truss. Clear of
 *  everything that stands on it. CCW, unfilleted, in the robot frame. EXPORTED for the RENDER lane. */
export function bbDeckWindows(spec: RobotSpec): BbPt[][] {
  const key = bbSpecKey(spec);
  const hit = WINDOWS.get(key);
  if (hit) return hit;
  const hl = spec.length / 2 - WIN_END;
  const hy = bbInnerHalfWidth(spec) - 0.25;
  const { discs, boxes } = standing(spec);
  const full: Rect = { x0: -hl, x1: hl, y0: -hy, y1: hy };
  let zones: { r: Rect; d?: (typeof discs)[number] }[] = [{ r: full, d: discs[0] }];
  if (discs.length > 1) {
    // each turret owns the half of the bay on its side
    const ax = Math.abs(discs[0].y - discs[1].y) >= Math.abs(discs[0].x - discs[1].x) ? 'y' : 'x';
    const mid = (discs[0][ax] + discs[1][ax]) / 2;
    zones = discs.map((d) => ({ d, r: d[ax] > mid ? { ...full, [`${ax}0`]: mid + WIN_WEB / 2 } : { ...full, [`${ax}1`]: mid - WIN_WEB / 2 } }));
  }
  const out: BbPt[][] = [];
  for (const { r: zone, d } of zones) {
    const at = (r: Rect): boolean => !!d && d.x > r.x0 && d.x < r.x1 && d.y > r.y0 && d.y < r.y1;
    // a disc whose centre is outside the piece it cuts is cut as its box
    const cut = carve(zone, boxes).flatMap((r) => (d && !at(r) ? carve(r, [{ x0: d.x - d.r, x1: d.x + d.r, y0: d.y - d.r, y1: d.y + d.r }]) : [r]));
    for (const r of cut) {
      const w = r.x1 - r.x0;
      const h = r.y1 - r.y0;
      if (d && at(r)) out.push(...trussCell([r.x0, r.x1, r.y0, r.y1], { u: d.x, v: d.y, r: d.r }, 0, 12, WIN_WEB));
      else if (w >= h) out.push(...trussCell([r.x0, r.x1, r.y0, r.y1], null, Math.max(1, Math.round((w / h) * 0.9)), 1, WIN_WEB));
      // taller than wide: the same zigzag, turned
      else out.push(...trussCell([r.y0, r.y1, r.x0, r.x1], null, Math.max(1, Math.round((h / w) * 0.9)), 1, WIN_WEB).map((P) => P.map(([u, v]): BbPt => [v, u]).reverse()));
    }
  }
  const kept = out.filter((P) => P.reduce((t, a, i) => t + a[0] * P[(i + 1) % P.length][1] - P[(i + 1) % P.length][0] * a[1], 0) > 1.4);
  if (WINDOWS.size > 128) WINDOWS.clear();
  WINDOWS.set(key, kept);
  return kept;
}
const deckHoles = (spec: RobotSpec): BbPt[][] => bbDeckWindows(spec).map((w) => filletPoly(w, 0.3, 3));

/** the bore a turret's ring is fed through (`buildTurret`'s own radius) */
function feedBores(spec: RobotSpec): { x: number; y: number; r: number }[] {
  const ring = turretRadius(spec);
  return standing(spec).discs.map((d, i) => ({ x: d.x, y: d.y, r: Math.min(bbHead(i > 0 ? 1 : 0).elemR + 0.25, Math.max(0.2, ring - 0.45)) }));
}
const deckKey = (spec: RobotSpec): string => `D${bbRakes(spec)}|${bbDeckWindows(spec).map((w) => w.map((p) => p.map(f).join(':')).join(';')).join(',')}`;

/** High's deck, in place of the plain slab: the same outline and planes, pocketed over the bay, and
 *  the same corner guards with their edges broken (`buildFrame`) */
export function kitDeck(spec: RobotSpec): { key: string; parts: () => THREE.BufferGeometry[] } {
  return {
    key: deckKey(spec),
    parts: () => {
      const bores = feedBores(spec).map((h) => Array.from({ length: 32 }, (_, i): BbPt => [h.x + h.r * Math.cos((i / 16) * Math.PI), h.y + h.r * Math.sin((i / 16) * Math.PI)]));
      const parts = [slab(bbDeckOutline(spec), [...deckHoles(spec), ...bores], BB_DECK_T, 0.05).translate(0, 0, BB_DECK_Z - BB_DECK_T)];
      const [y0, y1] = bbGuardBand(spec);
      const hl = spec.length / 2;
      const T = 0.2;
      bbRakes(spec).forEach((on, i) => {
        if (!on) return;
        const s = i ? -1 : 1;
        const z = BB_DECK_Z;
        const P: BbPt[] = [[s * hl, z - BB_RAKE_Z - T], [s * hl, z - BB_RAKE_Z], [s * (hl - BB_RAKE_X), z], [s * (hl - BB_RAKE_X), z - T]];
        for (const sy of [1, -1]) parts.push(slabXZ(s > 0 ? P : P.slice().reverse(), [], y1 - y0, sy > 0 ? y0 : -y1, 0.04));
        // the post under each end of the end bar (`barParts`)
        const at = (u: number): number => z - BB_RAKE_Z + (u * BB_RAKE_Z) / BB_RAKE_X - 0.04;
        const Q: BbPt[] = [[s * (hl - 0.7), at(0.7)], [s * (hl - 0.03), at(0.03)], [s * (hl - 0.03), z - 0.01], [s * (hl - 0.7), z - 0.01]];
        const y = Math.min(y1, spec.width / 2 - 1) - 0.45;
        for (const sy of [1, -1]) parts.push(slabXZ(s > 0 ? Q : Q.slice().reverse(), [], 0.2, sy * y - 0.1, 0.02));
      });
      return parts;
    },
  };
}

// ── the ends ─────────────────────────────────────────────────────────────────────────────────

/** AN END BAR: an upright with mitred ends on a foot screwed to the deck, braced by gussets. Over a
 *  raked corner it runs past the deck, onto a post on the guard (`kitDeck`). */
function barParts(spec: RobotSpec, b: ReturnType<typeof bbEndBars>['front']): THREE.BufferGeometry[] {
  const s = b.x1 > 0 ? 1 : -1;
  const x = s > 0 ? b.x1 : b.x0;
  const deep = b.x1 - b.x0;
  const raked = bbRakes(spec)[s > 0 ? 0 : 1];
  const [lim] = bbGuardBand(spec);
  const T = 0.26;
  const out: THREE.BufferGeometry[] = [];
  /** an x–z profile `[inboard from the outer face, up]`, `t` wide from `y` */
  const prof = (P: BbPt[], t: number, y: number, c: number): THREE.BufferGeometry => slabXZ(P.map(([u, v]): BbPt => [s * u, v]).slice()[s > 0 ? 'slice' : 'reverse'](), [], t, y, c).translate(x, 0, 0);
  for (const g of b.pieces) {
    const free = (y: number): boolean => !b.pieces.some((q) => q !== g && (Math.abs(q.y0 - y) < 1e-6 || Math.abs(q.y1 - y) < 1e-6));
    const m = Math.min(g.h * 0.4, (g.y1 - g.y0) / 4);
    const face: BbPt[] = [[g.y0, 0], [g.y1, 0], [g.y1 - (free(g.y1) ? m : 0), g.h], [g.y0 + (free(g.y0) ? m : 0), g.h]];
    // the upright, drawn in y–z and stood on the deck's edge
    out.push(slab(face, [], T, 0.04).rotateX(Math.PI / 2).rotateZ(Math.PI / 2).translate(s > 0 ? x - T : x, 0, 0));
    const f0 = raked ? Math.max(g.y0, -lim) : g.y0;
    const f1 = raked ? Math.min(g.y1, lim) : g.y1;
    if (f1 - f0 < 0.6) continue;
    out.push(chamferBoxAt(deep - T, f1 - f0 - 0.1, 0.14, x - s * (T + (deep - T) / 2), (f0 + f1) / 2, 0.07, 0.03));
    const n = Math.max(1, Math.round((f1 - f0) / 3.6));
    for (let i = 0; i < n; i++) {
      const y = f0 + ((f1 - f0) * (i + 0.5)) / n;
      out.push(prof([[-deep + 0.06, 0.13], [-T + 0.02, 0.13], [-T + 0.02, g.h * 0.86], [-T - 0.08, g.h * 0.86]], 0.16, y - 0.08, 0.02));
      for (const k of [-1, 1]) if ((f1 - f0) / n > 1.4) out.push(new THREE.CylinderGeometry(0.1, 0.14, 0.07, 8).rotateX(Math.PI / 2).translate(x - s * (T + (deep - T) / 2), y + k * 0.62, 0.175));
    }
  }
  return out;
}

/** A FULL END PLATE, closed (owner, 2026-09-21: it hides the bay), its outer face milled out in the
 *  side plates' triangles: a frame and webs standing on a thin sheet */
function endPlateParts(w: number, h: number, s: 1 | -1): THREE.BufferGeometry[] {
  const [u, v] = [w / 2, h / 2];
  const T = BB_PLATE_T;
  const pk = trussCell([-u + BB_PLATE_BAND, u - BB_PLATE_BAND, -v + BB_PLATE_BAND, v - BB_PLATE_BAND], null, Math.max(4, 2 * Math.round(w / 4.6)), 1).map((P) => filletPoly(P, 0.25, 3));
  const box: BbPt[] = [[-u, -v], [u, -v], [u, v], [-u, v]];
  // y–z faces; the webs outward
  const stand = (g: THREE.BufferGeometry, x: number): THREE.BufferGeometry => g.rotateX(Math.PI / 2).rotateZ(Math.PI / 2).translate(x, 0, 0);
  const face = 0.13;
  return [stand(slab(box, pk, face, 0.03), s > 0 ? T / 2 - face : -T / 2), stand(slab(box, [], T - face, 0), s > 0 ? -T / 2 : -T / 2 + face)];
}

// ─────────────────────────────────────────────────────────────────────────────
// CAP SCREWS — 2026-10-10
// ─────────────────────────────────────────────────────────────────────────────
/** goBILDA 2802-series M4 button head (zinc-plated steel): head Ø7.6 × 2.2 mm (ISO 7380 — APPROX,
 *  the series page gives the thread, not the head) */
export const BB_CAP_SCREW_R = (7.6 * MM) / 2;
export const BB_CAP_SCREW_H = 2.2 * MM;
/** 72 mm — three of goBILDA's 24 mm hole pitches — between screws on one cap */
export const BB_CAP_SCREW_PITCH = 72 * MM;
/** how far a screw stays in from the end of a cap piece (in) */
const CAP_SCREW_END = 0.4;

/**
 * WHERE THE TOP CAPS ARE SCREWED DOWN: on each cap piece's centreline, `BB_CAP_SCREW_PITCH` apart,
 * centred on the piece and `CAP_SCREW_END` in from its ends. A piece is re-cut against the
 * mechanisms with the height band raised by a head plus `BB_PROUD` (`bbRailGaps`), so a head never
 * stands in a part that only clears the cap itself. Only the caps: a head on a vertical outer face
 * would stand proud of the frame line, outside the footprint.
 */
export function bbCapFasteners(spec: RobotSpec): { x: number; y: number }[] {
  const keep = [...bbChassisKeepOuts(spec), ...intakeArmKeepOuts(spec)];
  const zBand: [number, number] = [BB_TOP_CAP_Z[0], BB_TOP_CAP_Z[1] + BB_CAP_SCREW_H + BB_PROUD];
  const out: { x: number; y: number }[] = [];
  for (const sy of [1, -1] as const) {
    const band = bbTopCapBand(spec, sy);
    const y = (band[0] + band[1]) / 2;
    for (const sg of bbRailSegments(...bbCapSpan(spec), bbRailGaps(keep, 'x', band, zBand))) {
      const span = sg.a1 - sg.a0 - 2 * CAP_SCREW_END;
      if (span < 0) continue;
      const n = Math.floor(span / BB_CAP_SCREW_PITCH + 1e-9) + 1;
      const mid = (sg.a0 + sg.a1) / 2;
      for (let i = 0; i < n; i++) out.push({ x: mid + (i - (n - 1) / 2) * BB_CAP_SCREW_PITCH, y });
    }
  }
  return out;
}

/** the cap screws as one merged mesh, or `null` when a build has none. Casts no
 *  shadow: a 0.3-in head is under a texel of the sun's map. */
function buildCapFasteners(spec: RobotSpec, id: number): THREE.Mesh | null {
  const at = bbCapFasteners(spec);
  if (!at.length) return null;
  const key = `capScrews|${at.map((p) => `${p.x.toFixed(3)}:${p.y.toFixed(3)}`).join(',')}`;
  const geo = framePart(key, () =>
    at.map((p) => {
      // a low frustum: the button head's dome, read at a few pixels, with its flat top
      const g = new THREE.CylinderGeometry(BB_CAP_SCREW_R * 0.62, BB_CAP_SCREW_R, BB_CAP_SCREW_H, 8);
      g.rotateX(Math.PI / 2);
      g.translate(p.x, p.y, BB_TOP_CAP_Z[1] + BB_CAP_SCREW_H / 2);
      return g;
    }),
  );
  const mesh = tag(new THREE.Mesh(geo, solidMat(SCREW, 0.45, 0.5)), 'steel');
  mesh.name = `robot:${id}:fasteners`;
  return mesh;
}

/** THE HIGH CHASSIS on a finished group */
export function dressChassis(group: THREE.Object3D, spec: RobotSpec, id: number): void {
  // the covers, flush in the deck's pockets
  const wins = bbDeckWindows(spec);
  if (wins.length) {
    const g = framePart(`kit:cover|${deckKey(spec)}`, () => deckHoles(spec).map((w) => new THREE.ShapeGeometry(polyPath(new THREE.Shape(), w, false)).translate(0, 0, BB_DECK_Z - 0.06)));
    const m = tag(new THREE.Mesh(g, kitMat('smoke', { color: '#20262d', roughness: 0.18, metalness: 0, transparent: true, opacity: 0.5, depthWrite: false })), 'poly');
    m.name = `robot:${id}:kit:cover`;
    m.renderOrder = -1; // under the decal, which writes depth
    group.add(m);
  }
  const plates = group.getObjectByName('robot:frame:plates') as THREE.Mesh | undefined;
  if (plates) {
    plates.geometry = framePart(`kit:plates|${spec.length}|${spec.width}|${spec.drivetrain}|${bbRakes(spec)}|${clampCosmetics(spec).plate === 'classic'}`, () => plateParts(spec));
    plates.material = aluMat();
  }
  const screws = buildCapFasteners(spec, id);
  if (screws) group.add(screws);
  const bars = bbEndBars(spec);
  for (const [name, b] of [['front', bars.front], ['rear', bars.rear]] as const) {
    const m = group.getObjectByName(`robot:${id}:${name}:bar`) as THREE.Mesh | undefined;
    if (m) m.geometry = framePart(`kit:bar|${name}|${spec.length}|${spec.width}|${bbRakes(spec)}|${b.pieces.map((g) => [g.y0, g.y1, g.h].map(f)).join('|')}`, () => barParts(spec, b));
  }
  for (const [end, s] of [['front', 1], ['back', -1]] as const) {
    const m = group.getObjectByName(`robot:${id}:endplate:${end}`) as THREE.Mesh | undefined;
    if (!m) continue;
    m.geometry.computeBoundingBox();
    const { min, max } = m.geometry.boundingBox!;
    const [w, h] = [max.y - min.y, max.z - min.z];
    m.geometry = framePart(`kit:end|${s}|${f(w)}|${f(h)}`, () => endPlateParts(w, h, s));
  }
}

// ── the dumper ───────────────────────────────────────────────────────────────────────────────

/** a belt round two pulleys in the x–z plane, `w` wide about `y` */
function beltLoop(a: BbPt, ra: number, b: BbPt, rb: number, w: number, y: number): THREE.BufferGeometry {
  const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const th = Math.atan2(b[1] - a[1], b[0] - a[0]);
  const loop = (k: number): BbPt[] => {
    const q = Math.acos((ra - rb) / d);
    const arc = (c: BbPt, r: number, a0: number, a1: number): BbPt[] => Array.from({ length: 13 }, (_, i): BbPt => [c[0] + (r + k) * Math.cos(a0 + ((a1 - a0) * i) / 12), c[1] + (r + k) * Math.sin(a0 + ((a1 - a0) * i) / 12)]);
    return [...arc(b, rb, th - q, th + q), ...arc(a, ra, th + q, th + 2 * Math.PI - q)];
  };
  return slabXZ(loop(0.09), [loop(0)], w, y - w / 2, 0);
}

/**
 * THE DUMPER: a bucket of one bent sheet between two pocketed arm plates, on a hex shaft in two
 * A-frames, driven by a 5203 on the deck through a belt to the shaft's pulley. In the plain one's
 * envelope and on its arm node (`buildDumper`, whose numbers these are).
 */
export function dressDumper(group: THREE.Object3D, spec: RobotSpec, mount: BbMountPos): void {
  const root = group.getObjectByName('robot:dumper');
  const arm = root?.userData.dumpArm as THREE.Object3D | undefined;
  if (!root || !arm) return;
  const { dist, span } = edgeGeom(spec, bbShooterEdgeOf({ shooterMount: mount }));
  const half = span * 0.86;
  const pivot = dist - Math.min(8, dist * 0.8);
  const len = dist - 0.7 - pivot;
  const shaftZ = BB_LAUNCH_Z0 + bbBodyLift(spec) - 2.3;
  const dz = 2.3;
  const key = `${f(half)}|${f(pivot)}|${f(len)}|${f(shaftZ)}`;
  const posts = root.children[0] as THREE.Mesh;
  const h = shaftZ - BB_DECK_Z;
  posts.geometry = framePart(`kit:dumpposts|${key}`, () => {
    const p: THREE.BufferGeometry[] = [paint(rod(0.2, half * 2 + 0.1, 'y', pivot, 0, shaftZ, 6), '#c9ced4')];
    // an A-frame each side: a boss for the shaft and one pocket between the legs
    const A = filletPoly([[-1.15, 0], [1.15, 0], [0.42, h + 0.42], [-0.42, h + 0.42]], 0.3, 4);
    const hole = trussCell([-1.2, 1.2, 0.35, h - 0.6], null, 1, 1, 0, (P) => clipLine(clipLine(P, [1.15, 0], [0.42, h + 0.42], 0.34), [-0.42, h + 0.42], [-1.15, 0], 0.34));
    const pocket = hole.length ? [filletPoly(clipLine(clipLine([[-1.2, 0.35], [1.2, 0.35], [1.2, h - 0.6], [-1.2, h - 0.6]], [1.15, 0], [0.42, h + 0.42], 0.34), [-0.42, h + 0.42], [-1.15, 0], 0.34), 0.2, 4)] : [];
    for (const s of [1, -1] as const) {
      p.push(machined(slabXZ(A, pocket, 0.2, s > 0 ? half - 0.2 : -half).translate(pivot, 0, BB_DECK_Z), 1));
      // its foot on the deck, and the bearing the shaft turns in
      p.push(machined(chamferBoxAt(2.1, 0.5, 0.12, pivot, s * (half - 0.45), BB_DECK_Z + 0.06, 0.03), 2));
      for (const x of [-0.8, 0.8]) p.push(bolt([pivot + x, s * (half - 0.45), BB_DECK_Z + 0.12], 'z', 1));
      p.push(paint(rod(0.36, 0.06, 'y', pivot, s * (half + 0.03), shaftZ, 24), '#dfe3e7'));
    }
    // the drive, inboard of the left arm: motor, its mount, the belt and the shaft's pulley
    const M = BB_DRIVE_MOTOR;
    const y = -(half - 1.35);
    const mz = BB_DECK_Z + 0.95;
    const mx = pivot - 0.2;
    const mount0 = y + 0.42;
    p.push(machined(slabXZ(filletPoly([[mx - 0.95, BB_DECK_Z], [mx + 0.95, BB_DECK_Z], [mx + 0.95, mz + 0.4], [mx + 0.4, mz + 0.95], [mx - 0.4, mz + 0.95], [mx - 0.95, mz + 0.4]], 0.15, 3), [], 0.16, mount0 - 0.08), 1));
    p.push(paint(rod(M.gearR, M.gearL, 'y', mx, mount0 + 0.08 + M.gearL / 2, mz, 24), '#c3c9cf'));
    p.push(paint(rod(M.canR, M.len - M.gearL, 'y', mx, mount0 + 0.08 + (M.len + M.gearL) / 2, mz, 24), '#2b313a'));
    p.push(paint(rod(0.36, 0.36, 'y', mx, y, mz, 20), '#aeb5bd'), paint(rod(0.16, 0.9, 'y', mx, y + 0.15, mz, 6), '#c9ced4'));
    p.push(paint(rod(0.62, 0.36, 'y', pivot, y, shaftZ, 28), '#aeb5bd'));
    p.push(paint(beltLoop([mx, mz], 0.36, [pivot, shaftZ], 0.62, 0.3, y), '#33383f'));
    return p;
  });
  posts.material = aluMat();
  const tray = arm.children[0] as THREE.Mesh;
  const floor = (x: number): number => dz - 1.5 + Math.tan(0.22) * (x - len / 2);
  const zTop = dz - 1.2 + BB_DUMP_SEAT_PITCH;
  const yp = half - 0.45;
  tray.geometry = framePart(`kit:tray|${key}`, () => {
    const p: THREE.BufferGeometry[] = [];
    // one arm plate a side: the pivot's boss, the bucket's wall and the lip, in one piece
    const S: BbPt[] = [[-0.45, -0.4], [0.1, -0.5], [len, floor(len) - 0.42], [len, floor(len) + 0.35], [len * 0.62, zTop], [0.15, zTop], [-0.45, 0.45]];
    const inset = (P: BbPt[]): BbPt[] => S.reduce((Q, a, i) => clipLine(Q, a, S[(i + 1) % S.length], 0.32), P);
    const pockets = trussCell([0.75, len, floor(0.4) - 0.2, zTop], null, Math.max(2, Math.round(len / 1.9)), 1, 0.32, inset).map((P) => filletPoly(P, 0.2, 4));
    for (const s of [1, -1] as const) {
      p.push(machined(slabXZ(filletPoly(S, 0.35, 4), pockets, 0.16, s > 0 ? yp - 0.08 : -yp - 0.08), 1));
      // the shaft drives it through a hub clamped to the plate
      p.push(paint(rod(0.42, 0.14, 'y', 0, s * (yp - 0.15), 0, 20), '#aeb5bd'));
      for (const [x, z] of [[len - 0.3, floor(len) - 0.12], [0.45, zTop - 0.3], [len * 0.62 - 0.1, zTop - 0.25]] as BbPt[]) p.push(bolt([x, s * (yp + 0.08), z], 'y', s, 0.13));
    }
    // the bucket: one bare sheet (a dark fill goes black on `aluMat`), up the back, round a bend and out along the floor to the lip
    const back = 0.42;
    const R = 1.1;
    const lineAt = floor(back + R);
    const top: BbPt[] = [[back, zTop - 0.15]];
    for (let i = 0; i <= 8; i++) {
      const u = i / 8;
      const [q0, q1, q2]: BbPt[] = [[back, floor(back) + R], [back, floor(back) + 0.1], [back + R, lineAt + 0.1]];
      top.push([0, 1].map((k) => (1 - u) ** 2 * q0[k] + 2 * u * (1 - u) * q1[k] + u * u * q2[k]) as BbPt);
    }
    top.push([len - 0.05, floor(len - 0.05) + 0.1]);
    const t = 0.1;
    const under = top.map(([x, z], i): BbPt => {
      const a = top[Math.max(0, i - 1)];
      const b = top[Math.min(top.length - 1, i + 1)];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      return [x + ((b[1] - a[1]) / l) * t, z - ((b[0] - a[0]) / l) * t];
    });
    p.push(paint(slabXZ([...under, ...top.slice().reverse()], [], (yp - 0.09) * 2, -(yp - 0.09), 0.02), '#a9b1ba'));
    // round standoffs tie the plates: under the lip, and along the back's top edge
    for (const [x, z] of [[len - 0.3, floor(len - 0.3) - 0.2], [back - 0.02 - 0.2, zTop - 0.32]] as BbPt[]) p.push(post(0.17, yp * 2 - 0.16, x, 0, z));
    return p;
  });
  tray.material = aluMat();
  // four across the floor, against the back wall
  const pitch = Math.min(3.75, (yp * 2 - 0.4) / 4);
  (group.userData.kitHeld as HeldSite[]).push(
    heldSite(arm, 'all', 4, (i, r) => {
      const x = 0.55 + r;
      return [x, (i - 1.5) * pitch, floor(x) + 0.12 + r / Math.cos(0.22)];
    }),
  );
}

// ── the box tube ─────────────────────────────────────────────────────────────────────────────

/** THE BOX TUBE'S STRING, end to end: off the spool, up the outside, over a pulley on the bearing
 *  block and down inside to the stage it pulls */
export function dressTube(group: THREE.Object3D, id: number): void {
  const m = group.getObjectByName(`robot:${id}:tube:s0`) as THREE.Mesh | undefined;
  if (!m) return;
  m.geometry.computeBoundingBox();
  const { max } = m.geometry.boundingBox!;
  const z1 = max.z;
  const w = BB_BOX_TUBE_SECTIONS[0];
  const g = framePart(`kit:string|${f(z1)}`, () => {
    const v0 = w / 2 + BB_BOX_TUBE_PLATE_GAP + BB_BOX_TUBE_PLATE_T;
    const yo = -(v0 + BB_BOX_TUBE_DRUM_T / 2); // the string, over the spool's middle
    const x = BB_BOX_TUBE_DRUM_R * 0.6;
    const r = 0.17;
    const yc = yo + r;
    const zc = z1 + 0.02;
    const p: THREE.BufferGeometry[] = [];
    const line = '#e8ebef';
    p.push(paint(rod(0.035, zc, 'z', x, yo, zc / 2, 6), line));
    const bend = new THREE.TorusGeometry(r, 0.035, 6, 10, Math.PI).rotateY(Math.PI / 2).translate(x, yc, zc);
    p.push(paint(bend, line), paint(rod(0.035, 0.4, 'z', x, yc + r, zc - 0.2, 6), line));
    // the pulley between two cheeks bolted to the bearing block
    p.push(paint(rod(r - 0.03, 0.09, 'x', x, yc, zc, 18), '#aeb5bd'));
    for (const s of [1, -1]) p.push(paint(chamferBoxAt(0.05, 0.42, 0.62, x + s * 0.085, yc + 0.02, zc - 0.1, 0.015), PRINT));
    p.push(paint(rod(0.05, 0.26, 'x', x, yc, zc, 8), STEEL));
    return p;
  });
  const k = tag(new THREE.Mesh(g, mixMat()), 'nylon');
  k.name = `robot:${id}:kit:tube`;
  // beside the base tube, which stands still in the pivot's frame
  k.position.copy(m.position);
  k.quaternion.copy(m.quaternion);
  (m.parent ?? m).add(k);
}

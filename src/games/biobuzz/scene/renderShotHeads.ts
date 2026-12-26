/**
 * WHAT A FLAT, A TOPSPIN OR A DEFLECTOR HEAD ADDS (`spec.sandbox.shot`), plain, and where a deflector's own
 * hardware stands in the body. A lazy chunk: only the sandbox has these. `renderRobots.ts` calls it
 * through `shotHeads()` (`renderLate.ts`), which this registers at the bottom.
 */
import * as THREE from 'three';
import type { RobotSpec, SandboxShot } from '../../../types';
import { BB_DEFL_CEIL, BB_DEFL_GUIDE, BB_DEFL_MAIN_Z, BB_DEFL_MOUNT_T, BB_DEFL_PLATE_T, BB_DEFL_ROD, bbDeflectorPlate, bbDeflectorRing, placeDeflector, type BbDeflectorBay } from './renderDeflector';
import { BB_DECK_Z, BB_FLYWHEEL_R, BB_HOOD_COMPRESSION, BB_HOOD_SIDE_CLEAR, BB_SHOOTER_PLATE_T, BB_SIDE_PLATE_BOTTOM_Z, BB_SIDE_PLATE_FRONT_X, BB_TURRET_AXLE_Z, type BbHeadDims, bbHead } from '../config';
import { bbFixedAxisLocal, bbFixedFacing } from '../robot';
import { ALU, ALU_DK, arcBand, BB_BELT_CLEAR, BB_BELT_W, BB_GUIDE_GAP, bbGuideFace, BB_HOOD_TAIL, BB_HOOD_SHEET, type BbWheelDetail, MOTOR, SWEEPER, TURRET_BARREL, bbPrinted, beltParts, bodyKey, cast, chamferBoxAt, plainRing, driveMotors, edgeFor, framePart, intakeBoxes, motorBox, plateExtrude, roundSeg, solidMat, wheelGeometry } from './renderRobots';
import { registerShots } from './renderLate';

const BAYS = new Map<string, (BbDeflectorBay | null)[]>();
/** where a deflector's wheel, motor and servos stand under the upper deck (`placeDeflector`), cached */
export function bbDeflectorBays(spec: RobotSpec): (BbDeflectorBay | null)[] {
  if (spec.sandbox?.shot !== 'deflector') return [];
  const key = bodyKey(spec);
  const hit = BAYS.get(key);
  if (hit) return hit;
  const out = placeDeflector(spec, [...driveMotors(spec).map(motorBox), ...intakeBoxes(spec)].map(([x0, x1, y0, y1, z0, z1]) => ({ x0, x1, y0, y1, z0, z1 })));
  if (BAYS.size > 96) BAYS.clear();
  BAYS.set(key, out);
  return out;
}

/** where a fixed deflector's pushrod comes through the deck, or null */
function bbDeflectorRodAt(spec: RobotSpec): { x: number; y: number } | null {
  const bay = bbDeflectorBays(spec)[0];
  if (!bay?.tiltSide) return null;
  const { elemR } = bbHead(0);
  const [c, a] = [bbFixedAxisLocal(spec), bbFixedFacing(spec)];
  const [x, y] = [(-BB_DEFL_ROD.x * elemR) / 1.4, bay.tiltSide * (elemR + BB_DEFL_ROD.y)];
  return { x: c.x + x * Math.cos(a) - y * Math.sin(a), y: c.y + x * Math.sin(a) + y * Math.cos(a) };
}

/** THE COUNTER ROLLERS, at rest: their radius, how far out they stand, and their angles about the
 *  axle. Their near faces lie on `hoodR`, where a plain hood's sheet is, and the last is as far down as
 *  one can be without standing in the feed at full elevation. */
export function bbCounterRollers(H: BbHeadDims): { r: number; R: number; at: number[] } {
  const r = H.elemR * 0.2;
  const R = H.hoodR + r;
  const first = Math.PI / 2 + (r + 0.04) / R;
  const last = (111.5 * Math.PI) / 180;
  return { r, R, at: [first, (first + last) / 2, last] };
}
/** THE LANES across a no spin head, each side of the middle: the two fixed rails run in the gaps between
 *  the rollers' sleeves, so a rail and a roller can stand at the same place round the arc */
export function bbRailLanes(H: BbHeadDims): { in: number; out: number; mid: number; side: number } {
  const [a, b] = [H.elemR * 0.24, H.elemR * 0.5];
  return { in: a, out: b, mid: a - 0.04, side: b + 0.04 };
}
/** one roller's sleeves `[from, to]` across the head */
export const bbSleeves = (H: BbHeadDims, end: number): [number, number][] => {
  const l = bbRailLanes(H);
  return [[-end, -l.side], [-l.mid, l.mid], [l.side, end]];
};
/** the steel a roller turns on: it passes behind the rails */
export const BB_ROLLER_SHAFT = 0.08;
/** a rail's depth */
const RAIL_T = 0.12;
/** A FIXED RAIL'S OUTLINE, axle frame: up from the turntable, round behind the element and on in a
 *  straight line, so that it stands clear of an 80° shot. An element rests on the pair's inner edges. */
export function bbRailOutline(H: BbHeadDims, n: number): [number, number][] {
  const r = H.pathR + Math.sqrt(H.elemR ** 2 - bbRailLanes(H).in ** 2);
  const [turn, end] = [(10 * Math.PI) / 180, (21.5 * Math.PI) / 180];
  const side = (q: number): [number, number][] => [
    [-q, BB_SIDE_PLATE_BOTTOM_Z],
    ...Array.from({ length: n + 1 }, (_, i): [number, number] => [-q * Math.cos((turn * i) / n), q * Math.sin((turn * i) / n)]),
    [-(q / Math.cos(end - turn)) * Math.cos(end), (q / Math.cos(end - turn)) * Math.sin(end)],
  ];
  return [...side(r), ...side(r + RAIL_T).reverse()];
}
/** the three rollers as `addHood` takes them, in one part, and how far out their cheeks reach */
function counterRollers(H: BbHeadDims, which: 0 | 1, detail: BbWheelDetail): { geo: THREE.BufferGeometry; cheekR: number } {
  const { r, R, at } = bbCounterRollers(H);
  const bar = (q: number, a: number, b: number, th: number): THREE.BufferGeometry => new THREE.CylinderGeometry(q, q, b - a, roundSeg(detail, 9, 18)).translate(R * Math.cos(th), (a + b) / 2, R * Math.sin(th));
  const geo = framePart(`hoodRollers:${which}|${detail}`, () => at.flatMap((th) => [
    // its ends are in the cheeks
    new THREE.CylinderGeometry(BB_ROLLER_SHAFT, BB_ROLLER_SHAFT, H.elemR * 2, 6, 1, true).translate(R * Math.cos(th), 0, R * Math.sin(th)), ...bbSleeves(H, H.elemR).map(([a, b]) => bar(r, a, b, th))]));
  return { geo, cheekR: R + r * 0.6 };
}

/** where the topspin wheel stands in the arm's frame (`x` along the shot at rest, `z` up): over the
 *  element as it leaves, pressing it by the hood's own compression. The half inch behind the lip keeps
 *  the head within a standard one's height. */
export function bbTopWheel(H: BbHeadDims): { x: number; z: number } {
  return { x: -0.5, z: H.pathR + BB_FLYWHEEL_R + H.elemR - BB_HOOD_COMPRESSION };
}
/**
 * THE TOPSPIN GUIDE, a section in the axle frame: a wall up the front of the feed, then round over the
 * pivot. The hood tilts about that same pivot, so the wheel faces this surface square on, the same
 * distance off, at every angle, and the surface under the exit always points along the shot. The motor is
 * inside the bend; the block under it is bolted to the turntable.
 */
export function bbNose(H: BbHeadDims, n: number): [number, number][] {
  const r = H.pathR - H.elemR;
  const arc = (q: number): [number, number][] => Array.from({ length: n + 1 }, (_, i): [number, number] => {
    const th = Math.PI - (i / n) * Math.PI * 0.78;
    return [q * Math.cos(th), q * Math.sin(th)];
  });
  const z = -0.92;
  return [[-r, BB_SIDE_PLATE_BOTTOM_Z], ...arc(r), ...arc(r - 0.13).reverse(), [0.13 - r, z], [0.32, z], [0.42, BB_SIDE_PLATE_BOTTOM_Z]];
}
/** the topspin head's entry sheet, about the pivot at rest: `hoodR` out, it turns the element in under the
 *  wheel. It starts clear of the tyre and its tail clears the turntable at full elevation. */
export const bbEntry = (H: BbHeadDims): { a0: number; cut: number } => {
  const w = bbTopWheel(H);
  const [d, r] = [Math.hypot(w.x, w.z), H.hoodR + BB_HOOD_SHEET];
  const a0 = Math.atan2(w.z, w.x) + Math.acos((d * d + r * r - (BB_FLYWHEEL_R + 0.06) ** 2) / (2 * d * r));
  return { a0, cut: a0 + 0.05 };
};
export const bbEntryTail = (H: BbHeadDims, r = H.hoodR + BB_HOOD_SHEET): number => (100 * Math.PI) / 180 + Math.asin((-BB_SIDE_PLATE_BOTTOM_Z - 0.08) / r);
/** THE BACK OF A TOPSPIN FEED: a wall under the wheel's sweep, and two uprights either side of the tyre that
 *  the entry sheet slides over, up to `horn` round the pivot, so that the feed is closed behind at every tilt */
export const BB_BACK_WALL = { top: -0.82, in: 0.6, horn: (148 * Math.PI) / 180, t: 0.2 } as const;
/** a section of it: as far as `top` (rad round the pivot), or the low part between the uprights */
export function bbBackWall(H: BbHeadDims, top: number | null, n: number): [number, number][] {
  const [f, b] = [H.hoodR + BB_GUIDE_GAP, H.hoodR + BB_GUIDE_GAP + BB_BACK_WALL.t];
  if (top === null) return [[-f, BB_SIDE_PLATE_BOTTOM_Z], [-f, BB_BACK_WALL.top], [-b, BB_BACK_WALL.top], [-b, BB_SIDE_PLATE_BOTTOM_Z]];
  return [...bbGuideFace(H, BB_GUIDE_GAP, top, n), ...bbGuideFace(H, BB_GUIDE_GAP + BB_BACK_WALL.t, top, n).reverse()];
}
/** THE PANEL ACROSS A TOPSPIN HEAD behind the wheel, at rest: its front face, bottom and top */
export function bbArmBack(H: BbHeadDims): { x: number; z0: number; z1: number } {
  const w = bbTopWheel(H);
  return { x: w.x - BB_FLYWHEEL_R - 0.2, z0: H.hoodR + 0.22, z1: w.z + 0.95 };
}
/** A TOPSPIN CHEEK, `[x, z, corner radius]`, CCW, at rest: one broad plate over the side of the element, the
 *  guide and the wheel, whose rim stands out of its top. Its back edge lies flat, just over the turntable, at
 *  full elevation. */
export function bbArmOutline(H: BbHeadDims): (readonly [number, number, number])[] {
  const w = bbTopWheel(H);
  /** a point of that edge, `x` along the turntable from the pivot */
  const back = (x: number, r: number): readonly [number, number, number] => {
    const [c, q] = [Math.cos((80 * Math.PI) / 180), Math.sin((80 * Math.PI) / 180)];
    return [x * c - 1.5 * q, -x * q - 1.5 * c, r];
  };
  return [[0.62, -1.02, 0.75], [1.16, 0.1, 0.9], [w.x + 1.28, w.z + 1.25, 1.2], back(-(w.z + 1.38), 1), back(H.elemR - H.axleX - 1.15, 0.5), [-1.12, -0.2, 0.9], [-0.62, -1.02, 0.75]];
}
/** THE FIXED PLATE EITHER SIDE OF A TOPSPIN HEAD, `[x, z, corner radius]`, CCW: from its foot on the turntable
 *  (`f0` to `f1`) up past the pivot, and round it at the back as far out as the wheel's bearing lets it, so
 *  the cheeks turn behind it and no tilt opens a gap between the two */
export function bbTiltPlate(H: BbHeadDims, f0: number, f1: number, plain = false): (readonly [number, number, number])[] {
  const w = bbTopWheel(H);
  const r = Math.hypot(w.x, w.z) - 0.56;
  const [a, b] = [(131 * Math.PI) / 180, Math.PI + Math.asin(0.95 / r)];
  return [
    // the plain one runs on in front, to the three braces every plain head has
    ...(plain ? [[f1, BB_SIDE_PLATE_BOTTOM_Z, 0], [f1, 0.5, 0.5]] as const : [[f1, BB_SIDE_PLATE_BOTTOM_Z, 0.04], [f1 + 0.2, BB_SIDE_PLATE_BOTTOM_Z + 0.3, 0.3], [0.85, -1.2, 0.9], [1.3, 0.1, 1.1]] as const),
    [0.9, 1.3, 1.1],
    // its top corner is a long round one, so it takes the place of the next two points
    ...[0, 3, 4, 5, 6, 7, 8, 9].map((i): readonly [number, number, number] => [r * Math.cos(a + ((b - a) * i) / 9), r * Math.sin(a + ((b - a) * i) / 9), i ? 0 : 1.1]),
    [f0, BB_SIDE_PLATE_BOTTOM_Z, 0.04],
  ];
}
/** an outline's corners cut to their radii in two steps, for the plain plates */
function eased(o: readonly (readonly [number, number, number])[]): [number, number][] {
  return o.flatMap(([x, z, r], i): [number, number][] => {
    if (r < 0.1) return [[x, z]];
    const at = (q: readonly [number, number, number]): [number, number] => {
      const l = Math.hypot(q[0] - x, q[1] - z);
      const k = Math.min(r, l * 0.49) / l;
      return [x + (q[0] - x) * k, z + (q[1] - z) * k];
    };
    const [p, n] = [at(o[(i + o.length - 1) % o.length]), at(o[(i + 1) % o.length])];
    return [p, [(p[0] + n[0] + 2 * x) / 4, (p[1] + n[1] + 2 * z) / 4], n];
  });
}

/**
 * THE DEFLECTOR'S HINGE, in the axle frame. The element rises on `x = −pathR` and must leave along
 * the exit ray at every elevation, which puts the plate's face on a line that moves with θ. Those
 * lines have an envelope, and this is its point at θ = 55°: hinged here the face stays within 0.19 in
 * (POLLEN) of the right line from 30° to 80°, and `bbDeflectorSlide` is the rest.
 */
export function bbDeflectorHinge(H: BbHeadDims): { x: number; z: number } {
  const phi = (72.5 * Math.PI) / 180;
  const c = Math.cos(phi);
  const s = Math.sin(phi);
  const along = (H.pathR * c) / (s * s);
  const face = -H.pathR / s - H.elemR;
  return { x: along * c + face * s, z: along * s - face * c };
}

/** how far the plate's pins slide in the ribs' slots, square to the plate, for a hood at `p`: under 0.2 in
 *  from 30° to 80° (and back again below that), which puts the face against the element where it turns at every
 *  angle and not only at 55° */
export function bbDeflectorSlide(H: BbHeadDims, p: number): number {
  const q = Math.max(p, Math.PI / 3 - p);
  const al = Math.PI / 4 + q / 2;
  const h = bbDeflectorHinge(H);
  const up = H.pathR * Math.cos(q) + ((H.pathR * (Math.sin(q) - 1)) / Math.cos(q)) * Math.sin(q);
  return (H.pathR + h.x) * Math.sin(al) + (up - h.z) * Math.cos(al) + H.elemR - 0.08;
}

/** a deflector plate's two ends, from its hinge along it (on a POLLEN head) */
export const BB_DEFL_FACE = [-2.3, 1.05] as const;
/** THE CHUTE an element goes up from the ring to the plate, head frame: a tube, open at the front over
 *  `lip`, its back stopping just under the plate's lower edge */
export function bbDeflectorChute(H: BbHeadDims, z0: number): { r: number; lip: number; top: number } {
  const up = bbDeflectorHinge(H).z + BB_TURRET_AXLE_Z - BB_DECK_Z;
  return { r: H.elemR + 0.07, lip: z0 + 0.45, top: up + BB_DEFL_FACE[0] * (H.elemR / 1.4) * Math.sin((85 * Math.PI) / 180) - 0.14 };
}
/** ...and its two parts, `t` thick: the collar all round and the back half */
export function deflectorChute(H: BbHeadDims, z0: number, t: number, seg: number): THREE.BufferGeometry[] {
  const { r, lip, top } = bbDeflectorChute(H, z0);
  const arc = (a: number, h: number): THREE.BufferGeometry => {
    const s = new THREE.Shape();
    s.absarc(0, 0, r + t, a, 2 * Math.PI - a, false);
    s.absarc(0, 0, r, 2 * Math.PI - a, a, true);
    s.closePath();
    return plateExtrude(s, h, 0, seg).translate(0, 0, z0);
  };
  return [arc(0.001, lip - z0), arc(Math.PI / 2 - 0.12, top - z0)];
}

/** a convex-or-not plate from an outline in the x–z plane (CCW), `t` thick, y ∈ [−t, 0] */
function polyPlate(pts: readonly (readonly [number, number])[], t: number, c: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  pts.forEach(([x, z], i) => (i ? shape.lineTo(x, z) : shape.moveTo(x, z)));
  shape.closePath();
  return plateExtrude(shape, t, c, 1).rotateX(Math.PI / 2);
}

/** WHAT A HEAD'S GUIDES ARE that do not tilt, plain: a no spin head's two rails, or topspin's guide over
 *  its pivot, the wall behind the feed and the rod its arm turns on */
function shotStill(H: BbHeadDims, which: 0 | 1, detail: BbWheelDetail, shot: 'topspin' | 'flat'): THREE.Mesh[] {
  const part = (name: string, mat: THREE.Material, family: Parameters<typeof cast>[1], parts: () => THREE.BufferGeometry[]): THREE.Mesh => {
    const mesh = cast(new THREE.Mesh(framePart(`${shot}:${name}:${which}|${detail}`, parts), mat), family);
    mesh.name = name;
    return mesh;
  };
  const z0 = BB_SIDE_PLATE_BOTTOM_Z;
  if (shot === 'flat') {
    const { in: a, out: b } = bbRailLanes(H);
    const x = -H.hoodR - 0.36;
    return [part('bb-turret-throat', solidMat(ALU, 0.35, 0.55), 'alu', () => [
      ...([1, -1] as const).map((s) => polyPlate(bbRailOutline(H, 2), b - a, 0).translate(0, s > 0 ? b : -a, 0)),
      // the sill they stand on, under everything the hood sweeps
      polyPlate([[x, z0], [-H.hoodR, z0], [-H.hoodR, z0 + 0.2], [x, z0 + 0.2]], H.plateGap, 0).translate(0, H.plateGap / 2, 0),
    ])];
  }
  const wide = H.elemR * 2 - 0.02;
  const horn = H.elemR - 0.01 - BB_BACK_WALL.in * H.elemR;
  return [
    part('bb-turret-shaft', solidMat(ALU, 0.3, 0.7), 'steel', () => [new THREE.CylinderGeometry(0.26, 0.26, H.tieSpan, roundSeg(detail, 8, 16))]),
    part('bb-shot-guide', solidMat(TURRET_BARREL, 0.35, 0.55), 'dark', () => [polyPlate(bbNose(H, 12), wide, 0).translate(0, wide / 2, 0)]),
    part('bb-turret-throat', solidMat(TURRET_BARREL, 0.35, 0.55), 'dark', () => [
      polyPlate(bbBackWall(H, null, 0), BB_BACK_WALL.in * H.elemR * 2, 0).translate(0, BB_BACK_WALL.in * H.elemR, 0),
      ...([1, -1] as const).map((s) => polyPlate(bbBackWall(H, BB_BACK_WALL.horn, 5), horn, 0).translate(0, s > 0 ? wide / 2 : horn - wide / 2, 0)),
      // the bar that ties the fixed plates together behind it
      polyPlate([[-H.hoodR - 0.7, z0], [-H.hoodR - 0.3, z0], [-H.hoodR - 0.3, z0 + 0.12], [-H.hoodR - 0.7, z0 + 0.12]], H.plateGap, 0).translate(0, H.plateGap / 2, 0),
    ]),
  ];
}

/** what a shot style tilts: the arm under the pitch node, or the deflector's plate, which the pitch
 *  node only names (`userData.deflector`) because it turns half as fast, about its own hinge */
function addShotArm(pitch: THREE.Group, H: BbHeadDims, which: 0 | 1, detail: BbWheelDetail, shot: Exclude<SandboxShot, 'backspin' | 'flat'>): void {
  const c = edgeFor(detail, 0.025);
  const part = (to: THREE.Object3D, name: string, mat: THREE.Material, family: Parameters<typeof cast>[1], parts: () => THREE.BufferGeometry[]): THREE.Mesh => {
    const mesh = cast(new THREE.Mesh(framePart(`${shot}:${name}:${which}|${detail}`, parts), mat), family);
    mesh.name = name;
    to.add(mesh);
    return mesh;
  };
  if (shot === 'deflector') {
    const h = bbDeflectorHinge(H);
    const k = H.elemR / 1.4;
    const node = new THREE.Group();
    node.name = 'bb-deflector';
    node.userData.at = (p: number): void => {
      const [d, al] = [bbDeflectorSlide(H, p), Math.PI / 4 + p / 2];
      node.position.set(h.x - d * Math.sin(al), 0, h.z + d * Math.cos(al));
    };
    pitch.userData.deflector = node;
    // built flat along +x with its face at local z 0.08, the middle of its slide, and its
    // edges turned down either side of the element
    const [a, b] = BB_DEFL_FACE;
    part(node, 'bb-defl-plate', solidMat(ALU, 0.4, 0.45), 'alu', () => [
      chamferBoxAt((b - a) * k, H.elemR * 2, 0.12, ((a + b) / 2) * k, 0, 0.14, c),
      ...[1, -1].map((s) => chamferBoxAt((b - a) * k, 0.08, 0.34, ((a + b) / 2) * k, s * (H.elemR - 0.04), -0.09, 0)),
    ]);
    // a pin either side: one across the head would be in the element's way
    part(node, 'bb-defl-pin', solidMat(ALU_DK, 0.35, 0.6), 'dark', () => [1, -1].map((s) => new THREE.CylinderGeometry(0.12, 0.12, 0.42, roundSeg(detail, 8, 16)).translate(0, s * (H.elemR + 0.13), 0)));
    return;
  }
  const w = bbTopWheel(H);
  const armW = H.plateGap / 2 - BB_HOOD_SIDE_CLEAR - H.elemR;
  part(pitch, 'bb-shot-arm', solidMat(ALU, 0.4, 0.45), 'alu', () => ([1, -1] as const).map((s) => polyPlate(eased(bbArmOutline(H)), armW, 0).translate(0, s > 0 ? H.elemR + armW : -H.elemR, 0)));
  // the sheet that turns the element in under the wheel, open down its middle where it passes the feed
  part(pitch, 'bb-turret-hood', solidMat(TURRET_BARREL, 0.35, 0.55), 'dark', () => {
    const [q, out, open] = [H.hoodR, H.hoodR + BB_HOOD_SHEET, BB_HOOD_TAIL.half * H.elemR];
    const { a0, cut } = bbEntry(H);
    const b = bbArmBack(H);
    return [
      arcBand(q, out, a0, cut, H.elemR * 2, 0, 0, 2),
      ...([1, -1] as const).map((s) => arcBand(q, out, cut, bbEntryTail(H), H.elemR - open, (s * (H.elemR + open)) / 2, 0, 4)),
      chamferBoxAt(0.1, H.elemR * 2, b.z1 - b.z0, b.x - 0.05, 0, (b.z0 + b.z1) / 2, 0),
    ];
  });
  const tyre = new THREE.Mesh(wheelGeometry(BB_FLYWHEEL_R, H.elemR, roundSeg(detail, 14, 36)), solidMat(SWEEPER, 0.45, 0.2));
  tyre.name = 'bb-turret-flywheel';
  tyre.position.set(w.x, 0, w.z);
  pitch.add(cast(tyre, 'rubber'));
  const beltY = H.plateGap / 2 + BB_SHOOTER_PLATE_T + BB_BELT_CLEAR + BB_BELT_W / 2;
  const end = beltY + BB_BELT_W / 2 + 0.1;
  part(pitch, 'bb-shot-hub', solidMat(ALU_DK, 0.35, 0.6), 'dark', () => [
    new THREE.CylinderGeometry(0.5, 0.5, H.elemR + 0.06, roundSeg(detail, 12, 24)).translate(w.x, 0, w.z),
    new THREE.CylinderGeometry(0.2, 0.2, end + H.elemR + 0.3, roundSeg(detail, 8, 16)).translate(w.x, (end - H.elemR - 0.3) / 2, w.z),
    new THREE.CylinderGeometry(0.2, 0.2, end - H.plateGap / 2, roundSeg(detail, 8, 16)).translate(0, (end + H.plateGap / 2) / 2, 0),
  ]);
  // the motor is on the pivot, so the belt keeps its length at every tilt
  const turn = Math.atan2(w.z, -w.x);
  part(pitch, 'bb-turret-belt', solidMat(ALU_DK, 0.55, 0.3), 'belt', () => beltParts(Math.hypot(w.x, w.z), beltY, detail).map((g) => g.rotateY(turn)));
}

/** THE DEFLECTOR, plain: a ring and two ribs on the head, and under the deck, on the chassis, the wheel
 *  between its two plates with its motor and the guide across from it */
function addDeflector(group: THREE.Group, head: THREE.Group, spec: RobotSpec, which: 0 | 1, turreted: boolean, detail: BbWheelDetail, print: string): void {
  const H = bbHead(which);
  const G = bbDeflectorRing(which, spec);
  const bay = bbDeflectorBays(spec)[which];
  const part = (to: THREE.Object3D, name: string, mat: THREE.Material, family: Parameters<typeof cast>[1], key: string, parts: () => THREE.BufferGeometry[]): THREE.Mesh => {
    const mesh = cast(new THREE.Mesh(framePart(`${name}:${which}|${detail}|${key}`, parts), mat), family);
    mesh.name = name;
    to.add(mesh);
    return mesh;
  };
  const top = turreted ? BB_DEFL_MAIN_Z[1] : BB_DEFL_MOUNT_T;
  const r = turreted ? G.rp : H.elemR + 1;
  bbPrinted(part(head, 'bb-defl-ring', solidMat(print, 0.6, 0), 'nylon', `${r.toFixed(3)}|${turreted}`, () => [plainRing(G.bore, r, top, roundSeg(detail, 10, 18))]), print, 'bb-defl-ring');
  const rib = bbDeflectorRib(H, top);
  bbPrinted(part(head, 'bb-defl-rib', solidMat(print, 0.6, 0), 'nylon', `${turreted}`, () => [...([1, -1] as const).map((s) => polyPlate(rib, 0.18, 0).translate(0, s * (H.elemR + 0.16) + 0.09, 0)), ...deflectorChute(H, top, 0.14, roundSeg(detail, 8, 24))]), print, 'bb-defl-rib');
  if (!bay) return;
  const node = new THREE.Group();
  node.name = 'bb-deflector-bay';
  node.rotation.z = bay.yaw;
  group.add(node);
  const { wheel: w, motor: m, gap } = bay;
  const key = [w.r, m.x, bay.side].map((v) => v.toFixed(3)).join();
  part(node, 'bb-defl-side', solidMat(ALU, 0.4, 0.45), 'alu', key, () => ([1, -1] as const).map((s) => polyPlate(bbDeflectorPlate(bay, H.elemR).map(([x, z]) => [x, z] as const), BB_DEFL_PLATE_T, 0).translate(0, s > 0 ? gap + BB_DEFL_PLATE_T : -gap, 0)));
  const tyre = new THREE.Mesh(wheelGeometry(w.r, H.elemR, roundSeg(detail, 14, 36)), solidMat(SWEEPER, 0.45, 0.2));
  tyre.name = 'bb-defl-wheel';
  tyre.position.set(w.x, 0, w.z);
  node.add(cast(tyre, 'rubber'));
  part(node, 'bb-defl-motor', solidMat(MOTOR, 0.5, 0.4), 'dark', key, () => [
    new THREE.CylinderGeometry(0.73, 0.73, 4.13, roundSeg(detail, 12, 28)).translate(m.x, bay.side * (gap - 4.13 / 2), m.z),
    new THREE.CylinderGeometry(0.16, 0.16, gap * 2 + 0.6, roundSeg(detail, 8, 16)).translate(w.x, 0, w.z),
  ]);
  part(node, 'bb-defl-guide', solidMat(TURRET_BARREL, 0.35, 0.55), 'dark', key, () => [chamferBoxAt(0.12, gap * 2, BB_DEFL_GUIDE - w.z + BB_DEFL_CEIL, -(H.elemR + 0.08), 0, (BB_DEFL_CEIL + w.z - BB_DEFL_GUIDE) / 2, 0)]);
}
/** a rib's corners in the head frame: from the ring at `z0` up to the plate's hinge */
export function bbDeflectorRib(H: BbHeadDims, z0: number): (readonly [number, number])[] {
  const k = H.elemR / 1.4;
  const h = bbDeflectorHinge(H);
  const [x, z] = [h.x + H.axleX, h.z + BB_TURRET_AXLE_Z - BB_DECK_Z];
  return [[-1.45 * k, z0], [0.55 * k, z0], [0.5 * k, z0 + 0.5], [x + 0.32, z + 0.05], [x + 0.18, z + 0.3], [x - 0.18, z + 0.3], [x - 0.32, z + 0.05], [-1.45 * k, z0 + 1]];
}

registerShots({
  counter: counterRollers,
  arm: addShotArm,
  still: shotStill,
  yoke: (c, H) => polyPlate(eased(bbTiltPlate(H, -3.9, BB_SIDE_PLATE_FRONT_X, true)), BB_SHOOTER_PLATE_T, c),
  deflector: addDeflector,
  bays: bbDeflectorBays,
  rodAt: bbDeflectorRodAt,
});

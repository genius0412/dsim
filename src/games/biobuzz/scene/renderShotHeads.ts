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
import { ALU, ALU_DK, BB_BELT_CLEAR, BB_BELT_W, type BbWheelDetail, MOTOR, SWEEPER, TURRET_BARREL, bbPrinted, beltParts, bodyKey, cast, chamferBoxAt, plainRing, driveMotors, edgeFor, framePart, intakeBoxes, motorBox, plateExtrude, roundSeg, solidMat, wheelGeometry } from './renderRobots';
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
 *  axle. Their near faces lie on `hoodR`, where a plain hood's sheet is. */
export function bbCounterRollers(H: BbHeadDims): { r: number; R: number; at: number[] } {
  const r = H.elemR * 0.2;
  const R = H.hoodR + r;
  const step = (2 * r + 0.05) / R;
  return { r, R, at: [0, 1, 2].map((i) => Math.PI / 2 + (r + 0.04) / R + i * step) };
}
/** ...as `addHood` takes them: the three in one part, and how far out their cheeks reach */
function counterRollers(H: BbHeadDims, which: 0 | 1, detail: BbWheelDetail): { geo: THREE.BufferGeometry; cheekR: number } {
  const { r, R, at } = bbCounterRollers(H);
  const geo = framePart(`hoodRollers:${which}|${detail}`, () => at.map((th) => new THREE.CylinderGeometry(r, r, H.elemR * 2, roundSeg(detail, 10, 18)).translate(R * Math.cos(th), 0, R * Math.sin(th))));
  return { geo, cheekR: R + r * 0.6 };
}

/** where the topspin wheel stands in the arm's frame (`x` along the shot at rest, `z` up): over the
 *  element, pressing it by the hood's own compression, and a little behind the exit lip, so that at
 *  full elevation it is at the back of the head and clears the turntable */
export function bbTopWheel(H: BbHeadDims): { x: number; z: number } {
  return { x: -1, z: H.pathR + BB_FLYWHEEL_R + H.elemR - BB_HOOD_COMPRESSION };
}

/**
 * THE DEFLECTOR'S HINGE, in the axle frame. The element rises on `x = −pathR` and must leave along
 * the exit ray at every elevation, which puts the plate's face on a line that moves with θ. Those
 * lines have an envelope, and this is its point at θ = 55°: hinged here the face stays within 0.17 in
 * (POLLEN) of the right line from 30° to 80°.
 */
export function bbDeflectorHinge(H: BbHeadDims): { x: number; z: number } {
  const phi = (72.5 * Math.PI) / 180;
  const c = Math.cos(phi);
  const s = Math.sin(phi);
  const along = (H.pathR * c) / (s * s);
  const face = -H.pathR / s - H.elemR;
  return { x: along * c + face * s, z: along * s - face * c };
}

/** a convex-or-not plate from an outline in the x–z plane (CCW), `t` thick, y ∈ [−t, 0] */
function polyPlate(pts: readonly (readonly [number, number])[], t: number, c: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  pts.forEach(([x, z], i) => (i ? shape.lineTo(x, z) : shape.moveTo(x, z)));
  shape.closePath();
  return plateExtrude(shape, t, c, 1).rotateX(Math.PI / 2);
}

/** topspin's fixed side plate, axle frame: the arm tilts back over it, so it is a yoke round the pivot */
const TILT_YOKE: readonly (readonly [number, number])[] = [[BB_SIDE_PLATE_FRONT_X, 0.9], [-0.3, 0.9], [-0.88, 0.35], [-0.88, BB_SIDE_PLATE_BOTTOM_Z], [BB_SIDE_PLATE_FRONT_X, BB_SIDE_PLATE_BOTTOM_Z]];

/** the plain rod an arm pivots on, plate to plate */
function shotRod(H: BbHeadDims, which: 0 | 1, detail: BbWheelDetail): THREE.Mesh {
  const geo = framePart(`shotRod:${which}|${detail}`, () => [new THREE.CylinderGeometry(0.26, 0.26, H.tieSpan, roundSeg(detail, 8, 16))]);
  const rod = new THREE.Mesh(geo, solidMat(ALU, 0.3, 0.7));
  rod.name = 'bb-turret-shaft';
  return cast(rod, 'steel');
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
    node.position.set(h.x, 0, h.z);
    pitch.userData.deflector = node;
    // built flat along +x with its face at local z 0.08, half the hinge's error behind the pin
    part(node, 'bb-defl-plate', solidMat(ALU, 0.4, 0.45), 'alu', () => [chamferBoxAt(3 * k, H.elemR * 2, 0.12, -0.65 * k, 0, 0.14, c)]);
    part(node, 'bb-defl-pin', solidMat(ALU_DK, 0.35, 0.6), 'dark', () => [new THREE.CylinderGeometry(0.12, 0.12, H.elemR * 2 + 0.6, roundSeg(detail, 8, 16))]);
    return;
  }
  const w = bbTopWheel(H);
  const armW = H.plateGap / 2 - BB_HOOD_SIDE_CLEAR - H.elemR;
  const guideZ = H.pathR - H.elemR - 0.03;
  const cheeks: [number, number][] = [[0.8, 1.2], [0.05, guideZ + 1.6], [w.x + 0.75, w.z + 0.2], [w.x + 0.4, w.z + 0.6], [w.x - 0.5, w.z + 0.6], [w.x - 0.8, w.z - 0.4], [w.x - 0.3, guideZ + 1.4], [-1.5, guideZ + 0.2], [-0.6, -0.5], [0.6, -0.5]];
  part(pitch, 'bb-shot-arm', solidMat(ALU, 0.4, 0.45), 'alu', () => ([1, -1] as const).map((s) => polyPlate(cheeks, armW, 0).translate(0, s > 0 ? H.elemR + armW : -H.elemR, 0)));
  // the guide the element runs over, dropping away at the back where it comes in
  part(pitch, 'bb-shot-guide', solidMat(TURRET_BARREL, 0.35, 0.55), 'dark', () => [
    chamferBoxAt(1.7, H.elemR * 2, 0.14, -0.15, 0, guideZ - 0.07, c),
    chamferBoxAt(0.62, H.elemR * 2, 0.14, -0.31, 0, -0.07, c).rotateY(-0.35).translate(-0.98, 0, guideZ),
  ]);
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
  bbPrinted(part(head, 'bb-defl-rib', solidMat(print, 0.6, 0), 'nylon', `${turreted}`, () => ([1, -1] as const).map((s) => polyPlate(rib, 0.18, 0).translate(0, s * (H.elemR + 0.16) + 0.09, 0))), print, 'bb-defl-rib');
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
  rod: shotRod,
  yoke: (c) => polyPlate(TILT_YOKE, BB_SHOOTER_PLATE_T, c),
  deflector: addDeflector,
  bays: bbDeflectorBays,
  rodAt: bbDeflectorRodAt,
});

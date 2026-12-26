/**
 * THE HOODED FLYWHEEL SHOOTER: turret, fixed, POLLEN and NECTAR. Low and Medium draw it as it is here; High hangs
 * its pocketed plates on the same nodes (`renderKitShooter.ts`).
 *
 * Every length the sim also knows is `config.ts`'s (`BbHeadDims`), and `bbMuzzleLocal` (`robot.ts`) is the
 * one function that turns an elevation into a release. Nothing here re-derives either.
 *
 * THE NODES ARE AN INTERFACE (`sync`, `poseHood`, the RENDER lane):
 *  · `bb-turret-head`, the YAW: its origin on the ring's axis at deck height.
 *  · `bb-turret-axle`, fixed on it: `(axleX, 0, BB_TURRET_AXLE_Z)`, the frame every θ in `config.ts` is
 *    measured in, +x the shot at rest, θ counter-clockwise. The element comes up the ring's axis and meets
 *    the wheel at θ = 180°.
 *  · `bb-turret-pitch`, the ELEVATION: at the axle's own origin, with the hood and `bb-turret-exit`, the
 *    muzzle, and nothing else.
 *
 * WHAT IS DRAWN, and it is a short list (owner, 2026-12-26: "YOu are using way too many motors"):
 *  · TWO FLYWHEEL MOTORS on a single launcher and one on each head of a double turret, behind the feed, each
 *    face-bolted to the plate the wheel turns in and on the one belt that turns it.
 *  · NO TURRET DRIVE. The servo and both gears are under the top panel ("Turret does not have the servo on
 *    top. Usually its below the top plate"), 1:1, so what stands on the deck is a bearing and its table.
 *  · THE HOOD IS A CURVED SHELL THAT SLIDES ROUND THE WHEEL'S AXIS, on two pins a side in a slot in each plate. No
 *    servo, gear or linkage is drawn on any head (owner, 2026-12-26: "Your hood design with the servo is honestly
 *    ugly and incorrect. ... or just get rid of it and simplify").
 *  · NO WIRES and no part that holds, turns or guides nothing.
 */
import * as THREE from 'three';
import type { RobotSpec, SandboxShot } from '../../../types';
import {
  BB_DECK_Z,
  BB_DEG,
  BB_FLYWHEEL_R,
  bbHead,
  BB_HOOD_SIDE_CLEAR,
  BB_SIDE_PLATE_BOTTOM_Z,
  BB_TURRET_AXLE_Z,
  BB_TURRET_PITCH_MIN,
  BB_TURRET_PLATE_T,
  BB_TURRET_PLATE_TOP_Z,
  BB_TURRET_RING_H,
  bbUpperDeckZ,
  type BbHeadDims,
} from '../config';
import { bbLauncherOf } from '../mechs';
import { turretLocal, turretRadius, type BbMountPos } from '../mounts';
import { bbFixedAxisLocal, bbFixedFacing, bbFixedHood, bbHoodTravel, bbMuzzleLocal } from '../robot';
import { hull } from './renderIntakeLay';
import { shotHeads } from './renderLate';
import {
  ALU,
  ALU_DK,
  type BbWheelDetail,
  cast,
  chamferBoxAt,
  framePart,
  mixMat,
  MOTOR,
  paint,
  plateExtrude,
  solidMat,
  SWEEPER,
} from './renderRobots';

export type HeadPt = [number, number];
/** the bare end of a motor, and a pulley */
export const BRIGHT = '#c3c9d0';

/** ONE compliant wheel, centred (owner, 2026-09-19: "there should just be one in the center"), half an
 *  element wide, black whatever the cosmetics say (owner, 2026-09-21: "keep the flywheel black") */
const BB_FLYWHEEL_W_FRAC = 0.5;
/** the side plates, 3 mm */
export const BB_HEAD_PLATE_T = 0.125;
export const BB_BELT_W = 0.24;
const BB_BELT_T = 0.09;
/** the pulleys on the wheel's shaft and on a motor's */
export const PULLEY_WHEEL = 0.55;
export const PULLEY_MOTOR = 0.42;
/** a flywheel motor: across, and how long. It lies between the plates */
export const BB_HEAD_MOTOR_R = 0.73;
export const BB_HEAD_MOTOR_L = 3;
/** the hood's lip, straight up over the wheel in its own frame */
const TH_EXIT = Math.PI / 2;

/** the top of every hood's travel, 80 degrees, as an angle round the axle */
const MOST = 100 * BB_DEG;
const polar = (r: number, th: number): HeadPt => [r * Math.cos(th), r * Math.sin(th)];
/** `n` steps of an arc about `(x, z)`, both ends in */
const arc = (r: number, from: number, to: number, n: number, x = 0, z = 0): HeadPt[] =>
  Array.from({ length: n + 1 }, (_, i): HeadPt => {
    const [a, b] = polar(r, from + ((to - from) * i) / n);
    return [x + a, z + b];
  });
export const ring = (x: number, z: number, r: number, n: number): HeadPt[] => arc(r, 0, 2 * Math.PI, n, x, z).slice(1);

/** HOW MANY MOTORS TURN ONE FLYWHEEL (owner, 2026-12-26: "all shooters have two motors unless it is double
 *  turret in which case it has to be one motor each") */
export const bbShooterMotors = (spec: RobotSpec): 1 | 2 => (bbLauncherOf(spec, 0).kind === 'twinturret' ? 1 : 2);

/** HOW FAR A HOOD IS DRAWN TO MOVE, rad: a build's own travel, and on one that solves its shot what the solve asks of it.
 *  Over the whole field that is 52° to 80° at the HIVE and down to 23° for a pass (`robot/shooter`), not the 0° its
 *  travel starts from. The plates' slots are this long and no longer. */
export function bbDrawnHood(spec: RobotSpec): { lo: number; hi: number } {
  const { lo, hi, own } = bbHoodTravel(spec);
  return { lo: own || spec.flywheel !== undefined ? lo : Math.max(lo, 22 * BB_DEG), hi: Math.min(hi, 80 * BB_DEG) };
}

/** ONE HEAD FROM THE SIDE, axle frame `[x, z]`, the same on every tier */
export interface HeadLay {
  /** the flywheel motors' shafts */
  motors: HeadPt[];
  /** the slot either plate has for the hood: how far out, from and to, and half its width */
  slot: { r: number; a0: number; a1: number; w: number };
  /** where the hood's two pins stand in its own frame (none on a counter-roller hood: its shafts are the pins) */
  pins: number[];
  /** the plates' feet, front and back, and the rods between them */
  foot: [number, number];
  ties: HeadPt[];
  /** the turntable's radius, which is the bearing's; `bbTable` is its outline */
  disc: number;
}
/** everything on a hood is inside this far past `hoodR`, and the guide behind it */
const GUIDE_BACK = 0.28;
export function headLay(H: BbHeadDims, n: 1 | 2, shot: SandboxShot, { lo, hi }: { lo: number; hi: number }, ringR: number): HeadLay {
  const z0 = BB_SIDE_PLATE_BOTTOM_Z;
  const flat = shot === 'flat';
  const er = H.elemR * 0.2;
  // the guide and the pins turn inside the element's own radius beside it, so the plates need not follow the hood up
  const r = flat ? H.hoodR + er : H.pathR + 0.1;
  // the lower pin comes down to just over the turntable at 80 degrees
  const low = MOST + Math.asin((-z0 - 0.36) / r);
  const pins = flat ? [] : [low - 20 * BB_DEG, low];
  const [f, b] = flat ? [Math.PI / 2 + (er + 0.04) / r, 111.5 * BB_DEG] : pins;
  const most = Math.PI + Math.asin((-z0 - 0.3) / r);
  // the motors stand one over the other just clear of all that swings, as low as the turntable lets them
  const m = H.hoodR + (flat ? 2 * er + 0.06 : GUIDE_BACK) + 0.05 + BB_HEAD_MOTOR_R;
  const zm = z0 + BB_HEAD_MOTOR_R + 0.05;
  const a = Math.PI + Math.asin(-zm / m);
  const motors = Array.from({ length: n }, (_, i) => polar(m, a - i * 2 * Math.asin((BB_HEAD_MOTOR_R + 0.03) / m)));
  const foot1 = Math.min(...motors.map((q) => q[0])) - BB_HEAD_MOTOR_R + 0.12;
  const foot0 = 0.75;
  return {
    motors,
    slot: { r, a0: Math.max(f + lo - 0.05, Math.PI / 2 + 0.1), a1: Math.min(b + hi + 0.05, most), w: 0.15 },
    pins,
    // (topspin's plates reach on back under its guide)
    foot: [foot0, shot === 'topspin' ? -3.9 : foot1],
    ties: [[foot0 - 0.15, z0 + 0.14], n === 2 ? [foot1, (motors[0][1] + motors[1][1]) / 2] : [foot1, z0 + 0.62 + BB_HEAD_MOTOR_R]],
    disc: ringR - 0.12,
  };
}

/** an outline (CCW) with holes in it, `t` thick, lying on z = 0 */
function slab(pts: readonly (readonly [number, number])[], t: number, holes: readonly (readonly (readonly [number, number])[])[] = [], c = 0): THREE.BufferGeometry {
  const at = (q: readonly (readonly [number, number])[]): THREE.Vector2[] => q.map(([x, y]) => new THREE.Vector2(x, y));
  const shape = new THREE.Shape(at(pts));
  for (const h of holes) shape.holes.push(new THREE.Path(at(h).reverse()));
  return plateExtrude(shape, t, c, 1);
}
/** ...and one in the x–z plane, from `y` to `t` below it */
export const polyPlate = (pts: Parameters<typeof slab>[0], t: number, y = 0, ...rest: [holes?: Parameters<typeof slab>[2], c?: number]): THREE.BufferGeometry => slab(pts, t, ...rest).rotateX(Math.PI / 2).translate(0, y, 0);
/** a bar across the head */
export function crossBar(r: number, y0: number, y1: number, x: number, z: number, seg: number): THREE.BufferGeometry {
  return new THREE.CylinderGeometry(r, r, y1 - y0, seg).translate(x, (y0 + y1) / 2, z);
}

/**
 * THE SURFACE THE ELEMENT RUNS ON, from the turntable to the lip, is three parts that nest: a fixed GUIDE behind the
 * feed, the hood's sheet, and between the two a LEAF as wide as the plates let it be. The hood is one thin sheet at
 * `hoodR`; the guide stands `BB_GUIDE_GAP` behind that face, straight up from the turret plate and then bent about the
 * axle as far as `BB_GUIDE_TOP`. Higher than that and it would stand in an 80° shot, and a longer hood would stand in
 * the feed there, so a shot flatter than `bbLeafFrom` would open a gap between the two. The hood draws the leaf out
 * after it from there on; every HIVE shot is steeper, and the leaf stays behind the guide.
 */
export const BB_HOOD_SHEET = 0.07;
export const BB_GUIDE_GAP = 0.15;
export const BB_GUIDE_TOP = 158 * BB_DEG;
/** how far down past the lip the sheet reaches: at the top of its travel its tail comes round under the element, which
 *  is on its way straight up there, and this is where it would dig in by 0.08 */
export const bbHoodTail = (H: BbHeadDims): number => MOST + Math.acos(1 - 0.08 / H.hoodR);
/** the leaf: how far behind `hoodR` its face is, how thick, and from where to where it stands at rest */
export const BB_LEAF = { gap: 0.095, t: 0.045, top: 160 * BB_DEG, end: 195 * BB_DEG, lap: 3 * BB_DEG } as const;
/** the hood's elevation below which it takes the leaf with it */
export const bbLeafFrom = (H: BbHeadDims): number => BB_LEAF.top + BB_LEAF.lap - bbHoodTail(H);
export function bbLeaf(H: BbHeadDims, n: number): HeadPt[] {
  const { top, end, t } = BB_LEAF;
  const r = H.hoodR + BB_LEAF.gap;
  return [...arc(r + t, top, end, n), ...arc(r, end, top, n)];
}
/** the hood runs on past the lip, straight along the shot */
const BB_HOOD_LIP = 0.3;
/** THE HOOD'S SHEET from the side, CCW: its face on `hoodR`, lip to tail */
export function bbHoodSheet(H: BbHeadDims, n: number): HeadPt[] {
  const at = (r: number): HeadPt[] => [[BB_HOOD_LIP, r], ...arc(r, TH_EXIT, bbHoodTail(H), n)];
  return [...at(H.hoodR + BB_HOOD_SHEET), ...at(H.hoodR).reverse()];
}
/** ONE OF ITS TWO CHEEKS, CCW: from the sheet's edge in to the pins, beside the element */
export function bbHoodCheek(H: BbHeadDims, { slot, pins }: HeadLay, n: number): HeadPt[] {
  const [top, low] = pins;
  const o = H.hoodR + BB_HOOD_SHEET;
  // clear of the turntable at 80 degrees
  const end = MOST + Math.asin((-BB_SIDE_PLATE_BOTTOM_Z - 0.16) / o);
  const lobe = (th: number, from: number, to: number): HeadPt[] => arc(0.27, th + from, th + to, n, ...polar(slot.r, th));
  return [
    [BB_HOOD_LIP, o],
    ...arc(o, TH_EXIT, end, n + 1),
    ...lobe(low, 1, Math.PI),
    ...lobe(top, Math.PI, Math.PI * 1.5),
    [BB_HOOD_LIP, H.hoodR - 0.12],
  ];
}

/** the guide's face `gap` behind `hoodR`, bottom to top, `[x, z]` in the axle frame */
export function bbGuideFace(H: BbHeadDims, gap: number, top: number, n: number): HeadPt[] {
  const r = H.hoodR + gap;
  return [[-r, BB_SIDE_PLATE_BOTTOM_Z], ...arc(r, Math.PI, top, n)];
}

/** THE FEED GUIDE from the side, CCW: that face, 3 mm of it, and a foot screwed down on the turntable */
export function bbGuide(H: BbHeadDims, n: number): HeadPt[] {
  const back = bbGuideFace(H, BB_GUIDE_GAP + 0.13, BB_GUIDE_TOP, n);
  const [x, z] = back[0];
  const foot: HeadPt[] = [[x, z + 0.12], [x - 0.28, z + 0.12], [x - 0.28, z]];
  return [...back.slice(1).reverse(), ...foot, ...bbGuideFace(H, BB_GUIDE_GAP, BB_GUIDE_TOP, n)];
}

/**
 * ONE SIDE PLATE, one piece from the motors to the wheel's shaft (owner, 2026-09-21: "the plate in the back that mounts
 * the motor and the plate that retains the flywheel should be the same plate"): the tight line round the shaft's
 * bearing, the hood's slot, the motors and the foot on the turntable. The hood stands over it. CCW.
 */
export function bbHeadPlate({ motors, slot, foot }: HeadLay, n: number): HeadPt[] {
  return hull([
    ...ring(0, 0, 0.72, n),
    ...motors.flatMap(([x, z]) => ring(x, z, BB_HEAD_MOTOR_R + 0.13, n)).filter((p) => p[1] > BB_SIDE_PLATE_BOTTOM_Z),
    ...arc(slot.r, slot.a0, (slot.a0 + slot.a1) / 2, 2).flatMap(([x, z]) => ring(x, z, 0.44, n)),
    ...foot.map((x): HeadPt => [x, BB_SIDE_PLATE_BOTTOM_Z]),
  ]);
}
/** the slot the hood's pins run in, CCW */
export function bbSlot({ r, a0, a1, w }: HeadLay['slot'], n: number, m = 3): HeadPt[] {
  const cap = (th: number, s: number): HeadPt[] => arc(w, th + s, th + s + Math.PI, m, ...polar(r, th)).slice(1, -1);
  return [...arc(r + w, a0, a1, n), ...cap(a1, 0), ...arc(r - w, a1, a0, n), ...cap(a0, Math.PI)];
}

/** a part of a head: merged, cached under its name, its head, its tier and what else it hangs on (`of`), and named */
export type HeadPart = (to: THREE.Object3D, name: string, mat: THREE.Material, family: Parameters<typeof cast>[1], parts: () => THREE.BufferGeometry[], key?: string) => THREE.Mesh;
export const headPart = (which: 0 | 1, detail: BbWheelDetail, of: string): HeadPart => (to, name, mat, family, parts, key = '') => {
  const mesh = cast(new THREE.Mesh(framePart(`head:${name}:${which}|${detail}|${of}|${key}`, parts), mat), family);
  mesh.name = name;
  to.add(mesh);
  return mesh;
};
/** a 3D printed part, in the build's print colour */
export const printedPart = (part: HeadPart, to: THREE.Object3D, name: string, print: string, parts: () => THREE.BufferGeometry[]): void => {
  part(to, name, solidMat(print, 0.6, 0), 'nylon', parts).userData.printed = true;
};
export const darkMat = (): THREE.Material => solidMat('#23272d', 0.5, 0.25);
export const plateMat = (): THREE.Material => solidMat(ALU, 0.42, 0.45);

/** THE HOOD: one curved sheet between two cheeks, and two pins a side out through the plates' slots. A cheek's inboard
 *  face is the channel's wall: an element is a sphere, so nothing of it is that far out. */
function addHood(pitch: THREE.Group, H: BbHeadDims, part: HeadPart, print: string, lay: HeadLay): void {
  const [R, out] = [H.elemR, H.plateGap / 2 - BB_HOOD_SIDE_CLEAR];
  printedPart(part, pitch, 'bb-turret-hood', print, () => [polyPlate(bbHoodSheet(H, 6), R * 2, R)]);
  printedPart(part, pitch, 'bb-turret-hood-cheek', print, () => [out, -R].map((y) => polyPlate(bbHoodCheek(H, lay, 2), out - R, y)));
  if (pitch.userData.lo < bbLeafFrom(H)) {
    const leaf = (pitch.userData.leaf = new THREE.Group());
    leaf.userData.from = bbLeafFrom(H);
    printedPart(part, leaf, 'bb-turret-hood-leaf', print, () => [polyPlate(bbLeaf(H, 6), out * 2, out)]);
  }
  part(pitch, 'bb-turret-hood-pin', plateMat(), 'steel', () => lay.pins.flatMap((th) => [out, -out - 0.26].map((y) => crossBar(0.11, y, y + 0.26, ...polar(lay.slot.r, th), 6))));
}

/** the belt from the motors to the wheel's shaft, one loop over all the pulleys, on the +y plate's outside */
export function beltParts(sites: readonly HeadPt[], to: HeadPt, y: number, r0 = PULLEY_WHEEL, r1 = PULLEY_MOTOR): THREE.BufferGeometry[] {
  const n = 8;
  const wheels = [[...to, r0] as const, ...sites.map((p) => [...p, r1] as const)];
  const loop = (k: number): HeadPt[] => hull(wheels.flatMap(([x, z, r]) => ring(x, z, r + k, n)));
  return [
    paint(polyPlate(loop(BB_BELT_T), BB_BELT_W, y + BB_BELT_W / 2, [loop(0)]), '#14171b'),
    ...wheels.map(([x, z, r]) => paint(crossBar(r, y - BB_BELT_W / 2 - 0.05, y + BB_BELT_W / 2 + 0.05, x, z, n), BRIGHT)),
  ];
}
export const bbBeltY = (H: BbHeadDims): number => H.plateGap / 2 + BB_HEAD_PLATE_T + 0.28;

/** ONE FLYWHEEL MOTOR, face against the +y plate's inside, `len` long */
export function motorMesh(part: HeadPart, to: THREE.Object3D, H: BbHeadDims, [x, z]: HeadPt, len = BB_HEAD_MOTOR_L): void {
  part(to, 'bb-turret-motor', solidMat(MOTOR, 0.5, 0.3), 'dark', () => [crossBar(BB_HEAD_MOTOR_R, H.plateGap / 2 - len, H.plateGap / 2, x, z, 12)], `${x}|${z}|${len}`);
}

/** the rods that tie the two side plates together */
export function addTies(axle: THREE.Object3D, H: BbHeadDims, part: HeadPart, at: readonly HeadPt[]): void {
  const y = H.plateGap / 2 + BB_HEAD_PLATE_T + 0.06;
  part(axle, 'bb-turret-brace', plateMat(), 'alu', () => at.map(([x, z]) => crossBar(0.1, -y, y, x, z, 6)));
}
/** the two side plates of an outline, inner faces `plateGap` apart */
export function addPlates(axle: THREE.Object3D, H: BbHeadDims, part: HeadPart, geo: () => THREE.BufferGeometry): void {
  for (const y of [H.plateGap / 2 + BB_HEAD_PLATE_T, -H.plateGap / 2]) part(axle, 'bb-turret-side-plate', plateMat(), 'alu', () => [geo()]).position.y = y;
}

/** a round of `n` at each corner of a rectangle */
const corners = (xs: readonly number[], y: number, r: number, n: number): HeadPt[] => xs.flatMap((x) => [y, -y].flatMap((q) => ring(x, q, r, n)));
/** THE TURNTABLE'S OUTLINE: round, on the bearing, and out under the plates' feet where those reach past it */
export function bbTable(H: BbHeadDims, { disc, foot }: HeadLay, n: number): HeadPt[] {
  const y = H.plateGap / 2 + BB_HEAD_PLATE_T - 0.09;
  return hull([...ring(0, 0, disc, n), ...corners(foot.map((x) => x + H.axleX), y, 0.15, n / 7)]);
}
/** the turntable every launcher but a deflector stands on, on the yaw node */
function addTable(head: THREE.Object3D, H: BbHeadDims, part: HeadPart, lay: HeadLay): void {
  // the feed's slot is as long as it is because the hood's tail goes down into it at 80 degrees
  const slot = hull(corners([H.slotBackX + 0.3, H.slotFrontX - 0.3], H.slotHalfW - 0.3, 0.3, 4));
  part(head, 'bb-turret-plate', darkMat(), 'dark', () => [slab(bbTable(H, lay, 28), BB_TURRET_PLATE_T, [slot]).translate(0, 0, BB_TURRET_PLATE_TOP_Z - BB_DECK_Z - BB_TURRET_PLATE_T)]);
}

/** EVERYTHING THAT DOES NOT TILT: the two side plates, the wheel, the feed guide, the motors and their belt */
function addShooter(axle: THREE.Group, H: BbHeadDims, part: HeadPart, detail: BbWheelDetail, lay: HeadLay, shot: SandboxShot, print: string): void {
  const n = 10;
  const sites = lay.motors;
  addPlates(axle, H, part, () => polyPlate(bbHeadPlate(lay, 12), BB_HEAD_PLATE_T, 0, [bbSlot(lay.slot, 5)]));
  addTies(axle, H, part, lay.ties);

  const w = H.elemR * 2 * BB_FLYWHEEL_W_FRAC;
  part(axle, 'bb-turret-flywheel', solidMat(SWEEPER, 0.7, 0), 'rubber', () => [crossBar(BB_FLYWHEEL_R, -w / 2, w / 2, 0, 0, 16)]);

  if (shot === 'flat') shotHeads()!.rails(axle, H, part, detail, print);
  // the guide the element runs up behind the feed, as far as where the hood takes over
  else printedPart(part, axle, 'bb-turret-guide', print, () => [polyPlate(bbGuide(H, 5), H.elemR * 2 - 0.04, H.elemR - 0.02)]);

  const y = bbBeltY(H);
  for (const p of sites) motorMesh(part, axle, H, p);
  // the wheel's shaft, its hub on it, and the motors'
  part(axle, 'bb-turret-shaft', solidMat(ALU, 0.3, 0.7), 'steel', () => [
    crossBar(BB_FLYWHEEL_R * 0.55, -w / 2 - 0.03, w / 2 + 0.03, 0, 0, n),
    crossBar(0.2, -(H.plateGap / 2 + BB_HEAD_PLATE_T + 0.1), y + BB_BELT_W / 2 + 0.1, 0, 0, 6),
    ...sites.map(([x, z]) => crossBar(0.12, H.plateGap / 2, y + BB_BELT_W / 2 + 0.08, x, z, 6)),
  ]);
  part(axle, 'bb-turret-belt', mixMat(), 'belt', () => beltParts(sites, [0, 0], y));
}

// ── THE SANDBOX SHOT STYLES (`spec.sandbox.shot`) ─────────────────────────────────────────────
// Three other machines on the same table, axle node and exit (`bbMuzzleLocal`), so nothing in the sim or the
// poses knows. What they add is `renderShotHeads.ts`, a chunk a build waits for (`renderLate.ts`).
//  · FLAT (no spin): this machine, its hood three counter rollers. They turn against the flywheel, so the
//    element leaves with its spin taken off again.
//  · TOPSPIN: the wheel is over and behind the element and a guide under it, both on an arm that tilts.
//  · DEFLECTOR: the wheel is in the robot and throws straight up the bore. The turret is a ring, a chute and
//    one plate, its face at (90° + θ) / 2.

/** PUT A HEAD'S HOOD AT ELEVATION `p` (rad): the pitch node, a deflector's plate at half the rate, and the leaf a low
 *  hood draws out. A turret that has not aimed yet reads 0, which no shot is: its hood waits at the end of its slot */
export function poseHood(pitch: THREE.Object3D, at: number): void {
  const p = Math.max(at, pitch.userData.lo ?? at);
  pitch.rotation.y = -p;
  const leaf = pitch.userData.leaf as THREE.Object3D | undefined;
  if (leaf) leaf.rotation.y = Math.max(0, leaf.userData.from - p);
  const plate = pitch.userData.deflector as THREE.Object3D | undefined;
  if (!plate) return;
  plate.rotation.y = -(Math.PI / 4 + p / 2);
  (plate.userData.at as (p: number) => void)(p);
}

/** a head on its yaw node, down to the hood at `p`, in `group` */
function fillHead(group: THREE.Group, name: string, spec: RobotSpec, which: 0 | 1, detail: BbWheelDetail, print: string, p: number): THREE.Group {
  const head = new THREE.Group();
  head.name = `${name}-head`;
  group.name = name === 'bb-fixed' ? 'bb-fixed-shooter' : name;
  const H = bbHead(which);
  const shot = spec.sandbox?.shot ?? 'backspin';
  const travel = bbDrawnHood(spec);
  const lay = headLay(H, bbShooterMotors(spec), shot, travel, turretRadius(spec));
  const part = headPart(which, detail, shot + JSON.stringify(lay));
  const axle = new THREE.Group();
  axle.name = `${name}-axle`;
  axle.position.set(H.axleX, 0, BB_TURRET_AXLE_Z - BB_DECK_Z);
  const pitch = new THREE.Group();
  pitch.name = `${name}-pitch`;
  pitch.userData.lo = travel.lo;
  if (shot === 'deflector') shotHeads()!.deflector(head, pitch, H, part, detail, print);
  else {
    addTable(head, H, part, lay);
    if (shot === 'topspin') shotHeads()!.topspin(axle, pitch, H, part, detail, lay, print);
    else {
      addShooter(axle, H, part, detail, lay, shot, print);
      if (shot === 'flat') shotHeads()!.carriage(pitch, H, part, detail);
      else addHood(pitch, H, part, print, lay);
    }
  }
  // THE MUZZLE, a named empty at the hood's lip, read off `bbMuzzleLocal` itself at rest, where this node's
  // frame and the axle's coincide
  const exit = new THREE.Object3D();
  exit.name = 'bb-turret-exit';
  const rest = bbMuzzleLocal(BB_TURRET_PITCH_MIN, which);
  exit.position.set(-rest.back - H.axleX, 0, rest.z - BB_TURRET_AXLE_Z);
  pitch.add(exit);
  axle.add(pitch);
  for (const n of [pitch.userData.deflector, pitch.userData.leaf]) if (n) axle.add(n as THREE.Object3D);
  poseHood(pitch, p);
  head.add(axle);
  group.add(head);
  Object.assign(group.userData, { head, axle, pitch });
  return head;
}

/** the hole through a turret's bearing, which the feed comes up */
export const bbBore = (which: 0 | 1, ringR: number): number => Math.min(bbHead(which).elemR + 0.25, Math.max(0.2, ringR - 0.45));

/**
 * ONE TURRET, on the upper deck. `which` is the exit it is: 0 the POLLEN turret every turreted build has, 1
 * a double turret's NECTAR one, a bigger head with its own dimensions (`bbHead`).
 *
 * THE BEARING stays with the chassis and is bored, because the feed comes up through it. EXPORTED for the
 * RENDER lane, which builds and measures it.
 */
export function buildTurret(spec: RobotSpec, mountPos: BbMountPos, which: 0 | 1 = 0, detail: BbWheelDetail = 'high', print: string = ALU_DK): THREE.Group {
  const group = new THREE.Group();
  const ringR = turretRadius(spec);
  const local = turretLocal(spec, mountPos);
  group.position.set(local.x, local.y, bbUpperDeckZ(spec));
  const bore = bbBore(which, ringR);
  // the bearing, bolted to the deck: no underside, and flat faces
  headPart(which, detail, 'backspin')(group, 'bb-turret-ring', solidMat(BRIGHT, 0.35, 0.65), 'alu', () => {
    const h = BB_TURRET_RING_H;
    const g = new THREE.LatheGeometry([[ringR, 0], [ringR, h], [bore, h], [bore, 0]].map(([x, y]) => new THREE.Vector2(x, y)), 28).rotateX(Math.PI / 2).toNonIndexed();
    g.computeVertexNormals();
    return [g];
  }, ringR.toFixed(4));
  fillHead(group, 'bb-turret', spec, which, detail, print, 0);
  return group;
}

/**
 * A FIXED SHOOTER: the turret's own head with no bearing under it, on a closed plinth of the bearing's height at
 * its edge cell, facing out of that edge (`bbFixedFacing`) at the build's hood angle (`bbFixedHood`). Its
 * drawn lip is the sim's release (`bbFixedLocal`). Only its hood moves (`sync`, off `bbFixedPitch`).
 *
 * `lip` (an IMPORT) puts the head so its muzzle lands on the placed lip at the placed height.
 */
export function buildFixedShooter(spec: RobotSpec, lip?: { x: number; y: number; z: number }, detail: BbWheelDetail = 'high', print: string = ALU_DK): THREE.Group {
  const group = new THREE.Group();
  const H = bbHead(0);
  const hood = bbFixedHood(spec);
  const axis = bbFixedAxisLocal(spec);
  group.position.set(axis.x, axis.y, lip ? BB_DECK_Z + (lip.z - bbMuzzleLocal(hood, 0).z) : bbUpperDeckZ(spec));
  const [x0, x1] = [H.plateBackX + 0.5, H.plateFrontX - 0.35];
  headPart(0, detail, 'backspin')(group, 'bb-fixed-riser', darkMat(), 'dark', () => [chamferBoxAt(x1 - x0, 2 * H.plateHalfW - 0.2, BB_TURRET_RING_H, (x0 + x1) / 2, 0, BB_TURRET_RING_H / 2, 0)]).rotation.z = fillHead(group, 'bb-fixed', spec, 0, detail, print, hood).rotation.z = bbFixedFacing(spec);
  return group;
}

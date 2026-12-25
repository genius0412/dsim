/**
 * WHAT IS INSIDE A HIGH ROBOT, true to size: the drive motors and what they turn, the feed's floor and
 * rollers, the REV hubs and the battery. Where each goes is `renderRobots.ts`'s `bbBodyLayout`, which
 * Low draws as plain shapes; this file draws the parts. A lazy chunk with the rest of High's kit:
 * `renderRobots.ts` fetches it for the first High robot (`bbLoadBay`) and calls it through
 * `bbRegisterBay` at the bottom.
 */
import * as THREE from 'three';
import type { RobotSpec } from '../../../types';
import {
  BB_DRIVE_MOTOR,
  BB_XDRIVE_INSET_X,
  bbBodyBoxes,
  type BbBodyBox,
  type BbBox3,
  type BbDriveMotor,
  type BbFeedLane,
  bbBodyLayout,
  bbInnerHalfWidth,
  bbRegisterBay,
  boxesHit,
  chamferBox,
  chamferBoxAt,
  HUB_CASE,
  HUB_LABEL,
  laneSheets,
  lanePoint,
  loft,
  MM,
  MOTOR_LABEL,
  PACK,
  placeBox,
  plateExtrude,
  polyPath,
  type BbPt,
} from './renderRobots';
import { beltLoop } from './renderKitChassis';
import { brokenBox, brokenRing, motorCan, turnedPart, wheelPlate } from './renderKitShapes';
import { dressRobot, paint, poseHeld, rod } from './renderKit';

const SILVER = '#c3c8ce';
const CAN = '#2a2d32';
const CAP = '#101114';
const GEAR = '#aeb4bb';
const STEEL = '#c9ced4';
const WHEEL = '#59616b';

/** a 5203 along +x from its mounting face at x = 0: bare gearbox, yellow label, can, encoder cap */
export function motorParts(): THREE.BufferGeometry[] {
  const M = BB_DRIVE_MOTOR;
  const c = 0.025;
  const seg = 12;
  const e = M.len - M.encL;
  return [
    paint(turnedPart([[0, 0], [0, M.gearR - c], [c, M.gearR], [0.16, M.gearR]], seg), SILVER),
    paint(turnedPart([[0.16, M.gearR], [0.16, M.gearR + 0.012], [M.gearL, M.gearR + 0.012], [M.gearL, M.canR]], seg), MOTOR_LABEL),
    paint(turnedPart([[M.gearL, M.canR], [M.gearL + 0.14, M.canR]], seg), SILVER),
    paint(turnedPart([[M.gearL + 0.14, M.canR], [e, M.canR], [e, M.encR]], seg), CAN),
    paint(turnedPart([[e, M.encR], [M.len - 0.04, M.encR], [M.len, M.encR - 0.04], [M.len, 0]], seg), CAP),
  ];
}
/** put a part built along +x with its axis at `at`, pointing along `to` in plan */
const aim = (g: THREE.BufferGeometry, at: readonly [number, number, number], to: number): THREE.BufferGeometry => g.rotateZ(to).translate(...at);

/** a spur gear about x, `t` wide from x = 0 */
function spur(r: number, t: number): THREE.BufferGeometry {
  const n = Math.round(r * 14);
  const P: BbPt[] = Array.from({ length: n * 4 }, (_, i): BbPt => {
    const a = ((i + (i % 4 === 1 ? 0.25 : i % 4 === 2 ? -0.25 : 0)) / (n * 4)) * 2 * Math.PI;
    const q = i % 4 === 1 || i % 4 === 2 ? r + 0.05 : r - 0.05;
    return [q * Math.cos(a), q * Math.sin(a)];
  });
  return paint(plateExtrude(polyPath(new THREE.Shape(), P, false), t, 0).rotateY(Math.PI / 2), GEAR);
}
/** half a mitre pair about +x, its teeth toward `x = 0`, where the two axes meet */
const bevel = (r: number): THREE.BufferGeometry => paint(turnedPart([[0.36 * r, 0], [0.36 * r, 0.36 * r], [r, r], [r + 0.16, r - 0.06], [r + 0.16, 0]], 12), GEAR);

/** what a motor turns: its shaft, a spur pair down to the axle's height on the upper one, and the
 *  mitre pair on the axle; on a swerve, a pinion on the pod's ring */
function driveParts(spec: RobotSpec, m: BbDriveMotor): THREE.BufferGeometry[] {
  const M = BB_DRIVE_MOTOR;
  // from the face outward, away from the can
  const o = -m.dir as 1 | -1;
  const to = o > 0 ? 0 : Math.PI;
  const out: THREE.BufferGeometry[] = motorParts().map((g) => aim(g, [m.x, m.y, m.z], m.dir > 0 ? 0 : Math.PI));
  if (!m.axle) {
    out.push(paint(rod(M.shaftR, 0.62, 'x', m.x + o * 0.31, m.y, m.z, 6), STEEL), aim(spur(0.32, 0.26), [m.x + o * 0.3, m.y, m.z], to));
    return out;
  }
  const { x: ax, z: az } = m.axle;
  const R = 0.52;
  const drop = m.z - az > 0.5 ? m.z - az : 0;
  if (drop) {
    out.push(paint(rod(M.shaftR, 0.5, 'x', m.x + o * 0.25, m.y, m.z, 6), STEEL));
    for (const z of [m.z, az]) out.push(aim(spur(drop / 2, 0.16), [m.x + o * 0.17, m.y, z], to));
  }
  const s0 = drop ? 0.1 : 0;
  out.push(paint(rod(M.shaftR, Math.abs(ax - m.x) - s0 - 0.2, 'x', (m.x + o * s0 + ax - o * 0.2) / 2, m.y, az, 6), STEEL));
  out.push(aim(bevel(R), [ax, m.y, az], o > 0 ? Math.PI : 0));
  // the axle's half, on the wheel's side of it
  const cant = spec.drivetrain === 'xdrive';
  const side = cant ? Math.atan2(m.sy, o) : (m.sy * Math.PI) / 2;
  const reach = cant ? Math.hypot(spec.length / 2 - BB_XDRIVE_INSET_X - Math.abs(ax), 0.7) : bbInnerHalfWidth(spec) - Math.abs(m.y) + 0.1;
  out.push(aim(bevel(R), [ax, m.y, az], side));
  out.push(aim(paint(rod(M.shaftR, reach - 0.2, 'x', 0.2 + (reach - 0.2) / 2, 0, 0, 6), STEEL), [ax, m.y, az], side));
  return out;
}

/** the ports along one long edge of a hub: `[from its end, width]` in mm, and the housing's colour */
const PORTS: readonly (readonly [number, number, string])[] = [
  [14, 16, '#e8dfc8'],
  [34, 16, '#e8dfc8'],
  [54, 16, '#e8dfc8'],
  [74, 16, '#e8dfc8'],
  [94, 12, '#2f6bb0'],
  [110, 12, '#22262b'],
  [126, 12, '#22262b'],
];
/** A REV HUB, built `[along, out, up]` with its label out: the case, a raised face with the white
 *  label and its red stripe, four screws, and the ports along both long edges */
function hubParts(b: BbBodyBox): THREE.BufferGeometry[] {
  const [w, t, h] = b.size;
  const y = t / 2;
  const g: THREE.BufferGeometry[] = [paint(chamferBox(w, t * 0.84, h, 0.08).translate(0, -t * 0.08, 0), HUB_CASE), paint(chamferBoxAt(w * 0.94, t * 0.2, h * 0.62, 0, y - t * 0.1, 0, 0.04), '#22252a')];
  const label = (x: number, z: number, lw: number, lh: number, c: string, up: number): void => void g.push(paint(chamferBoxAt(lw, 2 * up, lh, x, y, z, 0), c));
  label(0, 0, w * 0.8, h * 0.44, HUB_LABEL, 0.03);
  label(-w * 0.31, 0, w * 0.14, h * 0.44 - 0.06, '#d9480f', 0.06);
  label(w * 0.1, h * 0.08, w * 0.42, h * 0.1, '#2c3036', 0.06);
  label(w * 0.03, -h * 0.09, w * 0.28, h * 0.05, '#7a828c', 0.06);
  for (const s of [1, -1]) {
    for (const [at, pw, c] of PORTS) g.push(paint(chamferBoxAt(pw * MM, t * 0.36, 0.34, s * (at * MM - w / 2), t * 0.1, s * (h / 2 - 0.13), 0), c));
    for (const q of [1, -1]) g.push(paint(rod(0.09, 0.05, 'y', s * (w / 2 - 0.16), y - t * 0.15, q * h * 0.36, 8), STEEL));
  }
  return g.map((p) => placeBox(p, b));
}
/** THE BATTERY: the wrapped pack, its label and a strap over it */
function batteryParts(b: BbBodyBox): THREE.BufferGeometry[] {
  const [w, t, h] = b.size;
  return [
    paint(chamferBox(w, t, h, 0.14), PACK),
    paint(chamferBoxAt(w * 0.6, 0.06, h * 0.7, w * 0.1, t / 2, 0, 0), '#d3d7dc'),
    paint(chamferBoxAt(w * 0.6, 0.12, h * 0.2, w * 0.1, t / 2, h * 0.18, 0), '#1f4f9a'),
    paint(chamferBoxAt(0.7, t + 0.13, h + 0.24, -w * 0.33, 0.025, 0, 0.03), '#0d0f12'),
  ].map((p) => placeBox(p, b));
}
/** a printed tray behind a hub or under the battery: a floor with a hole in it, and lips round the
 *  four corners. A hub's ports are along its long edges, so its lips are on the short ones. */
function trayParts(b: BbBodyBox, hub: boolean): THREE.BufferGeometry[] {
  const [w, t, h] = b.size;
  const L = 0.07;
  const box = (r: number, q: number): BbPt[] => [[-r, -q], [r, -q], [r, q], [-r, q]];
  const s = polyPath(new THREE.Shape(), box(w / 2 + L, h / 2 + (hub ? 0 : L)), false);
  s.holes.push(polyPath(new THREE.Path(), box(w / 2 - 0.55, h / 2 - 0.5), true));
  const g: THREE.BufferGeometry[] = [plateExtrude(s, L, 0, 4).rotateX(Math.PI / 2).translate(0, -t / 2, 0)];
  for (const e of [1, -1]) {
    if (hub) g.push(chamferBoxAt(L, t * 0.72, h * 0.9, e * (w / 2 + L / 2), -t * 0.14, 0, 0));
    for (const q of hub ? [] : [1, -1]) {
      g.push(chamferBoxAt(L, t * 0.6, 0.8, e * (w / 2 + L / 2), -t * 0.2, q * (h / 2 - 0.3), 0));
      g.push(chamferBoxAt(0.8, t * 0.6, L, e * (w / 2 - 0.35), -t * 0.2, q * (h / 2 + L / 2), 0));
    }
  }
  return g.map((p) => placeBox(p, b));
}
/** the body's 3D-printed parts: the hubs' and the battery's trays and the feed's side guides */
export function printedParts(spec: RobotSpec): THREE.BufferGeometry[] {
  const lay = bbBodyLayout(spec);
  return [...lay.lanes.flatMap((l) => laneSheets(l, 1).cheeks), ...lay.hubs.flatMap((b) => trayParts(b, true)), ...(lay.battery ? trayParts(lay.battery, false) : [])];
}

/** A FEED: the black polycarbonate floor, three gecko wheels on each hex shaft, the belts from shaft
 *  to shaft, and the motor that turns them where there is room beside the top one */
function feedParts(spec: RobotSpec, l: BbFeedLane, taken: readonly { what: string; b: BbBox3 }[], i: number): THREE.BufferGeometry[] {
  const R = 0.8;
  const yaw = Math.atan2(l.dir[1], l.dir[0]);
  const turn = (g: THREE.BufferGeometry): THREE.BufferGeometry => g.rotateZ(yaw);
  const out: THREE.BufferGeometry[] = [paint(laneSheets(l, 1).floor, '#16191e')];
  const y = l.half + 0.36;
  if (!l.rollers.length) {
    // no room for rollers in front of the wall: two driven belts run up it instead
    const P = l.path.slice(Math.floor(l.path.length / 3));
    for (const s of [1, -1]) {
      const at = (v: number, o: number) => (p: (typeof P)[number]): [number, number, number] => lanePoint(l, p.d + p.n[0] * o, p.v + v, p.z + p.n[1] * o);
      const c = s * l.half * 0.55;
      out.push(paint(loft(P.map((p) => [at(c - 0.35, 0)(p), at(c - 0.35, 0.1)(p), at(c + 0.35, 0.1)(p), at(c + 0.35, 0)(p)])), '#3b4149'));
    }
    for (const p of [P[0], P[P.length - 1]]) out.push(turn(paint(rod(0.24, l.half * 2, 'y', p.d - p.n[0] * 0.2, p.v, p.z - p.n[1] * 0.2 - (p === P[0] ? 0 : 0.3), 10), GEAR)));
  }
  l.rollers.forEach((r, k) => {
    out.push(turn(paint(rod(0.16, l.half * 2 + 0.75, 'y', r.d, r.v + 0.1, r.z, 6), STEEL)));
    const n = l.half > 1.8 ? 3 : 2;
    const w = 0.62;
    for (let j = 0; j < n; j++) {
      const v = r.v + (j - (n - 1) / 2) * ((2 * l.half - w - 0.3) / (n - 1));
      out.push(turn(paint(turnedPart([[-w / 2, 0.17], [-w / 2, R - 0.08], [-w / 2 + 0.08, R], [w / 2 - 0.08, R], [w / 2, R - 0.08], [w / 2, 0.17]], 12).rotateZ(Math.PI / 2).translate(r.d, v, r.z), WHEEL)));
    }
    out.push(turn(paint(rod(0.36, 0.3, 'y', r.d, r.v + y + 0.02, r.z, 16), GEAR)));
    const q = l.rollers[k + 1];
    if (q && Math.hypot(q.d - r.d, q.z - r.z) > 0.8) out.push(turn(paint(beltLoop([r.d, r.z], 0.36, [q.d, q.z], 0.36, 0.24, (r.v + q.v) / 2 + y + 0.02), '#22262b')));
  });
  const B = bbBodyLayout(spec).box;
  const top = l.rollers[0];
  if (top && B) {
    for (const s of [-1, 1] as const) {
      const v0 = top.v + s * (l.half + (s > 0 ? 0.62 : 0.3));
      const v1 = v0 + s * BB_DRIVE_MOTOR.len;
      const [a, b] = [lanePoint(l, top.d, v0, top.z), lanePoint(l, top.d, v1, top.z)];
      const g = BB_DRIVE_MOTOR.gearR;
      const flat = l.dir[0] ? [g, 0] : [0, g];
      const q: BbBox3 = [Math.min(a[0], b[0]) - flat[0], Math.max(a[0], b[0]) + flat[0], Math.min(a[1], b[1]) - flat[1], Math.max(a[1], b[1]) + flat[1], top.z - g, top.z + g];
      if (q[0] < B.x0 + 0.2 || q[1] > B.x1 - 0.2 || q[2] < B.y0 + 0.25 || q[3] > B.y1 - 0.25 || taken.some((t) => t.what !== `lane${i}` && boxesHit(q, t.b))) continue;
      out.push(...motorParts().map((p) => turn(p.rotateZ((s * Math.PI) / 2).translate(top.d, v0, top.z))));
      break;
    }
  }
  return out;
}

/** everything inside, in one mesh of many colours (`mixMat`) */
export function bayParts(spec: RobotSpec): THREE.BufferGeometry[] {
  const lay = bbBodyLayout(spec);
  const taken = bbBodyBoxes(lay);
  return [
    ...lay.motors.flatMap((m) => driveParts(spec, m)),
    ...lay.lanes.flatMap((l, i) => feedParts(spec, l, taken, i)),
    ...lay.hubs.flatMap(hubParts),
    ...(lay.battery ? batteryParts(lay.battery) : []),
  ];
}

// ── registered with the scene chunk as this module loads (`bbLoadBay`) ─────────────────────────
bbRegisterBay({ dress: dressRobot, held: poseHeld, brokenBox, brokenRing, wheelPlate, motorCan });

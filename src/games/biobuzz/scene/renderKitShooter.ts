/**
 * THE HIGH SHOOTER: the machine every launcher but the dumper wears on High, Ultra and Extreme, in
 * place of `renderRobots.ts`'s plain head. Ships in the bay's lazy chunk (`renderKit.ts` calls it).
 *
 * It is a picture and nothing else. The exit, the yaw, pitch and deflector nodes and every number in
 * `bbHead` are the sim's and stay where they are; what hangs on them is drawn here, and each part
 * does a job:
 *  · FLYWHEEL: a compliant tyre on two spoked hubs and a steel inertia disc, on a shaft in flanged
 *    bearings, driven 1.25:1 by ONE belt from a gearmotor bolted to the drive-side plate.
 *  · HOOD: a bent polycarbonate sheet on two aluminium arms. The arms pivot on a tube round the
 *    shaft, the tube carries a sector gear outside the plain-side plate, and a servo's pinion turns it.
 *  · FEED: a slotted printed guide behind the element and a servo's wheel through the slot.
 *  · TURRET: a printed ring gear on a steel race, turned by a servo's pinion that stands on the race.
 *
 * The axle frame: x forward, y left, z up, the origin on the flywheel's axle. Angles are from +x
 * toward +z, so a hood at elevation `p` stands `p` further round than it is drawn at rest.
 */
import * as THREE from 'three';
import type { RobotSpec, SandboxShot } from '../../../types';
import { BB_DECK_Z, BB_FLYWHEEL_R, BB_HOOD_WRAP, BB_SHOOTER_PLATE_T, BB_SIDE_PLATE_BOTTOM_Z, BB_TURRET_PLATE_TOP_Z, BB_TURRET_RING_H, bbHead, type BbHeadDims } from '../config';
import { turretLocal, turretRadius } from '../mounts';
import { bbIsTurreted, bbLauncherOf } from '../mechs';
import { bbChassisKeepOuts, type BbKeepOut } from '../parts';
import { kitMat, mixMat, paint, rod } from './renderKit';
import { ALU, bbDeflectorHinge, bbInnerHalfWidth, bbShotWheel, cast, chamferBoxAt, chamferRing, framePart, intakeArmKeepOuts, plateExtrude, solidMat, tag, turnedPart } from './renderRobots';

type P2 = [number, number];
type Geo = THREE.BufferGeometry;

const BLACK = '#15181d';
/** the machined plates: bright, near neutral */
const PLATE = '#b6bdc6';
const DARK = '#2b3038';
const STEEL = '#c3c9d1';
const SILVER = '#a7b0bb';
const RUBBER = '#17191d';
const HALF = Math.PI / 2;

/** bare metal of several shades in one mesh */
const metal = (): THREE.MeshStandardMaterial => kitMat('metal', { vertexColors: true, roughness: 0.34, metalness: 0.5 });
/** the hood's sheet: smoked polycarbonate */
const smoke = (): THREE.MeshStandardMaterial => kitMat('smoke', { color: '#39434f', roughness: 0.16, metalness: 0, transparent: true, opacity: 0.5, depthWrite: false });

// ── the layout ───────────────────────────────────────────────────────────────────────────────

/** the hood's sheet, and how far inside `hoodR + BB_HOOD_T` everything on the hood stays */
const SHEET_T = 0.1;
/** the hood drive: a sector of `SECTOR_N` pitches a turn and its pinion, module `HOOD_M` */
const HOOD_M = 0.09;
const SECTOR_N = 28;
const HOOD_PIN_N = 10;
const SECTOR_R = (SECTOR_N * HOOD_M) / 2;
const HOOD_PIN_R = (HOOD_PIN_N * HOOD_M) / 2;
export const HOOD_CENTRE = SECTOR_R + HOOD_PIN_R;
/** the turret drive: its pinion, and the module the ring's own is rounded from */
const RING_M = 0.11;
const RING_PIN_N = 16;
/** the ring gear's underside, over its race and the drive's plate (above the deck) */
const RING_Z0 = 0.19;

/** the arm from the axle to the motor */
const ARM_TH = (157 * Math.PI) / 180;
const ARM: P2 = [Math.cos(ARM_TH), Math.sin(ARM_TH)];
const along = (r: number, side = 0): P2 => [ARM[0] * r - ARM[1] * side, ARM[1] * r + ARM[0] * side];

interface Lay {
  H: BbHeadDims;
  /** the side plates' outer faces, and the plates' thickness */
  yOut: number;
  plateT: number;
  /** the hood arms' band */
  armY0: number;
  armY1: number;
  /** the feed guide's face behind the element, and its back */
  guide0: number;
  guide1: number;
  /** the flywheel motor's axis */
  motor: P2;
  beltY: number;
  feed: { x: number; z: number; r: number };
  /** the turntable's radius, and the side plate's foot on it */
  disc: number;
  foot0: number;
  foot1: number;
  z0: number;
  /** where the hood's tail ends at rest: its wrap, or short of the turntable at full elevation */
  tail: number;
}

const PITCH_MAX = (80 * Math.PI) / 180;
const PLATE_T = 0.125;
const MOTOR_R = 0.71;
function layout(H: BbHeadDims, ring: number, shot: SandboxShot): Lay {
  const yOut = H.plateGap / 2 + BB_SHOOTER_PLATE_T;
  const guide0 = H.hoodR + 0.3;
  const disc = ring - 0.3;
  // the foot stands on the round turntable, brackets included
  const chord = Math.sqrt(Math.max(1, disc * disc - (yOut + 0.42) ** 2));
  const m = H.hoodR + 1.29;
  const straight = shot === 'deflector';
  return {
    H,
    yOut,
    plateT: PLATE_T,
    armY0: H.elemR + 0.02,
    armY1: H.plateGap / 2 + 0.015,
    guide0: straight ? H.pathR + H.elemR + 0.07 : guide0,
    guide1: (straight ? H.pathR + H.elemR + 0.07 : guide0) + 0.12,
    // a deflector's plate swings down behind the feed, so its motor stays level with the axle
    motor: straight ? [-H.motorR, H.elemR > 1.5 ? -0.22 : 0] : [ARM[0] * m, ARM[1] * m],
    beltY: yOut + 0.36,
    feed: straight ? { x: -(H.pathR + H.elemR + 0.43), z: -0.98, r: 0.46 } : { x: -(H.hoodR + 0.645) * Math.cos(0.21), z: -(H.hoodR + 0.645) * Math.sin(0.21), r: 0.5 },
    disc,
    foot0: Math.max(-H.axleX - chord, shot === 'topspin' ? -1.6 : shot === 'flat' ? -1 : -(H.hoodR + 0.36)),
    // a yoke's stops short of the turret's own drive
    foot1: shot === 'topspin' || shot === 'flat' ? Math.sqrt(3.85 * 3.85 - (yOut + 0.1) ** 2) - H.axleX : Math.min(-0.5, -H.axleX + chord),
    z0: BB_SIDE_PLATE_BOTTOM_Z,
    tail: Math.min(HALF + BB_HOOD_WRAP, Math.PI + Math.asin(Math.min(1, (-BB_SIDE_PLATE_BOTTOM_Z - 0.08) / (H.hoodR + SHEET_T))) - PITCH_MAX),
  };
}

// ── shapes ───────────────────────────────────────────────────────────────────────────────────

/** the convex outline round circles `[x, z, r]` (a point where `r` is 0), CCW */
function hull(cs: readonly (readonly [number, number, number])[], seg = 24): P2[] {
  const pts: P2[] = cs.flatMap(([x, z, r]): P2[] => (r > 0 ? Array.from({ length: seg }, (_, i): P2 => [x + r * Math.cos((i / seg) * Math.PI * 2), z + r * Math.sin((i / seg) * Math.PI * 2)]) : [[x, z]]));
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (list: P2[]): P2[] => {
    const h: P2[] = [];
    for (const p of list) {
      while (h.length > 1 && (h[h.length - 1][0] - h[h.length - 2][0]) * (p[1] - h[h.length - 2][1]) - (h[h.length - 1][1] - h[h.length - 2][1]) * (p[0] - h[h.length - 2][0]) <= 1e-9) h.pop();
      h.push(p);
    }
    return h.slice(0, -1);
  };
  return [...half(pts), ...half([...pts].reverse())];
}

/** a convex outline cut by the half plane `n · p >= d` */
function cut(poly: readonly P2[], nx: number, nz: number, d: number): P2[] {
  const out: P2[] = [];
  poly.forEach((a, i) => {
    const b = poly[(i + 1) % poly.length];
    const da = a[0] * nx + a[1] * nz - d;
    const db = b[0] * nx + b[1] * nz - d;
    if (da >= 0) out.push(a);
    if (da * db < 0) out.push([a[0] + ((b[0] - a[0]) * da) / (da - db), a[1] + ((b[1] - a[1]) * da) / (da - db)]);
  });
  return out;
}

/** a truss pocket: a CCW triangle or more, each side `web` in, less a land round every boss */
function pocket(pts: readonly P2[], webs: readonly number[], bosses: readonly (readonly [number, number, number])[]): P2[] {
  let out: P2[] = [...pts];
  const c: P2 = [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length];
  pts.forEach((a, i) => {
    const b = pts[(i + 1) % pts.length];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n: P2 = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
    out = cut(out, n[0], n[1], n[0] * a[0] + n[1] * a[1] + webs[i]);
  });
  for (const [x, z, r] of bosses) {
    const l = Math.hypot(c[0] - x, c[1] - z);
    const n: P2 = [(c[0] - x) / l, (c[1] - z) / l];
    out = cut(out, n[0], n[1], n[0] * x + n[1] * z + r);
  }
  return out;
}

/** an outline as a path, its corners rounded to `r` in `steps`; `cw` for a hole */
function path<T extends THREE.Path>(p: T, pts: readonly P2[], r: number, cw = false, steps = 4): T {
  const q = cw ? [...pts].reverse() : pts;
  const n = q.length;
  q.forEach(([x, z], i) => {
    const [px, pz] = q[(i + n - 1) % n];
    const [nx, nz] = q[(i + 1) % n];
    const lp = Math.hypot(px - x, pz - z);
    const ln = Math.hypot(nx - x, nz - z);
    const k = Math.min(r, lp * 0.45, ln * 0.45);
    const a: P2 = [x + ((px - x) / lp) * k, z + ((pz - z) / lp) * k];
    const b: P2 = [x + ((nx - x) / ln) * k, z + ((nz - z) / ln) * k];
    if (i === 0) p.moveTo(a[0], a[1]);
    else p.lineTo(a[0], a[1]);
    if (k < 0.02) return;
    for (let j = 1; j <= steps; j++) {
      const t = j / steps;
      const [u, v, w] = [(1 - t) * (1 - t), 2 * t * (1 - t), t * t];
      p.lineTo(a[0] * u + x * v + b[0] * w, a[1] * u + z * v + b[1] * w);
    }
  });
  p.closePath();
  return p;
}
function hole(x: number, z: number, r: number): THREE.Path {
  const p = new THREE.Path();
  p.absarc(x, z, r, 0, -Math.PI * 2, true);
  return p;
}

/** a round hole of `n` sides, where the extrusion's own steps are too few */
const ngon = (x: number, z: number, r: number, n: number): THREE.Path => path(new THREE.Path(), Array.from({ length: n }, (_, i): P2 => [x + r * Math.cos((i / n) * Math.PI * 2), z + r * Math.sin((i / n) * Math.PI * 2)]), 0, true);

/** a plate of `shape` in the x-z plane, `t` thick about `y`, its edges broken by `c` */
const slab = (shape: THREE.Shape, t: number, y: number, c = 0.02, seg = 3): Geo => plateExtrude(shape, t, c, seg).rotateX(HALF).translate(0, y + t / 2, 0);

/**
 * A SPUR GEAR, or a sector of one, in the x-y plane, `[0, h]` tall, a tooth centred at angle 0.
 * `rp` is the pitch radius and `n` the teeth in a full turn; the module follows. `arc` keeps the
 * teeth `i0..i1` alone, on a web back to a hub of `hub`.
 */
function spur(rp: number, n: number, h: number, bore: number, arc?: { i0: number; i1: number; hub: number }, seg = 6): Geo {
  const m = (2 * rp) / n;
  const tip = rp + 0.9 * m;
  const root = rp - 1.15 * m;
  const step = (Math.PI * 2) / n;
  const s = new THREE.Shape();
  const at = (r: number, a: number, first: boolean): void => {
    if (first) s.moveTo(r * Math.cos(a), r * Math.sin(a));
    else s.lineTo(r * Math.cos(a), r * Math.sin(a));
  };
  const i0 = arc?.i0 ?? 0;
  const i1 = arc?.i1 ?? n - 1;
  for (let i = i0; i <= i1; i++) {
    at(root, (i - 0.33) * step, i === i0);
    at(tip, (i - 0.12) * step, false);
    at(tip, (i + 0.12) * step, false);
    at(root, (i + 0.33) * step, false);
  }
  if (arc) {
    const a0 = (i0 - 0.33) * step;
    const a1 = (i1 + 0.33) * step;
    s.absarc(0, 0, arc.hub, a1 + 0.7, a0 - 0.7 + Math.PI * 2, false);
    s.closePath();
    // one curved window between the hub and the teeth
    const w = new THREE.Path();
    const [q0, q1] = [a0 + 0.24, a1 - 0.24];
    w.absarc(0, 0, root - 0.17, q1, q0, true);
    w.absarc(0, 0, arc.hub + 0.14, q0, q1, false);
    w.closePath();
    s.holes.push(w);
  } else s.closePath();
  if (bore > 0) s.holes.push(hole(0, 0, bore));
  return new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: seg });
}

/** a closed belt of thickness `t` round two pulleys (centres and pitch radii), as an outline */
function beltLoop(a: P2, ra: number, b: P2, rb: number, t: number): THREE.Shape {
  const s = path(new THREE.Shape(), hull([[a[0], a[1], ra + t], [b[0], b[1], rb + t]], 28), 0);
  s.holes.push(path(new THREE.Path(), hull([[a[0], a[1], ra], [b[0], b[1], rb]], 28), 0, true));
  return s;
}

/** a round bar open at both ends, for one whose ends are inside something */
const bar = (r: number, len: number, axis: 'y' | 'z', x: number, y: number, z: number, seg = 12): Geo => {
  const g = new THREE.CylinderGeometry(r, r, len, seg, 1, true);
  if (axis === 'z') g.rotateX(HALF);
  return g.translate(x, y, z);
};
/** a disc or a bolt head standing on something: closed at its far end alone, toward `s` */
function stub(r: number, len: number, axis: 'y' | 'z', x: number, y: number, z: number, s: 1 | -1, seg = 12): Geo {
  const g = new THREE.CylinderGeometry(r, r, len, seg);
  // its index is the wall, the +y cap, then the -y cap
  const idx = Array.from(g.index!.array);
  g.setIndex(s > 0 ? idx.slice(0, seg * 9) : [...idx.slice(0, seg * 6), ...idx.slice(seg * 9)]);
  if (axis === 'z') g.rotateX(HALF);
  return g.translate(x, y, z);
}
/** a part without its faces looking down, which stand on something */
function noFloor(g0: Geo): Geo {
  const g = g0.index ? g0.toNonIndexed() : g0;
  const n = g.getAttribute('normal');
  const keep: number[] = [];
  for (let i = 0; i < n.count; i += 3) if (n.getZ(i) > -0.99) keep.push(i, i + 1, i + 2);
  const out = new THREE.BufferGeometry();
  for (const name of Object.keys(g.attributes)) {
    const a = g.getAttribute(name) as THREE.BufferAttribute;
    const v = new Float32Array(keep.length * a.itemSize);
    keep.forEach((k, i) => v.set((a.array as Float32Array).subarray(k * a.itemSize, (k + 1) * a.itemSize), i * a.itemSize));
    out.setAttribute(name, new THREE.BufferAttribute(v, a.itemSize));
  }
  return out;
}

// ── bought parts ─────────────────────────────────────────────────────────────────────────────

/** a socket-head screw standing on the plane `y`, its head toward `s` */
const screw = (x: number, z: number, y: number, s: 1 | -1, r = 0.1): Geo => paint(stub(r, 0.09, 'y', x, y + s * 0.045, z, s, 6), DARK);
/** a flanged bearing on a plate's outer face */
const bearing = (x: number, z: number, y: number, s: 1 | -1, r: number, bore: number): Geo[] => [
  paint(stub(r, 0.06, 'y', x, y + s * 0.03, z, s, 20), STEEL),
  paint(stub((r + bore) / 2 + 0.03, 0.05, 'y', x, y + s * 0.075, z, s, 16), '#5a626d'),
];
/** a round standoff between the plates, and the screw through each into its end */
const standoff = (x: number, z: number, y0: number, y1: number, r = 0.17, screws = true): Geo[] => [
  paint(bar(r, y1 - y0, 'y', x, (y0 + y1) / 2, z, 12), STEEL),
  ...(screws ? [screw(x, z, y1 + PLATE_T, 1), screw(x, z, y0 - PLATE_T, -1)] : []),
];

/** the servo: 1.4 by 0.6, `SERVO_D` deep, its output at the origin pointing along +z and its body
 *  behind it toward -x. The aluminium middle case is what says "servo" at a distance. */
const SERVO_D = 0.72;
function servo(tab = true): Geo[] {
  const cx = -0.4;
  return [
    paint(chamferBoxAt(1.4, 0.6, 0.24, cx, 0, -0.12, 0.03), BLACK),
    paint(chamferBoxAt(1.46, 0.66, 0.34, cx, 0, -0.41, 0.02), '#8d96a2'),
    paint(chamferBoxAt(1.4, 0.6, SERVO_D - 0.58, cx, 0, -0.58 - (SERVO_D - 0.58) / 2, 0.03), BLACK),
    ...(tab ? [paint(chamferBoxAt(1.86, 0.53, 0.09, cx, 0, -0.34, 0.02), BLACK)] : []),
  ];
}
/** put local (x, y, z) onto the axes `ex`, `ez` at `o`; the third axis follows */
function place(parts: Geo[], o: readonly [number, number, number], ex: readonly [number, number, number], ez: readonly [number, number, number]): Geo[] {
  const X = new THREE.Vector3(...ex).normalize();
  const Z = new THREE.Vector3(...ez).normalize();
  const Y = new THREE.Vector3().crossVectors(Z, X);
  const m = new THREE.Matrix4().makeBasis(X, Y, Z).setPosition(...o);
  for (const g of parts) g.applyMatrix4(m);
  return parts;
}

/** THE FLYWHEEL MOTOR, face at `y` on the drive-side plate, its body toward -y: a gearmotor's
 *  steel gearbox, its can with a wrap of label, and the encoder's cap */
function motorBody(x: number, z: number, y: number, len: number): Geo[] {
  const seg = 20;
  const cap = Math.min(0.62, len * 0.26);
  const box = Math.min(0.95, len * 0.42);
  const turn = (pts: P2[], hex: string): Geo => paint(turnedPart(pts, seg).rotateZ(-HALF).translate(x, y, z), hex);
  return [
    turn([[0, 0], [0, MOTOR_R - 0.03], [0.03, MOTOR_R], [box - 0.03, MOTOR_R], [box, MOTOR_R - 0.03], [box, 0.6]], STEEL),
    turn([[box, 0.62], [len - cap - 0.05, 0.62]], '#2f353d'),
    turn([[box + 0.12, 0.62], [box + 0.12, 0.64], [box + 0.3, 0.64], [box + 0.3, 0.62]], SILVER),
    turn([[len - cap - 0.05, 0.62], [len - cap - 0.05, 0.68], [len - cap, 0.68], [len - cap, 0.56]], SILVER),
    turn([[len - cap, 0.56], [len - 0.05, 0.56], [len, 0.5], [len, 0]], BLACK),
  ];
}

/** a flanged pulley on a shaft: the belt's seat, two flanges, and a hub with its set screw */
function pulley(x: number, z: number, y: number, r: number): Geo[] {
  return [
    ...([-1, 1] as const).map((s) => paint(rod(r + 0.15, 0.05, 'y', x, y + s * 0.18, z, 22), SILVER)),
    paint(stub(0.27, 0.2, 'y', x, y + 0.3, z, 1, 12), SILVER),
    paint(stub(0.06, 0.08, 'z', x, y + 0.31, z + 0.27, 1, 5), DARK),
  ];
}

// ── gears that turn with what they drive ─────────────────────────────────────────────────────

/** THE PINION'S ANGLE that keeps `n` teeth in mesh with a gear of `N` at angle `a`, the pinion
 *  standing at `phi` from the gear's centre. Both have a tooth centred on their own angle 0. */
export const meshAngle = (a: number, phi: number, N: number, n: number): number => phi + Math.PI + (Math.PI - (a - phi) * N) / n;

/** a node that turns itself from another node's pose whenever its matrix is composed, so nothing in
 *  `sync` has to know it exists */
function geared(name: string, pose: (n: THREE.Object3D) => void): THREE.Group {
  const g = new THREE.Group();
  g.name = name;
  g.updateMatrix = function (this: THREE.Group) {
    pose(this);
    THREE.Object3D.prototype.updateMatrix.call(this);
  };
  return g;
}

/** how far the ring's teeth stand off its pitch circle, and its teeth, for a ring of outer radius `ring` */
export function ringGear(ring: number): { rp: number; n: number } {
  const n = Math.round((2 * (ring - 0.9 * RING_M)) / RING_M);
  return { rp: ring / (1 + 1.8 / n), n };
}

/** WHERE A TURRET'S DRIVE STANDS on the deck, or null where nothing on the build leaves room */
export interface TurretDrive {
  /** its direction from the ring's centre, and the pinion's distance */
  phi: number;
  d: number;
  /** which way round its servo lies */
  turn: 1 | -1;
  /** its plan box in the robot frame */
  box: { x0: number; x1: number; y0: number; y1: number };
}
const DRIVES = new Map<string, (TurretDrive | null)[]>();
export function bbTurretDrives(spec: RobotSpec): (TurretDrive | null)[] {
  const l = bbLauncherOf(spec, 0);
  if (!bbIsTurreted(l)) return [];
  const keep = [...bbChassisKeepOuts(spec), ...intakeArmKeepOuts(spec)];
  const key = JSON.stringify([spec.length, spec.width, spec.drivetrain, keep]);
  const hit = DRIVES.get(key);
  if (hit) return hit;
  const ring = turretRadius(spec);
  const { rp, n } = ringGear(ring);
  const d = rp + (rp / n) * RING_PIN_N;
  const at = [turretLocal(spec, l.mount), ...(l.kind === 'twinturret' && l.mount2 ? [turretLocal(spec, l.mount2)] : [])];
  const hx = spec.length / 2 - 1.35;
  const hy = Math.min(spec.width / 2 - 0.85, bbInnerHalfWidth(spec));
  const top = BB_DECK_Z + 1.5;
  const free = (x0: number, x1: number, y0: number, y1: number, own: number): boolean => {
    if (x0 < -hx || x1 > hx || y0 < -hy || y1 > hy) return false;
    return keep.every((k: BbKeepOut) => {
      if (k.z0 > top || k.z1 < BB_DECK_Z) return true;
      const gx = Math.max(x0 - k.cx, 0, k.cx - x1);
      const gy = Math.max(y0 - k.cy, 0, k.cy - y1);
      // a turret's head is wide only above the drive's top, so its ring stands for it, padded
      if (k.r !== undefined) return k.what === 'turretHead' || (k.cx === at[own].x && k.cy === at[own].y) || Math.hypot(gx, gy) > k.r + 0.6;
      return gx > k.hx! + 0.15 || gy > k.hy! + 0.15 || (gx === 0 ? gy > k.hy! + 0.15 : gx > k.hx! + 0.15);
    });
  };
  const out = at.map((c, i): TurretDrive | null => {
    const inward = Math.atan2(-c.y, -c.x);
    const base = Math.hypot(c.x, c.y) > 0.5 ? inward : HALF;
    const tries = Array.from({ length: 36 }, (_, k) => base + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 18));
    for (const phi of tries) for (const turn of [1, -1] as const) {
      const u: P2 = [Math.cos(phi), Math.sin(phi)];
      const v: P2 = [-u[1] * turn, u[0] * turn];
      const cs = [[-0.42, 0.95], [0.42, 0.95], [-0.42, -1.4], [0.42, -1.4]].map(([a, b]): P2 => [c.x + u[0] * (d + a) + v[0] * b, c.y + u[1] * (d + a) + v[1] * b]);
      const box = { x0: Math.min(...cs.map((p) => p[0])), x1: Math.max(...cs.map((p) => p[0])), y0: Math.min(...cs.map((p) => p[1])), y1: Math.max(...cs.map((p) => p[1])) };
      if (free(box.x0, box.x1, box.y0, box.y1, i)) return { phi, d, turn, box };
    }
    return null;
  });
  if (DRIVES.size > 128) DRIVES.clear();
  DRIVES.set(key, out);
  return out;
}

// ── the head ─────────────────────────────────────────────────────────────────────────────────

const f = (v: number): string => v.toFixed(3);
/** what `renderRobots.ts` built that this replaces. The nodes, `bb-turret-exit` and the names in
 *  `KEEP` stay. */
const PLAIN = /^bb-(turret-(ring|plate|side-plate|flywheel|flywheel-hub|brace|throat|motor|shaft|belt|hood|hood-cheek)|shot-(arm|guide|hub)|fixed-riser)$/;

/** DRESS ONE SHOOTER: `group` is a `bb-turret` or a `bb-fixed-shooter` */
export function dressShooter(group: THREE.Object3D, spec: RobotSpec, which: 0 | 1, accent: string): void {
  const turreted = group.name === 'bb-turret';
  const head = group.userData.head as THREE.Object3D;
  const axle = group.userData.axle as THREE.Object3D;
  const pitch = group.userData.pitch as THREE.Object3D;
  const shot: SandboxShot = spec.sandbox?.shot ?? 'backspin';
  const old: THREE.Object3D[] = [];
  group.traverse((o) => {
    if ((o as THREE.Mesh).isMesh && PLAIN.test(o.name)) old.push(o);
  });
  for (const o of old) o.removeFromParent();

  const ring = turretRadius(spec);
  const L = layout(bbHead(which), ring, shot);
  const printed = solidMat(accent, 0.6, 0.05);
  const at = `${which}|${f(ring)}|${shot}`;
  const add = (to: THREE.Object3D, name: string, key: string, parts: () => Geo[], mat: THREE.Material, family: Parameters<typeof cast>[1], shadow = true): THREE.Mesh => {
    const mesh = new THREE.Mesh(framePart(`shooter:${key}`, parts), mat);
    mesh.name = name;
    to.add(shadow ? cast(mesh, family) : tag(mesh, family));
    return mesh;
  };

  if (turreted) dressTurret(group, head, spec, which, ring, L, add, printed);
  else {
    const r = add(group, 'bb-fixed-riser', `stand|${at}`, () => standParts(L), metal(), 'alu');
    r.rotation.z = head.rotation.z;
  }
  add(head, 'bb-turret-plate', `plate|${turreted ? 'turn' : 'fixed'}|${at}`, () => tableParts(L, turreted), metal(), 'alu');

  if (shot === 'topspin' || shot === 'flat') dressArm(axle, pitch, L, at, shot, add, printed);
  else dressWheelHead(axle, pitch, L, at, shot, add, printed);
}

type Add = (to: THREE.Object3D, name: string, key: string, parts: () => Geo[], mat: THREE.Material, family: Parameters<typeof cast>[1], shadow?: boolean) => THREE.Mesh;

/** THE TURRET'S DRIVE: the ring gear on the head, its race and the servo on the chassis */
function dressTurret(group: THREE.Object3D, head: THREE.Object3D, spec: RobotSpec, which: 0 | 1, ring: number, L: Lay, add: Add, printed: THREE.Material): void {
  const { rp, n } = ringGear(ring);
  const bore = Math.min(L.H.elemR + 0.25, ring - 0.45);
  add(head, 'bb-turret-ring', `ring|${f(ring)}|${which}`, () => [noFloor(spur(rp, n, BB_TURRET_RING_H - RING_Z0, bore + 0.02, undefined, 12)).translate(0, 0, RING_Z0)], printed, 'nylon');
  const drive = bbTurretDrives(spec)[which] ?? null;
  const key = drive ? `${f(drive.phi)}|${f(drive.d)}|${drive.turn}` : 'none';
  const pinR = (rp / n) * RING_PIN_N;
  add(group, 'bb-kit:base', `base|${f(ring)}|${which}|${key}`, () => {
    const p = [paint(noFloor(chamferRing(bore, ring - 0.32, RING_Z0 - 0.02, 0.03, 32)), STEEL)];
    if (!drive) return p;
    // the drive's plate reaches out from under the ring; the servo hangs over its pinion on two posts
    const q: Geo[] = [];
    const s = path(new THREE.Shape(), hull([[ring - 1.0, -0.9, 0.2], [ring - 1.0, 0.7, 0.2], [drive.d, 0.7, 0.24], [drive.d, -1.15, 0.24]], 12), 0);
    q.push(paint(plateExtrude(s, 0.1, 0.02, 4), ALU));
    const top = BB_TURRET_RING_H + 0.03;
    q.push(...place(servo(), [drive.d, 0, top], [0, 1, 0], [0, 0, -1]));
    for (const y of [0.42, -1.22]) {
      q.push(paint(bar(0.11, top + 0.18, 'z', drive.d, y, 0.1 + (top + 0.18) / 2, 8), SILVER));
      q.push(paint(stub(0.12, 0.08, 'z', drive.d, y, top + 0.37, 1, 6), DARK));
    }
    for (const g of q) {
      if (drive.turn < 0) mirrorY(g);
      p.push(g.rotateZ(drive.phi));
    }
    return p;
  }, metal(), 'alu');
  if (!drive) return;
  const pin = geared('bb-kit:turret-pinion', (o) => {
    o.rotation.z = meshAngle(head.rotation.z, drive.phi, n, RING_PIN_N);
  });
  pin.position.set(Math.cos(drive.phi) * drive.d, Math.sin(drive.phi) * drive.d, 0);
  add(pin, 'bb-kit:turret-pinion-gear', `ringPinion|${f(pinR)}`, () => [
    paint(spur(pinR, RING_PIN_N, BB_TURRET_RING_H - RING_Z0 - 0.04, 0).translate(0, 0, RING_Z0 + 0.02), STEEL),
    paint(bar(0.2, 0.09, 'z', 0, 0, RING_Z0 - 0.045, 10), DARK),
  ], metal(), 'steel', false);
  group.add(pin);
}

/** a part mirrored across y = 0, its faces wound back outward */
function mirrorY(g: Geo): void {
  g.scale(1, -1, 1);
  if (g.index) {
    const a = g.index.array;
    for (let i = 0; i + 2 < a.length; i += 3) [a[i + 1], a[i + 2]] = [a[i + 2], a[i + 1]];
    return;
  }
  for (const name of Object.keys(g.attributes)) {
    const at = g.getAttribute(name) as THREE.BufferAttribute;
    const k = at.itemSize;
    for (let i = 0; i + 2 < at.count; i += 3)
      for (let c = 0; c < k; c++) {
        const b = at.array[(i + 1) * k + c];
        at.array[(i + 1) * k + c] = at.array[(i + 2) * k + c];
        at.array[(i + 2) * k + c] = b;
      }
  }
}

/** THE TURNTABLE (round, bolted to the ring gear) or the fixed shooter's bench, and the four angle
 *  brackets the side plates stand in. Head frame. */
function tableParts(L: Lay, round: boolean): Geo[] {
  const { H } = L;
  const x0 = -(L.guide0 - H.axleX);
  const x1 = Math.min(H.elemR + 0.14, L.disc - 0.8);
  const hw = H.elemR + 0.12;
  const s = new THREE.Shape();
  const bolts: P2[] = [];
  const [b0, b1] = bench(L);
  const cx = (b0 + b1) / 2;
  const bx = (b1 - b0) / 2;
  const by = L.yOut + 0.55;
  if (round) {
    s.absarc(0, 0, L.disc, 0, Math.PI * 2, false);
    for (let i = 0; i < 12; i++) if (i % 3) bolts.push([(L.disc - 0.2) * Math.cos((i * Math.PI) / 6), (L.disc - 0.2) * Math.sin((i * Math.PI) / 6)]);
  } else {
    path(s, [[cx - bx, -by], [cx + bx, -by], [cx + bx, by], [cx - bx, by]], 0.3);
    for (const x of [cx - bx + 0.25, cx + bx - 0.25]) for (const y of [-1, 1]) bolts.push([x, y * (by - 0.2)]);
  }
  s.holes.push(path(new THREE.Path(), [[x0, -hw], [x1, -hw], [x1, hw], [x0, hw]], round ? 0.75 : 0.3, true));
  const zb = BB_TURRET_RING_H;
  const zt = BB_TURRET_PLATE_TOP_Z - BB_DECK_Z;
  const p = [paint(noFloor(plateExtrude(s, zt - zb, 0.03, round ? 18 : 5)).translate(0, 0, zb), '#59626e')];
  for (const [x, y] of bolts) p.push(paint(stub(0.11, 0.08, 'z', x, y, zt + 0.04, 1, 6), STEEL));
  for (const sy of [1, -1] as const)
    for (const x of L.foot1 - L.foot0 > 1.8 ? [L.foot0 + 0.46, L.foot1 - 0.46] : [(L.foot0 + L.foot1) / 2]) {
      const X = x + H.axleX;
      const l = path(new THREE.Shape(), [[0, 0], [0.42, 0], [0.42, 0.09], [0.09, 0.09], [0.09, 0.36], [0, 0.36]], 0);
      // its section in (y, z), run along x
      const g = new THREE.ExtrudeGeometry(l, { depth: 0.8, bevelEnabled: false }).applyMatrix4(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0))).translate(X - 0.4, L.yOut, zt);
      if (sy < 0) mirrorY(g);
      p.push(paint(g, SILVER));
      for (const dx of [-0.22, 0.22]) p.push(paint(stub(0.09, 0.07, 'z', X + dx, sy * (L.yOut + 0.27), zt + 0.125, 1, 6), DARK));
    }
  return p;
}

/** a fixed shooter's bench, fore and aft: under both feet and round the whole feed slot */
const bench = (L: Lay): [number, number] => [Math.min(L.foot0 + L.H.axleX - 0.25, -L.H.elemR - 0.5), L.foot1 + L.H.axleX + 0.25];

/** what a FIXED shooter stands on where a turret has its ring: two channels bolted to the deck */
function standParts(L: Lay): Geo[] {
  const [b0, b1] = bench(L);
  const cx = (b0 + b1) / 2;
  const len = b1 - b0 + 0.4;
  const h = BB_TURRET_RING_H;
  const p: Geo[] = [];
  for (const s of [1, -1] as const) {
    const y = s * (L.yOut + 0.02);
    p.push(paint(chamferBoxAt(len, 0.09, h, cx, y, h / 2, 0.02), SILVER));
    for (const z of [0.045, h - 0.05]) p.push(paint(chamferBoxAt(len, 0.55, 0.09, cx, y + s * 0.27, z, 0.02), SILVER));
    for (const x of [-1, 1]) p.push(paint(rod(0.12, 0.09, 'z', cx + x * (len / 2 - 0.3), y + s * 0.32, 0.135, 8), DARK));
  }
  return p;
}

/** the servo that turns a sector on the plain side, standing off the plate along `dir` */
function hoodServo(L: Lay, o: P2, dir: P2): Geo[] {
  const y = -(L.yOut + 0.3);
  const c: P2 = [o[0] + dir[0] * HOOD_CENTRE, o[1] + dir[1] * HOOD_CENTRE];
  const p = place(servo(), [c[0], y, c[1]], [-dir[0], 0, -dir[1]], [0, 1, 0]);
  // two posts off the plate into its far tab and a side plate of the bracket
  const k = dir[0] > 0 ? 1 : -1;
  const up: P2 = [-dir[1] * k, dir[0] * k];
  const y1 = y - 0.385;
  const q = (a: number, b: number): P2 => [c[0] + dir[0] * a + up[0] * b, c[1] + dir[1] * a + up[1] * b];
  const s = path(new THREE.Shape(), hull([[...q(0.5, 0.52), 0.17], [...q(1.22, 0.5), 0.17], [...q(1.22, -0.1), 0.17], [...q(0.3, -0.1), 0.17]], 12), 0);
  p.push(paint(slab(s, 0.08, y1 - 0.04, 0.015, 3), SILVER));
  for (const [a, b] of [[0.5, 0.52], [1.22, 0.5], [1.22, 0]]) {
    const [x, z] = q(a, b);
    p.push(paint(bar(0.1, -y1 - L.yOut, 'y', x, (y1 - L.yOut) / 2, z, 8), SILVER));
    p.push(screw(x, z, y1 - 0.08, -1, 0.09));
  }
  return p;
}

/** the pinion on that servo */
function hoodPinion(parent: THREE.Object3D, L: Lay, o: P2, dir: P2, angle: () => number, add: Add): void {
  const phi = Math.atan2(dir[1], dir[0]);
  const node = geared('bb-kit:hood-pinion', (n) => {
    n.rotation.y = -meshAngle(angle(), phi, SECTOR_N, HOOD_PIN_N);
  });
  node.position.set(o[0] + dir[0] * HOOD_CENTRE, 0, o[1] + dir[1] * HOOD_CENTRE);
  const y = -(L.yOut + 0.16);
  add(node, 'bb-kit:hood-pinion-gear', `hoodPinion|${f(y)}`, () => [
    paint(spur(HOOD_PIN_R, HOOD_PIN_N, 0.18, 0).translate(0, 0, -0.09).rotateX(HALF).translate(0, y, 0), STEEL),
    paint(rod(0.13, 0.1, 'y', 0, y - 0.1, 0, 10), DARK),
  ], metal(), 'steel', false);
  parent.add(node);
}

/** the sector gear whose teeth reach every angle its pinion meets, `lo..hi` in its own frame */
function sectorParts(y: number, lo: number, hi: number, t = 0.14): Geo[] {
  const step = (Math.PI * 2) / SECTOR_N;
  return [spur(SECTOR_R, SECTOR_N, t, 0, { i0: Math.floor(lo / step) - 1, i1: Math.ceil(hi / step) + 1, hub: 0.62 }).translate(0, 0, -t / 2).rotateX(HALF).translate(0, y, 0)];
}

/** THE FLYWHEEL'S TYRE: smooth, crowned, open where its hubs are */
function tyre(r: number, w: number): Geo {
  const h = w / 2;
  return turnedPart([[-h, r * 0.7], [-h, r - 0.1], [-h + 0.05, r - 0.02], [-h + 0.16, r], [h - 0.16, r], [h - 0.05, r - 0.02], [h, r - 0.1], [h, r * 0.7]], 40).rotateZ(HALF);
}
/** its hub on one side: a spoked disc, the screws through it, and the clamp on the shaft */
function hub(r: number, y: number, s: 1 | -1): Geo[] {
  const d = path(new THREE.Shape(), hull([[0, 0, r]], 28), 0);
  for (let i = 0; i < 6; i++) d.holes.push(hole(Math.cos((i * Math.PI) / 3) * r * 0.66, Math.sin((i * Math.PI) / 3) * r * 0.66, r * 0.2));
  const p = [paint(slab(d, 0.1, y, 0, 5), SILVER), paint(stub(0.36, 0.2, 'y', 0, y + s * 0.15, 0, s, 14), STEEL)];
  for (let i = 0; i < 6; i++) p.push(paint(stub(0.075, 0.05, 'y', Math.cos(((i + 0.5) * Math.PI) / 3) * r * 0.78, y + s * 0.075, Math.sin(((i + 0.5) * Math.PI) / 3) * r * 0.78, s, 5), DARK));
  return p;
}

/** a side plate: the outline round its bosses, less its pockets */
function plateShape(out: readonly (readonly [number, number, number])[], pockets: readonly P2[][], round: readonly THREE.Path[] = []): THREE.Shape {
  const s = path(new THREE.Shape(), hull(out), 0);
  for (const p of pockets) if (p.length > 2) s.holes.push(path(new THREE.Path(), p, 0.2, true, 3));
  s.holes.push(...round);
  return s;
}

/** BACKSPIN (the standard head) and the DEFLECTOR: one flywheel between two plates */
function dressWheelHead(axle: THREE.Object3D, pitch: THREE.Object3D, L: Lay, at: string, shot: 'backspin' | 'deflector', add: Add, printed: THREE.Material): void {
  const { H, motor: M, feed: F, z0 } = L;
  const flat = shot === 'deflector';
  const hinge = bbDeflectorHinge(H);
  const yIn = L.yOut - PLATE_T;
  const yMid = L.yOut - PLATE_T / 2;
  const x0 = L.foot0;
  const x1 = L.foot1;
  const g: P2 = [(x0 + x1) / 2 + 0.1, z0];
  const mr = 0.92;
  const lobe = along(H.hoodR + 2.24);
  const s1: P2 = [M[0] - 0.06, M[1] - 1.62];
  const s2: P2 = [-0.78, z0 + 0.24];
  // the motor's face bolts to the drive side; its encoder end shows through the plain one
  const plate = (side: 1 | -1): Geo[] => {
    const eye = side < 0 ? [ngon(M[0], M[1], 0.64, 20)] : [];
    if (flat) {
      const h: P2 = [hinge.x, hinge.z];
      return [slab(plateShape(
        [[0, 0, 0.78], [M[0], M[1], mr], [h[0], h[1], 0.5], [F.x, F.z, 0.4], [x0, z0, 0], [x1, z0, 0], [s2[0], s2[1], 0.24]],
        [
          pocket([[0, 0], h, g], [0.36, 0.17, 0.17], [[0, 0, 0.8], [h[0], h[1], 0.52]]),
          pocket([h, M, g], [0.36, 0.17, 0.17], [[h[0], h[1], 0.52], [M[0], M[1], 0.94]]),
          pocket([[0, 0], g, [x1, z0]], [0.17, 0.44, 0.1], [[0, 0, 0.8], [s2[0], s2[1], 0.3]]),
        ],
        eye,
      ), PLATE_T, 0)];
    }
    // the arm's own windows, between the belt's two runs and past the hood's servo
    const far = Math.hypot(M[0], M[1]) - 1.05;
    const window = (a: number, b: number): P2[] => pocket([along(a, -0.42), along(b, -0.42), along(b, 0.12), along(a, 0.12)], [0, 0, 0, 0], []);
    const half = (0.95 + far) / 2;
    const arm = side > 0 ? [window(0.95, half - 0.12), window(half + 0.12, far)] : [window(3.32, far)];
    return [slab(plateShape(
      [[0, 0, 0.78], [M[0], M[1], mr], [lobe[0], lobe[1], 0.32], [F.x, F.z, 0.4], [x0, z0, 0], [x1, z0, 0], [s2[0], s2[1], 0.24]],
      [
        pocket([[0, 0], M, g], [0.3, 0.17, 0.17], [[0, 0, 0.8], [M[0], M[1], 0.94]]),
        pocket([M, [x0 - 0.05, z0], g], [0.2, 0.44, 0.17], [[M[0], M[1], 0.94], [F.x, F.z, 0.44]]),
        pocket([[0, 0], g, [x1, z0]], [0.17, 0.44, 0.1], [[0, 0, 0.8], [s2[0], s2[1], 0.3]]),
        ...arm,
      ],
      eye,
    ), PLATE_T, 0)];
  };
  for (const s of [1, -1] as const) add(axle, 'bb-turret-side-plate', `side|${s}|${at}`, () => plate(s), solidMat(PLATE, 0.32, 0.5), 'alu').position.y = s * yMid;

  const w = H.elemR;
  add(axle, 'bb-turret-flywheel', `tyre|${f(BB_FLYWHEEL_R)}|${f(w)}`, () => [tyre(BB_FLYWHEEL_R, w)], solidMat(RUBBER, 0.7, 0), 'rubber');
  const ra = 0.6;
  const rb = 0.48;
  add(axle, 'bb-turret-shaft', `metal|${at}`, () => {
    const yb = L.beltY;
    const tube = -(L.yOut + 0.32);
    const p: Geo[] = [
      ...hub(BB_FLYWHEEL_R * 0.72, w / 2 - 0.02, 1),
      ...hub(BB_FLYWHEEL_R * 0.72, -w / 2 + 0.02, -1),
      // the inertia disc, on the plain side
      paint(rod(1.08, 0.2, 'y', 0, -w / 2 - 0.36, 0, 28), '#767f8a'),
      paint(rod(0.16, yb + 0.52 - tube, 'y', 0, (yb + 0.52 + tube) / 2, 0, 12), STEEL),
      ...bearing(0, 0, L.yOut, 1, 0.46, 0.2),
      ...bearing(0, 0, -L.yOut, -1, 0.74, 0.5),
      ...pulley(0, 0, yb, ra),
      ...pulley(M[0], M[1], yb, rb),
      paint(stub(0.12, yb + 0.42 - yIn, 'y', M[0], (yb + 0.42 + yIn) / 2, M[1], 1, 8), STEEL),
      ...motorBody(M[0], M[1], yIn, 2 * yIn - 0.12),
      ...standoff(s2[0], s2[1], -yIn, yIn, 0.16, false),
    ];
    // a deflector's hinge pin ties its plates at the back
    if (!flat) p.push(...standoff(lobe[0], lobe[1], -yIn, yIn), ...standoff(s1[0], s1[1], -yIn, yIn));
    for (let i = 0; i < 4; i++) p.push(screw(M[0] + Math.cos((i + 0.5) * HALF) * 0.72, M[1] + Math.sin((i + 0.5) * HALF) * 0.72, L.yOut, 1, 0.08));
    return p;
  }, metal(), 'steel');

  // the belt, and the feed wheel in the same rubber
  add(axle, 'bb-turret-belt', `belt|${at}`, () => [
    slab(beltLoop([0, 0], ra, M, rb, 0.09), 0.28, L.beltY, 0, 1),
    turnedPart([[-0.24, 0], [-0.24, F.r - 0.04], [-0.2, F.r], [0.2, F.r], [0.24, F.r - 0.04], [0.24, 0]], 18).rotateZ(HALF).translate(F.x, 0, F.z),
  ], solidMat('#1c1f24', 0.7, 0), 'belt');

  // the feed guide: a smooth printed wall the element slides up, slotted for the feed wheel
  add(axle, 'bb-turret-throat', `guide|${at}`, () => guideParts(L, flat), printed, 'nylon');

  add(axle, 'bb-kit:head', `head|${at}`, () => {
    // the feed servo, outside the plain plate on the feed wheel's own shaft
    const y = -(L.yOut + 0.06);
    const p = place(servo(), [F.x, y, F.z], [0, 0, -1], [0, 1, 0]);
    p.push(paint(rod(0.13, yIn + 0.3, 'y', F.x, -(yIn + 0.3) / 2, F.z, 10), STEEL));
    p.push(...hoodServo(L, flat ? [hinge.x, hinge.z] : [0, 0], flat ? hingeDir(hinge) : ARM));
    return p;
  }, mixMat(), 'nylon');

  const ys = -(L.yOut + 0.16);
  if (flat) {
    dressDeflector(axle, L, at, add, printed, ys);
    return;
  }
  // THE HOOD
  const [a0, a1] = [HALF, L.tail];
  add(pitch, 'bb-turret-hood', `hood|${at}`, () => [bent(H.hoodR, H.hoodR + SHEET_T, a0, a1, L.armY1 * 2, 8)], smoke(), 'poly', false);
  add(pitch, 'bb-turret-hood-cheek', `hoodArm|${at}`, () => {
    const p: Geo[] = [];
    for (const s of [1, -1] as const) p.push(paint(slab(hoodArm(H.hoodR, L.tail), L.armY1 - L.armY0, (s * (L.armY0 + L.armY1)) / 2, 0, 3), SILVER));
    // the stiffener at the lip and one behind it, and the screws that hold the sheet to the arms
    for (const a of [a0 + 0.04, a0 + 0.25]) p.push(paint(chamferBoxAt(0.24, L.armY1 * 2, 0.07, 0, 0, H.hoodR + SHEET_T + 0.035, 0.015).rotateY(-(a - HALF)), SILVER));
    // the tube the arms turn on, out through the plain plate to the sector gear
    p.push(paint(stub(0.46, L.yOut + 0.3 - L.armY0, 'y', 0, -(L.yOut + 0.3 + L.armY0) / 2, 0, -1, 20), STEEL));
    p.push(paint(rod(0.44, 0.16, 'y', 0, L.armY0 - 0.08, 0, 20), STEEL));
    for (let i = 0; i < 4; i++) p.push(paint(stub(0.07, 0.05, 'y', Math.cos((i + 0.5) * HALF) * 0.54, ys - 0.095, Math.sin((i + 0.5) * HALF) * 0.54, -1, 6), DARK));
    return p;
  }, metal(), 'alu');
  add(pitch, 'bb-kit:hood-sector', `sector|${at}`, () => sectorParts(ys, ARM_TH - PITCH_MAX, ARM_TH), printed, 'nylon', false);
  hoodPinion(axle, L, [0, 0], ARM, () => -pitch.rotation.y, add);
}

/** a hood arm: a boss on the pivot tube, two spokes and a rim, the hood's own wrap wide */
function hoodArm(hoodR: number, tail: number): THREE.Shape {
  const half = (tail - HALF) / 2;
  const mid = HALF + half;
  const R = hoodR;
  const rim: P2[] = Array.from({ length: 9 }, (_, i): P2 => [R * Math.cos(HALF + (i / 8) * 2 * half), R * Math.sin(HALF + (i / 8) * 2 * half)]);
  const s = path(new THREE.Shape(), hull([[0, 0, 0.62], ...rim.map((p): [number, number, number] => [p[0], p[1], 0])]), 0);
  // two pockets, a cross web between them
  const u: P2 = [Math.cos(mid), Math.sin(mid)];
  const at = (a: number, b: number): P2 => [u[0] * a - u[1] * b, u[1] * a + u[0] * b];
  const wide = (a: number): number => 0.62 + (R * Math.sin(half) - 0.62) * (a / R) - 0.3;
  for (const [a, b] of [[0.98, 2.05], [2.33, R * Math.cos(half) - 0.34]]) s.holes.push(path(new THREE.Path(), [at(a, wide(a)), at(a, -wide(a)), at(b, -wide(b)), at(b, wide(b))], 0.2, true));
  return s;
}

/** a bent sheet's round faces shaded round: normals along the radius from the axle */
function round(g: Geo): Geo {
  const p = g.getAttribute('position');
  const n = g.getAttribute('normal') as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const r = Math.hypot(p.getX(i), p.getZ(i));
    const d = (n.getX(i) * p.getX(i) + n.getZ(i) * p.getZ(i)) / r;
    if (Math.abs(d) > 0.97) n.setXYZ(i, (Math.sign(d) * p.getX(i)) / r, 0, (Math.sign(d) * p.getZ(i)) / r);
  }
  return g;
}
/** an arc of sheet about the axle, `r0..r1` thick and `w` wide */
function bent(r0: number, r1: number, a0: number, a1: number, w: number, steps: number): Geo {
  const s = new THREE.Shape();
  s.absarc(0, 0, r1, a0, a1, false);
  s.absarc(0, 0, r0, a1, a0, true);
  s.closePath();
  return round(slab(s, w, 0, 0, steps));
}

/** THE FEED GUIDE, in the plates' channel: one wall with the feed wheel's slot in it, straight up
 *  from the turntable, then bent round behind the hood's sweep */
function guideParts(L: Lay, flat: boolean): Geo[] {
  const { feed: F, z0 } = L;
  const hw = L.H.plateGap / 2 - 0.02;
  const top = flat ? -0.05 : 0;
  const s = path(new THREE.Shape(), [[-hw, z0], [hw, z0], [hw, top], [-hw, top]], 0);
  const lo = Math.max(z0 + 0.14, F.z - F.r - 0.1);
  const hi = Math.min(top - 0.2, F.z + F.r + 0.1);
  s.holes.push(path(new THREE.Path(), [[-0.34, lo], [0.34, lo], [0.34, hi], [-0.34, hi]], 0.12, true));
  // the wall's outline in (y, z), its thickness along x
  const wall = new THREE.ExtrudeGeometry(s, { depth: L.guide1 - L.guide0, bevelEnabled: false }).applyMatrix4(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0))).translate(-L.guide1, 0, 0);
  return flat ? [wall] : [wall, bent(L.guide0, L.guide1, (151 * Math.PI) / 180, Math.PI, hw * 2, 5)];
}

const hingeDir = (h: { x: number; z: number }): P2 => {
  const l = Math.hypot(h.x, h.z);
  return [-h.x / l, -h.z / l];
};

/** THE DEFLECTOR'S own gear: its plate, pin and ribs are on the hinge node, which turns half as fast */
function dressDeflector(axle: THREE.Object3D, L: Lay, at: string, add: Add, printed: THREE.Material, ys: number): void {
  const node = axle.getObjectByName('bb-deflector')!;
  const h = bbDeflectorHinge(L.H);
  const dir = hingeDir(h);
  const phi = Math.atan2(dir[1], dir[0]);
  const k = L.H.elemR / 1.4;
  add(node, 'bb-kit:shot', `deflector|${at}`, () => {
    const p: Geo[] = [];
    const w = L.H.plateGap / 2 - 0.35;
    for (const y of [-w, 0, w]) p.push(paint(chamferBoxAt(0.62, 0.5, 0.22, 0, y, 0.29, 0.05), STEEL));
    for (const y of [-w * 0.55, w * 0.55]) p.push(paint(chamferBoxAt(2.5 * k, 0.16, 0.3, -0.4 * k, y, 0.33, 0.03), SILVER));
    for (const y of [-w, w]) for (const x of [-1.55 * k, -0.75 * k, 0.75 * k]) p.push(paint(rod(0.12, 0.08, 'z', x, y, 0.24, 8), DARK));
    p.push(paint(rod(0.2, 0.5, 'y', 0, ys + 0.1, 0, 14), STEEL));
    return p;
  }, metal(), 'alu');
  add(node, 'bb-kit:hood-sector', `sector|${at}`, () => sectorParts(ys, phi - (85 * Math.PI) / 180, phi - Math.PI / 4), printed, 'nylon', false);
  hoodPinion(axle, L, [h.x, h.z], dir, () => -node.rotation.y, add);
}

/** TOPSPIN and FLAT: a yoke on the turntable, and an arm that tilts in it with the wheels on */
function dressArm(axle: THREE.Object3D, pitch: THREE.Object3D, L: Lay, at: string, shot: 'topspin' | 'flat', add: Add, printed: THREE.Material): void {
  const { H, z0 } = L;
  const top = shot === 'topspin';
  const yMid = L.yOut - PLATE_T / 2;
  const yIn = L.yOut - PLATE_T;
  const w = bbShotWheel(H, shot);
  const guideZ = H.pathR - H.elemR - 0.03;
  // the flat arm's motors hang where the topspin's sector turns, so its own drive is inside the yoke
  const phi = top ? ARM_TH : (-15 * Math.PI) / 180;
  const dir: P2 = [Math.cos(phi), Math.sin(phi)];
  const f0 = L.foot0;
  const f1 = L.foot1;
  const post = along(3.05, 0.2);
  for (const s of [1, -1] as const) {
    add(axle, 'bb-turret-side-plate', `side|${at}`, () => {
      const under = pocket([[0, 0], [f0, z0], [f1, z0]], [0.24, 0.44, 0.24], [[0, 0, 0.86]]);
      if (top) return [slab(plateShape([[0, 0, 0.82], [post[0], post[1], 0.55], [f0, z0, 0], [f1, z0, 0]], [pocket([[0, 0], post, [f0, z0]], [0.42, 0.34, 0.34], [[0, 0, 0.86], [post[0], post[1], 0.55]]), under]), PLATE_T, 0)];
      // the servo's end of a flat yoke reaches out over the turret's drive
      const o = path(new THREE.Shape(), [[f0, z0], [f1, z0], [f1, -1.02], [1.9, -0.82], [2.1, 0.3], [1.75, 0.94], [0.25, 0.86], [-0.5, 0.72], [-0.86, 0.2]], 0.3);
      if (under.length > 2) o.holes.push(path(new THREE.Path(), under, 0.2, true));
      return [slab(o, PLATE_T, 0)];
    }, solidMat(PLATE, 0.32, 0.5), 'alu').position.y = s * yMid;
  }
  // the tilting part
  const arm = (): THREE.Shape => {
    const c: [number, number, number][] = top
      ? [[0, 0, 0.72], [w.x, w.z, 0.62], [0.45, guideZ - 0.05, 0.22], [-1.05, guideZ - 0.05, 0.22]]
      : [[0, 0, 0.72], [0.75, guideZ - 0.2, 0.06], [-0.95, guideZ - 0.2, 0.06]];
    const s = path(new THREE.Shape(), hull(c), 0);
    if (top) {
      const a: P2 = [w.x, w.z];
      s.holes.push(path(new THREE.Path(), pocket([a, [-1.18, guideZ + 0.1], [0.55, guideZ + 0.1]], [0.1, 0.16, 0.26], [[w.x, w.z, 0.72]]), 0.24, true));
    }
    return s;
  };
  add(pitch, 'bb-shot-arm', `arm|${at}`, () => {
    const p: Geo[] = [];
    for (const s of [1, -1] as const) p.push(paint(slab(arm(), L.armY1 - L.armY0, (s * (L.armY0 + L.armY1)) / 2, 0.012, 6), SILVER));
    if (!top) {
      // the deck the two wheels stand on
      const d = path(new THREE.Shape(), [[-1.3, -(w.y + 0.85)], [0.7, -(w.y + 0.85)], [0.7, w.y + 0.85], [-1.3, w.y + 0.85], [-1.3, L.yOut + 0.1], [-0.92, L.yOut + 0.02], [-0.92, -L.yOut - 0.02], [-1.3, -L.yOut - 0.1]], 0.4);
      for (const y of [-1, 1]) d.holes.push(path(new THREE.Path(), [[-0.62, y * 0.75 - 0.45], [0.38, y * 0.75 - 0.45], [0.38, y * 0.75 + 0.45], [-0.62, y * 0.75 + 0.45]], 0.25, true));
      p.push(paint(plateExtrude(d, 0.12, 0.025, 5).translate(0, 0, guideZ - 0.12), SILVER));
    }
    return p;
  }, metal(), 'alu');
  add(pitch, 'bb-shot-guide', `shotGuide|${at}`, () => {
    if (!top) return [chamferBoxAt(1.5, 0.3, 0.08, -0.12, 0, guideZ, 0.02)];
    // a curved shoe the element rolls over, lipped at both ends
    const s = path(new THREE.Shape(), [[0.62, guideZ - 0.12], [0.5, guideZ], [-1.1, guideZ], [-1.32, guideZ - 0.14], [-1.2, guideZ - 0.24], [0.52, guideZ - 0.24]], 0.12);
    return [slab(s, L.armY0 * 2 - 0.02, 0, 0, 4)];
  }, printed, 'nylon');
  const tyres = (r: number, width: number, y: number): void => {
    const m = add(pitch, 'bb-turret-flywheel', `tyre|${f(r)}|${f(width)}`, () => [tyre(r, width)], solidMat(RUBBER, 0.7, 0), 'rubber');
    m.position.set(w.x, y, w.z);
    if (!top) m.rotation.x = HALF;
  };
  if (top) tyres(w.z - H.pathR - H.elemR + 0.3, H.elemR, 0);
  else for (const s of [1, -1]) tyres(BB_FLYWHEEL_R, 1, s * w.y);

  const lo = phi - PITCH_MAX;
  const ys = top ? -(L.yOut + 0.16) : -(L.armY0 + L.armY1) / 2;
  add(pitch, 'bb-shot-hub', `shotMetal|${at}`, () => {
    if (top) {
      const r = w.z - H.pathR - H.elemR + 0.3;
      const yb = L.beltY;
      return [
        ...[...hub(r * 0.72, H.elemR / 2 - 0.02, 1), ...hub(r * 0.72, -H.elemR / 2 + 0.02, -1)].map((g) => g.translate(w.x, 0, w.z)),
        paint(rod(0.16, yb + 0.5 + L.armY1 + 0.1, 'y', w.x, (yb + 0.5 - L.armY1 - 0.1) / 2, w.z, 12), STEEL),
        ...bearing(w.x, w.z, L.armY1, 1, 0.4, 0.2),
        ...bearing(w.x, w.z, -L.armY1, -1, 0.4, 0.2),
        ...pulley(0, 0, yb, 0.48),
        ...pulley(w.x, w.z, yb, 0.6),
        paint(rod(0.12, yb + 0.42 - L.armY0, 'y', 0, (yb + 0.42 + L.armY0) / 2, 0, 10), STEEL),
        paint(rod(0.4, L.yOut + 0.14 - L.armY1, 'y', 0, (L.yOut + 0.14 + L.armY1) / 2, 0, 20), STEEL),
        ...motorBody(0, 0, L.armY0, L.armY0 * 2 - 0.05),
        paint(rod(0.46, L.yOut + 0.3 - L.armY1, 'y', 0, -(L.yOut + 0.3 + L.armY1) / 2, 0, 24), STEEL),
      ];
    }
    const p: Geo[] = [paint(rod(0.2, L.armY1 * 2, 'y', 0, 0, 0, 14), STEEL)];
    for (const s of [1, -1] as const) {
      const wheel = [...hub(BB_FLYWHEEL_R * 0.72, 0.48, 1), ...hub(BB_FLYWHEEL_R * 0.72, -0.48, -1), paint(rod(0.16, 1.5, 'y', 0, -0.1, 0, 12), STEEL), paint(bar(0.42, w.z - 0.5 - guideZ, 'y', 0, -(0.5 + w.z - guideZ) / 2, 0, 16), SILVER)];
      for (const g of wheel) p.push(g.rotateX(HALF).translate(w.x, s * w.y, w.z));
      for (const g of motorBody(0, 0, 0, 1.4)) p.push(g.rotateX(HALF).translate(w.x, s * w.y, guideZ - 0.12));
      for (let i = 0; i < 4; i++) p.push(paint(rod(0.08, 0.06, 'z', w.x + Math.cos((i + 0.5) * HALF) * 0.5, s * w.y + Math.sin((i + 0.5) * HALF) * 0.5, guideZ + 0.03, 8), DARK));
    }
    return p;
  }, metal(), 'steel');
  if (top) add(pitch, 'bb-turret-belt', `belt|${at}`, () => [slab(beltLoop([0, 0], 0.48, [w.x, w.z], 0.6, 0.09), 0.28, L.beltY, 0, 1)], solidMat('#1c1f24', 0.7, 0), 'belt');
  add(pitch, 'bb-kit:hood-sector', `sector|${at}`, () => sectorParts(ys, lo, phi, top ? 0.14 : 0.09), printed, 'nylon', false);

  // what stays with the yoke: the pivot's bearings, the tie between the plates and the tilt servo
  add(axle, 'bb-kit:head', `head|${at}`, () => {
    const p: Geo[] = [];
    for (const s of [1, -1] as const) p.push(...bearing(0, 0, s * L.yOut, s, 0.74, top ? 0.5 : 0.2));
    if (top) p.push(...standoff(-0.5, z0 + 0.2, -yIn, yIn, 0.16), ...hoodServo(L, [0, 0], ARM));
    else {
      p.push(...standoff(-0.5, z0 + 0.2, -yIn, yIn, 0.16), paint(rod(0.2, 0.3, 'y', 0, L.yOut + 0.1, 0, 14), STEEL), paint(rod(0.2, 0.3, 'y', 0, -L.yOut - 0.1, 0, 14), STEEL));
      const c: P2 = [dir[0] * HOOD_CENTRE, dir[1] * HOOD_CENTRE];
      p.push(...place(servo(false), [c[0], ys + 0.16, c[1]], [0, 0, -1], [0, -1, 0]));
      // its bracket, on two posts off the plain plate
      const yb = ys + 0.585;
      const posts: P2[] = [[1.88, 0.28], [1.6, 0.74]];
      p.push(paint(slab(path(new THREE.Shape(), hull([[posts[0][0], posts[0][1], 0.17], [posts[1][0], posts[1][1], 0.17], [c[0] - 0.2, c[1] + 0.35, 0.12], [c[0] - 0.2, 0.68, 0.12]], 12), 0), 0.08, yb, 0.015), SILVER));
      for (const [x, z] of posts) p.push(paint(bar(0.1, yb + yIn, 'y', x, (yb - yIn) / 2, z, 8), SILVER), screw(x, z, yb + 0.04, 1, 0.09), screw(x, z, -L.yOut, -1));
    }
    return p;
  }, metal(), 'alu');
  if (top) hoodPinion(axle, L, [0, 0], dir, () => -pitch.rotation.y, add);
  else {
    const node = geared('bb-kit:hood-pinion', (n) => {
      n.rotation.y = -meshAngle(-pitch.rotation.y, phi, SECTOR_N, HOOD_PIN_N);
    });
    node.position.set(dir[0] * HOOD_CENTRE, ys, dir[1] * HOOD_CENTRE);
    add(node, 'bb-kit:hood-pinion-gear', `hoodPinion|flat`, () => [paint(spur(HOOD_PIN_R, HOOD_PIN_N, 0.16, 0).translate(0, 0, -0.08).rotateX(HALF), STEEL), paint(rod(0.13, 0.12, 'y', 0, 0.12, 0, 10), DARK)], metal(), 'steel', false);
    axle.add(node);
  }
  // the printed collar round the feed's slot
  add(axle, 'bb-turret-throat', `collar|${at}`, () => {
    const hw = H.elemR + 0.12;
    const s = path(new THREE.Shape(), [[-H.axleX - hw - 0.1, -hw - 0.1], [-H.axleX + hw + 0.1, -hw - 0.1], [-H.axleX + hw + 0.1, hw + 0.1], [-H.axleX - hw - 0.1, hw + 0.1]], 0.6);
    s.holes.push(path(new THREE.Path(), [[-H.axleX - hw, -hw], [-H.axleX + hw, -hw], [-H.axleX + hw, hw], [-H.axleX - hw, hw]], 0.55, true));
    return [plateExtrude(s, 0.22, 0.02, 6).translate(0, 0, z0 - 0.02)];
  }, printed, 'nylon', false);
}

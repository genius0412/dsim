/**
 * THE HIGH SHOOTER: the machine every launcher but the dumper wears on High, Ultra and Extreme, in
 * place of `renderRobots.ts`'s plain head. Ships in the bay's lazy chunk (`renderKit.ts` calls it).
 *
 * It is a picture and nothing else. The exit, the yaw, pitch and deflector nodes and every number in
 * `bbHead` are the sim's and stay where they are; what hangs on them is drawn here. Every bought part
 * is the size it is bought in: a 72 mm flywheel, a bare 5203, a full-size servo.
 *  · BACKSPIN: the wheel low in front, the element climbs behind it under a bent sheet hood.
 *  · FLAT: the same, the wheel a wide taped drum and the hood a carriage of three counter rollers
 *    running in arc slots in the side plates. They turn against the wheel and take the spin off.
 *  · TOPSPIN: the wheel high at the back, over the element, and a printed scoop low in front under it,
 *    both between two plates that tilt on a yoke.
 *  · DEFLECTOR: the wheel throws straight up into a plate on a hinge.
 *  · TURRET: a ring gear on a thin bearing, turned by a servo standing on the deck beside it.
 *
 * The axle frame: x forward, y left, z up, the origin on the hood's pivot, which is the flywheel's axle
 * on every head but topspin's. Angles are from +x toward +z, so a hood at elevation `p` stands `p`
 * further round than it is drawn at rest.
 */
import * as THREE from 'three';
import type { RobotSpec, SandboxShot } from '../../../types';
import { BB_DECK_Z, BB_FLYWHEEL_R, BB_HOOD_WRAP, BB_SHOOTER_PLATE_T, BB_SIDE_PLATE_BOTTOM_Z, BB_TURRET_PLATE_TOP_Z, BB_TURRET_RING_H, bbHead, bbUpperBody, bbUpperDeckZ, type BbHeadDims } from '../config';
import { turretLocal, turretRadius } from '../mounts';
import { bbIsTurreted, bbLauncherOf } from '../mechs';
import { bbChassisKeepOuts, bbFrontMarks, type BbKeepOut } from '../parts';
import { kitMat, mixMat, paint, rod } from './renderKit';
import { ALU, bbCounterRollers, bbDeflectorHinge, bbTopWheel, cast, chamferBoxAt, chamferRing, framePart, intakeArmKeepOuts, plateExtrude, solidMat, tag, turnedPart } from './renderRobots';

type P2 = [number, number];
/** an outline's corner and the radius it is rounded to */
type P3 = readonly [number, number, number];
type Geo = THREE.BufferGeometry;

const BLACK = '#15181d';
/** the machined plates: bright, near neutral */
const PLATE = '#b6bdc6';
const DARK = '#2b3038';
const STEEL = '#c3c9d1';
const SILVER = '#a7b0bb';
const RUBBER = '#17191d';
/** the yellow band every 5203 carries round its gearbox */
const LABEL = '#f0cc14';
const CARBON = '#343a43';
const HALF = Math.PI / 2;

/** bare metal of several shades in one mesh */
const metal = (): THREE.MeshStandardMaterial => kitMat('metal', { vertexColors: true, roughness: 0.34, metalness: 0.5 });
/** the hood's sheet: smoked polycarbonate */
const smoke = (): THREE.MeshStandardMaterial => kitMat('smoke', { color: '#39434f', roughness: 0.16, metalness: 0, transparent: true, opacity: 0.5, depthWrite: false });

// ── the layout ───────────────────────────────────────────────────────────────────────────────

/** the hood's sheet, and how far inside `hoodR + BB_HOOD_T` everything on the hood stays */
const SHEET_T = 0.1;
/** the flats the sheet is bent in; a stiffener sits square on the middle of one */
const HOOD_STEPS = 8;
/** the hood drive: a sector of `SECTOR_N` pitches a turn and its pinion, module `HOOD_M` */
const HOOD_M = 0.09;
const SECTOR_N = 28;
const HOOD_PIN_N = 10;
const SECTOR_R = (SECTOR_N * HOOD_M) / 2;
const HOOD_PIN_R = (HOOD_PIN_N * HOOD_M) / 2;
export const HOOD_CENTRE = SECTOR_R + HOOD_PIN_R;
/** the turret drive: the module its ring gear is rounded from */
const RING_M = 0.11;
/** the ring gear's underside, over its bearing (above the deck) */
const RING_Z0 = 0.19;
/** the no spin hood's rack: its module, and its pinion's teeth */
const RACK_M = 0.09;
const RACK_PIN_N = 12;

/** the arm from the axle to the motor */
const ARM_TH = (157 * Math.PI) / 180;
const ARM: P2 = [Math.cos(ARM_TH), Math.sin(ARM_TH)];
/** `r` out along it, `side` toward its underside */
const along = (r: number, side = 0): P2 => [ARM[0] * r - ARM[1] * side, ARM[1] * r + ARM[0] * side];
/** a topspin arm's tilt servo lies low, behind its pivot */
const TILT_TH = (188 * Math.PI) / 180;

const PITCH_MAX = (80 * Math.PI) / 180;
/** 3 mm plate */
const PLATE_T = 0.125;
/** a bare 5203: 37 mm across and 105 long */
const MOTOR_R = 0.73;
const MOTOR_L = 4.13;
/** a full-size servo: its case, how far its output stands over it, and its shaft's place along it */
const SERVO = { l: 1.57, w: 0.79, d: 1.42, out: 0.18, cx: -0.385, tab: 2.14, tabZ: -0.6 } as const;

interface Lay {
  H: BbHeadDims;
  /** the side plates' outer faces */
  yOut: number;
  /** the hood arms' band */
  armY0: number;
  armY1: number;
  /** the feed guide's face behind the element, and its back */
  guide0: number;
  guide1: number;
  /** the flywheel motor's axis */
  motor: P2;
  beltY: number;
  /** the turntable's radius, and the side plate's foot on it */
  disc: number;
  foot0: number;
  foot1: number;
  z0: number;
  /** where the hood's tail ends at rest: its wrap, or short of the turntable at full elevation */
  tail: number;
}

/** the furthest round, at rest, a thing on the hood `r` out can reach and still clear the turntable at
 *  full elevation */
const tailAt = (r: number): number => Math.PI + Math.asin(Math.min(1, (-BB_SIDE_PLATE_BOTTOM_Z - 0.08) / r)) - PITCH_MAX;

function layout(H: BbHeadDims, ring: number, shot: SandboxShot): Lay {
  const yOut = H.plateGap / 2 + BB_SHOOTER_PLATE_T;
  const straight = shot === 'deflector';
  const guide0 = straight ? H.pathR + H.elemR + 0.07 : H.hoodR + 0.3;
  const disc = ring - 0.3;
  // the foot stands on the round turntable, brackets included
  const chord = Math.sqrt(Math.max(1, disc * disc - (yOut + 0.42) ** 2));
  const m = H.hoodR + (shot === 'flat' ? 1.5 : 1.29);
  const top = shot === 'topspin';
  return {
    H,
    yOut,
    armY0: H.elemR + 0.02,
    armY1: H.plateGap / 2 + 0.015,
    guide0,
    guide1: guide0 + 0.12,
    // a deflector's plate swings down behind the feed, so its motor stays level with the axle
    motor: straight ? [-H.motorR, H.elemR > 1.5 ? -0.22 : 0] : [ARM[0] * m, ARM[1] * m],
    beltY: yOut + 0.36,
    disc,
    foot0: Math.max(-H.axleX - chord, top ? -3.7 : -(H.hoodR + 0.36)),
    foot1: top ? Math.min(0.95, -H.axleX + chord) : Math.min(-0.5, -H.axleX + chord),
    z0: BB_SIDE_PLATE_BOTTOM_Z,
    tail: Math.min(HALF + BB_HOOD_WRAP, tailAt(H.hoodR + SHEET_T)),
  };
}

/** THE NO SPIN HOOD'S DRIVE, at rest: the arc its pins run in, and its rack */
interface Rack {
  /** the pins' radius, and their two places */
  pin: number;
  at: [number, number];
  rp: number;
  n: number;
  /** where its pinion stands */
  phi: number;
  d: number;
}
function rackOf(H: BbHeadDims): Rack {
  const n = Math.round((2 * (H.hoodR - 0.32)) / RACK_M);
  const rp = (n * RACK_M) / 2;
  const phi = tailAt(rp + 0.09) - 0.2;
  return { pin: H.hoodR - 0.62, at: [HALF + 0.12, tailAt(H.hoodR + 0.55) - 0.12], rp, n, phi, d: rp + (RACK_PIN_N * RACK_M) / 2 };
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

/** an outline as a path, its corners rounded to `r`, or each to its own, in `steps`; `cw` for a hole */
function path<T extends THREE.Path>(p: T, pts: readonly (P2 | P3)[], r = 0, cw = false, steps = 4): T {
  const q = cw ? [...pts].reverse() : pts;
  const n = q.length;
  q.forEach(([x, z, own], i) => {
    const [px, pz] = q[(i + n - 1) % n];
    const [nx, nz] = q[(i + 1) % n];
    const lp = Math.hypot(px - x, pz - z);
    const ln = Math.hypot(nx - x, nz - z);
    // a corner of under 20 degrees is a step of a curve already
    const bend = own === undefined && ((x - px) * (nx - x) + (z - pz) * (nz - z)) / (lp * ln) > 0.94;
    const k = bend ? 0 : Math.min(own ?? r, lp * 0.49, ln * 0.49);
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
/** the pockets between spokes from the pivot: one between each two of `th`, from `r0` out to `r1` */
function fan(r0: number, r1: number, th: readonly number[], web: number): P2[][] {
  return th.slice(1).map((b, i) => {
    const a = th[i];
    const arc = (r: number, k: number): P2[] => {
      const w = web / 2 / r;
      return Array.from({ length: k + 1 }, (_, j): P2 => {
        const t = a + w + ((b - a - 2 * w) * j) / k;
        return [r * Math.cos(t), r * Math.sin(t)];
      });
    };
    return [...arc(r1, 4), ...arc(r0, 2).reverse()];
  });
}
/** a honeycomb of hexagonal holes `r` across the corners, `web` apart, wherever one is whole inside
 *  `out` and clear of every boss */
function honeycomb(out: readonly (P2 | P3)[], bosses: readonly P3[], r: number, web: number, edge: number): THREE.Path[] {
  const inside = (x: number, z: number): boolean => {
    let hit = false;
    out.forEach(([ax, az], i) => {
      const [bx, bz] = out[(i + 1) % out.length];
      if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) hit = !hit;
    });
    return hit;
  };
  const gap = (x: number, z: number): number => Math.min(...out.map(([ax, az], i) => {
    const [bx, bz] = out[(i + 1) % out.length];
    const l2 = (bx - ax) ** 2 + (bz - az) ** 2;
    const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / l2));
    return Math.hypot(x - ax - t * (bx - ax), z - az - t * (bz - az));
  }));
  const px = r * Math.sqrt(3) + web;
  const pz = px * 0.866;
  const [x0, x1] = [Math.min(...out.map((p) => p[0])), Math.max(...out.map((p) => p[0]))];
  const [z0, z1] = [Math.min(...out.map((p) => p[1])), Math.max(...out.map((p) => p[1]))];
  const holes: THREE.Path[] = [];
  for (let j = 0; z0 + j * pz < z1; j++)
    for (let x = x0 + (j % 2 ? px / 2 : 0); x < x1; x += px) {
      const z = z0 + j * pz;
      if (!inside(x, z) || gap(x, z) < r + edge || bosses.some((b) => Math.hypot(b[0] - x, b[1] - z) < b[2] + r)) continue;
      holes.push(path(new THREE.Path(), Array.from({ length: 6 }, (_, i): P2 => [x + r * Math.sin((i * Math.PI) / 3), z - r * Math.cos((i * Math.PI) / 3)]), 0, true));
    }
  return holes;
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
  const s = path(new THREE.Shape(), hull([[a[0], a[1], ra + t], [b[0], b[1], rb + t]], 24), 0);
  s.holes.push(path(new THREE.Path(), hull([[a[0], a[1], ra], [b[0], b[1], rb]], 24), 0, true));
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
  paint(stub(r, 0.06, 'y', x, y + s * 0.03, z, s, 16), STEEL),
  paint(stub((r + bore) / 2 + 0.03, 0.05, 'y', x, y + s * 0.075, z, s, 14), '#5a626d'),
];
/** a round standoff between the plates, and the screw through each into its end */
const standoff = (x: number, z: number, y0: number, y1: number, r = 0.17, screws = true): Geo[] => [
  paint(bar(r, y1 - y0, 'y', x, (y0 + y1) / 2, z, 10), STEEL),
  ...(screws ? [screw(x, z, y1 + PLATE_T, 1), screw(x, z, y0 - PLATE_T, -1)] : []),
];

/** a servo, its output at the origin pointing along +z and its case behind it toward -x. The two
 *  bright lines are where the case is split. */
function servo(): Geo[] {
  const { l, w, d, out, cx, tab, tabZ } = SERVO;
  return [
    paint(rod(0.13, out + 0.02, 'z', 0, 0, -out / 2, 10), STEEL),
    paint(chamferBoxAt(l, w, 0.34, cx, 0, -out - 0.17, 0.03), BLACK),
    paint(chamferBoxAt(l, w, d - 0.62, cx, 0, -out - 0.34 - (d - 0.62) / 2, 0.02), '#343a43'),
    ...([-0.17, -0.62] as const).map((z) => paint(chamferBoxAt(l + 0.02, w + 0.02, 0.03, cx, 0, z - out, 0.005), '#9aa3ae')),
    paint(chamferBoxAt(l, w, 0.28, cx, 0, -out - d + 0.14, 0.03), BLACK),
    paint(chamferBoxAt(tab, w - 0.06, 0.1, cx, 0, tabZ, 0.02), BLACK),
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

/** THE FLYWHEEL MOTOR, face at `y`, its body toward -y: a bare 5203, its yellow label, can and
 *  encoder cap */
function motorBody(x: number, z: number, y: number): Geo[] {
  const seg = 20;
  const [L, R] = [MOTOR_L, MOTOR_R];
  const turn = (pts: P2[], hex: string): Geo => paint(turnedPart(pts, seg).rotateZ(-HALF).translate(x, y, z), hex);
  return [
    turn([[0, 0], [0, R - 0.04], [0.04, R], [0.2, R]], STEEL),
    turn([[0.2, R], [0.2, R + 0.01], [0.95, R + 0.01], [0.95, R - 0.03]], LABEL),
    turn([[0.95, R - 0.03], [L - 0.75, R - 0.03]], '#2f353d'),
    turn([[L - 0.75, R - 0.03], [L - 0.75, R], [L - 0.62, R], [L - 0.62, R - 0.08]], SILVER),
    turn([[L - 0.62, R - 0.08], [L - 0.05, R - 0.08], [L, R - 0.14], [L, 0]], BLACK),
  ];
}
/** a flanged pulley on a shaft: the belt's seat, two flanges, and a hub with its set screw */
function pulley(x: number, z: number, y: number, r: number): Geo[] {
  return [
    ...([-1, 1] as const).map((s) => paint(rod(r + 0.15, 0.05, 'y', x, y + s * 0.18, z, 18), SILVER)),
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
  /** its direction from the ring's centre, and the pinion's distance and teeth */
  phi: number;
  d: number;
  n: number;
  /** which way round its servo lies */
  turn: 1 | -1;
  /** its plan box in the robot frame */
  box: { x0: number; x1: number; y0: number; y1: number };
}
/** the drive's two posts, either side of the pinion */
const post = (pinR: number): number => pinR + 0.28;
const DRIVES = new Map<string, (TurretDrive | null)[]>();
export function bbTurretDrives(spec: RobotSpec): (TurretDrive | null)[] {
  const l = bbLauncherOf(spec, 0);
  if (!bbIsTurreted(l)) return [];
  const keep = [...bbChassisKeepOuts(spec), ...intakeArmKeepOuts(spec)];
  const body = bbUpperBody(spec);
  // the other heads' own servo reaches a little further round than the standard one's
  const wide = (spec.sandbox?.shot ?? 'backspin') !== 'backspin';
  // off the front arrow wherever another place is free
  const arrow = bbFrontMarks(spec).arrow;
  const key = JSON.stringify([wide, arrow, spec.length, spec.width, spec.drivetrain, body, keep]);
  const hit = DRIVES.get(key);
  if (hit) return hit;
  const ring = turretRadius(spec);
  const { rp, n } = ringGear(ring);
  const at = [turretLocal(spec, l.mount), ...(l.kind === 'twinturret' && l.mount2 ? [turretLocal(spec, l.mount2)] : [])];
  const hx = spec.length / 2 - 1.05;
  const hy = spec.width / 2 - 0.8;
  const [X0, X1, Y0, Y1] = body ? [Math.max(body.x0 + 0.15, -hx), Math.min(body.x1 - 0.15, hx), Math.max(body.y0 + 0.15, -hy), Math.min(body.y1 - 0.15, hy)] : [-hx, hx, -hy, hy];
  const deck = bbUpperDeckZ(spec);
  const top = deck + BB_TURRET_RING_H + SERVO.out + SERVO.d;
  const free = (x0: number, x1: number, y0: number, y1: number, own: number): boolean => {
    if (x0 < X0 || x1 > X1 || y0 < Y0 || y1 > Y1) return false;
    return keep.every((k: BbKeepOut) => {
      if (k.z0 > top || k.z1 < deck) return true;
      const gx = Math.max(x0 - k.cx, 0, k.cx - x1);
      const gy = Math.max(y0 - k.cy, 0, k.cy - y1);
      // a turret's head is at its widest only above the drive, so its ring stands for it, padded
      if (k.r !== undefined) return k.what === 'turretHead' || (k.cx === at[own].x && k.cy === at[own].y) || Math.hypot(gx, gy) > k.r + 0.8;
      return gx > k.hx! + 0.15 || gy > k.hy! + 0.15;
    });
  };
  const out = at.map((c, i): TurretDrive | null => {
    // the servo stands taller than the turntable, so it clears the flywheel's front and
    // the hood's servo as the head turns
    const clear = bbHead(i as 0 | 1).axleX + BB_FLYWHEEL_R + (wide ? 0.23 : 0.15) + (i ? (wide ? 0.15 : 0.09) : 0) + SERVO.w / 2;
    const teeth = Math.max(14, Math.ceil(((clear - rp) * n) / rp));
    const pinR = (rp / n) * teeth;
    const d = rp + pinR;
    const w = post(pinR) + 0.14;
    const inward = Math.atan2(-c.y, -c.x);
    const base = Math.hypot(c.x, c.y) > 0.5 ? inward : HALF;
    const tries = Array.from({ length: 36 }, (_, k) => base + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 18));
    for (const onArrow of [false, true]) for (const phi of tries) for (const turn of [1, -1] as const) {
      const u: P2 = [Math.cos(phi), Math.sin(phi)];
      const v: P2 = [-u[1] * turn, u[0] * turn];
      const cs = [[-0.4, w], [pinR + 0.12, 0.5], [0.4, w], [-0.4, -1.5], [0.4, -1.5]].map(([a, b]): P2 => [c.x + u[0] * (d + a) + v[0] * b, c.y + u[1] * (d + a) + v[1] * b]);
      const box = { x0: Math.min(...cs.map((p) => p[0])), x1: Math.max(...cs.map((p) => p[0])), y0: Math.min(...cs.map((p) => p[1])), y1: Math.max(...cs.map((p) => p[1])) };
      if (!onArrow && arrow && box.x1 > arrow.base && box.x0 < arrow.apex && Math.max(box.y0 - arrow.cy, arrow.cy - box.y1, 0) < arrow.half * (1 - Math.max(0, box.x0 - arrow.base) / (arrow.apex - arrow.base))) continue;
      if (free(box.x0, box.x1, box.y0, box.y1, i)) return { phi, d, n: teeth, turn, box };
    }
    return null;
  });
  if (DRIVES.size > 128) DRIVES.clear();
  DRIVES.set(key, out);
  return out;
}

// ── the head ─────────────────────────────────────────────────────────────────────────────────

const f = (v: number): string => v.toFixed(3);
/** what `renderRobots.ts` built that this replaces. The nodes and `bb-turret-exit` stay. */
const PLAIN = /^bb-(turret-(ring|plate|side-plate|flywheel|flywheel-hub|brace|throat|motor|shaft|belt|hood|hood-cheek)|shot-(arm|guide|hub|roller)|fixed-riser)$/;

/** a wheel that turns while the launcher runs, about y. `way` +1 carries its top forward. */
export interface ShotWheel {
  node: THREE.Object3D;
  way: 1 | -1;
}

/** DRESS ONE SHOOTER: `group` is a `bb-turret` or a `bb-fixed-shooter`. Returns the wheels that turn. */
export function dressShooter(group: THREE.Object3D, spec: RobotSpec, which: 0 | 1, accent: string): ShotWheel[] {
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
  const add: Add = (to, name, key, parts, mat, family, shadow = true) => {
    const mesh = new THREE.Mesh(framePart(`shooter:${key}`, parts), mat);
    mesh.name = name;
    // 3D printed parts, for whatever colours those
    if (mat === printed) mesh.userData.printed = true;
    to.add(shadow ? cast(mesh, family) : tag(mesh, family));
    return mesh;
  };

  if (turreted) dressTurret(group, head, spec, which, ring, L, add, printed);
  else {
    const r = add(group, 'bb-fixed-riser', `stand|${at}`, () => standParts(L), metal(), 'alu');
    r.rotation.z = head.rotation.z;
  }
  add(head, 'bb-turret-plate', `plate|${turreted ? 'turn' : 'fixed'}|${at}`, () => tableParts(L, turreted), metal(), 'alu');

  const wheels: ShotWheel[] = [];
  if (shot === 'topspin') dressTopspin(axle, pitch, L, at, add, printed, wheels);
  else dressWheelHead(axle, pitch, L, at, shot, add, printed, wheels);
  return wheels;
}

type Add = (to: THREE.Object3D, name: string, key: string, parts: () => Geo[], mat: THREE.Material, family: Parameters<typeof cast>[1], shadow?: boolean) => THREE.Mesh;

/** the hole through the ring and its bearing, that the element comes up */
const ringBore = (H: BbHeadDims, ring: number): number => Math.min(H.elemR + 0.25, ring - 0.45);
/** THE TURRET'S DRIVE: the ring gear on the head, and the servo that turns it on the chassis */
function dressTurret(group: THREE.Object3D, head: THREE.Object3D, spec: RobotSpec, which: 0 | 1, ring: number, L: Lay, add: Add, printed: THREE.Material): void {
  const { rp, n } = ringGear(ring);
  const bore = ringBore(L.H, ring);
  add(head, 'bb-turret-ring', `ring|${f(ring)}|${which}`, () => [noFloor(spur(rp, n, BB_TURRET_RING_H - RING_Z0, bore + 0.02, undefined, 12)).translate(0, 0, RING_Z0)], printed, 'nylon');
  const drive = bbTurretDrives(spec)[which] ?? null;
  if (!drive) return;
  const pinR = (rp / n) * drive.n;
  add(group, 'bb-kit:base', `base|${f(ring)}|${which}|${f(drive.phi)}|${f(drive.d)}|${drive.turn}`, () => {
    const p: Geo[] = [];
    // a foot on the deck, two posts either side of the pinion, and a bridge across them the servo is
    // bolted down to, its output through it onto the pinion
    const q: Geo[] = [];
    const w = post(pinR);
    const d = drive.d;
    const foot = path(new THREE.Shape(), hull([[d - pinR - 0.55, 0, 0.3], [d, w, 0.25], [d, -w, 0.25]], 10));
    q.push(paint(plateExtrude(foot, 0.1, 0.02, 4), ALU));
    const face = BB_TURRET_RING_H + 0.05 - SERVO.tabZ;
    const bridge = path(new THREE.Shape(), [[d - 0.36, -Math.max(w + 0.18, 1.5)], [d + 0.36, -Math.max(w + 0.18, 1.5)], [d + 0.36, w + 0.18], [d - 0.36, w + 0.18]], 0.16);
    bridge.holes.push(path(new THREE.Path(), [[d - 0.3, -1.12], [d + 0.3, -1.12], [d + 0.3, 0.35], [d - 0.3, 0.35]], 0.05, true));
    q.push(paint(plateExtrude(bridge, 0.1, 0.02, 4).translate(0, 0, face - 0.15), ALU));
    q.push(...place(servo(), [d, 0, face + SERVO.tabZ], [0, 1, 0], [0, 0, -1]));
    for (const y of [w, -w]) {
      q.push(paint(bar(0.12, face - 0.2, 'z', d, y, 0.1 + (face - 0.25) / 2, 8), SILVER));
      q.push(paint(stub(0.13, 0.08, 'z', d, y, face - 0.01, 1, 6), DARK));
    }
    for (const g of q) {
      if (drive.turn < 0) mirrorY(g);
      p.push(g.rotateZ(drive.phi));
    }
    return p;
  }, metal(), 'alu');
  const pin = geared('bb-kit:turret-pinion', (o) => {
    o.rotation.z = meshAngle(head.rotation.z, drive.phi, n, drive.n);
  });
  pin.position.set(Math.cos(drive.phi) * drive.d, Math.sin(drive.phi) * drive.d, 0);
  add(pin, 'bb-kit:turret-pinion-gear', `ringPinion|${f(pinR)}`, () => [
    paint(spur(pinR, drive.n, BB_TURRET_RING_H - RING_Z0 - 0.04, 0).translate(0, 0, RING_Z0 + 0.02), STEEL),
    paint(bar(0.2, 0.09, 'z', 0, 0, RING_Z0 - 0.045, 10), DARK),
    paint(stub(0.3, 0.08, 'z', 0, 0, BB_TURRET_RING_H + 0.02, 1, 12), DARK),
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
    // the front, under the flywheel, is windowed between the bolts
    const [xw, r1] = [x1 + 0.24, L.disc - 0.4];
    if (r1 - xw > 0.4) for (const k of [1, -1]) {
      const [a0, a1] = [0.14 / r1, Math.acos((xw + 0.22) / r1)];
      const P: P2[] = [[xw, 0.14], ...Array.from({ length: 6 }, (_, i): P2 => polarOf(r1, a0 + ((a1 - a0) * i) / 5)), [xw, r1 * Math.sin(a1)]];
      s.holes.push(path(new THREE.Path(), k > 0 ? P : P.map(([x, y]): P2 => [x, -y]).reverse(), 0.12, true, 3));
    }
  } else {
    path(s, [[cx - bx, -by], [cx + bx, -by], [cx + bx, by], [cx - bx, by]], 0.3);
    for (const x of [cx - bx + 0.25, cx + bx - 0.25]) for (const y of [-1, 1]) bolts.push([x, y * (by - 0.2)]);
  }
  s.holes.push(path(new THREE.Path(), [[x0, -hw], [x1, -hw], [x1, hw], [x0, hw]], round ? 0.75 : 0.3, true, 4));
  const zb = BB_TURRET_RING_H;
  const zt = BB_TURRET_PLATE_TOP_Z - BB_DECK_Z;
  const p = [paint(noFloor(plateExtrude(s, zt - zb, 0.03, round ? 14 : 4)).translate(0, 0, zb), '#8b949f')];
  // the bearing under the ring, a round part, so it may as well turn with the head
  if (round) p.push(paint(noFloor(chamferRing(ringBore(H, L.disc + 0.3), L.disc - 0.02, RING_Z0 - 0.02, 0.03, 26)), STEEL));
  for (const [x, y] of bolts) p.push(paint(stub(0.11, 0.08, 'z', x, y, zt + 0.04, 1, 6), DARK));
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

/** what a FIXED shooter stands on where a turret has its ring: two channels bolted to the deck, holed
 *  as the kit's channel is */
function standParts(L: Lay): Geo[] {
  const [b0, b1] = bench(L);
  const cx = (b0 + b1) / 2;
  const len = b1 - b0 + 0.4;
  const h = BB_TURRET_RING_H;
  const p: Geo[] = [];
  const web = path(new THREE.Shape(), [[-len / 2, 0], [len / 2, 0], [len / 2, h], [-len / 2, h]], 0.02);
  const n = Math.floor((len - 0.5) / 0.63);
  for (let i = 0; i < n; i++) web.holes.push(ngon((i - (n - 1) / 2) * 0.63, h / 2, 0.16, 10));
  for (const s of [1, -1] as const) {
    const y = s * (L.yOut + 0.02);
    p.push(paint(slab(web, 0.09, y, 0.01).translate(cx, 0, 0), SILVER));
    for (const z of [0.045, h - 0.05]) p.push(paint(chamferBoxAt(len, 0.55, 0.09, cx, y + s * 0.27, z, 0.02), SILVER));
    for (const x of [-1, 1]) p.push(paint(rod(0.12, 0.09, 'z', cx + x * (len / 2 - 0.3), y + s * 0.32, 0.135, 8), DARK));
  }
  return p;
}

/** a servo outside the plain plate, its output toward the plate at `c`, lying along `dir`, on a
 *  pocketed bracket that stands off the plate on three posts */
function sideServo(L: Lay, c: P2, dir: P2): Geo[] {
  const y = -(L.yOut + 0.17);
  const p = place(servo(), [c[0], y, c[1]], [-dir[0], 0, -dir[1]], [0, 1, 0]);
  const k = dir[0] > 0 ? 1 : -1;
  const up: P2 = [-dir[1] * k, dir[0] * k];
  const q = (a: number, b: number): P2 => [c[0] + dir[0] * a + up[0] * b, c[1] + dir[1] * a + up[1] * b];
  // the case drops through the bracket and its tabs screw down on it
  const y1 = y + SERVO.tabZ + 0.1;
  const s = path(new THREE.Shape(), hull([[...q(1.56, 0.24), 0.17], [...q(1.56, -0.24), 0.17], [...q(0.02, 0.73), 0.17], [...q(-0.62, 0.2), 0.16], [...q(-0.62, -0.2), 0.16], [...q(0.1, -0.42), 0.1]], 12));
  s.holes.push(path(new THREE.Path(), [q(1.17, -0.39), q(1.17, 0.39), q(-0.4, 0.39), q(-0.4, -0.39)].sort((a, b) => Math.atan2(a[1] - q(0.4, 0)[1], a[0] - q(0.4, 0)[0]) - Math.atan2(b[1] - q(0.4, 0)[1], b[0] - q(0.4, 0)[0])), 0.03, true));
  p.push(paint(slab(s, 0.1, y1 - 0.05, 0.015, 3), SILVER));
  for (const [a, b] of [[1.56, 0.24], [1.56, -0.24], [0.02, 0.77]]) {
    const [x, z] = q(a, b);
    p.push(paint(bar(0.1, -y1 - L.yOut, 'y', x, (y1 - L.yOut) / 2, z, 8), SILVER));
    p.push(screw(x, z, y1 - 0.1, -1, 0.09));
  }
  for (const a of [1.36, -0.6]) p.push(screw(...q(a, 0), y1 - 0.11, -1, 0.08));
  return p;
}

/** a pinion outside the plain plate, in mesh with a gear of `N` teeth about `o` whose angle is `angle()` */
function sidePinion(parent: THREE.Object3D, L: Lay, c: P2, phi: number, N: number, n: number, r: number, angle: () => number, add: Add): void {
  const node = geared('bb-kit:hood-pinion', (g) => {
    g.rotation.y = -meshAngle(angle(), phi, N, n);
  });
  node.position.set(c[0], 0, c[1]);
  const y = -(L.yOut + 0.16);
  add(node, 'bb-kit:hood-pinion-gear', `hoodPinion|${n}|${f(y)}`, () => [
    paint(spur(r, n, 0.18, 0).translate(0, 0, -0.09).rotateX(HALF).translate(0, y, 0), STEEL),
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
  return turnedPart([[-h, r * 0.7], [-h, r - 0.08], [-h + 0.12, r], [h - 0.12, r], [h, r - 0.08], [h, r * 0.7]], 32).rotateZ(HALF);
}
/** a drum or a sleeve in knurled tape: `n` ribs round it, `w` wide about y */
function knurl(r: number, w: number, n: number, deep: number): Geo {
  const s = path(new THREE.Shape(), Array.from({ length: n * 2 }, (_, i): P2 => {
    const q = i % 2 ? r : r - deep;
    return [q * Math.cos((i * Math.PI) / n), q * Math.sin((i * Math.PI) / n)];
  }));
  return slab(s, w, 0, 0, 1);
}
/** its hub on one side: a spoked disc, the screws through it, and the clamp on the shaft */
function hub(r: number, y: number, s: 1 | -1): Geo[] {
  const d = path(new THREE.Shape(), hull([[0, 0, r]], 24));
  for (let i = 0; i < 6; i++) d.holes.push(ngon(Math.cos((i * Math.PI) / 3) * r * 0.66, Math.sin((i * Math.PI) / 3) * r * 0.66, r * 0.2, 8));
  const p = [paint(slab(d, 0.1, y, 0), SILVER), paint(stub(0.36, 0.2, 'y', 0, y + s * 0.15, 0, s, 12), STEEL)];
  for (let i = 0; i < 6; i++) p.push(paint(stub(0.075, 0.05, 'y', Math.cos(((i + 0.5) * Math.PI) / 3) * r * 0.78, y + s * 0.075, Math.sin(((i + 0.5) * Math.PI) / 3) * r * 0.78, s, 5), DARK));
  return p;
}
/** a steel flywheel weight: a holed ring `t` thick, bolted to the hub */
function weight(r: number, y: number, t: number): Geo {
  const d = path(new THREE.Shape(), hull([[0, 0, r]], 26));
  for (let i = 0; i < 6; i++) d.holes.push(ngon(Math.cos(((i + 0.5) * Math.PI) / 3) * r * 0.72, Math.sin(((i + 0.5) * Math.PI) / 3) * r * 0.72, r * 0.14, 6));
  return paint(slab(d, t, y, 0), '#8a939e');
}

/** THE FLYWHEEL, on its own node so it can turn: rubber, or a wide taped drum between steel flanges */
function flywheel(parent: THREE.Object3D, at: P2, w: number, drum: boolean, way: 1 | -1, add: Add, wheels: ShotWheel[]): void {
  const node = new THREE.Group();
  node.name = 'bb-kit:wheel';
  node.position.set(at[0], 0, at[1]);
  parent.add(node);
  wheels.push({ node, way });
  const R = BB_FLYWHEEL_R;
  const key = `${f(w)}|${drum}`;
  add(node, 'bb-turret-flywheel', `tyre|${key}`, () => [drum ? knurl(R, w, 48, 0.035) : tyre(R, w)], solidMat(RUBBER, drum ? 0.85 : 0.7, 0), 'rubber');
  add(node, 'bb-turret-flywheel-hub', `hub|${key}`, () => {
    if (drum) return [weight(R - 0.03, w / 2 + 0.1, 0.2), weight(R - 0.03, -w / 2 - 0.1, 0.2), ...([1, -1] as const).map((s) => paint(stub(0.36, 0.16, 'y', 0, s * (w / 2 + 0.28), 0, s, 14), STEEL))];
    return [...hub(R * 0.72, w / 2 - 0.02, 1), ...hub(R * 0.72, -w / 2 + 0.02, -1)];
  }, metal(), 'steel');
}

/** a sheet painted by which way it faces: its two flat sides, and its cut edges */
function edged(g: Geo, face: string, edge: string): Geo {
  paint(g, face);
  const lit = new THREE.Color(edge);
  const n = g.getAttribute('normal');
  const c = g.getAttribute('color') as THREE.BufferAttribute;
  for (let i = 0; i < n.count; i++) if (Math.abs(n.getY(i)) < 0.95) c.setXYZ(i, lit.r, lit.g, lit.b);
  return g;
}

/** a side plate: an outline, its pockets and its round holes */
function plateShape(out: readonly (P2 | P3)[], pockets: readonly P2[][], round: readonly THREE.Path[] = [], r = 0.16): THREE.Shape {
  const s = path(new THREE.Shape(), out, 0, false, 5);
  for (const p of pockets) if (p.length > 2 && area(p) > 0.12) s.holes.push(path(new THREE.Path(), p, r, true, 2));
  s.holes.push(...round);
  return s;
}
const polarOf = (r: number, th: number): P2 => [r * Math.cos(th), r * Math.sin(th)];
const area = (P: readonly P2[]): number => Math.abs(P.reduce((s, a, i) => s + a[0] * P[(i + 1) % P.length][1] - P[(i + 1) % P.length][0] * a[1], 0)) / 2;

/** THE HEADS WHOSE WHEEL IS LOW IN FRONT: backspin (the standard one), no spin and the deflector */
function dressWheelHead(axle: THREE.Object3D, pitch: THREE.Object3D, L: Lay, at: string, shot: Exclude<SandboxShot, 'topspin'>, add: Add, printed: THREE.Material, wheels: ShotWheel[]): void {
  const { H, motor: M, z0, foot0: F0, foot1: F1 } = L;
  const yIn = L.yOut - PLATE_T;
  const yMid = L.yOut - PLATE_T / 2;
  const hinge = bbDeflectorHinge(H);
  const h: P2 = [hinge.x, hinge.z];
  const rack = rackOf(H);
  // the motor runs out through the plain plate where the head is narrower than it is long
  const eye = yIn * 2 < MOTOR_L ? [ngon(M[0], M[1], MOTOR_R + 0.07, 18)] : [];
  const boss: P3 = [0, 0, 0.72];
  const mb: P3 = [M[0], M[1], MOTOR_R + 0.2];
  const g: P2 = [(F0 + F1) / 2 + 0.15, z0 - 0.02];
  const front: P3[] = [[F1, z0, 0.04], [F1 + 0.5, z0 + 0.55, 0.9], [0.92, -0.5, 0.7], [0.82, 0.72, 0.8]];
  const plate = (side: 1 | -1): Geo[] => {
    const through = side < 0 ? eye : [];
    if (shot === 'deflector') return [slab(plateShape(
      [...front, [-0.6, 1.0, 1.4], [h[0] + 0.7, h[1] * 0.62, 2.2], [h[0] + 0.45, h[1] + 0.46, 0.5], [h[0] - 0.5, h[1] + 0.42, 0.5], [h[0] - 0.85, h[1] * 0.5, 2.2], [M[0] + 0.1, M[1] + 1.05, 1], [M[0] - 1.05, M[1] + 0.7, 0.9], [M[0] - 0.95, M[1] - 0.8, 0.9], [F0 - 0.1, z0 + 0.55, 0.8], [F0, z0, 0.04]],
      [
        pocket([[-0.2, 0.55], h, [h[0] - 0.05, 0.05]], [0.2, 0.09, 0.1], [boss, [h[0], h[1], 0.45]]),
        pocket([h, [M[0] + 0.7, M[1] + 0.75], [h[0] - 0.05, 0.05]], [0.24, 0.1, 0.09], [[h[0], h[1], 0.45], mb]),
        pocket([[0, 0], [h[0] - 0.05, 0.05], g], [0.1, 0.09, 0.09], [boss]),
        pocket([[h[0] - 0.05, 0.05], [M[0] + 0.5, M[1] - 0.2], g], [0.1, 0.12, 0.09], [mb]),
        pocket([[0, 0], g, [F1 + 0.2, z0]], [0.09, 0.42, 0.2], [boss]),
        pocket([g, [M[0] + 0.5, M[1] - 0.2], [F0, z0]], [0.09, 0.2, 0.42], [mb]),
      ],
      through,
    ), PLATE_T, 0)];
    if (shot === 'flat') {
      // an arch over the element, slotted for the hood's pins, from the wheel up and back to the motor
      const [R, w] = [rack.pin, 0.2];
      const [t0, t1] = [rack.at[0] - 0.09, rack.at[1] + PITCH_MAX + 0.09];
      const slot = new THREE.Path();
      slot.absarc(0, 0, R + w, t1, t0, true);
      slot.absarc(R * Math.cos(t0), R * Math.sin(t0), w, t0, t0 - Math.PI, true);
      slot.absarc(0, 0, R - w, t0, t1, false);
      slot.absarc(R * Math.cos(t1), R * Math.sin(t1), w, t1 + Math.PI, t1, true);
      slot.closePath();
      const a = (deg: number, r: number, k: number): P3 => [...polarOf(r, (deg * Math.PI) / 180), k];
      const o = R + 0.42;
      // the hood stands out over the arch. The plain plate alone reaches past it, to carry the servo.
      const ear: P3[] = side < 0 ? [a(97, o + 0.05, 0.8), [...polarOf(rack.d + 0.42, rack.phi - 0.2), 0.7], [...polarOf(rack.d + 0.75, rack.phi + 0.12), 0.9], [M[0] + 0.55, M[1] + 1.4, 1]] : [a(105, o + 0.2, 2), a(124, o + 0.42, 2), a(140, H.hoodR + 0.95, 1.2), [M[0] + 0.45, M[1] + 1.02, 0.9]];
      return [edged(slab(plateShape(
        [...front, [0.05, 1.5, 1.2], a(84, R - 0.55, 0.7), a(80, R + 0.2, 0.35), a(87, o + 0.06, 0.4), ...ear, [M[0] - 0.75, M[1] + 0.95, 0.9], [M[0] - 0.98, M[1] - 0.75, 1], [-H.hoodR - 0.85, 0.1, 1.2], [-H.hoodR - 1.05, z0 + 0.8, 0.5], [-H.hoodR - 0.9, z0 + 0.1, 0.4], [F0, z0, 0.04]],
        [
          ...fan(0.86, R - 0.36, [1.62, 2.12, 2.62, 3.12, 3.58], 0.17),
          pocket([[0, 0], [-R + 0.55, z0], [F1 + 0.2, z0]], [0.17, 0.42, 0.2], [boss]),
          // the rollers and rails show through these two at every shot a robot takes from the floor
          ...fan(R + 0.36, H.hoodR + 2 * bbCounterRollers(H).r - 0.05, [2.56, 2.9, 3.24], 0.13),
        ],
        [slot, ...through],
        0.14,
      ), PLATE_T, 0, 0, 10), CARBON, '#8a94a1')];
    }
    const m = Math.hypot(M[0], M[1]);
    const c = along(m * 0.63, 0.15);
    const heel: P2 = [F0 - 0.35, -0.55];
    const window = (p: number, q: number): P2[] => [along(p, -0.4), along(q, -0.4), along(q, 0.1), along(p, 0.1)];
    const far = m - 1.1;
    return [slab(plateShape(
      [...front, [-1.0, 1.05, 1.8], [...along(m * 0.62, -0.82), 2], [...along(m - 0.35, -1.2), 0.9], [...along(m + 1.0, -0.75), 0.9], [...along(m + 0.75, 0.95), 1.2], [F0 - 0.72, 0.35, 1.8], [F0 - 0.62, z0 + 0.65, 0.9], [F0, z0, 0.04]],
      [
        pocket([[0, 0], c, [-1.75, -0.62]], [0.42, 0.09, 0.09], [boss]),
        pocket([[0, 0], [-1.75, -0.62], g, [F1 + 0.2, z0]], [0.09, 0.1, 0.42, 0.2], [boss]),
        pocket([c, heel, g, [-1.75, -0.62]], [0.09, 0.2, 0.12, 0.09], []),
        pocket([c, [M[0] + 0.45, M[1] - 0.3], heel], [0.42, 0.14, 0.09], [mb]),
        pocket([g, heel, [F0, z0]], [0.1, 0.24, 0.42], []),
        ...(side > 0 ? [window(0.92, (0.9 + far) / 2 - 0.09), window((0.9 + far) / 2 + 0.09, far)] : []),
      ],
      through,
    ), PLATE_T, 0)];
  };
  const skin = shot === 'flat' ? kitMat('carbon', { vertexColors: true, roughness: 0.38, metalness: 0.3 }) : solidMat(PLATE, 0.32, 0.5);
  for (const s of [1, -1] as const) add(axle, 'bb-turret-side-plate', `side|${s}|${at}`, () => plate(s), skin, shot === 'flat' ? 'poly' : 'alu').position.y = s * yMid;

  const w = shot === 'flat' ? L.armY0 * 2 - 0.26 : H.elemR;
  flywheel(axle, [0, 0], w, shot === 'flat', 1, add, wheels);
  const ra = 0.6;
  const rb = 0.48;
  add(axle, 'bb-turret-shaft', `metal|${at}`, () => {
    const yb = L.beltY;
    const tube = shot === 'backspin' ? -(L.yOut + 0.32) : -(L.yOut + 0.16);
    const p: Geo[] = [
      paint(rod(0.16, yb + 0.52 - tube, 'y', 0, (yb + 0.52 + tube) / 2, 0, 12), STEEL),
      ...bearing(0, 0, L.yOut, 1, 0.46, 0.2),
      ...bearing(0, 0, -L.yOut, -1, shot === 'backspin' ? 0.74 : 0.46, shot === 'backspin' ? 0.5 : 0.2),
      ...pulley(0, 0, yb, ra),
      ...pulley(M[0], M[1], yb, rb),
      paint(stub(0.12, yb + 0.42 - yIn, 'y', M[0], (yb + 0.42 + yIn) / 2, M[1], 1, 8), STEEL),
      ...motorBody(M[0], M[1], yIn),
      ...standoff(Math.max(F1 - 0.16, H.elemR - H.axleX + 0.24), z0 + 0.26, -yIn, yIn, 0.16),
    ];
    // a steel weight beside the wheel, on the plain side
    if (shot !== 'flat') p.push(weight(1.12, -w / 2 - 0.36, 0.2));
    // ties across the back, clear of everything that swings. A deflector's hinge pin is one.
    if (shot === 'backspin') p.push(...standoff(...along(H.hoodR + 2.18, -0.35), -yIn, yIn), ...standoff(F0 - 0.28, -0.72, -yIn, yIn));
    if (shot === 'flat') p.push(...standoff(M[0] + 0.35, M[1] + 1.12, -yIn, yIn), ...standoff(-H.hoodR - 0.76, z0 + 0.5, -yIn, yIn));
    if (shot === 'deflector') p.push(...standoff(F0 - 0.3, z0 + 0.62, -yIn, yIn));
    for (let i = 0; i < 4; i++) p.push(screw(M[0] + Math.cos((i + 0.5) * HALF) * 0.63, M[1] + Math.sin((i + 0.5) * HALF) * 0.63, L.yOut, 1, 0.08));
    return p;
  }, metal(), 'steel');
  add(axle, 'bb-turret-belt', `belt|${at}`, () => [slab(beltLoop([0, 0], ra, M, rb, 0.09), 0.28, L.beltY, 0, 1)], solidMat('#1c1f24', 0.7, 0), 'belt');

  if (shot === 'flat') {
    dressNoSpin(axle, pitch, L, at, add, printed, wheels);
    return;
  }
  // the feed guide: a smooth printed wall the element slides up behind the wheel
  add(axle, 'bb-turret-throat', `guide|${at}`, () => guideParts(L, shot === 'deflector'), printed, 'nylon');
  const ys = -(L.yOut + 0.16);
  const c0: P2 = shot === 'deflector' ? h : [0, 0];
  const dir = shot === 'deflector' ? hingeDir(hinge) : ARM;
  const pin: P2 = [c0[0] + dir[0] * HOOD_CENTRE, c0[1] + dir[1] * HOOD_CENTRE];
  const phi = Math.atan2(dir[1], dir[0]);
  add(axle, 'bb-kit:head', `head|${at}`, () => sideServo(L, pin, dir), mixMat(), 'nylon');
  if (shot === 'deflector') {
    dressDeflector(axle, L, at, add, printed, ys, phi);
    const node = axle.getObjectByName('bb-deflector')!;
    sidePinion(axle, L, pin, phi, SECTOR_N, HOOD_PIN_N, HOOD_PIN_R, () => -node.rotation.y, add);
    return;
  }
  // THE HOOD
  const [a0, a1] = [HALF, L.tail];
  add(pitch, 'bb-turret-hood', `hood|${at}`, () => [bent(H.hoodR, H.hoodR + SHEET_T, a0, a1, L.armY1 * 2 - 0.06, HOOD_STEPS)], smoke(), 'poly', false);
  add(pitch, 'bb-turret-hood-cheek', `hoodArm|${at}`, () => {
    const p: Geo[] = [];
    for (const s of [1, -1] as const) p.push(paint(slab(hoodArm(H.hoodR, L.tail), L.armY1 - L.armY0, (s * (L.armY0 + L.armY1)) / 2, 0), SILVER));
    // the stiffener at the lip and one behind it, that the sheet and the arms are screwed to
    for (const i of [0.5, 2.5]) p.push(paint(chamferBoxAt(0.24, L.armY1 * 2, 0.07, 0, 0, H.hoodR + SHEET_T + 0.035, 0.015).rotateY(-(i * (a1 - a0)) / HOOD_STEPS), SILVER));
    // the tube the arms turn on, out through the plain plate to the sector gear
    p.push(paint(stub(0.46, L.yOut + 0.3 - L.armY0, 'y', 0, -(L.yOut + 0.3 + L.armY0) / 2, 0, -1, 20), STEEL));
    p.push(paint(rod(0.44, 0.16, 'y', 0, L.armY0 - 0.08, 0, 20), STEEL));
    for (let i = 0; i < 4; i++) p.push(paint(stub(0.07, 0.05, 'y', Math.cos((i + 0.5) * HALF) * 0.54, ys - 0.095, Math.sin((i + 0.5) * HALF) * 0.54, -1, 6), DARK));
    return p;
  }, metal(), 'alu');
  add(pitch, 'bb-kit:hood-sector', `sector|${at}`, () => sectorParts(ys, ARM_TH - PITCH_MAX, ARM_TH), printed, 'nylon', false);
  sidePinion(axle, L, pin, phi, SECTOR_N, HOOD_PIN_N, HOOD_PIN_R, () => -pitch.rotation.y, add);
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

/** THE FEED GUIDE, in the plates' channel: one wall straight up from the turntable, then bent round
 *  behind the hood's sweep, with two ribs down its back */
function guideParts(L: Lay, flat: boolean): Geo[] {
  const { z0 } = L;
  const hw = L.H.plateGap / 2 - 0.02;
  const top = flat ? -0.05 : 0;
  const wall = chamferBoxAt(L.guide1 - L.guide0, hw * 2, top - z0, -(L.guide0 + L.guide1) / 2, 0, (top + z0) / 2, 0.02);
  const ribs = [-0.55, 0.55].map((y) => slab(path(new THREE.Shape(), [[-L.guide1 + 0.02, z0], [-L.guide1 + 0.02, top], [-L.guide1 - 0.12, top], [-L.guide1 - 0.34, z0 + 0.3], [-L.guide1 - 0.34, z0]], 0.05), 0.12, y * L.H.elemR, 0));
  return flat ? [wall, ...ribs] : [wall, ...ribs, bent(L.guide0, L.guide1, (151 * Math.PI) / 180, Math.PI, hw * 2, 5)];
}

const hingeDir = (h: { x: number; z: number }): P2 => {
  const l = Math.hypot(h.x, h.z);
  return [-h.x / l, -h.z / l];
};

/** THE DEFLECTOR'S own gear: its plate, pin and ribs are on the hinge node, which turns half as fast */
function dressDeflector(axle: THREE.Object3D, L: Lay, at: string, add: Add, printed: THREE.Material, ys: number, phi: number): void {
  const node = axle.getObjectByName('bb-deflector')!;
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
}

/**
 * THE NO SPIN HOOD: two cheeks on pins that run in the side plates' arc slots, and between them three
 * counter rollers whose near faces lie on the arc a plain hood's sheet would, then two aluminium
 * rails down to the tail. A belt ties the rollers, so they turn as one against the wheel. A rack on
 * the pins, outside the plain plate, is what the servo's pinion drives.
 */
function dressNoSpin(axle: THREE.Object3D, pitch: THREE.Object3D, L: Lay, at: string, add: Add, printed: THREE.Material, wheels: ShotWheel[]): void {
  const { H, z0 } = L;
  const roll = bbCounterRollers(H);
  const rack = rackOf(H);
  const outer = H.hoodR + 2 * roll.r - 0.02;
  const tail = tailAt(outer);
  const lip = HALF + 0.015;
  const ys = -(L.yOut + 0.16);
  roll.at.forEach((th) => {
    const node = new THREE.Group();
    node.name = 'bb-kit:roller';
    const [x, z] = polarOf(roll.R, th);
    node.position.set(x, 0, z);
    pitch.add(node);
    wheels.push({ node, way: -1 });
    // a printed core, two knurled sleeves on it with the core showing between and beside them
    const wide = L.armY0 - 0.34;
    add(node, 'bb-kit:roller-core', `core|${at}`, () => [rod(roll.r * 0.8, L.armY0 * 2 - 0.02, 'y', 0, 0, 0, 14)], printed, 'nylon');
    add(node, 'bb-shot-roller', `roller|${at}`, () => [-1, 1].map((s) => knurl(roll.r, wide - 0.12, 18, 0.035).translate(0, (s * (wide + 0.12)) / 2, 0)), solidMat('#9aa1aa', 0.75, 0.05), 'rubber');
  });
  add(pitch, 'bb-turret-belt', `rollerBelt|${at}`, () => [
    slab((() => {
      const cs = roll.at.map((th): [number, number, number] => [...polarOf(roll.R, th), roll.r * 0.72]);
      const s = path(new THREE.Shape(), hull(cs.map(([x, z, r]) => [x, z, r + 0.05] as const), 14));
      s.holes.push(path(new THREE.Path(), hull(cs, 14), 0, true));
      return s;
    })(), 0.14, L.armY0 - 0.13, 0, 1),
  ], solidMat('#1c1f24', 0.7, 0), 'belt');
  // the two aluminium rails the element runs on
  const r0 = roll.at[2] + (roll.r + 0.05) / roll.R;
  add(pitch, 'bb-turret-hood', `rail|${at}`, () => [-0.5, 0.5].map((k) => bent(H.hoodR, H.hoodR + 0.42, r0, tail - 0.01, 0.34, 4).translate(0, k * H.elemR, 0)), solidMat('#e6eaee', 0.3, 0.55), 'alu');
  add(pitch, 'bb-turret-hood-cheek', `cheek|${at}`, () => {
    const s = new THREE.Shape();
    const inner = rack.pin - 0.2;
    s.absarc(0, 0, outer, lip, tail, false);
    s.absarc(0, 0, inner, tail, lip, true);
    s.closePath();
    for (const P of fan(inner + 0.42, H.hoodR - 0.05, [lip + 0.03, (lip + tail) / 2, tail - 0.03], 0.12)) s.holes.push(path(new THREE.Path(), P, 0.06, true, 3));
    const p: Geo[] = [];
    for (const k of [1, -1] as const) {
      p.push(paint(slab(s, L.armY1 - L.armY0, (k * (L.armY0 + L.armY1)) / 2, 0, 8), SILVER));
      for (const th of roll.at) p.push(paint(stub(0.13, 0.05, 'y', ...at3(polarOf(roll.R, th), k * (L.armY1 + 0.02)), k, 10), STEEL));
      if (k > 0) for (const th of roll.at) p.push(paint(rod(0.08, L.armY1 * 2, 'y', ...at3(polarOf(roll.R, th), 0), 6), STEEL));
      // the pins, each with a bearing in the slot; the rack is bolted to the plain side's
      for (const th of rack.at) {
        const [x, z] = polarOf(rack.pin, th);
        const end = k > 0 ? L.yOut + 0.06 : L.yOut + 0.07;
        p.push(paint(bar(0.1, end - L.armY1, 'y', x, (k * (end + L.armY1)) / 2, z, 10), STEEL));
        p.push(paint(rod(0.18, PLATE_T + 0.06, 'y', x, k * (L.yOut - PLATE_T / 2), z, 14), '#dfe3e7'));
        if (k > 0) p.push(paint(stub(0.27, 0.06, 'y', x, L.yOut + 0.07, z, 1, 14), STEEL), screw(x, z, L.yOut + 0.1, 1, 0.1));
      }
    }
    p.push(...standoff(...polarOf(H.hoodR + 0.42 - 0.02, (r0 + tail) / 2), -L.armY0, L.armY0, 0.1, false));
    return p;
  }, metal(), 'alu');
  add(pitch, 'bb-kit:hood-sector', `rack|${at}`, () => {
    const step = (Math.PI * 2) / rack.n;
    const [i0, i1] = [Math.floor((rack.phi - PITCH_MAX) / step) - 1, Math.ceil(rack.phi / step)];
    const m = RACK_M;
    const [tip, root, back] = [rack.rp + 0.9 * m, rack.rp - 1.15 * m, rack.pin - 0.3];
    const s = new THREE.Shape();
    for (let i = i0; i <= i1; i++) for (const [r, k] of [[root, -0.33], [tip, -0.12], [tip, 0.12], [root, 0.33]]) {
      const q = polarOf(r, (i + k) * step);
      if (i === i0 && k === -0.33) s.moveTo(...q);
      else s.lineTo(...q);
    }
    s.absarc(0, 0, back, (i1 + 0.33) * step, (i0 - 0.33) * step, true);
    s.closePath();
    const p: Geo[] = [paint(slab(s, 0.15, ys, 0, 16), '#8d96a1')];
    for (const th of rack.at) p.push(screw(...polarOf(rack.pin, th), ys - 0.075, -1, 0.12));
    return p;
  }, metal(), 'alu');
  const pin = polarOf(rack.d, rack.phi);
  const l = Math.hypot(L.motor[0] - pin[0], L.motor[1] - pin[1]);
  const dir: P2 = [(L.motor[0] - pin[0]) / l, (L.motor[1] - pin[1]) / l];
  add(axle, 'bb-kit:head', `head|${at}`, () => sideServo(L, pin, dir), mixMat(), 'nylon');
  sidePinion(axle, L, pin, rack.phi, rack.n, RACK_PIN_N, (RACK_PIN_N * RACK_M) / 2, () => -pitch.rotation.y, add);
  add(axle, 'bb-turret-throat', `collar|${at}`, () => collar(L, z0), printed, 'nylon', false);
}
const at3 = ([x, z]: P2, y: number): [number, number, number] => [x, y, z];

/** the printed collar round the feed's slot */
function collar(L: Lay, z0: number): Geo[] {
  const { H } = L;
  const hw = H.elemR + 0.12;
  const s = path(new THREE.Shape(), [[-H.axleX - hw - 0.1, -hw - 0.1], [-H.axleX + hw + 0.1, -hw - 0.1], [-H.axleX + hw + 0.1, hw + 0.1], [-H.axleX - hw - 0.1, hw + 0.1]], 0.6);
  s.holes.push(path(new THREE.Path(), [[-H.axleX - hw, -hw], [-H.axleX + hw, -hw], [-H.axleX + hw, hw], [-H.axleX - hw, hw]], 0.55, true));
  return [plateExtrude(s, 0.07, 0.015, 6).translate(0, 0, z0 - 0.02)];
}

/** a trough along x, hugging the element's path `zc` up: `at` is [x, inside radius] end to end */
function trough(at: readonly P2[], zc: number, half: number, t: number, n: number): Geo[] {
  const skin = (dr: number, flip: boolean): Geo => {
    const pos: number[] = [];
    const idx: number[] = [];
    at.forEach(([x, r]) => {
      for (let j = 0; j <= n; j++) {
        const a = -half + (2 * half * j) / n;
        pos.push(x, (r + dr) * Math.sin(a), zc - (r + dr) * Math.cos(a));
      }
    });
    for (let i = 0; i + 1 < at.length; i++) for (let j = 0; j < n; j++) {
      const [a, b, c, d] = [i * (n + 1) + j, (i + 1) * (n + 1) + j, (i + 1) * (n + 1) + j + 1, i * (n + 1) + j + 1];
      idx.push(...(flip ? [a, c, b, a, d, c] : [a, b, c, a, c, d]));
    }
    return shell(pos, idx);
  };
  // the rim closes the sheet all the way round
  const edge: P3[] = [];
  const [last] = [at.length - 1];
  for (let j = 0; j <= n; j++) edge.push([at[0][0], at[0][1], -half + (2 * half * j) / n]);
  for (let i = 1; i <= last; i++) edge.push([at[i][0], at[i][1], half]);
  for (let j = n - 1; j >= 0; j--) edge.push([at[last][0], at[last][1], -half + (2 * half * j) / n]);
  for (let i = last - 1; i > 0; i--) edge.push([at[i][0], at[i][1], -half]);
  const pos: number[] = [];
  edge.forEach(([x, r, a], i) => {
    const [x1, r1, a1] = edge[(i + 1) % edge.length];
    const p = (X: number, R: number, A: number): number[] => [X, R * Math.sin(A), zc - R * Math.cos(A)];
    const [A, B, C, D] = [p(x, r, a), p(x1, r1, a1), p(x1, r1 + t, a1), p(x, r + t, a)];
    pos.push(...A, ...B, ...C, ...A, ...C, ...D);
  });
  const rim = shell(pos, Array.from({ length: pos.length / 3 }, (_, i) => i));
  return [skin(0, false), skin(t, true), rim];
}
function shell(pos: number[], idx: number[]): Geo {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** TOPSPIN: a yoke on the turntable, and two plates tilting in it with the wheel at their top and the
 *  scoop across them, under the element. The motor is on the pivot, so its belt keeps its length. */
function dressTopspin(axle: THREE.Object3D, pitch: THREE.Object3D, L: Lay, at: string, add: Add, printed: THREE.Material, wheels: ShotWheel[]): void {
  const { H, z0, foot0: F0, foot1: F1 } = L;
  const w = bbTopWheel(H);
  const yMid = L.yOut - PLATE_T / 2;
  const yIn = L.yOut - PLATE_T;
  const floor = H.pathR - H.elemR - 0.03;
  const dir: P2 = [Math.cos(TILT_TH), Math.sin(TILT_TH)];
  const pin: P2 = [dir[0] * HOOD_CENTRE, dir[1] * HOOD_CENTRE];
  const tieX = Math.max(F1 - 0.2, H.elemR - H.axleX + 0.22);
  const through = yIn + L.armY0 < MOTOR_L;
  const eye = MOTOR_R + 0.05;
  for (const s of [1, -1] as const) {
    add(axle, 'bb-turret-side-plate', `side|${s}|${at}`, () => [slab(plateShape(
      [[F1, z0, 0.04], [F1 + 0.2, z0 + 0.3, 0.3], [0.85, -1.2, 0.9], [1.3, 0.1, 1.1], [0.95, 1.25, 1.1], [-0.95, 1.25, 1.1], [-1.4, 0.3, 0.8], [-2.4, 0.42, 1.4], [-3.35, 0.35, 0.6], [-3.75, -0.7, 0.8], [F0, z0, 0.04]],
      [
        pocket([[-1.05, 0.05], [-3.5, 0.2], [-3.5, -0.72], [-1.3, -0.72]], [0.12, 0.1, 0.06, 0.1], [[0, 0, 1.12], ...(s < 0 ? [[-3.3, -0.4, 0.3] as P3] : [])]),
        pocket([[-1.3, -0.72], [-2.4, z0], [-0.6, z0]], [0.08, 0.42, 0.1], [[0, 0, 1.12]]),
        pocket([[-1.3, -0.72], [-3.6, -0.72], [F0 + 0.05, z0], [-2.4, z0]], [0.06, 0.16, 0.42, 0.08], []),
      ],
      s < 0 && through ? [ngon(0, 0, 0.97, 24)] : [],
    ), PLATE_T, 0)], solidMat(PLATE, 0.32, 0.5), 'alu').position.y = s * yMid;
  }
  // the tilting plates: S-curved from the pivot up and back to the wheel, honeycombed
  const arm = (s: 1 | -1): THREE.Shape => {
    const zt = w.z;
    const out: P3[] = [[0.5, -0.92, 0.7], [1.05, 0.1, 0.9], [0.85, floor + 0.35, 0.7], [0.0, floor + 1.5, 1.5], [w.x + 0.95, zt - 0.5, 1.4], [w.x + 0.6, zt + 0.62, 0.7], [w.x - 0.6, zt + 0.62, 0.7], [w.x - 0.78, zt - 0.6, 1.2], [w.x - 0.05, floor + 1.45, 1.6], [-1.55, floor + 0.3, 0.6], [-1.0, -0.1, 0.9], [-0.5, -0.92, 0.7]];
    return plateShape(out, [], [...honeycomb(out, [[0, 0, 0.98], [w.x, w.z, 0.5]], 0.19, 0.09, 0.08), ...(s < 0 && through ? [ngon(0, 0, eye, 22)] : [])]);
  };
  add(pitch, 'bb-shot-arm', `arm|${at}`, () => ([1, -1] as const).map((s) => paint(slab(arm(s), L.armY1 - L.armY0, (s * (L.armY0 + L.armY1)) / 2, 0), SILVER)), metal(), 'alu');
  // the scoop: a trough under the element, flared where it comes in, its edges screwed to the plates
  const R = H.pathR - floor;
  const half = Math.asin((L.armY0 - 0.01) / (R + 0.1));
  add(pitch, 'bb-shot-guide', `scoop|${at}`, () => trough([[0.72, R + 0.12], [0.5, R], [-1.0, R], [-1.35, R + 0.06], [-1.62, R + 0.22]], H.pathR, half, 0.1, 14), printed, 'nylon');
  flywheel(pitch, [w.x, w.z], H.elemR, false, -1, add, wheels);

  const ys = -(L.yOut + 0.16);
  add(pitch, 'bb-shot-hub', `shotMetal|${at}`, () => {
    const yb = L.beltY;
    const p: Geo[] = [
      weight(1.12, 0, 0.2).translate(w.x, -H.elemR / 2 - 0.36, w.z),
      paint(rod(0.16, yb + 0.5 + L.armY1 + 0.1, 'y', w.x, (yb + 0.5 - L.armY1 - 0.1) / 2, w.z, 12), STEEL),
      ...bearing(w.x, w.z, L.armY1, 1, 0.4, 0.2),
      ...bearing(w.x, w.z, -L.armY1, -1, 0.4, 0.2),
      ...pulley(0, 0, yb, 0.48),
      ...pulley(w.x, w.z, yb, 0.6),
      paint(rod(0.12, yb + 0.42 - L.armY0, 'y', 0, (yb + 0.42 + L.armY0) / 2, 0, 10), STEEL),
      paint(rod(0.4, L.yOut + 0.14 - L.armY1, 'y', 0, (L.yOut + 0.14 + L.armY1) / 2, 0, 20), STEEL),
      ...motorBody(0, 0, L.armY0),
      // a tie across the plates over the scoop's mouth, in front of the wheel
      ...standoff(w.x - 0.42, floor + 0.12, -L.armY0, L.armY0, 0.1, false),
    ];
    // the hollow trunnion on the plain side, round the motor, that carries the sector gear
    const tube = chamferRing(through ? eye : 0.3, 0.88, L.yOut + 0.3 - L.armY1, 0.02, 28).rotateX(HALF).translate(0, -L.armY1, 0);
    p.push(paint(tube, STEEL));
    for (const s of [1, -1] as const) for (const x of [0.35, -0.95]) p.push(paint(stub(0.1, 0.05, 'y', x, s * (L.armY1 + 0.015), floor + 0.78, s, 8), DARK));
    return p;
  }, metal(), 'steel');
  add(pitch, 'bb-turret-belt', `belt|${at}`, () => [slab(beltLoop([0, 0], 0.48, [w.x, w.z], 0.6, 0.09), 0.28, L.beltY, 0, 1)], solidMat('#1c1f24', 0.7, 0), 'belt');
  add(pitch, 'bb-kit:hood-sector', `sector|${at}`, () => {
    const step = (Math.PI * 2) / SECTOR_N;
    const m = HOOD_M;
    const s = new THREE.Shape();
    // teeth where the pinion meets them, a plain rim round the rest
    const [i0, i1] = [Math.floor((TILT_TH - PITCH_MAX) / step) - 1, Math.ceil(TILT_TH / step) + 1];
    for (let i = i0; i <= i1; i++) for (const [r, k] of [[SECTOR_R - 1.15 * m, -0.33], [SECTOR_R + 0.9 * m, -0.12], [SECTOR_R + 0.9 * m, 0.12], [SECTOR_R - 1.15 * m, 0.33]]) {
      const a = (i + k) * step;
      if (i === i0 && k === -0.33) s.moveTo(r * Math.cos(a), r * Math.sin(a));
      else s.lineTo(r * Math.cos(a), r * Math.sin(a));
    }
    s.absarc(0, 0, SECTOR_R - 0.14, (i1 + 0.33) * step, (i0 - 0.33) * step + Math.PI * 2, false);
    s.closePath();
    s.holes.push(ngon(0, 0, 0.9, 28));
    return [slab(s, 0.14, ys, 0, 10)];
  }, printed, 'nylon', false);

  // what stays with the yoke: the pivot's bearings, the tie between the plates and the tilt servo
  add(axle, 'bb-kit:head', `head|${at}`, () => [
    ...bearing(0, 0, L.yOut, 1, 0.74, 0.5),
    paint(chamferRing(0.98, 1.14, 0.06, 0.015, 28).rotateX(HALF).translate(0, -L.yOut, 0), STEEL),
    ...standoff(tieX, z0 + 0.28, -yIn, yIn, 0.13),
    ...sideServo(L, pin, dir),
  ], mixMat(), 'alu');
  sidePinion(axle, L, pin, TILT_TH, SECTOR_N, HOOD_PIN_N, HOOD_PIN_R, () => -pitch.rotation.y, add);
  add(axle, 'bb-turret-throat', `collar|${at}`, () => collar(L, z0), printed, 'nylon', false);
}

/**
 * THE HIGH SHOOTER: the machine every launcher but the dumper wears on High, Ultra and Extreme, in
 * place of `renderRobots.ts`'s plain head. Ships in the bay's lazy chunk (`renderKit.ts` calls it).
 *
 * It is a picture and nothing else. The exit, the yaw, pitch and deflector nodes and every number in
 * `bbHead` are the sim's and stay where they are; what hangs on them is drawn here. Every bought part
 * is the size it is bought in: a 72 mm flywheel, a bare 5203, a full-size servo.
 *  · BACKSPIN: the wheel low in front, the element climbs behind it under a bent sheet hood.
 *    A fixed guide stands behind the feed and the hood's sheet slides over it, so the element runs on one
 *    surface from the turntable to the lip.
 *  · FLAT: the same, the wheel a wide taped drum and the hood a carriage of three counter rollers
 *    running in arc slots in the side plates. They turn against the wheel and take the spin off. Two fixed
 *    rails carry the element up to them, and each roller is in three pieces so that it passes the rails.
 *  · TOPSPIN: the wheel high at the back, over the element, its axle in a bearing in each of two plates
 *    that tilt between two that stand on the turntable. The element bends forward over a fixed printed
 *    guide in front, round about the same pivot, so the pinch is the same at every angle.
 *  · DEFLECTOR: the wheel, its motor and every servo are under the deck, on the chassis, and it throws
 *    straight up through the turret, which is two ring gears and a plate on a hinge (`renderDeflector.ts`).
 *  · TURRET: a ring gear on a thin bearing, turned by a servo standing on the deck beside it.
 *
 * The axle frame: x forward, y left, z up, the origin on the hood's pivot, which is the flywheel's axle
 * on every head but topspin's. Angles are from +x toward +z, so a hood at elevation `p` stands `p`
 * further round than it is drawn at rest.
 */
import * as THREE from 'three';
import type { RobotSpec, SandboxShot } from '../../../types';
import { BB_DECK_Z, BB_FLYWHEEL_R, BB_HOOD_WRAP, BB_SHOOTER_PLATE_T, BB_SIDE_PLATE_BOTTOM_Z, BB_TURRET_AXLE_Z, BB_TURRET_PLATE_TOP_Z, BB_TURRET_RING_H, bbHead, bbUpperBody, bbUpperDeckZ, type BbHeadDims } from '../config';
import { BB_DEFL_CEIL, BB_DEFL_DECK_T, BB_DEFL_GUIDE, BB_DEFL_MAIN_Z, BB_DEFL_MOUNT_T, BB_DEFL_PLATE_T, BB_DEFL_ROD, BB_DEFL_TILT_Z, bbDeflectorPlate, bbDeflectorRing, type BbDeflectorBay, type BbDeflectorDrive } from './renderDeflector';
import { bbMouthFrame, turretLocal, turretRadius } from '../mounts';
import { bbIsTurreted, bbLauncherOf } from '../mechs';
import { bbChassisKeepOuts, type BbKeepOut } from '../parts';
import { bbMouths } from '../robot';
import { bbIntakeLay, Y_LUG, Y_MOTOR } from './renderIntakeLay';
import { kitMat, mixMat, paint, rod } from './renderKit';
import { ALU, BB_GUIDE_GAP, BB_GUIDE_TOP, BB_HOOD_TAIL, BB_HOOD_SHEET, bbDeckMark, bbGuideFace, cast, chamferBoxAt, chamferRing, framePart, plateExtrude, solidMat, tag } from './renderRobots';
import { turnedPart } from './renderKitShapes';
import { BB_BACK_WALL, BB_DEFL_FACE, BB_ROLLER_SHAFT, bbArmBack, bbArmOutline, bbBackWall, bbCounterRollers, bbDeflectorBays, bbDeflectorHinge, bbDeflectorRib, bbDeflectorSlide, bbEntry, bbEntryTail, bbNose, bbRailLanes, bbRailOutline, bbSleeves, bbTiltPlate, bbTopWheel, deflectorChute } from './renderShotHeads';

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
const smoke = (): THREE.MeshStandardMaterial => kitMat('smoke', { color: '#8c9dae', roughness: 0.16, metalness: 0, transparent: true, opacity: 0.74, depthWrite: false });

// ── the layout ───────────────────────────────────────────────────────────────────────────────

/** the hood's sheet, and how far inside `hoodR + BB_HOOD_T` everything on the hood stays */
const SHEET_T = BB_HOOD_SHEET;
/** the hood runs on past the lip, straight along the shot */
const LIP = 0.3;
/** the two rods behind a hood's sheet that tie its arms: how far out, and where round it. They pass
 *  between the fixed guide's back and the motor. */
const TIE_R = 0.41;
const TIES = [(93 * Math.PI) / 180, (104 * Math.PI) / 180] as const;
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
  /** how far in front of the feed's axis its slot in the turntable reaches */
  slot: number;
  /** where the hood's tail ends at rest: its wrap, or short of the turntable at full elevation */
  tail: number;
}

/** the furthest round, at rest, a thing on the hood `r` out can reach and still clear the turntable at
 *  full elevation */
const tailAt = (r: number): number => Math.PI + Math.asin(Math.min(1, (-BB_SIDE_PLATE_BOTTOM_Z - 0.08) / r)) - PITCH_MAX;

function layout(H: BbHeadDims, ring: number, shot: SandboxShot): Lay {
  const yOut = H.plateGap / 2 + BB_SHOOTER_PLATE_T;
  const guide0 = H.hoodR + (shot === 'flat' ? 0.1 : BB_GUIDE_GAP);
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
    motor: [ARM[0] * m, ARM[1] * m],
    beltY: yOut + 0.36,
    disc,
    foot0: Math.max(-H.axleX - chord, top ? -3.7 : -(H.hoodR + 0.36)),
    foot1: top ? Math.min(0.95, -H.axleX + chord) : Math.min(-0.5, -H.axleX + chord),
    z0: BB_SIDE_PLATE_BOTTOM_Z,
    // topspin's guide stands right at the slot's edge
    slot: H.elemR + (top ? 0.01 : 0.14),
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
 * teeth `i0..i1` alone, on a web back to a hub of `hub`. `fine` cuts to a point
 * between the teeth, for a ring of a hundred.
 */
function spur(rp: number, n: number, h: number, bore: number, arc?: { i0: number; i1: number; hub: number }, seg = 6, fine = false): Geo {
  const m = (2 * rp) / n;
  const tip = rp + 0.9 * m;
  const root = rp - (fine ? 1.8 : 1.15) * m;
  const step = (Math.PI * 2) / n;
  const s = new THREE.Shape();
  const at = (r: number, a: number, first: boolean): void => {
    if (first) s.moveTo(r * Math.cos(a), r * Math.sin(a));
    else s.lineTo(r * Math.cos(a), r * Math.sin(a));
  };
  const i0 = arc?.i0 ?? 0;
  const i1 = arc?.i1 ?? n - 1;
  for (let i = i0; i <= i1; i++) {
    at(root, (i - (fine ? 0.5 : 0.33)) * step, i === i0);
    at(tip, (i - (fine ? 0.07 : 0.12)) * step, false);
    at(tip, (i + (fine ? 0.07 : 0.12)) * step, false);
    if (!fine) at(root, (i + 0.33) * step, false);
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
/** the drawn frame's fixed intake plates as keep-outs for the chassis dressing: the pivot plates and
 *  what stands on them, just inside the frame's face */
function intakeArmKeepOuts(spec: RobotSpec): BbKeepOut[] {
  if (spec.imported) return [];
  return bbMouths(spec).flatMap((m) => {
    const L = bbIntakeLay(spec, m);
    const f = bbMouthFrame(m, spec.length / 2, spec.width / 2);
    const c = Math.round(Math.cos(f.rot));
    const s = Math.round(Math.sin(f.rot));
    return ([1, -1] as const).map((q): BbKeepOut => {
      const u0 = L.rail + (L.end ? -4.2 : -2.8);
      const u = (u0 + L.rail) / 2;
      const v = q * (L.half - (Y_LUG[0] + Y_MOTOR[1]) / 2);
      const hu = (L.rail - u0) / 2;
      const hv = (Y_MOTOR[1] - Y_LUG[0]) / 2;
      return { what: 'intakeArm', cx: f.ox + u * c - v * s, cy: f.oy + u * s + v * c, hx: c ? hu : hv, hy: c ? hv : hu, z0: BB_DECK_Z, z1: L.pz + 0.9 };
    });
  });
}

export function bbTurretDrives(spec: RobotSpec): (TurretDrive | null)[] {
  const l = bbLauncherOf(spec, 0);
  if (!bbIsTurreted(l)) return [];
  if (spec.sandbox?.shot === 'deflector') return bbDeflectorBays(spec).map((b) => b?.yawDrive ?? null);
  const keep = [...bbChassisKeepOuts(spec), ...intakeArmKeepOuts(spec)];
  const body = bbUpperBody(spec);
  // the other heads' own servo reaches a little further round than the standard one's
  const wide = (spec.sandbox?.shot ?? 'backspin') !== 'backspin';
  // off the front arrow wherever another place is free
  const arrow = bbDeckMark(spec);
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
const PLAIN = /^bb-(defl-\w+|turret-(ring|plate|side-plate|flywheel|flywheel-hub|brace|throat|motor|shaft|belt|hood|hood-cheek|guide)|shot-(arm|guide|hub|roller)|fixed-riser)$/;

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

  if (shot === 'deflector') return dressDeflector(group, spec, which, add, printed);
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
  const x1 = Math.min(L.slot, L.disc - 0.8);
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

/** a fixed shooter's bench, fore and aft: under the side plates' feet and the feed guide's */
const bench = (L: Lay): [number, number] => [Math.min(L.foot0 + L.H.axleX - 0.25, L.H.axleX - L.guide0 - 0.7), L.foot1 + L.H.axleX + 0.25];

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
function flywheel(parent: THREE.Object3D, at: P2, w: number, drum: boolean, way: 1 | -1, add: Add, wheels: ShotWheel[], R = BB_FLYWHEEL_R): void {
  const node = new THREE.Group();
  node.name = 'bb-kit:wheel';
  node.position.set(at[0], 0, at[1]);
  parent.add(node);
  wheels.push({ node, way });
  const key = `${f(R)}|${f(w)}|${drum}`;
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

/** THE HEADS WHOSE WHEEL IS LOW IN FRONT: backspin (the standard one) and no spin */
function dressWheelHead(axle: THREE.Object3D, pitch: THREE.Object3D, L: Lay, at: string, shot: 'backspin' | 'flat', add: Add, printed: THREE.Material, wheels: ShotWheel[]): void {
  const { H, motor: M, z0, foot0: F0, foot1: F1 } = L;
  const yIn = L.yOut - PLATE_T;
  const yMid = L.yOut - PLATE_T / 2;
  const rack = rackOf(H);
  // the motor runs out through the plain plate where the head is narrower than it is long
  const eye = yIn * 2 < MOTOR_L ? [ngon(M[0], M[1], MOTOR_R + 0.07, 18)] : [];
  const boss: P3 = [0, 0, 0.72];
  const mb: P3 = [M[0], M[1], MOTOR_R + 0.2];
  const g: P2 = [(F0 + F1) / 2 + 0.15, z0 - 0.02];
  const front: P3[] = [[F1, z0, 0.04], [F1 + 0.5, z0 + 0.55, 0.9], [0.92, -0.5, 0.7], [0.82, 0.72, 0.8]];
  const plate = (side: 1 | -1): Geo[] => {
    const through = side < 0 ? eye : [];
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
    // ties across the back, clear of everything that swings
    if (shot === 'backspin') p.push(...standoff(...along(H.hoodR + 2.18, -0.35), -yIn, yIn), ...standoff(F0 - 0.28, -0.72, -yIn, yIn));
    if (shot === 'flat') p.push(...standoff(M[0] + 0.35, M[1] + 1.12, -yIn, yIn), ...standoff(-H.hoodR - 0.76, z0 + 0.5, -yIn, yIn));
    for (let i = 0; i < 4; i++) p.push(screw(M[0] + Math.cos((i + 0.5) * HALF) * 0.63, M[1] + Math.sin((i + 0.5) * HALF) * 0.63, L.yOut, 1, 0.08));
    return p;
  }, metal(), 'steel');
  add(axle, 'bb-turret-belt', `belt|${at}`, () => [slab(beltLoop([0, 0], ra, M, rb, 0.09), 0.28, L.beltY, 0, 1)], solidMat('#1c1f24', 0.7, 0), 'belt');

  if (shot === 'flat') {
    dressNoSpin(axle, pitch, L, at, add, printed, wheels);
    return;
  }
  // the feed guide: a smooth printed wall the element slides up behind the wheel
  add(axle, 'bb-turret-throat', `guide|${at}`, () => guideParts(L), printed, 'nylon');
  const ys = -(L.yOut + 0.16);
  const pin: P2 = [ARM[0] * HOOD_CENTRE, ARM[1] * HOOD_CENTRE];
  add(axle, 'bb-kit:head', `head|${at}`, () => sideServo(L, pin, ARM), mixMat(), 'nylon');
  // THE HOOD: one bent sheet between two arms, held to them by the rods behind it
  add(pitch, 'bb-turret-hood', `hood|${at}`, () => [sheet(H, HALF, HALF + BB_HOOD_TAIL.at, L.tail, L.armY1 - 0.03, 6, LIP)], smoke(), 'poly', false);
  add(pitch, 'bb-turret-hood-cheek', `hoodArm|${at}`, () => {
    const p: Geo[] = [];
    for (const s of [1, -1] as const) p.push(paint(slab(hoodArm(H.hoodR, L.tail), L.armY1 - L.armY0, (s * (L.armY0 + L.armY1)) / 2, 0), SILVER));
    for (const th of TIES) {
      const [x, z] = polarOf(H.hoodR + TIE_R, th);
      p.push(paint(bar(0.075, L.armY0 * 2, 'y', x, 0, z, 10), STEEL));
      for (const s of [1, -1] as const) p.push(paint(stub(0.09, 0.04, 'y', x, s * (L.armY1 + 0.015), z, s, 6), DARK));
    }
    // the tube the arms turn on, out through the plain plate to the sector gear
    p.push(paint(stub(0.46, L.yOut + 0.3 - L.armY0, 'y', 0, -(L.yOut + 0.3 + L.armY0) / 2, 0, -1, 20), STEEL));
    p.push(paint(rod(0.44, 0.16, 'y', 0, L.armY0 - 0.08, 0, 20), STEEL));
    for (let i = 0; i < 4; i++) p.push(paint(stub(0.07, 0.05, 'y', Math.cos((i + 0.5) * HALF) * 0.54, ys - 0.095, Math.sin((i + 0.5) * HALF) * 0.54, -1, 6), DARK));
    return p;
  }, metal(), 'alu');
  add(pitch, 'bb-kit:hood-sector', `sector|${at}`, () => sectorParts(ys, ARM_TH - PITCH_MAX, ARM_TH), printed, 'nylon', false);
  sidePinion(axle, L, pin, ARM_TH, SECTOR_N, HOOD_PIN_N, HOOD_PIN_R, () => -pitch.rotation.y, add);
}

/** a hood arm: a boss on the pivot tube, two spokes and a rim that the sheet and its tie rods are screwed to */
function hoodArm(hoodR: number, tail: number): THREE.Shape {
  const half = (tail - HALF) / 2;
  const mid = HALF + half;
  const out = hoodR + SHEET_T;
  const rim = Array.from({ length: 9 }, (_, i): [number, number, number] => [...polarOf(out, HALF + (i / 8) * 2 * half), 0]);
  const s = path(new THREE.Shape(), hull([[0, 0, 0.62], ...rim, [LIP, out, 0], ...TIES.map((th): [number, number, number] => [...polarOf(hoodR + TIE_R, th), 0.12])]), 0);
  // two pockets, a cross web between them
  const u: P2 = [Math.cos(mid), Math.sin(mid)];
  const at = (a: number, b: number): P2 => [u[0] * a - u[1] * b, u[1] * a + u[0] * b];
  const wide = (a: number): number => 0.62 + (hoodR * Math.sin(half) - 0.62) * (a / hoodR) - 0.24;
  for (const [a, b] of [[0.95, 2.1], [2.32, hoodR * Math.cos(half) - 0.14]]) s.holes.push(path(new THREE.Path(), [at(a, wide(a)), at(a, -wide(a)), at(b, -wide(b)), at(b, wide(b))], 0.2, true));
  return s;
}
/** A BENT SHEET whose face is on `hoodR`, from `a0` (straight on past it for `lip`) round to `a1`, `w` wide
 *  each side. From `open` on its middle is cut away in a U (`BB_HOOD_TAIL`), and there it straddles
 *  the element. */
function sheet(H: BbHeadDims, a0: number, open: number, a1: number, w: number, n: number, lip = 0): Geo {
  const cutTo = BB_HOOD_TAIL.half * H.elemR;
  // each station: a point of the face, the way out of it, and half the cut's width
  const st: { p: P2; u: P2; h: number }[] = [];
  const add = (a: number, h: number): unknown => st.push({ p: polarOf(H.hoodR, a), u: polarOf(1, a), h });
  if (lip) st.push({ p: [Math.cos(a0) * H.hoodR + Math.sin(a0) * lip, Math.sin(a0) * H.hoodR - Math.cos(a0) * lip], u: polarOf(1, a0), h: 0 });
  for (let i = 0; i <= n; i++) add(a0 + ((open - a0) * i) / n, 0);
  // the U: a quarter circle either side, then straight to the tail
  const deep = Math.min(cutTo, (a1 - open) * H.hoodR * 0.8);
  for (let i = 1; i <= 6; i++) add(open + (deep * (1 - Math.cos((i / 6) * HALF))) / H.hoodR, cutTo * Math.sin((i / 6) * HALF));
  add(a1, cutTo);
  const pos: number[] = [];
  const nor: number[] = [];
  const quad = (q: readonly { s: (typeof st)[number]; y: number; t: number }[], face: 1 | -1 | 0): void => {
    const V3 = q.map(({ s, y, t }) => new THREE.Vector3(s.p[0] + s.u[0] * t, y, s.p[1] + s.u[1] * t));
    const flat = V3[1].clone().sub(V3[0]).cross(V3[2].clone().sub(V3[0])).normalize();
    for (const i of [0, 1, 2, 0, 2, 3]) {
      pos.push(V3[i].x, V3[i].y, V3[i].z);
      if (face) nor.push(q[i].s.u[0] * face, 0, q[i].s.u[1] * face);
      else nor.push(flat.x, flat.y, flat.z);
    }
  };
  for (let i = 0; i + 1 < st.length; i++) for (const s of [1, -1] as const) {
    const [A, B] = s > 0 ? [st[i], st[i + 1]] : [st[i + 1], st[i]];
    const [a, b] = [A.h * s, B.h * s];
    quad([{ s: A, y: a, t: SHEET_T }, { s: A, y: w * s, t: SHEET_T }, { s: B, y: w * s, t: SHEET_T }, { s: B, y: b, t: SHEET_T }], 1);
    quad([{ s: B, y: b, t: 0 }, { s: B, y: w * s, t: 0 }, { s: A, y: w * s, t: 0 }, { s: A, y: a, t: 0 }], -1);
    quad([{ s: A, y: w * s, t: SHEET_T }, { s: A, y: w * s, t: 0 }, { s: B, y: w * s, t: 0 }, { s: B, y: w * s, t: SHEET_T }], 0);
    if (st[i + 1].h) quad([{ s: B, y: b, t: SHEET_T }, { s: B, y: b, t: 0 }, { s: A, y: a, t: 0 }, { s: A, y: a, t: SHEET_T }], 0);
  }
  const [F, Z] = [st[0], st[st.length - 1]];
  quad([{ s: F, y: -w, t: 0 }, { s: F, y: w, t: 0 }, { s: F, y: w, t: SHEET_T }, { s: F, y: -w, t: SHEET_T }], 0);
  for (const [a, b] of [[Z.h, w], [-w, -Z.h]]) quad([{ s: Z, y: b, t: 0 }, { s: Z, y: a, t: 0 }, { s: Z, y: a, t: SHEET_T }, { s: Z, y: b, t: SHEET_T }], 0);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  return g;
}

/** a printed part of one outline, `w` wide about the middle, its curves shaded smooth */
function across(o: readonly P2[], w: number): Geo {
  const g = slab(path(new THREE.Shape(), o), w, 0, 0, 1);
  const p = g.getAttribute('position');
  const n = g.getAttribute('normal') as THREE.BufferAttribute;
  const at = new Map<string, number[]>();
  const from = Float32Array.from(n.array);
  for (let i = 0; i < p.count; i++) if (Math.abs(n.getY(i)) < 0.5) {
    const k = `${p.getX(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
    (at.get(k) ?? at.set(k, []).get(k)!).push(i);
  }
  for (const list of at.values()) for (const i of list) {
    let [x, z] = [0, 0];
    // the faces either side of a corner of under 30 degrees are one curve
    for (const j of list) if (from[i * 3] * from[j * 3] + from[i * 3 + 2] * from[j * 3 + 2] > 0.86) [x, z] = [x + from[j * 3], z + from[j * 3 + 2]];
    const l = Math.hypot(x, z);
    n.setXYZ(i, x / l, 0, z / l);
  }
  return g;
}
/** THE FEED GUIDE: one printed wall straight up behind the feed, then bent on round just behind the hood's
 *  sheet, with a foot on the turntable and two gussets. Everything over the foot is clear of the hood. */
function guideParts(L: Lay, top = BB_GUIDE_TOP): Geo[] {
  const { H, guide0: g0 } = L;
  const face = bbGuideFace(H, g0 - H.hoodR, top, 10);
  const back = bbGuideFace(H, g0 - H.hoodR + 0.12, top, 10);
  return [across([...face, ...back.reverse()], H.elemR * 2 - 0.04), ...guideFoot(L, g0 + 0.1)];
}
/** a printed wall's foot behind it, from `x` back: a flange, two gussets, and the screws' places */
function guideFoot({ H, z0 }: Lay, x: number): Geo[] {
  return [
    across([[-x, z0], [-x, z0 + 0.12], [-x - 0.5, z0 + 0.12], [-x - 0.5, z0]], H.elemR * 2 - 0.04),
    ...[-0.6, 0.6].map((y) => slab(path(new THREE.Shape(), [[-x, z0 + 0.1], [-x, z0 + 0.8], [-x - 0.06, z0 + 0.8], [-x - 0.42, z0 + 0.1]]), 0.12, y * H.elemR, 0)),
    ...[-0.25, 0.25].map((y) => stub(0.09, 0.06, 'z', -x - 0.28, y * H.elemR, z0 + 0.15, 1, 6)),
  ];
}

/**
 * THE DEFLECTOR. On the head: a hub up through a thin ball bearing in the deck, the main ring gear on
 * it, two printed ribs and the plate hinged between them. A second ring gear under the main one turns
 * against it and pulls a link that tilts the plate. A fixed one has a mounting plate for the rings and
 * a pushrod for the link. Everything powered hangs under the deck, on the chassis (`bbDeflectorBays`).
 */
function dressDeflector(group: THREE.Object3D, spec: RobotSpec, which: 0 | 1, add: Add, printed: THREE.Material): ShotWheel[] {
  const head = group.userData.head as THREE.Object3D;
  const pitch = group.userData.pitch as THREE.Object3D;
  const turreted = group.name === 'bb-turret';
  const H = bbHead(which);
  const R = H.elemR;
  const k = R / 1.4;
  const G = bbDeflectorRing(which, spec);
  const bay = bbDeflectorBays(spec)[which] ?? null;
  const at = `defl|${which}|${turreted}|${f(G.rp)}`;
  const [t0, t1] = BB_DEFL_TILT_Z;
  const [m0, m1] = BB_DEFL_MAIN_Z;
  const z0 = turreted ? m1 : BB_DEFL_MOUNT_T;
  const h = bbDeflectorHinge(H);
  const hinge: P2 = [h.x + H.axleX, h.z + BB_TURRET_AXLE_Z - BB_DECK_Z];
  /** a point of the plate (`a` along it, `b` out of its back) for a hood at `p`, now's if not given, head frame */
  const onPlate = (a: number, off: number, p = -pitch.rotation.y): P2 => {
    const al = Math.PI / 4 + p / 2;
    const b = off + bbDeflectorSlide(H, p);
    return [hinge[0] + a * Math.cos(al) - b * Math.sin(al), hinge[1] + a * Math.sin(al) + b * Math.cos(al)];
  };
  // the ribs' inner faces and their thickness, and where the tilt ring's pin stands on it, outside one
  const yr = R + 0.07;
  const RIB = 0.18;
  const pinR = Math.max(yr + RIB + 0.5, G.rp - 0.45);

  // ── the ribs, joined behind the bore, and the ring they stand on ──
  // the plate's lug, along it and out of its back, and how far across
  const LUG: P2 = [-1.6 * k, 0.4];
  const lugY = R + 0.42;
  add(head, 'bb-defl-rib', `rib|${at}`, () => {
    const o = bbDeflectorRib(H, z0);
    const rib = plateShape(o.map(([x, z], i): P3 => [x, z, [0.05, 0.05, 0.3, 0.3, 0.17, 0.17, 0.3, 0.4][i]]), [
      pocket([[...o[7]], [...o[1]], [hinge[0] + 0.1, hinge[1] - 0.1]], [0.42, 0.17, 0.17], [[hinge[0], hinge[1], 0.4]]),
      // the slot the plate's pin slides in, square to the plate
    ], [path(new THREE.Path(), hull([-0.1, 0.12].map((d) => [hinge[0] - d * 0.95, hinge[1] + d * 0.3, 0.105] as const), 16), 0, true)], 0.18);
    return [
      ...([1, -1] as const).flatMap((s) => [
        slab(rib, RIB, s * (yr + RIB / 2), 0.015, 2),
        chamferBoxAt(1.4 * k, 0.24, 0.1, -0.3 * k, s * (yr + RIB + 0.1), z0 + 0.05, 0.02),
      ]),
      ...deflectorChute(H, z0, 0.14, 24).map(noFloor),
    ];
  }, printed, 'nylon');
  add(head, 'bb-kit:head', `ribBolts|${at}`, () => [
    ...([1, -1] as const).flatMap((s) => [-0.85, -0.3, 0.25].map((x) => paint(stub(0.07, 0.06, 'z', x * k, s * (yr + RIB + 0.11), z0 + 0.13, 1, 6), DARK))),
  ], metal(), 'steel');

  // ── the plate, stiffened down its back ──
  const node = head.getObjectByName('bb-deflector')!;
  add(node, 'bb-defl-plate', `plate|${at}`, () => {
    const w = R - 0.02;
    const [a, b] = BB_DEFL_FACE.map((v) => v * k);
    const s = path(new THREE.Shape(), [[a, -w, 0.02], [b, -w, 0.02], [b, w, 0.02], [a, w, 0.02]]);
    // its two edges are bent down either side of the element, which is what holds it on the plate
    const side = path(new THREE.Shape(), [[a, 0.2, 0], [a, 0.02, 0], [a + 0.3, -0.26, 0.2], [b - 0.3, -0.26, 0.2], [b, 0.02, 0], [b, 0.2, 0]]);
    return [plateExtrude(s, 0.12, 0.015, 2).translate(0, 0, 0.08), ...[1, -1].map((q) => slab(side, 0.08, q * (w - 0.04), 0))];
  }, solidMat(PLATE, 0.32, 0.5), 'alu');
  add(node, 'bb-defl-pin', `pins|${at}`, () => ([1, -1] as const).flatMap((s) => [
    paint(rod(0.1, RIB + 0.3, 'y', 0, s * (yr + RIB / 2 - 0.05), 0, 12), STEEL),
    ...bearing(0, 0, s * (yr + RIB), s, 0.24, 0.1),
  ]), metal(), 'steel');
  add(node, 'bb-defl-stiff', `stiff|${at}`, () => {
    const p: Geo[] = [];
    const y = R * 0.62;
    for (const s of [1, -1] as const) {
      p.push(slab(path(new THREE.Shape(), [[-2.05 * k, 0.19], [0.85 * k, 0.19], [0.65 * k, 0.4], [-1.8 * k, 0.4]], 0.06), 0.14, s * y, 0));
      // the ears the hinge pins go into, at the plate's edges behind it
      p.push(chamferBoxAt(0.5, 0.16, 0.42, 0, s * (R - 0.07), 0.12, 0.05));
    }
    p.push(chamferBoxAt(0.16, y * 2, 0.18, -0.9 * k, 0, 0.28, 0.02));
    // the lug the link pulls on
    if (turreted) p.push(chamferBoxAt(0.26, R * 0.38 + 0.33, 0.24, LUG[0], (R * 1.62 + 0.33) / 2, LUG[1], 0.04));
    return p;
  }, printed, 'nylon');

  // ── under the deck ──
  const wheels: ShotWheel[] = [];
  if (bay) {
    const under = new THREE.Group();
    under.name = 'bb-deflector-bay';
    under.rotation.z = bay.yaw;
    group.add(under);
    dressBay(under, bay, R, `${at}|${[bay.wheel.r, bay.motor.x, bay.side].map(f)}`, turreted ? G.race + 0.24 : 0, add, printed, wheels);
  }

  if (!turreted) {
    add(head, 'bb-defl-ring', `mount|${at}`, () => {
      const [x, y] = [1.95 * k, R + 0.95];
      const s = plateShape([[-x, -y, 0.3], [x, -y, 0.3], [x, y, 0.3], [-x, y, 0.3]], [], [ngon(0, 0, G.bore, 30)]);
      return [paint(plateExtrude(s, BB_DEFL_MOUNT_T, 0.02, 5), PLATE), ...[-1, 1].flatMap((a) => [-1, 1].map((b) => paint(stub(0.1, 0.08, 'z', a * (x - 0.25), b * (y - 0.22), BB_DEFL_MOUNT_T + 0.04, 1, 6), DARK)))];
    }, metal(), 'alu');
    const t = bay?.tiltSide;
    if (t) dressRod(group, head, t, hinge, onPlate, k, R, yr + RIB, node, at, add);
    return wheels;
  }

  // ── the rings ──
  const m = (2 * G.rp) / G.n;
  const web = G.rp - 1.8 * m - 0.08;
  const pinZ = z0 + 0.12;
  const len = Math.hypot(onPlate(...LUG, Math.PI / 6)[1] - pinZ, 1.28 * k);
  /** the tilt ring's angle, ahead of the main one, that puts its pin one link's length from the lug */
  const psi = (p = -pitch.rotation.y): number => {
    const [x, z] = onPlate(...LUG, p);
    const d = Math.hypot(x, lugY);
    return Math.atan2(lugY, x) - Math.acos(Math.max(-1, Math.min(1, (pinR * pinR + d * d - len * len + (z - pinZ) ** 2) / (2 * pinR * d))));
  };
  add(head, 'bb-defl-ring', `main|${at}`, () => {
    // its web, slotted for the pin of the ring under it
    const s = new THREE.Shape();
    s.absarc(0, 0, web + 0.01, 0, Math.PI * 2, false);
    s.holes.push(hole(0, 0, G.bore));
    const slot = new THREE.Path();
    const [a0, a1] = [psi(PITCH_MAX) - 0.12, psi(PITCH_MIN) + 0.12];
    slot.absarc(0, 0, pinR + 0.13, a1, a0, true);
    slot.absarc(0, 0, pinR - 0.13, a0, a1, false);
    slot.closePath();
    s.holes.push(slot);
    return [noFloor(spur(G.rp, G.n, m1 - m0, web, undefined, 14, true)).translate(0, 0, m0), noFloor(plateExtrude(s, m1 - m0 - 0.03, 0, 14)).translate(0, 0, m0), chamferRing(G.bore, G.hub, m0 + 0.42, 0, 26).translate(0, 0, -0.42)];
  }, printed, 'nylon');
  const tilt = geared('bb-kit:tilt-ring', (o) => {
    o.rotation.z = psi();
  });
  add(tilt, 'bb-kit:tilt-gear', `tilt|${at}`, () => [
    noFloor(spur(G.rp, G.n, t1 - t0, G.hub + 0.03, undefined, 14, true)).translate(0, 0, t0),
  ], printed, 'nylon');
  add(tilt, 'bb-kit:tilt-pin', `tiltPin|${at}`, () => [rod(0.08, z0 + 0.2 - t1, 'z', pinR, 0, (z0 + 0.2 + t1) / 2, 10), rod(0.13, 0.08, 'z', pinR, 0, z0 + 0.24, 10)], solidMat(STEEL, 0.34, 0.5), 'steel', false);
  head.add(tilt);
  // the link, from the ring's pin up to the plate's lug
  const link = geared('bb-kit:tilt-link', (o) => {
    const [x, z] = onPlate(...LUG);
    const q = psi();
    o.position.set(pinR * Math.cos(q), pinR * Math.sin(q), pinZ);
    AIM.set(x - o.position.x, lugY - o.position.y, z - o.position.z).normalize();
    o.quaternion.setFromUnitVectors(UP, AIM);
  });
  add(link, 'bb-kit:tilt-link-bar', `link|${at}`, () => [
    chamferBoxAt(0.16, 0.13, len - 0.2, 0, 0, len / 2, 0.03),
    rod(0.15, 0.15, 'y', 0, 0, 0, 12),
    rod(0.15, 0.15, 'y', 0, 0, len, 12),
  ], printed, 'nylon');
  head.add(link);

  // the bearing in the deck, its outer race between a clamp over the plate and one under it
  add(group, 'bb-kit:race', `race|${at}`, () => [
    paint(noFloor(chamferRing(G.hub + 0.01, G.race, 0.45, 0, 26)).translate(0, 0, -0.42), STEEL),
    paint(chamferRing(G.race - 0.12, G.race + 0.24, 0.06, 0, 30).translate(0, 0, 0.005), DARK),
    paint(chamferRing(G.race - 0.12, G.race + 0.24, 0.25, 0, 30).translate(0, 0, BB_DEFL_CEIL + 0.03), DARK),
  ], metal(), 'steel');
  const gears: [BbDeflectorDrive | null | undefined, readonly [number, number], string, () => number][] = [
    [bay?.yawDrive, BB_DEFL_MAIN_Z, 'bb-kit:turret-pinion', () => head.rotation.z],
    [bay?.tiltDrive, BB_DEFL_TILT_Z, 'bb-kit:tilt-pinion', () => head.rotation.z + psi()],
  ];
  for (const [d, [lo, hi], name, angle] of gears) {
    if (!d) continue;
    const r = (G.rp / G.n) * d.n;
    const [x, y] = [Math.cos(d.phi) * d.d, Math.sin(d.phi) * d.d];
    const v: P2 = [-Math.sin(d.phi) * d.turn, Math.cos(d.phi) * d.turn];
    const tip = SERVO.out - BB_DEFL_DECK_T;
    add(group, 'bb-kit:base', `deflServo|${[x, y, v[0], v[1]].map(f)}`, () => place([
      ...servo(),
      // its tabs are screwed to two blocks under the deck
      ...([-1, 1] as const).map((s) => paint(chamferBoxAt(0.28, SERVO.w - 0.1, 0.37, SERVO.cx + s * (SERVO.tab / 2 - 0.13), 0, SERVO.tabZ + 0.05 + 0.185, 0.02), SILVER)),
    ], [x, y, tip], [v[0], v[1], 0], [0, 0, 1]), mixMat(), 'nylon');
    const pin = geared(name, (o) => {
      o.rotation.z = meshAngle(angle(), d.phi, G.n, d.n);
    });
    pin.position.set(x, y, 0);
    add(pin, `${name}-gear`, `deflPinion|${f(r)}|${f(lo)}`, () => {
      const g = spur(r, d.n, hi - lo, 0.12);
      return [g.translate(0, 0, lo), rod(0.3, hi + 0.06 - tip, 'z', 0, 0, (hi + 0.06 + tip) / 2, 14)];
    }, printed, 'nylon');
    group.add(pin);
  }
  return wheels;
}
const UP = new THREE.Vector3(0, 0, 1);
const AIM = new THREE.Vector3();
const PITCH_MIN = (20 * Math.PI) / 180;

/** A DEFLECTOR'S BAY: the wheel between two plates hung from the deck, the guide across from it, its
 *  motor beside it and the belt outside one plate. `clamp` is the radius of the bearing's clamp ring,
 *  which the plates bolt to where they pass under it. */
function dressBay(node: THREE.Object3D, bay: BbDeflectorBay, R: number, at: string, clamp: number, add: Add, printed: THREE.Material, wheels: ShotWheel[]): void {
  const { wheel: w, motor: m, gap, side } = bay;
  const T = BB_DEFL_PLATE_T;
  const out = gap + T;
  const o = bbDeflectorPlate(bay, R);
  const top = o[0][1];
  const flip = (p: Geo[]): Geo[] => {
    if (side < 0) for (const g of p) mirrorY(g);
    return p;
  };
  const xs = o.map((c) => c[0]);
  const [x0, x1] = [Math.min(...xs), Math.max(...xs)];
  const eye = gap * 2 < MOTOR_L ? [ngon(m.x, m.z, MOTOR_R + 0.07, 20)] : [];
  const boss: P3 = [w.x, w.z, 0.62];
  const lip = w.z - BB_DEFL_GUIDE;
  const g0 = -(R + 0.32);
  add(node, 'bb-defl-side', `bayPlate|${at}`, () => flip(([1, -1] as const).map((s) => slab(plateShape(o, [
    pocket([[g0, top], [g0, lip], [w.x - 0.3, w.z + 0.1]], [0.3, 0.16, 0.11], [boss]),
    pocket([[g0, lip], [0.2, lip], [w.x - 0.3, w.z - 0.6], [w.x - 0.3, w.z + 0.1]], [0.18, 0.2, 0.1, 0.11], [boss]),
    pocket([[g0, top], [w.x - 0.3, w.z + 0.1], [w.x - 0.2, top]], [0.11, 0.3, 0.2], [boss]),
  ], s < 0 ? eye : []), T, s * (gap + T / 2), 0.015))), solidMat(PLATE, 0.32, 0.5), 'alu');
  flywheel(node, [w.x, w.z], R * 0.9, false, 1, add, wheels, w.r);
  const [ra, rb] = [w.r > 1.2 ? 0.6 : 0.48, 0.48];
  const yb = out + 0.36;
  add(node, 'bb-defl-shaft', `bayMetal|${at}`, () => {
    const p: Geo[] = [
      paint(rod(0.16, yb + 0.42 + out + 0.12, 'y', w.x, (yb + 0.42 - out - 0.12) / 2, w.z, 12), STEEL),
      ...bearing(w.x, w.z, out, 1, 0.42, 0.2),
      ...bearing(w.x, w.z, -out, -1, 0.42, 0.2),
      ...pulley(w.x, w.z, yb, ra),
      ...pulley(m.x, m.z, yb, rb),
      paint(stub(0.12, yb + 0.4 - gap, 'y', m.x, (yb + 0.4 + gap) / 2, m.z, 1, 8), STEEL),
      ...motorBody(m.x, m.z, gap),
      weight(Math.min(1.1, w.r - 0.25), -R * 0.45 - 0.34, 0.2).translate(w.x, 0, w.z),
    ];
    for (let i = 0; i < 4; i++) p.push(screw(m.x + Math.cos((i + 0.5) * HALF) * 0.63, m.z + Math.sin((i + 0.5) * HALF) * 0.63, out, 1, 0.08));
    // a foot along the top of each plate, bolted up to the clamp ring, or to the deck through a spacer
    for (const s of [1, -1] as const) {
      const yf = s * (out + 0.13);
      for (const x of [x0 + 0.35, (x0 + x1) / 2, x1 - 0.35]) {
        // clear of the belt over its pulleys
        p.push(paint(chamferBoxAt(0.6, 0.26, 0.09, x, yf, top - 0.045, 0), SILVER));
        if (Math.hypot(x, out + 0.13) > clamp - 0.1) p.push(paint(bar(0.11, -BB_DEFL_DECK_T - top, 'z', x, yf, (top - BB_DEFL_DECK_T) / 2, 10), SILVER));
        p.push(paint(stub(0.08, 0.06, 'z', x, yf, top - 0.12, -1, 6), DARK));
      }
    }
    return flip(p);
  }, metal(), 'steel');
  add(node, 'bb-defl-belt', `bayBelt|${at}`, () => flip([slab(beltLoop([w.x, w.z], ra, [m.x, m.z], rb, 0.08), 0.28, yb, 0, 1)]), solidMat('#1c1f24', 0.7, 0), 'belt');
  // the guide the wheel presses the element against, its lower lip turned out for the feed
  add(node, 'bb-defl-guide', `bayGuide|${at}`, () => {
    const x = -(R + 0.02);
    const s = path(new THREE.Shape(), [[x, top], [x - 0.12, top], [x - 0.12, lip + 0.3], [x - 0.27, lip + 0.02], [x - 0.15, lip + 0.02], [x, lip + 0.27]], 0);
    return [slab(s, gap * 2 - 0.02, 0, 0), ...([-0.5, 0.5] as const).map((y) => slab(path(new THREE.Shape(), [[x - 0.1, top], [x - 0.27, top], [x - 0.27, lip + 0.1], [x - 0.1, lip + 0.35]], 0.03), 0.12, y * R, 0))];
  }, printed, 'nylon');
}

/** A FIXED DEFLECTOR'S TILT: a servo standing on end under the deck behind the shooter, and a pushrod up
 *  through the deck to a crank on the plate's hinge pin. `t` is the side it is on. */
function dressRod(group: THREE.Object3D, head: THREE.Object3D, t: 1 | -1, hinge: P2, onPlate: (a: number, b: number) => P2, k: number, R: number, yRib: number, plate: THREE.Object3D, at: string, add: Add): void {
  const { crank, horn } = BB_DEFL_ROD;
  const y = t * (R + BB_DEFL_ROD.y);
  const [sx, sz] = [-BB_DEFL_ROD.x * k - horn, BB_DEFL_ROD.z];
  const c = crank * k;
  // the rod's length: its horn level with the plate in the middle of its travel
  const mid = Math.PI / 4 + 0.48;
  const len = Math.hypot(hinge[0] - c * Math.sin(mid) - sx - horn, hinge[1] + c * Math.cos(mid) - sz);
  add(plate, 'bb-kit:tilt-crank', `crank|${at}|${t}`, () => [
    paint(rod(0.1, Math.abs(y) - yRib + 0.18, 'y', 0, t * (Math.abs(y) + yRib) / 2, 0, 10), STEEL),
    paint(slab(path(new THREE.Shape(), hull([[0, 0, 0.24], [0, c, 0.15]], 14)), 0.1, y - t * 0.12, 0), SILVER),
    paint(rod(0.06, 0.3, 'y', 0, y - t * 0.02, c, 8), STEEL),
  ], metal(), 'steel');
  const under = new THREE.Group();
  under.name = 'bb-deflector-tilt';
  under.rotation.z = head.rotation.z;
  group.add(under);
  add(under, 'bb-kit:tilt-servo', `rodServo|${at}|${t}`, () => {
    const p = place(servo(), [sx, y + t * 0.1, sz], [0, 0, 1], [0, -t, 0]);
    // the bracket it is screwed to, hung from the deck
    const yb = y + t * (0.1 - SERVO.tabZ + 0.1);
    const s = path(new THREE.Shape(), [[-0.62, sz - 1.52], [0.62, sz - 1.52], [0.62, -BB_DEFL_DECK_T], [-0.62, -BB_DEFL_DECK_T]], 0.08);
    s.holes.push(path(new THREE.Path(), [[-0.41, sz - 1.18], [0.41, sz - 1.18], [0.41, sz + 0.41], [-0.41, sz + 0.41]], 0.03, true));
    p.push(paint(slab(s, 0.1, yb, 0.015).translate(sx, 0, 0), SILVER));
    p.push(paint(chamferBoxAt(1.24, 0.4, 0.09, sx, yb + t * 0.2, -BB_DEFL_DECK_T - 0.05, 0.015), SILVER));
    return p;
  }, mixMat(), 'nylon');
  /** the horn's angle, and the rod's two ends */
  const pose = (): { a: number; tip: P2; top: P2 } => {
    const up = onPlate(0, c);
    const [dx, dz] = [up[0] - sx, up[1] - sz];
    const d = Math.hypot(dx, dz);
    const a = Math.atan2(dz, dx) - Math.acos(Math.max(-1, Math.min(1, (horn * horn + d * d - len * len) / (2 * horn * d))));
    return { a, tip: [sx + horn * Math.cos(a), sz + horn * Math.sin(a)], top: up };
  };
  const arm = geared('bb-kit:tilt-horn', (o) => {
    o.rotation.y = -pose().a;
  });
  arm.position.set(sx, y, sz);
  add(arm, 'bb-kit:tilt-horn-arm', `horn|${t}`, () => [slab(path(new THREE.Shape(), hull([[0, 0, 0.22], [horn, 0, 0.12]], 14)), 0.09, t * 0.04, 0)], solidMat(SILVER, 0.34, 0.5), 'alu', false);
  under.add(arm);
  const link = geared('bb-kit:tilt-rod', (o) => {
    const { tip, top } = pose();
    o.position.set(tip[0], y - t * 0.09, tip[1]);
    o.rotation.y = Math.atan2(top[0] - tip[0], top[1] - tip[1]);
  });
  add(link, 'bb-kit:tilt-rod-bar', `rod|${at}`, () => [rod(0.06, len - 0.2, 'z', 0, 0, len / 2, 8), rod(0.13, 0.12, 'y', 0, 0, 0, 10), rod(0.13, 0.12, 'y', 0, 0, len, 10)], solidMat(STEEL, 0.34, 0.5), 'steel');
  under.add(link);
}

/**
 * THE NO SPIN HOOD: two cheeks on pins that run in the side plates' arc slots, and between them three
 * counter rollers whose near faces lie on the arc a plain hood's sheet would. A belt ties the rollers, so
 * they turn as one against the wheel. A rack on the pins, outside the plain plate, is what the servo's
 * pinion drives. Behind them two aluminium rails stand on the turntable and carry the element from the
 * feed round to the rollers, which pass them: each roller is three sleeves, with a rail in either gap.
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
    // three knurled sleeves on a steel shaft, and the pulley its belt runs on
    add(node, 'bb-kit:roller-core', `core|${at}`, () => [rod(roll.r * 0.72, 0.2, 'y', 0, L.armY0 - 0.12, 0, 14)], printed, 'nylon');
    add(node, 'bb-shot-roller', `roller|${at}`, () => bbSleeves(H, L.armY0 - 0.24).map(([a, b]) => knurl(roll.r, b - a, 18, 0.035).translate(0, (a + b) / 2, 0)), solidMat('#9aa1aa', 0.75, 0.05), 'rubber');
  });
  add(pitch, 'bb-turret-belt', `rollerBelt|${at}`, () => [
    slab((() => {
      const cs = roll.at.map((th): [number, number, number] => [...polarOf(roll.R, th), roll.r * 0.72]);
      const s = path(new THREE.Shape(), hull(cs.map(([x, z, r]) => [x, z, r + 0.05] as const), 14));
      s.holes.push(path(new THREE.Path(), hull(cs, 14), 0, true));
      return s;
    })(), 0.14, L.armY0 - 0.13, 0, 1),
  ], solidMat('#1c1f24', 0.7, 0), 'belt');
  const lane = bbRailLanes(H);
  add(axle, 'bb-turret-guide', `rail|${at}`, () => {
    const o = bbRailOutline(H, 5);
    const x = o[0][0];
    return [
      ...([1, -1] as const).flatMap((s) => [
        across(o, lane.out - lane.in).translate(0, (s * (lane.in + lane.out)) / 2, 0),
        // a web up its back, under the hood's sweep
        slab(path(new THREE.Shape(), [[x - 0.1, z0], [x - 0.1, z0 + 0.5], [x - 0.16, z0 + 0.5], [x - 0.5, z0]]), lane.out - lane.in, (s * (lane.in + lane.out)) / 2, 0),
        stub(0.09, 0.07, 'z', x - 0.34, s * (lane.out + 0.25), z0 + 0.15, 1, 6),
      ]),
      // the foot across both
      chamferBoxAt(0.5, H.elemR * 1.7, 0.12, x - 0.3, 0, z0 + 0.06, 0.02),
    ];
  }, printed, 'nylon');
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
      if (k > 0) for (const th of roll.at) p.push(paint(rod(BB_ROLLER_SHAFT, L.armY1 * 2, 'y', ...at3(polarOf(roll.R, th), 0), 6), STEEL));
      // the pins, each with a bearing in the slot; the rack is bolted to the plain side's
      for (const th of rack.at) {
        const [x, z] = polarOf(rack.pin, th);
        const end = k > 0 ? L.yOut + 0.06 : L.yOut + 0.07;
        p.push(paint(bar(0.1, end - L.armY1, 'y', x, (k * (end + L.armY1)) / 2, z, 10), STEEL));
        p.push(paint(rod(0.18, PLATE_T + 0.06, 'y', x, k * (L.yOut - PLATE_T / 2), z, 14), '#dfe3e7'));
        if (k > 0) p.push(paint(stub(0.27, 0.06, 'y', x, L.yOut + 0.07, z, 1, 14), STEEL), screw(x, z, L.yOut + 0.1, 1, 0.1));
      }
    }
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
  return [noFloor(plateExtrude(s, 0.07, 0.015, 6).translate(0, 0, z0 - 0.02))];
}

/** TOPSPIN: two plates standing on the turntable, and between them a printed guide the element climbs and
 *  bends forward over (`bbNose`). Two more plates tilt about the middle of that bend and carry the wheel,
 *  its axle in a bearing in each, so the element is pinched between the wheel and the guide at every
 *  angle. The motor is on the pivot, inside the guide, so its belt keeps its length. */
function dressTopspin(axle: THREE.Object3D, pitch: THREE.Object3D, L: Lay, at: string, add: Add, printed: THREE.Material, wheels: ShotWheel[]): void {
  const { H, z0, foot0: F0, foot1: F1 } = L;
  const w = bbTopWheel(H);
  const yMid = L.yOut - PLATE_T / 2;
  const yIn = L.yOut - PLATE_T;
  const dir: P2 = [Math.cos(TILT_TH), Math.sin(TILT_TH)];
  const pin: P2 = [dir[0] * HOOD_CENTRE, dir[1] * HOOD_CENTRE];
  const tieX = Math.max(F1 - 0.2, H.elemR - H.axleX + 0.22);
  const through = yIn + L.armY0 < MOTOR_L;
  const eye = MOTOR_R + 0.05;
  const out = bbTiltPlate(H, F0, F1);
  const tall = Math.hypot(w.x, w.z) - 0.56;
  for (const s of [1, -1] as const) {
    add(axle, 'bb-turret-side-plate', `side|${s}|${at}`, () => [slab(plateShape(out, [
      pocket([[-0.5, 1.25], polarOf(tall, (134 * Math.PI) / 180), polarOf(tall, (171 * Math.PI) / 180), [-1.4, 0.75]], [0.62, 0.6, 0.35, 0.3], [[0, 0, 1.9]]),
    ], s < 0 && through ? [ngon(0, 0, 0.97, 24)] : [], 0.24), PLATE_T, 0)], solidMat(PLATE, 0.32, 0.5), 'alu').position.y = s * yMid;
  }
  // THE TILTING BOX: a cheek either side of the element from the guide to the wheel, the sheet that turns it
  // in under the wheel, and a panel across behind the wheel
  const back = bbArmBack(H);
  const cheek = (s: 1 | -1): THREE.Shape => plateShape(bbArmOutline(H), [
    pocket([[0.62, 1.55], [0.42, w.z - 1.55], [-0.36, w.z - 1.55], [-0.5, 1.55]], [0, 0, 0, 0], []),
    pocket([[-0.8, 1.6], [-0.68, w.z - 1.55], [-1.6, w.z - 1.1], [-1.6, 1.9]], [0, 0, 0, 0], []),
  ], s < 0 && through ? [ngon(0, 0, eye, 22)] : [], 0.26);
  add(pitch, 'bb-shot-arm', `arm|${at}`, () => [
    ...([1, -1] as const).map((s) => paint(slab(cheek(s), L.armY1 - L.armY0, (s * (L.armY0 + L.armY1)) / 2, 0), SILVER)),
    paint(chamferBoxAt(0.1, L.armY0 * 2 + 0.02, back.z1 - back.z0, back.x - 0.05, 0, (back.z0 + back.z1) / 2, 0.02), SILVER),
  ], metal(), 'alu');
  add(axle, 'bb-shot-guide', `nose|${at}`, () => [across(bbNose(H, 20), H.elemR * 2 - 0.02)], printed, 'nylon');
  // behind the feed: a wall under the wheel's sweep with an upright either side of the tyre, on a bar that
  // ties the two fixed plates together. The entry sheet slides over the uprights.
  add(axle, 'bb-turret-throat', `wall|${at}`, () => {
    const [a, b] = [BB_BACK_WALL.in * H.elemR, H.elemR - 0.02];
    return [
      across(bbBackWall(H, null, 0), a * 2),
      ...[1, -1].map((s) => across(bbBackWall(H, BB_BACK_WALL.horn, 12), b - a).translate(0, (s * (a + b)) / 2, 0)),
      noFloor(chamferBoxAt(0.5, yIn * 2, 0.13, -L.guide0 - 0.3, 0, z0 + 0.065, 0.02)),
    ];
  }, printed, 'nylon');
  const { a0, cut } = bbEntry(H);
  add(pitch, 'bb-turret-hood', `entry|${at}`, () => [sheet(H, a0, cut, bbEntryTail(H), L.armY1 - 0.03, 2)], solidMat(SILVER, 0.34, 0.5), 'alu');
  flywheel(pitch, [w.x, w.z], H.elemR, false, -1, add, wheels);

  const ys = -(L.yOut + 0.16);
  add(pitch, 'bb-shot-hub', `shotMetal|${at}`, () => {
    const yb = L.beltY;
    const p: Geo[] = [
      // small enough to pass the uprights behind the feed
      weight(0.72, 0, 0.2).translate(w.x, -H.elemR / 2 - 0.36, w.z),
      paint(rod(0.16, yb + 0.5 + L.armY1 + 0.1, 'y', w.x, (yb + 0.5 - L.armY1 - 0.1) / 2, w.z, 12), STEEL),
      ...bearing(w.x, w.z, L.armY1, 1, 0.4, 0.2),
      ...bearing(w.x, w.z, -L.armY1, -1, 0.4, 0.2),
      ...pulley(0, 0, yb, 0.48),
      ...pulley(w.x, w.z, yb, 0.6),
      paint(rod(0.12, yb + 0.42 - L.armY0, 'y', 0, (yb + 0.42 + L.armY0) / 2, 0, 10), STEEL),
      paint(rod(0.4, L.yOut + 0.14 - L.armY1, 'y', 0, (L.yOut + 0.14 + L.armY1) / 2, 0, 20), STEEL),
      ...motorBody(0, 0, L.armY0),
    ];
    // the hollow trunnion on the plain side, round the motor, that carries the sector gear
    const tube = chamferRing(through ? eye : 0.3, 0.88, L.yOut + 0.3 - L.armY1, 0.02, 28).rotateX(HALF).translate(0, -L.armY1, 0);
    p.push(paint(tube, STEEL));
    // the screws into the panel's and the entry sheet's edges
    for (const s of [1, -1] as const) for (const [x, z] of [[back.x - 0.05, back.z0 + 0.3], [back.x - 0.05, back.z1 - 0.3], polarOf(H.hoodR + 0.05, a0 + 0.06), polarOf(H.hoodR + 0.05, bbEntryTail(H) - 0.06)]) p.push(paint(stub(0.1, 0.05, 'y', x, s * (L.armY1 + 0.015), z, s, 8), DARK));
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
    ...standoff(tieX, z0 + 0.2, -yIn, yIn, 0.13),
    ...sideServo(L, pin, dir),
  ], mixMat(), 'alu');
  sidePinion(axle, L, pin, TILT_TH, SECTOR_N, HOOD_PIN_N, HOOD_PIN_R, () => -pitch.rotation.y, add);
}

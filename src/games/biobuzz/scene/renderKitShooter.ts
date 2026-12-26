/**
 * THE HIGH HEADS: the aluminium every launcher but the dumper wears on High, Ultra and Extreme, over the plain head
 * `renderHeads.ts` builds. Ships in the kit chunk (`renderKit.ts` calls it last).
 *
 * "Like all of the pocketted aluminum plates that we had like the intake plate and stuff were pretty nice" (owner,
 * 2026-12-26). Panels are for the CHASSIS. A mechanism people look at shows how it is made.
 *
 * It is a picture and nothing else. The exit, the yaw, pitch and deflector nodes and every number in
 * `bbHead` are the sim's and stay where they are; what hangs on them is drawn here. Every bought part
 * is the size it is bought in: a 72 mm flywheel, a bare 5203, a full-size servo.
 *  · BACKSPIN: the wheel low in front, the element climbs behind it under a bent sheet hood.
 *    A fixed guide stands behind the feed and the hood's sheet slides over it, so the element runs on one
 *    surface from the turntable to the lip.
 *  · FLAT: the same, the wheel a wide taped drum and the hood three counter rollers on two arms, their shafts
 *    out through an arc slot in each side plate, as long as this build's hood travel and no longer.
 *  · TOPSPIN: the wheel high at the back, over the element, its axle in a bearing in each of two plates
 *    that tilt between two that stand on the turntable. The element bends forward over a fixed printed
 *    guide in front, round about the same pivot, so the pinch is the same at every angle.
 *  · DEFLECTOR: two printed ribs, a chute and a plate on a hinge. Everything powered is in the body.
 *
 * The flywheel motors are `bbShooterMotors`' two, or one on a twin. What turns a turret is under the panel, so the
 * bearing `buildTurret` stands on it is kept as it is.
 *
 * The axle frame: x forward, y left, z up, the origin on the hood's pivot, which is the flywheel's axle
 * on every head but topspin's. Angles are from +x toward +z, so a hood at elevation `p` stands `p`
 * further round than it is drawn at rest.
 */
import * as THREE from 'three';
import type { RobotSpec, SandboxShot } from '../../../types';
import { BB_DECK_Z, BB_FLYWHEEL_R, BB_HOOD_WRAP, BB_SHOOTER_PLATE_T, BB_SIDE_PLATE_BOTTOM_Z, BB_SIDE_PLATE_FRONT_X, BB_TURRET_AXLE_Z, BB_TURRET_PLATE_TOP_Z, BB_TURRET_RING_H, bbHead, type BbHeadDims } from '../config';
import { BB_DECK_MARGIN, bbFixedPlinth, turretRadius } from '../deck';
import { bbLauncherOf } from '../mechs';
import { bbShooterEdgeOf } from '../mounts';
import { bbHoodTravel } from '../robot';
import { BB_GUIDE_GAP, BB_GUIDE_TOP, BB_HOOD_TAIL, BB_HOOD_SHEET, bbGuideFace, bbShooterMotors } from './renderHeads';
import { ALU, type BbDumperPlates, cast, chamferBoxAt, chamferRing, extrudeY, filletPoly, framePart, kitMat, mixMat, paint, plateExtrude, solidMat, tag } from './renderRobots';
import { rod, type ShotWheel } from './renderKit';
import { holes, shrink, strut } from './renderKitIntake';
import { turnedPart } from './renderKitShapes';
import { BB_BACK_WALL, BB_DEFL_FACE, BB_ROD_PIN, BB_TOP_MOTOR, bbArmBack, bbArmOutline, bbBackWall, bbCounterRollers, bbDeflectorHinge, bbEntry, bbEntryTail, bbNose, bbRailLanes, bbRailOutline, bbTiltPlate, bbTopWheel, deflectorChute } from './renderShotHeads';

type P2 = [number, number];
/** an outline's corner and the radius it is rounded to */
type P3 = readonly [number, number, number];
type Geo = THREE.BufferGeometry;

const BLACK = '#15181d';
/** the machined plates: bright, near neutral */
export const PLATE = '#b6bdc6';
const DARK = '#2b3038';
const STEEL = '#c3c9d1';
const SILVER = '#a7b0bb';
const RUBBER = '#17191d';
/** the yellow band every 5203 carries round its gearbox */
const LABEL = '#f0cc14';
const CARBON = '#343a43';
const HALF = Math.PI / 2;

/** bare metal of several shades in one mesh */
export const metal = (): THREE.MeshStandardMaterial => kitMat('metal', { vertexColors: true, roughness: 0.34, metalness: 0.5 });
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
const HOOD_CENTRE = SECTOR_R + HOOD_PIN_R;
/** the arm from the axle to the motor */
const ARM_TH = (157 * Math.PI) / 180;
const ARM: P2 = [Math.cos(ARM_TH), Math.sin(ARM_TH)];
/** `r` out along it, `side` toward its underside */
const along = (r: number, side = 0): P2 => [ARM[0] * r - ARM[1] * side, ARM[1] * r + ARM[0] * side];
/** a topspin arm's tilt servo lies low, behind its pivot */
const TILT_TH = (188 * Math.PI) / 180;

const PITCH_MAX = (80 * Math.PI) / 180;
/** how much further round a single launcher's second motor stands than the first */
const MOTOR_STEP = (24.5 * Math.PI) / 180;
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
  /** the flywheel motors' axes */
  motors: P2[];
  /** the hood's travel */
  lo: number;
  hi: number;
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

function layout(H: BbHeadDims, ring: number, shot: SandboxShot, n: 1 | 2, lo: number, hi: number): Lay {
  const yOut = H.plateGap / 2 + BB_SHOOTER_PLATE_T;
  const guide0 = H.hoodR + (shot === 'flat' ? 0.1 : BB_GUIDE_GAP);
  // (the head's feet need the room, so on a small bearing the table reaches as far as the deck it turns over)
  const disc = Math.max(ring - 0.3, Math.min(3.3, ring + BB_DECK_MARGIN));
  // the foot stands on the round turntable, brackets included
  const chord = Math.sqrt(Math.max(1, disc * disc - (yOut + 0.42) ** 2));
  // clear of what the hood swings under it
  const roll = bbCounterRollers(H);
  const m = shot === 'flat' ? roll.R + roll.r + 0.1 + MOTOR_R + 0.11 : H.hoodR + 1.29;
  const top = shot === 'topspin';
  return {
    H,
    yOut,
    armY0: H.elemR + 0.02,
    armY1: H.plateGap / 2 + 0.015,
    guide0,
    guide1: guide0 + 0.12,
    motors: Array.from({ length: n }, (_, i): P2 => polarOf(m, ARM_TH + i * MOTOR_STEP)),
    lo,
    hi,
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
/** a round hole of `n` sides, where the extrusion's own steps are too few */
const ngon = (x: number, z: number, r: number, n: number): THREE.Path => path(new THREE.Path(), Array.from({ length: n }, (_, i): P2 => [x + r * Math.cos((i / n) * Math.PI * 2), z + r * Math.sin((i / n) * Math.PI * 2)]), 0, true);

/** a plate of `shape` in the x-z plane, `t` thick about `y`, its edges broken by `c` */
const slab = (shape: THREE.Shape, t: number, y: number, c = 0.02, seg = 3): Geo => plateExtrude(shape, t, c, seg).rotateX(HALF).translate(0, y + t / 2, 0);

/** A SECTOR GEAR in the x-y plane, `[0, h]` tall, a tooth centred at angle 0: the teeth `i0..i1` of `n` to a full turn
 *  at pitch radius `rp`, on a web back to a hub of `hub`, or (no `arc`) the whole gear */
function spur(rp: number, n: number, h: number, arc?: { i0: number; i1: number; hub: number }, seg = 6): Geo {
  const m = (2 * rp) / n;
  const [tip, root, step] = [rp + 0.9 * m, rp - 1.15 * m, (Math.PI * 2) / n];
  const s = new THREE.Shape();
  const [i0, i1] = [arc?.i0 ?? 0, arc?.i1 ?? n - 1];
  for (let i = i0; i <= i1; i++) for (const [r, k] of [[root, -0.33], [tip, -0.12], [tip, 0.12], [root, 0.33]]) {
    const q = polarOf(r, (i + k) * step);
    if (i === i0 && k === -0.33) s.moveTo(...q);
    else s.lineTo(...q);
  }
  if (arc) {
    const [a0, a1] = [(i0 - 0.33) * step, (i1 + 0.33) * step];
    s.absarc(0, 0, arc.hub, a1 + 0.7, a0 - 0.7 + Math.PI * 2, false);
    // one curved window between the hub and the teeth
    const w = new THREE.Path();
    const [q0, q1] = [a0 + 0.24, a1 - 0.24];
    w.absarc(0, 0, root - 0.17, q1, q0, true);
    w.absarc(0, 0, arc.hub + 0.14, q0, q1, false);
    w.closePath();
    s.holes.push(w);
  }
  s.closePath();
  return new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: seg });
}

/** a closed belt of thickness `t` round pulleys `[x, z, r]`, as an outline */
function beltLoop(cs: readonly P3[], t: number): THREE.Shape {
  const s = path(new THREE.Shape(), hull(cs.map(([x, z, r]) => [x, z, r + t] as const), 24), 0);
  s.holes.push(path(new THREE.Path(), hull(cs, 24), 0, true));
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
function motorBody(x: number, z: number, y: number, L = MOTOR_L): Geo[] {
  const seg = 20;
  const R = MOTOR_R;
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
const meshAngle = (a: number, phi: number, N: number, n: number): number => phi + Math.PI + (Math.PI - (a - phi) * N) / n;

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

// ── the head ─────────────────────────────────────────────────────────────────────────────────

const f = (v: number): string => v.toFixed(3);
/** what `renderRobots.ts` built that this replaces. The nodes and `bb-turret-exit` stay. */
const PLAIN = /^bb-(defl-(rib|plate|chute)|turret-(plate|side-plate|flywheel|flywheel-hub|brace|throat|motor|shaft|belt|hood|hood-cheek|guide)|shot-(arm|guide|hub|link)|fixed-riser)$/;

/** DRESS ONE SHOOTER: `group` is a `bb-turret` or a `bb-fixed-shooter`. Returns the wheels that turn. */
export function dressShooter(group: THREE.Object3D, spec: RobotSpec, which: 0 | 1): ShotWheel[] {
  const turreted = group.name === 'bb-turret';
  const head = group.userData.head as THREE.Object3D;
  const axle = group.userData.axle as THREE.Object3D;
  const pitch = group.userData.pitch as THREE.Object3D;
  const shot: SandboxShot = spec.sandbox?.shot ?? 'backspin';
  const old: THREE.Mesh[] = [];
  let printed: THREE.Material = solidMat(DARK, 0.6, 0);
  group.traverse((o) => {
    if (!(o as THREE.Mesh).isMesh || !PLAIN.test(o.name)) return;
    old.push(o as THREE.Mesh);
    if (o.userData.printed) printed = (o as THREE.Mesh).material as THREE.Material;
  });
  for (const o of old) o.removeFromParent();

  const ring = turretRadius(spec);
  const { lo, hi } = bbHoodTravel(spec);
  const motors = bbShooterMotors(spec);
  const L = layout(bbHead(which), ring, shot, motors, lo, hi);
  const at = `${which}|${f(ring)}|${shot}|${motors}${shot === 'flat' ? `|${f(lo)}|${f(hi)}` : ''}`;
  const add: Add = (to, name, key, parts, mat, family, shadow = true) => {
    const mesh = new THREE.Mesh(framePart(`shooter:${key}`, parts), mat);
    mesh.name = name;
    // 3D printed parts, for whatever colours those
    if (mat === printed) mesh.userData.printed = true;
    to.add(shadow ? cast(mesh, family) : tag(mesh, family));
    return mesh;
  };

  if (!turreted) {
    // (the stand is no longer than the deck under it)
    const { u0, u1 } = spec.imported ? { u0: -Infinity, u1: Infinity } : bbFixedPlinth(spec, bbShooterEdgeOf({ shooterMount: bbLauncherOf(spec, 0).mount }));
    add(group, 'bb-fixed-riser', `stand|${at}|${f(u0)}|${f(u1)}`, () => standParts(L, u0, u1), metal(), 'alu').rotation.z = head.rotation.z;
  }
  if (shot === 'deflector') {
    dressDeflector(head, bbHead(which), `defl|${which}`, add, printed);
    return [];
  }
  add(head, 'bb-turret-plate', `plate|${turreted ? 'turn' : 'fixed'}|${at}`, () => tableParts(L, turreted), metal(), 'alu');
  L.motors.forEach(([x, z], i) => shot !== 'topspin' && add(axle, 'bb-turret-motor', `motor|${i}|${at}`, () => motorBody(x, z, L.yOut - PLATE_T), metal(), 'dark'));

  const wheels: ShotWheel[] = [];
  if (shot === 'topspin') dressTopspin(axle, pitch, L, at, add, printed, wheels);
  else dressWheelHead(axle, pitch, L, at, shot, add, printed, wheels);
  return wheels;
}

type Add = (to: THREE.Object3D, name: string, key: string, parts: () => Geo[], mat: THREE.Material, family: Parameters<typeof cast>[1], shadow?: boolean) => THREE.Mesh;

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
function standParts(L: Lay, u0: number, u1: number): Geo[] {
  const [b0, b1] = [Math.max(bench(L)[0] - 0.2, u0), Math.min(bench(L)[1] + 0.2, u1)];
  const cx = (b0 + b1) / 2;
  const len = b1 - b0;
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
    paint(spur(r, n, 0.18).translate(0, 0, -0.09).rotateX(HALF).translate(0, y, 0), STEEL),
    paint(rod(0.13, 0.1, 'y', 0, y - 0.1, 0, 10), DARK),
  ], metal(), 'steel', false);
  parent.add(node);
}

/** the sector gear whose teeth reach every angle its pinion meets, `lo..hi` in its own frame */
function sectorParts(y: number, lo: number, hi: number, t = 0.14): Geo[] {
  const step = (Math.PI * 2) / SECTOR_N;
  return [spur(SECTOR_R, SECTOR_N, t, { i0: Math.floor(lo / step) - 1, i1: Math.ceil(hi / step) + 1, hub: 0.62 }).translate(0, 0, -t / 2).rotateX(HALF).translate(0, y, 0)];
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
  const { H, motors, z0, foot0: F0, foot1: F1 } = L;
  const [M, M2] = motors;
  const yIn = L.yOut - PLATE_T;
  const yMid = L.yOut - PLATE_T / 2;
  // a motor runs out through the plain plate where the head is narrower than it is long
  const eye = yIn * 2 < MOTOR_L ? motors.map((q) => ngon(q[0], q[1], MOTOR_R + 0.07, 18)) : [];
  const boss: P3 = [0, 0, 0.72];
  const mbs = motors.map((q): P3 => [q[0], q[1], MOTOR_R + 0.2]);
  const g: P2 = [(F0 + F1) / 2 + 0.15, z0 - 0.02];
  const front: P3[] = [[F1, z0, 0.04], [F1 + 0.5, z0 + 0.55, 0.9], [0.92, -0.5, 0.7], [0.82, 0.72, 0.8]];
  // the second motor's lobe, down the back of either plate
  const lobe: P3[] = M2 ? [[M2[0] - 0.94, M2[1] + 0.4, 0.8], [M2[0] - 0.84, M2[1] - 0.92, 0.8]] : [];
  const plate = (side: 1 | -1): Geo[] => {
    const through = side < 0 ? eye : [];
    if (shot === 'flat') {
      // an arch over the element from the wheel back to the motors, on spokes, slotted for the rollers' shafts over
      // the hood's own travel
      const { R, t0, t1 } = rollerSlot(L);
      const w = 0.215;
      const slot = new THREE.Path();
      slot.absarc(0, 0, R + w, t1, t0, true);
      slot.absarc(R * Math.cos(t0), R * Math.sin(t0), w, t0, t0 - Math.PI, true);
      slot.absarc(0, 0, R - w, t0, t1, false);
      slot.absarc(R * Math.cos(t1), R * Math.sin(t1), w, t1 + Math.PI, t1, true);
      slot.closePath();
      const tip = Math.min(t0, 2.4);
      const a = (th: number, r: number, k: number): P3 => [...polarOf(r, th), k];
      const n = Math.max(2, Math.round((3.42 - tip) / 0.4));
      return [edged(slab(plateShape(
        [
          ...front, [0.05, 1.4, 1.2], a(tip - 0.17, R - 0.9, 1.2), a(tip - 0.1, R + 0.47, 0.5), a(tip + 0.06, R + 0.5, 1),
          [M[0] + 0.85, M[1] + 1.35, 0.8], [M[0] - 0.6, M[1] + 1.2, 1], ...(M2 ? [[M[0] - 1.02, M[1] - 0.5, 2] as const, ...lobe] : [[M[0] - 0.98, M[1] - 0.75, 1], [-H.hoodR - 0.95, 0.1, 1.2]] as const),
          [-H.hoodR - 1.05, z0 + 0.7, 0.5], [-H.hoodR - 0.85, z0 + 0.1, 0.4], [F0, z0, 0.04],
        ],
        [
          ...fan(0.86, R - 0.42, Array.from({ length: n + 1 }, (_, i) => tip + ((3.42 - tip) * i) / n), 0.17),
          pocket([[0, 0], [-R + 0.35, z0], [F1 + 0.2, z0]], [0.17, 0.32, 0.2], [boss]),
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
      [
        ...front, [-1.0, 1.05, 1.8], [...along(m * 0.62, -0.82), 2], [...along(m - 0.35, -1.2), 0.9], [...along(m + 1.0, -0.75), 0.9],
        ...(M2 ? [[...along(m + 0.82, 0.75), 2] as const, ...lobe, [F0 - 0.72, z0 + 0.35, 0.5] as const] : [[...along(m + 0.75, 0.95), 1.2], [F0 - 0.72, 0.35, 1.8], [F0 - 0.62, z0 + 0.65, 0.9]] as const), [F0, z0, 0.04],
      ],
      [
        pocket([[0, 0], c, [-1.75, -0.62]], [0.42, 0.09, 0.09], [boss]),
        pocket([[0, 0], [-1.75, -0.62], g, [F1 + 0.2, z0]], [0.09, 0.1, 0.42, 0.2], [boss]),
        pocket([c, heel, g, [-1.75, -0.62]], [0.09, 0.2, 0.12, 0.09], mbs.slice(1)),
        pocket([c, [M[0] + 0.45, M[1] - 0.3], heel], [0.42, 0.14, 0.09], mbs),
        ...(M2 ? [] : [pocket([g, heel, [F0, z0]], [0.1, 0.24, 0.42], [])]),
        ...(side > 0 ? [window(0.92, (0.9 + far) / 2 - 0.09), window((0.9 + far) / 2 + 0.09, far)] : []),
      ],
      through,
    ), PLATE_T, 0)];
  };
  const skin = shot === 'flat' ? kitMat('carbon', { vertexColors: true, roughness: 0.38, metalness: 0.3 }) : solidMat(PLATE, 0.32, 0.5);
  for (const s of [1, -1] as const) add(axle, 'bb-turret-side-plate', `side|${s}|${at}`, () => plate(s), skin, shot === 'flat' ? 'poly' : 'alu').position.y = s * yMid;

  const w = shot === 'flat' ? L.armY0 * 2 - 0.5 : H.elemR;
  flywheel(axle, [0, 0], w, shot === 'flat', 1, add, wheels);
  const ra = 0.6;
  const rb = 0.48;
  add(axle, 'bb-turret-shaft', `metal|${at}`, () => {
    const yb = L.beltY;
    const tube = -(L.yOut + 0.32);
    const p: Geo[] = [
      paint(rod(0.16, yb + 0.52 - tube, 'y', 0, (yb + 0.52 + tube) / 2, 0, 12), STEEL),
      ...bearing(0, 0, L.yOut, 1, 0.46, 0.2),
      ...bearing(0, 0, -L.yOut, -1, shot === 'backspin' ? 0.74 : 0.46, shot === 'backspin' ? 0.5 : 0.2),
      ...pulley(0, 0, yb, ra),
      ...standoff(Math.max(F1 - 0.16, H.elemR - H.axleX + 0.24), z0 + 0.26, -yIn, yIn, 0.16),
    ];
    for (const q of motors) {
      p.push(...pulley(q[0], q[1], yb, rb), paint(stub(0.12, yb + 0.42 - yIn, 'y', q[0], (yb + 0.42 + yIn) / 2, q[1], 1, 8), STEEL));
      for (let i = 0; i < 4; i++) p.push(screw(q[0] + Math.cos((i + 0.5) * HALF) * 0.63, q[1] + Math.sin((i + 0.5) * HALF) * 0.63, L.yOut, 1, 0.08));
    }
    // a steel weight beside the wheel, on the plain side
    if (shot !== 'flat') p.push(weight(1.12, -w / 2 - 0.36, 0.2));
    // ties across the back, clear of everything that swings
    if (shot === 'backspin') p.push(...standoff(...along(H.hoodR + 2.18, -0.35), -yIn, yIn), ...standoff(...(M2 ? [-H.hoodR - 0.72, z0 + 0.4] as const : [-H.hoodR - 0.64, -0.72] as const), -yIn, yIn));
    else p.push(...standoff(M[0] + 0.5, M[1] + 1.06, -yIn, yIn, 0.15), ...standoff(-H.hoodR - 0.7, z0 + 0.42, -yIn, yIn, 0.15));
    return p;
  }, metal(), 'steel');
  add(axle, 'bb-turret-belt', `belt|${at}`, () => [slab(beltLoop([[0, 0, ra], ...motors.map((q): P3 => [q[0], q[1], rb])], 0.09), 0.28, L.beltY, 0, 1)], solidMat('#1c1f24', 0.7, 0), 'belt');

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

/** a deflector's rib, corners in the head frame: from the table at `z0` up to the plate's hinge */
function deflectorRib(H: BbHeadDims, z0: number, [x, z]: P2): P3[] {
  const k = H.elemR / 1.4;
  return [[-1.45 * k, z0, 0.05], [0.55 * k, z0, 0.05], [0.5 * k, z0 + 0.5, 0.3], [x + 0.32, z + 0.05, 0.3], [x + 0.18, z + 0.3, 0.17], [x - 0.18, z + 0.3, 0.17], [x - 0.32, z + 0.05, 0.3], [-1.45 * k, z0 + 1, 0.4]];
}
/**
 * THE DEFLECTOR: a holed table on the bearing, two printed ribs and a chute, and the plate hinged between them,
 * stiffened down its back. The rod that tilts it (`renderShotHeads.ts`) comes up through the table and stays.
 * ⚠️ NOTHING ON IT IS POWERED: the wheel, its motors and the servos are in the body (owner, 2026-12-25).
 */
function dressDeflector(head: THREE.Object3D, H: BbHeadDims, at: string, add: Add, printed: THREE.Material): void {
  const R = H.elemR;
  const k = R / 1.4;
  const z0 = BB_TURRET_PLATE_TOP_Z - BB_DECK_Z;
  const h = bbDeflectorHinge(H);
  const hinge: P2 = [h.x + H.axleX, h.z + BB_TURRET_AXLE_Z - BB_DECK_Z];
  // the ribs' inner faces and their thickness
  const yr = R + 0.07;
  const RIB = 0.18;
  add(head, 'bb-turret-plate', `table|${at}`, () => {
    const r = R + 1.55;
    const s = new THREE.Shape();
    s.absarc(0, 0, r, 0, Math.PI * 2, false);
    s.holes.push(ngon(0, 0, R + 0.07, 32));
    const p: Geo[] = [];
    for (let i = 0; i < 8; i++) {
      const [x, y] = polarOf(r - 0.42, ((i + 0.5) * Math.PI) / 4);
      // (the ribs' feet and the rod's bush stand between them)
      if (Math.abs(y) < R + 0.6 && Math.abs(x) > R) s.holes.push(ngon(x, y, 0.24, 12));
      p.push(paint(stub(0.1, 0.07, 'z', ...polarOf(r - 0.2, (i * Math.PI) / 4), z0 + 0.035, 1, 6), DARK));
    }
    return [paint(plateExtrude(s, 0.25, 0.03, 12).translate(0, 0, z0 - 0.25), '#8b949f'), ...p];
  }, metal(), 'alu');
  add(head, 'bb-defl-rib', `rib|${at}`, () => {
    const o = deflectorRib(H, z0, hinge);
    const rib = plateShape(o, [
      pocket([[o[7][0], o[7][1]], [o[1][0], o[1][1]], [hinge[0] + 0.1, hinge[1] - 0.1]], [0.42, 0.17, 0.17], [[hinge[0], hinge[1], 0.4]]),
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

  const node = head.getObjectByName('bb-deflector')!;
  add(node, 'bb-defl-plate', `plate|${at}`, () => {
    const w = R - 0.02;
    const [a, b] = BB_DEFL_FACE.map((v) => v * k);
    const s = path(new THREE.Shape(), [[a, -w, 0.02], [b, -w, 0.02], [b, w, 0.02], [a, w, 0.02]]);
    // its two edges are bent down either side of the element, which is what holds it on the plate
    const side = path(new THREE.Shape(), [[a, 0.2, 0], [a, 0.02, 0], [a + 0.3, -0.26, 0.2], [b - 0.3, -0.26, 0.2], [b, 0.02, 0], [b, 0.2, 0]]);
    return [plateExtrude(s, 0.12, 0.015, 2).translate(0, 0, 0.08), ...[1, -1].map((q) => slab(side, 0.08, q * (w - 0.04), 0))];
  }, solidMat(PLATE, 0.32, 0.5), 'alu');
  add(node, 'bb-defl-pin', `pins|${at}`, () => [
    ...([1, -1] as const).flatMap((s) => [paint(rod(0.1, RIB + 0.3, 'y', 0, s * (yr + RIB / 2 - 0.05), 0, 12), STEEL), ...bearing(0, 0, s * (yr + RIB), s, 0.24, 0.1)]),
  ], metal(), 'steel');
  add(node, 'bb-defl-stiff', `stiff|${at}`, () => {
    const p: Geo[] = [];
    const y = R * 0.62;
    for (const s of [1, -1] as const) {
      p.push(slab(path(new THREE.Shape(), [[-2.05 * k, 0.19], [0.85 * k, 0.19], [0.65 * k, 0.4], [-1.8 * k, 0.4]], 0.06), 0.14, s * y, 0));
      // the ears the hinge pins go into, at the plate's edges behind it
      p.push(chamferBoxAt(0.5, 0.16, 0.42, 0, s * (R - 0.07), 0.12, 0.05));
      // the lugs the rod's pin goes through
      p.push(slab(path(new THREE.Shape(), hull([[BB_ROD_PIN[0] * k, BB_ROD_PIN[1], 0.2], [BB_ROD_PIN[0] * k - 0.4, 0.2, 0], [BB_ROD_PIN[0] * k + 0.4, 0.2, 0]], 12)), 0.12, s * 0.26, 0));
    }
    p.push(chamferBoxAt(0.16, y * 2, 0.18, -0.3 * k, 0, 0.28, 0.02));
    return p;
  }, printed, 'nylon');
}

/** the arc a no spin hood's three shafts run in, over its own travel: `R` from the wheel's axle, `t0` to `t1`, stopped
 *  short of the plate's foot */
function rollerSlot({ H, lo, hi, z0 }: Lay): { R: number; t0: number; t1: number } {
  const { R, at } = bbCounterRollers(H);
  return { R, t0: at[0] + lo - 0.07, t1: Math.min(at[at.length - 1] + hi + 0.07, Math.PI + Math.asin((-z0 - 0.36) / R)) };
}
/**
 * THE NO SPIN HOOD: the plain head's three counter rollers, their shafts and their belts (`renderShotHeads.ts`),
 * which stay, on two pocketed arms from the wheel's axle, each shaft in a bearing in either side plate's slot. Behind
 * them two rails stand on the turntable and carry the element from the feed round to the rollers, which pass them.
 */
function dressNoSpin(axle: THREE.Object3D, pitch: THREE.Object3D, L: Lay, at: string, add: Add, printed: THREE.Material, wheels: ShotWheel[]): void {
  const { H, z0 } = L;
  const roll = bbCounterRollers(H);
  for (const node of pitch.children) if (node.name === 'bb-shot-roller') wheels.push({ node, way: -1 });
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
      ...collar(L, z0),
    ];
  }, printed, 'nylon');
  add(pitch, 'bb-turret-hood-cheek', `cheek|${at}`, () => {
    const ends = roll.at.map((th) => polarOf(roll.R, th));
    const s = path(new THREE.Shape(), hull([[0, 0, 0.62], ...ends.map(([x, z]): P3 => [x, z, roll.r + 0.1])]), 0);
    // two pockets, a cross web between them
    const mid = (roll.at[0] + roll.at[2]) / 2;
    const u = polarOf(1, mid);
    const q = (a: number, b: number): P2 => [u[0] * a - u[1] * b, u[1] * a + u[0] * b];
    const far = roll.R - roll.r - 0.34;
    const wide = (a: number): number => 0.4 + (roll.R * Math.sin((roll.at[2] - roll.at[0]) / 2) - 0.24) * (a / roll.R);
    for (const [a, b] of [[0.86, far * 0.55], [far * 0.55 + 0.2, far]]) s.holes.push(path(new THREE.Path(), [q(a, wide(a)), q(a, -wide(a)), q(b, -wide(b)), q(b, wide(b))], 0.2, true));
    return ([1, -1] as const).flatMap((k) => [
      paint(slab(s, L.armY1 - L.armY0, (k * (L.armY0 + L.armY1)) / 2, 0), SILVER),
      // a bearing on each shaft, in the slot
      ...ends.map(([x, z]) => paint(rod(0.2, PLATE_T + 0.07, 'y', x, k * (L.yOut - PLATE_T / 2), z, 14), '#dfe3e7')),
    ]);
  }, metal(), 'alu');
}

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
  const two = L.motors.length > 1;
  // with a second motor the fixed plates run on in front, round it
  const tie: P2 = two ? [1.92, 0.22] : [Math.max(F1 - 0.2, H.elemR - H.axleX + 0.22), z0 + 0.2];
  const through = yIn + L.armY0 < MOTOR_L;
  const eye = MOTOR_R + 0.05;
  const out = two ? bbTiltPlate(H, F0, BB_SIDE_PLATE_FRONT_X + 0.06, true) : bbTiltPlate(H, F0, F1);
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
  add(pitch, 'bb-turret-motor', `pivot|${at}`, () => motorBody(0, 0, L.armY0), metal(), 'dark');
  if (two) {
    // the second, in front of the pivot under every shot, on a short belt of its own to the first one's shaft
    const [x, z] = BB_TOP_MOTOR;
    const y2 = L.beltY + 0.32;
    add(axle, 'bb-turret-motor', `front|${at}`, () => motorBody(x, z, yIn, yIn * 2 - 0.04), metal(), 'dark');
    add(axle, 'bb-shot-link', `link|${at}`, () => [
      paint(slab(beltLoop([[0, 0, 0.36], [x, z, 0.36]], 0.07), 0.16, y2, 0, 1), '#1c1f24'),
      ...[[0, 0], [x, z]].flatMap(([a, b]) => ([-1, 1] as const).map((s) => paint(rod(0.47, 0.03, 'y', a, y2 + s * 0.1, b, 18), SILVER))),
      paint(stub(0.12, y2 + 0.2 - yIn, 'y', x, (y2 + 0.2 + yIn) / 2, z, 1, 10), STEEL),
      ...[0, 1, 2, 3].map((i) => screw(x + Math.cos((i + 0.5) * HALF) * 0.55, z + Math.sin((i + 0.5) * HALF) * 0.55, L.yOut, 1, 0.08)),
    ], metal(), 'belt');
  }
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
    ];
    // the hollow trunnion on the plain side, round the motor, that carries the sector gear
    const tube = chamferRing(through ? eye : 0.3, 0.88, L.yOut + 0.3 - L.armY1, 0.02, 28).rotateX(HALF).translate(0, -L.armY1, 0);
    p.push(paint(tube, STEEL));
    // the screws into the panel's and the entry sheet's edges
    for (const s of [1, -1] as const) for (const [x, z] of [[back.x - 0.05, back.z0 + 0.3], [back.x - 0.05, back.z1 - 0.3], polarOf(H.hoodR + 0.05, a0 + 0.06), polarOf(H.hoodR + 0.05, bbEntryTail(H) - 0.06)]) p.push(paint(stub(0.1, 0.05, 'y', x, s * (L.armY1 + 0.015), z, s, 8), DARK));
    return p;
  }, metal(), 'steel');
  add(pitch, 'bb-turret-belt', `belt|${at}`, () => [slab(beltLoop([[0, 0, 0.48], [w.x, w.z, 0.6]], 0.09), 0.28, L.beltY, 0, 1)], solidMat('#1c1f24', 0.7, 0), 'belt');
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
    ...standoff(...tie, -yIn, yIn, 0.13),
    ...sideServo(L, pin, dir),
  ], mixMat(), 'alu');
  sidePinion(axle, L, pin, TILT_TH, SECTOR_N, HOOD_PIN_N, HOOD_PIN_R, () => -pitch.rotation.y, add);
}

/** THE DUMPER: its two legs and the bucket's two walls in pocketed aluminium, a bearing where the shaft turns and a
 *  screw at each bar's end. The sheet between them, the shaft and the swing are the plain one's. */
export function dressDumper(root: THREE.Object3D): void {
  const { side, yp, leg, half, pivot, base } = root.userData.plates as BbDumperPlates;
  const key = JSON.stringify([side, leg, yp, half, pivot, base].flat(2).map((v) => +v.toFixed(3)));
  const mesh = (name: string): THREE.Mesh => root.getObjectByName(`robot:dumper:${name}`) as THREE.Mesh;
  const h = Math.max(...leg.map((q) => q[1])) - 0.5;
  const w = Math.max(...leg.map((q) => q[0]));
  const legs = mesh('legs');
  legs.geometry = framePart(`kit:dumplegs|${key}`, () => {
    const P = pocket([[-w, 0], [w, 0], [0.5, h], [-0.5, h]], [0.34, 0.34, 0, 0.34], [[0, h, 0.62]]);
    return [
      bar(0.24, half * 2, 'y', pivot, 0, h + base, 16),
      ...[1, -1].flatMap((s) => [
        extrudeY(leg, 0.2, s * (half - 0.1), 0.03, area(P) > 0.4 ? [P.reverse()] : []).translate(pivot, 0, base),
        stub(0.4, 0.045, 'y', pivot, s * (half + 0.0225), h + base, s as 1 | -1, 18),
      ]),
    ];
  });
  const walls = mesh('walls');
  walls.geometry = framePart(`kit:dumpwalls|${key}`, () => {
    const len = Math.max(...side.map((q) => q[0]));
    const top = Math.max(...side.map((q) => q[1]));
    const o = shrink(side, 0.3);
    const cut = holes(strut(o, [0, 0.4], [len, (side[2][1] + side[3][1]) / 2 + 0.2], 0.62, len - 0.5, 1.5), 0.3);
    const at: P3[] = [[0, 0, 0.42], [len - 0.3, side[2][1] + 0.22, 0.12], [0.2, top - 0.32, 0.12]];
    return ([1, -1] as const).flatMap((s) => [
      extrudeY(filletPoly(side, 0.45, 5), 0.16, s * yp, 0.02, cut),
      ...at.map(([x, z, r]) => stub(r, 0.045, 'y', x, s * (yp + 0.1025), z, s, r > 0.2 ? 18 : 6)),
    ]);
  });
  walls.material = solidMat(ALU, 0.42, 0.45);
  walls.userData.printed = undefined;
  tag(walls, 'alu');
}

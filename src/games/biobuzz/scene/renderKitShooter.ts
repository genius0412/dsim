/**
 * THE HIGH HEADS: the aluminium every launcher but the dumper wears on High, Ultra and Extreme, over the plain head
 * `renderHeads.ts` builds. Ships in the kit chunk (`renderKit.ts` calls it last).
 *
 * "Like all of the pocketted aluminum plates that we had like the intake plate and stuff were pretty nice" (owner,
 * 2026-12-26). Panels are for the CHASSIS. A mechanism people look at shows how it is made.
 *
 * It is a picture and nothing else. The exit, the yaw, pitch and deflector nodes and every number in
 * `bbHead` are the sim's and stay where they are; what hangs on them is drawn here. The outlines (`headLay`,
 * `bbHeadPlate`, `bbHoodSheet`, `bbTiltPlate`, `bbUpright` ...) are Low's own; this file pockets them and adds the
 * bearings, the screws, the belts' pulleys and the turntable's brackets.
 *  · BACKSPIN: the wheel low in front on a shaft between two side plates. The element climbs behind it, up a guide that
 *    stands still and on under the hood: one curved sheet between two cheeks, concentric with the wheel, which slides
 *    on two pins a side in a slot in each plate.
 *  · FLAT: the same plates and wheel, the hood three counter rollers, their own shafts in the slot.
 *  · TOPSPIN: the wheel high at the back, over the element, its axle in a bearing in each of two plates
 *    that tilt between two that stand on the turntable. The element bends forward over a fixed printed
 *    guide in front, round about the same pivot, so the pinch is the same at every angle.
 *  · DEFLECTOR: two uprights and a plate on a hinge.
 *
 * ⚠️ NO SERVO, GEAR OR LINKAGE ON ANY HEAD (owner, 2026-12-26: "Your hood design with the servo is honestly ugly and
 * incorrect"). The slot says that a hood moves. The only motors are the flywheel's (`bbShooterMotors`).
 *
 * The axle frame: x forward, y left, z up, the origin on the hood's pivot, which is the flywheel's axle
 * on every head but topspin's. Angles are from +x toward +z, so a hood at elevation `p` stands `p`
 * further round than it is drawn at rest.
 */
import * as THREE from 'three';
import type { RobotSpec, SandboxShot } from '../../../types';
import { BB_DECK_Z, BB_FLYWHEEL_R, BB_HOOD_SIDE_CLEAR, BB_SIDE_PLATE_BOTTOM_Z, BB_TURRET_AXLE_Z, BB_TURRET_PLATE_TOP_Z, BB_TURRET_RING_H, bbHead, type BbHeadDims } from '../config';
import { turretRadius } from '../mounts';
import { bbBeltY, bbBore, bbDrawnHood, BB_GUIDE_GAP, bbGuide, bbHeadPlate, BB_HEAD_MOTOR_L, BB_HEAD_MOTOR_R, BB_HEAD_PLATE_T, BB_HOOD_SHEET, bbHoodCheek, bbHoodSheet, bbLeaf, bbShooterMotors, bbSlot, bbTable, headLay, type HeadLay, PULLEY_MOTOR, PULLEY_WHEEL } from './renderHeads';
import { ALU, type BbDumperPlates, cast, chamferBoxAt, extrudeY, filletPoly, framePart, kitMat, paint, plateExtrude, solidMat, tag } from './renderRobots';
import { rod, type ShotWheel } from './renderKit';
import { holes, shrink, strut } from './renderKitIntake';
import { brokenRing, turnedPart } from './renderKitShapes';
import { BB_BACK_WALL, BB_ENTRY_CUT, BB_TOP_MOTOR, BB_UPRIGHT, bbArmBack, bbArmOutline, bbBackWall, bbCounterRollers, bbDeflectorHinge, bbDeflectorRim, bbEntry, bbEntryTail, bbNose, bbRailLanes, bbRailOutline, bbTiltPlate, bbTiltTie, bbTopWheel, bbUpright, deflectorPlate } from './renderShotHeads';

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
const HALF = Math.PI / 2;

/** bare metal of several shades in one mesh */
export const metal = (): THREE.MeshStandardMaterial => kitMat('metal', { vertexColors: true, roughness: 0.34, metalness: 0.5 });
// ── the layout ───────────────────────────────────────────────────────────────────────────────

/** 3 mm plate, and a motor, as Low has them */
const PLATE_T = BB_HEAD_PLATE_T;
const MOTOR_R = BB_HEAD_MOTOR_R;

interface Lay extends HeadLay {
  H: BbHeadDims;
  /** the side plates' inner and outer faces, and the outer face of what swings between them */
  yIn: number;
  yOut: number;
  yHood: number;
  /** the feed guide's face behind the element */
  guide0: number;
  beltY: number;
  z0: number;
  /** how far in front of the feed's axis its slot in the turntable reaches */
  reach: number;
}

function layout(H: BbHeadDims, lay: HeadLay, shot: SandboxShot): Lay {
  const yIn = H.plateGap / 2;
  return {
    ...lay,
    H,
    yIn,
    yOut: yIn + PLATE_T,
    yHood: yIn - BB_HOOD_SIDE_CLEAR,
    guide0: H.hoodR + (shot === 'flat' ? 0.1 : BB_GUIDE_GAP),
    beltY: bbBeltY(H),
    z0: BB_SIDE_PLATE_BOTTOM_Z,
    // (topspin's guide stands right at the slot's edge)
    reach: H.elemR + (shot === 'topspin' ? 0.01 : 0.14),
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
const standoff = ([x, z]: P2, y: number, r = 0.1): Geo[] => [paint(bar(r, y * 2, 'y', x, 0, z, 12), STEEL), screw(x, z, y + PLATE_T, 1), screw(x, z, -y - PLATE_T, -1)];

/** THE FLYWHEEL MOTOR, face at `y`, its body toward -y: its yellow label, can and encoder cap, short enough to lie
 *  between the plates */
function motorBody(x: number, z: number, y: number): Geo[] {
  const L = Math.min(BB_HEAD_MOTOR_L, y * 2 - 0.1);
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
/** a flanged pulley on a shaft: the belt's seat, two flanges and a hub */
function pulley(x: number, z: number, y: number, r: number): Geo[] {
  return [
    ...([-1, 1] as const).map((s) => paint(rod(r + 0.1, 0.04, 'y', x, y + s * 0.14, z, 20), SILVER)),
    paint(stub(0.24, 0.06, 'y', x, y + 0.19, z, 1, 14), STEEL),
  ];
}

// ── the head ─────────────────────────────────────────────────────────────────────────────────

const f = (v: number): string => v.toFixed(3);
/** what `renderRobots.ts` built that this replaces. The nodes and `bb-turret-exit` stay. */
const PLAIN = /^bb-(defl-(rib|plate|pin)|turret-(ring|plate|side-plate|flywheel|brace|throat|motor|shaft|belt|hood|hood-cheek|hood-pin|hood-leaf|guide)|shot-(arm|guide|hub|link)|fixed-riser)$/;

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

  const travel = bbDrawnHood(spec);
  const motors = bbShooterMotors(spec);
  const L = layout(bbHead(which), headLay(bbHead(which), motors, shot, travel, turretRadius(spec)), shot);
  const at = `${which}|${f(L.disc)}|${shot}|${motors}|${f(travel.lo)}|${f(travel.hi)}`;
  const add: Add = (to, name, key, parts, mat, family, shadow = true) => {
    const mesh = new THREE.Mesh(framePart(`shooter:${key}`, parts), mat);
    mesh.name = name;
    // 3D printed parts, for whatever colours those
    if (mat === printed) mesh.userData.printed = true;
    to.add(shadow ? cast(mesh, family) : tag(mesh, family));
    return mesh;
  };

  if (!turreted) add(group, 'bb-fixed-riser', `stand|${at}`, () => standParts(L), metal(), 'alu').rotation.z = head.rotation.z;
  else {
    // the bearing's outer race, bolted to the deck, and the table's own standing a groove in from its edge
    const ring = [bbBore(which, turretRadius(spec)), turretRadius(spec)];
    add(group, 'bb-turret-ring', `ring|${ring.map(f).join()}`, () => [brokenRing(ring[0], ring[1], BB_TURRET_RING_H * 0.55, 0.04, 60), brokenRing(ring[0], ring[1] - 0.16, BB_TURRET_RING_H, 0.001, 60)], solidMat('#c3c9d0', 0.35, 0.65), 'alu');
  }
  if (shot === 'deflector') {
    dressDeflector(head, bbHead(which), `defl|${which}`, add);
    return [];
  }
  add(head, 'bb-turret-plate', `plate|${turreted ? 'turn' : 'fixed'}|${at}`, () => tableParts(L, turreted), metal(), 'alu');
  L.motors.forEach(([x, z], i) => shot !== 'topspin' && add(axle, 'bb-turret-motor', `motor|${i}|${at}`, () => motorBody(x, z, L.yIn), metal(), 'dark'));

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

/** THE TURNTABLE (`bbTable`, bolted to the bearing) or the fixed shooter's bench, and the four angle
 *  brackets the side plates stand in. Head frame. */
function tableParts(L: Lay, round: boolean): Geo[] {
  const { H } = L;
  const x0 = -(L.guide0 - H.axleX);
  const x1 = Math.min(L.reach, L.disc - 0.8);
  const hw = H.elemR + 0.12;
  const s = new THREE.Shape();
  const bolts: P2[] = [];
  const [b0, b1] = bench(L);
  const cx = (b0 + b1) / 2;
  const bx = (b1 - b0) / 2;
  const by = L.yOut + 0.55;
  if (round) {
    path(s, bbTable(H, L, 56), 0);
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
  const rim = round ? Math.sqrt(L.disc ** 2 - (L.yOut + 0.42) ** 2) : 99;
  const zb = BB_TURRET_RING_H;
  const zt = BB_TURRET_PLATE_TOP_Z - BB_DECK_Z;
  const p = [paint(noFloor(plateExtrude(s, zt - zb, 0.03, round ? 44 : 4)).translate(0, 0, zb), '#8b949f')];
  for (const [x, y] of bolts) p.push(paint(stub(0.11, 0.08, 'z', x, y, zt + 0.04, 1, 6), DARK));
  for (const sy of [1, -1] as const)
    // (their flanges stand on the round of the table)
    for (const X of [Math.max(L.foot[1] + 0.5 + H.axleX, 0.45 - rim), Math.min(L.foot[0] - 0.55 + H.axleX, rim - 0.45)]) {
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
const bench = (L: Lay): [number, number] => [L.foot[1] + L.H.axleX - 0.25, L.foot[0] + L.H.axleX + 0.25];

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
/** THE FLYWHEEL, on its own node so it can turn: rubber, or a wide taped drum between two flanges */
function flywheel(parent: THREE.Object3D, at: P2, w: number, drum: boolean, way: 1 | -1, add: Add, wheels: ShotWheel[], R = BB_FLYWHEEL_R): void {
  const node = new THREE.Group();
  node.name = 'bb-kit:wheel';
  node.position.set(at[0], 0, at[1]);
  parent.add(node);
  wheels.push({ node, way });
  const key = `${f(R)}|${f(w)}|${drum}`;
  add(node, 'bb-turret-flywheel', `tyre|${key}`, () => [drum ? knurl(R, w, 48, 0.035) : tyre(R, w)], solidMat(RUBBER, drum ? 0.85 : 0.7, 0), 'rubber');
  add(node, 'bb-turret-flywheel-hub', `hub|${key}`, () => {
    if (drum) return ([1, -1] as const).flatMap((s) => hub(R - 0.05, s * (w / 2 + 0.05), s));
    return [...hub(R * 0.72, w / 2 - 0.02, 1), ...hub(R * 0.72, -w / 2 + 0.02, -1)];
  }, metal(), 'steel');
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

/** an outline inset by `web`, and clear of the round bosses: what of a pocket is left inside it */
function inside(p: readonly P2[], out: readonly P2[], web: number, bosses: readonly P3[]): P2[] {
  let q: P2[] = [...p];
  out.forEach((a, i) => {
    const b = out[(i + 1) % out.length];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l < 1e-6) return;
    const n: P2 = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
    q = cut(q, n[0], n[1], n[0] * a[0] + n[1] * a[1] + web);
  });
  return q.length > 2 ? pocket(q, q.map(() => 0), bosses) : [];
}

/** THE SIDE PLATE OF A HEAD WHOSE WHEEL IS LOW IN FRONT: Low's outline and slot, and its weight taken out in two rings of
 *  pockets between spokes from the shaft, one inside the slot and one round it */
function wheelPlate(L: Lay, plain: boolean): THREE.Shape {
  const { slot, motors, z0 } = L;
  const out = bbHeadPlate(L, 24);
  const [near, far] = [slot.r - slot.w - 0.2, slot.r + slot.w + 0.2];
  const bosses: P3[] = [[0, 0, 0.74], ...motors.map((q): P3 => [q[0], q[1], MOTOR_R + 0.12])];
  const spokes = (a0: number, a1: number, step: number): number[] => {
    const n = Math.max(1, Math.round((a1 - a0) / step));
    return Array.from({ length: n + 1 }, (_, i) => a0 + ((a1 - a0) * i) / n);
  };
  // an inner ring as deep as the slot's arc is split once more half way out
  const mid = near > 2.8 ? near * 0.56 : 0;
  const rings: [number, number][] = mid ? [[0.9, mid], [mid + 0.15, near]] : [[0.9, near]];
  const p = rings.flatMap(([a, b]) => fan(a, b, spokes(slot.a0 - 0.06, Math.PI * 1.36, mid ? 0.36 : 0.44), 0.15));
  const deep = Math.min(...motors.map((q) => Math.hypot(...q))) - MOTOR_R - 0.1;
  if (deep - far > 0.4) p.push(...fan(far, deep + 0.3, spokes(slot.a0 + 0.1, Math.PI + Math.asin((-z0 - 0.2) / far), 0.36), 0.15));
  return plateShape(out, p.map((q) => inside(q, out, 0.17, bosses)), [
    path(new THREE.Path(), bbSlot(slot, 14, 6), 0, true),
    // the plain plate is open behind each motor, which shows its cap
    ...(plain ? motors.map((q) => ngon(q[0], q[1], 0.5, 18)) : []),
  ], 0.12);
}

/** THE HEADS WHOSE WHEEL IS LOW IN FRONT: backspin (the standard one) and no spin */
function dressWheelHead(axle: THREE.Object3D, pitch: THREE.Object3D, L: Lay, at: string, shot: 'backspin' | 'flat', add: Add, printed: THREE.Material, wheels: ShotWheel[]): void {
  const { H, motors, yIn, yOut, slot } = L;
  for (const s of [1, -1] as const) add(axle, 'bb-turret-side-plate', `side|${s}|${at}`, () => [slab(wheelPlate(L, s < 0), PLATE_T, 0)], solidMat(PLATE, 0.32, 0.5), 'alu').position.y = s * (yIn + PLATE_T / 2);

  flywheel(axle, [0, 0], shot === 'flat' ? H.elemR * 1.4 : H.elemR, shot === 'flat', 1, add, wheels);
  add(axle, 'bb-turret-shaft', `metal|${at}`, () => {
    const yb = L.beltY;
    return [
      paint(rod(0.16, yb + yOut + 0.42, 'y', 0, (yb - yOut + 0.12) / 2, 0, 12), STEEL),
      ...bearing(0, 0, yOut, 1, 0.42, 0.2),
      ...bearing(0, 0, -yOut, -1, 0.42, 0.2),
      ...pulley(0, 0, yb, PULLEY_WHEEL),
      ...L.ties.flatMap((q) => standoff(q, yIn)),
      ...motors.flatMap(([x, z]) => [
        ...pulley(x, z, yb, PULLEY_MOTOR),
        ...Array.from({ length: 4 }, (_, i) => screw(x + Math.cos((i + 0.5) * HALF) * 0.6, z + Math.sin((i + 0.5) * HALF) * 0.6, yOut, 1, 0.08)),
      ]),
    ];
  }, metal(), 'steel');
  add(axle, 'bb-turret-belt', `belt|${at}`, () => [slab(beltLoop([[0, 0, PULLEY_WHEEL], ...motors.map((q): P3 => [q[0], q[1], PULLEY_MOTOR])], 0.09), 0.24, L.beltY, 0, 1)], solidMat('#1c1f24', 0.7, 0), 'belt');

  if (shot === 'flat') {
    dressNoSpin(axle, pitch, L, at, add, printed, wheels);
    return;
  }
  add(axle, 'bb-turret-guide', `guide|${at}`, () => [
    across(bbGuide(H, 14), H.elemR * 2 - 0.04),
    // the screws in its foot
    ...[-0.6, 0.6].map((y) => stub(0.08, 0.05, 'z', -L.guide0 - 0.27, y * H.elemR, L.z0 + 0.145, 1, 6)),
  ], printed, 'nylon');
  // THE HOOD: the sheet, a cheek either side of the element, and a roller on each pin, in the plate's slot
  add(pitch, 'bb-turret-hood', `hood|${at}`, () => [across(bbHoodSheet(H, 14), H.elemR * 2)], printed, 'nylon');
  add(pitch, 'bb-turret-hood-cheek', `cheek|${at}`, () => ([1, -1] as const).map((s) => slab(path(new THREE.Shape(), bbHoodCheek(H, L, 8)), L.yHood - H.elemR, (s * (L.yHood + H.elemR)) / 2, 0)), printed, 'nylon');
  if (pitch.userData.leaf) add(pitch.userData.leaf, 'bb-turret-hood-leaf', `leaf|${at}`, () => [across(bbLeaf(H, 14), L.yHood * 2)], printed, 'nylon');
  add(pitch, 'bb-turret-hood-pin', `pin|${at}`, () => L.pins.flatMap((th) => ([1, -1] as const).flatMap((s) => {
    const [x, z] = polarOf(slot.r, th);
    return [
      paint(bar(slot.w - 0.035, yOut + 0.03 - L.yHood, 'y', x, (s * (yOut + 0.03 + L.yHood)) / 2, z, 14), STEEL),
      paint(stub(0.21, 0.04, 'y', x, s * (yOut + 0.05), z, s, 14), STEEL),
      screw(x, z, s * (yOut + 0.05), s, 0.09),
    ];
  })), metal(), 'steel');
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
/**
 * THE DEFLECTOR: Low's table, rim, uprights and plate, the table holed and the uprights pocketed, a bearing on each
 * hinge pin. ⚠️ NOTHING ON IT IS POWERED (owner, 2026-12-25) and nothing is on the plate's back.
 */
function dressDeflector(head: THREE.Object3D, H: BbHeadDims, at: string, add: Add): void {
  const R = H.elemR;
  const z0 = BB_TURRET_PLATE_TOP_Z - BB_DECK_Z;
  const h = bbDeflectorHinge(H);
  const [x, z]: P2 = [h.x + H.axleX, h.z + BB_TURRET_AXLE_Z - BB_DECK_Z];
  const y = R + BB_UPRIGHT.off;
  add(head, 'bb-turret-plate', `table|${at}`, () => {
    const r = R + 1.55;
    const s = new THREE.Shape();
    s.absarc(0, 0, r, 0, Math.PI * 2, false);
    s.holes.push(ngon(0, 0, bbDeflectorRim(H).r, 32));
    const p: Geo[] = [];
    for (let i = 0; i < 8; i++) {
      const q = polarOf(r - 0.42, ((i + 0.5) * Math.PI) / 4);
      // (the uprights stand between them)
      if (Math.abs(q[1]) < R + 0.6 && Math.abs(q[0]) > R) s.holes.push(ngon(q[0], q[1], 0.24, 12));
      p.push(paint(stub(0.1, 0.07, 'z', ...polarOf(r - 0.2, (i * Math.PI) / 4), z0 + 0.035, 1, 6), DARK));
    }
    return [paint(plateExtrude(s, 0.25, 0.03, 12).translate(0, 0, z0 - 0.25), '#8b949f'), ...p];
  }, metal(), 'alu');
  add(head, 'bb-defl-rib', `rib|${at}`, () => {
    const o = bbUpright(H, z0, 24);
    const k = R / 1.4;
    const legs = inside([[-2.05 * k, z0 + 0.1], [0.35 * k, z0 + 0.1], [x + 0.1, z], [x - 0.1, z]], o, 0.24, [[x, z, 0.5]]);
    // a web across it, so it is a truss and not a frame
    const w = z0 + (z - z0) * 0.42;
    const rib = plateShape(o, [cut(legs, 0, -1, -(w - 0.08)), cut(legs, 0, 1, w + 0.08)],
      // the slot the plate's pin slides in, square to the plate
      [path(new THREE.Path(), hull([-0.1, 0.12].map((d) => [x - d * 0.95, z + d * 0.3, 0.135] as const), 16), 0, true)], 0.14);
    return ([1, -1] as const).flatMap((s) => [
      paint(slab(rib, BB_UPRIGHT.t, s * (y + BB_UPRIGHT.t / 2), 0.015, 2), PLATE),
      paint(chamferBoxAt(1.7 * k, 0.34, 0.1, -0.85 * k, s * (y + BB_UPRIGHT.t + 0.17), z0 + 0.05, 0.02), SILVER),
      ...[-1.45, -0.25].map((q) => paint(stub(0.09, 0.07, 'z', q * k, s * (y + BB_UPRIGHT.t + 0.18), z0 + 0.135, 1, 6), DARK)),
    ]);
  }, metal(), 'alu');
  const node = head.getObjectByName('bb-deflector')!;
  add(node, 'bb-defl-plate', `plate|${at}`, () => deflectorPlate(H, 0.02), solidMat(PLATE, 0.32, 0.5), 'alu');
  add(node, 'bb-defl-pin', `pins|${at}`, () => ([1, -1] as const).flatMap((s) => [
    paint(rod(0.12, BB_UPRIGHT.t + 0.23, 'y', 0, s * (y + BB_UPRIGHT.t / 2 - 0.055), 0, 14), STEEL),
    ...bearing(0, 0, s * (y + BB_UPRIGHT.t), s, 0.26, 0.1),
  ]), metal(), 'steel');
}

/**
 * THE NO SPIN HOOD: the plain head's three counter rollers, their shafts and their belts (`renderShotHeads.ts`),
 * which stay, on two links, each shaft in a bearing in either side plate's slot. Behind them two rails stand on the
 * turntable and carry the element from the feed round to the rollers, which pass them.
 */
function dressNoSpin(axle: THREE.Object3D, pitch: THREE.Object3D, L: Lay, at: string, add: Add, printed: THREE.Material, wheels: ShotWheel[]): void {
  const { H, z0 } = L;
  const roll = bbCounterRollers(H);
  for (const node of pitch.children) if (node.name === 'bb-shot-roller') wheels.push({ node, way: -1 });
  const lane = bbRailLanes(H);
  add(axle, 'bb-turret-guide', `rail|${at}`, () => {
    const o = bbRailOutline(H, 8);
    const x = o[0][0] - 0.12;
    return [
      ...([1, -1] as const).flatMap((s) => [
        across(o, lane.out - lane.in).translate(0, (s * (lane.in + lane.out)) / 2, 0),
        stub(0.08, 0.05, 'z', x - 0.16, s * lane.in, z0 + 0.145, 1, 6),
      ]),
      chamferBoxAt(0.3, lane.out * 2, 0.12, x - 0.15, 0, z0 + 0.06, 0.02),
    ];
  }, printed, 'nylon');
  add(pitch, 'bb-turret-hood-cheek', `cheek|${at}`, () => {
    const ends = roll.at.map((th) => polarOf(roll.R, th));
    const s = path(new THREE.Shape(), hull(ends.map(([x, z]): P3 => [x, z, roll.r + 0.02])), 0);
    return ([1, -1] as const).flatMap((k) => [
      paint(slab(s, L.yHood - H.elemR, (k * (L.yHood + H.elemR)) / 2, 0), SILVER),
      // a bearing on each shaft, in the slot
      ...ends.map(([x, z]) => paint(rod(L.slot.w - 0.03, PLATE_T + 0.07, 'y', x, k * (L.yIn + PLATE_T / 2), z, 14), '#dfe3e7')),
    ]);
  }, metal(), 'alu');
}

/** TOPSPIN: two plates standing on the turntable, and between them a printed guide the element climbs and
 *  bends forward over (`bbNose`). Two more plates tilt about the middle of that bend and carry the wheel,
 *  its axle in a bearing in each, so the element is pinched between the wheel and the guide at every
 *  angle. The motor is on the pivot, inside the guide, so its belt keeps its length. */
function dressTopspin(axle: THREE.Object3D, pitch: THREE.Object3D, L: Lay, at: string, add: Add, printed: THREE.Material, wheels: ShotWheel[]): void {
  const { H, z0, yIn, yOut, yHood } = L;
  const w = bbTopWheel(H);
  const two = L.motors.length > 1;
  const plate = path(new THREE.Shape(), bbTiltPlate(H, L.foot, two), 0, false, 5);
  const edge = plate.getPoints(1).slice(0, -1).map((q): P2 => [q.x, q.y]);
  const tall = Math.hypot(w.x, w.z) - 0.8;
  const th = Array.from({ length: 5 }, (_, i) => ((128 + i * 24) * Math.PI) / 180);
  // ⚠️ a few small windows and no truss: its plates are what makes a head this tall read as one box and not a boom
  const pockets = fan(tall * 0.7, tall * 0.87, th, 0.7);
  for (const s of [1, -1] as const) {
    const holes = pockets.map((q) => inside(q, edge, 0.23, [])).filter((q) => area(q) > 0.2);
    add(axle, 'bb-turret-side-plate', `side|${s}|${at}`, () => [slab(plateShape(edge, holes, s < 0 && two ? [ngon(...BB_TOP_MOTOR, 0.42, 18)] : [], 0.14), PLATE_T, 0)], solidMat(PLATE, 0.32, 0.5), 'alu').position.y = s * (yIn + PLATE_T / 2);
  }
  // THE TILTING BOX: a cheek either side of the element from the guide to the wheel, the sheet that turns it
  // in under the wheel, and a panel across behind the wheel
  const back = bbArmBack(H);
  const cheek = (): THREE.Shape => plateShape(bbArmOutline(H), [
    pocket([[0.62, 1.55], [0.42, w.z - 1.55], [-0.36, w.z - 1.55], [-0.5, 1.55]], [0, 0, 0, 0], []),
    pocket([[-0.8, 1.6], [-0.68, w.z - 1.55], [-1.6, w.z - 1.1], [-1.6, 1.9]], [0, 0, 0, 0], []),
  ], [], 0.26);
  add(pitch, 'bb-shot-arm', `arm|${at}`, () => [
    ...([1, -1] as const).map((s) => paint(slab(cheek(), yHood - H.elemR, (s * (yHood + H.elemR)) / 2, 0), SILVER)),
    paint(chamferBoxAt(0.1, H.elemR * 2, back.z1 - back.z0, back.x - 0.05, 0, (back.z0 + back.z1) / 2, 0.02), SILVER),
  ], metal(), 'alu');
  add(axle, 'bb-shot-guide', `nose|${at}`, () => [across(bbNose(H, 20), H.elemR * 2 - 0.02)], printed, 'nylon');
  // behind the feed: a wall under the wheel's sweep with an upright either side of the tyre, on a bar that
  // ties the two fixed plates together. The entry sheet slides over the uprights.
  add(axle, 'bb-turret-throat', `wall|${at}`, () => {
    const [a, b] = [BB_BACK_WALL.in * H.elemR, H.elemR - 0.02];
    return [
      across(bbBackWall(H, null, 0), a * 2),
      ...[1, -1].map((s) => across(bbBackWall(H, BB_BACK_WALL.horn, 12), b - a).translate(0, (s * (a + b)) / 2, 0)),
      noFloor(chamferBoxAt(0.4, yIn * 2, 0.13, -L.guide0 - 0.3, 0, z0 + 0.065, 0.02)),
    ];
  }, printed, 'nylon');
  const { a0, cut: open } = bbEntry(H);
  const strip = (from: number, to: number, y0: number, y1: number): Geo => {
    const at = (r: number): P2[] => Array.from({ length: 9 }, (_, i): P2 => polarOf(r, from + ((to - from) * i) / 8));
    return across([...at(H.hoodR + BB_HOOD_SHEET), ...at(H.hoodR).reverse()], y1 - y0).translate(0, (y0 + y1) / 2, 0);
  };
  const half = BB_ENTRY_CUT * H.elemR;
  add(pitch, 'bb-turret-hood', `entry|${at}`, () => [strip(a0, open, -H.elemR, H.elemR), strip(open, bbEntryTail(H), half, H.elemR), strip(open, bbEntryTail(H), -H.elemR, -half)], solidMat(SILVER, 0.34, 0.5), 'alu');
  flywheel(pitch, [w.x, w.z], H.elemR, false, -1, add, wheels);

  add(pitch, 'bb-turret-motor', `pivot|${at}`, () => motorBody(0, 0, H.elemR), metal(), 'dark');
  if (two) {
    // the second, low in front of the pivot under every shot, on a short belt of its own to the first one's shaft
    const [x, z] = BB_TOP_MOTOR;
    const y2 = -L.beltY;
    add(axle, 'bb-turret-motor', `front|${at}`, () => motorBody(x, z, yIn), metal(), 'dark');
    add(axle, 'bb-shot-link', `link|${at}`, () => [
      paint(slab(beltLoop([[0, 0, 0.34], [x, z, 0.34]], 0.07), 0.16, y2, 0, 1), '#1c1f24'),
      ...[[0, 0], [x, z]].flatMap(([a, b]) => ([-1, 1] as const).map((s) => paint(rod(0.43, 0.03, 'y', a, y2 + s * 0.1, b, 18), SILVER))),
      paint(stub(0.12, 0.4, 'y', x, y2 + 0.06, z, -1, 10), STEEL),
      ...[0, 1, 2, 3].map((i) => screw(x + Math.cos((i + 0.5) * HALF) * 0.58, z + Math.sin((i + 0.5) * HALF) * 0.58, yOut, 1, 0.08)),
    ], metal(), 'belt');
  }
  add(pitch, 'bb-shot-hub', `shotMetal|${at}`, () => {
    const yb = L.beltY;
    const p: Geo[] = [
      paint(rod(0.16, yb + 0.3 + yHood + 0.1, 'y', w.x, (yb + 0.3 - yHood - 0.1) / 2, w.z, 12), STEEL),
      ...bearing(w.x, w.z, yHood, 1, 0.4, 0.2),
      ...bearing(w.x, w.z, -yHood, -1, 0.4, 0.2),
      ...pulley(0, 0, yb, 0.45),
      ...pulley(w.x, w.z, yb, PULLEY_WHEEL),
      // the pivot: a trunnion on each cheek, out through the fixed plate's bearing
      ...([1, -1] as const).map((s) => paint(rod(0.4, yOut + 0.13 - yHood, 'y', 0, (s * (yOut + 0.13 + yHood)) / 2, 0, 20), STEEL)),
    ];
    // the screws into the panel's and the entry sheet's edges
    for (const s of [1, -1] as const) for (const [x, z] of [[back.x - 0.05, back.z0 + 0.3], [back.x - 0.05, back.z1 - 0.3], polarOf(H.hoodR + 0.05, a0 + 0.06), polarOf(H.hoodR + 0.05, bbEntryTail(H) - 0.06)]) p.push(paint(stub(0.1, 0.04, 'y', x, s * (yHood + 0.02), z, s, 8), DARK));
    return p;
  }, metal(), 'steel');
  add(pitch, 'bb-turret-belt', `belt|${at}`, () => [slab(beltLoop([[0, 0, 0.45], [w.x, w.z, PULLEY_WHEEL]], 0.09), 0.24, L.beltY, 0, 1)], solidMat('#1c1f24', 0.7, 0), 'belt');
  // the pivot's bearings, and the rod between the fixed plates
  add(axle, 'bb-turret-shaft', `yoke|${at}`, () => [...bearing(0, 0, yOut, 1, 0.68, 0.4), ...bearing(0, 0, -yOut, -1, 0.68, 0.4), ...standoff(bbTiltTie(L.foot[0], two), yIn)], metal(), 'steel');
}

/** THE DUMPER: its two legs and the bucket's two walls in pocketed aluminium, a bearing where the shaft turns and a
 *  screw at each bar's end. The sheet between them, the shaft and the swing are the plain one's. */
export function dressDumper(root: THREE.Object3D): void {
  const { side, yp, leg, half, pivot, base } = root.userData.plates as BbDumperPlates;
  const key = JSON.stringify([side, leg, yp, half, pivot, base].flat(2).map((v) => +v.toFixed(3)));
  const mesh = (name: string): THREE.Mesh => root.getObjectByName(`robot:dumper:${name}`) as THREE.Mesh;
  const h = Math.max(...leg.map((q) => q[1])) - 0.5;
  const legs = mesh('legs');
  legs.geometry = framePart(`kit:dumplegs|${key}`, () => {
    const P = pocket([[-1.5, 0], [1.5, 0], [0.5, h], [-0.5, h]], [0.34, 0.34, 0, 0.34], [[0, h, 0.62]]);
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

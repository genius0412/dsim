/**
 * WHAT A FLAT, A TOPSPIN OR A DEFLECTOR HEAD ADDS (`spec.sandbox.shot`); High dresses it (`renderKitShooter.ts`). A lazy chunk: only the
 * sandbox has these. `renderHeads.ts` calls it through `shotHeads()` (`renderLate.ts`), which this registers at
 * the bottom.
 */
import * as THREE from 'three';
import { BB_DECK_Z, BB_FLYWHEEL_R, BB_HOOD_SIDE_CLEAR, BB_SIDE_PLATE_BOTTOM_Z, BB_TOP_ENTRY, BB_TOP_RISE, BB_TURRET_AXLE_Z, BB_TURRET_PLATE_TOP_Z, bbTopTurn, type BbHeadDims } from '../config';
import { BB_ARM_BOSS, crossBar, darkMat, type HeadLay, type HeadPart, type HeadPt, plateMat, polyPlate, ring as disc } from './renderHeads';
import { hull } from './renderIntakeLay';
import { ALU_DK, type BbWheelDetail, bbPrinted, chamferBoxAt, edgeFor, plateExtrude, roundSeg, solidMat } from './renderRobots';
import { registerShots } from './renderLate';

// ── NO SPIN ──────────────────────────────────────────────────────────────────────────────────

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
/** one roller's sleeves `[from, to]` across the head; the belt round the three is past the first one's end */
export const bbSleeves = (H: BbHeadDims, end: number): [number, number][] => {
  const l = bbRailLanes(H);
  return [[0.24 - end, -l.side], [-l.mid, l.mid], [l.side, end]];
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
/** WHAT STANDS STILL BEHIND A NO SPIN FEED: two rails between the rollers' sleeves, on one foot */
function rails(axle: THREE.Group, H: BbHeadDims, part: HeadPart, detail: BbWheelDetail, print: string): void {
  const { in: a, out: b } = bbRailLanes(H);
  const o = bbRailOutline(H, detail === 'low' ? 2 : 5);
  const z0 = BB_SIDE_PLATE_BOTTOM_Z;
  bbPrinted(part(axle, 'bb-turret-guide', solidMat(print), 'nylon', () => [
    ...([1, -1] as const).map((s) => polyPlate([...o].reverse(), b - a, s > 0 ? b : -a)),
    polyPlate([[o[0][0] - 0.42, z0], [o[0][0] - 0.12, z0], [o[0][0] - 0.12, z0 + 0.12], [o[0][0] - 0.42, z0 + 0.12]], b * 2, b),
  ]), print, 'bb-turret-guide');
}
/** the counter rollers' own colour: soft green urethane, on nothing else on the robot */
export const BB_ROLLER_COLOR = '#4fae78';
/** their pulleys, and the one on the wheel's shaft that turns them */
const ROLLER_PULLEY = 0.22;
const ROLLER_DRIVE = 0.5;
/** one of a no spin head's arms shares the room between the element and the plate with the drive belt: that arm's outer face */
export const bbDriveArm = (H: BbHeadDims): number => H.elemR + (H.plateGap / 2 - BB_HOOD_SIDE_CLEAR - H.elemR) / 2;
/** ONE OF THE TWO ARMS the rollers swing on, CCW: from the wheel's shaft out round the three */
export const bbRollerArm = (H: BbHeadDims, n: number): HeadPt[] => {
  const { r, R, at } = bbCounterRollers(H);
  return hull([...disc(0, 0, BB_ARM_BOSS, n), ...at.flatMap((th) => disc(R * Math.cos(th), R * Math.sin(th), r + 0.02, n))]);
};
/**
 * THE CARRIAGE, WHICH IS WHAT TELLS A NO SPIN SHOOTER FROM A BACKSPIN ONE: three rollers in a colour of their own
 * between two arms that swing on the wheel's shaft, all of it inside the side plates. A belt runs round the three at one
 * end of them, and a thin crossed one beside that arm drives them from the wheel's shaft, so their faces run the way the
 * element goes; it swings about that shaft, so the belt keeps its length.
 */
function carriage(pitch: THREE.Group, H: BbHeadDims, part: HeadPart, detail: BbWheelDetail): void {
  const { r, R, at } = bbCounterRollers(H);
  const [n, m] = [roundSeg(detail, 6, 18), roundSeg(detail, 5, 18)];
  const pos = at.map((th): HeadPt => [R * Math.cos(th), R * Math.sin(th)]);
  pos.forEach(([x, z], i) => {
    // (High's turn, `shotWheels`: three ribs along each say so. One faces the wheel at rest)
    const roller = part(pitch, 'bb-shot-roller', solidMat(BB_ROLLER_COLOR, 0.7, 0), 'rubber', () => bbSleeves(H, H.elemR).flatMap(([a, b]) => (detail === 'low' ? [crossBar(r, a, b, 0, 0, n)] : [
      crossBar(r - 0.02, a, b, 0, 0, 18),
      ...[0, 1, 2].map((k) => new THREE.BoxGeometry(0.1, b - a, 0.07).translate(0.065 - r, (a + b) / 2, 0).rotateY((k * 2 * Math.PI) / 3 - at[i])),
    ])), `${i}`);
    roller.position.set(x, 0, z);
  });
  const out = H.plateGap / 2 - BB_HOOD_SIDE_CLEAR;
  const inner = bbDriveArm(H);
  part(pitch, 'bb-shot-axles', plateMat(), 'steel', () => pos.map(([x, z]) => crossBar(BB_ROLLER_SHAFT, -H.elemR, H.elemR, x, z, 4)));
  part(pitch, 'bb-shot-belt', solidMat('#14171b', 0.7, 0), 'belt', () => {
    const band = (P: readonly HeadPt[], a: number, b: number): THREE.BufferGeometry => polyPlate(P, b - a, -a);
    const [u, mid] = [at[1], pos[1]];
    const s = (ROLLER_DRIVE + ROLLER_PULLEY) / R;
    return [
      band(hull(pos.flatMap(([x, z]) => disc(x, z, ROLLER_PULLEY, m))), H.elemR - 0.2, H.elemR - 0.04),
      // the crossed belt: each strand leaves one pulley on its inside of the other
      ...[1, -1].map((q) => {
        const c = q * Math.sqrt(1 - s * s);
        const N: HeadPt = [s * Math.cos(u) - c * Math.sin(u), s * Math.sin(u) + c * Math.cos(u)];
        const [a, b]: HeadPt[] = [[ROLLER_DRIVE * N[0], ROLLER_DRIVE * N[1]], [mid[0] - ROLLER_PULLEY * N[0], mid[1] - ROLLER_PULLEY * N[1]]];
        const e = 0.05;
        return band(hull([[a[0] + e * N[0], a[1] + e * N[1]], [a[0] - e * N[0], a[1] - e * N[1]], [b[0] + e * N[0], b[1] + e * N[1]], [b[0] - e * N[0], b[1] - e * N[1]]]), inner, out);
      }),
      crossBar(ROLLER_PULLEY + 0.03, -out, -inner, ...mid, m),
    ];
  });
  part(pitch, 'bb-turret-hood-cheek', plateMat(), 'alu', () => [polyPlate(bbRollerArm(H, n), out - H.elemR, out), polyPlate(bbRollerArm(H, n), inner - H.elemR, -H.elemR)]);
}

// ── TOPSPIN ──────────────────────────────────────────────────────────────────────────────────

/**
 * THE WHEEL IS OVER THE ELEMENT AND STANDS STILL, on the same two plates and drive as every other head's (Polaris 2026,
 * Talos 25070). What an element is pressed against is two parts: a fixed RAMP up the middle, from the turntable forward
 * and round under the wheel, and a SHOE, two rails either side of it on two arms that swing on the wheel's shaft. Only
 * the shoe moves, so the squeeze is the same at every angle and the shot leaves along its end.
 * Angles here are from straight under the wheel, forward and up: a shot at elevation `p` leaves at `p`.
 */
const under = (r: number, a: number): HeadPt => [r * Math.sin(a), -r * Math.cos(a)];
const sweep = (r: number, a: number, b: number, n: number): HeadPt[] => Array.from({ length: n + 1 }, (_, i) => under(r, a + ((b - a) * i) / n));
const D = Math.PI / 180;
/** how far round the ramp goes, half its width and its depth */
export const BB_RAMP = { top: 61 * D, half: 0.42, t: 0.17 } as const;
/** the shoe's rails: their inner and outer edges across the head, how far back from its end they reach and their depth
 *  there and at the end; the end runs on along the shot */
export const BB_SHOE = { in: 0.55, out: 0.95, back: 18.5 * D, tail: 0.14, t: 0.32, lip: 0.35 } as const;
/** THE RAMP from the side, CCW, wheel frame: up the front of the feed, over a corner, and round under the wheel */
export function bbRamp(H: BbHeadDims, lay: HeadLay, n: number): HeadPt[] {
  const turn = bbTopTurn(H);
  const [cx, cz, r] = [turn - lay.ax, lay.z0 + BB_TOP_RISE, turn - H.elemR];
  const corner = Array.from({ length: 4 }, (_, i): HeadPt => under(-r, BB_TOP_ENTRY + ((Math.PI / 2 - BB_TOP_ENTRY) * i) / 3)).map(([x, z]): HeadPt => [cx + x, cz + z]);
  // its back is the same round, down to the turntable
  const R = H.hoodR + BB_RAMP.t;
  const low = Math.acos(Math.min(1, -(lay.z0 + 0.12) / R));
  const foot = under(R, low);
  return [[cx - r, lay.z0], [foot[0] + 0.5, lay.z0], [foot[0] + 0.5, lay.z0 + 0.12], ...sweep(R, low, BB_RAMP.top, n), ...sweep(H.hoodR, BB_RAMP.top, BB_TOP_ENTRY, n), ...corner];
}
/** the wall behind the feed, up to the wheel */
export function bbRampWall(H: BbHeadDims, lay: HeadLay): HeadPt[] {
  const x = -lay.ax - H.elemR - 0.1;
  const top = -BB_FLYWHEEL_R - 0.12;
  return [[x, lay.z0], [x, top], [x - 0.13, top], [x - 0.13, lay.z0]];
}
/** ONE OF THE SHOE'S RAILS from the side at rest, CCW: an element lies on the pair's inner edges */
export function bbShoeRail(H: BbHeadDims, n: number): HeadPt[] {
  const r = H.pathR + Math.sqrt(H.elemR ** 2 - BB_SHOE.in ** 2);
  const { back, tail, t, lip } = BB_SHOE;
  const outer = Array.from({ length: n + 1 }, (_, i) => under(r + tail + (t - tail) * Math.min(1, (1.3 * i) / n), -back + (back * i) / n));
  return [...outer, [lip, -r - t], [lip, -r], ...sweep(r, 0, -back, n)];
}
/** how far out its bridge is, under the ramp's end: the plate across the head that the rails stand on */
export const bbShoeOut = (H: BbHeadDims): number => H.pathR + Math.sqrt(H.elemR ** 2 - BB_SHOE.in ** 2) + BB_SHOE.t;
/** ONE OF ITS ARMS at rest, CCW: from the wheel's shaft down to the bridge */
export function bbShoeArm(H: BbHeadDims, n: number): HeadPt[] {
  const z = -bbShoeOut(H) - 0.07;
  return hull([...disc(0, 0, BB_ARM_BOSS, n), ...disc(BB_SHOE.lip - 0.15, z + 0.15, 0.15, n), ...disc(-0.1, z + 0.15, 0.15, n)]);
}
const bridge = (H: BbHeadDims): HeadPt[] => {
  const z = -bbShoeOut(H);
  return [[-0.2, z - 0.07], [BB_SHOE.lip, z - 0.07], [BB_SHOE.lip, z], [-0.2, z]];
};
function ramp(axle: THREE.Group, H: BbHeadDims, part: HeadPart, detail: BbWheelDetail, lay: HeadLay, print: string): void {
  bbPrinted(part(axle, 'bb-turret-guide', solidMat(print), 'nylon', () => [
    polyPlate(bbRamp(H, lay, detail === 'low' ? 9 : 14), BB_RAMP.half * 2, BB_RAMP.half),
    polyPlate([...bbRampWall(H, lay)].reverse(), H.elemR * 2, H.elemR),
  ]), print, 'bb-turret-guide');
}
function shoe(pitch: THREE.Group, H: BbHeadDims, part: HeadPart, detail: BbWheelDetail, print: string): void {
  const out = H.plateGap / 2 - BB_HOOD_SIDE_CLEAR;
  const { in: a, out: b } = BB_SHOE;
  bbPrinted(part(pitch, 'bb-turret-hood', solidMat(print), 'nylon', () => [
    ...[b, -a].map((y) => polyPlate(bbShoeRail(H, detail === 'low' ? 8 : 10), b - a, y)),
    polyPlate(bridge(H), out * 2, out),
  ]), print, 'bb-turret-hood');
  bbPrinted(part(pitch, 'bb-turret-hood-cheek', solidMat(print), 'nylon', () => [out, -H.elemR].map((y) => polyPlate(bbShoeArm(H, roundSeg(detail, 6, 16)), out - H.elemR, y))), print, 'bb-turret-hood-cheek');
}

// ── THE DEFLECTOR ────────────────────────────────────────────────────────────────────────────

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
/** the rim round the hole an element comes up through, and how high it stands */
export const bbDeflectorRim = (H: BbHeadDims): { r: number; h: number } => ({ r: H.elemR + 0.07, h: 0.6 });

/** the thickness of a deflector's upright, and its inner face off the middle past the element */
export const BB_UPRIGHT = { t: 0.16, off: 0.16 } as const;
/** ONE OF ITS TWO UPRIGHTS, head frame, CCW: a foot on the table, straight up to a round boss at the hinge */
export function bbUpright(H: BbHeadDims, z0: number, n: number): HeadPt[] {
  const k = H.elemR / 1.4;
  const h = bbDeflectorHinge(H);
  return hull([[-2.05 * k, z0], [0.35 * k, z0], [0.35 * k, z0 + 0.35], [-2.05 * k, z0 + 0.35], ...disc(h.x + H.axleX, h.z + BB_TURRET_AXLE_Z - BB_DECK_Z, 0.42, n)]);
}
/** ITS PLATE, built flat along +x with its face at local z 0.08: one sheet, its long edges turned down either side of the
 *  element, which is what holds the element on it and what the hinge pins go into */
export function deflectorPlate(H: BbHeadDims, c: number): THREE.BufferGeometry[] {
  const k = H.elemR / 1.4;
  const [a, b] = [BB_DEFL_FACE[0] * k, BB_DEFL_FACE[1] * k];
  const edge: HeadPt[] = [[a, 0.2], [a, 0.08], [a + 0.45, -0.26], [b - 0.45, -0.26], [b, 0.08], [b, 0.2]];
  return [
    chamferBoxAt(b - a, H.elemR * 2 - 0.16, 0.12, (a + b) / 2, 0, 0.14, c),
    ...[1, -1].map((s) => polyPlate(edge, 0.08, s * (H.elemR - 0.04) + 0.04)),
  ];
}
/**
 * THE DEFLECTOR HEAD: a table on the bearing, a rim round the feed, two uprights and one flat plate on a hinge pin a side.
 * ⚠️ NOTHING ON IT IS POWERED (owner, 2026-12-25): the wheel, its two motors and what tilts the plate are under the top
 * panel, so none of them is drawn.
 */
function deflector(head: THREE.Group, pitch: THREE.Group, H: BbHeadDims, part: HeadPart, detail: BbWheelDetail, print: string): void {
  const n = roundSeg(detail, 10, 24);
  const z0 = BB_TURRET_PLATE_TOP_Z - BB_DECK_Z;
  const { r, h: rim } = bbDeflectorRim(H);
  const flat = (ro: number, ri: number, h: number, z: number, c: number): THREE.BufferGeometry => {
    const s = new THREE.Shape(disc(0, 0, ro, roundSeg(detail, 28, 56)).map(([x, y]) => new THREE.Vector2(x, y)));
    s.holes.push(new THREE.Path(disc(0, 0, ri, roundSeg(detail, 14, 32)).reverse().map(([x, y]) => new THREE.Vector2(x, y))));
    return plateExtrude(s, h, c, 1).translate(0, 0, z);
  };
  part(head, 'bb-turret-plate', darkMat(), 'dark', () => [flat(H.elemR + 1.55, r, 0.25, z0 - 0.25, edgeFor(detail, 0.04))]);
  bbPrinted(part(head, 'bb-defl-chute', solidMat(print), 'nylon', () => [flat(r + 0.08, r, rim, z0, 0)]), print, 'bb-defl-chute');
  const y = H.elemR + BB_UPRIGHT.off;
  part(head, 'bb-defl-rib', plateMat(), 'alu', () => [1, -1].flatMap((s) => [
    polyPlate(bbUpright(H, z0, n), BB_UPRIGHT.t, s > 0 ? y + BB_UPRIGHT.t : -y),
    chamferBoxAt(1.7 * (H.elemR / 1.4), 0.34, 0.1, -0.85 * (H.elemR / 1.4), s * (y + BB_UPRIGHT.t + 0.17), z0 + 0.05, 0),
  ]));

  const h = bbDeflectorHinge(H);
  const node = new THREE.Group();
  node.name = 'bb-deflector';
  part(node, 'bb-defl-plate', plateMat(), 'alu', () => deflectorPlate(H, edgeFor(detail, 0.02)));
  // a pin either side: one across the head would be in the element's way
  part(node, 'bb-defl-pin', solidMat(ALU_DK, 0.35, 0.6), 'dark', () => [1, -1].map((s) => crossBar(0.13, -0.25, 0.25, 0, 0, n).translate(0, s * (y + 0.08), 0)));
  node.userData.at = (p: number): void => {
    const [d, al] = [bbDeflectorSlide(H, p), Math.PI / 4 + p / 2];
    node.position.set(h.x - d * Math.sin(al), 0, h.z + d * Math.cos(al));
  };
  pitch.userData.deflector = node;
}

registerShots({ carriage, rails, ramp, shoe, deflector });

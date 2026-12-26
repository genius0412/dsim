/**
 * WHAT A FLAT, A TOPSPIN OR A DEFLECTOR HEAD ADDS (`spec.sandbox.shot`); High dresses it (`renderKitShooter.ts`). A lazy chunk: only the
 * sandbox has these. `renderHeads.ts` calls it through `shotHeads()` (`renderLate.ts`), which this registers at
 * the bottom.
 */
import * as THREE from 'three';
import { BB_DECK_Z, BB_FLYWHEEL_R, BB_HOOD_COMPRESSION, BB_HOOD_SIDE_CLEAR, BB_SIDE_PLATE_BOTTOM_Z, BB_TURRET_AXLE_Z, BB_TURRET_PLATE_TOP_Z, type BbHeadDims } from '../config';
import { addPlates, addTies, BB_ARM_BOSS, bbBeltY, BB_BELT_W, BB_GUIDE_GAP, bbGuideFace, BB_HEAD_PLATE_T, BB_HOOD_SHEET, beltParts, crossBar, darkMat, type HeadLay, type HeadPart, type HeadPt, motorMesh, plateMat, polyPlate, ring as disc } from './renderHeads';
import { hull } from './renderIntakeLay';
import { ALU, ALU_DK, type BbWheelDetail, bbPrinted, cast, chamferBoxAt, edgeFor, mixMat, plateExtrude, roundSeg, solidMat, SWEEPER, wheelGeometry } from './renderRobots';
import { registerShots } from './renderLate';

/**
 * An ANNULAR SECTOR in the axle frame (the x–z plane), `depth` across the channel about `y0`.
 * `c` breaks its edges (`plateExtrude`).
 */
function arcBand(rIn: number, rOut: number, th0: number, th1: number, depth: number, y0: number, c = 0, seg = 24): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.absarc(0, 0, rOut, th0, th1, false);
  if (rIn > 0) shape.absarc(0, 0, rIn, th1, th0, true);
  shape.closePath();
  const geo = plateExtrude(shape, depth, c, seg);
  geo.rotateX(Math.PI / 2);
  geo.translate(0, y0 + depth / 2, 0);
  return geo;
}

/** an outline's corners `[x, z, radius]` rounded in `n0` steps, for the plates (a small one in half as many) */
export function eased(o: readonly (readonly [number, number, number])[], n0 = 2): HeadPt[] {
  return o.flatMap(([x, z, r], i): HeadPt[] => {
    const n = r < 0.65 ? Math.ceil(n0 / 2) : n0;
    if (r < 0.1) return [[x, z]];
    const at = (q: readonly [number, number, number]): HeadPt => {
      const l = Math.hypot(q[0] - x, q[1] - z);
      const k = Math.min(r, l * 0.49) / l;
      return [x + (q[0] - x) * k, z + (q[1] - z) * k];
    };
    const [p, q] = [at(o[(i + o.length - 1) % o.length]), at(o[(i + 1) % o.length])];
    return Array.from({ length: n + 1 }, (_, k): HeadPt => {
      const [a, b, c] = [(1 - k / n) ** 2, (2 * k * (1 - k / n)) / n, (k / n) ** 2];
      return [a * p[0] + b * x + c * q[0], a * p[1] + b * z + c * q[1]];
    });
  });
}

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
      crossBar(r - 0.04, a, b, 0, 0, n),
      ...[0, 1, 2].map((k) => new THREE.BoxGeometry(0.12, b - a, 0.14).translate(0.075 - r, (a + b) / 2, 0).rotateY((k * 2 * Math.PI) / 3 - at[i])),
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
/** how much of the entry sheet's middle is cut away past its top, `half` an element each side: it straddles the wheel's
 *  sweep and the element there */
export const BB_ENTRY_CUT = 0.62;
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
  return [[0.42, -0.76, 0.6], [1.05, 0.1, 0.64], [w.x + 1.28, w.z + 1.25, 1.2], back(-(w.z + 1.38), 1), back(H.elemR - H.axleX - 1.15, 0.5), [-1.12, -0.1, 0.64], [-0.42, -0.76, 0.6]];
}
/** THE FIXED PLATE EITHER SIDE OF A TOPSPIN HEAD, `[x, z, corner radius]`, CCW: from its foot on the turntable
 *  (`f1` in front to `f0`) close round the motors on the pivot, and at the back as far out as the wheel's bearing lets it,
 *  so the cheeks turn behind it and no tilt opens a gap between the two */
export function bbTiltPlate(H: BbHeadDims, [f1, f0]: readonly [number, number]): (readonly [number, number, number])[] {
  const w = bbTopWheel(H);
  const r = Math.hypot(w.x, w.z) - 0.56;
  const [a, b] = [(131 * Math.PI) / 180, Math.PI + Math.asin(0.95 / r)];
  const z0 = BB_SIDE_PLATE_BOTTOM_Z;
  return [
    [f1, z0, 0.04], [0.96, -0.5, 0.6], [0.96, 0.62, 0.8], [0.3, 1.5, 0.8],
    // its top corner is a long round one, so it takes the place of the next two points
    ...[0, 3.5, 6.5, 9].map((i): readonly [number, number, number] => [r * Math.cos(a + ((b - a) * i) / 9), r * Math.sin(a + ((b - a) * i) / 9), i ? 0 : 1.1]),
    [f0, z0, 0.04],
  ];
}
/** the rod between them, under the motors */
export const bbTiltTie = (f1: number): HeadPt => [f1 - 0.15, BB_SIDE_PLATE_BOTTOM_Z + 0.16];
/** THE TOPSPIN HEAD: two fixed plates, the guide over the pivot and the wall behind the feed; and on the pitch
 *  node, between them, the two cheeks that carry the wheel. The drive is on the pivot, inside the guide's bend, so its
 *  belt keeps its length at every tilt: one motor or, on a single launcher, two end to end, one from either plate. */
function topspin(axle: THREE.Group, pitch: THREE.Group, H: BbHeadDims, part: HeadPart, detail: BbWheelDetail, lay: HeadLay, print: string): void {
  const z0 = BB_SIDE_PLATE_BOTTOM_Z;
  const wide = H.elemR * 2 - 0.02;
  const horn = H.elemR - 0.01 - BB_BACK_WALL.in * H.elemR;
  const beltY = bbBeltY(H);
  const two = lay.motors.length > 1;
  const { foot } = lay;
  addPlates(axle, H, part, () => polyPlate(eased(bbTiltPlate(H, foot)), BB_HEAD_PLATE_T));
  addTies(axle, H, part, [bbTiltTie(foot[0])]);
  part(axle, 'bb-turret-shaft', solidMat(ALU, 0.3, 0.7), 'steel', () => [crossBar(0.24, -beltY + 0.1, beltY - 0.1, 0, 0, 6)]);
  bbPrinted(part(axle, 'bb-shot-guide', solidMat(print), 'nylon', () => [polyPlate([...bbNose(H, detail === 'low' ? 12 : 20)].reverse(), wide, wide / 2)]), print, 'bb-shot-guide');
  bbPrinted(part(axle, 'bb-turret-throat', solidMat(print), 'nylon', () => [
    polyPlate([...bbBackWall(H, null, 0)].reverse(), BB_BACK_WALL.in * H.elemR * 2, BB_BACK_WALL.in * H.elemR),
    ...([1, -1] as const).map((s) => polyPlate([...bbBackWall(H, BB_BACK_WALL.horn, 3)].reverse(), horn, s > 0 ? wide / 2 : horn - wide / 2)),
    // the bar that ties the fixed plates together behind it
    polyPlate([[-H.hoodR - 0.6, z0], [-H.hoodR - 0.3, z0], [-H.hoodR - 0.3, z0 + 0.12], [-H.hoodR - 0.6, z0 + 0.12]], H.plateGap, H.plateGap / 2),
  ]), print, 'bb-turret-throat');
  // (the far end of one alone stops inside the arm's cheek rather than on its face)
  for (const s of two ? [1, -1] : [1]) motorMesh(part, axle, H, [0, 0], H.plateGap / 2 + (two ? -0.02 : H.elemR - 0.02), s);

  const w = bbTopWheel(H);
  const armW = H.plateGap / 2 - BB_HOOD_SIDE_CLEAR - H.elemR;
  part(pitch, 'bb-shot-arm', plateMat(), 'alu', () => ([1, -1] as const).map((s) => polyPlate(eased(bbArmOutline(H)), armW, s > 0 ? H.elemR + armW : -H.elemR)));
  // the sheet that turns the element in under the wheel, open down its middle where it passes the feed
  part(pitch, 'bb-turret-hood', plateMat(), 'alu', () => {
    const [q, out, open] = [H.hoodR, H.hoodR + BB_HOOD_SHEET, BB_ENTRY_CUT * H.elemR];
    const { a0, cut } = bbEntry(H);
    const b = bbArmBack(H);
    return [
      arcBand(q, out, a0, cut, H.elemR * 2, 0, 0, 1),
      ...([1, -1] as const).map((s) => arcBand(q, out, cut, bbEntryTail(H), H.elemR - open, (s * (H.elemR + open)) / 2, 0, roundSeg(detail, 3, 10))),
      polyPlate([[b.x - 0.1, b.z0], [b.x, b.z0], [b.x, b.z1], [b.x - 0.1, b.z1]], H.elemR * 2, H.elemR),
    ];
  });
  const tyre = new THREE.Mesh(wheelGeometry(BB_FLYWHEEL_R, H.elemR, roundSeg(detail, 16, 40)), solidMat(SWEEPER, 0.7, 0));
  tyre.name = 'bb-turret-flywheel';
  tyre.position.set(w.x, 0, w.z);
  pitch.add(cast(tyre, 'rubber'));
  const end = beltY + BB_BELT_W / 2 + 0.12;
  part(pitch, 'bb-shot-hub', solidMat(ALU_DK, 0.35, 0.6), 'dark', () => [
    crossBar(0.6, -H.elemR / 2 - 0.03, H.elemR / 2 + 0.03, w.x, w.z, roundSeg(detail, 7, 24)),
    crossBar(0.2, -H.elemR - 0.3, end, w.x, w.z, 6),
    crossBar(0.2, H.plateGap / 2, end, 0, 0, 6),
  ]);
  part(pitch, 'bb-turret-belt', mixMat(), 'belt', () => beltParts([[0, 0]], [w.x, w.z], beltY));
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

registerShots({ carriage, rails, topspin, deflector });

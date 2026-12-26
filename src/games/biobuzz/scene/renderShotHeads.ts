/**
 * WHAT A FLAT, A TOPSPIN OR A DEFLECTOR HEAD ADDS (`spec.sandbox.shot`); High dresses it (`renderKitShooter.ts`). A lazy chunk: only the
 * sandbox has these. `renderHeads.ts` calls it through `shotHeads()` (`renderLate.ts`), which this registers at
 * the bottom.
 */
import * as THREE from 'three';
import { BB_DECK_Z, BB_FEED_WALL_T, BB_FLYWHEEL_R, BB_HOOD_COMPRESSION, BB_HOOD_SIDE_CLEAR, BB_SHOOTER_PLATE_T, BB_SIDE_PLATE_BOTTOM_Z, BB_SIDE_PLATE_FRONT_X, BB_SIDE_PLATE_TOP_Z, BB_TURRET_AXLE_Z, BB_TURRET_PLATE_TOP_Z, type BbHeadDims } from '../config';
import { addBraces, arcBand, bbBeltY, BRIGHT, eased, BB_BELT_W, BB_GUIDE_GAP, bbGuideFace, BB_HOOD_TAIL, BB_HOOD_SHEET, beltParts, crossBar, darkMat, type HeadPart, type HeadPt, motorMesh, plateMat, polyPlate } from './renderHeads';
import { hull } from './renderIntakeLay';
import { ALU, ALU_DK, type BbWheelDetail, bbPrinted, cast, chamferBoxAt, edgeFor, mixMat, paint, plateExtrude, roundSeg, solidMat, SWEEPER, wheelGeometry } from './renderRobots';
import { registerShots } from './renderLate';

const disc = (x: number, z: number, r: number, n: number): HeadPt[] => Array.from({ length: n }, (_, i): HeadPt => [x + r * Math.cos((2 * Math.PI * i) / n), z + r * Math.sin((2 * Math.PI * i) / n)]);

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
/** one roller's sleeves `[from, to]` across the head */
export const bbSleeves = (H: BbHeadDims, end: number): [number, number][] => {
  const l = bbRailLanes(H);
  return [[-end, -l.side], [-l.mid, l.mid], [l.side, end]];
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
/** how far off the axle a no spin carriage reaches */
export const bbCarriageBack = (H: BbHeadDims): number => {
  const { r, R } = bbCounterRollers(H);
  return R + r + 0.04;
};
/** WHAT STANDS STILL BEHIND A NO SPIN FEED: two rails between the rollers' sleeves, the sill they stand on, and
 *  the panel behind everything the carriage sweeps */
function rails(axle: THREE.Group, H: BbHeadDims, part: HeadPart, detail: BbWheelDetail): void {
  const z0 = BB_SIDE_PLATE_BOTTOM_Z;
  const { in: a, out: b } = bbRailLanes(H);
  const x = -(bbCarriageBack(H) + 0.14);
  part(axle, 'bb-turret-throat', darkMat(), 'dark', () => [
    ...([1, -1] as const).map((s) => polyPlate([...bbRailOutline(H, detail === 'low' ? 2 : 5)].reverse(), b - a, 0).translate(0, s > 0 ? b : -a, 0)),
    polyPlate([[x, z0], [-H.hoodR, z0], [-H.hoodR, z0 + 0.2], [x, z0 + 0.2]], H.plateGap, 0).translate(0, H.plateGap / 2, 0),
    chamferBoxAt(BB_FEED_WALL_T - 0.04, H.plateGap, BB_SIDE_PLATE_TOP_Z - 0.06 - z0, x - (BB_FEED_WALL_T - 0.04) / 2, 0, (BB_SIDE_PLATE_TOP_Z - 0.06 + z0) / 2, edgeFor(detail, 0.03)),
  ]);
}
/** the counter rollers' own colour: soft green urethane, on nothing else on the robot */
export const BB_ROLLER_COLOR = '#4fae78';
/** their pulleys, and the one on the wheel's shaft that turns them */
const ROLLER_PULLEY = 0.22;
const ROLLER_DRIVE = 0.5;
/**
 * THE CARRIAGE, WHICH IS WHAT TELLS A NO SPIN SHOOTER FROM A BACKSPIN ONE: three rollers in a colour of their own
 * between two short arms on the wheel's axle, bare of any sheet, their shafts out past the arms to a pulley each and a
 * belt round the three. A crossed belt from the wheel's own shaft drives them, so their faces run the way the element
 * goes. Nothing else moves and there is no sector to move it (owner, 2026-12-26: "massive hood range for no
 * reason"): the same small part swings through whatever travel the build has.
 */
function carriage(pitch: THREE.Group, H: BbHeadDims, part: HeadPart, detail: BbWheelDetail, print: string): void {
  const { r, R, at } = bbCounterRollers(H);
  const [n, m] = [roundSeg(detail, 8, 18), roundSeg(detail, 6, 18)];
  const pos = at.map((th): HeadPt => [R * Math.cos(th), R * Math.sin(th)]);
  pos.forEach(([x, z], i) => {
    // (High's turn, `shotWheels`: three ribs along each say so. One faces the wheel at rest)
    const roller = part(pitch, 'bb-shot-roller', solidMat(BB_ROLLER_COLOR, 0.7, 0), 'rubber', () => bbSleeves(H, H.elemR).flatMap(([a, b]) => (detail === 'low' ? [crossBar(r, a, b, 0, 0, n)] : [
      crossBar(r - 0.04, a, b, 0, 0, n),
      ...[0, 1, 2].map((k) => new THREE.BoxGeometry(0.12, b - a, 0.14).translate(0.075 - r, (a + b) / 2, 0).rotateY((k * 2 * Math.PI) / 3 - at[i])),
    ])), `${i}`);
    roller.position.set(x, 0, z);
  });
  // the shafts, out to the pulleys on one side and just proud of the plate on the other
  const [y0, y1] = [H.plateGap / 2 + BB_SHOOTER_PLATE_T + 0.1, H.plateGap / 2 + BB_SHOOTER_PLATE_T + 0.28];
  part(pitch, 'bb-shot-axles', plateMat(), 'steel', () => pos.flatMap(([x, z]) => detail === 'low' ? [crossBar(BB_ROLLER_SHAFT, -y1 - 0.24, H.plateGap / 2 + 0.2, x, z, m)] : [
    crossBar(BB_ROLLER_SHAFT, -H.elemR, H.elemR, x, z, 6),
    crossBar(0.13, -y1 - 0.24, -H.elemR, x, z, n),
    crossBar(0.13, H.elemR, H.plateGap / 2 + 0.2, x, z, n),
  ]));
  part(pitch, 'bb-shot-belt', mixMat(), 'belt', () => {
    const band = (P: readonly HeadPt[], a: number, b: number): THREE.BufferGeometry => paint(polyPlate(P, b - a, 0).translate(0, -a, 0), '#14171b');
    const [u, mid] = [at[1], pos[1]];
    const s = (ROLLER_DRIVE + ROLLER_PULLEY) / R;
    return [
      band(hull(pos.flatMap(([x, z]) => disc(x, z, ROLLER_PULLEY, m))), y1, y1 + 0.16),
      ...pos.map(([x, z]) => paint(crossBar(ROLLER_PULLEY - 0.06, -y1 - 0.2, -y1 - 0.05, x, z, m), BRIGHT)),
      // the crossed belt: each strand leaves one pulley on its inside of the other
      ...[1, -1].map((q) => {
        const c = q * Math.sqrt(1 - s * s);
        const N: HeadPt = [s * Math.cos(u) - c * Math.sin(u), s * Math.sin(u) + c * Math.cos(u)];
        const [a, b]: HeadPt[] = [[ROLLER_DRIVE * N[0], ROLLER_DRIVE * N[1]], [mid[0] - ROLLER_PULLEY * N[0], mid[1] - ROLLER_PULLEY * N[1]]];
        const e = 0.05;
        // (one strand passes under the other)
        return band(hull([[a[0] + e * N[0], a[1] + e * N[1]], [a[0] - e * N[0], a[1] - e * N[1]], [b[0] + e * N[0], b[1] + e * N[1]], [b[0] - e * N[0], b[1] - e * N[1]]]), q > 0 ? y0 : y0 + 0.08, q > 0 ? y0 + 0.05 : y0 + 0.13);
      }),
      paint(crossBar(ROLLER_DRIVE + 0.04, -y0 - 0.13, -y0, 0, 0, n), '#14171b'),
      paint(crossBar(ROLLER_DRIVE - 0.1, -y0 - 0.18, -y0 - 0.05, 0, 0, m), BRIGHT),
      paint(crossBar(ROLLER_PULLEY + 0.03, -y0 - 0.13, -y0, ...mid, m), '#14171b'),
    ];
  });
  const armW = H.plateGap / 2 - BB_HOOD_SIDE_CLEAR - H.elemR;
  bbPrinted(part(pitch, 'bb-turret-hood-cheek', solidMat(print), 'nylon', () => {
    const arm = hull([...disc(0, 0, 0.62, m), ...pos.flatMap(([x, z]) => disc(x, z, r + 0.1, n))]);
    return ([1, -1] as const).map((s) => polyPlate(arm, armW, 0).translate(0, s > 0 ? H.elemR + armW : -H.elemR, 0));
  }), print, 'bb-turret-hood-cheek');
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
  return [[0.5, -0.82, 0.6], [1.16, 0.1, 0.9], [w.x + 1.28, w.z + 1.25, 1.2], back(-(w.z + 1.38), 1), back(H.elemR - H.axleX - 1.15, 0.5), [-1.12, -0.2, 0.9], [-0.55, -0.85, 0.6]];
}
/** THE FIXED PLATE EITHER SIDE OF A TOPSPIN HEAD, `[x, z, corner radius]`, CCW: from its foot on the turntable
 *  (`f0` to `f1`) up past the pivot, and round it at the back as far out as the wheel's bearing lets it, so
 *  the cheeks turn behind it and no tilt opens a gap between the two */
export function bbTiltPlate(H: BbHeadDims, f0: number, f1: number, plain = false): (readonly [number, number, number])[] {
  const w = bbTopWheel(H);
  const r = Math.hypot(w.x, w.z) - 0.56;
  const [a, b] = [(131 * Math.PI) / 180, Math.PI + Math.asin(0.95 / r)];
  return [
    // the plain one runs on in front, to the three braces every plain head has
    ...(plain ? [[f1, BB_SIDE_PLATE_BOTTOM_Z, 0], [f1, 0.5, 0.5]] as const : [[f1, BB_SIDE_PLATE_BOTTOM_Z, 0.04], [f1 + 0.2, BB_SIDE_PLATE_BOTTOM_Z + 0.3, 0.3], [0.85, -1.2, 0.9], [1.3, 0.1, 1.1]] as const),
    [0.9, 1.3, 1.1],
    // its top corner is a long round one, so it takes the place of the next two points
    ...[0, 3, 4, 5, 6, 7, 8, 9].map((i): readonly [number, number, number] => [r * Math.cos(a + ((b - a) * i) / 9), r * Math.sin(a + ((b - a) * i) / 9), i ? 0 : 1.1]),
    [f0, BB_SIDE_PLATE_BOTTOM_Z, 0.04],
  ];
}
/** where a single topspin's second motor stands: low in front of the pivot, under every shot */
export const BB_TOP_MOTOR: HeadPt = [1.46, -0.98];
/** THE TOPSPIN HEAD: two fixed plates, the guide over the pivot and the wall behind the feed; and on the pitch
 *  node, between them, the two cheeks that carry the wheel. The drive is on the pivot, so its belt keeps its
 *  length at every tilt: a motor in the guide's bend and, on a single launcher, one belted to it in front. */
function topspin(axle: THREE.Group, pitch: THREE.Group, H: BbHeadDims, part: HeadPart, detail: BbWheelDetail, motors: 1 | 2, print: string): void {
  const c = edgeFor(detail, 0.025);
  const n = roundSeg(detail, 10, 24);
  const z0 = BB_SIDE_PLATE_BOTTOM_Z;
  const wide = H.elemR * 2 - 0.02;
  const horn = H.elemR - 0.01 - BB_BACK_WALL.in * H.elemR;
  const beltY = bbBeltY(H);
  for (const s of [1, -1] as const) part(axle, 'bb-turret-side-plate', plateMat(), 'alu', () => [polyPlate(eased(bbTiltPlate(H, -3.9, BB_SIDE_PLATE_FRONT_X, true)), BB_SHOOTER_PLATE_T, c)]).position.y = s > 0 ? H.plateGap / 2 + BB_SHOOTER_PLATE_T : -H.plateGap / 2;
  // (a second motor stands under the short one)
  addBraces(axle, H, part, detail, motors > 1 ? 0.1 : -1, motors > 1 ? 1 : 2);
  part(axle, 'bb-turret-shaft', solidMat(ALU, 0.3, 0.7), 'steel', () => [crossBar(0.24, -H.tieSpan / 2, H.tieSpan / 2, 0, 0, n)]);
  part(axle, 'bb-shot-guide', darkMat(), 'dark', () => [polyPlate([...bbNose(H, detail === 'low' ? 16 : 20)].reverse(), wide, 0).translate(0, wide / 2, 0)]);
  part(axle, 'bb-turret-throat', darkMat(), 'dark', () => [
    polyPlate([...bbBackWall(H, null, 0)].reverse(), BB_BACK_WALL.in * H.elemR * 2, 0).translate(0, BB_BACK_WALL.in * H.elemR, 0),
    ...([1, -1] as const).map((s) => polyPlate([...bbBackWall(H, BB_BACK_WALL.horn, 5)].reverse(), horn, 0).translate(0, s > 0 ? wide / 2 : horn - wide / 2, 0)),
    // the bar that ties the fixed plates together behind it
    polyPlate([[-H.hoodR - 0.7, z0], [-H.hoodR - 0.3, z0], [-H.hoodR - 0.3, z0 + 0.12], [-H.hoodR - 0.7, z0 + 0.12]], H.plateGap, 0).translate(0, H.plateGap / 2, 0),
  ]);
  // its far end stops inside the arm's cheek rather than on its face
  motorMesh(part, axle, H, [0, 0], (3 * H.plateGap) / 4 + H.elemR / 2 - BB_HOOD_SIDE_CLEAR / 2, detail);
  if (motors > 1) {
    motorMesh(part, axle, H, BB_TOP_MOTOR, H.plateGap - 0.1, detail);
    // the short belt between the two, on the other side from the wheel's
    part(axle, 'bb-shot-link', mixMat(), 'belt', () => [...beltParts([BB_TOP_MOTOR], [0, 0], -beltY, detail), paint(crossBar(0.14, -beltY - BB_BELT_W / 2 - 0.1, -H.plateGap / 2 + 0.1, ...BB_TOP_MOTOR, n), ALU)]);
  }

  const w = bbTopWheel(H);
  const armW = H.plateGap / 2 - BB_HOOD_SIDE_CLEAR - H.elemR;
  bbPrinted(part(pitch, 'bb-shot-arm', solidMat(print), 'nylon', () => ([1, -1] as const).map((s) => polyPlate(eased(bbArmOutline(H)), armW, 0).translate(0, s > 0 ? H.elemR + armW : -H.elemR, 0))), print, 'bb-shot-arm');
  // the sheet that turns the element in under the wheel, open down its middle where it passes the feed
  part(pitch, 'bb-turret-hood', darkMat(), 'dark', () => {
    const [q, out, open] = [H.hoodR, H.hoodR + BB_HOOD_SHEET, BB_HOOD_TAIL.half * H.elemR];
    const { a0, cut } = bbEntry(H);
    const b = bbArmBack(H);
    return [
      arcBand(q, out, a0, cut, H.elemR * 2, 0, 0, 2),
      ...([1, -1] as const).map((s) => arcBand(q, out, cut, bbEntryTail(H), H.elemR - open, (s * (H.elemR + open)) / 2, 0, roundSeg(detail, 4, 10))),
      chamferBoxAt(0.1, H.elemR * 2, b.z1 - b.z0, b.x - 0.05, 0, (b.z0 + b.z1) / 2, 0),
    ];
  });
  const tyre = new THREE.Mesh(wheelGeometry(BB_FLYWHEEL_R, H.elemR, roundSeg(detail, 16, 40)), solidMat(SWEEPER, 0.7, 0));
  tyre.name = 'bb-turret-flywheel';
  tyre.position.set(w.x, 0, w.z);
  pitch.add(cast(tyre, 'rubber'));
  const end = beltY + BB_BELT_W / 2 + 0.12;
  part(pitch, 'bb-shot-hub', solidMat(ALU_DK, 0.35, 0.6), 'dark', () => [
    crossBar(0.6, -H.elemR / 2 - 0.03, H.elemR / 2 + 0.03, w.x, w.z, n),
    crossBar(0.2, -H.elemR - 0.3, end, w.x, w.z, n),
    crossBar(0.2, H.plateGap / 2, end, 0, 0, n),
  ]);
  part(pitch, 'bb-turret-belt', mixMat(), 'belt', () => beltParts([[0, 0]], [w.x, w.z], beltY, detail));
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
/** THE CHUTE an element goes up from the ring to the plate, head frame: a tube, open at the front over
 *  `lip`, its back stopping just under the plate's lower edge */
export function bbDeflectorChute(H: BbHeadDims, z0: number): { r: number; lip: number; top: number } {
  const up = bbDeflectorHinge(H).z + BB_TURRET_AXLE_Z - BB_DECK_Z;
  return { r: H.elemR + 0.07, lip: z0 + 0.45, top: up + BB_DEFL_FACE[0] * (H.elemR / 1.4) * Math.sin((85 * Math.PI) / 180) - 0.14 };
}
/** ...and its two parts, `t` thick: the collar all round and the back half */
export function deflectorChute(H: BbHeadDims, z0: number, t: number, seg: number): THREE.BufferGeometry[] {
  const { r, lip, top } = bbDeflectorChute(H, z0);
  const arc = (a: number, h: number): THREE.BufferGeometry => {
    const s = new THREE.Shape();
    s.absarc(0, 0, r + t, a, 2 * Math.PI - a, false);
    s.absarc(0, 0, r, 2 * Math.PI - a, a, true);
    s.closePath();
    // (its foot is let into the table)
    return plateExtrude(s, h + 0.03, 0, seg).translate(0, 0, z0 - 0.03);
  };
  return [arc(0.001, lip - z0), arc(Math.PI / 2 - 0.12, top - z0)];
}

/** the thickness of a deflector's cheek, and its inner face off the middle past the element */
const CHEEK = { t: 0.2, off: 0.11 } as const;
/** ONE OF ITS CHEEKS, head frame, CCW: a long foot on the table and one arm swept up off the back of it, the same
 *  width all the way, to a round boss at the hinge */
export function bbDeflectorCheek(H: BbHeadDims, z0: number, n: number): HeadPt[] {
  const k = H.elemR / 1.4;
  const h = bbDeflectorHinge(H);
  const [x, z] = [h.x + H.axleX, h.z + BB_TURRET_AXLE_Z - BB_DECK_Z];
  const q = 0.55;
  const m = Math.max(2, Math.round(n / 4));
  return eased([
    [-2.15 * k, z0, 0.15], [1.85 * k, z0, 0.1], [1.85 * k, z0 + 0.5, 0.45], [-0.55 * k, z0 + 0.72, 1.5],
    [x + q, z - 0.7, 0.6], [x + q, z + q, 0.5], [x - q, z + q, 0.5], [x - q - 0.1, z - 1, 0.8], [-2.15 * k, z0 + 1.5, 0.9],
  ], m);
}
/** where the pushrod is pinned to the plate's back, off its hinge along and out of it (on a POLLEN head) */
export const BB_ROD_PIN = [-1.15, 0.42] as const;
/**
 * THE DEFLECTOR HEAD: a table on the bearing, a chute, two solid cheeks and one formed plate between them, and the
 * rod that tilts it, which comes up through the table. ⚠️ NOTHING ON IT IS POWERED (owner, 2026-12-25): the
 * wheel, its two motors and both servos are under the top panel, so none of them is drawn.
 */
function deflector(head: THREE.Group, pitch: THREE.Group, H: BbHeadDims, part: HeadPart, detail: BbWheelDetail, print: string): void {
  const k = H.elemR / 1.4;
  const c = edgeFor(detail, 0.03);
  const n = roundSeg(detail, 10, 24);
  const z0 = BB_TURRET_PLATE_TOP_Z - BB_DECK_Z;
  const up = BB_TURRET_AXLE_Z - BB_DECK_Z;
  part(head, 'bb-turret-plate', darkMat(), 'dark', () => {
    const s = new THREE.Shape(disc(0, 0, H.elemR + 1.55, roundSeg(detail, 20, 56)).map(([x, y]) => new THREE.Vector2(x, y)));
    s.holes.push(new THREE.Path(disc(0, 0, H.elemR + 0.07, roundSeg(detail, 12, 32)).reverse().map(([x, y]) => new THREE.Vector2(x, y))));
    return [plateExtrude(s, 0.25, edgeFor(detail, 0.04), 1).translate(0, 0, z0 - 0.25)];
  });
  part(head, 'bb-defl-chute', darkMat(), 'dark', () => deflectorChute(H, z0, 0.12, roundSeg(detail, 8, 20)));
  bbPrinted(part(head, 'bb-defl-rib', solidMat(print), 'nylon', () => ([1, -1] as const).map((s) => polyPlate(bbDeflectorCheek(H, z0, n), CHEEK.t, c).translate(0, s > 0 ? H.elemR + CHEEK.off + CHEEK.t : -(H.elemR + CHEEK.off), 0))), print, 'bb-defl-rib');

  const h = bbDeflectorHinge(H);
  const node = new THREE.Group();
  node.name = 'bb-deflector';
  const [a, b] = BB_DEFL_FACE;
  // built flat along +x with its face at local z 0.08, the middle of its slide: a sheet with its sides
  // turned down either side of the element, its top edge turned back, and two ribs up its back
  part(node, 'bb-defl-plate', plateMat(), 'alu', () => {
    const [x0, x1, w] = [a * k, b * k, H.elemR * 2];
    const lip = 0.42 * k;
    const rib: HeadPt[] = [[x0 + 0.15, 0.19], [x1 - 0.1, 0.19], [0.35 * k, 0.5], [BB_ROD_PIN[0] * k - 0.25, 0.5]];
    return [
      chamferBoxAt(x1 - x0, w, 0.12, (x0 + x1) / 2, 0, 0.14, c),
      ...[1, -1].map((s) => polyPlate([[x0, 0.08], [x0 + 0.5, -0.26], [x1 - 0.9, -0.26], [x1, 0.08]], 0.08, 0).translate(0, s * (H.elemR - 0.04) + 0.04, 0)),
      chamferBoxAt(lip, w, 0.12, lip / 2, 0, 0, c).rotateY(-0.7).translate(x1 - 0.03, 0, 0.14),
      ...[1, -1].map((s) => polyPlate(rib, 0.12, 0).translate(0, s * 0.26 + 0.06, 0)),
    ];
  });
  // a pin either side: one across the head would be in the element's way
  part(node, 'bb-defl-pin', solidMat(ALU_DK, 0.35, 0.6), 'dark', () => [1, -1].map((s) => crossBar(0.16, -0.25, 0.25, 0, 0, n).translate(0, s * (H.elemR + CHEEK.off + 0.14), 0)));
  part(node, 'bb-defl-pin', solidMat(ALU_DK, 0.35, 0.6), 'dark', () => [crossBar(0.08, -0.36, 0.36, BB_ROD_PIN[0] * k, BB_ROD_PIN[1], n)], 'rod');
  // the rod, from its pin down through a bush in the table
  const rod = part(head, 'bb-defl-rod', solidMat(ALU, 0.3, 0.7), 'steel', () => [new THREE.CylinderGeometry(0.09, 0.09, 1, roundSeg(detail, 6, 12)).rotateX(Math.PI / 2).translate(0, 0, 0.5)]);
  const foot = new THREE.Vector3(-(H.elemR + 0.85), 0, z0);
  part(head, 'bb-defl-bush', solidMat(ALU_DK, 0.35, 0.6), 'dark', () => [new THREE.CylinderGeometry(0.2, 0.26, 0.14, n).rotateX(Math.PI / 2).translate(foot.x, 0, z0 + 0.07)]);
  const pin = new THREE.Vector3();
  const Z = new THREE.Vector3(0, 0, 1);
  node.userData.at = (p: number): void => {
    const [d, al] = [bbDeflectorSlide(H, p), Math.PI / 4 + p / 2];
    node.position.set(h.x - d * Math.sin(al), 0, h.z + d * Math.cos(al));
    pin.set(node.position.x + H.axleX + BB_ROD_PIN[0] * k * Math.cos(al) - BB_ROD_PIN[1] * Math.sin(al), 0, node.position.z + up + BB_ROD_PIN[0] * k * Math.sin(al) + BB_ROD_PIN[1] * Math.cos(al)).sub(foot);
    rod.position.copy(foot);
    rod.scale.z = pin.length();
    rod.quaternion.setFromUnitVectors(Z, pin.normalize());
  };
  pitch.userData.deflector = node;
}

registerShots({ carriage, rails, topspin, deflector });

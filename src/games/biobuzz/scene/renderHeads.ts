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
 *  · NO WIRES and no part that holds, turns or guides nothing.
 */
import * as THREE from 'three';
import type { RobotSpec, SandboxShot } from '../../../types';
import {
  BB_DECK_Z,
  BB_DEG,
  BB_FEED_WALL_T,
  BB_FLYWHEEL_R,
  bbHead,
  BB_HOOD_SIDE_CLEAR,
  BB_HOOD_T,
  BB_HOOD_WRAP,
  BB_SHOOTER_PLATE_T,
  BB_SIDE_PLATE_BOTTOM_Z,
  BB_SIDE_PLATE_FRONT_X,
  BB_SIDE_PLATE_TOP_Z,
  BB_TURRET_AXLE_Z,
  BB_TURRET_BRACES,
  BB_TURRET_MOTOR_R,
  BB_TURRET_PITCH_MIN,
  BB_TURRET_PLATE_T,
  BB_TURRET_PLATE_TOP_Z,
  BB_TURRET_RING_H,
  bbUpperDeckZ,
  type BbHeadDims,
} from '../config';
import { bbLauncherOf } from '../mechs';
import { bbShooterEdgeOf, type BbMountPos } from '../mounts';
import { bbFixedPlinth, turretLocal, turretRadius } from '../deck';
import { bbFixedAxisLocal, bbFixedFacing, bbFixedHood, bbMuzzleLocal } from '../robot';
import { hull } from './renderIntakeLay';
import { shotHeads } from './renderLate';
import {
  ALU,
  ALU_DK,
  bbPrinted,
  BB_PROUD,
  type BbWheelDetail,
  cast,
  chamferBoxAt,
  chamferRing,
  edgeFor,
  framePart,
  mixMat,
  MOTOR,
  motorCan,
  paint,
  lidRing,
  plateExtrude,
  roundSeg,
  solidMat,
  SWEEPER,
  wheelGeometry,
} from './renderRobots';

export type HeadPt = [number, number];
/** a satin black part: guides, tables, the counter-roller's carriage */
/** the bare end of a motor, and a pulley */
export const BRIGHT = '#c3c9d0';
export const HEAD_DARK = '#23272d';

/** ONE compliant wheel, centred (owner, 2026-09-19: "there should just be one in the center"), half an
 *  element wide, black whatever the cosmetics say (owner, 2026-09-21: "keep the flywheel black") */
const BB_FLYWHEEL_W_FRAC = 0.5;
/** the belt runs on the outside of a side plate, this far off it */
export const BB_BELT_CLEAR = 0.12;
export const BB_BELT_W = 0.35;
const BB_BELT_T = 0.1;
/** the pulleys on the wheel's shaft and on a motor's */
const PULLEY_WHEEL = 0.68;
const PULLEY_MOTOR = 0.42;
/** two motors stand one over the other, this far off the axle's height */
const MOTOR_PAIR_Z = 0.78;
/** the rim of plate round a motor */
const MOTOR_RIM = 0.24;
/** the hood's lip, straight up over the wheel in its own frame */
const TH_EXIT = Math.PI / 2;

/** HOW MANY MOTORS TURN ONE FLYWHEEL (owner, 2026-12-26: "all shooters have two motors unless it is double
 *  turret in which case it has to be one motor each") */
export const bbShooterMotors = (spec: RobotSpec): 1 | 2 => (bbLauncherOf(spec, 0).kind === 'twinturret' ? 1 : 2);
/** the motors' shafts, axle frame `[x, z]` */
export function motorSites(H: BbHeadDims, motors: 1 | 2, shot: SandboxShot): HeadPt[] {
  // a no spin's carriage reaches further back than a hood's sheet
  const x = -(H.motorR + (shot === 'flat' ? 0.45 : 0));
  return motors === 2 ? [[x, MOTOR_PAIR_Z], [x, -MOTOR_PAIR_Z]] : [[x, 0]];
}

const ring = (x: number, z: number, r: number, n: number): HeadPt[] => Array.from({ length: n }, (_, i): HeadPt => [x + r * Math.cos((2 * Math.PI * i) / n), z + r * Math.sin((2 * Math.PI * i) / n)]);
/** a plate from an outline in the x–z plane (CCW), `t` thick, y ∈ [−t, 0] */
export function polyPlate(pts: readonly (readonly [number, number])[], t: number, c: number, holes: readonly (readonly (readonly [number, number])[])[] = []): THREE.BufferGeometry {
  const path = <T extends THREE.Path>(p: T, q: readonly (readonly [number, number])[]): T => {
    q.forEach(([x, z], i) => void (i ? p.lineTo(x, z) : p.moveTo(x, z)));
    p.closePath();
    return p;
  };
  const shape = path(new THREE.Shape(), pts);
  for (const h of holes) shape.holes.push(path(new THREE.Path(), [...h].reverse()));
  return plateExtrude(shape, t, c, 1).rotateX(Math.PI / 2);
}
/** a bar across the head */
export function crossBar(r: number, y0: number, y1: number, x: number, z: number, seg: number): THREE.BufferGeometry {
  return new THREE.CylinderGeometry(r, r, y1 - y0, seg).translate(x, (y0 + y1) / 2, z);
}

/**
 * An ANNULAR SECTOR in the axle frame (the x–z plane), `depth` across the channel about `y0`.
 * `c` breaks its edges (`plateExtrude`).
 */
export function arcBand(rIn: number, rOut: number, th0: number, th1: number, depth: number, y0: number, c = 0, seg = 24): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.absarc(0, 0, rOut, th0, th1, false);
  if (rIn > 0) shape.absarc(0, 0, rIn, th1, th0, true);
  shape.closePath();
  const geo = plateExtrude(shape, depth, c, seg);
  geo.rotateX(Math.PI / 2);
  geo.translate(0, y0 + depth / 2, 0);
  return geo;
}

/**
 * THE SURFACE THE ELEMENT RUNS ON, from the turntable to the lip, is two parts: a fixed GUIDE behind the
 * feed and the hood's sheet, which slides over it. The hood is one thin sheet at `hoodR`; the guide stands
 * `BB_GUIDE_GAP` behind that face, just clear of the sheet, straight up from the turret plate and then bent
 * about the axle as far as `BB_GUIDE_TOP`. Higher than that and it would stand in an 80° shot.
 */
export const BB_HOOD_SHEET = 0.1;
export const BB_GUIDE_GAP = 0.14;
export const BB_GUIDE_TOP = 158 * BB_DEG;
/** The hood's tail goes under the axle at the top of its travel, where the element comes straight up past
 *  it. From `at` (rad past the lip) its middle is cut away, `half` of an element each side, so there it
 *  straddles the element and touches nothing. */
export const BB_HOOD_TAIL = { at: 18 * BB_DEG, half: 0.62 } as const;
/** the guide's face `gap` behind `hoodR`, bottom to top, `[x, z]` in the axle frame */
export function bbGuideFace(H: BbHeadDims, gap: number, top: number, n: number): HeadPt[] {
  const r = H.hoodR + gap;
  return [[-r, BB_SIDE_PLATE_BOTTOM_Z], ...Array.from({ length: n + 1 }, (_, i): HeadPt => {
    const th = Math.PI - ((Math.PI - top) * i) / n;
    return [r * Math.cos(th), r * Math.sin(th)];
  })];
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

/**
 * ONE SIDE PLATE, from the motors to the muzzle, one piece with no hole in it (owner, 2026-09-21: "the plate in the
 * back that mounts the motor and the plate that retains the flywheel should be the same plate", "there shouldn't be a
 * hole for the hood"). CCW: its foot on the turntable, a low rounded nose under the shot, a waist behind the wheel
 * that takes its weight out, and a lobe round the motors. The hood swings inside it.
 *
 * NO SPIN's waist goes right down to a rail along the turntable, so that the counter rollers, their shafts and their
 * belt are in plain sight from the side at every hood angle: they are how that shooter is told from a backspin one.
 */
export function bbHeadPlate(_H: BbHeadDims, sites: readonly HeadPt[], n: number, shot: SandboxShot = 'backspin'): HeadPt[] {
  const [f, b, t] = [BB_SIDE_PLATE_FRONT_X, BB_SIDE_PLATE_BOTTOM_Z, BB_SIDE_PLATE_TOP_Z];
  const R = BB_TURRET_MOTOR_R + MOTOR_RIM;
  const m = sites[0][0];
  const top = Math.max(...sites.map((p) => p[1])) + R;
  // how far behind the axle the waist is
  const w = m + (shot === 'flat' ? 1.04 : 2.4);
  return eased([
    [m - R, b, 0.7], [f, b, 0.3], [f, t, 0.42],
    ...(shot === 'flat'
      ? [[-1.5, t, 0.65], [-1.75, b + 0.45, 0.7], [w, b + 0.45, 0.35], [w, top, 0.6]] as const
      : [[-1.68, t, 0.65], [w, top > 1.3 ? 0.2 : -0.1, 1.1], [m + 1.05, top, 0.9]] as const),
    [m - R, top, 0.9],
  ], Math.max(2, Math.round(n / 7)));
}

/** THE TURNTABLE's outline in plan: a disc on the bearing, brought forward under the side plates */
function tableOutline(H: BbHeadDims, r: number, n: number): HeadPt[] {
  const [x, y] = [H.plateFrontX, H.plateHalfW];
  return hull([...ring(0, 0, r, n), [x, y - 0.5], [x - 0.5, y], [x, 0.5 - y], [x - 0.5, -y], [H.plateBackX + 0.4, y], [H.plateBackX + 0.4, -y]]);
}
/** the feed's slot through it: a rounded rectangle, for the hood's tail goes down into it at 80° */
function slotOutline(H: BbHeadDims): HeadPt[] {
  const [x0, x1, y, c] = [H.slotBackX, H.slotFrontX, H.slotHalfW, 0.3];
  return [[x0 + c, -y], [x1 - c, -y], [x1, c - y], [x1, y - c], [x1 - c, y], [x0 + c, y], [x0, y - c], [x0, c - y]];
}

/** a part of a head: merged, cached under its name, its head and its tier, and named */
export type HeadPart = (to: THREE.Object3D, name: string, mat: THREE.Material, family: Parameters<typeof cast>[1], parts: () => THREE.BufferGeometry[], key?: string) => THREE.Mesh;
export const headPart = (which: 0 | 1, detail: BbWheelDetail, shot: SandboxShot): HeadPart => (to, name, mat, family, parts, key = '') => {
  const mesh = cast(new THREE.Mesh(framePart(`head:${name}:${which}|${detail}|${shot}|${key}`, parts), mat), family);
  mesh.name = name;
  to.add(mesh);
  return mesh;
};
export const darkMat = (): THREE.Material => solidMat(HEAD_DARK, 0.5, 0.25);
export const plateMat = (): THREE.Material => solidMat(ALU, 0.42, 0.45);

/** the hood itself: a sheet and its two cheeks, solid sectors on the axle inside the side plates. They are
 *  no wider than the arc they carry ("the arc does not need to be big", owner, 2026-09-19). A cheek's
 *  inboard face is the channel's wall: an element is a sphere, so nothing of it is that far out. */
function addHood(pitch: THREE.Group, H: BbHeadDims, part: HeadPart, detail: BbWheelDetail, print: string): void {
  const halfW = H.elemR;
  const armW = H.plateGap / 2 - BB_HOOD_SIDE_CLEAR - halfW;
  const thFeed = TH_EXIT + BB_HOOD_WRAP;
  const c = edgeFor(detail, 0.025);
  const seg = roundSeg(detail, 5, 12);
  bbPrinted(part(pitch, 'bb-turret-hood', solidMat(print), 'nylon', () => {
    const [r, out] = [H.hoodR, H.hoodR + BB_HOOD_SHEET];
    const [cut, open] = [TH_EXIT + BB_HOOD_TAIL.at, BB_HOOD_TAIL.half * halfW];
    return [arcBand(r, out, TH_EXIT, cut, halfW * 2, 0, c, seg), ...([1, -1] as const).map((s) => arcBand(r, out, cut, thFeed, halfW - open, (s * (halfW + open)) / 2, c, seg))];
  }), print, 'bb-turret-hood');
  bbPrinted(part(pitch, 'bb-turret-hood-cheek', solidMat(print), 'nylon', () => ([1, -1] as const).flatMap((s) => {
    const y = s * (halfW + armW / 2);
    return [arcBand(0, H.hoodR + BB_HOOD_T, TH_EXIT, thFeed, armW, y, 0, seg), arcBand(0, 0.75, 0, Math.PI * 2, armW, y, 0, seg)];
  })), print, 'bb-turret-hood-cheek');
}

/** the belt from the motors to the wheel's shaft, one loop over all the pulleys, on the +y plate's outside */
export function beltParts(sites: readonly HeadPt[], to: HeadPt, y: number, detail: BbWheelDetail): THREE.BufferGeometry[] {
  const n = roundSeg(detail, 8, 20);
  const wheels = [[...to, PULLEY_WHEEL] as const, ...sites.map((p) => [...p, PULLEY_MOTOR] as const)];
  const loop = (k: number): HeadPt[] => hull(wheels.flatMap(([x, z, r]) => ring(x, z, r + k, n)));
  return [
    paint(polyPlate(loop(BB_BELT_T), BB_BELT_W, 0, [loop(0)]).translate(0, y + BB_BELT_W / 2, 0), '#14171b'),
    ...wheels.map(([x, z, r]) => paint(crossBar(r, y - BB_BELT_W / 2 - 0.05, y + BB_BELT_W / 2 + 0.05, x, z, n), BRIGHT)),
  ];
}
export const bbBeltY = (H: BbHeadDims): number => H.plateGap / 2 + BB_SHOOTER_PLATE_T + BB_BELT_CLEAR + BB_BELT_W / 2;

/** ONE FLYWHEEL MOTOR, face against the +y plate's inside, `len` long: a bright end and a black can */
export function motorMesh(part: HeadPart, to: THREE.Object3D, H: BbHeadDims, [x, z]: HeadPt, len: number, detail: BbWheelDetail): THREE.Mesh {
  const y = H.plateGap / 2;
  return part(to, 'bb-turret-motor', mixMat(), 'dark', () => {
    if (detail === 'low') return [paint(crossBar(BB_TURRET_MOTOR_R, y - len, y, x, z, 12), MOTOR)];
    return [
      paint(crossBar(BB_TURRET_MOTOR_R, y - 0.42, y, x, z, 24), BRIGHT),
      paint(motorCan(BB_TURRET_MOTOR_R - 0.012, len - 0.42).rotateZ(-Math.PI / 2).translate(x, y - 0.42, z), MOTOR),
    ];
  }, [x, z, len].map((v) => v.toFixed(3)).join());
}

/** THE CROSS-MEMBER between the side plates, in front, under the shot: one folded sheet up from `z0`, bolted through
 *  the plates at `BB_TURRET_BRACES`' first `ends` places */
export function addBraces(axle: THREE.Object3D, H: BbHeadDims, part: HeadPart, detail: BbWheelDetail, z0 = -1, ends = 2): void {
  const n = roundSeg(detail, 4, 12);
  part(axle, 'bb-turret-brace', plateMat(), 'alu', () => [
    polyPlate([[1.66, z0 - 0.3], [1.98, z0], [1.98, 0.42], [1.7, 0.82], [1.56, 0.71], [1.8, 0.36], [1.8, z0 + 0.07], [1.54, z0 - 0.18]], H.plateGap + 0.04, 0).translate(0, H.plateGap / 2 + 0.02, 0),
    ...BB_TURRET_BRACES.slice(0, ends).flatMap((s) => [1, -1].map((q) => crossBar(0.17, -0.12, 0.12, Math.cos(s.th) * s.r, Math.sin(s.th) * s.r, n).translate(0, q * (H.tieSpan / 2 - 0.08), 0))),
  ], `${z0}|${ends}`);
}

/** the turntable every launcher but a deflector stands on, on the yaw node */
function addTable(head: THREE.Object3D, H: BbHeadDims, part: HeadPart, detail: BbWheelDetail, r: number): void {
  part(head, 'bb-turret-plate', darkMat(), 'dark', () => {
    const shape = new THREE.Shape(tableOutline(H, r, roundSeg(detail, 20, 56)).map(([x, y]) => new THREE.Vector2(x, y)));
    shape.holes.push(new THREE.Path(slotOutline(H).reverse().map(([x, y]) => new THREE.Vector2(x, y))));
    return [plateExtrude(shape, BB_TURRET_PLATE_T, edgeFor(detail, 0.04), 1).translate(0, 0, BB_TURRET_PLATE_TOP_Z - BB_DECK_Z - BB_TURRET_PLATE_T)];
  }, r.toFixed(3));
}

/** EVERYTHING THAT DOES NOT TILT: the two side plates, the wheel, the feed's back, the motors and their belt */
function addShooter(axle: THREE.Group, H: BbHeadDims, part: HeadPart, detail: BbWheelDetail, motors: 1 | 2, shot: SandboxShot): void {
  const c = edgeFor(detail, 0.03);
  const n = roundSeg(detail, 10, 28);
  const sites = motorSites(H, motors, shot);
  for (const s of [1, -1] as const) part(axle, 'bb-turret-side-plate', plateMat(), 'alu', () => [polyPlate(bbHeadPlate(H, sites, n, shot), BB_SHOOTER_PLATE_T, c)], `${motors}`).position.y = s > 0 ? H.plateGap / 2 + BB_SHOOTER_PLATE_T : -H.plateGap / 2;
  addBraces(axle, H, part, detail);

  const w = H.elemR * 2 * BB_FLYWHEEL_W_FRAC;
  const wheel = new THREE.Mesh(wheelGeometry(BB_FLYWHEEL_R, w, roundSeg(detail, 16, 40)), solidMat(SWEEPER, 0.7, 0));
  wheel.name = 'bb-turret-flywheel';
  axle.add(cast(wheel, 'rubber'));
  part(axle, 'bb-turret-flywheel-hub', solidMat(ALU_DK, 0.35, 0.6), 'dark', () => [
    crossBar(BB_FLYWHEEL_R * 0.55, -w / 2 - 0.03, w / 2 + 0.03, 0, 0, n),
    crossBar(0.38, -w / 2 - 0.3, w / 2 + 0.3, 0, 0, n),
  ]);

  if (shot === 'flat') shotHeads()!.rails(axle, H, part, detail);
  else {
    // the wall behind the feed, which ties the two plates, and the guide on it the element runs up
    part(axle, 'bb-turret-throat', darkMat(), 'dark', () => {
      const top = BB_SIDE_PLATE_TOP_Z - 0.06;
      return [chamferBoxAt(BB_FEED_WALL_T, H.plateGap, top - BB_SIDE_PLATE_BOTTOM_Z, -(H.wallR + BB_FEED_WALL_T / 2), 0, (top + BB_SIDE_PLATE_BOTTOM_Z) / 2, c)];
    });
    part(axle, 'bb-turret-guide', darkMat(), 'dark', () => {
      const [face, back] = [bbGuideFace(H, BB_GUIDE_GAP, BB_GUIDE_TOP, 5), bbGuideFace(H, BB_GUIDE_GAP + 0.14, BB_GUIDE_TOP, 5)];
      return [polyPlate([...face, ...back.slice(1).reverse(), [-H.wallR, 0], [-H.wallR, BB_SIDE_PLATE_BOTTOM_Z]].reverse() as HeadPt[], H.elemR * 2 - 0.06, 0).translate(0, H.elemR - 0.03, 0)];
    });
  }

  const y = bbBeltY(H);
  for (const p of sites) motorMesh(part, axle, H, p, H.plateGap - 0.1, detail);
  part(axle, 'bb-turret-shaft', solidMat(ALU, 0.3, 0.7), 'steel', () => [
    crossBar(0.22, -(H.plateGap / 2 + BB_SHOOTER_PLATE_T + 0.12), y + BB_BELT_W / 2 + 0.12, 0, 0, roundSeg(detail, 6, 12)),
    ...sites.map(([x, z]) => crossBar(0.14, H.plateGap / 2, y + BB_BELT_W / 2 + 0.1, x, z, roundSeg(detail, 6, 12))),
  ], `${motors}`);
  part(axle, 'bb-turret-belt', mixMat(), 'belt', () => beltParts(sites, [0, 0], y, detail), `${motors}`);
}

// ── THE SANDBOX SHOT STYLES (`spec.sandbox.shot`) ─────────────────────────────────────────────
// Three other machines on the same table, axle node and exit (`bbMuzzleLocal`), so nothing in the sim or the
// poses knows. What they add is `renderShotHeads.ts`, a chunk a build waits for (`renderLate.ts`).
//  · FLAT (no spin): this machine, its hood three counter rollers. They turn against the flywheel, so the
//    element leaves with its spin taken off again.
//  · TOPSPIN: the wheel is over and behind the element and a guide under it, both on an arm that tilts.
//  · DEFLECTOR: the wheel is in the robot and throws straight up the bore. The turret is a ring, a chute and
//    one plate, its face at (90° + θ) / 2.

/** PUT A HEAD'S HOOD AT ELEVATION `p` (rad): the pitch node, and a deflector's plate at half the rate */
export function poseHood(pitch: THREE.Object3D, p: number): void {
  pitch.rotation.y = -p;
  const plate = pitch.userData.deflector as THREE.Object3D | undefined;
  if (!plate) return;
  plate.rotation.y = -(Math.PI / 4 + p / 2);
  (plate.userData.at as (p: number) => void)(p);
}

/** a head on its yaw node, down to the hood at `p`: the axle node and the pitch node */
function fillHead(head: THREE.Group, name: string, spec: RobotSpec, which: 0 | 1, detail: BbWheelDetail, print: string, table: number, p: number): { axle: THREE.Group; pitch: THREE.Group } {
  const H = bbHead(which);
  const shot = spec.sandbox?.shot ?? 'backspin';
  const motors = bbShooterMotors(spec);
  const part = headPart(which, detail, shot);
  const axle = new THREE.Group();
  axle.name = `${name}-axle`;
  axle.position.set(H.axleX, 0, BB_TURRET_AXLE_Z - BB_DECK_Z);
  const pitch = new THREE.Group();
  pitch.name = `${name}-pitch`;
  if (shot === 'deflector') shotHeads()!.deflector(head, pitch, H, part, detail, print);
  else {
    addTable(head, H, part, detail, table);
    if (shot === 'topspin') shotHeads()!.topspin(axle, pitch, H, part, detail, motors, print);
    else {
      addShooter(axle, H, part, detail, motors, shot);
      if (shot === 'flat') shotHeads()!.carriage(pitch, H, part, detail, print);
      else addHood(pitch, H, part, detail, print);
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
  const plate = pitch.userData.deflector as THREE.Object3D | undefined;
  if (plate) axle.add(plate);
  poseHood(pitch, p);
  head.add(axle);
  return { axle, pitch };
}

/**
 * ONE TURRET, on the upper deck. `which` is the exit it is: 0 the POLLEN turret every turreted build has, 1
 * a double turret's NECTAR one, a bigger head with its own dimensions (`bbHead`).
 *
 * THE BEARING stays with the chassis and is bored, because the feed comes up through it. EXPORTED for the
 * RENDER lane, which builds and measures it.
 */
export function buildTurret(spec: RobotSpec, mountPos: BbMountPos, which: 0 | 1 = 0, detail: BbWheelDetail = 'high', print: string = ALU_DK): THREE.Group {
  const group = new THREE.Group();
  const H = bbHead(which);
  const ringR = turretRadius(spec);
  const local = turretLocal(spec, mountPos);
  group.name = 'bb-turret';
  group.position.set(local.x, local.y, bbUpperDeckZ(spec));
  const bore = Math.min(H.elemR + 0.25, Math.max(0.2, ringR - 0.45));
  const part = headPart(which, detail, 'backspin');
  // the outer race, bolted to the deck, and the table's own standing a groove in from its edge
  part(group, 'bb-turret-ring', solidMat(BRIGHT, 0.35, 0.65), 'alu', () => {
    const [h, c, n] = [BB_TURRET_RING_H, edgeFor(detail, 0.04), 60];
    if (c > 0) return [chamferRing(bore, ringR, h * 0.55, c, n), chamferRing(bore, ringR - 0.16, h, 0.001, n)];
    return [lidRing(bore, ringR, h, 14)];
  }, ringR.toFixed(4));
  const head = new THREE.Group();
  head.name = 'bb-turret-head';
  const { axle, pitch } = fillHead(head, 'bb-turret', spec, which, detail, print, ringR - BB_PROUD, 0);
  group.add(head);
  Object.assign(group.userData, { head, axle, pitch });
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
  group.name = 'bb-fixed-shooter';
  const axis = bbFixedAxisLocal(spec);
  group.position.set(axis.x, axis.y, lip ? BB_DECK_Z + (lip.z - bbMuzzleLocal(hood, 0).z) : bbUpperDeckZ(spec));
  const head = new THREE.Group();
  head.name = 'bb-fixed-head';
  head.rotation.z = bbFixedFacing(spec);
  const r = Math.min(H.plateHalfW + 0.3, turretRadius(spec));
  const part = headPart(0, detail, 'backspin');
  const { u0: x0, u1: x1 } = spec.imported ? { u0: H.plateBackX + 0.5, u1: H.plateFrontX - 0.35 } : bbFixedPlinth(spec, bbShooterEdgeOf({ shooterMount: bbLauncherOf(spec, 0).mount }));
  const riser = part(group, 'bb-fixed-riser', darkMat(), 'dark', () => [chamferBoxAt(x1 - x0, 2 * (r - 0.4), BB_TURRET_RING_H, (x0 + x1) / 2, 0, BB_TURRET_RING_H / 2, edgeFor(detail, 0.04))], [r, x0, x1].map((v) => v.toFixed(3)).join('|'));
  riser.rotation.z = head.rotation.z;
  const { axle, pitch } = fillHead(head, 'bb-fixed', spec, 0, detail, print, r, hood);
  group.add(head);
  Object.assign(group.userData, { head, axle, pitch });
  return group;
}

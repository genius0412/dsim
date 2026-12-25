/**
 * BIOBUZZ 3D — THE BAY UNDER THE DECK (High), a lazy chunk of its own.
 *
 * The drive motors, the REV hubs and the battery, and the pure-number layout
 * that places them (`bbBayLayout`). `renderRobots.ts` fetches this module the first time it builds
 * a High robot (`bbLoadBay`) and calls it through the hooks this file registers at its bottom
 * (`bbRegisterBay`); the note on `BbBayHooks` there says why it is not in the scene chunk.
 */
import * as THREE from 'three';
import type { RobotSpec } from '../../../types';
import { WHEEL_CORNERS } from '../../../config';
import type { RobotFamily } from '../graphics/finishes';
import { BB_DECK_Z } from '../config';
import { bbSpecKey } from '../specKey';
import { bbIntakeMountOf } from '../mounts';
import { bbIntakeKindOf } from '../mechs';
import {
  ALU,
  axleXs,
  BB_DECK_T,
  BB_DRIVE_MOTOR,
  BB_OMNI,
  BB_PAN_T,
  BB_PAN_Z,
  BB_PLATE_H,
  BB_PLATE_T,
  BB_POD_INSET,
  BB_PROUD,
  BB_RAIL_T,
  BB_SIGN_LAND_HALF,
  BB_WHEEL_PARTS,
  BB_XDRIVE_INSET_X,
  BB_XDRIVE_INSET_Y,
  bbInnerHalfWidth as innerHalfWidth,
  bbPanLength,
  bbRegisterBay,
  chamferBox,
  chamferBoxAt,
  framePart,
  intakeArmKeepOuts,
  MM,
  MOTOR,
  SCREW,
  solidMat,
  SWEEPER,
  tag,
  turnedPart,
  wheelKindOf,
} from './renderRobots';
import { kitDeck } from './kitChassis';
import { dressRobot, mixMat, paint, poseHeld } from './renderKit';

// ═══════════════════════════════════════════════════════════════════════════════════════════
// THE BAY (High) — 2026-10-11: the drive motors, hubs and battery an open end shows
// ═══════════════════════════════════════════════════════════════════════════════════════════
/**
 * ⚠️ **WHAT IS UNDER THE DECK** (owner, 2026-10-10: "Make the robots more high quality"). High's deck
 * has clear windows (`renderKit.ts`'s `bbDeckWindows`), so the bay is seen from above on every
 * build, and still through an end mouth and a swerve or X-drive's side cuts. Imports have none.
 *
 * What goes in is what an FTC robot carries there: a goBILDA 5203 on each driven wheel, a REV
 * Control Hub with an Expansion Hub stacked on it, and the REV slim battery. No wire is drawn: the
 * motors' leads were, and from floor level read as loose hooks under the cans (2026-12-25). Placement is pure numbers (`bbBayLayout`): the drive motors on fixed poses per
 * drivetrain, then the hubs and the battery as one pair, trying a fixed list of poses and taking
 * the first that clears everything already placed and every obstacle under the deck by
 * `BAY_CLEAR`. An item that fits nowhere is
 * left out rather than forced; the motors are all four or none, so a drivetrain is
 * never drawn half driven.
 *
 * Nothing here is a collider or reads one: the chassis box is solid to the 3D solve at every
 * height under the deck already, and an element never enters it (the mouth's pocket is in front
 * of the frame face). All of it is High only, casts no shadow (it is under a deck), and it is 4
 * meshes — 5 on an X-drive (the motors' brackets), 6 on a narrow channel chassis (belts and mount
 * plates).
 */
/** REV Control Hub (REV-31-1595) and Expansion Hub (REV-31-1153): 143 × 103 × 29.5 mm, M3 holes on
 *  a 128 × 88 mm pattern (the Expansion Hub's drawing; the Control Hub manual gives the same case) */
export const BB_HUB = { l: 143 * MM, w: 103 * MM, h: 29.5 * MM, holeL: 128 * MM, holeW: 88 * MM } as const;
/** REV 12 V slim battery (REV-31-1302): 113.5 × 90.5 × 23 mm */
export const BB_BATTERY = { l: 113.5 * MM, w: 90.5 * MM, h: 23 * MM } as const;
/** M3 nylon hex standoffs, 6 mm across: 6 mm under the Control Hub, 10 mm between the two hubs, and
 *  48 mm when the Control Hub stands over an X-drive's motors */
const HUB_STANDOFF_R = (6 * MM) / 2;
const HUB_STANDOFF_LOW = 6 * MM;
const HUB_STANDOFF_MID = 10 * MM;
const HUB_STANDOFF_TALL = 48 * MM;
/** the clearance every bay item keeps to every other part (in) */
export const BAY_CLEAR = 0.1;
/** a narrow channel chassis: how far each motor of an axle pair is set off its axle (in), one
 *  forward and one back, so the two clear each other — `2 × gearR + BAY_CLEAR` apart, rounded up */
const BAY_STAGGER = 0.8;
/** ...and the belt between the axle's pulley and the motor's: pulley radius and width, the belt's
 *  thickness, and the mount plate's */
const BAY_PULLEY_R = 0.45;
const BAY_PULLEY_W = 0.3;
const BAY_BELT_T = 0.08;
const BAY_MOUNT_T = 0.1;
/** the mount plate's half-height: it stays `BAY_CLEAR` over the pan on a tank's lower axle */
const BAY_MOUNT_HALF = 0.8;
/** the mount plate's four standoffs, above and below the belt: radius, and height off the axle */
const BAY_MOUNT_STANDOFF_R = 0.08;
const BAY_MOUNT_STANDOFF_DZ = 0.68;
/** inner plate face → 0.1 → pulley (0.3) → 0.1 → mount plate (0.1): where the motor's face sits */
const BAY_MOUNT_OFF = 0.1 + BAY_PULLEY_W + 0.1 + BAY_MOUNT_T;
/** an X-drive motor's face, off its omni's own centre along the axle: half the wheel and a gap */
const BAY_XDRIVE_FACE = BB_OMNI.w / 2 + 0.15;
/** ...and the bracket it is bolted to: a plate across the axle between the wheel and the motor's
 *  face, hung from the deck — its thickness, half-width, and how far below the axle it reaches */
const BAY_BRACKET_T = 0.1;
const BAY_BRACKET_HALF = 0.95;
const BAY_BRACKET_DROP = 0.8;
/** the strip of connector housings along each long side of a hub: inset from each end, how far
 *  its outer face stands off the case, its own thickness and height, and its centre under the
 *  case's top. Its face clears the case by more than the depth buffer resolves at orbit range. */
const HUB_PORT_INSET = 0.5;
const HUB_PORT_PROUD = 0.05;
const HUB_PORT_T = 0.08;
const HUB_PORT_H = 0.4;
const HUB_PORT_DROP = 0.32;

/** one drive motor: the centre of its mounting face, and its axis in plan (unit, face → encoder) */
export interface BbBayMotor {
  x: number;
  y: number;
  z: number;
  ux: number;
  uy: number;
  /** its output shaft is drawn — where it runs into a wheel in the open (X-drive) */
  shaft: boolean;
}
/** a staggered motor's drive: the axle's pulley at `x0`, the motor's at `x1`, at height `z`, on the
 *  `sy` side, in the plane between the inner plate and the motor's mount plate */
export interface BbBayBelt {
  sy: 1 | -1;
  x0: number;
  x1: number;
  z: number;
}
/** a box lying square in the bay: a hub or the battery */
export interface BbBayBox {
  cx: number;
  cy: number;
  z0: number;
  /** half-extents along x and y — the part's long side is along x when `hx > hy` */
  hx: number;
  hy: number;
  h: number;
}
export interface BbBayLayout {
  motors: BbBayMotor[];
  belts: BbBayBelt[];
  /** the Control Hub, then the Expansion Hub stacked on it when there is headroom */
  hubs: BbBayBox[];
  battery: BbBayBox | null;
  standoffs: { x: number; y: number; z0: number; z1: number }[];
}

/** the bay solver's one shape: a box in plan, turned `a` about z, over [z0, z1] — or, with `r`, a
 *  vertical cylinder (a swerve pod's sweep) */
export interface BbBayShape {
  cx: number;
  cy: number;
  hx: number;
  hy: number;
  a: number;
  z0: number;
  z1: number;
  r?: number;
  /** what it is, for an obstacle: `pan`, `cross`, `channel`, `pod`, `omni<i>` or `intakeArm` */
  what?: string;
}
const bayBox = (cx: number, cy: number, hx: number, hy: number, z0: number, z1: number, a = 0, what?: string): BbBayShape => ({ cx, cy, hx, hy, a, z0, z1, what });
/** do two shapes come closer than `pad`? Separating axes in plan (each box's own two), a z gap.
 *  EXPORTED for the RENDER lane's pure-number sweep (`robot/bay`). */
export function bbBayHit(p: BbBayShape, q: BbBayShape, pad: number): boolean {
  if (p.z1 + pad <= q.z0 || q.z1 + pad <= p.z0) return false;
  if (q.r !== undefined || p.r !== undefined) {
    const [b, d] = q.r !== undefined ? [p, q] : [q, p];
    const c = Math.cos(b.a);
    const s = Math.sin(b.a);
    const dx = d.cx - b.cx;
    const dy = d.cy - b.cy;
    const ex = Math.max(0, Math.abs(dx * c + dy * s) - b.hx);
    const ey = Math.max(0, Math.abs(-dx * s + dy * c) - b.hy);
    return Math.hypot(ex, ey) < d.r! + pad;
  }
  for (const ang of [p.a, p.a + Math.PI / 2, q.a, q.a + Math.PI / 2]) {
    const ux = Math.cos(ang);
    const uy = Math.sin(ang);
    const span = (b: BbBayShape): [number, number] => {
      const m = b.cx * ux + b.cy * uy;
      const e = Math.abs(b.hx * (Math.cos(b.a) * ux + Math.sin(b.a) * uy)) + Math.abs(b.hy * (Math.cos(b.a) * uy - Math.sin(b.a) * ux));
      return [m - e, m + e];
    };
    const [a0, a1] = span(p);
    const [b0, b1] = span(q);
    if (a1 + pad <= b0 || b1 + pad <= a0) return false;
  }
  return true;
}
/** a motor as the solver sees it: the box round its gearbox, face to encoder */
function bayMotorShape(m: BbBayMotor): BbBayShape {
  const L = BB_DRIVE_MOTOR.len;
  const R = BB_DRIVE_MOTOR.gearR;
  return bayBox(m.x + (m.ux * L) / 2, m.y + (m.uy * L) / 2, L / 2, R, m.z - R, m.z + R, Math.atan2(m.uy, m.ux));
}
/** a belt drive as the solver sees it: from the inner plate to the motor's face, over the mount
 *  plate's whole outline */
function bayBeltShape(b: BbBayBelt, innerHW: number): BbBayShape {
  const x0 = Math.min(b.x0, b.x1) - BAY_PULLEY_R - 0.3;
  const x1 = Math.max(b.x0, b.x1) + BAY_PULLEY_R + 0.3;
  const yIn = innerHW - BAY_MOUNT_OFF;
  return bayBox((x0 + x1) / 2, (b.sy * (innerHW + yIn)) / 2, (x1 - x0) / 2, BAY_MOUNT_OFF / 2, b.z - BAY_MOUNT_HALF, b.z + BAY_MOUNT_HALF);
}
/** an X-drive motor's bracket as the solver sees it */
function bayBracketShape(m: BbBayMotor): BbBayShape {
  return bayBox(m.x - (m.ux * BAY_BRACKET_T) / 2, m.y - (m.uy * BAY_BRACKET_T) / 2, BAY_BRACKET_T / 2, BAY_BRACKET_HALF, m.z - BAY_BRACKET_DROP, BB_BAY_CEILING, Math.atan2(m.uy, m.ux));
}
/** each drive motor's whole assembly: the motor, and its belt drive (`belts[k]` is `motors[k]`'s)
 *  or its bracket. `own` is the motor's index — one assembly's parts touch each other by design. */
function bayAssemblies(motors: readonly BbBayMotor[], belts: readonly BbBayBelt[], innerHW: number): { own: number; s: BbBayShape }[] {
  const out: { own: number; s: BbBayShape }[] = [];
  motors.forEach((m, k) => {
    out.push({ own: k, s: bayMotorShape(m) });
    if (m.shaft) out.push({ own: k, s: bayBracketShape(m) });
  });
  belts.forEach((b, k) => out.push({ own: k, s: bayBeltShape(b, innerHW) }));
  return out;
}
/** every placed bay item as the solver saw it, by ASSEMBLY (`motor<k>` with its belt drive or
 *  bracket, `hubs` with their standoffs, `battery`): parts of one assembly touch by design, two
 *  assemblies never do. The RENDER lane's sweep checks these pairwise and against
 *  `bbUnderDeckObstacles`. */
export function bbBayShapes(spec: RobotSpec, lay: BbBayLayout): { what: string; s: BbBayShape }[] {
  const innerHW = innerHalfWidth(spec);
  const out: { what: string; s: BbBayShape }[] = [];
  for (const a of bayAssemblies(lay.motors, lay.belts, innerHW)) out.push({ what: `motor${a.own}`, s: a.s });
  for (const b of lay.hubs) out.push({ what: 'hubs', s: bayBox(b.cx, b.cy, b.hx, b.hy, b.z0, b.z0 + b.h) });
  for (const p of lay.standoffs) out.push({ what: 'hubs', s: bayBox(p.x, p.y, HUB_STANDOFF_R, HUB_STANDOFF_R, p.z0, p.z1) });
  if (lay.battery) out.push({ what: 'battery', s: bayBox(lay.battery.cx, lay.battery.cy, lay.battery.hx, lay.battery.hy, lay.battery.z0, lay.battery.z0 + lay.battery.h) });
  return out;
}

/** does any part of the bay show? See the section header. */
export function bbBayShown(spec: RobotSpec): boolean {
  return !spec.imported;
}

/** the bay's ceiling: the deck's underside, less `BB_PROUD` (in) */
export const BB_BAY_CEILING = BB_DECK_Z - BB_DECK_T - BB_PROUD;
/** the bay's floor: the belly pan's top face (in) */
export const BB_BAY_FLOOR = BB_PAN_Z + BB_PAN_T / 2;

/**
 * EVERYTHING UNDER THE DECK THE BAY MUST CLEAR, from the numbers the builders draw by: the belly
 * pan, the cross members, the wheel channels (inner plate outward), a swerve's pods (their whole
 * sweep), an X-drive's omnis, and the intake arms' slices inside the frame (`intakeArmKeepOuts`).
 * Mechanisms on the deck do not reach under it: measured over 720 High builds (5 drivetrains × 3
 * sizes × 3 intakes × 4 mounts × 4 launcher/lift sets), the intake arms are the only part that
 * does, 1.1 in deep at the frame's sides and above z 3.6. EXPORTED for the RENDER lane.
 */
export function bbUnderDeckObstacles(spec: RobotSpec): BbBayShape[] {
  const hl = spec.length / 2;
  const hw = spec.width / 2;
  const innerHW = innerHalfWidth(spec);
  const out: BbBayShape[] = [];
  // the pan, and everything under its top face
  out.push(bayBox(0, 0, hl, hw, -1, BB_BAY_FLOOR, 0, 'pan'));
  // the cross members (`buildFrame`)
  for (const sx of [1, -1] as const) out.push(bayBox(sx * (hl - BB_PLATE_T - BB_RAIL_T / 2), 0, BB_RAIL_T / 2, hw - BB_PLATE_T, BB_BAY_CEILING - BB_RAIL_T, BB_DECK_Z, 0, 'cross'));
  const dt = spec.drivetrain;
  if (dt === 'swerve') {
    for (const [sx, sy] of WHEEL_CORNERS) out.push({ ...bayBox(sx * (hl - BB_POD_INSET), sy * (hw - BB_POD_INSET), 0, 0, 0, BB_DECK_Z, 0, 'pod'), r: BB_POD_INSET });
  } else if (dt === 'xdrive') {
    // `buildWheels`' own placement and cant, in `WHEEL_CORNERS` order
    const ax = Math.max(0.5, hl - BB_XDRIVE_INSET_X);
    const ay = Math.max(0.5, hw - BB_XDRIVE_INSET_Y);
    WHEEL_CORNERS.forEach(([sx, sy], i) => out.push(bayBox(sx * ax, sy * ay, BB_OMNI.r, BB_OMNI.w / 2, 0, 2 * BB_OMNI.r, sx * sy >= 0 ? -Math.PI / 4 : Math.PI / 4, `omni${i}`)));
  } else {
    // the wheel channels, inner plate outward
    for (const sy of [1, -1] as const) out.push(bayBox(0, (sy * (innerHW + hw)) / 2, hl, (hw - innerHW) / 2, -1, BB_DECK_Z, 0, 'channel'));
  }
  for (const k of intakeArmKeepOuts(spec)) out.push(bayBox(k.cx, k.cy, k.hx ?? 0, k.hy ?? 0, k.z0, k.z1, 0, 'intakeArm'));
  return out;
}

/** the drive motors: fixed poses per drivetrain (see `bbBayLayout`), or `null` if any of them hits */
function bayDriveMotors(spec: RobotSpec, obstacles: readonly BbBayShape[]): { motors: BbBayMotor[]; belts: BbBayBelt[] } | null {
  const hl = spec.length / 2;
  const hw = spec.width / 2;
  const innerHW = innerHalfWidth(spec);
  const M = BB_DRIVE_MOTOR;
  const motors: BbBayMotor[] = [];
  const belts: BbBayBelt[] = [];
  const dt = spec.drivetrain;
  if (dt === 'swerve') {
    // a pod carries no motor (owner, 2026-09-19), so each drives its pod through a belt that is not
    // drawn: the motor lies along y on the outer plate's inner face, behind the solid sign land, and
    // clear of the pod's sweep
    const x = Math.min(hl - 2 * BB_POD_INSET - BAY_CLEAR - M.gearR, BB_SIGN_LAND_HALF - M.gearR);
    for (const [sx, sy] of WHEEL_CORNERS) motors.push({ x: sx * x, y: sy * (hw - BB_PLATE_T), z: BB_PLATE_H * 0.5, ux: 0, uy: -sy, shaft: false });
  } else if (dt === 'xdrive') {
    // on each omni's own canted axle, inboard of the wheel, its shaft into the wheel's bore (the
    // wheel is clear of its own motor by the face gap, which is the one pair not tested below)
    const ax = Math.max(0.5, hl - BB_XDRIVE_INSET_X);
    const ay = Math.max(0.5, hw - BB_XDRIVE_INSET_Y);
    for (const [sx, sy] of WHEEL_CORNERS) {
      const ux = -sx / Math.SQRT2;
      const uy = -sy / Math.SQRT2;
      motors.push({ x: sx * ax + ux * BAY_XDRIVE_FACE, y: sy * ay + uy * BAY_XDRIVE_FACE, z: BB_OMNI.r, ux, uy, shaft: true });
    }
  } else {
    // coaxial with each END axle (a tank's middle wheel is driven from its neighbours), face-bolted
    // to the inner plate and pointing inboard — unless the pair on one axle would meet in the
    // middle: then each is set `BAY_STAGGER` off it (left back, right forward, which the pattern
    // turned 180° about z reproduces) on a mount plate, and drives its axle through a belt
    const z = BB_WHEEL_PARTS[wheelKindOf(dt)].r;
    const stagger = 2 * M.len + BAY_CLEAR > 2 * innerHW;
    for (const x of axleXs(spec)) {
      if (Math.abs(x) < 1e-9) continue;
      for (const sy of [1, -1] as const) {
        if (!stagger) motors.push({ x, y: sy * innerHW, z, ux: 0, uy: -sy, shaft: false });
        else {
          const xm = x - sy * BAY_STAGGER;
          motors.push({ x: xm, y: sy * (innerHW - BAY_MOUNT_OFF), z, ux: 0, uy: -sy, shaft: false });
          belts.push({ sy, x0: x, x1: xm, z });
        }
      }
    }
  }
  const parts = bayAssemblies(motors, belts, innerHW);
  // inside the frame — on a channel drivetrain inside the inner plates, which are what the motors
  // and their mounts are bolted to, so the channels themselves are not obstacles to them; and an
  // X-drive's motor clears its own wheel by the bracket's gap rather than by `BAY_CLEAR`
  const side = dt === 'swerve' || dt === 'xdrive' ? hw - BB_PLATE_T : innerHW;
  for (let i = 0; i < parts.length; i++) {
    const { own, s } = parts[i];
    const c = Math.abs(Math.cos(s.a));
    const sn = Math.abs(Math.sin(s.a));
    const ex = s.hx * c + s.hy * sn;
    const ey = s.hx * sn + s.hy * c;
    if (Math.abs(s.cx) + ex > hl - BB_PLATE_T + 1e-6 || Math.abs(s.cy) + ey > side + 1e-6 || s.z1 > BB_BAY_CEILING + 1e-6) return null;
    if (obstacles.some((o) => o.what !== 'channel' && o.what !== `omni${own}` && bbBayHit(s, o, BAY_CLEAR))) return null;
    for (let j = i + 1; j < parts.length; j++) if (parts[j].own !== own && bbBayHit(s, parts[j].s, BAY_CLEAR)) return null;
  }
  return { motors, belts };
}

/** the poses a box is tried at, nearest the bay's centre first: 0.25-in steps out to ±`reach` */
function bayOffsets(reach: number): [number, number][] {
  const out: [number, number][] = [];
  const n = Math.round(reach / 0.25);
  for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) out.push([i * 0.25, j * 0.25]);
  // nearest first; ties go to the smaller |y| (along the chassis), then to +x, then to +y
  return out.sort((a, b) => Math.hypot(a[0], a[1]) - Math.hypot(b[0], b[1]) || Math.abs(a[1]) - Math.abs(b[1]) || b[0] - a[0] || b[1] - a[1]);
}
const BAY_OFFSETS = bayOffsets(3);
/** ...and the battery's, which may sit out by the motors at either end (the Skimmer's does) */
const BAY_OFFSETS_WIDE = bayOffsets(5);

/**
 * WHERE A DRIVE MOTOR OR ITS BELT DRIVE IS BOLTED TO AN INNER SIDE PLATE, in the plate's own (x, z):
 * a lightening hole there would leave a motor's face over a hole — on a 15-in chassis the plate's
 * end holes (r 1.13 at x ±4.83) sat round the motors' whole faces at x ±4.75. High's inner plates
 * leave these solid (`buildFrame`). The layout is
 * needed for the bay anyway, and the cache hands both the same one. EXPORTED for the RENDER lane.
 */
export function bbInnerPlateLands(spec: RobotSpec): { x0: number; x1: number; z0: number; z1: number }[] {
  if (spec.imported || spec.drivetrain === 'swerve' || spec.drivetrain === 'xdrive' || !bbBayShown(spec)) return [];
  const lay = bbBayLayout(spec);
  const innerHW = innerHalfWidth(spec);
  const R = BB_DRIVE_MOTOR.gearR;
  const out = lay.motors.filter((m) => Math.abs(Math.abs(m.y) - innerHW) < 1e-6).map((m) => ({ x0: m.x - R, x1: m.x + R, z0: m.z - R, z1: m.z + R }));
  for (const b of lay.belts) {
    const s = bayBeltShape(b, innerHW);
    out.push({ x0: s.cx - s.hx, x1: s.cx + s.hx, z0: b.z - BAY_MOUNT_HALF, z1: b.z + BAY_MOUNT_HALF });
  }
  return out;
}

const BAY_LAYOUT_CACHE = new Map<string, BbBayLayout>();
/**
 * THE LAYOUT'S CACHE KEY: only what moves anything under the deck — the size, the drivetrain and
 * the mouths (mount, intake preset and kind), which are all `bbUnderDeckObstacles` and the motors
 * read. It was `bbSpecKey`, so a colour, decal or team number change re-ran the whole layout
 * (1.6 ms median, 3.5 worst) for an equal new object. The launcher and the lift stay out: nothing on the deck
 * reaches under it (the RENDER lane sweeps them and asserts the obstacles do not change). An
 * import keys on its whole descriptor, as everywhere. EXPORTED for the RENDER lane.
 */
export function bbBayLayoutKey(spec: RobotSpec): string {
  if (spec.imported) return bbSpecKey(spec);
  return [spec.length, spec.width, spec.drivetrain, bbIntakeMountOf(spec), spec.intake, bbIntakeKindOf(spec)].join('|');
}
/**
 * WHERE EVERYTHING IN THE BAY GOES — pure numbers, cached per build (`bbBayLayoutKey`). EXPORTED
 * for the RENDER lane.
 *
 *  1. THE DRIVE MOTORS, one per driven wheel: on mecanum, tank (its end axles) and butterfly (the
 *     corner set) coaxial with the axle and face-bolted to the inner plate — on a chassis under
 *     14.73 in wide, where an axle's pair would meet, each set `BAY_STAGGER` off its axle on a
 *     mount plate with a belt to it; on X-drive on each omni's canted axle, on a bracket hung
 *     from the deck; on swerve along y on the outer plate. All four or none: an X-drive's four
 *     meet in the middle under 15 in long.
 *  2. THE HUBS AND THE BATTERY, side by side as one pair, as near the middle as the pair goes: the
 *     Control Hub on 6 mm standoffs on the pan with the Expansion Hub on 10 mm standoffs on it,
 *     else the Control Hub alone, else the Control Hub raised on 48 mm standoffs over the motors
 *     (an X-drive). Placed one at a time, a hub took the middle and left the battery no room on any
 *     chassis under ~18 in wide.
 *  3. Where no pair fits, the hubs first and the battery wherever it then goes.
 * Measured over 540 builds (`robot/bay`): motors on every channel and swerve build and on every
 * X-drive 15 in long or more, a Control Hub on all of them, a battery on 92 %. The misses are the 13.5 x 14.5 channel
 * chassis and the 14.5-in-wide X-drives; nothing is forced in.
 */
export function bbBayLayout(spec: RobotSpec): BbBayLayout {
  const key = bbBayLayoutKey(spec);
  const hit = BAY_LAYOUT_CACHE.get(key);
  if (hit) return hit;
  const obstacles = bbUnderDeckObstacles(spec);
  const drive = bayDriveMotors(spec, obstacles) ?? { motors: [], belts: [] };
  const innerHW = innerHalfWidth(spec);
  const C = BAY_CLEAR;
  // everything a hub or the battery must clear, each with its plan bounds for a cheap first test
  const avoid = [...obstacles.filter((o) => o.z1 > BB_BAY_FLOOR + 1e-6), ...bayAssemblies(drive.motors, drive.belts, innerHW).map((a) => a.s)].map(
    (o) => {
      const ex = o.r ?? o.hx * Math.abs(Math.cos(o.a)) + o.hy * Math.abs(Math.sin(o.a));
      const ey = o.r ?? o.hx * Math.abs(Math.sin(o.a)) + o.hy * Math.abs(Math.cos(o.a));
      return { o, x0: o.cx - ex, x1: o.cx + ex, y0: o.cy - ey, y1: o.cy + ey };
    },
  );
  const panHX = bbPanLength(spec) / 2;
  /** an axis-aligned box: on the pan, under the ceiling, clear of everything */
  const fits = (s: BbBayShape): boolean => {
    if (Math.abs(s.cx) + s.hx > panHX - C + 1e-9 || Math.abs(s.cy) + s.hy > innerHW - C + 1e-9 || s.z1 > BB_BAY_CEILING - C + 1e-9) return false;
    for (const q of avoid) {
      if (s.cx + s.hx + C <= q.x0 || q.x1 + C <= s.cx - s.hx || s.cy + s.hy + C <= q.y0 || q.y1 + C <= s.cy - s.hy) continue;
      if (bbBayHit(s, q.o, C)) return false;
    }
    return true;
  };
  const H = BB_HUB;
  type Stack = { shapes: BbBayShape[]; hubs: BbBayBox[]; standoffs: BbBayLayout['standoffs'] };
  /** the hub stack centred at (cx, cy): solid from the pan up — or, raised over an X-drive's
   *  motors, a hub on four standoffs that alone reach the pan */
  const stackAt = (mode: 'stack' | 'single' | 'raised', along: boolean, cx: number, cy: number): Stack => {
    const z0 = BB_BAY_FLOOR + (mode === 'raised' ? HUB_STANDOFF_TALL : HUB_STANDOFF_LOW);
    const hx = (along ? H.l : H.w) / 2;
    const hy = (along ? H.w : H.l) / 2;
    const px = (along ? H.holeL : H.holeW) / 2;
    const py = (along ? H.holeW : H.holeL) / 2;
    const holes: [number, number][] = [
      [cx + px, cy + py],
      [cx - px, cy + py],
      [cx + px, cy - py],
      [cx - px, cy - py],
    ];
    const hubs: BbBayBox[] = [{ cx, cy, z0, hx, hy, h: H.h }];
    const standoffs = holes.map(([x, y]) => ({ x, y, z0: BB_BAY_FLOOR, z1: z0 }));
    if (mode === 'stack') {
      const z2 = z0 + H.h + HUB_STANDOFF_MID;
      hubs.push({ cx, cy, z0: z2, hx, hy, h: H.h });
      standoffs.push(...holes.map(([x, y]) => ({ x, y, z0: z0 + H.h, z1: z2 })));
    }
    const top = hubs[hubs.length - 1].z0 + H.h;
    const shapes =
      mode === 'raised'
        ? [bayBox(cx, cy, hx, hy, z0, top), ...holes.map(([x, y]) => bayBox(x, y, HUB_STANDOFF_R, HUB_STANDOFF_R, BB_BAY_FLOOR, z0))]
        : [bayBox(cx, cy, hx, hy, BB_BAY_FLOOR, top)];
    return { shapes, hubs, standoffs };
  };
  const batteryAt = (along: boolean, cx: number, cy: number): BbBayBox => ({
    cx,
    cy,
    z0: BB_BAY_FLOOR,
    hx: (along ? BB_BATTERY.l : BB_BATTERY.w) / 2,
    hy: (along ? BB_BATTERY.w : BB_BATTERY.l) / 2,
    h: BB_BATTERY.h,
  });
  const batteryShape = (b: BbBayBox): BbBayShape => bayBox(b.cx, b.cy, b.hx, b.hy, b.z0, b.z0 + b.h);
  const MODES = ['stack', 'single', 'raised'] as const;
  // whether each part fits anywhere on its own: a pair is not tried round a part that does not
  // (an X-drive's motors leave no room for a low stack, which was 50 ms of pairs on a narrow one)
  const memo = new Map<string, boolean>();
  const anywhere = (k: string, test: (dx: number, dy: number) => boolean, offsets = BAY_OFFSETS): boolean => {
    let v = memo.get(k);
    if (v === undefined) memo.set(k, (v = offsets.some(([dx, dy]) => test(dx, dy))));
    return v;
  };
  let stack: Stack | null = null;
  let battery: BbBayBox | null = null;
  // ── THE HUBS AND THE BATTERY TOGETHER, side by side, the pair as near the centre as it goes. A
  // hub placed first at the centre leaves no room for the battery on any chassis under ~18 in
  // wide, though the two fit side by side on all of them.
  pairs: for (const mode of MODES) {
    for (const hubAlong of [true, false]) {
      if (!anywhere(`h${mode}${hubAlong}`, (dx, dy) => stackAt(mode, hubAlong, dx, dy).shapes.every(fits))) continue;
      for (const batAlong of [true, false]) {
        if (!anywhere(`b${batAlong}`, (dx, dy) => fits(batteryShape(batteryAt(batAlong, dx, dy))), BAY_OFFSETS_WIDE)) continue;
        for (const [sx, sy] of [
          [0, 1],
          [0, -1],
          [1, 0],
          [-1, 0],
        ] as const) {
          // the battery's centre off the hub's, then the pair's own centre off the hub's
          const h0 = stackAt(mode, hubAlong, 0, 0).hubs[0];
          const b0 = batteryAt(batAlong, 0, 0);
          const bx = sx * (h0.hx + C + b0.hx);
          const by = sy * (h0.hy + C + b0.hy);
          const mx = (Math.min(-h0.hx, bx - b0.hx) + Math.max(h0.hx, bx + b0.hx)) / 2;
          const my = (Math.min(-h0.hy, by - b0.hy) + Math.max(h0.hy, by + b0.hy)) / 2;
          // a pair longer or wider than the pan fits at no offset
          if (Math.max(h0.hx, bx + b0.hx) - mx > panHX - C || Math.max(h0.hy, by + b0.hy) - my > innerHW - C) continue;
          for (const [dx, dy] of BAY_OFFSETS) {
            const b = batteryAt(batAlong, dx - mx + bx, dy - my + by);
            if (!fits(batteryShape(b))) continue;
            const st = stackAt(mode, hubAlong, dx - mx, dy - my);
            if (!st.shapes.every(fits)) continue;
            stack = st;
            battery = b;
            break pairs;
          }
        }
      }
    }
  }
  // ── ...ELSE EACH ON ITS OWN: the hubs first, then the battery round them
  if (!stack) {
    hubs: for (const mode of MODES) {
      for (const along of [true, false]) {
        for (const [dx, dy] of BAY_OFFSETS) {
          const st = stackAt(mode, along, dx, dy);
          if (st.shapes.every(fits)) {
            stack = st;
            break hubs;
          }
        }
      }
    }
    const taken = stack?.shapes ?? [];
    bat: for (const along of [true, false]) {
      for (const [dx, dy] of BAY_OFFSETS_WIDE) {
        const b = batteryAt(along, dx, dy);
        const s = batteryShape(b);
        if (fits(s) && !taken.some((t) => bbBayHit(s, t, C))) {
          battery = b;
          break bat;
        }
      }
    }
  }
  const hubs = stack?.hubs ?? [];
  const standoffs = stack?.standoffs ?? [];
  const out: BbBayLayout = { motors: drive.motors, belts: drive.belts, hubs, battery, standoffs };
  if (BAY_LAYOUT_CACHE.size >= 64) BAY_LAYOUT_CACHE.delete(BAY_LAYOUT_CACHE.keys().next().value!);
  BAY_LAYOUT_CACHE.set(key, out);
  return out;
}

/** steps round a bay motor: a multiple of four, so it reaches its true radius on each axis */
const BAY_MOTOR_SEG = 20;
/** a 5203's two halves along +x from its mounting face (x = 0): the bare gearbox (and, where it is
 *  in the open, the output shaft ahead of the face), and the black can with its encoder cover */
function driveMotorProfiles(shaft: boolean): { metal: THREE.BufferGeometry[]; can: THREE.BufferGeometry[] } {
  const M = BB_DRIVE_MOTOR;
  const c = 0.02;
  const metal = [
    turnedPart(
      [
        [0, 0],
        [0, M.gearR - c],
        [c, M.gearR],
        [M.gearL - 0.03, M.gearR],
        [M.gearL, M.canR],
      ],
      BAY_MOTOR_SEG,
    ),
  ];
  if (shaft) {
    metal.push(
      turnedPart(
        [
          [-M.shaftL, 0],
          [-M.shaftL, M.shaftR],
          [0, M.shaftR],
        ],
        12,
      ),
    );
  }
  const can = [
    turnedPart(
      [
        [M.gearL, M.canR],
        [M.len - M.encL - 0.03, M.canR],
        [M.len - M.encL, M.canR - 0.03],
        [M.len - M.encL, M.encR],
        [M.len - 0.03, M.encR],
        [M.len, M.encR - 0.03],
        [M.len, 0],
      ],
      BAY_MOTOR_SEG,
    ),
  ];
  return { metal, can };
}

const HUB_CASE = '#1e2126';
const HUB_LABEL = '#d5dae0';
const PACK = '#2f4f86';
const PACK_LABEL = '#dfe3e8';
const STRAP = '#0f1216';
/** the pan's plate: a darker floor than the powder coat it lies on, so the bay reads as a well */
const BAY_LINER = '#3a424e';
export const BAY_LINER_T = 0.03;
/** JST-VH / PH housings, natural nylon — the motor and sensor ports along a hub's long sides */
const HUB_PORTS = '#cfc9bb';

/** THE BAY'S MESHES (High): the motors' bare gearboxes, their
 *  cans, the hub cases with the battery, the standoffs, the port strips — and on a
 *  staggered build its belts and mount plates. None casts a shadow. */
function buildBay(spec: RobotSpec, id: number): THREE.Mesh[] {
  // called on High only (`ROBOT_LOD.bay`, in `buildRobotGroupParts`)
  if (!bbBayShown(spec)) return [];
  const lay = bbBayLayout(spec);
  const f = (v: number): string => v.toFixed(3);
  const out: THREE.Mesh[] = [];
  const add = (name: string, geo: THREE.BufferGeometry, mat: THREE.Material, family: RobotFamily): void => {
    const m = tag(new THREE.Mesh(geo, mat), family);
    m.name = `robot:${id}:bay:${name}`;
    // under the deck: the physical twin occludes its view of the room (`renderSurfaceRobots.ts`)
    m.userData.bbEnclosed = true;
    out.push(m);
  };
  // a motor's parts, turned from +x onto its axis and moved to its face
  const place = (g: THREE.BufferGeometry, m: BbBayMotor): THREE.BufferGeometry => g.rotateZ(Math.atan2(m.uy, m.ux)).translate(m.x, m.y, m.z);
  if (lay.motors.length) {
    const mk = lay.motors.map((m) => `${f(m.x)},${f(m.y)},${f(m.z)},${f(m.ux)},${f(m.uy)}${m.shaft ? 's' : ''}`).join('/');
    add('gearbox', framePart(`bay:gear|${mk}`, () => lay.motors.flatMap((m) => driveMotorProfiles(m.shaft).metal.map((g) => place(g, m)))), solidMat(SCREW, 0.45, 0.5), 'steel');
    add('motor', framePart(`bay:can|${mk}`, () => lay.motors.flatMap((m) => driveMotorProfiles(false).can.map((g) => place(g, m)))), solidMat(MOTOR, 0.5, 0.4), 'dark');
  }
  if (lay.belts.length) {
    const innerHW = innerHalfWidth(spec);
    const bk = lay.belts.map((b) => `${b.sy},${f(b.x0)},${f(b.x1)},${f(b.z)}`).join('/');
    const yBelt = innerHW - 0.1 - BAY_PULLEY_W / 2;
    add(
      'belt',
      framePart(`bay:belt|${f(innerHW)}|${bk}`, () =>
        lay.belts.flatMap((b) => {
          const parts: THREE.BufferGeometry[] = [];
          for (const x of [b.x0, b.x1]) parts.push(new THREE.CylinderGeometry(BAY_PULLEY_R, BAY_PULLEY_R, BAY_PULLEY_W, 20).translate(x, b.sy * yBelt, b.z));
          // two equal pulleys: the belt's runs are straight, over the top and under the bottom
          for (const s of [1, -1] as const) {
            parts.push(new THREE.BoxGeometry(Math.abs(b.x1 - b.x0), BAY_PULLEY_W - 0.04, BAY_BELT_T).translate((b.x0 + b.x1) / 2, b.sy * yBelt, b.z + s * (BAY_PULLEY_R + BAY_BELT_T / 2)));
          }
          return parts;
        }),
      ),
      solidMat(SWEEPER, 0.6, 0.2),
      'belt',
    );
  }
  // the aluminium the motors are mounted on: a staggered pair's mount plates and their standoffs,
  // and an X-drive motor's bracket
  const brackets = lay.motors.filter((m) => m.shaft);
  if (lay.belts.length || brackets.length) {
    const innerHW = innerHalfWidth(spec);
    const bk = lay.belts.map((b) => `${b.sy},${f(b.x0)},${f(b.x1)},${f(b.z)}`).join('/');
    const mk = brackets.map((m) => `${f(m.x)},${f(m.y)},${f(m.z)},${f(m.ux)},${f(m.uy)}`).join('/');
    add(
      'mount',
      framePart(`bay:mount|${f(innerHW)}|${bk}|${mk}`, () => {
        const parts: THREE.BufferGeometry[] = [];
        for (const b of lay.belts) {
          const s = bayBeltShape(b, innerHW);
          const yPlate = innerHW - BAY_MOUNT_OFF + BAY_MOUNT_T / 2;
          parts.push(chamferBoxAt(s.hx * 2, BAY_MOUNT_T, BAY_MOUNT_HALF * 2, s.cx, b.sy * yPlate, b.z, 0.02));
          // four standoffs from the inner plate to the mount plate, above and below the belt
          const len = BAY_MOUNT_OFF - BAY_MOUNT_T;
          for (const x of [b.x0, b.x1]) {
            for (const dz of [BAY_MOUNT_STANDOFF_DZ, -BAY_MOUNT_STANDOFF_DZ]) {
              parts.push(new THREE.CylinderGeometry(BAY_MOUNT_STANDOFF_R, BAY_MOUNT_STANDOFF_R, len, 8, 1, true).translate(x, b.sy * (innerHW - len / 2), b.z + dz));
            }
          }
        }
        for (const m of brackets) {
          const s = bayBracketShape(m);
          parts.push(chamferBox(BAY_BRACKET_T, BAY_BRACKET_HALF * 2, s.z1 - s.z0, 0.02).rotateZ(s.a).translate(s.cx, s.cy, (s.z0 + s.z1) / 2));
        }
        return parts;
      }),
      solidMat(ALU, 0.45, 0.35),
      'alu',
    );
  }
  const boxes = [...lay.hubs, ...(lay.battery ? [lay.battery] : [])];
  if (boxes.length) {
    const bk = boxes.map((b) => `${f(b.cx)},${f(b.cy)},${f(b.z0)},${f(b.hx)},${f(b.hy)}`).join('/');
    // the liner is the pan's size, so the pan is in the key: two chassis can share the same boxes
    add(
      'hub',
      framePart(`bay:case|${bk}|${lay.battery ? 'b' : ''}|${f(bbPanLength(spec))},${f(innerHalfWidth(spec))}`, () => {
        // one mesh in several colours (`mixMat`): the pan's plate, the cases and the pack
        const innerHW = innerHalfWidth(spec);
        const parts: THREE.BufferGeometry[] = [paint(new THREE.PlaneGeometry(bbPanLength(spec) - 0.1, innerHW * 2 - 0.1).translate(0, 0, BB_BAY_FLOOR + BAY_LINER_T), BAY_LINER)];
        const label = (b: { cx: number; cy: number; z0: number; h: number }, hx: number, hy: number, c: string, up = BB_PROUD): void => {
          parts.push(paint(new THREE.PlaneGeometry(hx * 2, hy * 2).translate(b.cx, b.cy, b.z0 + b.h + up), c));
        };
        for (const b of lay.hubs) {
          parts.push(paint(chamferBoxAt(b.hx * 2, b.hy * 2, b.h, b.cx, b.cy, b.z0 + b.h / 2, 0.06), HUB_CASE));
          label(b, b.hx * 0.62, b.hy * 0.62, HUB_LABEL);
          label(b, b.hx * 0.36, b.hy * 0.2, HUB_CASE, 2 * BB_PROUD);
        }
        if (lay.battery) {
          const b = lay.battery;
          parts.push(paint(chamferBoxAt(b.hx * 2, b.hy * 2, b.h, b.cx, b.cy, b.z0 + b.h / 2, 0.08), PACK));
          label(b, b.hx * 0.72, b.hy * 0.72, PACK_LABEL);
          // the strap over it, across its short side
          const long = b.hx > b.hy;
          for (const s of [0.42, -0.42]) {
            const w = 0.36;
            // clear of the pack's label above and its underside below
            parts.push(paint(chamferBoxAt(long ? w : b.hx * 2 + 0.1, long ? b.hy * 2 + 0.1 : w, b.h + 1.5 * BB_PROUD, b.cx + (long ? s * b.hx * 2 * 0.72 : 0), b.cy + (long ? 0 : s * b.hy * 2 * 0.72), b.z0 + BB_PROUD + (b.h + 1.5 * BB_PROUD) / 2, 0.03), STRAP));
          }
        }
        for (const s of lay.standoffs) {
          parts.push(paint(new THREE.CylinderGeometry(HUB_STANDOFF_R, HUB_STANDOFF_R, s.z1 - s.z0, 6, 1, true).rotateX(Math.PI / 2).translate(s.x, s.y, (s.z0 + s.z1) / 2), SCREW));
        }
        return parts;
      }),
      mixMat(),
      'nylon',
    );
    if (lay.hubs.length) {
      add(
        'ports',
        framePart(`bay:ports|${bk}`, () =>
          lay.hubs.flatMap((b) => {
            // a strip of connector housings along each long side, under the case's top edge and
            // `HUB_PORT_PROUD` proud of its face (closer and the two faces are within the depth
            // buffer's 0.023 in at the orbit camera's reach)
            const along = b.hx > b.hy;
            const len = (along ? b.hx : b.hy) * 2 - 2 * HUB_PORT_INSET;
            const off = (along ? b.hy : b.hx) + HUB_PORT_PROUD - HUB_PORT_T / 2;
            const z = b.z0 + b.h - HUB_PORT_DROP;
            return ([1, -1] as const).map((s) =>
              along
                ? chamferBoxAt(len, HUB_PORT_T, HUB_PORT_H, b.cx, b.cy + s * off, z, 0.015)
                : chamferBoxAt(HUB_PORT_T, len, HUB_PORT_H, b.cx + s * off, b.cy, z, 0.015),
            );
          }),
        ),
        solidMat(HUB_PORTS, 0.6, 0.0),
        'nylon',
      );
    }
  }
  return out;
}

// ── registered with the scene chunk as this module loads (`bbLoadBay`) ─────────────────────────
bbRegisterBay({ build: buildBay, lands: bbInnerPlateLands, deck: kitDeck, dress: dressRobot, held: poseHeld });

import type { RobotSpec } from '../../../types';
import {
  BB3_MOUTH_SLOT_Z,
  BB_DECK_Z,
  BB_HOOD_DEFAULT_DEG,
  BB_POLLEN_R,
  BB_RAMP_PIVOT_BACK,
  BB_RAMP_PIVOT_Z,
  BB_SIDE_ROLLER_H,
  BB_SIDE_ROLLER_OUT,
  BB_SIDE_ROLLER_R,
  BB_SIDE_ROLLER_Z,
  bbBodyLift,
  bbMechEnvelopes,
  bbUpperBody,
  bbUpperDeckZ,
} from '../config';
import { BB_ARM_IN, BB_ARM_T, BB_TUBES_REACH, bbIntakeRoller, bbTubes, type BbIntakeRoller } from '../intakeWheels';
import { bbIntakeKindOf, bbIsTurreted, bbLauncherOf, bbNectarRejectOf, bbRampOnEdge } from '../mechs';
import { bbMouthFrame, type BbEdge } from '../mounts';
import { bbDumperStand } from '../deck';
import { bbShooterEdgeOf } from '../mounts';
import { bbBodyRun, bbChassisKeepOuts } from '../parts';
import { bbMouths } from '../robot';
import { BB_RAKE_X, BB_RAKE_Z, bbBodyLayout, bbRakes } from './renderBody';

/**
 * THE INTAKE'S LAYOUT AND ITS POSES, as plain numbers: `renderRobots.ts` (Low), `renderKitIntake.ts` (High)
 * and the RENDER lane all read this.
 *
 * ONE MACHINE, after the 2026-27 robots, and ONE CARRIAGE: two side arms carry the front roller, the SECOND
 * STAGE (the wheels that pass an element up into the body), and a front bar or a guard sheet. The second
 * stage's axle hangs on a short LINK a side from the body, and every motion raises that link as it tips the
 * carriage about the axle, so both stages rise together (owner, 2026-12-26: "Only one intake stage is lifting
 * up. Both should be."). The drive comes in at the link's fixed end, so each belt keeps its length at every
 * angle; its motor and the servo that lifts it are in the body. It is
 *  · FOLDED up inside the starting cube before the match;
 *  · LIFTED whole and level while the hopper is full;
 *  · FLOATED up by an element under the roller (`stageFloat`), and dropped back down.
 *
 * Everything is in the mouth's frame (`bbMouthFrame`): x out of the robot, y along the edge, z up.
 */
type Pt = [number, number];

/** planes across the mouth, as [outer, inner] distances in from its edge. The body's side plate
 *  stands in 0.30 to 0.46; outboard of it is the FLOWER ramp's own arm */
export const Y_LUG = [0.46, 0.62] as const;
export const Y_BAR_ARM = [0.48, 0.6] as const;
export const Y_ARM = [BB_ARM_IN, BB_ARM_IN + BB_ARM_T] as const;
/** a link, inside its arm */
export const Y_LINK = [0.8, 0.88] as const;
/** the belt to the roller, and the one before it: inside the +y arm */
export const Y_BELT = [0.9, 1.06] as const;
export const Y_BELT_IN = [1.1, 1.26] as const;
/** a servo's body, 40 × 20 × 40 mm, its flange 54 mm, its shaft 10 mm off the middle (in) */
export const SERVO = { l: 1.575, w: 0.787, h: 1.43, flange: 2.14, off: 0.39 } as const;
/** the least air between a roller's circle and any part it does not carry (in) */
export const BB_ROLLER_CLEAR = 0.1;
/** the stage's stop above its working height (rad) */
const MAX_FLOAT = 0.42;
/** the links swing the carriage up like a four-bar, their belts holding it nearly level: how far they take the
 *  second stage's axle (in), and how far the carriage tips on them meanwhile (rad), the least that lets the
 *  roller up `ROLLER_RISE` (in) */
const LINK_RISE = 1.5;
const LINK_MAX = 1.6;
const LINK_TILT = [0.11, 0.2, 0.3, MAX_FLOAT] as const;
const ROLLER_RISE = 1.9;
const STAGE2_RISE = 1.4;
/** the links' angle at the end of the fold: the first that will do */
const FOLD_RAISE = [1.3, 1.05, 0.8, 0.65, 0.5, 0.35, 0.25, 0.15, 0.08] as const;
/** how far the link's fixed end is behind the second stage's axle and above it (in): the higher, the further
 *  back a sloped body lets it stand; the lower, the less the carriage comes forward as it rises */
const LINK_BACK = 1.5;
const LINK_UP = [0.9, 0.4, 0, -0.35] as const;
/** how far an element is squeezed by the wheel over it (in) */
const SQUEEZE = 0.1;
/** the second stage's wheels, and the guard sheet's gap and thickness */
export const STAGE2_R = 24 / 25.4;
export const GUARD_GAP = 0.1;
export const GUARD_SHEET_T = 0.06;
/** a NECTAR bar: its radius, its height when down and how far past the tip line it stands. Its underside
 *  is 3.0 in up: a 2.8-in POLLEN passes, a 3.6-in NECTAR does not */
export const BAR_R = 0.25;
const BAR_Z = 3.25;
const BAR_PAST_TIP = 0.4;

export interface BbIntakeLay extends BbIntakeRoller {
  edge: BbEdge;
  /** the frame's face, the tip line, the mouth's half-width */
  rail: number;
  tip: number;
  half: number;
  /** a front or back mouth, between the wheel pods */
  end: boolean;
  /** an import: the arms and what they carry, nothing inside its hull */
  bare: boolean;
  /** the second stage's axle, down, which the carriage tips about */
  px: number;
  pz: number;
  /** the links' fixed end, behind it and above, and how far a link is raised at the stop and at the end
   *  of the fold (rad). An import has none (its length is 0) and tips about a fixed line */
  lx: number;
  lz: number;
  float: number;
  raise: number;
  /** how far the carriage is tipped at the stop (rad) */
  tilt: number;
  /** the share of that tip it needs to clear the frame when a full hopper lifts it: 0, level, where it can */
  level: number;
  /** the roller's axle, down */
  ax: number;
  az: number;
  /** flexible tubes on a shaft between the roller and the second stage, on a mouth deep enough */
  mid: { x: number; z: number; r: number } | null;
  /** two mouths or two turret heads on this robot: High spends fewer triangles on each */
  plain: boolean;
  /** it stays down before the match: ridden up, with no room to fold, it would stand out of the 18 in cube */
  park: boolean;
  /** the flat bar across the front, of a POLLEN-only intake: its front face, underside and top */
  bar: { x: number; z0: number; z1: number } | null;
  /** the steel rod that ties the two arms behind the guard */
  rod: [number, number] | null;
  /** the curved guard over the front of the big wheels: its first and last angle round the axle */
  guard: [number, number] | null;
  /** the second stage's wheels across the mouth */
  feed: number[] | null;
  /** what else swings on this mouth */
  swing: 'ramp' | 'bar' | null;
  side: boolean;
  /** the FLOWER ramp's pivot */
  rx: number;
  rz: number;
  /** how far the stage folds up (rad), and how far past the frame's face it still stands then */
  fold: number;
  out: number;
  /** how far it may ride up (`stagePose`): its stop, or what stands over the mouth */
  lift: number;
  /** how far forward the FLOWER ramp leans when it is folded, for a turret's head to turn behind it */
  lean: number;
}

type Hinge = Pick<BbIntakeLay, 'px' | 'pz' | 'lx' | 'lz'>;
/** WHERE A CARRIAGE IS: its links raised `link` and the carriage tipped `tip` (rad) */
export interface StagePose {
  link: number;
  tip: number;
}
/**
 * ITS TWO MOVES, and both at once. Ridden up over an element by `lift` (`MAX_FLOAT` is its stop) the links do
 * the work and the carriage stays nearly level, so BOTH STAGES RISE TOGETHER (owner, 2026-12-26: "Only one intake
 * stage is lifting up. Both should be."). Folded, by `fold` rad, it tips up on them as they rise. Lifted by
 * `full`, on the same scale as `lift`, it rises LEVEL (but for `level`): both stages by the same amount, and no further out past
 * the solid's own front, for a robot stops with that against a wall or another robot.
 */
export function stagePose(L: Pick<BbIntakeLay, 'raise' | 'float' | 'tilt' | 'level'>, fold: number, lift = 0, full = 0): StagePose {
  return { link: Math.max(L.raise * Math.min(1, fold / 0.7), (L.float * Math.max(lift, full)) / MAX_FLOAT), tip: Math.max(fold, (L.tilt * Math.max(lift, full * L.level)) / MAX_FLOAT) };
}
/** `k` (0 to 1) of the way to stowed: folded, or where nothing over it lets it fold, ridden up to its stop */
export const stowAt = (L: Pick<BbIntakeLay, 'fold' | 'lift'>, k: number): [fold: number, lift: number] => (L.fold > 0 ? [L.fold * k, 0] : [0, L.lift * k]);
/** the second stage's axle then */
export function hingeAt(L: Hinge, p: StagePose): Pt {
  const [dx, dz, c, s] = [L.px - L.lx, L.pz - L.lz, Math.cos(p.link), Math.sin(p.link)];
  return [L.lx + dx * c - dz * s, L.lz + dx * s + dz * c];
}
/** a point of the carriage then */
export function stageAt(L: Hinge, x: number, z: number, p: StagePose): Pt {
  const [dx, dz, c, s] = [x - L.px, z - L.pz, Math.cos(p.tip), Math.sin(p.tip)];
  const [hx, hz] = hingeAt(L, p);
  return [hx + dx * c - dz * s, hz + dx * s + dz * c];
}
/** ...and the point of it, down, that is at (x, z) then */
export function stageFrom(L: Hinge, x: number, z: number, p: StagePose): Pt {
  const [hx, hz] = hingeAt(L, p);
  const [dx, dz, c, s] = [x - hx, z - hz, Math.cos(p.tip), Math.sin(p.tip)];
  return [L.px + dx * c + dz * s, L.pz - dx * s + dz * c];
}

/** a NECTAR bar's arm: its length, and its angle round the roller's axle down and parked (rad) */
export function nectarBar(L: Pick<BbIntakeLay, 'tip' | 'ax' | 'az'>): { len: number; down: number; up: number } {
  const dx = L.tip + BAR_PAST_TIP - L.ax;
  const dz = BAR_Z - L.az;
  return { len: Math.hypot(dx, dz), down: Math.atan2(dz, dx), up: (52 * Math.PI) / 180 };
}

/** the convex hull of `pts`, counter-clockwise */
export function hull(pts: readonly Pt[]): Pt[] {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (q: readonly Pt[]): Pt[] => {
    const o: Pt[] = [];
    for (const c of q) {
      while (o.length > 1 && (o[o.length - 1][0] - o[o.length - 2][0]) * (c[1] - o[o.length - 2][1]) - (o[o.length - 1][1] - o[o.length - 2][1]) * (c[0] - o[o.length - 2][0]) <= 1e-9) o.pop();
      o.push(c);
    }
    return o.slice(0, -1);
  };
  return [...half(p), ...half(p.reverse())];
}
/** `pts`, and points no further apart than `d` along their hull's edges */
const dense = (pts: readonly Pt[], d: number): Pt[] => {
  const h = hull(pts);
  return [...pts.filter((p) => !h.includes(p)), ...h.flatMap((a, i): Pt[] => {
    const b = h[(i + 1) % h.length];
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / d));
    return Array.from({ length: n }, (_, k): Pt => [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
  })];
};
/** is `p` inside the convex `h`, or within 0.08 in of it? */
const within = (h: readonly Pt[], [x, z]: Pt): boolean =>
  h.every(([ax, az], i) => {
    const [bx, bz] = h[(i + 1) % h.length];
    return ((bx - ax) * (z - az) - (bz - az) * (x - ax)) / (Math.hypot(bx - ax, bz - az) || 1) > -0.08;
  });
/** the corners of the FLOWER ramp folded up, from its pivot: its sheet, its side rails, its arms' feet */
const RAMP_FOLDED: readonly Pt[] = [[1.97, 4.5], [1.66, 4.32], [0.5, 5.2], [-0.1, 6.95], [0.12, 6.95]];
const ring = (x: number, z: number, r: number, n: number): Pt[] => Array.from({ length: n }, (_, i): Pt => [x + r * Math.cos((2 * Math.PI * i) / n), z + r * Math.sin((2 * Math.PI * i) / n)]);

export const PIVOT_HUB_R = 0.5;
export const LINK_HUB_R = 0.42;
/** the NECTAR bar's gear on the roller's shaft and the pinion on its servo: pitch radii (in) */
export const BAR_GEAR = 0.68;
export const BAR_PINION = 0.42;
/** the servo that swings the NECTAR bar: its shaft, over the roller's axle square to the arm */
export function barServo(L: BbIntakeLay): Pt {
  const d = Math.hypot(L.ax - L.px, L.az - L.pz);
  const k = (BAR_GEAR + BAR_PINION) / d;
  return [L.ax - (L.az - L.pz) * k, L.az + (L.ax - L.px) * k];
}
/** the lowest a side arm reaches: over what this intake takes, at the mouth's open ends */
export const armFloor = (L: Pick<BbIntakeLay, 'mixed' | 'side'>): number => (L.mixed || L.side ? BB3_MOUTH_SLOT_Z + 0.02 : 2 * BB_POLLEN_R + 0.15);

/** ONE SIDE ARM's outline (x, z), counter-clockwise, `n` steps round a circle: the hull of
 *  both axles' bosses and what it carries, cut off flat at `armFloor` */
export function armOutline(L: BbIntakeLay, n: number): Pt[] {
  const p: Pt[] = [...ring(L.px, L.pz, PIVOT_HUB_R, n), ...ring(L.ax, L.az, 0.42, n)];
  if (L.guard) p.push(...ring(L.ax, L.az, L.r + GUARD_GAP + GUARD_SHEET_T + 0.04, 2 * n).filter(([x]) => x < L.tip - 0.02));
  if (L.rod) p.push(...ring(...L.rod, 0.24, n));
  if (L.mid) p.push(...ring(L.mid.x, L.mid.z, 0.36, n));
  if (L.bar) p.push([L.bar.x - 0.12, L.bar.z0], [L.bar.x - 0.12, L.bar.z1]);
  if (L.side && !L.bar) p.push([L.tip - 0.2, BB3_MOUTH_SLOT_Z + 0.02]);
  const z = armFloor(L);
  const h = cut(hull(p), 0, 1, z);
  if (L.bare || L.px > L.rail - 0.6) return h;
  // ...and clear of the top corner of the frame under it: cut along the line from that corner that
  // touches the hinge's hub
  const [dx, dz] = [L.px - (L.rail + 0.1), L.pz - (BB_DECK_Z + 0.12)];
  const d = Math.hypot(dx, dz);
  const a = Math.atan2(dz, dx) + Math.asin(Math.min(1, PIVOT_HUB_R / d));
  const [nx, nz] = [Math.sin(a), -Math.cos(a)];
  return L.podsCut ? h : cut(h, nx, nz, nx * (L.rail + 0.1) + nz * (BB_DECK_Z + 0.12));
}
/** the part of the convex `h` where n·p ≥ c */
function cut(h: readonly Pt[], nx: number, nz: number, c: number): Pt[] {
  return h.flatMap((a, i): Pt[] => {
    const b = h[(i + 1) % h.length];
    const [u, v] = [nx * a[0] + nz * a[1] - c, nx * b[0] + nz * b[1] - c];
    const out: Pt[] = u >= 0 ? [a] : [];
    if (u >= 0 !== v >= 0) out.push([a[0] + ((b[0] - a[0]) * u) / (u - v), a[1] + ((b[1] - a[1]) * u) / (u - v)]);
    return out;
  });
}

/** the outline of everything the carriage carries across the mouth, down, for the fold's own clearance (its
 *  second stage's wheels aside, which stand between what is in the way) */
function stagePoints(L: BbIntakeLay): Pt[] {
  const p = ring(L.ax, L.az, L.r, 24);
  if (L.guard) for (let i = 0; i <= 8; i++) {
    const a = L.guard[0] + ((L.guard[1] - L.guard[0]) * i) / 8;
    p.push([L.ax + (L.r + 0.18) * Math.cos(a), L.az + (L.r + 0.18) * Math.sin(a)]);
  }
  if (L.mid) p.push(...ring(L.mid.x, L.mid.z, L.mid.r, 16));
  if (L.rod) p.push(...ring(...L.rod, 0.14, 8));
  if (L.bar) p.push([L.bar.x, L.bar.z0], [L.bar.x, L.bar.z1]);
  if (L.side) for (const s of [-1, 1]) for (const z of [BB_SIDE_ROLLER_Z - BB_SIDE_ROLLER_H / 2, BB3_MOUTH_SLOT_Z]) p.push([L.tip + BB_SIDE_ROLLER_OUT + s * BB_SIDE_ROLLER_R, z]);
  if (L.swing === 'bar') p.push(...ring(L.tip + BAR_PAST_TIP, BAR_Z, BAR_R, 8));
  return p;
}

export function bbIntakeLay(spec: RobotSpec, m: ReturnType<typeof bbMouths>[number]): BbIntakeLay {
  const f = bbMouthFrame(m, spec.length / 2, spec.width / 2);
  const { rail, half } = f;
  const tip = f.depth;
  const end = m.edge === 'front' || m.edge === 'back';
  const bare = !!spec.imported;
  const roll = bbIntakeRoller(spec, half, m.edge);
  const reach = tip - rail;
  const kind = bbIntakeKindOf(spec);
  const side = kind === 'siderollers';
  const swing = bbRampOnEdge(spec, m.edge) ? 'ramp' : kind !== 'ramp' && bbNectarRejectOf(spec) === 'bar' ? 'bar' : null;
  const pz = end ? (roll.mixed ? 5.6 : 5.1) : side ? 5.95 : 5.85;
  const px = rail + (bare ? 0.6 : end ? (roll.mixed ? -1.75 : -1.2) : roll.mixed ? -0.9 : -0.7);
  // (at an end the body's corners are cut, `bbBodyRun`, so an arm or a link can go further back than the wheels)
  const body = bbUpperBody(spec);
  const run = end && body ? bbBodyRun(spec)[m.edge === 'front' ? 0 : 1] : 0;
  /** how far the body's face is behind its foot at height `z`, `v` in from the body's own side */
  const setback = (z: number, v: number): number => Math.max(0, (run * (z - 4.9)) / Math.max(0.5, body!.z1 - 0.2 - 4.9) - v);
  const mid = !roll.mixed && reach > BB_TUBES_REACH && !bare;
  /** as far behind the axle as the body lets something `r` round stand, its inner end `v` in from the mouth's edge */
  const behind = (z: number, r: number, v: number): number => rail - 2.8 + r + 0.06 - (body ? setback(z - r, v - 0.3) : 0);
  /** the links' fixed end `up` over the axle: a link's hub, and beside it the drive belt's pulley */
  const linkBack = (up: number): Pick<BbIntakeLay, 'lx' | 'lz'> => ({ lz: pz + up, lx: Math.max(px - LINK_BACK, behind(pz + up, LINK_HUB_R, Y_LINK[1]), behind(pz + up, 0.38, (mid ? Y_BELT : Y_BELT_IN)[1])) });
  const ax = tip - roll.back;
  const rad = (d: number): number => (d * Math.PI) / 180;

  const ROD = end ? 122 : 110;

  // what stands over the mouth, in the mouth's frame: discs and boxes, each with its height band
  const c = Math.round(Math.cos(f.rot));
  const s = Math.round(Math.sin(f.rot));
  const lift = bbBodyLift(spec);
  const box = (k: { cx: number; cy: number; r?: number; hx?: number; hy?: number }, z0: number, z1: number): { u: number; v: number; r: number; hu: number; hv: number; z0: number; z1: number } => {
    const [dx, dy] = [k.cx - f.ox, k.cy - f.oy];
    return { u: dx * c + dy * s, v: dy * c - dx * s, r: k.r ?? 0, hu: k.r ? 0 : c ? k.hx! : k.hy!, hv: k.r ? 0 : c ? k.hy! : k.hx!, z0, z1 };
  };
  const launcher = bbLauncherOf(spec, BB_HOOD_DEFAULT_DEG);
  // (a fixed shooter's plinth has corners past its ring, and a turret at a corner has the panel's lobe round it)
  const ringAir = (k: { cx: number; cy: number }): number => (launcher.kind === 'fixed' ? 0.6 : Math.min(Math.abs(k.cx), Math.abs(k.cy)) > 1 ? 0.2 : 0.1);
  const over = bbChassisKeepOuts(spec).map((k) => (k.what === 'turretRing' ? box({ ...k, r: k.r! + ringAir(k) }, k.z0 - 0.3, k.z1) : box(k, k.z0, k.z1)));
  // the dark of a turret's bore, which hangs a little under the panel
  if (bbIsTurreted(launcher)) for (const k of bbChassisKeepOuts(spec)) if (k.what === 'turretRing') over.push(box({ cx: k.cx, cy: k.cy, r: 2.25 }, k.z0 - 0.12 - Math.max(0.1, Math.min(0.3, k.z0 - 7)), k.z0));
  if (launcher.kind === 'dumper')
    for (const k of bbMechEnvelopes(spec, 99).filter((e) => e.what === 'dumper')) {
      // ...a dumper's bucket, which hangs under its shaft, and the two posts that hold the shaft
      over.push(box(k, 6.9 + lift, k.top + lift));
      const [x, y] = [Math.sign(k.cx), Math.sign(k.cy)];
      const { pivot: back, half: span, foot } = bbDumperStand(spec, bbShooterEdgeOf({ shooterMount: launcher.mount }));
      // (each stands on the top panel, on its foot)
      for (const v of [span, -span]) for (const [l, z0, z1] of [[foot + 0.05, BB_DECK_Z - 0.1, BB_DECK_Z + 0.9], [foot * 0.77, BB_DECK_Z + 0.9, 7]]) over.push(box({ cx: x ? x * back : v, cy: x ? v : y * back, hx: x ? l : 0.15, hy: x ? 0.15 : l }, z0 + lift, z1 + lift));
    }
  const hits = (u0: number, u1: number, v0: number, v1: number, z0: number, z1: number, air = 0.08): boolean =>
    over.some((k) => {
      const du = Math.max(0, u0 - k.u - k.hu, k.u - k.hu - u1);
      const dv = Math.max(0, v0 - k.v - k.hv, k.v - k.hv - v1);
      return k.z0 < z1 && k.z1 > z0 && Math.hypot(du, dv) < k.r + air;
    });

  // the second stage's wheels: over the body's feed (none on an import, or where a low robot's top plate
  // comes out over them to carry a launcher)
  let feed: BbIntakeLay['feed'] = null;
  const lid = bbUpperDeckZ(spec) - 0.4 < pz + 1.05 && over.some((k) => k.r > 0 && k.u + k.r > px - 1.2);
  if (!bare && !lid) {
    // (an end mouth's stand between the wheel wells)
    const wall = end ? bbBodyLayout(spec).wall : half;
    const y = [-1.9, -0.63, 0.63, 1.9].filter((v) => Math.abs(v) + 0.4 < wall && !hits(px - 1, px + 1, v - 0.35, v + 0.35, pz - 1, pz + 1));
    if (y.length > 1) feed = y;
  }

  const tubes = bbTubes(spec, m.edge);
  const L: BbIntakeLay = {
    ...roll, edge: m.edge, rail, tip, half, end, bare, px, pz, ...(bare ? { lx: px, lz: pz } : linkBack(LINK_UP[0])), float: 0.5, raise: 0.5, tilt: LINK_TILT[0], level: 0, ax, az: roll.z,
    mid: mid ? { x: rail + tubes.x, z: 3.95, r: tubes.r } : null,
    bar: roll.mixed ? null : { x: tip, z0: side ? BB3_MOUTH_SLOT_Z + 0.02 : 2 * BB_POLLEN_R + 0.15, z1: side ? 4.4 : 3.95 },
    guard: roll.mixed ? [rad(28), rad(100)] : null,
    rod: roll.mixed ? [ax + (roll.r + 0.24) * Math.cos(rad(ROD)), roll.z + (roll.r + 0.24) * Math.sin(rad(ROD))] : null,
    feed, swing, side,
    plain: bbMouths(spec).length > 1 || launcher.kind === 'twinturret',
    rx: tip - BB_RAMP_PIVOT_BACK, rz: BB_RAMP_PIVOT_Z,
    fold: 0, out: 0, lift: MAX_FLOAT, lean: 0, park: false,
  };

  // (under a low robot's launcher the rod that ties the arms has no room behind the guard, and goes over its front)
  if (L.rod && hits(L.rod[0] - 0.14, L.rod[0] + 0.14, -half, half, L.rod[1] - 0.14, L.rod[1] + 0.14)) L.rod = [ax + (roll.r + 0.42) * Math.cos(rad(62)), roll.z + (roll.r + 0.42) * Math.sin(rad(62))];

  // HOW FAR IT FOLDS: up until it is behind the frame's face, or as near as it gets with nothing in the
  // way. What is across the mouth meets the body's front; an arm meets its corner, which is cut further back
  const wideP = dense(stagePoints(L), 0.5);
  const armP = dense(armOutline(L, 12), 0.5);
  const pts = [...wideP, ...armP];
  const z1 = bbUpperDeckZ(spec) + 0.2;
  // a FLOWER ramp folded up in front of it: its sheet, and the feet of its arms
  const rampAt = (a: number): Pt[] => RAMP_FOLDED.map(([x, z]) => stageAt({ px: L.rx, pz: L.rz, lx: L.rx, lz: L.rz }, L.rx + x, L.rz + z, { link: 0, tip: -a }));
  if (swing === 'ramp') while (L.lean < 0.6 && rampAt(L.lean).some(([u, w]) => hits(u, u, -half, half, w, w))) L.lean += 0.02;
  const ramp = swing === 'ramp' ? dense(hull(rampAt(L.lean)), 0.5) : null;
  const shell = hull(pts);
  const inBody = (u: number, w: number, arm: boolean): boolean => {
    if (!body || w > z1 + 1.2) return false;
    const back = rail - u - 2.72;
    if (w > z1 - 0.55) return back > (arm ? setback(z1, Y_ARM[1] - 0.3) : 0);
    // (it is flat across the middle, which nothing but an arm is clear of)
    return back > (arm ? setback(w, Y_ARM[1] - 0.3) : 0);
  };
  /** the low deck under it, and the fender that falls away in front of that */
  const raked = end && bbRakes(spec)[m.edge === 'front' ? 0 : 1];
  const low = (u: number): number => BB_DECK_Z - (raked ? (Math.max(0, u - rail + BB_RAKE_X) * BB_RAKE_Z) / BB_RAKE_X : 0);
  const [k0, k1] = [half - Y_LINK[1], half - Y_BELT_IN[0]].sort((a, b) => a - b);
  /** a link's hub, and half way back along it */
  const linkAt = (p: StagePose, k: number): boolean => {
    const h = hingeAt(L, p);
    const [u, w] = [L.lx + (h[0] - L.lx) * k, L.lz + (h[1] - L.lz) * k];
    return [1, -1].some((q) => hits(u - LINK_HUB_R, u + LINK_HUB_R, q > 0 ? k0 : -k1, q > 0 ? k1 : -k0, w - LINK_HUB_R, w + LINK_HUB_R, 0));
  };
  const DOWN: StagePose = { link: 0, tip: 0 };
  const wheelP = L.feed ? ring(px, pz, STAGE2_R, 16) : [];
  const [v0, v1] = [half - Y_ARM[1], half - Y_ARM[0]];
  /** what each part of the carriage is across the mouth */
  const bands: { P: readonly Pt[]; arm: boolean; at: readonly (readonly [number, number])[]; skip: Set<number> }[] = [
    { P: wideP, arm: false, at: [[-v0, v0]], skip: new Set() },
    { P: armP, arm: true, at: [[v0, v1], [-v1, -v0]], skip: new Set() },
    { P: wheelP, arm: false, at: (L.feed ?? []).map((y) => [y - 0.32, y + 0.32] as const), skip: new Set() },
  ];
  const touches = ({ P, arm, at }: (typeof bands)[number], [x, z]: Pt, p: StagePose): boolean => {
    const [u, w] = stageAt(L, x, z, p);
    if (P !== wheelP && w < low(u) + 0.1 && ((u < rail - 0.1 && z > w) || (u < rail + 0.08 && x > Math.max(u, rail + 0.08)))) return true;
    // (a wheel stands nearer the body's face, down, than an arm may come to it)
    if (P === wheelP ? w > BB_DECK_Z + 0.2 && w < z1 && rail - u > 2.72 : inBody(u, w, arm)) return true;
    return at.some(([a, b]) => hits(u, u, a, b, w, w));
  };
  const blocked = (p: StagePose): boolean =>
    // (a link already inside a post's box stands beside the post)
    [1, 0.5].some((k) => linkAt(p, k) && !linkAt(DOWN, k)) ||
    (ramp !== null && ([...pts, ...wheelP].some(([x, z]) => within(ramp, stageAt(L, x, z, p))) || ramp.some(([x, z]) => within(shell, stageFrom(L, x, z, p))))) ||
    bands.some((b) => b.P.some((q, i) => !b.skip.has(i) && touches(b, q, p)));
  // (round the hinge an arm is let into what holds it: what is in the way there already, down, is not looked at)
  for (const b of bands) if (b.P !== wheelP) b.P.forEach((q, i) => void (Math.hypot(q[0] - px, q[1] - pz) < 0.9 && touches(b, q, DOWN) && b.skip.add(i)));
  const front = (p: StagePose): number => Math.max(...pts.map(([x, z]) => stageAt(L, x, z, p)[0])) - rail;
  L.out = front(DOWN);
  if (bare) return L;
  // ...with the links up as far as that leaves room for. Of the places its fixed end can stand, the one that
  // lifts both stages the furthest, and of those the one that folds the furthest in
  const pose = (): Pick<BbIntakeLay, 'fold' | 'out' | 'raise' | 'float' | 'tilt' | 'lift' | 'lx' | 'lz'> => ({ fold: 0, out: front(DOWN), raise: L.raise, float: L.float, tilt: L.tilt, lift: L.lift, lx: L.lx, lz: L.lz });
  // what is left of the 18 in cube on this side: half of it where there is a mouth across from it, but all where the
  // launcher stands over this one, for the other then folds right in
  const two = bbMouths(spec).some((q) => q !== m && q.edge !== m.edge && (q.edge === 'front' || q.edge === 'back') === end);
  const room = 0.015 + (18 - (end ? spec.length : spec.width)) / (two && launcher.mount !== m.edge ? 2 : 1);
  let best = { ...pose(), score: -1 };
  for (const up of LINK_UP) {
    Object.assign(L, linkBack(up));
    const lug = LINK_HUB_R + 0.05;
    if (up < 0 && (best.score > 0 || pz + up - lug < BB_DECK_Z)) break;
    // (not where a turret turns over the plate that holds it)
    if (up >= 0 && [1, -1].some((q) => hits(L.lx - lug - 0.5, L.lx + lug, q > 0 ? half - Y_LINK[1] - 0.2 : -half, q > 0 ? half : Y_LINK[1] + 0.2 - half, L.lz - lug - 0.5, L.lz + lug))) continue;
    if (best.score > 0 && px - L.lx < 1) continue;
    /** how far up it goes before it meets something: the last clear step of 0.02 */
    const stop = (): number => {
      let a = 0;
      while (a < MAX_FLOAT - 1e-6 && !blocked(stagePose(L, 0, a + 0.06))) a += 0.06;
      while (a < MAX_FLOAT - 1e-6 && !blocked(stagePose(L, 0, a + 0.02))) a += 0.02;
      return Math.min(a, MAX_FLOAT);
    };
    const risen = (q: number): number => (px - L.lx) * Math.sin(q) + (L.lz - pz) * (1 - Math.cos(q));
    let want = 0;
    while (want < LINK_MAX && risen(want) < LINK_RISE) want += 0.05;
    let got = { ...pose(), score: -1 };
    for (const tilt of LINK_TILT) for (let q = want; q > -0.01 && got.score < 1.995; q -= 0.1) {
      Object.assign(L, { tilt, float: Math.max(0, q), raise: Math.max(0, q), lift: MAX_FLOAT });
      if (got.score > 1 + Math.min(1, risen(L.float) / STAGE2_RISE)) break;
      L.lift = stop();
      // (the least of each stage's own share of what it should be, then the two together)
      const score = Math.min(1, (stageAt(L, ax, L.az, stagePose(L, 0, L.lift))[1] - L.az) / ROLLER_RISE) + Math.min(1, (hingeAt(L, stagePose(L, 0, L.lift))[1] - pz) / STAGE2_RISE);
      if (score > got.score + 0.02) got = { ...pose(), score };
    }
    const fits = best.score > 0 && best.out <= room;
    // (a place that folds it into the 18 in cube is worth some lift)
    if (got.score < best.score - (best.score < 0 ? 0 : fits ? 0.05 : 0.35)) continue;
    const better = got.score > best.score + 0.05;
    Object.assign(L, { lift: got.lift, float: got.float, tilt: got.tilt });
    let mine: typeof best | null = null;
    for (const raise of FOLD_RAISE) {
      L.raise = raise;
      let [fold, out] = [0, front(DOWN)];
      for (let d = 2; d <= 150; d += 2) {
        const p = stagePose(L, rad(d));
        if (blocked(p)) break;
        const o = front(p);
        if (o < out) [fold, out] = [rad(d), o];
        if (o < -0.03) break;
      }
      // (a lower raise lets the second stage down again: only where it folds much further in, or into the cube)
      if (!mine || (out < mine.out - 0.7 && raise > 0.4) || (out <= room && mine.out > room) || (mine.out > room && out < mine.out - 0.12)) mine = { ...pose(), fold, out, score: got.score };
    }
    const [o, b] = [mine!.out, best.out];
    if (best.score < 0 || (o <= room !== fits ? o <= room || got.score > best.score + 0.35 : better || (o < b - 0.12 && got.score > best.score - 0.05))) best = mine!;
  }
  const { score: _, ...at } = best;
  Object.assign(L, at);
  const clears = (): boolean => [1, 2, 3, 4, 5, 6, 7, 8].every((i) => !blocked(stagePose(L, 0, 0, (L.lift * i) / 8)));
  while (L.level < 1 && !clears()) L.level = Math.min(1, L.level + 0.25);
  const up = front(stagePose(L, ...stowAt(L, 1)));
  L.park = L.fold === 0 && up > room && L.out <= room;
  if (!L.park) L.out = Math.max(L.out, up);
  return L;
}

/** an element on the tiles near a mouth: its centre in the mouth's frame, and its radius */
export interface UnderStage {
  x: number;
  z: number;
  r: number;
}

/**
 * HOW FAR THE STAGE IS LIFTED (`stagePose`) by the elements under it: up until every one of them is only
 * squeezed by the wheels, and under the front bar, or it is at its stop (`lift`).
 */
export function stageFloat(L: BbIntakeLay, under: readonly UnderStage[]): number {
  let a = 0;
  for (const e of under) {
    if (e.x < L.px || e.x > L.tip + e.r) continue;
    for (; a < L.lift; a += 0.005) {
      const [u, w] = stageAt(L, L.ax, L.az, stagePose(L, 0, a));
      let clear = Math.hypot(u - e.x, w - e.z) >= L.r + e.r - SQUEEZE - 1e-6;
      if (clear && L.bar) {
        const [bx, bz] = stageAt(L, L.bar.x - 0.06, L.bar.z0, stagePose(L, 0, a));
        clear = Math.hypot(bx - e.x, bz - e.z) >= e.r;
      }
      if (clear) break;
    }
  }
  return a;
}

/** seconds to fold up or swing down */
export const BB_STAGE_SWING_S = 0.35;

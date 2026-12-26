import type { RobotSpec } from '../../../types';
import {
  BB3_DUMPER_SHAFT_R,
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
import { bbIntakeKindOf, bbLauncherOf, bbNectarRejectOf, bbRampOnEdge } from '../mechs';
import { bbMouthFrame, type BbEdge } from '../mounts';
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
 *  · FOLDED up inside the starting cube before the match and while the hopper is full (`bbIntakeStowed`);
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
/** a link is raised one of these (rad) by the time the carriage is tipped `LINK_BY`: the first that takes the
 *  second stage's axle up `LINK_RISE` (in), so that stage is seen to rise too */
const LINK_FLOAT = [0.15, 0.3, 0.5, 0.6, 0.7, 0.8, 0.95] as const;
const LINK_RISE = 0.65;
const LINK_BY = 0.25;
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
  /** the links' fixed end, behind it and above, and how far a link is raised over an element and at the end
   *  of the fold (rad). An import has none (its length is 0) and tips about a fixed line */
  lx: number;
  lz: number;
  float: number;
  raise: number;
  /** the roller's axle, down */
  ax: number;
  az: number;
  /** flexible tubes on a shaft between the roller and the second stage, on a mouth deep enough */
  mid: { x: number; z: number; r: number } | null;
  /** two mouths or two turret heads on this robot: High spends fewer triangles on each */
  plain: boolean;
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
  /** how far it may float up (rad): its stop, or what stands over the mouth */
  lift: number;
  /** how far forward the FLOWER ramp leans when it is folded, for a turret's head to turn behind it */
  lean: number;
}

/** how far the links are raised with the carriage tipped `a` (rad): most of the way by the time it is over an
 *  element, the rest through the fold */
export function linkAt(L: Pick<BbIntakeLay, 'raise' | 'float'>, a: number): number {
  return L.float * Math.min(1, a / LINK_BY) + (L.raise - L.float) * Math.max(0, Math.min(1, (a - MAX_FLOAT) / 0.7));
}
/** the second stage's axle then */
export function hingeAt(L: Pick<BbIntakeLay, 'px' | 'pz' | 'lx' | 'lz' | 'raise' | 'float'>, a: number): Pt {
  const [dx, dz, b] = [L.px - L.lx, L.pz - L.lz, linkAt(L, a)];
  return [L.lx + dx * Math.cos(b) - dz * Math.sin(b), L.lz + dx * Math.sin(b) + dz * Math.cos(b)];
}
type Hinge = Pick<BbIntakeLay, 'px' | 'pz' | 'lx' | 'lz' | 'raise' | 'float'>;
/** a point of the carriage when it is tipped `a` up */
export function stageAt(L: Hinge, x: number, z: number, a: number): Pt {
  const [dx, dz, c, s] = [x - L.px, z - L.pz, Math.cos(a), Math.sin(a)];
  const [hx, hz] = hingeAt(L, a);
  return [hx + dx * c - dz * s, hz + dx * s + dz * c];
}
/** ...and the point of it, down, that is at (x, z) then */
export function stageFrom(L: Hinge, x: number, z: number, a: number): Pt {
  const [hx, hz] = hingeAt(L, a);
  const [dx, dz, c, s] = [x - hx, z - hz, Math.cos(a), Math.sin(a)];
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

/** the outline of everything the carriage carries across the mouth, down, for the fold's own clearance */
function stagePoints(L: BbIntakeLay): Pt[] {
  const p = ring(L.ax, L.az, L.r, 24);
  if (L.feed) p.push(...ring(L.px, L.pz, STAGE2_R, 16));
  if (L.guard) for (let i = 0; i <= 8; i++) {
    const a = L.guard[0] + ((L.guard[1] - L.guard[0]) * i) / 8;
    p.push([L.ax + (L.r + 0.18) * Math.cos(a), L.az + (L.r + 0.18) * Math.sin(a)]);
  }
  if (L.mid) p.push(...ring(L.mid.x, L.mid.z, L.mid.r, 16));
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
  const over = bbChassisKeepOuts(spec).map((k) => (k.what === 'turretRing' ? box({ ...k, r: k.r! + 0.4 }, k.z0 - 0.3, k.z1) : box(k, k.z0, k.z1)));
  const launcher = bbLauncherOf(spec, BB_HOOD_DEFAULT_DEG);
  if (launcher.kind === 'dumper')
    for (const k of bbMechEnvelopes(spec, 99).filter((e) => e.what === 'dumper')) {
      // ...a dumper's bucket, which hangs under its shaft, and the two posts that hold the shaft
      over.push(box(k, 6.9 + lift, k.top + lift));
      const [x, y] = [Math.sign(k.cx), Math.sign(k.cy)];
      const span = 0.86 * (x ? spec.width : spec.length) / 2 - 0.1;
      const back = Math.abs(x ? k.cx : k.cy) - (x ? k.hx! : k.hy!) + BB3_DUMPER_SHAFT_R;
      for (const v of [span, -span]) over.push(box({ cx: x ? x * back : v, cy: x ? v : y * back, hx: x ? 1.15 : 0.15, hy: x ? 0.15 : 1.15 }, BB_DECK_Z, 7 + lift));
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
    ...roll, edge: m.edge, rail, tip, half, end, bare, px, pz, ...(bare ? { lx: px, lz: pz } : linkBack(LINK_UP[0])), float: 0.5, raise: 0.5, ax, az: roll.z,
    mid: mid ? { x: rail + tubes.x, z: 3.95, r: tubes.r } : null,
    bar: roll.mixed ? null : { x: tip, z0: side ? BB3_MOUTH_SLOT_Z + 0.02 : 2 * BB_POLLEN_R + 0.15, z1: side ? 4.4 : 3.95 },
    guard: roll.mixed ? [rad(28), rad(100)] : null,
    rod: roll.mixed ? [ax + (roll.r + 0.24) * Math.cos(rad(ROD)), roll.z + (roll.r + 0.24) * Math.sin(rad(ROD))] : null,
    feed, swing, side,
    plain: bbMouths(spec).length > 1 || launcher.kind === 'twinturret',
    rx: tip - BB_RAMP_PIVOT_BACK, rz: BB_RAMP_PIVOT_Z,
    fold: 0, out: 0, lift: MAX_FLOAT, lean: 0,
  };

  // HOW FAR IT FOLDS: up until it is behind the frame's face, or as near as it gets with nothing in the
  // way. What is across the mouth meets the body's front; an arm meets its corner, which is cut further back
  const wideP = dense(stagePoints(L), 0.5);
  const armP = dense(armOutline(L, 12), 0.5);
  const pts = [...wideP, ...armP];
  const z1 = bbUpperDeckZ(spec) + 0.2;
  // a FLOWER ramp folded up in front of it: its sheet, and the feet of its arms
  const rampAt = (a: number): Pt[] => RAMP_FOLDED.map(([x, z]) => stageAt({ px: L.rx, pz: L.rz, lx: L.rx, lz: L.rz, raise: 0, float: 0 }, L.rx + x, L.rz + z, -a));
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
  const hub = (a: number): boolean => {
    const [u, w] = hingeAt(L, a);
    return [1, -1].some((q) => hits(u - LINK_HUB_R, u + LINK_HUB_R, q > 0 ? k0 : -k1, q > 0 ? k1 : -k0, w - LINK_HUB_R, w + LINK_HUB_R, 0));
  };
  const blocked = (a: number): boolean =>
    hub(a) ||
    (ramp !== null && (pts.some(([x, z]) => within(ramp, stageAt(L, x, z, a))) || ramp.some(([x, z]) => within(shell, stageFrom(L, x, z, a))))) ||
    [wideP, armP].some((P, arm) => P.some(([x, z]) => {
      if (Math.hypot(x - px, z - pz) < 0.9) return false;
      const [u, w] = stageAt(L, x, z, a);
      if (w < low(u) + 0.1 && u < rail - 0.1 && z > w) return true;
      if (inBody(u, w, !!arm)) return true;
      const [v0, v1] = [half - Y_ARM[1], half - Y_ARM[0]];
      return arm ? hits(u, u, v0, v1, w, w) || hits(u, u, -v1, -v0, w, w) : hits(u, u, -v0, v0, w, w);
    }));
  const front = (a: number): number => Math.max(...pts.map(([x, z]) => stageAt(L, x, z, a)[0])) - rail;
  L.out = front(0);
  if (bare) return L;
  // ...with the links up as far as that leaves room for: the highest that folds as far in as any
  let best = { fold: 0, out: L.out, raise: L.raise, float: L.float, lift: L.lift, lx: L.lx, lz: L.lz };
  // (or that folds inside the 18 in cube)
  const room = (18 - (end ? spec.length : spec.width)) / bbMouths(spec).filter((q) => (q.edge === 'front' || q.edge === 'back') === end).length;
  let tried = false;
  for (const up of LINK_UP) {
    Object.assign(L, linkBack(up));
    const lug = LINK_HUB_R + 0.05;
    if (up < 0 && (tried || pz + up - lug < BB_DECK_Z)) break;
    // (not where a turret turns over the plate that holds it)
    if (up >= 0 && [1, -1].some((q) => hits(L.lx - lug - 0.5, L.lx + lug, q > 0 ? half - Y_LINK[1] - 0.2 : -half, q > 0 ? half : Y_LINK[1] + 0.2 - half, L.lz - lug - 0.5, L.lz + lug))) continue;
    if (tried && px - L.lx < 1) continue;
    const stop = (): number => {
      for (let a = 0.02; a <= MAX_FLOAT; a += 0.02) if (blocked(a)) return a - 0.02;
      return MAX_FLOAT;
    };
    // a short link swings further, so the second stage's wheels go up as far as they can be seen to
    const risen = (q: number): number => (px - L.lx) * Math.sin(q) + (L.lz - pz) * (1 - Math.cos(q));
    let want = LINK_FLOAT.findIndex((q) => risen(q) >= LINK_RISE);
    if (want < 0) want = LINK_FLOAT.length - 1;
    // ...and no further than still lets the carriage all the way up
    let got = [-1, 0, -1];
    for (let i = want; i >= 0 && got[0] < MAX_FLOAT; i--) {
      L.float = L.raise = LINK_FLOAT[i];
      const at = stop();
      const both = at + risen(L.float) * Math.min(1, at / LINK_BY);
      if (both > got[2] + 1e-6) got = [at, L.float, both];
    }
    [L.lift, L.float] = got;
    if (tried && L.lift < best.lift) continue;
    const first = !tried;
    tried = true;
    for (const raise of [1.05, 0.8, 0.65, 0.5, 0.35, 0.25, 0.15, 0.08]) {
      if (best.out <= 0) break;
      L.raise = raise;
      let [fold, out] = [0, front(0)];
      for (let d = 2; d <= 150; d++) {
        const a = rad(d);
        if (blocked(a)) break;
        const o = front(a);
        if (o < out) [fold, out] = [a, o];
        if (o < -0.03) break;
      }
      // (the last two keep the second stage nearly where it was: only where nothing else gets it into the cube)
      if ((out < best.out - 0.12 && (raise > 0.2 || best.out > room)) || (out <= room && best.out > room) || (first && raise === 1.05)) best = { fold, out, raise, float: L.float, lift: L.lift, lx: L.lx, lz: L.lz };
    }
  }
  Object.assign(L, best);
  return L;
}

/** an element on the tiles near a mouth: its centre in the mouth's frame, and its radius */
export interface UnderStage {
  x: number;
  z: number;
  r: number;
}

/**
 * HOW FAR THE STAGE IS LIFTED (rad) by the elements under it: up until every one of them is only
 * squeezed by the wheels, and under the front bar, or it is at its stop (`lift`).
 */
export function stageFloat(L: BbIntakeLay, under: readonly UnderStage[]): number {
  let a = 0;
  for (const e of under) {
    if (e.x < L.px || e.x > L.tip + e.r) continue;
    for (; a < L.lift; a += 0.005) {
      const [u, w] = stageAt(L, L.ax, L.az, a);
      let clear = Math.hypot(u - e.x, w - e.z) >= L.r + e.r - SQUEEZE - 1e-6;
      if (clear && L.bar) {
        const [bx, bz] = stageAt(L, L.bar.x - 0.06, L.bar.z0, a);
        clear = Math.hypot(bx - e.x, bz - e.z) >= e.r;
      }
      if (clear) break;
    }
  }
  return a;
}

/** seconds to fold up or swing down */
export const BB_STAGE_SWING_S = 0.35;

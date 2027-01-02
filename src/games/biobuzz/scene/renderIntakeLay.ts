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
import { bbDeck, bbDumperStand, bbPlatePosts } from '../deck';
import { bbShooterEdgeOf } from '../mounts';
import { bbIntakeFolds } from '../intakeStage';
import { bbBodyRun, bbChassisKeepOuts } from '../parts';
import { bbMouths } from '../robot';
import { BB_BODY_TOP_T, BB_RAKE_X, BB_RAKE_Z, BB_TONGUE_RIB, bbBodyLayout, bbRakes } from './renderBody';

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
/** ...and where they stand on a mouth with a turret's bearing over it, back and up: high enough to swing the arms up
 *  past both sides of the panel that carries it */
const TUCK_LINK = [[1.5, 1.6], [2.2, 1.6], [0.8, 1.6], [2.2, 1.35], [1.5, 1.35], [2.2, 1.1], [1.5, 1.1], [2.2, 0.9], [1.5, 0.9]] as const;
/** how much further in than folded in front of the body it has to be to be worth it (in) */
const TUCK_WORTH = 0.5;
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
  /** UNDER A TURRET'S BEARING OR ITS HEAD there is no way to fold up in front of the body: its arms swing up past the panel and
   *  the roller hangs back under it, at this pose. `fold` is then the share of the way there */
  tuck: StagePose | null;
  /** its hinge is a short stub at each side: a tucked one's, and one between the posts of a panel over it */
  stub: boolean;
  /** how far forward the FLOWER ramp leans when it is folded, for a turret's head to turn behind it */
  lean: number;
  /** THE RAMP FOR THE START, or null where it has no better place than in front of the lowered intake: its pivot is on
   *  the end of an ARM, `r` long about (`x`, `z`), swung up and over that to angle `back`, above the frame (`out` in play), with the
   *  ramp turned `turn` forward so its sheet stands upright across the front of the folded stage (rad). `path`: how
   *  far the arm and the turn are along at each sixteenth of the stage's fold, so that they never meet on the way */
  visor: { x: number; z: number; r: number; out: number; back: number; turn: number; path: readonly (readonly [arm: number, turn: number])[] } | null;
}

/**
 * WHERE THE RAMP'S PIVOT IS and how far the ramp is turned, `fold` (`bbStagePose`) of the way to the start's pose and
 * `turn` deployed otherwise.
 */
export function rampAt(L: Pick<BbIntakeLay, 'rx' | 'rz' | 'visor' | 'lean'>, fold: number, turn = 0): { x: number; z: number; arm: number; turn: number } {
  const V = L.visor;
  if (!V || fold <= 0) return { x: L.rx, z: L.rz, arm: V?.out ?? 0, turn: Math.max(turn, L.lean) };
  const n = V.path.length - 1;
  const i = Math.min(n - 1, Math.floor(fold * n));
  const [a, b] = [0, 1].map((j) => V.path[i][j] + (V.path[i + 1][j] - V.path[i][j]) * (fold * n - i));
  const arm = V.out + (V.back - V.out) * a;
  return { x: V.x + V.r * Math.cos(arm), z: V.z + V.r * Math.sin(arm), arm, turn: Math.max(turn, L.lean + (V.turn - L.lean) * b) };
}
/** how far past the frame's face a FLOWER ramp may stand at the start to be upright in front of the folded stage, rather
 *  than low under it (in). `foldedOutOf` in `intakeStage.ts` counts this much */
const RAMP_START_OUT = 0.6;
/** how high its arm's own hinge may be on the pivot plate, the first that will do: over the frame's side plate, in whose
 *  plane the arm and the ramp's own arms are */
const VISOR_Z = [5.6, 5.4, 5.2, 5.8, 6, 6.3, 6.6] as const;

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
export function stagePose(L: Pick<BbIntakeLay, 'raise' | 'float' | 'tilt' | 'level' | 'tuck'>, fold: number, lift = 0, full = 0): StagePose {
  if (L.tuck && fold > 0) return { link: Math.max(L.tuck.link * fold, (L.float * Math.max(lift, full)) / MAX_FLOAT), tip: L.tuck.tip * fold };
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
/** `within`, for a hull looked at thousands of times: its sides worked out once, then is any of `P` in it? */
interface Sides {
  P: readonly Pt[];
  e: number[];
  box: [x0: number, x1: number, z0: number, z1: number];
}
const sidesOf = (h: readonly Pt[], P: readonly Pt[]): Sides => ({
  P,
  e: h.flatMap(([ax, az], i) => {
    const [bx, bz] = h[(i + 1) % h.length];
    const d = Math.hypot(bx - ax, bz - az) || 1;
    const [nx, nz] = [(az - bz) / d, (bx - ax) / d];
    return [nx, nz, -nx * ax - nz * az];
  }),
  box: [Math.min(...P.map((k) => k[0])) - 0.08, Math.max(...P.map((k) => k[0])) + 0.08, Math.min(...P.map((k) => k[1])) - 0.08, Math.max(...P.map((k) => k[1])) + 0.08],
});
const anyIn = (P: readonly Pt[], { e, box }: Sides, near: number): boolean => {
  for (const [x, z] of P) {
    if (x < box[0] || x > box[1] || z < box[2] || z > box[3]) continue;
    let i = 0;
    while (i < e.length && e[i] * x + e[i + 1] * z + e[i + 2] > -near) i += 3;
    if (i >= e.length) return true;
  }
  return false;
};
/** do two hulls come within `near` (0.08 in at most) of each other? */
const meet = (a: Sides, b: Sides, near: number): boolean =>
  a.box[0] < b.box[1] && b.box[0] < a.box[1] && a.box[2] < b.box[3] && b.box[2] < a.box[3] && (anyIn(a.P, b, near) || anyIn(b.P, a, near));
/** the FLOWER ramp's arm in its folded frame, from the pivot, counter-clockwise */
export function bbRampArmOutline(): Pt[] {
  return [[-0.3, -0.3], [0.3, -0.3], [1, 0.6], [0.98, 5.55], [0.62, 6.2], [0.2, 6.2], [0.42, 5.4], [0.5, 0.85], [-0.3, 0.3]];
}
const RAMP_ARM: readonly Pt[] = dense(bbRampArmOutline(), 0.4);
/** the corners of the FLOWER ramp folded up, from its pivot: its sheet, its side rails, its arms' feet */
const RAMP_FOLDED: readonly Pt[] = [[2.03, 4.55], [1.75, 4.32], [0.5, 5.2], [0.02, 5.88], [-0.12, 6.7], [-0.1, 6.95], [0.12, 6.95]];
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
  const linkBack = (up: number, back = LINK_BACK): Pick<BbIntakeLay, 'lx' | 'lz'> => ({ lz: pz + up, lx: Math.max(px - back, behind(pz + up, LINK_HUB_R, Y_LINK[1]), behind(pz + up, 0.38, (mid ? Y_BELT : Y_BELT_IN)[1])) });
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
  // (a turret's head is taken as the whole drum it turns in, so what only sweeps by may shave that, `slim`)
  const heads = new Set<ReturnType<typeof box>>();
  const over = bbChassisKeepOuts(spec).map((k) => {
    if (k.what === 'turretRing') return box({ ...k, r: k.r! + ringAir(k) }, k.z0 - 0.3, k.z1);
    const b = box(k, k.z0, k.z1);
    if (k.what === 'turretHead') heads.add(b);
    return b;
  });
  // the panel run out over the mouth to carry it, with what holds that up
  const D = bbDeck(spec);
  if (body && D.lip[m.edge] > 0) {
    const y = D.tongue ?? (end ? (D.y1 - D.y0) / 2 - D.cut[m.edge === 'front' ? 0 : 1] : (D.x1 - D.x0) / 2);
    const out = { front: D.x1, back: -D.x0, left: D.y1, right: -D.y0 }[m.edge] - (end ? spec.length : spec.width) / 2;
    over.push({ u: rail + out - 1.5, v: 0, r: 0, hu: 1.5, hv: y, z0: body.z1 - BB_BODY_TOP_T - BB_TONGUE_RIB, z1: body.z1 });
  }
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
  const hits = (u0: number, u1: number, v0: number, v1: number, z0: number, z1: number, air = 0.08, slim = 0): boolean =>
    over.some((k) => {
      const du = Math.max(0, u0 - k.u - k.hu, k.u - k.hu - u1);
      const dv = Math.max(0, v0 - k.v - k.hv, k.v - k.hv - v1);
      return k.z0 < z1 && k.z1 > z0 && Math.hypot(du, dv) < k.r + air - (heads.has(k) ? slim : 0);
    });

  // the second stage's wheels: over the body's feed (none on an import, or where a low robot's top plate
  // comes out over them to carry a launcher)
  // (nor between the posts of a panel over the mouth, with nothing to run a shaft through)
  const posted = bbPlatePosts(spec, m.edge) !== null;
  let feed: BbIntakeLay['feed'] = null;
  const lid = bbUpperDeckZ(spec) - 0.4 < pz + 1.05 && over.some((k) => k.r > 0 && k.u + k.r > px - 1.2);
  if (!bare && !lid && !posted) {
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
    fold: 0, out: 0, lift: MAX_FLOAT, tuck: null, stub: posted, lean: 0, visor: null, park: false,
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
  const turned = (P: readonly Pt[], x: number, z: number, a: number): Pt[] => P.map(([u, w]) => [x + u * Math.cos(a) + w * Math.sin(a), z + w * Math.cos(a) - u * Math.sin(a)]);
  const rampPts = (x: number, z: number, a: number): Pt[] => turned(RAMP_FOLDED, x, z, a);
  if (swing === 'ramp') while (L.lean < 0.6 && rampPts(L.rx, L.rz, L.lean).some(([u, w]) => hits(u, u, -half, half, w, w))) L.lean += 0.02;
  // (up in play. For the start it stands over the frame, in front of the folded stage, and is not in its way)
  let ramp = swing === 'ramp' ? dense(hull(rampPts(L.rx, L.rz, L.lean)), 0.5) : null;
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
  /** ...and all along it, against the body as well and the roller it swings past, which only a tuck brings near it */
  const linkMeets = (p: StagePose): boolean => {
    const h = hingeAt(L, p);
    const A = stageAt(L, ax, L.az, p);
    const near = L.wheels.some((w) => Math.abs(w.y) + w.w / 2 > half - Y_LINK[1] - 0.32) ? L.r + LINK_HUB_R + 0.12 : 0;
    return [0, 0.25, 0.5, 0.75, 1].some((k) => {
      const [u, w] = [L.lx + (h[0] - L.lx) * k, L.lz + (h[1] - L.lz) * k];
      const back = u - LINK_HUB_R;
      return (
        Math.hypot(u - A[0], w - A[1]) < near ||
        [1, -1].some((q) => hits(u - LINK_HUB_R, u + LINK_HUB_R, q > 0 ? k0 : -k1, q > 0 ? k1 : -k0, w - LINK_HUB_R, w + LINK_HUB_R)) ||
        (!!body && w - LINK_HUB_R < z1 + 0.1 && rail - back > 2.75 + setback(Math.min(w - LINK_HUB_R, z1), Y_LINK[1] - 0.3))
      );
    });
  };
  const DOWN: StagePose = { link: 0, tip: 0 };
  let wheelP = L.feed ? ring(px, pz, STAGE2_R, 16) : [];
  const [v0, v1] = [half - Y_ARM[1], half - Y_ARM[0]];
  /** what each part of the carriage is across the mouth */
  const bands: { P: Pt[]; arm: boolean; at: readonly (readonly [number, number])[]; skip: Set<number> }[] = [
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
    (ramp !== null && ([...pts, ...wheelP].some(([x, z]) => within(ramp!, stageAt(L, x, z, p))) || ramp.some(([x, z]) => within(shell, stageFrom(L, x, z, p))))) ||
    bands.some((b) => b.P.some((q, i) => !b.skip.has(i) && touches(b, q, p)));
  // (round the hinge an arm is let into what holds it: what is in the way there already, down, is not looked at)
  for (const b of bands) if (b.P !== wheelP) b.P.forEach((q, i) => void (Math.hypot(q[0] - px, q[1] - pz) < 0.9 && touches(b, q, DOWN) && b.skip.add(i)));
  const front = (p: StagePose): number => Math.max(...pts.map(([x, z]) => stageAt(L, x, z, p)[0])) - rail;
  L.out = front(DOWN);
  if (bare) return L;
  if (!bbIntakeFolds(spec)) {
    // bolted on: its links are brackets, in the first place that is clear of the body
    for (const up of LINK_UP) {
      Object.assign(L, linkBack(up));
      if (!linkMeets(DOWN)) break;
    }
    return Object.assign(L, { float: 0, raise: 0, lift: 0 });
  }
  // ...with the links up as far as that leaves room for. Of the places its fixed end can stand, the one that
  // lifts both stages the furthest, and of those the one that folds the furthest in
  const pose = (): Pick<BbIntakeLay, 'fold' | 'out' | 'raise' | 'float' | 'tilt' | 'lift' | 'lx' | 'lz'> => ({ fold: 0, out: front(DOWN), raise: L.raise, float: L.float, tilt: L.tilt, lift: L.lift, lx: L.lx, lz: L.lz });
  // what is left of the 18 in cube on this side: half of it where there is a mouth across from it, but all where the
  // launcher stands over this one, for the other then folds right in
  const two = bbMouths(spec).some((q) => q !== m && q.edge !== m.edge && (q.edge === 'front' || q.edge === 'back') === end);
  const room = 0.015 + (18 - (end ? spec.length : spec.width)) / (two && launcher.mount !== m.edge ? 2 : 1);
  /** how far up it goes on these links, and how much of what it should: the best of how it could tip meanwhile */
  const ridesUp = (): ReturnType<typeof pose> & { score: number } => {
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
    return got;
  };
  let best = { ...pose(), score: -1 };
  for (const up of LINK_UP) {
    Object.assign(L, linkBack(up));
    const lug = LINK_HUB_R + 0.05;
    if (up < 0 && (best.score > 0 || pz + up - lug < BB_DECK_Z)) break;
    // (not where a turret turns over the plate that holds it)
    if (up >= 0 && [1, -1].some((q) => hits(L.lx - lug - 0.5, L.lx + lug, q > 0 ? half - Y_LINK[1] - 0.2 : -half, q > 0 ? half : Y_LINK[1] + 0.2 - half, L.lz - lug - 0.5, L.lz + lug))) continue;
    if (best.score > 0 && px - L.lx < 1) continue;
    const got = ridesUp();
    const fits = best.score > 0 && best.out <= room;
    // (a place that folds it into the 18 in cube is worth some lift)
    if (got.score < best.score - (best.score < 0 ? 0 : fits ? 0.05 : 0.35)) continue;
    const better = got.score > best.score + 0.05;
    Object.assign(L, { lift: got.lift, float: got.float, tilt: got.tilt });
    let mine: typeof best | null = null;
    for (const raise of FOLD_RAISE) {
      L.raise = raise;
      let [fold, out] = [0, front(DOWN)];
      const upright = ramp;
      ramp = null;
      for (let d = 2; d <= 150; d += 2) {
        const p = stagePose(L, rad(d));
        if (blocked(p)) break;
        const o = front(p);
        if (o < out) [fold, out] = [rad(d), o];
        // (as far as it goes with a ramp to stand in front of it)
        if (o < (upright ? -0.8 : -0.03)) break;
      }
      ramp = upright;
      // (a lower raise lets the second stage down again: only where it folds much further in, or into the cube)
      if (!mine || (out < mine.out - 0.7 && raise > 0.4) || (out <= room && mine.out > room) || (mine.out > room && out < mine.out - 0.12)) mine = { ...pose(), fold, out, score: got.score };
    }
    const [o, b] = [mine!.out, best.out];
    if (best.score < 0 || (o <= room !== fits ? o <= room || got.score > best.score + 0.35 : better || (o < b - 0.12 && got.score > best.score - 0.05))) best = mine!;
  }
  const { score: _, ...at } = best;
  Object.assign(L, at);
  // ...or under the bearing or the head over it, without a second stage, which would have nowhere to go. A small robot's
  // launcher is over its mouth whatever carries it, and there it is worth that only for three quarters of an inch
  const worth = D.lip[m.edge] > 0 ? TUCK_WORTH : 0.75;
  if (body && L.out > 1.6) {
    const was = { ...at, feed: L.feed };
    const wheels = wheelP;
    wheelP = bands[2].P = [];
    L.feed = null;
    let tucked = null as (ReturnType<typeof ridesUp> & { tuck: StagePose }) | null;
    const upright: Pt[] | null = ramp;
    for (const [back, up] of TUCK_LINK) {
      if (tucked && tucked.out <= 1.6) break;
      Object.assign(L, linkBack(up, back));
      if (linkMeets(DOWN)) continue;
      const got = ridesUp();
      Object.assign(L, { lift: got.lift, float: got.float, tilt: got.tilt });
      const rise = stageAt(L, ax, L.az, stagePose(L, 0, 0, L.lift))[1] - L.az;
      // (lifted, its links bring it forward: not so far that it is drawn well into what the robot stopped against)
      if (got.score < 1.5 || rise < 1.25 || front(stagePose(L, 0, 0, L.lift)) > Math.max(L.tip - rail, front(DOWN)) + (launcher.kind === 'dumper' ? 0.35 : 0.92) || [0.5, 1].some((k) => linkMeets(stagePose(L, 0, 0, L.lift * k)))) continue;
      ramp = null;
      let [to, out]: [StagePose | null, number] = [null, tucked ? tucked.out : was.out - worth];
      for (let link = 1; link < 2.75; link += 0.1) for (let tip = -1.2; tip < 0.25; tip += 0.1) {
        const o = front({ link, tip });
        if (o < out - 0.02 && [1, 0.875, 0.75, 0.625, 0.5, 0.375, 0.25, 0.125].every((k) => !linkMeets({ link: link * k, tip: tip * k }) && !blocked({ link: link * k, tip: tip * k }))) [to, out] = [{ link, tip }, o];
      }
      ramp = upright;
      if (to) tucked = { ...got, tuck: to, fold: 1, out };
    }
    if (tucked) {
      const { score: _s, ...t } = tucked;
      Object.assign(L, t, { stub: true });
    }
    if (!L.tuck) {
      Object.assign(L, was);
      wheelP = bands[2].P = wheels;
    }
  }
  /** THE ARMS THE RAMP IS ON ARE IN THE PLANE OF THE FRAME'S SIDE PLATES: does one round (`x`, `z`) at every point of
   *  `P` stay above those, and clear of what overhangs? */
  const armClear = (P: readonly Pt[], a: number, gap = 0.05): boolean =>
    P.every(([u, w]) => (u - a > rail || w - a > low(Math.min(u, rail)) + gap) && ![1, -1].some((q) => hits(u - a, u + a, q > 0 ? half - 0.28 : 0.16 - half, q > 0 ? half - 0.16 : 0.28 - half, w - a, w + a, 0.02, gap < 0.05 ? 0.1 : 0)));
  const line = ([x0, z0]: Pt, [x1, z1]: Pt): Pt[] => Array.from({ length: 9 }, (_, i): Pt => [x0 + ((x1 - x0) * i) / 8, z0 + ((z1 - z0) * i) / 8]);
  const armsClear = (V: Pt, x: number, z: number, a: number, gap?: number): boolean => armClear(line(V, [x, z]), 0.34, gap) && armClear(turned(RAMP_ARM, x, z, a), 0, gap);
  type Visor = NonNullable<BbIntakeLay['visor']>;
  /** THE RAMP'S WAY THERE, up and over its hinge: the smoothest run of arm and turn from its place in play to its place at
   *  the start that keeps its sheet clear of the stage folding meanwhile and of the robot, and its arms over the frame.
   *  Null where there is none. (A*: a step costs the squares of what it moves) */
  const T = 32;
  const N = 12;
  /** looks a step: the way is clear between its steps too, not at each end of them alone */
  const S = 2;
  let stages: Sides[][] = [];
  const visorPath = (V: Visor): [number, number][] | null => {
    // (it may lean further out on the way than it ends)
    const most = Math.max(N, Math.min(31, Math.ceil((N * (1.9 - L.lean)) / Math.max(0.1, V.turn - L.lean))));
    if (!stages.length)
      stages = Array.from({ length: T * S + 1 }, (_, i) => {
        const p = stagePose(L, (L.fold * i) / (T * S));
        return [pts, wheelP].filter((q) => q.length).map((q) => { const P = q.map(([x, z]) => stageAt(L, x, z, p)); return sidesOf(hull(P), P); });
      });
    const poses = new Map<number, Sides | null>();
    const looked = new Map<number, boolean>();
    // (`t`, `a` and `b` in parts of a step, `S` to each. Between two steps it has only to miss)
    const posed = (a: number, b: number, mid = false): Sides | null => {
      const key = (a * 32 * S + b) * 2 + +mid;
      let at = poses.get(key);
      if (at === undefined) {
        const arm = V.out + ((V.back - V.out) * a) / (N * S);
        const [x, z, turn] = [V.x + V.r * Math.cos(arm), V.z + V.r * Math.sin(arm), L.lean + ((V.turn - L.lean) * b) / (N * S)];
        const c = rampPts(x, z, turn);
        const Q = dense(c, 0.5);
        const ok = armsClear([V.x, V.z], x, z, turn, mid ? 0.01 : undefined) && !Q.some(([u, w]) => hits(u, u, -half, half, w, w, mid ? 0.02 : 0.08) || (body && w < z1 && u < rail - 2.6) || w < low(u) + (mid ? 0.05 : 0.2));
        poses.set(key, (at = ok ? sidesOf(hull(c), Q) : null));
      }
      return at;
    };
    const free = (t: number, a: number, b: number): boolean => {
      const mid = t % S > 0;
      const at = posed(a, b, mid);
      if (!at) return false;
      const key = (t * 32 * S + a) * 32 * S + b;
      let ok = looked.get(key);
      if (ok === undefined) looked.set(key, (ok = !stages[t].some((q) => meet(q, at, mid ? 0.02 : 0.08))));
      return ok;
    };
    // is there a way past the robot alone, however long it took? Most that have none have none here, and that is quick to see
    const been = new Set([0]);
    const next: [number, number][] = [[0, 0]];
    let through = false;
    for (let q = next.pop(); q && !through; q = next.pop())
      for (let da = 0; da <= 2; da++) for (let db = -2; db <= 2; db++) {
        const [a, b] = [q[0] + da, q[1] + db];
        if (a > N || b < 0 || b > most || been.has(a * 32 + b) || !posed(a * S, b * S) || !posed(a * S - da, b * S - db, true)) continue;
        been.add(a * 32 + b);
        next.push([a, b]);
        through ||= a === N && b === N;
      }
    if (!through) return null;
    const left = (t: number, a: number, b: number): number => (t === T ? 0 : ((N - a) ** 2 + (N - b) ** 2) / (T - t));
    type Step = { t: number; a: number; b: number; cost: number; from: Step | null };
    const open: Step[][] = [];
    const push = (q: Step): void => void (open[Math.floor(4 * (q.cost + left(q.t, q.a, q.b)))] ??= []).push(q);
    const done = new Set<number>();
    push({ t: 0, a: 0, b: 0, cost: 0, from: null });
    for (let i = 0; i < open.length; i++) while (open[i]?.length) {
      const q = open[i].pop()!;
      const key = (q.t * 32 + q.a) * 32 + q.b;
      if (done.has(key)) continue;
      const f = q.from;
      if (f && ![0, 1].every((k) => free(q.t * S - k, q.a * S - (q.a - f.a) * k, q.b * S - (q.b - f.b) * k))) continue;
      done.add(key);
      if (q.t === T) {
        const way: [number, number][] = [];
        for (let k: Step | null = q; k; k = k.from) way.unshift([k.a / N, k.b / N]);
        return way;
      }
      const t = q.t + 1;
      for (let da = 0; da <= 2; da++) for (let db = -2; db <= 2; db++) {
        const [a, b] = [q.a + da, q.b + db];
        if (a > N || b < 0 || b > most || N - a > 2 * (T - t) || Math.abs(N - b) > 2 * (T - t)) continue;
        // (and what it is off an even pace, or it would do one, wait, and then the other)
        const even = (N * t) / T;
        const cost = q.cost + da * da + db * db + 0.1 * ((a - even) ** 2 + (b - even) ** 2);
        push({ t, a, b, cost, from: q });
        i = Math.min(i, Math.floor(4 * (cost + left(t, a, b))));
      }
    }
    return null;
  };
  if (swing === 'ramp' && L.fold > 0) {
    // THE RAMP FOR THE START: as far back as the folded stage, the body and what stands over the mouth let its sheet
    // stand, on arms that go there over the frame's side plates
    const F = stagePose(L, L.fold);
    const folded = dense(pts.concat(wheelP).map(([x, z]) => stageAt(L, x, z, F)), 9);
    const skin = hull(folded);
    const clear = (P: readonly Pt[]): boolean => {
      const q = dense(hull(P), 0.4);
      const h = hull(P);
      return !q.some(([u, w]) => within(skin, [u, w]) || hits(u, u, -half, half, w, w) || (body && w < z1 && u < rail - 2.6) || w < low(u) + 0.2) && !folded.some((k) => within(h, k));
    };
    const found: { x: number; z: number; turn: number; out: number }[] = [];
    for (let turn = L.lean; turn < 1.25; turn += 0.06) for (let z = 5.1; z < 6.4; z += 0.3) {
      const P0 = rampPts(0, z, turn);
      const nose = Math.max(...P0.map(([u]) => u));
      for (let out = -0.05; out < L.tip - rail - 0.02; out += 0.05) {
        const x = rail + out - nose;
        if (x > L.rx - 1 || !armClear(turned(RAMP_ARM, x, z, turn), 0) || !clear(P0.map(([u, w]): Pt => [u + x, w]))) continue;
        found.push({ x, z, turn, out });
        break;
      }
    }
    // of those no further out than the stage behind it or `RAMP_START_OUT`, else the nearest in, the most upright that has a way there: a few of
    // them, no two alike
    const reach = (q: (typeof found)[number]): number => Math.max(q.out, L.out, RAMP_START_OUT) + 0.12 * q.turn;
    found.sort((a, b) => reach(a) - reach(b));
    const tried: typeof found = [];
    let best: { V: Visor; out: number } | null = null;
    for (const q of found) {
      if (tried.length > 11 || tried.some((k) => Math.abs(k.z - q.z) < 0.5 && Math.abs(k.turn - q.turn) < 0.14)) continue;
      const hinges = VISOR_Z.map((z): Pt => [(L.rx ** 2 - q.x ** 2 + (L.rz - z) ** 2 - (q.z - z) ** 2) / (2 * (L.rx - q.x)), z])
        // (the hinge's own boss stays behind the chassis's edge)
        .filter(([x, z]) => x < rail - 0.12 && armsClear([x, z], L.rx, L.rz, L.lean) && armsClear([x, z], q.x, q.z, q.turn));
      if (!hinges.length) continue;
      tried.push(q);
      for (const [x, z] of hinges) {
        const V: Visor = { x, z, r: Math.hypot(L.rx - x, L.rz - z), out: Math.atan2(L.rz - z, L.rx - x), back: Math.atan2(q.z - z, q.x - x), turn: q.turn, path: [] };
        if (V.back < V.out) V.back += 2 * Math.PI;
        const path = visorPath(V);
        if (path) best = { V: { ...V, path }, out: q.out };
        if (path) break;
      }
      if (best) break;
    }
    if (best) {
      L.visor = best.V;
      L.out = Math.max(L.out, best.out, best.V.x + 0.36 - rail);
    } else Object.assign(L, { fold: 0, tuck: null, out: front(DOWN) });
  }
  const clears = (): boolean => [1, 2, 3, 4, 5, 6, 7, 8].every((i) => !blocked(stagePose(L, 0, 0, (L.lift * i) / 8)));
  while (L.level < 1 && !clears()) L.level = Math.min(1, L.level + 0.25);
  const up = front(stagePose(L, ...stowAt(L, 1)));
  L.park = L.fold === 0 && up > room && L.out <= room;
  if (!L.park && !L.tuck && !L.visor) L.out = Math.max(L.out, up);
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

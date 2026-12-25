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
import { bbChassisKeepOuts } from '../parts';
import { bbMouths } from '../robot';

/**
 * THE INTAKE'S LAYOUT AND ITS POSES, as plain numbers: `renderRobots.ts` (Low), `renderKitIntake.ts` (High)
 * and the RENDER lane all read this.
 *
 * ONE MACHINE, after the 2026-27 robots: a STAGE (two side arms, the roller, a front bar or a guard
 * sheet) swings on a line just behind the frame's face. That line is also the axis of the gearmotor and
 * of the SECOND STAGE, the wheels that pass an element up into the body, so the belts keep their length
 * at every angle. It is
 *  · FOLDED up inside the starting cube before the match and while the hopper is full (`bbIntakeStowed`);
 *  · FLOATED up by an element under the roller (`stageFloat`), and sprung back down.
 *
 * Everything is in the mouth's frame (`bbMouthFrame`): x out of the robot, y along the edge, z up.
 */
type Pt = [number, number];

/** planes across the mouth, as [outer, inner] distances in from its edge. The body's side plate
 *  stands in 0.30 to 0.46; outboard of it is the FLOWER ramp's own arm and belt */
export const Y_RAMP_BELT = [0.17, 0.27] as const;
export const Y_LUG = [0.46, 0.62] as const;
export const Y_BAR_ARM = [0.48, 0.6] as const;
export const Y_ARM = [BB_ARM_IN, BB_ARM_IN + BB_ARM_T] as const;
export const Y_BELT = [0.88, 1.08] as const;
/** the motor's own plate, and so the face of the motor */
export const Y_MOTOR = [1.18, 1.3] as const;
/** the gearmotor's length behind its face (in): a goBILDA 5203 */
const MOTOR_L = 131 / 25.4;
/** a servo's body, 40 × 20 × 40 mm, its flange 54 mm, its shaft 10 mm off the middle (in) */
export const SERVO = { l: 1.575, w: 0.787, h: 1.43, flange: 2.14, off: 0.39 } as const;
/** the least air between a roller's circle and any part it does not carry (in) */
export const BB_ROLLER_CLEAR = 0.1;
/** the stage's stop above its working height (rad) */
const MAX_FLOAT = 0.42;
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
  /** the stage's pivot */
  px: number;
  pz: number;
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
  /** the second stage's wheels across the mouth, its shaft's ends */
  feed: { y: number[]; y0: number; y1: number } | null;
  /** is there room for the gearmotor on the +y side, and for the servo on the −y side */
  motor: boolean;
  servo: boolean;
  /** what else swings on this mouth */
  swing: 'ramp' | 'bar' | null;
  side: boolean;
  /** the FLOWER ramp's pivot, and its servo's shaft */
  rx: number;
  rz: number;
  rsx: number;
  rsz: number;
  /** the servo stands up (a flank, where the body is close behind) or lies back */
  rsUp: boolean;
  /** how far the stage folds up (rad), and how far past the frame's face it still stands then */
  fold: number;
  out: number;
  /** how far it may float up (rad): its stop, or what stands over the mouth */
  lift: number;
  /** how far forward the FLOWER ramp leans when it is folded, for a turret's head to turn behind it */
  lean: number;
}

/** a point of the stage turned `a` up about its pivot */
export function stageAt(L: Pick<BbIntakeLay, 'px' | 'pz'>, x: number, z: number, a: number): Pt {
  const [dx, dz, c, s] = [x - L.px, z - L.pz, Math.cos(a), Math.sin(a)];
  return [L.px + dx * c - dz * s, L.pz + dx * s + dz * c];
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

/** ONE SIDE ARM's outline (x, z), counter-clockwise, `n` steps round a circle: the hull of its pivot
 *  hub, the axle's boss and what it carries, cut off flat at `armFloor` */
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
  // touches the pivot's hub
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

/** the two posts that stand the motor's plate off the pivot plate, behind the arm */
export const motorPosts = (L: Pick<BbIntakeLay, 'px' | 'pz'>): Pt[] => [166, 196].map((d): Pt => [L.px + 1.08 * Math.cos((d * Math.PI) / 180), L.pz + 1.08 * Math.sin((d * Math.PI) / 180)]);

/** the outline of everything the stage carries, down, for the fold's own clearance */
function stagePoints(L: BbIntakeLay): Pt[] {
  const p = [...armOutline(L, 12), ...ring(L.ax, L.az, L.r, 24)];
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

  const motor = !bare && !hits(px - 0.8, px + 0.8, half - Y_MOTOR[1] - MOTOR_L, half, pz - 0.75, pz + 0.75);
  const servo = !bare && !hits(px - 1.5, px + 0.5, -half, -(half - 2.4), pz - 0.45, pz + 0.45);
  // the second stage's wheels: over the body's feed, between the motor's end and the belt that turns them
  let feed: BbIntakeLay['feed'] = null;
  // (none where a low robot's top plate comes out over them to carry a launcher)
  const lid = bbUpperDeckZ(spec) - 0.4 < pz + 1.05 && over.some((k) => k.r > 0 && k.u + k.r > px - 1.2);
  if (motor && !lid) {
    const top = Math.min(1.9, half - Y_MOTOR[1] - MOTOR_L - 0.75);
    const low = roll.belt + 0.5;
    const y: number[] = [];
    for (let v = top; v >= Math.max(low, -2.6) && y.length < 4; v -= 1.27) if (!hits(px - 1, px + 1, v - 0.35, v + 0.35, pz - 1, pz + 1)) y.push(v);
    if (y.length > 1) feed = { y, y0: roll.belt - 0.2, y1: half - Y_MOTOR[1] - MOTOR_L - 0.02 };
  }

  const tubes = bbTubes(spec, m.edge);
  const L: BbIntakeLay = {
    ...roll, edge: m.edge, rail, tip, half, end, bare, px, pz, ax, az: roll.z,
    mid: !roll.mixed && reach > BB_TUBES_REACH && !bare ? { x: rail + tubes.x, z: 3.95, r: tubes.r } : null,
    bar: roll.mixed ? null : { x: tip, z0: side ? BB3_MOUTH_SLOT_Z + 0.02 : 2 * BB_POLLEN_R + 0.15, z1: side ? 4.4 : 3.95 },
    guard: roll.mixed ? [rad(28), rad(100)] : null,
    rod: roll.mixed ? [ax + (roll.r + 0.24) * Math.cos(rad(ROD)), roll.z + (roll.r + 0.24) * Math.sin(rad(ROD))] : null,
    feed, motor, servo, swing, side,
    plain: bbMouths(spec).length > 1 || launcher.kind === 'twinturret',
    rx: tip - BB_RAMP_PIVOT_BACK, rz: BB_RAMP_PIVOT_Z,
    rsx: rail + (end ? -3.2 : -2.2), rsz: end ? 5.4 : 5.3, rsUp: !end,
    fold: 0, out: 0, lift: MAX_FLOAT, lean: 0,
  };

  // HOW FAR IT FOLDS: up until it is behind the frame's face, or as near as it gets with nothing in the
  // way. The body behind it slopes up and back at a front or back mouth, and is upright at a flank
  const pts = dense(stagePoints(L), 0.5);
  const body = bbUpperBody(spec);
  const z1 = bbUpperDeckZ(spec) + 0.2;
  // (its top plate runs out to the foot of the slope, and carries the white front bar)
  const long = body ? body.x1 - body.x0 - 6 : 0;
  const run = Math.min(3, Math.max(0.8, bbMouths(spec).filter((q) => q.edge === 'front' || q.edge === 'back').length > 1 ? long / 2 : long));
  // a FLOWER ramp folded up in front of it: its sheet, and the feet of its arms
  const rampAt = (a: number): Pt[] => RAMP_FOLDED.map(([x, z]) => stageAt({ px: L.rx, pz: L.rz }, L.rx + x, L.rz + z, -a));
  if (swing === 'ramp') while (L.lean < 0.6 && rampAt(L.lean).some(([u, w]) => hits(u, u, -half, half, w, w))) L.lean += 0.02;
  const ramp = swing === 'ramp' ? dense(hull(rampAt(L.lean)), 0.5) : null;
  const shell = hull(pts);
  const side1 = armOutline(L, 12);
  const posts = motor ? motorPosts(L).flatMap(([x, z]) => ring(x, z, 0.11, 6)) : [];
  const blocked = (a: number): boolean =>
    posts.some(([x, z]) => within(side1, stageAt(L, x, z, -a))) ||
    (ramp !== null && (pts.some(([x, z]) => within(ramp, stageAt(L, x, z, a))) || ramp.some(([x, z]) => within(shell, stageAt(L, x, z, -a))))) ||
    pts.some(([x, z]) => {
      if (Math.hypot(x - px, z - pz) < 0.9) return false;
      const [u, w] = stageAt(L, x, z, a);
      const back = u - rail;
      if (w < BB_DECK_Z + 0.1 && back < -0.1 && z > w) return true;
      if (body && w > z1 - 0.55 && w < z1 + 1.2 && back < -2.72) return true;
      if (body && w < z1 && back < -2.72 - (end ? (run * Math.max(0, w - 4.9)) / Math.max(1, z1 - 4.9) : 0)) return true;
      return hits(u, u, -(half - Y_ARM[0]), half - Y_ARM[0], w, w);
    });
  for (let a = 0.02; a <= MAX_FLOAT; a += 0.02)
    if (blocked(a)) {
      L.lift = a - 0.02;
      break;
    }
  const front = (a: number): number => Math.max(...pts.map(([x, z]) => stageAt(L, x, z, a)[0])) - rail;
  L.out = front(0);
  if (!bare)
    for (let d = 2; d <= 150; d++) {
      const a = rad(d);
      if (blocked(a)) break;
      const o = front(a);
      if (o < L.out) [L.fold, L.out] = [a, o];
      if (o < -0.03) break;
    }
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

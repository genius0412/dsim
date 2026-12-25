/**
 * WHERE A DEFLECTOR LAUNCHER'S PARTS STAND (`sandbox.shot === 'deflector'`), in pure numbers: both
 * detail levels draw from this, and the body layout keeps its own parts out of it.
 *
 * The wheel is in the robot, under the turret's bore, and throws the element straight up it. Everything
 * powered is under the upper deck and bolted to it. The turret is a ring and one plate.
 *
 * The BAY FRAME: the origin on the bore's axis at the top of the upper deck, x toward the wheel, z up.
 * `yaw` turns it into the robot's; `side` is the y its belt is on.
 */
import type { RobotSpec } from '../../../types';
import { BB_FLYWHEEL_R, BB_HOOD_COMPRESSION, bbHead, bbUpperBody, bbUpperDeckZ, type BbHeadDims } from '../config';
import { bbIsTurreted, bbLauncherOf } from '../mechs';
import { turretLocal, turretRadius } from '../mounts';
import { bbChassisKeepOuts } from '../parts';
import { bbFixedAxisLocal, bbFixedFacing } from '../robot';

export interface BbBox {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  z0: number;
  z1: number;
}

/** the upper deck's plate, and the clear height under it the ring's bearing and its clamp take */
export const BB_DEFL_DECK_T = 0.2;
export const BB_DEFL_CEIL = -0.5;
/** a 72 mm flywheel, or a 48 mm one where the robot has no room for it */
export const BB_DEFL_WHEELS = [BB_FLYWHEEL_R, 24 / 25.4] as const;
/** 3 mm plate */
export const BB_DEFL_PLATE_T = 0.125;
/** how far under the wheel's axle the guide across from it reaches */
export const BB_DEFL_GUIDE = 0.55;
/** a bare 5203 and a full-size servo, with a little air */
const MOTOR_R = 0.73;
const MOTOR_L = 4.13;
const SERVO = { front: 0.69, back: 1.46, half: 0.4, d: 1.62 } as const;
/** the ring gears' module: 1.25 mm */
const GEAR_M = 1.25 / 25.4;
/** heights over the deck: the tilt ring, and the main ring over it */
export const BB_DEFL_TILT_Z = [0.12, 0.3] as const;
export const BB_DEFL_MAIN_Z = [0.34, 0.55] as const;

/** a fixed one has a plate of this thickness on the deck where a turret has its rings */
export const BB_DEFL_MOUNT_T = 0.12;

/** THE TURRET: a hub in a thin ball bearing, the main ring gear on it and the tilt ring under that */
export interface BbDeflectorRing {
  /** the hole the element comes up */
  bore: number;
  /** the bearing's inner and outer radius */
  hub: number;
  race: number;
  /** either ring gear's pitch radius and teeth */
  rp: number;
  n: number;
}
export function bbDeflectorRing(which: 0 | 1, spec: Pick<RobotSpec, 'length' | 'width'> & Partial<RobotSpec>): BbDeflectorRing {
  const R = bbHead(which).elemR;
  // POLLEN: a 95 x 120 mm bearing under a 110 tooth gear. NECTAR: 110 x 140 mm under 130 teeth
  const n = Math.min(which ? 130 : 110, Math.floor((2 * (turretRadius(spec) - 0.05)) / GEAR_M));
  const rp = (n * GEAR_M) / 2;
  const race = Math.min(which ? 2.756 : 2.362, rp - 0.3);
  return { bore: R + 0.12, hub: Math.max(R + 0.24, Math.min(which ? 2.165 : 1.87, race - 0.35)), race, rp, n };
}

/** a ring gear's own servo: its pinion flat on the deck, its case hanging under it */
export interface BbDeflectorDrive {
  phi: number;
  d: number;
  n: number;
  /** which way round the ring its case lies */
  turn: 1 | -1;
  /** the pinion and the case in plan, robot frame */
  box: { x0: number; x1: number; y0: number; y1: number };
}

export interface BbDeflectorBay {
  yaw: number;
  side: 1 | -1;
  /** the wheel: its radius, and its axle in the bay frame (y is 0) */
  wheel: { r: number; x: number; z: number };
  /** its motor's axis in the bay frame, past the wheel or behind the guide */
  motor: { x: number; z: number };
  /** the side plates' inner faces, off the middle */
  gap: number;
  /** the element's centre as it first meets the wheel, robot frame: where the feed ends */
  entry: { x: number; y: number; z: number };
  /** the hole the upper deck needs */
  bore: number;
  /** everything powered, robot frame, off the tiles */
  boxes: BbBox[];
  /** a turret's two servos: its yaw and its plate's tilt. Null where there is no place for one */
  yawDrive: BbDeflectorDrive | null;
  tiltDrive: BbDeflectorDrive | null;
  /** a fixed shooter's tilt servo: which side of the plate it is on, in the shooter's own frame */
  tiltSide: 1 | -1 | null;
}

/** THE PLATE'S PUSHROD on a fixed shooter: how far behind the hinge its crank reaches and how far behind
 *  the bore it runs (both on a POLLEN head), how far outside the element it runs, and its servo's output and horn. The
 *  servo stands on end further back still. */
export const BB_DEFL_ROD = { crank: 1.2, y: 0.75, z: -1, horn: 0.8, x: 2.28 } as const;

const hits = (a: BbBox, b: BbBox, pad = 0.05): boolean => a.x0 < b.x1 + pad && a.x1 > b.x0 - pad && a.y0 < b.y1 + pad && a.y1 > b.y0 - pad && a.z0 < b.z1 + pad && a.z1 > b.z0 - pad;
/** a box about the origin turned by `yaw`, moved to `(x, y, z)` */
function turned(b: BbBox, yaw: number, x: number, y: number, z: number): BbBox {
  const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
  const p = [[b.x0, b.y0], [b.x1, b.y0], [b.x0, b.y1], [b.x1, b.y1]].map(([u, v]) => [x + u * c - v * s, y + u * s + v * c]);
  const [xs, ys] = [p.map((q) => q[0]), p.map((q) => q[1])];
  return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys), z0: z + b.z0, z1: z + b.z1 };
}

/** the wheel, plates and motor of one arrangement, bay frame */
function machine(H: BbHeadDims, r: number, past: boolean, side: 1 | -1): { wheel: BbDeflectorBay['wheel']; motor: BbDeflectorBay['motor']; gap: number; boxes: BbBox[] } {
  const R = H.elemR;
  const gap = R + 0.15;
  const out = gap + BB_DEFL_PLATE_T;
  const wheel = { r, x: R + r - BB_HOOD_COMPRESSION, z: BB_DEFL_CEIL - r };
  const motor = { x: past ? wheel.x + r + 0.12 + MOTOR_R : -(R + 0.42 + MOTOR_R), z: BB_DEFL_CEIL - 0.04 - MOTOR_R };
  const x0 = past ? -(R + 0.36) : motor.x - MOTOR_R - 0.1;
  const x1 = past ? motor.x + MOTOR_R + 0.1 : wheel.x + r + 0.02;
  const lo = Math.min(wheel.x, motor.x) - 0.77;
  const hi = Math.max(wheel.x, motor.x) + 0.77;
  const y = out + 0.26;
  const flip = (b: BbBox): BbBox => (side > 0 ? b : { ...b, y0: -b.y1, y1: -b.y0 });
  return {
    wheel,
    motor,
    gap,
    boxes: [
      // the plates: round the wheel, down the guide opposite it, and out to the motor
      { x0: 0.25, x1: past ? wheel.x + r + 0.35 : x1, y0: -y, y1: y, z0: wheel.z - r - 0.02, z1: -BB_DEFL_DECK_T },
      { x0: -(R + 0.36), x1: 0.25, y0: -y, y1: y, z0: Math.min(wheel.z - BB_DEFL_GUIDE, past ? 0 : motor.z - MOTOR_R - 0.12), z1: -BB_DEFL_DECK_T },
      { x0, x1: past ? x1 : 0, y0: -y, y1: y, z0: Math.min(motor.z - MOTOR_R - 0.12, past ? 0 : wheel.z - BB_DEFL_GUIDE), z1: -BB_DEFL_DECK_T },
      { x0: lo, x1: hi, y0: out, y1: out + 0.8, z0: wheel.z - 0.8, z1: BB_DEFL_CEIL },
      { x0: motor.x - MOTOR_R, x1: motor.x + MOTOR_R, y0: gap - MOTOR_L - 0.02, y1: gap, z0: motor.z - MOTOR_R, z1: BB_DEFL_CEIL },
    ].map(flip),
  };
}

/**
 * ONE BAY PER HEAD (POLLEN's then NECTAR's, or the fixed shooter's), `[]` for every other launcher, and
 * null where the robot has no body under its deck (an import, a replay from before it) or no room in
 * it. `solid` is what else stands in the body.
 */
export function placeDeflector(spec: RobotSpec, solid: readonly BbBox[]): (BbDeflectorBay | null)[] {
  if (spec.sandbox?.shot !== 'deflector') return [];
  const l = bbLauncherOf(spec, 0);
  const turreted = bbIsTurreted(l);
  if (!turreted && l.kind !== 'fixed') return [];
  const at = turreted ? [turretLocal(spec, l.mount), ...(l.kind === 'twinturret' && l.mount2 ? [turretLocal(spec, l.mount2)] : [])] : [bbFixedAxisLocal(spec)];
  const body = bbUpperBody(spec);
  if (!body) return at.map(() => null);
  const face = turreted ? 0 : bbFixedFacing(spec);

  const deck = bbUpperDeckZ(spec);
  const walls: BbBox[] = [
    ...solid,
    ...bbChassisKeepOuts(spec).filter((k) => k.what === 'tube').map((k) => ({ x0: k.cx - k.hx! - 0.1, x1: k.cx + k.hx! + 0.1, y0: k.cy - k.hy! - 0.1, y1: k.cy + k.hy! + 0.1, z0: k.z0, z1: k.z1 })),
  ];
  // inside the body, or under the lobe of deck a ring at its edge stands on
  const lobe = turretRadius(spec) * 0.86;
  const inside = (b: BbBox): boolean => {
    const c = at.find((o) => b.x0 < o.x + 1.6 && b.x1 > o.x - 1.6 && b.y0 < o.y + 1.6 && b.y1 > o.y - 1.6);
    const grow = (v: number, own: number | undefined, s: 1 | -1): number => (own === undefined ? v : s * Math.max(s * v, s * own + lobe));
    return b.x0 > grow(body.x0 + 0.2, c?.x, -1) && b.x1 < grow(body.x1 - 0.1, c?.x, 1) && b.y0 > grow(body.y0 + 0.2, c?.y, -1) && b.y1 < grow(body.y1 - 0.2, c?.y, 1);
  };
  const free = (bs: readonly BbBox[], taken: readonly BbBox[]): boolean => bs.every((b) => inside(b) && !walls.some((w) => hits(b, w)) && !taken.some((t) => hits(b, t)));

  type Place = Omit<BbDeflectorBay, 'yawDrive' | 'tiltDrive'>;
  /** every arrangement of head `i` that fits, the best first */
  const places = (i: number, taken: readonly BbBox[]): Place[] => {
    const H = bbHead(i as 0 | 1);
    const c = at[i];
    const out: Place[] = [];
    // the wheel away from the front, where the feed comes from, then across, then forward
    for (const r of BB_DEFL_WHEELS) for (const past of [false, true]) for (const yaw of [Math.PI, Math.PI / 2, -Math.PI / 2, 0]) for (const side of [1, -1] as const) {
      const m = machine(H, r, past, side);
      const drop = Math.sqrt((r + H.elemR) ** 2 - (r + H.elemR - BB_HOOD_COMPRESSION) ** 2);
      const entry = { x: c.x, y: c.y, z: deck + m.wheel.z - drop };
      if (entry.z - H.elemR < 1) continue;
      const boxes = m.boxes.map((b) => turned(b, yaw, c.x, c.y, deck));
      if (!free(boxes, taken)) continue;
      const base = { yaw, side, wheel: m.wheel, motor: m.motor, gap: m.gap, entry };
      if (turreted) {
        out.push({ ...base, bore: bbDeflectorRing(i as 0 | 1, spec).race + 0.02, boxes, tiltSide: null });
        continue;
      }
      const k = H.elemR / 1.4;
      for (const t of [1, -1] as const) {
        const x = -BB_DEFL_ROD.x * k;
        // the servo's case beside the rod, its output across the plate, and the horn and rod
        const y = H.elemR + BB_DEFL_ROD.y;
        const ys = [y + 0.12, y + 0.2 + SERVO.d].map((v) => v * t).sort((a, b) => a - b);
        const own: BbBox[] = [
          { x0: x - BB_DEFL_ROD.horn - 0.64, x1: x - BB_DEFL_ROD.horn + 0.64, y0: ys[0], y1: ys[1], z0: BB_DEFL_ROD.z - 1.54, z1: -BB_DEFL_DECK_T },
          { x0: x - BB_DEFL_ROD.horn - 0.2, x1: x + 0.2, y0: t * y - 0.1, y1: t * y + 0.1, z0: BB_DEFL_ROD.z - 0.4, z1: -BB_DEFL_DECK_T },
        ].map((b) => turned(b, face, c.x, c.y, deck));
        if (!free(own, [...taken, ...boxes])) continue;
        out.push({ ...base, bore: H.elemR + 0.12, boxes: [...boxes, ...own], tiltSide: t });
        break;
      }
    }
    return out;
  };

  const drive = (i: number, taken: readonly BbBox[], pins: readonly { x: number; y: number; r: number }[]): { d: BbDeflectorDrive; box: BbBox; pin: { x: number; y: number; r: number } } | null => {
    const c = at[i];
    const { rp } = bbDeflectorRing(i as 0 | 1, spec);
    const base = Math.hypot(c.x, c.y) > 0.5 ? Math.atan2(-c.y, -c.x) : Math.PI;
    // off the middle of the front edge, the front arrow's place, wherever another is free
    for (const onArrow of [false, true]) for (const n of [44, 36, 28, 22]) for (let k = 0; k < 48; k++) for (const turn of [1, -1] as const) {
      const phi = base + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 24);
      const pr = (n * GEAR_M) / 2;
      const d = rp + pr;
      const pin = { x: c.x + Math.cos(phi) * d, y: c.y + Math.sin(phi) * d, r: pr + 0.08 };
      const u = [Math.cos(phi), Math.sin(phi)];
      const v = [-u[1] * turn, u[0] * turn];
      const cs = [[-SERVO.half, SERVO.front], [SERVO.half, SERVO.front], [-SERVO.half, -SERVO.back], [SERVO.half, -SERVO.back]].map(([a, b]) => [pin.x + u[0] * a + v[0] * b, pin.y + u[1] * a + v[1] * b]);
      const [xs, ys] = [cs.map((p) => p[0]), cs.map((p) => p[1])];
      const under: BbBox = { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys), z0: deck - BB_DEFL_DECK_T - SERVO.d, z1: deck - BB_DEFL_DECK_T };
      const over: BbBox = { x0: pin.x - pin.r, x1: pin.x + pin.r, y0: pin.y - pin.r, y1: pin.y + pin.r, z0: deck, z1: deck + BB_DEFL_MAIN_Z[1] };
      const box = { x0: Math.min(under.x0, over.x0), x1: Math.max(under.x1, over.x1), y0: Math.min(under.y0, over.y0), y1: Math.max(under.y1, over.y1) };
      if (!onArrow && box.x1 > body.x1 - 1.1 && box.y1 > -1.3 && box.y0 < 1.3) continue;
      if (!free([under, over], []) || taken.some((t) => hits(under, t))) continue;
      if (pins.some((p) => Math.hypot(p.x - pin.x, p.y - pin.y) < p.r + pin.r)) continue;
      // off the other head's ring
      if (at.some((o, j) => j !== i && Math.hypot(o.x - pin.x, o.y - pin.y) < bbDeflectorRing(j as 0 | 1, spec).rp + pin.r + 0.1)) continue;
      return { d: { phi, d, n, turn, box }, box: under, pin };
    }
    return null;
  };
  /** both servos of every head, and how many found no place */
  const finish = (ps: readonly Place[]): { bays: BbDeflectorBay[]; missing: number } => {
    const taken = ps.flatMap((p) => p.boxes);
    const pins: { x: number; y: number; r: number }[] = [];
    let missing = 0;
    const bays = ps.map((p): BbDeflectorBay => ({ ...p, boxes: [...p.boxes], yawDrive: null, tiltDrive: null }));
    if (turreted) for (const which of ['yawDrive', 'tiltDrive'] as const) bays.forEach((b, i) => {
      const g = drive(i, taken, pins);
      if (!g) return void missing++;
      taken.push(g.box);
      pins.push(g.pin);
      b.boxes.push(g.box);
      b[which] = g.d;
    });
    return { bays, missing };
  };

  let best: { bays: (BbDeflectorBay | null)[]; missing: number } | null = null;
  const first = places(0, []);
  const sets: Place[][] = at.length > 1 ? first.flatMap((a) => places(1, a.boxes).map((b) => [a, b])) : first.map((a) => [a]);
  // the biggest wheels first, then the order they were tried in
  const size = (s: readonly Place[]): number => -s.reduce((n, p) => n + p.wheel.r, 0);
  sets.sort((a, b) => size(a) - size(b));
  for (const s of sets) {
    const got = finish(s);
    if (!best || got.missing < best.missing) best = got;
    if (!best.missing) break;
  }
  return best?.bays ?? at.map(() => null);
}

/** a side plate's corners `[x, z, radius]` in the bay frame, CCW: over the bore, round the wheel's
 *  bearing and out to the motor. The wheel's rim shows under it. */
export function bbDeflectorPlate(b: BbDeflectorBay, R: number): (readonly [number, number, number])[] {
  const { wheel: w, motor: m } = b;
  const top = BB_DEFL_CEIL + 0.03;
  const lip = w.z - BB_DEFL_GUIDE;
  const g = -(R + 0.32);
  return m.x > 0
    ? [[g, top, 0.1], [g, lip, 0.2], [0.2, lip, 0.4], [w.x - 0.35, w.z - 0.78, 0.5], [w.x + 0.45, w.z - 0.76, 0.5], [m.x + 0.4, m.z - 0.82, 0.5], [m.x + 0.8, m.z - 0.4, 0.5], [m.x + 0.8, top, 0.1]]
    : [[m.x - 0.8, top, 0.1], [m.x - 0.8, m.z - 0.4, 0.5], [m.x - 0.4, m.z - 0.8, 0.5], [g, lip, 0.4], [0.2, lip, 0.4], [w.x - 0.35, w.z - 0.78, 0.5], [w.x + 0.4, w.z - 0.72, 0.5], [w.x + 0.82, w.z + 0.1, 0.5], [w.x + 0.82, top, 0.1]];
}

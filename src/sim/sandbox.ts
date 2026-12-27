import type { RobotSpec, SandboxHood, SandboxShot, SandboxSpec, SandboxTuning, SandboxTurret } from '../types';
import { FLY_EXIT_MAX, GRAVITY, HELD_SLIDE_SPEED, TURN_MAX_SPEED, WHEEL_DIAMETER_MM } from '../config';
import { clamp, dcos, dsin, hyp, wrapAngle } from '../math';
import { tuneInside } from './imported';
import { onDial, SANDBOX_LIMITS, SANDBOX_TUNE } from './sandboxLimits';

/**
 * SANDBOX ROBOTS — `RobotSpec.sandbox` (owner, 2026-12-25: "A sandbox where there are less limits to
 * robot configuration ... so that teams can configure a robot that is as close to their real robot as
 * possible"). A standard robot is a handful of picks and plays ranked. A sandbox robot is the same
 * chassis and mechanisms with the numbers opened up, and plays where an imported robot does: solo
 * practice, Free Drive, custom rooms and LAN, never ranked or records (`src/net/unranked.ts`).
 *
 * What it adds, all of it here and all of it absent on every other robot:
 *   · HOW THE LAUNCHER SPINS THE ELEMENT (`shot`): the flight curves (`spinStep`) and the launcher
 *     solves for the curve (`solveSpun`);
 *   · THE HOOD'S TRAVEL (`hood`), down to one angle;
 *   · A TURRET'S TRAVEL (`turret`), or none for one that turns for ever;
 *   · MEASURED NUMBERS over the derived ones (`tune`, the importer's own `ImportTuning` and a top shot
 *     speed), and the drive wheel's own diameter (`wheelMm`);
 *   · WIDE RANGES on the dials a standard robot has too: rpm, mass, size, height, the setpoint wheel,
 *     Chain Reaction's clearance and catapult. All of them are in `sandboxLimits.ts`.
 *
 * A LEAF, like `imported.ts`: `coerceSpec` depends on it. Deterministic (`dsin`/`dcos`).
 */

/**
 * WHERE A COUNTER-ROLLER HOOD MOVES when the player has not said (owner, 2026-12-26: it "has a massive hood
 * range for no reason"). The rollers sit in the hood and turn off the flywheel's own drive, so the whole
 * assembly tilts and it is built around the few angles it shoots at. Whole degrees above level.
 */
export const SANDBOX_FLAT_HOOD: SandboxHood = { min: 45, max: 70 };
/** A topspin guide's: flatter than this and it would swing down through the element coming up behind it. */
export const SANDBOX_TOPSPIN_HOOD: SandboxHood = { min: 50, max: 80 };
/**
 * A limited turret's travel, whole degrees, both ends together. 350 and not 360: the angle is carried
 * wrapped, so the two stops need a gap between them for "which side of the back is it on" to have an
 * answer. A turret that reaches all the way round is a continuous one (`turret` absent).
 */
export const SANDBOX_TURRET_SPAN = 350;

export const SANDBOX_SHOTS: readonly SandboxShot[] = ['backspin', 'flat', 'topspin', 'deflector'];

/**
 * WHAT EACH LAUNCHER DOES TO THE SHOT.
 *
 * `spin` is the rate the Magnus force turns the velocity in its own vertical plane, 1/s, positive for
 * backspin (it lifts). APPROX: for a 5-in artifact off a 96-mm wheel at 2700 rpm the ball leaves at
 * about 60 rad/s, and a lift coefficient near 0.2 at that spin ratio gives 0.19/s. That is 40 in/s² on a
 * 215 in/s shot against gravity's 386: a flatter, slightly slower arc, not a floater.
 *
 * `power` scales the fastest exit. A deflector gives up speed in the bounce off its plate (APPROX
 * 15%), and the plate rubs a little backspin on. `wheel` scales the exit speed a setpoint wheel gives
 * (`flyExitSpeedAt`'s efficiency is one wheel against a hood).
 *
 * `flat` is one flywheel against a hood lined with small COUNTER ROLLERS that turn against it and take
 * the spin off again, leaving a trace of backspin. APPROX, `wheel` 1.3: a wheel against a plain hood
 * rolls the element at half its surface speed, and a thin shell rolling carries 2/3 as much energy in
 * its spin as in its flight. The rollers are geared to nothing that drives the shot, so they only turn
 * that spin into speed: √(1 + 2/3) = 1.29.
 */
export const SANDBOX_SHOT_PHYSICS: Readonly<Record<SandboxShot, { spin: number; power: number; wheel: number }>> = {
  backspin: { spin: 0.19, power: 1, wheel: 1 },
  flat: { spin: 0.02, power: 1, wheel: 1.3 },
  topspin: { spin: -0.19, power: 1, wheel: 1 },
  deflector: { spin: 0.05, power: 0.85, wheel: 0.85 },
};

/** `flat` in a replay recorded before `SIM_PATCH` 17, which is what `RobotSpec.bbLowDeck` marks */
const FLAT_BEFORE_17 = { spin: -0.03, power: 1, wheel: 1.9 } as const;

const shotPhysics = (spec: RobotSpec, shot: SandboxShot): { spin: number; power: number; wheel: number } =>
  shot === 'flat' && spec.bbLowDeck ? FLAT_BEFORE_17 : SANDBOX_SHOT_PHYSICS[shot];

/** is this robot in a replay from before `SIM_PATCH` 19, which it has to step like (`stampReplayRules`)? */
export const beforePatch19 = (spec: RobotSpec): boolean => !!(spec.sandbox?.pre19 || spec.bbLowDeck);

/** a robot's own numbers over the derived ones: an import's practice tuning, or a sandbox robot's */
export function tuneOf(spec: RobotSpec): SandboxTuning | undefined {
  return spec.imported?.tune ?? spec.sandbox?.tune;
}

/** the hood travel this sandbox robot has of its own: what the player set, else its launcher's (a
 *  counter-roller and a topspin guide have one). `undefined` is the game's own hood, and so is every robot that is not sandbox. */
export function sandboxHoodTravel(spec: RobotSpec): SandboxHood | undefined {
  const sb = spec.sandbox;
  if (!sb) return undefined;
  if (sb.hood || beforePatch19(spec)) return sb.hood;
  return sb.shot === 'flat' ? SANDBOX_FLAT_HOOD : sb.shot === 'topspin' ? SANDBOX_TOPSPIN_HOOD : undefined;
}

/** drive rpm at the wheel the sim's speeds are calibrated on: a sandbox robot's own wheel, bigger or
 *  smaller, is that many turns more or fewer (speed up, force down, and the reverse) */
export function atReferenceWheel(spec: RobotSpec, rpm: number): number {
  const mm = spec.sandbox?.wheelMm;
  return mm === undefined ? rpm : (rpm * mm) / WHEEL_DIAMETER_MM;
}

/** the fastest this chassis turns, rad/s. A sandbox robot's turn is its own up to where the solver's guard is */
export function turnCap(spec: RobotSpec): number {
  return spec.sandbox && !beforePatch19(spec) ? (SANDBOX_TUNE.turnRate.max * Math.PI) / 180 : TURN_MAX_SPEED;
}

/** how fast a held element slides to its slot, in/s: always faster than the chassis drives at it
 *  (`HELD_SLIDE_SPEED`), which a sandbox robot's own top speed can pass. Never above the shared one on
 *  a robot that drives under 130. */
export function heldSlide(spec: RobotSpec, topSpeed: number): number {
  return spec.sandbox ? Math.max(HELD_SLIDE_SPEED, topSpeed * 1.15) : HELD_SLIDE_SPEED;
}

/** the spin this robot's launcher puts on a shot (`SANDBOX_SHOT_PHYSICS.spin`); 0 for every other robot */
export function shotSpin(spec: RobotSpec): number {
  return spec.sandbox ? shotPhysics(spec, spec.sandbox.shot).spin : 0;
}

/** what a setpoint wheel's exit speed (under one wheel, `flyExitSpeedAt`) is multiplied by on this robot; 1 for every other robot */
export function wheelGain(spec: RobotSpec): number {
  return spec.sandbox ? shotPhysics(spec, spec.sandbox.shot).wheel : 1;
}

/** the fastest this robot's launcher throws, given the game's own cap: a sandbox robot's own top shot speed
 *  when it has one, else the cap less what its launcher gives up */
export function shotPower(spec: RobotSpec, cap: number): number {
  return spec.sandbox ? (spec.sandbox.tune?.shotSpeed ?? cap * shotPhysics(spec, spec.sandbox.shot).power) : cap;
}

/** the fastest a setpoint wheel throws on this robot, in/s, however fast it turns. The top shot speed is for a
 *  launcher that sets its own speed: at a wheel speed the wheel is the answer */
export function wheelExitCap(spec: RobotSpec): number {
  return spec.sandbox && !beforePatch19(spec) ? SANDBOX_TUNE.shotSpeed.max : FLY_EXIT_MAX;
}

/**
 * ONE TICK OF SPIN ON A SHOT IN THE AIR: the velocity turns in its own vertical plane, toward up for
 * backspin. Speed is unchanged to first order, which is what a force square to the motion does. Every
 * flight stage calls it straight after gravity (2D's, DECODE's, 3D's before its solve) and so does every
 * run-forward of one, so a predicted shot and the shot are the same curve.
 */
export function spinStep(v: { x: number; y: number }, vz: number, spin: number, dt: number): number {
  const vh = hyp(v.x, v.y);
  if (vh < 1) return vz;
  const k = 1 - (spin * vz * dt) / vh;
  v.x *= k;
  v.y *= k;
  return vz + spin * vh * dt;
}

/**
 * WHERE A SPUN SHOT IS when it has covered `d` inches of ground: its height over the muzzle, and the
 * time it took. The exact solution of `spinStep`'s motion (a constant turn plus gravity is a cycloid),
 * with the time found by a fixed number of Newton steps from the spinless answer.
 */
function spunAt(speed: number, angle: number, spin: number, d: number): { z: number; t: number } {
  const c = GRAVITY / spin;
  const a = speed * dcos(angle) - c;
  const b = speed * dsin(angle);
  let t = d / Math.max(speed * dcos(angle), 1);
  let sn = 0;
  let cs = 1;
  for (let i = 0; i < 4; i++) {
    sn = dsin(spin * t);
    cs = dcos(spin * t);
    const x = c * t + (a * sn - b * (1 - cs)) / spin;
    const vx = c + a * cs - b * sn;
    t = clamp(t + (d - x) / Math.max(vx, 1), 0, 4);
  }
  sn = dsin(spin * t);
  cs = dcos(spin * t);
  return { z: (a * (1 - cs) + b * sn) / spin, t };
}

/**
 * A SHOT SOLVED FOR ITS SPIN. `base(dh)` is the launcher's own spinless solve for a target `dh` above the
 * muzzle, stops and all; this aims it at a height that is off by what the spin does to the arc, found by
 * a fixed number of corrections. With no spin it is `base` exactly.
 */
export function solveSpun<S extends { speed: number; angle: number }>(d: number, dh: number, spin: number, base: (dh: number) => S): S & { t?: number } {
  if (spin === 0) return base(dh);
  let at = dh;
  let sol = base(at);
  let hit = spunAt(sol.speed, sol.angle, spin, d);
  for (let i = 0; i < 5; i++) {
    at += dh - hit.z;
    sol = base(at);
    hit = spunAt(sol.speed, sol.angle, spin, d);
  }
  return { ...sol, t: hit.t };
}

// ---- the turret's travel ----------------------------------------------------------------------------

/** a limited turret's middle and half-travel, rad: the middle is measured from chassis forward */
export function turretTravel(spec: RobotSpec): { mid: number; half: number } | null {
  const t = spec.sandbox?.turret;
  if (!t) return null;
  const k = Math.PI / 180;
  return { mid: wrapAngle((t.face + (t.left - t.right) / 2) * k), half: ((t.left + t.right) / 2) * k };
}

/**
 * WHERE A LIMITED TURRET IS AND WHERE IT CAN GO, as angles from the middle of its travel, unwrapped: a
 * turret that has to get from one stop to the other goes back through the middle, never across the gap.
 * `null` for a continuous turret.
 */
export function turretRange(spec: RobotSpec, heading: number, now: number, want: number): { base: number; half: number; now: number; want: number } | null {
  const tr = turretTravel(spec);
  if (!tr) return null;
  const base = heading + tr.mid;
  return { base, half: tr.half, now: wrapAngle(now - base), want: clamp(wrapAngle(want - base), -tr.half, tr.half) };
}

/** a world yaw brought inside this robot's turret travel (unchanged on a continuous one) */
export function clampTurretYaw(spec: RobotSpec, heading: number, yaw: number): number {
  const g = turretRange(spec, heading, yaw, yaw);
  return g ? wrapAngle(g.base + g.want) : yaw;
}

/** a rate-limited turn toward `want` that stays inside the travel: DECODE's and Chain Reaction's turret */
export function slewLimitedTurret(spec: RobotSpec, heading: number, now: number, want: number, maxStep: number): number {
  const g = turretRange(spec, heading, now, want);
  if (!g) return wrapAngle(now + clamp(wrapAngle(want - now), -maxStep, maxStep));
  return wrapAngle(g.base + clamp(g.now + clamp(g.want - g.now, -maxStep, maxStep), -g.half, g.half));
}

/** how far inside its stop a turret is brought when the chassis turns to help it, rad (4°) */
const TURRET_STOP_MARGIN = (4 * Math.PI) / 180;

/**
 * HOW FAR THE CHASSIS HAS TO TURN for a turret with stops to reach a world yaw, rad, signed; 0 when it is
 * already inside the travel, and always 0 for a continuous turret. While the driver holds fire on a goal
 * past a stop, each game's aim assist turns the robot by this much, as it does for a fixed launcher:
 * otherwise the robot holds its shot and nothing says why. Inside the travel the heading is the driver's.
 * `spread` keeps that much of the travel free on each side of `yaw`, for two turrets aiming either side of it.
 */
export function turretStopTurn(spec: RobotSpec, heading: number, yaw: number, spread = 0): number {
  const tr = turretTravel(spec);
  if (!tr) return 0;
  const at = wrapAngle(yaw - heading - tr.mid);
  const half = tr.half - spread;
  if (Math.abs(at) <= half) return 0;
  return Math.sign(at) * (Math.abs(at) - Math.max(half - TURRET_STOP_MARGIN, 0));
}

// ---- the coercer --------------------------------------------------------------------------------------

const whole = (v: unknown, lo: number, hi: number, d: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.round(clamp(v, lo, hi)) : d;

function coerceHood(raw: unknown): SandboxHood | undefined {
  if (typeof raw !== 'object' || raw === null) return undefined;
  const h = raw as Record<string, unknown>;
  const L = SANDBOX_LIMITS.hood;
  const min = onDial(h.min, L, L.min);
  return { min, max: Math.max(min, onDial(h.max, L, L.max)) };
}

function coerceTurret(raw: unknown): SandboxTurret | undefined {
  if (typeof raw !== 'object' || raw === null) return undefined;
  const t = raw as Record<string, unknown>;
  const f = whole(t.face, -360, 360, 0);
  const face = ((((f + 180) % 360) + 360) % 360) - 180;
  const left = whole(t.left, 0, SANDBOX_TURRET_SPAN, 90);
  const right = Math.min(whole(t.right, 0, SANDBOX_TURRET_SPAN, 90), SANDBOX_TURRET_SPAN - left);
  return { face: face === -180 ? 180 : face, left, right };
}

/**
 * `raw` as a sandbox robot's extra settings, or undefined when it is not one. IDEMPOTENT, and read from
 * the raw input only, never from a base robot, so switching back to a standard robot (which sends none)
 * takes them off.
 */
export function coerceSandbox(raw: unknown): SandboxSpec | undefined {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return undefined;
  const r = raw as Record<string, unknown>;
  const out: SandboxSpec = { shot: SANDBOX_SHOTS.includes(r.shot as SandboxShot) ? (r.shot as SandboxShot) : 'backspin' };
  const hood = coerceHood(r.hood);
  if (hood) out.hood = hood;
  const turret = coerceTurret(r.turret);
  if (turret) out.turret = turret;
  if (typeof r.wheelMm === 'number' && Number.isFinite(r.wheelMm)) out.wheelMm = onDial(r.wheelMm, SANDBOX_LIMITS.wheelMm, WHEEL_DIAMETER_MM);
  const tune = tuneInside(r.tune, SANDBOX_TUNE);
  if (tune) out.tune = tune;
  return out;
}

/** are two robots the same sandbox build (or both standard)? */
export const sameSandbox = (a: RobotSpec, b: RobotSpec): boolean => JSON.stringify(coerceSandbox(a.sandbox)) === JSON.stringify(coerceSandbox(b.sandbox));

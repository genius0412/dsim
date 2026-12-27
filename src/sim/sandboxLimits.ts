import type { SandboxTuning } from '../types';

/**
 * WHAT EACH DIAL OF A SANDBOX ROBOT MAY READ (owner, 2026-12-26: "The limits need to be even more lenient
 * for sandbox. Like rpm and stuff are still the same."). A standard robot's ranges are balance; none of
 * these are. A dial here stops where the SIMULATION stops holding, or at an FTC rule about the robot
 * itself: the 18-in starting cube (R102), and four elements at a time (G407). There is no weight rule
 * (R104), so mass is a measured cap like the rest. The caps were measured, both physics steps and all
 * three games: `docs/area/physics.md`, "Sandbox limits".
 *
 * ⚠️ NOTHING OUTSIDE THE SANDBOX READS THIS FILE. Where a standard robot has the same dial its range is
 * its own constant (`DRIVETRAIN_LIMITS`, `FLY_RPM_*`, `IMPORT_TUNE`), and the coercer picks the table by
 * the robot's own `sandbox` field, so a standard robot that claims one of these numbers is still clamped.
 *
 * `step` is the grid the coercer puts a value on. Every one divides the grid the dial had before, so a
 * robot saved then reads the same number.
 *
 * A LEAF: types only.
 */
export interface DialRange {
  min: number;
  max: number;
  step: number;
}

export const SANDBOX_LIMITS = {
  /** wheel rpm after the gearbox, every drivetrain and both sets of a butterfly */
  driveRpm: { min: 20, max: 2000, step: 1 },
  /** drive wheel diameter, mm. The sim's rpm is calibrated on a 104-mm wheel, which is also the default */
  wheelMm: { min: 30, max: 250, step: 1 },
  /** no rule limits a robot's weight (R104) */
  massLb: { min: 5, max: 150, step: 0.1 },
  /** the smallest chassis, both ways. The largest is still the starting cube's (each game's own reading) */
  size: { min: 8, max: 18, step: 0.25 },
  /** BIOBUZZ: every launcher stands under 12 in or folds to it, and a shorter robot has nowhere to put one */
  heightIn: { min: 12, max: 18, step: 0.25 },
  flyRpm: { min: 50, max: 15000, step: 1 },
  flyWheelMm: { min: 20, max: 250, step: 1 },
  /** seconds per element; a tick is 0.017 */
  feedS: { min: 0.02, max: 5, step: 0.01 },
  /** degrees above level */
  hood: { min: 0, max: 90, step: 1 },
  /** Chain Reaction */
  clearance: { min: 0.1, max: 3, step: 0.05 },
  catapultRange: { min: 10, max: 250, step: 1 },
  catapultYaw: { min: -180, max: 180, step: 1 },
} as const satisfies Record<string, DialRange>;

/** the measured numbers' ranges (`SandboxSpec.tune`), which an import's `IMPORT_TUNE` does not follow */
export const SANDBOX_TUNE: Readonly<Record<keyof SandboxTuning, DialRange>> = {
  topSpeed: { min: 5, max: 250, step: 0.1 },
  accel: { min: 20, max: 3000, step: 1 },
  turnRate: { min: 10, max: 1200, step: 1 },
  aimTurn: { min: 10, max: 1200, step: 1 },
  shotInterval: { min: 0.02, max: 10, step: 0.01 },
  spinUp: { min: 100, max: 100000, step: 100 },
  intakeTime: { min: 0.05, max: 20, step: 0.01 },
  reload: { min: 0.02, max: 10, step: 0.01 },
  turretSlew: { min: 5, max: 3600, step: 1 },
  rampDeployS: { min: 0.02, max: 5, step: 0.01 },
  shotSpeed: { min: 40, max: 600, step: 1 },
};

/**
 * A sandbox robot's shove (`shoveMass`, how much authority it has in a collision) stays inside this,
 * whatever mass, gearing and acceleration it is given. It goes with mass SQUARED over the motor's pull,
 * so 5 lb against 150 lb is 1700 to 1, and no contact solver holds that: measured, a pushed robot is
 * driven clean through from about 300 to 1. The two ends here are 160 to 1 and hold. It changes how hard
 * the extremes push and nothing about how they drive (the drive force is this times the acceleration).
 */
export const SANDBOX_SHOVE = { min: 2, max: 320 } as const;
/**
 * ...AND THE 2D ROBOT SOLVE'S CONTACT STIFFNESS, Hz, on a tick where the hardest push on the field could
 * accelerate the lightest robot past `accel` in/s², and one of the robots is a sandbox one. A contact gives
 * way by that acceleration over its stiffness squared: at the shared 12 Hz (`PHYS_CONTACT_FREQ`) a light
 * robot sinks 2.6 in into a heavy one at 40 to 1 and 9 in at 80, and 45 holds both to nothing. A room of
 * standard robots is always at the shared one. 3D's contacts are stiff already (`BB3_CONTACT_FREQ`).
 */
export const SANDBOX_CONTACT = { accel: 500, freq: 45 } as const;

/** `v` inside `r` and on its grid; `d` when it is not a number */
export function onDial(v: unknown, r: DialRange, d: number): number {
  const c = Math.min(Math.max(typeof v === 'number' && Number.isFinite(v) ? v : d, r.min), r.max);
  return Number(Math.min(Math.max(Math.round(c / r.step) * r.step, r.min), r.max).toFixed(4));
}

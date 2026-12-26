/**
 * THE PRACTICE-TUNING FIELDS (`ImportTuning`, `docs/area/robot-import.md`, "Practice tuning"): which
 * ones a build has, and the number the sim derives for each when it is not tuned (what the field
 * shows until the player types over it). Editor-only; the sim reads the values where it reads its
 * own (`driveParams`, each game's fire, intake and turret code). A sandbox robot has the same ones over
 * its own ranges (`SANDBOX_TUNE`), and its top shot speed.
 */
import type { GameId } from '../../games/types';
import type { SandboxTuning, RobotSpec } from '../../types';
import * as C from '../../config';
import { driveParams, withoutTune } from '../../sim/drivetrain';
import { shotPower, tuneOf } from '../../sim/sandbox';
import { SANDBOX_TUNE } from '../../sim/sandboxLimits';
import { decodeFixedLauncher } from '../../sim/fixedShot';
import { IMPORT_TUNE } from '../../sim/imported';
import { BB_LAUNCH_SPEED_MAX, BB_DUMP_RELOAD_S, BB_FIRE_INTERVAL, BB_FIXED_FLY_DEFAULT, BB_HOOD_DEFAULT_DEG, BB_RAMP_DEPLOY_S, BB_TURRET_SLEW } from '../../games/biobuzz/config';
import { bbIntakeKindOf, bbIsTurreted, bbLauncherOf } from '../../games/biobuzz/mechs';
import { CHAIN_DUMP_INTERVAL, CHAIN_FIRE_INTERVAL, CHAIN_TURRET_SLEW, CHAIN_TWIN_FIRE_MULT } from '../../games/chain/config';
import { TUNE_COPY } from './tuneCopy';

export type TuneKey = keyof SandboxTuning;

export interface TuneField {
  key: TuneKey;
  label: string;
  unit: string;
  /** what the sim derives for this build, in the field's unit */
  calculated: number;
  min: number;
  max: number;
  step: number;
}

const DEG = 180 / Math.PI;

/** a field over this robot's range for it, its calculated value put inside */
function field(spec: RobotSpec, key: TuneKey, calculated: number): TuneField {
  const L = spec.sandbox || key === 'shotSpeed' ? SANDBOX_TUNE[key] : IMPORT_TUNE[key];
  return { key, label: TUNE_COPY.fields[key].label, unit: TUNE_COPY.fields[key].unit, calculated: Math.min(L.max, Math.max(L.min, calculated)), min: L.min, max: L.max, step: L.step };
}

/** the Drivetrain step's three: top speed, acceleration, turn rate. An untuned turn rate follows a
 *  tuned top speed (`driveParams`), so its calculated value is read with the speed tuning on. */
export function driveTuneFields(spec: RobotSpec): TuneField[] {
  const p = driveParams(withoutTune(spec));
  const speed = tuneOf(spec)?.topSpeed;
  const only: SandboxTuning = { topSpeed: speed };
  const fast: RobotSpec = spec.imported ? { ...spec, imported: { ...spec.imported, tune: only } } : { ...spec, sandbox: spec.sandbox && { ...spec.sandbox, tune: only } };
  const turn = speed !== undefined ? driveParams(fast).maxTurn : p.maxTurn;
  return [field(spec, 'topSpeed', p.maxSpeed), field(spec, 'accel', p.accel), field(spec, 'turnRate', turn * DEG)];
}

/** the Mechanisms step's: what this build's launcher, intake and ramp have */
export function mechTuneFields(game: GameId, spec: RobotSpec): TuneField[] {
  const s = withoutTune(spec);
  const out: TuneField[] = [];
  const spinUp = (): number => C.FLY_RAMP_RPM_S * (1 - C.FLY_RAMP_INERTIA_SLOW * Math.min(1, Math.max(0, s.flywheelInertia)));
  // a launcher at a wheel speed throws what the wheel throws, so only one that solves its shot has a top
  const topShot = (cap: number): void => {
    if (spec.sandbox && !s.flywheel) out.push(field(spec, 'shotSpeed', shotPower(s, cap)));
  };
  if (game === 'decode') {
    const ip = C.INTAKE_PRESETS[s.intake];
    const sort = s.canSort ? C.SORT_FIRE_PENALTY : 0;
    const shot = s.flywheel ? Math.max(s.flywheel.feedS + sort, ip.fireCap) : Math.max(ip.fireInterval + sort, ip.fireCap);
    out.push(field(spec, 'shotInterval', shot));
    if (s.flywheel) out.push(field(spec, 'spinUp', spinUp()));
    topShot(C.LAUNCH_MAX_SPEED);
    if (decodeFixedLauncher(s)) out.push(field(spec, 'aimTurn', driveParams(s).maxTurn * DEG));
    if (s.intake !== 'none') out.push(field(spec, 'intakeTime', 1));
  } else if (game === 'biobuzz') {
    const l = bbLauncherOf(s, BB_HOOD_DEFAULT_DEG);
    if (l.kind === 'fixed') {
      out.push(field(spec, 'shotInterval', s.flywheel?.feedS ?? BB_FIXED_FLY_DEFAULT.feedS));
      out.push(field(spec, 'spinUp', spinUp()));
      out.push(field(spec, 'aimTurn', driveParams(s).maxTurn * DEG));
    } else if (l.kind === 'dumper') {
      out.push(field(spec, 'reload', BB_DUMP_RELOAD_S));
    } else if (bbIsTurreted(l)) {
      out.push(field(spec, 'shotInterval', BB_FIRE_INTERVAL));
      out.push(field(spec, 'turretSlew', BB_TURRET_SLEW * DEG));
    }
    if (l.kind !== 'dumper') topShot(BB_LAUNCH_SPEED_MAX);
    out.push(field(spec, 'intakeTime', 1));
    if (bbIntakeKindOf(s) === 'ramp') out.push(field(spec, 'rampDeployS', BB_RAMP_DEPLOY_S));
  } else {
    if (s.scoreMode === 'turret' || s.scoreMode === 'twinturret') {
      out.push(field(spec, 'shotInterval', s.scoreMode === 'twinturret' ? CHAIN_FIRE_INTERVAL / CHAIN_TWIN_FIRE_MULT : CHAIN_FIRE_INTERVAL));
      out.push(field(spec, 'turretSlew', CHAIN_TURRET_SLEW * DEG));
    } else if (s.scoreMode === 'dumper') {
      out.push(field(spec, 'reload', CHAIN_DUMP_INTERVAL));
    }
  }
  return out;
}

/** `tune` with `key` set, or cleared when `v` is undefined; undefined when nothing is left */
export function setTune(tune: SandboxTuning | undefined, key: TuneKey, v: number | undefined): SandboxTuning | undefined {
  const next: SandboxTuning = { ...(tune ?? {}) };
  if (v === undefined) delete next[key];
  else next[key] = v;
  return Object.keys(next).length ? next : undefined;
}

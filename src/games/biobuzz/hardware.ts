import type { RobotSpec } from '../../types';
import { bbAutoIntakeArm, bbIntakeArmFits, bbIntakeFolds } from './intakeStage';
import { bbAutoSorts, bbIntakeKindOf, bbLauncherOf, bbLiftOf, bbNectarRejectOf } from './mechs';
import { bbIntakeEdges, bbIntakeMountOf } from './mounts';
import { BB3_STOW_MAX, BB_SIZE_STEP } from './config';
import { bbStartBox } from './legal';
import { rpmLimits } from '../../sim/drivetrain';

/**
 * R503: EIGHT MOTORS AND EIGHT SERVOS (owner, 2026-12-28: "I am pretty sure the robots are still illegal"). The
 * builder counted neither, so 24 % of the loadouts it offered could not be built: a double turret on a swerve is
 * ten servos before its intake folds.
 *
 *   motors  four drive · two on a single launcher, one on each head of a double · one on a dumper's bucket · one on
 *           each intake · one on the Box Tube
 *   servos  a turret's yaw, hood and gate, on each head · a fixed shooter's hood and gate · four to steer a swerve,
 *           two to shift a butterfly · one to lift each folding intake · one each for a sorter, a NECTAR bar and a
 *           FLOWER ramp · one on the Box Tube's arm
 *
 * A SANDBOX robot answers to no part count, and an import is its CAD.
 */
export const BB_MAX_MOTORS = 8;
export const BB_MAX_SERVOS = 8;

export interface BbParts {
  motors: number;
  servos: number;
}

/** a sorter or a NECTAR bar with a servo of its own (a ramp is its own bar) */
const hasSorter = (spec: RobotSpec): boolean => bbAutoSorts(spec) || (bbIntakeKindOf(spec) !== 'ramp' && bbNectarRejectOf(spec) === 'bar');

export function bbParts(spec: RobotSpec): BbParts {
  const kind = bbLauncherOf(spec, 0).kind;
  const mouths = bbIntakeEdges(bbIntakeMountOf(spec)).length;
  const tube = bbLiftOf(spec) ? 1 : 0;
  const ramp = bbIntakeKindOf(spec) === 'ramp';
  return {
    motors: 4 + (kind === 'dumper' ? 1 : 2) + mouths + tube,
    servos:
      (kind === 'dumper' ? 0 : kind === 'fixed' ? 2 : kind === 'twinturret' ? 6 : 3) +
      (spec.drivetrain === 'swerve' ? 4 : spec.drivetrain === 'butterfly' ? 2 : 0) +
      (bbIntakeFolds(spec) ? mouths : 0) +
      (hasSorter(spec) ? 1 : 0) +
      (ramp ? 1 : 0) +
      tube,
  };
}

export const bbPartsCounted = (spec: RobotSpec): boolean => !spec.sandbox && !spec.imported;
/** the servos no smaller chassis, bolted intake or missing sorter would save */
const leastServos = (spec: RobotSpec): number =>
  bbParts(spec).servos - (bbIntakeFolds(spec) ? bbIntakeEdges(bbIntakeMountOf(spec)).length : 0) - (hasSorter(spec) ? 1 : 0);

export function bbPartsLegal(spec: RobotSpec): boolean {
  if (!bbPartsCounted(spec)) return true;
  const { motors, servos } = bbParts(spec);
  return motors <= BB_MAX_MOTORS && servos <= BB_MAX_SERVOS;
}

const withIntake = (s: RobotSpec, over: object): RobotSpec => ({ ...s, bbMech: { ...s.bbMech!, intake: { ...s.bbMech!.intake!, ...over } } });

function toMecanum(s: RobotSpec): RobotSpec {
  if (s.drivetrain !== 'swerve' && s.drivetrain !== 'butterfly') return s;
  const { min, max } = rpmLimits('mecanum');
  const out: RobotSpec = { ...s, drivetrain: 'mecanum', driveRpm: Math.min(max, Math.max(min, s.driveRpm)) };
  delete out.tankRpm;
  return out;
}

/** at this size, is it inside the limits, or would be without a sorter or a fold? A size dial stops where it is not */
export const bbPartsAtSize = (spec: RobotSpec): boolean =>
  bbPartsLegal(spec) || bbPartsLegal(withIntake(spec, { reject: undefined })) || (bbIntakeArmFits(spec, 'fixed') && bbPartsLegal(withIntake(spec, { reject: undefined, arm: 'fixed' })));

/** the most a chassis is cut to bolt its intake on (in) */
const MOST_CUT = 3;

/**
 * THE SAME ROBOT INSIDE THE LIMITS, giving up the least first: its sorter, its intake's fold (on a chassis cut a
 * little to start inside 18 in with it out), its second intake, then its FLOWER ramp, Box Tube and special
 * drivetrain. `load` is the coercer, so what is kept is a robot it would make; it takes a build it has coerced.
 */
export function bbFitParts(spec: RobotSpec, load: (s: RobotSpec) => RobotSpec): RobotSpec {
  if (bbPartsLegal(spec)) return spec;
  const bolted = (s: RobotSpec): RobotSpec | null => {
    if (!bbIntakeFolds(s)) return s;
    if (bbIntakeArmFits(s, 'fixed')) return withIntake(s, { arm: 'fixed' });
    const side = bbIntakeMountOf(s) === 'side';
    const k = side ? 'width' : 'length';
    for (let cut = BB_SIZE_STEP; cut <= MOST_CUT; cut += BB_SIZE_STEP) {
      const t = withIntake({ ...s, [k]: s[k] - cut }, { arm: undefined });
      if (bbAutoIntakeArm(t) === 'fixed' && Math.max(bbStartBox(t).length, bbStartBox(t).width) <= BB3_STOW_MAX + 1e-6) return t;
    }
    return null;
  };
  const steps: ((s: RobotSpec) => RobotSpec | null)[] = [
    (s) => withIntake(s, { reject: undefined }),
    bolted,
    (s) => ({ ...s, intakeMount: bbIntakeEdges(bbIntakeMountOf(s)).includes('front') ? 'front' : bbIntakeMountOf(s) }),
    (s) => withIntake(s, { kind: bbIntakeKindOf(s) === 'ramp' ? 'sweeper' : bbIntakeKindOf(s) }),
    (s) => ({ ...s, bbMech: { ...s.bbMech!, lift: null } }),
    toMecanum,
    // (two side mouths, last of all)
    (s) => ({ ...s, intakeMount: 'front' }),
  ];
  // (the steps are in order of what they cost, each worth more than all before it: a binary count is that order)
  for (let pick = 1; pick < 1 << steps.length; pick++) {
    let s: RobotSpec | null = spec;
    // the hardware first, then what the rest of it leaves the intake
    for (let i = steps.length - 1; s && i >= 0; i--) if (pick & (1 << i)) s = steps[i](s);
    if (!s || !bbPartsLegal(s)) continue;
    const out = load(s);
    if (bbPartsLegal(out)) return out;
  }
  return spec;
}

/**
 * WHY A PICK IS NOT OFFERED: the build with it in needs a ninth motor or servo that only another part of the robot
 * would pay for. A sorter, a fold or an inch or two of chassis is given up without asking (`bbFitParts`).
 */
export function bbPartsBlock(next: RobotSpec, load: (s: RobotSpec) => RobotSpec): string | undefined {
  if (!bbPartsCounted(next)) return undefined;
  const { motors, servos } = bbParts(next);
  if (motors > BB_MAX_MOTORS) return `Needs ${motors} motors, the limit is ${BB_MAX_MOTORS}`;
  const least = leastServos(next);
  if (least > BB_MAX_SERVOS) return `Needs ${least} servos, the limit is ${BB_MAX_SERVOS}`;
  if (servos <= BB_MAX_SERVOS) return undefined;
  const got = load(next);
  const kept =
    got.drivetrain === next.drivetrain &&
    bbIntakeMountOf(got) === bbIntakeMountOf(next) &&
    bbIntakeKindOf(got) === bbIntakeKindOf(next) &&
    !bbLiftOf(got) === !bbLiftOf(next) &&
    bbLauncherOf(got, 0).kind === bbLauncherOf(next, 0).kind;
  return kept ? undefined : `Needs ${servos} servos, the limit is ${BB_MAX_SERVOS}`;
}

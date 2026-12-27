import type { RobotSpec } from '../types';
import type { GameId } from '../games/types';
import { BB_FIXED_HOOD_DEFAULT_DEG, BB_HOOD_DEFAULT_DEG } from '../games/biobuzz/config';
import { bbDefaultRampEdge, bbIntakeKindOf, bbLauncherOf, bbRampEdgeOf } from '../games/biobuzz/mechs';
import { bbIntakeEdges, bbIntakeMountOf } from '../games/biobuzz/mounts';

/**
 * WHAT A STANDARD ROBOT MAY BE, ENFORCED AT THE LIVE DOORS.
 *
 * A standard robot is the one that plays ranked, and it is kept to choices a driver makes and not
 * numbers a programmer tunes (owner, 2026-12-25: "ranked robots should not really have that many
 * complicated options"). So two things a spec CAN say are taken off it here:
 *
 *  · A SETPOINT WHEEL AND A SET HOOD ANGLE. A fixed shooter is a turret without the ring: its hood
 *    and its wheel speed follow the shot (`bbFixedSolved`, DECODE's `decodeShotSpecial`).
 *  · A FLOWER RAMP AT TWO MOUTHS. A robot has one, so a `ramp` intake with two mouths says which
 *    (`BbIntakeSpec.rampEdge`).
 *
 * ⚠️ IT IS NOT PART OF `coerceSpec`, ON PURPOSE. `coerceSpec` runs inside `createWorld`, so it runs
 * over every REPLAY, and a replay must re-simulate the robot it recorded: one saved with a setpoint
 * wheel keeps it, and one with a ramp at each end keeps both. This runs only where a robot enters live
 * play: the settings a player loads and edits (`src/settings.ts`, `Menu`) and the lobby a client talks
 * to (`src/net/sanitize.ts`). No replay path calls it.
 *
 * An IMPORTED robot passes through untouched, and a SANDBOX robot keeps its wheel and its hood: those
 * numbers are what they are for. The one ramp holds for a sandbox robot too; nobody builds two.
 * Returns the same object when there is nothing to change.
 */
export function standardizeSpec(spec: RobotSpec, game?: GameId): RobotSpec {
  if (spec.imported) return spec;
  if (game === 'biobuzz') return standardBiobuzz(spec);
  if (game === 'chain') return spec;
  if (spec.sandbox || (spec.hoodDeg === undefined && spec.flywheel === undefined)) return spec;
  const out = { ...spec };
  delete out.hoodDeg;
  delete out.flywheel;
  return out;
}

/**
 * WOULD A BUILD FROM BEFORE 2026-12-25 REWRITE ONE OF THESE ROBOTS? Its coercer drops `rampEdge`, so a
 * two-ended intake goes back to a ramp at each end, and it bolts the kit's one-speed wheel onto a fixed
 * launcher that has none. Either way its re-simulation is a different match, so a replay of one is
 * stamped with the format such a build refuses (`REPLAY_FORMAT_REWRITES`) instead of being played wrong.
 * BIOBUZZ only: DECODE's fixed launcher without a wheel, and all of Chain Reaction, read the same there.
 */
export function olderBuildRewrites(game: GameId, setups: readonly { spec: RobotSpec }[]): boolean {
  if (game !== 'biobuzz') return false;
  return setups.some(({ spec }) => bbRampEdgeOf(spec) !== null || (spec.flywheel === undefined && bbLauncherOf(spec, BB_HOOD_DEFAULT_DEG).kind === 'fixed'));
}

function standardBiobuzz(spec: RobotSpec): RobotSpec {
  let out = spec;
  const mech = spec.bbMech;
  if (!spec.sandbox && mech && bbLauncherOf(spec, BB_HOOD_DEFAULT_DEG).kind === 'fixed') {
    if (spec.flywheel !== undefined || mech.launcher.hoodDeg !== BB_FIXED_HOOD_DEFAULT_DEG) {
      out = { ...spec, bbMech: { ...mech, launcher: { ...mech.launcher, hoodDeg: BB_FIXED_HOOD_DEFAULT_DEG } } };
      delete out.flywheel;
    }
  }
  if (out.bbMech?.intake && bbIntakeKindOf(out) === 'ramp' && bbIntakeEdges(bbIntakeMountOf(out)).length > 1 && !bbRampEdgeOf(out)) {
    out = { ...out, bbMech: { ...out.bbMech, intake: { ...out.bbMech.intake, rampEdge: bbDefaultRampEdge(out) } } };
  }
  return out;
}

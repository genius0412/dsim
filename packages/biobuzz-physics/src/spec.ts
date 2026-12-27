/**
 * A ROBOT FROM OUTSIDE, made into one DSIM can drive. Every way in ends at `specOf`, which runs DSIM's
 * own coercers. Not exported from the package: its types are DSIM's.
 */
import { bbHolonomic } from '../../../src/games/biobuzz/auto';
import { BB_HOOD_DEFAULT_DEG, BB_RAMP_ANGLE, BB_RAMP_OUT, bbDeployedHeightIn, bbRampDeployS } from '../../../src/games/biobuzz/config';
import { bbIntakeKindOf, bbLauncherOf, bbRampOnEdge } from '../../../src/games/biobuzz/mechs';
import { bbHopperCap, bbMouths } from '../../../src/games/biobuzz/robot';
import { BB_DEFAULT_SPEC } from '../../../src/games/biobuzz/robotConfig';
import { driveParams } from '../../../src/sim/drivetrain';
import { robotHullLocal } from '../../../src/sim/field';
import { coerceSpec } from '../../../src/sim/spawn';
import { standardizeSpec } from '../../../src/sim/standard';
import type { RobotSpec } from '../../../src/types';
import { jsonObject, Refusal } from './result';
import type { Robot, RobotSummary } from './types';

/** a robot spec is a few KB; an import with every band and cut is under 20 */
const SPEC_MAX = 128 * 1024;

/**
 * A DSIM spec from a caller's `Robot` or bare spec: copied through JSON, then the coercion a robot
 * gets when a player loads it (`src/settings.ts` `coercePlayerSpec`). What a caller must not get is
 * a silent stand-in, so a thing that is no robot at all, or an import DSIM drops, is refused.
 */
export function specOf(raw: unknown): RobotSpec {
  const o = jsonObject(raw, 'robot', SPEC_MAX);
  const inner = o.kind === 'dsim-robot' ? o.spec : o;
  if (!inner || typeof inner !== 'object' || Array.isArray(inner)) throw new Refusal('robot', 'The robot has no spec.');
  const s = inner as Record<string, unknown>;
  if (typeof s.drivetrain !== 'string' || typeof s.length !== 'number' || typeof s.width !== 'number') {
    throw new Refusal('robot', 'This is not a DSIM robot: it has no drivetrain or size.');
  }
  const spec = standardizeSpec(coerceSpec(s, BB_DEFAULT_SPEC, 'biobuzz'), 'biobuzz');
  if (s.imported !== undefined && !spec.imported) throw new Refusal('robot', 'The imported robot’s shape is missing or damaged.');
  return spec;
}

export function summaryOf(spec: RobotSpec): RobotSummary {
  const dp = driveParams(spec, false);
  const hull = robotHullLocal(spec);
  const xs = hull.map((p) => p.x);
  const ys = hull.map((p) => p.y);
  const extents = { front: Math.max(...xs), rear: -Math.min(...xs), left: Math.max(...ys), right: -Math.min(...ys) };
  const mouths = bbMouths(spec).map((m) => ({ edge: m.edge, x0: m.x0, x1: m.x1, y0: m.y0, y1: m.y1 }));
  const intake = bbIntakeKindOf(spec);
  const at = intake === 'ramp' ? mouths.find((m) => bbRampOnEdge(spec, m.edge)) : undefined;
  let ramp: RobotSummary['ramp'] = null;
  if (at) {
    const along = at.edge === 'front' || at.edge === 'back';
    const lip = at.edge === 'front' ? at.x1 : at.edge === 'back' ? -at.x0 : at.edge === 'left' ? at.y1 : -at.y0;
    const end = at.edge === 'front' ? extents.front : at.edge === 'back' ? extents.rear : at.edge === 'left' ? extents.left : extents.right;
    ramp = {
      edge: at.edge,
      swingS: bbRampDeployS(spec),
      maxAngleRad: Math.PI / 2 + BB_RAMP_ANGLE,
      reachIn: lip + BB_RAMP_OUT - end,
      widthIn: along ? at.y1 - at.y0 : at.x1 - at.x0,
    };
  }
  return {
    name: spec.name,
    imported: !!spec.imported,
    drivetrain: spec.drivetrain,
    canStrafe: bbHolonomic(spec),
    topSpeedInPerS: dp.maxSpeed,
    topTurnRadPerS: dp.maxTurn,
    accelInPerS2: dp.accel,
    massLb: spec.massLb,
    heightIn: spec.imported ? spec.imported.heightIn : bbDeployedHeightIn(spec),
    extents,
    hull: hull.map((p) => [p.x, p.y]),
    mouths,
    intake,
    ramp,
    launcher: bbLauncherOf(spec, BB_HOOD_DEFAULT_DEG).kind,
    hopperCapacity: bbHopperCap(spec),
  };
}

export function robotOf(raw: unknown, source: Robot['source'], notes: string[] = []): Robot {
  const spec = specOf(raw);
  return { kind: 'dsim-robot', source, spec: JSON.parse(JSON.stringify(spec)) as Record<string, unknown>, summary: summaryOf(spec), notes };
}

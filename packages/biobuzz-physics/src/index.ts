/**
 * DSIM's BIOBUZZ physics for another app: run a Zenith auto, get plain data back. No DOM, no
 * network, no files. See README.md.
 */
import { failure, ok } from './result';
import type { Result, Robot } from './types';

export { load, runAuto } from './run';
export { robotFromSpec, robotFromZenith, standardRobot, standardRobots, toZenithRobot } from './robots';
export { PLACES } from './places';
export { versions } from './versions';
export type * from './types';

/**
 * A robot from the `.glb` DSIM's robot editor exports: its CAD footprint, height bands, wheels,
 * intakes and launcher. Only the setup inside the file is read, never the 3D model.
 */
export async function robotFromShareFile(bytes: ArrayBuffer | Uint8Array): Promise<Result<Robot>> {
  try {
    return ok((await import('./share')).readRobot(bytes));
  } catch (e) {
    return failure(e);
  }
}

import { BALANCE_VERSION, SIM_PATCH, SIM_VERSION } from '../../../src/config';
import type { Versions } from './types';

// baked in by scripts/pack.mjs
declare const __PHYSICS_VERSION__: string;
declare const __PHYSICS_COMMIT__: string;
declare const __ZENITH_VERSION__: string;

export const versions: Versions = {
  package: __PHYSICS_VERSION__,
  commit: __PHYSICS_COMMIT__,
  sim: SIM_VERSION,
  patch: SIM_PATCH,
  balance: BALANCE_VERSION,
  zenith: __ZENITH_VERSION__,
};

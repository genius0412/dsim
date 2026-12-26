/** What `client.ts` and `worker.ts` say to each other. */
import type { Result } from './types';

export const CALLS = ['load', 'runAuto', 'robotFromShareFile', 'robotFromSpec', 'robotFromZenith', 'toZenithRobot', 'standardRobot', 'standardRobots'] as const;
export type Call = (typeof CALLS)[number];

export type ToWorker = { dsim: 1; t: 'call'; id: number; call: Call; args: unknown[] } | { dsim: 1; t: 'cancel'; id: number };
export type FromWorker =
  | { dsim: 1; t: 'done'; id: number; result: Result<unknown> }
  | { dsim: 1; t: 'progress'; id: number; at: number; seconds: number }
  | { dsim: 1; t: 'cancelled'; id: number };

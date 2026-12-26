/**
 * THE PAGE HALF. It holds no physics, so importing it costs a page about 1 KB; everything else loads in
 * the worker. `runAuto` keeps only the newest run: a call while one is going cancels it, which is
 * what an editor that re-runs after every edit wants.
 */
import type { Call, FromWorker, ToWorker } from './messages';
import type { Physics, PhysicsError, Result, Robot, RunInput, RunResult, Versions } from './types';

export type * from './types';

/** the part of `Worker` this needs */
export interface WorkerLike {
  postMessage(message: unknown): void;
  terminate(): void;
  onmessage: ((e: MessageEvent) => unknown) | null;
  onerror: ((e: ErrorEvent) => unknown) | null;
}

export interface PhysicsClient {
  load(options?: { physics?: Physics }): Promise<Result<Versions>>;
  /** cancels the run before it, which then answers `aborted` */
  runAuto(input: RunInput, options?: { onProgress?: (p: { t: number; seconds: number }) => void }): Promise<Result<RunResult>>;
  /** stop the current run; it answers `aborted` at once */
  cancel(): void;
  robotFromShareFile(bytes: ArrayBuffer | Uint8Array): Promise<Result<Robot>>;
  robotFromSpec(spec: unknown): Promise<Result<Robot>>;
  robotFromZenith(robotJson: unknown, options?: { shotIntervalS?: number }): Promise<Result<Robot>>;
  toZenithRobot(robot: Robot | Record<string, unknown>): Promise<Result<object>>;
  standardRobot(id: string, options?: { intake?: 'sweeper' | 'siderollers' | 'ramp' }): Promise<Result<Robot>>;
  standardRobots(): Promise<Result<{ id: string; name: string }[]>>;
  /** end the worker; anything still waiting answers `aborted`, and so does every later call */
  dispose(): void;
}

interface Waiting {
  message: ToWorker;
  done: (r: Result<never>) => void;
  progress?: (p: { t: number; seconds: number }) => void;
}

/** a worker that has not noticed a cancel in this long is stuck in one piece of work: replace it */
const STUCK_MS = 5000;

const refused = (code: PhysicsError['code'], message: string): Result<never> => ({ ok: false, error: { code, message } });

export function createPhysicsClient(makeWorker: () => WorkerLike): PhysicsClient {
  let worker: WorkerLike | null = null;
  /** has this worker said anything yet? one that has not may still be downloading */
  let alive = false;
  let disposed = false;
  let nextId = 1;
  let current = 0;
  const waiting = new Map<number, Waiting>();
  const cancels = new Map<number, ReturnType<typeof setTimeout>>();

  const settle = (id: number, r: Result<never>): void => {
    const w = waiting.get(id);
    waiting.delete(id);
    if (id === current) current = 0;
    w?.done(r);
  };
  const end = (): void => {
    worker?.terminate();
    worker = null;
    for (const timer of cancels.values()) clearTimeout(timer);
    cancels.clear();
  };
  const drop = (code: PhysicsError['code'], message: string): void => {
    end();
    for (const id of [...waiting.keys()]) settle(id, refused(code, message));
  };
  const start = (): WorkerLike => {
    const w = makeWorker();
    alive = false;
    w.onmessage = (e) => {
      const m = e.data as FromWorker | null;
      if (w !== worker || !m || m.dsim !== 1) return;
      alive = true;
      if (m.t === 'cancelled') {
        clearTimeout(cancels.get(m.id));
        cancels.delete(m.id);
      } else if (m.t === 'progress') waiting.get(m.id)?.progress?.({ t: m.at, seconds: m.seconds });
      else settle(m.id, m.result as Result<never>);
    };
    w.onerror = (e) => {
      if (w === worker) drop('load', `The physics worker failed: ${e?.message || 'it could not be loaded'}`);
    };
    return w;
  };
  const send = (m: ToWorker): void => (worker ??= start()).postMessage(m);

  const call = <T>(name: Call, args: unknown[], progress?: Waiting['progress']): Promise<Result<T>> =>
    new Promise((resolve) => {
      if (disposed) return resolve(refused('aborted', 'The physics client was disposed.'));
      const id = nextId++;
      const message: ToWorker = { dsim: 1, t: 'call', id, call: name, args };
      waiting.set(id, { message, done: resolve, ...(progress ? { progress } : {}) });
      if (name === 'runAuto') current = id;
      try {
        send(message);
      } catch (e) {
        settle(id, refused('bad-input', `The input cannot be sent to a worker: ${e instanceof Error ? e.message : String(e)}`));
      }
    });
  const cancel = (): void => {
    const id = current;
    if (!id) return;
    settle(id, refused('aborted', 'The run was cancelled.'));
    send({ dsim: 1, t: 'cancel', id });
    if (!alive) return;
    cancels.set(id, setTimeout(() => {
      if (!cancels.delete(id)) return;
      end();
      // what it was still asked for goes to a new one
      for (const w of [...waiting.values()]) send(w.message);
    }, STUCK_MS));
  };

  return {
    load: (options) => call('load', [options]),
    runAuto(input, options) {
      cancel();
      return call('runAuto', [input], options?.onProgress);
    },
    cancel,
    robotFromShareFile: (bytes) => call('robotFromShareFile', [bytes]),
    robotFromSpec: (spec) => call('robotFromSpec', [spec]),
    robotFromZenith: (json, options) => call('robotFromZenith', [json, options]),
    toZenithRobot: (robot) => call('toZenithRobot', [robot]),
    standardRobot: (id, options) => call('standardRobot', [id, options]),
    standardRobots: () => call('standardRobots', []),
    dispose() {
      disposed = true;
      drop('aborted', 'The physics client was disposed.');
    },
  };
}

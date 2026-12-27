/**
 * THE WORKER HALF: importing this module in a module worker is all a host writes there. It answers
 * the calls `createPhysicsClient` sends. A run yields every few milliseconds, so a cancel arrives in
 * the middle of one and not after it.
 */
import * as api from './index';
import { CALLS, type FromWorker, type ToWorker } from './messages';
import { failure, ok } from './result';
import type { Result, RunInput } from './types';

interface Scope {
  postMessage(m: unknown, transfer?: Transferable[]): void;
  addEventListener(type: 'message', f: (e: { data: unknown }) => void): void;
}
const scope = globalThis as unknown as Scope;
const running = new Map<number, AbortController>();

const post = (m: FromWorker, transfer: Transferable[] = []): void => scope.postMessage(m, transfer);

/** every buffer in a result, so posting it moves them rather than copying */
function buffersIn(v: unknown, out = new Set<ArrayBuffer>()): Set<ArrayBuffer> {
  if (ArrayBuffer.isView(v)) out.add(v.buffer as ArrayBuffer);
  else if (v && typeof v === 'object') for (const x of Object.values(v)) buffersIn(x, out);
  return out;
}

async function answer(m: ToWorker & { t: 'call' }): Promise<Result<unknown>> {
  if (!CALLS.includes(m.call)) return failure(new Error('Unknown call.'), 'bad-input');
  const args = Array.isArray(m.args) ? m.args : [];
  if (m.call === 'runAuto') {
    const abort = new AbortController();
    running.set(m.id, abort);
    try {
      return await api.runAuto(args[0] as RunInput, {
        signal: abort.signal,
        onProgress: (p) => post({ dsim: 1, t: 'progress', id: m.id, at: p.t, seconds: p.seconds }),
      });
    } finally {
      running.delete(m.id);
    }
  }
  if (m.call === 'standardRobots') return ok(api.standardRobots());
  const f = api[m.call] as (...a: unknown[]) => Result<unknown> | Promise<Result<unknown>>;
  return f(...args);
}

scope.addEventListener('message', (e) => {
  const m = e.data as ToWorker | null;
  if (!m || m.dsim !== 1) return;
  if (m.t === 'cancel') {
    running.get(m.id)?.abort();
    post({ dsim: 1, t: 'cancelled', id: m.id });
    return;
  }
  void answer(m)
    .catch((err) => failure<unknown>(err))
    .then((result) => post({ dsim: 1, t: 'done', id: m.id, result }, [...buffersIn(result)]));
});

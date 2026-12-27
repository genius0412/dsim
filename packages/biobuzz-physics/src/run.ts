/**
 * ONE RUN: check the input, step DSIM's own headless runner (`src/auto/headless.ts`) a slice at a
 * time, and hand back what the recorder saw. Between slices the event loop gets a turn, which is
 * when a cancel is noticed. A yield happens between two ticks and touches nothing the sim reads, so
 * where the slices fall cannot change a result.
 */
import { AUTO_DURATION, SIM_DT } from '../../../src/config';
import { createHeadlessRun, type HeadlessOther, type HeadlessRun } from '../../../src/auto/headless';
import { AutoLoadError, type LoadedAuto } from '../../../src/auto/load';
import { coerceZenithAuto, ZENITH_AUTO_MAX_BYTES, ZENITH_WAYPOINTS_MAX_BYTES } from '../../../src/auto/coerce';
import type { ZenithAutoSetup } from '../../../src/auto/types';
import { disposePhysics3dFor, initPhysics3d, physics3dReady } from '../../../src/games/biobuzz/sim3d/engine';
import { BB_DEFAULT_SPEC } from '../../../src/games/biobuzz/robotConfig';
import { initPhysics } from '../../../src/sim/physicsEngine';
import { digestOf } from './digest';
import { Recorder } from './record';
import { failure, jsonObject, jsonText, ok, Refusal } from './result';
import { specOf, summaryOf } from './spec';
import { versions } from './versions';
import type { Physics, Pose, Result, RunControl, RunInput, RunResult, Versions } from './types';

let ready2d: Promise<void> | null = null;

async function loadEngine(physics: Physics): Promise<void> {
  try {
    await (ready2d ??= initPhysics());
    if (physics === '3d' && !physics3dReady()) {
      // Both 3D files first, so that one which does not arrive is caught here. `initPhysics3d` keeps a
      // failure for good, and its second import would reject with nobody waiting, which ends a Node host.
      await Promise.all([import('@dimforge/rapier3d-deterministic-compat'), import('../../../src/games/biobuzz/sim3d/impl')]);
      await initPhysics3d();
    }
  } catch (e) {
    ready2d = null;
    throw new Refusal('load', `The ${physics.toUpperCase()} physics engine did not load: ${e instanceof Error ? e.message : String(e)}`);
  }
}

const isPhysics = (p: unknown): p is Physics => p === '2d' || p === '3d';

/**
 * Get an engine ready before the first run, which otherwise waits for it. `'3d'` is a separate
 * download (`chunks/`); a host that only uses 2D never fetches it.
 */
export async function load(options: { physics?: Physics } = {}): Promise<Result<Versions>> {
  try {
    const physics = options?.physics ?? '2d';
    if (!isPhysics(physics)) throw new Refusal('bad-input', 'physics is 2d or 3d.');
    await loadEngine(physics);
    return ok(versions);
  } catch (e) {
    return failure(e);
  }
}

function setupOf(auto: unknown, waypoints: unknown): ZenithAutoSetup {
  const a = jsonText(auto, 'auto', ZENITH_AUTO_MAX_BYTES);
  const w = waypoints === undefined || waypoints === null ? undefined : jsonText(waypoints, 'waypoints file', ZENITH_WAYPOINTS_MAX_BYTES);
  // DSIM's own bound on the two together, in the bytes they take inside one message
  const setup = coerceZenithAuto({ auto: a, ...(w === undefined ? {} : { waypoints: w }) });
  if (!setup || setup.waypoints !== w) throw new Refusal('too-large', 'The auto and its waypoints are over DSIM’s size limit.');
  return setup;
}

function poseOf(raw: unknown, what: string): Pose | undefined {
  if (raw === undefined || raw === null) return undefined;
  const p = jsonObject(raw, what, 1024);
  if (![p.x, p.y, p.heading].every((v) => typeof v === 'number' && Number.isFinite(v))) {
    throw new Refusal('bad-input', `${what} needs a finite x, y and heading.`);
  }
  return { x: p.x as number, y: p.y as number, heading: p.heading as number };
}

function numberIn(raw: unknown, what: string, fallback: number, lo: number, hi: number, whole: boolean): number {
  if (raw === undefined || raw === null) return fallback;
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < lo || raw > hi || (whole && !Number.isInteger(raw))) {
    throw new Refusal('bad-input', `${what} is a ${whole ? 'whole ' : ''}number from ${lo} to ${hi}.`);
  }
  return raw;
}

/** Let the event loop run once: a message, a timer or an abort that is waiting gets its turn. */
const breathe: () => Promise<void> = (() => {
  const g = globalThis as { setImmediate?: (f: () => void) => unknown; MessageChannel?: typeof MessageChannel };
  if (typeof g.setImmediate === 'function') return () => new Promise((done) => void g.setImmediate!(done));
  if (typeof g.MessageChannel === 'function') {
    // not setTimeout, which browsers hold to 4 ms once it nests
    const { port1, port2 } = new g.MessageChannel();
    const waiting: (() => void)[] = [];
    port1.onmessage = () => waiting.shift()?.();
    return () =>
      new Promise((done) => {
        waiting.push(done);
        port2.postMessage(0);
      });
  }
  return () => new Promise((done) => setTimeout(done, 0));
})();

const autoOf = (l: LoadedAuto): RunResult['auto'] => ({
  name: l.written.title ?? l.written.name,
  estimateS: l.estimate.nominalS,
  findings: l.findings.map((f) => ({ code: f.code, severity: f.severity, message: f.message, stepId: f.stepId })),
  unsupported: [...l.unsupported],
  notOnRobot: l.notOnRobot.map((n) => ({ ...n })),
  reheaded: [...l.reheaded],
});

/**
 * Play a Zenith auto on DSIM's BIOBUZZ field and report what happened. Never rejects: bad input, a
 * file that will not load and a cancel all come back as `{ ok: false, error }`.
 */
export async function runAuto(input: RunInput, control: RunControl = {}): Promise<Result<RunResult>> {
  let run: HeadlessRun | null = null;
  const signal = control?.signal;
  const stopIfAborted = (): void => {
    if (signal?.aborted) throw new Refusal('aborted', 'The run was cancelled.');
  };
  try {
    if (!input || typeof input !== 'object') throw new Refusal('bad-input', 'runAuto needs an input object.');
    stopIfAborted();
    const physics = input.physics ?? '2d';
    if (!isPhysics(physics)) throw new Refusal('bad-input', 'physics is 2d or 3d.');
    const alliance = input.alliance ?? undefined;
    if (alliance !== undefined && alliance !== 'red' && alliance !== 'blue') throw new Refusal('bad-input', 'alliance is red or blue.');
    const until = input.until ?? 'period';
    if (until !== 'period' && until !== 'done') throw new Refusal('bad-input', 'until is period or done.');
    const seed = numberIn(input.seed, 'seed', 1, 0, 0xffffffff, true);
    const seconds = numberIn(input.seconds, 'seconds', AUTO_DURATION, SIM_DT, AUTO_DURATION, false);
    const elementsEvery = numberIn(input.elementsEvery, 'elementsEvery', 6, 0, 1800, true);
    const setup = setupOf(input.auto, input.waypoints);
    const spec = specOf(input.robot ?? BB_DEFAULT_SPEC);
    const start = poseOf(input.start, 'start');
    const others: HeadlessOther[] = [];
    if (input.partner) {
      const p = input.partner;
      const at = poseOf(p.start, 'partner.start');
      others.push({ spec: specOf(p.robot), ...(p.auto ? { setup: setupOf(p.auto, p.waypoints) } : {}), ...(at ? { start: at } : {}) });
    }
    // a newer edit may already have cancelled this run: ask before the planning and the world build
    await breathe();
    stopIfAborted();
    await loadEngine(physics);
    stopIfAborted();

    run = createHeadlessRun({ game: 'biobuzz', spec, setup, physics, seed, seconds, until, others, ...(alliance ? { alliance } : {}), ...(start ? { start } : {}) });
    const recorder = new Recorder(run, { is3d: physics === '3d', elementsEvery, hashes: input.hashes === true });
    const sliceMs = Math.max(1, Number(control?.sliceMs) || 12);
    let since = performance.now();
    let ticks = 0;
    while (run.tick()) {
      recorder.tick();
      ticks++;
      if (performance.now() - since >= sliceMs) {
        control?.onProgress?.({ t: ticks * SIM_DT, seconds });
        await breathe();
        stopIfAborted();
        since = performance.now();
      }
    }
    const { loaded } = run;
    const digest = digestOf(run.world);
    const { trace } = run.finish();
    const summary = summaryOf(run.world.robots[0].spec);
    const { partnerPoses, ...seen } = recorder.finish(trace, summary);
    return ok({
      versions,
      physics,
      seed,
      alliance: run.alliance,
      mirrored: loaded.mirrored,
      auto: autoOf(loaded),
      robot: summary,
      partner: partnerPoses ? { robot: summaryOf(run.world.robots[1].spec), poses: partnerPoses } : null,
      ...seen,
      trace: input.noTrace === true ? null : (JSON.parse(JSON.stringify(trace)) as object),
      digest,
    });
  } catch (e) {
    return failure(e, e instanceof AutoLoadError ? 'auto' : 'internal');
  } finally {
    // a 3D world lives in wasm memory, which nothing frees on its own
    if (run) {
      try {
        run.seat.dispose();
        disposePhysics3dFor(run.world);
      } catch {
        /* nothing left to free */
      }
    }
  }
}

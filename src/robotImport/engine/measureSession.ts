/**
 * THE EDITOR'S MEASUREMENTS, CACHED IN TWO HALVES (`docs/area/robot-import.md`, "Measuring").
 *
 * `orientParts` (the heavy half) depends only on the model and the setup's units, up axis, yaw and
 * band switch; `finishMeasure` (the light half) on the wheels, their layout and the hull cap. So a `Measurer` keeps
 * one `OrientedMeasure` per orientation it has seen, with the model-frame parts built from it, and a
 * wheel drag, a drivetrain pick or a mechanism nudge re-runs only the light half (well under a
 * millisecond to a few). The model-frame arrays and the moving parts keep their identity while the
 * orientation (and `setup.motion`) does, so the preview does not rebuild its mesh on those edits.
 *
 * A NEW orientation is computed in `measureWorker.ts` (`prepare`), so a Units, Up axis or Turn click
 * costs the main thread only the arrays' rebuild. `normalise` answers at once from the cache, and
 * computes on this thread only when nobody asked `prepare` first (the dev harness) or a worker
 * cannot start.
 *
 * The moving-part search (`find`) runs in the same worker, which holds the model already: on a big
 * robot it is seconds of work, and on this thread it froze the editor (2026-11-09).
 */
import { finishMeasure, orientKey, orientParts, toModelFrame, withMotion, withoutBodies, type MeasureOptions, type MeshPart, type OrientedMeasure } from '../geometry';
import { runSearch, type Found, type Search } from '../findMoving';
import type { ImportMeasurement, ImportSetup } from '../types';
import type { MeasureRequest, MeasureResponse } from './measureProtocol';
import type { PreparedModel } from './prepare';
import { BALL_RADIUS } from '../../config';
import { CHAIN_PARTICLE_R } from '../../games/chain/config';
import { BB_POLLEN_R } from '../../games/biobuzz/config';

/**
 * THE BALLS OF EVERY GAME IN DSIM, inches across, from the games' own configs: DECODE's artifact,
 * Chain Reaction's particle, BIOBUZZ's pollen. A body shaped as one of them is offered for deleting
 * (`findGamePieces`) whatever game the robot is set up for: a team's CAD of another season can carry
 * that season's balls.
 */
export const GAME_BALL_DIAMETERS_IN: readonly number[] = [2 * BALL_RADIUS, 2 * CHAIN_PARTICLE_R, 2 * BB_POLLEN_R];

/**
 * HOW LONG THE WORKER MAY SPEND ON ONE SEARCH, ms, from when it starts it. Save waits for a search (`listBehind`), so one
 * that neither answers nor fails kept Save, Export and Test drive closed for good (2026-12-25). Past this it failed, and
 * whatever waited behind it is asked again of a new worker. It is over ten times the slowest search on the largest robot
 * measured. ⚠️ Only the WAIT ends: a computer that slept through a search answers after it, so its worker is kept for the
 * answer (`SearchStuck.late`), one worker at most and for `LATE_CEILINGS` more of these, then stopped.
 */
export const SEARCH_CEILING_MS = 60_000;
export const LATE_CEILINGS = 10;

/** a search ran past `SEARCH_CEILING_MS` (`own`), or waited behind one that did */
export class SearchStuck extends Error {
  constructor(
    readonly own: boolean,
    /** the answer, should it still come; it stays open when it does not */
    readonly late?: Promise<Found>,
  ) {
    super('the moving-part search did not answer');
    this.name = 'SearchStuck';
  }
}

export interface NormalisedModel {
  measurement: ImportMeasurement;
  /** MODEL frame, with normals: what was measured (and picked, and searched for moving parts) */
  modelParts: MeshPart[];
  /**
   * MODEL frame, with normals: EVERY triangle, for a model kept at Full detail (`PreparedModel.full`):
   * what the preview shows and the bake stores. Absent when `modelParts` is the whole model.
   */
  shownParts?: MeshPart[];
}

/** orientations kept per model: units, up and turn, and the way back */
const KEEP_ORIENTATIONS = 6;
/** models with a live measurer (and so a worker): the one being edited and the one before */
const KEEP_MODELS = 2;

interface Entry {
  oriented: OrientedMeasure;
  modelParts?: MeshPart[];
  /** `PreparedModel.full` in this orientation's MODEL frame: kept for the newest orientation only */
  shown?: MeshPart[];
  finKey?: string;
  fin?: NormalisedModel;
  /** the moving parts for `motionKey` (they read the orientation and `setup.motion`, never the wheels) */
  motionKey?: string;
  motion?: ImportMeasurement['motion'];
  /** the hood measured with them (`setup.hood` is in `motionKey`) */
  hood?: ImportMeasurement['hood'];
}

/** what `finishMeasure` (and the moving parts on it) reads that `orientKey` does not (the kept offer: the
 *  oversize sentence and a kept ground plate's reach) */
const finishKey = (s: ImportSetup): string => JSON.stringify([s.wheels, s.hullMaxVerts, s.wheelLayout ?? null, s.motion ?? null, s.keepFloating ?? null, s.hood ?? null]);

export class Measurer {
  private worker: Worker | null = null;
  private noWorker = false;
  private disposed = false;
  private entries = new Map<string, Entry>();
  private waits = new Map<string, Promise<void>>();
  /** orientations whose measurement threw in the worker, and what it threw (`prepare`) */
  private failed = new Map<string, Error>();
  private calls = new Map<number, { resolve: (m: MeasureResponse) => void; reject: (e: Error) => void; find: boolean }>();
  private watch: ReturnType<typeof setTimeout> | undefined;
  /** ends the worker whose search is past the ceiling */
  private endLate: (() => void) | undefined;
  private nextId = 1;
  /** the worker holds `model.full` (sent before the first search) */
  private fullSent = false;
  private readonly opts: MeasureOptions;

  constructor(
    readonly model: PreparedModel,
    private readonly ceiling = SEARCH_CEILING_MS,
  ) {
    this.opts = { format: model.format, fileUnit: model.fileUnit, pieceDiameters: GAME_BALL_DIAMETERS_IN };
  }

  /** is the orientation `setup` needs cached (so `normalise` is cheap)? */
  ready(setup: ImportSetup): boolean {
    return this.entries.has(orientKey(setup));
  }

  /**
   * Compute `setup`'s orientation off the main thread; resolves when `ready(setup)`.
   *
   * ⚠️ AN ORIENTATION THAT THREW IN THE WORKER IS NOT MEASURED AGAIN HERE (2026-11-26), as `find`
   * already did for a search: the same parts and setup throw the same way, after the whole
   * `orientParts` on the page's thread (M-IMP-ENGINE-09; with a hostile share file, the allocation
   * the worker failed). Its error is kept for the key: `prepare` rejects with it, now and when asked
   * again, and `normalise` throws it rather than computing. Only a worker that STOPPED (or never
   * started) falls back to measuring here.
   */
  prepare(setup: ImportSetup): Promise<void> {
    const key = orientKey(setup);
    if (this.entries.has(key)) return Promise.resolve();
    const failed = this.failed.get(key);
    if (failed) return Promise.reject(failed);
    const have = this.waits.get(key);
    if (have) return have;
    const p = this.orientOff(setup)
      .catch((err) => {
        if (err instanceof SearchStuck && !this.disposed) return this.orientOff(setup);
        throw err;
      })
      .then((oriented) => {
        this.put(key, { oriented });
      })
      .catch((err) => {
        if (this.disposed) return;
        if (this.worker) {
          // the worker is alive and answered with an error: the measurement itself threw
          const e = err instanceof Error ? err : new Error(String(err));
          this.fail(key, e);
          throw e;
        }
        console.warn('[import] measuring off the main thread failed; measuring here', err);
        this.computeHere(setup);
      })
      .finally(() => this.waits.delete(key));
    this.waits.set(key, p);
    return p;
  }

  /**
   * THE MEASUREMENT ALONE for `setup` (its wheels, hull, origin and frame), from the orientation `prepare` made: no
   * model-frame parts, no full-detail copy, and no older orientation's copy let go. What the list as found is
   * searched with (`ui/foundSearch.ts`): a setup with no moving parts, which is not the orientation on screen.
   */
  measureOnly(setup: ImportSetup): ImportMeasurement {
    const key = orientKey(setup);
    const failed = this.failed.get(key);
    if (failed && !this.entries.has(key)) throw failed;
    const entry = this.entries.get(key) ?? this.computeHere(setup);
    return finishMeasure(entry.oriented, setup);
  }

  /** the measurement and the model-frame parts for `setup` (cached halves; see the file comment) */
  normalise(setup: ImportSetup): NormalisedModel {
    const key = orientKey(setup);
    const failed = this.failed.get(key);
    if (failed && !this.entries.has(key)) throw failed;
    const entry = this.entries.get(key) ?? this.computeHere(setup);
    // most recently used last
    this.entries.delete(key);
    this.entries.set(key, entry);
    // the bodies the player deleted are left out here as `orientParts` leaves them out (`orientKey`
    // names them, so each set of them is an orientation of its own)
    if (!entry.modelParts) entry.modelParts = toModelFrame(withoutBodies(this.model.parts, setup.removed), entry.oriented.sourceToModel, entry.oriented.folds);
    if (this.model.full && !entry.shown) {
      // EVERY TRIANGLE IN ONE ORIENTATION AT A TIME: a full copy is hundreds of MB on a real CAD
      // export, so an older orientation lets its copy go (and the answer that names it) and builds
      // it again if it is ever picked again
      for (const e of this.entries.values()) {
        if (e === entry || !e.shown) continue;
        e.shown = undefined;
        e.fin = undefined;
        e.finKey = undefined;
      }
      entry.shown = toModelFrame(withoutBodies(this.model.full, setup.removed), entry.oriented.sourceToModel, entry.oriented.folds);
    }
    const fk = finishKey(setup);
    if (entry.fin && entry.finKey === fk) return entry.fin;
    const measurement = finishMeasure(entry.oriented, setup);
    // ⚠️ THE MOVING PARTS ARE KEPT, ARRAY AND ALL, while the orientation and `setup.motion` are. A
    // wheel nudge re-ran them (every vertex of the model) and handed the preview a new `motion`,
    // which rebuilt its whole mesh: a 100–120 ms task per nudge at 250k triangles (2026-10-03)
    // ⚠️ the hood with them: keyed on `setup.motion` alone, a hood edited by hand kept the hood first measured, and
    // the saved robot tilted the found range (2026-12-21); a kept entry dropped the hood outright
    const mk = JSON.stringify([setup.motion ?? null, setup.hood ?? null]);
    if (entry.motionKey === mk) {
      if (entry.motion) measurement.motion = entry.motion;
      if (entry.hood) measurement.hood = entry.hood;
    } else {
      withMotion(measurement, entry.modelParts, setup, entry.oriented);
      entry.motionKey = mk;
      entry.motion = measurement.motion;
      entry.hood = measurement.hood;
    }
    measurement.trisIn = this.model.trisIn;
    if (!this.model.fullDetail && this.model.trisOut < this.model.trisIn) {
      measurement.checks.push({
        code: 'mesh-simplified',
        level: 'info',
        message: `Simplified from ${this.model.trisIn.toLocaleString('en-US')} to ${this.model.trisOut.toLocaleString('en-US')} triangles for the match view.`,
      });
    }
    entry.fin = { measurement, modelParts: entry.modelParts, ...(entry.shown ? { shownParts: entry.shown } : {}) };
    entry.finKey = fk;
    return entry.fin;
  }

  /**
   * THE MOVING-PART SEARCH (`findMoving.ts`) on the parts `normalise(setup)` hands the editor (every
   * triangle at Full detail), in the measure worker: the same floats, so the same answer. Here, a task
   * later, only when no worker can start or the worker stopped. Rejects when the measurer is released.
   */
  find(setup: ImportSetup, search: Search): Promise<Found> {
    const here = (): Promise<Found> =>
      new Promise((resolve, reject) => {
        setTimeout(() => {
          if (this.disposed) return reject(new Error('the measurer was released'));
          try {
            const n = this.normalise(setup);
            resolve(runSearch(n.shownParts ?? n.modelParts, search));
          } catch (err) {
            reject(err instanceof Error ? err : new Error(String(err)));
          }
        }, 0);
      });
    const entry = this.entries.get(orientKey(setup));
    const w = entry ? this.workerOrNull() : null;
    if (!entry || !w) return here();
    const full = this.model.full;
    if (full && !this.fullSent) {
      // positions, indices and body ids only (a search reads no normals), copied as at `init`
      const copies = full.map((p) => ({ positions: p.positions.slice(), indices: p.indices ? p.indices.slice() : null, color: p.color, name: p.name, body: p.body ? p.body.slice() : null }));
      w.postMessage({ kind: 'full', parts: copies } satisfies MeasureRequest, transferList(copies));
      this.fullSent = true;
    }
    const frame = { sourceToModel: [...entry.oriented.sourceToModel], folds: entry.oriented.folds, removed: setup.removed ? [...setup.removed] : [] };
    return this.call(w, (id) => ({ kind: 'find', id, frame, search }), true)
      .then((m) => {
        if (m.kind !== 'found') throw new Error('the measure worker answered a search with a measurement');
        return m.found;
      })
      .catch((err) => {
        // the worker STOPPED: search here. A search that threw there would throw here too, after
        // seconds of this thread, so its error is passed on instead
        if (err instanceof SearchStuck && !err.own && !this.disposed) return this.find(setup, search);
        if (this.disposed || this.worker || err instanceof SearchStuck) throw err;
        console.warn('[import] searching off the main thread failed; searching here', err);
        return here();
      });
  }

  dispose(): void {
    this.disposed = true;
    clearTimeout(this.watch);
    this.endLate?.();
    this.worker?.terminate();
    this.worker = null;
    this.noWorker = true;
    for (const c of this.calls.values()) c.reject(new Error('the measurer was released'));
    this.calls.clear();
  }

  private computeHere(setup: ImportSetup): Entry {
    const { oriented, modelParts } = orientParts(this.model.parts, setup, this.opts);
    return this.put(orientKey(setup), { oriented, modelParts });
  }

  private fail(key: string, err: Error): void {
    this.failed.delete(key);
    this.failed.set(key, err);
    // a few hundred bytes each; past this many the oldest goes (and `prepare` asks the worker again)
    while (this.failed.size > 64) this.failed.delete(this.failed.keys().next().value as string);
  }

  private put(key: string, entry: Entry): Entry {
    this.entries.delete(key);
    this.entries.set(key, entry);
    while (this.entries.size > KEEP_ORIENTATIONS) this.entries.delete(this.entries.keys().next().value as string);
    return entry;
  }

  private orientOff(setup: ImportSetup): Promise<OrientedMeasure> {
    const w = this.workerOrNull();
    if (!w) return Promise.reject(new Error('no worker'));
    return this.call(w, (id) => ({ kind: 'orient', id, setup })).then((m) => {
      if (m.kind !== 'oriented') throw new Error('the measure worker answered a measurement with a search');
      return m.oriented;
    });
  }

  /** post a request to the worker; resolves with its answer, rejects on its error or its end */
  private call(w: Worker, req: (id: number) => MeasureRequest, find = false): Promise<MeasureResponse> {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.calls.set(id, { resolve, reject, find });
      if (this.calls.size === 1) this.time();
      w.postMessage(req(id));
    });
  }

  /** the worker takes its requests in order: the oldest is the one it is on, and a search is timed (`SEARCH_CEILING_MS`) */
  private time(): void {
    clearTimeout(this.watch);
    const on = this.calls.values().next().value;
    if (!on?.find) return;
    this.watch = setTimeout(() => {
      const waited = [...this.calls.values()];
      const w = this.worker;
      this.calls.clear();
      this.worker = null;
      this.fullSent = false;
      const late = w ? this.lateOf(w) : undefined;
      for (const c of waited) c.reject(c === on ? new SearchStuck(true, late) : new SearchStuck(false));
    }, this.ceiling);
  }

  /** the next answer of `w`, the one it is late with; then it is stopped, as on an error, a second late one or the end */
  private lateOf(w: Worker): Promise<Found> {
    this.endLate?.();
    return new Promise((resolve) => {
      const end = (): void => {
        clearTimeout(t);
        w.onmessage = null;
        w.onerror = null;
        w.terminate();
        if (this.endLate === end) this.endLate = undefined;
      };
      const t = setTimeout(end, this.ceiling * LATE_CEILINGS);
      this.endLate = end;
      w.onmessage = (e: MessageEvent<MeasureResponse>) => {
        end();
        if (e.data.kind === 'found') resolve(e.data.found);
      };
      w.onerror = (e) => {
        e.preventDefault();
        end();
      };
    });
  }

  private workerOrNull(): Worker | null {
    if (this.worker || this.noWorker) return this.worker;
    if (typeof Worker === 'undefined') {
      this.noWorker = true;
      return null;
    }
    let w: Worker;
    try {
      w = new Worker(new URL('./measureWorker.ts', import.meta.url), { type: 'module' });
    } catch {
      this.noWorker = true;
      return null;
    }
    w.onmessage = (e: MessageEvent<MeasureResponse>) => {
      const m = e.data;
      const call = this.calls.get(m.id);
      if (!call) return;
      this.calls.delete(m.id);
      this.time();
      if (m.kind === 'error') call.reject(new Error(m.message));
      else call.resolve(m);
    };
    w.onerror = (e) => {
      e.preventDefault();
      // the worker is gone: every call falls back to measuring here, and so does every later one
      this.worker = null;
      this.noWorker = true;
      clearTimeout(this.watch);
      w.terminate();
      for (const c of this.calls.values()) c.reject(new Error(e.message || 'the measure worker stopped'));
      this.calls.clear();
    };
    // positions and indices only (normals do not change a measurement), copied: the editor keeps
    // the prepared model for the preview, the bake and the draft
    const parts: MeshPart[] = this.model.parts.map((p) => ({ positions: p.positions.slice(), indices: p.indices ? p.indices.slice() : null, color: p.color, name: p.name, body: p.body ? p.body.slice() : null }));
    w.postMessage({ kind: 'init', parts, opts: this.opts } satisfies MeasureRequest, transferList(parts));
    this.worker = w;
    return w;
  }
}

/** the buffers of copied parts, to hand to the worker */
function transferList(parts: readonly MeshPart[]): ArrayBuffer[] {
  const transfer = new Set<ArrayBuffer>();
  for (const p of parts) {
    transfer.add(p.positions.buffer as ArrayBuffer);
    if (p.indices) transfer.add(p.indices.buffer as ArrayBuffer);
    if (p.body) transfer.add(p.body.buffer as ArrayBuffer);
  }
  return [...transfer];
}

const live: Measurer[] = [];

/** the measurer for `model`, made on first use; the oldest past `KEEP_MODELS` is released */
export function measurerFor(model: PreparedModel): Measurer {
  const at = live.findIndex((m) => m.model === model);
  if (at >= 0) {
    const m = live[at];
    live.splice(at, 1);
    live.push(m);
    return m;
  }
  const m = new Measurer(model);
  live.push(m);
  while (live.length > KEEP_MODELS) live.shift()!.dispose();
  return m;
}

/** let a model's measurer (and its worker) go: the import was saved, discarded or replaced */
export function releaseMeasurer(model: PreparedModel): void {
  const at = live.findIndex((m) => m.model === model);
  if (at >= 0) live.splice(at, 1)[0].dispose();
}

/**
 * ROBOT IMPORT — THE LIBRARY: imported robots on this device (plan §3.2). IndexedDB, no three.js.
 *
 * Two object stores so a list never touches a mesh: `robots` holds each `LibraryEntry` (the spec,
 * the setup, the source facts; keyPath `id`, index `game`) and `files` holds the three blobs
 * under `<id>:mesh`, `<id>:top` and `<id>:thumb`. Every write that touches both is one
 * transaction, so a crash cannot leave a robot without its mesh.
 *
 * Every call resolves (never rejects) to a `LibraryResult`: IndexedDB is missing in some private
 * windows and embedded browsers, and a full disk is an ordinary event, so both come back as a
 * plain sentence the UI can show. The database name is registered in `src/storageKeys.ts`.
 */
import { ROBOT_LIBRARY_DB } from '../storageKeys';
import type { GameId, ImportedRobot } from '../types';
import type { LibraryEntry, LibraryRobot } from './types';
import { libraryEntryFor } from './libraryIds';
import { cleanIdentity, ROBOT_NAME_MAX, type RobotIdentity } from './identity';

/** 2 added the two DRAFT stores (lane 4, the editor): `drafts` holds an unfinished import's editor
 *  state (keyPath `key`, index `game`), `draftModels` its simplified source-frame model, written
 *  once per file so an edit rewrites only the small state row. */
const DB_VERSION = 2;
const ROBOTS = 'robots';
const FILES = 'files';
const DRAFTS = 'drafts';
const DRAFT_MODELS = 'draftModels';
const KINDS = ['mesh', 'top', 'thumb'] as const;
/** the lighter mesh the room relay sends when the stored one is over its cap (`meshLite`); optional, never required */
const LITE = 'meshLite' as const;
/** the part names read from the robot's file (`LibraryRobot.partNames`): THIS DEVICE ONLY, beside the record and
 *  never in it, so nothing that reads records (a list, an export, the room sender) meets them; optional */
const NAMES = 'partNames' as const;
type FileKind = (typeof KINDS)[number];
const fileKey = (id: string, kind: FileKind | typeof LITE | typeof NAMES): string => `${id}:${kind}`;

export type LibraryError = 'unavailable' | 'quota' | 'not-found' | 'failed';
export type LibraryResult<T> = { ok: true; value: T } | { ok: false; error: LibraryError; message: string };

const MESSAGES: Record<LibraryError, string> = {
  unavailable:
    'Couldn’t open the robot library on this device. Private browsing can block it; imported robots need a normal window.',
  quota: 'Couldn’t save the robot: this device is out of storage space for DSIM. Delete an imported robot and try again.',
  'not-found': 'Couldn’t find that robot in the library. It may have been deleted in another tab.',
  failed: 'Couldn’t update the robot library. Reload the page and try again.',
};

const err = <T>(error: LibraryError): LibraryResult<T> => ({ ok: false, error, message: MESSAGES[error] });
const ok = <T>(value: T): LibraryResult<T> => ({ ok: true, value });

/** 16 lowercase hex chars, the `ImportedRobot.id` shape */
export function newRobotId(): string {
  const bytes = new Uint8Array(8);
  const c = (globalThis as { crypto?: Crypto }).crypto;
  if (c?.getRandomValues) c.getRandomValues(bytes);
  else for (let i = 0; i < 8; i++) bytes[i] = Math.floor(Math.random() * 256);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export const ROBOT_ID_RX = /^[0-9a-f]{16}$/;

function classify(e: unknown): LibraryError {
  const name = (e as { name?: string } | null)?.name ?? '';
  if (name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED') return 'quota';
  if (name === 'SecurityError' || name === 'InvalidStateError' || name === 'UnknownError') return 'unavailable';
  return 'failed';
}

let dbPromise: Promise<IDBDatabase | null> | null = null;

/** whether this browser has IndexedDB at all (it can still refuse to open) */
export function libraryAvailable(): boolean {
  return typeof indexedDB !== 'undefined' && indexedDB !== null;
}

function openDb(): Promise<IDBDatabase | null> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise<IDBDatabase | null>((resolve) => {
    if (!libraryAvailable()) return resolve(null);
    let req: IDBOpenDBRequest;
    try {
      req = indexedDB.open(ROBOT_LIBRARY_DB, DB_VERSION);
    } catch {
      return resolve(null);
    }
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(ROBOTS)) {
        const s = db.createObjectStore(ROBOTS, { keyPath: 'id' });
        s.createIndex('game', 'game', { unique: false });
      }
      if (!db.objectStoreNames.contains(FILES)) db.createObjectStore(FILES);
      if (!db.objectStoreNames.contains(DRAFTS)) {
        const d = db.createObjectStore(DRAFTS, { keyPath: 'key' });
        d.createIndex('game', 'game', { unique: false });
      }
      if (!db.objectStoreNames.contains(DRAFT_MODELS)) db.createObjectStore(DRAFT_MODELS);
    };
    req.onsuccess = () => {
      const db = req.result;
      // another tab upgrading the schema: let it, and reopen next time
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };
    req.onerror = () => resolve(null);
    req.onblocked = () => resolve(null);
  });
  // a failed open is retried on the next call rather than cached forever
  void dbPromise.then((db) => {
    if (!db) dbPromise = null;
  });
  return dbPromise;
}

function done(tx: IDBTransaction): Promise<LibraryError | null> {
  return new Promise((resolve) => {
    tx.oncomplete = () => resolve(null);
    tx.onerror = () => resolve(classify(tx.error));
    tx.onabort = () => resolve(classify(tx.error));
  });
}

function request<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

/**
 * ⚠️ LOOKING MUST NOT CREATE THE DATABASE. `indexedDB.open` creates a database that is not there,
 * and the renderers ask the library for a picture the first time ANY imported robot is drawn: a
 * viewer in a custom room who never imported anything got an empty `decodesim.robots` (four
 * stores) for looking at somebody else's robot, and so did every visit to Configure ▸ Robot. So a
 * READ asks whether the database exists first and answers "nothing here" when it does not; only a
 * write (a save, a draft) creates it.
 *
 * `indexedDB.databases()` answers where it exists (Chromium, Safari 14+, Firefox 126+). Elsewhere
 * the database is opened WITHOUT a version: a missing one comes back as an upgrade from version 0,
 * and aborting that upgrade leaves it missing. Either way the answer `'no'` is not cached (another
 * tab may create it), and `'yes'` becomes the open connection.
 */
async function dbExists(): Promise<'yes' | 'no' | 'unavailable'> {
  if (!libraryAvailable()) return 'unavailable';
  const idb = indexedDB as IDBFactory & { databases?: () => Promise<{ name?: string }[]> };
  if (typeof idb.databases === 'function') {
    try {
      return (await idb.databases()).some((d) => d.name === ROBOT_LIBRARY_DB) ? 'yes' : 'no';
    } catch {
      /* a browser that has the method and refuses it: ask the other way */
    }
  }
  return new Promise((resolve) => {
    let req: IDBOpenDBRequest;
    try {
      req = idb.open(ROBOT_LIBRARY_DB);
    } catch {
      return resolve('unavailable');
    }
    let answered = false;
    const answer = (a: 'yes' | 'no' | 'unavailable'): void => {
      if (!answered) resolve(a);
      answered = true;
    };
    req.onupgradeneeded = (e) => {
      if ((e as IDBVersionChangeEvent).oldVersion !== 0) return;
      // it was not there: abort the version change, which takes the new database away again
      answer('no');
      try {
        req.transaction?.abort();
      } catch {
        /* already finishing */
      }
    };
    req.onsuccess = () => {
      req.result.close();
      answer('yes');
    };
    // the abort above lands here as an AbortError, after the answer
    req.onerror = () => answer('unavailable');
    req.onblocked = () => answer('yes');
  });
}

async function withDb<T>(fn: (db: IDBDatabase) => Promise<LibraryResult<T>>, absent?: () => LibraryResult<T>): Promise<LibraryResult<T>> {
  // a READ (`absent` given) of a database this device never made is answered without making it
  if (absent && !dbPromise) {
    const there = await dbExists();
    if (there === 'no') return absent();
    if (there === 'unavailable') return err('unavailable');
  }
  const db = await openDb();
  if (!db) return err('unavailable');
  try {
    return await fn(db);
  } catch (e) {
    return err(classify(e));
  }
}

/** for a READ: open the database only if it exists (see `dbExists`); null when it does not */
async function dbIfThere(): Promise<IDBDatabase | null> {
  if (!dbPromise && (await dbExists()) !== 'yes') return null;
  return openDb();
}

/**
 * ASK THE BROWSER NOT TO EVICT THIS (`navigator.storage.persist()`, MIMPUI-07). The stored mesh is the
 * ONLY copy of an imported robot (the account syncs the spec, never the model), and a browser under
 * storage pressure may clear an origin's IndexedDB (Safari after about a week of disuse): the robot
 * then drives as its footprint and its whole setup has to be redone from the CAD.
 *
 * ⚠️ ASKED ONLY FROM THE PLAYER'S SAVE CLICK (merge audit, M7), by the editor's `save`, never by the
 * library on its own. Chrome, Edge and Safari decide silently, but Firefox shows a permission prompt, and
 * it used to appear from a timer 800 ms after the first draft was written, with nothing on screen to say
 * why. Saving a robot is the moment it is worth keeping, and a click is a user gesture. Once per DEVICE:
 * the first ask is written down (`PERSIST_MARK`, in the library's own database, so it needs no storage key
 * of its own) before the browser is asked, so a prompt closed or a tab shut on it is not shown again.
 * Never on a read, never blocking the save (the caller does not wait for it), and best effort: a browser
 * without the API, one that refuses, or one that throws changes nothing here.
 */
let persistAsked = false;
/** the FILES-store key that remembers this device was asked (a robot's files are `<id>:<kind>`, never this) */
const PERSIST_MARK = 'meta:persist-asked';
export function askPersistentStorage(): void {
  if (persistAsked) return;
  try {
    const storage = (globalThis as { navigator?: { storage?: { persisted?: () => Promise<boolean>; persist?: () => Promise<boolean> } } }).navigator?.storage;
    if (!storage) return; // no such API here: nothing to ask, so nothing is used up
    persistAsked = true;
    void Promise.resolve(storage.persisted?.())
      .then(async (already) => {
        if (already) return;
        // a device that was asked on an earlier visit is not asked again; one whose database cannot be
        // read or written has nothing worth keeping
        const was = await withDb(async (db) => ok(!!(await request(db.transaction(FILES, 'readonly').objectStore(FILES).get(PERSIST_MARK)))), () => ok(false));
        if (!was.ok || was.value) return;
        const marked = await withDb(async (db) => {
          const tx = db.transaction(FILES, 'readwrite');
          tx.objectStore(FILES).put(true, PERSIST_MARK);
          const e = await done(tx);
          return e ? err<void>(e) : ok(undefined);
        });
        if (!marked.ok) return;
        await storage.persist?.();
      })
      .catch(() => undefined);
  } catch {
    /* a throwing stub or a locked-down browser: nothing to do */
  }
}

const entryOf = (r: LibraryRobot | LibraryEntry): LibraryEntry => ({
  id: r.id,
  game: r.game,
  spec: r.spec,
  source: r.source,
  setup: r.setup,
  ...(r.sharedFrom ? { sharedFrom: r.sharedFrom } : {}),
  created: r.created,
  updated: r.updated,
});

/** the library's robots for one game (or all), newest first, without their blobs */
export function listRobots(game?: GameId): Promise<LibraryResult<LibraryEntry[]>> {
  return withDb(async (db) => {
    const tx = db.transaction(ROBOTS, 'readonly');
    const store = tx.objectStore(ROBOTS);
    const rows = (await request(game ? store.index('game').getAll(game) : store.getAll())) as LibraryEntry[];
    rows.sort((a, b) => b.updated - a.updated || (a.id < b.id ? -1 : 1));
    return ok(rows.map(entryOf));
  }, () => ok([]));
}

/** one robot with its blobs */
export function getRobot(id: string): Promise<LibraryResult<LibraryRobot>> {
  return withDb(async (db) => {
    const tx = db.transaction([ROBOTS, FILES], 'readonly');
    const entry = (await request(tx.objectStore(ROBOTS).get(id))) as LibraryEntry | undefined;
    if (!entry) return err('not-found');
    const files = tx.objectStore(FILES);
    const [mesh, top, thumb, meshLite] = (await Promise.all([...KINDS, LITE].map((k) => request(files.get(fileKey(id, k)))))) as (Blob | undefined)[];
    const names = (await request(files.get(fileKey(id, NAMES)))) as unknown;
    if (!mesh || !top || !thumb) return err('not-found');
    const read = await namelessFile(id, 'mesh', mesh, entry.updated, names !== undefined);
    const lite = meshLite ? (await namelessFile(id, LITE, meshLite, entry.updated, true)).blob : undefined;
    const partNames = cleanPartNames(names) ?? read.names;
    return ok({ ...entryOf(entry), mesh: read.blob, top, thumb, ...(lite ? { meshLite: lite } : {}), ...(partNames ? { partNames } : {}) });
  }, () => err('not-found'));
}

/** the local part names as stored, or undefined when there are none or they are not that shape */
function cleanPartNames(v: unknown): LibraryRobot['partNames'] {
  if (!Array.isArray(v) || !v.length) return undefined;
  const good = v.every((n) => !!n && typeof n === 'object' && typeof n.name === 'string' && Array.isArray(n.bodies) && n.bodies.every((b: unknown) => Number.isInteger(b) && (b as number) >= 0));
  return good ? (v as NonNullable<LibraryRobot['partNames']>).map((n) => ({ name: n.name, bodies: [...n.bodies] })) : undefined;
}

/**
 * A STORED MESH WITH NO NAME FROM THE FILE (`glbNames.ts`). One saved before 2026-12-21 named its nodes after the
 * file's parts: it is rewritten the first time it is read, and the rewrite stored over it. Its part names, read
 * first (`oldPartNames.ts`), go under the record's local names key when it has none (`hasNames`), so its parts
 * list keeps them; they stay on this device.
 *
 * ⚠️ A SAVE MADE MEANWHILE WINS. The rewrite is written in a transaction of its own after the read, and a Save can
 * land between the two (a new mesh, a lighter copy dropped). So the write re-reads, IN ITS OWN TRANSACTION, the
 * record's `updated` and the file it replaces, and puts only when both are what was read (`updated` the stamp read
 * with the blob, the file a blob of the same size); otherwise it puts nothing and the next read tries again. A
 * failed write is harmless the same way.
 */
async function namelessFile(id: string, kind: 'mesh' | typeof LITE, blob: Blob, updated: number, hasNames: boolean): Promise<{ blob: Blob; names?: NonNullable<LibraryRobot['partNames']> }> {
  let clean: Blob | null = null;
  try {
    // loaded here, on a read of a stored mesh, so the library's shared chunk does not carry it
    clean = await (await import('./glbNames')).anonymiseGlbBlob(blob);
  } catch {
    clean = null;
  }
  if (!clean) return { blob };
  let names: NonNullable<LibraryRobot['partNames']> | undefined;
  if (kind === 'mesh' && !hasNames) {
    try {
      names = (await (await import('./oldPartNames')).oldPartNames(blob)) ?? undefined;
    } catch {
      names = undefined;
    }
  }
  const db = await dbIfThere();
  if (db) {
    try {
      const tx = db.transaction([ROBOTS, FILES], 'readwrite');
      const files = tx.objectStore(FILES);
      const entry = (await request(tx.objectStore(ROBOTS).get(id))) as LibraryEntry | undefined;
      const now = (await request(files.get(fileKey(id, kind)))) as Blob | undefined;
      if (entry && entry.updated === updated && now instanceof Blob && now.size === blob.size) {
        files.put(clean, fileKey(id, kind));
        if (names && (await request(files.get(fileKey(id, NAMES)))) === undefined) files.put(names, fileKey(id, NAMES));
      }
      await done(tx);
    } catch {
      /* stored again on the next read */
    }
  }
  return { blob: clean, ...(names ? { names } : {}) };
}

/** add or replace a robot (and its three blobs) in one transaction */
export function putRobot(robot: LibraryRobot): Promise<LibraryResult<LibraryEntry>> {
  return withDb(async (db) => {
    if (!ROBOT_ID_RX.test(robot.id)) return err('failed');
    const tx = db.transaction([ROBOTS, FILES], 'readwrite');
    const entry = entryOf(robot);
    tx.objectStore(ROBOTS).put(entry);
    const files = tx.objectStore(FILES);
    files.put(robot.mesh, fileKey(robot.id, 'mesh'));
    files.put(robot.top, fileKey(robot.id, 'top'));
    files.put(robot.thumb, fileKey(robot.id, 'thumb'));
    // a replaced mesh makes any cached lighter copy stale: it goes unless this save carries one
    if (robot.meshLite) files.put(robot.meshLite, fileKey(robot.id, LITE));
    else files.delete(fileKey(robot.id, LITE));
    // the file's part names stay on this device, beside the record (`NAMES`); a save without them drops them
    if (robot.partNames?.length) files.put(robot.partNames.map((n) => ({ name: n.name, bodies: [...n.bodies] })), fileKey(robot.id, NAMES));
    else files.delete(fileKey(robot.id, NAMES));
    const e = await done(tx);
    if (e) return err(e);
    topCache.clear(); // any id may answer through this robot (`answeringId`), not only its own
    return ok(entry);
  });
}

/**
 * change who a robot is: its name, team name and team number (`spec.name`, `teamName`,
 * `teamNumber`), whichever `patch` carries. Cleaned like every other door into a spec
 * (`cleanIdentity`); a patch that cannot be stored (an empty name) is refused, not half-applied.
 *
 * ⚠️ AN UNSAVED EDIT OF THE SAME ROBOT FOLLOWS (MIMPUI-15). The editor keeps an edit's unsaved changes as a
 * draft (`<game>:<id>`, `draftKey`) whose document holds a whole copy of the spec, and restores it over the
 * saved robot. A rename made on the robot page meanwhile was therefore put back to the old name by the
 * next Save of that edit. The draft's name, team name and team number are rewritten in the SAME
 * transaction when one exists, so a rename and its draft land together or not at all; the rest of the draft
 * (the setup, the placements, `updated`) is left exactly as it was.
 */
export function updateIdentity(id: string, patch: Partial<RobotIdentity>): Promise<LibraryResult<LibraryEntry>> {
  const clean = cleanIdentity(patch);
  if (!clean) return Promise.resolve(err('failed'));
  return withDb(async (db) => {
    const tx = db.transaction([ROBOTS, DRAFTS], 'readwrite');
    const store = tx.objectStore(ROBOTS);
    const entry = (await request(store.get(id))) as LibraryEntry | undefined;
    if (!entry) return err('not-found');
    const next: LibraryEntry = { ...entry, spec: { ...entry.spec, ...clean }, updated: Date.now() };
    store.put(next);
    // the key is `draftKey(game, id)` in `ui/editorModel.ts`, which this main-safe module may not import
    const drafts = tx.objectStore(DRAFTS);
    const draft = (await request(drafts.get(`${entry.game}:${id}`))) as DraftRecord | undefined;
    const held = draft?.spec;
    if (draft && held && typeof held === 'object') drafts.put({ ...draft, spec: { ...(held as Record<string, unknown>), ...clean } });
    const e = await done(tx);
    return e ? err(e) : ok(next);
  }, () => err('not-found'));
}

/** change a robot's name (`spec.name`) */
export function renameRobot(id: string, name: string): Promise<LibraryResult<LibraryEntry>> {
  return updateIdentity(id, { name });
}

/** a copy under a new id, named "<name> copy" */
export async function duplicateRobot(id: string): Promise<LibraryResult<LibraryEntry>> {
  const got = await getRobot(id);
  if (!got.ok) return got;
  const src = got.value;
  const nid = newRobotId();
  const now = Date.now();
  const spec = {
    ...src.spec,
    // a robot's name is 24 characters (`ROBOT_NAME_MAX`) wherever it is read, so the copy's is made to fit
    // rather than cut by the next door: "Offset Robotics Concept copy" (28) came back as the original's name
    name: `${src.spec.name.slice(0, ROBOT_NAME_MAX - ' copy'.length).trimEnd()} copy`,
    ...(src.spec.imported ? { imported: { ...src.spec.imported, id: nid } } : {}),
  };
  // a copy is a robot of its own: it does not answer for the share file the original came from
  // (`sharedFrom`, read by `libraryEntryFor`), or the synced spec could resolve to either
  const { sharedFrom: _from, ...rest } = src;
  void _from;
  return putRobot({ ...rest, id: nid, spec, created: now, updated: now });
}

/** remove a robot and its blobs */
export function deleteRobot(id: string): Promise<LibraryResult<void>> {
  return withDb(async (db) => {
    const tx = db.transaction([ROBOTS, FILES], 'readwrite');
    tx.objectStore(ROBOTS).delete(id);
    const files = tx.objectStore(FILES);
    for (const k of [...KINDS, LITE, NAMES]) files.delete(fileKey(id, k));
    const e = await done(tx);
    if (e) return err(e);
    topCache.clear();
    return ok(undefined);
  }, () => ok(undefined));
}

/**
 * The id of the record that ANSWERS for imported-robot `id` here (`libraryEntryFor`): `id` itself
 * when a robot has it, else a copy added from a share file that carried it. The account syncs the
 * active robot's spec and never its model, so a renderer or the room relay asking for the synced
 * id must find this device's copy whatever id it was saved under (`libraryIds.ts`).
 */
async function answeringId(db: IDBDatabase, id: string): Promise<string> {
  const store = db.transaction(ROBOTS, 'readonly').objectStore(ROBOTS);
  if ((await request(store.getKey(id))) !== undefined) return id;
  const rows = (await request(store.getAll())) as LibraryEntry[];
  rows.sort((a, b) => b.updated - a.updated || (a.id < b.id ? -1 : 1));
  return libraryEntryFor(rows, id)?.id ?? id;
}

async function fileFor(id: string, kind: FileKind | typeof LITE): Promise<Blob | null> {
  const db = await dbIfThere(); // a look, so it never creates the database (see `dbExists`)
  if (!db) return null;
  try {
    const rid = await answeringId(db, id);
    const tx = db.transaction([ROBOTS, FILES], 'readonly');
    const entry = (await request(tx.objectStore(ROBOTS).get(rid))) as LibraryEntry | undefined;
    const files = tx.objectStore(FILES);
    const blob = (await request(files.get(fileKey(rid, kind)))) as Blob | undefined;
    if (!blob) return null;
    if (kind !== 'mesh' && kind !== LITE) return blob;
    const hasNames = (await request(files.get(fileKey(rid, NAMES)))) !== undefined;
    // a mesh saved before 2026-12-21 loses its file's names here, for the renderer and the room sender alike
    return (await namelessFile(rid, kind, blob, entry?.updated ?? Number.NaN, hasNames)).blob;
  } catch {
    return null;
  }
}

/** the stored GLB for the 3D renderer (frame: `STORED_MESH_TO_ROBOT`), or null on this device */
export function meshFor(id: string): Promise<Blob | null> {
  return fileFor(id, 'mesh');
}

const topCache = new Map<string, Promise<Blob | null>>();

/** the top-down PNG for the 2D renderer (frame: `topImageFrame`), cached per id */
export function topFor(id: string): Promise<Blob | null> {
  let p = topCache.get(id);
  if (!p) {
    p = fileFor(id, 'top');
    topCache.set(id, p);
    void p.then((b) => {
      if (!b) topCache.delete(id);
    });
  }
  return p;
}

/** the card thumbnail */
export function thumbFor(id: string): Promise<Blob | null> {
  return fileFor(id, 'thumb');
}

/**
 * The descriptor (`spec.imported`) of the record that answers for `id` here, or null. The account
 * syncs the active robot's SPEC, so after an edit on another device this device's record (its mesh
 * and pictures) can be an OLDER version of the robot under the same id. A reader compares this with
 * the robot it is about to draw or send (`sameImportedRobot`) and uses the files only on a match:
 * the old model on the new hull is wrong in a way the footprint is not.
 */
export async function descriptorFor(id: string): Promise<ImportedRobot | null> {
  const db = await dbIfThere();
  if (!db) return null;
  try {
    const rid = await answeringId(db, id);
    const entry = (await request(db.transaction(ROBOTS, 'readonly').objectStore(ROBOTS).get(rid))) as LibraryEntry | undefined;
    return entry?.spec.imported ?? null;
  } catch {
    return null;
  }
}

// ---- drafts: an import the editor has not saved yet (lane 4) ---------------------------------
//
// Keyed `<game>:new` (a new import) or `<game>:<id>` (unsaved edits to a library robot). The state
// row is small and rewritten on every edit (debounced by the editor); the model is the simplified
// SOURCE-frame model, structured-cloned as is (typed arrays and all), written once per file. A
// reload restores both, so corrections still re-run from the source exactly as before.

/** an unfinished import's editor state. The editor owns the shape; the library stores it. */
export interface DraftRecord {
  key: string;
  game: GameId;
  updated: number;
  [field: string]: unknown;
}

/** drafts older than this are dropped the next time the list is read */
export const DRAFT_MAX_AGE_MS = 30 * 24 * 3600 * 1000;

/** save a draft's state, and its model when `model` is given */
export function putDraft(state: DraftRecord, model?: unknown): Promise<LibraryResult<void>> {
  return withDb(async (db) => {
    const stores = model === undefined ? [DRAFTS] : [DRAFTS, DRAFT_MODELS];
    const tx = db.transaction(stores, 'readwrite');
    tx.objectStore(DRAFTS).put(state);
    if (model !== undefined) tx.objectStore(DRAFT_MODELS).put(model, state.key);
    const e = await done(tx);
    if (e) return err(e);
    return ok(undefined);
  });
}

/** a draft's state and model (null when either is missing) */
export function getDraft(key: string): Promise<LibraryResult<{ state: DraftRecord; model: unknown } | null>> {
  return withDb(async (db) => {
    const tx = db.transaction([DRAFTS, DRAFT_MODELS], 'readonly');
    const state = (await request(tx.objectStore(DRAFTS).get(key))) as DraftRecord | undefined;
    if (!state) return ok(null);
    const model = await request(tx.objectStore(DRAFT_MODELS).get(key));
    return ok(model === undefined ? null : { state, model });
  }, () => ok(null));
}

/** the drafts for one game, without their models; prunes the stale ones */
export function listDrafts(game: GameId): Promise<LibraryResult<DraftRecord[]>> {
  return withDb(async (db) => {
    const tx = db.transaction([DRAFTS, DRAFT_MODELS], 'readwrite');
    const store = tx.objectStore(DRAFTS);
    const rows = (await request(store.index('game').getAll(game))) as DraftRecord[];
    const now = Date.now();
    const keep: DraftRecord[] = [];
    for (const r of rows) {
      if (now - r.updated > DRAFT_MAX_AGE_MS) {
        store.delete(r.key);
        tx.objectStore(DRAFT_MODELS).delete(r.key);
      } else keep.push(r);
    }
    const e = await done(tx);
    return e ? err(e) : ok(keep);
  }, () => ok([]));
}

/** remove a draft and its model */
export function deleteDraft(key: string): Promise<LibraryResult<void>> {
  return withDb(async (db) => {
    const tx = db.transaction([DRAFTS, DRAFT_MODELS], 'readwrite');
    tx.objectStore(DRAFTS).delete(key);
    tx.objectStore(DRAFT_MODELS).delete(key);
    const e = await done(tx);
    return e ? err(e) : ok(undefined);
  }, () => ok(undefined));
}

/** the lighter mesh for a room's relay (`liteMesh`), when one has been made for this robot */
export function meshLiteFor(id: string): Promise<Blob | null> {
  return fileFor(id, LITE);
}

/** cache the lighter mesh on the robot's record (a no-op when the robot is gone) */
export function putMeshLite(id: string, blob: Blob): Promise<LibraryResult<void>> {
  return withDb(async (db) => {
    const rid = await answeringId(db, id); // the relay asks by the synced id (see `answeringId`)
    const tx = db.transaction([ROBOTS, FILES], 'readwrite');
    const entry = (await request(tx.objectStore(ROBOTS).get(rid))) as LibraryEntry | undefined;
    if (!entry) return err('not-found');
    tx.objectStore(FILES).put(blob, fileKey(rid, LITE));
    const e = await done(tx);
    return e ? err(e) : ok(undefined);
  }, () => err('not-found'));
}

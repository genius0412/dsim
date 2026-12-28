/**
 * ⚠️ **THE LIST AS FOUND IS A FUNCTION OF THE GEOMETRY AND THE BUILD, NEVER OF THE MOVING PARTS STEP** (Phase 4).
 * The search that fills `ImportSetup.foundMotion` ran on the edited setup: a flipped fold posed the model (its
 * orientation key names the flip), so the frame, the folds and the wheels it was searched with were not a fresh
 * import's, and the list as found changed with the player's edits. Every search now starts from `foundBasis`: the
 * setup with nothing of the Moving parts step (no rows, no removed rows, no still list, no hood, nothing a Detail
 * change keeps), its placed wheels and the Mechanisms step's own placements with the frame's shift taken off, and
 * the exit point and facing the model showed (`cadMech`), never one picked on Moving parts. The editor measures that
 * setup's orientation (`measureFree`), puts the frame's shift back (`basisIn`) and searches it, on every path: the
 * first read, Find moving parts, a launcher switch, a Detail change. Two documents that differ only on the Moving
 * parts step give the same basis, so the same search message. DOM-free; smoke 'import found search:'.
 *
 * ⚠️ **ONE KEY (K1).** The list as found is a pure function of that message, so the message's key (`findKey`) is the only
 * thing that caches, compares or discards one. `seekFound` works the current key out, asks until that key's answer is
 * in, and lands it on the document as it is then: a Moving parts edit made meanwhile is under it, a build choice made
 * meanwhile is another key, searched next. It ends landed, failed or with its model gone, so a carry never waits for
 * nothing.
 *
 * ⚠️ **NOTHING ON THE MOVING PARTS STEP IS A BUILD CHOICE (I1).** Its one write to a build field, the ramp intake, is read
 * here as chosen outside the step (`chosenSpec`), so no edit there changes a key, starts a search or is stored as found.
 * An Undo or Redo is held to the same key (I2, `settleUndo`).
 */
import type { ImportedMech, RobotSpec } from '../../types';
import type { Found, MotionSearch } from '../findMoving';
import { orientKey, q64 } from '../geometry';
import { MOTION_FINDER } from '../motion';
import type { FoundAsk, FoundMotion, HoodSetup, ImportSetup, MotionGroup, MotionRole } from '../types';
import { ownChanged, readsNamed, stampSeen, type DetailRead } from './detailCarry';
import { shiftMech, withoutDefaults, type EditorDoc } from './editorModel';
import type { GameId } from '../../games/types';
import { chosenIntake, chosenSpec, edits, hashOf, pickedIntake, rampBack, rampOnRestore, searchStill, tidyEdits, TRUST_KEYS, trustOf, underOf, withoutList, type Trust } from './motionEdits';
import { carryAims, exitCleared, rememberAims, type TurretAim } from './motionList';

export { hashOf };

/** the setup fields the Moving parts step (and a Detail change's carry) writes, and the part colours: none of them reaches the search */
export const MOVING_KEYS = ['motion', 'removedRows', 'notMoving', 'hood', 'foundMotion', 'stillWas', 'listWas', 'parkedRows', 'parkedHood', 'hoodOut', 'detailHome', 'removedFound', 'motionFinder', 'colors'] as const;
/** the placements the Moving parts step sets (the exit point, a fixed launcher's facing) */
const SHOT_KEYS = ['shooter', 'shooter2', 'shooterYawDeg'] as const;

export interface FoundBasis {
  /** the setup without `MOVING_KEYS`, its placed wheels frame-free */
  setup: ImportSetup;
  /** the placements the search reads, frame-free: the Mechanisms step's own (not a default) with the model's exit
   *  point and facing (`cadMech`'s; none: the default) */
  have: ImportedMech | null;
}

/** a placement set with every coordinate on the hull's grid (`q64`), so a shift there and back is the same numbers */
function onGrid(m: ImportedMech): ImportedMech {
  const p = (q: { x: number; y: number; z: number }) => ({ x: q64(q.x), y: q64(q.y), z: q64(q.z) });
  const out: ImportedMech = { ...m };
  if (m.shooter) out.shooter = p(m.shooter);
  if (m.shooter2) out.shooter2 = p(m.shooter2);
  if (m.place) out.place = p(m.place);
  if (m.intakes) out.intakes = m.intakes.map((s) => ({ ...s, from: q64(s.from), to: q64(s.to) }));
  return out;
}

/** the frame's shift of a document's placements (`EditorDoc.mechAt`; none: no shift) */
const shiftOf = (at: readonly number[] | undefined): [number, number, number] => (at && at.length === 16 ? [at[12], at[13], at[14]] : [0, 0, 0]);

/** THE SEARCH'S BASIS (see the file comment): what a fresh import of this build would search with, frame-free */
export function foundBasis(d: Pick<EditorDoc, 'setup' | 'mech' | 'cadMech' | 'mechAuto' | 'mechAt'>): FoundBasis {
  const [tx, ty, tz] = shiftOf(d.mechAt);
  const setup = { ...d.setup } as ImportSetup & Record<string, unknown>;
  for (const k of MOVING_KEYS) delete setup[k];
  if (d.setup.wheels) setup.wheels = d.setup.wheels.map((w) => ({ x: q64(w.x - tx), y: q64(w.y - ty) }));
  const base = d.mech ?? d.cadMech ?? null;
  let have: ImportedMech | null = null;
  if (base) {
    const own: ImportedMech = { ...withoutDefaults(base, d.mechAuto) };
    for (const k of SHOT_KEYS) delete own[k];
    for (const k of SHOT_KEYS) if (d.cadMech?.[k] !== undefined) (own as Record<string, unknown>)[k] = d.cadMech[k];
    have = onGrid(shiftMech(own, -tx, -ty, -tz));
  }
  return { setup, have };
}

/** the basis in a frame whose shift is `t` (the measured orientation's `sourceToModel` shift) */
export function basisIn(b: FoundBasis, t: readonly number[]): FoundBasis {
  const [tx, ty, tz] = [t[0] ?? 0, t[1] ?? 0, t[2] ?? 0];
  return {
    setup: b.setup.wheels ? { ...b.setup, wheels: b.setup.wheels.map((w) => ({ x: w.x + tx, y: w.y + ty })) } : b.setup,
    have: b.have ? shiftMech(b.have, tx, ty, tz) : null,
  };
}

// ---- the key, and the one way an answer lands -------------------------------------------------------------------------

/** THE KEY OF A SEARCH: the read (its Detail), the orientation the worker searches it in, and the message */
export const findKey = (setup: ImportSetup, search: MotionSearch): string => hashOf(`${setup.triBudget}|${orientKey(setup)}|${JSON.stringify(search)}`);

/** the spec's part of a key: as chosen outside the Moving parts step, less the names */
const specKey = (d: EditorDoc): object => ({ ...chosenSpec(d), name: '', teamName: '' });

/** everything of a document its message is built from: two documents equal here have one key (the reverse is not so) */
export const basisKey = (d: EditorDoc): string => JSON.stringify([foundBasis(d), specKey(d)]);

export type MotionAnswer = Extract<Found, { kind: 'motion' }>;
/** a search and its key */
export interface Ask {
  key: string;
  setup: ImportSetup;
  search: MotionSearch;
}
/** the same search with the player's rows and still parts left out of it (none: nothing to leave out) */
export function askLive(x: Ask, have: readonly MotionGroup[], s: ImportSetup): Ask | null {
  const still = searchStill(s);
  if (!have.length && !still) return null;
  const search: MotionSearch = { ...x.search, have: [...have], ...(still ? { still } : {}) };
  return { key: findKey(x.setup, search), setup: x.setup, search };
}

export interface SeekIO {
  /** the document as it is now; null once its model was replaced (what replaced it looks for itself) */
  doc(): EditorDoc | null;
  /** its search (null: there is nothing to search with) */
  inputs(d: EditorDoc): Promise<Ask | null>;
  /** the answer to a key, once it is in */
  got(key: string): MotionAnswer | undefined;
  ask(x: Ask): Promise<unknown>;
  /** the rows a search is to leave alone (Find moving parts, a launcher switch); absent: only the list as found */
  have?(d: EditorDoc): readonly MotionGroup[];
  /** `free` answers the current key `ask.key`; `live` the search with `have` kept, null when the rows changed since */
  land(d: EditorDoc, free: MotionAnswer, ask: Ask, live: MotionAnswer | null): void;
  failed(d: EditorDoc, err: unknown): void;
}

/** see the file comment (K1). An answer lands in the same turn its key was found current */
export async function seekFound(io: SeekIO): Promise<void> {
  try {
    let asked = false;
    for (;;) {
      const d = io.doc();
      if (!d) return;
      const x = await io.inputs(d);
      const now = io.doc();
      if (!now) return;
      if (!x) return io.failed(now, null);
      if (now !== d && basisKey(now) !== basisKey(d)) continue;
      const lx = io.have ? askLive(x, io.have(now), now.setup) : null;
      const free = io.got(x.key);
      const live = lx ? io.got(lx.key) : free;
      if (free && (live || asked)) return io.land(now, free, x, live ?? null);
      if (lx && !live && !asked) {
        asked = true;
        await io.ask(lx);
      }
      if (!free) await io.ask(x);
    }
  } catch (err) {
    const d = io.doc();
    if (d) io.failed(d, err);
  }
}

/**
 * A SEARCH ASKED ONCE PER KEY (`known`: the answers of one model): the same key again waits for the same answer, and one that
 * failed is asked anew. ⚠️ **THE CEILING ENDS THE WAIT, NOT THE SEARCH** (ROUND D, 2026-12-25): an answer that comes after its
 * search was given up on (`SearchStuck.late`; a computer that slept through it) is the key's answer as any other, and
 * `late` says so, for `lateWanted`.
 */
export async function askOnce(known: Map<string, Promise<MotionAnswer> | MotionAnswer>, x: Ask, run: () => Promise<Found>, late: (x: Ask) => void): Promise<MotionAnswer> {
  const was = known.get(x.key);
  if (was) return was;
  const answer = (f: Found): MotionAnswer => {
    if (f.kind !== 'motion') throw new Error('not a moving-part answer');
    known.set(x.key, f);
    return f;
  };
  const p = run().then(answer, (err) => {
    // an earlier try's late answer came meanwhile
    const got = known.get(x.key);
    if (got && 'kind' in got) return got;
    known.delete(x.key);
    void (err as { late?: Promise<Found> } | null)?.late?.then((f) => {
      const now = known.get(x.key);
      if (now && 'kind' in now) return;
      answer(f);
      late(x);
    });
    throw err;
  });
  known.set(x.key, p);
  return p;
}

/** a late answer to `x` is what the document waits for: its own search's now, which its list does not answer yet, or the one
 *  with the player's rows kept (`askLive`). Else it lands nowhere (K1) */
export async function lateWanted(io: Pick<SeekIO, 'doc' | 'inputs' | 'have'>, x: Ask): Promise<boolean> {
  const d = io.doc();
  const now = d && (await io.inputs(d));
  const cur = io.doc();
  if (!now || !cur || (cur !== d && basisKey(cur) !== basisKey(d))) return false;
  if (now.key === x.key) return cur.setup.foundMotion?.ask?.key !== x.key;
  return !!io.have && askLive(now, io.have(cur), cur.setup)?.key === x.key;
}

/** a setup with no removed rows holds no `removedRows` key at all (a setup from before has none) */
export function tidyTrust(s: ImportSetup): ImportSetup {
  if (s.removedRows !== undefined) return s;
  const out = { ...s };
  delete out.removedRows;
  return out;
}

/** the setup with an edit's moving-part fields (`Trust`) in it: a field the edit left out is gone */
export function withTrust(s: ImportSetup, t: Trust): ImportSetup {
  const out: ImportSetup = { ...s, motion: t.motion };
  for (const k of TRUST_KEYS) {
    if (t[k] === undefined) delete out[k];
    else (out as unknown as Record<string, unknown>)[k] = t[k];
  }
  return out;
}

// ---- the edits that write the intake too (I1), each ONE undo step ------------------------------------------------------

const withSpec = (d: EditorDoc, patch: Partial<RobotSpec> | null): Pick<EditorDoc, 'spec'> | object => (patch ? { spec: { ...d.spec, ...patch } } : {});

/** a Moving parts edit on the document: the last ramp row gone, the intake the build chose comes back (`rampBack`) */
export const trustDoc = (d: EditorDoc, t: Trust): EditorDoc => ({ ...d, ...withSpec(d, rampBack(d.spec, d.setup.motion ?? [], t.motion, d.setup.foundMotion?.intake)), setup: withTrust(d.setup, t) });

/** a row's kind changed (`edits.kind`), read off `spec`, the built one: to a ramp, the intake is one; away from it, back */
export function kindDoc(game: GameId, d: EditorDoc, spec: RobotSpec, i: number, role: MotionRole): EditorDoc {
  const r = edits.kind(game, spec, trustOf(d.setup), i, role);
  const e = trustDoc(d, r.t);
  return r.spec ? { ...e, ...withSpec(e, r.spec) } : e;
}

/** a removed row restored (`edits.restore`): a hand-made ramp makes the intake one again (`rampOnRestore`) */
export function restoredDoc(game: GameId, d: EditorDoc, spec: RobotSpec, k: number): { doc: EditorDoc; index: number } {
  const r = edits.restore(trustOf(d.setup), k);
  const ramp = rampOnRestore(game, spec, r.t.motion, r.index);
  return { doc: ramp.spec ? { ...d, ...withSpec(d, ramp.spec), setup: withTrust(d.setup, edits.set(r.t, { motion: ramp.motion })) } : trustDoc(d, r.t), index: r.index };
}

/** Clear edits: the list as found, the intake the build chose, and the exit point as it was before this step moved it,
 *  unless it was moved since on Mechanisms (`exitCleared`) */
export function clearDoc(d: EditorDoc): EditorDoc {
  const t = edits.clear(trustOf(d.setup));
  const intake = d.setup.foundMotion?.intake;
  const mech = exitCleared(d.setup.foundMotion?.exit, d.mech);
  const e = trustDoc(d, t);
  return { ...e, ...(intake && d.spec.bbMech ? { spec: { ...d.spec, bbMech: { ...d.spec.bbMech, intake } } } : {}), ...(mech ? { mech } : {}) };
}

/** a Mechanisms edit: the intake picked there is the build's (`pickedIntake`). `twin`: a launcher switch to or from two
 *  turrets (the list as found is the other count's until its search lands) */
export function specDoc(d: EditorDoc, patch: Partial<RobotSpec>, twin?: boolean): EditorDoc {
  const spec = { ...d.spec, ...patch };
  let fm = d.setup.foundMotion;
  const intake = pickedIntake(d, spec);
  if (fm && intake && JSON.stringify(spec.bbMech?.intake) !== JSON.stringify(d.spec.bbMech?.intake)) fm = { ...fm, intake };
  if (fm && twin !== undefined && fm.ask?.twin === undefined) fm = { ...fm, ask: { ...fm.ask, twin: !twin } };
  // no list to say which launcher the removed rows are of: said on them (`RemovedRow.under`)
  const removedRows = !fm && twin !== undefined ? d.setup.removedRows?.map((r) => (r.under ? r : { ...r, under: [underOf(r, twin ? 1 : 2)] })) : undefined;
  return { ...d, spec, setup: fm === d.setup.foundMotion && !removedRows ? d.setup : { ...d.setup, ...(fm ? { foundMotion: fm } : {}), ...(removedRows ? { removedRows } : {}) } };
}

/** the reads `setup` still names (`readsNamed`), of `reads`; none: absent */
export function keptReads(setup: ImportSetup, reads: ReadonlyMap<number, DetailRead> | readonly DetailRead[] | undefined): DetailRead[] | undefined {
  const need = readsNamed(setup);
  const out = [...(reads ? reads.values() : [])].filter((r) => need.has(r.at));
  return out.length ? out : undefined;
}

/** the list as found for a search's answer (`ImportSetup.foundMotion`), with the intake it was found with (the build's
 *  own, `chosenIntake`) and the search it answers */
export function foundOf(rows: readonly MotionGroup[], d: EditorDoc, hood: HoodSetup | undefined, x: Ask): FoundMotion {
  const intake = chosenIntake(d);
  const ask: FoundAsk = { key: x.key, twin: !!x.search.twin, turrets: x.search.twin ? 2 : x.search.turret ? 1 : 0, build: buildHash(d) };
  return { motion: rows.map((g) => ({ ...g })), ...(intake ? { intake } : {}), ...(hood ? { hood: { ...hood } } : {}), ask };
}

/** the document with its carried rows' search over (`EditorDoc.carry` gone) */
export function withoutCarry(d: EditorDoc): EditorDoc {
  if (!d.carry) return d;
  const { carry: _carry, ...rest } = d;
  void _carry;
  return rest;
}

/** THE LIST AS FOUND LANDS under the rows as they are (`edits.landCarried`): a Detail change, a draft from an older
 *  finder, and a Find or a launcher switch the rows were edited during. `aims`: the turns turrets had (`rememberAims`) */
export const landFound = (d: EditorDoc, free: MotionAnswer, x: Ask, aims: readonly TurretAim[] = []): EditorDoc => landList(d, foundOf(free.motion, d, free.hood, x), aims);

function landList(d0: EditorDoc, found: FoundMotion, aims: readonly TurretAim[]): EditorDoc {
  const d: EditorDoc = { ...d0, setup: ownChanged(d0.setup) };
  const t = edits.landCarried(trustOf(d.setup), [], found, found.hood);
  const motion = carryAims(t.motion, rememberAims(aims, d.setup.motion ?? []));
  const setup = tidyTrust({ ...withTrust(d.setup, { ...t, motion }), removedFound: undefined, motionFinder: MOTION_FINDER });
  // after a Detail change: each thing left as it landed is carried from where it was named next time (`stampSeen`)
  if (!d.carry && !d.reads && !d.setup.detailHome) return { ...withoutCarry(d), setup };
  const s = stampSeen(setup);
  return { ...withoutCarry(d), setup: s, reads: keptReads(s, d.reads) };
}

/** the search failed: the rows and the list stay as they are, and nothing waits */
export const landFailed = (d: EditorDoc): EditorDoc => ({ ...withoutCarry(d), setup: { ...d.setup, motionFinder: MOTION_FINDER } });

/**
 * THE LIST AS FOUND IS AN OLDER BUILD'S: `key` is the document's own search now, and the list answers another. The editor
 * asks this at rest after a build choice (`buildKey`), and looks again. A saved robot's
 * list was found on its file, not on the mesh it is opened from, so there is nothing to compare; Find looks again there.
 */
export const foundBehind = (d: EditorDoc, key: string): boolean => {
  const ask = d.setup.foundMotion?.ask;
  return !d.savedModel && d.setup.motion !== undefined && ask !== undefined && (ask.key === undefined ? listBehind(d) : ask.key !== key);
};
/** the list as found was found for another build than the robot's (`FoundAsk.build`): its search is due or running, or
 *  it failed. Save waits for it; one saved after a search that failed goes without the list (`forItsBuild`) */
export const listBehind = (d: EditorDoc): boolean => {
  const build = d.setup.foundMotion?.ask?.build;
  return !d.savedModel && d.setup.motion !== undefined && build !== undefined && build !== buildHash(d);
};
/** the same list answers this build too (a choice no search reads): stamped with it, so nothing waits */
export const buildSeen = (d: EditorDoc): EditorDoc =>
  listBehind(d) ? { ...d, setup: { ...d.setup, foundMotion: { ...d.setup.foundMotion!, ask: { ...d.setup.foundMotion!.ask, build: buildHash(d) } } } } : d;

/** a setup with no list as found, its rows as `withoutList` has them */
const listGone = (s: ImportSetup, list?: ImportSetup['motion']): ImportSetup => {
  if (!s.motion) return s;
  const w = withoutList(s.motion, s.removedRows, list);
  const out = { ...s, ...w };
  if (!w.removedRows) delete out.removedRows;
  return out;
};

/** ⚠️ **NO ROBOT IS STORED WITH A LIST AS FOUND FOR ANOTHER BUILD (K1 at Save, 2026-12-25).** A search that failed does
 *  not keep a robot from being saved: the rows and the edits go, the list does not, as on a robot from before lists */
export const forItsBuild = (d: EditorDoc): ImportSetup => {
  if (!listBehind(d)) return d.setup;
  const { foundMotion: list, ...setup } = d.setup;
  return listGone(setup, list?.motion);
};

/**
 * ⚠️ **AN UNDO OR REDO KEEPS K1 (I2, 2026-12-25).** A snapshot taken while a search ran holds the list from before it: the
 * drivetrain before's, or the rows a Detail change carried. `d` is what the step put back over `live`, `key` its own
 * search's key (undefined: not worked out yet). A list that is `key`'s stays (an older build with its own list); else the
 * live one, when it is `key`'s, lands under the restored edits as a search does (`landList`); else `look`: the editor
 * searches as after a build change (`foundBehind`), and carried rows, which have no list, wait for theirs (`carry`).
 */
export function settleUndo(d: EditorDoc, live: EditorDoc, key: string | undefined, aims: readonly TurretAim[] = []): { doc: EditorDoc; look: boolean } {
  const a = d.setup.foundMotion;
  const b = live.setup.foundMotion;
  if (d.carry || d.setup.motion === undefined || (!a?.ask && (d.savedModel || !b?.ask)) || (key !== undefined && a?.ask?.key === key)) return { doc: d, look: false };
  if (b && key !== undefined && b.ask?.key === key) {
    const intake = chosenIntake(d);
    return { doc: landList(d, { motion: b.motion, ...(intake ? { intake } : {}), ...(b.hood ? { hood: b.hood } : {}), ask: { ...b.ask, build: buildHash(d) } }, aims), look: false };
  }
  // the same list as before the step: what left it behind (a search that failed, a turn) stands
  if (a?.ask?.key === b?.ask?.key || d.savedModel) return { doc: d, look: false };
  return a?.ask?.key === undefined ? { doc: { ...d, carry: true }, look: false } : { doc: d, look: true };
}

/** the build is read off the model once more, and the moving parts looked for after it: what a new import does */
export function buildAgain(d: EditorDoc): EditorDoc {
  if (d.editId || d.savedModel) return d;
  const { cadBuild: _c, ...rest } = d;
  const { motion: _m, foundMotion: _f, motionFinder: _n, ...setup } = d.setup;
  return { ...rest, setup };
}

/** the build choices: the drivetrain, its wheels, the mechanisms */
export const buildKey = (d: EditorDoc): string => JSON.stringify([d.setup.drive.drivetrain, d.setup.drive.wheel, specKey(d)]);
const buildHash = (d: EditorDoc): string => hashOf(buildKey(d));

/** the setup with the one pass over it (`tidyEdits`): a robot opened, and one about to be stored, has its list as found
 *  in the pose of its mesh and its tags from it (K3); one with no list as found is as it was */
export const tidied = (s: ImportSetup): ImportSetup => (!s.motion ? s : s.foundMotion ? withTrust(s, tidyEdits(trustOf(s))) : listGone(s));

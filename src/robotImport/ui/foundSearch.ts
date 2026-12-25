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
 */
import type { ImportedMech, RobotSpec } from '../../types';
import type { Found, MotionSearch } from '../findMoving';
import { orientKey, q64 } from '../geometry';
import { MOTION_FINDER } from '../motion';
import type { FoundAsk, FoundMotion, HoodSetup, ImportSetup, MotionGroup } from '../types';
import { ownChanged, readsNamed, stampSeen, type DetailRead } from './detailCarry';
import { shiftMech, withoutDefaults, type EditorDoc } from './editorModel';
import { edits, searchStill, tidyEdits, TRUST_KEYS, trustOf, type Trust } from './motionEdits';
import { carryAims, rememberAims, type TurretAim } from './motionList';

/** the setup fields the Moving parts step (and a Detail change's carry) writes: none of them reaches the search */
export const MOVING_KEYS = ['motion', 'removedRows', 'notMoving', 'hood', 'foundMotion', 'stillWas', 'listWas', 'parkedRows', 'parkedHood', 'hoodOut', 'detailHome', 'removedFound', 'motionFinder'] as const;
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

/** a string as 106 bits and its length (two cyrb53 runs): a message holds the solids of a whole robot */
function hashOf(s: string): string {
  const run = (seed: number): string => {
    let a = 0xdeadbeef ^ seed;
    let b = 0x41c6ce57 ^ seed;
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      a = Math.imul(a ^ c, 2654435761);
      b = Math.imul(b ^ c, 1597334677);
    }
    a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
    b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
    return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
  };
  return `${s.length.toString(36)}.${run(0)}.${run(1)}`;
}

/** THE KEY OF A SEARCH: the read (its Detail), the orientation the worker searches it in, and the message */
export const findKey = (setup: ImportSetup, search: MotionSearch): string => hashOf(`${setup.triBudget}|${orientKey(setup)}|${JSON.stringify(search)}`);

/** everything of a document its message is built from: two documents equal here have one key (the reverse is not so) */
export const basisKey = (d: EditorDoc): string => JSON.stringify([foundBasis(d), { ...d.spec, name: '', teamName: '' }]);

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

/** the reads `setup` still names (`readsNamed`), of `reads`; none: absent */
export function keptReads(setup: ImportSetup, reads: ReadonlyMap<number, DetailRead> | readonly DetailRead[] | undefined): DetailRead[] | undefined {
  const need = readsNamed(setup);
  const out = [...(reads ? reads.values() : [])].filter((r) => need.has(r.at));
  return out.length ? out : undefined;
}

/** the list as found for a search's answer (`ImportSetup.foundMotion`), with the intake it was found with and the
 *  search it answers */
export function foundOf(rows: readonly MotionGroup[], spec: RobotSpec, hood: HoodSetup | undefined, x: Ask): FoundMotion {
  const intake = spec.bbMech?.intake;
  const ask: FoundAsk = { key: x.key, twin: !!x.search.twin };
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
export function landFound(d0: EditorDoc, free: MotionAnswer, x: Ask, aims: readonly TurretAim[] = []): EditorDoc {
  const d: EditorDoc = { ...d0, setup: ownChanged(d0.setup) };
  const t = edits.landCarried(trustOf(d.setup), [], foundOf(free.motion, d.spec, free.hood, x), free.hood);
  const motion = carryAims(t.motion, rememberAims(aims, d.setup.motion ?? []));
  const setup = tidyTrust({ ...withTrust(d.setup, { ...t, motion }), removedFound: undefined, motionFinder: MOTION_FINDER });
  // after a Detail change: each thing left as it landed is carried from where it was named next time (`stampSeen`)
  if (!d.carry && !d.reads) return { ...withoutCarry(d), setup };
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
  const was = d.setup.foundMotion?.ask?.key;
  return !d.savedModel && d.setup.motion !== undefined && was !== undefined && was !== key;
};

/** the build choices: the drivetrain, its wheels, the mechanisms */
export const buildKey = (d: EditorDoc): string => JSON.stringify([d.setup.drive.drivetrain, d.setup.drive.wheel, { ...d.spec, name: '', teamName: '' }]);

/** the setup with the one pass over it (`tidyEdits`): a robot opened, and one about to be stored, has its list as found
 *  in the pose of its mesh and its tags from it (K3); one with no list as found is as it was */
export const tidied = (s: ImportSetup): ImportSetup => (s.foundMotion && s.motion ? withTrust(s, tidyEdits(trustOf(s))) : s);

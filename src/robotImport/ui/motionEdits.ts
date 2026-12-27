/**
 * TRUSTING THE MOVING PARTS LIST, DOM-free (`docs/area/robot-import.md`, "Trusting the list", Phase 2): each row's
 * tag (found, edited, added) and its Reset; a found row removed stays removed (`ImportSetup.removedRows`) until
 * Restore; parts taken out of a found row stay still (`ImportSetup.notMoving`); a row's kind changed in place; the
 * axle, pin or rail picked on any kind; Isolate; and Clear, back to what was found. The panel draws, the editor
 * applies each result as ONE undo step. Smoke: 'import moving trust:'.
 *
 * THE LIST AS FOUND (`F`): the live rows and the removed found rows together, in the order the last search gave
 * them. A removed row's `at` is its place in F, so Restore puts it back there whatever was restored before it, and
 * a search re-places every removed row it finds again (`landSearch`).
 */
import type { GameId } from '../../games/types';
import type { RobotSpec } from '../../types';
import { bbIntakeKindOf } from '../../games/biobuzz/mechs';
import type { AwayNote, AwayStep, CarryFrom, CarryLinks, CarryMine, CarryWas, DetailNote, FoundMotion, HoodSetup, MotionGroup, MotionRole, RemovedRow, RemovedUnder } from '../types';
import { HINGE_ROLES, JOINT_ROLES, MOTION_ROW_KEYS, REMOVED_ROWS_MAX, sortFoundAs } from '../types';
import { cleanRowName } from '../rowNames';
import { canonRow, editRow, rampFromOf, rampIntakePatch, removeMotionRow, ROW_NO, sameNo, type Numbered } from './motionList';

export { canonRow };

export type RowTag = 'found' | 'edited' | 'added';

export { REMOVED_ROWS_MAX };

const J = (v: unknown): string => JSON.stringify(v);

export const canonRows = (rows: readonly MotionGroup[]): MotionGroup[] => rows.map(canonRow);

/** came from a search: found as it is, or found and changed since (a turret's turn is a change too) */
export function fromSearch(g: MotionGroup): boolean {
  return !!g.found || !!g.edited;
}

/**
 * THE ONE TAG A ROW SHOWS: `edited` when it was found and differs from what was found (its fields, or a turret's
 * turn, `aimDeg`, which leaves `found` as it is so a search still finds the turret), `found` when found as it is,
 * `added` for a row the player made.
 */
export function rowTag(g: MotionGroup): RowTag {
  if (g.edited || (g.found && g.aimDeg !== undefined)) return 'edited';
  return g.found ? 'found' : 'added';
}

/** Reset is offered: an edited row that knows what was found (`foundAs`), or a found turret with a turn */
export function canReset(g: MotionGroup): boolean {
  return rowTag(g) === 'edited' && (!!g.foundAs || !!g.found);
}

/** the row as found: every changed field back as it was (`foundAs`; null: the found row had none), no turn, `found` */
export function resetRow(g: MotionGroup): MotionGroup {
  if (!canReset(g)) return g;
  const out = { ...g } as MotionGroup & Record<string, unknown>;
  for (const [k, v] of Object.entries(g.foundAs ?? {})) {
    if (v === null) delete out[k];
    else out[k] = v;
  }
  delete out.edited;
  delete out.foundAs;
  delete out.aimDeg;
  delete out.rampFrom;
  // what it held at another Detail goes with the edit (`CarryWas`)
  delete out.was;
  out.found = true;
  return canonRow(out);
}

/** a body list without `take`, ascending */
const without = (list: readonly number[] | undefined, take: ReadonlySet<number>): number[] => (list ?? []).filter((b) => !take.has(b));
/** a body list as the setup stores it: ascending, absent when empty */
const listOrNone = (list: readonly number[]): number[] | undefined => (list.length ? [...new Set(list)].sort((a, b) => a - b) : undefined);

/** a row's parts as found (`foundAs.bodies` when its parts were changed), which name it in links kept by parts:
 *  what it holds now may be empty or hold another row's part */
export const foundParts = (g: MotionGroup): number[] => {
  const was = g.foundAs?.bodies;
  return Array.isArray(was) ? (was as number[]) : g.bodies;
};

/**
 * PARTS A ROW GIVES UP (a Reset, a pick out, an added row removed): each goes back to the live row it was found in
 * (whose `foundAs.bodies` holds it, never `except`), stays where a removed row keeps it, or else is set still. So no
 * part the last search found is left in no place.
 */
function release(
  groups: readonly MotionGroup[],
  parts: readonly number[],
  notMoving: readonly number[] | undefined,
  removedRows: readonly RemovedRow[] | undefined,
  except: number,
): MotionAndStill {
  const motion = [...groups];
  const still = [...(notMoving ?? [])];
  const kept = new Set((removedRows ?? []).flatMap((r) => r.row.bodies));
  for (const b of parts) {
    if (motion.some((g, j) => j !== except && g.bodies.includes(b))) continue;
    const j = motion.findIndex((g, k) => k !== except && !!g.foundAs && foundParts(g).includes(b));
    if (j >= 0) motion[j] = canonRow(editRow(motion[j], { bodies: [...motion[j].bodies, b].sort((x, y) => x - y) }));
    else if (!kept.has(b)) still.push(b);
  }
  return { motion, notMoving: listOrNone(still) };
}

/** the rows and the parts set still after an edit (`ImportSetup.motion`, `ImportSetup.notMoving`) */
export interface MotionAndStill {
  motion: MotionGroup[];
  notMoving: number[] | undefined;
}

/**
 * RESET ROW `i`: as found (`resetRow`). The parts it gets back leave any other row that holds them now (that row is
 * then changed by the player too) and are no longer set still; the parts it gives up go back where they were found
 * (`release`).
 */
export function resetMotion(groups: readonly MotionGroup[], i: number, notMoving?: readonly number[], removedRows?: readonly RemovedRow[]): MotionAndStill {
  const back = resetRow(groups[i]);
  const mine = new Set(back.bodies);
  const motion = groups.map((g, j) => (j === i ? back : g.bodies.some((b) => mine.has(b)) ? editRow(g, { bodies: without(g.bodies, mine) }) : g));
  const gave = groups[i].bodies.filter((b) => !mine.has(b));
  return release(motion, gave, without(notMoving, mine), removedRows, i);
}

/**
 * A CLICK THAT ADDS OR TAKES OUT PARTS of row `i` (`take`, a whole axle or plate as the click took it). Taken out
 * of a row that came from a search, they are set still: no search finds them again (`searchStill`). Put in a
 * row, they leave every other row and are no longer still.
 */
export function pickParts(groups: readonly MotionGroup[], i: number, take: readonly number[], leaving: boolean, notMoving?: readonly number[], removedRows?: readonly RemovedRow[]): MotionAndStill {
  const set = new Set(take);
  const motion = groups.map((g, j) => {
    if (j === i) return editRow(g, { bodies: leaving ? without(g.bodies, set) : [...new Set([...g.bodies, ...take])].sort((a, b) => a - b) });
    if (leaving || !g.bodies.some((b) => set.has(b))) return g;
    return editRow(g, { bodies: without(g.bodies, set) });
  });
  // taken out: back to the row it was found in, or set still (no search finds it again); put in: no longer still
  if (leaving) return release(motion, take.filter((b) => groups[i].bodies.includes(b)), notMoving, removedRows, i);
  return { motion, notMoving: listOrNone(without(notMoving, set)) };
}

/** the rows, the removed found rows and the parts set still (the three setup fields Phase 2 edits together) */
export interface MotionTrust extends MotionAndStill {
  removedRows: RemovedRow[] | undefined;
}

// ---- the list as found (F) --------------------------------------------------------------------------

/** live row `i`'s place in F: past every removed row placed at or before it */
function placeOf(removedRows: readonly RemovedRow[], i: number): number {
  let p = i;
  for (const at of removedRows.map((r) => r.at ?? Infinity).sort((a, b) => a - b)) if (at <= p) p++;
  return p;
}

/** where removed row `k` goes back among the live rows: its place in F less the other removed rows before it */
function liveIndexOf(removedRows: readonly RemovedRow[], k: number, live: number): number {
  const at = removedRows[k].at ?? Infinity;
  const before = removedRows.filter((r, j) => j !== k && (r.at ?? Infinity) < at).length;
  return Math.max(0, Math.min(live, Number.isFinite(at) ? at - before : live));
}

/**
 * REMOVE ROW `i`. A row that came from a search is kept in `removedRows` as it was (its place in F, its name, its
 * links both ways by the parts they point at), so Restore puts it back; a row the player added just goes, and the
 * removed rows after it in F move up one. What named it goes (`removeMotionRow`). Null when `REMOVED_ROWS_MAX`
 * removed rows are kept already: the editor says so and removes nothing.
 */
export function removeRow(
  groups: readonly MotionGroup[],
  i: number,
  removedRows?: readonly RemovedRow[],
  label?: string,
  notMoving?: readonly number[],
): { motion: MotionGroup[]; removedRows: RemovedRow[] | undefined; notMoving: number[] | undefined } | null {
  const motion = removeMotionRow(groups, i);
  const g = groups[i];
  const rec = [...(removedRows ?? [])];
  const p = placeOf(rec, i);
  if (!fromSearch(g)) {
    const left = rec.map((r) => (r.at !== undefined && r.at > p ? { ...r, at: r.at - 1 } : r));
    // what it held goes back where it was found (`release`)
    const back = release(motion, g.bodies, notMoving, left, -1);
    return { motion: back.motion, removedRows: left.length ? left : undefined, notMoving: back.notMoving };
  }
  if (rec.length >= REMOVED_ROWS_MAX) return null;
  return { motion, removedRows: [...rec, recordRow(groups, i, p, label)], notMoving: listOrNone([...(notMoving ?? [])]) };
}

/** row `i` as `removedRows` keeps it: its place in F, its name, and its links (and the found values of them,
 *  `foundAs`) named by the parts they point at. The row keeps its own link fields, in their place, for Restore */
function recordRow(groups: readonly MotionGroup[], i: number, at: number, label?: string): RemovedRow {
  const g = groups[i];
  const out: RemovedRow = { row: { ...g }, at, ...(label ? { label } : {}) };
  // a linked row is named by its parts as found, and a link to a row with none is not kept (never an empty list)
  const named = (k: number | undefined): number[] | null => {
    const parts = k !== undefined && groups[k] ? foundParts(groups[k]) : [];
    return parts.length ? [...parts] : null;
  };
  const f = named(g.follows?.group);
  if (g.follows && f) out.follows = { bodies: f, ratio: g.follows.ratio };
  const ride = named(g.rideOn);
  if (ride) out.rideOn = ride;
  if (g.foundAs && ('follows' in g.foundAs || 'rideOn' in g.foundAs)) {
    const fa = g.foundAs;
    const wf = fa.follows as { group: number; ratio: number } | null | undefined;
    const ff = wf ? named(wf.group) : null;
    if ('follows' in fa) out.foundFollows = wf && ff ? { bodies: ff, ratio: wf.ratio } : null;
    if ('rideOn' in fa) out.foundRideOn = typeof fa.rideOn === 'number' ? named(fa.rideOn) : null;
  }
  const inbound = inboundOf(groups, i);
  if (inbound.length) out.inbound = inbound;
  return out;
}

/** the rows pointing at row `i` (geared to it or riding it, now or as found), by their parts */
function inboundOf(groups: readonly MotionGroup[], i: number): NonNullable<RemovedRow['inbound']> {
  const inbound: NonNullable<RemovedRow['inbound']> = [];
  groups.forEach((o, j) => {
    const parts = foundParts(o);
    if (j === i || !parts.length) return;
    if (o.follows?.group === i) inbound.push({ bodies: [...parts], link: 'follows', ratio: o.follows.ratio });
    if (o.rideOn === i) inbound.push({ bodies: [...parts], link: 'rideOn' });
    const wf = o.foundAs?.follows as { group?: unknown; ratio?: number } | null | undefined;
    if (wf && wf.group === i) inbound.push({ bodies: [...parts], link: 'follows', ratio: wf.ratio, found: true });
    if (o.foundAs?.rideOn === i) inbound.push({ bodies: [...parts], link: 'rideOn', found: true });
  });
  return inbound;
}

/** the row whose parts as found share most of `bodies` (then the row holding most of them now; none: -1), never
 *  `self`. Links are kept by found parts, so a row that lent or took a part is still the one meant */
function rowHolding(groups: readonly MotionGroup[], bodies: readonly number[], self: number): number {
  const want = new Set(bodies);
  let best = -1;
  let most = 0;
  let share = 0;
  let now = 0;
  groups.forEach((g, j) => {
    if (j === self) return;
    // a row the player made has no parts as found: it is matched only by what it holds
    const mine = fromSearch(g) ? foundParts(g) : [];
    const n = mine.filter((b) => want.has(b)).length;
    // a tie goes to the row more of whose own parts are in the list, then to the one holding more of them now
    const f = n ? n / mine.length : 0;
    const c = g.bodies.filter((b) => want.has(b)).length;
    if (n > most || (n === most && (f > share || (f === share && c > now)))) {
      most = n;
      share = f;
      now = c;
      best = j;
    }
  });
  return most || now ? best : -1;
}

/** the removed row (not `self`) whose row holds most of `bodies`, or -1 */
function recordHolding(removedRows: readonly RemovedRow[], bodies: readonly number[], self: number): number {
  return rowHolding(
    removedRows.map((r) => r.row),
    bodies,
    self,
  );
}

/** a removed row's record changed by `f`, and the copy of it (`RemovedRow.under`) whose row `bodies` names with it */
function withCopy(r: RemovedRow, bodies: readonly number[], f: (r: RemovedRow) => RemovedRow): RemovedRow {
  const n = r.under ? recordHolding(r.under.map((u) => u.rec), bodies, -1) : -1;
  return { ...f(r), ...(n >= 0 ? { under: r.under!.map((u, i) => (i === n ? { ...u, rec: f(u.rec) } : u)) } : {}) };
}

/** the rows with `row` put in at `at` (past the end: last), and every row link at or after it moved down one */
function insertRow(groups: readonly MotionGroup[], at: number, row: MotionGroup): MotionGroup[] {
  const k = Math.max(0, Math.min(at, groups.length));
  const shift = (j: number): number => (j >= k ? j + 1 : j);
  const moved = groups.map((g) => {
    if (g.follows === undefined && g.rideOn === undefined && !g.foundAs) return g;
    const out: MotionGroup = { ...g };
    if (g.follows) out.follows = { ...g.follows, group: shift(g.follows.group) };
    if (g.rideOn !== undefined) out.rideOn = shift(g.rideOn);
    if (g.foundAs) {
      const was: Record<string, unknown> = { ...g.foundAs };
      if (typeof was.rideOn === 'number') was.rideOn = shift(was.rideOn);
      const wf = was.follows as { group?: unknown } | null | undefined;
      if (wf && typeof wf.group === 'number') was.follows = { ...wf, group: shift(wf.group) };
      out.foundAs = was;
    }
    return out;
  });
  return [...moved.slice(0, k), row, ...moved.slice(k)];
}

/**
 * RESTORE removed row `k`: back at its place in F, as it was, linked again to the rows holding most of the parts it
 * was geared to or rode on, and the rows that pointed at it point at it again. A link whose row is still removed is
 * handed to that row's record, so it is made when that row comes back: removed rows restored in any order give the
 * list as found. Parts another row holds now stay there; the row then comes back `edited`, its recorded parts in
 * `foundAs`, so Reset takes them back.
 */
export function restoreRow(groups: readonly MotionGroup[], removedRows: readonly RemovedRow[], k: number): { motion: MotionGroup[]; removedRows: RemovedRow[] | undefined; index: number } {
  const r = removedRows[k];
  const held = new Set(groups.flatMap((g) => g.bodies));
  const keep = r.row.bodies.filter((b) => !held.has(b));
  let row = { ...r.row, bodies: keep } as MotionGroup & Record<string, unknown>;
  if (keep.length !== r.row.bodies.length) {
    // short of parts another row holds: changed from what was found, and Reset can take them back
    const was = { ...(r.row.foundAs ?? {}) };
    if (!('bodies' in was)) was.bodies = [...r.row.bodies];
    delete row.found;
    row = { ...row, edited: true, foundAs: was };
  }
  const at = liveIndexOf(removedRows, k, groups.length);
  let motion = insertRow(groups, at, row);
  // the other removed rows, with links handed over to them below
  const rest = removedRows.map((x) => ({ ...x }));
  /** how much of `bodies` a row was found with (a row the player made: none) */
  const foundOverlap = (g: MotionGroup | undefined, bodies: readonly number[]): number => (g && fromSearch(g) ? foundParts(g).filter((b) => bodies.includes(b)).length : 0);
  /** the live row meant by `bodies`, unless a removed row was found with more of them (then it is that row) */
  const liveFor = (bodies: readonly number[], q: number): number => {
    const j = rowHolding(motion, bodies, at);
    if (j < 0) return -1;
    return q >= 0 && foundOverlap(rest[q]?.row, bodies) > foundOverlap(motion[j], bodies) ? -1 : j;
  };
  const link = (bodies: readonly number[] | undefined): number | undefined => {
    if (!bodies?.length) return undefined;
    const j = liveFor(bodies, recordHolding(rest, bodies, k));
    return j >= 0 ? j : undefined;
  };
  /** a link to a row still removed: given to that row's record, made when it comes back */
  const handOver = (bodies: readonly number[] | undefined, entry: Omit<NonNullable<RemovedRow['inbound']>[number], 'bodies'>): void => {
    if (!bodies?.length) return;
    const j = recordHolding(rest, bodies, k);
    if (j < 0) return;
    const mine = foundParts(r.row);
    if (!mine.length) return;
    const add = { bodies: [...mine], ...entry };
    // once: a row removed and restored again hands the same link over again
    rest[j] = withCopy(rest[j], bodies, (x) => ((x.inbound ?? []).some((y) => J(y) === J(add)) ? x : { ...x, inbound: [...(x.inbound ?? []), add] }));
  };
  // the links set again in their own place in the row
  const out = { ...row } as MotionGroup & Record<string, unknown>;
  const f = link(r.follows?.bodies);
  if (r.follows && f !== undefined) out.follows = { group: f, ratio: r.follows.ratio };
  else {
    delete out.follows;
    if (r.follows) handOver(r.follows.bodies, { link: 'follows', ratio: r.follows.ratio });
  }
  const ride = link(r.rideOn);
  if (ride !== undefined) out.rideOn = ride;
  else {
    delete out.rideOn;
    if (r.rideOn) handOver(r.rideOn, { link: 'rideOn' });
  }
  // a row as found (no `foundAs`, say reset since) takes a found link as its own link
  if (!out.foundAs && (r.foundFollows || r.foundRideOn)) {
    const ff = r.foundFollows ? link(r.foundFollows.bodies) : undefined;
    if (r.foundFollows && ff !== undefined && out.follows === undefined) out.follows = { group: ff, ratio: r.foundFollows.ratio };
    else if (r.foundFollows && ff === undefined) handOver(r.foundFollows.bodies, { link: 'follows', ratio: r.foundFollows.ratio });
    const fr = r.foundRideOn ? link(r.foundRideOn) : undefined;
    if (r.foundRideOn && fr !== undefined && out.rideOn === undefined) out.rideOn = fr;
    else if (r.foundRideOn && fr === undefined) handOver(r.foundRideOn, { link: 'rideOn' });
  } else if (r.foundFollows !== undefined || r.foundRideOn !== undefined) {
    const was: Record<string, unknown> = { ...(out.foundAs ?? {}) };
    if (r.foundFollows !== undefined) {
      const ff = r.foundFollows ? link(r.foundFollows.bodies) : undefined;
      was.follows = r.foundFollows && ff !== undefined ? { group: ff, ratio: r.foundFollows.ratio } : null;
      if (r.foundFollows && ff === undefined) handOver(r.foundFollows.bodies, { link: 'follows', ratio: r.foundFollows.ratio, found: true });
    }
    if (r.foundRideOn !== undefined) {
      const fr = link(r.foundRideOn ?? undefined);
      was.rideOn = fr ?? null;
      if (r.foundRideOn && fr === undefined) handOver(r.foundRideOn, { link: 'rideOn', found: true });
    }
    out.foundAs = was;
  }
  // compared again: a link that could not be made back may leave it changed, or make it as found
  motion = motion.map((g, j) => (j === at ? canonRow(out.foundAs ? editRow(out, {}) : out) : g));
  // the rows that pointed at it point at it again (a link the player has set since stays)
  for (const x of r.inbound ?? []) {
    const j = liveFor(x.bodies, recordHolding(rest, x.bodies, k));
    if (j < 0) {
      // the row that pointed at it is removed too: its record links to it by parts, made when it comes back
      const q = recordHolding(rest, x.bodies, k);
      if (q < 0) continue;
      const mine = foundParts(r.row);
      if (!mine.length) continue;
      const to = x.link === 'follows' ? { bodies: [...mine], ratio: x.ratio ?? 1 } : [...mine];
      rest[q] = withCopy(rest[q], x.bodies, (o) => {
        const key = x.found && o.row.foundAs && x.link in o.row.foundAs ? (x.link === 'follows' ? 'foundFollows' : 'foundRideOn') : x.link;
        return o[key] ? o : { ...o, [key]: to };
      });
      continue;
    }
    const o = motion[j];
    const value = x.link === 'follows' ? { group: at, ratio: x.ratio ?? 1 } : at;
    if (x.found && !(o.foundAs && x.link in o.foundAs)) {
      // that link is as found now (reset since it was recorded), so the found link is its own
      if (o[x.link] === undefined) motion[j] = canonRow({ ...o, [x.link]: value } as MotionGroup);
    } else if (x.found) {
      if (o.foundAs![x.link] !== null) continue;
      motion[j] = canonRow(editRow({ ...o, foundAs: { ...o.foundAs, [x.link]: value } }, {}));
    } else if (o[x.link] === undefined) {
      const next = { ...o, [x.link]: value } as MotionGroup;
      motion[j] = canonRow(o.foundAs ? editRow(next, {}) : next);
    }
  }
  const left = rest.filter((_, j) => j !== k);
  return { motion, removedRows: left.length ? left : undefined, index: at };
}

/** bodies no search may take: the parts the player set still (`MotionSearch.still`). Absent when none, so a setup
 *  without them searches exactly as before. A removed row's parts are searched for as usual and the row found
 *  again is taken out after (`landSearch`), so what rides it or is geared to it is still found */
export function searchStill(s: { notMoving?: readonly number[] }): number[] | undefined {
  return listOrNone([...(s.notMoving ?? [])]);
}

/** Restore on the parts set still: no longer still (a search may find them again) */
export const restoreStill = (): { notMoving: undefined; stillWas: undefined } => ({ notMoving: undefined, stillWas: undefined });

/**
 * ⚠️ **A LAUNCHER SWITCH NEVER REWRITES WHAT THE PLAYER REMOVED UNDER ANOTHER CHOICE** (ROUND D, 2026-12-25). The single
 * turret's row can hold most of both halves of a double one. The record of the removed half became that row, and on the
 * way back the row went to the half it shared more with, which was not always the one removed. So a record keeps the row
 * as removed (`RemovedRow.under`), and a list for another launcher choice starts from those, each its own record: one
 * removed under this choice is its row here whatever else overlaps, the others are matched as before.
 */
export function forLauncher(recs: readonly RemovedRow[] | undefined, from: number | undefined, to: number | undefined): RemovedRow[] | undefined {
  if (!recs || to === undefined || from === to) return recs && [...recs];
  return recs.flatMap((r) =>
    (r.under ?? (from === undefined ? undefined : [underOf(r, from)]))?.map((u, n): RemovedRow => (n ? { ...u.rec, under: [u] } : sameNo(r, { ...(sameRow(r.row, u.rec.row) ? r : u.rec), under: [u] }))) ?? [r],
  );
}
const sameRow = (a: MotionGroup, b: MotionGroup): boolean => J({ ...plainRow(a), was: 0 }) === J({ ...plainRow(b), was: 0 });
/** a removed row as `RemovedRow.under` keeps it: nothing of another Detail's */
export function underOf(r: RemovedRow, turrets: number): RemovedUnder {
  const { under: _under, ...rec } = r;
  const { was: _was, ...row } = rec.row;
  delete (rec as Numbered)[ROW_NO];
  return { turrets, rec: { ...rec, row } };
}
/**
 * ⚠️ **THE ONE CLEANING OF A REMOVED ROW'S RECORD (ROUND F, 2026-12-25): ITS COPIES KEPT PER LAUNCHER CHOICE GO THROUGH IT
 * TOO** (`RemovedRow.under`). No link list without a part, and no copy whose row has none: the share reader refuses either,
 * so an export came back damaged and a saved robot lost its removed rows. What takes parts out of a record ends here; a
 * rule for records is written here once, never beside it for the copies. The same objects when there is nothing to do.
 */
export function cleanRecords(recs: readonly RemovedRow[]): RemovedRow[] {
  const full = (l: unknown): boolean => Array.isArray(l) && l.length > 0;
  return recs.map((r) => {
    const out: RemovedRow = { ...r };
    if (out.follows && !full(out.follows.bodies)) delete out.follows;
    if (out.rideOn !== undefined && !full(out.rideOn)) delete out.rideOn;
    if (out.foundFollows && !full(out.foundFollows.bodies)) out.foundFollows = null;
    if (out.foundRideOn && !full(out.foundRideOn)) out.foundRideOn = null;
    if (out.inbound) out.inbound = out.inbound.filter((x) => full(x.bodies));
    if (!out.inbound?.length) delete out.inbound;
    if (out.under) out.under = out.under.filter((u) => full(foundParts(u.rec.row))).map((u) => ({ ...u, rec: cleanRecords([u.rec])[0] }));
    if (!out.under?.length) delete out.under;
    return J(out) === J(r) ? r : out;
  });
}
/** the turrets a list as found was looked for with */
export const turretsOf = (ask: FoundMotion['ask']): number | undefined => ask?.turrets ?? (ask?.twin === undefined ? undefined : ask.twin ? 2 : 1);

/**
 * A SEARCH'S ROWS LAND (Find moving parts, a launcher switch, the re-search of an older draft): every removed row
 * the search found again is taken out once more, and its record takes the place, links and (for a row removed as
 * found) the fields the search gave it; a row that pointed at it hands that link to its record. Other rows lose
 * the parts a removed row holds. So every row the last search found is live or in Removed, and Clear brings back
 * the list that search gave. Rows in `ROW_KEYS` order.
 */
export function landSearch(rows: readonly MotionGroup[], removedRows?: readonly RemovedRow[], live?: ReadonlySet<number>, given?: ReadonlyMap<number, number>, to?: number): { motion: MotionGroup[]; removedRows: RemovedRow[] | undefined } {
  let all = canonRows(rows);
  if (!removedRows?.length) return { motion: all, removedRows: undefined };
  // each removed row's match, in record order: the found row (not one the player made) holding most of the parts it
  // was found with, at least half (a tie: the same kind)
  const match = (list: readonly MotionGroup[]): Map<number, number> => {
    const taken = new Map<number, number>(); // row index → record index
    removedRows.forEach((r, k) => {
      const want = new Set(foundParts(r.row));
      let best = -1;
      let most = 0;
      list.forEach((g, j) => {
        if (!g.found || taken.has(j)) return;
        const n = g.bodies.filter((b) => want.has(b)).length;
        if (n > most || (n === most && n > 0 && g.role === r.row.role && list[best]?.role !== r.row.role)) {
          most = n;
          best = j;
        }
      });
      if (best >= 0 && most * 2 >= want.size && want.size) taken.set(best, k);
    });
    return taken;
  };
  /** the parts the removed rows stand for once matched: a matched record the found row's parts, another the parts
   *  it was found with (a part the player put in it from a live row stays in that row too, as before) */
  const goneOf = (list: readonly MotionGroup[], taken: Map<number, number>): Set<number> => {
    const byRec = new Map([...taken].map(([j, k]) => [k, j]));
    return new Set(removedRows.flatMap((r, k) => (byRec.has(k) && r.row.found ? list[byRec.get(k)!].bodies : r.row.bodies.filter((b) => (!live?.has(b) && !r.row.was?.back?.record?.shared?.includes(b)) || (!given && foundParts(r.row).includes(b))))));
  };
  // a found row the removed rows' parts leave empty is not part of the list as found (links after it renumbered)
  // `given` (row index to record): the matches are known (`landCarried`)
  const first = given ?? match(all);
  const gone0 = goneOf(all, new Map(first));
  let known = new Map(first);
  for (let j = all.length - 1; j >= 0; j--)
    if (!first.has(j) && all[j].found && all[j].bodies.length && all[j].bodies.every((b) => gone0.has(b))) {
      all = removeMotionRow(all, j);
      known = new Map([...known].map(([r, k]) => [r > j ? r - 1 : r, k]));
    }
  const taken = given ? known : match(all);
  const gone = goneOf(all, taken);
  const recs: RemovedRow[] = removedRows.map((r) => ({ ...r }));
  // matched: placed where the search put it, its links and inbound read off this list; a row removed as found
  // takes the row the search gave, one removed after an edit stays as the player left it
  for (const [j, k] of taken) {
    const was = recs[k];
    const fresh = recordRow(all, j, j, was.label);
    if (was.row.found) {
      // what it held at another Detail stays with it (`CarryWas`)
      const aim = was.under && fresh.row.role === 'turret' && fresh.row.aimDeg === undefined ? was.row.aimDeg : undefined;
      const row = { ...fresh.row, ...(aim !== undefined ? { aimDeg: aim } : {}), ...(was.row.was ? { was: was.row.was } : {}) };
      recs[k] = sameNo(was, { ...fresh, row: aim !== undefined ? canonRow(row) : row, ...(was.under ? { under: was.under } : {}) });
      continue;
    }
    // removed after an edit: the row stays as the player left it; the search's links are its found links where the
    // edit changed them (its own stay), and its links where it did not
    const fa = was.row.foundAs ?? {};
    // (one removed under another launcher choice takes this list's parts under its changes, as after a Detail change)
    const row = was.under && !(to !== undefined && was.under[0].turrets === to) ? recordOnto(was.row, all[j], changesOf(was.row)) : was.row;
    const rec: RemovedRow = sameNo(was, { ...fresh, row, ...(was.under ? { under: was.under } : {}) });
    delete rec.follows;
    delete rec.rideOn;
    delete rec.foundFollows;
    delete rec.foundRideOn;
    if ('follows' in fa) {
      if (was.follows) rec.follows = was.follows;
      rec.foundFollows = fresh.follows ?? null;
    } else if (fresh.follows) rec.follows = fresh.follows;
    if ('rideOn' in fa) {
      if (was.rideOn) rec.rideOn = was.rideOn;
      rec.foundRideOn = fresh.rideOn ?? null;
    } else if (fresh.rideOn) rec.rideOn = fresh.rideOn;
    recs[k] = rec;
  }
  // a record not matched whose parts a matched record now holds (both turrets of a Double removed, then Single):
  // those parts leave it, and one left with none is folded into the record holding them, links and all
  const matchedNow = new Set([...taken.values()]);
  const heldBy = new Map<number, number>();
  // ...the parts this search put in it: a part it held before is not newly held, and another removed row that has it
  // too keeps it, so each Restore is whole
  for (const k of matchedNow) for (const b of recs[k].row.bodies) if (!removedRows[k].row.bodies.includes(b)) heldBy.set(b, k);
  const folded = new Set<number>();
  // one removed under another launcher choice is not a second row of this one: what a matched record holds leaves it. An
  // edited one stays whole, with its changes
  const own = new Map(heldBy);
  const all2 = new Map(own);
  for (const k of matchedNow) for (const b of recs[k].row.bodies) if (!all2.has(b)) all2.set(b, k);
  recs.forEach((r, k) => {
    const heldBy = to !== undefined && r.under && r.under[0].turrets !== to ? all2 : own;
    if (matchedNow.has(k) || (r.under && !r.row.found) || !r.row.bodies.some((b) => heldBy.has(b))) return;
    const into = heldBy.get(r.row.bodies.find((b) => heldBy.has(b))!)!;
    const left = r.row.bodies.filter((b) => !heldBy.has(b));
    if (left.length) {
      const row: MotionGroup = { ...r.row, bodies: left };
      if (Array.isArray(row.foundAs?.bodies)) row.foundAs = { ...row.foundAs, bodies: (row.foundAs.bodies as number[]).filter((b) => !heldBy.has(b)) };
      recs[k] = { ...r, row };
      return;
    }
    folded.add(k);
    const merged = [...(recs[into].inbound ?? []), ...(r.inbound ?? [])].filter((x, n, all) => all.findIndex((y) => J(y) === J(x)) === n);
    if (merged.length) recs[into] = { ...recs[into], inbound: merged };
    if (recs[into].under && r.under) recs[into] = { ...recs[into], under: [...recs[into].under!, ...r.under] };
  });
  // the row itself, as removed: nothing more to keep
  recs.forEach((r, k) => {
    const u = r.under?.length === 1 ? r.under[0] : undefined;
    if (!u || (u.turrets !== to && !(matchedNow.has(k) && partsSig(foundParts(u.rec.row)) === partsSig(foundParts(r.row))))) return;
    recs[k] = { ...r };
    delete recs[k].under;
  });
  // not matched: after the list, in their old order
  const matched = new Set(taken.values());
  const unmatched = recs.map((_, k) => k).filter((k) => !matched.has(k));
  unmatched.sort((a, b) => (recs[a].at ?? Infinity) - (recs[b].at ?? Infinity)).forEach((k, n) => (recs[k] = { ...recs[k], at: all.length + n }));
  // a record this search did not find keeps no claim on a row the search linked elsewhere (that link is newer)
  for (const k of unmatched) {
    const inbound = (recs[k].inbound ?? []).filter((x) => {
      const j = rowHolding(all, x.bodies, -1);
      return j < 0 || all[j][x.link] === undefined;
    });
    recs[k] = { ...recs[k], ...(inbound.length ? { inbound } : {}) };
    if (!inbound.length) delete recs[k].inbound;
  }
  const kept = recs.filter((_, k) => !folded.has(k));
  // the live list: without the matched rows (what named them dropped), and no other found row holding a removed
  // part (a row the player made or changed keeps what they put in it)
  let motion = all;
  for (const j of [...taken.keys()].sort((a, b) => b - a)) motion = removeMotionRow(motion, j);
  motion = motion.map((g) => (g.found && g.bodies.some((b) => gone.has(b)) ? { ...g, bodies: g.bodies.filter((b) => !gone.has(b)) } : g));
  return { motion: canonRows(motion), removedRows: kept.length ? kept : undefined };
}

/** the row a kept edited row was found as, in a new list as found: the same kind holding most of the parts it was
 *  found with, at least half (ties: the first), skipping `taken`; -1 when none */
function foundRowOf(g: MotionGroup, list: readonly MotionGroup[], taken: ReadonlySet<number>): number {
  const role = (g.foundAs?.role as MotionRole | undefined) ?? g.role;
  const want = new Set(foundParts(g));
  let best = -1;
  let most = 0;
  list.forEach((f, j) => {
    if (taken.has(j) || f.role !== role) return;
    const n = f.bodies.filter((b) => want.has(b)).length;
    if (n > most) {
      most = n;
      best = j;
    }
  });
  return best >= 0 && most * 2 >= want.size && want.size ? best : -1;
}

// ---- an edited row is its found row and the player's changes (Phase 4, K2) -----------------------------------------

/** the row a link names, by its parts: what it holds, else what it was found with (none: no such row, or no part) */
export function linkParts(rows: readonly MotionGroup[] | undefined, i: number | undefined): number[] | undefined {
  const g = i === undefined ? undefined : rows?.[i];
  const l = g && (g.bodies.length ? g.bodies : foundParts(g));
  return l?.length ? [...l] : undefined;
}

/** the whole thing but its carry (`was`): what `CarryWas.seen` compares */
export const seenOf = (thing: object): string => {
  const t = thing as { was?: unknown; row?: { was?: unknown } };
  return J({ ...t, was: undefined, ...(t.row && typeof t.row === 'object' ? { row: { ...t.row, was: undefined } } : {}) });
};

/** a row that is the search's, not the player's: found, or only re-linked or cut as it landed (`CarryWas.search`), with
 *  no change of the player's written down (one that came home with it) */
export const searched = (g: MotionGroup): boolean => {
  if (g.found) return true;
  const m = g.was?.mine;
  return !!g.was?.search && g.was.seen === seenOf(g) && !(m && (m.fields.length || m.add.length || m.take.length));
};

const LINKS = ['follows', 'rideOn'] as const;
const sorted = (l: Iterable<number>): number[] => [...new Set(l)].sort((a, b) => a - b);

/** what the player changed of a found row: the fields (links among them), the parts put in and taken out, the links
 *  changed since the row was last written down (`CarryMine`), and the found row's kind (none: the player's own row) */
export interface RowChanges {
  fields: Set<string>;
  add: Set<number>;
  take: Set<number>;
  moved: Set<string>;
  role?: MotionRole;
}
/** every part `g` was found with is out and it is another found row now (its tag): its changes are from that one, as they
 *  are with none written down; from the old one a trip gave it that row's links */
const swapped = (g: MotionGroup, m: CarryMine): boolean => {
  if (!m.role || !g.foundAs || !g.bodies.length) return false;
  const [now, add, fb] = [new Set((m.row as MotionGroup).bodies), new Set(m.add), foundParts(g)];
  const old = new Set([...[...now].filter((b) => !add.has(b)), ...m.take]);
  return fb.length > 0 && old.size > 0 && !fb.some((b) => old.has(b));
};
export function changesOf(g: MotionGroup, rows?: readonly MotionGroup[]): RowChanges {
  const m = g.was?.mine;
  if (!m || swapped(g, m)) {
    const fb = new Set(foundParts(g));
    const now = new Set(g.bodies);
    const fields = Object.keys(g.foundAs ?? {}).filter((k) => k !== 'bodies');
    // edited with nothing known of what was found (a robot saved long ago): the player's, whole
    const role = fromSearch(g) && (!g.edited || g.foundAs) ? ((g.foundAs?.role as MotionRole | undefined) ?? g.role) : undefined;
    return { fields: new Set(fields), add: new Set(g.bodies.filter((b) => !fb.has(b))), take: new Set([...fb].filter((b) => !now.has(b))), moved: new Set(fields.filter((k) => k === 'follows' || k === 'rideOn')), ...(role ? { role } : {}) };
  }
  // as written down, with every change since
  const was = m.row as MotionGroup;
  const fields = new Set(m.fields);
  const moved = new Set<string>();
  for (const k of SIG_KEYS) if (k !== 'bodies' && J(sigVal(k, g)) !== J(sigVal(k, was))) fields.add(k);
  if (rows) {
    for (const k of LINKS) {
      const now = linkParts(rows, k === 'follows' ? g.follows?.group : g.rideOn);
      const then = k === 'follows' ? m.follows?.bodies : m.rideOn;
      const same = now && then ? now.some((b) => then.includes(b)) && (k === 'rideOn' || g.follows!.ratio === m.follows!.ratio) : !now && !then;
      // or set against another list of this Detail's since (a launcher switch): not that list's link
      const set = !g.was!.back && !!g.foundAs && k in g.foundAs;
      if (!same) (fields.add(k), moved.add(k));
      else if (set) fields.add(k);
    }
  }
  const add = new Set(m.add);
  const take = new Set(m.take);
  const now = new Set(g.bodies);
  const then = new Set(was.bodies);
  for (const b of now) if (!then.has(b) && !take.delete(b)) add.add(b);
  for (const b of then) if (!now.has(b) && !add.delete(b)) take.add(b);
  return { fields, add, take, moved, ...(m.role ? { role: m.role } : {}) };
}
/** the parts row `g` was found with, by its changes */
export const partsAsFound = (g: MotionGroup, c: RowChanges): number[] => sorted([...g.bodies, ...c.take]).filter((b) => !c.add.has(b));

/** `g`'s changes written down beside it (`CarryMine`), against the rows `rows` it is one of */
export function mineOf(g: MotionGroup, c: Pick<RowChanges, 'fields' | 'add' | 'take' | 'role'>, rows?: readonly MotionGroup[]): CarryMine {
  const { was: _was, ...row } = g;
  const f = linkParts(rows, g.follows?.group);
  const r = linkParts(rows, g.rideOn);
  return { fields: [...c.fields], add: sorted(c.add), take: sorted(c.take), ...(c.role ? { role: c.role } : {}), row, ...(f ? { follows: { bodies: f, ratio: g.follows!.ratio } } : {}), ...(r ? { rideOn: r } : {}) };
}

/** the found row `f` with `g`'s changes: every field the player did not change is the found row's, the parts are the
 *  found row's less the ones taken out and with the ones put in. Its links are left to the caller. `foundAs` is what
 *  differs (`diffOf`); a change of kind takes out what the found row has that the new kind does not read (`applies`) */
export function onFound(f: MotionGroup, g: MotionGroup, c: RowChanges): MotionGroup {
  const out = sameNo(g, { ...f }) as MotionGroup & Record<string, unknown>;
  const src = g as unknown as Record<string, unknown>;
  for (const k of ['found', 'edited', 'foundAs', 'aimDeg', 'rampFrom', 'was', ...LINKS]) delete out[k];
  for (const k of c.fields) {
    if (k === 'follows' || k === 'rideOn') continue;
    if (src[k] === undefined) delete out[k];
    else out[k] = src[k];
  }
  if (out.role !== f.role) {
    for (const k of Object.keys(out)) if (!c.fields.has(k) && !applies(k, out.role, f.role)) delete out[k];
    const joint = JOINT_ROLES.includes(out.role);
    if (!joint && out.axis !== undefined) {
      if (out.axis !== 'part') delete out.axisBody;
      delete out.axis;
    } else if (joint && out.axisBody !== undefined && out.axis === undefined && !c.fields.has('axisBody')) out.axis = 'part';
  }
  out.bodies = sorted([...f.bodies.filter((b) => !c.take.has(b)), ...c.add]);
  if (g.aimDeg !== undefined) out.aimDeg = g.aimDeg;
  if (g.rampFrom) out.rampFrom = g.rampFrom;
  if (g.was) out.was = g.was;
  return canonRow({ ...out, edited: true, foundAs: diffOf(out, f) } as MotionGroup);
}

/**
 * EACH THING'S FOUND ROW IN A NEW LIST, BY POSITION: `things` are the parts each was found with (this Detail's ids) and
 * its kind, `F` the list. The same parts and kind first; then the same kind, then any, by the share of parts in common
 * (over both), a pair counting only when it holds half of the smaller one's parts (any kind: half of both). One found
 * row to one thing, never one its `not` refuses, never a turret to another kind (whether there is one follows the
 * launcher, not the parts); -1: it has none, and stays the player's whole. One the player emptied (`last`) takes only
 * what no other does: its parts are in another row now.
 */
export function pairFound(things: readonly { parts: readonly number[]; role?: MotionRole; last?: boolean; not?: (f: MotionGroup) => boolean }[], F: readonly MotionGroup[]): number[] {
  const out = things.map(() => -1);
  const taken = new Set<number>();
  const at = new Map<number, number[]>();
  F.forEach((f, j) => new Set(f.bodies).forEach((b) => at.set(b, [...(at.get(b) ?? []), j])));
  const pairs: [number, number, number, number][] = []; // rank, -share, thing, found row
  things.forEach((t, i) => {
    if (!t.role) return;
    const n = new Map<number, number>();
    for (const b of t.parts) for (const j of at.get(b) ?? []) n.set(j, (n.get(j) ?? 0) + 1);
    for (const [j, k] of n) {
      if (t.not?.(F[j])) continue;
      const [a, b] = [t.parts.length, F[j].bodies.length];
      const same = F[j].role === t.role;
      if (!same && (F[j].role === 'turret' || t.role === 'turret')) continue;
      if (k * 2 < (same ? Math.min(a, b) : Math.max(a, b))) continue;
      pairs.push([(same ? (k === a && k === b ? 0 : 1) : 2) + (t.last ? 3 : 0), -k / (a + b - k), i, j]);
    }
  });
  pairs.sort((p, q) => p[0] - q[0] || p[1] - q[1] || p[2] - q[2] || p[3] - q[3]);
  for (const [, , i, j] of pairs) {
    if (out[i] >= 0 || taken.has(j)) continue;
    out[i] = j;
    taken.add(j);
  }
  return out;
}

/** the rows in the order `order` gives (old indices), every link (`follows`, `rideOn`, and the same in `foundAs`)
 *  renumbered to where its row now sits */
export function permuteRows(rows: readonly MotionGroup[], order: readonly number[]): MotionGroup[] {
  const at = new Map(order.map((old, k) => [old, k]));
  const to = (i: unknown): unknown => (typeof i === 'number' && at.has(i) ? at.get(i) : i);
  return order.map((i) => {
    const g = rows[i];
    if (!g.follows && g.rideOn === undefined && !g.foundAs) return g;
    const o: MotionGroup = { ...g };
    if (o.follows) o.follows = { ...o.follows, group: to(o.follows.group) as number };
    if (o.rideOn !== undefined) o.rideOn = to(o.rideOn) as number;
    if (o.foundAs) {
      const fa: Record<string, unknown> = { ...o.foundAs };
      if (typeof fa.rideOn === 'number') fa.rideOn = to(fa.rideOn);
      const f = fa.follows as { group?: unknown } | null | undefined;
      if (f && typeof f.group === 'number') fa.follows = { ...f, group: to(f.group) };
      o.foundAs = fa;
    }
    return o;
  });
}

/** THE PLAYER'S ROW ORDER KEPT across a Detail change: the rows the search found stay in its order (so nothing
 *  edited gives a fresh import's list), and each row the player made or edited goes back after the row it followed
 *  (its carried neighbour above, found again; none: first), after any row found that no carried row is. A carried row's row after the search is the same kind
 *  with most parts in common (ties the first; an empty row the first empty one of its kind), or the one `known` gives */
export function orderLike(carried: readonly MotionGroup[], rows: readonly MotionGroup[], known: ReadonlyMap<number, number> = new Map()): MotionGroup[] {
  const taken = new Set<number>(known.values());
  const match: number[] = carried.map((c, i) => {
    if (known.has(i)) return known.get(i)!;
    const want = new Set(c.bodies);
    let best = -1;
    let most = 0;
    rows.forEach((r, j) => {
      if (taken.has(j) || r.role !== c.role) return;
      const n = r.bodies.filter((b) => want.has(b)).length;
      if (n > most || (best < 0 && !c.found && !c.bodies.length && !r.bodies.length)) {
        most = n;
        best = j;
      }
    });
    if (best >= 0) taken.add(best);
    return best;
  });
  const mine = new Set(match.filter((j, i) => j >= 0 && !carried[i].found));
  const after = new Map<number, number[]>();
  let anchor = -1;
  carried.forEach((c, i) => {
    const j = match[i];
    if (j < 0) return;
    if (c.found) anchor = j;
    else after.set(anchor, [...(after.get(anchor) ?? []), j]);
  });
  // a row the search finds that no carried row is (a part back at this Detail) goes before the player's rows after
  // the same row: they were made after it (a Detail change and back gives the order back)
  const matched = new Set(match.filter((j) => j >= 0));
  const order: number[] = [...(after.get(-1) ?? [])];
  let pending: number[] = [];
  rows.forEach((_, j) => {
    if (mine.has(j)) return;
    if (pending.length && matched.has(j)) {
      order.push(...pending);
      pending = [];
    }
    order.push(j);
    pending.push(...(after.get(j) ?? []));
  });
  order.push(...pending);
  return order.every((o, k) => o === k) ? [...rows] : permuteRows(rows, order);
}

/** `g` without its landing note (`CarryWas.back`), and without a `was` that held nothing else */
function withoutBack(g: MotionGroup): MotionGroup {
  if (!g.was?.back) return g;
  const { back: _back, ...was } = g.was;
  const { was: _was, ...rest } = g;
  return canonRow((was.from.length ? { ...rest, was } : rest) as MotionGroup);
}

/**
 * THE LINKS AFTER A DETAIL CHANGE, by parts (`CarryWas.back`, `carryDetail`): a kept row's Moved by and Rides on name
 * the row holding most of the parts of the row they named (an emptied row by the parts it was found with), whether or
 * not that row was at the Detail in between; none holds them: no link. A removed row's links and the rows that named
 * it are the ones carried: just these back where it was named, else each carried one over the search's.
 */
function settleLinks(t: Trust): Trust {
  const rowOf = (parts: readonly number[], self: number, empty?: boolean): number | undefined => {
    const want = new Set(parts);
    const most = (of: (g: MotionGroup) => readonly number[]): number | undefined => {
      let best: number | undefined;
      let n = 0;
      t.motion.forEach((g, i) => {
        const k = i === self ? 0 : of(g).filter((b) => want.has(b)).length;
        if (k > n) (n = k), (best = i);
      });
      return best;
    };
    const held = (): number | undefined => most((g) => g.bodies);
    const emptied = (): number | undefined => most((g) => (g.bodies.length ? [] : foundParts(g)));
    return empty ? (emptied() ?? held()) : (held() ?? emptied());
  };
  const motion = t.motion.map((g, i) => {
    const back = g.was?.back;
    if (!back) return g;
    const o = { ...g };
    if (!back.own?.includes('follows')) delete o.follows;
    if (!back.own?.includes('rideOn')) delete o.rideOn;
    const f = back.follows && rowOf(back.follows.bodies, i, back.followsEmpty);
    if (back.follows && f !== undefined) o.follows = { group: f, ratio: back.follows.ratio };
    const r = back.rideOn && rowOf(back.rideOn, i, back.rideEmpty);
    if (r !== undefined) o.rideOn = r;
    return withoutBack(canonRow(o));
  });
  const removedRows = t.removedRows?.map((r) => {
    const rec = r.row.was?.back?.record;
    if (!rec) return r;
    const out: RemovedRow = { ...r, row: withoutBack(r.row) };
    const keys = ['follows', 'rideOn', 'foundFollows', 'foundRideOn', 'inbound'] as const;
    const o = out as unknown as Record<string, unknown>;
    if (rec.exact) for (const k of keys) delete o[k];
    for (const k of keys) if (rec.links[k] !== undefined) o[k] = rec.links[k];
    if (!rec.exact && r.inbound) {
      const mine = rec.links.inbound ?? [];
      out.inbound = [...mine, ...r.inbound.filter((x) => !mine.some((y) => y.link === x.link && y.bodies.some((b) => x.bodies.includes(b))))];
    }
    return out;
  });
  return { ...t, motion, ...(removedRows ? { removedRows } : {}) };
}

// ---- a row's kind ---------------------------------------------------------------------------------

const SPIN_KINDS: readonly MotionRole[] = ['wheel', 'roller', 'flywheel', 'spin'];
/** kinds that may be geared to another part's motion (`follows`) */
const GEARABLE: readonly MotionRole[] = ['roller', 'flywheel', 'spin', 'swing', 'slide'];

/** the kinds a row can be changed to: every kind a group adds (a ramp in BIOBUZZ only) but the kind it is. None for
 *  a wheel (its corner is the drive's) or a turret (the launcher on Mechanisms decides it), and never to either */
export function kindsFor(game: GameId, role: MotionRole): MotionRole[] {
  if (role === 'wheel' || role === 'turret') return [];
  const all: MotionRole[] = ['roller', ...(game === 'biobuzz' ? (['ramp'] as const) : []), 'flywheel', 'fold', 'spin', 'swing', 'slide'];
  return all.filter((r) => r !== role);
}

/** which fields a kind reads (`MotionGroup`): the rest mean nothing to it and go when a row changes to it */
function applies(field: string, role: MotionRole, from: MotionRole): boolean {
  switch (field) {
    case 'corner':
    case 'guessed':
      return role === 'wheel';
    case 'filePose':
    case 'foldDeg':
    case 'deployDeg':
      return HINGE_ROLES.includes(role);
    case 'drive':
      return JOINT_ROLES.includes(role) || role === 'fold';
    // an axle through two parts: every kind that turns or slides on an axle, not a turret or a hinge (their pin)
    case 'axisLine':
      return lineAxle(role);
    // a speed, an angle and a length are three things: kept only by the same kind
    case 'amount':
      return role === from && JOINT_ROLES.includes(role);
    case 'follows':
      return GEARABLE.includes(role);
    case 'rideOn':
      return role !== 'wheel';
    case 'aimDeg':
    case 'face':
      return role === 'turret';
    // Flip means "the other way" about an axle, a hinge or a rail: kept only on the same kind of axle
    case 'flip':
      return axleKind(role) === axleKind(from);
    case 'rampFrom':
      return role === 'ramp';
    default:
      return true;
  }
}

/**
 * CHANGE ROW `i` TO `role`, keeping its parts and what still applies (links, the picked axle or pin, Flip on the
 * same kind of axle); what the new kind does not read goes (`applies`). A joint's robot-axis direction goes with the
 * joint; its picked part stays as the new kind's axle or pin, and a picked part becomes a joint's axle. A ramp on a
 * BIOBUZZ build whose intake is not a ramp brings the patch that makes it one (`rampIntakePatch`), and remembers the
 * intake before (`rampFrom`): the caller applies both as ONE edit.
 */
export function changeKind(game: GameId, spec: RobotSpec, groups: readonly MotionGroup[], i: number, role: MotionRole): { motion: MotionGroup[]; spec: Partial<RobotSpec> | null } {
  const ramp = role === 'ramp' && groups[i].role !== role ? rampIntakePatch(game, spec) : null;
  return { motion: kindRows(groups, i, role, rampFromOf(spec, ramp)), spec: ramp };
}
/** the rows with row `i` a `role` (`changeKind`), `from` the intake a ramp replaced */
export function kindRows(groups: readonly MotionGroup[], i: number, role: MotionRole, from?: MotionGroup['rampFrom'] | null): MotionGroup[] {
  const g = groups[i];
  if (g.role === role) return [...groups];
  const patch: Record<string, unknown> = { role };
  for (const k of Object.keys(g)) if (k !== 'role' && k !== 'bodies' && k !== 'found' && k !== 'edited' && k !== 'foundAs' && !applies(k, role, g.role)) patch[k] = undefined;
  const joint = JOINT_ROLES.includes(role);
  if (joint && g.axisBody !== undefined) patch.axis = 'part';
  else if (!joint && g.axis !== undefined) {
    patch.axis = undefined;
    if (g.axis !== 'part') patch.axisBody = undefined;
  }
  if (from) patch.rampFrom = from;
  return groups.map((o, j) => (j === i ? canonRow(editRow(o, patch as Partial<MotionGroup>)) : o));
}

/**
 * THE INTAKE BACK: when the rows no longer hold a hand-made ramp (`rampFrom`: reset, cleared, removed or changed to
 * another kind) and `before` did, the patch that puts back the intake the first such row replaced. Null when no
 * such row went, a ramp row is left, or the intake is no longer the one that row set (the player changed it on
 * Mechanisms since: theirs stays). `chosen`: the build's own intake (`chosenIntake`), what goes back whichever
 * ramp row was the first.
 */
export function rampBack(spec: RobotSpec, before: readonly MotionGroup[], after: readonly MotionGroup[], chosen?: Intake): Partial<RobotSpec> | null {
  if (chosen && spec.bbMech) {
    const back = bbIntakeKindOf(spec) === 'ramp' && chosen.kind !== 'ramp' && before.some((g) => g.role === 'ramp') && !after.some((g) => g.role === 'ramp');
    return back ? { bbMech: { ...spec.bbMech, intake: chosen } } : null;
  }
  const was = before.find((g) => g.rampFrom)?.rampFrom;
  // any ramp row left (hand-made or found, with or without the memory) keeps the ramp intake
  if (!was || after.some((g) => g.role === 'ramp')) return null;
  if (!spec.bbMech || JSON.stringify(spec.bbMech.intake) !== JSON.stringify(was.set) || !was.intake) return null;
  return { bbMech: { ...spec.bbMech, intake: was.intake as NonNullable<RobotSpec['bbMech']>['intake'] } };
}

/**
 * A HAND-MADE RAMP RESTORED (row `i`, with `rampFrom`): its Remove gave the intake back, so it makes the intake a ramp
 * again in the same step (`rampIntakePatch`) and remembers the intake it replaces now. Nothing when the intake is a
 * ramp already, or the row is no such ramp.
 */
export function rampOnRestore(game: GameId, spec: RobotSpec, groups: readonly MotionGroup[], i: number): { motion: MotionGroup[]; spec: Partial<RobotSpec> | null } {
  const g = groups[i];
  if (!g || g.role !== 'ramp' || !g.rampFrom) return { motion: [...groups], spec: null };
  const patch = rampIntakePatch(game, spec);
  const from = rampFromOf(spec, patch);
  if (!patch || !from) return { motion: [...groups], spec: null };
  return { motion: groups.map((o, j) => (j === i ? canonRow({ ...o, rampFrom: from }) : o)), spec: patch };
}

// ---- the intake as the build chose it --------------------------------------------------------------

type Intake = NonNullable<NonNullable<RobotSpec['bbMech']>['intake']>;
type Built = { spec: RobotSpec; setup: { motion?: readonly MotionGroup[]; foundMotion?: FoundMotion } };

/**
 * ⚠️ **A RAMP MADE ON THE MOVING PARTS STEP IS AN EDIT, NOT A BUILD CHOICE** (I1, 2026-12-25). Add, a kind change and
 * Restore write a ramp intake into the spec, which is also the Mechanisms step's field, so a search that read the spec
 * searched for that ramp and stored it as found, and Clear edits put the ramp back. The intake chosen outside this step
 * is kept beside the list as found (`FoundMotion.intake`: the model's read, else the Mechanisms pick, `pickedIntake`),
 * and it is what the key, the search and the list read (`chosenSpec`), and what Clear and the last ramp's Remove put
 * back. With no list as found: the one the live ramp row remembers (`rampFrom`).
 */
export function chosenIntake(d: Built): Intake | undefined {
  const now = d.spec.bbMech?.intake;
  if (now?.kind !== 'ramp') return now;
  const kept = d.setup.foundMotion?.intake;
  if (kept) return kept.kind === 'ramp' ? now : kept;
  const row = d.setup.motion?.find((g) => g.rampFrom && J(g.rampFrom.set) === J(now));
  return (row?.rampFrom?.intake as Intake | null | undefined) ?? now;
}

/** the spec as the steps before Moving parts chose it (`chosenIntake`) */
export function chosenSpec(d: Built): RobotSpec {
  const intake = chosenIntake(d);
  return !d.spec.bbMech || intake === d.spec.bbMech.intake ? d.spec : { ...d.spec, bbMech: { ...d.spec.bbMech, intake } };
}

/** the intake a Mechanisms edit chooses, going to `spec`: its own, or, over a ramp made on the Moving parts step and
 *  left a ramp, the kind chosen before with the fields the edit changed (the feed, the sorter) */
export function pickedIntake(d: Built, spec: RobotSpec): Intake | undefined {
  const to = spec.bbMech?.intake;
  const now = d.spec.bbMech?.intake;
  const chosen = chosenIntake(d);
  if (!to || !now || !chosen || chosen.kind === now.kind || to.kind !== now.kind) return to;
  const { kind: _kind, rampEdge: _edge, ...rest } = to;
  void _kind;
  void _edge;
  const out = { ...chosen } as Intake & Record<string, unknown>;
  for (const [k, v] of Object.entries(rest)) if (v !== now[k as keyof Intake]) out[k] = v;
  return out;
}

// ---- the axle, pin or rail ------------------------------------------------------------------------

/** what a row turns or slides on, by kind: an axle, a turret's pivot, a hinge's pin, or a joint's own choice */
export type AxleKind = 'axle' | 'pivot' | 'hinge' | 'joint';
export function axleKind(role: MotionRole): AxleKind {
  if (JOINT_ROLES.includes(role)) return 'joint';
  if (HINGE_ROLES.includes(role)) return 'hinge';
  if (role === 'turret') return 'pivot';
  return SPIN_KINDS.includes(role) ? 'axle' : 'joint';
}

/** the patch a picked part makes: a joint turns about (or slides along) that part (`axis: 'part'`); any other kind
 *  takes it as its axle, pivot or hinge pin (`axisBody`, read by `deriveMotion` and `planFolds`) */
export function axlePatch(role: MotionRole, body: number): Partial<MotionGroup> {
  return JOINT_ROLES.includes(role) ? { axis: 'part', axisBody: body, axisLine: undefined } : { axisBody: body, axisLine: undefined };
}

/** the patch that puts the found axle back: no picked part or line (a joint: its own default direction too) */
export function foundAxlePatch(role: MotionRole): Partial<MotionGroup> {
  return JOINT_ROLES.includes(role) ? { axis: undefined, axisBody: undefined, axisLine: undefined } : { axisBody: undefined, axisLine: undefined };
}

/** the kinds an axle through two parts applies to (`MotionGroup.axisLine`): what spins, swings or slides */
export function lineAxle(role: MotionRole): boolean {
  return SPIN_KINDS.includes(role) || JOINT_ROLES.includes(role);
}

/** the patch two picked parts make: the axle runs through their centres (`axisLine`); the same part twice, none */
export function linePatch(role: MotionRole, a: number, b: number): Partial<MotionGroup> | null {
  if (a === b || !lineAxle(role)) return null;
  return JOINT_ROLES.includes(role) ? { axis: 'part', axisBody: undefined, axisLine: [a, b] } : { axisBody: undefined, axisLine: [a, b] };
}

/** the name typed for a row, stored as typed less control and direction-override characters (`cleanRowName`),
 *  capped at `ROW_NAME_MAX`; blank: none (the generated one) */
export function rowName(typed: string): string | undefined {
  return cleanRowName(typed);
}

/** Flip means something to it: it turns (a wheel, roller, flywheel, spinning part, turret), swings, slides, or folds */
export function flips(role: MotionRole): boolean {
  return SPIN_KINDS.includes(role) || role === 'turret' || JOINT_ROLES.includes(role) || HINGE_ROLES.includes(role);
}

// ---- Isolate ----------------------------------------------------------------------------------------

/**
 * WHAT ISOLATE HIDES: every body of the model but row `i`'s, and, `carrier`, the rows it rides on (however far
 * down). View state only, like Hide parts.
 */
export function isolateHidden(all: readonly number[], groups: readonly MotionGroup[], i: number, carrier: boolean): number[] {
  const keep = new Set(groups[i]?.bodies ?? []);
  if (carrier) for (let at = groups[i]?.rideOn, n = 0; at !== undefined && groups[at] && n <= groups.length; at = groups[at].rideOn, n++) for (const b of groups[at].bodies) keep.add(b);
  return all.filter((b) => !keep.has(b));
}

// ---- Clear ------------------------------------------------------------------------------------------

/** Clear has something to do: a row added, a row edited, a row removed, or parts set still */
export function anyEdits(s: { motion?: readonly MotionGroup[]; removedRows?: readonly RemovedRow[]; notMoving?: readonly number[] }): boolean {
  return !!s.removedRows?.length || !!s.notMoving?.length || (s.motion ?? []).some((g) => rowTag(g) !== 'found');
}

/**
 * THE ROWS OF A ROBOT WITH NO LIST AS FOUND, AS ONE SAVED BEFORE THE LIST EXISTED HAS THEM: every found part was found in
 * one row, and a row the player made is theirs. With the list, a row made of all a found row's parts is tagged as that
 * row, and so is the one emptied; the list gone, both said they were found with the parts, and Clear left the emptied one
 * (2026-12-25). The first of them keeps the parts (a row the player adds is put last), a removed one before a row made of its parts;
 * any other is the player's, or, by the list being let go (`F`), the row found that no row says it was. A removed row
 * that is a live one again is let go, and so is a link the player made to a removed row.
 */
export function withoutList(motion: MotionGroup[], removed: readonly RemovedRow[] = [], F: readonly MotionGroup[] = []): { motion: MotionGroup[]; removedRows?: RemovedRow[] } {
  const by = new Set<number>();
  const own = new Set<number>();
  const twice = new Set<RemovedRow>();
  const claim = (g: MotionGroup): boolean => {
    const parts = foundParts(g);
    if (parts.some((b) => by.has(b))) return false;
    parts.forEach((b) => by.add(b));
    return true;
  };
  const from = motion.map((_, i) => i).filter((i) => fromSearch(motion[i]));
  const has = (i: number): boolean => Array.isArray(motion[i].foundAs?.bodies);
  const taken = new Set(removed.flatMap((r) => foundParts(r.row)));
  const late = (i: number): boolean => !has(i) && motion[i].bodies.some((b) => taken.has(b));
  for (const i of from) if (!late(i) && !claim(motion[i])) own.add(i);
  for (const r of removed) if (!claim(r.row)) twice.add(r);
  for (const i of from) if (late(i) && !claim(motion[i])) own.add(i);
  if (!own.size && !F.length) return { motion, ...(removed.length > twice.size ? { removedRows: removed.filter((r) => !twice.has(r)) } : {}) };
  // each row as found and the live row that is it: by its parts, and an emptied one by its kind
  const isF = new Map<number, number>();
  for (const i of from) {
    const k = own.has(i) ? -1 : F.findIndex((f) => f.bodies.length > 0 && String(f.bodies) === String(foundParts(motion[i])));
    if (k >= 0) isF.set(i, k);
  }
  for (const i of own) {
    const k = F.findIndex((f, n) => f.role === motion[i].role && f.bodies.length > 0 && !f.bodies.some((b) => by.has(b)) && ![...isF.values()].includes(n));
    if (k >= 0) isF.set(i, k);
  }
  const rowOf = new Map([...isF].map(([i, k]) => [k, i]));
  // a removed row with its links as found; `linked` adds the found ones a live row has to it
  const foundAt = (bodies: readonly number[]): number => F.findIndex((f) => f.bodies.some((b) => bodies.includes(b)));
  type In = NonNullable<RemovedRow['inbound']>[number];
  const gone = removed
    .filter((r) => !twice.has(r))
    .map((r0) => {
      const k = foundAt(foundParts(r0.row));
      const r = { ...r0 };
      const was = F[k];
      if (was) {
        const f = was.follows && { bodies: [...F[was.follows.group].bodies], ratio: was.follows.ratio };
        const on = was.rideOn === undefined ? undefined : [...F[was.rideOn].bodies];
        if (r.foundFollows !== undefined) r.foundFollows = f ?? null;
        else if (f) r.follows = f;
        if (r.foundRideOn !== undefined) r.foundRideOn = on ?? null;
        else if (on) r.rideOn = on;
      }
      const wasFound = (e: In): boolean => {
        const f = F[foundAt(e.bodies)];
        return !f || (e.link === 'follows' ? f.follows?.group === k && f.follows.ratio === e.ratio : f.rideOn === k);
      };
      return { r, k, inbound: k < 0 ? [...(r.inbound ?? [])] : (r.inbound ?? []).filter(wasFound) };
    });
  // a link as found is to the live row that is the found one, never to the row its parts were moved into; with no list, a
  // link to a row that is now the player's is taken to the row its parts were found in
  const foundIn = (at: number): number => (own.has(at) ? (from.find((k) => !own.has(k) && foundParts(motion[k]).some((b) => foundParts(motion[at]).includes(b))) ?? at) : at);
  const linked = (g: MotionGroup, i: number, fa: Record<string, unknown>): MotionGroup => {
    const as = { ...fa };
    const f = F[isF.get(i) ?? -1];
    const put = (key: 'follows' | 'rideOn', now: unknown, was: unknown): void => {
      if (JSON.stringify(now ?? null) === JSON.stringify(was)) delete as[key];
      else as[key] = was;
    };
    /** the found link to row `k` of the list: its live row, or noted in the removed row it is */
    const one = (key: 'follows' | 'rideOn', now: unknown, k: number, make: (at: number) => unknown, ratio?: number): void => {
      const at = f ? rowOf.get(k) : foundIn(k);
      if (at !== undefined) return put(key, now, make(at));
      const to = gone.find((x) => x.k === k);
      if (!to) return;
      const bodies = foundParts(g);
      if (!to.inbound.some((e) => e.link === key && String(e.bodies) === String(bodies))) to.inbound.push({ bodies: [...bodies], link: key, ...(ratio !== undefined ? { ratio } : {}) });
      put(key, now, null);
    };
    const w = (f ? (f.follows ?? null) : 'follows' in fa ? fa.follows : g.follows) as MotionGroup['follows'] | null;
    if (w) one('follows', g.follows, w.group, (at) => ({ ...w, group: at }), w.ratio);
    else if (w === null) put('follows', g.follows, null);
    const r = (f ? (f.rideOn ?? null) : 'rideOn' in fa ? fa.rideOn : g.rideOn) as number | null | undefined;
    if (typeof r === 'number') one('rideOn', g.rideOn, r, (at) => at);
    else if (r === null) put('rideOn', g.rideOn, null);
    const { found: _f, edited: _e, foundAs: _a, ...row } = g;
    return canonRow(Object.keys(as).length ? { ...row, edited: true, foundAs: sortFoundAs(as) } : g.edited && !g.foundAs ? g : { ...row, found: true });
  };
  const rows = motion.map((g, i) => {
    if (!fromSearch(g)) return g;
    if (!own.has(i)) return linked(g, i, { ...g.foundAs });
    const k = isF.get(i);
    if (k !== undefined) return linked(g, i, diffOf(g, F[k]));
    const { found: _f, edited: _e, foundAs: _a, ...row } = g;
    return canonRow(row);
  });
  const rest = gone.map(({ r, inbound }) => {
    const { inbound: _in, ...row } = r;
    return inbound.length ? { ...row, inbound } : row;
  });
  return { motion: rows, ...(rest.length ? { removedRows: rest } : {}) };
}

/**
 * CLEAR: back to what the last search found. Every row the player added goes first and every edited row is reset
 * (so a part either took from another row is back where it was found), then every removed found row goes back to
 * its place, linked to rows as found, and is reset if it came back changed; no parts set still. The caller applies it as ONE edit (with `rampBack`), so one Undo brings every edit back.
 */
export function clearEdits(s: { motion?: readonly MotionGroup[]; removedRows?: readonly RemovedRow[]; notMoving?: readonly number[] }): MotionTrust {
  let motion = [...(s.motion ?? [])];
  let removed = [...(s.removedRows ?? [])];
  for (let i = motion.length - 1; i >= 0; i--) {
    if (fromSearch(motion[i])) continue;
    const r = removeRow(motion, i, removed)!;
    motion = r.motion;
    removed = r.removedRows ?? [];
  }
  const resetAll = (): void => {
    for (let i = 0; i < motion.length; i++) if (canReset(motion[i])) motion = resetMotion(motion, i).motion;
  };
  resetAll();
  while (removed.length) {
    const r = restoreRow(motion, removed, removed.length - 1);
    motion = r.motion;
    removed = r.removedRows ?? [];
  }
  resetAll();
  return { motion: canonRows(motion), removedRows: undefined, notMoving: undefined };
}

// ---- the guarantee: the list as found, and one normalising pass ---------------------------------------------------

/** the moving-part fields of a setup that every edit reads and writes, the list as found included */
export interface Trust {
  motion: MotionGroup[];
  removedRows?: RemovedRow[];
  notMoving?: number[];
  foundMotion?: FoundMotion;
  /** the hood that tilts with the shot (`ImportSetup.hood`): its parts are a turret's (2026-12-21) */
  hood?: HoodSetup;
  /** device only, what a Detail change keeps (`ui/detailCarry.ts`): the still list's, and what is parked whole */
  stillWas?: CarryWas<number[]>;
  parkedRows?: CarryFrom<RemovedRow>[];
  parkedHood?: CarryFrom<HoodSetup>;
  hoodOut?: true;
  detailHome?: DetailNote;
}

/** the fields of `s` an edit works on (`Trust`) */
export const trustOf = (s: { motion?: MotionGroup[]; removedRows?: RemovedRow[]; notMoving?: number[]; foundMotion?: FoundMotion; hood?: HoodSetup; stillWas?: CarryWas<number[]>; parkedRows?: CarryFrom<RemovedRow>[]; parkedHood?: CarryFrom<HoodSetup>; hoodOut?: true; detailHome?: DetailNote }): Trust => ({
  motion: s.motion ?? [],
  ...(s.removedRows ? { removedRows: s.removedRows } : {}),
  ...(s.notMoving ? { notMoving: s.notMoving } : {}),
  ...(s.foundMotion ? { foundMotion: s.foundMotion } : {}),
  ...(s.hood ? { hood: s.hood } : {}),
  ...(s.stillWas ? { stillWas: s.stillWas } : {}),
  ...(s.parkedRows ? { parkedRows: s.parkedRows } : {}),
  ...(s.parkedHood ? { parkedHood: s.parkedHood } : {}),
  ...(s.hoodOut ? { hoodOut: s.hoodOut } : {}),
  ...(s.detailHome ? { detailHome: s.detailHome } : {}),
});

/** the `Trust` fields, for writing a result back onto a setup */
export const TRUST_KEYS = ['removedRows', 'notMoving', 'foundMotion', 'hood', 'stillWas', 'parkedRows', 'parkedHood', 'hoodOut', 'detailHome'] as const;

// ---- the hood ---------------------------------------------------------------------------------------

/**
 * A hood tilts on a turret: with no turret row with parts, no hood. Its parts are left as they are: the hood a search
 * finds holds parts no turret row does (measured on an imported robot), so keeping them to the turrets' cut the found
 * hood down on its first edit.
 */
export function tidyHood(hood: HoodSetup | undefined, motion: readonly MotionGroup[]): HoodSetup | undefined {
  if (!hood) return undefined;
  return motion.some((g) => g.role === 'turret' && g.bodies.length) ? hood : undefined;
}

/** the hood changed by the player: no longer the found one (`found` goes), so a search keeps it */
export function editHood(hood: HoodSetup, patch: Partial<HoodSetup>): HoodSetup {
  const out = { ...hood, ...patch } as HoodSetup & Record<string, unknown>;
  for (const k of Object.keys(out)) if (out[k] === undefined) delete out[k];
  delete out.found;
  return out;
}

/** parts clicked into or out of the hood: a turret's, or one no other moving part holds; never the last one out */
export function pickHood(hood: HoodSetup, motion: readonly MotionGroup[], take: readonly number[], leaving: boolean): HoodSetup {
  const other = new Set(motion.filter((g) => g.role !== 'turret').flatMap((g) => g.bodies));
  const set = new Set(hood.bodies);
  for (const b of take) {
    if (leaving) set.delete(b);
    else if (!other.has(b)) set.add(b);
  }
  if (!set.size) return hood;
  return editHood(hood, { bodies: [...set].sort((a, b) => a - b) });
}

/** the hood a search lands with: the player's, when they changed it and it still has a turret's parts, else what
 *  the search found */
export function landHood(current: HoodSetup | undefined, found: HoodSetup | undefined, motion: readonly MotionGroup[]): HoodSetup | undefined {
  if (current && !current.found) return tidyHood(current, motion) ?? found;
  return found;
}

const HOOD_KEYS = ['pin', 'fileDeg', 'sign', 'lo', 'hi', 'gears'] as const;
/** what the player changed of the found hood `f` (none: nothing is known of one, and the hood is theirs whole) */
export function hoodChanges(h: HoodSetup, f: HoodSetup | undefined): RowChanges {
  const m = h.was?.mine;
  const from = (m?.row as HoodSetup | undefined) ?? f;
  const fields = new Set<string>(m?.fields ?? []);
  const add = new Set<number>(m?.add ?? []);
  const take = new Set<number>(m?.take ?? []);
  if (from) {
    for (const k of HOOD_KEYS) if (J(h[k]) !== J(from[k])) fields.add(k);
    for (const b of h.bodies) if (!from.bodies.includes(b) && !take.delete(b)) add.add(b);
    for (const b of from.bodies) if (!h.bodies.includes(b) && !add.delete(b)) take.add(b);
  }
  return { fields, add, take, moved: new Set(), ...((m ? m.role : f) ? { role: 'turret' as const } : {}) };
}
/** the found hood with the player's changes, as a row is (`onFound`); theirs whole where none is found */
function onFoundHood(f: HoodSetup | undefined, h: HoodSetup): HoodSetup {
  const c = hoodChanges(h, undefined);
  if (!f || !c.role) return h;
  const bodies = sorted([...f.bodies.filter((b) => !c.take.has(b)), ...c.add]);
  if (!bodies.length) return h;
  const out = { ...h, bodies } as HoodSetup & Record<string, unknown>;
  const src = f as unknown as Record<string, unknown>;
  for (const k of HOOD_KEYS) if (!c.fields.has(k)) (out as Record<string, unknown>)[k] = src[k];
  if (out.gears === undefined) delete out.gears;
  if (h.was) {
    const { was: _was, ...row } = out;
    out.was = { ...h.was, mine: { fields: [...c.fields], add: sorted(c.add), take: sorted(c.take), role: c.role, row } };
  }
  return out;
}

/** Reset on the hood: the one the search found (`FoundMotion.hood`); null when there is none to go back to */
export function resetHood(t: Trust): HoodSetup | null {
  return t.foundMotion?.hood ? { ...t.foundMotion.hood } : null;
}

/** the hood differs from the one found (`found` gone): what Reset shows on */
export const hoodEdited = (hood: HoodSetup | undefined): boolean => !!hood && !hood.found;

// ---- tags, worked out ----------------------------------------------------------------------------

/** the fields a row is compared on: every row field but how it came to be, its turn, and its links (compared by
 *  the rows they name, `tagRows`) */
const SIG_KEYS = (MOTION_ROW_KEYS as readonly string[]).filter((k) => !['found', 'edited', 'foundAs', 'rampFrom', 'aimDeg', 'follows', 'rideOn'].includes(k));
/**
 * ONE CANONICAL FORM, for both sides of every comparison (K3): a default is the same as absent (`false`, a hinge the
 * file shows deployed), and a hinge's angle counts only in the pose that reads it (`foldDeg` deployed, `deployDeg`
 * folded).
 */
function sigVal(k: string, g: MotionGroup): unknown {
  const v = (g as unknown as Record<string, unknown>)[k];
  if (v === undefined || v === null || v === false) return null;
  if (k === 'bodies') return [...(v as number[])].sort((x, y) => x - y);
  if (k === 'filePose') return v === 'deployed' ? null : v;
  if (k === 'foldDeg') return g.filePose === 'folded' ? null : v;
  if (k === 'deployDeg') return g.filePose === 'folded' ? v : null;
  return v;
}
/** a part list as one string, in order; kept by the list itself (thousands of parts, compared after every edit) */
const partsSig = (l: readonly number[]): string => {
  let s = partsSigs.get(l);
  if (s === undefined) partsSigs.set(l, (s = [...l].sort((x, y) => x - y).join()));
  return s;
};
const partsSigs = new WeakMap<readonly number[], string>();
const sigOf = (g: MotionGroup): string => J(SIG_KEYS.map((k) => (k === 'bodies' ? partsSig(g.bodies) : sigVal(k, g))));
/** the found row's value of every field `g` differs from it in (`foundAs`), its links aside */
function diffOf(g: MotionGroup, f: MotionGroup): Record<string, unknown> {
  const fa: Record<string, unknown> = {};
  for (const k of SIG_KEYS) if (k === 'bodies' ? partsSig(g.bodies) !== partsSig(f.bodies) : J(sigVal(k, g)) !== J(sigVal(k, f))) fa[k] = (f as unknown as Record<string, unknown>)[k] ?? null;
  return sortFoundAs(fa);
}

/**
 * THE LIST AS FOUND IN THE POSE THE STORED MESH IS IN (K3). A robot is saved with its deployed hinges folded in the
 * mesh and in its rows (`motionAsStored`); its list as found named the file's pose, so once reopened an untouched hinge
 * differed from its found row, and Reset folded the folded mesh again. A live hinge that is folded with no edit of its
 * own saying so was folded by the save, so its found row takes that pose too. Part of the one pass (`tidyEdits`), so it
 * holds for a robot saved by any build.
 */
function posedFound(motion: readonly MotionGroup[], fm: FoundMotion): FoundMotion {
  let F = fm.motion;
  for (const g of motion) {
    if (!HINGE_ROLES.includes(g.role) || g.filePose !== 'folded' || !fromSearch(g) || 'filePose' in (g.foundAs ?? {})) continue;
    const k = foundRowOf(g, F, new Set());
    if (k < 0 || F[k].filePose === 'folded') continue;
    const { foldDeg: _fold, ...f } = F[k];
    F = F.map((o, j) => (j === k ? canonRow({ ...f, filePose: 'folded', ...(g.deployDeg !== undefined ? { deployDeg: g.deployDeg } : {}) } as MotionGroup) : o));
  }
  return F === fm.motion ? fm : { ...fm, motion: F };
}

/** the found row `g` came from: the one Reset gives (its `foundAs` put back), else the same kind holding most of
 *  its found parts (`foundRowOf`); -1 for a row the player made */
function descentOf(g: MotionGroup, F: readonly MotionGroup[], fsig: readonly string[]): number {
  if (g.foundAs) {
    const r = { ...g } as MotionGroup & Record<string, unknown>;
    for (const [k, v] of Object.entries(g.foundAs)) {
      if (k === 'follows' || k === 'rideOn') continue;
      if (v === null) delete r[k];
      else r[k] = v;
    }
    const k = fsig.indexOf(sigOf(r));
    if (k >= 0) return k;
  }
  // a row the player made stays theirs wherever it is carried (`CarryMine` with no kind)
  if (!fromSearch(g) && (!g.was || (g.was.mine && !g.was.mine.role))) return -1;
  // by the parts it was found with, else by the parts it holds: a row tagged the player's has no `foundAs`, so the
  // second way is the one the next pass takes, and the pass gives the same tags twice
  const k = foundRowOf(g, F, new Set());
  if (k >= 0 || !g.foundAs) return k;
  const { foundAs: _fa, ...now } = g;
  return foundRowOf(now as MotionGroup, F, new Set());
}

/** a thing's parts changed since it came: they start from here from now on, not from where the ones it came with were
 *  named. Asked before `mine` is written again: after it nothing says they changed, and the next Detail change put the
 *  old ones back (2026-12-25) */
export const partsMoved = (w: CarryWas | undefined, now: readonly number[]): boolean => {
  const came = (w?.mine?.row as { bodies?: number[] } | undefined)?.bodies;
  return !!came && partsSig(came) !== partsSig(now);
};

/** what waits with a row is parts it was found with and nothing else */
const onlyFound = (refs: unknown): boolean => {
  const r = refs as { bodies?: number[]; fBodies?: number[] } & Record<string, unknown>;
  return ['axisBody', 'axisLine', 'follows', 'rideOn'].every((k) => r[k] === undefined) && (r.bodies ?? []).every((b) => r.fBodies?.includes(b));
};

/** nothing of another Detail is on `g`: it came from none, is the search's there too, or no part of it waits for another
 *  Detail and it is what the player chose here (they changed it here since), or was theirs only by what its links named */
const settled = (g: MotionGroup): boolean => {
  const w = g.was;
  if (!w || w.search) return true;
  // the parts it was found with that this Detail does not have are not here in its found row either
  if (w.parked?.some((p) => !onlyFound(p.refs))) return false;
  // while a list lands its links are not set yet, so no row is a found one yet, one changed at home (`own`) included
  if (w.back) return false;
  if (w.own) return true;
  const m = w.mine;
  return (w.seen !== undefined && w.seen !== seenOf(g)) || (!!m && !m.add.length && !m.take.length && m.fields.length > 0 && m.fields.every((k) => (LINKS as readonly string[]).includes(k)));
};

/**
 * TAGS ARE WORKED OUT, NEVER CARRIED (Phase 4, N8(e)): a row is `found` only when it is, field for field (links by
 * the rows they name), a row of the list as found and holds nothing of another Detail (`settled`); otherwise `edited`
 * when it came from a found row (`descentOf`), with that row's values of every field that differs in `foundAs` (so
 * Reset gives it exactly), else the player's own. An empty row is never found. Its turn (`aimDeg`) stays.
 */
export function tagRows(motion: readonly MotionGroup[], F: readonly MotionGroup[]): MotionGroup[] {
  const fsig = F.map(sigOf);
  const claimed = new Set<number>();
  const eq = motion.map((g) => {
    if (!g.bodies.length || !settled(g)) return -1;
    const k = fsig.indexOf(sigOf(g));
    if (k < 0 || claimed.has(k)) return -1;
    claimed.add(k);
    return k;
  });
  const img = motion.map((g, i) => (eq[i] >= 0 ? eq[i] : descentOf(g, F, fsig)));
  const image = (i: number): number | undefined => (img[i] !== undefined && img[i] >= 0 ? img[i] : undefined);
  // the live row a found row is now: of those that are or came from it, the first holding one of its parts, else the first
  const inv = (k: number | undefined): number | undefined => {
    if (k === undefined) return undefined;
    let first: number | undefined;
    for (let i = 0; i < img.length; i++) {
      if (img[i] !== k) continue;
      if (motion[i].bodies.some((b) => F[k].bodies.includes(b))) return i;
      first ??= i;
    }
    return first;
  };
  // a link by the found row it names; a found link to a row that is not live (removed, emptied, or no longer there)
  // is no link, as it is after a Remove (its record keeps it)
  const gRide = (g: MotionGroup): unknown => (g.rideOn === undefined ? null : (image(g.rideOn) ?? 'x'));
  // live: a row is or came from it and holds one of its parts (a rider sits on parts: a row emptied holds none)
  const liveF = (k: number): boolean => {
    const i = inv(k);
    return i !== undefined && motion[i].bodies.some((b) => F[k].bodies.includes(b));
  };
  const fRide = (f: MotionGroup): number | null => (f.rideOn === undefined || !liveF(f.rideOn) ? null : f.rideOn);
  const gFollow = (g: MotionGroup): string => J(g.follows ? { ...g.follows, group: image(g.follows.group) ?? 'x' } : null);
  const fFollow = (f: MotionGroup): string => J(f.follows && liveF(f.follows.group) ? f.follows : null);
  return motion.map((g, i) => {
    const out = { ...g } as MotionGroup & Record<string, unknown>;
    delete out.found;
    delete out.edited;
    delete out.foundAs;
    const k = img[i];
    // found: the found row itself, byte for byte, with where its links point here (and a turret's turn)
    if (eq[i] >= 0 && gRide(g) === fRide(F[eq[i]]) && gFollow(g) === fFollow(F[eq[i]])) {
      const f = sameNo(g, { ...F[eq[i]], found: true } as MotionGroup);
      delete f.follows;
      delete f.rideOn;
      // a found link names the row its found row is now: the one holding its parts, when another came from it too
      const [a, b] = [g.follows && inv(image(g.follows.group)), g.rideOn === undefined ? undefined : inv(image(g.rideOn))];
      return canonRow({ ...f, ...(g.follows ? { follows: { ...g.follows, group: a ?? g.follows.group } } : {}), ...(g.rideOn !== undefined ? { rideOn: b ?? g.rideOn } : {}), ...(g.aimDeg !== undefined ? { aimDeg: g.aimDeg } : {}) });
    }
    if (k < 0) return canonRow(out as MotionGroup);
    const fl = F[k];
    const fa = diffOf(out as MotionGroup, fl);
    if (gRide(g) !== fRide(fl)) {
      const j = fRide(fl) === null ? undefined : inv(fl.rideOn);
      fa.rideOn = j === undefined || j === i ? null : j;
    } else if (g.rideOn !== undefined) {
      // still the found link: it names the row its found row is now here too, not one the player emptied
      const j = inv(image(g.rideOn));
      if (j !== undefined && j !== i) out.rideOn = j;
    }
    if (gFollow(g) !== fFollow(fl)) {
      const j = fl.follows ? inv(fl.follows.group) : undefined;
      fa.follows = fl.follows && j !== undefined && j !== i ? { ...fl.follows, group: j } : null;
    } else if (g.follows) {
      const j = inv(image(g.follows.group));
      if (j !== undefined && j !== i) out.follows = { ...g.follows, group: j };
    }
    return canonRow({ ...out, edited: true, foundAs: sortFoundAs(fa) } as MotionGroup);
  });
}

/**
 * THE NORMALISING PASS, run at the end of every edit (`edits` below): whatever an edit did, after it
 * - every body of the list as found (`foundMotion`; without one, every body a row or a removed row was found with)
 *   is in a live row, a removed row or the still list: one in none goes back to the live row it was found in, else
 *   it is set still;
 * - no body is in two live rows (it stays in the row it was found in, else the first);
 * - no link names a row that is not there, and no removed row keeps an empty link (the share reader refuses one).
 * Idempotent: a second run changes nothing.
 */
export function tidyEdits<T extends Trust>(t: T): T {
  let motion = [...t.motion];
  // one live row per body
  const holders = new Map<number, number[]>();
  const first = new Map<number, number>();
  const twice = new Set<number>();
  motion.forEach((g, j) => {
    for (const b of g.bodies) {
      const i = first.get(b);
      if (i === undefined) first.set(b, j);
      else if (i === j) twice.add(j);
      else if (!holders.get(b)?.includes(j)) holders.set(b, [...(holders.get(b) ?? [i]), j]);
    }
  });
  const drop = new Map<number, Set<number>>();
  for (const [b, js] of holders) {
    const keep = js.find((j) => fromSearch(motion[j]) && foundParts(motion[j]).includes(b)) ?? js[0];
    for (const j of js) if (j !== keep) drop.set(j, new Set([...(drop.get(j) ?? []), b]));
  }
  motion = motion.map((g, j) => {
    const d = drop.get(j);
    if (!d && !twice.has(j)) return g;
    return canonRow(editRow(g, { bodies: [...new Set(g.bodies)].filter((b) => !d?.has(b)) }));
  });
  // every body found is somewhere
  const recs = t.removedRows ?? [];
  const universe = t.foundMotion ? t.foundMotion.motion.flatMap((g) => g.bodies) : [...motion, ...recs.map((r) => r.row)].flatMap((g) => (fromSearch(g) ? foundParts(g) : []));
  const live = first;
  const kept = new Set(recs.flatMap((r) => r.row.bodies));
  const still = [...(t.notMoving ?? [])];
  const isStill = new Set(still);
  for (const b of universe) {
    if (live.has(b) || kept.has(b) || isStill.has(b)) continue;
    const j = motion.findIndex((g) => fromSearch(g) && foundParts(g).includes(b));
    if (j >= 0) {
      motion[j] = canonRow(editRow(motion[j], { bodies: [...motion[j].bodies, b].sort((x, y) => x - y) }));
      live.set(b, j);
    } else {
      still.push(b);
      isStill.add(b);
    }
  }
  // a part a live row holds is never in the still list (N8(d))
  for (let k = still.length - 1; k >= 0; k--) if (live.has(still[k])) still.splice(k, 1);
  // links name rows that are there
  const ok = (x: unknown, i: number): boolean => Number.isInteger(x) && (x as number) >= 0 && (x as number) < motion.length && x !== i;
  motion = motion.map((g, i) => {
    const wf = g.foundAs?.follows as { group?: unknown } | null | undefined;
    const bad = (g.follows && !ok(g.follows.group, i)) || (g.rideOn !== undefined && !ok(g.rideOn, i)) || (g.foundAs && typeof g.foundAs.rideOn === 'number' && !ok(g.foundAs.rideOn, i)) || (wf && !ok(wf.group, i));
    if (!bad) return g;
    const out: MotionGroup = { ...g };
    if (out.follows && !ok(out.follows.group, i)) delete out.follows;
    if (out.rideOn !== undefined && !ok(out.rideOn, i)) delete out.rideOn;
    if (out.foundAs) {
      const fa: Record<string, unknown> = { ...out.foundAs };
      if (typeof fa.rideOn === 'number' && !ok(fa.rideOn, i)) fa.rideOn = null;
      const f = fa.follows as { group?: unknown } | null | undefined;
      if (f && !ok(f.group, i)) fa.follows = null;
      out.foundAs = fa;
    }
    return canonRow(out);
  });
  const removedRows = cleanRecords(recs);
  // every row's tag worked out from the list as found (N8(e)): never carried
  const fm = t.foundMotion && posedFound(motion, t.foundMotion);
  if (fm) motion = tagRows(motion, fm.motion);
  // the found values are part of what says a carried row changed here (`settled`): one whose values this pass worked out
  // anew is asked again, else a row back as found was tagged edited until the next edit
  if (fm && motion.some((g) => g.edited && g.was)) motion = tagRows(motion, fm.motion);
  const next = { ...t, motion } as T;
  if (fm) next.foundMotion = fm;
  // the hood's parts are a turret's
  const hood = tidyHood(t.hood, motion);
  if (hood) next.hood = hood;
  else delete next.hood;
  // the player's hood replaces one parked at another Detail
  if (hood && !hood.found && next.parkedHood) delete next.parkedHood;
  // a hood is there: none is taken out
  if (hood && next.hoodOut) delete next.hoodOut;
  if (removedRows.length) next.removedRows = removedRows;
  else delete next.removedRows;
  const n = listOrNone(still);
  if (n) next.notMoving = n;
  else delete next.notMoving;
  return next;
}

// ---- what was changed away from a Detail (I3) -----------------------------------------------------------------------

/** a string as 106 bits and its length (two cyrb53 runs): a message holds the solids of a whole robot */
export function hashOf(s: string): string {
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

type Noted = DetailNote & AwayNote;
const noteOf = (t: Trust): Noted | undefined => (t.detailHome?.log ? (t.detailHome as Noted) : undefined);
const NOTE_KEYS = ['removedRows', 'notMoving', 'hood', 'stillWas', 'parkedRows', 'parkedHood', 'hoodOut'] as const;
/** the moving parts as they are, for `DetailNote.seen`: a change no step was written for leaves the note unused */
export const trustSeen = (t: Partial<Trust>): string => hashOf(J([t.motion ?? [], ...NOTE_KEYS.map((k) => t[k] ?? null), t.foundMotion?.ask?.key ?? null]));
/** how many rows, removed rows and parked rows the note's copy has: a number from there on is a row it does not have */
export const copied = (n: DetailNote): number => n.done?.copied ?? (n.setup.motion?.length ?? 0) + (n.setup.removedRows?.length ?? 0) + (n.setup.parkedRows?.length ?? 0);
const withoutNote = (t: Trust): Trust => {
  const { detailHome: _note, ...rest } = t;
  return rest;
};

/** a row's fields a step names (its parts are a pick) */
const STEP_FIELDS: readonly string[] = MOTION_ROW_KEYS.filter((k) => !['bodies', 'found', 'edited', 'foundAs'].includes(k));
/** row `g` for a `new` step: its fields and parts, nothing of where it came from; its links by number */
function plainRow(g: MotionGroup): MotionGroup {
  const out = { role: g.role, bodies: [...g.bodies] } as MotionGroup & Record<string, unknown>;
  for (const k of STEP_FIELDS) if (!LINK_KEYS.includes(k) && g[k as keyof MotionGroup] !== undefined) out[k] = g[k as keyof MotionGroup];
  return out;
}
const LINK_KEYS: readonly string[] = ['follows', 'rideOn'];

/** THE EDIT `t` -> `out` WRITTEN DOWN (`AwayStep`), when the setup has a copy of another Detail to give the changes to.
 *  `make` gives the steps and the rows' numbers after them; null: it cannot be written, and the note goes */
function logged(t: Trust, out: Trust, make: (n: Noted) => { steps: AwayStep[]; rows?: number[]; recs?: number[]; next?: number } | null): Trust {
  const n = noteOf(t);
  if (!n) return out;
  const seen = trustSeen(out);
  if (seen === n.seen) return { ...out, detailHome: t.detailHome };
  const whole = n.seen === trustSeen(t) && n.rows.length === t.motion.length && n.recs.length === (t.removedRows?.length ?? 0);
  const m = whole ? make(n) : null;
  const rows = m?.rows ?? n.rows;
  const recs = m?.recs ?? n.recs;
  if (!m || rows.length !== out.motion.length || recs.length !== (out.removedRows?.length ?? 0)) return withoutNote(out);
  const log = [...n.log];
  const known = (id: number): boolean => id < copied(n) || !!n.done?.named.includes(id) || log.some((s) => s.k === 'new' && s.id === id);
  // a row only this Detail has is described before the first step that names it
  const describe = (id: unknown): void => {
    if (typeof id !== 'number' || known(id)) return;
    const i = n.rows.indexOf(id);
    const row = i >= 0 ? t.motion[i] : t.removedRows?.[n.recs.indexOf(id)]?.row;
    if (row) log.push({ k: 'new', id, row: plainRow(row) });
  };
  for (const s of m.steps) {
    if ('id' in s && s.k !== 'new') describe(s.id);
    if (s.k === 'set') {
      describe((s.to.follows as { group?: number } | null | undefined)?.group);
      describe(s.to.rideOn);
    }
    log.push(s);
  }
  return { ...out, detailHome: { ...n, rows, recs, next: m.next ?? n.next, log, seen } };
}

/** the steps of a change of the rows by place (`edits.set`): fields, links, parts, and rows added at the end; null:
 *  rows went, which only Remove does */
function setSteps(n: Noted, before: readonly MotionGroup[], after: readonly MotionGroup[]): { steps: AwayStep[]; rows: number[]; next: number } | null {
  if (after.length < before.length) return null;
  const rows = [...n.rows];
  let next = n.next;
  const steps: AwayStep[] = [];
  for (let i = before.length; i < after.length; i++) {
    steps.push({ k: 'new', id: next, row: plainRow(after[i]), mine: true });
    rows.push(next++);
  }
  after.forEach((g, i) => {
    const was = (before[i] ?? plainRow(g)) as MotionGroup & Record<string, unknown>;
    const to: Record<string, unknown> = {};
    for (const k of STEP_FIELDS) {
      const v = (g as unknown as Record<string, unknown>)[k];
      if (J(v ?? null) === J(was[k] ?? null)) continue;
      to[k] = v === undefined ? null : k === 'follows' ? { ...g.follows!, group: rows[g.follows!.group] } : k === 'rideOn' ? rows[g.rideOn!] : v;
    }
    if (Object.keys(to).length) steps.push({ k: 'set', id: rows[i], to });
    const take = was.bodies.filter((b) => !g.bodies.includes(b));
    const add = g.bodies.filter((b) => !was.bodies.includes(b));
    if (take.length) steps.push({ k: 'pick', id: rows[i], take, out: true, now: [...g.bodies] });
    if (add.length) steps.push({ k: 'pick', id: rows[i], take: add, now: [...g.bodies] });
  });
  return { steps, rows, next };
}

/** THE NUMBERS AFTER A SEARCH LANDED: each row of `t` in `pool` (one the search gave, or a removed row it gave back) to
 *  the row of `rows` that is it now, by its parts (`pairFound`) */
export function pairNos(pool: readonly { no: number; role: MotionRole; parts: readonly number[] }[], rows: readonly MotionGroup[]): Map<number, number> {
  const out = new Map<number, number>();
  pairFound(pool, rows).forEach((j, k) => j >= 0 && out.set(j, pool[k].no));
  return out;
}

/** a landing with every row and removed row numbered through it: those the player has keep their number, the search's
 *  own get it by their parts, and one that is new gets the next. `rows`: the rows a Find was asked with, first the ones
 *  kept (`keepEditedMotion`) */
export function landNumbered(t: Trust, nos: { rows: readonly number[]; recs: readonly number[]; next: number }, run: (t: Trust, tag: (rows: readonly MotionGroup[]) => MotionGroup[]) => Trust): { t: Trust; rows: number[]; recs: number[]; next: number; found: number[] } {
  const mark = <T extends object>(x: T, no: number): T => ({ ...x, [ROW_NO]: no });
  const mine = t.motion.map((_, i) => i).filter((i) => !t.motion[i].found);
  const tag = (rows: readonly MotionGroup[]): MotionGroup[] => rows.map((g, k) => (k < mine.length && !g.found ? mark(g, nos.rows[mine[k]]) : g));
  const got = run(
    { ...t, motion: t.motion.map((g, i) => (searched(g) ? g : mark(g, nos.rows[i]))), ...(t.removedRows ? { removedRows: t.removedRows.map((r, k) => mark(r, nos.recs[k])) } : {}) },
    tag,
  );
  const no = (x: object): number | undefined => (x as Numbered)[ROW_NO];
  const bare = <T extends object>(x: T): T => {
    if (no(x) === undefined) return x;
    const out = { ...x };
    delete (out as Numbered)[ROW_NO];
    return out;
  };
  const kept = new Set([...got.motion, ...(got.removedRows ?? [])].map(no));
  const pool = [
    ...t.motion.map((g, i) => ({ no: nos.rows[i], role: g.role, parts: g.bodies })),
    ...(t.removedRows ?? []).map((r, k) => ({ no: nos.recs[k], role: r.row.role, parts: r.row.bodies })),
  ].filter((p) => !kept.has(p.no));
  const open = got.motion.map((_, i) => i).filter((i) => no(got.motion[i]) === undefined);
  const paired = pairNos(pool, open.map((i) => got.motion[i]));
  const at = new Map([...paired].map(([k, id]) => [open[k], id]));
  let next = nos.next;
  const rows = got.motion.map((g, i) => no(g) ?? at.get(i) ?? next++);
  const recs = (got.removedRows ?? []).map((r) => no(r) ?? next++);
  return { t: { ...got, motion: got.motion.map(bare), ...(got.removedRows ? { removedRows: got.removedRows.map(bare) } : {}) }, rows, recs, next, found: open.map((i) => rows[i]) };
}

/** A LIST LANDING UNDER THE NOTE: a Detail change's own first list goes on with it; the same list again is a Find, a step
 *  like any other; another build's ends it (K1: the copy is of the list before) */
function landNoted(t: Trust, found: FoundMotion | undefined, how: 'rows' | 'list', run: (t: Trust, tag: (rows: readonly MotionGroup[]) => MotionGroup[]) => Trust): Trust {
  const n = noteOf(t);
  const ask = t.foundMotion?.ask;
  const first = !!ask?.carried;
  const again = !first && ask?.key !== undefined && ask.key === found?.ask?.key;
  if (!n || (!first && !again) || n.seen !== trustSeen(t)) return run(n ? withoutNote(t) : t, (rows) => [...rows]);
  const r = landNumbered(t, n, run);
  const steps: AwayStep[] = first ? [] : [{ k: 'find', ...(how === 'list' ? { list: true as const } : {}), rows: r.found.map((id) => ((g) => ({ id, role: g.role, parts: [...g.bodies] }))(r.t.motion[r.rows.indexOf(id)])) }];
  return { ...r.t, detailHome: { ...n, rows: r.rows, recs: r.recs, next: r.next, log: [...n.log, ...steps], seen: trustSeen(r.t) } };
}

/** the removed rows after a list landed, each with the links that list has to it: Restore gives them back, whichever way
 *  the list came (a launcher switch left them out where a Detail change did not, 2026-12-25) */
function foundLinks(motion: readonly MotionGroup[], removed: RemovedRow[] | undefined, F: readonly MotionGroup[]): RemovedRow[] | undefined {
  const same = (g: MotionGroup, f: MotionGroup): boolean => f.bodies.length > 0 && partsSig(foundParts(g)) === partsSig(f.bodies);
  return removed?.map((r) => {
    const k = r.row.found ? F.findIndex((f) => f.role === r.row.role && same(r.row, f)) : -1;
    if (k < 0) return r;
    const add: NonNullable<RemovedRow['inbound']> = [];
    F.forEach((f) => {
      if (f.follows?.group !== k && f.rideOn !== k) return;
      const g = motion.find((x) => fromSearch(x) && same(x, f));
      if (!g) return;
      const has = (link: 'follows' | 'rideOn'): boolean => (r.inbound ?? []).some((e) => e.link === link && e.bodies.some((b) => f.bodies.includes(b)));
      if (f.follows?.group === k && !g.follows && !has('follows')) add.push({ bodies: [...f.bodies], link: 'follows', ratio: f.follows.ratio });
      if (f.rideOn === k && g.rideOn === undefined && !has('rideOn')) add.push({ bodies: [...f.bodies], link: 'rideOn' });
    });
    return add.length ? { ...r, inbound: [...(r.inbound ?? []), ...add] } : r;
  });
}

/** a removed row with its changes on the row `f` it is found as in another list; its links stay as they are */
function recordOnto(g: MotionGroup, f: MotionGroup, c: RowChanges): MotionGroup {
  const row: MotionGroup = { ...onFound(f, g, c), ...(g.follows ? { follows: g.follows } : {}), ...(g.rideOn !== undefined ? { rideOn: g.rideOn } : {}) };
  const fa = Object.fromEntries(Object.entries(g.foundAs ?? {}).filter(([key]) => key === 'follows' || key === 'rideOn'));
  return canonRow({ ...row, ...(g.found ? { found: undefined } : {}), foundAs: sortFoundAs({ ...row.foundAs, ...fa }) });
}

/** a search's rows landing on the rows it was asked with (`edits.land`); `given`: the removed rows' matches, when known */
function landRows(t: Trust, rows: readonly MotionGroup[], found?: FoundMotion, hood?: HoodSetup, given?: ReadonlyMap<number, number>): Trust {
  const to = turretsOf(found?.ask);
  const l = landSearch(rows, given ? t.removedRows : forLauncher(t.removedRows, turretsOf(t.foundMotion?.ask), to), new Set(t.motion.flatMap((g) => g.bodies)), given, to);
  return tidyEdits({ ...t, motion: canonRows(l.motion), removedRows: found ? foundLinks(l.motion, l.removedRows, canonRows(found.motion)) : l.removedRows, hood: landHood(t.hood, hood, l.motion), ...(found ? { foundMotion: { ...found, motion: canonRows(found.motion), ...(t.foundMotion?.exit ? { exit: t.foundMotion.exit } : {}) } } : {}) });
}

/**
 * THE LIST AS FOUND LANDING UNDER THE ROWS AS THEY ARE NOW (a Detail change, a launcher switch, a search the rows were
 * edited during): every row the player did not touch is that list's; each one they did is its found row there
 * (`pairFound`) with their changes (`onFound`), or, with none there, theirs whole; what they put in a row, and what
 * they set still, leaves the found rows. Removed rows likewise. Nothing else is asked, so the result is a function of
 * the document and the list.
 */
function carryRows(t: Trust, found: FoundMotion, hood?: HoodSetup): Trust {
  const F = canonRows(found.motion);
  const ask = t.foundMotion?.ask;
  // the launcher switched between one and two turrets: every turret row is read again
  const again = ask?.twin !== undefined && found.ask?.twin !== undefined && ask.twin !== found.ask.twin;
  const gone = (g: MotionGroup): boolean => again && g.role === 'turret';
  const kept = t.motion.map((_, i) => i).filter((i) => !searched(t.motion[i]) && !gone(t.motion[i]));
  const to = turretsOf(found.ask);
  const recs = forLauncher(t.removedRows, turretsOf(ask), to) ?? [];
  const cs = kept.map((i) => changesOf(t.motion[i], t.motion));
  const rc = recs.map((r) => changesOf(r.row));
  // the parts found rows hold: a removed row that was found with them too does not take that found row (Reset or
  // Find moving parts gave it back), nor does one the player had emptied before (`take`)
  const foundAgain = new Set(t.motion.flatMap((g) => (searched(g) ? g.bodies : [])));
  const thing = (g: MotionGroup, c: RowChanges): { parts: number[]; role?: MotionRole; last: boolean } => {
    const parts = partsAsFound(g, c);
    return { parts, role: c.role, last: parts.every((b) => c.take.has(b)) };
  };
  // a turret removed under the other launcher is no row of the list it came with, so none of this one either
  const other = (x: { parts: number[]; role?: MotionRole }): boolean => x.role === 'turret' && !!t.foundMotion && !t.foundMotion.motion.some((f) => f.role === 'turret' && partsSig(f.bodies) === partsSig(x.parts));
  const recThing = (r: RemovedRow, k: number): ReturnType<typeof thing> => ((x) => (r.under && to !== undefined && r.under[0].turrets === to ? x : other(x) ? { ...x, role: undefined } : x))(thing(r.row, rc[k]));
  const pairs = pairFound([...kept.map((i, k) => thing(t.motion[i], cs[k])), ...recs.map((r, k) => ({ ...recThing(r, k), not: (f: MotionGroup) => f.bodies.every((b) => foundAgain.has(b) || rc[k].take.has(b) || !!r.row.was?.back?.record?.shared?.includes(b)) }))], F);
  // what the player put somewhere: in a row (the first says), or still (unless a row holds it)
  const claim = new Map<number, number>();
  kept.forEach((i, k) => (pairs[k] < 0 ? t.motion[i].bodies : cs[k].add).forEach((b) => claim.has(b) || claim.set(b, k)));
  const held = new Set(t.motion.flatMap((g) => g.bodies));
  const still = new Set((t.notMoving ?? []).filter((b) => !held.has(b)));
  const free = (b: number, k: number): boolean => (claim.has(b) ? claim.get(b) === k : !still.has(b));
  // a link of the player's to a row of theirs is by its place: a row with no part has none to name it, and one whose
  // parts changed since is not where they are
  const byPlace: { from: number; key: 'follows' | 'rideOn'; to: number; ratio: number }[] = [];
  const out: MotionGroup[] = kept.map((i, k) => {
    const g = t.motion[i];
    const row = pairs[k] < 0 ? { ...g } : onFound(F[pairs[k]], g, cs[k]);
    delete row.follows;
    delete row.rideOn;
    row.bodies = row.bodies.filter((b) => free(b, k));
    // named by the row it is found as, whatever it holds now (`descentOf`)
    if (pairs[k] >= 0) row.foundAs = { ...row.foundAs, bodies: [...F[pairs[k]].bodies] };
    const back: CarryLinks = {};
    for (const key of LINKS) {
      if (pairs[k] >= 0 && !cs[k].fields.has(key)) {
        back.own = [...(back.own ?? []), key];
        continue;
      }
      const note = g.was?.mine && !cs[k].moved.has(key) ? g.was.back : undefined;
      const at = key === 'follows' ? g.follows?.group : g.rideOn;
      const parts = note ? undefined : linkParts(t.motion, at);
      const empty = parts && !t.motion[at!].bodies.length;
      const to = at === undefined ? -1 : kept.indexOf(at);
      if (to >= 0) byPlace.push({ from: k, key, to, ratio: g.follows?.ratio ?? 1 });
      if (key === 'follows') {
        const v = note ? note.follows : parts && { bodies: parts, ratio: g.follows!.ratio };
        if (v) back.follows = v;
        if (note ? note.followsEmpty : empty) back.followsEmpty = true;
      } else {
        const v = note ? note.rideOn : parts;
        if (v) back.rideOn = v;
        if (note ? note.rideEmpty : empty) back.rideEmpty = true;
      }
    }
    return canonRow({ ...row, was: { ...(g.was ?? { from: [] }), back } });
  });
  // the rest of the list, in its order; one with every part put elsewhere is no row
  const at = new Map<number, number>();
  pairs.slice(0, kept.length).forEach((j, k) => j >= 0 && at.set(j, k));
  const given = new Map<number, number>();
  const recOf = new Map(recs.map((_, k) => [pairs[kept.length + k], k]));
  const rest: number[] = [];
  F.forEach((f, j) => {
    const k = at.get(j);
    if (k !== undefined) {
      // a part taken out is in the row the player put it in, still, or removed; one in none of those was put in a
      // row that is the found one now: asked of the changes, so a part with no body at the Detail left counts too
      const bodies = f.bodies.filter((b) => cs[k].take.has(b) && free(b, -1));
      if (!bodies.length) return;
      if (!out[k].bodies.length) at.set(j, out.length);
      rest.push(j);
      out.push({ ...f, found: true, bodies });
      return;
    }
    const rec = j >= 0 ? recOf.get(j) : undefined;
    const bodies = rec !== undefined ? f.bodies : f.bodies.filter((b) => free(b, -1));
    if (f.bodies.length && !bodies.length) return;
    if (rec !== undefined) given.set(out.length, rec);
    at.set(j, out.length);
    rest.push(j);
    // a removed turret keeps its turn too
    const aim = rec === undefined ? undefined : recs[rec].row.aimDeg;
    out.push({ ...f, found: true, bodies, ...(aim !== undefined ? { aimDeg: aim } : {}) });
  });
  // A PART NOBODY PLACED IS NEVER SET STILL (only the player does that): with the removed rows matched, a found part no
  // row, no removed row and not the still list has stays in the removed row that held it, else with its found row
  const asRec = (r: RemovedRow, k: number, add: readonly number[]): RemovedRow => {
    const j = pairs[kept.length + k];
    if (j < 0 || (r.row.found && !add.length)) return r;
    const c = add.length ? { ...rc[k], add: new Set([...rc[k].add, ...add]) } : rc[k];
    return { ...r, row: recordOnto(r.row, F[j], c) };
  };
  const recNow = recs.map((r, k) => asRec(r, k, []));
  const placed = new Set([
    ...out.flatMap((g, i) => (given.has(i) ? [] : g.bodies)),
    ...recNow.flatMap((r, k) => (r.row.found && pairs[kept.length + k] >= 0 ? F[pairs[kept.length + k]].bodies : r.row.bodies)),
    ...still,
  ]);
  const lone = new Set(F.flatMap((f) => f.bodies).filter((b) => !placed.has(b)));
  const removedRows = recNow.map((r, k) => {
    const add = pairs[kept.length + k] < 0 ? [] : recs[k].row.bodies.filter((b) => lone.has(b));
    add.forEach((b) => lone.delete(b));
    return add.length ? asRec(recs[k], k, add) : r;
  });
  F.forEach((f, j) => {
    const bodies = f.bodies.filter((b) => lone.has(b));
    if (!bodies.length) return;
    const i = at.get(j);
    if (i !== undefined && i >= kept.length && !given.has(i)) {
      out[i] = { ...out[i], bodies: f.bodies.filter((b) => lone.has(b) || out[i].bodies.includes(b)) };
      return;
    }
    if (i === undefined || !out[i].bodies.length || given.has(i)) at.set(j, out.length);
    rest.push(j);
    out.push({ ...f, found: true, bodies });
  });
  // the found links, by where each found row is now (one emptied is no row to sit on, as the tags read it: then the row
  // that is that found row now, the player having put its parts in another)
  const on = (k: number): number | undefined => {
    const i = at.get(k);
    if (i !== undefined && out[i].bodies.some((b) => F[k].bodies.includes(b))) return i;
    const s = sigOf(F[k]);
    const j = out.findIndex((g) => g.bodies.length && sigOf(g) === s);
    return j >= 0 ? j : undefined;
  };
  const link = (i: number, f: MotionGroup, own: (k: 'follows' | 'rideOn') => boolean): void => {
    const g: MotionGroup = { ...out[i] };
    const a = f.follows && own('follows') ? on(f.follows.group) : undefined;
    const b = f.rideOn !== undefined && own('rideOn') ? on(f.rideOn) : undefined;
    delete g.follows;
    delete g.rideOn;
    if (a !== undefined && a !== i) g.follows = { ...f.follows!, group: a };
    if (b !== undefined && b !== i) g.rideOn = b;
    out[i] = canonRow(g);
  };
  kept.forEach((_, k) => pairs[k] >= 0 && link(k, F[pairs[k]], (key) => !cs[k].fields.has(key)));
  rest.forEach((j, n) => link(kept.length + n, F[j], () => true));
  // a found turret keeps its turn
  const turned = t.motion.filter((g) => g.found && g.aimDeg !== undefined && !gone(g));
  pairFound(turned.map((g) => ({ parts: g.bodies, role: g.role })), F).forEach((j, n) => {
    const i = rest.indexOf(j);
    if (j >= 0 && i >= 0) out[kept.length + i] = canonRow({ ...out[kept.length + i], aimDeg: turned[n].aimDeg });
  });
  const mineHood = t.hood && !t.hood.found ? onFoundHood(found.hood, t.hood) : t.hood;
  // a hood the player took out stays out (`hoodOut`)
  const base: Trust = { ...t, ...(recs.length ? { removedRows } : {}), notMoving: sorted([...(t.notMoving ?? []), ...still]), ...(mineHood ? { hood: mineHood } : {}) };
  const l = landRows(base, out, found, t.hoodOut && !t.hood ? undefined : hood, given);
  const notes = kept.map((_, k) => out[k].was!.back);
  const ordered = orderLike(t.motion, l.motion, new Map(kept.map((i, k) => [i, k])));
  const keptAt = ordered.map((g) => (g.was?.back ? notes.indexOf(g.was.back) : -1));
  const tied = settleLinks({ ...l, motion: ordered });
  for (const b of byPlace) {
    const [i, j] = [keptAt.indexOf(b.from), keptAt.indexOf(b.to)];
    if (i >= 0 && j >= 0 && i !== j) tied.motion = tied.motion.map((g, n) => (n === i ? canonRow({ ...g, ...(b.key === 'follows' ? { follows: { group: j, ratio: b.ratio } } : { rideOn: j }) }) : g));
  }
  const r = tidyEdits(tied);
  const note = !!ask?.carried || !!t.detailHome;
  const motion = r.motion.map((g, i) => {
    const k = keptAt[i];
    // its changes, as they stand here, for the next one
    if (k >= 0) {
      if (!g.was) return g;
      const from = partsMoved(t.motion[kept[k]].was, t.motion[kept[k]].bodies) ? [] : g.was.from;
      return canonRow({ ...g, was: { ...g.was, from, mine: mineOf(g, cs[k], r.motion) } });
    }
    // a row the search gave, short of a part the player put elsewhere: not the player's (`CarryWas.search`)
    return note && g.edited && !g.was ? canonRow({ ...g, was: { from: [], search: true, mine: mineOf(g, { fields: new Set(), add: new Set(), take: new Set(), role: g.role }, r.motion) } }) : g;
  });
  const end: Trust = { ...r, motion };
  // no turret here for the player's hood: kept for the Detail that has one
  if (t.hood && !t.hood.found && (!end.hood || end.hood.found) && ask?.at !== undefined) end.parkedHood = { at: ask.at, refs: t.hood, missing: [] };
  return end;
}

/**
 * EVERY EDIT OF THE MOVING PARTS, each followed by the normalising pass (`tidyEdits`). The editor and the smoke
 * call these, never the steps above alone.
 */
export const edits = {
  /** Remove (`removeRow`); null at `REMOVED_ROWS_MAX` */
  remove(t: Trust, i: number, label?: string): Trust | null {
    const r = removeRow(t.motion, i, t.removedRows, label, t.notMoving);
    return (
      r &&
      logged(t, tidyEdits({ ...t, motion: r.motion, removedRows: r.removedRows, notMoving: r.notMoving }), (n) => ({
        steps: [{ k: 'remove', id: n.rows[i], parts: [...t.motion[i].bodies], rest: t.motion.flatMap((g, j) => (j !== i && n.rows[j] >= copied(n) ? g.bodies : [])), ...(fromSearch(t.motion[i]) ? { kept: true as const } : {}) }],
        rows: n.rows.filter((_, j) => j !== i),
        recs: fromSearch(t.motion[i]) ? [...n.recs, n.rows[i]] : n.recs,
      }))
    );
  },
  /** Restore (`restoreRow`), with where the row landed */
  restore(t: Trust, k: number): { t: Trust; index: number } {
    const r = restoreRow(t.motion, t.removedRows ?? [], k);
    const out = logged(t, tidyEdits({ ...t, motion: r.motion, removedRows: r.removedRows }), (n) => ({
      steps: [{ k: 'restore', id: n.recs[k] }],
      rows: [...n.rows.slice(0, r.index), n.recs[k], ...n.rows.slice(r.index)],
      recs: n.recs.filter((_, j) => j !== k),
    }));
    return { t: out, index: r.index };
  },
  /** Reset (`resetMotion`) */
  reset(t0: Trust, i: number): Trust {
    // the pass first: a robot just opened has its found values as the file was, not as it is stored (`posedFound`)
    const t = tidyEdits(t0);
    const r = resetMotion(t.motion, i, t.notMoving, t.removedRows);
    return logged(t0, tidyEdits({ ...t, motion: r.motion, notMoving: r.notMoving }), (n) => ({ steps: [{ k: 'reset', id: n.rows[i] }] }));
  },
  /** parts clicked into or out of row `i` (`pickParts`) */
  pick(t: Trust, i: number, take: readonly number[], leaving: boolean): Trust {
    const r = pickParts(t.motion, i, take, leaving, t.notMoving, t.removedRows);
    const out = tidyEdits({ ...t, motion: r.motion, notMoving: r.notMoving });
    return logged(t, out, (n) => ({ steps: [{ k: 'pick', id: n.rows[i], take: [...take], ...(leaving ? { out: true as const } : {}), now: [...out.motion[i].bodies] }] }));
  },
  /** a row's kind (`changeKind`), with the intake patch that goes with it */
  kind(game: GameId, spec: RobotSpec, t: Trust, i: number, role: MotionRole): { t: Trust; spec: Partial<RobotSpec> | null } {
    const r = changeKind(game, spec, t.motion, i, role);
    const from = r.motion[i].rampFrom;
    return { t: logged(t, tidyEdits({ ...t, motion: r.motion }), (n) => ({ steps: [{ k: 'kind', id: n.rows[i], role, ...(from ? { from } : {}) }] })), spec: r.spec };
  },
  /** any other change of the rows (a field, an added row, the still parts restored) */
  set(t: Trust, next: Partial<Trust>): Trust {
    return logged(t, tidyEdits({ ...t, ...next }), (n) => {
      if (Object.keys(next).some((k) => k !== 'motion' && k !== 'notMoving') || next.notMoving) return null;
      const r = setSteps(n, t.motion, next.motion ?? t.motion);
      return r && { ...r, steps: [...r.steps, ...('notMoving' in next ? [{ k: 'still' as const }] : [])] };
    });
  },
  /** a search landing (`landSearch`): `found`, what the same search found with no edits, is the list as found */
  land(t: Trust, rows: readonly MotionGroup[], found?: FoundMotion, hood?: HoodSetup): Trust {
    return landNoted(t, found, 'rows', (u, tag) => landRows(u, tag(rows), found, hood));
  },
  /** THE LIST AS FOUND LANDING UNDER THE ROWS AS THEY ARE NOW (`carryRows`) */
  landCarried(t: Trust, rows: readonly MotionGroup[], found?: FoundMotion, hood?: HoodSetup): Trust {
    if (!found) return edits.land(t, rows, found, t.hoodOut && !t.hood ? undefined : hood);
    return landNoted(t, found, 'list', (u) => carryRows(u, found, hood));
  },
  /** the hood changed (`editHood`, `pickHood`, `resetHood`); undefined takes it out */
  hood(t: Trust, hood: HoodSetup | undefined): Trust {
    return logged(t, tidyEdits({ ...t, hood }), () => ({ steps: [{ k: 'hood', to: hood ?? null, ...(t.hood ? { was: t.hood } : {}) }] }));
  },
  /** Clear edits: the list as found, exactly, no removed row and nothing still; without one, worked back from the
   *  edits (`clearEdits`) */
  clear(t0: Trust): Trust {
    const t = t0.foundMotion ? { ...t0, foundMotion: posedFound(t0.motion, t0.foundMotion) } : t0;
    if (t.foundMotion) {
      const out: Trust = { ...t, motion: canonRows(t.foundMotion.motion) };
      delete out.removedRows;
      delete out.notMoving;
      // nothing of another Detail is kept either
      delete out.stillWas;
      delete out.parkedRows;
      delete out.parkedHood;
      delete out.hoodOut;
      delete out.detailHome;
      // the hood found with them, when the list as found has one (a snapshot from before leaves the hood)
      if (t.foundMotion.hood) out.hood = { ...t.foundMotion.hood };
      // a list with its search noted (`key`) looked for one, so there is none here (on its way to another Detail, the search
      // brings it)
      else if (t.foundMotion.ask?.carried || t.foundMotion.ask?.key !== undefined) delete out.hood;
      // the exit point it put back (`exitCleared`, the caller's) is no longer an edit to remember
      if (t.foundMotion.exit) {
        const { exit: _exit, ...fm } = t.foundMotion;
        void _exit;
        out.foundMotion = fm;
      }
      return out;
    }
    const old = withoutList(t.motion, t.removedRows);
    const c = clearEdits(old);
    return tidyEdits({ ...t, motion: c.motion.map((g) => (g.was ? (({ was: _w, ...r }) => r)(g) : g)), removedRows: undefined, notMoving: undefined, stillWas: undefined, parkedRows: undefined, parkedHood: undefined, hoodOut: undefined, detailHome: undefined });
  },
};

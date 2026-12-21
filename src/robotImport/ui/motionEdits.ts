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
import type { FoundMotion, HoodSetup, MotionGroup, MotionRole, RemovedRow } from '../types';
import { HINGE_ROLES, JOINT_ROLES, REMOVED_ROWS_MAX } from '../types';
import { cleanRowName } from '../rowNames';
import { canonRow, editRow, rampIntakePatch, removeMotionRow } from './motionList';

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
  out.found = true;
  return canonRow(out);
}

/** a body list without `take`, ascending */
const without = (list: readonly number[] | undefined, take: ReadonlySet<number>): number[] => (list ?? []).filter((b) => !take.has(b));
/** a body list as the setup stores it: ascending, absent when empty */
const listOrNone = (list: readonly number[]): number[] | undefined => (list.length ? [...new Set(list)].sort((a, b) => a - b) : undefined);

/** a row's parts as found (`foundAs.bodies` when its parts were changed), which name it in links kept by parts:
 *  what it holds now may be empty or hold another row's part */
const foundParts = (g: MotionGroup): number[] => {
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
    if ((rest[j].inbound ?? []).some((x) => JSON.stringify(x) === JSON.stringify(add))) return;
    rest[j].inbound = [...(rest[j].inbound ?? []), add];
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
      if (x.found && rest[q].row.foundAs && x.link in rest[q].row.foundAs) {
        const key = x.link === 'follows' ? 'foundFollows' : 'foundRideOn';
        if (!rest[q][key]) rest[q] = { ...rest[q], [key]: to };
      } else if (rest[q][x.link] === undefined) rest[q] = { ...rest[q], [x.link]: to };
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
export const restoreStill = (): { notMoving: undefined } => ({ notMoving: undefined });

/**
 * A SEARCH'S ROWS LAND (Find moving parts, a launcher switch, the re-search of an older draft): every removed row
 * the search found again is taken out once more, and its record takes the place, links and (for a row removed as
 * found) the fields the search gave it; a row that pointed at it hands that link to its record. Other rows lose
 * the parts a removed row holds. So every row the last search found is live or in Removed, and Clear brings back
 * the list that search gave. Rows in `ROW_KEYS` order.
 */
export function landSearch(rows: readonly MotionGroup[], removedRows?: readonly RemovedRow[]): { motion: MotionGroup[]; removedRows: RemovedRow[] | undefined } {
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
    return new Set(removedRows.flatMap((r, k) => (byRec.has(k) && r.row.found ? list[byRec.get(k)!].bodies : r.row.bodies)));
  };
  // a found row the removed rows' parts leave empty is not part of the list as found (links after it renumbered)
  const first = match(all);
  const gone0 = goneOf(all, first);
  for (let j = all.length - 1; j >= 0; j--) if (!first.has(j) && all[j].found && all[j].bodies.length && all[j].bodies.every((b) => gone0.has(b))) all = removeMotionRow(all, j);
  const taken = match(all);
  const gone = goneOf(all, taken);
  const recs: RemovedRow[] = removedRows.map((r) => ({ ...r }));
  // matched: placed where the search put it, its links and inbound read off this list; a row removed as found
  // takes the row the search gave, one removed after an edit stays as the player left it
  for (const [j, k] of taken) {
    const was = recs[k];
    const fresh = recordRow(all, j, j, was.label);
    if (was.row.found) {
      recs[k] = fresh;
      continue;
    }
    // removed after an edit: the row stays as the player left it; the search's links are its found links where the
    // edit changed them (its own stay), and its links where it did not
    const fa = was.row.foundAs ?? {};
    const rec: RemovedRow = { ...fresh, row: was.row };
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
  for (const k of matchedNow) for (const b of recs[k].row.bodies) heldBy.set(b, k);
  const folded = new Set<number>();
  recs.forEach((r, k) => {
    if (matchedNow.has(k) || !r.row.bodies.some((b) => heldBy.has(b))) return;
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

/** a ramp's `rampFrom` for a build whose intake `patch` makes a ramp: the intake before and the one it sets */
function rampFromOf(spec: RobotSpec, patch: Partial<RobotSpec> | null): MotionGroup['rampFrom'] | undefined {
  if (!patch?.bbMech) return undefined;
  return { intake: spec.bbMech?.intake ?? null, set: patch.bbMech.intake };
}

/**
 * CHANGE ROW `i` TO `role`, keeping its parts and what still applies (links, the picked axle or pin, Flip on the
 * same kind of axle); what the new kind does not read goes (`applies`). A joint's robot-axis direction goes with the
 * joint; its picked part stays as the new kind's axle or pin, and a picked part becomes a joint's axle. A ramp on a
 * BIOBUZZ build whose intake is not a ramp brings the patch that makes it one (`rampIntakePatch`), and remembers the
 * intake before (`rampFrom`): the caller applies both as ONE edit.
 */
export function changeKind(game: GameId, spec: RobotSpec, groups: readonly MotionGroup[], i: number, role: MotionRole): { motion: MotionGroup[]; spec: Partial<RobotSpec> | null } {
  const g = groups[i];
  if (g.role === role) return { motion: [...groups], spec: null };
  const patch: Record<string, unknown> = { role };
  for (const k of Object.keys(g)) if (k !== 'role' && k !== 'bodies' && k !== 'found' && k !== 'edited' && k !== 'foundAs' && !applies(k, role, g.role)) patch[k] = undefined;
  const joint = JOINT_ROLES.includes(role);
  if (joint && g.axisBody !== undefined) patch.axis = 'part';
  else if (!joint && g.axis !== undefined) {
    patch.axis = undefined;
    if (g.axis !== 'part') patch.axisBody = undefined;
  }
  const ramp = role === 'ramp' ? rampIntakePatch(game, spec) : null;
  const from = rampFromOf(spec, ramp);
  if (from) patch.rampFrom = from;
  const motion = groups.map((o, j) => (j === i ? canonRow(editRow(o, patch as Partial<MotionGroup>)) : o));
  return { motion, spec: ramp };
}

/**
 * THE INTAKE BACK: when the rows no longer hold a hand-made ramp (`rampFrom`: reset, cleared, removed or changed to
 * another kind) and `before` did, the patch that puts back the intake the first such row replaced. Null when no
 * such row went, a ramp row is left, or the intake is no longer the one that row set (the player changed it on
 * Mechanisms since: theirs stays).
 */
export function rampBack(spec: RobotSpec, before: readonly MotionGroup[], after: readonly MotionGroup[]): Partial<RobotSpec> | null {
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
}

/** the fields of `s` an edit works on (`Trust`) */
export const trustOf = (s: { motion?: MotionGroup[]; removedRows?: RemovedRow[]; notMoving?: number[]; foundMotion?: FoundMotion; hood?: HoodSetup }): Trust => ({
  motion: s.motion ?? [],
  ...(s.removedRows ? { removedRows: s.removedRows } : {}),
  ...(s.notMoving ? { notMoving: s.notMoving } : {}),
  ...(s.foundMotion ? { foundMotion: s.foundMotion } : {}),
  ...(s.hood ? { hood: s.hood } : {}),
});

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

/** Reset on the hood: the one the search found (`FoundMotion.hood`); null when there is none to go back to */
export function resetHood(t: Trust): HoodSetup | null {
  return t.foundMotion?.hood ? { ...t.foundMotion.hood } : null;
}

/** the hood differs from the one found (`found` gone): what Reset shows on */
export const hoodEdited = (hood: HoodSetup | undefined): boolean => !!hood && !hood.found;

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
  motion.forEach((g, j) => new Set(g.bodies).forEach((b) => holders.set(b, [...(holders.get(b) ?? []), j])));
  const drop = new Map<number, Set<number>>();
  for (const [b, js] of holders) {
    if (js.length < 2) continue;
    const keep = js.find((j) => fromSearch(motion[j]) && foundParts(motion[j]).includes(b)) ?? js[0];
    for (const j of js) if (j !== keep) drop.set(j, new Set([...(drop.get(j) ?? []), b]));
  }
  motion = motion.map((g, j) => {
    const d = drop.get(j);
    const once = [...new Set(g.bodies)];
    if (!d && once.length === g.bodies.length) return g;
    return canonRow(editRow(g, { bodies: once.filter((b) => !d?.has(b)) }));
  });
  // every body found is somewhere
  const recs = t.removedRows ?? [];
  const universe = t.foundMotion ? t.foundMotion.motion.flatMap((g) => g.bodies) : [...motion, ...recs.map((r) => r.row)].flatMap((g) => (fromSearch(g) ? foundParts(g) : []));
  const live = new Set(motion.flatMap((g) => g.bodies));
  const kept = new Set(recs.flatMap((r) => r.row.bodies));
  const still = [...(t.notMoving ?? [])];
  const isStill = new Set(still);
  for (const b of new Set(universe)) {
    if (live.has(b) || kept.has(b) || isStill.has(b)) continue;
    const j = motion.findIndex((g) => fromSearch(g) && foundParts(g).includes(b));
    if (j >= 0) {
      motion[j] = canonRow(editRow(motion[j], { bodies: [...motion[j].bodies, b].sort((x, y) => x - y) }));
      live.add(b);
    } else {
      still.push(b);
      isStill.add(b);
    }
  }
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
  // no empty link on a removed row
  const full = (l: unknown): boolean => Array.isArray(l) && l.length > 0;
  const removedRows = recs.map((r) => {
    if ((!r.follows || full(r.follows.bodies)) && (r.rideOn === undefined || full(r.rideOn)) && (!r.foundFollows || full(r.foundFollows.bodies)) && (!r.foundRideOn || full(r.foundRideOn)) && (r.inbound ?? []).every((x) => full(x.bodies)) && (!r.inbound || r.inbound.length)) return r;
    const out: RemovedRow = { ...r };
    if (out.follows && !full(out.follows.bodies)) delete out.follows;
    if (out.rideOn !== undefined && !full(out.rideOn)) delete out.rideOn;
    if (out.foundFollows && !full(out.foundFollows.bodies)) out.foundFollows = null;
    if (out.foundRideOn && !full(out.foundRideOn)) out.foundRideOn = null;
    const inbound = (out.inbound ?? []).filter((x) => full(x.bodies));
    if (inbound.length) out.inbound = inbound;
    else delete out.inbound;
    return out;
  });
  const next = { ...t, motion } as T;
  // the hood's parts are a turret's
  const hood = tidyHood(t.hood, motion);
  if (hood) next.hood = hood;
  else delete next.hood;
  if (removedRows.length) next.removedRows = removedRows;
  else delete next.removedRows;
  const n = listOrNone(still);
  if (n) next.notMoving = n;
  else delete next.notMoving;
  return next;
}

/**
 * EVERY EDIT OF THE MOVING PARTS, each followed by the normalising pass (`tidyEdits`). The editor and the smoke
 * call these, never the steps above alone.
 */
export const edits = {
  /** Remove (`removeRow`); null at `REMOVED_ROWS_MAX` */
  remove(t: Trust, i: number, label?: string): Trust | null {
    const r = removeRow(t.motion, i, t.removedRows, label, t.notMoving);
    return r && tidyEdits({ ...t, motion: r.motion, removedRows: r.removedRows, notMoving: r.notMoving });
  },
  /** Restore (`restoreRow`), with where the row landed */
  restore(t: Trust, k: number): { t: Trust; index: number } {
    const r = restoreRow(t.motion, t.removedRows ?? [], k);
    return { t: tidyEdits({ ...t, motion: r.motion, removedRows: r.removedRows }), index: r.index };
  },
  /** Reset (`resetMotion`) */
  reset(t: Trust, i: number): Trust {
    const r = resetMotion(t.motion, i, t.notMoving, t.removedRows);
    return tidyEdits({ ...t, motion: r.motion, notMoving: r.notMoving });
  },
  /** parts clicked into or out of row `i` (`pickParts`) */
  pick(t: Trust, i: number, take: readonly number[], leaving: boolean): Trust {
    const r = pickParts(t.motion, i, take, leaving, t.notMoving, t.removedRows);
    return tidyEdits({ ...t, motion: r.motion, notMoving: r.notMoving });
  },
  /** a row's kind (`changeKind`), with the intake patch that goes with it */
  kind(game: GameId, spec: RobotSpec, t: Trust, i: number, role: MotionRole): { t: Trust; spec: Partial<RobotSpec> | null } {
    const r = changeKind(game, spec, t.motion, i, role);
    return { t: tidyEdits({ ...t, motion: r.motion }), spec: r.spec };
  },
  /** any other change of the rows (a field, an added row, the still parts restored) */
  set(t: Trust, next: Partial<Trust>): Trust {
    return tidyEdits({ ...t, ...next });
  },
  /** a search landing (`landSearch`): `found`, what the same search found with no edits, is the list as found */
  land(t: Trust, rows: readonly MotionGroup[], found?: FoundMotion, hood?: HoodSetup): Trust {
    const l = landSearch(rows, t.removedRows);
    return tidyEdits({ ...t, motion: canonRows(l.motion), removedRows: l.removedRows, hood: landHood(t.hood, hood, l.motion), ...(found ? { foundMotion: { ...found, motion: canonRows(found.motion), ...(t.foundMotion?.exit ? { exit: t.foundMotion.exit } : {}) } } : {}) });
  },
  /** the hood changed (`editHood`, `pickHood`, `resetHood`); undefined takes it out */
  hood(t: Trust, hood: HoodSetup | undefined): Trust {
    return tidyEdits({ ...t, hood });
  },
  /** Clear edits: the list as found, exactly, no removed row and nothing still; without one, worked back from the
   *  edits (`clearEdits`) */
  clear(t: Trust): Trust {
    if (t.foundMotion) {
      const out: Trust = { ...t, motion: canonRows(t.foundMotion.motion) };
      delete out.removedRows;
      delete out.notMoving;
      // the hood found with them, when the list as found has one (a snapshot from before leaves the hood)
      if (t.foundMotion.hood) out.hood = { ...t.foundMotion.hood };
      // the exit point it put back (`exitCleared`, the caller's) is no longer an edit to remember
      if (t.foundMotion.exit) {
        const { exit: _exit, ...fm } = t.foundMotion;
        void _exit;
        out.foundMotion = fm;
      }
      return out;
    }
    const c = clearEdits(t);
    return tidyEdits({ ...t, motion: c.motion, removedRows: undefined, notMoving: undefined });
  },
};

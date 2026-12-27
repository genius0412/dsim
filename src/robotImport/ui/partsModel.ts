/**
 * THE PARTS LIST'S MODEL (2026-12-21): every part of the model by its name from the file, for picking by keyboard and by
 * name. DOM-free: the list, its filter, each part's state for the open row, and the window of it that is drawn
 * (`PartsList.tsx` draws only the rows in view, so a model of thousands of parts costs a dozen rows a frame).
 */
import { COPY } from './copy';

/** a part in the list: its body and its name (the file's, numbered when several parts share it; else generated) */
export interface PartEntry {
  body: number;
  name: string;
  /** the name, lower case, for the filter */
  key: string;
}

/** a part's state for the open row: in it, out of it, or hidden in the view (and in no row being edited) */
export type PartState = 'in' | 'out' | 'hidden';

/**
 * The list of `bodies` in body order, named from `names` (`PreparedModel.partNames`): a name on several parts is
 * numbered on each (`Bracket (2)`), a part with none is `Part {n}`. No two entries share a name: a number or a
 * `Part {n}` a file's own name already is takes the next free number (`Bracket (2)` beside a part the file calls
 * `Bracket (2)` is `Bracket (3)`).
 */
export function partEntries(bodies: readonly number[], names?: readonly { name: string; bodies: readonly number[] }[] | null): PartEntry[] {
  const nameOf = new Map<number, string>();
  const count = new Map<string, number>();
  for (const n of names ?? []) {
    for (const b of n.bodies) if (!nameOf.has(b)) nameOf.set(b, n.name);
  }
  for (const b of bodies) {
    const n = nameOf.get(b);
    if (n !== undefined) count.set(n, (count.get(n) ?? 0) + 1);
  }
  const order = [...bodies].sort((a, b) => a - b);
  // the file's names on one part each are taken first, as they are; every other name is made free of them
  const taken = new Set<string>();
  for (const b of order) {
    const n = nameOf.get(b);
    if (n !== undefined && (count.get(n) ?? 0) < 2) taken.add(n);
  }
  const next = new Map<string, number>();
  const numbered = (n: string): string => {
    let k = next.get(n) ?? 1;
    while (taken.has(`${n} (${k})`)) k++;
    next.set(n, k + 1);
    return `${n} (${k})`;
  };
  return order.map((body) => {
    const n = nameOf.get(body);
    let name: string;
    if (n === undefined) {
      const f = COPY.partFallback(body);
      name = taken.has(f) ? numbered(f) : f;
    } else if ((count.get(n) ?? 0) < 2) name = n;
    else name = numbered(n);
    taken.add(name);
    return { body, name, key: name.toLowerCase() };
  });
}

/** the entries whose name holds every word of `query` (any case, any order); a blank query keeps them all */
export function filterParts(entries: readonly PartEntry[], query: string): readonly PartEntry[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return entries;
  return entries.filter((e) => words.every((w) => e.key.includes(w)));
}

/** a part's state: in the open row (or what is being picked), else hidden in the view, else out */
export function partState(body: number, inRow: ReadonlySet<number>, hidden: ReadonlySet<number>): PartState {
  return inRow.has(body) ? 'in' : hidden.has(body) ? 'hidden' : 'out';
}

/** the rows drawn for a list scrolled to `scrollTop` in a view `viewH` high, rows `rowH` high, `n` rows, with
 *  `over` rows either side: `[from, to)` */
export function partsWindow(scrollTop: number, viewH: number, rowH: number, n: number, over = 4): { from: number; to: number } {
  const from = Math.max(0, Math.floor(scrollTop / rowH) - over);
  const to = Math.min(n, Math.ceil((scrollTop + viewH) / rowH) + over);
  return { from, to: Math.max(from, to) };
}

/** the scroll that brings row `i` into a view `viewH` high from `scrollTop` (unchanged when it is in view) */
export function scrollToRow(i: number, scrollTop: number, viewH: number, rowH: number): number {
  const top = i * rowH;
  if (top < scrollTop) return top;
  if (top + rowH > scrollTop + viewH) return top + rowH - viewH;
  return scrollTop;
}

/** the next active row from `at` for a key (arrows, Page keys, Home, End) in a list of `n`; null: not a move key */
export function moveActive(at: number, key: string, n: number, page: number): number | null {
  if (!n) return null;
  const to =
    key === 'ArrowDown' ? at + 1 : key === 'ArrowUp' ? at - 1 : key === 'PageDown' ? at + page : key === 'PageUp' ? at - page : key === 'Home' ? 0 : key === 'End' ? n - 1 : null;
  return to === null ? null : Math.max(0, Math.min(n - 1, to));
}

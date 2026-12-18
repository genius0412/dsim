/**
 * BODIES AND THE CAD SOLIDS THEY CAME FROM. A body is what the finders and picking work on; a solid is
 * what a person calls one part. Most bodies are a solid each. Two cases are not: a solid too big for a
 * STEP piece is read by its faces and comes back as many bodies (`solidTable`, `stepSplit.ts`), and a
 * body that is several lumps gets an id per lump (`splitLumps`). The finders keep those bodies apart;
 * the editor counts, picks and highlights by solid.
 *
 * Stored as `ImportSetup.solids`: one entry per solid of more than one body, its body ids as ranges
 * (`[from, to)` pairs, flat). A body in no entry is a solid of its own. DOM-free and three-free.
 */

/** body ids → `[from, to)` pairs, flat, in order */
export function toRanges(ids: readonly number[]): number[] {
  const s = [...new Set(ids)].sort((a, b) => a - b);
  const out: number[] = [];
  for (let i = 0; i < s.length; ) {
    let j = i;
    while (j + 1 < s.length && s[j + 1] === s[j] + 1) j++;
    out.push(s[i], s[j] + 1);
    i = j + 1;
  }
  return out;
}

/** `[from, to)` pairs back to body ids */
export function fromRanges(r: readonly number[]): number[] {
  const out: number[] = [];
  for (let i = 0; i + 1 < r.length; i += 2) for (let b = r[i]; b < r[i + 1]; b++) out.push(b);
  return out;
}

/**
 * The solids of more than one body, as stored: `table` gives the reader's bodies their solid (body id →
 * solid id), `origin` each lump id `splitLumps` made → the body it was cut from. Bodies past the table
 * and lumps of them are solids of their own.
 */
export function solidGroups(table: Uint32Array | null | undefined, origin: ReadonlyMap<number, number>): number[][] {
  // a lump's solid is its first lump's, back to the reader's body; past the table, that body's own
  const key = (b: number): number => {
    let x = b;
    for (let n = 0; n < 64; n++) {
      const o = origin.get(x);
      if (o === undefined) break;
      x = o;
    }
    return table && x < table.length ? table[x] : -1 - x;
  };
  const by = new Map<number, Set<number>>();
  const add = (b: number): void => {
    const k = key(b);
    (by.get(k) ?? by.set(k, new Set()).get(k)!).add(b);
  };
  if (table) for (let b = 0; b < table.length; b++) add(b);
  for (const [b, o] of origin) {
    add(b);
    add(o);
  }
  return [...by.values()].filter((g) => g.size > 1).map((g) => toRanges([...g]));
}

/** the solid each body is in, from `ImportSetup.solids`; a body in none is its own */
export class SolidIndex {
  private readonly of = new Map<number, number>();
  private readonly members: number[][] = [];
  constructor(groups: readonly (readonly number[])[] | null | undefined) {
    for (const g of groups ?? []) {
      const ids = fromRanges(g);
      const k = this.members.length;
      this.members.push(ids);
      for (const b of ids) this.of.set(b, k);
    }
  }
  /** how many solids `bodies` touch */
  count(bodies: readonly number[]): number {
    const seen = new Set<number>();
    let own = 0;
    for (const b of new Set(bodies)) {
      const k = this.of.get(b);
      if (k === undefined) own++;
      else seen.add(k);
    }
    return own + seen.size;
  }
  /**
   * every body of `b`'s solid (`b` alone when it is a solid of its own). With `cell` (a body's moving part,
   * −1 for none), only those in `b`'s: a solid the finders split between moving parts (one CAD solid of
   * many lumps, a turret plate and a flywheel hub) is picked a piece at a time, as they told it apart
   */
  peers(b: number, cell?: (b: number) => number): readonly number[] {
    const k = this.of.get(b);
    if (k === undefined) return [b];
    if (!cell) return this.members[k];
    const c = cell(b);
    return this.members[k].filter((p) => cell(p) === c);
  }
  /** `bodies` and every other body of the solids they touch (`peers`, with `cell`), in order */
  expand(bodies: readonly number[], cell?: (b: number) => number): number[] {
    const out = new Set<number>();
    for (const b of bodies) for (const p of this.peers(b, cell)) out.add(p);
    return [...out].sort((a, b) => a - b);
  }
}

/**
 * ⚠️ **A DETAIL COME BACK TO IS AS IT WAS LEFT, PLUS WHAT WAS DONE AWAY (I3, 2026-12-25).** Carrying the whole list there
 * and back by position gave about one trip in a hundred a link, a tag, the hood or a part of a row the player never
 * touched back differently: two bodies there can be one here, and what they were is gone. So the list left is kept as it
 * was (`ImportSetup.detailHome`), every edit made away is written down as it is made (`AwayStep`, by `edits`), and coming
 * back runs those edits again on the copy, through the same functions, their parts taken by position. A field no step
 * names is the copy's by construction. The rows are numbered (`AwayNote`), so a step finds its row whatever the lists
 * look like at each Detail. The steps are made to the copy as they come (`foldAway`, after every edit), so the note is
 * the copy and the rows' numbers however many clicks there were, and coming back has nothing left to run (2026-12-25: a
 * thousand edits took over half a second). DOM-free; smoke 'import I3:'.
 */
import type { AwayDone, AwayNote, AwayStep, CarryWas, DetailNote, HoodSetup, MotionGroup } from '../types';
import { keepEditedMotion, motionNames } from './editorModel';
import { canReset, copied, edits, editHood, foundParts, fromSearch, kindRows, landNumbered, pairNos, resetHood, rowTag, tidyEdits, TRUST_KEYS, trustOf, type Trust } from './motionEdits';
import { canonRow, carryAims, editMotion, rememberAims } from './motionList';

type BodyMap = ReadonlyMap<number, readonly number[]>;
export type Noted = DetailNote & AwayNote;
/** the copy after the steps, and the number of each of its rows, removed rows and parked rows */
export interface CameHome {
  t: Trust;
  rows: number[];
  recs: number[];
  parked: number[];
  next: number;
  done: AwayDone;
}

/** numbers of the rows a Find gives the copy that the other Detail has none for: never one it gives later */
const OWN_NO = 1e9;

const AXLE = ['axis', 'axisBody', 'axisLine'];
const sorted = (l: Iterable<number>): number[] => [...new Set(l)].sort((a, b) => a - b);

/** the bodies the map `m` takes to each body here */
export function sourcesOf(m: BodyMap): Map<number, number[]> {
  let out = backOf.get(m);
  if (!out) {
    backOf.set(m, (out = new Map()));
    for (const [b, now] of m) for (const t of now) out.set(t, [...(out.get(t) ?? []), b]);
  }
  return out;
}
const backOf = new WeakMap<BodyMap, Map<number, number[]>>();

/** what Find moving parts gives here: the player's rows, then every row of the list as found `F` none of whose parts is
 *  `held` (in one of theirs, or set still), its links to where those rows now are */
function foundAgain(motion: readonly MotionGroup[], F: readonly MotionGroup[], held: ReadonlySet<number>): MotionGroup[] {
  const kept = keepEditedMotion(motion);
  const open = F.map((_, j) => j).filter((j) => !F[j].bodies.some((b) => held.has(b)));
  const at = new Map(open.map((j, k) => [j, kept.length + k]));
  const rowOf = (j: number): number | undefined => {
    if (at.has(j)) return at.get(j);
    let most = 0;
    let best: number | undefined;
    kept.forEach((g, i) => {
      const k = g.bodies.filter((b) => F[j].bodies.includes(b)).length;
      // a tie goes to the row of its kind
      const n = k && k + (g.role === F[j].role ? 0.5 : 0);
      if (n > most) (most = n), (best = i);
    });
    return best;
  };
  return [
    ...kept,
    ...open.map((j) => {
      const { follows, rideOn, ...g } = F[j];
      const f = follows && rowOf(follows.group);
      const r = rideOn === undefined ? undefined : rowOf(rideOn);
      return canonRow({ ...g, found: true, ...(f !== undefined ? { follows: { ...follows!, group: f } } : {}), ...(r !== undefined ? { rideOn: r } : {}) });
    }),
  ];
}

/** the copy `t0` with the steps of `n` made at the Detail `away`, whose bodies `map` takes to this one's */
export function replay(t0: Trust, n: Noted, away: number, map: BodyMap): CameHome {
  let t = t0;
  const d = n.done;
  let rows = d ? [...d.rows] : t.motion.map((_, i) => i);
  let recs = d ? [...d.recs] : (t.removedRows ?? []).map((_, k) => rows.length + k);
  const parkedAt = rows.length + recs.length;
  const parked = new Map((t.parkedRows ?? []).map((p, k) => [d?.parked[k] ?? parkedAt + k, p]));
  let next = d?.next ?? OWN_NO;
  // a row only the other Detail has whose parts are a row's here: a step on it is on that row, for the parts it held
  const inside = new Map<number, number>(d?.inside);
  // the parts a Remove took out of a row that is several rows there
  const taken = new Map<number, number[]>(d?.taken);
  // rows only the other Detail's search found, with no row here, and the parts they came with (in no place here)
  const only = new Map<number, number[]>(d?.only);
  const src = sourcesOf(map);
  const here = (l: readonly number[]): number[] => sorted(l.flatMap((b) => map.get(b) ?? []));
  const gone = (l: readonly number[]): number[] => l.filter((b) => !map.get(b)?.length);
  const at = (id: number): number => rows.indexOf(inside.get(id) ?? id);

  /** parts with no body here wait with their row (`CarryWas.parked`), and come off it when they are taken out */
  const park = (i: number, bodies: readonly number[], out?: boolean, more: object = {}): void => {
    if (!bodies.length && !Object.keys(more).length) return;
    const g = t.motion[i];
    const was: CarryWas = { from: [], ...g.was, own: true };
    const kept = (was.parked ?? []).map((p) => {
      const held = (p.refs as { bodies?: number[] }).bodies;
      return p.at === away && held ? { ...p, refs: { ...(p.refs as object), bodies: held.filter((b) => !bodies.includes(b)) } } : p;
    });
    const list = out ? kept : [...kept, { at: away, refs: { bodies: [...bodies], ...more } }];
    const left = list.filter((p) => Object.values(p.refs as object).some((v) => !Array.isArray(v) || v.length));
    if (JSON.stringify(left) === JSON.stringify(was.parked ?? [])) return;
    if (left.length) was.parked = left;
    else delete was.parked;
    const next2: MotionGroup = { ...g, was };
    if (!was.from.length && !was.parked && !was.home) delete next2.was;
    t = tidyEdits({ ...t, motion: t.motion.map((o, j) => (j === i ? next2 : o)) });
  };
  /** the axle that waits with a row goes when another is chosen */
  const unpark = (i: number): void => {
    const g = t.motion[i];
    if (!g.was?.parked?.some((p) => AXLE.some((k) => k in (p.refs as object)))) return;
    const parked = g.was.parked.flatMap((p) => {
      const { axisBody: _b, axisLine: _l, axisPart: _p, fields, ...refs } = p.refs as { bodies?: number[]; fields?: string[] } & Record<string, unknown>;
      const rest = fields?.filter((k) => !AXLE.includes(k));
      return refs.bodies?.length || rest?.length || refs.follows || refs.rideOn ? [{ ...p, refs: { ...refs, ...(rest?.length ? { fields: rest } : {}) } }] : [];
    });
    const { parked: _parked, ...was } = g.was;
    t = { ...t, motion: t.motion.map((o, j) => (j === i ? { ...g, was: { ...was, ...(parked.length ? { parked } : {}), own: true } } : o)) };
  };
  const pick = (i: number, take: readonly number[], out: boolean): void => {
    if (take.length) t = edits.pick(t, i, take, out);
  };
  /** the parts a pick puts in: a body that is several there goes with the last of them, or where no row holds it; of
   *  several here that are one there, the ones in a row (it was in that row there), so one set still or removed stays */
  const into = (i: number, take: readonly number[], now: ReadonlySet<number>): number[] => {
    const live = new Set(t.motion.flatMap((g) => g.bodies));
    const apart = new Set([...(t.notMoving ?? []), ...(t.removedRows ?? []).flatMap((r) => r.row.bodies)]);
    const put = new Set(take.flatMap((b) => {
      const l = map.get(b) ?? [];
      return l.some((a) => live.has(a)) ? l.filter((a) => live.has(a) || !apart.has(a)) : l;
    }));
    return sorted(put).filter((a) => !t.motion[i].bodies.includes(a) && ((src.get(a) ?? []).every((b) => now.has(b)) || !live.has(a)));
  };
  const outOf = (i: number, take: readonly number[], now: ReadonlySet<number>): number[] =>
    here(take).filter((a) => t.motion[i].bodies.includes(a) && (src.get(a) ?? []).every((b) => !now.has(b)));

  /** a step's fields on row `i`: a link names its row by number, a picked axle its part here; one on a part that is
   *  not here waits with the row */
  const set = (i: number, to0: Record<string, unknown>): void => {
    const to = { ...to0 };
    const patch: Record<string, unknown> = {};
    if (AXLE.some((k) => k in to)) unpark(i);
    const axle = [...((to.axisLine as number[] | null | undefined) ?? []), ...(typeof to.axisBody === 'number' ? [to.axisBody] : [])];
    if (axle.length) {
      const now = axle.map((b) => map.get(b)?.[0]);
      if (now.some((b) => b === undefined) || new Set(now).size < new Set(axle).size) {
        park(i, [], false, { ...(to.axisBody ? { axisBody: to.axisBody } : {}), ...(to.axisLine ? { axisLine: to.axisLine } : {}), ...(to.axis === 'part' ? { axisPart: true } : {}), fields: AXLE.filter((k) => k in to) });
        for (const k of AXLE) delete to[k];
      }
    }
    for (const [k, v] of Object.entries(to)) {
      if (v === null) patch[k] = undefined;
      else if (k === 'axisBody') patch[k] = map.get(v as number)![0];
      else if (k === 'axisLine') patch[k] = (v as number[]).map((b) => map.get(b)![0]);
      else if (k === 'follows' || k === 'rideOn') {
        const j = at(k === 'follows' ? (v as { group: number }).group : (v as number));
        if (j >= 0 && j !== i) patch[k] = k === 'follows' ? { ...(v as object), group: j } : j;
      } else patch[k] = v;
    }
    if (Object.keys(patch).length) t = edits.set(t, { motion: editMotion(t.motion, i, patch as Partial<MotionGroup>) });
  };
  const add = (id: number, row: MotionGroup, bodies: readonly number[]): void => {
    const i = t.motion.length;
    t = edits.set(t, { motion: [...t.motion, { role: row.role, bodies: [] }] });
    rows = [...rows, id];
    const { role: _role, bodies: _bodies, ...to } = row;
    set(i, to);
    pick(i, bodies, false);
    park(i, gone(row.bodies));
  };

  for (const s of n.log) one(s);
  const waiting = (t.parkedRows ?? []).map((p) => [...parked].find(([, q]) => q === p)?.[0] ?? next++);
  // of the rows gone from the other Detail for good no step can name one again
  const live = new Set([...n.rows, ...n.recs]);
  const kept = <V>(m: Map<number, V>): [number, V][] => [...m].filter(([id]) => live.has(id));
  const named = [...(d?.named ?? []), ...n.log.flatMap((s) => (s.k === 'new' ? [s.id] : []))].filter((id) => live.has(id));
  return { t, rows, recs, parked: waiting, next, done: { copied: copied(n), rows, recs, parked: waiting, next, named, inside: kept(inside), taken: kept(taken), only: kept(only) } };

  function one(s: AwayStep): void {
    if (s.k === 'still') {
      t = edits.set(t, { notMoving: undefined });
      return;
    }
    if (s.k === 'hood') return hood(s.to, s.was);
    if (s.k === 'find') return find(s);
    if (s.k === 'new') {
      if (rows.includes(s.id) || recs.includes(s.id)) return;
      const parts = here(s.row.bodies);
      if (s.mine) return add(s.id, s.row, parts);
      // only the other Detail's search found it: the row here holding most of its parts, else a row of the ones no row,
      // removed row or still list holds
      let most = 0;
      let j = -1;
      t.motion.forEach((g, i) => {
        const k = g.bodies.filter((b) => parts.includes(b)).length;
        if (k > most) (most = k), (j = i);
      });
      if (j >= 0) {
        inside.set(s.id, rows[j]);
        return;
      }
      const held = new Set([...(t.removedRows ?? []).flatMap((r) => r.row.bodies), ...(t.notMoving ?? [])]);
      const own = parts.filter((b) => !held.has(b));
      only.set(s.id, own);
      return add(s.id, s.row, own);
    }
    if (s.k === 'restore') {
      const id = inside.get(s.id) ?? s.id;
      const k = recs.indexOf(id);
      if (k >= 0) {
        const r = edits.restore(t, k);
        t = r.t;
        recs = recs.filter((_, j) => j !== k);
        rows = [...rows.slice(0, r.index), id, ...rows.slice(r.index)];
        return;
      }
      const p = parked.get(s.id);
      const i = at(s.id);
      if (p) {
        // none of it is here: an empty row, its parts waiting with it
        const { bodies, found: _found, edited: _edited, foundAs: _foundAs, follows: _follows, rideOn: _rideOn, axisBody: _axisBody, axisLine: _axisLine, was: _was, ...row } = p.refs.row;
        parked.delete(s.id);
        t = tidyEdits({ ...t, parkedRows: t.parkedRows!.filter((q) => q !== p), motion: [...t.motion, { ...row, bodies: [], was: { from: [], own: true, parked: [{ at: p.at, refs: { bodies: [...bodies] } }] } } as MotionGroup] });
        if (!t.parkedRows?.length) delete t.parkedRows;
        rows = [...rows, s.id];
      } else if (i >= 0 && taken.has(s.id)) pick(i, taken.get(s.id)!, false);
      return;
    }
    const i = at(s.id);
    if (i < 0) return;
    if (s.k === 'set') set(i, s.to);
    else if (s.k === 'pick') {
      const now = new Set(s.now);
      pick(i, s.out ? outOf(i, s.take, now) : into(i, s.take, now), !!s.out);
      park(i, gone(s.take), s.out);
    } else if (s.k === 'kind') t = edits.set(t, { motion: kindRows(t.motion, i, s.role, s.from) });
    else if (s.k === 'reset') {
      const g = t.motion[i];
      if (!only.has(s.id) && canReset(g)) t = edits.reset(t, i);
      else if (only.has(s.id) || rowTag(g) === 'added') {
        // the found row put back there is none here: what was put in it goes back to the rows it was found in, and it goes
        for (const b of g.bodies) {
          const j = t.motion.findIndex((o, k) => k !== i && foundParts(o).includes(b));
          if (j >= 0) t = edits.pick(t, j, [b], false);
        }
        const recs0 = t.removedRows;
        const own = only.get(s.id) ?? [];
        t = edits.remove(t, i) ?? t;
        t = tidyEdits({ ...t, removedRows: recs0, notMoving: t.notMoving?.filter((b) => !own.includes(b)) });
        rows = rows.filter((_, j) => j !== i);
      }
    } else {
      // Remove takes the row, or, where the other Detail has it as several rows, the parts of the one removed
      const parts = here(s.parts);
      const rest = new Set(s.rest);
      const held = t.motion[i].bodies;
      const stay = inside.has(s.id) ? held.filter((b) => !parts.includes(b)) : held.filter((b) => !parts.includes(b) && (src.get(b) ?? []).some((x) => rest.has(x)));
      if (stay.length) {
        const out = held.filter((b) => !stay.includes(b));
        taken.set(s.id, out);
        pick(i, out, true);
        return;
      }
      const from = t.removedRows?.length ?? 0;
      // a row the other Detail keeps for Restore is kept here as well, one this Detail's search did not find too
      const kept = s.kept && !fromSearch(t.motion[i]);
      if (kept) t = { ...t, motion: t.motion.map((o, j) => (j === i ? { ...o, found: true } : o)) };
      const r = edits.remove(t, i, motionNames(t.motion)[i]);
      if (!r) return;
      t = r;
      const id = rows[i];
      rows = rows.filter((_, j) => j !== i);
      const { was, follows: _follows, rideOn: _rideOn, ...row } = t.removedRows?.[from]?.row ?? ({} as MotionGroup);
      const away1 = (was?.parked ?? []).filter((p) => p.at === away).flatMap((p) => (p.refs as { bodies?: number[] }).bodies ?? []);
      if (kept && row.bodies && !row.bodies.length && away1.length) {
        // none of it is here: it waits whole (`parkedRows`)
        const { at: place, label } = t.removedRows![from];
        const p = { at: away, refs: { row: { ...row, bodies: sorted(away1) }, at: place, ...(label ? { label } : {}) }, missing: sorted(away1) };
        const { removedRows, ...rest } = t;
        t = { ...rest, ...(removedRows!.length > 1 ? { removedRows: removedRows!.slice(0, -1) } : {}), parkedRows: [...(t.parkedRows ?? []), p] };
        parked.set(id, p);
        return;
      }
      if ((t.removedRows?.length ?? 0) > from) recs = [...recs, id];
    }
  }

  function find(s: Extract<AwayStep, { k: 'find' }>): void {
    const fm = t.foundMotion;
    if (!fm) return;
    const keep = t.motion.filter((g) => !g.found);
    const held = new Set([...keep.flatMap((g) => g.bodies), ...(t.notMoving ?? [])]);
    const r = landNumbered(t, { rows, recs, next }, (u, tag) => (s.list ? edits.landCarried(u, [], fm, fm.hood) : edits.land(u, tag(foundAgain(u.motion, fm.motion, held)), fm, u.hood && !u.hood.found ? u.hood : fm.hood)));
    // a row it gave that the copy did not have is the one it gave there
    const fresh = r.rows.map((id, i) => (id >= next ? i : -1)).filter((i) => i >= 0);
    const known = pairNos(
      s.rows.filter((x) => !r.rows.includes(x.id) && !r.recs.includes(x.id)).map((x) => ({ no: x.id, role: x.role, parts: here(x.parts) })),
      fresh.map((i) => r.t.motion[i]),
    );
    ({ recs, next } = r);
    // each turret found again has its turn on it, as it does there
    t = { ...r.t, motion: carryAims(r.t.motion, rememberAims([], t.motion)) };
    rows = r.rows.map((id, i) => known.get(fresh.indexOf(i)) ?? id);
  }

  function hood(to: HoodSetup | null, was: HoodSetup | undefined): void {
    if (!to) {
      t = edits.hood(t, undefined);
      return;
    }
    if (to.found) {
      const h = resetHood(t);
      if (h) t = edits.hood(t, h);
      return;
    }
    const partOf = (b: number): number | undefined => map.get(b)?.[0];
    const gears = to.gears?.map((g) => ({ ...g, bodies: here(g.bodies) })).filter((g) => g.bodies.length);
    const cur = t.hood;
    if (!cur || !was) {
      const { was: _was, ...h } = to;
      const pin = partOf(to.pin);
      const bodies = here(to.bodies);
      if (pin !== undefined && bodies.length && t.motion.some((g) => g.role === 'turret' && g.bodies.length)) t = edits.hood(t, editHood(h, { pin, bodies, gears: gears?.length ? gears : undefined }));
      else t = { ...t, parkedHood: { at: away, refs: h, missing: [...gone(to.bodies), ...(pin === undefined ? [to.pin] : [])] } };
      return;
    }
    const patch: Partial<HoodSetup> = {};
    for (const k of ['fileDeg', 'sign', 'lo', 'hi'] as const) if (to[k] !== was[k]) (patch as Record<string, unknown>)[k] = to[k];
    if (to.pin !== was.pin && partOf(to.pin) !== undefined) patch.pin = partOf(to.pin);
    if (JSON.stringify(to.gears) !== JSON.stringify(was.gears)) patch.gears = gears?.length ? gears : undefined;
    const now = new Set(to.bodies);
    const take = here(was.bodies.filter((b) => !now.has(b))).filter((a) => (src.get(a) ?? []).every((b) => !now.has(b)));
    const put = here(to.bodies.filter((b) => !was.bodies.includes(b)));
    const bodies = sorted([...cur.bodies.filter((b) => !take.includes(b)), ...put]);
    if (bodies.length && bodies.join() !== cur.bodies.join()) patch.bodies = bodies;
    if (Object.keys(patch).length) t = edits.hood(t, editHood(cur, patch));
  }
}

/** THE NOTE WITH ITS STEPS MADE TO THE COPY: what coming home would have done with them, done now (the same `replay`), so
 *  the two give the same. `away`: the Detail they were made at, whose bodies `map` takes to the copy's */
export function foldAway(n: Noted, away: number, map: BodyMap): Noted {
  if (!n.log.length) return n;
  const r = replay(trustOf(n.setup), n, away, map);
  const setup = { ...n.setup, motion: r.t.motion } as Record<string, unknown>;
  for (const k of TRUST_KEYS) {
    if (k === 'detailHome' || r.t[k] === undefined) delete setup[k];
    else setup[k] = r.t[k];
  }
  return { ...n, setup, log: [], done: r.done };
}

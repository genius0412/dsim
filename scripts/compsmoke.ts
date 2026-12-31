/**
 * Competition verification — `npm run test:comp`.
 *
 * The pure competition modules (`src/competition/`): qualification schedules, rankings, the
 * Competition Manual's ranking points and cards, alliance selection, playoff brackets, the
 * settings coercer and the log's words. All of them are functions of stored decisions (entries,
 * matches, selection actions) and a seed, so every case here is a function call and an assertion:
 * no DB, no sockets, no clock.
 *
 * What it guards is the part of a tournament nobody can see going wrong: an entry quietly playing
 * one match fewer, a partner repeated that did not need to be, a tie that advanced a series, a
 * placement handed to two alliances. Each of those would only surface as a complaint after the
 * event. The brackets are played to completion from `next` alone, at every size and format, the
 * way the server will drive them.
 *
 * Kept out of `npm test` on purpose: a red `npm test` must keep meaning "physics broke".
 */
import { QUAL_MATCHES_MAX, drawBalanced, drawRoundRobin, drawSwissRound, roundRobinMatches, scheduleQuality } from '../src/competition/schedule';
import { computeRankings, effectiveDq, matchRp, seedOrder, tbValue } from '../src/competition/rankings';
import { applySelection, selectionState, serpentineAlliances, type Selection } from '../src/competition/selection';
import { bracketState, buildBracket, seedPositions } from '../src/competition/bracket';
import { hash32, mulberry32 } from '../src/competition/rng';
import {
  CM_TABLES,
  bonusEarned,
  cmTable,
  coerceFacts,
  effectiveRanking,
  levelsOf,
  measureOf,
  tiebreakersFor,
  unreachableBonus,
} from '../src/competition/manual';
import { DEFAULT_SETTINGS, coerceCompSettings } from '../src/competition/settings';
import {
  BONUS_LABEL,
  LEVEL_LABEL,
  MEASURE_LABEL,
  TIEBREAK_COL,
  TIEBREAK_LABEL,
  bonusRule,
  logLine,
  tiebreakLine,
} from '../src/competition/copy';
import { BB_PTS, BB_RP } from '../src/games/biobuzz/config';
import { PTS_BASE_FULL, PTS_LEAVE, PTS_PATTERN } from '../src/config';
import type { GameId } from '../src/games/types';
import type {
  AllianceFacts,
  BracketFormat,
  CompEntryCore,
  CompFormat,
  CompMatchCore,
  EntryStatus,
  PlayoffAlliance,
  RankRow,
  ResolvedRanking,
  RpSettings,
  SelectionAction,
  SeriesSpec,
  Tiebreaker,
  Winner,
} from '../src/competition/types';
import { TIEBREAKERS } from '../src/competition/types';
import { entryActionRefusal } from '../server/competitions';
import { readFileSync } from 'node:fs';

let failures = 0;
let checks = 0;
function check(name: string, ok: boolean, detail = ''): void {
  checks++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
  if (!ok) failures++;
}
const J = JSON.stringify;
const ids = (n: number, from = 1): number[] => Array.from({ length: n }, (_, i) => i + from);
const throws = (f: () => unknown): string | null => {
  try {
    f();
    return null;
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
};

// =============================================================================================
// rng
// =============================================================================================
{
  const a = mulberry32(42);
  const b = mulberry32(42);
  const xs = Array.from({ length: 5 }, () => a());
  const ys = Array.from({ length: 5 }, () => b());
  check('comp rng: mulberry32 is deterministic', J(xs) === J(ys));
  check('comp rng: mulberry32 stays in [0, 1)', xs.every((x) => x >= 0 && x < 1));
  check('comp rng: hash32 is stable and unsigned', hash32(7, 'x') === hash32(7, 'x') && hash32(7, 'x') >= 0 && Number.isInteger(hash32(7, 'x')));
  check('comp rng: hash32 separates parts', hash32(1, 23) !== hash32(12, 3));
}

// =============================================================================================
// balanced schedules
// =============================================================================================
{
  // THE GRID: every shape an organizer can pick, counted exactly
  const ns = [2, 3, 4, 5, 7, 8, 9, 12, 17, 24, 33, 64];
  for (const per of [1, 2] as const) {
    for (const n of ns) {
      if (n < 2 * per) continue;
      for (const m of [1, 3, 5, 8]) {
        const tag = `n=${n} ${per === 2 ? '2v2' : '1v1'} m=${m}`;
        const ents = ids(n, 101);
        const s = drawBalanced(ents, per, m, 1, 1000 + n * 10 + m);
        const q = scheduleQuality(s, per);
        const k = 2 * per;
        const M = Math.ceil((n * m) / k);
        const spare = M * k - n * m;
        const counts = ents.map((e) => q.appearances.get(e) ?? 0);
        check(`comp schedule: ${tag} — every entry plays exactly ${m} counted`, counts.every((c) => c === m), J(counts));
        const sur = new Map<number, number>();
        for (const mt of s) for (const sl of [...mt.red, ...mt.blue]) if (sl.surrogate) sur.set(sl.entry, (sur.get(sl.entry) ?? 0) + 1);
        check(
          `comp schedule: ${tag} — ${M} matches, ${spare} surrogates, at most one each`,
          s.length === M && q.surrogates === spare && [...sur.values()].every((c) => c === 1),
          J({ matches: s.length, surrogates: q.surrogates, spare }),
        );
        check(
          `comp schedule: ${tag} — no entry twice in a match, every alliance full`,
          q.duplicates === 0 && s.every((mt) => mt.red.length === per && mt.blue.length === per),
        );
        const rounds = s.map((mt) => mt.round);
        check(
          `comp schedule: ${tag} — rounds run 1…${m}, never decreasing`,
          rounds[0] === 1 && rounds[rounds.length - 1] === m && rounds.every((r, i) => i === 0 || r >= rounds[i - 1]),
          rounds.join(''),
        );
      }
    }
  }
}
{
  // DETERMINISM: the server stores the seed, and a re-draw must reproduce the schedule
  const a = drawBalanced(ids(17), 2, 5, 1, 99);
  const b = drawBalanced(ids(17), 2, 5, 1, 99);
  const c = drawBalanced(ids(17), 2, 5, 1, 100);
  check('comp schedule: same seed ⇒ identical schedule', J(a) === J(b));
  check('comp schedule: different seed ⇒ different schedule', J(a) !== J(c));
  const d = drawBalanced(ids(9), 1, 3, 1, 5);
  const e = drawBalanced(ids(9), 1, 3, 1, 5);
  check('comp schedule: same seed ⇒ identical (1v1, surrogates)', J(d) === J(e));
}
{
  // QUALITY where the numbers allow perfection, over several seeds
  for (const seed of [1, 2, 3, 4, 5]) {
    const s = drawBalanced(ids(16), 2, 5, 1, seed);
    const q = scheduleQuality(s, 2);
    check(`comp schedule: 16 entries 2v2 ×5 seed ${seed} — no repeated partner`, q.partnerRepeats === 0, `${q.partnerRepeats}`);
    check(`comp schedule: 16 entries 2v2 ×5 seed ${seed} — no back-to-back (minGap 1)`, q.backToBack === 0, `${q.backToBack}`);
    const s4 = drawBalanced(ids(16), 2, 4, 1, seed);
    const q4 = scheduleQuality(s4, 2);
    check(`comp schedule: 16 entries 2v2 ×4 seed ${seed} — colour imbalance ≤ 1`, q4.maxColorImbalance <= 1, `${q4.maxColorImbalance}`);
    const s1 = drawBalanced(ids(16), 1, 4, 1, seed);
    const q1 = scheduleQuality(s1, 1);
    check(
      `comp schedule: 16 entries 1v1 ×4 seed ${seed} — colour ≤ 1, no back-to-back, no repeated opponent`,
      q1.maxColorImbalance <= 1 && q1.backToBack === 0 && q1.opponentRepeats === 0,
      J({ col: q1.maxColorImbalance, b2b: q1.backToBack, opp: q1.opponentRepeats }),
    );
  }
  const big = drawBalanced(ids(24), 2, 5, 1, 7);
  const qb = scheduleQuality(big, 2);
  check('comp schedule: 24 entries 2v2 ×5 — no repeated partner or opponent, no back-to-back', qb.partnerRepeats === 0 && qb.opponentRepeats === 0 && qb.backToBack === 0, J(qb, (_k, v) => (v instanceof Map ? undefined : v)));
  const g2 = drawBalanced(ids(32), 2, 5, 2, 7);
  const lists = new Map<number, number[]>();
  g2.forEach((mt, i) => {
    for (const sl of [...mt.red, ...mt.blue]) lists.set(sl.entry, [...(lists.get(sl.entry) ?? []), i]);
  });
  let closest = Infinity;
  for (const l of lists.values()) for (let i = 1; i < l.length; i++) closest = Math.min(closest, l[i] - l[i - 1] - 1);
  check('comp schedule: 32 entries 2v2, minGap 2 — every gap is at least 2 matches', closest >= 2, `closest ${closest}`);
}
{
  // FOUR ENTRIES IN 2v2: every match is the same four, so partners can only rotate — evenly
  for (const m of [3, 6, 7]) {
    const s = drawBalanced(ids(4), 2, m, 1, 3);
    const pc = new Map<string, number>();
    for (const mt of s) for (const side of [mt.red, mt.blue]) {
      const [a, b] = [side[0].entry, side[1].entry].sort((x, y) => x - y);
      pc.set(`${a},${b}`, (pc.get(`${a},${b}`) ?? 0) + 1);
    }
    const counts = ['1,2', '1,3', '1,4', '2,3', '2,4', '3,4'].map((k) => pc.get(k) ?? 0);
    check(`comp schedule: 4 entries 2v2 ×${m} — partners rotate evenly`, Math.max(...counts) - Math.min(...counts) <= 1, J(counts));
    check(`comp schedule: 4 entries 2v2 ×${m} — every match holds all four`, s.every((mt) => new Set([...mt.red, ...mt.blue].map((x) => x.entry)).size === 4));
  }
}
{
  check('comp schedule: 3 entries in 2v2 is refused in plain English', throws(() => drawBalanced(ids(3), 2, 5, 1, 1)) === 'Needs at least 4 entries.');
  check('comp schedule: 1 entry in 1v1 is refused', throws(() => drawBalanced(ids(1), 1, 5, 1, 1)) === 'Needs at least 2 entries.');
  check('comp schedule: zero matches per entry is refused', throws(() => drawBalanced(ids(8), 1, 0, 1, 1)) !== null);
  check('comp schedule: a repeated entry is refused', throws(() => drawBalanced([1, 2, 2, 3], 1, 2, 1, 1)) !== null);
}
{
  // RUNTIME: the largest event the capacity limit allows a 2v2 to schedule
  const t = performance.now();
  const s = drawBalanced(ids(128), 2, 12, 1, 2026);
  const ms = performance.now() - t;
  const q = scheduleQuality(s, 2);
  check('comp schedule: 128 entries 2v2 ×12 draws in under 2 s', ms < 2000, `${ms.toFixed(0)} ms`);
  console.log(`      128 × 12 (2v2): ${ms.toFixed(0)} ms, ${s.length} matches, partner repeats ${q.partnerRepeats}, opponent repeats ${q.opponentRepeats}, back-to-back ${q.backToBack}, colour ≤ ${q.maxColorImbalance}`);
  check('comp schedule: 128 entries 2v2 ×12 — every entry 12, no duplicates', [...q.appearances.values()].every((c) => c === 12) && q.appearances.size === 128 && q.duplicates === 0);
}

// =============================================================================================
// round robin
// =============================================================================================
{
  for (let n = 2; n <= 13; n++) {
    for (const cycles of [1, 2, 3]) {
      const ents = ids(n, 11);
      const s = drawRoundRobin(ents, cycles, n * 7 + cycles);
      const N = n % 2 ? n + 1 : n;
      const perCycle = N - 1;
      const tag = `n=${n} ×${cycles}`;
      check(
        `comp roundrobin: ${tag} — ${(cycles * n * (n - 1)) / 2} matches over ${cycles * perCycle} rounds`,
        s.length === (cycles * n * (n - 1)) / 2 && Math.max(...s.map((m) => m.round)) === cycles * perCycle,
      );
      let pairsOk = true;
      let roundsOk = true;
      let byesOk = true;
      let colourOk = true;
      let swapOk = true;
      const firstColour = new Map<string, number>();
      for (let c = 0; c < cycles; c++) {
        const inCycle = s.filter((m) => m.round > c * perCycle && m.round <= (c + 1) * perCycle);
        const seen = new Map<string, number>();
        const col = new Map<number, number>();
        const sat = new Map<number, number>();
        for (let r = c * perCycle + 1; r <= (c + 1) * perCycle; r++) {
          const inRound = inCycle.filter((m) => m.round === r);
          const who = inRound.flatMap((m) => [m.red[0].entry, m.blue[0].entry]);
          if (new Set(who).size !== who.length) roundsOk = false;
          const out = ents.filter((e) => !who.includes(e));
          if (out.length !== n % 2) byesOk = false;
          for (const e of out) sat.set(e, (sat.get(e) ?? 0) + 1);
        }
        for (const m of inCycle) {
          const a = m.red[0].entry;
          const b = m.blue[0].entry;
          const key = a < b ? `${a},${b}` : `${b},${a}`;
          seen.set(key, (seen.get(key) ?? 0) + 1);
          col.set(a, (col.get(a) ?? 0) + 1);
          col.set(b, (col.get(b) ?? 0) - 1);
          if (c === 0) firstColour.set(key, a);
          else if (c === 1 && firstColour.get(key) !== b) swapOk = false;
        }
        if (seen.size !== (n * (n - 1)) / 2 || [...seen.values()].some((v) => v !== 1)) pairsOk = false;
        if (ents.some((e) => Math.abs(col.get(e) ?? 0) > 1)) colourOk = false;
        if (n % 2 === 1 && ents.some((e) => sat.get(e) !== 1)) byesOk = false;
      }
      check(`comp roundrobin: ${tag} — every pair meets exactly once per cycle`, pairsOk);
      check(`comp roundrobin: ${tag} — nobody plays twice in a round`, roundsOk);
      check(`comp roundrobin: ${tag} — ${n % 2 ? 'one bye per round, one per entry per cycle' : 'no byes'}`, byesOk);
      check(`comp roundrobin: ${tag} — red/blue differ by at most 1 per cycle`, colourOk);
      if (cycles >= 2) {
        check(`comp roundrobin: ${tag} — the second cycle swaps every colour`, swapOk);
        const tot = new Map<number, number>();
        for (const m of s.filter((x) => x.round <= 2 * perCycle)) {
          tot.set(m.red[0].entry, (tot.get(m.red[0].entry) ?? 0) + 1);
          tot.set(m.blue[0].entry, (tot.get(m.blue[0].entry) ?? 0) - 1);
        }
        check(`comp roundrobin: ${tag} — two cycles balance colours exactly`, ents.every((e) => (tot.get(e) ?? 0) === 0));
      }
    }
  }
  check('comp roundrobin: same seed ⇒ identical', J(drawRoundRobin(ids(9), 2, 5)) === J(drawRoundRobin(ids(9), 2, 5)));
  check('comp roundrobin: different seed ⇒ different', J(drawRoundRobin(ids(9), 1, 5)) !== J(drawRoundRobin(ids(9), 1, 6)));
  check('comp roundrobin: 1 entry is refused', throws(() => drawRoundRobin([1], 1, 1)) === 'Needs at least 2 entries.');
  // the count the server refuses a schedule on is the count the draw makes, without drawing it
  check(
    'comp roundrobin: roundRobinMatches is the size of the draw, at every size and cycle count tried',
    [2, 3, 9, 16, 33].every((n) => [1, 2, 3].every((c) => roundRobinMatches(n, c) === drawRoundRobin(ids(n), c, 7).length)),
  );
  check(
    'comp roundrobin: the cap (1,600) takes 57 entries over one cycle, 40 over two and 33 over three, and one more of each is over; 64 entries are 2,016',
    QUAL_MATCHES_MAX === 1600 &&
      roundRobinMatches(57, 1) <= 1600 && roundRobinMatches(58, 1) > 1600 &&
      roundRobinMatches(40, 2) <= 1600 && roundRobinMatches(41, 2) > 1600 &&
      roundRobinMatches(33, 3) <= 1600 && roundRobinMatches(34, 3) > 1600 &&
      roundRobinMatches(64, 1) === 2016,
  );
  check('comp balanced / swiss: the largest schedule the settings allow (256 entries, 12 matches each: 1,536) is under the cap', (256 * 12) / 2 <= QUAL_MATCHES_MAX);
}

// =============================================================================================
// swiss
// =============================================================================================
/** the fewest rematches any pairing of `list` can have (brute force; small lists only) */
function minRematches(list: number[], met: Set<string>): number {
  if (list.length === 0) return 0;
  const [a, ...rest] = list;
  let best = Infinity;
  for (let i = 0; i < rest.length; i++) {
    const b = rest[i];
    const cost = met.has(a < b ? `${a},${b}` : `${b},${a}`) ? 1 : 0;
    best = Math.min(best, cost + minRematches([...rest.slice(0, i), ...rest.slice(i + 1)], met));
  }
  return best;
}
for (const n of [6, 7, 8]) {
  const ents = ids(n, 1);
  const rand = mulberry32(n * 31);
  const points = new Map<number, number>(ents.map((e) => [e, 0]));
  const colors = new Map<number, { red: number; blue: number }>();
  const played: [number, number][] = [];
  const met = new Set<string>();
  const byes: number[] = [];
  let noRematchEarly = true;
  let fewest = true;
  let colourRule = true;
  let inferredSame = true;
  let byeRule = true;
  let allPlay = true;
  const rounds = n + 1;
  for (let round = 1; round <= rounds; round++) {
    const ranking = ents.slice().sort((a, b) => points.get(b)! - points.get(a)! || hash32(9, b) - hash32(9, a));
    const res = drawSwissRound(round, ranking, played, colors, 9, byes);
    const inferred = drawSwissRound(round, ranking, played, colors, 9);
    if (J(res) !== J(inferred)) inferredSame = false;
    if (n % 2 === 1) {
      const expected = [...ranking].reverse().find((e) => !byes.includes(e)) ?? ranking[ranking.length - 1];
      if (res.bye !== expected) byeRule = false;
      if (res.bye != null) byes.push(res.bye);
    } else if (res.bye !== null) byeRule = false;
    const who = res.matches.flatMap((m) => [m.red[0].entry, m.blue[0].entry]);
    if (who.length + (res.bye == null ? 0 : 1) !== n || new Set(who).size !== who.length) allPlay = false;
    let rematches = 0;
    for (const m of res.matches) {
      const a = m.red[0].entry;
      const b = m.blue[0].entry;
      if (met.has(a < b ? `${a},${b}` : `${b},${a}`)) rematches++;
      const ra = colors.get(a)?.red ?? 0;
      const rb = colors.get(b)?.red ?? 0;
      if (ra > rb || (ra === rb && ranking.indexOf(a) > ranking.indexOf(b))) colourRule = false;
      if (m.round !== round) colourRule = false;
    }
    const pool = ranking.filter((e) => e !== res.bye);
    if (rematches !== minRematches(pool, met)) fewest = false;
    if (round <= 5 && rematches > 0) noRematchEarly = false;
    for (const m of res.matches) {
      const a = m.red[0].entry;
      const b = m.blue[0].entry;
      played.push([a, b]);
      met.add(a < b ? `${a},${b}` : `${b},${a}`);
      colors.set(a, { red: (colors.get(a)?.red ?? 0) + 1, blue: colors.get(a)?.blue ?? 0 });
      colors.set(b, { red: colors.get(b)?.red ?? 0, blue: (colors.get(b)?.blue ?? 0) + 1 });
      const r = rand();
      if (r < 0.45) points.set(a, points.get(a)! + 2);
      else if (r < 0.9) points.set(b, points.get(b)! + 2);
      else {
        points.set(a, points.get(a)! + 1);
        points.set(b, points.get(b)! + 1);
      }
    }
  }
  check(`comp swiss: ${n} entries — no rematch in the first 5 rounds`, noRematchEarly);
  check(`comp swiss: ${n} entries — every round has the fewest rematches possible (${rounds} rounds, brute-forced)`, fewest);
  check(`comp swiss: ${n} entries — everyone plays once a round (bar the bye)`, allPlay);
  check(`comp swiss: ${n} entries — red to fewer reds, ties to the higher rank`, colourRule);
  check(`comp swiss: ${n} entries — byes inferred from colour counts match the explicit list`, inferredSame);
  if (n % 2 === 1) {
    check(`comp swiss: ${n} entries — the bye goes to the lowest-ranked entry without one`, byeRule);
    const firstN = byes.slice(0, n);
    check(`comp swiss: ${n} entries — ${n} rounds give ${n} different byes`, new Set(firstN).size === n, J(byes));
  } else check(`comp swiss: ${n} entries — no bye with an even count`, byeRule);
}

// =============================================================================================
// rankings
// =============================================================================================
let mid = 1;
const ent = (id: number, status: EntryStatus = 'registered', seed: number | null = null, registeredAt = id): CompEntryCore => ({ id, status, seed, registeredAt });
const done = (
  red: (number | { entry: number; surrogate: true })[],
  blue: (number | { entry: number; surrogate: true })[],
  r: { red: number | null; blue: number | null; redFoul?: number; blueFoul?: number; winner?: Winner },
  extra: Partial<CompMatchCore> = {},
): CompMatchCore => {
  const winner: Winner = r.winner ?? (r.red! > r.blue! ? 'red' : r.red! < r.blue! ? 'blue' : 'tie');
  const slot = (x: number | { entry: number; surrogate: true }) => (typeof x === 'number' ? { entry: x } : x);
  const id = mid++;
  return {
    id,
    stage: 'qual',
    round: 1,
    number: id,
    series: null,
    red: red.map(slot),
    blue: blue.map(slot),
    status: 'done',
    result: { red: r.red, blue: r.blue, redFoul: r.redFoul ?? 0, blueFoul: r.blueFoul ?? 0, winner, source: r.red == null ? 'forfeit' : 'played' },
    dq: [],
    ...extra,
  };
};
/** the organizer's scheme: win/tie/loss and tiebreakers, no bonus RPs, DQ matches out of the averages */
const CUSTOM: RpSettings = { scheme: 'custom', level: 'event', thresholds: {} };
const PTS: ResolvedRanking = effectiveRanking({ points: { win: 2, tie: 1, loss: 0 }, tiebreakers: ['avgNoFoul', 'highScore', 'avgMargin'], rp: CUSTOM }, 'decode');
/** the manual's table for a game, at a level (custom thresholds optional) */
const CM = (game: GameId, level: RpSettings['level'] = 'event', thresholds: Record<string, number> = {}): ResolvedRanking =>
  effectiveRanking({ points: { win: 2, tie: 1, loss: 0 }, tiebreakers: [], rp: { scheme: 'cm', level, thresholds } }, game);
const both = (red: AllianceFacts, blue: AllianceFacts = {}): Record<'red' | 'blue', AllianceFacts> => ({ red, blue });
const row = (rows: RankRow[], e: number): RankRow | undefined => rows.find((r) => r.entry === e);
{
  // 2v2: entries 1–4, plus a surrogate 5
  const entries = [1, 2, 3, 4, 5, 6].map((i) => ent(i));
  const matches = [
    done([1, 2], [3, 4], { red: 100, blue: 80, redFoul: 10, blueFoul: 5 }), // 1,2 win
    done([1, 3], [2, 4], { red: 50, blue: 50 }), // tie
    done([1, 4], [2, { entry: 5, surrogate: true }], { red: 30, blue: 60, blueFoul: 20 }), // 1,4 lose; 5 is a surrogate
    done([3, 5], [4, 2], { red: null, blue: null, winner: 'red' }), // forfeit: 3,5 win
    done([1, 2], [3, 4], { red: 999, blue: 0 }, { status: 'scheduled', result: null }), // not played
    done([1, 2], [3, 4], { red: 999, blue: 0 }, { status: 'void' }), // voided
    done([1, 2], [3, 4], { red: 999, blue: 0 }, { stage: 'playoff' }), // not a qual
  ];
  const rows = computeRankings(entries, matches, PTS, 1);
  const r1 = row(rows, 1)!;
  check('comp rankings: W-T-L and RP add up', r1.played === 3 && r1.wins === 1 && r1.ties === 1 && r1.losses === 1 && r1.rp === 3, J(r1));
  check('comp rankings: ranking score is RP per match played', r1.rs === 1);
  check('comp rankings: only done qual matches with a result count', row(rows, 2)!.played === 4);
  const r5 = row(rows, 5)!;
  check('comp rankings: a surrogate appearance does not count', r5.played === 1 && r5.wins === 1 && r5.rp === 2, J(r5));
  const r3 = row(rows, 3)!;
  check('comp rankings: a forfeit counts for W-L-T and RP but not for scored', r3.played === 3 && r3.scored === 2 && r3.wins === 1 && r3.rp === 3, J(r3));
  check('comp rankings: averages come from scored matches only', r3.avgScore === (80 + 50) / 2 && r3.highScore === 80, J(r3));
  check(
    'comp rankings: no-foul subtracts the fouls the alliance was GIVEN',
    r1.avgNoFoul === (100 - 10 + 50 + 30) / 3 && r1.avgScore === (100 + 50 + 30) / 3,
    J(r1),
  );
  const r2 = row(rows, 2)!;
  check('comp rankings: margin and fouls given away use the opponent side', r2.avgMargin === (20 + 0 + 30) / 3 && r2.avgFouls === (5 + 0 + 0) / 3, J(r2));
  check('comp rankings: ranks are 1…n with no shared places', rows.map((r) => r.rank).join(',') === ids(rows.length).join(','));
  check('comp rankings: an entry that played nothing ranks after every entry that did', rows[rows.length - 1].entry === 6 && rows[rows.length - 1].played === 0);
}
{
  // DQ in a match: no RP, recorded as a loss, still played; the partner is unaffected
  const entries = [1, 2, 3, 4].map((i) => ent(i));
  const matches = [done([1, 2], [3, 4], { red: 90, blue: 40 }, { dq: [1] })];
  const rows = computeRankings(entries, matches, PTS, 1);
  const a = row(rows, 1)!;
  const b = row(rows, 2)!;
  check('comp rankings: an entry DQ’d in a match takes 0 RP and a loss', a.rp === 0 && a.losses === 1 && a.wins === 0 && a.played === 1, J(a));
  check('comp rankings: …and under custom that match is not in its score averages', a.scored === 0 && a.avgScore === 0 && a.dqs === 1);
  check('comp rankings: …while its partner keeps the win', b.rp === 2 && b.wins === 1 && b.scored === 1);
}
{
  // STATUS: disqualified last whatever it scored; withdrawn kept if it played; others left out
  const entries = [ent(1, 'disqualified'), ent(2), ent(3), ent(4, 'withdrawn'), ent(5, 'withdrawn'), ent(6, 'waitlist'), ent(7, 'pending')];
  const matches = [done([1], [2], { red: 100, blue: 0 }), done([1], [3], { red: 100, blue: 0 }), done([4], [3], { red: 10, blue: 0 })];
  const rows = computeRankings(entries, matches, PTS, 1);
  check('comp rankings: a disqualified entry ranks last, flagged', rows[rows.length - 1].entry === 1 && rows[rows.length - 1].disqualified, J(rows.map((r) => r.entry)));
  check('comp rankings: a withdrawn entry that played stays in the table', row(rows, 4) != null);
  check('comp rankings: a withdrawn entry that never played is left out', row(rows, 5) == null);
  check('comp rankings: waitlisted and pending entries are never ranked', row(rows, 6) == null && row(rows, 7) == null);
}
{
  // EACH TIEBREAKER DECIDES. Two entries on the same ranking score; in scenario A entry 1 is
  // better on the tiebreaker, in scenario B entry 2 is. The coin is fixed per entry, so if the
  // better one ranks first in BOTH, the tiebreaker decided it and not the coin.
  type Line = { own: number; opp: number; given?: number; gave?: number; result?: Winner; facts?: AllianceFacts };
  const scen: Record<Tiebreaker, [Line[], Line[]]> = {
    avgNoFoul: [[{ own: 90, opp: 0 }], [{ own: 100, opp: 0, given: 30 }]],
    avgScore: [[{ own: 100, opp: 0 }], [{ own: 90, opp: 0 }]],
    highScore: [[{ own: 80, opp: 0 }, { own: 10, opp: 0 }], [{ own: 50, opp: 0 }, { own: 50, opp: 0 }]],
    avgMargin: [[{ own: 60, opp: 0 }], [{ own: 100, opp: 90 }]],
    wins: [[{ own: 50, opp: 0 }, { own: 0, opp: 50 }], [{ own: 10, opp: 10, result: 'tie' }, { own: 10, opp: 10, result: 'tie' }]],
    fewestFouls: [[{ own: 50, opp: 0, gave: 0 }], [{ own: 50, opp: 0, gave: 20 }]],
    // the measured ones: averaged over the matches that report the measure
    avgAuto: [[{ own: 50, opp: 0, facts: { auto: 30 } }], [{ own: 50, opp: 0, facts: { auto: 10 } }]],
    avgBase: [[{ own: 50, opp: 0, facts: { base: 20 } }, { own: 50, opp: 0 }], [{ own: 50, opp: 0, facts: { base: 5 } }, { own: 50, opp: 0, facts: { base: 25 } }]],
    avgTips: [[{ own: 50, opp: 0, facts: { tips: 3 } }], [{ own: 50, opp: 0, facts: { tips: 0 } }]],
    avgAscent: [[{ own: 50, opp: 0, facts: { ascent: 15 } }], [{ own: 50, opp: 0 }]],
  };
  check('comp rankings: the tiebreaker scenarios cover every tiebreaker', TIEBREAKERS.every((t) => scen[t] !== undefined) && Object.keys(scen).length === TIEBREAKERS.length);
  for (const t of Object.keys(scen) as Tiebreaker[]) {
    const [better, worse] = scen[t];
    for (const flip of [false, true]) {
      const lines: [number, Line[]][] = flip ? [[1, worse], [2, better]] : [[1, better], [2, worse]];
      const matches: CompMatchCore[] = [];
      let opp = 100;
      for (const [e, ls] of lines) {
        for (const l of ls) {
          const winner: Winner = l.result ?? (l.own > l.opp ? 'red' : l.own < l.opp ? 'blue' : 'tie');
          matches.push(done([e], [opp++], { red: l.own, blue: l.opp, redFoul: l.given ?? 0, blueFoul: l.gave ?? 0, winner }, l.facts ? { facts: both(l.facts) } : {}));
        }
      }
      const entries = [1, 2, ...ids(opp - 100, 100)].map((i) => ent(i));
      const ranking: ResolvedRanking = { ...PTS, tiebreakers: [t], measures: ['auto', 'base', 'tips', 'ascent'] };
      const rows = computeRankings(entries, matches, ranking, 77);
      const a = row(rows, 1)!;
      const b = row(rows, 2)!;
      const want = flip ? 2 : 1;
      const first = a.rank < b.rank ? 1 : 2;
      check(`comp rankings: tiebreaker ${t} decides (${flip ? 'entry 2' : 'entry 1'} better)`, a.rs === b.rs && first === want, J({ a, b }));
    }
  }
}
{
  // THE COIN: a full tie is settled by hash32(seed, entry), the same on every read
  const entries = ids(20).map((i) => ent(i));
  const r1 = computeRankings(entries, [], PTS, 5);
  const r2 = computeRankings(entries, [], PTS, 5);
  const r3 = computeRankings(entries, [], PTS, 6);
  const expect = ids(20).sort((a, b) => hash32(5, b) - hash32(5, a));
  check('comp rankings: a full tie falls to the coin, higher hash first', J(r1.map((r) => r.entry)) === J(expect));
  check('comp rankings: the coin is deterministic', J(r1) === J(r2));
  check('comp rankings: a different seed tosses a different coin', J(r1.map((r) => r.entry)) !== J(r3.map((r) => r.entry)));
}
{
  // SEEDING ORDER
  const entries = [ent(1, 'registered', null, 50), ent(2, 'registered', 2, 10), ent(3, 'registered', 1, 30), ent(4, 'withdrawn'), ent(5, 'registered', null, 20), ent(6, 'registered', null, 20), ent(7)];
  check('comp seeding: no rankings ⇒ manual seed, then registration order, then id', J(seedOrder(entries, null)) === J([3, 2, 7, 5, 6, 1]), J(seedOrder(entries, null)));
  const rows = computeRankings(entries, [done([1], [7], { red: 10, blue: 0 }), done([5], [6], { red: 10, blue: 0 })], PTS, 1);
  const order = seedOrder(entries, rows);
  check('comp seeding: ranked entries that played first, by rank; the rest after', J(order.slice(0, 4)) === J(rows.filter((r) => r.played > 0).map((r) => r.entry)) && J(order.slice(4)) === J([3, 2]), J(order));
  check('comp seeding: only registered entries are eligible', !order.includes(4));
}

// =============================================================================================
// ranking points — the Competition Manual tables (`manual.ts`)
// =============================================================================================
{
  const d = cmTable('decode')!;
  const b = cmTable('biobuzz')!;
  const c = cmTable('chain')!;
  const th = (t: typeof d, id: string) => {
    const x = t.bonus.find((y) => y.id === id)!.thresholds;
    return [x.event, x.regional, x.championship];
  };
  check(
    'comp manual: DECODE thresholds 16/21/21, 36/42/67, 18/22/22',
    J(th(d, 'movement')) === J([16, 21, 21]) && J(th(d, 'goal')) === J([36, 42, 67]) && J(th(d, 'pattern')) === J([18, 22, 22]),
    J(d.bonus),
  );
  check('comp manual: DECODE win 3, tie 1, loss 0; no-foul, BASE, AUTO', d.win === 3 && d.tie === 1 && d.loss === 0 && J(d.tiebreakers) === J(['avgNoFoul', 'avgBase', 'avgAuto']));
  check(
    'comp manual: BIOBUZZ 16 / 4 / 7, regional and championship TBA',
    J(th(b, 'swarm')) === J([16, null, null]) && J(th(b, 'pollinator1')) === J([4, null, null]) && J(th(b, 'pollinator2')) === J([7, null, null]),
  );
  check(
    'comp manual: BIOBUZZ agrees with the sim’s BB_RP (thresholds, win, tie)',
    th(b, 'swarm')[0] === BB_RP.swarm && th(b, 'pollinator1')[0] === BB_RP.pollinator1 && th(b, 'pollinator2')[0] === BB_RP.pollinator2 && b.win === BB_RP.win && b.tie === BB_RP.tie,
  );
  check('comp manual: BIOBUZZ no-foul, TIPS, AUTO', J(b.tiebreakers) === J(['avgNoFoul', 'avgTips', 'avgAuto']));
  const bbOne = BB_PTS.leave + BB_PTS.parkAuto + BB_PTS.parkTele;
  check('comp manual: BIOBUZZ one robot’s SWARM most is LEAVE + both PARKs = 13', b.bonus.find((x) => x.id === 'swarm')!.perRobotMax === bbOne && bbOne === 13);
  check('comp manual: BIOBUZZ SWARM measure max is two robots’ worth', measureOf('biobuzz', 'swarm')!.max === 2 * bbOne);
  const dcOne = PTS_LEAVE + PTS_BASE_FULL;
  check('comp manual: DECODE one robot’s MOVEMENT most is LEAVE + full BASE = 13', d.bonus.find((x) => x.id === 'movement')!.perRobotMax === dcOne && dcOne === 13);
  check('comp manual: DECODE PATTERN measure max is 9 RAMP indices × 2 assessments', measureOf('decode', 'pattern')!.max === 9 * PTS_PATTERN * 2);
  check('comp manual: Chain 2/1/0 with no bonus RP; AUTO, ASCENT, high score', c.win === 2 && c.tie === 1 && c.loss === 0 && c.bonus.length === 0 && J(c.tiebreakers) === J(['avgAuto', 'avgAscent', 'highScore']));
  let within = true;
  let known = true;
  for (const [game, t] of Object.entries(CM_TABLES) as [GameId, typeof d][]) {
    for (const x of t.bonus) {
      const m = measureOf(game, x.measure);
      if (!m) known = false;
      for (const v of [x.thresholds.event, x.thresholds.regional, x.thresholds.championship]) if (v !== null && (!m || v > m.max || v < 1)) within = false;
      if (x.awardFact && !measureOf(game, x.awardFact)) known = false;
    }
    for (const tb of t.tiebreakers) if (!tiebreakersFor(game, [tb]).length) known = false;
    if (t.game !== game) known = false;
  }
  check('comp manual: every published threshold is within [1, its measure’s max]', within);
  check('comp manual: every bonus measure, award flag and tiebreaker is one the game reports', known);
  check(
    'comp manual: levels per game (TBA columns are not offered; custom only with a bonus)',
    J(levelsOf('decode')) === J(['event', 'regional', 'championship', 'custom']) && J(levelsOf('biobuzz')) === J(['event', 'custom']) && J(levelsOf('chain')) === J(['event']),
    J([levelsOf('decode'), levelsOf('biobuzz'), levelsOf('chain')]),
  );
  check(
    'comp manual: rulings exist only where the manual has them (DECODE PATTERN award + deny, GOAL deny)',
    J(Object.values(CM_TABLES).flatMap((t) => t!.bonus.filter((x) => x.award || x.deny).map((x) => `${x.id}:${x.award ? 'a' : ''}${x.deny ? 'd' : ''}`))) === J(['goal:d', 'pattern:ad']),
  );
}
{
  // effectiveRanking: what a competition actually applies
  const dc = CM('decode');
  check('comp manual: cm DECODE resolves the event column', J(dc.bonus.map((x) => [x.id, x.threshold])) === J([['movement', 16], ['goal', 36], ['pattern', 18]]) && dc.win === 3 && dc.source !== null);
  check('comp manual: cm DECODE at regional', J(CM('decode', 'regional').bonus.map((x) => x.threshold)) === J([21, 42, 22]));
  check('comp manual: cm DECODE at championship', J(CM('decode', 'championship').bonus.map((x) => x.threshold)) === J([21, 67, 22]));
  check('comp manual: custom level reads the organizer’s, the rest default to the event column', J(CM('decode', 'custom', { movement: 13 }).bonus.map((x) => x.threshold)) === J([13, 36, 18]));
  check('comp manual: the internal G417 flag is not a measure the referee types', !dc.measures.includes('patternAward') && dc.measures.includes('auto'));
  const custom = effectiveRanking({ points: { win: 5, tie: 2, loss: 1 }, tiebreakers: ['wins', 'avgTips', 'avgAuto'], rp: CUSTOM }, 'decode');
  check('comp manual: custom takes the organizer’s points, no bonus, its tiebreakers the game can rank by', custom.win === 5 && custom.tie === 2 && custom.loss === 1 && custom.bonus.length === 0 && J(custom.tiebreakers) === J(['wins', 'avgAuto']));
  const legacy = effectiveRanking({ points: { win: 2, tie: 1, loss: 0 }, tiebreakers: ['highScore'] }, 'decode');
  check('comp manual: settings with no rp resolve to custom', legacy.scheme === 'custom' && legacy.bonus.length === 0 && legacy.win === 2);
  const cmSettings = { points: { win: 2, tie: 1, loss: 0 }, tiebreakers: [] as Tiebreaker[], rp: { scheme: 'cm', level: 'event', thresholds: {} } as RpSettings };
  const frozen: ResolvedRanking = { ...dc, source: 'An older Team Update', bonus: dc.bonus.map((x) => ({ ...x, threshold: x.threshold + 1 })) };
  check('comp manual: a frozen table wins over the live one', J(effectiveRanking(cmSettings, 'decode', frozen)) === J(frozen));
  check('comp manual: …but not once the competition is custom', effectiveRanking({ ...cmSettings, rp: CUSTOM }, 'decode', frozen).scheme === 'custom');
  check('comp manual: …and a frozen custom copy is not used for cm', J(effectiveRanking(cmSettings, 'decode', { ...custom })) === J(dc));
  check(
    'comp manual: cm tiebreaker order per game',
    J(CM('decode').tiebreakers) === J(['avgNoFoul', 'avgBase', 'avgAuto']) && J(CM('biobuzz').tiebreakers) === J(['avgNoFoul', 'avgTips', 'avgAuto']) && J(CM('chain').tiebreakers) === J(['avgAuto', 'avgAscent', 'highScore']),
  );
  check('comp manual: Chain under cm is 2/1/0 with no bonus', CM('chain').win === 2 && CM('chain').bonus.length === 0);
}
{
  // UNREACHABLE: one robot an alliance cannot make 16 of LEAVE + BASE or LEAVE + PARK
  const fmt = (g: GameId, f: CompFormat, r = CM(g)): string => J(unreachableBonus(r, g, f));
  check('comp manual: 1v1 DECODE cannot earn MOVEMENT', fmt('decode', '1v1') === J(['movement']));
  check('comp manual: 1v1 BIOBUZZ cannot earn SWARM', fmt('biobuzz', '1v1') === J(['swarm']));
  check('comp manual: 2v2 can earn every bonus', fmt('decode', '2v2') === '[]' && fmt('biobuzz', '2v2') === '[]');
  check('comp manual: nothing is unreachable under custom, or in Chain', fmt('decode', '1v1', PTS) === '[]' && fmt('chain', '1v1') === '[]');
  check('comp manual: a custom threshold one robot can reach is reachable', fmt('decode', '1v1', CM('decode', 'custom', { movement: 13 })) === '[]');
  // two DECODE robots also take the both-robots BASE bonus: 2 × 3 + 2 × 10 + 10 = 36, not 2 × 13
  check('comp manual: a 2v2 custom MOVEMENT of 30 is reachable', fmt('decode', '2v2', CM('decode', 'custom', { movement: 30 })) === '[]');
  check('comp manual: …and the same threshold in a 1v1 is not', fmt('decode', '1v1', CM('decode', 'custom', { movement: 30 })) === J(['movement']));
}
{
  // bonusEarned: deny beats award beats the award fact beats the measure (Table 10-4)
  const dc = CM('decode');
  const pattern = dc.bonus.find((x) => x.id === 'pattern')!;
  const goal = dc.bonus.find((x) => x.id === 'goal')!;
  const movement = dc.bonus.find((x) => x.id === 'movement')!;
  check('comp bonus: deny beats the award fact and the measure', !bonusEarned(pattern, { pattern: 30, patternAward: 1 }, 'deny'));
  check('comp bonus: award beats a measure below threshold', bonusEarned(pattern, { pattern: 0 }, 'award'));
  check('comp bonus: the award fact beats the measure', bonusEarned(pattern, { pattern: 0, patternAward: 1 }) && !bonusEarned(pattern, { pattern: 0, patternAward: 0 }));
  check('comp bonus: otherwise the measure against the threshold', bonusEarned(pattern, { pattern: 18 }) && !bonusEarned(pattern, { pattern: 17 }));
  check('comp bonus: award is ignored where the manual has no award (GOAL, MOVEMENT)', !bonusEarned(goal, { artifacts: 0 }, 'award') && !bonusEarned(movement, { movement: 0 }, 'award'));
  check('comp bonus: deny is ignored where the manual has no ineligibility (MOVEMENT)', bonusEarned(movement, { movement: 20 }, 'deny'));
  check('comp bonus: GOAL can be denied', !bonusEarned(goal, { artifacts: 50 }, 'deny') && bonusEarned(goal, { artifacts: 50 }));
  check('comp bonus: unknown facts earn nothing', !bonusEarned(movement, null) && !bonusEarned(movement, {}) && !bonusEarned(movement, undefined));
  // each bonus at its threshold edge
  const edge = (r: ResolvedRanking, id: string, below: AllianceFacts, at: AllianceFacts): boolean => {
    const x = r.bonus.find((y) => y.id === id)!;
    return !bonusEarned(x, below) && bonusEarned(x, at);
  };
  check('comp bonus: DECODE MOVEMENT 15 no, 16 yes', edge(dc, 'movement', { movement: 15 }, { movement: 16 }));
  check('comp bonus: DECODE GOAL 35 no, 36 yes', edge(dc, 'goal', { artifacts: 35 }, { artifacts: 36 }));
  check('comp bonus: DECODE PATTERN 17 no, 18 yes', edge(dc, 'pattern', { pattern: 17 }, { pattern: 18 }));
  check('comp bonus: DECODE regional MOVEMENT 20 no, 21 yes', edge(CM('decode', 'regional'), 'movement', { movement: 20 }, { movement: 21 }));
  const bb = CM('biobuzz');
  check('comp bonus: BIOBUZZ SWARM 15 no, 16 yes', edge(bb, 'swarm', { swarm: 15 }, { swarm: 16 }));
  check('comp bonus: BIOBUZZ POLLINATOR 1 at 3 no, 4 TIPS yes', edge(bb, 'pollinator1', { tips: 3 }, { tips: 4 }));
  check('comp bonus: BIOBUZZ POLLINATOR 2 at 6 no, 7 TIPS yes', edge(bb, 'pollinator2', { tips: 6 }, { tips: 7 }));
  const win7 = matchRp(done([1], [2], { red: 200, blue: 10 }, { facts: both({ tips: 7, swarm: 0 }) }), bb)!;
  check('comp bonus: 7 TIPS earns both POLLINATORs, 3 + 2 = 5 RP on a win', win7.alliance.red.total === 5 && J(win7.alliance.red.bonus) === J(['pollinator1', 'pollinator2']) && win7.alliance.blue.total === 0, J(win7));
  const all = matchRp(done([1], [2], { red: 10, blue: 200 }, { facts: both({ tips: 7, swarm: 16 }) }), bb)!;
  check('comp bonus: a loss still takes its bonus RPs', all.alliance.red.result === 0 && all.alliance.red.total === 3 && all.alliance.blue.total === 3, J(all));
}
{
  // RANKING SCORE WITH BONUS RPs: 2v2 DECODE under cm
  const entries = [1, 2, 3, 4].map((i) => ent(i));
  const matches = [
    done([1, 2], [3, 4], { red: 120, blue: 40 }, { facts: both({ movement: 16, artifacts: 36, pattern: 18 }, { movement: 16 }) }),
    done([1, 3], [2, 4], { red: 50, blue: 50 }, { facts: both({ pattern: 18 }, {}) }),
  ];
  const rows = computeRankings(entries, matches, CM('decode'), 3);
  const r1 = row(rows, 1)!;
  const r4 = row(rows, 4)!;
  check('comp rp: win 3 + three bonus, then tie 1 + PATTERN: 8 RP over 2', r1.rp === 8 && r1.rs === 4 && J(r1.bonus) === J({ movement: 1, goal: 1, pattern: 2 }), J(r1));
  check('comp rp: a losing alliance keeps its bonus RP', r4.rp === 2 && r4.rs === 1 && r4.bonus!.movement === 1, J(r4));
  check('comp rp: custom gives no bonus on the same matches', row(computeRankings(entries, matches, PTS, 3), 1)!.rp === 3);
  check('comp rp: the rankings order by RS first', rows[0].entry === 1);
}
{
  // A DQ UNDER cm CONTRIBUTES 0 TO EVERY AVERAGE AND STAYS IN THE DENOMINATOR; under custom it is left out
  const entries = [1, 2, 3, 4].map((i) => ent(i));
  const matches = [
    done([1], [2], { red: 100, blue: 0 }, { facts: both({ auto: 20, base: 10 }) }),
    done([1], [3], { red: 50, blue: 40, redFoul: 10 }, { facts: both({ auto: 10, base: 0 }) }),
    done([1], [4], { red: 80, blue: 0 }, { facts: both({ auto: 30, base: 30 }), dq: [1] }),
  ];
  const cmRow = row(computeRankings(entries, matches, CM('decode'), 1), 1)!;
  const cuRow = row(computeRankings(entries, matches, PTS, 1), 1)!;
  check('comp rp: a DQ is played, a loss, 0 RP, counted in dqs', cmRow.played === 3 && cmRow.losses === 1 && cmRow.wins === 2 && cmRow.rp === 6 && cmRow.dqs === 1 && cmRow.scored === 2, J(cmRow));
  check('comp rp: cm — the DQ is a 0 in the score and no-foul averages', cmRow.avgScore === (100 + 50) / 3 && cmRow.avgNoFoul === (100 + 40) / 3, J(cmRow));
  check('comp rp: cm — …and in every measure average', cmRow.avg!.auto === (20 + 10) / 3 && cmRow.avg!.base === 10 / 3, J(cmRow.avg));
  check('comp rp: cm — high score and margin come from scored matches', cmRow.highScore === 100 && cmRow.avgMargin === (100 + 10) / 2);
  check('comp rp: custom — the DQ match is out of every average', cuRow.avgScore === 75 && cuRow.avgNoFoul === 70 && cuRow.avg!.auto === 15 && cuRow.dqs === 1, J(cuRow));
}
{
  // FORFEIT: the result's RP only, out of every average, whatever the facts or rulings say
  const entries = [1, 2, 3].map((i) => ent(i));
  const f = done([1], [2], { red: null, blue: null, winner: 'red' }, { facts: both({ movement: 30, artifacts: 50, pattern: 30, auto: 40 }), rulings: { red: { pattern: 'award' }, blue: {} } });
  const s = done([1], [3], { red: 60, blue: 20 }, { facts: both({ auto: 10 }) });
  const r1 = row(computeRankings(entries, [f, s], CM('decode'), 1), 1)!;
  check('comp rp: a forfeit win is the win RP only', r1.rp === 6 && r1.wins === 2 && J(r1.bonus) === J({ movement: 0, goal: 0, pattern: 0 }), J(r1));
  check('comp rp: a forfeit is out of every average and not a DQ', r1.scored === 1 && r1.avgScore === 60 && r1.avg!.auto === 10 && r1.dqs === 0, J(r1));
  const mr = matchRp(f, CM('decode'))!;
  check('comp rp: matchRp of a forfeit: result only, no bonus', mr.alliance.red.total === 3 && mr.alliance.red.bonus.length === 0 && mr.alliance.blue.total === 0, J(mr));
}
{
  // UNKNOWN FACTS: null, never 0, and sorted below every number
  const entries = [1, 2, 3, 4].map((i) => ent(i));
  const matches = [done([1], [3], { red: 50, blue: 0 }, { facts: both({ auto: 0, base: 0 }) }), done([2], [4], { red: 50, blue: 0 })];
  let firstEvery = true;
  for (const seed of ids(12)) if (computeRankings(entries, matches, CM('decode'), seed)[0].entry !== 1) firstEvery = false;
  const rows = computeRankings(entries, matches, CM('decode'), 1);
  check('comp rp: no facts ⇒ every measure average null', J(row(rows, 2)!.avg) === J({ auto: null, base: null, movement: null, artifacts: null, pattern: null }), J(row(rows, 2)!.avg));
  check('comp rp: a known 0 ranks above an unknown, whatever the coin', firstEvery && row(rows, 1)!.avg!.base === 0);
  check('comp rp: tbValue is null for an unknown measure, the number otherwise', tbValue(row(rows, 2)!, 'avgBase') === null && tbValue(row(rows, 1)!, 'avgBase') === 0);
  const dqOnly = [done([1], [3], { red: 50, blue: 0 }), done([1], [4], { red: 50, blue: 0 }, { facts: both({ auto: 30 }), dq: [1] })];
  const r = row(computeRankings(entries, dqOnly, CM('decode'), 1), 1)!;
  check('comp rp: a measure known only from a DQ match stays null', r.avg!.auto === null && r.dqs === 1, J(r));
  const old: RankRow = { ...r, avg: undefined };
  check('comp rp: tbValue reads an older row with no averages as null', tbValue(old, 'avgAuto') === null && tbValue(old, 'wins') === r.wins);
  check('comp rp: tbValue prints fewest fouls as the fouls given, not negated', tbValue({ ...r, avgFouls: 7 }, 'fewestFouls') === 7);
}
{
  // NO-FOUL never goes below 0
  const entries = [1, 2].map((i) => ent(i));
  const r = row(computeRankings(entries, [done([1], [2], { red: 10, blue: 40, redFoul: 30 })], CM('decode'), 1), 1)!;
  check('comp rp: no-foul score is clamped at 0', r.avgNoFoul === 0, J(r));
}
{
  // THE MANUAL'S TIEBREAK ORDER IS APPLIED, not the organizer's
  const entries = ids(6).map((i) => ent(i));
  // 1 and 2: same RS, same no-foul; 1 has more BASE, 2 more AUTO. DECODE breaks on BASE first.
  const matches = [
    done([1], [3], { red: 60, blue: 0 }, { facts: both({ base: 20, auto: 5 }) }),
    done([2], [4], { red: 60, blue: 0 }, { facts: both({ base: 10, auto: 40 }) }),
  ];
  const settings = { points: { win: 2, tie: 1, loss: 0 }, tiebreakers: ['avgAuto'] as Tiebreaker[], rp: { scheme: 'cm', level: 'event', thresholds: {} } as RpSettings };
  const dcRows = computeRankings(entries, matches, effectiveRanking(settings, 'decode'), 1);
  const cuRows = computeRankings(entries, matches, effectiveRanking({ ...settings, rp: CUSTOM }, 'decode'), 1);
  check('comp rp: cm DECODE breaks on BASE before AUTO', row(dcRows, 1)!.rank < row(dcRows, 2)!.rank);
  check('comp rp: custom uses the organizer’s order (AUTO)', row(cuRows, 2)!.rank < row(cuRows, 1)!.rank);
  // BIOBUZZ: TIPS before AUTO; Chain: AUTO before ASCENT, then the high score
  const bbm = [done([1], [3], { red: 60, blue: 0 }, { facts: both({ tips: 2, auto: 5 }) }), done([2], [4], { red: 60, blue: 0 }, { facts: both({ tips: 1, auto: 40 }) })];
  const bbRows = computeRankings(entries, bbm, CM('biobuzz'), 1);
  check('comp rp: cm BIOBUZZ breaks on TIPS before AUTO', row(bbRows, 1)!.rank < row(bbRows, 2)!.rank);
  const chm = [done([1], [3], { red: 60, blue: 0 }, { facts: both({ auto: 30, ascent: 0 }) }), done([2], [4], { red: 60, blue: 0 }, { facts: both({ auto: 20, ascent: 30 }) })];
  const chRows = computeRankings(entries, chm, CM('chain'), 1);
  check('comp rp: cm Chain breaks on AUTO before ASCENT', row(chRows, 1)!.rank < row(chRows, 2)!.rank && row(chRows, 1)!.rp === 2);
  const chHigh = [
    done([1], [3], { red: 90, blue: 0 }, { facts: both({ auto: 10, ascent: 10 }) }),
    done([1], [4], { red: 10, blue: 0 }, { facts: both({ auto: 10, ascent: 10 }) }),
    done([2], [5], { red: 50, blue: 0 }, { facts: both({ auto: 10, ascent: 10 }) }),
    done([2], [6], { red: 50, blue: 0 }, { facts: both({ auto: 10, ascent: 10 }) }),
  ];
  const hiRows = computeRankings(entries, chHigh, CM('chain'), 1);
  check('comp rp: cm Chain falls to the high score third', row(hiRows, 1)!.rank < row(hiRows, 2)!.rank);
}
{
  // CARDS AND THEIR ESCALATION (`effectiveDq`)
  const entries = ids(8).map((i) => ent(i));
  const at = (t: number) => ({ finishedAt: t });
  // two yellows in two matches: the second is a DQ
  const y1 = done([1], [2], { red: 50, blue: 0 }, { ...at(1000), cards: { '1': 'yellow' } });
  const y2 = done([1], [3], { red: 50, blue: 0 }, { ...at(2000), refCards: { '1': 'yellow' } });
  const e1 = effectiveDq([y1, y2]);
  check('comp cards: one yellow is a warning, not a DQ', !e1.has(y1.id));
  check('comp cards: a second yellow in a later match is a DQ (yellow2)', J(e1.get(y2.id)) === J([{ entry: 1, why: 'yellow2' }]), J([...e1]));
  const rows = computeRankings(entries, [y1, y2], CM('decode'), 1);
  check('comp cards: …which costs that match’s RP and counts as a loss', row(rows, 1)!.rp === 3 && row(rows, 1)!.losses === 1 && row(rows, 1)!.dqs === 1 && row(rows, 1)!.yellow === true);
  check('comp cards: an entry with no card carries no yellow', row(rows, 2)!.yellow === false);
  // a red is a DQ on its own
  const red = done([1], [2], { red: 50, blue: 0 }, { refCards: { '1': 'red' } });
  check('comp cards: a red card is a DQ (red)', J(effectiveDq([red]).get(red.id)) === J([{ entry: 1, why: 'red' }]));
  // the sim's yellow and the referee's yellow in one match make a red
  const two = done([1], [2], { red: 50, blue: 0 }, { cards: { '1': 'yellow' }, refCards: { '1': 'yellow' } });
  check('comp cards: a sim yellow and a referee yellow in one match are a red', J(effectiveDq([two]).get(two.id)) === J([{ entry: 1, why: 'red' }]));
  // order by when the match was decided, not by its number
  const late = done([1], [2], { red: 50, blue: 0 }, { ...at(5000), cards: { '1': 'yellow' } });
  const early = done([1], [3], { red: 50, blue: 0 }, { ...at(4000), cards: { '1': 'yellow' } });
  const eo = effectiveDq([late, early]);
  check('comp cards: escalation follows finishedAt, not the match number', late.number < early.number && eo.has(late.id) && !eo.has(early.id), J([...eo]));
  const unknown = done([1], [2], { red: 50, blue: 0 }, { cards: { '1': 'yellow' } });
  const known = done([1], [3], { red: 50, blue: 0 }, { ...at(100), cards: { '1': 'yellow' } });
  const eu = effectiveDq([unknown, known]);
  check('comp cards: a match with no time goes after every timed one', eu.has(unknown.id) && !eu.has(known.id), J([...eu]));
  // a surrogate's card lands on the entry's previous counted match
  const prev = done([4], [5], { red: 50, blue: 0 }, at(1000));
  const sur = done([{ entry: 4, surrogate: true }], [6], { red: 50, blue: 0 }, { ...at(2000), refCards: { '4': 'red' } });
  const es = effectiveDq([prev, sur]);
  check('comp cards: a surrogate red disqualifies the previous counted match', J(es.get(prev.id)) === J([{ entry: 4, why: 'surrogate' }]) && !es.has(sur.id), J([...es]));
  // …or the next one when there is none earlier
  const sur1 = done([{ entry: 4, surrogate: true }], [6], { red: 50, blue: 0 }, { ...at(1000), refCards: { '4': 'red' } });
  const next = done([4], [5], { red: 50, blue: 0 }, at(2000));
  const after = done([4], [7], { red: 50, blue: 0 }, at(3000));
  const en = effectiveDq([sur1, next, after]);
  check('comp cards: a surrogate red with nothing before applies to the next counted match', J(en.get(next.id)) === J([{ entry: 4, why: 'surrogate' }]) && !en.has(after.id), J([...en]));
  // a surrogate yellow while carrying one is a DQ of the previous match too
  const yPrev = done([4], [5], { red: 50, blue: 0 }, { ...at(1000), cards: { '4': 'yellow' } });
  const ySur = done([{ entry: 4, surrogate: true }], [6], { red: 50, blue: 0 }, { ...at(2000), cards: { '4': 'yellow' } });
  check('comp cards: a surrogate yellow while carrying one disqualifies the previous counted match', J(effectiveDq([yPrev, ySur]).get(yPrev.id)) === J([{ entry: 4, why: 'surrogate' }]));
  // a surrogate yellow while not carrying only starts the carry
  const ySur1 = done([{ entry: 4, surrogate: true }], [6], { red: 50, blue: 0 }, { ...at(1000), cards: { '4': 'yellow' } });
  const yNext = done([4], [5], { red: 50, blue: 0 }, { ...at(2000), refCards: { '4': 'yellow' } });
  const ey2 = effectiveDq([ySur1, yNext]);
  check('comp cards: a surrogate yellow carries into the next match, where a yellow is the second', !ey2.has(ySur1.id) && J(ey2.get(yNext.id)) === J([{ entry: 4, why: 'yellow2' }]));
  // a dq on a surrogate slot does nothing
  const dqSur = done([{ entry: 4, surrogate: true }], [6], { red: 50, blue: 0 }, { ...at(1000), dq: [4] });
  const counted = done([4], [5], { red: 50, blue: 0 }, at(2000));
  check('comp cards: a DQ on a surrogate appearance has no effect', effectiveDq([dqSur, counted]).size === 0 && row(computeRankings(entries, [dqSur, counted], CM('decode'), 1), 4)!.rp === 3);
  // cards on matches that do not count are ignored
  const voided = done([1], [2], { red: 50, blue: 0 }, { status: 'void', refCards: { '1': 'red' } });
  const sched = done([1], [2], { red: 50, blue: 0 }, { status: 'scheduled', result: null, refCards: { '1': 'red' } });
  const playoff = done([1], [2], { red: 50, blue: 0 }, { stage: 'playoff', refCards: { '1': 'yellow' } });
  const later = done([1], [3], { red: 50, blue: 0 }, { cards: { '1': 'yellow' } });
  const ev = effectiveDq([voided, sched, playoff, later]);
  const rv = row(computeRankings(entries, [voided, sched, playoff, later], CM('decode'), 1), 1)!;
  check('comp cards: cards on void, unplayed and playoff matches are ignored', ev.size === 0 && rv.dqs === 0 && rv.rp === 3, J([...ev]));
  check('comp cards: a yellow at the end leaves the entry carrying one', rv.yellow === true);
  // the referee's DQ is named as such, before any card
  const twoDq = done([1, 2], [3, 4], { red: 50, blue: 0 }, { dq: [2], refCards: { '1': 'red', '2': 'red' } });
  check('comp cards: each DQ names its reason, entries in order', J(effectiveDq([twoDq]).get(twoDq.id)) === J([{ entry: 1, why: 'red' }, { entry: 2, why: 'dq' }]));
}
{
  // matchRp: what a match gave each alliance and each entry
  const dc = CM('decode');
  const m = done([1, 2], [3, { entry: 5, surrogate: true }], { red: 90, blue: 40 }, { facts: both({ movement: 16 }, { pattern: 20 }), dq: [1] });
  const r = matchRp(m, dc)!;
  check('comp matchRp: the alliance’s result and bonus', r.alliance.red.result === 3 && J(r.alliance.red.bonus) === J(['movement']) && r.alliance.red.total === 4 && r.alliance.blue.total === 1, J(r));
  check('comp matchRp: a DQ’d entry takes 0, its partner keeps the alliance’s RP (T601)', r.entries['1'] === 0 && r.entries['2'] === 4, J(r.entries));
  check('comp matchRp: a surrogate takes 0, its partner the alliance’s', r.entries['5'] === 0 && r.entries['3'] === 1);
  const card = done([1, 2], [3, 4], { red: 90, blue: 40 }, { refCards: { '2': 'red' } });
  const viaEff = matchRp(card, dc, effectiveDq([card]).get(card.id))!;
  check('comp matchRp: with effectiveDq, a card’s DQ takes the RP too', viaEff.entries['2'] === 0 && viaEff.entries['1'] === 3);
  check('comp matchRp: without it, only the match’s own dq list', matchRp(card, dc)!.entries['2'] === 3);
  check('comp matchRp: rulings decide the bonus', matchRp({ ...m, rulings: { red: { movement: 'deny' }, blue: { pattern: 'deny' } } }, dc)!.alliance.blue.total === 0);
  check('comp matchRp: custom has no bonus', matchRp(m, PTS)!.alliance.red.total === 2);
  check(
    'comp matchRp: a playoff match, a void one or one with no result gives none',
    matchRp({ ...m, stage: 'playoff' }, dc) === null && matchRp({ ...m, result: null }, dc) === null && matchRp({ ...m, status: 'void' }, dc) === null,
  );
  const tie = matchRp(done([1], [2], { red: 30, blue: 30 }), dc)!;
  check('comp matchRp: a tie gives both alliances the tie RP', tie.alliance.red.total === 1 && tie.alliance.blue.total === 1);
}
{
  // facts as a referee or a client sends them
  check('comp facts: known keys only, whole numbers in [0, max]', J(coerceFacts('decode', { auto: 12.6, base: 99, pattern: -4, bogus: 3, movement: '20' })) === J({ auto: 13, base: 30, movement: 20, pattern: 0 }));
  check('comp facts: the internal G417 flag only from the server', coerceFacts('decode', { patternAward: 1 }) === null && J(coerceFacts('decode', { patternAward: 5 }, true)) === J({ patternAward: 1 }));
  check('comp facts: nothing usable is unknown, not zeros', coerceFacts('biobuzz', { auto: 'x' }) === null && coerceFacts('biobuzz', null) === null && coerceFacts('biobuzz', [1]) === null);
}

// =============================================================================================
// settings
// =============================================================================================
{
  const legacy = coerceCompSettings({ points: { win: 2, tie: 1, loss: 0 }, tiebreakers: ['highScore'] }, '2v2', 'solo', 'decode');
  check('comp settings: a row with no rp is custom, its points kept', legacy.rp.scheme === 'custom' && J(legacy.points) === J({ win: 2, tie: 1, loss: 0 }) && effectiveRanking(legacy, 'decode').bonus.length === 0);
  check(
    'comp settings: an rp that is not an object counts as absent',
    coerceCompSettings({ rp: 'cm' }, '2v2', 'solo', 'decode').rp.scheme === 'custom' && coerceCompSettings({ rp: null }, '2v2', 'solo', 'decode').rp.scheme === 'custom',
  );
  const fresh = coerceCompSettings(DEFAULT_SETTINGS, '2v2', 'solo', 'decode');
  check('comp settings: a new competition starts on the manual, standard events', J(fresh.rp) === J({ scheme: 'cm', level: 'event', thresholds: {} }));
  check('comp settings: a present rp is coerced field by field', J(coerceCompSettings({ rp: { level: 'regional' } }, '2v2', 'solo', 'decode').rp) === J({ scheme: 'cm', level: 'regional', thresholds: {} }));
  check('comp settings: junk rp fields take their defaults', J(coerceCompSettings({ rp: { scheme: 'x', level: 'x', thresholds: 'x' } }, '2v2', 'solo', 'decode').rp) === J({ scheme: 'cm', level: 'event', thresholds: {} }));
  check('comp settings: custom stays custom', coerceCompSettings({ rp: { scheme: 'custom', level: 'event' } }, '2v2', 'solo', 'decode').rp.scheme === 'custom');
  check(
    'comp settings: BIOBUZZ regional and championship (TBA) fold to event',
    coerceCompSettings({ rp: { scheme: 'cm', level: 'regional' } }, '2v2', 'solo', 'biobuzz').rp.level === 'event' &&
      coerceCompSettings({ rp: { scheme: 'cm', level: 'championship' } }, '2v2', 'solo', 'biobuzz').rp.level === 'event' &&
      coerceCompSettings({ rp: { scheme: 'cm', level: 'custom' } }, '2v2', 'solo', 'biobuzz').rp.level === 'custom',
  );
  const chain = coerceCompSettings({ rp: { scheme: 'cm', level: 'custom', thresholds: { movement: 5 } } }, '1v1', 'solo', 'chain');
  check(
    'comp settings: Chain under cm has one level and no thresholds',
    J(chain.rp) === J({ scheme: 'cm', level: 'event', thresholds: {} }) && effectiveRanking(chain, 'chain').bonus.length === 0 && effectiveRanking(chain, 'chain').win === 2,
  );
  check('comp settings: a game with no table folds to custom', coerceCompSettings({ rp: { scheme: 'cm' } }, '1v1', 'solo', 'nogame' as GameId).rp.scheme === 'custom');
  const th = coerceCompSettings({ rp: { scheme: 'cm', level: 'custom', thresholds: { movement: 99, goal: 0, pattern: '20', bogus: 5, swarm: 3, artifacts: 4 } } }, '2v2', 'solo', 'decode').rp.thresholds;
  check('comp settings: thresholds keep the game’s bonus ids, whole and clamped to [1, max]', J(th) === J({ movement: 36, goal: 1, pattern: 20 }), J(th));
  const bb = coerceCompSettings({ rp: { scheme: 'cm', level: 'custom', thresholds: { swarm: 2.6, pollinator1: 'x', pollinator2: 500 } } }, '2v2', 'solo', 'biobuzz').rp.thresholds;
  check('comp settings: BIOBUZZ thresholds rounded, junk dropped, clamped to the TIPS max', J(bb) === J({ swarm: 3, pollinator2: 99 }), J(bb));
  check('comp settings: thresholds are kept on a manual level too', J(coerceCompSettings({ rp: { scheme: 'cm', level: 'event', thresholds: { goal: 40 } } }, '2v2', 'solo', 'decode').rp.thresholds) === J({ goal: 40 }));
  const tb = (g: GameId) => coerceCompSettings({ tiebreakers: ['avgTips', 'avgBase', 'avgAscent', 'avgAuto', 'wins', 'avgAuto', 'nope'] }, '2v2', 'solo', g).tiebreakers;
  check(
    'comp settings: custom tiebreakers are filtered to the game’s measures',
    J(tb('decode')) === J(['avgBase', 'avgAuto', 'wins']) && J(tb('biobuzz')) === J(['avgTips', 'avgAuto', 'wins']) && J(tb('chain')) === J(['avgAscent', 'avgAuto', 'wins']),
    J([tb('decode'), tb('biobuzz'), tb('chain')]),
  );
  check('comp settings: the default tiebreakers survive for every game', (['decode', 'biobuzz', 'chain'] as GameId[]).every((g) => J(coerceCompSettings({}, '2v2', 'solo', g).tiebreakers) === J(DEFAULT_SETTINGS.tiebreakers)));
  // the existing folds still hold
  const rr = coerceCompSettings({ quals: { kind: 'roundRobin' }, playoffs: { selection: 'captains' } }, '2v2', 'solo', 'decode');
  check('comp settings: round robin in a 2v2 of solo entries folds to balanced', rr.quals.kind === 'balanced' && rr.playoffs.selection === 'captains');
  check('comp settings: one entry per alliance is always serpentine', coerceCompSettings({ playoffs: { selection: 'captains' } }, '1v1', 'solo', 'decode').playoffs.selection === 'serpentine');
  check('comp settings: tie ≤ win and loss ≤ tie', J(coerceCompSettings({ points: { win: 1, tie: 4, loss: 9 } }, '1v1', 'solo', 'decode').points) === J({ win: 1, tie: 1, loss: 1 }));
}

// =============================================================================================
// copy
// =============================================================================================
{
  const allBonus = Object.values(CM_TABLES).flatMap((t) => t!.bonus.map((x) => x.id));
  const allMeasures = Object.values(CM_TABLES).flatMap((t) => t!.measures.map((x) => x.id));
  check('comp copy: every bonus RP and every measure has a label', allBonus.every((id) => !!BONUS_LABEL[id]) && allMeasures.every((id) => !!MEASURE_LABEL[id]));
  check('comp copy: every tiebreaker has a label and a column header', TIEBREAKERS.every((t) => !!TIEBREAK_LABEL[t] && !!TIEBREAK_COL[t]));
  check('comp copy: every level a game offers has a label', (['decode', 'biobuzz', 'chain'] as GameId[]).every((g) => levelsOf(g).every((l) => !!LEVEL_LABEL[l])));
  const rule = (g: GameId, id: string, r = CM(g)): string => bonusRule(g, r.bonus.find((x) => x.id === id)!);
  check(
    'comp copy: a bonus rule in words',
    rule('decode', 'movement') === '16 LEAVE + BASE points' && rule('decode', 'goal') === '36 ARTIFACTS scored' && rule('biobuzz', 'pollinator1') === '4 TIPS' && rule('biobuzz', 'swarm') === '16 LEAVE + PARK points',
    J([rule('decode', 'movement'), rule('decode', 'goal'), rule('biobuzz', 'pollinator1'), rule('biobuzz', 'swarm')]),
  );
  check('comp copy: a count of one is singular', rule('biobuzz', 'pollinator1', CM('biobuzz', 'custom', { pollinator1: 1 })) === '1 TIP' && rule('decode', 'pattern', CM('decode', 'custom', { pattern: 1 })) === '1 PATTERN point');
  check('comp copy: a tiebreak list keeps the manual’s capitals', tiebreakLine(CM('decode').tiebreakers) === 'Average score without fouls, then average BASE points, then average AUTO points' && tiebreakLine([]) === 'A coin toss');
  const lines: [string, Record<string, unknown>, string][] = [
    ['match.rp', { label: 'Q4', alliance: 'red', bonus: 'pattern', ruling: 'award', why: 'G417 by blue.' }, 'Q4: red was awarded the Pattern RP. G417 by blue.'],
    ['match.rp', { label: 'Q4', alliance: 'blue', bonus: 'goal', ruling: 'deny', why: '' }, 'Q4: blue was ruled ineligible for the Goal RP.'],
    ['match.rp', { label: 'Q4', alliance: 'red', bonus: 'pattern', ruling: null, why: 'Misread.' }, 'Q4: the ruling on red’s Pattern RP was withdrawn. Misread.'],
    ['match.card', { label: 'Q5', name: 'Ada', colour: 'yellow', why: 'Pinning.' }, 'Q5: Ada was shown a yellow card. Pinning.'],
    ['match.card', { label: 'Q5', name: 'Ada', colour: 'red' }, 'Q5: Ada was shown a red card.'],
    ['match.card', { label: 'Q5', name: 'Ada', colour: null, why: 'Wrong robot.' }, 'Q5: Ada’s card was withdrawn. Wrong robot.'],
    ['match.facts', { label: 'Q6', why: 'BASE was missed.' }, 'Q6: the score breakdown was corrected. BASE was missed.'],
    ['match.note', { label: 'Q7', note: 'Replayed after a field fault.' }, 'Note on Q7: “Replayed after a field fault.”'],
    ['match.forfeit', { label: 'Q8', winner: 'blue', dq: ['Ada', 'Bo'], why: 'Ada did not connect.' }, 'Q8: blue wins by forfeit. Ada and Bo were disqualified. Ada did not connect.'],
    // a failed call since the names moved out of `why`: a code, the names in `who`
    ['match.forfeit', { label: 'Q8', winner: 'blue', dq: ['Ada'], why: 'noshow', who: ['Ada'], whoEntries: [3] }, 'Q8: blue wins by forfeit. Ada was disqualified. Ada did not connect.'],
    ['match.forfeit', { label: 'Q8', winner: 'red', why: 'unready', who: ['Ada', 'Bo'], whoEntries: [3, 4] }, 'Q8: red wins by forfeit. Ada and Bo did not ready up in time.'],
    ['match.uncalled', { label: 'Q8', why: 'bail', who: [], whoEntries: [] }, 'Q8 went back on the schedule: A driver left before the start.'],
    ['match.uncalled', { label: 'Q8', why: 'Nobody joined before the call ran out.' }, 'Q8 went back on the schedule: Nobody joined before the call ran out.'],
    ['match.forfeit', { label: 'Q8', winner: 'red', why: 'empty' }, 'Q8: red wins by forfeit. The other alliance had nobody left to play.'],
    ['match.forfeit', { label: 'Q8', winner: 'red' }, 'Q8: red wins by forfeit.'],
    ['match.void', { label: 'Q9', why: 'empty' }, 'Q9 was voided: nobody was left to play it.'],
    ['match.reset', { label: 'Q9', cards: [{ name: 'Ada', colour: 'yellow' }] }, 'Q9 will be played again. The referee cards for Ada were withdrawn.'],
  ];
  for (const [kind, data, want] of lines) {
    const got = logLine(kind, data);
    check(`comp copy: log ${kind} — ${want}`, got === want, String(got));
  }
}

// =============================================================================================
// alliance selection
// =============================================================================================
{
  const order = ids(10);
  const s0 = selectionState(order, 4, []);
  check('comp selection: the top N are captains, alliance 1 on turn', J(s0.alliances) === J([1, 2, 3, 4].map((e) => ({ seed: e, entries: [e] }))) && s0.turn === 0 && !s0.complete);
  check('comp selection: lower captains are available, the captain on turn is not', J(s0.available) === J([2, 3, 4, 5, 6, 7, 8, 9, 10]));
  const s1 = applySelection(s0, { kind: 'pick', entry: 5 }) as Selection;
  check('comp selection: a normal pick fills the alliance and passes the turn', J(s1.alliances[0].entries) === J([1, 5]) && s1.turn === 1 && J(s1.available) === J([3, 4, 6, 7, 8, 9, 10]));
  check('comp selection: applySelection does not mutate its input', J(s0.alliances[0].entries) === J([1]) && s0.turn === 0);
  const s2 = applySelection(s1, { kind: 'pick', entry: 4 }) as Selection;
  check(
    'comp selection: picking a lower captain dissolves its alliance, the rest move up, the next entry captains',
    J(s2.alliances.map((a) => a.entries)) === J([[1, 5], [2, 4], [3], [6]]) && J(s2.alliances.map((a) => a.seed)) === J([1, 2, 3, 4]) && s2.turn === 2,
    J(s2.alliances),
  );
  const s3 = applySelection(s2, { kind: 'decline', entry: 7 }) as Selection;
  check('comp selection: a decline keeps the turn and blocks the entry', s3.turn === 2 && J(s3.declined) === J([7]) && !s3.available.includes(7));
  const bad = applySelection(s3, { kind: 'pick', entry: 7 });
  check('comp selection: a declined entry cannot be picked later', 'error' in bad && /declined/.test(bad.error), J(bad));
  const s4 = applySelection(s3, { kind: 'pick', entry: 6 }) as Selection;
  check('comp selection: a declined entry can still become a captain', J(s4.alliances.map((a) => a.entries)) === J([[1, 5], [2, 4], [3, 6], [7]]) && s4.turn === 3, J(s4.alliances));
  const s5 = applySelection(s4, { kind: 'pick', entry: 8 }) as Selection;
  check('comp selection: the last pick completes it', s5.complete && s5.turn === null && s5.available.length === 0 && s5.stuck === undefined);
  const after = applySelection(s5, { kind: 'pick', entry: 9 });
  check('comp selection: nothing is accepted after completion', 'error' in after);

  const higher = applySelection(s1, { kind: 'pick', entry: 1 });
  const self = applySelection(s1, { kind: 'pick', entry: 2 });
  const partner = applySelection(s1, { kind: 'pick', entry: 5 });
  const stranger = applySelection(s1, { kind: 'pick', entry: 99 });
  check('comp selection: a higher captain cannot be picked', 'error' in higher && /higher-seeded/.test(higher.error));
  check('comp selection: a captain cannot pick itself', 'error' in self && /itself/.test(self.error));
  check('comp selection: a partner already taken cannot be picked', 'error' in partner && /already on an alliance/.test(partner.error));
  check('comp selection: an entry outside the order cannot be picked', 'error' in stranger && /not eligible/.test(stranger.error));

  const log: SelectionAction[] = [
    { kind: 'pick', entry: 5 },
    { kind: 'pick', entry: 1 }, // invalid: higher captain
    { kind: 'pick', entry: 4 },
    { kind: 'decline', entry: 7 },
    { kind: 'pick', entry: 7 }, // invalid: declined
    { kind: 'pick', entry: 6 },
    { kind: 'pick', entry: 42 }, // invalid: unknown
    { kind: 'pick', entry: 8 },
  ];
  const replay = selectionState(order, 4, log);
  check('comp selection: replay skips invalid actions and lands where the valid ones lead', J(replay) === J(s5), J(replay.alliances));
}
{
  const short = selectionState(ids(5), 3, [{ kind: 'pick', entry: 4 }, { kind: 'pick', entry: 5 }]);
  check('comp selection: too few entries never completes, and says why', !short.complete && short.turn === 2 && short.available.length === 0 && typeof short.stuck === 'string', J(short));
  const declinedOut = selectionState(ids(4), 2, [{ kind: 'decline', entry: 3 }, { kind: 'decline', entry: 4 }]);
  check('comp selection: declines that empty the pool leave it stuck, not complete', !declinedOut.complete && declinedOut.available.length === 1 && declinedOut.available[0] === 2);
  const after = applySelection(declinedOut, { kind: 'decline', entry: 2 }) as Selection;
  check('comp selection: …and a lower captain may decline too, staying a captain', after.alliances[1].entries[0] === 2 && after.available.length === 0 && typeof after.stuck === 'string');
}
{
  check('comp serpentine: 2 per alliance pairs rank i with rank 2N + 1 − i', J(serpentineAlliances(ids(8), 4, 2).map((a) => a.entries)) === J([[1, 8], [2, 7], [3, 6], [4, 5]]));
  check('comp serpentine: 1 per alliance is the top N alone', J(serpentineAlliances(ids(8), 4, 1)) === J([1, 2, 3, 4].map((e) => ({ seed: e, entries: [e] }))));
  check('comp serpentine: extra entries beyond 2N are left out', J(serpentineAlliances(ids(10), 2, 2).map((a) => a.entries)) === J([[1, 4], [2, 3]]));
}

// =============================================================================================
// brackets — structure
// =============================================================================================
{
  check('comp bracket: seed positions for 2', J(seedPositions(2)) === J([1, 2]));
  check('comp bracket: seed positions for 4', J(seedPositions(4)) === J([1, 4, 2, 3]));
  check('comp bracket: seed positions for 8', J(seedPositions(8)) === J([1, 8, 4, 5, 2, 7, 3, 6]));
  check('comp bracket: seed positions for 16', J(seedPositions(16)) === J([1, 16, 8, 9, 4, 13, 5, 12, 2, 15, 7, 10, 3, 14, 6, 11]));
}
/** keys unique, every feed points at an EARLIER series, every winner/loser consumed at most once */
function wellFormed(specs: SeriesSpec[]): string | null {
  const seen = new Set<string>();
  const used = new Set<string>();
  for (const s of specs) {
    if (seen.has(s.key)) return `duplicate ${s.key}`;
    for (const f of [s.redFrom, s.blueFrom]) {
      if (!f) continue;
      if (!seen.has(f.series)) return `${s.key} fed by later/unknown ${f.series}`;
      const u = `${f.series}:${f.take}`;
      if (used.has(u)) return `${u} consumed twice`;
      used.add(u);
    }
    if ((s.redFrom == null) !== (s.redSeed != null) || (s.blueFrom == null) !== (s.blueSeed != null)) return `${s.key} has both or neither of seed/feed`;
    seen.add(s.key);
  }
  return null;
}
for (const N of [2, 4, 8, 16] as const) {
  const sp = buildBracket(N, 'single', 1, 3);
  const k = Math.log2(N);
  check(`comp bracket: single ${N} — ${N - 1} series, well formed`, sp.length === N - 1 && wellFormed(sp) === null, wellFormed(sp) ?? '');
  const r1 = sp.filter((s) => s.redSeed != null);
  const pos = seedPositions(N);
  check(
    `comp bracket: single ${N} — round 1 pairs seed positions, better seed red`,
    r1.length === N / 2 && r1.every((s, i) => s.redSeed === Math.min(pos[2 * i], pos[2 * i + 1]) && s.blueSeed === Math.max(pos[2 * i], pos[2 * i + 1])),
  );
  const later = sp.filter((s) => s.redFrom != null);
  check(`comp bracket: single ${N} — later rounds take two winners`, later.every((s) => s.redFrom!.take === 'winner' && s.blueFrom!.take === 'winner'));
  const fin = sp[sp.length - 1];
  check(`comp bracket: single ${N} — the final is F, best of finalsBestOf`, fin.key === 'F' && fin.side === 'final' && fin.bestOf === 3 && fin.label === 'Final' && sp.slice(0, -1).every((s) => s.bestOf === 1 && s.side === 'upper'));
  if (N >= 4) check(`comp bracket: single ${N} — semifinals named`, J(sp.filter((s) => s.side === 'upper' && s.round === k - 1).map((s) => s.short)) === J(['SF1', 'SF2']));
  if (N >= 8) check(`comp bracket: single ${N} — quarterfinals named`, J(sp.filter((s) => s.side === 'upper' && s.round === k - 2).map((s) => s.short)) === J(['QF1', 'QF2', 'QF3', 'QF4']));
  if (N === 16) check('comp bracket: single 16 — round of 16 named', sp[0].label === 'Round of 16, series 1' && sp[0].short === 'R16-1');
}
{
  const d4 = buildBracket(4, 'double', 1, 3);
  const shape = d4.map((s) => [s.key, s.side, s.redSeed, s.blueSeed, s.redFrom && `${s.redFrom.take[0]}:${s.redFrom.series}`, s.blueFrom && `${s.blueFrom.take[0]}:${s.blueFrom.series}`]);
  check(
    'comp bracket: double 4 — exactly U1-1 (1v4), U1-2 (2v3), L1-1, U2-1, L2-1, F',
    J(shape) ===
      J([
        ['U1-1', 'upper', 1, 4, null, null],
        ['U1-2', 'upper', 2, 3, null, null],
        ['L1-1', 'lower', null, null, 'l:U1-1', 'l:U1-2'],
        ['U2-1', 'upper', null, null, 'w:U1-1', 'w:U1-2'],
        ['L2-1', 'lower', null, null, 'l:U2-1', 'w:L1-1'],
        ['F', 'final', null, null, 'w:U2-1', 'w:L2-1'],
      ]),
    J(shape),
  );
  check(
    'comp bracket: double 4 — labels',
    J(d4.map((s) => s.label)) === J(['Upper round 1, series 1', 'Upper round 1, series 2', 'Lower round 1, series 1', 'Upper final', 'Lower final', 'Final']) &&
      J(d4.map((s) => s.short)) === J(['U1-1', 'U1-2', 'L1-1', 'U2-1', 'L2-1', 'F']),
  );
  for (const N of [4, 8, 16] as const) {
    const d = buildBracket(N, 'double', 3, 5);
    const up = d.filter((s) => s.side === 'upper').length;
    const lo = d.filter((s) => s.side === 'lower').length;
    check(`comp bracket: double ${N} — 2N − 2 = ${2 * N - 2} series (${N - 1} upper, ${N - 2} lower, 1 final), well formed`, d.length === 2 * N - 2 && up === N - 1 && lo === N - 2 && wellFormed(d) === null, `${d.length} ${wellFormed(d) ?? ''}`);
    const losersOut = d.filter((s) => s.side === 'upper').every((s) => d.some((t) => t.side === 'lower' && [t.redFrom, t.blueFrom].some((f) => f?.series === s.key && f.take === 'loser')));
    check(`comp bracket: double ${N} — every upper loser drops into the lower bracket`, losersOut);
    check(`comp bracket: double ${N} — best-of applied`, d.every((s) => s.bestOf === (s.key === 'F' ? 5 : 3)));
  }
  const d8 = buildBracket(8, 'double', 1, 1);
  const l2 = d8.filter((s) => s.key.startsWith('L2-')).map((s) => s.redFrom!.series);
  check('comp bracket: double 8 — L2 takes the upper round 2 losers REVERSED', J(l2) === J(['U2-2', 'U2-1']), J(l2));
  const d16 = buildBracket(16, 'double', 1, 1);
  const l2b = d16.filter((s) => s.key.startsWith('L2-')).map((s) => s.redFrom!.series);
  const l4 = d16.filter((s) => s.key.startsWith('L4-')).map((s) => s.redFrom!.series);
  check('comp bracket: double 16 — L2 reversed, L4 straight', J(l2b) === J(['U2-4', 'U2-3', 'U2-2', 'U2-1']) && J(l4) === J(['U3-1', 'U3-2']), J({ l2b, l4 }));
  check('comp bracket: double 2 is just a final', J(buildBracket(2, 'double', 1, 3)) === J(buildBracket(2, 'single', 1, 3)) && buildBracket(2, 'double', 1, 3).length === 1);
}

// =============================================================================================
// brackets — played to completion from `next`, at every size and format
// =============================================================================================
/** places the structure hands out, best first */
function expectedPlaces(N: number, format: BracketFormat): number[] {
  if (N === 2) return [1, 2];
  const out = [1, 2];
  if (format === 'single') {
    for (let size = 2; size < N; size *= 2) for (let i = 0; i < size; i++) out.push(size + 1);
    return out;
  }
  // double: lower rounds latest → earliest: 1, 1, 2, 2, 4, 4, … series
  const k = Math.log2(N);
  const counts: number[] = [];
  let c = N / 4;
  for (let j = 1; j <= 2 * k - 2; j++) {
    if (j > 1 && j % 2 === 1) c /= 2;
    counts.push(c);
  }
  let ahead = 2;
  for (let j = counts.length - 1; j >= 0; j--) {
    for (let i = 0; i < counts[j]; i++) out.push(ahead + 1);
    ahead += counts[j];
  }
  return out;
}
const exercised = { ties: 0, voids: 0, swaps: 0, champFromUpper: 0, champFromLower: 0 };
for (const N of [2, 4, 8, 16] as const) {
  for (const format of ['single', 'double'] as const) {
    for (const bestOf of [1, 3]) {
      for (const finalsBestOf of [1, 3]) {
        const tag = `${format} ${N} bo${bestOf}/F bo${finalsBestOf}`;
        const specs = buildBracket(N, format, bestOf, finalsBestOf);
        const alliances: PlayoffAlliance[] = ids(N).map((seed) => ({ seed, entries: [1000 + seed * 2, 1001 + seed * 2] }));
        const allianceOf = (entry: number): number => alliances.find((a) => a.entries.includes(entry))!.seed;
        const rand = mulberry32(N * 100 + bestOf * 10 + finalsBestOf + (format === 'double' ? 7 : 0));
        const matches: CompMatchCore[] = [];
        let id = 1;
        let sameSides = false;
        let tieAdvanced = false;
        let nextWhilePending = false;
        let numbering = true;
        let winsMatch = true;
        let placesStable = true;
        let lateAppearance = false;
        const placedAt = new Map<number, number>();
        const eliminatedAt = new Map<number, number>(); // alliance → step it went out
        const expectWins = new Map<string, Map<number, number>>();
        let st = bracketState(specs, alliances, matches);
        let step = 0;
        let ties = 0;
        let swaps = 0;
        let voids = 0;
        for (; step < 2000 && !st.complete; step++) {
          for (const s of st.series) {
            if (s.red != null && s.red === s.blue) sameSides = true;
            const ew = expectWins.get(s.key);
            if (ew && s.red != null && s.blue != null && ((ew.get(s.red) ?? 0) !== s.redWins || (ew.get(s.blue) ?? 0) !== s.blueWins)) winsMatch = false;
            for (const a of [s.red, s.blue]) if (a != null && s.winner == null && eliminatedAt.has(a)) lateAppearance = true;
          }
          for (const p of st.placements) {
            if (placedAt.has(p.alliance) && placedAt.get(p.alliance) !== p.place) placesStable = false;
            placedAt.set(p.alliance, p.place);
            if (p.place !== 1) eliminatedAt.set(p.alliance, step);
          }
          const pending = matches.filter((m) => m.status === 'scheduled');
          if (pending.length) {
            for (const m of pending) {
              if (st.next.some((n) => n.series === m.series)) nextWhilePending = true;
              const r = rand();
              if (r < 0.05) {
                m.status = 'void';
                voids++;
                continue;
              }
              const winner: Winner = r < 0.2 ? 'tie' : r < 0.6 ? 'red' : 'blue';
              m.status = 'done';
              m.result = { red: 10, blue: 10, redFoul: 0, blueFoul: 0, winner, source: 'played' };
              if (winner === 'tie') ties++;
              else {
                const won = allianceOf((winner === 'red' ? m.red : m.blue)[0].entry);
                const w = expectWins.get(m.series!) ?? new Map<number, number>();
                w.set(won, (w.get(won) ?? 0) + 1);
                expectWins.set(m.series!, w);
              }
            }
            const before = st;
            st = bracketState(specs, alliances, matches);
            // a tie must not move a series: same wins, same (absent) winner
            for (const m of pending) {
              if (m.result?.winner !== 'tie') continue;
              const a = before.series.find((s) => s.key === m.series)!;
              const b = st.series.find((s) => s.key === m.series)!;
              if (a.redWins !== b.redWins || a.blueWins !== b.blueWins || (a.winner == null && b.winner != null)) tieAdvanced = true;
            }
            continue;
          }
          if (st.next.length === 0) break; // stuck: reported below as not complete
          for (const n of st.next) {
            const nonVoid = matches.filter((m) => m.series === n.series && m.status !== 'void').length;
            if (n.number !== nonVoid + 1 || n.red >= n.blue) numbering = false;
            const swap = rand() < 0.3; // play some matches with the colours the other way round
            if (swap) swaps++;
            const redA = swap ? n.blue : n.red;
            const blueA = swap ? n.red : n.blue;
            matches.push({
              id: id++,
              stage: 'playoff',
              round: 0,
              number: n.number,
              series: n.series,
              red: alliances[redA - 1].entries.map((e) => ({ entry: e })),
              blue: alliances[blueA - 1].entries.map((e) => ({ entry: e })),
              status: 'scheduled',
              result: null,
              dq: [],
            });
          }
          st = bracketState(specs, alliances, matches);
        }
        for (const p of st.placements) {
          if (placedAt.has(p.alliance) && placedAt.get(p.alliance) !== p.place) placesStable = false;
        }
        check(`comp playoff: ${tag} — reaches completion with exactly one champion`, st.complete && st.champion != null && st.placements.filter((p) => p.place === 1).length === 1, `steps ${step}`);
        const placedOnce = ids(N).every((a) => st.placements.filter((p) => p.alliance === a).length === 1) && st.placements.length === N;
        check(`comp playoff: ${tag} — every alliance placed exactly once`, placedOnce, J(st.placements.map((p) => [p.alliance, p.place])));
        const places = st.placements.map((p) => p.place).sort((a, b) => a - b);
        check(`comp playoff: ${tag} — places are ${J(expectedPlaces(N, format))}`, J(places) === J(expectedPlaces(N, format)), J(places));
        check(`comp playoff: ${tag} — placements carry the alliance's entries`, st.placements.every((p) => J(p.entries) === J(alliances[p.alliance - 1].entries)));
        check(`comp playoff: ${tag} — no series ever had one alliance on both sides`, !sameSides);
        check(`comp playoff: ${tag} — ties never advanced a series (${ties} ties, ${voids} voids)`, !tieAdvanced);
        check(`comp playoff: ${tag} — nothing new is offered while a match is scheduled`, !nextWhilePending);
        check(`comp playoff: ${tag} — next numbers count non-void matches, better seed red`, numbering);
        check(`comp playoff: ${tag} — wins credited by alliance even with colours swapped (${swaps} swaps)`, winsMatch);
        check(`comp playoff: ${tag} — a placement never changes once given`, placesStable);
        check(`comp playoff: ${tag} — an eliminated alliance never plays again`, !lateAppearance);
        check(`comp playoff: ${tag} — every series decided`, st.series.every((s) => s.winner != null && s.loser != null));

        const losses = new Map<number, number>();
        const wins = new Map<number, number>();
        for (const s of st.series) {
          if (s.loser != null) losses.set(s.loser, (losses.get(s.loser) ?? 0) + 1);
          if (s.winner != null) wins.set(s.winner, (wins.get(s.winner) ?? 0) + 1);
        }
        const champ = st.champion ?? -1;
        const fin = st.series.find((s) => s.key === 'F')!;
        const runnerUp = fin.loser ?? -1;
        if (format === 'single' || N === 2) {
          const ok = ids(N).every((a) => (losses.get(a) ?? 0) === (a === champ ? 0 : 1));
          check(`comp playoff: ${tag} — one loss eliminates, the champion has none`, ok, J([...losses]));
          check(`comp playoff: ${tag} — the champion won every round`, (wins.get(champ) ?? 0) === Math.log2(N));
        } else {
          const k = Math.log2(N);
          const upperFinal = st.series.find((s) => s.key === `U${k}-1`)!;
          const fromUpper = (a: number): boolean => upperFinal.winner === a;
          const ok = ids(N).every((a) => {
            const l = losses.get(a) ?? 0;
            if (a === champ) return l === (fromUpper(a) ? 0 : 1);
            if (a === runnerUp) return l === (fromUpper(a) ? 1 : 2);
            return l === 2;
          });
          check(`comp playoff: ${tag} — two losses eliminate (final loser: 1 from the upper side, 2 from the lower; champion 0 or 1 likewise)`, ok, J([...losses]));
        }
        exercised.ties += ties;
        exercised.voids += voids;
        exercised.swaps += swaps;
        if (format === 'double' && N > 2) {
          if (st.series.find((s) => s.key === `U${Math.log2(N)}-1`)!.winner === champ) exercised.champFromUpper++;
          else exercised.champFromLower++;
        }
        const total = st.series.reduce((n, s) => n + s.matches.length, 0);
        check(`comp playoff: ${tag} — series list their non-void matches`, total === matches.filter((m) => m.status !== 'void').length);
      }
    }
  }
}

check(
  'comp playoff: the playthroughs exercised ties, voids and swapped colours',
  exercised.ties > 10 && exercised.voids > 3 && exercised.swaps > 30,
  J(exercised),
);
check(
  'comp playoff: double elimination was won from both sides of the bracket (both final-loss counts asserted)',
  exercised.champFromUpper > 0 && exercised.champFromLower > 0,
  J(exercised),
);

// =============================================================================================
// brackets — robustness
// =============================================================================================
{
  // three alliances in a four-bracket: seed 4 has no alliance, so seed 1 walks over
  const specs = buildBracket(4, 'single', 1, 1);
  const three: PlayoffAlliance[] = [1, 2, 3].map((seed) => ({ seed, entries: [seed * 10] }));
  const st = bracketState(specs, three, []);
  const sf1 = st.series.find((s) => s.key === 'U1-1')!;
  check('comp bracket: a seed with no alliance is a walkover', sf1.winner === 1 && sf1.loser === null && sf1.matches.length === 0);
  check('comp bracket: …and only the real series is offered', J(st.next.map((n) => n.series)) === J(['U1-2']));
}
{
  const specs = buildBracket(4, 'single', 3, 3);
  const al: PlayoffAlliance[] = [1, 2, 3, 4].map((seed) => ({ seed, entries: [seed * 10, seed * 10 + 1] }));
  const mk = (mid: number, series: string, red: number, blue: number, status: CompMatchCore['status'], winner: Winner | null, number: number): CompMatchCore => ({
    id: mid,
    stage: 'playoff',
    round: 0,
    number,
    series,
    red: al[red - 1].entries.map((e) => ({ entry: e })),
    blue: al[blue - 1].entries.map((e) => ({ entry: e })),
    status,
    result: winner ? { red: 1, blue: 1, redFoul: 0, blueFoul: 0, winner, source: 'played' } : null,
    dq: [],
  });
  const ms = [mk(1, 'U1-1', 1, 4, 'done', 'red', 1), mk(2, 'U1-1', 1, 4, 'void', null, 2)];
  const st = bracketState(specs, al, ms);
  const n = st.next.find((x) => x.series === 'U1-1');
  check('comp bracket: a void match is ignored, and the next number skips it', n?.number === 2 && st.series[0].redWins === 1 && J(st.series[0].matches) === J([1]), J(n));
  const garbage: CompMatchCore[] = [
    { ...mk(3, 'U1-2', 2, 3, 'done', 'red', 1), red: [{ entry: 9999 }] }, // entry on no alliance
    { ...mk(4, 'NOPE', 2, 3, 'done', 'red', 1) }, // unknown series
    { ...mk(5, 'U1-2', 2, 3, 'done', 'red', 1), red: [] }, // empty side
    { ...mk(6, 'U1-2', 2, 2, 'done', 'red', 1) }, // one alliance on both sides
  ];
  let threw = false;
  let st2 = st;
  try {
    st2 = bracketState(specs, al, [...ms, ...garbage]);
  } catch {
    threw = true;
  }
  check('comp bracket: inconsistent matches are ignored, never thrown on', !threw && st2.series.find((s) => s.key === 'U1-2')!.redWins === 0 && st2.series.find((s) => s.key === 'U1-2')!.blueWins === 0);
  let threw2 = false;
  try {
    bracketState([...specs, { ...specs[0] }, { ...specs[1], key: 'X', redFrom: { series: 'X', take: 'winner' }, redSeed: null }], [], []);
  } catch {
    threw2 = true;
  }
  check('comp bracket: duplicate keys, self-feeds and no alliances do not throw', !threw2);
}

// =============================================================================================
// staff actions follow the entry's and the competition's state (merge audit COMPS-06)
// =============================================================================================
{
  const live = ['draft', 'published', 'qualification', 'selection', 'playoffs'];
  const over = ['completed', 'cancelled'];
  // a finished competition's entries are final
  for (const act of ['disqualify', 'remove', 'reinstate']) {
    for (const cs of over) {
      const said = entryActionRefusal(act, act === 'reinstate' ? 'disqualified' : 'registered', cs);
      check(`comp staff: ${act} is refused on a ${cs} competition`, typeof said === 'string' && said.includes(cs) && said.startsWith('Couldn’t '), String(said));
    }
    for (const cs of live) {
      const said = entryActionRefusal(act, act === 'reinstate' ? 'disqualified' : 'registered', cs);
      check(`comp staff: ${act} on a ${act === 'reinstate' ? 'disqualified' : 'registered'} entry is allowed while the competition is ${cs}`, said === null, String(said));
    }
  }
  // reinstate undoes a disqualification or a withdrawal and nothing else
  check('comp staff: a disqualified entry can be reinstated', entryActionRefusal('reinstate', 'disqualified', 'qualification') === null);
  check('comp staff: a withdrawn entry can be reinstated (a referee’s correction)', entryActionRefusal('reinstate', 'withdrawn', 'playoffs') === null);
  for (const es of ['registered', 'waitlist', 'pending']) {
    check(`comp staff: a ${es} entry cannot be reinstated`, (entryActionRefusal('reinstate', es, 'qualification') ?? '').startsWith('Couldn’t reinstate'));
  }
  // the route asks before it acts, and answers 409 with the sentence
  const route = readFileSync('server/competitions.ts', 'utf8').replace(/\r\n/g, '\n');
  check('comp staff: the entries route refuses on the state check before the action switch',
    /const stateRefusal = entryActionRefusal\(act, entry\.status, comp\.status\);\n\s*if \(stateRefusal\) refuse\(409, stateRefusal\);\n\s*switch \(act\) \{/.test(route));
  // the corrections a referee may need at any time are not touched
  for (const act of ['note', 'seed', 'rename', 'checkin', 'uncheckin', 'promote', 'demote', 'add']) {
    check(`comp staff: ${act} is not restricted by the state check`, entryActionRefusal(act, 'registered', 'completed') === null && entryActionRefusal(act, 'withdrawn', 'cancelled') === null);
  }
}

// ---- who leaves mid-selection, and the pages' own words -----------------------------------------
{
  const at = (s: Selection): string => J(s.alliances.map((a) => a.entries));
  const picked = [{ kind: 'pick', entry: 5 }, { kind: 'pick', entry: 6 }] as const;
  const left = selectionState([1, 2, 3, 4, 5, 6, 7, 8], 3, [...picked, { kind: 'leave', entry: 1 }]);
  check('comp selection FEAT-5: a captain who leaves makes the partner captain, on turn again', at(left) === J([[5], [2, 6], [3]]) && left.turn === 0 && !left.available.includes(1), at(left));
  const gone = selectionState([1, 2, 3, 4, 5, 6, 7, 8], 3, [...picked, { kind: 'leave', entry: 3 }]);
  check('comp selection FEAT-5: an alliance left with nobody dissolves and the next seed is captain', at(gone) === J([[1, 5], [2, 6], [4]]) && gone.turn === 2, at(gone));
  const back = selectionState([1, 2, 3, 4], 2, [{ kind: 'leave', entry: 1 }, { kind: 'return', entry: 1 }]);
  check('comp selection FEAT-5: one who comes back can be picked, last', J(back.available) === J([3, 4, 1]) && at(back) === J([[2], [3]]), J([back.available, at(back)]));
  const stored = selectionState([1, 2, 3, 4, 5, 6, 7, 8], 3, [...picked, { kind: 'leave', entry: -1 }]);
  check('comp selection: a stored leave line (minus the id) reads the same, and picking that id is refused, which is how an older server skips it',
    at(stored) === at(left) && 'error' in applySelection(stored, { kind: 'pick', entry: -1 }), at(stored));
  check('comp selection: a captain picking again is not offered an alliance that is already full', !left.available.includes(2) && 'error' in applySelection(left, { kind: 'pick', entry: 2 }), J(left.available));
  check('comp serpentine: with too few entries the lowest seeds go without a partner',
    J([7, 5].map((k, i) => serpentineAlliances([1, 2, 3, 4, 5, 6, 7].slice(0, k), 4 - i, 2).map((a) => a.entries))) === J([[[1, 7], [2, 6], [3, 5], [4]], [[1, 5], [2, 4], [3]]]));
  const none = selectionState([1, 2], 2, [{ kind: 'leave', entry: 1 }, { kind: 'leave', entry: 2 }]);
  check('comp selection FEAT-5: everyone leaving is stuck, not a throw, and its bracket is complete with no champion',
    !!none.stuck && none.turn === null && bracketState(buildBracket(2, 'single', 1, 1), none.alliances, []).complete && bracketState(buildBracket(2, 'single', 1, 1), none.alliances, []).champion === null);

  const src = (f: string): string => readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
  // the pages read `import.meta.env`, which only Vite has, so these read their source
  check('comp page ACCT-5: during qualifications the Playoffs tab says "If qualifications ended now", and "Alliances" once they are real',
    /<Alliances title=\{c\.status === 'qualification' \? 'If qualifications ended now' : 'Alliances'\}/.test(src('src/ui/CompBracket.tsx')) && /<h2 className="ds-panel-title">\{title\}<\/h2>/.test(src('src/ui/CompBracket.tsx')));
  check('comp page ACCT-9: a phone’s rail says "Events", and the page’s own Back is hidden beside it',
    /\{ title: screen === 'competitions' \? 'Events' : [^\n]*, onBack: phoneBack \}/.test(src('src/ui/App.tsx')) && /\.ph-frame-body > \.ds-comp > \.ds-back \{\n\s*display: none;/.test(src('src/ui/competitions.css')));
  const detail = src('src/ui/CompDetail.tsx');
  check('comp page FEAT-8: Reinstate is offered for a withdrawn entry too, until the event is over', /manager && !over && !e\.neverDrawn && \(e\.status === 'disqualified' \|\| e\.status === 'withdrawn'\)/.test(detail));
  check('comp page: a match of a stage or an event that is over is nobody’s next match, and its entries get no buttons that are refused',
    /c\.status === playing\[m\.stage\]/.test(detail) && /manager && before && e\.status === 'waitlist'/.test(detail) && /!before && !over && e\.status === 'registered'/.test(detail) && /manager && !over && e\.status !== 'withdrawn'/.test(detail));
  check('comp page: the first driver to join a called match waits for the whole call, not ranked’s 35 s', /watchStagedStart\(Math\.max\(60_000, \(called\.graceEndsAt \?\? 0\) - \(Date\.now\(\) \+ skew\)\)\)/.test(src('src/ui/CompMatchPlay.tsx')));
  check('comp page FEAT-9: disqualifying a 2v2 solo entry says the partner plays on alone', /partnerLeft = c\.format === '2v2' && c\.teamMode === 'solo'/.test(detail) && /partnerLeft \? 'Their partner plays the remaining matches alone\.'/.test(detail));
  const manage = src('src/ui/CompManage.tsx');
  check('comp page FEAT-11: ending qualifications with Swiss rounds left to draw asks, then sends the override', /force: open > 0 \|\| early/.test(manage));
  check('comp page: before the start, and once it is over, the match desk is there and offers the note alone', /referee=\{referee\}/.test(detail) && /noteOnly = \['draft', 'published', 'completed', 'cancelled'\]/.test(manage) && /if \(noteOnly\) \{\n\s*return \(\n\s*<form[\s\S]{0,200}act\('note'\)/.test(manage));
  check('comp page: a match that waits for staff is not "next up" to its players', /myNext = mineLeft\.find\(\(m\) => !m\.held\)/.test(detail) && /waiting for the event’s staff/.test(detail));
  check('comp page: removing somebody during selection says when their place is lost', /lastPlace = c\.status === 'selection'/.test(detail) && detail.split('${lastPlace}').length === 3);
  const { noticeView } = await import('../src/notices');
  const told = (partner?: boolean): string => noticeView({ kind: 'competition.removed', game: null, message: null, data: { slug: 's', name: 'S', how: 'disqualified', ...(partner ? { partner } : {}) } } as unknown as Parameters<typeof noticeView>[0], () => '')?.lines.join(' ') ?? '';
  check('comp notice: a disqualified 2v2 player is told the partners play on, a 1v1 player that the opponents win', /partners play/.test(told(true)) && /opponents/.test(told()), `${told(true)} | ${told()}`);
  check('comp selection: too few entries does not ask for more beside "The playoffs can start"', !!none.stuck && !/Needs at least/.test(none.stuck), none.stuck);
  check('comp page FEAT-1: the referee is shown the matches that need a decision', /waiting\.map\(\(m\) => m\.label\)/.test(manage));
  const { HOST_REGIONS } = await import('../server/regions');
  const names = /const REGION_LABELS[^{]*\{([^}]*)\}/.exec(src('src/net/env.ts'))?.[1] ?? '';
  check('comp page FEAT-6: every region the server hosts in has a name in the editor’s list, which is a list', HOST_REGIONS.length === 8 && HOST_REGIONS.every((r) => names.includes(`${r}: '`)) && /<select className="ds-select" value=\{d\.region\}/.test(src('src/ui/CompEditor.tsx')));
}

console.log(failures === 0 ? `\nALL PASS (${checks} checks)` : `\n${failures} FAILURES (of ${checks} checks)`);
process.exit(failures === 0 ? 0 : 1);

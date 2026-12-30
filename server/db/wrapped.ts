/**
 * DSIM WRAPPED (2026-12): one account's year, read off tables that already exist. No migration,
 * no new tracking. The shape is `src/wrapped.ts`; the rules are in docs/area/accounts.md.
 *
 * Reads are per-user and index-served (`records_pb_idx`, `records_partner_idx`,
 * `match_participants_user_idx`, `practice_user_idx`), all in parallel. The two population-wide
 * reads (the match-count distribution behind "top X%", and DSIM's own totals) are ONE cached
 * promise shared by every caller.
 */

import type { GameId } from '../../src/types';
import { GAME_IDS } from '../../src/games/types';
import { BALANCE_VERSION } from '../../src/config';
import { isBadgeId } from '../../src/badges';
import { rewardHeadline, rewardPeriod, type RewardGrant } from '../../src/rewards';
import {
  downsample,
  longestStreak,
  topPercent,
  WRAPPED_MIN_PAIR,
  WRAPPED_YEAR,
  type PublicName,
  type WrappedBest,
  type WrappedData,
  type WrappedRanked,
} from '../../src/wrapped';
import { q } from './pool';
import { boardPhysics, currentSeasonNumber, NOT_STAND_IN, recordRank } from './repo';

const YEAR_START = `${WRAPPED_YEAR}-01-01T00:00:00Z`;
const YEAR_END = `${WRAPPED_YEAR + 1}-01-01T00:00:00Z`;

const POP_TTL_MS = 60 * 60_000;
const USER_TTL_MS = 10 * 60_000;
const USER_CACHE_MAX = 2000;
/** hard ceilings on the lists a single account can pull */
const RANKED_ROWS_MAX = 5000;
const BADGES_MAX = 100;
const POP_ROWS_MAX = 500_000;

/**
 * The IANA zone the hour and day figures are bucketed in. Anything that is not a plausible
 * zone name Node recognises is 'UTC'. The result is only ever passed to SQL as a bound parameter.
 */
export function coerceWrappedTz(raw: unknown): string {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > 64) return 'UTC';
  if (!/^[A-Za-z_+\-/0-9]+$/.test(raw)) return 'UTC';
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: raw });
    return raw;
  } catch {
    return 'UTC';
  }
}

const iso = (v: unknown): string => (v instanceof Date ? v.toISOString() : new Date(String(v)).toISOString());
const isGame = (v: unknown): v is GameId => typeof v === 'string' && (GAME_IDS as readonly string[]).includes(v);

/** a record row's drivetrain from one side's point of view; 'overall' (a mixed duo) resolves to that driver's own build */
const recDrv = (side: 'user' | 'partner'): string =>
  `case when r.drivetrain = 'overall'
        then coalesce(r.config->'${side === 'user' ? 'spec' : 'partnerSpec'}'->>'drivetrain', 'overall')
        else r.drivetrain end`;

/** every server-run match of $1 in [$2, $3): record runs on either side of a duo, and versus matches */
function events(cols: { game?: boolean; drv?: boolean; at?: boolean }): string {
  const sel = (g: string, d: string, a: string): string =>
    [cols.game ? `${g} as game` : '', cols.drv ? `${d} as drv` : '', cols.at ? `${a} as ts` : '']
      .filter(Boolean)
      .join(', ') || '1 as one';
  const win = (col: string): string => `${col} >= $2::timestamptz and ${col} < $3::timestamptz`;
  return `select ${sel('r.game', recDrv('user'), 'r.created_at')} from records r
            where r.user_id = $1 and ${win('r.created_at')}
          union all
          select ${sel('r.game', recDrv('partner'), 'r.created_at')} from records r
            where r.partner_id = $1 and ${win('r.created_at')}
          union all
          select ${sel('m.game', 'p.drivetrain', 'm.created_at')} from match_participants p
            join matches m on m.id = p.match_id
            where p.user_id = $1 and ${win('m.created_at')}`;
}

// ------------------------------------------------------------ population ------

interface Population {
  /** matches per account, highest first, accounts with at least one */
  counts: number[];
  games: number;
  hours: number;
}

let popCache: { at: number; p: Promise<Population> } | null = null;

async function readPopulation(): Promise<Population> {
  const [counts, plays, hours] = await Promise.all([
    q<{ n: number }>(
      `select count(*)::int as n from (
         select r.user_id as u from records r where r.created_at >= $1::timestamptz and r.created_at < $2::timestamptz
         union all
         select r.partner_id from records r
           where r.partner_id is not null and r.created_at >= $1::timestamptz and r.created_at < $2::timestamptz
         union all
         select p.user_id from match_participants p join matches m on m.id = p.match_id
           where m.created_at >= $1::timestamptz and m.created_at < $2::timestamptz and ${NOT_STAND_IN('p.user_id')}
       ) e group by u order by n desc limit ${POP_ROWS_MAX}`,
      [YEAR_START, YEAR_END],
    ),
    q<{ n: string | number | null }>(
      `select sum(n) as n from play_counts where day >= $1::date and day < $2::date`,
      [YEAR_START.slice(0, 10), YEAR_END.slice(0, 10)],
    ),
    q<{ s: string | number | null }>(`select sum(seconds) as s from user_activity`),
  ]);
  return {
    counts: counts.map((r) => Number(r.n)),
    games: Number(plays[0]?.n ?? 0),
    hours: Math.round(Number(hours[0]?.s ?? 0) / 3600),
  };
}

function population(now: number): Promise<Population> {
  if (popCache && now - popCache.at < POP_TTL_MS) return popCache.p;
  const p = readPopulation();
  const entry = { at: now, p };
  popCache = entry;
  p.catch(() => {
    if (popCache === entry) popCache = null;
  });
  return p;
}

// ------------------------------------------------------------- one player ------

async function readBests(userId: string): Promise<WrappedBest[]> {
  const rows = await q<{
    game: string; mode: string; drv: string; score: number; created_at: unknown; balance_version: number;
    physics: string; other_id: string | null; o_username: string | null; o_handle: string | null;
    first_score: number; first_at: unknown;
  }>(
    `with mine as (
       select r.id, r.game, r.mode, ${recDrv('user')} as drv, r.score, r.created_at, r.balance_version, r.physics,
              r.partner_id as other_id
         from records r
        where r.user_id = $1 and r.run_length = 'full'
          and r.created_at >= $2::timestamptz and r.created_at < $3::timestamptz
       union all
       select r.id, r.game, r.mode, ${recDrv('partner')}, r.score, r.created_at, r.balance_version, r.physics,
              r.user_id
         from records r
        where r.partner_id = $1 and r.run_length = 'full'
          and r.created_at >= $2::timestamptz and r.created_at < $3::timestamptz
     ), best as (
       select distinct on (game, mode) * from mine order by game, mode, score desc, created_at asc, id
     ), fst as (
       select distinct on (game, mode) game, mode, score, created_at from mine order by game, mode, created_at asc, id
     )
     select b.game, b.mode, b.drv, b.score, b.created_at, b.balance_version, b.physics, b.other_id,
            pr.username as o_username, pr.handle as o_handle,
            f.score as first_score, f.created_at as first_at
       from best b
       join fst f on f.game = b.game and f.mode = b.mode
       left join profiles pr on pr.user_id = b.other_id
      limit 12`,
    [userId, YEAR_START, YEAR_END],
  );
  const live = new Map<GameId, number>();
  const out = await Promise.all(
    rows.map(async (r): Promise<WrappedBest | null> => {
      if (!isGame(r.game) || (r.mode !== 'solo' && r.mode !== 'duo')) return null;
      const game = r.game;
      const mode = r.mode;
      let cur = live.get(game);
      if (cur === undefined) {
        cur = await currentSeasonNumber(BALANCE_VERSION, game);
        live.set(game, cur);
      }
      let rank: number | null = null;
      let boardSize: number | null = null;
      if (r.balance_version >= cur) {
        const phys = await boardPhysics(game, r.balance_version, cur);
        if (!phys || phys === r.physics) {
          const rr = await recordRank(userId, mode, 'overall', r.balance_version, game, r.other_id);
          rank = rr.rank;
          boardSize = rr.total;
        }
      }
      return {
        game,
        mode,
        drivetrain: r.drv,
        score: Number(r.score),
        at: iso(r.created_at),
        firstScore: Number(r.first_score),
        firstAt: iso(r.first_at),
        rank,
        boardSize,
        partner: mode === 'duo' && r.o_username ? { username: r.o_username, handle: r.o_handle ?? r.o_username } : null,
      };
    }),
  );
  const order = (g: GameId): number => GAME_IDS.indexOf(g);
  return out
    .filter((b): b is WrappedBest => b !== null)
    .sort((a, b) => b.score - a.score || order(a.game) - order(b.game) || a.mode.localeCompare(b.mode));
}

async function readRanked(userId: string): Promise<WrappedRanked> {
  const [rows, upsets] = await Promise.all([
    q<{ game: string; mode: string; rating_after: number | null; won: boolean | null; created_at: unknown }>(
      `select m.game, m.mode, p.rating_after, p.won, m.created_at
         from match_participants p join matches m on m.id = p.match_id
        where p.user_id = $1 and m.ranked
          and m.created_at >= $2::timestamptz and m.created_at < $3::timestamptz
        order by m.created_at, m.id limit ${RANKED_ROWS_MAX}`,
      [userId, YEAR_START, YEAR_END],
    ),
    q<{
      match_id: string; game: string; mode: string; created_at: unknown; score: number; oscore: number; gap: number;
      my_alliance: string;
    }>(
      `select m.id as match_id, m.game, m.mode, m.created_at, me.score, max(o.score) as oscore,
              (avg(o.rating_before) - me.rating_before)::float8 as gap, me.alliance as my_alliance
         from match_participants me
         join matches m on m.id = me.match_id
         join match_participants o on o.match_id = me.match_id and o.alliance <> me.alliance
        where me.user_id = $1 and m.ranked and me.won
          and me.rating_before is not null and o.rating_before is not null
          and m.created_at >= $2::timestamptz and m.created_at < $3::timestamptz
        group by m.id, m.game, m.mode, m.created_at, me.score, me.rating_before, me.alliance
       having avg(o.rating_before) > me.rating_before
        order by gap desc, m.created_at desc limit 1`,
      [userId, YEAR_START, YEAR_END],
    ),
  ]);

  const valid = rows.filter((r) => isGame(r.game) && (r.mode === '1v1' || r.mode === '2v2'));
  let peak: WrappedRanked['peak'] = null;
  const perBoard = new Map<string, { game: GameId; mode: '1v1' | '2v2'; n: number; series: number[] }>();
  for (const r of valid) {
    const game = r.game as GameId;
    const mode = r.mode as '1v1' | '2v2';
    const key = `${game}:${mode}`;
    let b = perBoard.get(key);
    if (!b) perBoard.set(key, (b = { game, mode, n: 0, series: [] }));
    b.n++;
    if (r.rating_after != null) {
      b.series.push(Number(r.rating_after));
      if (!peak || Number(r.rating_after) > peak.rating) {
        peak = { rating: Number(r.rating_after), game, mode, at: iso(r.created_at) };
      }
    }
  }
  let top: { game: GameId; mode: '1v1' | '2v2'; n: number; series: number[] } | null = null;
  for (const b of perBoard.values()) if (!top || b.n > top.n) top = b;

  let upset: WrappedRanked['upset'] = null;
  const u = upsets[0];
  if (u && isGame(u.game) && (u.mode === '1v1' || u.mode === '2v2') && Number(u.gap) > 0) {
    const names = await q<{ username: string; handle: string }>(
      `select pr.username, pr.handle from match_participants o
         join profiles pr on pr.user_id = o.user_id
        where o.match_id = $1 and o.alliance <> $2 and pr.username is not null
        order by o.user_id limit 4`,
      [u.match_id, u.my_alliance],
    );
    upset = {
      gap: Math.round(Number(u.gap)),
      game: u.game,
      mode: u.mode,
      score: Number(u.score),
      opponentScore: Number(u.oscore),
      opponents: names.map((n) => ({ username: n.username, handle: n.handle })),
      at: iso(u.created_at),
    };
  }

  return {
    matches: valid.length,
    wins: valid.filter((r) => r.won).length,
    losses: valid.filter((r) => r.won === false).length,
    peak,
    upset,
    series: top ? downsample(top.series) : [],
    seriesGame: top?.game ?? null,
    seriesMode: top?.mode ?? null,
  };
}

const named = (r: { username: string; handle: string }): PublicName => ({ username: r.username, handle: r.handle });

async function readRival(userId: string): Promise<WrappedData['rival']> {
  const rows = await q<{ username: string; handle: string; n: number; wins: number; losses: number }>(
    `select pr.username, pr.handle, count(*)::int as n,
            count(*) filter (where me.won)::int as wins, count(*) filter (where not me.won)::int as losses
       from match_participants me
       join matches m on m.id = me.match_id
       join match_participants o on o.match_id = me.match_id and o.alliance <> me.alliance
       join profiles pr on pr.user_id = o.user_id
      where me.user_id = $1 and pr.username is not null
        and m.created_at >= $2::timestamptz and m.created_at < $3::timestamptz
      group by o.user_id, pr.username, pr.handle
     having count(*) >= $4
      order by n desc, max(m.created_at) desc, o.user_id limit 1`,
    [userId, YEAR_START, YEAR_END, WRAPPED_MIN_PAIR],
  );
  const r = rows[0];
  if (!r) return null;
  return { name: named(r), matches: Number(r.n), wins: Number(r.wins), losses: Number(r.losses) };
}

async function readPartner(userId: string): Promise<WrappedData['partner']> {
  const rows = await q<{ username: string; handle: string; n: number }>(
    `with pairs as (
       select o.user_id as other, m.created_at as ts
         from match_participants me
         join matches m on m.id = me.match_id
         join match_participants o on o.match_id = me.match_id and o.alliance = me.alliance and o.user_id <> me.user_id
        where me.user_id = $1 and m.created_at >= $2::timestamptz and m.created_at < $3::timestamptz
       union all
       select r.partner_id, r.created_at from records r
        where r.user_id = $1 and r.partner_id is not null
          and r.created_at >= $2::timestamptz and r.created_at < $3::timestamptz
       union all
       select r.user_id, r.created_at from records r
        where r.partner_id = $1
          and r.created_at >= $2::timestamptz and r.created_at < $3::timestamptz
     )
     select pr.username, pr.handle, count(*)::int as n
       from pairs join profiles pr on pr.user_id = pairs.other
      where pr.username is not null
      group by pairs.other, pr.username, pr.handle
     having count(*) >= $4
      order by n desc, max(pairs.ts) desc, pairs.other limit 1`,
    [userId, YEAR_START, YEAR_END, WRAPPED_MIN_PAIR],
  );
  const r = rows[0];
  return r ? { name: named(r), matches: Number(r.n) } : null;
}

async function readRhythm(userId: string, tz: string): Promise<{ rows: Array<{ d: string; h: number; n: number }>; tz: string }> {
  const run = (zone: string) =>
    q<{ d: string; h: number; n: number }>(
      `select to_char(ts at time zone $4::text, 'YYYY-MM-DD') as d,
              extract(hour from ts at time zone $4::text)::int as h, count(*)::int as n
         from (${events({ at: true })}) e group by 1, 2`,
      [userId, YEAR_START, YEAR_END, zone],
    );
  try {
    return { rows: await run(tz), tz };
  } catch (e) {
    // a zone Node knows and the database does not
    if (tz === 'UTC') throw e;
    return { rows: await run('UTC'), tz: 'UTC' };
  }
}

async function readBadges(userId: string): Promise<WrappedData['badges']> {
  const rows = await q<{ id: string; reason: unknown; items: unknown; created_at: unknown }>(
    `select g.id, g.reason, g.items, g.created_at from reward_grants g
      where g.user_id = $1 and g.claimed_at is not null and g.revoked_at is null
        and g.created_at >= $2::timestamptz and g.created_at < $3::timestamptz
      order by g.created_at, g.id limit ${BADGES_MAX}`,
    [userId, YEAR_START, YEAR_END],
  );
  const out: WrappedData['badges'] = [];
  for (const r of rows) {
    const items = Array.isArray(r.items) ? (r.items as RewardGrant['items']) : [];
    const reason = (r.reason && typeof r.reason === 'object' ? r.reason : { kind: 'other' }) as RewardGrant['reason'];
    for (const it of items) {
      if (it.kind !== 'badge' || !isBadgeId(it.id)) continue;
      const head = rewardHeadline({ reason, items: [it] });
      const period = rewardPeriod(reason);
      out.push({ id: it.id, reason: period ? `${head} · ${period}` : head, at: iso(r.created_at) });
    }
  }
  return out;
}

async function compute(userId: string, tzIn: string, now: number): Promise<WrappedData> {
  const [prof, evRows, activity, practice, bests, ranked, rival, partner, rhythmRead, badges, pop] = await Promise.all([
    q<{ handle: string; username: string | null }>(`select handle, username from profiles where user_id = $1`, [userId]),
    q<{ game: string; drv: string; n: number }>(
      `select game, drv, count(*)::int as n from (${events({ game: true, drv: true })}) e group by 1, 2`,
      [userId, YEAR_START, YEAR_END],
    ),
    q<{ game: string; seconds: number }>(`select game, seconds from user_activity where user_id = $1`, [userId]),
    q<{ n: number }>(
      `select count(*)::int as n from practice_runs
        where user_id = $1 and created_at >= $2::timestamptz and created_at < $3::timestamptz`,
      [userId, YEAR_START, YEAR_END],
    ),
    readBests(userId),
    readRanked(userId),
    readRival(userId),
    readPartner(userId),
    readRhythm(userId, tzIn),
    readBadges(userId),
    population(now),
  ]);

  const byGame = Object.fromEntries(GAME_IDS.map((g) => [g, { matches: 0, seconds: 0 }])) as WrappedData['totals']['byGame'];
  const drvCount = new Map<string, number>();
  let matches = 0;
  for (const r of evRows) {
    if (!isGame(r.game)) continue;
    byGame[r.game].matches += Number(r.n);
    matches += Number(r.n);
    drvCount.set(r.drv, (drvCount.get(r.drv) ?? 0) + Number(r.n));
  }
  let seconds = 0;
  for (const r of activity) {
    if (!isGame(r.game)) continue;
    byGame[r.game].seconds += Number(r.seconds);
    seconds += Number(r.seconds);
  }

  let top: WrappedData['top'] = null;
  if (matches > 0) {
    let game: GameId = GAME_IDS[0];
    for (const g of GAME_IDS) if (byGame[g].matches > byGame[game].matches) game = g;
    let drivetrain = 'overall';
    let dn = 0;
    for (const [d, n] of [...drvCount].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))) {
      if (d === 'overall') continue;
      drivetrain = d;
      dn = n;
      break;
    }
    top = { game, drivetrain, drivetrainMatches: dn };
  }

  const month = new Array<number>(12).fill(0);
  const hour = new Array<number>(24).fill(0);
  const days = new Set<string>();
  for (const r of rhythmRead.rows) {
    const n = Number(r.n);
    const y = Number(r.d.slice(0, 4));
    // the year is UTC; a local date just across either edge folds into its first or last month
    const m = y < WRAPPED_YEAR ? 0 : y > WRAPPED_YEAR ? 11 : Number(r.d.slice(5, 7)) - 1;
    month[m] += n;
    hour[Number(r.h)] += n;
    days.add(r.d);
  }
  const streak = longestStreak([...days].sort());

  return {
    year: WRAPPED_YEAR,
    generatedAt: new Date(now).toISOString(),
    tz: rhythmRead.tz,
    handle: prof[0]?.handle ?? '',
    username: prof[0]?.username ?? null,
    totals: { matches, practice: Number(practice[0]?.n ?? 0), seconds, byGame },
    top,
    best: bests,
    ranked,
    rival,
    partner,
    rhythm: { byMonth: month, byHour: hour, activeDays: days.size, longestStreak: streak.length, streakEnd: streak.end },
    badges,
    standing: matches > 0 && pop.counts.length > 0 ? { top: topPercent(matches, pop.counts), population: pop.counts.length } : null,
    community: { games: pop.games, players: pop.counts.length, hours: pop.hours },
  };
}

const userCache = new Map<string, { at: number; p: Promise<WrappedData> }>();

/** this account's year, cached 10 minutes per account and zone; `tz` is already `coerceWrappedTz`'d */
export function getWrapped(userId: string, tz: string): Promise<WrappedData> {
  const now = Date.now();
  const key = `${userId}|${tz}`;
  const hit = userCache.get(key);
  if (hit && now - hit.at < USER_TTL_MS) return hit.p;
  const p = compute(userId, tz, now);
  const entry = { at: now, p };
  userCache.delete(key);
  userCache.set(key, entry);
  while (userCache.size > USER_CACHE_MAX) {
    const oldest = userCache.keys().next().value;
    if (oldest === undefined) break;
    userCache.delete(oldest);
  }
  p.catch(() => {
    if (userCache.get(key) === entry) userCache.delete(key);
  });
  return p;
}

/** test seam: forget every cached answer */
export function resetWrappedCacheForTests(): void {
  userCache.clear();
  popCache = null;
}

/**
 * DSIM WRAPPED — one signed-in player's year, as a short run of cards.
 *
 * This file is the CONTRACT between `server/db/wrapped.ts` (which fills `WrappedData` from the
 * tables that already exist; no migration, no new tracking) and `src/ui/wrapped/` (which draws
 * it). It is DOM-free and server-safe: the server imports the types and the window constants,
 * the client imports everything, and `npm test` pins `wrappedCards`.
 *
 * WHAT A YEAR MEANS. A UTC calendar year, `[YYYY-01-01, YYYY+1-01-01)`, read off `created_at`.
 * DSIM launched in July 2026, so 2026 is the only year this answers; the route refuses any
 * other. Two sources have shorter histories and the data says so instead of hiding it:
 * playtime (`user_activity`, a lifetime counter with no dates) began on 2026-08-09, and offline
 * practice runs were first kept on 2026-09-05.
 *
 * WHO IS NAMED. Only the player themself, and other accounts by their PUBLIC @username (the name
 * every board and match history already prints). An account without a username is never named:
 * the rival or partner slot passes to the next person who has one, or stays empty.
 */

import type { GameId } from './games/types';

/** the one year this build answers */
export const WRAPPED_YEAR = 2026;
/** the entry points (home card, profile menu) show inside this window. The page answers before it,
 *  so testers can open it early; at the close ALL of it goes: entry points, `/wrapped` and the API
 *  route (owner: "Make the 2026 Wrapped disappear on January 15th."). Midnight Pacific. */
export const WRAPPED_OPENS = Date.parse('2026-12-15T00:00:00Z');
export const WRAPPED_CLOSES = Date.parse('2027-01-15T08:00:00Z');
/** below this many matches in the year the player gets the short version */
export const WRAPPED_MIN_MATCHES = 5;
/** a rival or partner needs at least this many shared matches to be named */
export const WRAPPED_MIN_PAIR = 3;
/** the first day `user_activity` counted playtime */
export const PLAYTIME_SINCE = '2026-08-09';

export function wrappedOpen(now = Date.now()): boolean {
  return now >= WRAPPED_OPENS && now < WRAPPED_CLOSES;
}

/** is it over? `/wrapped` then opens Home and `/api/user/wrapped` is a 404 */
export function wrappedClosed(now = Date.now()): boolean {
  return now >= WRAPPED_CLOSES;
}

/**
 * WHERE THE PAGE IS OFFERED (Home's card, the profile menu, the invitation, the dot), as pure
 * functions over a key-value store so `npm test` holds them. After the window: nothing, for anyone.
 *
 *  - inside the window: every signed-in player gets 'open'; signed out gets 'signin'
 *  - before it: an ADMIN (the account the Admin page already recognises) gets 'preview', and so
 *    does a local development build with the sample switch on; everyone else gets nothing, so
 *    the launch stays quiet
 */
export type WrappedEntry = 'open' | 'preview' | 'signin' | null;

export function wrappedEntry(o: { now?: number; signedIn: boolean; admin: boolean; dev: boolean }): WrappedEntry {
  if (wrappedOpen(o.now)) return o.signedIn || o.dev ? 'open' : 'signin';
  if ((o.now ?? Date.now()) < WRAPPED_OPENS && (o.dev || (o.signedIn && o.admin))) return 'preview';
  return null;
}

/** the slice of Storage these helpers use */
export interface WrappedKV {
  get(key: string): string | null;
  set(key: string, value: string): void;
}

/** per account: the year the page was last opened, and the year the invitation was last settled */
interface WrappedFlags {
  seen?: number;
  invited?: number;
}

function readFlags(kv: WrappedKV, key: string): Record<string, WrappedFlags> {
  try {
    const v: unknown = JSON.parse(kv.get(key) ?? '{}');
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, WrappedFlags>) : {};
  } catch {
    return {};
  }
}

function writeFlag(kv: WrappedKV, key: string, uid: string, patch: WrappedFlags): void {
  const all = readFlags(kv, key);
  all[uid] = { ...all[uid], ...patch };
  try {
    kv.set(key, JSON.stringify(all));
  } catch {
    /* storage full or blocked: the invitation may show again, which costs nothing */
  }
}

/** the dot: this account has not opened the page this year */
export function wrappedUnseen(kv: WrappedKV, key: string, uid: string): boolean {
  return readFlags(kv, key)[uid]?.seen !== WRAPPED_YEAR;
}

/** the one-time invitation: inside the window, once per account per year, never after opening */
export function wrappedInvite(kv: WrappedKV, key: string, uid: string, now = Date.now()): boolean {
  if (!wrappedOpen(now)) return false;
  const f = readFlags(kv, key)[uid];
  return f?.invited !== WRAPPED_YEAR && f?.seen !== WRAPPED_YEAR;
}

/** Later (or Open): the invitation is settled for this year; the dot stays until the page is opened */
export function wrappedInvited(kv: WrappedKV, key: string, uid: string): void {
  writeFlag(kv, key, uid, { invited: WRAPPED_YEAR });
}

/** the page was opened: clears the dot and the invitation */
export function wrappedOpened(kv: WrappedKV, key: string, uid: string): void {
  writeFlag(kv, key, uid, { seen: WRAPPED_YEAR, invited: WRAPPED_YEAR });
}

/** how long a "sign in to see it" click stays good for (a sign-in can leave the page and come back) */
export const WRAPPED_SIGNIN_TTL_MS = 15 * 60_000;

/** the stored stamp of a "sign in to see it" click is still good */
export function wrappedSignInPending(raw: string | null, now = Date.now()): boolean {
  const t = Number(raw);
  return Number.isFinite(t) && t > 0 && now - t >= 0 && now - t < WRAPPED_SIGNIN_TTL_MS && wrappedOpen(now);
}

/** another account, named only by what is already public */
export interface PublicName {
  username: string;
  handle: string;
}

export interface WrappedBest {
  game: GameId;
  mode: 'solo' | 'duo';
  drivetrain: string;
  /** the year's best FULL run (auto-only runs never count here) */
  score: number;
  at: string;
  /** the player's first full run of the year in the same game and mode */
  firstScore: number;
  firstAt: string;
  /** place on the LIVE season board (`recordRank`), or null when this run is not on it
   *  (an older season, the other physics era, or a cleared record) */
  rank: number | null;
  /** entries on that board; null with `rank` */
  boardSize: number | null;
  /** the other driver of a duo run, when they have a public username */
  partner: PublicName | null;
}

export interface WrappedRanked {
  matches: number;
  wins: number;
  losses: number;
  /** the highest `rating_after` of the year, and where */
  peak: { rating: number; game: GameId; mode: '1v1' | '2v2'; at: string } | null;
  /** the ranked WIN with the largest rating gap in the opponents' favour (mean opponent
   *  `rating_before` − own `rating_before`), only when that gap is > 0 */
  upset: {
    gap: number;
    game: GameId;
    mode: '1v1' | '2v2';
    score: number;
    opponentScore: number;
    /** the opposing alliance's public names (an unnamed opponent is left out) */
    opponents: PublicName[];
    at: string;
  } | null;
  /** `rating_after` of each ranked match, oldest first, in the game × mode the player played
   *  ranked most; downsampled to at most 60 points (first and last kept) */
  series: number[];
  seriesGame: GameId | null;
  seriesMode: '1v1' | '2v2' | null;
}

export interface WrappedData {
  year: number;
  /** ISO time the numbers were read */
  generatedAt: string;
  /** the IANA zone the hour and day figures were bucketed in (the client's, or 'UTC') */
  tz: string;
  handle: string;
  username: string | null;

  totals: {
    /** server-run matches in the year: record runs (full and auto-only) + versus matches */
    matches: number;
    /** offline practice runs kept in the year (client-reported; shown apart, never summed) */
    practice: number;
    /** seconds of server-measured match time since `PLAYTIME_SINCE` */
    seconds: number;
    byGame: Record<GameId, { matches: number; seconds: number }>;
  };

  /** most-played game and drivetrain (by matches); null with no matches */
  top: { game: GameId; drivetrain: string; drivetrainMatches: number } | null;

  /** the best run per game × mode that has one, highest score first */
  best: WrappedBest[];

  ranked: WrappedRanked;

  /** the opponent faced most in versus matches (ranked and custom), with the player's record */
  rival: { name: PublicName; matches: number; wins: number; losses: number } | null;
  /** the account the player drove beside most: a 2v2 alliance partner or a duo record partner */
  partner: { name: PublicName; matches: number } | null;

  rhythm: {
    /** matches per month, January first (12 entries) */
    byMonth: number[];
    /** matches per local hour of day (24 entries) */
    byHour: number[];
    /** distinct local days with at least one match */
    activeDays: number;
    /** the longest run of consecutive active local days, and its last day (YYYY-MM-DD) */
    longestStreak: number;
    streakEnd: string | null;
  };

  /** badges granted in the year and claimed (`reward_grants`, revoked excluded) */
  badges: Array<{ id: string; reason: string; at: string }>;

  /** "top X%" by server-run matches among every account with at least one in the year;
   *  `top` is 1–100, rounded UP so nobody is "top 0%" */
  standing: { top: number; population: number } | null;

  /** DSIM as a whole in the year (cached server-wide) */
  community: {
    /** every game played, all sources (`play_counts`), since its first day 2026-09-25 */
    games: number;
    /** accounts with at least one server-run match in the year */
    players: number;
    /** server-measured hours played by everyone (`user_activity`) */
    hours: number;
  };
}

export type WrappedCardId =
  | 'title'
  | 'time'
  | 'game'
  | 'best'
  | 'ranked'
  | 'people'
  | 'rhythm'
  | 'badges'
  | 'standing'
  | 'community'
  | 'summary';

/** whether the player gets the short version */
export function wrappedShort(d: WrappedData): boolean {
  return d.totals.matches < WRAPPED_MIN_MATCHES;
}

/**
 * THE CARDS THIS PLAYER SEES, IN ORDER. A card whose figure would be empty is left out rather
 * than drawn with a zero; the short version is the title, the time, DSIM's year and the summary.
 * With no match at all it is the title card alone, saying to play one.
 */
export function wrappedCards(d: WrappedData): WrappedCardId[] {
  if (d.totals.matches === 0) return ['title'];
  if (wrappedShort(d)) return ['title', 'time', 'community', 'summary'];
  const out: WrappedCardId[] = ['title', 'time'];
  if (d.top) out.push('game');
  if (d.best.length > 0) out.push('best');
  if (d.ranked.matches > 0) out.push('ranked');
  if (d.rival || d.partner) out.push('people');
  if (d.rhythm.activeDays >= 3) out.push('rhythm');
  if (d.badges.length > 0) out.push('badges');
  if (d.standing) out.push('standing');
  out.push('community', 'summary');
  return out;
}

/** keep at most `max` points, always the first and last, evenly spaced between */
export function downsample(xs: number[], max = 60): number[] {
  if (xs.length <= max) return xs.slice();
  const out: number[] = [];
  for (let i = 0; i < max; i++) out.push(xs[Math.round((i * (xs.length - 1)) / (max - 1))]);
  return out;
}

/** the longest run of consecutive days in a sorted list of distinct `YYYY-MM-DD` */
export function longestStreak(days: string[]): { length: number; end: string | null } {
  let best = 0;
  let end: string | null = null;
  let run = 0;
  let prev = NaN;
  for (const day of days) {
    const t = Date.parse(`${day}T00:00:00Z`) / 86_400_000;
    run = t === prev + 1 ? run + 1 : 1;
    prev = t;
    if (run > best) {
      best = run;
      end = day;
    }
  }
  return { length: best, end };
}

/** "top X%": the share of players with STRICTLY more matches, plus this one, rounded up */
export function topPercent(mine: number, sortedDesc: number[]): number {
  if (sortedDesc.length === 0) return 100;
  let ahead = 0;
  while (ahead < sortedDesc.length && sortedDesc[ahead] > mine) ahead++;
  return Math.min(100, Math.max(1, Math.ceil(((ahead + 1) / sortedDesc.length) * 100)));
}

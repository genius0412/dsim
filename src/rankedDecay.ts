/**
 * RANKED DECAY: a board rating nobody defends slides down, and playing wins it back.
 *
 *   board rating = skill rating − decay
 *
 * THE SKILL RATING IS NEVER TOUCHED. Glicko-2 (`server/ranked.ts`), the matchmaker, the intro
 * card and `ratingRecalc.ts` keep reading `elo_ratings.rating`. Only the number a leaderboard
 * shows and sorts by is lowered, so a returning player is still matched at their real strength,
 * no points leave the pool, and an act can still be replayed exactly from its match log.
 *
 *  1. PROTECTION. A counting match gives PROTECT_DAYS_PER_MATCH days without decay, banked up
 *     to PROTECT_DAYS_MAX. One counting match a week holds a rating for good.
 *  2. DECAY. With the bank empty, the board rating loses DECAY_PER_DAY of whatever it has
 *     above DECAY_FLOOR, each day. So it is steepest at the top, slows as it goes, never takes
 *     anybody below the floor, and does not exist for a player already under it.
 *  3. WINNING IT BACK. A counting match clears WIN_BACK_PER_MATCH of it, win or lose. It never
 *     passes DECAY_MAX, so nobody is ever more than DECAY_MAX / WIN_BACK_PER_MATCH = 5 matches
 *     from having all of it back.
 *  4. WHAT COUNTS. A ranked match, once per opponent every SAME_OPPONENT_DAYS of the same act (a
 *     new act is a new board with nothing banked, so its first match always counts). A PRIVATE
 *     ranked 1v1 (one party token on both sides) never counts: two friends must not be able to
 *     hold each other's places. Nobody can start one now (`RETIRED_FORMATS`, `src/net/protocol.ts`),
 *     so no screen mentions it; the rule stays for a queue that ever brings them back.
 *
 * LAZY, like the idle RD growth: a state is brought up to date when it is read or a match is
 * written. There is no nightly job, which would wake the database for nothing. The leaderboard
 * does the same sum in SQL (`decaySql` in server/db/repo.ts); `npm run dbtest` holds the two
 * together, so change both or neither.
 *
 * The numbers were picked on BIOBUZZ Act 2's real matches: see docs/area/accounts.md.
 */
import type { GameId } from './types';

export const PROTECT_DAYS_PER_MATCH = 7;
export const PROTECT_DAYS_MAX = 21;
export const DECAY_PER_DAY = 0.01;
/** nobody decays below this. New boards start at 1000 */
export const DECAY_FLOOR = 1200;
export const DECAY_MAX = 250;
export const WIN_BACK_PER_MATCH = 50;
export const SAME_OPPONENT_DAYS = 14;

/**
 * THE BOARDS THAT DECAY. A board belongs here only if its queue is busy enough that a match a
 * week is easy to find: DECODE 1v1 had 15 matches in its last 30 days when this was written and
 * every 2v2 ladder is thinner still, so decay there would punish an empty queue.
 *
 * Adding one also needs a migration that starts its existing rows with a full bank, as 0066
 * does. Without it they begin with none, and lose their first points a week after their next
 * match.
 */
export const DECAY_BOARDS: readonly { game: GameId; mode: '1v1' | '2v2' }[] = [{ game: 'biobuzz', mode: '1v1' }];
export const decays = (game: GameId | undefined, mode: '1v1' | '2v2'): boolean =>
  DECAY_BOARDS.some((b) => b.game === (game ?? 'decode') && b.mode === mode);

const DAY_MS = 86_400_000;

export interface DecayState {
  /** points currently held off the board rating */
  points: number;
  /** ms: nothing decays before this */
  protectedUntil: number;
  /** ms: the instant `points` is correct for */
  at: number;
}

/** why a match did not count: a private challenge, or an opponent already counted lately */
export type DecaySkip = 'private' | 'repeat';

/** a board with nothing decayed yet, protected for `days` from now. Pure. */
export function freshDecay(now: number, days = 0): DecayState {
  return { points: 0, protectedUntil: now + days * DAY_MS, at: now };
}

/** the most a skill rating can have decayed: never past the floor, never past DECAY_MAX */
const limit = (rating: number): number => Math.min(DECAY_MAX, Math.max(0, rating - DECAY_FLOOR));

/** bring a state up to `now`, with the skill rating it has held since. Pure. */
export function decayTo(s: DecayState, rating: number, now: number): DecayState {
  const at = Math.max(s.at, now);
  const days = Math.max(0, at - Math.max(s.at, s.protectedUntil)) / DAY_MS;
  const above = Math.max(0, rating - DECAY_FLOOR);
  const points = above - (above - Math.min(s.points, above)) * Math.pow(1 - DECAY_PER_DAY, days);
  return { points: Math.min(points, limit(rating)), protectedUntil: s.protectedUntil, at };
}

/** does this match count, and if not, why? `lastCounted` is when these two last played a match
 *  that did. Pure. */
export function decaySkip(isPrivate: boolean, lastCounted: number | null, now: number): DecaySkip | null {
  if (isPrivate) return 'private';
  return lastCounted !== null && now - lastCounted < SAME_OPPONENT_DAYS * DAY_MS ? 'repeat' : null;
}

/** the state after a rated match. `before`/`after` are the SKILL ratings around it. Pure. */
export function decayAfterMatch(
  s: DecayState,
  before: number,
  after: number,
  now: number,
  counts: boolean,
): DecayState {
  const cur = decayTo(s, before, now);
  if (!counts) return { ...cur, points: Math.min(cur.points, limit(after)) };
  return {
    points: Math.min(Math.max(0, cur.points - WIN_BACK_PER_MATCH), limit(after)),
    protectedUntil: Math.min(
      Math.max(cur.protectedUntil, cur.at) + PROTECT_DAYS_PER_MATCH * DAY_MS,
      cur.at + PROTECT_DAYS_MAX * DAY_MS,
    ),
    at: cur.at,
  };
}

/** what the leaderboard shows and sorts by: whole points off, half rounding up, as `decaySql`. Pure. */
export function boardRating(s: DecayState, rating: number, now: number): number {
  return rating - Math.round(decayTo(s, rating, now).points);
}

/** the server sends a mode never played at its 1000 starting rating: no profile shows that */
export const playedOnly = <T extends { games: number }>(elo: T[]): T[] => elo.filter((e) => e.games > 0);

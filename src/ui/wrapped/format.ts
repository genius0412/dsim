import type { GameId } from '../../games/types';
import { SEASON_ORDER, seasonFor } from '../../seasons';
import { DRIVETRAIN_LABELS } from '../labelData';
import type { WrappedData, PublicName } from '../../wrapped';
import { winLossText } from '../../playtime';

/**
 * THE WORDS AND NUMBERS OF A WRAPPED YEAR, shared by the cards and the share image so the two never
 * print the same value two ways. DOM-free.
 *
 * Everything is `en-US`: the page's labels are English, and a month written in another language
 * beside them read as a mistake.
 */

export const fmtInt = (n: number): string => Math.round(n).toLocaleString('en-US');

/** `41 h 12 m`, `37 m`; whole minutes, rounded */
export function fmtHM(seconds: number): string {
  const m = Math.max(0, Math.round(seconds / 60));
  const h = Math.floor(m / 60);
  return h > 0 ? `${fmtInt(h)} h ${m % 60} m` : `${m} m`;
}

export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;
export const MONTHS_LONG = [
  'January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December',
] as const;

/** a calendar day (`YYYY-MM-DD`) as `Aug 9`, read as written: no zone can move it */
export function fmtDay(ymd: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(ymd);
  if (!m) return ymd;
  return `${MONTHS[Number(m[2]) - 1] ?? ''} ${Number(m[3])}`;
}

/** an instant as the day it was in `tz` (the zone the year was bucketed in), `Nov 29` */
export function fmtAt(iso: string, tz: string): string {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return '';
  try {
    return new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: tz });
  } catch {
    return new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  }
}

export const gameName = (g: GameId): string => seasonFor(g).name;
export const drivetrainName = (d: string): string => (DRIVETRAIN_LABELS as Record<string, string>)[d] ?? d;
export const modeName = (m: 'solo' | 'duo' | '1v1' | '2v2'): string => (m === 'solo' ? 'Solo' : m === 'duo' ? 'Duo' : m);
export const winLoss = (w: number, l: number): string => `${w}–${l}`;
/** a record over `matches`: the ties are what is left of them */
export const winLossTie = (r: { matches: number; wins: number; losses: number }): string => winLossText({ played: r.matches, wins: r.wins, losses: r.losses });
export const at = (p: PublicName): string => `@${p.username}`;

/** the games in registry order with their share of the year, largest first; games with none left out */
export function gameSplit(d: WrappedData): { game: GameId; matches: number; seconds: number }[] {
  return SEASON_ORDER.map((game) => ({ game, ...(d.totals.byGame[game] ?? { matches: 0, seconds: 0 }) }))
    .filter((g) => g.matches > 0 || g.seconds > 0)
    .sort((a, b) => b.matches - a.matches);
}

/** the index of the largest value (the first on a tie), or -1 when all are 0 */
export function peakIndex(xs: readonly number[]): number {
  let best = -1;
  for (let i = 0; i < xs.length; i++) if (xs[i] > 0 && (best < 0 || xs[i] > xs[best])) best = i;
  return best;
}

export interface Headline {
  label: string;
  value: string;
}

/**
 * The year in at most six values, for the summary card and the share image. Taken in this order,
 * each only when it has something to say: time, matches, top game, best run, ranked, standing,
 * then practice and active days to fill a short year.
 */
export function headlines(d: WrappedData): Headline[] {
  const out: Headline[] = [];
  if (d.totals.seconds > 0) out.push({ label: 'Time', value: fmtHM(d.totals.seconds) });
  out.push({ label: 'Matches', value: fmtInt(d.totals.matches) });
  if (d.top) out.push({ label: 'Top game', value: gameName(d.top.game) });
  const best = d.best[0];
  if (best) out.push({ label: `Best · ${gameName(best.game)}`, value: fmtInt(best.score) });
  if (d.ranked.matches > 0) out.push({ label: 'Ranked', value: winLossTie(d.ranked) });
  if (d.standing) out.push({ label: 'Standing', value: `Top ${d.standing.top}%` });
  if (d.totals.practice > 0) out.push({ label: 'Practice runs', value: fmtInt(d.totals.practice) });
  if (d.rhythm.activeDays > 0) out.push({ label: 'Active days', value: fmtInt(d.rhythm.activeDays) });
  return out.slice(0, 6);
}

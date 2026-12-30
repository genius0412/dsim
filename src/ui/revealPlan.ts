import type { Alliance } from '../types';

/**
 * WHAT THE RESULTS SCREEN SHOWS AND WHEN, as plain data: no DOM, so the rows and the timings can be read and
 * checked in one place. `Results.tsx` draws the rows, `revealPlay.ts` plays the timings.
 *
 * Every time is ms from the instant the score is final, which is also when the field's own results sound
 * starts (`match_result.wav`). That recording swells at 0.3 s and strikes at 1.35 s, so the panels arrive
 * on the swell and the first number (a solo run's whole total) lands on the strike.
 */

/** one section of the breakdown: its rows are `[label, one value per column]` */
export type Section = readonly [title: string, rows: readonly (readonly [string, readonly number[]])[]];

export interface SheetLine {
  label: string;
  values: readonly number[];
}
/** a section as it is drawn: its own line with the sum, and a line under it for every row it is made of */
export interface SheetGroup extends SheetLine {
  /** the one row of a section that has one, under its name: the figure is already on the section's line */
  note: string;
  lines: readonly SheetLine[];
}

const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

/** nothing is left out: a section worth 0 is a line that says 0 (penalties above all) */
export const sheetGroups = (sections: readonly Section[]): SheetGroup[] =>
  sections.map(([label, rows]) => ({
    label,
    values: rows[0]?.[1].map((_, i) => rows.reduce((n, [, v]) => n + v[i], 0)) ?? [],
    note: rows.length === 1 && !same(rows[0][0], label) ? rows[0][0] : '',
    lines: rows.length > 1 ? rows.map(([l, values]) => ({ label: l, values })) : [],
  }));

/** how many of the table's own units tall it is (results.css): a section's line, a small line, the air between */
export const sheetHeight = (groups: readonly SheetGroup[]): number =>
  groups.reduce((n, g) => n + 4 + 2.8 * (g.lines.length || (g.note ? 1 : 0)), 0) + 1.7 * (groups.length - 1);

/** the running totals once each section is in. The last lands on the saved finals whatever the rows add up to. */
export function runningTotals(groups: readonly SheetGroup[], finals: readonly number[]): number[][] {
  const run = finals.map(() => 0);
  const out = groups.map((g) => run.map((_, i) => Math.max(0, (run[i] += g.values[i] ?? 0))));
  if (out.length) out[out.length - 1] = [...finals];
  return out;
}

/** ms: the strike in the results sound */
export const STRIKE_MS = 1350;
/** the panels' way in */
export const SWEEP_MS = 900;
/** the winner's push */
export const PUSH_MS = 820;
/** the bar with the actions coming up */
export const BAR_MS = 420;
/** a run waits at most this long past its number for the server's ranking */
export const BEST_WAIT_MS = 700;
/** a skip: from wherever everything was to where it rests */
export const SKIP_MS = 200;

interface RevealShape {
  /** how many sections come up */
  groups: number;
  finals: readonly number[];
  /** null on a run with no opponent */
  winner: Alliance | 'tie' | null;
  /** practice against bots: the same moments, closer together, because it is played over and over */
  brisk: boolean;
}

export interface RevealTimes {
  /** when each section comes up */
  steps: readonly number[];
  /** how long a section takes to count in */
  countMs: number;
  /** the held breath before the last section of a close match, or null */
  suspense: { at: number; ms: number } | null;
  /** the verdict (versus), or where a run asks whether it was a best */
  verdict: number;
  /** from the verdict to the actions; a best is held longer */
  holdMs: number;
  bestHoldMs: number;
}

/** a score is CLOSE when the last section could still have turned it, or nearly */
const isClose = ([a, b]: readonly number[]): boolean => Math.abs(a - b) <= Math.max(5, 0.1 * Math.max(a, b));

export function revealTimes({ groups: n, finals, winner, brisk }: RevealShape): RevealTimes {
  if (winner === null) {
    // one count, landing on the strike; the sections come up inside it
    const from = 480;
    const steps = Array.from({ length: n }, (_, i) => from + (i * (STRIKE_MS - 100 - from)) / Math.max(1, n - 1));
    return { steps, countMs: 0, suspense: null, verdict: STRIKE_MS + 420, holdMs: 850, bestHoldMs: 1400 };
  }
  const first = brisk ? 850 : STRIKE_MS;
  const every = brisk ? 210 : Math.min(520, Math.max(330, 2100 / Math.max(1, n)));
  const countMs = Math.min(420, every * 0.95);
  const breath = brisk ? 60 : isClose(finals) ? 760 : 180;
  const steps = Array.from({ length: n }, (_, i) => first + i * every + (i === n - 1 && n > 1 ? breath : 0));
  const last = steps[n - 1] ?? first;
  return {
    steps,
    countMs,
    suspense: breath > 400 && n > 1 ? { at: last - breath, ms: breath } : null,
    verdict: last + (n ? countMs : 0) + (brisk ? 80 : 220),
    holdMs: brisk ? 1100 : 1700,
    bestHoldMs: 0,
  };
}

/** the cards line on a panel: `Red card · 2 yellow cards`, or ''. A yellow costs no points, so it is in no row of the table */
export function cardsLine(red: boolean, yellow = 0): string {
  return [red && 'Red card', yellow > 0 && (yellow > 1 ? `${yellow} yellow cards` : 'Yellow card')].filter(Boolean).join(' · ');
}

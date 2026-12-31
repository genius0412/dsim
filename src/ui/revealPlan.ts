import type { HudCard } from '../game';
import { ruleCode } from '../penaltyFeed';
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
/** the referee's cards, between the count and the verdict: all the yellows are one beat, all the reds another */
export const YELLOW_MS = 1200;
/** ...a yellow's, with a red still to come */
export const YELLOW_FIRST_MS = 700;
export const RED_MS = 1800;
/** a red is up this long before the total it takes away drops */
export const DROP_AFTER_MS = 750;
export const DROP_MS = 450;
/** a skip: from wherever everything was to where it rests */
export const SKIP_MS = 200;

type CardColour = HudCard['colour'];

interface RevealShape {
  /** how many sections come up */
  groups: number;
  /** what the count lands on */
  finals: readonly number[];
  /** null on a run with no opponent */
  winner: Alliance | 'tie' | null;
  /** the colours of the cards shown in this match */
  cards?: readonly CardColour[];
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
  /** when the cards of each colour come up, and when a red's total starts to drop */
  yellow: number | null;
  red: number | null;
  drop: number | null;
  /** the verdict (versus), or where a run asks whether it was a best */
  verdict: number;
  /** from the verdict to the actions; a best is held longer */
  holdMs: number;
  bestHoldMs: number;
}

/** a score is CLOSE when the last section could still have turned it, or nearly */
const isClose = ([a, b]: readonly number[]): boolean => Math.abs(a - b) <= Math.max(5, 0.1 * Math.max(a, b));

/** how much longer the cards make it */
export function cardBeats(cards: readonly CardColour[], brisk: boolean): { yellowMs: number; redMs: number } {
  const pace = brisk ? 0.65 : 1;
  const red = cards.includes('red');
  return { yellowMs: cards.includes('yellow') ? pace * (red ? YELLOW_FIRST_MS : YELLOW_MS) : 0, redMs: red ? pace * RED_MS : 0 };
}

export function revealTimes({ groups: n, finals, winner, cards = [], brisk }: RevealShape): RevealTimes {
  const { yellowMs, redMs } = cardBeats(cards, brisk);
  const beats = (from: number): Pick<RevealTimes, 'yellow' | 'red' | 'drop' | 'verdict'> => {
    const red = redMs ? from + yellowMs : null;
    return { yellow: yellowMs ? from : null, red, drop: red && red + DROP_AFTER_MS * (redMs / RED_MS), verdict: from + yellowMs + redMs };
  };
  if (winner === null) {
    // one count, landing on the strike; the sections come up inside it
    const from = 480;
    const steps = Array.from({ length: n }, (_, i) => from + (i * (STRIKE_MS - 100 - from)) / Math.max(1, n - 1));
    return { steps, countMs: 0, suspense: null, ...beats(STRIKE_MS + 420), holdMs: 850, bestHoldMs: 1400 };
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
    ...beats(last + (n ? countMs : 0) + (brisk ? 80 : 220)),
    holdMs: brisk ? 1100 : 1700,
    bestHoldMs: 0,
  };
}

export interface CardRow {
  colour: CardColour;
  /** `Red card` */
  what: string;
  /** which robot, `YOU` for the viewer's own; '' when nobody here saw the card given */
  who: string;
  /** `G408`, or '' */
  rule: string;
}

/** the cards on a panel, a line per carded robot, the reds first. A card the match counted and `cards` does not name is there without one. */
export function cardRows(cards: readonly HudCard[], voided: boolean, yellow = 0): CardRow[] {
  // the rules are kept by name, so two carded robots on an alliance that share one show neither
  const shared = (c: HudCard): boolean => cards.some((o) => o !== c && o.alliance === c.alliance && o.who === c.who);
  const of = (colour: CardColour): CardRow[] =>
    cards.filter((c) => c.colour === colour).map((c) => ({ colour, what: colour === 'red' ? 'Red card' : 'Yellow card', who: c.mine ? 'YOU' : c.who, rule: c.rule && !shared(c) ? ruleCode(c.rule) : '' }));
  const [reds, yellows] = [of('red'), of('yellow')];
  const more = yellow - yellows.length;
  if (voided && !reds.length) reds.push({ colour: 'red', what: 'Red card', who: '', rule: '' });
  if (more > 0) yellows.push({ colour: 'yellow', what: more > 1 ? `${more} yellow cards` : 'Yellow card', who: '', rule: '' });
  return [...reds, ...yellows];
}

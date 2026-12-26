import { appChannel } from '../net/env';
import type { Alliance } from '../types';

/**
 * WHAT THE SCORE REVEAL SHOWS AND WHEN, as plain data: no DOM, so the timings can be read and checked in
 * one place. `ScoreReveal.tsx` draws it.
 *
 * Every time is ms from the instant the score is final, which is also when the field's own results sound
 * starts (`match_result.wav`). That recording swells at 0.3 s and strikes at 1.35 s, so the panels arrive
 * on the swell and the first number (a solo run's whole total) lands on the strike.
 */

/** one line of the score: its label and, per column, its points and the running total with them in */
export interface RevealStep {
  label: string;
  values: readonly number[];
  totals: readonly number[];
}

export interface RevealSeat {
  name: string;
  you: boolean;
}

export interface RevealModel {
  /** the alliances on the board, in column order; ONE is a run with no opponent */
  columns: readonly Alliance[];
  steps: readonly RevealStep[];
  finals: readonly number[];
  seats: Readonly<Record<Alliance, readonly RevealSeat[]>>;
  /** null on a run with no opponent */
  winner: Alliance | 'tie' | null;
  /** the viewer's side; null for a watcher */
  own: Alliance | null;
  /** practice against bots: the same moments, closer together, because it is played over and over */
  brisk: boolean;
}

/** what can land while the reveal is running, read when it is needed */
export interface RevealLive {
  /** what the run was worth: a world record, a personal best, or nothing to say */
  best: 'wr' | 'pb' | null;
  /** points over the previous best, when the client knows it */
  gain: number | null;
  /** the server is still ranking this run: worth a short wait before the reveal decides */
  bestPending: boolean;
  /** the viewer's own rating, once the server has it */
  rating: { before: number; after: number } | null;
}

/** what `Results.tsx` hands over: its own figures as they are, so the work of turning them into the show is here */
export interface RevealFacts {
  columns: readonly Alliance[];
  sections: Parameters<typeof revealSteps>[0];
  finals: readonly number[];
  voided: readonly boolean[];
  rosters: Readonly<Record<Alliance, readonly { name: string; isLocal: boolean }[]>>;
  winner: Alliance | 'tie' | null;
  /** the viewer's side; null for a watcher */
  viewer: Alliance | null;
  brisk: boolean;
  /** a record run's placing, null until the server has it; undefined on anything else */
  record: { isWR: boolean; isPB: boolean } | null | undefined;
  signedIn: boolean;
  /** points over the best solo practice before this run, 0 when it was not beaten */
  beatenBy: number;
  /** no penalties in the number, so the difference is the difference on the screen */
  clean: boolean;
  elo: { before: number; after: number } | undefined;
  returnNote: string;
  rematchVote: { votes: number; need: number } | null | undefined;
}

export function revealModel(f: RevealFacts): RevealModel {
  const seats = (a: Alliance): RevealSeat[] =>
    f.rosters[a].map((p) => ({ name: p.name, you: f.columns.length > 1 && p.isLocal && f.viewer !== null }));
  return {
    columns: f.columns,
    steps: revealSteps(f.sections, f.finals, f.voided),
    finals: f.finals,
    seats: { red: seats('red'), blue: seats('blue') },
    winner: f.winner,
    own: f.viewer,
    brisk: f.brisk,
  };
}

export const revealLive = (f: RevealFacts): RevealLive => ({
  best: f.record ? (f.record.isWR ? 'wr' : f.record.isPB ? 'pb' : null) : f.beatenBy ? 'pb' : null,
  gain: f.beatenBy && f.clean ? f.beatenBy : null,
  bestPending: f.record === null && f.signedIn && appChannel() !== 'alpha',
  rating: f.elo && f.viewer ? { before: f.elo.before, after: f.elo.after } : null,
});

/** ms: the strike in the results sound */
export const STRIKE_MS = 1350;
/** the panels' travel */
export const SWEEP_MS = 950;
/** the winner's push, and the two panels of a tie closing */
export const PUSH_MS = 860;
/** everything travels to its place on the sheet */
export const LAND_MS = 720;
/** under reduced motion: how long the finished card holds between its two fades */
export const CALM_MS = { versus: 2200, single: 1500 } as const;
/** a run waits at most this long past its number for the server's ranking */
export const BEST_WAIT_MS = 700;

/**
 * The sheet's breakdown as the reveal's lines: a section each, with the running totals. A section worth nothing to
 * anybody is not a line. The LAST line always lands on the totals being shown, which are the saved ones
 * (`matchResult`), and a carded alliance's points go with a line of their own.
 */
export function revealSteps(
  sections: readonly (readonly [string, readonly (readonly [string, readonly number[]])[]])[],
  finals: readonly number[],
  voided: readonly boolean[],
): RevealStep[] {
  const lines = sections
    .map(([label, rows]) => ({ label, values: finals.map((_, i) => rows.reduce((n, [, v]) => n + v[i], 0)) }))
    .filter((l) => l.values.some((v) => v !== 0));
  const run = finals.map(() => 0);
  const steps = lines.map((l) => ({ ...l, totals: l.values.map((v, i) => Math.max(0, (run[i] += v))) }));
  if (voided.some(Boolean)) {
    const had = steps[steps.length - 1]?.totals ?? finals;
    steps.push({ label: 'RED CARD', values: finals.map((v, i) => (voided[i] ? v - had[i] : 0)), totals: [...finals] });
  } else if (steps.length) steps[steps.length - 1].totals = [...finals];
  return steps;
}

/** a score is CLOSE when the last line could still have turned it, or nearly */
const isClose = (m: RevealModel): boolean => {
  if (m.columns.length < 2) return false;
  const [a, b] = m.finals;
  return Math.abs(a - b) <= Math.max(5, 0.1 * Math.max(a, b));
};

export interface RevealTimes {
  /** when each line comes up */
  steps: readonly number[];
  /** how long a line takes to count in */
  countMs: number;
  /** the held breath before the last line of a close match, or null */
  suspense: { at: number; ms: number } | null;
  /** the verdict (versus), or where a run asks whether it was a best */
  verdict: number;
  /** how long the verdict holds */
  holdMs: number;
}

export function revealTimes(m: RevealModel): RevealTimes {
  const n = m.steps.length;
  if (m.columns.length < 2) {
    // one count, landing on the strike; its lines come up inside it
    const from = 460;
    const steps = m.steps.map((_, i) => from + (i * (STRIKE_MS - 260 - from)) / Math.max(1, n - 1));
    return { steps, countMs: 240, suspense: null, verdict: STRIKE_MS + 380, holdMs: 600 };
  }
  const first = m.brisk ? 900 : STRIKE_MS;
  const every = m.brisk ? 230 : Math.min(560, Math.max(340, 2100 / Math.max(1, n)));
  const countMs = Math.min(420, every * 0.95);
  const breath = m.brisk ? 60 : isClose(m) ? 800 : 220;
  const steps = m.steps.map((_, i) => first + i * every + (i === n - 1 && n > 1 ? breath : 0));
  const last = steps[n - 1] ?? first;
  const won = m.own === null || m.winner === m.own;
  return {
    steps,
    countMs,
    suspense: breath > 400 && n > 1 ? { at: last - breath, ms: breath } : null,
    verdict: last + (n ? countMs : 0) + (m.brisk ? 90 : 200),
    holdMs: m.brisk ? 1300 : m.winner === 'tie' ? 1700 : won ? 2000 : 1500,
  };
}

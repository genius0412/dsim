import type { WrappedCardId } from '../../wrapped';

/**
 * THE STORY'S TEMPO: DOM-free, so the smoke test can hold the card timings to it. The score
 * (`score.ts`) plays at this tempo, and the page keeps its clock on the same bars whether the sound
 * is on or not: a card's time is a whole number of bars, a change the timer makes starts on a bar
 * line, and a hero figure lands on the downbeat two bars in (`REVEAL_AT` in `motion.ts`).
 */
export const BPM = 120;
export const BEAT_MS = 60000 / BPM;
export const BAR_MS = 4 * BEAT_MS;

/** how many bars each card stays up; the summary never advances */
export function dwellBars(id: WrappedCardId, both = false): number {
  switch (id) {
    case 'title':
      return 4;
    case 'game':
    case 'badges':
      return 5;
    case 'people':
      return both ? 6 : 5;
    case 'time':
    case 'best':
    case 'ranked':
    case 'rhythm':
    case 'standing':
    case 'community':
      return 6;
    case 'summary':
      return 0;
  }
}

/**
 * How full the score is on each card, 0 to 5: sparse early, fullest on DSIM's year, and the
 * summary's 0 is the outro, a quiet loop. Each level adds parts to the one below (`score.ts`).
 */
export const INTENSITY: Record<WrappedCardId, number> = {
  title: 1,
  time: 1,
  game: 2,
  best: 2,
  ranked: 3,
  people: 3,
  rhythm: 4,
  badges: 4,
  standing: 4,
  community: 5,
  summary: 0,
};

/**
 * The bar grid, in `performance.now()` ms: bar n starts at `origin + n * BAR_MS`. The cold open
 * puts the first downbeat on the title's arrival; NaN until the story starts.
 */
export interface Grid {
  origin: number;
}

/** the first bar line at or after `t` */
export function nextBar(g: Grid, t: number): number {
  return g.origin + Math.ceil((t - g.origin) / BAR_MS - 1e-9) * BAR_MS;
}

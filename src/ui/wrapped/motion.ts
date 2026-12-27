import { useEffect, useState } from 'react';
import type { WrappedCardId } from '../../wrapped';
import { barMs, CUES, dwellBars, landMs } from './tempo';

/**
 * MOTION FOR THE CARDS: the DOM-free half (curves, timings, the shapes' layout, the reduced-motion
 * hook). `stage.ts` runs them on real elements. Under `prefers-reduced-motion` a card change is a
 * short cross-fade and nothing else here runs.
 *
 * ONE TIMELINE. Every moving thing is an Animation on the page's document timeline, created when
 * its card arrives with its delay already in it. Nothing waits on a `setTimeout`, so hold-to-pause,
 * the hidden tab, a rapid tap and the cold-open skip are each one call over `getAnimations()`.
 *
 * THE CURVES are these four and nothing else; the same four are `--wr-ease-*` in `wrapped.css`.
 * None of them goes past 1 on y, so nothing overshoots its place or grows past its size.
 */

const query = '(prefers-reduced-motion: reduce)';

export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(query).matches);
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia(query);
    const on = (): void => setReduced(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return reduced;
}

type Curve = readonly [number, number, number, number];
const css = (c: Curve): string => `cubic-bezier(${c.join(', ')})`;

/** a long exponential deceleration: anything arriving */
export const C_OUT: Curve = [0.16, 1, 0.3, 1];
/** from one resting place to another: the colour field, the shapes, the mark's flight */
export const C_IO: Curve = [0.65, 0, 0.35, 1];
/** a softer arrival, for the smaller parts that follow the lead */
export const C_QUINT: Curve = [0.22, 1, 0.36, 1];
/** leaving: it gathers speed and is gone at full speed */
export const C_EXIT: Curve = [0.55, 0, 1, 0.45];
export const OUT = css(C_OUT);
export const IO = css(C_IO);
export const QUINT = css(C_QUINT);
export const EXIT = css(C_EXIT);

/** a cubic-bezier as a function of progress, for the count-ups that land with their figure */
export function bezier([x1, y1, x2, y2]: Curve): (p: number) => number {
  const at = (a: number, b: number, t: number): number => 3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3;
  return (p) => {
    if (p <= 0) return 0;
    if (p >= 1) return 1;
    // x(t) is monotone on [0, 1]: bisect for the t whose x is p
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 24; i++) {
      const m = (lo + hi) / 2;
      if (at(x1, x2, m) < p) lo = m;
      else hi = m;
    }
    return at(y1, y2, (lo + hi) / 2);
  };
}

/** the old card's content leaves in this long */
export const EXIT_MS = 640;
/** the next card's own entrance starts this far into the change, while the old one is still going */
export const ENTER_MS = 240;
/** the colour field: the soft shape sweeps through, and the new field dissolves in under it */
export const SWEEP_MS = 1300;
export const FILL_AT = 160;
export const FILL_MS = 1050;
/** the soft shapes move to the next card's places, as one camera move */
export const SHAPES_MS = 1900;
/** what the first card waits when there is no cold open */
export const FIRST_MS = 120;
/** under reduced motion, a card change is a cross-fade this long */
export const FADE_MS = 180;
/**
 * A card's pace, from the start of its entrance: its LEAD-IN line (`leads.ts`) travels in alone and
 * large once the old card has mostly gone (`LEAD_AT`), holds, then moves up into the card's label; the hero arrives and counts (`revealAt`); the
 * details and figures build in behind it (`buildAt`); then the card holds, quiet, until its time
 * is up. A first tap while the lead-in is moving lands the card at rest; a second moves on.
 */
export const LEAD_AT = 200;
export const LEAD_IN_MS = 1000;
export const LEAD_MOVE_AT = 1500;
export const LEAD_MOVE_MS = 1000;
/**
 * The hero lands ON ITS CUE'S DOWNBEAT (`tempo.ts`): a change the timer makes starts on a bar line, the
 * entrance starts `ENTER_MS` into it, and a hero's 1700 ms travel on `C_OUT` is within 1 % of its
 * place, and its figure within 1 % of its value, 1050 ms in. Each card's cue has its own tempo, so
 * each card has its own `revealAt`; the build follows 1.2 s behind.
 */
export const HERO_LAND_MS = 1050;
export const revealAt = (id: WrappedCardId): number => landMs(id) - ENTER_MS - HERO_LAND_MS;
export const buildAt = (id: WrappedCardId): number => revealAt(id) + 1200;
/** the badges come in an eighth of their cue apart, each on its chime */
export const BADGE_EACH_MS = barMs('badges') / CUES.badges.beats;

/** a press held this long is a pause, not a tap */
export const HOLD_MS = 180;

/**
 * The cold open: the mark and the word rise on the dark stage, then at `COLD_BLOOM` the title's
 * colour blooms out of the mark while the mark glides to its place on the title. `COLD_END` is when
 * it has landed; the title's own entrance starts at `COLD_ENTER`, inside the bloom.
 */
export const COLD_BLOOM = 820;
export const COLD_FLIGHT = 940;
export const COLD_ENTER = COLD_BLOOM + 200;
export const COLD_END = COLD_BLOOM + COLD_FLIGHT;
/** the score's first downbeat: as the title's year arrives, which is when the bloom reads (a capture
 *  put it ~0.3 s after the bloom starts), not at `COLD_BLOOM` itself */
export const COLD_DOWNBEAT = COLD_ENTER + 80;

/** how long each card stays up before the next, in ms: whole bars of its own cue (`dwellBars`); the summary never advances */
export function dwellMs(id: WrappedCardId, both = false): number {
  return dwellBars(id, both) * barMs(id);
}

/**
 * The soft shapes, `[x %, y %, size in card units]`, two to four a card, placed so the biggest sits
 * away from the hero. They are one layer that lives across every card (`stage.ts`): a change moves
 * each shape from its place on the old card to its place on the next. The share image draws the
 * summary's at rest, so the poster and the PNG agree.
 */
export type Blob = readonly [number, number, number];
export const BLOBS: Record<string, readonly Blob[]> = {
  title: [[88, 14, 30], [10, 70, 40], [70, 92, 26]],
  time: [[84, 22, 34], [14, 64, 26], [62, 96, 30]],
  game: [[20, 18, 30], [92, 56, 22]],
  best: [[86, 12, 28], [8, 46, 34], [74, 84, 24], [30, 100, 20]],
  ranked: [[12, 10, 26], [90, 40, 34], [40, 92, 28]],
  people: [[90, 10, 26], [6, 36, 24], [70, 52, 18]],
  blue: [[10, 30, 22], [94, 90, 20]],
  rhythm: [[90, 8, 26], [6, 40, 22], [80, 70, 30], [20, 98, 22]],
  badges: [[14, 14, 28], [88, 50, 32], [30, 92, 26]],
  standing: [[86, 18, 32], [10, 58, 22], [70, 96, 28]],
  community: [[10, 12, 34], [92, 36, 26], [50, 64, 22], [16, 92, 18]],
  summary: [[92, 10, 30], [6, 40, 36], [78, 72, 24]],
};
/** the most shapes any card has: the stage keeps this many */
export const SHAPES = 4;

/** a box inside the card, in CSS px */
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

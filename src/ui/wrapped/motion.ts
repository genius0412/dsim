import { useEffect, useState } from 'react';
import type { WrappedCardId } from '../../wrapped';

/**
 * MOTION FOR THE CARDS. The page is a story: a card stays up for its own time, then the next one
 * floods in from a shape; this file is the DOM-free half of that (timings, the flood shapes, the
 * reduced-motion hook). The entrances and the ambient loops are CSS (`wrapped.css`).
 *
 * Under `prefers-reduced-motion` nothing here runs: no flood, no auto-advance.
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

/** how long a card's colour takes to flood in or out */
export const FLOOD_MS = 760;
export const FLOOD_EASE = 'cubic-bezier(0.7, 0, 0.2, 1)';
/** when a card's own content starts, from the start of its flood: just before the colour lands */
export const ENTER_MS = 480;
/** what a card shown with no flood (the first) waits before it starts */
export const FIRST_MS = 120;

/** how long each card stays up before the next, in ms: dense cards longer; the summary never advances */
export function dwellMs(id: WrappedCardId, both = false): number {
  switch (id) {
    case 'title':
      return 6000;
    case 'game':
    case 'badges':
    case 'standing':
    case 'community':
      return 7000;
    case 'time':
      return 8000;
    case 'people':
      return both ? 8500 : 7500;
    case 'best':
    case 'ranked':
    case 'rhythm':
      return 9000;
    case 'summary':
      return 0;
  }
}

export interface Flood {
  from: string;
  to: string;
}

const FULL = 'inset(0% 0% 0% 0%)';
const TILE_W = 100 / 6;
const TILE_H = TILE_W * (9 / 16);

/**
 * The shape a card's colour grows from, chosen by the card (so going back to it runs the same
 * shape in reverse): a growing field tile, a diagonal sweep, or a circle from a corner or the
 * middle. All four are compositor-cheap (`clip-path` only) and every pair of keyframes has the same
 * number of points, so it interpolates.
 */
export function floodShape(index: number): Flood {
  switch (index % 4) {
    case 0: {
      // a circle from the lower right
      return { from: 'circle(0% at 85% 90%)', to: 'circle(150% at 85% 90%)' };
    }
    case 1: {
      // one field tile, anywhere on the 6 × 10 mat, grows to the whole card
      const col = (index * 2 + 1) % 6;
      const row = (index * 3 + 2) % 10;
      const l = col * TILE_W;
      const t = row * TILE_H;
      return { from: `inset(${t.toFixed(2)}% ${(100 - l - TILE_W).toFixed(2)}% ${(100 - t - TILE_H).toFixed(2)}% ${l.toFixed(2)}%)`, to: FULL };
    }
    case 2: {
      // a diagonal sweep, left to right
      return { from: 'polygon(-60% 0%, 0% 0%, -50% 100%, -60% 100%)', to: 'polygon(-60% 0%, 160% 0%, 110% 100%, -60% 100%)' };
    }
    default: {
      // a circle from the upper left
      return { from: 'circle(0% at 12% 10%)', to: 'circle(150% at 12% 10%)' };
    }
  }
}

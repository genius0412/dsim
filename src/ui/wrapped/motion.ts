import { useEffect, useState } from 'react';
import type { WrappedCardId } from '../../wrapped';

/**
 * MOTION FOR THE CARDS: the DOM-free half (timings, curves, flood geometry, the depth layout, the
 * reduced-motion hook). The transition controller and the per-card scripts are `stage.ts`; the
 * entrances and the loops are CSS (`wrapped.css`). Under `prefers-reduced-motion` a card change is
 * a short cross-fade and nothing else here runs.
 *
 * ONE TIMELINE. Every moving thing is an Animation on the page's document timeline, a CSS one or a
 * Web Animation, created when its card arrives with its delay already in it. Nothing waits on a
 * `setTimeout`. That is what lets hold-to-pause, the hidden tab, a rapid tap and the cold-open skip
 * all be one call over `getAnimations()` (`stage.ts`).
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

/** expo-ish out, for anything arriving */
export const OUT = 'cubic-bezier(0.16, 1, 0.3, 1)';
/** in-out, for the flood and the exits */
export const IO = 'cubic-bezier(0.76, 0, 0.24, 1)';
/** a small overshoot, for a landing */
export const SNAP = 'cubic-bezier(0.34, 1.56, 0.64, 1)';

/** the old card's content leaves in this long, upward */
export const EXIT_MS = 260;
/** the next card's colour starts to flood at this point of the change, and takes this long */
export const FLOOD_AT = 170;
export const FLOOD_MS = 640;
/** a card's own content starts 45% into its flood */
export const ENTER_MS = FLOOD_AT + Math.round(FLOOD_MS * 0.45);
/** what the first card waits when there is no cold open */
export const FIRST_MS = 120;
/** under reduced motion, a card change is a cross-fade this long */
export const FADE_MS = 180;
/** a press held this long is a pause, not a tap */
export const HOLD_MS = 180;

/** the cold open: the mark builds, then the title floods out of it at `COLD_FLOOD` */
export const COLD_FLOOD = 1300;
export const COLD_FLOOD_MS = 720;
export const COLD_ENTER = COLD_FLOOD + Math.round(COLD_FLOOD_MS * 0.45);
export const COLD_END = COLD_FLOOD + 760;

/** how long each card stays up before the next, in ms: dense cards longer; the summary never advances */
export function dwellMs(id: WrappedCardId, both = false): number {
  switch (id) {
    case 'title':
    case 'game':
    case 'badges':
      return 6500;
    case 'time':
      return 7000;
    case 'best':
    case 'standing':
    case 'community':
      return 7500;
    case 'people':
      return both ? 8500 : 7500;
    case 'ranked':
    case 'rhythm':
      return 8500;
    case 'summary':
      return 0;
  }
}

/**
 * The soft shapes behind a card (`Depth`): `[x %, y %, size in card units]`, two to four a card,
 * placed so the biggest sits away from the hero. Shared with the share image, which draws the
 * summary's at rest, so the poster and the PNG agree.
 */
export type Blob = readonly [number, number, number];
export const BLOBS: Record<string, readonly Blob[]> = {
  title: [[88, 14, 30], [10, 70, 40], [70, 92, 26]],
  time: [[84, 22, 34], [14, 64, 26], [62, 96, 30]],
  game: [[20, 18, 30], [92, 56, 22]],
  best: [[86, 12, 28], [8, 46, 34], [74, 84, 24], [30, 100, 20]],
  ranked: [[12, 10, 26], [90, 40, 34], [40, 92, 28]],
  red: [[90, 16, 22], [6, 80, 20]],
  blue: [[10, 30, 22], [94, 90, 20]],
  rhythm: [[90, 8, 26], [6, 40, 22], [80, 70, 30], [20, 98, 22]],
  badges: [[14, 14, 28], [88, 50, 32], [30, 92, 26]],
  standing: [[86, 18, 32], [10, 58, 22], [70, 96, 28]],
  community: [[10, 12, 34], [92, 36, 26], [50, 64, 22], [16, 92, 18]],
  summary: [[92, 10, 30], [6, 40, 36], [78, 72, 24]],
};

/** a stable small angle for a badge, from its id, so a stamp lands the same way every time */
export function stampAngle(id: string): number {
  let h = 7;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return (h % 13) - 6;
}

/** a box inside the card, in CSS px */
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Flood {
  from: string;
  to: string;
}

const px = (n: number): string => `${n.toFixed(1)}px`;

/** a circle growing from (x, y), starting at radius `r0`, until it covers a `w × h` card */
export function circleFlood(w: number, h: number, x: number, y: number, r0 = 0): Flood {
  const r = Math.hypot(Math.max(x, w - x), Math.max(y, h - y)) + 2;
  return { from: `circle(${px(r0)} at ${px(x)} ${px(y)})`, to: `circle(${px(r)} at ${px(x)} ${px(y)})` };
}

/** a box growing to the whole card */
export function boxFlood(w: number, h: number, b: Box): Flood {
  return {
    from: `inset(${px(b.y)} ${px(w - b.x - b.w)} ${px(h - b.y - b.h)} ${px(b.x)})`,
    to: 'inset(0px 0px 0px 0px)',
  };
}

/**
 * A slanted edge sweeping across the card: from the right edge going forward, from the left going
 * back, so the two directions never look alike. Four points at both ends, so it interpolates.
 */
export function sweepFlood(w: number, h: number, forward: boolean): Flood {
  const s = w * 0.35;
  const at = (a: number): string => {
    // the covered side of an edge through (a, 0) and (a + s, h)
    const pts = forward
      ? [[a, 0], [w + s, 0], [w + s, h], [a + s, h]]
      : [[w - a, 0], [-s, 0], [-s, h], [w - a - s, h]];
    return `polygon(${pts.map(([x, y]) => `${px(x)} ${px(y)}`).join(', ')})`;
  };
  return { from: at(w), to: at(-s) };
}

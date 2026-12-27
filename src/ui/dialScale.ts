import type { DialRange } from '../sim/sandboxLimits';

/**
 * THE SLIDER UNDER A SANDBOX ROBOT'S NUMBER (`DialField`), DOM-free so smoke can check it. Those ranges run
 * to 200 to 1 (20 to 2000 rpm), and an even slider spends most of its length on robots nobody builds. So a
 * range of 10 to 1 or wider is drawn in RATIO: every inch of travel multiplies the number by the same
 * amount, and a real robot sits in the middle of it. A narrower one is an even slider in its own units.
 *
 * It also moves in round numbers (435 rpm steps by 5, 3000 by 50), so a dragged value is one a team would
 * write down. The number beside it takes any value on the dial's own grid.
 */
export const RATIO_FROM = 10;
/** positions along a ratio slider */
export const RATIO_STEPS = 1000;

export const isRatio = (r: DialRange): boolean => r.min > 0 && r.max / r.min >= RATIO_FROM;

/** a twentieth of the number's own decade, never finer than the dial's grid */
export function roundStep(v: number, r: DialRange): number {
  return Math.max(r.step, 10 ** Math.floor(Math.log10(Math.max(v, r.min))) / 20);
}

const inside = (v: number, r: DialRange): number => Math.min(Math.max(Number(v.toFixed(4)), r.min), r.max);

/** where `v` sits on a ratio slider, 0 to `RATIO_STEPS` */
export function toPosition(v: number, r: DialRange): number {
  return (RATIO_STEPS * Math.log(inside(v, r) / r.min)) / Math.log(r.max / r.min);
}

/** the round number at a position on a ratio slider. The two ends are the range's own */
export function fromPosition(p: number, r: DialRange): number {
  if (p <= 0) return r.min;
  if (p >= RATIO_STEPS) return r.max;
  const v = r.min * (r.max / r.min) ** (p / RATIO_STEPS);
  const s = roundStep(v, r);
  return inside(Math.round(v / s) * s, r);
}

/** one arrow key: to the next round number up or down */
export function nudge(v: number, by: 1 | -1, r: DialRange): number {
  // stepping down off a decade's first number uses the step of the decade below it
  const s = roundStep(by < 0 ? v * (1 - 1e-6) : v, r);
  const at = Math.round((v / s) * 1e6) / 1e6;
  return inside((by > 0 ? Math.floor(at) + 1 : Math.ceil(at) - 1) * s, r);
}

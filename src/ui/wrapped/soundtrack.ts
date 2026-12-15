import { createScore } from './score';
import type { Grid } from './tempo';

/**
 * THE SEAM between the card page and its music. The page only ever talks to a `Soundtrack`: it
 * starts it on the bar grid (`tempo.ts`), tells it which card is up, and holds, hides, mutes and
 * closes it. Today the one implementation is `score.ts`, an original score synthesized in the
 * Web Audio API. A licensed recording could replace it behind this same interface (stems as audio
 * buffers looped on the grid, `section` switching their gains); nothing in `Wrapped.tsx` would move.
 */
export interface Soundtrack {
  /** try to make sound; call it inside a user gesture where there is one (iOS needs that). True once audible */
  unlock(): Promise<boolean>;
  /** the audio clock is running */
  readonly running: boolean;
  /** play from `grid.origin` at this level, with a swell into the first downbeat if there is time; call again when the grid moves */
  start(level: number): void;
  /** the card changed: its level enters on the next beat (a tap), or now if the timer's cue for it is due */
  section(level: number): void;
  /** the timer will change to a card of this level at `at` (performance ms, a bar line); null withdraws it (a pause) */
  cue(level: number | null, at: number | null): void;
  /** a held press: muffled and quieter, still playing */
  held(on: boolean): void;
  /** the tab is hidden: silent */
  hidden(on: boolean): void;
  /** the page's sound switch */
  enabled(on: boolean): void;
  /** the page closed: stop and release the audio device */
  close(): void;
}

type AudioCtor = typeof AudioContext;

/** a soundtrack on a new audio context, or null where there is no Web Audio */
export function createSoundtrack(grid: Grid, volume: number): Soundtrack | null {
  if (typeof window === 'undefined') return null;
  const AC = (window.AudioContext ?? (window as unknown as { webkitAudioContext?: AudioCtor }).webkitAudioContext) as AudioCtor | undefined;
  if (!AC) return null;
  try {
    return createScore(new AC({ latencyHint: 'playback' }), grid, volume);
  } catch {
    return null;
  }
}

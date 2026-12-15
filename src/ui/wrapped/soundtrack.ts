import type { WrappedCardId } from '../../wrapped';
import type { ScoreData } from './tempo';

/**
 * THE SEAM between the card page and its music. The page only ever talks to a `Soundtrack`: it
 * says which card is up and from when (`card`), where the timer will change it (`cue`), and holds,
 * hides, mutes and closes it. Today the one implementation is `score.ts`, an original score
 * synthesized in the Web Audio API, one cue per card. A licensed recording could replace it behind
 * this same interface (a buffer per card, started on the card's downbeat); nothing in `Wrapped.tsx`
 * would move.
 *
 * The score is its OWN CHUNK, fetched when the page opens: the audio context is made here, at
 * once, so the gesture that opened the page can still unlock it, and whatever the page said before
 * the score arrived is replayed onto it (a card already under way is joined where it is).
 */
export interface Score {
  /** the card `id` is up from `at` (performance ms, its cue's first downbeat): a tap, or the timer's change arriving */
  card(id: WrappedCardId, at: number): void;
  /** the timer will change to `id` at `at` (a bar line, performance ms); null withdraws it (a pause) */
  cue(id: WrappedCardId | null, at: number | null): void;
  /** a held press: muffled and quieter, still playing */
  held(on: boolean): void;
  /** silent (the tab is hidden, or the switch is off) */
  mute(on: boolean): void;
  /** stop: the page closed */
  close(): void;
}

export interface Soundtrack extends Omit<Score, 'mute'> {
  /** try to make sound; call it inside a user gesture where there is one (iOS needs that). True once audible */
  unlock(): Promise<boolean>;
  /** the audio clock is running */
  readonly running: boolean;
  /** the tab is hidden: silent */
  hidden(on: boolean): void;
  /** the page's sound switch */
  enabled(on: boolean): void;
}

type AudioCtor = typeof AudioContext;

/** a soundtrack on a new audio context, or null where there is no Web Audio */
export function createSoundtrack(volume: number, data: ScoreData): Soundtrack | null {
  if (typeof window === 'undefined') return null;
  const AC = (window.AudioContext ?? (window as unknown as { webkitAudioContext?: AudioCtor }).webkitAudioContext) as AudioCtor | undefined;
  if (!AC) return null;
  let ctx: AudioContext;
  try {
    ctx = new AC({ latencyHint: 'playback' });
  } catch {
    return null;
  }
  let score: Score | null = null;
  let closed = false;
  let on = true;
  let isHidden = false;
  let isHeld = false;
  let card: [WrappedCardId, number] | null = null;
  let cue: [WrappedCardId | null, number | null] = [null, null];
  const mute = (): boolean => !on || isHidden;
  void import('./score').then(
    (m) => {
      if (closed) return;
      score = m.createScore(ctx, volume, data);
      score.mute(mute());
      score.held(isHeld);
      if (card) score.card(...card);
      score.cue(...cue);
    },
    () => undefined,
  );
  return {
    get running() {
      return !closed && ctx.state === 'running';
    },
    unlock() {
      if (closed) return Promise.resolve(false);
      if (ctx.state === 'running') return Promise.resolve(true);
      try {
        // iOS: a silent sample started inside the gesture unlocks the output
        const b = ctx.createBufferSource();
        b.buffer = ctx.createBuffer(1, 1, ctx.sampleRate);
        b.connect(ctx.destination);
        b.start();
      } catch {
        /* nothing to unlock with */
      }
      return ctx.resume().then(
        () => ctx.state === 'running',
        () => false,
      );
    },
    card(id, at) {
      card = [id, at];
      score?.card(id, at);
    },
    cue(id, at) {
      cue = [id, at];
      score?.cue(id, at);
    },
    held(v) {
      isHeld = v;
      score?.held(v);
    },
    hidden(v) {
      isHidden = v;
      score?.mute(mute());
    },
    enabled(v) {
      on = v;
      if (closed) return;
      score?.mute(mute());
      if (v) {
        if (ctx.state !== 'running') void ctx.resume();
      } else {
        window.setTimeout(() => {
          if (!on && !closed && ctx.state === 'running') void ctx.suspend();
        }, 200);
      }
    },
    close() {
      if (closed) return;
      closed = true;
      score?.close();
      window.setTimeout(() => void ctx.close().catch(() => undefined), 80);
    },
  };
}

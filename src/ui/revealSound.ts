import { scheduleCueVoices } from '../audio';
import { CUE_VOICES } from '../penaltyFeed';

/**
 * THE SCORE REVEAL'S SOUND, over the field's own results recording. Synthesized like every other effect
 * in the app and played through `MatchAudio.revealBus()`, so the volume and mute settings apply. In C, the
 * recording's key. One bus per reveal: a skip fades it, and nothing of a skipped sequence is left sounding.
 */
export interface RevealBus {
  ctx: AudioContext;
  out: GainNode;
  /** the referee's cards, on the player's penalties level */
  cards: GainNode;
  noise: AudioBuffer;
}

const C3 = 130.81;
const G3 = 196;
const C4 = 261.63;
const E4 = 329.63;
const G4 = 392;
const C5 = 523.25;
/** the lines climb this as they come up */
const CLIMB = [C4, 293.66, E4, G4, 440, C5];

/** a held note: a real attack and release, through a low-pass that opens and closes with it */
function note(b: RevealBus, type: OscillatorType, freq: number, at: number, dur: number, vol: number, bright: number): void {
  const t = b.ctx.currentTime + at;
  const g = b.ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(vol, t + 0.02);
  g.gain.exponentialRampToValueAtTime(vol * 0.45, t + dur * 0.35);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  const lp = b.ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(bright, t);
  lp.frequency.exponentialRampToValueAtTime(Math.max(200, bright * 0.25), t + dur);
  // two voices a few cents apart: one alone is a buzzer
  for (const cents of [-5, 5]) {
    const o = b.ctx.createOscillator();
    o.type = type;
    o.frequency.value = freq;
    o.detune.value = cents;
    o.connect(lp);
    o.start(t);
    o.stop(t + dur + 0.02);
  }
  lp.connect(g).connect(b.out);
}
const chord = (b: RevealBus, notes: readonly number[], dur: number, vol: number, bright: number, at = 0): void =>
  notes.forEach((f) => note(b, 'sawtooth', f, at, dur, vol, bright));
const voices = (b: RevealBus, v: Parameters<typeof scheduleCueVoices>[2]): void =>
  scheduleCueVoices(b.ctx, b.out, v, 1, b.ctx.currentTime, b.noise);

/** one line of the score comes up: a soft knock, a step higher each time */
export function soundStep(b: RevealBus, i: number): void {
  const f = CLIMB[Math.min(i, CLIMB.length - 1)];
  voices(b, [
    { kind: 'noise', f0: 900, f1: 300, dur: 0.05, vol: 0.16, at: 0 },
    { kind: 'tone', f0: f, f1: f, dur: 0.24, vol: 0.13, at: 0, wave: 'triangle' },
  ]);
}

/** a card goes up: the cue the game has for it */
export const soundCard = (b: RevealBus, colour: 'yellow' | 'red'): void =>
  scheduleCueVoices(b.ctx, b.cards, CUE_VOICES[colour], 1, b.ctx.currentTime, b.noise);

/** the held breath before the last line of a close match: a rising swell that stops dead */
export function soundSuspense(b: RevealBus, ms: number): void {
  const t = b.ctx.currentTime;
  const s = ms / 1000;
  const src = b.ctx.createBufferSource();
  src.buffer = b.noise;
  src.loop = true;
  const bp = b.ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.Q.value = 0.9;
  bp.frequency.setValueAtTime(180, t);
  bp.frequency.exponentialRampToValueAtTime(1500, t + s);
  const g = b.ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.22, t + s);
  g.gain.linearRampToValueAtTime(0.0001, t + s + 0.03);
  src.connect(bp).connect(g).connect(b.out);
  src.start(t);
  src.stop(t + s + 0.05);
}

export type RevealHit = 'solo' | 'win' | 'loss' | 'tie' | 'pb' | 'wr';

/** the verdict, on the frame the winner's panel lands; `solo` is a run's own number landing, under the recording */
export function soundHit(b: RevealBus, hit: RevealHit): void {
  const boom = hit === 'loss' || hit === 'tie' ? 0.28 : 0.44;
  voices(b, [
    { kind: 'tone', f0: 120, f1: 42, dur: 0.7, vol: boom, at: 0 },
    { kind: 'noise', f0: 700, f1: 160, dur: 0.24, vol: boom * 0.7, at: 0, q: 0.7 },
  ]);
  if (hit === 'solo') {
    chord(b, [C3, G3, C4], 1.1, 0.035, 2000);
  } else if (hit === 'win') {
    chord(b, [C3, G3, C4, E4, G4], 2.2, 0.05, 3200);
    // the start-of-match figure, G G G C, answered: the lift lands under the wordmark
    note(b, 'triangle', G4, 0.16, 0.2, 0.1, 5000);
    note(b, 'triangle', C5, 0.32, 1.5, 0.12, 5000);
  } else if (hit === 'loss') {
    chord(b, [C3, G3, C4], 1.5, 0.04, 1100);
  } else if (hit === 'tie') {
    chord(b, [C3, G3, C4, G4], 1.8, 0.045, 1800);
  } else {
    chord(b, hit === 'wr' ? [C3, G3, C4, E4, G4] : [C4, E4, G4], hit === 'wr' ? 2.4 : 1.6, 0.045, hit === 'wr' ? 3600 : 2400);
    [G4, C5, C5 * 1.26, C5 * 1.5].forEach((f, i) => note(b, 'triangle', f, 0.08 + i * 0.09, i === 3 ? 1.3 : 0.3, 0.09, 6000));
  }
}

/** a skip: out in a tenth of a second, then gone */
export function soundStop(b: RevealBus): void {
  const t = b.ctx.currentTime;
  for (const { gain } of [b.out, b.cards]) {
    gain.cancelScheduledValues(t);
    gain.setTargetAtTime(0, t, 0.035);
  }
  soundDone(b, 300);
}

/** nothing more is coming: let the bus go once what is on it has rung out */
export function soundDone(b: RevealBus, ms: number): void {
  window.setTimeout(() => [b.out, b.cards].forEach((o) => o.disconnect()), ms);
}

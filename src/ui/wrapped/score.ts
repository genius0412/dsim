import type { Soundtrack } from './soundtrack';
import { BEAT_MS, type Grid } from './tempo';

/**
 * THE SCORE: an original track, synthesized, at the story's tempo (`tempo.ts`, 120 BPM) in A minor.
 * One chord a bar, Am9 | Fmaj9 | Cadd9 | G6, the phrase restarting on the tonic at each card's
 * first bar, so every card opens on the same chord and the motif comes back.
 *
 * PARTS, each a stem with its own gain: kick (a pitched sine body and a click), clap (three short
 * noise bursts, a tail and a tone), hats (high-passed noise, closed 8ths and a 16th layer with an
 * open hat), sub and bass, pads (two detuned saws a note through a moving low-pass, ducked by the
 * kick), the lead (an FM pluck with a dotted-8th delay) and an arpeggio. A level 0 to 5 per card
 * (`INTENSITY`) sets which stems sound (`MIX`); the lead's line grows with it (`leadLine`).
 *
 * TIMING. Notes are scheduled on the audio clock, 16th by 16th, `LOOKAHEAD` ahead of the output, so
 * work on the page cannot make it drop out. The page's bar grid is in `performance.now()` ms; the
 * grid is mapped onto the audio clock through `getOutputTimestamp`, so what is heard lines up with
 * what is drawn. A level change fades its stems over ~40 ms on the next beat (a tap), or exactly on
 * the bar line the timer will change on (`section(level, at)`); notes already scheduled for a stem
 * that has just come on are added (`catchUp`), so nothing restarts and nothing is skipped.
 *
 * THE MIX: a generated-impulse reverb and a tempo-synced delay on sends, a gentle compressor, then a
 * fast high-ratio one as the limiter, and a trim measured to land near -16 LUFS with peaks under
 * -1 dBFS (`docs/area/ui.md`).
 */

const STEP = BEAT_MS / 4 / 1000;
/** how far ahead of the output notes are scheduled, s */
const LOOKAHEAD = 0.25;
const TICK_MS = 25;
/** the longest swell before the first downbeat, s */
const RISER_MAX = 1.6;

type Stem = 'kick' | 'clap' | 'hat' | 'hat16' | 'sub' | 'bass' | 'pad' | 'lead' | 'arp';
const STEMS: readonly Stem[] = ['kick', 'clap', 'hat', 'hat16', 'sub', 'bass', 'pad', 'lead', 'arp'];

/** each stem's gain at levels 0 to 5 */
const MIX: Record<Stem, readonly number[]> = {
  kick: [0, 1, 1, 1, 1, 1],
  clap: [0, 0, 0, 1, 1, 1],
  hat: [0, 0, 1, 1, 1, 1],
  hat16: [0, 0, 0, 0, 1, 1],
  sub: [0.6, 0.85, 0, 0, 0, 0],
  bass: [0, 0, 1, 1, 1, 1],
  pad: [0.55, 0.62, 0.7, 0.8, 0.92, 1],
  lead: [0.5, 0.85, 0.85, 0.9, 0.95, 1],
  arp: [0, 0, 0, 0, 0, 1],
};
/** the pads' low-pass at each level, Hz */
const PAD_CUT = [1100, 1600, 2000, 2500, 3100, 3800];

const hz = (m: number): number => 440 * 2 ** ((m - 69) / 12);

/** Am9, Fmaj9, Cadd9, G6: the bass root (octave 1) and the pad's four notes */
const CHORDS: readonly { root: number; pad: readonly number[] }[] = [
  { root: 33, pad: [57, 60, 64, 71] },
  { root: 29, pad: [53, 57, 64, 67] },
  { root: 36, pad: [55, 60, 62, 64] },
  { root: 31, pad: [55, 59, 62, 64] },
];

/** a lead note: [8th within the 4-bar phrase, midi, length in 8ths, velocity] */
type Note = readonly [number, number, number, number];
const STATEMENT: readonly Note[] = [
  [0, 76, 1, 0.9],
  [1, 79, 1, 0.75],
  [2, 81, 3, 1],
  [6, 84, 1, 0.8],
  [7, 83, 1, 0.75],
  [8, 81, 4, 0.95],
  [14, 76, 1, 0.6],
  [15, 79, 1, 0.65],
];
const ANSWER: readonly Note[] = [
  [16, 76, 1, 0.9],
  [17, 79, 1, 0.75],
  [18, 81, 3, 1],
  [22, 86, 1, 0.85],
  [23, 84, 1, 0.8],
  [24, 83, 2, 0.9],
  [26, 79, 2, 0.8],
  [28, 81, 4, 0.9],
];
const FRAGMENT: readonly Note[] = [
  [0, 76, 1, 0.7],
  [1, 79, 1, 0.6],
  [2, 81, 6, 0.75],
];
/** the lead grows with the level: a fragment, the statement, then the answer, then doubled an octave up */
function leadLine(level: number): readonly Note[] {
  if (level <= 0) return FRAGMENT;
  if (level <= 2) return STATEMENT;
  return [...STATEMENT, ...ANSWER];
}
/** the arpeggio's order through the chord, a 16th each */
const ARP = [0, 2, 1, 3, 2, 1, 3, 0, 1, 2, 3, 2, 0, 3, 1, 2];

function mulberry(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Section {
  t: number;
  level: number;
}
/** what is to play: the levels from each change on, the bars a phrase restarts on (each card's
 *  first bar), and the change the timer is about to make, which a pause can still withdraw */
interface Plan {
  sections: Section[];
  phrases: number[];
  cue: { t: number; level: number; bar: number } | null;
}

export function createScore(ctx: AudioContext, grid: Grid, volume: number): Soundtrack {
  const rand = mulberry(2026);
  const sr = ctx.sampleRate;
  const node = <T extends AudioNode>(n: T, ...to: AudioNode[]): T => {
    for (const d of to) n.connect(d);
    return n;
  };
  const gainOf = (v: number, ...to: AudioNode[]): GainNode => {
    const g = ctx.createGain();
    g.gain.value = v;
    return node(g, ...to);
  };
  const filterOf = (type: BiquadFilterType, f: number, q: number, ...to: AudioNode[]): BiquadFilterNode => {
    const b = ctx.createBiquadFilter();
    b.type = type;
    b.frequency.value = f;
    b.Q.value = q;
    return node(b, ...to);
  };

  // ---- the master bus: rumble filter, the hold's muffle and duck, glue compressor, limiter, trim, volume
  const out = gainOf(0, ctx.destination);
  const trim = gainOf(0.7, out);
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -2.5;
  limiter.knee.value = 0;
  limiter.ratio.value = 20;
  limiter.attack.value = 0.001;
  limiter.release.value = 0.12;
  limiter.connect(trim);
  const makeup = gainOf(0.5, limiter);
  const glue = ctx.createDynamicsCompressor();
  glue.threshold.value = -14;
  glue.knee.value = 12;
  glue.ratio.value = 2;
  glue.attack.value = 0.02;
  glue.release.value = 0.25;
  glue.connect(makeup);
  const holdGain = gainOf(1, glue);
  const holdCut = filterOf('lowpass', 20000, 0.5, holdGain);
  const mix = filterOf('highpass', 24, 0.7, holdCut);

  // ---- sends: a generated room, and a dotted-8th delay that feeds it
  const reverb = ctx.createConvolver();
  reverb.buffer = impulse(2.6);
  const verbIn = filterOf('highpass', 220, 0.7, reverb);
  reverb.connect(gainOf(0.9, mix));
  const delay = ctx.createDelay(2);
  delay.delayTime.value = (3 * BEAT_MS) / 4 / 1000;
  const fbCut = filterOf('lowpass', 3200, 0.7);
  const fbLow = filterOf('highpass', 320, 0.7, fbCut);
  const fb = gainOf(0.34, fbLow);
  delay.connect(fb);
  fbCut.connect(delay);
  fbCut.connect(gainOf(0.55, mix));
  fbCut.connect(gainOf(0.25, verbIn));
  const delayIn = gainOf(1, delay);

  // ---- the ducked group: what the kick pumps
  const duck = gainOf(1, mix);

  // ---- the stems
  const stem = {} as Record<Stem, GainNode>;
  for (const s of STEMS) stem[s] = gainOf(0);
  stem.kick.connect(mix);
  stem.clap.connect(mix);
  stem.hat.connect(mix);
  stem.hat16.connect(mix);
  stem.lead.connect(mix);
  stem.sub.connect(duck);
  stem.bass.connect(duck);
  stem.arp.connect(duck);
  const padCut = filterOf('lowpass', PAD_CUT[1], 0.6, stem.pad);
  const padLow = filterOf('highpass', 140, 0.6, padCut);
  stem.pad.connect(duck);
  const send = (from: AudioNode, verb: number, echo: number): void => {
    if (verb) from.connect(gainOf(verb, verbIn));
    if (echo) from.connect(gainOf(echo, delayIn));
  };
  send(stem.clap, 0.32, 0);
  send(stem.hat, 0.06, 0);
  send(stem.hat16, 0.06, 0);
  send(stem.pad, 0.22, 0);
  send(stem.lead, 0.3, 0.3);
  send(stem.arp, 0.22, 0.16);
  const bassDrive = ctx.createWaveShaper();
  bassDrive.curve = (() => {
    const c = new Float32Array(1024);
    for (let i = 0; i < c.length; i++) {
      const x = (i / (c.length - 1)) * 2 - 1;
      c[i] = Math.tanh(1.8 * x) / Math.tanh(1.8);
    }
    return c;
  })();
  bassDrive.connect(stem.bass);
  const leadCut = filterOf('lowpass', 7500, 0.5, stem.lead);
  const fx = gainOf(1, mix);

  // ---- sources
  const noise = ctx.createBuffer(1, sr, sr);
  {
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = rand() * 2 - 1;
  }
  /** a room: stereo noise under an exponential decay, darkening as it goes */
  function impulse(seconds: number): AudioBuffer {
    const n = Math.round(seconds * sr);
    const b = ctx.createBuffer(2, n, sr);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c);
      let lp = 0;
      for (let i = 0; i < n; i++) {
        const t = i / n;
        const k = 0.55 - 0.45 * t;
        lp += k * (rand() * 2 - 1 - lp);
        d[i] = lp * (1 - t) ** 2.4 * (i < sr * 0.012 ? i / (sr * 0.012) : 1);
      }
    }
    return b;
  }
  const noiseAt = (t: number, len: number, to: AudioNode): AudioBufferSourceNode => {
    const s = ctx.createBufferSource();
    s.buffer = noise;
    s.loop = true;
    s.connect(to);
    s.start(t, rand() * 0.5);
    s.stop(t + len);
    return s;
  };
  const oscAt = (type: OscillatorType, f: number, t: number, len: number, to: AudioNode, detune = 0): OscillatorNode => {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    o.detune.value = detune;
    o.connect(to);
    o.start(t);
    o.stop(t + len);
    return o;
  };
  /** a gain shaped attack / decay to sustain / release, ending at `end` */
  const env = (to: AudioNode, t: number, peak: number, a: number, d: number, sus: number, end: number, r: number): GainNode => {
    const g = gainOf(0, to);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + a);
    g.gain.setTargetAtTime(peak * sus, t + a, d / 3);
    g.gain.setValueAtTime(peak * sus, Math.max(t + a, end));
    g.gain.setTargetAtTime(0, Math.max(t + a, end), r / 4);
    return g;
  };

  // ---- the instruments
  function kick(t: number): void {
    const body = env(stem.kick, t, 0.8, 0.002, 0.42, 0, t + 0.42, 0.05);
    const o = oscAt('sine', 150, t, 0.6, body);
    o.frequency.exponentialRampToValueAtTime(54, t + 0.09);
    o.frequency.exponentialRampToValueAtTime(44, t + 0.45);
    const click = env(filterOf('highpass', 2600, 0.7, stem.kick), t, 0.35, 0.0005, 0.008, 0, t + 0.01, 0.004);
    noiseAt(t, 0.03, click);
    // the pump: the ducked group dips with every kick and breathes back
    duck.gain.setTargetAtTime(0.38, t, 0.004);
    duck.gain.setTargetAtTime(1, t + 0.05, 0.11);
  }
  function clap(t: number): void {
    const bp = filterOf('bandpass', 1350, 0.9, filterOf('highpass', 480, 0.7, stem.clap));
    const g = gainOf(0, bp);
    for (const [i, dt] of [0, 0.011, 0.023].entries()) {
      g.gain.setValueAtTime(1.5 - i * 0.2, t + dt);
      g.gain.setTargetAtTime(0.05, t + dt + 0.001, 0.003);
    }
    g.gain.setValueAtTime(1.2, t + 0.034);
    g.gain.setTargetAtTime(0, t + 0.035, 0.055);
    noiseAt(t, 0.4, g);
    const tone = env(stem.clap, t, 0.22, 0.001, 0.09, 0, t + 0.09, 0.02);
    const o = oscAt('triangle', 196, t, 0.15, tone);
    o.frequency.exponentialRampToValueAtTime(160, t + 0.08);
  }
  function hat(t: number, to: GainNode, v: number, open: boolean): void {
    const len = open ? 0.24 : 0.045;
    const g = env(filterOf('highpass', 7200, 0.6, filterOf('peaking', 10500, 1, to)), t, v * (0.85 + rand() * 0.3), 0.001, len, 0, t + len, 0.02);
    noiseAt(t, len + 0.05, g);
  }
  function sub(t: number, root: number, end: number): void {
    const g = env(stem.sub, t, 0.4, 0.012, 0.3, 0.8, end - 0.06, 0.08);
    oscAt('sine', hz(root), t, end - t + 0.2, g);
  }
  function bass(t: number, m: number, v: number): void {
    const len = STEP * 1.7;
    const cut = filterOf('lowpass', 1000, 2.2, bassDrive);
    cut.frequency.setValueAtTime(1100, t);
    cut.frequency.setTargetAtTime(360, t, 0.05);
    const g = env(cut, t, 0.4 * v, 0.004, 0.12, 0.55, t + len, 0.05);
    oscAt('sawtooth', hz(m), t, len + 0.2, g);
    const s = env(bassDrive, t, 0.26 * v, 0.004, 0.14, 0.6, t + len, 0.05);
    oscAt('sine', hz(m), t, len + 0.2, s);
  }
  function pad(t: number, notes: readonly number[], end: number): void {
    for (const [i, m] of notes.entries()) {
      for (const side of [-1, 1]) {
        const p = ctx.createStereoPanner();
        p.pan.value = side * (0.25 + 0.12 * i);
        p.connect(padLow);
        const g = env(p, t, 0.075, 0.45, 0.6, 0.85, end, 0.9);
        oscAt('sawtooth', hz(m), t, end - t + 1.2, g, side * 7);
      }
    }
  }
  function lead(t: number, m: number, len: number, v: number, to: AudioNode = leadCut): void {
    const f = hz(m);
    const amp = env(to, t, 0.42 * v, 0.004, 0.35, 0.45, t + len, 0.16);
    const mod = ctx.createGain();
    mod.gain.setValueAtTime(f * 2.4, t);
    mod.gain.setTargetAtTime(f * 0.5, t, 0.09);
    oscAt('sine', f * 2, t, len + 0.5, mod);
    const c = oscAt('sine', f, t, len + 0.5, amp);
    mod.connect(c.frequency);
    const body = env(to, t, 0.05 * v, 0.006, 0.3, 0.5, t + len, 0.12);
    oscAt('triangle', f / 2, t, len + 0.5, body);
  }
  function arp(t: number, m: number, i: number): void {
    const p = ctx.createStereoPanner();
    p.pan.value = i % 2 ? 0.35 : -0.35;
    p.connect(stem.arp);
    const cut = filterOf('lowpass', 5200, 1.2, p);
    cut.frequency.setTargetAtTime(900, t, 0.05);
    const g = env(cut, t, 0.17 * (0.85 + rand() * 0.2), 0.002, 0.13, 0, t + 0.13, 0.03);
    oscAt('sawtooth', hz(m), t, 0.4, g);
  }
  /** the first downbeat's cymbal */
  function crash(t: number): void {
    const g = env(filterOf('highpass', 4200, 0.5, fx), t, 0.32, 0.002, 1.8, 0, t + 1.8, 0.3);
    noiseAt(t, 2.2, g);
    const s = gainOf(0.3, verbIn);
    g.connect(s);
  }
  /** the swell into the first downbeat: noise rising through a band-pass, and a tone rising under it */
  const riser: AudioScheduledSourceNode[] = [];
  function rise(t0: number, t1: number): void {
    const len = t1 - t0;
    const bp = filterOf('bandpass', 400, 1.6, fx);
    bp.frequency.setValueAtTime(380, t0);
    bp.frequency.exponentialRampToValueAtTime(7000, t1);
    const g = gainOf(0, bp);
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(0.4, t1 - 0.02);
    g.gain.linearRampToValueAtTime(0, t1);
    bp.connect(gainOf(0.4, verbIn));
    riser.push(noiseAt(t0, len, g));
    const tg = gainOf(0, fx);
    tg.gain.setValueAtTime(0, t0);
    tg.gain.linearRampToValueAtTime(0.06, t1 - 0.02);
    tg.gain.linearRampToValueAtTime(0, t1);
    const o = oscAt('sawtooth', 110, t0, len, filterOf('lowpass', 1800, 0.7, tg));
    o.frequency.exponentialRampToValueAtTime(440, t1);
    riser.push(o);
  }

  // ---- the arrangement over time
  let plan: Plan = { sections: [{ t: -Infinity, level: 1 }], phrases: [0], cue: null };
  const levelAt = (t: number, p = plan): number => {
    let l = p.sections[0].level;
    for (const s of p.sections) if (s.t <= t + 1e-6) l = s.level;
    if (p.cue && p.cue.t <= t + 1e-6) l = p.cue.level;
    return l;
  };
  const phraseBar = (bar: number): number => {
    let p = 0;
    for (const b of plan.phrases) if (b <= bar) p = b;
    if (plan.cue && plan.cue.bar <= bar) p = plan.cue.bar;
    return (((bar - p) % 4) + 4) % 4;
  };
  const on = (s: Stem, level: number): boolean => MIX[s][level] > 0;

  /** play 16th `k` (from the first downbeat) at audio time `t`; with `only`, just those stems */
  function play(k: number, t: number, only?: ReadonlySet<Stem>): void {
    const level = levelAt(t);
    const want = (s: Stem): boolean => on(s, level) && (!only || only.has(s));
    const bar = Math.floor(k / 16);
    const s16 = k % 16;
    const pb = phraseBar(bar);
    const chord = CHORDS[pb];
    const barEnd = t + (16 - s16) * STEP;
    if (s16 === 0 && !only) {
      if (k === 0) crash(t);
      pad(t, chord.pad, barEnd);
      // the pads' filter breathes over eight bars around the level's cut
      const base = PAD_CUT[level];
      padCut.frequency.setTargetAtTime(base * (1 + 0.22 * Math.sin((bar / 8) * Math.PI * 2)), t, 0.6);
    }
    if (want('sub') && (s16 === 0 || only?.has('sub'))) sub(t, chord.root, barEnd);
    if (s16 % 4 === 0 && want('kick')) kick(t);
    if ((s16 === 4 || s16 === 12) && want('clap')) clap(t);
    if (s16 % 4 === 2 && want('hat')) hat(t, stem.hat, 0.7, false);
    if (want('hat16')) {
      if (s16 === 14) hat(t, stem.hat16, 0.45, true);
      else if (s16 % 2 === 1) hat(t, stem.hat16, 0.28 + (s16 % 4 === 3 ? 0.08 : 0), false);
    }
    if (s16 % 4 === 2 && want('bass')) bass(t, chord.root + 12 + (s16 === 14 && pb % 2 ? 7 : 0), s16 === 2 ? 1 : 0.85);
    if (want('arp')) arp(t, chord.pad[ARP[s16] % chord.pad.length] + 12, s16);
    if (s16 % 2 === 0 && want('lead')) {
      const at8 = pb * 8 + s16 / 2;
      for (const [pos, m, len, v] of leadLine(level)) {
        if (pos !== at8) continue;
        lead(t, m, len * STEP * 2 * 0.92, v);
        if (level >= 5) lead(t, m + 12, len * STEP * 2 * 0.92, v * 0.4);
      }
    }
  }

  // ---- the clock: the grid's origin on the audio clock, re-read every tick
  let originCtx = NaN;
  /** the grid origin `originCtx` was taken from */
  let originPerf = NaN;
  let k = 0;
  /** ticks in a row the clocks have disagreed */
  let drift = 0;
  let timer = 0;
  let started = false;
  let isOn = true;
  let isHidden = false;
  let closed = false;
  /** the audio time `p` (performance ms) is heard at */
  function ctxOf(p: number): number {
    const ts = typeof ctx.getOutputTimestamp === 'function' ? ctx.getOutputTimestamp() : null;
    if (ts && ts.contextTime && ts.performanceTime) return ts.contextTime + (p - ts.performanceTime) / 1000;
    const lat = (ctx as AudioContext & { outputLatency?: number }).outputLatency || ctx.baseLatency || 0;
    return ctx.currentTime + (p - performance.now()) / 1000 - lat;
  }
  const stepTime = (i: number): number => originCtx + i * STEP;
  function tick(): void {
    if (closed || !started || ctx.state !== 'running' || !Number.isFinite(grid.origin)) return;
    const now = ctx.currentTime;
    const o = ctxOf(grid.origin);
    if (grid.origin !== originPerf) {
      // a new grid (the start, or the cold open skipped): from its first downbeat, with a swell into it if there is time
      const moved = Number.isFinite(originCtx);
      originPerf = grid.origin;
      originCtx = o;
      k = Math.ceil((now + 0.01 - originCtx) / STEP);
      if (moved) for (const s of riser.splice(0)) s.stop(now + 0.02);
      if (originCtx - now > 0.3) rise(Math.max(now + 0.02, originCtx - RISER_MAX), originCtx);
    } else if (Math.abs(o - originCtx) > 0.03) {
      // the two clocks moved apart (a device change, a stall). One odd timestamp is noise, measured once
      // in a two-minute run under load; a change that holds for 300 ms is real: follow it, and neither
      // play a step twice nor skip one where the old grid meets the new
      if (++drift >= 12) {
        const last = stepTime(k - 1);
        originCtx = o;
        drift = 0;
        while (stepTime(k) <= last + STEP / 2) k++;
        while (k > 0 && stepTime(k - 1) > last + STEP / 2) k--;
      }
    } else drift = 0;
    // after a hidden tab's throttled timers: no burst of late notes, pick up from now
    if (stepTime(k) < now - 0.05) k = Math.ceil((now + 0.01 - originCtx) / STEP);
    if (k < 0) k = Math.max(k, Math.ceil((now - originCtx) / STEP));
    while (stepTime(k) < now + LOOKAHEAD) {
      if (k >= 0) play(k, stepTime(k));
      k++;
    }
  }
  const fadeStems = (level: number, t: number): void => {
    for (const s of STEMS) {
      const p = stem[s].gain;
      p.cancelScheduledValues(t);
      p.setTargetAtTime(MIX[s][level], t, 0.04);
    }
  };
  /** after a level change at `t`: stems that come on get the notes already scheduled without them */
  function catchUp(before: Plan, t: number): void {
    if (!Number.isFinite(originCtx)) return;
    const subBars = new Set<number>();
    for (let i = Math.max(0, Math.ceil((t - originCtx) / STEP - 1e-6)); i < k; i++) {
      const at = stepTime(i);
      const was = levelAt(at, before);
      const now = levelAt(at);
      const only = new Set(STEMS.filter((s) => on(s, now) && !on(s, was)));
      // the sub is one note to the bar's end
      const bar = Math.floor(i / 16);
      if (only.has('sub') && subBars.has(bar)) only.delete('sub');
      else if (only.has('sub')) subBars.add(bar);
      if (only.size) play(i, at, only);
    }
  }
  /** move to `next` from audio time `t`: fade the stems there and add what has just come on */
  function replan(next: Plan, t: number): void {
    const before = plan;
    plan = next;
    fadeStems(levelAt(t + 1e-4), t);
    catchUp(before, t);
  }
  const barOf = (t: number): number => Math.ceil((t - originCtx) / (16 * STEP) - 0.01);
  const volumeNow = (): number => (isOn && !isHidden ? volume : 0);
  const applyVolume = (): void => {
    out.gain.setTargetAtTime(volumeNow(), ctx.currentTime, 0.04);
  };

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
        b.buffer = ctx.createBuffer(1, 1, sr);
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
    start(level) {
      if (closed) return;
      plan = { sections: [{ t: -Infinity, level }], phrases: [0], cue: null };
      fadeStems(level, ctx.currentTime);
      started = true;
      applyVolume();
      if (!timer) timer = window.setInterval(tick, TICK_MS);
      tick();
    },
    section(level) {
      if (closed || !started || !Number.isFinite(originCtx)) {
        plan = { sections: [{ t: -Infinity, level }], phrases: [0], cue: null };
        return;
      }
      const now = ctx.currentTime;
      const heard = ctxOf(performance.now());
      const c = plan.cue;
      // the timer's change, arriving where it was cued: it is already playing
      if (c && c.level === level && Math.abs(c.t - heard) < 0.15) {
        plan = { sections: [...plan.sections.filter((s) => s.t < c.t), { t: c.t, level }], phrases: [...plan.phrases.filter((b) => b < c.bar), c.bar], cue: null };
        return;
      }
      // a tap: on the beat just gone if it is within 60 ms, else the next one
      const beat = 4 * STEP;
      const t = Math.max(originCtx + Math.ceil((heard - 0.06 - originCtx) / beat) * beat, now + 0.005);
      const last = plan.sections[plan.sections.length - 1];
      if (!c && last.level === level) return;
      const bar = barOf(t);
      replan({ sections: [...plan.sections.filter((s) => s.t < t), { t, level }], phrases: [...plan.phrases.filter((b) => b < bar), bar], cue: null }, Math.min(t, c?.t ?? t));
    },
    cue(level, at) {
      if (closed || !started || !Number.isFinite(originCtx)) return;
      const c = plan.cue;
      if (level === null || at === null) {
        if (c) replan({ ...plan, cue: null }, Math.max(c.t, ctx.currentTime + 0.005));
        return;
      }
      const t = Math.max(ctxOf(at), ctx.currentTime + 0.005);
      if (c && c.level === level && Math.abs(c.t - t) < 0.004) return;
      replan({ ...plan, cue: { t, level, bar: barOf(t) } }, Math.max(Math.min(t, c?.t ?? t), ctx.currentTime + 0.005));
    },
    held(on) {
      const t = ctx.currentTime;
      holdCut.frequency.setTargetAtTime(on ? 650 : 20000, t, on ? 0.08 : 0.15);
      holdGain.gain.setTargetAtTime(on ? 0.5 : 1, t, on ? 0.08 : 0.15);
    },
    hidden(on) {
      isHidden = on;
      applyVolume();
    },
    enabled(v) {
      isOn = v;
      if (closed) return;
      applyVolume();
      if (v) {
        if (ctx.state !== 'running') void ctx.resume();
      } else {
        window.setTimeout(() => {
          if (!isOn && !closed && ctx.state === 'running') void ctx.suspend();
        }, 200);
      }
    },
    close() {
      if (closed) return;
      closed = true;
      window.clearInterval(timer);
      out.gain.setTargetAtTime(0, ctx.currentTime, 0.02);
      window.setTimeout(() => void ctx.close().catch(() => undefined), 80);
    },
  };
}

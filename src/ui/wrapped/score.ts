import type { WrappedCardId } from '../../wrapped';
import type { Score } from './soundtrack';
import { CUES, dwellBars, type ScoreData } from './tempo';

/**
 * THE SCORE: eleven short cues, one per card, on one spine. Each card is its own piece with its own
 * tempo, metre, groove and instruments (`tempo.ts` has the timings, `PIECES` below the music), held
 * together by three things that run through all of them:
 *
 *  - ONE KEY FAMILY, C major and A minor, hopping only to near keys (E minor, F, D minor, A major);
 *  - THE MOTIF: the match countdown, three beeps on G and the start on C a fourth above, played in a
 *    different guise on every card (bells, beeps, plucks, metal, mallets, a buzzing voice, brass,
 *    organ stabs, chimes, a choir's octaves) and resolved up to E on the summary;
 *  - A LOW DRONE under every cue that only changes its note at a card change, so eleven pieces
 *    read as one.
 *
 * THE SIM'S OWN SOUNDS ARE INSTRUMENTS. `src/audio.ts` synthesizes the match: its countdown beep
 * (a square at ~G5), the intake (a rising sine blip), the launcher (a falling noise whoosh over a
 * saw drop), the classifier gate (a noise click and two square knocks), a wheel over a beam (a dull
 * knock), the field chime (two sines a fifth apart) and the lobby's triangle calls, one of which
 * crosses two glides into a unison. Their recipes are reused here, tuned to the key and played on
 * the grid: `beep`, `slurp`, `thwump`, `clack`, `thunk`, `chime`, `tri`, `cross`.
 *
 * A CARD CHANGE is a designed transition, different for each card (`enter` and `exit`): a motor
 * spinning up, a launcher shot, a chain rattle, a filter opening, a single impact, a tape stop, a
 * reversed swell, a chime glissando, a drop to silence, a choir swell, a slow low-pass. The timer's
 * changes are known ahead, so those lead INTO the downbeat; a tap cannot be, so its sound starts on
 * it. Taps in quick succession play no transition sounds, only the newest cue.
 *
 * NUMBER REVEALS share one impact (`impact`): a low hit, the field chime on the cue's key note, a
 * short tail, the cue dipping 4 dB under it, on the downbeat the hero lands on. The player's numbers
 * shape the cues (`ScoreData`): hours set the clock's ticks, the best run the size of its chord,
 * the ranked record its colour, the hour-of-day chart the rhythm card's hat accents and the months
 * its bass line, one chime per badge, the standing the height of its rise, DSIM's year the choir.
 *
 * TIMING. Notes are scheduled on the audio clock, step by step, `LOOKAHEAD` ahead of the output, so
 * work on the page cannot make it drop out. Card times arrive in `performance.now()` ms and are
 * mapped onto the audio clock through `getOutputTimestamp`, so what is heard lines up with what is
 * drawn: a cue's first downbeat is its card's change.
 *
 * THE MIX: a generated-impulse reverb and a tempo-synced delay on sends, a gentle compressor, then a
 * fast high-ratio one as the limiter, and a trim measured to land near -16 LUFS with peaks under
 * -1 dBFS (`docs/area/ui.md`).
 */

/** how far ahead of the output notes are scheduled, s */
const LOOKAHEAD = 0.25;
const TICK_MS = 25;
/** two changes closer than this: the second plays no transition sound */
const STINGER_GAP = 0.6;

const hz = (m: number): number => 440 * 2 ** ((m - 69) / 12);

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

type Exit = 'fade' | 'tape' | 'sweep' | 'drop';

/** one cue playing */
interface Inst {
  id: WrappedCardId;
  piece: Piece;
  /** its first downbeat, performance ms, and on the audio clock */
  perf: number;
  origin: number;
  /** s a grid step, steps a bar */
  st: number;
  spb: number;
  /** bars before it loops, and the bar the hero lands on */
  bars: number;
  land: number;
  /** the next step to schedule */
  k: number;
  /** where it stops (the next card's downbeat) */
  end: number;
  /** what goes in: straight, through the kick's pump, through the bass drive, around the impact's dip, and the two sends */
  dry: GainNode;
  pump: GainNode;
  drive: WaveShaperNode;
  fx: GainNode;
  verb: GainNode;
  echo: GainNode;
  body: GainNode;
  tone: BiquadFilterNode;
  tape: DelayNode;
  faders: GainNode[];
  /** how it was told to leave, while it is leaving */
  gone: Exit | null;
  /** sources not yet started (a cut stops them) and sources that run until the cue ends */
  live: { n: AudioScheduledSourceNode; t: number }[];
  sus: AudioScheduledSourceNode[];
  flags: Record<string, boolean>;
}

/** a step in a cue: which step, when, and where it sits in the cue's form */
interface At {
  i: number;
  t: number;
  /** step within the bar, the bar as played (looping past the card's time), the bar as counted */
  s: number;
  b: number;
  B: number;
  /** the bar's end, s */
  end: number;
}

interface Piece {
  /** the drone's note under this cue */
  root: number;
  /** how the cue it replaces leaves */
  exit: Exit;
  /** the cue's level against the others, as measured */
  gain: number;
  /** the transition sound on its first downbeat `t`, with `lead` s free before it for a lead-in */
  enter(c: Inst, t: number, lead: number): void;
  step(c: Inst, a: At): void;
}

export function createScore(ctx: AudioContext, volume: number, data: ScoreData): Score {
  const rand = mulberry(2026);
  const sr = ctx.sampleRate;
  const both = data.rival && data.partner;

  const gainOf = (v: number, ...to: AudioNode[]): GainNode => {
    const g = ctx.createGain();
    g.gain.value = v;
    for (const d of to) g.connect(d);
    return g;
  };
  const filterOf = (type: BiquadFilterType, f: number, q: number, ...to: AudioNode[]): BiquadFilterNode => {
    const b = ctx.createBiquadFilter();
    b.type = type;
    b.frequency.value = f;
    b.Q.value = q;
    for (const d of to) b.connect(d);
    return b;
  };
  const panOf = (p: number, to: AudioNode): StereoPannerNode => {
    const n = ctx.createStereoPanner();
    n.pan.value = p;
    n.connect(to);
    return n;
  };

  // ---- the master bus: rumble filter, the hold's muffle and duck, glue compressor, limiter, trim, volume
  const out = gainOf(0, ctx.destination);
  const trim = gainOf(0.96, out);
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -3.5;
  limiter.knee.value = 0;
  limiter.ratio.value = 20;
  limiter.attack.value = 0;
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
  const mix = filterOf('highpass', 26, 0.7, holdCut);

  // ---- sends: a generated room, and a delay retimed to each cue that feeds it
  const reverb = ctx.createConvolver();
  const verbIn = filterOf('highpass', 220, 0.7, reverb);
  reverb.connect(gainOf(0.9, mix));
  const delay = ctx.createDelay(2);
  delay.delayTime.value = 0.375;
  const fbCut = filterOf('lowpass', 3200, 0.7);
  const fbLow = filterOf('highpass', 320, 0.7, fbCut);
  delay.connect(gainOf(0.34, fbLow));
  fbCut.connect(delay);
  fbCut.connect(gainOf(0.55, mix));
  fbCut.connect(gainOf(0.25, verbIn));
  const delayIn = gainOf(1, delay);

  // ---- sources
  const noiseBuf = ctx.createBuffer(1, sr, sr);
  {
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = rand() * 2 - 1;
  }
  /** a room: stereo noise under an exponential decay, darkening as it goes */
  reverb.buffer = (() => {
    const n = Math.round(2.6 * sr);
    const b = ctx.createBuffer(2, n, sr);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c);
      let lp = 0;
      for (let i = 0; i < n; i++) {
        const t = i / n;
        lp += (0.55 - 0.45 * t) * (rand() * 2 - 1 - lp);
        d[i] = lp * (1 - t) ** 2.4 * (i < sr * 0.012 ? i / (sr * 0.012) : 1);
      }
    }
    return b;
  })();
  const driveCurve = (() => {
    const c = new Float32Array(1024);
    for (let i = 0; i < c.length; i++) {
      const x = (i / (c.length - 1)) * 2 - 1;
      c[i] = Math.tanh(1.8 * x) / Math.tanh(1.8);
    }
    return c;
  })();
  /** drawbars 8', 4', 2 2/3', 2': the organ in one oscillator */
  const organWave = ctx.createPeriodicWave(new Float32Array([0, 0, 0, 0, 0, 0]), new Float32Array([0, 1, 0.62, 0.38, 0.22, 0.08]));

  const noise = (c: Inst | null, t: number, len: number, to: AudioNode): AudioBufferSourceNode => {
    const s = ctx.createBufferSource();
    s.buffer = noiseBuf;
    s.loop = true;
    s.connect(to);
    s.start(t, rand() * 0.5);
    s.stop(t + len);
    c?.live.push({ n: s, t });
    return s;
  };
  const osc = (c: Inst | null, type: OscillatorType, f: number, t: number, len: number, to: AudioNode, detune = 0): OscillatorNode => {
    const o = ctx.createOscillator();
    if (type === 'custom') o.setPeriodicWave(organWave);
    else o.type = type;
    o.frequency.setValueAtTime(f, t);
    if (detune) o.detune.value = detune;
    o.connect(to);
    o.start(t);
    o.stop(t + len);
    c?.live.push({ n: o, t });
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
  /** the game's own envelope (`MatchAudio.tone`): on at once, an exponential fall over `dur` */
  const hit = (to: AudioNode, t: number, peak: number, dur: number): GainNode => {
    const g = gainOf(0, to);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.003);
    g.gain.exponentialRampToValueAtTime(Math.max(1e-4, peak * 0.003), t + dur);
    g.gain.setValueAtTime(0, t + dur + 0.005);
    return g;
  };
  const sends = (c: Inst, from: AudioNode, verb: number, echo = 0): void => {
    if (verb) from.connect(gainOf(verb, c.verb));
    if (echo) from.connect(gainOf(echo, c.echo));
  };

  // =====================================================================================
  // THE GAME'S SOUNDS, AS INSTRUMENTS (recipes from `src/audio.ts`, tuned and placed on the grid)
  // =====================================================================================

  /** the countdown beep: a square, cut a little so it sits in a mix */
  function beep(c: Inst, t: number, m: number, len: number, v: number, pan = 0): void {
    const g = env(filterOf('lowpass', Math.min(9000, hz(m) * 4), 0.5, panOf(pan, c.dry)), t, 0.14 * v, 0.003, len, 0.3, t + len, 0.04);
    osc(c, 'square', hz(m), t, len + 0.1, g);
    sends(c, g, 0.16, 0.22);
  }
  /** the field chime: two struck sines a fifth apart with a long ring */
  function chime(c: Inst, t: number, m: number, v: number, ring = 1, to: AudioNode = c.dry): void {
    const a = hit(to, t, 0.34 * v, 0.9 * ring);
    osc(c, 'sine', hz(m), t, 0.92 * ring, a);
    const b = hit(to, t, 0.17 * v, 0.7 * ring);
    osc(c, 'sine', hz(m + 7), t, 0.72 * ring, b);
    const s = hit(to, t, 0.04 * v, 0.06);
    osc(c, 'sine', hz(m) * 2.76, t, 0.08, s);
    sends(c, a, 0.3, 0.12);
    sends(c, b, 0.3);
  }
  /** the intake: one quick rising blip, an artifact swallowed */
  function slurp(c: Inst, t: number, m: number, v: number, pan = 0): void {
    const g = hit(panOf(pan, c.dry), t, 0.28 * v, 0.09);
    const o = osc(c, 'sine', hz(m), t, 0.1, g);
    o.frequency.exponentialRampToValueAtTime(hz(m) * 2.2, t + 0.08);
    sends(c, g, 0.08);
  }
  /** the launcher: a falling noise whoosh over a falling saw */
  function thwump(c: Inst, t: number, v: number): void {
    const bp = filterOf('bandpass', 1800, 1.2, c.dry);
    bp.frequency.setValueAtTime(1800, t);
    bp.frequency.exponentialRampToValueAtTime(400, t + 0.13);
    noise(c, t, 0.15, hit(bp, t, 0.5 * v, 0.13));
    const s = hit(filterOf('lowpass', 1400, 0.7, c.dry), t, 0.22 * v, 0.11);
    const o = osc(c, 'sawtooth', 240, t, 0.13, s);
    o.frequency.exponentialRampToValueAtTime(90, t + 0.11);
    sends(c, bp, 0.18);
  }
  /** the classifier gate: a latch click, then the flap's two knocks, tuned */
  function clack(c: Inst, t: number, m: number, v: number, pan = 0): void {
    const to = filterOf('lowpass', 5200, 0.6, panOf(pan, c.dry));
    noise(c, t, 0.04, hit(filterOf('bandpass', 2600, 3, to), t, 0.5 * v, 0.03));
    osc(c, 'square', hz(m), t, 0.06, hit(to, t, 0.1 * v, 0.05));
    const k = osc(c, 'square', hz(m - 7), t + 0.07, 0.1, hit(to, t + 0.07, 0.08 * v, 0.08));
    k.frequency.exponentialRampToValueAtTime(hz(m - 8), t + 0.15);
  }
  /** a wheel over a beam: a dull knock, here a kick */
  function thunk(c: Inst, t: number, v: number): void {
    const bp = filterOf('bandpass', 520, 1, c.dry);
    bp.frequency.setValueAtTime(520, t);
    bp.frequency.exponentialRampToValueAtTime(150, t + 0.06);
    noise(c, t, 0.07, hit(bp, t, 0.6 * v, 0.06));
    const o = osc(c, 'sine', 140, t, 0.2, hit(c.dry, t, 0.5 * v, 0.18));
    o.frequency.exponentialRampToValueAtTime(52, t + 0.12);
    pumpAt(c, t, 0.55);
  }
  /** the lobby's triangle call */
  function tri(c: Inst, t: number, m: number, len: number, v: number, pan = 0, from?: number): void {
    const g = env(panOf(pan, c.dry), t, 0.22 * v, 0.004, len, 0.55, t + len, 0.06);
    const o = osc(c, 'triangle', hz(from ?? m), t, len + 0.1, g);
    if (from !== undefined) o.frequency.exponentialRampToValueAtTime(hz(m), t + Math.min(len, 0.2));
    sends(c, g, 0.18, 0.18);
  }
  /** the role swap agreed: two notes cross, one gliding up and one down, and settle */
  function cross(c: Inst, t: number, lo: number, hi: number, len: number, v: number): void {
    for (const [a, b, p] of [
      [lo, hi, -0.5],
      [hi, lo, 0.5],
    ] as const) {
      const g = env(panOf(p, c.dry), t, 0.15 * v, 0.004, len, 0.8, t + len, 0.05);
      const o = osc(c, 'triangle', hz(a), t, len + 0.1, g);
      o.frequency.exponentialRampToValueAtTime(hz(b), t + len);
      sends(c, g, 0.2);
    }
  }

  // =====================================================================================
  // THE REST OF THE ORCHESTRA
  // =====================================================================================

  function pumpAt(c: Inst, t: number, depth: number): void {
    c.pump.gain.setTargetAtTime(1 - depth, t, 0.004);
    c.pump.gain.setTargetAtTime(1, t + 0.05, 0.11);
  }
  function kick(c: Inst, t: number, v = 1): void {
    const body = env(c.dry, t, 0.6 * v, 0.002, 0.42, 0, t + 0.42, 0.05);
    const o = osc(c, 'sine', 150, t, 0.6, body);
    o.frequency.exponentialRampToValueAtTime(54, t + 0.09);
    o.frequency.exponentialRampToValueAtTime(44, t + 0.45);
    noise(c, t, 0.03, env(filterOf('highpass', 2600, 0.7, c.dry), t, 0.3 * v, 0.0005, 0.008, 0, t + 0.01, 0.004));
    pumpAt(c, t, 0.6 * Math.min(1, v));
  }
  function snare(c: Inst, t: number, v: number, room = 0.3): void {
    const bp = filterOf('bandpass', 1500, 0.8, filterOf('highpass', 420, 0.7, c.dry));
    const g = gainOf(0, bp);
    for (const [i, dt] of [0, 0.011, 0.023].entries()) {
      g.gain.setValueAtTime((1.4 - i * 0.2) * v, t + dt);
      g.gain.setTargetAtTime(0.05 * v, t + dt + 0.001, 0.003);
    }
    g.gain.setValueAtTime(1.1 * v, t + 0.034);
    g.gain.setTargetAtTime(0, t + 0.035, 0.06);
    noise(c, t, 0.4, g);
    const o = osc(c, 'triangle', 196, t, 0.15, env(c.dry, t, 0.24 * v, 0.001, 0.09, 0, t + 0.09, 0.02));
    o.frequency.exponentialRampToValueAtTime(160, t + 0.08);
    sends(c, bp, room);
  }
  function hat(c: Inst, t: number, v: number, open = false, pan = 0): void {
    const len = open ? 0.24 : 0.045;
    const g = env(filterOf('highpass', 7200, 0.6, filterOf('peaking', 10500, 1, panOf(pan, c.dry))), t, 0.55 * v * (0.88 + rand() * 0.24), 0.001, len, 0, t + len, 0.02);
    noise(c, t, len + 0.05, g);
    sends(c, g, 0.05);
  }
  function shaker(c: Inst, t: number, v: number): void {
    const g = env(filterOf('bandpass', 5600, 0.9, panOf(0.2, c.dry)), t, 0.4 * v * (0.85 + rand() * 0.3), 0.012, 0.05, 0, t + 0.05, 0.02);
    noise(c, t, 0.09, g);
  }
  function tom(c: Inst, t: number, m: number, v: number): void {
    const g = env(c.dry, t, 0.5 * v, 0.002, 0.35, 0, t + 0.35, 0.05);
    const o = osc(c, 'sine', hz(m) * 1.7, t, 0.45, g);
    o.frequency.exponentialRampToValueAtTime(hz(m), t + 0.06);
    noise(c, t, 0.04, hit(filterOf('bandpass', 900, 1, c.dry), t, 0.12 * v, 0.03));
    sends(c, g, 0.16);
  }
  function sub(c: Inst, t: number, m: number, end: number, v: number): void {
    osc(c, 'sine', hz(m), t, end - t + 0.2, env(c.pump, t, 0.27 * v, 0.012, 0.3, 0.8, end - 0.06, 0.08));
  }
  function bass(c: Inst, t: number, m: number, len: number, v: number, bright = 1): void {
    const cut = filterOf('lowpass', 1000, 2.2, c.drive);
    cut.frequency.setValueAtTime(1100 * bright, t);
    cut.frequency.setTargetAtTime(360 * bright, t, 0.05);
    osc(c, 'sawtooth', hz(m), t, len + 0.2, env(cut, t, 0.36 * v, 0.004, 0.12, 0.55, t + len, 0.05));
    osc(c, 'sine', hz(m), t, len + 0.2, env(c.drive, t, 0.15 * v, 0.004, 0.14, 0.6, t + len, 0.05));
  }
  /** detuned saws a note through a low-pass, ducked by the kick */
  function pad(c: Inst, t: number, notes: readonly number[], end: number, v: number, cut: number, a = 0.45): void {
    const lp = filterOf('lowpass', cut, 0.6, filterOf('highpass', 140, 0.6, c.pump));
    sends(c, lp, 0.22);
    for (const [i, m] of notes.entries()) {
      for (const side of [-1, 1]) {
        const g = env(panOf(side * (0.25 + 0.1 * i), lp), t, 0.08 * v, a, 0.6, 0.85, end, 0.9);
        osc(c, 'sawtooth', hz(m), t, end - t + 1.2, g, side * 7);
      }
    }
  }
  /** FM bell: an inharmonic modulator that dies away, a long ring */
  function bell(c: Inst, t: number, m: number, len: number, v: number, pan = 0): void {
    const f = hz(m);
    const amp = env(panOf(pan, c.dry), t, 0.24 * v, 0.002, len, 0, t + len, 0.2);
    const mod = gainOf(0);
    mod.gain.setValueAtTime(f * 2.6, t);
    mod.gain.setTargetAtTime(f * 0.15, t, len * 0.18);
    osc(c, 'sine', f * 3.5, t, len + 0.3, mod);
    const car = osc(c, 'sine', f, t, len + 0.3, amp);
    mod.connect(car.frequency);
    osc(c, 'sine', f * 2, t, len * 0.5, env(amp, t, 0.25, 0.002, len * 0.4, 0, t + len * 0.4, 0.1));
    sends(c, amp, 0.34, 0.2);
  }
  /** electric piano: an FM tine, soft */
  function ep(c: Inst, t: number, m: number, len: number, v: number, pan = 0): void {
    const f = hz(m);
    const amp = env(panOf(pan, c.dry), t, 0.21 * v, 0.003, 1.1, 0.25, t + len, 0.35);
    const mod = gainOf(0);
    mod.gain.setValueAtTime(f * 1.3, t);
    mod.gain.setTargetAtTime(f * 0.12, t, 0.22);
    osc(c, 'sine', f, t, len + 0.6, mod);
    const car = osc(c, 'sine', f, t, len + 0.6, amp);
    mod.connect(car.frequency);
    osc(c, 'sine', f * 4, t, 0.1, hit(amp, t, 0.12, 0.08));
    sends(c, amp, 0.26, 0.1);
  }
  /** a plucked saw: bright on the strike, closing at once */
  function pluck(c: Inst, t: number, m: number, v: number, len = 0.22, pan = 0): void {
    const lp = filterOf('lowpass', 5000, 1.4, panOf(pan, c.dry));
    lp.frequency.setValueAtTime(5200, t);
    lp.frequency.setTargetAtTime(420, t, 0.06);
    osc(c, 'sawtooth', hz(m), t, len + 0.2, env(lp, t, 0.24 * v, 0.002, len, 0, t + len, 0.04));
    osc(c, 'triangle', hz(m), t, len + 0.2, env(lp, t, 0.08 * v, 0.002, len, 0, t + len, 0.04));
    sends(c, lp, 0.14, 0.22);
  }
  /** wooden mallets: a sine and its fourth and tenth partials, all short */
  function marimba(c: Inst, t: number, m: number, v: number, pan = 0): void {
    const f = hz(m);
    const to = panOf(pan, c.dry);
    osc(c, 'sine', f, t, 0.5, hit(to, t, 0.4 * v, 0.42));
    osc(c, 'sine', f * 3.93, t, 0.1, hit(to, t, 0.12 * v, 0.07));
    osc(c, 'sine', f * 9.8, t, 0.03, hit(to, t, 0.025 * v, 0.018));
    sends(c, to, 0.12);
  }
  /** struck metal: FM at an inharmonic ratio with a fast fall, for the chain game */
  function metal(c: Inst, t: number, m: number, v: number, len = 0.5, pan = 0): void {
    const f = hz(m);
    const amp = hit(filterOf('highpass', 220, 0.7, panOf(pan, c.dry)), t, 0.24 * v, len);
    const mod = gainOf(0);
    mod.gain.setValueAtTime(f * 5, t);
    mod.gain.setTargetAtTime(f * 0.4, t, 0.07);
    osc(c, 'sine', f * 1.414, t, len + 0.1, mod);
    const car = osc(c, 'sine', f, t, len + 0.1, amp);
    mod.connect(car.frequency);
    osc(c, 'sine', f * 2.76, t, len * 0.4, hit(amp, t, 0.35, len * 0.3));
    sends(c, amp, 0.2, 0.08);
  }
  /** a chain running over a sprocket: short grains of noise, accelerating from `r0` to `r1` a second */
  function rattle(c: Inst, t: number, len: number, v: number, r0: number, r1: number): void {
    let x = t;
    let n = 0;
    while (x < t + len && n < 48) {
      const f = 2400 + rand() * 5200;
      noise(c, x, 0.012, hit(filterOf('bandpass', f, 4, c.dry), x, 1.3 * v * (0.5 + rand() * 0.5), 0.009));
      const p = (x - t) / len;
      x += 1 / (r0 + (r1 - r0) * p) + (rand() - 0.5) * 0.004;
      n++;
    }
  }
  /** the bee: an FM voice with a flutter and a slow vibrato, through a nasal band */
  function buzz(c: Inst, t: number, m: number, len: number, v: number, from?: number, swell = false): void {
    const f = hz(m);
    const band = filterOf('bandpass', 1150, 0.8, filterOf('lowpass', 3200, 0.6, c.dry));
    const amp = swell ? gainOf(0, band) : env(band, t, 0.3 * v, 0.04, 0.3, 0.8, t + len, 0.12);
    if (swell) {
      amp.gain.setValueAtTime(0, t);
      amp.gain.linearRampToValueAtTime(0.3 * v, t + len);
      amp.gain.setTargetAtTime(0, t + len, 0.06);
    }
    const flutter = gainOf(0.75, amp);
    const fl = gainOf(0.25);
    fl.connect(flutter.gain);
    osc(c, 'sine', 27, t, len + 0.4, fl);
    const mod = gainOf(f * 2.2);
    const m1 = osc(c, 'sine', hz(from ?? m), t, len + 0.4, mod);
    const car = osc(c, 'sine', hz(from ?? m), t, len + 0.4, flutter);
    mod.connect(car.frequency);
    if (from !== undefined) {
      for (const o of [m1, car]) o.frequency.setTargetAtTime(f, t, swell ? len / 3 : 0.04);
    }
    const vib = gainOf(f * 0.006);
    osc(c, 'sine', 5.2, t, len + 0.4, vib);
    vib.connect(car.frequency);
    vib.connect(m1.frequency);
    sends(c, amp, 0.16, 0.1);
  }
  /** an organ chord, short or held */
  function organ(c: Inst, t: number, notes: readonly number[], len: number, v: number): void {
    const g = env(filterOf('lowpass', 3800, 0.6, c.pump), t, 0.1 * v, 0.004, 0.2, 0.8, t + len, 0.05);
    for (const m of notes) osc(c, 'custom', hz(m), t, len + 0.1, g, (rand() - 0.5) * 6);
    sends(c, g, 0.18, 0.12);
  }
  /** a choir's "ah": detuned saws through two vowel formants */
  function choir(c: Inst, t: number, notes: readonly number[], end: number, v: number, a = 0.35): void {
    const sum = gainOf(1);
    const lp = filterOf('lowpass', 3200, 0.5, c.pump);
    filterOf('bandpass', 760, 4, gainOf(1.6, lp)).connect(lp);
    sum.connect(filterOf('bandpass', 760, 4, gainOf(2.2, lp)));
    sum.connect(filterOf('bandpass', 1180, 6, gainOf(1.4, lp)));
    sum.connect(filterOf('bandpass', 2500, 8, gainOf(0.5, lp)));
    sends(c, lp, 0.34);
    for (const [i, m] of notes.entries()) {
      for (const side of [-1, 1]) {
        const g = env(panOf(side * (0.2 + 0.08 * i), sum), t, 0.1 * v, a, 0.5, 0.9, end, 0.7);
        osc(c, 'sawtooth', hz(m), t, end - t + 1, g, side * 9 + (rand() - 0.5) * 4);
      }
    }
  }
  /** a string section rising: detuned saws opening up, the top voice gliding up `rise` semitones */
  function strings(c: Inst, t: number, notes: readonly number[], end: number, v: number, rise: number, cut0: number, cut1: number): void {
    const lp = filterOf('lowpass', cut0, 0.8, c.pump);
    lp.frequency.setValueAtTime(cut0, t);
    lp.frequency.exponentialRampToValueAtTime(cut1, end);
    sends(c, lp, 0.3);
    for (const [i, m] of notes.entries()) {
      const top = i === notes.length - 1;
      for (const d of [-9, 0, 9]) {
        const g = env(panOf(d / 18 + (i - 1.5) * 0.12, lp), t, 0.06 * v, 0.9, 0.5, 1, end, 0.35);
        const o = osc(c, 'sawtooth', hz(m), t, end - t + 0.6, g, d);
        if (top && rise) o.detune.linearRampToValueAtTime(d + rise * 100, end);
      }
    }
  }
  /** brass: saws on a quick swell, a chord */
  function brass(c: Inst, t: number, notes: readonly number[], len: number, v: number, cut = 2400): void {
    const lp = filterOf('lowpass', cut * 0.4, 0.9, c.pump);
    lp.frequency.setValueAtTime(cut * 0.4, t);
    lp.frequency.linearRampToValueAtTime(cut, t + 0.05);
    lp.frequency.setTargetAtTime(cut * 0.55, t + 0.06, len * 0.5);
    sends(c, lp, 0.26);
    for (const m of notes) {
      for (const d of [-6, 6]) osc(c, 'sawtooth', hz(m), t, len + 0.4, env(lp, t, 0.065 * v, 0.025, len * 0.6, 0.6, t + len, 0.18), d);
    }
  }
  /** a drivetrain motor tuned to `m`, running until the cue ends; it spins up over `spin` s */
  function motor(c: Inst, t: number, m: number, v: number, spin: number): void {
    const f = hz(m);
    const g = gainOf(0, c.pump);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.11 * v, t + Math.max(0.05, spin * 0.7));
    const lp = filterOf('lowpass', 700, 1, g);
    const whine = filterOf('bandpass', f * 8, 6, gainOf(0.5, g));
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(f * (spin > 0.1 ? 0.28 : 1), t);
    if (spin > 0.1) o.frequency.exponentialRampToValueAtTime(f, t + spin);
    o.connect(lp);
    o.connect(whine);
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.35;
    const wob = gainOf(7);
    wob.connect(o.detune);
    lfo.connect(wob);
    o.start(t);
    lfo.start(t);
    c.sus.push(o, lfo);
    c.live.push({ n: o, t }, { n: lfo, t });
  }
  /** a swell that grows into `t1` and stops dead there: a reversed cymbal, and a reversed chord under it */
  function swell(c: Inst, t0: number, t1: number, v: number, notes: readonly number[] = []): void {
    if (t1 - t0 < 0.08) return;
    const curve = new Float32Array(32).map((_, i) => (i / 31) ** 3);
    const g = gainOf(0, filterOf('highpass', 2800, 0.7, c.fx));
    g.gain.setValueCurveAtTime(curve.map((x) => x * 0.3 * v), t0, t1 - t0);
    g.gain.setValueAtTime(0, t1 + 0.004);
    noise(c, t0, t1 - t0 + 0.01, g);
    sends(c, g, 0.25);
    if (!notes.length) return;
    const n = gainOf(0, filterOf('lowpass', 2600, 0.6, c.fx));
    n.gain.setValueCurveAtTime(curve.map((x) => x * 0.05 * v), t0, t1 - t0);
    n.gain.setValueAtTime(0, t1 + 0.004);
    for (const m of notes) osc(c, 'sawtooth', hz(m), t0, t1 - t0 + 0.01, n, (rand() - 0.5) * 12);
  }
  function crash(c: Inst, t: number, v: number): void {
    const g = env(filterOf('highpass', 4200, 0.5, c.fx), t, 0.26 * v, 0.002, 1.8, 0, t + 1.8, 0.3);
    noise(c, t, 2.2, g);
    sends(c, g, 0.3);
  }
  /**
   * THE REVEAL: one grammar on every card. A low hit, the field chime on the cue's note, a short tail,
   * and the cue dipping about 4 dB under it. `v` is how big the number is.
   */
  function impact(c: Inst, t: number, m: number, v: number): void {
    const g = env(c.fx, t, 0.42 * v, 0.002, 0.55, 0, t + 0.55, 0.08);
    const o = osc(c, 'sine', 92, t, 0.7, g);
    o.frequency.exponentialRampToValueAtTime(38, t + 0.45);
    noise(c, t, 0.14, env(filterOf('lowpass', 220, 0.8, c.fx), t, 0.5 * v, 0.001, 0.1, 0, t + 0.1, 0.03));
    chime(c, t, m, 0.75 + 0.35 * Math.min(1, v), 1.4, c.fx);
    c.body.gain.setTargetAtTime(0.62, t, 0.006);
    c.body.gain.setTargetAtTime(1, t + 0.14, 0.12);
  }
  /** an ascending run of chimes ending (or starting) at `t` */
  function gliss(c: Inst, t: number, notes: readonly number[], gap: number, v: number): void {
    notes.forEach((m, i) => chime(c, t + i * gap, m, v * (0.6 + 0.4 * (i / notes.length)), 0.6, c.fx));
  }

  // ---- the drone under everything
  const droneBus = gainOf(0, mix);
  const droneLp = filterOf('lowpass', 420, 0.5, droneBus);
  const droneA = ctx.createOscillator();
  const droneB = ctx.createOscillator();
  droneA.type = 'sine';
  droneB.type = 'triangle';
  droneA.connect(gainOf(0.7, droneLp));
  droneB.connect(gainOf(0.35, panOf(0, droneLp)));
  droneB.detune.value = 4;
  let droneOn = false;
  function drone(t: number, m: number, level = 0.055): void {
    if (!droneOn) {
      droneOn = true;
      droneA.frequency.setValueAtTime(hz(m), t);
      droneB.frequency.setValueAtTime(hz(m + 12), t);
      droneA.start(t);
      droneB.start(t);
    } else {
      for (const p of [droneA.frequency, droneB.frequency, droneBus.gain]) p.cancelScheduledValues(t);
      droneA.frequency.setTargetAtTime(hz(m), t, 0.08);
      droneB.frequency.setTargetAtTime(hz(m + 12), t, 0.08);
    }
    droneBus.gain.setTargetAtTime(level, t, 0.3);
  }

  // =====================================================================================
  // THE CUES
  // =====================================================================================

  // the motif in each key: three on the fifth, then the key note a fourth up, and the third as its lift
  /** a chord a bar, the pieces' own voicings (midi) */
  type Chords = readonly (readonly number[])[];
  const at = (a: At, bar: number, s: number): boolean => a.b === bar && a.s === s;
  const play = (a: At, ...steps: number[]): boolean => steps.includes(a.s);
  /** the downbeat a hero lands on, counted, not looped */
  const landing = (c: Inst, a: At): boolean => a.B === c.land && a.s === 0;
  /** bars since the landing, looping */
  const since = (c: Inst, a: At): number => a.b - c.land;

  const TITLE: Chords = [
    [57, 60, 64, 71],
    [53, 57, 64, 67],
    [52, 55, 60, 62],
  ];
  const title: Piece = {
    root: 33,
    exit: 'fade',
    gain: 1.15,
    enter(c, t, lead) {
      // the cold open: the match's own countdown beep, three times on G, and the start on the downbeat
      if (lead > 0.3) {
        swell(c, t - Math.min(lead, 1.05), t, 0.8, [76, 81, 84]);
        for (const k of [3, 2, 1]) {
          const x = t - (k * 4 * c.st) / 3;
          if (x > ctx.currentTime + 0.004) beep(c, x, 79, 0.14, 1.1);
        }
      }
      impact(c, t, 84, 1);
      bell(c, t, 84, 3, 1);
      bell(c, t, 79, 2.4, 0.45, -0.3);
    },
    step(c, a) {
      const { t, s, b } = a;
      if (s === 0) {
        pad(c, t, TITLE[b % 3], a.end, 1, 1900, 0.9);
        sub(c, t, [33, 29, 28][b % 3], a.end, 0.9);
      }
      if (play(a, 0)) kick(c, t, 1);
      if (play(a, 10)) kick(c, t, 0.45);
      if (play(a, 8)) {
        snare(c, t, 0.75, 0.5);
        thwump(c, t, 0.7);
      }
      if (s % 4 === 2) hat(c, t, 0.32);
      if (b === 2 && s >= 12) tom(c, t, [45, 43, 40, 38][s - 12], 0.7);
      // the motif, augmented: the three Gs on bar 1, the lift to E on bar 2, stepping home
      if (b === 1 && play(a, 8, 10, 12)) bell(c, t, 79, 0.9, 0.7, 0.2);
      if (at(a, 2, 0)) bell(c, t, 88, 2.2, 0.85);
      if (at(a, 2, 8)) bell(c, t, 86, 0.9, 0.6, -0.2);
      if (at(a, 2, 12)) bell(c, t, 84, 1.4, 0.65);
    },
  };

  const time: Piece = {
    root: 33,
    exit: 'fade',
    gain: 0.75,
    enter(c, t, lead) {
      // the motor spins up into the downbeat, and the gate knocks on it
      const spin = lead > 0.4 ? 0.45 : 0.3;
      motor(c, lead > 0.4 ? t - spin : t, 33, 1, spin);
      c.flags.motor = true;
      clack(c, t, 81, 1.1);
    },
    step(c, a) {
      const { t, s, b, B } = a;
      if (!c.flags.motor) {
        motor(c, t, 33, 1, 0);
        c.flags.motor = true;
      }
      const after = B >= c.land;
      // motorik: the kick on one and three, filled in after the landing
      if (play(a, 0, 8)) kick(c, t, 0.85);
      if (after && play(a, 6, 10)) kick(c, t, 0.35);
      // the clock: the gate's knock as tock on two and four, tuned high as the tick between
      if (play(a, 4, 12)) clack(c, t, 69, 0.7);
      if (s % 4 === 2) clack(c, t, 93, 0.42, 0.25);
      if (after && data.hours > 0.45 && s % 2 === 1) clack(c, t, 98, 0.16 + 0.12 * data.hours, -0.25);
      if (after && s % 2 === 0) hat(c, t, s % 4 ? 0.32 : 0.18, false, 0.3);
      if (B >= 1 && s % 2 === 0) bass(c, t, [45, 45, 41, 43][b % 4], c.st * 1.6, s % 4 === 0 ? 1 : 0.7);
      if (after && s === 0) organ(c, t, [[57, 60, 64, 67], [57, 60, 64, 67], [53, 57, 60, 64], [55, 59, 62, 67]][b % 4], a.end - t, 0.8);
      // the motif on the countdown beep itself: G G G on the odd bars, the start on the even ones
      if (B % 2 === 1 && play(a, 8, 10, 12)) beep(c, t, 79, 0.13, 1);
      if (B % 2 === 0 && B > 0 && s === 0) beep(c, t, B % 4 === 0 ? 88 : 84, 0.5, 1);
      if (landing(c, a)) impact(c, t, 81, 0.6 + 0.5 * data.hours);
    },
  };

  const DECODE: Chords = [
    [48, 55, 62, 64, 71],
    [45, 52, 60, 64, 67],
    [41, 48, 55, 57, 64],
    [43, 50, 55, 59, 64],
  ];
  const decode: Piece = {
    root: 36,
    exit: 'fade',
    gain: 1,
    enter(c, t, lead) {
      // artifacts swallowed into the shot: intake blips lead in, the launcher fires on the downbeat
      if (lead > 0.3) [67, 72, 76].forEach((m, i) => slurp(c, t - (3 - i) * c.st, m, 1));
      thwump(c, t, 1.4);
      kick(c, t, 0.9);
    },
    step(c, a) {
      const { t, s, b, B } = a;
      const after = B >= c.land;
      const ch = DECODE[b % 4];
      if (play(a, 0, 8) || (after && play(a, 6))) kick(c, t, s === 6 ? 0.55 : 0.85);
      if (B >= 1 && play(a, 4, 12)) thwump(c, t, 0.9);
      // the artifacts: intake blips on the off-16ths, tuned up the chord
      if (play(a, 3, 7, 11, 15)) slurp(c, t, [67, 72, 76, 79][(s - 3) / 4], 0.6, s % 8 === 3 ? -0.3 : 0.3);
      if (after && play(a, 1, 9)) slurp(c, t, 60, 0.35);
      if (B % 2 === 1 && s === 14) clack(c, t, 84, 0.45);
      if (after && s % 4 === 2) hat(c, t, 0.4);
      else if (after && s % 2 === 1) hat(c, t, 0.18, false, 0.3);
      if (s % 2 === 0) pluck(c, t, ch[[0, 2, 4, 1, 3, 2, 4, 3][s / 2]] + 12, after ? 0.7 : 0.45, 0.2, s % 4 ? 0.3 : -0.3);
      if (play(a, 0, 6, 10)) bass(c, t, ch[0] - 12 + (s === 10 ? 12 : 0), c.st * 2.5, 0.9);
      if (B === c.land - 1 && play(a, 8, 10, 12)) {
        pluck(c, t, 79, 1, 0.18);
        beep(c, t, 67, 0.12, 0.6);
      }
      if (landing(c, a)) {
        impact(c, t, 84, 0.9);
        pluck(c, t, 84, 1.1, 0.5);
      }
      if (after && B > c.land) {
        const r = (B - c.land) % 2;
        if (r === 1 && play(a, 8, 10, 12)) pluck(c, t, 79, 0.9, 0.18);
        if (r === 0 && s === 0) pluck(c, t, 88, 1, 0.4);
        if (r === 0 && play(a, 4, 6)) pluck(c, t, s === 4 ? 86 : 84, 0.85, 0.25);
      }
    },
  };

  const CHAIN: Chords = [
    [52, 55, 59, 66],
    [48, 55, 59, 66],
    [45, 52, 55, 60],
    [47, 52, 54, 57],
  ];
  const BASS_16 = [1, 0, 1, 1, 0, 1, 0, 1, 1, 1, 0, 1, 0, 1, 0, 0];
  const chain: Piece = {
    root: 28,
    exit: 'fade',
    gain: 1.35,
    enter(c, t, lead) {
      // the chain runs over its sprocket, faster and faster, into a struck plate
      if (lead > 0.3) rattle(c, t - Math.min(lead, 0.7), Math.min(lead, 0.7), 0.9, 14, 60);
      metal(c, t, 52, 1.2, 0.9);
      thunk(c, t, 1.2);
    },
    step(c, a) {
      const { t, s, b, B } = a;
      const after = B >= c.land;
      const ch = CHAIN[b % 4];
      if (play(a, 0, 8) || (after && play(a, 3, 11))) thunk(c, t, s % 8 ? 0.7 : 1.1);
      if (B >= 1 && play(a, 4, 12)) metal(c, t, 64, 0.65, 0.3, s === 4 ? -0.2 : 0.2);
      if (B >= 1) rattle(c, t, c.st * 0.8, s % 2 ? 0.25 : 0.42, 48, 48);
      if (s === 0) pad(c, t, ch, a.end, 0.8, 900);
      if (after && BASS_16[s]) bass(c, t, ch[0] - 12, c.st * 0.8, 0.8, 1.6);
      if (B === c.land - 1 && play(a, 8, 10, 12)) metal(c, t, 71, 0.9, 0.6);
      if (landing(c, a)) {
        impact(c, t, 76, 0.9);
        metal(c, t, 76, 1, 1.2);
      }
      if (after && B > c.land && (B - c.land) % 2 === 1 && play(a, 8, 10, 12)) metal(c, t, 71, 0.7, 0.5, 0.3);
      if (after && B > c.land && (B - c.land) % 2 === 0 && s === 0) metal(c, t, 79, 0.8, 0.9, -0.3);
    },
  };

  const BIOBUZZ: Chords = [
    [53, 57, 60, 64, 67],
    [50, 53, 57, 60, 64],
    [46, 53, 57, 60, 62],
    [48, 52, 55, 57, 64],
  ];
  const biobuzz: Piece = {
    root: 29,
    exit: 'fade',
    gain: 1.15,
    enter(c, t, lead) {
      // the bee comes in: a buzz swelling up to the downbeat, the mallets on it
      if (lead > 0.3) buzz(c, t - Math.min(lead, 0.8), 72, Math.min(lead, 0.8), 0.8, 60, true);
      for (const [i, m] of [65, 69, 72, 77].entries()) marimba(c, t + i * 0.012, m, 0.9);
      kick(c, t, 0.7);
    },
    step(c, a) {
      const { t, s, b, B } = a;
      const after = B >= c.land;
      const ch = BIOBUZZ[b % 4];
      if (play(a, 0, 10)) kick(c, t, 0.6);
      if (play(a, 4, 12)) marimba(c, t, 96, 0.4, 0.3);
      if (B >= 1) shaker(c, t + (s % 2 ? c.st * 0.12 : 0), s % 2 ? 0.45 : 0.7);
      if (s % 2 === 0 || (after && s % 4 === 3)) marimba(c, t, ch[[0, 1, 2, 3, 4, 3, 2, 1][Math.floor(s / 2)]] + 12, s % 2 ? 0.45 : 0.75, s % 4 ? 0.35 : -0.35);
      if (play(a, 0, 7, 10)) bass(c, t, ch[0] - 12, c.st * 2.4, 0.8, 0.7);
      if (B === c.land - 1 && play(a, 8, 10, 12)) buzz(c, t, 72, c.st * 1.6, 0.9);
      if (landing(c, a)) {
        impact(c, t, 77, 0.9);
        buzz(c, t, 77, c.st * 7, 1, 72);
      }
      if (after && B > c.land && (B - c.land) % 2 === 1) {
        if (s === 0) buzz(c, t, 81, c.st * 6, 0.85, 77);
        if (s === 8) buzz(c, t, 79, c.st * 3.5, 0.8);
        if (s === 12) buzz(c, t, 77, c.st * 3.5, 0.8);
      }
    },
  };

  /** E7sus climbing to the land, two and a half octaves */
  const LADDER = [40, 45, 47, 50, 52, 57, 59, 62, 64, 69, 71, 74, 76, 81, 83, 86];
  const BEST: Chords = [
    [57, 61, 64, 69],
    [56, 59, 64, 68],
    [50, 57, 61, 66],
    [52, 57, 59, 64],
  ];
  const best: Piece = {
    root: 28,
    exit: 'fade',
    gain: 1,
    enter(c, t) {
      // the whole build sits behind a filter that opens all the way to the landing
      const landT = t + c.land * c.spb * c.st;
      c.tone.frequency.setValueAtTime(380, t);
      c.tone.frequency.exponentialRampToValueAtTime(18000, landT);
      kick(c, t, 0.8);
    },
    step(c, a) {
      const { t, s, B } = a;
      if (B < c.land) {
        // the run: quarters, then eighths, then sixteenths, faster every bar
        const every = [4, 2, 1][Math.min(2, B)];
        const n = B === 0 ? s / 4 : B === 1 ? 4 + s / 2 : 12 + s;
        if (s % every === 0 && !(B === c.land - 1 && s >= 8)) pluck(c, t, LADDER[Math.min(LADDER.length - 1, Math.floor(n * 0.55))] + 12, 0.45 + 0.5 * (n / 28), 0.16, s % 2 ? 0.3 : -0.3);
        if (s % 4 === 0) kick(c, t, 0.7);
        if (B === 1 && s % 2 === 0) snare(c, t, 0.18 + 0.02 * s, 0.1);
        if (B === 2) snare(c, t, 0.25 + 0.04 * s, 0.1);
        if (s === 0) strings(c, t, [40, 47, 52], a.end, 0.8, 0, 600, 2400);
        if (B === c.land - 1 && play(a, 8, 10, 12)) bell(c, t, 76, 0.5, 0.8);
        return;
      }
      if (landing(c, a)) {
        // the number: a full A major chord, as many voices as the run is big
        const n = 3 + Math.round(3 * data.best);
        impact(c, t, 81, 0.8 + 0.4 * data.best);
        brass(c, t, [45, 52, 57, 61, 64, 69, 73].slice(0, n + 1), c.st * 14, 1.1, 2600);
        bell(c, t, 81, 2, 0.9);
        crash(c, t, 0.9);
        drone(t, 33);
      }
      const ch = BEST[since(c, a) % 4];
      if (s === 0) pad(c, t, ch, a.end, 0.9, 2600, 0.2);
      if (play(a, 0, 8) || play(a, 6)) kick(c, t, s === 6 ? 0.5 : 0.95);
      if (play(a, 4, 12)) snare(c, t, 0.85);
      if (s % 4 === 2) hat(c, t, 0.4);
      else if (s % 2 === 1) hat(c, t, 0.2);
      if (s % 2 === 0) bass(c, t, ch[0] - 24, c.st * 1.5, 0.85);
      pluck(c, t, ch[[0, 1, 2, 3, 2, 1, 3, 2][s % 8]] + 12, 0.4, 0.12, s % 2 ? 0.4 : -0.4);
      const r = since(c, a) % 2;
      if (B > c.land && r === 1 && play(a, 8, 10, 12)) bell(c, t, 76, 0.5, 0.75);
      if (B > c.land && r === 0 && s === 0) bell(c, t, (B - c.land) % 4 === 2 ? 85 : 81, 1.6, 0.85);
    },
  };

  const RANKED: Chords = [
    [50, 53, 57, 62],
    [46, 50, 53, 58],
    [43, 50, 55, 58],
    [45, 49, 52, 57],
  ];
  const SYNC = [0, 3, 6, 10, 11, 14];
  const ranked: Piece = {
    root: 38,
    exit: 'fade',
    gain: 1,
    enter(c, t) {
      // one impact, nothing leading in
      impact(c, t, 74, 0.9);
      tom(c, t, 38, 1);
    },
    step(c, a) {
      const { t, s, B } = a;
      const win = (data.winRate ?? 0) >= 0.5;
      const after = B >= c.land;
      const ch = RANKED[after ? since(c, a) % 4 : 0];
      if (s === 0) pad(c, t, ch, a.end, after ? 0.9 : 0.75, after ? (win ? 2200 : 1500) : 800, 0.3);
      if (!after) {
        if (s === 0) kick(c, t, 0.9);
        if (B === 1 && play(a, 8, 12, 14)) tom(c, t, [45, 43, 41][[8, 12, 14].indexOf(s)], 0.8);
        if (B === 1 && SYNC.includes(s)) bass(c, t, 38, c.st * 1.5, 0.6);
        return;
      }
      if (landing(c, a)) {
        // the record decides the colour: a winning one lands on D major, bright
        impact(c, t, win ? 78 : 77, 1);
        brass(c, t, win ? [50, 54, 57, 62, 66] : [50, 53, 57, 62, 65], c.st * 10, 1.1, win ? 3400 : 1900);
      }
      // half time: the kick on one and the and of three, the launcher and a snare together on three
      if (play(a, 0, 10)) kick(c, t, s ? 0.7 : 1);
      if (play(a, 7)) kick(c, t, 0.35);
      if (play(a, 8)) {
        snare(c, t, 0.95, 0.45);
        thwump(c, t, 0.8);
      }
      if (s % 2 === 0) hat(c, t, s % 4 ? 0.3 : 0.18);
      if (s === 14) hat(c, t, 0.3, true);
      const i = SYNC.indexOf(s);
      if (i >= 0) bass(c, t, ch[0] - 12 + [0, 0, 12, 0, 3, 7][i], c.st * 1.4, i === 0 ? 1 : 0.75, 1.3);
      if (play(a, 0, 6)) brass(c, t, ch, c.st * 1.5, 0.6, win ? 2600 : 2000);
      // the motif low, in the brass: A A A, then D
      if (since(c, a) % 4 === 1 && play(a, 8, 10, 12)) brass(c, t, [45, 57], c.st * 1.2, 0.8);
      if (since(c, a) % 4 === 2 && s === 0 && B > c.land) brass(c, t, [50, 62], c.st * 4, 0.9);
    },
  };

  const DUEL: Chords = [
    [57, 60, 64, 71],
    [50, 57, 60, 64],
    [53, 57, 60, 64],
    [52, 57, 59, 62],
  ];
  const TOGETHER: Chords = [
    [48, 55, 60, 64],
    [45, 52, 57, 60],
    [41, 48, 57, 60],
    [43, 50, 55, 59],
  ];
  const BLUE = -0.55;
  const RED = 0.55;
  const people: Piece = {
    root: 33,
    exit: 'tape',
    gain: 1.2,
    enter(c, t) {
      for (const m of [57, 60, 64]) pluck(c, t, m, 0.6, 0.4);
      clack(c, t, 81, 0.6);
    },
    step(c, a) {
      const { t, s, b, B } = a;
      // the duel is A minor against C major; with a partner it settles into C, in thirds
      const together = !data.rival || (data.partner && B >= c.land);
      if (data.rival && data.partner && landing(c, a)) drone(t, 36);
      const ch = (together ? TOGETHER : DUEL)[b % 4];
      if (s === 0) for (const m of ch) ep(c, t, m, a.end - t, 0.5);
      if (play(a, 0, 8)) kick(c, t, 0.75);
      if (B >= c.land && play(a, 4, 12)) snare(c, t, 0.45, 0.25);
      else if (play(a, 12)) clack(c, t, 81, 0.4);
      if (s % 2 === 0) shaker(c, t, 0.45);
      if (play(a, 0, 10)) bass(c, t, ch[0] - 12, c.st * 3, 0.75, 0.8);
      if (landing(c, a)) impact(c, t, 84, 0.85);
      if (!together) {
        // blue calls the motif in C, red answers it in A minor
        if (play(a, 0, 2, 4)) tri(c, t, 79, c.st * 1.4, 0.9, BLUE);
        if (play(a, 6)) tri(c, t, 84, c.st * 1.8, 1, BLUE);
        if (B >= 1 && play(a, 8, 10, 12)) beep(c, t, 76, c.st * 1.1, 0.8, RED);
        if (B >= 1 && play(a, 14)) beep(c, t, 69, c.st * 1.8, 0.85, RED);
        return;
      }
      if (data.rival && data.partner && B === c.land) {
        // the partner arrives: the two voices cross, as a role swap does in the lobby, and meet on a third
        if (s === 2) cross(c, t, 76, 84, c.st * 2, 1);
        if (s === 4) {
          tri(c, t, 88, c.st * 10, 1, BLUE);
          beep(c, t, 84, c.st * 10, 0.75, RED);
        }
        return;
      }
      const line = [88, 86, 84, 79];
      const third = [84, 83, 81, 76];
      if (s % 4 === 0 && (B > c.land || !data.rival)) {
        tri(c, t, line[s / 4], c.st * 3.6, 0.9, BLUE);
        if (B >= 1) beep(c, t, third[s / 4], c.st * 3.6, 0.6, RED);
      }
    },
  };

  const RHYTHM: Chords = [
    [50, 53, 57, 60, 64],
    [46, 50, 53, 57],
    [45, 53, 57, 60, 64],
    [48, 53, 55, 57, 62],
  ];
  /** the hat on 16th `s`: the player's hours, two hours a step from midnight */
  const hourVel = (s: number): number => {
    const h = data.hourly;
    return 0.06 + 0.64 * Math.max(h[Math.floor(s * 1.5)] ?? 0, h[Math.floor(s * 1.5 + 0.75)] ?? 0);
  };
  /** the bass on 16th `s`: a month a step and a third; a note starts each busy month */
  const monthAt = (s: number): number => Math.floor((s * 12) / 16);
  const rhythm: Piece = {
    root: 38,
    exit: 'fade',
    gain: 1,
    enter(c, t, lead) {
      if (lead > 0.3) swell(c, t - Math.min(lead, 0.9), t, 1, RHYTHM[0].map((m) => m + 12));
      else {
        snare(c, t, 0.6, 0.2);
        snare(c, t + 0.022, 0.8, 0.3);
        hat(c, t, 0.6, true);
      }
      organ(c, t, RHYTHM[0], c.st * 3, 1);
    },
    step(c, a) {
      const { s, b, B } = a;
      // swung 16ths: the off ones late
      const t = a.t + (s % 2 ? c.st * 0.24 : 0);
      const ch = RHYTHM[b % 4];
      if (play(a, 0, 10) || (b % 2 === 1 && play(a, 7))) kick(c, t, s === 7 ? 0.5 : 0.9);
      if (play(a, 4, 12)) {
        snare(c, t, 0.8, 0.25);
        clack(c, t, 74, 0.3);
      }
      hat(c, t, hourVel(s) * (B === 0 ? 0.6 : 1), s === 14 && B % 2 === 1, s % 2 ? 0.25 : -0.25);
      const m = monthAt(s);
      const first = s === 0 || monthAt(s - 1) !== m;
      const busy = data.monthly[m] ?? 0;
      if (B >= 1 && first && (s === 0 || busy >= 0.25)) {
        let n = 1;
        while (n < 4 && s + n < 16 && !(monthAt(s + n) !== monthAt(s + n - 1) && (data.monthly[monthAt(s + n)] ?? 0) >= 0.25)) n++;
        bass(c, t, ch[0] - 12 + [0, 12, 7][m % 3], c.st * n * 0.9, 0.55 + 0.45 * busy, 1.2);
      }
      // garage organ: chops, and every other bar the motif as stabs
      if (b % 2 === 0 && play(a, 3, 6)) organ(c, t, ch, c.st * 0.9, 0.8);
      if (b % 2 === 1 && play(a, 8, 10, 12)) organ(c, t, ch.map((x) => x + 12).slice(0, 3).concat(79), c.st * 0.9, 0.85);
      if (b % 2 === 0 && s === 0 && B > 0) organ(c, t, ch.slice(0, 3).concat(84), c.st * 3, 0.9);
      if (B >= 1 && play(a, 7, 15)) slurp(c, t, s === 7 ? 74 : 81, 0.45, s === 7 ? -0.4 : 0.4);
      if (landing(c, a)) impact(c, t, 74, 0.6 + 0.4 * Math.min(1, data.monthly.filter((x) => x > 0).length / 8));
    },
  };

  const BADGES: Chords = [
    [48, 55, 60, 62, 64],
    [45, 52, 57, 60, 64],
    [41, 48, 57, 60, 64],
    [43, 50, 55, 59, 64],
  ];
  /** each badge a step up C major's pentatonic, from G */
  const BADGE_NOTES = [79, 81, 84, 86, 88, 91, 93, 96, 98, 100];
  const badges: Piece = {
    root: 36,
    exit: 'fade',
    gain: 1.05,
    enter(c, t, lead) {
      const run = [72, 74, 76, 79, 81, 84];
      gliss(c, lead > 0.3 ? t - run.length * 0.045 : t, run, 0.045, 0.75);
      kick(c, t, 0.6);
    },
    step(c, a) {
      const { t, s, b, B } = a;
      const ch = BADGES[b % 4];
      // 6/8: two dotted quarters a bar, a shaker on every eighth
      if (play(a, 0)) kick(c, t, 0.75);
      if (play(a, 6)) kick(c, t, 0.45);
      if (s % 2 === 0) shaker(c, t, s % 6 === 0 ? 0.7 : 0.45);
      if (s === 6) hat(c, t, 0.3, true);
      if (s % 2 === 0) ep(c, t, ch[[0, 1, 2, 3, 2, 1][s / 2]] + 12, c.st * 3, s % 6 === 0 ? 0.8 : 0.55, s % 4 ? 0.3 : -0.3);
      if (play(a, 0, 6)) bass(c, t, ch[0] - 12, c.st * 5, 0.7, 0.8);
      if (landing(c, a)) impact(c, t, 84, 0.6 + 0.4 * Math.min(1, data.badges / 6));
      // one chime a badge, each as it lands (`BADGE_EACH_MS`): five steps after the landing, then every eighth
      const r = a.i - c.land * c.spb - 5;
      const n = Math.min(BADGE_NOTES.length, data.badges);
      if (r >= 0 && r % 2 === 0 && r / 2 < n) chime(c, t, BADGE_NOTES[r / 2], 0.9);
      if (B > c.land + 1 && s === 0) bell(c, t, [84, 79, 81, 76][b % 4] + 12, 1.2, 0.35);
    },
  };

  const STANDING: Chords = [
    [57, 60, 64, 71],
    [53, 57, 64, 67],
    [48, 55, 60, 64],
    [43, 55, 59, 62],
  ];
  /** how far the rise climbs: higher the nearer the top */
  const rise = (): number => {
    const p = data.top ?? 50;
    return p <= 1 ? 12 : p <= 5 ? 9 : p <= 10 ? 7 : p <= 25 ? 5 : 3;
  };
  const standing: Piece = {
    root: 33,
    exit: 'drop',
    gain: 1.3,
    enter() {
      /* the change is the silence: the cue before it stops dead (`drop`) */
    },
    step(c, a) {
      const { t, s, b, B } = a;
      const high = (data.top ?? 100) <= 10;
      if (B < c.land) {
        // no drums: strings opening and climbing, a heartbeat, a roll gathering on the last bar
        if (B === 0 && s === 0) strings(c, t, [45, 52, 57, 60], t + c.land * c.spb * c.st, 1, rise(), 300, 3200);
        if (play(a, 0, 3)) sub(c, t, 33, t + c.st * 2, s ? 0.55 : 0.8);
        if (B === c.land - 1 && (s < 8 ? s % 4 === 0 : s < 12 ? s % 2 === 0 : true)) tom(c, t, 45, 0.25 + 0.04 * s);
        return;
      }
      if (landing(c, a)) {
        impact(c, t, high ? 88 : 81, 1.1);
        pad(c, t, high ? [60, 64, 67, 72, 76] : [57, 60, 64, 69], t + c.st * 30, 1, high ? 4000 : 2000, 0.02);
        if ((data.top ?? 100) <= 25) crash(c, t, 0.8);
        bell(c, t, high ? 88 : 84, 2.4, 0.8);
      }
      const ch = STANDING[since(c, a) % 4];
      if (s === 0 && B > c.land) pad(c, t, ch, a.end, 0.85, 2200, 0.3);
      if (s === 0) sub(c, t, ch[0] - 24, a.end, 0.7);
      if (play(a, 0)) kick(c, t, 0.85);
      if (play(a, 10)) kick(c, t, 0.4);
      if (play(a, 8)) snare(c, t, 0.7, 0.4);
      if (s % 4 === 2) hat(c, t, 0.28);
      if (B > c.land && since(c, a) % 2 === 1 && play(a, 8, 10, 12)) bell(c, t, 79, 0.7, 0.6);
      if (B > c.land && since(c, a) % 2 === 0 && s === 0) bell(c, t, b % 4 === 2 ? 88 : 84, 1.6, 0.7);
    },
  };

  const COMMUNITY: Chords = [
    [48, 55, 60, 62, 64, 67, 72],
    [47, 55, 59, 62, 64, 67, 71],
    [45, 53, 57, 60, 64, 65, 69],
    [44, 53, 56, 60, 62, 65, 68],
  ];
  const community: Piece = {
    root: 36,
    exit: 'fade',
    gain: 0.85,
    enter(c, t, lead) {
      // a choir swelling into the downbeat, the cymbal reversed over it
      if (lead > 0.3) {
        const from = t - Math.min(lead, 1);
        swell(c, from, t, 0.9);
        const g = gainOf(0, c.fx);
        g.gain.setValueAtTime(0, from);
        g.gain.linearRampToValueAtTime(1, t);
        g.gain.setTargetAtTime(0, t, 0.05);
        const tmp: Inst = { ...c, pump: g, verb: c.verb };
        choir(tmp, from, [55, 60, 64, 67], t + 0.05, 1, t - from);
      }
      impact(c, t, 84, 1.1);
      crash(c, t, 1);
    },
    step(c, a) {
      const { t, s, B } = a;
      const voices = 3 + Math.round(4 * data.community);
      const after = B >= c.land;
      const ch = COMMUNITY[after ? since(c, a) % 4 : 0];
      if (s === 0) choir(c, t, ch.slice(0, voices), a.end, after ? 1 : 0.8);
      if (s % 2 === 0) bass(c, t, ch[0] - 12, c.st * 1.6, s % 4 ? 0.7 : 0.95);
      if (!after) {
        if (play(a, 0, 8)) kick(c, t, 0.9);
        if (B === c.land - 1 && s % 2 === 0) tom(c, t, [52, 50, 48, 47, 45, 43, 41, 40][s / 2], 0.5 + 0.04 * s);
        if (B === c.land - 1 && s >= 8) snare(c, t, 0.2 + 0.07 * (s - 8), 0.1);
        if (B === c.land - 1 && play(a, 8, 10, 12)) beep(c, t, 79, 0.13, 1);
        return;
      }
      if (landing(c, a)) impact(c, t, 84, 0.8 + 0.4 * data.community);
      if (play(a, 0, 6, 8)) kick(c, t, s === 6 ? 0.55 : 1);
      if (play(a, 4, 12)) {
        snare(c, t, 1, 0.45);
        thwump(c, t, 0.55);
      }
      if (s % 2 === 0) hat(c, t, s % 4 ? 0.4 : 0.22);
      else hat(c, t, 0.14);
      if (s === 14) hat(c, t, 0.35, true);
      if (since(c, a) % 4 === 3 && s >= 12) tom(c, t, [50, 47, 45, 43][s - 12], 0.8);
      if (B >= c.land + 2) pluck(c, t, ch[[1, 2, 3, 4, 3, 2, 4, 3][s % 8]] + 12, 0.32, 0.1, s % 2 ? 0.45 : -0.45);
      // the motif, the whole band in octaves: G G G, then C; the answer steps down from E
      const r = since(c, a) % 2;
      if (r === 1 && play(a, 8, 10, 12)) {
        beep(c, t, 79, 0.13, 0.9);
        bell(c, t, 91, 0.6, 0.6);
        pluck(c, t, 67, 0.7, 0.15);
      }
      if (r === 0 && B > c.land && s % 4 === 0) {
        const m = [84, 88, 86, 84][s / 4];
        bell(c, t, m + 12, s ? 0.9 : 1.8, s ? 0.55 : 0.8);
        beep(c, t, m, s ? 0.2 : 0.45, 0.75);
      }
    },
  };

  const SUMMARY: Chords = [
    [48, 55, 59, 62, 64],
    [45, 52, 55, 59, 60],
    [41, 48, 52, 55, 57],
    [43, 50, 55, 57, 60],
  ];
  const summary: Piece = {
    root: 36,
    exit: 'sweep',
    gain: 1.1,
    enter(c, t) {
      bell(c, t, 72, 3.5, 0.6);
    },
    step(c, a) {
      const { t, s, B } = a;
      const ch = SUMMARY[B % 4];
      if (s === 0) {
        for (const m of ch) ep(c, t, m, a.end - t, 0.6);
        sub(c, t, ch[0] - 12, a.end, 0.5);
      }
      if (play(a, 4, 6, 12)) ep(c, t, ch[s === 4 ? 2 : s === 6 ? 4 : 3] + 12, 0.6, 0.3, s === 6 ? 0.4 : -0.4);
      // the motif, resolved: G G G, the start on C, and up to E, the lift held
      if (B % 4 === 0 && play(a, 8, 10, 12)) ep(c, t, 79, 0.5, 0.55);
      if (B % 4 === 1 && s === 0) {
        ep(c, t, 84, 2.5, 0.7);
        bell(c, t, 84, 2.5, 0.3);
      }
      if (B % 4 === 1 && s === 8) ep(c, t, 88, 3.5, 0.6);
      if (landing(c, a)) impact(c, t, 84, 0.45);
    },
  };

  const GAME: Record<ScoreData['game'], Piece> = { decode, chain, biobuzz };
  const PIECES: Record<WrappedCardId, Piece> = {
    title,
    time,
    game: GAME[data.game] ?? decode,
    best,
    ranked,
    people,
    rhythm,
    badges,
    standing,
    community,
    summary,
  };

  // =====================================================================================
  // THE ENGINE: the clock, the cue on screen, the timer's change coming, the cues fading out
  // =====================================================================================

  /** the audio clock minus the performance clock, s; re-read every tick */
  let off = NaN;
  /** ticks in a row the clocks have disagreed */
  let drift = 0;
  function measure(): number {
    const ts = typeof ctx.getOutputTimestamp === 'function' ? ctx.getOutputTimestamp() : null;
    if (ts && ts.contextTime && ts.performanceTime) return ts.contextTime - ts.performanceTime / 1000;
    const lat = (ctx as AudioContext & { outputLatency?: number }).outputLatency || ctx.baseLatency || 0;
    return ctx.currentTime - performance.now() / 1000 - lat;
  }
  const toCtx = (perf: number): number => perf / 1000 + off;
  const stepTime = (c: Inst, i: number): number => c.origin + i * c.st;

  let cur: Inst | null = null;
  let next: Inst | null = null;
  let pend: { id: WrappedCardId; perf: number } | null = null;
  const old: Inst[] = [];
  /** the last change's downbeat, audio time */
  let lastChange = -Infinity;
  let timer = 0;
  let closed = false;
  let muted = false;

  function begin(id: WrappedCardId, perf: number, stinger: boolean): Inst {
    const piece = PIECES[id];
    const ct = CUES[id];
    const st = 60 / ct.bpm / ct.div;
    const now = ctx.currentTime;
    const faders = [gainOf(1, mix), gainOf(1, verbIn), gainOf(1, delayIn)];
    const tape = ctx.createDelay(1);
    tape.delayTime.value = 0;
    tape.connect(faders[0]);
    const tone = filterOf('lowpass', 20000, 0.6, tape);
    const body = gainOf(piece.gain, tone);
    const fx = gainOf(piece.gain, tone);
    const pump = gainOf(1, body);
    const drive = ctx.createWaveShaper();
    drive.curve = driveCurve;
    drive.connect(pump);
    const c: Inst = {
      id,
      piece,
      perf,
      origin: toCtx(perf),
      st,
      spb: ct.beats * ct.div,
      bars: dwellBars(id, both),
      land: ct.land,
      k: 0,
      end: Infinity,
      dry: gainOf(1, body),
      pump,
      drive,
      fx,
      verb: gainOf(1, faders[1]),
      echo: gainOf(1, faders[2]),
      body,
      tone,
      tape,
      faders,
      gone: null,
      live: [],
      sus: [],
      flags: {},
    };
    // a cue joined late (the sound switched on mid-card) starts from now; its first downbeat, even a little late, still plays
    const late = now - c.origin;
    c.k = late > 0.12 ? Math.ceil(late / st) : 0;
    const t0 = Math.max(c.origin, now + 0.005);
    drone(t0, piece.root);
    retime(c, t0);
    if (late <= 0.12) lastChange = c.origin;
    if (stinger && late <= 0.12) piece.enter(c, t0, Math.max(0, c.origin - now - 0.01));
    try {
      performance.mark('dsim-cue', { detail: { id, t: c.origin, perf, stinger: stinger && late <= 0.12 } });
    } catch {
      /* no user timing */
    }
    return c;
  }

  /** the echo at the cue's own dotted eighth (a quarter in 6/8), from `t` */
  function retime(c: Inst, t: number): void {
    delay.delayTime.cancelScheduledValues(t);
    delay.delayTime.setTargetAtTime(c.st * (CUES[c.id].div === 4 ? 3 : 4), t, 0.05);
  }
  /** take `c` out from audio time `t`: nothing new after it, the rest leaving the way `how` says */
  function retire(c: Inst, t: number, how: Exit, timed: boolean): void {
    const now = ctx.currentTime;
    c.end = Math.min(c.end, t);
    c.gone = how;
    for (const { n, t: s } of c.live) {
      if (s > t + 0.004) {
        try {
          n.stop(t);
        } catch {
          /* already stopped */
        }
      }
    }
    c.live = [];
    const [dry, ...wet] = c.faders;
    const fade = (g: GainNode, from: number, tau: number): void => {
      g.gain.cancelScheduledValues(now);
      g.gain.setValueAtTime(g.gain.value, now);
      g.gain.setTargetAtTime(0, Math.max(now, from), tau);
    };
    if (how === 'tape') {
      // a tape stop: the last beat slows to a halt into the change
      const from = timed ? Math.max(now + 0.01, t - 0.45) : now + 0.01;
      const len = Math.max(0.15, (timed ? t : now + 0.4) - from);
      const curve = new Float32Array(24).map((_, i) => ((i / 23) * len) ** 2 / (2 * len));
      c.tape.delayTime.cancelScheduledValues(now);
      c.tape.delayTime.setValueCurveAtTime(curve, from, len);
      fade(dry, from + len * 0.7, 0.05);
      for (const g of wet) fade(g, from, 0.1);
    } else if (how === 'sweep') {
      const from = timed ? Math.max(now + 0.01, t - 0.6) : now + 0.01;
      c.tone.frequency.cancelScheduledValues(now);
      c.tone.frequency.setValueAtTime(c.tone.frequency.value, from);
      c.tone.frequency.exponentialRampToValueAtTime(240, from + 0.9);
      fade(dry, from + 0.5, 0.15);
      for (const g of wet) fade(g, from + 0.5, 0.2);
    } else if (how === 'drop') {
      // cut dead on the change; only the room rings on
      fade(dry, t, 0.006);
      fade(wet[1], t, 0.02);
      fade(wet[0], t + 0.3, 0.4);
    } else {
      for (const g of c.faders) fade(g, t, timed ? 0.09 : 0.07);
    }
    for (const n of c.sus) {
      try {
        n.stop(Math.max(t, now) + 1.2);
      } catch {
        /* already stopped */
      }
    }
    if (!old.includes(c)) old.push(c);
  }
  /** a withdrawn change: the cue on screen carries on as if nothing had been planned */
  function restore(c: Inst): void {
    const now = ctx.currentTime;
    c.end = Infinity;
    for (const g of c.faders) {
      g.gain.cancelScheduledValues(now);
      g.gain.setTargetAtTime(1, now, 0.03);
    }
    if (c.gone === 'tape') {
      c.tape.delayTime.cancelScheduledValues(now);
      c.tape.delayTime.setTargetAtTime(0, now, 0.02);
    }
    if (c.gone === 'sweep') {
      c.tone.frequency.cancelScheduledValues(now);
      c.tone.frequency.setTargetAtTime(20000, now, 0.05);
    }
    c.gone = null;
    drone(now, c.piece.root);
    retime(c, now);
    const i = old.indexOf(c);
    if (i >= 0) old.splice(i, 1);
  }
  /** the timer's change will not happen (a pause, or a tap went elsewhere) */
  function cancelNext(): void {
    pend = null;
    if (!next) return;
    const n = next;
    next = null;
    const now = ctx.currentTime;
    for (const { n: s } of n.live) {
      try {
        s.stop(now + 0.03);
      } catch {
        /* already stopped */
      }
    }
    for (const g of n.faders) g.gain.setTargetAtTime(0, now, 0.01);
    n.end = now;
    old.push(n);
    if (cur) restore(cur);
  }

  function schedule(c: Inst, upTo: number): void {
    const now = ctx.currentTime;
    const loop = Math.max(1, c.bars - c.land);
    while (stepTime(c, c.k) < Math.min(upTo, c.end - 1e-4)) {
      const i = c.k++;
      let t = stepTime(c, i);
      if (t < now) {
        // late: a first downbeat still plays (now); anything else is skipped rather than bunched
        if (i !== 0 || now - t > 0.12) continue;
        t = now + 0.002;
      }
      const B = Math.floor(i / c.spb);
      const b = c.bars > 0 && B >= c.bars ? c.land + ((B - c.land) % loop) : B;
      const s = i % c.spb;
      c.piece.step(c, { i, t, s, b, B, end: stepTime(c, i + c.spb - s) });
    }
  }

  function tick(): void {
    if (closed || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    // the clocks: one odd timestamp is noise; a change that holds for 300 ms is real, and every cue
    // follows it without playing a step twice or skipping one
    const m = measure();
    if (!Number.isFinite(off)) off = m;
    else if (Math.abs(m - off) > 0.03) {
      if (++drift >= 12) {
        drift = 0;
        const d = m - off;
        off = m;
        for (const c of [cur, next]) {
          if (!c) continue;
          const last = stepTime(c, c.k - 1);
          c.origin += d;
          if (Number.isFinite(c.end)) c.end += d;
          while (stepTime(c, c.k) <= last + c.st / 2) c.k++;
          while (c.k > 0 && stepTime(c, c.k - 1) > last + c.st / 2) c.k--;
        }
      }
    } else drift = 0;
    // the timer's change: made in time for its lead-in, then the card on screen once its downbeat passes
    if (pend && !next && cur) {
      const t = toCtx(pend.perf);
      if (t - now <= 1.2 + LOOKAHEAD) {
        const p = pend;
        pend = null;
        const go = t - lastChange > STINGER_GAP;
        next = begin(p.id, p.perf, go);
        retire(cur, next.origin, next.piece.exit, true);
        old.splice(old.indexOf(cur), 1);
      }
    }
    if (next && cur && next.origin <= now + 0.002) {
      old.push(cur);
      cur = next;
      next = null;
    }
    if (cur) schedule(cur, now + LOOKAHEAD);
    if (next) schedule(next, now + LOOKAHEAD);
    // cues gone quiet: let go of them
    for (let i = old.length - 1; i >= 0; i--) {
      const c = old[i];
      if (c === cur || c === next) {
        old.splice(i, 1);
        continue;
      }
      if (now > c.end + 4) {
        for (const g of c.faders) g.disconnect();
        old.splice(i, 1);
      }
    }
    if (cur) cur.live = cur.live.filter((x) => x.t > now);
  }

  const applyVolume = (): void => {
    out.gain.setTargetAtTime(muted ? 0 : volume, ctx.currentTime, 0.04);
  };
  applyVolume();
  timer = window.setInterval(tick, TICK_MS);

  return {
    card(id, perf) {
      if (closed) return;
      if (!Number.isFinite(off)) off = measure();
      // the timer's change arriving where it was cued: it is already under way
      if (next && next.id === id && Math.abs(next.perf - perf) < 250) return;
      if (pend && pend.id === id && Math.abs(pend.perf - perf) < 250) {
        pend.perf = perf;
        tick();
        if (next && next.id === id) return;
      }
      if (cur && cur.id === id && Math.abs(cur.perf - perf) < 1) return;
      // a tap, a step back, the first card, or a card joined late: this cue from `perf`, the rest out
      cancelNext();
      const now = ctx.currentTime;
      const t = toCtx(perf);
      const fresh = t >= now - 0.15;
      const c = begin(id, perf, fresh && Math.abs(t - lastChange) > STINGER_GAP);
      if (cur) retire(cur, Math.max(now, Math.min(t, now + 0.05)), fresh ? c.piece.exit : 'fade', false);
      for (const o of old) if (o !== cur && o.end > now + 0.05) retire(o, now, 'fade', false);
      cur = c;
      tick();
    },
    cue(id, perf) {
      if (closed) return;
      if (id === null || perf === null) {
        if (pend || next) cancelNext();
        return;
      }
      const same = (x: { id: WrappedCardId; perf: number } | null): boolean => !!x && x.id === id && Math.abs(x.perf - perf) < 30;
      if (same(pend) || same(next)) return;
      cancelNext();
      pend = { id, perf };
      tick();
    },
    held(on) {
      const t = ctx.currentTime;
      holdCut.frequency.setTargetAtTime(on ? 650 : 20000, t, on ? 0.08 : 0.15);
      holdGain.gain.setTargetAtTime(on ? 0.5 : 1, t, on ? 0.08 : 0.15);
    },
    mute(on) {
      muted = on;
      if (!closed) applyVolume();
    },
    close() {
      if (closed) return;
      closed = true;
      window.clearInterval(timer);
      out.gain.setTargetAtTime(0, ctx.currentTime, 0.02);
    },
  };
}

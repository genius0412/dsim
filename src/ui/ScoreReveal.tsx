import { useEffect, useLayoutEffect, useRef } from 'react';
import './reveal.css';
import { BB_TILE_SEAMS } from '../games/biobuzz/config';
import { getGraphics } from '../games/biobuzz/graphics/settings';
import { tileOutline, tileTone, TILE_JOINT_SHADE_W, TILE_JOINT_W, TILE_MAT } from '../games/biobuzz/scene/renderTiles';
import type { Alliance } from '../types';
import {
  BEST_WAIT_MS,
  CALM_MS,
  LAND_MS,
  PUSH_MS,
  revealTimes,
  SWEEP_MS,
  type RevealLive,
  type RevealModel,
  type RevealSeat,
} from './revealPlan';
import { watchSkip } from './revealSkip';
/** part of the chunk, not of `Results.tsx`: the menu does not pay for it */
export { revealSteps } from './revealPlan';
import { soundHit, soundStep, soundStop, soundSuspense, type RevealBus, type RevealHit } from './revealSound';

/**
 * THE FINAL SCORE, SHOWN (owner, 2026-12-26: "Final score showing is not grand at all. It needs to be
 * grand."). A full-screen moment between the field coming to rest and the score sheet (`Results.tsx`).
 *
 * ONE IDEA CARRIES IT: THE SCREEN IS THE TWO ALLIANCES, AND THE EDGE BETWEEN THEM MOVES. The panels sweep
 * in from their own sides over the dimmed field, the lines of the score come up between them, and the
 * winner's panel drives across and takes the screen. A tie is the two meeting in the middle. A run with no
 * opponent is one panel taking all of it. Then the same two panels and the same two numbers shrink onto
 * the sheet's score card: nothing is swapped for a lookalike, it travels.
 *
 * MOTION: transform and opacity only, every one a Web Animation, so the compositor owns it while React and
 * the match poll go on. The four curves are `src/ui/wrapped/motion.ts`'s, under that page's owner rules: nothing
 * overshoots, nothing grows past its size once it has landed, no flash, shake or stamp. `revealPlan.ts`
 * says when things happen.
 *
 * The sheet is laid out, final, inert and unseen behind this from its first frame; `onRest` is the instant
 * it goes live, and what is left of this fades off it without taking the pointer.
 */

const OUT = 'cubic-bezier(0.16, 1, 0.3, 1)';
const IO = 'cubic-bezier(0.65, 0, 0.35, 1)';

/** a world record's gold leaving */
const GOLD_OFF_MS = 560;

const NAME: Record<Alliance, string> = { red: 'RED', blue: 'BLUE' };
const reducedMotion = (): boolean => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

interface Props {
  model: RevealModel;
  live: RevealLive;
  bus: () => RevealBus | null;
  /** what must not be hidden while this is up: the room going back by itself, a rematch vote */
  timed: React.ReactNode;
  /** the result is on the screen (a screen reader is told now, not after the travel) */
  onVerdict: () => void;
  /** the sheet is live from here: the end of the travel, or a skip */
  onRest: () => void;
  /** nothing of this is left on the screen */
  onGone: () => void;
}

/** where a thing is: its centre, and its size against the one it was laid out at */
interface Spot {
  x: number;
  y: number;
  k: number;
}

/**
 * The field mat's joints, as darkening only, over a panel's own colour: the same foam tiles as the floor
 * the match was just played on (`renderTiles.ts`), blown up until six of them fill the panel's long side.
 */
function paintMat(c: HTMLCanvasElement, w: number, h: number): void {
  c.width = Math.round(w);
  c.height = Math.round(h);
  const g = c.getContext('2d');
  if (!g) return;
  const lo = BB_TILE_SEAMS[0];
  const n = BB_TILE_SEAMS.length - 1;
  const s = Math.max(w, h) / (BB_TILE_SEAMS[n] - lo);
  const grey = (hex: string): number => parseInt(hex.slice(1, 3), 16);
  const trace = (ix: number, iy: number): void => {
    g.beginPath();
    tileOutline(ix, iy).forEach(([x, y], i) => (i ? g.lineTo((x - lo) * s, (y - lo) * s) : g.moveTo((x - lo) * s, (y - lo) * s)));
    g.closePath();
  };
  for (let iy = 0; iy < n; iy++)
    for (let ix = 0; ix < n; ix++) {
      trace(ix, iy);
      g.fillStyle = '#000';
      g.globalAlpha = Math.max(0, 1 - grey(tileTone(ix, iy)) / grey(TILE_MAT));
      g.fill();
      g.strokeStyle = '#000';
      g.lineJoin = 'round';
      g.globalAlpha = 0.07;
      g.lineWidth = TILE_JOINT_SHADE_W * s;
      g.stroke();
      g.globalAlpha = 0.16;
      g.lineWidth = Math.max(1, TILE_JOINT_W * s);
      g.stroke();
    }
}

/** paper from two cannons at the foot of the screen: real drag and gravity, sampled into keyframes */
function fireConfetti(host: HTMLElement, W: number, H: number, count: number): void {
  const kinds = ['a', 'b', 'c'] as const;
  for (let i = 0; i < count; i++) {
    const p = document.createElement('i');
    p.className = `rv-bit ${kinds[i % 3]}`;
    host.appendChild(p);
    const left = i % 2 === 0;
    const aim = (left ? 1 : -1) * (0.12 + Math.random() * 0.55);
    const power = H * (1.5 + Math.random() * 1.15);
    let x = left ? -W * 0.02 : W * 1.02;
    let y = H * (0.92 + Math.random() * 0.1);
    let vx = Math.sin(aim) * power * (W > H ? 1.25 : 0.6);
    let vy = -Math.cos(aim) * power;
    const drift = (Math.random() - 0.5) * W * 0.09;
    const turn = 260 + Math.random() * 620;
    const roll = (Math.random() - 0.5) * 540;
    const life = 3.3;
    const frames: Keyframe[] = [];
    const steps = 22;
    const dt = life / steps / 6;
    for (let k = 0; k <= steps; k++) {
      const t = (k / steps) * life;
      frames.push({
        transform: `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) rotate(${(roll * t).toFixed(0)}deg) rotateX(${(turn * t).toFixed(0)}deg)`,
        opacity: k === steps ? 0 : 1,
      });
      for (let j = 0; j < 6; j++) {
        vx += -vx * 2.1 * dt + drift * dt * 2;
        vy += (H * 1.05 - vy * 2.1) * dt;
        x += vx * dt;
        y += vy * dt;
      }
    }
    p.animate(frames, { duration: life * 1000, delay: Math.random() * 180, fill: 'both' });
  }
}

const Seats = ({ seats }: { seats: readonly RevealSeat[] }): JSX.Element => (
  <>
    {seats.map((s, i) => (
      <span className="rv-seat" key={i}>
        <span className="rv-seat-name">{s.name}</span>
        {s.you && <span className="rv-you">YOU</span>}
      </span>
    ))}
  </>
);

export function ScoreReveal({ model, live, bus, timed, onVerdict, onRest, onGone }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const now = useRef({ live, onVerdict, onRest, onGone, bus });
  now.current = { live, onVerdict, onRest, onGone, bus };
  const single = model.columns.length < 2;
  const { winner } = model;
  /** whose colour ends up on the screen */
  const lead: Alliance = winner && winner !== 'tie' ? winner : model.columns[0];

  // before paint: the first frame already has everything in its opening place
  useLayoutEffect(() => {
    const el = root.current;
    // the results stage: it holds the sheet everything lands on. Read off the DOM, because a parent's ref is
    // not attached yet while a child's layout effect runs
    const sheetStage = el?.closest<HTMLElement>('.resx-stage');
    if (!el || !sheetStage) return;
    const W = el.clientWidth;
    const H = el.clientHeight;
    const land = W > H;
    const along = land ? W : H;
    const across = land ? H : W;
    const slant = land ? 7 : 3.5;
    const lean = (Math.tan((slant * Math.PI) / 180) * across) / 2;
    const u = Math.max(5.2, land ? H / 100 : W / 62); // the floor keeps a phone's smallest label at 10px
    const calm = reducedMotion();
    const low = getGraphics().tier === 'low' || (navigator.hardwareConcurrency ?? 8) <= 2;
    const times = revealTimes(model);
    const $ = <T extends HTMLElement>(s: string): T | null => el.querySelector<T>(s);
    const digits = Math.max(...[model.finals, ...model.steps.map((s) => s.totals)].flat().map((v) => String(v).length), 2);

    // ---- sizes, from the window: the numbers are laid out at the biggest they are ever drawn
    const room = single ? 1 : 0.8; // the share of the long side the winner's panel ends with, text included
    const span = land ? W * room : W;
    const numPx = Math.min(land ? 0.42 * H : 0.27 * H, (0.82 * span) / (digits * 0.64));
    const wordMax = span * (land ? 0.8 : 0.88);
    el.style.setProperty('--rv-u', `${u}px`);
    el.style.setProperty('--rv-num', `${numPx}px`);
    el.style.setProperty('--rv-word', `${land ? 0.2 * H : 0.24 * W}px`);

    // ---- the panels: a box longer than the screen, slid along it, its leading edge leaning
    const FW = land ? W * 1.3 : W;
    const FH = land ? H : H * 1.3;
    const far = -lean - 12; // clear of the screen, lean included
    const pose = (a: Alliance, edge: number, deg = slant): string =>
      land
        ? `translate(${a === 'red' ? edge - FW : edge}px, 0px) skewX(${-deg}deg) scale(1, 1)`
        : `translate(0px, ${a === 'red' ? edge - FH : edge}px) skewY(${-deg}deg) scale(1, 1)`;
    const off = (a: Alliance): number => (a === 'red' ? far : along - far);
    const full = (a: Alliance): number => (a === 'red' ? along - far : far);
    const open = (a: Alliance): number => along * (a === 'red' ? 0.34 : 0.66);
    const fills = [...el.querySelectorAll<HTMLElement>('.rv-fill')];
    for (const f of fills) {
      f.style.width = `${FW}px`;
      f.style.height = `${FH}px`;
      f.style.transformOrigin = land ? '0 50%' : '50% 0';
      const mat = f.querySelector('canvas');
      if (mat && !low) paintMat(mat, FW, FH);
    }
    const fill = (a: Alliance | 'gold'): HTMLElement | null => $(`.rv-fill.${a}`);
    const edges: Partial<Record<Alliance, number>> = {};

    // ---- the numbers
    const nums = model.columns.map((a, i) => ({ a, el: $(`.rv-num.${a}`)!, total: model.finals[i] }));
    // measured on the widest figure it will show (a forfeit counts down from three digits to 0), so a count
    // never re-centres it
    const boxes = nums.map((n, i) => {
      n.el.textContent = String(Math.max(n.total, ...model.steps.map((s) => s.totals[i])));
      const b = { w: n.el.offsetWidth, h: n.el.offsetHeight };
      n.el.style.width = `${b.w}px`;
      n.el.textContent = '0';
      return b;
    });
    const at = (i: number, s: Spot): string =>
      `translate(${s.x - boxes[i].w / 2}px, ${s.y - boxes[i].h / 2}px) scale(${s.k})`;
    const spots: Spot[] = [];
    const widest = Math.max(...boxes.map((b) => b.w));
    /** the biggest scale that fits a box this wide and this tall */
    const fit = (w: number, h: number): number => Math.min(1, w / widest, h / numPx);

    // ---- the clock: one list of cues, run off the frame; a hidden tab or a stopped one ends it
    let raf = 0;
    let dog = 0;
    let t0 = 0;
    let over = false;
    let sound: RevealBus | null = null;
    const cues: { at: number; run: () => void }[] = [];
    const cue = (ms: number, run: () => void): void => {
      cues.push({ at: ms, run });
      cues.sort((a, b) => a.at - b.at);
    };
    const counts: { el: HTMLElement; from: number; to: number; at: number; ms: number }[] = [];
    let clock = 0;
    const count = (target: HTMLElement, from: number, to: number, ms: number): void => {
      for (let i = counts.length - 1; i >= 0; i--) if (counts[i].el === target) counts.splice(i, 1);
      counts.push({ el: target, from, to, at: clock, ms });
    };
    const move = (target: Element | null, frames: Keyframe[], duration: number, easing = OUT, delay = 0): Animation | undefined =>
      target?.animate(frames, { duration, easing, delay, fill: 'both' });
    const fade = (target: Element | null, from: number, to: number, duration: number, delay = 0): Animation | undefined =>
      move(target, [{ opacity: from }, { opacity: to }], duration, 'ease-out', delay);
    /** arrive: up into place, never past it */
    const rise = (target: Element | null, duration: number, delay = 0, by = 4): Animation | undefined =>
      move(target, [{ opacity: 0, transform: calm ? 'none' : `translateY(${by * u}px)` }, { opacity: 1, transform: 'none' }], duration, OUT, delay);
    const slide = (a: Alliance, to: number, ms: number, easing: string, delay = 0): void => {
      move(fill(a), [{ transform: pose(a, edges[a] ?? off(a)) }, { transform: pose(a, to) }], ms, easing, delay);
      edges[a] = to;
    };
    const send = (i: number, to: Spot, ms: number, easing: string, delay = 0): Animation | undefined => {
      const from = spots[i] ?? to;
      const m = move(nums[i].el, [{ transform: at(i, from) }, { transform: at(i, to) }], ms, easing, delay);
      spots[i] = to;
      return m;
    };

    // ---- the end, whichever way it comes
    let watch: ReturnType<typeof watchSkip> | null = null;
    const travel: (Animation | undefined)[] = [];
    /** the sheet's own card stays unseen while the panels are on their way to it, or it shows twice */
    const showCard = (on: boolean): void => {
      const card = sheetStage.querySelector<HTMLElement>('.resx-board');
      if (card) card.style.opacity = on ? '' : '0';
    };
    const rest = (how: 'landed' | 'skipped'): void => {
      if (over) return;
      over = true;
      cancelAnimationFrame(raf);
      window.clearTimeout(dog);
      watch?.off();
      if (sound) how === 'skipped' ? soundStop(sound) : window.setTimeout(() => sound?.out.disconnect(), 3000);
      // the frame that ends it can be a hair before the travel's own last one
      if (how === 'landed') for (const m of travel) m?.finish();
      showCard(true);
      now.current.onRest();
      // landed, only the panels fade: a number already sits on the sheet's own one until it is gone
      el.classList.add(how === 'landed' ? 'landed' : 'out');
      push?.cancel();
      window.setTimeout(() => now.current.onGone(), 240);
    };

    // ---- THE TRAVEL: every panel and number to its own place on the sheet
    const landAll = (): void => {
      const sheet = sheetStage.querySelector<HTMLElement>('.resx-sheet');
      if (!sheet) return rest('skipped');
      const ms = LAND_MS;
      showCard(false);
      fade(sheetStage.querySelector('.resx-ground'), 0, 1, ms * 0.6);
      fade($('.rv-scrim'), 1, 0, ms * 0.6);
      move(sheet, [{ opacity: 0 }, { opacity: 1 }], ms * 0.6, 'ease-out', ms * 0.4);
      for (const s of ['.rv-verdict', '.rv-table', '.rv-corner', '.rv-paper']) {
        const x = $(s);
        if (x) fade(x, Number(getComputedStyle(x).opacity), 0, 200);
      }
      el.querySelectorAll('.rv-mat').forEach((m) => fade(m, 1, 0, ms * 0.5));
      nums.forEach((n, i) => {
        const half = sheet.querySelector<HTMLElement>(`.resx-half.${n.a}`);
        const big = half?.querySelector<HTMLElement>('.resx-total-num');
        if (!half || !big) return;
        const b = half.getBoundingClientRect();
        const to = land
          ? `translate(${b.left}px, ${b.top + b.height / 2 - H / 2}px) skewX(0deg) scale(${b.width / FW}, ${b.height / FH})`
          : `translate(${b.left + b.width / 2 - W / 2}px, ${b.top}px) skewY(0deg) scale(${b.width / FW}, ${b.height / FH})`;
        travel.push(move(fill(n.a), [{ transform: pose(n.a, edges[n.a] ?? off(n.a)) }, { transform: to }], ms, IO));
        const r = document.createRange();
        r.selectNodeContents(big);
        const t = r.getBoundingClientRect();
        const k = parseFloat(getComputedStyle(big).fontSize) / numPx;
        travel.push(send(i, { x: t.left + t.width / 2, y: t.top + t.height / 2, k }, ms, IO));
      });
      cue(clock + ms, () => rest('landed'));
    };

    // ---- the wordmark: fitted to its width once it has its words
    const word = $('.rv-word');
    const setWord = (text: string): void => {
      if (!word) return;
      word.textContent = text;
      const px = parseFloat(getComputedStyle(word).fontSize);
      word.style.fontSize = `${Math.min(px, (px * wordMax) / Math.max(1, word.offsetWidth))}px`;
    };
    const verdictBox = $('.rv-verdict');
    /** the words go over the number centred at (cx, top..bottom), and the small print under it */
    const placeVerdict = (cx: number, top: number, bottom: number): void => {
      if (!verdictBox) return;
      verdictBox.style.transform = `translateX(${cx - W / 2}px)`;
      verdictBox.style.setProperty('--rv-top', `${top}px`);
      verdictBox.style.setProperty('--rv-bottom', `${bottom}px`);
    };
    /** the server can still be working it out: it comes up when it lands, while there is time to read it */
    const showRating = (until: number): void => {
      const r = now.current.live.rating;
      const box = $('.rv-rating');
      if (!box || single) return;
      if (!r) {
        if (clock < until) cue(clock + 120, () => showRating(until));
        return;
      }
      const up = r.after >= r.before;
      box.hidden = false;
      const n = box.querySelector<HTMLElement>('b')!;
      const d = box.querySelector<HTMLElement>('i')!;
      n.textContent = String(Math.round(r.before));
      d.textContent = `${up ? '▲' : '▼'} ${Math.abs(Math.round(r.after) - Math.round(r.before))}`;
      rise(box, 520);
      cue(clock + 200, () => count(n, Math.round(r.before), Math.round(r.after), 620));
    };
    const hit = (h: RevealHit): void => {
      if (sound) soundHit(sound, h);
    };
    const paper = $('.rv-paper');
    const confetti = (): void => {
      if (paper && !low) fireConfetti(paper, W, H, land ? 110 : 64);
    };
    const sheen = (a: Alliance | 'gold', delay: number): void => {
      if (low) return;
      const s = fill(a)?.querySelector('.rv-sheen');
      const [axis, from, to] = land ? ['X', -0.35 * W, FW] : ['Y', -0.35 * H, FH];
      move(s ?? null, [{ transform: `translate${axis}(${from}px)` }, { transform: `translate${axis}(${to}px)` }], 1500, IO, delay);
    };

    // ================================================================= the two shapes of it
    const cy = land ? 0.62 * H : 0.56 * H; // the number's line once there is a word over it
    const glyph = numPx * 0.82; // the figures themselves, without the line box's air
    // the arena leans in behind it all, slowly: the held frame, so no scene is drawn for it
    const arena = calm || low ? null : document.querySelector('.game-viewport');
    const push = arena?.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.07)' }], { duration: 7000, easing: 'cubic-bezier(0.3, 0, 0.6, 1)', fill: 'both' });

    if (!single && verdictBox) verdictBox.style.visibility = 'hidden';
    const versusVerdict = (instant: boolean): void => {
      const ms = instant ? 0 : PUSH_MS;
      if (verdictBox) verdictBox.style.visibility = '';
      now.current.onVerdict();
      if (winner === 'tie') {
        setWord('TIE');
        if (land) placeVerdict(W / 2, 0.44 * H, 0.84 * H);
        else placeVerdict(W / 2, H / 2 + 0.12 * W, 0.6 * H);
        slide('red', along / 2, ms, IO);
        slide('blue', along / 2, ms, IO);
        nums.forEach((n, i) => {
          const s = n.a === 'red' ? 0.25 : 0.75;
          send(i, land ? { x: W * s, y: 0.64 * H, k: fit(0.34 * W, 0.4 * H) } : { x: W / 2, y: H * (n.a === 'red' ? 0.2 : 0.8), k: fit(0.6 * W, 0.18 * H) }, ms, IO);
        });
      } else {
        const strip = 0.18 * along; // what is left to the other alliance
        const right = lead === 'blue';
        setWord(`${NAME[lead]} WINS`);
        slide(lead, right ? strip : along - strip, ms, IO);
        const cx = land ? (right ? strip + (W - strip) / 2 : (W - strip) / 2) : W / 2;
        const mid = land ? cy : right ? strip + (H - strip) * 0.56 : (H - strip) * 0.56;
        placeVerdict(cx, mid - glyph / 2, mid + glyph / 2);
        nums.forEach((n, i) => {
          if (n.a === lead) return send(i, { x: cx, y: mid, k: 1 }, ms, IO);
          // weight, not alpha, is how the sheet sets a losing score too
          n.el.classList.add('lost');
          const c = strip / 2;
          send(i, land ? { x: right ? c : W - c, y: H / 2, k: fit(strip * 0.6, 0.16 * H) } : { x: W / 2, y: right ? c : H - c, k: fit(0.5 * W, strip * 0.56) }, ms, IO);
        });
        if (!instant) sheen(lead, PUSH_MS * 0.7);
      }
      el.querySelectorAll('.rv-side').forEach((s) => fade(s, 1, 0, instant ? 0 : 220));
      fade($('.rv-table'), 1, 0, instant ? 0 : 300);
      if (!instant) {
        // once the edge is past them
        rise(word, 760, ms * 0.62, 9);
        rise($('.rv-who'), 620, ms * 0.76);
      }
      const won = winner !== 'tie' && (model.own === null || model.own === winner);
      if (won && !instant) cue(clock + ms * 0.55, confetti);
      hit(winner === 'tie' ? 'tie' : won ? 'win' : 'loss');
      const until = clock + times.holdMs - 900;
      // under the number, so once the number is there
      if (instant) showRating(until);
      else cue(clock + ms * 0.85, () => showRating(until));
    };

    const bestVerdict = (instant: boolean): boolean => {
      const { best, gain } = now.current.live;
      if (!best) return false;
      setWord(best === 'wr' ? 'WORLD RECORD' : 'PERSONAL BEST');
      const g = $('.rv-gain');
      if (g) g.textContent = gain ? `+${gain} over your best` : '';
      if (best === 'wr') {
        const f = fill('gold');
        if (f) f.hidden = false;
        move(f, [{ transform: pose(lead, off(lead)) }, { transform: pose(lead, full(lead)) }], instant ? 0 : 760, IO);
        cue(clock + (instant ? 0 : 380), () => el.classList.add('on-gold'));
        if (!instant) sheen('gold', 620);
      }
      const out = instant ? 0 : 180;
      fade($('.rv-final'), 1, 0, out);
      // the gain takes the lines' place: a best is one more fact, not one more row
      if (g?.textContent) fade($('.rv-strip'), 1, 0, out);
      if (!instant) {
        rise(word, 700, best === 'wr' ? 330 : 190, 7);
        rise(g, 560, best === 'wr' ? 560 : 380);
        cue(clock + (best === 'wr' ? 300 : 190), confetti);
      }
      hit(best);
      return true;
    };

    /** everything where the verdict leaves it, with no travel: what reduced motion is shown */
    const still = (): void => {
      nums.forEach((n) => (n.el.textContent = String(n.total)));
      if (single) {
        placeVerdict(W / 2, cy - glyph / 2, cy + glyph / 2);
        slide(lead, full(lead), 0, IO);
        send(0, { x: W / 2, y: cy, k: 1 }, 0, IO);
        now.current.onVerdict();
        bestVerdict(true);
      } else {
        for (const a of model.columns) edges[a] = open(a);
        slide(lead === 'red' ? 'blue' : 'red', open(lead === 'red' ? 'blue' : 'red'), 0, IO);
        versusVerdict(true);
      }
      fade(el, 0, 1, 200);
      cue(single ? CALM_MS.single : CALM_MS.versus, () => rest('skipped'));
    };

    const singleRun = (): void => {
      const a = lead;
      placeVerdict(W / 2, cy - glyph / 2, cy + glyph / 2);
      spots[0] = { x: W / 2, y: cy, k: 1 };
      nums[0].el.style.transform = at(0, spots[0]);
      fade(nums[0].el, 0, 1, 320, 300);
      slide(a, full(a), SWEEP_MS, OUT);
      rise($('.rv-who'), 520, 300);
      rise($('.rv-final'), 520, 240);
      times.steps.forEach((ms, i) =>
        cue(ms, () => {
          rise(el.querySelectorAll('.rv-line')[i] ?? null, 420, 0, 2.4);
          if (sound) soundStep(sound, i);
        }),
      );
      // ONE count across all of it, landing on the strike in the results sound
      cue(380, () => count(nums[0].el, 0, model.finals[0], times.verdict - 330 - 380));
      const decide = (): void => {
        now.current.onVerdict();
        const best = bestVerdict(false);
        if (now.current.live.best === 'wr') {
          // the gold drives on off the far side, and the alliance's own panel is what lands
          cue(clock + 1900, () => {
            const [x, y] = land ? [a === 'red' ? W - far + 2 * lean : far - FW - 2 * lean, 0] : [0, a === 'red' ? H - far + 2 * lean : far - FH - 2 * lean];
            const gone = `translate(${x}px, ${y}px) ${land ? `skewX(${-slant}deg)` : `skewY(${-slant}deg)`} scale(1, 1)`;
            move(fill('gold'), [{ transform: pose(a, full(a)) }, { transform: gone }], GOLD_OFF_MS, IO);
            fade(verdictBox, 1, 0, 180);
            cue(clock + GOLD_OFF_MS / 2, () => el.classList.remove('on-gold'));
          });
          cue(clock + 1900 + GOLD_OFF_MS * 0.8, landAll);
        } else cue(clock + (best ? 1900 : times.holdMs), landAll);
      };
      const ask = (): void => {
        if (now.current.live.bestPending && clock < times.verdict + BEST_WAIT_MS) cue(clock + 80, ask);
        else decide();
      };
      cue(times.verdict, ask);
    };

    const versusRun = (): void => {
      nums.forEach((n, i) => {
        const s: Spot = land
          ? { x: W * (n.a === 'red' ? 0.17 : 0.83), y: 0.54 * H, k: fit(0.23 * W, 0.34 * H) }
          : { x: W / 2, y: H * (n.a === 'red' ? 0.235 : 0.77), k: fit(0.7 * W, 0.155 * H) };
        spots[i] = s;
        n.el.style.transform = at(i, s);
        fade(n.el, 0, 1, 380, SWEEP_MS * 0.55);
        slide(n.a, open(n.a), SWEEP_MS, OUT, i * 70);
        rise($(`.rv-side.${n.a}`), 600, SWEEP_MS * 0.42 + i * 70);
      });
      rise($('.rv-final'), 520, SWEEP_MS * 0.7);
      const lines = [...el.querySelectorAll('.rv-line')];
      times.steps.forEach((ms, i) =>
        cue(ms, () => {
          rise(lines[i] ?? null, 420, 0, 2.4);
          if (i) fade(lines[i - 1], 1, 0.62, 300);
          nums.forEach((n, c) => count(n.el, i ? model.steps[i - 1].totals[c] : 0, model.steps[i].totals[c], times.countMs));
          if (sound) soundStep(sound, i);
        }),
      );
      const s = times.suspense;
      if (s) cue(s.at, () => sound && soundSuspense(sound, s.ms));
      cue(times.verdict, () => {
        nums.forEach((n) => count(n.el, Number(n.el.textContent), n.total, 1));
        versusVerdict(false);
      });
      cue(times.verdict + times.holdMs, landAll);
    };

    const frame = (t: number): void => {
      if (over) return;
      if (!t0) t0 = t;
      clock = t - t0;
      watch?.poll();
      while (!over && cues.length && cues[0].at <= clock) cues.shift()!.run();
      for (let i = counts.length - 1; i >= 0; i--) {
        const c = counts[i];
        const p = Math.min(1, (clock - c.at) / c.ms);
        c.el.textContent = String(Math.round(c.from + (c.to - c.from) * (1 - (1 - p) ** 3)));
        if (p >= 1) counts.splice(i, 1);
      }
      if (!over) raf = requestAnimationFrame(frame);
    };
    const skip = (): void => rest('skipped');
    const onHidden = (): void => {
      if (document.visibilityState === 'hidden') skip();
    };
    // a turned phone: every place here was worked out for the other window
    const onResize = (): void => {
      if (Math.abs(window.innerWidth - W) > 2) skip();
    };

    watch = watchSkip(el, skip);
    document.addEventListener('visibilitychange', onHidden);
    window.addEventListener('resize', onResize);
    sound = now.current.bus();
    if (calm) still();
    else {
      fade($('.rv-scrim'), 0, 1, 520);
      if (single) singleRun();
      else versusRun();
      fade($('.rv-corner'), 0, 1, 400, 700);
    }
    raf = requestAnimationFrame(frame);
    // frames can stop altogether (a headset takes them): the sheet never waits on this longer than it runs
    dog = window.setTimeout(skip, times.verdict + times.holdMs + LAND_MS + BEST_WAIT_MS + 3500);
    if (document.visibilityState === 'hidden') skip();

    return () => {
      over = true;
      cancelAnimationFrame(raf);
      window.clearTimeout(dog);
      watch?.off();
      if (sound) soundStop(sound);
      push?.cancel();
      showCard(true);
      el.getAnimations({ subtree: true }).forEach((x) => x.cancel());
      if (paper) paper.textContent = '';
      document.removeEventListener('visibilitychange', onHidden);
      window.removeEventListener('resize', onResize);
    };
    // one run per mount: what changes underneath it is read through `now`
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // focus sits on Skip, so a switch or a screen reader has something to press
  const skipBtn = useRef<HTMLButtonElement>(null);
  useEffect(() => skipBtn.current?.focus({ preventScroll: true }), []);

  return (
    <div className={`rv${single ? ' single' : ''} lead-${lead}`} ref={root}>
      <div className="rv-scrim" />
      <div className="rv-table" aria-hidden="true">
        {!single && <p className="rv-final">FINAL SCORE</p>}
        {!single &&
          model.steps.map((s) => (
            <div className="rv-line" key={s.label}>
              <b>{s.values[0]}</b>
              <span>{s.label}</span>
              <b>{s.values[1]}</b>
            </div>
          ))}
      </div>
      {model.columns.map((a) => (
        <div className={`rv-fill ${a}`} key={a} aria-hidden="true">
          <canvas className="rv-mat" />
          <i className="rv-sheen" />
        </div>
      ))}
      <div className="rv-fill gold" hidden aria-hidden="true">
        <i className="rv-sheen" />
      </div>
      {!single &&
        model.columns.map((a) => (
          <div className={`rv-side ${a}`} key={a} aria-hidden="true">
            <span className="rv-side-name">{NAME[a]}</span>
            <Seats seats={model.seats[a]} />
          </div>
        ))}
      <div className="rv-paper" aria-hidden="true" />
      <div className="rv-verdict" aria-hidden="true">
        <div className="rv-head">
          <div className="rv-who">
            <Seats seats={winner === 'tie' ? [] : model.seats[lead]} />
          </div>
          {single && <p className="rv-final">FINAL SCORE</p>}
          <p className="rv-word" />
        </div>
        <div className="rv-under">
          <p className="rv-rating" hidden>
            <span>YOUR RATING</span> <b /> <i />
          </p>
          <p className="rv-gain" />
          {single && (
            <div className="rv-strip">
              {model.steps.map((s) => (
                <div className="rv-line" key={s.label}>
                  <span>{s.label}</span>
                  <b>{s.values[0]}</b>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
      {model.columns.map((a) => (
        <b className={`rv-num ${a}`} key={a} aria-hidden="true" />
      ))}
      <div className="rv-corner">
        {timed}
        <button type="button" ref={skipBtn}>
          SKIP
        </button>
      </div>
    </div>
  );
}

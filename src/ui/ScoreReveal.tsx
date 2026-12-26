import { useEffect, useLayoutEffect, useRef } from 'react';
import './reveal.css';
import { getGraphics } from '../games/biobuzz/graphics/settings';
import type { Alliance } from '../types';
import {
  BEST_WAIT_MS,
  CALM_MS,
  LAND_MS,
  PUSH_MS,
  revealLive,
  revealModel,
  revealTimes,
  SWEEP_MS,
  type RevealFacts,
  type RevealSeat,
  STRIKE_MS,
} from './revealPlan';
import { watchSkip } from './revealSkip';
/** the results screen's report forms: opened by few, so they are fetched with this and not with the menu */
export { ReportDialog } from './ReportDialog';
export { ScoreReportDialog } from './ScoreReportDialog';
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
 * the match poll go on. One thing HITS: the panel that carries the result (`DRIVE`: a hair back, across, a hair too far, home), and
 * the number, the light along its edge, the paper and the sound are all that one frame. Nothing else overshoots,
 * and nothing shakes. A nought gets none of it: "MATCH OVER" and the figure, quietly. `revealPlan.ts` says when.
 *
 * LIGHT is static paint in `reveal.css`, so it costs nothing and Low graphics has all of it. What Low goes
 * without is the paper, the sheen and the arena's slow push.
 *
 * The sheet is laid out, final, inert and unseen behind this from its first frame; `onRest` is the instant
 * it goes live, and what is left of this fades off it without taking the pointer.
 */

/** THE HIT: a panel draws back a hair, drives, arrives at speed at `HIT` of its time, and settles back into place */
const HIT = 0.62;
const DRIVE = [
  { offset: 0, p: 0, easing: 'cubic-bezier(0.3, 0, 0.4, 1)' },
  { offset: 0.16, p: -0.018, easing: 'cubic-bezier(0.62, 0, 0.72, 0.8)' },
  { offset: HIT, p: 1.016, easing: 'cubic-bezier(0.3, 0, 0.3, 1)' },
  { offset: 1, p: 1, easing: 'linear' },
] as const;
const mix = (a: number, b: number, p: number): number => a + (b - a) * p;

const OUT = 'cubic-bezier(0.16, 1, 0.3, 1)';
const IO = 'cubic-bezier(0.65, 0, 0.35, 1)';

/** a world record's gold leaving */
const GOLD_OFF_MS = 560;

const NAME: Record<Alliance, string> = { red: 'RED', blue: 'BLUE' };
const reducedMotion = (): boolean => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

interface Props {
  facts: RevealFacts;
  bus: () => RevealBus | null;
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

/** paper from two cannons at the foot of the winner's panel (`x0` to `x1`): real drag and gravity, sampled into
 *  keyframes. It flies BEHIND the words and the number. */
function fireConfetti(host: HTMLElement, x0: number, x1: number, H: number, count: number): void {
  const W = x1 - x0;
  const kinds = ['a', 'b', 'c'] as const;
  for (let i = 0; i < count; i++) {
    const p = document.createElement('i');
    p.className = `rv-bit ${kinds[i % 3]}`;
    host.appendChild(p);
    const left = i % 2 === 0;
    const aim = (left ? 1 : -1) * (0.12 + Math.random() * 0.55);
    const power = H * (1.5 + Math.random() * 1.15);
    let x = left ? x0 + W * 0.02 : x1 + W * 0.02;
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
    p.animate(frames, { duration: life * 1000, delay: Math.random() * 90, fill: 'both' });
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

export function ScoreReveal({ facts, bus, onVerdict, onRest, onGone }: Props) {
  const { returnNote, rematchVote: vote } = facts;
  const model = revealModel(facts);
  const live = revealLive(facts);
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
    const GLYPH = 0.73; // a figure's own height, and its width, against its font size
    const WIDE = 0.605;
    /** a run alone: how far along its panel drives. The arena keeps the rest, with the lines of the score on it. */
    const reach = (land ? 0.7 : 0.62) * along;
    const deep = land ? H : reach; // the height the run's own words and number are set in
    const spare = land ? reach - lean - 0.09 * W : 0.86 * W;
    const nought = single && model.finals[0] === 0;
    const span = land ? W * 0.8 : W; // the winner's panel, text included
    const wordMax = span * (land ? 0.8 : 0.88);
    el.style.setProperty('--rv-u', `${u}px`);
    el.style.setProperty('--rv-word', `${land ? 0.2 * H : 0.24 * W}px`);
    const small = 3.4 * u * 1.3 + 4.6 * u; // the names and the air round them
    let numPx = Math.min(land ? 0.5 * H : 0.28 * H, (0.84 * span) / (digits * (WIDE + 0.02)));
    let headPx = 0;
    if (single) {
      // ONE BLOCK: FINAL SCORE set to the width of the number under it, the two as large as the panel takes
      const head = $('.rv-head > .rv-final')!;
      head.style.fontSize = '100px';
      const em = head.offsetWidth / 100;
      const n = Math.max(1, digits - (model.finals[0] < 10 ? 1 : 0));
      numPx = Math.min(spare / (n * WIDE), 0.92 * deep);
      headPx = Math.min((numPx * n * WIDE) / em, 0.17 * deep);
      const fits = Math.min(1, (0.88 * deep - small) / (headPx * 1.05 + numPx * GLYPH));
      numPx *= fits;
      headPx = Math.max(headPx * fits, 3.6 * u);
      head.style.fontSize = `${headPx}px`;
      el.style.setProperty('--rv-headline', `${headPx * 1.05}px`);
    }
    el.style.setProperty('--rv-num', `${numPx}px`);

    // ---- the lines of the score: as large as the room between, or beside, the panels lets them be
    const table = $('.rv-table');
    if (table) {
      const labels = Math.max(8, ...model.steps.map((s) => s.label.length));
      const [lab, val, cols] = single ? [2.9, 8.4, 1] : [land ? 2.3 : 2.9, 7, 2];
      const pad = land ? 2.4 * u : 0.07 * W;
      const from = lead === 'red' ? reach + lean + pad : pad;
      const wide = single ? (land ? W - reach - lean - 2 * pad : W - 2 * pad) : land ? 0.32 * W - 2 * lean * 0.55 : W - 2 * pad;
      const corner = 60; // what Skip stands on
      const under = !land && lead === 'blue' ? corner : 0;
      const tall = single ? (land ? Math.min(0.8 * H, H - 2 * corner) : H - reach - lean - under - 4 * u) : land ? 0.76 * H : 0.27 * H;
      const need = labels * 0.74 * lab + cols * digits * 0.64 * val + 2 * cols;
      const t = Math.min(u * 1.15, wide / need, tall / (Math.max(3, model.steps.length + (single ? 0 : 0.6)) * val * 1.32));
      el.style.setProperty('--rv-t', `${t}px`);
      const box = single
        ? land
          ? { left: from, top: 0, width: wide, height: H }
          : { left: pad, top: lead === 'red' ? reach + lean : under, width: wide, height: H - reach - lean - under }
        : { left: (W - wide) / 2, top: 0, width: wide, height: H };
      for (const [k, v] of Object.entries(box)) table.style.setProperty(k, `${v}px`);
    }

    // ---- the panels: a box longer than the screen, slid along it, its leading edge leaning
    const FW = land ? W * 1.3 : W;
    const FH = land ? H : H * 1.3;
    const far = -lean - 10 * u; // clear of the screen, lean and shadow included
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
    }
    const fill = (a: Alliance | 'gold'): HTMLElement | null => $(`.rv-fill.${a}`);
    const edges: Partial<Record<Alliance, number>> = {};

    // ---- the numbers
    /** a figure and the solid shade it stands on (`.rv-num::before`) */
    const put = (e: HTMLElement, v: number): void => {
      e.textContent = e.dataset.v = String(v);
    };
    const nums = model.columns.map((a, i) => ({ a, el: $(`.rv-num.${a}`)!, total: model.finals[i] }));
    // measured on the widest figure it will show (a forfeit counts down from three digits to 0), so a count
    // never re-centres it
    const boxes = nums.map((n, i) => {
      put(n.el, Math.max(n.total, ...model.steps.map((s) => s.totals[i])));
      const b = { w: n.el.offsetWidth, h: n.el.offsetHeight };
      n.el.style.width = `${b.w}px`;
      put(n.el, 0);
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
    const counts: { el: HTMLElement; from: number; to: number; at: number; ms: number; pow: number }[] = [];
    let clock = 0;
    const count = (target: HTMLElement, from: number, to: number, ms: number, pow = 3): void => {
      for (let i = counts.length - 1; i >= 0; i--) if (counts[i].el === target) counts.splice(i, 1);
      counts.push({ el: target, from, to, at: clock, ms, pow });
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

    /** the same journeys, driven: `HIT` of the way through `ms` is the frame they arrive on */
    const driveFill = (a: Alliance, to: number, ms: number, target = fill(a)): void => {
      const from = target === fill(a) ? (edges[a] ?? off(a)) : off(a);
      move(target, DRIVE.map((k) => ({ offset: k.offset, easing: k.easing, transform: pose(a, mix(from, to, k.p)) })), ms, 'linear');
      if (target === fill(a)) edges[a] = to;
    };
    const driveNum = (i: number, to: Spot, ms: number, punch = 1): void => {
      const from = spots[i] ?? to;
      const frames = DRIVE.map((k) => {
        const p = k.offset === HIT ? 1 : k.p;
        const grow = k.offset === HIT ? punch : 1;
        return { offset: k.offset, easing: k.easing, transform: at(i, { x: mix(from.x, to.x, p), y: mix(from.y, to.y, p), k: mix(from.k, to.k, p) * grow }) };
      });
      move(nums[i].el, frames, ms, 'linear');
      spots[i] = to;
    };
    /** the light of a hit, on the panel that made it: its edge flares, and the face takes one soft wash */
    const flare = (a: Alliance | 'gold', wash = 0.8): void => {
      const f = fill(a);
      move(f?.querySelector('.rv-lip') ?? null, [{ opacity: 1 }, { opacity: 0.3 }], 900, OUT);
      move(f?.querySelector('.rv-wash') ?? null, [{ opacity: wash }, { opacity: 0 }], 760, 'ease-out');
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
      const halves = [...sheet.querySelectorAll('.resx-half')].map((h) => h.getBoundingClientRect());
      const soft = (p: number): number => (p <= 0 ? 0 : p >= 1 ? 1 : p < 0.5 ? 4 * p ** 3 : 1 - (2 - 2 * p) ** 3 / 2);
      const block = { l: halves[0].left, t: halves[0].top, w: halves[halves.length - 1].right - halves[0].left, h: halves[0].height };
      showCard(false);
      fade(sheetStage.querySelector('.resx-ground'), 0, 1, ms * 0.6);
      fade($('.rv-scrim'), 1, 0, ms * 0.6);
      move(sheet, [{ opacity: 0 }, { opacity: 1 }], ms * 0.6, 'ease-out', ms * 0.4);
      for (const s of ['.rv-verdict', '.rv-table', '.rv-corner', '.rv-paper']) {
        const x = $(s);
        if (x) fade(x, Number(getComputedStyle(x).opacity), 0, 200);
      }
      // the lit panels turn into the sheet's own flat ones on the way
      el.classList.add('flat');
      el.querySelectorAll('.rv-solid').forEach((m) => fade(m, 0, 1, ms * 0.45));
      el.querySelectorAll('.rv-cast').forEach((m) => fade(m, 1, 0, ms * 0.45));
      nums.forEach((n, i) => {
        const half = sheet.querySelector<HTMLElement>(`.resx-half.${n.a}`);
        const big = half?.querySelector<HTMLElement>('.resx-total-num');
        if (!half || !big) return;
        const b = half.getBoundingClientRect();
        const rg = document.createRange();
        rg.selectNodeContents(big);
        const t = rg.getBoundingClientRect();
        const spot = { x: t.left + t.width / 2, y: t.top + t.height / 2, k: parseFloat(getComputedStyle(big).fontSize) / numPx };
        if (land) {
          const to = `translate(${b.left}px, ${b.top + b.height / 2 - H / 2}px) skewX(0deg) scale(${b.width / FW}, ${b.height / FH})`;
          travel.push(move(fill(n.a), [{ transform: pose(n.a, edges[n.a] ?? off(n.a)) }, { transform: to }], ms, IO));
          travel.push(send(i, spot, ms, IO));
          return;
        }
        // PORTRAIT: one over the other becomes side by side as ONE BLOCK. The two share the block's sides while
        // it shrinks from the screen to the card, and only the winner's edges move inside it: its side edge
        // comes in to the middle, uncovering the other panel's column, and its top (or bottom) edge goes out.
        const top = n.a === lead;
        const cut = top ? (lead === 'blue' ? 1 : -1) : 0; // which side the winner's panel gives up
        const gives = single ? 0 : 0.5;
        const band = single ? 0 : (lead === 'blue' ? (edges.blue ?? 0) : H - (edges.red ?? H)) / H;
        const s0 = spots[i];
        const panel: Keyframe[] = [];
        const figure: Keyframe[] = [];
        for (let j = 0; j <= 30; j++) {
          const t = j / 30;
          const all = soft(t);
          const side = soft(t / 0.6);
          const up = soft((t - 0.12) / 0.6);
          // the block, from the screen to the two halves of the card together
          const box = { l: mix(0, block.l, all), t: mix(0, block.t, all), w: mix(W, block.w, all), h: mix(H, block.h, all) };
          let { l, t: y, w, h } = box;
          if (top) {
            w *= 1 - gives * side;
            if (cut > 0) l = box.l + box.w - w;
            const slack = (1 - side) * lean * 2; // its trailing edge leans too: kept off the screen until it is straight
            h = box.h * (1 - band * (1 - up)) + slack;
            y = cut > 0 ? box.t + box.h - h + slack : box.t - slack;
          } else {
            // under the winner's panel, all of the block, until nobody can see it stop being
            w *= 1 - gives * soft((t - 0.62) / 0.3);
            if (lead === 'red') l = box.l + box.w - w;
          }
          panel.push({
            transform:
              `translate(${l + w / 2 - W / 2}px, ${y}px) skewY(${top ? -slant * (1 - side) : 0}deg) scale(${w / FW}, ${h / FH})`,
          });
          figure.push({ transform: at(i, { x: mix(s0.x, spot.x, single ? all : side), y: mix(s0.y, spot.y, all), k: mix(s0.k, spot.k, single ? all : side) }) });
        }
        travel.push(move(fill(n.a), panel, ms, 'linear'), move(nums[i].el, figure, ms, 'linear'));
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
    const confetti = (x0 = 0, x1 = W): void => {
      if (paper && !low) fireConfetti(paper, x0, x1, H, land ? 120 : 64);
    };
    const sheen = (a: Alliance | 'gold', delay: number): void => {
      if (low) return;
      const s = fill(a)?.querySelector('.rv-sheen');
      // over the part of the panel that is on the screen, from its trailing side to its lit edge or back
      const back = lead === 'red' ? (land ? FW - W : FH - H) : 0;
      const [axis, from, to] = land ? ['X', back - 0.35 * W, back + W] : ['Y', back - 0.35 * H, back + H];
      move(s ?? null, [{ transform: `translate${axis}(${from}px)` }, { transform: `translate${axis}(${to}px)` }], 1300, IO, delay);
    };

    // ================================================================= the two shapes of it
    const cy = land ? 0.65 * H : 0.56 * H; // the number's line once there is a word over it
    const glyph = numPx * GLYPH;
    // the arena leans in behind it all, slowly: the held frame, so no scene is drawn for it
    const arena = calm || low ? null : document.querySelector('.game-viewport');
    const push = arena?.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.07)' }], { duration: single ? 4600 : 7000, easing: 'cubic-bezier(0.3, 0, 0.6, 1)', fill: 'both' });

    // a flat field on the light page is mostly page: it takes the deeper scrim (a second canvas is a 3D scene)
    const pale = document.documentElement.dataset.theme !== 'dark' && document.querySelectorAll('.game-viewport > canvas').length < 2;
    el.classList.toggle('pale', pale);

    if (!single && verdictBox) verdictBox.style.visibility = 'hidden';
    const versusVerdict = (instant: boolean): void => {
      const ms = instant ? 0 : PUSH_MS;
      const hitAt = clock + ms * HIT;
      if (verdictBox) verdictBox.style.visibility = '';
      now.current.onVerdict();
      if (winner === 'tie') {
        setWord('TIE');
        if (land) placeVerdict(W / 2, 0.44 * H, 0.84 * H);
        else placeVerdict(W / 2, H / 2 + 0.12 * W, 0.6 * H);
        driveFill('red', along / 2, ms);
        driveFill('blue', along / 2, ms);
        nums.forEach((n, i) => {
          const s = n.a === 'red' ? 0.25 : 0.75;
          driveNum(i, land ? { x: W * s, y: 0.64 * H, k: fit(0.35 * W, 0.5 * H) } : { x: W / 2, y: H * (n.a === 'red' ? 0.2 : 0.8), k: fit(0.7 * W, 0.2 * H) }, ms, 1.03);
        });
      } else {
        const strip = 0.18 * along; // what is left to the other alliance
        const right = lead === 'blue';
        setWord(`${NAME[lead]} WINS`);
        driveFill(lead, right ? strip : along - strip, ms);
        const cx = land ? (right ? strip + (W - strip) / 2 : (W - strip) / 2) : W / 2;
        const mid = land ? cy : right ? strip + (H - strip) * 0.56 : (H - strip) * 0.56;
        placeVerdict(cx, mid - glyph / 2, mid + glyph / 2);
        nums.forEach((n, i) => {
          if (n.a === lead) return driveNum(i, { x: cx, y: mid, k: 1 }, ms, 1.035);
          // weight, not alpha, is how the sheet sets a losing score too
          n.el.classList.add('lost');
          const c = strip / 2;
          driveNum(i, land ? { x: right ? c : W - c, y: H / 2, k: fit(strip * 0.6, 0.16 * H) } : { x: W / 2, y: right ? c : H - c, k: fit(0.5 * W, strip * 0.56) }, ms);
        });
        if (!instant) sheen(lead, ms * HIT + 120);
      }
      el.querySelectorAll('.rv-side').forEach((s) => fade(s, 1, 0, instant ? 0 : 220));
      fade($('.rv-table'), 1, 0, instant ? 0 : 160);
      if (!instant) {
        // once the edge is past them
        rise(word, 560, ms * HIT - 30, 6);
        rise($('.rv-who'), 560, ms * HIT + 90);
      }
      const won = winner !== 'tie' && (model.own === null || model.own === winner);
      // the frame the panel lands on: the light, the paper and the sound are all this one
      cue(hitAt, () => {
        // the other panel is drawn in under the edge that covered it: seen through the winner's colour it was a seam
        const other: Alliance = lead === 'red' ? 'blue' : 'red';
        if (winner !== 'tie') slide(other, (edges[lead] ?? 0) + (lead === 'blue' ? 0.02 : -0.02) * along, 0, IO);
        hit(winner === 'tie' ? 'tie' : won ? 'win' : 'loss');
        if (instant) return;
        for (const a of winner === 'tie' ? model.columns : [lead]) flare(a, won ? 0.9 : 0.4);
        if (won) confetti(land && lead === 'blue' ? 0.18 * W : 0, land && lead === 'red' ? 0.82 * W : W);
      });
      const until = clock + times.holdMs - 900;
      // under the number, so once the number is there
      if (instant) showRating(until);
      else cue(clock + ms * 0.85, () => showRating(until));
    };

    const bestVerdict = (instant: boolean): boolean => {
      const { best, gain } = now.current.live;
      if (!best) return false;
      const g = $('.rv-gain');
      if (g) g.textContent = gain ? `+${gain} over your best` : '';
      const ms = instant ? 0 : 720;
      const gold = best === 'wr';
      // the run's own block, cleared for a bigger one: the panel takes the whole screen, the number its middle
      const out = instant ? 0 : 150;
      for (const x of ['.rv-final', '.rv-who', '.rv-table']) fade($(x), 1, 0, out);
      const k = Math.min(1, ((land ? 0.62 : 0.3) * H) / numPx, (0.8 * W) / boxes[0].w);
      cue(clock + out, () => {
        setWord(gold ? 'WORLD RECORD' : 'PERSONAL BEST');
        placeVerdict(W / 2, cy - (glyph * k) / 2, cy + (glyph * k) / 2);
      });
      driveNum(0, { x: W / 2, y: cy, k }, ms, 1.035);
      if (gold) {
        const f = fill('gold');
        if (f) f.hidden = false;
        driveFill(lead, full(lead), ms, f);
        cue(clock + ms * 0.44, () => el.classList.add('on-gold'));
        cue(clock + ms, () => slide(lead, full(lead), 0, IO)); // under it, for the way back
      } else driveFill(lead, full(lead), ms);
      cue(clock + ms * HIT, () => {
        hit(best);
        if (instant) return;
        flare(gold ? 'gold' : lead, 0.9);
        confetti();
      });
      if (!instant) {
        sheen(gold ? 'gold' : lead, ms * HIT + 120);
        rise(word, 560, ms * HIT - 30, 6);
        rise($('.rv-who'), 520, ms * HIT + 90);
        rise(g, 520, ms * HIT + 170);
      } else fade($('.rv-who'), 0, 1, 0);
      return true;
    };

    /** the run's own block: names, FINAL SCORE and the number, together in the middle of its panel */
    const soloSpot = ((): Spot => {
      const k = nought ? 0.62 : 1; // no figure to make a show of
      const tall = small + headPx * 1.05 + numPx * GLYPH * k;
      const mid = land ? H / 2 : lead === 'red' ? (reach - lean) / 2 : H - (reach - lean) / 2;
      return { x: land ? (lead === 'red' ? (reach - lean * 0.4) / 2 : W - (reach - lean * 0.4) / 2) : W / 2, y: mid + tall / 2 - (numPx * GLYPH * k) / 2, k };
    })();
    const soloEdge = (part: number): number => (lead === 'red' ? reach * part : along - reach * part);
    const soloPlace = (): void => placeVerdict(soloSpot.x, soloSpot.y - (glyph * soloSpot.k) / 2, soloSpot.y + (glyph * soloSpot.k) / 2);

    /** everything where the verdict leaves it, with no travel: what reduced motion is shown */
    const still = (): void => {
      nums.forEach((n) => put(n.el, n.total));
      if (single) {
        soloPlace();
        slide(lead, soloEdge(1), 0, IO);
        send(0, soloSpot, 0, IO);
        el.querySelectorAll('.rv-line').forEach((l) => fade(l, 0, 1, 0));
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
      soloPlace();
      const DRIVE_MS = 460;
      const start = STRIKE_MS - DRIVE_MS * HIT;
      // THE BUILD: the panel comes most of the way and keeps coming, slowly, while the number runs and the lines land
      const wait: Spot = { ...soloSpot, x: soloSpot.x + ((lead === 'red' ? -1 : 1) * (land && !nought ? reach * 0.06 : 0)), k: soloSpot.k * (nought ? 0.94 : 0.82) };
      spots[0] = wait;
      nums[0].el.style.transform = at(0, wait);
      fade(nums[0].el, 0, 1, 260, 320);
      slide(lead, soloEdge(0.95), 700, OUT);
      cue(700, () => {
        slide(lead, soloEdge(0.965), start - 700, 'linear');
        send(0, { ...wait, k: soloSpot.k * (nought ? 0.97 : 0.88) }, start - 700, 'linear');
      });
      rise($('.rv-who'), 480, 330);
      rise($('.rv-final'), 480, 260);
      times.steps.forEach((ms, i) =>
        cue(ms, () => {
          rise(el.querySelectorAll('.rv-line')[i] ?? null, 420, 0, 2.4);
          if (sound) soundStep(sound, i);
        }),
      );
      cue(360, () => count(nums[0].el, 0, model.finals[0], STRIKE_MS - 380, 1.7));
      // THE HIT, on the strike in the results sound: the last figure, the panel and the light on one frame
      cue(start, () => {
        driveFill(lead, soloEdge(1), DRIVE_MS);
        driveNum(0, soloSpot, DRIVE_MS, nought ? 1 : 1.04);
      });
      cue(STRIKE_MS, () => {
        put(nums[0].el, model.finals[0]);
        if (nought) return;
        flare(lead);
        sheen(lead, 60);
        hit('solo');
      });
      const decide = (): void => {
        now.current.onVerdict();
        const best = bestVerdict(false);
        if (now.current.live.best === 'wr') {
          // the gold drives on off the far side, and the alliance's own panel is what lands
          cue(clock + 1900, () => {
            const [x, y] = land ? [lead === 'red' ? W - far + 2 * lean : far - FW - 2 * lean, 0] : [0, lead === 'red' ? H - far + 2 * lean : far - FH - 2 * lean];
            const gone = `translate(${x}px, ${y}px) ${land ? `skewX(${-slant}deg)` : `skewY(${-slant}deg)`} scale(1, 1)`;
            move(fill('gold'), [{ transform: pose(lead, full(lead)) }, { transform: gone }], GOLD_OFF_MS, IO);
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
          ? { x: W * (n.a === 'red' ? 0.17 : 0.83), y: 0.54 * H, k: fit(0.24 * W, 0.4 * H) }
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
          if (i) fade(lines[i - 1], 1, 0.7, 300);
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
        put(c.el, Math.round(c.from + (c.to - c.from) * (1 - (1 - p) ** c.pow)));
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
        {model.steps.map((s) => (
          <div className="rv-line" key={s.label}>
            {!single && <b>{s.values[0]}</b>}
            <span>{s.label}</span>
            <b>{s.values[single ? 0 : 1]}</b>
          </div>
        ))}
      </div>
      {([...model.columns, 'gold'] as const).map((a) => (
        <div className={`rv-fill ${a}`} key={a} hidden={a === 'gold'} aria-hidden="true">
          <i className="rv-cast" />
          <div className="rv-face">
            <i className="rv-tone" />
            <i className="rv-wash" />
            <i className="rv-sheen" />
            <i className="rv-lip" />
            <i className="rv-solid" />
          </div>
        </div>
      ))}
      <div className="rv-paper" aria-hidden="true" />
      {!single &&
        model.columns.map((a) => (
          <div className={`rv-side ${a}`} key={a} aria-hidden="true">
            <span className="rv-side-name">{NAME[a]}</span>
            <Seats seats={model.seats[a]} />
          </div>
        ))}
      <div className="rv-verdict" aria-hidden="true">
        <div className="rv-head">
          <div className="rv-who">
            <Seats seats={winner === 'tie' ? [] : model.seats[lead]} />
          </div>
          {single && <p className="rv-final">{model.finals[0] ? 'FINAL SCORE' : 'MATCH OVER'}</p>}
          <p className="rv-word" />
        </div>
        <div className="rv-under">
          <p className="rv-rating" hidden>
            <span>YOUR RATING</span> <b /> <i />
          </p>
          <p className="rv-gain" />
        </div>
      </div>
      {model.columns.map((a) => (
        <b className={`rv-num ${a}`} key={a} aria-hidden="true" />
      ))}
      <div className="rv-corner">
        {/* what must not be hidden while this is up: the room going back by itself, a rematch vote */}
        {returnNote && <span>{returnNote}</span>}
        {vote && vote.votes > 0 && (
          <span>
            REMATCH {vote.votes}/{vote.need}
          </span>
        )}
        <button type="button" ref={skipBtn}>
          SKIP
        </button>
      </div>
    </div>
  );
}

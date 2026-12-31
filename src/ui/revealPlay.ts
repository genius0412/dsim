import type { Alliance } from '../types';
import { BAR_MS, BEST_WAIT_MS, DROP_MS, PUSH_MS, revealTimes, SKIP_MS, STRIKE_MS, SWEEP_MS } from './revealPlan';
import { watchSkip } from './revealSkip';
import { soundCard, soundDone, soundHit, soundStep, soundStop, soundSuspense, type RevealBus } from './revealSound';

/**
 * THE FINAL SCORE, PLAYED IN (owner, 2026-12-26: "Final score showing is not grand at all. It needs to be
 * grand."). `Results.tsx` has rendered the screen as it rests; this brings its own elements to it.
 *
 * The panels sweep in from their own sides and stop, in shade. The sections of the score come up between
 * them while the totals count. Then the verdict: the winner's light goes on, and in that same frame its
 * panel drives across and shoves the whole board, table and other panel with it, over to where it all
 * rests. The actions come up from the foot. A run alone is one panel, and its light is the last figure landing.
 *
 * ⚠️ NOTHING OVERSHOOTS, SPRINGS, POPS OR DRAWS BACK (owner: "the little bounce animation is very ai-like and
 * sloppy"). Everything arrives on one curve that starts at speed and slows to a stop (`OUT`), and what
 * makes it hit is that the light, the sound and the first frame of the push are one frame.
 *
 * A REFEREE'S CARD is shown between the count and the verdict, on the panel of the alliance that got it, as at an
 * event: the count is what was earned, the card goes up, a red one's total drops to 0, and then the winner is
 * called. Nothing before the card's own beat says there is one.
 *
 * MOTION: transform and opacity only, every one a Web Animation, so the compositor owns it while React and
 * the match poll go on. Where things start is MEASURED: the stylesheet has the count's own layout
 * (`[data-at='count']`), so this reads both and plays the difference. Each animation ends on `none`.
 */

const OUT = 'cubic-bezier(0.16, 1, 0.3, 1)';
const SETTLE = 'cubic-bezier(0.23, 1, 0.32, 1)';

export interface RevealHandle {
  skip: () => void;
  off: () => void;
}

interface Play {
  /** the running totals after each section, a column each, up to what was EARNED: a red card takes it away after */
  totals: readonly (readonly number[])[];
  finals: readonly number[];
  /** null on a run with no opponent */
  winner: Alliance | 'tie' | null;
  /** whose panel takes the light */
  lead: Alliance;
  /** the viewer's own win (or a watcher's); null for a tie */
  won: boolean | null;
  brisk: boolean;
  /** the colours of the cards on the screen */
  cards: readonly ('yellow' | 'red')[];
  /** what can land while it is running, read when it is needed */
  run: () => { pending: boolean; best: 'wr' | 'pb' | null };
  bus: RevealBus | null;
  /** the result is on the screen */
  onVerdict: () => void;
  /** the actions are live from here */
  onRest: () => void;
}

/** the slant, as the stylesheet has it */
const LEAN = Math.tan((7 * Math.PI) / 180);

interface Spot {
  x: number;
  y: number;
  size: number;
}

export function playReveal(root: HTMLElement, p: Play): RevealHandle {
  const single = p.winner === null;
  const earned = p.totals[p.totals.length - 1] ?? p.finals;
  const nought = single && earned[0] === 0;
  const W = root.clientWidth;
  const H = root.clientHeight;
  const land = W > H;
  const $ = (s: string): HTMLElement | null => root.querySelector<HTMLElement>(s);
  const all = (s: string): HTMLElement[] => [...root.querySelectorAll<HTMLElement>(s)];
  const times = revealTimes({ groups: p.totals.length, finals: earned, winner: p.winner, cards: p.cards, brisk: p.brisk });

  // ---- both layouts, read off the stylesheet
  const halves = all('.rv-half').map((el) => ({
    el,
    // the panel that comes from the left, or from the top of a screen held upright
    first: el.classList.contains('red') || (single && !land),
    panel: el.querySelector<HTMLElement>('.rv-panel')!,
    side: el.querySelector<HTMLElement>('.rv-side')!,
    parts: [...el.querySelectorAll<HTMLElement>(':scope > .rv-side [data-f]')],
    num: el.querySelector<HTMLElement>('.rv-num strong')!,
  }));
  const col = $('.rv-col');
  // the type leans with the panels, so the way across is measured along the slant (`x + y tan 7`)
  const spot = (e: Element): Spot => {
    const b = e.getBoundingClientRect();
    return { x: b.left + (land ? LEAN * b.bottom : 0), y: b.top, size: parseFloat(getComputedStyle(e).fontSize) };
  };
  const read = () => ({
    col: col ? spot(col) : null,
    // the panel's own edge: the far side of it is off the screen either way
    edges: halves.map((h) => {
      const b = h.panel.getBoundingClientRect();
      return land ? (h.first ? b.right : b.left) : h.first ? b.bottom : b.top;
    }),
    parts: halves.map((h) => h.parts.map(spot)),
  });
  const rest = read();
  root.dataset.at = 'count';
  // a run has one layout, except for where a card is held up
  const count = single && !p.cards.length ? rest : read();
  root.dataset.at = 'rest';

  // ---- every animation, so a skip can take each from where it is
  const made: Animation[] = [];
  const move = (el: Element | null | undefined, frames: Keyframe[], duration: number, delay = 0, easing = OUT): void => {
    if (el) made.push(el.animate(frames, { duration, delay, easing, fill: 'both' }));
  };
  /** arrive: up into place, never past it */
  const rise = (el: Element | null | undefined, at: number, by: number, ms = 460): void =>
    move(el, [{ opacity: 0, transform: `translateY(${by}px)` }, { opacity: 1, transform: 'none' }], ms, at, SETTLE);
  const slide = (d: number): string => (land ? `translateX(${d}px)` : `translateY(${d}px)`);
  /** two journeys on one element, with a wait between them: [from, where it waits, where it rests] */
  const twice = (el: Element, from: string, wait: string, at: number): void => {
    const total = at + PUSH_MS;
    move(
      el,
      [
        { transform: from, easing: OUT, offset: 0 },
        { transform: wait, easing: 'linear', offset: SWEEP_MS / total },
        { transform: wait, easing: OUT, offset: at / total },
        { transform: 'none', offset: 1 },
      ],
      total,
      0,
      'linear',
    );
  };

  // ---- the clock: one list of cues, run off the frame
  let raf = 0;
  let t0 = 0;
  let clock = 0;
  let over = false;
  const cues: { at: number; run: () => void }[] = [];
  const cue = (at: number, run: () => void): void => {
    cues.push({ at, run });
    cues.sort((a, b) => a.at - b.at);
  };
  // the figures: written into React's own text node, whose resting value is the total
  const texts = halves.map((h) => h.num.firstChild as Text);
  const put = (i: number, v: number): void => {
    const s = String(v);
    if (texts[i].nodeValue !== s) texts[i].nodeValue = s;
  };
  const value = p.finals.map(() => 0);
  const counts: { i: number; from: number; to: number; at: number; ms: number; pow: number }[] = [];
  const run = (i: number, to: number, ms: number, pow = 3): void => {
    for (let k = counts.length - 1; k >= 0; k--) if (counts[k].i === i) counts.splice(k, 1);
    counts.push({ i, from: value[i], to, at: clock, ms, pow });
  };

  const rest_ = (how: 'played' | 'skipped'): void => {
    if (over) return;
    over = true;
    cancelAnimationFrame(raf);
    window.clearTimeout(dog);
    watch.off();
    document.removeEventListener('visibilitychange', onHidden);
    window.removeEventListener('resize', skip);
    p.finals.forEach((v, i) => put(i, v));
    if (how === 'skipped') {
      if (p.bus) soundStop(p.bus);
      // from where each thing is to where it rests, quickly and at once
      const at = made.map((m) => {
        const el = (m.effect as KeyframeEffect).target as HTMLElement;
        const s = getComputedStyle(el);
        return { el, frame: { transform: s.transform, opacity: s.opacity } };
      });
      made.forEach((m) => m.cancel());
      made.length = 0;
      for (const { el, frame } of at) made.push(el.animate([frame, {}], { duration: SKIP_MS, easing: 'ease-out' }));
    } else if (p.bus) {
      soundDone(p.bus, 3000);
    }
    p.onRest();
  };
  const skip = (): void => rest_('skipped');
  const onHidden = (): void => {
    if (document.visibilityState === 'hidden') skip();
  };

  // ================================================================= what is played
  move($('.rv-scrim'), [{ opacity: 0 }, { opacity: 1 }], 520, 0, 'ease-out');
  move($('.rv-corner'), [{ opacity: 0 }, { opacity: 1 }], 400, 700, 'ease-out');
  const groups = all('.rv-group');
  times.steps.forEach((at, i) => rise(groups[i], at, 0.018 * Math.min(W, H)));
  for (const e of all('.rv-mode, .rv-tie')) if (single || !e.matches('.rv-tie')) move(e, [{ opacity: 0 }, { opacity: 1 }], 400, SWEEP_MS * 0.55, 'ease-out');

  /** the way in, from off the screen, panel and all that is printed on it as one thing */
  const away = halves.map((h, i) => {
    const lean = (land ? H : W) * 0.09;
    const edge = count.edges[i];
    return h.first ? -(edge + lean) : (land ? W : H) - edge + lean;
  });
  /** no fill before its time: a wait at full strength is a pale panel */
  const flash = (h: HTMLElement | undefined, strength: number, at: number): void => {
    const el = h?.querySelector('.rv-flash');
    if (el) made.push(el.animate([{ opacity: strength }, { opacity: 0 }], { duration: 650, delay: at, easing: 'cubic-bezier(0.2, 0.6, 0.3, 1)' }));
  };
  const leadHalf = halves.find((h) => h.el.classList.contains(p.lead))?.el;
  /** the light on a panel, from the shade the count has it in to its own */
  const light = (el: HTMLElement, at: number, ms: number): void => {
    const shade = el.querySelector('.rv-shade');
    if (shade) move(shade, [{ opacity: 0.44 }, { opacity: getComputedStyle(shade).opacity }], ms, at, 'ease-out');
  };
  /** the parts on a panel, from where the count has them to where they rest */
  const settle = (h: (typeof halves)[number], i: number, at: number): void =>
    h.parts.forEach((e, k) => {
      const [a, b] = [count.parts[i][k], rest.parts[i][k]];
      const from = `translate(${a.x - b.x}px, ${a.y - b.y}px) scale(${a.size / b.size})`;
      move(e, [{ transform: from }, { transform: 'none' }], PUSH_MS, at);
      // its words are not read through the number on the way past it
      if (e.matches('.rv-card-text')) move(e, [{ opacity: 1 }, { opacity: 0, offset: 0.08 }, { opacity: 0, offset: 0.5 }, { opacity: 1 }], PUSH_MS, at, 'linear');
    });
  // the cards, up from behind the number; a red one's line and its drop come under it
  for (const colour of ['yellow', 'red'] as const) {
    const at = times[colour];
    if (at === null) continue;
    for (const e of all(`.rv-card.${colour}`)) move(e, [{ opacity: 0, transform: `translateY(${0.16 * H}px)` }, { opacity: 1, transform: 'none' }], 620, at);
    cue(at, () => p.bus && soundCard(p.bus, colour));
  }
  if (times.drop !== null) {
    rise(groups[p.totals.length], times.drop, 0.018 * Math.min(W, H));
    cue(times.drop, () => {
      p.finals.forEach((v, i) => v !== earned[i] && run(i, v, DROP_MS));
      if (p.bus) soundStep(p.bus, 0);
      const shade = single && !nought && halves[0].el.querySelector('.rv-shade');
      if (shade) move(shade, [{ opacity: 0 }, { opacity: 0.44 }], DROP_MS, 0, 'ease-out');
    });
  }
  /** the actions, up from the foot, and the screen is the player's */
  const finish = (at: number): void => {
    cue(at, () => {
      move($('.rv-bar'), [{ transform: 'translateY(100%)' }, { transform: 'none' }], BAR_MS, 0, SETTLE);
      rest_('played');
    });
  };
  if (single) {
    const h = halves[0];
    for (const e of [h.panel, h.side]) move(e, [{ transform: slide(away[0]) }, { transform: 'none' }], SWEEP_MS);
    cue(300, () => run(0, earned[0], STRIKE_MS - 300, 1.8));
    times.steps.forEach((at, i) => cue(at, () => p.bus && soundStep(p.bus, i)));
    // THE HIT, on the strike in the results sound: the last figure and the light are one frame
    if (nought) light(h.el, STRIKE_MS, 500);
    else {
      if (p.finals[0]) light(h.el, STRIKE_MS, 40);
      else move(h.el.querySelector('.rv-shade'), [{ opacity: 0.44 }, { opacity: 0 }], 40, STRIKE_MS, 'ease-out');
      flash(h.el, 0.6, STRIKE_MS);
      cue(STRIKE_MS, () => p.bus && soundHit(p.bus, 'solo'));
    }
    const ask = (): void => {
      const { pending, best } = p.run();
      if (pending && clock < times.verdict + BEST_WAIT_MS) return cue(clock + 80, ask);
      p.onVerdict();
      if (best) {
        if (p.bus) soundHit(p.bus, best);
        // a world record's own gold panel crosses it by itself (results.css)
        if (best === 'pb') flash(h.el, 0.6, 0);
      }
      finish(clock + (best ? times.bestHoldMs : times.holdMs));
    };
    if (p.cards.length) settle(h, 0, times.verdict);
    cue(times.verdict, ask);
  } else {
    const at = times.verdict;
    halves.forEach((h, i) => {
      const wait = count.edges[i] - rest.edges[i];
      twice(h.panel, slide(wait + away[i]), slide(wait), at);
      move(h.side, [{ transform: slide(away[i]) }, { transform: 'none' }], SWEEP_MS);
      settle(h, i, at);
      light(h.el, at, h.el.classList.contains('win') ? 40 : 420);
    });
    if (col && count.col && rest.col) {
      const d = land ? count.col.x - rest.col.x : count.col.y - rest.col.y;
      if (d) move(col, [{ transform: slide(d) }, { transform: 'none' }], PUSH_MS, at);
    }
    move($('.rv-wins'), [{ transform: 'translateY(110%)' }, { transform: 'none' }], 560, at + 70);
    move($('.rv-tie > span'), [{ opacity: 0, transform: 'translateY(30%)' }, { opacity: 1, transform: 'none' }], 560, at + 40);
    for (const h of p.winner === 'tie' ? halves.map((x) => x.el) : [leadHalf]) flash(h, p.won ? 0.75 : 0.45, at);
    times.steps.forEach((ms, i) =>
      cue(ms, () => {
        p.totals[i].forEach((v, c) => run(c, v, times.countMs));
        if (p.bus) soundStep(p.bus, i);
      }),
    );
    const s = times.suspense;
    if (s) cue(s.at, () => p.bus && soundSuspense(p.bus, s.ms));
    cue(at, () => {
      counts.length = 0;
      p.finals.forEach((v, i) => put(i, v));
      if (p.bus) soundHit(p.bus, p.won === null ? 'tie' : p.won ? 'win' : 'loss');
      p.onVerdict();
    });
    finish(at + times.holdMs);
  }
  p.finals.forEach((_, i) => put(i, 0));

  const frame = (t: number): void => {
    if (over) return;
    if (!t0) t0 = t;
    clock = t - t0;
    watch.poll();
    while (!over && cues.length && cues[0].at <= clock) cues.shift()!.run();
    for (let k = counts.length - 1; k >= 0 && !over; k--) {
      const c = counts[k];
      const q = Math.min(1, (clock - c.at) / c.ms);
      value[c.i] = Math.round(c.from + (c.to - c.from) * (1 - (1 - q) ** c.pow));
      put(c.i, value[c.i]);
      if (q >= 1) counts.splice(k, 1);
    }
    if (!over) raf = requestAnimationFrame(frame);
  };
  const watch = watchSkip(root, skip);
  document.addEventListener('visibilitychange', onHidden);
  // a turned phone: every start here was measured in the other window
  window.addEventListener('resize', skip);
  raf = requestAnimationFrame(frame);
  // frames can stop altogether (a headset takes them): the actions never wait on this longer than it runs
  const dog = window.setTimeout(skip, times.verdict + Math.max(times.holdMs, times.bestHoldMs) + BEST_WAIT_MS + 3500);
  if (document.visibilityState === 'hidden') skip();

  return {
    skip,
    off: () => {
      over = true;
      cancelAnimationFrame(raf);
      window.clearTimeout(dog);
      watch.off();
      document.removeEventListener('visibilitychange', onHidden);
      window.removeEventListener('resize', skip);
      if (p.bus) soundStop(p.bus);
      made.forEach((m) => m.cancel());
    },
  };
}

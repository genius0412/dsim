import type { WrappedCardId } from '../../wrapped';
import {
  boxFlood,
  circleFlood,
  COLD_END,
  COLD_FLOOD,
  COLD_FLOOD_MS,
  EXIT_MS,
  FADE_MS,
  FLOOD_AT,
  FLOOD_MS,
  IO,
  OUT,
  SNAP,
  sweepFlood,
  type Box,
  type Flood,
} from './motion';

/**
 * THE STAGE: the script half of the card page's motion. `motion.ts` holds the numbers; this file
 * runs them on real elements. Everything here makes Web Animations whose delays are fixed when they
 * are made, on the same document timeline as the CSS entrances, so the page has ONE clock:
 *
 * - `setPaused` pauses or resumes every animation under the frame (hold, hidden tab), or only the
 *   progress bar (hover, focus). One call, whatever made the animation.
 * - `runChange` is the transition controller: the old card's content leaves upward, the next card
 *   floods in from a point or a shape, parallax and a colour morph under it, a match cut on top.
 *   It returns a `Flight`; a second tap calls `finish()` on the one in the air first.
 * - `enterCard` is a card's own script beside its CSS: the count-ups and the summary's assembly.
 * - `runCold` is the cold open; `advance` fast-forwards the whole frame (a tap skips the open).
 *
 * Finished animations whose end state is the element's own resting state are cancelled; the few that
 * must keep theirs `commitStyles()` first (`settle`).
 */

const anim = (el: Element, kf: Keyframe[] | PropertyIndexedKeyframes, o: KeyframeAnimationOptions): Animation => el.animate(kf, o);

/** cancel an animation once it has finished, keeping its end state as inline style when asked */
function settle(a: Animation, keep = false): Animation {
  a.finished.then(
    () => {
      if (keep) {
        try {
          a.commitStyles();
        } catch {
          // the element left the document; nothing to keep
        }
      }
      a.cancel();
    },
    () => undefined,
  );
  return a;
}

const finite = (a: Animation): boolean => {
  const t = a.effect?.getComputedTiming();
  return !!t && t.endTime !== Infinity;
};

/** jump an animation to its end, when it has one */
function end(a: Animation): void {
  if (!finite(a)) return;
  try {
    a.finish();
  } catch {
    // a zero playback rate or an unresolved timeline: leave it
  }
}

/** an element's layout box inside `root`, transforms ignored (the offset chain), in CSS px */
export function boxIn(el: HTMLElement, root: HTMLElement): Box {
  let x = 0;
  let y = 0;
  let e: HTMLElement | null = el;
  while (e && e !== root) {
    x += e.offsetLeft;
    y += e.offsetTop;
    e = e.offsetParent as HTMLElement | null;
  }
  return { x, y, w: el.offsetWidth, h: el.offsetHeight };
}

const centre = (b: Box): [number, number] => [b.x + b.w / 2, b.y + b.h / 2];

/** the animations a pause applies to: under the frame, not on a card still waiting off-stage, and
 * not a CSS transition (the chrome dimming for the hold is one, and must run while everything else
 * holds) */
function live(frame: HTMLElement): Animation[] {
  return frame.getAnimations({ subtree: true }).filter((a) => {
    if (typeof CSSTransition !== 'undefined' && a instanceof CSSTransition) return false;
    const t = (a.effect as KeyframeEffect | null)?.target;
    return !(t instanceof Element && t.closest('.pre'));
  });
}

/**
 * Pause or resume. `all` holds every animation on the page (a press held on the card, a hidden
 * tab); `only` holds just that one (the progress bar, while the pointer is over the page or a focus
 * ring is inside it). Nothing that is not running is touched, so a finished animation never replays.
 */
export function setPaused(frame: HTMLElement, all: boolean, only: Animation | null): void {
  for (const a of live(frame)) {
    const want = all || a === only;
    if (want && a.playState === 'running') a.pause();
    else if (!want && a.playState === 'paused') resume(a);
  }
}

/** play a paused animation on; one already at its end (a skip moved it there) finishes instead,
 * because `play()` at the end rewinds and would run it again */
function resume(a: Animation): void {
  const t = a.currentTime;
  const e = a.effect?.getComputedTiming().endTime;
  if (typeof t === 'number' && typeof e === 'number' && Number.isFinite(e) && t >= e) end(a);
  else a.play();
}

/** move every animation on the page `ms` forward: the cold open's skip */
export function advance(frame: HTMLElement, ms: number): void {
  for (const a of live(frame)) {
    const t = a.currentTime;
    if (typeof t === 'number') a.currentTime = t + ms;
  }
}

// ---- count-ups ------------------------------------------------------------------------------

interface Counter {
  run: Animation;
  show: (n: number) => void;
  to: number;
  from: number;
}
const counters = new Set<Counter>();
let frameReq = 0;

const ease = (p: number): number => 1 - (1 - p) ** 4;

function tick(): void {
  frameReq = 0;
  for (const c of counters) {
    const s = c.run.playState;
    const timing = c.run.effect?.getComputedTiming();
    const t = c.run.currentTime;
    // over: finished, cancelled, or paused past its end (a skip moved it there while held)
    if (s === 'finished' || s === 'idle' || (typeof t === 'number' && timing?.endTime != null && t >= Number(timing.endTime))) {
      c.show(-1);
      counters.delete(c);
      continue;
    }
    const p = timing?.progress;
    c.show(p == null ? c.from : Math.round(c.from + (c.to - c.from) * ease(p)));
  }
  if (counters.size) frameReq = requestAnimationFrame(tick);
}

/**
 * The figure `text` showing `n`, as a dimmed lead (the zeros before the first significant digit)
 * and the rest. The digit count is the final one's, so the width never changes as it counts.
 */
export function countText(text: string, n: number): [string, string] {
  const digits = text.replace(/\D/g, '').length;
  const s = String(Math.max(0, n)).padStart(digits, '0').slice(-digits);
  let k = 0;
  let out = '';
  for (const ch of text) out += /\d/.test(ch) ? s[k++] : ch;
  let cut = 0;
  while (cut < out.length && !/[1-9]/.test(out[cut])) cut++;
  return [out.slice(0, cut), out.slice(cut)];
}

/**
 * A count-up: dim placeholders first (anticipation), then the figure counts on the card's
 * timeline, then a scale punch. `data-wr-at`/`-dur`/`-punch` on the element are its beat, in ms
 * from the card's start; the real value is the reader's already (the element is `aria-hidden`).
 */
function count(el: HTMLElement, t0: number): Animation[] {
  const text = el.dataset.wrText ?? '';
  const at = t0 + Number(el.dataset.wrAt ?? 700);
  const dur = Number(el.dataset.wrDur ?? 1200);
  const lead = el.firstElementChild as HTMLElement | null;
  const rest = el.lastElementChild as HTMLElement | null;
  if (!lead || !rest || !text) return [];
  const show = (n: number): void => {
    const [a, b] = n < 0 ? ['', text] : countText(text, n);
    if (lead.textContent !== a) lead.textContent = a;
    if (rest.textContent !== b) rest.textContent = b;
  };
  show(0);
  const out = [
    // the placeholders fade up dim, and wait
    anim(el, [{ opacity: 0 }, { opacity: 0.4, offset: 0.4 }, { opacity: 0.4 }], { duration: 360, delay: at - 360, fill: 'backwards' }),
    // the count's own clock: it moves nothing, and a pause holds it
    anim(el, { opacity: [1, 1] }, { duration: dur, delay: at }),
    anim(
      el,
      [{ transform: 'scale(1)' }, { transform: `scale(${el.dataset.wrPunch ?? 1.1})`, offset: 0.3 }, { transform: 'scale(1)' }],
      { duration: 460, delay: at + dur, easing: OUT },
    ),
  ];
  counters.add({ run: out[1], show, to: Number(text.replace(/\D/g, '')) || 0, from: 0 });
  if (!frameReq) frameReq = requestAnimationFrame(tick);
  return out;
}

// ---- a card's own script ---------------------------------------------------------------------

/**
 * The summary assembles: each headline value flies in from where that figure stood on its own
 * card (`rects`, recorded as the player left it), shrinking into its slot. A value whose card was
 * not seen rises from just under its slot.
 */
function assemble(card: HTMLElement, t0: number, rects: Map<string, Box>): Animation[] {
  const out: Animation[] = [];
  card.querySelectorAll<HTMLElement>('.wr-grid dd').forEach((dd, i) => {
    const to = boxIn(dd, card);
    const from = rects.get(dd.dataset.wrSrc ?? '');
    const s = from ? Math.max(0.6, Math.min(3.2, from.h / Math.max(1, to.h))) : 1;
    const start = from ? `translate(${from.x - to.x}px, ${from.y - to.y}px) scale(${s})` : `translateY(${to.h * 1.4}px)`;
    const delay = t0 + 420 + i * 90;
    // it fades in on its own slower clock, so a big figure is not solid while it is still far away
    out.push(
      settle(anim(dd, [{ transform: start }, { transform: 'none' }], { duration: 760, delay, easing: OUT, fill: 'backwards' })),
      settle(anim(dd, { opacity: [0, 1] }, { duration: 420, delay, easing: 'ease-in', fill: 'backwards' })),
    );
  });
  // the poster is final once it has assembled: nothing on it may keep moving, so what is on screen
  // is what the image export draws
  const still = anim(card, { opacity: [1, 1] }, { duration: 1, delay: t0 + 3400 });
  still.finished.then(
    () => {
      for (const a of card.getAnimations({ subtree: true })) if (!finite(a)) a.cancel();
    },
    () => undefined,
  );
  out.push(still);
  return out;
}

/** start a card's script; the return cancels it */
export function enterCard(card: HTMLElement, id: WrappedCardId, t0: number, rects: Map<string, Box>): () => void {
  const out: Animation[] = [];
  card.querySelectorAll<HTMLElement>('.wr-cnt').forEach((el) => out.push(...count(el, t0)));
  if (id === 'summary') out.push(...assemble(card, t0, rects));
  return () => {
    for (const a of out) a.cancel();
  };
}

/** where each figure stood on a card, so the summary can assemble from them */
export function recordFigures(card: HTMLElement, into: Map<string, Box>): void {
  card.querySelectorAll<HTMLElement>('[data-wr-src]').forEach((el) => {
    if (el.closest('.wr-grid')) return;
    const b = boxIn(el, card);
    if (b.w > 0 && b.h > 0) into.set(el.dataset.wrSrc!, b);
  });
}

// ---- the transition ---------------------------------------------------------------------------

/** a change in the air: `finish()` lands it at once (a second tap), `cancel()` drops it */
export interface Flight {
  done: Promise<unknown>;
  finish: () => void;
  cancel: () => void;
}

/** a shape that survives the cut: it is drawn over both cards and lands as the next card's figure */
interface Cut {
  from: string;
  to: string;
  /** the shape ends as a dot */
  round?: boolean;
  /** the flood grows out of the shape's own box rather than its centre */
  box?: boolean;
  /** the flood starts at the shape's own radius */
  dot?: boolean;
  /** the shape is the flood; nothing flies */
  only?: boolean;
}

/** the match cuts, by `from>to` card id. Only going forward, and only between neighbours in this run */
const CUTS: Record<string, Cut> = {
  'title>time': { from: '.wr-tiles .lit', to: '.wr-split-bar', box: true },
  'time>game': { from: '.wr-split-seg.top', to: '.wr-rows .on .wr-row-fill' },
  'best>ranked': { from: '.wr-rise-col.on .wr-rise-bar', to: '.wr-spark-start', round: true },
  'standing>community': { from: '.wr-dots .me', to: '', dot: true, only: true },
};

/** the parallax layers of a card, deepest first, and how far each travels while the colour floods */
const DEPTH: [string, number][] = [
  ['.wr-depth, .wr-tiles, .wr-rings, .wr-wordband', 0.3],
  ['.wr-fig, .wr-dots, .wr-stats, .wr-bands, .wr-grid, .wr-summary-foot, .wr-values', 0.6],
  ['.wr-eyebrow, .wr-hero, .wr-line, .wr-place, .wr-chip, .wr-mark, .wr-title-mid, .wr-who, .wr-summary-head, .wr-half', 1],
];

/** the figures that fade and lift on the way out; masked lines rise out of their slots instead */
const FIGURES =
  '.wr-hero > .ds-num, .wr-tophero-n, .wr-tophero-pre, .wr-together-n, .wr-fig, .wr-chip, .wr-place, .wr-stats, .wr-values, .wr-rings, .wr-wordband, .wr-bands, .wr-grid, .wr-summary-foot, .wr-user, .wr-mark, .wr-idx';

/** what leaves first, upward, in `EXIT_MS`: every line out of its mask top first, the figures fading */
function exit(card: HTMLElement): Animation[] {
  const out: Animation[] = [];
  let i = 0;
  card.querySelectorAll<HTMLElement>('.wr-kwi, .wr-yli').forEach((w) => {
    out.push(anim(w, [{ transform: 'translateY(-115%)' }], { duration: EXIT_MS - 60, delay: Math.min(i++, 6) * 10, easing: IO, fill: 'forwards' }));
  });
  const lift = `0px ${(-card.clientWidth / 30).toFixed(1)}px`;
  card.querySelectorAll<HTMLElement>(FIGURES).forEach((el) => {
    out.push(anim(el, [{ opacity: 0, translate: lift }], { duration: EXIT_MS - 40, delay: 30, easing: IO, fill: 'forwards' }));
  });
  return out;
}

/** the shape that survives the cut, flown from its box on the old card to its box on the new */
function flyCut(fx: HTMLElement, old: HTMLElement, next: HTMLElement, cut: Cut): Animation[] {
  const src = old.querySelector<HTMLElement>(cut.from);
  const dst = next.querySelector<HTMLElement>(cut.to);
  if (!src || !dst) return [];
  const a = boxIn(src, old);
  const b = boxIn(dst, next);
  if (!a.w || !b.w || !b.h) return [];
  const clone = document.createElement('span');
  clone.className = 'wr-cut';
  Object.assign(clone.style, { left: `${b.x}px`, top: `${b.y}px`, width: `${b.w}px`, height: `${b.h}px` });
  const was = document.createElement('i');
  const now = document.createElement('i');
  was.style.background = getComputedStyle(src).backgroundColor;
  now.style.background = getComputedStyle(dst).backgroundColor;
  clone.append(was, now);
  fx.append(clone);
  const kf: Keyframe[] = [
    { transform: `translate(${a.x - b.x}px, ${a.y - b.y}px) scale(${a.w / b.w}, ${a.h / b.h})` },
    { transform: 'none' },
  ];
  if (cut.round) {
    kf[0].clipPath = 'inset(0px round 0%)';
    kf[1].clipPath = 'inset(0px round 50%)';
  }
  const t = { duration: 700, easing: OUT, fill: 'both' } as const;
  const fly = anim(clone, kf, t);
  const tint = anim(now, { opacity: [0, 1] }, { duration: 380, delay: 160, easing: IO, fill: 'both' });
  // the figure under it waits for the shape, and whatever its own CSS entrance was is over
  for (let e: HTMLElement | null = dst; e && e !== next; e = e.parentElement) for (const x of e.getAnimations()) if (x instanceof CSSAnimation) end(x);
  const hide = anim(dst, { opacity: [0, 0] }, { duration: 700 });
  fly.finished.then(
    () => clone.remove(),
    () => clone.remove(),
  );
  return [fly, tint, hide];
}

export interface Change {
  slot: HTMLElement;
  fx: HTMLElement;
  old: HTMLElement;
  next: HTMLElement;
  morph: HTMLElement | null;
  fromId: WrappedCardId;
  toId: WrappedCardId;
  forward: boolean;
  /** neighbours in this run, so a match cut applies */
  adjacent: boolean;
  /** a tap point inside the card, or none (a key, the timer, a swipe, a segment) */
  at: { x: number; y: number } | null;
  /** alternates the shape of a flood that has no tap and no cut */
  n: number;
  reduced: boolean;
}

/** run one change of card */
export function runChange(c: Change): Flight {
  const { old, next, slot } = c;
  const w = slot.clientWidth;
  const h = slot.clientHeight;
  const all: Animation[] = [];
  if (c.reduced) {
    all.push(anim(next, { opacity: [0, 1] }, { duration: FADE_MS, easing: 'linear', fill: 'both' }));
  } else {
    all.push(...exit(old));
    const cut = c.forward && c.adjacent ? CUTS[`${c.fromId}>${c.toId}`] : undefined;
    const src = cut ? old.querySelector<HTMLElement>(cut.from) : null;
    // where the colour comes from: the tap, the surviving shape, the next card's hero, or a sweep
    let flood: Flood;
    if (c.at) flood = circleFlood(w, h, c.at.x, c.at.y);
    else if (cut && src) {
      const b = boxIn(src, old);
      const [x, y] = centre(b);
      flood = cut.box ? boxFlood(w, h, b) : circleFlood(w, h, x, y, cut.dot ? b.w / 2 : 0);
    } else if (c.forward && c.n % 2 === 0) {
      const hero = next.querySelector<HTMLElement>('.wr-hero, .wr-year, .wr-half');
      const [x, y] = hero ? centre(boxIn(hero, next)) : [w / 2, h / 2];
      flood = circleFlood(w, h, x, y);
    } else flood = sweepFlood(w, h, c.forward);

    all.push(anim(next, { clipPath: [flood.from, flood.to] }, { duration: FLOOD_MS, delay: FLOOD_AT, easing: IO, fill: 'both' }));
    // the colour morph: the next card's field at half strength, a step ahead of the flood
    if (c.morph) all.push(anim(c.morph, { clipPath: [flood.from, flood.to] }, { duration: FLOOD_MS * 0.78, delay: FLOOD_AT - 60, easing: IO, fill: 'both' }));
    // depth: the layers arrive at different rates, from the side the change is going
    const d = (c.forward ? 1 : -1) * w * 0.2;
    for (const [sel, rate] of DEPTH) {
      next.querySelectorAll<HTMLElement>(sel).forEach((el) => {
        // `translate`, not `transform`, so it stacks on whatever entrance the layer runs itself
        all.push(
          anim(el, [{ translate: `${(d * rate).toFixed(1)}px 0px` }, { translate: '0px 0px' }], {
            duration: FLOOD_MS + 260,
            delay: FLOOD_AT,
            easing: OUT,
            fill: 'backwards',
          }),
        );
      });
    }
    // the old card sinks away the other way
    all.push(anim(old, [{ transform: 'none' }, { transform: `translateX(${(-d * 0.3).toFixed(1)}px) scale(0.93)` }], { duration: FLOOD_MS, delay: FLOOD_AT, easing: IO, fill: 'both' }));
    if (cut && !cut.only) all.push(...flyCut(c.fx, old, next, cut));
  }

  return {
    // the change is over when the last of it is (the parallax outlasts the flood a little)
    done: Promise.all(all.map((a) => a.finished)),
    finish: () => {
      for (const a of all) end(a);
    },
    cancel: () => {
      for (const a of all) a.cancel();
      c.fx.replaceChildren();
    },
  };
}

// ---- the cold open ----------------------------------------------------------------------------

/**
 * Before the first card: the field tiles lock together into a block, the DSIM mark stamps onto
 * them, the word and the year rise, then the title card floods out of the mark while the mark
 * flies to its own place on the title. `title` is the title card, mounted under it with its
 * entrance already delayed to match. A tap skips it (`advance`).
 */
export function runCold(cold: HTMLElement, top: HTMLElement, title: HTMLElement): Animation[] {
  const out: Animation[] = [];
  const logo = top.querySelector<HTMLElement>('.wr-cold-logo');
  const target = title.querySelector<HTMLElement>('.wr-logo');
  if (!logo) return out;
  top.querySelectorAll<HTMLElement>('.wr-cold-tiles > i').forEach((t, i) => {
    const dx = i % 2 ? 1 : -1;
    const dy = i < 2 ? -1 : 1;
    out.push(
      anim(t, [{ transform: `translate(${dx * 60}%, ${dy * 60}%) scale(0.3)`, opacity: 0 }, { transform: 'none', opacity: 1 }], {
        duration: 560,
        delay: 120 + i * 90,
        easing: OUT,
        fill: 'backwards',
      }),
      anim(t, { opacity: [1, 0] }, { duration: 260, delay: 900, fill: 'forwards' }),
    );
  });
  // the mark stamps onto the block (its drawing, so the box itself can fly later)
  const art = logo.firstElementChild ?? logo;
  out.push(
    anim(art, [{ transform: 'scale(1.6) rotate(-8deg)', opacity: 0 }, { opacity: 1, offset: 0.4 }, { transform: 'none', opacity: 1 }], {
      duration: 420,
      delay: 620,
      easing: SNAP,
      fill: 'backwards',
    }),
  );
  top.querySelectorAll<HTMLElement>('.wr-cold-line > span').forEach((s, i) => {
    out.push(
      anim(s, [{ transform: 'translateY(110%)' }, { transform: 'none' }], { duration: 620, delay: 760 + i * 140, easing: OUT, fill: 'backwards' }),
      anim(s, [{ transform: 'translateY(-115%)' }], { duration: 220, delay: COLD_FLOOD - 40 + i * 30, easing: IO, fill: 'forwards' }),
    );
  });
  // the title floods out of the mark
  const lb = boxIn(logo, top);
  const [x, y] = centre(lb);
  const f = circleFlood(title.clientWidth, title.clientHeight, x, y, lb.w * 0.4);
  out.push(anim(title, { clipPath: [f.from, f.to] }, { duration: COLD_FLOOD_MS, delay: COLD_FLOOD, easing: IO, fill: 'both' }));
  out.push(anim(cold, { opacity: [1, 1] }, { duration: COLD_END }));
  // and the mark flies to its place on the title, where the title's own mark takes over
  if (target) {
    const tb = boxIn(target, title);
    out.push(
      anim(logo, [{ transform: 'none' }, { transform: `translate(${tb.x - lb.x}px, ${tb.y - lb.y}px) scale(${tb.w / Math.max(1, lb.w)})` }], {
        duration: COLD_END - COLD_FLOOD,
        delay: COLD_FLOOD,
        easing: OUT,
        fill: 'forwards',
      }),
      anim(target, { opacity: [0, 0] }, { duration: COLD_END }),
    );
  }
  return out;
}

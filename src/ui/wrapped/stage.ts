import type { WrappedCardId } from '../../wrapped';
import {
  bezier,
  BADGE_EACH_MS,
  BLOBS,
  buildAt,
  C_OUT,
  COLD_BLOOM,
  COLD_END,
  COLD_FLIGHT,
  EXIT,
  EXIT_MS,
  FADE_MS,
  FILL_AT,
  FILL_MS,
  IO,
  LEAD_AT,
  LEAD_IN_MS,
  LEAD_MOVE_AT,
  LEAD_MOVE_MS,
  OUT,
  QUINT,
  revealAt,
  SHAPES_MS,
  SWEEP_MS,
  type Box,
} from './motion';

/**
 * THE STAGE: the script half of the card page's motion. `motion.ts` holds the curves and the
 * numbers; this file runs them on real elements. Everything is a Web Animation on the document
 * timeline with its delay fixed when it is made, so the page has ONE clock:
 *
 * - `setPaused` pauses or resumes every animation under the frame (hold, hidden tab), or only the
 *   progress bar (hover, focus). `advance` fast-forwards it (a tap skips the cold open).
 * - THE WORLD (`Stage`) is one layer under every card that is never rebuilt: the colour field and
 *   up to four soft shapes. A change does not wipe it, it MOVES it: the shapes glide to their places
 *   on the next card and take its colours, a soft shape of the next colour sweeps through from the
 *   side the story is going, and the new field dissolves in under it.
 * - `runChange` is one change: the old content leaves with momentum (accelerating, additive on
 *   whatever it was doing, so a quick second tap never snaps it), and the world moves.
 * - `enterCard` is a card's own entrance: ONE gesture per card, its parts travelling on one curve a
 *   few tens of ms apart, the hero first. The figures count while they travel and land with them.
 * - `runCold` is the cold open, which flows straight into the title card.
 *
 * NOTHING MOVES AT REST. Every entrance animates from a keyframe TO the element's own resting value
 * (an implicit end keyframe: the one keyframe given carries `offset: 0`, because a lone keyframe
 * with no offset is read as the END and the animation would run backwards), with `fill: 'backwards'`, so when it ends there is nothing to commit
 * or cancel and nothing to snap: the last frame is the resting frame.
 */

const anim = (el: Element, kf: Keyframe[] | PropertyIndexedKeyframes, o: KeyframeAnimationOptions): Animation => el.animate(kf, o);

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

// ---- the world: the colour field and the soft shapes, one layer for the whole story ------------

export interface Stage {
  root: HTMLElement;
  /** the colour fields, newest last; a field that has dissolved in removes the ones under it */
  fills: HTMLElement;
  /** the soft shapes: each positioned by `transform`, its slow drift on its child */
  shapes: HTMLElement[];
}

export function stageOf(root: HTMLElement): Stage | null {
  const fills = root.querySelector<HTMLElement>('.wr-fills');
  const shapes = [...root.querySelectorAll<HTMLElement>('.wr-blob')];
  return fills && shapes.length ? { root, fills, shapes } : null;
}

/** a shape's place: centred on (x %, y %) of the card, `s` card units across (its box is 40) */
const place = ([x, y, s]: readonly number[]): string => `translate(${x}cqw, ${y}cqh) translate(-50%, -50%) scale(${(s / 40).toFixed(4)})`;

/**
 * Lay `cls` over its siblings in `parent`, fading in; once it is fully in, the siblings under it
 * go (they are hidden by then). With no fade it replaces them at once.
 */
function lay(parent: HTMLElement, cls: string, fade: KeyframeAnimationOptions | null): Animation | null {
  const el = document.createElement('i');
  el.className = cls;
  parent.append(el);
  const clear = (): void => {
    while (el.previousSibling) el.previousSibling.remove();
  };
  if (!fade) {
    clear();
    return null;
  }
  const a = anim(el, [{ opacity: 0, offset: 0 }], { easing: IO, fill: 'backwards', ...fade });
  a.finished.then(clear, () => undefined);
  return a;
}

/**
 * The shapes go to `key`'s places in `pal`'s colours: each glides from wherever it is now (or from
 * `start`) and its colour cross-fades. A shape the next card does not use fades out where it is.
 */
function shapesTo(
  st: Stage,
  key: string,
  pal: string,
  move: KeyframeAnimationOptions | null,
  tint: KeyframeAnimationOptions | null,
  start?: (k: number) => string,
): void {
  const list = BLOBS[key] ?? [];
  st.shapes.forEach((el, k) => {
    const drift = (el.firstElementChild as HTMLElement | null) ?? el;
    const b = list[k];
    if (!b) {
      for (const t of [...drift.children]) {
        const a = anim(t, [{ opacity: 0, offset: 1 }], { duration: tint?.duration ?? 1, easing: IO, fill: 'forwards' });
        a.finished.then(() => t.remove(), () => undefined);
      }
      return;
    }
    const to = place(b);
    const was = start ? start(k) : move ? getComputedStyle(el).transform : 'none';
    for (const a of el.getAnimations()) a.cancel();
    el.style.transform = to;
    if (move && was && was !== 'none') anim(el, [{ transform: was }, { transform: to }], { easing: IO, fill: 'backwards', ...move });
    lay(drift, `wr-tint wr-pal ${pal}`, tint);
  });
}

/** the whole world at `key` in `pal`, at once: the first card with no cold open */
export function stageAt(st: Stage, key: string, pal: string): void {
  st.fills.replaceChildren();
  lay(st.fills, `wr-bg wr-pal ${pal}`, null);
  shapesTo(st, key, pal, null, null);
}

/** a soft shape of `pal`'s colour, growing from `from` to cover the card; the next field clears it */
function sweep(st: Stage, pal: string, from: string, o: KeyframeAnimationOptions): void {
  const el = document.createElement('i');
  el.className = `wr-sweep wr-pal ${pal}`;
  st.fills.append(el);
  anim(el, [{ transform: from }, { transform: 'none' }], { easing: IO, fill: 'both', ...o });
}

/**
 * The summary is a poster: once it has assembled, the shapes ease back to their exact places and
 * stop, so what is on screen is the image the export draws. The timer is an animation, so a hold
 * holds it; the return cancels it.
 */
export function stillShapes(st: Stage, at: number): Animation {
  const timer = anim(st.root, { opacity: [1, 1] }, { duration: 1, delay: at });
  timer.finished.then(
    () => {
      const drifts = st.shapes.map((s) => s.firstElementChild as HTMLElement);
      const was = drifts.map((d) => getComputedStyle(d).transform);
      st.root.classList.add('still');
      drifts.forEach((d, i) => {
        if (was[i] && was[i] !== 'none') anim(d, [{ transform: was[i] }, { transform: 'none' }], { duration: 1400, easing: IO });
      });
    },
    () => undefined,
  );
  return timer;
}

/** leaving the summary: the shapes drift again, from their places */
export function looseShapes(st: Stage): void {
  st.root.classList.remove('still');
  for (const s of st.shapes) for (const a of s.firstElementChild?.getAnimations() ?? []) if (!(a instanceof CSSAnimation)) a.cancel();
}

// ---- count-ups --------------------------------------------------------------------------------

/** a figure counting up: each number in it (`.wr-tok`) shows its share of its final value */
interface Counter {
  run: Animation;
  toks: { live: HTMLElement; final: string; to: number; group: boolean }[];
}
const counters = new Set<Counter>();
let frameReq = 0;
const ease = bezier(C_OUT);

const show = (t: Counter['toks'][number], p: number): void => {
  const v = Math.round(t.to * p);
  const s = p >= 1 ? t.final : t.group ? v.toLocaleString('en-US') : String(v);
  if (t.live.textContent !== s) t.live.textContent = s;
};

function tick(): void {
  frameReq = 0;
  for (const c of counters) {
    const s = c.run.playState;
    const timing = c.run.effect?.getComputedTiming();
    const t = c.run.currentTime;
    // over: finished, cancelled, or paused past its end (a skip moved it there while held)
    if (s === 'finished' || s === 'idle' || (typeof t === 'number' && timing?.endTime != null && t >= Number(timing.endTime))) {
      for (const k of c.toks) show(k, 1);
      counters.delete(c);
      continue;
    }
    const p = ease(timing?.progress ?? 0);
    for (const k of c.toks) show(k, p);
  }
  if (counters.size) frameReq = requestAnimationFrame(tick);
}

/**
 * Count `el`'s numbers up on the clock of the figure carrying them: from 0 as it starts to travel,
 * to the value as it lands, on the same curve. Each number sits in a box the width of its final
 * value (`.wr-tok-res`, hidden) with the counting copy right-aligned over it, so nothing beside it
 * moves while it counts and the last frame is the resting one.
 */
function count(el: HTMLElement, delay: number, duration: number): Animation | null {
  const toks = [...el.querySelectorAll<HTMLElement>('.wr-tok')].flatMap((tok) => {
    const live = tok.querySelector<HTMLElement>('.wr-tok-live');
    const final = tok.querySelector('.wr-tok-res')?.textContent ?? '';
    return live && final ? [{ live, final, to: Number(final.replace(/\D/g, '')) || 0, group: final.includes(',') }] : [];
  });
  if (!toks.length) return null;
  // the count's own clock: it moves nothing, and a pause holds it
  const run = anim(el, { opacity: [1, 1] }, { duration, delay });
  const c = { run, toks };
  for (const k of toks) show(k, 0);
  counters.add(c);
  if (!frameReq) frameReq = requestAnimationFrame(tick);
  return run;
}

// ---- a card's entrance ------------------------------------------------------------------------

/**
 * A part that travels in: `[selector, start ms, dx, dy, start scale, ms, ms between matches]`. dx
 * and dy are card units; dx is along the story's direction (mirrored going back). With no direction
 * (the cold open, the first card) the part rises instead. Scale only ever starts below 1.
 */
type Travel = readonly [sel: string, at: number, dx: number, dy?: number, s?: number, dur?: number, each?: number];
/**
 * A part that grows or appears in place: `x`/`y` a bar from its base, `p` a dot from its centre,
 * `o` a fade, `d` the rating line drawing itself.
 */
type Grow = readonly [sel: string, at: number, kind: 'x' | 'y' | 'p' | 'o' | 'd', dur?: number, each?: number];
interface Script {
  t: Travel[];
  g?: Grow[];
}

/**
 * Each card's pace (`motion.ts`): the lead-in line is not in here, `enterCard` runs it for any card
 * that has one; the label it lands in is not either. From `R` (`revealAt`, the card's own) the hero
 * travels in and counts; from `B` (`buildAt`) the rest builds behind it. The title has no lead-in (the cold open is its opening),
 * so it starts at once.
 */
const scripts = (R: number, B: number): Record<WrappedCardId, Script> => ({
  title: {
    t: [
      ['.wr-mat', 0, 3, 0, 1, 2000],
      ['.wr-wordband', 60, 8, 0, 1, 2000],
      ['.wr-mark', 90, 9, 0, 1, 1400],
      ['.wr-title .wr-eyebrow', 80, 10, 0, 1, 1400],
      ['.wr-title .wr-yl', 0, 15, 0, 0.94, 1500, 110],
      ['.wr-who > *', 280, 10, 0, 1, 1400, 90],
    ],
  },
  time: {
    t: [
      ['.wr-hl, .wr-hero:not(.stack)', R, 14, 0, 1, 1700, 160],
      ['.wr-hero-unit', R + 200, 5, 0, 1, 1400],
      ['.wr-line', B, 11, 0, 1, 1300],
      ['.wr-split-bar', B + 250, 8, 0, 1, 1400],
      ['.wr-legend li', B + 600, 8, 0, 1, 1300, 110],
      ['.wr-fig > .wr-values', B + 1100, 8, 0, 1, 1300],
    ],
    g: [['.wr-split-seg', B + 450, 'x', 1500, 150]],
  },
  game: {
    t: [
      ['.wr-rings > i', R - 300, 0, 0, 0.55, 2400, 150],
      ['.wr-hero.word', R, 9, 0, 0.92, 1600],
      ['.wr-hero:not(.word)', R + 280, 13, 0, 1, 1700],
      ['.wr-hero-unit', R + 480, 5, 0, 1, 1400],
      ['.wr-chip', B + 250, 9, 0, 1, 1300],
      ['.wr-rows li', B + 550, 7, 0, 1, 1300, 120],
    ],
    g: [['.wr-row-fill', B + 750, 'x', 1500, 120]],
  },
  best: {
    t: [
      ['.wr-hero', R, 7, 5, 1, 1700],
      ['.wr-line', B, 10, 0, 1, 1300],
      ['.wr-place', B + 250, 9, 0, 1, 1300],
      ['.wr-rise-col', B + 500, 9, 0, 1, 1400, 150],
      ['.wr-fig > .wr-values', B + 1200, 8, 0, 1, 1300],
    ],
    g: [['.wr-rise-bar', B + 650, 'y', 1600, 220]],
  },
  ranked: {
    t: [
      ['.wr-hero', R, 14, 0, 1, 1700],
      ['.wr-line', B, 11, 0, 1, 1300],
      ['.wr-fig-label', B + 250, 9, 0, 1, 1300],
      ['.wr-spark', B + 350, 9, 0, 1, 1500],
      ['.wr-fig > .wr-values', B + 1400, 8, 0, 1, 1300],
    ],
    g: [
      ['.wr-spark-area', B + 900, 'o', 1300],
      ['.wr-spark-line', B + 500, 'd', 2000],
      ['.wr-spark-start', B + 450, 'p', 1000],
      ['.wr-spark-pk, .wr-spark-peak', B + 2200, 'p', 1000],
    ],
  },
  people: {
    t: [
      ['.wr-half:first-of-type .wr-hero', R, 14, 0, 1, 1700],
      ['.wr-half:first-of-type .wr-line', B - 400, 11, 0, 1, 1300],
      ['.wr-half:first-of-type .wr-fig, .wr-half:first-of-type .wr-together', B - 200, 9, 0, 1, 1400],
      ['.wr-half + .wr-half', B + 300, 22, 0, 1, 1700],
      ['.wr-half + .wr-half .wr-eyebrow', B + 550, 6, 0, 1, 1300],
      ['.wr-half + .wr-half .wr-hero', B + 500, 8, 0, 1, 1500],
      ['.wr-half + .wr-half .wr-together', B + 750, 8, 0, 1, 1500],
    ],
    g: [['.wr-h2h-bar', B, 'x', 1500]],
  },
  rhythm: {
    t: [
      ['.wr-hero', R, 14, 0, 1, 1700],
      ['.wr-hero-unit', R + 200, 5, 0, 1, 1400],
      ['.wr-values', B, 10, 0, 1, 1300],
      ['.wr-fig-label', B + 300, 9, 0, 1, 1300, 550],
      ['.wr-cols', B + 350, 7, 0, 1, 1400, 550],
    ],
    g: [
      ['.wr-cols.months .wr-col-bar', B + 450, 'y', 1300, 50],
      ['.wr-cols.hours .wr-col-bar', B + 950, 'y', 1200, 18],
      ['.wr-col-val', B + 1700, 'o', 900],
    ],
  },
  badges: {
    t: [
      ['.wr-hero', R, 14, 0, 1, 1700],
      ['.wr-hero-unit', R + 200, 5, 0, 1, 1400],
      // one badge an eighth of its cue, each with its own chime (`score.ts`)
      ['.wr-badges li', B, 4, 6, 0.9, 1500, BADGE_EACH_MS],
    ],
  },
  standing: {
    t: [
      ['.wr-tophero-pre', R, 12, 0, 1, 1600],
      ['.wr-tophero-n', R + 140, 15, 0, 0.94, 1700],
      ['.wr-line', B, 10, 0, 1, 1300],
      ['.wr-dots', B + 200, 8, 0, 1, 1500],
    ],
    g: [['.wr-dots i', B + 500, 'p', 900, 35]],
  },
  community: {
    t: [
      ['.wr-hero', R, 14, 0, 1, 1700],
      ['.wr-hero-unit', R + 200, 5, 0, 1, 1400],
      ['.wr-line', B, 11, 0, 1, 1300],
      ['.wr-stats > div', B + 250, 10, 0, 1, 1500, 140],
      ['.wr-band', B + 700, 18, 0, 1, 1600, 140],
    ],
  },
  summary: {
    t: [
      ['.wr-mat', R - 600, 3, 0, 1, 2000],
      ['.wr-summary .wr-yl', R, 15, 0, 0.95, 1600, 120],
      ['.wr-mark', R + 150, 9, 0, 1, 1400],
      ['.wr-summary-head .wr-name', R + 300, 11, 0, 1, 1500],
      ['.wr-summary-head .wr-user', R + 400, 10, 0, 1, 1400],
      ['.wr-grid > div', B, 8, 2, 1, 1400, 90],
      ['.wr-summary-foot', B + 700, 8, 0, 1, 1400],
    ],
    g: [['.wr-strip-seg', B + 800, 'x', 1400, 110]],
  },
});

/** the summary's last part lands at about this long after its entrance starts */
export const SUMMARY_SETTLED = buildAt('summary') + 2500;

/** a dot's place in the standing card's diagonal wave: its column plus its row */
const wave = (i: number): number => (i % 10) + Math.floor(i / 10);

/** a card's entrance, running: `settle()` lands it at rest, `leading()` is true while its lead-in moves */
export interface Entrance {
  cancel: () => void;
  settle: () => void;
  leading: () => boolean;
}

/**
 * THE LEAD-IN: the line travels in alone and large, holds, then moves into the card's label (`.wr-eb`)
 * as ONE move of the same words, shrinking as it goes (never above its own size), and the label
 * takes over as it lands. The line rests invisible (`.wr-lead` is opacity 0), so nothing has to be
 * put back when it ends.
 */
function leadIn(card: HTMLElement, start: number, dir: number, u: number, out: Animation[]): Animation | null {
  const t0 = start + LEAD_AT;
  const lead = card.querySelector<HTMLElement>(':scope > .wr-lead');
  const label = card.querySelector<HTMLElement>('.wr-eb');
  const head = label?.closest<HTMLElement>('.wr-eyebrow');
  if (!lead || !label || !head) return null;
  const lb = boxIn(lead, card);
  const tb = boxIn(label, card);
  const ls = getComputedStyle(lead);
  const k = Math.min(1, parseFloat(getComputedStyle(label).fontSize) / Math.max(1, parseFloat(ls.fontSize)));
  const line = parseFloat(ls.lineHeight) || parseFloat(ls.fontSize) * 1.15;
  const dx = tb.x - lb.x;
  const dy = tb.y + tb.h / 2 - (lb.y + (k * line) / 2);
  const T = LEAD_MOVE_AT + LEAD_MOVE_MS;
  const x0 = dir ? dir * 10 * u : 0;
  const y0 = dir ? 0 : 4 * u;
  const move = anim(
    lead,
    [
      { translate: `${x0.toFixed(1)}px ${y0.toFixed(1)}px`, scale: '1', offset: 0, easing: OUT },
      { translate: '0px 0px', scale: '1', offset: LEAD_IN_MS / T },
      { translate: '0px 0px', scale: '1', offset: LEAD_MOVE_AT / T, easing: IO },
      { translate: `${dx.toFixed(1)}px ${dy.toFixed(1)}px`, scale: k.toFixed(4), offset: 1 },
    ],
    { duration: T, delay: t0 },
  );
  out.push(
    move,
    anim(
      lead,
      [
        { opacity: 0, offset: 0, easing: QUINT },
        { opacity: 1, offset: 700 / T },
        { opacity: 1, offset: (LEAD_MOVE_AT + LEAD_MOVE_MS * 0.5) / T, easing: IO },
        { opacity: 0, offset: 1 },
      ],
      { duration: T, delay: t0 },
    ),
  );
  // the label comes in under the arriving line, from a little way along the line's own path
  const from = `${((lb.x - tb.x) * 0.06).toFixed(1)}px ${((lb.y - tb.y) * 0.06).toFixed(1)}px`;
  const at = t0 + LEAD_MOVE_AT + LEAD_MOVE_MS * 0.4;
  out.push(
    anim(head, [{ translate: from, offset: 0 }], { duration: LEAD_MOVE_MS * 0.6, delay: at, easing: OUT, fill: 'backwards' }),
    anim(head, [{ opacity: 0, offset: 0 }], { duration: LEAD_MOVE_MS * 0.6, delay: at, easing: IO, fill: 'backwards' }),
  );
  return move;
}

/**
 * Start a card's entrance, `t0` ms from now, travelling along `dir` (1 forward, -1 back, 0 none).
 */
export function enterCard(card: HTMLElement, id: WrappedCardId, t0: number, dir: number): Entrance {
  const out: Animation[] = [];
  const u = card.clientWidth / 36;
  const clock = new Map<Element, [number, number]>();
  const s = scripts(revealAt(id), buildAt(id))[id];
  const lead = leadIn(card, t0, dir, u, out);
  // the cold open lands the title's mark itself (`runCold`); only the word beside it fades up
  const travel = id === 'title' && dir === 0 ? s.t.map((t): Travel => (t[0] === '.wr-mark' ? ['.wr-wordmark', 140, 6] : t)) : s.t;
  for (const [sel, at, dx, dy = 0, sc = 1, dur = 1000, each = 60] of travel) {
    card.querySelectorAll<HTMLElement>(sel).forEach((el, i) => {
      const delay = t0 + at + i * each;
      const x = dir ? dx * dir : 0;
      const y = dir ? dy : dy || dx * 0.5;
      const from: Keyframe = { translate: `${(x * u).toFixed(1)}px ${(y * u).toFixed(1)}px` };
      if (sc < 1) from.scale = String(sc);
      out.push(
        anim(el, [{ ...from, offset: 0 }], { duration: dur, delay, easing: OUT, fill: 'backwards' }),
        anim(el, [{ opacity: 0, offset: 0 }], { duration: Math.round(dur * 0.45), delay, easing: QUINT, fill: 'backwards' }),
      );
      clock.set(el, [delay, dur]);
    });
  }
  for (const [sel, at, kind, dur = 1000, each = 60] of s.g ?? []) {
    card.querySelectorAll<HTMLElement>(sel).forEach((el, i) => {
      const delay = t0 + at + (sel === '.wr-dots i' ? wave(i) : i) * each;
      const o = { duration: dur, delay, easing: OUT, fill: 'backwards' } as const;
      if (kind === 'x' || kind === 'y') out.push(anim(el, [{ scale: kind === 'x' ? '0 1' : '1 0', offset: 0 }], o));
      else if (kind === 'd') out.push(anim(el, [{ strokeDashoffset: 1, offset: 0 }], { ...o, easing: IO }));
      else {
        out.push(anim(el, [{ opacity: 0, offset: 0 }], { ...o, easing: IO, duration: Math.round(dur * 0.6) }));
        if (kind === 'p') out.push(anim(el, [{ scale: '0.4', offset: 0 }], { ...o, easing: QUINT }));
      }
    });
  }
  // the figures count on the clock of whatever carries them
  card.querySelectorAll<HTMLElement>('.wr-cnt').forEach((el) => {
    let e: Element | null = el;
    while (e && e !== card && !clock.has(e)) e = e.parentElement;
    const [delay, dur] = (e && clock.get(e)) ?? [t0, 1000];
    const a = count(el, delay, dur);
    if (a) out.push(a);
  });
  return {
    cancel: () => {
      for (const a of out) a.cancel();
    },
    settle: () => {
      for (const a of out) end(a);
    },
    leading: () => !!lead && (lead.playState === 'running' || lead.playState === 'paused'),
  };
}

// ---- the change -------------------------------------------------------------------------------

/** a change in the air: `finish()` lands the old card's exit at once (a second tap), `cancel()` drops it */
export interface Flight {
  done: Promise<unknown>;
  finish: () => void;
  cancel: () => void;
}

/** how far each layer of a card travels on the way out, as a share of the nearest layer's: the
 * background least, so the card leaves with depth */
const DEPTH: [string, number][] = [
  ['.wr-mat, .wr-rings, .wr-wordband, .wr-depth', 0.4],
  ['.wr-fig, .wr-values, .wr-stats, .wr-bands, .wr-grid, .wr-summary-foot, .wr-chip, .wr-place, .wr-who, .wr-half', 0.75],
  ['.wr-eyebrow, .wr-hero, .wr-line, .wr-mark, .wr-title-mid, .wr-summary-head', 1],
];
const ANY = DEPTH.map((d) => d[0]).join(', ');

/**
 * The old card leaves with momentum along the story's direction: each layer gathers speed and is
 * gone at full speed while the card fades. The travel is ADDED to whatever the layer was doing, so a
 * card left mid-entrance carries on from where it was instead of snapping to rest first.
 */
function exit(card: HTMLElement, dir: number, u: number): Animation[] {
  const out = [anim(card, [{ opacity: 1 }, { opacity: 0 }], { duration: EXIT_MS - 140, easing: 'linear', fill: 'forwards' })];
  for (const [sel, rate] of DEPTH) {
    card.querySelectorAll<HTMLElement>(sel).forEach((el) => {
      if (el.parentElement?.closest(ANY)) return;
      const d = (-dir * 14 * u * rate).toFixed(1);
      out.push(anim(el, [{ translate: '0px 0px' }, { translate: `${d}px 0px` }], { duration: EXIT_MS, easing: EXIT, fill: 'forwards', composite: 'add' }));
    });
  }
  return out;
}

export interface Change {
  slot: HTMLElement;
  stage: Stage;
  old: HTMLElement;
  next: HTMLElement;
  fromId: WrappedCardId;
  toId: WrappedCardId;
  /** the next card's palette classes and its shapes' key in `BLOBS` */
  pal: string;
  key: string;
  forward: boolean;
  /** neighbours in this run, so the one match cut applies */
  adjacent: boolean;
  /** a tap point inside the card, or none (a key, the timer, a swipe, a segment) */
  at: { x: number; y: number } | null;
  reduced: boolean;
}

/** run one change of card */
export function runChange(c: Change): Flight {
  const { old, next, slot, stage } = c;
  const w = slot.clientWidth;
  const h = slot.clientHeight;
  const leave: Animation[] = [];
  let fill: Animation | null;
  if (c.reduced) {
    leave.push(anim(next, { opacity: [0, 1] }, { duration: FADE_MS, easing: 'linear', fill: 'backwards' }));
    fill = lay(stage.fills, `wr-bg wr-pal ${c.pal}`, { duration: FADE_MS, easing: 'linear' });
    for (const s of stage.shapes) s.firstElementChild?.replaceChildren();
    shapesTo(stage, c.key, c.pal, null, { duration: FADE_MS, easing: 'linear' });
  } else {
    const dir = c.forward ? 1 : -1;
    leave.push(...exit(old, dir, w / 36));
    // THE ONE MATCH CUT: the standing card's own dot becomes the next card's colour
    const dot = c.forward && c.adjacent && c.fromId === 'standing' && c.toId === 'community' ? old.querySelector<HTMLElement>('.wr-dots .me') : null;
    let from: string;
    if (dot) {
      const b = boxIn(dot, old);
      from = `translate(${(b.x + b.w / 2 - w / 2).toFixed(1)}px, ${(b.y + b.h / 2 - h / 2).toFixed(1)}px) scale(${(b.w / (2 * h)).toFixed(4)})`;
    } else {
      // a soft shape of the next colour comes through from the side the story is going
      const y = c.at ? (c.at.y - h / 2) * 0.6 : 0;
      from = `translate(${(dir * w * 1.05).toFixed(1)}px, ${y.toFixed(1)}px) scale(0.3)`;
    }
    sweep(stage, c.pal, from, { duration: SWEEP_MS });
    fill = lay(stage.fills, `wr-bg wr-pal ${c.pal}`, { duration: FILL_MS, delay: FILL_AT });
    shapesTo(stage, c.key, c.pal, { duration: SHAPES_MS }, { duration: 900, delay: 80 });
  }
  return {
    done: Promise.all([...leave, ...(fill ? [fill] : [])].map((a) => a.finished)),
    finish: () => {
      for (const a of leave) end(a);
    },
    cancel: () => {
      for (const a of leave) a.cancel();
    },
  };
}

// ---- the cold open ----------------------------------------------------------------------------

/**
 * Before the first card, on the dark stage: the DSIM mark and the word rise, the shapes gather
 * round the mark, and then the title's colour BLOOMS out of the mark while the shapes spread to
 * their places and the mark glides to its own place on the title. The title's entrance is already
 * running inside the bloom, so it is one move. `top` is the overlay with the mark; a tap skips it
 * all (`advance`).
 */
export function runCold(top: HTMLElement, title: HTMLElement, stage: Stage, pal: string): Animation[] {
  const out: Animation[] = [];
  const logo = top.querySelector<HTMLElement>('.wr-cold-logo');
  const target = title.querySelector<HTMLElement>('.wr-logo');
  if (!logo) return out;
  const u = title.clientWidth / 36;
  const w = title.clientWidth;
  const h = title.clientHeight;
  const rise = (el: Element, at: number, dy: number, sc = 1): void => {
    const from: Keyframe = { translate: `0px ${(dy * u).toFixed(1)}px` };
    if (sc < 1) from.scale = String(sc);
    out.push(
      anim(el, [{ ...from, offset: 0 }], { duration: 1000, delay: at, easing: OUT, fill: 'backwards' }),
      anim(el, [{ opacity: 0, offset: 0 }], { duration: 560, delay: at, easing: IO, fill: 'backwards' }),
    );
  };
  rise(logo, 40, 2, 0.9);
  top.querySelectorAll('.wr-cold-line').forEach((el, i) => {
    rise(el, 170 + i * 90, 3);
    // and they leave upward as the colour comes
    const leave = { duration: 420, delay: COLD_BLOOM + i * 40, easing: EXIT, fill: 'forwards' } as const;
    out.push(
      anim(el, [{ translate: '0px 0px' }, { translate: `0px ${(-3 * u).toFixed(1)}px` }], { ...leave, composite: 'add' }),
      anim(el, [{ opacity: 1 }, { opacity: 0 }], leave),
    );
  });
  const lb = boxIn(logo, top);
  const cx = lb.x + lb.w / 2;
  const cy = lb.y + lb.h / 2;
  // the shapes gather round the mark in the title's colours, then spread to the title's places
  shapesTo(
    stage,
    'title',
    pal,
    { duration: 1500, delay: COLD_BLOOM },
    { duration: 1100, delay: 0 },
    (k) => `translate(${(cx + (k - 1.5) * 3 * u).toFixed(1)}px, ${(cy + (k % 2 ? 2 : -2) * u).toFixed(1)}px) translate(-50%, -50%) scale(0.3)`,
  );
  // the colour blooms out of the mark
  stage.fills.replaceChildren();
  sweep(stage, pal, `translate(${(cx - w / 2).toFixed(1)}px, ${(cy - h / 2).toFixed(1)}px) scale(${(lb.w / (2 * h)).toFixed(4)})`, {
    duration: SWEEP_MS + 100,
    delay: COLD_BLOOM,
  });
  const fill = lay(stage.fills, `wr-bg wr-pal ${pal}`, { duration: FILL_MS, delay: COLD_BLOOM + 180 });
  if (fill) out.push(fill);
  // the mark glides to its place on the title, where the title's own mark takes over
  if (target) {
    const tb = boxIn(target, title);
    out.push(
      anim(logo, [{ transform: 'none' }, { transform: `translate(${tb.x - lb.x}px, ${tb.y - lb.y}px) scale(${(tb.w / Math.max(1, lb.w)).toFixed(4)})` }], {
        duration: COLD_FLIGHT,
        delay: COLD_BLOOM,
        easing: IO,
        fill: 'forwards',
      }),
      anim(target, { opacity: [0, 0] }, { duration: COLD_END }),
    );
  }
  out.push(anim(top, { opacity: [1, 1] }, { duration: COLD_END }));
  return out;
}

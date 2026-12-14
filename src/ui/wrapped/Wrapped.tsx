import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react';
import { wrappedCards, WRAPPED_YEAR, type WrappedCardId, type WrappedData } from '../../wrapped';
import { fetchWrapped } from '../../net/api';
import { authClient, authEnabled } from '../../lib/authClient';
import { AuthPanel } from '../AuthPanel';
import { CloseGlyph } from '../FriendsPanel';
import { Logo } from '../Logo';
import { cardClass, cardView, Depth, K, Mark, Tiles } from './cards';
import { fmtInt, gameName, gameSplit, headlines } from './format';
import { grainUrl } from './grain';
import { COLD_END, COLD_ENTER, COLD_FLOOD, dwellMs, ENTER_MS, FIRST_MS, HOLD_MS, useReducedMotion, type Box } from './motion';
import { advance, enterCard, recordFigures, runChange, runCold, setPaused, type Flight } from './stage';
import { saveBlob } from '../saveBlob';
import { canShareFiles, drawShareImage, SHARE_FILENAME } from './shareImage';
import { sampleWrapped } from './source';
import './wrapped.css';

/**
 * DSIM WRAPPED — `/<game>/wrapped`: one signed-in player's year as a run of cards, ending on a
 * summary they can save as an image. A LAZY chunk (`App.tsx`); `bundleaudit` routes it to `wrapped`.
 *
 * A full-screen surface outside the shell, like a replay, and a STORY: one card on a centred stage,
 * a progress bar of one segment per card, Close at the top right. A cold open builds the DSIM mark
 * and floods the title card out of it (a tap skips it). A card stays up for its own time (`dwellMs`)
 * and the next floods in (`stage.ts`); the last, the summary, stays. A press held past `HOLD_MS`
 * pauses everything on the page and dims the chrome; the pointer over the page (a mouse) or a
 * keyboard focus ring inside it holds only the progress bar; a hidden tab holds everything. Under
 * reduced motion a change is a short cross-fade and nothing advances. Tap the left third to go back
 * and the rest to go forward (the colour floods from the tap), swipe on touch, the two
 * buttons under the card, ←/→/Space/PageUp/PageDown, and on a pad the buttons (the D-pad and A, like
 * any control), LB/RB (the progress bar is the screen's `data-padnav-sections`) and Y (Next is
 * `data-padnav-primary`; on the summary, Download image is). B and Esc close.
 *
 * THE STAGE IS DARK IN BOTH THEMES, like the field canvas (category 3: `--ds-stage-bg`,
 * `--ds-on-field*`), and every card is a portrait poster on it with a fixed colour field of its
 * own (category 2: `--ds-wr-*`). So nothing on this page themes, the step buttons included: they
 * are `.wr-btn`, styled for the stage, not `.ds-btn`. The summary's Download, Share and Close sit on
 * the stage under the card (in the step row), so the card itself is the clean poster the share
 * image copies.
 *
 * What it reads is `src/wrapped.ts`, and which cards it shows is `wrappedCards` there. On a local
 * host `localStorage['dsim.dev.wrappedSample']` = `full` | `short` draws a sample year instead of
 * asking the server (`source.ts`), which is how the page is captured without a database.
 */

type Load =
  | { kind: 'loading' }
  | { kind: 'signedout' }
  | { kind: 'unavailable' }
  | { kind: 'ok'; data: WrappedData };

export default function Wrapped({ onClose }: { onClose: () => void }) {
  const sample = useMemo(sampleWrapped, []);
  const session = authEnabled && !sample ? authClient!.useSession() : null;
  const userId = session?.data?.user.id ?? null;
  const pending = !!session?.isPending;
  const [load, setLoad] = useState<Load>(() => (sample ? { kind: 'ok', data: sample } : { kind: 'loading' }));
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (sample) return;
    if (!authEnabled) {
      setLoad({ kind: 'unavailable' });
      return;
    }
    if (pending) return;
    if (!userId) {
      setLoad({ kind: 'signedout' });
      return;
    }
    let alive = true;
    setLoad({ kind: 'loading' });
    fetchWrapped(WRAPPED_YEAR).then((r) => {
      if (alive) setLoad(r);
    });
    return () => {
      alive = false;
    };
  }, [sample, pending, userId, attempt]);

  // Esc closes, unless a dialog of its own is open (the sign-in panel closes itself first)
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape' || e.defaultPrevented || document.querySelector('.ds-modal-backdrop')) return;
      e.preventDefault();
      onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // the grain tile is drawn once and handed to the CSS as a custom property
  const stageRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    stageRef.current?.style.setProperty('--wr-grain', grainUrl());
  }, []);

  return (
    <div ref={stageRef} className="wr-stage">
      <h1 className="ds-sr">DSIM Wrapped {WRAPPED_YEAR}</h1>
      {load.kind === 'ok' ? (
        <Player data={load.data} onClose={onClose} />
      ) : (
        <div className="wr-frame">
          <div className="wr-top">
            <div className="wr-progress" aria-hidden="true">
              <span className="wr-seg idle" />
            </div>
            <CloseButton onClose={onClose} />
          </div>
          <div className="wr-card-slot">
            {load.kind === 'loading' && <Skeleton />}
            {load.kind === 'signedout' && <SignedOut />}
            {load.kind === 'unavailable' && <Unavailable onRetry={() => setAttempt((n) => n + 1)} />}
          </div>
          <div className="wr-nav" aria-hidden="true" />
        </div>
      )}
    </div>
  );
}

function CloseButton({ onClose }: { onClose: () => void }) {
  return (
    <button className="wr-btn ghost wr-close" onClick={onClose} aria-label="Close" data-padnav-back>
      <CloseGlyph size={18} />
    </button>
  );
}

/** the card's frame with two quiet blocks where the eyebrow and the hero go */
function Skeleton() {
  return (
    <div className="wr-card wr-skeleton" aria-busy="true">
      <span className="ds-sr">Loading your {WRAPPED_YEAR}…</span>
      <span className="wr-skel eyebrow" aria-hidden="true" />
      <span className="wr-skel hero" aria-hidden="true" />
      <span className="wr-skel line" aria-hidden="true" />
    </div>
  );
}

function SignedOut() {
  const [open, setOpen] = useState(false);
  return (
    <div className="wr-card wr-message">
      <Tiles />
      <Logo size={40} radius={9} />
      <p className="wr-message-text">Sign in to see your {WRAPPED_YEAR}.</p>
      {authEnabled && (
        <button className="wr-btn primary" onClick={() => setOpen(true)}>
          Sign in
        </button>
      )}
      {open && <AuthPanel onClose={() => setOpen(false)} />}
    </div>
  );
}

function Unavailable({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="wr-card wr-message" role="alert">
      <Tiles />
      <p className="wr-message-text">Couldn’t load your {WRAPPED_YEAR}.</p>
      <button className="wr-btn" onClick={onRetry}>
        Retry
      </button>
    </div>
  );
}

/** is this keystroke one a focused control should keep (Space on a button, anything in a field)? */
const controlKeeps = (e: KeyboardEvent, key: string): boolean => {
  const t = e.target as HTMLElement | null;
  if (!t) return false;
  if (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return true;
  return key === ' ' && /^(BUTTON|A|SUMMARY)$/.test(t.tagName);
};

/** a change of card: from, to, and where the colour comes from (a tap point inside the card, or none) */
interface Trans {
  from: number;
  to: number;
  id: number;
  at: { x: number; y: number } | null;
}

/**
 * A card's place in the stack: `on` is the current card, `over` the one flooding in, `out` the one
 * leaving, `pre` the next card, mounted and laid out ahead of time but hidden with its CSS clock
 * held (`.pre`), so a change costs no DOM work at the moment of the tap.
 */
type Place = 'on' | 'over' | 'out' | 'pre';

/** one card in the stack. Its start delay is fixed when it mounts: a delay that changed later would replay its entrance */
function Layer({
  index,
  cards,
  data,
  t0,
  place,
  reduced,
  figs,
  logoRef,
  elRef,
}: {
  index: number;
  cards: WrappedCardId[];
  data: WrappedData;
  t0: number;
  place: Place;
  reduced: boolean;
  figs: Map<string, Box>;
  logoRef: RefObject<HTMLSpanElement>;
  elRef: (el: HTMLDivElement | null) => void;
}) {
  const [delay] = useState(t0);
  const ref = useRef<HTMLDivElement | null>(null);
  const id = cards[index];
  const live = place !== 'pre';
  // the card's script (count-ups, the summary's assembly) starts when it goes on stage, once
  useLayoutEffect(() => {
    const el = ref.current;
    if (!live || reduced || !el || typeof el.animate !== 'function') return;
    return enterCard(el, id, delay, figs);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live]);
  const view = cardView(id, data, <SummaryPoster data={data} pos={index + 1} logoRef={logoRef} />, index + 1);
  return (
    <div
      ref={(el) => {
        ref.current = el;
        elRef(el);
      }}
      className={`wr-card wr-card-${id}${cardClass(id, data)}${place === 'over' ? ' over' : place === 'pre' ? ' pre' : ''}`}
      style={{ '--wr-t0': `${delay}ms` } as CSSProperties}
      aria-hidden={place === 'pre' || place === 'out' || undefined}
    >
      {id !== 'people' && <Depth id={id} />}
      {view.body}
    </div>
  );
}

function Player({ data, onClose }: { data: WrappedData; onClose: () => void }) {
  const cards = useMemo(() => wrappedCards(data), [data]);
  const reduced = useReducedMotion();
  const last = cards.length - 1;
  const [at, setAt] = useState(0);
  const [trans, setTrans] = useState<Trans | null>(null);
  /** the cold open runs once, before the first card, and never under reduced motion */
  const [cold, setCold] = useState(!reduced);
  /** the card now and the change in the air, readable from a callback made before the last change */
  const atRef = useRef(0);
  const transRef = useRef<Trans | null>(null);
  const coldRef = useRef(cold);
  coldRef.current = cold;
  const seq = useRef(0);
  const cardRef = useRef<HTMLElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const fxRef = useRef<HTMLDivElement>(null);
  const morphRef = useRef<HTMLSpanElement>(null);
  const coldBg = useRef<HTMLDivElement>(null);
  const coldTop = useRef<HTMLDivElement>(null);
  const coldStart = useRef(0);
  const els = useRef(new Map<number, HTMLDivElement>());
  /** a card that has been on stage is never reused: leaving bumps its generation, so it remounts fresh */
  const gen = useRef<number[]>([]);
  const flight = useRef<Flight | null>(null);
  /** where each figure stood on its card, for the summary's assembly */
  const figs = useRef(new Map<string, Box>());
  const prog = useRef<Animation | null>(null);

  /** the cold open's skip: everything on the page jumps to where the open ends */
  const skipCold = useCallback((): void => {
    const f = frameRef.current;
    if (!f || !coldRef.current) return;
    advance(f, Math.max(0, COLD_END - (performance.now() - coldStart.current)));
  }, []);

  const go = useCallback(
    (to: number, point: { x: number; y: number } | null = null): void => {
      if (coldRef.current) {
        skipCold();
        return;
      }
      const next = Math.max(0, Math.min(last, to));
      const from = atRef.current;
      if (next === from) return;
      // a change still in the air lands at once, and the card it was leaving is gone
      flight.current?.finish();
      flight.current = null;
      if (transRef.current) gen.current[transRef.current.from] = (gen.current[transRef.current.from] ?? 0) + 1;
      const fromEl = els.current.get(from);
      if (fromEl) recordFigures(fromEl, figs.current);
      const t = { from, to: next, id: ++seq.current, at: point };
      atRef.current = next;
      transRef.current = t;
      setAt(next);
      setTrans(t);
    },
    [last, skipCold],
  );
  const step = useCallback((d: number, point: { x: number; y: number } | null = null): void => go(atRef.current + d, point), [go]);
  const stepRef = useRef(step);
  stepRef.current = step;

  // THE CHANGE (`runChange`): exit, flood, morph, parallax, match cut. It ends when all of it has.
  useLayoutEffect(() => {
    if (!trans) return;
    const old = els.current.get(trans.from);
    const next = els.current.get(trans.to);
    const slot = cardRef.current;
    const fx = fxRef.current;
    const id = trans.id;
    const done = (): void => {
      if (seq.current !== id) return;
      gen.current[trans.from] = (gen.current[trans.from] ?? 0) + 1;
      flight.current = null;
      transRef.current = null;
      setTrans(null);
    };
    if (!old || !next || !slot || !fx || typeof next.animate !== 'function') {
      done();
      return;
    }
    const f = runChange({
      slot,
      fx,
      old,
      next,
      morph: morphRef.current,
      fromId: cards[trans.from],
      toId: cards[trans.to],
      forward: trans.to > trans.from,
      adjacent: Math.abs(trans.to - trans.from) === 1,
      at: trans.at,
      n: trans.to,
      reduced,
    });
    flight.current = f;
    f.done.then(done, () => undefined);
    return () => f.cancel();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trans]);

  // THE COLD OPEN (`runCold`), once, before the first card
  useLayoutEffect(() => {
    if (!cold) return;
    const title = els.current.get(0);
    const bg = coldBg.current;
    const top = coldTop.current;
    if (!title || !bg || !top || typeof title.animate !== 'function') {
      setCold(false);
      return;
    }
    coldStart.current = performance.now();
    const list = runCold(bg, top, title);
    Promise.all(list.map((a) => a.finished)).then(
      () => setCold(false),
      () => undefined,
    );
    return () => {
      for (const a of list) a.cancel();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cold]);

  // PAUSES. Hard: a press held past `HOLD_MS`, a hidden tab; every animation on the page holds.
  // Soft: the pointer over the page (a mouse only), a keyboard focus ring inside it; only the
  // progress bar holds, so nothing advances while somebody is reading or about to click.
  const [hold, setHold] = useState(false);
  const [hover, setHover] = useState(false);
  const [focused, setFocused] = useState(false);
  const [hidden, setHidden] = useState(() => typeof document !== 'undefined' && document.visibilityState === 'hidden');
  useEffect(() => {
    const on = (): void => setHidden(document.visibilityState === 'hidden');
    document.addEventListener('visibilitychange', on);
    return () => document.removeEventListener('visibilitychange', on);
  }, []);
  const syncFocus = useCallback((): void => {
    const a = document.activeElement as HTMLElement | null;
    let ring = false;
    try {
      ring = !!a && !!frameRef.current?.contains(a) && a !== cardRef.current && a.matches(':focus-visible');
    } catch {
      ring = false;
    }
    setFocused(ring);
  }, []);

  /** where a press began; a hold or a swipe is not a tap, and its click is dropped */
  const press = useRef<{ x: number; y: number } | null>(null);
  const held = useRef(false);
  const holdTimer = useRef(0);
  const swallow = useRef(false);
  useEffect(() => {
    const up = (e: PointerEvent): void => {
      const p = press.current;
      if (!p) return;
      press.current = null;
      window.clearTimeout(holdTimer.current);
      if (held.current) swallow.current = true;
      held.current = false;
      setHold(false);
      const dx = e.clientX - p.x;
      const dy = e.clientY - p.y;
      if (e.type === 'pointerup' && Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.4) {
        swallow.current = true;
        step(dx < 0 ? 1 : -1);
      } else if (Math.hypot(dx, dy) > 16) {
        swallow.current = true;
      }
    };
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    return () => {
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      window.clearTimeout(holdTimer.current);
    };
  }, [step]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
      if (document.querySelector('.ds-modal-backdrop')) return;
      const k = e.key;
      if (controlKeeps(e, k)) return;
      if (k === 'ArrowRight' || k === 'PageDown' || (k === ' ' && !e.shiftKey)) {
        e.preventDefault();
        step(1);
      } else if (k === 'ArrowLeft' || k === 'PageUp' || (k === ' ' && e.shiftKey)) {
        e.preventDefault();
        step(-1);
      } else if (k === 'Home') {
        e.preventDefault();
        go(0);
      } else if (k === 'End') {
        e.preventDefault();
        go(last);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go, step, last]);

  // the stage takes focus once, so the keys work and a screen reader starts on the card
  useEffect(() => {
    cardRef.current?.focus({ preventScroll: true });
  }, []);

  /** the summary's DSIM mark, which the share image copies (`drawShareImage`), so the image cannot drift from `<Logo>` */
  const logoRef = useRef<HTMLSpanElement>(null);
  const id = cards[at];
  const summary = id === 'summary';
  const view = cardView(id, data, null, at + 1);
  const views = useMemo(() => cards.map((c) => cardView(c, data, null).label), [cards, data]);
  const dwell = dwellMs(id, !!data.rival && !!data.partner);
  const timed = !reduced && !summary && dwell > 0;

  // THE PROGRESS BAR: one Web Animation per card, so a pause holds it like everything else; it
  // advances the story when it ends. On the first card it waits for the cold open's flood.
  const fillRef = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const el = fillRef.current;
    prog.current = null;
    if (!el || !timed || typeof el.animate !== 'function') return;
    const a = el.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], {
      duration: dwell,
      delay: coldRef.current ? COLD_FLOOD : 0,
      easing: 'linear',
      fill: 'both',
    });
    a.onfinish = () => stepRef.current(1);
    prog.current = a;
    return () => {
      a.onfinish = null;
      a.cancel();
    };
  }, [at, timed, dwell]);

  // one path for every pause: each render, over every animation on the page
  useLayoutEffect(() => {
    if (frameRef.current) setPaused(frameRef.current, hold || hidden, hover || focused ? prog.current : null);
  });

  /** the left third of the card goes back, the rest forward, the colour coming from the tap; a control inside keeps its click */
  const onCardClick = (e: ReactMouseEvent<HTMLElement>): void => {
    if (swallow.current) {
      swallow.current = false;
      return;
    }
    if ((e.target as HTMLElement).closest('button, a, input, select, textarea, label')) return;
    if (coldRef.current) {
      skipCold();
      return;
    }
    const r = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - r.left;
    step(x / r.width < 1 / 3 ? -1 : 1, { x, y: e.clientY - r.top });
  };
  const onCardDown = (e: ReactPointerEvent<HTMLElement>): void => {
    swallow.current = false;
    if ((e.target as HTMLElement).closest('button, a, input, select, textarea, label')) return;
    press.current = { x: e.clientX, y: e.clientY };
    held.current = false;
    window.clearTimeout(holdTimer.current);
    holdTimer.current = window.setTimeout(() => {
      held.current = true;
      setHold(true);
    }, HOLD_MS);
  };

  // the stack: the card now, the one it is changing from, and the next one waiting off-stage. The
  // next one is built once a change has landed, never on the tap itself
  const order = new Set<number>([at]);
  if (trans) order.add(trans.from);
  else if (at < last) order.add(at + 1);
  const stack = [...order].sort((a, b) => a - b).map((i) => ({
    i,
    place: (trans && i === trans.from ? 'out' : i === at ? (trans ? 'over' : 'on') : 'pre') as Place,
  }));
  const toId = trans ? cards[trans.to] : null;

  return (
    <div
      ref={frameRef}
      className={`wr-frame${hold ? ' held' : ''}`}
      onPointerEnter={(e) => setHover(e.pointerType === 'mouse' && window.matchMedia('(hover: hover) and (pointer: fine)').matches)}
      onPointerLeave={() => setHover(false)}
      onFocus={syncFocus}
      onBlur={() => window.setTimeout(syncFocus, 0)}
    >
      <div className="wr-top">
        <div className="wr-progress" role="group" aria-label="Cards" data-padnav-sections>
          {cards.map((c, i) => (
            <button
              key={c}
              className={`wr-seg${i < at ? ' done' : ''}${i === at ? ' on' : ''}${i === at && !timed ? ' still' : ''}`}
              aria-label={`${i + 1} of ${cards.length}: ${views[i]}`}
              aria-current={i === at ? 'step' : undefined}
              onClick={() => go(i)}
            >
              {i === at && timed && <span ref={fillRef} className="wr-fill" />}
            </button>
          ))}
        </div>
        <CloseButton onClose={onClose} />
      </div>

      {/* the focus target stays put while the cards inside it come and go, so focus is never dropped */}
      <section
        ref={cardRef}
        className="wr-card-slot"
        tabIndex={-1}
        aria-roledescription="card"
        aria-label={`${at + 1} of ${cards.length}: ${view.label}`}
        onClick={onCardClick}
        onPointerDown={onCardDown}
      >
        {cold && <div ref={coldBg} className="wr-cold" aria-hidden="true" />}
        {stack.map((l) => (
          <Layer
            key={`${l.i}:${gen.current[l.i] ?? 0}`}
            index={l.i}
            cards={cards}
            data={data}
            t0={l.place === 'pre' || trans ? ENTER_MS : cold ? COLD_ENTER : FIRST_MS}
            place={l.place}
            reduced={reduced}
            figs={figs.current}
            logoRef={logoRef}
            elRef={(el) => {
              if (el) els.current.set(l.i, el);
              else if (els.current.get(l.i)?.isConnected === false) els.current.delete(l.i);
            }}
          />
        ))}
        {/* the colour morph: the next card's field at half strength, a step ahead of its flood */}
        {trans && toId && !reduced && <span ref={morphRef} className={`wr-card wr-morph wr-card-${toId}${cardClass(toId, data)}`} aria-hidden="true" />}
        <div ref={fxRef} className="wr-fx" aria-hidden="true" />
        {cold && (
          <div ref={coldTop} className="wr-cold-top" aria-hidden="true">
            <span className="wr-cold-mark">
              <span className="wr-cold-tiles">
                <i />
                <i />
                <i />
                <i />
              </span>
              <span className="wr-cold-logo">
                <Logo size={64} radius={14} />
              </span>
            </span>
            <span className="wr-cold-line wr-cold-word">
              <span>DSIM</span>
            </span>
            <span className="wr-cold-line wr-cold-year ds-num">
              <span>{data.year}</span>
            </span>
          </div>
        )}
      </section>
      <p className="ds-sr" aria-live="polite">
        {/* a middot is a pause on screen and a symbol name to some readers */}
        {`${at + 1} of ${cards.length}. ${view.speech.replace(/ · /g, ', ')}`}
      </p>

      {/* the step row; on the summary its middle and its Next are the summary's actions */}
      <div className="wr-nav">
        <button className="wr-btn wr-step" onClick={() => step(-1)} disabled={at === 0} aria-label="Previous card">
          <span aria-hidden="true">←</span>
        </button>
        {summary ? (
          <SummaryActions data={data} logoRef={logoRef} onClose={onClose} />
        ) : (
          <>
            <span className="wr-count ds-num" aria-hidden="true">
              {String(at + 1).padStart(2, '0')} / {String(cards.length).padStart(2, '0')}
            </span>
            <button className="wr-btn wr-step" onClick={() => step(1)} disabled={at === last} aria-label="Next card" data-padnav-primary>
              <span aria-hidden="true">→</span>
            </button>
          </>
        )}
      </div>
    </div>
  );
}

/** which card a summary value was first shown on, so it can assemble from there (`data-wr-src` in `cards.tsx`) */
const SOURCES: Record<string, string> = {
  Time: 'time',
  Matches: 'matches',
  'Top game': 'top',
  Ranked: 'ranked',
  Standing: 'standing',
  'Practice runs': 'practice',
  'Active days': 'days',
};
const sourceOf = (label: string): string | undefined => (label.startsWith('Best') ? 'best' : SOURCES[label]);

/** the summary card: the share image's composition, as a poster inside the card */
function SummaryPoster({ data, pos, logoRef }: { data: WrappedData; pos: number; logoRef: RefObject<HTMLSpanElement> }) {
  const items = headlines(data);
  const split = gameSplit(data);
  const total = split.reduce((n, g) => n + g.matches, 0);
  return (
    <div className={`wr-summary${data.handle.length <= 14 ? ' roomy' : ''}`}>
      <Tiles />
      <Mark logoRef={logoRef} />
      <div className="wr-summary-head">
        <h2 className="wr-eyebrow">
          <span className="wr-idx ds-num" aria-hidden="true">
            {String(pos).padStart(2, '0')}
            <span className="wr-sep"> · </span>
          </span>
          <K text={`Your ${data.year}`} />
        </h2>
        <p className="wr-year sum ds-num" aria-hidden="true">
          {(data.handle.length <= 14 ? [String(data.year).slice(0, 2), String(data.year).slice(2)] : [String(data.year)]).map((ln, i) => (
            <span key={i} className="wr-yl">
              <span className="wr-yli" style={{ '--wr-w': i } as CSSProperties}>
                {ln}
              </span>
            </span>
          ))}
        </p>
        <p className="wr-name">
          <K text={data.handle} />
        </p>
        {data.username && <p className="wr-user ds-num">@{data.username}</p>}
      </div>
      <dl className="wr-grid">
        {items.map((it, i) => (
          <div key={it.label} style={{ '--wr-i': i } as CSSProperties}>
            <dt>{it.label}</dt>
            <dd className="ds-num" data-wr-src={sourceOf(it.label)}>
              {it.value}
            </dd>
          </div>
        ))}
      </dl>
      <div className="wr-summary-foot">
        {total > 0 && (
          <span className="wr-strip" role="img" aria-label={split.map((g) => `${gameName(g.game)} ${fmtInt(g.matches)}`).join(', ')}>
            {split.map((g, i) => (
              <span key={g.game} className={`wr-strip-seg wr-on-${g.game}`} style={{ '--wr-v': g.matches / total, '--wr-i': i } as CSSProperties} />
            ))}
          </span>
        )}
        <span className="wr-url ds-num">playdsim.com</span>
      </div>
      {/* one sweep of light across the finished poster, then nothing moves */}
      <span className="wr-shimmer" aria-hidden="true" />
    </div>
  );
}

/** the summary's actions, on the stage under the card */
function SummaryActions({ data, logoRef, onClose }: { data: WrappedData; logoRef: RefObject<HTMLSpanElement>; onClose: () => void }) {
  const [busy, setBusy] = useState<'download' | 'share' | null>(null);
  const [failed, setFailed] = useState(false);
  const [shareable] = useState(canShareFiles);

  const image = async (): Promise<Blob> => drawShareImage(data, logoRef.current?.querySelector('svg') ?? null);

  const download = async (): Promise<void> => {
    setBusy('download');
    setFailed(false);
    try {
      saveBlob(await image(), SHARE_FILENAME);
    } catch (e) {
      console.warn('[wrapped] image', e);
      setFailed(true);
    } finally {
      setBusy(null);
    }
  };
  const share = async (): Promise<void> => {
    setBusy('share');
    setFailed(false);
    try {
      const file = new File([await image()], SHARE_FILENAME, { type: 'image/png' });
      await navigator.share({ files: [file], title: `My ${data.year} on DSIM` });
    } catch (e) {
      // the share sheet closed without sharing: not a failure
      if (!(e instanceof DOMException && e.name === 'AbortError')) {
        console.warn('[wrapped] share', e);
        setFailed(true);
      }
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="wr-actions">
      {failed && (
        <p className="wr-fail" role="alert">
          Couldn’t make the image. Try again.
        </p>
      )}
      <button
        className={`wr-btn primary${busy === 'download' ? ' busy' : ''}`}
        onClick={download}
        disabled={busy !== null}
        aria-busy={busy === 'download'}
        data-padnav-primary
      >
        Download image
      </button>
      {shareable && (
        <button className={`wr-btn${busy === 'share' ? ' busy' : ''}`} onClick={share} disabled={busy !== null} aria-busy={busy === 'share'}>
          Share
        </button>
      )}
      <button className="wr-btn ghost" onClick={onClose}>
        Close
      </button>
    </div>
  );
}

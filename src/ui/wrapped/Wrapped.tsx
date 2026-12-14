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
import { cardClass, cardView, K, Mark, Tiles } from './cards';
import { fmtInt, gameName, gameSplit, headlines } from './format';
import { dwellMs, ENTER_MS, FIRST_MS, FLOOD_EASE, FLOOD_MS, floodShape, useReducedMotion } from './motion';
import { saveBlob } from '../saveBlob';
import { canShareFiles, drawShareImage, SHARE_FILENAME } from './shareImage';
import { sampleWrapped } from './source';
import './wrapped.css';

/**
 * DSIM WRAPPED — `/<game>/wrapped`: one signed-in player's year as a run of cards, ending on a
 * summary they can save as an image. A LAZY chunk (`App.tsx`); `bundleaudit` routes it to `wrapped`.
 *
 * A full-screen surface outside the shell, like a replay, and a STORY: one card on a centred stage,
 * a progress bar of one segment per card, Close at the top right. A card stays up for its own time
 * (`dwellMs`) and the next floods in from a shape (`floodShape`); the last, the summary, stays.
 * Auto-advance pauses while a press is held on the card, the pointer is over the page (a mouse), a
 * keyboard focus ring is inside it, or the tab is hidden; under reduced motion there is no flood and
 * nothing advances. Tap the left third to go back and the rest to go forward, swipe on touch, the two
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

  return (
    <div className="wr-stage">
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

/** a transition between two cards: the colour of the later-numbered one floods over, or back off, the other */
interface Trans {
  from: number;
  to: number;
  id: number;
}

/** one card in the stack. Its start delay is fixed when it mounts: a delay that changed later would replay its entrance */
function Layer({
  index,
  cards,
  data,
  t0,
  over,
  hidden,
  logoRef,
  elRef,
}: {
  index: number;
  cards: WrappedCardId[];
  data: WrappedData;
  t0: number;
  over: boolean;
  hidden: boolean;
  logoRef: RefObject<HTMLSpanElement>;
  elRef: (el: HTMLDivElement | null) => void;
}) {
  const [delay] = useState(t0);
  const id = cards[index];
  const view = cardView(id, data, <SummaryPoster data={data} pos={index + 1} logoRef={logoRef} />, index + 1);
  return (
    <div
      ref={elRef}
      className={`wr-card wr-card-${id}${cardClass(id, data)}${over ? ' over' : ''}`}
      style={{ '--wr-t0': `${delay}ms` } as CSSProperties}
      aria-hidden={hidden || undefined}
    >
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
  /** the card now, readable from a callback that was made before the last change */
  const atRef = useRef(0);
  const seq = useRef(0);
  const cardRef = useRef<HTMLElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const els = useRef(new Map<number, HTMLDivElement>());

  const go = useCallback(
    (to: number): void => {
      const next = Math.max(0, Math.min(last, to));
      const from = atRef.current;
      if (next === from) return;
      atRef.current = next;
      setAt(next);
      setTrans(reduced ? null : { from, to: next, id: ++seq.current });
    },
    [last, reduced],
  );
  const step = useCallback((d: number): void => go(atRef.current + d), [go]);

  // the flood: the later-numbered card of the two grows its colour from a shape (forward) or takes it
  // back into the shape (going back); the card under it sinks a little. `clip-path` and `transform` only.
  useLayoutEffect(() => {
    if (!trans) return;
    const forward = trans.to > trans.from;
    const overI = forward ? trans.to : trans.from;
    const top = els.current.get(overI);
    const under = els.current.get(forward ? trans.from : trans.to);
    if (!top || !under || typeof top.animate !== 'function') {
      setTrans(null);
      return;
    }
    const { from, to } = floodShape(overI);
    const timing = { duration: FLOOD_MS, easing: FLOOD_EASE, fill: 'both' } as const;
    const a = top.animate({ clipPath: forward ? [from, to] : [to, from] }, timing);
    const b = under.animate({ transform: forward ? ['scale(1)', 'scale(0.94)'] : ['scale(0.94)', 'scale(1)'] }, timing);
    const id = trans.id;
    a.finished.then(
      () => {
        if (seq.current === id) setTrans(null);
      },
      () => undefined,
    );
    return () => {
      a.cancel();
      b.cancel();
    };
  }, [trans]);

  // PAUSES: a press held on the card, the pointer over the page (a mouse only), a keyboard focus ring
  // inside it, a hidden tab. The progress bar is a CSS animation, so pausing it is `animation-play-state`.
  const [hold, setHold] = useState(false);
  const [hover, setHover] = useState(false);
  const [focused, setFocused] = useState(false);
  const [hidden, setHidden] = useState(() => typeof document !== 'undefined' && document.visibilityState === 'hidden');
  const paused = hold || hover || focused || hidden;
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

  /** where a press began; a long press or a swipe is not a tap, and its click is dropped */
  const press = useRef<{ x: number; y: number; t: number } | null>(null);
  const swallow = useRef(false);
  useEffect(() => {
    const up = (e: PointerEvent): void => {
      const p = press.current;
      if (!p) return;
      press.current = null;
      setHold(false);
      const dx = e.clientX - p.x;
      const dy = e.clientY - p.y;
      if (e.type === 'pointerup' && Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.4) {
        swallow.current = true;
        step(dx < 0 ? 1 : -1);
      } else if (performance.now() - p.t > 350 || Math.hypot(dx, dy) > 16) {
        swallow.current = true;
      }
    };
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    return () => {
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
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

  /** the left third of the card goes back, the rest forward; a control inside it keeps its click */
  const onCardClick = (e: ReactMouseEvent<HTMLElement>): void => {
    if (swallow.current) {
      swallow.current = false;
      return;
    }
    if ((e.target as HTMLElement).closest('button, a, input, select, textarea, label')) return;
    const r = e.currentTarget.getBoundingClientRect();
    step((e.clientX - r.left) / r.width < 1 / 3 ? -1 : 1);
  };
  const onCardDown = (e: ReactPointerEvent<HTMLElement>): void => {
    swallow.current = false;
    if ((e.target as HTMLElement).closest('button, a, input, select, textarea, label')) return;
    press.current = { x: e.clientX, y: e.clientY, t: performance.now() };
    setHold(true);
  };

  // the stack: one card, or two while it floods (the later-numbered on top)
  const stack: { i: number; over: boolean }[] = trans
    ? trans.to > trans.from
      ? [{ i: trans.from, over: false }, { i: trans.to, over: true }]
      : [{ i: trans.to, over: false }, { i: trans.from, over: true }]
    : [{ i: at, over: false }];
  const dwell = dwellMs(id, !!data.rival && !!data.partner);
  const timed = !reduced && !summary && dwell > 0;

  return (
    <div
      ref={frameRef}
      className={`wr-frame${paused ? ' paused' : ''}`}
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
              {i === at && timed && <span className="wr-fill" style={{ '--wr-ms': `${dwell}ms` } as CSSProperties} onAnimationEnd={() => step(1)} />}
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
        {stack.map((l) => (
          <Layer
            key={l.i}
            index={l.i}
            cards={cards}
            data={data}
            t0={trans && l.i === trans.to ? ENTER_MS : FIRST_MS}
            over={l.over}
            hidden={!!trans && l.i !== trans.to}
            logoRef={logoRef}
            elRef={(el) => {
              if (el) els.current.set(l.i, el);
              else els.current.delete(l.i);
            }}
          />
        ))}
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
            <dd className="ds-num">{it.value}</dd>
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

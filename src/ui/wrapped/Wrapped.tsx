import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent as ReactMouseEvent, type RefObject } from 'react';
import { wrappedCards, WRAPPED_YEAR, type WrappedData } from '../../wrapped';
import { fetchWrapped } from '../../net/api';
import { authClient, authEnabled } from '../../lib/authClient';
import { AuthPanel } from '../AuthPanel';
import { CloseGlyph } from '../FriendsPanel';
import { Logo } from '../Logo';
import { cardClass, cardView, Mark, Tiles } from './cards';
import { fmtInt, gameName, gameSplit, headlines } from './format';
import { useReducedMotion } from './motion';
import { saveBlob } from '../saveBlob';
import { canShareFiles, drawShareImage, SHARE_FILENAME } from './shareImage';
import { sampleWrapped } from './source';
import './wrapped.css';

/**
 * DSIM WRAPPED — `/<game>/wrapped`: one signed-in player's year as a run of cards, ending on a
 * summary they can save as an image. A LAZY chunk (`App.tsx`); `bundleaudit` routes it to `wrapped`.
 *
 * A full-screen surface outside the shell, like a replay: one card on a centred stage, a progress
 * bar of one segment per card, Close at the top right. Previous and next by the left and right of
 * the card, the two buttons under it, ←/→/Space/PageUp/PageDown, and on a pad by the buttons (the
 * D-pad and A, like any control), LB/RB (the progress bar is the screen's `data-padnav-sections`) and
 * Y (Next is `data-padnav-primary`; on the summary, Download image is). B and Esc close. Nothing
 * advances on its own.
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

function Player({ data, onClose }: { data: WrappedData; onClose: () => void }) {
  const cards = useMemo(() => wrappedCards(data), [data]);
  const [at, setAt] = useState(0);
  const reduced = useReducedMotion();
  /** cards already shown: a hero counts up the first time only */
  const seen = useRef(new Set<number>());
  const cardRef = useRef<HTMLElement>(null);
  const last = cards.length - 1;

  const go = useCallback(
    (to: number): void => {
      const next = Math.max(0, Math.min(last, to));
      if (next === at) return;
      setAt(next);
    },
    [at, last],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
      if (document.querySelector('.ds-modal-backdrop')) return;
      const k = e.key;
      if (controlKeeps(e, k)) return;
      if (k === 'ArrowRight' || k === 'PageDown' || (k === ' ' && !e.shiftKey)) {
        e.preventDefault();
        go(at + 1);
      } else if (k === 'ArrowLeft' || k === 'PageUp' || (k === ' ' && e.shiftKey)) {
        e.preventDefault();
        go(at - 1);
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
  }, [at, go, last]);

  // the stage takes focus once, so the keys work and a screen reader starts on the card
  useEffect(() => {
    cardRef.current?.focus({ preventScroll: true });
  }, []);

  const id = cards[at];
  const run = !reduced && !seen.current.has(at);
  useEffect(() => {
    seen.current.add(at);
  }, [at]);

  /** the summary's DSIM mark, which the share image copies (`drawShareImage`), so the image cannot drift from `<Logo>` */
  const logoRef = useRef<HTMLSpanElement>(null);
  const summary = id === 'summary';
  const view = cardView(id, data, run, <SummaryPoster data={data} pos={at + 1} logoRef={logoRef} />, at + 1);
  const views = useMemo(() => cards.map((c) => cardView(c, data, false, null).label), [cards, data]);

  /** the left third of the card goes back, the rest forward; a control inside it keeps its click */
  const onCardClick = (e: ReactMouseEvent<HTMLDivElement>): void => {
    if ((e.target as HTMLElement).closest('button, a, input, select, textarea, label')) return;
    const r = e.currentTarget.getBoundingClientRect();
    go((e.clientX - r.left) / r.width < 1 / 3 ? at - 1 : at + 1);
  };

  return (
    <div className="wr-frame">
      <div className="wr-top">
        <div className="wr-progress" role="group" aria-label="Cards" data-padnav-sections>
          {cards.map((c, i) => (
            <button
              key={c}
              className={`wr-seg${i < at ? ' done' : ''}${i === at ? ' on' : ''}`}
              aria-label={`${i + 1} of ${cards.length}: ${views[i]}`}
              aria-current={i === at ? 'step' : undefined}
              onClick={() => go(i)}
            />
          ))}
        </div>
        <CloseButton onClose={onClose} />
      </div>

      {/* the focus target stays put while the card inside it is replaced, so focus is never dropped */}
      <section
        ref={cardRef}
        className="wr-card-slot"
        tabIndex={-1}
        aria-roledescription="card"
        aria-label={`${at + 1} of ${cards.length}: ${view.label}`}
      >
        <div
          key={at}
          className={`wr-card wr-card-${id}${cardClass(id, data)}${run ? ' run' : ''}${reduced ? '' : ' in'}`}
          onClick={onCardClick}
        >
          {view.body}
        </div>
      </section>
      <p className="ds-sr" aria-live="polite">
        {/* a middot is a pause on screen and a symbol name to some readers */}
        {`${at + 1} of ${cards.length}. ${view.speech.replace(/ · /g, ', ')}`}
      </p>

      {/* the step row; on the summary its middle and its Next are the summary's actions */}
      <div className="wr-nav">
        <button className="wr-btn wr-step" onClick={() => go(at - 1)} disabled={at === 0} aria-label="Previous card">
          <span aria-hidden="true">←</span>
        </button>
        {summary ? (
          <SummaryActions data={data} logoRef={logoRef} onClose={onClose} />
        ) : (
          <>
            <span className="wr-count ds-num" aria-hidden="true">
              {String(at + 1).padStart(2, '0')} / {String(cards.length).padStart(2, '0')}
            </span>
            <button className="wr-btn wr-step" onClick={() => go(at + 1)} disabled={at === last} aria-label="Next card" data-padnav-primary>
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
    <div className="wr-summary">
      <Tiles />
      <Mark logoRef={logoRef} />
      <div className="wr-summary-head">
        <h2 className="wr-eyebrow">
          <span className="wr-idx ds-num" aria-hidden="true">
            {String(pos).padStart(2, '0')}
            <span className="wr-sep"> · </span>
          </span>
          Your {data.year}
        </h2>
        <p className="wr-year sum ds-num" aria-hidden="true">
          {data.year}
        </p>
        <p className="wr-name">{data.handle}</p>
        {data.username && <p className="wr-user ds-num">@{data.username}</p>}
      </div>
      <dl className="wr-grid">
        {items.map((it) => (
          <div key={it.label}>
            <dt>{it.label}</dt>
            <dd className="ds-num">{it.value}</dd>
          </div>
        ))}
      </dl>
      <div className="wr-summary-foot">
        {total > 0 && (
          <span className="wr-strip" role="img" aria-label={split.map((g) => `${gameName(g.game)} ${fmtInt(g.matches)}`).join(', ')}>
            {split.map((g) => (
              <span key={g.game} className={`wr-strip-seg wr-on-${g.game}`} style={{ '--wr-v': g.matches / total } as CSSProperties} />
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

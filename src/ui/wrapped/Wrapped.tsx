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
import { CloseGlyph } from '../CloseGlyph';
import { Logo } from '../Logo';
import { cardClass, cardView, FieldMat, Mark } from './cards';
import { leadOf } from './leads';
import { fmtInt, gameName, gameSplit, headlines } from './format';
import { grainUrl } from './grain';
import { COLD_BLOOM, COLD_DOWNBEAT, COLD_END, COLD_ENTER, dwellMs, ENTER_MS, FIRST_MS, HOLD_MS, SHAPES, useReducedMotion } from './motion';
import {
  advance,
  enterCard,
  looseShapes,
  runChange,
  runCold,
  setPaused,
  stageAt,
  stageOf,
  stillShapes,
  SUMMARY_SETTLED,
  type Entrance,
  type Flight,
  type Stage,
} from './stage';
import { saveBlob } from '../saveBlob';
import { canShareFiles, drawCardImage, drawShareImage, SHARE_FILENAME } from './shareImage';
import { inDiscordActivity } from '../../net/discordActivity';
import { useHeldUpright, useIsPhone } from '../device';
import { sampleWrapped } from './source';
import { createSoundtrack, type Soundtrack } from './soundtrack';
import { barMs, nextBar, scoreData, type Grid } from './tempo';
import { loadSettings } from '../../settings';
import { WRAPPED_SOUND_KEY } from '../../storageKeys';
import './wrapped.css';

/**
 * DSIM WRAPPED — `/<game>/wrapped`: one signed-in player's year as a run of cards, ending on a
 * summary they can save as an image. A LAZY chunk (`App.tsx`); `bundleaudit` routes it to `wrapped`.
 *
 * A full-screen surface outside the shell, like a replay, and a STORY: one card on a centred stage,
 * a progress bar of one segment per card, Close at the top right. A cold open raises the DSIM mark
 * and blooms the title card out of it (a tap skips it). A card stays up for its own time (`dwellMs`)
 * and the story moves on to the next (`stage.ts`); the last, the summary, stays. A press held past `HOLD_MS`
 * pauses everything on the page and dims the chrome; the pointer over the page (a mouse) or a
 * keyboard focus ring inside it holds only the progress bar; a hidden tab holds everything. Under
 * reduced motion a change is a short cross-fade and nothing advances. Tap the left third to go back
 * and the rest to go forward, swipe on touch, the two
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
 * THE MUSIC (`soundtrack.ts`, `score.ts`) is a cue per card, and the timer keeps each card's own
 * bars (`tempo.ts`): a card's change is its cue's first downbeat (the cold open's is the title
 * arriving), the timer's changes land on bar lines (`alignToBar`), and a tap changes the card and the
 * cue at once. A press held muffles it,
 * a hidden tab silences it, the switch beside Close turns it off (remembered). Where the browser
 * will not start sound without a gesture, the cold open waits for the first tap.
 *
 * ON A PHONE IT IS AN INSTAGRAM STORY (owner, 2026-12-26; `story`, the `.story` rules in the sheet): the
 * card fills the screen, no step buttons, a hold hides everything but the card, a swipe down closes, a
 * pause button, and Share on every card (`StoryShare`). Tablets and desktops are unchanged.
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
  const story = useIsPhone() && !inDiscordActivity();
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
    <div ref={stageRef} className={story ? 'wr-stage story' : 'wr-stage'}>
      <h1 className="ds-sr">DSIM Wrapped {WRAPPED_YEAR}</h1>
      {load.kind === 'ok' ? (
        <Player data={load.data} story={story} onClose={onClose} />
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

/** the sound switch beside Close */
function SoundButton({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  return (
    <button className="wr-btn ghost wr-sound" onClick={onToggle} aria-label="Sound" aria-pressed={on}>
      <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 7.5h3l4-3.5v12l-4-3.5H3z" fill="currentColor" />
        {on ? <path d="M13.2 7.2a4 4 0 0 1 0 5.6M15.4 5a7 7 0 0 1 0 10" /> : <path d="M13.5 7.5l5 5M18.5 7.5l-5 5" />}
      </svg>
    </button>
  );
}

const readSound = (): boolean => {
  try {
    return localStorage.getItem(WRAPPED_SOUND_KEY) !== 'off';
  } catch {
    return true;
  }
};
const saveSound = (on: boolean): void => {
  try {
    if (on) localStorage.removeItem(WRAPPED_SOUND_KEY);
    else localStorage.setItem(WRAPPED_SOUND_KEY, 'off');
  } catch {
    /* the switch still applies to this visit */
  }
};
/** the app's own master volume (Settings), so the page is never louder than the game */
const masterVolume = (): number => {
  try {
    return loadSettings().audio.volume.master;
  } catch {
    return 1;
  }
};

/**
 * Keep a running progress bar's end on a bar line: the nearest one from 150 ms before where it would
 * end (a card that started a frame or two after its bar keeps its length), reached by slowing it, or
 * by a nudge of at most 150 ms. It ends a frame early, so the change it makes is drawn on the bar.
 * Returns that bar line.
 */
const ALIGN_EARLY_MS = 150;
const FRAME_MS = 16;
function alignToBar(a: Animation, g: Grid): number | null {
  if (a.playState !== 'running' || !Number.isFinite(g.origin)) return null;
  const t = a.currentTime;
  const end = a.effect?.getComputedTiming().endTime;
  if (typeof t !== 'number' || typeof end !== 'number' || !Number.isFinite(end)) return null;
  const left = end - t;
  if (left <= 0) return null;
  const now = performance.now();
  const bar = nextBar(g, now + left - ALIGN_EARLY_MS);
  const rate = Math.min(left / Math.max(1, bar - FRAME_MS - now), 1.05);
  if (Math.abs(a.playbackRate - rate) > 0.002) a.updatePlaybackRate(rate);
  return bar;
}

/** keys the story steps on: the press that starts the sound is not also a step */
const STEP_KEYS = new Set(['ArrowRight', 'ArrowLeft', 'PageDown', 'PageUp', ' ', 'Home', 'End']);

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
 * A card's place in the stack: `on` is the current card, `over` the one arriving, `out` the one
 * leaving, `pre` the next card, mounted and laid out ahead of time but hidden, so a change costs no
 * DOM work at the moment of the tap. A card is only its CONTENT: its colour field and its soft
 * shapes are the stage's (`World`), which outlives every card.
 */
type Place = 'on' | 'over' | 'out' | 'pre';

/** a card's palette classes, for the stage's field and shapes */
const palette = (id: WrappedCardId, d: WrappedData): string => `wr-card-${id}${cardClass(id, d)}`;
/** which shapes a card has (`BLOBS`) */
const shapeKey = (id: WrappedCardId): string => id;

/** one card in the stack. Its start delay is fixed when it mounts: a delay that changed later would replay its entrance */
function Layer({
  index,
  cards,
  data,
  t0,
  dir,
  place,
  reduced,
  logoRef,
  elRef,
  onEntrance,
}: {
  index: number;
  cards: WrappedCardId[];
  data: WrappedData;
  t0: number;
  /** the story's direction as this card goes on stage: 1 forward, -1 back, 0 neither */
  dir: number;
  place: Place;
  reduced: boolean;
  logoRef: RefObject<HTMLSpanElement>;
  elRef: (el: HTMLDivElement | null) => void;
  /** the running entrance, so a first tap during the lead-in can land it */
  onEntrance: (e: Entrance, on: boolean) => void;
}) {
  const [delay] = useState(t0);
  const ref = useRef<HTMLDivElement | null>(null);
  const id = cards[index];
  const live = place !== 'pre';
  // the card's entrance starts when it goes on stage, once
  useLayoutEffect(() => {
    const el = ref.current;
    if (!live || reduced || !el || typeof el.animate !== 'function') return;
    const e = enterCard(el, id, delay, dir);
    onEntrance(e, true);
    return () => {
      onEntrance(e, false);
      e.cancel();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live]);
  const view = cardView(id, data, <SummaryPoster data={data} pos={index + 1} logoRef={logoRef} />, index + 1);
  const lead = leadOf(id, data);
  return (
    <div
      ref={(el) => {
        ref.current = el;
        elRef(el);
      }}
      className={`wr-card wr-layer wr-card-${id}${cardClass(id, data)}${place === 'over' ? ' over' : place === 'pre' ? ' pre' : ''}`}
      aria-hidden={place === 'pre' || place === 'out' || undefined}
    >
      {lead && (
        <p className="wr-lead" aria-hidden="true">
          {lead}
        </p>
      )}
      {view.body}
    </div>
  );
}

/**
 * THE WORLD under every card: the colour fields (`.wr-fills`, filled by `stage.ts`), the soft shapes
 * and one grain tile. React draws it once and never again; `stage.ts` moves it.
 */
function World({ worldRef }: { worldRef: RefObject<HTMLDivElement> }) {
  return (
    <div ref={worldRef} className="wr-world" aria-hidden="true">
      <div className="wr-fills" />
      {Array.from({ length: SHAPES }, (_, i) => (
        <i key={i} className="wr-blob">
          <span className="wr-drift" style={{ '--wr-i': i } as CSSProperties} />
        </i>
      ))}
      <b className="wr-grain" />
    </div>
  );
}

function Player({ data, story, onClose }: { data: WrappedData; story: boolean; onClose: () => void }) {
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
  const worldRef = useRef<HTMLDivElement>(null);
  const stage = useRef<Stage | null>(null);
  /** the summary's shapes coming to rest, while it is pending */
  const still = useRef<Animation | null>(null);
  const coldTop = useRef<HTMLDivElement>(null);
  const coldStart = useRef(0);
  const els = useRef(new Map<number, HTMLDivElement>());
  /** a card that has been on stage is never reused: leaving bumps its generation, so it remounts fresh */
  const gen = useRef<number[]>([]);
  const flight = useRef<Flight | null>(null);
  /** each card's entrance while it runs, by index */
  const entr = useRef(new Map<number, Entrance>());
  const prog = useRef<Animation | null>(null);
  /** the bars the music and the timer share (`tempo.ts`) */
  const grid = useRef<Grid>({ origin: NaN, bar: barMs(cards[0]) });
  /** the change the timer will make, and when (a bar line): the music has it already */
  const cued = useRef<{ id: WrappedCardId; at: number } | null>(null);
  /** when the last change was asked for: a tap's own time */
  const changedAt = useRef(NaN);
  const track = useRef<Soundtrack | null>(null);
  const [sound, setSound] = useState(readSound);
  const soundRef = useRef(sound);
  /** before the story starts: is sound allowed (`check`), does it need a tap (`wait`), or `go` */
  const [gate, setGate] = useState<'check' | 'wait' | 'go'>(() => (sound ? 'check' : 'go'));
  const gateTap = useRef(-Infinity);

  /** the cold open's skip: everything on the page jumps to where the open ends */
  const skipCold = useCallback((): void => {
    const f = frameRef.current;
    if (!f || !coldRef.current) return;
    advance(f, Math.max(0, COLD_END - (performance.now() - coldStart.current)));
    // the first downbeat comes now, not where the open would have put it
    const now = performance.now();
    if (now < grid.current.origin) {
      grid.current = { origin: now + 30, bar: barMs(cards[0]) };
      track.current?.card(cards[0], grid.current.origin);
    }
    const a = prog.current;
    const end = a && alignToBar(a, grid.current);
    if (end && cards.length > 1) {
      cued.current = { id: cards[1], at: end };
      track.current?.cue(cards[1], end);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const go = useCallback(
    (to: number, point: { x: number; y: number } | null = null): void => {
      if (coldRef.current) {
        skipCold();
        return;
      }
      const from = atRef.current;
      // a first step on while the card's lead-in is moving lands the card; the next one moves on. A story's
      // tap always moves on, as Instagram's does
      const e = entr.current.get(from);
      if (!story && to === from + 1 && e?.leading()) {
        flight.current?.finish();
        e.settle();
        return;
      }
      const next = Math.max(0, Math.min(last, to));
      if (next === from) return;
      // a change still in the air lands at once, and the card it was leaving is gone
      flight.current?.finish();
      flight.current = null;
      if (transRef.current) gen.current[transRef.current.from] = (gen.current[transRef.current.from] ?? 0) + 1;
      const t = { from, to: next, id: ++seq.current, at: point };
      atRef.current = next;
      transRef.current = t;
      changedAt.current = performance.now();
      setAt(next);
      setTrans(t);
    },
    [last, skipCold, story],
  );
  const step = useCallback((d: number, point: { x: number; y: number } | null = null): void => go(atRef.current + d, point), [go]);
  const stepRef = useRef(step);
  stepRef.current = step;

  // THE WORLD: placed once, before anything else runs. The cold open grows it out of the mark instead
  useLayoutEffect(() => {
    stage.current = worldRef.current ? stageOf(worldRef.current) : null;
    if (stage.current && !coldRef.current) stageAt(stage.current, shapeKey(cards[0]), palette(cards[0], data));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // THE CHANGE (`runChange`): the old card leaves, the world moves. It ends when the old card is gone
  // and the new field is in; the new card's own entrance runs on past that.
  useLayoutEffect(() => {
    if (!trans) return;
    const old = els.current.get(trans.from);
    const next = els.current.get(trans.to);
    const slot = cardRef.current;
    const st = stage.current;
    const id = trans.id;
    const done = (): void => {
      if (seq.current !== id) return;
      gen.current[trans.from] = (gen.current[trans.from] ?? 0) + 1;
      flight.current = null;
      transRef.current = null;
      setTrans(null);
    };
    if (!old || !next || !slot || !st || typeof next.animate !== 'function') {
      done();
      return;
    }
    const toId = cards[trans.to];
    still.current?.cancel();
    still.current = null;
    if (cards[trans.from] === 'summary') looseShapes(st);
    const f = runChange({
      slot,
      stage: st,
      old,
      next,
      fromId: cards[trans.from],
      toId,
      pal: palette(toId, data),
      key: shapeKey(toId),
      forward: trans.to > trans.from,
      adjacent: Math.abs(trans.to - trans.from) === 1,
      at: trans.at,
      reduced,
    });
    // the summary is a poster: once it has arrived, its shapes come to rest and nothing moves
    if (toId === 'summary' && !reduced) still.current = stillShapes(st, ENTER_MS + SUMMARY_SETTLED);
    flight.current = f;
    f.done.then(done, () => undefined);
    return () => f.cancel();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trans]);

  // THE MUSIC: made on arrival, so the gesture that opened the page can start it; closed on leaving
  useLayoutEffect(() => {
    const t = soundRef.current ? createSoundtrack(masterVolume(), scoreData(data)) : null;
    track.current = t;
    let settled = false;
    let timer = 0;
    if (!t) setGate('go');
    else if (t.running) setGate('go');
    else {
      // allowed without a tap resolves at once; a browser that wants one never resolves
      const decide = (ok: boolean): void => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        setGate(ok ? 'go' : 'wait');
      };
      timer = window.setTimeout(() => decide(t.running), 300);
      void t.unlock().then(decide);
    }
    return () => {
      settled = true;
      window.clearTimeout(timer);
      t?.close();
      track.current = null;
    };
  }, []);

  // THE STORY'S CLOCK starts once the sound is settled: the title's arrival is the first downbeat
  useLayoutEffect(() => {
    if (gate !== 'go' || Number.isFinite(grid.current.origin)) return;
    const now = performance.now();
    coldStart.current = now;
    grid.current = { origin: now + (coldRef.current ? COLD_DOWNBEAT : FIRST_MS), bar: barMs(cards[atRef.current]) };
    track.current?.card(cards[atRef.current], grid.current.origin);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gate]);

  // a browser that wants a tap first: the first press anywhere starts the sound and the story, and is not also a step
  useEffect(() => {
    if (gate !== 'wait') return;
    const start = (e: Event): void => {
      void track.current?.unlock();
      if (e instanceof KeyboardEvent) {
        if (STEP_KEYS.has(e.key)) e.preventDefault();
      } else gateTap.current = performance.now();
      setGate('go');
    };
    window.addEventListener('pointerdown', start, true);
    window.addEventListener('keydown', start, true);
    return () => {
      window.removeEventListener('pointerdown', start, true);
      window.removeEventListener('keydown', start, true);
    };
  }, [gate]);
  // iOS starts audio only from the end of a touch: every release tries, while the sound is on and silent
  useEffect(() => {
    const retry = (): void => {
      const t = track.current;
      if (t && soundRef.current && !t.running) void t.unlock();
    };
    for (const ev of ['pointerup', 'touchend', 'click'] as const) window.addEventListener(ev, retry, true);
    return () => {
      for (const ev of ['pointerup', 'touchend', 'click'] as const) window.removeEventListener(ev, retry, true);
    };
  }, []);

  // THE COLD OPEN (`runCold`), once, before the first card
  useLayoutEffect(() => {
    if (!cold) return;
    const title = els.current.get(0);
    const top = coldTop.current;
    const st = stage.current;
    if (!title || !top || !st || typeof title.animate !== 'function') {
      if (st) stageAt(st, shapeKey(cards[0]), palette(cards[0], data));
      setCold(false);
      return;
    }
    coldStart.current = performance.now();
    const list = runCold(top, title, st, palette(cards[0], data));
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
  /** the pause button (a phone's), and its share sheet being up */
  const [paused, setPausedBy] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [away, setHidden] = useState(() => typeof document !== 'undefined' && document.visibilityState === 'hidden');
  // a phone turned sideways has the turn screen over the page: nothing runs or plays under it
  const upright = useHeldUpright();
  const hidden = away || (story && !upright);
  useEffect(() => {
    const on = (): void => setHidden(document.visibilityState === 'hidden');
    document.addEventListener('visibilitychange', on);
    return () => document.removeEventListener('visibilitychange', on);
  }, []);
  useEffect(() => {
    track.current?.held(hold || paused || sharing);
  }, [hold, paused, sharing]);
  useEffect(() => {
    track.current?.hidden(hidden);
  }, [hidden]);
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
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    // a phone's card follows a finger pulling it down; let go far enough and the story closes
    const pull = (y: number): void => {
      if (frameRef.current) frameRef.current.style.transform = y > 0 ? `translateY(${y}px)` : '';
    };
    const down = (dx: number, dy: number): boolean => story && dy > 12 && dy > Math.abs(dx) * 1.4;
    const move = (e: PointerEvent): void => {
      const p = press.current;
      if (p && story) pull(down(e.clientX - p.x, e.clientY - p.y) ? e.clientY - p.y : 0);
    };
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
      if (e.type === 'pointerup' && down(dx, dy) && dy > 90) {
        closeRef.current();
        return;
      }
      pull(0);
      if (e.type === 'pointerup' && Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.4) {
        swallow.current = true;
        step(dx < 0 ? 1 : -1);
      } else if (Math.hypot(dx, dy) > 16) {
        swallow.current = true;
      }
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      window.clearTimeout(holdTimer.current);
    };
  }, [step, story]);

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

  // EACH CARD'S OWN BARS: its cue starts on its change, the timer's bar line or a tap's own time.
  // A layout effect declared before the progress bar's, so the bar is aligned to this card's grid.
  useLayoutEffect(() => {
    const was = changedAt.current;
    if (!Number.isFinite(grid.current.origin) || !Number.isFinite(was)) return;
    changedAt.current = NaN;
    const c = cued.current;
    const origin = c && c.id === id && Math.abs(c.at - was) < 250 ? c.at : was;
    grid.current = { origin, bar: barMs(id) };
    track.current?.card(id, origin);
  }, [id]);

  // THE PROGRESS BAR: one Web Animation per card, so a pause holds it like everything else; it
  // advances the story when it ends. On the first card it waits for the cold open's bloom.
  const fillRef = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const el = fillRef.current;
    prog.current = null;
    if (!el || !timed || typeof el.animate !== 'function') return;
    const a = el.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], {
      duration: dwell,
      delay: coldRef.current ? COLD_BLOOM : 0,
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


  // one path for every pause: each render, over every animation on the page. Then the timer is
  // kept on the bars, and the music told where the next change will land (or that it will not)
  useLayoutEffect(() => {
    if (frameRef.current) setPaused(frameRef.current, hold || paused || sharing || hidden || (cold && gate !== 'go'), hover || focused ? prog.current : null);
    const a = prog.current;
    const end = a && alignToBar(a, grid.current);
    if (end && at < last) {
      cued.current = { id: cards[at + 1], at: end };
      track.current?.cue(cards[at + 1], end);
    } else {
      cued.current = null;
      track.current?.cue(null, null);
    }
  });

  const toggleSound = (): void => {
    const next = !sound;
    setSound(next);
    soundRef.current = next;
    saveSound(next);
    if (next) {
      // inside the click, so a browser that wants a gesture lets it start
      let t = track.current;
      if (!t) {
        t = createSoundtrack(masterVolume(), scoreData(data));
        track.current = t;
      }
      t?.enabled(true);
      void t?.unlock();
      if (t && Number.isFinite(grid.current.origin)) t.card(cards[atRef.current], grid.current.origin);
    } else track.current?.enabled(false);
    if (gate !== 'go') setGate('go');
  };

  /** the left third of the card goes back, the rest forward; a control inside keeps its click */
  const onCardClick = (e: ReactMouseEvent<HTMLElement>): void => {
    if (swallow.current) {
      swallow.current = false;
      return;
    }
    // the tap that started the sound
    if (performance.now() - gateTap.current < 1000) {
      gateTap.current = -Infinity;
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

  return (
    <div
      ref={frameRef}
      className={`wr-frame${hold ? ' held' : ''}`}
      onPointerEnter={(e) => setHover(e.pointerType === 'mouse' && window.matchMedia('(hover: hover) and (pointer: fine)').matches)}
      onPointerLeave={() => setHover(false)}
      onFocus={syncFocus}
      onBlur={() => window.setTimeout(syncFocus, 0)}
    >
      <div className={story ? `wr-top wr-pal ${palette(id, data)}` : 'wr-top'}>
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
        {story && (
          <>
            <span className="wr-story-name" aria-hidden="true">
              Your {data.year}
            </span>
            <button className="wr-btn ghost wr-pause" onClick={() => setPausedBy((p) => !p)} aria-label={paused ? 'Play' : 'Pause'}>
              <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true" fill="currentColor">
                {paused ? <path d="M6 3.5v13l10.5-6.5z" /> : <path d="M5 4h3.5v12H5zM11.5 4H15v12h-3.5z" />}
              </svg>
            </button>
          </>
        )}
        <SoundButton on={sound} onToggle={toggleSound} />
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
        <World worldRef={worldRef} />
        {stack.map((l) => (
          <Layer
            key={`${l.i}:${gen.current[l.i] ?? 0}`}
            index={l.i}
            cards={cards}
            data={data}
            t0={l.place === 'pre' || trans ? ENTER_MS : cold ? COLD_ENTER : FIRST_MS}
            dir={trans ? Math.sign(trans.to - trans.from) : 0}
            place={l.place}
            reduced={reduced}
            logoRef={logoRef}
            elRef={(el) => {
              if (el) els.current.set(l.i, el);
              else if (els.current.get(l.i)?.isConnected === false) els.current.delete(l.i);
            }}
            onEntrance={(e, on) => {
              if (on) entr.current.set(l.i, e);
              else if (entr.current.get(l.i) === e) entr.current.delete(l.i);
            }}
          />
        ))}
        {cold && (
          <div ref={coldTop} className="wr-cold-top" aria-hidden="true">
            <span className="wr-cold-mark">
              <span className="wr-cold-logo">
                <Logo size={64} radius={14} />
              </span>
            </span>
            <span className="wr-cold-line wr-cold-word">DSIM</span>
            <span className="wr-cold-line wr-cold-year ds-num">{data.year}</span>
          </div>
        )}
        {gate === 'wait' && (
          <p className="wr-gate" role="status">
            Tap to start
          </p>
        )}
      </section>
      <p className="ds-sr" aria-live="polite">
        {/* a middot is a pause on screen and a symbol name to some readers */}
        {`${at + 1} of ${cards.length}. ${view.speech.replace(/ · /g, ', ')}`}
      </p>

      {story ? (
        <>
          {/* no step buttons to see, but a screen reader's double tap is not a tap on the card's left third */}
          <button className="ds-sr" onClick={() => step(-1)} disabled={at === 0}>
            Previous card
          </button>
          <button className="ds-sr" onClick={() => step(1)} disabled={at === last}>
            Next card
          </button>
          {!cold && data.totals.matches > 0 && <StoryShare key={id} id={id} data={data} card={() => els.current.get(atRef.current) ?? null} onSharing={setSharing} />}
        </>
      ) : (
      /* the step row; on the summary its middle and its Next are the summary's actions */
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
      )}
    </div>
  );
}

/**
 * A phone's Share, on every card. The picture is drawn as the finger lands, so it is ready by the time the
 * tap ends: iOS opens its share sheet only from a tap, and drops one that waited too long. If it does, the
 * picture is kept and the next tap has nothing to wait for. A browser that cannot share a file saves it.
 */
function StoryShare({
  id,
  data,
  card,
  onSharing,
}: {
  id: WrappedCardId;
  data: WrappedData;
  card: () => HTMLElement | null;
  onSharing: (on: boolean) => void;
}) {
  const [note, setNote] = useState<string | null>(null);
  const [shareable] = useState(canShareFiles);
  const logo = useRef<HTMLSpanElement>(null);
  const picture = useRef<Promise<Blob> | null>(null);
  const draw = (): Promise<Blob> => {
    const svg = logo.current?.querySelector('svg') ?? null;
    const el = card();
    picture.current ??= id === 'summary' || !el ? drawShareImage(data, svg) : drawCardImage(el, id, data, svg);
    return picture.current;
  };
  const share = async (): Promise<void> => {
    setNote(null);
    onSharing(true);
    try {
      const blob = await draw();
      if (shareable) {
        const file = new File([blob], SHARE_FILENAME, { type: 'image/png' });
        await navigator.share({ files: [file], title: `My ${data.year} on DSIM` });
      } else saveBlob(blob, SHARE_FILENAME);
    } catch (e) {
      const name = e instanceof DOMException ? e.name : '';
      if (name === 'NotAllowedError') setNote('The picture is ready. Tap Share again.');
      else if (name !== 'AbortError') {
        console.warn('[wrapped] share', e);
        picture.current = null;
        setNote('Couldn’t share the picture. Try again.');
      }
    } finally {
      onSharing(false);
    }
  };
  return (
    <div className={`wr-share wr-pal ${palette(id, data)}`}>
      <span ref={logo} hidden>
        <Logo size={40} radius={9} />
      </span>
      {note && (
        <p className="wr-fail" role="alert">
          {note}
        </p>
      )}
      <button className="wr-btn primary" onPointerDown={() => void draw().catch(() => undefined)} onClick={() => void share()}>
        {!shareable ? 'Save picture' : id === 'summary' ? 'Share or save' : 'Share this card'}
      </button>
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
      <FieldMat />
      <Mark logoRef={logoRef} />
      <div className="wr-summary-head">
        <h2 className="wr-eyebrow">
          <span className="wr-idx ds-num" aria-hidden="true">
            {String(pos).padStart(2, '0')}
            <span className="wr-sep"> · </span>
          </span>
          <span className="wr-eb">{leadOf('summary', data)}</span>
        </h2>
        <p className="wr-year sum ds-num" aria-hidden="true">
          {(data.handle.length <= 14 ? [String(data.year).slice(0, 2), String(data.year).slice(2)] : [String(data.year)]).map((ln, i) => (
            <span key={i} className="wr-yl">
              {ln}
            </span>
          ))}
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

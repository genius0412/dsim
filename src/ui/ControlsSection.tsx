import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ACTION_GAMES,
  BIND_SLOTS_MAX,
  DEFAULT_BINDINGS,
  PAD_ACTIONS,
  PAD_TRIGGERS,
  PAD_CHORD_GRACE_MAX_MS,
  PAD_CHORD_GRACE_MIN_MS,
  actionIsSeasonOnly,
  actionIsShared,
  actionMode,
  actionUsedBy,
  MODE_ACTIONS,
  assignKey,
  assignKeyInGame,
  assignPadBind,
  assignPadBindInGame,
  chordKey,
  cloneBindings,
  effectiveBindings,
  keyConflict,
  keyDesynced,
  keyLabel,
  keyName,
  keyWarning,
  padBindLabel,
  padBindPaused,
  padBinds,
  padButtonLabel,
  padConflict,
  padDesynced,
  removeKey,
  removeKeyInGame,
  removePadBind,
  removePadBindInGame,
  resetGame,
  seasonUnbound,
  setActionMode,
  syncKeyInGame,
  syncPadInGame,
  type BindConflict,
  type ControlBindings,
  type KeyAction,
  type ModeAction,
  type PadAction,
  type PadChord,
  type PadBindings,
  type PressMode,
} from '../input/bindings';
import { PAD_HOLD_REMOVE_MS, PadCapture } from '../input/padChords';
import { padButtonDown } from '../input/gamepad';
import { resumePadNav, suspendPadNav } from '../input/padNav';
import { activePad, anyPadConnected, nonStandardPad, padInSlot } from '../input/padSelect';
import { canonicalKey } from '../input/keyboard';
import { StickCapture, type PadStickMap } from '../input/padAxes';
import type { GameId } from '../games/types';
import { seasonFor } from '../seasons';
import { visibleSeasons } from '../seasonVisibility';
import { getCameraPref, setCameraPref, subscribeCameraPref } from '../games/biobuzz/graphics/store';
import { matchViewOf, matchViews } from './matchView';
import { moduleFor } from '../games';
import { OptRow, ToggleRow } from './OptRow';
import { rangeFill } from './rangeFill';
import { useCoarsePointer } from './useCoarsePointer';
import { usePad } from './usePad';
import { ACTION_LABELS, allGamesPanels, modeColumns, seasonPanels, type BindPanel } from './controlsLayout';

/**
 * WHICH MAP IS BEING EDITED. `all` is the MAIN setting — the shared controls, and the Intake and
 * Shoot every season starts from — and it is the default, with nothing remembered: a player who
 * comes back to rebind Shoot should land on the row that changes Shoot everywhere (owner,
 * 2026-09-19: "keybinds should stay the same across seasons for sure"). It also carries the
 * ACTIVE season's own mechanisms (`allGamesPanels`), because players never found them in the
 * season scope (owner, 2026-10-10).
 *
 * A season scope lists THAT SEASON'S OWN ACTIONS and nothing else (`controlsLayout.ts` holds the
 * split, `npm test` holds it to the model). Its Intake and Shoot are overrides of main, with a
 * Sync on a row only while it differs; its season-only mechanisms are simply its binds.
 */
type Scope = GameId | 'all';

/** the game a capture commits into — `null` is the main map */
type Capture =
  | { kind: 'key'; action: KeyAction; slot: number; game: GameId | null }
  | { kind: 'pad'; action: PadAction; slot: number; game: GameId | null };

/**
 * A CAPTURE is one slot of one action waiting for input. `slot` indexes the action's list —
 * `bindings.keys[a]` for a key, `padBinds(pad, a)` (singles then combos) for the pad — and a
 * slot PAST THE END is the add slot, which is how every action can carry as many alternatives
 * as the player has buttons. The steal policy lives with the model (`assignKey` /
 * `assignPadBind` in `bindings.ts`), where `npm test` pins it.
 */
interface Props {
  bindings: ControlBindings;
  onChange: (b: ControlBindings) => void;
  /** launch Free Drive with the on-screen touch-control layout editor open */
  onEditTouchControls: () => void;
  /** run the tutorial (roadmap item 6) — absent when the active game has no tutorial, and the
   *  panel is then not rendered at all rather than shown disabled. */
  onTutorial?: () => void;
  /** run first-time setup again (`FirstSetup.tsx`) */
  onSetup?: () => void;
  /** the season the player has picked. All games lists its own mechanisms, and the tutorial row
   *  runs its tutorial and names it (design review 12-20). */
  activeGame: GameId;
  /** a phone's Controller page (`PhoneConfigure`): the controller's half of every panel, and nothing else */
  padOnly?: boolean;
}

/**
 * A BIND THAT IS ALREADY TAKEN IS REFUSED, NOT STOLEN (owner, 2026-09-24: binding a key another
 * function uses "shouldn't unbind the other one. Instead, it should show a conflict error").
 * The slot stays armed, the card title says who has it, and that action's keycap is ringed red
 * wherever it is drawn — here, or on the scope button that shows it when it is somewhere else.
 */
interface Conflict {
  device: 'key' | 'pad';
  /** the action that holds the bind, and the bind (`chordKey` for the pad) */
  action: KeyAction;
  bind: string;
  /** the bind as the player reads it ("C", "RT + D-UP") */
  label: string;
  /** the scope that lists the holder */
  scope: Scope;
}

/** the scope whose screen lists the holder of a conflict */
const holderScope = (c: BindConflict): Scope =>
  actionIsSeasonOnly(c.action) ? ACTION_GAMES[c.action][0] : actionIsShared(c.action) ? 'all' : (c.game ?? 'all');

const scopeName = (s: Scope): string => (s === 'all' ? 'All games' : seasonFor(s).name);

/** does the screen for `here` list the holder of `c`? Its own scope always does, and All games
 *  also lists the active season's own actions (`allGamesPanels`). */
const holderListed = (c: Conflict, here: Scope, active: GameId): boolean =>
  c.scope === here || (here === 'all' && c.scope === active && actionIsSeasonOnly(c.action));

/** "C is taken by Place POLLEN (BIOBUZZ). Press another key, or Esc." — the scope is named only
 *  when the holder is not on the screen being edited */
const conflictText = (c: Conflict, here: Scope, active: GameId): string =>
  `${c.label} is taken by ${ACTION_LABELS[c.action]}${holderListed(c, here, active) ? '' : ` (${scopeName(c.scope)})`}. ` +
  `Press another ${c.device === 'key' ? 'key' : 'button'}, or Esc.`;

/** a message and the card whose TITLE it stands in for — the card holding the row it is about */
interface Notice {
  text: string;
  panel: BindPanel['id'];
  /** a refusal, drawn in the error colour */
  error?: boolean;
}

/** how long a confirmation holds a card title before the title comes back. A PROMPT (a slot is
 *  armed) is not a notice and holds for as long as the slot does. */
const NOTICE_MS = 4000;

/** what the stick capture asks for at each of its four steps (`STICK_ROLES` order) */
const STICK_PROMPTS = [
  'Push the left stick right. Hold a button to cancel, or Esc.',
  'Push the left stick down. Hold a button to cancel, or Esc.',
  'Push the right stick right. Hold a button to cancel, or Esc.',
  'Push the right stick down. Hold a button to cancel, or Esc.',
] as const;

/** the cards of a scope: a season's own, or All games with `active`'s mechanisms in it */
const panelsOf = (game: GameId | null, active: GameId): BindPanel[] =>
  game ? seasonPanels(game) : allGamesPanels(active);

/** the card that lists `action` in this scope — each action is on one card per scope
 *  (`controlsLayout.ts`) */
const panelFor = (action: KeyAction, game: GameId | null, active: GameId): BindPanel['id'] =>
  panelsOf(game, active).find(
    (p) => p.keys.includes(action) || (p.pads as readonly KeyAction[]).includes(action),
  )?.id ?? 'mechanisms';

/** how a paused trigger bind explains itself (`PadBindings.turnWith`) */
const PAUSED_TITLE = 'Paused while the triggers turn';

/** one pad slider row, the `.ds-field` shape Audio and Graphics use */
function PadSlider({
  label,
  shown,
  value,
  min,
  max,
  step,
  disabled,
  onChange,
}: {
  label: string;
  shown: string;
  value: number;
  min: number;
  max: number;
  step: number;
  disabled?: boolean;
  onChange: (v: number) => void;
}) {
  return (
    <label className="ds-field">
      <span className="cap">
        {label} <span className="val">{shown}</span>
      </span>
      <input
        className="ds-range"
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        aria-label={label}
        aria-valuetext={shown}
        style={rangeFill(value, min, max)}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </label>
  );
}

export function ControlsSection({ bindings, onChange, onEditTouchControls, onTutorial, onSetup, activeGame, padOnly }: Props) {
  const [scope, setScope] = useState<Scope>('all');
  const coarse = useCoarsePointer();
  const padOn = usePad();
  const [camera, setCamera] = useState(getCameraPref);
  useEffect(() => subscribeCameraPref(setCamera), []);
  const [capture, setCapture] = useState<Capture | null>(null);
  /** a confirmation, a refused bind, or what a main edit took from a row this scope does not
   *  show — shown IN PLACE OF the title of the card the edit was made in, so it costs no line of
   *  its own and moves nothing (owner, 2026-09-23: the empty line it used to hold under the scope
   *  switch was most of the gap between the switch and the first card). Clears after
   *  `NOTICE_MS`. */
  const [notice, setNotice] = useState<Notice | null>(null);
  /** the bind the armed slot was just refused, and who holds it. It OUTLIVES the capture by
   *  `NOTICE_MS`, so a player who follows the red scope button to the holder's season still
   *  finds its keycap ringed there; a new capture or a bind that lands clears it at once. */
  const [conflict, setConflict] = useState<Conflict | null>(null);
  /** the armed key slot was just given Ctrl, Cmd or the Windows key, and why that is refused */
  const [refused, setRefused] = useState<string | null>(null);
  useEffect(() => {
    if (!conflict || capture) return;
    const t = window.setTimeout(() => setConflict(null), NOTICE_MS);
    return () => window.clearTimeout(t);
  }, [conflict, capture]);
  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(null), NOTICE_MS);
    return () => window.clearTimeout(t);
  }, [notice]);
  /** the buttons held so far while a PAD slot is capturing, in the order they went down —
   *  shown live on the status line so a driver sees the combo build (`RT + …`). NOT on the
   *  keycap: a cap that grew to fit it moved every cap to its left (§1.4). */
  const [chordSoFar, setChordSoFar] = useState<PadChord>([]);
  /** a lone pad button has been held past `PAD_HOLD_REMOVE_MS`: letting go removes the slot */
  const [holding, setHolding] = useState(false);
  /**
   * THE CAPTURE EFFECTS DEPEND ON `capture` ALONE. `onChange` arrives as a fresh arrow from
   * `Configure` on every render, and the App re-renders every few seconds on its own (the
   * presence poll, among others) — with `bindings`/`onChange` in the deps, every one of those
   * restarted the pad effect mid-capture: its cleanup ran, `first` went back to true, the
   * buttons the driver was still holding were swept into `alreadyDown`, and the release then
   * committed nothing. A single-press capture was a one-frame window, so it never showed;
   * commit-on-release made it a real one. Refs give the effects the live values without
   * making them dependencies.
   */
  const bindingsRef = useRef(bindings);
  bindingsRef.current = bindings;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const seasons = useMemo(() => visibleSeasons(), []);
  const seasonsRef = useRef(seasons);
  seasonsRef.current = seasons;
  /** for the capture effects, which depend on `capture` alone (see above) */
  const activeRef = useRef(activeGame);
  activeRef.current = activeGame;
  const has3d = !!moduleFor(activeGame).scene;

  /**
   * ⚠️ PAD NAVIGATION STANDS DOWN WHILE A CAPTURE IS ARMED.
   *
   * The pad capture below takes EVERY button that goes down, which is exactly what the
   * navigation layer's A-to-activate reads — so without this, opening a pad slot with A binds A
   * to that action and then to the next one, and the screen becomes unusable with the device it
   * configures. Keyed on `capture` alone, like the two effects under it and for the same reason.
   */
  useEffect(() => {
    if (!capture) return;
    suspendPadNav('capture');
    return () => resumePadNav('capture');
  }, [capture]);

  /**
   * THE MATCH-MENU BUTTON's own capture, and it is a separate one on purpose: `menuButton` is not
   * a `PadAction` (see `PadBindings.menuButton`), so it has no slot, no combo and no steal — it
   * is one index. Commit on the first button DOWN, unlike the action capture beside it, because
   * there is no combo to wait for; Escape cancels.
   */
  const [menuCapture, setMenuCapture] = useState(false);
  /** a trigger was pressed for the Menu button while the triggers turn the robot: refused (INPUT-05) */
  const [menuRefused, setMenuRefused] = useState(false);
  useEffect(() => {
    if (!menuCapture) return;
    setMenuRefused(false);
    suspendPadNav('capture');
    let raf = 0;
    const alreadyDown = new Set<number>();
    let first = true;
    const poll = (): void => {
      raf = requestAnimationFrame(poll);
      const pad = activePad();
      if (!pad) return;
      const thr = bindingsRef.current.pad.triggerThreshold;
      for (let i = 0; i < pad.buttons.length; i++) {
        const b = pad.buttons[i];
        const down = padButtonDown(b, i, thr);
        if (first) {
          if (down) alreadyDown.add(i);
          continue;
        }
        if (!down || alreadyDown.has(i)) {
          if (!down) alreadyDown.delete(i);
          continue;
        }
        // REFUSED, AND STILL ARMED: while the triggers turn the robot, LT and RT are held all the time
        // it drives, so as the Menu button they would open it mid-turn
        if (bindingsRef.current.pad.turnWith === 'triggers' && PAD_TRIGGERS.includes(i)) {
          setMenuRefused(true);
          continue;
        }
        const b0 = cloneBindings(bindingsRef.current);
        onChangeRef.current({ ...b0, pad: { ...b0.pad, menuButton: i } });
        setNotice({ text: `Menu: ${padButtonLabel(i)}`, panel: 'match' });
        setMenuCapture(false);
        return;
      }
      first = false;
    };
    raf = requestAnimationFrame(poll);
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setMenuCapture(false);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKey);
      resumePadNav('capture');
    };
  }, [menuCapture]);

  /**
   * THE STICK AXES' own capture (`padAxes.ts`), for a pad the browser gives no standard mapping:
   * four pushes, read from the pad it STARTED on (`stickSlot`), not from whichever pad is active,
   * because its resting values are taken once at the start. Keyed on `stickCapture` alone, like
   * the captures above. Esc cancels, and so does one button held `PAD_HOLD_REMOVE_MS`, the way
   * out for a player with no keyboard.
   */
  const [stickCapture, setStickCapture] = useState(false);
  const [stickRole, setStickRole] = useState(0);
  const stickSlot = useRef(-1);
  const setSticks = (sticks: PadStickMap | undefined): void => {
    const b0 = cloneBindings(bindingsRef.current);
    const next = { ...b0.pad };
    if (sticks) next.sticks = sticks;
    else delete next.sticks;
    onChangeRef.current({ ...b0, pad: next });
    setNotice({ text: `Stick axes: ${sticks ? 'custom' : 'standard'}`, panel: 'driving' });
    setStickCapture(false);
  };
  useEffect(() => {
    if (!stickCapture) return;
    suspendPadNav('capture');
    setStickRole(0);
    const cap = new StickCapture();
    let raf = 0;
    let first = true;
    const alreadyDown = new Set<number>();
    let heldSince = 0;
    const poll = (): void => {
      raf = requestAnimationFrame(poll);
      const pad = padInSlot(stickSlot.current);
      if (!pad) return;
      const now = performance.now();
      let pressed = false;
      for (let i = 0; i < pad.buttons.length; i++) {
        const b = pad.buttons[i];
        const down = !!b && (b.pressed || b.value > 0.5);
        if (first && down) alreadyDown.add(i);
        if (!down) alreadyDown.delete(i);
        else if (!alreadyDown.has(i)) pressed = true;
      }
      first = false;
      if (!pressed) heldSince = 0;
      else if (heldSince === 0) heldSince = now;
      else if (now - heldSince >= PAD_HOLD_REMOVE_MS) {
        cancelAnimationFrame(raf);
        setStickCapture(false);
        return;
      }
      const s = cap.step(pad.axes);
      if (s.t === 'push') setStickRole(s.role);
      else {
        // done: stop reading before the re-render's cleanup runs, or one more frame could step
        // a finished capture
        cancelAnimationFrame(raf);
        setSticks(s.map);
      }
    };
    raf = requestAnimationFrame(poll);
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setStickCapture(false);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKey);
      resumePadNav('capture');
    };
  }, [stickCapture]);
  const beginSticks = (): void => {
    setCapture(null);
    setConflict(null);
    setMenuCapture(false);
    const target = nonStandardPad();
    if (!target) {
      setNotice({
        text: anyPadConnected()
          ? 'This controller’s sticks are already in the standard order.'
          : 'No controller found. Press a button on it first.',
        panel: 'driving',
      });
      return;
    }
    stickSlot.current = target.index;
    setNotice(null);
    setStickCapture(true);
  };

  /** REMOVE the armed slot — the only way to shrink a list that `+` can grow. Reached by Backspace
   *  or Delete during a capture (below) and by the `×` cap that stands in for `+` while a bound
   *  slot is armed, so a pointer or touch player is not left with a keyboard-only chord. */
  const removeSlot = (c: Capture): void => {
    const b = bindingsRef.current;
    const g = c.game;
    onChangeRef.current(
      c.kind === 'key'
        ? g
          ? removeKeyInGame(b, g, c.action, c.slot)
          : removeKey(b, c.action, c.slot)
        : g
          ? removePadBindInGame(b, g, c.action, c.slot)
          : removePadBind(b, c.action, c.slot),
    );
    setNotice({ text: `${ACTION_LABELS[c.action]}: bind removed`, panel: panelFor(c.action, g, activeRef.current) });
    setCapture(null);
  };

  // keyboard capture: next keydown becomes the binding; Escape cancels. Backspace and Delete
  // REMOVE the slot instead, for either device: neither key is anywhere a driving hand goes, so
  // nothing bindable is lost.
  useEffect(() => {
    if (!capture) return;
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape') {
        setCapture(null);
        return;
      }
      const b = bindingsRef.current;
      const g = capture.game;
      if (e.key === 'Backspace' || e.key === 'Delete') {
        removeSlot(capture);
        return;
      }
      if (capture.kind !== 'key') return;
      // stored layout-independently: the W key on a Russian layout binds as `w`, not `ц` (`canonicalKey`)
      const k = canonicalKey(e.key, e.code);
      // REFUSED, AND STILL ARMED: the next key the player tries lands on the same slot
      const warning = keyWarning(k);
      setRefused(warning);
      if (warning) return;
      const taken = keyConflict(b, g, capture.action, k);
      if (taken) {
        setConflict({ device: 'key', action: taken.action, bind: k, label: keyName(k), scope: holderScope(taken) });
        return;
      }
      onChangeRef.current(
        g ? assignKeyInGame(b, g, capture.action, capture.slot, k) : assignKey(b, capture.action, capture.slot, k),
      );
      setNotice({ text: `${ACTION_LABELS[capture.action]}: ${keyName(k)}`, panel: panelFor(capture.action, g, activeRef.current) });
      setConflict(null);
      setCapture(null);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [capture]);

  // gamepad capture (`PadCapture`): everything that goes down AFTER capture starts, and is still
  // down, is the bind, committed when one of those buttons is released. HOLDING one button alone
  // past `PAD_HOLD_REMOVE_MS` and letting go removes the slot instead (or cancels an empty one) —
  // the pad's Backspace and Esc, since pad navigation cannot reach the `×` cap while a capture
  // is armed. It runs for a KEY capture too, where a pad can bind nothing: a press cancels it
  // and a hold removes the key, so a slot armed with A is never a dead end for a pad player.
  useEffect(() => {
    if (!capture) return;
    const { action, slot, game } = capture;
    const cap = new PadCapture();
    let raf = 0;
    const panel = panelFor(action, game, activeRef.current);
    /** true when the capture is over; false when it was refused and stays armed */
    const commit = (chord: number[]): boolean => {
      if (capture.kind !== 'pad') {
        setCapture(null);
        return true;
      }
      const b = bindingsRef.current;
      const sorted = [...chord].sort((x, y) => x - y);
      const taken = padConflict(b, game, capture.action, sorted);
      if (taken) {
        setConflict({
          device: 'pad',
          action: taken.action,
          bind: chordKey(sorted),
          label: padBindLabel(sorted),
          scope: holderScope(taken),
        });
        // re-arm: only a fresh press can start the next attempt
        cap.rearm();
        setChordSoFar([]);
        return false;
      }
      onChangeRef.current(
        game ? assignPadBindInGame(b, game, capture.action, slot, chord) : assignPadBind(b, capture.action, slot, chord),
      );
      setNotice({ text: `${ACTION_LABELS[action]}: ${padBindLabel(sorted)}`, panel });
      setConflict(null);
      setCapture(null);
      return true;
    };
    const poll = () => {
      const pad = activePad();
      if (pad) {
        // the same press test the game uses, so a trigger that counts as held in play (past the
        // player's own threshold) is the same trigger the capture sees
        const threshold = bindingsRef.current.pad.triggerThreshold;
        const down = new Set<number>();
        for (let i = 0; i < pad.buttons.length; i++) {
          if (padButtonDown(pad.buttons[i], i, threshold)) down.add(i);
        }
        const s = cap.step(down, performance.now());
        if (s.t === 'remove') {
          const b = bindingsRef.current;
          const v = game ? effectiveBindings(b, game) : b;
          const n = capture.kind === 'key' ? v.keys[capture.action].length : padBinds(v.pad, capture.action).length;
          if (slot < n) removeSlot(capture);
          else setCapture(null);
          return;
        }
        if (s.t === 'commit' && commit(s.chord)) return;
        if (s.t === 'chord' && capture.kind === 'pad') setChordSoFar(s.chord);
        setHolding(s.t === 'hold');
      }
      raf = requestAnimationFrame(poll);
    };
    raf = requestAnimationFrame(poll);
    return () => {
      cancelAnimationFrame(raf);
      setChordSoFar([]);
      setHolding(false);
    };
  }, [capture]);

  const begin = (c: Capture): void => {
    setNotice(null);
    setConflict(null);
    setRefused(null);
    setStickCapture(false);
    setCapture(c);
  };

  /**
   * ⚠️ AN ARMED CAP KEEPS ITS LABEL. It used to read `PRESS…` (or `RT + …`), ~70px against a 34px
   * cap, and `.ds-keys` is `justify-content: flex-end` — so every cap to its left slid over and a
   * long row wrapped mid-capture. The pulse and the accent ring say "armed"; the status line says
   * what to press and shows a pad combo as it builds.
   */
  const keycap = (
    label: string,
    active: boolean,
    unbound: boolean,
    onClick: () => void,
    key?: number,
    spoken = label,
    clash = false,
    paused = false,
  ) => (
    <button
      key={key}
      className={`ds-key ${active ? 'capturing' : ''} ${unbound ? 'unbound' : ''} ${clash ? 'conflict' : ''} ${paused ? 'paused' : ''}`}
      // the glyph alone is a poor name ("leftwards arrow"); while armed the status line speaks
      aria-label={
        active
          ? undefined
          : unbound
            ? 'Unbound, press to bind'
            : `${spoken}${paused ? `, ${PAUSED_TITLE.toLowerCase()}` : ''}, press to rebind`
      }
      title={paused ? PAUSED_TITLE : undefined}
      onClick={onClick}
    >
      {label}
    </button>
  );
  /** the ADD slot: one past the end of a list that has something in it (an empty list shows
   *  UNBOUND instead, which already captures into slot 0) */
  const addcap = (active: boolean, onClick: () => void, what: string) => (
    <button
      key="add"
      className={`ds-key add ${active ? 'capturing' : ''}`}
      aria-label={`Add another ${what}`}
      title={`Add another ${what}`}
      onClick={onClick}
    >
      +
    </button>
  );
  /** REMOVE, in the `+` cap's place while a BOUND slot of this row is armed: the same one-glyph
   *  box, so nothing moves when it swaps in. */
  // ponytail: a row already at BIND_SLOTS_MAX has no `+` to stand in for, so there the `×` is
  // appended and the row shifts once; eight binds on one action is not a row anyone builds.
  const removecap = (c: Capture, what: string) => (
    <button
      key="remove"
      className="ds-key remove"
      aria-label={`Remove ${what}`}
      title={`Remove ${what}`}
      onClick={() => removeSlot(c)}
    >
      ×
    </button>
  );
  /**
   * SYNC, ON A ROW THAT DIFFERS AND NOWHERE ELSE. The old screen put SYNCED or CUSTOM beside every
   * row of a season scope and a Sync button on each, disabled on all but the ones that differed —
   * the drive keys included, which a season could not usefully change. Now only Intake and Shoot
   * can differ at all, and a row that matches All games shows nothing.
   *
   * ⚠️ ABSENT, NOT MERELY HIDDEN, while the row matches. A reserved invisible slot was tried: on a
   * phone it pushed Intake's third keycap onto a second line in EVERY season, for a button that is
   * almost never there. The button arrives with the edit that makes it mean something, and that
   * edit has already changed the row's keycaps — the row was never going to hold still through it.
   */
  const syncBtn = (label: string, onClick: () => void) => (
    <button key="sync" className="ds-btn small" title={`Use the All games bind for ${label}`} onClick={onClick}>
      Sync
    </button>
  );

  /** a combo ANYWHERE — main or any season's override. The combo wait is global, so the slider
   *  is live as soon as one map has a combo in it. */
  const anyCombo =
    PAD_ACTIONS.some((a) => bindings.pad.combos[a].length > 0) ||
    (bindings.perGame !== undefined &&
      Object.values(bindings.perGame).some((ov) =>
        Object.values(ov?.padCombos ?? {}).some((list) => (list as PadChord[]).length > 0),
      ));

  /** does any map — main or a season's override — put a bind on LT or RT? Switching "Turn with"
   *  then says what it paused or brought back, since those keycaps may be on another scope. */
  const onTrigger = (c: PadChord): boolean => c.some((i) => PAD_TRIGGERS.includes(i));
  const triggerBound =
    PAD_ACTIONS.some((a) => padBinds(bindings.pad, a).some(onTrigger)) ||
    Object.values(bindings.perGame ?? {}).some(
      (ov) =>
        Object.values(ov?.padButtons ?? {}).some((list) => (list as number[]).some((i) => PAD_TRIGGERS.includes(i))) ||
        Object.values(ov?.padCombos ?? {}).some((list) => (list as PadChord[]).some(onTrigger)),
    );

  const game: GameId | null = scope === 'all' ? null : scope;
  /** THE MAP ON SCREEN: main itself, or the season's effective map (its overrides applied and
   *  the actions it does not use already gone). Editing routes by `game`, not by this. */
  const view = game ? effectiveBindings(bindings, game) : bindings;

  /**
   * THE LIVE LINE, and the card it belongs to: it prompts while a slot is armed ("Press a key for
   * Forward…"), shows a pad combo as it builds ("Intake: RT + …"), and otherwise shows the last
   * notice. It takes the place of that card's TITLE, so capture is not announced by a keycap's
   * text alone and nothing on the page moves to make room for it.
   */
  /** what the armed slot holds, as the player reads it — null for the add slot and UNBOUND */
  const armedBind: string | null = !capture
    ? null
    : capture.kind === 'key'
      ? capture.slot < view.keys[capture.action].length ? keyName(view.keys[capture.action][capture.slot]) : null
      : capture.slot < padBinds(view.pad, capture.action).length
        ? padBindLabel(padBinds(view.pad, capture.action)[capture.slot])
        : null;
  const armedFilled = armedBind !== null;
  const live: Notice | null = capture && holding
    ? {
        panel: panelFor(capture.action, game, activeGame),
        text: armedBind ? `Release to remove ${armedBind} from ${ACTION_LABELS[capture.action]}.` : 'Release to cancel.',
      }
    : capture && refused
    ? { panel: panelFor(capture.action, game, activeGame), text: `${refused} Press another key, or Esc.`, error: true }
    : capture && conflict
    ? { panel: panelFor(capture.action, game, activeGame), text: conflictText(conflict, scope, activeGame), error: true }
    : capture
    ? {
        panel: panelFor(capture.action, game, activeGame),
        text:
          capture.kind === 'pad' && chordSoFar.length > 0
            ? `${ACTION_LABELS[capture.action]}: ${padBindLabel([...chordSoFar].sort((x, y) => x - y))} + …`
            : capture.kind === 'key'
              ? `Press a key for ${ACTION_LABELS[capture.action]}. Esc cancels${armedFilled ? ', Backspace removes' : ''}.`
              : `Press a button or combo for ${ACTION_LABELS[capture.action]}. Hold one to ${armedFilled ? 'remove' : 'cancel'}, or Esc.`,
      }
    : menuCapture
      ? menuRefused
        ? { panel: 'match', text: 'The triggers turn the robot, so Menu can’t be LT or RT. Press another button.', error: true }
        : { panel: 'match', text: 'Press a gamepad button for Menu. Esc cancels.' }
      : stickCapture
        ? { panel: 'driving', text: STICK_PROMPTS[stickRole] }
        : notice;

  const pad = bindings.pad;
  const setPad =(patch: Partial<PadBindings>): void => {
    const b = cloneBindings(bindings);
    onChange({ ...b, pad: { ...b.pad, ...patch } });
  };

  const switchScope = (s: Scope): void => {
    setScope(s);
    setNotice(null);
    // a capture belongs to the row it started on, and that row may not exist in the new scope
    setCapture(null);
    setStickCapture(false);
  };

  const listsHolder = (c: Conflict, here: Scope): boolean => holderListed(c, here, activeGame);

  /** is this keycap the bind the armed slot was just refused? Only on the scope that lists it. */
  const clashes = (device: Conflict['device'], a: KeyAction, bind: string): boolean =>
    !!conflict && listsHolder(conflict, scope) && conflict.device === device && conflict.action === a && conflict.bind === bind;

  const keyRow = (a: KeyAction) => {
    const list = view.keys[a];
    const armed = capture?.kind === 'key' && capture.action === a ? capture : null;
    // a bind saved before `keyWarning` refused it: it still works, and its row says what it can do
    const warning = list.map(keyWarning).find((w) => w);
    return (
      <div className="ds-bind-row" key={a}>
        <span className="ds-bind-label">
          {ACTION_LABELS[a]}
          {warning && <span className="ds-hint warn ds-bind-warn">{warning}</span>}
        </span>
        {/* a keycap's own name is only its key ("W"), so the group carries the action */}
        <span className="ds-keys" role="group" aria-label={`${ACTION_LABELS[a]}, keyboard`}>
          {game &&
            keyDesynced(bindings, game, a) &&
            syncBtn(ACTION_LABELS[a], () => onChange(syncKeyInGame(bindings, game, a)))}
          {list.map((k, i) =>
            keycap(
              keyLabel(k),
              armed?.slot === i,
              false,
              () => begin({ kind: 'key', action: a, slot: i, game }),
              i,
              keyName(k),
              clashes('key', a, k),
            ),
          )}
          {list.length === 0
            ? keycap('UNBOUND', !!armed, true, () => begin({ kind: 'key', action: a, slot: 0, game }))
            : armed && armed.slot < list.length
              ? removecap(armed, `${keyName(list[armed.slot])} from ${ACTION_LABELS[a]}`)
              : list.length < BIND_SLOTS_MAX &&
              addcap(!!armed && armed.slot >= list.length, () => begin({ kind: 'key', action: a, slot: list.length, game }), 'key')}
        </span>
      </div>
    );
  };

  const padRow = (a: PadAction) => {
    const binds = padBinds(view.pad, a);
    const armed = capture?.kind === 'pad' && capture.action === a ? capture : null;
    return (
      <div className="ds-bind-row" key={a}>
        <span className="ds-bind-label">{ACTION_LABELS[a]}</span>
        <span className="ds-keys" role="group" aria-label={`${ACTION_LABELS[a]}, gamepad`}>
          {game &&
            padDesynced(bindings, game, a) &&
            syncBtn(ACTION_LABELS[a], () => onChange(syncPadInGame(bindings, game, a)))}
          {binds.map((c, i) =>
            keycap(
              padBindLabel(c),
              armed?.slot === i,
              false,
              () => begin({ kind: 'pad', action: a, slot: i, game }),
              i,
              padBindLabel(c),
              clashes('pad', a, chordKey(c)),
              padBindPaused(view.pad, c),
            ),
          )}
          {binds.length === 0
            ? keycap('UNBOUND', !!armed, true, () => begin({ kind: 'pad', action: a, slot: 0, game }))
            : armed && armed.slot < binds.length
              ? removecap(armed, `${padBindLabel(binds[armed.slot])} from ${ACTION_LABELS[a]}`)
              : binds.length < BIND_SLOTS_MAX &&
                addcap(
                  !!armed && armed.slot >= binds.length,
                  () => begin({ kind: 'pad', action: a, slot: binds.length, game }),
                  'button or combo',
                )}
        </span>
      </div>
    );
  };

  /** a bind panel: the keyboard and the gamepad side by side, one column each (stacked on a
   *  phone, where `.ds-binds` drops to one track) */
  const bindPanel = (p: BindPanel) => {
    const said = live?.panel === p.id ? live.text : null;
    // a phone has no Esc key to offer
    const msg = (padOnly && said?.replace(/, or Esc(?=\.)| Esc cancels\./, '')) || said;
    return (
    <section className="ds-panel" key={`${p.id}-${game ?? 'all'}`}>
      <div className="ds-panel-h">
        {/* THE TITLE SLOT CARRIES THE LIVE LINE (see `live`). The heading keeps its name for a
            screen reader in `.ds-sr`; the status region is always present, so a message that
            arrives is announced rather than only drawn. */}
        <h2 className={`ds-panel-title${msg ? ' notice' : ''}${msg && live?.error ? ' error' : ''}`} title={msg ?? undefined}>
          <span className={msg ? 'ds-sr' : undefined}>{p.title}</span>
          <span role="status">{msg}</span>
        </h2>
      </div>
      <div className="ds-panel-body">
        <div className="ds-binds">
          {!padOnly && (
            <div className="ds-bind-col">
              <h3>Keyboard</h3>
              {p.keys.map(keyRow)}
              {p.id === 'match' && (
                <div className="ds-bind-row">
                  <span className="ds-bind-label">Menu</span>
                  <span className="ds-keys">
                    <span className="ds-key fixed">ESC</span>
                  </span>
                </div>
              )}
            </div>
          )}
          {/* the 3D view card is keyboard-only: a camera key has no pad action (`VIEW_ACTIONS`) */}
          {p.id !== 'view' && (
            <div className="ds-bind-col">
              {!padOnly && <h3>Gamepad</h3>}
              {/* HOW A PAD DRIVES, at the head of its column, level with the drive keys: the stick
                  role and the two settings that shape it are the pad's half of this panel, and they
                  left the right-hand column two-thirds empty while they lived a panel further down. */}
              {p.id === 'driving' && (
                <>
                  <OptRow<PadBindings['driveStick']>
                    label="Drive stick"
                    value={pad.driveStick}
                    cols="two"
                    mini
                    onPick={(driveStick) => setPad({ driveStick })}
                    options={[
                      { v: 'left', t: 'Left' },
                      { v: 'right', t: 'Right' },
                    ]}
                  />
                  {/* TURN WITH TRIGGERS. A bind on LT or RT is PAUSED while it is on, not removed
                      (`PadBindings.turnWith`), and the title says so on the switch, because the
                      default map has Shoot and Intake there. */}
                  <OptRow<PadBindings['turnWith']>
                    label="Turn with"
                    hint={pad.turnWith === 'triggers' ? 'LT left, RT right' : undefined}
                    value={pad.turnWith}
                    cols="two"
                    mini
                    onPick={(turnWith) => {
                      if (turnWith === pad.turnWith) return;
                      setPad({ turnWith });
                      if (turnWith === 'triggers' && triggerBound) {
                        setNotice({ text: 'LT and RT turn now. Their other binds are paused.', panel: 'driving' });
                      } else if (turnWith === 'stick' && triggerBound) {
                        setNotice({ text: 'Binds on LT and RT are back on.', panel: 'driving' });
                      }
                    }}
                    options={[
                      { v: 'stick', t: `${pad.driveStick === 'left' ? 'Right' : 'Left'} stick` },
                      { v: 'triggers', t: 'Triggers' },
                    ]}
                  />
                  <PadSlider
                    label="Stick deadzone"
                    shown={`${Math.round(pad.deadzone * 100)}%`}
                    value={pad.deadzone}
                    min={0}
                    max={0.4}
                    step={0.01}
                    onChange={(deadzone) => setPad({ deadzone })}
                  />
                  <PadSlider
                    label="Drive curve"
                    shown={pad.curve === 1 ? '1.0 · linear' : pad.curve.toFixed(1)}
                    value={pad.curve}
                    min={1}
                    max={3}
                    step={0.1}
                    onChange={(curve) => setPad({ curve })}
                  />
                  <PadSlider
                    label="Turn curve"
                    shown={pad.turnCurve === 1 ? '1.0 · linear' : pad.turnCurve.toFixed(1)}
                    value={pad.turnCurve}
                    min={1}
                    max={3}
                    step={0.1}
                    onChange={(turnCurve) => setPad({ turnCurve })}
                  />
                  {/* STICK AXES (`padAxes.ts`): for a pad the browser gives no standard mapping.
                      Standard until the player pushes each stick; × puts it back. */}
                  <div className="ds-bind-row">
                    <span className="ds-bind-label">Stick axes</span>
                    <span className="ds-keys">
                      <button
                        className={`ds-key${stickCapture ? ' capturing' : ''}`}
                        aria-label={
                          stickCapture
                            ? undefined
                            : `Stick axes, ${pad.sticks ? 'custom' : 'standard'}. Press to set them by pushing the sticks`
                        }
                        onClick={beginSticks}
                      >
                        {pad.sticks ? 'CUSTOM' : 'STANDARD'}
                      </button>
                      {pad.sticks && (
                        <button
                          className="ds-key remove"
                          aria-label="Reset stick axes to standard"
                          title="Reset stick axes to standard"
                          onClick={() => setSticks(undefined)}
                        >
                          ×
                        </button>
                      )}
                    </span>
                  </div>
                </>
              )}
              {p.pads.map(padRow)}
              {p.id === 'match' && (
                <div className="ds-bind-row">
                  <span className="ds-bind-label">Menu</span>
                  <span className="ds-keys">
                    <button
                      className={`ds-key${menuCapture ? ' capturing' : ''}`}
                      aria-label={`Menu button, ${padButtonLabel(bindings.pad.menuButton)}. Press to rebind`}
                      onClick={() => {
                        setNotice(null);
                        setStickCapture(false);
                        setMenuCapture(true);
                      }}
                    >
                      {padButtonLabel(bindings.pad.menuButton)}
                    </button>
                  </span>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
    );
  };

  /** one Hold | Toggle row of the card below, in the bind rows' own shape */
  const modeRow = (a: ModeAction) => {
    const mode = actionMode(bindings, a);
    return (
      <div className="ds-bind-row" key={a}>
        <span className="ds-bind-label">{ACTION_LABELS[a]}</span>
        <span className="ds-segs" role="group" aria-label={`${ACTION_LABELS[a]}: hold or toggle`}>
          {(['hold', 'toggle'] as const satisfies readonly PressMode[]).map((m) => (
            <button
              key={m}
              className={`ds-seg ${mode === m ? 'on' : ''}`}
              aria-pressed={mode === m}
              onClick={() => onChange(setActionMode(bindings, a, m))}
            >
              {m === 'hold' ? 'Hold' : 'Toggle'}
            </button>
          ))}
        </span>
      </div>
    );
  };

  /* HOLD OR TOGGLE (`ControlBindings.modes`). A card of its own, after the mechanism cards, and
     not a switch on each bind row: the mode is one setting for the keyboard and the pad, and a
     row in each column would be two controls for one value. */
  const modes = modeColumns(game, activeGame);
  /* does the season own a mode action? Only those are reset with it (`resetGame`): the rest are
     one setting for every season */
  const ownModes = game !== null && MODE_ACTIONS.some((a) => actionIsSeasonOnly(a) && actionUsedBy(a, game));
  const modePanel = modes.mech.length + modes.drive.length > 0 && (
    <section className="ds-panel" key={`modes-${game ?? 'all'}`}>
      <div className="ds-panel-h">
        <h2 className="ds-panel-title">Hold or toggle</h2>
      </div>
      <div className="ds-panel-body">
        <div className="ds-binds">
          {modes.mech.length > 0 && (
            <div className="ds-bind-col">
              <h3>Mechanisms</h3>
              {modes.mech.map(modeRow)}
            </div>
          )}
          {modes.drive.length > 0 && (
            <div className="ds-bind-col">
              <h3>Driving</h3>
              {modes.drive.map(modeRow)}
            </div>
          )}
        </div>
      </div>
    </section>
  );

  /** a scope's bind panels with the Hold or toggle card after the last mechanism card */
  const bindPanels = (list: BindPanel[]) => {
    const at = list.reduce((i, p, j) => (p.id === 'mechanisms' || p.id === 'season' ? j + 1 : i), list.length);
    const nodes = list.map((p) => (padOnly && p.id !== 'driving' && p.pads.length === 0 ? null : bindPanel(p)));
    return [...nodes.slice(0, at), modePanel, ...nodes.slice(at)];
  };

  /* TOUCH CONTROLS + TUTORIAL: ONE PANEL, TWO ROWS (design review 04-09). They were two
     head-only cards a section gap apart, one button each. TOUCH CONTROLS AT THE TOP (owner,
     2026-09-22): it sat in a "More" fold under the whole keyboard map, which on a phone — the
     one device it is for — was the last thing on the page. THE TUTORIAL STAYS ON THIS SCREEN:
     it is where somebody lands when the controls are what they do not understand, and the
     only way back in for a player who skipped the Modes page's first-run card. */
  const startPanel = (
    <section className="ds-panel">
      <div className={`ds-panel-body${coarse ? ' stack' : ''}`}>
        <div className="ds-ctl-row">
          <h2 className="ds-panel-title">Touch controls</h2>
          <button className="ds-btn small" onClick={onEditTouchControls}>
            Customize
          </button>
        </div>
        {/* MATCH VIEW (owner, 2026-12: both views, chosen in settings, never a button in the match). It is
            the Camera pick under Graphics, in the answers a touch screen needs, and it covers the
            2D games as well */}
        {coarse && (
          <OptRow
            label="Match view"
            value={matchViewOf(camera, has3d)}
            cols={has3d ? 'three' : 'two'}
            onPick={setCameraPref}
            options={matchViews(has3d)}
          />
        )}
        {onSetup && (
          <div className="ds-ctl-row">
            <h2 className="ds-panel-title">First-time setup</h2>
            <button className="ds-btn small" onClick={onSetup}>
              Start
            </button>
          </div>
        )}
        {onTutorial && (
          <div className="ds-ctl-row">
            <h2 className="ds-panel-title">{`${seasonFor(activeGame).name} tutorial`}</h2>
            <button className="ds-btn small" onClick={onTutorial}>
              Start
            </button>
          </div>
        )}
      </div>
    </section>
  );

  const scopeSwitch = (
    <>
      {/* THE SCOPE SWITCH, first, because it decides what everything under it is. A season's
          button carries a mark while one of its own rows has no bind (a Reset, or a stored map
          older than one of its actions), and a RED ring while it holds the bind the armed slot
          was refused (`conflict`). */}
      <div className="ds-bind-scope ds-segs" role="group" aria-label="Which games these binds are for">
        <button
          className={`ds-seg ${scope === 'all' ? 'on' : ''} ${conflict?.scope === 'all' && !listsHolder(conflict, scope) ? 'conflict' : ''}`}
          aria-pressed={scope === 'all'}
          onClick={() => switchScope('all')}
        >
          All games
        </button>
        {seasons.map((s) => {
          const unbound = seasonUnbound(bindings, s.key).length;
          return (
            <button
              key={s.key}
              className={`ds-seg ${scope === s.key ? 'on' : ''} ${conflict?.scope === s.key && !listsHolder(conflict, scope) ? 'conflict' : ''}`}
              aria-pressed={scope === s.key}
              aria-label={unbound ? `${s.name}, ${unbound} without a bind` : undefined}
              onClick={() => switchScope(s.key)}
            >
              {s.name}
              <span className={`ds-seg-dot${unbound ? ' lit' : ''}`} aria-hidden="true" />
            </button>
          );
        })}
      </div>
    </>
  );

  const panels =
    game === null ? (
      <>
        {bindPanels(allGamesPanels(activeGame))}

        {/* THE PAD'S BUTTONS — when a trigger counts as pressed, how long a combo's buttons wait,
            and whether the pad drives the menus. How a hand works, not what a button means, so
            every one is the same in every season. The `.ds-field` rows Audio and Graphics use:
            these were the only sliders in Configure drawn a different way. */}
        <section className="ds-panel">
          <div className="ds-panel-h">
            <h2 className="ds-panel-title">{padOnly ? 'Triggers and combos' : 'Gamepad'}</h2>
          </div>
          <div className="ds-panel-body stack">
            <PadSlider
              label="Trigger threshold"
              shown={`${Math.round(pad.triggerThreshold * 100)}%`}
              value={pad.triggerThreshold}
              min={0.1}
              max={0.9}
              step={0.05}
              onChange={(triggerThreshold) => setPad({ triggerThreshold })}
            />
            {/* THE COMBO WAIT. Disabled rather than hidden while no combo is bound: it does
                nothing then, and a row that appears when the first combo lands would move every
                row under it (§1.4 of the UI standard), whereas a greyed slider says it exists. */}
            <PadSlider
              label="Combo wait"
              shown={`${Math.round(pad.chordGraceMs)} ms`}
              value={pad.chordGraceMs}
              min={PAD_CHORD_GRACE_MIN_MS}
              max={PAD_CHORD_GRACE_MAX_MS}
              step={10}
              disabled={!anyCombo}
              onChange={(chordGraceMs) => setPad({ chordGraceMs })}
            />
            {/* the one rule a player cannot work out from the keycaps: how to make a combo, and
                that it beats its own buttons at a price */}
            <p className="ds-hint">
              Hold two or three buttons while binding to make a combo. Each of them then waits for the combo wait before it fires on its own.
            </p>
            <ToggleRow
              label="Controller menu navigation"
              value={pad.navEnabled}
              onPick={(navEnabled) => setPad({ navEnabled })}
            />
          </div>
        </section>
      </>
    ) : (
      bindPanels(seasonPanels(game))
    );

  return (
    <>
      {/* A PHONE LEADS WITH TOUCH (design review 18-15). The scope switch and the whole
          keyboard/gamepad grid are unusable without a keyboard or a pad, and they filled the
          page under the one panel a touch device can use — so on a coarse pointer they fold,
          closed, behind one disclosure. A tablet with a pad paired has it open. */}
      {coarse && !padOnly ? (
        <>
          {startPanel}
          <details className="ds-fold ds-bind-fold" open={padOn || undefined}>
            <summary>Keyboard &amp; gamepad bindings</summary>
            <div className="ds-fold-body">
              {scopeSwitch}
              {panels}
            </div>
          </details>
        </>
      ) : (
        <>
          {scopeSwitch}
          {game === null && !padOnly && startPanel}
          {panels}
        </>
      )}

      <div className={`ds-actions${padOnly ? ' ph-pad-reset' : ''}`}>
        {game === null ? (
          <button
            className="ds-btn"
            onClick={() => {
              if (
                !window.confirm(
                  'Reset all controls? Every keyboard and gamepad bind and every hold or toggle choice, in every game, goes back to its default.',
                )
              )
                return;
              setNotice(null);
              onChange(cloneBindings(DEFAULT_BINDINGS));
            }}
          >
            Reset to defaults
          </button>
        ) : (
          <button
            className="ds-btn"
            title={`${seasonFor(game).name}’s own binds${ownModes ? ' and hold or toggle choices' : ''} back to their defaults, and Intake and Shoot binds back on All games`}
            onClick={() => {
              const name = seasonFor(game).name;
              if (
                !window.confirm(
                  `Reset ${name} controls? Its own binds${ownModes ? ' and hold or toggle choices' : ''} go back to their defaults, and Intake and Shoot binds back to All games.`,
                )
              )
                return;
              setNotice(null);
              onChange(resetGame(bindings, game));
            }}
          >
            Reset {seasonFor(game).name}
          </button>
        )}
      </div>
    </>
  );
}

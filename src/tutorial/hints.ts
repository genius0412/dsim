import {
  actionMode,
  keyLabel,
  keyName,
  livePadBinds,
  padBindLabel,
  type KeyAction,
  type ModeAction,
  type PadAction,
} from '../input/bindings';
import { ACTION_LABELS } from '../ui/controlsLayout';
import type { Hint, HintKey, HintPart, TutorialHintCtx } from './types';

/**
 * HINTS NAME THE PLAYER'S OWN CONTROLS — the whole point of routing them through
 * `ControlBindings` rather than writing "press SPACE" into a string.
 *
 * Every keyboard action and every pad button in this app is rebindable
 * (`docs/area/ui.md`), and the tutorial is the first thing a new player meets. A hint that
 * names a default the player has already changed is worse than no hint: they press the key it
 * names, nothing happens, and the step they are stuck on is the one that was supposed to
 * teach them the control.
 *
 * ── WHY A PAD WINS WHEN ONE IS CONNECTED ──────────────────────────────────────
 * Somebody holding a controller is not looking at the keyboard, and the in-match overlay
 * already prints both (`GameView`'s "Press ENTER or START to start"). A step card has one
 * line, so it names the device in their hands and only that one, in every step.
 */

/**
 * THE ON-SCREEN BUTTON an action has on a touch pad, where it has one.
 *
 * ⚠️ IT DUPLICATES `GameMobileButton.label` AND IT HAS TO. This module is the shared engine and
 * the TUTORIAL lane asserts that `src/tutorial/` imports no game module — content hangs off the
 * slot, the engine does not reach back through it — so the labels a tutorial hint can name
 * are written here instead of read off `MobileControls`'s list. One going out of step shows up as a
 * hint naming a button that is not on screen, which is visible the moment anybody looks at a phone.
 *
 * An action absent here falls back to the KEY in `control`, so a hint that names one leaves that
 * clause out on touch, or passes the label itself. Start and Restart have no button on the pad.
 * Drive-mode (WHEELS) and the flywheel preset have one and are not in this list: no step names them,
 * and the games' `extras` pass their labels.
 */
const TOUCH_LABELS: Partial<Record<KeyAction, string>> = {
  intake: 'INTAKE',
  fire: 'SHOOT',
  catalyst: 'CATALYST',
  fling: 'THROW',
  bbNectar: 'HUMAN',
  bbPlaceNectar: 'NECTAR',
  bbPlace: 'POLLEN',
  park: 'PARK',
  flipFront: 'FLIP',
};

/** the name an unbound action is called by in the sentence that says so: the Controls row's own
 * label ("Shoot (hold)") without its parenthetical, so the player looks for the same words there. */
const actionName = (a: KeyAction): string => ACTION_LABELS[a].replace(/ \(.*\)$/, '');

/** the FIRST key bound to an action, as a keycap — or, when it is unbound, a `missing` part that
 * `resolveHint` turns into "Shoot has no key. Bind one in Controls." (design review 12-09). */
export function keyFor(ctx: TutorialHintCtx, action: KeyAction): HintKey {
  const k = ctx.bindings.keys[action][0];
  return k === undefined ? { key: '', missing: actionName(action) } : { key: keyLabel(k), name: keyName(k) };
}

/** the FIRST pad bind of an action — a face label, or a combo's buttons joined by `+` — or a
 * `missing` part when it has none. `padBinds` lists singles before combos, so a player who kept a
 * single is told the single. A bind paused by the triggers turning is skipped: Shoot on RT and A
 * is "A" then. */
export function padFor(ctx: TutorialHintCtx, action: PadAction): HintKey {
  const b = livePadBinds(ctx.bindings.pad, action)[0];
  return b === undefined ? { key: '', missing: actionName(action), pad: true } : { key: padBindLabel(b) };
}

/**
 * The control to name for one action: the pad button when a pad is connected, the key
 * otherwise.
 *
 * `pad` is optional because three keyboard actions have no pad twin (the tank right-side
 * pair, and the strafe/turn keys, which a pad does with a stick).
 */
export function control(ctx: TutorialHintCtx, key: KeyAction, pad?: PadAction): HintKey {
  if (ctx.gamepad && pad) return padFor(ctx, pad);
  // a PAD wins over touch: somebody who plugged one into a tablet is holding it, and the
  // on-screen pad is what they stopped using.
  if (ctx.touch && TOUCH_LABELS[key]) return { key: TOUCH_LABELS[key]! };
  return keyFor(ctx, key);
}

/** IS THIS CONTROL WHERE THE HINT SAYS IT IS: false for a touch button the player took off the pad, which Easy
 *  does to PARK, FLIP and PASS on every new phone. A clause that only mentions one is left out. */
export const inReach = (ctx: TutorialHintCtx, key: KeyAction): boolean => !ctx.touch || ctx.gamepad || !ctx.touchHidden?.includes(key);

/**
 * THE CARD'S OWN KEYCAPS: the control for one of the card's buttons, or null where there is nothing
 * to print (touch presses the button itself; an unbound action gets no empty cap).
 */
export function keyOrNull(ctx: TutorialHintCtx, action: 'start' | 'restart'): HintKey | null {
  if (ctx.touch && !ctx.gamepad) return null;
  const k = control(ctx, action, action);
  return k.missing === undefined ? k : null;
}

/** the way back out of a surface: Escape (never rebindable), or the pad's menu button */
export function menuKey(ctx: TutorialHintCtx): HintKey | null {
  if (ctx.gamepad) return { key: padBindLabel([ctx.bindings.pad.menuButton]) };
  return ctx.touch ? null : { key: 'ESC', name: 'Escape' };
}

/**
 * IS THIS HELD ACTION A TOGGLE FOR THIS PLAYER (`ControlBindings.modes`)? "Hold SPACE" is wrong for
 * a player who set Shoot to Toggle: a press turns it on and it stays on. The on-screen pad's buttons
 * are always held, so wherever `control` names a touch button the answer is no.
 */
function toggled(ctx: TutorialHintCtx, key: ModeAction, pad?: PadAction): boolean {
  const touchButton = !(ctx.gamepad && pad) && ctx.touch && !!TOUCH_LABELS[key];
  return !touchButton && actionMode(ctx.bindings, key) === 'toggle';
}

/** "hold SPACE", or "press SPACE" when Shoot is a toggle. `capital` opens a sentence. */
export function holdControl(ctx: TutorialHintCtx, key: ModeAction, pad?: PadAction, capital = false): Hint {
  const verb = toggled(ctx, key, pad) ? 'press' : 'hold';
  return say`${capital ? verb[0].toUpperCase() + verb.slice(1) : verb} ${control(ctx, key, pad)}`;
}

/** "with SHIFT held", or "with SHIFT toggled on" when Intake is a toggle */
export function withHeld(ctx: TutorialHintCtx, key: ModeAction, pad?: PadAction): Hint {
  return say`with ${control(ctx, key, pad)} ${toggled(ctx, key, pad) ? 'toggled on' : 'held'}`;
}

/**
 * COMPOSE A HINT — a template tag, so a step's copy still reads as one sentence:
 * `` say`Hold ${control(c, 'fire', 'fire')}. The turret tracks the goal for you.` ``.
 *
 * A value may be a string, a control, or another `Hint` (`driveHint`, or a clause that is `''`
 * on touch), and nested hints are flattened. ⚠️ If ANY control in it is unbound, the whole hint
 * becomes the one line that says so (`resolveHint`): a sentence composed around a missing key
 * reads "Hold .", and the step it is on is the one that was supposed to teach that control.
 */
export function say(strings: TemplateStringsArray, ...vals: (HintPart | Hint)[]): Hint {
  const out: HintPart[] = [];
  const put = (v: HintPart | Hint): void => {
    if (Array.isArray(v)) (v as Hint).forEach(put);
    else if (v !== '') out.push(v as HintPart);
  };
  strings.forEach((s, i) => {
    put(s);
    if (i < vals.length) put(vals[i]);
  });
  return out;
}

/** the hint as shown: if ANY control in it is unbound, the one line that says so. Applied once, at
 * the top (`runner.view`, `hintText`), not inside `say` — a nested `driveHint` collapsed early
 * would be pasted mid-sentence into the outer hint. */
export function resolveHint(h: Hint): Hint {
  const gap = h.find((p): p is HintKey => typeof p !== 'string' && p.missing !== undefined);
  return gap ? [`${gap.missing} has no ${gap.pad ? 'button' : 'key'}. Bind one in Controls.`] : h;
}

/** a hint as one plain string, each control inlined as its label — for checks and logs. */
export function hintText(h: Hint): string {
  return resolveHint(h).map((p) => (typeof p === 'string' ? p : p.key)).join('');
}

/**
 * HOW TO DRIVE, in this player's words.
 *
 * The keyboard form lists the four translation keys and the two turn keys, in the order a
 * driver's hand sits on them, and it reads the bound values so a rebound WASD prints as
 * whatever it is now — each one its own keycap, so `NUM8NUM4…` cannot run together. The pad form
 * names the stick the player picked for driving (`pad.driveStick`) and what turns: the other
 * stick, or LT and RT (`pad.turnWith`), which is the only thing about a pad a driver has to be
 * told. It opens a sentence, so it is capitalised in every form (design review 12-08).
 *
 * A TANK (`ctx.tank`) has no strafe, so its keyboard line leaves the two strafe keys out. Set to one
 * side each, forward and back run the LEFT side and the tank pair the right, and on a pad the left
 * stick is the left side whatever the player picked for driving (`InputManager.poll`).
 */
export function driveHint(ctx: TutorialHintCtx): Hint {
  // the touch pad's two sticks carry their names on screen, whichever thumb drives
  if (!ctx.gamepad && ctx.touch) return [{ key: 'DRIVE' }, ' stick to move, ', { key: 'TURN' }, ' stick to turn'];
  if (ctx.gamepad && ctx.tank === 'sides') return ['Left stick drives the left side, right stick the right'];
  if (ctx.gamepad) {
    const left = ctx.bindings.pad.driveStick === 'left';
    const turn = ctx.bindings.pad.turnWith === 'triggers' ? 'LT and RT' : left ? 'right stick' : 'left stick';
    return [`${left ? 'Left' : 'Right'} stick to drive, ${turn} to turn`];
  }
  const k = (a: KeyAction): HintKey => keyFor(ctx, a);
  if (ctx.tank === 'sides') return say`${k('driveUp')} and ${k('driveDown')} drive the left side, ${k('tankRightUp')} and ${k('tankRightDown')} the right`;
  if (ctx.tank) return say`${k('driveUp')} and ${k('driveDown')} to drive, ${k('rotateCCW')} and ${k('rotateCW')} to turn`;
  return say`${k('driveUp')}${k('driveLeft')}${k('driveDown')}${k('driveRight')} to drive, ${k('rotateCCW')} and ${k('rotateCW')} to turn`;
}

/** the control that TURNS the robot, in this player's words: the touch pad's stick by the name
 *  printed on it, a pad's other stick or its triggers, or the two bound keys (`driveHint`'s rule). A tank on
 *  one side each turns by running its sides opposite ways: the first pair is right, the second left. */
export function turnHint(c: TutorialHintCtx): Hint {
  if (c.tank === 'sides' && c.gamepad) return ['both sticks, pushed opposite ways'];
  if (c.tank === 'sides' && !c.touch)
    return say`${keyFor(c, 'driveUp')} and ${keyFor(c, 'tankRightDown')}, or ${keyFor(c, 'driveDown')} and ${keyFor(c, 'tankRightUp')}`;
  if (c.gamepad) return [c.bindings.pad.turnWith === 'triggers' ? 'LT and RT' : c.bindings.pad.driveStick === 'left' ? 'the right stick' : 'the left stick'];
  if (c.touch) return ['the ', { key: 'TURN' }, ' stick'];
  return say`${keyFor(c, 'rotateCCW')} and ${keyFor(c, 'rotateCW')}`;
}

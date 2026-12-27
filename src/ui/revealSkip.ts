import { maskPadButtons } from '../input/padNav';

/**
 * ONE PRESS SKIPS THE REVEAL AND DOES NOTHING ELSE.
 *
 * The sheet is live the moment the reveal is skipped, with focus on its primary action, and the press
 * that skipped it is still going: a held Enter repeats onto RUN AGAIN, a tap's click is hit-tested on
 * whatever is under the finger by then, R restarts the match. So a press is spent WHOLE here, down to its
 * release. (A pad button is dropped by the controller while a reveal is up, `GameController.setResultsCover`,
 * and masked until it comes up.)
 */

/** a key that is somebody else's: a browser shortcut, a function key, a modifier held for one */
const notAPress = (e: KeyboardEvent): boolean =>
  e.ctrlKey || e.metaKey || e.altKey || /^(F\d+|Control|Alt|AltGraph|Meta|OS|CapsLock|NumLock|ScrollLock|PrintScreen|Audio.*|Media.*|Unidentified)$/.test(e.key);

const eat = (e: Event): void => {
  e.preventDefault();
  e.stopImmediatePropagation();
};

/** swallow what is left of this key press: its repeats and its release */
function spendKey(code: string): void {
  const done = (): void => {
    window.removeEventListener('keydown', on, true);
    window.removeEventListener('keyup', on, true);
    window.removeEventListener('blur', done);
  };
  const on = (e: KeyboardEvent): void => {
    if (e.code !== code) return;
    // a fresh press of the same key is the player's next one, not the tail of this one
    if (e.type === 'keydown' && !e.repeat) return done();
    eat(e);
    if (e.type === 'keyup') done();
  };
  window.addEventListener('keydown', on, true);
  window.addEventListener('keyup', on, true);
  window.addEventListener('blur', done);
}

/** ...and of this pointer press: the mouse events that move focus, and the click */
function spendPointer(): void {
  const kinds = ['mousedown', 'mouseup', 'click'] as const;
  let timer = 0;
  const done = (): void => {
    window.clearTimeout(timer);
    kinds.forEach((k) => window.removeEventListener(k, on, true));
    window.removeEventListener('pointerup', up, true);
    window.removeEventListener('pointercancel', up, true);
    window.removeEventListener('pointerdown', done, true);
  };
  const on = (e: Event): void => {
    eat(e);
    if (e.type === 'click') done();
  };
  // a click follows its release within a few ms, or (a press dragged off, a long press) never
  const up = (): void => {
    timer = window.setTimeout(done, 400);
  };
  kinds.forEach((k) => window.addEventListener(k, on, true));
  window.addEventListener('pointerup', up, true);
  window.addEventListener('pointercancel', up, true);
  // after this event is over: the listener is for the NEXT press
  window.setTimeout(() => window.addEventListener('pointerdown', done, true), 0);
}

const padsDown = (): Map<string, number> => {
  const down = new Map<string, number>();
  for (const p of navigator.getGamepads?.() ?? [])
    p?.buttons.forEach((b, i) => {
      if (b.pressed || b.value > 0.5) down.set(`${p.index}:${i}`, i);
    });
  return down;
};

/**
 * Call `skip` on the first press of anything: pointer, key or pad button. What the driver was already
 * holding when the match ended is not a press. Returns `poll`, for the caller's frame loop (a pad has no
 * events), and `off`.
 */
export function watchSkip(root: HTMLElement, skip: () => void): { poll: () => void; off: () => void } {
  let held = padsDown();
  const onKey = (e: KeyboardEvent): void => {
    if (notAPress(e)) return;
    eat(e);
    if (e.repeat) return;
    spendKey(e.code);
    skip();
  };
  const onPointer = (e: PointerEvent): void => {
    if (e.button > 0) return;
    spendPointer();
    skip();
  };
  window.addEventListener('keydown', onKey, true);
  root.addEventListener('pointerdown', onPointer);
  // a click with no pointer behind it: a switch, a screen reader, a script
  root.addEventListener('click', skip);
  return {
    poll: () => {
      const now = padsDown();
      const pressed = [...now.keys()].some((k) => !held.has(k));
      held = now;
      if (!pressed) return;
      maskPadButtons(now.values());
      skip();
    },
    off: () => {
      window.removeEventListener('keydown', onKey, true);
      root.removeEventListener('pointerdown', onPointer);
      root.removeEventListener('click', skip);
    },
  };
}

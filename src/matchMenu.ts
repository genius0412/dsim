import type { KeyAction } from './input/bindings';
import type { MatchPhase } from './types';

/** WHAT THE MATCH MENU ASKS BEFORE (`ui/GameView.tsx`, `game.ts`). DOM-free, so `npm test` runs the rules. */

/** A RUN A STRAY PRESS WOULD THROW AWAY: from the start of AUTO until its results are on screen, so the field
 *  settling after the buzzer counts. The start card and free drive have nothing to lose. */
export function runToLose(phase: MatchPhase, resultsUp: boolean): boolean {
  return phase === 'auto' || phase === 'transition' || phase === 'teleop' || (phase === 'post' && !resultsUp);
}

/** Space or Enter pressed on Start over by a player who gave that key to the robot (Space fires by default). They
 *  were driving, so it does not confirm; the restart and start binds still do. */
export function pressIsRobots(stroke: readonly string[], keys: Record<KeyAction, string[]>): boolean {
  return stroke.some(
    (k) => (k === ' ' || k === 'enter') && (Object.keys(keys) as KeyAction[]).some((a) => a !== 'start' && a !== 'restart' && keys[a].includes(k)),
  );
}

/** how long after the menu closed itself Esc does nothing: that press was meant for the menu */
export const MENU_GRACE_MS = 1500;

/** WHAT ESC AND THE PAD'S MENU BUTTON DO. `running` is a run this player is driving; `done` is the button editor's Done. */
export function menuKeyDoes(s: {
  open: boolean;
  running: boolean;
  turned: boolean;
  editing: boolean;
  reconnecting: boolean;
  /** ms since the menu closed itself (the results, a dropped link, a new countdown) */
  sinceClosed: number;
}): 'close' | 'open' | 'done' | 'wait' | 'leave' {
  if (s.open) return 'close';
  if (s.reconnecting || (s.running && s.turned)) return 'wait';
  if (s.editing) return 'done';
  if (s.running) return 'open';
  return s.sinceClosed < MENU_GRACE_MS ? 'wait' : 'leave';
}

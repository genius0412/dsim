import { tutorialAssists } from '../tutorial/runner';
import type { GameSettings } from '../types';
import type { Turn } from './device';

/** The rules for starting and leaving a run, apart from the components so the headless lane can run them. */

/** what stops a start, in the order it is told. Null: nothing does */
export type StartBlock = 'active' | 'closed' | 'pose' | 'update' | null;
export function startBlock(f: {
  /** a match to go back to */
  active: boolean;
  /** maintenance, or a restart about to happen */
  closed: boolean;
  /** the saved start position fits the robot */
  poseOk: boolean;
  /** a newer build has shipped */
  stale: boolean;
  /** the run places the robot itself (the tutorial, the importer's test drive), so a saved position is not in play */
  placesRobot?: boolean;
}): StartBlock {
  if (f.active) return 'active';
  if (f.closed) return 'closed';
  if (!f.placesRobot && !f.poseOk) return 'pose';
  return f.stale ? 'update' : null;
}

/**
 * THE SETTINGS A SOLO RUN IS PLAYED ON, never persisted.
 *
 * THE TUTORIAL: free drive (drivable from tick 0, never recorded), no practice robots in the way, Auto-fire
 * off (`tutorialAssists`), and no saved start position: each step places the robot, and RESET after "Keep
 * driving" must not use one that may not fit. `drive` is what the importer's test drive changes instead (`GameView`).
 *
 * `flat` is the 2D fallback. It is laid over the run's own settings and never over the player's: spread over
 * the player's, a lesson whose 3D chunk failed to load opened as a real match that could not be started.
 */
export function soloRunSettings(settings: GameSettings, run: { tutorial?: boolean; drive?: Partial<GameSettings>; flat?: boolean }): GameSettings {
  const own: Partial<GameSettings> = run.tutorial
    ? { mode: 'free', practiceSeats: {}, startPose: null, assists: tutorialAssists(settings.assists) }
    : (run.drive ?? {});
  return { ...settings, ...own, ...(run.flat ? { practicePhysics: '2d' as const } : {}) };
}

/** `ShellState.sub` on the match screen of a run with no server. The match route has no sub of its own */
export const SOLO_GAME_SUB = 'solo';
/**
 * The turn screen offers Back to Home. Not on an online match, which keeps running underneath, nor on a
 * ready-up. A solo run waits under the screen, and the tutorial starts from pages held upright, where a
 * player with rotation lock on had no way back.
 */
export const turnHasHome = (screen: string, sub: string | null, ready: boolean, turn: Turn): boolean =>
  turn === 'sideways' &&
  (screen === 'modes' || screen === 'configure' || (screen === 'matchmaking' && !ready) || (screen === 'game' && sub === SOLO_GAME_SUB));

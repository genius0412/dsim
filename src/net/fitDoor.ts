import type { GameId } from '../games/types';
import type { RobotSpec } from '../types';
import type { LobbyPlayer, PlayerPatch } from './protocol';
import { boundedFit } from '../sim/fitBudget';
import { sanitizePlayer, sanitizePlayerPatch } from './sanitize';

/**
 * A ROBOT THAT DOES NOT FIT IS REFUSED AT THE SERVER'S DOORS (`robot_refused`). The search for the nearest one that does
 * (`bbFitBuild`) is the builder's: a client has fitted its robot before it sends it, and a fitted robot needs one try.
 * What a door lets in is the robot it always was.
 */
const FIT_TRIES = 4;
export const ROBOT_UNFIT = 'Couldn’t use that robot. It doesn’t fit the current size rules. Refresh the page or update the app, then try again.';

type Player = ReturnType<typeof sanitizePlayer>;
const sentRobot = (raw: unknown): boolean => {
  const spec = (raw as { spec?: unknown } | null | undefined)?.spec;
  return typeof spec === 'object' && spec !== null;
};

/** the sanitized player of a `join` or `queue`, or null for a robot that does not fit. No robot sent is the game's own default, always taken */
export const admitPlayer = (raw: unknown, game: GameId): Player | null =>
  sentRobot(raw) ? boundedFit(FIT_TRIES, () => sanitizePlayer(raw, game)) : sanitizePlayer(raw, game);

/** ...and of an `update` patch */
export const admitPatch = (raw: unknown, current: LobbyPlayer, game: GameId): PlayerPatch | null =>
  boundedFit(FIT_TRIES, () => sanitizePlayerPatch(raw, current, game));

/**
 * A DRIVER THE SERVER CALLED TO A MATCH IS NEVER TURNED AWAY OVER A ROBOT: a staged room starts with its whole roster
 * or not at all, and a driver kept out can be charged for it. Where `admitPlayer` said no, theirs is searched in full,
 * once: `fitted` is the match's, by user id, and any later robot of theirs that does not fit is answered with that one.
 */
export function admitCalled(raw: unknown, game: GameId, fitted: Map<string, RobotSpec>, userId: string): Player {
  const had = fitted.get(userId);
  if (had) return { ...sanitizePlayer({ ...(raw as object), spec: undefined }, game), spec: had, teamName: had.teamName, teamNumber: had.teamNumber };
  const player = sanitizePlayer(raw, game);
  fitted.set(userId, player.spec);
  return player;
}

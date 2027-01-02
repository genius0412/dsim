import type { GameId } from '../games/types';
import type { RobotSpec } from '../types';
import type { LobbyPlayer, PlayerPatch } from './protocol';
import { boundedFit } from '../sim/fitBudget';
import { sanitizePlayer, sanitizePlayerPatch } from './sanitize';

/**
 * A ROBOT THAT DOES NOT FIT IS REFUSED AT THE SERVER'S DOORS (`robot_refused`). The search for the nearest one that does
 * (`bbFitBuild`) is the builder's: a client has fitted its robot before it sends it, and a fitted robot needs one try.
 * What a door lets in is the robot it always was.
 *
 * ⚠️ A PAGE FROM BEFORE THE SIZE RULES SENDS ROBOTS NOBODY HAS FITTED (half of the builds production could make), and
 * a saved robot is the nearest one that fits, not a refusal. So one that needs more is searched for further, as long as
 * the door has spent no more than a twentieth of its time on that: this thread runs everyone's match, and `MORE_TRIES`
 * can be a quarter of a second of it. Past either, refused.
 */
const FIT_TRIES = 4;
const MORE_TRIES = 512;
let moreFrom = 0;
function fitted<T>(fn: () => T): T | null {
  const quick = boundedFit(FIT_TRIES, fn);
  const at = performance.now();
  if (quick !== null || at < moreFrom) return quick;
  const more = boundedFit(MORE_TRIES, fn);
  const now = performance.now();
  moreFrom = now + (now - at) * 20;
  return more;
}
export const ROBOT_UNFIT = 'Couldn’t use that robot. It doesn’t fit the current size rules. Refresh the page or update the app, then try again.';

type Player = ReturnType<typeof sanitizePlayer>;
const sentRobot = (raw: unknown): boolean => {
  const spec = (raw as { spec?: unknown } | null | undefined)?.spec;
  return typeof spec === 'object' && spec !== null;
};

/** the sanitized player of a `join` or `queue`, or null for a robot that does not fit. No robot sent is the game's own default, always taken */
export const admitPlayer = (raw: unknown, game: GameId): Player | null =>
  sentRobot(raw) ? fitted(() => sanitizePlayer(raw, game)) : sanitizePlayer(raw, game);

/** ...and of an `update` patch */
export const admitPatch = (raw: unknown, current: LobbyPlayer, game: GameId): PlayerPatch | null =>
  fitted(() => sanitizePlayerPatch(raw, current, game));

/**
 * A DRIVER THE SERVER CALLED TO A MATCH IS NEVER TURNED AWAY OVER A ROBOT: a staged room starts with its whole roster
 * or not at all, and a driver kept out can be charged for it. Where `admitPlayer` said no, theirs is searched in full,
 * once: `kept` is the match's, by user id, and any later robot of theirs that does not fit is answered with that one.
 */
export function admitCalled(raw: unknown, game: GameId, kept: Map<string, RobotSpec>, userId: string): Player {
  const had = kept.get(userId);
  if (had) return { ...sanitizePlayer({ ...(raw as object), spec: undefined }, game), spec: had, teamName: had.teamName, teamNumber: had.teamNumber };
  const player = sanitizePlayer(raw, game);
  kept.set(userId, player.spec);
  return player;
}

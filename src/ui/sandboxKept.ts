import type { GameSettings } from '../types';
import type { GameId, RobotSpec } from '../types';
import { deepEqual } from '../net/settingsKeep';

/**
 * WHAT A ROBOT HAD AS A SANDBOX ONE, per game, so switching it to Standard and back loses nothing this
 * visit. It belongs to THAT robot: `owner` is the standard build the switch left behind, carried along
 * as the player edits it (`carrySandboxKept`, from the builder's own edits and nowhere else). Any other
 * way a robot arrives (a preset, a saved robot, the lobby, another game) leaves `owner` where it was, so
 * the robot now on is not it and starts its sandbox settings fresh. Compared by value, because names
 * repeat and a settings round trip makes a new object of the same robot.
 */
const NUMBERS = ['sandbox', 'massLb', 'flywheel', 'driveRpm', 'tankRpm', 'length', 'width', 'heightIn', 'groundClearance', 'ballStorage', 'catapultRange', 'catapultYaw'] as const satisfies readonly (keyof RobotSpec)[];
export type SandboxNumbers = Partial<Pick<RobotSpec, (typeof NUMBERS)[number]>>;

/** `left` is the standard robot the switch itself made, so a number the player set on it afterwards is told
 *  from one the switch only brought inside a standard robot's range */
const kept = new Map<GameId, { owner: RobotSpec; left?: RobotSpec; numbers: SandboxNumbers }>();

/** `spec` is about to switch to Standard: keep its sandbox numbers */
export function keepSandbox(game: GameId, spec: RobotSpec): void {
  kept.set(game, { owner: spec, numbers: Object.fromEntries(NUMBERS.map((k) => [k, spec[k]])) });
}

/** the builder edited `from` into `to`: numbers kept for `from` are `to`'s now */
export function carrySandboxKept(game: GameId, from: RobotSpec, to: RobotSpec): void {
  const k = kept.get(game);
  if (!k || !deepEqual(k.owner, from)) return;
  if (!k.left && !to.sandbox) k.left = to;
  k.owner = to;
}

/** the sandbox numbers kept for this robot, less any the player has changed since, or undefined when they
 *  are another robot's */
export function sandboxKeptFor(game: GameId, spec: RobotSpec): SandboxNumbers | undefined {
  const k = kept.get(game);
  if (!k || !deepEqual(k.owner, spec)) return undefined;
  const { left, numbers } = k;
  return Object.fromEntries(Object.entries(numbers).filter(([key]) => key === 'sandbox' || !left || deepEqual(left[key as keyof RobotSpec], spec[key as keyof RobotSpec])));
}

/**
 * The settings with an assist changed. An assist edit writes ONTO THE ROBOT (`spec.assists`) and mirrors to
 * the active `assists`, so the choice is saved with the build: it rides saved-robot slots, the per-game
 * loadout and account sync. The builder's Driving panel and a phone's Controls both write through here.
 */
export function withAssists(settings: GameSettings, patch: Partial<GameSettings['assists']>): GameSettings {
  const assists = { ...settings.assists, ...patch };
  const spec = { ...settings.spec, assists };
  carrySandboxKept(settings.game, settings.spec, spec);
  return { ...settings, spec, assists };
}

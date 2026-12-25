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
export type SandboxNumbers = Pick<RobotSpec, 'sandbox' | 'massLb' | 'flywheel'>;

const kept = new Map<GameId, { owner: RobotSpec; numbers: SandboxNumbers }>();

/** `spec` is about to switch to Standard: keep its sandbox numbers */
export function keepSandbox(game: GameId, spec: RobotSpec): void {
  kept.set(game, { owner: spec, numbers: { sandbox: spec.sandbox, massLb: spec.massLb, flywheel: spec.flywheel } });
}

/** the builder edited `from` into `to`: numbers kept for `from` are `to`'s now */
export function carrySandboxKept(game: GameId, from: RobotSpec, to: RobotSpec): void {
  const k = kept.get(game);
  if (k && deepEqual(k.owner, from)) k.owner = to;
}

/** the sandbox numbers kept for this robot, or undefined when they are another robot's */
export function sandboxKeptFor(game: GameId, spec: RobotSpec): SandboxNumbers | undefined {
  const k = kept.get(game);
  return k && deepEqual(k.owner, spec) ? k.numbers : undefined;
}

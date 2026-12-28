import { CHAIN_PRESETS } from '../games/chain/config';
import { intakeMountOf, isTurreted, shooterMountOf } from '../games/chain/mounts';
import { moduleFor } from '../games';
import type { PresetFilter } from '../games/module';
import type { GameId } from '../games/types';
import { ROBOT_PRESETS } from '../config';
import { coercePlayerSpec, newPlayerSettings, switchGame } from '../settings';
import { coerceAssists, PLAYER_ASSISTS } from '../sim/spawn';
import { flywheelEq } from '../sim/flywheelSpec';
import { sameSandbox } from '../sim/sandbox';
import { zeroPowerOf } from '../sim/zeroPower';
import type { GameSettings, RobotSpec } from '../types';
import { shotRange } from './robotLabels';

/**
 * A GAME'S PRESETS, AS EVERY SCREEN READS THEM: the builder, Play's New robot, and first-time setup.
 * One reader, because the `slot ? … : decode ? … : chain` choice was spelled three times. DOM-free.
 */
export interface PresetSet {
  list: readonly RobotSpec[];
  matches(spec: RobotSpec, preset: RobotSpec): boolean;
  /** a real, documented robot with no team number to say so: the "Real robot" badge */
  real?(preset: RobotSpec): boolean;
  filters: readonly PresetFilter[];
  /** what a new player starts with, badged "Good first pick" */
  first: RobotSpec;
}

/** does the current spec exactly match a preset? (value compare) */
/** a preset match is about the BUILD only: name/team/number are never compared. */
export function specMatches(a: RobotSpec, b: RobotSpec): boolean {
  return (
    a.length === b.length &&
    a.width === b.width &&
    a.intake === b.intake &&
    a.massLb === b.massLb &&
    a.drivetrain === b.drivetrain &&
    a.driveRpm === b.driveRpm &&
    (a.tankRpm ?? 0) === (b.tankRpm ?? 0) &&
    zeroPowerOf(a) === zeroPowerOf(b) &&
    a.flywheelInertia === b.flywheelInertia &&
    a.canSort === b.canSort &&
    // the launcher: turret or fixed, its hood and its flywheel (all absent on a turret build)
    (a.launcher ?? 'turret') === (b.launcher ?? 'turret') &&
    a.hoodDeg === b.hoodDeg &&
    flywheelEq(a.flywheel, b.flywheel) &&
    sameSandbox(a, b)
  );
}

/** Chain Reaction preset match: the shared drivetrain/size/mass/rpm build PLUS the
 * CR-specific loadout (archetype, intake design, storage, clearance). Flywheel inertia
 * is ignored (CR doesn't use it). */
function chainSpecMatches(a: RobotSpec, b: RobotSpec): boolean {
  return (
    a.length === b.length &&
    a.width === b.width &&
    a.massLb === b.massLb &&
    a.drivetrain === b.drivetrain &&
    a.driveRpm === b.driveRpm &&
    (a.tankRpm ?? 0) === (b.tankRpm ?? 0) &&
    zeroPowerOf(a) === zeroPowerOf(b) &&
    (a.scoreMode ?? 'turret') === (b.scoreMode ?? 'turret') &&
    (a.chainIntake ?? 'sweeper') === (b.chainIntake ?? 'sweeper') &&
    intakeMountOf(a) === intakeMountOf(b) &&
    shooterMountOf(a) === shooterMountOf(b) &&
    (a.ballStorage ?? 0) === (b.ballStorage ?? 0) &&
    (a.groundClearance ?? 0) === (b.groundClearance ?? 0) &&
    sameSandbox(a, b)
  );
}

/** DECODE and Chain Reaction fill no `presets` slot: these are their two inline arms. No "Real robot" badge
 *  in either: a real team's card prints its number and name */
const DECODE_SET: Omit<PresetSet, 'first'> = {
  list: ROBOT_PRESETS,
  matches: specMatches,
  // the words its cards carry; all but the kit robot are real teams' and aim themselves
  filters: ['Close range', 'Mid range', 'Long range'].map((label) => ({ id: label, label, has: (s) => shotRange(s.flywheelInertia) === label })),
};
const CHAIN_SET: Omit<PresetSet, 'first'> = {
  list: CHAIN_PRESETS,
  matches: chainSpecMatches,
  filters: [
    { id: 'teams', label: 'Real teams', has: (s) => s.teamNumber > 0 },
    { id: 'turret', label: 'Aims itself', has: (s) => isTurreted(s.scoreMode ?? 'turret') },
    { id: 'drum', label: 'Drum', has: (s) => s.scoreMode === 'drum' },
    { id: 'dumper', label: 'Dumper', has: (s) => s.scoreMode === 'dumper' },
  ],
};

export function presetsOf(game: GameId): PresetSet {
  const slot = moduleFor(game).presets;
  const set = slot ? { ...slot, filters: slot.filters ?? [] } : game === 'decode' ? DECODE_SET : CHAIN_SET;
  return { ...set, first: set.list.find((p) => p.name === slot?.first) ?? set.list[0] };
}

/** a filter every card answers the same way says nothing, so it is not offered */
export function usefulFilters(set: PresetSet): readonly PresetFilter[] {
  return set.filters.filter((f) => {
    const n = set.list.filter(f.has).length;
    return n > 0 && n < set.list.length;
  });
}

/**
 * A PRESET AS THE PLAYER'S ROBOT: the build and its own name, under their team, driven the way they drive. The name used to stay
 * the player's, so every preset picked in turn was "My Robot" and Play could not say which was on.
 * Their driving settings stay too: first-time setup asks which way is forward, and every pick after it
 * would otherwise put the card's own answer back.
 * Coerced like any other robot that is loaded (`coercePlayerSpec`).
 */
export function presetRobot(settings: GameSettings, preset: RobotSpec, who: RobotSpec = settings.spec): RobotSpec {
  return coercePlayerSpec({ ...preset, teamName: who.teamName, teamNumber: who.teamNumber, assists: settings.assists }, undefined, settings.game);
}

/** settings driving `spec`. Assists ride the robot, so the active ones follow it */
export const withRobot = (s: GameSettings, spec: RobotSpec): GameSettings => ({ ...s, spec, assists: coerceAssists(spec.assists, PLAYER_ASSISTS) });

/**
 * TO ANOTHER GAME, AND ONTO ITS FIRST PRESET WHEN THIS PLAYER HAS NEVER HAD A ROBOT THERE. `switchGame`
 * alone seeds the game's default spec, which matches no preset, so a new player's first robot read as
 * somebody's unsaved build.
 */
export function enterGame(s: GameSettings, game: GameId): GameSettings {
  if (s.game === game) return s;
  const fresh = !s.loadouts?.[game];
  const next = switchGame(s, game);
  if (!fresh) return next;
  // which way is forward is the player's answer, not a game's: it comes along
  const assists = { ...next.assists, fieldCentric: s.assists.fieldCentric };
  return { ...next, assists, spec: { ...presetRobot(next, presetsOf(game).first), assists } };
}

/** a player with nothing stored, on the newest season's first preset. No loadout is archived, so every other
 *  game starts on its own first preset too (`enterGame`) */
export function freshSettings(): GameSettings {
  const s = newPlayerSettings();
  return { ...s, loadouts: {}, spec: presetRobot(s, presetsOf(s.game).first) };
}

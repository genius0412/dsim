import type { PresetFilter } from '../module';
import { BB_HOOD_DEFAULT_DEG } from './config';
import { bbCarriesNectar, bbIntakeKindOf, bbIsTurreted, bbLauncherOf, bbLiftOf } from './mechs';

/** WHAT A PLAYER PICKS A BIOBUZZ ROBOT BY: how it aims, and which of the game's jobs it can do */
export const BB_PRESET_FILTERS: readonly PresetFilter[] = [
  { id: 'turret', label: 'Aims itself', has: (s) => bbIsTurreted(bbLauncherOf(s, BB_HOOD_DEFAULT_DEG)) },
  { id: 'nectar', label: 'Scores NECTAR', has: bbCarriesNectar },
  // a Box Tube puts NECTAR in, a ramp or side rollers take POLLEN out
  { id: 'flower', label: 'Reaches FLOWERS', has: (s) => !!bbLiftOf(s) || bbIntakeKindOf(s) !== 'sweeper' },
  { id: 'push', label: 'Pushes', has: (s) => s.drivetrain === 'tank' || s.drivetrain === 'butterfly' },
];

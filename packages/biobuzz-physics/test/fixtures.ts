/** Autos and robots for the tests. Every one is made here or is already a fixture of DSIM's own suite. */
import { readFileSync } from 'node:fs';
import { SIDE_ROLLER_IMPORT_BUILD, SIDE_ROLLER_IMPORT_V7 } from '../../../scripts/smoke-biobuzz/fixtures/sideRollerImport';
import { BB_FLOWERS, BB_HOOD_DEFAULT_DEG } from '../../../src/games/biobuzz/config';
import { BB_PRESET_LIST } from '../../../src/games/biobuzz/presets';
import { BB_DEFAULT_SPEC } from '../../../src/games/biobuzz/robotConfig';
import { bbLauncherOf } from '../../../src/games/biobuzz/mechs';
import { defaultImportSetup } from '../../../src/robotImport/geometry';
import { buildGlb, writeShareFile } from '../../../src/robotImport/shareFile';
import type { RobotSpec } from '../../../src/types';

const zenith = new URL('../../../scripts/smoke-biobuzz/fixtures/zenith/', import.meta.url);
export const fixture = (name: string): string => readFileSync(new URL(name, zenith), 'utf8');

export const preset = (name: string): RobotSpec => BB_PRESET_LIST.find((p) => p.name === name)!;
const withRamp = (s: RobotSpec): RobotSpec => ({ ...s, bbMech: { launcher: bbLauncherOf(s, BB_HOOD_DEFAULT_DEG), lift: s.bbMech?.lift ?? null, intake: { kind: 'ramp' } } });
export const RAMP: RobotSpec = withRamp(preset('Pollinator'));

const IMPORT: RobotSpec = { ...BB_DEFAULT_SPEC, ...SIDE_ROLLER_IMPORT_BUILD, name: 'Test import', imported: SIDE_ROLLER_IMPORT_V7 };
/** an imported robot with side rollers, and the same shape with a ramp */
export const IMPORTS = { rollers: IMPORT, ramp: { ...withRamp(IMPORT), name: 'Test ramp import' } };

/** the `.glb` DSIM's editor would export: a one-triangle model carrying the setup */
export function shareFile(spec: RobotSpec): Uint8Array {
  const glb = buildGlb({ asset: { version: '2.0' }, buffers: [{ byteLength: 4 }] }, new Uint8Array(4));
  return writeShareFile(glb, { game: 'biobuzz', name: spec.name, spec, setup: defaultImportSetup() });
}

type Json = Record<string, unknown>;
const at = (xIn: number, yIn: number): Json => ({ xIn, yIn });
const line = (id: string, to: Json, headingRad: number, more: Json = {}): Json => ({
  id,
  kind: 'path',
  segments: [{ kind: 'line', from: 'current', to }],
  heading: { mode: 'constant', headingRad },
  ...more,
});
const command = (id: string, name: string, args: Json = {}): Json => ({ id, kind: 'command', name, args });
const auto = (name: string, start: Json, steps: Json[]): string => JSON.stringify({ formatVersion: 3, name, alliance: 'BLUE', start: { pose: start }, steps });

/** shoot, put the ramp out, take a FLOWER's pollen, fold it, shoot again; `front` is the robot's own */
export function rampFlower(front: number): string {
  const f = BB_FLOWERS[2];
  const near = f.x - front;
  return auto('ramp-flower', { ...at(14, 40), headingRad: 0 }, [
    command('preload', 'shootAll', { count: 4 }),
    line('toFlower', at(near - 15, f.y + 1), 0),
    command('rampOut', 'setRamp', { state: 'DEPLOY' }),
    command('intakeOn', 'setIntake', { side: 'BOTH', state: 'FORWARD' }),
    line('intoFlower', at(near + 1, f.y + 1), 0, { timeoutS: 2.5, speedFraction: 0.6 }),
    line('backOff', at(near - 15, f.y + 1), 0),
    command('rampIn', 'setRamp', { state: 'STOW' }),
    line('back', at(14, 40), 0),
    command('again', 'shootAll', { count: 4 }),
  ]);
}

/** drive up to a FLOWER with the ramp folded, then try to put it out */
export function rampBlocked(front: number): string {
  const f = BB_FLOWERS[2];
  return auto('ramp-blocked', { ...at(f.x - front - 14, f.y), headingRad: 0 }, [
    line('up', at(f.x - front + 1, f.y), 0, { timeoutS: 1.5 }),
    command('rampOut', 'setRamp', { state: 'DEPLOY' }),
    { id: 'hold', kind: 'wait', seconds: 0.5 },
  ]);
}

/** into the HIVE's base bar */
export const INTO_HIVE = auto('into-hive', { ...at(50, 0), headingRad: Math.PI }, [line('in', at(20, 0), Math.PI, { timeoutS: 2 })]);
/** along the open rear of the blue side */
export const STROLL = auto('stroll', { ...at(20, 45), headingRad: 0 }, [line('go', at(50, 45), 0)]);

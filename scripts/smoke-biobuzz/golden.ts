/**
 * THE GOLDEN LANE — BIOBUZZ's `step()` output, pinned per SIM_VERSION.
 *
 * The same guard `scripts/smoke.ts` runs for DECODE and Chain Reaction (see
 * `scripts/simGolden.ts` for what is hashed and why): fixed seeds, fixed robots, a scripted
 * integer command stream, and the whole world hashed at checkpoints. A failure means BIOBUZZ's
 * sim output moved. If that was meant to be byte-identical it is a regression; if it is a real
 * behaviour change, bump SIM_VERSION in `src/config.ts` (SIM_VERSION is shared by all three
 * games, so the DECODE/CR table in `smoke.ts` gets a new row too) and add a row here.
 */
import type { RobotCommand, World } from '../../src/types';
import { SIM_DT, SIM_VERSION } from '../../src/config';
import { createBiobuzzWorld } from '../../src/games/biobuzz/spawn';
import { biobuzzStep } from '../../src/games/biobuzz/step';
import { BB_FIXED_FLY_DEFAULT } from '../../src/games/biobuzz/config';
import { BB_PRESET_LIST } from '../../src/games/biobuzz/presets';
import { judgeGolden, runGolden, scriptedCommand, type GoldenScene } from '../simGolden';
import { intakeStaysDown, setup, type Check } from './harness';

const GOLDEN: Record<number, Record<string, string[]>> = {
  4: {
    'biobuzz 2v2 (2d)': ['926a9efb3a6fd405', '5964243fef3a0eef', 'b218de7d9d7aa585', '7c02693b304f497e', '88861b0b6bf62b48', '68a0d4a30bce61db'],
    'biobuzz solo (3d)': ['e8a9e6d3c4cdd1f3', 'b30ba035341ddf1d', '3be4e047934c6014'],
  },
  5: {
    'biobuzz 2v2 (2d)': ['e25d6570d218c2d2', '683a19150e00f499', '26119334de40d3f5', '58e510fc59739850', '550a47769dbee4a6', '12d78e500f83a54e'],
    'biobuzz solo (3d)': ['d519c92daeaeff1e', '12ef7941c78c6823', 'd46fe240f75c7ca5'],
  },
  // exact phase lengths (`clockExpired`, also in BIOBUZZ's own phase machine); the 3D solo scene
  // ends inside AUTO, so it is unchanged
  6: {
    'biobuzz 2v2 (2d)': ['e25d6570d218c2d2', '683a19150e00f499', '26119334de40d3f5', '58e510fc59739850', 'fc95c371776b52b8', '9862699b7f18a07c'],
    'biobuzz solo (3d)': ['d519c92daeaeff1e', '12ef7941c78c6823', 'd46fe240f75c7ca5'],
  },
  // `SIM_PATCH` 10 (2026-10-24): a POLLEN + NECTAR intake takes the opponent's NECTAR, and the 2v2
  // scene's double turret and dumper meet some by tick 800. The live scene is re-pinned, and the
  // same scene stamped patch 9 — how a replay recorded before it re-simulates — must still land on
  // the hashes the row had, which is what keeps those replays exact without a SIM_VERSION bump.
  7: {
    // `SIM_PATCH` 13 (2026-11-01): G407/G408 per TU07. Only penalty state moves (the G407 re-arm
    // window counts fewer instances in this scene); physics is identical, measured position by
    // position. Stamped 12, the scene still lands on the row it had.
    // `SIM_PATCH` 16 (2026-12-25): the intake is open at its ends, so a robot takes elements it used to
    // push along. Stamped 15, the scene still lands on the row it had. The 3D solo scene meets none
    // at its side, and did not move: to everything but an element the robot is the same body.
    // `SIM_PATCH` 17 (2026-12-25): the launcher stands on the upper body, so it releases higher, the 3D
    // chassis is solid up to it, and the cards name their heights. Stamped 16, both scenes still land
    // on the rows they had.
    // `SIM_PATCH` 18 (2026-12-26): the grip starts where the drawn wheels touch an element, half an inch
    // under the roller line. Stamped 17, the 2v2 scene lands on the row it had. The 3D solo did not move.
    // `SIM_PATCH` 21 (2026-12-26): every launcher stands whole on the deck, so launch points moved. The rule has no
    // gate, so every row here was re-pinned. With only the old launch points put back, all six 2D rows returned.
    'biobuzz 2v2 (2d)': ['b6de866d418a04c1', '377c41aa087be576', '95ab134e6456a841', '8b4d45c657ff943a', 'cc8924d7d99086d2', '9fd93432e363ecd1'],
    'biobuzz 2v2 (2d) @ patch 17': ['b6de866d418a04c1', 'a7ec9a1a9153ddab', '86044352433e5d69', 'd5a63a84c6ee8623', '836c154688c129a1', '29bd692a94c9a78a'],
    'biobuzz 2v2 (2d) @ patch 16': ['23608f2f3842829d', '6351f0b44ce433f8', '47ebda2519ada4e4', '17dabf519a4ceb76', '2baf49a550b6170f', '6a477908efc95046'],
    'biobuzz 2v2 (2d) @ patch 15': ['5a66267682c32b9d', 'fbddc20db9715262', 'bf4a3e2405c13086', '3c9f300d76d11b26', '21093ec22a31fa12', '61c760e1a28ad32b'],
    'biobuzz 2v2 (2d) @ patch 12': ['5a66267682c32b9d', 'fbddc20db9715262', 'bf4a3e2405c13086', '3c9f300d76d11b26', '21093ec22a31fa12', '61c760e1a28ad32b'],
    'biobuzz 2v2 (2d) @ patch 9': ['5a66267682c32b9d', 'cf83df3099ac1ec8', '6063ff23ef6457e6', '0095a6a6ca3daa8b', '4a09a611673520d7', '80c3052c07add69d'],
    // `SIM_PATCH` 20 (2026-12-26): the 3D robot starts with its intake folded, so with no intake out in front of
    // it for the first ticks, and lifts it when its four preloaded POLLEN leave no room. The rule has no gate; with
    // the intake held down the scene still lands on the row it had, which is '@ intake down'.
    'biobuzz solo (3d)': ['a239d1bccdc2451a', '44e235b7a46814d7', '3a856df47903264a'],
    'biobuzz solo (3d) @ intake down': ['27a3b3c27b32c55c', 'e12f9c74a7155f49', '10d4acf24b9d3603'],
    'biobuzz solo (3d) @ patch 16': ['d860a0b0ad95d853', '8e848e3749205423', '372d3bfa9ffebddd'],
  },
};

/** the shared driver plus BIOBUZZ's own buttons, pulsed on their own rhythms */
const bbCommand = (id: number, tick: number): RobotCommand => ({
  ...scriptedCommand(id, tick),
  bbPlace: (tick + id * 37) % 200 < 12,
  bbPlaceNectar: (tick + id * 53) % 330 < 10,
  bbNectar: (tick + id * 71) % 270 < 8,
  bbRamp: (tick + id * 89) % 600 < 6,
  bbPass: (tick + id * 97) % 410 < 8,
});

const armed = (w: World): World => {
  w.match.preCountdown = 1;
  return w;
};

/** the robots these scenes were pinned with. The StarterBot card ran the kit's setpoint wheel until
 *  2026-12-25 and a standard robot no longer has one, so the scene names it. */
const preset = (i: number, heights = true) => {
  const { heightIn, ...rest } = BB_PRESET_LIST[i % BB_PRESET_LIST.length];
  // the cards named no height until `SIM_PATCH` 17, so a stamped scene has none
  const p = heights ? { ...rest, heightIn } : rest;
  return p.name === 'StarterBot' ? { ...p, flywheel: { ...BB_FIXED_FLY_DEFAULT, rpm: [...BB_FIXED_FLY_DEFAULT.rpm] } } : p;
};

export function goldenChecks(check: Check): void {
  const scenes: GoldenScene[] = [
    {
      name: 'biobuzz 2v2 (2d)',
      game: 'biobuzz',
      build: () =>
        armed(
          createBiobuzzWorld('match', 31, [
            setup(0, 'blue', preset(0), 0),
            setup(1, 'red', preset(1), 0),
            setup(2, 'blue', preset(2), 1),
            setup(3, 'red', preset(3), 1),
          ]),
        ),
      step: biobuzzStep,
      command: bbCommand,
      ticks: 2400,
      every: 400,
    },
    {
      name: 'biobuzz 2v2 (2d) @ patch 17',
      game: 'biobuzz',
      build: () =>
        armed(
          createBiobuzzWorld('match', 31, [
            setup(0, 'blue', preset(0), 0),
            setup(1, 'red', preset(1), 0),
            setup(2, 'blue', preset(2), 1),
            setup(3, 'red', preset(3), 1),
          ]),
        ),
      patch: 17,
      step: biobuzzStep,
      command: bbCommand,
      ticks: 2400,
      every: 400,
    },
    {
      name: 'biobuzz 2v2 (2d) @ patch 16',
      game: 'biobuzz',
      build: () =>
        armed(
          createBiobuzzWorld('match', 31, [
            setup(0, 'blue', preset(0, false), 0),
            setup(1, 'red', preset(1, false), 0),
            setup(2, 'blue', preset(2, false), 1),
            setup(3, 'red', preset(3, false), 1),
          ]),
        ),
      patch: 16,
      step: biobuzzStep,
      command: bbCommand,
      ticks: 2400,
      every: 400,
    },
    {
      name: 'biobuzz 2v2 (2d) @ patch 15',
      game: 'biobuzz',
      build: () =>
        armed(
          createBiobuzzWorld('match', 31, [
            setup(0, 'blue', preset(0, false), 0),
            setup(1, 'red', preset(1, false), 0),
            setup(2, 'blue', preset(2, false), 1),
            setup(3, 'red', preset(3, false), 1),
          ]),
        ),
      patch: 15,
      step: biobuzzStep,
      command: bbCommand,
      ticks: 2400,
      every: 400,
    },
    {
      name: 'biobuzz 2v2 (2d) @ patch 9',
      game: 'biobuzz',
      build: () =>
        armed(
          createBiobuzzWorld('match', 31, [
            setup(0, 'blue', preset(0, false), 0),
            setup(1, 'red', preset(1, false), 0),
            setup(2, 'blue', preset(2, false), 1),
            setup(3, 'red', preset(3, false), 1),
          ]),
        ),
      patch: 9,
      step: biobuzzStep,
      command: bbCommand,
      ticks: 2400,
      every: 400,
    },
    {
      name: 'biobuzz 2v2 (2d) @ patch 12',
      game: 'biobuzz',
      build: () =>
        armed(
          createBiobuzzWorld('match', 31, [
            setup(0, 'blue', preset(0, false), 0),
            setup(1, 'red', preset(1, false), 0),
            setup(2, 'blue', preset(2, false), 1),
            setup(3, 'red', preset(3, false), 1),
          ]),
        ),
      patch: 12,
      step: biobuzzStep,
      command: bbCommand,
      ticks: 2400,
      every: 400,
    },
    {
      name: 'biobuzz solo (3d)',
      game: 'biobuzz',
      build: () => armed(createBiobuzzWorld('match', 32, [setup(0, 'blue', preset(0), 0)], undefined, '3d')),
      step: biobuzzStep,
      command: bbCommand,
      ticks: 900,
      every: 300,
    },
    {
      name: 'biobuzz solo (3d) @ intake down',
      game: 'biobuzz',
      build: () => armed(intakeStaysDown(createBiobuzzWorld('match', 32, [setup(0, 'blue', preset(0), 0)], undefined, '3d'))),
      step: biobuzzStep,
      command: bbCommand,
      ticks: 900,
      every: 300,
    },
    {
      name: 'biobuzz solo (3d) @ patch 16',
      game: 'biobuzz',
      // (patch 20's fold and lift have no gate, so they are taken out: this row pins the rules it is stamped with)
      build: () => armed(intakeStaysDown(createBiobuzzWorld('match', 32, [setup(0, 'blue', preset(0, false), 0)], undefined, '3d'))),
      patch: 16,
      step: biobuzzStep,
      command: bbCommand,
      ticks: 900,
      every: 300,
    },
  ];
  for (const scene of scenes) {
    const { hashes, world } = runGolden(scene, SIM_DT);
    const [ok, detail] = judgeGolden(scene, hashes, GOLDEN, SIM_VERSION, 'scripts/smoke-biobuzz/golden.ts');
    check(`golden: ${scene.name} re-simulates bit-identically under SIM_VERSION ${SIM_VERSION}`, ok, detail);
    // a scene of robots parked where they spawned pins nothing
    const spawn = scene.build();
    const far = Math.max(...world.robots.map((r, i) => Math.hypot(r.pos.x - spawn.robots[i].pos.x, r.pos.y - spawn.robots[i].pos.y)));
    check(`golden: ${scene.name} is not vacuous (a robot drove away from its spawn)`, world.tick === scene.ticks && far > 12, `tick ${world.tick} · ${world.match.phase} · furthest ${far.toFixed(1)} in`);
  }
}

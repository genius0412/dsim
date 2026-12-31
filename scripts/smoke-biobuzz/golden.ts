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
import { judgeGolden, runGolden, scriptedCommand, type GoldenScene } from '../simGolden';
import { OLD_PRESET_LIST } from './fixtures/oldPresets';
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
    // `SIM_PATCH` 22 (2026-12-27): a double turret has a lip over the intake, so it stands where it was asked to, and a
    // single turret for both elements has the NECTAR head, on a deck 0.85 in lower. No gate, so the 2D rows, which carry
    // both, were re-pinned; the 3D solo carries neither and did not move.
    // `SIM_PATCH` 23 (2026-12-28): the 2D intake is folded for the start too, so robots are seated nearer the wall. No
    // gate. With the intakes held down the scene lands on the row it had, '@ intake down', and so does every stamped row.
    // `SIM_PATCH` 25 (2026-12-28): a brief push of an opponent's NECTAR is bulldozing (G408). Only penalty state moves;
    // `fixed.ts` pins the physics apart from it. Stamped 24, the scene still lands on the row it had.
    // `SIM_PATCH` 26 (2026-12-28): a robot over the size rules is trimmed, and the scene's Forager is 14 in long, not 15. No
    // gate, so every 2D row was re-pinned; the StarterBot of the 3D solo is the size it was.
    // `SIM_PATCH` 30 (2026-12-30): G407's time to let one go, the AUTO-to-TELEOP break, and G402's shoves (`putThere`) and
    // one foul for one crossing. Only penalty state moves; `fixed.ts`
    // pins the physics apart from it. Stamped 29, the scene still lands on the row it had.
    'biobuzz 2v2 (2d)': ['9edc59df5e756131', 'ab787e4507d46288', 'b097275bc992319a', 'b3da93e226b10025', '96216f4688784783', '8175a2c0a67ca942'],
    'biobuzz 2v2 (2d) @ patch 29': ['e73f4f09835c2a5a', '27f64560727c9c70', '9d19f1a53e220eed', 'd64c33f037509580', '3d1bfd2739841cd6', 'a15d7365ecffd994'],
    'biobuzz 2v2 (2d) @ patch 24': ['e73f4f09835c2a5a', 'ca9dfa55fb95560b', 'd5a4bf253edd92fd', 'e4914c7d9db812e8', '9a7617d8fb76888e', '899bbd351320f3a4'],
    'biobuzz 2v2 (2d) @ intake down': ['ec629ae50170c3db', 'dd42346db5c48c39', '6a25e70a06139728', 'a431b847689371f0', '722396467768f8bf', 'd5f347c019f56911'],
    'biobuzz 2v2 (2d) @ patch 17': ['ec629ae50170c3db', 'c75565f8d508714b', 'c48a9f9dea1a8660', '3f579555e0d0e90a', '3677df43f3cc10f8', '8edfc9d67800c633'],
    'biobuzz 2v2 (2d) @ patch 16': ['43bd74131866b068', '2dc48f89640e8d93', '5b27ef4f245f4ee3', '0d8976615481ee74', '3a1c2b2c3cf4c106', '3782b1ecc51b4587'],
    'biobuzz 2v2 (2d) @ patch 15': ['13f8e8166bdb3f37', '4d4b2e698c129d85', 'fb2edbd35e94c4af', '6baca8c16e5b810b', 'b03ea96fd3e60db4', '5b053fe62ce625a0'],
    'biobuzz 2v2 (2d) @ patch 12': ['13f8e8166bdb3f37', '4d4b2e698c129d85', '77ff744810034722', 'db39f8e3cf376b14', '44bae5e5b5c16cef', 'b181a98659df92ee'],
    'biobuzz 2v2 (2d) @ patch 9': ['13f8e8166bdb3f37', 'ed7d0f0a15ffa7f4', '11b1d4f31a150669', '46d59dcdd8d91f09', 'fabda89ee79a211f', 'cc7f3502e2e7fe25'],
    // `SIM_PATCH` 20 (2026-12-26): the 3D robot starts with its intake folded, so with no intake out in front of
    // it for the first ticks, and lifts it when its four preloaded POLLEN leave no room. The rule has no gate; with
    // the intake held down the scene still lands on the row it had, which is '@ intake down'.
    // `SIM_PATCH` 24 (2026-12-28): the StarterBot's intake is bolted on, so this is the '@ intake down' row now. No gate.
    // With every intake folding again it lands on the row it had (a239d1bccdc2451a 44e235b7a46814d7 3a856df47903264a).
    'biobuzz solo (3d)': ['45c31c15a5da0a99', 'b49995c243dfdf42', 'b63243252933ba3f'],
    'biobuzz solo (3d) @ patch 29': ['27a3b3c27b32c55c', 'e12f9c74a7155f49', '10d4acf24b9d3603'],
    'biobuzz solo (3d) @ intake down': ['45c31c15a5da0a99', 'b49995c243dfdf42', 'b63243252933ba3f'],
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
  const { heightIn, ...rest } = OLD_PRESET_LIST[i % OLD_PRESET_LIST.length];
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
      name: 'biobuzz 2v2 (2d) @ patch 29',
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
      patch: 29,
      step: biobuzzStep,
      command: bbCommand,
      ticks: 2400,
      every: 400,
    },
    {
      name: 'biobuzz 2v2 (2d) @ patch 24',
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
      patch: 24,
      step: biobuzzStep,
      command: bbCommand,
      ticks: 2400,
      every: 400,
    },
    {
      // (stamped 24 so the row stays the one patch 23 was checked against)
      name: 'biobuzz 2v2 (2d) @ intake down',
      game: 'biobuzz',
      build: () =>
        armed(
          intakeStaysDown(createBiobuzzWorld('match', 31, [
            setup(0, 'blue', preset(0), 0),
            setup(1, 'red', preset(1), 0),
            setup(2, 'blue', preset(2), 1),
            setup(3, 'red', preset(3), 1),
          ])),
        ),
      patch: 24,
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
          intakeStaysDown(createBiobuzzWorld('match', 31, [
            setup(0, 'blue', preset(0), 0),
            setup(1, 'red', preset(1), 0),
            setup(2, 'blue', preset(2), 1),
            setup(3, 'red', preset(3), 1),
          ])),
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
          intakeStaysDown(createBiobuzzWorld('match', 31, [
            setup(0, 'blue', preset(0, false), 0),
            setup(1, 'red', preset(1, false), 0),
            setup(2, 'blue', preset(2, false), 1),
            setup(3, 'red', preset(3, false), 1),
          ])),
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
          intakeStaysDown(createBiobuzzWorld('match', 31, [
            setup(0, 'blue', preset(0, false), 0),
            setup(1, 'red', preset(1, false), 0),
            setup(2, 'blue', preset(2, false), 1),
            setup(3, 'red', preset(3, false), 1),
          ])),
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
          intakeStaysDown(createBiobuzzWorld('match', 31, [
            setup(0, 'blue', preset(0, false), 0),
            setup(1, 'red', preset(1, false), 0),
            setup(2, 'blue', preset(2, false), 1),
            setup(3, 'red', preset(3, false), 1),
          ])),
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
          intakeStaysDown(createBiobuzzWorld('match', 31, [
            setup(0, 'blue', preset(0, false), 0),
            setup(1, 'red', preset(1, false), 0),
            setup(2, 'blue', preset(2, false), 1),
            setup(3, 'red', preset(3, false), 1),
          ])),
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
      name: 'biobuzz solo (3d) @ patch 29',
      game: 'biobuzz',
      build: () => armed(createBiobuzzWorld('match', 32, [setup(0, 'blue', preset(0), 0)], undefined, '3d')),
      patch: 29,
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

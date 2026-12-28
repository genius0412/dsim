/**
 * INTAKE SCENES FOR `SIM_PATCH` 16 (`src/config.ts`): a robot strafing, turning and driving its
 * running intake through a field of loose elements, for every mount and intake kind in 2D and 3D,
 * each hashed after five seconds. The BIOBUZZ smoke holds them, stepped as a replay recorded under
 * patch 15, to the pins the code before patch 16 produced (solid side arms down to the tiles, a
 * grip that stopped at the bar's end). `npx tsx scripts/intake-pre16-scenes.ts 15` (or `live`)
 * prints them.
 */
import { unlabelled } from './simGolden';
import { stampReplayRules } from '../src/sim/replay';
import type { Artifact, RobotCommand, RobotSpec, World } from '../src/types';
import { SIM_DT } from '../src/config';
import { worldHash } from '../src/net/checksum';
import { createBiobuzzWorld } from '../src/games/biobuzz/spawn';
import { biobuzzStep } from '../src/games/biobuzz/step';
import { BB_NECTAR_R, BB_POLLEN_R } from '../src/games/biobuzz/config';
import { bbCoerce, cmd, intakeStaysDown, midDrive, setup } from './smoke-biobuzz/harness';
import { initPhysics } from '../src/sim/physicsEngine';
import { initPhysics3d } from '../src/games/biobuzz/sim3d/engine';

const fnv = (s: string): number => {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0;
  return h;
};

type Scene = { mount: 'front' | 'back' | 'side' | 'frontback'; kind: 'sweeper' | 'siderollers' | 'ramp'; feed: 'pollen' | 'mixed'; drivetrain: RobotSpec['drivetrain'] };
const SCENES: Scene[] = [
  { mount: 'front', kind: 'sweeper', feed: 'pollen', drivetrain: 'mecanum' },
  { mount: 'back', kind: 'sweeper', feed: 'mixed', drivetrain: 'xdrive' },
  { mount: 'side', kind: 'sweeper', feed: 'pollen', drivetrain: 'swerve' },
  { mount: 'frontback', kind: 'siderollers', feed: 'pollen', drivetrain: 'mecanum' },
  { mount: 'front', kind: 'ramp', feed: 'mixed', drivetrain: 'mecanum' },
];

/** strafe both ways, a diagonal, a turn and a drive, then a deployed ramp (a `ramp` build only) */
function command(k: number): RobotCommand {
  const leg = Math.floor(k / 50) % 6;
  const drive = [{ driveX: 1 }, { driveX: -1 }, { driveX: 0.6, driveY: 0.6 }, { rotate: 0.7 }, { driveY: 0.8 }, { driveX: -0.7, rotate: 0.3 }][leg];
  return cmd({ ...drive, intake: k % 140 < 125, fire: k % 90 > 80, bbRamp: k === 160 });
}

function scene(s: Scene, physics: '2d' | '3d', patch: number | undefined): string {
  const spec = bbCoerce({
    intakeMount: s.mount,
    drivetrain: s.drivetrain,
    bbMech: { launcher: { kind: 'turret', mount: 'center', hoodDeg: 75 }, lift: null, intake: { kind: s.kind, feed: s.feed } },
  });
  const w: World = createBiobuzzWorld('free', 77, [setup(0, 'blue', spec)], undefined, physics);
  // (patch 20's fold and lift have no gate: a pin from before it is run with the intake kept down)
  if (patch !== undefined) stampReplayRules(intakeStaysDown(w, s.kind === 'siderollers' && physics === '3d' ? { 0: { x: 33.82599999999999, y: 58.52400000007319 } } : {}), [], patch);
  else midDrive('free', w);
  const r = w.robots[0];
  w.balls = w.balls.filter((b) => b.state.kind !== 'ground' && b.state.kind !== 'held');
  r.hopper = [];
  r.autoIntake = false;
  r.pos = { x: 0, y: -44 };
  r.heading = 0;
  r.vel = { x: 0, y: 0 };
  let id = 9000;
  for (let i = 0; i < 9; i++) {
    for (let j = 0; j < 3; j++) {
      const x = -48 + i * 12 + j * 3;
      const y = -62 + j * 17;
      if (Math.hypot(x, y + 44) < 15) continue;
      const nectar = (i + j) % 4 === 0;
      w.balls.push({ id: id++, color: nectar ? 'blue' : 'yellow', r: nectar ? BB_NECTAR_R : BB_POLLEN_R, state: { kind: 'ground' }, pos: { x, y }, vel: { x: 0, y: 0 }, z: 0, vz: 0 } as Artifact);
    }
  }
  for (let k = 0; k < 300; k++) biobuzzStep(w, SIM_DT, new Map([[0, command(k)]]));
  return `held=${r.hopper.length} ${worldHash(w)}:${fnv(JSON.stringify(unlabelled(w)))}`;
}

/** every scene, stepped under `patch` (`undefined` = the live rules) */
export function intakePre16Scenes(patch: number | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const physics of ['2d', '3d'] as const) for (const s of SCENES) out[`${s.kind} ${s.mount} (${physics})`] = scene(s, physics, patch);
  return out;
}

if (process.argv[1]?.endsWith('intake-pre16-scenes.ts')) {
  await initPhysics();
  await initPhysics3d();
  const a = process.argv[2] ?? 'live';
  console.log(JSON.stringify(intakePre16Scenes(a === 'live' ? undefined : Number(a)), null, 2));
}

/**
 * THE "PICK A GAME" PICTURES (`public/setup/<game>-game.webp` and `-game-wide.webp`), drawn by the games' own renderers.
 * One composition for all three: a blue robot at the lower left, shooting at its goal at the upper right.
 * Retake them when a field changes: docs/area/ui.md, "FIRST-TIME SETUP".
 */
import type { ScenePose, SceneFrame } from '../../src/games/module';
import type { Artifact, ArtifactColor, RobotSpec, Vec2, World } from '../../src/types';
import { ROBOT_PRESETS } from '../../src/config';
import { BB_PRESETS } from '../../src/games/biobuzz/config';
import { createBiobuzzScene } from '../../src/games/biobuzz/scene/renderScene';
import { createBiobuzzWorld } from '../../src/games/biobuzz/spawn';
import { CHAIN_PARTICLE_R, CHAIN_PRESETS } from '../../src/games/chain/config';
import { createChainWorld } from '../../src/games/chain/spawn';
import { Renderer } from '../../src/render/renderer';
import { createWorld, DEFAULT_ASSISTS, type RobotSetup } from '../../src/sim/spawn';

/** a card is near square on a computer or a phone held sideways, and a strip on a narrow window (`phone-start.css`) */
const SIZES = { game: [720, 780], 'game-wide': [1200, 256] } as const;
type Shape = keyof typeof SIZES;

const setup = (spec: RobotSpec): RobotSetup => ({ id: 0, alliance: 'blue', spec, assists: DEFAULT_ASSISTS, startIndex: 0 });
const ball = (id: number, color: ArtifactColor, state: Artifact['state'], pos: Vec2, z = 0, r?: number): Artifact => ({
  id, color, state, pos, vel: { x: 0, y: 0 }, z, vz: 0, ...(r ? { r } : {}),
});

/** the robot at `from`, turned to `to`, its hopper emptied into a lob of `colors` toward it */
function shoot(w: World, from: Vec2, to: Vec2, colors: ArtifactColor[], [z0, z1, top]: [number, number, number], r?: number): void {
  const bot = w.robots[0];
  bot.pos = from;
  bot.heading = bot.turretHeading = Math.atan2(to.y - from.y, to.x - from.x);
  bot.hopper = [];
  w.match.phase = 'teleop';
  w.balls = w.balls.filter((b) => b.state.kind !== 'held' && Math.hypot(b.pos.x - from.x, b.pos.y - from.y) > 14);
  colors.forEach((color, i) => {
    const t = 0.24 + (0.66 * i) / (colors.length - 1);
    const pos = { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t };
    w.balls.push(ball(90_000 + i, color, { kind: 'flight', target: 'blue', by: 'blue' }, pos, z0 + (z1 - z0) * t + top * 4 * t * (1 - t), r));
  });
}

function decode(shape: Shape): HTMLCanvasElement {
  const w = createWorld('match', 4, [setup(ROBOT_PRESETS[0])]);
  shoot(w, shape === 'game' ? { x: -34, y: 30 } : { x: -47, y: 12 }, { x: -62, y: 62 }, ['purple', 'green', 'purple'], [4, 8, 4]);
  // a scored row on the ramp
  (['purple', 'green', 'purple', 'purple', 'green', 'purple'] as const).forEach((color, i) =>
    w.balls.push(ball(80_000 + i, color, { kind: 'rail', goal: 'blue', s: 2 + i * 5, v: 0, overflow: false }, { x: -69, y: 2 + i * 5 }, 10)),
  );
  return overhead(w, shape, shape === 'game' ? { x: -45.5, y: 42 } : { x: -56, y: 24 }, shape === 'game' ? 60 : 122, -Math.PI / 2);
}

function chain(shape: Shape): HTMLCanvasElement {
  const w = createChainWorld('match', 4, [setup(CHAIN_PRESETS[0])]);
  const from = shape === 'game' ? { x: 46, y: 21 } : { x: 60, y: 44 };
  const to = shape === 'game' ? { x: 86, y: -14 } : { x: 85, y: -6 };
  w.balls = [];
  // loose particles, clear of the robot, its shot and each other
  let seed = 11;
  const rnd = (): number => (seed = (seed * 16_807) % 2_147_483_647) / 2_147_483_647;
  for (let i = 0; i < 700; i++) {
    const p = { x: rnd() * 70, y: (rnd() - 0.5) * 140 };
    const along = Math.max(0, ((p.x - from.x) * (to.x - from.x) + (p.y - from.y) * (to.y - from.y)) / ((to.x - from.x) ** 2 + (to.y - from.y) ** 2));
    const off = Math.hypot(p.x - from.x - along * (to.x - from.x), p.y - from.y - along * (to.y - from.y));
    if (off < (along > 0.2 ? 5 : 16) || w.balls.some((b) => Math.hypot(b.pos.x - p.x, b.pos.y - p.y) < 4.2)) continue;
    w.balls.push(ball(i + 1, 'purple', { kind: 'ground' }, p, 0, CHAIN_PARTICLE_R));
  }
  // a ring on both hooks at one end of the goal
  w.chain!.catalysts.slice(0, 2).forEach((c, index) => (c.hook = { alliance: 'blue', index }));
  shoot(w, from, to, Array<ArtifactColor>(6).fill('purple'), [4, 6, 3], CHAIN_PARTICLE_R);
  return overhead(w, shape, shape === 'game' ? { x: 63, y: 3 } : { x: 70, y: 12 }, shape === 'game' ? 66 : 168, Math.PI / 2);
}

/** a 2D game from above, `inches` of field across, `at` in the middle */
function overhead(world: World, shape: Shape, at: Vec2, inches: number, angle: number): HTMLCanvasElement {
  const [w, h] = SIZES[shape];
  const c = Object.assign(document.createElement('canvas'), { width: w, height: h });
  const ctx = c.getContext('2d')!;
  const renderer = new Renderer();
  const scale = w / inches;
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  Object.assign(renderer.camera, {
    w, h, scale, viewAngle: angle,
    cx: w / 2 - (at.x * cos - at.y * sin) * scale,
    cy: h / 2 + (at.x * sin + at.y * cos) * scale,
  });
  renderer.render(ctx, world, null, 0);
  // light on the goal and darker corners, so the flat drawing sits beside the 3D one
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const glow = ctx.createRadialGradient(w * 0.62, h * 0.35, 0, w * 0.62, h * 0.35, w * 0.95);
  glow.addColorStop(0, 'rgba(190,215,255,0.14)');
  glow.addColorStop(0.45, 'rgba(120,140,180,0.03)');
  glow.addColorStop(1, 'rgba(0,0,0,0.5)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);
  return c;
}

async function biobuzz(shape: Shape): Promise<HTMLCanvasElement> {
  const [w, h] = SIZES[shape];
  const world = createBiobuzzWorld('match', 4, [setup(BB_PRESETS[0])], undefined, '3d');
  const near = shape === 'game';
  shoot(world, near ? { x: 50, y: -44 } : { x: 6, y: -56 }, { x: 14, y: 14 }, ['yellow', 'yellow', 'yellow', 'yellow'], [16, 44, 16], 1.5);
  const pose: ScenePose = near
    ? { eye: [118, -96, 50], target: [17, -11, 22], fovDeg: 44 }
    : { eye: [128, -84, 40], target: [4, -14, 30], fovDeg: 28 };
  const host = document.createElement('div');
  host.style.cssText = `position:fixed;left:0;top:0;width:${w}px;height:${h}px;opacity:0.01`;
  document.body.append(host);
  const scene = await createBiobuzzScene(host, { quality: 'high' });
  scene.resize(w, h, 2);
  const c = Object.assign(document.createElement('canvas'), { width: w, height: h });
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  const frame: SceneFrame = { alpha: 1, viewAngle: 0, camera: 'driver', width: w, height: h, dpr: 2, pose };
  // the venue lands after the field: keep drawing until it has
  for (let i = 0; i < 12; i++) {
    await new Promise((r) => setTimeout(r, 500));
    scene.render(world, frame);
    ctx.drawImage(scene.element, 0, 0, w, h);
  }
  scene.dispose();
  host.remove();
  return c;
}

document.documentElement.dataset.theme = 'dark';
for (const shape of Object.keys(SIZES) as Shape[]) {
  const row = document.body.appendChild(Object.assign(document.createElement('div'), { className: shape }));
  for (const [game, shot] of Object.entries({ biobuzz, decode, chain })) {
    const a = row.appendChild(Object.assign(document.createElement('a'), { download: `${game}-${shape}.webp`, title: 'Click to save' }));
    const c = await shot(shape);
    a.href = c.toDataURL('image/webp', 0.82);
    a.append(c);
  }
}
document.body.dataset.done = '1';

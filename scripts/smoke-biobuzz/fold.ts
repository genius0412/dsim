import type { Artifact, RobotCommand, RobotSpec, RobotState, World } from '../../src/types';
import { SIM_DT } from '../../src/config';
import { rot, wrapAngle } from '../../src/math';
import { decodeServerMsg, encodeMsg, localizeCommand, quantizeCommand } from '../../src/net/protocol';
import { CLIENT_CAPS, applyBallDelta, unslimWorld, type ServerMsg } from '../../src/net/protocol';
import { DEFAULT_ASSISTS, type RobotSetup } from '../../src/sim/spawn';
import { worldDigest } from '../../src/net/worldDigest';
import { Room, type Client } from '../../server/room';
import { BB_FLOWERS, BB_HALF_X, BB_HALF_Y, BB_NECTAR_R, BB_POLLEN_R, BB_START_POSES, bbHeightNow } from '../../src/games/biobuzz/config';
import {
  BB_STAGE_FOLDED,
  BB_STAGE_LIFTED,
  BB_STAGE_SWING_S,
  bbAutoIntakeArm,
  bbFoldedFootprint,
  bbIntakeArmMatters,
  bbIntakeFolds,
  bbIntakePosted,
  bbRampHeldUp,
  bbStageAtStart,
  bbStageKey,
  bbStagePose,
  bbStageRules,
  bbStageWaiting,
  type BbStageRule,
} from '../../src/games/biobuzz/intakeStage';
import { bbSizeLegal } from '../../src/games/biobuzz/legal';
import { bbFootprint, bbHopperCap, bbMouths, bbRampPose, bbRampSettled } from '../../src/games/biobuzz/robot';
import { bbLauncherOf } from '../../src/games/biobuzz/mechs';
import { BB_PRESET_LIST, bbSpecMatches } from '../../src/games/biobuzz/presets';
import { bbSpecKey } from '../../src/games/biobuzz/specKey';
import { sanitizePlayer } from '../../src/net/sanitize';
import { OLD_PRESET_LIST } from './fixtures/oldPresets';
import { SIDE_ROLLER_IMPORT_BUILD } from './fixtures/sideRollerImport';
import { BB_DEFAULT_SPEC } from '../../src/games/biobuzz/robotConfig';
import { bbLeftNow, bbWallsTouched } from '../../src/games/biobuzz/score';
import { createBiobuzzWorld } from '../../src/games/biobuzz/spawn';
import { bbEvalStart, bbSnapStart, bbStartBox, bbStartFootprint } from '../../src/games/biobuzz/start';
import { startMatch } from '../../src/sim/match';
import { biobuzzStep } from '../../src/games/biobuzz/step';
import { bbIntakeLay, stageAt, stagePose } from '../../src/games/biobuzz/scene/renderIntakeLay';
import { chassis3dPocketShapes, chassis3dReachShapes, chassis3dShapes } from '../../src/games/biobuzz/sim3d/bodies';
import { disposeEngineFor, engineFor, rewindEngineTo, robotBodyOf } from '../../src/games/biobuzz/sim3d/engineImpl';
import { createFullPredictor } from '../../src/games/biobuzz/sim3d/predict';
import { drawBiobuzzRobot } from '../../src/games/biobuzz/drawRobot';
import { step3d } from '../../src/games/biobuzz/sim3d/step3d';
import { bbCoerce, cmd, folding, setup, type Check } from './harness';

/**
 * FOLD lane: the intake's fold and lift are solid (`src/games/biobuzz/intakeStage.ts`, `SIM_PATCH` 20). A folded
 * robot stands closer to whatever its mouth faces, waits up for as long as something is under it, and comes down
 * by itself once there is room, onto nothing.
 */

const mech = (kind: string, launcher: unknown, feed = 'pollen'): Partial<RobotSpec> => ({ bbMech: { launcher, lift: null, intake: { kind, feed } } }) as Partial<RobotSpec>;
const BACK = { kind: 'turret', mount: 'back', hoodDeg: 70 };
const MID = { kind: 'turret', mount: 'center', hoodDeg: 70 };
/** every one of them asked to fold, which all but the two doubles do: their turret stands over a mouth on posts */
const BUILDS = ([
  ...OLD_PRESET_LIST.map((p): [string, Partial<RobotSpec>] => [p.name, p]),
  ['mixed front', { intakeMount: 'front', length: 15, width: 17, ...mech('sweeper', BACK, 'mixed') }],
  ['side rollers', { intakeMount: 'front', length: 15, width: 16, ...mech('siderollers', BACK) }],
  ['side mount', { intakeMount: 'side', drivetrain: 'mecanum', length: 15, width: 15, ...mech('sweeper', BACK) }],
  ['both ends', { intakeMount: 'frontback', drivetrain: 'swerve', length: 14, width: 16, ...mech('sweeper', MID) }],
  ['ramp', { intakeMount: 'front', length: 15, width: 16, ...mech('ramp', MID) }],
  ['mixed ramp', { intakeMount: 'front', length: 15, width: 16, ...mech('ramp', BACK, 'mixed') }],
  ['double, one intake', { intakeMount: 'front', length: 15.5, width: 16, ...mech('sweeper', { kind: 'twinturret', mount: 'front', mount2: 'back', hoodDeg: 70 }, 'mixed') }],
  ['double, two ramps', { intakeMount: 'frontback', length: 15, width: 16, ...mech('ramp', { kind: 'twinturret', mount: 'front', mount2: 'back', hoodDeg: 70 }, 'mixed') }],
  ['dumper', { intakeMount: 'front', length: 14, width: 16, ...mech('sweeper', { kind: 'dumper', mount: 'back', hoodDeg: 75 }) }],
] as [string, Partial<RobotSpec>][]).map(([name, p]): [string, Partial<RobotSpec>] => [name, folding(p)]);

/** the direction a mouth faces from the robot's front, and the stick that drives that way */
const ANGLE = { front: 0, back: Math.PI, left: Math.PI / 2, right: -Math.PI / 2 } as const;
function toward(edge: BbStageRule['edge'], v: number, intake = false): RobotCommand {
  const fwd = edge === 'front' ? v : edge === 'back' ? -v : 0;
  const side = edge === 'left' ? -v : edge === 'right' ? v : 0;
  return cmd({ driveY: fwd, driveX: side, leftDrive: fwd, rightDrive: fwd, intake });
}

/** a bare field with the given robots in it, folded, empty and still */
function scene(specs: Partial<RobotSpec>[], physics: '2d' | '3d' = '3d'): World {
  const w = createBiobuzzWorld('free', 7, specs.map((s, i) => setup(i, i ? 'red' : 'blue', s, i % 2)), undefined, physics);
  w.balls.length = 0;
  for (const f of w.biobuzz!.flowers) f.stack = [];
  for (const r of w.robots) {
    r.hopper = [];
    r.autoIntake = false;
    r.vel = { x: 0, y: 0 };
  }
  return w;
}
function put(r: RobotState, edge: BbStageRule['edge'], x: number, y: number, face: number): void {
  r.pos = { x, y };
  r.heading = wrapAngle(face - ANGLE[edge]);
}
const half = (r: RobotState, edge: BbStageRule['edge']): number => (edge === 'front' || edge === 'back' ? r.spec.length : r.spec.width) / 2;
const moved = (r: RobotState, from: { x: number; y: number; h: number; z: number }): number => Math.max(Math.hypot(r.pos.x - from.x, r.pos.y - from.y), Math.abs((r.z ?? 0) - from.z), Math.abs(wrapAngle(r.heading - from.h)) * 8);
const at = (r: RobotState): { x: number; y: number; h: number; z: number } => ({ x: r.pos.x, y: r.pos.y, h: r.heading, z: r.z ?? 0 });
const element = (id: number, x: number, y: number, nectar = false): Artifact =>
  ({ id, color: nectar ? 'blue' : 'yellow', r: nectar ? BB_NECTAR_R : BB_POLLEN_R, state: { kind: 'ground' }, pos: { x, y }, vel: { x: 0, y: 0 }, z: 0, vz: 0 }) as Artifact;
/** an element in front of mouth `edge`, `u` in past the chassis's edge and `v` along it */
function ahead(r: RobotState, edge: BbStageRule['edge'], u: number, v = 0): { x: number; y: number } {
  const n = rot({ x: half(r, edge) + u, y: v }, r.heading + ANGLE[edge]);
  return { x: r.pos.x + n.x, y: r.pos.y + n.y };
}

/** the deepest two robots' built solids are into each other, by the engine's own contacts */
function deepest(w: World, a: number, b: number): number {
  const e = engineFor(w);
  const [p, q] = [robotBodyOf(e, a)!, robotBodyOf(e, b)!];
  let worst = 0;
  for (let i = 0; i < p.numColliders(); i++)
    for (let j = 0; j < q.numColliders(); j++) {
      if (!p.collider(i).collisionGroups() || !q.collider(j).collisionGroups()) continue; // not there (`chassis3dSlots`)
      const c = p.collider(i).contactCollider(q.collider(j), 0);
      if (c) worst = Math.max(worst, -c.distance);
    }
  return worst;
}

export function foldChecks(check: Check): void {
  ruleChecks(check);
  startChecks(check);
  waitChecks(check, '3d');
  waitChecks(check, '2d');
  noseToNose(check);
  liftChecks(check);
  elementChecks(check);
  rampChecks(check);
  agreeChecks(check);
  spriteChecks(check);
  mountChecks(check);
}

/** FIXED OR FOLDING (`SIM_PATCH` 24; owner, 2026-12-28: "not all intakes lift up and down"): by the robot's size, unless
 *  its player says otherwise where that fits */
function mountChecks(check: Check): void {
  const SANDBOX = { shot: 'backspin' } as RobotSpec['sandbox'];
  const POSTED = { kind: 'twinturret', mount: 'front', mount2: 'back', hoodDeg: 70 };
  const build = (p: Partial<RobotSpec>, arm?: unknown): RobotSpec => {
    const m = bbCoerce(p).bbMech!;
    return bbCoerce(arm === undefined ? p : { ...p, bbMech: { ...m, intake: { ...m.intake!, arm } } });
  };
  const armOf = (s: RobotSpec): unknown => s.bbMech!.intake!.arm;
  const sweeper = (length: number, width: number, intakeMount: RobotSpec['intakeMount'] = 'front', launcher: unknown = MID, kind = 'sweeper'): Partial<RobotSpec> => ({ drivetrain: 'mecanum', intake: 'sloped', intakeMount, length, width, ...mech(kind, launcher) });

  // ---- the size's answer, either side of 18 in with everything out
  const ruled: [string, Partial<RobotSpec>, boolean][] = [
    ['front 15 x 17', sweeper(15, 17), false],
    ['front 15.5 x 17', sweeper(15.5, 17), true],
    ['front ramp 15 x 17', sweeper(15, 17, 'front', MID, 'ramp'), false],
    ['front ramp 15.5 x 17', sweeper(15.5, 17, 'front', MID, 'ramp'), true],
    ['side 15 x 12', sweeper(15, 12, 'side'), false],
    ['side 15 x 12.5', sweeper(15, 12.5, 'side'), true],
    ['both ends 12 x 16', sweeper(12, 16, 'frontback'), false],
    ['both ends 12.5 x 16', sweeper(12.5, 16, 'frontback'), true],
    // (its rollers stand 1.65 in past the reach)
    ['side rollers 13 x 16', sweeper(13, 16, 'front', MID, 'siderollers'), false],
    ['side rollers 13.5 x 16', sweeper(13.5, 16, 'front', MID, 'siderollers'), true],
  ];
  const off = ruled.filter(([, p, folds]) => {
    const s = build(p);
    return s.length !== p.length || s.width !== p.width || bbIntakeFolds(s) !== folds || armOf(s) !== undefined || (bbStageAtStart(s) !== undefined) !== folds;
  });
  check('mount/size: an intake is bolted on where the robot starts inside 18 in with it out, side rollers and all, and folds past that', off.length === 0, off.map((q) => q[0]).join('; '));

  // ---- a turret on posts over a mouth: bolted on, whatever the size or the pick
  const posted = [15, 16].flatMap((l) => [undefined, SANDBOX].map((sandbox) => build({ ...sweeper(l, 16, 'front', POSTED), sandbox }, 'folding')));
  check('mount/size: under a turret that stands on posts over it an intake is bolted on, on a robot that starts inside 18 in with it out, and cannot be asked to fold', posted.every((s) => bbIntakePosted(s) && (s.sandbox || (s.length === 15 && bbSizeLegal(s))) && !bbIntakeFolds(s) && armOf(s) === undefined && bbStageAtStart(s) === undefined && bbIntakeArmMatters(s)), JSON.stringify(posted.map((s) => [s.length, bbIntakePosted(s), armOf(s)])));

  // ---- the coercer: a pick is kept where it changes something and fits, and nowhere else
  const small = sweeper(14, 16);
  const big = sweeper(16, 16);
  const kept: [string, RobotSpec, unknown, boolean][] = [
    ['small, none', build(small), undefined, false],
    ['small, folding', build(small, 'folding'), 'folding', true],
    ['small, fixed', build(small, 'fixed'), undefined, false],
    ['big, none', build(big), undefined, true],
    ['big, folding', build(big, 'folding'), undefined, true],
    ['big, fixed', build(big, 'fixed'), undefined, true],
    ['big sandbox, fixed', build({ ...big, sandbox: SANDBOX }, 'fixed'), 'fixed', false],
    ['big sandbox, none', build({ ...big, sandbox: SANDBOX }), undefined, true],
    // grown past 18 in and back, a robot has the size's answer again
    ['small folding, grown and shrunk', bbCoerce({ ...bbCoerce({ ...build(small, 'folding'), length: 16 }), length: 14 }), undefined, false],
    ['sandbox fixed, made standard', bbCoerce({ ...build({ ...big, sandbox: SANDBOX }, 'fixed'), sandbox: undefined }), undefined, true],
    ...[1, null, 'Folding', {}, ['folding']].map((junk): [string, RobotSpec, unknown, boolean] => [`junk ${JSON.stringify(junk)}`, build(small, junk), undefined, false]),
  ];
  const wrong = kept.filter(([, s, arm, folds]) => armOf(s) !== arm || bbIntakeFolds(s) !== folds || JSON.stringify(bbCoerce(s)) !== JSON.stringify(s) || (arm === undefined && 'arm' in s.bbMech!.intake!));
  check('mount/coerce: a pick is stored only where it fits and is not what the size gives, Fixed past 18 in is a sandbox robot’s alone, and junk is dropped', wrong.length === 0, wrong.map(([n, s]) => `${n}: ${armOf(s)}`).join('; '));
  // no mouth here folds whatever is asked: the dumper stands where it would go
  const under = build({ ...sweeper(12, 14), ...mech('sweeper', { kind: 'dumper', mount: 'front', hoodDeg: 75 }, 'mixed') }, 'folding');
  const cad = bbCoerce({ ...SIDE_ROLLER_IMPORT_BUILD, bbMech: { ...bbCoerce(SIDE_ROLLER_IMPORT_BUILD).bbMech!, intake: { kind: 'siderollers', arm: 'folding' } } });
  check('mount/coerce: there is no pick on an imported robot, nor where no mouth could fold', !!cad.imported && armOf(cad) === undefined && !bbIntakeFolds(cad) && !bbIntakeArmMatters(cad) && bbLauncherOf(under, 0).mount === 'front' && armOf(under) === undefined && !bbIntakeArmMatters(under), JSON.stringify([armOf(cad), under.bbMech]));
  // what a lobby keeps of a robot a client sent
  const door = (spec: unknown): RobotSpec => sanitizePlayer({ name: 'a', spec }, 'biobuzz').spec;
  const sent = (s: RobotSpec, arm: unknown): unknown => ({ ...s, bbMech: { ...s.bbMech!, intake: { ...s.bbMech!.intake!, arm } } });
  check('mount/coerce: a room keeps a pick that is allowed and drops one that is not', armOf(door(sent(build(small), 'folding'))) === 'folding' && armOf(door(sent(build(big), 'fixed'))) === undefined && bbIntakeFolds(door(sent(build(big), 'fixed'))) && armOf(door(sent(posted[0], 'folding'))) === undefined);
  check('mount: the pick is part of the build, for a preset card and for the drawing kept of a robot', bbSpecMatches(BB_PRESET_LIST[0], BB_PRESET_LIST[0]) && !bbSpecMatches(bbCoerce(folding(BB_PRESET_LIST[0])), BB_PRESET_LIST[0]) && bbSpecKey(build(small, 'folding')) !== bbSpecKey(build(small)));

  // ---- in a match, in both physics
  for (const physics of ['3d', '2d'] as const) {
    const play = (spec: RobotSpec): { start: boolean; states: Set<string>; top: number; full: boolean; w: World } => {
      const w = createBiobuzzWorld('match', 5, [setup(0, 'blue', spec)], undefined, physics);
      const r = w.robots[0];
      const q = { start: !!r.bbStage, states: new Set<string>(), top: 0, full: false, w };
      r.autoIntake = false;
      const see = (): void => {
        q.states.add(JSON.stringify(r.bbStage ?? null));
        q.top = Math.max(q.top, bbStagePose(r, 0, w.time).lift);
      };
      startMatch(w);
      r.hopper = Array(bbHopperCap(r.spec)).fill('yellow');
      for (let t = 0; t < 120; t++, see()) biobuzzStep(w, SIM_DT, new Map([[0, cmd({ driveY: t < 40 ? 0.6 : 0 })]]));
      q.full = r.hopper.length === bbHopperCap(r.spec);
      r.hopper = [];
      for (let t = 0; t < 60; t++, see()) biobuzzStep(w, SIM_DT, new Map());
      disposeEngineFor(w);
      return q;
    };
    const [bolted, asked, wide] = [play(build(small)), play(build(small, 'folding')), play(build(big))];
    check(`mount/play ${physics}: a bolted intake is down from the start and stays there through a full hopper, and never has a state to send`, !bolted.start && bolted.full && bolted.states.size === 1 && bolted.states.has('null') && bolted.top === 0 && bbStageRules(build(small)).every((q) => !q.folds && q.lift === 0 && q.foldedOut === q.out) && bbStartFootprint(build(small)).front === bbFootprint(build(small)).front, [...bolted.states].join(' '));
    check(`mount/play ${physics}: the same robot asked to fold starts folded${physics === '3d' ? ' and lifts on a full hopper' : ', with no lift in 2D'}, as a bigger one does by itself`, [asked, wide].every((q) => q.start && q.full && q.top === (physics === '3d' ? 1 : 0) && q.states.has('null')) && bbStartFootprint(build(small, 'folding')).front < bbFootprint(build(small)).front - 2, `${asked.top} ${wide.top}`);
    // nothing holds a FLOWER ramp up on a bolted intake
    const w = scene([build(sweeper(14, 16, 'front', MID, 'ramp'))], physics);
    const r = w.robots[0];
    put(r, 'front', 0, -45, 0);
    biobuzzStep(w, SIM_DT, new Map([[0, cmd({ bbRamp: true })]]));
    const held = bbRampHeldUp(r, w.time);
    for (let t = 0; t < 2; t++) biobuzzStep(w, SIM_DT, new Map());
    check(`mount/ramp ${physics}: a FLOWER ramp on a bolted intake lowers at the press, from the first tick`, !held && !r.bbStage && bbRampPose(r, w.time) > 0, bbRampPose(r, w.time).toFixed(3));
    disposeEngineFor(w);
  }
  const lay = (s: RobotSpec): number => bbIntakeLay(s, bbMouths(s)[0]).fold;
  check('mount/draw: a bolted intake is laid out without a fold, the same one asked to fold with it', lay(build(small)) === 0 && lay(build(small, 'folding')) > 0);

  const got = BB_PRESET_LIST.map((p) => `${p.name} ${bbAutoIntakeArm(p)}`).join(', ');
  check('mount/preset: the starter robots have what their size gives them, and carry no pick', BB_PRESET_LIST.every((p) => armOf(p) === undefined) && got === 'Honeybee fixed, Pollinator folding, Trowel folding, Waggle folding, Sniper fixed, Skimmer folding, Mason fixed, Forager folding, Acorn fixed, Stinger folding, Beetle folding, StarterBot fixed', got);
}

/** the 2D sprite is clipped to the footprint the sim has: folded before the match, lowered after it */
function spriteChecks(check: Check): void {
  const bad: string[] = [];
  for (const [name, p] of BUILDS) {
    const w = createBiobuzzWorld('match', 5, [setup(0, 'blue', p)], undefined, '2d');
    const r = w.robots[0];
    r.pos = { x: 0, y: -45 };
    const clip = (): { front: number; rear: number; half: number } => {
      let rect: number[] = [];
      let got: number[] | null = null;
      const ctx = new Proxy({} as Record<string, unknown>, {
        get: (t, k) => k in t ? t[k as string] : k === 'rect' ? (...a: number[]) => void (rect = a) : k === 'clip' ? () => void (got ??= rect) : k === 'measureText' ? () => ({ width: 1 }) : () => ({ addColorStop: () => {} }),
        set: (t, k, v) => ((t[k as string] = v), true),
      });
      drawBiobuzzRobot(ctx as unknown as CanvasRenderingContext2D, r, false, [], { x: 0, y: 1 }, w);
      const [x, y, wide] = got!;
      return { front: wide + x, rear: -x, half: -y };
    };
    const same = (a: { front: number; rear: number; half: number }, b: typeof a): boolean => Math.max(Math.abs(a.front - b.front), Math.abs(a.rear - b.rear), Math.abs(a.half - b.half)) < 1e-6;
    if (!same(clip(), bbFoldedFootprint(r.spec, bbFootprint(r.spec)))) bad.push(`${name} at the start ${JSON.stringify(clip())}`);
    startMatch(w);
    for (let t = 0; t < 40; t++) biobuzzStep(w, SIM_DT, new Map());
    if (!same(clip(), bbFootprint(r.spec))) bad.push(`${name} once down ${JSON.stringify(clip())}`);
  }
  check('fold/sprite: the 2D robot is drawn inside its folded footprint before the match and its lowered one after', bad.length === 0, bad.slice(0, 4).join('; '));
}

/** the sim's short rules against the drawn layout they stand for, over the builder's range */
function ruleChecks(check: Check): void {
  const seen = new Set<string>();
  const past: [number, string][] = [];
  const over: [number, string][] = [];
  let folds = 0;
  let mouths = 0;
  let c = 0;
  const one = (spec: RobotSpec): void => {
    const rules = bbStageRules(spec);
    bbMouths(spec).forEach((m, i) => {
      const q = rules[i];
      const L = bbIntakeLay(spec, m);
      const name = `${m.edge} ${spec.length}x${spec.width}x${spec.heightIn} ${spec.intake} ${JSON.stringify(spec.bbMech)}`;
      mouths++;
      if (q.edge !== m.edge) past.push([99, `order: ${name}`]);
      if (q.folds) {
        folds++;
        past.push([L.out - q.foldedOut, name]);
      }
      if (q.lift) over.push([q.lift - (stageAt(L, L.ax, L.az, stagePose(L, 0, 0, L.lift))[1] - L.az), name]);
    });
  };
  for (const p of BB_PRESET_LIST) one(bbCoerce(folding(p)));
  for (const [drivetrain, length, width, heightIn] of [['mecanum', 13.5, 14, 14], ['swerve', 15, 17, 16], ['tank', 17, 17.5, 18], ['mecanum', 14, 18, 18], ['mecanum', 18, 14, 16]] as const)
    for (const intake of ['sloped', 'vector', 'triangle'] as const)
      for (const intakeMount of ['front', 'side', 'frontback'] as const)
        for (const kind of ['sweeper', 'siderollers', 'ramp'])
          for (const feed of ['pollen', 'mixed'])
            for (const [lk, mount, mount2] of [['turret', 'center'], ['turret', 'back'], ['turret', 'left'], ['twinturret', 'left'], ['twinturret', 'front', 'back'], ['twinturret', 'left', 'right'], ['dumper', 'back'], ['fixed', 'back']]) {
              if (c++ % 7) continue;
              const lift = c % 3 ? null : { kind: 'boxtube', mount: ['front-right', 'left', 'back'][c % 9 === 0 ? 0 : c % 9 === 3 ? 1 : 2] };
              const spec = bbCoerce({ drivetrain, length, width, heightIn, intake, intakeMount, bbMech: { launcher: { kind: lk, mount, ...(mount2 ? { mount2 } : {}), hoodDeg: 60 }, lift, intake: { kind, feed, arm: 'folding' } } } as unknown as Partial<RobotSpec>);
              const key = JSON.stringify([spec.length, spec.width, spec.heightIn, spec.intake, spec.intakeMount, spec.bbMech]);
              if (seen.has(key)) continue;
              seen.add(key);
              one(spec);
            }
  // ---- WHAT A START MEASURES: the chassis, near enough, whatever the intake (owner, 2026-12-27: "it is for smaller
  // footprint when beginning the game. but right now your flower ramp design makes it so that is the footprint")
  {
    const far: string[] = [];
    const starts: string[] = [];
    for (const [kind, feed, most] of [['sweeper', 'pollen', 0.25], ['sweeper', 'mixed', 1.25], ['ramp', 'pollen', 0.7], ['ramp', 'mixed', 1.4], ['siderollers', 'pollen', 1.35], ['siderollers', 'mixed', 3]] as const)
      for (const intakeMount of ['front', 'frontback', 'side'] as const) {
        const spec = bbCoerce(folding({ intakeMount, length: 15, width: 15, ...mech(kind, intakeMount === 'front' ? BACK : MID, feed) }));
        const f = bbFoldedFootprint(spec, bbFootprint(spec));
        const p = Math.max(f.front - spec.length / 2, f.rear - spec.length / 2, f.half - spec.width / 2);
        starts.push(`${kind} ${feed} ${intakeMount} ${p.toFixed(2)}`);
        const least = Math.min(...bbMouths(spec).map((_, i) => bbStageRules(spec)[i].out));
        // (a ramp robot with two intakes is 13 in long, R105, and its launcher nearer the mouth)
        if (p > (kind === 'ramp' && feed === 'pollen' && intakeMount !== 'front' ? 1.1 : most) + 1e-9 || p > least) far.push(starts[starts.length - 1]);
      }
    for (const [length, width, intakeMount, mount, mount2] of [[16, 16, 'front', 'front', 'back'], [15, 16, 'frontback', 'front', 'back'], [16, 16, 'front', 'left', 'right'], [14, 15, 'side', 'left', 'right']] as const)
      for (const kind of ['sweeper', 'ramp'] as const) {
        const spec = bbCoerce(folding({ intakeMount, length, width, ...mech(kind, { kind: 'twinturret', mount, mount2, hoodDeg: 70 }, 'mixed') }));
        const f = bbFoldedFootprint(spec, bbFootprint(spec));
        const p = Math.max(f.front - spec.length / 2, f.half - spec.width / 2);
        starts.push(`double ${kind} ${intakeMount} ${mount} ${p.toFixed(2)}${bbIntakePosted(spec) ? ' posted' : ''}`);
        // (under a turret on posts it is bolted on, and starts where it drives)
        if (bbIntakePosted(spec) ? p !== bbStageRules(spec)[0].out : p > 2.5) far.push(starts[starts.length - 1]);
      }
    // ...and the smallest: 10 in square, its launcher's head right over the mouth
    for (const kind of ['sweeper', 'ramp'] as const) for (const feed of ['pollen', 'mixed']) for (const intakeMount of ['front', 'side', 'frontback'] as const) {
      const spec = bbCoerce(folding({ intakeMount, length: 10, width: 10, heightIn: 16, intake: 'vector', ...mech(kind, MID, feed) }));
      const f = bbFoldedFootprint(spec, bbFootprint(spec));
      const p = Math.max(f.front - spec.length / 2, f.half - spec.width / 2);
      starts.push(`${spec.length} x ${spec.width} ${kind} ${feed} ${intakeMount} ${p.toFixed(2)}`);
      if (spec.length > 11 || spec.width > 11 || p > 2.5) far.push(starts[starts.length - 1]);
    }
    check('fold/footprint: before the match a robot 15 in square is its chassis and 0.25 in with a sweeper, 0.7 in with a FLOWER ramp (1.1 with two intakes), 1.4 in at most with either for NECTAR; a robot 10 in square 2.5 in at most, and a double too unless its turret stands on posts over the mouth', far.length === 0, (far.length ? far : starts).join('; '));
  }
  // a FLOWER ramp is up with its intake, and lowers only once that is down: held, tapped, or tapped twice (stays up)
  for (const physics of ['3d', '2d'] as const) {
    const run = (press: (t: number) => boolean): { early: number; down: number; out: number; swing: number; at: number } => {
      const w = scene([folding({ intakeMount: 'front', length: 15, width: 16, ...mech('ramp', MID) })], physics);
      const r = w.robots[0];
      put(r, 'front', 0, -45, 0);
      const q = { early: 0, down: -1, out: -1, swing: -1, at: 0 };
      for (let t = 0; t < 120; t++) {
        biobuzzStep(w, SIM_DT, new Map([[0, cmd({ bbRamp: press(t) })]]));
        q.at = bbRampPose(r, w.time);
        const up = bbStagePose(r, 0, w.time).fold > 0;
        if (up && (q.at > 0 || bbRampSettled(r, w.time))) q.early++;
        if (!up && q.down < 0) q.down = t;
        if (q.at > 0 && q.swing < 0) q.swing = t;
        if (bbRampSettled(r, w.time) && q.out < 0) q.out = t;
      }
      disposeEngineFor(w);
      return q;
    };
    const held = run(() => true);
    const tap = run((t) => t === 3 || t === 4);
    const twice = run((t) => t === 2 || t === 10);
    const s = JSON.stringify({ held, tap, twice });
    check(`fold/ramp ${physics}: a FLOWER ramp asked for at the start waits for its intake to come down, then lowers`, [held, tap].every((q) => q.early === 0 && q.down > 0 && q.swing >= q.down && q.out > q.swing && q.at === 1), s);
    check(`fold/ramp ${physics}: ...a tap is as good as a hold, and a second tap before then takes it back`, tap.out === held.out && twice.swing < 0 && twice.at === 0, s);
  }
  const top = (a: [number, string][]): [number, string] => a.reduce((p, q) => (q[0] > p[0] ? q : p), [-9, '']);
  const [a, b] = [top(past), top(over)];
  check(`fold/rule: a folded stage is drawn no more than 0.5 in past what is solid (${folds} of ${mouths} mouths fold)`, folds > 60 && a[0] <= 0.5, `${a[0].toFixed(2)}: ${a[1]}`);
  check('fold/rule: ...and within 0.25 in at 19 in 20', past.filter((q) => q[0] > 0.25).length <= past.length / 20, String(past.filter((q) => q[0] > 0.25).length));
  check('fold/rule: a lifted stage is drawn at least as high as its solid, within 0.2 in', over.length > 60 && b[0] <= 0.2, `${b[0].toFixed(2)}: ${b[1]}`);
  const im = createBiobuzzWorld('match', 3, [setup(0, 'blue', folding({}))], undefined, '2d');
  check('fold/rule: a 2D robot starts with the fold state its 3D twin has', JSON.stringify(im.robots[0].bbStage) === JSON.stringify(bbStageAtStart(im.robots[0].spec)) && !!im.robots[0].bbStage, String(im.robots[0].bbStage));
}

/** a start with the mouth at the wall: closer than it drives, touching nothing past the wall, and it is a start */
function startChecks(check: Check): void {
  const bad: string[] = [];
  let closer = 0;
  let n = 0;
  for (const [name, p] of BUILDS)
    for (const alliance of ['red', 'blue'] as const)
      for (let i = 0; i < BB_START_POSES.length; i++) {
        const w = createBiobuzzWorld('match', 5, [{ id: 0, alliance, spec: bbCoerce(p), assists: { ...DEFAULT_ASSISTS }, startIndex: i } as RobotSetup], undefined, '3d');
        const r = w.robots[0];
        const pose = { x: r.pos.x, y: r.pos.y, headingDeg: (r.heading * 180) / Math.PI };
        n++;
        const v = bbEvalStart(r.spec, pose, alliance);
        if (!v.legal) bad.push(`${name} ${alliance} ${i}: ${v.reason}`);
        const fold = bbFoldedFootprint(r.spec, bbFootprint(r.spec));
        if (bbFootprint(r.spec).rear - fold.rear > 1) closer++;
        const key = bbStageKey(r, w.time);
        const h = bbHeightNow(w, r.spec);
        for (const s of [...chassis3dShapes(r.spec, h, false, false, false, false, false, false, key), ...chassis3dPocketShapes(r.spec, h, false, false, false, false, false, key), ...chassis3dReachShapes(r.spec, h, false, false, key)]) {
          if (s.shape === 'round' || s.shape === 'prism') continue;
          for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
            const q = rot({ x: s.cx + a * s.hx, y: s.cy + b * s.hy }, r.heading);
            if (Math.abs(r.pos.x + q.x) > BB_HALF_X + 1e-6 || Math.abs(r.pos.y + q.y) > BB_HALF_Y + 1e-6) bad.push(`${name} ${alliance} ${i}: past the wall`);
          }
        }
        // before the match nothing moves, however long it waits
        const from = at(r);
        for (let t = 0; t < 30; t++) step3d(w, SIM_DT, new Map());
        if (moved(r, from) > 0.03 || r.bbStage?.some((q, k) => k % 2 === 0 && q > BB_STAGE_FOLDED)) bad.push(`${name} ${alliance} ${i}: moved ${moved(r, from).toFixed(3)} before the match`);
        disposeEngineFor(w);
      }
  check(`fold/start: every start is legal, inside the wall and still before the match, seated on the folded footprint (${n} starts, ${closer} with a mouth at the wall)`, bad.length === 0 && closer > 10, bad.slice(0, 4).join('; '));

  const spec = bbCoerce(folding(OLD_PRESET_LIST[0])); // a front sweeper
  const down = bbFootprint(spec);
  const face = { x: BB_HALF_X - 1, y: -4, headingDeg: 0 };
  const seat = bbSnapStart(spec, face, 'blue');
  const old = bbSnapStart(spec, face, 'blue', down);
  const box = bbStartBox(spec, seat);
  check('fold/start: the start editor seats a robot facing the wall about 2.5 in closer, its outline at the wall', seat.x - old.x > 2 && Math.abs(box.x1 - BB_HALF_X) < 0.05, `${(seat.x - old.x).toFixed(2)} in, outline ${(BB_HALF_X - box.x1).toFixed(3)} off`);
  check('fold/start: a pose saved with the lowered intake at the wall is still a legal start', bbEvalStart(spec, old, 'blue').legal, String(bbEvalStart(spec, old, 'blue').reason));
  for (const [what, pose] of [['folded', seat], ['lowered', old]] as const) {
    const w = createBiobuzzWorld('match', 5, [{ id: 0, alliance: 'blue', spec, assists: { ...DEFAULT_ASSISTS }, startIndex: 0, startPose: pose } as RobotSetup], undefined, '3d');
    const r = w.robots[0];
    const walls = w.biobuzz!.startWalls[0];
    w.match.preCountdown = 0.05;
    for (let t = 0; t < 90; t++) biobuzzStep(w, SIM_DT, new Map());
    check(`fold/start: a robot seated by its ${what} intake has a wall to LEAVE, and has not left it by standing still through the start of AUTO`, w.match.phase === 'auto' && walls !== 0 && !bbLeftNow(r, walls) && Math.abs(r.pos.x - pose.x) < 0.05, `walls ${walls}, ${bbWallsTouched(r)} at the end, moved ${(r.pos.x - pose.x).toFixed(3)}`);
    disposeEngineFor(w);
  }
  const w2 = createBiobuzzWorld('match', 5, [{ id: 0, alliance: 'blue', spec, assists: { ...DEFAULT_ASSISTS }, startIndex: 0, startPose: seat } as RobotSetup], undefined, '2d');
  const x2 = w2.robots[0].pos.x;
  startMatch(w2);
  for (let t = 0; t < 90; t++) biobuzzStep(w2, SIM_DT, new Map());
  check('fold/start: 2D seats it in the same place, and it stands there with the intake up until it drives off', Math.abs(x2 - seat.x) < 0.05 && Math.abs(w2.robots[0].pos.x - x2) < 0.01 && w2.robots[0].bbStage?.[0] === BB_STAGE_FOLDED && !bbLeftNow(w2.robots[0], w2.biobuzz!.startWalls[0]), `${x2.toFixed(2)} vs ${seat.x.toFixed(2)}, ${w2.robots[0].bbStage}`);
}

/** folded against a wall, a robot, a HIVE leg's foot and a FLOWER: it waits, comes down when backed off, collects */
function waitChecks(check: Check, physics: '2d' | '3d'): void {
  const other = bbCoerce(OLD_PRESET_LIST[0]);
  const F = BB_FLOWERS.reduce((a, b) => (b.x > a.x ? b : a)); // the one on the +x wall
  const spots: { name: string; x: number; y: number; face: number }[] = [
    { name: 'wall', x: BB_HALF_X - 22, y: -8, face: 0 },
    { name: 'robot', x: 45, y: -45, face: 0 },
    { name: 'HIVE leg', x: 46, y: 17, face: Math.PI },
    { name: 'FLOWER', x: F.x - 26, y: F.y, face: 0 },
  ];
  for (const spot of spots) {
    const bad: string[] = [];
    let worst = 0;
    let n = 0;
    for (const [name, p] of BUILDS) {
      const spec = bbCoerce(p);
      const rule = bbStageRules(spec).find((q) => q.folds);
      if (!rule) continue;
      n++;
      const pair = spot.name === 'robot';
      const w = scene(pair ? [p, other] : [p], physics);
      const [r, o] = w.robots;
      const i = bbStageRules(r.spec).findIndex((q) => q.edge === rule.edge);
      put(r, rule.edge, spot.x, spot.y, spot.face);
      const folded = [...r.bbStage!];
      if (pair) {
        // its flank a quarter inch off the folded face
        put(r, rule.edge, BB_HALF_X - other.width - rule.foldedOut - half(r, rule.edge) - 0.3, spot.y, 0);
        o.pos = { x: BB_HALF_X - other.width / 2 - 0.05, y: spot.y };
        o.heading = Math.PI / 2;
      } else {
        // driven up to it while it is kept folded
        for (let t = 0; t < 110; t++) {
          r.bbStage = [...folded];
          biobuzzStep(w, SIM_DT, new Map([[0, toward(rule.edge, 0.5)]]));
        }
      }
      r.bbStage = [...folded];
      for (let t = 0; t < 20; t++) biobuzzStep(w, SIM_DT, new Map());
      const from = at(r);
      const oFrom = o && at(o);
      for (let t = 0; t < 90; t++) biobuzzStep(w, SIM_DT, new Map());
      const still = Math.max(moved(r, from), o ? moved(o, oFrom) : 0);
      worst = Math.max(worst, still);
      if (still > 0.05) bad.push(`${name} moved ${still.toFixed(3)}`);
      if (r.bbStage?.[2 * i] !== BB_STAGE_FOLDED || !bbStageWaiting(r)) bad.push(`${name} did not wait (${r.bbStage})`);
      if (o && physics === '3d' && deepest(w, 0, 1) > 0.02) bad.push(`${name} is ${deepest(w, 0, 1).toFixed(3)} in inside it`);
      // it takes nothing while it waits, even an element right in the mouth
      const x = ahead(r, rule.edge, Math.min(1.6, rule.out - 1));
      const early = element(900, x.x, x.y);
      w.balls.push(early);
      for (let t = 0; t < 20; t++) biobuzzStep(w, SIM_DT, new Map([[0, toward(rule.edge, 0, true)]]));
      if (r.hopper.length || early.state.kind === 'held') bad.push(`${name} took one while up`);
      w.balls.length = 0;
      // ...backs off
      const back = o && at(o);
      let down = -1;
      for (let t = 0; t < 120; t++) {
        biobuzzStep(w, SIM_DT, new Map([[0, toward(rule.edge, t < 45 ? -0.5 : 0)]]));
        if (down < 0 && bbStagePose(r, i, w.time).fold === 0) down = t;
      }
      if (down < 0 || r.bbStage?.[2 * i]) bad.push(`${name} never came down`);
      if (o && moved(o, back) > 0.1) bad.push(`${name} pushed the other ${moved(o, back).toFixed(3)}`);
      // ...and collects
      const y = ahead(r, rule.edge, 9);
      w.balls.push(element(901, y.x, y.y));
      for (let t = 0; t < 60 && !r.hopper.length; t++) biobuzzStep(w, SIM_DT, new Map([[0, toward(rule.edge, 0.35, true)]]));
      if (r.hopper.length !== 1) bad.push(`${name} did not collect afterwards`);
      disposeEngineFor(w);
    }
    check(`fold/wait ${spot.name}${physics === '2d' ? ' 2d' : ''}: ${n} builds folded against it stay up and still, take nothing, come down once backed off and then collect`, n >= 7 && bad.length === 0, `worst ${worst.toFixed(3)} in${bad.length ? `; ${bad.slice(0, 5).join('; ')}` : ''}`);
  }
}

/** two robots nose to nose, both waiting: at most one is let down into a space that holds one */
function noseToNose(check: Check): void {
  const a = bbCoerce(folding(OLD_PRESET_LIST[1]));
  const q = bbStageRules(a).find((k) => k.folds)!;
  const run = (gap: number, swap = false): { w: World; down: number; worst: number; seen: string } => {
    const w = scene([a, a]);
    const [r, o] = swap ? [w.robots[1], w.robots[0]] : w.robots;
    const d = half(r, q.edge) + gap / 2;
    put(r, q.edge, -d, -45, 0);
    put(o, q.edge, d, -45, Math.PI);
    const seen: string[] = [];
    const from = w.robots.map(at);
    let worst = 0;
    for (let t = 0; t < 240; t++) {
      step3d(w, SIM_DT, new Map());
      const s = w.robots.map((k) => bbStageKey(k, w.time) || 'd').join('');
      if (seen[seen.length - 1] !== s) seen.push(s);
      worst = Math.max(worst, ...w.robots.map((k, i) => moved(k, from[i])));
    }
    const out = { w, down: w.robots.filter((k) => !k.bbStage).length, worst: Math.max(worst, deepest(w, 0, 1)), seen: seen.join(' ') };
    disposeEngineFor(w);
    return out;
  };
  const [none, one, both] = [run(2 * q.foldedOut + 0.4), run(q.foldedOut + q.out + 0.4), run(2 * q.out + 0.4)];
  check('fold/nose: with room for no intake both wait, for one the first comes down and the other waits, for two both come down', none.down === 0 && one.down === 1 && both.down === 2, `${none.down} ${one.down} ${both.down}: ${one.seen} / ${both.seen}`);
  check('fold/nose: ...and nobody is pushed or inside the other', Math.max(none.worst, one.worst, both.worst) < 0.05, [none, one, both].map((k) => k.worst.toFixed(3)).join(' '));
  check('fold/nose: the choice is settled once, and the same every time', one.seen.split(' ').length <= 3 && JSON.stringify(one.w) === JSON.stringify(run(q.foldedOut + q.out + 0.4).w), one.seen);
}

/** full: it rides up over a foot bar and lowers only when it is clear of it */
function liftChecks(check: Check): void {
  const FACE = 24.73; // the bar's outer face
  const bad: string[] = [];
  let yaw = 0;
  let n = 0;
  let through = 0;
  for (const [name, p] of BUILDS) {
    const spec = bbCoerce(p);
    const rules = bbStageRules(spec);
    const rule = rules.find((q) => q.lift >= 1 && !q.side && !q.ramp);
    if (!rule) continue;
    n++;
    const i = rules.indexOf(rule);
    for (const y of [0, 5]) {
      const w = scene([p]);
      const r = w.robots[0];
      delete r.bbStage;
      put(r, rule.edge, 48, y, Math.PI);
      const cap = bbHopperCap(r.spec);
      r.hopper = Array(cap).fill('yellow');
      for (let t = 0; t < 60; t++) step3d(w, SIM_DT, new Map());
      if (bbStagePose(r, i, w.time).lift !== 1) bad.push(`${name} did not lift`);
      const h = r.heading;
      for (let t = 0; t < 110; t++) {
        step3d(w, SIM_DT, new Map([[0, toward(rule.edge, 0.7)]]));
        yaw = Math.max(yaw, Math.abs(wrapAngle(r.heading - h)));
      }
      const gap = r.pos.x - half(r, rule.edge) - FACE; // the frame to the bar
      through = Math.max(through, Math.abs(gap));
      if (Math.abs(gap) > 0.3) bad.push(`${name} frame ${gap.toFixed(2)} off the bar`);
      // room in the hopper: it wants down, and the bar is under it
      r.hopper = [];
      for (let t = 0; t < 20; t++) step3d(w, SIM_DT, new Map());
      const from = at(r);
      for (let t = 0; t < 90; t++) step3d(w, SIM_DT, new Map());
      if (r.bbStage?.[2 * i] !== BB_STAGE_LIFTED || !bbStageWaiting(r)) bad.push(`${name} came down on the bar`);
      if (moved(r, from) > 0.05) bad.push(`${name} moved ${moved(r, from).toFixed(3)} on the bar`);
      for (let t = 0; t < 80; t++) step3d(w, SIM_DT, new Map([[0, toward(rule.edge, t < 30 ? -0.5 : 0)]]));
      if (r.bbStage) bad.push(`${name} did not come down off the bar`);
      disposeEngineFor(w);
    }
  }
  check(`fold/lift: ${n} full robots drive a lifted intake over a HIVE foot bar until the frame meets it, turning under 5 deg; emptied there they stay up and still, and lower once backed off`, n >= 5 && bad.length === 0 && yaw < 0.0873, `yaw ${((yaw * 180) / Math.PI).toFixed(2)} deg, frame within ${through.toFixed(2)} in${bad.length ? `; ${bad.slice(0, 5).join('; ')}` : ''}`);

  // the rule about when: full, and nothing taken or fired for half a second
  const w = scene([folding(OLD_PRESET_LIST[0])]);
  const r = w.robots[0];
  delete r.bbStage;
  put(r, 'front', 0, -48, 0);
  r.hopper = Array(bbHopperCap(r.spec) - 1).fill('yellow');
  const x = ahead(r, 'front', 2.2);
  w.balls.push(element(1, x.x, x.y));
  let took = -1;
  let up = -1;
  for (let t = 0; t < 90; t++) {
    step3d(w, SIM_DT, new Map([[0, cmd({ intake: true })]]));
    if (took < 0 && r.hopper.length === bbHopperCap(r.spec)) took = t;
    if (up < 0 && r.bbStage) up = t;
  }
  check('fold/lift: the intake lifts half a second after the pickup that filled the hopper', took >= 0 && up - took >= 29 && up - took <= 32, `${took} ${up}`);
  // one fired, an element already under the roller: how long the next pickup takes
  const y = ahead(r, 'front', 2.2);
  w.balls.push(element(2, y.x, y.y));
  for (let t = 0; t < 5; t++) step3d(w, SIM_DT, new Map());
  w.balls = w.balls.filter((b) => b.id !== 1);
  r.hopper.pop();
  let again = -1;
  for (let t = 1; t < 60 && again < 0; t++) {
    step3d(w, SIM_DT, new Map([[0, cmd({ intake: true })]]));
    if (r.hopper.length === bbHopperCap(r.spec)) again = t;
  }
  check('fold/lift: with room again, an element already under the roller is taken within the swing down (0.35 s)', again > 1 && again <= Math.ceil(BB_STAGE_SWING_S * 60) + 1, `${again} ticks`);
  disposeEngineFor(w);
}

/** elements on the tiles under it as it comes down: none lost, launched or left inside a solid */
function elementChecks(check: Check): void {
  const bad: string[] = [];
  let v = 0;
  let z = 0;
  let n = 0;
  for (const [name, p] of BUILDS) {
    const rules = bbStageRules(bbCoerce(p));
    const rule = rules.find((q) => q.folds);
    if (!rule) continue;
    for (const u of [0.8, 1.6, 2.6, 3.6]) {
      const w = scene([p]);
      const r = w.robots[0];
      put(r, rule.edge, 0, -45, 0);
      const wide = (rule.edge === 'front' || rule.edge === 'back' ? r.spec.width : r.spec.length) / 2 - 2;
      [-wide, -3.2, 0.4, wide].forEach((s, k) => {
        const at0 = ahead(r, rule.edge, u + (k % 2) * 0.4, s);
        w.balls.push(element(10 + k, at0.x, at0.y, k === 1));
      });
      n += 4;
      const from = at(r);
      for (let t = 0; t < 90; t++) {
        step3d(w, SIM_DT, new Map());
        for (const b of w.balls) {
          v = Math.max(v, Math.hypot(b.vel.x, b.vel.y, b.vz));
          z = Math.max(z, b.z);
        }
      }
      if (w.balls.length !== 4 || w.balls.some((b) => !Number.isFinite(b.pos.x) || Math.abs(b.pos.x) > BB_HALF_X || b.z < -0.3)) bad.push(`${name} ${u} lost one`);
      // side rollers hang to the tiles: with an element where a roller comes down they stay up
      if (r.bbStage && !rule.side) bad.push(`${name} ${u} still up (${r.bbStage})`);
      if (moved(r, from) > 0.3) bad.push(`${name} ${u} moved the robot ${moved(r, from).toFixed(2)}`);
      disposeEngineFor(w);
    }
  }
  check(`fold/element: an intake coming down over elements on the tiles (${n}) loses, launches and stands on none`, bad.length === 0 && z < 1 && v < 30, `fastest ${v.toFixed(1)} in/s, highest ${z.toFixed(2)} in${bad.length ? `; ${bad.slice(0, 4).join('; ')}` : ''}`);
}

/** the colliders a stage leaves on a robot are the ones a robot built in that stage has, whatever changed with it */
function rampChecks(check: Check): void {
  const bad: string[] = [];
  const solid = (w: World): string => {
    const b = robotBodyOf(engineFor(w), 0)!;
    const out: unknown[] = [];
    for (let i = 0; i < b.numColliders(); i++) {
      const c = b.collider(i);
      out.push(c.collisionGroups() && [c.shape, c.contactSkin(), c.translationWrtParent(), c.collisionGroups()]);
    }
    return JSON.stringify(out);
  };
  const counts = new Set<number>();
  const keys = new Set<string>();
  for (const kind of ['ramp', 'sweeper', 'siderollers'])
    // a replay from before 16 has the side arms solid to an element too
    for (const patch of [undefined, 12]) {
      const w = scene([folding({ intakeMount: 'frontback', length: 15, width: 16, ...mech(kind, MID, 'mixed') })]);
      if (patch) (w as { simPatch?: number }).simPatch = patch;
      const r = w.robots[0];
      put(r, 'front', 0, -45, 0);
      const n = bbMouths(r.spec).length;
      for (let k = 0; k < 12; k++) {
        // the ramp settles or folds on the same tick as an intake moves
        r.bbRampOut = k % 2 === 0;
        r.bbRampAt = -99;
        if (k % 3 === 2) delete r.bbStage;
        else r.bbStage = Array.from({ length: 2 * n }, (_, i) => (i % 2 ? 0 : BB_STAGE_FOLDED));
        keys.add(bbStageKey(r, w.time));
        const fresh = JSON.parse(JSON.stringify(w)) as World;
        step3d(w, SIM_DT, new Map());
        step3d(fresh, SIM_DT, new Map());
        const a = solid(w);
        const b = solid(fresh);
        counts.add(robotBodyOf(engineFor(w), 0)!.numColliders());
        if (a !== b) bad.push(`${kind} ${patch ?? ''} ${k}`);
        disposeEngineFor(fresh);
      }
      disposeEngineFor(w);
    }
  check('fold/ramp: a ramp and an intake that move on the same tick leave the colliders a new robot is built with', counts.size > 1 && keys.size > 1 && bad.length === 0, `${[...counts].join('/')} colliders, stages ${[...keys].join('/')}${bad.length ? `; differs at ${bad.join('; ')}` : ''}`);
}

/** determinism, a real room's snapshots against a client running the whole step, and the Balanced predictor */
function agreeChecks(check: Check): void {
  const seats: RobotSetup[] = [0, 1, 2, 3].map((id) => ({ id, alliance: id < 2 ? 'blue' : 'red', spec: bbCoerce(folding(OLD_PRESET_LIST[(id * 2 + 1) % OLD_PRESET_LIST.length])), assists: { ...DEFAULT_ASSISTS, fieldCentric: false }, startIndex: id % 2 }) as RobotSetup);
  const drive = (tick: number, id: number): RobotCommand => {
    const p = tick / 60 + id * 1.7;
    return cmd({ driveX: Math.sin(p * 0.9), driveY: Math.cos(p * 0.7), rotate: Math.sin(p * 1.3) * 0.5, leftDrive: Math.cos(p), rightDrive: Math.sin(p), intake: true, fire: tick % 200 > 170 });
  };
  const play = (): string => {
    const w = createBiobuzzWorld('match', 11, seats, undefined, '3d');
    w.match.phase = 'teleop';
    w.match.phaseTimeLeft = 100;
    const out: string[] = [];
    for (let t = 0; t < 400; t++) {
      biobuzzStep(w, SIM_DT, new Map(w.robots.map((r) => [r.id, drive(t, r.id)])));
      if (t % 50 === 49) out.push(JSON.stringify(w));
    }
    disposeEngineFor(w);
    return out.join('\n');
  };
  const [a, b] = [play(), play()];
  check('fold/agree: two runs of a 2v2 that folds and lifts are the same to the last bit', a === b && a.includes('bbStage'));

  // through the real Room and the real wire
  const LEAD = 6;
  const room = new Room('fold-full', () => {}, { kind: 'versus', game: 'biobuzz', physics: '3d' });
  let setups: RobotSetup[] = [];
  const base = new Map<number, Artifact>();
  let fresh: { tick: number; world: World } | null = null;
  const sink = (raw: ServerMsg): void => {
    const m = decodeServerMsg(encodeMsg(raw));
    if (m.t === 'matchStart') setups = m.setups;
    if (m.t !== 'snapshot') return;
    fresh = { tick: m.serverTick, world: structuredClone(unslimWorld(m.w, applyBallDelta(base, m.balls), (id) => setups.find((s) => s.id === id)!.spec)) };
  };
  const ids = seats.map((s) => `fold-${s.id}`);
  seats.forEach((s, i) =>
    room.add({
      id: ids[i],
      send: i === 0 ? sink : () => {},
      player: { clientId: ids[i], name: ids[i], teamName: 'Smoke', teamNumber: 1, alliance: s.alliance, startIndex: s.startIndex, ready: true, spec: s.spec, assists: s.assists },
      connected: true,
      disconnectAt: 0,
      caps: CLIENT_CAPS,
    } as Client),
  );
  for (const id of ids) room.onMessage(id, { t: 'physicsReady' });
  room.onMessage(ids[0], { t: 'start' });
  room.advanceForTest(1);
  let client: World | null = null;
  const guess = new Map<number, string>();
  const codes = (w: World): string => worldDigest(w).discrete.split('|')[1];
  let snaps = 0;
  let wrong = 0;
  let far = 0;
  let predictorPop = 0;
  const kinds = new Set<number>();
  const buf = new Map<number, Map<number, RobotCommand>>();
  const want = new Map<number, { x: number; y: number }>();
  let predictor: ReturnType<typeof createFullPredictor> | null = null;
  for (let n = 0; n < 700; n++) {
    const tick = room.tick + LEAD;
    const row = new Map<number, RobotCommand>();
    seats.forEach((s, i) => {
      const c = drive(tick, i);
      room.onMessage(ids[i], { t: 'input', tick, q: quantizeCommand(c) });
      row.set(s.id, localizeCommand(c));
    });
    buf.set(tick, row);
    room.advanceForTest(1);
    const snap = fresh as { tick: number; world: World } | null;
    fresh = null;
    if (!snap) continue;
    const w = snap.world;
    if (w.match.phase !== 'pre') {
      for (const r of w.robots) for (let k = 0; k < (r.bbStage?.length ?? 0); k += 2) kinds.add(r.bbStage![k]);
      const g = guess.get(snap.tick);
      if (g !== undefined) {
        snaps++;
        if (g !== codes(w)) wrong++;
      }
      const p = want.get(snap.tick);
      if (p) predictorPop = Math.max(predictorPop, Math.hypot(p.x - w.robots[0].pos.x, p.y - w.robots[0].pos.y));
    }
    // the Full client: rewound onto the snapshot, then run ahead on the inputs it has
    const next = structuredClone(w);
    const was = client?.robots.map((r) => ({ ...r.pos }));
    if (client) rewindEngineTo(client, next);
    client = next;
    for (let t = snap.tick + 1; t <= snap.tick + LEAD; t++) {
      biobuzzStep(client, SIM_DT, buf.get(t) ?? new Map());
      guess.set(t, codes(client));
    }
    if (was && w.match.phase !== 'pre') for (const [i, r] of client.robots.entries()) far = Math.max(far, Math.hypot(r.pos.x - was[i].x, r.pos.y - was[i].y));
    // the Balanced one, for the local robot
    predictor ??= createFullPredictor(w, 0);
    predictor.reset(w, snap.tick);
    want.clear();
    for (let t = snap.tick + 1; t <= snap.tick + LEAD; t++) {
      const pose = predictor.step(buf.get(t)?.get(0) ?? cmd({}));
      want.set(t, { x: pose.pos.x, y: pose.pos.y });
    }
  }
  predictor?.dispose();
  if (client) disposeEngineFor(client);
  check('fold/agree: a Full client running 6 ticks ahead of a real Room has every intake where the server puts it', snaps > 150 && wrong <= snaps * 0.05 && kinds.size >= 3, `${wrong} of ${snaps} snapshots differ, states ${[...kinds].sort().join(',')}`);
  check('fold/agree: ...and no robot jumps between two of its frames', far < 8, `${far.toFixed(2)} in over two ticks`);
  check('fold/agree: the Balanced predictor stays with the server through the fold and the lift', predictorPop < 4, `${predictorPop.toFixed(2)} in`);
}

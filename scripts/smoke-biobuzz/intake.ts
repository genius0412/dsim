import { stampReplayRules } from '../../src/sim/replay';
import type { Check } from './harness';
import { bbCoerce, cmd, setup } from './harness';
import { intakePre16Scenes } from '../intake-pre16-scenes';
import { SIM_DT } from '../../src/config';
import { createBiobuzzWorld } from '../../src/games/biobuzz/spawn';
import { biobuzzStep } from '../../src/games/biobuzz/step';
import { bbHopperCap, bbIntakeAct, bbIntakeStowed, bbMouths, bbRobotSolids, mouthAxes, type BbMouthAxes } from '../../src/games/biobuzz/robot';
import { capturePollen } from '../../src/games/biobuzz/elements';
import { BB3_CHASSIS_TOP_Z, BB3_MOUTH_SLOT_Z, BB_HALF_X, BB_HALF_Y, BB_NECTAR_R, BB_POLLEN_R } from '../../src/games/biobuzz/config';
import { chassis3dArmShapes, chassis3dPocketShapes, chassis3dShapes, GROUP_POCKET } from '../../src/games/biobuzz/sim3d/bodies';
import { disposeEngineFor, engineFor, robotBodyOf } from '../../src/games/biobuzz/sim3d/engineImpl';
import { createFullPredictor } from '../../src/games/biobuzz/sim3d/predict';
import { datan2, rot } from '../../src/math';
import type { Artifact, RobotCommand, RobotSpec, RobotState, Vec2, World } from '../../src/types';

/**
 * INTAKE — THE MOUTH IS OPEN AT ITS ENDS (`SIM_PATCH` 16; owner, 2026-12-25: "There are no slopes in
 * the sides that block the entry yet the pollen cannot go in from the side. It should have acted like
 * a vector wheel intake in the first place").
 *
 * An element met by the END of the roller is walked in, in both backends and on every mount; a wall,
 * a robot and the field meet the robot exactly where they did; an older replay keeps the plates that
 * stood there. Every collecting scene is also run under patch 15, so none passes on the old rules.
 */

type Physics = '2d' | '3d';
const MOUNTS = ['front', 'back', 'side', 'frontback'] as const;
type Mount = (typeof MOUNTS)[number];
type Kind = 'sweeper' | 'siderollers' | 'ramp';

const specFor = (mount: Mount, kind: Kind = 'sweeper', feed: 'pollen' | 'mixed' = 'pollen', extra: Partial<RobotSpec> = {}): Partial<RobotSpec> =>
  bbCoerce({ ...extra, intakeMount: mount, bbMech: { launcher: { kind: 'turret', mount: 'center', hoodDeg: 75 }, lift: null, intake: { kind, feed } } });

interface Stage {
  w: World;
  r: RobotState;
  g: BbMouthAxes;
  /** mouth-frame (outward `u`, along the roller `v`) to world */
  at: (u: number, v: number) => Vec2;
  /** drive in the mouth's own frame, intake running */
  go: (du: number, dv: number, rotate?: number) => RobotCommand;
  put: (p: Vec2, nectar?: boolean) => Artifact;
  step: (c: RobotCommand) => void;
}

/** one robot on a bare field with an empty hopper, its first mouth facing world angle `face` */
function stage(physics: Physics, spec: Partial<RobotSpec>, pos: Vec2, face: number, patch?: number): Stage {
  const w = createBiobuzzWorld('free', 5, [setup(0, 'blue', spec)], undefined, physics);
  if (patch !== undefined) stampReplayRules(w, [], patch);
  w.balls.length = 0;
  for (const f of w.biobuzz?.flowers ?? []) f.stack = [];
  const r = w.robots[0];
  r.hopper = [];
  r.autoIntake = false;
  r.autoFire = false;
  r.fieldCentric = false;
  r.pos = { ...pos };
  r.vel = { x: 0, y: 0 };
  r.angVel = 0;
  const g = mouthAxes(bbMouths(r.spec)[0], r.spec.length / 2, r.spec.width / 2);
  r.heading = face - datan2(g.n.y, g.n.x);
  r.turretHeading = r.heading;
  let id = 7000;
  return {
    w,
    r,
    g,
    at: (u, v) => {
      const l = rot({ x: g.n.x * u + g.p.x * v, y: g.n.y * u + g.p.y * v }, r.heading);
      return { x: r.pos.x + l.x, y: r.pos.y + l.y };
    },
    go: (du, dv, rotate = 0) => cmd({ driveY: g.n.x * du + g.p.x * dv, driveX: -(g.n.y * du + g.p.y * dv), rotate, intake: true }),
    put: (p, nectar = false) => {
      const b = { id: id++, color: nectar ? 'blue' : 'yellow', r: nectar ? BB_NECTAR_R : BB_POLLEN_R, state: { kind: 'ground' }, pos: { ...p }, vel: { x: 0, y: 0 }, z: 0, vz: 0 } as Artifact;
      w.balls.push(b);
      return b;
    },
    step: (c) => biobuzzStep(w, SIM_DT, new Map([[0, c]])),
  };
}
const taken = (bs: Artifact[]): number => bs.filter((b) => b.state.kind === 'held').length;
const fill = (s: Stage): void => {
  for (let i = 0; i < bbHopperCap(s.r.spec); i++) {
    const b = s.put(s.r.pos);
    b.state = { kind: 'held', robot: 0, slot: i, lx: 0, ly: 0, side: 0 } as Artifact['state'];
    s.r.hopper.push('yellow');
  }
};

/** three elements in a line past one end of the roller, `uo` in front of the frame, strafed into */
function strafe(physics: Physics, spec: Partial<RobotSpec>, side: 1 | -1, stick: number, uo: number, nectar = false, patch?: number): number {
  const s = stage(physics, spec, { x: 0, y: -33 }, -Math.PI / 2, patch);
  const bs = [0, 1, 2].map((i) => s.put(s.at(s.g.dist + uo, side * (s.g.half + 6 + 7 * i)), nectar));
  for (let t = 0; t < (stick < 0.4 ? 300 : 150); t++) s.step(s.go(0, side * stick));
  disposeEngineFor(s.w);
  return taken(bs);
}

export function intakeChecks(check: Check): void {
  // ---- strafing collects, on every mount, at every speed, both backends --------------------------
  for (const physics of ['2d', '3d'] as const) {
    for (const mount of MOUNTS) {
      const run = (patch?: number): number => {
        let n = 0;
        for (const side of [1, -1] as const) for (const stick of [0.25, 0.6, 1]) for (const uo of [0.8, 2.4]) n += strafe(physics, specFor(mount), side, stick, uo, false, patch);
        return n;
      };
      const now = run();
      const old = run(15);
      check(`intake side (${physics}, ${mount}): strafing either way at slow, medium and full speed takes every POLLEN the end of the roller meets`, now === 36 && old < 26, `${now}/36 (under patch 15: ${old}/36)`);
    }
    const nectar = [1, -1].reduce((n, side) => n + [0.25, 1].reduce((m, k) => m + strafe(physics, specFor('front', 'sweeper', 'mixed'), side as 1 | -1, k, 1.6, true), 0), 0);
    check(`intake side (${physics}): ...and every NECTAR, on a build that takes it`, nectar === 12, `${nectar}/12`);
    const fast = [1, -1].reduce((n, side) => n + [0.8, 1.6, 2.4, 3.2].reduce((m, uo) => m + strafe(physics, specFor('front', 'sweeper', 'pollen', { drivetrain: 'mecanum', driveRpm: 600 }), side as 1 | -1, 1, uo), 0), 0);
    check(`intake side (${physics}): ...and off the fastest mecanum (85 in/s, over the old crossing limit)`, fast === 24, `${fast}/24`);
    // the other two kinds: a folded ramp is the same roller, a side roller carries it round its front
    for (const kind of ['siderollers', 'ramp'] as const) {
      let n = 0;
      for (const side of [1, -1] as const) for (const stick of [0.25, 0.6, 1]) n += strafe(physics, specFor('front', kind), side, stick, 1.6);
      check(`intake side (${physics}): ${kind === 'ramp' ? 'a FOLDED ramp collects' : 'SIDE ROLLERS collect'} on a strafe too`, n === 18, `${n}/18`);
    }
  }

  // ---- turning into one, a wall row, a corner, and head-on is no worse ---------------------------
  for (const physics of ['2d', '3d'] as const) {
    const turn = (patch?: number): number => {
      let n = 0;
      for (const mount of ['front', 'side'] as const) {
        for (const s0 of [1, -1] as const) {
          for (const k of [0.35, 1]) {
            const s = stage(physics, specFor(mount), { x: 0, y: -45 }, 0, patch);
            const R = Math.hypot(s.g.dist, s.g.half) + 1.2;
            const a = datan2(s.g.half, s.g.dist) + 0.9;
            const b = s.put(s.at(R * Math.cos(a), s0 * R * Math.sin(a)));
            const sense = s.g.n.x * s.g.p.y - s.g.n.y * s.g.p.x;
            for (let t = 0; t < 100; t++) s.step(s.go(0, 0, t < 45 / k ? s0 * k * sense : 0));
            n += taken([b]);
            disposeEngineFor(s.w);
          }
        }
      }
      return n;
    };
    const wallRow = (patch?: number): number => {
      let n = 0;
      for (const side of [1, -1] as const) {
        const s = stage(physics, specFor('front'), { x: -28, y: 0 }, -Math.PI / 2, patch);
        s.r.pos.y = -BB_HALF_Y + s.g.uOut + 0.1;
        const bs = [0, 1, 2].map((i) => s.put({ x: s.at(0, side * (s.g.half + 5 + 5 * i)).x, y: -BB_HALF_Y + BB_POLLEN_R + 0.02 }));
        for (let t = 0; t < 200; t++) s.step(s.go(0.25, side * 0.5));
        n += taken(bs);
        disposeEngineFor(s.w);
      }
      return n;
    };
    const turned = turn();
    const row = wallRow();
    check(`intake side (${physics}): turning in place sweeps the mouth's end into a POLLEN and takes it`, turned === 8 && turn(15) === 0, `${turned}/8`);
    check(`intake side (${physics}): a row of POLLEN on the wall is taken by sliding along it with the mouth on the wall`, row === 6, `${row}/6 (under patch 15: ${wallRow(15)}/6)`);
    // an element in the corner, reached by sliding along the wall into it: wedged between two walls
    // and the end of the bar, it is taken rather than stopping the robot
    let corner = 0;
    for (const side of [1, -1] as const) {
      const s = stage(physics, specFor('front'), { x: 0, y: 0 }, 0);
      s.r.pos = { x: BB_HALF_X - s.g.uOut - 0.1, y: side * (BB_HALF_Y - s.g.half - 12) };
      const b = s.put({ x: BB_HALF_X - BB_POLLEN_R - 0.02, y: side * (BB_HALF_Y - BB_POLLEN_R - 0.02) });
      for (let t = 0; t < 150; t++) s.step(s.go(0.2, side * 0.6));
      corner += taken([b]);
      disposeEngineFor(s.w);
    }
    check(`intake side (${physics}): a POLLEN in a corner is taken by strafing into it`, corner === 2, `${corner}/2`);
    // head-on, across the whole width and a little past each end
    let head = 0;
    for (const vf of [0, 0.5, -0.5, 0.9, -0.9, 1.06, -1.06]) {
      const s = stage(physics, specFor('front'), { x: -45, y: -45 }, 0);
      const bs = [0, 1].map((i) => s.put(s.at(s.g.uOut + 8 + 8 * i, vf * s.g.half)));
      for (let t = 0; t < 90; t++) s.step(s.go(1, 0));
      head += taken(bs);
      disposeEngineFor(s.w);
    }
    check(`intake side (${physics}): head-on, everything the roller reaches is taken, out past both ends of the bar`, head === 14, `${head}/14`);
  }

  // ---- a grip never drives the robot, and nothing is taken that the bar does not reach -----------
  for (const physics of ['2d', '3d'] as const) {
    let drift = 0;
    let move = 0;
    let wrong = '';
    for (const mount of ['front', 'side'] as const) {
      for (const [uo, vo] of [[-6, 1.6], [-3, 1.45], [-1, 1.45], [0.1, 0.9], [1.5, 0.05], [1.5, 1.3], [2.4, 1.9]] as const) {
        const s = stage(physics, specFor(mount), { x: 0, y: -45 }, 0);
        const b = s.put(s.at(s.g.dist + uo, s.g.half + vo));
        const h = s.r.heading;
        const p = { ...s.r.pos };
        for (let t = 0; t < 240; t++) s.step(s.go(0, 0));
        drift = Math.max(drift, Math.abs(s.r.heading - h));
        move = Math.max(move, Math.hypot(s.r.pos.x - p.x, s.r.pos.y - p.y));
        // beside the frame, clear of the bar: an obstacle, left on the floor
        if (uo <= -3 && b.state.kind !== 'ground') wrong += ` ${mount} uo=${uo} ${b.state.kind}`;
        disposeEngineFor(s.w);
      }
    }
    check(`intake side (${physics}): a parked robot running its intake against an element at its side does not turn or creep`, drift < 0.003 && move < 0.02, `${drift.toFixed(5)} rad, ${move.toFixed(4)} in`);
    check(`intake side (${physics}): ...and an element beside the frame, behind the bar, is not taken`, wrong === '', wrong);
  }

  // ---- a FULL hopper: nothing is taken and nothing is trapped ------------------------------------
  for (const physics of ['2d', '3d'] as const) {
    let bad = '';
    for (const [name, du, dv] of [['push', 0.6, 0], ['strafe', 0, 0.6]] as const) {
      const s = stage(physics, specFor('front'), { x: -10, y: du ? -24 : -45 }, -Math.PI / 2);
      fill(s);
      const b = s.put(du ? s.at(s.g.uOut + 6, 2) : s.at(s.g.dist + 1.8, s.g.half + 8));
      const from = { ...b.pos };
      for (let t = 0; t < 110; t++) s.step(s.go(du, dv));
      const moved = Math.hypot(b.pos.x - from.x, b.pos.y - from.y);
      if (b.state.kind !== 'ground' || (du > 0 && moved < 8)) bad += ` ${name}: ${b.state.kind} moved ${moved.toFixed(1)}`;
      disposeEngineFor(s.w);
    }
    check(`intake side (${physics}): a full hopper takes nothing, and shoves an element met head-on`, bad === '', bad);
  }

  // ---- the element hopping in the mouth ------------------------------------------------------------
  /** a POLLEN bouncing low in the mouth is tagged `flight`; the roller chose it and the capture refused
   *  it, so it sat there holding its feed lane and everything behind it waited */
  {
    const go = (patch?: number): { kind: string; chosen: boolean } => {
      const s = stage('3d', specFor('front'), { x: 0, y: -45 }, 0, patch);
      const b = s.put(s.at(s.g.dist + BB_POLLEN_R, 0));
      b.state = { kind: 'flight', target: 'blue', launchedBy: 0 } as unknown as Artifact['state'];
      b.z = 0.4;
      s.r.lastIntakeAt = -1;
      const act = bbIntakeAct(s.w, s.r, { lowFlight: true });
      const chosen = act.take.includes(b);
      if (chosen) capturePollen(s.w, s.r, b, patch === undefined);
      return { kind: b.state.kind, chosen };
    };
    const now = go();
    const ground = stage('3d', specFor('front'), { x: 0, y: -45 }, 0);
    const refused = ground.put(ground.at(ground.g.dist + BB_POLLEN_R, 0));
    refused.state = { kind: 'flight', target: 'blue', launchedBy: 0 } as unknown as Artifact['state'];
    capturePollen(ground.w, ground.r, refused);
    check('intake: an element hopping in the mouth is taken, and only by a caller that says it may be', now.chosen && now.kind === 'held' && refused.state.kind === 'flight', `${JSON.stringify(now)} / ${refused.state.kind}`);
  }

  // ---- WHO MEETS WHAT ------------------------------------------------------------------------------
  {
    let shapes = '';
    let twoD = '';
    for (const mount of MOUNTS) {
      const s = stage('3d', specFor(mount), { x: 0, y: -45 }, 0);
      const h = 14;
      const now = chassis3dShapes(s.r.spec, h);
      const before = chassis3dShapes(s.r.spec, h, false, false, false, false, true);
      const arms = chassis3dArmShapes(s.r.spec, h);
      const n = bbMouths(s.r.spec).length;
      // under the lintel, beyond the frame, an element meets nothing at all
      const low = now.filter((b) => b.cz - b.hz + h / 2 < BB3_MOUTH_SLOT_Z - 1e-6 && (Math.abs(b.cx) + b.hx > s.r.spec.length / 2 + 1e-6 || Math.abs(b.cy) + b.hy > s.r.spec.width / 2 + 1e-6));
      if (low.length > 0 || arms.length !== 2 * n || before.length !== now.length + arms.length) shapes ||= `${mount}: ${low.length} low shapes out of the frame, ${arms.length} arms, ${before.length} before, ${now.length} now`;
      const all = JSON.stringify(before);
      if (!arms.every((a) => all.includes(JSON.stringify(a)))) shapes ||= `${mount}: the arms are not the ones a patch 15 world has`;
      const solids = bbRobotSolids(s.r, [], BB_POLLEN_R, s.w).structure.length;
      stampReplayRules(s.w, [], 15);
      const solids15 = bbRobotSolids(s.r, [], BB_POLLEN_R, s.w).structure.length;
      if (solids !== 0 || solids15 !== 2 * n) twoD ||= `${mount}: ${solids} now, ${solids15} under patch 15`;
    }
    check('intake (3D): nothing an ELEMENT meets stands past the frame below the roller, on any mount', shapes === '', shapes);
    check('intake (2D): a robot has no side plate, and one stepped as a patch 15 replay has two per mouth', twoD === '', twoD);
  }
  {
    // the body the engine really builds: the arms are there, in the group an element ignores
    const s = stage('3d', specFor('frontback'), { x: 0, y: -45 }, 0);
    s.step(cmd({}));
    const body = robotBodyOf(engineFor(s.w), 0)!;
    let pocket = 0;
    for (let i = 0; i < body.numColliders(); i++) if ((body.collider(i).collisionGroups() & 0xffff) === (GROUP_POCKET & 0xffff)) pocket++;
    const h = BB3_CHASSIS_TOP_Z;
    const want = chassis3dPocketShapes(s.r.spec, h).length + chassis3dArmShapes(s.r.spec, h).length;
    check('intake (3D): the side arms are still built, solid to everything but an element', pocket === want && want === 6, `${pocket} of ${want}`);
    disposeEngineFor(s.w);
  }
  {
    /**
     * A WALL AND THE HIVE'S FOOT BAR MEET THE ROBOT WHERE THEY DID. Driven into each for two seconds
     * with no element near, live and as a patch 15 replay. The bar is the sensitive one: without the
     * arm colliders the outline is the same and the robot still took up to 2.6 degrees of yaw.
     */
    let apart = 0;
    let slid = 0;
    let yaw = 0;
    let wallGap = 0;
    for (const mount of ['front', 'back', 'side'] as const) {
      for (const [px, py] of [[7, 0], [8.5, 0], [8.5, -3], [50, 3]] as const) {
        const end = [undefined, 15].map((patch) => {
          const s = stage('3d', specFor(mount, 'sweeper', 'pollen', { heightIn: 14 }), { x: px, y: py }, 0, patch);
          const h = s.r.heading;
          let worst = 0;
          for (let t = 0; t < 120; t++) {
            s.step({ ...s.go(1, 0), intake: false });
            worst = Math.max(worst, Math.abs(s.r.heading - h));
          }
          if (px === 50) wallGap = Math.max(wallGap, Math.abs(s.r.pos.x + s.g.uOut - BB_HALF_X));
          const out = { x: s.r.pos.x, y: s.r.pos.y, worst };
          disposeEngineFor(s.w);
          return out;
        });
        apart = Math.max(apart, Math.abs(end[0].x - end[1].x));
        // along the face a robot at full push creeps a few hundredths either way, under either rule
        slid = Math.max(slid, Math.abs(end[0].y - end[1].y));
        yaw = Math.max(yaw, end[0].worst - end[1].worst);
      }
    }
    check('intake (3D): the wall and the HIVE foot bar stop the robot where they did before', apart < 0.002 && slid < 0.05 && yaw < 0.005 && wallGap < 0.05, `${apart.toFixed(4)} in apart (${slid.toFixed(4)} along the face), ${yaw.toFixed(5)} rad more yaw, ${wallGap.toFixed(3)} in off the wall`);
  }

  // ---- the client's prediction agrees -------------------------------------------------------------
  {
    /** a strafe through a line of POLLEN on the server's world, the FULL predictor reset from it every
     *  four ticks and run twelve ahead: the predicted robot against where the server's really was. The bound is what collecting
     *  head-on has always cost here (0.46 in at worst: the server takes an element a tick or two
     *  before the prediction lets go of it) */
    let worst = 0;
    let yaw = 0;
    let got = 0;
    for (const mount of ['front', 'side'] as const) {
      const s = stage('3d', specFor(mount), { x: 0, y: -33 }, -Math.PI / 2);
      const bs = [0, 1, 2, 3].map((i) => s.put(s.at(s.g.dist + 1.6, s.g.half + 6 + 5 * i)));
      const c = s.go(0, 0.6);
      const p = createFullPredictor(s.w, 0);
      const due: { t: number; x: number; y: number; h: number }[] = [];
      for (let t = 0; t < 110; t++) {
        if (t % 4 === 0) {
          p.reset(s.w, s.w.tick);
          let pose = p.step(c);
          for (let k = 1; k < 12; k++) pose = p.step(c);
          due.push({ t: t + 12, x: pose.pos.x, y: pose.pos.y, h: pose.heading });
        }
        s.step(c);
        const d = due.find((q) => q.t === t + 1);
        if (d) {
          worst = Math.max(worst, Math.hypot(d.x - s.r.pos.x, d.y - s.r.pos.y));
          yaw = Math.max(yaw, Math.abs(d.h - s.r.heading));
        }
      }
      p.dispose();
      got += taken(bs);
      disposeEngineFor(s.w);
    }
    check('intake: the FULL predictor agrees with the server while a strafe collects', worst < 0.6 && yaw < 0.02 && got === 8, `${worst.toFixed(3)} in, ${yaw.toFixed(4)} rad at 12 ticks ahead, ${got}/8 taken`);
  }

  // ---- the stow the drawing reads -----------------------------------------------------------------
  {
    const s = stage('3d', specFor('front'), { x: 0, y: -40 }, 0);
    const cap = bbHopperCap(s.r.spec);
    const seen: string[] = [];
    for (const phase of ['pre', 'auto', 'teleop', 'freeplay'] as const) {
      s.w.match.phase = phase;
      for (const n of [0, cap - 1, cap]) {
        s.r.hopper = Array(n).fill('yellow');
        const before = JSON.stringify(s.w);
        const up = bbIntakeStowed(s.w, s.r);
        if (up !== (phase === 'pre' || n === cap) || JSON.stringify(s.w) !== before) seen.push(`${phase} ${n}/${cap}: ${up}`);
      }
    }
    check('intake: it reads STOWED before the match and on a full hopper, down otherwise, and the read writes nothing', seen.length === 0, seen.join(', '));
    // "full" is the intake's own answer: an element under the bar is pulled exactly when it is not stowed
    s.w.match.phase = 'freeplay';
    s.put(s.at(s.g.uOut, 0));
    const pulls = [cap - 1, cap].map((n) => {
      s.r.hopper = Array(n).fill('yellow');
      return bbIntakeAct(s.w, s.r, { lowFlight: true, seat: 'footprint' }).pull.length > 0;
    });
    check('intake: ...and it is down exactly while the roller would still pull', pulls[0] && !pulls[1], pulls.join('/'));
  }

  // ---- old replays --------------------------------------------------------------------------------
  {
    const old = intakePre16Scenes(15);
    const live = intakePre16Scenes(undefined);
    const bad = Object.keys(PRE16).filter((k) => old[k] !== PRE16[k]);
    check('SIM_PATCH 16: a replay recorded under patch 15 collects exactly as the code before the change did (ten scenes, every mount and kind, 2D and 3D)', bad.length === 0 && Object.keys(old).length === 10, bad.map((k) => `${k}: ${old[k]}`).join(' | '));
    check('SIM_PATCH 16: ...and live, every one of those scenes runs the new rules (none lands on its old pin)', Object.keys(PRE16).every((k) => live[k] !== PRE16[k]), JSON.stringify(live));
  }
}

/** recorded on 422f7148, before any of the code above existed. Never re-record one. */
const PRE16: Record<string, string> = {
  'sweeper front (2d)': 'held=0 2520265895:84860402',
  'sweeper back (2d)': 'held=0 1615549173:4188519664',
  'sweeper side (2d)': 'held=3 3234628869:3642633953',
  'siderollers frontback (2d)': 'held=0 1622913071:2606983223',
  'ramp front (2d)': 'held=0 1594213412:2411986952',
  'sweeper front (3d)': 'held=0 618613271:1837062297',
  'sweeper back (3d)': 'held=0 1445958318:3791688505',
  'sweeper side (3d)': 'held=1 2060716829:2735122747',
  'siderollers frontback (3d)': 'held=0 2821878589:1040383585',
  'ramp front (3d)': 'held=0 618613271:4261298079',
};

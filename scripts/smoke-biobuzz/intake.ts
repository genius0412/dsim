import { bbStageAtStart, bbStageKey, bbStagePose, bbStageTick, bbStageWaiting } from '../../src/games/biobuzz/intakeStage';
import { stampReplayRules } from '../../src/sim/replay';
import type { Check } from './harness';
import { bbCoerce, cmd, folding, setup } from './harness';
import { intakePre16Scenes } from '../intake-pre16-scenes';
import { SIM_DT } from '../../src/config';
import { createBiobuzzWorld } from '../../src/games/biobuzz/spawn';
import { biobuzzStep } from '../../src/games/biobuzz/step';
import { bbHopperCap, bbIntakeAct, bbIntakeExtraReach, bbMouths, bbRobotSolids, mouthAxes, type BbMouthAxes } from '../../src/games/biobuzz/robot';
import { bbIntakeRoller, type BbIntakeRoller } from '../../src/games/biobuzz/intakeWheels';
import { capturePollen } from '../../src/games/biobuzz/elements';
import { BB3_CHASSIS_TOP_Z, BB3_MOUTH_SLOT_Z, BB_HALF_X, BB_HALF_Y, BB_NECTAR_R, BB_POLLEN_R, BB_RAMP_DECK_Z, BB_RAMP_OUT } from '../../src/games/biobuzz/config';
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
 *
 * ...AND IT REACHES AS FAR AS ITS WHEELS DO (`SIM_PATCH` 18; owner, 2026-12-26: "The vector intake has way
 * too much reach"). A scene puts its elements where the drawn wheels pass over them, and the sweep below
 * holds the first touch to the drawn wheel, both ways: nothing before it, everything after it.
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
  // a scene in the middle of a match: the intake is down already
  delete w.robots[0].bbStage;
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
        for (const side of [1, -1] as const) for (const stick of [0.25, 0.6, 1]) for (const uo of [1.4, 2.2]) n += strafe(physics, specFor(mount), side, stick, uo, false, patch);
        return n;
      };
      const now = run();
      const old = run(15);
      check(`intake side (${physics}, ${mount}): strafing either way at slow, medium and full speed takes every POLLEN the end of the roller meets`, now === 36 && old < 26, `${now}/36 (under patch 15: ${old}/36)`);
    }
    const nectar = [1, -1].reduce((n, side) => n + [0.25, 1].reduce((m, k) => m + strafe(physics, specFor('front', 'sweeper', 'mixed'), side as 1 | -1, k, 1.6, true), 0), 0);
    check(`intake side (${physics}): ...and every NECTAR, on a build that takes it`, nectar === 12, `${nectar}/12`);
    const fast = [1, -1].reduce((n, side) => n + [1.4, 1.8, 2.2].reduce((m, uo) => m + strafe(physics, specFor('front', 'sweeper', 'pollen', { drivetrain: 'mecanum', driveRpm: 600 }), side as 1 | -1, 1, uo), 0), 0);
    check(`intake side (${physics}): ...and off the fastest mecanum (85 in/s, over the old crossing limit)`, fast === 18, `${fast}/18`);
    // the other two kinds: a folded ramp is the same roller, a side roller carries it round its front (one met on the wheel's back
    // half at full speed is thrown off it, the way that side of the wheel turns)
    for (const kind of ['siderollers', 'ramp'] as const) {
      let n = 0;
      for (const side of [1, -1] as const) for (const stick of [0.25, 0.6, 1]) n += strafe(physics, specFor('front', kind), side, stick, kind === 'ramp' ? 1.6 : 2.4);
      check(`intake side (${physics}): ${kind === 'ramp' ? 'a FOLDED ramp collects' : 'SIDE ROLLERS collect'} on a strafe too`, n === 18, `${n}/18`);
    }
  }

  // ---- turning into one, a wall row, a corner, and head-on is no worse ---------------------------
  for (const physics of ['2d', '3d'] as const) {
    const turn = (): number => {
      let n = 0;
      for (const mount of ['front', 'side'] as const) {
        for (const s0 of [1, -1] as const) {
          for (const k of [0.35, 1]) {
            const s = stage(physics, specFor(mount), { x: 0, y: -45 }, 0);
            // well past the end of the bar, so only the turn brings the mouth round to it. Turning on the
            // spot does not: the frame's corner stands further out than its wheels and gets there first
            const b = s.put(s.at(s.g.uOut + 8, s0 * (s.g.half + 4)));
            const sense = s.g.n.x * s.g.p.y - s.g.n.y * s.g.p.x;
            for (let t = 0; t < 110 / k; t++) s.step(s.go(k, 0, s0 * 0.3 * k * sense));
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
    check(`intake side (${physics}): driving round onto a POLLEN off to one side takes it`, turned === 8, `${turned}/8`);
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
    // head-on, across the whole run of wheels
    let head = 0;
    for (const vf of [0, 0.35, -0.35, 0.6, -0.6, 0.9, -0.9]) {
      const s = stage(physics, specFor('front'), { x: -45, y: -45 }, 0);
      const bs = [0, 1].map((i) => s.put(s.at(s.g.uOut + 8 + 8 * i, vf * s.g.half)));
      for (let t = 0; t < 90; t++) s.step(s.go(1, 0));
      head += taken(bs);
      disposeEngineFor(s.w);
    }
    check(`intake side (${physics}): head-on, everything in front of the wheels is taken, out to the last of them at both ends`, head === 14, `${head}/14`);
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

  // ---- it reaches as far as its wheels ------------------------------------------------------------
  {
    /** the gap between an element on the tiles and the drawn wheels, from the drawing's own numbers */
    const gap = (R: BbIntakeRoller, g: BbMouthAxes, u: number, v: number, er: number): number =>
      Math.hypot(Math.max(0, Math.hypot(u - (g.uOut - R.back), R.z - er) - R.r), Math.max(0, Math.abs(v) - Math.max(...R.wheels.map((q) => q.y + q.w / 2)))) - er;
    let bad = '';
    let far = -Infinity;
    for (const mount of MOUNTS) {
      for (const [feed, nectar] of [['pollen', false], ['mixed', false], ['mixed', true]] as const) {
        const s = stage('2d', specFor(mount, 'sweeper', feed), { x: 0, y: -30 }, 0);
        const R = bbIntakeRoller(s.r.spec, s.g.half, bbMouths(s.r.spec)[0].edge);
        const b = s.put(s.r.pos, nectar);
        const er = b.r!;
        for (let u = s.g.uOut - R.back; u < s.g.uOut + 4; u += 0.05) {
          for (const v of [0, 0.5, 0.8, 0.9, 0.95, 1, 1.1, 1.2].map((k) => k * s.g.half)) {
            b.pos = s.at(u, v);
            const pulled = bbIntakeAct(s.w, s.r).pull.length > 0;
            const d = gap(R, s.g, u, v, er);
            if (pulled && !nectar) far = Math.max(far, u - s.g.uOut);
            // a tenth of an inch of tread, and nothing else, between touching and being gripped
            if (pulled ? d > 0.101 : d < 0.099) bad ||= `${mount} ${feed} ${nectar ? 'NECTAR' : 'POLLEN'} u=${(u - s.g.uOut).toFixed(2)} v=${v.toFixed(2)}: gap ${d.toFixed(3)}, ${pulled ? 'pulled' : 'left'}`;
          }
        }
      }
    }
    check('intake reach: a sweeper grips an element exactly when a drawn wheel touches it, on every mount and feed', bad === '', bad);
    check('intake reach: ...so a POLLEN is never gripped in front of the roller line', far < 0 && far > -0.8, `${far.toFixed(2)} in past it (1.75 before SIM_PATCH 18)`);
    for (const physics of ['2d', '3d'] as const) {
      const out: string[] = [];
      for (const [name, du, dv] of [['ahead', 0.2, 0], ['at the end', -1.5, 0.3]] as const) {
        const s = stage(physics, specFor('front'), { x: 0, y: -45 }, 0);
        const from = s.at(s.g.uOut + du, dv ? s.g.half + dv : 0);
        const b = s.put(from);
        for (let t = 0; t < 90; t++) s.step(s.go(0, 0));
        const moved = Math.hypot(b.pos.x - from.x, b.pos.y - from.y);
        if (b.state.kind !== 'ground' || moved > 0.02) out.push(`${name}: ${b.state.kind}, moved ${moved.toFixed(2)}`);
        disposeEngineFor(s.w);
      }
      check(`intake reach (${physics}): a POLLEN the wheels do not touch stays where it is, ahead of them or past their end`, out.length === 0, out.join('; '));
    }
    // the lip of a deployed ramp meets an element on the tiles before its centre is over it
    const touch = (nectar: boolean, down: boolean): number => {
      const s = stage('3d', specFor('front', 'ramp', 'mixed'), { x: 0, y: -45 }, 0);
      s.r.bbRampOut = down;
      const b = s.put(s.r.pos, nectar);
      let last = -Infinity;
      for (let u = s.g.uOut - 1; u < s.g.uOut + 8; u += 0.02) {
        b.pos = s.at(u, 0);
        if (bbIntakeAct(s.w, s.r, { lowFlight: true, extraReach: bbIntakeExtraReach(s.r, s.w.time) }).pull.length) last = u - s.g.uOut;
      }
      return last;
    };
    const lip = (er: number): number => BB_RAMP_OUT + Math.sqrt(er * er - (er - BB_RAMP_DECK_Z) ** 2);
    const off = [false, true].map((n) => touch(n, true) - lip(n ? BB_NECTAR_R : BB_POLLEN_R));
    check('intake reach: a deployed ramp grips an element where its lip touches it, and a folded one adds nothing', off.every((d) => d > 0 && d < 0.15) && touch(false, false) < 0, `${off.map((d) => d.toFixed(2)).join(' / ')} in past the lip's touch, folded ${touch(false, false).toFixed(2)}`);
  }

  // ---- a robot nobody is driving stays where it is ------------------------------------------------
  /**
   * OWNER, 2026-12-26: "when i contacted a ball in a specific way, the robot would start spinning by itself
   * with no input very slowly. This started happening on the 3d biobuzz sim, with ramp down". A NECTAR half
   * on the ramp met the robot's own body and never went in, and the grip pushed the robot round with it.
   */
  {
    const parked = (kind: Kind, feed: 'pollen' | 'mixed', patch?: number): { spin: number; creep: number; got: number; put: number } => {
      const out = { spin: 0, creep: 0, got: 0, put: 0 };
      for (const nectar of feed === 'mixed' ? [false, true] : [false]) {
        for (const vf of [0.3, 0.5, 0.7]) {
          for (const uo of [1.4, 4.4]) {
            const s = stage('3d', specFor('front', kind, feed), { x: 0, y: -45 }, 0, patch);
            s.r.bbRampOut = kind === 'ramp';
            const b = s.put(s.at(s.g.uOut + uo, vf * s.g.half), nectar);
            // up to it at half speed, then hands off
            for (let t = 0; t < 25; t++) s.step(s.go(0.5, 0));
            for (let t = 0; t < 40; t++) s.step(s.go(0, 0));
            const h = s.r.heading;
            const p = { ...s.r.pos };
            for (let t = 0; t < 90; t++) s.step(s.go(0, 0));
            out.spin = Math.max(out.spin, Math.abs(s.r.heading - h) / 1.5);
            out.creep = Math.max(out.creep, Math.hypot(s.r.pos.x - p.x, s.r.pos.y - p.y) / 1.5);
            out.put++;
            out.got += taken([b]);
            disposeEngineFor(s.w);
          }
        }
      }
      return out;
    };
    const old = parked('ramp', 'mixed', 17);
    check('intake (3D): under patch 17 the scene below does turn a parked robot, so it is a test', old.spin > 0.03 && old.creep > 0.3, `${old.spin.toFixed(4)} rad/s, ${old.creep.toFixed(3)} in/s`);
    for (const [kind, feed] of [['ramp', 'mixed'], ['ramp', 'pollen'], ['sweeper', 'mixed'], ['siderollers', 'mixed']] as const) {
      const now = parked(kind, feed);
      check(`intake (3D): a parked robot (${kind}, ${feed}) with its intake running does not turn or creep`, now.spin === 0 && now.creep === 0, `${now.spin.toFixed(5)} rad/s, ${now.creep.toFixed(4)} in/s`);
      if (kind === 'ramp') check(`intake (3D): ...and a deployed ramp takes what it was driven up to (${feed})`, now.got === now.put, `${now.got}/${now.put}`);
    }
    // the hold is the tyres' grip, not a brake on being hit: a shove moves a parked robot as it did
    const shoved = [undefined, 17].map((patch) => {
      const s = stage('3d', specFor('front'), { x: 0, y: -45 }, 0, patch);
      s.r.vel = { x: 12, y: 0 };
      for (let t = 0; t < 60; t++) s.step(cmd({}));
      const x = s.r.pos.x;
      disposeEngineFor(s.w);
      return x;
    });
    check('intake (3D): ...and one that is pushed still slides and stops where it did', Math.abs(shoved[0] - shoved[1]) < 0.02 && shoved[0] > 0.1, shoved.map((x) => x.toFixed(4)).join(' / '));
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

  // ---- where the intake is ------------------------------------------------------------------------
  {
    const s = stage('3d', folding(specFor('front')), { x: 0, y: -40 }, 0);
    const cap = bbHopperCap(s.r.spec);
    const seen: string[] = [];
    for (const start of ['folded', 'down'] as const)
      for (const n of [0, cap - 1, cap]) {
        s.r.hopper = Array(n).fill('yellow');
        s.r.bbStage = start === 'folded' ? bbStageAtStart(s.r.spec) : undefined;
        const before = JSON.stringify(s.r);
        let t = 5;
        bbStageTick(s.r, false, t, () => true); // before the match nothing moves
        const held = JSON.stringify(s.r) === before;
        for (let k = 0; k < 30; k++, t += 1 / 60) bbStageTick(s.r, true, t, () => true);
        const { fold, lift } = bbStagePose(s.r, 0, t);
        const kept = JSON.stringify(s.r);
        bbStageKey(s.r, t);
        bbStageWaiting(s.r);
        if (!held || fold !== 0 || lift !== (n === cap ? 1 : 0) || (s.r.bbStage === undefined) !== (n < cap) || JSON.stringify(s.r) !== kept) seen.push(`${start} ${n}/${cap}: ${fold} ${lift} ${kept.length}`);
      }
    check('intake: folded it waits for the match, then it is lifted on a full hopper and down otherwise, a robot whose intake is down carries no state, and the reads write nothing', seen.length === 0, seen.join(', '));
    // "full" is the intake's own answer: an element under the bar is pulled exactly when it is down
    s.w.match.phase = 'freeplay';
    s.r.bbStage = undefined;
    s.put(s.at(s.g.uOut - 1, 0));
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
  {
    const old = intakePre16Scenes(17);
    const bad = Object.keys(PRE18).filter((k) => old[k] !== PRE18[k]);
    check('SIM_PATCH 18: a replay recorded under patch 17 collects exactly as the code before the change did', bad.length === 0 && Object.keys(old).length === 10, bad.map((k) => `${k}: ${old[k]}`).join(' | '));
    const live = intakePre16Scenes(undefined);
    check('SIM_PATCH 18: ...and live, every one of those scenes runs the new reach', Object.keys(PRE18).every((k) => live[k] !== PRE18[k]), JSON.stringify(live));
  }
}

// (both `sweeper side` pins in each table: again for `SIM_PATCH` 27, no gate. That robot had more than eight servos. With
// the part limits lifted, `hardware.ts`, the old ones come back)
/** recorded on 422f7148, before any of the code above existed. Re-recorded for `SIM_PATCH` 21 alone, which has no gate and
 *  moved the launch points: with the old ones put back the 2D scenes returned.The two on a POLLEN + NECTAR feed again
 *  for `SIM_PATCH` 22, no gate either: a taller head on a lower deck, and its own muzzle. The side rollers at both ends
 *  again for `SIM_PATCH` 26: over the size rules, so on a smaller chassis. */
const PRE16: Record<string, string> = {
  'sweeper front (2d)': 'held=0 2564289871:2645940604',
  'sweeper back (2d)': 'held=0 3133676231:3335690227',
  'sweeper side (2d)': 'held=0 2481759737:905910184',
  'siderollers frontback (2d)': 'held=0 3264493355:702780413',
  'ramp front (2d)': 'held=0 1181669203:2135215441',
  'sweeper front (3d)': 'held=0 3208108071:319808514',
  'sweeper back (3d)': 'held=0 2953757273:2746428455',
  'sweeper side (3d)': 'held=0 210761760:160222448',
  'siderollers frontback (3d)': 'held=1 881868002:719909041',
  'ramp front (3d)': 'held=0 3240504136:1356886655',
};

/** recorded on 183bc6a5, before the reach and the push back existed. Re-recorded for `SIM_PATCH` 21 alone, as above. */
const PRE18: Record<string, string> = {
  'sweeper front (2d)': 'held=0 1369545009:2825341630',
  'sweeper back (2d)': 'held=0 1939651610:1371726710',
  'sweeper side (2d)': 'held=1 1603531503:923679988',
  'siderollers frontback (2d)': 'held=1 711152500:2250228918',
  'ramp front (2d)': 'held=0 878512698:3988653757',
  'sweeper front (3d)': 'held=0 3283729036:2346713808',
  'sweeper back (3d)': 'held=0 416095909:1015351270',
  'sweeper side (3d)': 'held=0 729417624:2144643885',
  'siderollers frontback (3d)': 'held=0 1528160489:3697213494',
  'ramp front (3d)': 'held=0 705860327:2682882430',
};

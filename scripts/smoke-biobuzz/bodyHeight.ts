/**
 * THE BODY HEIGHT LANE (2026-12-25, `SIM_PATCH` 17): a robot's declared height is built. The launcher
 * stands on an upper body (`bbBodyLift`, `bbUpperBody`), so the release, the solve, the 3D solids and
 * the dressing's keep-outs all move with it; the plan footprint does not; and a replay from before it
 * plays the robot it recorded.
 */
import type { Artifact, ImportedRobot, RobotCommand, RobotSpec, World } from '../../src/types';
import { SIM_DT, SIM_PATCH } from '../../src/config';
import {
  BB3_CHASSIS_TOP_Z,
  BB3_HEIGHT_DEFAULT,
  BB3_HEIGHT_MAX,
  BB3_HEIGHT_MIN,
  BB3_STOW_MAX,
  BB_DECK_Z,
  BB_HIVE_BOTTOM_Z,
  BB_LAUNCH_Z0,
  BB_NECTAR_R,
  BB_POLLEN_R,
  bbBodyLift,
  bbDeployedHeightIn,
  bbMechEnvelopes,
  bbStowLegal,
  bbUpperBody,
  bbUpperDeckZ,
} from '../../src/games/biobuzz/config';
import { bbDumpZ } from '../../src/games/biobuzz/importMech';
import { bbFixedLocal, bbFootprint, bbMuzzleLocal, bbMuzzleZ } from '../../src/games/biobuzz/robot';
import { bbChassisKeepOuts } from '../../src/games/biobuzz/parts';
import { BB_PRESET_LIST } from '../../src/games/biobuzz/presets';
import { bbSpecKey } from '../../src/games/biobuzz/specKey';
import { createBiobuzzWorld } from '../../src/games/biobuzz/spawn';
import { biobuzzStep } from '../../src/games/biobuzz/step';
import { chassis3dMechShapes, chassis3dPlanEnvelope, chassis3dShapes } from '../../src/games/biobuzz/sim3d/bodies';
import { ReplayPlayer, runRecordMatch, stampReplayRules, type Replay } from '../../src/sim/replay';
import { disposePhysics3dFor } from '../../src/games/biobuzz/sim3d/engine';
import { sanitizeReplay } from '../../src/net/sanitize';
import { bbCoerce, cmd, setup, type Check } from './harness';

type Launcher = 'turret' | 'twinturret' | 'dumper' | 'fixed';
const LAUNCHERS: Record<Launcher, NonNullable<RobotSpec['bbMech']>['launcher']> = {
  turret: { kind: 'turret', mount: 'center', hoodDeg: 75 },
  twinturret: { kind: 'twinturret', mount: 'right', mount2: 'left', hoodDeg: 75 },
  dumper: { kind: 'dumper', mount: 'back', hoodDeg: 75 },
  fixed: { kind: 'fixed', mount: 'back', hoodDeg: 68 },
};
const KINDS = Object.keys(LAUNCHERS) as Launcher[];
const build = (kind: Launcher, heightIn?: number, over: Partial<RobotSpec> = {}): RobotSpec =>
  bbCoerce({ heightIn, ...over, bbMech: { launcher: LAUNCHERS[kind], lift: null, intake: { kind: 'sweeper' } } });

/** the height the first element `kind` fires leaves at, off a real held trigger */
function firedZ(kind: Launcher, heightIn: number, physics: '2d' | '3d', patch?: number): number | null {
  const w = createBiobuzzWorld('match', 3, [setup(0, 'blue', build(kind, heightIn))], undefined, physics);
  if (patch !== undefined) stampReplayRules(w, [], patch);
  w.match.phase = 'teleop';
  w.match.phaseTimeLeft = 100;
  const r = w.robots[0];
  r.aimAssist = false;
  r.pos = { x: 40, y: -40 };
  for (let k = 0; k < 240; k++) {
    biobuzzStep(w, SIM_DT, new Map([[0, cmd({ fire: true })]]));
    const b = w.balls.find((x) => x.state.kind === 'flight');
    // back out the ticks it has already flown, to the release
    if (b) return b.z;
  }
  return null;
}

export function bodyHeightChecks(check: Check): void {
  const J = (v: unknown): string => JSON.stringify(v);
  const heights = [14, 15, 16, 17, 18];

  // ---- one source: the release -----------------------------------------------------------------
  {
    let bad = '';
    for (const kind of KINDS) for (const h of heights) {
      const s = build(kind, h);
      const low = { ...s, bbLowDeck: true };
      const lift = bbBodyLift(s);
      if (lift < 1 || bbUpperDeckZ(s) !== BB_DECK_Z + lift || bbBodyLift(low) !== 0) bad ||= `${kind} ${h}: lift ${lift}`;
      for (const p of [0, 0.6, 1.2]) {
        const want = (kind === 'turret' || kind === 'twinturret' ? bbMuzzleLocal(p).z : BB_LAUNCH_Z0) + lift;
        if (Math.abs(bbMuzzleZ(s, p) - want) > 1e-9 || Math.abs(bbMuzzleZ(low, p) + lift - want) > 1e-9) bad ||= `${kind} ${h}: muzzle ${bbMuzzleZ(s, p)}`;
        if (kind === 'fixed' && Math.abs(bbFixedLocal(s, p).z - bbFixedLocal(low, p).z - lift) > 1e-9) bad ||= `${h}: fixed ${bbFixedLocal(s, p).z}`;
      }
      if (kind === 'dumper' && bbDumpZ(s) !== BB_LAUNCH_Z0 + lift) bad ||= `${h}: dump ${bbDumpZ(s)}`;
    }
    check('height: every launcher releases exactly `bbBodyLift` higher than on the low deck, at every height and hood angle', bad === '', bad);
    const imp: ImportedRobot = { v: 1, id: 'c1c1c1c1c1c1c1c1', hull: [{ x: -8, y: -8 }, { x: 8, y: -8 }, { x: 8, y: 8 }, { x: -8, y: 8 }], heightIn: 12.4 };
    const i = build('dumper', undefined, { imported: imp });
    check('height: an IMPORT has no lift and no upper body, keeps its CAD’s height, and the floor under it is still 12',
      bbBodyLift(i) === 0 && bbUpperBody(i) === null && bbDumpZ(i) === BB_LAUNCH_Z0 && i.heightIn === 13 && bbMechEnvelopes(i, 13).length === 0, J([bbBodyLift(i), i.heightIn]));
  }
  for (const physics of ['2d', '3d'] as const) {
    const rows = KINDS.map((kind) => {
      const at = [14, 18].map((h) => firedZ(kind, h, physics));
      const low = firedZ(kind, 18, physics, 16);
      return { kind, at, low, lift: [14, 18].map((h) => bbBodyLift(build(kind, h))) };
    });
    check(`height (${physics}): a fired element really leaves that much higher, and from the low deck under patch 16`,
      rows.every((q) => q.at[0] !== null && q.at[1] !== null && q.low !== null && Math.abs(q.at[0] - q.low - q.lift[0]) < 0.35 && Math.abs(q.at[1] - q.low - q.lift[1]) < 0.35), J(rows));
  }

  // ---- the solids ------------------------------------------------------------------------------
  {
    let bad = '';
    let plan = '';
    for (const kind of KINDS) for (const h of heights) for (const mount of ['front', 'frontback', 'side'] as const) {
      const s = build(kind, h, { intakeMount: mount });
      const body = bbUpperBody(s);
      const ex = chassis3dPlanEnvelope(s);
      const z = (q: { cz: number; hz: number }): [number, number] => [q.cz - q.hz + h / 2, q.cz + q.hz + h / 2];
      const mechs = chassis3dMechShapes(s, h);
      const up = mechs[0];
      if (!body || up.shape !== 'round' || Math.abs(z(up)[0] - BB_DECK_Z) > 1e-9 || Math.abs(z(up)[1] - bbUpperDeckZ(s)) > 1e-9 || Math.abs(up.cx - up.hx - body.x0) > 1e-9 || Math.abs(up.cy + up.hy - body.y1) > 1e-9)
        bad ||= `${kind} ${h} ${mount}: ${J(up)}`;
      // the launcher from there to the declared height, and nothing over it
      if (Math.abs(z(mechs[1])[0] - bbUpperDeckZ(s)) > 1e-9 || Math.abs(Math.max(...mechs.map((q) => z(q)[1])) - h) > 1e-6) bad ||= `${kind} ${h}: launcher ${J(z(mechs[1]))}`;
      const all = chassis3dShapes(s, h);
      if (Math.abs(z(all[0])[1] - BB3_CHASSIS_TOP_Z) > 1e-9) bad ||= `${kind} ${h}: low body ${J(z(all[0]))}`;
      const e = bbFootprint(s);
      for (const q of all) if (q.cx + q.hx > ex.front + 1e-6 || -q.cx + q.hx > ex.back + 1e-6 || q.cy + q.hy > ex.left + 1e-6 || -q.cy + q.hy > ex.right + 1e-6) plan ||= `${kind} ${h} ${mount}: ${J(q)}`;
      if (J(e) !== J(bbFootprint({ ...s, bbLowDeck: true }))) plan ||= `${kind} ${h} ${mount}: extents`;
      // from the low deck, the shapes are the ones before the upper body
      const low = bbMechEnvelopes({ ...s, bbLowDeck: true }, h);
      if (low.some((q) => q.what === 'upperBody' || q.bottom !== undefined)) bad ||= `${kind} ${h}: low deck ${J(low)}`;
    }
    check('height (3D): a solid upper body from the low deck to the launcher’s plate, the launcher from there to the declared height, the low body still 5.3', bad === '', bad);
    check('height (3D): no build’s plan footprint grew', plan === '', plan);
    const keep = (s: RobotSpec) => bbChassisKeepOuts(s).filter((k) => k.what !== 'tube');
    const s = build('turret', 18);
    const low = keep({ ...s, bbLowDeck: true });
    check('height: a launcher’s keep-outs stand on the upper body, in the same plan', keep(s).length === low.length && keep(s).every((k, i) => k.cx === low[i].cx && Math.abs(k.z0 - low[i].z0 - bbBodyLift(s)) < 1e-9 && Math.abs(k.z1 - low[i].z1 - bbBodyLift(s)) < 1e-9), J(keep(s)));
  }
  {
    // WHAT FALLS ON A ROBOT ROLLS OFF: a POLLEN and a NECTAR dropped over the body beside a centre turret
    const drop = (heightIn: number, patch?: number): number => {
      let on = 0;
      for (const [r, color] of [[BB_POLLEN_R, 'yellow'], [BB_NECTAR_R, 'red']] as const) for (const x of [-6, -3, 3]) for (const y of [-5, 5]) {
        const w = createBiobuzzWorld('free', 5, [setup(0, 'blue', build('turret', heightIn))], undefined, '3d');
        if (patch !== undefined) stampReplayRules(w, [], patch);
        w.balls.length = 0;
        const rb = w.robots[0];
        rb.hopper = [];
        rb.autoIntake = false;
        rb.pos = { x: 0, y: -48 };
        rb.heading = 0;
        biobuzzStep(w, SIM_DT, new Map());
        w.balls.push({ id: 900, color, r, state: { kind: 'flight', target: 'red' }, pos: { x, y: -48 + y }, vel: { x: 0, y: 0 }, z: 24, vz: 0 } as Artifact);
        // (ten seconds: at five some are still on their way off)
        for (let t = 0; t < 600; t++) biobuzzStep(w, SIM_DT, new Map([[0, cmd({})]]));
        if (w.balls[0].z > 3) on++;
      }
      return on;
    };
    const live = [14, 16].map((h) => drop(h));
    const before = drop(14, 16);
    check('height (3D): an element that lands on a parked robot rolls off it (at most 1 of 12 stays), where the low deck kept them', live.every((n) => n <= 1) && before > 1, J({ live, before }));
  }

  // ---- the limits ------------------------------------------------------------------------------
  {
    check('height: 14 to 18 with 16 for none, every height inside the starting cube and under the HIVE',
      BB3_HEIGHT_MIN === 14 && BB3_HEIGHT_DEFAULT === 16 && BB3_HEIGHT_MAX === BB3_STOW_MAX && BB3_HEIGHT_MAX < BB_HIVE_BOTTOM_Z &&
        bbDeployedHeightIn(build('turret')) === 16 && build('turret', 3).heightIn === 14 && build('turret', 40).heightIn === 18 && heights.every((h) => bbStowLegal(build('dumper', h))));
    const hs = BB_PRESET_LIST.map(bbDeployedHeightIn);
    check('height: the preset cards are not all one height, 14 to 17', new Set(hs).size >= 4 && Math.min(...hs) >= 14 && Math.max(...hs) <= 17, J(hs));
  }

  // ---- a replay from before it -----------------------------------------------------------------
  {
    const J2 = (w: World): string => J(w.robots.map((r) => [r.spec.bbLowDeck, r.spec.heightIn, bbDeployedHeightIn(r.spec)]));
    const setups = [setup(0, 'blue', { ...build('turret'), heightIn: 12 }), setup(1, 'red', build('dumper'))];
    const rec = runRecordMatch(11, setups, () => new Map(), { game: 'biobuzz', stopTick: 4, physics: '3d' }).replay;
    const old: Replay = { ...rec, patch: 16 };
    check('SIM_PATCH 17: a replay stamped 16 gets the low deck on every robot, 14 for no height, and its own 12', J2(new ReplayPlayer(old).world) === J([[true, 12, 12], [true, undefined, 14]]), J2(new ReplayPlayer(old).world));
    check('SIM_PATCH 17: ...a live one gets neither, and playing it leaves the container as it was', J2(new ReplayPlayer(rec).world) === J([[undefined, 14, 14], [undefined, undefined, 16]]) && rec.patch === SIM_PATCH && setups[0].spec.heightIn === 12, J2(new ReplayPlayer(rec).world));
    // `seekTo` in both engines: 3D restores Rapier's own world too (`keepEngine`), so a point must seat twice
    for (const physics of ['2d', '3d'] as const) {
      const drive = (t: number): Map<number, RobotCommand> => new Map([0, 1].map((id) => [id, cmd({ driveY: t % 200 < 120 ? 0.9 : -0.6, rotate: id ? 0.3 : -0.2, intake: true, fire: t % 90 < 45 })]));
      const r = runRecordMatch(12, setups, drive, { game: 'biobuzz', stopTick: 760, physics }).replay;
      const state = (p: ReplayPlayer): string => J([p.world, p.log]);
      const at = (t: number): string => {
        const p = new ReplayPlayer(r);
        while (p.world.tick < t) p.stepOnce();
        disposePhysics3dFor(p.world);
        return state(p);
      };
      const p = new ReplayPlayer(r, true);
      p.seekTo(760);
      const off = [700, 490, 700, 760, 10, 490].filter((t) => (p.seekTo(t), p.world.tick !== t || state(p) !== at(t)));
      check(`replay seek (${physics}): every jump, back, ahead and twice from one saved point, is the state a run from the start reaches`, off.length === 0, `off at ${off}`);
      disposePhysics3dFor(p.world);
    }
    const cr = runRecordMatch(11, [setup(0, 'blue')], () => new Map(), { game: 'chain', stopTick: 4 }).replay;
    const de = runRecordMatch(11, [setup(0, 'blue')], () => new Map(), { game: 'decode', stopTick: 4 }).replay;
    check('SIM_PATCH 17: ...and the label is on a DECODE and a Chain Reaction replay’s robots too', [cr, de].every((q) => new ReplayPlayer({ ...q, patch: 16 }).world.robots[0].spec.bbLowDeck === true && new ReplayPlayer(q).world.robots[0].spec.bbLowDeck === undefined));
    const up = sanitizeReplay(JSON.parse(J({ ...old, setups: old.setups.map((s) => ({ ...s, spec: { ...s.spec, bbLowDeck: true } })) })), 'biobuzz');
    check('SIM_PATCH 17: an upload keeps the recorded 12 of an old replay, clamps a new one, and never carries the label',
      up?.setups[0].spec.heightIn === 12 && up.setups[1].spec.heightIn === undefined && up.setups.every((s) => s.spec.bbLowDeck === undefined) && sanitizeReplay(JSON.parse(J({ ...old, patch: 17 })), 'biobuzz')?.setups[0].spec.heightIn === 14, J(up?.setups.map((s) => [s.spec.heightIn, s.spec.bbLowDeck])));
    const flagged = { ...build('turret'), bbLowDeck: true };
    check('SIM_PATCH 17: no coercer lets the label in, and a robot with it has its own drawing key',
      bbCoerce(flagged).bbLowDeck === undefined && createBiobuzzWorld('free', 1, [setup(0, 'blue', flagged)]).robots[0].spec.bbLowDeck === undefined && bbSpecKey(flagged) !== bbSpecKey(build('turret')));
  }
}

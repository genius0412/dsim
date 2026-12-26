import type { Artifact, RobotSpec, SandboxShot, World } from '../../src/types';
import { GRAVITY, SIM_DT } from '../../src/config';
import { dcos, dsin, wrapAngle } from '../../src/math';
import { coerceSpec, DEFAULT_ASSISTS, DEFAULT_SPEC } from '../../src/sim/spawn';
import { createWorld } from '../../src/sim/spawn';
import { step } from '../../src/sim/world';
import { driveParams } from '../../src/sim/drivetrain';
import { decodeFixedAim, decodeFixedRelease } from '../../src/sim/fixedShot';
import { goalCenter } from '../../src/sim/field';
import { standardizeSpec } from '../../src/sim/standard';
import { clampTurretYaw, coerceSandbox, SANDBOX_FLAT_HOOD, SANDBOX_SHOT_PHYSICS, SANDBOX_SHOTS, slewLimitedTurret, solveSpun, spinStep, turretStopTurn } from '../../src/sim/sandbox';
import { SANDBOX_LIMITS, SANDBOX_SHOVE, SANDBOX_TUNE } from '../../src/sim/sandboxLimits';
import { shoveMass } from '../../src/sim/drivetrain';
import { stampReplayRules } from '../../src/sim/replay';
import { fromPosition, isRatio, nudge, RATIO_STEPS, toPosition } from '../../src/ui/dialScale';
import { simModuleFor } from '../../src/games/sim';
import { BB_DEFAULT_SPEC } from '../../src/games/biobuzz/robotConfig';
import { CHAIN_SIM } from '../../src/games/chain/sim';
import { accelSide } from '../../src/games/chain/state';
import { createBiobuzzWorld } from '../../src/games/biobuzz/spawn';
import { biobuzzStep } from '../../src/games/biobuzz/step';
import { hiveCellTarget } from '../../src/games/biobuzz/elements';
import { bbFixedBand } from '../../src/games/biobuzz/play';
import { bbFixedTilts, bbHoodTravel, bbSolveHood, bbTurretSolution } from '../../src/games/biobuzz/robot';
import { bbRampEdgeOf } from '../../src/games/biobuzz/mechs';
import { createFullPredictor } from '../../src/games/biobuzz/sim3d/predict';
import { BB_LAUNCH_SPEED_MAX } from '../../src/games/biobuzz/config';
import { type Check, bbCoerce, cmd, setup } from './harness';

/**
 * THE SANDBOX LANE (2026-12-25) — `RobotSpec.sandbox` (`src/sim/sandbox.ts`): what each launcher style
 * does to a shot and that it still scores, a hood with its own stops, a turret with its own travel, and
 * measured numbers over the derived ones. That no OTHER robot is touched is what GOLDEN and FIXED pin.
 */

const J = (v: unknown): string => JSON.stringify(v);
const DEG = Math.PI / 180;

const TURRET: Partial<RobotSpec> = { bbMech: { launcher: { kind: 'turret', mount: 'center', hoodDeg: 75 }, lift: null } };
const FIXED: Partial<RobotSpec> = { bbMech: { launcher: { kind: 'fixed', mount: 'front', hoodDeg: 68 }, lift: null } };

/** parked `d` in out from the north cell's mouth, fire held with aim assist on: how many went in */
function shoot(physics: '2d' | '3d', spec: Partial<RobotSpec>, d: number, opts: { heading?: number; ticks?: number } = {}): { fired: number; scored: number; turret: number } {
  const w = createBiobuzzWorld('match', 3, [setup(0, 'blue', spec)], undefined, physics);
  w.match.phase = 'teleop';
  w.match.phaseTimeLeft = 100;
  const r = w.robots[0];
  r.aimAssist = true;
  const t = hiveCellTarget('blue', 'north');
  r.pos = { x: t.pos.x, y: t.pos.y + d };
  r.heading = opts.heading ?? -Math.PI / 2;
  r.turretHeading = clampTurretYaw(r.spec, r.heading, r.heading);
  const start = r.hopper.length;
  // by element: one knocked back out of the cell and in again is one score
  const scored = new Set<number>();
  const cmds = new Map([[0, cmd({ fire: true })]]);
  for (let k = 0; k < (opts.ticks ?? 200); k++) {
    const flying = new Set(w.balls.filter((b) => b.state.kind === 'flight').map((b) => b.id));
    biobuzzStep(w, SIM_DT, cmds);
    for (const b of w.balls) if (flying.has(b.id) && b.state.kind === 'element' && (b.state as { el: string }).el === 'hive:blue') scored.add(b.id);
  }
  return { fired: start - r.hopper.length, scored: scored.size, turret: wrapAngle(r.turretHeading - r.heading) / DEG };
}

function decodeShoot(spec: Partial<RobotSpec>, d: number, heading?: number): { fired: number; scored: number; turret: number } {
  const w: World = createWorld('match', 7, [{ id: 0, alliance: 'blue', spec: coerceSpec({ ...DEFAULT_SPEC, ...spec }, undefined, 'decode'), assists: { ...DEFAULT_ASSISTS }, startIndex: 0 }]);
  w.match.phase = 'teleop';
  w.match.phaseTimeLeft = 100;
  const r = w.robots[0];
  const g = goalCenter('blue');
  const out = Math.atan2(-g.y, -g.x);
  r.pos = { x: g.x + Math.cos(out) * d, y: g.y + Math.sin(out) * d };
  r.heading = heading ?? wrapAngle(out + Math.PI);
  const start = r.hopper.length;
  const cmds = new Map([[0, cmd({ fire: true })]]);
  let scored = 0;
  for (let k = 0; k < 240; k++) {
    const flying = new Set(w.balls.filter((b) => b.state.kind === 'flight').map((b) => b.id));
    step(w, SIM_DT, cmds);
    for (const b of w.balls) if (flying.has(b.id) && (b.state.kind === 'basin' || b.state.kind === 'rail')) scored++;
  }
  return { fired: start - r.hopper.length, scored, turret: wrapAngle(r.turretHeading - r.heading) / DEG };
}

export function sandboxChecks(check: Check): void {
  // ---- the coercer --------------------------------------------------------------------------------
  {
    const junk = [undefined, null, 4, 'x', [], [{ shot: 'topspin' }]].map(coerceSandbox);
    check('sandbox: junk is not a sandbox robot', junk.every((x) => x === undefined));
    const wild = coerceSandbox({ shot: 'knuckle', hood: { min: 90, max: -4 }, turret: { face: 725, left: 1e9, right: NaN }, tune: { topSpeed: 1e9, junk: 1 }, extra: 1 })!;
    check(
      'sandbox: every field is clamped into its range, an unknown one is dropped, and coercing twice changes nothing',
      wild.shot === 'backspin' && wild.hood!.min === 90 && wild.hood!.max === 90 && wild.turret!.left + wild.turret!.right <= 350 && Math.abs(wild.turret!.face) <= 180 && !('extra' in wild) && J(coerceSandbox(wild)) === J(wild),
      J(wild),
    );
    const sb = { shot: 'topspin', hood: { min: 30, max: 60 } } as RobotSpec['sandbox'];
    for (const game of ['decode', 'chain', 'biobuzz'] as const) {
      const a = coerceSpec({ ...DEFAULT_SPEC, sandbox: sb, massLb: 9 }, undefined, game);
      const b = coerceSpec({ ...DEFAULT_SPEC, massLb: 9 }, a, game);
      check(`sandbox ${game}: the settings and a scale's weight survive the coercer, and a standard robot never inherits them`, J(a.sandbox) === J(sb) && a.massLb === 9 && b.sandbox === undefined && b.massLb > 9, J([a.sandbox, a.massLb, b.massLb]));
      check(`sandbox ${game}: coercing one twice changes nothing`, J(coerceSpec(a, undefined, game)) === J(a));
    }
    const fly = { mode: 'fixed' as const, rpm: [3000], wheelMm: 96, feedS: 0.3 };
    const kept = standardizeSpec(bbCoerce({ ...FIXED, flywheel: fly, sandbox: { shot: 'backspin' } }), 'biobuzz');
    check('sandbox: it keeps the setpoint wheel a standard robot loses', kept.flywheel?.rpm[0] === 3000);
    const ramp = standardizeSpec(bbCoerce({ ...TURRET, intakeMount: 'frontback', sandbox: { shot: 'backspin' }, bbMech: { ...TURRET.bbMech!, intake: { kind: 'ramp', feed: 'mixed' } } }), 'biobuzz');
    check('sandbox: it has one FLOWER ramp, like every other robot', bbRampEdgeOf(ramp) === 'front');
  }

  dialChecks(check);

  // ---- the flight ---------------------------------------------------------------------------------
  {
    // the solver's closed form against the tick stage it plans for, over the range of real shots
    let worst = 0;
    for (const spin of [SANDBOX_SHOT_PHYSICS.backspin.spin, SANDBOX_SHOT_PHYSICS.topspin.spin, SANDBOX_SHOT_PHYSICS.deflector.spin, SANDBOX_SHOT_PHYSICS.flat.spin]) {
      for (const [d, dh] of [[30, 28], [60, 28], [110, 28], [130, 20]]) {
        const sol = solveSpun(d, dh, spin, (x) => bbSolveHood(d, x, 20 * DEG, 85 * DEG));
        const v = { x: sol.speed * dcos(sol.angle), y: 0 };
        let vz = sol.speed * dsin(sol.angle);
        let x = 0;
        let z = 0;
        const dt = SIM_DT / 16;
        while (x < d) {
          vz -= GRAVITY * dt;
          vz = spinStep(v, vz, spin, dt);
          x += v.x * dt;
          z += vz * dt;
        }
        worst = Math.max(worst, Math.abs(z - dh));
      }
    }
    check('spin: a solved shot passes within half an inch of its target, for every spin at 30 to 130 in', worst < 0.5, `worst ${worst.toFixed(3)} in`);
    const base = { speed: 200, angle: 1 };
    check('spin: with none, the solve is the launcher’s own answer', solveSpun(80, 20, 0, () => base) === base);
    const apex = (spin: number): { h: number; x: number } => {
      const v = { x: 130, y: 0 };
      let vz = 170;
      let x = 0;
      let z = 0;
      let h = 0;
      while (z >= 0) {
        vz -= GRAVITY * SIM_DT;
        vz = spinStep(v, vz, spin, SIM_DT);
        x += v.x * SIM_DT;
        z += vz * SIM_DT;
        h = Math.max(h, z);
      }
      return { h, x };
    };
    const back = apex(SANDBOX_SHOT_PHYSICS.backspin.spin);
    const none = apex(0);
    const top = apex(SANDBOX_SHOT_PHYSICS.topspin.spin);
    check('spin: thrown the same, backspin goes higher than no spin and topspin lower', back.h > none.h + 2 && top.h < none.h - 2, J({ back, none, top }));
  }

  // ---- every style scores, in both engines --------------------------------------------------------
  for (const shot of SANDBOX_SHOTS as readonly SandboxShot[]) {
    const runs = [
      ['turret 2D', shoot('2d', { ...TURRET, sandbox: { shot } }, 44)],
      ['turret 3D', shoot('3d', { ...TURRET, sandbox: { shot } }, 44)],
      ['fixed 2D', shoot('2d', { ...FIXED, sandbox: { shot } }, 40)],
      ['fixed 3D', shoot('3d', { ...FIXED, sandbox: { shot } }, 40)],
      ['DECODE', decodeShoot({ sandbox: { shot } }, 80)],
      ['DECODE fixed', decodeShoot({ launcher: 'fixed', sandbox: { shot } }, 80)],
    ] as const;
    check(`${shot}: every shot it takes scores, off a turret and off the chassis, in BIOBUZZ 2D and 3D and in DECODE`, runs.every(([, s]) => s.fired >= 3 && s.scored === s.fired), J(Object.fromEntries(runs)));
  }

  // ---- the hood -----------------------------------------------------------------------------------
  {
    const one = shoot('2d', { ...TURRET, sandbox: { shot: 'backspin', hood: { min: 72, max: 72 } } }, 40);
    check('hood: held at one angle, a launcher with a free wheel speed still scores', one.fired >= 3 && one.scored === one.fired, J(one));
    const fly = { mode: 'fixed' as const, rpm: [2100], wheelMm: 96, feedS: 0.3 };
    const tilt = bbCoerce({ ...FIXED, flywheel: fly, sandbox: { shot: 'flat', hood: { min: 40, max: 85 } } });
    const stuck = bbCoerce({ ...FIXED, flywheel: fly, sandbox: { shot: 'flat', hood: { min: 68, max: 68 } } });
    const a = bbFixedBand(tilt);
    const b = bbFixedBand(stuck);
    const span = (x: readonly [number, number] | null): number => (x ? x[1] - x[0] : -1);
    check('hood: one wheel speed under a tilting hood scores from a band at least 10 in deeper than under a fixed one', bbFixedTilts(tilt) && !bbFixedTilts(stuck) && b !== null && span(a) > span(b) + 10, J({ tilt: a, stuck: b }));
    if (a) {
      const d = Math.round((a[0] + a[1]) / 2);
      const runs = [shoot('2d', tilt, d, { ticks: 260 }), shoot('3d', tilt, d, { ticks: 260 })];
      check('hood: …and what it fires from there goes in, 2D and 3D', runs.every((s) => s.fired >= 3 && s.scored === s.fired), J({ d, runs }));
    }
  }

  // ---- the turret's travel -------------------------------------------------------------------------
  {
    const stops = { face: 0, left: 120, right: 120 };
    const spec = bbCoerce({ ...TURRET, sandbox: { shot: 'backspin', turret: stops } });
    let at = 110 * DEG;
    let far = 0;
    let through = Infinity;
    for (let k = 0; k < 200; k++) {
      at = slewLimitedTurret(spec, 0, at, -110 * DEG, 0.05);
      far = Math.max(far, Math.abs(at));
      through = Math.min(through, Math.abs(at));
    }
    check('turret: between its stops it goes back through the middle, never across the gap', Math.abs(at + 110 * DEG) < 1e-9 && far <= 110 * DEG + 1e-9 && through < 0.05, J({ at: at / DEG, far: far / DEG }));
    const inside = shoot('2d', { ...TURRET, sandbox: { shot: 'backspin', turret: stops } }, 44, { heading: 0 });
    const out = shoot('2d', { ...TURRET, sandbox: { shot: 'backspin', turret: { face: 0, left: 45, right: 45 } } }, 44, { heading: 0 });
    check('turret: a cell inside its travel is scored on; for one past its stop, held fire turns the robot until the turret reaches it, and that scores', inside.scored >= 3 && out.scored >= 3 && Math.abs(out.turret) <= 45.01 && Math.abs(out.turret) > 35, J({ inside, out }));
    const rear = shoot('3d', { ...TURRET, sandbox: { shot: 'backspin', turret: { face: 180, left: 60, right: 60 } } }, 44, { heading: Math.PI / 2 });
    check('turret: one that faces the back scores behind the robot, 3D', rear.scored >= 3, J(rear));
    const g = goalCenter('blue');
    const away = Math.atan2(-g.y, -g.x);
    const dec = decodeShoot({ sandbox: { shot: 'backspin', turret: { face: 0, left: 90, right: 90 } } }, 80, away);
    const decOk = decodeShoot({ sandbox: { shot: 'backspin', turret: { face: 0, left: 90, right: 90 } } }, 80, wrapAngle(away + Math.PI - 1.2));
    const tank = decodeShoot({ drivetrain: 'tank', sandbox: { shot: 'backspin', turret: { face: 0, left: 90, right: 90 } } }, 80, away);
    check('turret DECODE: the same, the goal behind it, on a mecanum and on a tank', dec.scored >= 3 && tank.scored >= 3 && decOk.scored >= 3, J({ dec, tank, decOk }));
    const own = coerceSpec({ ...DEFAULT_SPEC, sandbox: { shot: 'backspin', turret: { face: 0, left: 90, right: 90 } } }, undefined, 'decode');
    check('turret: the turn it asks for ends inside the stop, takes the short way, and is none inside the travel or on a turret with no stops',
      turretStopTurn(own, 0, 1) === 0 && Math.abs(turretStopTurn(own, 0, 120 * DEG) - 34 * DEG) < 1e-9 && Math.abs(turretStopTurn(own, 0, -120 * DEG) + 34 * DEG) < 1e-9 && turretStopTurn(coerceSpec({ ...DEFAULT_SPEC, sandbox: { shot: 'flat' } }, undefined, 'decode'), 0, 3) === 0);
    // Chain Reaction: auto fire never turns the robot, so a goal past the stop is not shot at; held fire turns it
    const chain = (held: boolean): { fired: number; turned: number } => {
      const cw = CHAIN_SIM.createWorld('match', 7, [{ id: 0, alliance: 'blue', spec: coerceSpec({ ...DEFAULT_SPEC, scoreMode: 'turret', sandbox: { shot: 'backspin', turret: { face: 0, left: 40, right: 40 } } }, undefined, 'chain'), assists: { ...DEFAULT_ASSISTS, autoFire: !held }, startIndex: 0 }]);
      cw.match.phase = 'teleop';
      cw.match.phaseTimeLeft = 100;
      const cr = cw.robots[0];
      cr.pos = { x: 0, y: -40 };
      cr.heading = accelSide('blue') > 0 ? Math.PI : 0;
      cr.turretHeading = cr.heading;
      cr.hopper = ['purple', 'purple', 'purple'];
      const h0 = cr.heading;
      let fired = 0;
      let had = cr.hopper.length;
      for (let k = 0; k < 150; k++) {
        CHAIN_SIM.step(cw, SIM_DT, new Map([[0, cmd({ fire: held })]]));
        if (cr.hopper.length < had) fired += had - cr.hopper.length;
        had = cr.hopper.length;
      }
      return { fired, turned: Math.abs(wrapAngle(cr.heading - h0)) / DEG };
    };
    const hold = chain(true);
    const auto = chain(false);
    check('turret Chain Reaction: past its stop, held fire turns the robot and shoots; auto fire does neither', hold.fired >= 3 && hold.turned > 60 && auto.fired === 0 && auto.turned < 5, J({ hold, auto }));
  }

  // ---- the chassis turns to what the TURRET is on, in every aim: fire, a pass, two turrets ----------
  {
    type Aim = { d: number; heading: number; fire?: boolean; pass?: boolean; hop?: Artifact['color'][]; assist?: boolean; drive?: readonly [number, number]; ticks?: number };
    /** `d` in out from the north cell, buttons held: what it fired, how far it turned, how often the turn
     *  reversed, and at the end how many degrees turret 1 of a double is off (0 on a single) */
    const hold = (spec: Partial<RobotSpec>, o: Aim): { fired: number; turned: number; flips: number; off: number } => {
      const w = createBiobuzzWorld('match', 3, [setup(0, 'blue', spec)], undefined, '2d');
      w.balls = w.balls.filter((b) => b.state.kind === 'held');
      w.match.phase = 'teleop';
      w.match.phaseTimeLeft = 100;
      const r = w.robots[0];
      r.aimAssist = o.assist ?? true;
      if (o.hop) {
        r.hopper = o.hop.slice() as typeof r.hopper;
        w.balls.forEach((b, i) => (b.color = o.hop![i]));
      }
      const t = hiveCellTarget('blue', 'north');
      r.pos = { x: t.pos.x - 20 * (o.drive?.[0] ?? 0), y: t.pos.y + o.d };
      r.heading = o.heading * DEG;
      r.turretHeading = clampTurretYaw(r.spec, r.heading, r.heading);
      const start = r.hopper.length;
      const cmds = new Map([[0, cmd({ fire: o.fire ?? false, bbPass: o.pass ?? false, driveX: o.drive?.[0] ?? 0, driveY: o.drive?.[1] ?? 0 })]]);
      let turned = 0;
      let flips = 0;
      let way = 0;
      for (let k = 0; k < (o.ticks ?? 300) && r.hopper.length > 0; k++) {
        biobuzzStep(w, SIM_DT, cmds);
        turned += Math.abs(r.angVel) * SIM_DT;
        const s = Math.abs(r.angVel) > 0.05 ? Math.sign(r.angVel) : 0;
        if (s && way && s !== way) flips++;
        if (s) way = s;
      }
      return { fired: start - r.hopper.length, turned: turned / DEG, flips, off: Math.abs(turretStopTurn(r.spec, r.heading, bbTurretSolution(r, t, 1)?.yaw ?? r.heading)) / DEG };
    };
    const at = (kind: string, mount: string, face: number, stop: number, mount2?: string): Partial<RobotSpec> => ({
      bbMech: { launcher: { kind, mount, hoodDeg: 75, ...(mount2 ? { mount2 } : {}) }, lift: null } as RobotSpec['bbMech'],
      sandbox: { shot: 'backspin', turret: { face, left: stop, right: stop } },
    });
    // DRIVING PAST, with 5° of travel each way: the lead is in the turret's answer and not in the bearing from
    // the chassis centre, which took 156 of these 576 shots. One pose proves little here (some lose a shot to
    // the other), so it is the whole grid.
    let past = 0;
    for (const mount of ['left', 'center', 'frontleft']) for (const d of [28, 34, 42, 55]) for (const heading of [20, 110, 200, 290]) for (const drive of [[1, 0], [-1, 0], [0, 0.6]] as const)
      past += hold(at('turret', mount, 45, 5), { d, heading, fire: true, drive, ticks: 90 }).fired;
    check('turret stops: a robot driving past is turned to where its turret leads the shot, so it scores far more of them', past >= 240, `${past} of 576`);
    const passes = (['left', 'center', 'back'] as const).map((m) => [hold(at('turret', m, 0, 45), { d: 40, heading: 90, pass: true }), hold(at('turret', m, 0, 45), { d: 40, heading: 90, pass: true, fire: true })]).flat();
    check('turret stops: a pass point past the stop turns the robot too, and a pass held with fire turns it to the pass, as the turret is', passes.every((s) => s.fired === 4 && s.turned > 20), J(passes));
    const twins = [at('twinturret', 'front', 0, 45, 'back'), at('twinturret', 'left', 90, 30, 'right'), at('twinturret', 'front', 0, 0, 'back')].flatMap((spec) =>
      [20, 200].map((heading) => hold(spec, { d: 40, heading, fire: true, hop: ['blue', 'yellow', 'blue', 'yellow'] })));
    check('turret stops: a double turret empties both kinds and the robot never turns back and forth between its two answers', twins.every((s) => s.fired === 4 && s.flips <= 1), J(twins));
    const nectar = (['front', 'left'] as const).map((m) => hold(at('twinturret', m, 0, 0, m === 'front' ? 'back' : 'right'), { d: 26, heading: 20, fire: true, hop: ['blue', 'blue', 'blue', 'blue'] }));
    check('turret stops: ...and with only NECTAR on board it turns to the NECTAR turret’s answer and stops there', nectar.every((s) => s.fired === 4 && s.flips === 0 && s.off < 3), J(nectar));
    const off = hold(at('turret', 'center', 0, 45), { d: 40, heading: 90, pass: true, fire: true, assist: false });
    const std = [hold(TURRET, { d: 40, heading: 90, fire: true, pass: true }), hold(FIXED, { d: 40, heading: 90, pass: true })];
    check('turret stops: ...while aim assist off, a turret with no stops, and a pass held on a fixed launcher turn nothing', [off, ...std].every((s) => s.turned < 1), J([off, ...std]));
  }

  // ---- the shot in Balanced prediction --------------------------------------------------------------
  {
    const drift = (spin: number | undefined): number => {
      const w = createBiobuzzWorld('match', 3, [setup(0, 'blue', TURRET)], undefined, '3d');
      w.match.phase = 'teleop';
      w.match.phaseTimeLeft = 100;
      const b = w.balls.find((x) => x.state.kind === 'held')!;
      const r = w.robots[0];
      r.hopper = r.hopper.slice(1);
      r.pos = { x: 0, y: -50 };
      w.balls = w.balls.filter((x) => x === b || x.state.kind === 'held');
      b.state = { kind: 'flight', target: 'blue', ...(spin ? { spin } : {}) } as Artifact['state'];
      b.pos = { x: -40, y: -50 };
      b.z = 14;
      b.vel = { x: 60, y: 60 };
      b.vz = 170;
      const p = createFullPredictor(w, 0);
      p.reset(w, w.tick);
      for (let k = 0; k < 20; k++) {
        biobuzzStep(w, SIM_DT, new Map());
        p.step(cmd({}));
      }
      const e = p.elements()?.find((x) => x.id === b.id);
      p.dispose();
      return e && b.state.kind === 'flight' ? Math.hypot(e.x - b.pos.x, e.y - b.pos.y, e.z - b.z!) : Infinity;
    };
    const runs = { back: drift(SANDBOX_SHOT_PHYSICS.backspin.spin), top: drift(SANDBOX_SHOT_PHYSICS.topspin.spin), none: drift(undefined) };
    check('spin: Balanced prediction curves the shot as the room does, within 0.05 in over 20 ticks', Object.values(runs).every((x) => x < 0.05), J(runs));
  }

  // ---- measured numbers ----------------------------------------------------------------------------
  {
    const spec = bbCoerce({ ...TURRET, sandbox: { shot: 'backspin', tune: { topSpeed: 50, accel: 90, turnRate: 200 } } });
    const p = driveParams(spec);
    check('measured: top speed, acceleration and turn rate are the ones entered', p.maxSpeed === 50 && p.accel === 90 && Math.abs(p.maxTurn - 200 * DEG) < 1e-9, J(p));
    const slow = shoot('2d', { ...TURRET, sandbox: { shot: 'backspin', tune: { shotInterval: 1 } } }, 44, { ticks: 150 });
    check('measured: a one-second shot interval is one shot a second', slow.fired >= 2 && slow.fired <= 3, J(slow));
  }
  {
    // NO SPIN: one flywheel and rollers that turn against it, so hardly any spin and no second wheel's
    // speed. A replay from before `SIM_PATCH` 17 (`bbLowDeck`) keeps the two-wheel numbers it was
    // recorded with, flight for flight: these hashes were taken before the change
    const flat = SANDBOX_SHOT_PHYSICS.flat;
    check('no spin: a quarter of a deflector\'s spin or less, and more speed than one wheel into a hood but not two driven wheels\'', Math.abs(flat.spin) <= 0.02 && flat.wheel > 1 && flat.wheel < 1.42, J(flat));
    const hash = (v: string): string => {
      let h = 0x811c9dc5;
      for (let i = 0; i < v.length; i++) h = Math.imul(h ^ v.charCodeAt(i), 0x01000193);
      return (h >>> 0).toString(16);
    };
    const run = (spec: Partial<RobotSpec>, old: boolean): string => {
      const w = createBiobuzzWorld('match', 3, [setup(0, 'blue', spec)], undefined, '2d');
      const r = w.robots[0];
      if (old) {
        w.simPatch = 16;
        r.spec.bbLowDeck = true;
      }
      w.match.phase = 'teleop';
      w.match.phaseTimeLeft = 100;
      r.aimAssist = true;
      const t = hiveCellTarget('blue', 'north');
      r.pos = { x: t.pos.x, y: t.pos.y + 44 };
      r.heading = -Math.PI / 2;
      r.turretHeading = r.heading;
      const seen: unknown[] = [];
      for (let k = 0; k < 200; k++) {
        biobuzzStep(w, SIM_DT, new Map([[0, cmd({ fire: true })]]));
        if (k % 10 === 0) seen.push(w.balls.filter((b) => b.state.kind !== 'stock').map((b) => [b.id, b.state, b.pos, b.z, b.vel, b.vz]));
      }
      return hash(J(seen));
    };
    const builds = [
      { ...TURRET, sandbox: { shot: 'flat' } },
      { ...FIXED, flywheel: { mode: 'fixed', rpm: [1500], wheelMm: 96, feedS: 0.3 }, sandbox: { shot: 'flat' } },
    ] as Partial<RobotSpec>[];
    const was = builds.map((b) => run(b, true));
    check('no spin: a replay from before patch 17 flies its old shots exactly, turret and fixed', J(was) === J(['a5e0b892', 'fe9178ad']), J(was));
    check('no spin: ...and a match of today does not', builds.every((b, i) => run(b, false) !== was[i]));
  }
  {
    // SIM_PATCH 19 opened the ranges, gave a counter-roller its own hood travel, and bounded the shove. The
    // three hashes were taken from the build before it
    const hash = (v: unknown): string => {
      const t = J(v);
      let h = 0x811c9dc5;
      for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 0x01000193);
      return (h >>> 0).toString(16);
    };
    const scene = (setups: Parameters<typeof createBiobuzzWorld>[2], patch: number | undefined): World => {
      const w = createBiobuzzWorld('match', 3, setups, undefined, '2d');
      if (patch !== undefined) stampReplayRules(w, setups, patch);
      w.match.phase = 'teleop';
      w.match.phaseTimeLeft = 100;
      return w;
    };
    const fires = (spec: Partial<RobotSpec>, patch?: number): string => {
      const w = scene([setup(0, 'blue', spec)], patch);
      const r = w.robots[0];
      r.aimAssist = true;
      const t = hiveCellTarget('blue', 'north');
      r.pos = { x: t.pos.x, y: t.pos.y + 44 };
      r.heading = -Math.PI / 2;
      r.turretHeading = r.heading;
      const seen: unknown[] = [];
      for (let k = 0; k < 200; k++) {
        biobuzzStep(w, SIM_DT, new Map([[0, cmd({ fire: true })]]));
        if (k % 10 === 0) seen.push(w.balls.filter((b) => b.state.kind !== 'stock').map((b) => [b.id, b.state, b.pos, b.z, b.vel, b.vz]));
      }
      return hash(seen);
    };
    const shove = (patch?: number): string => {
      const w = scene([setup(0, 'blue', { drivetrain: 'tank', driveRpm: 200, massLb: 42, sandbox: { shot: 'backspin' } }), setup(1, 'red', { massLb: 8, sandbox: { shot: 'backspin' } })], patch);
      const [a, b] = w.robots;
      a.pos = { x: 40, y: 20 };
      a.heading = Math.PI / 2;
      b.pos = { x: 43, y: 45 };
      b.heading = 0;
      const seen: unknown[] = [];
      for (let k = 0; k < 150; k++) {
        biobuzzStep(w, SIM_DT, new Map([[0, cmd({ driveY: 1, leftDrive: 1, rightDrive: 1 })]]));
        if (k % 10 === 0) seen.push(w.robots.map((r) => [r.pos, r.vel, r.heading]));
      }
      return hash(seen);
    };
    const flats = [TURRET, FIXED].map((b) => ({ ...b, sandbox: { shot: 'flat' as const } }));
    const was = [...flats.map((b) => fires(b, 18)), shove(18)];
    check('sandbox: a replay from patch 18 steps exactly as it did, its shots and a heavy robot pushing a light one', J(was) === J(['3b60c104', '184cb34a', '5294b4ed']), J(was));
    const old = scene([setup(0, 'blue', flats[0])], 18).robots[0].spec;
    const now = scene([setup(0, 'blue', flats[0])], undefined).robots[0].spec;
    check('sandbox: ...with the hood it had then, and a match of today has the narrow one and pushes differently', bbHoodTravel(old).lo < 0.4 && Math.abs(bbHoodTravel(now).lo - 45 * DEG) < 1e-9 && shove() !== was[2]);
  }
  {
    // the DECODE release carries the style, and nothing else's does
    const w = createWorld('match', 7, [{ id: 0, alliance: 'blue', spec: coerceSpec({ ...DEFAULT_SPEC, sandbox: { shot: 'topspin' } }, undefined, 'decode'), assists: { ...DEFAULT_ASSISTS }, startIndex: 0 }]);
    const r = w.robots[0];
    check('spin DECODE: the plan and the release agree on the speed', Math.abs(decodeFixedRelease(r).speed - decodeFixedAim(r).speed) < 1e-9 && decodeFixedAim(r).speed <= BB_LAUNCH_SPEED_MAX + 100);
  }
}

const GAMES = ['decode', 'chain', 'biobuzz'] as const;
type Game = (typeof GAMES)[number];
const baseOf = (g: Game): RobotSpec => (g === 'biobuzz' ? BB_DEFAULT_SPEC : DEFAULT_SPEC);
const sandboxed = (g: Game, x: Partial<RobotSpec>): RobotSpec => coerceSpec({ ...baseOf(g), sandbox: { shot: 'backspin' }, ...x }, undefined, g);

/** both ends of every dial a sandbox robot has (`src/sim/sandboxLimits.ts`), and what is NOT opened by it */
function dialChecks(check: Check): void {
  const L = SANDBOX_LIMITS;
  const fly = (x: object): Partial<RobotSpec> => ({ launcher: 'fixed', ...FIXED, flywheel: { mode: 'fixed', rpm: [3000], wheelMm: 96, feedS: 0.3, ...x } });
  type Dial = { name: string; at: (v: number) => Partial<RobotSpec>; read: (s: RobotSpec) => number | undefined; min: number; max: number; games: readonly Game[] };
  const top = (k: keyof typeof L, name: string, at: Dial['at'], read: Dial['read'], games: readonly Game[] = GAMES): Dial => ({ name, at, read, min: L[k].min, max: L[k].max, games });
  const dials: Dial[] = [
    top('driveRpm', 'drive rpm', (driveRpm) => ({ driveRpm }), (s) => s.driveRpm),
    top('driveRpm', 'swerve rpm', (driveRpm) => ({ drivetrain: 'swerve', driveRpm }), (s) => s.driveRpm),
    top('driveRpm', 'traction rpm', (tankRpm) => ({ drivetrain: 'butterfly', tankRpm }), (s) => s.tankRpm),
    top('wheelMm', 'drive wheel', (wheelMm) => ({ sandbox: { shot: 'backspin', wheelMm } }), (s) => s.sandbox?.wheelMm),
    top('massLb', 'mass', (massLb) => ({ massLb }), (s) => s.massLb),
    { name: 'smallest chassis', at: (v) => ({ length: v, width: v }), read: (s) => Math.max(s.length, s.width), min: L.size.min, max: L.size.min, games: GAMES },
    top('heightIn', 'height', (heightIn) => ({ heightIn }), (s) => s.heightIn, ['biobuzz']),
    top('flyRpm', 'flywheel rpm', (v) => fly({ rpm: [v] }), (s) => s.flywheel?.rpm[0], ['decode', 'biobuzz']),
    top('flyWheelMm', 'flywheel size', (wheelMm) => fly({ wheelMm }), (s) => s.flywheel?.wheelMm, ['decode', 'biobuzz']),
    top('feedS', 'feed', (feedS) => fly({ feedS }), (s) => s.flywheel?.feedS, ['decode', 'biobuzz']),
    top('hood', 'hood', (v) => ({ sandbox: { shot: 'flat', hood: { min: v, max: v } } }), (s) => s.sandbox?.hood?.min),
    top('clearance', 'ground clearance', (groundClearance) => ({ groundClearance }), (s) => s.groundClearance, ['chain']),
    top('catapultRange', 'catapult range', (catapultRange) => ({ catalystType: 'launcher', catapultRange }), (s) => s.catapultRange, ['chain']),
    top('catapultYaw', 'catapult yaw', (catapultYaw) => ({ catalystType: 'launcher', catapultYaw }), (s) => s.catapultYaw, ['chain']),
    ...(Object.keys(SANDBOX_TUNE) as (keyof typeof SANDBOX_TUNE)[]).map((k): Dial => ({ name: k, at: (v) => ({ sandbox: { shot: 'backspin', tune: { [k]: v } } }), read: (s) => s.sandbox?.tune?.[k], min: SANDBOX_TUNE[k].min, max: SANDBOX_TUNE[k].max, games: GAMES })),
  ];

  // ---- the coercer ---------------------------------------------------------------------------------
  const refused: string[] = [];
  const drifts: string[] = [];
  for (const d of dials) for (const g of d.games) for (const v of [d.min, d.max, 1e9, -1e9]) {
    const c = sandboxed(g, d.at(v));
    if (d.read(c) !== Math.min(Math.max(v, d.min), d.max) && !(d.name === 'smallest chassis' && v > 0 && v !== d.min)) refused.push(`${g} ${d.name} ${v} -> ${d.read(c)}`);
    if (J(coerceSpec(c, undefined, g)) !== J(c)) drifts.push(`${g} ${d.name} ${v}`);
  }
  check('dials: a sandbox robot takes both ends of every one in every game that has it, and a number past an end is that end', refused.length === 0, refused.slice(0, 6).join(', '));
  check('dials: ...and coercing any of those robots again changes nothing', drifts.length === 0, drifts.slice(0, 6).join(', '));
  const junk = GAMES.flatMap((g) => dials.filter((d) => d.games.includes(g)).flatMap((d) => [NaN, Infinity, '900', null, {}].map((v) => J(coerceSpec(JSON.parse(J({ ...baseOf(g), sandbox: { shot: 'flat' }, ...d.at(v as number) })), undefined, g)))));
  const dirty = junk.filter((x) => /:null|NaN|"900"/.test(x.replace(/"lift":null/g, '')));
  check('dials: junk in one leaves a robot with no null, NaN or string number in it', dirty.length === 0, dirty[0]);
  // A STANDARD ROBOT SENDING THE SAME NUMBERS is still held to its own ranges, and so is an import's tuning
  const leaks: string[] = [];
  for (const d of dials) for (const g of d.games) for (const v of [d.min, d.max]) {
    const c = coerceSpec({ ...baseOf(g), ...d.at(v), sandbox: undefined }, undefined, g);
    const std = c.driveRpm >= 200 && c.driveRpm <= 600 && (c.tankRpm ?? 300) >= 200 && (c.tankRpm ?? 300) <= 560 && c.massLb > 8 && c.massLb <= 42 && c.length >= 10 && c.width >= 10 &&
      (c.heightIn ?? 16) >= 14 && (c.groundClearance ?? 1) >= 0.3 && (c.groundClearance ?? 1) <= 1.5 && (c.catapultRange ?? 100) >= 50 && (c.catapultRange ?? 100) <= 170 &&
      (!c.flywheel || (c.flywheel.rpm[0] >= 500 && c.flywheel.rpm[0] <= 6000 && c.flywheel.wheelMm >= 48 && c.flywheel.wheelMm <= 140 && c.flywheel.feedS >= 0.05 && c.flywheel.feedS <= 1)) && c.sandbox === undefined;
    if (!std) leaks.push(`${g} ${d.name} ${v}`);
  }
  check('dials: a standard robot that sends the same numbers is clamped to its own ranges', leaks.length === 0, leaks.join(', '));

  // ---- both physics steps, both ends ----------------------------------------------------------------
  const finite = (v: unknown): boolean => (typeof v === 'number' ? Number.isFinite(v) : v === null || typeof v !== 'object' ? true : Object.values(v).every(finite));
  const wrong: string[] = [];
  const drive = (g: Game, spec: RobotSpec, physics: '2d' | '3d', other?: RobotSpec): World => {
    const two = [spec, other ?? coerceSpec(baseOf(g), undefined, g)].map((x, i) => ({ id: i, alliance: i ? ('red' as const) : ('blue' as const), spec: x, assists: { ...DEFAULT_ASSISTS, fieldCentric: false }, startIndex: 0 }));
    const w = g === 'decode' ? createWorld('match', 4, two) : g === 'chain' ? CHAIN_SIM.createWorld('match', 4, two) : createBiobuzzWorld('match', 4, two, undefined, physics);
    w.match.phase = 'teleop';
    w.match.phaseTimeLeft = 100;
    return w;
  };
  const tick = (g: Game, w: World, c: Map<number, ReturnType<typeof cmd>>): void => (g === 'decode' ? step(w, SIM_DT, c) : g === 'chain' ? CHAIN_SIM.step(w, SIM_DT, c) : biobuzzStep(w, SIM_DT, c));
  for (const d of dials) for (const g of d.games) for (const v of d.min === d.max ? [d.min] : [d.min, d.max]) for (const physics of g === 'biobuzz' ? (['2d', '3d'] as const) : (['2d'] as const)) {
    const w = drive(g, sandboxed(g, d.at(v)), physics);
    const { halfX, halfY } = simModuleFor(g).bounds;
    let out = -Infinity;
    for (let k = 0; k < 90; k++) {
      const s = k < 30 ? 1 : k < 60 ? -1 : 1;
      tick(g, w, new Map([[0, cmd({ driveY: s, driveX: k % 40 < 20 ? 1 : -1, leftDrive: s, rightDrive: s, rotate: k > 60 ? 1 : 0, intake: true, fire: true, bbPass: k > 45 })]]));
      for (const r of w.robots) out = Math.max(out, Math.abs(r.pos.x) - halfX, Math.abs(r.pos.y) - halfY);
    }
    // the CENTRE inside the walls by the best part of half a chassis: nothing tunnelled, nothing thrown out
    if (!finite(w.robots) || !finite(w.balls) || out > -2) wrong.push(`${g} ${physics} ${d.name} ${v} out ${out.toFixed(1)}`);
  }
  check('dials: driven at the walls, spun and fired at both ends of every one, a robot stays finite and on the field, every game and both BIOBUZZ steps', wrong.length === 0, wrong.slice(0, 6).join(', '));

  // ---- the lightest robot against the heaviest -------------------------------------------------------
  {
    const pins: string[] = [];
    for (const g of GAMES) for (const physics of g === 'biobuzz' ? (['2d', '3d'] as const) : (['2d'] as const)) {
      const w = drive(g, sandboxed(g, { massLb: L.massLb.max, drivetrain: 'tank', driveRpm: 300 }), physics, sandboxed(g, { massLb: L.massLb.min }));
      const wall = simModuleFor(g).bounds.halfY;
      const [a, b] = w.robots;
      w.balls = w.balls.filter((x) => x.state.kind === 'held');
      a.pos = { x: 40, y: wall - 40 };
      b.pos = { x: 40, y: wall - 14 };
      a.heading = b.heading = Math.PI / 2;
      for (let k = 0; k < 180; k++) tick(g, w, new Map([[0, cmd({ driveY: 1, leftDrive: 1, rightDrive: 1 })]]));
      // nose to tail along y: how far one chassis is inside the other, and that it never came out the far side
      const gap = b.pos.y - a.pos.y - (a.spec.length + b.spec.length) / 2;
      if (gap < -0.5 || b.pos.y > wall - b.spec.length / 2 + 1) pins.push(`${g} ${physics} gap ${gap.toFixed(2)} y ${b.pos.y.toFixed(1)}`);
    }
    check('dials: 150 lb leaning on 5 lb against the wall holds it there, in no game and neither step driving through it', pins.length === 0, pins.join(', '));
    const m = [L.massLb.min, L.massLb.max].map((massLb) => shoveMass(sandboxed('decode', { massLb, drivetrain: 'tank', driveRpm: 200 })));
    check('dials: ...because its shove is bounded, and a standard robot’s is not touched', m[0] >= SANDBOX_SHOVE.min && m[1] === SANDBOX_SHOVE.max && shoveMass(coerceSpec({ ...DEFAULT_SPEC, drivetrain: 'tank', driveRpm: 200, massLb: 42 }, undefined, 'decode')) > 60, J(m));
  }

  // ---- what the numbers do ----------------------------------------------------------------------------
  {
    const p = (x: Partial<RobotSpec>) => driveParams(sandboxed('decode', x));
    const ref = p({ driveRpm: 400 });
    const big = p({ driveRpm: 400, sandbox: { shot: 'backspin', wheelMm: 208 } });
    check('drive wheel: twice the wheel is twice the speed and half the pull, as twice the rpm is', Math.abs(big.maxSpeed / ref.maxSpeed - 2) < 1e-9 && Math.abs(big.accel / ref.accel - 0.5) < 1e-9 && J(p({ driveRpm: 800 })) === J(big), J({ ref, big }));
    check('drive wheel: a geared-up robot’s speed stops at the measured cap', p({ driveRpm: 2000, sandbox: { shot: 'backspin', wheelMm: 250 } }).maxSpeed === SANDBOX_TUNE.topSpeed.max);
  }

  // ---- the counter-roller's own hood -------------------------------------------------------------------
  {
    const deg = (s: RobotSpec): number[] => [bbHoodTravel(s).lo, bbHoodTravel(s).hi].map((x) => Math.round(x / DEG));
    const flat = bbCoerce({ ...TURRET, sandbox: { shot: 'flat' } });
    const own = bbCoerce({ ...TURRET, sandbox: { shot: 'flat', hood: { min: 20, max: 80 } } });
    const back = bbCoerce({ ...TURRET, sandbox: { shot: 'backspin' } });
    check('no spin: its hood moves 45 to 70 degrees until the player says, and no other launcher’s does', J(deg(flat)) === J([SANDBOX_FLAT_HOOD.min, SANDBOX_FLAT_HOOD.max]) && J(deg(own)) === J([20, 80]) && J(deg(back)) !== J(deg(flat)) && flat.sandbox?.hood === undefined, J([deg(flat), deg(own), deg(back)]));
    const runs = [36, 48, 60, 72].flatMap((d) => [shoot('2d', { ...TURRET, sandbox: { shot: 'flat' } }, d), shoot('3d', { ...TURRET, sandbox: { shot: 'flat' } }, d), shoot('2d', { ...FIXED, sandbox: { shot: 'flat' } }, d), shoot('3d', { ...FIXED, sandbox: { shot: 'flat' } }, d)]);
    check('no spin: ...and from 36 to 72 in every shot still goes in, off a turret and off the chassis, 2D and 3D', runs.every((r) => r.fired >= 3 && r.scored === r.fired), J(runs));
    const dec = [24, 60, 100].flatMap((d) => [decodeShoot({ sandbox: { shot: 'flat' } }, d), decodeShoot({ launcher: 'fixed', sandbox: { shot: 'flat' } }, d)]);
    check('no spin: ...as it does in DECODE from 24 to 100 in', dec.every((r) => r.fired >= 3 && r.scored === r.fired), J(dec));
  }

  // ---- the slider under a typed number ------------------------------------------------------------------
  {
    const bad: string[] = [];
    for (const r of [...Object.values(L), ...Object.values(SANDBOX_TUNE)]) {
      if (!isRatio(r)) continue;
      let last = -Infinity;
      for (let p = 0; p <= RATIO_STEPS; p += 5) {
        const v = fromPosition(p, r);
        if (v < last || v < r.min || v > r.max || (v > r.min && v < r.max && Math.abs(v - r.min * (r.max / r.min) ** (p / RATIO_STEPS)) > Math.max(r.step, v / 20))) bad.push(`${J(r)} at ${p}: ${v}`);
        last = v;
      }
      if (fromPosition(0, r) !== r.min || fromPosition(RATIO_STEPS, r) !== r.max) bad.push(`${J(r)} ends`);
      // the arrow keys reach every number: up from the bottom ends at the top, and down again at the bottom
      let v = r.min as number;
      let n = 0;
      while (v < r.max && n++ < 2000) v = nudge(v, 1, r);
      const up = v;
      while (v > r.min && n++ < 4000) v = nudge(v, -1, r);
      if (up !== r.max || v !== r.min) bad.push(`${J(r)} keys ${up} ${v}`);
    }
    check('dial slider: it only rises, ends on the range’s own ends, and the arrow keys travel all of it both ways', bad.length === 0, bad.slice(0, 4).join(', '));
    check('dial slider: it moves in round numbers', nudge(435, 1, L.driveRpm) === 440 && nudge(1234, 1, L.driveRpm) === 1250 && nudge(100, -1, L.driveRpm) === 99 && isRatio(L.driveRpm) && !isRatio(L.size));
  }
}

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
import { clampTurretYaw, coerceSandbox, SANDBOX_MASS, SANDBOX_SHOT_PHYSICS, SANDBOX_SHOTS, slewLimitedTurret, solveSpun, spinStep, turretStopTurn } from '../../src/sim/sandbox';
import { CHAIN_SIM } from '../../src/games/chain/sim';
import { accelSide } from '../../src/games/chain/state';
import { createBiobuzzWorld } from '../../src/games/biobuzz/spawn';
import { biobuzzStep } from '../../src/games/biobuzz/step';
import { hiveCellTarget } from '../../src/games/biobuzz/elements';
import { bbFixedBand } from '../../src/games/biobuzz/play';
import { bbFixedTilts, bbSolveHood, bbTurretSolution } from '../../src/games/biobuzz/robot';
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
      wild.shot === 'backspin' && wild.hood!.min === 85 && wild.hood!.max === 85 && wild.turret!.left + wild.turret!.right <= 350 && Math.abs(wild.turret!.face) <= 180 && !('extra' in wild) && J(coerceSandbox(wild)) === J(wild),
      J(wild),
    );
    const sb = { shot: 'topspin', hood: { min: 30, max: 60 } } as RobotSpec['sandbox'];
    for (const game of ['decode', 'chain', 'biobuzz'] as const) {
      const a = coerceSpec({ ...DEFAULT_SPEC, sandbox: sb, massLb: 9 }, undefined, game);
      const b = coerceSpec({ ...DEFAULT_SPEC, massLb: 9 }, a, game);
      check(`sandbox ${game}: the settings and a scale's weight survive the coercer, and a standard robot never inherits them`, J(a.sandbox) === J(sb) && a.massLb === 9 && b.sandbox === undefined && b.massLb > 9, J([a.sandbox, a.massLb, b.massLb]));
      check(`sandbox ${game}: coercing one twice changes nothing`, J(coerceSpec(a, undefined, game)) === J(a));
    }
    check('sandbox: 42 lb is the most a robot weighs', bbCoerce({ sandbox: { shot: 'flat' }, massLb: 90 }).massLb === SANDBOX_MASS.max);
    const fly = { mode: 'fixed' as const, rpm: [3000], wheelMm: 96, feedS: 0.3 };
    const kept = standardizeSpec(bbCoerce({ ...FIXED, flywheel: fly, sandbox: { shot: 'backspin' } }), 'biobuzz');
    check('sandbox: it keeps the setpoint wheel a standard robot loses', kept.flywheel?.rpm[0] === 3000);
    const ramp = standardizeSpec(bbCoerce({ ...TURRET, intakeMount: 'frontback', sandbox: { shot: 'backspin' }, bbMech: { ...TURRET.bbMech!, intake: { kind: 'ramp', feed: 'mixed' } } }), 'biobuzz');
    check('sandbox: it has one FLOWER ramp, like every other robot', bbRampEdgeOf(ramp) === 'front');
  }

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
    // the DECODE release carries the style, and nothing else's does
    const w = createWorld('match', 7, [{ id: 0, alliance: 'blue', spec: coerceSpec({ ...DEFAULT_SPEC, sandbox: { shot: 'topspin' } }, undefined, 'decode'), assists: { ...DEFAULT_ASSISTS }, startIndex: 0 }]);
    const r = w.robots[0];
    check('spin DECODE: the plan and the release agree on the speed', Math.abs(decodeFixedRelease(r).speed - decodeFixedAim(r).speed) < 1e-9 && decodeFixedAim(r).speed <= BB_LAUNCH_SPEED_MAX + 100);
  }
}

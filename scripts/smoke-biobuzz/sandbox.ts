import type { RobotSpec, SandboxShot, World } from '../../src/types';
import { GRAVITY, SIM_DT } from '../../src/config';
import { dcos, dsin, wrapAngle } from '../../src/math';
import { coerceSpec, DEFAULT_ASSISTS, DEFAULT_SPEC } from '../../src/sim/spawn';
import { createWorld } from '../../src/sim/spawn';
import { step } from '../../src/sim/world';
import { driveParams } from '../../src/sim/drivetrain';
import { decodeFixedAim, decodeFixedRelease } from '../../src/sim/fixedShot';
import { goalCenter } from '../../src/sim/field';
import { standardizeSpec } from '../../src/sim/standard';
import { clampTurretYaw, coerceSandbox, SANDBOX_MASS, SANDBOX_SHOT_PHYSICS, SANDBOX_SHOTS, slewLimitedTurret, solveSpun, spinStep } from '../../src/sim/sandbox';
import { createBiobuzzWorld } from '../../src/games/biobuzz/spawn';
import { biobuzzStep } from '../../src/games/biobuzz/step';
import { hiveCellTarget } from '../../src/games/biobuzz/elements';
import { bbFixedBand } from '../../src/games/biobuzz/play';
import { bbFixedTilts, bbSolveHood } from '../../src/games/biobuzz/robot';
import { bbRampEdgeOf } from '../../src/games/biobuzz/mechs';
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
  let scored = 0;
  const cmds = new Map([[0, cmd({ fire: true })]]);
  for (let k = 0; k < (opts.ticks ?? 200); k++) {
    const flying = new Set(w.balls.filter((b) => b.state.kind === 'flight').map((b) => b.id));
    biobuzzStep(w, SIM_DT, cmds);
    for (const b of w.balls) if (flying.has(b.id) && b.state.kind === 'element' && (b.state as { el: string }).el === 'hive:blue') scored++;
  }
  return { fired: start - r.hopper.length, scored, turret: wrapAngle(r.turretHeading - r.heading) / DEG };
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
    for (const spin of [0.19, -0.19, 0.05, -0.03]) {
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
    const fly = { mode: 'fixed' as const, rpm: [1600], wheelMm: 96, feedS: 0.3 };
    const tilt = bbCoerce({ ...FIXED, flywheel: fly, sandbox: { shot: 'flat', hood: { min: 40, max: 85 } } });
    const stuck = bbCoerce({ ...FIXED, flywheel: fly, sandbox: { shot: 'flat', hood: { min: 68, max: 68 } } });
    const a = bbFixedBand(tilt);
    const b = bbFixedBand(stuck);
    const span = (x: readonly [number, number] | null): number => (x ? x[1] - x[0] : -1);
    check('hood: one wheel speed under a tilting hood scores from a band at least 10 in deeper than under a fixed one', bbFixedTilts(tilt) && !bbFixedTilts(stuck) && span(a) > span(b) + 10, J({ tilt: a, stuck: b }));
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
    check('turret: a cell inside its travel is scored on, and one outside it is not shot at', inside.scored >= 3 && out.fired === 0 && Math.abs(out.turret + 45) < 0.5, J({ inside, out }));
    const rear = shoot('3d', { ...TURRET, sandbox: { shot: 'backspin', turret: { face: 180, left: 60, right: 60 } } }, 44, { heading: Math.PI / 2 });
    check('turret: one that faces the back scores behind the robot, 3D', rear.scored >= 3, J(rear));
    const g = goalCenter('blue');
    const away = Math.atan2(-g.y, -g.x);
    const dec = decodeShoot({ sandbox: { shot: 'backspin', turret: { face: 0, left: 90, right: 90 } } }, 80, away);
    const decOk = decodeShoot({ sandbox: { shot: 'backspin', turret: { face: 0, left: 90, right: 90 } } }, 80, wrapAngle(away + Math.PI - 1.2));
    check('turret DECODE: the same: held at its stop with the goal behind it, on the goal inside its travel', dec.fired === 0 && decOk.scored >= 3, J({ dec, decOk }));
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
    // the DECODE release carries the style, and nothing else's does
    const w = createWorld('match', 7, [{ id: 0, alliance: 'blue', spec: coerceSpec({ ...DEFAULT_SPEC, sandbox: { shot: 'topspin' } }, undefined, 'decode'), assists: { ...DEFAULT_ASSISTS }, startIndex: 0 }]);
    const r = w.robots[0];
    check('spin DECODE: the plan and the release agree on the speed', Math.abs(decodeFixedRelease(r).speed - decodeFixedAim(r).speed) < 1e-9 && decodeFixedAim(r).speed <= BB_LAUNCH_SPEED_MAX + 100);
  }
}

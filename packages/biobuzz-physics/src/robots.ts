/** ROBOTS, in and out. The coercion they all go through is in `spec.ts`. */
import { loadRobot } from '@horizon36596/zenith-core';
import * as C from '../../../src/config';
import { biobuzzZenithRobot } from '../../../src/games/biobuzz/auto';
import { BB_HOOD_DEFAULT_DEG } from '../../../src/games/biobuzz/config';
import { BB_INTAKE_KINDS, bbLauncherOf } from '../../../src/games/biobuzz/mechs';
import { BB_PRESET_LIST } from '../../../src/games/biobuzz/presets';
import { BB_DEFAULT_SPEC } from '../../../src/games/biobuzz/robotConfig';
import type { RobotSpec } from '../../../src/types';
import { failure, jsonObject, ok, Refusal } from './result';
import { robotOf, specOf } from './spec';
import type { Result, Robot } from './types';

const ZENITH_ROBOT_MAX = 512 * 1024;
const slug = (name: string): string => name.toLowerCase().replace(/[^a-z0-9]+/g, '-');

/** DSIM's preset BIOBUZZ robots, in the order DSIM lists them; `id` is for `standardRobot` */
export function standardRobots(): { id: string; name: string }[] {
  return BB_PRESET_LIST.map((s) => ({ id: slug(s.name), name: s.name }));
}

export function standardRobot(id: string, options: { intake?: 'sweeper' | 'siderollers' | 'ramp' } = {}): Result<Robot> {
  try {
    const p = BB_PRESET_LIST.find((s) => slug(s.name) === id);
    if (!p) throw new Refusal('bad-input', `There is no standard robot "${String(id).slice(0, 40)}".`);
    const intake = options?.intake;
    if (intake === undefined) return ok(robotOf(p, 'standard'));
    if (!BB_INTAKE_KINDS.includes(intake)) throw new Refusal('bad-input', 'The intake is sweeper, siderollers or ramp.');
    return ok(robotOf({ ...p, bbMech: { launcher: bbLauncherOf(p, BB_HOOD_DEFAULT_DEG), lift: p.bbMech?.lift ?? null, intake: { ...p.bbMech?.intake, kind: intake } } }, 'standard'));
  } catch (e) {
    return failure(e);
  }
}

/** a bare DSIM robot spec, such as the one `zenith:sim --spec` reads */
export function robotFromSpec(spec: unknown): Result<Robot> {
  try {
    return ok(robotOf(spec, 'spec'));
  } catch (e) {
    return failure(e);
  }
}

/**
 * The Zenith `robot.json` for a DSIM robot: footprint, mouths, speeds and the commands DSIM runs.
 * It is the file DSIM plans with, so an editor holding it shows the same plan and findings.
 */
export function toZenithRobot(robot: Robot | Record<string, unknown>): Result<object> {
  try {
    return ok(biobuzzZenithRobot(specOf(robot)) as object);
  } catch (e) {
    return failure(e);
  }
}

/**
 * A DSIM robot LIKE a Zenith `robot.json`. The file says how big and how fast a robot is and where
 * it takes elements in; it says nothing about the launcher, the mass or the drivetrain, so those are
 * DSIM's defaults and `notes` lists every one. A robot that matters should come in as its share file.
 * `shotIntervalS` is the time between two launches, for a host that knows how long launching takes.
 */
export function robotFromZenith(robotJson: unknown, options: { shotIntervalS?: number } = {}): Result<Robot> {
  try {
    const raw = jsonObject(robotJson, 'robot file', ZENITH_ROBOT_MAX);
    let z: ReturnType<typeof loadRobot>;
    try {
      z = loadRobot(raw);
    } catch {
      throw new Refusal('robot', 'This is not a Zenith robot file.');
    }
    const notes: string[] = [];
    const k = z.kinematics;
    const v = k.maxForwardVelInPerS.value;
    const canStrafe = k.maxStrafeVelInPerS.value > 0.05 * v;
    if (!canStrafe) notes.push('Drivetrain: tank, because the file’s sideways speed is about zero.');
    else notes.push('Drivetrain: mecanum. The file does not say which it is.');
    const drivetrain: RobotSpec['drivetrain'] = canStrafe ? 'mecanum' : 'tank';
    const mouths = z.mouths ?? [];
    const sides = new Set(mouths.map((m) => m.side));
    const flank = sides.has('LEFT') || sides.has('RIGHT');
    const mount = flank ? 'side' : sides.has('FRONT') && sides.has('BACK') ? 'frontback' : sides.has('BACK') ? 'back' : 'front';
    if (mouths.length === 0) notes.push('Intake: front. The file lists no mouth.');
    else if (flank) notes.push('Intake: both sides. DSIM has no one-sided intake.');
    // our own file says how long the swing takes, and 0 on a robot with no ramp
    const cmd = z.commands.find((c) => c.name === 'setRamp');
    const ramp = !!cmd && (cmd.requires ?? []).includes('ramp') && cmd.estimateS !== '0' && cmd.estimateS !== undefined;
    const reach = C.INTAKE_PRESETS[BB_DEFAULT_SPEC.intake].reach;
    const box = z.footprint.startIn;
    const ends = mount === 'frontback' ? 2 : mount === 'side' ? 0 : 1;
    const want = { length: box.lengthIn - ends * reach, width: box.widthIn - (mount === 'side' ? 2 * reach : 0) };
    const preset = C.DRIVETRAIN_PRESETS[drivetrain];
    const rpm = v / (C.SPEED_PER_RPM * preset.speedMult);
    const base: Record<string, unknown> = {
      ...BB_DEFAULT_SPEC,
      name: z.name.slice(0, 24),
      drivetrain,
      driveRpm: rpm,
      length: want.length,
      width: want.width,
      intakeMount: mount,
      ballStorage: z.capacity?.max ?? BB_DEFAULT_SPEC.ballStorage,
      bbMech: { launcher: bbLauncherOf(BB_DEFAULT_SPEC, BB_HOOD_DEFAULT_DEG), lift: null, intake: { kind: ramp ? 'ramp' : 'sweeper' } },
    };
    // A SANDBOX ROBOT, so it can be as slow off the line as the file says: a standard one stops at a 42-lb
    // cap, three times quicker than a measured FTC drivetrain, and every short leg beat its plan by half
    const accel = k.accelInPerS2.value;
    const turn = k.maxAngularVelRadPerS.value;
    const every = options?.shotIntervalS;
    base.sandbox = {
      shot: 'backspin',
      tune: { topSpeed: v, ...(accel > 0 ? { accel } : {}), ...(turn > 0 ? { turnRate: (turn * 180) / Math.PI } : {}), ...(typeof every === 'number' && every > 0 ? { shotInterval: every } : {}) },
    };
    notes.push(`Mass: ${Math.round(specOf(base).massLb)} lb, DSIM’s default. The file does not give one.`);
    const robot = robotOf(base, 'zenith', notes);
    const s = robot.summary;
    notes.push(`Launcher: ${s.launcher}, DSIM’s default. The file does not describe one.`);
    const got = { length: s.extents.front + s.extents.rear, width: s.extents.left + s.extents.right };
    if (Math.abs(got.length - box.lengthIn) > 0.26 || Math.abs(got.width - box.widthIn) > 0.26) {
      notes.push(`Size: ${got.length.toFixed(1)} × ${got.width.toFixed(1)} in, the nearest DSIM builds to ${box.lengthIn.toFixed(1)} × ${box.widthIn.toFixed(1)}.`);
    }
    if (accel > 0 && Math.abs(s.accelInPerS2 - accel) > 1) notes.push(`Acceleration: ${s.accelInPerS2.toFixed(0)} in/s², the nearest DSIM comes to ${accel.toFixed(0)}.`);
    if (Math.abs(s.topSpeedInPerS - v) > 0.5) notes.push(`Top speed: ${s.topSpeedInPerS.toFixed(0)} in/s, the nearest DSIM drives to ${v.toFixed(0)}.`);
    if (z.capacity && s.hopperCapacity !== z.capacity.max) notes.push(`Hopper: ${s.hopperCapacity}. The file says ${z.capacity.max}.`);
    if (Math.abs(z.footprint.centreOfRotationIn.yIn) > 0.1) notes.push('Turning point: on the centreline. The file puts it off to one side.');
    return ok(robot);
  } catch (e) {
    return failure(e);
  }
}

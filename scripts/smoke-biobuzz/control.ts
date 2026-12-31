import { stampReplayRules } from '../../src/sim/replay';
import type { Alliance, Artifact, ArtifactColor, RobotCommand, RobotSpec, World } from '../../src/types';
import { POSSESSION_CONFIRM, POSSESSION_SHOVE_DIST, POSSESSION_SHOVE_S, POSSESSION_TAKE_S, POSSESSION_WALL_S, SIM_DT } from '../../src/config';
import { createBiobuzzWorld } from '../../src/games/biobuzz/spawn';
import { biobuzzStep } from '../../src/games/biobuzz/step';
import { BB_NECTAR_R, BB_POLLEN_R } from '../../src/games/biobuzz/config';
import { type BbIntakeSpec } from '../../src/games/biobuzz/mechs';
import { bbMouths } from '../../src/games/biobuzz/robot';
import { BB_CONTROL_REARM_S, BB_MOMENTARY_S, BB_PLOW_S, BB_PLOW_SPEED, updateBiobuzzPenalties } from '../../src/games/biobuzz/penalties';
import { footprintExtents } from '../../src/sim/field';
import { overLine } from '../../src/penaltyFeed';
import { intakeDown, type Check, cmd, setup } from './harness';

/** the patch that made a brief push of an opponent's NECTAR bulldozing (`bbPlow`) */
const BB_PLOW_PATCH = 25;
/** the patch that gave a driver time to let an extra element go (`overGrace`), and that carries fouls over the break */
const OVER_PATCH = 30;

/**
 * G407 AND G408 AS MANUAL TU07 AND THE Q&A HAVE THEM (`SIM_PATCH` 13, 2026-11-01).
 *
 * The owner's brief: INCIDENTAL contact is not called, STRATEGIC control is. So every check below
 * is one of two kinds — an incidental shape that must bill NOTHING beyond what it billed before
 * (a drive-past, a poke, parking against a pile, a deflection, a sorter's immediate eject), and a
 * strategic one that must draw the card (herding the opponent's NECTAR into your own GARDEN,
 * holding it past MOMENTARY, a third momentary five). Every scene is the real pipeline, stepped,
 * and the ones that turn on the herd test run on BOTH pipelines: a placed fixture cannot fail for
 * a rule that never reaches a robot which had to drive (`g407DrivenChecks`' lesson).
 *
 * The robot is BLUE throughout, so the opponent's NECTAR is RED.
 */

const mech = (launcher: string, intake: BbIntakeSpec): Partial<RobotSpec> =>
  ({
    intakeMount: 'front',
    bbMech: { launcher: { kind: launcher, mount: launcher === 'dumper' || launcher === 'fixed' ? 'back' : 'center', hoodDeg: 75 }, lift: null, intake },
  }) as unknown as Partial<RobotSpec>;

/** a mixed-feed dumper with no sorter: takes either alliance's NECTAR and keeps it */
const MIXED = mech('dumper', { kind: 'sweeper' });

type Physics = '2d' | '3d';

/**
 * An empty TELEOP field with the robots given, every staged element and human-player box cleared,
 * so every element in a count is one the scene put there.
 */
function field(physics: Physics, robots: { id: number; alliance: Alliance; spec?: Partial<RobotSpec> }[], patch?: number): World {
  const w = createBiobuzzWorld(
    'match',
    11,
    robots.map((r, i) => setup(r.id, r.alliance, r.spec ?? {}, i)),
    undefined,
    physics,
  );
  if (physics === '2d') intakeDown(w);
  w.match.phase = 'teleop';
  w.match.phaseTimeLeft = 110;
  if (patch !== undefined) stampReplayRules(w, [], patch);
  w.balls.length = 0;
  for (const a of ['red', 'blue'] as const) w.humanPlayers[a].box = [];
  const bb = w.biobuzz;
  if (bb) {
    bb.flowers.forEach((f) => {
      f.stack = [];
    });
    bb.hives.red.contents = [];
    bb.hives.blue.contents = [];
  }
  for (const r of w.robots) {
    r.hopper = [];
    r.autoIntake = false;
    r.autoFire = false;
    r.vel = { x: 0, y: 0 };
    r.angVel = 0;
  }
  return w;
}

let nextId = 9000;
/** an element on the tiles. `z` is the CENTRE in 2D and the BOTTOM in 3D. */
function put(w: World, physics: Physics, color: ArtifactColor, x: number, y: number, vx = 0, vy = 0): Artifact {
  const r = color === 'yellow' ? BB_POLLEN_R : BB_NECTAR_R;
  const b: Artifact = { id: nextId++, color, r, state: { kind: 'ground' }, pos: { x, y }, vel: { x: vx, y: vy }, z: physics === '3d' ? 0 : r, vz: 0 };
  w.balls.push(b);
  if (w.biobuzz) w.biobuzz.nextBallId = Math.max(w.biobuzz.nextBallId, b.id + 1);
  return b;
}

function pose(w: World, id: number, x: number, y: number, headingDeg: number): void {
  const r = w.robots.find((q) => q.id === id)!;
  r.pos = { x, y };
  r.heading = (headingDeg * Math.PI) / 180;
  r.vel = { x: 0, y: 0 };
  r.angVel = 0;
}

function drive(w: World, cmds: Record<number, RobotCommand>, s: number): void {
  const m = new Map(Object.entries(cmds).map(([k, v]) => [Number(k), v] as const));
  for (let i = 0; i < Math.round(s / SIM_DT); i++) biobuzzStep(w, SIM_DT, m);
}

const lines = (w: World, rule: string): string[] => w.events.filter((e) => e.includes(rule));
const warns = (w: World, rule: string): number => lines(w, rule).filter((e) => e.startsWith('WARNING')).length;
const cards = (w: World, rule: string): number => lines(w, rule).filter((e) => e.startsWith('YELLOW') || e.startsWith('RED')).length;
const majors = (w: World, rule: string): number => lines(w, rule).filter((e) => e.startsWith('MAJOR')).length;
const g408n = (w: World): number => w.biobuzz?.g408?.[0] ?? 0;

export function controlChecks(check: Check): void {
  // ═══ G408 — INCIDENTAL: none of these CONTROL the NECTAR, so none bills ═══════════════════════
  for (const physics of ['2d', '3d'] as const) {
    {
      // DRIVE-PAST: a flank clips a red NECTAR in transit (orange box D, "bulldozing")
      const w = field(physics, [{ id: 0, alliance: 'blue' }]);
      pose(w, 0, -50, 40, 0);
      const e = footprintExtents(w.robots[0].spec);
      put(w, physics, 'red', -30, 40 + e.half + BB_NECTAR_R - 0.5);
      drive(w, { 0: cmd({ driveY: 1 }) }, 1.5);
      check(`G408 incidental (${physics}): a DRIVE-PAST that clips the opponent's NECTAR draws nothing`, warns(w, 'G408') === 0 && cards(w, 'G408') === 0, lines(w, 'G408').join(' | '));
    }
    {
      // POKE: nose into it and straight back out, inside the confirm window
      const w = field(physics, [{ id: 0, alliance: 'blue' }]);
      pose(w, 0, -50, 40, 0);
      const e = footprintExtents(w.robots[0].spec);
      put(w, physics, 'red', -50 + e.front + BB_NECTAR_R + 0.5, 40);
      drive(w, { 0: cmd({ driveY: 0.6 }) }, 0.25);
      drive(w, { 0: cmd({ driveY: -0.6 }) }, 0.6);
      check(`G408 incidental (${physics}): a POKE that touches and backs off draws nothing`, warns(w, 'G408') === 0, lines(w, 'G408').join(' | '));
    }
    {
      // PARK: a parked robot with a red NECTAR resting against its bumper, six seconds
      const w = field(physics, [{ id: 0, alliance: 'blue' }]);
      pose(w, 0, -50, 40, 0);
      const e = footprintExtents(w.robots[0].spec);
      put(w, physics, 'red', -50 + e.front + BB_NECTAR_R + 0.1, 40);
      put(w, physics, 'red', -50 + e.front + BB_NECTAR_R + 0.1, 40 + 2 * BB_NECTAR_R + 0.2);
      drive(w, { 0: cmd({}) }, 6);
      check(`G408 incidental (${physics}): PARKED against the opponent's NECTAR for 6 s draws nothing`, warns(w, 'G408') === 0, lines(w, 'G408').join(' | '));
    }
    {
      // DEFLECTION: a red NECTAR rolling into a parked robot bounces off it (orange box E)
      const w = field(physics, [{ id: 0, alliance: 'blue' }]);
      pose(w, 0, -50, 40, 0);
      const b = put(w, physics, 'red', -20, 40, -60, 0);
      const front = -50 + footprintExtents(w.robots[0].spec).front;
      let closest = Infinity;
      for (let i = 0; i < 120; i++) {
        drive(w, { 0: cmd({}) }, SIM_DT);
        closest = Math.min(closest, b.pos.x - BB_NECTAR_R - front);
      }
      check(
        `G408 incidental (${physics}): a NECTAR DEFLECTED off a parked robot draws nothing`,
        closest < 0.5 && warns(w, 'G408') === 0,
        `reached ${closest.toFixed(2)} in from the bumper · ${lines(w, 'G408').join(' | ')}`,
      );
    }
  }

  // ═══ G408 — STRATEGIC: herding it into your own GARDEN ════════════════════════════════════════
  for (const physics of ['2d', '3d'] as const) {
    for (const patch of [undefined, 12] as const) {
      // blue's GARDEN runs along the rear wall (y 68.1–70.7, x 47.4–70.7): push a red NECTAR into it
      const w = field(physics, [{ id: 0, alliance: 'blue' }], patch);
      // from y = 4, so the push is long enough for the herd test's carry and confirm (5 in, 0.45 s)
      pose(w, 0, 52, 4, 90);
      const e = footprintExtents(w.robots[0].spec);
      const b = put(w, physics, 'red', 52, 4 + e.front + BB_NECTAR_R + 1);
      drive(w, { 0: cmd({ driveY: 1 }) }, 2.5);
      drive(w, { 0: cmd({ driveY: -0.5 }) }, 0.5);
      const inGarden = b.pos.y + BB_NECTAR_R > 68.1;
      if (patch === undefined) {
        check(
          `G408 STRATEGIC (${physics}): HERDING the opponent's NECTAR into your own GARDEN warns and draws the YELLOW CARD`,
          inGarden && warns(w, 'G408') >= 1 && cards(w, 'G408') === 1 && w.penalties.carded[0] === 'yellow',
          `y=${b.pos.y.toFixed(1)} ${lines(w, 'G408').join(' | ')}`,
        );
        check(`G408 STRATEGIC (${physics}): ...and it is ONE instance, not one per tick`, g408n(w) === 1, `g408=${g408n(w)}`);
      } else {
        check(
          `G408 replay (${physics}): a world stamped SIM_PATCH 12 keeps the old rule — herding is not counted`,
          inGarden && warns(w, 'G408') === 0 && w.penalties.carded[0] === undefined,
          `y=${b.pos.y.toFixed(1)} ${lines(w, 'G408').join(' | ')}`,
        );
      }
    }
  }

  // ═══ G408 — HOLDING: the sorter's eject, MOMENTARY, the re-take, G204 ═════════════════════════
  /** blue at the centre facing +x with a red NECTAR in the middle of its mouth */
  const atMouth = (spec: Partial<RobotSpec>): { w: World; b: Artifact; place: () => void } => {
    const w = field('2d', [{ id: 0, alliance: 'blue', spec }]);
    pose(w, 0, 0, 40, 0);
    const m = bbMouths(w.robots[0].spec)[0];
    const b = put(w, '2d', 'red', (m.x0 + m.x1) / 2 + 0.4, 40);
    const place = (): void => {
      b.state = { kind: 'ground' };
      b.pos = { x: (m.x0 + m.x1) / 2 + 0.4, y: 40 };
      b.vel = { x: 0, y: 0 };
    };
    return { w, b, place };
  };
  {
    // an IMMEDIATE sorter eject on the first instance (QA4): a WARNING and nothing more
    const { w, b } = atMouth(mech('dumper', { kind: 'sweeper', reject: 'reverse' }));
    drive(w, { 0: cmd({ intake: true }) }, 1.2);
    check(
      'G408 incidental: an auto-reverse sorter that throws it straight back is ONE WARNING and no card (QA4)',
      b.state.kind !== 'held' && g408n(w) === 1 && cards(w, 'G408') === 0,
      `state=${b.state.kind} g408=${g408n(w)} ${lines(w, 'G408').join(' | ')}`,
    );
  }
  {
    // held past MOMENTARY on the FIRST instance: STRATEGIC (QA4: keeping it is not ejecting it)
    const { w, b } = atMouth(MIXED);
    drive(w, { 0: cmd({ intake: true }) }, 0.4);
    const heldAt = b.state.kind;
    drive(w, { 0: cmd({}) }, BB_MOMENTARY_S - 0.6);
    check('G408: held under MOMENTARY it is still a WARNING only', heldAt === 'held' && g408n(w) === 1 && cards(w, 'G408') === 0, lines(w, 'G408').join(' | '));
    drive(w, { 0: cmd({}) }, 0.6);
    check(
      'G408 STRATEGIC: the opponent’s NECTAR held past MOMENTARY draws the YELLOW CARD on the first instance',
      g408n(w) === 1 && cards(w, 'G408') === 1 && lines(w, 'past MOMENTARY').length === 1,
      lines(w, 'G408').join(' | '),
    );
    drive(w, { 0: cmd({}) }, 3);
    check('G408: ...once per MATCH, however long it is kept', cards(w, 'G408') === 1 && w.penalties.carded[0] === 'yellow', lines(w, 'G408').join(' | '));
  }
  {
    // a drop and re-take inside BB_CONTROL_REARM_S is ONE instance
    const { w, place } = atMouth(MIXED);
    drive(w, { 0: cmd({ intake: true }) }, 0.4);
    drive(w, { 0: cmd({ bbReverse: true }) }, 0.2);
    place();
    drive(w, { 0: cmd({ intake: true }) }, 0.4);
    check('G408: dropped and re-taken inside the re-arm window is ONE instance, no card', g408n(w) === 1 && cards(w, 'G408') === 0, `g408=${g408n(w)}`);
    drive(w, { 0: cmd({ bbReverse: true }) }, 0.2);
    drive(w, { 0: cmd({}) }, BB_CONTROL_REARM_S + 0.2);
    place();
    drive(w, { 0: cmd({ intake: true }) }, 0.4);
    check('G408: ...and re-taken after it, the second instance is REPEATED: the YELLOW CARD', g408n(w) === 2 && cards(w, 'G408') === 1, `g408=${g408n(w)}`);
  }
  {
    // G204: a red robot drives its own NECTAR into blue's running intake while blue sits still
    const shove = (redDrives: boolean): { w: World; taken: boolean } => {
      const w = field('2d', [
        { id: 0, alliance: 'blue', spec: MIXED },
        { id: 1, alliance: 'red' },
      ]);
      pose(w, 0, 0, 40, 0);
      const eb = footprintExtents(w.robots[0].spec);
      const er = footprintExtents(w.robots[1].spec);
      const nx = eb.front + BB_NECTAR_R + 1.5;
      const b = put(w, '2d', 'red', nx, 40);
      pose(w, 1, nx + BB_NECTAR_R + er.front + 0.3, 40, 180);
      let taken = false;
      for (let i = 0; i < 60; i++) {
        drive(w, { 0: cmd({ intake: true }), 1: cmd({ driveY: redDrives ? 0.7 : 0 }) }, SIM_DT);
        taken ||= b.state.kind === 'held';
      }
      drive(w, { 0: cmd({ bbReverse: true }), 1: cmd({}) }, 0.3);
      return { w, taken };
    };
    const forced = shove(true);
    check(
      'G408 G204: an opponent SHOVING its NECTAR into a parked robot’s running intake is not that robot’s violation',
      forced.taken && g408n(forced.w) === 0 && warns(forced.w, 'G408') === 0,
      `taken=${forced.taken} g408=${g408n(forced.w)} ${lines(forced.w, 'G408').join(' | ')}`,
    );
  }
  {
    /**
     * G204 IS ABOUT THE NECTAR, NOT THE SHOVER. Blue at the centre facing +x, a red NECTAR ahead
     * of its mouth, a red robot right behind it driving at it. Whether blue was FORCED depends on
     * whether blue drove onto the element: fleeing forward onto it is blue's own act, sitting
     * still while red shoves it there is not.
     */
    const chased = (blueDrive: number, spec: Partial<RobotSpec>, s: number, patch?: number): { w: World; b: Artifact; held: boolean } => {
      const w = field('2d', [
        { id: 0, alliance: 'blue', spec },
        { id: 1, alliance: 'red' },
      ], patch);
      pose(w, 0, -20, 40, 0);
      const eb = footprintExtents(w.robots[0].spec);
      const er = footprintExtents(w.robots[1].spec);
      const b = put(w, '2d', 'red', -20 + eb.front + BB_NECTAR_R + 6, 40);
      pose(w, 1, -20 - eb.rear - er.front - 0.5, 40, 0);
      let held = false;
      for (let i = 0; i < Math.round(s / SIM_DT); i++) {
        drive(w, { 0: cmd({ intake: true, driveY: blueDrive }), 1: cmd({ driveY: 0.8 }) }, SIM_DT);
        held ||= b.state.kind === 'held';
      }
      return { w, b, held };
    };
    const flee = chased(0.6, MIXED, 1);
    check(
      'G408 G204: FLEEING a defender straight onto the opponent’s NECTAR is not forced — the instance warns',
      flee.held && g408n(flee.w) === 1 && warns(flee.w, 'G408') === 1,
      `held=${flee.held} g408=${g408n(flee.w)} ${lines(flee.w, 'G408').join(' | ')}`,
    );
    const shoved = chased(0, MIXED, 1);
    check(
      'G408 G204: SHOVED from behind onto the opponent’s NECTAR while not driving is forced — nothing bills',
      shoved.held && g408n(shoved.w) === 0 && warns(shoved.w, 'G408') === 0,
      `held=${shoved.held} g408=${g408n(shoved.w)} ${lines(shoved.w, 'G408').join(' | ')}`,
    );
    // a POLLEN-only intake cannot take it, so it HERDS it: driving it up the field with a defender
    // on its tail is still herding
    const herd = chased(1, mech('turret', { kind: 'sweeper', feed: 'pollen' }), 1.6, BB_PLOW_PATCH - 1);
    check(
      'G408 G204 replay: HERDING the opponent’s NECTAR while chased is not forced — the instance warns',
      !herd.held && herd.b.pos.x > -20 + 30 && g408n(herd.w) === 1,
      `held=${herd.held} x=${herd.b.pos.x.toFixed(1)} g408=${g408n(herd.w)} ${lines(herd.w, 'G408').join(' | ')}`,
    );
  }

  // ═══ THE MOUTH CARVE-OUT COVERS ONLY WHAT THE ROLLERS CAN TAKE ═════════════════════════════════
  {
    /**
     * A POLLEN-only intake refuses a NECTAR, so a NECTAR pressed into its running rollers is being
     * PUSHED. Read as "on its way into a slot", the carve-out excused it for as long as the push
     * lasted: measured, the opponent's NECTAR herded 70 in up the field with the rollers on drew
     * nothing, and the same push with them off drew the warning.
     */
    const POLLEN_ONLY = mech('turret', { kind: 'sweeper', feed: 'pollen' });
    const push = (patch: number | undefined, colors: ArtifactColor[], s = 1.4): World => {
      const w = field('2d', [{ id: 0, alliance: 'blue', spec: POLLEN_ONLY }], patch);
      pose(w, 0, -40, 40, 0);
      const e = footprintExtents(w.robots[0].spec);
      colors.forEach((c, i) => put(w, '2d', c, -40 + e.front + BB_NECTAR_R + 4, 40 + (i - (colors.length - 1) / 2) * (2 * BB_NECTAR_R + 0.2)));
      drive(w, { 0: cmd({ intake: true, driveY: 1 }) }, s);
      return w;
    };
    const one = push(BB_PLOW_PATCH - 1, ['red']);
    check('G408 replay: a POLLEN-only intake with its rollers RUNNING that herds the opponent’s NECTAR warns', g408n(one) === 1 && warns(one, 'G408') === 1, lines(one, 'G408').join(' | '));
    // (long enough for the time a driver has to let one go, `SIM_PATCH` 30)
    const five = push(undefined, ['blue', 'blue', 'blue', 'blue', 'blue'], 1.4 + POSSESSION_TAKE_S);
    check('G407: five NECTAR herded into a POLLEN-only intake’s running rollers are five CONTROLLED, not four', warns(five, 'G407') >= 1, lines(five, 'G407').join(' | '));
    const old = push(12, ['blue', 'blue', 'blue', 'blue', 'blue']);
    check('G407 replay: a world stamped SIM_PATCH 12 keeps the old carve-out (one excused at the mouth, no warning)', warns(old, 'G407') === 0, lines(old, 'G407').join(' | '));
  }

  // ═══ G408 — A BRIEF PUSH IS BULLDOZING (owner ruling 2026-12-27, `BB_PLOW_PATCH`) ══════════════
  /**
   * Every scene that must draw nothing also has to have been COUNTED by the herd test (`hold`), or it
   * would pass for a robot that missed. The replay half is the same scene one patch earlier, and it
   * bills: that is what the ruling changed.
   */
  for (const physics of ['2d', '3d'] as const) {
    const scene = (spec: Partial<RobotSpec>, patch?: number, gap = 2, x = -58): { w: World; b: Artifact } => {
      const w = field(physics, [{ id: 0, alliance: 'blue', spec }], patch);
      pose(w, 0, x, 40, 0);
      return { w, b: put(w, physics, 'red', x + footprintExtents(w.robots[0].spec).front + BB_NECTAR_R + gap, 40) };
    };
    /** drive and report the longest hold the herd test reached on element `id` */
    const hold = (w: World, id: number, c: RobotCommand, s: number): number => {
      let m = 0;
      for (let i = 0; i < Math.round(s / SIM_DT); i++) {
        drive(w, { 0: c }, SIM_DT);
        m = Math.max(m, w.penalties.ballHold[`0:${id}`] ?? 0);
      }
      return m;
    };
    const quiet = (w: World): boolean => warns(w, 'G408') === 0 && cards(w, 'G408') === 0;
    const said = (w: World): string => lines(w, 'G408').join(' | ') || 'nothing';

    for (const [name, spec] of [
      ['mecanum', {}],
      ['swerve', { drivetrain: 'swerve' }],
      ['geared slow', { driveRpm: 312 }],
      ['the fastest build', { drivetrain: 'tank', driveRpm: 600, massLb: 20 }],
    ] as [string, Partial<RobotSpec>][]) {
      const run = (patch?: number): { w: World; far: number; m: number } => {
        const { w, b } = scene(spec, patch);
        const x0 = b.pos.x;
        const m = hold(w, b.id, cmd({ driveY: 1, leftDrive: 1, rightDrive: 1 }), 1.6);
        return { w, far: b.pos.x - x0, m };
      };
      const now = run();
      check(`G408 bulldozing (${physics}, ${name}): FULL SPEED straight through a NECTAR draws nothing`, now.m > 0.45 && now.far > 40 && quiet(now.w), `hold=${now.m.toFixed(2)} moved=${now.far.toFixed(0)} ${said(now.w)}`);
      if (name === 'mecanum') {
        const old = run(BB_PLOW_PATCH - 1);
        check(`G408 replay (${physics}): ...and a world stamped one patch earlier still warns for it`, warns(old.w, 'G408') === 1, said(old.w));
      }
    }
    {
      // pushed for 1 s, then left alone: the instance used to outlive the contact and draw the card
      const run = (patch?: number): { w: World; m: number } => {
        const { w, b } = scene({}, patch);
        const m = hold(w, b.id, cmd({ driveY: 0.7 }), 1.1);
        drive(w, { 0: cmd({ driveY: -0.7 }) }, 0.6);
        drive(w, { 0: cmd({}) }, 5);
        return { w, m };
      };
      const now = run();
      const old = run(BB_PLOW_PATCH - 1);
      check(`G408 bulldozing (${physics}): pushed for a second and driven away from draws nothing, then or later`, now.m > 0.45 && quiet(now.w), `hold=${now.m.toFixed(2)} ${said(now.w)}`);
      check(`G408 replay (${physics}): ...where it used to draw the YELLOW CARD with nothing touching the NECTAR`, cards(old.w, 'G408') === 1, said(old.w));
      check(`G408 bulldozing (${physics}): ...and its clock is gone from the world once it has drained`, (drive(now.w, { 0: cmd({}) }, 12), now.w.biobuzz?.g408p === undefined), JSON.stringify(now.w.biobuzz?.g408p));
    }
    {
      // the same slow push, either side of the line
      const { w, b } = scene({});
      const m = hold(w, b.id, cmd({ driveY: 0.32 }), BB_PLOW_S - 0.3);
      check(`G408 bulldozing (${physics}): a push just under BB_PLOW_S draws nothing`, m > 0.45 && quiet(w), `hold=${m.toFixed(2)} ${said(w)}`);
      let late = -0.3;
      for (; late < 1.2 && quiet(w); late += SIM_DT) drive(w, { 0: cmd({ driveY: 0.32 }) }, SIM_DT);
      check(`G408 (${physics}): ...and BB_PLOW_S is counted from the push, not from when the herd test called it`, late < 0.55, `${(BB_PLOW_S + late).toFixed(2)} s after the stick`);
      drive(w, { 0: cmd({ driveY: 0.32 }) }, 1);
      check(`G408 (${physics}): ...and its clock starts again with the instance it opened, rather than running on`, (w.biobuzz?.g408p?.[`0:${b.id}`]?.t ?? 9) < 0.5, JSON.stringify(w.biobuzz?.g408p));
      check(`G408 (${physics}): a LONG push draws the WARNING alone, so the driver can stop`, warns(w, 'G408') === 1 && cards(w, 'G408') === 0, said(w));
      drive(w, { 0: cmd({ driveY: 0.32 }) }, BB_MOMENTARY_S);
      check(`G408 (${physics}): ...and the YELLOW CARD when it goes on past MOMENTARY, still one instance`, warns(w, 'G408') === 1 && cards(w, 'G408') === 1 && lines(w, 'past MOMENTARY').length === 1, said(w));
    }
    {
      // TAPPING IT ALONG: each push is brief and each break is longer than the re-arm window
      const { w, b } = scene({});
      const front = footprintExtents(w.robots[0].spec).front;
      let taps = 0;
      while (taps < 8 && warns(w, 'G408') === 0) {
        pose(w, 0, -58, 40, 0);
        b.pos = { x: -58 + front + BB_NECTAR_R + 0.5, y: 40 };
        b.vel = { x: 0, y: 0 };
        drive(w, { 0: cmd({ driveY: 0.7 }) }, 1);
        pose(w, 0, -58, -40, 0);
        drive(w, { 0: cmd({}) }, BB_CONTROL_REARM_S + 0.5);
        taps++;
      }
      check(`G408 (${physics}): repeated 1 s taps on one NECTAR add up to a WARNING, and not to a card`, taps >= 3 && taps <= 6 && warns(w, 'G408') === 1 && cards(w, 'G408') === 0, `taps=${taps} ${said(w)}`);
    }
    {
      // EXCESSIVE VELOCITY: a push under a second old, on the tick the robot is going this fast. Placed,
      // because no standard robot can drive at the limit
      const at = (speed: number): { w: World; before: boolean } => {
        const { w, b } = scene({}, undefined, 0.5);
        hold(w, b.id, cmd({ driveY: 0.7 }), 0.95);
        const before = quiet(w);
        w.robots[0].vel = { x: speed, y: 0 };
        b.vel = { x: speed, y: 0 };
        updateBiobuzzPenalties(w, SIM_DT, new Map());
        return { w, before };
      };
      const under = at(BB_PLOW_SPEED - 5);
      const over = at(BB_PLOW_SPEED + 5);
      check(`G408 (${physics}): a brief push past BB_PLOW_SPEED is a WARNING, and one under it is nothing`, under.before && quiet(under.w) && over.before && warns(over.w, 'G408') === 1 && cards(over.w, 'G408') === 0, `under: ${said(under.w)} · over: ${said(over.w)}`);
    }
    {
      // one that was in the GARDEN already has gained the pusher nothing by being bumped along it
      const run = (patch?: number): { w: World; m: number } => {
        const w = field(physics, [{ id: 0, alliance: 'blue' }], patch);
        const e = footprintExtents(w.robots[0].spec);
        pose(w, 0, 36, 70.4 - e.half, 0);
        const b = put(w, physics, 'red', 48, 68.7);
        return { w, m: hold(w, b.id, cmd({ driveY: 0.4 }), 1.7) };
      };
      const now = run();
      const old = run(BB_PLOW_PATCH - 1);
      check(`G408 bulldozing (${physics}): briefly pushing a NECTAR that was in your GARDEN already draws nothing`, now.m > 0.45 && quiet(now.w), `hold=${now.m.toFixed(2)} ${said(now.w)}`);
      check(`G408 replay (${physics}): ...where it used to warn, as if just put there`, warns(old.w, 'G408') === 1, `hold=${old.m.toFixed(2)} ${said(old.w)}`);
    }
    {
      // ...and taps on it there add up to the WARNING, and are still not a delivery
      const w = field(physics, [{ id: 0, alliance: 'blue' }]);
      const e = footprintExtents(w.robots[0].spec);
      const b = put(w, physics, 'red', 48, 68.7);
      for (let i = 0; i < 8 && warns(w, 'G408') === 0; i++) {
        pose(w, 0, 36, 70.4 - e.half, 0);
        b.pos = { x: 48, y: 68.7 };
        b.vel = { x: 0, y: 0 };
        drive(w, { 0: cmd({ driveY: 0.4 }) }, 1.5);
        pose(w, 0, 36, -40, 0);
        drive(w, { 0: cmd({}) }, BB_CONTROL_REARM_S + 0.5);
      }
      check(`G408 (${physics}): repeated pushes of one that was in your GARDEN already warn, and never as CONTROLLED to score`, warns(w, 'G408') === 1 && cards(w, 'G408') === 0, said(w));
    }
    {
      // PINNED: a brief push that ends at the wall, and the robot goes on driving at it
      const { w, b } = scene({}, undefined, 0.5, -20);
      for (let i = 0; i < 170 && b.pos.x < 68; i++) drive(w, { 0: cmd({ driveY: 0.4 }) }, SIM_DT);
      const before = quiet(w);
      drive(w, { 0: cmd({ driveY: 0.4 }) }, 2.5);
      check(`G408 (${physics}): a NECTAR PINNED on the wall by a robot that keeps driving at it warns`, before && b.pos.x > 66 && warns(w, 'G408') === 1, `x=${b.pos.x.toFixed(0)} before=${before} ${said(w)}`);
    }
    {
      // a NECTAR behind the POLLEN the robot is pushing (it ends up against the robot beside it)
      const w = field(physics, [{ id: 0, alliance: 'blue' }]);
      pose(w, 0, -58, 40, 0);
      const x = -58 + footprintExtents(w.robots[0].spec).front;
      put(w, physics, 'yellow', x + BB_POLLEN_R + 0.2, 40);
      put(w, physics, 'red', x + 2 * BB_POLLEN_R + BB_NECTAR_R + 0.3, 40);
      drive(w, { 0: cmd({ driveY: 0.32 }) }, BB_PLOW_S - 0.5);
      const before = quiet(w);
      drive(w, { 0: cmd({ driveY: 0.32 }) }, 1.8);
      check(`G408 (${physics}): pushed along WITH a POLLEN it is brief, then a long push, the same`, before && warns(w, 'G408') === 1, `before=${before} ${said(w)}`);
    }
    {
      // THROUGH it: placed, so the NECTAR touches the POLLEN alone and never the robot ("transitively")
      const w = field(physics, [{ id: 0, alliance: 'blue' }]);
      pose(w, 0, -58, 40, 0);
      const x = -58 + footprintExtents(w.robots[0].spec).front;
      put(w, physics, 'yellow', x + BB_POLLEN_R, 40);
      put(w, physics, 'red', x + 2 * BB_POLLEN_R + BB_NECTAR_R, 40);
      const c = new Map([[0, cmd({ driveY: 0.4 })]]);
      const slide = (s: number): void => {
        for (let i = 0; i < Math.round(s / SIM_DT); i++) {
          for (const m of [w.robots[0], ...w.balls]) {
            m.vel = { x: 30, y: 0 };
            m.pos = { x: m.pos.x + 30 * SIM_DT, y: m.pos.y };
          }
          w.time += SIM_DT;
          updateBiobuzzPenalties(w, SIM_DT, c);
        }
      };
      slide(BB_PLOW_S - 0.3);
      const before = quiet(w);
      slide(0.9);
      check(`G408 (${physics}): pushed only THROUGH a POLLEN, a long push is one too`, before && warns(w, 'G408') === 1, `before=${before} ${said(w)}`);
    }
  }
  {
    /**
     * G204 ON A PUSH: a red robot behind blue, and a red NECTAR ahead of blue on the way to blue's GARDEN.
     * Rammed along without driving, blue draws nothing, whether the NECTAR gets there under it or rolls in
     * after they part. Driving there itself, it draws the card.
     */
    for (const physics of ['2d', '3d'] as const) {
      // across the field, slowly enough that it takes more than BB_PLOW_S: still the shover's push
      const w = field(physics, [
        { id: 0, alliance: 'blue' },
        { id: 1, alliance: 'red' },
      ]);
      const eb = footprintExtents(w.robots[0].spec);
      pose(w, 0, -42, 45, 0);
      pose(w, 1, -42 - eb.rear - footprintExtents(w.robots[1].spec).front - 0.3, 45, 0);
      const b = put(w, physics, 'red', -42 + eb.front + BB_NECTAR_R + 0.5, 45);
      let m = 0;
      for (let i = 0; i < 300; i++) {
        drive(w, { 0: cmd({}), 1: cmd({ driveY: 0.31 }) }, SIM_DT);
        m = Math.max(m, w.penalties.ballHold[`0:${b.id}`] ?? 0);
      }
      check(
        `G408 G204 (${physics}): RAMMED along into the opponent’s NECTAR for longer than BB_PLOW_S, a robot that never drove draws nothing`,
        m > BB_PLOW_S + POSSESSION_CONFIRM && warns(w, 'G408') === 0 && cards(w, 'G408') === 0,
        `hold=${m.toFixed(2)} x=${b.pos.x.toFixed(0)} ${lines(w, 'G408').join(' | ') || 'nothing'}`,
      );
    }
    const ram = (own: number, late: boolean, letGo = -1): { w: World; m: number; y: number } => {
      const w = field('2d', [
        { id: 0, alliance: 'blue' },
        { id: 1, alliance: 'red' },
      ]);
      const eb = footprintExtents(w.robots[0].spec);
      const er = footprintExtents(w.robots[1].spec);
      const y0 = -30;
      pose(w, 0, 52, y0, 90);
      pose(w, 1, 52, y0 - eb.rear - er.front - 0.3, 90);
      const b = put(w, '2d', 'red', 52, y0 + eb.front + BB_NECTAR_R + 0.5);
      let m = 0;
      for (let i = 0; i < (late ? 90 : 300); i++) {
        drive(w, { 0: cmd({ driveY: i === letGo ? 0 : own }), 1: cmd({ driveY: 1 }) }, SIM_DT);
        m = Math.max(m, w.penalties.ballHold[`0:${b.id}`] ?? 0);
      }
      if (late) {
        pose(w, 0, -40, -40, 90);
        pose(w, 1, -40, 40, 90);
        drive(w, { 0: cmd({}), 1: cmd({}) }, 2.6);
        b.pos = { x: 58, y: 68.9 };
        drive(w, { 0: cmd({}), 1: cmd({}) }, 1.5);
      }
      return { w, m, y: b.pos.y };
    };
    const g408 = (w: World): string => lines(w, 'G408').join(' | ') || 'nothing';
    for (const late of [false, true]) {
      const got = ram(0, late);
      check(
        `G408 G204: RAMMED along into the opponent’s NECTAR, which ${late ? 'rolls into' : 'is pushed into'} your GARDEN, nothing bills`,
        got.m > 0.45 && got.y > 66 && warns(got.w, 'G408') === 0 && cards(got.w, 'G408') === 0,
        `hold=${got.m.toFixed(2)} y=${got.y.toFixed(1)} blue=${got.w.robots[0].pos.y.toFixed(0)} ${g408(got.w)}`,
      );
    }
    const blip = ram(1, false, 60);
    check('G408 G204: ...and letting go of the stick for one tick on the way does not excuse it', blip.y > 66 && cards(blip.w, 'G408') === 1, `y=${blip.y.toFixed(1)} ${g408(blip.w)}`);
    const drove = ram(1, false);
    check('G408 G204: ...and driving it there with the same robot behind you draws the YELLOW CARD', drove.y > 66 && cards(drove.w, 'G408') === 1, `y=${drove.y.toFixed(1)} ${g408(drove.w)}`);
  }
  {
    // CARRIED into your GARDEN and dropped: the first push of it starts in there, and that excuses nothing
    const w = field('2d', [{ id: 0, alliance: 'blue', spec: MIXED }]);
    const r = w.robots[0];
    const e = footprintExtents(r.spec);
    pose(w, 0, 58, 20, 90);
    const m = bbMouths(r.spec)[0];
    const b = put(w, '2d', 'red', 58, 20 + (m.x0 + m.x1) / 2 + 0.4);
    drive(w, { 0: cmd({ intake: true }) }, 0.4);
    const took = b.state.kind === 'held';
    pose(w, 0, 58, 70.4 - e.front - 2 * BB_NECTAR_R, 90);
    drive(w, { 0: cmd({ bbReverse: true, driveY: 0.3 }) }, 1.2);
    check(
      'G408 STRATEGIC: the opponent’s NECTAR CARRIED into your own GARDEN and dropped there still draws the YELLOW CARD',
      took && b.state.kind === 'ground' && cards(w, 'G408') === 1 && lines(w, 'to score').length === 1,
      `took=${took} ${b.state.kind} y=${b.pos.y.toFixed(1)} ${lines(w, 'G408').join(' | ')}`,
    );
  }
  {
    // on the frame is carrying, not pushing: it counts at once, as before
    const w = field('3d', [{ id: 0, alliance: 'blue' }]);
    pose(w, 0, -40, 40, 0);
    const b = put(w, '3d', 'red', -40, 40);
    b.state = { kind: 'flight', target: 'red' };
    b.z = 30;
    drive(w, { 0: cmd({}) }, 2);
    check('G408 (3d): the opponent’s NECTAR riding ON the robot warns without being pushed', b.z > 5 && warns(w, 'G408') === 1, `z=${b.z.toFixed(1)} ${lines(w, 'G408').join(' | ')}`);
  }
  {
    // a POLLEN-only intake cannot take it, so with its rollers on it is still a push, and a long one counts
    const w = field('2d', [{ id: 0, alliance: 'blue', spec: mech('turret', { kind: 'sweeper', feed: 'pollen' }) }]);
    pose(w, 0, -58, 40, 0);
    put(w, '2d', 'red', -58 + footprintExtents(w.robots[0].spec).front + BB_NECTAR_R + 0.5, 40);
    drive(w, { 0: cmd({ intake: true, driveY: 0.4 }) }, BB_PLOW_S - 0.3);
    const before = warns(w, 'G408') === 0;
    drive(w, { 0: cmd({ intake: true, driveY: 0.4 }) }, 1);
    check('G408: a POLLEN-only intake with its rollers RUNNING may bulldoze a NECTAR and may not herd one', before && warns(w, 'G408') === 1, `before=${before} ${lines(w, 'G408').join(' | ')}`);
  }

  // ═══ G407 before `SIM_PATCH` 30 — the YELLOW CARD, and the third MOMENTARY five ═══════════════
  {
    // a placed count: the hopper reads 5 for a short burst, then 4 — three times, each burst a
    // separate instance (out of control for longer than the re-arm window in between)
    const w = field('2d', [{ id: 0, alliance: 'blue' }], OVER_PATCH - 1);
    const r = w.robots[0];
    const tick = (s: number): void => {
      for (let i = 0; i < Math.round(s / SIM_DT); i++) {
        updateBiobuzzPenalties(w, SIM_DT, new Map());
        w.time += SIM_DT;
      }
    };
    const burst = (): void => {
      r.hopper = ['yellow', 'yellow', 'yellow', 'yellow', 'yellow'];
      tick(0.5);
      r.hopper = ['yellow', 'yellow', 'yellow', 'yellow'];
      tick(BB_CONTROL_REARM_S + 0.5);
    };
    burst();
    burst();
    check('G407: two MOMENTARY fives are two WARNINGS and nothing else (orange box C)', warns(w, 'G407') === 2 && majors(w, 'G407') === 0 && cards(w, 'G407') === 0, lines(w, 'G407').join(' | '));
    burst();
    check(
      'G407 STRATEGIC: the THIRD momentary five this match is a MAJOR and a YELLOW CARD (TU05, QA23)',
      warns(w, 'G407') === 3 && majors(w, 'G407') === 1 && cards(w, 'G407') === 1 && w.match.scores.red.foulPoints === 20,
      lines(w, 'G407').join(' | '),
    );
    burst();
    check('G407: a fourth is another MAJOR (billed per instance, owner ruling 2026-09-22) and no second card', majors(w, 'G407') === 2 && cards(w, 'G407') === 1, lines(w, 'G407').join(' | '));
  }
  {
    // a count that FLICKERS 5-4-5 inside the re-arm window is ONE instance, so it cannot buy the escalation
    const w = field('2d', [{ id: 0, alliance: 'blue' }]);
    const r = w.robots[0];
    for (let k = 0; k < 6; k++) {
      r.hopper = Array.from({ length: k % 2 === 0 ? 5 : 4 }, () => 'yellow' as const);
      for (let i = 0; i < 6; i++) {
        updateBiobuzzPenalties(w, SIM_DT, new Map());
        w.time += SIM_DT;
      }
    }
    check('G407: a count flickering 5-4-5 inside the re-arm window is ONE instance', warns(w, 'G407') === 1 && majors(w, 'G407') === 0, lines(w, 'G407').join(' | '));
  }
  for (const physics of ['2d', '3d'] as const) {
    for (const patch of [undefined, 12] as const) {
      // six herded across the floor for six seconds and scored nowhere
      const w = field(physics, [{ id: 0, alliance: 'blue' }], patch);
      pose(w, 0, -55, 40, 0);
      const e = footprintExtents(w.robots[0].spec);
      for (let i = 0; i < 6; i++) put(w, physics, 'yellow', -55 + e.front + BB_POLLEN_R + 1, 40 - 8 + i * 3.2);
      drive(w, { 0: cmd({ driveY: 1 }) }, 6);
      if (patch === undefined) {
        check(
          `G407 (${physics}): six herded for six seconds is the WARNING alone`,
          warns(w, 'G407') === 1 && majors(w, 'G407') === 0 && w.penalties.carded[0] === undefined,
          lines(w, 'G407').join(' | '),
        );
      } else {
        check(
          `G407 replay (${physics}): a world stamped SIM_PATCH 12 bills the MAJOR and no card`,
          majors(w, 'G407') >= 1 && cards(w, 'G407') === 0,
          lines(w, 'G407').join(' | '),
        );
      }
    }
  }

  // ═══ 3D — ON TOP OF THE ROBOT IS CONTROL (QA34) ═══════════════════════════════════════════════
  for (const physics of ['2d', '3d'] as const) {
    // a full hopper and a POLLEN dropped onto the robot's top plate
    const w = field(physics, [{ id: 0, alliance: 'blue' }]);
    pose(w, 0, -40, 40, 0);
    const r = w.robots[0];
    r.hopper = ['yellow', 'yellow', 'yellow', 'yellow'];
    const b = put(w, physics, 'yellow', -40, 40);
    b.state = { kind: 'flight', target: 'blue' };
    b.z = 30;
    drive(w, { 0: cmd({}) }, 2);
    if (physics === '3d') {
      check(
        'G407 (3d): a POLLEN resting ON TOP of a robot with a full hopper is its fifth CONTROLLED element (QA34)',
        b.z > 5 && Math.abs(b.pos.x - r.pos.x) < 8 && warns(w, 'G407') === 1,
        `z=${b.z.toFixed(2)} dx=${(b.pos.x - r.pos.x).toFixed(1)} ${lines(w, 'G407').join(' | ')}`,
      );
    } else {
      // 2D has no top plate: the element lands on the tiles and is pushed clear of the footprint
      check('G407 (2d): an element dropped on a parked robot is not counted (it is not on it)', warns(w, 'G407') === 0, lines(w, 'G407').join(' | '));
    }
  }

  overGraceChecks(check);
  breakChecks(check);
}

/** G407 from `SIM_PATCH` 30: a bump is free, taking a fifth with you is not (`overGrace`) */
function overGraceChecks(check: Check): void {
  type Side = 'front' | 'rear';
  /** robot 0 at `x` facing `side` up the field, `hopper` aboard and `n` POLLEN in a row on that face */
  const scene = (physics: Physics, o: { hopper?: number; n?: number; side?: Side; x?: number; gap?: number; patch?: number } = {}): { w: World; bs: Artifact[]; fwd: number } => {
    const { hopper = 4, n = 1, side = 'front', x = -58, gap = 1 } = o;
    const w = field(physics, [{ id: 0, alliance: 'blue' }], o.patch);
    pose(w, 0, x, 40, side === 'front' ? 0 : 180);
    w.robots[0].hopper = Array.from({ length: hopper }, () => 'yellow' as const);
    const e = footprintExtents(w.robots[0].spec);
    const d = (side === 'front' ? e.front : e.rear) + BB_POLLEN_R + gap;
    const bs = Array.from({ length: n }, (_, i) => put(w, physics, 'yellow', x + d, 40 + (i - (n - 1) / 2) * 3.2));
    return { w, bs, fwd: side === 'front' ? 1 : -1 };
  };
  /** a full robot with three at its intake and an opponent behind it, for 4 s: its stick, and the opponent's */
  const rammed = (physics: Physics, own: number, theirs: number, first?: (w: World) => void): World => {
    const w = field(physics, [{ id: 0, alliance: 'blue' }, { id: 1, alliance: 'red' }]);
    const e = footprintExtents(w.robots[0].spec);
    pose(w, 0, -40, 40, 0);
    pose(w, 1, -41 - e.front - e.rear, 40, 0);
    w.robots[0].hopper = ['yellow', 'yellow', 'yellow', 'yellow'];
    for (let i = 0; i < 3; i++) put(w, physics, 'yellow', -40 + e.front + BB_POLLEN_R + 0.5, 40 + (i - 1) * 3.2);
    first?.(w);
    drive(w, { 0: cmd({ driveY: own }), 1: cmd({ driveY: theirs }) }, 4);
    return w;
  };
  const cue = (w: World): number => w.penalties.over?.[0]?.n ?? 0;
  const said = (w: World): string => `${w.time.toFixed(2)} s ${lines(w, 'G407').join(' | ') || 'nothing'}`;
  /** drive until `done`, or `max` seconds; how long it took */
  const until = (w: World, c: RobotCommand, max: number, done: () => boolean): number => {
    let t = 0;
    for (; t < max && !done(); t += SIM_DT) drive(w, { 0: c }, SIM_DT);
    return t;
  };

  for (const physics of ['2d', '3d'] as const) {
    {
      const { w } = scene(physics);
      until(w, cmd({ driveY: 0.4 }), 3, () => cue(w) === 5);
      const shown = cue(w) === 5 && warns(w, 'G407') === 0;
      const t = until(w, cmd({ driveY: 0.4 }), 3, () => warns(w, 'G407') > 0);
      check(`G407 grace (${physics}): a fifth taken along in the intake is shown at once and called POSSESSION_TAKE_S later`, shown && Math.abs(t - POSSESSION_TAKE_S) < 0.1, `shown=${shown} called after ${t.toFixed(2)} ${said(w)}`);
    }
    for (const [how, c] of [['stops', cmd({})], ['backs off', cmd({ driveY: -0.6 })]] as const) {
      const { w } = scene(physics);
      until(w, cmd({ driveY: 0.4 }), 3, () => cue(w) === 5);
      const shown = cue(w) === 5;
      drive(w, { 0: cmd({ driveY: 0.4 }) }, 1.2);
      drive(w, { 0: c }, 0.7);
      const quick = cue(w) < 5;
      drive(w, { 0: cmd({}) }, 6);
      check(`G407 grace (${physics}): a driver who ${how} 1.2 s after it is shown is not called, then or later`, shown && quick && warns(w, 'G407') === 0, `shown=${shown} cleared=${quick} ${said(w)}`);
      check(`G407 grace (${physics}): ...and the state is gone from the world once it has drained`, (drive(w, { 0: cmd({}) }, 8), w.penalties.over === undefined), JSON.stringify(w.penalties.over));
    }
    {
      // six ploughed for 1.2 s and driven away from: the hold used to outlive the contact by seconds
      const run = (patch?: number): World => {
        const { w } = scene(physics, { hopper: 0, n: 6, patch });
        drive(w, { 0: cmd({ driveY: 1 }) }, 1.2);
        drive(w, { 0: cmd({ driveY: -1 }) }, 0.6);
        drive(w, { 0: cmd({}) }, 6);
        return w;
      };
      const now = run();
      const old = run(OVER_PATCH - 1);
      check(`G407 left behind (${physics}): a pile brushed for 1.2 s and left draws nothing`, warns(now, 'G407') === 0, said(now));
      check(`G407 replay (${physics}): ...where a world stamped one patch earlier draws the MAJOR with nothing touching it`, majors(old, 'G407') === 1, said(old));
    }
    {
      // slower than the herd test looks for, and stopping and starting
      const creep = (patch: number | undefined, on: number, off: number, stick: number): World => {
        const { w } = scene(physics, { n: 3, patch });
        while (w.robots[0].pos.x < 40 && w.time < 14) {
          drive(w, { 0: cmd({ driveY: stick }) }, on);
          drive(w, { 0: cmd({}) }, off);
        }
        return w;
      };
      const slow = creep(undefined, 0.5, 0, 0.15);
      // (0.3 s is long enough for the row to roll out of the mouth in 3D)
      const pulsed = [creep(undefined, 0.45, 0.2, 0.2), creep(undefined, 0.8, 0.3, 0.2)];
      const old = creep(OVER_PATCH - 1, 0.5, 0, 0.15);
      check(`G407 creeping (${physics}): three taken up the field at 12 in/s beside a full hopper are called`, warns(slow, 'G407') >= 1, said(slow));
      check(`G407 creeping (${physics}): ...and so are three taken in short pulses of the stick`, pulsed.every((w) => warns(w, 'G407') >= 1), pulsed.map(said).join(' / '));
      check(`G407 replay (${physics}): ...which a world stamped one patch earlier never calls`, warns(old, 'G407') === 0, said(old));
    }
    {
      // on the wall: in the intake with the stick in, and each way of not doing that
      const wall = (side: Side): { w: World; fwd: number } => {
        const { w, fwd } = scene(physics, { n: 4, side, x: 44 });
        drive(w, { 0: cmd({ driveY: 0.5 * fwd }) }, 0.6);
        return { w, fwd };
      };
      const held = wall('front');
      const t = until(held.w, cmd({ driveY: 0.5 }), 5, () => warns(held.w, 'G407') > 0);
      check(`G407 wall (${physics}): held on it in the intake with the stick in is called about POSSESSION_WALL_S after it gets there`, Math.abs(t + 0.15 - POSSESSION_WALL_S) < 0.35, `${t.toFixed(2)} ${said(held.w)}`);
      const flat = wall('rear');
      drive(flat.w, { 0: cmd({ driveY: -0.5 }) }, 8);
      const off = wall('front');
      drive(off.w, { 0: cmd({}) }, 8);
      const back = wall('front');
      drive(back.w, { 0: cmd({ driveY: -0.5 }) }, 0.8);
      drive(back.w, { 0: cmd({}) }, 6);
      check(`G407 wall (${physics}): ...but not on a flat side, with hands off, or backing out`, [flat, off, back].every((x) => warns(x.w, 'G407') === 0), [flat, off, back].map((x) => said(x.w)).join(' / '));
    }
    {
      for (const own of [0, 0.2]) {
        const w = rammed(physics, own, 1);
        check(`G407 (${physics}): a full robot at ${own} throttle, rammed from behind onto three, is not called for it`, warns(w, 'G407') === 0 && w.robots[0].pos.x > 20, `x ${w.robots[0].pos.x.toFixed(0)} ${said(w)}`);
      }
      const herd = [0, 0.35, 1].map((theirs) => rammed(physics, 1, theirs));
      check(`G407 (${physics}): ...but one herding them at full throttle is, with an opponent touching it, following it or pushing it`, herd.every((w) => warns(w, 'G407') === 1), herd.map(said).join(' / '));
    }
    {
      const { w } = scene(physics, { hopper: 0, n: 6, side: 'rear' });
      until(w, cmd({ driveY: -0.28 }), 3, () => cue(w) >= 5);
      const t = until(w, cmd({ driveY: -0.28 }), 4, () => warns(w, 'G407') > 0);
      check(`G407 flat side (${physics}): a pile pushed on a flat side is called after POSSESSION_SHOVE_S, not sooner`, Math.abs(t - POSSESSION_SHOVE_S) < 0.35, `${t.toFixed(2)} ${said(w)}`);
    }
  }

  {
    // POSSESSION_SHOVE_DIST, by hand: no field is long enough to drive it in one straight line
    const { w, bs } = scene('2d', { n: 2, side: 'rear', x: -60, gap: 0 });
    const r = w.robots[0];
    const v = 80;
    r.vel = { x: v, y: 0 };
    let from = 0;
    for (let i = 0; i < 180 && warns(w, 'G407') === 0; i++) {
      for (const b of bs) b.vel = { x: v, y: 0 };
      r.pos.x += v * SIM_DT;
      for (const b of bs) b.pos.x += v * SIM_DT;
      updateBiobuzzPenalties(w, SIM_DT, new Map());
      w.time += SIM_DT;
      if (!from && cue(w) >= 5) from = r.pos.x;
    }
    check('G407 flat side: a fast shove is called on distance', warns(w, 'G407') === 1 && Math.abs(r.pos.x - from - POSSESSION_SHOVE_DIST) < 4, `${(r.pos.x - from).toFixed(0)} in ${said(w)}`);
  }

  /** the ladder alone: `n` aboard for `s` seconds, step by step */
  const ladder = (steps: [number, number][], patch?: number): World => {
    const w = field('2d', [{ id: 0, alliance: 'blue' }], patch);
    for (const [n, s] of steps) {
      w.robots[0].hopper = Array.from({ length: n }, () => 'yellow' as const);
      for (let i = 0; i < Math.max(1, Math.round(s / SIM_DT)); i++) {
        w.time += SIM_DT;
        updateBiobuzzPenalties(w, SIM_DT, new Map());
      }
    }
    return w;
  };
  const dip: [number, number][] = [[5, 1], [4, SIM_DT], [5, 1]];
  check('G407: a count that dips for a tick is the same time over, not the second', warns(ladder(dip), 'G407') === 1 && majors(ladder(dip), 'G407') === 0, said(ladder(dip)));

  climbChecks();

  /** THE LADDER (`SIM_PATCH` 30): a WARNING, then a MAJOR and a card for every time after it */
  function climbChecks(): void {
    const n5 = Array.from({ length: 5 }, () => 'yellow' as const);
    const near = (a: readonly number[], b: readonly number[]): boolean => a.length === b.length && a.every((t, i) => Math.abs(t - b[i]) < 1.5 * SIM_DT);
    const secs = (a: readonly number[]): string => a.map((t) => t.toFixed(2)).join(' ');
    /** step the engine by hand for `s` seconds; when each G407 MAJOR landed */
    const stand = (w: World, s: number): number[] => {
      const at: number[] = [];
      for (let i = 0; i < Math.round(s / SIM_DT); i++) {
        const was = majors(w, 'G407');
        w.time += SIM_DT;
        updateBiobuzzPenalties(w, SIM_DT, new Map());
        if (majors(w, 'G407') > was) at.push(w.time);
      }
      return at;
    };
    const holding = (n: number, w = field('2d', [{ id: 0, alliance: 'blue' }])): World => {
      w.robots[0].hopper = Array.from({ length: n }, () => 'yellow' as const);
      return w;
    };
    /** `w` with robot 0 already warned */
    const fouled = (w: World): World => {
      w.penalties.overFoul = { 0: w.time - 10 };
      return w;
    };
    /** what each time over drew, in order: W, M, Y, R */
    const drew = (w: World): string => lines(w, 'G407').map((l) => l[0]).join('');
    {
      // one dropped on a parked robot, already warned and full: its driver did nothing to get it, so the time still runs
      const w = fouled(field('3d', [{ id: 0, alliance: 'blue' }]));
      pose(w, 0, 0, 40, 0);
      w.robots[0].hopper = n5.slice(1);
      const b = put(w, '3d', 'yellow', 0, 40);
      b.state = { kind: 'flight', target: 'blue' };
      b.z = 30;
      const t = until(w, cmd({}), 3, () => cue(w) === 5);
      const took = until(w, cmd({}), 3, () => majors(w, 'G407') > 0);
      check('G407 ladder (3d): one that lands ON a robot already warned still has POSSESSION_TAKE_S to come off', t < 2 && Math.abs(took - POSSESSION_TAKE_S) < 0.1, `on it after ${t.toFixed(2)}, called ${took.toFixed(2)} later`);
    }
    {
      const w = holding(5);
      const steps: string[] = [];
      for (let i = 0; i < 5; i++) {
        stand(holding(5, w), 0.5);
        steps.push(drew(w));
        stand(holding(4, w), BB_CONTROL_REARM_S + 0.1);
      }
      check('G407: over once is a WARNING, again a MAJOR and a YELLOW CARD, again a MAJOR and a RED CARD, then MAJORs', steps.join(' ') === 'W WMY WMYMR WMYMRM WMYMRMM', steps.join(' '));
      check('G407: ...80 points, the score void from the third', w.match.scores.red.foulPoints === 80 && w.match.scores.blue.voided === true && w.penalties.carded[0] === 'red', `${w.match.scores.red.foulPoints} ${w.penalties.carded[0]}`);
    }
    {
      const w = holding(8);
      stand(w, 30);
      check('G407: eight never let go is the WARNING and nothing more', drew(w) === 'W', said(w));
      check('G407: ...and the line still says to let go', overLine(w, 0, 4) === 'HOLDING 8 · LET 4 GO', String(overLine(w, 0, 4)));
      holding(4, w);
      check('G407: letting go ends it', stand(w, 20).length === 0 && overLine(w, 0, 4) === null && w.penalties.over === undefined && Object.keys(w.biobuzz!.g407hold!).length === 0, said(w));
      check('G407: ...and a fifth picked up later is a MAJOR at once', stand(holding(5, w), SIM_DT).length === 1 && warns(w, 'G407') === 1, said(w));
    }
    {
      // a YELLOW CARD from another rule counts: the second time over is then the RED
      const w = holding(5);
      stand(w, 0.5);
      w.penalties.carded[0] = 'yellow';
      stand(holding(4, w), 2);
      stand(holding(5, w), 0.5);
      check('G407: a robot already on a YELLOW CARD goes to RED on its second time over', drew(w) === 'WMR', drew(w));
    }
    {
      const at = stand(holding(8, field('2d', [{ id: 0, alliance: 'blue' }], OVER_PATCH - 1)), 23.5);
      check('G407 replay: a world stamped one patch earlier draws one for all of it', near(at, [3]), secs(at));
    }
    {
      // the same alliance's other robot
      const w = holding(6, field('2d', [{ id: 0, alliance: 'blue' }, { id: 1, alliance: 'blue' }]));
      stand(w, 4);
      holding(0, w);
      const before = warns(w, 'G407');
      w.robots[1].hopper = [...n5];
      const at = stand(w, 2);
      check('G407: the robot beside it still has its own WARNING', before === 1 && warns(w, 'G407') === 2 && at.length === 0, said(w));
    }
    {
      const w = holding(8);
      w.match.phase = 'auto';
      stand(w, 4);
      w.match.phase = 'transition';
      const frozen = stand(w, 8);
      w.match.phase = 'teleop';
      const at = stand(w, 5.5);
      check('BREAK G407: five held over the break is the same time over', frozen.length === 0 && at.length === 0 && drew(w) === 'W', said(w));
    }
    {
      const w = holding(8);
      stand(w, 7);
      const copy = JSON.parse(JSON.stringify(w)) as World;
      const on = (x: World): number[] => [...stand(x, 3), ...stand(holding(4, x), 2), ...stand(holding(5, x), 3)];
      const [a, b] = [on(w), on(copy)];
      check('G407 once warned: a snapshot restored part way draws the same fouls', a.length === 1 && secs(a) === secs(b) && JSON.stringify(w.penalties) === JSON.stringify(copy.penalties), `${secs(a)} / ${secs(b)}`);
    }
    for (const physics of ['2d', '3d'] as const) {
      /** pushed at `v` in open floor until it is called: a slow one creeps under what the herd test sees */
      const called = (v: number, n = 1): World => {
        const { w } = scene(physics, { n });
        until(w, cmd({ driveY: v }), 6, () => warns(w, 'G407') > 0);
        return w;
      };
      {
        const runs = [0.2, 0.3, 0.5].map((v) => {
          const w = called(v);
          for (let i = 0; i < 2; i++) {
            drive(w, { 0: cmd({}) }, 1.5);
            drive(w, { 0: cmd({ driveY: v }) }, 0.8);
          }
          return w;
        });
        check(`G407 (${physics}): one push with two stops in it is one time over, though they roll on ahead at each`, runs.every((w) => drew(w) === 'W'), runs.map(said).join(' / '));
        const back = called(0.3);
        drive(back, { 0: cmd({ driveY: -0.4 }) }, 1.5);
        drive(back, { 0: cmd({ driveY: 0.3 }) }, 4);
        check(`G407 (${physics}): ...but backing off them is letting go, and taking one again is the next`, drew(back) === 'WMY', said(back));
      }
      {
        // one it never took, lying against its flank: that does not keep the time open
        const w = called(0.3);
        const r = w.robots[0];
        w.balls.length = 0;
        const beside = put(w, physics, 'yellow', r.pos.x, r.pos.y + footprintExtents(r.spec).half + BB_POLLEN_R + 0.5);
        drive(w, { 0: cmd({}) }, 2.5);
        put(w, physics, 'yellow', r.pos.x + footprintExtents(r.spec).front + BB_POLLEN_R + 1, r.pos.y);
        drive(w, { 0: cmd({ driveY: 0.4 }) }, 2);
        check(`G407 (${physics}): an unrelated one beside the robot does not hide the next time over`, drew(w) === 'WMY' && beside.state.kind === 'ground', said(w));
      }
      {
        /** `extra` at the intake of a full robot, taken along until it is called, then all four launched */
        const shoot = (extra: number, first?: (w: World) => void, stop = 0): World => {
          const { w } = scene(physics, { n: extra });
          const r = w.robots[0];
          r.aimAssist = false;
          for (let slot = 0; slot < 4; slot++) put(w, physics, 'yellow', r.pos.x, r.pos.y).state = { kind: 'held', robot: 0, slot, lx: 0, ly: 0, side: 0 };
          first?.(w);
          until(w, cmd({ driveY: 0.4 }), 4, () => lines(w, 'G407').length > 0);
          drive(w, { 0: cmd({}) }, stop);
          drive(w, { 0: cmd({ fire: true }) }, 3);
          return w;
        };
        const [five, six, braked, left, again] = [shoot(1), shoot(2), shoot(2, undefined, 0.3), shoot(2, undefined, 1.5), shoot(2, fouled)];
        check(`G407 shot (${physics}): launching with six on it is one MAJOR and a YELLOW CARD, with five nothing more`, drew(five) === 'W' && drew(six) === 'WMY' && six.robots[0].hopper.length === 0, [five, six].map(said).join(' / '));
        check(`G407 shot (${physics}): ...braking to shoot is still six, and stopping until they have rolled off is not`, drew(braked) === 'WMY' && drew(left) === 'W', [braked, left].map(said).join(' / '));
        check(`G407 shot (${physics}): ...and nothing more in a time over that drew its MAJOR already`, drew(again) === 'MY', said(again));
      }
      {
        const { w } = scene(physics);
        fouled(w);
        const t = until(w, cmd({ driveY: 0.4 }), 3, () => majors(w, 'G407') > 0);
        const fresh = scene(physics).w;
        const seen = until(fresh, cmd({ driveY: 0.4 }), 3, () => cue(fresh) === 5);
        check(`G407 once warned (${physics}): a fifth taken along is a MAJOR the moment it is controlled`, Math.abs(t - seen) < 2 * SIM_DT && warns(w, 'G407') === 0, `${t.toFixed(2)} s, controlled at ${seen.toFixed(2)} ${said(w)}`);
      }
      {
        // brushed: nosed into and left, clipped with a flank, and run into on a wall
        const poke = fouled(scene(physics, { n: 3 }).w);
        drive(poke, { 0: cmd({ driveY: 0.6 }) }, 0.25);
        drive(poke, { 0: cmd({ driveY: -0.6 }) }, 1);
        drive(poke, { 0: cmd({}) }, 4);
        const past = fouled(scene(physics, { n: 0 }).w);
        const e = footprintExtents(past.robots[0].spec);
        const b = put(past, physics, 'yellow', -30, 40 + e.half + BB_POLLEN_R - 0.5);
        drive(past, { 0: cmd({ driveY: 1 }) }, 1.3);
        const wall = fouled(scene(physics, { n: 0, x: 72 - e.front - 2 * BB_POLLEN_R - 1 }).w);
        for (const y of [37, 43]) put(wall, physics, 'yellow', 71 - BB_POLLEN_R, y);
        drive(wall, { 0: cmd({ driveY: 0.5 }) }, 1);
        const met = cue(wall) > 4;
        drive(wall, { 0: cmd({ driveY: -0.5 }) }, 1);
        const all3 = [poke, past, wall];
        check(`G407 once warned (${physics}): a full robot that pokes a pile, clips one in passing or runs into two on a wall draws nothing`, all3.every((w) => majors(w, 'G407') === 0) && Math.hypot(b.vel.x, b.vel.y) + Math.abs(b.pos.y - (40 + e.half + BB_POLLEN_R - 0.5)) > 0.1 && met, `${all3.map(said).join(' / ')} met=${met}`);
      }
      {
        const w = rammed(physics, 0, 1, fouled);
        check(`G407 once warned (${physics}): shoved onto three by an opponent draws nothing`, majors(w, 'G407') === 0 && w.robots[0].pos.x > 20, `x ${w.robots[0].pos.x.toFixed(0)} ${said(w)}`);
      }
    }
  }
}

/** THE AUTO-TO-TELEOP BREAK (`SIM_PATCH` 30): what was billed is remembered, what was being counted is not */
function breakChecks(check: Check): void {
  /** robot 0 in the last second of AUTO, stepped through the break to `s` seconds of TELEOP with no stick */
  const across = (set: (w: World) => void, s: number, patch?: number): World => {
    const w = field('2d', [{ id: 0, alliance: 'blue', spec: MIXED }], patch);
    pose(w, 0, -40, 40, 0);
    w.match.phase = 'auto';
    w.match.phaseTimeLeft = 1;
    set(w);
    for (let i = 0; i < 1200 && (w.match.phase as string) !== 'teleop'; i++) drive(w, { 0: cmd({}) }, SIM_DT);
    drive(w, { 0: cmd({}) }, s);
    return w;
  };
  const inFlower = (w: World): void => {
    const b = put(w, '2d', 'red', 0, 0);
    b.state = { kind: 'element', el: 'flower:F1' };
    w.biobuzz!.flowers[0].stack = [b.id];
  };
  const five = (w: World): void => void (w.robots[0].hopper = ['yellow', 'yellow', 'yellow', 'yellow', 'yellow']);
  const theirs = (w: World): void => {
    const b = put(w, '2d', 'red', -40, 40);
    b.state = { kind: 'held', robot: 0, slot: 0 };
    w.robots[0].hopper = ['red'];
  };
  const billed = (rule: string, n: number) => (w: World): boolean => w.match.phase === 'teleop' && lines(w, rule).length === n;
  const old = OVER_PATCH - 1;
  for (const [what, rule, set] of [['a NECTAR in a FLOWER', 'G410', inFlower], ['a pile', 'G407', five], ['an opponent NECTAR', 'G408', theirs]] as const) {
    const now = across(set, 1);
    const was = across(set, 1, old);
    check(`BREAK ${rule}: ${what} billed in AUTO is not billed again when TELEOP starts`, billed(rule, 1)(now), lines(now, rule).join(' | '));
    check(`BREAK ${rule} replay: ...and a world stamped one patch earlier still bills it twice`, lines(was, rule).length >= 2, lines(was, rule).join(' | '));
  }
  const kept = across(theirs, BB_MOMENTARY_S - 0.2);
  check('BREAK G408: the driver has all of BB_MOMENTARY_S of TELEOP to eject it', cards(kept, 'G408') === 0, lines(kept, 'G408').join(' | '));
  drive(kept, { 0: cmd({}) }, 0.5);
  check('BREAK G408: ...and the YELLOW CARD after that', cards(kept, 'G408') === 1 && warns(kept, 'G408') === 1, lines(kept, 'G408').join(' | '));

  // a pile herded up to the buzzer: every clock that was running starts over
  const w = field('2d', [{ id: 0, alliance: 'blue' }]);
  pose(w, 0, -58, 40, 0);
  const e = footprintExtents(w.robots[0].spec);
  for (let i = 0; i < 6; i++) put(w, '2d', 'yellow', -58 + e.front + BB_POLLEN_R + 1, 32 + i * 3.2);
  w.match.phase = 'auto';
  w.match.phaseTimeLeft = 3;
  drive(w, { 0: cmd({ driveY: 0.3 }) }, 2.9);
  const p = w.penalties;
  const ran = Object.keys(p.ballHold).length > 0 && p.over !== undefined;
  drive(w, { 0: cmd({}) }, 0.5);
  check('BREAK: the herd and grace clocks still running at the buzzer are cleared', ran && w.match.phase === 'transition' && !Object.keys(p.ballHold).length && !Object.keys(p.ballAnchor).length && p.over === undefined, JSON.stringify([ran, w.match.phase, p.ballHold, p.over]));
}

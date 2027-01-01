import { stampReplayRules } from '../../src/sim/replay';
import type { Alliance, Artifact, ArtifactColor, RobotCommand, RobotSpec, World } from '../../src/types';
import { POSSESSION_CONFIRM, SIM_DT } from '../../src/config';
import { createBiobuzzWorld } from '../../src/games/biobuzz/spawn';
import { biobuzzStep } from '../../src/games/biobuzz/step';
import { BB_NECTAR_R, BB_POLLEN_R } from '../../src/games/biobuzz/config';
import { type BbIntakeSpec } from '../../src/games/biobuzz/mechs';
import { bbMouths } from '../../src/games/biobuzz/robot';
import { BB_CONTROL_REARM_S, BB_MOMENTARY_S, BB_PLOW_S, BB_PLOW_SPEED, updateBiobuzzPenalties } from '../../src/games/biobuzz/penalties';
import { footprintExtents } from '../../src/sim/field';
import { intakeDown, type Check, cmd, setup } from './harness';

/** the patch that made a brief push of an opponent's NECTAR bulldozing (`bbPlow`) */
const BB_PLOW_PATCH = 25;
/** ...and the patch that gave G407's loose elements the same test (`bbPushed`) */
const BB_PLOW407_PATCH = 30;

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
    const five = push(undefined, ['blue', 'blue', 'blue', 'blue', 'blue'], BB_PLOW_S + 0.8);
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

  // ═══ G407 — the YELLOW CARD, and the third MOMENTARY five ═════════════════════════════════════
  {
    // a placed count: the hopper reads 5 for a short burst, then 4 — three times, each burst a
    // separate instance (out of control for longer than the re-arm window in between)
    const w = field('2d', [{ id: 0, alliance: 'blue' }]);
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
      // six herded across the floor for seven seconds: STRATEGIC by (A), the MAJOR — and the card
      const w = field(physics, [{ id: 0, alliance: 'blue' }], patch);
      pose(w, 0, -55, 40, 0);
      const e = footprintExtents(w.robots[0].spec);
      for (let i = 0; i < 6; i++) put(w, physics, 'yellow', -55 + e.front + BB_POLLEN_R + 1, 40 - 8 + i * 3.2);
      drive(w, { 0: cmd({ driveY: 1 }) }, 7);
      if (patch === undefined) {
        check(
          `G407 STRATEGIC (${physics}): six herded past MOMENTARY is a MAJOR and a YELLOW CARD, the card once`,
          majors(w, 'G407') >= 1 && cards(w, 'G407') === 1 && w.penalties.carded[0] === 'yellow',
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

  // ═══ G407 — BULLDOZING IS NOT CONTROL (`BB_PLOW407_PATCH`) ═════════════════════════════════════
  /**
   * As for G408 above: a scene that must draw nothing also has to have been COUNTED by the herd test, and
   * its replay half is the same scene one patch earlier, where it bills.
   */
  for (const physics of ['2d', '3d'] as const) {
    const X0 = -58;
    /** blue with `carried` POLLEN aboard and `n` more in a row across its bumper */
    const scene = (carried: number, n: number, patch?: number, x = X0, y = 40, deg = 0): { w: World; row: Artifact[] } => {
      const w = field(physics, [{ id: 0, alliance: 'blue' }], patch);
      const r = w.robots[0];
      r.hopper = Array.from({ length: carried }, () => 'yellow' as const);
      pose(w, 0, x, y, deg);
      const ahead = footprintExtents(r.spec).front + BB_POLLEN_R + 1;
      const row = Array.from({ length: n }, (_, i) => {
        const side = (i - (n - 1) / 2) * 3.1;
        return deg === 90 ? put(w, physics, 'yellow', x + side, y + ahead) : put(w, physics, 'yellow', x + ahead, y + side);
      });
      return { w, row };
    };
    /** drive a tick at a time; the longest herd-test hold seen, and when the first WARNING and MAJOR came */
    const run = (w: World, cmds: Record<number, RobotCommand>, s: number): { hold: number; warnAt: number; majorAt: number } => {
      const o = { hold: 0, warnAt: -1, majorAt: -1 };
      for (let i = 0; i < Math.round(s / SIM_DT); i++) {
        drive(w, cmds, SIM_DT);
        o.hold = Math.max(o.hold, ...Object.entries(w.penalties.ballHold).map(([k, t]) => (k.startsWith('0:') ? t : 0)));
        if (o.warnAt < 0 && warns(w, 'G407') > 0) o.warnAt = (i + 1) * SIM_DT;
        if (o.majorAt < 0 && majors(w, 'G407') > 0) o.majorAt = (i + 1) * SIM_DT;
      }
      return o;
    };
    const quiet = (w: World): boolean => lines(w, 'G407').length === 0;
    const said = (w: World): string => lines(w, 'G407').join(' | ') || 'nothing';
    const old = BB_PLOW407_PATCH - 1;

    {
      // THE REPORTED CASE, once and then twice more with a fresh POLLEN in the way each time
      const thrice = (patch?: number): { w: World; hold: number; far: number; one: string } => {
        const { w, row } = scene(4, 1, patch);
        const x0 = row[0].pos.x;
        let hold = 9;
        let far = 999;
        let one = '';
        for (let i = 0; i < 3; i++) {
          if (i > 0) {
            w.balls.length = 0;
            pose(w, 0, X0, 40, 0);
            put(w, physics, 'yellow', x0, 40);
          }
          const b = w.balls[0];
          hold = Math.min(hold, run(w, { 0: cmd({ driveY: 1 }) }, 1.6).hold);
          far = Math.min(far, b.pos.x - x0);
          if (i === 0) one = said(w);
          w.balls.length = 0;
          drive(w, { 0: cmd({}) }, 2);
        }
        return { w, hold, far, one };
      };
      const now = thrice();
      const was = thrice(old);
      check(`G407 bulldozing (${physics}): a FULL robot at FULL SPEED straight through one POLLEN draws nothing`, now.hold > 0.45 && now.far > 40 && now.one === 'nothing', `hold=${now.hold.toFixed(2)} moved=${now.far.toFixed(0)} ${now.one}`);
      check(`G407 bulldozing (${physics}): ...and nor do three of them in one match, which is no STRATEGIC`, quiet(now.w) && now.w.match.scores.red.foulPoints === 0 && now.w.penalties.carded[0] === undefined, said(now.w));
      check(`G407 replay (${physics}): ...where a world stamped one patch earlier warns each time, and the third is the MAJOR and the card`, warns(was.w, 'G407') === 3 && majors(was.w, 'G407') === 1 && cards(was.w, 'G407') === 1, said(was.w));
    }
    {
      // a LONG push of one, either side of the line
      const { w } = scene(4, 1);
      const o = run(w, { 0: cmd({ driveY: 0.32 }) }, 8);
      check(`G407 (${physics}): a FULL robot pushing one on for more than BB_PLOW_S warns ONCE, and no sooner`, o.warnAt > BB_PLOW_S && o.warnAt < BB_PLOW_S + 0.6 && warns(w, 'G407') === 1, `at ${o.warnAt.toFixed(2)} s ${said(w)}`);
      check(`G407 (${physics}): ...and five is not six, so however long it goes on it is a WARNING`, majors(w, 'G407') === 0 && cards(w, 'G407') === 0, said(w));
    }
    for (const carried of [0, 4]) {
      const { w } = scene(carried, 6);
      const o = run(w, { 0: cmd({ driveY: 0.5 }) }, 8);
      check(
        `G407 (${physics}): SIX shoved with ${carried} aboard warn once the push is long enough, and draw the MAJOR BB_MOMENTARY_S after that`,
        o.warnAt > BB_PLOW_S && Math.abs(o.majorAt - o.warnAt - BB_MOMENTARY_S) < 0.05 && warns(w, 'G407') === 1 && majors(w, 'G407') === 1 && cards(w, 'G407') === 1,
        `warned ${o.warnAt.toFixed(2)} s, MAJOR ${o.majorAt.toFixed(2)} s · ${said(w)}`,
      );
    }
    {
      // ...and the WARNING is worth something: let go inside the three seconds and there is no MAJOR
      const letGo = (patch?: number): World => {
        const { w } = scene(0, 6, patch);
        for (let i = 0; i < 300 && warns(w, 'G407') === 0; i++) drive(w, { 0: cmd({ driveY: 0.35 }) }, SIM_DT);
        drive(w, { 0: cmd({ driveY: 0.35 }) }, BB_MOMENTARY_S - 0.5);
        drive(w, { 0: cmd({ driveY: -0.6 }) }, 6);
        return w;
      };
      const now = letGo();
      const was = letGo(old);
      check(`G407 (${physics}): backing off after the WARNING and before BB_MOMENTARY_S is no MAJOR`, warns(now, 'G407') === 1 && majors(now, 'G407') === 0, said(now));
      check(`G407 replay (${physics}): ...where it used to bill with the robot gone`, majors(was, 'G407') === 1, said(was));
      check(`G407 (${physics}): ...and the push clocks are gone from the world once the robot has been gone a while`, (drive(now, { 0: cmd({}) }, 4), now.balls.length === 6 && now.biobuzz?.g407p === undefined), JSON.stringify(now.biobuzz?.g407p));
    }
    {
      // INTO YOUR OWN GARDEN: five at once count as they get there, well inside BB_PLOW_S
      const { w, row } = scene(0, 5, undefined, 57.5, 0, 90);
      const o = run(w, { 0: cmd({ driveY: 0.8 }) }, 2.4);
      const home = row.every((b) => b.pos.y + BB_POLLEN_R > 68.1);
      check(`G407 (${physics}): FIVE pushed into your own GARDEN are CONTROLLED when they get there`, home && o.warnAt > 0 && o.warnAt < BB_PLOW_S && warns(w, 'G407') === 1, `at ${o.warnAt.toFixed(2)} s y=${row[0].pos.y.toFixed(1)} ${said(w)}`);
      const four = scene(0, 4, undefined, 57.5, 0, 90);
      run(four.w, { 0: cmd({ driveY: 0.8 }) }, 2.4);
      check(`G407 (${physics}): ...and four are four, with no push clock opened for them`, quiet(four.w) && four.w.biobuzz?.g407p === undefined, said(four.w));
    }
    {
      // ...but one that was in there already has been taken nowhere
      const bump = (patch?: number): { w: World; hold: number } => {
        const w = field(physics, [{ id: 0, alliance: 'blue' }], patch);
        w.robots[0].hopper = ['yellow', 'yellow', 'yellow', 'yellow'];
        pose(w, 0, 36, 70.4 - footprintExtents(w.robots[0].spec).half, 0);
        put(w, physics, 'yellow', 48, 69);
        return { w, hold: run(w, { 0: cmd({ driveY: 0.4 }) }, 1.7).hold };
      };
      const now = bump();
      const was = bump(old);
      check(`G407 bulldozing (${physics}): a full robot bumping along a POLLEN that was in its GARDEN already draws nothing`, now.hold > 0.45 && quiet(now.w), `hold=${now.hold.toFixed(2)} ${said(now.w)}`);
      check(`G407 replay (${physics}): ...where it used to warn`, warns(was.w, 'G407') === 1, said(was.w));
    }
    {
      // TAPPING ONE ALONG: each push is brief and each break longer than the re-arm window
      const { w, row } = scene(4, 1);
      const at = { ...row[0].pos };
      let taps = 0;
      while (taps < 8 && quiet(w)) {
        pose(w, 0, X0, 40, 0);
        row[0].pos = { ...at };
        row[0].vel = { x: 0, y: 0 };
        drive(w, { 0: cmd({ driveY: 0.7 }) }, 1);
        pose(w, 0, X0, -40, 0);
        drive(w, { 0: cmd({}) }, BB_CONTROL_REARM_S + 0.5);
        taps++;
      }
      check(`G407 (${physics}): a full robot's repeated 1 s taps on one POLLEN add up to a WARNING`, taps >= 3 && taps <= 6 && warns(w, 'G407') === 1 && majors(w, 'G407') === 0, `taps=${taps} ${said(w)}`);
    }
    {
      // EXCESSIVE VELOCITY, placed as for G408: no standard robot can drive at the limit
      const at = (speed: number): World => {
        const { w, row } = scene(4, 1);
        drive(w, { 0: cmd({ driveY: 0.7 }) }, 0.95);
        w.robots[0].vel = { x: speed, y: 0 };
        row[0].vel = { x: speed, y: 0 };
        updateBiobuzzPenalties(w, SIM_DT, new Map());
        return w;
      };
      const under = at(BB_PLOW_SPEED - 5);
      const over = at(BB_PLOW_SPEED + 5);
      check(`G407 (${physics}): a brief push past BB_PLOW_SPEED counts, and one under it does not`, quiet(under) && warns(over, 'G407') === 1, `under: ${said(under)} · over: ${said(over)}`);
    }
    {
      // INTAKEN is not pushed: the fifth one in the hopper bills on the tick it is there
      const { w } = scene(4, 0);
      drive(w, { 0: cmd({}) }, 1);
      const before = quiet(w);
      w.robots[0].hopper.push('yellow');
      updateBiobuzzPenalties(w, SIM_DT, new Map());
      check(`G407 (${physics}): a fifth element in the HOPPER still warns on its first tick`, before && warns(w, 'G407') === 1, said(w));
    }
    {
      // G204: a parked full robot RAMMED the length of the field into six. Not its push, however long
      const ram = (patch?: number): { w: World; hold: number; x: number } => {
        const w = field(physics, [
          { id: 0, alliance: 'blue' },
          { id: 1, alliance: 'red' },
        ], patch);
        w.robots[0].hopper = ['yellow', 'yellow', 'yellow', 'yellow'];
        const e = footprintExtents(w.robots[0].spec);
        pose(w, 0, -42, 45, 0);
        pose(w, 1, -42 - e.rear - footprintExtents(w.robots[1].spec).front - 0.3, 45, 0);
        for (let i = 0; i < 6; i++) put(w, physics, 'yellow', -42 + e.front + BB_POLLEN_R + 0.5, 45 - 8 + i * 3.2);
        const hold = run(w, { 0: cmd({}), 1: cmd({ driveY: 0.35 }) }, 6).hold;
        return { w, hold, x: w.robots[0].pos.x };
      };
      const now = ram();
      const was = ram(old);
      check(`G407 G204 (${physics}): a full robot RAMMED into a pile of six by an opponent draws nothing, however long it lasts`, now.hold > BB_PLOW_S && quiet(now.w), `hold=${now.hold.toFixed(2)} x=${now.x.toFixed(0)} ${said(now.w)}`);
      check(`G407 replay (${physics}): ...where it used to draw the MAJOR and the card`, majors(was.w, 'G407') === 1 && cards(was.w, 'G407') === 1, said(was.w));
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
}

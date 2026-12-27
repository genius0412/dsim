import { stampReplayRules } from '../../src/sim/replay';
import type { Check } from './harness';
import { bbCoerce, cmd, intakeStaysDown, midDrive, mkWorld3dPair, setup } from './harness';
import { createBiobuzzWorld } from '../../src/games/biobuzz/spawn';
import { biobuzzStep } from '../../src/games/biobuzz/step';
import { step3d } from '../../src/games/biobuzz/sim3d/step3d';
import { chassis3dReachShapes, chassis3dSkirtShapes, import3dShapes } from '../../src/games/biobuzz/sim3d/bodies';
import { engineFor, robotBodyOf } from '../../src/games/biobuzz/sim3d/engineImpl';
import { createLightPredictor, probeFullReconcileMs } from '../../src/games/biobuzz/sim3d/predict';
import { bbAimHeading, bbMouths, bbPlacePointLocal, bbTurretRelease, bbTurretSolution, mouthAxes } from '../../src/games/biobuzz/robot';
import { bbAimTarget, bbCellSideOf, bbDumpShotEnters, bbPretendHive, bbTurretShotEnters } from '../../src/games/biobuzz/play';
import { hiveCellTarget } from '../../src/games/biobuzz/elements';
import {
  BB3_IMPORT_SKIRT_Z0,
  BB3_MOUTH_SLOT_Z,
  BB_FLOWERS,
  BB_HALF_X,
  BB_NECTAR_R,
  BB_PLACE_REACH,
  BB_POLLEN_R,
  BB_SIDE_ROLLER_OUT,
  BB_SIDE_ROLLER_PROTRUDE,
  BB_SIDE_ROLLER_R,
  bbLiftPlaceLocal,
  bbSideRollerY,
  PREDICT_FULL_BUDGET_MS,
} from '../../src/games/biobuzz/config';
import { polyFeature } from '../../src/sim/imported';
import { GROUP_TILES_BIT } from '../../src/games/biobuzz/sim3d/groups';
import { BB_G402_CROSS_IN, bbIntrusion } from '../../src/games/biobuzz/penalties';
import { bbImportMouths, bbSideRollerOffsets } from '../../src/games/biobuzz/importMech';
import { bbRampOnEdge } from '../../src/games/biobuzz/mechs';
import {
  SIDE_ROLLER_IMPORT,
  SIDE_ROLLER_IMPORT_BUILD,
  SIDE_ROLLER_IMPORT_CAD_WHEEL,
  SIDE_ROLLER_IMPORT_REAL_STOP_IN,
  SIDE_ROLLER_IMPORT_V7,
  SIDE_ROLLER_IMPORT_V7_BUILD,
} from './fixtures/sideRollerImport';
import { flowerDriveInTakes, pre6Scenes, stageFlowerDriveIn } from '../sideroller-pre6-scenes';
import { pre7Scenes } from '../flowerplate-pre7-scenes';
import { clipHalf } from '../../src/sim/importedMech';
import { isDeepStrictEqual } from 'node:util';
import { biobuzzZenithRobot } from '../../src/games/biobuzz/auto';
import { robotSchema } from '@horizon36596/zenith-schema';
import { WITHOUT_ZENITH, skippedWithoutZenith } from './zenith';
import { INTAKE_RAIL_T, SIM_DT } from '../../src/config';
import { rot } from '../../src/math';
import type { ImportedRobot, RobotSpec, RobotState, Vec2, World } from '../../src/types';

/**
 * IMPORTED ROBOTS IN BIOBUZZ — the mechanisms on a CAD hull (`importMech.ts`, `sim3d/bodies.ts`
 * `import3dShapes`; `docs/area/biobuzz.md` "Imported robots"). The sweeper takes through the
 * PLACED mouth and nowhere else, in 2D and 3D; 3D is built from the CAD height bands; the turret,
 * the dumper's lip and the Box Tube work from where they were placed. The cross-game checks
 * (reduces-to-standard, the editor API, the standard-robot digests) are in `scripts/smoke.ts`.
 */

/** an 18 × 16 robot with its front corners chamfered: a hull no box describes */
const OCT: ImportedRobot = {
  v: 1,
  id: 'a1a1a1a1a1a1a1a1',
  hull: [{ x: -8, y: -8 }, { x: 8, y: -8 }, { x: 10, y: -6 }, { x: 10, y: 6 }, { x: 8, y: 8 }, { x: -8, y: 8 }],
  heightIn: 14,
};
const SWEEP: Partial<RobotSpec> = { intakeMount: 'front', bbMech: { launcher: { kind: 'turret', mount: 'center', hoodDeg: 45 }, lift: null, intake: { kind: 'sweeper' } } };
const imported = (patch: Partial<RobotSpec>): RobotSpec => bbCoerce({ ...SWEEP, ...patch });

/** one robot facing +x, one POLLEN at `local` in its frame, every other loose element parked far */
function scene(physics: '2d' | '3d', imp: ImportedRobot, local: Vec2): { w: World; id: number } {
  const w = createBiobuzzWorld('free', 25, [setup(0, 'blue', { ...SWEEP, imported: imp })], undefined, physics);
  const r = w.robots[0];
  for (const b of w.balls) if (b.state.kind === 'held' && b.state.robot === r.id) b.state = { kind: 'ground' };
  r.hopper = [];
  const target = w.balls.find((b) => b.state.kind === 'ground')!;
  for (const b of w.balls) if (b !== target && b.state.kind === 'ground') b.pos = { x: 60, y: -60 };
  target.pos = { x: 0, y: 0 };
  target.vel = { x: 0, y: 0 };
  target.z = 0;
  target.vz = 0;
  r.heading = 0;
  r.pos = { x: -local.x, y: -local.y };
  r.vel = { x: 0, y: 0 };
  return { w, id: target.id };
}

export function importedChecks(check: Check): void {
  // ---- the sweeper takes through the placed mouth; the hull beside it is a hull ---------------
  {
    const imp: ImportedRobot = { ...OCT, mech: { intakes: [{ edge: 'front', from: -7, to: 1 }] } };
    const sp = imported({ imported: imp });
    const ax = mouthAxes(bbMouths(sp)[0], 0, 0);
    for (const physics of ['2d', '3d'] as const) {
      const go = (local: Vec2) => {
        const { w, id } = scene(physics, imp, local);
        const m = new Map([[0, cmd({ intake: true, driveY: 0.15 })]]);
        for (let t = 0; t < 90; t++) biobuzzStep(w, SIM_DT, m);
        const b = w.balls.find((x) => x.id === id)!;
        return { held: b.state.kind === 'held', b, r: w.robots[0] };
      };
      const inMouth = go({ x: ax.uOut + 1.6, y: ax.vc });
      const beside = go({ x: 10 + 1.6, y: 4.5 });
      const loc = rot({ x: beside.b.pos.x - beside.r.pos.x, y: beside.b.pos.y - beside.r.pos.y }, -beside.r.heading);
      const depth = polyFeature(sp.imported!.hull, loc).depth;
      check(
        `import ${physics}: a POLLEN on the placed (off-centre) mouth is taken; one in front of the hull beside it is pushed, never taken, never inside the hull`,
        inMouth.held && !beside.held && depth < -(BB_POLLEN_R - 0.3),
        `mouth v ${ax.vc} ± ${ax.half}; in ${inMouth.held}, beside ${beside.held} (depth ${depth.toFixed(2)})`,
      );
    }
  }

  // ---- G402: an import's depth is its frame's deepest point, not a box centred on its origin ----
  // (integration review 2026-10-02, finding 1). The origin is the wheelbase centre, so the hull
  // is off-centre: the old `length/2 × width/2` box billed a robot wholly on its own half and let
  // a long side cross unseen.
  {
    const LONG: ImportedRobot = { v: 1, id: 'b2b2b2b2b2b2b2b2', hull: [{ x: -6, y: -8 }, { x: 12, y: -8 }, { x: 12, y: 8 }, { x: -6, y: 8 }], heightIn: 14 };
    const ASYM: ImportedRobot = { v: 1, id: 'b3b3b3b3b3b3b3b3', hull: [{ x: -8, y: -4 }, { x: 8, y: -4 }, { x: 8, y: 9 }, { x: -8, y: 9 }], heightIn: 14 };
    for (const physics of ['2d', '3d'] as const) {
      // blue import facing +x, its 6-in REAR toward the line, hull min-x at 0.5 (own half); a
      // standard red robot drives into it in AUTO
      const w = createBiobuzzWorld('match', 8, [setup(0, 'blue', { ...SWEEP, imported: LONG }), setup(1, 'red', {})], undefined, physics);
      w.balls.length = 0;
      w.match.phase = 'auto';
      w.match.phaseTimeLeft = 25;
      w.match.preCountdown = undefined;
      const blue = w.robots[0];
      const red = w.robots[1];
      blue.heading = 0;
      blue.pos = { x: 6.5, y: 40 };
      red.heading = 0;
      red.pos = { x: -16, y: 40 };
      blue.vel = { x: 0, y: 0 };
      red.vel = { x: 0, y: 0 };
      const depth0 = bbIntrusion(blue);
      const ram = cmd({ driveY: 0.5, leftDrive: 0.5, rightDrive: 0.5 });
      const onBlue: string[] = [];
      const onRed: string[] = [];
      for (let t = 0; t < 90; t++) {
        w.events.length = 0;
        biobuzzStep(w, SIM_DT, new Map([[0, cmd({})], [1, ram]]));
        for (const e of w.events) {
          if (!/G402/.test(e)) continue;
          // the event names the BENEFICIARY: a foul on blue reads "RED +20"
          if (/RED \+/.test(e)) onBlue.push(`t${t}`);
          if (/BLUE \+/.test(e)) onRed.push(`t${t}`);
        }
      }
      check(
        `import ${physics}: G402 never bills an off-centre import wholly on its own half when it is rammed; the rammer that crossed is billed`,
        depth0 === 0 && onBlue.length === 0 && onRed.length > 0,
        `blue depth at rest ${depth0.toFixed(2)}, billed blue ${onBlue.join(',') || 'never'}, billed red ${onRed.join(',') || 'never'}`,
      );
    }
    // the other direction: a long FLANK toward the line. asymL turned to face +y puts its 9-in
    // left flank toward −x; at x = 6 it is 3 in over blue's line (the box said 6.5 − 6 = 0.5)
    const s = imported({ imported: ASYM });
    const r = { spec: s, alliance: 'blue', pos: { x: 6, y: 20 }, heading: Math.PI / 2 } as unknown as RobotState;
    const d = bbIntrusion(r);
    check(
      'import: G402 reads an import’s long flank across the line (depth = the deepest vertex of its frame), not a centred box',
      Math.abs(d - 3) < 1e-6 && d > BB_G402_CROSS_IN,
      `depth ${d.toFixed(4)} (cross threshold ${BB_G402_CROSS_IN})`,
    );
  }

  // ---- 3D LIGHT predictor: an import is clamped and separated by its HULL ---------------------
  // (integration review 2026-10-02, finding 4). LIGHT is the mode before the Auto probe finishes
  // and the fallback on a slow machine. It read `robotExtents`, a box with a SYMMETRIC flank, so
  // asymL (flanks 9 and 4) strafed into a wall was drawn 5 in off it, and 5.5 in off a robot it
  // pushed against. Measured against the authority, the import must do no worse than a standard
  // robot doing the same thing.
  {
    const ASYM: ImportedRobot = { v: 1, id: 'b3b3b3b3b3b3b3b3', hull: [{ x: -8, y: -4 }, { x: 8, y: -4 }, { x: 8, y: 9 }, { x: -8, y: 9 }], heightIn: 14 };
    const lightError = (imp: ImportedRobot | null, remoteAt: Vec2 | null): number => {
      const sp = imp ? { drivetrain: 'mecanum' as const, imported: imp } : { drivetrain: 'mecanum' as const, length: 16, width: 13 };
      const setups = [setup(0, 'blue', sp, 0)];
      if (remoteAt) setups.push(setup(1, 'blue', { drivetrain: 'tank', massLb: 42 }, 1));
      const w = midDrive('free', createBiobuzzWorld('free', 3, setups, undefined, '3d'));
      w.balls.length = 0;
      const r = w.robots[0];
      r.pos = remoteAt ? { x: 0, y: 0 } : { x: 0, y: -40 };
      r.heading = 0;
      r.vel = { x: 0, y: 0 };
      if (remoteAt) {
        w.robots[1].pos = { ...remoteAt };
        w.robots[1].heading = 0;
        w.robots[1].vel = { x: 0, y: 0 };
      }
      const strafe = cmd({ driveX: 1 }); // robot-centric: strafe RIGHT, toward −y
      const cmds = new Map([[0, strafe], [1, cmd({})]]);
      for (let t = 0; t < 30; t++) step3d(w, SIM_DT, cmds);
      const light = createLightPredictor(w, 0);
      light.reset(w, w.tick);
      let worst = 0;
      for (let t = 0; t < 80; t++) {
        step3d(w, SIM_DT, cmds);
        const p = light.step(strafe, new Map([[1, cmd({})]]));
        worst = Math.max(worst, Math.hypot(p.pos.x - r.pos.x, p.pos.y - r.pos.y));
      }
      return worst;
    };
    const wallImp = lightError(ASYM, null);
    const wallStd = lightError(null, null);
    check(
      'import 3D LIGHT: an asymmetric import strafed into a wall is predicted against it, within a standard robot’s error',
      wallImp <= wallStd + 0.05 && wallImp < 0.5,
      `worst error import ${wallImp.toFixed(2)} in, standard ${wallStd.toFixed(2)} in`,
    );
    const pushImp = lightError(ASYM, { x: 0, y: -24 });
    const pushStd = lightError(null, { x: 0, y: -24 });
    check(
      'import 3D LIGHT: ...and strafed into a parked robot it is separated by its hull, within a standard robot’s error',
      pushImp <= pushStd + 0.05 && pushImp < 1,
      `worst error import ${pushImp.toFixed(2)} in, standard ${pushStd.toFixed(2)} in`,
    );
  }

  // ---- the Zenith robot file: an import's hull box where it is, and its PLACED mouths ----------
  // (integration review 2026-10-02, finding 8). It wrote the hull's box with a symmetric flank
  // and the origin in its middle, and a mouth across the whole edge of that box.
  {
    const ASYM: ImportedRobot = {
      v: 1,
      id: 'b4b4b4b4b4b4b4b4',
      hull: [{ x: -8, y: -4 }, { x: 8, y: -4 }, { x: 8, y: 9 }, { x: -8, y: 9 }],
      heightIn: 14,
      mech: { intakes: [{ edge: 'front', from: -3, to: 5 }] },
    };
    const sp = imported({ imported: ASYM });
    const file = biobuzzZenithRobot(sp) as {
      footprint: { startIn: { lengthIn: number; widthIn: number }; centreOfRotationIn: { xIn: number; yIn: number } };
      mouths: { side: string; offsetIn: { xIn: number; yIn: number }; widthIn: number; depthIn: number }[];
    };
    const m = bbImportMouths(sp)[0];
    const fm = file.mouths[0];
    // "and it parses" is Zenith's own schema, so a clone without Zenith skips this one (zenith.ts)
    if (WITHOUT_ZENITH) skippedWithoutZenith('1 IMPORT check (the Zenith robot file parses)');
    else {
      const parsed = robotSchema.safeParse(file);
      check(
        'import: the Zenith robot file is the HULL’s box with the origin where it sits in it (16 × 13, the wheelbase 2.5 in off the middle), and it parses',
        parsed.success && file.footprint.startIn.lengthIn === 16 && file.footprint.startIn.widthIn === 13 && file.footprint.centreOfRotationIn.xIn === 0 && file.footprint.centreOfRotationIn.yIn === -2.5,
        JSON.stringify({ box: file.footprint.startIn, cor: file.footprint.centreOfRotationIn, ok: parsed.success }),
      );
    }
    check(
      'import: ...and its mouth is the PLACED one: on the placed span’s centre, its width, just inside the roller line',
      file.mouths.length === 1 && fm.side === 'FRONT' && Math.abs(fm.offsetIn.yIn - m.vc) < 1e-4 && Math.abs(fm.widthIn - 2 * m.half) < 1e-4 &&
        Math.abs(fm.offsetIn.xIn + fm.depthIn / 2 - m.uOut) < 1e-4 && m.vc !== 0,
      JSON.stringify({ mouth: fm, vc: m.vc, half: m.half, uOut: m.uOut }),
    );
  }

  // ---- 3D: the CAD bands are the height profile, not one prism to the top ---------------------
  {
    const low: ImportedRobot = { ...OCT, bands: [{ z0: 0, z1: 5, hull: OCT.hull }, { z0: 5, z1: 14, hull: [{ x: -8, y: -3 }, { x: -2, y: -3 }, { x: -2, y: 3 }, { x: -8, y: 3 }] }] };
    const drop = (imp: ImportedRobot) => {
      const { w, id } = scene('3d', imp, { x: -40, y: 0 });
      const r = w.robots[0];
      const b = w.balls.find((x) => x.id === id)!;
      const p = rot({ x: 5, y: 0 }, r.heading);
      b.pos = { x: r.pos.x + p.x, y: r.pos.y + p.y };
      b.state = { kind: 'flight', target: 'blue' };
      b.z = 20;
      b.vz = 0;
      const m = new Map([[0, cmd({})]]);
      let zMin = Infinity;
      for (let t = 0; t < 30; t++) {
        biobuzzStep(w, SIM_DT, m);
        zMin = Math.min(zMin, w.balls.find((x) => x.id === id)!.z);
      }
      return zMin;
    };
    const withBands = drop(low);
    const solid = drop({ ...OCT });
    check('import 3D: an element dropped over the LOW band falls past where a single 14-in prism stops it (non-vacuous)', withBands < 7 && solid > 13, `with bands lowest z ${withBands.toFixed(2)}, one prism ${solid.toFixed(2)}`);
    const shapes = import3dShapes(imported({ imported: low }), 14);
    check(
      'import 3D: the compound is prisms only (no archetype turret shape on top of the CAD), carved below the slot, a pocket filler per mouth plus the box foot, and the bands uncarved for the remote predictor',
      shapes.chassis.every((s) => s.shape === 'prism') &&
        shapes.pocket.length === 2 &&
        shapes.pocket.filter((s) => s.shape === 'prism').length === 1 &&
        shapes.remote.length === 2 &&
        shapes.chassis.length > shapes.remote.length,
      `${shapes.chassis.length} chassis, ${shapes.pocket.length} pocket, ${shapes.remote.length} remote`,
    );
  }

  importedSideRollerChecks(check);
  importedFlowerPlateChecks(check);
  importedSkirtChecks(check);
  importedFloorChecks(check);
  importedTwoEndChecks(check);

  // ---- launchers and the Box Tube work from where they were placed ---------------------------
  {
    const sp = bbCoerce({
      intakeMount: 'front',
      bbMech: { launcher: { kind: 'turret', mount: 'center', hoodDeg: 45 }, lift: { kind: 'vslide', mount: 'left' }, intake: { kind: 'sweeper' } },
      imported: { ...OCT, mech: { shooter: { x: -3, y: -2, z: 12.25 }, place: { x: 0, y: 5, z: 6 } } },
    });
    check('import: heightIn is the CAD height rounded up onto the dial, with no stow height', sp.heightIn === 14 && sp.stowHeightIn === undefined);
    const r = { spec: sp, pos: { x: 0, y: 0 }, heading: 0, vel: { x: 0, y: 0 }, angVel: 0, turretHeading: 0, bbTurretPitch: 0 } as unknown as RobotState;
    const rel = bbTurretRelease(r, 0, 100);
    check('import: the turret releases at the placed height at rest pitch', Math.abs(rel.z - 12.25) < 1e-9, `${rel.z}`);
    const p = bbPlacePointLocal(sp)!;
    const q = bbLiftPlaceLocal(sp)!;
    check('import: the Box Tube reaches BB_PLACE_REACH out of the hull from its placed base, the same in both copies', Math.abs(p.x) < 1e-9 && Math.abs(p.y - (8 + BB_PLACE_REACH)) < 1e-9 && p.x === q.x && p.y === q.y, JSON.stringify({ p, q }));
    const cell = hiveCellTarget('blue', 'north');
    const made = (patch: Partial<RobotSpec>) => {
      let n = 0;
      for (const [px, py] of [[cell.pos.x, cell.pos.y + 40], [cell.pos.x + 30, cell.pos.y + 30], [-40, 0], [40, 0], [0, 50]] as [number, number][]) {
        const w = createBiobuzzWorld('practice', 11, [setup(0, 'blue', { ...SWEEP, ...patch })]);
        const rr = w.robots[0];
        rr.pos = { x: px, y: py };
        rr.heading = 0.4;
        const t = bbAimTarget(w, rr);
        const sol = bbTurretSolution(rr, t, 0);
        if (!sol) continue;
        rr.turretHeading = sol.yaw;
        rr.bbTurretPitch = sol.pitch;
        if (sol.reachable && bbTurretShotEnters(bbPretendHive(w.biobuzz!.hives.blue, bbCellSideOf(t)), rr, 0, sol.speed, SIM_DT)) n++;
      }
      return n;
    };
    const std = made({});
    const imp = made({ imported: { ...OCT, mech: { shooter: { x: -3, y: -2, z: 12.25 } } } });
    check('import: a turret placed on the CAD solves and scores from the stands a standard turret does', imp === std && std >= 3, `standard ${std}/5, import ${imp}/5`);
    const dump = (patch: Partial<RobotSpec>, cluster: boolean) => {
      const w = createBiobuzzWorld('practice', 11, [setup(0, 'blue', { intakeMount: 'back', bbMech: { launcher: { kind: 'dumper', mount: 'front', hoodDeg: 50 }, lift: null, intake: { kind: 'sweeper' } }, ...patch })]);
      const rr = w.robots[0];
      rr.pos = { x: cell.pos.x, y: cell.pos.y + 32 };
      const t = bbAimTarget(w, rr);
      rr.heading = bbAimHeading(rr, t)!;
      while (rr.hopper.length < 4) rr.hopper.push('yellow');
      return bbDumpShotEnters(bbPretendHive(w.biobuzz!.hives.blue, bbCellSideOf(t)), rr, t, 4, cluster, SIM_DT);
    };
    for (const cluster of [false, true]) {
      check(
        `import: a ${cluster ? '3D catapult' : '2D'} dump from the placed lip goes in where a standard one does`,
        dump({}, cluster) && dump({ imported: { ...OCT, mech: { shooter: { x: 9.5, y: 0, z: 10 } } } }, cluster),
      );
    }
  }
}

/**
 * SIDE ROLLERS ON A REAL IMPORT, AT A FLOWER (`SIM_PATCH` 6; owner, 2026-10-04: "side rollers cant
 * actually intake from flower because of weird footprint ... on the biobuzz 3d gobilda mecanum").
 * The fixture is the descriptor the production editor saved for a vendor's mecanum starter bot
 * (`fixtures/sideRollerImport.ts`, numbers only). Before patch 6 its lowest 3D band (tiles to 5 in,
 * front = its rollers' front) met both FLOWER plates on their edge, the wheels stood 0.85 in short
 * of the bottom POLLEN, and 0 of 540 real drive-ins took one; 2D took 13 %, only when a yawed
 * corner swung a wheel in. `docs/area/biobuzz.md`, "IMPORTED ROBOTS".
 */
function importedSideRollerChecks(check: Check): void {
  const sp = bbCoerce(SIDE_ROLLER_IMPORT_BUILD);
  const ax = mouthAxes(bbMouths(sp)[0], sp.length / 2, sp.width / 2);
  const cad = SIDE_ROLLER_IMPORT_CAD_WHEEL;
  {
    const [l, r] = bbSideRollerOffsets(sp, ax);
    const [l5] = bbSideRollerOffsets(sp, ax, true);
    const u = ax.uOut + BB_SIDE_ROLLER_OUT;
    const depth = Math.min(...[l, -r].map((v) => polyFeature(SIDE_ROLLER_IMPORT.hull, { x: u, y: ax.vc + v }).depth));
    check(
      "import side rollers: each wheel sits in the hull's own front corner, on the CAD's own roller (axis within 0.15 in), where the standard rule put it over 1 in outboard",
      Math.abs(l - cad.y) < 0.15 && Math.abs(r - cad.y) < 0.15 && Math.abs(u - cad.x) < 0.15 && depth > BB_SIDE_ROLLER_R - 0.02 && l5 - cad.y > 1,
      `left ${l.toFixed(3)} right ${r.toFixed(3)} at u ${u.toFixed(3)}, ${depth.toFixed(3)} in inside the hull; CAD (${cad.x}, ±${cad.y}); before patch 6 ${l5.toFixed(3)}`,
    );
  }
  {
    // an import with square corners is placed by the standard rule, exactly
    const box: ImportedRobot = { v: 1, id: 'd4d4d4d4d4d4d4d4', hull: [{ x: -9, y: -8.5 }, { x: 9, y: -8.5 }, { x: 9, y: 8.5 }, { x: -9, y: 8.5 }], heightIn: 14 };
    const bs = bbCoerce({ ...SIDE_ROLLER_IMPORT_BUILD, imported: box });
    const bax = mouthAxes(bbMouths(bs)[0], 0, 0);
    const [l, r] = bbSideRollerOffsets(bs, bax);
    check('import side rollers: a hull with square corners keeps the standard wheel placement exactly', l === bbSideRollerY(bax.half) && r === l, `${l} ${r} vs ${bbSideRollerY(bax.half)}`);
  }
  {
    // past the roller line, inside the span, the 3D body is the two wheels and nothing else
    const h = sp.heightIn ?? 13;
    const past = (shapes: { cx: number; cy: number; pts?: Vec2[] }[]): number => {
      let x = -Infinity;
      for (const s of shapes) for (const q of s.pts ?? []) if (Math.abs(s.cy + q.y - ax.vc) < ax.half - 1e-6) x = Math.max(x, s.cx + q.x);
      return x;
    };
    const live = import3dShapes(sp, h);
    const old = import3dShapes(sp, h, true);
    const now = Math.max(past(live.chassis), past(live.pocket), past(live.remote));
    const was = Math.max(past(old.chassis), past(old.pocket), past(old.remote));
    const wheels = chassis3dReachShapes(sp, h, false);
    const wheelFront = Math.max(...wheels.map((s) => s.cx + s.hx));
    check(
      "import side rollers 3D: inside the span nothing of the body stands past the roller line, the wheels' front is the hull's front; before patch 6 the lowest band reached 1.4+ in past it",
      now <= ax.uOut + 1e-6 && was > ax.uOut + 1.4 && wheels.length === 2 && Math.abs(wheelFront - (ax.uOut + BB_SIDE_ROLLER_PROTRUDE)) < 1e-9,
      `body ${now.toFixed(3)} against the roller line ${ax.uOut.toFixed(3)}; before ${was.toFixed(3)}; wheel front ${wheelFront.toFixed(3)}`,
    );
  }
  {
    // REAL DRIVE-INS, the CAD roller lined up on the ring axis: every FLOWER, 0.8 in either side of
    // it, square and 10° skewed each way, full stick, intake held — 36 per engine
    for (const physics of ['2d', '3d'] as const) {
      let took = 0;
      let square = 0;
      let old = 0;
      const miss: string[] = [];
      for (let fi = 0; fi < BB_FLOWERS.length; fi++) {
        for (const delta of [-0.8, 0, 0.8]) {
          for (const yaw of [0, -10, 10]) {
            const side = fi % 2 === 0 ? 1 : -1;
            const { w, column } = stageFlowerDriveIn(undefined, physics, SIDE_ROLLER_IMPORT_BUILD, cad, fi, side, yaw, delta);
            const t = flowerDriveInTakes(w, column);
            if (t !== null) {
              took++;
              if (yaw === 0) square++;
            } else miss.push(`F${fi + 1} ${delta} ${yaw}°`);
            if (yaw === 0 && delta === 0) {
              const pre = stageFlowerDriveIn(5, physics, SIDE_ROLLER_IMPORT_BUILD, cad, fi, side, 0, 0);
              if (flowerDriveInTakes(pre.w, pre.column) !== null) old++;
            }
          }
        }
      }
      check(
        `import side rollers ${physics}: real drive-ins with the CAD roller lined up take the bottom POLLEN like a standard side-roller robot (every square approach, 33 of 36 or more)`,
        took >= 33 && square === 12,
        `${took}/36, square ${square}/12; missed ${miss.join(', ') || 'none'}`,
      );
      if (physics === '3d') {
        check('import side rollers 3d: ...and a replay recorded under patch 5 keeps the old geometry, where no square, dead-on approach takes one', old === 0, `${old}/4`);
      } else {
        console.log(`[smoke-bb import] 2d under patch 5: ${old}/4 square, dead-on approaches took a POLLEN`);
      }
    }
  }
  {
    // SIM_PATCH 6: the four scenes stepped as a replay recorded under patch 5 land on the pins the
    // code before the change produced (e5c3f6a8, measured 2026-10-04), and live none does
    // (the second number of each pin was re-taken 2026-12-25 on the code of 7968d0d2, with the fixture
    // naming the setpoint wheel the coercer used to fill in; every first number, the motion, is unmoved. The push scene once more for `SIM_PATCH` 21: the standard robot in it is
    // another shape over its deck)
    const PRE6: Record<string, string> = {
      bb2dFlower: 'held=1 stack=3 4137413556:3281130048',
      bb3dFlower: 'held=0 stack=4 868394184:1196675966',
      bb3dFlowerSkew: 'held=0 stack=4 1221431464:3263552894',
      bb3dPush: '2095391007:2186491928',
    };
    const old = pre6Scenes(5);
    const live = pre6Scenes(undefined);
    const bad = Object.keys(PRE6).filter((k) => old[k] !== PRE6[k]);
    check('SIM_PATCH 6: a replay recorded under patch 5 steps a side-roller import exactly as the code before the fix did (2D and 3D FLOWER drive-ins, a skewed one, a push into a robot)', bad.length === 0, bad.map((k) => `${k}: ${old[k]}`).join(' | '));
    check('SIM_PATCH 6: ...and live, every one of those scenes runs the new rules (none lands on its old pin)', Object.keys(PRE6).every((k) => live[k] !== PRE6[k]), JSON.stringify(live));
  }
}

/**
 * AN IMPORT REACHES INTO A FLOWER AS FAR AS ITS CAD DOES (`SIM_PATCH` 7; owner, 2026-10-04: "For the
 * gobilda biobuzz robot, I know i can get closer into the flower but it blocks me"). The real robot,
 * swept exactly into everything the 3D robot meets at a FLOWER, stops with its front 0.38 in short of
 * the ring axis, on the middle plate (`SIDE_ROLLER_IMPORT_REAL_STOP_IN`); the sim stopped it at 0.77.
 * The descriptor the importer writes now (`SIDE_ROLLER_IMPORT_V7`) gives the plate's heights a band of
 * their own and cuts each band back to the CAD between the side rollers (`bbImportClipReach`).
 */
function importedFlowerPlateChecks(check: Check): void {
  const sp = bbCoerce(SIDE_ROLLER_IMPORT_V7_BUILD);
  const h = sp.heightIn ?? 13;
  const m = bbImportMouths(sp)[0];
  {
    // inside the mouth, at the plate band's heights, the 3D body ends at the cut, not the roller line
    const band = SIDE_ROLLER_IMPORT_V7.bands!.find((b) => b.cuts?.some((c) => c.edge === 'front' && c.from < 0 && c.to > 0))!;
    const cut = band.cuts!.find((c) => c.edge === 'front' && c.from < 0 && c.to > 0)!;
    const reach = (shapes: { cx: number; cy: number; cz: number; hz: number; pts?: Vec2[] }[]): number => {
      let x = -Infinity;
      for (const s of shapes) {
        const z0 = s.cz + h / 2 - s.hz;
        const z1 = s.cz + h / 2 + s.hz;
        if (!s.pts || z1 <= band.z0 + 0.01 || z0 >= band.z1 - 0.01) continue;
        let q = s.pts.map((p) => ({ x: s.cx + p.x, y: s.cy + p.y }));
        q = clipHalf(clipHalf(q, 0, 1, cut.to - 0.01), 0, -1, -(cut.from + 0.01));
        for (const p of q) x = Math.max(x, p.x);
      }
      return x;
    };
    const live = import3dShapes(sp, h);
    const old = import3dShapes(sp, h, false, true);
    const now = Math.max(reach(live.chassis), reach(live.pocket), reach(live.remote));
    const was = Math.max(reach(old.chassis), reach(old.pocket), reach(old.remote));
    check(
      "import FLOWER plate 3D: between the side rollers, at the plate's heights, the body ends at the CAD's own front (the band's cut), 0.38 in behind the roller line it ended at before patch 7",
      Math.abs(now - cut.at) < 1e-6 && Math.abs(was - m.uOut) < 1e-6 && m.uOut - now > 0.3,
      `now ${now.toFixed(3)}, cut ${cut.at}, before ${was.toFixed(3)}, roller line ${m.uOut.toFixed(3)}`,
    );
    const stripped = bbCoerce({ ...SIDE_ROLLER_IMPORT_V7_BUILD, imported: { ...SIDE_ROLLER_IMPORT_V7, bands: SIDE_ROLLER_IMPORT_V7.bands!.map(({ z0, z1, hull }) => ({ z0, z1, hull })) } });
    check(
      'import FLOWER plate 3D: a replay recorded under patch 6 builds the bands as if they had no cuts',
      isDeepStrictEqual(old, import3dShapes(stripped, h, false, true)) && !isDeepStrictEqual(live, old),
    );
    // the floor band (0–1 in) is wholly under the mouth slot: nothing of it an element meets stands in
    // front of the face inside the span. Before patch 7 its top 0.1 in stayed whole, a bar across the
    // mouth at the POLLEN's height that the bottom POLLEN rode up onto (F2, 0.4 in or more off line)
    const floor = SIDE_ROLLER_IMPORT_V7.bands![0];
    const inMouth = (shapes: { cx: number; cy: number; cz: number; hz: number; pts?: Vec2[] }[]): number =>
      shapes.filter((s) => {
        const z1 = s.cz + h / 2 + s.hz;
        if (!s.pts || z1 > floor.z1 + 1e-6) return false;
        let q = s.pts.map((p) => ({ x: s.cx + p.x, y: s.cy + p.y }));
        q = clipHalf(clipHalf(clipHalf(q, 0, 1, m.vc + m.half - 0.75), 0, -1, -(m.vc - m.half + 0.75)), -1, 0, -(m.face + 0.05));
        return q.length >= 3;
      }).length;
    const oldLive = import3dShapes(sp, h, false, true);
    check(
      "import FLOWER plate 3D: a band wholly under the mouth slot is carved top to bottom (no bar across the mouth in front of the face); a patch-6 replay keeps its 0.1-in top",
      floor.z1 < 3 && inMouth(live.chassis) === 0 && inMouth(oldLive.chassis) > 0,
      `now ${inMouth(live.chassis)}, before ${inMouth(oldLive.chassis)}`,
    );
  }
  {
    // driven straight at every FLOWER, the front point (9.7, 0) on the ring axis
    const stop = (spec: Partial<RobotSpec>, fi: number): number => {
      const { w } = stageFlowerDriveIn(undefined, '3d', spec, { x: 9.7, y: 0 }, fi, 1, 0, 0);
      const f = BB_FLOWERS[fi];
      const r = w.robots[0];
      const cm = new Map([[0, cmd({ driveY: 0.6, leftDrive: 0.6, rightDrive: 0.6, intake: false })]]);
      let best = Infinity;
      for (let k = 0; k < 240; k++) {
        biobuzzStep(w, SIM_DT, cm);
        const c = Math.cos(r.heading);
        const s = Math.sin(r.heading);
        best = Math.min(best, (f.x - r.pos.x - 9.7 * c) * c + (f.y - r.pos.y - 9.7 * s) * s);
      }
      return best;
    };
    const now = BB_FLOWERS.map((_, fi) => stop(SIDE_ROLLER_IMPORT_V7_BUILD, fi));
    const was = BB_FLOWERS.map((_, fi) => stop(SIDE_ROLLER_IMPORT_BUILD, fi));
    const real = SIDE_ROLLER_IMPORT_REAL_STOP_IN;
    check(
      `import FLOWER plate 3D: driven straight in, it stops within 0.1 in of where the real CAD does (${real} in short of the axis) at every FLOWER; the descriptor from before stopped 0.7+`,
      now.every((d) => Math.abs(d - real) <= 0.1) && was.every((d) => d > 0.7),
      `now ${now.map((d) => d.toFixed(2)).join(' ')}; before ${was.map((d) => d.toFixed(2)).join(' ')}`,
    );
  }
  {
    // ...and its side rollers still take the bottom POLLEN on every square approach
    const cad = SIDE_ROLLER_IMPORT_CAD_WHEEL;
    let took = 0;
    const miss: string[] = [];
    for (let fi = 0; fi < BB_FLOWERS.length; fi++) {
      for (const delta of [-0.8, 0, 0.8]) {
        const side = fi % 2 === 0 ? 1 : -1;
        const { w, column } = stageFlowerDriveIn(undefined, '3d', SIDE_ROLLER_IMPORT_V7_BUILD, cad, fi, side, 0, delta);
        if (flowerDriveInTakes(w, column) !== null) took++;
        else miss.push(`F${fi + 1} ${delta}`);
      }
    }
    check('import FLOWER plate 3D: with the new bands the side rollers take the bottom POLLEN on every square drive-in, 0.8 in either side of the line too (12 of 12)', took === 12, `${took}/12; missed ${miss.join(', ') || 'none'}`);
  }
  {
    // SIM_PATCH 7: robots driven at a FLOWER's plate corner, stepped as a replay recorded under patch
    // 6, land on the pins the code before the change produced (square plates, uncut bands), and live
    // none does
    const PRE7: Record<string, string> = {
      importCorner: '4186992891:3297167288',
      importCornerOther: '1719389586:3725925316',
      standardCorner: '1245461433:3270241464',
      standardSquare: '3200283346:3163805968',
    };
    const old = pre7Scenes(6);
    const live = pre7Scenes(undefined);
    const bad = Object.keys(PRE7).filter((k) => old[k] !== PRE7[k]);
    check('SIM_PATCH 7: a replay recorded under patch 6 meets a FLOWER exactly as the code before the change did (an import and a standard robot, at a plate corner and square)', bad.length === 0, bad.map((k) => `${k}: ${old[k]}`).join(' | '));
    check('SIM_PATCH 7: ...and live, every one of those scenes meets the measured plate outline (none lands on its old pin)', Object.keys(PRE7).every((k) => live[k] !== PRE7[k]), JSON.stringify(live));
  }
}

/**
 * AN IMPORT PUSHES A NECTAR AWAY INSTEAD OF CLIMBING IT (`SIM_PATCH` 14; owner, 2026-11-06: "The robot
 * should not be able to get stuck on top of a nectar. It should just push it away because it has that
 * barrier that makes it so only pollen can get in"). The robot here is the common FTC layout: a frame
 * 2.25 in off the tiles over drive pods inset 2 in, a POLLEN-only sweeper across the front. Before the
 * patch the frame band's lower edge met a NECTAR above its centre and the robot rode up onto it and
 * stayed there; a NECTAR met at the mouth rolled in under the lintel to the face.
 */
/**
 * A ROBOT THAT TAKES IN AT BOTH ENDS, ITS FLOWER RAMP AT ONE (owner, 2026-11-06: "There are also two
 * intakes: front and back, but the back intake isnt even intaking anything"). The importer reads it as a
 * `frontback` mount with the ramp's span flagged (`ImportedMech.intakes[].ramp`); the sim builds the
 * ramp at that mouth alone (`bbRampOnEdge`), and the other takes in with its rollers.
 */
function importedTwoEndChecks(check: Check): void {
  const rect = (x: number, y: number): Vec2[] => [{ x: -x, y: -y }, { x, y: -y }, { x, y }, { x: -x, y }];
  const imp = (flag: boolean): ImportedRobot => ({
    v: 1,
    id: 'd4d4d4d4d4d4d4d4',
    hull: rect(9, 8),
    heightIn: 14,
    mech: { intakes: [{ edge: 'front', from: -7.5, to: 7.5, ...(flag ? { ramp: true } : {}) }, { edge: 'back', from: -7.5, to: 7.5 }] },
  });
  const spec = (flag: boolean): RobotSpec =>
    bbCoerce({ intakeMount: 'frontback', bbMech: { launcher: { kind: 'turret', mount: 'center', hoodDeg: 45 }, lift: null, intake: { kind: 'ramp' } }, imported: imp(flag) });
  const flagged = spec(true);
  const plain = spec(false);
  check(
    'two-ended import: the ramp flag survives coercion, and names the front mouth alone; with no flag every mouth of a ramp build has one, as before',
    flagged.imported!.mech!.intakes![0].ramp === true &&
      bbRampOnEdge(flagged, 'front') && !bbRampOnEdge(flagged, 'back') &&
      bbRampOnEdge(plain, 'front') && bbRampOnEdge(plain, 'back') &&
      !bbRampOnEdge(bbCoerce({ ...SWEEP, imported: imp(true) }), 'front'),
  );
  const h = flagged.heightIn ?? 14;
  const ramps = (sp: RobotSpec): number => chassis3dReachShapes(sp, h, true).filter((s) => s.ramp).length;
  check('two-ended import 3D: the settled ramp is built at the flagged mouth only (half the boxes of a ramp at both)', ramps(flagged) > 0 && ramps(flagged) * 2 === ramps(plain), `${ramps(flagged)} vs ${ramps(plain)}`);
  // REAL DRIVES: a loose POLLEN met by each end, intake held, in both engines
  const drive = (physics: '2d' | '3d', end: 'front' | 'back', y: number): number => {
    const w = createBiobuzzWorld('free', 25, [setup(0, 'blue', flagged)], undefined, physics);
    const r = w.robots[0];
    for (const b of w.balls) if (b.state.kind === 'held' && b.state.robot === r.id) b.state = { kind: 'ground' };
    r.hopper = [];
    const t = w.balls.find((b) => b.state.kind === 'ground' && b.color === 'yellow')!;
    for (const b of w.balls) if (b !== t && b.state.kind === 'ground') b.pos = { x: -60, y: 60 };
    Object.assign(t, { pos: { x: 20, y: -40 }, vel: { x: 0, y: 0 }, z: 0, vz: 0, state: { kind: 'ground' } });
    const dir = end === 'front' ? 1 : -1;
    r.heading = end === 'front' ? 0 : Math.PI;
    r.pos = { x: 20 - (9 + BB_POLLEN_R + 6), y: -40 - y };
    r.vel = { x: 0, y: 0 };
    r.angVel = 0;
    const m = new Map([[0, cmd({ driveY: 0.5 * dir, leftDrive: 0.5 * dir, rightDrive: 0.5 * dir, intake: true })]]);
    for (let i = 0; i < 180; i++) {
      biobuzzStep(w, SIM_DT, m);
      if (t.state.kind === 'held') return i;
    }
    return -1;
  };
  for (const physics of ['2d', '3d'] as const) {
    const rows: string[] = [];
    let all = true;
    for (const end of ['front', 'back'] as const) {
      for (const y of [0, 4, 7]) {
        const at = drive(physics, end, y);
        if (at < 0) all = false;
        rows.push(`${end} y${y}: ${at < 0 ? 'NO' : '@' + at}`);
      }
    }
    check(`two-ended import ${physics}: a loose POLLEN is taken at the front and at the back, across the roller out to 7 in`, all, rows.join(' · '));
  }
}

function importedSkirtChecks(check: Check): void {
  const rect = (x: number, y: number): Vec2[] => [{ x: -x, y: -y }, { x, y: -y }, { x, y }, { x: -x, y }];
  const pods = (frameZ: number): ImportedRobot => ({
    v: 1,
    id: 'c3c3c3c3c3c3c3c3',
    hull: rect(9, 8),
    heightIn: 14,
    mech: { intakes: [{ edge: 'front', from: -5, to: 5 }] },
    bands: [{ z0: 0, z1: frameZ, hull: rect(7, 6.5) }, { z0: frameZ, z1: 14, hull: rect(9, 8) }],
  });
  const spec = (frameZ: number, feed?: 'mixed'): RobotSpec =>
    bbCoerce({ ...SWEEP, bbMech: { ...SWEEP.bbMech!, intake: { kind: 'sweeper', ...(feed ? { feed } : {}) } }, imported: pods(frameZ) });
  const zOf = (s: { cz: number; hz: number }, h: number): [number, number] => [s.cz + h / 2 - s.hz, s.cz + h / 2 + s.hz];
  const zText = (s: { cz: number; hz: number }, h: number): string => zOf(s, h).map((z) => z.toFixed(2)).join('-');
  {
    const sp = spec(2.25);
    const h = sp.heightIn!;
    const m = bbImportMouths(sp)[0];
    const sk = import3dShapes(sp, h).skirt;
    const under = sk.filter((s) => s.meets === 'elements');
    const gate = sk.filter((s) => s.meets === 'nectar');
    const xMax = (s: { cx: number; pts?: Vec2[] }): number => Math.max(...(s.pts ?? []).map((p) => s.cx + p.x));
    const inSpan = (s: { cy: number; pts?: Vec2[] }, inset = 0): boolean => (s.pts ?? []).every((p) => Math.abs(s.cy + p.y - m.vc) <= m.half - inset + 1e-6);
    check(
      'import skirt 3D: under a frame band 2.25 in up (over an element centre, under a POLLEN top) a skirt meets elements from BB3_IMPORT_SKIRT_Z0 to the band, and none of it stands in the open mouth between the plates in front of the face',
      under.length > 0 &&
        under.every((s) => Math.abs(zOf(s, h)[0] - BB3_IMPORT_SKIRT_Z0) < 1e-6 && Math.abs(zOf(s, h)[1] - 2.25) < 1e-6) &&
        under.every((s) => !(inSpan(s, INTAKE_RAIL_T) && xMax(s) > m.face + 1e-6)),
      under.map((s) => `${zText(s, h)} x≤${xMax(s).toFixed(2)}`).join(' | '),
    );
    check(
      'import skirt 3D: a POLLEN-only mouth gets a NECTAR-only gate in its open strip, from the skirt bottom up to the slot, out to the roller line',
      gate.length > 0 &&
        gate.every((s) => inSpan(s)) &&
        Math.abs(Math.max(...gate.map(xMax)) - m.uOut) < 1e-6 &&
        gate.some((s) => Math.abs(zOf(s, h)[1] - BB3_MOUTH_SLOT_Z) < 1e-6) &&
        gate.every((s) => Math.abs(zOf(s, h)[0] - BB3_IMPORT_SKIRT_Z0) < 1e-6),
      gate.map((s) => `${zText(s, h)} x≤${xMax(s).toFixed(2)}`).join(' | '),
    );
    const mixed = import3dShapes(spec(2.25, 'mixed'), h).skirt;
    check(
      'import skirt 3D: a POLLEN + NECTAR feed takes NECTAR through its mouth, so it gets the skirt and no gate',
      mixed.length === under.length && mixed.every((s) => s.meets === 'elements'),
      `${mixed.length} pieces, ${mixed.filter((s) => s.meets === 'nectar').length} gate`,
    );
    const at = (z: number) => import3dShapes(spec(z), h).skirt;
    const high = at(3);
    const clear = at(2 * BB_NECTAR_R + 0.2);
    const low = at(1.2);
    check(
      'import skirt 3D: a band a POLLEN fits under skirts for a NECTAR alone; one a NECTAR fits under, or one below a POLLEN centre, gets no skirt (only the mouth gate)',
      high.some((s) => s.meets === 'nectar' && xMax(s) <= m.face + 1e-6 && Math.abs(zOf(s, h)[1] - 3) < 1e-6) &&
        high.every((s) => s.meets === 'nectar') &&
        clear.every((s) => s.meets === 'nectar' && inSpan(s)) &&
        low.every((s) => s.meets === 'nectar' && inSpan(s)),
      `3.0: ${high.length}, ${(2 * BB_NECTAR_R + 0.2).toFixed(1)}: ${clear.length}, 1.2: ${low.length}`,
    );
    check('import skirt 3D: a standard robot has no skirt', chassis3dSkirtShapes(bbCoerce(SWEEP), 14).length === 0);
    // the authority builds them only from patch 14: a replay recorded before builds none
    const count = (patch?: number): number => {
      const w = midDrive('free', createBiobuzzWorld('free', 25, [setup(0, 'blue', sp)], undefined, '3d'));
      if (patch !== undefined) stampReplayRules(w, [], patch);
      return robotBodyOf(engineFor(w), 0)!.numColliders();
    };
    const live = count();
    const was = count(13);
    check(
      "import skirt 3D: the live body carries the skirt and gate colliders and the box foot, a patch-13 replay's does not",
      live - was === sk.length + 1 && sk.length > 0,
      `live ${live}, patch 13 ${was}, skirt ${sk.length}`,
    );
  }
  // REAL DRIVES: a NECTAR (or a POLLEN) met by the back (the frame over the pods) or the front (the
  // POLLEN-only mouth), always travelling +x, in a world built live and as a patch-13 replay. In the
  // open a pushed element just rolls ahead under both; the climb came when it could not move, so the
  // back is driven at one PINNED against the field wall. Rammed there at full speed the import still
  // hops up to 0.05 in for a tick or two (the band's own lower edge, reached through the impact's deep
  // penetration) where the standard box does not, and it always comes back down to the tiles.
  const drive = (patch: number | undefined, nectar: boolean, end: 'front' | 'back', pinned: boolean, y: number, deg: number, stick: number, ticks: number) => {
    const w = midDrive('free', createBiobuzzWorld('free', 25, [setup(0, 'blue', spec(2.25))], undefined, '3d'));
    if (patch !== undefined) stampReplayRules(w, [], patch);
    const r = w.robots[0];
    for (const b of w.balls) if (b.state.kind === 'held' && b.state.robot === r.id) b.state = { kind: 'ground' };
    r.hopper = [];
    const t = w.balls.find((b) => b.state.kind === 'ground')!;
    for (const b of w.balls) if (b !== t && b.state.kind === 'ground') b.pos = { x: 60, y: -60 };
    const rad = nectar ? BB_NECTAR_R : BB_POLLEN_R;
    const at = pinned ? { x: BB_HALF_X - rad - 0.1, y: -40 } : { x: 0, y: 0 };
    Object.assign(t, { color: nectar ? 'blue' : 'yellow', r: rad, pos: at, vel: { x: 0, y: 0 }, z: 0, vz: 0, state: { kind: 'ground' } });
    const dir = end === 'front' ? 1 : -1;
    const a = (deg * Math.PI) / 180;
    r.heading = (end === 'front' ? 0 : Math.PI) + a;
    r.pos = { x: at.x - Math.cos(a) * (9 + rad + 6), y: at.y - y - Math.sin(a) * (9 + rad + 6) };
    r.vel = { x: 0, y: 0 };
    r.angVel = 0;
    const m = new Map([[0, cmd({ driveY: dir * stick, leftDrive: dir * stick, rightDrive: dir * stick })]]);
    let zMax = 0;
    let near = Infinity;
    for (let i = 0; i < ticks; i++) {
      biobuzzStep(w, SIM_DT, m);
      zMax = Math.max(zMax, r.z ?? 0);
      near = Math.min(near, t.pos.x - r.pos.x);
    }
    return { zMax, zEnd: r.z ?? 0, near };
  };
  {
    const rows: string[] = [];
    let liveWorst = 0;
    let liveEnd = 0;
    let wasEnd = 0;
    for (const nectar of [true, false]) {
      for (const y of [0, 3, 6]) {
        for (const stick of [0.6, 1]) {
          const live = drive(undefined, nectar, 'back', true, y, 20, stick, 120);
          liveWorst = Math.max(liveWorst, live.zMax);
          liveEnd = Math.max(liveEnd, live.zEnd);
          if (nectar) wasEnd = Math.max(wasEnd, drive(13, nectar, 'back', true, y, 20, stick, 120).zEnd);
          rows.push(`${nectar ? 'N' : 'P'} y${y} s${stick} ${live.zMax.toFixed(2)}`);
        }
      }
    }
    check(
      'import skirt 3D: backed at 20° into a NECTAR or a POLLEN pinned against the wall, the frame-over-pods import stays on the tiles; a patch-13 replay ends up on top of the NECTAR',
      liveWorst < 0.1 && liveEnd < 0.01 && wasEnd > 0.3,
      `live worst ${liveWorst.toFixed(3)} in, resting ${liveEnd.toFixed(3)}; patch 13 resting ${wasEnd.toFixed(2)} · ${rows.join(' ')}`,
    );
  }
  {
    const live = drive(undefined, true, 'front', false, 0, 0, 0.6, 30);
    const was = drive(13, true, 'front', false, 0, 0, 0.6, 30);
    check(
      "import skirt 3D: a NECTAR met by the POLLEN-only mouth is pushed from the roller line (9 in), within the impact's own 0.4-in give, and never rolls in; a patch-13 replay lets it in under the lintel",
      live.near > 9 + BB_NECTAR_R - 0.4 && live.zMax < 0.05 && was.near < 9,
      `nearest centre ${live.near.toFixed(2)} in ahead (patch 13 ${was.near.toFixed(2)})`,
    );
  }
}

/**
 * AN IMPORT MEETS THE TILES THROUGH ONE BOX FOOT (`GROUP_TILES_BIT`, `groups.ts`). The floor is one
 * 2000-in cuboid; Rapier met a convex hull or a cylinder against it through its general convex path,
 * which now and then returned a contact that was not there and threw the robot up to 0.47 in. The
 * synthetic robots here: drive pods narrower than the frame, a mouth as wide as the frame (the thin
 * carve plates were the worst prisms), one with a ramp at each end and one with side rollers.
 */
function importedFloorChecks(check: Check): void {
  const rect = (x: number, y: number): Vec2[] => [{ x: -x, y: -y }, { x, y: -y }, { x, y }, { x: -x, y }];
  const imp: ImportedRobot = {
    v: 1,
    id: 'f1f1f1f1f1f1f1f1',
    hull: rect(9, 8.5),
    heightIn: 15,
    mech: { intakes: [{ edge: 'front', from: -8.3, to: 8.3 }, { edge: 'back', from: -8.3, to: 8.3 }] },
    bands: [
      { z0: 0, z1: 2.5, hull: rect(6.5, 8) },
      { z0: 2.5, z1: 4, hull: rect(9, 8.5) },
      { z0: 4, z1: 15, hull: rect(8.5, 8.5) },
    ],
  };
  const spec = bbCoerce({
    drivetrain: 'mecanum',
    driveRpm: 312,
    intakeMount: 'frontback',
    bbMech: { launcher: { kind: 'turret', mount: 'center', hoodDeg: 75 }, lift: null, intake: { kind: 'ramp' } },
    imported: imp,
  });
  const side = (kind: 'siderollers' | 'sweeper'): RobotSpec =>
    bbCoerce({
      drivetrain: 'mecanum',
      driveRpm: 312,
      intakeMount: 'front',
      bbMech: { launcher: { kind: 'fixed', mount: 'back', hoodDeg: 68 }, lift: null, intake: { kind } },
      imported: {
        v: 1,
        id: 'f2f2f2f2f2f2f2f2',
        hull: rect(9, 8.5),
        heightIn: 14,
        mech: { intakes: [{ edge: 'front', from: -7.5, to: 7.5 }] },
        bands: [
          { z0: 0, z1: 1, hull: rect(8, 8) },
          { z0: 1, z1: 3.8, hull: rect(9, 8.5) },
          { z0: 3.9, z1: 14, hull: rect(8.5, 8.5) },
        ],
      },
    });
  const h = spec.heightIn!;
  {
    // the live bodies (`SIM_PATCH` 15): an import's prisms and side-roller wheels leave the tiles out,
    // its foot does not; a STANDARD robot keeps its boxes on them and takes its wheels off. A replay
    // stamped 14 keeps every collider of both on the tiles, and builds no foot.
    const tileColliders = (s: RobotSpec | undefined, patch?: number) => {
      const w = midDrive('free', createBiobuzzWorld('free', 25, [setup(0, 'blue', s)], undefined, '3d'));
      if (patch !== undefined) {
        stampReplayRules(w, [], patch);
        biobuzzStep(w, SIM_DT, new Map([[0, cmd({})]]));
      }
      const body = robotBodyOf(engineFor(w), 0)!;
      const out: { box: boolean; cyl: boolean; skin: number; meets: boolean }[] = [];
      for (let c = 0; c < body.numColliders(); c++) {
        const col = body.collider(c);
        out.push({ box: col.shapeType() === 1, cyl: col.shapeType() === 10, skin: col.contactSkin(), meets: (col.collisionGroups() & GROUP_TILES_BIT) !== 0 });
      }
      return out;
    };
    const stdSpec = bbCoerce({ bbMech: { launcher: { kind: 'fixed', mount: 'back', hoodDeg: 68 }, lift: null, intake: { kind: 'siderollers' } } });
    const ramp = tileColliders(spec);
    const rollers = tileColliders(side('siderollers'));
    const std = tileColliders(stdSpec);
    const std14 = tileColliders(stdSpec, 14);
    const rollers14 = tileColliders(side('siderollers'), 14);
    const s = import3dShapes(spec, h);
    const feet = s.pocket.filter((x) => x.shape === undefined);
    const foot = feet[0];
    const corners = foot ? [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([a, b]) => ({ x: foot.cx + a * foot.hx, y: foot.cy + b * foot.hy })) : [];
    const onTiles = (l: { box: boolean; meets: boolean }[]) => l.filter((x) => x.meets);
    const wheels = std.filter((x) => x.cyl);
    // an import's skirts meet elements only (`GROUP_SKIRT`), so never the tiles, at any patch
    const skirts = chassis3dSkirtShapes(side('siderollers'), 14).length;
    check(
      'import tiles 3D: an import meets the tiles through one box foot inside its lowest band; every prism and side-roller wheel leaves them out',
      feet.length === 1 &&
        corners.every((c) => polyFeature(imp.bands![0].hull, c).depth >= 0) &&
        onTiles(ramp).length === 1 &&
        onTiles(ramp)[0].box &&
        onTiles(rollers).length === 1 &&
        onTiles(rollers)[0].box &&
        rollers.length > onTiles(rollers).length + 2,
      `ramp import ${onTiles(ramp).length}/${ramp.length} on the tiles, side-roller import ${onTiles(rollers).length}/${rollers.length}` +
        (foot ? `, foot ${(2 * foot.hx).toFixed(2)} × ${(2 * foot.hy).toFixed(2)} in` : ''),
    );
    check(
      'tiles 3D (patch 15): a standard side-roller robot keeps every box on the tiles, takes every cylinder off them, and each cylinder has a contact skin; a replay stamped 14 keeps every collider of it and every non-skirt collider of an import on the tiles, cylinders unskinned, no foot',
      wheels.length >= 2 &&
        wheels.every((x) => !x.meets && x.skin > 0.1) &&
        std.filter((x) => x.box).every((x) => x.meets) &&
        std.filter((x) => !x.box && !x.cyl).length === 1 && // the upper body, a rounded box off the tiles by its height
        std14.every((x) => x.meets) &&
        std14.filter((x) => x.cyl).every((x) => x.skin === 0) &&
        skirts > 0 &&
        onTiles(rollers14).length === rollers14.length - skirts &&
        rollers14.length === rollers.length - 1,
      `standard: ${onTiles(std).length}/${std.length} on the tiles, cylinder skins ${wheels.map((x) => x.skin.toFixed(3)).join('/')}; at 14: standard ${onTiles(std14).length}/${std14.length}, import ${onTiles(rollers14).length}/${rollers14.length} with ${skirts} skirts (live ${rollers.length})`,
    );
  }
  // REAL DRIVES on empty tiles, intake running and not, three lanes clear of every static, three passes each way.
  // Square to the field it rarely shows; at 30° and 45° these lanes lifted it 0.6-0.9 in before the foot.
  let zMax = 0;
  let tilted = 0;
  let worst = 0;
  for (const [x0, y0, deg] of [[-50, 0, 30], [-45, -45, 30], [-50, 0, 45]] as const) {
    for (const auto of [true, false]) {
      const su = setup(0, 'blue', spec);
      su.assists = { ...su.assists, autoIntake: auto };
      const w = midDrive('free', createBiobuzzWorld('free', 25, [su], undefined, '3d'));
      w.balls.length = 0;
      const r = w.robots[0];
      r.hopper = [];
      r.pos = { x: x0, y: y0 };
      r.heading = (deg * Math.PI) / 180;
      const eng = engineFor(w);
      const body = robotBodyOf(eng, 0)!;
      for (let k = 0; k < 6; k++) {
        const dir = k % 2 ? -1 : 1;
        const m = new Map([[0, cmd({ driveY: dir, leftDrive: dir, rightDrive: dir })]]);
        for (let i = 0; i < 100; i++) {
          biobuzzStep(w, SIM_DT, m);
          zMax = Math.max(zMax, r.z ?? 0);
          for (let c = 0; c < body.numColliders(); c++) {
            const col = body.collider(c);
            eng.world3d.contactPairsWith(col, (o) => {
              // the floor: the one static cuboid wider than the field
              if (o.parent()?.isFixed() !== true || (o.halfExtents()?.x ?? 0) < 500) return;
              eng.world3d.contactPair(col, o, (man) => {
                if (man.numContacts() === 0) return;
                const off = (Math.acos(Math.min(1, Math.abs(man.normal().z))) * 180) / Math.PI;
                worst = Math.max(worst, off);
                if (off > 1) tilted++;
              });
            });
          }
        }
      }
    }
  }
  check(
    'import floor 3D: driven back and forth on empty tiles (three lanes, intake running and not), the import never leaves the tiles and every floor contact is vertical',
    zMax < 0.02 && tilted === 0,
    `z max ${zMax.toFixed(3)} in, ${tilted} floor contacts more than 1° off vertical (worst ${worst.toFixed(1)}°)`,
  );
  {
    // A SIDE-ROLLER WHEEL ON THE TILES: seeded random driving with every element in play. Before the
    // tiles rule this run threw the side-roller import 0.47 in at tick 7661, its wheel 0.5 in clear
    // of the tiles reading a floor contact hundreds of inches off the field. A replay stamped 14
    // keeps the old floor, so the same run still throws it there.
    const drive = (patch?: number): number => {
      let seed = 1000 + 7919;
      const rnd = (): number => {
        seed = (seed * 1103515245 + 12345) & 0x7fffffff;
        return seed / 0x7fffffff;
      };
      const w = midDrive('free', createBiobuzzWorld('free', 26, [setup(0, 'blue', side('siderollers'))], undefined, '3d'));
      if (patch !== undefined) stampReplayRules(w, [], patch);
      const r = w.robots[0];
      r.pos = { x: rnd() * 100 - 50, y: rnd() * 100 - 50 };
      r.heading = rnd() * 6.28;
      let c = cmd({});
      let z = 0;
      for (let i = 0; i < 7700; i++) {
        if (i % 45 === 0) {
          const f = rnd() * 2 - 1;
          const s = rnd() * 2 - 1;
          const t = rnd() < 0.3 ? rnd() * 2 - 1 : 0;
          const k = rnd() < 0.5 ? 1 : 0.6;
          c = cmd({ driveY: f * k, driveX: s * k, rotate: t, intake: rnd() < 0.5, leftDrive: f - t, rightDrive: f + t });
        }
        biobuzzStep(w, SIM_DT, new Map([[0, c]]));
        z = Math.max(z, r.z ?? 0);
      }
      return z;
    };
    const z = drive();
    const z14 = drive(14);
    check(
      'import tiles 3D: a side-roller import driven at random for 2 min with every element in play never leaves the tiles by 0.1 in; the replay stamped 14 still pops',
      z < 0.1 && z14 > 0.3,
      `z max ${z.toFixed(3)} in, at 14 ${z14.toFixed(3)} in`,
    );
  }
  {
    // THE SAME FLOOR FAULT ON A STANDARD SIDE-ROLLER ROBOT (`SIM_PATCH` 15): seeded random driving with
    // every element in play. Its wheel, an inch clear of the tiles, read a floor contact inches deep at a point
    // far off the field and threw the robot. (`SIM_PATCH` 21 moved the shooter this seed was found with, so it is
    // another seed now: at 14 it is thrown 0.19 in at tick 1481.)
    const drive = (patch?: number): number => {
      let seed = 1000 + 28 * 7919;
      const rnd = (): number => {
        seed = (seed * 1103515245 + 12345) & 0x7fffffff;
        return seed / 0x7fffffff;
      };
      const sp = bbCoerce({ drivetrain: 'mecanum', driveRpm: 312, bbMech: { launcher: { kind: 'fixed', mount: 'back', hoodDeg: 68 }, lift: null, intake: { kind: 'siderollers' } } });
      // (kept down, so both runs take the path this seed was found on)
      const w = intakeStaysDown(createBiobuzzWorld('free', 46, [setup(0, 'blue', sp)], undefined, '3d'));
      if (patch !== undefined) stampReplayRules(w, [], patch);
      const r = w.robots[0];
      r.pos = { x: rnd() * 100 - 50, y: rnd() * 100 - 50 };
      r.heading = rnd() * 6.28;
      let c = cmd({});
      let z = 0;
      for (let i = 0; i < 1500; i++) {
        if (i % 45 === 0) {
          const f = rnd() * 2 - 1;
          const s = rnd() * 2 - 1;
          const t = rnd() < 0.3 ? rnd() * 2 - 1 : 0;
          const k = rnd() < 0.5 ? 1 : 0.6;
          c = cmd({ driveY: f * k, driveX: s * k, rotate: t, intake: rnd() < 0.5, leftDrive: f - t, rightDrive: f + t });
        }
        biobuzzStep(w, SIM_DT, new Map([[0, c]]));
        z = Math.max(z, r.z ?? 0);
      }
      return z;
    };
    const z = drive();
    const z14 = drive(14);
    check(
      'tiles 3D (patch 15): a standard side-roller robot driven at random with every element in play stays on the tiles where its wheel used to read a false floor contact; the replay stamped 14 still pops',
      z < 0.05 && z14 > 0.15,
      `z max ${z.toFixed(3)} in, at 14 ${z14.toFixed(3)} in`,
    );
  }
  {
    // THE WHEEL WEDGE (`SIM_PATCH` 15, `cylinderDesc`): a standard side-roller robot driven at full
    // speed along the hive's leaning leg (set down at the barrier's end, moved clear by the fit). Its
    // wheel rests on the leg at zero distance; without a contact
    // skin Rapier then returned that contact REVERSED and 2.2 in deep, and the robot was thrown up
    // 0.17 in and kicked 21 in/s sideways. With the skin the resting contact is a positive distance.
    const ram = (patch?: number): { z: number; kick: number } => {
      const sp = bbCoerce({ drivetrain: 'mecanum', driveRpm: 312, intakeMount: 'front', bbMech: { launcher: { kind: 'fixed', mount: 'back', hoodDeg: 68 }, lift: null, intake: { kind: 'siderollers' } } });
      const w = midDrive('free', createBiobuzzWorld('free', 25, [setup(0, 'blue', sp)], undefined, '3d'));
      if (patch !== undefined) stampReplayRules(w, [], patch);
      w.balls.length = 0;
      const r = w.robots[0];
      r.hopper = [];
      // 32 in short of the barrier's end, heading for it (the probe's own arithmetic, kept exact)
      const a = (272 * Math.PI) / 180;
      r.pos = { x: -23.4 + 32 * Math.cos(a), y: 18.4 + 32 * Math.sin(a) };
      r.heading = Math.atan2(18.4 - r.pos.y, -23.4 - r.pos.x);
      biobuzzStep(w, SIM_DT, new Map([[0, cmd({})]]));
      const m = new Map([[0, cmd({ driveY: 1, leftDrive: 1, rightDrive: 1 })]]);
      let z = 0;
      let kick = 0;
      let pv = { ...r.vel };
      for (let i = 0; i < 110; i++) {
        biobuzzStep(w, SIM_DT, m);
        z = Math.max(z, r.z ?? 0);
        if (i > 1 && Math.hypot(r.vel.x, r.vel.y) > Math.hypot(pv.x, pv.y) + 4) kick = Math.max(kick, Math.hypot(r.vel.x - pv.x, r.vel.y - pv.y));
        pv = { ...r.vel };
      }
      return { z, kick };
    };
    const live = ram();
    const old = ram(14);
    check(
      'wheel wedge 3D (patch 15): a standard side-roller robot rammed past the hive leg stays on the tiles with no sideways kick; the replay stamped 14 is still thrown',
      live.z < 0.05 && live.kick < 8 && old.z > 0.12 && old.kick > 12,
      `z max ${live.z.toFixed(3)} in, kick ${live.kick.toFixed(1)} in/s; at 14 ${old.z.toFixed(3)} in, ${old.kick.toFixed(1)} in/s`,
    );
  }
  {
    // A LOWEST BAND THINNER THAN THE FOOT'S NOMINAL SIZE: the foot shrinks to stay inside its outline
    const thin = rect(9, 0.1);
    const sp = bbCoerce({
      drivetrain: 'mecanum',
      driveRpm: 312,
      intakeMount: 'front',
      bbMech: { launcher: { kind: 'fixed', mount: 'back', hoodDeg: 68 }, lift: null, intake: { kind: 'sweeper' } },
      imported: {
        v: 1,
        id: 'f3f3f3f3f3f3f3f3',
        hull: rect(9, 8.5),
        heightIn: 15,
        mech: { intakes: [{ edge: 'front', from: -7.5, to: 7.5 }] },
        bands: [
          { z0: 0, z1: 1.5, hull: thin },
          { z0: 1.5, z1: 4, hull: rect(9, 8.5) },
          { z0: 4, z1: 15, hull: rect(8.5, 8.5) },
        ],
      },
    });
    const foot = import3dShapes(sp, sp.heightIn!).pocket.find((x) => x.shape === undefined);
    const inside = !!foot && [[1, 1], [-1, 1], [-1, -1], [1, -1]].every(([a, b]) => polyFeature(thin, { x: foot.cx + a * foot.hx, y: foot.cy + b * foot.hy }).depth >= -1e-9);
    const w = midDrive('free', createBiobuzzWorld('free', 27, [setup(0, 'blue', sp)], undefined, '3d'));
    w.balls.length = 0;
    const p0 = { ...w.robots[0].pos };
    let z = 0;
    for (let i = 0; i < 300; i++) {
      biobuzzStep(w, SIM_DT, new Map([[0, cmd({ driveY: i < 200 ? 1 : 0, leftDrive: i < 200 ? 1 : 0, rightDrive: i < 200 ? 1 : 0 })]]));
      z = Math.max(z, Math.abs(w.robots[0].z ?? 0));
    }
    check(
      'import floor 3D: a lowest band thinner than the foot keeps the foot inside its outline, and the robot still stands and drives level',
      inside && z < 0.02 && Math.hypot(w.robots[0].pos.x - p0.x, w.robots[0].pos.y - p0.y) > 5,
      `foot ${foot ? (2 * foot.hx).toFixed(3) : 'none'} in, inside ${inside}, z max ${z.toFixed(3)}, moved ${Math.hypot(w.robots[0].pos.x - p0.x, w.robots[0].pos.y - p0.y).toFixed(1)} in`,
    );
  }
}

/** a 16-vertex hull (a rounded 18 × 16), four bands and a side sweeper — the heaviest import */
function heavyImport(): Partial<RobotSpec> {
  const ring = (rx: number, ry: number, n: number, cx = 0) =>
    Array.from({ length: n }, (_, i) => {
      // a 16-gon from exact eighth-turn fractions, no trig (sin/cos of k·22.5° to 4 places)
      const T = [1, 0.9239, 0.7071, 0.3827, 0, -0.3827, -0.7071, -0.9239, -1, -0.9239, -0.7071, -0.3827, 0, 0.3827, 0.7071, 0.9239];
      const S = [0, 0.3827, 0.7071, 0.9239, 1, 0.9239, 0.7071, 0.3827, 0, -0.3827, -0.7071, -0.9239, -1, -0.9239, -0.7071, -0.3827];
      return { x: cx + rx * T[(i * 16) / n], y: ry * S[(i * 16) / n] };
    });
  return {
    intakeMount: 'side',
    bbMech: { launcher: { kind: 'turret', mount: 'center', hoodDeg: 45 }, lift: null, intake: { kind: 'sweeper' } },
    imported: {
      v: 1,
      id: 'c0ffee00c0ffee00',
      heightIn: 15,
      hull: ring(9, 8, 16),
      bands: [
        { z0: 0, z1: 1, hull: ring(7, 7, 8) },
        { z0: 1, z1: 5, hull: ring(9, 8, 8) },
        { z0: 5, z1: 10, hull: ring(6, 6, 8) },
        { z0: 10, z1: 15, hull: ring(4, 4, 8) },
      ],
      mech: { shooter: { x: 0, y: 0, z: 12 } },
    },
  };
}

/** PERF lane (`index.ts`): what four heavy imports cost a 3D room, and a reconcile with one local */
export function importedPerfChecks(check: Check): void {
  {
    const spec = heavyImport();
    const w = midDrive('free', createBiobuzzWorld('free', 31, [setup(0, 'blue', spec, 0), setup(1, 'blue', spec, 1), setup(2, 'red', spec, 0), setup(3, 'red', spec, 1)], undefined, '3d'));
    const cmds = new Map([
      [0, cmd({ driveY: 1, intake: true })],
      [1, cmd({ rotate: 1, fire: true })],
      [2, cmd({ driveY: -1, intake: true })],
      [3, cmd({ driveX: 1, fire: true })],
    ]);
    for (let t = 0; t < 60; t++) step3d(w, SIM_DT, cmds); // warm-up, excluded
    const times: number[] = [];
    for (let t = 0; t < 600; t++) {
      const t0 = Date.now();
      step3d(w, SIM_DT, cmds);
      times.push(Date.now() - t0);
    }
    times.sort((a, b) => a - b);
    const median = times[Math.floor(times.length / 2)];
    check('perf: a 2v2 of four heavy imports (16-vertex hulls, 4 bands, side sweepers) keeps the standard step3d median budget, <= 1.5ms', median <= 1.5, `median=${median}ms p95=${times[Math.floor(times.length * 0.95)]}ms`);
  }
  {
    const w = mkWorld3dPair('free', 9213, heavyImport());
    w.balls.length = 0;
    const r = w.robots[0];
    r.hopper.length = 0;
    r.pos = { x: 0, y: 20 };
    r.heading = Math.PI / 2;
    let ms = Infinity;
    for (let i = 0; i < 30; i++) ms = Math.min(ms, probeFullReconcileMs(w, 0, () => performance.now()));
    check(`perf: FULL reconciles inside PREDICT_FULL_BUDGET_MS (${PREDICT_FULL_BUDGET_MS}ms) with a heavy import as the local robot`, ms <= PREDICT_FULL_BUDGET_MS, `${ms.toFixed(1)}ms (best of 30)`);
  }
}

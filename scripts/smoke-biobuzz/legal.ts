import * as THREE from 'three';
import { standardizeSpec } from '../../src/sim/standard';
import { isUnrankedSpec } from '../../src/net/unranked';
import { coercePlayerSpec } from '../../src/settings';
import type { RobotSpec } from '../../src/types';
import { BB_BOT_BUILD_KEYS, bbBotBuildByKey } from '../../src/games/biobuzz/ai/builds';
import { BB_DEFAULT_SPEC } from '../../src/games/biobuzz/coerce';
import { bbBoxTubeJoints, bbBoxTubePose, bbSizeLimits } from '../../src/games/biobuzz/config';
import { bbParts, bbPartsBlock, bbPartsLegal } from '../../src/games/biobuzz/hardware';
import { bbIntakeFolds } from '../../src/games/biobuzz/intakeStage';
import { bbFullBox, bbSizeLegal, bbStartBox, bbStartsAimed } from '../../src/games/biobuzz/legal';
import { bbIntakeKindOf, bbLauncherOf, bbLiftOf } from '../../src/games/biobuzz/mechs';
import { BB_INTAKE_MOUNTS, BB_MOUNT_POSITIONS } from '../../src/games/biobuzz/mounts';
import { BB_PRESET_LIST, bbSpecMatches } from '../../src/games/biobuzz/presets';
import { bbPlacePointLocal } from '../../src/games/biobuzz/robot';
import { bbCoerceSpec } from '../../src/games/biobuzz/robotConfig';
import { createBiobuzzWorld } from '../../src/games/biobuzz/spawn';
import { buildBiobuzzRobots, buildRobotGroup, disposeRobotGroup, poseBoxTube, poseForStart, poseRamp, poseStage, updateBiobuzzRobots } from '../../src/games/biobuzz/scene/renderRobots';
// the build kit High draws with, loaded up front: `buildRobotGroup` is the plain robot without it
import '../../src/games/biobuzz/scene/renderKit';
import { setup, type Check } from './harness';

/**
 * EVERY ROBOT IS A LEGAL SIZE (owner, 2026-12-28: "There are still robots that are illegal"). R102: the whole robot
 * starts inside 18 x 18 x 18. R105.A: with everything out at once it is inside 18 x 24, either way round, and 29 tall.
 * `legal.ts` is the rule the coercer and the builder use. This asks it of builds from the whole range of the builder,
 * then MEASURES a robot's drawn vertices, so a part redrawn bigger than the rule thinks fails here.
 */
/** what the drawing may be past a rule (in): a hood's rim and the shell's edge, which the rule does not count */
const SLACK = 0.1;
const DRIVES = ['mecanum', 'tank', 'swerve', 'xdrive', 'butterfly'] as const;

export function legalChecks(check: Check): void {
  let seed = 7;
  const rnd = (): number => {
    seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff;
    return (seed >> 8) / 0x800000;
  };
  const pick = <T,>(a: readonly T[]): T => a[Math.floor(rnd() * a.length)];
  const size = (): number => (rnd() < 0.3 ? 18 : 10 + Math.floor(rnd() * 17) / 2);
  // (as a match has it: `standardizeSpec` names the one mouth its ramp is on)
  const any = (): RobotSpec =>
    standardizeSpec(bbCoerceSpec({
      ...BB_DEFAULT_SPEC,
      drivetrain: pick(DRIVES),
      length: size(),
      width: size(),
      heightIn: pick([14, 15, 16, 17, 18]),
      intake: pick(['sloped', 'vector', 'triangle']),
      intakeMount: pick(BB_INTAKE_MOUNTS),
      scoreMode: undefined,
      bbMech: {
        launcher: { kind: pick(['turret', 'twinturret', 'dumper', 'fixed']), mount: pick(BB_MOUNT_POSITIONS), hoodDeg: 70 },
        lift: rnd() < 0.35 ? { kind: 'vslide', mount: pick(BB_MOUNT_POSITIONS.filter((m) => m !== 'center')) } : null,
        intake: { kind: pick(['sweeper', 'ramp', 'siderollers']), feed: pick(['pollen', 'mixed']) },
      },
    }), 'biobuzz');
  const two = (b: { length: number; width: number }): string => `${b.length.toFixed(2)} x ${b.width.toFixed(2)}`;
  const name = (s: RobotSpec): string => {
    const l = bbLauncherOf(s, 0);
    const k = s.bbMech!.intake!;
    return `${s.length} x ${s.width} x ${s.heightIn} ${s.drivetrain} ${s.intakeMount} ${k.kind} ${s.intake} ${k.feed ?? ''} ${l.kind} ${l.mount} ${l.mount2 ?? ''} tube ${bbLiftOf(s)?.mount ?? 'none'}`;
  };

  // ---- the rule, over the builder's whole range: its own size, and each dial at the top of its range
  const cards = [...BB_PRESET_LIST, ...BB_BOT_BUILD_KEYS.map((k) => bbBotBuildByKey(k)!)];
  const builds = [...cards];
  while (builds.length < 1000) builds.push(any());
  const over = builds.filter((s) => !bbSizeLegal(s));
  check('legal/size: every robot the builder can make starts inside 18 x 18 and stays inside 18 x 24 with everything out', over.length === 0, over.length ? `${over.length}: ${over.slice(0, 3).map((s) => `${name(s)}: ${two(bbStartBox(s))}, ${two(bbFullBox(s))}`).join(' | ')}` : `${builds.length} builds`);
  const trimmed = cards.filter((s) => {
    const c = bbCoerceSpec(s);
    return c.length !== s.length || c.width !== s.width || c.intake !== s.intake || c.intakeMount !== s.intakeMount;
  });
  check('legal/size: the starter robots and the bots are legal as written', trimmed.length === 0, trimmed.map(name).join(' | '));
  const dial: string[] = [];
  for (const s of builds.slice(0, 200)) {
    const lim = bbSizeLimits(s);
    for (const [k, most] of [['length', lim.maxLength], ['width', lim.maxWidth]] as const) {
      const q = bbCoerceSpec({ ...s, [k]: most });
      if (most < s[k] || q[k] !== most || !bbSizeLegal(q) || (k === 'width' && q.length !== s.length)) dial.push(`${name(s)} ${k} ${most} -> ${name(q)}`);
    }
  }
  check('legal/size: ...and each size dial stops at a size the robot can be', dial.length === 0, dial.length ? `${dial.length}: ${dial.slice(0, 3).join(' | ')}` : '200 builds');

  // THESE CHECKS CAN FAIL: what the builder used to make
  const was = (length: number, width: number, intakeMount: RobotSpec['intakeMount'], kind: string, launcher: object, intake: RobotSpec['intake'] = 'sloped'): RobotSpec =>
    ({ ...BB_DEFAULT_SPEC, drivetrain: 'mecanum', length, width, heightIn: 16, intake, intakeMount, bbMech: { launcher: { hoodDeg: 70, ...launcher }, lift: null, intake: { kind, feed: 'pollen' } } }) as unknown as RobotSpec;
  const old = {
    'a double turret on posts, 18 long': was(18, 18, 'front', 'sweeper', { kind: 'twinturret', mount: 'front', mount2: 'back' }),
    'side rollers on both flanks, 17 wide': was(15, 17, 'side', 'siderollers', { kind: 'turret', mount: 'center' }),
    'a sweeper at both ends of 18 in': was(18, 18, 'frontback', 'sweeper', { kind: 'turret', mount: 'center' }),
  };
  const slip = Object.entries(old).filter(([, s]) => bbSizeLegal(s) || !bbSizeLegal(bbCoerceSpec(s)) || bbLauncherOf(bbCoerceSpec(s), 0).kind !== bbLauncherOf(s, 0).kind);
  check('legal/size: ...a robot saved over the limit is over by this rule, and loads trimmed with its launcher on', slip.length === 0, slip.map(([k]) => k).join(', ') || Object.values(old).map((s) => `${two(s)} -> ${two(bbCoerceSpec(s))}`).join(', '));
  const roomy = bbCoerceSpec({ ...old['a sweeper at both ends of 18 in'], sandbox: { shot: 'backspin' } } as unknown as RobotSpec);
  check("legal/size: a sandbox robot answers to R105's 18 x 24 and not to R102's start", bbSizeLegal(roomy) && roomy.length === 18, two(roomy));

  // ---- every preset is a robot a player may take into ranked (owner, 2026-12-28: "All presets should be ranked-legal")
  {
    const J = (x: unknown): string => JSON.stringify(Object.entries(x as object).sort(([a], [b]) => (a < b ? -1 : 1)));
    const bad = BB_PRESET_LIST.filter((p) => isUnrankedSpec(p) || !bbSizeLegal(p) || J(coercePlayerSpec(p, undefined, 'biobuzz')) !== J(p));
    check('legal/presets: every preset is a standard robot, a legal size, and loads as exactly itself', bad.length === 0, bad.map((p) => p.name).join(', ') || `${BB_PRESET_LIST.length} presets`);
    const lit = BB_PRESET_LIST.filter((p) => BB_PRESET_LIST.filter((q) => bbSpecMatches(p, q)).length !== 1);
    check('legal/presets: every preset lights its own card and no other, and no two share a name', lit.length === 0 && new Set(BB_PRESET_LIST.map((p) => p.name.toLowerCase())).size === BB_PRESET_LIST.length, lit.map((p) => p.name).join(', '));
    const sweeper = BB_PRESET_LIST.find((p) => p.name === 'Honeybee')!;
    const edits = [{ kind: 'siderollers', feed: 'mixed', reject: 'passthrough' }, { kind: 'sweeper', feed: 'pollen' }, { kind: 'sweeper', feed: 'mixed', reject: 'reverse' }] as const;
    check('legal/presets: ...and a different intake, feed or sorter puts it out', edits.every((intake) => !bbSpecMatches({ ...sweeper, bbMech: { ...sweeper.bbMech!, intake } }, sweeper)));

    const count = BB_PRESET_LIST.map((p) => [p.name, bbParts(p)] as const);
    check('legal/presets: every preset can be built from eight motors and eight servos (R503)', BB_PRESET_LIST.every(bbPartsLegal), count.map(([n, q]) => `${n} ${q.motors}/${q.servos}`).join(', '));
  }

  // ---- R503 over the builder's whole range (owner, 2026-12-28: "I am pretty sure the robots are still illegal")
  {
    const many = builds.filter((s) => !bbPartsLegal(s));
    check('legal/parts: no robot the builder can make, and no bot, needs a ninth motor or servo (R503)', many.length === 0, many.length ? `${many.length}: ${many.slice(0, 3).map(name).join(' | ')}` : `${builds.length} builds`);
    const J = (x: unknown): string => JSON.stringify(x, (_k, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v as object).sort(([a], [b]) => (a < b ? -1 : 1))) : v));
    const moved = builds.filter((s) => J(bbCoerceSpec(s)) !== J(bbCoerceSpec(bbCoerceSpec(s))));
    check('legal/parts: ...and a robot brought inside the limit loads as itself after that', moved.length === 0, moved.slice(0, 3).map(name).join(' | '));

    const get = (n: string): RobotSpec => BB_PRESET_LIST.find((p) => p.name === n)!;
    const both = { ...get('Pollinator'), intakeMount: 'frontback' } as RobotSpec;
    const pods = { ...get('Skimmer'), drivetrain: 'swerve' } as RobotSpec;
    const long = { ...get('Sniper'), length: 13, width: 17 } as RobotSpec;
    const got = [both, pods, long].map((s) => bbCoerceSpec(s));
    check(
      'legal/parts: ...it can fail: a turret, a Box Tube and two intakes is nine motors, a double turret on a swerve twelve servos',
      bbParts(both).motors === 9 && bbParts(pods).servos === 12 && got.every(bbPartsLegal),
      [both, pods].map((s) => J(bbParts(s))).join(', '),
    );
    check(
      'legal/parts: ...the least is given up: the second intake before the Box Tube, a fold before a drivetrain, never the launcher',
      got[0].intakeMount === 'front' && !!bbLiftOf(got[0]) && got[1].drivetrain === 'mecanum' && bbLauncherOf(got[1], 0).kind === 'twinturret' && got[2].drivetrain === 'swerve' && got[2].intakeMount === 'frontback' && !bbIntakeFolds(got[2]),
      got.map(name).join(' | '),
    );
    // what a button does and what it says: greyed exactly where the coercer would take another part off
    const wrong = builds.slice(0, 250).flatMap((s) =>
      DRIVES.filter((drivetrain) => {
        const next = { ...s, drivetrain } as RobotSpec;
        const back = bbCoerceSpec(next);
        const kept = back.drivetrain === drivetrain && back.intakeMount === s.intakeMount && !bbLiftOf(back) === !bbLiftOf(s) && bbLauncherOf(back, 0).kind === bbLauncherOf(s, 0).kind && bbIntakeKindOf(back) === bbIntakeKindOf(s);
        return !kept !== !!bbPartsBlock(next, bbCoerceSpec);
      }).map((d) => `${name(s)} to ${d}`),
    );
    check('legal/parts: ...a drivetrain is greyed out where it would cost another part, and nowhere else', wrong.length === 0, wrong.slice(0, 3).join(' | '));
    const free = { ...pods, sandbox: { shot: 'backspin' } } as unknown as RobotSpec;
    check('legal/parts: ...and a sandbox robot answers to no part count', bbCoerceSpec(free).drivetrain === 'swerve' && !bbPartsBlock(free, bbCoerceSpec));
  }

  // ---- the drawing: the cards and builds from all over the range, as they start and with everything out
  const g0 = globalThis as { document?: unknown };
  const had = 'document' in g0;
  if (!had) {
    const pen = new Proxy({}, { get: () => () => ({ addColorStop: () => undefined, width: 10 }) });
    g0.document = { createElement: () => ({ width: 0, height: 0, getContext: () => pen, style: {} }) };
  }
  try {
    const v = new THREE.Vector3();
    const at = new THREE.Matrix4();
    /** the box round every vertex drawn, in the robot's own frame */
    const measure = (g: THREE.Object3D): THREE.Vector3 => {
      g.updateWorldMatrix(true, true);
      const back = g.matrixWorld.clone().invert();
      const box = new THREE.Box3();
      const walk = (o: THREE.Object3D): void => {
        if (!o.visible) return;
        const m = o as THREE.InstancedMesh;
        if (m.isMesh) {
          const p = m.geometry.getAttribute('position');
          for (let k = 0; k < (m.isInstancedMesh ? m.count : 1); k++) {
            at.multiplyMatrices(back, m.matrixWorld);
            if (m.isInstancedMesh) at.multiply(new THREE.Matrix4().fromArray(m.instanceMatrix.array, 16 * k));
            for (let i = 0; i < p.count; i++) box.expandByPoint(v.fromBufferAttribute(p, i).applyMatrix4(at));
          }
        }
        o.children.forEach(walk);
      };
      walk(g);
      return new THREE.Vector3(box.max.x - box.min.x, box.max.y - box.min.y, box.max.z);
    };
    const start: string[] = [];
    const full: string[] = [];
    const posed: string[] = [];
    const drawn = builds.slice(0, 110);
    for (const s of drawn) {
      const w = createBiobuzzWorld('match', 5, [setup(0, 'blue', s)], undefined, '3d');
      w.balls.length = 0;
      const r = w.robots[0];
      r.hopper = [];
      const rig = buildBiobuzzRobots();
      const at = (): THREE.Vector3 => {
        updateBiobuzzRobots(rig, w);
        return measure(rig.group.children[0]);
      };
      const a = at();
      // (its turret starts aimed, and which way that is goes with the start it is given)
      const ways = bbStartsAimed(s) && bbLauncherOf(s, 0).kind.endsWith('turret') ? 8 : 0;
      for (let k = 0; k < ways; k++) {
        r.turretHeading = r.heading + (k * Math.PI) / 4;
        if (r.bbTurret2Heading !== undefined) r.bbTurret2Heading = r.turretHeading;
        a.max(at());
      }
      r.turretHeading = r.heading;
      if (r.bbTurret2Heading !== undefined) r.bbTurret2Heading = r.heading;
      const ahead = at();
      // the builder's own picture of it is the same robot in the same pose
      const card = buildRobotGroup(s, 1, 'blue', 'high');
      poseForStart(card, s);
      const c = measure(card);
      if (c.distanceTo(ahead) > 0.02) posed.push(`${name(s)}: ${c.toArray().map((q) => q.toFixed(2)).join(' x ')}, a match ${ahead.toArray().map((q) => q.toFixed(2)).join(' x ')}`);
      disposeRobotGroup(card);
      if (Math.max(a.x, a.y, a.z) > 18 + SLACK) start.push(`${name(s)}: ${a.toArray().map((q) => q.toFixed(2)).join(' x ')}`);
      disposeRobotGroup(rig.group.children[0] as THREE.Group);

      const g = buildRobotGroup(s, 1, 'blue', 'high');
      for (const st of g.userData.intakeStages ?? []) poseStage(st, 0, 0);
      for (const p of g.userData.rampPivots ?? []) poseRamp(p, 0, 1);
      const p = bbPlacePointLocal(s);
      if (g.userData.tube && p) {
        const { frame, stages } = g.userData.tube;
        const d = { x: -Math.sign(Math.round(p.x)), y: -Math.sign(Math.round(p.y)) };
        const h = Math.hypot(d.x, d.y);
        poseBoxTube(g, bbBoxTubeJoints(frame, bbBoxTubePose(frame, stages, p, { x: d.x / h, y: d.y / h }), 1));
      }
      const b = measure(g);
      if (Math.max(b.x, b.y) > 24 + SLACK || Math.min(b.x, b.y) > 18 + SLACK || b.z > 29) full.push(`${name(s)}: ${b.toArray().map((q) => q.toFixed(2)).join(' x ')}`);
      disposeRobotGroup(g);
    }
    const ahead = builds.filter((s) => bbLauncherOf(s, 0).kind.endsWith('turret') && !bbStartsAimed(s));
    check('legal/drawn: ...some turrets hang out of the cube turned, and those start facing ahead', ahead.length > 0, `${ahead.length} of ${builds.length}, presets ${ahead.filter((s) => BB_PRESET_LIST.includes(s)).map((s) => s.name).join(', ') || 'none'}`);
    check('legal/drawn: R102: every robot as drawn starts inside the 18 in cube', start.length === 0, start.length ? `${start.length}: ${start.slice(0, 3).join(' | ')}` : `${drawn.length} robots`);
    check('legal/drawn: a robot stands on its card and in the builder exactly as it starts a match', posed.length === 0, posed.length ? `${posed.length}: ${posed.slice(0, 2).join(' | ')}` : `${drawn.length} robots`);
    check('legal/drawn: R105.A: ...and is inside 18 x 24 x 29 with its intake, ramp and Box Tube all out', full.length === 0, full.length ? `${full.length}: ${full.slice(0, 3).join(' | ')}` : `${drawn.length} robots`);
  } finally {
    if (!had) delete g0.document;
  }
}

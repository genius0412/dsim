import * as THREE from 'three';
import { standardizeSpec } from '../../src/sim/standard';
import { isUnrankedSpec } from '../../src/net/unranked';
import { coercePlayerSpec } from '../../src/settings';
import type { RobotSpec } from '../../src/types';
import { BB_BOT_BUILD_KEYS, bbBotBuildByKey } from '../../src/games/biobuzz/ai/builds';
import { BB_DEFAULT_SPEC } from '../../src/games/biobuzz/coerce';
import { bbBoxTubeJoints, bbBoxTubePose, bbSizeLimits } from '../../src/games/biobuzz/config';
import { bbIntakeFolds } from '../../src/games/biobuzz/intakeStage';
import { bbFullBox, bbSizeLegal, bbStartBox } from '../../src/games/biobuzz/legal';
import { bbAutoSorts, bbIntakeKindOf, bbLauncherOf, bbLiftOf } from '../../src/games/biobuzz/mechs';
import { BB_INTAKE_MOUNTS, BB_MOUNT_POSITIONS, bbIntakeEdges, bbIntakeMountOf } from '../../src/games/biobuzz/mounts';
import { BB_PRESET_LIST, bbSpecMatches } from '../../src/games/biobuzz/presets';
import { bbPlacePointLocal } from '../../src/games/biobuzz/robot';
import { bbCoerceSpec } from '../../src/games/biobuzz/robotConfig';
import { createBiobuzzWorld } from '../../src/games/biobuzz/spawn';
import { buildBiobuzzRobots, buildRobotGroup, disposeRobotGroup, poseBoxTube, poseRamp, poseStage, updateBiobuzzRobots } from '../../src/games/biobuzz/scene/renderRobots';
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

    /**
     * R503: EIGHT MOTORS AND EIGHT SERVOS. The builder counts neither, so this is a build list for the presets:
     *   motors  four drive (a tank's too, though a kit has two) · two on a single launcher, one on each head of a
     *           double (owner) · one on a dumper's bucket · one on each intake · one on the Box Tube
     *   servos  one on each turret (owner) · one gate behind each head · a hood on each turret and on a fixed
     *           shooter · four to steer a swerve, two to shift a butterfly · one to lift each folding intake · one
     *           each for the sorter, the ramp and the tube's claw
     */
    const parts = (p: RobotSpec): [number, number] => {
      const l = bbLauncherOf(p, 0).kind;
      const heads = l === 'twinturret' ? 2 : 1;
      const mouths = bbIntakeEdges(bbIntakeMountOf(p)).length;
      const tube = bbLiftOf(p) ? 1 : 0;
      const motors = 4 + (l === 'dumper' ? 1 : 2) + mouths + tube;
      const servos =
        (l === 'dumper' ? 0 : l === 'fixed' ? 2 : 3 * heads) +
        (p.drivetrain === 'swerve' ? 4 : p.drivetrain === 'butterfly' ? 2 : 0) +
        (bbIntakeFolds(p) ? mouths : 0) +
        (bbAutoSorts(p) ? 1 : 0) +
        (bbIntakeKindOf(p) === 'ramp' ? 1 : 0) +
        tube;
      return [motors, servos];
    };
    const count = BB_PRESET_LIST.map((p) => [p.name, ...parts(p)] as const);
    check('legal/presets: every preset can be built from eight motors and eight servos (R503)', count.every(([, m, v]) => m <= 8 && v <= 8), count.map(([n, m, v]) => `${n} ${m}/${v}`).join(', '));
    const both = { ...BB_PRESET_LIST.find((p) => p.name === 'Pollinator')!, intakeMount: 'frontback' } as RobotSpec;
    check('legal/presets: ...and the count can fail: a turret, a Box Tube and two intakes is nine motors', parts(both)[0] === 9);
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
    const drawn = builds.slice(0, 110);
    for (const s of drawn) {
      const w = createBiobuzzWorld('match', 5, [setup(0, 'blue', s)], undefined, '3d');
      w.balls.length = 0;
      const rig = buildBiobuzzRobots();
      updateBiobuzzRobots(rig, w);
      const a = measure(rig.group.children[0]);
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
    check('legal/drawn: R102: every robot as drawn starts inside the 18 in cube', start.length === 0, start.length ? `${start.length}: ${start.slice(0, 3).join(' | ')}` : `${drawn.length} robots`);
    check('legal/drawn: R105.A: ...and is inside 18 x 24 x 29 with its intake, ramp and Box Tube all out', full.length === 0, full.length ? `${full.length}: ${full.slice(0, 3).join(' | ')}` : `${drawn.length} robots`);
  } finally {
    if (!had) delete g0.document;
  }
}

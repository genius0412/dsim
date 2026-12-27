/**
 * AN IMPORTED ROBOT, BUILT AND POSED. A lazy chunk with `renderImported.ts` (its mesh and placeholder
 * shapes): most robots are not imports. `renderLate.ts` fetches it when a scene first meets an
 * import and calls it through `registerImports` at the bottom; the shared parts come from `renderRobots.ts`.
 */
import * as THREE from 'three';
import type { Alliance, ImportedRobot, RobotSpec, RobotState, World } from '../../../types';
import { chassisFill } from '../../../config';
import { accentFill, clampCosmetics } from '../../../cosmetics';
import { plateFontOf } from '../../../plateFonts';
import type { MotionDrive } from '../../../robotImport/types';
import { driveParams } from '../../../sim/drivetrain';
import { importedWheels } from '../../../sim/imported';
import { robotsEnabled } from '../../../sim/match';
import { BB_TURRET_AXLE_Z, BB_TURRET_PITCH_REST, bbHead, bbHopperCap } from '../config';
import { bbDumperFrame, bbDumpZ, bbImportTurretAxleZ } from '../importMech';
import { bbHasHead, bbIsTurreted, bbLauncherOf, bbLiftOf } from '../mechs';
import { bbShooterEdgeOf } from '../mounts';
import { turretLocal, turretRadius } from '../deck';
import { BB_FRONT_ARROW_T, BB_FRONT_INK } from '../parts';
import { bbFixedLocal, bbFlowerInReach, bbRampPose } from '../robot';
import {
  buildAimSight,
  cloneImportedMesh,
  hoodPitch,
  hoodTilt,
  importedBodyGeometries,
  importedDeckZ,
  importedFrontMarkGeometries,
  importedHoodNodes,
  importedMeshesSettled,
  importedMeshKey,
  importedMotionNodes,
  isImportShared,
  onImportedMeshChange,
  releaseImportedMesh,
  turretValue,
  type ImportedHoodNode,
  type ImportedMotionNode,
} from './renderImported';
import { lateChanged, registerImports } from './renderLate';
import {
  ALU_DK,
  BB_PLATE_H,
  BB_POD_WHEEL_R,
  BB_SIGN_H,
  BB_SIGN_W,
  BB_WHEEL_PARTS,
  bbRobotSignOrientation,
  bbRobotSignText,
  buildBoxTube,
  buildDriveWheel,
  buildDumper,
  buildFixedShooter,
  buildIntake,
  buildSwervePod,
  buildTurret,
  cast,
  getSignTexture,
  poseHood,
  solidMat,
  tag,
  wheelKindOf,
  type BbSpinWheel,
  type BbWheelDetail,
  printTint,
} from './renderRobots';

/** the front marks' matte white. Never emissive: a robot part does not glow (owner, 2026-09-27). */
function frontBarMat(): THREE.MeshStandardMaterial {
  return solidMat(BB_FRONT_INK, 0.45, 0.05);
}

/**
 * AN IMPORTED ROBOT, built by the ONE generator (`docs/robot-import-plan.md` §1; the parts specific
 * to an import are in `renderImported.ts`, which this file imports and which imports nothing back).
 *
 * WITH ITS MESH on this device (the owner's own robot, or one whose GLB was lent to
 * `importedAssets`): the mesh, in the robot frame, plus only what the mesh cannot show — the two
 * ROBOT SIGNS (the alliance, R401) on its flanks, and for a turreted launcher an AIM SIGHT on the
 * nodes `sync` already poses. Nothing of the generator's own hardware: that would be a second robot
 * drawn through the first.
 *
 * WITHOUT IT (another player's robot, or the parse still running): a PLACEHOLDER — the hull (or
 * each `bands` prism) extruded solid to the deck in the chassis fill, the envelope above the deck
 * as an open tower, the wheels at `importedWheels`, the front marks, the signs, and the
 * generator's own intake / launcher / Box Tube where the accessors put them, so the build reads the way a
 * standard one does and a remote player still sees where it intakes and aims from. The `userData`
 * handles are the standard ones, so `sync` animates the placeholder's rollers, pods and turrets
 * with no import branch of its own.
 */
function buildImportedRobot(spec: RobotSpec, imp: ImportedRobot, id: number, alliance: Alliance, detail: BbWheelDetail): THREE.Group {
  const group = new THREE.Group();
  group.name = `robot:${id}`;
  const launcher = bbLauncherOf(spec, 0);
  const lift = bbLiftOf(spec);
  const cosm = clampCosmetics(spec);
  const accent = accentFill(cosm.accent, spec.chassisColor);
  const fill = solidMat(chassisFill(spec.chassisColor), 0.55, 0.15);
  const dark = solidMat(ALU_DK, 0.5, 0.3);
  const deckZ = importedDeckZ(imp);
  group.userData.launcher = launcher;
  group.userData.importedId = imp.id;

  const mesh = cloneImportedMesh(spec);
  const heads: THREE.Group[] = [];
  const pitches: THREE.Group[] = [];
  if (mesh) {
    mesh.name = `robot:${id}:mesh`;
    group.add(mesh);
    group.userData.importedMesh = true;
    // ITS OWN MOVING PARTS (wheels, rollers, flywheels, turret, ramp), posed by `sync` from the same
    // state the standard parts read
    group.userData.importMotion = importedMotionNodes(mesh);
    // a hood that tilts with the shot (`importedHoodNodes`), posed by the turret's pitch
    group.userData.importHoods = importedHoodNodes(mesh);
    if (bbIsTurreted(launcher)) {
      const mounts = launcher.kind === 'twinturret' && launcher.mount2 ? [launcher.mount, launcher.mount2] : [launcher.mount];
      mounts.forEach((m, i) => {
        // on the SIM's muzzle: the placed axle height and this head's own dimensions
        const which: 0 | 1 = i === 0 ? 0 : 1;
        const sight = buildAimSight(dark, turretLocal(spec, m), bbImportTurretAxleZ(spec, which), bbHead(which));
        sight.pitch.rotation.y = -BB_TURRET_PITCH_REST; // a spawned head's pitch, until `sync` poses it
        sight.node.name = `robot:${id}:aim:${i}`;
        for (const m2 of sight.meshes) cast(m2, 'dark');
        group.add(sight.node);
        heads.push(sight.head);
        pitches.push(sight.pitch);
      });
    }
  } else {
    // ── the PLACEHOLDER BODY: solid to the deck, an open tower above it (`renderImported.ts`) ──
    for (const part of importedBodyGeometries(imp)) {
      const m = part.kind === 'hull' ? cast(new THREE.Mesh(part.geometry, fill), 'fill') : cast(new THREE.Mesh(part.geometry, dark), 'dark');
      m.name = `robot:${id}:${part.kind}:${part.index}`;
      group.add(m);
    }

    // the WHEELS at the import's own contact points (FL, FR, BL, BR — `moduleAngles`' order)
    const pts = importedWheels(imp);
    const mx = pts.reduce((s, p) => s + p.x, 0) / pts.length;
    const my = pts.reduce((s, p) => s + p.y, 0) / pts.length;
    const kind = wheelKindOf(spec.drivetrain);
    const part = BB_WHEEL_PARTS[kind];
    const pods: THREE.Group[] = [];
    const spin: BbSpinWheel[] = [];
    pts.forEach((p, i) => {
      if (spec.drivetrain === 'swerve') {
        const pod = buildSwervePod(accent, detail);
        pod.name = `robot:pod:${i}`;
        pod.position.set(p.x, p.y, 0);
        group.add(pod);
        pods.push(pod);
        const w = pod.getObjectByName('bb-pod-wheel');
        if (w) spin.push({ node: w, r: BB_POD_WHEEL_R, mount: { x: p.x, y: p.y, tread: 0, hand: 0, rollerAngle: Math.PI / 2, corner: i } });
        return;
      }
      const diag: 1 | -1 = (p.x - mx) * (p.y - my) >= 0 ? 1 : -1;
      const wheel = buildDriveWheel(kind, detail, accent, diag);
      wheel.name = `robot:wheel:${i}`;
      wheel.position.set(p.x, p.y, part.r);
      if (spec.drivetrain === 'xdrive') wheel.rotation.z = diag > 0 ? -Math.PI / 4 : Math.PI / 4;
      group.add(wheel);
      spin.push({
        node: wheel,
        r: part.r,
        mount: { x: p.x, y: p.y, tread: spec.drivetrain === 'xdrive' ? wheel.rotation.z : 0, hand: kind === 'mecanum' ? diag : 0, rollerAngle: part.rollerAngle, corner: -1 },
      });
    });
    group.userData.swervePods = pods;
    group.userData.butterflySets = { traction: [], roller: [] };
    group.userData.spinWheels = spin;

    // which end is the front, on the hull
    const rings = bbHasHead(launcher)
      ? [launcher.mount, ...(launcher.kind === 'twinturret' && launcher.mount2 ? [launcher.mount2] : [])].map((m) => ({ ...turretLocal(spec, m), r: turretRadius(spec) }))
      : [];
    const marks = importedFrontMarkGeometries(imp.hull, deckZ, 0.8, BB_FRONT_ARROW_T, rings);
    if (marks.bar) {
      const bar = cast(new THREE.Mesh(marks.bar, frontBarMat()), 'paint');
      bar.name = `robot:${id}:frontbar`;
      group.add(bar);
    }
    const arrow = cast(new THREE.Mesh(marks.arrow, frontBarMat()), 'paint');
    arrow.name = `robot:${id}:arrow`;
    group.add(arrow);

    // THE MECHANISMS, where the accessors put them — the standard builders, unchanged
    const intake = buildIntake(spec, accent, detail);
    for (const n of intake.nodes) group.add(n);
    group.userData.intakeRollers = intake.rollers;
    group.userData.sideRollers = intake.sideRollers;
    group.userData.rampPivots = intake.rampPivots;
    group.userData.intakeStages = intake.stages;
    // ...each turret at its placed axle height (`bbImportTurretAxleZ`), so its drawn lip is the
    // sim's muzzle; the dumper on the sim's release line and lip (`bbDumperFrame`, `bbDumpZ`)
    // (the standard head, ridden up or down whole so its own proportions hold)
    if (bbIsTurreted(launcher)) {
      const t0 = buildTurret(spec, launcher.mount, 0, detail, printTint(spec, alliance));
      t0.position.z += bbImportTurretAxleZ(spec, 0) - BB_TURRET_AXLE_Z;
      group.add(t0);
      heads.push(t0.userData.head as THREE.Group);
      pitches.push(t0.userData.pitch as THREE.Group);
      if (launcher.kind === 'twinturret' && launcher.mount2) {
        const t1 = buildTurret(spec, launcher.mount2, 1, detail, printTint(spec, alliance));
        t1.position.z += bbImportTurretAxleZ(spec, 1) - BB_TURRET_AXLE_Z;
        group.add(t1);
        heads.push(t1.userData.head as THREE.Group);
        pitches.push(t1.userData.pitch as THREE.Group);
      }
    } else if (launcher.kind === 'dumper') {
      const edge = bbShooterEdgeOf({ shooterMount: launcher.mount });
      const d = buildDumper(spec, launcher, { ...bbDumperFrame(spec, edge), z: bbDumpZ(spec) }, detail);
      group.add(d);
      group.userData.dumpArm = d.userData.dumpArm;
    } else if (launcher.kind === 'fixed') {
      // the FIXED shooter with its muzzle on the sim's release (`bbFixedLocal`: the placed lip)
      const f = buildFixedShooter(spec, bbFixedLocal(spec), detail, printTint(spec, alliance));
      group.userData.fixedPitch = f.userData.pitch;
      group.add(f);
    }
    for (const p of pitches) poseHood(p, BB_TURRET_PITCH_REST);
    if (lift) {
      const tube = buildBoxTube(spec, lift.mount, id, detail);
      group.add(tube.node);
      group.userData.tubeStages = tube.stages;
      group.userData.tube = tube.rig;
    }
  }
  group.userData.turretHeads = heads;
  group.userData.turretPitches = pitches;

  // THE TWO ROBOT SIGNS (R401) — the alliance, on the hull's two flank-most edges, facing out
  const signTex = getSignTexture(bbRobotSignText(spec), alliance, plateFontOf(spec).key);
  const signGeo = new THREE.PlaneGeometry(BB_SIGN_W, BB_SIGN_H);
  const signMat = new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.6 });
  for (const [side, where] of [[1, 'left'], [-1, 'right']] as const) {
    const e = flankEdge(imp.hull, side);
    if (!e) continue;
    const sign = new THREE.Mesh(signGeo, signMat);
    sign.name = `robot:${id}:sign:${where}`;
    sign.position.set(e.mx + e.nx * 0.05, e.my + e.ny * 0.05, Math.min(BB_PLATE_H * 0.5, deckZ * 0.5));
    // the axis-aligned sign, turned with the edge it stands on
    const turn = Math.atan2(e.ny, e.nx) - (side > 0 ? Math.PI / 2 : -Math.PI / 2);
    sign.quaternion.copy(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), turn).multiply(bbRobotSignOrientation(side)));
    group.add(tag(sign, 'vinyl'));
  }
  return group;
}

/** the hull edge whose outward normal points most toward `side` (+1 left, −1 right): its midpoint
 * and normal — where a robot sign stands */
function flankEdge(hull: readonly { x: number; y: number }[], side: 1 | -1): { mx: number; my: number; nx: number; ny: number } | null {
  let best: { mx: number; my: number; nx: number; ny: number; s: number } | null = null;
  for (let i = 0; i < hull.length; i++) {
    const a = hull[i];
    const b = hull[(i + 1) % hull.length];
    const el = Math.hypot(b.x - a.x, b.y - a.y);
    if (el < 1e-6) continue;
    const nx = (b.y - a.y) / el;
    const ny = -(b.x - a.x) / el;
    // a long edge is preferred among the near-equally facing ones: a sign needs room
    const s = ny * side + Math.min(el, BB_SIGN_W) * 0.01;
    if (!best || s > best.s) best = { mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, nx, ny, s };
  }
  return best;
}

/** an imported flywheel that has an element to throw (and no setpoint the sim tracks) is drawn turning
 *  at this, rad/s; a setpoint wheel turns at `flyRpm`, capped at `IMPORT_SPIN_MAX` */
const IMPORT_FLYWHEEL_IDLE = 18;
/** no imported part is DRAWN turning faster than this, rad/s: past ~4 turns a second a spoked wheel
 *  sampled at 60 fps strobes into a random dance, which reads as a glitch, not as speed */
const IMPORT_SPIN_MAX = 26;

const qTmp = new THREE.Quaternion();
/** a generic joint's full swing takes this long, s; a full slide, `IMPORT_SLIDE_S` */
const IMPORT_SWING_S = 0.3;
const IMPORT_SLIDE_S = 0.5;

/**
 * POSE AN IMPORT'S OWN MOVING PARTS (`ImportedMotionNode`) for this frame. Every rule reads the
 * world, never a command, like the standard hardware in `sync`:
 *  · WHEEL — turns at the speed its contact patch moves along its tread, the robot's own rigid motion
 *    at that point (`r.vel`, `r.angVel`), so it rolls driving, turns opposite on a spin turn and (on a
 *    mecanum, through its rollers' 45°) turns when strafing; a swerve wheel along its pod's angle.
 *  · ROLLER — `BB_ROLLER_SPIN` while the intake runs (the standard roller's gate), backwards while it ejects (`dir`).
 *  · FLYWHEEL — at the setpoint wheel's `flyRpm`, else idling while there is something to throw.
 *  · TURRET — the turret's yaw against the chassis (`turretHeading`; a second turret part, the second).
 *  · RAMP — the standard ramp's own pose (`bbRampPose`), held at NECTAR bar height included.
 *  · FOLD — stays as it starts.
 */
export function poseImportMotion(motion: readonly ImportedMotionNode[], world: World, r: RobotState, dt: number, wheelSpin: boolean, dir: 1 | -1): void {
  const enabled = robotsEnabled(world);
  const intaking = enabled && (r.autoIntake || world.time - r.lastIntakeAt < 0.4) && r.hopper.length < bbHopperCap(r.spec);
  const c = Math.cos(-r.heading);
  const s = Math.sin(-r.heading);
  const vx = r.vel.x * c - r.vel.y * s;
  const vy = r.vel.x * s + r.vel.y * c;
  const w = r.angVel ?? 0;
  const rampOut = bbRampPose(r, world.time);
  const mecanum = r.spec.drivetrain === 'mecanum' || (r.spec.drivetrain === 'butterfly' && !r.butterflyTank);
  let turret = 0;
  for (const m of motion) {
    const role = m.info.role;
    if (role === 'wheel') {
      if (!wheelSpin || m.info.radius < 0.3) continue;
      // the tread direction: a positive turn rolls the robot along it (`MotionPart`)
      let tx = m.axisRobot.y;
      let ty = -m.axisRobot.x;
      const tl = Math.hypot(tx, ty);
      if (tl < 1e-6) continue;
      tx /= tl;
      ty /= tl;
      const px = vx - w * m.at.y;
      const py = vy + w * m.at.x;
      let speed: number;
      if (r.spec.drivetrain === 'swerve' && m.info.corner !== undefined) {
        const a = r.moduleAngles?.[m.info.corner] ?? 0;
        speed = px * (tx * Math.cos(a) - ty * Math.sin(a)) + py * (tx * Math.sin(a) + ty * Math.cos(a));
      } else if (mecanum) {
        // the rollers take the slip along ρ, the tread turned 45° one way or the other by its corner
        const diag = m.at.x * m.at.y >= 0 ? 1 : -1;
        const rx = (tx - diag * ty) * Math.SQRT1_2;
        const ry = (ty + diag * tx) * Math.SQRT1_2;
        const den = tx * ry - ty * rx;
        speed = Math.abs(den) < 1e-6 ? px * tx + py * ty : (px * ry - py * rx) / den;
      } else {
        speed = px * tx + py * ty;
      }
      m.angle += Math.max(-IMPORT_SPIN_MAX, Math.min(IMPORT_SPIN_MAX, speed / m.info.radius)) * dt;
    } else if (role === 'roller') {
      if (intaking) m.angle += IMPORT_SPIN_MAX * dt * dir;
    } else if (role === 'flywheel') {
      const rate = r.flyRpm ? (r.flyRpm * Math.PI) / 30 : enabled && r.hopper.length > 0 ? IMPORT_FLYWHEEL_IDLE : 0;
      m.angle += Math.min(IMPORT_SPIN_MAX, rate) * dt;
    } else if (role === 'turret') {
      // its aim against the chassis, less the way it throws in the stored pose (`turretFace`)
      m.angle = turretValue(m.angle, (turret++ === 0 ? r.turretHeading : (r.bbTurret2Heading ?? r.turretHeading)) - r.heading - m.face);
    } else if (role === 'ramp') {
      m.angle = m.info.deploy * rampOut;
    } else if (role === 'fold' && m.info.drive) {
      // a fold the player gave a drive: out to its deploy angle as that drive goes, eased like a swing; the
      // same state a swing reads (`jointLevel`), so nothing new crosses the wire
      const level = jointLevel(m.info.drive, world, r, enabled, intaking, rampOut, Math.hypot(vx, vy));
      const rate = (m.info.deploy / IMPORT_SWING_S) * dt;
      m.angle += Math.max(-rate, Math.min(rate, m.info.deploy * level - m.angle));
    } else if (role === 'spin' || role === 'swing' || role === 'slide') {
      if (m.info.follow) continue; // after its leader, below
      const drive = m.info.drive ?? (role === 'spin' ? 'always' : 'intake');
      const level = jointLevel(drive, world, r, enabled, intaking, rampOut, Math.hypot(vx, vy));
      const amount = m.info.amount ?? 0;
      if (role === 'spin') m.angle += Math.min(IMPORT_SPIN_MAX, amount * 2 * Math.PI * level) * dt * (drive === 'intake' ? dir : 1);
      else {
        const target = amount * level;
        const rate = (amount / (role === 'swing' ? IMPORT_SWING_S : IMPORT_SLIDE_S)) * dt;
        m.angle += Math.max(-rate, Math.min(rate, target - m.angle));
      }
    } else {
      m.angle = 0;
    }
    placeJoint(m);
  }
  // A GEARED PART moves as its leader does, times the ratio (a gear train, a belt, a cascade stage);
  // a chain of them settles in as many passes as it is long
  const byId = new Map<number, ImportedMotionNode>();
  for (const m of motion) if (m.info.id !== undefined) byId.set(m.info.id, m);
  for (let pass = 0; pass < 4; pass++) {
    for (const m of motion) {
      const f = m.info.follow;
      const lead = f ? byId.get(f.id) : undefined;
      if (!f || !lead || lead === m) continue;
      m.angle = lead.angle * f.ratio;
      placeJoint(m);
    }
  }
}

/** a moving part's node at its value: a slide moved along its axis, anything else turned about it */
function placeJoint(m: ImportedMotionNode): void {
  if (m.info.role === 'slide') m.node.position.copy(m.rest).addScaledVector(m.axis, m.angle * m.perInch);
  else m.node.quaternion.copy(qTmp.setFromAxisAngle(m.axis, m.angle));
}

/**
 * HOW MUCH A GENERIC JOINT'S DRIVE IS ON, 0..1, off the robot's state as the standard parts read it:
 * the intake running, the launcher spun up or just fired, a fire PULSE (up for 0.15 s, back by 0.4 s:
 * a kicker, a catapult arm), the ramp's own ease, the chassis's speed as a share of its top speed,
 * a FLOWER in the Box Tube's reach (a box tube's stages).
 */
function jointLevel(drive: MotionDrive, world: World, r: RobotState, enabled: boolean, intaking: boolean, rampOut: number, speed: number): number {
  switch (drive) {
    case 'intake':
      return intaking ? 1 : 0;
    case 'shooter':
      return enabled && ((r.flyRpm ?? 0) > 0 || world.time - r.lastFireAt < 0.6) ? 1 : 0;
    case 'fire': {
      const t = world.time - r.lastFireAt;
      return t < 0 ? 0 : t < 0.15 ? t / 0.15 : t < 0.4 ? 1 - (t - 0.15) / 0.25 : 0;
    }
    case 'ramp':
      return rampOut;
    case 'drive':
      return Math.min(1, speed / Math.max(1, driveParams(r.spec).maxSpeed));
    case 'place':
      // the Box Tube's own cue: the sim's `bbFlowerInReach`, as the standard tube's deploy reads it
      return bbFlowerInReach(world, r) !== null ? 1 : 0;
    default:
      return enabled ? 1 : 0;
  }
}

/** an import's moving parts and its tilting hoods, for this frame */
function poseImport(group: THREE.Group, world: World, r: RobotState, dt: number, wheelSpin: boolean, dir: 1 | -1): void {
  const motion = group.userData.importMotion as ImportedMotionNode[] | undefined;
  if (motion?.length) poseImportMotion(motion, world, r, dt, wheelSpin, dir);
  // a HOOD tilts with the shot: the turret's pitch less the file's own, within its clearance
  const hoods = group.userData.importHoods as ImportedHoodNode[] | undefined;
  if (hoods) for (const h of hoods) h.node.quaternion.setFromAxisAngle(h.axis, hoodTilt(h.info, hoodPitch(r, h.turret, h.info)));
}

// ── registered with the scene chunk as this module loads ───────────────────────────────────────
onImportedMeshChange(lateChanged);
registerImports({
  build: buildImportedRobot,
  pose: poseImport,
  key: importedMeshKey,
  settled: importedMeshesSettled,
  shared: isImportShared,
  release: releaseImportedMesh,
});

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Alliance, ImportedRobot, RobotSpec, RobotState, SandboxShot, World } from '../../../types';
import { chassisFill, COLORS, INTAKE_RAIL_T, WHEEL_CORNERS } from '../../../config';
import { type IntakeMemo, flowerPlacedCount, newIntakeMemo, readIntakeDir } from './renderIntakeDir';
import { type WheelMount, wheelRollSpeed } from './renderWheelRoll';
import { accentFill, clampCosmetics, type PlateFont } from '../../../cosmetics';
import { PLATE_FONTS, loadPlateFont, plateFontOf, plateFontReady } from '../../../plateFonts';
import { PLATE_FONT_METRICS, plateInkOf, plateTextLayout, type PlateInk } from '../../../plateLayout';
import { starPoints } from '../../../render/drawRobot';
import { robotsEnabled } from '../../../sim/match';
import { importedWheels } from '../../../sim/imported';
// TYPES ONLY, and the direction matters: `graphics/` may not import `scene/` or `three` (the
// RENDER lane asserts it), but the scene reading the settings MODEL is how every other quality
// dial already works — see `renderPreview.ts`, which imports the store itself.
import type { GraphicsSettings, GraphicsTier } from '../graphics/settings';
import type { RobotFamily } from '../graphics/finishes';
import {
  armOutline,
  BAR_R,
  barServo,
  BB_ROLLER_CLEAR,
  BB_STAGE_SWING_S,
  bbIntakeLay,
  BAR_GEAR,
  BAR_PINION,
  GUARD_GAP,
  GUARD_SHEET_T,
  hull,
  nectarBar,
  SERVO,
  STAGE2_R,
  stageFloat,
  Y_ARM,
  Y_BAR_ARM,
  Y_BELT,
  Y_LUG,
  Y_MOTOR,
  type BbIntakeLay,
  type UnderStage,
} from './renderIntakeLay';
import {
  BB3_MOUTH_SLOT_Z,
  BB_BOX_TUBE_ARM_T,
  BB_BOX_TUBE_ARM_W,
  BB_BOX_TUBE_COLLAR,
  BB_BOX_TUBE_BASE_BELOW,
  BB_BOX_TUBE_CLAW_REACH,
  BB_BOX_TUBE_DRUM_R,
  BB_BOX_TUBE_DRUM_T,
  BB_BOX_TUBE_EXTEND_S,
  BB_BOX_TUBE_EXT_SLEW,
  BB_BOX_TUBE_JAW_H,
  BB_BOX_TUBE_JAW_L,
  BB_BOX_TUBE_JAW_ROOT,
  BB_BOX_TUBE_JAW_T,
  BB_BOX_TUBE_PALM_BACK,
  BB_BOX_TUBE_PLATE_GAP,
  BB_BOX_TUBE_PLATE_T,
  BB_BOX_TUBE_RETRACT_F,
  BB_BOX_TUBE_SECTIONS,
  BB_BOX_TUBE_SLEW,
  BB_BOX_TUBE_WALL,
  BB_BOX_TUBE_WRIST_E,
  BB_BOX_TUBE_WRIST_H,
  BB_BOX_TUBE_WRIST_HALF,
  BB_BOX_TUBE_WRIST_TOP,
  BB_BOX_TUBE_YOKE_OUT,
  BB_BOX_TUBE_Z,
  bbBoxTubeFrame,
  bbBoxTubeJoints,
  bbBoxTubePose,
  bbBoxTubeStages,
  bbBoxTubeStowedBoxes,
  type BbBoxTubeFrame,
  BB_DECK_Z,
  bbBodyLift,
  bbUpperBody,
  bbUpperDeckZ,
  BB_FLOWERS,
  FLOWER_MOUTH,
  BB_DUMP_RELOAD_S,
  BB_DUMP_SEAT_PITCH,
  BB_FEED_WALL_T,
  BB_FLYWHEEL_R,
  bbHead,
  BB_HOOD_SIDE_CLEAR,
  BB_HOOD_T,
  BB_HOOD_WRAP,
  BB_INTAKE_ARM_INSET,
  BB_LAUNCH_Z0,
  BB_MOTOR_MOUNT_RIM,
  BB_RAMP_ANGLE,
  BB_BAR_DEPLOY_S,
  BB_RAMP_DECK_Z,
  BB_RAMP_FLOOR_Z,
  BB_RAMP_IN,
  BB_RAMP_OUT,
  BB_RAMP_PIVOT_BACK,
  BB_RAMP_PIVOT_Z,
  BB_SIDE_PLATE_BOTTOM_Z,
  BB_SIDE_PLATE_FRONT_X,
  BB_SIDE_PLATE_TOP_Z,
  BB_SIDE_ROLLER_BOSS_R,
  BB_SIDE_ROLLER_H,
  BB_SIDE_ROLLER_OUT,
  BB_SIDE_ROLLER_PLATE_T,
  BB_SIDE_ROLLER_R,
  BB_SIDE_ROLLER_Z,
  bbSideRollerMount,
  BB_HOOD_COMPRESSION,
  BB_TURRET_AXLE_Z,
  BB_TURRET_BRACE_R,
  BB_TURRET_BRACES,
  BB_SHOOTER_PLATE_T,
  BB_TURRET_MOTOR_R,
  BB_TURRET_PITCH_MIN,
  BB_TURRET_PITCH_REST,
  BB_TURRET_PLATE_T,
  BB_TURRET_PLATE_TOP_Z,
  BB_TURRET_RING_H,
  bbHopperCap,
  BB_NECTAR_R,
  BB_POLLEN_R,
  type BbHeadDims,
} from '../config';
import { bbHasHead, bbIsTurreted, bbLauncherOf, bbLiftOf, type BbLauncherSpec } from '../mechs';
import {
  BB_FRONT_ARROW_T,
  BB_FRONT_INK,
  bbBodyRun,
  bbChassisKeepOuts,
  bbMarkDeck,
  bbShapeKey,
  type BbKeepOut,
} from '../parts';
import { bbIntakeStowed, bbFixedAxisLocal, bbFixedFacing, bbFixedHood, bbFixedLocal, bbFixedPitch, bbFlowerInReach, bbMouths, bbMuzzleLocal, bbPlacePointLocal, bbRampPose, mouthAxes } from '../robot';
import { bbDumpZ, bbDumperFrame, bbImportTurretAxleZ, bbSideRollerOffsets } from '../importMech';
import { bbSpecKey } from '../specKey';
import { loadOptionalChunk } from '../../../optionalChunks';
import { driveParams } from '../../../sim/drivetrain';
import type { MotionDrive } from '../../../robotImport/types';
import {
  buildAimSight,
  cloneImportedMesh,
  importedBodyGeometries,
  importedDeckZ,
  importedFrontMarkGeometries,
  importedMeshKey,
  hoodPitch,
  hoodTilt,
  importedHoodNodes,
  importedMotionNodes,
  isImportShared,
  turretValue,
  releaseImportedMesh,
  type ImportedHoodNode,
  type ImportedMotionNode,
} from './renderImported';
import {
  bbMouthFrame,
  bbShooterEdgeOf,
  EDGE_ANGLE,
  EDGE_PERP,
  edgeGeom,
  turretLocal,
  turretRadius,
  type BbMountPos,
} from '../mounts';
import { BB_DEFL_CEIL, BB_DEFL_GUIDE, BB_DEFL_MAIN_Z, BB_DEFL_MOUNT_T, BB_DEFL_PLATE_T, BB_DEFL_ROD, bbDeflectorPlate, bbDeflectorRing, placeDeflector, type BbDeflectorBay } from '../deflector';

/**
 * BIOBUZZ 3D SCENE — generated robots (Day 1, `docs/biobuzz/plan-3d.md` §3.3, §4.2).
 *
 * One `THREE.Group` per robot id, built from the spec ONCE and rebuilt only when the spec
 * identity changes (`bbSpecKey`). Posed every frame at `(pos.x, pos.y, r.z ?? 0)` —
 * `RobotState.z` is the chassis BOTTOM height (plan §2.4/§3.3; absent reads 0, exactly right
 * for a 2D-physics world) — with yaw `heading`.
 *
 * HEADING CONVENTION: `RobotState.heading` is field-frame radians, 0 = +x, CCW positive
 * (`types.ts`), and the robot's own local frame is +x forward / +y left (`mounts.ts`'s header).
 * A `Group.rotation.z = heading` maps local +x to world `(cos, sin)`, which is exactly that
 * convention — no sign flip needed, unlike the DECODE bird's-eye mirroring gotcha in CLAUDE.md
 * (that one is a SCREEN-space schematic; this is a plain world-frame yaw).
 *
 * ── WHAT A ROBOT IS, AND WHAT IT IS NOT (owner playtest, 2026-09-18) ────────────────────────
 * It used to be a SOLID BOX `length × width × heightIn` with a stick on top, which drew three
 * complaints at once: "way too tall for no apparent reason", "the drivetrain should not be a
 * box", "the launcher looks horrible". All three are the same mistake — the collider was being
 * drawn instead of the robot. `heightIn` is a PHYSICS extent (R105.A's sizing volume, and what
 * `sim3d` builds its cuboid from); nothing on a real FTC robot is solid to that height.
 *
 * So the picture is built the way the machine is:
 *  · a LOW DRIVETRAIN — two parallel side plates per side with the wheels BETWEEN them, cross
 *    members front and rear, a belly pan and a partial deck, all inside `BB_PLATE_H`;
 *  · an OPEN TOWER — four thin uprights and a top rail carrying the declared height, so a tall
 *    build still reads as tall without reading as a brick;
 *  · the MECHANISMS standing on the deck: a hooded flywheel on its turntable (or a dumper's
 *    pivoted tray) and an over-the-bumper intake reaching the sim's own footprint.
 *
 * The footprint is still exactly `spec.length × spec.width` — the outer face of each side plate
 * IS the frame — and the intake still reaches exactly `bbMouths`, which is `footprintExtents`.
 */

/**
 * EVERY GEOMETRY AND MATERIAL THIS MODULE SHARES BETWEEN ROBOTS, registered as it is created.
 *
 * `disposeRobotGroup` (bottom of the file) is what reads them, and the reason it has to exist
 * at all: a group is thrown away and rebuilt whenever `bbSpecKey` changes, which in a match is
 * rare and in the BUILDER is every drag of a slider. A blanket `traverse` + `dispose()` over a
 * discarded group would free the frame geometry, the roller texture and every solid material
 * that the next group — and every other robot on the field — is still using, so three would
 * re-upload the buffers and recompile the programs on the next frame. Disposing NOTHING leaks
 * the per-robot meshes instead. These sets are how the walk tells the two apart.
 */
const SHARED_GEO = new Set<THREE.BufferGeometry>();
const SHARED_MAT = new Set<THREE.Material>();

const BODY_MAT_CACHE = new Map<string, THREE.MeshStandardMaterial>();
function solidMat(color: string, roughness = 0.6, metalness = 0.1): THREE.MeshStandardMaterial {
  const key = `${color}|${roughness}|${metalness}`;
  let m = BODY_MAT_CACHE.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, roughness, metalness });
    BODY_MAT_CACHE.set(key, m);
    SHARED_MAT.add(m);
  }
  return m;
}

/** the front marks' matte white. Never emissive: a robot part does not glow (owner, 2026-09-27). */
function frontBarMat(): THREE.MeshStandardMaterial {
  return solidMat(BB_FRONT_INK, 0.45, 0.05);
}

const MATS = new Map<string, THREE.MeshStandardMaterial>();
/** a material every robot shares: never disposed with a group, and twinned once by the physical
 *  tier even though it carries a map (`userData.bbShared`, `renderSurfaceRobots.ts`) */
export function kitMat(key: string, p: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial {
  let m = MATS.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial(p);
    m.userData.bbShared = true;
    MATS.set(key, m);
    SHARED_MAT.add(m);
  }
  return m;
}
/** small parts of many colours in one mesh */
export const mixMat = (): THREE.MeshStandardMaterial => kitMat('mix', { vertexColors: true, roughness: 0.55, metalness: 0.15 });
const TINT = new THREE.Color();
/** paint a part for `mixMat` */
export function paint(g: THREE.BufferGeometry, hex: string): THREE.BufferGeometry {
  TINT.set(hex);
  const n = g.getAttribute('position').count;
  const c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) TINT.toArray(c, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}

/** every mesh this module builds casts a shadow; nothing here receives one back onto itself
 * (the field floor/hive/flowers do that — see `renderScene.ts`'s `applyShadowFlags`). One call
 * per part rather than a post-hoc traversal, so a group rebuilt mid-match (`specKey` changing)
 * never has to be re-walked to pick the flag back up.
 *
 * `family` is WHAT THE PART IS MADE OF (`graphics/finishes.ts`'s `ROBOT_FAMILY_FINISH`), and it
 * is REQUIRED so a new part cannot be added without saying. It is an INERT tag on the MESH:
 * nothing in this chunk reads it, and the standard materials never see it. Only the lazy
 * physical-materials applier (`renderSurfaceRobots.ts`, the `materials: 'physical'` row) does, to
 * pick the part's twin — which is why the part is named here, where it is built, rather than
 * guessed there from a colour that a steel plate, a plastic wheel core and an aluminium bracket
 * all share. */
function cast<T extends THREE.Object3D>(o: T, family: RobotFamily): T {
  o.castShadow = true;
  return tag(o, family);
}
/** the same inert tag, for the few parts that cast no shadow (the signs, their frames, the decal,
 * the intake belts) */
function tag<T extends THREE.Object3D>(o: T, family: RobotFamily): T {
  o.userData.bbFamily = family;
  return o;
}

/** the shared alliance red, so a 3D robot matches the 2D view of the same match */
const RED = COLORS.red;
/** the one BIOBUZZ blue, not the shared `C.COLORS.blue` (`#3b82f6`, a DECODE/CR UI token at
 * OKLCH hue 259.8°). Owner bug 12, 2026-09-19 — `draw.ts`'s `ELEMENT_FILL` header has the
 * measurement and the reason the CAD's own rib colour was NOT taken. */
const BLUE = '#007be1';
/** the one rubber tone on the robot: a mecanum's roller barrels, an omni's, a traction tyre's
 *  band. (`WHEEL`, a second near-identical dark, is gone with the roller-stripe texture that was
 *  its only reader — see `BB_WHEEL_PARTS`.) */
const TREAD = '#262c35';
const ALU = '#98a3b2';
const ALU_DK = '#39414f';
const TURRET_RING = '#39414f';
const TURRET_BARREL = '#5c6676';
const SWEEPER = '#12161c';
const DUMPER_BUCKET = '#8a94a3';
const MOTOR = '#2b313a';

/**
 * COSMETICS — the 3D twin of `render/drawRobot.ts`'s `tintColor` (not imported: that module
 * pulls in `sim/field`/`sim/robot`, which have no business in this LAZY chunk — see the RENDER
 * lane's chunk-boundary rules above). Blends `accent` into a structural base colour so a
 * mechanism (a wheel, a roller hub) reads the cosmetic without losing its own material tone.
 * Every caller that adds an `accent` parameter below defaults it to that part's OWN base colour,
 * which makes `tint3d(base, base, amt) === base` — a true no-op, so every existing call site
 * that predates cosmetics (this file's own tests included) is unchanged.
 */
function hexToRgb3d(hex: string): [number, number, number] {
  const n = parseInt(hex.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function tint3d(base: string, accent: string, amt: number): string {
  const [br, bg, bb] = hexToRgb3d(base);
  const [ar, ag, ab] = hexToRgb3d(accent);
  const mix = (x: number, y: number) => Math.round(x + (y - x) * amt);
  return `#${[mix(br, ar), mix(bg, ag), mix(bb, ab)].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

// ─────────────────────────────────────────────────────────────────────────────
// DRIVETRAIN DIMENSIONS — inches. GEOMETRY, not physics: nothing below is read by the sim, and
// none of it changes a collider. APPROX, sized off ordinary FTC hardware, and deliberately
// INDEPENDENT of `spec.heightIn`: a drivetrain does not get taller because the robot above it
// does, which is the whole of complaint #9.
// ─────────────────────────────────────────────────────────────────────────────

/**
 * side-plate height — a real drivetrain is a 4-ish inch channel, and this is the number that
 * decides how much of a robot reads as "chassis".
 *
 * ⚠️ IT IS `BB_DECK_Z`, IMPORTED, NOT A LOCAL 4.6. The whole turret stack is measured up from the
 * deck (`BB_TURRET_RING_H`, `BB_TURRET_PLATE_TOP_Z`, `BB_TURRET_AXLE_Z`) and that stack is in
 * `config.ts` now, so the deck cannot be a second number typed here. The drivetrain's side plate
 * IS the deck's height by construction, which is the statement this line makes.
 */
const BB_PLATE_H = BB_DECK_Z;
/** plate thickness. The OUTER plate's outer face is the frame line, so the footprint of the
 * built group is exactly `spec.length × spec.width`. */
const BB_PLATE_T = 0.22;
/** ⚠️ THE WHEEL CHANNEL'S OWN DIMENSIONS (`BB_WHEEL_R`, `BB_WHEEL_W`, `BB_PLATE_GAP`) ARE NOT
 *  DECLARED HERE ANY MORE. They are the goBILDA 104 mm mecanum's radius and width, so they are
 *  declared with the part they come from — see `BB_WHEEL_PARTS` below. They used to be a typed
 *  "4-in wheel, the FTC default", which was neither the wheel the owner asked for nor the 104 mm
 *  `C.WHEEL_DIAMETER_MM` the sim's own top speed is derived from. */
/** square section of the cross members, the belly pan and the tower uprights. */
const BB_RAIL_T = 0.95;

/** the drivetrain's inner clear width (between the two inner plates) for a given chassis. */
function innerHalfWidth(spec: Pick<RobotSpec, 'width'>): number {
  return Math.max(0.6, spec.width / 2 - BB_PLATE_T * 2 - BB_PLATE_GAP);
}
/** `innerHalfWidth`, for the RENDER lane (the face a drive motor is bolted to) */
export const bbInnerHalfWidth = (spec: Pick<RobotSpec, 'width'>): number => innerHalfWidth(spec);
/** the belly pan (`buildFrame`): its centre height, thickness and length. Its top face is the
 *  floor the bay's hubs and battery stand on (`bbBayLayout`). */
const BB_PAN_Z = 0.85;
const BB_PAN_T = 0.22;
function bbPanLength(spec: Pick<RobotSpec, 'length'>): number {
  return spec.length - BB_RAIL_T * 2.6;
}

/**
 * ⚠️ NOTHING HERE DRAWS `heightIn`, AND THAT IS THE POINT (owner, 2026-09-18).
 *
 * The first pass at complaint #9 carried the declared height as an open two-post mast on a free
 * chassis edge. It answered the wrong question: a bare goalpost standing on the deck IS "tall for
 * no apparent reason", just in a thinner shape. A ROBOT'S VISUAL HEIGHT IS WHATEVER ITS
 * MECHANISMS REACH. `heightIn` is a collider extent (R105.A's sizing volume, and what `sim3d`
 * builds its cuboid from); the match view does not indicate it at all, and the one place it is
 * shown is the BUILDER turntable, as a dashed measurement outline that is visibly not hardware
 * (`renderPreview.ts`). Do not reintroduce a height indicator here.
 */

/**
 * ⚠️ HOW FAR ONE PART STANDS PROUD OF ANOTHER WHERE THEIR FACES WOULD OTHERWISE SHARE A PLANE (in).
 * Two faces in one plane, facing the same way, in different materials z-fight: the depth test
 * picks a winner per pixel and the winner changes as the camera moves, which reads as the part
 * "meshing". The cameras' near plane is 1 in, so at the orbit camera's 620-in reach the depth
 * buffer resolves about 0.023 in; 0.04 clears it everywhere with margin. The RENDER lane's "no
 * co-planar faces" check holds built robots to 0.025.
 */
const BB_PROUD = 0.04;

/** a box, pre-placed — the merge below wants world-space geometry, not meshes. */
function boxAt(sx: number, sy: number, sz: number, x: number, y: number, z: number): THREE.BoxGeometry {
  const g = new THREE.BoxGeometry(sx, sy, sz);
  g.translate(x, y, z);
  return g;
}

/**
 * A BOX WITH EVERY EDGE BROKEN BY A 45° FLAT, exactly `sx × sy × sz` (2026-10-10, owner: "Make the
 * robots more high quality").
 *
 * A machined or laser-cut part has no knife edge: the edge break is a narrow flat at 45°, and it is
 * what catches the light along every edge of a real robot. At the chase camera's ~13 px/in a
 * 0.04-in flat is under a pixel wide and still reads, as a bright line, which is the point. 26 flat
 * faces, 44 triangles, flat normals — deliberately not a rounded box (`RoundedBoxGeometry` is 108+
 * triangles and its smooth normals look soft on a 0.2-in plate). A chamfer only REMOVES material,
 * so the bounding box is the plain box's and no collider is claimed.
 *
 * `c <= 0` returns the plain `BoxGeometry`, so a caller that passes `0` (the Low tier) builds
 * exactly what it built before. Non-indexed, with `position`, `normal` and `uv`, like every other
 * part `framePart` merges.
 */
function chamferBox(sx: number, sy: number, sz: number, c: number): THREE.BufferGeometry {
  if (!(c > 0)) return new THREE.BoxGeometry(sx, sy, sz);
  const h = [sx / 2, sy / 2, sz / 2];
  // never more than most of a half-extent: a thin part keeps a flat face on each side
  const k = Math.min(c, ...h.map((v) => v * 0.45));
  // the corner `s` (±1 per axis) pulled in by `k` along the two axes other than `a`: the vertex of
  // the corner that lies on the face whose normal is axis `a`
  const P = (s: readonly number[], a: number): number[] => h.map((v, i) => s[i] * (i === a ? v : v - k));
  const pos: number[] = [];
  const nrm: number[] = [];
  const uv: number[] = [];
  const tri = (A: number[], B: number[], C: number[]): void => {
    const u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]];
    const w = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
    let n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    // the solid is convex and centred on the origin, so a face's outward normal points away from it
    const cen = [A[0] + B[0] + C[0], A[1] + B[1] + C[1], A[2] + B[2] + C[2]];
    if (n[0] * cen[0] + n[1] * cen[1] + n[2] * cen[2] < 0) {
      [B, C] = [C, B];
      n = n.map((q) => -q);
    }
    const len = Math.hypot(n[0], n[1], n[2]) || 1;
    n = n.map((q) => q / len);
    // box-style UVs in inches: the two axes the face is most nearly flat in
    const ax = Math.abs(n[0]) >= Math.abs(n[1]) && Math.abs(n[0]) >= Math.abs(n[2]) ? 0 : Math.abs(n[1]) >= Math.abs(n[2]) ? 1 : 2;
    const [ua, va] = ax === 0 ? [1, 2] : ax === 1 ? [0, 2] : [0, 1];
    for (const p of [A, B, C]) {
      pos.push(p[0], p[1], p[2]);
      nrm.push(n[0], n[1], n[2]);
      uv.push(p[ua], p[va]);
    }
  };
  const quad = (A: number[], B: number[], C: number[], D: number[]): void => {
    tri(A, B, C);
    tri(A, C, D);
  };
  const corner = (a: number, sa: number, b: number, sb: number, t: number, st: number): number[] => {
    const s = [0, 0, 0];
    s[a] = sa;
    s[b] = sb;
    s[t] = st;
    return s;
  };
  for (let a = 0; a < 3; a++) {
    const b = (a + 1) % 3;
    const t = (a + 2) % 3;
    for (const sa of [1, -1]) {
      // the face whose normal is axis `a`: its four corners in order round it
      quad(
        P(corner(a, sa, b, 1, t, 1), a),
        P(corner(a, sa, b, -1, t, 1), a),
        P(corner(a, sa, b, -1, t, -1), a),
        P(corner(a, sa, b, 1, t, -1), a),
      );
      for (const sb of [1, -1]) {
        // the edge flat between face `a` and face `b`, running along axis `t`
        const hi = corner(a, sa, b, sb, t, 1);
        const lo = corner(a, sa, b, sb, t, -1);
        quad(P(hi, a), P(hi, b), P(lo, b), P(lo, a));
      }
    }
  }
  // the eight corner triangles
  for (const s0 of [1, -1]) for (const s1 of [1, -1]) for (const s2 of [1, -1]) tri(P([s0, s1, s2], 0), P([s0, s1, s2], 1), P([s0, s1, s2], 2));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}
/** `chamferBox`, pre-placed — `boxAt`'s twin */
function chamferBoxAt(sx: number, sy: number, sz: number, x: number, y: number, z: number, c: number): THREE.BufferGeometry {
  const g = chamferBox(sx, sy, sz, c);
  g.translate(x, y, z);
  return g;
}

/**
 * A FLAT SLAB OF `shape`, EXACTLY `[0, t]` THICK, ITS EDGES (HOLES INCLUDED) BROKEN BY A 45° FLAT OF
 * `c`. Three's bevel puts the cap at `−bevelThickness` and the side wall at `bevelSize +
 * bevelOffset` out from the outline, so a negative offset of `c` with size and thickness `c` gives
 * a cap inset by `c`, a wall exactly on the outline, and a slab `[−c, t − c]`, moved up by `c`.
 * `c <= 0` is the plain unbevelled extrusion every caller made before. Outlines CCW, holes CW (a
 * reversed outline extrudes with its caps facing inward), and no web under ~`4c`, or the two insets
 * meet.
 */
function plateExtrude(shape: THREE.Shape, t: number, c: number, curveSegments = 8): THREE.ExtrudeGeometry {
  if (!(c > 0)) return new THREE.ExtrudeGeometry(shape, { depth: t, bevelEnabled: false, curveSegments });
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: t - 2 * c,
    bevelEnabled: true,
    bevelThickness: c,
    bevelSize: c,
    bevelOffset: -c,
    bevelSegments: 1,
    curveSegments,
  });
  g.translate(0, 0, c);
  return g;
}

/**
 * A BORED RING, `rIn … rOut` across and `[0, h]` tall about the z axis, its two TOP edges broken by
 * a 45° flat of `c` — a lathe of a six-segment profile, `seg` steps round. The bottom edges are
 * square: the ring stands on the deck and nothing sees under it.
 *
 * Built by hand rather than as a bevelled `ExtrudeGeometry` because of the normals. An extrusion's
 * side wall is flat-shaded per facet, which at the 24 steps the turret ring had read as a row of
 * light and dark stripes round its rim in every close-up; here each profile segment keeps its own
 * normal (crisp edges across the profile) while the normal turns smoothly round the axis. UVs in
 * inches: plan position on the flat faces, arc length × height on the walls. Non-indexed.
 */
function chamferRing(rIn: number, rOut: number, h: number, c: number, seg: number): THREE.BufferGeometry {
  const k = Math.min(c, (rOut - rIn) * 0.45, h * 0.45);
  // the profile (r, z), wound so `(dz, −dr)` is the outward normal of each segment
  const P: [number, number][] = [
    [rIn, 0],
    [rOut, 0],
    [rOut, h - k],
    [rOut - k, h],
    [rIn + k, h],
    [rIn, h - k],
  ];
  const pos: number[] = [];
  const nrm: number[] = [];
  const uv: number[] = [];
  const vtx = (r: number, z: number, a: number): number[] => [r * Math.cos(a), r * Math.sin(a), z];
  for (let i = 0; i < P.length; i++) {
    const [r0, z0] = P[i];
    const [r1, z1] = P[(i + 1) % P.length];
    const len = Math.hypot(r1 - r0, z1 - z0);
    const nr = (z1 - z0) / len;
    const nz = -(r1 - r0) / len;
    // a flat face takes plan UVs, anything else arc length × height
    const flat = Math.abs(nz) > 0.999;
    for (let j = 0; j < seg; j++) {
      const a0 = (j / seg) * Math.PI * 2;
      const a1 = ((j + 1) / seg) * Math.PI * 2;
      const quad: [number, number, number][] = [
        [r0, z0, a0],
        [r1, z1, a0],
        [r1, z1, a1],
        [r0, z0, a1],
      ];
      // two triangles, wound so the face normal agrees with the profile's outward normal
      const am = (a0 + a1) / 2;
      const want = [nr * Math.cos(am), nr * Math.sin(am), nz];
      for (const t of [
        [0, 1, 2],
        [0, 2, 3],
      ]) {
        let tri = t.map((q) => quad[q]);
        const [A, B, C] = tri.map((q) => vtx(q[0], q[1], q[2]));
        const u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]];
        const w = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
        const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
        if (n[0] * want[0] + n[1] * want[1] + n[2] * want[2] < 0) tri = [tri[0], tri[2], tri[1]];
        for (const [r, z, a] of tri) {
          pos.push(...vtx(r, z, a));
          nrm.push(nr * Math.cos(a), nr * Math.sin(a), nz);
          uv.push(flat ? r * Math.cos(a) : a * r, flat ? r * Math.sin(a) : z);
        }
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}

/**
 * ONE MERGED, CACHED MESH per (key, material) — the draw-call budget, and the reason the new
 * drivetrain does not cost four times what the box did.
 *
 * A robot's frame is ~16 separate boxes and plates, all static relative to the chassis and all
 * one material. Merged they are ONE draw call (two with the shadow pass) instead of sixteen, and
 * because the merge is keyed on the dimensions that produced it, four robots on the same build
 * share the buffer. The source geometries are temporaries and are disposed the moment the merge
 * has copied them; only the merged result is registered as SHARED.
 */
const FRAME_CACHE = new Map<string, THREE.BufferGeometry>();
/**
 * ⚠️ **THE CACHE IS BOUNDED BY REFERENCE COUNT, AND THE GROUPS ARE WHAT HOLD THE REFERENCES**
 * (2026-10-10). Every key a group used while `buildRobotGroup` built it is counted against that
 * group (`userData.frameKeys`) and handed back by `disposeRobotGroup`. An entry no live group
 * holds is kept while it is among the `FRAME_KEEP_UNUSED` most recently used of those, and
 * disposed after that. It used to grow without a bound — every drag of a builder slider is a new
 * layout — and the High chassis (cut side plates, broken edges) made each layout about 2.5× the
 * bytes: measured over a 200-build builder sweep, 10.1 MB of positions before against 25.5 MB
 * after, unbounded either way. A geometry a live group still uses is never disposed; one built
 * outside a group (the RENDER lane's part builders, the scene-preview's wheel rig) is merely
 * re-uploaded if it is drawn after being let go, which is what three does with a disposed
 * geometry.
 */
const FRAME_REFS = new Map<string, number>();
const FRAME_KEEP_UNUSED = 96;
/** the keys the group being built has used — set by `buildRobotGroup` for the length of one build */
let frameClaims: Set<string> | null = null;
/** how much the merge cache holds: entries and position bytes. EXPORTED for the RENDER lane, which
 *  sweeps builder-style rebuilds and bounds the growth (`robot/cache`). */
export function bbFrameCacheStats(): { entries: number; bytes: number; held: number } {
  let bytes = 0;
  for (const g of FRAME_CACHE.values()) bytes += (g.getAttribute('position')?.array as Float32Array | undefined)?.byteLength ?? 0;
  let held = 0;
  for (const n of FRAME_REFS.values()) if (n > 0) held++;
  return { entries: FRAME_CACHE.size, bytes, held };
}
/** dispose the least recently used entries no live group holds, past `FRAME_KEEP_UNUSED` */
function evictFrameParts(): void {
  let unused = 0;
  for (const k of FRAME_CACHE.keys()) if (!(FRAME_REFS.get(k)! > 0)) unused++;
  if (unused <= FRAME_KEEP_UNUSED) return;
  // the map is in least-recently-used order: `framePart` moves a hit to the end
  for (const [k, g] of FRAME_CACHE) {
    if (unused <= FRAME_KEEP_UNUSED) break;
    if (FRAME_REFS.get(k)! > 0) continue;
    FRAME_CACHE.delete(k);
    FRAME_REFS.delete(k);
    SHARED_GEO.delete(g);
    g.dispose();
    unused--;
  }
}
function framePart(key: string, build: () => THREE.BufferGeometry[]): THREE.BufferGeometry {
  frameClaims?.add(key);
  const hit = FRAME_CACHE.get(key);
  if (hit) {
    // most recently used last, which is the order `evictFrameParts` reads
    FRAME_CACHE.delete(key);
    FRAME_CACHE.set(key, hit);
    return hit;
  }
  const built = build();
  // ⚠️ **EVERY PART IS FLATTENED TO NON-INDEXED FIRST, AND THAT IS NOT TIDINESS.**
  // `mergeGeometries` refuses a list that mixes indexed and non-indexed buffers — it logs and
  // returns `null`, and the fallback below then hands back `parts[0]`, so the merge SILENTLY
  // DROPS EVERY PART AFTER THE FIRST. A `BoxGeometry` is indexed and an `ExtrudeGeometry` is not,
  // so any part built from both came out as whichever piece happened to be first: a hood arm as
  // its bare rim, a swerve pod as one fork plate. It has cost two rounds of owner feedback, both
  // times on a build whose whole point was the piece that vanished. Normalizing here makes the
  // mistake unmakeable instead of leaving each caller to remember.
  const parts = built.map((p) => (p.index ? p.toNonIndexed() : p));
  const merged = mergeGeometries(parts, false) ?? parts[0];
  for (const p of new Set([...built, ...parts])) if (p !== merged) p.dispose();
  FRAME_CACHE.set(key, merged);
  SHARED_GEO.add(merged);
  return merged;
}

// ═══════════════════════════════════════════════════════════════════════════════════════════
// THE DRIVE WHEELS — THE REAL PARTS, MODELLED, AND NOTHING ABOUT THEM PAINTED
// ═══════════════════════════════════════════════════════════════════════════════════════════
/**
 * ⚠️ **THERE USED TO BE A SLANTED-STRIPE `CanvasTexture` ON EVERY ROLLER WHEEL, AND IT WAS WRONG
 * ON MORE DRIVETRAINS THAN IT WAS RIGHT ON** (owner, 2026-09-21: "Make the wheels be rendered
 * accurately. Gobilda 104mm gripforce mecanum wheel, gobilda omni wheel"; then, on the shipped
 * picture, "it makes no sense for the wheel to have slant patterns" / "which is how it is right
 * now").
 *
 * One 64×64 canvas of diagonal lines was stretched over a bare `CylinderGeometry` and handed to
 * MECANUM, to an X-drive's OMNIS and to a BUTTERFLY's corner set. A 45° slant is a statement
 * about HARDWARE — it is the roller axis of a mecanum wheel and of nothing else — so painting it
 * on an omni claimed a wheel that slides along its own rim, which is the opposite of what a
 * tangential roller does. The drawing could not be fixed by choosing better stripes, because the
 * thing being drawn was not a wheel.
 *
 * So every drive wheel is MODELLED from the manufacturer's published dimensions instead, and it
 * is modelled at BOTH detail levels: the SHAPE never changes with the graphics preset, only the
 * tessellation does (`BbWheelDetail`, `WHEEL_LOD`). Low still gets eleven real barrel rollers on
 * real 45° axles — just five-sided ones. A tier has never been a reason to lie about the machine.
 *
 * ── WHAT EACH DRIVETRAIN CARRIES, AND WHY ──────────────────────────────────────────────────
 *   MECANUM / BUTTERFLY's corner set — goBILDA 104 mm GripForce Mecanum, handed per corner.
 *   X-DRIVE                          — goBILDA 96 mm Omni, the largest omni goBILDA sells.
 *   TANK / BUTTERFLY's inboard set   — goBILDA 96 mm Hogback Traction.
 *   SWERVE pod                       — goBILDA 72 mm Hogback Traction (a pod has 4.34 in of
 *                                      headroom under the deck; see `BB_POD_WHEEL_R`).
 *
 * ⚠️ **NOTHING HERE IS READ BY THE SIM**, exactly as before — this block is geometry. The one
 * number that now agrees with the sim rather than merely sitting near it is the mecanum
 * DIAMETER: `C.WHEEL_DIAMETER_MM` is 104, the figure `C.SPEED_PER_RPM` derives the drivetrain's
 * top speed from, and the drawn wheel was a typed 4.00 in (101.6 mm) beside it. It is the same
 * 104 mm wheel in both places now.
 */
const MM = 1 / 25.4;

/**
 * ONE WHEEL AS THE CATALOGUE SELLS IT. Every field is either PUBLISHED (cited at the constant
 * that fills it) or DERIVED from published ones; nothing is styled. `rollers: 0` is a plain
 * traction tyre, which is the absence of the whole roller mechanism rather than a variant of it.
 */
interface BbWheelPart {
  /** outer radius — half the published diameter. */
  r: number;
  /** overall width across the wheel, outside face to outside face. */
  w: number;
  /** rollers per ROW. A mecanum has one row; an omni has two, staggered half a pitch. */
  rollers: number;
  rows: number;
  /** the angle between a roller's OWN axis and the WHEEL's axle: 45° mecanum, 90° omni. */
  rollerAngle: number;
  /** the roller's radius at its waist, and its length along its own axis. */
  rollerR: number;
  rollerL: number;
  /** side/core plate thickness and outer radius. */
  plateT: number;
  plateR: number;
}

// ── goBILDA 104 mm GripForce Mecanum Wheel, SKU 3625-0202-0104 ───────────────────────────────
// PUBLISHED (gobilda.com product page): "Ø104mm"; "The 11 rollers deliver an incredibly smooth
// ride while minimizing wheel width"; "40A Durometer Silicone Rubber Rollers"; "steel side
// plates"; "236g Each"; sold as a four-wheel SET (two left-slant, two right-slant).
// The 45° roller axis is not spelled out by goBILDA and does not need to be: it is the definition
// of a mecanum wheel, and AndyMark states it for the equivalent part ("Angle: 45 degrees
// (standard for mecanum design)").
const BB_MEC_R = (104 * MM) / 2;
/** rollers per wheel — PUBLISHED, the one roller count in this file that is not a choice. */
const BB_MEC_ROLLERS = 11;
/** steel, so THIN. APPROX: goBILDA publishes no plate thickness; 1.5 mm is ordinary sheet. */
const BB_MEC_PLATE_T = 1.5 * MM;
/**
 * the roller's waist radius. ⚠️ APPROX, but BOUNDED, not picked: eleven parallel 45° rollers on a
 * Ø104 rim sit `2ρ·sin(π/11)·cos45°` apart measured PERPENDICULAR to their own axes, so anything
 * at or past half of that makes the neighbours interpenetrate — the ceiling is 0.346 in and this
 * is 0.31, which leaves the 0.07-in daylight a real wheel has. `mecanumChecks` re-derives it.
 */
const BB_MEC_ROLLER_R = 0.31;
/**
 * ⚠️ **goBILDA PUBLISHES NO WIDTH FOR THIS WHEEL, AND 48 mm IS DERIVED RATHER THAN GUESSED.** A
 * mecanum's rollers have to OVERLAP in azimuth or the wheel drops into a gap between them once a
 * revolution; each roller covers `rollerL·sin45°` of circumference against a pitch of `2πρ/11`,
 * and the width is what sets `rollerL`. 48 mm puts that overlap at 1.68×, which is the ordinary
 * figure for a mecanum of this size — 37 mm would be the bare minimum (overlap exactly 1.0) and
 * is visibly too narrow. APPROX, and flagged as such wherever it is used.
 */
const BB_MEC_W = 48 * MM;
const BB_MECANUM: BbWheelPart = {
  r: BB_MEC_R,
  w: BB_MEC_W,
  rollers: BB_MEC_ROLLERS,
  rows: 1,
  rollerAngle: Math.PI / 4,
  rollerR: BB_MEC_ROLLER_R,
  // the roller spans the clear width between the two plates, at 45°, so its AXIAL extent is
  // exactly that clear width — which is what makes a mecanum's tread continuous across its face
  rollerL: (BB_MEC_W - 2 * BB_MEC_PLATE_T - 0.1) * Math.SQRT2,
  plateT: BB_MEC_PLATE_T,
  // the plates carry the roller axles, so they reach a little past the roller centre-line and
  // stop well inside the rolling radius — the rollers are what touches the mat, not the steel
  plateR: BB_MEC_R - BB_MEC_ROLLER_R * 0.65,
};

// ── goBILDA 96 mm Omni Wheel, SKU 3624-0014-0096 ─────────────────────────────────────────────
// PUBLISHED (gobilda.com product page): Ø96 mm; 50A rollers; "The core of the wheel is offset 8mm
// on one side and 12mm on the other"; 14 mm centre thru-hole plus eight 16 mm-pattern and eight
// 32 mm-pattern thru-holes; 119 g.
// ⚠️ **96 mm IS THE LARGEST OMNI goBILDA SELLS** — the catalogue is 32 / 48 / 72 / 96 mm, and
// there is no 104. So an X-drive does NOT ride on the mecanum's rolling radius and must not be
// drawn as if it did: it is 0.157 in smaller in the radius, which is the real trade a team makes.
// The 48 mm is goBILDA's own odometry-pod wheel and the 32 mm is smaller still; 72 mm would fit
// but throws away rolling radius for nothing on a drivetrain this size.
const BB_OMNI_R = (96 * MM) / 2;
/** ⚠️ APPROX — goBILDA publishes no roller count. Nine per row is what the tiling asks for: an
 *  omni's rollers lie END TO END around the rim (their axes ARE the tangent), so the pitch
 *  `2ρ·sin(π/9)` = 1.16 in is the roller length, which at a 0.20-in waist is the stubby barrel
 *  the part actually has. Two rows staggered half a pitch is PUBLISHED, in the offset core. */
const BB_OMNI_ROLLERS = 9;
const BB_OMNI_ROLLER_R = 0.2;
const BB_OMNI_PLATE_T = 0.09;
/** DERIVED, not typed: the two rows sit either side of the core plate and an omni roller's extent
 *  along the AXLE is just its own diameter (its length runs tangentially), so the wheel is exactly
 *  `plate + 4·rollerR` wide — 22.5 mm, which is what a 96 mm omni measures. */
const BB_OMNI_W = BB_OMNI_PLATE_T + 4 * BB_OMNI_ROLLER_R;
const BB_OMNI: BbWheelPart = {
  r: BB_OMNI_R,
  w: BB_OMNI_W,
  rollers: BB_OMNI_ROLLERS,
  rows: 2,
  rollerAngle: Math.PI / 2,
  rollerR: BB_OMNI_ROLLER_R,
  rollerL: 2 * (BB_OMNI_R - BB_OMNI_ROLLER_R) * Math.sin(Math.PI / BB_OMNI_ROLLERS) * 0.92,
  plateT: BB_OMNI_PLATE_T,
  plateR: BB_OMNI_R - BB_OMNI_ROLLER_R + 0.1,
};

// ── goBILDA Hogback Traction Wheels, SKUs 3626-0014-0096 and 3626-0014-0072 ──────────────────
// PUBLISHED (gobilda.com product pages): Ø96 mm / 82 g and Ø72 mm / 55 g, both 50A, both
// "Plastic Core with Rubber Tread" with a bonded silicone tread and a "slight tread crown".
// ⚠️ APPROX: no width is published for either. 32 mm and 28 mm are ordinary for the size, and the
// CROWN is published, so the tyre is a lathe with a crowned profile rather than a cylinder.
const BB_TRACTION_R = (96 * MM) / 2;
const BB_TRACTION_W = 32 * MM;
const BB_POD_TRACTION_R = (72 * MM) / 2;
const BB_POD_TRACTION_W = 28 * MM;
/** how far the crown stands proud of the tyre's own shoulders (in). PUBLISHED as "slight". */
const BB_TREAD_CROWN = 0.05;
function tractionPart(r: number, w: number): BbWheelPart {
  return {
    r,
    w,
    rollers: 0,
    rows: 0,
    rollerAngle: 0,
    rollerR: 0,
    rollerL: 0,
    // the plastic CORE, which on a Hogback is most of the wheel and shows on both faces; the
    // rubber is a bonded band round it
    plateT: w,
    plateR: r * 0.7,
  };
}
const BB_TRACTION = tractionPart(BB_TRACTION_R, BB_TRACTION_W);
const BB_POD_TRACTION = tractionPart(BB_POD_TRACTION_R, BB_POD_TRACTION_W);

export type BbWheelKind = 'mecanum' | 'omni' | 'traction' | 'podTraction';
export const BB_WHEEL_PARTS: Record<BbWheelKind, BbWheelPart> = {
  mecanum: BB_MECANUM,
  omni: BB_OMNI,
  traction: BB_TRACTION,
  podTraction: BB_POD_TRACTION,
};

/**
 * THE WHEEL CHANNEL — sized by the WIDEST wheel any drivetrain puts in it, which is the mecanum.
 *
 * ⚠️ **THERE IS NO `BB_WHEEL_R` ANY MORE, AND ITS ABSENCE IS THE POINT.** A single "the wheel
 * radius" was what let a tank, an X-drive and a swerve pod all be drawn at the mecanum's size;
 * every drivetrain reads its own part out of `BB_WHEEL_PARTS` now, through `wheelKindOf`. What
 * legitimately IS one number is the CHANNEL's width — `BB_PLATE_GAP`, `endWheelSpanY`, the corner
 * end plates — because that is one pocket cut for the biggest thing that goes in it, so a tank's
 * narrower 96 mm Hogback simply has room to spare. Sizing the pocket per drivetrain would make a
 * frame that changes shape when the picker moves, for no gain a camera can see.
 */
const BB_WHEEL_W = BB_MECANUM.w;
/** clear gap between the inner and outer plate: the wheel lives in it, protected. */
const BB_PLATE_GAP = BB_WHEEL_W + 0.4;

/**
 * ⚠️ **THE TIER CHANGES DETAIL THE OUTLINE DOES NOT DEPEND ON, NEVER THE MACHINE** (owner,
 * 2026-09-21: "of course, its fidelity and simplification should depend on graphics settings"). On
 * a wheel that is the tessellation; since 2026-10-10 the same level also adds the chassis and bay
 * detail listed at `ROBOT_LOD` below.
 *
 * Two levels, because the honest question a wheel asks the GPU is "how many sides does a barrel
 * get", and a third answer between five and eight buys nothing measurable. What a level may NOT
 * change is the roller COUNT, the roller ANGLE or the handedness — those are the machine, and a
 * player on Low is looking at the same robot as a player on Ultra.
 */
export type BbWheelDetail = 'low' | 'high';

/**
 * WHICH LEVEL A DEVICE GETS — and it is read off the settings that already exist, because §4.4's
 * table has no room for a seventeenth dial and this does not need one.
 *
 * TWO existing inputs, and each is doing its own job rather than being borrowed:
 *  • **`meshDetail`** is literally "which decimation of the geometry" — the row that already
 *    picks `field.glb` vs `field-low.glb` and the one row the UI already warns needs a rebuild.
 *    Set to `low` by hand on any preset, it means low here too. That is the setting keeping its
 *    promise, not an override.
 *  • **`tier`** is the preset COLUMN, which is how the PIXEL BUDGET is already chosen
 *    (`GFX_PIXEL_BUDGET`) for exactly the reason that applies here: there is no single setting
 *    that separates Medium from High — their sixteen values differ only in AA, shadows and
 *    element shadows, none of which is about mesh density — and Medium is a budget, not a
 *    preference for coarse wheels. So Low and Medium get the cheap tessellation and High and
 *    Ultra the full one, which is the split the request asks for.
 *
 * The REPLAY EXPORT passes a fixed `high` column (`opts.quality`), so an exported frame always
 * gets the full wheel whatever the machine rendering it is set to.
 */
export function bbWheelDetail(settings: Pick<GraphicsSettings, 'meshDetail'>, tier: GraphicsTier): BbWheelDetail {
  if (settings.meshDetail === 'low') return 'low';
  return tier === 'low' || tier === 'medium' ? 'low' : 'high';
}

/** WOULD A ROBOT BUILT UNDER THESE SETTINGS NEED THE BAY CHUNK? (`warmBiobuzz3d` asks, so the chunk
 * lands before the first High build and not after it) */
export function bbWantsBay(settings: Pick<GraphicsSettings, 'meshDetail'>, tier: GraphicsTier): boolean {
  return ROBOT_LOD[bbWheelDetail(settings, tier)].bay;
}

const WHEEL_LOD: Record<BbWheelDetail, {
  /** sides of a roller barrel, and profile samples along it. */
  rollerSeg: number;
  rollerPts: number;
  /** sides of a plate / tyre lathe, and profile samples across a crowned tyre. */
  plateSeg: number;
  tyrePts: number;
  /** lightening holes in a side plate (0 = a plain disc), and axial tread bars on a tyre. */
  holes: number;
  ribs: number;
}> = {
  low: { rollerSeg: 5, rollerPts: 3, plateSeg: 12, tyrePts: 2, holes: 0, ribs: 0 },
  high: { rollerSeg: 7, rollerPts: 5, plateSeg: 20, tyrePts: 3, holes: 6, ribs: 16 },
};

/**
 * THE SAME LEVEL, READ BY THE CHASSIS AND THE MECHANISMS. `detail` is already in `sync`'s rebuild
 * key and the preview's; the lazy chunk landing (`|bay`, `onBayReady`) is keyed beside it, so a High
 * robot built before it rebuilds once.
 *
 * It may change what the outline does not depend on: edge breaks (`chamferBox`, `plateExtrude`,
 * `chamferRing`), steps round a curve (`TRUSS_SEGS`, `roundSeg`), and whether the parts bolted to the
 * plates and the full hub, pack and motors are drawn (`kitChassis.ts`, `renderBay.ts`). Every tier
 * has the same plates, pockets, layout (`bbBodyLayout`) and colours.
 *
 * ⚠️ **`low` IS THE CHEAP BUILD, AND THE RENDER LANE PINS ITS COST** (`robot/lod`): a Low path is the
 * plain builder with a break of 0, and any change to its triangle count has to be re-measured there.
 */
const ROBOT_LOD: Record<BbWheelDetail, { chamfer: boolean; bay: boolean }> = {
  low: { chamfer: false, bay: false },
  high: { chamfer: true, bay: true },
};
/** an edge break of `c` on High, none on Low */
function edgeFor(detail: BbWheelDetail, c: number): number {
  return ROBOT_LOD[detail].chamfer ? c : 0;
}
/** the turret ring's steps round on High (`chamferRing`). Low's extrusion has the same 48 points
 *  round its rim; what High changes is the normals across them and the broken top edges. */
const TURRET_RING_SEG_HIGH = 48;
/** a round part's steps round: `low` on Low, `high` on High. The shooter's flywheel, motor, pulleys
 *  and shafts read as polygons in a close-up at Low's 8–14; a silhouette is tessellation, which is
 *  what the tier may change. Every High count is a multiple of four, so a part's extents along its
 *  own axes are its true radius on both levels or larger, never smaller. */
function roundSeg(detail: BbWheelDetail, low: number, high: number): number {
  return ROBOT_LOD[detail].chamfer ? high : low;
}

/**
 * THE BARREL PROFILE OF ONE ROLLER — DERIVED, NOT STYLED.
 *
 * A mecanum or omni roller is neither a cylinder nor an ellipse: its surface has to lie ON the
 * WHEEL's own outer cylinder, or the wheel thumps once per roller. Put the roller's axis `ρ` from
 * the wheel axle and tilt it `α` off it; a point `s` along the roller then sits
 * `hypot(ρ, s·sin α)` from the axle, so the roller's radius there must be `R − hypot(ρ, s·sin α)`.
 * At the waist that is exactly `rollerR` by construction; at the ends it tapers, and by how much
 * is the wheel's arithmetic rather than a taste call. It is also why an omni roller (α = 90°) is
 * the stubbier, more sharply waisted barrel of the two — the taper runs at full rate.
 *
 * The two `0.02` end points are the flat caps: a `LatheGeometry` whose profile does not reach the
 * axis is an open tube, and an open tube's back faces show through the wheel from the far side.
 */
function barrelProfile(part: BbWheelPart, pts: number): THREE.Vector2[] {
  const rho = part.r - part.rollerR;
  const sinA = Math.sin(part.rollerAngle);
  const out: THREE.Vector2[] = [new THREE.Vector2(0.02, -part.rollerL / 2)];
  for (let i = 0; i <= pts; i++) {
    const s = -part.rollerL / 2 + (part.rollerL * i) / pts;
    out.push(new THREE.Vector2(Math.max(0.03, part.r - Math.hypot(rho, s * sinA)), s));
  }
  out.push(new THREE.Vector2(0.02, part.rollerL / 2));
  return out;
}

/**
 * EVERY ROLLER ON ONE WHEEL, placed in the wheel's own frame (axle = local +y, the convention
 * `CylinderGeometry` already uses here so a wheel needs no rotation to face outward).
 *
 * ⚠️ **`hand` IS THE WHOLE OF MECANUM HANDEDNESS, AND THE SIGN IS THE ONE THING TO GET RIGHT.**
 * A roller's axis is `cos α·ŷ − hand·sin α·t̂` — the axle direction, leaned into the circumference
 * one way or the other. The azimuths are phased so a roller sits exactly at TOP DEAD CENTRE,
 * which is both the only roller a top-down camera can see and what `mecanumChecks` measures: at
 * the top, `t̂ = −x̂`, so `hand = +1` points that roller along `(+1, +1)` in the chassis plane —
 * forward-and-left, i.e. a LEFT-slant wheel, which goes at the FRONT-LEFT and REAR-RIGHT corners
 * (AndyMark, on the equivalent part: "right wheels at the FRONT RIGHT and the REAR LEFT position,
 * while the 'left' wheel would be in the FRONT LEFT and REAR RIGHT"; REV: "Following diagonal
 * lines created from the angle of the rollers should form an 'X' … viewed from above").
 * `buildWheels` picks it with `x * sy >= 0 ? 1 : -1`, which is the SAME expression the 2D sprite
 * hatches its rollers by — so the two views cannot disagree about which wheel is which.
 */
function rollerGeometries(part: BbWheelPart, detail: BbWheelDetail, hand: 1 | -1): THREE.BufferGeometry[] {
  const lod = WHEEL_LOD[detail];
  const rho = part.r - part.rollerR;
  const cosA = Math.cos(part.rollerAngle);
  const sinA = Math.sin(part.rollerAngle);
  const profile = barrelProfile(part, lod.rollerPts);
  const out: THREE.BufferGeometry[] = [];
  // the rows sit either side of the core plate; ONE row sits on it
  const rowYs = part.rows > 1 ? [-(part.plateT / 2 + part.rollerR), part.plateT / 2 + part.rollerR] : [0];
  for (let row = 0; row < rowYs.length; row++) {
    // ⚠️ THE SECOND ROW IS STAGGERED HALF A PITCH, which is the entire point of a two-row omni:
    // one row's rollers cover the gaps the other leaves, so the wheel never rolls off the end of
    // a roller onto nothing. Drawing both rows in phase is a wheel with a flat spot.
    const phase = Math.PI / 2 + (row * Math.PI) / part.rollers;
    for (let i = 0; i < part.rollers; i++) {
      const theta = phase + (i * Math.PI * 2) / part.rollers;
      const rx = Math.cos(theta);
      const rz = Math.sin(theta);
      // radial, and the tangent it leans into
      const rad = new THREE.Vector3(rx, 0, rz);
      const tan = new THREE.Vector3(-rz, 0, rx);
      const axis = new THREE.Vector3(0, cosA, 0).addScaledVector(tan, -hand * sinA).normalize();
      const third = new THREE.Vector3().crossVectors(rad, axis);
      const g = new THREE.LatheGeometry(profile, lod.rollerSeg);
      g.applyMatrix4(
        new THREE.Matrix4()
          .makeBasis(rad, axis, third)
          .setPosition(rx * rho, rowYs[row], rz * rho),
      );
      out.push(g);
    }
  }
  return out;
}

/**
 * THE SIDE (or CORE) PLATES — a disc with the hub pattern in it, lying in the wheel's x–z plane.
 *
 * The bore set is goBILDA's own, PUBLISHED for these wheels: a 14 mm centre thru-hole and eight
 * more on the 32 mm pattern. (The 16 mm pattern is published too and is NOT drawn: at 8 mm from
 * the axis its holes overlap the 14 mm bore itself, so at this scale it is a smudge rather than a
 * pattern.) At `low` the holes go and the plate is a plain disc — a hole you cannot resolve is
 * triangles spent on nothing.
 */
function plateGeometries(part: BbWheelPart, detail: BbWheelDetail): THREE.BufferGeometry[] {
  const lod = WHEEL_LOD[detail];
  // ⚠️ `rows === 1` IS THE ONLY TWO-PLATE CASE. A mecanum's rollers hang BETWEEN two side plates;
  // an omni's two rows sit either side of ONE core, and a traction wheel's core IS the wheel. The
  // first cut keyed on `rows > 1` and gave traction two plates at the same y, one inside the other.
  const ys = part.rows === 1 ? [-(part.w / 2 - part.plateT / 2), part.w / 2 - part.plateT / 2] : [0];
  const out: THREE.BufferGeometry[] = [];
  for (const y of ys) {
    let g: THREE.BufferGeometry;
    if (lod.holes > 0) {
      // each circle at the steps its size needs: the disc 22, the bore 8, a Ø0.2-in bolt hole 5
      const ring = (x: number, y: number, r: number, n: number): THREE.Vector2[] =>
        Array.from({ length: n }, (_, i) => new THREE.Vector2(x + r * Math.cos((i / n) * 2 * Math.PI), y + r * Math.sin((i / n) * 2 * Math.PI)));
      const shape = new THREE.Shape(ring(0, 0, part.plateR, 22));
      const boltR = (32 * MM) / 2;
      const holeR = Math.min(0.11, (boltR * Math.PI) / lod.holes / 2.2);
      shape.holes.push(new THREE.Path(ring(0, 0, (14 * MM) / 2, 8).reverse()));
      for (let i = 0; i < lod.holes; i++) {
        const a = (i * Math.PI * 2) / lod.holes;
        shape.holes.push(new THREE.Path(ring(Math.cos(a) * boltR, Math.sin(a) * boltR, holeR, 5).reverse()));
      }
      const ex = new THREE.ExtrudeGeometry(shape, { depth: part.plateT, bevelEnabled: false, steps: 1 });
      // the same one-line reorientation `platePlane` makes: shape-y → world z, depth → world −y
      ex.rotateX(Math.PI / 2);
      ex.translate(0, part.plateT / 2, 0);
      g = ex;
    } else {
      g = new THREE.CylinderGeometry(part.plateR, part.plateR, part.plateT, lod.plateSeg);
    }
    g.translate(0, y, 0);
    out.push(g);
  }
  return out;
}

/**
 * A TRACTION TYRE — a bonded rubber band on its plastic core, with the published CROWN.
 *
 * The band is a closed lathe section (inner face at the core's own radius, out to a crowned
 * outer face and back), not a cylinder: a cylinder's square shoulders are the reason the old
 * wheel read as a hockey puck. The tread is AXIAL bars — `ribs` of them, running across the roll
 * direction, which is what a traction tread does and the only pattern that may ever appear here.
 * ⚠️ NOTHING ON THIS WHEEL IS SLANTED, at any tier. A slant on a traction wheel is a picture of a
 * mecanum, which is the bug this whole block exists to end.
 */
function tyreGeometries(part: BbWheelPart, detail: BbWheelDetail): THREE.BufferGeometry[] {
  const lod = WHEEL_LOD[detail];
  const hw = part.w / 2;
  const ri = part.plateR;
  const pts: THREE.Vector2[] = [new THREE.Vector2(ri, -hw)];
  for (let i = 0; i <= lod.tyrePts; i++) {
    const t = -1 + (2 * i) / lod.tyrePts;
    pts.push(new THREE.Vector2(part.r - BB_TREAD_CROWN * t * t, t * hw));
  }
  pts.push(new THREE.Vector2(ri, hw), new THREE.Vector2(ri, -hw));
  const out: THREE.BufferGeometry[] = [new THREE.LatheGeometry(pts, lod.plateSeg)];
  for (let i = 0; i < lod.ribs; i++) {
    const a = (i * Math.PI * 2) / lod.ribs;
    const bar = new THREE.BoxGeometry(0.09, part.w * 0.84, 0.15);
    // ⚠️ SET IN FAR ENOUGH THAT NO CORNER OF THE BAR CROSSES THE PUBLISHED DIAMETER. A bar centred
    // at `r − 0.035` puts its outer face at `r + 0.010`: 0.011 in proud of the tyre, which the
    // "stays inside its own published diameter" and "nothing is below the floor" checks both
    // caught — the same 0.011 in, once as an oversized wheel and once as a wheel dug into the mat.
    bar.translate(part.r - 0.06, 0, 0);
    bar.rotateY(-a);
    out.push(bar);
  }
  return out;
}

/**
 * ONE DRIVE WHEEL, as a `THREE.Group` so the whole assembly takes one `rotation.y` and the
 * rollers sweep WITH it — which is the other half of getting handedness right, and something a
 * painted texture could never do at all.
 *
 * Two meshes, because a steel plate and a silicone roller are two materials and the contrast
 * between them is most of what makes the part legible; both geometries come from `framePart`, so
 * every wheel of a kind on every robot on the field shares the same two buffers. `accent` tints
 * the RUBBER (the roller barrels, the tyre band) and leaves the metal alone — the same split the
 * 2D sprite makes, and `tint3d(TREAD, TREAD, x) === TREAD` keeps the default a byte-for-byte
 * no-op for callers that predate cosmetics.
 */
export function buildDriveWheel(
  kind: BbWheelKind,
  detail: BbWheelDetail = 'high',
  accent: string = TREAD,
  hand: 1 | -1 = 1,
): THREE.Group {
  const part = BB_WHEEL_PARTS[kind];
  const g = new THREE.Group();
  /**
   * ⚠️ `ZYX`, AND AN X-DRIVE IS WHY. A `THREE.Euler` defaults to `XYZ`, i.e. `R = Rx·Ry·Rz`, so
   * the `rotation.z` an X-drive cants its wheels by would be applied BEFORE the `rotation.y` the
   * sync rolls them by — and the roll would then be about the CHASSIS's vertical-ish axis rather
   * than about the wheel's own canted axle, which reads as a wheel skidding sideways on the spot.
   * `ZYX` puts the roll inside the cant. It is the same class of bug as the turret's two nodes
   * (`bb-turret-head` / `bb-turret-pitch`), which this repo has already paid for once.
   */
  g.rotation.order = 'ZYX';
  const rubber = solidMat(tint3d(TREAD, accent, 0.45), 0.95, 0);
  // goBILDA's own word for this wheel's plates is "steel", so they are rougher and far more
  // metallic than the extruded-aluminium tone the frame uses
  const steel = solidMat(ALU, 0.35, 0.7);
  if (part.rollers > 0) {
    const rollers = framePart(`wheel:${kind}:rollers:${detail}:${hand}`, () => rollerGeometries(part, detail, hand));
    const plates = framePart(`wheel:${kind}:plates:${detail}`, () => plateGeometries(part, detail));
    const rm = cast(new THREE.Mesh(rollers, rubber), 'rubber');
    rm.name = 'bb-wheel-rollers';
    g.add(rm);
    // the mecanum's plates are steel; an omni's are its plastic HUB (goBILDA: "plastic hub")
    const pm = cast(new THREE.Mesh(plates, steel), kind === 'mecanum' ? 'steel' : 'nylon');
    // ⚠️ NAMED, AND NOT FOR THIS FILE'S BENEFIT. `podChecks` (RENDER lane) picks the swerve fork
    // out of a pod by "the first mesh with no name", which was true while the pod's only other
    // meshes were the named tyre and hub. A wheel that adds an anonymous mesh of its own would
    // silently become "the fork" and the whole silhouette measurement would move to it.
    pm.name = 'bb-wheel-plates';
    g.add(pm);
  } else {
    const tyre = framePart(`wheel:${kind}:tyre:${detail}`, () => tyreGeometries(part, detail));
    const core = framePart(`wheel:${kind}:core:${detail}`, () => plateGeometries(part, detail));
    const tm = cast(new THREE.Mesh(tyre, rubber), 'rubber');
    tm.name = 'bb-wheel-tread';
    g.add(tm);
    // the Hogback's core is goBILDA's "Plastic Core", not steel: it shares the plates' standard
    // material (a colour, which is all standard mode draws), and its FINISH says what it is
    const cm = cast(new THREE.Mesh(core, steel), 'nylon');
    cm.name = 'bb-wheel-core';
    g.add(cm);
  }
  return g;
}

/** shared wheel geometry, one per (radius, width, segments) — four to six per robot, identical. */
const WHEEL_GEO_CACHE = new Map<string, THREE.CylinderGeometry>();
function wheelGeometry(r: number, w: number, seg = 14): THREE.CylinderGeometry {
  const key = `${r}|${w}${seg !== 14 ? `|${seg}` : ''}`;
  const hit = WHEEL_GEO_CACHE.get(key);
  if (hit) return hit;
  const geo = new THREE.CylinderGeometry(r, r, w, seg);
  WHEEL_GEO_CACHE.set(key, geo);
  SHARED_GEO.add(geo);
  return geo;
}

/**
 * WHEEL AXLE POSITIONS along the chassis, by drivetrain. TANK is a six-wheel drop-centre — the
 * shape every kit builds and the one `presets.ts` describes in words — so it gets three axles a
 * side; everything else gets the four corners.
 */
/**
 * ⚠️ THE BUTTERFLY'S TRACTION SET, AND WHY IT IS USUALLY ONE WHEEL A SIDE. Each 96 mm Hogback used
 * to sit a fixed 0.5 in inboard of its own corner mecanum, which on a 15-in chassis put the front
 * and back ones at x = ±0.31 — two wheels 0.62 in apart, 3.78 in across, overlapping almost
 * completely inside the channel (every legal length under ~18.4 in does it). So: TWO a side only
 * when both fit clear of each other and of the mecanums; otherwise ONE, centred between the
 * mecanums, in the largest catalogue Hogback that clears them (96 mm, else 72 mm). Called once per
 * axle; `null` for the axle that does not carry one.
 */
const BUTTERFLY_CLEAR = 0.15;
export function butterflyTraction(spec: RobotSpec, axleX: number): { kind: 'traction' | 'podTraction'; x: number } | null {
  const mec = BB_WHEEL_PARTS.mecanum.r;
  const xs = axleXs(spec);
  const inner = Math.min(...xs.map((v) => Math.abs(v))) - mec; // the mecanums' inboard edges, |x|
  for (const kind of ['traction', 'podTraction'] as const) {
    const r = BB_WHEEL_PARTS[kind].r;
    const tx = inner - BUTTERFLY_CLEAR - r; // one a side, tucked against its own mecanum
    if (tx - r >= BUTTERFLY_CLEAR / 2) return { kind, x: Math.sign(axleX) * tx };
  }
  // one, centred: the front axle carries it
  if (axleX < 0) return null;
  const fits = (['traction', 'podTraction'] as const).find((k) => BB_WHEEL_PARTS[k].r + BUTTERFLY_CLEAR <= inner);
  return { kind: fits ?? 'podTraction', x: 0 };
}

function axleXs(spec: RobotSpec): number[] {
  // the END axle is set in by the wheel THIS drivetrain carries, not by the channel's own
  // mecanum: a tank's 96 mm Hogback is 0.157 in smaller in the radius and sits that much further
  // out, which is where a real six-wheel drop-centre puts it
  const end = spec.length / 2 - BB_WHEEL_PARTS[wheelKindOf(spec.drivetrain)].r - 0.7;
  if (spec.drivetrain === 'tank') return [end, 0, -end];
  return [end, -end];
}

/**
 * WHICH REAL PART A DRIVETRAIN RUNS. The one place the mapping is written, read by `buildWheels`,
 * by `axleXs`, by the X-drive insets and by the RENDER lane — so "an X-drive is on omnis" is a
 * fact with one home rather than a branch repeated at four call sites.
 *
 * BUTTERFLY answers `mecanum` because that is its CORNER set, the one on the axle line the
 * channel and the end plates are cut for; its inboard traction twin is placed off `traction`
 * explicitly in `buildWheels`.
 */
export function wheelKindOf(dt: RobotSpec['drivetrain']): BbWheelKind {
  if (dt === 'xdrive') return 'omni';
  if (dt === 'tank') return 'traction';
  if (dt === 'swerve') return 'podTraction';
  return 'mecanum';
}

/**
 * ⚠️ AN X-DRIVE OMNI DOES NOT LIVE IN THE WHEEL CHANNEL EITHER (owner, 2026-09-19: "selecting x
 * drive makes the wheels stick out of the robot"). Canted 45°, a wheel `2R` long and `W` wide
 * reaches `(2R + W) / (2·√2)` along BOTH chassis axes, and the channel's centre-line is only
 * 1.17 in inside the frame — so every wheel stood 0.78 in proud of its side plate. Same fix as
 * the swerve pod: inset the wheel from both faces by its own canted reach, past the side plate
 * laterally and past the cross member fore-and-aft (the rail's underside is below the wheel's
 * crown), and `buildFrame` drops the inner side plate, which would otherwise run through it.
 *
 * ⚠️ IT IS THE OMNI'S REACH, NOT THE MECANUM'S. The formula was `BB_WHEEL_R`/`BB_WHEEL_W` — the
 * channel's mecanum — and an X-drive has never had a mecanum in it. On the real part (goBILDA's
 * 96 mm omni, 22.5 mm wide against the mecanum's 48) the reach is 1.650 in rather than the old
 * 1.945, so the wheels tuck FURTHER inside the frame than the rule they were checked against.
 */
const BB_XDRIVE_REACH = (2 * BB_OMNI.r + BB_OMNI.w) / (2 * Math.SQRT2);
const BB_XDRIVE_CLEAR = 0.15;
export const BB_XDRIVE_INSET_X = BB_XDRIVE_REACH + BB_RAIL_T + BB_XDRIVE_CLEAR;
export const BB_XDRIVE_INSET_Y = BB_XDRIVE_REACH + BB_PLATE_T + BB_XDRIVE_CLEAR;

// ── SWERVE POD DIMENSIONS (in). GEOMETRY, not physics: the sim has no pod. ───────────────────
/**
 * ⚠️ A POD IS 3-IN WHEELED, NOT 4-IN, AND THE DECK IS WHY (owner, 2026-09-19: swerve protrudes
 * outside the chassis and the module is a box). The whole pod has to live UNDER the deck plate —
 * `[0, BB_DECK_Z − 0.26]` = 4.34 in of headroom — and a 4-in wheel leaves 0.34 in of that for the
 * top plate, the azimuth bearing and the drive, which is why the slew ring ended up standing 1.13
 * in ABOVE the deck, through the structure it is supposed to hang from. A 3-in wheel is what COTS
 * FTC swerve modules actually run, and it makes the stack close: wheel [0, 3.00], fork plates
 * [0.40, 3.60], top plate [3.60, 3.90], slew ring [3.90, 4.34].
 *
 * ⚠️ AND IT IS A REAL 72 mm PART, NOT A TYPED 3.00. goBILDA's catalogue has no 3-in wheel: the
 * size below the 96 mm the rest of the drivetrains run is the **72 mm Hogback Traction Wheel**
 * (SKU 3626-0014-0072, 50A, 55 g), which is 2.835 in — inside the 3.00 the stack above was sized
 * for, so every clearance in that paragraph gets 0.165 in BETTER and nothing above the wheel
 * moves. Everything in the pod is derived from this constant, so the fork boss, the kingpin and
 * the belt's lower pulley all followed it down on their own.
 */
const BB_POD_WHEEL_R = BB_POD_TRACTION.r;
/** the pod's tyre is that same part's width — the fork is built around the wheel, not around the
 *  mecanum channel's 48 mm, which is what `BB_POD_FORK_Y` used to read. */
const BB_POD_WHEEL_W = BB_POD_TRACTION.w;
/** thickness of the fork plate either side of the wheel, and the clearance out to it. */
const BB_POD_FORK_T = 0.22;
/**
 * ⚠️ **THE FORK PLATE IS SHORTER THAN THE WHEEL, AND IT NARROWS TO A BOSS AT THE AXLE** (owner,
 * 2026-09-19: "the swerve wheel has two rectangular plates blocking the wheel, so it looks like it
 * is just a rectangular cylinder as the wheel — remove those plates or make it smaller").
 *
 * It was a 3.2 × 3.5 rectangle standing either side of a 3.0-in wheel, from 0.40 up to the top
 * plate: in side view it covered the wheel completely, top to bottom and end to end, so the only
 * thing left of the wheel was a dark band under the plate's bottom edge. That is the "rectangular
 * cylinder". A real fork is a bearing carrier, not a shroud — it hangs off the top plate and
 * tapers to a boss around the axle — so it is one now: `BB_POD_FORK_L` long at the top and
 * `BB_POD_FORK_BOSS_R` at the bottom, which leaves the tyre's whole lower half and both ends of
 * its circle in plain sight, with the hub showing as a ring around the boss.
 */
const BB_POD_FORK_L = 2.1;
const BB_POD_FORK_BOSS_R = 0.45;
/** the wheel's own hub, drawn a whisker proud of the tyre on both faces so it reads through the
 *  gap the fork's boss leaves. Bigger than the boss, or there would be nothing to see. */
const BB_POD_HUB_R = 0.72;
/** the toothed steering ring / pulley the pod is slewed by. */
const BB_POD_RING_R = 1.25;
const BB_POD_RING_H = 0.44;
/** how far proud of the race the toothed flange stands — what makes the ring read as a pulley
 *  being driven rather than as another puck. */
const BB_POD_RING_FLANGE = 0.15;
/** the pod's top plate, UNDER the ring, which is in turn under the deck plate's own underside. */
const BB_POD_PLATE_Z = BB_DECK_Z - 0.26 - BB_POD_RING_H;
/** where each fork plate's mid-plane sits either side of the wheel. */
const BB_POD_FORK_Y = BB_POD_WHEEL_W / 2 + 0.2;
/** the pod's drive: a pulley on the wheel axle and a second at the top plate, with a belt
 *  between them down the OUTBOARD face of one fork plate. This is the one part the pod was
 *  missing that says the wheel is DRIVEN as well as steered, and it costs one merged geometry
 *  shared by all four corners. */
const BB_POD_PULLEY_R = 0.45;
const BB_POD_DRIVE_T = 0.2;
/** the pod's box in plan — the fork's length, and the full width out to the drive belt. Both
 *  feed `BB_POD_INSET`, so a wider pod tucks itself further inside the frame automatically. */
const BB_POD_L = 3.2;
const BB_POD_W = (BB_POD_FORK_Y + BB_POD_FORK_T / 2 + BB_POD_DRIVE_T) * 2;
/**
 * ⚠️ HOW FAR IN FROM EACH FRAME FACE A POD MUST SIT, AND WHY IT IS NOT THE WHEEL CHANNEL.
 *
 * A pod slews. A box `BB_POD_L × BB_POD_W` rotated about its own centre has a worst-case
 * half-extent of `hypot(L, W) / 2` on EITHER axis, so that — or the slew ring's flange, whichever
 * is larger — is the inset from each frame face. The pods used to sit in the wheel channel at
 * `hw − 1.17` against a requirement of 1.94, which measured +0.46 in outside the frame at rest
 * (the ring) and +0.88 at 45° of steer (the fork box). A wheel may REACH the frame edge; nothing
 * may cross it, because `chassis3dShapes` gives the physics a flat frame face there and a mesh
 * claiming solid the collider does not have is this repo's recurring bug.
 */
const BB_POD_INSET = Math.max(Math.hypot(BB_POD_L, BB_POD_W) / 2, BB_POD_RING_R + BB_POD_RING_FLANGE);
/* ⚠️ NO MOTOR ON TOP OF THE POD (owner, 2026-09-19: "the motor for swerve does NOT go on top of
 * the swerve module"). A first pass stood a can on the slew ring; that is not where a swerve
 * steering motor lives. It sits on the DECK and drives the ring through the belt or gear the ring
 * is toothed for, so the pod carries the ring and nothing above it. The ring is what says the pod
 * is STEERED; the belt down the fork below is what says the wheel is also DRIVEN. */
/**
 * how far a BUTTERFLY lifts the set that is off the ground (in).
 *
 * The lid over the wheel channel is the ceiling: its underside is at `BB_DECK_Z - 0.26`, and the lift
 * is the headroom the tallest set has left under it, at most 0.6. A typed 0.6 put a 104 mm wheel's
 * crown through the lid.
 */
const BB_BUTTERFLY_LIFT = Math.min(0.6, BB_DECK_Z - 0.26 - 2 * BB_MECANUM.r);

/**
 * ONE SWERVE POD'S HARDWARE, in the pod's own frame: origin at the wheel's contact patch, +x the
 * rolling direction, +z up. Three merged geometries because they are three materials; every pod
 * on every robot shares all three, so four corners cost six draw calls and not twenty-four.
 *
 * ⚠️ THE POD'S ORIGIN IS THE CONTACT PATCH, WHICH IS THE STEERING AXIS. That is the whole reason
 * this is a group and not four loose meshes: a swerve module slews about a vertical kingpin
 * through the patch (zero scrub radius), so `group.rotation.z = steer` is the real motion and
 * the wheel, the fork, the ring and the motor all go round together. The old drawing was a
 * 2.2-in puck floating at deck height with the wheel left behind pointing forward — it could not
 * turn, and nothing about it said "module".
 */
function podParts(detail: BbWheelDetail = 'high'): THREE.Object3D[] {
  const forkY = BB_POD_FORK_Y;
  // High breaks the fork plates' and the top plate's edges (`ROBOT_LOD`)
  const podC = edgeFor(detail, 0.03);
  const struct = framePart(`swervePod:struct${podC > 0 ? `|c${podC}` : ''}`, () => {
    const parts: THREE.BufferGeometry[] = [];
    // TWIN FORK PLATES carrying the axle, one either side of the wheel. Each is a plate hanging
    // off the top plate and TAPERING to a boss around the axle — see `BB_POD_FORK_L`. Built in
    // shape space (u = along, v = up) and rotated once, the same way `platePlane` is.
    const halfL = BB_POD_FORK_L / 2;
    const topZ = BB_POD_PLATE_Z - 0.3;
    for (const s of [1, -1] as const) {
      // wound CCW, like `platePlane`'s: a reversed outline extrudes with its caps facing inward
      // and a single-sided material then draws nothing at all where the plate should be
      const shape = new THREE.Shape();
      shape.moveTo(halfL, topZ);
      shape.lineTo(-halfL, topZ);
      // down the leading edge to the boss, round its underside, and back up the trailing edge
      shape.absarc(0, BB_POD_WHEEL_R, BB_POD_FORK_BOSS_R, Math.PI, 0, false);
      shape.closePath();
      const g = plateExtrude(shape, BB_POD_FORK_T, podC, 12);
      g.rotateX(Math.PI / 2);
      g.translate(0, s * forkY + BB_POD_FORK_T / 2, 0);
      parts.push(g);
    }
    // THE TOP PLATE the fork hangs off
    parts.push(chamferBoxAt(BB_POD_L, forkY * 2 + BB_POD_FORK_T, 0.3, 0, 0, BB_POD_PLATE_Z - 0.15, podC));
    // THE KINGPIN — the vertical steering axis itself, through the contact patch. It shows in
    // the gap between the wheel's crown and the top plate, which is the only place it can.
    const pin = new THREE.CylinderGeometry(0.28, 0.28, BB_POD_PLATE_Z - 0.3 - BB_POD_WHEEL_R * 2, roundSeg(detail, 8, 16));
    pin.rotateX(Math.PI / 2);
    pin.translate(0, 0, (BB_POD_WHEEL_R * 2 + BB_POD_PLATE_Z - 0.3) / 2);
    parts.push(pin);
    return parts;
  });
  const ringZ = BB_POD_PLATE_Z + BB_POD_RING_H / 2;
  const hk = ROBOT_LOD[detail].chamfer ? '|hi' : '';
  const ring = framePart(`swervePod:ring${hk}`, () => {
    const parts: THREE.BufferGeometry[] = [];
    const race = new THREE.CylinderGeometry(BB_POD_RING_R, BB_POD_RING_R, BB_POD_RING_H, roundSeg(detail, 20, 40));
    race.rotateX(Math.PI / 2);
    race.translate(0, 0, ringZ);
    parts.push(race);
    // the TOOTHED flange — a thin disc a little proud of the race, which is what makes the ring
    // read as a pulley being driven rather than as another puck
    const flange = new THREE.CylinderGeometry(
      BB_POD_RING_R + BB_POD_RING_FLANGE,
      BB_POD_RING_R + BB_POD_RING_FLANGE,
      0.15,
      roundSeg(detail, 20, 40),
    );
    flange.rotateX(Math.PI / 2);
    flange.translate(0, 0, ringZ + BB_POD_RING_H / 2 - 0.075);
    parts.push(flange);
    return parts;
  });
  // THE BELT DRIVE, down the outboard face of one fork plate: a pulley on the wheel's own axle,
  // a second under the top plate, and the belt between them. Without it the pod is a steered
  // caster, which is not what a swerve module is.
  const driveY = forkY + BB_POD_FORK_T / 2 + BB_POD_DRIVE_T / 2;
  const topZ = BB_POD_PLATE_Z - 0.3 - BB_POD_PULLEY_R - 0.05;
  const drive = framePart(`swervePod:drive${hk}`, () => {
    const parts: THREE.BufferGeometry[] = [];
    for (const z of [BB_POD_WHEEL_R, topZ]) {
      const p = new THREE.CylinderGeometry(BB_POD_PULLEY_R, BB_POD_PULLEY_R, BB_POD_DRIVE_T, roundSeg(detail, 12, 24));
      p.translate(0, driveY, z);
      parts.push(p);
    }
    for (const s of [1, -1] as const) {
      parts.push(
        boxAt(0.14, BB_POD_DRIVE_T, topZ - BB_POD_WHEEL_R, s * BB_POD_PULLEY_R, driveY, (topZ + BB_POD_WHEEL_R) / 2),
      );
    }
    return parts;
  });
  return [
    cast(new THREE.Mesh(struct, solidMat(ALU, 0.45, 0.35)), 'alu'),
    cast(new THREE.Mesh(ring, solidMat(TURRET_RING, 0.4, 0.5)), 'dark'),
    cast(new THREE.Mesh(drive, solidMat(SWEEPER, 0.6, 0.2)), 'belt'),
  ];
}

/**
 * ONE WHOLE SWERVE POD — the wheel, its hub and the hardware above them, in the pod's own frame.
 *
 * ⚠️ THE WHEEL IS PLAIN TRACTION, NOT A ROLLER WHEEL. Every pod used to take the shared MECANUM
 * material because the wheel loop picks one material for the whole drivetrain, so a swerve robot
 * drove on four 45°-striped mecanums inside its four modules. A swerve pod runs a traction wheel;
 * the stripes were also most of what made the tyre hard to read as a circle.
 *
 * EXPORTED for `scripts/smoke-biobuzz/render.ts`, which builds one and MEASURES it — the same
 * bargain `buildTurret` makes, and for the same reason: the complaint this answers ("it looks like
 * a rectangular cylinder") is about a silhouette, and a lane that greps cannot see one.
 *
 * `accent` (the cosmetic accent) tints the tyre; it defaults to `TREAD` — `tint3d(TREAD, TREAD, x)
 * === TREAD` — so the RENDER lane's existing no-argument call is unchanged.
 */
export function buildSwervePod(accent: string = TREAD, detail: BbWheelDetail = 'high'): THREE.Group {
  const pod = new THREE.Group();
  // ⚠️ A GROUP, NOT A MESH, AND THE NAME MOVED WITH IT. The tyre is `buildDriveWheel`'s real
  // 72 mm Hogback now — a crowned rubber band with axial tread on its plastic core, which is two
  // meshes — so `bb-pod-wheel` names the assembly. Anything measuring it wants a `Box3` over the
  // node, which `setFromObject` gives for a group exactly as it did for the cylinder.
  const wheel = buildDriveWheel('podTraction', detail, accent);
  wheel.name = 'bb-pod-wheel';
  wheel.position.set(0, 0, BB_POD_WHEEL_R);
  pod.add(wheel);
  // the HUB, a whisker proud of the tyre on both faces so it reads as a ring around the fork's
  // boss rather than disappearing behind it
  const hub = new THREE.Mesh(wheelGeometry(BB_POD_HUB_R, BB_POD_WHEEL_W + 0.14, roundSeg(detail, 14, 28)), solidMat(ALU, 0.4, 0.5));
  hub.name = 'bb-pod-hub';
  hub.position.set(0, 0, BB_POD_WHEEL_R);
  pod.add(cast(hub, 'alu'));
  for (const p of podParts(detail)) pod.add(p);
  return pod;
}

/** what `buildWheels` hands back to `buildRobotGroup`: the meshes to add, plus the handles the
 * per-frame sync needs to POSE a drivetrain that moves. */
interface BbWheels {
  nodes: THREE.Object3D[];
  /** SWERVE: the four pod groups in `moduleAngles` order — [FL, FR, BL, BR]. */
  pods: THREE.Group[];
  /** BUTTERFLY: the two wheel sets, so the sync can drop whichever one is down. Each carries its
   *  OWN grounded centre height, because the two sets are two different parts now — a 104 mm
   *  mecanum at the corners and a 96 mm Hogback inboard — and one `BB_WHEEL_R` for both would
   *  bury the smaller one 0.157 in in the tiles. */
  traction: BbLiftSet[];
  roller: BbLiftSet[];
  /** every wheel that TURNS with the drive, and the rolling radius to turn it at. */
  spin: BbSpinWheel[];
}
interface BbLiftSet {
  node: THREE.Object3D;
  /** centre height with this set on the floor. */
  z: number;
}
interface BbSpinWheel {
  node: THREE.Object3D;
  r: number;
  /** where it is and which way it grips, for how fast it turns (`renderWheelRoll.ts`) */
  mount: WheelMount;
}

/**
 * DRIVETRAIN-STYLED WHEELS, BETWEEN THE PLATES (owner playtest #16, and swerve 2026-09-19).
 *
 * `RobotSpec.drivetrain` is one of `mecanum | tank | swerve | xdrive | butterfly` (`types.ts`) —
 * geometry only, no physics consequence — and ALL FIVE carry a different REAL PART now
 * (`wheelKindOf`, `BB_WHEEL_PARTS`); none of them carries a painted stripe:
 *  • TANK — six goBILDA 96 mm Hogback traction wheels, three a side, crowned rubber on a
 *    plastic core with AXIAL tread bars. Nothing on it is slanted.
 *  • MECANUM — four goBILDA 104 mm GripForce mecanums: eleven modelled barrel rollers on 45°
 *    axles between two steel side plates, HANDED per corner so the four form the X.
 *  • X-DRIVE — four goBILDA 96 mm omnis, two staggered rows of nine tangential barrels each,
 *    canted ±45° ACROSS their corners.
 *  • SWERVE — four full modules on 72 mm Hogbacks: wheel in a twin-plate fork, kingpin, ring.
 *  • BUTTERFLY — BOTH sets on each side, mecanum at the corners and traction inboard, with the
 *    one that is up visibly lifted.
 *
 * ⚠️ **THE ONLY 45° IN THIS FILE IS A MECANUM ROLLER** (owner, 2026-09-21: "it makes no sense for
 * the wheel to have slant patterns"). It used to be a texture, and the texture went on three of
 * the five. A slant is hardware — see `BB_WHEEL_PARTS`'s header.
 *
 * ⚠️ X-DRIVE AND BUTTERFLY USED TO FALL THROUGH TO THE MECANUM WHEEL, AND ONE OF THOSE WAS A
 * BUG WHILE THE OTHER WAS ONLY THIN. X-drive was wrong in a way the 2D map already disagreed
 * with: `drawWheels` cants its omnis `px * py >= 0 ? -45° : +45°`, so the four of them read as
 * the sides of a DIAMOND, and its header explains why (a wheel whose force line passes through
 * the centre of mass has no moment arm about it, so a radial X could never yaw). Drawing them
 * pointing forward in 3D made the same robot a different machine depending on which key you had
 * pressed. THE CANT RULE HERE IS THAT SAME EXPRESSION, deliberately. Butterfly was merely
 * under-drawn: it really does carry a mecanum set, and `RobotState.butterflyTank` — runtime
 * state that nothing in 3D was reading — says which set is on the ground.
 *
 * Every wheel sits at `y = ±(width/2 − plate − gap/2)`, i.e. in the channel between the inner
 * and outer side plate, which is what "wheels protected between parallel plates" means.
 */
export function buildWheels(spec: RobotSpec, accent: string = TREAD, detail: BbWheelDetail = 'high'): BbWheels {
  const out: BbWheels = { nodes: [], pods: [], traction: [], roller: [], spin: [] };
  const wheelY = spec.width / 2 - BB_PLATE_T - BB_PLATE_GAP / 2;
  const hl = spec.length / 2;
  const hw = spec.width / 2;
  const dt = spec.drivetrain;
  const kind = wheelKindOf(dt);
  const part = BB_WHEEL_PARTS[kind];
  if (dt === 'swerve') {
    // ── ORDER MATTERS. The pods are built in `WHEEL_CORNERS` order (FL, FR, BL, BR) — the order
    // `RobotState.moduleAngles` is in and every other renderer and the sim read it in. Two orders
    // would put a pod's steer on the wrong corner, which is invisible driving straight and
    // obvious in a spin.
    //
    // ⚠️ A POD DOES NOT LIVE IN THE WHEEL CHANNEL. It is inset `BB_POD_INSET` from BOTH
    // frame faces, which is the only placement that keeps every corner of a SLEWING box
    // inside the frame; `wheelY` (the channel between the two side plates) measured +0.88 in
    // outside it at 45° of steer. `buildFrame` drops the inner side plate for swerve to make
    // room, because a chassis on pods has no wheel channel to draw.
    for (const [sx, sy] of WHEEL_CORNERS) {
      const pod = buildSwervePod(accent, detail);
      pod.name = `robot:pod:${out.pods.length}`;
      pod.position.set(sx * (hl - BB_POD_INSET), sy * (hw - BB_POD_INSET), 0);
      out.nodes.push(pod);
      out.pods.push(pod);
      const podWheel = pod.getObjectByName('bb-pod-wheel');
      if (podWheel) {
        out.spin.push({
          node: podWheel,
          r: BB_POD_WHEEL_R,
          mount: { x: pod.position.x, y: pod.position.y, tread: 0, hand: 0, rollerAngle: Math.PI / 2, corner: out.pods.length - 1 },
        });
      }
    }
    return out;
  }
  for (const x of axleXs(spec)) {
    for (const sy of [1, -1] as const) {
      /**
       * ⚠️ HANDEDNESS. `x * sy >= 0` is the MAIN diagonal — front-left and rear-right — and it is
       * the same expression the 2D sprite hatches its mecanum rollers by and the same one the
       * X-drive cant below uses, deliberately: three renderings of one machine, one predicate.
       * `hand: 1` builds a LEFT-slant wheel (see `rollerGeometries`), which is the wheel that
       * belongs at those two corners, so the four top rollers lie along the two diagonals and
       * form the X. A wheel is `hand`-keyed in `framePart`, so the left pair and the right pair
       * share one buffer each rather than four.
       *
       * It is inert for every other drivetrain — an omni and a traction wheel have no handedness
       * at all — and passing it anyway keeps the placement loop one loop.
       */
      const hand: 1 | -1 = x * sy >= 0 ? 1 : -1;
      // the wheel's axle is its local Y (the `CylinderGeometry`/`LatheGeometry` convention this
      // file builds every round part on), which is chassis left-right — so a wheel needs no
      // rotation to face outward, and `rotation.y` is its roll.
      const wheel = buildDriveWheel(kind, detail, accent, hand);
      wheel.name = `robot:wheel:${out.spin.length}`;
      wheel.position.set(x, sy * wheelY, part.r);
      // the tread is forward, or an X-drive's cant (below), and a mecanum's roller leans by `hand`
      const mount: WheelMount = { x, y: sy * wheelY, tread: 0, hand: kind === 'mecanum' ? hand : 0, rollerAngle: part.rollerAngle, corner: -1 };
      out.spin.push({ node: wheel, r: part.r, mount });
      if (dt === 'xdrive') {
        // at the CORNER, inset by the canted wheel's own reach — see `BB_XDRIVE_INSET_X`
        wheel.position.x = (Math.sign(x) || 1) * Math.max(0.5, hl - BB_XDRIVE_INSET_X);
        wheel.position.y = sy * Math.max(0.5, hw - BB_XDRIVE_INSET_Y);
        wheel.rotation.z = x * sy >= 0 ? -Math.PI / 4 : Math.PI / 4;
        mount.x = wheel.position.x;
        mount.y = wheel.position.y;
        mount.tread = wheel.rotation.z;
      }
      out.nodes.push(wheel);
      if (dt === 'butterfly') {
        // the MECANUM set is the corner set; the TRACTION set is a real Hogback inboard on its own
        // axle — narrower AND smaller in the radius, so the two read as two different parts rather
        // than as one fat wheel. `butterflyTank` decides which one is down — the sync does that, so
        // a preview shows the spawn default (mecanum down).
        out.roller.push({ node: wheel, z: part.r });
        const t = butterflyTraction(spec, x);
        if (t) {
          const tPart = BB_WHEEL_PARTS[t.kind];
          const tw = buildDriveWheel(t.kind, detail, accent);
          tw.name = `robot:wheel:tank:${out.traction.length}`;
          tw.position.set(t.x, sy * wheelY, tPart.r + BB_BUTTERFLY_LIFT);
          out.nodes.push(tw);
          out.traction.push({ node: tw, z: tPart.r });
          out.spin.push({ node: tw, r: tPart.r, mount: { x: t.x, y: sy * wheelY, tread: 0, hand: 0, rollerAngle: Math.PI / 2, corner: -1 } });
        }
      }
    }
  }
  return out;
}

/** the thickness of the wheel pods' lids (in); their top is `BB_DECK_Z` */
const BB_DECK_T = 0.26;

// ─────────────────────────────────────────────────────────────────────────────
// THE SIDE PLATES — ONE CUT-OUT TRUSS PER PLATE, ON EVERY TIER (2026-12-25)
// ─────────────────────────────────────────────────────────────────────────────
/** the side plates' heights: clear of the tile, up to the deck's underside (in) */
export const BB_SIDE_PLATE_Z: readonly [number, number] = [0.5, BB_PLATE_H - BB_DECK_T];
/** ...and where the OUTER one ends: at the low deck's top, where the upper body is bolted to it */
export const bbPodTop = (spec: RobotSpec): number => (!spec.imported && bbUpperBody(spec) ? BB_DECK_Z : BB_SIDE_PLATE_Z[1]);
/** the least web between two pockets, the solid bands along a plate's edges, and the boss round an
 *  axle's bearing (in) */
export const BB_PLATE_WEB = 0.4;
export const BB_PLATE_BAND = 0.42;
const BOSS_R = 0.62;
/** ⚠️ NO POCKET WHOSE INSCRIBED CIRCLE IS UNDER 0.4 in ACROSS: at the chase camera's ~13 px/in a
 *  smaller one shimmers (owner, 2026-09-28) */
export const BB_PLATE_MIN_CUT = 0.4;
/** THE RAKED CORNERS at an intake end: over the wheel channels the deck stops this far short of the
 *  frame line and a guard falls from it to this far below it (in). The wheel clears it by 0.2. */
export const BB_RAKE_X = 2.2;
export const BB_RAKE_Z = 1.6;
const GUARD_T = 0.2;

export type BbPt = [number, number];
/** the part of convex `P` where `n·p ≥ c` */
export function clipPoly(P: readonly BbPt[], nx: number, ny: number, c: number): BbPt[] {
  const out: BbPt[] = [];
  P.forEach((p, i) => {
    const q = P[(i + 1) % P.length];
    const a = nx * p[0] + ny * p[1] - c;
    const b = nx * q[0] + ny * q[1] - c;
    if (a >= 0) out.push(p);
    if (a * b < 0) out.push([p[0] + ((q[0] - p[0]) * a) / (a - b), p[1] + ((q[1] - p[1]) * a) / (a - b)]);
  });
  return out;
}
/** ...on the left of `a → b`, at least `d` from it */
export function clipLine(P: readonly BbPt[], a: BbPt, b: BbPt, d: number): BbPt[] {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const nx = (a[1] - b[1]) / l;
  const ny = (b[0] - a[0]) / l;
  return clipPoly(P, nx, ny, nx * a[0] + ny * a[1] + d);
}
/** convex `P` less the disc round `c`, as one piece with a curved side, or as the two ends when the
 *  disc cuts it through */
function lessDisc(P: readonly BbPt[], c: BbPt, r: number, ends: readonly BbPt[], arc: number): BbPt[][] {
  const out: BbPt[] = [];
  let split = false;
  P.forEach((p, i) => {
    const q = P[(i + 1) % P.length];
    const d: BbPt = [q[0] - p[0], q[1] - p[1]];
    const f: BbPt = [p[0] - c[0], p[1] - c[1]];
    const A = d[0] * d[0] + d[1] * d[1];
    const B = f[0] * d[0] + f[1] * d[1];
    const C = f[0] * f[0] + f[1] * f[1] - r * r;
    const D = B * B - A * C;
    if (C >= 0) out.push(p);
    if (D <= 0) return;
    const t0 = (-B - Math.sqrt(D)) / A;
    const t1 = (-B + Math.sqrt(D)) / A;
    if (t0 > 0 && t0 < 1 && t1 < 1) split = true;
    const at = (t: number): BbPt => [p[0] + d[0] * t, p[1] + d[1] * t];
    if (t0 > 0 && t0 < 1) {
      // into the disc: round it the short way to where the outline comes out again
      const e = at(t0);
      out.push(e);
      const back = P.map((_, k): BbPt[] => [P[(i + 1 + k) % P.length], P[(i + 2 + k) % P.length]]);
      for (const [u, v] of back) {
        const g: BbPt = [v[0] - u[0], v[1] - u[1]];
        const h: BbPt = [u[0] - c[0], u[1] - c[1]];
        const a = g[0] * g[0] + g[1] * g[1];
        const bb = h[0] * g[0] + h[1] * g[1];
        const cc = h[0] * h[0] + h[1] * h[1] - r * r;
        if (cc >= 0 || bb * bb - a * cc <= 0) continue;
        const t = (-bb + Math.sqrt(bb * bb - a * cc)) / a;
        if (t > 1) continue;
        const a0 = Math.atan2(e[1] - c[1], e[0] - c[0]);
        let da = Math.atan2(u[1] + g[1] * t - c[1], u[0] + g[0] * t - c[0]) - a0;
        while (da > 0) da -= 2 * Math.PI;
        // the first and last step are the fillets' room
        const s0 = Math.min(0.2 / r, -da / 4);
        for (let k = 0; k <= arc; k++) {
          const th = a0 - s0 + (da + 2 * s0) * (k / arc);
          out.push([c[0] + r * Math.cos(th), c[1] + r * Math.sin(th)]);
        }
        break;
      }
    }
    if (t1 > 0 && t1 < 1 && t0 < 0) out.push(at(t1));
  });
  if (!split) return [out];
  return ends.map((e) => {
    const l = Math.hypot(e[0] - c[0], e[1] - c[1]);
    const nx = (e[0] - c[0]) / l;
    const ny = (e[1] - c[1]) / l;
    return clipPoly(P, nx, ny, nx * c[0] + ny * c[1] + r);
  });
}
/** a pocket's corners filleted to `r` with `seg` chords; a sampled curve's points stay */
export function filletPoly(P: readonly BbPt[], r: number, seg: number): BbPt[] {
  return P.flatMap((p, i): BbPt[] => {
    const a = P[(i + P.length - 1) % P.length];
    const b = P[(i + 1) % P.length];
    const la = Math.hypot(a[0] - p[0], a[1] - p[1]);
    const lb = Math.hypot(b[0] - p[0], b[1] - p[1]);
    const turn = Math.acos(Math.max(-1, Math.min(1, ((p[0] - a[0]) * (b[0] - p[0]) + (p[1] - a[1]) * (b[1] - p[1])) / (la * lb))));
    if (turn < 0.5) return [p];
    const t = Math.min(r * Math.tan(turn / 2), la * 0.3, lb * 0.3, 0.5);
    return Array.from({ length: seg + 1 }, (_, k): BbPt => {
      const u = k / seg;
      const [x, y, z] = [(1 - u) * (1 - u), 2 * u * (1 - u), u * u];
      return [0, 1].map((q) => x * (p[q] + ((a[q] - p[q]) / la) * t) + y * p[q] + z * (p[q] + ((b[q] - p[q]) / lb) * t)) as BbPt;
    });
  });
}
/** the diameter of the circle a pocket holds (2 × area / half-perimeter: exact for a triangle) */
export function pocketSize(P: readonly BbPt[]): number {
  let a = 0;
  let l = 0;
  P.forEach((p, i) => {
    const q = P[(i + 1) % P.length];
    a += p[0] * q[1] - q[0] * p[1];
    l += Math.hypot(q[0] - p[0], q[1] - p[1]);
  });
  return (2 * a) / l;
}
/**
 * THE POCKETS OF ONE TRUSS CELL, the rectangle `[u0, u1] × [v0, v1]` less `trim` (a raked corner):
 * round a `boss`, a web from it to each corner; without one, `n` webs zigzag between the two chords.
 * Every pocket is convex but for the curve round its boss. CCW, unfilleted.
 */
export function trussCell(
  [u0, u1, v0, v1]: readonly [number, number, number, number],
  boss: { u: number; v: number; r: number } | null,
  n: number,
  arc: number,
  web = BB_PLATE_WEB,
  trim: (P: BbPt[]) => BbPt[] = (P) => P,
): BbPt[][] {
  const K: BbPt[] = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
  const C = trim(K);
  const out: BbPt[][] = [];
  if (boss) {
    const c: BbPt = [boss.u, boss.v];
    K.forEach((p, i) => {
      const q = K[(i + 1) % 4];
      const P = clipLine(clipLine(C, c, p, web / 2), q, c, web / 2);
      if (P.length < 3) return;
      // which pieces are big enough is read off the finest curve, so every tier keeps the same ones
      const fine = lessDisc(P, c, boss.r, [p, q], 6);
      out.push(...lessDisc(P, c, boss.r, [p, q], arc).filter((_, k) => pocketSize(fine[k]) >= BB_PLATE_MIN_CUT));
    });
  } else {
    const w = (i: number): BbPt => [u0 + ((u1 - u0) * i) / n, i % 2 ? v1 : v0];
    for (let i = 0; i <= n; i++) {
      let P = C;
      const [a, b, d] = [w(i - 1), w(i), w(i + 1)];
      // right of the web before, left of the web after (each web's upward direction)
      if (i > 0) P = b[1] > a[1] ? clipLine(P, b, a, web / 2) : clipLine(P, a, b, web / 2);
      if (i < n) P = d[1] > b[1] ? clipLine(P, b, d, web / 2) : clipLine(P, d, b, web / 2);
      if (P.length > 2 && pocketSize(P) >= BB_PLATE_MIN_CUT) out.push(P);
    }
  }
  return out;
}

/** THE WHEELS BEHIND A SIDE PLATE, as `buildWheels` places them: the axle's x and the part's radius
 *  (its centre height when it is down). None on swerve and X-drive, whose wheels do not turn on an
 *  axle through the plate. */
export function bbSidePlateWheels(spec: RobotSpec): { x: number; r: number }[] {
  if (spec.drivetrain === 'swerve' || spec.drivetrain === 'xdrive') return [];
  const r = BB_WHEEL_PARTS[wheelKindOf(spec.drivetrain)].r;
  return axleXs(spec).map((x) => ({ x, r }));
}

/** WHICH ENDS ARE RAKED, `[front, rear]`: an intake end of a chassis with a wheel channel, unless a
 *  mechanism stands on either corner. */
export function bbRakes(spec: RobotSpec): [boolean, boolean] {
  if (spec.imported || !bbSidePlateWheels(spec).length) return [false, false];
  const keep = bbChassisKeepOuts(spec).filter((k) => k.z0 < BB_DECK_Z + 0.05);
  const x0 = spec.length / 2 - BB_RAKE_X - 0.1;
  const y0 = innerHalfWidth(spec);
  return (['front', 'back'] as const).map(
    (edge, i) =>
      bbMouths(spec).some((m) => m.edge === edge) &&
      !keep.some((k) => (i ? -k.cx : k.cx) + (k.r ?? k.hx!) > x0 && Math.abs(k.cy) + (k.r ?? k.hy!) > y0),
  ) as [boolean, boolean];
}
/** where the lids over the wheel channels end: `[x0, x1]` */
export function bbCapSpan(spec: RobotSpec): [number, number] {
  const [f, r] = bbRakes(spec);
  return [-spec.length / 2 + (r ? BB_RAKE_X : 0), spec.length / 2 - (f ? BB_RAKE_X : 0)];
}

/** round points per detail level: a pocket's fillet, and the curve round a boss */
const TRUSS_SEGS: Record<BbWheelDetail, readonly [number, number]> = { low: [1, 1], high: [1, 5] };
export interface BbSidePlate {
  outline: BbPt[];
  pockets: BbPt[][];
  /** the bosses the webs run to: the bearings (outer plate) or the motors' faces (inner) */
  bosses: { u: number; v: number; r: number }[];
}
/**
 * ⚠️ **ONE SIDE PLATE** (owner, 2026-12-25: "Make the side plates actually feel aluminum and pocket
 * it more", with real BIOBUZZ robots as the reference). It replaces the round cuts of 2026-11-04 and
 * keeps that ruling's point: EVERY tier cuts the same pockets in the same places, only the points on
 * a curve differ. In plate coordinates (`u` along the chassis x, `v` up from the floor):
 *  · THE OUTLINE stands `BB_SIDE_PLATE_Z[0]` off the tile, so the wheels are what touches it, and is
 *    raked down at an intake end (`bbRakes`);
 *  · A CELL ROUND EACH END AXLE: a boss at the wheel's centre and a web to each corner, four
 *    pockets with the wheel in them;
 *  · THE MIDDLE is solid: the sign covers all of it but a sliver, and a swerve's drive motors bolt
 *    to it (`BB_SIGN_LAND_HALF`).
 * The inner plate is the same truss with square ends.
 */
export function bbSidePlate(
  spec: RobotSpec,
  detail: BbWheelDetail,
  inner = false,
): BbSidePlate {
  const hl = spec.length / 2 - (inner ? BB_PLATE_T + BB_PROUD : 0);
  const z0 = BB_SIDE_PLATE_Z[0];
  const z1 = inner ? BB_SIDE_PLATE_Z[1] : bbPodTop(spec);
  const [v0, v1] = [z0 + BB_PLATE_BAND, z1 - BB_PLATE_BAND];
  const [seg, arc] = TRUSS_SEGS[detail];
  const rakes = bbRakes(spec);
  const wheels = bbSidePlateWheels(spec);
  const outline: BbPt[] = [];
  const pockets: BbPt[][] = [];
  const bosses: BbSidePlate['bosses'] = [];
  const zigzag = (w: number): number => Math.max(1, Math.round(w / 2.3));
  for (const s of [1, -1] as const) {
    const raked = !inner && rakes[s > 0 ? 0 : 1];
    // the rake's line on the plate, just under the guard that lies along it
    const a: BbPt = [hl - BB_RAKE_X, BB_PLATE_H - GUARD_T - 0.02];
    const b: BbPt = [hl, a[1] - BB_RAKE_Z];
    const trim = (P: BbPt[]): BbPt[] => (raked ? clipLine(P, b, a, BB_PLATE_BAND) : P);
    const w = wheels.find((q) => s * q.x > 1);
    const boss = w ? { u: Math.abs(w.x), v: w.r, r: BOSS_R } : null;
    if (boss) bosses.push({ ...boss, u: s * boss.u });
    // the cell's inboard side: past the sign where the axle leaves room for it
    const m = boss ? Math.max(1, Math.min(BB_SIGN_W / 2 + 0.2, boss.u - boss.r - 0.55)) : BB_SIGN_LAND_HALF;
    const cell = trussCell([m + (boss ? BB_PLATE_WEB / 2 : 0), hl - BB_PLATE_BAND, v0, v1], boss, zigzag(hl - m), arc, BB_PLATE_WEB, trim);
    const half: BbPt[] = raked
      ? [[0, z0], [hl, z0], b, [Math.min(hl, a[0] + ((a[1] - z1) * BB_RAKE_X) / BB_RAKE_Z), z1], [0, z1]]
      : [[0, z0], [hl, z0], [hl, z1], [0, z1]];
    // (what is left out is the two corners at u = 0, where the halves meet)
    const keep = (inner ? half : filletPoly(half, 0.35, seg)).filter((q) => q[0] > 0.4);
    if (s > 0) outline.push(...keep);
    else outline.push(...keep.map(([u, v]): BbPt => [-u, v]).reverse());
    pockets.push(...cell.map((P) => (s > 0 ? P : P.map(([u, v]): BbPt => [-u, v]).reverse())));
  }
  return { outline, pockets: inner && detail === 'low' ? pockets : pockets.map((P) => filletPoly(P, 0.22, seg)), bosses };
}

/** a closed polygon path, `cw` for a hole */
export function polyPath<T extends THREE.Path>(p: T, pts: readonly BbPt[], cw: boolean): T {
  const list = cw ? [...pts].reverse() : pts;
  list.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y)));
  p.closePath();
  return p;
}
/** a side plate as a slab `BB_PLATE_T` thick, centred on y = 0 with z up from the floor */
export function sidePlateGeo(spec: RobotSpec, detail: BbWheelDetail, inner = false): THREE.BufferGeometry {
  const p = bbSidePlate(spec, detail, inner);
  const shape = polyPath(new THREE.Shape(), p.outline, false);
  for (const h of p.pockets) shape.holes.push(polyPath(new THREE.Path(), h, true));
  let slab: THREE.BufferGeometry;
  // Low's inner plate is its two faces: the walls of its pockets are behind a wheel
  if (inner && detail === 'low') {
    const back = new THREE.ShapeGeometry(shape);
    back.index!.array.reverse();
    back.computeVertexNormals();
    slab = mergeGeometries([back, new THREE.ShapeGeometry(shape).translate(0, 0, BB_PLATE_T)])!.toNonIndexed();
  } else slab = plateExtrude(shape, BB_PLATE_T, inner ? 0 : edgeFor(detail, 0.035), 4);
  return slab.rotateX(Math.PI / 2).translate(0, BB_PLATE_T / 2, 0);
}
/** a box with its eight corners placed by `at` (each sign ±1): a leaning or tapered slab */
export function hexa(at: (sx: number, sy: number, sz: number) => [number, number, number]): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(2, 2, 2).toNonIndexed();
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) p.setXYZ(i, ...at(p.getX(i), p.getY(i), p.getZ(i)));
  g.computeVertexNormals();
  return g;
}
/** the two corner guards of a raked end `s`, over the wheel: y from the inner plate's outer face to
 *  the intake arm's inner one, `[y0, y1]` */
export function bbGuardBand(spec: RobotSpec): [number, number] {
  return [innerHalfWidth(spec) + BB_PLATE_T, spec.width / 2 - BB_INTAKE_ARM_INSET - INTAKE_RAIL_T - 0.06];
}
function guardParts(spec: RobotSpec): THREE.BufferGeometry[] {
  const [y0, y1] = bbGuardBand(spec);
  const hl = spec.length / 2;
  return bbRakes(spec).flatMap((on, i) =>
    ([1, -1] as const).filter(() => on).map((sy) =>
      hexa((x, y, z) => {
        const s = i ? -1 : 1;
        const low = s * x > 0;
        return [s * (low ? hl : hl - BB_RAKE_X), sy * (sy * y > 0 ? y1 : y0), BB_DECK_Z - (low ? BB_RAKE_Z : 0) - (z > 0 ? 0 : GUARD_T)];
      }),
    ),
  );
}
/** the top plate's front and rear edges, bent down between the side plates */
function flangeParts(spec: RobotSpec, top: BbTopPlate): THREE.BufferGeometry[] {
  const B = bbBodyLayout(spec).box;
  if (!B) return [];
  return top.outline.flatMap((p, i) => {
    const q = top.outline[(i + 1) % top.outline.length];
    const s = Math.abs(p[0] - B.x1) < 1e-6 ? 1 : Math.abs(p[0] - B.x0) < 1e-6 ? -1 : 0;
    if (!s || Math.abs(p[0] - q[0]) > 1e-6) return [];
    const [y0, y1] = [Math.max(Math.min(p[1], q[1]), B.y0 + BB_BODY_T + 0.02), Math.min(Math.max(p[1], q[1]), B.y1 - BB_BODY_T - 0.02)];
    return y1 - y0 < 0.5 ? [] : [chamferBoxAt(0.12, y1 - y0, 0.6, p[0] - s * 0.06, (y0 + y1) / 2, top.z - top.t - 0.24, 0)];
  });
}
/** the deck's outline: the whole chassis, less the raked corners */
export function bbDeckOutline(spec: RobotSpec): BbPt[] {
  const hw = spec.width / 2;
  const [y, hl] = [bbGuardBand(spec)[0], spec.length / 2];
  const [x0, x1] = bbCapSpan(spec);
  const front: BbPt[] = x1 < hl ? [[x1, -hw], [x1, -y], [hl, -y], [hl, y], [x1, y], [x1, hw]] : [[hl, -hw], [hl, hw]];
  const rear: BbPt[] = x0 > -hl ? [[x0, hw], [x0, y], [-hl, y], [-hl, -y], [x0, -y], [x0, -hw]] : [[-hl, hw], [-hl, -hw]];
  return [...front, ...rear];
}

/**
 * THE LOW DECK under an upper body, as rectangles that meet edge to edge: a lid over each wheel
 * channel, and a strip across each end with no intake. Between them it is open, so the inside shows
 * from above and the elements climb through it.
 */
export function bbLids(spec: RobotSpec): { x0: number; x1: number; y0: number; y1: number }[] {
  const lay = bbBodyLayout(spec);
  const [x0, x1] = bbCapSpan(spec);
  const hl = spec.length / 2;
  const y = spec.width / 2 - BB_PLATE_T;
  const o = lay.open;
  const out = [{ x0, x1, y0: -y, y1: -o }, { x0, x1, y0: o, y1: y }];
  for (const s of bbDeckEnds(spec)) out.push(s > 0 ? { x0: hl - 1.7, x1: hl, y0: -o, y1: o } : { x0: -hl, x1: -hl + 1.7, y0: -o, y1: o });
  return out;
}
/** the ends the low deck and its cross member run across: not an intake's, unless a Box Tube stands
 *  on it */
export function bbDeckEnds(spec: RobotSpec): (1 | -1)[] {
  const lay = bbBodyLayout(spec);
  const t = lay.tube;
  const hl = spec.length / 2;
  return ([1, -1] as const).filter((s) => !lay.box || !bbMouths(spec).some((m) => m.edge === (s > 0 ? 'front' : 'back')) || (t && (s > 0 ? t.x1 > hl - 1.2 : t.x0 < 1.2 - hl)));
}

/**
 * THE FRAME: the cosmetic mesh (`chassisFill`: the top plate and the guards at an intake) and the
 * aluminium one (the inner side plates, cross members, belly pan and the pods' lids; on Low the outer
 * and upper side plates too, which High draws as machined meshes of their own).
 *
 * THE COLOUR IS ON THE FACES SEEN FROM ABOVE (owner, 2026-09-19: "chassis color change is not
 * noticeable enough. The top needs to change"). THE ALLIANCE IS NOT: that is the bumper outline and the
 * two ROBOT SIGNS (G414, R401-R403), and `chassisFill`'s 7-key allowlist keeps a cosmetic from ever
 * reading as one.
 */
export function buildFrame(spec: RobotSpec, detail: BbWheelDetail = 'high'): THREE.Object3D[] {
  const hl = spec.length / 2;
  const hw = spec.width / 2;
  const innerHW = innerHalfWidth(spec);
  const outerY = hw - BB_PLATE_T / 2;
  const innerY = hw - BB_PLATE_T * 1.5 - BB_PLATE_GAP;
  const lod = ROBOT_LOD[detail];
  const body = !!bbBodyLayout(spec).box;
  const lids = body ? bbLids(spec) : [];
  const ends = bbDeckEnds(spec);
  const key = `${spec.length}|${spec.width}|${spec.drivetrain}|${bbRakes(spec)}|${ends}|${lids.map((r) => `${r.y0.toFixed(2)}:${r.y1.toFixed(2)}`)}${lod.chamfer ? '|hi' : ''}`;
  const top = bbTopPlate(spec, detail);

  // ⚠️ A SWERVE CHASSIS HAS NO WHEEL CHANNEL. The pods bolt UNDER a box frame at `BB_POD_INSET`
  // from each face, and a 1.5-in-wide pod wheel there runs straight through an inner side plate
  // at `innerY` — so for swerve there is one plate a side, at the frame line, and nothing behind
  // it. The footprint is unchanged either way: the OUTER plate's outer face is still the frame.
  // X-DRIVE is the same case for the same reason: a 45° omni inset by its own reach spans the
  // inner plate's line (`BB_XDRIVE_INSET_Y`).
  const dropInner = spec.drivetrain === 'swerve' || spec.drivetrain === 'xdrive';
  const plateYs = dropInner ? [outerY] : [outerY, innerY];

  // THE SIDE PLATES (`bbSidePlate`) stop under the deck: run up through it, a plate shares its top
  // face with it, and a square corner stands through a broken deck edge. The inner one stops short
  // of each end, whose plane is a full END PLATE's outer face (`buildEndPlate`).
  const sidePlate = (sy: 1 | -1, y: number): THREE.BufferGeometry =>
    sidePlateGeo(spec, y !== outerY ? 'low' : detail, y !== outerY).translate(0, sy * y, 0);

  const skin = framePart(`skin:${key}|${bodyKey(spec)}`, () => {
    return [topPlateGeo(top, edgeFor(detail, 0.04)).translate(0, 0, top.z - top.t), ...flangeParts(spec, top), ...guardParts(spec)];
  });
  const frame = framePart(`frame:${key}${lod.bay ? '' : `|${bodyKey(spec)}`}`, () => {
    // the belly pan and the pods' lids: bare metal, so what stands on them shows against them
    const parts: THREE.BufferGeometry[] = [chamferBoxAt(bbPanLength(spec), innerHW * 2, BB_PAN_T, 0, 0, BB_PAN_Z, edgeFor(detail, 0.03))];
    for (const r of lids) parts.push(chamferBoxAt(r.x1 - r.x0, r.y1 - r.y0, BB_DECK_T, (r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2, BB_DECK_Z - BB_DECK_T / 2, edgeFor(detail, 0.04)));
    // THE INNER SIDE PLATES, the wheel channel's inboard wall; and on Low, in the same mesh, the
    // outer ones and the upper body's (High's are meshes of their own, which the open room lights)
    for (const sy of [1, -1] as const) for (const y of plateYs) if (y !== outerY || !lod.bay) parts.push(sidePlate(sy, y));
    if (!lod.bay) parts.push(...bodySides(spec, detail));
    // CROSS MEMBERS, tying the two pods together. One plate thickness in from the chassis end and one
    // lid thickness down, so they share no face with the end plate or the lid (that fights).
    for (const sx of ends) {
      parts.push(
        // (`BB_PROUD` lower still: a swerve pod's slew plate tops out at the lid's underside)
        chamferBoxAt(BB_RAIL_T, dropInner ? hw * 2 - BB_PLATE_T * 2 : innerHW * 2, BB_RAIL_T, sx * (hl - BB_PLATE_T - BB_RAIL_T / 2), 0, BB_DECK_Z - BB_DECK_T - BB_PROUD - BB_RAIL_T / 2, edgeFor(detail, 0.04)),
      );
    }
    return parts;
  });

  const skinMesh = new THREE.Mesh(skin, solidMat(chassisFill(spec.chassisColor), 0.55, 0.15));
  skinMesh.name = 'robot:frame:skin';
  const frameMesh = new THREE.Mesh(frame, solidMat(ALU, 0.45, 0.35));
  frameMesh.name = 'robot:frame:rails';
  const out = [cast(skinMesh, 'fill'), cast(frameMesh, 'alu')];
  if (lod.bay) {
    const plates = framePart(`plates:${key}`, () => [sidePlate(1, outerY), sidePlate(-1, outerY)]);
    const m = cast(new THREE.Mesh(plates, solidMat(ALU, 0.45, 0.35)), 'alu');
    m.name = 'robot:frame:plates';
    out.push(m);
  }
  return out;
}

// ═══════════════════════════════════════════════════════════════════════════════════════════
// THE BODY: what rises off the wheel pods to the launcher, and what is inside it
// ═══════════════════════════════════════════════════════════════════════════════════════════
/** an upper side plate: its thickness, where it ends behind the pod plate it is bolted to, and the
 *  height its front slope comes down to at an intake edge (in) */
export const BB_BODY_T = 0.16;
export const BB_BODY_LAP = 4.17;
export const BB_BODY_TOE = 4.9;
/** the top plate's thickness, and how far under it the side plates' top edges are (none: it lies
 *  on them) */
export const BB_BODY_TOP_T = 0.2;
/** the flange of plate a turret's ring is bolted to, round the ring */
const RING_FLANGE = 0.35;
const FEED_R = 0.8;

/** an axis-aligned box, `[x0, x1, y0, y1, z0, z1]` */
export type BbBox3 = [number, number, number, number, number, number];
export const boxesHit = (a: BbBox3, b: BbBox3, pad = 0.08): boolean => [0, 2, 4].every((i) => a[i] - pad < b[i + 1] && b[i] - pad < a[i + 1]);

/** one drive motor, lying along the frame: the centre of its mounting face, which way it points
 *  (`dir`, face to encoder, along x), and what it turns: the axle at `ax`, through a bevel pair at
 *  the axle's own height or a spur pair down to it; or a swerve pod's ring */
export interface BbDriveMotor {
  x: number;
  y: number;
  z: number;
  dir: 1 | -1;
  sy: 1 | -1;
  axle: { x: number; z: number } | null;
}
/** a REV hub or the battery: its middle, the way its label faces in plan (`yaw`), and how far it
 *  leans back from upright */
export interface BbBodyBox {
  at: [number, number, number];
  yaw: number;
  lean: number;
  /** along the wall, out of it, and up when upright (in) */
  size: [number, number, number];
}
/** THE FEED from one mouth to under a launcher: a floor that turns up into the back wall of a chute
 *  between two cheeks, and the shafts of rollers that press the elements to it. `path` is the floor's
 *  line: along `dir` from the robot's middle, up, and sideways. */
/** THE INTAKE'S SECOND STAGE, 48 mm wheels just behind a mouth: how far in from the edge and how high
 *  its shafts can be, and how far off them the feed keeps */
export const bbStageAt = (side: boolean): readonly BbPt[] => (side ? [[0.7, 5.85], [0.9, 5.95]] : [[1.2, 5.1], [1.75, 5.6]]);
export const BB_STAGE_CLEAR = 1.06;
export interface BbFeedLane {
  dir: readonly [number, number];
  half: number;
  /** `c` is how tall its side guides stand there, off the floor */
  path: { d: number; z: number; v: number; n: BbPt; c: number }[];
  rollers: { d: number; z: number; v: number; k: number }[];
}
export interface BbBodyLayout {
  /** the upper body, or `null` on a replay's flat robot */
  box: { x0: number; x1: number; y0: number; y1: number; z1: number } | null;
  /** how far back from the front and the rear edge the slope's top is */
  run: [number, number];
  /** the low deck between the wheel channels is open this far each side of the middle */
  open: number;
  tube: { x0: number; x1: number; y0: number; y1: number } | null;
  discs: { x: number; y: number; r: number; bore: number }[];
  motors: BbDriveMotor[];
  /** a deflector's own wheel, motor and servos (`bbDeflectorBays`) */
  shooter: BbBox3[];
  hubs: BbBodyBox[];
  battery: BbBodyBox | null;
  lanes: BbFeedLane[];
  /** round tubes across the body, `[x, z]` */
  ties: BbPt[];
}
/** a robot-frame point of a lane */
export const lanePoint = (l: Pick<BbFeedLane, 'dir'>, d: number, v: number, z: number): [number, number, number] => [l.dir[0] * d - l.dir[1] * v, l.dir[1] * d + l.dir[0] * v, z];
const rollerBox = (dir: BbFeedLane['dir'], half: number, r: { d: number; z: number; v: number }): BbBox3 => {
  const c = [-1, 1].map((s) => lanePoint({ dir }, r.d + s * FEED_R, r.v + s * (half + 0.2), r.z + s * FEED_R));
  const at = (j: number): [number, number] => [Math.min(c[0][j], c[1][j]), Math.max(c[0][j], c[1][j])];
  return [...at(0), ...at(1), ...at(2)];
};
type LanePoint = BbFeedLane['path'][number];
/** one length of a lane's slide, its guides included */
const slideBox = (dir: BbFeedLane['dir'], half: number, p: LanePoint, q: LanePoint): BbBox3 => {
  const h = half + 0.12;
  const c = [p, q].flatMap((a) => [-0.12, 1.4].flatMap((o) => [-h, h].map((v) => lanePoint({ dir }, a.d + a.n[0] * o, a.v + v, a.z + a.n[1] * o))));
  const at = (j: number): [number, number] => [Math.min(...c.map((a) => a[j])), Math.max(...c.map((a) => a[j]))];
  return [...at(0), ...at(1), ...at(2)];
};
const boxOf = (b: BbBodyBox, grow = 0): BbBox3 => {
  const [l, t, h] = b.size.map((v) => v / 2 + grow);
  const out = t * Math.cos(b.lean) + h * Math.sin(b.lean);
  const up = h * Math.cos(b.lean) + t * Math.sin(b.lean);
  const [c, s] = [Math.abs(Math.cos(b.yaw)), Math.abs(Math.sin(b.yaw))];
  const [ex, ey] = [out * c + l * s, out * s + l * c];
  return [b.at[0] - ex, b.at[0] + ex, b.at[1] - ey, b.at[1] + ey, b.at[2] - up, b.at[2] + up];
};
/** what each part of the layout takes up, by name. EXPORTED for the RENDER lane's sweep. */
export function bbBodyBoxes(lay: BbBodyLayout): { what: string; b: BbBox3 }[] {
  const out: { what: string; b: BbBox3 }[] = [];
  lay.motors.forEach((m, i) => out.push({ what: `motor${i}`, b: motorBox(m) }));
  lay.shooter.forEach((b, i) => out.push({ what: `shooter${i}`, b }));
  lay.hubs.forEach((h, i) => out.push({ what: `hub${i}`, b: boxOf(h) }));
  if (lay.battery) out.push({ what: 'battery', b: boxOf(lay.battery) });
  lay.lanes.forEach((l, i) => {
    for (let k = 0; k + 1 < l.path.length; k++) {
      out.push({ what: `lane${i}`, b: slideBox(l.dir, l.half, l.path[k], l.path[k + 1]) });
    }
    for (const r of l.rollers) out.push({ what: `lane${i}`, b: rollerBox(l.dir, l.half, r) });
  });
  return out;
}

/** THE DRIVE MOTORS, along the inner plates, two a side, or at a swerve's rings */
function driveMotors(spec: RobotSpec): BbDriveMotor[] {
  const motors: BbDriveMotor[] = [];
  if (spec.imported) return motors;
  const [hl, hw] = [spec.length / 2, spec.width / 2];
  const M = BB_DRIVE_MOTOR;
  const dt = spec.drivetrain;
  const lowZ = bbSidePlateWheels(spec)[0]?.r ?? 1.9;
  const upZ = Math.min(lowZ + 1.6, bbUpperBody(spec) ? 9 : BB_DECK_Z - BB_DECK_T - 0.1 - M.gearR);
  for (const sy of [1, -1] as const) {
    if (dt === 'swerve') {
      // side by side at the rings' height, each at a pod's ring
      const face = hl - BB_POD_INSET - BB_POD_RING_R - 0.45;
      const z = BB_DECK_Z - BB_DECK_T - 0.08 - M.gearR;
      for (const dir of [1, -1] as const) motors.push({ x: -dir * face, y: sy * (hw - BB_PLATE_T - 0.12 - M.gearR - (dir > 0 ? 1.6 : 0)), z, dir, sy, axle: null });
    } else {
      const ax = dt === 'xdrive' ? hl - BB_XDRIVE_INSET_X - 0.7 : Math.max(...axleXs(spec));
      const y = dt === 'xdrive' ? hw - BB_XDRIVE_INSET_Y - 0.7 : innerHalfWidth(spec) - 0.12 - M.gearR;
      for (const dir of [1, -1] as const) motors.push({ x: -dir * (ax - 1), y: sy * y, z: dir > 0 ? lowZ : upZ, dir, sy, axle: { x: -dir * ax, z: lowZ } });
    }
  }
  return motors;
}
const motorBox = (m: BbDriveMotor): BbBox3 => {
  const [R, e] = [BB_DRIVE_MOTOR.gearR, m.x + m.dir * BB_DRIVE_MOTOR.len];
  return [Math.min(m.x, e), Math.max(m.x, e), m.y - R, m.y + R, m.z - R, m.z + R];
};
/** what the intakes hold in the body: their lift servos and pivot plates just behind a mouth's edge,
 *  and each one's second stage */
function intakeBoxes(spec: RobotSpec): BbBox3[] {
  const [hl, hw] = [spec.length / 2, spec.width / 2];
  const out: BbBox3[] = [];
  for (const m of spec.imported ? [] : bbMouths(spec)) {
    const side = m.edge === 'left' || m.edge === 'right';
    const e = m.edge === 'front' || m.edge === 'left' ? 1 : -1;
    if (!side) {
      const xs = [e * (hl - (spec.bbMech?.intake?.kind === 'ramp' ? 4.8 : 4.35)), e * (hl - 2.5)].sort((a, b) => a - b);
      for (const s of [1, -1]) {
        const ys = [s * (hw - 2.75), s * (hw - 0.4)].sort((a, b) => a - b);
        out.push([xs[0], xs[1], ys[0], ys[1], 4.8, 6.45]);
      }
    }
    for (const [a, z] of bbStageAt(side)) {
      const [c, w] = side ? [e * (hw - a), hl] : [e * (hl - a), hw];
      const q = [c - BB_STAGE_CLEAR, c + BB_STAGE_CLEAR] as const;
      out.push(side ? [-w, w, ...q, z - BB_STAGE_CLEAR, z + BB_STAGE_CLEAR] : [...q, -w, w, z - BB_STAGE_CLEAR, z + BB_STAGE_CLEAR]);
    }
  }
  return out;
}

const BAYS = new Map<string, (BbDeflectorBay | null)[]>();
/** where a deflector's wheel, motor and servos stand under the upper deck (`placeDeflector`), cached */
export function bbDeflectorBays(spec: RobotSpec): (BbDeflectorBay | null)[] {
  if (spec.sandbox?.shot !== 'deflector') return [];
  const key = bodyKey(spec);
  const hit = BAYS.get(key);
  if (hit) return hit;
  const out = placeDeflector(spec, [...driveMotors(spec).map(motorBox), ...intakeBoxes(spec)].map(([x0, x1, y0, y1, z0, z1]) => ({ x0, x1, y0, y1, z0, z1 })));
  if (BAYS.size > 96) BAYS.clear();
  BAYS.set(key, out);
  return out;
}

/** where a fixed deflector's pushrod comes through the deck, or null */
function bbDeflectorRodAt(spec: RobotSpec): { x: number; y: number } | null {
  const bay = bbDeflectorBays(spec)[0];
  if (!bay?.tiltSide) return null;
  const { elemR } = bbHead(0);
  const [c, a] = [bbFixedAxisLocal(spec), bbFixedFacing(spec)];
  const [x, y] = [(-BB_DEFL_ROD.x * elemR) / 1.4, bay.tiltSide * (elemR + BB_DEFL_ROD.y)];
  return { x: c.x + x * Math.cos(a) - y * Math.sin(a), y: c.y + x * Math.sin(a) + y * Math.cos(a) };
}

const bodyKey = (spec: RobotSpec): string => (spec.imported ? bbSpecKey(spec) : bbShapeKey(spec));
const BODY_LAYOUTS = new Map<string, BbBodyLayout>();
/**
 * WHERE EVERYTHING IN THE BODY GOES, in pure numbers, on every tier: `buildBody` draws it plain, the
 * High chunk in full. Cached per build.
 *  · THE MOTORS lie along the inner plates, two a side, one over the other, so the middle is the
 *    feed's: the lower one turns the rear axle and the upper one the front;
 *  · A FEED per mouth, up to the launcher it serves;
 *  · THE HUB stands on edge behind a side plate, else across the open rear, leaning back as far as
 *    the body's height needs; a second one where there is room;
 *  · THE BATTERY lies on the pan at the end away from the mouth, else stands on a wheel pod's lid.
 * What fits nowhere is left out.
 */
export function bbBodyLayout(spec: RobotSpec): BbBodyLayout {
  const key = bodyKey(spec);
  const hit = BODY_LAYOUTS.get(key);
  if (hit) return hit;
  const [hl, hw] = [spec.length / 2, spec.width / 2];
  const innerHW = innerHalfWidth(spec);
  const U = spec.imported ? null : bbUpperBody(spec);
  const mouths = spec.imported ? [] : bbMouths(spec);
  const isOpen = (e: string): boolean => mouths.some((m) => m.edge === e);
  const keep = spec.imported ? [] : bbChassisKeepOuts(spec);
  const zTop = U ? U.z1 : BB_DECK_Z;
  const wall = spec.drivetrain === 'swerve' ? hw - 2 * BB_POD_INSET - 0.1 : spec.drivetrain === 'xdrive' ? hw - BB_XDRIVE_INSET_Y - BB_XDRIVE_REACH - 0.1 : innerHW;
  const open = Math.min(wall, ...(U && isOpen('left') ? [U.y1 - 0.7] : []));
  const ends = (['front', 'back'] as const).map(isOpen);
  const run = U ? bbBodyRun(spec) : ([0, 0] as [number, number]);

  // the Box Tube's tower, all its boxes that pass through the body as one
  const tb = keep.filter((k) => k.what === 'tube' && k.z0 < zTop);
  const tube = U && tb.length
    ? { x0: Math.min(...tb.map((k) => k.cx - k.hx!)) - 0.12, x1: Math.max(...tb.map((k) => k.cx + k.hx!)) + 0.12, y0: Math.min(...tb.map((k) => k.cy - k.hy!)) - 0.12, y1: Math.max(...tb.map((k) => k.cy + k.hy!)) + 0.12 }
    : null;
  const ring = turretRadius(spec);
  const bays = bbDeflectorBays(spec);
  const discs = keep
    .filter((k) => k.what === 'turretRing')
    .map((k, i) => ({ x: k.cx, y: k.cy, r: k.r!, bore: bays[i]?.bore ?? Math.min(bbHead(i > 0 ? 1 : 0).elemR + 0.25, Math.max(0.2, ring - 0.45)) }));

  const motors = driveMotors(spec);
  const shooter = bays.flatMap((b) => b?.boxes ?? []).map((b): BbBox3 => [b.x0, b.x1, b.y0, b.y1, b.z0, b.z1]);
  const inner = Math.min(...motors.map((m) => Math.abs(m.y) - BB_DRIVE_MOTOR.gearR), innerHW) - 0.1;

  // ── the feed ──
  const lanes: BbFeedLane[] = [];
  const launcher = spec.imported ? null : bbLauncherOf(spec, 0);
  const goals = discs.map((d, i) => ({ x: d.x, y: d.y, r: bbHead(i > 0 ? 1 : 0).elemR }));
  if (launcher?.kind === 'dumper') {
    // behind the shaft, into the bucket
    const edge = bbShooterEdgeOf({ shooterMount: launcher.mount });
    const { dist } = edgeGeom(spec, edge);
    const p = dist - Math.min(8, dist * 0.8) - 2.2;
    const a = EDGE_ANGLE[edge];
    goals.push({ x: Math.round(Math.cos(a)) * p, y: Math.round(Math.sin(a)) * p, r: bbHead(1).elemR });
  }
  const segs = 9;
  if (U)
    for (const [gi, g] of goals.entries()) {
      for (const m of goals.length > 1 ? mouths.slice(0, 1) : mouths) {
        const dir: [number, number] = m.edge === 'front' ? [1, 0] : m.edge === 'back' ? [-1, 0] : m.edge === 'left' ? [0, 1] : [0, -1];
        const side = dir[0] === 0;
        const both = mouths.length > 1 && goals.length === 1;
        const T = g.x * dir[0] + g.y * dir[1];
        const vT = g.y * dir[0] - g.x * dir[1];
        const half = g.r + 0.12;
        const lim = side ? U.x1 - half - 0.3 : inner - half - 0.12;
        // two launchers' lanes run side by side; where they do not both fit there is no feed
        let v0 = Math.max(-lim, Math.min(lim, vT));
        if (goals.length > 1 && !side) {
          const o = goals[1 - gi];
          const vo = o.y * dir[0] - o.x * dir[1];
          const s = Math.sign(vT - vo) || (gi ? -1 : 1);
          v0 = s * Math.max(s * v0, half + 0.12);
          if (Math.abs(v0) > lim + 1e-6) continue;
        }
        const z0 = side ? BB_DECK_Z + 0.1 : BB_PAN_Z + BB_PAN_T / 2 + 0.08;
        // a deflector's ends under its wheel, every other launcher's under the deck
        const bay = bays[gi];
        const zEnd = bay ? zTop + bay.wheel.z - bay.wheel.r - 0.1 : zTop - BB_BODY_TOP_T - 0.03;
        const stage = bbStageAt(side).map(([a, z]): BbPt => [(side ? hw : hl) - a, z]);
        let A = side ? (dir[1] > 0 ? U.y1 : -U.y0) - 0.3 : hl - 0.35;
        const e = both ? T + 0.2 : T - g.r;
        const F1: BbPt = [e, both ? Math.max(z0 + 0.4, Math.min(zEnd, zTop - 4.6)) : zEnd];
        const C: BbPt = [both ? Math.min(A - 1, T + 3.4) : e, z0];
        if (A - e < 1.5) continue;
        const lift = (z: number): number => {
          const u = Math.max(0, Math.min(1, (z - 5.4) / Math.max(1, (bay ? zEnd : zTop) - 5.4)));
          return v0 + (vT - v0) * u * u * (3 - 2 * u);
        };
        const curve = (): BbFeedLane['path'] => Array.from({ length: segs + 1 }, (_, i) => {
          const t = i / segs;
          const [a, b, c] = [(1 - t) * (1 - t), 2 * t * (1 - t), t * t];
          const d = a * A + b * C[0] + c * F1[0];
          const z = a * z0 + b * C[1] + c * F1[1];
          const td = (1 - t) * (C[0] - A) + t * (F1[0] - C[0]);
          const tz = (1 - t) * (C[1] - z0) + t * (F1[1] - C[1]);
          const l = Math.hypot(td, tz);
          const n: BbPt = [tz / l, -td / l];
          return { d, z, v: lift(z), n, c: 1.1 };
        });
        let path = curve();
        // a steep one starts further in, so its cheeks stay inside the frame
        const edge = side ? A + 0.3 : hl - 0.1;
        for (let i = 0; i < 4; i++) {
          const over = Math.max(...path.map((q) => q.d + q.n[0] * 1.45)) - edge;
          if (over <= 0) break;
          A -= over + 0.05;
          path = curve();
        }
        // it turns up behind the second stage, and its guides stop short of it
        const near = (p: BbFeedLane['path'][number], o: number): number => Math.min(...stage.map(([d, z]) => Math.hypot(p.d + p.n[0] * o - d, p.z + p.n[1] * o - z)));
        for (let i = 0; i < 12 && path.some((p) => near(p, 0) < BB_STAGE_CLEAR + 0.08); i++) {
          C[0] -= 0.25;
          path = curve();
        }
        // no room to turn: the stage lifts into the launcher above it itself
        if (both && A - e < 2.5) continue;
        if (bay) {
          // nor does it run on into the wheel's own plates, or end away from the wheel
          const stop = path.findIndex((p, i) => i > 0 && shooter.some((b) => boxesHit(b, slideBox(dir, half, path[i - 1], p))));
          if (stop >= 0) path.length = stop;
          const end = path[path.length - 1];
          if (path.length < 5 || end.d - T > 2.6 || Math.abs(end.v - vT) > 0.5) continue;
        }
        // and no way through to a launcher over the other end's second stage
        if (mouths.length > 1 && !side && path.some((p) => stage.some(([d, z]) => Math.hypot(p.d + d, p.z - z) < BB_STAGE_CLEAR + 0.1))) continue;
        const tall = path.map((p) => {
          let c = 0.05;
          while (c < 1.1 && near(p, c + 0.1) > BB_STAGE_CLEAR + 0.04) c += 0.1;
          return Math.min(c, 1.1);
        });
        path.forEach((p, i) => (p.c = Math.min(...tall.slice(Math.max(0, i - 1), i + 2))));
        const off = 2 * g.r * 0.95 + FEED_R;
        const far = side ? 99 : (dir[0] > 0 ? U.x1 : -U.x0) - FEED_R - 0.15;
        const rollers: BbFeedLane['rollers'] = [];
        if (both) for (const dz of [0.95, 3.1]) rollers.push({ d: T + g.r + FEED_R - 0.1, z: zTop - BB_BODY_TOP_T - dz, v: lift(zTop - dz), k: segs });
        else
          for (const o of [1, 3, 5]) {
            const k = path.length - o;
            const p = path[k];
            if (!p) break;
            const z = Math.min(p.z + p.n[1] * off, zTop - BB_BODY_TOP_T - FEED_R - 0.1);
            rollers.push({ d: p.d + p.n[0] * off, z, v: lift(z), k });
          }
        const ok = rollers.filter((r, i) => r.d < far && stage.every(([d, z]) => Math.hypot(r.d - d, r.z - z) > FEED_R + BB_STAGE_CLEAR) && r.z > (side || Math.abs(r.v) + half + 0.25 > inner ? 5.3 : 4.4) && r.z < zTop - BB_BODY_TOP_T - FEED_R && rollers.slice(0, i).every((q) => Math.hypot(q.d - r.d, q.z - r.z) > 2 * FEED_R + 0.15) && !shooter.some((b) => boxesHit(b, rollerBox(dir, half, r))));
        lanes.push({ dir, half, path, rollers: ok });
      }
    }

  const lay: BbBodyLayout = { box: U && { x0: U.x0, x1: U.x1, y0: U.y0, y1: U.y1, z1: U.z1 }, run, open, tube, discs, motors, shooter, hubs: [], battery: null, lanes, ties: [] };
  const taken = bbBodyBoxes(lay).map((q) => q.b);
  for (const k of keep) if (k.what === 'tube' || (k.what === 'dumper' && !U)) taken.push([k.cx - (k.r ?? k.hx!), k.cx + (k.r ?? k.hx!), k.cy - (k.r ?? k.hy!), k.cy + (k.r ?? k.hy!), k.z0, k.z1]);
  taken.push(...intakeBoxes(spec));
  const free = (b: BbBox3): boolean => !taken.some((t) => boxesHit(b, t));

  // ── the battery and the hubs ──
  const lid = BB_DECK_Z + 0.06;
  const ceil = zTop - BB_BODY_TOP_T - 0.08;
  /** a box standing behind a wall of the body, the least it has to lean, or `null` */
  const stand = (size: BbBodyBox['size'], walls: readonly number[], leans: readonly number[]): BbBodyBox | null => {
    if (!U) return null;
    for (const lean of leans) {
      const out = (size[1] / 2) * Math.cos(lean) + (size[2] / 2) * Math.sin(lean);
      const up = (size[2] / 2) * Math.cos(lean) + (size[1] / 2) * Math.sin(lean);
      if (2 * up > ceil - lid) continue;
      const z = Math.min(ceil - up, Math.max(lid + up + 0.05, (ceil + lid) / 2));
      for (const w of walls) {
        // 0 and 1 the sides (right, left), 2 and 3 the rear and the front where they are closed
        if (w > 1 && ends[w === 2 ? 1 : 0]) continue;
        const long = w < 2 ? [U.x0 + 0.75, U.x1 - 0.4] : [U.y0 + 0.5, U.y1 - 0.5];
        const room = long[1] - long[0] - size[0];
        if (room < 0) continue;
        const base = w === 0 ? -U.y0 : w === 1 ? U.y1 : w === 2 ? -U.x0 : U.x1;
        const at = base - (w < 2 ? BB_BODY_T : 0.1) - 0.06 - out;
        for (let i = 0; i <= 12; i++) {
          // from the end away from the mouth, or out from the middle
          const mid = w > 1 || ends[0] === ends[1];
          const f = mid ? 0.5 + (i % 2 ? 1 : -1) * Math.ceil(i / 2) / 12 : ends[1] ? 1 - i / 12 : i / 12;
          const t = long[0] + size[0] / 2 + room * f;
          const b: BbBodyBox = { at: w === 0 ? [t, -at, z] : w === 1 ? [t, at, z] : w === 2 ? [-at, t, z] : [at, t, z], yaw: [-Math.PI / 2, Math.PI / 2, Math.PI, 0][w], lean, size };
          const q = boxOf(b);
          // under the slope
          if (w < 2) {
            const k = Math.max(0, (q[5] + 0.2 - BB_BODY_TOE) / (zTop - BB_BODY_TOP_T - BB_BODY_TOE));
            if (q[1] > U.x1 - run[0] * k + 1e-6 || q[0] < U.x0 + run[1] * k - 1e-6) continue;
          }
          if (free(q)) return b;
        }
      }
    }
    return null;
  };
  const take = (b: BbBodyBox | null): BbBodyBox | null => {
    if (b) taken.push(boxOf(b, 0.04));
    return b;
  };
  const deg = Math.PI / 180;
  const leans = [0, 10, 20, 30, 40, 50, 60, 90].map((d) => d * deg);
  const hubSize: BbBodyBox['size'] = [143 * MM, 29.5 * MM, 103 * MM];
  const packSize: BbBodyBox['size'] = [132 * MM, 45 * MM, 71 * MM];
  /** a box lying flat, its label up: under the top plate, or on the pan, nearest `[x, 0]` */
  const flat = (size: BbBodyBox['size'], z: number, ex: number, ey: number, x: number): BbBodyBox | null => {
    let best: BbBodyBox | null = null;
    let least = Infinity;
    for (const yaw of [0, Math.PI / 2]) {
      const [hx, hy] = yaw ? [size[0] / 2, size[2] / 2] : [size[2] / 2, size[0] / 2];
      const [nx, ny] = [Math.floor((ex - hx) / 0.4), Math.floor((ey - hy) / 0.4)];
      for (let i = -nx; i <= nx; i++)
        for (let j = -ny; j <= ny; j++) {
          const b: BbBodyBox = { at: [i * 0.4, j * 0.4, z], yaw, lean: Math.PI / 2, size };
          const d = Math.abs(i * 0.4 - x) + 2 * Math.abs(j * 0.4);
          if (d < least && free(boxOf(b))) [best, least] = [b, d];
        }
    }
    return best;
  };
  const far = spec.length / 2;
  const end = ends[0] === ends[1] ? 0 : ends[0] ? -far : far;
  const pan = (size: BbBodyBox['size'], up: number): BbBodyBox | null => (spec.imported ? null : flat(size, BB_PAN_Z + BB_PAN_T / 2 + up + size[1] / 2, bbPanLength(spec) / 2 - 0.15, inner, end));
  const hub = U && take(stand(hubSize, [0, 1, 2, 3], leans));
  const hub1 = hub ?? take((U ? flat(hubSize, ceil - hubSize[1] / 2, Math.min(-U.x0, U.x1) - 0.3, Math.min(U.y1, -U.y0) - 0.5, end) : null) ?? pan(hubSize, 0.25));
  lay.battery = take(pan(packSize, 0.1) ?? stand(packSize, [1, 0, 2, 3], [0, 90 * deg]));
  if (hub1) lay.hubs.push(hub1);
  const hub2 = hub && take(stand(hubSize, [1, 0, 2], leans.slice(0, 5)));
  if (hub2) lay.hubs.push(hub2);
  // ── the tubes across it: the rear's top and foot, the slope's top and foot ──
  if (U) {
    const zu = zTop - BB_BODY_TOP_T - 0.42;
    const cand: BbPt[] = [[U.x0 + 0.4 + run[1], zu], [U.x0 + 0.45, 5.35], [U.x1 - 0.4 - run[0], zu], [U.x1 - 0.45, 5.35]];
    lay.ties = cand.filter(([x, z]) => z > 5 && free([x - 0.2, x + 0.2, U.y0, U.y1, z - 0.2, z + 0.2]));
    if (lay.ties[1] && zu - 5.35 < 0.6) lay.ties = lay.ties.filter(([, z]) => z === zu);
  }
  if (BODY_LAYOUTS.size > 96) BODY_LAYOUTS.clear();
  BODY_LAYOUTS.set(key, lay);
  return lay;
}

/** polygon `P` (CCW) less the box `b` where the box crosses its edge once; `P` itself when it does
 *  not reach it */
function notch(P: BbPt[], b: { x0: number; x1: number; y0: number; y1: number }): BbPt[] {
  let enter: { i: number; p: BbPt } | null = null;
  let leave: { i: number; p: BbPt } | null = null;
  P.forEach((p, i) => {
    const q = P[(i + 1) % P.length];
    let [t0, t1] = [0, 1];
    for (const [k, lo, hi] of [[0, b.x0, b.x1], [1, b.y0, b.y1]] as const) {
      const d = q[k] - p[k];
      if (Math.abs(d) < 1e-9) {
        if (p[k] <= lo || p[k] >= hi) t1 = -1;
        continue;
      }
      const [a, c] = [(lo - p[k]) / d, (hi - p[k]) / d];
      t0 = Math.max(t0, Math.min(a, c));
      t1 = Math.min(t1, Math.max(a, c));
    }
    if (t1 <= t0 + 1e-9) return;
    const at = (t: number): BbPt => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
    if (t0 > 1e-9) enter = { i, p: at(t0) };
    if (t1 < 1 - 1e-9) leave = { i, p: at(t1) };
  });
  if (!enter || !leave) return P;
  const [E, L] = [enter as { i: number; p: BbPt }, leave as { i: number; p: BbPt }];
  const [w, h] = [b.x1 - b.x0, b.y1 - b.y0];
  const per = ([x, y]: BbPt): number => (Math.abs(y - b.y0) < 1e-6 ? (x - b.x0) / w : Math.abs(x - b.x1) < 1e-6 ? 1 + (y - b.y0) / h : Math.abs(y - b.y1) < 1e-6 ? 2 + (b.x1 - x) / w : 3 + (b.y1 - y) / h);
  const corner: BbPt[] = [[b.x0, b.y0], [b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1]];
  const [e, l] = [per(E.p), per(L.p)];
  const out: BbPt[] = [];
  for (let k = L.i + 1; k <= E.i + (E.i <= L.i ? P.length : 0); k++) out.push(P[k % P.length]);
  out.push(E.p);
  const to = l < e ? l : l - 4;
  for (let k = Math.ceil(e - 1e-6) - 1; k > to; k--) out.push(corner[((k % 4) + 4) % 4]);
  out.push(L.p);
  return out;
}

export interface BbTopPlate {
  z: number;
  t: number;
  outline: BbPt[];
  /** the truss's pockets, unfilleted, and the holes that are a shape of their own */
  pockets: BbPt[][];
  bores: BbPt[][];
}
const TOP_PLATES = new Map<string, BbTopPlate>();
/** round points a quarter turn */
const TOP_ARC: Record<BbWheelDetail, number> = { low: 3, high: 9 };
/**
 * THE TOP PLATE the launcher stands on, one truss: a turret's ring is a boss with a web to each
 * corner of its half of the plate, and what is left is a zigzag. A solid band runs along its front edge
 * for `bbDeckMark`. Its front corners are cut back to
 * where the side plates slope, a ring at an edge carries its own lobe of plate, and a Box Tube
 * stands in a notch. On a replay's flat robot it is the low deck. EXPORTED for the RENDER lane.
 */
export function bbTopPlate(spec: RobotSpec, detail: BbWheelDetail): BbTopPlate {
  const key = `${detail}|${bodyKey(spec)}`;
  const hit = TOP_PLATES.get(key);
  if (hit) return hit;
  const lay = bbBodyLayout(spec);
  const B = lay.box;
  const q = TOP_ARC[detail];
  const disc = (d: { x: number; y: number }, r: number): BbPt[] => Array.from({ length: q * 4 }, (_, i): BbPt => [d.x + r * Math.cos((i / q / 2) * Math.PI), d.y + r * Math.sin((i / q / 2) * Math.PI)]);
  let R: BbPt[];
  let outline: BbPt[];
  let full: { x0: number; x1: number; y0: number; y1: number };
  if (B) {
    const [f, r] = lay.run;
    const pts: BbPt[] = [];
    for (const [x, y, c] of [[B.x0, B.y0, r], [B.x1, B.y0, f], [B.x1, B.y1, f], [B.x0, B.y1, r]] as const) {
      const [sx, sy] = [x > 0 ? 1 : -1, y > 0 ? 1 : -1];
      const a: BbPt = [x, y - sy * c];
      const b: BbPt = [x - sx * c, y];
      if (c < 0.01) pts.push([x, y]);
      else pts.push(...(sx * sy > 0 ? [a, b] : [b, a]));
    }
    R = pts;
    outline = R;
    if (lay.discs.length) {
      const inR = (p: BbPt): boolean => R.every((a, i) => {
        const b = R[(i + 1) % R.length];
        return (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) >= -1e-6;
      });
      const c: BbPt = [0, 1].map((k) => lay.discs.reduce((s, d) => s + (k ? d.y : d.x), 0) / lay.discs.length) as BbPt;
      const lobes = lay.discs.flatMap((d) => disc(d, d.r)).filter((p) => !inR(p));
      if (lobes.length) {
        const cross: BbPt[] = lay.discs.flatMap((d) =>
          R.flatMap((a, i) => {
            const b = R[(i + 1) % R.length];
            const [ux, uy] = [b[0] - a[0], b[1] - a[1]];
            const [fx, fy] = [a[0] - d.x, a[1] - d.y];
            const [qa, qb, qc] = [ux * ux + uy * uy, fx * ux + fy * uy, fx * fx + fy * fy - d.r * d.r];
            const D = qb * qb - qa * qc;
            return D <= 0 ? [] : [-1, 1].map((s) => (-qb + s * Math.sqrt(D)) / qa).filter((t) => t > 0 && t < 1).map((t): BbPt => [a[0] + ux * t, a[1] + uy * t]);
          }),
        );
        outline = [...R.filter((p) => lay.discs.every((d) => Math.hypot(p[0] - d.x, p[1] - d.y) > d.r + 1e-6)), ...lobes, ...cross]
          .filter((p) => lay.discs.every((d) => Math.hypot(p[0] - d.x, p[1] - d.y) > d.r - 1e-6))
          .sort((a, b) => Math.atan2(a[1] - c[1], a[0] - c[0]) - Math.atan2(b[1] - c[1], b[0] - c[0]));
      }
    }
    full = { x0: B.x0 + (lay.run[1] ? 1.1 : 0.6), x1: B.x1 - 1.35, y0: B.y0 + 0.5, y1: B.y1 - 0.5 };
  } else {
    outline = R = bbDeckOutline(spec);
    const y = innerHalfWidth(spec) - 0.25;
    full = { x0: 1.2 - spec.length / 2, x1: spec.length / 2 - 1.35, y0: -y, y1: y };
  }
  const zd = B ? B.z1 : BB_DECK_Z;
  type Rect = typeof full;
  const WEB = 0.5;
  const grow = (r: Rect, k: number): Rect => ({ x0: r.x0 - k, x1: r.x1 + k, y0: r.y0 - k, y1: r.y1 + k });
  const boxes: Rect[] = [];
  const bores: BbPt[][] = [];
  const turreted = bbIsTurreted(bbLauncherOf(spec, 0));
  for (const d of lay.discs) {
    bores.push(disc(d, d.bore).reverse());
    // a fixed shooter stands on the square under its riser
    if (!turreted) boxes.push(grow({ x0: d.x, x1: d.x, y0: d.y, y1: d.y }, d.r * 0.7 + 0.5));
  }
  // a fixed deflector's pushrod comes up through a slot of its own
  const rod = bbDeflectorRodAt(spec);
  if (rod) {
    const r = grow({ x0: rod.x, x1: rod.x, y0: rod.y, y1: rod.y }, 0.2);
    boxes.push(grow(r, 0.2));
    bores.push([[r.x0, r.y0], [r.x1, r.y0], [r.x1, r.y1], [r.x0, r.y1]]);
  }
  if (!lay.discs.length && B) {
    // a dumper is fed through a square one
    for (const l of lay.lanes.slice(0, 1)) {
      const e = l.path[l.path.length - 1];
      const [x, y] = lanePoint(l, e.d + (lay.lanes.length > 1 ? -0.2 : l.half), e.v, 0);
      const r = grow({ x0: x, x1: x, y0: y, y1: y }, l.half);
      boxes.push(grow(r, 0.2));
      bores.push(filletPoly([[r.x0, r.y0], [r.x1, r.y0], [r.x1, r.y1], [r.x0, r.y1]], 0.4, q));
    }
  }
  for (const k of bbChassisKeepOuts(spec)) if (k.what === 'dumper' && (B || k.z0 < BB_DECK_Z + 0.05)) boxes.push(grow({ x0: k.cx - k.hx!, x1: k.cx + k.hx!, y0: k.cy - k.hy!, y1: k.cy + k.hy! }, 0.5));
  if (lay.tube) boxes.push(grow(lay.tube, 0.25));
  /** `r` less every box, as rectangles with a web between them */
  const carve = (r0: Rect, cut: readonly Rect[]): Rect[] =>
    cut.reduce<Rect[]>(
      (list, b) =>
        list
          .flatMap((r) => {
            if (b.x1 <= r.x0 || b.x0 >= r.x1 || b.y1 <= r.y0 || b.y0 >= r.y1) return [r];
            const x0 = Math.max(r.x0, b.x0) + WEB / 2;
            const x1 = Math.min(r.x1, b.x1) - WEB / 2;
            return [{ ...r, x1: b.x0 - WEB / 2 }, { ...r, x0: b.x1 + WEB / 2 }, { x0, x1, y0: r.y0, y1: b.y0 }, { x0, x1, y0: b.y1, y1: r.y1 }];
          })
          .filter((r) => r.x1 - r.x0 >= 1.3 && r.y1 - r.y0 >= 1.3),
      [r0],
    );
  const discs = turreted ? lay.discs.map((d) => ({ x: d.x, y: d.y, r: d.r + RING_FLANGE })) : [];
  let zones: { r: Rect; d?: (typeof discs)[number] }[] = [{ r: full, d: discs[0] }];
  if (discs.length > 1) {
    // each turret owns the half of the plate on its side
    const ax = Math.abs(discs[0].y - discs[1].y) >= Math.abs(discs[0].x - discs[1].x) ? 'y' : 'x';
    const mid = (discs[0][ax] + discs[1][ax]) / 2;
    zones = discs.map((d) => ({ d, r: d[ax] > mid ? { ...full, [`${ax}0`]: mid + WEB / 2 } : { ...full, [`${ax}1`]: mid - WEB / 2 } }));
  }
  // inside the plate's own cut corners
  const trim = (P: BbPt[]): BbPt[] => (B ? R.reduce((Q, p, i) => (Q.length > 2 ? clipLine(Q, p, R[(i + 1) % R.length], 0.5) : Q), P) : P);
  const out: BbPt[][] = [];
  for (const { r: zone, d } of zones) {
    const at = (r: Rect): boolean => !!d && d.x > r.x0 && d.x < r.x1 && d.y > r.y0 && d.y < r.y1;
    // a disc whose centre is outside the piece it cuts is cut as its box
    const cut = carve(zone, boxes).flatMap((r) => (d && !at(r) ? carve(r, [grow({ x0: d.x, x1: d.x, y0: d.y, y1: d.y }, d.r)]) : [r]));
    for (const r of cut) {
      const [w, h] = [r.x1 - r.x0, r.y1 - r.y0];
      if (d && at(r)) out.push(...trussCell([r.x0, r.x1, r.y0, r.y1], { u: d.x, v: d.y, r: d.r }, 0, q + 3, WEB, trim));
      else if (w >= h) out.push(...trussCell([r.x0, r.x1, r.y0, r.y1], null, Math.max(1, Math.round((w / h) * 0.9)), 1, WEB, trim));
      // taller than wide: the same zigzag, turned
      else out.push(...trussCell([r.y0, r.y1, r.x0, r.x1], null, Math.max(1, Math.round((h / w) * 0.9)), 1, WEB, (P) => trim(P.map(([u, v]): BbPt => [v, u]).reverse()).map(([u, v]): BbPt => [v, u]).reverse()).map((P) => P.map(([u, v]): BbPt => [v, u]).reverse()));
    }
  }
  const area = (P: BbPt[]): number => P.reduce((t, p, i) => t + p[0] * P[(i + 1) % P.length][1] - P[(i + 1) % P.length][0] * p[1], 0) / 2;
  if (lay.tube) outline = notch(outline, lay.tube);
  const plate: BbTopPlate = { z: zd, t: B ? BB_BODY_TOP_T : BB_DECK_T, outline, pockets: out.filter((P) => area(P) > 0.7).map((P) => (detail === 'low' ? P : filletPoly(P, 0.3, 2))), bores: bores.map((P) => (area(P) < 0 ? P.slice().reverse() : P)) };
  if (TOP_PLATES.size > 96) TOP_PLATES.clear();
  TOP_PLATES.set(key, plate);
  return plate;
}

export interface BbBodyPlate {
  s: 1 | -1;
  /** the outer face's y */
  y: number;
  outline: BbPt[];
  pockets: BbPt[][];
  /** the opening a hub looks out of */
  window: BbPt[] | null;
}
/**
 * THE UPPER SIDE PLATES (owner, 2026-12-25: "The chassis are not that low and are not just cubes"),
 * one a side: bolted behind the pod plate's top band, full height at the rear and the middle, and
 * down a slope to the pod's height at an intake edge. A truss as the pod plates are, with an opening
 * round a hub that stands behind it. `u` along x, `v` up.
 */
export function bbBodyPlates(spec: RobotSpec, detail: BbWheelDetail): BbBodyPlate[] {
  const lay = bbBodyLayout(spec);
  const B = lay.box;
  if (!B) return [];
  const [seg] = TRUSS_SEGS[detail];
  const zt = B.z1 - BB_BODY_TOP_T;
  const [f, r] = lay.run;
  return ([1, -1] as const).map((s) => {
    const y = s > 0 ? B.y1 : B.y0;
    // a plate set in from the pod has nothing to lap, and stands on the lid
    const foot = spec.width / 2 - Math.abs(y) < 1 ? BB_BODY_LAP : BB_DECK_Z;
    const base: BbPt[] = [[B.x0, foot], [B.x1, foot], ...(f ? ([[B.x1, BB_BODY_TOE], [B.x1 - f, zt]] as BbPt[]) : ([[B.x1, zt]] as BbPt[])), ...(r ? ([[B.x0 + r, zt], [B.x0, BB_BODY_TOE]] as BbPt[]) : ([[B.x0, zt]] as BbPt[]))];
    const t = lay.tube && lay.tube.y0 < Math.max(y, y - s * BB_BODY_T) && lay.tube.y1 > Math.min(y, y - s * BB_BODY_T) ? lay.tube : null;
    const inset = (P: BbPt[]): BbPt[] => base.reduce((Q, a, i) => (Q.length > 2 ? clipLine(Q, a, base[(i + 1) % base.length], BB_PLATE_BAND) : Q), P);
    const [v0, v1] = [BB_DECK_Z + 0.34, zt - BB_PLATE_BAND];
    const pockets: BbPt[][] = [];
    const hub = lay.hubs.find((h) => Math.sign(h.at[1]) === s && Math.abs(Math.cos(h.yaw)) < 0.01 && h.lean < 0.9);
    let window: BbPt[] | null = null;
    const gaps: [number, number][] = [];
    if (t) gaps.push([t.x0 - 0.1, t.x1 + 0.1]);
    if (hub && v1 - v0 > 1) {
      const w: [number, number] = [hub.at[0] - hub.size[0] / 2 + 0.3, hub.at[0] + hub.size[0] / 2 - 0.3];
      const P = inset([[w[0], v0], [w[1], v0], [w[1], v1], [w[0], v1]]);
      if (P.length > 2) window = P;
      gaps.push(w);
    }
    let u = B.x0 + BB_PLATE_BAND;
    for (const [g0, g1] of [...gaps.sort((a, b) => a[0] - b[0]), [B.x1 - BB_PLATE_BAND + BB_PLATE_WEB, 0]]) {
      const u1 = g0 - BB_PLATE_WEB;
      if (u1 - u > 0.6 && v1 - v0 > 0.5) pockets.push(...trussCell([u, u1, v0, v1], null, Math.max(1, Math.round((u1 - u) / (0.62 * (v1 - v0)))), 1, BB_PLATE_WEB, inset));
      u = g1 + BB_PLATE_WEB;
    }
    const outline = t ? notch(base, { x0: t.x0, x1: t.x1, y0: BB_DECK_Z - 0.05, y1: 99 }) : base;
    const round = (P: BbPt[], k: number): BbPt[] => (detail === 'low' ? P : filletPoly(P, k, seg));
    return { s, y, outline: round(outline, 0.3), pockets: pockets.map((P) => round(P, 0.25)), window: window && round(window, 0.35) };
  });
}

/** a tube of four-cornered sections, closed at both ends */
export function loft(secs: readonly (readonly [number, number, number])[][]): THREE.BufferGeometry {
  const pos: number[] = [];
  const quad = (a: readonly number[], b: readonly number[], c: readonly number[], d: readonly number[]): void => void pos.push(...a, ...b, ...c, ...a, ...c, ...d);
  for (let i = 0; i + 1 < secs.length; i++) for (let k = 0; k < 4; k++) quad(secs[i][k], secs[i][(k + 1) % 4], secs[i + 1][(k + 1) % 4], secs[i + 1][k]);
  const [a, z] = [secs[0], secs[secs.length - 1]];
  quad(a[3], a[2], a[1], a[0]);
  quad(z[0], z[1], z[2], z[3]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  g.computeVertexNormals();
  return g;
}
/** a lane's floor and its two cheeks */
export function laneSheets(l: BbFeedLane, step: number): { floor: THREE.BufferGeometry; cheeks: THREE.BufferGeometry[] } {
  const P = l.path.filter((_, i) => i % step === 0 || i === l.path.length - 1);
  const strip = (v0: number, v1: number, o0: number, top: (p: (typeof P)[number]) => number): THREE.BufferGeometry =>
    loft(P.map((p) => ([[v0, o0], [v0, top(p)], [v1, top(p)], [v1, o0]] as const).map(([v, o]) => lanePoint(l, p.d + p.n[0] * o, p.v + v, p.z + p.n[1] * o))));
  const h = l.half;
  return { floor: strip(-h, h, -0.08, () => 0), cheeks: [strip(h, h + 0.1, -0.16, (p) => p.c), strip(-h - 0.1, -h, -0.16, (p) => p.c)] };
}
/** a part of `buildBody`'s built along `[along, out, up]`, put where a hub or the battery stands */
export function placeBox(g: THREE.BufferGeometry, b: BbBodyBox): THREE.BufferGeometry {
  // local: x along the wall, y out of it, z up; leaning back turns the top inward
  return g.rotateX(b.lean).rotateZ(b.yaw - Math.PI / 2).translate(...b.at);
}

/** the hub's case and label, a motor's gearbox label and can, and the battery's wrap */
export const HUB_CASE = '#17191d';
export const HUB_LABEL = '#e9ecef';
export const MOTOR_LABEL = '#f0cc14';
export const PACK = '#2b2f36';

/** printed nylon */
export const BB_PRINT = '#4b525c';
/** no triangles, with the attributes a merge needs */
const NOTHING = (): THREE.BufferGeometry => {
  const g = new THREE.BufferGeometry();
  for (const [k, n] of [['position', 3], ['normal', 3], ['uv', 2]] as const) g.setAttribute(k, new THREE.Float32BufferAttribute([], n));
  return g;
};

/** the upper side plates, plain */
const bodySides = (spec: RobotSpec, detail: BbWheelDetail): THREE.BufferGeometry[] =>
  bbBodyPlates(spec, detail).map((p) => plateExtrude(platePath(p), BB_BODY_T, 0).rotateX(Math.PI / 2).translate(0, p.s > 0 ? p.y : p.y + BB_BODY_T, 0));

/**
 * THE BODY: what is inside it as simple shapes, and on High its side plates (Low's are in the frame's
 * aluminium mesh, and the top plate is in its cosmetic one: `buildFrame`). High's kit replaces the
 * geometry of both (`kitChassis.ts`, `renderBay.ts`).
 */
export function buildBody(spec: RobotSpec, id: number, detail: BbWheelDetail, print: string = BB_PRINT): THREE.Mesh[] {
  const lay = bbBodyLayout(spec);
  const key = bodyKey(spec);
  const out: THREE.Mesh[] = [];
  const add = (name: string, m: THREE.Mesh, family: RobotFamily): void => {
    m.name = `robot:${id}:body:${name}`;
    out.push(cast(m, family));
  };
  if (ROBOT_LOD[detail].bay && lay.box) add('plates', new THREE.Mesh(framePart(`body:plates|${key}`, () => bodySides(spec, detail)), solidMat(ALU, 0.45, 0.35)), 'alu');
  add(
    'bay',
    new THREE.Mesh(
      framePart(`body:bay|${key}`, () => {
        const M = BB_DRIVE_MOTOR;
        const g: THREE.BufferGeometry[] = [];
        const tube = (r: number, x0: number, x1: number, m: BbDriveMotor, c: string): void => void g.push(paint(new THREE.CylinderGeometry(r, r, Math.abs(x1 - x0), 7).rotateZ(Math.PI / 2).translate((x0 + x1) / 2, m.y, m.z), c));
        for (const m of lay.motors) {
          tube(M.gearR, m.x, m.x + m.dir * M.gearL, m, MOTOR_LABEL);
          tube(M.canR, m.x + m.dir * M.gearL, m.x + m.dir * M.len, m, MOTOR);
        }
        for (const [b, c, l] of [...lay.hubs.map((h) => [h, HUB_CASE, HUB_LABEL] as const), ...(lay.battery ? [[lay.battery, PACK, MOTOR] as const] : [])]) {
          const [w, t, h] = b.size;
          g.push(placeBox(paint(new THREE.BoxGeometry(w, t, h), c), b), placeBox(paint(new THREE.PlaneGeometry(w * 0.6, h * 0.5).rotateX(Math.PI / 2).rotateZ(Math.PI).translate(0, t / 2 + 0.03, 0), l), b));
        }
        for (const l of lay.lanes) {
          const s = laneSheets(l, 3);
          g.push(paint(s.floor, '#15181d'));
          for (const r of l.rollers) {
            const roll = new THREE.CylinderGeometry(FEED_R, FEED_R, l.half * 1.7, 7);
            if (l.dir[0] === 0) roll.rotateZ(Math.PI / 2);
            g.push(paint(roll.translate(...lanePoint(l, r.d, r.v, r.z)), '#4a515b'));
          }
        }
        if (lay.box) for (const [x, z] of lay.ties) g.push(paint(new THREE.CylinderGeometry(0.19, 0.19, lay.box.y1 - lay.box.y0 - BB_BODY_T, 4, 1, true).translate(x, (lay.box.y0 + lay.box.y1) / 2, z), '#aab2bc'));
        return g.length ? g : [NOTHING()];
      }),
      mixMat(),
    ),
    'nylon',
  );
  // THE 3D-PRINTED PARTS, one mesh in one material, marked so they can all take one colour
  if (lay.lanes.length || ROBOT_LOD[detail].bay) {
    add('printed', new THREE.Mesh(framePart(`body:printed|${key}`, () => [NOTHING(), ...lay.lanes.flatMap((l) => laneSheets(l, 3).cheeks)]), solidMat(print, 0.6, 0)), 'nylon');
    out[out.length - 1].userData.printed = true;
  }
  // inside the body's own shadow
  if (!ROBOT_LOD[detail].bay) for (const m of out) m.castShadow = false;
  return out;
}
/** an upper plate's shape, its pockets and window cut */
export function platePath(p: BbBodyPlate): THREE.Shape {
  const s = polyPath(new THREE.Shape(), p.outline, false);
  for (const h of [...p.pockets, ...(p.window ? [p.window] : [])]) s.holes.push(polyPath(new THREE.Path(), h, true));
  return s;
}
export function topPlateGeo(p: BbTopPlate, c: number): THREE.BufferGeometry {
  const s = polyPath(new THREE.Shape(), p.outline, false);
  for (const h of [...p.pockets, ...p.bores]) s.holes.push(polyPath(new THREE.Path(), h, true));
  return plateExtrude(s, p.t, c, 4);
}

/**
 * ── END PLATES (owner, 2026-09-20: "cover up the back of the chassis with a full back plate,
 * and cover up the front with two small plates just to hide the wheels") ───────────────────────
 *
 * The frame above is two SIDE plates only — front and back are open by construction (a side
 * plate is edge-on from either end, a 0.22-in sliver), so the drivetrain and the inside of the
 * channel show straight through both ends. This closes that picture, and it is COSMETIC ONLY:
 * `chassis3dShapes(spec, h)[0]` and the 2D `bbRobotSolids(...).chassis` are already the full
 * solid `[-hl,hl] × [-hw,hw]` box at every height a plate can occupy, so anything built with its
 * outer face at ±hl sits inside solid collider already and gets none of its own — `endPlateChecks`
 * (RENDER lane, `scripts/smoke-biobuzz/render.ts`) proves the containment instead of assuming it.
 *
 * An END WITHOUT a mounted mouth (`bbMouths(spec)` has no rect there) gets one FULL plate, the
 * inner width between the two OUTER side plates' own inner faces. An END WITH a mouth gets two
 * CORNER plates instead, one per side, pinned to that side's outer-plate inner face and reaching
 * in just far enough to cross the ACTUAL wheel or swerve pod `buildWheels` puts there
 * (`endWheelSpanY`) — so the plate never claims more of the opening than the hardware needs.
 * A corner plate is an open truss that ties the pod's end together, and the wheel shows through it; a
 * full one is the same truss over a sheet.
 */
const BB_ENDPLATE_MARGIN = 0.15;

/** the corner wheel/pod's lateral (y) placement nearest a chassis END — the SAME formulas
 * `buildWheels` places by, so a plate sized off this can never disagree with what is actually
 * drawn there. `s` is the side sign, `+1` the robot's LEFT and `−1` its RIGHT. */
export function endWheelSpanY(spec: RobotSpec, s: 1 | -1): { center: number; half: number } {
  const hw = spec.width / 2;
  // ⚠️ THE POD'S HALF-EXTENT IS `BB_POD_INSET`, NOT `BB_POD_W / 2`. The fork box is not the widest
  // thing on a pod — the slew ring's flange is, on every chassis — and `BB_POD_INSET` is already
  // "the furthest anything on this pod reaches from its centre" by construction (the max of the
  // slewing box's half-diagonal and that flange). The fork box happened to be wider than the ring
  // while the fork straddled a 48 mm mecanum; building it around the pod's OWN 72 mm Hogback
  // narrowed it to 2.12 in and left the corner plate stopping 0.19 in short of the ring it is
  // there to hide.
  if (spec.drivetrain === 'swerve') return { center: s * (hw - BB_POD_INSET), half: BB_POD_INSET };
  if (spec.drivetrain === 'xdrive') return { center: s * Math.max(0.5, hw - BB_XDRIVE_INSET_Y), half: BB_XDRIVE_REACH };
  // tank / mecanum / butterfly: a straight wheel dead in the channel between the two side
  // plates — butterfly's corner set (the mecanum roller) rides the same axle line as its inboard
  // traction twin, so one formula covers all three.
  return { center: s * (hw - BB_PLATE_T - BB_PLATE_GAP / 2), half: BB_WHEEL_W / 2 };
}

/** where an end plate's truss is cut, in (y, z) about its own centre */
export function bbEndPockets(w: number, h: number): BbPt[][] {
  const [u, v] = [w / 2 - BB_PLATE_BAND, h / 2 - BB_PLATE_BAND];
  // too narrow for a web: an open frame
  if (u < 0.75) return [[[-u, -v], [u, -v], [u, v], [-u, v]]];
  return trussCell([-u, u, -v, v], null, Math.max(1, Math.round(u / (0.62 * v))), 1);
}
/** an end plate, plain: the truss's faces, over a sheet in the chassis colour where it is `closed` */
function endPlateGeo(w: number, h: number, s: 1 | -1, fill: string | null): THREE.BufferGeometry {
  return framePart(`end|${s}|${w.toFixed(3)}|${h.toFixed(3)}|${fill}`, () => {
    const shape = polyPath(new THREE.Shape(), [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]], false);
    for (const P of bbEndPockets(w, h)) shape.holes.push(polyPath(new THREE.Path(), P, true));
    // y–z, facing +x and -x
    const face = (k: 1 | -1): THREE.BufferGeometry => new THREE.ShapeGeometry(shape).rotateX(Math.PI / 2).rotateZ(k * (Math.PI / 2)).translate((k * BB_PLATE_T) / 2, 0, 0);
    const out = [paint(face(s), ALU)];
    out.push(fill ? paint(new THREE.BoxGeometry(BB_PLATE_T - 0.05, w, h).translate(-s * 0.025, 0, 0), fill) : paint(face(s > 0 ? -1 : 1), ALU));
    return out;
  });
}

/** ONE end's plate(s) — see the header above. `mouthHalf` is `bbMouths(spec)`'s own half-width
 * on this edge (`undefined` when the edge carries no mouth at all). */
function buildEndPlate(spec: RobotSpec, end: 'front' | 'back', mouthHalf: number | undefined): THREE.Mesh[] {
  const hl = spec.length / 2;
  const hw = spec.width / 2;
  const sign = end === 'front' ? 1 : -1;
  const cx = sign * (hl - BB_PLATE_T / 2); // outer face flush with ±hl — never past it

  // Up to the lid's underside, or the guard's at a raked corner: run up through it, the plate shares
  // its outer and top faces with it, which fights. It stands off the tile as the side plates do.
  const z0 = BB_SIDE_PLATE_Z[0];
  const h = BB_PLATE_H - (bbRakes(spec)[sign > 0 ? 0 : 1] ? BB_RAKE_Z + GUARD_T : BB_DECK_T) - z0;
  if (mouthHalf === undefined) {
    const mesh = cast(new THREE.Mesh(endPlateGeo((hw - BB_PLATE_T) * 2, h, sign, chassisFill(spec.chassisColor)), mixMat()), 'alu');
    mesh.position.set(cx, 0, z0 + h / 2);
    return [mesh];
  }

  const out: THREE.Mesh[] = [];
  for (const s of [1, -1] as const) {
    const { center, half } = endWheelSpanY(spec, s);
    const outerFace = s * (hw - BB_PLATE_T); // the outer side plate's own inner face, this side
    const innerMag = Math.max(0, Math.abs(center) - half - BB_ENDPLATE_MARGIN);
    const width = Math.max(0.1, Math.abs(outerFace) - innerMag);
    const cy = (s * (Math.abs(outerFace) + innerMag)) / 2;
    const mesh = cast(new THREE.Mesh(endPlateGeo(width, h, sign, null), mixMat()), 'alu');
    mesh.position.set(cx, cy, z0 + h / 2);
    out.push(mesh);
  }
  return out;
}

/** ALL of a robot's end plates, named for `id` so `endPlateChecks` (RENDER lane) and the live
 * per-robot group agree on what to look for: `robot:<id>:endplate:back` for a full plate,
 * `robot:<id>:endplate:front:l` / `:r` for a corner pair. */
export function buildEndPlates(spec: RobotSpec, id: number): THREE.Object3D[] {
  const mouths = bbMouths(spec);
  const frontHalf = mouths.find((m) => m.edge === 'front')?.y1;
  const backHalf = mouths.find((m) => m.edge === 'back')?.y1;
  const out: THREE.Object3D[] = [];
  for (const [end, half] of [['front', frontHalf], ['back', backHalf]] as const) {
    const parts = buildEndPlate(spec, end, half);
    if (parts.length === 1) {
      parts[0].name = `robot:${id}:endplate:${end}`;
    } else {
      parts[0].name = `robot:${id}:endplate:${end}:l`;
      parts[1].name = `robot:${id}:endplate:${end}:r`;
    }
    out.push(...parts);
  }
  return out;
}

// ═══════════════════════════════════════════════════════════════════════════════════════════
// THE BAY (High) — its own lazy chunk, `renderBay.ts`; what stays here is what the shooter shares
// ═══════════════════════════════════════════════════════════════════════════════════════════
/** goBILDA 5203 Yellow Jacket, measured off its STEP file: a Ø36 mm gearbox barrel behind a yellow
 *  label, a Ø35.6 mm can, 131 mm from the mounting face to the end of the black encoder cap, and an
 *  8 mm REX shaft 23.5 mm long */
export const BB_DRIVE_MOTOR = {
  gearR: (36 * MM) / 2,
  gearL: 28 * MM,
  canR: (35.6 * MM) / 2,
  len: 131 * MM,
  encR: (33 * MM) / 2,
  encL: 23.5 * MM,
  shaftR: (8 * MM) / 2,
  shaftL: 23.5 * MM,
} as const;

/**
 * A SOLID OF REVOLUTION ABOUT +x from a profile of `[t, r]` points (t along the axis, r out from
 * it), with a crisp edge between profile segments and normals smooth round the axis — the build
 * `chamferRing` uses, for an open profile. A segment that runs onto the axis closes the part with a
 * fan (its degenerate half-quads are dropped). Wind the profile from the −t end so the solid is on
 * the axis side: then `(−dr, dt)` is each segment's outward normal.
 */
export function turnedPart(profile: readonly (readonly [number, number])[], seg: number): THREE.BufferGeometry {
  const pos: number[] = [];
  const nrm: number[] = [];
  const uv: number[] = [];
  const vtx = (t: number, r: number, a: number): [number, number, number] => [t, r * Math.cos(a), r * Math.sin(a)];
  for (let i = 0; i + 1 < profile.length; i++) {
    const [t0, r0] = profile[i];
    const [t1, r1] = profile[i + 1];
    const len = Math.hypot(t1 - t0, r1 - r0);
    if (len < 1e-9) continue;
    const nt = -(r1 - r0) / len;
    const nr = (t1 - t0) / len;
    const flat = Math.abs(nt) > 0.999;
    for (let j = 0; j < seg; j++) {
      const a0 = (j / seg) * Math.PI * 2;
      const a1 = ((j + 1) / seg) * Math.PI * 2;
      const quad: [number, number, number][] = [
        [t0, r0, a0],
        [t1, r1, a0],
        [t1, r1, a1],
        [t0, r0, a1],
      ];
      const am = (a0 + a1) / 2;
      const want = [nt, nr * Math.cos(am), nr * Math.sin(am)];
      for (const k of [
        [0, 1, 2],
        [0, 2, 3],
      ]) {
        let tri = k.map((q) => quad[q]);
        const [A, B, C] = tri.map((q) => vtx(q[0], q[1], q[2]));
        const u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]];
        const w = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
        const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
        if (Math.hypot(n[0], n[1], n[2]) < 1e-12) continue;
        if (n[0] * want[0] + n[1] * want[1] + n[2] * want[2] < 0) tri = [tri[0], tri[2], tri[1]];
        for (const [t, r, a] of tri) {
          pos.push(...vtx(t, r, a));
          nrm.push(nt, nr * Math.cos(a), nr * Math.sin(a));
          uv.push(flat ? r * Math.cos(a) : a * r, flat ? r * Math.sin(a) : t);
        }
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}

/**
 * ⚠️ **THE BAY IS A LAZY CHUNK** (`renderBay.ts`, 2026-10-11). The hardware under the deck — drive
 * motors, hubs, battery, and the layout that places them — and the High kit that opens the
 * deck over it (`renderKit.ts`) are High-only, and the scene chunk's ceiling is 250 KB. So it is
 * fetched the first time a High robot is built (`bbLoadBay`), registers itself here
 * (`bbRegisterBay`), and every High robot built after that carries it. Until it lands a High robot
 * is built without it (and with the inner plates' even holes); `sync` keys a High group on whether
 * it has landed, and the builder preview subscribes (`onBayReady`), so both rebuild once when it
 * does. A frame drawn before then shows the plain robot; `renderScene.ts` asks for the chunk as the
 * scene is created, so that is at most the first few.
 */
export interface BbBayHooks {
  /** High's hardware on a finished group (`renderKit.ts`) */
  dress: (group: THREE.Group, spec: RobotSpec, id: number, alliance: Alliance, accent: string) => void;
  /** the elements it holds, drawn where they ride (`renderKit.ts`) */
  held: (group: THREE.Object3D, hopper: readonly string[], dt: number) => void;
}
let BAY: BbBayHooks | null = null;
// what the bay's chunk builds with, from this one
export {
  ALU,
  axleXs,
  BB_DECK_T,
  BB_OMNI,
  BB_PAN_T,
  BB_PAN_Z,
  BB_PLATE_H,
  BB_PLATE_T,
  BB_POD_INSET,
  BB_PROUD,
  BB_RAIL_T,
  bbPanLength,
  chamferBox,
  cast,
  chamferBoxAt,
  chamferRing,
  framePart,
  intakeArmKeepOuts,
  MM,
  MOTOR,
  plateExtrude,
  SHARED_GEO,
  SHARED_MAT,
  solidMat,
  SWEEPER,
  tag,
};
let bayLoading: Promise<void> | null = null;
let bayFailures = 0;
/** how many times a page fetches the bay's chunk before it stops asking */
const BB_BAY_TRIES = 3;
const bayListeners = new Set<() => void>();
/** called once, by `renderBay.ts` as it loads */
export function bbRegisterBay(hooks: BbBayHooks): void {
  BAY = hooks;
  for (const f of [...bayListeners]) f();
}
/**
 * fetch the bay's chunk, once. A failed fetch is tried again by a later High build, up to
 * `BB_BAY_TRIES` tries a page (Chromium keeps a failed module fetch for the page's life, so there a
 * retry fails at once without a request). ⚠️ AN OPTIONAL CHUNK (`loadOptionalChunk`): its failure
 * never reloads the page (`main.tsx` reloads on any other chunk's), since the robot is complete
 * without it. Checked on a production build with the chunk's request cancelled: three tries, one
 * request, no reload, and another chunk's failure still reloads.
 */
export function bbLoadBay(): Promise<void> {
  if (!bayLoading && bayFailures < BB_BAY_TRIES) {
    bayLoading = loadOptionalChunk('renderBay', () => import('./renderBay')).then(
      () => undefined,
      () => {
        bayFailures++;
        bayLoading = null;
      },
    );
  }
  return bayLoading ?? Promise.resolve();
}
/** has the bay's chunk landed? A High robot built before it has no bay. */
export function bbBayReady(): boolean {
  return BAY !== null;
}
/** be told when it lands (the builder preview rebuilds then); returns the unsubscribe */
export function onBayReady(f: () => void): () => void {
  bayListeners.add(f);
  return () => {
    bayListeners.delete(f);
  };
}

/**
 * ── THE ROBOT SIGN (§12.4, R401 / R402 / R403) ──────────────────────────────────────────────
 *
 * ⚠️ THIS IS A RULED ASSEMBLY, NOT A DECORATION, AND EVERY NUMBER BELOW IS THE MANUAL'S.
 * Competition Manual V1 §12.4 p127: "A ROBOT SIGN is a required assembly which attaches to the
 * ROBOT. A ROBOT SIGN simultaneously identifies a ROBOT'S team number as well as its ALLIANCE
 * affiliation for FIELD STAFF." Three rules bind what is drawn:
 *
 *  - **R401 (p127) — MINIMUM OF TWO PER ROBOT**, "in at least 2 separate locations … on opposite
 *    or adjacent surfaces of the ROBOT, 90 degrees apart", minimally 6.5 in wide and 2.5 in tall,
 *    supported by the robot's structure. Intent: readable by FIELD STAFF from 12 ft away. This
 *    file drew ONE, on the left side plate only — owner, 2026-09-19: "the number plates should be
 *    on both sides of the robot". Both side plates is the OPPOSITE-surfaces case.
 *  - **R402 (p128) — the ALLIANCE rectangle** is "a solid red or blue opaque background at least
 *    6.5 in. by 2.5 in.", and "visible markings on ROBOT SIGNS when installed on the ROBOT, other
 *    than the following, are prohibited" — the R403 team number, fasteners, narrow colour slivers
 *    at corners/folds/cutouts, and narrow template marks. ⚠️ **THAT IS WHY THERE IS NO LONGER A
 *    WHITE BORDER.** The old panel stroked a 6-px white frame round itself, which is none of the
 *    four and is therefore a prohibited marking. The colour is the MATCH SCHEDULE's alliance,
 *    which is the `alliance` argument, never anything off the spec.
 *  - **R403 (pp128–129) — the team number**: "solid opaque white Arabic numbers … approximately
 *    2.25 in. (5.70 cm) tall", with "a minimum of approximately 0.25 in. (0.60 cm) of background
 *    surrounding the numbers", and they "may not be vertically stacked" (Fig 12-10, which also
 *    rules mirrored text NOT OK). One line, upright, un-mirrored, white on the alliance fill.
 *
 * The plate is therefore **6.5 × 2.75 in**: 6.5 is R401.B/R402 exactly, and 2.75 is the only
 * height at which R403.A's 2.25-in digits and R403.B's 0.25-in margin both hold (2.25 + 2×0.25),
 * which is ≥ R401.C's 2.5 minimum. It does NOT scale with the chassis — the rule is an absolute
 * size in inches, and the old `min(3.6, length × 0.3)` square was under the legal minimum on
 * every build in the game. The smallest legal BIOBUZZ chassis is 11 × 10 in (`lengthLimits` /
 * `widthLimits`), so a 6.5-in sign fits on any side plate this builder can make.
 */
export const BB_SIGN_W = 6.5;
/** the SIGN LAND — solid plate behind the robot sign (R401.D: supported by the structure), out to
 *  the widest sign frame a cosmetic can add (`'bold'`, 0.35 a side), so no frame ever overhangs a
 *  cut (`bbSidePlateCut`). Full height, |u| ≤ this. */
export const BB_SIGN_LAND_HALF = BB_SIGN_W / 2 + 0.35;
/** R403.A — cap height of the numerals. */
export const BB_SIGN_DIGIT_H = 2.25;
/** R403.B — background clear of the numerals, on every side. */
export const BB_SIGN_MARGIN = 0.25;
export const BB_SIGN_H = BB_SIGN_DIGIT_H + BB_SIGN_MARGIN * 2;
/** R401.B/R402 — the width floor. R401.C/R402 — the height floor. Exported so the RENDER lane
 *  checks the plate against the RULE rather than against a literal copied out of this file. */
export const BB_SIGN_MIN_W = 6.5;
export const BB_SIGN_MIN_H = 2.5;

/**
 * What R403 puts on the plate for a given spec. `teamNumber` 0 is "no team declared" — the 2D
 * team card renders `-` there (`GameView.tsx`, `HomeMenu.tsx`) and this matches that intent
 * rather than printing a literal `0`, which would read as a real team number.
 *
 * DOM-free and exported so the RENDER lane can check the string without a canvas.
 */
export function bbRobotSignText(spec: Pick<RobotSpec, 'teamNumber'>): string {
  const n = Math.round(spec.teamNumber);
  return Number.isFinite(n) && n > 0 ? String(n) : '-';
}

/** px per inch the sign canvas is rasterized at — 2.25-in digits land at 144 px. Raised from 48
 *  (2026-11-04) so a driver-camera close-up does not magnify the numerals' edges into a blur. */
const SIGN_PX_PER_IN = 64;
/**
 * ⚠️ THE SIGN CANVAS HAS THE PLATE'S OWN ASPECT, EXACTLY: 416 × 176 px for 6.5 × 2.75 in. The
 * plane's UVs run 0–1 across the whole canvas, so any other ratio would stretch every numeral on
 * one axis. Both products are whole numbers at this density (`npm test` holds the ratio).
 */
export const BB_SIGN_TEX_W = Math.round(BB_SIGN_W * SIGN_PX_PER_IN);
export const BB_SIGN_TEX_H = Math.round(BB_SIGN_H * SIGN_PX_PER_IN);

/** the bold system face a sign paints in until its own face has loaded */
const SIGN_FALLBACK_FONT = 'system-ui, sans-serif';

/**
 * PAINT ONE SIGN: the alliance rectangle and the number, laid out by `plateTextLayout`
 * (`src/plateLayout.ts`; `src/plateFonts.ts` says what was wrong with the old one). In the plate's face
 * once it has loaded; until then in the bold system face, measured, through the same layout, so
 * the number is centred and at true proportions either way.
 */
function paintSign(ctx: CanvasRenderingContext2D, text: string, alliance: 'red' | 'blue', font: PlateFont): void {
  const w = BB_SIGN_TEX_W;
  const h = BB_SIGN_TEX_H;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  // R402 — the whole plate is the solid, opaque alliance rectangle, and nothing else is on it.
  ctx.fillStyle = alliance === 'blue' ? BLUE : RED;
  ctx.fillRect(0, 0, w, h);
  // R403 — solid opaque WHITE Arabic numerals, one line (R403.C forbids stacking them), at most a
  // 2.25-in cap height and kept the 0.25-in margin clear of the edges. On the ruled-minimum 6.5-in
  // plate a five-digit number cannot be 2.25 in tall at any face's own proportions, so it is
  // SMALLER (about 1.75 in in the default face), never condensed: R403 says "approximately", and
  // a squeezed numeral is not something a team prints.
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  const face = PLATE_FONTS[font];
  let ink: PlateInk = plateInkOf(PLATE_FONT_METRICS[font], text);
  let family = `"${face.family}"`;
  let weight = 400;
  if (!plateFontReady(font)) {
    family = SIGN_FALLBACK_FONT;
    weight = 700;
    ctx.font = `${weight} 100px ${family}`;
    const m = ctx.measureText(text);
    const cap = ctx.measureText('0123456789');
    // a canvas without ink metrics keeps the table's, which is close enough for one frame
    if (typeof m.actualBoundingBoxAscent === 'number' && typeof cap.actualBoundingBoxAscent === 'number') {
      ink = {
        cap: cap.actualBoundingBoxAscent / 100,
        x0: -m.actualBoundingBoxLeft / 100,
        x1: m.actualBoundingBoxRight / 100,
        y0: -m.actualBoundingBoxDescent / 100,
        y1: m.actualBoundingBoxAscent / 100,
        digits: ink.digits,
      };
    }
  }
  const lay = plateTextLayout(ink, w, h, BB_SIGN_DIGIT_H * SIGN_PX_PER_IN, BB_SIGN_MARGIN * SIGN_PX_PER_IN);
  ctx.font = `${weight} ${lay.size}px ${family}`;
  // the table's advances carry no kerning (the subsets have none), so neither may the canvas
  if ('fontKerning' in ctx) ctx.fontKerning = 'none';
  ctx.fillText(text, lay.x, lay.baseline);
}

/**
 * The plate's artwork, cached by (text, alliance, font): TWO signs on one robot are the SAME
 * texture, and a robot's team number, alliance and plate font do not change inside a `bbSpecKey`
 * rebuild. A face that has not loaded yet is fetched here, the first time a sign needs it, and
 * the canvas is repainted in place when it lands (`needsUpdate`), which every scene drawing the
 * texture picks up on its next frame.
 *
 * ⚠️ IT IS NOT PRE-MIRRORED ANY MORE. The old comment here claimed no proper rotation could get
 * the outward normal, a vertical "up" AND un-mirrored text at once, so the canvas was drawn
 * flipped to cancel a flip. That is false — it is true of `Euler` triples, not of rotations:
 * `makeBasis(up × n, up, n)` is right-handed by construction for either side plate (see
 * `bbRobotSignOrientation`). Fig 12-10 rules mirrored text NOT OK, so one un-mirrored canvas
 * serving both signs is both the legal answer and the cheap one.
 */
const SIGN_TEXTURE_CACHE = new Map<string, THREE.CanvasTexture>();
function getSignTexture(text: string, alliance: 'red' | 'blue', font: PlateFont): THREE.CanvasTexture {
  const key = `${text}|${alliance}|${font}`;
  const cached = SIGN_TEXTURE_CACHE.get(key);
  if (cached) return cached;
  const canvas = document.createElement('canvas');
  canvas.width = BB_SIGN_TEX_W;
  canvas.height = BB_SIGN_TEX_H;
  const ctx = canvas.getContext('2d')!;
  paintSign(ctx, text, alliance, font);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  SIGN_TEXTURE_CACHE.set(key, tex);
  if (!plateFontReady(font)) {
    void loadPlateFont(font).then((ok) => {
      if (!ok) return;
      paintSign(ctx, text, alliance, font);
      tex.needsUpdate = true;
    });
  }
  return tex;
}

/**
 * THE DECAL TEXTURE — the `getSignTexture` technique, cached per `decal|accent|aspect`. Painted
 * TRANSPARENT everywhere but the shape itself, so the deck's own `chassisFill` shows through the
 * rest of the box the decal mesh sits on. `aspect` is the deck's own length÷width, so the same
 * five shapes drawn in 2D (`render/drawRobot.ts`'s `drawDecal`) land in the same PARAMETRIC
 * fractions of the footprint here — a decal must scale to any legal chassis, never absolute
 * inches (`docs/cosmetics-plan.md` §4's stated risk). The canvas's U axis is a `BoxGeometry`
 * top face's own U, which runs along local +x — the chassis' forward axis — so `chevron`'s point
 * at high U is genuinely forward-pointing.
 */
const DECAL_TEX_CACHE = new Map<string, THREE.CanvasTexture>();
function getDecalTexture(decal: string, accent: string, aspect: number): THREE.CanvasTexture {
  const key = `${decal}|${accent}|${aspect.toFixed(3)}`;
  const cached = DECAL_TEX_CACHE.get(key);
  if (cached) return cached;
  const w = 256;
  const h = Math.max(1, Math.round(w / Math.max(0.05, aspect)));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = accent;
  const hw = w / 2;
  const hh = h / 2;
  switch (decal) {
    case 'stripe': {
      const sw = h * 0.18;
      ctx.fillRect(0, hh - sw / 2, w, sw);
      break;
    }
    case 'racing': {
      const sw = h * 0.1;
      const off = h * 0.15;
      ctx.fillRect(0, hh - off - sw / 2, w, sw);
      ctx.fillRect(0, hh + off - sw / 2, w, sw);
      break;
    }
    case 'chevron': {
      const d = w * 0.22;
      const notch = d * 0.55;
      const half = hh * 0.82;
      ctx.beginPath();
      ctx.moveTo(hw + d * 0.5, hh);
      ctx.lineTo(hw - d * 0.5, hh - half);
      ctx.lineTo(hw - d * 0.5 + notch, hh - half);
      ctx.lineTo(hw + d * 0.5 + notch, hh);
      ctx.lineTo(hw - d * 0.5 + notch, hh + half);
      ctx.lineTo(hw - d * 0.5, hh + half);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'hazard': {
      // rear third — LOW U, since the chassis' rear is local −x, i.e. canvas U → 0
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, w / 3, h);
      ctx.clip();
      const bw = h * 0.16;
      for (let o = -h; o < w / 3 + h; o += bw * 2) {
        ctx.beginPath();
        ctx.moveTo(o, 0);
        ctx.lineTo(o + bw, 0);
        ctx.lineTo(o + bw + h, h);
        ctx.lineTo(o + h, h);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
      break;
    }
    case 'checker': {
      const cols = 4;
      const cw = w / cols;
      const bandH = h * 0.3;
      const rows = Math.max(1, Math.round(bandH / cw));
      const rh = bandH / rows;
      for (let i = 0; i < cols; i++) {
        for (let j = 0; j < rows; j++) {
          if ((i + j) % 2 === 0) ctx.fillRect(i * cw, hh - bandH / 2 + j * rh, cw, rh);
        }
      }
      break;
    }
    case 'star': {
      // Same call as 2D `drawDecal`'s `star` case (`render/drawRobot.ts`), not a
      // re-derivation: `starPoints` needs one radius meaning the same physical distance on
      // both axes, and it gets one here too because this canvas's per-pixel scale is already
      // isotropic — `h` above is `w / aspect`, chosen so canvas px map to the same inches in
      // U and V — so `Math.min(hw, hh)`, the canvas's own half-extents, IS that shared
      // physical half-dimension, with no `aspect` division needed a second time. 0.8x
      // matches the 2D case exactly, so both renderers draw the identical shape at the
      // identical size.
      const r = Math.min(hw, hh) * 0.8;
      const pts = starPoints(hw, hh, r, 0); // angle 0 ⇒ +x from centre, i.e. forward (high U)
      ctx.beginPath();
      pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
      ctx.closePath();
      ctx.fill();
      break;
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  DECAL_TEX_CACHE.set(key, tex);
  return tex;
}

/** silver frame colour for the `rounded` plate style. */
const PLATE_SILVER = '#c7ced6';

/**
 * THE SIGN PLATE FRAME — a border round the sign placard (`docs/cosmetics-plan.md` §3.4), built
 * as GEOMETRY (a `Shape` with a hole, the same technique `platePlane` uses), not a texture: a
 * frame is a real border, not artwork, and this keeps it DOM-free. `'bold'` is a thick frame in
 * the accent colour; `'rounded'` a thin rounded frame in silver — the placard's own fill/number
 * are untouched, this sits a hair further out (see the call site).
 */
const SIGN_PLATE_GEO_CACHE = new Map<string, THREE.ExtrudeGeometry>();
function buildSignPlateGeometry(plate: string): THREE.ExtrudeGeometry {
  const hit = SIGN_PLATE_GEO_CACHE.get(plate);
  if (hit) return hit;
  const thick = plate === 'bold' ? 0.35 : 0.18;
  const r = plate === 'rounded' ? 0.4 : 0;
  const ow = BB_SIGN_W + thick * 2;
  const oh = BB_SIGN_H + thick * 2;
  const ohw = ow / 2;
  const ohh = oh / 2;
  const shape = new THREE.Shape();
  shape.moveTo(-ohw + r, -ohh);
  shape.lineTo(ohw - r, -ohh);
  if (r) shape.quadraticCurveTo(ohw, -ohh, ohw, -ohh + r);
  shape.lineTo(ohw, ohh - r);
  if (r) shape.quadraticCurveTo(ohw, ohh, ohw - r, ohh);
  shape.lineTo(-ohw + r, ohh);
  if (r) shape.quadraticCurveTo(-ohw, ohh, -ohw, ohh - r);
  shape.lineTo(-ohw, -ohh + r);
  if (r) shape.quadraticCurveTo(-ohw, -ohh, -ohw + r, -ohh);
  const hole = new THREE.Path();
  const ihw = BB_SIGN_W / 2;
  const ihh = BB_SIGN_H / 2;
  hole.moveTo(-ihw, -ihh);
  hole.lineTo(ihw, -ihh);
  hole.lineTo(ihw, ihh);
  hole.lineTo(-ihw, ihh);
  hole.closePath();
  shape.holes.push(hole);
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.08, bevelEnabled: false, curveSegments: 8 });
  SIGN_PLATE_GEO_CACHE.set(plate, geo);
  SHARED_GEO.add(geo);
  return geo;
}

/**
 * The orientation of the sign on the side plate whose outward normal is `+y * side`.
 *
 * Built as an explicit BASIS rather than an `Euler`: a plane's texture "right" is its +x, so the
 * only basis that reads un-mirrored from outside is `x = y × n` with `n` the outward normal and
 * `y` vertical — right-handed by construction (det +1) on both sides, which an Euler triple
 * cannot express without flipping one axis. Fig 12-10: mirrored text is NOT OK.
 *
 * Exported for the RENDER lane, which checks the BASIS (outward, upright, determinant +1) rather
 * than a rotation triple — a mirrored sign is a rule violation the old spelling made invisible.
 */
export function bbRobotSignOrientation(side: 1 | -1): THREE.Quaternion {
  const n = new THREE.Vector3(0, side, 0);
  const up = new THREE.Vector3(0, 0, 1);
  const right = new THREE.Vector3().crossVectors(up, n);
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, up, n));
}

// ⚠️ THE GROUP'S REBUILD KEY IS `bbSpecKey` (`../specKey.ts`), NOT A COPY OF IT HERE. This
// file used to carry its own `specKey`, and the saved-robot THUMBNAIL cache in the main chunk
// needs the same answer without loading this chunk at all — two copies is the exact way a
// thumbnail ends up showing the previous build. (The local copy also left `drivetrain` out, so
// swapping mecanum for tank never rebuilt the wheels.)

/**
 * THE INTAKE, one assembly per mounted edge: a stage on two swinging arms, the roller in it, and behind
 * it on the same line the gearmotor and the second stage that passes an element up into the body. Where
 * everything stands, and how it moves, is `renderIntakeLay.ts`. This file draws Low's and Medium's plain
 * shapes of it (one painted mesh per part that moves on its own) and poses it; High's own geometry is
 * `kitIntake.ts`, in the bay's chunk, swapped into the same nodes.
 */

/** the drawn frame's fixed intake plates as keep-outs for the chassis dressing: the pivot plates and
 *  what stands on them, just inside the frame's face */
function intakeArmKeepOuts(spec: RobotSpec): BbKeepOut[] {
  if (spec.imported) return [];
  return bbMouths(spec).flatMap((m) => {
    const L = bbIntakeLay(spec, m);
    const f = bbMouthFrame(m, spec.length / 2, spec.width / 2);
    const c = Math.round(Math.cos(f.rot));
    const s = Math.round(Math.sin(f.rot));
    return ([1, -1] as const).map((q): BbKeepOut => {
      const u0 = L.rail + (L.end ? -4.2 : -2.8);
      const u = (u0 + L.rail) / 2;
      const v = q * (L.half - (Y_LUG[0] + Y_MOTOR[1]) / 2);
      const hu = (L.rail - u0) / 2;
      const hv = (Y_MOTOR[1] - Y_LUG[0]) / 2;
      return { what: 'intakeArm', cx: f.ox + u * c - v * s, cy: f.oy + u * s + v * c, hx: c ? hu : hv, hy: c ? hv : hu, z0: BB_DECK_Z, z1: L.pz + 0.9 };
    });
  });
}

/** ONE drawn roller: its node, turned about its own shaft */
interface BbRoller {
  hub: THREE.Object3D;
  phase: number;
}

/** ONE mouth's stage: the node that swings, and the NECTAR bar it carries */
export interface BbIntakeStage {
  node: THREE.Group;
  lay: BbIntakeLay;
  bar: { node: THREE.Group; pinion: THREE.Group; up: number; down: number } | null;
}

/** ONE side-roller wheel (`siderollers`), turned about its own upright axis. `sign` is which way, so
 *  the pair draws a POLLEN in rather than fighting each other. */
interface BbSideRoller {
  mesh: THREE.Object3D;
  sign: 1 | -1;
  phase: number;
}

/** the pivot's DEPLOYED rotation about the mouth's own y-axis (rad): level (π/2 off the
 *  folded-vertical rest, built along local +z) plus the deployed tilt below it. FOLDED is
 *  rotation 0. */
const BB_RAMP_DEPLOYED_ROT = Math.PI / 2 + BB_RAMP_ANGLE;

/** a point of the DEPLOYED ramp (`u` past the tip line, `z` off the tiles) in the pivot's own frame,
 *  which is the folded pose: the deployed swing, undone */
export function bbRampLocal(u: number, z: number): [number, number] {
  const dx = u + BB_RAMP_PIVOT_BACK;
  const dz = z - BB_RAMP_PIVOT_Z;
  const c = Math.cos(BB_RAMP_DEPLOYED_ROT);
  const s = Math.sin(BB_RAMP_DEPLOYED_ROT);
  return [dx * c - dz * s, dx * s + dz * c];
}

/** a plate drawn in (x, z) and extruded across the mouth, centred on `y` */
export function extrudeY(pts: readonly (readonly [number, number])[], t: number, y: number, c = 0, holes: readonly (readonly (readonly [number, number])[])[] = []): THREE.BufferGeometry {
  const path = <T extends THREE.Path>(p: T, q: readonly (readonly [number, number])[]): T => {
    q.forEach(([a, b], i) => void (i ? p.lineTo(a, b) : p.moveTo(a, b)));
    p.closePath();
    return p;
  };
  const shape = path(new THREE.Shape(), pts);
  for (const h of holes) shape.holes.push(path(new THREE.Path(), h));
  return plateExtrude(shape, t, c).rotateX(Math.PI / 2).translate(0, y + t / 2, 0);
}

/** a loop round two circles in the (x, z) plane: a belt over its pulleys, as one solid */
export function beltLoop(x0: number, z0: number, r0: number, x1: number, z1: number, r1: number, n: number): [number, number][] {
  const d = Math.hypot(x1 - x0, z1 - z0);
  const a = Math.atan2(z1 - z0, x1 - x0);
  const off = Math.acos((r0 - r1) / d);
  const out: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const t = a + off + ((2 * Math.PI - 2 * off) * i) / n;
    out.push([x0 + r0 * Math.cos(t), z0 + r0 * Math.sin(t)]);
  }
  for (let i = 0; i <= n; i++) {
    const t = a - off + (2 * off * i) / n;
    out.push([x1 + r1 * Math.cos(t), z1 + r1 * Math.sin(t)]);
  }
  return out;
}

/** a round bar across the mouth, or an upright one */
function roundBar(r: number, len: number, seg: number, x: number, y: number, z: number, up = false, open = false): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(r, r, len, seg, 1, open);
  if (up) g.rotateX(Math.PI / 2);
  return g.translate(x, y, z);
}

function smoothstep01(t: number): number {
  return t * t * (3 - 2 * t);
}

/** an angle folded into (−π, π]. Any bearing DIFFERENCE that is going to be slewed has to go
 *  through this first, or a target 1° the other side of the wrap slews the long way round. */
function wrapPi(a: number): number {
  return ((a + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
}

/** `d`, limited to ±`max` — the one step of a rate limiter, in whatever unit `d` is in. */
function clampAbs(d: number, max: number): number {
  return d > max ? max : d < -max ? -max : d;
}

/** the back edge of the ramp's sheet, in the DEPLOYED frame (`bbRampLocal`): it turns down toward the
 *  tiles, so an element runs off it into the mouth */
export const BB_RAMP_TAIL: readonly [number, number] = [0.5, 0.26];

/** where a pivot plate is bolted: back along the body's side plate, or to its face on a flank */
export function bbLugOutline(L: BbIntakeLay, q: 1 | -1, n: number): [number, number][] {
  const back = L.rail + (L.bare ? 0.02 : L.end ? -4.1 : -2.78);
  const p: [number, number][] = [[back, L.end ? 4.9 : 5], [back, L.pz + 0.45]];
  const disc = (x: number, z: number, r: number): void => {
    for (let i = 0; i < n; i++) p.push([x + r * Math.cos((2 * Math.PI * i) / n), z + r * Math.sin((2 * Math.PI * i) / n)]);
  };
  disc(L.px, L.pz, 0.48);
  if (L.swing === 'ramp') disc(L.rx, L.rz, 0.34);
  if (L.swing === 'ramp' && q > 0 && L.rsUp) p.push([L.rsx - 0.3, 6.5], [L.rsx + 0.3, 6.5]);
  return hull(p);
}

/** the curved guides low at the mouth's corners, inside the frame: from the wheel pod in to the feed */
export function bbGuide(L: BbIntakeLay, q: 1 | -1, n: number): [number, number][] {
  const a: [number, number] = [L.rail - 0.12, L.half - 2.8];
  const b: [number, number] = [L.rail - 1.95, 2.3];
  const k: [number, number] = [L.rail - 1.75, L.half - 3.1];
  const at = (t: number, off: number): [number, number] => {
    const x = (1 - t) ** 2 * a[0] + 2 * t * (1 - t) * k[0] + t * t * b[0];
    const y = (1 - t) ** 2 * a[1] + 2 * t * (1 - t) * k[1] + t * t * b[1];
    const dx = 2 * (1 - t) * (k[0] - a[0]) + 2 * t * (b[0] - k[0]);
    const dy = 2 * (1 - t) * (k[1] - a[1]) + 2 * t * (b[1] - k[1]);
    const l = Math.hypot(dx, dy);
    return [x + (dy / l) * off, q * (y - (dx / l) * off)];
  };
  const run = (off: number): [number, number][] => Array.from({ length: n + 1 }, (_, i) => at(i / n, off));
  const p = [...run(0), ...run(0.14).reverse()];
  return q > 0 ? p : p.reverse();
}
/** the guides' height band */
export const BB_GUIDE_Z: readonly [number, number] = [0.6, 2.6];

/** a servo's box (x0, x1, z0, z1) round its shaft at (x, z), lying back from it or standing up */
export function servoBox(x: number, z: number, up: boolean, l: number = SERVO.l): [number, number, number, number] {
  const near = l / 2 - SERVO.off;
  return up ? [x - SERVO.w / 2, x + SERVO.w / 2, z - near, z + l - near] : [x + near - l, x + near, z - SERVO.w / 2, z + SERVO.w / 2];
}

/**
 * Built in the MOUTH's own frame (`bbMouthFrame`: origin at the mouth's inner edge, +x OUTWARD,
 * +y along the edge), so no flank intake can be drawn where a front one acts. The reach is `bbMouths`,
 * the sim's own capture area, never a literal. Built DEPLOYED, the pose the builder shows.
 */
/* EXPORTED for the RENDER lane, which measures it against `bbMouths` on the real group. It cannot
 * go through `buildRobotGroup`: the sign is a canvas texture and the lane has no DOM. */
/**
 * THE COLOUR OF A ROBOT'S 3D-PRINTED PARTS: its accent or chassis colour when the player has picked one,
 * else its alliance's, which is what most teams print in. Aluminium, rubber and electronics never take it.
 */
export function printTint(spec: RobotSpec, alliance: Alliance): string {
  const c = clampCosmetics(spec);
  if (c.accent !== 'match' || c.chassisColor !== 'default') return accentFill(c.accent, spec.chassisColor);
  return PRINT_OF[alliance];
}
const PRINT_OF: Record<Alliance, string> = { red: '#b81f2b', blue: '#1450a8' };
/** a PRINTED part: one material on all of them, and a flag to find them by */
export function bbPrinted(m: THREE.Mesh, tint: string, name: string): THREE.Mesh {
  m.material = solidMat(tint, 0.6, 0);
  m.name = name;
  m.userData.printed = true;
  return cast(m, 'nylon');
}

export function buildIntake(
  spec: RobotSpec,
  /** the cosmetic accent (`accentFill`): the printed parts (hubs, guides, guard, the ramp's sheet) */
  accent: string = SWEEPER,
  /** the robot's detail level (`ROBOT_LOD`) */
  detail: BbWheelDetail = 'high',
): {
  nodes: THREE.Object3D[];
  rollers: BbRoller[];
  sideRollers: BbSideRoller[];
  rampPivots: THREE.Group[];
  stages: BbIntakeStage[];
} {
  const rubber = solidMat(INTAKE_RUBBER, 0.85, 0);
  const print = sheetTint(accent);
  const alu = solidMat(ALU, 0.45, 0.35);
  const nodes: THREE.Object3D[] = [];
  const rollers: BbRoller[] = [];
  const sideRollers: BbSideRoller[] = [];
  const rampPivots: THREE.Group[] = [];
  const stages: BbIntakeStage[] = [];
  const hl = spec.length / 2;
  const hw = spec.width / 2;
  for (const m of bbMouths(spec)) {
    const f = bbMouthFrame(m, hl, hw);
    const L = bbIntakeLay(spec, m);
    const key = `${detail}|${print}|${JSON.stringify(L)}`;
    const g = new THREE.Group();
    g.name = `robot:intake:${m.edge}`;
    g.position.set(f.ox, f.oy, 0);
    g.rotation.z = f.rot;
    g.userData.lay = L;
    g.userData.tint = print;
    const add = (name: string, parts: () => THREE.BufferGeometry[], mat: THREE.Material, family: RobotFamily, to: THREE.Object3D = g): THREE.Mesh => {
      const mesh = cast(new THREE.Mesh(framePart(`intake:${name}|${key}`, parts), mat), family);
      mesh.name = `robot:intake:${name}:${m.edge}`;
      to.add(mesh);
      return mesh;
    };
    /** a node of `parent` that turns about a point of the mouth's frame */
    const node = (name: string, x: number, z: number, parent: THREE.Object3D = g): THREE.Group => {
      const n = new THREE.Group();
      n.name = `robot:${name}:${m.edge}`;
      n.position.set(x, 0, z);
      if (parent !== g) n.position.sub(parent.position);
      parent.add(n);
      return n;
    };
    const mid = (p: readonly [number, number]): number => (p[0] + p[1]) / 2;
    const wide = (p: readonly [number, number]): number => p[1] - p[0];

    // ── WHAT IS BOLTED TO THE ROBOT: the two pivot plates, the gearmotor on the pivot line, the servo
    // that swings the stage, and the guides at the mouth's corners
    add('fixed', () => {
      const p = ([1, -1] as const).map((q) => paint(extrudeY(bbLugOutline(L, q, 6), wide(Y_LUG), q * (L.half - mid(Y_LUG))), ALU));
      const servo = (x: number, z: number, q: 1 | -1, up: boolean): void => {
        const [x0, x1, z0, z1] = servoBox(x, z, up);
        p.push(paint(new THREE.BoxGeometry(x1 - x0, SERVO.h, z1 - z0).translate((x0 + x1) / 2, q * (L.half - Y_ARM[1] - 0.12 - SERVO.h / 2), (z0 + z1) / 2), SWEEPER));
      };
      if (L.motor) p.push(paint(roundBar(BB_DRIVE_MOTOR.canR, BB_DRIVE_MOTOR.len, 10, L.px, L.half - Y_MOTOR[1] - BB_DRIVE_MOTOR.len / 2, L.pz), MOTOR));
      if (L.servo) servo(L.px, L.pz, -1, false);
      if (L.swing === 'ramp' && !L.bare) servo(L.rsx, L.rsz, 1, L.rsUp);
      return p;
    }, mixMat(), 'nylon');
    // THE PRINTED PARTS are meshes of their own in one material (`bbPrinted`): the guides, the guard sheet
    // and the wheels' hubs
    const printed = (name: string, parts: () => THREE.BufferGeometry[], to: THREE.Object3D = g): THREE.Mesh => bbPrinted(add(name, parts, rubber, 'nylon', to), print, `robot:intake:${name}:${m.edge}`);
    if (L.end && !L.bare)
      printed('guides', () => ([1, -1] as const).map((q) => {
        const s = new THREE.Shape();
        bbGuide(L, q, 4).forEach(([a, b], i) => void (i ? s.lineTo(a, b) : s.moveTo(a, b)));
        s.closePath();
        return new THREE.ExtrudeGeometry(s, { depth: BB_GUIDE_Z[1] - BB_GUIDE_Z[0], bevelEnabled: false }).translate(0, 0, BB_GUIDE_Z[0]);
      }));

    // ── THE SECOND STAGE, on the pivot line: small gecko wheels over the body's feed
    if (L.feed) {
      const F = L.feed;
      const t = node('transfer', L.px, L.pz);
      add('transfer', () => [...F.y.map((y) => roundBar(STAGE2_R, 0.63, 10, 0, y, 0)), roundBar(0.16, F.y1 - F.y0, 5, 0, (F.y0 + F.y1) / 2, 0)], rubber, 'rubber', t);
      rollers.push({ hub: t, phase: 0 });
    }

    // ── THE STAGE: the side arms, the flat bar or the guard sheet, and the belts to the roller
    const stage = node('stage', L.px, L.pz);
    add('stage', () => {
      const p = [1, -1].map((q) => paint(extrudeY(armOutline(L, 6), wide(Y_ARM), q * (L.half - mid(Y_ARM))), ALU));
      const inner = 2 * (L.half - Y_ARM[1]);
      if (L.bar) p.push(paint(new THREE.BoxGeometry(0.12, inner + 2 * wide(Y_ARM), L.bar.z1 - L.bar.z0).translate(L.bar.x - 0.06, 0, (L.bar.z0 + L.bar.z1) / 2), ALU));
      p.push(paint(roundBar(0.16, 2 * (L.half - Y_ARM[0]), 5, L.ax, 0, L.az), ALU));
      if (L.mid) p.push(paint(roundBar(0.16, 2 * (L.half - Y_ARM[0]), 5, L.mid.x, 0, L.mid.z), ALU));
      if (L.motor) p.push(paint(extrudeY(beltLoop(L.px, L.pz, 0.3, L.ax, L.az, 0.3, 2), wide(Y_BELT), L.half - mid(Y_BELT)), SWEEPER));
      if (L.feed) p.push(paint(extrudeY(beltLoop(L.px, L.pz, 0.32, L.ax, L.az, 0.32, 2), 0.2, L.belt), SWEEPER));
      if (L.swing === 'bar') p.push(paint(new THREE.BoxGeometry(SERVO.l, SERVO.h, SERVO.w).translate(-SERVO.off, 0, 0).rotateY(-Math.atan2(L.az - L.pz, L.ax - L.px)).translate(barServo(L)[0], Y_ARM[1] + 0.12 + SERVO.h / 2 - L.half, barServo(L)[1]), SWEEPER));
      return p.map((q) => q.translate(-L.px, 0, -L.pz));
    }, mixMat(), 'nylon', stage);
    if (L.guard) printed('guard', () => [extrudeY(guardSection(L, 5), 2 * (L.half - Y_ARM[1]), 0).translate(-L.px, 0, -L.pz)], stage);
    const roll = node('sweeper', L.ax, L.az, stage);
    add('roller', () => L.wheels.filter((w) => !w.vec).map((w) => roundBar(L.r, w.w, 12, 0, w.y, 0)), rubber, 'rubber', roll);
    // on Low a vector wheel is an eight-sided tan drum between two printed discs
    if (!L.mixed) add('vectors', () => L.wheels.filter((w) => w.vec).map((w) => roundBar(L.r, w.w - 0.2, 8, 0, w.y, 0)), solidMat(TUBING, 0.8, 0), 'rubber', roll);
    printed('hubs', () => L.wheels.map((w) => (w.vec ? roundBar(L.r - 0.12, w.w, 8, 0, w.y, 0) : roundBar(L.mixed ? 0.75 : 0.5, w.w + 0.08, 8, 0, w.y, 0))), roll).castShadow = false;
    rollers.push({ hub: roll, phase: 0 });
    if (L.mid) {
      const M = L.mid;
      const t = node('midroller', M.x, M.z, stage);
      add('mid', () => {
        const p: THREE.BufferGeometry[] = [];
        for (const y of tubeStations(L)) for (let i = 0; i < 3; i++) p.push(paint(new THREE.BoxGeometry(0.2, 0.2, 2 * M.r).rotateY((i * Math.PI) / 3).translate(0, y, 0), TUBING));
        return p;
      }, mixMat(), 'nylon', t);
      rollers.push({ hub: t, phase: 0 });
    }

    // ── SIDE ROLLERS: an upright compliant wheel at each end of the mouth, hung under a plate bolted to
    // the arm, on the shaft of its own flat motor. Nothing is under it, beside it or in front of it
    // (owner, 2026-09-21: "It cant be covered fully because it needs to actually touch the balls").
    // They ride on the stage, so they fold up with it
    if (L.side) {
      const wheelX = L.tip + BB_SIDE_ROLLER_OUT;
      const wheelV = bbSideRollerOffsets(spec, mouthAxes(m, hl, hw));
      const z1 = BB_SIDE_ROLLER_Z + BB_SIDE_ROLLER_H / 2;
      const zp = BB3_MOUTH_SLOT_Z - BB_SIDE_ROLLER_PLATE_T;
      const at = `|${wheelV.map((v) => v.toFixed(3)).join(':')}`;
      add(`mounts${at}`, () => [1, -1].map((q, i) => {
        const y = q * wheelV[i];
        const s = new THREE.Shape();
        bbSideRollerMount(L.tip, wheelX, y, q * (L.half - BB_INTAKE_ARM_INSET)).forEach(([a, b], j) => void (j ? s.lineTo(a, b) : s.moveTo(a, b)));
        s.closePath();
        return new THREE.ExtrudeGeometry(s, { depth: BB_SIDE_ROLLER_PLATE_T, bevelEnabled: false }).translate(-L.px, 0, zp - L.pz);
      }), alu, 'alu', stage).name = `robot:sideroller:mount:${m.edge}`;
      add(`motors${at}`, () => [1, -1].flatMap((q, i) => [
        roundBar(BB_SIDE_ROLLER_BOSS_R - 0.05, zp - z1 - BB_ROLLER_CLEAR, 10, wheelX, q * wheelV[i], (zp + z1 + BB_ROLLER_CLEAR) / 2, true),
        roundBar(0.2, 0.3, 6, wheelX, q * wheelV[i], z1, true),
      ].map((b) => b.translate(-L.px, 0, -L.pz))), solidMat(MOTOR, 0.55, 0.3), 'dark', stage).name = `robot:sideroller:motor:${m.edge}`;
      for (const q of [1, -1] as const) {
        const wheel = new THREE.Group();
        wheel.name = `robot:sideroller:${m.edge}:${q === 1 ? 'l' : 'r'}`;
        // 16 sides, one of them's corner on each axis: the drawn wheel reaches as far as the solid one
        const tread = cast(new THREE.Mesh(framePart('sideTread', () => [roundBar(BB_SIDE_ROLLER_R, BB_SIDE_ROLLER_H, 16, 0, 0, 0, true)]), rubber), 'rubber');
        wheel.add(tread);
        wheel.position.set(wheelX - L.px, q * wheelV[q === 1 ? 0 : 1], BB_SIDE_ROLLER_Z - L.pz);
        stage.add(wheel);
        // FUNNEL INWARD: the wheel's leading face carries an oncoming POLLEN toward the centreline
        sideRollers.push({ mesh: wheel, sign: (-q) as 1 | -1, phase: 0 });
      }
    }

    // ── THE FLOWER RAMP: one sheet across the mouth in the robot's accent, on two thin arms that
    // swing about a stud in each pivot plate, outboard of it. Built in the PIVOT's own frame, FOLDED:
    // `sync` turns the node to `BB_RAMP_DEPLOYED_ROT`. The sheet's flat is the sim's blade (`BB_RAMP_IN`
    // to `BB_RAMP_OUT`, `BB_RAMP_FLOOR_Z` to `BB_RAMP_DECK_Z`, `±bbRampSheetHalf`).
    if (L.swing === 'ramp') {
      const pivot = node('ramp', L.rx, L.rz);
      pivot.rotation.y = pivot.userData.lean = L.lean;
      rampPivots.push(pivot);
      const T = BB_RAMP_TAIL;
      const loc = (q: readonly (readonly [number, number])[]): [number, number][] => q.map(([u, z]) => bbRampLocal(u, z));
      const sheet = add('sheet', () => [
        extrudeY(loc([[BB_RAMP_OUT, BB_RAMP_FLOOR_Z], [BB_RAMP_OUT, BB_RAMP_DECK_Z], [BB_RAMP_IN, BB_RAMP_DECK_Z], T, [T[0] + 0.06, T[1] - 0.05], [BB_RAMP_IN, BB_RAMP_FLOOR_Z]]), 2 * bbRampSheetHalf(L.half), 0),
      ], solidMat(print, 0.42, 0), 'fill', pivot);
      sheet.name = `robot:ramp:sheet:${m.edge}`;
      add('arms', () => ([1, -1] as const).flatMap((q) => bbRampArm(L.half, q)), alu, 'alu', pivot).name = `robot:ramp:arms:${m.edge}`;
    }

    // ── THE NECTAR BAR (`nectarReject.ts`): a round bar on two arms that turn on the roller's shaft, over
    // the front of the wheels, swung by `sync` between parked and `down`, where its underside is 3.0 in
    // up, just past the tip line: over a POLLEN's 2.8-in top, into a NECTAR's 3.6
    let bar: BbIntakeStage['bar'] = null;
    if (L.swing === 'bar') {
      const pivot = node('nectarbar', L.ax, L.az, stage);
      const B = nectarBar(L);
      add('bar', () => [
        roundBar(BAR_R, 2 * (L.half - Y_BAR_ARM[0]), 8, B.len, 0, 0),
        ...[1, -1].map((q) => extrudeY(bbBarArm(B.len), wide(Y_BAR_ARM), q * (L.half - mid(Y_BAR_ARM)))),
      ], alu, 'alu', pivot).name = `robot:nectarbar:bar:${m.edge}`;
      // R_y(θ) carries local +x to (cos θ, 0, −sin θ)
      bar = { node: pivot, pinion: node('barpinion', ...barServo(L), stage), up: -B.up, down: -B.down };
      pivot.rotation.y = bar.up;
    }
    stages.push({ node: stage, lay: L, bar });
    nodes.push(g);
  }
  return { nodes, rollers, sideRollers, rampPivots, stages };
}

/** the guard sheet's section round the roller: `n` steps of its arc, inside and out */
export function guardSection(L: BbIntakeLay, n: number): [number, number][] {
  const [a0, a1] = L.guard!;
  const at = (r: number, i: number): [number, number] => {
    const a = a0 + ((a1 - a0) * i) / n;
    return [L.ax + r * Math.cos(a), L.az + r * Math.sin(a)];
  };
  const run = (r: number): [number, number][] => Array.from({ length: n + 1 }, (_, i) => at(r, i));
  return [...run(L.r + GUARD_GAP + GUARD_SHEET_T), ...run(L.r + GUARD_GAP).reverse()];
}
/** where the flexible tubes stand along the shaft between the two rollers, clear of the belts */
export function tubeStations(L: BbIntakeLay): number[] {
  const lo = L.belt + 0.55;
  const hi = L.span - 0.4;
  const n = Math.max(3, Math.round((hi - lo) / 1.7));
  return Array.from({ length: n + 1 }, (_, i) => lo + ((hi - lo) * i) / n);
}
/** surgical tubing */
export const TUBING = '#b48a52';

/** a printed part: the accent, and on a near-black robot a smoke grey, so the ramp is not lost on the floor */
function sheetTint(accent: string): string {
  const c = new THREE.Color(accent);
  const k = Math.max(0, 0.06 - (c.r + c.g + c.b) / 3) / 0.06;
  return k > 0 ? `#${c.lerp(new THREE.Color('#5d6875'), 0.8 * k).getHexString()}` : accent;
}
/** compliant rubber: charcoal, whatever the accent */
const INTAKE_RUBBER = '#3c4148';
/** the ramp's swing arm: its thickness, and its centre off the mouth's edge */
export const BB_SWING_ARM_T = 0.12;
export const BB_SWING_ARM_Y = 0.09;
/** the ramp sheet's half-width: the sim's blade's own (`sim3d/bodies.ts` `rampRailY`) */
export function bbRampSheetHalf(half: number): number {
  return half - BB_INTAKE_ARM_INSET - INTAKE_RAIL_T - 0.15;
}
/** the side rail that holds the sheet's edge along its whole length, in the deployed frame: taller where
 *  the arm is bolted to it */
const RAMP_RAIL: readonly [number, number][] = [[BB_RAMP_TAIL[0], 0.2], [BB_RAMP_IN, BB_RAMP_FLOOR_Z], [BB_RAMP_OUT, BB_RAMP_FLOOR_Z], [BB_RAMP_OUT - 0.08, 0.66], [2.75, 1], [1.95, 1], [1.3, 0.72], [BB_RAMP_TAIL[0] - 0.02, 0.52]];
/**
 * one side of the ramp, in the pivot's folded frame: a flat arm from its hub, outboard of everything,
 * stepped forward below a turret's head (which turns over the mouth's corner), the side rail inboard of
 * it, and two standoffs between them. The feet are over 5.5 in from the pivot, past the reach of the
 * stage as it folds up behind the ramp.
 */
export function bbRampArm(half: number, q: 1 | -1, c = 0, holes: readonly (readonly (readonly [number, number])[])[] = []): THREE.BufferGeometry[] {
  const yo = half - BB_SWING_ARM_Y;
  const yi = bbRampSheetHalf(half) + BB_SWING_ARM_T / 2;
  return [
    extrudeY(bbRampArmOutline(), BB_SWING_ARM_T, q * yo, c, holes),
    extrudeY(RAMP_RAIL.map(([u, z]) => bbRampLocal(u, z)), BB_SWING_ARM_T, q * yi, c),
    ...BB_RAMP_STANDOFFS.map((a) => roundBar(0.13, yo - yi - BB_SWING_ARM_T, 6, a[0], (q * (yo + yi)) / 2, a[1], false, true)),
  ];
}
export const BB_RAMP_STANDOFFS: readonly [number, number][] = [[0.66, 5.62], [0.36, 5.98]];
/** the arm's outline in the folded frame, counter-clockwise */
export function bbRampArmOutline(): [number, number][] {
  return [[-0.3, -0.3], [0.3, -0.3], [1, 0.6], [0.98, 5.55], [0.62, 6.2], [0.2, 6.2], [0.42, 5.4], [0.5, 0.85], [-0.3, 0.3]];
}

/** the NECTAR bar's arm, in its pivot's frame: from a hub on the roller's shaft out to the bar */
export function bbBarArm(len: number): [number, number][] {
  return [[-0.36, -0.3], [0.3, -0.36], [len, -0.2], [len + 0.18, 0], [len, 0.2], [0.3, 0.36], [-0.36, 0.3]];
}

// ─────────────────────────────────────────────────────────────────────────────
// THE HOODED FLYWHEEL — AND EVERY DIMENSION IN IT COMES OUT OF `config.ts`
//
// ⚠️ **THIS SECTION USED TO OWN THE SHOOTER'S DIMENSION CHAIN PRIVATELY, AND THAT IS WHY IT TOOK
// SIX PASSES.** The flywheel radius, the hood radius, the side-plate profile and the muzzle
// height were local `const`s in this file; the sim owned `BB_LAUNCH_Z0`. Two numbers, two owners,
// and every round of feedback moved one of them to answer the last complaint — so the picture and
// the physics agreed at ONE elevation and nowhere else, and the next look found the next
// disagreement.
//
// The chain lives in `config.ts` now and `bbMuzzleLocal` (`robot.ts`) is the ONE function that
// turns an elevation into a release; both are IMPORTED at the top of this file. **Nothing below
// re-derives a length the sim also knows.** What is still declared here is what exists only in
// the picture — material thicknesses, the belt, the pulleys — and even those are derived wherever
// the chain already fixes them.
//
// THE THREE NODES, AND THE TWO FRAMES THEY MAKE:
//  · `bb-turret-head` (YAW) has its origin on the turret's ROTATION AXIS, at deck height. That is
//    the TURRET frame, and the turret plate — the one part centred on the axis — is built in it.
//  · `bb-turret-axle` (FIXED) hangs under it at `(axleX, 0, BB_TURRET_AXLE_Z)`. That is the AXLE
//    frame every θ in `config.ts` is measured in: +x the shot direction at rest, +z up, θ CCW
//    from +x, the exit at θ = 90° and the feed pinch at θ = 180°.
//  · `bb-turret-pitch` (ELEVATION) sits at the axle node's own origin and carries the hood arc and
//    its two arms and NOTHING ELSE — the flywheel, both side plates, the braces, the motor, the
//    belt and the feed throat are all on the fixed node, so no number can make them move.
//
// ⚠️ **THE AXLE NODE IS NEW, AND IT IS THE OWNER'S SECOND ITEM OF 2026-09-19**: "the flywheel
// should come forward more so that the location where the balls contact the flywheel initially as
// it comes up is roughly in the center of the turret". The axle used to sit ON the rotation axis,
// which meant the element had to be fed in from somewhere off to the back. It is fed THROUGH THE
// RING BEARING now, straight up the rotation axis, and the wheel moved forward by `axleX` to meet
// it there.
// ─────────────────────────────────────────────────────────────────────────────

/**
 * the flywheel as DRAWN: **ONE compliant wheel, centred on the channel.**
 *
 * ⚠️ **OWNER, 2026-09-19: "the flywheel on the shooter looks like there are two wheels stacked
 * next to each other. there should just be one in the center."** It was exactly that — two
 * 0.9-in wheels at y = ±0.7 with a 0.5-in gap between them, a stack 2.3 in wide in a 3.1-in
 * channel, which from any angle reads as two discs and leaves no shaft showing. There was no
 * seam and no groove to fix: the cause was two meshes, and one mesh is the fix.
 *
 * The RADIUS and the axle are the sim's (72 mm, `BB_FLYWHEEL_D_MM`, and `BbHeadDims.axleX`) and
 * nothing here may touch them. The WIDTH is the picture's, and it is DERIVED: half an element
 * diameter, i.e. one element RADIUS, which is 1.40 in on a POLLEN head and 1.80 on a NECTAR one.
 * That grips the middle half of the ball it pinches — a real FTC shooter's single compliant wheel
 * — and leaves `(plateGap − w) / 2` of bare shaft to each side plate (0.85 and 1.05), so the
 * through-axle and its spacers are visible rather than buried in tyre.
 */
const BB_FLYWHEEL_W_FRAC = 0.5;
/** the wheel's HUB, as a fraction of its radius: the boss the shaft keys into, drawn so the tyre
 *  reads as a tyre on a hub and not as a solid puck. */
const BB_FLYWHEEL_HUB_FRAC = 0.42;
/** the spacer collars either side of the wheel, which are what keep it centred on the shaft. */
const BB_FLYWHEEL_SPACER_R = 0.38;

/** the two pulleys and the belt between them. The SITE of the motor is `BbHeadDims.motorR`
 * (derived, in `config.ts`); the pulley radii and the belt section are the picture's. APPROX. */
const BB_FW_PULLEY_R = 0.68;
const BB_MOTOR_PULLEY_R = 0.54;
const BB_BELT_T = 0.16;
const BB_BELT_W = 0.35;
/**
 * ⚠️ **THE BELT RUNS OUTBOARD OF A SIDE PLATE, AND IT HAS TO.** It used to run in the flywheel's
 * own centre gap, which worked while the motor sat in front of the wheel. The motor is BEHIND the
 * hood now (owner item a), and the hood's shell — a disc of radius `hoodR + BB_HOOD_T` sweeping
 * from θ = 90° to 202° — lies across every straight line from the axle to it. So the flywheel
 * axle carries its pulley OUTSIDE the plate, the motor's shaft reaches out to meet it, and the
 * belt runs down the plate's outer face, which is where an FTC shooter's belt usually is anyway.
 * This is how far outboard of that face it sits.
 */
const BB_BELT_CLEAR = 0.25;

/** the AXLE-FRAME angle of the hood's exit lip: straight up over the wheel, at every pitch,
 * because the hood's own frame elevates with it. */
const TH_EXIT = Math.PI / 2;

/**
 * THE FIXED SIDE PLATE'S OUTER BOUNDARY at one axle-frame angle — FIVE HALF-PLANES, and nothing
 * else. The plate is CONVEX and the axle is inside it, so one radius per angle is the whole shape:
 *
 *     r(θ) = min( BB_SIDE_PLATE_TOP_Z    / sin θ   (sin θ > 0),
 *                 BB_SIDE_PLATE_BOTTOM_Z / sin θ   (sin θ < 0),
 *                 BB_SIDE_PLATE_FRONT_X  / cos θ   (cos θ > 0),
 *                 H.sideRearX            / cos θ   (cos θ < 0),
 *                 c_undercut             / (n · u) (n · u < 0) )
 *
 * A flat TOP at the outgoing corridor's ceiling, a flat FRONT past the standoffs, a flat BOTTOM on
 * the turret plate, a flat REAR at the motor's mount station, and the UNDERCUT that takes the
 * bottom up from the back of the feed wall into the motor boss. On a 17-in chassis it is 21.4 sq
 * in of plate (NECTAR 23.5). `sideRearX` and the undercut's offset are the per-head terms.
 *
 * ── ⚠️ ONE PLATE, MOTOR MOUNT TO AXLE TO STANDOFFS ───────────────────────────────────────────
 * Owner, 2026-09-21: "the plate in the back that mounts the motor and the plate that retains the
 * flywheel should be the same plate." The rear used to be closed by an ARC at `hoodR` — the plate
 * stopped 0.63 in short of the feed wall's own back face — and the motor hung off two EARS carried
 * by that wall, a 1.47 × 0.22-in slab in the side plate's exact plane. Two pieces per side, a
 * perpendicular piece between them, and a step you could see. The arc is gone: past the wheel the
 * profile is a straight top and a straight underside meeting a straight rear edge.
 *
 * The rear edge is at `sideRearX`, which is where the TURRET plate already ended (`plateBackX` —
 * both are the motor's mount station), so the head's rear-most extent is unchanged and no slew
 * envelope moved. The UNDERCUT is not a taste line either: it is the common tangent through the
 * bottom flat at the feed wall's back face and around the motor's can plus `BB_MOTOR_MOUNT_RIM`,
 * so the plate is full depth wherever it stands on the turret plate and carries the feed, then
 * tapers into a mount that keeps one rim of material around the can everywhere. Its normal is the
 * SAME on both heads — the wall-to-motor offset is `BB_TURRET_MOTOR_GAP + BB_TURRET_MOTOR_R`
 * whatever the element is — so the rake is one angle, 38.9°, and only the offset differs.
 *
 * ── ⚠️ A FIXED PLATE MUST NOT BE SIZED TO A PART THAT MOVES AWAY FROM IT ─────────────────────
 * Two passes tried to answer "the hood floats 3 in above anything fixed" by GROWING this plate up
 * to the hood — first a 22° relief ramp and a 64° arc (a teardrop with a hump over the feed), then
 * an exit cut and a raked tail (cleaner, still wrong). Both are the same mistake, and the 80° pose
 * is where it shows: the hood swings down behind the wheel and leaves two bare fins standing at
 * `hoodR` with nothing on top of them. The owner said so twice — "the arc in the parallel plates
 * reaches too high", then "the shooter parallel plates became ugly. remember that the arc does not
 * need to be big."
 *
 * **Nobody ever complained about the plate's HEIGHT after that.** What was wrong was never the
 * plate's top: it was that the hood hung off two 0.26-in spokes. The hood carries its own CHEEKS
 * instead — see `buildHoodNode` — and the thing that has to reach the hood is the thing that moves
 * with it. Reaching BACKWARD to the motor is a different axis and a different complaint: the top
 * cut did not move for it, and the ratchet on how high this profile reaches did not either.
 *
 * ⚠️ **AND THE WHEEL-TO-HOOD GAP IS NOT WHAT MOVED — IT NEVER IS.** That gap is one element
 * diameter less the compression; it is the channel the element travels up, and `bbMuzzleLocal` is
 * measured off it. Nothing about `hoodR`, the release, or any constant in `config.ts` changes for
 * a picture fix. What changes is how much PLATE is left, which `BB_SIDE_PLATE_TOP_Z` is the only
 * reader of: grep it — it appears in this file and in its own doc comment, never in `robot.ts`.
 */
/**
 * THE UNDERCUT, as a line `n · p = c` in the axle frame with the plate on the `n · p ≥ c` side.
 *
 * It runs from the bottom flat at the feed wall's own back face — the last station the plate has
 * to be full depth at, because that is where it stands on the turret plate and cheeks the feed —
 * tangent to the motor's can plus `BB_MOTOR_MOUNT_RIM`. Tangency is what makes it a mount rather
 * than a cut: one rim of material all the way round the can, at every x, without a second
 * constant to tune. `n` is head-independent (the wall-to-can offset is `GAP + MOTOR_R` on both
 * heads); only `c`, which is `n · P`, moves with the wall.
 */
function plateUndercut(H: BbHeadDims): { nx: number; nz: number; c: number } {
  const px = -(H.wallR + BB_FEED_WALL_T); // the wall's own back face, on the bottom flat
  const pz = BB_SIDE_PLATE_BOTTOM_Z;
  const dx = -H.motorR - px;
  const dz = -pz;
  const d = Math.hypot(dx, dz);
  const boss = BB_TURRET_MOTOR_R + BB_MOTOR_MOUNT_RIM;
  // rotate the unit vector P→C by −acos(boss/d): the normal that puts the can exactly `boss` above
  // the line, with the line through P
  const ca = boss / d;
  const sa = Math.sqrt(1 - ca * ca);
  const nx = (dx * ca + dz * sa) / d;
  const nz = (-dx * sa + dz * ca) / d;
  return { nx, nz, c: nx * px + nz * pz };
}

function sidePlateR(th: number, H: BbHeadDims): number {
  const st = Math.sin(th);
  const ct = Math.cos(th);
  let r = Infinity;
  if (st > 1e-9) r = Math.min(r, BB_SIDE_PLATE_TOP_Z / st);
  if (st < -1e-9) r = Math.min(r, BB_SIDE_PLATE_BOTTOM_Z / st);
  if (ct > 1e-9) r = Math.min(r, BB_SIDE_PLATE_FRONT_X / ct);
  if (ct < -1e-9) r = Math.min(r, H.sideRearX / ct);
  const u = plateUndercut(H);
  const nu = u.nx * ct + u.nz * st;
  if (nu < -1e-9) r = Math.min(r, u.c / nu);
  return r;
}

/**
 * The angles where the profile above CHANGES WHICH CONSTRAINT BINDS. Sampling alone rounds a
 * corner off; these go into the sample set so every corner is an exact vertex and every flat face
 * is genuinely flat rather than a 0.75° chord. Six of them now: the plate is a convex hexagon.
 */
function sidePlateCorners(H: BbHeadDims): number[] {
  const u = plateUndercut(H);
  // where the undercut meets the bottom flat, and where it meets the rear flat
  const cutBottomX = (u.c - u.nz * BB_SIDE_PLATE_BOTTOM_Z) / u.nx;
  const cutRearZ = (u.c - u.nx * H.sideRearX) / u.nz;
  return [
    Math.atan2(BB_SIDE_PLATE_TOP_Z, BB_SIDE_PLATE_FRONT_X), //                   front ↔ top
    Math.atan2(BB_SIDE_PLATE_TOP_Z, H.sideRearX), //                             top ↔ rear
    Math.PI * 2 + Math.atan2(cutRearZ, H.sideRearX), //                          rear ↔ undercut
    Math.PI * 2 + Math.atan2(BB_SIDE_PLATE_BOTTOM_Z, cutBottomX), //             undercut ↔ bottom
    Math.PI * 2 + Math.atan2(BB_SIDE_PLATE_BOTTOM_Z, BB_SIDE_PLATE_FRONT_X), //  bottom ↔ front
  ];
}

/**
 * An ANNULAR SECTOR in the axle frame (the x–z plane), extruded across the channel.
 *
 * `THREE.ExtrudeGeometry` runs its depth along +z and `rotateX(π/2)` maps the shape's own y to
 * world z and the depth to −y, so the band lands in y ∈ [−depth, 0]; `y0` re-centres it. Every
 * arc part in this section is built through here, so the frame convention is stated once — and
 * the hood cheek's own sector, which needs a bored hole `arcBand` has no argument for, restates
 * those three lines rather than inventing a fourth convention.
 *
 * ⚠️ **A `framePart` LIST MUST NOT MIX INDEXED AND NON-INDEXED BUFFERS.** `mergeGeometries`
 * refuses one — it logs and returns `null`, and `framePart` then falls back to `parts[0]`, so the
 * merge SILENTLY drops every part after the first. An `ExtrudeGeometry` is non-indexed and a
 * `BoxGeometry`/`CylinderGeometry` is indexed, so a hood arm built of both once came out as its
 * rim alone — a hood arc floating on nothing, in a build whose whole point was that the hood has
 * something to hang from (2 of 4 parts survived, measured). Every list in this section is one
 * kind or the other; `toNonIndexed()` is the way across if one ever has to mix.
 */
function arcBand(rIn: number, rOut: number, th0: number, th1: number, depth: number, y0: number, c = 0): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.absarc(0, 0, rOut, th0, th1, false);
  if (rIn > 0) shape.absarc(0, 0, rIn, th1, th0, true);
  shape.closePath();
  // `c` breaks every edge (`plateExtrude`, High); `0` is the plain extrusion it always was
  const geo = plateExtrude(shape, depth, c, 24);
  geo.rotateX(Math.PI / 2);
  geo.translate(0, y0 + depth / 2, 0);
  return geo;
}

/**
 * a rounded rectangle in a plate's own PLAN (x fore-aft, y lateral), wound CCW.
 *
 * The turret plate is one of these and its FEED SLOT is another, used as a hole. The slot is a
 * rectangle and not a bore because the hood's tail sweeps down into it at full elevation on the
 * NECTAR head, out at a |y| no circle big enough to pass the element would reach.
 */
function roundedRect<T extends THREE.Path>(p: T, x0: number, x1: number, halfW: number, r: number, cw = false): T {
  // `s` flips the traversal. `ExtrudeGeometry` normalizes an outline it finds counter-clockwise
  // and the holes under it, but NOT the other way round, so the outline is built CCW and each
  // hole CW — the same pairing `platePlane`'s lightening holes use.
  const s = cw ? -1 : 1;
  p.moveTo(x0 + r, -s * halfW);
  p.lineTo(x1 - r, -s * halfW);
  p.quadraticCurveTo(x1, -s * halfW, x1, -s * (halfW - r));
  p.lineTo(x1, s * (halfW - r));
  p.quadraticCurveTo(x1, s * halfW, x1 - r, s * halfW);
  p.lineTo(x0 + r, s * halfW);
  p.quadraticCurveTo(x0, s * halfW, x0, s * (halfW - r));
  p.lineTo(x0, -s * (halfW - r));
  p.quadraticCurveTo(x0, -s * halfW, x0 + r, -s * halfW);
  return p;
}

/**
 * THE HOOD, AND THE ONLY THING THAT ELEVATES WITH IT.
 *
 * ⚠️ **OWNER RULING, VERBATIM: "when the hood is initialising/changing angle, the flywheel should
 * be fixed and the parallel plates should be fixed. Only the hood, a central arc in the back,
 * should be moving up and down."** This group IS that sentence. It pivots on the AXLE (it sits at
 * the axle node's own origin) and it holds the arc, its two CHEEKS and the muzzle node.
 *
 * ── ⚠️ THE HOOD CARRIES ITS OWN CHEEKS, AND THAT IS WHAT REPLACED TWO FAILED ANSWERS ─────────
 * The hood's arc lives at `hoodR … +BB_HOOD_T` and it ELEVATES, so it can never bolt to anything
 * fixed. Two passes tried to solve that by growing the FIXED side plates up to `hoodR` — a relief
 * ramp and a 64° arc, then an exit cut and a raked tail — and both left the 80° pose with two bare
 * fins standing where the hood used to be, because at full elevation the hood has swung down
 * behind the wheel and the plate it was sized to is chasing nothing. See `sidePlateR`.
 *
 * What a real adjustable hood has is a pair of CHEEK PLATES that are part of the hood: a pivot
 * boss on the shooter axle and a solid sector out to the hood's own outer face, spanning the
 * hood's own wrap. Swinging the boss swings the whole bracket, so hood + cheeks read as ONE rigid
 * assembly hinged on the axle at EVERY pitch, and there is no elevation at which anything floats.
 * "The arc does not need to be big" is the sector's size rule: it spans `BB_HOOD_WRAP` and not one
 * degree more, because that is the arc it carries.
 *
 * They run INBOARD, in the lateral band between the element and each side plate, which is where
 * the clearance is: outboard on the drive side the belt and the flywheel pulley own everything
 * past 1.98 in. So a cheek meets exactly two things — the hood, which it IS, and the shaft it is
 * journalled on.
 */
function buildHoodNode(H: BbHeadDims, which: 0 | 1, detail: BbWheelDetail = 'high', shot: SandboxShot = 'backspin'): THREE.Group {
  const pitch = new THREE.Group();
  if (isHooded(shot)) addHood(pitch, H, which, detail, shot === 'flat');
  else addShotArm(pitch, H, which, detail, shot as 'topspin' | 'deflector');
  // THE MUZZLE, as a named empty at the hood's LIP — `pathR` straight up from the axle in this
  // node's own frame, which becomes `bbMuzzleLocal(pitch, which)` once the node has turned.
  //
  // ⚠️ IT IS READ OFF `bbMuzzleLocal` ITSELF at the rest pose, where this node's frame and the
  // axle frame coincide, and then shifted by the axle's own forward offset because the sim
  // answers in the TURRET frame. Placing it at a locally written `pathR` would be the same number
  // by a second route, and a second route is how the last five passes disagreed.
  const exit = new THREE.Object3D();
  exit.name = 'bb-turret-exit';
  const rest = bbMuzzleLocal(BB_TURRET_PITCH_MIN, which);
  exit.position.set(-rest.back - H.axleX, 0, rest.z - BB_TURRET_AXLE_Z);
  pitch.add(exit);
  return pitch;
}

/** the hood itself: the arc and its two cheeks (`buildHoodNode`), or a no spin launcher's counter
 *  rollers between the same cheeks */
function addHood(pitch: THREE.Group, H: BbHeadDims, which: 0 | 1, detail: BbWheelDetail, rollers = false): void {
  const halfW = H.elemR;
  // a cheek's lateral width is DERIVED, not chosen: the channel's half, less `BB_HOOD_SIDE_CLEAR`
  // from the side plate's inner face, less the hood. 0.07 in on EITHER head — 14-gauge sheet. The
  // cheeks are the WIDEST thing on this node, so that one constant is the whole hood's clearance
  // to each plate, at every elevation (owner, 2026-09-21: "it should be inside, with a very slight
  // gap" — it was 0.06, which reads as touching).
  //
  // ⚠️ **THE CHEEK'S INBOARD FACE IS THE CHANNEL WALL, AND THAT IS WHY IT MAY CROSS THE ELEMENT'S
  // PATH.** An element is a SPHERE: at lateral offset `elemR` its cross-section is a point, so a
  // member that starts there sweeps no volume the element occupies, at any radius and any angle.
  // That is the only reason a SOLID sector can run from the axle out to the hood — in the x–z
  // PROJECTION there is no such path, because the element fills it.
  const armW = H.plateGap / 2 - BB_HOOD_SIDE_CLEAR - halfW;
  const armHubR = 0.75;
  const roll = bbCounterRollers(H);
  // the rollers stand further out than the arc, so their cheeks stop a little short of its tail
  const thFeed = TH_EXIT + BB_HOOD_WRAP - (rollers ? 0.05 : 0);

  // THE ARC — one element diameter clear of the wheel, less the compression, and `BB_HOOD_T`
  // thick, which is what stands it proud of the plates at every elevation.
  // High breaks its edges (0.025); the cheeks are 0.07 sheet and keep square ones
  const hoodC = edgeFor(detail, 0.025);
  const hoodGeo = rollers
    ? framePart(`hoodRollers:${which}|${detail}`, () => roll.at.map((th) => new THREE.CylinderGeometry(roll.r, roll.r, halfW * 2, roundSeg(detail, 10, 18)).translate(roll.R * Math.cos(th), 0, roll.R * Math.sin(th))))
    : framePart(`hood:${which}${hoodC > 0 ? `|c${hoodC}` : ''}`, () => [arcBand(H.hoodR, H.hoodR + BB_HOOD_T, TH_EXIT, thFeed, halfW * 2, 0, hoodC)]);
  const hood = new THREE.Mesh(hoodGeo, rollers ? solidMat(SWEEPER, 0.45, 0.2) : solidMat(TURRET_BARREL, 0.35, 0.55));
  hood.name = rollers ? 'bb-shot-roller' : 'bb-turret-hood';
  pitch.add(cast(hood, rollers ? 'rubber' : 'dark'));

  // THE TWO CHEEKS — see the header. One merged part per side; the key carries the side, because
  // the two are mirror images and a shared buffer would put both on one.
  //
  // ⚠️ A SOLID SECTOR, NO LIGHTENING BORE (owner, 2026-09-21: "the shooter's parallel plate should
  // not be split in a half (there shouldn't be a hole for the hood)"). The side plates were never
  // cut — what read as a holed, split plate was THIS arm: a dark sector with a big round bore,
  // standing above the light plate 0.06 in off its face. The bore is gone; the arm is a plain
  // bracket between the plate and the wheel.
  for (const s of [1, -1] as const) {
    const y0 = s * (halfW + armW / 2);
    const cheekGeo = framePart(`hoodCheek:${which}:${s}${rollers ? '|rollers' : ''}`, () => {
      const rOut = rollers ? roll.R + roll.r * 0.6 : H.hoodR + BB_HOOD_T;
      const shape = new THREE.Shape();
      shape.absarc(0, 0, rOut, TH_EXIT, thFeed, false);
      shape.lineTo(0, 0);
      shape.closePath();
      const sector = new THREE.ExtrudeGeometry(shape, { depth: armW, bevelEnabled: false, curveSegments: 24 });
      sector.rotateX(Math.PI / 2);
      sector.translate(0, y0 + armW / 2, 0);
      // ...and the boss it pivots on, which is what closes the sector's own apex over the shaft
      return [sector, arcBand(0, armHubR, 0, Math.PI * 2, armW, y0)];
    });
    // ⚠️ THE HOOD'S MATERIAL, NOT THE PLATE'S. A cheek in `ALU` is the same grey as the fixed
    // side plate it sits behind, so the eye groups it with the structure it slides past instead
    // of with the arc it carries — which is the whole claim this bracket exists to make.
    const cheek = new THREE.Mesh(cheekGeo, solidMat(TURRET_BARREL, 0.4, 0.45));
    cheek.name = 'bb-turret-hood-cheek';
    pitch.add(cast(cheek, 'dark'));
  }
}

/**
 * EVERYTHING ELSE THE SHOOTER IS — and none of it elevates.
 *
 * `axle` is the fixed node at the flywheel axle, so every position added to it is a `config.ts`
 * (θ, r) read off as (cos θ · r, sin θ · r) with no frame shift to get wrong. `head` is the YAW
 * node on the rotation axis, and the only things built in it are the two parts centred on that
 * axis: the turret plate and its feed slot.
 *
 * ⚠️ **NO `accent` ARGUMENT, AND THAT IS THE OWNER'S "keep the flywheel black"** (2026-09-21).
 * The 2026-09-20 cosmetics pass tinted the tyre here; nothing on the shooter takes the accent now,
 * so the parameter is gone rather than left dead. The DRIVE wheels and the intake rollers still
 * take it — see `buildWheels`/`buildIntake`.
 */
function addFixedShooter(head: THREE.Group, axle: THREE.Group, H: BbHeadDims, which: 0 | 1, detail: BbWheelDetail = 'high', shot: SandboxShot = 'backspin'): void {
  // High breaks the plates' and the throat's edges (`ROBOT_LOD`); Low builds exactly what it did
  const plateC = edgeFor(detail, 0.03);
  const sideC = edgeFor(detail, 0.025);
  const ck = (c: number): string => (c > 0 ? `|c${c}` : '');
  // the round parts' own key suffix on High (`roundSeg`)
  const hk = ROBOT_LOD[detail].chamfer ? '|hi' : '';
  // ── THE TURRET PLATE, ON THE SLEW RING, CUT THROUGH FOR THE FEED ──────────────────────────
  // ⚠️ THE SLOT IS THE POINT. The element comes up the rotation axis, through the ring bearing's
  // bore and through this plate, which is what makes the feed path something you can see rather
  // than something a comment claims. It is a rounded RECTANGLE, not a bore: on the NECTAR head
  // the hood's tail dips 0.14 in below the plate at full elevation, at a radius a circle big
  // enough to pass the element would not reach.
  const plateGeo = framePart(`turretPlate:${which}${ck(plateC)}`, () => {
    const shape = roundedRect(new THREE.Shape(), H.plateBackX, H.plateFrontX, H.plateHalfW, 0.5);
    shape.holes.push(roundedRect(new THREE.Path(), H.slotBackX, H.slotFrontX, H.slotHalfW, 0.25, true));
    const g = plateExtrude(shape, BB_TURRET_PLATE_T, plateC, 8);
    g.translate(0, 0, BB_TURRET_PLATE_TOP_Z - BB_DECK_Z - BB_TURRET_PLATE_T);
    return [g];
  });
  const turretPlate = new THREE.Mesh(plateGeo, solidMat(ALU_DK, 0.45, 0.4));
  turretPlate.name = 'bb-turret-plate';
  head.add(cast(turretPlate, 'dark'));

  // ── THE TWO SIDE PLATES — `sidePlateR`, sampled, with its four corners exact ───────────────
  // SOLID, not a band with a bore: a side plate is what the flywheel is JOURNALLED in, and the
  // bare annulus an earlier band left between its hub and its rim is what made the wheel read as
  // unconstrained. Everywhere the flat top does not cut it, the plate is behind the wheel's rim.
  //
  // ⚠️ **ONE PIECE, NO SLOT AND NO HOOD-SHAPED HOLE** (owner, 2026-09-21: "the shooter's parallel
  // plate should not be split in a half (there shouldn't be a hole for the hood)"). One outline,
  // no `shape.holes`, one extrusion — measured, 1 connected component, 0 boundary loops, χ=2, so
  // genus 0. The hood never needed a slot: its arms pivot on the axle INSIDE the channel,
  // `BB_HOOD_SIDE_CLEAR` clear of this face. `hoodPlateChecks` pins all of it.
  //
  // ⚠️ **AND ONE PIECE FROM THE MOTOR MOUNT TO THE MUZZLE** (owner, 2026-09-21, second correction:
  // "the plate in the back that mounts the motor and the plate that retains the flywheel should be
  // the same plate"). It is the same extrusion of the same outline — `sidePlateR` is simply the
  // whole plate now, rear flat included, so there is no seam to draw and nothing to keep in step.
  // The genus-0 ruling is also why there are no bolt HOLES in it: a hole is a hole to the check
  // that caught the hood-shaped one, and the pilot is where `bb-turret-shaft` crosses the plate.
  const sideGeo = framePart(`shooterSidePlate:${which}${ck(sideC)}${isHooded(shot) ? '' : `|${shot}`}`, () => {
    if (!isHooded(shot)) return [polyPlate(TILT_YOKE, BB_SHOOTER_PLATE_T, sideC)];
    // ⚠️ HIGH DRAWS THE CORNERS AND NOTHING ELSE. Every constraint in `sidePlateR` is a straight
    // line, so the profile is the convex polygon through `sidePlateCorners` and the 480 samples Low
    // still takes all lie on its edges: about 1,900 triangles a plate for what is five corners.
    // With the edge break on top, High's plate is ~50. The RENDER lane compares the two outlines
    // (`robot/head`).
    if (sideC > 0) {
      const shape = new THREE.Shape();
      const corners = sidePlateCorners(H)
        .map((c) => ((c % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2))
        .sort((a, b) => a - b);
      corners.forEach((th, i) => {
        const r = sidePlateR(th, H);
        if (i === 0) shape.moveTo(Math.cos(th) * r, Math.sin(th) * r);
        else shape.lineTo(Math.cos(th) * r, Math.sin(th) * r);
      });
      shape.closePath();
      const geo = plateExtrude(shape, BB_SHOOTER_PLATE_T, sideC, 1);
      geo.rotateX(Math.PI / 2);
      return [geo];
    }
    const angles: number[] = [];
    const N = 480;
    for (let i = 0; i < N; i++) angles.push((Math.PI * 2 * i) / N);
    for (const c of sidePlateCorners(H)) angles.push(((c % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2));
    angles.sort((a, b) => a - b);
    const shape = new THREE.Shape();
    angles.forEach((th, i) => {
      const r = sidePlateR(th, H);
      const x = Math.cos(th) * r;
      const y = Math.sin(th) * r;
      if (i === 0) shape.moveTo(x, y);
      else shape.lineTo(x, y);
    });
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, { depth: BB_SHOOTER_PLATE_T, bevelEnabled: false });
    geo.rotateX(Math.PI / 2);
    return [geo];
  });
  for (const s of [1, -1] as const) {
    const plate = new THREE.Mesh(sideGeo, solidMat(ALU, 0.4, 0.45));
    plate.name = 'bb-turret-side-plate';
    // the geometry runs y ∈ [−t, 0], so this puts each plate's INNER face on the channel wall
    plate.position.y = s > 0 ? H.plateGap / 2 + BB_SHOOTER_PLATE_T : -H.plateGap / 2;
    axle.add(cast(plate, 'alu'));
  }

  if (shot === 'topspin') {
    // the wheel rides the tilting arm (`addShotArm`); here is what it pivots in, the motor on the pivot
    axle.add(shooterBraces(H, which, detail), shotRod(H, which, detail), shooterMotor(H, which, detail, 0));
    return;
  }

  // ── THE FLYWHEEL — ONE WHEEL, CENTRED, ONE BEARING BLOCK ABOVE THE TURRET PLATE ───────────
  // Its height is not this file's to choose: `BB_TURRET_AXLE_Z` is the turret plate plus
  // `BB_FLYWHEEL_CLEAR` plus the radius, so the wheel sits where a flywheel shooter's wheel sits,
  // and the hood, the muzzle and the release all follow it. Its FORWARD position is not this
  // file's either — the axle node carries `axleX`, and that is what puts the first contact on the
  // turret's own rotation axis. Its LATERAL position is y = 0, dead centre of the channel: see
  // `BB_FLYWHEEL_W_FRAC` for the owner report that is.
  //
  // ⚠️ AND ITS COLOUR IS `SWEEPER`, FLAT, WHATEVER THE COSMETICS SAY (owner, 2026-09-21: "keep the
  // flywheel black"). It was `tint3d(SWEEPER, accent, 0.5)` for one day; a magenta accent made the
  // one part of the machine that is obviously a compliant tyre read as painted plastic.
  const fwW = H.elemR * 2 * BB_FLYWHEEL_W_FRAC;
  const wheel = new THREE.Mesh(wheelGeometry(BB_FLYWHEEL_R, fwW, roundSeg(detail, 14, 36)), solidMat(SWEEPER, 0.45, 0.2));
  wheel.name = 'bb-turret-flywheel';
  axle.add(cast(wheel, 'rubber'));
  // the HUB inside it, and a spacer collar each side — a wheel on a shaft rather than a puck
  const hubGeo = framePart(`flywheelHub:${which}${hk}`, () => {
    const parts: THREE.BufferGeometry[] = [
      new THREE.CylinderGeometry(BB_FLYWHEEL_R * BB_FLYWHEEL_HUB_FRAC, BB_FLYWHEEL_R * BB_FLYWHEEL_HUB_FRAC, fwW + 0.06, roundSeg(detail, 12, 24)),
    ];
    for (const s of [1, -1] as const) {
      parts.push(new THREE.CylinderGeometry(BB_FLYWHEEL_SPACER_R, BB_FLYWHEEL_SPACER_R, 0.3, roundSeg(detail, 10, 20)).translate(0, s * (fwW / 2 + 0.15), 0));
    }
    return parts;
  });
  const hub = new THREE.Mesh(hubGeo, solidMat(ALU_DK, 0.35, 0.6));
  hub.name = 'bb-turret-flywheel-hub';
  axle.add(cast(hub, 'dark'));
  const beltY = H.plateGap / 2 + BB_SHOOTER_PLATE_T + BB_BELT_CLEAR + BB_BELT_W / 2;
  const shaftIn = -(H.plateGap / 2 + BB_SHOOTER_PLATE_T + 0.15);
  const shaftOut = beltY + BB_BELT_W / 2 + 0.1;

  axle.add(shooterBraces(H, which, detail));

  // ── THE FEED THROAT — THE BACK OF THE CHANNEL THE ELEMENT COMES UP, AND THE REAR TIE ──────
  // ⚠️ **THIS IS WHAT REPLACES THE "WEIRD FLAP IN THE BACK", REPORTED TWICE.** The first answer
  // was a loose plank and the second was a FEED SHOE — an arc hanging outboard of the hood,
  // bolted to the plates on paper and touching nothing you could see on screen. The feed comes up
  // the rotation axis now, so the two side plates ARE the throat's cheeks and the only missing
  // part is its BACK: one flat vertical wall standing on the turret plate, `BB_FEED_SLIDE` clear
  // of the hood's outermost swept radius (a plane outside that radius clears the hood at every
  // elevation, with no angular bookkeeping). It spans the channel and both plates, so it is the
  // rear tie — a plain cross member, exactly like the front standoffs.
  //
  // ⚠️ **AND ITS TWO EARS ARE GONE** (owner, 2026-09-21). They carried the motor: a slab in the
  // side plate's OWN plane, 0.63 in behind the plate's rear-most point, with this wall's
  // perpendicular face in the gap — which is a second plate standing in for the side plate, and it
  // is what the owner saw as a split. The side plate reaches the motor itself now. What is left
  // here crosses the channel and nothing else, which is the test a member has to pass.
  //
  // ⚠️ **AND IT STOPS AT THE PLATES' INNER FACES, UNDER THEIR TOP EDGE** (owner, 2026-09-21, third
  // pass: the plate must read as ONE piece). It used to span `H.tieSpan` — through both side
  // plates and `BB_BRACE_PROUD` past each outer face, at exactly the plates' own height — so from
  // outside it drew a vertical rib across each plate and a line along its top: a one-piece plate
  // that still LOOKED split, right where the old ear used to start. A wall between two plates is
  // fastened through them with screws, it does not pass through them.
  const wallX = -(H.wallR + BB_FEED_WALL_T / 2);
  const wallTop = BB_SIDE_PLATE_TOP_Z - 0.06;
  const throatGeo = framePart(`feedThroat:${which}${ck(sideC)}`, () => [
    chamferBoxAt(BB_FEED_WALL_T, H.plateGap, wallTop - BB_SIDE_PLATE_BOTTOM_Z, wallX, 0, (wallTop + BB_SIDE_PLATE_BOTTOM_Z) / 2, sideC),
  ]);
  const throat = new THREE.Mesh(throatGeo, solidMat(ALU, 0.4, 0.45));
  throat.name = 'bb-turret-throat';
  axle.add(cast(throat, 'alu'));

  const mx = -H.motorR;
  const motorFaceY = H.plateGap / 2; // the drive-side plate's inner face
  axle.add(shooterMotor(H, which, detail, mx));

  // ── THE TWO SHAFTS — the flywheel's, which runs right through and out the belt side to carry
  // its pulley, and the motor's output, which reaches out to meet it. Both cross a side plate
  // because the belt has to run outboard of one.
  // the motor's own reaches from its mounting FACE — which is the plate's inner face, so the shaft
  // crosses the plate the way a real one crosses its mount's pilot bore, and the pulley lands
  // outboard beside the flywheel's.
  const shaftGeo = framePart(`shooterShaft:${which}${hk}`, () => [
    new THREE.CylinderGeometry(0.26, 0.26, shaftOut - shaftIn, roundSeg(detail, 8, 16)).translate(0, (shaftIn + shaftOut) / 2, 0),
    new THREE.CylinderGeometry(0.16, 0.16, shaftOut - motorFaceY, roundSeg(detail, 8, 16)).translate(mx, (shaftOut + motorFaceY) / 2, 0),
  ]);
  const shaft = new THREE.Mesh(shaftGeo, solidMat(ALU, 0.3, 0.7));
  shaft.name = 'bb-turret-shaft';
  axle.add(cast(shaft, 'steel'));

  // THE BELT — two pulleys and the two straight tangent runs between them, merged into one part,
  // in a plane `BB_BELT_CLEAR` outboard of the side plate's outer face. A `TubeGeometry` over a
  // closed spline is the obvious alternative and costs ~20× the vertices for a loop 0.16 thick.
  const beltGeo = framePart(`shooterBelt:${which}${hk}`, () => beltParts(H.motorR, beltY, detail));
  const belt = new THREE.Mesh(beltGeo, solidMat(ALU_DK, 0.55, 0.3));
  belt.name = 'bb-turret-belt';
  axle.add(cast(belt, 'belt'));
}

// ── THE CROSS BRACES — `BB_TURRET_BRACES`, which is a MEASURED site list ───────────────────
// All three are in the FRONT quadrant, because that is the only interior the machine has left:
// the element rises up the rotation axis and is carried from θ = 180° round to the lip, and the
// hood sweeps everything outside that. Nothing is adjusted here — this draws the list.
function shooterBraces(H: BbHeadDims, which: 0 | 1, detail: BbWheelDetail): THREE.Mesh {
  const hk = ROBOT_LOD[detail].chamfer ? '|hi' : '';
  const braceGeo = framePart(`shooterBrace:${which}${hk}`, () =>
    BB_TURRET_BRACES.map((site) => {
      const g = new THREE.CylinderGeometry(BB_TURRET_BRACE_R, BB_TURRET_BRACE_R, H.tieSpan, roundSeg(detail, 10, 16));
      g.translate(Math.cos(site.th) * site.r, 0, Math.sin(site.th) * site.r);
      return g;
    }),
  );
  const braces = new THREE.Mesh(braceGeo, solidMat(ALU, 0.35, 0.55));
  braces.name = 'bb-turret-brace';
  return cast(braces, 'alu');
}

// ── THE MOTOR, BEHIND THE HOOD, FACE-BOLTED TO THE DRIVE-SIDE PLATE ───────────────────────
// ⚠️ OWNER ITEM (a): "the motor should be on the other side of the flywheel, behind the hood."
// It sat at θ = −15°, in front of and under the wheel. `BbHeadDims.motorR` puts it at θ = 180°
// — dead behind the axle and level with it — just clear of the feed wall, which is the only
// pocket left once the hood sweeps 90°…202° and the element owns everything inside that.
//
// ⚠️ **ITS FACE IS ON A SIDE PLATE** (owner, 2026-09-21). The can's axis is LATERAL, so the only
// parts it can face-mount to are the y = const planes — the two side plates — and the plate now
// reaches it. Its output face sits exactly on the BELT side's inner face (+y), the shaft passes
// through the plate to its pulley, and the belt runs down that same plate's outer face to the
// flywheel: one plate carries the motor, the drive and the axle. INBOARD rather than outboard,
// from the numbers: the can is drawn one channel long less a working clearance (3.00 in on a
// POLLEN head, 3.80 on a NECTAR one) and a 1.42-in can hung outboard would stand the belt plane
// ~2 in further out on the drive side for nothing the picture gains.
function shooterMotor(H: BbHeadDims, which: 0 | 1, detail: BbWheelDetail, mx: number): THREE.Mesh {
  const hk = ROBOT_LOD[detail].chamfer ? '|hi' : '';
  const motorFaceY = H.plateGap / 2; // the drive-side plate's inner face
  // on a topspin's pivot (`mx` 0) its far end stops inside the arm's cheek rather than on its face
  const motorLen = mx ? H.plateGap - 0.1 : (3 * H.plateGap) / 4 + H.elemR / 2 - BB_HOOD_SIDE_CLEAR / 2;
  // ⚠️ THE CAN AND NOTHING ELSE. Its output SHAFT is part of `bb-turret-shaft` below: the lane's
  // "between the plates" measurement is about the can, and a shaft merged in here would put the
  // motor's own vertices out at the belt's plane and make that reading a lie.
  // On High it is a 5203 rather than a plain can (2026-10-11): a flywheel motor is the 1:1, so no
  // gearbox, just the can and its encoder cover (`BB_DRIVE_MOTOR`'s cover) behind a broken edge, in
  // the same envelope — the can's radius, face to far end — so the head's box does not move. Its
  // face is against the plate and is left open.
  const motorGeo = framePart(`shooterMotor:${which}${hk}${mx ? '' : '|pivot'}`, () => {
    if (!ROBOT_LOD[detail].chamfer) return [new THREE.CylinderGeometry(BB_TURRET_MOTOR_R, BB_TURRET_MOTOR_R, motorLen, roundSeg(detail, 12, 28)).translate(mx, motorFaceY - motorLen / 2, 0)];
    const R = BB_TURRET_MOTOR_R;
    const E = Math.min(BB_DRIVE_MOTOR.encR, R - 0.06);
    const cap = Math.min(BB_DRIVE_MOTOR.encL, motorLen / 3);
    const can = turnedPart(
      [
        [0, R],
        [motorLen - cap - 0.03, R],
        [motorLen - cap, R - 0.03],
        [motorLen - cap, E],
        [motorLen - 0.03, E],
        [motorLen, E - 0.03],
        [motorLen, 0],
      ],
      28,
    );
    // +x (face → cover) onto −y: the face is on the drive-side plate, the cover toward the other
    return [can.rotateZ(-Math.PI / 2).translate(mx, motorFaceY, 0)];
  });
  const motor = new THREE.Mesh(motorGeo, solidMat(MOTOR, 0.5, 0.4));
  motor.name = 'bb-turret-motor';
  return cast(motor, 'dark');
}

/** a belt over a pulley at the axle and one `d` behind it (−x), in the plane `y = beltY` */
function beltParts(d: number, beltY: number, detail: BbWheelDetail): THREE.BufferGeometry[] {
  const parts: THREE.BufferGeometry[] = [];
  for (const [r, x] of [
    [BB_FW_PULLEY_R, 0],
    [BB_MOTOR_PULLEY_R, -d],
  ] as const) {
    const p = new THREE.CylinderGeometry(r, r, BB_BELT_W + 0.08, roundSeg(detail, 14, 28));
    p.translate(x, beltY, 0);
    parts.push(p);
  }
  // the external tangents of two circles of radii R1, R2 a distance d apart leave each centre
  // along the SAME unit normal, offset from the centre line by asin((R1 − R2) / d)
  const off = Math.asin((BB_FW_PULLEY_R - BB_MOTOR_PULLEY_R) / d);
  const runLen = Math.sqrt(d * d - (BB_FW_PULLEY_R - BB_MOTOR_PULLEY_R) ** 2);
  for (const s of [1, -1] as const) {
    const u = Math.PI + s * (Math.PI / 2 + off);
    const ax = Math.cos(u) * BB_FW_PULLEY_R;
    const az = Math.sin(u) * BB_FW_PULLEY_R;
    const bx = -d + Math.cos(u) * BB_MOTOR_PULLEY_R;
    const bz = Math.sin(u) * BB_MOTOR_PULLEY_R;
    const g = new THREE.BoxGeometry(runLen, BB_BELT_W, BB_BELT_T);
    g.rotateY(-Math.atan2(bz - az, bx - ax));
    g.translate((ax + bx) / 2, beltY, (az + bz) / 2);
    parts.push(g);
  }
  return parts;
}

// ── THE SANDBOX SHOT STYLES (`spec.sandbox.shot`) ─────────────────────────────────────────────
// Three other machines on the same head: the same turret plate, axle node and exit
// (`bbMuzzleLocal`), so nothing in the sim or the poses knows. Structure only, on every tier; High's
// machines are `renderKitShooter.ts`'s. A standard robot is `backspin` and builds none of this.
//  · FLAT (no spin): the backspin machine, its hood three counter rollers instead of a sheet. They turn
//    against the flywheel, so the element leaves with its spin taken off again.
//  · TOPSPIN: the wheel is over and behind the element and a guide under it, both on an arm that tilts.
//  · DEFLECTOR: the wheel is in the robot, under the deck (`bbDeflectorBays`), and throws straight up
//    the bore. The turret is a ring and one plate on two ribs, its face at (90° + θ) / 2.

/** a head whose wheel is low in front and whose hood is behind and over it */
const isHooded = (shot: SandboxShot): boolean => shot === 'backspin' || shot === 'flat';

/** THE COUNTER ROLLERS, at rest: their radius, how far out they stand, and their angles about the
 *  axle. Their near faces lie on `hoodR`, where a plain hood's sheet is. */
export function bbCounterRollers(H: BbHeadDims): { r: number; R: number; at: number[] } {
  const r = H.elemR * 0.2;
  const R = H.hoodR + r;
  const step = (2 * r + 0.05) / R;
  return { r, R, at: [0, 1, 2].map((i) => Math.PI / 2 + (r + 0.04) / R + i * step) };
}

/** where the topspin wheel stands in the arm's frame (`x` along the shot at rest, `z` up): over the
 *  element, pressing it by the hood's own compression, and a little behind the exit lip, so that at
 *  full elevation it is at the back of the head and clears the turntable */
export function bbTopWheel(H: BbHeadDims): { x: number; z: number } {
  return { x: -1, z: H.pathR + BB_FLYWHEEL_R + H.elemR - BB_HOOD_COMPRESSION };
}

/**
 * THE DEFLECTOR'S HINGE, in the axle frame. The element rises on `x = −pathR` and must leave along
 * the exit ray at every elevation, which puts the plate's face on a line that moves with θ. Those
 * lines have an envelope, and this is its point at θ = 55°: hinged here the face stays within 0.17 in
 * (POLLEN) of the right line from 30° to 80°.
 */
export function bbDeflectorHinge(H: BbHeadDims): { x: number; z: number } {
  const phi = (72.5 * Math.PI) / 180;
  const c = Math.cos(phi);
  const s = Math.sin(phi);
  const along = (H.pathR * c) / (s * s);
  const face = -H.pathR / s - H.elemR;
  return { x: along * c + face * s, z: along * s - face * c };
}

/** a convex-or-not plate from an outline in the x–z plane (CCW), `t` thick, y ∈ [−t, 0] */
function polyPlate(pts: readonly (readonly [number, number])[], t: number, c: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  pts.forEach(([x, z], i) => (i ? shape.lineTo(x, z) : shape.moveTo(x, z)));
  shape.closePath();
  return plateExtrude(shape, t, c, 1).rotateX(Math.PI / 2);
}

/** topspin's fixed side plate, axle frame: the arm tilts back over it, so it is a yoke round the pivot */
const TILT_YOKE: readonly (readonly [number, number])[] = [[BB_SIDE_PLATE_FRONT_X, 0.9], [-0.3, 0.9], [-0.88, 0.35], [-0.88, BB_SIDE_PLATE_BOTTOM_Z], [BB_SIDE_PLATE_FRONT_X, BB_SIDE_PLATE_BOTTOM_Z]];

/** the plain rod an arm pivots on, plate to plate */
function shotRod(H: BbHeadDims, which: 0 | 1, detail: BbWheelDetail): THREE.Mesh {
  const geo = framePart(`shotRod:${which}|${detail}`, () => [new THREE.CylinderGeometry(0.26, 0.26, H.tieSpan, roundSeg(detail, 8, 16))]);
  const rod = new THREE.Mesh(geo, solidMat(ALU, 0.3, 0.7));
  rod.name = 'bb-turret-shaft';
  return cast(rod, 'steel');
}

/** what a shot style tilts: the arm under the pitch node, or the deflector's plate, which the pitch
 *  node only names (`userData.deflector`) because it turns half as fast, about its own hinge */
function addShotArm(pitch: THREE.Group, H: BbHeadDims, which: 0 | 1, detail: BbWheelDetail, shot: Exclude<SandboxShot, 'backspin' | 'flat'>): void {
  const c = edgeFor(detail, 0.025);
  const part = (to: THREE.Object3D, name: string, mat: THREE.Material, family: Parameters<typeof cast>[1], parts: () => THREE.BufferGeometry[]): THREE.Mesh => {
    const mesh = cast(new THREE.Mesh(framePart(`${shot}:${name}:${which}|${detail}`, parts), mat), family);
    mesh.name = name;
    to.add(mesh);
    return mesh;
  };
  if (shot === 'deflector') {
    const h = bbDeflectorHinge(H);
    const k = H.elemR / 1.4;
    const node = new THREE.Group();
    node.name = 'bb-deflector';
    node.position.set(h.x, 0, h.z);
    pitch.userData.deflector = node;
    // built flat along +x with its face at local z 0.08, half the hinge's error behind the pin
    part(node, 'bb-defl-plate', solidMat(ALU, 0.4, 0.45), 'alu', () => [chamferBoxAt(3 * k, H.elemR * 2, 0.12, -0.65 * k, 0, 0.14, c)]);
    part(node, 'bb-defl-pin', solidMat(ALU_DK, 0.35, 0.6), 'dark', () => [new THREE.CylinderGeometry(0.12, 0.12, H.elemR * 2 + 0.6, roundSeg(detail, 8, 16))]);
    return;
  }
  const w = bbTopWheel(H);
  const armW = H.plateGap / 2 - BB_HOOD_SIDE_CLEAR - H.elemR;
  const guideZ = H.pathR - H.elemR - 0.03;
  const cheeks: [number, number][] = [[0.8, 1.2], [0.05, guideZ + 1.6], [w.x + 0.75, w.z + 0.2], [w.x + 0.4, w.z + 0.6], [w.x - 0.5, w.z + 0.6], [w.x - 0.8, w.z - 0.4], [w.x - 0.3, guideZ + 1.4], [-1.5, guideZ + 0.2], [-0.6, -0.5], [0.6, -0.5]];
  part(pitch, 'bb-shot-arm', solidMat(ALU, 0.4, 0.45), 'alu', () => ([1, -1] as const).map((s) => polyPlate(cheeks, armW, 0).translate(0, s > 0 ? H.elemR + armW : -H.elemR, 0)));
  // the guide the element runs over, dropping away at the back where it comes in
  part(pitch, 'bb-shot-guide', solidMat(TURRET_BARREL, 0.35, 0.55), 'dark', () => [
    chamferBoxAt(1.7, H.elemR * 2, 0.14, -0.15, 0, guideZ - 0.07, c),
    chamferBoxAt(0.62, H.elemR * 2, 0.14, -0.31, 0, -0.07, c).rotateY(-0.35).translate(-0.98, 0, guideZ),
  ]);
  const tyre = new THREE.Mesh(wheelGeometry(BB_FLYWHEEL_R, H.elemR, roundSeg(detail, 14, 36)), solidMat(SWEEPER, 0.45, 0.2));
  tyre.name = 'bb-turret-flywheel';
  tyre.position.set(w.x, 0, w.z);
  pitch.add(cast(tyre, 'rubber'));
  const beltY = H.plateGap / 2 + BB_SHOOTER_PLATE_T + BB_BELT_CLEAR + BB_BELT_W / 2;
  const end = beltY + BB_BELT_W / 2 + 0.1;
  part(pitch, 'bb-shot-hub', solidMat(ALU_DK, 0.35, 0.6), 'dark', () => [
    new THREE.CylinderGeometry(0.5, 0.5, H.elemR + 0.06, roundSeg(detail, 12, 24)).translate(w.x, 0, w.z),
    new THREE.CylinderGeometry(0.2, 0.2, end + H.elemR + 0.3, roundSeg(detail, 8, 16)).translate(w.x, (end - H.elemR - 0.3) / 2, w.z),
    new THREE.CylinderGeometry(0.2, 0.2, end - H.plateGap / 2, roundSeg(detail, 8, 16)).translate(0, (end + H.plateGap / 2) / 2, 0),
  ]);
  // the motor is on the pivot, so the belt keeps its length at every tilt
  const turn = Math.atan2(w.z, -w.x);
  part(pitch, 'bb-turret-belt', solidMat(ALU_DK, 0.55, 0.3), 'belt', () => beltParts(Math.hypot(w.x, w.z), beltY, detail).map((g) => g.rotateY(turn)));
}

/** THE DEFLECTOR, plain: a ring and two ribs on the head, and under the deck, on the chassis, the wheel
 *  between its two plates with its motor and the guide across from it */
function addDeflector(group: THREE.Group, head: THREE.Group, spec: RobotSpec, which: 0 | 1, turreted: boolean, detail: BbWheelDetail): void {
  const H = bbHead(which);
  const G = bbDeflectorRing(which, spec);
  const bay = bbDeflectorBays(spec)[which];
  const part = (to: THREE.Object3D, name: string, mat: THREE.Material, family: Parameters<typeof cast>[1], key: string, parts: () => THREE.BufferGeometry[]): THREE.Mesh => {
    const mesh = cast(new THREE.Mesh(framePart(`${name}:${which}|${detail}|${key}`, parts), mat), family);
    mesh.name = name;
    to.add(mesh);
    return mesh;
  };
  const top = turreted ? BB_DEFL_MAIN_Z[1] : BB_DEFL_MOUNT_T;
  const r = turreted ? G.rp : H.elemR + 1;
  part(head, 'bb-defl-ring', solidMat(TURRET_RING, 0.4, 0.5), 'dark', `${r.toFixed(3)}|${turreted}`, () => [chamferRing(G.bore, r, top, 0, roundSeg(detail, 20, 36))]);
  const rib = bbDeflectorRib(H, top);
  part(head, 'bb-defl-rib', solidMat(ALU_DK, 0.45, 0.4), 'dark', `${turreted}`, () => ([1, -1] as const).map((s) => polyPlate(rib, 0.18, 0).translate(0, s * (H.elemR + 0.16) + 0.09, 0)));
  if (!bay) return;
  const node = new THREE.Group();
  node.name = 'bb-deflector-bay';
  node.rotation.z = bay.yaw;
  group.add(node);
  const { wheel: w, motor: m, gap } = bay;
  const key = [w.r, m.x, bay.side].map((v) => v.toFixed(3)).join();
  part(node, 'bb-defl-side', solidMat(ALU, 0.4, 0.45), 'alu', key, () => ([1, -1] as const).map((s) => polyPlate(bbDeflectorPlate(bay, H.elemR).map(([x, z]) => [x, z] as const), BB_DEFL_PLATE_T, 0).translate(0, s > 0 ? gap + BB_DEFL_PLATE_T : -gap, 0)));
  const tyre = new THREE.Mesh(wheelGeometry(w.r, H.elemR, roundSeg(detail, 14, 36)), solidMat(SWEEPER, 0.45, 0.2));
  tyre.name = 'bb-defl-wheel';
  tyre.position.set(w.x, 0, w.z);
  node.add(cast(tyre, 'rubber'));
  part(node, 'bb-defl-motor', solidMat(MOTOR, 0.5, 0.4), 'dark', key, () => [
    new THREE.CylinderGeometry(0.73, 0.73, 4.13, roundSeg(detail, 12, 28)).translate(m.x, bay.side * (gap - 4.13 / 2), m.z),
    new THREE.CylinderGeometry(0.16, 0.16, gap * 2 + 0.6, roundSeg(detail, 8, 16)).translate(w.x, 0, w.z),
  ]);
  part(node, 'bb-defl-guide', solidMat(TURRET_BARREL, 0.35, 0.55), 'dark', key, () => [chamferBoxAt(0.12, gap * 2, BB_DEFL_GUIDE - w.z + BB_DEFL_CEIL, -(H.elemR + 0.08), 0, (BB_DEFL_CEIL + w.z - BB_DEFL_GUIDE) / 2, 0)]);
}
/** a rib's corners in the head frame: from the ring at `z0` up to the plate's hinge */
export function bbDeflectorRib(H: BbHeadDims, z0: number): (readonly [number, number])[] {
  const k = H.elemR / 1.4;
  const h = bbDeflectorHinge(H);
  const [x, z] = [h.x + H.axleX, h.z + BB_TURRET_AXLE_Z - BB_DECK_Z];
  return [[-1.45 * k, z0], [0.55 * k, z0], [0.5 * k, z0 + 0.5], [x + 0.32, z + 0.05], [x + 0.18, z + 0.3], [x - 0.18, z + 0.3], [x - 0.32, z + 0.05], [-1.45 * k, z0 + 1]];
}

/** PUT A HEAD'S HOOD AT ELEVATION `p` (rad): the pitch node, and a deflector's plate at half the rate */
export function poseHood(pitch: THREE.Object3D, p: number): void {
  pitch.rotation.y = -p;
  const plate = pitch.userData.deflector as THREE.Object3D | undefined;
  if (plate) plate.rotation.y = -(Math.PI / 4 + p / 2);
}

/** a head's hood, on its axle node */
function mountHood(axle: THREE.Group, H: BbHeadDims, which: 0 | 1, detail: BbWheelDetail, shot: SandboxShot, name: string, p: number): THREE.Group {
  const pitch = buildHoodNode(H, which, detail, shot);
  pitch.name = name;
  axle.add(pitch);
  const plate = pitch.userData.deflector as THREE.Object3D | undefined;
  if (plate) axle.add(plate);
  poseHood(pitch, p);
  return pitch;
}

/**
 * ONE TURRET, BOLTED TO THE DECK.
 *
 * ⚠️ `BB_DECK_Z`, NOT 0 AND NOT `heightIn` — and both mistakes have shipped. Day 1 put the ring
 * at z = 1, INSIDE the chassis box, so every robot was a featureless slab; the fix then raised it
 * to the top of the full-height box, which stood the shooter a foot and a half up in the air for
 * no reason anything could see. It is bolted to the DECK, like the real thing.
 *
 * `which` is the exit this head is: 0 is the POLLEN turret every turreted build has, 1 the DOUBLE
 * turret's NECTAR turret. It picks the head's whole dimension set (`bbHead`), so a NECTAR head is
 * visibly the bigger machine — bigger hood, wider channel, axle further forward, muzzle 0.4 in
 * higher. Every `framePart` key below carries it, or the two would share one buffer.
 *
 * THE NODE NAMES ARE AN INTERFACE. `bb-turret-head` is the YAW pivot (it carries the turret's own
 * world heading minus the chassis's) and `bb-turret-pitch` is the ELEVATION pivot, with
 * `bb-turret-exit` the muzzle under it. `bb-turret-axle` is the fixed node BETWEEN them, and it is
 * what moved the wheel forward of the rotation axis; the per-frame sync writes the same two
 * rotations, in the same order, with the same signs.
 *
 * EXPORTED for `scripts/smoke-biobuzz/render.ts`, which BUILDS this group and MEASURES it at
 * sampled elevations rather than reading the source and trusting it. Five passes were signed off
 * by a lane that only ever grepped for literals; a check that cannot see the geometry cannot see
 * the bug. It is not imported anywhere in `src/` — `buildRobotGroup` below is still the one
 * generator the match and the builder share.
 */
export function buildTurret(
  spec: RobotSpec,
  mountPos: BbMountPos,
  which: 0 | 1 = 0,
  /** the robot's detail level (`ROBOT_LOD`): High breaks the head's edges and turns the ring */
  detail: BbWheelDetail = 'high',
): THREE.Group {
  const group = new THREE.Group();
  const H = bbHead(which);
  const ring = turretRadius(spec);
  const local = turretLocal(spec, mountPos);
  group.name = 'bb-turret';
  group.position.set(local.x, local.y, bbUpperDeckZ(spec));

  // THE SLEW RING STAYS WITH THE CHASSIS — the toothed outer race is bolted to the frame and the
  // head turns on it, which is the same statement `drawRobot.ts` makes in 2D. It is BORED, because
  // the feed comes up through it; the bore passes the element and stops short of the race.
  const ringBore = Math.min(H.elemR + 0.25, Math.max(0.2, ring - 0.45));
  // High: a lathe with its top edges broken and smooth normals round the rim (`chamferRing`)
  const ringC = edgeFor(detail, 0.03);
  const ringGeo = framePart(`turretRing:${ring.toFixed(4)}:${which}${ringC > 0 ? `|c${ringC}` : ''}`, () => {
    if (ringC > 0) return [chamferRing(ringBore, ring, BB_TURRET_RING_H, ringC, TURRET_RING_SEG_HIGH)];
    const shape = new THREE.Shape();
    shape.absarc(0, 0, ring, 0, Math.PI * 2, false);
    const bore = new THREE.Path();
    bore.absarc(0, 0, ringBore, 0, Math.PI * 2, true);
    shape.holes.push(bore);
    return [new THREE.ExtrudeGeometry(shape, { depth: BB_TURRET_RING_H, bevelEnabled: false, curveSegments: 24 })];
  });
  const shot = spec.sandbox?.shot ?? 'backspin';
  if (shot !== 'deflector') {
    const ringMesh = new THREE.Mesh(ringGeo, solidMat(TURRET_RING, 0.4, 0.5));
    ringMesh.name = 'bb-turret-ring';
    group.add(cast(ringMesh, 'dark'));
  }

  // ⚠️ THE YAW NODE'S ORIGIN IS THE ROTATION AXIS, AT DECK HEIGHT, AND IT USED TO BE THE AXLE.
  // It has to be the axis: `rotation.z` turns this node's children about its own origin, so with
  // the axle offset forward the axle has to ORBIT the axis, which only happens if the offset is
  // inside the node rather than on it.
  const head = new THREE.Group();
  head.name = 'bb-turret-head';

  // THE FIXED NODE AT THE FLYWHEEL AXLE — the AXLE FRAME, `axleX` forward and `BB_TURRET_AXLE_Z`
  // up. Everything but the turret plate hangs off it, and the PITCH node sits at its origin,
  // which is what makes the hood pivot about the axle for free.
  const axle = new THREE.Group();
  axle.name = 'bb-turret-axle';
  axle.position.set(H.axleX, 0, BB_TURRET_AXLE_Z - BB_DECK_Z);
  if (shot === 'deflector') addDeflector(group, head, spec, which, true, detail);
  else addFixedShooter(head, axle, H, which, detail, shot);
  const pitch = mountHood(axle, H, which, detail, shot, 'bb-turret-pitch', 0);
  head.add(axle);
  group.add(head);
  group.userData.head = head;
  group.userData.axle = axle;
  group.userData.pitch = pitch;
  return group;
}

/**
 * A FIXED SHOOTER — the turret's own head with no slew ring under it, bolted at its edge cell
 * (`turretLocal`, pulled inboard exactly as a turret there is), facing straight out of that edge
 * (`bbFixedFacing`) at the build's hood angle (`bbFixedHood`). The SAME head on the same axle, so
 * its drawn lip is the sim's release (`bbFixedLocal` reads `bbMuzzleLocal` at that pitch): one
 * muzzle, two drawings, the turret's rule. Where the ring was, a square riser of the ring's height
 * carries it, so the head stands where a turret's does. Only its hood moves (`sync`, off
 * `bbFixedPitch`): it is `userData.fixedPitch` on the robot, not in `turretHeads` / `turretPitches`.
 * Built at the resting angle, which is what a preview or a thumbnail shows.
 *
 * `lip` (an IMPORT) puts the head so its muzzle lands on the placed lip at the placed height.
 */
export function buildFixedShooter(
  spec: RobotSpec,
  lip?: { x: number; y: number; z: number },
  /** the robot's detail level (`ROBOT_LOD`): High breaks the riser's and the head's edges */
  detail: BbWheelDetail = 'high',
): THREE.Group {
  const group = new THREE.Group();
  const H = bbHead(0);
  const face = bbFixedFacing(spec);
  const hood = bbFixedHood(spec);
  const muzzle = bbMuzzleLocal(hood, 0);
  group.name = 'bb-fixed-shooter';
  // the axis (`bbFixedAxisLocal`, the 2D sprite's too): an import's sits `back` in front of the
  // placed lip along the facing, and the whole head rides up or down so its lip is at the placed
  // height, the placeholder turret's own bargain
  const axis = bbFixedAxisLocal(spec);
  group.position.set(axis.x, axis.y, lip ? BB_DECK_Z + (lip.z - muzzle.z) : bbUpperDeckZ(spec));
  const ring = turretRadius(spec);
  const side = Math.max(1.2, ring * 1.3);
  const riserC = edgeFor(detail, 0.04);
  const riserGeo = framePart(`fixedRiser:${side.toFixed(4)}${riserC > 0 ? `|c${riserC}` : ''}`, () => [
    chamferBoxAt(side, side, BB_TURRET_RING_H, 0, 0, BB_TURRET_RING_H / 2, riserC),
  ]);
  const riser = new THREE.Mesh(riserGeo, solidMat(TURRET_RING, 0.4, 0.5));
  riser.name = 'bb-fixed-riser';
  riser.rotation.z = face;
  const shot = spec.sandbox?.shot ?? 'backspin';
  const stands = shot !== 'deflector';
  if (stands) group.add(cast(riser, 'dark'));
  const head = new THREE.Group();
  head.name = 'bb-fixed-head';
  head.rotation.z = face;
  const axle = new THREE.Group();
  axle.name = 'bb-fixed-axle';
  axle.position.set(H.axleX, 0, BB_TURRET_AXLE_Z - BB_DECK_Z);
  if (shot === 'deflector') addDeflector(group, head, spec, 0, false, detail);
  else addFixedShooter(head, axle, H, 0, detail, shot);
  const pitch = mountHood(axle, H, 0, detail, shot, 'bb-fixed-pitch', hood);
  head.add(axle);
  group.add(head);
  // the same handles `buildTurret` leaves: `pitch.rotation.y` is minus the hood angle
  group.userData.head = head;
  group.userData.axle = axle;
  group.userData.pitch = pitch;
  return group;
}

/**
 * ⚠️ **HOW FAR THROUGH ITS THROW A CATAPULT'S ARM IS, AS A PURE FUNCTION OF SIM STATE.**
 *
 * 0 at rest, 1 at the top of the fling. `lastFireAt` is stamped on the tick the bucket leaves
 * (`bbLaunch`) and `BB_DUMP_RELOAD_S` is how long the mechanism takes to re-arm, so the whole
 * animation is those two numbers and `world.time` — **no new per-tick wire field, and nothing
 * stored in the renderer**, which is what lets a spectator, a replay and a reconciled client all
 * draw the same arm at the same instant.
 *
 * The shape is a SNAP and a RETURN: up over `SNAP` of the reload (0.075 s at the shipped 0.75)
 * and easing back over the rest. The fling is one motion, so the picture is one motion.
 */
const DUMP_SNAP = 0.1;
function dumpThrowPhase(world: World, r: RobotState): number {
  const u = (world.time - r.lastFireAt) / BB_DUMP_RELOAD_S;
  if (!(u >= 0) || u >= 1) return 0;
  if (u < DUMP_SNAP) return u / DUMP_SNAP;
  const k = (u - DUMP_SNAP) / (1 - DUMP_SNAP);
  return (1 - k) * (1 - k); // ease out of the throw, slower than it went up
}

/** how far the arm swings at full throw (rad, about the pivot shaft). APPROX. */
const DUMP_THROW_ANGLE = 1.05;

/**
 * THE DUMPER — a CATAPULT, not a flywheel and not a pouring tray: `bbLaunch` flings its whole
 * bucket over one edge in one motion (`bbDumpCluster`, owner 2026-09-19). Two throwing arms off a
 * shaft well inside the frame, a small open bucket between them sized for the four seats, and the
 * release lip at the mounted edge `BB_LAUNCH_Z0` off the tile, so the elements leave where the sim
 * says they do. APPROX size: BIOBUZZ publishes no dumper hardware.
 *
 * ⚠️ **THE ARM IS ITS OWN NODE, PIVOTED ON THE SHAFT.** Everything that swings — floor, arms, back
 * wall, lip — hangs off `bb-dump-arm`, whose origin IS the shaft; the shaft itself and the two
 * posts that carry it stay on the chassis. The per-frame sync rotates that one node by
 * `dumpThrowPhase`, and nothing else about the dumper moves.
 */
function buildDumper(
  spec: RobotSpec,
  launcher: BbLauncherSpec,
  /** an IMPORT's release line in the firing edge's frame (`dumperFrame`, the sim's
   *  `bbImportLaunchLine`) and its lip height (`bbDumpZ`); absent is the standard edge and tray */
  at?: { dist: number; span: number; lateral: number; z: number; room?: number },
  /** the robot's detail level (`ROBOT_LOD`): High breaks the bucket's and the posts' edges */
  detail: BbWheelDetail = 'high',
): THREE.Group {
  const edge = bbShooterEdgeOf({ shooterMount: launcher.mount });
  const { dist, span } = at ?? edgeGeom(spec, edge);
  const lipZ = at ? at.z : BB_LAUNCH_Z0 + bbBodyLift(spec);
  const group = new THREE.Group();
  group.name = 'robot:dumper';
  group.rotation.z = EDGE_ANGLE[edge];
  // the line's centre across the edge, in the robot frame (0 on a standard robot)
  if (at) group.position.set(EDGE_PERP[edge].x * at.lateral, EDGE_PERP[edge].y * at.lateral, 0);
  const half = span * 0.86;
  // an IMPORT's tray reaches back no further than its hull does behind the placed lip
  const pivot = dist - (at?.room !== undefined ? Math.max(2, Math.min(8, at.room * 0.8)) : Math.min(8, dist * 0.8));
  const lip = dist - 0.7;
  const len = lip - pivot;
  const shaftZ = lipZ - 2.3;
  const base = at ? BB_DECK_Z : bbMarkDeck(spec)[2];
  const mat = solidMat(DUMPER_BUCKET, 0.5, 0.3);
  const dc = edgeFor(detail, 0.03);
  const dk = dc > 0 ? `|c${dc}` : '';

  // the FIXED half: the shaft and the posts that stand it off the deck.
  const mount = framePart(`dumpmount:${half.toFixed(2)}|${pivot.toFixed(2)}|${shaftZ.toFixed(3)}|${base.toFixed(2)}${dk}`, () => {
    const parts: THREE.BufferGeometry[] = [];
    const shaft = new THREE.CylinderGeometry(0.34, 0.34, half * 2, roundSeg(detail, 8, 16));
    shaft.translate(pivot, 0, shaftZ);
    parts.push(shaft);
    for (const s of [1, -1] as const) {
      // an A-frame, as High's is
      parts.push(hexa((x, y, z) => [pivot + x * (z > 0 ? 0.42 : 1.15), s * (half - 0.1) + y * 0.1, z > 0 ? shaftZ + 0.42 : base]));
    }
    return parts;
  });
  group.add(cast(new THREE.Mesh(mount, mat), 'alu'));

  // the SWINGING half, built about the shaft so the node's own rotation IS the throw.
  const arm = new THREE.Group();
  arm.name = 'bb-dump-arm';
  arm.position.set(pivot, 0, shaftZ);
  const tray = framePart(`dumper:${len.toFixed(2)}|${half.toFixed(2)}${dk}`, () => {
    const parts: THREE.BufferGeometry[] = [];
    const dz = lipZ - shaftZ;
    // High's bucket in flat plates (`dressDumper`): a floor tilted up toward the lip, a back wall
    // over the pivot, and one plate a side that is the throwing arm and the wall in one
    const floor = (x: number): number => dz - 1.5 + Math.tan(0.22) * (x - len / 2);
    const top = dz - 1.2 + BB_DUMP_SEAT_PITCH;
    const yp = half - 0.45;
    parts.push(hexa((x, y, z) => [x > 0 ? len : 0.35, y * yp, floor(x > 0 ? len : 0.35) + z * 0.08]));
    parts.push(hexa((x, y, z) => [0.38 + x * 0.06, y * yp, z > 0 ? top - 0.15 : floor(0.4)]));
    const side: BbPt[] = [[-0.45, -0.4], [len, floor(len) - 0.42], [len, floor(len) + 0.35], [len * 0.62, top], [-0.45, top]];
    for (const s of [1, -1] as const) parts.push(plateExtrude(polyPath(new THREE.Shape(), side, false), 0.16, dc).rotateX(Math.PI / 2).translate(0, s * yp + 0.08, 0));
    return parts;
  });
  arm.add(cast(new THREE.Mesh(tray, mat), 'alu'));
  group.add(arm);
  group.userData.dumpArm = arm;
  return group;
}

/**
 * ONE ROBOT'S `THREE.Group`, BUILT FROM ITS SPEC — and the ONLY generator there is.
 *
 * The builder's 3D preview (`renderPreview.ts`) and the saved-robot thumbnails call THIS
 * function, not a second drawing of the same robot: that is roadmap item 1's stated risk
 * ("preview and match must not drift") answered structurally rather than by a habit. It takes a
 * spec, an id and an alliance rather than a `RobotState` for exactly that reason — a preview has
 * no pose, no hopper and no world, and asking it to fake one would have been the seam where the
 * two pictures started to differ.
 *
 * ── THE ALLIANCE AND THE COSMETIC COLOUR (roadmap item 1) ──────────────────────────────────
 * The chassis FILL is the supporter cosmetic (`chassisFill`, the 7-key allowlist in
 * `src/config.ts`) — it goes on the sheet parts: the top plate, the pods' lids and guards, the end
 * plates' sheet and the belly pan (`buildFrame`) — and the ALLIANCE is
 * the sign panel (the red/blue silhouette line was removed 2026-09-21; the name label over the
 * robot carries the alliance now). Scoping the cosmetic to the FILL is what keeps it from ever making a red
 * robot read as blue, which is the one thing a cosmetic may not do here.
 */
export function buildRobotGroup(
  spec: RobotSpec,
  id: number,
  alliance: Alliance,
  /** ⚠️ THE TIER'S DETAIL LEVEL, AND THE ONLY THING A TIER MAY CHANGE ABOUT THIS ROBOT
   *  (`WHEEL_LOD`, `ROBOT_LOD`). It defaults to `high`, which the RENDER lane builds; the live scene
   *  and the builder preview pass their own (`bbWheelDetail`), and the match's `sync` rebuilds a
   *  group when it changes. */
  detail: BbWheelDetail = 'high',
): THREE.Group {
  // every cached part this build uses is counted against the group — see `FRAME_REFS`
  const outer = frameClaims;
  const claims = new Set<string>();
  frameClaims = claims;
  try {
    const group = buildRobotGroupParts(spec, id, alliance, detail);
    group.userData.frameKeys = [...claims];
    for (const k of claims) FRAME_REFS.set(k, (FRAME_REFS.get(k) ?? 0) + 1);
    return group;
  } finally {
    frameClaims = outer;
    evictFrameParts();
  }
}
function buildRobotGroupParts(spec: RobotSpec, id: number, alliance: Alliance, detail: BbWheelDetail): THREE.Group {
  // AN IMPORTED ROBOT is built by the same generator, from its own parts (`buildImportedRobot`
  // below), so the match and the builder preview still share one function and one key
  if (spec.imported) return buildImportedRobot(spec, spec.imported, id, alliance, detail);
  const group = new THREE.Group();
  group.name = `robot:${id}`;
  const launcher = bbLauncherOf(spec, 0);
  const lift = bbLiftOf(spec);
  // COSMETICS: see `render/drawRobot.ts`'s header — `accent`/`decal`/`plate` land on `RobotSpec`
  // on a parallel lane; `clampCosmetics` is shape-safe against a spec that does not declare them
  // yet. The FILL is the cosmetic (see below); the ALLIANCE is the signs (and the name label).
  const cosm = clampCosmetics(spec);
  const accent = accentFill(cosm.accent, spec.chassisColor);
  const print = printTint(spec, alliance);

  for (const part of buildFrame(spec, detail)) group.add(part);
  for (const part of buildEndPlates(spec, id)) group.add(part);
  const wheels = buildWheels(spec, accent, detail);
  for (const w of wheels.nodes) group.add(w);
  for (const m of buildBody(spec, id, detail, print)) group.add(m);
  // High's hardware is a chunk of its own, fetched by the first High build (`bbLoadBay`)
  if (ROBOT_LOD[detail].bay && !BAY) void bbLoadBay();
  // the handles the per-frame sync poses a MOVING drivetrain with. Absent for the three that do
  // not move (a preview has no `RobotState` at all, so both lists are simply empty there).
  group.userData.swervePods = wheels.pods;
  group.userData.butterflySets = { traction: wheels.traction, roller: wheels.roller };
  group.userData.spinWheels = wheels.spin;

  // NO EDGE LINE ROUND THE CHASSIS. There were two — a red/blue ALLIANCE line and a dark halo under
  // it. The owner removed the first (2026-09-21) and then the second ("without the alliance
  // outline, the robot now just has a black outline. fix this"): a lit, shaded body has its own
  // edges, and a drawn line round it only ever existed to carry the alliance colour.

  // which end is the front (`bbFrontMarks`, `parts.ts`, has why it does not follow REVERSED)
  for (const part of buildFrontMarks(spec, id)) group.add(part);

  // THE DECAL — a baked CanvasTexture on the top plate (the `getSignTexture` technique), cached per
  // decal key × accent colour. `'none'` adds no node, matching a default-cosmetic build's node
  // set byte-for-byte. It sits a hair above the deck's own top face so it never z-fights it.
  if (cosm.decal !== 'none') {
    // printed on a clear sheet over the top plate, so it runs across the pockets
    const top = bbTopPlate(spec, detail);
    const [xs, ys] = [top.outline.map((p) => p[0]), top.outline.map((p) => p[1])];
    const [x0, y0] = [Math.min(...xs), Math.min(...ys)];
    const [L, W] = [Math.max(...xs) - x0, Math.max(...ys) - y0];
    const decalMat = new THREE.MeshStandardMaterial({ map: getDecalTexture(cosm.decal, accent, L / W), roughness: 0.7, transparent: true });
    const shape = polyPath(new THREE.Shape(), top.outline, false);
    for (const h of top.bores) shape.holes.push(polyPath(new THREE.Path(), h, true));
    const decalGeo = new THREE.ShapeGeometry(shape);
    const at = decalGeo.getAttribute('position');
    decalGeo.setAttribute('uv', new THREE.Float32BufferAttribute(Array.from({ length: at.count }, (_, i) => [(at.getX(i) - x0) / L, (at.getY(i) - y0) / W]).flat(), 2));
    const decal = new THREE.Mesh(decalGeo, decalMat);
    decal.name = `robot:${id}:decal`;
    decal.position.set(0, 0, top.z + 0.03);
    group.add(tag(decal, 'vinyl'));
  }

  // THE TWO ROBOT SIGNS (R401: "Minimum of two ROBOT SIGNS per ROBOT … on opposite or adjacent
  // surfaces"). Both side plates is the OPPOSITE case, and it is the one that reads from either
  // side of the FIELD — the header above has the rule text and every dimension's citation. ONE
  // texture and ONE geometry serve both; only the orientation differs, and neither is mirrored.
  const signTex = getSignTexture(bbRobotSignText(spec), alliance, plateFontOf(spec).key);
  const signGeo = new THREE.PlaneGeometry(BB_SIGN_W, BB_SIGN_H);
  const signMat = new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.6 });
  // THE PLATE — a frame round the sign placard (`docs/cosmetics-plan.md` §3.4). `'classic'` is no
  // frame, so it adds no node either, same rule as the decal. The placard's own fill/number stay
  // untouched — only a frame sits a hair further out, in front of it.
  const plateGeo = cosm.plate !== 'classic' ? buildSignPlateGeometry(cosm.plate) : null;
  const plateMat = plateGeo ? solidMat(cosm.plate === 'bold' ? accent : PLATE_SILVER, 0.5, cosm.plate === 'bold' ? 0.3 : 0.6) : null;
  for (const [side, where] of [[1, 'left'], [-1, 'right']] as const) {
    const sign = new THREE.Mesh(signGeo, signMat);
    sign.name = `robot:${id}:sign:${where}`;
    // R401.D — supported by the structure of the ROBOT: it sits ON the side plate, a hair proud
    // of it, and centred on the drivetrain band. `BB_PLATE_H` is 4.6 in, so a 2.75-in plate has
    // clearance top and bottom on every chassis this builder can make.
    sign.position.set(0, side * (spec.width / 2 + 0.05), BB_PLATE_H * 0.5);
    sign.quaternion.copy(bbRobotSignOrientation(side));
    group.add(tag(sign, 'vinyl'));
    if (plateGeo && plateMat) {
      const plate = new THREE.Mesh(plateGeo, plateMat);
      plate.name = `robot:${id}:plate:${where}`;
      plate.position.set(0, side * (spec.width / 2 + 0.05 + 0.02), BB_PLATE_H * 0.5);
      plate.quaternion.copy(bbRobotSignOrientation(side));
      group.add(tag(plate, cosm.plate === 'bold' ? 'fill' : 'alu'));
    }
  }

  const intake = buildIntake(spec, print, detail);
  for (const n of intake.nodes) group.add(n);
  group.userData.intakeRollers = intake.rollers;
  group.userData.sideRollers = intake.sideRollers;
  group.userData.rampPivots = intake.rampPivots;
  group.userData.intakeStages = intake.stages;

  const heads: THREE.Group[] = [];
  const pitches: THREE.Group[] = [];
  if (bbIsTurreted(launcher)) {
    const t0 = buildTurret(spec, launcher.mount, 0, detail);
    group.add(t0);
    heads.push(t0.userData.head as THREE.Group);
    pitches.push(t0.userData.pitch as THREE.Group);
    if (launcher.kind === 'twinturret' && launcher.mount2) {
      // ⚠️ `1`, AND IT IS NOT A LABEL. Turret 1 is the NECTAR exit (`bbTurretFor`), and a NECTAR
      // is 3.6 in where a POLLEN is 2.8 — so this head is built to a different dimension set and
      // releases from a different muzzle, which is the sim's own answer too.
      const t1 = buildTurret(spec, launcher.mount2, 1, detail);
      group.add(t1);
      heads.push(t1.userData.head as THREE.Group);
      pitches.push(t1.userData.pitch as THREE.Group);
    }
  } else if (launcher.kind === 'dumper') {
    const d = buildDumper(spec, launcher, undefined, detail);
    group.add(d);
    group.userData.dumpArm = d.userData.dumpArm;
  } else if (launcher.kind === 'fixed') {
    const f = buildFixedShooter(spec, undefined, detail);
    group.userData.fixedPitch = f.userData.pitch;
    group.add(f);
  }
  // A BUILT ROBOT'S HOOD STARTS WHERE A SPAWNED ONE DOES — `BB_TURRET_PITCH_REST`, an elevation the
  // aim solve actually produces. The match's `sync` overwrites it on its first frame; the builder
  // preview and the saved-robot thumbnails never sync, so this is the pose they show.
  for (const p of pitches) poseHood(p, BB_TURRET_PITCH_REST);
  group.userData.turretHeads = heads;
  group.userData.turretPitches = pitches;
  group.userData.launcher = launcher;

  if (lift) {
    const tube = buildBoxTube(spec, lift.mount, id, detail);
    group.add(tube.node);
    group.userData.tubeStages = tube.stages;
    group.userData.tube = tube.rig;
  }

  if (heads.length) restTurretHeads(group, heads, [...intake.nodes, ...group.children.filter((c) => c.name === 'bb-turret' || c.name.endsWith(':tube'))]);
  if (ROBOT_LOD[detail].bay && BAY) BAY.dress(group, spec, id, alliance, print);
  return group;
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
 * as an open tower, the wheels at `importedWheels`, the front marks, the signs, and this file's
 * own intake / launcher / Box Tube where the accessors put them, so the build reads the way a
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
      const t0 = buildTurret(spec, launcher.mount, 0, detail);
      t0.position.z += bbImportTurretAxleZ(spec, 0) - BB_TURRET_AXLE_Z;
      group.add(t0);
      heads.push(t0.userData.head as THREE.Group);
      pitches.push(t0.userData.pitch as THREE.Group);
      if (launcher.kind === 'twinturret' && launcher.mount2) {
        const t1 = buildTurret(spec, launcher.mount2, 1, detail);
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
      const f = buildFixedShooter(spec, bbFixedLocal(spec), detail);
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

/** the rest yaws `restTurretHeads` tries, in order of preference: forward, square, back, diagonal */
const TURRET_REST_YAWS = [0, Math.PI / 2, -Math.PI / 2, Math.PI, Math.PI / 4, -Math.PI / 4, (3 * Math.PI) / 4, (-3 * Math.PI) / 4];
/** a head sample closer than this to another part counts as touching it (in) */
const TURRET_REST_PAD = 0.1;
/** the sample spacing over each head part (in), and the most samples along one of its edges. At
 *  3 per edge, a head plate crossed an intake by 1–1.8 in between samples on ~300 double turrets. */
const TURRET_REST_STEP = 0.75;
const TURRET_REST_MAX_N = 10;

/**
 * ⚠️ **THE TURRETS' REST YAW, MEASURED OFF THE BUILT PARTS** (owner, 2026-09-28: "The robot itself
 * has a lot of overlapping parts"). The match's `sync` aims every head from the sim on its first
 * frame; the builder preview and the saved-robot thumbnails never sync, so this is the pose they
 * show. Built facing +x, a head ran its plate and flywheel through the other turret on every
 * front/back or corner pair of a DOUBLE turret, and through a Box Tube stage beside it; a fixed
 * "side by side" rule traded those for heads over an intake or into a tube cell on the other side.
 *
 * So each candidate in `TURRET_REST_YAWS` is TRIED: both heads (a double turret's stay parallel)
 * are set to it, and a grid (`TURRET_REST_STEP`) over every head mesh's own box is counted against the boxes of
 * the parts it could hit — the intakes, the Box Tube and the other turret. The first yaw with the
 * fewest samples inside one wins, so a build with nothing in the way keeps its heads forward.
 */
function restTurretHeads(group: THREE.Group, heads: readonly THREE.Group[], obstacles: readonly THREE.Object3D[]): void {
  group.updateMatrixWorld(true);
  const toGroup = group.matrixWorld.clone().invert();
  const within = (o: THREE.Object3D, roots: readonly THREE.Object3D[]): boolean => {
    for (let n: THREE.Object3D | null = o; n; n = n.parent) if (roots.includes(n)) return true;
    return false;
  };
  const meshesOf = (roots: readonly THREE.Object3D[]): THREE.Mesh[] => {
    const out: THREE.Mesh[] = [];
    for (const r of roots) r.traverse((o) => (o as THREE.Mesh).isMesh && out.push(o as THREE.Mesh));
    return out;
  };
  const boxOf = (m: THREE.Mesh): THREE.Box3 => {
    if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
    return m.geometry.boundingBox!;
  };
  const m = new THREE.Matrix4();
  const p = new THREE.Vector3();
  const score = (): number => {
    group.updateMatrixWorld(true);
    let hits = 0;
    for (const h of heads) {
      // everything but THIS head's own turret — the other turret's head moves with the candidate
      const own = h.parent!;
      const boxes = meshesOf(obstacles)
        .filter((o) => !within(o, [own]))
        .map((o) => boxOf(o).clone().applyMatrix4(m.multiplyMatrices(toGroup, o.matrixWorld)).expandByScalar(TURRET_REST_PAD));
      for (const mesh of meshesOf([h])) {
        const b = boxOf(mesh);
        m.multiplyMatrices(toGroup, mesh.matrixWorld);
        const n = [b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z].map((s) => Math.min(TURRET_REST_MAX_N, Math.max(2, Math.ceil(s / TURRET_REST_STEP) + 1)));
        for (let i = 0; i < n[0]; i++)
          for (let j = 0; j < n[1]; j++)
            for (let k = 0; k < n[2]; k++) {
              p.set(
                b.min.x + ((b.max.x - b.min.x) * i) / (n[0] - 1),
                b.min.y + ((b.max.y - b.min.y) * j) / (n[1] - 1),
                b.min.z + ((b.max.z - b.min.z) * k) / (n[2] - 1),
              ).applyMatrix4(m);
              if (boxes.some((q) => q.containsPoint(p))) hits++;
            }
      }
    }
    return hits;
  };
  // together first, so a double turret's heads stand parallel whenever that is clear…
  let best = TURRET_REST_YAWS[0];
  let hits = Infinity;
  for (const yaw of TURRET_REST_YAWS) {
    for (const h of heads) h.rotation.z = yaw;
    const s = score();
    if (s < hits) [best, hits] = [yaw, s];
    if (s === 0) break;
  }
  for (const h of heads) h.rotation.z = best;
  // …and each on its own, the other held, when it is not. Swept over 1,947 turreted builds, a
  // head stood in another assembly on 876 facing forward, 60 with the heads together, 48 apart —
  // a double turret at a corner with a Box Tube in the next cell, where no pose is clear.
  if (heads.length > 1) {
    for (let pass = 0; pass < 2 && hits > 0; pass++) {
      for (const h of heads) {
        let keep = h.rotation.z;
        for (const yaw of TURRET_REST_YAWS) {
          h.rotation.z = yaw;
          const s = score();
          if (s < hits) [keep, hits] = [yaw, s];
        }
        h.rotation.z = keep;
      }
    }
  }
  group.updateMatrixWorld(true);
}

/** THE FRONT ARROW, painted on the solid band along the top plate's front edge: apex, base, half width
 *  and centre, or `null` where a mechanism stands on all of it */
export function bbDeckMark(spec: RobotSpec): { apex: number; base: number; half: number; cy: number } | null {
  const [, x1, z] = bbMarkDeck(spec);
  const [len, half] = [0.8, 1.2];
  const apex = x1 - 0.15;
  const base = apex - len;
  const B = bbBodyLayout(spec).box;
  const lim = (B ? Math.min(B.y1, -B.y0) - bbBodyLayout(spec).run[0] : spec.width / 2) - 0.2 - half;
  const keep = bbChassisKeepOuts(spec).filter((k) => k.z0 < z + 0.05 && k.z1 > z);
  const bores = bbTopPlate(spec, 'low').bores;
  const gears = bbDeflectorBays(spec).flatMap((b) => [b?.yawDrive, b?.tiltDrive].flatMap((g) => g?.box ?? []));
  const clear = (cy: number): boolean =>
    keep.every((k) => {
      const [dx, dy] = [Math.max(base - k.cx, 0, k.cx - apex), Math.max(Math.abs(k.cy - cy) - half, 0)];
      return k.r !== undefined ? Math.hypot(dx, dy) > k.r + 0.1 : dx > k.hx! + 0.1 || dy > k.hy! + 0.1;
    }) && !bores.some((b) => b.some((p) => p[0] > base - 0.1 && Math.abs(p[1] - cy) < half + 0.1)) &&
    !gears.some((g) => g.x1 > base && g.y1 > cy - half && g.y0 < cy + half);
  for (let i = 0; i * 0.25 <= lim; i++) for (const cy of i ? [i * 0.25, -i * 0.25] : [0]) if (clear(cy)) return { apex, base, half, cy };
  return null;
}

/** THE FRONT ARROW, 3D (`bbDeckMark`). `bbFrontMarks`' bars and chevron are the 2D sprite's alone. */
export function buildFrontMarks(spec: RobotSpec, id: number): THREE.Object3D[] {
  const a = bbDeckMark(spec);
  if (!a) return [];
  const geo = framePart(`front:arrow|${[a.apex, a.base, a.cy].map((v) => v.toFixed(3))}`, () => [
    new THREE.ShapeGeometry(polyPath(new THREE.Shape(), [[a.apex, a.cy], [a.base, a.cy + a.half], [a.base, a.cy - a.half]], false)),
  ]);
  const arrow = tag(new THREE.Mesh(geo, solidMat(BB_FRONT_INK, 0.45, 0.05)), 'paint');
  arrow.name = `robot:${id}:front:arrow`;
  arrow.position.set(0, 0, bbMarkDeck(spec)[2] + 0.03);
  return [arrow];
}

/**
 * THE BOX TUBE — a vertical two-stage box-tube slide on a pivot at the frame rail, with a wrist
 * and a claw on top. `config.ts`'s "THE BOX TUBE" block is the design and the list of what the
 * old telescoping arm got wrong; this builds its boxes (`bbBoxTubeStowedBoxes`) and nothing the
 * block does not name, so the 2D sprite, this mesh and the collider are one geometry.
 *
 * NODES (all in the tower frame: x = u outward, y = v, z up, origin on the pivot axle):
 *   tube            the base, fixed: pivot plates, axle, pivot pulley + belt, string spool
 *   tube:pitch      the lean, about the axle (y); carries the three tubes
 *   tube:s0…s2      the tubes; s1 and s2 slide along z by one stage extension each
 *   tube:level      on top of s2, un-leans, so the wrist stays level whatever the lean
 *   tube:yaw        the claw's bearing about the mast axis
 *   tube:swing      the wrist hinge; the claw hangs down (0) or swings level (π/2)
 *   tube:jaw:l/r    the two jaws, opening about the palm
 *   tube:claw       an empty marker at the claw centre — what the RENDER lane measures
 */
export function buildBoxTube(
  spec: RobotSpec,
  mount: BbMountPos,
  id: number,
  /** the robot's detail level (`ROBOT_LOD`): High breaks the base plates' edges */
  detail: BbWheelDetail = 'high',
): { node: THREE.Group; stages: THREE.Object3D[]; rig: BbTubeRig } {
  const place = bbPlacePointLocal(spec);
  const frame = bbBoxTubeFrame(spec, mount, place);
  const stageTable = bbBoxTubeStages(frame.placeDist);
  const L = stageTable.sectionLen;
  const node = new THREE.Group();
  node.name = `robot:${id}:tube`;
  node.position.set(frame.outer.x, frame.outer.y, BB_BOX_TUBE_Z);
  node.rotation.z = Math.atan2(frame.uy, frame.ux);
  const baseYaw = node.rotation.z;

  // ── THE BASE: the boxes `bbBoxTubeStowedBoxes` names, plus the round parts inside them ──────
  const boxes = bbBoxTubeStowedBoxes(frame, stageTable);
  const plateMat = solidMat(ALU_DK, 0.55, 0.35);
  const darkMat = solidMat(MOTOR, 0.6, 0.2);
  // High breaks the base plates' edges; the tubes keep square ones, because each is four walls
  // butted at the corners and a break on each wall would open a groove down every corner
  const baseC = edgeFor(detail, 0.04);
  const base = cast(
    new THREE.Mesh(
      framePart(`tube:base|${L.toFixed(3)}${baseC > 0 ? `|c${baseC}` : ''}`, () => {
        const parts: THREE.BufferGeometry[] = [];
        for (const b of boxes) {
          if (b.what !== 'plate') continue;
          parts.push(chamferBoxAt(b.u1 - b.u0, b.v1 - b.v0, b.z1 - b.z0, (b.u0 + b.u1) / 2, (b.v0 + b.v1) / 2, (b.z0 + b.z1) / 2, baseC));
        }
        // the axle, through both plates and the base tube's foot. It stops `BB_PROUD` INSIDE the
        // pulley and the spool flange: ending exactly in their outer faces put its end caps in the
        // same plane as a different material, which z-fights, and standing proud of them would put
        // it outside the tower's collider boxes.
        const vOut = BB_BOX_TUBE_SECTIONS[0] / 2 + BB_BOX_TUBE_PLATE_GAP + BB_BOX_TUBE_PLATE_T + BB_BOX_TUBE_DRUM_T - BB_PROUD;
        const axle = new THREE.CylinderGeometry(0.16, 0.16, vOut * 2, 12);
        parts.push(axle);
        return parts;
      }),
      plateMat,
    ),
    'dark',
  );
  base.name = `robot:${id}:tube:pivot`;
  node.add(base);
  const drums = cast(
    new THREE.Mesh(
      framePart(`tube:drums`, () => {
        const parts: THREE.BufferGeometry[] = [];
        const v0 = BB_BOX_TUBE_SECTIONS[0] / 2 + BB_BOX_TUBE_PLATE_GAP + BB_BOX_TUBE_PLATE_T;
        const t = BB_BOX_TUBE_DRUM_T;
        const r = BB_BOX_TUBE_DRUM_R;
        // +v: the PIVOT PULLEY, and its belt running down into the deck to the motor under it
        const pulley = new THREE.CylinderGeometry(r, r, t, 20);
        pulley.translate(0, v0 + t / 2, 0);
        parts.push(pulley);
        const deck = BB_DECK_Z - BB_BOX_TUBE_Z;
        for (const su of [1, -1] as const) {
          const len = -deck + 0.05;
          parts.push(boxAt(0.06, t * 0.8, len, su * (r - 0.03), v0 + t / 2, deck + len / 2 - 0.05));
        }
        // −v: the STRING SPOOL — a drum between two flanges
        const drum = new THREE.CylinderGeometry(r * 0.6, r * 0.6, t, 16);
        drum.translate(0, -(v0 + t / 2), 0);
        parts.push(drum);
        for (const dv of [0.02, t - 0.02]) {
          const flange = new THREE.CylinderGeometry(r, r, 0.04, 20);
          flange.translate(0, -(v0 + dv), 0);
          parts.push(flange);
        }
        return parts;
      }),
      darkMat,
    ),
    'nylon',
  );
  drums.name = `robot:${id}:tube:drive`;
  node.add(drums);

  // ── THE LEAN, AND THE THREE TUBES ON IT ──────────────────────────────────────────────────────
  const pitch = new THREE.Group();
  pitch.name = `robot:${id}:tube:pitch`;
  node.add(pitch);
  const tubeMat = solidMat(ALU, 0.4, 0.45);
  const collarMat = solidMat(MOTOR, 0.7, 0.05);
  const stages: THREE.Object3D[] = [];
  let top: THREE.Object3D = pitch;
  for (let i = 0; i < BB_BOX_TUBE_SECTIONS.length; i++) {
    const w = BB_BOX_TUBE_SECTIONS[i];
    // each tube spans [−BASE_BELOW, L − BASE_BELOW] along its own z, so a stage offset by `d` has
    // its top face at `L − BASE_BELOW + d`
    const geo = framePart(`tube:${w}|${L.toFixed(3)}`, () => {
      const wall = BB_BOX_TUBE_WALL;
      const zc = L / 2 - BB_BOX_TUBE_BASE_BELOW;
      const parts: THREE.BufferGeometry[] = [];
      // HOLLOW, as four walls, so the mouth reads as a tube and the next stage visibly slides in it
      for (const s of [1, -1] as const) {
        parts.push(boxAt(w, wall, L, 0, (s * (w - wall)) / 2, zc));
        parts.push(boxAt(wall, w - wall * 2, L, (s * (w - wall)) / 2, 0, zc));
      }
      return parts;
    });
    const mesh = cast(new THREE.Mesh(geo, tubeMat), 'extr');
    mesh.name = `robot:${id}:tube:s${i}`;
    // NESTED: each stage hangs off the one it slides in, so a stage's own `position.z` is its
    // extension out of its parent and the tip rides on the last one
    (i === 0 ? pitch : stages[i - 1]).add(mesh);
    stages.push(mesh);
    // the BEARING BLOCK at the mouth of every tube that another slides in (not the last).
    // ⚠️ IT STANDS PROUD OF ITS TUBE'S TOP, AND EACH ONE HIGHER THAN THE LAST. Flush, its top face
    // shared a plane with the tube's wall tops (dark on aluminium: z-fighting), and stowed, every
    // stage's top is at the same height, so the next block down covers the same ring as this one.
    if (i < BB_BOX_TUBE_SECTIONS.length - 1) {
      const collar = cast(
        new THREE.Mesh(
          // keyed on the section length too: the block sits at the tube's TOP, and `L` varies with
          // where the tube stands (a key without it handed a second robot the first one's blocks)
          framePart(`tube:collar:${w}:${i}|${L.toFixed(3)}`, () => {
            const h = 0.35;
            const parts: THREE.BufferGeometry[] = [];
            const o = w + 2 * BB_BOX_TUBE_COLLAR;
            // the bore clears the next stage by `BB_PROUD` a side: cut to its exact width, the
            // block's inner faces lay in the planes of this tube's own inner wall faces
            const inner = BB_BOX_TUBE_SECTIONS[i + 1] + 2 * BB_PROUD;
            const zc = L - BB_BOX_TUBE_BASE_BELOW - h / 2 + BB_PROUD * (i + 1);
            for (const s of [1, -1] as const) {
              parts.push(boxAt(o, (o - inner) / 2, h, 0, (s * (o + inner)) / 4, zc));
              parts.push(boxAt((o - inner) / 2, inner, h, (s * (o + inner)) / 4, 0, zc));
            }
            return parts;
          }),
          collarMat,
        ),
        'nylon',
      );
      collar.name = `robot:${id}:tube:s${i}:block`;
      mesh.add(collar);
    }
    top = mesh;
  }

  // ── THE WRIST AND THE CLAW, on top of the last stage ────────────────────────────────────────
  const tip = new THREE.Group();
  tip.name = `robot:${id}:tube:tip`;
  tip.position.z = L - BB_BOX_TUBE_BASE_BELOW;
  top.add(tip);
  const level = new THREE.Group();
  level.name = `robot:${id}:tube:level`;
  tip.add(level);
  const wrist = cast(
    new THREE.Mesh(
      framePart('tube:wrist', () => {
        // a hair under `BB_BOX_TUBE_WRIST_TOP`, so the yoke's top bar lying across it is the top face
        // there rather than a second one in the same plane
        const w = BB_BOX_TUBE_WRIST_HALF * 2;
        const h = BB_BOX_TUBE_WRIST_TOP - BB_PROUD;
        return [boxAt(w, w * 0.8, h, 0, 0, h / 2)];
      }),
      darkMat,
    ),
    'nylon',
  );
  wrist.name = `robot:${id}:tube:wrist`;
  level.add(wrist);
  const yaw = new THREE.Group();
  yaw.name = `robot:${id}:tube:yaw`;
  level.add(yaw);
  // the YOKE the wrist servo turns: a top bar out to the hinge and two cheeks either side of it
  const yoke = cast(
    new THREE.Mesh(
      framePart('tube:yoke', () => {
        const half = BB_BOX_TUBE_ARM_W / 2 + 0.06;
        const x0 = BB_BOX_TUBE_WRIST_HALF - 0.25;
        const x1 = BB_BOX_TUBE_YOKE_OUT;
        const parts = [boxAt(x1 - x0, half * 2 + 0.12, 0.1, (x0 + x1) / 2, 0, BB_BOX_TUBE_WRIST_TOP - 0.05)];
        // (the whole yoke stays inside `BB_BOX_TUBE_CLAW_HALF` across, which the collider reads)
        for (const sg of [1, -1] as const) {
          parts.push(boxAt(0.3, 0.06, BB_BOX_TUBE_WRIST_TOP - BB_BOX_TUBE_WRIST_H + 0.12, BB_BOX_TUBE_WRIST_E, sg * (half + 0.03), (BB_BOX_TUBE_WRIST_TOP + BB_BOX_TUBE_WRIST_H - 0.12) / 2));
        }
        return parts;
      }),
      plateMat,
    ),
    'dark',
  );
  yoke.name = `robot:${id}:tube:yoke`;
  yaw.add(yoke);
  const swing = new THREE.Group();
  swing.name = `robot:${id}:tube:swing`;
  swing.position.set(BB_BOX_TUBE_WRIST_E, 0, BB_BOX_TUBE_WRIST_H);
  yaw.add(swing);
  const ell = BB_BOX_TUBE_CLAW_REACH - BB_BOX_TUBE_WRIST_E;
  const palmAt = ell - BB_BOX_TUBE_PALM_BACK;
  const arm = cast(
    new THREE.Mesh(
      framePart('tube:arm', () => {
        const t = BB_BOX_TUBE_ARM_T;
        const w = BB_BOX_TUBE_ARM_W;
        const parts: THREE.BufferGeometry[] = [];
        // the arm, hanging along −z from the hinge; the hinge boss; the palm across its end
        parts.push(boxAt(t, w, palmAt + t / 2, 0, 0, -(palmAt - t / 2) / 2));
        // proud of the yoke cheeks it turns in (their outer faces are at ±(w/2 + 0.12))
        const boss = new THREE.CylinderGeometry(0.1, 0.1, w + 0.24 + 2 * BB_PROUD, 12);
        parts.push(boss);
        parts.push(boxAt(t, (BB_BOX_TUBE_JAW_ROOT + BB_BOX_TUBE_JAW_T) * 2, BB_BOX_TUBE_JAW_T * 1.5, 0, 0, -palmAt));
        return parts;
      }),
      plateMat,
    ),
    'dark',
  );
  arm.name = `robot:${id}:tube:arm`;
  swing.add(arm);
  const jaws: THREE.Group[] = [];
  for (const [sg, tag] of [[1, 'l'], [-1, 'r']] as const) {
    const g = new THREE.Group();
    g.name = `robot:${id}:tube:jaw:${tag}`;
    g.position.set(0, sg * BB_BOX_TUBE_JAW_ROOT, -palmAt);
    const jaw = cast(
      new THREE.Mesh(
        framePart(`tube:jaw:${tag}`, () => {
          // a finger with a short hook at its tip, turned INWARD on both jaws, so the pair reads as
          // a claw (built per side rather than mirrored: a negative scale turns a mesh inside out)
          const l = BB_BOX_TUBE_JAW_L;
          return [
            boxAt(BB_BOX_TUBE_JAW_H, BB_BOX_TUBE_JAW_T, l, 0, 0, -l / 2),
            boxAt(BB_BOX_TUBE_JAW_H, 0.28, BB_BOX_TUBE_JAW_T, 0, -sg * 0.1, -l + BB_BOX_TUBE_JAW_T / 2),
          ];
        }),
        darkMat,
      ),
      'nylon',
    );
    g.add(jaw);
    swing.add(g);
    jaws.push(g);
  }
  const claw = new THREE.Object3D();
  claw.name = `robot:${id}:tube:claw`;
  claw.position.set(0, 0, -ell);
  swing.add(claw);
  // STOWED as built: the claw hangs along the frame's stow side, which is what the builder preview
  // shows (it never syncs) and what the first sync frame starts from
  const stowPsi = Math.atan2(frame.sy, frame.sx);
  yaw.rotation.z = stowPsi - baseYaw;

  return {
    node,
    stages,
    rig: {
      frame,
      stages: stageTable,
      baseYaw,
      pitch,
      level,
      yaw,
      swing,
      jaws,
      stowPsi,
    },
  };
}

/** what `sync` needs to pose one Box Tube. */
export interface BbTubeRig {
  frame: BbBoxTubeFrame;
  stages: ReturnType<typeof bbBoxTubeStages>;
  /** the tower frame's own yaw in the robot frame (the node's rotation) */
  baseYaw: number;
  pitch: THREE.Group;
  level: THREE.Group;
  yaw: THREE.Group;
  swing: THREE.Group;
  jaws: THREE.Group[];
  /** the folded claw's bearing, robot frame */
  stowPsi: number;
}

/** pose one Box Tube at joint values `j` (`bbBoxTubeJoints`). Exported for the RENDER lane, which
 * measures the drawn claw against the flower through exactly this. */
export function poseBoxTube(group: THREE.Group, j: { lean: number; ext: number; psi: number; swing: number; jaw: number }): void {
  const rig = group.userData.tube as BbTubeRig | undefined;
  const stages = group.userData.tubeStages as THREE.Object3D[] | undefined;
  if (rig && stages) poseBoxTubeRig(rig, stages, j);
}

/** the same, for a tube built on its own (`buildBoxTube`) */
export function poseBoxTubeRig(
  rig: BbTubeRig,
  stages: THREE.Object3D[],
  j: { lean: number; ext: number; psi: number; swing: number; jaw: number },
): void {
  rig.pitch.rotation.y = Math.PI / 2 - j.lean;
  rig.level.rotation.y = -(Math.PI / 2 - j.lean);
  // nested stages: each one's own offset is one stage extension out of its parent
  for (let i = 1; i < stages.length; i++) stages[i].position.z = j.ext;
  rig.yaw.rotation.z = j.psi - rig.baseYaw;
  rig.swing.rotation.y = -j.swing;
  rig.jaws[0].rotation.x = j.jaw;
  rig.jaws[1].rotation.x = -j.jaw;
}

/** THE VISUAL HEIGHT OF THE DRIVETRAIN — where the DECK is, for anything that has to reason
 * about it without importing three.js. `BB_DECK_Z` is this number. */
export const BB_DRIVETRAIN_H = BB_PLATE_H;
/**
 * ⚠️ `BB_SHOOTER_MUZZLE_Z` IS RETIRED, AND SO IS THE IDEA BEHIND IT. It exported `BB_LAUNCH_Z0`
 * as "where the muzzle sits", which was true only while the muzzle was a CONSTANT. The release
 * follows the hood now (owner, 2026-09-19), so the muzzle is a FUNCTION of elevation and the one
 * that answers it is `bbMuzzleLocal(pitch)` in `robot.ts` — read by the sim, by the shot-path
 * predictor and by the `bb-turret-exit` node this file places. A second export here would be the
 * second number that started all of this.
 */

interface RobotEntry {
  group: THREE.Group;
  key: string;
  /** how far the Box Tube's deploy has run, 0..1 — LINEAR in time; every joint's own smoothstep
   *  is in `bbBoxTubePhases`. On the ENTRY and not on `userData`, so a `bbSpecKey` rebuild (which
   *  changes the tower) resets it instead of easing from a stale fraction. */
  tubeEase: number;
  /** the POSE the deploy runs toward (`bbBoxTubePose`), solved against the flower
   *  `bbFlowerInReach` names and HELD while it names none, so a retraction runs back down the
   *  path it came up. */
  tubeLean: number;
  tubeExt: number;
  tubePsi: number;
  tubeSwing: number;
  /** what the last frame showed of the intake clock, to tell an eject from a capture (`renderIntakeDir.ts`) */
  intake: IntakeMemo;
  /** how far the intake's stage has folded up, 0..1 of its time (-1: not posed yet), and how far each
   *  one is lifted by what is under it (rad) */
  stow: number;
  float: number[];
}

/** the elements on the tiles under a robot's stage, in the mouth's frame (`stageFloat`) */
function underStage(world: World, r: RobotState, s: BbIntakeStage): UnderStage[] {
  const L = s.lay;
  const g = s.node.parent!;
  const [ch, sh] = [Math.cos(r.heading), Math.sin(r.heading)];
  const [cg, sg] = [Math.cos(g.rotation.z), Math.sin(g.rotation.z)];
  const out: UnderStage[] = [];
  for (const b of world.balls) {
    if (b.state.kind !== 'ground') continue;
    const [dx, dy] = [b.pos.x - r.pos.x, b.pos.y - r.pos.y];
    if (dx * dx + dy * dy > 400) continue;
    const [lx, ly] = [dx * ch + dy * sh - g.position.x, dy * ch - dx * sh - g.position.y];
    const y = ly * cg - lx * sg;
    const rad = b.color === 'yellow' ? BB_POLLEN_R : BB_NECTAR_R;
    if (Math.abs(y) < L.half - Y_ARM[1] + rad * 0.3) out.push({ x: lx * cg + ly * sg, z: Math.max(0, b.z) + rad, r: rad });
  }
  return out;
}

export interface BbRobots {
  group: THREE.Group;
  /**
   * THE TIER'S WHEEL TESSELLATION, live. A PROPERTY, the same shape `BbElements.rollingSpin` is
   * and for the same reason — `renderScene.applyQuality` writes both on every settings change,
   * and the scene must not have to be torn down to answer one.
   *
   * It is the one graphics setting a ROBOT cannot apply in place (the wheel's geometry is baked
   * at build time), so `sync` folds it into the entry's rebuild key beside `bbSpecKey` and the
   * group is rebuilt on the next frame after a change. That is cheap here and nowhere near the
   * field's own mesh-detail problem: four small groups, not a 6 MB GLB refetch.
   */
  wheelDetail: BbWheelDetail;
  /** `effects` row: `minimal` stops the wheels turning (see the roll in `sync`). */
  wheelSpin: boolean;
  dispose(): void;
}

/** THE DRAWN ROLLERS' SPEED (rad/s), cosmetic. ⚠️ Not the sim's draw-in (`BB_INTAKE_DRAW_IN` at the
 *  tread is 73): sampled at 60 frames a second that is over a turn between two of the roller's ribs,
 *  so it stood still or ran backwards on screen. At this speed the widest-spaced pattern on it (the
 *  ribs, `BB_ROLLER_RIBS`) moves under half its pitch a frame, so it always reads as turning in. */
const BB_ROLLER_SPIN = 7;
/** ribs round a roller or a side roller on High: under half a pitch a frame at `BB_ROLLER_SPIN` */
export const BB_ROLLER_RIBS = 24;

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
function poseImportMotion(motion: readonly ImportedMotionNode[], world: World, r: RobotState, dt: number, wheelSpin: boolean, dir: 1 | -1): void {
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

export function buildBiobuzzRobots(): BbRobots {
  const group = new THREE.Group();
  group.name = 'bb-robots';
  const entries = new Map<number, RobotEntry>();
  let lastTime = 0;
  // the live quality dials, overwritten by `renderScene.applyQuality`; these defaults are what a
  // scene that never applies any settings at all (the smoke lanes) gets
  let wheelDetail: BbWheelDetail = 'high';
  let wheelSpin = true;

  function sync(world: World): void {
    const seen = new Set<number>();
    // the world clock, not a wall clock: this module has no business owning one, and a replay
    // scrub that jumps backwards must not spin a roller a thousand turns to catch up
    const dt = Math.max(0, Math.min(0.2, world.time - lastTime));
    const jumped = world.time < lastTime || world.time > lastTime + 1;
    lastTime = world.time;
    const placed = flowerPlacedCount(world.balls);
    for (const r of world.robots) {
      seen.add(r.id);
      // ⚠️ `bbSpecKey` PLUS THE WHEEL TIER, AND THE TIER IS NOT ADDED TO `bbSpecKey`. That key is
      // the BUILD's geometry identity and it is read outside this chunk, by the main bundle's
      // thumbnail cache (`specKey.ts`'s own header) — folding a per-device graphics setting into
      // it would make two machines disagree about whether two saved robots are the same robot.
      // This is a local rebuild key: the same spec at a different tessellation is the same build.
      //
      // An IMPORT adds its mesh state (`importedMeshKey`: placeholder → mesh when the parse lands),
      // per device for the same reason the tier is, so the group swaps on the first frame after.
      // ...and a High group whether the bay's chunk had landed (`bbLoadBay`): it is rebuilt once when it does
      const key = `${bbSpecKey(r.spec)}|${wheelDetail}|${importedMeshKey(r.spec)}${ROBOT_LOD[wheelDetail].bay && BAY ? '|bay' : ''}`;
      let entry = entries.get(r.id);
      if (!entry || entry.key !== key) {
        if (entry) {
          group.remove(entry.group);
          disposeRobotGroup(entry.group);
        }
        const g = buildRobotGroup(r.spec, r.id, r.alliance, wheelDetail);
        entry = { group: g, key, tubeEase: 0, tubeLean: Math.PI / 2, tubeExt: 0, tubePsi: 0, tubeSwing: 0, intake: newIntakeMemo(), stow: -1, float: [] };
        entries.set(r.id, entry);
        group.add(g);
      }
      entry.group.position.set(r.pos.x, r.pos.y, r.z ?? 0);
      entry.group.rotation.set(0, 0, r.heading);

      // WHICH WAY THE ROLLERS TURN: backwards while the robot ejects, read off the world (`renderIntakeDir.ts`)
      const dir = readIntakeDir(entry.intake, {
        time: world.time,
        intakeAt: r.lastIntakeAt,
        fireAt: r.lastFireAt,
        hopper: r.hopper.length,
        placed,
        sorterBusy: (world.biobuzz?.sorter?.[r.id]?.length ?? 0) > 0,
        sorting: (world.biobuzz?.sortRev?.[r.id] ?? -Infinity) > world.time,
      });

      // THE INTAKE SPINS WHEN IT IS COLLECTING. Derived from the WORLD alone (the 3D sync never
      // sees a command): a robot on auto-intake with room in its hopper is running, and so is one
      // that took an element in the last fraction of a second, which is the driver-held case.
      const rollers = entry.group.userData.intakeRollers as BbRoller[] | undefined;
      if (rollers && rollers.length > 0) {
        // ...and the robots are ENABLED — auto-intake is a standing assist, so without the gate the
        // roller kept turning through the auto→teleop transition while the sim captured nothing.
        const running =
          robotsEnabled(world) &&
          (r.autoIntake || world.time - r.lastIntakeAt < 0.4) &&
          r.hopper.length < bbHopperCap(r.spec);
        for (const roller of rollers) {
          // `phase` runs DOWN while the intake draws in: the roller's underside, where the element is,
          // moves into the robot (measured on the live node, `docs/area/biobuzz.md`)
          if (running) roller.phase -= BB_ROLLER_SPIN * dt * dir;
          roller.hub.rotation.y = -roller.phase;
        }
      }

      // THE SIDE ROLLERS SPIN WHENEVER THE SWEEPER DOES — same gate, same clock — but the two
      // wheels of a pair turn OPPOSITE senses, drawing a POLLEN in from both faces rather than
      // fighting each other.
      const sideRollers = entry.group.userData.sideRollers as BbSideRoller[] | undefined;
      if (sideRollers && sideRollers.length > 0) {
        const running =
          robotsEnabled(world) &&
          (r.autoIntake || world.time - r.lastIntakeAt < 0.4) &&
          r.hopper.length < bbHopperCap(r.spec);
        for (const sr of sideRollers) {
          if (running) sr.phase += BB_ROLLER_SPIN * dt * sr.sign * dir;
          sr.mesh.rotation.z = sr.phase;
        }
      }

      // THE RAMP EASES BETWEEN FOLDED AND DEPLOYED OFF `bbRampAt` — the WORLD clock, exactly like
      // the roller and the Box Tube, so a replay scrub that jumps backwards does not unwind it.
      // An absent `bbRampAt` sends `t` straight to 1: the robot is drawn fully at its current pose
      // rather than mid-swing from a toggle that never happened this match.
      const rampPivots = entry.group.userData.rampPivots as THREE.Group[] | undefined;
      if (rampPivots && rampPivots.length > 0) {
        // the sim's own pose, held at NECTAR bar height included (`bbRampPose`)
        const angle = BB_RAMP_DEPLOYED_ROT * bbRampPose(r, world.time);
        for (const pivot of rampPivots) pivot.rotation.y = Math.max(angle, (pivot.userData.lean as number | undefined) ?? 0);
      }
      // THE STAGE: folded up inside the starting cube or swung down (`bbIntakeStowed`), floated up over an
      // element under the roller. The state says which, not since when, so the swing is eased here,
      // and jumps to its end on a robot's first frame and across a jump of the clock.
      const stages = entry.group.userData.intakeStages as BbIntakeStage[] | undefined;
      if (stages && stages.length > 0) {
        const to = bbIntakeStowed(world, r) ? 1 : 0;
        if (entry.stow < 0 || jumped) entry.stow = to;
        entry.stow = Math.max(0, Math.min(1, entry.stow + clampAbs(to - entry.stow, dt / BB_STAGE_SWING_S)));
        const up = smoothstep01(entry.stow);
        // the bar's own swing off `bbBarAt` and `BB_BAR_DEPLOY_S`
        const t = Math.max(0, Math.min(1, (world.time - (r.bbBarAt ?? -Infinity)) / BB_BAR_DEPLOY_S));
        const down = r.bbBarOut ? smoothstep01(t) : 1 - smoothstep01(t);
        stages.forEach((s, i) => {
          const want = up < 1 ? stageFloat(s.lay, underStage(world, r, s)) : 0;
          // it rides straight up over an element, and springs back
          const was = entry!.float[i] ?? 0;
          entry!.float[i] = jumped ? want : Math.max(want, was + (want - was) * (1 - Math.exp(-dt / 0.06)));
          s.node.rotation.y = -Math.max(s.lay.fold * up, entry!.float[i]);
          if (s.bar) {
            s.bar.node.rotation.y = s.bar.up + (s.bar.down - s.bar.up) * Math.max(down, up);
            s.bar.pinion.rotation.y = (-s.bar.node.rotation.y * BAR_GEAR) / BAR_PINION;
          }
        });
      }

      // THE DRIVETRAIN POSE. Both of these are state the sim already writes and the 3D view was
      // throwing away: a swerve's four pods each slew on their OWN imperfect steering loop
      // (`moduleAngles`, corner order [FL, FR, BL, BR]) and a butterfly's driver drops one of two
      // wheel sets mid-match (`butterflyTank`). Nothing is added to the sim to feed either one.
      const pods = entry.group.userData.swervePods as THREE.Group[] | undefined;
      if (pods) for (let i = 0; i < pods.length; i++) pods[i].rotation.z = r.moduleAngles[i] ?? 0;
      const sets = entry.group.userData.butterflySets as
        | { traction: BbLiftSet[]; roller: BbLiftSet[] }
        | undefined;
      if (sets && sets.traction.length > 0) {
        // ⚠️ EACH SET'S OWN GROUNDED HEIGHT, not one `BB_WHEEL_R` for both. The corner set is a
        // 104 mm mecanum and the inboard set a 96 mm Hogback, so a shared constant would bury
        // whichever one it was not measured from 0.157 in in the tiles.
        for (const m of sets.traction) m.node.position.z = m.z + (r.butterflyTank ? 0 : BB_BUTTERFLY_LIFT);
        for (const m of sets.roller) m.node.position.z = m.z + (r.butterflyTank ? BB_BUTTERFLY_LIFT : 0);
      }

      /**
       * THE WHEELS TURN, AND THEY TURN AT THE SPEED THE ROBOT IS ACTUALLY DOING.
       *
       * ω = v/R off `r.vel` projected on the heading, integrated on the same clamped WORLD clock
       * everything else in this sync uses — so a replay scrub that jumps backwards does not
       * unwind a wheel a thousand turns, exactly as for the intake roller. The rolling radius
       * comes from the part each wheel actually is (`BbSpinWheel.r`), which is the third place
       * the 104 / 96 / 72 mm distinction has to be honoured rather than assumed.
       *
       * A mecanum's rollers are geometry ON this node, so they sweep with it and a LEFT-slant
       * wheel's rollers sweep the left-slant way for free. That is the part a painted stripe
       * could never have got right at all: a texture on a spinning cylinder keeps its slant
       * relative to the SCREEN, not to the hardware.
       *
       * `wheelSpin` is the `effects` setting's own row ("minimal — … no wheel rotation"), which
       * until now nothing implemented; `renderScene.applyQuality` sets it.
       */
      const spinning = entry.group.userData.spinWheels as BbSpinWheel[] | undefined;
      if (spinning && spinning.length > 0) {
        if (wheelSpin) {
          // each wheel at the speed its own tread moves along the way it grips: forward and back,
          // opposite on the two sides of a spin turn, and a mecanum's through its rollers on a strafe
          const hc = Math.cos(-r.heading);
          const hs = Math.sin(-r.heading);
          const vx = r.vel.x * hc - r.vel.y * hs;
          const vy = r.vel.x * hs + r.vel.y * hc;
          for (const w of spinning) w.node.rotation.y += (wheelRollSpeed(w.mount, vx, vy, r.angVel ?? 0, w.mount.corner >= 0 ? (r.moduleAngles?.[w.mount.corner] ?? 0) : 0) / w.r) * dt;
        }
      }

      // THE BOX TUBE DEPLOYS OVER THE FLOWER WHEN ONE IS IN REACH. `bbFlowerInReach` is the SIM's
      // own predicate — the same one the sprite's placement marker and the HUD chip read — so the
      // three cues cannot disagree about whether this robot can place, and the flower it NAMES is
      // the one the claw goes over. The ease is the renderer's (a rate is a function of frame
      // history) and runs off the same clamped WORLD clock the roller does, so a replay scrub that
      // jumps backwards does not unwind it.
      const rig = entry.group.userData.tube as BbTubeRig | undefined;
      if (rig) {
        const flower = bbFlowerInReach(world, r);
        const want = flower !== null ? 1 : 0;
        if (flower !== null) {
          // the bore and the flower's own normal, brought into the robot's frame: the group already
          // carries `heading` and `r.z`, so the pose is solved in the frame the nodes live in
          const f = BB_FLOWERS[flower];
          const n = FLOWER_MOUTH[f.wall];
          const c = Math.cos(-r.heading);
          const s = Math.sin(-r.heading);
          const dx = f.x - r.pos.x;
          const dy = f.y - r.pos.y;
          const pose = bbBoxTubePose(
            rig.frame,
            rig.stages,
            { x: dx * c - dy * s, y: dx * s + dy * c },
            { x: n.x * c - n.y * s, y: n.x * s + n.y * c },
            r.z ?? 0,
          );
          // STOWED, the target is taken whole (nothing is drawn out of place yet); once the arm is
          // out it SLEWS, so a change of target flower sweeps instead of snapping
          if (entry.tubeEase <= 0) {
            entry.tubeLean = pose.lean;
            entry.tubeExt = pose.ext;
            entry.tubePsi = pose.psi;
            entry.tubeSwing = pose.psiSwing;
          } else {
            const slew = BB_BOX_TUBE_SLEW * dt;
            entry.tubeLean += clampAbs(pose.lean - entry.tubeLean, slew);
            entry.tubeExt += clampAbs(pose.ext - entry.tubeExt, BB_BOX_TUBE_EXT_SLEW * dt);
            entry.tubePsi += clampAbs(wrapPi(pose.psi - entry.tubePsi), slew);
            entry.tubeSwing += clampAbs(wrapPi(pose.psiSwing - entry.tubeSwing), slew);
          }
        }
        const step = BB_BOX_TUBE_EXTEND_S > 0 ? dt / BB_BOX_TUBE_EXTEND_S : 1;
        entry.tubeEase =
          want > entry.tubeEase
            ? Math.min(want, entry.tubeEase + step)
            : Math.max(want, entry.tubeEase - step / BB_BOX_TUBE_RETRACT_F);
        poseBoxTube(
          entry.group,
          bbBoxTubeJoints(
            rig.frame,
            { lean: entry.tubeLean, ext: entry.tubeExt, psi: entry.tubePsi, psiSwing: entry.tubeSwing },
            entry.tubeEase,
          ),
        );
      }

      const heads = entry.group.userData.turretHeads as THREE.Group[] | undefined;
      const pitches = entry.group.userData.turretPitches as THREE.Group[] | undefined;
      const launcher = entry.group.userData.launcher as BbLauncherSpec | undefined;
      if (heads && heads.length > 0 && pitches && launcher) {
        // the turret's WORLD yaw is independent of the chassis (`turretHeading`); this group is
        // a child of the chassis group, which already carries `r.heading`, so the child's own
        // rotation only needs the DIFFERENCE. ELEVATION is a separate node under it, because only
        // the HOOD elevates — the flywheel, the plates and everything bolted between them are on
        // the yaw node and do not move with pitch at all (owner item d, 2026-09-19).
        //
        // ⚠️ NOTHING HERE CHANGED WHEN THE ASSEMBLY DID, AND THAT IS THE TEST OF THE RESTRUCTURE.
        // Same two node names, same two rotations, same signs; what moved is where `bb-turret-
        // pitch` pivots (the AXLE) and what hangs off it (the hood and its arms).
        heads[0].rotation.z = r.turretHeading - r.heading;
        poseHood(pitches[0], r.bbTurretPitch ?? 0);
        if (heads.length > 1) {
          heads[1].rotation.z = (r.bbTurret2Heading ?? r.turretHeading) - r.heading;
          poseHood(pitches[1], r.bbTurret2Pitch ?? 0);
        }
      }
      // a FIXED shooter's hood, where the sim has it (`bbFixedPitch`: the build angle on one that
      // does not tilt)
      const fixedPitch = entry.group.userData.fixedPitch as THREE.Object3D | undefined;
      if (fixedPitch) poseHood(fixedPitch, bbFixedPitch(r));

      BAY?.held(entry.group, r.hopper, dt);

      // THE CATAPULT'S ARM — one node, one rotation, off sim state alone (`dumpThrowPhase`).
      const dumpArm = entry.group.userData.dumpArm as THREE.Group | undefined;
      if (dumpArm) dumpArm.rotation.y = -DUMP_THROW_ANGLE * dumpThrowPhase(world, r);

      // AN IMPORT'S OWN MOVING PARTS (`importedMotionNodes`): the same clocks and gates as the
      // standard hardware above, so an imported roller runs exactly when a standard one would
      const motion = entry.group.userData.importMotion as ImportedMotionNode[] | undefined;
      if (motion && motion.length > 0) poseImportMotion(motion, world, r, dt, wheelSpin, dir);
      // its HOOD tilts with the shot: the turret's pitch less the file's own, within its clearance
      const hoods = entry.group.userData.importHoods as ImportedHoodNode[] | undefined;
      if (hoods) for (const h of hoods) h.node.quaternion.setFromAxisAngle(h.axis, hoodTilt(h.info, hoodPitch(r, h.turret, h.info)));
    }
    for (const [id, entry] of entries) {
      if (!seen.has(id)) {
        group.remove(entry.group);
        disposeRobotGroup(entry.group);
        entries.delete(id);
      }
    }
  }

  // exposed on the group so `renderScene.ts` can call it without a second export surface
  group.userData.sync = sync;

  return {
    group,
    // ACCESSORS over the two closure variables, so a write from `applyQuality` reaches `sync`
    // without the caller having to know it is a closure and without a second copy of the value
    get wheelDetail(): BbWheelDetail {
      return wheelDetail;
    },
    set wheelDetail(v: BbWheelDetail) {
      wheelDetail = v;
    },
    get wheelSpin(): boolean {
      return wheelSpin;
    },
    set wheelSpin(v: boolean) {
      wheelSpin = v;
    },
    /**
     * ⚠️ **FREE EVERY LIVE ROBOT GROUP THROUGH `disposeRobotGroup`, WHICH IS WHY THIS EXISTS.**
     *
     * It used to only `entries.clear()`, which left the scene's own teardown to reach these
     * meshes — and that teardown is a blanket `disposeObject3D` walk, which does not know about
     * `SHARED_GEO`/`SHARED_MAT` and would free the frame geometry, the roller texture and every
     * solid material the BUILDER PREVIEW and the next match are still holding. The module caches
     * outlive any one scene, so "the scene is going away, nothing needs them" is exactly the
     * assumption that is false here.
     */
    dispose(): void {
      for (const entry of entries.values()) {
        group.remove(entry.group);
        disposeRobotGroup(entry.group);
      }
      entries.clear();
    },
  };
}

/**
 * Free what ONE robot group owns, and nothing that is shared.
 *
 * The per-robot half is every mesh built inline in `buildRobotGroup` — the two
 * ROBOT SIGN planes and their one shared material (their TEXTURE is cached per team number,
 * alliance and plate font, is shared with every other robot carrying it, and is not touched), the turret ring,
 * axle, motor and feed chute. The Box Tube's sections, the shooter's belt and the swerve
 * pod's drive all come from `framePart` and are SHARED. Anything from `solidMat`,
 * `getRollerMat`, `wheelGeometry` or `framePart` is left alone: see
 * `SHARED_GEO`'s header. The SWERVE POD is entirely shared — its three merged geometries come
 * from `framePart` and its materials from `solidMat` — so a builder session dragging the
 * drivetrain picker back and forth frees the group and re-uses every buffer in it.
 */
export function disposeRobotGroup(group: THREE.Group): void {
  // hand back the group's references to the shared merge cache, once
  const keys = group.userData.frameKeys as string[] | undefined;
  if (keys) {
    delete group.userData.frameKeys;
    for (const k of keys) FRAME_REFS.set(k, Math.max(0, (FRAME_REFS.get(k) ?? 0) - 1));
  }
  // an IMPORTED robot's mesh is a clone of a template its slot owns (`renderImported.ts`): its
  // geometry, materials and textures are skipped here and its reference handed back instead
  group.traverse((child) => {
    const mesh = child as Partial<THREE.Mesh>;
    const geo = mesh.geometry;
    if (geo && !SHARED_GEO.has(geo) && !isImportShared(geo)) geo.dispose();
    const mats = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
    for (const m of mats) if (!SHARED_MAT.has(m) && !isImportShared(m)) m.dispose();
    // an instanced mesh owns its matrix and colour buffers
    if ((child as THREE.InstancedMesh).isInstancedMesh) (child as THREE.InstancedMesh).dispose();
  });
  releaseImportedMesh(group);
  evictFrameParts();
}

export function updateBiobuzzRobots(robots: BbRobots, world: World): void {
  (robots.group.userData.sync as (w: World) => void)(world);
}

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Alliance, ImportedRobot, RobotSpec, RobotState, World } from '../../../types';
import { chassisFill, COLORS, INTAKE_RAIL_T, WHEEL_CORNERS } from '../../../config';
import { type IntakeMemo, flowerPlacedCount, newIntakeMemo, readIntakeDir } from './renderIntakeDir';
import { type WheelMount, wheelRollSpeed } from './renderWheelRoll';
import { accentFill, clampCosmetics, type PlateFont } from '../../../cosmetics';
import { PLATE_FONTS, loadPlateFont, plateFontOf, plateFontReady } from '../../../plateFonts';
import { PLATE_FONT_METRICS, plateInkOf, plateTextLayout, type PlateInk } from '../../../plateLayout';
import { robotsEnabled } from '../../../sim/match';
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
  hingeAt,
  linkAt,
  LINK_HUB_R,
  Y_LINK,
  Y_ARM,
  Y_BAR_ARM,
  Y_BELT,
  Y_BELT_IN,
  Y_LUG,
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
  BB_FLOWERS,
  FLOWER_MOUTH,
  BB_DUMP_RELOAD_S,
  BB_DUMP_SEAT_PITCH,
  BB_INTAKE_ARM_INSET,
  BB_LAUNCH_Z0,
  BB_RAMP_ANGLE,
  BB_BAR_DEPLOY_S,
  BB_RAMP_DECK_Z,
  BB_RAMP_FLOOR_Z,
  BB_RAMP_IN,
  BB_RAMP_OUT,
  BB_RAMP_PIVOT_BACK,
  BB_RAMP_PIVOT_Z,
  BB_SIDE_ROLLER_BOSS_R,
  BB_SIDE_ROLLER_H,
  BB_SIDE_ROLLER_OUT,
  BB_SIDE_ROLLER_PLATE_T,
  BB_SIDE_ROLLER_R,
  BB_SIDE_ROLLER_Z,
  bbSideRollerMount,
  BB_TURRET_PITCH_REST,
  bbHopperCap,
  BB_NECTAR_R,
  BB_POLLEN_R,
  } from '../config';
import { bbIsTurreted, bbLauncherOf, bbLiftOf, type BbLauncherSpec } from '../mechs';
import {
  BB_FRONT_INK,
  bbMarkDeck,
  } from '../parts';
import { bbIntakeStowed, bbFixedPitch, bbFlowerInReach, bbMouths, bbPlacePointLocal, bbRampPose, mouthAxes } from '../robot';
import { bbSideRollerOffsets } from '../importMech';
import { bbSpecKey } from '../specKey';
import { loadOptionalChunk } from '../../../optionalChunks';
import { bbTopPlate, bbDeckMark, bbSignPlace, buildBody, filletPoly, polyPath, type BbPt } from './renderBody';
import { buildFixedShooter, buildTurret, crossBar, polyPlate, poseHood } from './renderHeads';
import { importBlock, importHooks, importsGone, lateKey, LATE_WAIT, plainShot, withDecals } from './renderLate';
import {
  bbMouthFrame,
  bbShooterEdgeOf,
  EDGE_ANGLE,
  EDGE_PERP,
  edgeGeom,
  type BbMountPos,
} from '../mounts';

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
export const TURRET_BARREL = '#5c6676';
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

/** a box with every edge broken by a 45° flat (`brokenBox`, High's), or with `c <= 0` (Low) the plain one */
function chamferBox(sx: number, sy: number, sz: number, c: number): THREE.BufferGeometry {
  if (!(c > 0)) return new THREE.BoxGeometry(sx, sy, sz);
  return BAY!.brokenBox(sx, sy, sz, c);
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

/** Low's bored ring: `2 * seg` steps round, square edges, and nothing of the kit's */
export function plainRing(rIn: number, rOut: number, h: number, seg: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.absarc(0, 0, rOut, 0, Math.PI * 2, false);
  const bore = new THREE.Path();
  bore.absarc(0, 0, rIn, 0, Math.PI * 2, true);
  shape.holes.push(bore);
  return new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false, curveSegments: seg });
}
/** a bored ring with its top edges broken (`brokenRing`): High only */
function chamferRing(rIn: number, rOut: number, h: number, c: number, seg: number): THREE.BufferGeometry {
  return BAY!.brokenRing(rIn, rOut, h, c, seg);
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

/** WOULD A ROBOT BUILT UNDER THESE SETTINGS NEED THE KIT CHUNK? (`warmBiobuzz3d` asks, so the chunk
 * lands before the first High build and not after it) */
export function bbWantsKit(settings: Pick<GraphicsSettings, 'meshDetail'>, tier: GraphicsTier): boolean {
  return ROBOT_LOD[bbWheelDetail(settings, tier)].kit;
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
 * key and the preview's; the lazy chunk landing (`|kit`, `onKitReady`) is keyed beside it, so a High
 * robot built before it rebuilds once.
 *
 * It may change what the outline does not depend on: edge breaks (`chamferBox`, `plateExtrude`,
 * `chamferRing`), steps round a curve (`TRUSS_SEGS`, `roundSeg`), and whether the parts bolted to the
 * plates and the full hub, pack and motors are drawn (`renderKitChassis.ts`, `renderBay.ts`). Every tier
 * has the same plates, pockets, layout (`bbBodyLayout`) and colours.
 *
 * ⚠️ **`low` IS THE CHEAP BUILD, AND THE RENDER LANE PINS ITS COST** (`robot/lod`): a Low path is the
 * plain builder with a break of 0, and any change to its triangle count has to be re-measured there.
 */
const ROBOT_LOD: Record<BbWheelDetail, { chamfer: boolean; kit: boolean }> = {
  low: { chamfer: false, kit: false },
  high: { chamfer: true, kit: true },
};
/** an edge break of `c` on High, none on Low */
export function edgeFor(detail: BbWheelDetail, c: number): number {
  return ROBOT_LOD[detail].chamfer ? c : 0;
}
/** a round part's steps round: `low` on Low, `high` on High. The shooter's flywheel, motor, pulleys
 *  and shafts read as polygons in a close-up at Low's 8–14; a silhouette is tessellation, which is
 *  what the tier may change. Every High count is a multiple of four, so a part's extents along its
 *  own axes are its true radius on both levels or larger, never smaller. */
export function roundSeg(detail: BbWheelDetail, low: number, high: number): number {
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
    const g = lod.holes > 0 ? BAY!.wheelPlate(part.plateR, part.plateT, lod.holes) : new THREE.CylinderGeometry(part.plateR, part.plateR, part.plateT, lod.plateSeg);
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
export function wheelGeometry(r: number, w: number, seg = 14): THREE.CylinderGeometry {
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
export interface BbSpinWheel {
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

// THE BODY is a file of its own, which every tier draws the same (`renderBody.ts`).
export * from './renderBody';

// ═══════════════════════════════════════════════════════════════════════════════════════════
// HIGH'S KIT — its own lazy chunk, `renderKit.ts`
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
 * ⚠️ **HIGH'S KIT IS A LAZY CHUNK** (`renderKit.ts`): the shapes and the intake hardware only High draws. The scene
 * chunk's ceiling is 250 KB, so it is fetched the first time a High robot is built (`bbLoadKit`), registers
 * itself here (`bbRegisterKit`), and every High robot built after that carries it. Until it lands, or if it
 * never does, a High robot is the Low one (`buildRobotGroup`): the same closed robot with square edges.
 * `sync` keys a High group on whether it has landed, and the builder preview subscribes (`onKitReady`), so
 * both rebuild once when it does; `renderScene.ts` asks for the chunk as the scene is created.
 */
export interface BbKitHooks {
  /** High's hardware on a finished group (`renderKit.ts`) */
  dress: (group: THREE.Group, spec: RobotSpec, id: number) => void;
  /** the elements it holds, drawn where they ride (`renderKit.ts`) */
  held: (group: THREE.Object3D, hopper: readonly string[], dt: number) => void;
  /** shapes only High draws (`renderKitShapes.ts`) */
  brokenBox: (sx: number, sy: number, sz: number, c: number) => THREE.BufferGeometry;
  brokenRing: (rIn: number, rOut: number, h: number, c: number, seg: number) => THREE.BufferGeometry;
  motorCan: (R: number, len: number) => THREE.BufferGeometry;
  wheelPlate: (r: number, t: number, holes: number) => THREE.BufferGeometry;
}
// (its name is from when it held the hardware under the deck; the wheels read it too)
let BAY: BbKitHooks | null = null;
export const motorCan = (R: number, len: number): THREE.BufferGeometry => BAY!.motorCan(R, len);
// what the kit's chunk, the body and the launchers build with, from this one
export {
  ALU,
  axleXs,
  BB_PLATE_GAP,
  BB_XDRIVE_REACH,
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
  MM,
  MOTOR,
  plateExtrude,
  SHARED_GEO,
  SHARED_MAT,
  solidMat,
  SWEEPER,
  tag,
};
// ...and the imported robot's (`renderImportedRobot.ts`), as well
export { ALU_DK, BB_POD_WHEEL_R, buildDumper, getSignTexture };
let kitLoading: Promise<void> | null = null;
let kitFailures = 0;
/** how many times a page fetches the kit's chunk before it stops asking */
const BB_KIT_TRIES = 3;
const kitListeners = new Set<() => void>();
/** called once, by `renderKit.ts` as it loads */
export function bbRegisterKit(hooks: BbKitHooks): void {
  BAY = hooks;
  for (const f of [...kitListeners]) f();
}
/**
 * fetch the kit's chunk, once. A failed fetch is tried again by a later High build, up to
 * `BB_KIT_TRIES` tries a page (Chromium keeps a failed module fetch for the page's life, so there a
 * retry fails at once without a request). ⚠️ AN OPTIONAL CHUNK (`loadOptionalChunk`): its failure
 * never reloads the page (`main.tsx` reloads on any other chunk's), since the robot is complete
 * without it. Checked on a production build with the chunk's request cancelled: three tries, one
 * request, no reload, and another chunk's failure still reloads.
 */
export function bbLoadKit(): Promise<void> {
  if (!kitLoading && kitFailures < BB_KIT_TRIES) {
    kitLoading = loadOptionalChunk('renderKit', () => import('./renderKit')).then(
      () => undefined,
      () => {
        kitFailures++;
        kitLoading = null;
      },
    );
  }
  return kitLoading ?? Promise.resolve();
}
/** has the kit's chunk landed? A High robot built before it is the plain one. */
export function bbKitReady(): boolean {
  return BAY !== null;
}
/** be told when it lands (the builder preview rebuilds then); returns the unsubscribe */
export function onKitReady(f: () => void): () => void {
  kitListeners.add(f);
  return () => {
    kitListeners.delete(f);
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
  // painted in place by its own chunk, as a sign is when its font lands
  const tex = new THREE.CanvasTexture(canvas);
  DECAL_TEX_CACHE.set(key, tex);
  void withDecals((paint) => {
    paint(ctx, w, h, decal, accent);
    tex.needsUpdate = true;
  });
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
 * `renderKitIntake.ts`, in the kit's chunk, swapped into the same nodes.
 */

/** ONE drawn roller: its node, turned about its own shaft */
interface BbRoller {
  hub: THREE.Object3D;
  phase: number;
}

/** ONE mouth's stage: the carriage's node, its links', and the NECTAR bar it carries */
export interface BbIntakeStage {
  node: THREE.Group;
  link: THREE.Group | null;
  lay: BbIntakeLay;
  bar: { node: THREE.Group; pinion: THREE.Group; up: number; down: number } | null;
}

/** put a mouth's carriage `a` (rad) up: its links and with them the second stage's axle, and its tip about that */
export function poseStage(s: Pick<BbIntakeStage, 'node' | 'link' | 'lay'>, a: number): void {
  const [x, z] = hingeAt(s.lay, a);
  s.node.position.set(x, 0, z);
  s.node.rotation.y = -a;
  if (s.link) s.link.rotation.y = -linkAt(s.lay, a);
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

/** a bare shaft or a pulley */
const BB_SHAFT = '#a7aeb7';
/** ONE PIVOT PLATE: from the body's corner out to the link's stub, and to the FLOWER ramp's */
export function bbLugOutline(L: BbIntakeLay, n: number): [number, number][] {
  const back = L.rail + (L.bare ? 0.02 : -3.6);
  const p: [number, number][] = [[back, L.end ? 4.75 : 5], [L.bare ? back : L.rail - 2.3, L.end ? 4.75 : 5], [back, L.lz]];
  const disc = (x: number, z: number, r: number): void => {
    for (let i = 0; i < n; i++) p.push([x + r * Math.cos((2 * Math.PI * i) / n), z + r * Math.sin((2 * Math.PI * i) / n)]);
  };
  disc(L.lx, L.lz, 0.48);
  if (L.swing === 'ramp') disc(L.rx, L.rz, 0.34);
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

    // ── WHAT IS BOLTED TO THE ROBOT: the two pivot plates, and the guides at the mouth's corners
    add('fixed', () => ([1, -1] as const).flatMap((q) => [
      paint(extrudeY(bbLugOutline(L, detail === 'low' ? 6 : 14), wide(Y_LUG), q * (L.half - mid(Y_LUG)), edgeFor(detail, 0.02)), ALU),
      ...(L.swing === 'ramp' ? [paint(roundBar(0.16, 0.42, detail === 'low' ? 5 : 10, L.rx, q * (L.half - Y_LUG[0] + 0.1), L.rz), ALU_DK)] : []),
    ]), mixMat(), 'nylon');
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

    // ── THE CARRIAGE: the side arms, both stages, the flat bar or the guard sheet, and the belts
    const stage = node('stage', L.px, L.pz);
    const bn = detail === 'low' ? 5 : 12;
    type Pulley = readonly [x: number, z: number, r: number];
    const belted = (a: Pulley, b: Pulley, Y: readonly [number, number]): THREE.BufferGeometry[] => [
      paint(extrudeY(beltLoop(...a, ...b, detail === 'low' ? 2 : 8), wide(Y) * 0.8, L.half - mid(Y)), SWEEPER),
      ...[a, b].map(([x, z, r]) => paint(roundBar(r - 0.05, wide(Y), bn + 2, x, L.half - mid(Y), z), BB_SHAFT)),
    ];
    // THE LINKS its hinge hangs on, turning on a stub in each pivot plate, and the belt that brings the drive in
    let link: THREE.Group | null = null;
    if (!L.bare) {
      link = node('link', L.lx, L.lz);
      add('link', () => {
        const [a, b, Y] = [[L.lx, L.lz, 0.38] as const, [L.px, L.pz, 0.38] as const, L.mid ? Y_BELT : Y_BELT_IN];
        return [
          ...[1, -1].flatMap((q) => [
            paint(extrudeY(beltLoop(L.lx, L.lz, LINK_HUB_R, L.px, L.pz, LINK_HUB_R, detail === 'low' ? 3 : 10), wide(Y_LINK), q * (L.half - mid(Y_LINK)), edgeFor(detail, 0.015)), ALU),
            paint(roundBar(0.2, 0.44, bn, L.lx, q * (L.half - 0.68), L.lz), BB_SHAFT),
          ]),
          ...belted(a, b, Y),
        ].map((p) => p.translate(-L.lx, 0, -L.lz));
      }, mixMat(), 'nylon', link);
    }
    add('stage', () => {
      const p = [1, -1].map((q) => paint(extrudeY(armOutline(L, detail === 'low' ? 6 : 14), wide(Y_ARM), q * (L.half - mid(Y_ARM)), edgeFor(detail, 0.02)), ALU));
      const inner = 2 * (L.half - Y_ARM[1]);
      if (L.bar) p.push(paint(chamferBoxAt(0.12, inner + 2 * wide(Y_ARM), L.bar.z1 - L.bar.z0, L.bar.x - 0.06, 0, (L.bar.z0 + L.bar.z1) / 2, edgeFor(detail, 0.02)), ALU));
      // the shafts, their ends just proud of the arms
      const shafts: [number, number][] = [[L.ax, L.az], ...(L.mid ? [[L.mid.x, L.mid.z] as [number, number]] : []), ...(L.bare ? [] : [[L.px, L.pz] as [number, number]])];
      for (const [x, z] of shafts) p.push(paint(roundBar(0.16, 2 * (L.half - Y_ARM[0]) + 0.1, bn, x, 0, z), BB_SHAFT));
      if (L.rod) p.push(paint(roundBar(0.12, inner, bn, L.rod[0], 0, L.rod[1]), BB_SHAFT));
      // a belt from stage to stage to the roller
      const line: [number, number, number][] = [...shafts.slice(1).reverse().map(([x, z]): [number, number, number] => [x, z, 0.38]), [L.ax, L.az, 0.38]];
      for (let i = line.length - 1, k = 0; i > 0; i--, k++) p.push(...belted(line[i - 1], line[i], k % 2 ? Y_BELT_IN : Y_BELT));
      if (L.swing === 'bar') p.push(paint(new THREE.BoxGeometry(SERVO.l, SERVO.h, SERVO.w).translate(-SERVO.off, 0, 0).rotateY(-Math.atan2(L.az - L.pz, L.ax - L.px)).translate(barServo(L)[0], Y_ARM[1] + 0.12 + SERVO.h / 2 - L.half, barServo(L)[1]), SWEEPER));
      return p.map((q) => q.translate(-L.px, 0, -L.pz));
    }, mixMat(), 'nylon', stage);
    if (L.feed) {
      // small gecko wheels over the body's feed
      const F = L.feed;
      const t = node('transfer', L.px, L.pz, stage);
      add('transfer', () => F.map((y) => roundBar(STAGE2_R, 0.63, 10, 0, y, 0)), rubber, 'rubber', t);
      printed('feedhubs', () => F.map((y) => roundBar(0.42, 0.72, detail === 'low' ? 6 : 14, 0, y, 0)), t).castShadow = false;
      rollers.push({ hub: t, phase: 0 });
    }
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
    stages.push({ node: stage, link, lay: L, bar });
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
  const hi = L.span - 0.42;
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

// THE LAUNCHERS are a file of their own (`renderHeads.ts`).
export * from './renderHeads';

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
  /** what its printed parts are (`printTint`) */
  print: string = ALU_DK,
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
  const mat = solidMat(ALU, 0.42, 0.45);
  const dc = edgeFor(detail, 0.03);
  const n = roundSeg(detail, 8, 20);
  const key = `${[half, pivot, len, shaftZ, base].map((v) => v.toFixed(3)).join('|')}|${detail}`;
  const slab = (pts: readonly BbPt[], t: number, y: number): THREE.BufferGeometry => polyPlate(pts, t, dc).translate(0, y + t / 2, 0);

  // the FIXED half: the shaft, and a solid A-frame a side that stands it off the deck. What turns it is
  // under the top panel.
  const legs = cast(new THREE.Mesh(framePart(`dump:legs|${key}`, () => {
    const h = shaftZ - base;
    const A = hull([[-1.5, 0], [1.5, 0], ...Array.from({ length: n }, (_, i): BbPt => [0.5 * Math.cos((2 * Math.PI * i) / n), h + 0.5 * Math.sin((2 * Math.PI * i) / n)])]);
    return [crossBar(0.24, -half, half, pivot, shaftZ, n), ...[1, -1].map((s) => slab(A, 0.2, s * (half - 0.1)).translate(pivot, 0, base))];
  }), mat), 'alu');
  legs.name = 'robot:dumper:legs';
  group.add(legs);

  // the SWINGING half, built about the shaft so the node's own rotation IS the throw: one solid printed
  // plate a side, which is the throwing arm and the bucket's wall in one, and between them one bent sheet
  const arm = new THREE.Group();
  arm.name = 'bb-dump-arm';
  arm.position.set(pivot, 0, shaftZ);
  const dz = lipZ - shaftZ;
  const floor = (x: number): number => dz - 1.5 + Math.tan(0.22) * (x - len / 2);
  const top = dz - 1.2 + BB_DUMP_SEAT_PITCH;
  const yp = half - 0.45;
  const side: BbPt[] = [[-0.45, -0.45], [0.1, -0.52], [len, floor(len) - 0.42], [len, floor(len) + 0.35], [len * 0.62, top], [-0.05, top], [-0.45, 0.45]];
  const walls = bbPrinted(new THREE.Mesh(framePart(`dump:walls|${key}`, () => ([1, -1] as const).map((s) => slab(filletPoly(side, 0.45, detail === 'low' ? 1 : 5), 0.16, s * yp)))), print, 'robot:dumper:walls');
  const sheet = cast(new THREE.Mesh(framePart(`dump:bucket|${key}`, () => {
    // up the back, round a bend and out along the floor to the lip
    const [back, R, t, steps] = [0.42, 1.1, 0.1, detail === 'low' ? 3 : 8];
    const q: BbPt[] = [[back, floor(back) + R], [back, floor(back) + 0.1], [back + R, floor(back + R) + 0.1]];
    const face: BbPt[] = [[back, top - 0.15], ...Array.from({ length: steps + 1 }, (_, i): BbPt => {
      const u = i / steps;
      return [0, 1].map((k) => (1 - u) ** 2 * q[0][k] + 2 * u * (1 - u) * q[1][k] + u * u * q[2][k]) as BbPt;
    }), [len - 0.05, floor(len - 0.05) + 0.1]];
    const under = face.map(([x, z], i): BbPt => {
      const [a, b] = [face[Math.max(0, i - 1)], face[Math.min(face.length - 1, i + 1)]];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      return [x + ((b[1] - a[1]) / l) * t, z - ((b[0] - a[0]) / l) * t];
    });
    const w = 2 * (yp - 0.09);
    // a round bar under the lip and one along the back's top edge tie the walls
    return [polyPlate([...under, ...[...face].reverse()], w, 0).translate(0, w / 2, 0), ...[[len - 0.3, floor(len - 0.3) - 0.2], [back - 0.22, top - 0.32]].map(([x, z]) => crossBar(0.17, -yp, yp, x, z, n))];
  }), solidMat(DUMPER_BUCKET, 0.45, 0.4)), 'alu');
  sheet.name = 'robot:dumper:bucket';
  arm.add(walls, sheet);
  // four seats across the floor, against the back wall (`renderKit.ts` draws what is in them)
  const pitch = Math.min(3.75, (yp * 2 - 0.4) / 4);
  arm.userData.seat = (i: number, r: number): [number, number, number] => [0.55 + r, (i - 1.5) * pitch, floor(0.55 + r) + 0.12 + r / Math.cos(0.22)];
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
  // High's hardware and some of its shapes are a chunk of their own, fetched by the first High build:
  // until it lands the robot is the Low one, whole
  if (ROBOT_LOD[detail].kit && !BAY) {
    void bbLoadKit();
    detail = 'low';
  }
  spec = plainShot(spec);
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
  // AN IMPORTED ROBOT is built by its own chunk (`renderLate.ts`), so the match and the builder
  // preview still share one function and one key
  if (lateKey(spec) === LATE_WAIT) {
    const none = new THREE.Group();
    none.name = `robot:${id}`;
    return none;
  }
  if (spec.imported) return importHooks()?.build(spec, spec.imported, id, alliance, detail) ?? importStandIn(spec, spec.imported, id);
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

  for (const m of buildBody(spec, detail, chassisFill(spec.chassisColor), print)) group.add(m);
  const wheels = buildWheels(spec, accent, detail);
  for (const w of wheels.nodes) group.add(w);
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
  const at = bbSignPlace(spec);
  for (const [side, where] of [[1, 'left'], [-1, 'right']] as const) {
    const sign = new THREE.Mesh(signGeo, signMat);
    sign.name = `robot:${id}:sign:${where}`;
    // R401.D: supported by the structure of the ROBOT. It sits on a side panel of the upper body where
    // that is flat and big enough, else on the chassis's between the wheels (`bbSignPlace`)
    sign.position.set(at.x, side * (at.y + 0.05), at.z);
    sign.quaternion.copy(bbRobotSignOrientation(side));
    group.add(tag(sign, 'vinyl'));
    if (plateGeo && plateMat) {
      const plate = new THREE.Mesh(plateGeo, plateMat);
      plate.name = `robot:${id}:plate:${where}`;
      plate.position.set(at.x, side * (at.y + 0.05 + 0.02), at.z);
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
    const t0 = buildTurret(spec, launcher.mount, 0, detail, print);
    group.add(t0);
    heads.push(t0.userData.head as THREE.Group);
    pitches.push(t0.userData.pitch as THREE.Group);
    if (launcher.kind === 'twinturret' && launcher.mount2) {
      // ⚠️ `1`, AND IT IS NOT A LABEL. Turret 1 is the NECTAR exit (`bbTurretFor`), and a NECTAR
      // is 3.6 in where a POLLEN is 2.8 — so this head is built to a different dimension set and
      // releases from a different muzzle, which is the sim's own answer too.
      const t1 = buildTurret(spec, launcher.mount2, 1, detail, print);
      group.add(t1);
      heads.push(t1.userData.head as THREE.Group);
      pitches.push(t1.userData.pitch as THREE.Group);
    }
  } else if (launcher.kind === 'dumper') {
    const d = buildDumper(spec, launcher, undefined, detail, print);
    group.add(d);
    group.userData.dumpArm = d.userData.dumpArm;
  } else if (launcher.kind === 'fixed') {
    const f = buildFixedShooter(spec, undefined, detail, print);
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

  if (heads.length) turretRest?.(group, heads, [...intake.nodes, ...group.children.filter((c) => c.name === 'bb-turret' || c.name.endsWith(':tube'))]);
  if (ROBOT_LOD[detail].kit) BAY!.dress(group, spec, id);
  return group;
}

/** an import while its chunk is on its way: nothing, never another robot. Once the chunk is known not to
 *  be coming, its own hull as a plain block, so a robot on the field is never invisible. */
function importStandIn(spec: RobotSpec, imp: ImportedRobot, id: number): THREE.Group {
  const group = new THREE.Group();
  group.name = `robot:${id}`;
  if (importsGone()) {
    const m = new THREE.Mesh(importBlock(imp), solidMat(chassisFill(spec.chassisColor), 0.55, 0.15));
    m.name = `robot:${id}:block`;
    group.add(cast(m, 'fill'));
  }
  return group;
}

/** how a robot nothing aims rests its turrets (`renderTurretRest.ts`), once a still view has loaded it. A match
 *  aims every head on its first frame, so its chunk does not carry it. */
export type BbTurretRest = (group: THREE.Group, heads: readonly THREE.Group[], obstacles: readonly THREE.Object3D[]) => void;
let turretRest: BbTurretRest | null = null;
export function bbSetTurretRest(rest: BbTurretRest): void {
  turretRest = rest;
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
      // An IMPORT adds its mesh state (`lateKey`: its chunk landing, then placeholder → mesh when the parse does),
      // per device for the same reason the tier is, so the group swaps on the first frame after.
      // ...and a High group whether the kit's chunk had landed (`bbLoadKit`): it is rebuilt once when it does
      const key = `${bbSpecKey(r.spec)}|${wheelDetail}|${lateKey(r.spec)}${ROBOT_LOD[wheelDetail].kit && BAY ? '|kit' : ''}`;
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
          poseStage(s, Math.max(s.lay.fold * up, entry!.float[i]));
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

      // AN IMPORT'S OWN MOVING PARTS: the same clocks and gates as the standard hardware above, so an
      // imported roller runs exactly when a standard one would
      if (r.spec.imported) importHooks()?.pose(entry.group, world, r, dt, wheelSpin, dir);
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
  const imports = importHooks();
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
    if (geo && !SHARED_GEO.has(geo) && !imports?.shared(geo)) geo.dispose();
    const mats = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
    for (const m of mats) if (!SHARED_MAT.has(m) && !imports?.shared(m)) m.dispose();
    // an instanced mesh owns its matrix and colour buffers
    if ((child as THREE.InstancedMesh).isInstancedMesh) (child as THREE.InstancedMesh).dispose();
  });
  imports?.release(group);
  evictFrameParts();
}

export function updateBiobuzzRobots(robots: BbRobots, world: World): void {
  (robots.group.userData.sync as (w: World) => void)(world);
}

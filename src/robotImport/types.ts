/**
 * ROBOT IMPORT — the importer's own types. Types only, plus the frame constants (the stored mesh's
 * matrices and the box a model may fill, `ROBOT_MESH_BOX_M`) and the size caps: no DOM, no
 * three.js, safe for the main chunk and the server. The contract (`ImportedRobot`) lives in
 * `src/types.ts`; `docs/robot-import-plan.md` §3 binds both; `docs/area/robot-import.md` names the
 * frames every number below is in.
 */
import type { DrivetrainType, GameId, ImportedBand, ImportTuning, RobotSpec, Vec2 } from '../types';

export type LengthUnit = 'mm' | 'cm' | 'm' | 'in' | 'ft';
/** a signed source axis; `+z` means "the file's +Z points up" */
export type UpAxis = '+x' | '-x' | '+y' | '-y' | '+z' | '-z';
export type ModelFormat = 'glb' | 'gltf' | 'stl' | 'obj' | '3mf' | 'ply' | 'step';
/** counter-clockwise quarter turns about +z (seen from above), applied after the default front */
export type QuarterTurns = 0 | 1 | 2 | 3;

export const LENGTH_UNITS: readonly LengthUnit[] = ['mm', 'cm', 'm', 'in', 'ft'];
export const UP_AXES: readonly UpAxis[] = ['+z', '+y', '+x', '-z', '-y', '-x'];
/** inches per one source unit */
export const INCHES_PER_UNIT: Readonly<Record<LengthUnit, number>> = {
  mm: 1 / 25.4,
  cm: 1 / 2.54,
  m: 1 / 0.0254,
  in: 1,
  ft: 12,
};

// ---- the stored mesh frame ---------------------------------------------------------------

/** metres per inch: the stored GLB is in metres (glTF 2.0), every descriptor number in inches */
export const MESH_METRES_PER_INCH = 0.0254;

/**
 * STORED GLB → ROBOT-LOCAL, as a column-major 4×4 (`THREE.Matrix4.fromArray` order).
 *
 * The stored mesh follows glTF so any viewer shows it upright, life-size and facing the viewer:
 * metres, +Y up, +Z front, +X left, origin at the robot-local origin on the floor. The sim and
 * the BIOBUZZ scene work in robot-local inches, +x front, +y left, +z up. So
 *   robot.x = gltf.z / 0.0254,  robot.y = gltf.x / 0.0254,  robot.z = gltf.y / 0.0254.
 * A cyclic permutation times a positive scale: a proper rotation, so triangle winding and
 * normals survive it unchanged.
 */
export const STORED_MESH_TO_ROBOT: readonly number[] = (() => {
  const k = 1 / MESH_METRES_PER_INCH;
  // columns: the images of gltf +X, +Y, +Z, and the translation
  return [0, k, 0, 0, /**/ 0, 0, k, 0, /**/ k, 0, 0, 0, /**/ 0, 0, 0, 1];
})();

/** the inverse of `STORED_MESH_TO_ROBOT`: robot-local inches → stored GLB metres */
export const ROBOT_TO_STORED_MESH: readonly number[] = (() => {
  const k = MESH_METRES_PER_INCH;
  // gltf.x = robot.y·k, gltf.y = robot.z·k, gltf.z = robot.x·k
  return [0, 0, k, 0, /**/ k, 0, 0, 0, /**/ 0, k, 0, 0, /**/ 0, 0, 0, 1];
})();

/**
 * WHERE A ROBOT'S 3D MODEL MAY BE, ONE BOX FOR EVERY CHECK (merge audit RI-01). The relay's GLB
 * validator (`validateMeshGlb`, `VISUAL_MESH_BOX`) refuses a vertex outside it, the viewer
 * (`importedMeshFits`) draws nothing that leaves it, and Review blocks a model that does (`meshReach`),
 * so the three can never disagree: a viewer stricter than the relay drew a placeholder for a model the
 * room had stored and served, the owner's own drive included.
 * `ROBOT_MESH_BOX_M` is the box in the STORED frame (glTF metres, +Y up, +Z front, +X left, origin on
 * the floor at the wheelbase centre): x and z ±1 m, y −0.5..2 m. Measured legit meshes span ±0.2 m and
 * 0..0.43 m up. `ROBOT_MESH_BOX_IN` is the same box in ROBOT-LOCAL inches (+x front, +y left, +z up),
 * converted the way a mesh is (`STORED_MESH_TO_ROBOT`: x = z/0.0254, y = x/0.0254, z = y/0.0254), so a
 * point at the validator's limit is exactly at the viewer's.
 */
export const ROBOT_MESH_BOX_M: { readonly min: readonly [number, number, number]; readonly max: readonly [number, number, number] } = { min: [-1, -0.5, -1], max: [1, 2, 1] };
export const ROBOT_MESH_BOX_IN: { readonly min: readonly [number, number, number]; readonly max: readonly [number, number, number] } = (() => {
  const k = 1 / MESH_METRES_PER_INCH;
  const { min: lo, max: hi } = ROBOT_MESH_BOX_M;
  return { min: [lo[2] * k, lo[0] * k, lo[1] * k], max: [hi[2] * k, hi[0] * k, hi[1] * k] };
})();

/** the top-down PNG's side, px */
export const TOP_IMAGE_PX = 512;
/** the card thumbnail's side, px */
export const THUMB_PX = 192;

// ---- the drivetrain choice -----------------------------------------------------------------

/** a motor from the catalogue in `drive.ts`, or a free rpm the player typed */
export type MotorChoice =
  | { kind: 'gobilda'; ratio: string } // a `GOBILDA_RATIOS` key, e.g. '19.2'
  | { kind: 'revHdHex'; cartridges: (3 | 4 | 5)[] } // nominal UltraPlanetary stages, motor side first
  | { kind: 'revCoreHex' }
  | { kind: 'neverest'; model: 'orbital20' | 'orbital3.7' }
  | { kind: 'custom'; freeRpm: number }; // output free rpm, gearbox included

/** a wheel from the catalogue in `drive.ts`, or a diameter the player typed */
export type WheelChoice = { kind: 'catalogue'; id: string } | { kind: 'custom'; diameterMm: number };

export interface DriveSetup {
  drivetrain: DrivetrainType;
  motor: MotorChoice;
  /** belts/gears after the gearbox: driven ÷ driving teeth. > 1 is a reduction, 1 is direct */
  externalRatio: number;
  wheel: WheelChoice;
  /** the measured robot weight, lb */
  massLb: number;
  /** BUTTERFLY only: the traction set's own wheel and external ratio (same motor). Absent = the
   *  mecanum set's. */
  tankWheel?: WheelChoice;
  tankExternalRatio?: number;
  /** the drive motors at zero power (`RobotSpec.zeroPower`); absent is brake */
  zeroPower?: 'coast';
}

// ---- the setup the editor re-opens with ----------------------------------------------------

/**
 * How the Model step moves the wheels. `rect`: the four sit on four lines (the front and back
 * axles, the left and right sides), so moving one moves its axle and its side and the four stay an
 * exact rectangle. `free`: each wheel on its own, for a robot whose wheels are not one.
 */
export type WheelLayout = 'rect' | 'free';

/**
 * Everything needed to re-run normalisation and re-open the editor exactly as it was left.
 * `units`/`up` may be `'auto'`; a stored setup keeps `'auto'` so a re-import re-detects.
 */
export interface ImportSetup {
  v: 1;
  units: LengthUnit | 'auto';
  up: UpAxis | 'auto';
  /** quarter turns applied after the default front (`docs/area/robot-import.md`, Detection) */
  yaw: QuarterTurns;
  /** cap on the footprint hull's vertex count, 3..16 */
  hullMaxVerts: number;
  /** wheel contacts the player placed, MODEL frame, FL FR BL BR. Null = detect. The UI clears
   *  them when units, up axis or yaw change, because the model frame moves with those. */
  wheels: Vec2[] | null;
  /**
   * The wheel layout the player picked (`WheelLayout`). Absent in setups from before it existed,
   * and until the player moves a wheel or picks one: then it is `rect` when the wheels are a
   * rectangle (placed ones exactly, detected ones within `WHEEL_SQUARE_TOL_IN`, which are then
   * lined up) and `free` when they are not, so nothing placed by hand moves (`wheelLayoutOf`).
   * In `rect`, detected wheels are lined up into a rectangle however far off they are.
   */
  wheelLayout?: WheelLayout;
  /** compute BIOBUZZ 3D height bands */
  bands: boolean;
  /** the detail a CAD file is read at: `FULL_DETAIL` (0) keeps every triangle, a positive number is
   *  the budget the stored mesh is simplified to (`LIGHT_TRI_BUDGET`; 400k was "Maximum" once) */
  triBudget: number;
  drive: DriveSetup;
  /** the parts that move in a match (`docs/area/robot-import.md`, "Moving parts"). Absent = not yet
   *  looked for (the editor finds the wheels once); `[]` = none. */
  motion?: MotionGroup[];
  /**
   * the finders' version the `found` rows of `motion` came from (`MOTION_FINDER`); absent is 0. A
   * draft found by an older one is looked for again (its edited rows kept), so a fix to the finders
   * reaches an import already under way (2026-10-04: drafts kept groups found before STEP body ids)
   */
  motionFinder?: number;
  /**
   * a launcher's hood that tilts with the shot (`HoodSetup`, `findHood`). Beside `motion`, never a row of
   * it: a build from before reads a setup, a share file and a stored mesh with one as if it had none, and
   * draws the hood fixed with its turret. Absent = none.
   */
  hood?: HoodSetup;
  /** practice tuning (`ImportedRobot.tune`), copied onto the descriptor by `buildSpec` */
  tune?: ImportTuning;
  /**
   * the bodies the player deleted (`MeshPart.body` ids of the model as read), ascending. They are left
   * out of the measurement, the preview, the moving parts and the stored mesh (`withoutBodies`).
   * Never saved: the stored mesh is made without them, so a saved setup has none. Absent = none.
   */
  removed?: number[];
  /**
   * the bodies the player left OUT OF THE FOOTPRINT (a ramp the file shows deployed, an arm that will
   * be a moving part): `MeshPart.body` ids, ascending. They stay in the mesh, the preview and the
   * moving parts, but the size, footprint, floor contacts (wheels), front, height bands and the
   * model frame's centre are measured without them (`orientParts`), so the drive base is found as if
   * the file never had them. Saved with the robot: its stored mesh keeps its `_BODY` ids. Absent = none.
   */
  apart?: number[];
  /**
   * the CAD SOLIDS of more than one body (`solids.ts`): each one's `MeshPart.body` ids as `[from, to)`
   * ranges. A solid read by its faces is many bodies; the editor counts, picks and highlights by solid.
   * Written by every read since 2026-12-16 (an empty list: every body a solid); absent on a model read
   * before, whose part counts are not known (the editor shows no number).
   */
  solids?: number[][];
  /** the floating bodies (`findFloatingParts`) the player chose to keep, so they are not offered again */
  keepFloating?: number[];
  /**
   * the colours the player gave parts (`PartColor`, `partColors.ts`), drawn and baked but never measured or
   * searched on. Never saved or shared: the stored mesh is baked in them. Absent = the file's own.
   */
  colors?: PartColor[];
  /** how many FOUND moving-part rows the player removed since the rows were last found (editor only; a Detail
   *  change carries the removed rows themselves, `carrySetup`, and clears it). Never saved (`savedSetup`). Absent = none */
  removedFound?: number;
  /**
   * THE FOUND ROWS THE PLAYER REMOVED (`removeRow` in `ui/motionEdits.ts`), each as it was, so Find moving parts
   * and a launcher switch do not find them again (their bodies are no finder's, `searchStill`) and Restore puts
   * them back as they were. Bodies of the model as read, like `motion`; saved with the robot. A build from before
   * drops it (its search may then find the row again). Absent = none.
   */
  removedRows?: RemovedRow[];
  /**
   * parts the player took out of a found row: no finder takes them (`searchStill`), until a row holds them again
   * or Restore. `MeshPart.body` ids, ascending; saved with the robot. Absent = none.
   */
  notMoving?: number[];
  /**
   * THE LIST AS FOUND (`FoundMotion`): what the last searches found for this build with no edits, so Clear edits
   * is exact. Find moving parts writes it, a launcher switch writes it again. Absent on a robot saved before
   * 2026-12-20 and until its next search: Clear then works back from the edits (`clearEdits`).
   */
  foundMotion?: FoundMotion;
  /** DEVICE ONLY (`CarryWas`): the still list's parts as named at another Detail */
  stillWas?: CarryWas<number[]>;
  /** DEVICE ONLY (`CarryWas`): the deleted, left-out and kept-floating parts as named at another Detail */
  listWas?: { removed?: CarryWas<number[]>; apart?: CarryWas<number[]>; keepFloating?: CarryWas<number[]> };
  /** DEVICE ONLY: removed rows none of whose parts is in this Detail, each as it was where it was named */
  parkedRows?: CarryFrom<RemovedRow>[];
  /** DEVICE ONLY: the player's hood when its pin or every part of it is not in this Detail, as it was where named */
  parkedHood?: CarryFrom<HoodSetup>;
  /** DEVICE ONLY: the player took the found hood out, so no search after a Detail change puts one back */
  hoodOut?: true;
  /** DEVICE ONLY: the moving-part choices as they were at the Detail before (`at`), the key of the list as found they
   *  were made on (`FoundAsk.key`), and every change made here since (`AwayNote`): back there with the same key, they
   *  come back as they were with those changes (`comeHome`). Written only from a list that landed */
  detailHome?: DetailNote;
}

/** one colour the player gave (`#rrggbb`, sRGB) and its bodies (`MeshPart.body` ids, ascending; a body has one colour) */
export interface PartColor {
  color: string;
  bodies: number[];
  /** DEVICE ONLY (`CarryWas`): the bodies as named at another Detail */
  was?: CarryWas<number[]>;
}

/** `ImportSetup.detailHome`: the choices as left at the Detail `at`, and the note of what was changed since */
export interface DetailNote extends Partial<AwayNote> {
  at: number;
  key?: string;
  setup: Partial<ImportSetup>;
  /** the moving parts as the note last had them: anything else changed them, the note is not used */
  seen?: string;
}

/**
 * WHAT THE PLAYER DID AWAY FROM A DETAIL (I3, `ui/awayEdits.ts`). Every row and removed row is numbered: the ones of the
 * copy by their place there (its rows, its removed rows, its parked rows), one the copy does not have from `next` on.
 * `rows`, `recs` and `parked` are the numbers of the rows, removed rows and parked rows as they are here, `log` the changes in order, `lists`
 * the deleted and left-out parts, and `float` the kept-floating ones, as they came here.
 */
export interface AwayNote {
  rows: number[];
  recs: number[];
  parked?: number[];
  next: number;
  log: AwayStep[];
  lists: string;
  float?: number[];
  /** the changes made to the copy already (`foldAway`): with it, `setup` is the copy with them, and `log` the ones since */
  done?: AwayDone;
}

/** where the changes made to the copy stand: its rows, removed rows and parked rows by number, how many it had as left
 *  (`copied`), the rows described (`named`), and what a later step on a row still here reads (`replay`) */
export interface AwayDone {
  copied: number;
  rows: number[];
  recs: number[];
  parked: number[];
  next: number;
  named: number[];
  inside: [number, number][];
  taken: [number, number[]][];
  only: [number, number[]][];
}

/** one change of the player's, in the ids of the Detail it was made at; `id` is the row's number */
export type AwayStep =
  /** a row the copy does not have: one the player added (`mine`), or one only this Detail's search found */
  | { k: 'new'; id: number; row: MotionGroup; mine?: true }
  /** fields of a row (`null`: gone); a link names its row by number */
  | { k: 'set'; id: number; to: Record<string, unknown> }
  /** parts into the row, or out of it (`out`); `now`: the row's parts after it */
  | { k: 'pick'; id: number; take: number[]; out?: true; now: number[] }
  | { k: 'kind'; id: number; role: MotionRole; from?: MotionGroup['rampFrom'] }
  /** `parts`: what the row held; `rest`: what the live rows the copy does not have hold; `kept`: Restore was offered */
  | { k: 'remove'; id: number; parts: number[]; rest: number[]; kept?: true }
  | { k: 'restore'; id: number }
  | { k: 'reset'; id: number }
  | { k: 'still' }
  /** the hood as changed (`null`: taken out; `found`: reset) and as it was */
  | { k: 'hood'; to: HoodSetup | null; was?: HoodSetup }
  /** Find moving parts (`list`: the rows were edited while it ran, so only the list landed); `rows`: the rows it gave */
  | { k: 'find'; list?: true; rows: { id: number; role: MotionRole; parts: number[] }[] };

/**
 * WHAT A DETAIL CHANGE KEEPS OF A THING THE PLAYER NAMED (Phase 4, `ui/detailCarry.ts`): its parts as named at
 * another Detail (`at`, the read's `triBudget`), by that read's body ids. Never stored or shared: the share writer
 * strips every one and the share reader drops them (`setupAsStored`, `coerceImportSetup`).
 */
export interface CarryFrom<R = unknown> {
  at: number;
  refs: R;
  /** of a thing parked whole: its parts with no body at the Detail it is parked at (what the line counts) */
  missing?: number[];
  /** ...and, of a removed row, the ones a live row held as well (`CarryLinks.record`) */
  shared?: number[];
}

/** links by parts (`CarryWas.back`). `exact`: a removed row back where it was named, its links just these */
export interface CarryLinks {
  follows?: { bodies: number[]; ratio: number };
  rideOn?: number[];
  /** the row named holds no parts: `bodies` is what it was found with */
  followsEmpty?: true;
  rideEmpty?: true;
  /** `shared`: parts of a removed row that were in a live row too, where it was named */
  record?: { exact: boolean; shared?: number[]; links: Pick<RemovedRow, 'follows' | 'rideOn' | 'foundFollows' | 'foundRideOn' | 'inbound'> };
  /** links the player did not set: the found row's stay */
  own?: ('follows' | 'rideOn')[];
}

/**
 * WHAT THE PLAYER CHANGED OF A FOUND ROW (or hood), in this Detail's ids: the fields, the parts put in and the parts
 * taken out; and the row as it stood when this was written (`row`, with its links by parts), so a change made since is
 * the difference from it (`changesOf`). A row across Details is that Detail's found row with these, never a row
 * carried whole.
 */
export interface CarryMine {
  fields: string[];
  add: number[];
  take: number[];
  /** the found row's kind */
  role?: MotionRole;
  row: object;
  follows?: { bodies: number[]; ratio: number };
  rideOn?: number[];
}

/** a thing's parts across Detail changes: where it was named (`from`, the first its own), the parts with no body at
 *  this Detail (`parked`), the whole thing as it was at the Detail it was last changed at (`home`: back there with
 *  nothing changed since, it comes back as it was), and the thing as it landed here (`seen`: unchanged since, `from`
 *  is carried again) */
export interface CarryWas<R = unknown> {
  from: CarryFrom<R>[];
  parked?: CarryFrom<R>[];
  home?: { at: number; thing: unknown };
  seen?: string;
  /** back at its home, where it had been changed since it came: carried from here again, whatever `seen` says */
  own?: true;
  /** a row's (or the hood's) changes against the found one, as carried here (`CarryMine`) */
  mine?: CarryMine;
  /** between a Detail change and its search landing: a row's or a removed row's links by the parts of the rows they
   *  name (`settleLinks` points them at the rows the search gave) */
  back?: CarryLinks;
  /** a row the search gave, tagged edited only because the row it names is changed: the player named nothing of it, so
   *  while it stays as it landed the next Detail change leaves it to the search */
  search?: true;
}

/** `ImportSetup.foundMotion`: the rows a search with no edits found (`canonRow` key order), and the BIOBUZZ intake
 *  that went with them (absent for other games) */
export interface FoundMotion {
  motion: MotionGroup[];
  intake?: NonNullable<RobotSpec['bbMech']>['intake'];
  /** the hood the search found with them (2026-12-21; absent: none found, or a snapshot from before) */
  hood?: HoodSetup;
  /** the launcher placements the Moving parts step moved since (its exit point): what each was (`null`: none) and
   *  what the step set it to, in the editor's MODEL frame, for Clear edits. Stored and shared in the ROBOT's frame
   *  (less the origin, as the placements are: `exitToRobot`), and put back around the reopened model's origin
   *  (Phase 4, 2026-12-21); a reader keeps only finite, bounded points (`cleanExit`) */
  exit?: { shooter?: { was: ExitPoint | null; set: ExitPoint }; shooter2?: { was: ExitPoint | null; set: ExitPoint } };
  /** DEVICE ONLY: the search this list answers */
  ask?: FoundAsk;
}

/** the search a list as found answers: its message's key (`findKey`), whether it asked for two turrets, and `carried`:
 *  no search of this Detail gave it, it came with the rows from another one and waits for its own */
export interface FoundAsk {
  key?: string;
  twin?: boolean;
  /** how many turrets the build had (`RemovedUnder.turrets`; absent: by `twin`) */
  turrets?: number;
  /** the build it was found for (`buildKey`, hashed): another one on the robot waits for its own search (`listBehind`) */
  build?: string;
  carried?: true;
  /** `carried`: the Detail the rows are at */
  at?: number;
}

/** a launcher placement in `FoundMotion.exit` */
export type ExitPoint = { x: number; y: number; z: number };

/**
 * A FOUND ROW THE PLAYER REMOVED (`ImportSetup.removedRows`): the row as it was, and its row links both ways named
 * by parts (an index into `motion` goes stale as the list moves on), so Restore links it again to the rows holding
 * most of those parts, if any still do.
 */
/** at most this many removed found rows are kept (`ImportSetup.removedRows`): the editor removes no more (it says
 *  so), and the share reader reads that many, so an export never drops them. Far past any robot: a list holds at
 *  most 64 rows */
export const REMOVED_ROWS_MAX = 256;

/** the longest name a row takes (`MotionGroup.name`) */
export const ROW_NAME_MAX = 32;

/** a row's fields in the order the editor writes them (`canonRow`; a row's `foundAs` keeps the same order) */
export const MOTION_ROW_KEYS = ['role', 'bodies', 'corner', 'guessed', 'name', 'filePose', 'foldDeg', 'deployDeg', 'flip', 'drive', 'axis', 'axisBody', 'axisLine', 'amount', 'follows', 'rideOn', 'face', 'aimDeg', 'rampFrom', 'found', 'edited', 'foundAs'] as const;

/**
 * THE FOUND VALUES OF FIELDS NEWER THAN A READER (2026-12-21): a reader from before refuses a row whose `foundAs`
 * names a field it does not know, so a stored row keeps the found `name` and `axisLine` in `foundAsMore` instead
 * (`rowsAsStored`), which such a reader never looks at, and this build puts them back (`rowsAsRead`).
 */
export const FOUND_AS_MORE = ['name', 'axisLine'] as const;

/** a row's `foundAs` with its keys in `MOTION_ROW_KEYS` order */
export function sortFoundAs(f: Record<string, unknown>): Record<string, unknown> {
  const at = (k: string): number => {
    const i = (MOTION_ROW_KEYS as readonly string[]).indexOf(k);
    return i < 0 ? 99 : i;
  };
  return Object.fromEntries(Object.entries(f).sort((x, y) => at(x[0]) - at(y[0])));
}

/** rows as stored: the found values of `FOUND_AS_MORE` fields moved out of `foundAs` into `foundAsMore` */
export function rowsAsStored<T extends object>(rows: readonly T[]): T[] {
  return rows.map((g) => {
    const fa = (g as { foundAs?: Record<string, unknown> }).foundAs;
    if (!fa || !FOUND_AS_MORE.some((k) => k in fa)) return g;
    const keep: Record<string, unknown> = {};
    const more: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(fa)) ((FOUND_AS_MORE as readonly string[]).includes(k) ? more : keep)[k] = v;
    return { ...g, foundAs: keep, foundAsMore: more };
  });
}

/** rows as read: `foundAsMore` put back into `foundAs` (in order); a row with none as it was */
export function rowsAsRead<T extends object>(rows: readonly T[]): T[] {
  return rows.map((g) => {
    const r = g as { foundAs?: Record<string, unknown>; foundAsMore?: Record<string, unknown> };
    if (!r.foundAsMore) return g;
    const { foundAsMore, ...rest } = r;
    return { ...rest, foundAs: sortFoundAs({ ...(rest.foundAs ?? {}), ...foundAsMore }) } as T;
  });
}

export interface RemovedRow {
  /** the row as it was; its own `follows` and `rideOn` (and those in its `foundAs`) are stale, set again on Restore */
  row: MotionGroup;
  /** its place in the list as found: the live rows and the removed ones together, in order (`restoreRow` puts it
   *  back there, whatever was restored before it) */
  at?: number;
  /** its name in the list when it was removed ("Intake roller 2"), so it does not take a live row's name */
  label?: string;
  /** what it was geared to, by that row's parts, and the ratio */
  follows?: { bodies: number[]; ratio: number };
  /** what it rode on, by that row's parts */
  rideOn?: number[];
  /** its `foundAs` had a `follows` (null: found with none) or a `rideOn`: by parts too */
  foundFollows?: { bodies: number[]; ratio: number } | null;
  foundRideOn?: number[] | null;
  /** the rows that were geared to it (`follows`, the ratio) or rode on it, by their parts; `found`: the link was in
   *  that row's `foundAs` */
  inbound?: { bodies: number[]; link: 'follows' | 'rideOn'; ratio?: number; found?: true }[];
  /** what the player removed under another launcher choice, where this row is only what it is in this one's list: its
   *  own first, then those that are the same row here (`forLauncher`). Absent: this row, under this choice */
  under?: RemovedUnder[];
}

/** a removed row as it was when removed, and the launcher choice it was removed under: none, one or two turrets */
export interface RemovedUnder {
  turrets: number;
  rec: Omit<RemovedRow, 'under'>;
}

// ---- moving parts ----------------------------------------------------------------------------

/**
 * What a group of CAD bodies does in a match. `wheel`, `roller` and `flywheel` SPIN about their own
 * axle; `turret` turns about a vertical axis; `ramp` (BIOBUZZ's deployable intake) and `fold` (any
 * part the file shows deployed) swing about a HINGE, and are measured folded, which is the robot's
 * starting configuration.
 */
export type MotionRole = 'wheel' | 'roller' | 'flywheel' | 'turret' | 'ramp' | 'fold' | 'spin' | 'swing' | 'slide';

/**
 * THE GENERIC JOINTS, for a mechanism the named roles do not cover (`docs/area/robot-import.md`,
 * "Moving parts"): `spin` turns continuously about an axle, `swing` turns to an angle and back (an arm,
 * a kicker, a claw), `slide` moves along a line and back (a lift, an extension). Each is DRIVEN by one
 * of the robot's own signals (`MotionDrive`), or GEARED to another moving part at a ratio.
 */
// `place`: BIOBUZZ's Box Tube placing (a FLOWER in reach, `bbFlowerInReach`), added 2026-10-04 for a box
// tube's stages; a viewer from before reads it as no drive (the default)
export const JOINT_ROLES: readonly MotionRole[] = ['spin', 'swing', 'slide'];

/**
 * What moves a generic joint, read off the robot's state the way the standard parts read it (BIOBUZZ
 * 3D draws them; the other games are drawn from above): the intake running, the launcher spun up, a
 * shot just fired (a pulse), the ramp out, the chassis's speed (a fraction of its top speed), or
 * always on.
 */
export type MotionDrive = 'intake' | 'shooter' | 'fire' | 'ramp' | 'drive' | 'always' | 'place';
export const MOTION_DRIVES: readonly MotionDrive[] = ['intake', 'shooter', 'fire', 'ramp', 'drive', 'always', 'place'];

/** a generic joint's direction: one of the robot's own axes (+x front, +y left, +z up), or a picked
 *  part's (`axisBody`: its round axle, or a slide rail's long side) */
export type JointAxis = 'forward' | 'left' | 'up' | 'part';

export const SPIN_ROLES: readonly MotionRole[] = ['wheel', 'roller', 'flywheel', 'spin'];
export const HINGE_ROLES: readonly MotionRole[] = ['ramp', 'fold'];

/** one moving part as the player set it up (frame-free: bodies and choices, never positions) */
export interface MotionGroup {
  /** DEVICE ONLY: the row's parts as named at another Detail (`CarryWas`) */
  was?: CarryWas;
  role: MotionRole;
  /** the model's bodies in it (`MeshPart.body` ids), ascending */
  bodies: number[];
  /** spin (or swing) the other way */
  flip?: boolean;
  /** `wheel`: which wheel, 0..3 (FL, FR, BL, BR) */
  corner?: number;
  /** `wheel`: found at guessed spots (no drive wheel was found or placed), so not a known drive wheel */
  guessed?: true;
  /** `ramp`, `fold`: how the FILE shows it. `deployed` (the default): it is turned up about its hinge
   *  for the starting configuration; `folded`: the file already is the starting configuration */
  filePose?: 'deployed' | 'folded';
  /** `filePose: 'deployed'`: degrees it folds up by (absent: until it stands upright) */
  foldDeg?: number;
  /** `filePose: 'folded'`: degrees it swings down to deploy (absent: `DEFAULT_DEPLOY_DEG`) */
  deployDeg?: number;
  /** the editor found it (`findWheelGroups`, `findRollerGroups`, …), not the player: said beside it
   *  until the player edits it */
  found?: boolean;
  /** the editor found it and the row now differs from what was found (`editRow` in `ui/motionList.ts`): `found`
   *  is gone while it does, so a search keeps it as a row the player made. A row changed back is `found` again.
   *  Absent: found as it is, or added */
  edited?: true;
  /** `edited`: each field the player changed, as it was found (null: the found row had none), so a change back
   *  is seen as one (`editRow`) */
  foundAs?: Record<string, unknown>;
  /** `turret`: the player's turn of its shot, degrees counter-clockwise in plan from the way it throws as
   *  found (`MotionPart.throwDir`: its row's `face`, else `turretGuessFace`, else the robot's front).
   *  Frame-free like `face`. An overlay on the row: it leaves `found` as it is, and a search carries it to the
   *  turret found in the same place (`carryAims`). Set, the measured and stored facing is that way
   *  (`MotionPart.face`). Absent: as found */
  aimDeg?: number;
  /** `spin`, `swing`, `slide`: what moves it (absent: `always` for a spin, `intake` otherwise) */
  drive?: MotionDrive;
  /** `spin`, `swing`, `slide`: its direction (absent: its own round axle for a spin, `left` for a
   *  swing, `up` for a slide) */
  axis?: JointAxis;
  /** `axis: 'part'`: the body whose axle (or, for a slide, long side) it takes; a swing also turns
   *  about that axle's line */
  axisBody?: number;
  /** an axle through two parts' centres, picked by hand where no round part marks it (2026-12-21): the
   *  two bodies, distinct. Read before `axisBody` by every spinning kind and by a swing or slide. Frame-free
   *  like `axisBody`: body ids, so it survives a turn of the model and Save */
  axisLine?: [number, number];
  /** the player's name for the row (2026-12-21), at most `ROW_NAME_MAX` characters; absent or blank: the
   *  generated one (`motionNames`) */
  name?: string;
  /** `spin`: turns a second at full drive; `swing`: degrees at full drive; `slide`: inches at full
   *  drive (absent: `JOINT_DEFAULT_AMOUNT`) */
  amount?: number;
  /** moves as another group does, times `ratio` (a gear train, a belt, a cascade's second stage): its
   *  own drive and amount are then not used. An index into the setup's `motion`. */
  follows?: { group: number; ratio: number };
  /** rides on another group (an arm on a slide, a claw on an arm): moves with it. An index into the
   *  setup's `motion`. */
  rideOn?: number;
  /** `turret`: the way its launcher throws at rest, degrees counter-clockwise in plan from the way its
   *  largest flywheel stands off its axis (`turretThrow`, read off the hood's exit). Frame-free: it turns
   *  with the model. Absent: not read, and the 3D scene guesses from the flywheel (`turretFace`) */
  face?: number;
  /** `ramp` made by hand (added, or another kind changed to a ramp) on a BIOBUZZ build whose intake was not a
   *  ramp: the intake before (`intake`) and the one the row set (`set`), so the intake goes back when the last
   *  such row goes (`rampBack` in `ui/motionEdits.ts`), unless the player changed it since. Never compared or
   *  kept in `foundAs` */
  rampFrom?: { intake: unknown; set: unknown };
}

/**
 * A TURRETED LAUNCHER'S HOOD THAT TILTS WITH THE SHOT (`findHood`, `motion.ts`). Frame-free, like a row:
 * bodies and numbers, never positions. It turns about `pin`'s round axle, by the sim's turret pitch less
 * `fileDeg` (the shot the file shows), held within `lo`..`hi`. Which way is up is `sign` against the axle
 * turned so the hood's middle lies on its positive side (`hoodAxis`). A gear it drives turns `ratio` times
 * as far about its own axle.
 */
export interface HoodSetup {
  /** the bodies that tilt, ascending (every one of them also in the turret's row) */
  bodies: number[];
  /** the round body it turns on: a pin, a shaft, a shoulder bolt */
  pin: number;
  /** the shot the file shows, degrees above level */
  fileDeg: number;
  /** +1: a positive turn about `hoodAxis` raises the shot; −1: it lowers it */
  sign: 1 | -1;
  /** how far it tilts from the file's pose, degrees: `lo` ≤ 0 ≤ `hi` (its clearance) */
  lo: number;
  hi: number;
  /** gears it drives: each turns `ratio` times the hood's tilt about its own axle */
  gears?: { bodies: number[]; ratio: number }[];
  found?: boolean;
  /** DEVICE ONLY: the hood's parts as named at another Detail (`CarryWas`) */
  was?: CarryWas;
}

/** a hood as measured: MODEL frame, a positive turn about `axis` raises the shot (`deriveHood`) */
export interface MeasuredHood {
  bodies: number[];
  pivot: [number, number, number];
  axis: [number, number, number];
  /** the file's shot, radians, and the tilt it may take, radians */
  file: number;
  lo: number;
  hi: number;
  gears: { bodies: number[]; pivot: [number, number, number]; axis: [number, number, number]; ratio: number }[];
}

/**
 * A HOOD IN THE STORED MESH: a node under its turret's, at its pivot, with this in `extras.dsimHood`
 * (never `dsim`, so a viewer from before draws it with the turret). Stored-mesh frame. Its tilt is
 * clamp(pitch − `file`, `lo`, `hi`) radians about `axis`, times `ratio` for a gear it drives.
 */
export interface StoredHood {
  v: 1;
  axis: [number, number, number];
  file: number;
  lo: number;
  hi: number;
  ratio?: number;
}

/** `extras.dsimHood` as a `StoredHood`, or null; every field checked (a room's relay is another player's) */
export function readStoredHood(x: unknown): StoredHood | null {
  if (!x || typeof x !== 'object') return null;
  const o = x as Record<string, unknown>;
  const a = o.axis;
  if (o.v !== 1 || !Array.isArray(a) || a.length !== 3 || !a.every((v) => typeof v === 'number' && Number.isFinite(v))) return null;
  const l = Math.hypot(a[0], a[1], a[2]);
  const f = (v: unknown, lo: number, hi: number): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : null);
  const file = f(o.file, -Math.PI, Math.PI);
  const lo = f(o.lo, -Math.PI, 0);
  const hi = f(o.hi, 0, Math.PI);
  if (l < 1e-6 || file === null || lo === null || hi === null) return null;
  const out: StoredHood = { v: 1, axis: [a[0] / l, a[1] / l, a[2] / l], file, lo, hi };
  const r = o.ratio === undefined ? null : f(o.ratio, -20, 20);
  if (r !== null) out.ratio = r;
  return out;
}

/** a hood's tilt (rad) at the turret pitch `pitch`: the pitch less the file's shot, within its clearance;
 *  a gear it drives, times its ratio */
export function hoodTilt(info: StoredHood, pitch: number): number {
  return Math.max(info.lo, Math.min(info.hi, pitch - info.file)) * (info.ratio ?? 1);
}

/**
 * THE PITCH A HOOD IS DRAWN AT: its turret's (`bbTurretPitch`, or a double turret's second), else the
 * file's own shot. DOM-free and read off the robot state alone, so a local robot, a remote one drawn
 * from its snapshots (`withTurret`) and a replay's frame tilt the hood the same way (smoke: "hood draw:")
 */
export function hoodPitch(r: { bbTurretPitch?: number; bbTurret2Pitch?: number }, turret: 0 | 1, info: StoredHood): number {
  return (turret === 1 ? r.bbTurret2Pitch : r.bbTurretPitch) ?? info.file;
}

/** a generic joint's amount when the player has not said: turns a second, degrees, inches */
export const JOINT_DEFAULT_AMOUNT: Readonly<Record<'spin' | 'swing' | 'slide', number>> = { spin: 2, swing: 90, slide: 10 };

/** how far a part the file shows folded swings down to deploy, when the player has not said */
export const DEFAULT_DEPLOY_DEG = 90;

/**
 * ⚠️ **A ROBOT UP TO A QUARTER INCH OVER 18 IN IS SAVED** (2026-12-20, owner's decision, every game). A CAD
 * model a hair over (a plate's chamfer, a bolt head) is not a robot to fold or to block: a side under
 * 18 + this (shown as 18.2 in or less) saves with a note, and drives as 18 in (`buildDescriptor` clips the
 * footprint to 18 in, so the room never rescales it). Past it the oversize block is as it was. Inches.
 */
export const ROBOT_TOL_IN = 0.25;

/**
 * A moving part as MEASURED: MODEL frame, inches, in the STARTING pose (a ramp folded). A positive
 * turn about `axis` is the part's own sense: a wheel rolling the robot forward, a roller drawing in,
 * a flywheel throwing outward over its top, a turret turning left, a ramp deploying.
 */
export interface MotionPart {
  role: MotionRole;
  bodies: number[];
  /** a point on the axis */
  pivot: [number, number, number];
  /** unit direction */
  axis: [number, number, number];
  /** wheel: its rolling radius; roller, flywheel: its outer radius (inches; 0 for the rest) */
  radius: number;
  /** ramp, fold: radians from the starting pose to deployed (0 for the rest) */
  deploy: number;
  /** the part this one rides on (a roller on a ramp, a flywheel on a turret), by index, or -1 */
  parent: number;
  corner?: number;
  /** the `ImportSetup.motion` group it was measured from */
  group: number;
  /** `spin`, `swing`, `slide`: its drive and amount (turns a second, RADIANS, inches) */
  drive?: MotionDrive;
  amount?: number;
  /** moves as part `index` does (an index into the measured parts), times `ratio` */
  follows?: { index: number; ratio: number };
  /** `turret`: the way it throws at rest, radians counter-clockwise in plan from +x (`throwDir` turned by its
   *  row's `aimDeg`): what the bake stores. Absent: no flywheel to read it off and none set (it throws forward) */
  face?: number;
  /** `turret`: the way it throws at rest AS FOUND, before the player's turn (`aimDeg`), radians as `face`: its
   *  row's `face` when there is one, else `turretGuessFace` (the 3D scene's rule too), else the robot's front.
   *  The editor shows this plus the row's `aimDeg`, so a measurement still on its way never doubles a turn.
   *  Editor only, never stored */
  throwDir?: number;
}

/**
 * THE STORED MESH'S MOVING PARTS: every moving part is its own node in the stored GLB, translated to
 * its pivot (its geometry relative to it), with this in the node's `extras` under `dsim` (GLTFLoader
 * puts it in `userData.dsim`). Stored-mesh frame: `axis` is a unit vector there; `radius` is inches.
 * A viewer that knows nothing of it draws the node where it is: the starting pose.
 */
export interface StoredMotion {
  v: 1;
  role: MotionRole;
  axis: [number, number, number];
  radius: number;
  deploy: number;
  corner?: number;
  /** its place among the stored moving parts, for `follow` */
  id?: number;
  /** `spin`, `swing`, `slide`: what moves it, and how far at full drive (turns a second, radians, inches) */
  drive?: MotionDrive;
  amount?: number;
  /** moves as stored part `id` does, times `ratio` */
  follow?: { id: number; ratio: number };
  /** a wheel, roller, flywheel, turret, ramp or fold: the `SPIN_LINE` its axle was baked by. Absent on a mesh baked
   *  before it existed, whose axle the 3D scene reads again off the part itself (`restoreSpinLines`) */
  line?: number;
  /** `turret`: the way its launcher throws at rest, radians counter-clockwise in the ROBOT's plan from its
   *  front, in (-π, π]. Read at import off the hood's exit (`MotionPart.face`). Absent (a mesh baked before,
   *  or none read): the 3D scene guesses it from the flywheel (`turretFace`) */
  face?: number;
}

/**
 * THE AXLE RULE A STORED MOVING PART WAS BAKED BY (`spinLine`, `turretAxis` and `hingeNear`, `motion.ts`). 2: a
 * spinning part on its own shaft's line, in position and direction, never a bolt circle (2026-11-29). 3: a
 * ramp or fold on the rod it is bored round, a spinning part's shaft included, and a turret drawn about its
 * bearing where its launcher was left on its ring's box centre (2026-12-02; turrets, ramps and folds were
 * first stamped then). 4: a spinning part's shaft taken as far from its fit as the fit may have been moved
 * onto a model axis, 20° (a launcher on a turret turned in the file, 2026-12-16). A part is read again below the line its own role was last changed at (`LINE_OF`), so
 * a raise reads again only what it changed. Raise it with any change to a rule: a mesh stored below it has
 * those axles read again when the 3D scene loads it, and a room's lighter copy is cut from a mesh read again
 * (`liteMesh`).
 */
export const SPIN_LINE = 4;
/** the line each role's rule last changed at: a stored part below its own is read again */
const LINE_OF: Readonly<Partial<Record<MotionRole, number>>> = { wheel: 4, roller: 4, flywheel: 4, turret: 3, ramp: 3, fold: 3 };

/** is this stored part's axle from before its role's rule last changed (`LINE_OF`)? A geared part never is */
export function staleLine(info: StoredMotion): boolean {
  const want = LINE_OF[info.role];
  return want !== undefined && !info.follow && (info.line ?? 0) < want;
}

export const MOTION_ROLES: readonly MotionRole[] = ['wheel', 'roller', 'flywheel', 'turret', 'ramp', 'fold', 'spin', 'swing', 'slide'];
/** a generic joint's amount, at most: 50 turns a second, two full turns of swing, 60 in of slide */
const AMOUNT_MAX: Readonly<Record<'spin' | 'swing' | 'slide', number>> = { spin: 50, swing: 4 * Math.PI, slide: 60 };

/**
 * A node's `userData.dsim` as a `StoredMotion`, or null. Read on a mesh that may be another player's
 * (a room's relay), so every field is checked: a known role, a finite axis made unit, a radius in
 * [0, 20] in, a deploy angle in [0, π], a joint's drive one of `MOTION_DRIVES` and its amount within
 * `AMOUNT_MAX`, ids and a follow's ratio in range. An older viewer reads a joint's unknown role as no
 * moving part at all, and draws it where it is.
 */
/** an angle in (-π, π] */
export function wrapPi(a: number): number {
  const w = a - 2 * Math.PI * Math.floor((a + Math.PI) / (2 * Math.PI));
  return w <= -Math.PI ? w + 2 * Math.PI : w;
}

export function readStoredMotion(x: unknown): StoredMotion | null {
  if (!x || typeof x !== 'object') return null;
  const o = x as Record<string, unknown>;
  if (o.v !== 1 || !MOTION_ROLES.includes(o.role as MotionRole)) return null;
  const a = o.axis;
  if (!Array.isArray(a) || a.length !== 3 || !a.every((v) => typeof v === 'number' && Number.isFinite(v))) return null;
  const l = Math.hypot(a[0], a[1], a[2]);
  if (l < 1e-6) return null;
  const num = (v: unknown, lo: number, hi: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : 0);
  const out: StoredMotion = { v: 1, role: o.role as MotionRole, axis: [a[0] / l, a[1] / l, a[2] / l], radius: num(o.radius, 0, 20), deploy: num(o.deploy, 0, Math.PI) };
  if (typeof o.corner === 'number' && Number.isInteger(o.corner) && o.corner >= 0 && o.corner < 4) out.corner = o.corner;
  const int = (v: unknown, hi: number): number | null => (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < hi ? v : null);
  const id = int(o.id, 64);
  if (id !== null) out.id = id;
  if (out.role === 'spin' || out.role === 'swing' || out.role === 'slide') {
    if (MOTION_DRIVES.includes(o.drive as MotionDrive)) out.drive = o.drive as MotionDrive;
    out.amount = num(o.amount, 0, AMOUNT_MAX[out.role]);
  }
  const line = int(o.line, 64);
  if (line !== null) out.line = line;
  // a fold the player gave a drive (2026-12-21): it deploys as that drive goes; absent, it stays folded as before
  if (out.role === 'fold' && MOTION_DRIVES.includes(o.drive as MotionDrive)) out.drive = o.drive as MotionDrive;
  if (out.role === 'turret' && typeof o.face === 'number' && Number.isFinite(o.face)) out.face = wrapPi(o.face);
  if (o.follow && typeof o.follow === 'object') {
    const f = o.follow as Record<string, unknown>;
    const fid = int(f.id, 64);
    if (fid !== null && typeof f.ratio === 'number' && Number.isFinite(f.ratio)) out.follow = { id: fid, ratio: Math.max(-100, Math.min(100, f.ratio)) };
  }
  return out;
}

/**
 * Is every wheel, roller, flywheel, turret, ramp and fold of a GLB (its JSON chunk's `nodes[].extras.dsim`) stamped at
 * `SPIN_LINE`, or geared to another? A room's lighter copy cached before (`meshLite`) was cut from a mesh
 * whose axles were not read again, and it carries no body ids to read them by, so it is made again
 * (`importVisualsClient.ts`). False for anything that is not a GLB with a JSON chunk.
 */
export function glbLinesCurrent(glb: Uint8Array): boolean {
  if (glb.byteLength < 20) return false;
  const dv = new DataView(glb.buffer, glb.byteOffset, glb.byteLength);
  if (dv.getUint32(0, true) !== 0x46546c67 || dv.getUint32(16, true) !== 0x4e4f534a) return false;
  const len = dv.getUint32(12, true);
  if (20 + len > glb.byteLength) return false;
  let json: { nodes?: { extras?: { dsim?: unknown } }[] };
  try {
    json = JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + len)));
  } catch {
    return false;
  }
  for (const n of Array.isArray(json.nodes) ? json.nodes : []) {
    const info = readStoredMotion(n?.extras?.dsim);
    if (info && staleLine(info)) return false;
  }
  return true;
}

/**
 * The stored GLB's ceiling: a bake over it is simplified until it fits (`bakeSceneHere`). 14M
 * triangles at the ~9 bytes each of a Light mesh, but 27 to 29M at the 4.6 to 5.0 of the vendors' kits
 * at Full (6.5 on the dense stress robot: 20.7M), over three times the largest kit measured (goBILDA's
 * DECODE bot, 7.36M); it was 4 MiB while every robot was simplified to 250k. `SHARE_MAX_TRIANGLES`
 * (`shareModelCheck.ts`) is a quarter of it.
 */
export const MAX_MESH_BYTES = 128 * 1024 * 1024;

// ---- measurement ---------------------------------------------------------------------------

export type ImportCheckCode =
  | 'empty'
  | 'oversize'
  | 'size-tolerated'
  | 'units-suspect'
  | 'up-uncertain'
  | 'no-floor'
  | 'few-wheels'
  | 'wheels-picked'
  | 'wheels-off-hull'
  | 'mass-low'
  | 'mass-high'
  | 'rpm-low'
  | 'rpm-high'
  | 'tank-rpm-clamped'
  | 'hull-simplified'
  | 'mesh-simplified'
  | 'front-assumed';

/**
 * Which way the robot faces, from its geometry (`detectFront`, `docs/area/robot-import.md`). Three
 * cues, each a vote along the footprint's two axes: an INTAKE (low geometry across the robot that
 * reaches out past the wheels further at one end than the other), the WHEELS set back from one
 * end, and the MASS (surface area) sitting toward the other end. When they agree strongly enough the
 * front is DETECTED; otherwise it is ASSUMED to be the CAD front view (`defaultFront`) and the
 * editor says so.
 */
export interface FrontDetection {
  /** the quarter turns (the setup's `yaw`, from the CAD front) that put the found front at +x */
  yaw: QuarterTurns;
  /** 0..1, how far the strongest direction is ahead of the rest */
  confidence: number;
  /** confidence ≥ `FRONT_MIN_CONFIDENCE`: the front was found, not assumed */
  detected: boolean;
  /** the cue that carried it: 'intake', 'wheels' or 'mass'; null when none did */
  cue: 'intake' | 'wheels' | 'mass' | null;
}

/** one plain-language check, for the Review step (copy follows `docs/area/ui.md`) */
export interface ImportCheck {
  code: ImportCheckCode;
  /** `block`: Save stays disabled. `warn`: shown, Save allowed. `info`: a note */
  level: 'block' | 'warn' | 'info';
  message: string;
  /** the control its Fix goes to, when it is not the one its code always goes to (a Model step control,
   *  or `ri-moving`: the Moving parts step) */
  focus?: string;
}

export interface WheelDetection {
  /** FL FR BL BR, MODEL frame, or null when detection failed */
  wheels: Vec2[] | null;
  /** every floor-contact cluster's centre, MODEL frame, for the editor's inset */
  contacts: Vec2[];
  /** why detection failed or what it chose, a plain sentence */
  note: string;
}

/** bodies that float apart from the robot (`findFloatingParts`, MODEL frame) */
export interface FloatingGroup {
  /** its bodies (`MeshPart.body`), ascending */
  bodies: number[];
  /** the gap from its box to the nearest box on the robot, inches */
  gapIn: number;
  /** its box, inches */
  size: [number, number, number];
  /** set when it HANGS below the floor the robot stands on (`hangingParts`), not floating: how far
   *  its lowest point is under it, inches */
  hangIn?: number;
  /** set when it LOOKS LIKE A GAME BALL (`findGamePieces`), not floating: the ball's diameter, inches */
  pieceIn?: number;
}

/** what `measureParts` (and the engine's `normalise`) reports */
export interface ImportMeasurement {
  units: LengthUnit;
  unitsDetected: boolean;
  up: UpAxis;
  upDetected: boolean;
  /** best-minus-second up-axis score; under 0.15 the UI should ask */
  upMargin: number;
  yaw: QuarterTurns;
  /** source → MODEL frame, column-major 4×4 (scale, up rotation, front, yaw, floor, centring) */
  sourceToModel: number[];
  /** bounding box of the whole model in the MODEL frame, inches */
  size: { length: number; width: number; height: number };
  /** footprint hull, MODEL frame, CCW, ≤ hullMaxVerts, quantised to 1/64 in */
  hull: Vec2[];
  /** vertex count of the raw hull before reduction */
  hullRawVerts: number;
  /** largest distance from a raw hull vertex to the reduced hull, inches */
  hullDeviation: number;
  wheels: WheelDetection;
  /** which way the geometry says the robot faces (measured in this orientation, given as a yaw) */
  front: FrontDetection;
  /** wheels in force: the override, else detected (lined up into a rectangle when the layout asks
   *  for one, `squareWheels`), else the guess inside the drive base (`wheelsGuessed`), else null */
  wheelsUsed: Vec2[] | null;
  wheelSource: 'manual' | 'detected' | 'none';
  /** none were found or placed, and `wheelsUsed` is the guess inside the drive base (`wheelGuess`) */
  wheelsGuessed?: true;
  /** the detected wheels were moved to line them up into a rectangle (absent when they were not,
   *  an exact rectangle included) */
  wheelsSquared?: true;
  /** the robot-local origin (wheelbase centre, else hull box centre), MODEL frame */
  origin: Vec2;
  heightIn: number;
  /** robot-local frame (already shifted), absent when one prism is close enough */
  bands?: ImportedBand[];
  trisIn: number;
  checks: ImportCheck[];
  /** the moving parts, MODEL frame, starting pose (absent when the setup has none) */
  motion?: MotionPart[];
  /** the hood that tilts with the shot, MODEL frame (`ImportSetup.hood`; absent when none) */
  hood?: MeasuredHood;
  /** bodies that float apart from the robot, nearest first (`findFloatingParts`; the deleted ones
   *  are not looked at) */
  floating?: FloatingGroup[];
  /** a ground plate under the wheels (`StandFloor.plate`) and what sits on it below the floor, joined to
   *  nothing on the robot (`floorFixture`): their bodies. A new read deletes them (`groundPlateOut`) */
  plate?: number[];
  /**
   * the box of EVERY part, parts left out of the footprint included, in ROBOT-LOCAL inches (the model
   * frame less `origin`, z the height above the floor). Present only when parts are left out of the
   * footprint (`ImportSetup.apart`): nothing else can reach past the drive base's own box, which the
   * 18 in check bounds. Review holds it to `ROBOT_MESH_BOX_IN` (`meshReach`).
   */
  reach?: { min: [number, number, number]; max: [number, number, number] };
}

// ---- the library record (plan §3.2) ------------------------------------------------------

export interface LibrarySource {
  name: string;
  format: string;
  bytes: number;
  trisIn: number;
  trisOut: number;
}

export interface LibraryRobot {
  /** = spec.imported.id */
  id: string;
  game: GameId;
  spec: RobotSpec;
  /** normalised GLB (stored mesh frame above), ≤ `MAX_MESH_BYTES`: every triangle at Full detail, 250k
   *  at Light (≤ 4 MB and ≤ 400k before 2026-10-04); quantised and meshopt-packed since 2026-10-03
   *  (engine/storedGlb.ts), a float GLB when saved before */
  mesh: Blob;
  /** top-down orthographic PNG, `TOP_IMAGE_PX`, transparent; frame: `topImageFrame` */
  top: Blob;
  /** 3/4 view PNG for cards, `THUMB_PX` */
  thumb: Blob;
  /** a lighter GLB (same frame) for a room's visuals relay, made once by the engine's `liteMesh` when
   *  `mesh` is over the relay's 1 MiB cap; absent when `mesh` already fits or has not been needed. A
   *  re-save of the robot drops it, because the mesh it was cut from may have changed. */
  meshLite?: Blob;
  /** the import id inside the share file this robot was added from. A share-file import always gets
   *  a FRESH id (a room refuses two seats with one id, so two teammates who loaded the same file
   *  could not sit together); this is how a second import of that file on this device is still
   *  recognised as the same robot. Absent on robots imported from CAD. */
  sharedFrom?: string;
  source: LibrarySource;
  setup: ImportSetup;
  created: number;
  updated: number;
  /** the part names read from the robot's file (`PreparedModel.partNames`), for the editor's parts list when the
   *  robot is opened again. THIS DEVICE ONLY (2026-12-21): stored beside the record, never in it (`library.ts`),
   *  and never read by the share exporter or the room sender; absent on a robot added from a share file */
  partNames?: { name: string; bodies: number[] }[];
}

/** a library row without its blobs, for lists */
export type LibraryEntry = Omit<LibraryRobot, 'mesh' | 'top' | 'thumb' | 'meshLite' | 'partNames'>;

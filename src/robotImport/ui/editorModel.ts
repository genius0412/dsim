/**
 * THE IMPORTER EDITOR'S MODEL, DOM-free so `npm test` can hold it: the document the editor edits
 * (and the draft store keeps), how a document plus a measurement becomes the `RobotSpec` that is
 * test-driven and saved, and the Review step's checks.
 *
 * Frames (`docs/area/robot-import.md`): wheel overrides and mechanism placements are kept in the
 * MODEL frame, which does not move when a wheel is dragged; the descriptor converts them to
 * robot-local when the spec is built.
 */
import type { GameId } from '../../games/types';
import type { DrivetrainType, ImportedEdge, ImportedMech, RobotSpec, Vec2 } from '../../types';
import { coerceSpec } from '../../sim/spawn';
import { IMPORT_MIN_SIDE, IMPORT_ORIGIN_MARGIN, polyPointDepth } from '../../sim/imported';
import { driveParams, massLimits, pushForce, rpmLimits } from '../../sim/drivetrain';
import { chainMassFloorBump } from '../../games/chain/config';
import { DRIVETRAIN_LABELS } from '../../ui/labelData';
import { setColor } from '../partColors';
import { bbox, buildDescriptor, defaultImportSetup, isRectangle, linesToWheels, q64, squareWheels, WHEEL_SQUARE_TOL_IN, wheelLines, type WheelLines } from '../geometry';
import { driveReadout, driveRpmFor, importedDriveFields } from '../drive';
import { motorKey } from '../motorNames';
import { ROBOT_MESH_BOX_IN, type DriveSetup, type FloatingGroup, type FoundMotion, type FrontDetection, type ImportCheck, type ImportMeasurement, type ImportSetup, type LengthUnit, type LibrarySource, type MotionGroup, type MotorChoice, type PartColor, type QuarterTurns, type RemovedRow, type UpAxis, type WheelLayout } from '../types';
import { validateMechFor } from './placement';
import type { CadBuild } from '../motion';
import { BB_TWIN_PARTNER, bbIntakeKindOf, bbLauncherOf, bbScoreModeMirror, type BbIntakeFeed, type BbIntakeKind } from '../../games/biobuzz/mechs';
import { BB_FIXED_HOOD_MAX_DEG, BB_FIXED_HOOD_MIN_DEG, BB_HOOD_DEFAULT_DEG, BB_POLLEN_R } from '../../games/biobuzz/config';
import { BB_IMPORT_DUMP_Z, BB_IMPORT_TURRET_Z } from '../../games/biobuzz/importMech';
import { DECODE_IMPORT_LAUNCH_MIN } from '../../sim/importedMech';
import { BALL_RADIUS } from '../../config';
import { BB_DEFAULT_SHOOTER_MOUNT, bbIntakeEdges, isEdgePos, type BbIntakeMount, type BbMountPos, type BbScoreMode } from '../../games/biobuzz/mounts';
import { COPY } from './copy';
import { chosenSpec, cleanRecords, tidyEdits } from './motionEdits';
import { exitShifted, rampIntakePatch } from './motionList';
import type { DetailRead } from './detailCarry';

export const STEP_COUNT = 4;
/** Model · Drivetrain · Mechanisms · Moving parts · Review */
export type StepIndex = 0 | 1 | 2 | 3 | 4;
/** the Moving parts step and the Review step (`COPY.steps`) */
export const MOVING_STEP = 3;
export const REVIEW_STEP = 4;

/** what the editor edits; plain JSON, so the draft store keeps it as is */
export interface EditorDoc {
  v: 1;
  /** `<game>:new` or `<game>:<id>` */
  key: string;
  game: GameId;
  /** the robot's id (a new one for a new import, the library id when editing) */
  id: string;
  /** the library robot being edited, or null for a new import */
  editId: string | null;
  step: StepIndex;
  setup: ImportSetup;
  /**
   * what auto-detection chose when the file was read, for the "Detected: mm" hints. `yaw` and
   * `front` (absent in drafts from before front detection): the quarter turns the file was read at,
   * and whether that front was found in the geometry or assumed to be the CAD front view.
   */
  detected: { units: LengthUnit; up: UpAxis; yaw?: QuarterTurns; front?: 'detected' | 'assumed'; cue?: FrontDetection['cue'] } | null;
  /** mechanism placements, MODEL frame */
  mech: ImportedMech | null;
  /** identity, mechanism fields and assists; the import fields are filled in by `buildSpec` */
  spec: RobotSpec;
  source: LibrarySource | null;
  /** the model is a saved robot's stored mesh (re-open), not the file it came from */
  savedModel: boolean;
  /**
   * the PLAYER has changed this document (an edit that is not `'auto'`, or a file read over it). An edit of a
   * saved robot that was only OPENED is not worth keeping or announcing: the library has it, so it is not
   * written as a draft (`draftStore.ts`) and a restore says nothing about it (MIMPUI-15a, merge audit RI-02).
   * Sticky: an undo to where it began leaves it set. Absent in drafts from before this field.
   */
  edited?: true;
  /** what reading the file left out or assumed, in the reader's words (Review shows them as notes) */
  notes?: string[];
  /** created time of the library robot being edited */
  created: number | null;
  /** the source file's name, for the robot page's "Resume import" card */
  sourceName: string | null;
  /**
   * what a NEW import's mechanisms were set to from the model (`buildFromCad`), in words for the
   * Mechanisms step; `[]` when the model showed nothing to set. Absent: not looked yet (an edit, a
   * re-open, a draft from before 2026-10-04 never looks).
   */
  cadBuild?: string[];
  /** the drive motor a NEW import's model named (`driveMotorFromNames`), as `motorKey`: said beside the
   *  motor while it is still that one. Absent: the model named none, or it was never looked for */
  cadMotor?: string;
  /**
   * the launcher placements the same read gave (`buildFromCad`, MODEL frame): where Reset puts them
   * back, and what the game's defaults are filled in around
   */
  cadMech?: ImportedMech;
  /** the mechanism fields as that read set them (`cadMechKey`): while they still match, turning the model
   *  reads the build again in its new frame */
  cadKey?: string;
  /** the model was turned (or its units or up axis changed) before the player changed the build:
   *  read it again in the new frame */
  cadReread?: boolean;
  /**
   * a Detail change carried the moving parts onto the new read by position (`carrySetup`, `detailCarry.ts`) and their
   * search has not landed yet: the editor looks again with the carried rows kept (`edits.landCarried`), whatever rows
   * are found, and nothing leaves the editor until it lands (`autoDone`). Kept in the draft, so a reload looks again.
   */
  carry?: true;
  /** the Detail (`ImportSetup.triBudget`) the model on screen was read at (absent: a draft from before) */
  readAt?: number;
  /** DEVICE ONLY: the other reads the setup still names a body of (`DetailRead`, `readsNamed`), each thing matched
   *  from the read it was named at on the next Detail change. Never saved with the robot */
  reads?: DetailRead[];
  /**
   * the MODEL frame `mech`, `cadMech`, `turretRing` and the placed `setup.wheels` are written in:
   * the measurement's `sourceToModel` when they were (`followFrame`). Absent in drafts from before
   * 2026-11-06, which are taken to be in the frame they open in.
   */
  mechAt?: number[];
  /** the measured turret axis the launcher was last put on (MODEL frame, `turretOnRing`) */
  turretRing?: Vec2;
  /** the placements the editor last DEFAULTED in, as it wrote them (MODEL frame, `mechAt`): one still
   *  equal to its default here was never moved, and is defaulted again (`withoutDefaults`) */
  mechAuto?: ImportedMech;
  /**
   * WHICH READ the model in memory is: a number `ImportEditor.readModel` raises each time a model LANDS
   * (a new file, a Detail re-read, a saved robot opened). Every body id in the setup names a body of
   * that read, so an undo or redo whose snapshot has another `readId` takes the body-keyed fields from
   * the document in memory (`restoreDoc`). Kept in the draft with the model it names. Absent (a draft
   * from before 2026-11-27): no read has landed since it was restored, so its snapshots and its model
   * agree; the next read sets 1.
   */
  readId?: number;
  /** the ground plate this read deleted by itself (`groundPlateOut`): not a hand choice a Detail change asks about */
  plateOut?: number[];
  /** the player brought that plate back (`plateKept`): a Detail re-read leaves it in. A new file starts without */
  plateKept?: true;
  updated: number;
}

export const draftKey = (game: GameId, editId: string | null): string => `${game}:${editId ?? 'new'}`;

/** the file's name without its extension (and the `.dsim` of a share file's `.dsim.glb`), cut to the name field's 24 */
export function baseName(file: string): string {
  return (file.replace(/\.[a-z0-9]+$/i, '').replace(/\.dsim$/i, '').replace(/[_]+/g, ' ').trim() || 'Robot').slice(0, 24);
}

/** extra lb a game adds to the mass floor (the same value `coerceSpec` uses) */
export function extraMassFloor(game: GameId, spec: RobotSpec): number {
  return game === 'chain' ? chainMassFloorBump(spec) : 0;
}

export interface Built {
  spec: RobotSpec;
  /** what the player chose before the sim's clamps */
  raw: { rpm: number; tankRpm?: number; massLb: number };
}

/**
 * The spec that is test-driven and saved: the descriptor from the measurement, the drivetrain
 * numbers from the gearing, the game's mechanism fields, and `coerceSpec` with the last word on
 * every one of them. Identity text is kept as typed (it is length-capped on save).
 */
export function buildSpec(doc: EditorDoc, m: ImportMeasurement): Built {
  const descriptor = buildDescriptor({ id: doc.id, measurement: m, mech: doc.mech });
  const hb = bbox(descriptor.hull);
  const box = { length: hb.maxX - hb.minX, width: hb.maxY - hb.minY };
  const extra = extraMassFloor(doc.game, doc.spec);
  const fields = importedDriveFields(doc.spec, doc.setup.drive, box, extra);
  const raw: RobotSpec = {
    ...doc.spec,
    ...fields,
    imported: doc.setup.tune ? { ...descriptor, tune: doc.setup.tune } : descriptor,
    ...(doc.game === 'biobuzz' ? { heightIn: descriptor.heightIn } : {}),
  };
  const spec: RobotSpec = { ...coerceSpec(raw, undefined, doc.game), name: doc.spec.name, teamName: doc.spec.teamName };
  const { rpm, tankRpm } = driveRpmFor(doc.setup.drive);
  return { spec, raw: { rpm, tankRpm, massLb: doc.setup.drive.massLb } };
}

/** the four numbers the Drivetrain step shows, read off the spec that will drive */
export interface DriveNumbers {
  rpm: number;
  topSpeed: number;
  accel: number;
  pushLbf: number;
  rpmRange: { min: number; max: number };
  massRange: { min: number; max: number };
  lines: { label: string; text: string; warn: boolean }[];
  checks: ImportCheck[];
}

const G_IN_S2 = 386.0886;

export function driveNumbers(built: Built, game: GameId): DriveNumbers {
  const s = built.spec;
  const p = driveParams(s);
  const rpmRange = rpmLimits(s.drivetrain);
  const massRange = massLimits(s.drivetrain, s.flywheelInertia, extraMassFloor(game, s));
  const dt = DRIVETRAIN_LABELS[s.drivetrain].toLowerCase();
  const ro = driveReadout(s, { driveRpm: built.raw.rpm, tankRpm: built.raw.tankRpm, massLb: built.raw.massLb }, extraMassFloor(game, s));
  const rawRpm = built.raw.rpm;
  const rawMass = built.raw.massLb;
  const rpmLine =
    rawRpm > rpmRange.max
      ? { text: COPY.rpmHigh(dt, rpmRange.max), warn: true }
      : rawRpm < rpmRange.min
        ? { text: COPY.rpmLow(dt, rpmRange.min), warn: true }
        : { text: COPY.rpmOk(dt, rpmRange.min, rpmRange.max), warn: false };
  const massLine =
    rawMass < s.massLb - 0.005
      ? { text: COPY.massLow(s.massLb), warn: true }
      : rawMass > s.massLb + 0.005
        ? { text: COPY.massHigh(s.massLb), warn: true }
        : { text: COPY.massOk(massRange.min, massRange.max), warn: false };
  return {
    rpm: s.driveRpm,
    topSpeed: p.maxSpeed,
    accel: p.accel,
    pushLbf: pushForce(s) / G_IN_S2,
    rpmRange,
    massRange,
    lines: [
      { label: COPY.statRpm, ...rpmLine },
      { label: COPY.weight, ...massLine },
      { label: COPY.statSpeed, text: s.imported?.tune?.topSpeed !== undefined || s.imported?.tune?.accel !== undefined ? COPY.speedTuned : COPY.speedLine, warn: false },
      { label: COPY.statPush, text: COPY.pushLine, warn: false },
    ],
    checks: ro.checks,
  };
}

/** one line of the Review list */
export interface ReviewItem {
  id: string;
  level: 'block' | 'warn' | 'info' | 'ok';
  text: string;
  /** where "Fix" goes: the step, and the id of the control to focus */
  fix?: { step: StepIndex; focus: string };
}

/** where each engine check is fixed */
const FIX: Partial<Record<ImportCheck['code'], { step: StepIndex; focus: string }>> = {
  oversize: { step: 0, focus: 'ri-units' },
  'units-suspect': { step: 0, focus: 'ri-units' },
  'up-uncertain': { step: 0, focus: 'ri-up' },
  'no-floor': { step: 0, focus: 'ri-up' },
  'few-wheels': { step: 0, focus: 'ri-wheels' },
  'wheels-off-hull': { step: 0, focus: 'ri-wheels' },
  'mass-low': { step: 1, focus: 'ri-weight' },
  'mass-high': { step: 1, focus: 'ri-weight' },
  'rpm-low': { step: 1, focus: 'ri-motor' },
  'rpm-high': { step: 1, focus: 'ri-motor' },
  'tank-rpm-clamped': { step: 1, focus: 'ri-tank' },
  'front-assumed': { step: 0, focus: 'ri-front' },
};

/**
 * WHAT THE MOTION SEARCH SETS ON THE DRIVE: the motor the model names, the gear reduction it shows and the
 * drivetrain its wheels show (six in two lines: a tank), each only over the default, and none of them on a
 * saved robot being edited, so a player's own pick is never overwritten. `named` when the motor was set.
 */
export function driveFromSearch(drive: DriveSetup, editing: boolean, f: { motor?: MotorChoice; ratio?: number; drivetrain?: DrivetrainType }): { drive: DriveSetup; named: boolean } {
  const def = defaultImportSetup().drive;
  const named = !!f.motor && !editing && motorKey(drive.motor) === motorKey(def.motor);
  const geared = named && !!f.ratio && drive.externalRatio === def.externalRatio;
  const typed = !!f.drivetrain && !editing && drive.drivetrain === def.drivetrain;
  if (!named && !typed) return { drive, named };
  return { drive: { ...drive, ...(named ? { motor: f.motor!, ...(geared ? { externalRatio: f.ratio! } : {}) } : {}), ...(typed ? { drivetrain: f.drivetrain! } : {}) }, named };
}

/** where an engine check's "Fix" goes: its own control (`ImportCheck.focus`: on the Model step, or the
 *  Moving parts step's `ri-moving`), else the one its code always goes to */
export function checkFix(c: Pick<ImportCheck, 'code' | 'focus'>): { step: StepIndex; focus: string } | undefined {
  if (c.focus) return { step: c.focus === 'ri-moving' ? MOVING_STEP : 0, focus: c.focus };
  return FIX[c.code];
}

/**
 * The front was ASSUMED (no cue in the geometry was strong enough) and nobody has turned it since:
 * the Review step says so, because a robot that drives backwards is the one mistake the import
 * cannot see. A saved robot's stored mesh knows its front.
 */
export function frontAssumed(doc: Pick<EditorDoc, 'detected' | 'savedModel' | 'setup'> | null): boolean {
  return !!doc && !doc.savedModel && doc.detected?.front === 'assumed' && doc.setup.yaw === (doc.detected.yaw ?? 0);
}

/**
 * WHAT TO SAY WHEN READING A DROPPED FILE FAILED (`readModel`'s catch). The engine's own sentence when it
 * has one (`ImportError`: it names the file's problem and what to export instead); else, when the
 * failure was the MEASUREMENT of a model that read fine (`measuring`), a sentence of its own, since
 * exporting the file again cannot change that (RI-03); else the generic read failure.
 */
export function readFailureText(err: unknown, measuring: boolean, name: string, full: boolean, reread = false): string {
  if (err instanceof Error && err.name === 'ImportError') return err.message;
  if (reread) return COPY.detailFailed(full);
  return measuring ? COPY.readMeasureFailed(name, full) : `Couldn’t read ${name}. Export it again and retry.`;
}

/**
 * A MODEL WITH NO EXTENT IS NOT A ROBOT (window pass W-2). Its measurement is the engine's own `empty` check
 * (no triangles, or no finite vertex: a stored draft whose positions are NaN or whose parts are gone), and the
 * editor treats it as a measurement that failed (`measureBroke`, `readFailureText`), never as a 0 x 0 x 0 in
 * robot that "fits 18 in". Only when the PLAYER did not empty it: deleting every part, or leaving every part
 * out of the footprint, is their own edit, with Undo and Review's block already there. A tiny model has an
 * extent and is never caught.
 */
export function modelHasNoExtent(m: Pick<ImportMeasurement, 'checks'>, setup: Pick<ImportSetup, 'removed' | 'apart'>): boolean {
  return m.checks.some((c) => c.code === 'empty') && !setup.removed?.length && !setup.apart?.length;
}

/**
 * THE STEP A RE-READ OF THE SAME FILE LANDS ON (window pass W-3). A Detail change reads the file again with the
 * player somewhere else; the new model is the same robot at another level of detail, so they stay where they
 * are. A step is valid for a model with a footprint (the placements and Review read the hull); one without
 * has only the Model step, where units, up axis, wheels and parts are put right.
 */
export function stepAfterReread(prev: StepIndex, m: Pick<ImportMeasurement, 'hull'>): StepIndex {
  return m.hull.length >= 3 ? prev : 0;
}

/** the step each check belongs to, for the step rail's counts */
export function stepOf(item: ReviewItem): StepIndex {
  return item.fix?.step ?? 4;
}

/**
 * HOW FAR the model's box (`ImportMeasurement.reach`, robot-local inches) is past the box a room draws
 * (`ROBOT_MESH_BOX_IN`, the relay validator's and the viewer's own), side by side, only the sides that
 * are past it, biggest first. Held `MESH_REACH_MARGIN_IN` inside the limit: the stored mesh is quantised
 * (0.022 mm) and the room's copy is cut from it, so a part within a tenth of an inch of the edge could
 * come out the other side of it. Empty for a model inside, and for one with no `reach` (no part left out).
 */
export const MESH_REACH_MARGIN_IN = 0.1;
export function meshReachOver(reach: ImportMeasurement['reach']): { side: 'front' | 'back' | 'left' | 'right' | 'up' | 'down'; over: number }[] {
  if (!reach) return [];
  const { min: lo, max: hi } = ROBOT_MESH_BOX_IN;
  const m = MESH_REACH_MARGIN_IN;
  const all = [
    { side: 'front' as const, over: reach.max[0] - (hi[0] - m) },
    { side: 'back' as const, over: lo[0] + m - reach.min[0] },
    { side: 'left' as const, over: reach.max[1] - (hi[1] - m) },
    { side: 'right' as const, over: lo[1] + m - reach.min[1] },
    { side: 'up' as const, over: reach.max[2] - (hi[2] - m) },
    { side: 'down' as const, over: lo[2] + m - reach.min[2] },
  ];
  // a NaN passes no comparison: refuse it as an infinite reach rather than let it through
  return all.map((r) => (Number.isNaN(r.over) ? { ...r, over: Infinity } : r)).filter((r) => r.over > 0).sort((a, b) => b.over - a.over);
}

const REACH_WORDS = { front: 'too far forward', back: 'too far back', left: 'too far left', right: 'too far right', up: 'too high', down: 'below the floor' } as const;

/**
 * Every check, passes included, in step order. `block` disables Save, Test drive and Export.
 * A pass line stands in for a category with nothing to say, so the list says what was checked.
 */
export function reviewItems(
  m: ImportMeasurement | null,
  built: Built | null,
  game: GameId,
  assumedFront = false,
  notes: readonly string[] = [],
  apart: number | null = 0,
): ReviewItem[] {
  if (!m || !built) return [{ id: 'empty', level: 'block', text: COPY.dropTitle, fix: { step: 0, focus: 'ri-choose' } }];
  const items: ReviewItem[] = [];
  if (assumedFront) items.push({ id: 'front-assumed', level: 'info', text: COPY.frontAssumedNote, fix: FIX['front-assumed'] });
  // parts left out of the footprint (`ImportSetup.apart`) are drawn, but nothing else knows them: no
  // collision, and the 18 in check measures the drive base without them
  if (apart !== 0) items.push({ id: 'apart', level: 'warn', text: COPY.apartWarn(apart), fix: { step: 0, focus: 'ri-parts' } });
  // ...and a part that reaches past the box a room can draw (a deployed ramp left out, a tall lift): the
  // relay and the viewer refuse such a model, so every screen would show the outline, the owner's own
  // drive included, and nothing else here says so (RI-01)
  const reachOver = meshReachOver(m.reach);
  if (reachOver.length) {
    const said = reachOver.map((r) => (Number.isFinite(r.over) ? `${r.over.toFixed(1)} in ${REACH_WORDS[r.side]}` : REACH_WORDS[r.side])).join(' and ');
    items.push({ id: 'mesh-reach', level: 'block', text: COPY.meshReach(said, Math.floor(ROBOT_MESH_BOX_IN.max[0] - MESH_REACH_MARGIN_IN), Math.floor(ROBOT_MESH_BOX_IN.max[2] - MESH_REACH_MARGIN_IN)), fix: { step: 0, focus: 'ri-parts' } });
  }
  // the reader's own notes (a large STEP's left-out fasteners, an .obj without its .mtl)
  notes.forEach((text, i) => items.push({ id: `read-note-${i}`, level: 'info', text }));
  const codes = new Set(m.checks.map((c) => c.code));
  for (const c of m.checks) {
    if (c.code === 'mesh-simplified' || c.code === 'hull-simplified' || c.code === 'wheels-picked') continue;
    items.push({ id: c.code, level: c.level, text: c.message, fix: checkFix(c) });
  }
  // TOO SMALL is a block too: `coerceImported` refuses a footprint under 6 in a side (or 24 in²) and the
  // robot would silently play as its parametric fallback. Almost always a units mistake.
  const imp = built.spec.imported;
  const hb = bbox(m.hull);
  const sideMin = m.hull.length >= 3 ? Math.min(hb.maxX - hb.minX, hb.maxY - hb.minY) : 0;
  if (!codes.has('empty') && !codes.has('oversize') && (!imp || sideMin < IMPORT_MIN_SIDE)) {
    items.push({ id: 'tiny', level: 'block', text: COPY.tooSmall(sideMin, IMPORT_MIN_SIDE), fix: { step: 0, focus: 'ri-units' } });
  } else if (!codes.has('oversize') && !codes.has('empty') && !codes.has('size-tolerated')) items.push({ id: 'fits', level: 'ok', text: COPY.passFits });
  // WHEELS AT THE EDGE. The origin (the wheels' mean) is the centre of mass the sim pins, and
  // `coerceImported` wants it `IMPORT_ORIGIN_MARGIN` inside the hull; when it is not, it moves the HULL to
  // put the hull's centroid there. The bake still places the 3D mesh and frames the top picture about the
  // measurement's origin, so the collider and the pinned centre of mass would sit up to 7 in from where the
  // mesh is drawn, and the top picture would crop the robot. Asked of the descriptor the bake gets, the
  // hull the sim is handed: blocked here, fixed by moving the wheels (`m.origin` is their mean).
  let originEdge = false;
  if (imp && !codes.has('oversize') && !codes.has('empty') && m.hull.length >= 3) {
    const hull = buildDescriptor({ id: imp.id, measurement: { ...m, bands: undefined } }).hull;
    originEdge = polyPointDepth(hull, { x: 0, y: 0 }) < IMPORT_ORIGIN_MARGIN;
    if (originEdge) items.push({ id: 'origin-edge', level: 'block', text: COPY.originEdge, fix: { step: 0, focus: 'ri-wheels' } });
  }
  if (!originEdge && !codes.has('no-floor') && !codes.has('few-wheels') && !codes.has('wheels-off-hull')) {
    items.push({ id: 'wheels', level: 'ok', text: COPY.passWheels });
  }
  const dn = driveNumbers(built, game);
  for (const c of dn.checks) items.push({ id: c.code, level: c.level, text: c.message, fix: FIX[c.code] });
  const driveCodes = new Set(dn.checks.map((c) => c.code));
  if (!driveCodes.has('mass-low') && !driveCodes.has('mass-high')) items.push({ id: 'mass-ok', level: 'ok', text: COPY.passWeight });
  if (!driveCodes.has('rpm-low') && !driveCodes.has('rpm-high')) items.push({ id: 'rpm-ok', level: 'ok', text: COPY.passRpm });
  const mech = validateMechFor(built.spec, game);
  mech.forEach((c, i) => items.push({ id: `mech-${i}`, level: c.level, text: c.text, fix: { step: 2, focus: !c.key ? 'ri-placement' : c.key.startsWith('intake:') ? `ri-h-${c.key}:mid` : `ri-h-${c.key}` } }));
  if (!mech.length) items.push({ id: 'mech-ok', level: 'ok', text: COPY.passMech });
  const rank = { block: 0, warn: 1, info: 2, ok: 3 } as const;
  return items.sort((a, b) => stepOf(a) - stepOf(b) || rank[a.level] - rank[b.level]);
}

export const blocks = (items: readonly ReviewItem[]): number => items.filter((i) => i.level === 'block').length;

/** the Review title: all pass, the number to fix, or ready with notes */
export function reviewSummary(items: readonly ReviewItem[]): string {
  const b = blocks(items);
  if (b) return COPY.toFix(b);
  const n = items.filter((i) => i.level === 'warn' || i.level === 'info').length;
  return n ? COPY.notes(n) : COPY.allPass;
}

/** the units hint maths (spec §2 Review): which unit would make the largest side robot-sized */
export function suggestUnit(largestIn: number, current: LengthUnit): LengthUnit | null {
  const asSource = largestIn / ({ mm: 1 / 25.4, cm: 1 / 2.54, m: 1 / 0.0254, in: 1, ft: 12 } as const)[current];
  for (const u of ['mm', 'cm', 'm', 'in'] as const) {
    if (u === current) continue;
    const v = asSource * ({ mm: 1 / 25.4, cm: 1 / 2.54, m: 1 / 0.0254, in: 1 } as const)[u];
    if (v > 6 && v <= 18) return u;
  }
  return null;
}

// ---- wheels: the two layouts, the rectangle's numbers, snapping --------------------------------
//
// A RECTANGLE layout keeps the four wheels on four lines (`WheelLines`: the front and back axles,
// the left and right sides). A wheel moved moves the two lines through it, so its axle partner and
// its side partner follow and the four never stop being an exact rectangle. A FREE layout moves one
// wheel at a time, for a robot whose wheels are not a rectangle. Everything is in the MODEL frame.

/** FL FR BL BR, MODEL frame, 1.5 in inside the footprint's box */
export function rectangleWheels(hull: readonly Vec2[]): Vec2[] {
  const b = bbox(hull);
  const i = 1.5;
  return [
    { x: b.maxX - i, y: b.maxY - i },
    { x: b.maxX - i, y: b.minY + i },
    { x: b.minX + i, y: b.maxY - i },
    { x: b.minX + i, y: b.minY + i },
  ];
}

/**
 * The layout the Model step works in. A picked one stands. Unpicked (`wheelLayout` absent: a new
 * import, or a setup from before layouts), it is a rectangle when the wheels are one: placed wheels
 * exactly, so nothing placed by hand moves, and detected wheels within `WHEEL_SQUARE_TOL_IN`, which
 * the measurement then lines up (`finishMeasure`). Otherwise free, with the wheels as they are.
 */
export function wheelLayoutOf(setup: Pick<ImportSetup, 'wheelLayout' | 'wheels'>, detected: readonly Vec2[] | null): WheelLayout {
  if (setup.wheelLayout === 'rect' || setup.wheelLayout === 'free') return setup.wheelLayout;
  if (setup.wheels) return isRectangle(setup.wheels) ? 'rect' : 'free';
  return !detected || isRectangle(detected, WHEEL_SQUARE_TOL_IN) ? 'rect' : 'free';
}

/** where Home puts the wheels: the detected ones (lined up, in a rectangle), else the guess inside the
 *  drive base (`wheelsGuessed`), else the rectangle default */
export function wheelHomes(m: Pick<ImportMeasurement, 'wheels' | 'hull' | 'wheelsUsed' | 'wheelsGuessed'>, layout: WheelLayout): Vec2[] | null {
  const det = m.wheels.wheels;
  if (det) return layout === 'rect' ? squareWheels(det) : det.map((w) => ({ x: w.x, y: w.y }));
  if (m.wheelsGuessed && m.wheelsUsed) return m.wheelsUsed.map((w) => ({ x: w.x, y: w.y }));
  return m.hull.length >= 3 ? rectangleWheels(m.hull) : null;
}

/** the closest a rectangle's axles (or sides) come to each other, inches: the lines never cross */
export const WHEEL_MIN_SPAN_IN = 1;

/**
 * A line as the rectangle edits start from it: kept when it is on a fine binary grid (anything placed
 * or typed here is, and halving it a few times keeps it there), so a number typed earlier stays
 * exactly what was typed; else on the 1/64 grid (a detected wheel's centre is a decimal no short
 * binary fraction holds).
 */
const tidy = (v: number): number => (Number.isInteger(v * 2 ** 20) ? v : q64(v));

function linesOf(wheels: readonly Vec2[]): WheelLines {
  const l = wheelLines(wheels);
  return { front: tidy(l.front), back: tidy(l.back), left: tidy(l.left), right: tidy(l.right) };
}

/**
 * Move wheel `i` to `p` (quantised to 1/64 in). RECTANGLE: its axle and its side go to `p`, the other
 * two lines stay, and the lines keep `WHEEL_MIN_SPAN_IN` apart. FREE: that wheel alone.
 */
export function moveWheel(wheels: readonly Vec2[], i: number, p: Vec2, layout: WheelLayout): Vec2[] {
  const x = q64(p.x);
  const y = q64(p.y);
  if (layout === 'free') {
    const out = wheels.map((w) => ({ x: w.x, y: w.y }));
    out[i] = { x, y };
    return out;
  }
  const l = linesOf(wheels);
  if (i < 2) l.front = Math.max(x, l.back + WHEEL_MIN_SPAN_IN);
  else l.back = Math.min(x, l.front - WHEEL_MIN_SPAN_IN);
  if (i % 2 === 0) l.left = Math.max(y, l.right + WHEEL_MIN_SPAN_IN);
  else l.right = Math.min(y, l.left - WHEEL_MIN_SPAN_IN);
  return linesToWheels(l);
}

/** the rectangle's four numbers: its size, and where its centre sits from the footprint's centre */
export type RectNumber = 'wheelbase' | 'track' | 'forward' | 'left';

export function rectNumbers(wheels: readonly Vec2[]): Record<RectNumber, number> {
  const l = wheelLines(wheels);
  return { wheelbase: l.front - l.back, track: l.left - l.right, forward: (l.front + l.back) / 2, left: (l.left + l.right) / 2 };
}

/**
 * The rectangle with one of its numbers set to exactly `v`: the wheelbase or the track about the
 * rectangle's centre, the centre with its size kept. Every result is a small binary fraction, so
 * reading the number back gives `v` bit for bit.
 */
export function setRectNumber(wheels: readonly Vec2[], key: RectNumber, v: number): Vec2[] {
  const l = linesOf(wheels);
  if (key === 'wheelbase' || key === 'forward') {
    const c = key === 'forward' ? v : (l.front + l.back) / 2;
    const h = key === 'wheelbase' ? v / 2 : (l.front - l.back) / 2;
    l.front = c + h;
    l.back = c - h;
  } else {
    const c = key === 'left' ? v : (l.left + l.right) / 2;
    const h = key === 'track' ? v / 2 : (l.left - l.right) / 2;
    l.left = c + h;
    l.right = c - h;
  }
  return linesToWheels(l);
}

/**
 * What the layout pick writes. Into a rectangle, wheels placed by hand are lined up on their
 * averaged lines (detected ones are lined up by the measurement); into free, nothing placed moves,
 * and detected wheels show as they were found.
 */
export function layoutPatch(setup: Pick<ImportSetup, 'wheels'>, layout: WheelLayout): Pick<ImportSetup, 'wheelLayout'> & Partial<Pick<ImportSetup, 'wheels'>> {
  if (layout === 'rect' && setup.wheels) return { wheelLayout: 'rect', wheels: linesToWheels(linesOf(setup.wheels)) };
  return { wheelLayout: layout };
}

/** a wheel dragged by the pointer lands on a floor contact this close, inches */
export const WHEEL_SNAP_CONTACT_IN = 0.4;
/** and otherwise on this grid, inches */
export const WHEEL_SNAP_GRID_IN = 1 / 16;

/** where a pointer drag puts a wheel: the nearest floor contact within reach, else the grid */
export function snapWheel(p: Vec2, contacts: readonly Vec2[]): Vec2 {
  let best: Vec2 | null = null;
  let bd = WHEEL_SNAP_CONTACT_IN;
  for (const c of contacts) {
    const d = Math.hypot(c.x - p.x, c.y - p.y);
    if (d <= bd) {
      bd = d;
      best = c;
    }
  }
  if (best) return { x: best.x, y: best.y };
  const g = (v: number): number => Math.round(v / WHEEL_SNAP_GRID_IN) * WHEEL_SNAP_GRID_IN;
  return { x: g(p.x), y: g(p.y) };
}

/** an intake span's lateral range on its edge (y for front/back, x for left/right) */
export function edgeRange(edge: ImportedEdge, hull: readonly Vec2[]): { lo: number; hi: number; at: number } {
  const b = bbox(hull);
  switch (edge) {
    case 'front':
      return { lo: b.minY, hi: b.maxY, at: b.maxX };
    case 'back':
      return { lo: b.minY, hi: b.maxY, at: b.minX };
    case 'left':
      return { lo: b.minX, hi: b.maxX, at: b.maxY };
    case 'right':
      return { lo: b.minX, hi: b.maxX, at: b.minY };
  }
}

/**
 * The moving parts before Find moving parts looks again: the rows the player has edited (not
 * `found`), with what they name by index (`follows`, `rideOn`) moved to where those rows now sit,
 * and a link to a row that goes dropped.
 */
export function keepEditedMotion(groups: readonly MotionGroup[]): MotionGroup[] {
  return keepMotionRows(groups, groups.map((g, i) => (g.found ? -1 : i)).filter((i) => i >= 0));
}

/** the rows at `keep` (ascending), with `follows` and `rideOn` moved to where their rows now sit; a link to a row left out goes */
function keepMotionRows(groups: readonly MotionGroup[], keep: readonly number[]): MotionGroup[] {
  const at = new Map(keep.map((old, k) => [old, k]));
  return keep.map((i) => {
    const g: MotionGroup = { ...groups[i] };
    const f = g.follows ? at.get(g.follows.group) : undefined;
    if (g.follows && f !== undefined) g.follows = { ...g.follows, group: f };
    else delete g.follows;
    const r = g.rideOn !== undefined ? at.get(g.rideOn) : undefined;
    if (r !== undefined) g.rideOn = r;
    else delete g.rideOn;
    // the found links in `foundAs` move too, and one to a row left out is none: a stale index named another row
    if (g.foundAs) {
      const was: Record<string, unknown> = { ...g.foundAs };
      if (typeof was.rideOn === 'number') was.rideOn = at.get(was.rideOn) ?? null;
      const wf = was.follows as { group?: unknown } | null | undefined;
      if (wf && typeof wf.group === 'number') {
        const k = at.get(wf.group);
        was.follows = k === undefined ? null : { ...wf, group: k };
      }
      g.foundAs = was;
    }
    return g;
  });
}

/**
 * THE LAUNCHER'S FOUND ROWS, by index, from `from` on: the first turret or flywheel the search found and every
 * found row after it (`after`: which those are, when their places say it no longer) but a wheel, a ramp, a fold or a slide (the finder lays out the launcher after the wheels and
 * the intake rollers: its turrets, gears and flywheels, then the feed and stage rollers and belts it read from
 * them), and every found row that follows or rides one of those
 */
function launcherRowsAt(groups: readonly MotionGroup[], from = 0, removedAt = Infinity, after?: (i: number) => boolean): Set<number> {
  const set = new Set<number>();
  const found = groups.findIndex((g, i) => i >= from && g.found && (g.role === 'turret' || g.role === 'flywheel'));
  // a removed found turret or flywheel still starts the launcher where it sat: what rode it lost the link to it
  const first = Math.min(found < 0 ? Infinity : found, removedAt >= from ? removedAt : Infinity);
  if (!after && !Number.isFinite(first)) return set;
  groups.forEach((g, i) => {
    if ((after ? after(i) : i >= first) && g.found && g.role !== 'wheel' && g.role !== 'ramp' && g.role !== 'fold' && g.role !== 'slide') set.add(i);
  });
  for (let grew = true; grew; ) {
    grew = false;
    groups.forEach((g, i) => {
      if (i < from || !g.found || set.has(i)) return;
      if ((g.follows && set.has(g.follows.group)) || (g.rideOn !== undefined && set.has(g.rideOn))) {
        set.add(i);
        grew = true;
      }
    });
  }
  return set;
}

/**
 * LAUNCHER SWITCHED BETWEEN TURRET AND DOUBLE TURRET: the launcher's rows are looked for again with the
 * new count of turrets, so the rows agree with the build (2026-12-20). The search's inputs: `twin`, and
 * every row but the launcher's found ones (the player's edits and the rest of the robot stay as they are).
 * Null for any other change, or with no rows yet.
 */
export function launcherSwitch(game: GameId, before: RobotSpec, after: RobotSpec, motion: readonly MotionGroup[] | undefined, removedRows?: readonly RemovedRow[], found?: readonly MotionGroup[]): { twin: boolean; kept: MotionGroup[] } | null {
  if (game !== 'biobuzz' || !motion) return null;
  const k0 = bbLauncherOf(before, BB_HOOD_DEFAULT_DEG).kind;
  const k1 = bbLauncherOf(after, BB_HOOD_DEFAULT_DEG).kind;
  const turretish = (k: string): boolean => k === 'turret' || k === 'twinturret';
  if (k0 === k1 || !turretish(k0) || !turretish(k1)) return null;
  // where the first removed found turret or flywheel would sit among the live rows (`RemovedRow.at` counts both)
  const recs = removedRows ?? [];
  const at = recs
    .filter((r) => r.row.found && (r.row.role === 'turret' || r.row.role === 'flywheel') && r.at !== undefined)
    .map((r) => r.at! - recs.filter((o) => o !== r && o.at !== undefined && o.at < r.at!).length);
  // a row found is the launcher's by its place in the list as found, not by where it sits now (a switch or a Detail
  // change puts the rows in another order); with no such list, by where it sits
  const place = found && motion.map((g) => found.findIndex((f) => f.role === g.role && f.bodies.length === g.bodies.length && f.bodies.every((b) => g.bodies.includes(b))));
  const first = found ? found.findIndex((f) => (f.role === 'turret' || f.role === 'flywheel') && (motion.some((g, i) => g.found && found[place![i]] === f) || recs.some((r) => r.row.found && r.row.role === f.role && r.row.bodies.some((b) => f.bodies.includes(b))))) : -1;
  const gone = place ? launcherRowsAt(motion, 0, 0, (i) => first >= 0 && place[i] >= first) : launcherRowsAt(motion, 0, at.length ? Math.max(0, Math.min(...at)) : Infinity);
  // a turret is read again with the new count, its parts changed or not (one turret's parts are not the other
  // count's); a part the player put in it goes back to the row found with it (`tidyEdits`, after the landing)
  motion.forEach((g, i) => g.role === 'turret' && gone.add(i));
  return { twin: k1 === 'twinturret', kept: keepMotionRows(motion, motion.map((_, i) => i).filter((i) => !gone.has(i))) };
}

/** the rows after a `launcherSwitch` search: the kept rows, then only the launcher's rows of what it found */
export function withLauncherRows(kept: readonly MotionGroup[], found: readonly MotionGroup[]): MotionGroup[] {
  const all = [...kept, ...found];
  const mine = launcherRowsAt(all, kept.length);
  return keepMotionRows(all, all.map((_, i) => i).filter((i) => i < kept.length || mine.has(i)));
}

// ---- deleting parts (`docs/area/robot-import.md`, "Deleting parts") -----------------------------

/**
 * The moving parts without the bodies in `gone`: each row loses them (a joint whose axle part went
 * turns about its own again), a row they leave empty goes, and what named the rows after it by index
 * (`follows`, `rideOn`) moves up with them. A row that was empty already (just added, not yet
 * picked) stays.
 */
export function pruneMotion(groups: readonly MotionGroup[], gone: ReadonlySet<number>): MotionGroup[] {
  const drop = new Set<number>();
  const kept = groups.map((g, i) => {
    if (!g.bodies.some((b) => gone.has(b)) && !(g.axisBody !== undefined && gone.has(g.axisBody)) && !g.axisLine?.some((b) => gone.has(b))) return g;
    const out: MotionGroup = { ...g, bodies: g.bodies.filter((b) => !gone.has(b)) };
    if (out.axisBody !== undefined && gone.has(out.axisBody)) {
      delete out.axisBody;
      delete out.axis;
    }
    // an axle through a deleted part: the found axle again
    if (out.axisLine?.some((b) => gone.has(b))) {
      delete out.axisLine;
      if (out.axis === 'part' && out.axisBody === undefined) delete out.axis;
    }
    if (g.bodies.length && !out.bodies.length) drop.add(i);
    return out;
  });
  if (!drop.size) return kept;
  const at = new Map<number, number>();
  kept.forEach((_, i) => {
    if (!drop.has(i)) at.set(i, at.size);
  });
  return kept
    .filter((_, i) => !drop.has(i))
    .map((g) => {
      const out: MotionGroup = { ...g };
      const f = g.follows ? at.get(g.follows.group) : undefined;
      if (g.follows && f !== undefined) out.follows = { ...g.follows, group: f };
      else delete out.follows;
      const r = g.rideOn !== undefined ? at.get(g.rideOn) : undefined;
      if (r !== undefined) out.rideOn = r;
      else delete out.rideOn;
      return out;
    });
}

/**
 * A FILE'S GROUND PLATE IS DELETED AS IT IS READ (`ImportMeasurement.plate`): the same `removed` the Parts
 * block's Delete writes, so it shows as deleted and Restore brings it back. The plate is outside the box
 * and below the floor, so the frame does not move. Other parts below the floor are only offered.
 */
export function groundPlateOut(setup: ImportSetup, plate: readonly number[]): ImportSetup {
  if (!plate.length) return setup;
  const gone = new Set(plate);
  const out: ImportSetup = { ...setup, removed: [...new Set([...(setup.removed ?? []), ...plate])].sort((a, b) => a - b) };
  if (setup.apart) {
    const left = setup.apart.filter((b) => !gone.has(b));
    if (left.length) out.apart = left;
    else delete out.apart;
  }
  if (setup.keepFloating) {
    const left = setup.keepFloating.filter((b) => !gone.has(b));
    if (left.length) out.keepFloating = left;
    else delete out.keepFloating;
  }
  if (setup.motion) out.motion = pruneMotion(setup.motion, gone);
  return out;
}

/**
 * DOES A READ KEEP THE GROUND PLATE? Only a Detail re-read (`keepHistory`) of a document whose player
 * brought the plate back: kept on an earlier re-read, or the plate the last read deleted is no longer in
 * `removed` (read from the setup, so an undo of Restore undoes this too). A new file starts clean.
 */
export function plateKept(d: Pick<EditorDoc, 'setup' | 'plateOut' | 'plateKept'>, keepHistory: boolean): boolean {
  if (!keepHistory) return false;
  if (d.plateKept) return true;
  const gone = new Set(d.setup.removed ?? []);
  return !!d.plateOut?.length && !d.plateOut.some((b) => gone.has(b));
}

/** the setup's hand choices: `removed` less the plate the read deleted by itself (`EditorDoc.plateOut`) */
export function handChoices(d: Pick<EditorDoc, 'setup' | 'plateOut'>): Pick<ImportSetup, 'motion' | 'removed' | 'apart' | 'removedFound' | 'keepFloating' | 'removedRows' | 'notMoving'> {
  const s = d.setup;
  const auto = new Set(d.plateOut ?? []);
  const removed = auto.size && s.removed ? s.removed.filter((b) => !auto.has(b)) : s.removed;
  return { motion: s.motion, removed: removed?.length ? removed : undefined, apart: s.apart, removedFound: s.removedFound, keepFloating: s.keepFloating, removedRows: s.removedRows, notMoving: s.notMoving };
}

/**
 * The document with `bodies` deleted too: added to `setup.removed` and taken out of the moving parts.
 * `movesFrame` (`removalMovesFrame`): the model's box changed, and the MODEL frame with it, so the
 * wheels placed by hand and the mechanism placements are found again, as after a Units, Up axis or
 * Turn change. A deletion inside the box moves nothing and keeps them.
 */
export function deleteBodies(d: EditorDoc, bodies: readonly number[], movesFrame: boolean): EditorDoc {
  if (!bodies.length) return d;
  const gone = new Set([...(d.setup.removed ?? []), ...bodies]);
  const setup: ImportSetup = { ...d.setup, removed: [...gone].sort((a, b) => a - b) };
  if (d.setup.apart) {
    // a deleted body is no longer there to be left out
    const left = d.setup.apart.filter((b) => !gone.has(b));
    if (left.length) setup.apart = left;
    else delete setup.apart;
  }
  if (d.setup.motion) setup.motion = pruneMotion(d.setup.motion, new Set(bodies));
  // a deleted part is no longer there to be set still, or to come back with a removed row
  const del = new Set(bodies);
  if (d.setup.notMoving) {
    const left = d.setup.notMoving.filter((b) => !del.has(b));
    if (left.length) setup.notMoving = left;
    else delete setup.notMoving;
  }
  if (d.setup.removedRows) {
    const left = d.setup.removedRows.map((r) => ({ ...r, row: { ...r.row, bodies: r.row.bodies.filter((b) => !del.has(b)) } })).filter((r) => r.row.bodies.length);
    if (left.length) setup.removedRows = left;
    else delete setup.removedRows;
  }
  // the list as found loses them too, and the removed rows' links to them (`cleanRecords`: none left empty)
  if (d.setup.foundMotion) setup.foundMotion = { ...d.setup.foundMotion, motion: pruneMotion(d.setup.foundMotion.motion, del) };
  if (setup.removedRows) {
    const keep = (l: number[]): number[] => l.filter((b) => !del.has(b));
    const keptOf = (r: RemovedRow): RemovedRow => ({
      ...r,
      ...(r.follows ? { follows: { ...r.follows, bodies: keep(r.follows.bodies) } } : {}),
      ...(r.rideOn ? { rideOn: keep(r.rideOn) } : {}),
      ...(r.foundFollows ? { foundFollows: { ...r.foundFollows, bodies: keep(r.foundFollows.bodies) } } : {}),
      ...(r.foundRideOn ? { foundRideOn: keep(r.foundRideOn) } : {}),
      ...(r.inbound ? { inbound: r.inbound.map((x) => ({ ...x, bodies: keep(x.bodies) })) } : {}),
      ...(r.under ? { under: r.under.map((u) => ({ ...u, rec: keptOf({ ...u.rec, row: { ...u.rec.row, bodies: keep(u.rec.row.bodies) } }) })) } : {}),
    });
    setup.removedRows = cleanRecords(setup.removedRows.map(keptOf));
  }
  if (setup.motion) {
    const t = tidyEdits({ motion: setup.motion, ...(setup.removedRows ? { removedRows: setup.removedRows } : {}), ...(setup.notMoving ? { notMoving: setup.notMoving } : {}), ...(setup.foundMotion ? { foundMotion: setup.foundMotion } : {}) });
    setup.motion = t.motion;
    for (const k of ['removedRows', 'notMoving'] as const) {
      if (t[k]) (setup as unknown as Record<string, unknown>)[k] = t[k];
      else delete setup[k];
    }
  }
  if (movesFrame) setup.wheels = null;
  return { ...d, setup, ...(movesFrame ? frameMoved(d) : {}) };
}

/**
 * What a move of the model frame (a units, up or front change, or a deletion that changes the
 * model's box) does to the document: the placements go, and with them the ones read from the model
 * (`cadMech`, in the old frame); while the player has not changed the build that read set
 * (`cadKey`), it is read again in the new frame (`cadReread`).
 */
export function frameMoved(d: EditorDoc): Pick<EditorDoc, 'mech' | 'cadMech' | 'turretRing' | 'mechAuto'> & { cadReread?: boolean } {
  const reread = d.cadBuild !== undefined && d.cadKey !== undefined && d.cadKey === cadMechKey(chosenSpec(d));
  return { mech: null, cadMech: undefined, turretRing: undefined, mechAuto: undefined, ...(reread ? { cadReread: true } : {}) };
}

const sameJson = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/**
 * ⚠️ **A DEFAULT NOBODY MOVED IS DEFAULTED AGAIN** (owner, 2026-11-06: the ball "does not even go
 * under the wheel" at the end of an intake roller). The game's defaults are computed on the model as
 * it is measured at the time, and a new import is measured unfolded before its moving parts are
 * found: a mouth defaulted on a hull that tapered to a deployed ramp's tip came out inches short each
 * side, and stayed so once the ramp folded, kept as if the player had placed it. `mech` without every
 * placement still equal to what the editor defaulted in (`auto`, `EditorDoc.mechAuto`), so
 * `defaultMechFor` places those again; a placement the player moved, or one read from the model, no
 * longer matches and stays.
 */
export function withoutDefaults(mech: ImportedMech, auto: ImportedMech | undefined): ImportedMech {
  if (!auto) return mech;
  const out: ImportedMech = { ...mech };
  for (const k of ['shooter', 'shooter2', 'place', 'shooterYawDeg'] as const) {
    if (out[k] !== undefined && sameJson(out[k], auto[k])) delete out[k];
  }
  if (out.intakes) {
    const kept = out.intakes.filter((s) => !sameJson(s, auto.intakes?.find((a) => a.edge === s.edge)));
    if (kept.length) out.intakes = kept;
    else delete out.intakes;
  }
  return out;
}

/** what of `next` the defaults put there: every placement `have` did not hold (by field, a span by edge) */
export function defaultsIn(next: ImportedMech, have: ImportedMech | null): ImportedMech | undefined {
  const out: ImportedMech = {};
  for (const k of ['shooter', 'shooter2', 'place', 'shooterYawDeg'] as const) {
    if (next[k] !== undefined && have?.[k] === undefined) (out as Record<string, unknown>)[k] = next[k];
  }
  const spans = (next.intakes ?? []).filter((s) => !have?.intakes?.some((h) => h.edge === s.edge));
  if (spans.length) out.intakes = spans;
  return Object.keys(out).length ? out : undefined;
}

/** are two `sourceToModel`s the same frame (every entry equal)? An absent one is no frame. */
export function sameFrame(a: readonly number[] | undefined, b: readonly number[]): boolean {
  return !!a && a.length === 16 && a.every((v, i) => v === b[i]);
}

/**
 * ⚠️ **THE PLACEMENTS FOLLOW THE MODEL FRAME** (owner, 2026-11-06: "The turret is not turning around
 * the correct point"). The model frame is centred on the model's box, so folding a part the file
 * shows deployed (a ramp lying out front, `planFolds`) moves it, while every part that does not fold
 * stays where the file has it. A new import's build is read BEFORE its moving parts are found, so its
 * placements were written in the unfolded frame and stayed there: a turret read on its ring ended up
 * inches off it, and the game turned the turret, aimed and launched about that wrong point.
 *
 * `mechAt` is the `sourceToModel` the placements are written in. A measurement with the same linear
 * part (the same units, up axis and front) moves them by the difference in its shift, the move every
 * part that does not fold made. A frame turned or scaled clears them (`frameMoved`), so there this
 * only records the new frame. The same document returned when nothing moved.
 */
export function followFrame(d: EditorDoc, sourceToModel: readonly number[]): EditorDoc {
  const at = d.mechAt;
  if (sameFrame(at, sourceToModel)) return d;
  const stamp = [...sourceToModel];
  // the same linear part: every entry but the shift (12, 13, 14)
  const sameLinear = !!at && at.length === 16 && at.every((v, i) => i === 12 || i === 13 || i === 14 || v === sourceToModel[i]);
  // the exit point Clear edits puts back is written in the frame the placements are (`FoundMotion.exit`)
  const fm = d.setup.foundMotion;
  if (!sameLinear) return fm?.exit ? { ...d, mechAt: stamp, setup: { ...d.setup, foundMotion: withoutExit(fm) } } : { ...d, mechAt: stamp };
  const dx = sourceToModel[12] - at[12];
  const dy = sourceToModel[13] - at[13];
  const dz = sourceToModel[14] - at[14];
  const out: EditorDoc = { ...d, mechAt: stamp };
  if (d.mech) out.mech = shiftMech(d.mech, dx, dy, dz);
  if (d.cadMech) out.cadMech = shiftMech(d.cadMech, dx, dy, dz);
  if (d.mechAuto) out.mechAuto = shiftMech(d.mechAuto, dx, dy, dz);
  if (d.turretRing) out.turretRing = { x: d.turretRing.x + dx, y: d.turretRing.y + dy };
  if (d.setup.wheels) out.setup = { ...d.setup, wheels: d.setup.wheels.map((w) => ({ x: w.x + dx, y: w.y + dy })) };
  if (fm?.exit) out.setup = { ...(out.setup ?? d.setup), foundMotion: { ...fm, exit: exitShifted(fm.exit, dx, dy, dz) } };
  return out;
}

/** a list as found without the exit point it remembers */
function withoutExit(fm: FoundMotion): FoundMotion {
  const { exit: _exit, ...rest } = fm;
  void _exit;
  return rest;
}

/** a MODEL-frame placement set moved by (dx, dy, dz): the points, and each span along its own edge */
export function shiftMech(mech: ImportedMech, dx: number, dy: number, dz: number): ImportedMech {
  const p3 = (p: { x: number; y: number; z: number }) => ({ x: p.x + dx, y: p.y + dy, z: p.z + dz });
  const out: ImportedMech = { ...mech };
  if (mech.shooter) out.shooter = p3(mech.shooter);
  if (mech.shooter2) out.shooter2 = p3(mech.shooter2);
  if (mech.place) out.place = p3(mech.place);
  if (mech.intakes) {
    out.intakes = mech.intakes.map((m) => {
      const s = m.edge === 'front' || m.edge === 'back' ? dy : dx;
      return { ...m, from: m.from + s, to: m.to + s };
    });
  }
  return out;
}

/**
 * THE GAME TURNS AN IMPORT'S TURRET ABOUT ITS LAUNCHER PLACEMENT (`turretLocal`), and the 3D mesh
 * turns it about the ring the model measured (`MotionPart.pivot`, `ringIn`). Those have to be one
 * point, or the drawn turret swings about one place while the game aims and launches from another.
 * So the launcher goes onto the measured axis whenever that axis is new to the document (a turret
 * found, its parts changed, a saved robot opened): `ring` is the one turret part's axis (MODEL frame),
 * and a later drag of the launcher is kept until the axis moves again. Its height is left alone.
 */
export function turretOnRing(d: EditorDoc, ring: Vec2 | null): EditorDoc {
  if (!ring || !d.mech?.shooter) return d;
  const last = d.turretRing;
  // a thousandth: the same ring measured again in a moved frame differs in its float32 rounding
  if (last && Math.abs(last.x - ring.x) < 1e-3 && Math.abs(last.y - ring.y) < 1e-3) return d;
  return { ...d, turretRing: { x: ring.x, y: ring.y }, mech: { ...d.mech, shooter: { ...d.mech.shooter, x: ring.x, y: ring.y } } };
}

/** the measured axis of the model's one upright turret part (MODEL frame), or null: none, or two */
export function measuredTurretRing(m: Pick<ImportMeasurement, 'motion'> | null): Vec2 | null {
  const turrets = (m?.motion ?? []).filter((p) => p.role === 'turret');
  if (turrets.length !== 1) return null;
  const t = turrets[0];
  if (Math.abs(t.axis[2]) < 0.999) return null;
  return { x: t.pivot[0], y: t.pivot[1] };
}

/** the document with every deleted body back (the moving parts keep what they have) */
export function restoreBodies(d: EditorDoc, movesFrame: boolean): EditorDoc {
  if (!d.setup.removed) return d;
  const setup: ImportSetup = { ...d.setup };
  delete setup.removed;
  if (movesFrame) setup.wheels = null;
  return { ...d, setup, ...(movesFrame ? frameMoved(d) : {}) };
}

/**
 * The document with `bodies` LEFT OUT OF THE FOOTPRINT too (`ImportSetup.apart`): still drawn and
 * stored, but the size, footprint, wheels, front and bands are measured without them, so the drive
 * base is found again as if the file never had them (a ramp the file shows deployed). `movesFrame` is
 * `removalMovesFrame` over the drive base alone: the model frame is centred on its box, so when that
 * moves, wheels placed by hand and the mechanism placements are found again, as after a deletion.
 */
export function leaveOutBodies(d: EditorDoc, bodies: readonly number[], movesFrame: boolean): EditorDoc {
  const gone = new Set(d.setup.removed ?? []);
  const apart = [...new Set([...(d.setup.apart ?? []), ...bodies])].filter((b) => !gone.has(b)).sort((a, b) => a - b);
  if (!apart.length || apart.length === (d.setup.apart?.length ?? 0)) return d;
  const setup: ImportSetup = { ...d.setup, apart };
  if (movesFrame) setup.wheels = null;
  return { ...d, setup, ...(movesFrame ? frameMoved(d) : {}) };
}

/** the document with every body back in the footprint (the deleted ones stay deleted) */
export function includeAllBodies(d: EditorDoc, movesFrame: boolean): EditorDoc {
  if (!d.setup.apart) return d;
  const setup: ImportSetup = { ...d.setup };
  delete setup.apart;
  if (movesFrame) setup.wheels = null;
  return { ...d, setup, ...(movesFrame ? frameMoved(d) : {}) };
}

/** the document with `bodies` in the colour `hex`, or with null in their file's; the same one when nothing changes */
export function colorBodies(d: EditorDoc, bodies: readonly number[], hex: string | null): EditorDoc {
  const colors = setColor(d.setup.colors, bodies, hex);
  return colors === d.setup.colors ? d : withColorList(d, colors);
}

/** the document with every part in its file's colour */
export const resetColors = (d: EditorDoc): EditorDoc => (d.setup.colors ? withColorList(d, undefined) : d);

function withColorList(d: EditorDoc, colors: PartColor[] | undefined): EditorDoc {
  const setup: ImportSetup = { ...d.setup };
  if (colors) setup.colors = colors;
  else delete setup.colors;
  return { ...d, setup };
}

/** the floating groups the editor offers to delete: the ones the player has not chosen to keep */
export function floatingOffer(m: Pick<ImportMeasurement, 'floating'> | null, setup: Pick<ImportSetup, 'keepFloating'>): FloatingGroup[] {
  if (!m?.floating?.length) return [];
  const keep = new Set(setup.keepFloating ?? []);
  return m.floating.filter((g) => !g.bodies.every((b) => keep.has(b)));
}

/** how `ImportEditor.readModel` is asked to read */
export interface ReadOpts {
  /** set over the fresh setup: a re-read's whole setup, a saved robot's, or a staged file's detail */
  setup?: Partial<ImportSetup>;
  /** a saved robot's stored mesh (re-opened, or a share file set up for this game) */
  savedModel?: boolean;
  /** the same file read again (a Detail change) */
  keepHistory?: boolean;
}

/**
 * The setup a read starts from. A new file is a new robot: how it stands, its wheels, its layout,
 * what moves and which bodies are deleted or left out are found again (the bodies are numbered per
 * file), unless `opts.setup` says otherwise. A saved robot's stored mesh has no deleted bodies. No
 * field that names a body of the last model survives (`REREAD_KEEPS`), named below or not.
 */
export function readSetup(base: ImportSetup, opts: ReadOpts): ImportSetup {
  const setup: ImportSetup = {
    ...setupForReread(base, base.triBudget),
    units: 'auto',
    up: 'auto',
    yaw: 0,
    wheels: null,
    wheelLayout: undefined,
    motion: undefined,
    removed: undefined,
    apart: undefined,
    keepFloating: undefined,
    ...opts.setup,
  };
  return opts.savedModel ? savedSetup(setup) : setup;
}

/**
 * Does the read keep what was read from the last model: the build (`cadBuild`) and the placements
 * written in its frame (`BUILD_KEYS`)? Only the same file read again at another detail. Any other read
 * is another robot (a new file, a share file set up for this game) or starts from a fresh document (a
 * saved robot opened, which puts its own placements back afterwards).
 */
export const readKeepsBuild = (opts: ReadOpts): boolean => !!opts.keepHistory;

/** what a read made of the last model, in its MODEL frame: carried only by a Detail re-read (`readKeepsBuild`) */
export const BUILD_KEYS = ['cadBuild', 'cadMech', 'cadKey', 'cadReread', 'mechAuto', 'turretRing', 'mechAt'] as const satisfies readonly (keyof EditorDoc)[];

/** the document a read starts from: the last model's build and placements gone unless the read keeps them */
export function docForRead(base: EditorDoc, opts: ReadOpts): EditorDoc {
  if (readKeepsBuild(opts)) return base;
  const out: EditorDoc = { ...base };
  for (const k of BUILD_KEYS) delete out[k];
  return out;
}

/**
 * ⚠️ **WHAT OF THE SETUP OUTLIVES THE MODEL IT WAS MADE ON**, field by field. `'drop'` is every field
 * that names BODIES (`MeshPart.body` ids) of the model as read, and what describes them: a big STEP is
 * read in pieces and Light leaves its small parts out, so an id names another solid at the other
 * detail; most do not survive the change. Measured 2026-11-27 on real team CAD: moving parts kept across
 * Light → Full named other solids, a deployed ramp was not folded, and Review blocked the robot as over
 * 18 in, which it is not once folded. `'keep'` is the player's choices, valid on any read of the same
 * file: units, up axis and turn, the placed wheels (MODEL frame, carried by `followFrame`), the
 * drivetrain, tuning. A `Record` over every key, so a new `ImportSetup` field does not compile until it
 * is classified here. Read by `setupForReread` (where a read starts), `readSetup` (any read) and
 * `restoreDoc` (an undo or redo across reads, `EditorDoc.readId`). ⚠️ A DETAIL CHANGE CARRIES the `'drop'`
 * fields BY POSITION onto the new read (`carryDetail`, `detailCarry.ts`, Phase 4) once the new model lands; any
 * other read (a new file, a saved robot) starts without them.
 */
export const REREAD_KEEPS: Readonly<Record<keyof ImportSetup, 'keep' | 'drop'>> = {
  v: 'keep',
  units: 'keep',
  up: 'keep',
  yaw: 'keep',
  hullMaxVerts: 'keep',
  wheels: 'keep',
  wheelLayout: 'keep',
  bands: 'keep',
  triBudget: 'keep',
  drive: 'keep',
  tune: 'keep',
  motion: 'drop',
  // the finders' version of the rows above: it goes with them, and a fresh search writes it again
  motionFinder: 'drop',
  // the hood names bodies too, and is found with the rows
  hood: 'drop',
  removed: 'drop',
  apart: 'drop',
  // which bodies are one CAD solid: written again by every read (`PreparedModel.solids`)
  solids: 'drop',
  keepFloating: 'drop',
  // the parts' colours name bodies (a Detail change carries them)
  colors: 'drop',
  // a count of the found rows above the player removed: it goes with them
  removedFound: 'drop',
  // the found rows the player removed, and the parts they set still: bodies of this read (a Detail change carries them)
  removedRows: 'drop',
  notMoving: 'drop',
  // the list as found: bodies of this read, found again by the next search
  foundMotion: 'drop',
  // what a Detail change keeps (device only, `detailCarry.ts`): bodies of other reads, carried with the rest
  stillWas: 'drop',
  listWas: 'drop',
  parkedRows: 'drop',
  parkedHood: 'drop',
  hoodOut: 'drop',
  detailHome: 'drop',
};

/** the setup fields that name bodies of the model as read (`REREAD_KEEPS`) */
export const BODY_KEYED: readonly (keyof ImportSetup)[] = (Object.keys(REREAD_KEEPS) as (keyof ImportSetup)[]).filter((k) => REREAD_KEEPS[k] === 'drop');

/**
 * The setup a re-read of the same file at `triBudget` starts from: every field `REREAD_KEEPS` keeps, none
 * that names a body. The moving parts are then found again the way a first read finds them (the editor's
 * search runs on a setup that has none), and the floating parts are offered again.
 */
export function setupForReread(s: ImportSetup, triBudget: number): ImportSetup {
  const out: ImportSetup = { ...s, triBudget };
  for (const k of BODY_KEYED) delete (out as Partial<ImportSetup>)[k];
  return out;
}

/**
 * WHAT THE EDITOR READS BY ITSELF HAS LANDED: a new file's build, then its moving parts (each an effect a
 * render after the last), and after a Detail change or a file read in an edit, the moving parts again. A
 * saved robot opened as it was has nothing to wait for.
 */
export function autoDone(doc: Pick<EditorDoc, 'savedModel' | 'editId' | 'cadBuild' | 'setup' | 'carry'> | null): boolean {
  return !!doc && (doc.savedModel || (doc.setup.motion !== undefined && !doc.carry && (!!doc.editId || doc.cadBuild !== undefined)));
}

/**
 * ⚠️ **ONE GATE FOR EVERY WAY A ROBOT LEAVES THE EDITOR** (Save in the header and on Review, Export, Test
 * drive): not while a file is read (it replaces the model), the model is baked or measured, Review
 * blocks, or what the editor reads by itself is still coming (`autoDone`: after a Detail change the rows
 * are absent for a second or more, and a robot saved then has no moving parts), or a search of any kind
 * runs or is due (`searching`: a build choice's own, `listBehind`; one that failed is over). `why` is the title the
 * buttons carry, null when nothing needs saying.
 */
export function leaveGate(s: { reading: boolean; busy: boolean; measuring: boolean; blocked: boolean; autoDone: boolean; searching: boolean }): { ok: boolean; why: string | null; review: boolean } {
  const ok = !s.reading && !s.busy && !s.measuring && !s.blocked && s.autoDone && !s.searching;
  // a block is said only once the moving parts are in and measured: a part the file shows deployed blocks
  // until its fold is found, and a block read off the last measurement may be gone in the next
  const why = s.reading ? COPY.waitRead : !s.autoDone || s.searching ? COPY.waitMoving : s.blocked && !s.measuring ? COPY.fixFirst : null;
  // only Review's checks stand in the way: Save on another step goes to Review, where they are listed, rather than
  // doing nothing with its reason in a tooltip (a disabled Save on Moving parts said "the checks above", 2026-12-20)
  const review = !ok && !s.reading && !s.busy && !s.measuring && s.autoDone && !s.searching && s.blocked;
  return { ok, why, review };
}

/** the setup a saved robot keeps: no deleted bodies, since its stored mesh is made without them (and
 *  a body id names a body of the file as read, not of the stored mesh read back), no colours (it is made
 *  in them), and none of the editor's own bookkeeping (`removedFound`) */
export function savedSetup(s: ImportSetup): ImportSetup {
  if (!('removed' in s) && !('removedFound' in s) && !('colors' in s)) return s;
  const out = { ...s };
  delete out.removed;
  delete out.removedFound;
  delete out.colors;
  return out;
}

/** the found rows a moving-part edit removes (`ImportSetup.removedFound`): a row taken out of `prev` that
 *  the editor had found. Only a removal counts; an edit of a found row makes it the player's (`found` goes) */
export function foundRowsRemoved(prev: readonly MotionGroup[], next: readonly MotionGroup[]): number {
  if (next.length >= prev.length) return 0;
  return Math.max(0, prev.filter((g) => g.found).length - next.filter((g) => g.found).length);
}

/** each moving part's name: its kind (a wheel's corner), numbered when two share one */
export function motionNames(groups: readonly MotionGroup[]): string[] {
  // the player's own name, when it is not blank (`MotionGroup.name`); the rest generated, numbered among themselves
  const own = (g: MotionGroup): string | null => (g.name && g.name.trim() ? g.name : null);
  const base = groups.map((g) => (own(g) === null ? COPY.motionRole(g.role, g.corner) : null));
  const seen = new Map<string, number>();
  return base.map((n, i) => {
    if (n === null) return own(groups[i])!;
    if (base.filter((m) => m === n).length < 2) return n;
    const k = (seen.get(n) ?? 0) + 1;
    seen.set(n, k);
    return `${n} ${k}`;
  });
}

/**
 * THE FRONT FROM THE BUILD the model shows (`readBuild`), for a front the geometry left ASSUMED: the
 * quarter turns that bring the intake to the front (0 when it is there), or null when the intake is
 * not clear. Clear: a ramp the file shows deployed at that edge, or more roller groups there than at
 * any other edge. A quarter turn only when no wheel's axle says the robot rolls the other way
 * (`axles`, `wheelAxleVotes`: a wheel about y rolls along x). The geometry's own intake cue reads
 * geometry under 3 in past the outermost wheel, so a CAD without drive wheels, or with its intake
 * rollers higher up, left a ramp intake "Assumed" (2026-11-06).
 */
export function frontFromBuild(cad: Pick<CadBuild, 'intake' | 'edges'>, axles: { x: number; y: number }): QuarterTurns | null {
  const intake = cad.intake;
  if (!intake) return null;
  const best = cad.edges?.[intake.edge] ?? 0;
  const clear = !!intake.ramp || (!!cad.edges && (Object.keys(cad.edges) as (keyof typeof cad.edges)[]).every((e) => e === intake.edge || cad.edges![e] < best));
  if (!clear || best < 1) return null;
  const turn = ({ front: 0, right: 1, back: 2, left: 3 } as const)[intake.edge];
  if ((turn === 1 || turn === 3) && axles.y > 0) return null;
  return turn;
}

/**
 * A NEW IMPORT'S MECHANISMS FROM ITS MODEL (2026-10-04, owner on goBILDA's BIOBUZZ mecanum bot: "side
 * rollers are not selected by default, single static shooter is not selected by default, offset
 * boxtube is selected even though I dont have it"). An import starts from the player's current robot,
 * whose launcher, intake and Box Tube were nothing to do with the file. What `readBuild` saw sets them:
 * - BIOBUZZ: upright rollers at an edge are SIDE ROLLERS there, rollers along it a SWEEPER; a flywheel
 *   on a turret ring a single TURRET, else a FIXED shooter; no Box Tube (the model cannot say there is
 *   one, and the starter bots have none). What the model did not show stays as it was.
 * - DECODE: no roller at any edge is no intake (loaded by hand), and a flywheel on a ring a turret,
 *   else a fixed launcher.
 * Chain Reaction is left alone. Returns the spec and what was set, in words, or null for no change.
 */
export function buildFromCad(game: GameId, spec: RobotSpec, cad: CadBuild): { spec: RobotSpec; set: string[]; mech?: ImportedMech } | null {
  const set: string[] = [];
  const shot = cad.launcher?.shot;
  const mech = cadLauncherMech(game, cad);
  if (game === 'biobuzz') {
    const launcher = bbLauncherOf(spec, BB_HOOD_DEFAULT_DEG);
    let kind: BbScoreMode = launcher.kind;
    let mount: BbMountPos = launcher.mount;
    let hoodDeg = launcher.hoodDeg;
    let mount2: BbMountPos | undefined;
    if (cad.launcher) {
      kind = cad.launcher.turret ? 'turret' : 'fixed';
      // two turrets: a double turret, the first read the POLLEN one at the cell it stands toward from the
      // other, the second at that cell's partner (`BB_TWIN_PARTNER`); the handles sit on the rings
      const two = cad.launcher.second;
      if (kind === 'turret' && two && cad.launcher.axis) {
        kind = 'twinturret';
        mount = twinCell(cad.launcher.axis[0] - two.axis[0], cad.launcher.axis[1] - two.axis[1]);
        mount2 = BB_TWIN_PARTNER[mount];
      }
      if (kind === 'fixed' && !isEdgePos(mount)) mount = BB_DEFAULT_SHOOTER_MOUNT;
      if (kind === 'turret' && launcher.kind !== 'turret') mount = 'center';
      // a fixed launcher faces the edge its hood throws toward, at the hood's angle
      if (kind === 'fixed' && shot) {
        mount = edgeOf(shot.dir);
        hoodDeg = Math.min(BB_FIXED_HOOD_MAX_DEG, Math.max(BB_FIXED_HOOD_MIN_DEG, Math.round(shot.elevDeg)));
      }
    }
    const liftMount = cad.lift && cad.box ? cellOf(cad.lift.base, cad.box) : null;
    // ⚠️ A BOX TUBE MEANS THE INTAKE TAKES NECTAR (owner, 2026-11-07, Offset's robot, whose chute on its
    // Box Tube is NECTAR-sized). A FLOWER is owned by the NECTAR on top of it, so a lift with no NECTAR
    // to place only adds POLLEN to whoever owns the FLOWER, and the importer has no feed choice of its
    // own: read as `pollen` (a single turret's default), the robot could never place one.
    const feed: BbIntakeFeed | undefined = liftMount ? 'mixed' : undefined;
    let intake: BbIntakeKind = bbIntakeKindOf(spec);
    let intakeMount = (spec.intakeMount ?? 'front') as BbIntakeMount;
    let spans: NonNullable<ImportedMech['intakes']> = [];
    if (cad.intake) {
      const e = cad.intake.edge;
      intake = cad.intake.upright ? 'siderollers' : cad.intake.ramp ? 'ramp' : 'sweeper';
      // rollers at both ends take in at both (owner, 2026-11-06: "There are also two intakes: front and
      // back, but the back intake isnt even intaking anything")
      intakeMount = cad.intake.both ? (e === 'front' || e === 'back' ? 'frontback' : 'side') : e === 'front' ? 'front' : e === 'back' ? 'back' : 'side';
      const rampEdge = intake === 'ramp' ? (cad.intake.rampEdge ?? e) : undefined;
      // each mouth spans the rollers the model shows there, read before anything folds (owner,
      // 2026-11-06: the ball "does not even go under the wheel" at the end of a roller); the ramp is on
      // the edge the file shows it deployed at, and only there
      spans = bbIntakeEdges(intakeMount).flatMap((edge) => {
        const s = cad.spans?.[edge];
        return s ? [{ edge, from: q64(s[0]), to: q64(s[1]), ...(rampEdge === edge ? { ramp: true } : {}) }] : [];
      });
      set.push(COPY.cadIntake(intake, intakeMount, cad.intake.both ? rampEdge : undefined, feed === 'mixed'));
    }
    if (cad.launcher) set.push(kind === 'twinturret' ? COPY.cadTwinTurret : kind === 'turret' ? COPY.cadTurret : shot ? COPY.cadFixedAt(mount, hoodDeg) : COPY.cadFixed);
    // a Box Tube where the model shows box tubes, on the cell they stand in; else none
    set.push(liftMount ? COPY.cadLift(cad.lift!.count, liftMount) : COPY.cadNoLift);
    const next = coerceSpec(
      {
        ...spec,
        scoreMode: bbScoreModeMirror(kind),
        shooterMount: mount,
        intakeMount,
        intakeSide: intakeMount === 'side',
        bbMech: { launcher: { kind, mount, ...(mount2 ? { mount2 } : {}), hoodDeg }, lift: liftMount ? { kind: 'vslide', mount: liftMount } : null, intake: { kind: intake, ...(feed ? { feed } : {}) } },
      },
      undefined,
      'biobuzz',
    );
    let placed: ImportedMech | undefined =
      liftMount && cad.lift ? { ...(mech ?? {}), place: { x: q64(cad.lift.base[0]), y: q64(cad.lift.base[1]), z: q64(cad.lift.base[2]) } } : mech;
    if (spans.length) placed = { ...(placed ?? {}), intakes: spans };
    return { spec: { ...next, name: spec.name }, set, ...(placed ? { mech: placed } : {}) };
  }
  if (game === 'decode') {
    const patch: Partial<RobotSpec> = {};
    if (!cad.intake) {
      patch.intake = 'none';
      set.push(COPY.cadHandLoaded);
    } else if (spec.intake === 'none') patch.intake = 'sloped';
    if (cad.launcher) {
      patch.launcher = cad.launcher.turret ? 'turret' : 'fixed';
      set.push(cad.launcher.turret ? COPY.cadTurret : shot ? COPY.cadFixedFacing(edgeOf(shot.dir)) : COPY.cadFixed);
    }
    if (!set.length) return null;
    return { spec: { ...coerceSpec({ ...spec, ...patch }, undefined, 'decode'), name: spec.name }, set, ...(mech ? { mech } : {}) };
  }
  return null;
}

/**
 * ⚠️ **A BUILD READ PLACES THE LAUNCHER ANEW, SO THE RING IT WAS PUT ON IS FORGOTTEN** (2026-12-03). What a
 * read of the model's build (`buildFromCad`) writes into the document: its spec and placements, in `frame`,
 * with `turretRing` and `mechAuto` cleared. A frame moved by deleting parts (`frameMoved`) clears the
 * placements, and the defaults fill them in, a single turret's launcher put on its ring (`turretOnRing`,
 * which records the ring), BEFORE the build is read again in the new frame (`cadReread`). That read put the
 * launcher back on the plate's box centre and left the ring recorded, so `turretOnRing` took the ring as
 * applied and every in-app save left the launcher on the box centre, off the turret's bearing (a headless
 * run that deleted the parts before reading the build never saw it).
 */
export function buildReadPlacements(r: { spec: RobotSpec; set: string[]; mech?: ImportedMech }, frame: readonly number[]): Pick<EditorDoc, 'cadBuild' | 'spec' | 'mech' | 'cadMech' | 'cadKey' | 'mechAt' | 'turretRing' | 'mechAuto'> {
  return { cadBuild: r.set, spec: r.spec, mech: r.mech ?? null, cadMech: r.mech, cadKey: cadMechKey(r.spec), mechAt: [...frame], turretRing: undefined, mechAuto: undefined };
}

/** the model's build read again in a turned frame (`cadReread`): over the build as chosen outside the Moving parts step
 *  (`chosenSpec`), a ramp intake made on that step kept on top of it */
export function buildReread(game: GameId, d: EditorDoc, cad: CadBuild | null, frame: readonly number[]): EditorDoc {
  const own = chosenSpec(d);
  const r = cad ? buildFromCad(game, own, cad) : null;
  if (!r) return { ...d, cadReread: undefined };
  const intake = r.spec.bbMech?.intake;
  const fm = d.setup.foundMotion;
  const ramp = own === d.spec ? null : rampIntakePatch(game, r.spec);
  return { ...d, cadReread: undefined, ...buildReadPlacements(r, frame), ...(ramp ? { spec: { ...r.spec, ...ramp } } : {}), setup: fm && intake ? { ...d.setup, foundMotion: { ...fm, intake } } : d.setup };
}

/** the mechanism fields `buildFromCad` sets, as a key: equal while the player has not changed them */
export function cadMechKey(spec: RobotSpec): string {
  return JSON.stringify([spec.bbMech, spec.intakeMount, spec.intakeSide, spec.shooterMount, spec.scoreMode, spec.launcher, spec.intake]);
}

/** the element a launcher throws, inches across, for reading its hood (`readShot`); 0: none */
export function launchElementD(game: GameId): number {
  return game === 'biobuzz' ? 2 * BB_POLLEN_R : game === 'decode' ? 2 * BALL_RADIUS : 0;
}

/**
 * the perimeter cell of BIOBUZZ's nine-cell map a point stands in, by thirds of the footprint `box`
 * (MODEL frame: x0, y0, x1, y1); the middle cell goes to the edge it is nearest
 */
function cellOf(p: readonly number[], box: readonly number[]): BbMountPos {
  const fx = (p[0] - box[0]) / Math.max(1e-6, box[2] - box[0]);
  const fy = (p[1] - box[1]) / Math.max(1e-6, box[3] - box[1]);
  const row = fx > 2 / 3 ? 'front' : fx < 1 / 3 ? 'back' : '';
  const col = fy > 2 / 3 ? 'left' : fy < 1 / 3 ? 'right' : '';
  if (row && col) return `${row}${col}` as BbMountPos;
  if (row || col) return (row || col) as BbMountPos;
  return Math.abs(fx - 0.5) >= Math.abs(fy - 0.5) ? (fx >= 0.5 ? 'front' : 'back') : fy >= 0.5 ? 'left' : 'right';
}

/** the bounding-box edge a horizontal direction points at, MODEL frame (+x front, +y left) */
function edgeOf(d: readonly number[]): ImportedEdge {
  return Math.abs(d[0]) >= Math.abs(d[1]) ? (d[0] >= 0 ? 'front' : 'back') : d[1] >= 0 ? 'left' : 'right';
}

/**
 * WHERE THE MODEL'S LAUNCHER IS, as placements (MODEL frame): a turret's axis, at the height its hood
 * releases from, else the release point its hood gives (`readShot`) facing the way it throws. The
 * release height is held inside what the game accepts there. Undefined when the model shows neither.
 */
/** the edge or corner cell a direction (x front, y left) points at, by 45° sectors */
function twinCell(dx: number, dy: number): BbMountPos {
  const cells: BbMountPos[] = ['front', 'frontleft', 'left', 'backleft', 'back', 'backright', 'right', 'frontright'];
  const k = Math.round(Math.atan2(dy, dx) / (Math.PI / 4));
  return cells[((k % 8) + 8) % 8];
}

export function cadLauncherMech(game: GameId, cad: CadBuild): ImportedMech | undefined {
  const l = cad.launcher;
  if (!l || (game !== 'biobuzz' && game !== 'decode')) return undefined;
  const shot = l.shot;
  const zr = game === 'decode' ? { min: DECODE_IMPORT_LAUNCH_MIN, max: 18 } : l.turret ? BB_IMPORT_TURRET_Z : BB_IMPORT_DUMP_Z;
  const zOf = (z: number): number => q64(Math.min(zr.max, Math.max(zr.min, z)));
  if (l.turret && l.axis) {
    const two = game === 'biobuzz' ? l.second : undefined;
    return {
      shooter: { x: q64(l.axis[0]), y: q64(l.axis[1]), z: zOf(shot ? shot.release[2] : l.at[2]) },
      ...(two ? { shooter2: { x: q64(two.axis[0]), y: q64(two.axis[1]), z: zOf(two.shot.release[2]) } } : {}),
    };
  }
  if (l.turret || !shot) return undefined;
  let yaw = Math.round((Math.atan2(shot.dir[1], shot.dir[0]) * 180) / Math.PI);
  if (yaw <= -180) yaw += 360;
  return { shooter: { x: q64(shot.release[0]), y: q64(shot.release[1]), z: zOf(shot.release[2]) }, shooterYawDeg: yaw };
}

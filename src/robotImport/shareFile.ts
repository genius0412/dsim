/**
 * ROBOT IMPORT — THE SHARE FILE (plan §3.3). One `.glb` that any glTF viewer opens and that
 * carries the DSIM setup in `asset.extras.dsim`, so importing it restores the robot with no
 * wizard. No three.js: the GLB container is edited at the byte level.
 *
 * GLB 2.0 layout (glTF 2.0 spec, "Binary glTF Layout"): a 12-byte header (magic `glTF`,
 * version 2, total length), then chunks of [u32 length, u32 type, data]. The JSON chunk comes
 * first and is padded with SPACES to a 4-byte boundary; the BIN chunk is padded with ZEROS. All
 * integers little-endian. Editing the JSON therefore means re-padding it and rewriting the two
 * lengths; every chunk after it is copied byte for byte, which keeps their alignment.
 */
import type { GameId, RobotSpec } from '../types';
import { ULTRAPLANETARY_MAX_STAGES } from './drive';
import { defaultImportSetup, MAX_HULL_VERTS } from './geometry';
import { shareModelRefusal } from './shareModelCheck';
import { anonymiseGltfJson } from './glbNames';
import { cleanRowNames, withoutControls } from './rowNames';
export { cleanRowName, cleanRowNames, withoutControls } from './rowNames';
import { FOUND_AS_MORE, LENGTH_UNITS, MAX_MESH_BYTES, MOTION_DRIVES, MOTION_ROLES, REMOVED_ROWS_MAX, ROW_NAME_MAX, UP_AXES, rowsAsRead, rowsAsStored, type DriveSetup, type ExitPoint, type FoundMotion, type ImportSetup, type MotionGroup, type MotionRole, type RemovedRow } from './types';

const MAGIC = 0x46546c67; // 'glTF'
const CHUNK_JSON = 0x4e4f534a; // 'JSON'
const CHUNK_BIN = 0x004e4942; // 'BIN\0'
const HEADER = 12;
const GAMES: readonly GameId[] = ['decode', 'chain', 'biobuzz'];
/** a robot name longer than this is not one the editor wrote */
const MAX_NAME = 64;

export const SHARE_FORMAT = 'dsim-robot';
export const SHARE_VERSION = 1;

/**
 * THE LARGEST SHARE FILE THE EDITOR READS (IMPUI-08). A dropped `.glb` used to be read WHOLE before its
 * header was looked at, so a multi-gigabyte file named `.glb` was pulled into memory by whoever dropped
 * it. A file DSIM writes is the stored mesh (at most `MAX_MESH_BYTES`, 128 MiB) and its JSON setup, so
 * this is that cap plus 1 MiB for the JSON. Written from `MAX_MESH_BYTES` (`types.ts`, a constants file:
 * this module must not import the engine) so the two cannot drift apart.
 */
export const SHARE_MAX_FILE_BYTES = MAX_MESH_BYTES + 1024 * 1024;

/**
 * The first twelve bytes of a dropped `.glb`, judged against its size, before any more of it is read.
 * Null when the header could belong to a file DSIM wrote. `'not-glb'` is a file that is no binary glTF at all
 * (too short for a header, or no `glTF` magic: the editor says what it takes), `'bad-length'` one whose
 * header length is not the file's size (cut short, or bytes after its end), which `parseGlb` would refuse
 * too, only after the whole file had been read.
 */
export function shareHeaderRefusal(head: Uint8Array, size: number): { error: 'not-glb' | 'bad-length'; message: string } | null {
  if (head.byteLength < HEADER || size < HEADER + 8) return { error: 'not-glb', message: 'Couldn’t read this file: it is not a binary glTF (.glb).' };
  const dv = new DataView(head.buffer, head.byteOffset, head.byteLength);
  if (dv.getUint32(0, true) !== MAGIC) return { error: 'not-glb', message: 'Couldn’t read this file: it is not a binary glTF (.glb).' };
  if (dv.getUint32(8, true) !== size) return { error: 'bad-length', message: BAD_LENGTH };
  return null;
}

export interface SharePayload {
  format: typeof SHARE_FORMAT;
  v: typeof SHARE_VERSION;
  game: GameId;
  spec: RobotSpec;
  setup: ImportSetup;
  name: string;
}

export type ShareReadError =
  | 'too-short'
  | 'not-glb'
  | 'bad-version'
  | 'bad-length'
  | 'bad-chunk'
  | 'bad-json'
  | 'not-dsim'
  | 'newer-version'
  | 'bad-payload'
  | 'bad-model';

export type ShareReadResult =
  | { ok: true; payload: SharePayload; json: Record<string, unknown> }
  | { ok: false; error: ShareReadError; message: string };

interface Parsed {
  json: Record<string, unknown>;
  /** byte offset of the first chunk after the JSON one */
  restAt: number;
  total: number;
}

/** the next step for a share file whose DSIM setup is not one DSIM wrote */
const REEXPORT = 'Ask for it to be exported from DSIM again.';

/** a header whose length is not the file's: the download was cut short or damaged */
const BAD_LENGTH = 'Couldn’t read this file: it is cut short or damaged. Download it again.';

const fail = (error: ShareReadError, message: string): { ok: false; error: ShareReadError; message: string } => ({ ok: false, error, message });

function parseGlb(bytes: Uint8Array): Parsed | { ok: false; error: ShareReadError; message: string } {
  if (bytes.byteLength < HEADER + 8) return fail('too-short', 'Couldn’t read this file: it is too short to be a .glb. Export it again and retry.');
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (dv.getUint32(0, true) !== MAGIC) return fail('not-glb', 'Couldn’t read this file: it is not a binary glTF (.glb).');
  if (dv.getUint32(4, true) !== 2) return fail('bad-version', 'Couldn’t read this file: only glTF 2.0 .glb files are supported.');
  const total = dv.getUint32(8, true);
  if (total > bytes.byteLength || total < HEADER + 8 || total % 4 !== 0) {
    return fail('bad-length', BAD_LENGTH);
  }
  const jsonLen = dv.getUint32(HEADER, true);
  const jsonType = dv.getUint32(HEADER + 4, true);
  if (jsonType !== CHUNK_JSON || jsonLen % 4 !== 0 || HEADER + 8 + jsonLen > total) {
    return fail('bad-chunk', 'Couldn’t read this file: its first chunk is not glTF JSON. Download it again.');
  }
  // every chunk after the JSON one must tile the rest of the file exactly
  let at = HEADER + 8 + jsonLen;
  const restAt = at;
  while (at < total) {
    if (at + 8 > total) return fail('bad-chunk', 'Couldn’t read this file: a chunk runs past the end. Download it again.');
    const len = dv.getUint32(at, true);
    const type = dv.getUint32(at + 4, true);
    if (len % 4 !== 0 || at + 8 + len > total || (type === CHUNK_JSON)) {
      return fail('bad-chunk', 'Couldn’t read this file: a chunk is damaged. Download it again.');
    }
    at += 8 + len;
  }
  let json: unknown;
  try {
    json = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(HEADER + 8, HEADER + 8 + jsonLen)));
  } catch {
    return fail('bad-json', 'Couldn’t read this file: its glTF JSON is damaged. Download it again.');
  }
  if (!json || typeof json !== 'object' || Array.isArray(json)) return fail('bad-json', 'Couldn’t read this file: its glTF JSON is not an object. Download it again.');
  return { json: json as Record<string, unknown>, restAt, total };
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** a body id: what `MeshPart.body` numbers */
const isBody = (v: unknown): boolean => Number.isSafeInteger(v) && (v as number) >= 0;
/** a list of body ids, ascending with no repeats (how the editor writes `apart`) */
export const isBodyList = (v: unknown): boolean => Array.isArray(v) && v.every((b, i) => isBody(b) && (!i || b > v[i - 1]));
/** `ImportSetup.solids`: lists of `[from, to)` body ranges, each non-empty and rising */
export const isSolidList = (v: unknown): boolean =>
  Array.isArray(v) && v.every((r) => Array.isArray(r) && r.length >= 2 && r.length % 2 === 0 && r.every((b, i) => isBody(b) && (!i || b > r[i - 1])));
/** absent, or one of `of` */
const oneOf = (v: unknown, of: readonly unknown[]): boolean => v === undefined || of.includes(v);
const num = (v: unknown): boolean => v === undefined || Number.isFinite(v);

/**
 * Is `v` a setup's moving parts as the editor writes them (`MotionGroup[]`)? A share file is another
 * player's, and these index each other (`follows`, `rideOn`) and name bodies, so a damaged one is
 * refused rather than read: every role and choice known, every number finite, every body an id, every
 * index another row's, and at most 64 rows (the stored mesh numbers its moving parts below 64).
 * Fields the editor does not write are not looked at. `foundAs` (the found values of the fields a player changed)
 * holds only those fields, each absent (`null`) or a value the row itself could hold.
 */
export function isMotionList(v: unknown): boolean {
  const row = (r: unknown, self: number): boolean => Number.isInteger(r) && (r as number) >= 0 && (r as number) < (v as unknown[]).length && r !== self;
  // each field the editor writes on a row, absent allowed
  const FIELD: Record<string, (x: unknown, i: number) => boolean> = {
    role: (x) => x === undefined || MOTION_ROLES.includes(x as MotionRole),
    bodies: (x) => x === undefined || (Array.isArray(x) && x.every(isBody)),
    flip: (x) => oneOf(x, [true, false]),
    corner: (x) => oneOf(x, [0, 1, 2, 3]),
    guessed: (x) => oneOf(x, [true]),
    filePose: (x) => oneOf(x, ['deployed', 'folded']),
    drive: (x) => oneOf(x, MOTION_DRIVES),
    axis: (x) => oneOf(x, ['forward', 'left', 'up', 'part']),
    axisBody: (x) => x === undefined || isBody(x),
    // two distinct bodies the axle runs through
    axisLine: (x) => x === undefined || (Array.isArray(x) && x.length === 2 && isBody(x[0]) && isBody(x[1]) && x[0] !== x[1]),
    // the player's name: text of at most `ROW_NAME_MAX` characters
    name: (x) => x === undefined || (typeof x === 'string' && x.length <= ROW_NAME_MAX),
    foldDeg: num,
    deployDeg: num,
    amount: num,
    face: num,
    aimDeg: num,
    follows: (x, i) => x === undefined || (isObj(x) && row(x.group, i) && Number.isFinite(x.ratio)),
    rideOn: (x, i) => x === undefined || row(x, i),
    // a hand-made ramp's intake before and after: the builder's own objects, checked as such when put back
    rampFrom: (x) => x === undefined || (isObj(x) && 'intake' in x && isObj(x.set)),
  };
  const foundAs = (f: unknown, i: number): boolean => f === undefined || (isObj(f) && Object.entries(f).every(([k, x]) => k in FIELD && (x === null || (x !== undefined && FIELD[k](x, i)))));
  // the found values of fields newer than a reader from before, kept apart (`rowsAsStored`)
  const more = (f: unknown, i: number): boolean => f === undefined || (foundAs(f, i) && Object.keys(f as object).every((k) => (FOUND_AS_MORE as readonly string[]).includes(k)));
  return (
    Array.isArray(v) &&
    v.length <= 64 &&
    v.every(
      (g, i) =>
        isObj(g) &&
        MOTION_ROLES.includes(g.role as MotionRole) &&
        Array.isArray(g.bodies) &&
        Object.keys(FIELD).every((k) => FIELD[k](g[k], i)) &&
        oneOf(g.found, [true, false]) &&
        oneOf(g.edited, [true]) &&
        foundAs(g.foundAs, i) &&
        more(g.foundAsMore, i),
    )
  );
}

/**
 * Is `v` the found rows a player removed as the editor writes them (`ImportSetup.removedRows`)? Each a row
 * `isMotionList` takes on its own once its row links are set aside (they pointed into the list it left, and are
 * kept by parts: Restore sets them again), its place, its name, and the parts its links named, each a list of body
 * ids; at most `REMOVED_ROWS_MAX`, which the editor never passes (an export never drops them). A build from before
 * never looks at it.
 */
export function isRemovedRows(v: unknown): boolean {
  const bodies = (x: unknown): boolean => Array.isArray(x) && x.length > 0 && x.length <= 100_000 && x.every(isBody);
  const link = (x: unknown): boolean => isObj(x) && bodies(x.bodies) && typeof x.ratio === 'number' && Number.isFinite(x.ratio);
  const index = (x: unknown): boolean => Number.isInteger(x) && (x as number) >= 0 && (x as number) < 64;
  // a place in the list as found (live and removed rows together) and a link count: past what the editor makes
  const place = (x: unknown): boolean => Number.isInteger(x) && (x as number) >= 0 && (x as number) < 4 * REMOVED_ROWS_MAX;
  // a stale link is any row index, or (in `foundAs`) none; everything else as `isMotionList` reads a row
  const alone = (row: unknown): boolean => {
    if (!isObj(row)) return false;
    const r: Record<string, unknown> = { ...row };
    const links = (o: Record<string, unknown>, absent: boolean): boolean => {
      const f = o.follows;
      const ok = (f === undefined || (absent && f === null) || (isObj(f) && index(f.group) && Number.isFinite(f.ratio))) && (o.rideOn === undefined || (absent && o.rideOn === null) || index(o.rideOn));
      delete o.follows;
      delete o.rideOn;
      return ok;
    };
    if (!links(r, false)) return false;
    if (isObj(r.foundAs)) {
      const fa: Record<string, unknown> = { ...r.foundAs };
      if (!links(fa, true)) return false;
      r.foundAs = fa;
    }
    return isMotionList([r]);
  };
  return (
    Array.isArray(v) &&
    v.length <= REMOVED_ROWS_MAX &&
    v.every(
      (r) =>
        isObj(r) &&
        alone(r.row) &&
        (r.at === undefined || place(r.at)) &&
        (r.label === undefined || (typeof r.label === 'string' && r.label.length <= 80)) &&
        (r.follows === undefined || link(r.follows)) &&
        (r.rideOn === undefined || bodies(r.rideOn)) &&
        (r.foundFollows === undefined || r.foundFollows === null || link(r.foundFollows)) &&
        (r.foundRideOn === undefined || r.foundRideOn === null || bodies(r.foundRideOn)) &&
        (r.under === undefined ||
          (Array.isArray(r.under) &&
            r.under.length > 0 &&
            r.under.length <= REMOVED_ROWS_MAX &&
            r.under.every((u) => isObj(u) && (u.turrets === 0 || u.turrets === 1 || u.turrets === 2) && isObj(u.rec) && u.rec.under === undefined && isRemovedRows([u.rec])))) &&
        (r.inbound === undefined ||
          (Array.isArray(r.inbound) &&
            r.inbound.length <= 4 * REMOVED_ROWS_MAX &&
            r.inbound.every((x) => isObj(x) && bodies(x.bodies) && (x.link === 'follows' || x.link === 'rideOn') && (x.ratio === undefined || (typeof x.ratio === 'number' && Number.isFinite(x.ratio))) && (x.found === undefined || x.found === true)))),
    )
  );
}

/**
 * Is `v` a hood that tilts with the shot as the editor writes it (`HoodSetup`)? Body ids, a sign, finite
 * angles with `lo` ≤ 0 ≤ `hi`, gears with finite ratios. A build from before never looks at it.
 */
export function isHoodSetup(v: unknown): boolean {
  const deg = (x: unknown, lo: number, hi: number): boolean => typeof x === 'number' && Number.isFinite(x) && x >= lo && x <= hi;
  return (
    isObj(v) &&
    Array.isArray(v.bodies) &&
    v.bodies.length > 0 &&
    v.bodies.every(isBody) &&
    isBody(v.pin) &&
    (v.sign === 1 || v.sign === -1) &&
    deg(v.fileDeg, -180, 180) &&
    deg(v.lo, -180, 0) &&
    deg(v.hi, 0, 180) &&
    oneOf(v.found, [true, false]) &&
    (v.gears === undefined || (Array.isArray(v.gears) && v.gears.length <= 8 && v.gears.every((g) => isObj(g) && Array.isArray(g.bodies) && g.bodies.every(isBody) && deg(g.ratio, -20, 20))))
  );
}

const posNum = (v: unknown): boolean => typeof v === 'number' && Number.isFinite(v) && v > 0;
const WHEEL_KINDS = ['catalogue', 'custom'];
const DRIVETRAINS = ['mecanum', 'tank', 'swerve', 'xdrive', 'butterfly'];
const TUNE_KEYS = ['topSpeed', 'accel', 'turnRate', 'aimTurn', 'shotInterval', 'spinUp', 'intakeTime', 'reload', 'turretSlew', 'rampDeployS'];
/** the largest simplified budget the editor ever wrote (400k was "Maximum" once); 0 is Full */
const MAX_TRI_BUDGET = 1_000_000;

const isWheelChoice = (w: unknown): boolean =>
  isObj(w) && WHEEL_KINDS.includes(w.kind as string) && (w.kind === 'catalogue' ? typeof w.id === 'string' : posNum(w.diameterMm));

const isMotorChoice = (m: unknown): boolean => {
  if (!isObj(m)) return false;
  switch (m.kind) {
    case 'gobilda':
      return typeof m.ratio === 'string';
    case 'revHdHex':
      return Array.isArray(m.cartridges) && m.cartridges.length <= ULTRAPLANETARY_MAX_STAGES && m.cartridges.every((c) => c === 3 || c === 4 || c === 5);
    case 'revCoreHex':
      return true;
    case 'neverest':
      return m.model === 'orbital20' || m.model === 'orbital3.7';
    case 'custom':
      return posNum(m.freeRpm);
    default:
      return false;
  }
};

/**
 * Is `v` the drivetrain a setup carries (`DriveSetup`)? It is REQUIRED: `buildSpec` reads the motor, the
 * wheel, the gearing and the mass of it on every render of the editor, and one without them threw there,
 * so the page for that robot was replaced by the error card each time it was opened. Every choice known,
 * every number finite and above zero.
 */
export function isDriveSetup(v: unknown): boolean {
  return (
    isObj(v) &&
    DRIVETRAINS.includes(v.drivetrain as string) &&
    isMotorChoice(v.motor) &&
    posNum(v.externalRatio) &&
    isWheelChoice(v.wheel) &&
    posNum(v.massLb) &&
    (v.tankWheel === undefined || isWheelChoice(v.tankWheel)) &&
    (v.tankExternalRatio === undefined || posNum(v.tankExternalRatio)) &&
    (v.zeroPower === undefined || v.zeroPower === 'coast')
  );
}

/**
 * Is `v` a setup as the editor writes it (`ImportSetup`)? A share file is another player's, stored as it
 * came and opened in the editor, which reads these fields without looking: the drivetrain (required),
 * the detail, the hull's vertex count, the wheels, the tuning, the lists of bodies. Each one present is
 * held to what the editor writes, and an absent optional one is left absent. `units`, `up` and `yaw` are
 * not looked at: both ways in replace them (`ImportEditor.tsx`). Extra fields are not looked at either.
 */
export function isImportSetup(v: unknown): boolean {
  if (!isObj(v) || !isDriveSetup(v.drive)) return false;
  const pt = (p: unknown): boolean => isObj(p) && Number.isFinite(p.x) && Number.isFinite(p.y);
  return (
    (v.hullMaxVerts === undefined || (Number.isInteger(v.hullMaxVerts) && (v.hullMaxVerts as number) >= 3 && (v.hullMaxVerts as number) <= MAX_HULL_VERTS)) &&
    (v.wheels === undefined || v.wheels === null || (Array.isArray(v.wheels) && v.wheels.length === 4 && v.wheels.every(pt))) &&
    oneOf(v.wheelLayout, ['rect', 'free']) &&
    oneOf(v.bands, [true, false]) &&
    (v.triBudget === undefined || (typeof v.triBudget === 'number' && Number.isFinite(v.triBudget) && v.triBudget >= 0 && v.triBudget <= MAX_TRI_BUDGET)) &&
    (v.motionFinder === undefined || (Number.isInteger(v.motionFinder) && (v.motionFinder as number) >= 0)) &&
    (v.hood === undefined || isHoodSetup(v.hood)) &&
    (v.tune === undefined || (isObj(v.tune) && TUNE_KEYS.every((k) => num((v.tune as Record<string, unknown>)[k])))) &&
    (v.removed === undefined || isBodyList(v.removed)) &&
    (v.keepFloating === undefined || isBodyList(v.keepFloating)) &&
    (v.solids === undefined || isSolidList(v.solids)) &&
    (v.removedRows === undefined || isRemovedRows(v.removedRows)) &&
    (v.notMoving === undefined || isBodyList(v.notMoving)) &&
    (v.foundMotion === undefined || isFoundMotion(v.foundMotion))
  );
}

/** `ImportSetup.foundMotion`: a row list as `isMotionList` reads one, and the intake as a builder object */
export const isFoundMotion = (v: unknown): boolean => isObj(v) && isMotionList(v.motion) && (v.intake === undefined || isObj(v.intake)) && (v.hood === undefined || isHoodSetup(v.hood));

/**
 * A setup the editor can OPEN, from whatever a library record holds (`LibraryRobot.setup`). A record
 * added from a share file before `isImportSetup` (and `isMotionList`, `isBodyList`) existed was stored as
 * the sender wrote it, and opening one threw by field: no or a malformed `drive` in `buildSpec` and in
 * render, `removed` or `apart` that is no array in `orientKey` at the top of a render, a `motion` whose
 * rows or `bodies` are no arrays in the measure worker (and then on the main thread). Exporting such a
 * record wrote the same setup into a new share file, which every recipient then refused.
 *
 * It keeps every field `isImportSetup` accepts, exactly as it is; a drive it does not accept becomes
 * `defaultImportSetup().drive` (the editor opens, and the player picks the drivetrain again); an optional
 * field it does not accept is dropped, as if never set (a dropped `motion` is looked for again, a dropped
 * body list is empty). A good setup comes back equal, field for field, so the call is free on every
 * record the editor wrote. Fields the setup does not have (`ImportSetup` is closed) are not carried over.
 */
export function coerceImportSetup(raw: unknown): ImportSetup {
  const base = defaultImportSetup();
  const s: Record<string, unknown> = isObj(raw) ? raw : {};
  const out: ImportSetup = {
    ...base,
    units: s.units === 'auto' || LENGTH_UNITS.includes(s.units as never) ? (s.units as ImportSetup['units']) : base.units,
    up: s.up === 'auto' || UP_AXES.includes(s.up as never) ? (s.up as ImportSetup['up']) : base.up,
    yaw: s.yaw === 0 || s.yaw === 1 || s.yaw === 2 || s.yaw === 3 ? s.yaw : base.yaw,
    hullMaxVerts:
      Number.isInteger(s.hullMaxVerts) && (s.hullMaxVerts as number) >= 3 && (s.hullMaxVerts as number) <= MAX_HULL_VERTS ? (s.hullMaxVerts as number) : base.hullMaxVerts,
    wheels:
      Array.isArray(s.wheels) && s.wheels.length === 4 && s.wheels.every((p) => isObj(p) && Number.isFinite(p.x) && Number.isFinite(p.y))
        ? s.wheels.map((p) => ({ x: (p as { x: number }).x, y: (p as { y: number }).y }))
        : null,
    bands: typeof s.bands === 'boolean' ? s.bands : base.bands,
    triBudget:
      typeof s.triBudget === 'number' && Number.isFinite(s.triBudget) && s.triBudget >= 0 && s.triBudget <= MAX_TRI_BUDGET ? s.triBudget : base.triBudget,
    drive: isDriveSetup(s.drive) ? (s.drive as DriveSetup) : base.drive,
  };
  if (s.wheelLayout === 'rect' || s.wheelLayout === 'free') out.wheelLayout = s.wheelLayout;
  if (isMotionList(s.motion)) out.motion = rowsAsRead(cleanRowNames(s.motion as MotionGroup[]));
  if (Number.isInteger(s.motionFinder) && (s.motionFinder as number) >= 0) out.motionFinder = s.motionFinder as number;
  if (isHoodSetup(s.hood)) out.hood = s.hood as ImportSetup['hood'];
  if (isObj(s.tune) && TUNE_KEYS.every((k) => num((s.tune as Record<string, unknown>)[k]))) out.tune = s.tune as ImportSetup['tune'];
  if (isBodyList(s.removed)) out.removed = s.removed as number[];
  if (isBodyList(s.apart)) out.apart = s.apart as number[];
  if (isBodyList(s.keepFloating)) out.keepFloating = s.keepFloating as number[];
  if (isSolidList(s.solids)) out.solids = s.solids as number[][];
  // the names typed for rows are cleaned on every read (`cleanRowNames`): a live row's, a removed one's and its label,
  // the list as found
  if (isRemovedRows(s.removedRows)) {
    const read = (r: RemovedRow): RemovedRow => {
      const row = rowsAsRead(cleanRowNames([r.row]))[0];
      const label = typeof r.label === 'string' ? withoutControls(r.label) : r.label;
      return row === r.row && label === r.label && !r.under ? r : { ...r, row, label, ...(r.under ? { under: r.under.map((u) => ({ ...u, rec: read(u.rec) })) } : {}) };
    };
    out.removedRows = (s.removedRows as RemovedRow[]).map(read);
  }
  if (isBodyList(s.notMoving)) out.notMoving = s.notMoving as number[];
  if (isFoundMotion(s.foundMotion)) {
    const fm = s.foundMotion as NonNullable<ImportSetup['foundMotion']>;
    out.foundMotion = Array.isArray(fm.motion) ? { ...fm, motion: cleanRowNames(fm.motion) } : fm;
    // the exit point Clear edits puts back: kept when it is points as the editor writes them, else dropped
    const exit = cleanExit(fm.exit);
    if (exit) out.foundMotion = { ...out.foundMotion, exit };
    else if ('exit' in out.foundMotion) {
      const { exit: _e, ...rest } = out.foundMotion;
      void _e;
      out.foundMotion = rest;
    }
  }
  // what a Detail change keeps is this device's alone: a file that carries any of it is read without
  return withoutCarry(out);
}

/** an exit point as stored (`FoundMotion.exit`, the robot's frame): each placement a `was` (a point or null) and a
 *  `set` point, every coordinate finite and within `EXIT_MAX`; anything else is dropped (null: nothing left) */
const EXIT_MAX = 1000;
export function cleanExit(v: unknown): FoundMotion['exit'] | null {
  if (!isObj(v)) return null;
  const pt = (p: unknown): p is ExitPoint => isObj(p) && ['x', 'y', 'z'].every((k) => typeof p[k] === 'number' && Number.isFinite(p[k]) && Math.abs(p[k] as number) <= EXIT_MAX);
  const out: NonNullable<FoundMotion['exit']> = {};
  for (const k of ['shooter', 'shooter2'] as const) {
    const e = v[k];
    if (!isObj(e) || !pt(e.set) || !(e.was === null || pt(e.was))) continue;
    out[k] = { was: e.was === null ? null : { x: e.was.x, y: e.was.y, z: e.was.z }, set: { x: e.set.x, y: e.set.y, z: e.set.z } };
  }
  return out.shooter || out.shooter2 ? out : null;
}

/**
 * THE SETUP WITHOUT WHAT A DETAIL CHANGE KEEPS (`CarryWas`, `ImportSetup.stillWas`, `listWas`, `parkedRows`,
 * `parkedHood`): device only, never in a library record, a share file or a room send, and dropped on every read.
 * The part colours with it (`ImportSetup.colors`): the mesh is baked in them, so a file that names any is not ours.
 */
export function withoutCarry(s: ImportSetup): ImportSetup {
  const row = <T extends { was?: unknown }>(g: T): T => {
    if (!isObj(g) || !('was' in g)) return g;
    const o = { ...g };
    delete o.was;
    return o;
  };
  const out: ImportSetup = { ...s };
  for (const k of ['stillWas', 'listWas', 'parkedRows', 'parkedHood', 'hoodOut', 'detailHome', 'colors'] as const) delete out[k];
  if (Array.isArray(s.motion) && s.motion.some((g) => isObj(g) && 'was' in g)) out.motion = s.motion.map(row);
  const bare = (r: RemovedRow): RemovedRow => ({ ...r, row: row(r.row), ...(Array.isArray(r.under) ? { under: r.under.map((u) => (isObj(u?.rec) ? { ...u, rec: bare(u.rec) } : u)) } : {}) });
  if (Array.isArray(s.removedRows) && s.removedRows.some((r) => isObj(r?.row) && ('was' in r.row || r.under))) out.removedRows = s.removedRows.map(bare);
  if (isObj(s.hood) && 'was' in s.hood) out.hood = row(s.hood);
  if (isObj(s.foundMotion)) {
    const fm = s.foundMotion;
    const rows = Array.isArray(fm.motion) && fm.motion.some((g) => isObj(g) && 'was' in g);
    const hood = isObj(fm.hood) && 'was' in fm.hood;
    if (rows || hood || 'ask' in fm) {
      out.foundMotion = { ...fm, ...(rows ? { motion: fm.motion.map(row) } : {}), ...(hood ? { hood: row(fm.hood!) } : {}) };
      delete out.foundMotion.ask;
    }
  }
  return out;
}

/**
 * A SETUP AS IT IS STORED (the library, a share file): its rows' found `name` and `axisLine` kept apart from
 * `foundAs` (`rowsAsStored`), so a build from before reads it; `coerceImportSetup` puts them back.
 */
export function setupAsStored(s0: ImportSetup): ImportSetup {
  // what a Detail change keeps never leaves this device (`withoutCarry`); the exit point Clear edits puts back is
  // stored with the list as found, in the robot's frame (the caller's, `exitInRobotFrame`)
  const s = withoutCarry(s0);
  const out: ImportSetup = { ...s };
  if (s.motion) out.motion = rowsAsStored(s.motion);
  const stored = (r: RemovedRow): RemovedRow => ({ ...r, row: rowsAsStored([r.row])[0], ...(r.under ? { under: r.under.map((u) => ({ ...u, rec: stored(u.rec) })) } : {}) });
  if (s.removedRows) out.removedRows = s.removedRows.map(stored);
  return out;
}

/**
 * A share file's setup with every row name in it cleaned (`cleanRowNames`: no control or direction-override
 * characters, at most `ROW_NAME_MAX`) and a removed row's label likewise; its shape otherwise exactly as read, so a
 * build from before still reads the record it is stored as.
 */
function setupNamesCleaned(s: Record<string, unknown>): Record<string, unknown> {
  const out = { ...s };
  if (Array.isArray(s.motion)) out.motion = cleanRowNames(s.motion as object[]);
  if (isObj(s.foundMotion) && Array.isArray(s.foundMotion.motion)) out.foundMotion = { ...s.foundMotion, motion: cleanRowNames(s.foundMotion.motion as object[]) };
  if (Array.isArray(s.removedRows)) {
    const clean = (r: Record<string, unknown>): Record<string, unknown> => ({
      ...r,
      row: cleanRowNames([r.row as object])[0],
      ...(typeof r.label === 'string' ? { label: withoutControls(r.label) } : {}),
      ...(Array.isArray(r.under) ? { under: (r.under as unknown[]).map((u) => (isObj(u) && isObj(u.rec) ? { ...u, rec: clean(u.rec) } : u)) } : {}),
    });
    out.removedRows = (s.removedRows as Record<string, unknown>[]).map(clean);
  }
  return out;
}

/** the `asset.extras.dsim` block of a GLB, validated for shape (the spec is coerced by the caller) */
export function readShareFile(input: ArrayBuffer | Uint8Array): ShareReadResult {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  const parsed = parseGlb(bytes);
  if ('ok' in parsed) return parsed;
  const asset = parsed.json.asset;
  const dsim = isObj(asset) && isObj(asset.extras) ? asset.extras.dsim : undefined;
  if (!isObj(dsim) || dsim.format !== SHARE_FORMAT) {
    return fail('not-dsim', 'This .glb has no DSIM setup in it, so it opens in the import editor.');
  }
  if (typeof dsim.v !== 'number' || dsim.v > SHARE_VERSION) {
    return fail('newer-version', 'This robot was exported by a newer version of DSIM. Reload the page and try again.');
  }
  if (dsim.v !== SHARE_VERSION) return fail('bad-payload', `Couldn’t read this robot’s setup: its version is not one DSIM wrote. ${REEXPORT}`);
  if (typeof dsim.game !== 'string' || !GAMES.includes(dsim.game as GameId)) {
    return fail('bad-payload', `Couldn’t read this robot’s setup: it names a game DSIM doesn’t have. ${REEXPORT}`);
  }
  if (!isObj(dsim.spec) || !isObj(dsim.setup)) return fail('bad-payload', `Couldn’t read this robot’s setup: the robot or its setup is missing. ${REEXPORT}`);
  if (typeof dsim.name !== 'string' || dsim.name.length > MAX_NAME) return fail('bad-payload', `Couldn’t read this robot’s setup: its name is missing or too long. ${REEXPORT}`);
  if ((dsim.setup.apart !== undefined && !isBodyList(dsim.setup.apart)) || (dsim.setup.motion !== undefined && !isMotionList(dsim.setup.motion))) {
    return fail('bad-payload', `Couldn’t read this robot’s setup: its list of parts is damaged. ${REEXPORT}`);
  }
  // the rest of the setup: the drivetrain above all, which the editor reads on every render
  if (!isImportSetup(dsim.setup)) {
    return fail('bad-payload', `Couldn’t read this robot’s setup: its drivetrain or its settings are missing or damaged. ${REEXPORT}`);
  }
  // THE MODEL IS STORED AS IT IS, so it is held to what DSIM's exporters write (`shareModelCheck.ts`)
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const binBytes = parsed.restAt + 8 <= parsed.total && dv.getUint32(parsed.restAt + 4, true) === CHUNK_BIN ? dv.getUint32(parsed.restAt, true) : 0;
  const why = shareModelRefusal(parsed.json, binBytes, parsed.total);
  if (why) {
    return fail('bad-model', `Couldn’t add this robot: its 3D model holds something DSIM’s export does not write (${why}). Ask for it to be exported from DSIM again.`);
  }
  return {
    ok: true,
    json: parsed.json,
    payload: {
      format: SHARE_FORMAT,
      v: SHARE_VERSION,
      game: dsim.game as GameId,
      spec: dsim.spec as unknown as RobotSpec,
      // the names a player typed for rows are another player's text: cleaned as read (`cleanRowNames`)
      // and what a Detail change keeps is the sender's device's alone: dropped (`withoutCarry`)
      setup: withoutCarry(setupNamesCleaned(dsim.setup) as unknown as ImportSetup),
      name: dsim.name,
    },
  };
}

/**
 * A copy of `glb` whose JSON carries `asset.extras.dsim = payload` (and whatever else `extras`
 * already held). Throws on a GLB that is not well formed — the input is always the engine's own
 * bake, so a throw here is a bug, not a user error.
 */
export function writeShareFile(glb: ArrayBuffer | Uint8Array, payload: Omit<SharePayload, 'format' | 'v'>): Uint8Array {
  const bytes = glb instanceof Uint8Array ? glb : new Uint8Array(glb);
  const parsed = parseGlb(bytes);
  if ('ok' in parsed) throw new Error(`writeShareFile: ${parsed.message}`);
  const json = parsed.json;
  // ⚠️ NO NAME FROM THE PLAYER'S FILE LEAVES THE DEVICE (`glbNames.ts`): a robot stored by a build from before
  // carries its parts' names in its mesh, so they are made generic here, whatever the record holds
  anonymiseGltfJson(json);
  const asset: Record<string, unknown> = isObj(json.asset) ? { ...json.asset } : { version: '2.0' };
  const extras = isObj(asset.extras) ? { ...asset.extras } : {};
  extras.dsim = { format: SHARE_FORMAT, v: SHARE_VERSION, game: payload.game, spec: payload.spec, setup: isObj(payload.setup) ? setupAsStored(payload.setup as ImportSetup) : payload.setup, name: payload.name };
  asset.extras = extras;
  const text = new TextEncoder().encode(JSON.stringify({ ...json, asset }));
  const padded = (text.length + 3) & ~3;
  const rest = bytes.subarray(parsed.restAt, parsed.total);
  const total = HEADER + 8 + padded + rest.length;
  const out = new Uint8Array(total);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, MAGIC, true);
  dv.setUint32(4, 2, true);
  dv.setUint32(8, total, true);
  dv.setUint32(HEADER, padded, true);
  dv.setUint32(HEADER + 4, CHUNK_JSON, true);
  out.set(text, HEADER + 8);
  out.fill(0x20, HEADER + 8 + text.length, HEADER + 8 + padded);
  out.set(rest, HEADER + 8 + padded);
  return out;
}

/**
 * A minimal valid GLB around a JSON object and an optional BIN payload — the shape the tests and
 * the dev harness build fixtures with. Not used to bake (GLTFExporter does that).
 */
export function buildGlb(json: Record<string, unknown>, bin?: Uint8Array): Uint8Array {
  const text = new TextEncoder().encode(JSON.stringify(json));
  const jl = (text.length + 3) & ~3;
  const bl = bin ? (bin.length + 3) & ~3 : 0;
  const total = HEADER + 8 + jl + (bin ? 8 + bl : 0);
  const out = new Uint8Array(total);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, MAGIC, true);
  dv.setUint32(4, 2, true);
  dv.setUint32(8, total, true);
  dv.setUint32(HEADER, jl, true);
  dv.setUint32(HEADER + 4, CHUNK_JSON, true);
  out.set(text, HEADER + 8);
  out.fill(0x20, HEADER + 8 + text.length, HEADER + 8 + jl);
  if (bin) {
    const at = HEADER + 8 + jl;
    dv.setUint32(at, bl, true);
    dv.setUint32(at + 4, CHUNK_BIN, true);
    out.set(bin, at + 8);
  }
  return out;
}

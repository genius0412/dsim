/**
 * The package's public types. Self-contained on purpose: `scripts/pack.mjs` ships this file's
 * `.d.ts` as is, so nothing here may import from DSIM's `src/`.
 *
 * Units: inches, radians, seconds. The world frame is DSIM's and Zenith's field frame (origin at
 * the field centre, +x forward at heading 0, headings counter-clockwise). Everything returned is
 * plain data and typed arrays, so `postMessage` and `structuredClone` take it as it is.
 */
export type Physics = '2d' | '3d';
export type Alliance = 'red' | 'blue';
export interface Pose {
  x: number;
  y: number;
  heading: number;
}

/**
 * - `bad-input`: an argument has the wrong shape
 * - `too-large`: an argument is over its size limit
 * - `auto`: the auto or waypoints file cannot be loaded (the message says why)
 * - `robot`: the robot is not one DSIM can build
 * - `load`: the physics engine did not load (a missing chunk, or a CSP without `wasm-unsafe-eval`)
 * - `aborted`: the run was cancelled
 * - `internal`: a bug in DSIM or in this package
 */
export type ErrorCode = 'bad-input' | 'too-large' | 'auto' | 'robot' | 'load' | 'aborted' | 'internal';
export interface PhysicsError {
  code: ErrorCode;
  message: string;
}
/** Every function here answers with one of these; none throws on bad input. */
export type Result<T> = { ok: true; value: T } | { ok: false; error: PhysicsError };

export interface Versions {
  /** this package */
  package: string;
  /** the DSIM commit it was built from, with `-dirty` when the tree had changes */
  commit: string;
  /** DSIM `SIM_VERSION`: a different number means a different match */
  sim: number;
  /** DSIM `SIM_PATCH` */
  patch: number;
  /** DSIM `BALANCE_VERSION` */
  balance: number;
  /** the Zenith core bundled in here, whose follower drives the robot */
  zenith: string;
}

// ── robots ─────────────────────────────────────────────────────────────────────────────────────

export type RobotEdge = 'front' | 'back' | 'left' | 'right';
export type Point = [x: number, y: number];

/** What an editor needs to draw a robot. Robot frame: +x forward, +y left, origin where it turns. */
export interface RobotSummary {
  name: string;
  /** made from a CAD import */
  imported: boolean;
  drivetrain: string;
  canStrafe: boolean;
  topSpeedInPerS: number;
  topTurnRadPerS: number;
  accelInPerS2: number;
  massLb: number;
  heightIn: number;
  /** the footprint's extents from the origin, intake included */
  extents: { front: number; rear: number; left: number; right: number };
  /** the footprint, convex, counter-clockwise */
  hull: Point[];
  /** where each intake takes elements in */
  mouths: { edge: RobotEdge; x0: number; x1: number; y0: number; y1: number }[];
  intake: 'sweeper' | 'siderollers' | 'ramp';
  /** the deployable ramp, or null on a robot without one */
  ramp: {
    edge: RobotEdge;
    /** seconds for a full swing */
    swingS: number;
    /** the swing from folded (0) to deployed, radians */
    maxAngleRad: number;
    /** how far a deployed ramp stands past the footprint on its edge, inches */
    reachIn: number;
    widthIn: number;
  } | null;
  launcher: string;
  hopperCapacity: number;
}

/** A robot ready to run. Plain JSON: store it, post it, hand it back later. */
export interface Robot {
  kind: 'dsim-robot';
  source: 'standard' | 'share-file' | 'spec' | 'zenith';
  /** DSIM's own robot description. Opaque; it is checked again on every run. */
  spec: Record<string, unknown>;
  summary: RobotSummary;
  /** what was assumed or changed to make this robot; empty when it is exact */
  notes: string[];
}

// ── a run ──────────────────────────────────────────────────────────────────────────────────────

export interface RunInput {
  /** a Zenith `*.auto.json`: its text, or the parsed object */
  auto: string | object;
  /** the `waypoints.json` the auto names by `ref` */
  waypoints?: string | object;
  /** default: DSIM's default BIOBUZZ robot. A `Robot`, or a bare DSIM robot spec. */
  robot?: Robot | Record<string, unknown>;
  /** default: the file's own alliance, so poses lie over the drawn auto. The other one mirrors it. */
  alliance?: Alliance;
  /** seat the robot here (world frame) instead of at the auto's start */
  start?: Pose;
  /** a second robot on the same alliance: it plays its own auto, or stands still without one */
  partner?: { robot: Robot | Record<string, unknown>; auto?: string | object; waypoints?: string | object; start?: Pose };
  /** default 1. The same seed gives the same run. */
  seed?: number;
  /** default `'2d'` */
  physics?: Physics;
  /**
   * `'period'` (default) runs to the end of AUTO, so shots land and LEAVE and PARK are scored. The
   * robot holds its end pose meanwhile, as Zenith's follower does.
   * `'done'` stops when the routine ends, which is what DSIM's "Simulate in DSIM" does. The ticks
   * they share are identical.
   */
  until?: 'period' | 'done';
  /** stop after this many seconds at the latest; at most the 30 s AUTO period */
  seconds?: number;
  /** record element positions every this many ticks (60 a second); default 6, 0 for none */
  elementsEvery?: number;
  /** leave out `trace` to post less data */
  noTrace?: boolean;
  /** also return DSIM's checksum of the world after every tick (`hashes`) */
  hashes?: boolean;
}

/** How a run is driven. Apart from `RunInput`, so `RunInput` itself can be posted to a worker. */
export interface RunControl {
  signal?: AbortSignal;
  onProgress?: (p: { t: number; seconds: number }) => void;
  /** milliseconds of work between two yields to the event loop; default 12 */
  sliceMs?: number;
}

/** One row per tick. Row 0 is the start; row `i` is `i / 60` s in. */
export interface PoseTrack {
  t: Float64Array;
  x: Float64Array;
  y: Float64Array;
  heading: Float64Array;
  vx: Float64Array;
  vy: Float64Array;
  omega: Float64Array;
}

export interface StepRun {
  id: string;
  kind: string;
  startS: number;
  endS: number;
  interrupted: boolean;
  timedOut: boolean;
}

/** A path step: what was planned, and how far from it the robot drove. */
export interface LegRun {
  id: string;
  startS: number;
  endS: number;
  /** the planned path as x, y, heading triples */
  planned: Float64Array;
  maxIn: number;
  meanIn: number;
  /** from the planned end when the step ended */
  endIn: number;
  maxHeadingRad: number;
}

export interface Deviation {
  /** inches from the active leg's path, per pose row; NaN while no path step runs */
  distance: Float32Array;
  /** heading error against the nearest planned point, radians, per pose row; NaN likewise */
  heading: Float32Array;
  legs: LegRun[];
}

/**
 * `deploy` and `fold` are the ramp starting to swing; `deployed` and `folded` are it arriving.
 * `blocked`: it met something solid and swung back.
 */
export interface RampEvent {
  t: number;
  type: 'deploy' | 'fold' | 'blocked' | 'deployed' | 'folded';
  x: number;
  y: number;
  heading: number;
}
export interface RampTrack {
  edge: RobotEdge;
  /** 0 folded, 1 deployed, per pose row */
  progress: Float32Array;
  /** radians from folded, per pose row (0 to `summary.ramp.maxAngleRad`) */
  angle: Float32Array;
  events: RampEvent[];
}

export type ElementKind = 'pollen' | 'red-nectar' | 'blue-nectar';
/** `floor`, `air`, `robot:0`, `hive:red`, `flower:2` (FLOWERS 0 to 3, DSIM's F1 to F4), `off-field` */
export type ElementPlace = string;
/**
 * - `taken`: into a hopper, from `from`
 * - `fired`: launched
 * - `placed`: put into a FLOWER
 * - `lost`: out of a hopper onto the floor
 * - `scored`: a launched element came to rest in a HIVE
 * - `missed`: a launched element reached the floor
 * - `spilled`: out of a HIVE (a tip)
 * - `released`: out of a FLOWER without going straight into a hopper
 */
export type ElementEventType = 'taken' | 'fired' | 'placed' | 'lost' | 'scored' | 'missed' | 'spilled' | 'released';
export interface ElementEvent {
  t: number;
  type: ElementEventType;
  element: number;
  kind: ElementKind;
  from: ElementPlace;
  to: ElementPlace;
  /** 0 this robot, 1 the partner; for `scored` and `missed`, who launched it; null when nobody */
  robot: number | null;
  /** where the element was */
  x: number;
  y: number;
  z: number;
}

export interface HopperTrack {
  capacity: number;
  /** how many it held, per pose row */
  count: Uint8Array;
  /** what it started with, in order */
  start: ElementKind[];
  /** what it ended with */
  end: ElementKind[];
}

export interface ElementTrack {
  ids: Int32Array;
  kinds: ElementKind[];
  /** the pose row of each keyframe */
  rows: Int32Array;
  /** x, y, z of element `i` at keyframe `k` start at `3 * (k * ids.length + i)`; NaN before it exists */
  xyz: Float32Array;
  /** an index into `PLACES` for the same `k * ids.length + i` */
  place: Uint8Array;
}

export interface Contact {
  /** which robot: 0 this one, 1 the partner */
  robot: number;
  with: 'wall' | 'hive' | 'flower' | 'robot';
  /** `+x`, `-x`, `+y`, `-y` for a wall, `0` to `3` for a FLOWER, the other robot's number, or `` */
  which: string;
  startS: number;
  endS: number;
  /** where it first touched */
  x: number;
  y: number;
  /** closing speed as it first touched, in/s */
  speed: number;
}

/** DSIM's score sheet for one alliance: a count and its points per line. `total` leaves fouls out. */
export interface AllianceScore {
  leaveCount: number;
  leave: number;
  parkAutoCount: number;
  parkAuto: number;
  parkTeleCount: number;
  parkTele: number;
  tips: number;
  tipPts: number;
  cellCount: number;
  cellPts: number;
  ownedCount: number;
  ownedPts: number;
  bottomCount: number;
  bottomPts: number;
  gardenCount: number;
  gardenPts: number;
  /** points from the other alliance's fouls */
  foul: number;
  total: number;
  /** what the lines assessed later would pay for the field as it stands */
  pendingPts: number;
}

export interface FoulCall {
  t: number;
  severity: 'minor' | 'major' | 'warning' | 'yellow-card' | 'red-card';
  /** who committed it */
  by: Alliance;
  /** what the other alliance got */
  points: number;
  rule: string;
}

/** Something in the routine that did not work as written. */
export interface Problem {
  t: number;
  /**
   * `stuck`: pushing without moving. `cant-shoot`: a shooting command gave up. `unaimed`: it fired
   * though the shot would miss.
   */
  type: 'stuck' | 'cant-shoot' | 'unaimed';
  stepId: string;
}

export interface Finding {
  code: string;
  severity: string;
  message: string;
  stepId?: string;
}

export interface RunResult {
  versions: Versions;
  physics: Physics;
  seed: number;
  alliance: Alliance;
  /**
   * The run is on the alliance the file was not written for. Everything here is where it really
   * happened; in the file's own frame it is `(-x, -y, heading + pi)`.
   */
  mirrored: boolean;
  /** seconds a row */
  tickS: number;
  /** ticks run; the per-row arrays hold one more */
  ticks: number;
  auto: {
    name: string;
    /** Zenith's own estimate, or null when a step has none */
    estimateS: number | null;
    /** Zenith's findings for the file against this robot */
    findings: Finding[];
    /** commands and conditions DSIM does not run (they end at once, or never read true) */
    unsupported: string[];
    /** commands this robot has no mechanism for */
    notOnRobot: { name: string; why: string }[];
    /** path steps driven nose- or tail-first because the robot cannot strafe */
    reheaded: string[];
  };
  robot: RobotSummary;
  poses: PoseTrack;
  partner: { robot: RobotSummary; poses: PoseTrack } | null;
  steps: StepRun[];
  deviation: Deviation;
  ramp: RampTrack | null;
  hopper: HopperTrack;
  events: ElementEvent[];
  elements: ElementTrack | null;
  contacts: Contact[];
  score: {
    red: AllianceScore;
    blue: AllianceScore;
    /** who owns each FLOWER */
    flowerOwners: (Alliance | null)[];
    /** launched elements still in the air when the run stopped: `until: 'done'` leaves some */
    inAir: number;
  };
  fouls: FoulCall[];
  problems: Problem[];
  end: {
    /** `finished`: the routine ended. `time`: AUTO, or `seconds`, ran out first. */
    reason: 'finished' | 'time';
    /** when the routine ended, or null */
    finishedS: number | null;
    pose: Pose;
  };
  /** Zenith's own trace of the run, the object `SimTrace` types; null with `noTrace` */
  trace: object | null;
  /** a digest of the whole final world: equal digests are equal runs */
  digest: string;
  /** DSIM's checksum after every tick, when asked for */
  hashes: Uint32Array | null;
}

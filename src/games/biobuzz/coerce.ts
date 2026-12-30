import type { RobotSpec } from '../../types';
import { clamp } from '../../math';
import { isBbPassPreset } from './passTargets';
import { DEFAULT_SPEC } from '../../sim/specDefaults';
import {
  BB3_HEIGHT_MAX,
  BB3_HEIGHT_MIN,
  BB3_HEIGHT_MIN_PRE17,
  bbDeployedHeightIn,
  BB_HOOD_DEFAULT_DEG,
  BB_HOOD_MAX_DEG,
  BB_HOOD_MIN_DEG,
  BB_PRESETS,
  BB_STORAGE_DEFAULT,
  BB_STORAGE_MIN,
  bbMassLimits,
  bbMountFits,
  bbPrismLimits,
  bbSnapSize,
  bbStorageMax,
  BB_HALF_X,
  BB_HALF_Y,
  BB_FIXED_HOOD_DEFAULT_DEG,
  BB_FIXED_HOOD_MAX_DEG,
  BB_FIXED_HOOD_MIN_DEG,
} from './config';
import { coerceFlywheel } from '../../sim/flywheelSpec';
import { onDial, SANDBOX_LIMITS } from '../../sim/sandboxLimits';
import {
  BB_INTAKE_ARMS,
  BB_INTAKE_FEEDS,
  BB_LIFT_KINDS,
  BB_LIFT_POSITIONS,
  BB_NECTAR_REJECTS,
  type BbIntakeFeed,
  type BbIntakeSpec,
  type BbLauncherSpec,
  type BbNectarReject,
  type BbLiftSpec,
  type BbMechSpec,
  bbDefaultFeed,
  bbFoldTwinMount,
  bbIntakeKindOf,
  bbRampEdgeOf,
  bbLauncherBlocker,
  bbLauncherOf,
  bbLiftOf,
  bbResolveLiftMount,
  bbResolveMount2,
  bbScoreModeMirror,
} from './mechs';
import {
  BB_DEFAULT_INTAKE_MOUNT,
  BB_DEFAULT_SHOOTER_MOUNT,
  type BbMountPos,
  BB_INTAKE_MOUNTS,
  BB_MOUNT_POSITIONS,
  type BbIntakeMount,
  bbIntakeMountOf,
  bbShooterEdgeOf,
  isTurreted,
} from './mounts';

import { bbFitBuild } from './deck';
import { fitSkipped } from '../../sim/fitBudget';
import { bbAutoIntakeArm, bbIntakeArmFits, bbIntakeArmMatters } from './intakeStage';

/**
 * THE BIOBUZZ ARM OF `coerceSpec`, IN A LEAF MODULE.
 *
 * `src/sim/spawn.ts` calls `coerceBiobuzzSpec` from inside `coerceSpec`, so this file is a
 * DEPENDENCY of the shared spawn chokepoint. It therefore may not import `sim/spawn.ts` — or
 * anything that reaches it — or the shared coercer could not be built at all. That is why it
 * is split out of `robotConfig.ts` (which does import `coerceSpec`, and re-exports both
 * symbols below so every existing importer is unchanged), and why `DEFAULT_SPEC` comes from
 * `sim/specDefaults.ts` rather than from `sim/spawn.ts`.
 *
 * ITS IMPORTS ARE THE CONTRACT: `../../types`, `../../math`, the drivetrain mass model, the
 * shared spec defaults, and this game's own constant modules. All are leaves. An import here
 * that reaches `sim/spawn.ts`, `physicsEngine.ts` or a game MODULE is a cycle with a
 * module-eval-time read in it, which is the class of bug `src/sim/specDefaults.ts` documents.
 *
 * ── WHY THE CLAMPS ARE HERE AND NOT IN `coerceSpec` ITSELF ─────────────────
 * `coerceSpec` is the SINGLE idempotent chokepoint every robot spec passes through: a spec
 * arrives from localStorage (hand-editable), off the multiplayer wire (people have spoofed it
 * via devtools to spawn NaN-dimensioned robots), and again at `createWorld`. Per
 * `docs/biobuzz-contract.md` §1, the `game === 'biobuzz'` arms of that function are Lane B's,
 * and Lane B's clamps are BIOBUZZ geometry — the size envelope per intake mount, the
 * mechanism mass floor, the hopper ceiling. Keeping the body in this directory is what keeps
 * `src/sim/spawn.ts` free of BIOBUZZ numbers (the same repo rule Chain Reaction follows).
 */

/** clamp `n` to [lo,hi], substituting `fallback` when it is not a finite number. Guards
 * against NaN and Infinity, which a bare `clamp` passes straight through. */
function clampFinite(n: unknown, lo: number, hi: number, fallback: number): number {
  return typeof n === 'number' && Number.isFinite(n) ? clamp(n, lo, hi) : clamp(fallback, lo, hi);
}

/**
 * The BIOBUZZ base spec — the shared default, re-pointed at this game's first preset.
 *
 * A new player's first BIOBUZZ robot should be a coherent build rather than DECODE's chassis
 * with BIOBUZZ mechanism fields bolted on, and the first preset card is by definition the
 * archetype we want to introduce the game with.
 */
export const BB_DEFAULT_SPEC: RobotSpec = { ...DEFAULT_SPEC, ...BB_PRESETS[0] };

/**
 * Normalize the BIOBUZZ half of a spec — the body of `coerceSpec`'s `game === 'biobuzz'` arm,
 * run as its last step, on a spec the shared passes have already bounded. IDEMPOTENT —
 * `f(f(x)) === f(x)` for every input, which smoke asserts, because the coercer genuinely does run
 * at several layers and a non-idempotent pass shows up as a preset card that stops highlighting
 * as selected.
 *
 * The clamp ORDER mirrors the builder's dependency graph, and that is load-bearing rather
 * than tidy: each range is resolved from only the field(s) it depends on, so re-running the
 * function cannot walk a value.
 *   0. THE LOADOUT              → launcher (mandatory), a double turret's second cell, the Box
 *                                 Tube — resolved from `raw` and written, flat mirrors included,
 *                                 BEFORE anything below reads it
 *   1. INTAKE MOUNT             → an enum, and it feeds the ranges below
 *   2. SIZE                     → per-mount envelope (`bbPrismLimits`), and the cells the launcher
 *                                 and the Box Tube fit in on it (`bbFitBuild`, `deck.ts`)
 *   3. MASS                     → drivetrain × the loadout's mechanism floor
 *   4. HOPPER                   → footprint × launcher × mount (`bbStorageMax`)
 *
 * ⚠️ WHY THE LOADOUT IS STEP 0. Mass (`bbMassLimits`) and storage (`bbStorageMax`) both read
 * the launcher through `bbLauncherOf`. They used to run BEFORE the loadout was validated, so they
 * read whatever raw, unvalidated `bbMech` the spec arrived with; the validated container was
 * written afterwards from `raw` separately. Resolving it first means every later step reads the
 * one validated answer.
 *
 * ⚠️ `raw` HERE IS NOT THE USER'S INPUT — it is what `coerceSpec` has already made of it, and
 * that function builds its output from the base spec plus the fields it reads off the input BY
 * NAME. So a BIOBUZZ-only `bb*` field will not arrive here on its own: it has to be carried
 * across at the call site (`src/sim/spawn.ts`, at the `game === 'biobuzz'` arm).
 */
export function coerceBiobuzzSpec(raw: RobotSpec, base: RobotSpec = BB_DEFAULT_SPEC): RobotSpec {
  const out: RobotSpec = { ...raw };

  // 0) THE MECHANISM LOADOUT, and its flat MIRRORS, unconditionally. The container is
  // authoritative; `scoreMode`/`shooterMount`/`shooterRear` are what an older peer or server
  // reads (it drops `bbMech` entirely), so they always say what the container says.
  /**
   * THE PASS TARGET, clamped INTO the field or dropped.
   *
   * A spec crosses the wire from an untrusted client and seeds a world on the server, so this
   * is the only place that can stop a NaN or an off-field point reaching `bbTurretSolution` —
   * and a NaN there poisons the arc to NaN, which is how a robot ends up rendered at the field
   * centre and frozen (the same failure `backfillRobot` exists for in `protocol.ts`). ABSENT
   * stays absent rather than becoming a default, because absent is what selects the preset.
   */
  const pt = raw.bbPassTarget;
  if (pt && Number.isFinite(pt.x) && Number.isFinite(pt.y)) {
    out.bbPassTarget = { x: clamp(pt.x, -BB_HALF_X, BB_HALF_X), y: clamp(pt.y, -BB_HALF_Y, BB_HALF_Y) };
  } else {
    delete out.bbPassTarget;
  }
  /* THE NAMED PRESET, folded onto its closed set. ABSENT STAYS ABSENT rather than becoming the
     default id: absent is already the default at read time (`bbPassPoint`), and writing the id
     in here would put a field on the wire for every player who never opened the picker — the
     same reason `bbPassTarget` above is deleted rather than defaulted. An UNKNOWN id is a
     different case and is dropped, not kept: a build from a newer client naming a preset this
     one has never heard of must resolve to something, and the default is the only honest
     answer. */
  if (isBbPassPreset(raw.bbPassPreset)) out.bbPassPreset = raw.bbPassPreset;
  else delete out.bbPassPreset;

  const mech = coerceBbMech(raw);
  out.bbMech = mech;
  // A FIXED launcher mirrors as a DUMPER: the flat field is what an older peer or server reads,
  // and a dumper on the same edge is the nearest hardware it can name (turretless, turns to aim).
  // `ChainScoreMode` stays Chain Reaction's vocabulary that way, with no `fixed` in it.
  out.scoreMode = bbScoreModeMirror(mech.launcher.kind);
  out.shooterMount = mech.launcher.mount;
  out.shooterRear = mech.launcher.mount === 'back';
  /**
   * THE SETPOINT FLYWHEEL — the FIXED launcher's speed, and only its. Every other launcher solves
   * its own throw, so a `flywheel` left on a turret or a dumper (a build switched over in the
   * builder, a hand-edited save) is dropped rather than carried as hardware the robot does not
   * have. A fixed launcher WITHOUT one solves its hood and its speed per shot (`bbFixedSolved`),
   * which is what a standard robot is (`standardizeSpec` takes the wheel off it); this pass used to
   * put the kit's wheel on every fixed launcher, so nothing saved or recorded before 2026-12-25 reads
   * as one by accident. The shared pass in `coerceSpec` has already shaped whatever arrived
   * (`coerceFlywheel`); it is re-shaped here so a direct call cannot smuggle a malformed one, and
   * re-shaping is idempotent.
   */
  const fly = mech.launcher.kind === 'fixed' ? coerceFlywheel(raw.flywheel, !!raw.sandbox) : undefined;
  if (fly) {
    // ONE SETPOINT in this game: both kit robots run one, and the pad has no button left to step a
    // preset with (D-DOWN is unbound on purpose), so a presets wheel keeps its first speed
    out.flywheel = fly.mode === 'presets' ? { ...fly, mode: 'fixed', rpm: [fly.rpm[0]] } : fly;
  } else {
    delete out.flywheel;
  }
  // DECODE's launcher fields are not this game's (its hood is `bbMech.launcher.hoodDeg`)
  delete out.launcher;
  delete out.hoodDeg;

  // 0b) HEIGHT (3D physics, Day 1 seam — `docs/biobuzz/plan-3d.md`). Before the size, because how far an
  // intake folds in goes with how high the deck over it is (`legal.ts`). Present and finite ⇒ clamped to
  // `BB3_HEIGHT_MIN..MAX`, the builder slider's own range; anything else (absent, a string, NaN, Infinity off a spoofed
  // wire spec) is DROPPED rather than clamped to a boundary that would look like a deliberate
  // choice nobody made. The 2D pipeline never reads this field either way.
  //
  // SNAPPED TO THE DIAL'S 1-in STEP for the same reason the two sizes above are: a clamp is not
  // a repair for a value that is already in range, and a 15-digit height would print the same
  // way a 15-digit width did. Both bounds are whole inches, so rounding cannot leave the range.
  //
  // AN IMPORTED ROBOT'S HEIGHT IS ITS CAD's (`imported.heightIn`, the measured truth), rounded UP
  // onto the dial and clamped to its range — up, so the cap `bbMechEnvelopes`/the 3D bands are
  // built under never shaves the top off the model — and it declares NO stow height: the CAD is
  // the starting configuration, already inside R102's cube, so stowed and deployed are one height.
  // ITS FLOOR IS 12, not the dial's 14: 14 is what a standard robot needs under its launcher.
  if (out.imported && Number.isFinite(out.imported.heightIn)) {
    out.heightIn = clamp(Math.ceil(out.imported.heightIn), BB3_HEIGHT_MIN_PRE17, BB3_HEIGHT_MAX);
  } else if (typeof raw.heightIn === 'number' && Number.isFinite(raw.heightIn)) {
    out.heightIn = out.sandbox ? onDial(raw.heightIn, SANDBOX_LIMITS.heightIn, BB3_HEIGHT_MAX) : Math.round(clamp(raw.heightIn, BB3_HEIGHT_MIN, BB3_HEIGHT_MAX));
  } else {
    delete out.heightIn;
  }

  // 1) INTAKE MOUNT. Resolved through `bbIntakeMountOf` so the legacy `intakeSide` boolean
  // still migrates, then checked for BUILDABILITY: a mount whose sweepers cannot fit the
  // expansion prism is not a legal build, and the honest repair is to fall back to the single
  // front sweeper rather than to silently shrink a chassis the player sized on purpose.
  let mount = bbIntakeMountOf(out);
  if (!(BB_INTAKE_MOUNTS as readonly string[]).includes(mount)) mount = BB_DEFAULT_INTAKE_MOUNT;
  // ...a shorter reach first, so the mouths stay where the player put them, then the one front mouth
  const rampEdge = raw.bbMech?.intake?.rampEdge;
  let asked = rampEdge !== undefined && out.bbMech?.intake ? { ...out.bbMech, intake: { ...out.bbMech.intake, rampEdge } } : out.bbMech;
  const holds = (m: BbIntakeMount, intake: RobotSpec['intake']): boolean => bbMountFits({ ...out, bbMech: asked, intake, intakeMount: m }, m);
  if (!holds(mount, out.intake)) {
    if (holds(mount, 'sloped')) out.intake = 'sloped';
    else {
      mount = 'front';
      if (!holds(mount, out.intake)) out.intake = 'sloped';
      // ...and no chassis of any size holds a FLOWER ramp beside a double turret and a Box Tube: with the ramp on its way
      // down and the tube's arm out it is over R105's 24 in. The launcher and the tube stay, on a plain sweeper
      if (!out.imported && !holds(mount, 'sloped') && out.bbMech?.intake?.kind === 'ramp') {
        out.bbMech = { ...out.bbMech, intake: { ...out.bbMech.intake, kind: 'sweeper' } };
        asked = out.bbMech;
      }
    }
  }
  out.intakeMount = mount as BbIntakeMount;
  // MIRROR the deprecated boolean, so a spec routed through an older peer round-trips to the
  // nearest legal mount instead of resetting to the default.
  out.intakeSide = out.intakeMount === 'side';
  // THE RAMP'S OWN MOUTH, checked against the mount just resolved and dropped when it names none of
  // its mouths. Absent stays absent: a spec from before it existed has a ramp on both, and the live
  // default is `standardizeSpec`'s to write.
  if (rampEdge !== undefined && out.bbMech?.intake) {
    const intake: BbIntakeSpec = { ...out.bbMech.intake, rampEdge };
    if (bbRampEdgeOf({ ...out, bbMech: { ...out.bbMech, intake } })) out.bbMech = { ...out.bbMech, intake };
  }

  // 2) SIZE, from the resolved intake mount (which is why step 1 runs first).
  // LENGTH FIRST, then the width range read off the clamped length: which R105.A rectangle can
  // hold the build depends on it (`bbPrismLimits`).
  const lenLim = bbPrismLimits(out);
  // When a mount leaves nothing legal, `bbPrismLimits` reports max < min on purpose. Clamping
  // to an inverted range would produce the MAX (i.e. a robot smaller than the floor), so
  // widen to the floor.
  //
  // ⚠️ SNAPPED TO THE SLIDER'S GRID, NOT JUST CLAMPED TO IT (`bbSnapSize`, owner re-report
  // 2026-09-18). A clamp only touches a value that is OUT of range, so 16.331227996399747 —
  // which an older coercer wrote and a save still carries — sailed through every later pass and
  // the builder printed it. Snapping heals the stored spec on load, and it happens HERE rather
  // than in the builder so that what is sent, saved, simulated and keyed is the snapped number.
  const grid = out.sandbox ? SANDBOX_LIMITS.size.step : undefined;
  out.length = bbSnapSize(clampFinite(out.length, lenLim.minLength, Math.max(lenLim.minLength, lenLim.maxLength), base.length), grid);
  const size = bbPrismLimits(out);
  out.width = bbSnapSize(clampFinite(out.width, size.minWidth, Math.max(size.minWidth, size.maxWidth), base.width), grid);
  // ...AND ITS LAUNCHER AND BOX TUBE ON IT: each moves to the nearest cell it has a place in at this
  // size, and where there is none the chassis grows to the smallest that has one (`deck.ts`). Nothing
  // is ever taken off
  const fit = bbFitBuild(out);
  if (fit) {
    out.length = fit.length;
    out.width = fit.width;
    out.bbMech = fit.bbMech;
    out.shooterMount = fit.bbMech!.launcher.mount;
    out.shooterRear = out.shooterMount === 'back';
  }

  // 3) MASS, from the BUILD — a bare chassis per drivetrain plus every mechanism bolted to it
  // (`bbMassLimits`). R104 says there is NO ROBOT weight limit in BIOBUZZ, so this is the sim's
  // own model of what a given pile of hardware weighs and what that drivetrain can still move,
  // not a rules clamp.
  //
  // ⚠️ IT CLAMPS THE RAW MASS, NOT A CLAMPED ONE. `coerceSpec`'s own mass pass (`src/sim/spawn.ts`)
  // is skipped for this game and the raw field carried across instead, because the shared floor
  // prices in a DECODE shooter — it is ABOVE this model's floor for every drivetrain, so it would
  // raise a light BIOBUZZ build before this line ever saw it and a preset it moved would be a card
  // that never reads as selected.
  // `flywheelInertia` is a DECODE field. BIOBUZZ has no inertia, so it is pinned to 0 rather
  // than left as whatever the spec arrived with (DECODE's default seeds 0.4).
  out.flywheelInertia = 0;
  const mass = bbMassLimits(out);
  out.massLb = clampFinite(out.massLb, mass.min, mass.max, base.massLb);

  // 4) HOPPER, from the footprint and the launcher and the mount — so it runs last.
  out.ballStorage = Math.round(
    clampFinite(out.ballStorage, BB_STORAGE_MIN, bbStorageMax(out), base.ballStorage ?? BB_STORAGE_DEFAULT),
  );

  // 5) THE DECLARED STOW (R102, Day 3 — `docs/biobuzz/plan-3d.md` §3.3). A build taller than
  // R102's 18-in cube has to fold to start, and a spec MAY say what it folds to.
  //
  // ⚠️ **STRUCTURAL, BECAUSE `RobotSpec` HAS NO SUCH FIELD YET.** Declaring it is a
  // `src/types.ts` edit plus a carry-across in the shared `coerceSpec` (`src/sim/spawn.ts`) —
  // both outside this game's tree, so neither is done here. What IS done is the normalization,
  // so the field is already safe on the day it lands and so a value that reaches this coercer by
  // any other route (a hand-written spec, a smoke fixture, a scene) is normalized the same way:
  // clamped to `[BB3_HEIGHT_MIN, the DEPLOYED height]` — a robot cannot stow taller than it
  // stands — and DROPPED when it is absent or not a finite number.
  //
  // ⚠️ **IT IS NOT CLAMPED TO 18.** That would make `bbStowLegal` true by construction, i.e. a
  // rule that can never refuse anything. The coercer normalizes STRUCTURE; the RULE refuses, at
  // `GameSimModule.startLegal` (`sim.ts`), and the builder says so before a player ever readies
  // up. Clamping here is how a legality check quietly becomes a decoration.
  const stow = (out as { stowHeightIn?: unknown }).stowHeightIn;
  if (out.imported) {
    delete (out as { stowHeightIn?: number }).stowHeightIn;
  } else if (typeof stow === 'number' && Number.isFinite(stow)) {
    (out as { stowHeightIn?: number }).stowHeightIn = Math.round(
      clamp(stow, out.sandbox ? SANDBOX_LIMITS.heightIn.min : BB3_HEIGHT_MIN, bbDeployedHeightIn(out)),
    );
  } else {
    delete (out as { stowHeightIn?: number }).stowHeightIn;
  }

  // CR-ONLY FIELDS ARE STRIPPED, not carried. A spec that was a Chain Reaction build before
  // the player switched game arrives here with a catalyst mechanism and a ground clearance
  // BIOBUZZ has no mechanism for; leaving them on the spec means the wire, the snapshot and
  // the builder's summary all describe hardware this robot does not have. `chainIntake` is
  // WRITTEN by the shared pass on the way through, so it has to go too.
  delete out.chainIntake;
  delete out.catalystType;
  delete out.catalystMount;
  delete out.catalystSwing;
  delete out.catapultRange;
  delete out.catapultYaw;
  delete out.groundClearance;
  // a replay's label (`stampReplayRules`), never a robot's own
  delete out.bbLowDeck;

  // 6) THE INTAKE'S MOUNT, last, because the size, the height and every part on the chassis decide it. Kept only
  // where it is a real choice: one of the two, one that fits, and not what the build has without it
  const arm = raw.bbMech?.intake?.arm;
  if (BB_INTAKE_ARMS.includes(arm!) && arm !== bbAutoIntakeArm(out) && bbIntakeArmFits(out, arm!) && bbIntakeArmMatters(out)) {
    out.bbMech = { ...out.bbMech!, intake: { ...out.bbMech!.intake!, arm } };
  }

  // A REPLAY BEING STORED (`withoutFit`): what the search starts from stays as it was recorded, so that the
  // replay, fitted when it is played, comes out as the robot it would have been without the upload
  if (fitSkipped()) for (const k of ['length', 'width', 'massLb', 'ballStorage'] as const) out[k] = clampFinite(raw[k]!, 0, 150, out[k]!);
  return out;
}

/**
 * THE HEIGHTS A SPEC WAS RECORDED WITH, before `SIM_PATCH` 17 raised the dial's floor from 12 to 14:
 * `spec` is the coerced spec, `recorded` the one in the replay. Without it a 12 or 13 in robot would
 * replay as a 14 in one. An import's height is its CAD's and no floor moved.
 */
export function bbRecordedHeights(spec: RobotSpec, recorded: RobotSpec): RobotSpec {
  if (spec.imported) return spec;
  const out = { ...spec };
  const dial = (v: number, hi: number): number => Math.round(clamp(v, BB3_HEIGHT_MIN_PRE17, hi));
  if (Number.isFinite(recorded.heightIn)) out.heightIn = dial(recorded.heightIn!, BB3_HEIGHT_MAX);
  if (Number.isFinite(recorded.stowHeightIn)) out.stowHeightIn = dial(recorded.stowHeightIn!, bbDeployedHeightIn({ ...out, bbLowDeck: true }));
  return out;
}

/**
 * THE MECHANISM LOADOUT, normalized — step 0.
 *
 * ── THE LAUNCHER IS MANDATORY ───────────────────────────────────────────────
 * (Owner ruling 2026-09-12.) The order is fixed and every step is a fold, never a rejection:
 *   1. a spec with no container, or a stored `launcher: null` (an old launcher-less save),
 *      migrates from the flat `scoreMode`/`shooterMount` mirror (`bbLauncherOf`);
 *   2. a legacy `drum` becomes a `dumper` (`BB_LEGACY_SCORE_MODES`), then the enum check —
 *      both inside `bbLauncherOf`, so every fallback site applies the same map;
 *   3. the mount is enum-checked, and a TURRETLESS launcher's folds to an edge (its launch
 *      LINE spans a whole side); a DOUBLE turret's folds off `center`;
 *   4. the hood is clamped;
 *   5. a DOUBLE turret's NECTAR-turret cell (`mount2`) is resolved — never the POLLEN turret's
 *      cell or a neighbour of it — and every other kind carries no `mount2` at all;
 *   6. the Box Tube, which folds around BOTH turrets and never sits on `center`.
 *
 * An unknown archetype reads as a turret here, where it used to read as `base.scoreMode`: the
 * base is `BB_DEFAULT_SPEC` (the Sniper, a turret), so the answer is the same.
 *
 * ⚠️ `raw` IS THE CARRIED-ACROSS INPUT. `bbMech` only reaches this function because
 * `src/sim/spawn.ts`'s biobuzz arm copies it over first; if that line is ever removed this
 * silently falls back to the flat-field migration on every load.
 *
 * IDEMPOTENT: every branch resolves to a value that re-resolves to itself. `mount2` is a pure
 * function of (mount, want) that is chassis-independent, and `bbResolveLiftMount` is a pure
 * function of (want, blockers) whose output is by construction free.
 */
function coerceBbMech(raw: RobotSpec): BbMechSpec {
  const src = bbLauncherOf(raw, BB_HOOD_DEFAULT_DEG);
  const kind = src.kind; // already legacy-mapped and enum-checked by `bbLauncherOf`
  let mount = ((BB_MOUNT_POSITIONS as readonly string[]).includes(src.mount as string)
    ? src.mount
    : BB_DEFAULT_SHOOTER_MOUNT) as BbMountPos;
  if (!isTurreted(kind)) mount = bbShooterEdgeOf({ shooterMount: mount });
  if (kind === 'twinturret') mount = bbFoldTwinMount(mount);
  // the FIXED launcher's hood is real and has its own travel (`BB_FIXED_HOOD_*`); every other
  // kind keeps the dumper-era clamp it has always had, so a stored dumper or turret is untouched
  const hoodDeg =
    kind !== 'fixed'
      ? clampFinite(src.hoodDeg, BB_HOOD_MIN_DEG, BB_HOOD_MAX_DEG, BB_HOOD_DEFAULT_DEG)
      : raw.sandbox
        ? onDial(src.hoodDeg, SANDBOX_LIMITS.hood, BB_FIXED_HOOD_DEFAULT_DEG)
        : Math.round(clampFinite(src.hoodDeg, BB_FIXED_HOOD_MIN_DEG, BB_FIXED_HOOD_MAX_DEG, BB_FIXED_HOOD_DEFAULT_DEG));
  // Built without a `mount2` key for every kind but the double turret, so a stale one is dropped.
  const launcher: BbLauncherSpec =
    kind === 'twinturret'
      ? { kind, mount, mount2: bbResolveMount2(mount, src.mount2), hoodDeg }
      : { kind, mount, hoodDeg };

  // THE BOX TUBE. No legacy path — an absent container means no tube.
  const wantLift = bbLiftOf(raw);
  let lift: BbLiftSpec | null = null;
  if (wantLift) {
    const liftKind = (BB_LIFT_KINDS as readonly string[]).includes(wantLift.kind as string)
      ? wantLift.kind
      : BB_LIFT_KINDS[0];
    const liftMount = bbResolveLiftMount(
      BB_LIFT_POSITIONS.includes(wantLift.mount) ? wantLift.mount : BB_LIFT_POSITIONS[0],
      bbLauncherBlocker(launcher),
    );
    // `null` is "no free perimeter cell on this chassis". Dropping the tube is the honest
    // repair; stacking it on the launcher is not. A stored `maxZ` from the removed raise
    // mechanism is dropped by building the object fresh.
    if (liftMount) lift = { kind: liftKind as BbLiftSpec['kind'], mount: liftMount };
  }

  // THE INTAKE ARCHETYPE. Always written, so a container that arrived without one (every spec
  // saved before 2026-09-20) leaves here saying `sweeper` in as many words; an unknown kind from
  // a newer peer folds to the sweeper the same way (`bbIntakeKindOf`).
  //
  // ...and its FEED and OPPONENT-NECTAR choice (2026-10-24), each written ONLY when it differs
  // from what the build reads as without it — the launcher's old feed (`bbDefaultFeed`, read off
  // the launcher resolved ABOVE, so a launcher swap in the same edit is seen) and `none`. A spec
  // saved before they existed therefore coerces to the bytes it always did, and the resolvers
  // read the same answer either way. A double turret is `mixed` whatever was asked.
  const intake: BbIntakeSpec = { kind: bbIntakeKindOf(raw) };
  const wantFeed = raw.bbMech?.intake?.feed;
  const feed: BbIntakeFeed =
    kind === 'twinturret'
      ? 'mixed'
      : (BB_INTAKE_FEEDS as readonly string[]).includes(wantFeed as string)
        ? (wantFeed as BbIntakeFeed)
        : bbDefaultFeed(launcher);
  if (feed !== bbDefaultFeed(launcher)) intake.feed = feed;
  const wantReject = raw.bbMech?.intake?.reject;
  if (feed === 'mixed' && wantReject !== 'none' && (BB_NECTAR_REJECTS as readonly string[]).includes(wantReject as string)) {
    intake.reject = wantReject as BbNectarReject;
  }
  return { launcher, lift, intake };
}

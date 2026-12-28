import type { RobotSpec } from '../../types';
import type { BuilderPart } from '../module';
import { rangeFill } from '../../ui/rangeFill';
import { bbHoodTravel } from './robot';
import { FlywheelRows, HoodSlider } from '../../ui/LauncherRows';
import { SandboxShotRows, SandboxTurretRows } from '../../ui/SandboxRows';
import { DialField } from '../../ui/DialField';
import { SANDBOX_LIMITS } from '../../sim/sandboxLimits';
import {
  BB3_HEIGHT_MAX,
  BB3_HEIGHT_MIN,
  BB_HOOD_DEFAULT_DEG,
  BB_FIXED_FLY_DEFAULT,
  BB_FIXED_HOOD_DEFAULT_DEG,
  BB_FIXED_HOOD_MAX_DEG,
  BB_FIXED_HOOD_MIN_DEG,
  BB_SIZE_STEP,
  BB_MASS_STEP,
  BB_MASS_TWO_SIZE,
  BB_STORAGE_MIN,
  bbDeployedHeightIn,
  bbMountFits,
  bbTwoSizeMass,
} from './config';
import { bbPickCell, type BbPart } from './deck';
import { MOUNT_WORDS } from '../../ui/labelData';
import {
  BB_MOUNT_POSITIONS,
  BB_SCORE_MODES,
  BB_SHOOTER_EDGES,
  BB_INTAKE_MOUNTS,
  type BbEdge,
  type BbIntakeMount,
  type BbMountPos,
  type BbScoreMode,
  bbIntakeEdges,
  bbIntakeMountOf,
  mountsClash,
  occupiedCells,
} from './mounts';
import {
  BB_INTAKE_ARMS,
  BB_INTAKE_FEEDS,
  BB_INTAKE_KINDS,
  BB_LIFT_KINDS,
  BB_LIFT_POSITIONS,
  BB_NECTAR_REJECTS,
  type BbIntakeArm,
  type BbIntakeFeed,
  type BbIntakeKind,
  type BbIntakeSpec,
  type BbNectarReject,
  type BbLauncherSpec,
  type BbLiftKind,
  type BbLiftSpec,
  bbCellsAdjacent,
  bbFoldTwinMount,
  bbIntakeFeedOf,
  bbIntakeKindOf,
  bbLauncherBlocker,
  bbLauncherOf,
  bbLiftOf,
  bbNectarRejectOf,
  bbRampEdgeOf,
  bbResolveLiftMount,
  bbResolveMount2,
  bbScoreModeMirror,
} from './mechs';
import {
  BB_FEED_NOTE,
  BB_FEED_LABELS,
  BB_ARM_LABELS,
  BB_ARM_NO_FIT,
  BB_RAMP_BAR_BLURB,
  BB_REJECT_BLURBS,
  BB_REJECT_LABELS,
  BB_INTAKE_KIND_BLURBS,
  BB_INTAKE_LABELS,
  BB_INTAKE_MOUNT_LABELS,
  BB_MODE_BLURBS,
  BB_MODE_LABELS,
  BB_MOUNT_POS_LABELS,
  bbLiftKindLabel,
  BB_NO_FIT,
  type BbCellWhy,
} from './labels';
import { BB_MAX_MOTORS, BB_MAX_SERVOS, bbParts, bbPartsBlock, bbPartsCounted } from './hardware';
import { bbIntakeArmFits, bbIntakeArmMatters, bbIntakeFolds } from './intakeStage';
import { bbCoerceSpec, bbDials } from './robotConfig';

/**
 * The BIOBUZZ half of the My Robot builder — the `GameModule.Builder` slot.
 *
 * ── WHY THIS IS A MODULE SLOT AND NOT A BRANCH IN `Menu.tsx` ────────────────
 * `Menu.tsx` renders the builder for whichever game is loaded, and it used to do it with an
 * `isDecode ? … : …` down the middle of every block. A third game turns each of those into a
 * three-way and the file grows a season every year. So the per-game blocks move OUT: the host
 * renders the game-neutral chrome (name, team, drivetrain, RPM, the chassis colour row) OUTSIDE
 * the slot, and drops this component in for everything only BIOBUZZ knows about.
 *
 * ── WHAT IS IN HERE, AND WHY IT INCLUDES THE FRAME DIALS ───────────────────
 * FRAME, INTAKE, LAUNCHER and FLOWER SCORING. Every robot carries exactly one launcher (owner
 * ruling 2026-09-12) — a single turret, a double turret or a dumper — and may carry a Box Tube,
 * the only mechanism that scores a FLOWER (see `mechs.ts`). The frame sliders look shared, and
 * their fields are — but their RANGES are not: `bbDials` intersects the R102 expansion prism with
 * the mounted sweepers' reach, so a front+back sweeper genuinely has a shorter legal chassis
 * than a front one. A host rendering the dials from DECODE's limits would offer lengths the
 * coercer then claws back, which reads to the player as the slider snapping out from under them.
 *
 * ── ORDER ──────────────────────────────────────────────────────────────────
 * FRAME, INTAKE, LAUNCHER, FLOWER SCORING (owner, 2026-09-23 — it used to be frame LAST). The
 * mechanisms below the frame still clamp it (the launcher and the Box Tube set the mass floor,
 * the intake mount the size envelope and the hopper cap), so a pick further down can move a
 * frame slider above it. Where PASS throws lives in the Driving panel (`BiobuzzDrivingSlot`).
 *
 * Presentational and STATELESS: it renders `spec` and reports edits through `setSpec`. It does
 * NOT coerce — `coerceBiobuzzSpec` is the one chokepoint, and a component that clamped as well
 * would be a second opinion about what is legal. Where it greys a cell out, it asks the SAME
 * rules the coercer resolves with (`bbPickCell`, `bbMountFits`),
 * so the click and the coerced result agree before the round-trip.
 */
export interface BiobuzzBuilderProps {
  /** the spec being edited — already coerced by the host. */
  spec: RobotSpec;
  /** apply a partial edit. The host re-coerces and re-renders; this component does not. */
  setSpec(patch: Partial<RobotSpec>): void;
  /** the robot importer: no Length, Width, Mass or Height dials (they come from the CAD). The
   *  hopper stays: how many POLLEN the robot holds is not in a CAD file. */
  hideFrame?: boolean;
  /** a phone's tab: this block alone (FLOWER scoring goes with the shooter) */
  part?: BuilderPart;
}

/**
 * A DIAL'S VALUE, AT ITS OWN STEP'S PRECISION — the belt to `coerceBiobuzzSpec`'s braces.
 *
 * The coercer snaps every size onto its slider's grid, which is where the 15-digit width was
 * actually fixed (owner re-report, 2026-09-18). This is the second line of defence: a value that
 * reaches this component off-grid anyway — a hand-edited save, a spec from a peer running an
 * older coercer — prints as `16.3` rather than as `16.331227996399747`. A slider can never mean
 * more precision than one step, so printing more is never right.
 */
function dialText(v: number, step: number): string {
  const decimals = step >= 1 ? 0 : String(step).split('.')[1]?.length ?? 1;
  return v.toFixed(decimals);
}

/** the hood the sim gives this build when the player has not set one, in whole degrees */
function hoodTravelDeg(spec: RobotSpec): { min: number; max: number } {
  const { lo, hi } = bbHoodTravel(spec);
  return { min: Math.round((lo * 180) / Math.PI), max: Math.round((hi * 180) / Math.PI) };
}

/** why a whole kind of part cannot go on, which no chassis size changes */
const BB_NO_ROOM = 'Won’t fit';

/** what a chassis-map cell carries on top of its own name: the mechanism already bolted there. */
type BbCellMark = 'turret' | 'nectar' | 'dumper' | 'fixed' | 'tube';

/** a cell's mark in words, for its accessible name — the glyph itself is `aria-hidden`. */
const BB_CELL_MARK_NAMES: Record<BbCellMark, string> = {
  turret: 'turret',
  nectar: 'NECTAR turret',
  dumper: 'dumper',
  fixed: 'fixed shooter',
  tube: 'Box tube',
};

/**
 * ONE mounted mechanism, as a 16x16 glyph.
 *
 * NOSE-UP, like everything else that draws this robot: the top of a cell is the FRONT of the
 * chassis (`ROBOT_FRAME` in `RobotPreview.tsx`), so a turret's barrel points at the top of the
 * cell and a dumper's tray lies across the side it throws over. The shapes are the preview's,
 * cut down — a ring with a barrel, a tray on two arms, a nested three-section mast.
 */
function BbMountGlyph({ mark }: { mark: BbCellMark }) {
  const s = 'currentColor';
  return (
    <svg className="bb-cell-g" viewBox="0 0 16 16" aria-hidden="true">
      {mark === 'dumper' ? (
        <>
          <rect x="2" y="3" width="12" height="3" rx="1.2" fill={s} />
          <line x1="4" y1="6" x2="4" y2="12" stroke={s} strokeWidth="1.4" strokeLinecap="round" />
          <line x1="12" y1="6" x2="12" y2="12" stroke={s} strokeWidth="1.4" strokeLinecap="round" />
        </>
      ) : mark === 'fixed' ? (
        // the FIXED shooter: a flywheel head with its barrel out over the edge, and no ring
        <>
          <rect x="4" y="7" width="8" height="7" rx="1.2" fill="none" stroke={s} strokeWidth="1.5" />
          <line x1="8" y1="7" x2="8" y2="1.5" stroke={s} strokeWidth="1.8" strokeLinecap="round" />
        </>
      ) : mark === 'tube' ? (
        // the box-tube lift: three nested tubes, widest at the base, drawn as one stack
        <>
          <rect x="3" y="10.5" width="10" height="4.5" rx="0.8" fill="none" stroke={s} strokeWidth="1.5" />
          <rect x="5" y="6" width="6" height="4.5" fill="none" stroke={s} strokeWidth="1.4" />
          <rect x="6.5" y="1.5" width="3" height="4.5" fill={s} />
        </>
      ) : (
        <>
          <circle cx="8" cy="9" r="4.4" fill="none" stroke={s} strokeWidth="1.5" />
          {mark === 'nectar' ? <circle cx="8" cy="9" r="1.8" fill={s} /> : null}
          <line x1="8" y1="9" x2="8" y2="1.5" stroke={s} strokeWidth="1.8" strokeLinecap="round" />
        </>
      )}
    </svg>
  );
}

/**
 * THE CHASSIS MAP — where a mechanism is bolted, as a picture of the robot instead of a list of
 * nine words.
 *
 * ── WHY IT REPLACED THE 3x3 BUTTON GRID (owner, 2026-09-22) ─────────────────
 * The grid it replaces was already in map ORDER — `BB_MOUNT_POSITIONS` has been since Chain
 * Reaction — but nothing on screen said so. No frame around it, no front, and no sign of what
 * was already bolted to the robot, so nine cells reading `F·LEFT … B·RIGHT` were nine words you
 * had to hold the chassis in your head to read. Three things fix that and all three are here:
 * the cells sit INSIDE a chassis outline, the FRONT is named and marked at the top of it, and
 * every cell shows the mechanism sitting on it.
 *
 * ⚠️ FRONT IS UP AND THE ROBOT'S LEFT IS THE SCREEN'S LEFT — `BB_MOUNT_POSITIONS` order, the
 * same nose-up frame the 2D preview draws in (`ROBOT_FRAME`; CLAUDE.md Gotchas). A mirrored map
 * is invisible on a symmetric build and wrong on every asymmetric one.
 *
 * A cell this particular map cannot pick is still DRAWN, as inert frame. That is the context the
 * old grid had no way to show: a dumper spans a whole side, so the tube's map draws three
 * blocked cells for one launcher, and the corners of a dumper's own map are frame.
 */
function BbChassisMap({
  caption,
  mark,
  cells,
  at,
  marks,
  blocked,
  onPick,
}: {
  /** the map's LABEL — a `.ds-field` `.cap`, so it reads as the same kind of row as every other
   * pick on the screen. */
  caption: string;
  /** the glyph of the mechanism this map places, drawn in front of the caption. */
  mark?: BbCellMark;
  /** the positions this map can pick. Everything else is drawn as frame. */
  cells: readonly BbMountPos[];
  at: BbMountPos;
  /** what the OTHER mechanisms occupy, so a placement is made against the whole robot. */
  marks: Partial<Record<BbMountPos, BbCellMark>>;
  /** why this cell cannot take the mechanism, in its title and its accessible name. An ENABLED cell gets none */
  blocked?: (m: BbMountPos) => BbCellWhy | undefined;
  onPick(m: BbMountPos): void;
}) {
  return (
    <div className="ds-field">
      {/* the caption carries the SAME glyph the other map draws on this mechanism's cell, so two
          maps side by side (a double turret) say which is which without reading the words */}
      <span className="cap">
        <span className="bb-map-cap">
          {mark ? <BbMountGlyph mark={mark} /> : null}
          {caption}
        </span>
      </span>
      <div className="bb-map">
        <span className="bb-map-front">
          <svg className="bb-map-nose" viewBox="0 0 12 6" aria-hidden="true">
            <path
              d="M1 5 L6 1 L11 5"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          Front
        </span>
        <div className="bb-map-grid">
          {BB_MOUNT_POSITIONS.map((m) => {
            const mark = marks[m];
            const body = (
              <>
                {mark ? <BbMountGlyph mark={mark} /> : null}
                <span className="bb-cell-l">{BB_MOUNT_POS_LABELS[m]}</span>
              </>
            );
            if (!cells.includes(m)) {
              return (
                <span className="bb-cell dead" key={m}>
                  {body}
                </span>
              );
            }
            const why = blocked?.(m);
            const no = why && BB_NO_FIT[why];
            const on = at === m;
            return (
              <button
                key={m}
                type="button"
                className={`bb-cell${on ? ' on' : ''}`}
                disabled={no !== undefined}
                title={no}
                aria-pressed={on}
                aria-label={[MOUNT_WORDS[m], mark && BB_CELL_MARK_NAMES[mark], no].filter(Boolean).join(', ')}
                onClick={() => onPick(m)}
              >
                {body}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function BiobuzzBuilder({ spec, setSpec, hideFrame = false, part }: BiobuzzBuilderProps) {
  // THE TWO SLOTS, READ THROUGH THE CANONICAL RESOLVERS — never off the raw `scoreMode`/
  // `shooterMount`/`bbMech` fields directly, for the same reason `robot.ts` and `elements.ts`
  // don't either: `bbLauncherOf`/`bbLiftOf` are the ONE place "what launcher, and is there a
  // Box Tube" is decided, migration included.
  const launcher = bbLauncherOf(spec, BB_HOOD_DEFAULT_DEG);
  const lift = bbLiftOf(spec);
  const intakeKind = bbIntakeKindOf(spec);
  const feed = bbIntakeFeedOf(spec);
  const reject = bbNectarRejectOf(spec);
  const rampEdge = bbRampEdgeOf(spec);
  // (the player's own mount alone: with none, the next edit is read afresh by the size it leaves)
  const ownArm = spec.bbMech?.intake?.arm;
  const intake: BbIntakeSpec = { kind: intakeKind, feed, reject, ...(rampEdge ? { rampEdge } : {}), ...(ownArm ? { arm: ownArm } : {}) };
  const arm: BbIntakeArm = bbIntakeFolds(spec) ? 'folding' : 'fixed';
  const dials = bbDials(spec);
  const store = Math.min(spec.ballStorage ?? dials.storage.max, dials.storage.max);
  // THE HEIGHT, read through the resolver rather than off the raw field (same rule as the
  // launcher above) so an absent height shows the default.
  const deployed = bbDeployedHeightIn(spec);
  const used = bbParts(spec);
  // a sandbox robot types its numbers, over its own ranges
  const typed = !!spec.sandbox;

  // ── WHY EVERY EDIT RE-SENDS `scoreMode`/`shooterMount` ALONGSIDE `bbMech` ──────────────
  // The container is what `coerceBbMech` (`./coerce.ts`) resolves, and the two flat fields are
  // its MIRROR — the half the shared `coerceSpec` and an older peer that has never heard of
  // `bbMech` read. An edit that changed one without the other would hand the next coercion two
  // disagreeing answers about the same launcher. So every edit goes through `send`, which writes
  // both from the one launcher it is given. The NECTAR turret's cell and the Box Tube have no
  // flat field, so they live in the container alone.
  //
  // `nextIntake` DEFAULTS TO THE CURRENT INTAKE, not to the sweeper: a launcher or Box Tube edit
  // rebuilds `bbMech` from scratch (it is a container, not a set of independent fields), and
  // without this default every one of those edits would silently fold the intake back to the
  // sweeper on the next coercion (`coerceBbMech` reads `bbMech.intake` off exactly what is sent).
  // The RAMP'S SIDE rides along for the same reason. The FEED and the sorter are always sent EXPLICITLY, resolved, so a launcher swap keeps the
  // feed the player picked rather than the one the new launcher would imply; the coercer drops
  // whichever of the two is the default again.
  function send(next: BbLauncherSpec, nextLift: BbLiftSpec | null, nextIntake: BbIntakeSpec = intake) {
    setSpec({
      scoreMode: bbScoreModeMirror(next.kind),
      shooterMount: next.mount,
      bbMech: { launcher: next, lift: nextLift, intake: nextIntake },
    });
  }

  /** INTAKE pick. The launcher and the Box Tube survive the swap — same reasoning as `pickLift`
   * keeping the launcher, the other way round — and so do the feed and the sorter. */
  function pickIntake(kind: BbIntakeKind) {
    send(launcher, lift, { ...intake, kind });
  }

  /** FEED pick: what the intake is sized for. A double turret is always POLLEN + NECTAR, so its
   * POLLEN-only button is disabled rather than offered and then undone by the coercer. */
  function pickFeed(next: BbIntakeFeed) {
    send(launcher, lift, { ...intake, feed: next });
  }

  /** SORTER pick: what a POLLEN + NECTAR intake does with the opponent's NECTAR. */
  function pickReject(next: BbNectarReject) {
    send(launcher, lift, { ...intake, reject: next });
  }

  /** RAMP SIDE pick, on a ramp robot that takes in at two ends. */
  function pickRampEdge(rampEdge: BbEdge) {
    send(launcher, lift, { ...intake, rampEdge });
  }

  /** INTAKE ARM pick: bolted on, or folding. The coercer drops it where it is what the size gives anyway. */
  function pickArm(next: BbIntakeArm) {
    send(launcher, lift, { ...intake, arm: next });
  }

  /** LAUNCHER pick. The mount and hood survive the swap. A corner a turret was bolted to folds
   * to its nearest edge for a dumper on the next coercion. A DOUBLE turret cannot use `center`,
   * so its POLLEN turret folds off it here, and its NECTAR turret is placed at once, so the second
   * map below opens already agreeing with the coercer. */
  function pickLauncher(kind: BbScoreMode) {
    send(newLauncher(kind), lift);
  }

  /** ONE CELL PICKED for one mechanism: the others give way as little as they have to (`bbPickCell`, the
   * same rules the coercer resolves with), so no cell that is offered is undone on the way back. */
  function pickCell(part: BbPart, m: BbMountPos) {
    const got = spec.imported ? null : bbPickCell(spec, part, m);
    if (got && 'mech' in got && got.mech) send(got.mech.launcher, got.mech.lift ?? null);
    else if (part === 'lift') send(launcher, lift && { ...lift, mount: m });
    else if (part === 'launcher2') send({ ...launcher, mount2: m }, lift);
    else send(launcher.kind === 'twinturret' ? { ...launcher, mount: m, mount2: bbResolveMount2(m, launcher.mount2) } : { ...launcher, mount: m }, lift);
  }
  /** why `part` cannot be at cell `m`, or undefined where it can (`bbPickCell`). An import's parts are where
   * they were placed on its CAD, so only a cell another one is on is taken there. */
  function noCell(part: BbPart, m: BbMountPos): BbCellWhy | undefined {
    if (part !== 'lift' && launcher.kind === 'twinturret' && m === 'center') return 'middle';
    if (spec.imported) {
      const taken = part === 'lift' ? m !== lift?.mount && blockers.some((b) => mountsClash({ pos: m, spansEdge: false }, b)) : launcher.kind === 'twinturret' && bbCellsAdjacent(m, part === 'launcher' ? mount2 : launcher.mount);
      return taken ? (part === 'lift' ? 'launcher' : 'twin') : undefined;
    }
    const got = bbPickCell(spec, part, m);
    return 'why' in got ? got.why : undefined;
  }
  /** can the robot be built with this change, on a chassis of any size? */
  const holds = (next: { launcher?: BbLauncherSpec; lift?: BbLiftSpec | null; mount?: BbIntakeMount }): boolean => {
    const intakeMount = next.mount ?? bbIntakeMountOf(spec);
    return !!spec.imported || bbMountFits({ ...spec, intakeMount, bbMech: { ...spec.bbMech, launcher: next.launcher ?? launcher, lift: next.lift === undefined ? lift : next.lift } }, intakeMount);
  };
  /** why this change cannot be made: too many motors or servos, or no chassis it fits on */
  const noPick = (next: { launcher?: BbLauncherSpec; lift?: BbLiftSpec | null; mount?: BbIntakeMount; kind?: BbIntakeKind }): string | undefined => {
    if (!holds(next)) return BB_NO_ROOM;
    const l = next.launcher ?? launcher;
    return bbPartsBlock(
      { ...spec, scoreMode: bbScoreModeMirror(l.kind), shooterMount: l.mount, intakeMount: next.mount ?? bbIntakeMountOf(spec), bbMech: { launcher: l, lift: next.lift === undefined ? lift : next.lift, intake: { ...intake, kind: next.kind ?? intakeKind } } },
      bbCoerceSpec,
    );
  };
  const twinAt = bbFoldTwinMount(launcher.mount);
  const newLauncher = (kind: BbScoreMode): BbLauncherSpec =>
    kind === 'twinturret' ? { kind, mount: twinAt, mount2: bbResolveMount2(twinAt, launcher.mount2), hoodDeg: launcher.hoodDeg } : { kind, mount: launcher.mount, hoodDeg: launcher.hoodDeg };

  /** BOX TUBE pick: none, or a tube. A new tube starts at the back when that is free, else at
   * the first free perimeter cell — the same fallback `coerceBbMech` itself uses. Re-picking the
   * tube you have keeps its cell. */
  function pickLift(kind: BbLiftKind | null) {
    if (kind === null) {
      send(launcher, null);
      return;
    }
    const mount = bbResolveLiftMount('back', bbLauncherBlocker(launcher)) ?? 'back';
    send(launcher, lift ?? { kind, mount });
  }

  /** a size dial steps over the few sizes in its range the robot cannot be (how far an intake folds in goes with
   *  the size), so a key press on one never sticks */
  function setSize(k: 'length' | 'width', v: number) {
    const way = v < spec[k] ? -1 : 1;
    let to = v;
    if (!typed) while (to >= dials[k].min && to <= dials[k].max && bbCoerceSpec({ ...spec, [k]: to })[k] !== to) to += way * BB_SIZE_STEP;
    setSpec({ [k]: to >= dials[k].min && to <= dials[k].max ? to : v });
  }

  const blockers = bbLauncherBlocker(launcher);
  // WHAT IS ALREADY ON THE CHASSIS, for the maps below. Each map draws the OTHER mechanisms so a
  // placement is made against the whole robot rather than against nine bare words.
  // A dumper spans its whole side (`occupiedCells`), which is why this is a set of cells and not
  // one cell: the tube's map has to show all three as taken, and it is the same expansion
  // `bbResolveLiftMount` folds around.
  const launcherMarks: Partial<Record<BbMountPos, BbCellMark>> = {};
  for (const c of occupiedCells(launcher.mount, launcher.kind === 'dumper')) {
    launcherMarks[c] = launcher.kind === 'dumper' ? 'dumper' : launcher.kind === 'fixed' ? 'fixed' : 'turret';
  }
  if (launcher.kind === 'twinturret' && launcher.mount2) launcherMarks[launcher.mount2] = 'nectar';
  const tubeMarks: Partial<Record<BbMountPos, BbCellMark>> = lift ? { [lift.mount]: 'tube' } : {};
  const mount2 = launcher.mount2 ?? bbResolveMount2(launcher.mount, undefined);
  // ONE HEAD FOR BOTH ELEMENTS weighs more: shown on the feed that asks for it and beside the mass
  const twoSize = bbTwoSizeMass(spec);
  const oneHead = !spec.sandbox && !spec.imported && (launcher.kind === 'turret' || launcher.kind === 'fixed');

  return (
    <>
      {(!part || part === 'frame') && (
        <>
      {/* ---- FRAME: first, and re-clamped live by the mechanism blocks below it ---- */}
      <h3 className="ds-subh">Frame</h3>
      <div className="ds-fields">
        {!hideFrame && (
          <>
          <DialField
            label="Length"
            value={spec.length}
            range={{ ...dials.length, step: typed ? SANDBOX_LIMITS.size.step : BB_SIZE_STEP }}
            unit="in"
            spoken="inches"
            show={`${dialText(spec.length, BB_SIZE_STEP)}"`}
            typed={typed}
            onChange={(length) => setSize('length', length)}
          />
          <DialField
            label="Width"
            value={spec.width}
            range={{ ...dials.width, step: typed ? SANDBOX_LIMITS.size.step : BB_SIZE_STEP }}
            unit="in"
            spoken="inches"
            show={`${dialText(spec.width, BB_SIZE_STEP)}"`}
            typed={typed}
            onChange={(width) => setSize('width', width)}
          />
          <DialField
            label="Mass"
            value={spec.massLb}
            range={{ ...dials.mass, step: typed ? SANDBOX_LIMITS.massLb.step : BB_MASS_STEP }}
            unit="lb"
            spoken="pounds"
            show={`${dialText(spec.massLb, BB_MASS_STEP)} lb${twoSize ? ` (shooter +${twoSize})` : ''}`}
            typed={typed}
            onChange={(massLb) => setSpec({ massLb })}
          />
          </>
        )}
        {/* HOPPER sits with the FRAME, under the dimensions, because that is what sets it: the
            cap is footprint × archetype × intake mount (`bbStorageMax`), clamped to the owner's
            4-element cap (2026-09-12).
            Full-width on its own row deliberately — a fourth 140px column would orphan-wrap.
            POLLEN, not "balls": it is the word on the field. */}
        <label className="ds-field wide">
          <span className="cap">
            Hopper{' '}
            <span className="val">
              {store} / {dials.storage.max} pollen
            </span>
          </span>
          <input
            className="ds-range"
            type="range"
            min={BB_STORAGE_MIN}
            max={dials.storage.max}
            step={1}
            value={store}
            aria-valuetext={`${store} of ${dials.storage.max} pollen`}
            style={rangeFill(store, BB_STORAGE_MIN, dials.storage.max)}
            onChange={(e) => setSpec({ ballStorage: Number(e.target.value) })}
          />
        </label>
        {/* HEIGHT, the robot's TOTAL height — the third chassis dimension (the 3D chassis
            collider is capped at it). It sits with LENGTH and WIDTH because it is the same kind
            of number. It stops at `BB3_HEIGHT_MAX` (18), R102's starting cube, so no build has
            to fold to start and there is no stow height to declare. */}
        {!hideFrame && (
          <DialField
            label="Height"
            value={deployed}
            range={typed ? SANDBOX_LIMITS.heightIn : { min: BB3_HEIGHT_MIN, max: BB3_HEIGHT_MAX, step: 1 }}
            unit="in"
            spoken="inches"
            show={`${dialText(deployed, 1)}"`}
            typed={typed}
            onChange={(heightIn) => setSpec({ heightIn })}
          />
        )}
        {/* R503, the one limit nothing on the robot shows */}
        {bbPartsCounted(spec) &&
          ([['Motors', used.motors, BB_MAX_MOTORS], ['Servos', used.servos, BB_MAX_SERVOS]] as const).map(([label, n, most]) => (
            <p key={label} className="ds-field">
              <span className="cap">
                {label}{' '}
                <span className="val">
                  {n} / {most}
                </span>
              </span>
            </p>
          ))}
      </div>
        </>
      )}

      {(!part || part === 'intake') && (
        <>
      {/* ---- INTAKE ---- */}
      <h3 className="ds-subh">Intake</h3>
      {/* THREE cards, same anatomy as the launcher picker below: every build carries an intake,
          so there is no "none" to offer. All three take a ground POLLEN identically; the blurb
          says the one thing that actually differs — whether it reaches into a FLOWER. */}
      <div className="ds-opts card4">
        {BB_INTAKE_KINDS.map((k) => {
          const no = noPick({ kind: k });
          return (
            <button key={k} className={`ds-opt ${intakeKind === k ? 'on' : ''}`} aria-pressed={intakeKind === k} disabled={!!no} onClick={() => pickIntake(k)}>
              <span className="ot">{BB_INTAKE_LABELS[k]}</span>
              <span className="od">{no ?? BB_INTAKE_KIND_BLURBS[k]}</span>
            </button>
          );
        })}
      </div>
      {/* WHAT IT TAKES — its own choice since 2026-10-24 (it used to follow the launcher). Two
          cards, and the blurb names the cost of the second: a roller cannot see colour. */}
      <div className="ds-opts two">
        {BB_INTAKE_FEEDS.map((f) => {
          const locked = f === 'pollen' && launcher.kind === 'twinturret';
          return (
            <button
              key={f}
              className={`ds-opt ${feed === f ? 'on' : ''}`}
              aria-pressed={feed === f}
              disabled={locked}
              onClick={() => pickFeed(f)}
            >
              <span className="ot">{BB_FEED_LABELS[f]}</span>
              {f === 'mixed' && <span className="od">{oneHead ? `${BB_FEED_NOTE}, +${BB_MASS_TWO_SIZE} lb` : BB_FEED_NOTE}</span>}
            </button>
          );
        })}
      </div>
      {/* ...AND WHAT IT DOES WITH THE OPPONENT'S NECTAR, offered only when it can take one. A ramp
          is its own NECTAR bar (`bbHasRampBar`), so it is offered the other three; a
          `bar` it was saved with does what `none` does there, and shows as `none`. */}
      {feed === 'mixed' && (
        <div className="ds-opts card4">
          {BB_NECTAR_REJECTS.filter((k) => !(intakeKind === 'ramp' && k === 'bar')).map((k) => {
            const on = (intakeKind === 'ramp' && reject === 'bar' ? 'none' : reject) === k;
            return (
              <button key={k} className={`ds-opt ${on ? 'on' : ''}`} aria-pressed={on} onClick={() => pickReject(k)}>
                <span className="ot">{BB_REJECT_LABELS[k]}</span>
                <span className="od">{intakeKind === 'ramp' && k === 'none' ? BB_RAMP_BAR_BLURB : BB_REJECT_BLURBS[k]}</span>
              </button>
            );
          })}
        </div>
      )}
      <div className="ds-opts four">
        {BB_INTAKE_MOUNTS.map((m) => (
          <button
            key={m}
            className={`ds-opt mini ${bbIntakeMountOf(spec) === m ? 'on' : ''}`}
            aria-pressed={bbIntakeMountOf(spec) === m}
            disabled={!!noPick({ mount: m })}
            title={noPick({ mount: m })}
            onClick={() => setSpec({ intakeMount: m })}
          >
            <span className="ot">{BB_INTAKE_MOUNT_LABELS[m]}</span>
          </button>
        ))}
      </div>
      {/* ONE FLOWER RAMP A ROBOT. Where it takes in at two ends, which end the ramp is on */}
      {intakeKind === 'ramp' && !spec.imported && bbIntakeEdges(bbIntakeMountOf(spec)).length > 1 && (
        <div className="ds-field">
          <span className="cap">Flower ramp</span>
          <div className="ds-opts two">
            {bbIntakeEdges(bbIntakeMountOf(spec)).map((e) => (
              <button
                key={e}
                className={`ds-opt mini ${rampEdge === e ? 'on' : ''}`}
                aria-pressed={rampEdge === e}
                onClick={() => pickRampEdge(e)}
              >
                <span className="ot">{BB_MOUNT_POS_LABELS[e]}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      {/* DOES IT FOLD AND LIFT, or is it bolted on? The answer the robot has, picked or its size's own */}
      {bbIntakeArmMatters(spec) && (
        <div className="ds-field">
          <span className="cap">Intake arm</span>
          <div className="ds-opts two">
            {BB_INTAKE_ARMS.map((k) => {
              const fits = bbIntakeArmFits(spec, k);
              return (
                <button key={k} className={`ds-opt ${arm === k ? 'on' : ''}`} aria-pressed={arm === k} disabled={!fits} onClick={() => pickArm(k)}>
                  <span className="ot">{BB_ARM_LABELS[k]}</span>
                  {!fits && <span className="od">{BB_ARM_NO_FIT[k]}</span>}
                </button>
              );
            })}
          </div>
        </div>
      )}
        </>
      )}

      {(!part || part === 'shooter') && (
        <>
      {/* ---- LAUNCHER ---- */}
      <h3 className="ds-subh">Launcher</h3>
      {/* THREE cards: a launcher is mandatory, so there is no "none" to offer. `card4`, not
          `three`: a fixed three-up squeezed each blurb to one word a line on a phone. */}
      <div className="ds-opts card4">
        {BB_SCORE_MODES.map((m) => {
          const no = noPick({ launcher: newLauncher(m) });
          return (
            <button key={m} className={`ds-opt ${launcher.kind === m ? 'on' : ''}`} aria-pressed={launcher.kind === m} disabled={!!no} onClick={() => pickLauncher(m)}>
              <span className="ot">{BB_MODE_LABELS[m]}</span>
              <span className="od">{no ?? BB_MODE_BLURBS[m]}</span>
            </button>
          );
        })}
      </div>
      {/* The mount means a different thing per launcher, so it is a different picker.
          SINGLE TURRET: where the turret is BOLTED. It aims itself, so this is a position, not
          a facing. Nine positions laid out as a 3x3 map of the chassis (front row on top).
          DOUBLE TURRET: two such maps, one per turret. Picking a cell for one moves the other when
          the two would not fit.
          DUMPER: which chassis EDGE it throws over — four sides, since the launch line spans a
          whole side.

          A CELL IS OFFERED WHERE THE PART IS HELD UP (`deck.ts`): its whole ring, or its feet, on
          the deck of this size. The rest are greyed, and speak for themselves. */}
      {launcher.kind === 'turret' && (
        <BbChassisMap
          caption="Turret position"
          cells={BB_MOUNT_POSITIONS}
          at={launcher.mount}
          marks={tubeMarks}
          blocked={(m) => noCell('launcher', m)}
          onPick={(m) => pickCell('launcher', m)}
        />
      )}
      {launcher.kind === 'twinturret' && (
        // SIDE BY SIDE in a `.ds-fields` row, not stacked: the two turrets are picked against
        // each other, and stacked they were two
        // screens apart on a narrow build column.
        <div className="ds-fields">
          <BbChassisMap
            caption="POLLEN turret"
            mark="turret"
            cells={BB_MOUNT_POSITIONS}
            at={launcher.mount}
            marks={{ ...tubeMarks, [mount2]: 'nectar' }}
            blocked={(m) => noCell('launcher', m)}
            onPick={(m) => pickCell('launcher', m)}
          />
          <BbChassisMap
            caption="NECTAR turret"
            mark="nectar"
            cells={BB_MOUNT_POSITIONS}
            at={mount2}
            marks={{ ...tubeMarks, [launcher.mount]: 'turret' }}
            blocked={(m) => noCell('launcher2', m)}
            onPick={(m) => pickCell('launcher2', m)}
          />
        </div>
      )}
      {launcher.kind === 'fixed' && (
        // a FIXED shooter faces out of one EDGE, like a dumper — but it is one head on that edge's
        // middle cell, so the corners beside it stay free for a Box Tube
        <BbChassisMap
          caption="Firing edge"
          mark="fixed"
          cells={BB_SHOOTER_EDGES}
          at={launcher.mount}
          marks={tubeMarks}
          blocked={(m) => noCell('launcher', m)}
          onPick={(m) => pickCell('launcher', m)}
        />
      )}
      {/* A STANDARD ROBOT'S LAUNCHER HAS NOTHING TO TUNE: its hood and its speed follow the shot. A
          sandbox robot has its spin, its hood, its turret's stops and its wheel; an import, a wheel held
          at one speed and an angle */}
      {spec.sandbox && (launcher.kind === 'turret' || launcher.kind === 'twinturret') && <SandboxTurretRows spec={spec} setSpec={setSpec} />}
      {spec.sandbox && launcher.kind !== 'dumper' && (
        <SandboxShotRows
          spec={spec}
          setSpec={setSpec}
          travel={hoodTravelDeg(spec)}
          oneAngle={BB_FIXED_HOOD_DEFAULT_DEG}
        />
      )}
      {spec.sandbox && launcher.kind === 'fixed' && (
        <FlywheelRows spec={spec} setSpec={setSpec} allowAuto allowPresets={false} defaultRpm={BB_FIXED_FLY_DEFAULT.rpm[0]} />
      )}
      {launcher.kind === 'fixed' && spec.imported && (
        <>
          <FlywheelRows spec={spec} setSpec={setSpec} allowAuto allowPresets={false} defaultRpm={BB_FIXED_FLY_DEFAULT.rpm[0]} />
          {spec.flywheel && (
            <HoodSlider
              value={launcher.hoodDeg}
              min={BB_FIXED_HOOD_MIN_DEG}
              max={BB_FIXED_HOOD_MAX_DEG}
              onChange={(hoodDeg) => send({ ...launcher, hoodDeg }, lift)}
            />
          )}
        </>
      )}
      {launcher.kind === 'dumper' && (
        // FOUR targets on the same nine-cell chassis. The corners and the centre are drawn as
        // frame rather than left out: a dumper's launch line spans a whole side, so a corner is
        // not a place it can be built, and showing the frame is what says so.
        <BbChassisMap
          caption="Firing edge"
          cells={BB_SHOOTER_EDGES}
          at={launcher.mount}
          marks={tubeMarks}
          blocked={(m) => noCell('launcher', m)}
          onPick={(m) => pickCell('launcher', m)}
        />
      )}
      {/* NO ELEVATION DIAL FOR EITHER. A turret solves its own elevation per shot, and a dumper
          lobs each dump for its distance (owner, 2026-09-13 — `bbLobThrow`), so a Hood slider
          would offer a control the sim never reads. */}

      {/* ---- FLOWER SCORING: the Box Tube ---- */}
      <h3 className="ds-subh">Flower scoring</h3>
      {/* label-only, so `mini` chips — the same size as every other label-only pick in the builder */}
      <div className="ds-opts two">
        <button className={`ds-opt mini ${lift === null ? 'on' : ''}`} aria-pressed={lift === null} onClick={() => pickLift(null)}>
          <span className="ot">None</span>
        </button>
        {BB_LIFT_KINDS.map((k) => (
          <button
            key={k}
            className={`ds-opt mini ${lift?.kind === k ? 'on' : ''}`}
            aria-pressed={lift?.kind === k}
            disabled={!!noPick({ lift: { kind: k, mount: 'back' } })}
            title={noPick({ lift: { kind: k, mount: 'back' } })}
            onClick={() => pickLift(k)}>
            <span className="ot">{bbLiftKindLabel(k)}</span>
          </button>
        ))}
      </div>
      {lift && (
        /* The same chassis map. A tube and a launcher both sit ABOVE the deck, so this one CAN
           clash with the launcher — both turrets of a double turret, or a dumper's whole edge
           (`bbLauncherBlocker`), which is why the map draws where the launcher is. The centre is
           frame, never a target: the placement point has to sit past a chassis edge to reach a
           FLOWER. No height dial — a tube places at a point. */
        <BbChassisMap
          caption="Tube position"
          cells={BB_LIFT_POSITIONS}
          at={lift.mount}
          marks={launcherMarks}
          blocked={(m) => noCell('lift', m)}
          onPick={(m) => pickCell('lift', m)}
        />
      )}
        </>
      )}
    </>
  );
}

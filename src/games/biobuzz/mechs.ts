import type { Alliance, RobotSpec } from '../../types';
import {
  BB_MOUNT_POSITIONS,
  BB_SCORE_MODES,
  type BbEdge,
  type BbMountPos,
  type BbScoreMode,
  bbIntakeEdges,
  bbIntakeMountOf,
  bbShooterMountOf,
  isEdgePos,
  isTurreted,
  mountsClash,
  occupiedCells,
} from './mounts';

/**
 * BIOBUZZ MECHANISM COMPOSITION — the vocabulary, and the rule for who gets which cell.
 *
 * ── WHAT THIS REPLACES ──────────────────────────────────────────────────────
 * A BIOBUZZ robot used to have exactly ONE mechanism, spelled through two SHARED fields
 * (`scoreMode` + `shooterMount`) that Chain Reaction owns the names of. That shape cannot say
 * two true things about this game's real robots:
 *
 *  1. **"This robot has TWO mechanisms."** A launcher AND a Box Tube is a coherent, buildable
 *     robot: the launcher scores the HIVE and the tube places into a FLOWER (nothing launched
 *     ever enters a FLOWER).
 *  2. **"This launcher has two turrets."** A double turret's NECTAR turret needs its own cell.
 *
 * (A launcher-less build was a case once. The owner ruled on 2026-09-12 that a launcher is
 * MANDATORY, so a stored `launcher: null` is no longer a loadout: it migrates from the flat
 * `scoreMode`/`shooterMount` mirror exactly like an absent container.)
 *
 * ── WHY ONE CONTAINER FIELD AND NOT TWO ─────────────────────────────────────
 * `RobotSpec.bbMech?: { launcher: …; lift: … | null }`, not `bbLauncher?` + `bbLift?`.
 * `bbMech === undefined` means "a spec written before this existed — migrate it from
 * `scoreMode`". It is also ONE carry-across line in
 * `src/sim/spawn.ts`, ONE key in smoke's `specKey`, and ONE blob on the wire.
 *
 * ── THIS FILE IS A LEAF ─────────────────────────────────────────────────────
 * It imports `../../types` and `./mounts` and nothing else, exactly like `mounts.ts` — because
 * `coerce.ts` needs it, and `coerce.ts` is a dependency of `src/sim/spawn.ts`'s `coerceSpec`.
 * An import here that reaches the spawn chokepoint is a module-eval cycle. TUNABLE NUMBERS
 * therefore live in `config.ts` (the repo's convention) and reach this file as arguments; what
 * lives HERE is the vocabulary, the defaults and the resolution rules — the same split
 * `mounts.ts` already makes by holding `BB_DEFAULT_INTAKE_MOUNT` but no geometry.
 */

// ─────────────────────────────────────────────────────────────────────────────
// THE VOCABULARY
// ─────────────────────────────────────────────────────────────────────────────

/**
 * LIFT archetypes. One today — the BOX TUBE (internal kind `vslide`, kept so every stored spec
 * still resolves), the mechanism that PLACES an element into a FLOWER rather than launching it.
 * It has no height dial and no raise travel: placement is a proximity action at
 * `bbPlacePointLocal` (`robot.ts`). An enum rather than a `hasLift` boolean so a second kind is
 * an added union member instead of a second `RobotSpec` field.
 */
export const BB_LIFT_KINDS = ['vslide'] as const;
export type BbLiftKind = (typeof BB_LIFT_KINDS)[number];

/** THE LAUNCHER SLOT. MANDATORY (owner ruling 2026-09-12): every BIOBUZZ build carries one. */
export interface BbLauncherSpec {
  kind: BbScoreMode;
  /** where it is bolted. A TURRET may sit at any of the nine positions (it aims itself, so the
   * mount is an origin, not a facing); a TURRETLESS launcher (the dumper) fires along a LINE
   * spanning a chassis side, so the coercer folds it to one of the four edges. For a DOUBLE
   * turret this is the POLLEN turret. */
  mount: BbMountPos;
  /** the NECTAR turret of a DOUBLE turret (`twinturret`) — the second, individual turret. Only
   * ever present for that kind: the coercer defaults it to the first cell ≠ `mount` (in
   * `BB_MOUNT_POSITIONS` order) and deletes it for every other kind. */
  mount2?: BbMountPos;
  /** the HOOD angle in DEGREES above level that a TURRETLESS launcher throws at. A fixed hood
   * is real hardware. A TURRETED launcher ignores it and solves its own elevation per shot, and a
   * DUMPER ignores it too (it lobs, `bbLobThrow`); the FIXED launcher throws at exactly this. */
  hoodDeg: number;
}

/** THE LIFT SLOT — the Box Tube. No height: it places at a point, it does not raise. */
export interface BbLiftSpec {
  kind: BbLiftKind;
  /** where the tube is bolted — one of the EIGHT perimeter cells of the nine-cell map (never
   * `center`: the placement point has to sit past a chassis edge to reach a FLOWER). */
  mount: BbMountPos;
}

/**
 * INTAKE archetypes (owner, 2026-09-20: "intaking from the flower should now only be done if it
 * is physically possible"). All three carry the same over-the-bumper SWEEPER on the mounted
 * edge(s) — `bbMouths`, `bbFootprint`, `bbRobotSolids` and the 3D chassis compound are archetype-
 * blind, so a ground POLLEN is taken the same way by every build. What differs is whether the
 * hardware can reach a POLLEN sitting at the bottom of a FLOWER, which the sweeper cannot: its
 * roller rides at ~4.5 in and the retrieval opening is 0.354 … 3.904 in tall with the POLLEN a
 * full inch back inside it (`BB_FLOWER_REACH` in `config.ts` carries the numbers).
 *
 *   `sweeper`      the roller alone. Ground only; never reaches the opening.
 *   `siderollers`  two low vertical-axis compliant wheels either side of the mouth centreline,
 *                  standing past the roller line into the opening — they straddle the POLLEN.
 *   `ramp`         the sweeper plus a deployable U-frame ramp (`bbRamp` command, a toggle) that
 *                  drops forward off a pivot on the chassis and wedges under the POLLEN. Folded,
 *                  it stands vertical round the roller and reaches nothing.
 *
 * An enum for the same reason `BB_LIFT_KINDS` is: a fourth archetype is a union member, not a
 * boolean. The DECODE-shared `spec.intake` (sloped/vector/triangle) still picks the REACH the
 * sweeper sticks out (`bbIntakeReach`) and nothing else.
 */
export const BB_INTAKE_KINDS = ['sweeper', 'siderollers', 'ramp'] as const;
export type BbIntakeKind = (typeof BB_INTAKE_KINDS)[number];

/**
 * WHAT AN INTAKE IS SIZED FOR — a choice of its own since 2026-10-24 (owner: "intake type
 * (pollen only vs nectar and pollen) selection needs to be a separate thing"). It used to be a
 * side effect of the LAUNCHER (`bbCarriesNectar` read the launcher kind: a single turret fed
 * POLLEN only), and the owner's ruling that a single turret can fire NECTAR too is what split it.
 *
 *   `pollen`  the roller gap and the throat are sized for a 2.8-in POLLEN. A 3.6-in NECTAR does
 *             not fit through, so it is refused — any NECTAR, either colour.
 *   `mixed`   sized for a NECTAR, which a POLLEN passes too. ⚠️ AN INTAKE CANNOT TELL COLOURS
 *             APART: a `mixed` intake takes the OPPONENT's NECTAR as readily as its own, and
 *             holding one is G408 (`penalties.ts`). What the robot does about it is
 *             `BbNectarReject`. Before `SIM_PATCH` 10 every intake refused the opponent's NECTAR
 *             outright, which no hardware can do.
 *
 * A DOUBLE turret is always `mixed` (it has a NECTAR turret to feed). An ABSENT feed is the one
 * the launcher implied before the split (`bbDefaultFeed`), so every stored spec takes exactly the
 * elements it took before.
 */
export const BB_INTAKE_FEEDS = ['pollen', 'mixed'] as const;
export type BbIntakeFeed = (typeof BB_INTAKE_FEEDS)[number];

/**
 * WHAT A `mixed` INTAKE DOES WITH AN OPPONENT NECTAR (owner, 2026-10-24). TU06's G408 note is the
 * rule all four live under: "REPEATED instances of a ROBOT CONTROLLING an opponent's NECTAR are
 * likely to be perceived as STRATEGIC, even if the ROBOT has a sorting mechanism that
 * automatically discards opponent NECTAR by returning it to approximately its original state." A
 * sorter that throws it back still CONTROLLED it; only the bar keeps it out.
 *
 *   `none`         nothing: it rides in with everything else. The driver reverses the intake
 *                  (`RobotCommand.bbReverse`) or launches it to get rid of it.
 *   `reverse`      a colour sensor at the throat. An opponent NECTAR reverses the intake on its
 *                  own (`BB_SORT_DETECT_S` to see it, `BB_SORT_REVERSE_S` running backwards) and
 *                  spits it out of the mouth it came in by. Nothing is taken while it reverses.
 *   `passthrough`  the same sensor, but the element is routed through the intake and drops back
 *                  out of the mouth it came in by (`BB_SORT_PASS_S` in transit). The rollers never
 *                  stop, so the rest of the pile keeps coming in.
 *   `bar`          a deployable bar across the mouth (the `bbBar` button), low enough that a
 *                  POLLEN passes under it and a NECTAR does not. Down, it keeps EVERY NECTAR out,
 *                  the robot's own included. On a `ramp` intake the ramp is the bar, held part-way
 *                  (`bbHasRampBar`), and from `SIM_PATCH` 11 every mixed ramp has it, so there this
 *                  choice reads as `none`. Before 11 the deployed ramp was the bar, on `bbRamp`.
 *
 * Meaningful on a `mixed` feed only: a `pollen` intake cannot take a NECTAR to sort.
 */
export const BB_NECTAR_REJECTS = ['none', 'reverse', 'passthrough', 'bar'] as const;
export type BbNectarReject = (typeof BB_NECTAR_REJECTS)[number];

/** HOW THE INTAKE IS MOUNTED: `fixed` is bolted on and never moves, `folding` folds up for the start and lifts
 *  on a full hopper (`intakeStage.ts`, `bbIntakeFolds`) */
export const BB_INTAKE_ARMS = ['fixed', 'folding'] as const;
export type BbIntakeArm = (typeof BB_INTAKE_ARMS)[number];

/** THE INTAKE SLOT. Optional on the container: a spec written before archetypes existed reads
 * as the `sweeper`, which is exactly the hardware it was drawn with. `feed` and `reject` are
 * written only when they differ from what the build implies without them (`coerceBbMech`), so a
 * spec saved before they existed coerces to the same bytes it always did. */
export interface BbIntakeSpec {
  kind: BbIntakeKind;
  feed?: BbIntakeFeed;
  reject?: BbNectarReject;
  /**
   * WHICH MOUTH CARRIES THE RAMP, on a `ramp` intake with two (`frontback`, `side`). A robot has one
   * FLOWER ramp (owner, 2026-12-25: "No one has a flower ramp on two sides. It is unrealistic."),
   * and the other mouth is a plain sweeper. ABSENT reads as a ramp on every mouth, which is what
   * every such build was before, so a replay recorded then is unchanged; a live two-mouth ramp
   * robot always has one, because `standardizeSpec` (`src/sim/standard.ts`) writes it.
   */
  rampEdge?: BbEdge;
  /** the player's own choice of mount, stored only where it differs from what the size gives (`bbAutoIntakeArm`) */
  arm?: BbIntakeArm;
}

/** ALL THREE SLOTS, as they sit on the spec. The launcher is mandatory; the lift may be `null`;
 * an absent intake is the sweeper (`bbIntakeKindOf`). */
export interface BbMechSpec {
  launcher: BbLauncherSpec;
  lift: BbLiftSpec | null;
  intake?: BbIntakeSpec;
}

/** The INTAKE archetype this spec has. Never null: an absent slot, or an unknown kind written by
 * a newer peer, is the sweeper. PURE and safe on a raw spec, like `bbLauncherOf`. */
export function bbIntakeKindOf(spec: RobotSpec): BbIntakeKind {
  const k = spec.bbMech?.intake?.kind;
  return (BB_INTAKE_KINDS as readonly string[]).includes(k as string) ? (k as BbIntakeKind) : BB_INTAKE_KINDS[0];
}

// ─────────────────────────────────────────────────────────────────────────────
// RESOLUTION — reading a spec that may predate any of this
// ─────────────────────────────────────────────────────────────────────────────

/**
 * LEGACY ARCHETYPE NAMES → today's vocabulary, applied BEFORE the enum check at every fallback
 * site (the flat `scoreMode` legacy path and the container). `drum` was removed (owner ruling
 * 2026-09-12) and becomes a `dumper`, keeping its edge and hood — without this map it would fail
 * the enum check and fall back to a turret, relocating the player's launcher.
 */
export const BB_LEGACY_SCORE_MODES: Readonly<Record<string, BbScoreMode>> = { drum: 'dumper' };

/** fold any stored archetype name onto today's vocabulary: the legacy map first, then the enum
 * check; anything still unknown is a turret. */
export function bbFoldScoreMode(kind: unknown): BbScoreMode {
  const k = typeof kind === 'string' ? (BB_LEGACY_SCORE_MODES[kind] ?? kind) : kind;
  return (BB_SCORE_MODES as readonly string[]).includes(k as string)
    ? (k as BbScoreMode)
    : BB_SCORE_MODES[0]; // 'turret' — the same default `config.ts` names
}

/**
 * The LAUNCHER this spec actually has. NEVER null — a launcher is mandatory.
 *
 * MIGRATION: a spec with no `bbMech`, OR one whose stored `launcher` is `null` (an old
 * launcher-less save, or a peer that wrote one), migrates to a launcher built from the flat
 * `scoreMode` + `shooterMount` mirror — which `src/sim/spawn.ts` always writes, so there is
 * always something to migrate from. A legacy `drum` (flat or in the container) reads as a
 * `dumper`.
 *
 * PURE, and safe on a RAW un-coerced spec — `footprintExtents` and the builder both call it.
 * A valid container launcher is returned BY REFERENCE; only a folded one is copied.
 */
export function bbLauncherOf(spec: RobotSpec, defaultHoodDeg: number): BbLauncherSpec {
  const l = spec.bbMech?.launcher;
  if (l) {
    const kind = bbFoldScoreMode(l.kind);
    return kind === l.kind ? l : { ...l, kind };
  }
  return { kind: bbFoldScoreMode(spec.scoreMode), mount: bbShooterMountOf(spec), hoodDeg: defaultHoodDeg };
}

/** The LIFT this spec has, or `null`. No legacy path: an absent container means no lift. */
export function bbLiftOf(spec: RobotSpec): BbLiftSpec | null {
  return spec.bbMech?.lift ?? null;
}

/** does this launcher aim itself (single or double turret)? */
export function bbIsTurreted(launcher: BbLauncherSpec): boolean {
  return isTurreted(launcher.kind);
}

/**
 * THE FEED A BUILD HAD BEFORE THE FEED WAS ITS OWN CHOICE — what an absent `feed` reads as. A
 * DOUBLE turret and a DUMPER took their own NECTAR; a single turret and a FIXED launcher (one
 * small wheel) fed POLLEN only.
 */
export function bbDefaultFeed(launcher: BbLauncherSpec): BbIntakeFeed {
  return launcher.kind === 'twinturret' || launcher.kind === 'dumper' ? 'mixed' : 'pollen';
}

/** THIS BUILD'S INTAKE FEED. A double turret is always `mixed`; an absent or unknown feed is
 * `bbDefaultFeed`. PURE and safe on a raw spec. */
export function bbIntakeFeedOf(spec: RobotSpec): BbIntakeFeed {
  const launcher = bbLauncherOf(spec, 0); // the hood is irrelevant to `kind`, which is all this reads
  if (launcher.kind === 'twinturret') return 'mixed';
  const f = spec.bbMech?.intake?.feed;
  return (BB_INTAKE_FEEDS as readonly string[]).includes(f as string) ? (f as BbIntakeFeed) : bbDefaultFeed(launcher);
}

/** WHICH HEAD STANDS THERE: 0 the POLLEN one, 1 the bigger one that shoots NECTAR too. A double's second turret, and
 * the one head of a `turret` or `fixed` robot that takes both elements. An import's heads are its CAD's. */
export function bbHeadSize(spec: RobotSpec, which: 0 | 1): 0 | 1 {
  if (which === 1 || spec.imported) return which;
  const { kind } = bbLauncherOf(spec, 0);
  return (kind === 'turret' || kind === 'fixed') && bbIntakeFeedOf(spec) === 'mixed' ? 1 : 0;
}

/** WHAT THIS BUILD DOES WITH AN OPPONENT NECTAR. Always `none` on a `pollen` feed, which never
 * takes one. */
export function bbNectarRejectOf(spec: RobotSpec): BbNectarReject {
  if (bbIntakeFeedOf(spec) !== 'mixed') return 'none';
  const k = spec.bbMech?.intake?.reject;
  return (BB_NECTAR_REJECTS as readonly string[]).includes(k as string) ? (k as BbNectarReject) : 'none';
}

/** does this build's sorter throw an opponent NECTAR back out by itself (`reverse`, `passthrough`)? */
export function bbAutoSorts(spec: RobotSpec): boolean {
  const k = bbNectarRejectOf(spec);
  return k === 'reverse' || k === 'passthrough';
}

/**
 * DOES THIS BUILD'S RAMP DOUBLE AS A NECTAR BAR? (owner, 2026-11-01: "If someone has a flower ramp,
 * it should be able to double as a nectar bar.") Every `ramp` intake with a POLLEN + NECTAR feed,
 * whatever its sorter: the bar is the ramp itself held part-way (`BB_RAMP_BAR_E`), so it costs no
 * hardware, and a sorter still handles whatever gets in while the ramp is up. A POLLEN-only intake
 * takes no NECTAR to keep out. From `SIM_PATCH` 11 (`nectarReject.ts`).
 */
export function bbHasRampBar(spec: RobotSpec): boolean {
  return bbIntakeKindOf(spec) === 'ramp' && bbIntakeFeedOf(spec) === 'mixed';
}

/**
 * THE RAMP'S OWN MOUTH on a standard two-mouth `ramp` build (`BbIntakeSpec.rampEdge`), or null where
 * there is nothing to choose: another intake, one mouth, or an import, whose placed spans say it.
 */
export function bbRampEdgeOf(spec: RobotSpec): BbEdge | null {
  if (spec.imported || bbIntakeKindOf(spec) !== 'ramp') return null;
  const edges = bbIntakeEdges(bbIntakeMountOf(spec));
  if (edges.length < 2) return null;
  const e = spec.bbMech?.intake?.rampEdge;
  return e !== undefined && edges.includes(e) ? e : null;
}

/** the mouth a live two-mouth ramp robot gets when its spec names none: the front, or the left */
export function bbDefaultRampEdge(spec: RobotSpec): BbEdge {
  return bbIntakeEdges(bbIntakeMountOf(spec))[0];
}

/** the one mouth a live robot's ramp is on, whether or not its spec names it yet (`standardizeSpec`), or null: no ramp */
export function bbRampMouth(spec: RobotSpec): BbEdge | null {
  return bbIntakeKindOf(spec) === 'ramp' ? (bbRampEdgeOf(spec) ?? bbDefaultRampEdge(spec)) : null;
}

/**
 * DOES THE MOUTH ON `edge` CARRY THIS BUILD'S RAMP? The one `bbRampEdgeOf` names on a standard robot
 * with two mouths. On an import the intake spans name the ramp's own (`ImportedMech.intakes[].ramp`)
 * and only those do. A robot that takes in at both ends with its FLOWER ramp at one of them (owner, 2026-11-06: "There
 * are also two intakes: front and back") would otherwise grow a second ramp it does not have, at the
 * end whose plain rollers take in. Absent the flag, every mouth, as every build before it.
 */
export function bbRampOnEdge(spec: RobotSpec, edge: string): boolean {
  if (bbIntakeKindOf(spec) !== 'ramp') return false;
  const own = bbRampEdgeOf(spec);
  if (own) return edge === own;
  const spans = spec.imported?.mech?.intakes;
  if (!spans || !spans.some((s) => s.ramp)) return true;
  return spans.some((s) => s.edge === edge && !!s.ramp);
}

/** does this build have a NECTAR bar at all — a `bar` sorter, or a ramp that doubles as one? */
export function bbHasNectarBar(spec: RobotSpec): boolean {
  return bbHasRampBar(spec) || bbNectarRejectOf(spec) === 'bar';
}

/**
 * Can this robot carry NECTAR at all? Its intake's FEED (`bbIntakeFeedOf`), and nothing about its
 * launcher any more: a single turret fires a NECTAR from the ring it fires a POLLEN from.
 */
export function bbCarriesNectar(spec: RobotSpec): boolean {
  return bbIntakeFeedOf(spec) === 'mixed';
}

/**
 * WILL THIS BUILD'S INTAKE TAKE AN ELEMENT OF `color`? — the predicate `capturePollen` and the
 * roller (`bbIntakeAct`) ask, before the robot's runtime state (the bar, a sorter's ignore list)
 * is added on top.
 *
 * POLLEN (yellow): always. NECTAR (`red`/`blue`): only on a `mixed` feed, and then EITHER colour,
 * because a roller cannot see one. `opponentNectar` false is the rule before `SIM_PATCH` 10, when
 * the intake refused the opponent's outright; replays recorded under it pass false. PURE over the
 * spec, so the builder and a smoke check can ask it without a world.
 */
export function bbIntakeAccepts(spec: RobotSpec, alliance: Alliance, color: string, opponentNectar = true): boolean {
  if (color !== 'red' && color !== 'blue') return true;
  if (!bbCarriesNectar(spec)) return false;
  return color === alliance || opponentNectar;
}

/**
 * WHAT A DRIVER MEANS TO PICK UP — what this build accepts, minus the opponent's NECTAR. The AI
 * targets by this (`ai/policy.ts`) and never by `bbIntakeAccepts`, or a `mixed` bot would drive
 * at the opponent's NECTAR on purpose.
 */
export function bbIntakeWants(spec: RobotSpec, alliance: Alliance, color: string): boolean {
  return bbIntakeAccepts(spec, alliance, color, false);
}

/** which turret an element leaves from: a DOUBLE turret sends NECTAR out of turret 1 and POLLEN
 * out of turret 0; every other build has one exit (0). */
export function bbTurretFor(launcher: BbLauncherSpec, nectar: boolean): 0 | 1 {
  return launcher.kind === 'twinturret' && nectar ? 1 : 0;
}

// ─────────────────────────────────────────────────────────────────────────────
// CLASH — above-deck mechanisms, one chassis
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Does a mechanism at `pos` span its whole edge?
 *
 * A TURRETLESS launcher does: it fires along a line across the chassis side, so it occupies
 * that edge and both of its corners. A TURRET and a BOX TUBE are both single-cell towers.
 */
export function bbSpansEdge(kind: BbScoreMode | BbLiftKind): boolean {
  // a FIXED launcher is turretless but it is ONE head on its edge's middle cell, not a line
  // across the side: the corners either side of it stay free for a Box Tube
  return kind !== 'vslide' && kind !== 'fixed' && !isTurreted(kind as BbScoreMode);
}

/**
 * THE FLAT `scoreMode` MIRROR for a launcher kind. It is what an older peer or server reads (it
 * drops `bbMech`), so it must be a name that reader knows: a FIXED launcher mirrors as a DUMPER on
 * the same edge — turretless, turns to aim — the nearest hardware an old build can name.
 */
export function bbScoreModeMirror(kind: BbScoreMode): NonNullable<RobotSpec['scoreMode']> {
  return kind === 'fixed' ? 'dumper' : kind;
}

/** does this launcher stand a FLYWHEEL HEAD on the deck — a turret (its head turns on a ring) or a
 * FIXED launcher (the same head, bolted)? What the deck dressing, the held-element layout and the
 * front marks keep clear of. */
export function bbHasHead(launcher: BbLauncherSpec): boolean {
  return isTurreted(launcher.kind) || launcher.kind === 'fixed';
}

/** is this a FIXED launcher — one flywheel head bolted to an edge, aimed by turning the robot? */
export function bbIsFixed(launcher: BbLauncherSpec): boolean {
  return launcher.kind === 'fixed';
}

/**
 * THE DOUBLE TURRET'S FIXED PARTNER CELLS — front↔back, left↔right, each corner↔its opposite
 * corner. Where a missing or illegal NECTAR-turret cell goes.
 *
 * ── WHY TWO TURRETS MAY NOT BE NEIGHBOURS ───────────────────────────────────
 * Two heads in NEIGHBOURING 3x3 cells reach each other on every legal chassis, so a pair is two cells
 * at grid distance 2. Whether such a pair FITS a given chassis is `deck.ts`'s answer. `center` neighbours
 * every cell, so a double turret cannot use it at all (`bbFoldTwinMount`).
 */
export const BB_TWIN_PARTNER: Readonly<Record<BbMountPos, BbMountPos>> = {
  front: 'back',
  back: 'front',
  left: 'right',
  right: 'left',
  frontleft: 'backright',
  backright: 'frontleft',
  frontright: 'backleft',
  backleft: 'frontright',
  center: 'back', // unreachable: `bbFoldTwinMount` never leaves a double turret on `center`
};

/** a double turret's POLLEN-turret cell: `center` (which neighbours everything) folds to `front`. */
export function bbFoldTwinMount(mount: BbMountPos): BbMountPos {
  return mount === 'center' ? 'front' : mount;
}

/** are two cells of the 3x3 chassis map the same cell or NEIGHBOURS (8-connected)? */
export function bbCellsAdjacent(a: BbMountPos, b: BbMountPos): boolean {
  const ia = BB_MOUNT_POSITIONS.indexOf(a);
  const ib = BB_MOUNT_POSITIONS.indexOf(b);
  return Math.abs(Math.floor(ia / 3) - Math.floor(ib / 3)) <= 1 && Math.abs((ia % 3) - (ib % 3)) <= 1;
}

/**
 * The NECTAR turret's cell for a DOUBLE turret whose POLLEN turret is at `mount` (already folded
 * off `center`).
 *
 * The requested cell when it is a real position that is not `mount` and not one of its
 * neighbours; otherwise `mount`'s fixed partner (`BB_TWIN_PARTNER`). A pure function of
 * (mount, want) whose output re-resolves to itself — which keeps the coercer idempotent.
 */
export function bbResolveMount2(mount: BbMountPos, want: unknown): BbMountPos {
  if ((BB_MOUNT_POSITIONS as readonly string[]).includes(want as string) && !bbCellsAdjacent(mount, want as BbMountPos)) {
    return want as BbMountPos;
  }
  return BB_TWIN_PARTNER[mount];
}

/** the eight PERIMETER cells a Box Tube may use — the nine-cell map without `center`. Used for
 * validation AND as the resolver's fallback order. */
export const BB_LIFT_POSITIONS: readonly BbMountPos[] = BB_MOUNT_POSITIONS.filter((p) => p !== 'center');

/**
 * Find the BOX TUBE cell a mount can legally use, given where the launcher already is.
 *
 * ── WHY THE LAUNCHER WINS ───────────────────────────────────────────────────
 * Somebody has to, or the resolution is not a function and `coerceSpec` stops being
 * idempotent. The launcher is resolved FIRST and the tube folds around it: the launcher is
 * mandatory and has the harder constraint (a dumper needs a whole edge).
 *
 * NEVER `center`: a placement point has to sit past a chassis edge. A `center` request (or any
 * clashing one) folds to the first free PERIMETER cell in `BB_MOUNT_POSITIONS` order; `null`
 * means no perimeter cell is free, which the caller reads as "this build cannot carry a tube".
 */
export function bbResolveLiftMount(
  want: BbMountPos,
  blockers: readonly { pos: BbMountPos; spansEdge: boolean }[],
): BbMountPos | null {
  const free = (pos: BbMountPos): boolean =>
    BB_LIFT_POSITIONS.includes(pos) && !blockers.some((b) => mountsClash({ pos, spansEdge: false }, b));
  if (free(want)) return want;
  return BB_LIFT_POSITIONS.find(free) ?? null;
}

/** the cells a resolved launcher occupies, as blocker entries — BOTH turrets of a double. */
export function bbLauncherBlocker(launcher: BbLauncherSpec): { pos: BbMountPos; spansEdge: boolean }[] {
  const out = [{ pos: launcher.mount, spansEdge: bbSpansEdge(launcher.kind) }];
  if (launcher.kind === 'twinturret' && launcher.mount2) out.push({ pos: launcher.mount2, spansEdge: false });
  return out;
}

/** re-exported so a caller that has a mount and a span does not have to reach into `mounts.ts`
 * as well as this file for one composition. */
export { occupiedCells, isEdgePos };

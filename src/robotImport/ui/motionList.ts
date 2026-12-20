/**
 * THE MOVING PARTS LIST, DOM-free (`docs/area/robot-import.md`, "Editing moving parts by hand"). What the Moving
 * parts step shows and what its controls write, so the panel only draws and calls: the rows grouped Drive ·
 * Intake · Launcher · Other, a Shot entry per launcher, the kinds each group can add, a ramp added on a build
 * whose intake is not a ramp (the intake becomes one in the same edit), a turret's shot turned from the way it
 * throws as found (`aimDeg`), and the parts a row may ride on. Smoke: 'import moving list:'.
 */
import type { GameId } from '../../games/types';
import type { RobotSpec } from '../../types';
import { BB_HOOD_DEFAULT_DEG } from '../../games/biobuzz/config';
import { bbIntakeFeedOf, bbIntakeKindOf, bbLauncherOf, bbLiftOf, bbNectarRejectOf, bbScoreModeMirror } from '../../games/biobuzz/mechs';
import type { MotionGroup, MotionPart, MotionRole } from '../types';
import { wrapDeg } from './mechMove';
import { COPY } from './copy';

export type MotionSection = 'drive' | 'intake' | 'launcher' | 'other';
export const MOTION_SECTIONS: readonly MotionSection[] = ['drive', 'intake', 'launcher', 'other'];

/** one line of the list: a moving part (its row's index), or the way a launcher shoots: a turret's (its row's
 *  index) or a fixed launcher's (`turret: null`, the placement's facing) */
export type ListEntry = { kind: 'row'; index: number } | { kind: 'shot'; turret: number | null };

/** the group a kind belongs to by itself; a spinning, swinging or sliding part, or a fold, goes where what it
 *  follows or rides goes (`sectionOf`) */
const OWN: Readonly<Record<MotionRole, MotionSection | null>> = {
  wheel: 'drive',
  roller: 'intake',
  ramp: 'intake',
  flywheel: 'launcher',
  turret: 'launcher',
  fold: null,
  spin: null,
  swing: null,
  slide: null,
};

/**
 * EACH ROW'S GROUP. A wheel is Drive, a roller or a ramp Intake, a flywheel or a turret Launcher. A part with no
 * group of its own (a gear, a pulley, an arm, a slide, a fold) takes the group of what it is geared to, else of
 * what it rides, else Other: a drive gear is Drive, a belt pulley on a flywheel Launcher. A roller that rides or
 * follows a launcher part (a feed roller on a turret) is Launcher.
 */
export function sectionOf(groups: readonly MotionGroup[]): MotionSection[] {
  const memo = new Map<number, MotionSection>();
  const of = (i: number, depth: number): MotionSection => {
    const seen = memo.get(i);
    if (seen) return seen;
    const g = groups[i];
    const lead = g.follows?.group;
    const carrier = g.rideOn;
    const link = (j: number | undefined): MotionSection | null => (j !== undefined && j !== i && j >= 0 && j < groups.length && depth < groups.length ? of(j, depth + 1) : null);
    let s: MotionSection;
    const own = OWN[g.role];
    if (own === 'intake' && g.role === 'roller' && (link(lead) === 'launcher' || link(carrier) === 'launcher')) s = 'launcher';
    else if (own) s = own;
    else s = link(lead) ?? link(carrier) ?? 'other';
    if (depth === 0) memo.set(i, s);
    return s;
  };
  return groups.map((_, i) => of(i, 0));
}

/**
 * THE LIST: the four groups in order, each its rows in their own order, with a Shot entry after each turret row,
 * and a fixed launcher's Shot first in Launcher (`fixedShot`: the build has a launcher with a facing). A group is
 * listed even with nothing in it, so its Add is there.
 */
export function motionSections(groups: readonly MotionGroup[], fixedShot: boolean): { id: MotionSection; entries: ListEntry[] }[] {
  const sec = sectionOf(groups);
  return MOTION_SECTIONS.map((id) => {
    const entries: ListEntry[] = id === 'launcher' && fixedShot ? [{ kind: 'shot', turret: null }] : [];
    groups.forEach((g, i) => {
      if (sec[i] !== id) return;
      entries.push({ kind: 'row', index: i });
      if (g.role === 'turret') entries.push({ kind: 'shot', turret: i });
    });
    return { id, entries };
  });
}

/** the kinds a group can add: BIOBUZZ always offers a ramp (`addMotionRow` makes the intake one) */
export function addKinds(section: MotionSection, game: GameId): MotionRole[] {
  if (section === 'intake') return game === 'biobuzz' ? ['roller', 'ramp'] : ['roller'];
  if (section === 'launcher') return ['flywheel', 'turret'];
  if (section === 'other') return ['fold', 'spin', 'swing', 'slide'];
  return [];
}

/**
 * THE MECHANISMS PATCH THAT MAKES A BIOBUZZ INTAKE A RAMP, written as the builder's own intake pick writes it
 * (`send` in `games/biobuzz/Builder.tsx`: the launcher, its mirrors and the Box Tube kept, the feed and sorter
 * kept). Null when the game is not BIOBUZZ or the intake already is a ramp.
 */
export function rampIntakePatch(game: GameId, spec: RobotSpec): Partial<RobotSpec> | null {
  if (game !== 'biobuzz' || bbIntakeKindOf(spec) === 'ramp') return null;
  const launcher = bbLauncherOf(spec, BB_HOOD_DEFAULT_DEG);
  return {
    scoreMode: bbScoreModeMirror(launcher.kind),
    shooterMount: launcher.mount,
    bbMech: { launcher, lift: bbLiftOf(spec), intake: { kind: 'ramp', feed: bbIntakeFeedOf(spec), reject: bbNectarRejectOf(spec) } },
  };
}

/**
 * ADD A MOVING PART: a new, empty row of `role` at the end (its parts are picked next), and, for a ramp on a
 * BIOBUZZ build whose intake is not a ramp, the mechanisms patch that makes it one (`rampIntakePatch`): the
 * caller applies both in ONE edit, so one Undo takes both back. `spec` is the built spec the intake is read off.
 */
export function addMotionRow(game: GameId, spec: RobotSpec, groups: readonly MotionGroup[], role: MotionRole): { motion: MotionGroup[]; index: number; spec: Partial<RobotSpec> | null } {
  const patch = role === 'ramp' ? rampIntakePatch(game, spec) : null;
  // a ramp that switched the intake remembers the intake before, put back when the last such ramp goes (`rampBack`)
  const row: MotionGroup = patch?.bbMech ? { role, bodies: [], rampFrom: { intake: spec.bbMech?.intake ?? null, set: patch.bbMech.intake } } : { role, bodies: [] };
  return { motion: [...groups, row], index: groups.length, spec: patch };
}

/** the editor's document with an `addMotionRow` result in it: the rows and, for a ramp, the intake, as ONE edit */
export function withMotionAdded<D extends { spec: RobotSpec; setup: { motion?: MotionGroup[] } }>(d: D, add: { motion: MotionGroup[]; spec: Partial<RobotSpec> | null }): D {
  return { ...d, spec: add.spec ? { ...d.spec, ...add.spec } : d.spec, setup: { ...d.setup, motion: add.motion } };
}

/** a field's value for comparing a row with what was found: absent (or false, a flag's own absence) as null, a body list in order */
const norm = (k: string, v: unknown): unknown => (v === undefined || v === null || v === false ? null : k === 'bodies' && Array.isArray(v) ? [...(v as number[])].sort((x, y) => x - y) : v);
/** the fields that say how a row came to be, never compared */
const MARKS = new Set(['found', 'edited', 'foundAs', 'rampFrom']);

/** a row's fields in one order, so a row put back (Reset, Restore, Clear) is the found row byte for byte */
const ROW_KEYS = ['role', 'bodies', 'corner', 'guessed', 'filePose', 'foldDeg', 'deployDeg', 'flip', 'drive', 'axis', 'axisBody', 'amount', 'follows', 'rideOn', 'face', 'aimDeg', 'rampFrom', 'found', 'edited', 'foundAs'];
const KEY_AT = new Map(ROW_KEYS.map((k, i) => [k, i]));

/** the row with its fields in `ROW_KEYS` order (any other field after, as it was) */
export function canonRow(g: MotionGroup): MotionGroup {
  const keys = Object.keys(g);
  const sorted = [...keys].sort((a, b) => (KEY_AT.get(a) ?? 99) - (KEY_AT.get(b) ?? 99));
  if (sorted.every((k, i) => k === keys[i])) return g;
  const src = g as unknown as Record<string, unknown>;
  return Object.fromEntries(sorted.map((k) => [k, src[k]])) as unknown as MotionGroup;
}

/**
 * A ROW CHANGED BY THE PLAYER. A found row that now differs from what was found is `edited` (`found` goes, so a
 * search keeps it), with the found values of the fields changed kept in `foundAs`; changed back, it is `found`
 * again. A row the player added only changes. A row marked `edited` by an older build, with no `foundAs`, stays
 * edited.
 */
export function editRow(g: MotionGroup, patch: Partial<MotionGroup>): MotionGroup {
  const out = { ...g, ...patch } as MotionGroup & Record<string, unknown>;
  for (const k of Object.keys(out)) if (out[k] === undefined) delete out[k];
  if (!g.found && !g.edited) return canonRow(out);
  delete out.found;
  delete out.edited;
  delete out.foundAs;
  if (g.edited && !g.foundAs) return canonRow({ ...out, edited: true });
  const was: Record<string, unknown> = { ...(g.foundAs ?? {}) };
  for (const k of Object.keys(patch)) if (!MARKS.has(k) && !(k in was)) was[k] = (g as unknown as Record<string, unknown>)[k] ?? null;
  const differs = Object.keys(was).some((k) => JSON.stringify(norm(k, out[k])) !== JSON.stringify(norm(k, was[k])));
  if (differs) return canonRow({ ...out, edited: true, foundAs: was });
  // back as found: exactly as found, field for field
  for (const k of Object.keys(was)) {
    if (was[k] === null) delete out[k];
    else out[k] = was[k];
  }
  return canonRow({ ...out, found: true });
}

/** the rows with row `i` changed by the player (`editRow`) */
export function editMotion(groups: readonly MotionGroup[], i: number, patch: Partial<MotionGroup>): MotionGroup[] {
  return groups.map((g, j) => (j === i ? editRow(g, patch) : g));
}

/** Pick hinge pin: row `i` turns on `body`'s box centre (`axisBody`, read by `planFolds`) */
export function pickHingePin(groups: readonly MotionGroup[], i: number, body: number): MotionGroup[] {
  return editMotion(groups, i, { axisBody: body });
}

/**
 * THE SHOT IS AN OVERLAY: row `i`'s `aimDeg` set (or cleared), and nothing else. A found turret stays found, so a
 * search still finds it again, and its turn is carried to what it finds (`carryAims`).
 */
export function setAim(groups: readonly MotionGroup[], i: number, aim: number | undefined): MotionGroup[] {
  return groups.map((g, j) => {
    if (j !== i) return g;
    const out = { ...g };
    if (aim === undefined) delete out.aimDeg;
    else out.aimDeg = aim;
    return out;
  });
}

/** each turret row's `aimDeg`, in row order: the first turret (`shooter`), then the second (`shooter2`) */
export function turretAims(groups: readonly MotionGroup[]): (number | undefined)[] {
  return groups.filter((g) => g.role === 'turret').map((g) => g.aimDeg);
}

/** a turret's turn as the editor remembers it: WHICH turret by its parts, and its turn */
export interface TurretAim {
  bodies: readonly number[];
  aim: number | undefined;
}

/** the remembered turret sharing most of `bodies` (none when none shares a part), skipping `taken` */
function turretOf(memo: readonly TurretAim[], bodies: readonly number[], taken: ReadonlySet<number> = new Set()): number {
  const mine = new Set(bodies);
  let best = -1;
  let most = 0;
  memo.forEach((m, k) => {
    if (taken.has(k)) return;
    const n = m.bodies.filter((b) => mine.has(b)).length;
    if (n > most) {
      most = n;
      best = k;
    }
  });
  return best;
}

/** what the editor remembers of each turret's turn: the turrets the rows have now overwrite theirs, and a turret
 *  the build no longer has (a double switched to one) keeps its own for when it comes back */
export function rememberAims(memo: readonly TurretAim[], groups: readonly MotionGroup[]): TurretAim[] {
  const out = [...memo];
  const taken = new Set<number>();
  for (const g of groups) {
    if (g.role !== 'turret' || !g.bodies.length) continue;
    const k = turretOf(out, g.bodies, taken);
    const at = k >= 0 ? k : out.length;
    out[at] = { bodies: [...g.bodies], aim: g.aimDeg };
    taken.add(at);
  }
  return out;
}

/**
 * A SEARCH'S ROWS WITH EACH TURRET'S TURN ON IT AGAIN: a found turret without a turn of its own takes the turn
 * of the remembered turret it shares most parts with (`rememberAims`), so after Double → Turret the turret that
 * is left keeps its own turn, whichever of the two it is.
 */
export function carryAims(rows: readonly MotionGroup[], memo: readonly TurretAim[]): MotionGroup[] {
  const taken = new Set<number>();
  return rows.map((g) => {
    if (g.role !== 'turret' || !g.found || g.aimDeg !== undefined || !g.bodies.length) return g;
    const k = turretOf(memo, g.bodies, taken);
    if (k < 0) return g;
    taken.add(k);
    const a = memo[k].aim;
    return a === undefined ? g : { ...g, aimDeg: a };
  });
}

/**
 * WHERE ROW `i` IS AFTER THE ROWS CHANGED (Undo, Redo, Find moving parts, a launcher switch): when only row `i`
 * changed (its own edit: a pick, a field), it stays, even where another row of its kind now shares more of its
 * parts; otherwise the row of its kind sharing most of its PARTS (its own index on a tie), wherever it went; when
 * no row of its kind shares a part (a row with none yet, or emptied by a pick), the same index while that row is
 * still of its kind; else none. A row added since (`i` past the old rows) stays.
 */
export function followRow(prev: readonly MotionGroup[], next: readonly MotionGroup[], i: number | null): number | null {
  if (i === null) return null;
  if (prev === next) return i < next.length ? i : null;
  if (i >= prev.length) return i < next.length ? i : null;
  if (prev.length === next.length && prev.every((p, j) => j === i || p === next[j] || JSON.stringify(p) === JSON.stringify(next[j]))) return i;
  const g = prev[i];
  const mine = new Set(g.bodies);
  let best = -1;
  let most = 0;
  next.forEach((o, j) => {
    if (o.role !== g.role) return;
    const n = o.bodies.filter((b) => mine.has(b)).length;
    if (n > most || (n === most && n > 0 && j === i)) {
      most = n;
      best = j;
    }
  });
  if (best >= 0) return best;
  return next[i]?.role === g.role ? i : null;
}

/** the rows without row `i`: the rows after it move up one, and what named them by index follows (the found
 *  values kept in `foundAs` too); what named it goes. A row whose change was only the link to it is found again */
export function removeMotionRow(groups: readonly MotionGroup[], i: number): MotionGroup[] {
  const shift = (k: number | undefined): number | undefined => (k === undefined || k === i ? undefined : k > i ? k - 1 : k);
  return groups
    .filter((_, j) => j !== i)
    .map((g) => {
      const out: MotionGroup = { ...g };
      const f = g.follows ? shift(g.follows.group) : undefined;
      if (g.follows && f !== undefined) out.follows = { ...g.follows, group: f };
      else delete out.follows;
      const r = shift(g.rideOn);
      if (r !== undefined) out.rideOn = r;
      else delete out.rideOn;
      if (!g.foundAs) return out;
      const was: Record<string, unknown> = { ...g.foundAs };
      if (typeof was.rideOn === 'number') was.rideOn = shift(was.rideOn) ?? null;
      const wf = was.follows as { group?: unknown } | null | undefined;
      if (wf && typeof wf.group === 'number') {
        const k = shift(wf.group);
        was.follows = k === undefined ? null : { ...wf, group: k };
      }
      // compared again: a row edited only in its link to the removed row is as found now
      return editRow({ ...out, foundAs: was }, {});
    });
}

/**
 * WHAT ROW `i` MAY RIDE ON: every other row that has parts but a wheel or a flywheel, and none that rides on it already, however far down
 * (a loop is cut anyway, `deriveMotion`; offering one would only do nothing). Hinged parts and turrets first:
 * they are what parts are carried by.
 */
export function rideCarriers(groups: readonly MotionGroup[], i: number): number[] {
  const ridesOnI = (j: number): boolean => {
    for (let at: number | undefined = j, n = 0; at !== undefined && n <= groups.length; at = groups[at]?.rideOn, n++) if (at === i) return true;
    return false;
  };
  // never a wheel or a flywheel: riding one spins the part with it
  const ok = groups.map((_, j) => j).filter((j) => j !== i && (groups[i].rideOn === j || (groups[j].bodies.length > 0 && groups[j].role !== 'wheel' && groups[j].role !== 'flywheel')) && !ridesOnI(j));
  const carrier = (j: number): number => (groups[j].role === 'ramp' || groups[j].role === 'fold' || groups[j].role === 'turret' || groups[j].role === 'slide' || groups[j].role === 'swing' ? 0 : 1);
  return ok.sort((a, b) => carrier(a) - carrier(b) || a - b);
}

// ---- the shot -------------------------------------------------------------------------------------

/** an angle in degrees in (−180, 180] */
export function wrapDeg180(d: number): number {
  const w = d - 360 * Math.floor((d + 180) / 360);
  return w <= -180 ? w + 360 : w;
}

/** an angle to the nearest millionth of a degree: what is stored, so a turn and its turn back are exact */
const micro = (d: number): number => Math.round(d * 1e6) / 1e6 || 0;
/** no turn at all (to the millionth of a degree) is none: the row stores what it found. Anything else is kept, so a
 *  Flip of a turn near 180° and the Flip back are exact */
const aimOrNone = (a: number): number | undefined => (a === 0 ? undefined : a);

/** a shot's angle as shown: to one decimal, in (−180, 180] (−180 shows as 180) */
export function shotShown(deg: number): number {
  return wrapDeg180(Math.round(deg * 10) / 10) || 0;
}

/** the way a turret throws at rest: as found (`MotionPart.throwDir`) turned by its row's `aimDeg`, degrees
 *  counter-clockwise from the robot's front, (−180, 180], unrounded (`shotShown` rounds it) */
export function turretShotDeg(row: Pick<MotionGroup, 'aimDeg'>, part: Pick<MotionPart, 'throwDir'>): number {
  return wrapDeg180(((part.throwDir ?? 0) * 180) / Math.PI + (row.aimDeg ?? 0));
}

/**
 * THE `aimDeg` THAT TURNS A TURRET TO THROW AT `want` degrees from the robot's front, from the way it throws as
 * found (`throwDir`). Undefined when that is the way it throws as found: the row goes back to storing what it
 * found and nothing more. Frame-free, as `face` is.
 */
export function turretAimFor(part: Pick<MotionPart, 'throwDir'>, want: number): number | undefined {
  return aimOrNone(micro(wrapDeg180(want - ((part.throwDir ?? 0) * 180) / Math.PI)));
}

/** Flip: the turn 180° on from `aim`. Twice is exactly where it started (absent again when it was absent) */
export function flipAim(aim: number | undefined): number | undefined {
  return aimOrNone(micro(wrapDeg180((aim ?? 0) + 180)));
}

/** the four ways a shot is named by, degrees from the robot's front */
export const SHOOTS: readonly { key: 'front' | 'left' | 'back' | 'right'; deg: number }[] = [
  { key: 'front', deg: 0 },
  { key: 'left', deg: 90 },
  { key: 'back', deg: 180 },
  { key: 'right', deg: -90 },
];

/** the side a shot at `deg` is named by, when it shows as that side's angle (`shotShown`); else null (it is shown in degrees) */
export function shootsKey(deg: number): (typeof SHOOTS)[number]['key'] | null {
  const shown = shotShown(deg);
  return SHOOTS.find((s) => Math.abs(wrapDeg180(shown - s.deg)) < 0.05)?.key ?? null;
}

/** a fixed launcher's shot turned to `want` (`mech.shooterYawDeg`, whole degrees, as the Mechanisms step's Facing
 *  stores it) */
export function setFixedYaw<M extends { shooterYawDeg?: number }>(mech: M, want: number): M {
  return { ...mech, shooterYawDeg: wrapDeg(want) };
}

/** how a shot change goes on the undo list: every press its own step, never joined to the one before (two Flips
 *  are two steps, and a Flip after a Mechanisms aim drag is not part of the drag) */
export const SHOT_EDIT: { label: string } = { label: COPY.edits.shot };

/** Flip on a fixed launcher: its facing 180° on */
export function flipFixedYaw<M extends { shooterYawDeg?: number }>(mech: M, now: number): M {
  return setFixedYaw(mech, now + 180);
}

/**
 * THE SHOTS DRAWN IN THE PREVIEW (MODEL frame, inches): from each turret's axis at its launcher's height the way
 * it throws at rest, and from a fixed launcher's point its facing. Turrets in row order take `shooter`, then
 * `shooter2` for the height, as the 3D match turns them; with no placement, the turret's own pivot height plus
 * 6 in.
 */
export function shotArrows(
  groups: readonly MotionGroup[],
  parts: readonly MotionPart[],
  mech: { shooter?: { x: number; y: number; z: number }; shooter2?: { x: number; y: number; z: number }; shooterYawDeg?: number } | null,
  fixedDeg: number | null,
): { at: [number, number, number]; deg: number; turret: number | null }[] {
  const out: { at: [number, number, number]; deg: number; turret: number | null }[] = [];
  // turrets with parts count, as the bake counts them (`storedSceneOf`): an empty row takes no head
  let k = 0;
  groups.forEach((g, i) => {
    if (g.role !== 'turret') return;
    const p = parts.find((q) => q.group === i);
    if (!p || !p.bodies.length) return;
    const head = k++ === 0 ? mech?.shooter : mech?.shooter2;
    out.push({ at: [p.pivot[0], p.pivot[1], head?.z ?? p.pivot[2] + 6], deg: turretShotDeg(g, p), turret: i });
  });
  if (fixedDeg !== null && mech?.shooter) out.push({ at: [mech.shooter.x, mech.shooter.y, mech.shooter.z], deg: fixedDeg, turret: null });
  return out;
}

// ---- parts hidden while picking ---------------------------------------------------------------------

/** parts hidden in the editor's preview (never in the document), and the model they were hidden on */
export interface HiddenParts {
  of: unknown;
  bodies: readonly number[];
}
export const NO_HIDDEN: HiddenParts = { of: null, bodies: [] };

/** the parts hidden on `model`: none when they were hidden on another (a Detail change numbers bodies anew) */
export function hiddenOn(h: HiddenParts, model: unknown): readonly number[] {
  return model != null && h.of === model ? h.bodies : [];
}

/** `take` hidden too, on `model` */
export function hideMore(h: HiddenParts, model: unknown, take: readonly number[]): HiddenParts {
  return { of: model, bodies: [...new Set([...hiddenOn(h, model), ...take])].sort((a, b) => a - b) };
}

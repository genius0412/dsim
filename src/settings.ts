import type {
  Alliance,
  GameId,
  GameLoadout,
  GameSettings,
  PaceReplayRef,
  PaceSource,
  PerfDisplay,
  PracticeSeat,
  PracticeSeats,
  RobotSpec,
} from './types';
import {
  DEFAULT_ASSISTS,
  DEFAULT_SPEC,
  coerceSpec,
  coerceAssists,
  coerceStartPose,
  defaultAssistsFor,
  PLAYER_ASSISTS,
  type RobotSetup,
} from './sim/spawn';
import { MAX_SAVED_ROBOTS, MAX_SAVED_STARTS_SUPPORTER } from './config';
import { GAME_IDS, isGameId } from './games/types';
import { CURRENT_SEASON } from './seasons';
import { isImportedSpec } from './net/imported';
import { isUnrankedSpec } from './net/unranked';
import { sameSandbox } from './sim/sandbox';
// the BIOBUZZ base robot, for `GAME_DEFAULT_SPEC`. `games/biobuzz/coerce.ts` is a LEAF of the
// spawn chokepoint (its own header states the rule), so this reaches no further than the
// `sim/spawn` import above already does.
import { BB_DEFAULT_SPEC } from './games/biobuzz/coerce';
import { simModuleFor } from './games/sim';
import type { MobileLayout, MobilePos, MobileTweak, StartSel, StartPose } from './types';

/** every robot a PLAYER holds goes through this: coerced, then held to what a standard robot may be
 *  (`src/sim/standard.ts`, which says why that is a step of its own) */
export const coercePlayerSpec = (raw: unknown, base: RobotSpec | undefined, game: GameId): RobotSpec =>
  standardizeSpec(coerceSpec(raw, base, game), game);

/** how many named start anchors a game has (for clamping startIndex per game) —
 * the module owns the count, so a new game does not touch this file. */
const startPoseCount = (game: GameId): number => simModuleFor(game).startPoseCount;
import { cloneBindings, DEFAULT_BINDINGS, KEY_ACTIONS, mergeBindings, type KeyAction } from './input/bindings';
import { clamp } from './math';
import { zeroPowerOf } from './sim/zeroPower';
import { standardizeSpec } from './sim/standard';

// the key itself comes from the registry every privacy surface reads (src/storageKeys.ts)
import { SETTINGS_KEY as STORAGE_KEY } from './storageKeys';

/**
 * The touch-control layout (centres as viewport fractions), editable + persisted per device.
 *
 * ⚠️ THESE VALUES ARE THE "UNTOUCHED" SENTINEL, NOT THE ARRANGEMENT ANY MORE. A fraction
 * cannot be right in both orientations at once — these were tuned for landscape, and in
 * portrait `shoot` and `intake` were 60 px apart with radii of 41 and 32, so they overlapped,
 * while the drive base's left edge hung off the screen. `src/ui/mobileActions.ts` arranges the
 * pad against the LIVE viewport instead, and reads a key here only once it DIFFERS from what
 * is written below — which is exactly "the player has dragged this control". So every
 * customised layout keeps working, and nobody has to hand-tune two sets of numbers.
 */
export const DEFAULT_MOBILE_LAYOUT: GameSettings['mobileLayout'] = {
  drive: { x: 0.13, y: 0.74 },
  turn: { x: 0.87, y: 0.74 },
  shoot: { x: 0.9, y: 0.44 },
  intake: { x: 0.74, y: 0.44 },
  catalyst: { x: 0.82, y: 0.29 },
  fling: { x: 0.66, y: 0.29 },
  // The HUMAN PLAYER button. Only drawn in BIOBUZZ (`src/games/biobuzz/mobile.ts`), where it
  // sits on the drive thumb's side: it is an alliance action pressed at a cue, and putting it
  // in the scoring thumb's sweep is how a driver spends an entitlement they were saving.
  bbNectar: { x: 0.74, y: 0.16 },
  scale: 1,
};

/**
 * The performance read-out's levels, least→most, as a runtime list.
 *
 * Here rather than in `types.ts` because it is both the COERCER's allowlist and the picker's
 * order, and those two drifting apart is how a level ends up selectable and then discarded on
 * the next load.
 */
export const PERF_DISPLAY_LEVELS: readonly PerfDisplay[] = ['off', 'simple', 'detailed', 'graphs'];

/** the pace read-out's sources, in the order Configure shows them (`GameSettings.pace`) */
export const PACE_SOURCES: readonly PaceSource[] = ['off', 'pb', 'wr', 'replay'];

/** a stored pace replay, field by field; null drops it (the pace then reads "no replay") */
function coercePaceReplay(v: unknown): PaceReplayRef | null {
  if (typeof v !== 'object' || v === null) return null;
  const r = v as Record<string, unknown>;
  if (typeof r.key !== 'string' || !/^[rl]:/.test(r.key) || r.key.length > 200) return null;
  if (r.alliance !== 'red' && r.alliance !== 'blue') return null;
  return {
    key: r.key,
    ...(typeof r.replayId === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(r.replayId) ? { replayId: r.replayId } : {}),
    alliance: r.alliance,
    label: typeof r.label === 'string' ? r.label.slice(0, 80) : '',
  };
}

/** what a player with nothing stored starts on, and what "Reset" goes back to: `defaultSettings()`
 *  on the newest season (`CURRENT_SEASON`, the first in every picker) */
export function newPlayerSettings(): GameSettings {
  return switchGame(defaultSettings(), CURRENT_SEASON.key);
}

export function defaultSettings(): GameSettings {
  return {
    game: 'decode',
    mode: 'match',
    alliance: 'blue',
    // the ACTIVE assists always MIRROR the robot's own (`spec.assists`) — all ON by default
    assists: { ...(DEFAULT_SPEC.assists ?? defaultAssistsFor()) },
    spec: { ...DEFAULT_SPEC },
    savedRobots: [],
    savedAutos: [],
    startIndex: 0,
    startCat: 'close',
    savedStartPoses: { close: [], far: [] },
    // GATE (index 0, close) + AUDIENCE (index 1, far) are the default per-category picks
    startMemory: { close: { index: 0, pose: null }, far: { index: 1, pose: null } },
    practiceDummies: false,
    // solo practice defaults to the 3D physics (Day 1 seam, `docs/biobuzz/plan-3d.md` §2.1);
    // the player picks '2d' for a casual or low-end run.
    practicePhysics: '3d',
    // OFF by default (plan §6). Practice is where people go to drive their own robot, and a
    // field with three strangers on it is a different exercise from the one they asked for —
    // opting in is one button, opting out of a surprise is a support question.
    practiceBots: 'off',
    audio: {
      volume: { master: 1, game: 1, shoot: 1, intake: 1, gate: 1, beep: 1, alert: 1, penalty: 1, voice: 1 },
      sounds: true,
      voice: true,
    },
    bindings: cloneBindings(DEFAULT_BINDINGS),
    autoPath: null, // Default to no auto path loaded
    autoPathEnabled: false, // Default to auto path disabled
    showEventLog: true,
    // SIMPLE, not off (owner, 2026-09-19: "default for performance statistics should include
    // simple ping and fps"). Two numbers on one line in a corner nothing else uses — the cost
    // of it being on for everybody is smaller than the cost of a player who cannot tell a bad
    // connection from a bad machine having to find a setting first.
    perfDisplay: 'simple',
    parkSpeedPct: 30,
    tankControlMode: 'normal',
    mobileLayout: coerceMobileLayout(DEFAULT_MOBILE_LAYOUT),
  };
}

// ---- PRACTICE SEATS (who else is on a practice field) ---------------------------

function coercePracticeSeat(raw: unknown): PracticeSeat | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (r.kind !== 'none' && r.kind !== 'dummy' && r.kind !== 'ai') return null;
  if (typeof r.tier !== 'string' || r.tier.length > 32) return null;
  return { kind: r.kind, tier: r.tier };
}

/** `game`'s three practice seats, or three None — at the game's default tier, so picking AI on
 *  a fresh seat starts at the difficulty the game itself suggests. */
export function practiceSeatsFor(s: GameSettings, game: GameId): PracticeSeats {
  const stored = s.practiceSeats?.[game];
  if (stored) return stored;
  const tier = simModuleFor(game).bot?.defaultTier ?? 'medium';
  return [
    { kind: 'none', tier },
    { kind: 'none', tier },
    { kind: 'none', tier },
  ];
}

/**
 * THE PRACTICE SEATS AS SETUPS: partner, opponent 1, opponent 2, each None, a Dummy or an AI
 * driver at its own tier — read by Solo practice AND Free drive (`GameController.makeWorld`).
 * The ids, sides and anchors are the format a room has, a 2v2: the partner (id 1) takes the
 * anchor the player is NOT on so the two never overlap, the opponents (2, 3) take the other
 * side's first two.
 *
 * A DUMMY is inert: `passive` makes the sim skip ALL its action compute (turret solve,
 * flywheel, fire, intake) — it only ever exists to be bumped into. An AI seat in a game with no
 * driver is None, the same way the Practice card does not offer one there. An AI seat in FREE
 * DRIVE plays as it would in teleop: there is no clock for it to read, only the field.
 *
 * `playerIndex` is the anchor the player is really on. It is `s.startIndex` unless something
 * else seats the player: a Zenith auto puts the robot where the file starts, and the partner has
 * to take the anchor away from THAT (the controller asks the auto adapter's `defaultStartNear`).
 * Reading the setting there put the partner on the auto's own start, and the two robots spawned
 * inside each other.
 *
 * Returns the setups to append after the player's (id 0) and, per AI robot id, the tier its
 * driver is to be seated at.
 */
export function practiceSetups(
  s: GameSettings,
  game: GameId,
  seed: number,
  playerIndex: number = s.startIndex,
): { setups: RobotSetup[]; botTiers: Map<number, string> } {
  const botDriver = simModuleFor(game).bot;
  const opp: Alliance = s.alliance === 'blue' ? 'red' : 'blue';
  const places: [id: number, alliance: Alliance, startIndex: number][] = [
    [1, s.alliance, playerIndex === 1 ? 0 : 1],
    [2, opp, 0],
    [3, opp, Math.min(1, startPoseCount(game) - 1)],
  ];
  const setups: RobotSetup[] = [];
  const botTiers = new Map<number, string>();
  practiceSeatsFor(s, game).forEach((pick, i) => {
    const [id, alliance, startIndex] = places[i];
    if (pick.kind === 'dummy') {
      setups.push({
        id,
        alliance,
        spec: { ...DEFAULT_SPEC, name: `Dummy ${id}`, teamName: 'Practice', teamNumber: 0 },
        assists: { ...DEFAULT_ASSISTS, autoIntake: false, autoFire: false },
        startIndex,
        passive: true,
      });
    } else if (pick.kind === 'ai' && botDriver) {
      // COERCED AT THE POINT OF USE, by the driver that owns the tier list: the stored string
      // is kept verbatim across games (see `coerceSettings`), so it may be a word this game has
      // since renamed. THE ROBOT IS THE DRIVER'S CHOICE: `BotDriver.build` is deterministic in
      // the match seed and the seat, so a restart is a new line-up and a replay carries the
      // specs in its setups; a driver without one keeps the default chassis.
      const tier = botDriver.coerceTier(pick.tier);
      botTiers.set(id, tier);
      setups.push({
        id,
        alliance,
        spec: botDriver.build?.({ seed, robotId: id, tier, alliance }) ?? {
          ...DEFAULT_SPEC,
          name: `${tier} bot`,
          teamName: 'AI',
          teamNumber: 0,
        },
        assists: { ...DEFAULT_ASSISTS },
        startIndex,
      });
    }
  });
  return { setups, botTiers };
}

/** what one control's own size and see-through may be (`MobileTweak`) */
export const TOUCH_SIZE = { min: 0.7, max: 1.5 } as const;
export const TOUCH_FADE_MAX = 0.6;
/** the buttons no layout may hide: there is no playing without them */
export const TOUCH_KEEP: readonly KeyAction[] = ['fire', 'intake'];

/** a stored `MobileLayout`, never trusted: every position on screen, every size and fade in range, and
 *  only real actions hidden or tweaked */
function coerceMobileLayout(raw: unknown): MobileLayout {
  const ml = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  const num = (v: unknown, lo: number, hi: number): number | undefined =>
    typeof v === 'number' && Number.isFinite(v) ? clamp(v, lo, hi) : undefined;
  const pos = (v: unknown, def: MobilePos): MobilePos => {
    const p = (typeof v === 'object' && v !== null ? v : {}) as Record<string, unknown>;
    return { x: num(p.x, 0, 1) ?? def.x, y: num(p.y, 0, 1) ?? def.y };
  };
  const D = DEFAULT_MOBILE_LAYOUT;
  const list: unknown[] = Array.isArray(ml.hidden) ? ml.hidden : [];
  const hidden = KEY_ACTIONS.filter((a) => list.includes(a) && !TOUCH_KEEP.includes(a));
  const stored = (typeof ml.tweaks === 'object' && ml.tweaks !== null ? ml.tweaks : {}) as Record<string, unknown>;
  const tweaks: Record<string, MobileTweak> = {};
  for (const k of ['drive', 'turn', ...KEY_ACTIONS]) {
    const t = stored[k] as Record<string, unknown> | null | undefined;
    if (typeof t !== 'object' || t === null) continue;
    const size = num(t.size, TOUCH_SIZE.min, TOUCH_SIZE.max);
    const fade = num(t.fade, 0, TOUCH_FADE_MAX);
    const out: MobileTweak = {
      ...(typeof t.pos === 'object' && t.pos !== null ? { pos: pos(t.pos, { x: 0.5, y: 0.5 }) } : {}),
      ...(size !== undefined && size !== 1 ? { size } : {}),
      ...(fade ? { fade } : {}),
    };
    if (Object.keys(out).length) tweaks[k] = out;
  }
  return {
    drive: pos(ml.drive, D.drive),
    turn: pos(ml.turn, D.turn),
    shoot: pos(ml.shoot, D.shoot),
    intake: pos(ml.intake, D.intake),
    catalyst: pos(ml.catalyst, D.catalyst),
    // absent in layouts saved before the button existed: defaulted, not dropped
    fling: pos(ml.fling, D.fling),
    bbNectar: pos(ml.bbNectar, D.bbNectar),
    scale: num(ml.scale, 0.7, 1.5) ?? 1,
    ...(ml.rightDrive === true ? { rightDrive: true } : {}),
    ...(hidden.length ? { hidden } : {}),
    ...(ml.passWithPartner === true && hidden.includes('bbPass') ? { passWithPartner: true } : {}),
    ...(Object.keys(tweaks).length ? { tweaks } : {}),
  };
}

// ---- PER-GAME loadouts (robot build + saved robots + start positions) ---------

/** the game-specific slice of the settings (what `switchGame` archives + restores) */
function pickLoadout(s: GameSettings): GameLoadout {
  return {
    spec: s.spec,
    lastStandardSpec: s.lastStandardSpec,
    savedRobots: s.savedRobots,
    startIndex: s.startIndex,
    startPose: s.startPose ?? null,
    startCat: s.startCat,
    savedStartPoses: s.savedStartPoses,
    startMemory: s.startMemory,
  };
}

/**
 * THE BASE ROBOT A GAME'S FIRST LOADOUT IS BUILT FROM — that game's own, where it has one.
 *
 * ⚠️ `DEFAULT_SPEC` IS DECODE'S CHASSIS, and seeding every game from it is not the same thing as
 * seeding every game from a neutral robot. `coerceSpec(raw, base, game)` starts from `base` and
 * overlays only the fields it reads off `raw` by name, so `coerceSpec(DEFAULT_SPEC, DEFAULT_SPEC,
 * 'biobuzz')` produced DECODE's numbers CLAMPED into BIOBUZZ's legal ranges — measured 14.5 × 16.5
 * in, 500 rpm, 0.40 flywheel inertia — rather than anything BIOBUZZ chose. Legal and playable, and
 * on tuning no one picked. `BB_DEFAULT_SPEC` exists precisely to be that seed (`games/biobuzz/
 * coerce.ts`: "a new player's first BIOBUZZ robot should be a coherent build rather than DECODE's
 * chassis with BIOBUZZ mechanism fields bolted on") and nothing reached it: it is only the DEFAULT
 * PARAMETER of `coerceBiobuzzSpec`, and `coerceSpec` always passes its own `base` explicitly.
 *
 * ⚠️ THE IDENTITY STAYS SHARED. Only the BUILD comes from the game — the name, team name and team
 * number stay `DEFAULT_SPEC`'s, so a first-run robot is still "My Robot" in every game rather than
 * a preset's name the player never typed. `BB_DEFAULT_SPEC` is `{ ...DEFAULT_SPEC,
 * ...BB_PRESETS[0] }`, and `BB_PRESETS[0]` is a preset CARD with a card's name on it.
 *
 * A map rather than a slot on `GameSimModule`: a per-game default spec is a seam worth adding the
 * day a third game wants one, and adding it now would mean a new required field on every module
 * for the sake of one entry. Chain Reaction deliberately has none — `games/chain/spawn.ts` seeds
 * from `DEFAULT_SPEC` too, so the `??` below is its answer as much as it is the fallback.
 */
const GAME_DEFAULT_SPEC: Partial<Record<GameId, RobotSpec>> = {
  biobuzz: { ...BB_DEFAULT_SPEC, name: DEFAULT_SPEC.name, teamName: DEFAULT_SPEC.teamName, teamNumber: DEFAULT_SPEC.teamNumber },
};

/** the base robot a FRESH `game` loadout is seeded from — see `GAME_DEFAULT_SPEC`. */
export function defaultSpecFor(game: GameId): RobotSpec {
  return GAME_DEFAULT_SPEC[game] ?? DEFAULT_SPEC;
}

// ---- THE STANDARD ROBOT (imported and sandbox robots play in custom rooms only) ---------------
//
// Ranked, rated challenges and record runs refuse an imported robot and a sandbox robot (`server/index.ts`, and
// `docs/area/netcode.md` IMPORTED ROBOTS). Refusing at the door is the server's job; these are the
// client's half, so a player whose ACTIVE robot is one of those is never sent to a door that will
// turn them away. They play the most recent standard robot this game had, and the picker offers
// standard robots only.

/** a robot read off storage or the account that must be a STANDARD one: coerced like any robot,
 *  and dropped (not repaired) if it is imported or a sandbox robot, since the point of the field is to
 *  hold one that is neither */
function coerceStandardSpec(raw: unknown, game: GameId): RobotSpec | undefined {
  if (typeof raw !== 'object' || raw === null || isUnrankedSpec(raw)) return undefined;
  const spec = coercePlayerSpec(raw, undefined, game);
  return isUnrankedSpec(spec) ? undefined : spec;
}

/** the build a picker compares robots by (the six fields `MatchStrategy` always has, and brake or
 *  coast, which drives differently) plus the name */
export const sameBuild = (a: RobotSpec, b: RobotSpec): boolean =>
  a.name === b.name &&
  a.length === b.length &&
  a.width === b.width &&
  a.intake === b.intake &&
  a.drivetrain === b.drivetrain &&
  a.driveRpm === b.driveRpm &&
  a.massLb === b.massLb &&
  zeroPowerOf(a) === zeroPowerOf(b) &&
  sameSandbox(a, b);

/**
 * Keep `lastStandardSpec` current as the settings change. Called from `App`'s `update()`, the one
 * choke point every settings write passes through:
 *  · the active robot is standard ⇒ it IS the last standard robot;
 *  · it just became an import or a sandbox robot, and nothing was remembered yet ⇒ keep the standard one it replaced.
 * Returns `next` itself when there is nothing to change.
 */
export function rememberStandardRobot(prev: GameSettings, next: GameSettings): GameSettings {
  if (!isUnrankedSpec(next.spec)) {
    return next.lastStandardSpec === next.spec ? next : { ...next, lastStandardSpec: next.spec };
  }
  if (!next.lastStandardSpec && prev.game === next.game && !isUnrankedSpec(prev.spec)) {
    return { ...next, lastStandardSpec: prev.spec };
  }
  return next;
}

/** the STANDARD robots this game offers where an import is not allowed: the last standard one
 *  first (the preselected card), then the active robot if it is standard, then the saved robots */
export function standardRobotChoices(s: GameSettings): RobotSpec[] {
  const out: RobotSpec[] = [];
  const add = (r: RobotSpec | undefined): void => {
    if (r && !isUnrankedSpec(r) && !out.some((o) => sameBuild(o, r))) out.push(r);
  };
  add(s.lastStandardSpec);
  add(s.spec);
  for (const r of s.savedRobots) add(r);
  return out;
}

/** what a strategy window that takes a standard robot only lists (`MatchStrategy`): the saved standard
 *  robots, or with an import or a sandbox robot active, everything that could stand in for it */
export const strategyPicks = (s: GameSettings): RobotSpec[] =>
  isUnrankedSpec(s.spec) ? standardRobotChoices(s) : s.savedRobots.filter((r) => !isUnrankedSpec(r));

/**
 * THE ROBOT TO PLAY WHERE ONLY A STANDARD ONE IS ALLOWED (ranked, record runs, a custom room on a server
 * without imports): the active robot when it is standard, else the last standard one, else a saved
 * standard robot, else this game's default. Always a standard spec.
 */
export function standardRobotFor(s: GameSettings): RobotSpec {
  if (!isUnrankedSpec(s.spec)) return s.spec;
  const seed = defaultSpecFor(s.game);
  return standardRobotChoices(s)[0] ?? coercePlayerSpec(seed, seed, s.game);
}

// ---- A BUILD WITHOUT THE IMPORTER (`importerEnabled`, src/seasonVisibility.ts) -----------------
//
// Such a build can still meet a stored import: an account written by a build that has one. It
// HIDES it and keeps it. `App` holds the stored settings and renders every screen from
// `withoutImport(stored)`, and runs every write through `keepImportActive`, so nothing an import
// carries is lost and no screen needs its own check. Both are pure, for smoke.

/**
 * The settings a build without the importer shows: an imported active robot is replaced by the robot
 * played where an import is not allowed (`standardRobotFor`), with its assists as `MatchStrategy`
 * takes them. `s` itself when the active robot is standard. Archived loadouts, saved robots and
 * `lastStandardSpec` are untouched.
 */
export function withoutImport(s: GameSettings): GameSettings {
  if (!isImportedSpec(s.spec)) return s;
  const spec = standardRobotFor(s);
  return { ...s, spec, assists: spec.assists ?? s.assists };
}

/**
 * A write from a screen that was shown `shown = withoutImport(stored)`, made safe to store: the
 * stored import stays the active robot with its assists, and a standard robot picked or edited there
 * becomes `lastStandardSpec`, which is what `withoutImport` shows next (`MatchStrategy`'s pick does
 * the same). A write that left the robot as shown keeps `lastStandardSpec` as it was. `next` itself
 * when the stored robot is standard, when `next` carries an import, or when the game changed
 * (`switchGame` runs on the stored copy, never on this one).
 */
export function keepImportActive(stored: GameSettings, shown: GameSettings, next: GameSettings): GameSettings {
  if (!isImportedSpec(stored.spec) || isImportedSpec(next.spec) || next.game !== stored.game) return next;
  const edited = next.spec !== shown.spec && JSON.stringify(next.spec) !== JSON.stringify(shown.spec);
  return { ...next, spec: stored.spec, assists: stored.assists, ...(edited ? { lastStandardSpec: next.spec } : {}) };
}

/** a fresh loadout for a game: its default robot + empty libraries */
function defaultLoadout(game: GameId): GameLoadout {
  const d = defaultSettings();
  const seed = defaultSpecFor(game);
  return {
    // BOTH arguments are the game's own seed, not just the base: `coerceSpec` builds its output
    // from `base` plus the fields it reads off the raw input, and the BIOBUZZ arm additionally
    // carries `bbMech`/`heightIn`/`stowHeightIn`/`bbPassTarget`/`massLb` across from the RAW
    // object by name. Passing the seed as `base` alone would drop every one of them.
    spec: coercePlayerSpec(seed, seed, game),
    // KEY PRESENT, value absent: `switchGame` spreads this over the flat settings, and an absent KEY
    // would leave the game it just left holding its standard robot in this one
    lastStandardSpec: undefined,
    savedRobots: [],
    startIndex: d.startIndex,
    startPose: null,
    startCat: d.startCat,
    savedStartPoses: { close: [], far: [] },
    startMemory: d.startMemory,
  };
}

/** clamp one remembered start SELECTION (a preset index or a custom pose) for `game`.
 * Module-scope because BOTH readers need it — `coerceSettings` for the active game and
 * `coerceLoadout` for an archived one, which used to drop the stored value on the floor. */
function coerceStartSel(raw: unknown, fallback: StartSel, game: GameId): StartSel {
  if (typeof raw !== 'object' || raw === null) return fallback;
  const r = raw as Record<string, unknown>;
  const index = typeof r.index === 'number' && Number.isFinite(r.index)
    ? clamp(Math.round(r.index), -1, startPoseCount(game) - 1)
    : fallback.index;
  const pose = r.pose == null ? null : coerceStartPose(r.pose);
  return { index, pose };
}

/** validate an archived loadout (spec + saved robots clamped for THAT game; start fields
 * light-checked). Written from already-clean data, so this mostly guards a hand-edited store. */
function coerceLoadout(raw: unknown, game: GameId): GameLoadout {
  const d = defaultLoadout(game);
  if (typeof raw !== 'object' || raw === null) return d;
  const r = raw as Record<string, unknown>;
  const saves = (x: unknown): StartPose[] =>
    Array.isArray(x)
      // capped at the SUPPORTER ceiling, never the free one — see the comment on
      // MAX_SAVED_STARTS_SUPPORTER. Slicing to 2 here would delete a paying
      // supporter's saved poses on any load before the entitlement resolves.
      ? x.map((p) => coerceStartPose(p)).filter((p): p is StartPose => p !== null).slice(0, MAX_SAVED_STARTS_SUPPORTER)
      : [];
  const sp = typeof r.savedStartPoses === 'object' && r.savedStartPoses !== null
    ? (r.savedStartPoses as Record<string, unknown>)
    : {};
  return {
    spec: r.spec !== undefined ? coercePlayerSpec(r.spec, DEFAULT_SPEC, game) : d.spec,
    lastStandardSpec: coerceStandardSpec(r.lastStandardSpec, game),
    savedRobots: Array.isArray(r.savedRobots)
      ? r.savedRobots.slice(0, MAX_SAVED_ROBOTS).map((x) => coercePlayerSpec(x, undefined, game))
      : d.savedRobots,
    startIndex: typeof r.startIndex === 'number' && Number.isFinite(r.startIndex)
      ? clamp(Math.round(r.startIndex), 0, startPoseCount(game) - 1)
      : d.startIndex,
    startPose: r.startPose == null ? null : coerceStartPose(r.startPose),
    startCat: r.startCat === 'far' ? 'far' : 'close',
    savedStartPoses: { close: saves(sp.close), far: saves(sp.far) },
    // the STORED memory, coerced — not the default. Returning `d.startMemory` here threw the
    // archived game's remembered start away on every load: switch to it and its close/far
    // picks were back at anchors 0 and 1, whatever the player had left them on.
    startMemory: (() => {
      const m = typeof r.startMemory === 'object' && r.startMemory !== null
        ? (r.startMemory as Record<string, unknown>)
        : {};
      return {
        close: coerceStartSel(m.close, d.startMemory.close, game),
        far: coerceStartSel(m.far, d.startMemory.far, game),
      };
    })(),
  };
}

/** switch the ACTIVE game, swapping the flat robot/start fields to that game's OWN copy
 * (archiving the game we're leaving first) so the robot build, saved robots and start
 * positions never bleed across games. Assists ride the restored ROBOT (`spec.assists`), so
 * each game keeps its own drive frame + automation too. */
export function switchGame(s: GameSettings, game: GameId): GameSettings {
  if (game === s.game) return s;
  const loadouts: Partial<Record<GameId, GameLoadout>> = { ...(s.loadouts ?? {}) };
  loadouts[s.game] = pickLoadout(s); // archive the game we're leaving
  const restore = loadouts[game] ?? defaultLoadout(game); // restore the one we enter
  delete loadouts[game]; // it becomes the active (flat) copy, not an archive entry
  return {
    ...s,
    game,
    loadouts,
    ...restore,
    assists: coerceAssists(restore.spec.assists, PLAYER_ASSISTS),
  };
}

type AudioVolume = GameSettings['audio']['volume'];

/** the legacy ON/OFF pair an older client would read, derived from the levels.
 * Seven categories can't map onto two switches exactly — `sounds` mirrors the old
 * master switch (is ANY audio audible) and `voice` the old voice-lines toggle. */
function audioMirrors(av: AudioVolume): { sounds: boolean; voice: boolean } {
  const anyEffect =
    av.game > 0 || av.shoot > 0 || av.intake > 0 || av.gate > 0 || av.beep > 0 || av.alert > 0 || av.penalty > 0;
  return {
    sounds: av.master > 0 && (anyEffect || av.voice > 0),
    voice: av.master > 0 && av.voice > 0,
  };
}

/** Re-derive the legacy mirrors after a settings EDIT. `coerceSettings` does this
 * on every load, but a slider drag writes the live object straight to localStorage
 * and the account without passing through coerce — so App's `update()` (the one
 * choke point feeding both) runs this to keep the persisted blob consistent for
 * old clients. Returns `s` unchanged when the mirrors already agree. */
export function syncAudioMirrors(s: GameSettings): GameSettings {
  const m = audioMirrors(s.audio.volume);
  if (s.audio.sounds === m.sounds && s.audio.voice === m.voice) return s;
  return { ...s, audio: { ...s.audio, ...m } };
}

/** validate an arbitrary settings object field by field — anything stale,
 * missing, or corrupt falls back to its default. Shared by the localStorage
 * load and the per-account (server) load, so both paths sanitize identically. */
export function coerceSettings(raw: unknown): GameSettings {
  const out = defaultSettings();
  try {
    if (typeof raw !== 'object' || raw === null) return out;
    const s = raw as Record<string, unknown>;
    if (isGameId(s.game)) out.game = s.game;
    if (s.mode === 'match' || s.mode === 'free') out.mode = s.mode;
    if (s.alliance === 'red' || s.alliance === 'blue') out.alliance = s.alliance;
    // assists + spec share ONE validation path with the server (coerceAssists /
    // coerceSpec in sim/spawn): a hand-edited localStorage spec is clamped to the
    // same legal ranges as a spoofed wire spec, so both surfaces agree exactly.
    // Spec is coerced FIRST because its drivetrain decides the active-assist fallback.
    if (s.spec !== undefined) out.spec = coercePlayerSpec(s.spec, out.spec, out.game);
    /**
     * A BLOB THAT NAMES A GAME BUT CARRIES NO ROBOT still gets that game's OWN seed, not DECODE's
     * — `out.spec` came from `defaultSettings()`, whose `game` is always `'decode'`.
     *
     * ⚠️ ONLY WHEN THERE IS NO STORED ROBOT. The branch above is untouched on purpose: for a
     * spec that really was saved, `base` is only a source of fallbacks for fields that are absent
     * or unreadable, and moving it would silently re-tune robots people have already built. This
     * is the same "seed a fresh loadout" case `defaultLoadout` handles, reached by the other
     * door: an account blob written before a game's builder was ever opened, or a hand-edited
     * store.
     */
    else if (out.game !== 'decode') {
      const seed = defaultSpecFor(out.game);
      out.spec = coercePlayerSpec(seed, seed, out.game);
    }
    // ASSISTS RIDE THE ROBOT. `spec.assists` (already coerced above, defaulting all-ON) is
    // the stored preference; the flat `assists` is just its ACTIVE mirror, so the two can
    // never drift.
    //
    // MIGRATION off the old model: pre-assists-on-spec saves kept the choice in the flat
    // `assists` (and a per-drivetrain library that is now gone). If the stored spec carried
    // no assists of its own, adopt that flat value onto the robot so an existing player's
    // settings survive; only a save with neither falls back to all-ON.
    const specAssists = (s.spec as { assists?: unknown } | undefined)?.assists;
    if (specAssists === undefined && s.assists !== undefined) {
      out.spec = { ...out.spec, assists: coerceAssists(s.assists, PLAYER_ASSISTS) };
    }
    out.assists = coerceAssists(out.spec.assists, PLAYER_ASSISTS);
    // the last STANDARD robot (ranked / record fall back to it while the active one is imported):
    // coerced like any robot, and dropped, not repaired, if it is an import
    const lastStandard = coerceStandardSpec(s.lastStandardSpec, out.game);
    if (lastStandard) out.lastStandardSpec = lastStandard;
    // saved libraries: validate each entry through the same coercers, cap the count
    if (Array.isArray(s.savedRobots)) {
      out.savedRobots = s.savedRobots.slice(0, MAX_SAVED_ROBOTS).map((r) => coercePlayerSpec(r, undefined, out.game));
    }
    // `savedAutos` (the `.pp` library) is NOT read back: that import is gone (owner, 2026-09-25),
    // so a stored library is dropped here and never reaches a world. Autos are Zenith files now
    // (`src/auto/library.ts`, device-local).
    if (typeof s.startIndex === 'number') {
      out.startIndex = clamp(Math.round(s.startIndex), 0, startPoseCount(out.game) - 1);
    }
    // custom start pose: structural + field-bounds only here (G304 legality is
    // enforced spec+alliance-aware at spawn via coerceSetup). null ⇒ use preset.
    if ('startPose' in s) out.startPose = s.startPose == null ? null : coerceStartPose(s.startPose);
    if (s.startCat === 'close' || s.startCat === 'far') out.startCat = s.startCat;
    // saved start-position library: coerce each pose, cap per category
    const coerceSaves = (raw: unknown): StartPose[] =>
      Array.isArray(raw)
        ? raw.map((p) => coerceStartPose(p)).filter((p): p is StartPose => p !== null).slice(0, MAX_SAVED_STARTS_SUPPORTER)
        : [];
    if (typeof s.savedStartPoses === 'object' && s.savedStartPoses !== null) {
      const sp = s.savedStartPoses as Record<string, unknown>;
      out.savedStartPoses = { close: coerceSaves(sp.close), far: coerceSaves(sp.far) };
    }
    // per-category memory: clamp index, coerce pose (see `coerceStartSel`)
    if (typeof s.startMemory === 'object' && s.startMemory !== null) {
      const m = s.startMemory as Record<string, unknown>;
      out.startMemory = {
        close: coerceStartSel(m.close, out.startMemory.close, out.game),
        far: coerceStartSel(m.far, out.startMemory.far, out.game),
      };
    }
    // the NON-active games' archived loadouts (robot + saved robots + start positions), so a
    // game switch restores that game's own build/library. The active game lives in the flat
    // fields above and is never kept in the archive.
    if (typeof s.loadouts === 'object' && s.loadouts !== null) {
      const lo = s.loadouts as Record<string, unknown>;
      const archive: Partial<Record<GameId, GameLoadout>> = {};
      for (const g of GAME_IDS) {
        if (g !== out.game && lo[g] !== undefined) archive[g] = coerceLoadout(lo[g], g);
      }
      out.loadouts = archive;
    }
    if (typeof s.practiceDummies === 'boolean') out.practiceDummies = s.practiceDummies;
    if (s.practicePhysics === '2d' || s.practicePhysics === '3d') out.practicePhysics = s.practicePhysics;
    // `runLength` is NOT read back: its picker is gone (2026-10-12), so a stored 'auto' left Solo practice and
    // record runs ending at the AUTO buzzer with nothing on screen to change it. A room has its own setting.
    /**
     * THE BOT TIER IS COERCED BY THE GAME THAT HAS ONE — and PRESERVED by the game that does not.
     *
     * `tiers` is opaque on the seam so a game can rename a difficulty without a shared edit, so
     * the only honest validation is the active module's own `coerceTier`, which also answers for
     * a tier that was legal when it was saved and is not any more.
     *
     * ⚠️ **A GAME WITH NO DRIVER MUST NOT FOLD IT TO `'off'`.** Measured in a browser: set
     * Opponents to Hard in BIOBUZZ, visit DECODE (which has no AI), come back — and the setting
     * was gone, because every load coerces against the ACTIVE game and DECODE's answer for any
     * tier is "there is no such thing". `switchGame` deliberately does not archive this field
     * per game (it is a practice preference, not part of a loadout), so the round trip has to be
     * lossless. Keeping the string costs nothing: it is unreachable while the active game has no
     * driver, and the two places that USE it — `GameController.makeWorld` and the Practice
     * control — resolve it through that game's own `coerceTier` at the point of use, which is
     * where the question can actually be answered.
     *
     * Bounded rather than trusted: this is localStorage and a synced account blob, so a
     * megabyte of junk must not ride in a field nothing will ever read.
     */
    if (typeof s.practiceBots === 'string' && s.practiceBots.length <= 32) {
      const bot = simModuleFor(out.game).bot;
      out.practiceBots = s.practiceBots === 'off' || !bot ? s.practiceBots : bot.coerceTier(s.practiceBots);
    }
    // PRACTICE SEATS, entry by entry: an unknown game id is dropped, a game's entry is exactly
    // three seats or it is dropped whole, and a tier is bounded but kept VERBATIM — the same
    // reasoning as `practiceBots` above, resolved by the game's own `coerceTier` at use.
    if (typeof s.practiceSeats === 'object' && s.practiceSeats !== null) {
      const ps = s.practiceSeats as Record<string, unknown>;
      const seats: Partial<Record<GameId, PracticeSeats>> = {};
      for (const g of GAME_IDS) {
        const list = ps[g];
        if (!Array.isArray(list) || list.length !== 3) continue;
        const clean = list.map(coercePracticeSeat);
        if (clean.every((x): x is PracticeSeat => x !== null)) seats[g] = clean as PracticeSeats;
      }
      out.practiceSeats = seats;
    }
    if (typeof s.audio === 'object' && s.audio !== null) {
      const au = s.audio as Record<string, unknown>;
      const vol = au.volume;
      if (typeof vol === 'object' && vol !== null) {
        const v = vol as Record<string, unknown>;
        // MIGRATION: `sfx` was one level behind a slider labelled "Beeping" that
        // actually drove the shooter, the intake, the gate AND the countdown beep.
        // Seed all four from it FIRST, so a player who had turned it down keeps that
        // choice, then let any explicit new key override.
        const legacy = v.sfx;
        if (typeof legacy === 'number' && Number.isFinite(legacy)) {
          const n = clamp(legacy, 0, 1);
          out.audio.volume.shoot = n;
          out.audio.volume.intake = n;
          out.audio.volume.gate = n;
          out.audio.volume.beep = n;
        }
        // `penalty` is a NEW key (2026-11-04): an older client drops it when it saves, and the
        // next load here reads the default — a level lost, never a mute gained
        for (const k of ['master', 'game', 'shoot', 'intake', 'gate', 'beep', 'alert', 'penalty', 'voice'] as const) {
          const n = v[k];
          if (typeof n === 'number' && Number.isFinite(n)) out.audio.volume[k] = clamp(n, 0, 1);
        }
      } else {
        // LEGACY boolean-only shape: a pre-slider save, or a blob that round-tripped
        // through an old client (which drops `volume` when it saves). Map the two
        // switches onto levels so nobody's deliberate mute comes back un-muted.
        if (au.sounds === false) out.audio.volume.master = 0;
        if (au.voice === false) out.audio.volume.voice = 0;
      }
    }
    // re-derive the legacy mirrors from the levels every time, so they can never
    // drift from the sliders (see the `audio` type for why they still exist)
    Object.assign(out.audio, audioMirrors(out.audio.volume));
    if (typeof s.showEventLog === 'boolean') out.showEventLog = s.showEventLog;
    if (typeof s.communityToasts === 'boolean') out.communityToasts = s.communityToasts;
    /**
     * THE PERFORMANCE READ-OUT'S LEVEL, and the one migration it needs.
     *
     * An absent value takes the default (`simple`), which is what every settings blob written
     * before this field existed carries — and that is the intended outcome, not an accident of
     * the coercer: the owner asked for fps + ping to be on out of the box, so a returning
     * player gets it on the same terms as a new one.
     *
     * `true`/`false` are accepted because the read-out's ancestors were switches — the
     * `?perf=1` line and the 3D-only Graphics overlay — and anything that round-trips a
     * boolean through this field means "on" rather than "reset me".
     */
    if (PERF_DISPLAY_LEVELS.includes(s.perfDisplay as PerfDisplay)) {
      out.perfDisplay = s.perfDisplay as PerfDisplay;
    } else if (typeof s.perfDisplay === 'boolean') {
      out.perfDisplay = s.perfDisplay ? 'simple' : 'off';
    }
    if (PACE_SOURCES.includes(s.pace as PaceSource)) out.pace = s.pace as PaceSource;
    if (typeof s.paceReplays === 'object' && s.paceReplays !== null) {
      const pr: Partial<Record<GameId, PaceReplayRef>> = {};
      for (const g of GAME_IDS) {
        const ref = coercePaceReplay((s.paceReplays as Record<string, unknown>)[g]);
        if (ref) pr[g] = ref;
      }
      out.paceReplays = pr;
    }
    if (typeof s.parkSpeedPct === 'number') {
      out.parkSpeedPct = clamp(Math.round(s.parkSpeedPct), 0, 100);
    }
    if (typeof s.preferredServerId === 'string') {
      out.preferredServerId = s.preferredServerId;
    }
    if (s.tankControlMode === 'traditional' || s.tankControlMode === 'normal') {
      out.tankControlMode = s.tankControlMode;
    }
    out.mobileLayout = coerceMobileLayout(s.mobileLayout);
    out.bindings = mergeBindings(s.bindings);

    // `autoPath` / `autoPathEnabled` are not read back either (see `savedAutos` above): the
    // defaults stand, no path and off.

  } catch {
    /* corrupt data — defaults */
  }
  return out;
}

/**
 * Has this ORIGIN ever saved settings? — i.e. is `loadSettings()` about to hand back
 * `defaultSettings()` because there is nothing stored, rather than a real saved pick.
 *
 * It exists for the Discord Activity's season default (`App.tsx`), which may override the
 * default season but must never override a season the player chose. `loadSettings` cannot
 * answer this itself: it returns the same object either way, so the caller cannot tell a
 * fresh device from somebody who deliberately picked DECODE.
 *
 * ⚠️ ORIGIN, not device. An activity is served from `<app-id>.discordsays.com`, so its
 * storage is a different bucket from `playdsim.com` — a web player's saved settings are
 * invisible in there, and a first launch is always "nothing stored".
 *
 * ── ⚠️ WHAT IT DOES NOT ANSWER, AND WHY THAT IS LEFT STANDING ──────────────────────────────
 * It is a bare KEY-PRESENCE test, and `App`'s first-mount effect calls `saveSettings` on every
 * web load unconditionally. So the literal question it answers is **"has this app ever mounted
 * on this origin"**, not "did a human choose a season" — one load, touching nothing, is enough
 * to make it true for ever.
 *
 * That is very nearly the same question for the caller that has it, and deliberately so: the
 * seed fires on the FIRST load of an origin, that load then persists `game: 'biobuzz'`, and
 * every later launch reads BIOBUZZ back out of storage rather than out of the seed. The seed is
 * sticky through the saved blob, so "seeded once" and "seeded every time" are the same experience
 * — which is why this is not the fragile inference it looks like.
 *
 * The residue is exactly one population: an origin whose blob was written BEFORE the seed
 * shipped. Those players are never seeded, because the key is already there. It is a CLOSED set
 * — pre-ship testers and the shared localhost/tunnel origins the activity is emulated on — and it
 * cannot grow, since a genuinely new origin has no key by definition. The visible symptom is that
 * an author testing their own change can land on DECODE while a teammate lands on BIOBUZZ.
 *
 * FIXING IT PROPERLY MEANS A MARKER WRITTEN WHERE A HUMAN ACTUALLY PICKS, not a sharper reading
 * of this key, and there is no such site in this file to write it from: `switchGame` is called by
 * the season picker, but also by the URL-prefix resolver, by `popstate`, by an invite, by a
 * challenge, and by the activity's own seed — five callers, four of which are not a choice.
 * Inferring intent from anything stored is guesswork; the honest shape is an explicit "the player
 * picked this" flag set by the picker's own handler. That is an `App.tsx`/`HomeMenu` change, it
 * buys a closed and shrinking population nothing, and it is not made here.
 */
export function hasStoredSettings(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) !== null;
  } catch {
    return false; // storage blocked (private mode, a throwing accessor) — treat as fresh
  }
}

/** load persisted settings from localStorage (validated field by field) */
export function loadSettings(): GameSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultSettings();
    return coerceSettings(JSON.parse(raw));
  } catch {
    return defaultSettings();
  }
}

export function saveSettings(s: GameSettings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  } catch {
    /* storage full or unavailable — settings just won't persist */
  }
}
/**
 * SANDBOX ROBOTS ON THE WIRE — where one may go (`src/sim/sandbox.ts` is what one is).
 *
 * The rule is an imported robot's (`src/net/imported.ts`): solo practice, Free Drive, custom rooms and
 * LAN rooms, and never the ranked queue, a staged ranked room or a record room, enforced server-side at
 * the same doors by the same function (`importAdmission`). Two things differ. A sandbox robot does not
 * wait for the importer to ship (`IMPORTER_CHANNELS`): it is a robot built in the builder, with nothing
 * to relay and nothing to moderate. And its capability is its own (`SANDBOX_CAP`): a build from before
 * it drops `spec.sandbox` in `coerceSpec`, so in a room with one it would predict a different robot.
 *
 * The host's "not allowed" setting (`RoomSettings.importedRobots`) covers both kinds.
 * Imports nothing, for the reason `imported.ts` does not.
 */

/**
 * Client and server capability: this build plays sandbox robots. A HARD gate, like `'robotImport'`.
 *
 * ⚠️ `'sandbox2'` SINCE THE RANGES WERE OPENED (2026-12-26, `src/sim/sandboxLimits.ts`). `'sandbox'` is
 * what the builds before said, and their coercer puts a 1200-rpm robot at 600 and steps every sandbox
 * robot by older rules, so one in a room with this build predicts a different robot. The old word is
 * advertised by nobody now: such a client is asked to refresh, and an older server is not offered one.
 */
export const SANDBOX_CAP = 'sandbox2';

/** a replay container that holds a sandbox robot is stamped with this and no other, so a build that
 *  cannot play one refuses it as `'future'` rather than re-simulating the wrong robot. It was 6 before
 *  the ranges were opened, and a build that reads only 6 would clamp this one's numbers. */
export const REPLAY_FORMAT_SANDBOX = 7;

/** ...and one that holds a STANDARD robot a build from before sandbox robots would rewrite
 *  (`olderBuildRewrites`, `src/sim/standard.ts`). Sandbox replays recorded before 7 are 6 as well, so a
 *  stamp never says there is a sandbox robot in it: `replayHasSandbox` asks the setups. */
export const REPLAY_FORMAT_REWRITES = 6;

/** does this spec (anything shaped like one, typically straight off the wire) carry sandbox settings? */
export function isSandboxSpec(spec: unknown): boolean {
  if (typeof spec !== 'object' || spec === null) return false;
  const s = (spec as { sandbox?: unknown }).sandbox;
  return typeof s === 'object' && s !== null && !Array.isArray(s);
}

/** `spec` without its sandbox settings: the same object when it has none. What is left still carries the
 *  numbers they allowed, so a caller fielding it coerces it afterwards. */
export function stripSandbox<T extends object>(spec: T): T {
  if (!isSandboxSpec(spec)) return spec;
  const out = { ...spec } as T & { sandbox?: unknown };
  delete out.sandbox;
  return out;
}

export function setupsHaveSandbox(setups: readonly { spec?: unknown }[] | null | undefined): boolean {
  return !!setups && setups.some((s) => isSandboxSpec(s?.spec));
}

/** does this replay container (raw or sanitised) hold a sandbox robot? By its setups and never its stamp:
 *  a ranked, record or practice replay of a standard robot shares a stamp with an older sandbox one */
export function replayHasSandbox(replay: unknown): boolean {
  if (typeof replay !== 'object' || replay === null) return false;
  const { setups } = replay as { setups?: unknown };
  return Array.isArray(setups) && setupsHaveSandbox(setups as { spec?: unknown }[]);
}

export function hasSandboxCap(caps: readonly string[] | undefined): boolean {
  return !!caps?.includes(SANDBOX_CAP);
}

/** the sandbox half of what a room knows about its robots (`ImportRoomState.sandbox`) */
export interface SandboxRoomState {
  /** may one play here: a custom or LAN room whose host allows it */
  allows: boolean;
  /** a seat's robot, or the match being played, is one */
  has: boolean;
  /** some seat or watcher does not advertise `SANDBOX_CAP` */
  capless: boolean;
  /** the host's setting is why `allows` is false (the import's own `hostOff` also needs the importer open) */
  hostOff?: boolean;
}

// ---- the sentences ------------------------------------------------------------------

export const SANDBOX_REFUSED_RANKED =
  'Couldn’t start matchmaking with a sandbox robot. Ranked uses a standard robot, so pick one of your saved robots and try again.';
export const SANDBOX_REFUSED_HERE =
  'Couldn’t use a sandbox robot here. This room uses a standard robot, so pick one of your saved robots and try again.';
export const SANDBOX_ROOM_NEEDS_UPDATE =
  'Couldn’t join this room. It has a sandbox robot that your version of DSIM can’t play. Refresh the page to update, then try again.';
export const SANDBOX_MEMBER_NEEDS_UPDATE =
  'Couldn’t use a sandbox robot. Someone in this room is on an older version of DSIM. Pick a standard robot, or ask them to refresh the page.';
/** the host pressed START with a sandbox robot and a seat or watcher that cannot play it */
export const SANDBOX_START_REFUSED =
  'Couldn’t start the match. Someone here is on an older version of DSIM and can’t play a sandbox robot. Ask them to refresh the page, or pick a standard robot.';
export const SANDBOX_HOST_OFF =
  'Couldn’t use a sandbox robot here. The host allows standard robots only in this room, so pick one of your saved robots and try again.';

/** `importAdmission`'s sandbox half: null when `who` may come in. A room state from before sandbox robots
 *  (`state` absent) takes none. */
export function sandboxAdmission(
  state: SandboxRoomState | undefined,
  who: { sandbox: boolean; caps: readonly string[] | undefined },
): string | null {
  const cap = hasSandboxCap(who.caps);
  if (who.sandbox) {
    if (!state?.allows) return state?.hostOff ? SANDBOX_HOST_OFF : SANDBOX_REFUSED_HERE;
    if (!cap) return SANDBOX_ROOM_NEEDS_UPDATE;
    return state.capless ? SANDBOX_MEMBER_NEEDS_UPDATE : null;
  }
  return state?.has && !cap ? SANDBOX_ROOM_NEEDS_UPDATE : null;
}

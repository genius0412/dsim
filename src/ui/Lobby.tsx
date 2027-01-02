import { lazy, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import type { GameSettings } from '../game';
import type { Alliance, GameSettings as GS, RobotSpec, StartCat, StartPose } from '../types';
import { MAX_PRELOAD, START_POSES } from '../config';
import { CHAIN_START_POSES } from '../games/chain/config';
import { StartPositionEditor } from './StartPositionEditor';
import { savedStartCap } from './startPositions';
import { categoryDefaultIndex, derivedRole } from '../net/startRoles';
import { botLabel } from './SoloSetup';
import { useAds } from '../ads/AdsProvider';
import { ChainStartEditor } from './ChainStartEditor';
import { moduleFor } from '../games';
import { serverPhysics } from '../games/types';
import { selectStart, switchCategory, saveStart, deleteSavedStart, indexCategory, startSelectionLegal } from './startPositions';
import { useRoleSwap, useDismissable } from './useRoleSwap';
import { RoleSwapBar } from './RoleSwapBar';
import { Menu } from './Menu';
import { teamLine } from './robotLabels';
import { BuildLine } from './BuildLine';
import { RobotCard } from './RobotCard';
import { gameServers, lanActive, multiServer, roomServerUrl, roomServerUrlWith, selectedServer } from '../net/env';
import { roomJoinRegion } from '../net/roomRegion';
import { clearPendingLanRoom, takePendingLanRoom } from '../lan/pending';
import type { ResumedRoom } from './roomReturn';
import { WebSocketTransport, type Transport } from '../net/transport';
import { LobbyClient, type MatchStart, type SeatClaim } from '../net/lobbyClient';
import { ServerSession } from '../net/serverSession';
import { coerceRoomSettings, roomCapacity, CUSTOM_ROOM_WATCHERS, ROOMS3_CAP, type RoomSettings, type BotPatch, type LobbyPlayer, type QueueMode, type RoomConfig, type ErrorCode, type RoomWatcher } from '../net/protocol';
import type { NetSession } from '../net/session';
import { useServerNotice } from '../net/notice';
import { generateRoomCode, normalizeRoomCode, isValidRoomCode, ROOM_CODE_LENGTH } from '../net/roomCode';
import { barStatus, canWatch, entryTitle, hostMoveOffered, retriesAsRecord, roomTitle, seatFree, watchesOnRefusal, type PendingSeat, type SeatTo } from './lobbyRules';
import { RoomScreen, type RoomBots, type RoomHostPanel } from './RoomScreen';
import { PhoneRoom } from './PhoneRoom';
import { useIsPhone } from './device';
import { ConsoleHead } from './ConsoleHead';
import { roomLinkUrl, roomScreenGone, roomWithoutAddress, showRoomAddress, dropRoomAddress } from './roomLink';
import { madeByMyJoin } from './roomLinkRules';
import { useEscape } from './useEscape';
import { DISCORD_REGION } from '../net/discordActivity';
import { roomServerHas, roomTakesImportedRobots, roomTakesImportSettings, roomTakesSandboxRobots, roomTakesImportVisuals, serverCaps } from '../net/api';
import { importVisuals, ownLookLine } from '../net/importVisualsClient';
import { getShareOwnLook, getShowOthersImported, subscribeShareOwnLook, subscribeShowOthersImported } from '../net/importVisualsPref';
import { IMPORT_FELL_BACK, IMPORT_HOST_OFF_CODE, IMPORTS2_CAP, isImportedSpec } from '../net/imported';
import { isSandboxSpec } from '../net/sandbox';
import { isRobotRefusal, isUnrankedSpec } from '../net/unranked';
import { sameSandbox } from '../sim/sandbox';
import { ShareLookDialog } from './ShareLookDialog';
import { ShareLookRow } from './ShareLookRow';
import { standardRobotFor } from '../settings';
import { zeroPowerOf } from '../sim/zeroPower';
import { activeZenithAuto, activeZenithAutoId, zenithAutoById } from '../auto/library';
import { LoadBoundary } from './LoadBoundary';
import { ZENITH_AVAILABLE, autosMentioned } from '../auto/available';

const RoomAutoPicker = lazy(() => import('./RoomAutoPicker').then((m) => ({ default: m.RoomAutoPicker })));
import { announcePhysicsReady, preloadRoomPhysics } from '../net/roomPhysics';
import { EngineWait, useEngineGate } from './engineGate';
import { preloadRoomView } from '../net/roomView';
import { MatchStrategy } from './MatchStrategy';
import type { RoomInvite } from '../net/api';
import { FriendsPanel, type RoomInviteTarget } from './FriendsPanel';
import { copyText } from './copyText';
import { useLibrary } from '../robotImport/ui/useLibrary';
import { importerEnabled } from '../seasonVisibility';
import { libraryEntryFor } from '../robotImport/libraryIds';

interface Props {
  /** wraps a pre-connection page in the app shell (App's `shell`); live-socket states stay full-screen */
  shell: (body: ReactNode) => JSX.Element;
  settings: GameSettings;
  onSettingsChange: (s: GameSettings) => void;
  onStart: (session: NetSession) => void;
  /** the host started a room this screen was only WATCHING (`spectating`): a spectator session
   *  takes the socket. Absent ⇒ it goes to `onStart`, which is right where nothing is rejoinable. */
  onWatchStart?: (session: NetSession) => void;
  onCancel: () => void;
  /** what this room runs. Default: a versus custom room (2v2). Pass a record/duo
   * config to run this same lobby as a 2v0 co-op record run (opponent-free). */
  config?: RoomConfig;
  /** is SOME account signed in — friends invitations need an account on both ends */
  signedIn?: boolean;
  /** Saved DSIM display name, never the immutable auth-provider name. */
  displayName?: string | null;
  /** Account context forwarded into the persistent room friends panel. */
  myUserId?: string | null;
  onOpenProfile: (username: string) => void;
  onJoinInvite: (invite: RoomInvite) => void;
  onSpectate: (room: string, region?: string) => void;
  /** create this room PUBLIC, so it shows in Browse rooms. Only a signed-in host can (the server
   *  lists no other), so it is ignored signed out. Read once, when the room is created. */
  listed?: boolean;
  /**
   * CREATE THE ROOM ON MOUNT (Browse rooms' Private room / Public room, Play's New room). There is
   * no form in between any more: the name is the account's (or the last one used), the region the
   * player's own, and the shape a 2v2 the host reshapes in the room. An ordinary room only; a duo
   * record keeps its entry screen, where the partner types the code.
   */
  create?: boolean;
  /**
   * A LIVE SOCKET COMING BACK FROM A FINISHED MATCH, rather than a code to dial.
   *
   * The host recycled the room: the server cleared its world, kept everyone's seat, and
   * told each client so. This screen adopts that connection instead of joining — see
   * `ResumedRoom`. Consumed once, on mount.
   */
  resume?: ResumedRoom;
  /** a room code to join automatically on mount (a friend's invite, clicked
   * from elsewhere in the app) — calls the exact same `join()` a manual code
   * entry does, just triggered once at mount instead of by a button click. */
  autoJoin?: string;
  /**
   * WHICH MACHINE that room is on (the host's region).
   *
   * A custom room code is bare — no `<region>-` prefix for the proxy to route on — so
   * connecting without this lands on whichever machine is nearest to US. When the two
   * players had picked different servers that machine had no such room and made an empty
   * one with the same code: two lobbies, one code, and no error anywhere. Absent ⇒ an older
   * invite, which falls back to our own pick.
   */
  autoJoinRegion?: string;
  /** fired once `autoJoin` has been consumed, so the caller can clear its
   * one-shot pending state and a later normal visit doesn't re-trigger it */
  onAutoJoinConsumed?: () => void;
  /** `autoJoin` is a code the player TYPED (Browse rooms), so nothing says what kind of room it is */
  autoJoinTyped?: boolean;
  /** `autoJoin` is to WATCH (a friend's room, a code from Watch): attach as a watcher, take no seat */
  autoJoinWatch?: boolean;
  /** `autoJoin` is a code the player was GIVEN (typed, a Browse row, a link): a room nobody has open is
   *  said, not made. Off for an invite, whose host may still be on the way in, and for a reload */
  autoJoinFind?: boolean;
  /** the settings the room had when this tab was last in it (a reload), for making it again if it is gone */
  autoJoinSettings?: RoomSettings;
  /** the seat this tab had in it (a reload), asked for before joining */
  autoJoinSeat?: SeatClaim | null;
  /** the typed code turned out to be a duo-record room: the caller opens the record screen on it */
  onRecordCode?: (room: string, region?: string) => void;
  /** running as a Discord Activity — surfaces the in-room name / robot-name editor
   * (the activity auto-join skips the entry screen that normally collects them).
   * Passed from App (captured stably at page load); NOT re-derived here, because
   * SPA navigation strips the `?instance_id=` query the localhost detection reads. */
  discordActivity?: boolean;
  /** the Discord Activity group (instance id) to tag a created room with, so it
   * appears in this activity's lobby browser. '' / undefined ⇒ untagged. */
  group?: string;
  /**
   * A name typed on a screen BEFORE this one (the LAN Play entry card), handed over the
   * same one-shot way `autoJoin` is. Checked ahead of the ordinary `displayName ??
   * settings.spec.teamName` default so it actually takes — writing it into
   * `settings.spec.teamName` instead would silently lose to a signed-in `displayName`.
   */
  initialName?: string;
}

type Phase = 'entry' | 'connecting' | 'room' | 'error';

/**
 * WHAT A NAMELESS SEAT IS CALLED ON THE WIRE — and nothing else.
 *
 * These are the server's own coercion defaults, and they used to be the INITIAL VALUE of
 * the two name boxes. Signed out and auto-joined (every Discord participant: auth is
 * CSP-blocked in the embed, so `displayName` is always null and a fresh `settings.spec`
 * carries `teamName: ''`), that put the literals in the fields — four roster rows reading
 * "Player" driving "My Robot · —", with the one editor that could fix it looking already
 * filled in. They are PLACEHOLDERS now: the box starts empty, and the fallback is applied
 * where it belongs, on the frame that advertises the seat.
 */
const DEFAULT_DRIVER_NAME = 'Player';
const DEFAULT_ROBOT_NAME = 'My Robot';

/** how long a connect may take before this screen says it is still trying. `LobbyClient`
 *  reports nothing between "socket opened" and "retry budget exhausted" (~48 s), so
 *  without this the button simply sat disabled through a server restart that then healed. */
const SLOW_CONNECT_MS = 5000;
/**
 * HOW LONG THE AUTO-JOIN PANEL WAITS BEFORE TRYING A MID-MATCH ROOM AGAIN.
 *
 * The server's `in_progress` refusal is the one that ends by itself, so the screen waits it
 * out instead of handing the player a button and a dead end. A match plus its results screen
 * is minutes long, so this is a poll, not a countdown to anything — 10 s is the same order as
 * the lobby browser's 3 s list poll and costs one socket per attempt.
 */
const IN_PROGRESS_RETRY_S = 10;
/** debounce on writing the Discord identity back to `settings.spec` (see the effect) */
const IDENTITY_SAVE_MS = 500;
/** the room bar while the connection is down. The server holds a lobby seat for 45 s. */
const RECONNECTING =
  'Connection lost. Reconnecting… Changes you make are kept. If this takes over a minute, join again with the code.';
/** the one line every connecting screen says while the transport retries */
const STILL_CONNECTING = 'Still connecting to the game server. It keeps trying for about a minute.';
/** how long a reaction bubble stays on its sender's card */
const REACTION_MS = 3000;
/** how long a side change sent by `update` may take before the screen says it did not happen */
const SIDE_ANSWER_MS = 1500;

/** why this seat's own imported look is not reaching the room (the relay client's), for one line */
const subscribeOwnLook = (cb: () => void): (() => void) => importVisuals.subscribeOwnLook(cb);
const ownLookNow = () => importVisuals.ownLookTrouble();

/** the store reads behind the share dialog, the Outline buttons and "Show other players’ imported robots" */
const subscribeShare = (cb: () => void): (() => void) => subscribeShareOwnLook(() => cb());
const subscribeShowOthers = (cb: () => void): (() => void) => subscribeShowOthersImported(() => cb());
const subscribeHidden = (cb: () => void): (() => void) => importVisuals.subscribeHidden(cb);
const hiddenNow = (): number => importVisuals.hiddenSnapshot();

/**
 * ROOMS WHOSE HOST TURNED IMPORTED ROBOTS OFF, as this tab learned from a refusal at the door
 * (`IMPORT_HOST_OFF_CODE`). Module-level so it outlives this screen: a player who leaves and comes back to
 * the same code goes in with the standard robot at once instead of being refused first. The roster's
 * own setting overrules it as soon as there is one (the host may have turned them back on).
 */
const hostOffRooms = new Set<string>();

/** the one line "Your robot" shows while the room does not take imports (the lobby's own words, as `IMPORT_FELL_BACK` is) */
const HOST_STANDARD_ONLY_LINE = 'The host allows standard robots only, so you are using your last standard robot.';
const SANDBOX_FELL_BACK = 'This server can’t play sandbox robots yet, so you are using your last standard robot.';

/** The lobby is a full-screen surface, so it cannot use AppShell's side panel.
 * Keep the actual room UI and the shared FriendsPanel as siblings here instead.
 * Exported: `LanPanel` bypasses AppShell the same way and reuses this exact wrapper
 * rather than duplicating it. */
export function RoomFriendsLayout({
  children,
  signedIn,
  myUserId,
  onOpenProfile,
  onJoinInvite,
  onSpectate,
  room,
  openSignal,
}: {
  children: ReactNode;
  signedIn: boolean;
  myUserId?: string | null;
  onOpenProfile: (username: string) => void;
  onJoinInvite: (invite: RoomInvite) => void;
  onSpectate: (room: string, region?: string) => void;
  room?: RoomInviteTarget;
  /** bumped by the room's Invite button: the panel opens */
  openSignal?: number;
}) {
  return (
    <div className="ds-room-layout">
      {children}
      <FriendsPanel
        signedIn={signedIn}
        myUserId={myUserId}
        onOpenProfile={onOpenProfile}
        onJoinInvite={onJoinInvite}
        onSpectate={onSpectate}
        room={room}
        allowProfileNavigation={!room}
        openSignal={openSignal}
      />
    </div>
  );
}

/**
 * Multiplayer lobby over the authoritative game server (Phase 0): join a room by
 * code, pick alliance / start pose, ready up, and — when the host starts — the
 * server authors the match and everyone receives `matchStart`, at which point we
 * mint a ServerSession that TAKES OVER the same socket. No WebRTC mesh, no
 * presence: the server is the single source of truth for the roster and host, so
 * one client can never stall the others.
 */
export function Lobby({
  settings,
  onSettingsChange,
  onStart,
  shell,
  onWatchStart,
  onCancel,
  config = { kind: 'versus' },
  signedIn = false,
  listed = false,
  create = false,
  displayName,
  myUserId,
  onOpenProfile,
  onJoinInvite,
  onSpectate,
  resume,
  autoJoin,
  autoJoinRegion,
  onAutoJoinConsumed,
  autoJoinTyped = false,
  autoJoinWatch = false,
  autoJoinFind = false,
  autoJoinSettings,
  autoJoinSeat,
  onRecordCode,
  discordActivity = false,
  group = '',
  initialName,
}: Props) {
  // a phone's room is its own layout of the same room; the Discord activity keeps the desktop's
  const phone = useIsPhone() && !discordActivity;
  const Room = phone ? PhoneRoom : RoomScreen;
  const [phase, setPhase] = useState<Phase>('entry');
  /** the 2D engine is not in yet: no create, join or ready until it is. Watching needs no seat, so it goes on. */
  const gate = useEngineGate();
  const [code, setCode] = useState('');
  /**
   * A DUO RECORD ROOM IS THE ONE ENTRY SCREEN THAT STILL TAKES A CODE. A new ordinary room only
   * creates (the Private / Public buttons chose its visibility, and Browse rooms is where a code is
   * typed), but a record partner has no browser to go to: the host's screen says "Waiting for your
   * partner to join with the code", so this is where the partner types it.
   */
  const [entryMode, setEntryMode] = useState<'create' | 'join'>('create');
  /**
   * THIS SCREEN WAS NEVER AN ENTRY FORM FOR THIS VISIT.
   *
   * An auto-join — a Discord activity launch, a friend's invite, a rejoin of a recycled
   * room, a join from Browse rooms or its code box — has no code to type and no room to
   * create, but it rendered the "Custom room" form anyway: a "Your name" field, a disabled
   * CTA reading **CREATING…** while it was in fact joining the group's shared lobby. The
   * damage was worst in the ERROR state, where every control came back live and the
   * obvious button — CREATE ROOM — mints a fresh random room AWAY from the group.
   *
   * Seeded from the prop rather than set by the auto-join effect, so the form is not
   * painted for one frame before the effect runs.
   */
  const [autoEntry] = useState(!!autoJoin || !!resume || (create && config.kind === 'versus'));
  /** the connect is slow enough to need saying so: `SLOW_CONNECT_MS`, or the transport
   *  telling us it dropped and is retrying. */
  const [slowConnect, setSlowConnect] = useState(false);
  /** this room's host may kick and ban (`roster.kick`) */
  const [mayKick, setMayKick] = useState(false);
  /**
   * THE ROOM'S PHYSICS IS NOT A CHOICE ANY MORE (owner ruling, 2026-09-18).
   *
   * There was a 3D/2D picker here, on the create side, because `RoomConfig.physics` was the
   * host's to set. It is not: every server-connected match of a game that can step 3D runs 3D
   * (`serverPhysics`, and `Room.physics` enforces it), so a picker offered a choice the server
   * would overrule and an answer — "2D" — whose runs could reach the record board. The 2D
   * pipeline stays available where it does not reach a board: solo practice and free drive,
   * through `GameSettings.practicePhysics`.
   *
   * `physicsOffered` survives as the predicate for the ONE LINE that replaces it, and for the
   * value below.
   */
  const roomGame = config.game ?? settings.game;
  const physicsOffered = serverPhysics(moduleFor(roomGame)) === '3d';
  /**
   * THE ROOM IS STARTING AND A SEAT IS STILL LOADING ITS 3D PHYSICS (`strategyStart` with
   * `ranked: false` — `Room.enterCustomStart`).
   *
   * Its own state rather than a `Phase`: the phase machine is about getting INTO a room and
   * this is about leaving one for a match, and every `phase === 'room'` branch below would
   * have had to learn about it.
   */
  const [starting, setStarting] = useState<{ deadline: number; mode: QueueMode } | null>(null);
  const [copied, setCopied] = useState<'code' | 'link' | null>(null);
  // One app, several regions: a shared room code only lands two people on the same machine
  // if they connect to the same one. JOINING an invite, that is not a choice — it is
  // wherever the host already is, and offering a picker there was the bug. Creating a room,
  // it is our own pick.
  //
  // THE HOST'S REGION IS AN ARGUMENT TO `join`, NOT JUST THIS SEED. Seeding it here alone
  // was wrong twice over: this screen is often ALREADY MOUNTED when an invite is accepted
  // (its own flyout carries an Accept button), so `useState` never re-read the new value and
  // the join went to whatever server WE had picked; and the flyout's accept path never had
  // the region to begin with. This state is now only the DEFAULT for a room we create, and
  // the value a join actually used, so the picker can show it.
  const [region, setRegion] = useState(autoJoinRegion || selectedServer()?.region || '');
  // the region came from an INVITE, so it is the host's and not ours to change
  const [regionLocked, setRegionLocked] = useState(!!autoJoinRegion);
  const [name, setName] = useState(initialName || (displayName ?? settings.spec.teamName) || '');
  const [players, setPlayers] = useState<LobbyPlayer[]>([]);
  const [hostId, setHostId] = useState('');
  /** the host-controlled shape the room reported (absent on a legacy room / an older server) */
  const [roomSet, setRoomSet] = useState<RoomSettings | undefined>(undefined);
  /** a duo-record room the host has unlocked reports the open `custom` settings and is a room now */
  const isRecord = config.kind === 'record' && roomSet?.preset !== 'custom';
  const capacity = roomSet ? roomSet.perAlliance.red + roomSet.perAlliance.blue : roomCapacity(config);
  /** what the create form asks for; sent only by `createRoom`, and only to a server that has `'rooms2'` */
  const [setup, setSetup] = useState<'custom' | 'casual-1v1' | 'casual-2v2'>(create ? 'casual-2v2' : 'custom');
  const [serverRooms2, setServerRooms2] = useState(false);
  /** the server honours `RoomSettings.runLength`; without it a room would run in FULL whatever was asked */
  const [serverAutoOnly, setServerAutoOnly] = useState(false);
  /** the one-screen room's server half (`'rooms3'`): seat moves on the socket, reactions, named
   *  watchers, any member's way back after a match. Null until the answer lands. */
  const [serverRooms3, setServerRooms3] = useState<boolean | null>(null);
  const serverRooms3Ref = useRef<boolean | null>(null);
  /** this cloud server creates a PUBLIC room with imported robots off (`'imports2'`); an older one never did, so nothing changes there */
  const serverImports2Ref = useRef(false);
  const creatingRef = useRef(false);
  /** the room being dialled is one the player was given a code for (`autoJoinFind`) */
  const findRef = useRef(false);
  /** the last settings each room this screen was in had: joining it again makes it with those if it is gone */
  const keptRef = useRef<{ code: string; settings?: RoomSettings } | null>(null);
  /** a seat this screen may still have in a room it is about to dial: `join` asks for it once */
  const seatRef = useRef<(SeatClaim & { code: string }) | null>(null);
  const keepSeat = (roomCode: string, seat?: SeatClaim | null): void => {
    seatRef.current = seat ? { ...seat, code: roomCode } : null;
  };
  useEffect(() => {
    let alive = true;
    void serverCaps().then((c) => {
      if (alive) {
        setServerRooms2(c.includes('rooms2'));
        setServerAutoOnly(c.includes('autoOnly'));
        // a LAN room is a tab or a LAN box, never this cloud server, so it never takes the messages
        const r3 = c.includes(ROOMS3_CAP) && !lanActive();
        serverRooms3Ref.current = r3;
        serverImports2Ref.current = c.includes(IMPORTS2_CAP) && !lanActive();
        setServerRooms3(r3);
      }
    });
    return () => {
      alive = false;
    };
  }, []);
  /**
   * BOT SEATS (plan §6). Two independent conditions, and the control needs both:
   *  · the GAME has an AI driver at all (`GameSimModule.bot`), which is a fact about the build;
   *  · the SERVER understands `addBot` (`SERVER_CAPS` `'bots'`), which is a fact about the
   *    deploy. One Fly app serves every client version, so a new client can be talking to a
   *    server that predates the message — and that server IGNORES it rather than refusing, so
   *    an ungated button would be pressed and do nothing at all. Same shape, same reason, as
   *    the rated challenge formats' `'party'` gate.
   * Until the capability read lands this is false, so the button appears a beat late rather
   * than under a cursor already moving toward it.
   */
  const botTiers = moduleFor(roomGame).bot?.tiers;
  const [serverBots, setServerBots] = useState(false);
  const [serverBotSetup, setServerBotSetup] = useState(false);
  useEffect(() => {
    let alive = true;
    void serverCaps().then((c) => {
      if (!alive) return;
      setServerBots(c.includes('bots'));
      setServerBotSetup(c.includes('botSetup'));
    });
    return () => {
      alive = false;
    };
  }, []);
  /**
   * IMPORTED ROBOTS (docs/area/netcode.md, IMPORTED ROBOTS). A custom room may field one, but only
   * on a server that says it can (`'robotImport'`): an older one drops the import without a word
   * and steps a standard robot while this client predicts the imported one. So the imported spec
   * goes out only once the answer is a yes, and until then — and for good on a server that says
   * no, and in a record room, which never takes one — the room is sent the last standard robot,
   * with one line saying so. `importOk` is null while the answer is on its way.
   */
  const importedActive = isImportedSpec(settings.spec);
  /* ...and SANDBOX ROBOTS (`src/net/sandbox.ts`), the same question of the same server under their own
     capability. The host's setting covers both kinds. */
  const sandboxActive = isSandboxSpec(settings.spec);
  const [sandboxOk, setSandboxOk] = useState<boolean | null>(null);
  useEffect(() => {
    if (!sandboxActive) return;
    let alive = true;
    void roomTakesSandboxRobots().then((ok) => {
      if (alive) setSandboxOk(ok);
    });
    return () => {
      alive = false;
    };
  }, [sandboxActive]);
  // THE IMPORTED ROBOTS on this device, offered in "Your robot" beside the saved ones when the room
  // takes them (the importer, lane 4). The server is asked as soon as there is one to offer, not
  // only once one is active, so the cards can be shown before anybody picks one. Neither the library
  // nor the cards where the importer is closed (`importerEnabled`); `App` never hands this screen an
  // imported robot there, so nothing here asks the server either.
  const importerOn = importerEnabled();
  const importLibrary = useLibrary(settings.game, importerOn);
  const hasImports = (importLibrary.entries?.length ?? 0) > 0;
  const [importOk, setImportOk] = useState<boolean | null>(null);
  useEffect(() => {
    if (!importedActive && !hasImports) return;
    let alive = true;
    void roomTakesImportedRobots().then((ok) => {
      if (alive) setImportOk(ok);
    });
    return () => {
      alive = false;
    };
  }, [importedActive, hasImports]);
  /**
   * THE HOST TURNED IMPORTED ROBOTS OFF (`RoomSettings.importedRobots`, `'imports2'`). Known from the
   * roster once there is one; before it, from what this join knows: a PUBLIC room this client is creating
   * starts off on a server that says so, and a room whose door refused an import this tab session
   * (`hostOffRooms`). Then the room takes no import, the cards are not offered and the wire carries the
   * standard robot, exactly as for a server that cannot play imports (`IMPORT_FELL_BACK`).
   */
  const forcedOffRef = useRef(false);
  const roomSetRef = useRef<RoomSettings | undefined>(undefined);
  roomSetRef.current = roomSet;
  const roomOffNow = (): boolean => (roomSetRef.current ? roomSetRef.current.importedRobots === 'off' : forcedOffRef.current);
  const roomOff = roomSet ? roomSet.importedRobots === 'off' : forcedOffRef.current || hostOffRooms.has(code);
  const sendImport = importedActive && !isRecord && importOk === true && !roomOff;
  const sendSandbox = sandboxActive && !isRecord && sandboxOk === true && !roomOff;
  /** the active robot is one this room is not getting, and why: one line, or null */
  const standInLine =
    !importedActive && !sandboxActive
      ? null
      : isRecord
        ? 'Record runs use a standard robot.'
        : (importedActive ? importOk : sandboxOk) === false
          ? importedActive
            ? IMPORT_FELL_BACK
            : SANDBOX_FELL_BACK
          : (importedActive ? importOk : sandboxOk) === true && roomOff
            ? HOST_STANDARD_ONLY_LINE
            : null;
  // an imported look the room refused (out of space, a junk file, an id taken) or never got: said in
  // the robot's own line, so the owner learns why the others see an outline
  const ownLook = useSyncExternalStore(subscribeOwnLook, ownLookNow, ownLookNow);
  /** the spec this client puts on the wire: the active robot, or the standard one standing in for an import or a sandbox robot.
   *  ⚠️ `roomOffNow()` and not `roomOff`: this runs inside handlers registered once, which close over an old render */
  const wireSpec = (s: GS): RobotSpec =>
    (isImportedSpec(s.spec) && (!sendImport || roomOffNow())) || (isSandboxSpec(s.spec) && (!sendSandbox || roomOffNow()))
      ? standardRobotFor(s)
      : s.spec;
  // THE OWNER'S OWN LOOK (`ShareOwnLook`): asked once, per device, the first time an imported robot is
  // about to go online. `relays` is whether this room's server holds the look relay at all.
  const shareAnswer = useSyncExternalStore(subscribeShare, getShareOwnLook, getShareOwnLook);
  const [relays, setRelays] = useState(false);
  useEffect(() => {
    if (!importedActive || !importerOn) return;
    let alive = true;
    void roomTakesImportVisuals().then((ok) => {
      if (alive) setRelays(ok);
    });
    return () => {
      alive = false;
    };
  }, [importedActive, importerOn]);
  // THE VIEWER'S SIDE: "Show other players’ imported robots" (device-wide) and the Outline chosen per robot
  const showOthers = useSyncExternalStore(subscribeShowOthers, getShowOthersImported, getShowOthersImported);
  useSyncExternalStore(subscribeHidden, hiddenNow, hiddenNow);
  // the host's "Imported robots" row: only a server that holds the setting (`'robotImport'` and `'imports2'`)
  const [importSettingsOk, setImportSettingsOk] = useState(false);
  useEffect(() => {
    let alive = true;
    void roomTakesImportSettings().then((ok) => {
      if (alive) setImportSettingsOk(ok);
    });
    return () => {
      alive = false;
    };
  }, [importerOn]);
  /** the tier the host's next "Add a bot" seats. Remembered for the session only: it is a
   *  property of the room being set up, not of the account. */
  const [botTier, setBotTier] = useState<string>(() => moduleFor(roomGame).bot?.defaultTier ?? '');
  const [myId, setMyId] = useState('');
  /**
   * THIS SCREEN IS WATCHING THE ROOM, NOT SEATED IN IT.
   *
   * A spectator is a different SOCKET (`LobbyClient.spectate`), not a roster flag: the server
   * already attaches one to a lobby, sends it every `roster`, and starts its match with
   * `yourRobotId: -1`. So "Spectate" in Your alliance drops the seat and re-attaches, and
   * RED / BLUE take one again. Nothing here changes the wire, which is what keeps an older
   * client and an older server working.
   */
  const [spectating, setSpectating] = useState(false);
  /** `spectating` for the handlers `wire` registers once */
  const spectatingRef = useRef(false);
  /** the watchers the roster names (`'rooms3'`); null from a server that names none */
  const [watchers, setWatchers] = useState<RoomWatcher[] | null>(null);
  /** a seat move this screen has asked for, drawn as done until the next roster (`seatMap`) */
  const [pending, setPending] = useState<PendingSeat | null>(null);
  const pendingRef = useRef<PendingSeat | null>(null);
  pendingRef.current = pending;
  /** a move the room did not make, said on the side it was for, for a few seconds */
  const [seatNote, setSeatNote] = useState<{ to: SeatTo; text: string } | null>(null);
  /** an in-socket move (`'rooms3'` `seat`) is in flight: its refusal sends the opposite door again */
  const movingRef = useRef<SeatTo | null>(null);
  /** reaction bubbles showing now, by sender */
  const [bubbles, setBubbles] = useState<Record<string, number>>({});
  const [reactBusy, setReactBusy] = useState(false);
  /** the room's one-line notice (it turned Private, the crown came to you) */
  const [roomNotice, setNoticeLine] = useState<string | null>(null);
  /** bumped by Invite: the friends panel opens */
  const [inviteSignal, setInviteSignal] = useState(0);
  /** the host's region as the last `join` knew it, for a switch that has to dial the room again */
  const hostRegionRef = useRef('');
  /** a seat was asked for from the spectator view and the room has not answered yet */
  const seatTryRef = useRef(false);
  // block starting a custom match while a server restart is scheduled
  const notice = useServerNotice();
  const restartPending =
    !!notice && notice.kind === 'restart' && (notice.until === undefined || notice.until > Date.now());
  const [error, setError] = useState('');
  /** the room turned down a robot this seat asked for: said until the next pick, whatever rosters arrive */
  const [robotRefused, setRobotRefused] = useState<{ msg: string } | null>(null);
  /**
   * Machine-readable reason for `error`, when the server gave one — the refusals this screen
   * can do something about rather than just read back: `region_full` (pick another region,
   * where there is more than one), `in_progress` (the room is mid-match, so wait it out — see
   * the retry effect) and `game_mismatch` (the room runs another season).
   *
   * ⚠️ CLEARED BY `join()`, not only set here. A stale code outlives the error it explained:
   * a retry that fails for an unrelated reason would otherwise still be captioned "a match is
   * running in this lobby", and the retry effect would keep firing on a refusal that never
   * ends. An older server sends no code at all, so `undefined` must stay the ordinary case.
   */
  const [errorCode, setErrorCode] = useState<ErrorCode | undefined>(undefined);
  /** seconds until the `in_progress` retry below fires; 0 when nothing is scheduled */
  const [retryIn, setRetryIn] = useState(0);
  // the full builder, opened from the room over the top of it (see below)
  const [building, setBuilding] = useState(false);

  const lobbyRef = useRef<LobbyClient | null>(null);
  // THE AUTO THIS PLAYER RUNS IN THIS ROOM (`RoomAutoPicker`): room-local, starting from Solo's choice.
  // `undefined` until the player picks here; null is Manual.
  const [autoPick, setAutoPick] = useState<string | null>(() => activeZenithAutoId(roomGame));
  const autoPickRef = useRef<string | null | undefined>(undefined);
  const startedRef = useRef(false);
  const watchStartRef = useRef(onWatchStart);
  watchStartRef.current = onWatchStart;
  const onRecordCodeRef = useRef(onRecordCode);
  onRecordCodeRef.current = onRecordCode;
  /** the room said no (an `error` frame) — a close that follows is the same event, not a new one */
  const refusedRef = useRef(false);
  /** `phase` for the handlers `wire` registers once, which would otherwise read the render that connected */
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  const nameEditedRef = useRef(false);
  // which room code the auto-join effect below has already fired for (value-keyed,
  // not a one-shot boolean, so accepting a DIFFERENT invite while mounted rejoins).
  // Reset in the teardown cleanup — see the auto-join effect for why.
  const autoJoinedRef = useRef<string | null>(null);

  // tear down on unmount unless a match started (which hands the socket onward)
  useEffect(() => {
    return () => {
      if (!startedRef.current) lobbyRef.current?.dispose();
      clearPendingLanRoom(); // left while waiting for the engine: the next room must not adopt it
      // The socket is gone, so the guard must clear too: React StrictMode (dev)
      // mount→unmount→remounts this screen, disposing the mid-handshake socket
      // here, and the remount's auto-join must be free to reconnect (a stuck
      // guard left the lobby on "connecting" forever — WS close 1006). Resetting
      // HERE, paired with disposal, means a same-room re-invite while STILL
      // mounted (no unmount, socket alive) keeps its value-keyed guard and is
      // correctly swallowed instead of orphaning the live socket.
      autoJoinedRef.current = null;
      createdRef.current = false;
    };
  }, []);

  /**
   * FETCH THE 3D PHYSICS WHILE THE PLAYER IS STILL TYPING A ROOM CODE.
   *
   * Every server room of a 3D season holds its start until each seat's chunks have landed
   * (`READY3D_CAP`), so the only thing that keeps that wait at zero is asking for them before
   * the room exists — a code entry screen is one of the few places in this app where a player
   * spends seconds doing nothing else.
   */
  useEffect(() => {
    void preloadRoomPhysics(roomGame).catch(() => {});
    preloadRoomView(roomGame);
  }, [roomGame]);

  // Esc leaves the lobby, same as ← Back. In the builder that button is "← Done", so Esc is too:
  // it used to leave the ROOM from there. The Setup drawer and the Invite sheet take their own
  // Escape before this one (`RoomScreen`'s `SetupDrawer`, `useEscape`'s stack).
  useEscape(building ? () => setBuilding(false) : onCancel);

  // THE DEVICE LOST ITS NETWORK. The browser can leave the socket "open" for most of a minute after
  // that, so the room would look normal; the empty patch asks for a roster, which clears the notice.
  useEffect(() => {
    if (phase !== 'room' || lanActive()) return;
    const down = (): void => setSlowConnect(true);
    const up = (): void => {
      if (lobbyRef.current?.transport.isOpen === false) return; // it is redialling and says so itself
      if (spectatingRef.current) setSlowConnect(false);
      else lobbyRef.current?.update({});
    };
    window.addEventListener('offline', down);
    window.addEventListener('online', up);
    return () => {
      window.removeEventListener('offline', down);
      window.removeEventListener('online', up);
    };
  }, [phase]);

  // The other half of the connecting signal: the FIRST attempt neither drops nor opens for
  // a while (a cold Fly machine, a suspended iframe waking up), and `onDown` above fires
  // only once the attempt has actually failed.
  useEffect(() => {
    if (phase !== 'connecting') return;
    const t = setTimeout(() => setSlowConnect(true), SLOW_CONNECT_MS);
    return () => clearTimeout(t);
  }, [phase]);

  /**
   * WHERE THE "You" CARD SITS IS DECIDED ONCE, AT MOUNT.
   *
   * It belongs ABOVE the roster for somebody who has never named themselves — four rows
   * reading "Player" driving "My Robot · —" are unattributable, and an unprompted editor
   * below them is not read — and below it once they have, where it is a rarely-touched
   * setting. Deciding it per render instead would move a section out from under the cursor
   * on the first keystroke typed into it.
   */
  const [idFirst] = useState(
    () => discordActivity && !(initialName || displayName || settings.spec.teamName),
  );
  /**
   * THE SETUP DRAWER (robot, start position, name). It OPENS FIRST for somebody who has never named
   * themselves (`idFirst`), which is where the "You" card above the roster used to be: four rows
   * reading "Player" are unattributable, and an editor nobody opened is not read.
   */
  const [setupOpen, setSetupOpen] = useState(idFirst);
  /** ...or a BOT's (the host's, by roster id), in the same drawer */
  const [setupBot, setSetupBot] = useState<string | null>(null);

  // The profile request may resolve after this screen mounts. Adopt the saved
  // DSIM display name while the player is still choosing a room, but never erase
  // a deliberate room-only name edit or mutate identity after joining.
  useEffect(() => {
    if (displayName && phase === 'entry' && !nameEditedRef.current) setName(displayName);
  }, [displayName, phase]);

  const me = players.find((p) => p.clientId === myId) ?? null;
  const isHost = myId !== '' && myId === hostId;
  const allReady = players.length > 0 && players.every((p) => p.ready);
  // my active start pose must be legal for my chassis to ready up (a pose authored
  // for a different-sized robot would otherwise be silently relocated at spawn)
  // DECODE gates on G304, CR on G04 Lab-Area containment.
  const startLegal = !me || startSelectionLegal(settings.game, me.spec, me.alliance, me.startPose);
  // the saved-pose cap a game's own start editor is handed (it cannot read the ads context itself)
  const maxSaved = savedStartCap(useAds().supporter);
  // a duo record run needs BOTH drivers present before it can start (it's 2v0);
  // versus custom rooms can start with fewer (1v1, etc.)
  const enoughPlayers = !isRecord || players.length >= capacity;
  const canStart = allReady && enoughPlayers && !restartPending;

  /**
   * ⚠️ THE ROOM CODE IS AN ARGUMENT, NEVER THE `code` STATE.
   *
   * This handler is registered ONCE, inside `wire`, so it closes over the render that
   * connected — and for a room we CREATED that render had not seen `setCode` yet, because
   * `createRoom` mints the code and joins in the same tick. So `code` read '' and the
   * session was built with no room at all: silently, since everything that needs it is a
   * capability rather than a step. The rejoin record (`beginSession` skips a session with
   * no `room`) and the way back to the room's own lobby both went missing for exactly the
   * player who made the room. Same discipline as `Lobby.join`'s region argument.
   */
  /** the previous roster's host and visibility, to say when either changed under the player */
  const rosterPrevRef = useRef<{ host: string; listed: boolean } | null>(null);
  /** a side change sent with `update`: the room either makes it or drops it (a full side) */
  const sideTimerRef = useRef(0);

  /**
   * ONE ROSTER, FROM THE ROOM OR HANDED OVER WITH A RECYCLE. A pending seat move is settled here: it
   * landed when the roster shows it; an in-socket move that has not landed waits for its own answer
   * (its refusal is an `error`), and a side change by `update` is given until `sideTimerRef` fires.
   */
  function applyRoster(list: LobbyPlayer[], host: string, set: RoomSettings | undefined, ws: RoomWatcher[] | undefined, myClientId: string, kick = false): void {
    setMayKick(kick);
    setRoomSet(set);
    setPlayers(list);
    setHostId(host);
    setMyId(myClientId);
    setWatchers(ws ?? null);
    const pend = pendingRef.current;
    if (pend) {
      const meNow = list.find((p) => p.clientId === pend.id);
      const landed = pend.to === 'watch' ? !meNow : meNow?.alliance === pend.to;
      if (landed) {
        movingRef.current = null;
        window.clearTimeout(sideTimerRef.current);
        setPending(null);
      }
    }
    const prev = rosterPrevRef.current;
    if (prev && prev.host !== host) {
      if (prev.listed && set && !set.listed) setNoticeLine('This room is Private now: its new host isn’t signed in.');
      else if (host === myClientId) setNoticeLine('You are the host now.');
    }
    rosterPrevRef.current = { host, listed: !!set?.listed };
  }

  function handleStart(m: MatchStart, roomCode: string): void {
    const lobby = lobbyRef.current;
    if (!lobby) return;
    startedRef.current = true;
    if (spectatingRef.current) {
      // a watcher has no seat to reclaim: the session is read-only and the room is not rejoinable
      const watch = new ServerSession(lobby.transport, false, m, lobby.clientId, roomCode, true);
      (watchStartRef.current ?? onStart)(watch);
      return;
    }
    // pass the identity + room so the session can reclaim its slot on a reconnect
    onStart(new ServerSession(lobby.transport, lobby.isHost(), m, lobby.clientId, roomCode, false, lobby.seatToken));
  }

  /** create a brand-new room with a freshly generated code (you host it) */
  function createRoom(): void {
    makeRoom(generateRoomCode());
  }
  /** ⚠️ ALWAYS WITH ITS SETTINGS: a room made without them is the old kind, with no settings panel. Only a
   *  LAN server is asked first; the cloud's answer can be missing just because it was restarting. */
  function makeRoom(roomCode: string): void {
    creatingRef.current = !isRecord && (serverRooms2 || !lanActive());
    findRef.current = false;
    join(roomCode);
  }

  /** a duo-record partner joins the room their host's code names */
  function joinWithCode(): void {
    const c = normalizeRoomCode(code);
    if (!isValidRoomCode(c)) {
      setError(`Enter a valid ${ROOM_CODE_LENGTH}-character room code.`);
      setPhase('error');
      return;
    }
    findRef.current = true;
    join(c);
  }

  /**
   * Join `roomCode`, on `hostRegion` when the caller knows it.
   *
   * `hostRegion` is WHERE THE ROOM IS and it always wins over our own pick, because a custom
   * room code is bare — unlike a matchmaker-staged `iad-abc123` there is nothing in it for
   * the proxy to route on. Connect without it and Fly's anycast lands us on the machine
   * NEAREST TO US, which has no such room and cheerfully opens an empty one with the same
   * code: two lobbies, one code, both sides waiting, and no error anywhere.
   *
   * Passing it as an ARGUMENT rather than reading the `region` state is the fix: every path
   * that knows the host's region now hands it to the one function that opens the socket, so
   * it cannot be lost by a screen that was already mounted or by a caller that only had the
   * code. Undefined/empty ⇒ we genuinely do not know (an invite from before the region was
   * recorded), and falling back to our own pick is the old behaviour.
   */
  function join(
    roomCode: string,
    hostRegion?: string | null,
    how: {
      /** the side to ask for (a seat taken from the spectator view), else the player's own pick */
      alliance?: Alliance;
      /** attach as a spectator instead of asking for a seat */
      spectate?: boolean;
      /** already inside this room's screen: switching role must not flash the entry form */
      inRoom?: boolean;
    } = {},
  ): void {
    if (!roomCode) return;
    setCode(roomCode);
    refusedRef.current = false;
    setSlowConnect(false);
    setErrorCode(undefined); // this attempt's refusal is not the last one's — see `errorCode`
    // WHAT THIS ATTEMPT KNOWS ABOUT THE HOST'S IMPORTED-ROBOTS SETTING, before any roster says: a room
    // refused at the door this tab session, or a PUBLIC room being created here (it starts off, on a
    // server that says so). Another room's roster is not this one's, so a fresh join forgets it.
    if (!how.inRoom) {
      roomSetRef.current = undefined;
      rosterPrevRef.current = null; // or its host reads as a change of host
    }
    forcedOffRef.current = hostOffRooms.has(roomCode) || (creatingRef.current && listed && signedIn && serverImports2Ref.current);
    /**
     * A TAB-HOSTED LAN ROOM ARRIVES ALREADY CONNECTED.
     *
     * Every other room here is named by a URL and opened with a `WebSocketTransport`. A WebRTC
     * LAN room has no URL — the handshake happened on the LAN screen and what it produced is a
     * live `Transport` — so the lobby adopts that instead of dialling. Taken (not read), so a
     * remount cannot pick up a connection the player has already left: see `src/lan/pending.ts`.
     *
     * Everything below this point is the ordinary room flow, unchanged. That is the whole
     * point of the seam — the lobby does not know or care that its far end is another laptop.
     */
    const adopted = takePendingLanRoom();
    if (!adopted && !roomServerUrl()) {
      setError('Couldn’t open a custom room: this build has no game server.');
      setPhase('error');
      return;
    }
    if (!how.inRoom) setPhase('connecting');
    // route both players to the same region so a shared code lands on one machine.
    // In a Discord Activity, PIN to one fixed region regardless of who is nearest:
    // the `/gs` proxy is anycast, so without this two participants of the same
    // activity in different regions would open two rooms under one code and never
    // meet (see DISCORD_REGION). Otherwise follow the host's region (custom rooms).
    const useRegion = group ? DISCORD_REGION : roomJoinRegion(hostRegion, region);
    if (hostRegion) {
      setRegion(hostRegion);
      setRegionLocked(true);
      hostRegionRef.current = hostRegion;
    }
    // ROOMS are the one thing that may be hosted on a LAN box, so this is the one
    // connect site that follows a LAN connection (`roomServerUrl`, not `gameServerUrl`).
    // A region hint means nothing to a single machine with no proxy, and is harmless.
    let transport: Transport;
    if (adopted) {
      transport = adopted.transport;
    } else {
      // In a Discord Activity, PIN to DISCORD_REGION even without a multi-server
      // picker (the `/gs` proxy is anycast); otherwise only hint a region when a
      // picker is configured.
      const url =
        useRegion && (group || multiServer()) ? roomServerUrlWith({ region: useRegion }) : roomServerUrl();
      try {
        transport = new WebSocketTransport(url);
      } catch {
        setError('Couldn’t reach the game server.');
        setPhase('error');
        return;
      }
    }
    // tag the room with the Discord Activity group (if any) so it shows in this
    // activity's lobby browser. The server only applies it when CREATING the room;
    // an existing room keeps its creator's group.
    // a room this screen was already in is not looked for: a server that restarted has none of them yet
    const find = findRef.current && !adopted && !lanActive() && !group && !how.inRoom && keptRef.current?.code !== roomCode;
    const lobby = wire(transport, roomCode, find);
    const seat = seatRef.current?.code === roomCode ? seatRef.current : null;
    seatRef.current = null;
    if (how.spectate) lobby.spectate(roomCode, name.trim() || undefined);
    // a fresh join of an ordinary room lands where the open seats are (`'rooms3'`; an older server
    // ignores the flag); a seat picked from the watchers keeps the side that was picked
    else lobby.join(roomCode, myPlayer(how.alliance), roomConfig(roomCode, find), group || undefined, !how.alliance && !isRecord, find, seat && { clientId: seat.clientId, seatToken: seat.seatToken });
  }

  /**
   * WATCH THE ROOM INSTEAD OF SITTING IN IT: no seat is asked for, so there is no roster entry, no
   * ready, no robot. Dropping the old socket frees the seat (a lobby departure deletes the client
   * outright), and the new one is a spectator the room already knows how to carry.
   */
  function watchRoom(roomCode: string, inRoom: boolean): void {
    const lobby = lobbyRef.current;
    // `'rooms3'`: the same socket moves to the watchers (`seat`); no reconnect, no new id
    if (inRoom && lobby && serverRooms3Ref.current && !spectatingRef.current) {
      movingRef.current = 'watch';
      setSeatNote(null);
      setPending({ id: lobby.clientId, to: 'watch' });
      spectatingRef.current = true;
      setSpectating(true);
      lobby.seat('watch', roomCode, myPlayer(), roomConfig(), group || undefined);
      return;
    }
    lobbyRef.current?.dispose();
    spectatingRef.current = true;
    seatTryRef.current = false;
    setSpectating(true);
    setMyId(''); // the old seat's id is no roster entry any more
    join(roomCode, hostRegionRef.current, { spectate: true, inRoom });
  }

  /** leave the spectator view for a seat on `alliance`; a seat that fills first lands back here */
  function takeSeat(alliance: Alliance): void {
    const lobby = lobbyRef.current;
    if (lobby && serverRooms3Ref.current && spectatingRef.current) {
      movingRef.current = alliance;
      setSeatNote(null);
      setPending({ id: lobby.clientId, to: alliance });
      spectatingRef.current = false;
      setSpectating(false);
      lobby.seat(alliance, code, myPlayer(alliance), roomConfig(), group || undefined);
      return;
    }
    lobbyRef.current?.dispose();
    spectatingRef.current = false;
    seatTryRef.current = true;
    setSpectating(false);
    join(code, hostRegionRef.current, { alliance, inRoom: true });
  }

  /** the player fields this client advertises — the same on a fresh join and on a resume.
   *  An untyped name becomes the literal HERE, not in the box the player is looking at. */
  function myPlayer(alliance?: Alliance): Omit<LobbyPlayer, 'clientId'> {
    const spec = wireSpec(settings);
    return {
      name: name.trim() || DEFAULT_DRIVER_NAME,
      teamName: spec.teamName,
      teamNumber: spec.teamNumber,
      // record runs are opponent-free (one alliance) — force blue, matching the server
      alliance: isRecord ? 'blue' : (alliance ?? settings.alliance),
      startIndex: settings.startIndex,
      startPose: settings.startPose ?? null,
      ready: false,
      spec,
      assists: spec === settings.spec ? settings.assists : (spec.assists ?? settings.assists),
    };
  }

  /** carry the selected game so the room builds the right world (defaults to the caller's
   *  config game if it pinned one, else the player's setting) */
  function roomConfig(roomCode = code, find = false): RoomConfig {
    const kept = keptRef.current?.code === roomCode ? keptRef.current.settings : undefined;
    // an invite can arrive before its host does, so it carries a shape too; a room that exists ignores it
    const shape = creatingRef.current || (autoEntry && config.kind === 'versus' && !find && !group && !lanActive());
    return {
      ...config,
      game: config.game ?? settings.game,
      /**
       * ⚠️ STILL SENT, THOUGH THIS SERVER IGNORES IT — and that is the point.
       *
       * A current server decides a room's physics itself (`Room.physics`). An OLDER one does
       * not: it reads this field and defaults it to `'2d'`, so a new client that stopped
       * sending anything would open a silent 2D BIOBUZZ room on a server one deploy behind and
       * put its runs on the board. One Fly app serves every client version, so saying `'3d'`
       * out loud is what makes both servers build the same room.
       *
       * OMITTED for a game with no 3D solve, which keeps a DECODE or Chain Reaction join
       * byte-identical to what it was before Day 2 — `physics: '2d'` and nothing mean the same
       * thing, and nothing is what the wire has always carried.
       */
      physics: physicsOffered ? '3d' : undefined,
      // Public shows in Browse rooms (`Room.listing` lists it only while its host is signed in)
      settings: kept
        ? kept
        : shape
        ? coerceRoomSettings('versus', undefined, {
            preset: autoEntry ? 'casual-2v2' : setup,
            listed: listed && signedIn,
            runLength: serverAutoOnly ? settings.runLength : undefined,
          })
        : undefined,
    };
  }

  /**
   * Attach this screen to a transport. Split out of `join` so the two ways INTO a room —
   * dialling a code, and adopting the socket a recycled room handed back — share one set of
   * handlers rather than drifting apart. The difference between them is only the frame sent
   * afterwards: `join` for a seat we do not have, `resume` for one we already do.
   */
  function wire(transport: Transport, roomCode: string, find = false): LobbyClient {
    const lobby = new LobbyClient(transport);
    lobbyRef.current = lobby;
    setRobotRefused(null);
    /* THE VISUALS RELAY (docs/area/netcode.md): an owner uploads its imported robot's look only to a
       server that holds the relay, and the game says whether there is a mesh to send. Set HERE, after
       the client exists, because binding a new transport starts the relay's state clean. */
    importVisuals.setGame(roomGame);
    void roomTakesImportVisuals().then((ok) => importVisuals.setOffered(ok));
    /* ...and may withdraw it (`visualDrop`) only from a server that understands the message (`'imports2'`): an older one ignores it */
    void roomServerHas(IMPORTS2_CAP).then((ok) => importVisuals.setDropSupported(ok));

    /**
     * SAY THAT IT IS STILL TRYING.
     *
     * `LobbyClient` subscribes to `onMessage` and `onFail` only, so between "socket
     * dropped" and "retry budget exhausted" — 40 attempts at 1000–1400 ms, about 48
     * seconds — nothing at all reached this screen and the CTA simply sat disabled. A
     * restart shorter than the budget self-heals, so the COMMON case was an unexplained
     * freeze that then worked, not the terminal error. The in-match `ServerSession` has
     * wired `onDown` for exactly this since Phase 1; the lobby layer never did.
     *
     * `onDown` is free to take here: the lobby layer never registers it, and
     * `ServerSession` replaces it when it takes the socket over — by which point this
     * screen has handed off and unmounted.
     */
    transport.onDown(() => setSlowConnect(true));

    /** an older server opens an empty room under a code nobody has open: leave it and say so */
    const nobodyThere = (): void => {
      lobby.dispose();
      setError('No room with that code.');
      setErrorCode('no_room');
      setPhase('error');
    };
    /** the seat the last roster was for: another one means this client has just joined, again after a restart */
    let seated = '';
    lobby.on('roster', (list, host, set, ws, kick) => {
      if (lobbyRef.current !== lobby) return;
      const joined = seated !== lobby.clientId;
      seated = lobby.clientId;
      if (find && phaseRef.current === 'connecting' && madeByMyJoin(list, host, ws?.length ?? 0, lobby.clientId)) return nobodyThere();
      seatTryRef.current = false; // whatever was asked for has been answered
      applyRoster(list, host, set, ws, lobby.clientId, kick);
      setSlowConnect(false); // whatever it was, we are talking to the room again
      setError(''); // an in-room refusal (see 'error') is answered by the room moving on
      setPhase((p) => (p === 'connecting' ? 'room' : p));
      const was = keptRef.current?.code === roomCode ? keptRef.current.settings : undefined;
      // this join made the room again: a new room takes only its preset, visibility and run length, so its
      // seats and sides go back the way a host changes them
      if (set && was && joined && madeByMyJoin(list, host, ws?.length ?? 0, lobby.clientId)) {
        lobby.roomSettings({ perAlliance: was.perAlliance, teamSwitch: was.teamSwitch });
        if (was.importedRobots === 'off') lobby.roomSettings({ importedRobots: 'off' });
      }
      if (set && !group && !lanActive()) keptRef.current = { code: roomCode, settings: set };
    });
    lobby.on('react', (from, k) => {
      if (lobbyRef.current !== lobby) return;
      setBubbles((b) => ({ ...b, [from]: k }));
      window.setTimeout(
        () =>
          setBubbles((b) => {
            if (b[from] !== k) return b;
            const next = { ...b };
            delete next[from];
            return next;
          }),
        REACTION_MS,
      );
    });
    lobby.on('matchStart', (m) => handleStart(m, roomCode));
    /**
     * THE ROOM IS STARTING BUT A SEAT IS STILL LOADING (owner request, 2026-09-22).
     *
     * A custom room only ever sends this with `ranked: false` — it opened its own window
     * after the host pressed START. The ranked branch is not reachable from this screen, and
     * ignoring an unexpected one is the right failure: `matchStart` still follows and the
     * lobby is what the player is looking at meanwhile.
     */
    lobby.on('strategyStart', (deadline, _slot, m, _intros, isRanked) => {
      if (!isRanked) setStarting({ deadline, mode: m });
    });
    lobby.on('error', (msg, code) => {
      if (lobbyRef.current !== lobby) return; // the last word of a socket this screen already left
      // THE HOST PUT US OUT. The socket goes too, so nothing reconnects by itself: coming back after a
      // kick is the player's own press.
      if (code === 'kicked' || code === 'banned' || code === 'other_tab') {
        // ANOTHER TAB OF THIS BROWSER HAS THE SEAT NOW (a duplicated tab). The same: the two would take it
        // from each other for ever, so this one stops and says so. USE THIS TAB asks for the seat.
        if (code === 'other_tab') keepSeat(roomCode, lobby.heldSeat);
        lobby.dispose();
        dropRoomAddress(); // nor does a reload
        movingRef.current = null;
        seatTryRef.current = false;
        spectatingRef.current = false;
        setSpectating(false);
        setPending(null);
        setSetupOpen(false);
        setSetupBot(null);
        setSlowConnect(false);
        setError(msg);
        setErrorCode(code);
        setPhase('error');
        return;
      }
      /*
       * AN IN-SOCKET SEAT MOVE (`'rooms3'`) THE ROOM REFUSED. The server asks the refusing door's
       * cap before giving up the old role, so usually nothing changed; when it had (somebody took
       * the last seat in the same instant) the socket is roomless. Either way the opposite door is
       * asked again on the same socket: a socket still in the room has it ignored (`if (room)`),
       * and a roomless one goes back where it was.
       */
      const moving = movingRef.current;
      if (moving) {
        movingRef.current = null;
        setPending(null);
        setSeatNote({ to: moving, text: msg });
        if (moving === 'watch') {
          spectatingRef.current = false;
          setSpectating(false);
          lobby.join(roomCode, myPlayer(), roomConfig(), group || undefined);
        } else {
          spectatingRef.current = true;
          setSpectating(true);
          lobby.spectate(roomCode, name.trim() || undefined);
        }
        return;
      }
      /**
       * ⚠️ THE HOST TURNED IMPORTED ROBOTS OFF, AND THE DOOR SAID SO (`IMPORT_HOST_OFF_CODE`, `'imports2'`).
       *
       * This client offered an imported robot and has no seat yet (`lobby.clientId` is the seat's id, set
       * by `welcome`, which a refused join never gets). It comes in again with its last standard robot,
       * and it does so on a NEW socket, exactly as the Join action does: the refused client is disposed
       * and `join` builds another. NEVER a second `join` frame on the refused socket: a socket whose
       * first join was refused stays bound to nothing in the room, and the server drops the second (RV-04).
       * Once per room code per tab (`hostOffRooms`), so a refusal that persists is shown, not looped on.
       * A code that arrives on a SEATED `update` refusal (`lobby.clientId` set) is an ordinary message.
       */
      if (
        code === IMPORT_HOST_OFF_CODE &&
        lobby.clientId === '' &&
        !spectatingRef.current &&
        !hostOffRooms.has(roomCode) &&
        isUnrankedSpec(settingsRef.current.spec)
      ) {
        hostOffRooms.add(roomCode);
        lobby.dispose();
        join(roomCode, hostRegionRef.current || undefined, { inRoom: phaseRef.current === 'room' });
        return;
      }
      /**
       * ⚠️ NO FREE SEAT, OR A MATCH ALREADY RUNNING, IS NOT A DEAD END HERE: THE ROOM CAN BE WATCHED.
       *
       * Browse rooms used to have a Watch button for exactly this, and joining by a row or a code
       * is now the one door, so a refusal that only means "no seat for you" attaches as a spectator
       * and the player lands in the room. NOT in a Discord activity, whose `in_progress` is a wait
       * (the retry effect), nor on a LAN room, which has no spectator socket, nor for a room this
       * screen just created, nor a record run, whose seats are the whole point. A seat that fills
       * while a spectator is asking for it comes back to watching rather than to a dead socket.
       */
      if (
        watchesOnRefusal(code, {
          inRoom: phaseRef.current === 'room',
          seatTry: seatTryRef.current,
          spectating: spectatingRef.current,
          activity: !!group,
          lan: lanActive(),
          creating: creatingRef.current,
          record: isRecord,
        })
      ) {
        if (phaseRef.current !== 'room') {
          // REFUSED AT THE DOOR: the socket holds no seat, so it watches on the same connection
          // instead of dialling again (one socket, about half the wait)
          spectatingRef.current = true;
          seatTryRef.current = false;
          setSpectating(true);
          setMyId('');
          lobby.spectate(roomCode, name.trim() || undefined);
          return;
        }
        watchRoom(roomCode, true);
        return;
      }
      /**
       * A TYPED CODE THAT IS A DUO-RECORD ROOM. Browse rooms joins as an ordinary room, the server
       * answers "different game mode" for a room of another kind, and the join goes again on the
       * record screen, which opens its own lobby on the same code. The record partner is the only
       * person who can type one, and has no other way to say what the code is for.
       */
      if (onRecordCodeRef.current && retriesAsRecord(msg, { typed: autoJoinTyped, record: isRecord, activity: !!group })) {
        onRecordCodeRef.current(roomCode, hostRegionRef.current || undefined);
        return;
      }
      // seated, a refused robot changes nothing else: the seat keeps the one it had
      if (lobby.clientId && phaseRef.current === 'room' && isRobotRefusal(msg, code)) {
        setRobotRefused({ msg });
        return;
      }
      // ⚠️ ONLY A REFUSAL AT THE DOOR marks the socket refused. In the room it is a message
      // (a START refused on readiness, a restart pending) and the socket stays seated, so a
      // drop later in the room is still a lost connection and must be said as one.
      if (phaseRef.current !== 'room') refusedRef.current = true;
      setError(msg);
      setErrorCode(code);
      /**
       * ⚠️ A REFUSAL WHILE WE ARE ALREADY IN THE ROOM IS A MESSAGE, NOT A SCREEN.
       *
       * `'error'` is terminal here: the room UI only renders at `phase === 'room'` and the
       * roster handler promotes only FROM `'connecting'`, so nothing brings it back. That
       * was survivable while every error arrived at the door — but the server now refuses a
       * START whose roster is not all-ready, and losing that race is ordinary (somebody
       * toggles ready off as the host clicks). Replacing the lobby with an error screen threw
       * the host out of the room they were still seated in, onto a form whose obvious button
       * makes a NEW room away from their friends. In-room refusals stay inline.
       */
      setPhase((p) => (p === 'room' ? p : 'error'));
      // THE REGION IS FULL, NOT BROKEN. This is the one error with a specific action
      // attached — the same code is hostable somewhere else — so the picker has to be
      // reachable to take it. Joining via a host region LOCKS the picker (both players
      // must land on one machine), and leaving it locked here would show someone an
      // instruction they cannot follow.
      if (code === 'region_full') setRegionLocked(false);
    });
    lobby.on('closed', () => {
      if (lobbyRef.current !== lobby) return;
      /* A REFUSAL IS NOT A LOST CONNECTION. A tab-hosted LAN room sends its `error` frame
         ("Room is full…", "That code is for a different game mode.") and then closes the
         link a beat later — there is nothing else to keep it open for — and this handler
         used to overwrite the sentence that explained the refusal with one that blamed the
         network. The cloud keeps its socket open after a refusal, which is why it never
         showed. The first thing said stands. */
      if (!startedRef.current && !refusedRef.current) {
        keepSeat(roomCode, lobby.heldSeat);
        setError(lobby.clientId ? 'Lost connection to the game server.' : 'Couldn’t reach the game server. Check your connection and try again.');
        setPhase('error');
      }
    });

    // SAY WHEN THIS SEAT'S 3D CHUNKS LAND. Latched inside the client and re-sent behind every
    // reconnect's join frame, so once here is enough — and it is here rather than beside each
    // `join`/`resume` because `wire` is the one place both of them pass through.
    announcePhysicsReady(lobby, roomGame);
    // THIS PLAYER'S ZENITH AUTO (custom rooms only; docs/area/autos.md): the one on in
    // Solo setup ▸ Autonomous, sent once the server says it can play it. Latched in the
    // client like the readiness above, so a reconnect re-sends it. A record run never sends one,
    // and nor does a build without Zenith (`ZENITH_AVAILABLE`): it could not play it either.
    if (ZENITH_AVAILABLE && !isRecord && moduleFor(roomGame).zenithAutos) {
      void serverCaps().then((caps) => {
        if (!caps.includes('zenithAuto')) return;
        // the player's pick in this room's Setup drawer outlives a reconnect (a new lobby): it wins over Solo's
        const pick = autoPickRef.current;
        const active = pick === undefined ? activeZenithAuto(roomGame) : pick === null ? null : zenithAutoById(roomGame, pick);
        const setup = active ? { auto: active.auto, ...(active.waypoints ? { waypoints: active.waypoints } : {}) } : null;
        if (!setup) {
          lobby.setZenithAuto(null);
          return;
        }
        // an auto with errors does not play (`verdict.ts`): Manual is sent instead. The server judges again at match
        // start against the seat's real side and build, which the picker keeps in step once the player is in the room.
        void import('./zenithEditor').then(
          (mod) => {
            const adapter = mod.autoAdapterFor(roomGame);
            const ok = !adapter || mod.autoVerdictOf(setup, settings.alliance, settings.spec, adapter).ok;
            lobby.setZenithAuto(ok ? setup : null);
            if (!ok) autoPickRef.current = null;
          },
          () => lobby.setZenithAuto(null),
        );
      });
    }
    return lobby;
  }

  /**
   * COME BACK FROM A FINISHED MATCH INTO THE ROOM WE NEVER LEFT.
   *
   * Straight to `'room'` when the handed-over socket is still open: there is nothing to
   * connect, because it is the one that just played the match. The region is the host's by
   * definition — it is where the room IS — so the picker locks as it does for an invite.
   *
   * ⚠️ AND A PLAIN JOIN WHEN IT IS NOT. The socket can be gone by the time this runs: it is
   * closed on the way out of any lobby that did not start a match, and React's development
   * StrictMode exercises exactly that (mount → cleanup → mount) on this screen's own
   * teardown effect. Re-joining BY CODE is the honest recovery and not a workaround — the
   * room is a lobby again, so `canJoin` is true again, which is the whole point of the
   * recycle. It costs one reconnect and lands in the same place.
   *
   * Deliberately NOT guarded by a ref: a ref survives that simulated unmount, so a guarded
   * effect would skip the second pass and leave the screen holding a closed socket.
   */
  useEffect(() => {
    if (!resume) return;
    setCode(resume.code);
    if (resume.region) {
      setRegion(resume.region);
      setRegionLocked(true);
    }
    if (!resume.transport.isOpen) {
      join(resume.code, resume.region);
      return;
    }
    setPhase('room');
    setMyId(resume.clientId);
    // the roster the room sent with the recycle landed on the match's session; draw it now
    if (resume.roster) applyRoster(resume.roster.players, resume.roster.hostId, resume.roster.settings, resume.roster.watchers, resume.clientId, resume.roster.kick);
    const lobby = wire(resume.transport, resume.code);
    if (resume.spectator) {
      // A WATCHER COMES BACK AS A WATCHER. It used to be handed the driver's resume: no side
      // picked, "Waiting for the host to start", RED and BLUE buttons that sent patches the room
      // ignores, and a reconnect that sent `join` and took a seat.
      spectatingRef.current = true;
      setSpectating(true);
      lobby.resumeWatching(resume.code, resume.clientId, name.trim() || undefined);
    } else {
      lobby.resume(resume.code, myPlayer(), resume.clientId, resume.seatToken, roomConfig(), group);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resume]);

  /** CREATE ON MOUNT (`create`), once the server's capabilities are known: a room asks for its
   *  shape only from a server that holds one (`'rooms2'`), so asking before the answer would make a
   *  legacy room. The read is cached, so this is the same frame on every visit but the first. */
  const createdRef = useRef(false);
  useEffect(() => {
    if (gate) return;
    if (!create || config.kind !== 'versus' || autoJoin || resume || createdRef.current || serverRooms3 === null) return;
    createdRef.current = true;
    createRoom();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [create, serverRooms3, !gate]);

  // Auto-join when a friend's invite / Discord Activity carried a room code — the same
  // `join()` a manual code entry calls, just triggered without a button click, and carrying
  // the host's region.
  //
  // Keyed on the CODE, not a one-shot boolean. This screen stays mounted while you accept a
  // second invite from its own flyout, and a `useRef(false)` that was already true swallowed
  // that accept entirely: the click did nothing at all. The guard is reset only when the
  // socket is torn down (the teardown effect above), so a StrictMode remount reconnects but
  // a same-room re-invite while still mounted stays swallowed.
  useEffect(() => {
    if (gate && !autoJoinWatch) return;
    if (autoJoin && autoJoinedRef.current !== autoJoin) {
      autoJoinedRef.current = autoJoin;
      // a SECOND room while this one is open: leave the first, or its socket stays seated in it
      if (lobbyRef.current) lobbyRef.current.dispose();
      if (autoJoinWatch) {
        spectatingRef.current = true;
        setSpectating(true);
      }
      creatingRef.current = false;
      findRef.current = autoJoinFind;
      if (autoJoinSettings) keptRef.current = { code: autoJoin, settings: autoJoinSettings };
      keepSeat(autoJoin, autoJoinSeat);
      join(autoJoin, autoJoinRegion, autoJoinWatch ? { spectate: true } : {});
      onAutoJoinConsumed?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoJoin, !gate]);

  /**
   * THE ONE REFUSAL THAT ENDS BY ITSELF — so wait it out instead of asking the player to.
   *
   * `in_progress` means the room is fine and mid-match. Everywhere else that is a shrug and a
   * fresh room code; in a Discord activity it is a wall, because the room code is DERIVED FROM
   * THE INSTANCE and is the same on every re-entry for everybody in the voice channel. The
   * server's signed-out seat hold lapses after 45 s, and a room only becomes joinable again
   * when its host recycles it — which may be minutes after the match, and never if the host is
   * the one who dropped. So a phone that backgrounded the iframe came back to a refusal that,
   * as far as the player could tell, was permanent.
   *
   * The loop is the effect itself, not a timer chain: `join()` moves `phase` to `'connecting'`,
   * which tears this down, and the next refusal moves it back to `'error'`, which re-arms it.
   * That also means it CANNOT spin — the moment the room admits us, or refuses us for any
   * other reason, `errorCode` is no longer `'in_progress'` and nothing re-arms.
   *
   * Auto-join only. A player who typed a code chose this room this second and is looking at a
   * button; one who was placed here by the activity has no button worth pressing.
   */
  useEffect(() => {
    /**
     * ⚠️ THE ACTIVITY ONLY. `autoJoin` is also how a friend's INVITE and a challenge land on
     * this screen on the web, and those players have a code box, a Modes screen and a back
     * button — they do not need a timer re-dialling for as long as the tab is open. In the
     * embed there is nowhere else to go, which is the whole reason this exists.
     */
    if (!group || !autoEntry || phase !== 'error' || errorCode !== 'in_progress') return;
    setRetryIn(IN_PROGRESS_RETRY_S);
    const tick = setInterval(() => setRetryIn((s) => (s > 0 ? s - 1 : 0)), 1000);
    const again = setTimeout(() => {
      // ⚠️ DROP THE REFUSED SOCKET FIRST. `join()` builds a fresh transport and client and
      // only the UNMOUNT disposes the old one, so a timer that fires every 10 s for the
      // length of a match left a live socket behind on each pass — the server holds a
      // refused connection open, so they accumulate against the game server.
      lobbyRef.current?.dispose();
      join(code, autoJoinRegion);
    }, IN_PROGRESS_RETRY_S * 1000);
    return () => {
      clearInterval(tick);
      clearTimeout(again);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [group, autoEntry, phase, errorCode, code]);

  /** a room with an address: not a record run, an activity's, or one on a LAN, which no link can reach */
  const linkable = phase === 'room' && !!code && config.kind === 'versus' && !group && !lanActive() && lobbyRef.current?.transport instanceof WebSocketTransport;
  const linkRegion = multiServer() ? region || undefined : undefined;
  useEffect(() => {
    if (phase !== 'room' || !code) return;
    if (!linkable) {
      roomWithoutAddress(code.toUpperCase());
      return roomScreenGone;
    }
    // stamped again while in the room, so "the last ten minutes" counts from leaving it, however it was left
    const stamp = (): void => showRoomAddress({ code: code.toUpperCase(), name, settings: roomSet, watch: spectating || undefined, seat: spectating ? null : lobbyRef.current?.heldSeat }, linkRegion);
    stamp();
    const t = window.setInterval(stamp, 30_000);
    return () => {
      window.clearInterval(t);
      roomScreenGone();
    };
  }, [phase, linkable, code, linkRegion, name, roomSet, spectating]);
  // through `copyText`, and the tick only on a copy that actually happened: this lobby is reachable over a
  // plain-http LAN origin, where the Clipboard API does not exist, and in a locked-down embed (the Discord
  // activity) a blocked copy shows no tick either. The code is on screen beside the button either way.
  const copyRoom = (what: 'code' | 'link', text: string): void =>
    copyText(text, (ok) => {
      if (!ok) return;
      setCopied(what);
      window.setTimeout(() => setCopied(null), 1500);
    });

  /** change side (a seated driver): drawn at once, put back with a line if the room drops it */
  const setAlliance = (alliance: Alliance): void => {
    const lobby = lobbyRef.current;
    if (!lobby) return;
    const move: PendingSeat = { id: lobby.clientId, to: alliance };
    setSeatNote(null);
    setPending(move);
    lobby.update({ alliance });
    window.clearTimeout(sideTimerRef.current);
    sideTimerRef.current = window.setTimeout(() => {
      if (pendingRef.current !== move) return;
      setPending(null);
      // while the connection is down nobody has answered: the move is sent again when it is back
      if (lobby.transport.isOpen !== false) setSeatNote({ to: alliance, text: 'That seat was taken.' });
    }, SIDE_ANSWER_MS);
  };
  const toggleReady = (): void => lobbyRef.current?.update({ ready: !me?.ready });

  // Discord-only in-room identity editing: the driver name + robot name are chosen
  // on the entry screen, but an activity auto-join skips it — so let them be edited
  // here too. Local state drives the inputs (no cursor jank from roster round-trips);
  // a short debounce echoes an `update` patch the server sanitizes + re-broadcasts.
  // Echo-only (not persisted to `settings`): this is a per-match name, not a change
  // to the saved robot. Fallbacks match the server's coercion defaults.
  const [robotName, setRobotName] = useState(settings.spec.name === DEFAULT_ROBOT_NAME ? '' : settings.spec.name);
  const nameTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const robotTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const editName = (next: string): void => {
    nameEditedRef.current = true; // don't let a late displayName adopt clobber it
    setName(next);
    if (nameTimer.current) clearTimeout(nameTimer.current);
    nameTimer.current = setTimeout(() => lobbyRef.current?.update({ name: next.trim() || DEFAULT_DRIVER_NAME }), 300);
  };
  const editRobotName = (next: string): void => {
    setRobotName(next);
    if (robotTimer.current) clearTimeout(robotTimer.current);
    robotTimer.current = setTimeout(() => {
      const base = me?.spec ?? settings.spec;
      lobbyRef.current?.update({ spec: { ...base, name: next.trim() || DEFAULT_ROBOT_NAME } });
    }, 300);
  };
  useEffect(
    () => () => {
      if (nameTimer.current) clearTimeout(nameTimer.current);
      if (robotTimer.current) clearTimeout(robotTimer.current);
    },
    [],
  );

  /**
   * AND IT SURVIVES A RE-ENTRY. The editor above was deliberately echo-only — a per-match
   * name, not a change to the saved robot — and the cost was that leaving and relaunching
   * the activity re-advertised "Player" again, so the one thing that makes a 2v2 roster
   * readable had to be retyped every time. Nobody in an embed is signed in, so
   * `settings.spec` is the only store there is, and it is exactly where the driver name is
   * read back from on the next mount (`displayName ?? settings.spec.teamName`).
   *
   * ONE TIMER FOR BOTH FIELDS. Two independent debounces each wrote the spec from the
   * render they were created in, so a robot name typed while a driver name was still
   * pending would write a spec the name edit had not landed in and drop it.
   *
   * ⚠️ `onSettingsChange` AND `settings` RIDE REFS. The setter is a fresh arrow every
   * render and App re-renders on its own every few seconds (the presence poll), so
   * depending on either would restart this debounce on a render nobody made — the same
   * trap the Controls screen's capture effects document.
   */
  const saveRef = useRef(onSettingsChange);
  saveRef.current = onSettingsChange;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  useEffect(() => {
    if (!discordActivity) return;
    const t = setTimeout(() => {
      const s = settingsRef.current;
      const driver = name.trim();
      const robot = robotName.trim() || DEFAULT_ROBOT_NAME;
      if (driver === s.spec.teamName && robot === s.spec.name) return;
      saveRef.current({ ...s, spec: { ...s.spec, teamName: driver, name: robot } });
    }, IDENTITY_SAVE_MS);
    return () => clearTimeout(t);
  }, [discordActivity, name, robotName]);

  /**
   * RE-PICK, in a custom room exactly as in the ranked strategy window.
   *
   * You bring whatever build you happened to have selected when you opened the
   * lobby, and until now the only way to change it was to leave the room, edit,
   * and re-share the code — which for the host means everybody else loses the
   * room too. Nothing about the server had to change for this: `case 'update'`
   * takes a sanitized `spec` patch from any room, re-clamps it to the build
   * limits, and clears `ready` if the new chassis makes your start pose illegal.
   *
   * Both halves ECHO TO THE SERVER as well as persisting locally: the roster row
   * is what the other drivers see and what the match is built from, so a swap
   * that only touched `settings` would show everyone the old robot and then spawn
   * the new one.
   */
  const pickSpec = (spec: RobotSpec): void => {
    setRobotRefused(null);
    onSettingsChange({ ...settings, spec });
    lobbyRef.current?.update({ spec, assists: settings.assists });
  };

  /** the full builder edits settings.spec live; mirror every change to the server */
  const onBuilderChange = (next: GS): void => {
    setRobotRefused(null);
    onSettingsChange(next);
    const spec = wireSpec(next);
    lobbyRef.current?.update({ spec, assists: spec === next.spec ? next.assists : (spec.assists ?? next.assists) });
  };

  /**
   * THE SERVER SAID YES AFTER THE JOIN WENT OUT. The join cannot wait on the capability read, so a
   * seat that joined with the standard stand-in offers its imported robot once the answer lands,
   * ONCE per robot: a room that refuses it (somebody on an older build) answers with a message and
   * an unchanged roster, and asking again on every roster frame would only be told again.
   */
  const offeredImportRef = useRef<RobotSpec | null>(null);
  useEffect(() => {
    if (!(sendImport || sendSandbox) || phase !== 'room' || !me || isUnrankedSpec(me.spec)) return;
    if (offeredImportRef.current === settings.spec) return;
    offeredImportRef.current = settings.spec;
    lobbyRef.current?.update({ spec: settings.spec, assists: settings.assists });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sendImport, sendSandbox, phase, me?.spec, settings.spec]);

  const mySpec = me?.spec ?? settings.spec;
  const refusedLine = robotRefused && (
    <p className="ds-hint err" role="alert">
      {robotRefused.msg} You still have {mySpec.name}.
    </p>
  );
  /** is this saved robot the one this seat is bringing? The chassis fields, as the swap row
   * has always compared them, and brake or coast. */
  const isMine = (r: RobotSpec): boolean =>
    r.length === mySpec.length &&
    r.width === mySpec.width &&
    r.intake === mySpec.intake &&
    r.drivetrain === mySpec.drivetrain &&
    r.driveRpm === mySpec.driveRpm &&
    r.massLb === mySpec.massLb &&
    zeroPowerOf(r) === zeroPowerOf(mySpec) &&
    sameSandbox(r, mySpec);

  // 2v2 ROLE + consent swap: first robot on the alliance = CLOSE, second = FAR;
  // either can propose a swap the other must accept (see useRoleSwap).
  const rs = useRoleSwap(
    players,
    me,
    (patch) => lobbyRef.current?.update(patch),
    settings.game,
    settings.audio.volume,
  );
  const startRole = rs.role;
  const [swapDismissed, dismissSwap] = useDismissable(rs.incoming);

  // route a settings patch: ACTIVE start (startIndex/startPose) → the roster,
  // library/memory (startCat/startMemory/savedStartPoses) → local settings.
  const applyStart = (patch: Partial<GS>): void => {
    const roster: Record<string, unknown> = {};
    if ('startIndex' in patch) roster.startIndex = patch.startIndex;
    if ('startPose' in patch) roster.startPose = patch.startPose ?? null;
    if (Object.keys(roster).length) lobbyRef.current?.update(roster);
    const keys: (keyof GS)[] = ['startCat', 'startMemory', 'savedStartPoses'];
    if (keys.some((k) => k in patch)) onSettingsChange({ ...settings, ...patch });
  };
  // settings with the category forced to the locked role (so the helpers write
  // memory/library into the right bucket even though the tabs are hidden)
  const sCat: GS = { ...settings, startCat: startRole ?? settings.startCat };
  /**
   * In-room identity editing is DISCORD-ONLY: an activity auto-join skips the entry
   * screen's name field, so it is surfaced here. On web/Electron the entry screen already
   * collects both, so this stays hidden rather than being a redundant editor.
   *
   * Held as a value because it renders in one of TWO places — above the roster while the
   * player is still nameless, below it once they are not. See `idFirst`.
   */
  const youSection = discordActivity || !signedIn ? (
    <section className="ds-sec">
      <h2>You</h2>
      {/* not a restatement of the two labels: it says where the names GO, which is the
          reason to fill them in and the one thing the labels cannot say. */}
      {idFirst && <p className="ds-sub">Everyone else sees {signedIn ? 'this' : 'these'} on the roster and over your robot.</p>}
      <div className="ds-idedit">
        {/* a signed-in driver plays under the account's name, and the server keeps it */}
        {!signedIn && (
          <label className="ds-field">
            <span className="cap">Your name</span>
            <input
              className="ds-input"
              value={name}
              onChange={(e) => editName(e.target.value)}
              maxLength={24}
              placeholder={DEFAULT_DRIVER_NAME}
            />
          </label>
        )}
        <label className="ds-field">
          <span className="cap">Robot name</span>
          <input
            className="ds-input"
            value={robotName}
            onChange={(e) => editRobotName(e.target.value)}
            maxLength={24}
            placeholder={DEFAULT_ROBOT_NAME}
          />
        </label>
      </div>
    </section>
  ) : null;

  const roomInviteTarget: RoomInviteTarget | undefined =
    phase === 'room'
      ? {
          code,
          game: config.game ?? settings.game,
          kind: config.kind,
          record: config.record,
          region: region || null,
        }
      : undefined;

  // A locked ROLE forces its category: if my active start is in the OTHER category
  // (carried in from single-player settings, or an old role before a swap/rejoin),
  // switch it to this role's remembered/default pick — never leave a FAR robot
  // sitting on a CLOSE spot (or vice-versa). Custom poses are categorized by
  // settings.startCat (what the locked editor writes when you pick one).
  useEffect(() => {
    if (!startRole || !me) return;
    const activeCat = me.startPose ? settings.startCat : indexCategory(me.startIndex, settings.game);
    if (activeCat !== startRole) applyStart(switchCategory(sCat, startRole));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startRole, me?.startIndex, me?.startPose, settings.startCat]);

  /**
   * THE ROOM IS STARTING AND SOMEBODY IS STILL LOADING — take over the screen with the same
   * alliance view ranked uses, minus the ratings a custom room has never had.
   *
   * Above the phase branches, because it outranks all of them: the seat is committed, the
   * host has pressed START, and the lobby's own controls (ready, start, add a bot, leave to
   * entry) would all be acting on a room that is no longer taking instructions.
   *
   * `onLeave` is the ordinary `onCancel` — leaving here is leaving the room, exactly as the
   * ← Back beside it has always been, and unlike ranked it forfeits nothing.
   */
  if (starting && lobbyRef.current) {
    return (
      <MatchStrategy
        lobby={lobbyRef.current}
        players={players}
        myClientId={myId}
        deadline={starting.deadline}
        mode={starting.mode}
        intros={[]}
        settings={settings}
        onSettingsChange={onSettingsChange}
        onLeave={onCancel}
        ranked={false}
        robotRefused={robotRefused}
      />
    );
  }

  /**
   * JOINING A ROOM SOMEBODY ELSE ALREADY NAMED — the screen an auto-join gets instead of
   * the entry form. Nothing interactive but ← Back, and, when the join is refused, one
   * button that retries THE SAME CODE rather than the CREATE ROOM that used to sit there
   * and mint a fresh room away from the group.
   *
   * Above the `entry` branch, not folded into it: the form's controls (a name field, the
   * New room / Have a code toggle, a region picker) all act on a room that is not being
   * chosen here, and every one of them had to be individually disabled to be honest.
   */
  /*
   * THE ROOM'S OWN FRAME WHILE IT CONNECTS. Creating a room and joining one used to go through a
   * popup ("Joining the room…") and then jump to the full-screen lobby; the room is drawn at once
   * now, empty, with what is happening in its bar, so the screen fills in rather than changes.
   * A refusal still gets the popup below: it has a button that is not the room's.
   */
  if (autoEntry && phase !== 'room' && phase !== 'error' && !group) {
    const set = create ? coerceRoomSettings('versus', undefined, { preset: 'casual-2v2' }) : undefined;
    return (
      <Room
        title={create ? roomTitle(false, listed && signedIn) : 'Room'}
        code="" // held back until the room answers: a code copied before that may name nothing
        copied={null}
        onCopy={() => {}}
        onLeave={onCancel}
        players={[]}
        watchers={[]}
        watchersKnown
        watcherCap={CUSTOM_ROOM_WATCHERS}
        hostId=""
        myId=""
        spectating={false}
        pending={null}
        seatNote={null}
        settings={set}
        capacity={set ? 4 : roomCapacity(config)}
        isHost={false}
        record={false}
        canWatch={false}
        canSeat={false}
        onTake={() => {}}
        onWatch={() => {}}
        startLabel={() => ''}
        onSetup={() => {}}
        canMove={() => false}
        onMove={() => {}}
        bots={null}
        host={null}
        bubbles={{}}
        reactBusy
        bar={{
          status: gate?.why && !autoJoinWatch ? 'Not in the room yet.' : create ? 'Creating the room…' : 'Joining the room…',
          warn: slowConnect ? STILL_CONNECTING : null,
          error: autoJoinWatch ? null : gate?.why,
          ready: gate && !autoJoinWatch ? { on: false, label: gate.label, disabled: gate.busy, onClick: gate.press } : undefined,
        }}
        drawer={null}
        drawerTitle="Your setup"
        drawerOpen={false}
        onCloseDrawer={() => {}}
      />
    );
  }

  if (autoEntry && phase !== 'room') {
    const joiningGroup = !!group;
    return (
      shell(
          <div className="ds-console-in narrow">
            <ConsoleHead title={joiningGroup ? 'Discord lobby' : 'Room'} />
            <div className="ds-panel ds-panel-body stack">
              {phase === 'error' && errorCode === 'no_room' ? (
                <>
                  <p className="ds-form-err">⚠ No room with that code</p>
                  <p className="ds-hint">
                    {code.toUpperCase()} isn’t open{linkRegion ? ` in ${gameServers().find((s) => s.region === region)?.label ?? 'that region'}` : ''}. It
                    may have closed. Check the code{linkRegion ? ' and the region' : ''} with whoever sent it.
                  </p>
                  <div className="ds-actions">
                    <button
                      className="ds-cta"
                      onClick={() => {
                        lobbyRef.current?.dispose();
                        makeRoom(code);
                      }}
                    >
                      Make a room with this code
                    </button>
                    <button
                      className="ds-btn"
                      onClick={() => {
                        lobbyRef.current?.dispose();
                        join(code, region);
                      }}
                    >
                      Try again
                    </button>
                  </div>
                </>
              ) : phase === 'error' && errorCode === 'in_progress' ? (
                /* NOT AN ERROR, A QUEUE. The room is running a match and will open again on
                   its own, so this reads as a wait rather than a red line — and the waiting
                   is done for them (see the retry effect). The button is what somebody who
                   just watched the match end presses instead of sitting through the timer. */
                <>
                  <p className="ds-loading">A match is running in this lobby.</p>
                  <p className="ds-hint">
                    {/* the countdown runs only inside the activity (the retry effect); on the
                        web an invite has no timer, and "Trying again in 0s." would sit forever */}
                    You’ll be able to join when it finishes.{joiningGroup && ` Trying again in ${retryIn}s.`}
                  </p>
                  <div className="ds-actions">
                    <button
                      className="ds-cta"
                      onClick={() => {
                        lobbyRef.current?.dispose(); // the refused socket, as the retry effect does
                        join(code, autoJoinRegion);
                      }}
                    >
                      TRY NOW
                    </button>
                  </div>
                </>
              ) : phase === 'error' ? (
                <>
                  <p className="ds-form-err">⚠ {error}</p>
                  {/* The season is the client's own setting, so retrying this code fails
                      identically forever — the way out is the lobby browser, whose rows carry
                      each room's season and switch to it on the way in. ← Back is that door. */}
                  {errorCode === 'game_mismatch' && joiningGroup && (
                    <p className="ds-hint warn">
                      Go back and open this lobby from the list. It switches you to the season the
                      room is playing.
                    </p>
                  )}
                  {/* a code typed into Browse rooms names no season, so this is the way a player
                      finds out theirs is the other one */}
                  {errorCode === 'game_mismatch' && !joiningGroup && (
                    <p className="ds-hint warn">
                      Change the season on the home page, then join this code again.
                    </p>
                  )}
                  {/* a banned code and another season's room refuse the same press the same way */}
                  {errorCode !== 'banned' && (errorCode !== 'game_mismatch' || joiningGroup) && <div className="ds-actions">
                    <button
                      className="ds-cta"
                      onClick={() => {
                        // a watch that failed is retried as a watch: a driver join of a code nobody holds opens a new room
                        lobbyRef.current?.dispose();
                        join(code, autoJoinRegion, { spectate: spectatingRef.current });
                      }}
                    >
                      {errorCode === 'other_tab' ? 'USE THIS TAB' : errorCode === 'kicked' ? 'JOIN AGAIN' : 'TRY AGAIN'}
                    </button>
                  </div>}
                </>
              ) : gate && !autoJoinWatch ? (
                <EngineWait gate={gate} />
              ) : (
                <>
                  <p className="ds-loading">{joiningGroup ? 'Joining the lobby…' : 'Joining the room…'}</p>
                  {slowConnect && (
                    <p className="ds-hint">
                      {STILL_CONNECTING}
                    </p>
                  )}
                </>
              )}
            </div>
          </div>
)
    );
  }

  if (phase === 'entry' || phase === 'connecting' || phase === 'error') {
    return (
      shell(
        <div className="ds-console-in narrow">
          {/* THE TITLE SAYS WHICH ROOM THIS WILL BE: the visibility was chosen one screen ago (the
              Private / Public buttons on Browse rooms and in the New room dialog), and it is not
              asked again here, so this is where it is read back. A Public room needs an account
              (`createRoom` lists only for a signed-in host), so signed out it is a Private one. */}
          <ConsoleHead title={entryTitle(isRecord, listed, signedIn)} />
          <div className="ds-panel ds-panel-body stack">
            {/* THE ROOM LOOKS IDENTICAL EITHER WAY, so this screen has to say which it is.
                It is the last point before a socket is opened, and the consequence — the
                match will not be rated and will not reach a board — is the sort of thing
                that has to be said before, not discovered after. */}
            {lanActive() && (
              <p className="ds-hint warn">This room runs on your LAN server and isn’t ranked.</p>
            )}
            <label className="ds-field">
              <span className="cap">Your name</span>
              <input
                className="ds-input"
                value={name}
                onChange={(e) => {
                  nameEditedRef.current = true;
                  setName(e.target.value);
                }}
                maxLength={20}
                placeholder={DEFAULT_DRIVER_NAME}
              />
            </label>
            {/* no region picker on a LAN server: there is one machine, and offering a
                choice of where to put the room would be offering a choice that does not
                exist. */}
            {multiServer() && !lanActive() && (
              <label className="ds-field">
                <span className="cap">Region</span>
                <select
                  className="ds-input"
                  value={region}
                  onChange={(e) => setRegion(e.target.value)}
                >
                  {gameServers().map((s) => (
                    <option key={s.id} value={s.region}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {isRecord && (
              <div className="ds-opts two">
                <button
                  className={`ds-opt ${entryMode === 'create' ? 'on' : ''}`}
                  aria-pressed={entryMode === 'create'}
                  onClick={() => setEntryMode('create')}
                >
                  <span className="ot">New room</span>
                </button>
                <button
                  className={`ds-opt ${entryMode === 'join' ? 'on' : ''}`}
                  aria-pressed={entryMode === 'join'}
                  onClick={() => setEntryMode('join')}
                >
                  <span className="ot">Have a code</span>
                </button>
              </div>
            )}
            {/* WHAT IS LEFT OF THE PICKER: a statement, not a control. Every room runs the 3D
                physics, so the thing worth saying is the consequence for a machine that
                struggles with it — practice is where the 2D solve still lives. */}
            {entryMode === 'create' && physicsOffered && (
              <p className="ds-hint">
                Rooms run on 3D physics. Solo practice can use 2D.
              </p>
            )}
            {entryMode === 'create' && serverRooms2 && !isRecord && (
              <div className="ds-opts three" role="group" aria-label="Setup">
                {(
                  [
                    ['casual-1v1', '1v1'],
                    ['casual-2v2', '2v2'],
                    ['custom', 'Custom'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    className={`ds-opt ${setup === id ? 'on' : ''}`}
                    aria-pressed={setup === id}
                    onClick={() => setSetup(id)}
                  >
                    <span className="ot">{label}</span>
                  </button>
                ))}
              </div>
            )}
            {entryMode === 'join' && (
              <label className="ds-field ph-code">
                <span className="cap">Room code</span>
                <input
                  className="ds-input"
                  value={code}
                  onChange={(e) => setCode(normalizeRoomCode(e.target.value))}
                  onKeyDown={(e) => e.key === 'Enter' && !gate && joinWithCode()}
                  placeholder={`${ROOM_CODE_LENGTH} characters`}
                  enterKeyHint="go"
                  maxLength={ROOM_CODE_LENGTH}
                  autoFocus
                />
              </label>
            )}
            {phase === 'error' && (
              <>
                <p className="ds-form-err">⚠ {error}</p>
                {/* A FULL REGION IS NOT A FAILED CONNECTION, and saying so is the whole
                    point of the code: the room is fine, this machine is just at its
                    cap, and the fix is one control up the page.

                    ⚠️ GATED ON THE PICKER EXISTING, because it is pointing AT it. On a
                    single-server build — a LAN server, and every Discord activity, where
                    `parseServers()` collapses to one entry and the region is pinned to a
                    constant — "choose another region above" named a control that is not
                    rendered, so the one refusal with an action attached read as the one with
                    an impossible one. The server's own sentence already covers that case. */}
                {errorCode === 'region_full' && multiServer() && (
                  <p className="ds-hint warn">
                    Choose another region above and try again. Everyone in the room must pick the same one.
                  </p>
                )}
                {/* the season is a home-page setting, not a room one, so this screen can only
                    say where it lives — retrying the code in place refuses identically. */}
                {errorCode === 'game_mismatch' && (
                  <p className="ds-hint warn">
                    Change the season on the home page, then join this code again.
                  </p>
                )}
              </>
            )}
            {/* the same signal the auto-join panel gets — a manual create/join froze on a
                disabled CTA for the whole retry budget too. */}
            {phase === 'connecting' && slowConnect && (
              <p className="ds-hint">
                {STILL_CONNECTING}
              </p>
            )}
            {gate ? <EngineWait gate={gate} /> : <div className="ds-actions">
              {entryMode === 'create' ? (
                <button className="ds-cta" disabled={phase === 'connecting'} onClick={createRoom}>
                  {phase === 'connecting' ? (phone ? 'Creating…' : 'CREATING…') : phone ? 'Create room' : 'CREATE ROOM'}
                </button>
              ) : (
                <button
                  className="ds-cta"
                  disabled={phase === 'connecting' || code.length !== ROOM_CODE_LENGTH}
                  onClick={joinWithCode}
                >
                  {phase === 'connecting' ? 'JOINING…' : 'JOIN ROOM'}
                </button>
              )}
            </div>}
            {multiServer() && !regionLocked && (
              <p className="ds-hint">
                {isRecord
                  ? 'Your partner must pick the same region.'
                  : 'Everyone in the room must pick the same region.'}
              </p>
            )}
          </div>
        </div>
)
    );
  }

  // full-builder takeover: the My Robot menu over the room, with a Done button back.
  // It replaces the room's UI, NOT the room — this is a render branch inside `Lobby`,
  // so the socket, the roster and the host's start all keep running behind it, and
  // every edit is mirrored to the server as you make it.
  if (building) {
    return (
      <RoomFriendsLayout
        signedIn={signedIn}
        myUserId={myUserId}
        onOpenProfile={onOpenProfile}
        onJoinInvite={onJoinInvite}
        onSpectate={onSpectate}
        room={roomInviteTarget}
      >
      <div className="ds-console">
        <div className="ds-console-in">
          <ConsoleHead onBack={() => setBuilding(false)} backLabel="← Done" />
          {refusedLine}
          <Menu settings={settings} onChange={onBuilderChange} />
          <div className="ds-actions">
            <button className="ds-cta" onClick={() => setBuilding(false)}>
              DONE
            </button>
          </div>
        </div>
      </div>
      </RoomFriendsLayout>
    );
  }

  /** the start position a seat card names */
  const startLabel = (p: LobbyPlayer): string =>
    p.startPose
      ? 'CUSTOM'
      : settings.game === 'chain'
        ? (CHAIN_START_POSES[p.startIndex]?.name ?? '—')
        : (moduleFor(settings.game).startAnchorName?.(p.startIndex, p.alliance) ?? START_POSES[p.startIndex]?.label ?? '—');

  /**
   * WHO IS DRAWN IN THE SEATS. A seat asked for from the watchers has no roster row until the room
   * answers, so this screen draws one (yours, with your build) in the seat you picked; the next
   * roster replaces it with the room's.
   */
  const shownPlayers: LobbyPlayer[] =
    pending && pending.to !== 'watch' && !players.some((p) => p.clientId === pending.id)
      ? [...players, { ...myPlayer(pending.to), clientId: pending.id }]
      : players;

  /** this seat's Close/Far swap, on its own card: the request, or the answer to one */
  const swapControl = rs.canSwap ? (
    rs.swapping ? (
      <span className="ds-roleswap-note">Swapping…</span>
    ) : rs.incoming && !swapDismissed ? (
      <>
        <span className="ds-roleswap-note">{rs.partner?.name ?? 'Partner'} wants to swap</span>
        <button type="button" className="ds-btn small" onClick={rs.acceptSwap}>
          Accept
        </button>
        <button type="button" className="ds-btn small" onClick={dismissSwap}>
          Decline
        </button>
      </>
    ) : rs.requesting ? (
      <button type="button" className="ds-btn small" onClick={rs.cancelSwap}>
        Cancel swap
      </button>
    ) : (
      <button type="button" className="ds-btn small" onClick={rs.requestSwap}>
        Swap roles
      </button>
    )
  ) : null;

  const bots: RoomBots | null =
    isHost && !isRecord && botTiers && botTiers.length > 0 && serverBots
      ? {
          tiers: botTiers,
          tier: botTier,
          onTier: setBotTier,
          waiting: slowConnect,
          // a `'rooms3'` server seats it on the side it was pressed on; an older one on the emptier side
          onAdd: (a, tier) => lobbyRef.current?.addBot(tier ?? botTier, serverRooms3 ? a : undefined),
          onRemove: (id) => lobbyRef.current?.removeBot(id),
          onSetup: serverBotSetup ? setSetupBot : undefined,
        }
      : null;

  /** a seat's start-position editor: the player's, or a bot's. Saved poses are this player's own list */
  const startEditorFor = (o: {
    p: LobbyPlayer;
    category: StartCat;
    locked?: StartCat;
    onSelect: (sel: { index: number; pose: StartPose | null }) => void;
    onCategory: (c: StartCat) => void;
  }): JSX.Element => {
    // a game's OWN editor, through the module slot, else CR's or DECODE's
    const StartEd = moduleFor(settings.game).startEditor ?? (settings.game === 'chain' ? ChainStartEditor : StartPositionEditor);
    return (
      <StartEd
        maxSaved={maxSaved}
        spec={o.p.spec}
        alliance={o.p.alliance}
        value={o.p.startPose}
        startIndex={o.p.startIndex ?? 0}
        category={o.category}
        saved={settings.savedStartPoses}
        lockedCategory={o.locked}
        onChange={(pose) => pose && o.onSelect({ index: -1, pose })}
        onPickPreset={(index) => o.onSelect({ index, pose: null })}
        onCategory={o.onCategory}
        onSave={(pose) => applyStart(saveStart({ ...settings, startCat: o.category }, pose))}
        onDeleteSaved={(c, i) => applyStart(deleteSavedStart(settings, c, i))}
      />
    );
  };

  /** the bot whose setup is open; gone with the bot, the crown or the server's support */
  const botOpen = bots?.onSetup ? shownPlayers.find((p) => p.bot && p.clientId === setupBot) : undefined;
  const botDrawer = (p: LobbyPlayer): JSX.Element => {
    const patch = (b: BotPatch): void => lobbyRef.current?.botSetup(p.clientId, b);
    // no memory of its own: the index the room holds says which role's positions are showing
    const role = derivedRole(shownPlayers, p);
    const category = role ?? indexCategory(p.startIndex, settings.game);
    const load = p.preload ?? MAX_PRELOAD;
    return (
      <>
        <section className="ds-sec">
          <h2>Difficulty</h2>
          <div className="ds-segs" role="group" aria-label="Difficulty">
            {(botTiers ?? []).map((t) => (
              <button key={t} type="button" className={`ds-seg${p.bot === t ? ' on' : ''}`} aria-pressed={p.bot === t} onClick={() => patch({ tier: t })}>
                {botLabel(t)}
              </button>
            ))}
          </div>
        </section>
        <section className="ds-sec">
          <h2>Start position</h2>
          <p className="ds-hint">The bot’s robot is picked when the match starts. Its spot is adjusted to fit that robot.</p>
          {startEditorFor({
            p,
            category,
            locked: role,
            onSelect: (sel) =>
              patch({ startIndex: sel.pose ? categoryDefaultIndex(category, settings.game) : sel.index, startPose: sel.pose }),
            onCategory: (c) => patch({ startIndex: categoryDefaultIndex(c, settings.game), startPose: null }),
          })}
        </section>
        <section className="ds-sec">
          <h2>Preloaded POLLEN</h2>
          <div className="ds-segs" role="group" aria-label="Preloaded POLLEN">
            {Array.from({ length: MAX_PRELOAD + 1 }, (_, n) => (
              <button key={n} type="button" className={`ds-seg${load === n ? ' on' : ''}`} aria-pressed={load === n} onClick={() => patch({ preload: n })}>
                {n}
              </button>
            ))}
          </div>
          <p className="ds-hint">The rest start in its alliance’s LOADING ZONE.</p>
        </section>
      </>
    );
  };

  const hostPanel: RoomHostPanel | null = isHost
    ? {
        settings: isRecord ? undefined : roomSet,
        onSettings: (patch) => lobbyRef.current?.roomSettings(patch),
        runLength: !!serverRooms3 && serverAutoOnly,
        visibility: !!serverRooms3 && !group && !lanActive(),
        imports: importSettingsOk && !isRecord && !lanActive(),
        signedIn,
        onUnlock: isRecord && roomSet ? () => lobbyRef.current?.unlockRoom() : undefined,
      }
    : null;

  const regionLabel = multiServer() && !lanActive() ? gameServers().find((sv) => sv.region === region)?.label : undefined;
  const anyOpen = seatFree(players, roomSet, capacity, 'red') || seatFree(players, roomSet, capacity, 'blue');
  const startWarn = slowConnect ? RECONNECTING : !startLegal
    ? 'Your start position isn’t legal for this chassis. Open Setup to fix it.'
    : isHost && restartPending
      ? 'Server is restarting shortly. Starting is paused for a moment.'
      : isRecord
        ? null
        : standInLine;
  const react = (k: number): void => {
    if (reactBusy) return;
    lobbyRef.current?.react(k);
    setReactBusy(true);
    window.setTimeout(() => setReactBusy(false), 1000);
  };

  return (
    <RoomFriendsLayout
      signedIn={signedIn}
      myUserId={myUserId}
      onOpenProfile={onOpenProfile}
      onJoinInvite={onJoinInvite}
      onSpectate={onSpectate}
      room={roomInviteTarget}
      openSignal={inviteSignal}
    >
      <Room
        title={roomTitle(isRecord, !!roomSet?.listed)}
        code={code.toUpperCase()}
        region={regionLabel}
        copied={copied}
        onCopy={() => copyRoom('code', code.toUpperCase())}
        onCopyLink={linkable ? () => copyRoom('link', roomLinkUrl(settings.game, code, linkRegion)) : undefined}
        onInvite={signedIn && !lanActive() ? () => setInviteSignal((n) => n + 1) : undefined}
        onLeave={onCancel}
        notice={roomNotice}
        players={shownPlayers}
        watchers={watchers ?? []}
        watchersKnown={watchers !== null}
        watcherCap={CUSTOM_ROOM_WATCHERS}
        hostId={hostId}
        myId={myId}
        spectating={spectating}
        pending={pending}
        seatNote={seatNote}
        settings={roomSet}
        capacity={capacity}
        isHost={isHost}
        record={isRecord}
        canWatch={canWatch({ record: isRecord, lan: lanActive(), activity: !!group })}
        canSeat={!lanActive()}
        onTake={(a) => (spectating ? takeSeat(a) : setAlliance(a))}
        onWatch={() => watchRoom(code, true)}
        startLabel={startLabel}
        swap={swapControl}
        swapAsk={rs.canSwap && !rs.swapping && !!rs.incoming && !swapDismissed}
        onSetup={() => {
          setSetupBot(null);
          setSetupOpen(true);
        }}
        canMove={(p) => hostMoveOffered(p, roomSet, { isHost, record: isRecord })}
        onMove={(id, a) => lobbyRef.current?.moveMember(id, a)}
        onKick={mayKick && isHost && !spectating ? (id, ban) => lobbyRef.current?.removeMember(id, ban) : undefined}
        guestBan={!group}
        bots={bots}
        host={hostPanel}
        outline={
          importerOn && showOthers
            ? { isHidden: (id) => importVisuals.isHidden(id), toggle: (id) => importVisuals.setHidden(id, !importVisuals.isHidden(id)) }
            : undefined
        }
        bubbles={bubbles}
        onReact={serverRooms3 ? react : undefined}
        reactBusy={reactBusy}
        bar={{
          status: barStatus({ spectating, anyOpen, isHost, record: isRecord, players, capacity, meReady: !!me?.ready }),
          warn: gate?.why ?? startWarn,
          error: error || robotRefused?.msg || null,
          ready:
            me && !spectating
              ? gate && !me.ready
                ? { on: false, label: gate.label, disabled: gate.busy, onClick: gate.press }
                : { on: me.ready, disabled: slowConnect || (!startLegal && !me.ready), onClick: toggleReady }
              : undefined,
          start:
            isHost && me && !spectating
              ? { label: isRecord ? 'START RUN' : 'START MATCH', disabled: slowConnect || !canStart || !!gate, onClick: () => lobbyRef.current?.start() }
              : undefined,
        }}
        drawerTitle={botOpen?.bot ? `${botLabel(botOpen.bot)} bot setup` : 'Your setup'}
        drawer={
          botOpen ? botDrawer(botOpen) : <>
            {youSection}
        {me && (
          <section className="ds-sec">
            <h2>Start position</h2>
            {rs.canSwap && (
              <RoleSwapBar
                role={startRole}
                partnerName={rs.partner?.name ?? 'Partner'}
                rs={rs}
                dismissed={swapDismissed}
                onDismiss={dismissSwap}
                game={settings.game}
                alliance={me.alliance}
              />
            )}
            {startEditorFor({
              p: me,
              category: startRole ?? settings.startCat,
              locked: startRole,
              onSelect: (sel) => applyStart(selectStart(sCat, sel)),
              onCategory: (c) => applyStart(switchCategory(settings, c)),
            })}
          </section>
        )}

        {/* re-pick: quick-swap a saved robot, or open the full builder. Same section,
            same order and same wording as the ranked strategy window — these are the
            two pre-match screens and a driver should not have to learn each one. */}
        {me && (
          <section className="ds-sec">
            <h2>Your robot</h2>
            {/* an imported or sandbox robot that is NOT going out, and why: one line */}
            {standInLine && <p className="ds-hint">{standInLine}</p>}
            {refusedLine}
            {/* WHAT YOU ARE BRINGING, said once. When it is one of your saved robots, the lit
                card below says it; this line is for a build that is not saved, which no card
                can show. It used to print over the lit card too, in a second vocabulary. */}
            {/* ...and when this seat's imported LOOK did not reach the room, why, in that same line's
                place (`ownLookLine`), so the section does not move when it arrives */}
            {sendImport && ownLook && ownLook.reason !== 'private' ? (
              <p className="ds-sub" role="status">
                {ownLookLine(ownLook)}
              </p>
            ) : (
              (robotRefused || !settings.savedRobots.some(isMine)) && (
                <div className="ds-sub ds-build-sub">
                  {mySpec.name}
                  <BuildLine spec={mySpec} game={settings.game} />
                </div>
              )
            )}
            {sendImport && relays && <ShareLookRow />}
            <div className="ds-opts robots">
              {settings.savedRobots.map((r, i) => (
                // the builder's own card (`RobotCard`), so a saved robot reads the same here as
                // it does in Configure: name, team, one build line
                <RobotCard
                  key={i}
                  spec={r}
                  game={settings.game}
                  on={isMine(r)}
                  team={teamLine(r)}
                  onPick={() => pickSpec({ ...r })}
                />
              ))}
              {/* imported robots, where this room can play them (never a record room) and this build
                  has the importer */}
              {importerOn && importOk === true && !isRecord && !roomOff
                ? (importLibrary.entries ?? []).map((e) => (
                    <RobotCard
                      key={e.id}
                      spec={e.spec}
                      game={settings.game}
                      on={libraryEntryFor(importLibrary.entries, mySpec.imported?.id)?.id === e.id}
                      imported
                      team={teamLine(e.spec)}
                      thumb={
                        importLibrary.thumbs[e.id] ? (
                          <span className="ds-robot-card-thumb">
                            <img className="ds-import-thumb" src={importLibrary.thumbs[e.id]} alt="" />
                          </span>
                        ) : undefined
                      }
                      // the card that answers for the robot already picked is a no-op: re-applying
                      // an out-of-date library copy would put its older spec back
                      onPick={() => (libraryEntryFor(importLibrary.entries, mySpec.imported?.id)?.id === e.id ? undefined : pickSpec({ ...e.spec }))}
                    />
                  ))
                : null}
              <button className="ds-opt mini" onClick={() => setBuilding(true)}>
                <span className="ot">Edit build</span>
              </button>
            </div>
          </section>
        )}
        {me && !spectating && ZENITH_AVAILABLE && autosMentioned() && !isRecord && moduleFor(roomGame).zenithAutos && (
          <LoadBoundary what="the autonomous picker" fallback={<div className="ds-loading">Loading autonomous…</div>}>
            <RoomAutoPicker
              game={roomGame}
              picked={autoPick}
              locked={!!me.ready}
              alliance={me.alliance}
              spec={me.spec}
              onPick={(id) => {
                autoPickRef.current = id;
                setAutoPick(id);
                const e = id === null ? null : zenithAutoById(roomGame, id);
                lobbyRef.current?.setZenithAuto(e ? { auto: e.auto, ...(e.waypoints ? { waypoints: e.waypoints } : {}) } : null);
              }}
            />
          </LoadBoundary>
        )}

          </>
        }
        drawerOpen={!!botOpen || (setupOpen && !!me && !spectating)}
        onCloseDrawer={() => {
          setSetupBot(null);
          setSetupOpen(false);
        }}
      />
      {/* THE FIRST TIME AN IMPORTED ROBOT GOES ONLINE ON THIS DEVICE, its owner is asked whether its look (the
          top picture and, in BIOBUZZ, a lighter 3D model: both made from their CAD) may be sent to the
          room. Seated, an import on the wire, a room that relays, and no answer yet: nothing is uploaded
          until it is `on` (`ImportVisualsClient.maybeUpload`), whatever this dialog shows. */}
      {phase === 'room' && !!me && !spectating && sendImport && relays && shareAnswer === 'ask' && <ShareLookDialog />}
    </RoomFriendsLayout>
  );
}

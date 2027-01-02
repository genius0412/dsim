import { WebSocketServer, WebSocket } from 'ws';
import { browseRooms } from './browse';
import { createServer, type IncomingMessage } from 'node:http';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { monitorEventLoopDelay, performance } from 'node:perf_hooks';
import v8 from 'node:v8';
import type { Client } from './room';
import {
  createRoom,
  registerSocket,
  resetWorkerPerf,
  simWorkerCount,
  startRoomWorkers,
  unregisterSocket,
  workerPerf,
  type RoomHandle,
} from './roomHost';
import { IMPORT_REFUSED_RANKED, importAdmission, importErrorFrame, importIdOf, isImportedSpec } from '../src/net/imported';
import { isSandboxSpec, SANDBOX_REFUSED_RANKED } from '../src/net/sandbox';
import { ROBOT_REFUSED_CODE, stripUnranked } from '../src/net/unranked';
import { VisualGetGate, visualSourceKey } from './importVisuals';
import { VISUAL_GETS_PER_SOURCE_MIN, VISUAL_ID_RX, VISUAL_REFUSAL_COPY, isVisualKind } from '../src/net/importVisuals';
import { clientNetwork } from './analytics';
import { coerceCaps, coerceRoomSettings, decodeClientMsg, encodeMsg, BB3D_REFUSAL, CUSTOM_ROOM_WATCHERS, DEFAULT_ROOM_CONFIG, physicsAllowed, runLengthAllowed, RATED_FORMATS, SERVER_CAPS, type ClientMsg, type LiveRoom, type LobbyPlayer, type RoomConfig, type ServerMsg, type SiteStatus } from '../src/net/protocol';
import { coerceName, sanitizePlayer } from '../src/net/sanitize';
import type { RobotSpec } from '../src/types';
import { cleanName } from '../src/sim/cleanName';
import { stripUnentitledCosmetics } from '../src/cosmetics';
import { authConfigured, emailGateRefusal, verifyAuthToken } from './auth';
import { initPhysics } from '../src/sim/physicsEngine';
import { initPhysics3d } from '../src/games/biobuzz/sim3d/engine';
import { warmUp, warmupEnabled } from './warmup';
import { migrate } from './db/migrate';
import { persistMatch, persistDodges, persistBehaviour } from './persist';
import { routeTarget } from './routing';
import { IMPORTS_OPEN_HERE, SERVER_CHANNEL, advertisedCaps, isAlphaServer } from './channel';
import { makeAdopter, prodApiBase } from './usernameAdopt';
import { moderateName } from './moderation';
import { admitCalled, admitPlayer, ROBOT_UNFIT } from '../src/net/fitDoor';
import { sweepNames } from './db/nameSweep';
import { handleWatch } from './watch';
import { LAN_MODE, enforceLanPolicy } from './lanMode';
import { LAN_SIGNALLING, LAN_UPLOADS } from './lanUploads';
import { LanSignalling } from './lanSignal';
import { chargeStanding, rankedLock } from './standing';
import { lockRemaining, tierOf,
  STANDING_MAX,
} from '../src/standing';
import { isReportReason, lookReportDetail, REPORT_DETAIL_MAX } from '../src/report';
import { cleanMessage, ratingRefund } from '../src/notices';
import { noticeCorrection, noticeMisscore, noticeReportTriage, noticeStandingEdit, costOf } from './notices';
import { recalcAct } from './ratingRecalc';
import { handleApi, readBody } from './api';
import { ADMIN_IDS, ADMIN_LIST, OWNER_ID } from './staff';
import {
  refreshLockdown,
  currentLockdown,
  lockdownRefusal,
  siteAccess,
  forgetAccess,
  refreshBanners,
  legacyNotice,
  siteStatus,
  statusSignature,
  addBanner,
  adminBannerList,
  editBanner,
  endBannerNow,
  removeBanner,
  announceRestart,
  cancelRestart,
} from './siteState';
import { communityFeed, refreshCommunityEvents } from './communityEvents';
import { serveClient, servingClient } from './static';
import { Matchmaker } from './matchmaking';
import { MATCHMAKER_REGION } from './regions';
import { BALANCE_VERSION } from '../src/config';
import { periodLabel, seasonFor } from '../src/seasons';
import { coerceGameId, isGameId, serverPhysics } from '../src/games/types';
import { simModuleFor } from '../src/games/sim';
import { runStarSweep, warnNoToken, STAR_SWEEP_MS } from './stargazers';
import { runBoostSweep, BOOST_SWEEP_MS } from './boosts';
import { WakeTally } from './wakeLog';
import { desktopBundleNotice } from './desktopNotice';
import { dbEnabled } from './db/pool';
import { isStagedRoomCode, type PendingMatch } from './matchTypes';
import { claimCompetitionRoom, competitionOfArchived, isCompetitionRoomCode, setCompetitionLive } from './competitions';
import { startCompetitionRunner } from './competitionRunner';
import {
  currentSeasonNumber,
  purgeSeasonReplays,
  startNewSeason,
  takePendingMatch,
  createPendingMatch,
  cleanupStalePending,
  adminListRecords,
  deleteRecordById,
  deleteUserRecords,
  searchProfiles,
  setHandle,
  getProfile,
  grantSupporter,
  revokeSupporter,
  refundKofiPayment,
  listSupporterGrants,
  clearUsername,
  setSuspension,
  getSuspension,
  deleteAccount,
  clearSpentRows,
  createAnnouncement,
  deleteAnnouncement,
  upsertPresence,
  globalPresence,
  globalLiveRooms,
  adminPresence,
  recentMatches,
  submitReport,
  distinctReporters,
  getStanding,
  listStandingEvents,
  standingsFor,
  listReportedUsers,
  listReportsFor,
  listScoreReports,
  matchScoreDetail,
  correctMatchScore,
  adminEditStanding,
  resolveScoreReport,
  submitScoreReport,
  setReportsStatus,
  refundMatchRatings,
  userRecentMatches,
  getMaintenance,
  setMaintenance,
  maintenanceBiting,
  ACCESS_GROUPS,
  isAccessGroup,
  isBannerKind,
  grantAccess,
  revokeAccess,
  listAccessMembers,
  resolvePlayerTag,
  ensureProfile,
  adoptUsernameIfNull,
  type AccessGroup,
  type BannerInput,
  type PresencePlayer,
  type PresenceAnon,
  type PresenceGuest,
  challengeParty,
  clearRoomInvitesTo,
  syncStaffRoles,
  syncTeamBadges,
  runRewardJob,
  type GlobalPresence,
  // the admin console's own layer (migration 0041)
  profileNames,
  writeAudit,
  listAudit,
  auditActions,
  adminUserDetail,
  addAdminNote,
  deleteAdminNote,
  liveRoomsByUser,
} from './db/repo';
import {
  coerceAccessMs,
  coerceHomeRegion,
  coerceRoomKind,
  hostedBy,
  isQueueMode,
  legalRoomCode,
  remoteLiveConflict,
} from './admission';

/**
 * Authoritative DECODE game server (Phase 0). One WebSocket per client; rooms are
 * keyed by lowercased room code. The server imports the SHARED src/sim and runs
 * the match loop inside each Room (see room.ts). Lobby + match live on the same
 * connection, so there is no separate signaling service.
 *
 * Run: `npm run server` (tsx watch) or `npm run server:start`. Configure the
 * client with VITE_GAME_SERVER_URL=ws://localhost:8787. Deploy: see docs/deploy.md
 * (Fly.io). A plain GET /health returns 200 for the platform health check.
 */

/**
 * SELF-HOSTED (LAN) POLICY, DECIDED BEFORE ANYTHING READS THE ENVIRONMENT.
 *
 * `LAN_MODE=1` makes this process a LAN server in its own right rather than by virtue of how
 * it was launched: no database, no credentials, no admin surface. `SERVE_CLIENT` without it
 * refuses to boot. Both rules and the reasoning behind them are in `server/lanMode.ts`.
 *
 * It runs HERE, above the module constants below, because `ADMIN_USER_IDS` and `OWNER_USER_ID`
 * are read into `const`s a couple of hundred lines down and a scrub after that would scrub
 * nothing. `DATABASE_URL` and the JWKS are not on this clock at all — `db/pool.ts` and
 * `auth.ts` read `LAN_MODE` in their own module bodies, which run before this statement does.
 */
enforceLanPolicy();

const PORT = Number(process.env.PORT ?? 8787);
/** the alpha adopts the username the same account holds on production (`usernameAdopt.ts`);
 *  inert on every other channel */
const adoptProdUsername = makeAdopter({
  channel: SERVER_CHANNEL,
  base: prodApiBase(),
  fetchFn: (...a) => fetch(...a),
  now: Date.now,
  ownUsername: async (id) => (await profileNames([id])).get(id)?.username,
  allowed: async (name) => {
    const r = await moderateName(name);
    return r.allowed && !r.budget;
  },
  adopt: adoptUsernameIfNull,
});
const rooms = new Map<string, RoomHandle>();
/**
 * A STAGED CODE WHOSE ROSTER IS STILL BEING READ, by the join that created its room. A second
 * join for the same code skips the claim (the room exists) and can reach the roster check in
 * `joinRoom` first; it waits on this, so a driver is never judged against a roster that has not
 * arrived. Settled and removed whether the claim found a match, found none or threw.
 */
const stagedClaims = new Map<string, Promise<void>>();
/** the robot each driver of a staged match was fitted with, by user id, where theirs did not fit (`admitCalled`) */
const calledFits = new WeakMap<RoomHandle, Map<string, RobotSpec>>();
/**
 * LAN rendezvous, kept deliberately apart from `rooms`.
 *
 * A LAN match has no `Room` on this server — the authoritative room runs in the host's tab
 * and this process only introduces the peers (`server/lanSignal.ts`). Sharing the `rooms` map
 * would mean every consumer of it (the reaper, `/api/live`, the matchmaker, admission control)
 * having to learn about a room with no simulation, no clients and no results. The codes are
 * checked against each other so a player can never be told two different things by one code;
 * nothing else is shared.
 */
const lanSignals = new LanSignalling();

/**
 * MAY A SIGNED-OUT PLAYER HOST HERE? — only on a server that has no idea who anybody is.
 *
 * `LanSignalling.claim` requires an account, and the reason is real: the host is the one who
 * uploads the match afterwards (`POST /api/lan`), so an anonymous host on the cloud is a match
 * whose data has nowhere to land. That rule is unchanged for every deployment that can actually
 * check — it is the whole point of the feature that the data comes home.
 *
 * But `authConfigured` is false when this process has no `NEON_AUTH_URL`: no JWKS, no
 * verification, every client anonymous whatever it sends. On such a server "sign in first" asks
 * for something that cannot be done — there is no identity to have — and the effect is not a
 * closed door but a feature that simply does not run. That is exactly the shape of a LAN server
 * (`LAN_MODE` scrubs `NEON_AUTH_URL` itself) and of a laptop running `npm run lan:tab` to test
 * tab hosting between two machines with no cloud at all.
 *
 * ⚠️ **IT IS DERIVED, NOT DECLARED.** There is deliberately no `LAN_ANON_HOSTS=1` variable: a
 * flag could be set on a deployment that DOES have accounts, which is the one configuration
 * this must never permit. Reading it off `authConfigured` makes that unreachable rather than
 * discouraged — prod and alpha both set `NEON_AUTH_URL`, so both refuse an anonymous host no
 * matter what else is in the environment. `LAN_SIGNALLING` is still required on top: a server
 * that cannot identify anybody is not thereby a server that introduces strangers.
 *
 * What a signed-out host loses is the upload, and it keeps the match the way practice keeps
 * one — on the device, in the backlog, until there is an account and a server to file it with.
 */
const LAN_ANON_HOSTS = !authConfigured;

/**
 * `SERVER_CAPS` plus what only THIS process's environment can answer.
 *
 * `LAN_ANON` is the one a client cannot work out for itself. The LAN screen has to decide
 * whether to disable the host button and tell somebody to sign in, and on a server with no
 * accounts that sentence is both wrong and unactionable — there is nothing to sign in to. The
 * cap is the same server→client channel `party` uses, and for the same reason: one app serves
 * every client build, so a feature that would MISBEHAVE rather than degrade is gated on the
 * answer instead of guessed from the build.
 *
 * It is not in `SERVER_CAPS` itself because that list is a shared constant in `protocol.ts`,
 * where `process.env` does not belong — the client imports that module.
 */
const presenceCaps: string[] = [
  /* `robotImport` and `importVisuals` only where the importer ships (`IMPORTS_OPEN_HERE`): a client
     offers an imported robot, or uploads its look, only on those words */
  ...advertisedCaps(SERVER_CAPS, IMPORTS_OPEN_HERE),
  /* `lan` SAYS THIS DEPLOYMENT OFFERS LAN AT ALL, and it is what lights the client's entry
     points — the Play tile, `/lan`, the banner, the Career rows. It exists because the
     client half used to be `VITE_LAN_ENABLED`, baked in at BUILD time, so switching LAN on
     for an environment meant a Vercel env edit and a cache-free redeploy IN ADDITION to
     this deploy. Those are held by different people here, and the two promptly disagreed:
     alpha ran a deployed, switched-on rendezvous that no client could see. Advertising it
     costs nothing — this response is already polled — and the cosmetic half can no longer
     drift from the authoritative one, because it is now READ FROM it.

     Either half counts. `LAN_SIGNALLING` alone is a complete feature (host in a tab, play,
     keep the replay on the device); `LAN_UPLOADS` alone is the older self-hosted path. A
     deployment with neither says nothing and the client stays dark, which is production. */
  ...(LAN_SIGNALLING || LAN_UPLOADS ? ['lan'] : []),
  ...(LAN_SIGNALLING && LAN_ANON_HOSTS ? ['lanAnon'] : []),
];

/**
 * What a refused signalling request says, in one place.
 *
 * These are read by a player, not by a developer: "that code isn't hosting" is something they
 * retype, so it must not arrive as a stack-shaped `error` that tears the lobby down. The
 * refusal reasons are the protocol's; the sentences are here so the wire stays terse.
 */
const LAN_REFUSALS: Record<
  'badcode' | 'taken' | 'busy' | 'auth' | 'nohost' | 'full' | 'toobig' | 'nopeer' | 'closed',
  string
> = {
  closed: 'This server doesn’t offer browser hosting yet.',
  badcode: "That isn’t a valid room code.",
  taken: 'That code is already in use. Try another.',
  busy: 'This server has no room for another LAN game right now. Try again shortly.',
  auth: 'Sign in to host a LAN game. Matches are saved to your account.',
  nohost: "Nobody is hosting that code. Check it with the host and try again.",
  full: 'That LAN room is full.',
  toobig: 'That connection request was too large.',
  nopeer: 'That player is no longer connected.',
};

// Has this machine staged a ranked match whose row might still be sitting in
// `pending_matches`? Arms the reaper below; see the note on its interval for why
// an idle machine must not sweep on a timer.
let pendingStaged = false;
const matchmaker = new Matchmaker(
  dbEnabled
    ? {
        stage: async (m) => {
          pendingStaged = true;
          await createPendingMatch(m);
        },
      }
    : {},
);

// live presence, surfaced at GET /api/presence (polled by the client so the
// homepage/ranked screens can show who's around WITHOUT anyone holding a standing
// socket — a persistent presence connection from every visitor would keep the
// auto-stopping Fly machine awake 24/7 and defeat the idle-to-zero cost model).
// `online` = open sockets (people actually engaged with multiplayer; solo/free
// players never connect). `signedIn` = DISTINCT authenticated users (deduped by
// userId, so multiple tabs count once).
let onlineCount = 0;
const authedUsers = new Map<string, number>(); // userId -> live socket count
/**
 * Has a signed-in player been on THIS machine since the last hourly reward sweep? The sweeps
 * read Postgres, so an unconditional hourly pass on every machine wakes Neon for five billed
 * minutes an hour, per machine, with nobody playing. A grant only matters to somebody who is
 * here to see it, and a GitHub link sweeps on its own (`server/api.ts`), so an idle machine
 * skips the pass. See "IDLE MEANS SILENT" below.
 */
const authedSinceSweep = { star: false, boost: false, tombstone: false };
/** consume one sweep's flag: has this machine had a signed-in player since that sweep last ran? */
const sweepWanted = (kind: keyof typeof authedSinceSweep): boolean => {
  const want = authedSinceSweep[kind] || authedUsers.size > 0;
  authedSinceSweep[kind] = false;
  return want;
};
/** Publish this machine's presence row RIGHT NOW. Installed by the heartbeat below;
 *  a no-op until then (and in tests, which never start it). Called on the
 *  empty -> occupied edge so the first player of a quiet period is visible to the
 *  OTHER regions in milliseconds instead of on the next 5s tick. */
let beatNow: () => void = () => {};

// "one live game per user": userId -> code of the room whose MATCH they're currently
// in. Set by a room when its match begins (Room.onUserActive), cleared when their slot
// is released (finalize / grace-drop / room stop). A user with an entry here is refused
// a second join/queue elsewhere — they must rejoin or leave that game first. Reconnects
// (the `rejoin` message) bypass this, so returning to your OWN game always works.
const userRoom = new Map<string, string>();

/**
 * Every live socket on this machine, by its connection id, and whether it has
 * proven an account.
 *
 * Needed because an anonymous player who is just browsing belongs to no room and no
 * queue, so nothing else on the server knows they exist as an individual — only the
 * `onlineCount` integer does. The operator view lists guests row by row, and a row
 * needs something to BE. The id is this process's own per-socket routing id: not an
 * IP, not a fingerprint, deleted on close, and unrelated to the id the same person
 * gets if they reconnect.
 */
const liveSockets = new Map<string, { authed: boolean }>();

/*
 * MAINTENANCE / SITE LOCKDOWN and the BANNERS live in `server/siteState.ts`: a timed cache of
 * the database rows every machine must agree on, the "who may pass" rule, and the refusal
 * sentence. Admins always pass; access groups pass a lockdown that lists them.
 */
/**
 * WHAT A SUSPENDED PLAYER IS TOLD AT THE DOOR (0043).
 *
 * ⚠️ IT NAMES THE ACT, CARRIES THE MODERATOR'S OWN REASON, AND SAYS WHEN IT ENDS — the same
 * three things `lockoutMessage` gives a maintenance window, and for the same reason. "You are
 * suspended" with nothing after it is not a refusal a person can do anything with: it
 * generates an appeal that has to be answered by looking the account up by hand, which is the
 * work this console exists to remove.
 *
 * The date is FORMATTED IN UTC and labelled as such. A bare `toLocaleString()` on a server
 * prints the machine's zone, which on Fly is UTC and is not the reader's — and a wrong local
 * time is worse than an explicit foreign one, because the reader has no way to tell.
 */
function suspensionMessage(s: { until: number | null; reason: string | null }): string {
  const why = s.reason?.trim();
  const when = s.until ? `${new Date(s.until).toISOString().slice(0, 16).replace('T', ' ')} UTC` : null;
  return (
    `This account is suspended from online play${when ? ` until ${when}` : ''}.` +
    (why ? ` Reason: ${why}` : '') +
    ' Free drive and practice still work.'
  );
}

/** true if this user already has a LIVE match in a DIFFERENT room (stale entries whose
 * room has since vanished are pruned and treated as clear). */
const activeElsewhere = (userId: string, code: string): boolean => {
  const other = userRoom.get(userId);
  if (!other || other === code) return false;
  if (!rooms.has(other)) {
    userRoom.delete(userId);
    return false;
  }
  return true;
};

/**
 * A SOLO RECORD RUN NEVER BLOCKS ITS OWN OWNER FROM STARTING ANOTHER ONE.
 *
 * ⚠️ THIS IS WHAT MAKES THE RESTART BUTTON WORK, and it is needed because restarting a
 * record run is a full TEARDOWN: the client disposes its session and opens a BRAND-NEW
 * `rec-` room (see `restartRun`), so the new run arrives as a join from an account the
 * old room is still holding a lock for. Whether the old lock has been let go by then is
 * a race the client cannot win — its close frame and the new socket's handshake are two
 * different connections — and the old room can legitimately still be holding on anyway,
 * because a run decided at the buzzer is kept alive (`finishing`) until the field settles
 * and the score is written. Either way the player pressed restart and got "You already
 * have a game in progress", about a run they had just ended.
 *
 * The lock exists to stop one account occupying two seats or two RATED games at once. A
 * solo record run has no opponent, no alliance and no rating: the only person it can ever
 * be in the way of is the person who started it. So it yields, and it is the ONLY kind of
 * room that does — versus, duo and ranked all still refuse, because there the lock is
 * protecting somebody else.
 *
 * Only the LOCK is released (`releaseSeatLock`), never the room: a run already decided
 * must still finish settling and write its score, with nobody watching.
 */
const releaseSoloRecordHold = (userId: string): boolean => {
  const held = userRoom.get(userId);
  if (!held) return false;
  const hr = rooms.get(held);
  if (!hr) {
    userRoom.delete(userId); // stale entry for a room that is already gone
    return true;
  }
  if (!hr.soloRecord) return false;
  hr.releaseSeatLock(userId);
  userRoom.delete(userId); // belt and braces: the room may never have registered it
  return true;
};

/**
 * Is this user supposed to be LOADING INTO a ranked match right now?
 *
 * A pairing the matchmaker staged holds the same single-game lock a live match does
 * (`Room.applyPending`), so this reads the same map — but it answers the narrower
 * question the ranked queue needs: not "is there a game somewhere" but "is the server
 * already counting down `RANKED_JOIN_GRACE_MS` on this account". That window is the one
 * a player can walk back into the queue during — a refresh loses the room client-side
 * while the room keeps its clock — and the one where being let back in earns them a
 * no-show charge for the match they were re-queueing away from.
 */
const stagedElsewhere = (userId: string): boolean => {
  const code = userRoom.get(userId);
  if (!code) return false;
  const r = rooms.get(code);
  if (!r) {
    userRoom.delete(userId);
    return false;
  }
  return r.staging() && r.stagedFor(userId);
};

/**
 * "Play a friend", rated: turn the party token off the wire into a token the
 * matchmaker is allowed to trust — or refuse it.
 *
 * The token is a shared secret between two people who challenged each other, and
 * everything downstream treats entries sharing one as a pair that MUST be matched
 * together. So it cannot be taken on the client's word: without this check any two
 * clients could agree on a string and stage themselves a rated, leaderboard-moving
 * match having never been friends, never sent a challenge, and never had the other
 * person see anything. `challengeParty` resolves the token against the real
 * challenge row and only answers for an account actually named on it, which also
 * means a third client that GUESSES a live token still can't join the pair.
 *
 * Returns null for an ordinary open-queue entry (no token — the common case),
 * `'bad-token'` for one to reject, or the verified token to enqueue under.
 */
type VerifiedParty = { token: string } | null | 'bad-token';
async function verifyParty(
  userId: string,
  msg: Extract<ClientMsg, { t: 'queue' }>,
): Promise<VerifiedParty> {
  const token = typeof msg.party === 'string' ? msg.party.trim() : '';
  if (!token) return null;
  const format = typeof msg.partyFormat === 'string' ? msg.partyFormat : '';
  const spec = RATED_FORMATS[format];
  // the format decides the queue it belongs in, so a token issued for one must not
  // be spendable in the other. A retired closed-pair format (`rated1v1`, or any queue
  // still carrying `partyOnly`) is refused here, never downgraded into the open pool.
  if (!spec || spec.mode !== msg.mode || msg.partyOnly) return 'bad-token';
  // no DB (local dev) ⇒ no challenges exist to verify against. Drop the party and
  // let them pair through the open queue, which on a single dev machine is the
  // same two people anyway.
  if (!dbEnabled) return null;
  const pair = await challengeParty(userId, token, format);
  if (!pair) return 'bad-token';
  return { token };
}
/** a challenge is always exactly two people: the one who sent it and the one who
 * accepted. The matchmaker needs the number to know when the party is complete. */
const PARTY_SIZE = 2;

// ADMIN_USER_IDS / OWNER_USER_ID, parsed once in server/staff.ts (siteState.ts reads them too)


/**
 * PUSHING THE SITE STATUS (lockdown + banners) TO THIS MACHINE'S SOCKETS.
 *
 * The restart notice used to be a variable on whichever machine the admin POST landed on, so
 * players on every other region never saw it. It is a database row now (0052), every machine
 * reads the set every `SITE_PUSH_MS`, and each sends a CHANGE to its own sockets: new clients
 * get `siteStatus`, older ones the `serverNotice` they have always understood.
 */
let pushedSig: string | null = null;
let pushedNotice: string | null = null;
function pushSiteStatus(): number {
  const now = Date.now();
  const sig = statusSignature(now);
  let n = 0;
  if (sig !== pushedSig) {
    pushedSig = sig;
    const st = siteStatus(now);
    n = broadcastAll({ t: 'siteStatus', lockdown: st.lockdown, banners: st.banners });
  }
  const notice = legacyNotice(now);
  const nsig = notice ? JSON.stringify([notice.message, notice.until]) : '';
  if (nsig !== pushedNotice) {
    // an older client clears its banner on an empty message
    if (notice || pushedNotice) broadcastAll(notice ?? { t: 'serverNotice', kind: 'info', message: '' });
    pushedNotice = nsig;
  }
  return n;
}
const SITE_PUSH_MS = 5000;

/** broadcast a message to EVERY open socket; returns how many got it */
function broadcastAll(m: ServerMsg): number {
  const payload = encodeMsg(m);
  let n = 0;
  for (const ws of wss.clients) {
    if (ws.readyState === WebSocket.OPEN) {
      // same size rule as every other send — see COMPRESS_THRESHOLD. An admin notice is a
      // sentence; deflating it costs a threadpool round trip to save nothing.
      ws.send(payload, { compress: payload.length >= COMPRESS_THRESHOLD });
      n++;
    }
  }
  return n;
}

/** read a small request body (admin POSTs) with a hard cap so a bad client can't
 * exhaust memory. Rejects past 16KB — announcements are tiny. `readBody` STOPS at the cap
 * (detaches and destroys the request); the local copy this replaced rejected and then went on
 * appending every later chunk to the same string for as long as the sender kept writing. */
function readAdminBody(req: import('node:http').IncomingMessage): Promise<string> {
  return readBody(req, 16 * 1024);
}

// an explicit HTTP server so we can answer GET /health (Fly/Load-balancer probe)
// while the WebSocket upgrade rides the same port
const REGION = process.env.FLY_REGION ?? process.env.SERVER_REGION ?? '';

/**
 * A ONE-MACHINE DEPLOYMENT NEVER REPLAYS (`SINGLE_REGION=1`, fly.alpha.toml). Every routing hint
 * names a region, and on the alpha every region but its own has no machine, so replaying sends the
 * request nowhere: a client built while the alpha was in iad, an invite or room code stamped
 * there, a competition row naming it. Answered here instead. Production's fleet is unchanged.
 */
const SINGLE_REGION = process.env.SINGLE_REGION?.trim() === '1';

/**
 * THIS MACHINE AUTO-STOPS WHEN IDLE: a satellite, not the always-warm primary (Fly sets
 * `PRIMARY_REGION` from fly.toml's `primary_region`, and `min_machines_running` holds only
 * that one up). A satellite is cheap only while it is stopped, so two things below apply to
 * satellites alone: the idle-socket release and the wake log. Off locally and on a
 * single-region deploy, where nothing auto-stops.
 */
const AUTO_STOPS = !!REGION && !!process.env.PRIMARY_REGION && REGION !== process.env.PRIMARY_REGION;

/**
 * A SOCKET THAT IS NOT IN A LIVE MATCH AND HAS SAID NOTHING FOR THIS LONG IS CLOSED (satellites
 * only). A results screen or a lobby left open in a background tab held its socket — and the
 * session pings every 300 ms on top — so the machine never went idle and ran all night for a
 * game that had ended hours before. "Said nothing" ignores `ping` and `input`, which a client
 * sends on a timer whether anybody is there or not. Closed with `IDLE_CLOSE_CODE`, which a
 * current client treats as final (`transport.ts`); an older one reconnects once, finds its
 * finished-room seat already freed (`Room.detach`, clean), is refused, and closes.
 */
const IDLE_RELEASE_MS = 15 * 60_000;
const IDLE_CLOSE_CODE = 4002;
/** every open socket's idle state, for the sweep below (satellites only) */
const idleWatch = new Map<WebSocket, { saidAt: () => number; busy: () => boolean; release: () => void }>();
if (AUTO_STOPS) {
  const t = setInterval(() => {
    const now = Date.now();
    for (const s of [...idleWatch.values()]) {
      if (!s.busy() && now - s.saidAt() > IDLE_RELEASE_MS) s.release();
    }
  }, 60_000);
  t.unref?.();
}

/** see `server/wakeLog.ts` — one line a minute naming the HTTP requests a satellite answered */
const wakeTally = new WakeTally();
if (AUTO_STOPS) {
  const t = setInterval(() => {
    const line = wakeTally.drain(60);
    if (line) console.log(line);
  }, 60_000);
  t.unref?.();
}

// ---- perf probe (GET /api/perf) ---------------------------------------------
// Sizing evidence. The question "can this machine run on a SHARED cpu?" is not
// answered by average cpu% — the room loop is a FIXED 60Hz step that must finish
// inside 16.67ms, and Fly throttles a shared machine to a small baseline once its
// burst credits drain. The symptom is then an event loop that stops turning: the
// /health probe misses its timeout and the machine flaps unhealthy (see fly.toml).
// So measure the thing that actually predicts that: EVENT LOOP DELAY, alongside
// cpu-seconds-per-second (= cores in use) and how many rooms produced that load.
// Read it repeatedly during real matches before changing any machine's cpu kind.
//
// RESOLUTION MUST STAY WELL UNDER THE 16.67ms STEP BUDGET. This was `resolution: 10`,
// which is the histogram's sampling period AND therefore its noise floor: a completely
// idle machine reported mean 10.18 / p99 11.2ms, and two machines in different regions
// on different CPU sizes returned identical numbers because the figure was measuring the
// timer, not the loop. That made the tuning rule this comment states — "p99 approaching
// 16.67ms means the loop is late" — impossible to apply: the floor was already 60% of
// the budget, so real lag and idle were indistinguishable. At 1ms an idle loop reads
// ~1ms and the number means what it claims to.
const loopDelay = monitorEventLoopDelay({ resolution: 1 });
loopDelay.enable();
/** ms epoch of the last `?reset=1` (or boot) — `max` is only meaningful relative to it */
let loopDelaySince = Date.now();
let cpuMark = process.cpuUsage();
let cpuMarkAt = process.hrtime.bigint();
/** cores in use since the previous call — sampling resets the window */
function coresInUse(): number {
  const now = process.hrtime.bigint();
  const d = process.cpuUsage(cpuMark);
  const elapsedUs = Number(now - cpuMarkAt) / 1000;
  cpuMark = process.cpuUsage();
  cpuMarkAt = now;
  if (elapsedUs <= 0) return 0;
  return (d.user + d.system) / elapsedUs;
}
/** share of the time since the previous call that THIS thread's loop was busy (0..1) —
 *  sampling resets the window, like `coresInUse`. With room workers it is the socket thread's
 *  own load, which `cores` (the whole process) cannot show. */
let eluMark = performance.eventLoopUtilization();
function loopBusy(): number {
  const e = performance.eventLoopUtilization(eluMark);
  eluMark = performance.eventLoopUtilization();
  return Math.round(e.utilization * 1000) / 1000;
}
// stable per-machine id for the shared presence table (unique per Fly machine)
const MACHINE = process.env.FLY_MACHINE_ID || REGION || 'local';

/**
 * WHICH BUILD IS THIS MACHINE RUNNING? — reported as `x-build` on `GET /health`.
 *
 * `/health` answered a bare `ok`, so there was no way to tell a deployed fix from an
 * undeployed one from outside: "is this bug in the code or in the running image" cost a
 * day of argument over the record-restart report (2026-09-19), and `/api/presence`'s
 * capability list only moves when a capability does. `FLY_MACHINE_VERSION` is set by the
 * platform and changes on EVERY release, which is exactly the question being asked; set
 * `BUILD_REF` in the deploy if you want the git sha instead of an opaque id.
 */
const BUILD_REF = process.env.BUILD_REF || process.env.FLY_MACHINE_VERSION || 'dev';

/**
 * ADMISSION CONTROL — the maximum number of rooms this machine will HOST.
 *
 * There was no limit at all: every `join` for an unknown code created a room, so a
 * busy region did not degrade, it collapsed — and it collapsed for everyone already
 * playing on that machine, not just for the arrival that tipped it over. That is the
 * worst possible failure shape, because the server has no back pressure of its own:
 * past saturation `Room.startLoop` SHEDS simulation time rather than consuming more
 * CPU (it caps catch-up at 8 ticks and clamps the accumulator at 0.25 s), so the
 * machine never looks overloaded on CPU while every match on it stutters. Measured:
 * `cores` flat at 0.80-0.89 from 8 rooms to 48 while the snapshot gap p50 went 35 ms
 * to 248 ms (docs/capacity.md §0).
 *
 * Refusing the 25th room is a bad experience for one person. Accepting it is a bad
 * experience for everyone in the other 24.
 *
 * ⚠️ THE CAP IS A ROOM COUNT, NOT A LOAD READING, AND THAT IS DELIBERATE FOR NOW.
 * Event-loop lag is the honest saturation signal and `/api/perf` already reports it,
 * but `loopDelay` is a since-reset histogram whose percentiles move too slowly to
 * admit or refuse a single connection on, and `coresInUse()` cannot be called here at
 * all — it RESETS its sampling window, so polling it would corrupt the figure
 * `/api/perf` reports. A lag-driven cap is the follow-up once there are real Linux
 * numbers to calibrate against (see docs/capacity.md §0: none of the latency
 * thresholds are measurable on the Windows dev box).
 *
 * 24 is deliberately well ABOVE the measured redline (~13 driven DECODE rooms per
 * core, ~10 with margin) rather than at it. This is a runaway guard, not a tuning
 * knob: set it near the redline and a machine refuses players while it still has
 * headroom for the many rooms that are parked rather than actively driven, which cost
 * 0.031 cores instead of 0.075.
 *
 * 0 disables the cap. Off by default OFF Fly, because the load harness routinely runs
 * 48-room sweeps against a local server and a cap would silently truncate them.
 */
const MAX_ROOMS = ((): number => {
  const raw = process.env.MAX_ROOMS;
  if (raw !== undefined && raw !== '') {
    const n = Number(raw);
    if (Number.isFinite(n) && n >= 0) return Math.floor(n);
  }
  return REGION ? 24 : 0;
})();

/**
 * SPECTATOR ADMISSION — the cap `MAX_ROOMS` does not provide.
 *
 * `MAX_ROOMS` bounds how many matches a machine SIMULATES; nothing bounded how many people
 * WATCH one. A spectator takes the same 30 Hz snapshot stream a driver takes, and the
 * `spectate` path reaches it without a room slot, without a room cap (the room already
 * exists, so the admission check above never runs) and without signing in — so one shared
 * link was an unbounded fan-out on a machine whose whole capacity model is per-room.
 * Egress, not compute, is the cliff (docs/capacity.md §5), and audience is pure egress.
 *
 * TWO caps because they fail differently. The per-room one is the realistic shape — one
 * match everybody wants to see — and refusing there costs nobody else anything. The
 * machine-wide one is what the event loop actually pays, across every room at once.
 *
 * The numbers are deliberately generous rather than measured: 24 is a full match's worth of
 * teams watching one room, and 192 is eight such rooms, which is already more audience than
 * `MAX_ROOMS` worth of DECODE rooms can produce drivers. They are runaway guards in exactly
 * the sense `MAX_ROOMS` is (see its note above) — set from what a crowd plausibly looks
 * like, not from a measured redline, because there is no Linux measurement of spectator cost
 * to set one from. Both are env-overridable and `0` disables, same convention as MAX_ROOMS.
 *
 * ⚠️ A HIDDEN ADMIN OBSERVER COUNTS. `Room.spectatorCount()` is deliberately the total and
 * not `visibleSpectators()`: the JWT that would identify an admin is verified asynchronously
 * AFTER attach (so a slow verify never costs them the start of a match), so there is nothing
 * to exempt them on at admission time — and a cap that could be bypassed by not being
 * displayed would not be a cap. With these values an admin is only ever refused on a room
 * that is already carrying two dozen watchers.
 */
const spectatorCap = (name: string, dflt: number): number => {
  const raw = process.env[name];
  if (raw !== undefined && raw !== '') {
    const n = Number(raw);
    if (Number.isFinite(n) && n >= 0) return Math.floor(n) || Infinity;
  }
  return dflt;
};
const MAX_SPECTATORS_PER_ROOM = spectatorCap('MAX_SPECTATORS_PER_ROOM', 24);
const MAX_SPECTATORS = spectatorCap('MAX_SPECTATORS', 192);
/**
 * A CUSTOM ROOM'S WATCHERS (docs/rooms-redesign.md). Its lobby names every one of them, and each
 * costs a driver's snapshot stream once the match starts (costprobe: 24 KiB/s a watcher in a DECODE
 * 2v2, 20 in BIOBUZZ 3D, 83 in Chain Reaction), so a friends' room carries eight: two teams' worth,
 * and at most three times a 2v2's own egress. A ranked or competition match keeps the per-room cap
 * above. `0` disables, env-overridable.
 */
const MAX_SPECTATORS_CUSTOM = spectatorCap('MAX_SPECTATORS_CUSTOM', CUSTOM_ROOM_WATCHERS);
/** a player-made versus room (a code somebody typed, never one the matchmaker staged) */
const isCustomRoom = (r: RoomHandle): boolean => r.config.kind === 'versus' && !!r.config.settings && !isStagedRoomCode(r.code);
const WATCHERS_FULL = `This room already has ${CUSTOM_ROOM_WATCHERS} spectators.`;
/** attached spectators across every room on this machine (see the caps above) */
let spectatorTotal = 0;

/**
 * PER-NETWORK HOSTING CAP — how many rooms one client address may be HOSTING at once.
 *
 * `MAX_ROOMS` bounds a machine and nothing bounded who fills it: a room is created by any
 * socket that sends `join` with a new code, signed in or not, and an idle lobby held a slot
 * forever — so 24 anonymous sockets from one address refused every new room in the region,
 * and the Discord activity (pinned to one machine) with it.
 *
 * GENEROUS ON PURPOSE, because FTC teams play from a school or venue where everybody shares
 * one NAT address. And it never counts a room playing a live match with a signed-in driver in
 * it (`Room.countsTowardHostCap`): a building full of real matches is the traffic this must
 * never touch, and one account can only be seated in one live match anyway. What it counts is
 * lobbies and anonymous runs — the things that cost a slot and prove nothing. Only a room this
 * attempt CREATED is checked, after a staged ranked pairing has been claimed (a staged room is
 * never refused here: that would charge four people a dodge for somebody else's lobbies).
 *
 * Off by default off Fly (`REGION` unset), like `MAX_ROOMS`: the load harness opens its whole
 * sweep from one address. `0` disables; env-overridable.
 */
const MAX_HOSTED_PER_IP = spectatorCap('MAX_HOSTED_PER_IP', REGION ? 12 : 0);
/**
 * PER-NETWORK SPECTATOR CAP — watchers one client address may have attached at once, across
 * every room on this machine. Without it the machine-wide `MAX_SPECTATORS` was one address's to
 * fill. 48 is two full rooms' worth of watchers from one building. Off by default off Fly for
 * the harness, `0` disables, env-overridable.
 */
const MAX_SPECTATORS_PER_IP = spectatorCap('MAX_SPECTATORS_PER_IP', REGION ? 48 : 0);
/**
 * IDLE LOBBY REAPER — a lobby (no world, no staged pairing, no start window) with no DRIVER
 * activity for this long is closed. A room held a `MAX_ROOMS` slot for as long as one socket
 * sat in it, with no limit at all. Twenty minutes is far past any real wait for friends; a
 * join, a ready toggle or any roster patch resets it, and pings do not (they never reach the
 * room), so an unattended tab does not keep a lobby alive on its own. `LOBBY_IDLE_MINUTES`
 * overrides; `0` disables.
 */
const LOBBY_IDLE_MS = ((): number => {
  const raw = Number(process.env.LOBBY_IDLE_MINUTES ?? 20);
  return Number.isFinite(raw) && raw >= 0 ? raw * 60_000 : 20 * 60_000;
})();
/** how often the idle-lobby sweep runs (a sweep is one pass over this machine's rooms) */
const LOBBY_REAP_EVERY_MS = 60_000;
const LOBBY_IDLE_MESSAGE = `This lobby was closed after ${Math.round(LOBBY_IDLE_MS / 60_000)} minutes without activity. Start or join a new one.`;

/**
 * WHICH NETWORK A SOCKET CAME FROM, as a salted hash. The caps above need to group sockets by
 * address, and the analytics rule (`server/analytics.ts`) is that nothing here holds a raw IP:
 * the salt is per process and never leaves it, so the key is useless outside this machine and
 * dies with it. `fly-client-ip` is set by the Fly edge; off Fly the caps default off.
 */
const NET_SALT = randomBytes(16).toString('hex');
const netKeyOf = (req: IncomingMessage): string =>
  createHash('sha256').update(NET_SALT).update(clientNetwork(req)).digest('hex').slice(0, 16);
/** the network that CREATED each room (for `MAX_HOSTED_PER_IP`) */
const roomNet = new WeakMap<RoomHandle, string>();
/** attached spectators per network (for `MAX_SPECTATORS_PER_IP`) */
const spectatorsByNet = new Map<string, number>();

/**
 * INBOUND MESSAGE RATE, per socket, per second.
 *
 * The future-tick cap bounds what one ROBOT can buffer; nothing bounded how fast a socket
 * could make this process parse. Every frame costs a `JSON.parse` on the event loop that
 * runs every room in the region, and the `spectate`/`rejoin`/`report` branches each do real
 * work, so a single socket spinning messages is a whole-region denial of service that no
 * per-room guard can see.
 *
 * 240/s is 4× what a legitimate client produces: `input` at 60 Hz plus a `ping` a second and
 * the occasional `update`. A client that exceeds it is dropped-message-throttled rather than
 * disconnected, because the honest way to exceed it a little is a burst after a stall, and
 * hanging up on a reconnecting player is a worse outcome than losing a frame of input they
 * will re-send 16 ms later. A socket past `MSG_RATE_KILL` in one second is not a client with
 * a hiccup and is closed outright (1008), which runs the normal detach + reconnect grace.
 *
 * The window is a plain 1-second bucket, not a sliding one: it is a guard rail, and a
 * sliding window costs per-message bookkeeping on the hottest path in the process.
 */
const MSG_RATE_LIMIT = 240;
const MSG_RATE_KILL = 2000;

/**
 * THE MACHINE-WIDE GET GATE (`'imports2'`, `VisualGetGate` in `server/importVisuals.ts`): one per
 * process, on the socket thread, so it bounds a source across every room on the machine.
 * `VISUAL_GETS_PER_MIN_TEST` exists for the window harness's "busy, then recovered" flow and can
 * only TIGHTEN it (clamped to 1..`VISUAL_GETS_PER_SOURCE_MIN`); production sets nothing.
 */
const visualGetGate = new VisualGetGate(
  (() => {
    const n = Math.floor(Number(process.env.VISUAL_GETS_PER_MIN_TEST));
    return Number.isFinite(n) && n >= 1 ? Math.min(n, VISUAL_GETS_PER_SOURCE_MIN) : VISUAL_GETS_PER_SOURCE_MIN;
  })(),
);

/**
 * GET /api/presence aggregates presence across ALL regions' machines (each machine
 * only knows its own sockets). This is the most-called endpoint on the site — every
 * open tab polls it every 8s for the online chip and every 20s for the admin-notice
 * banner — so it is throttled by a shared cache rather than run per request.
 *
 * THE ANSWER IS ALWAYS REAL. An earlier pass had an idle machine skip the query and
 * report zeros, on the theory that "no sockets here" meant "nobody anywhere". It
 * does not, and the failure was ugly: a visitor got a confident "0 online", and the
 * instant anything made that machine briefly non-idle the real count appeared and
 * then snapped back to the fake zero. A counter that flickers 0 -> 1 -> 0 reads as
 * broken, and greeting the first person through the door with "0 online" is a worse
 * outcome than any amount of compute. Never fabricate this number.
 *
 * The cost lever is the CACHE TTL instead, and the reason that is enough:
 *
 *   Someone with the page open IS a user, and keeping the database awake while a
 *   human is looking at the site is fine. What was never fine was staying awake
 *   when NOBODY was there — and that traffic came from the unconditional 5s
 *   heartbeat (now activity-gated) and from hidden background tabs (now paused in
 *   usePresence/NoticePoller). With those two gone, a site with nobody on it makes
 *   no queries at all and the compute suspends; a site with one person browsing
 *   costs about one query a minute, which is the correct thing to pay for.
 *
 * So: a long TTL when this machine is idle (one visitor's whole polling stream
 * collapses onto ~1 query/min), a short one when it is busy or when `?full=1` asks
 * for freshness — the ranked screen, where queue depth is a number people act on.
 */
const PRESENCE_TTL_BUSY_MS = 7_000;
/** Only when the world looks EMPTY and this machine is empty too. Halved from 45s
 *  once `globalPresence` became a single query — the cost of a refresh dropped, so
 *  the staleness budget could too. This is the worst-case delay before an idle
 *  machine notices the first player joining somewhere else. */
const PRESENCE_TTL_QUIET_MS = 20_000;
let presenceCache: { at: number; val: GlobalPresence } | null = null;
function machineIdle(): boolean {
  const qs = matchmaker.queueSizes();
  return onlineCount === 0 && authedUsers.size === 0 && qs['1v1'] === 0 && qs['2v2'] === 0;
}

/**
 * This machine's OWN live counts, as a FLOOR under the database's answer.
 *
 * The aggregate is assembled from rows every machine writes about itself, so between
 * a socket opening here and this machine's row landing in Postgres, the query
 * genuinely returns a total that does not include a player this process is holding a
 * socket to. Measured against production: a real client connected, and /api/presence
 * answered `online: 0` for ~8s afterwards — from the very machine serving that
 * socket. It knew, and said zero anyway.
 *
 * `max` per field, applied at RESPONSE time and never folded into the cache: the
 * cached value stays the pure database answer, so this can never outlive the socket
 * it describes. It cannot over-count either — a fresh row for this machine is already
 * in the sum, and the max is then a no-op.
 */
function withLocal(v: GlobalPresence): GlobalPresence {
  const qs = matchmaker.queueSizes();
  const byGame = matchmaker.queueSizesByGame();
  // same max-per-field rule, applied per game: this machine's own queue is already
  // in the aggregate once its beat lands, so the max is a no-op then and a floor
  // in the window before it
  const gameQueues: Record<string, { '1v1': number; '2v2': number }> = {};
  for (const g of new Set([...Object.keys(v.gameQueues ?? {}), ...Object.keys(byGame)])) {
    const a = v.gameQueues?.[g] ?? { '1v1': 0, '2v2': 0 };
    const b = byGame[g] ?? { '1v1': 0, '2v2': 0 };
    gameQueues[g] = { '1v1': Math.max(a['1v1'], b['1v1']), '2v2': Math.max(a['2v2'], b['2v2']) };
  }
  return {
    online: Math.max(v.online, onlineCount),
    signedIn: Math.max(v.signedIn, authedUsers.size),
    queues: {
      '1v1': Math.max(v.queues['1v1'], qs['1v1']),
      '2v2': Math.max(v.queues['2v2'], qs['2v2']),
    },
    gameQueues,
  };
}

/** How long the cached DB answer may be reused. The long TTL is for ONE case — a
 *  quiet machine on an apparently quiet site — because that is the only case where
 *  nobody is waiting on the number. If anyone is online ANYWHERE, the site is in use
 *  and the count is worth keeping honest. */
function presenceTtl(full: boolean): number {
  if (full || !machineIdle()) return PRESENCE_TTL_BUSY_MS;
  if (presenceCache && presenceCache.val.online > 0) return PRESENCE_TTL_BUSY_MS;
  return PRESENCE_TTL_QUIET_MS;
}

/**
 * This machine's operator snapshot: what every connected session is doing.
 *
 * Assembled entirely from state the server already holds to run matches — room
 * membership, queue membership, the socket registry. Nothing is asked of any client
 * to build it, and there is still no field for which SCREEN anybody is on: knowing
 * a player is "in Configure" moderates nothing, and collecting it would be tracking
 * for its own sake. `menu` means "connected, not in a room, not queued", the same
 * resolution a player's own friends already see.
 *
 * GUESTS ARE LISTED INDIVIDUALLY, by the server's per-socket connection id. That is
 * a deliberate change from counting them: an operator asking "is that session idle
 * or stuck in a lobby" cannot answer it from a total. The id is not an IP, not a
 * fingerprint, is written nowhere else, and dies with the socket — it distinguishes
 * two live sessions from each other and cannot connect either to a past one. The
 * privacy policy says exactly this; if this widens, that text moves with it.
 */
function operatorSnapshot(): {
  players: PresencePlayer[];
  guests: PresenceGuest[];
  anon: PresenceAnon;
} {
  const byUser = new Map<string, PresencePlayer>();
  const byGuest = new Map<string, PresenceGuest>();
  for (const [code, r] of rooms) {
    const s = r.presenceSnapshot();
    for (const p of s.players) byUser.set(p.userId, { userId: p.userId, act: p.act, room: code, game: r.gameId });
    for (const g of s.guests) byGuest.set(g.id, { id: g.id, act: g.act, room: code, game: r.gameId });
  }
  // queue membership layers ON TOP of where they are: the whole point of the
  // background queue is that you can be queued while doing something else, and an
  // operator debugging "my search never resolved" needs to see both at once.
  // `queueGame` is kept SEPARATE from `game` because they can differ — you can be
  // queued for Chain Reaction while sitting in a DECODE practice room, and an
  // operator who is shown only one of those is being told a half-truth.
  for (const q of matchmaker.queuedPlayers()) {
    const cur = byUser.get(q.userId);
    byUser.set(q.userId, {
      ...(cur ?? { userId: q.userId, act: 'menu' as const }),
      queue: q.mode,
      queuedS: q.waitedS,
      queueGame: q.game,
      game: cur?.game ?? q.game,
    });
  }
  // signed in and connected but in neither a room nor a queue
  for (const uid of authedUsers.keys()) {
    if (!byUser.has(uid)) byUser.set(uid, { userId: uid, act: 'menu' });
  }
  // stamp each account's SOCKET count so the operator tiles reconcile: sockets held
  // by accounts, plus guest rows, equals the online total exactly
  for (const [uid, p] of byUser) p.sessions = authedUsers.get(uid) ?? 1;
  // ...and the same for guests: a socket in the registry that is not authed and not
  // in any room is somebody sitting in the menus, which is a row, not a rounding
  // error. This is the only place idle guests are visible at all.
  for (const [sid, sock] of liveSockets) {
    if (sock.authed || byGuest.has(sid)) continue;
    byGuest.set(sid, { id: sid, act: 'menu' });
  }
  const guests = [...byGuest.values()];
  return {
    players: [...byUser.values()],
    guests,
    // the summary tiles are DERIVED from the rows, so a count can never disagree
    // with the list printed under it
    anon: {
      total: guests.length,
      inMatch: guests.filter((g) => g.act === 'match').length,
      inLobby: guests.filter((g) => g.act === 'lobby').length,
      idle: guests.filter((g) => g.act === 'menu').length,
    },
  };
}

/**
 * THE READ IN FLIGHT, shared. The cache above is written only when a query RETURNS, so every
 * request that arrived while it was expired used to start its own copy of the same query — at
 * this endpoint's poll rate that is several identical reads per expiry against a pool of five.
 * Concurrent callers now await the one already running.
 */
let presenceInFlight: Promise<GlobalPresence> | null = null;
async function aggregatePresence(full = false): Promise<GlobalPresence> {
  const now = Date.now();
  if (presenceCache && now - presenceCache.at < presenceTtl(full)) return withLocal(presenceCache.val);
  if (!presenceInFlight) {
    presenceInFlight = globalPresence()
      .then((val) => {
        presenceCache = { at: Date.now(), val };
        return val;
      })
      .finally(() => {
        presenceInFlight = null;
      });
  }
  return withLocal(await presenceInFlight);
}

/**
 * Cross-region live rooms, cached.
 *
 * `/api/live` is polled every 4s by everyone sitting on the Watch screen and used
 * to cost zero database. One shared 3s cache keeps that nearly true: N watchers
 * cost one query per 3s instead of one each, which matters on a compute that bills
 * for being awake.
 */
const LIVE_TTL_MS = 3_000;
let liveCache: { at: number; val: unknown[] } | null = null;
/** the live-rooms read in flight, shared by every caller (see `presenceInFlight`) */
let liveInFlight: Promise<unknown[]> | null = null;
async function aggregateLive(): Promise<unknown[]> {
  const now = Date.now();
  if (liveCache && now - liveCache.at < LIVE_TTL_MS) return liveCache.val;
  if (!liveInFlight) {
    liveInFlight = globalLiveRooms()
      .then((val) => {
        liveCache = { at: Date.now(), val };
        return val;
      })
      .finally(() => {
        liveInFlight = null;
      });
  }
  return liveInFlight;
}

/** every match running on THIS machine, unfiltered (see `Room.summary`) */
/**
 * SNAPSHOT SPACING ACROSS THIS MACHINE'S ROOMS, for `/api/perf`.
 *
 * Samples are recorded PER ROOM (`Room.snapGapStats`) and summed here rather than kept
 * per-process, because a machine hosting 24 rooms has 24 independent send clocks and a
 * process-wide counter would average a stuttering room into 23 healthy ones and report
 * nothing. `rooms` is the number that actually contributed, so a one-room reading is
 * recognisable as one.
 */
function snapSendGap(reset: boolean): { rooms: number; n: number; meanMs: number; maxMs: number } {
  let n = 0;
  let sumMs = 0;
  let maxMs = 0;
  let contributing = 0;
  for (const r of rooms.values()) {
    const g = r.snapGapStats(reset);
    if (g.n === 0) continue;
    contributing++;
    n += g.n;
    sumMs += g.sumMs;
    if (g.maxMs > maxMs) maxMs = g.maxMs;
  }
  return { rooms: contributing, n, meanMs: n ? Math.round((sumMs / n) * 100) / 100 : 0, maxMs };
}

/** rooms counted against `MAX_ROOMS`: every room except one whose match has finished and is
 *  only holding its players on the results screen (see `Room.holdsCapacity`) */
function roomsHoldingCapacity(): number {
  let n = 0;
  for (const r of rooms.values()) if (r.holdsCapacity()) n++;
  return n;
}

function localLive(): LiveRoom[] {
  return [...rooms.values()].map((r) => r.summary()).filter((s): s is LiveRoom => s !== null);
}

type ListingEntry = NonNullable<ReturnType<RoomHandle['listing']>>;

/** the Public rooms on THIS machine (`Room.listing`). They ride the presence beat beside the live
 *  matches, marked `listing: true`, so no migration and no second heartbeat is needed. */
function localListings(): ListingEntry[] {
  return [...rooms.values()].map((r) => r.listing()).filter((l): l is ListingEntry => l !== null);
}

/**
 * May a stranger see this room in "Watch Live"? Everything EXCEPT custom rooms.
 *
 * A custom room is somebody's private game: it is reached by a code they chose to
 * hand out, and listing it publicly would hand that code to everyone. Friends
 * still spectate it (their friends list carries the code — see `liveRoomsByUser`),
 * anyone given the code can still type it in, and admins still see it.
 *
 * Ranked matches and record runs are both public: a ranked match is a rated game
 * nobody chose the opponent for, and a record run is a leaderboard attempt whose
 * score is published the moment it ends. Neither is reached by a shared secret.
 * A record room reports `ranked: false`, so kind has to be checked first or the
 * two would be filtered by the same test and record runs would vanish.
 */
function isPublicLive(r: unknown): boolean {
  const room = r as Partial<LiveRoom>;
  if (room?.kind === 'record') return true;
  // a competition match is an event: its page links straight to it (0059)
  if (room?.competition) return true;
  return room?.ranked === true;
}

/** local rooms unioned with every other region's, newest information winning.
 *  Shared by `/api/live` and the admin view so the two can't disagree. */
function unionLive(local: LiveRoom[], global: unknown[]): unknown[] {
  const seen = new Set(local.map((r) => r.room));
  return [...local, ...global.filter((r) => !seen.has((r as { room: string }).room))];
}

/** this machine's Public rooms, then every other region's. The local card wins: it is newer than the
 *  heartbeat row it will have been copied into. */
function unionListings(local: unknown[], global: unknown[]): unknown[] {
  const seen = new Set(local.map((r) => (r as { room: string }).room));
  return [...local, ...global.filter((r) => !seen.has((r as { room: string }).room))];
}

/* COMPETITIONS (0059) read the same union to show which called matches are live. */
setCompetitionLive(async () => {
  const local = localLive();
  if (!dbEnabled) return local;
  return unionLive(local, await aggregateLive()) as LiveRoom[];
});

const httpServer = createServer((req, res) => {
  // an address `new URL` cannot read is refused here, once for every `new URL` below
  if (!URL.canParse(req.url ?? '/', 'http://x')) {
    res.writeHead(400).end();
    return;
  }
  // what woke / is keeping this satellite up (see wakeLog.ts). The platform's own health
  // check (a `/health` with no Origin) and the operator's `/api/perf` are not callers.
  if (AUTO_STOPS && req.url) {
    const operator = req.url.startsWith('/api/perf') || (req.url.startsWith('/health') && !req.headers.origin);
    if (!operator) {
      wakeTally.add(req.method ?? '?', req.url, req.headers.origin, req.headers.referer, req.headers['user-agent']);
    }
  }
  if (req.method === 'GET' && req.url?.startsWith('/health')) {
    // `?region=<code>` USED to fly-replay this probe to that region's machine (the old
    // per-region ping picker). It is answered HERE now, whatever it asks for: a replay BOOTS
    // the target region (auto_start), so every client still running that picker woke every
    // satellite on each visit. No current client sends it (`ping.ts` measures the home
    // region and estimates the rest); an old one now reads its own region's latency for
    // every row, which is a worse estimate and costs nothing.
    // CORS so the web client (different origin) can time this for the pre-connect
    // ping picker. Includes the region so a client can confirm which one answered.
    // `expose-headers` is REQUIRED for that: a cross-origin fetch can only read
    // CORS-safelisted response headers, so without it `res.headers.get('x-region')`
    // is null in the browser (curl sees the header fine — CORS is browser-side only).
    // That silently broke every home-region read: the matchmaker got homeRegion ''
    // and scored every region as the unknown-pair penalty.
    res.writeHead(200, {
      'content-type': 'text/plain',
      'access-control-allow-origin': '*',
      'access-control-expose-headers': 'x-region, x-build',
      'cache-control': 'no-store',
      ...(REGION ? { 'x-region': REGION } : {}),
      'x-build': BUILD_REF,
    });
    // THE BODY STAYS EXACTLY `ok`. The platform health check and `docs/deploy.md` both
    // read it, so the build stamp is a HEADER: adding a word here would be a protocol
    // change dressed as a diagnostic.
    res.end('ok');
    return;
  }
  // the cloud moderation job's own narrow door (server/watch.ts)
  if (req.url?.startsWith('/api/watch/')) {
    void handleWatch(req, res);
    return;
  }
  // ADMIN API — gated by ADMIN_USER_IDS (your account's UUID, via the signed-in
  // JWT); the ADMIN_SECRET query still works for curl. CORS'd for the web app.
  //   GET  /api/admin/status                          -> { isAdmin, userId }
  //   POST /api/admin/announce?seconds=300&msg=…       schedule a restart notice
  //   POST /api/admin/announce?cancel=1                clear a pending notice
  if (req.url?.startsWith('/api/admin/')) {
    const cors = {
      'access-control-allow-origin': '*',
      'access-control-allow-headers': 'authorization, content-type',
      'access-control-allow-methods': 'GET, POST, OPTIONS',
    };
    if (req.method === 'OPTIONS') {
      res.writeHead(204, cors);
      res.end();
      return;
    }
    const u = new URL(req.url, 'http://x');
    void (async () => {
      const auth = req.headers['authorization'];
      const token = typeof auth === 'string' && auth.startsWith('Bearer ') ? auth.slice(7) : undefined;
      const user = await verifyAuthToken(token);
      const isAdmin = !!user && ADMIN_IDS.has(user.userId);
      /**
       * WHO THE AUDIT LOG ATTRIBUTES THIS CALL TO.
       *
       * `'secret'` rather than a made-up person for the `ADMIN_SECRET` query path: that path
       * is a deploy script (`scripts/announce-deploy.sh`) and has no human behind it, and a
       * log that names one is worse than a log that says so. The five routes that accept the
       * secret are the only ones that can produce it.
       */
      const actor = user?.userId ?? 'secret';

      if (req.method === 'GET' && u.pathname === '/api/admin/status') {
        res.writeHead(200, { ...cors, 'content-type': 'application/json' });
        res.end(JSON.stringify({ isAdmin, userId: user?.userId ?? null }));
        return;
      }
      /**
       * GET /api/admin/presence — the operator view of who is on the service.
       *
       * WHAT THIS SHOWS AND DELIBERATELY DOES NOT:
       *  - SIGNED-IN accounts: handle, coarse activity (menu/lobby/match), the room
       *    they are in, and their ranked-queue bucket + wait. Every field is either
       *    already public (`/api/live` lists live rooms WITH player names) or
       *    already shown to that player's own friends. Nothing new is collected
       *    from anyone to build this.
       *  - ANONYMOUS sessions: COUNTS ONLY, bucketed by activity. No identifier, no
       *    row, no history. A guest cannot be warned, banned or contacted, so
       *    identifying one enables no moderation action — it would be surveillance
       *    with no remedy attached to it.
       *  - NOBODY: which menu or screen they are on, their inputs, or any timeline.
       *    The table underneath is a ~5s snapshot that overwrites itself, so this
       *    cannot answer "what was X doing an hour ago" even in principle.
       */
      if (req.method === 'GET' && u.pathname === '/api/admin/presence') {
        if (!isAdmin) {
          res.writeHead(403, cors);
          res.end('forbidden');
          return;
        }
        const machines = dbEnabled ? await adminPresence() : [];
        const local = operatorSnapshot();
        /**
         * ⚠️ NAME THE LOCAL SNAPSHOT'S PLAYERS. This is the whole of the "(no profile)" bug.
         *
         * `adminPresence()` resolves handles by joining `profiles` over the heartbeat rows,
         * so every machine's players come back named — except this one's, which is assembled
         * here from live socket state and carries ONLY ids (`PresencePlayer` has no name
         * field at all, deliberately: a name copied onto a 5-second heartbeat would go stale
         * the first time somebody is renamed). The client then REPLACES the database row for
         * this machine with `local`, because `local` is fresher — and in doing so threw away
         * the only names it had. On a single-region deploy that is EVERY signed-in session,
         * every time, reported as "signed in sessions often say no profile".
         *
         * So the same lookup runs here, over the same ids, and `known` distinguishes the two
         * situations the label conflated: an account with no `profiles` row yet (real, and
         * normal for seconds after a first sign-in — `ensureProfile` runs on the API routes a
         * client hits, not on the socket) versus a name we simply never looked up.
         */
        const names = dbEnabled
          ? await profileNames(local.players.map((p) => p.userId)).catch(() => new Map())
          : new Map();
        const namedLocal = local.players.map((p) => {
          const n = names.get(p.userId);
          return {
            ...p,
            handle: n?.handle ?? null,
            username: n?.username ?? null,
            role: n?.role ?? null,
            known: n?.known ?? false,
          };
        });
        // EVERY region and EVERY kind. The operator list used to be this machine's
        // rooms only, which on a multi-region deploy meant "Live matches" answered
        // with whatever happened to be hosted next to the admin — the same bug
        // `/api/live` had. Custom and record rooms are kept here (they are filtered
        // out of the PUBLIC list, not out of the room summary), so "spectate any
        // game" means any game.
        const liveRooms = (dbEnabled
          ? unionLive(localLive(), await aggregateLive().catch(() => []))
          : localLive()
        ).filter((r) => (r as { listing?: boolean }).listing !== true); // a lobby card is not a match
        res.writeHead(200, { ...cors, 'content-type': 'application/json' });
        res.end(
          JSON.stringify({
            region: REGION,
            machines,
            // this machine's own numbers too, so a single-region/dev deploy — and
            // the gap between a socket opening and the next beat — still reads true
            local: { machine: MACHINE, region: REGION, online: onlineCount, ...local, players: namedLocal },
            rooms: liveRooms,
            queues: matchmaker.queueSizes(),
          }),
        );
        return;
      }
      /**
       * GET /api/admin/matches — the most recently FINISHED games, service-wide.
       *
       * The past half of "show me every game": the live list covers what is running
       * now, and this covers what just ran. A finished match cannot be spectated, so
       * each row carries its `replayId` and the panel opens the replay instead.
       *
       * This is a records read, not a surveillance one: every row is a match result
       * that already appears in its own players' public match history. It is here
       * because that history is per-account and an operator does not know the
       * account yet — which is the whole reason for the page.
       */
      if (req.method === 'GET' && u.pathname === '/api/admin/matches') {
        if (!isAdmin) {
          res.writeHead(403, cors);
          res.end('forbidden');
          return;
        }
        if (!dbEnabled) {
          res.writeHead(200, { ...cors, 'content-type': 'application/json' });
          res.end(JSON.stringify({ matches: [] }));
          return;
        }
        const gq = u.searchParams.get('game');
        const rows = await recentMatches(
          Number(u.searchParams.get('limit')) || 40,
          isGameId(gq) ? gq : undefined,
        );
        res.writeHead(200, { ...cors, 'content-type': 'application/json' });
        res.end(JSON.stringify({ matches: rows }));
        return;
      }
      /**
       * GET /api/admin/audit — every admin action, newest first (migration 0041).
       *
       * `?action=&admin=&user=&q=&limit=&offset=`, all optional, the page hard-capped in the
       * data layer. `?actions=1` answers the filter menu's list of distinct keys instead.
       *
       * This is the tab that makes the rest of the console accountable, so it is READ-ONLY by
       * construction: there is no route that edits or deletes a row here, and adding one would
       * defeat the point of the table existing. Rows outlive their targets on purpose (no
       * foreign key either side, see 0041), so deleting an account does not erase what was
       * done to it.
       */
      if (req.method === 'GET' && u.pathname === '/api/admin/audit') {
        if (!isAdmin) {
          res.writeHead(403, cors);
          res.end('forbidden');
          return;
        }
        if (!dbEnabled) {
          res.writeHead(200, { ...cors, 'content-type': 'application/json' });
          res.end(JSON.stringify({ rows: [], more: false, actions: [] }));
          return;
        }
        if (u.searchParams.get('actions')) {
          res.writeHead(200, { ...cors, 'content-type': 'application/json' });
          res.end(JSON.stringify({ actions: await auditActions() }));
          return;
        }
        const page = await listAudit({
          action: u.searchParams.get('action') ?? undefined,
          adminId: u.searchParams.get('admin') ?? undefined,
          targetUser: u.searchParams.get('user') ?? undefined,
          query: u.searchParams.get('q') ?? undefined,
          limit: Number(u.searchParams.get('limit')) || 50,
          offset: Number(u.searchParams.get('offset')) || 0,
        });
        res.writeHead(200, { ...cors, 'content-type': 'application/json' });
        res.end(JSON.stringify(page));
        return;
      }
      /**
       * GET /api/admin/user?id=<userId> — EVERYTHING about one account, in one request.
       *
       * The console had a name in the live table, counts in the report queue, the ledger in
       * the standing editor and the membership in the user search, and no page that held all
       * four — so "what do I do about this person" meant opening four panels and keeping the
       * answer in your head. One read, `adminUserDetail`, nine bounded queries in parallel.
       *
       * An id with NO PROFILE ROW still answers, with `known: false`. That is not an error
       * case to hide: it is a real state (an account seconds after its first sign-in, before
       * anything has called `ensureProfile`) and it is the state the operator view used to
       * mislabel. See `profileNames`.
       *
       * POST /api/admin/user/note?id=&note=   pin a private moderator note
       * POST /api/admin/user/note?id=&delete=<noteId>   remove one
       */
      if (u.pathname === '/api/admin/user' || u.pathname === '/api/admin/user/note') {
        if (!isAdmin) {
          res.writeHead(403, cors);
          res.end('forbidden');
          return;
        }
        const target = u.searchParams.get('id');
        if (!target || !dbEnabled) {
          res.writeHead(dbEnabled ? 400 : 503, cors);
          res.end(dbEnabled ? 'bad request' : 'database disabled');
          return;
        }
        if (u.pathname === '/api/admin/user/note') {
          if (req.method !== 'POST') {
            res.writeHead(405, cors);
            res.end('method not allowed');
            return;
          }
          const del = u.searchParams.get('delete');
          if (del) {
            const gone = await deleteAdminNote(target, del);
            if (gone) {
              await writeAudit({ adminId: actor, action: 'user.note.delete', targetUser: target, targetId: del });
            }
            res.writeHead(200, { ...cors, 'content-type': 'application/json' });
            res.end(JSON.stringify({ ok: gone }));
            return;
          }
          const row = await addAdminNote(target, actor, u.searchParams.get('note') ?? '');
          if (!row) {
            res.writeHead(400, cors);
            res.end('empty note');
            return;
          }
          // the note's TEXT is not copied into the audit detail: it is already stored, once,
          // in the row this points at, and a second copy is a second thing to redact.
          await writeAudit({ adminId: actor, action: 'user.note.add', targetUser: target, targetId: row.id });
          res.writeHead(200, { ...cors, 'content-type': 'application/json' });
          res.end(JSON.stringify({ ok: true, note: row }));
          return;
        }
        const detail = await adminUserDetail(target);
        res.writeHead(200, { ...cors, 'content-type': 'application/json' });
        res.end(JSON.stringify({ user: detail }));
        return;
      }
      /**
       * MODERATION — the report queue, one player's reports, and their matches.
       *
       *   GET  /api/admin/reports                  the queue (one row per reported player)
       *   GET  /api/admin/reports?user=<id>        that player's reports + recent matches
       *   POST /api/admin/reports?user=<id>&status=reviewed|dismissed
       *        [&reporterMessage=…][&playerMessage=…]
       *
       * The per-user GET returns the MATCHES alongside the reports deliberately. A report
       * for cheating or throwing cannot be judged from its text — the moderator has to
       * watch the match — and a queue that makes them go and find the replay somewhere else
       * is a queue that stops being worked. One request, everything needed to make a call.
       */
      if (u.pathname === '/api/admin/reports') {
        if (!isAdmin) {
          res.writeHead(403, cors);
          res.end('forbidden');
          return;
        }
        if (!dbEnabled) {
          res.writeHead(200, { ...cors, 'content-type': 'application/json' });
          res.end(JSON.stringify({ users: [], reports: [], matches: [] }));
          return;
        }
        // `target` — NOT `user`, which is the verified ADMIN in this scope. Shadowing it
        // silently made the moderator id resolve to the reported player's.
        const target = u.searchParams.get('user');
        if (req.method === 'POST') {
          const status = u.searchParams.get('status');
          if (!target || (status !== 'reviewed' && status !== 'dismissed')) {
            res.writeHead(400, cors);
            res.end('bad request');
            return;
          }
          const closed = await setReportsStatus(target, status, user?.userId ?? 'admin');
          const n = closed.length;
          // UPHELD is the only event in the standing system a human has actually verified,
          // so it is the only one big enough to move a player two tiers — and unlike the raw
          // reports it replaces, it restricts. DISMISSED deliberately does nothing: the raw
          // nudges those reports already applied heal off on their own, and reversing them
          // would need a per-report ledger to undo exactly, which is a lot of machinery for
          // a few points that expire anyway.
          // AWAITED (0057): the penalty notice tells the player what was actually stored, so it
          // needs the verdict. `chargeStanding` never throws; a null is "nothing charged".
          const verdict =
            status === 'reviewed' && n > 0 ? await chargeStanding(target, 'reportUpheld', {}) : null;
          // THE PEOPLE IT CONCERNS ARE TOLD (0057): each reporter learns the outcome of their
          // own report, and on an upheld verdict the player learns what it cost and why.
          const reporterMessage = cleanMessage(u.searchParams.get('reporterMessage'));
          const playerMessage = status === 'reviewed' ? cleanMessage(u.searchParams.get('playerMessage')) : null;
          const notified = await noticeReportTriage({
            target, status, closed, verdict, reporterMessage, playerMessage,
          });
          await writeAudit({
            adminId: actor,
            action: status === 'reviewed' ? 'report.uphold' : 'report.dismiss',
            targetUser: target,
            detail: { reports: n, notified },
            note: [reporterMessage && `to reporters: ${reporterMessage}`, playerMessage && `to player: ${playerMessage}`]
              .filter(Boolean)
              .join(' | ') || undefined,
          });
          res.writeHead(200, { ...cors, 'content-type': 'application/json' });
          res.end(JSON.stringify({ ok: true, updated: n, notified }));
          return;
        }
        if (target) {
          const [reports, matches, standings, events] = await Promise.all([
            listReportsFor(target),
            userRecentMatches(target),
            standingsFor([target]),
            listStandingEvents(target, 20),
          ]);
          res.writeHead(200, { ...cors, 'content-type': 'application/json' });
          res.end(JSON.stringify({ reports, matches, standing: standings[target] ?? null, standingEvents: events }));
          return;
        }
        // The QUEUE carries each player's standing alongside the report counts. It is the
        // corroborating half of a report: a name with twelve reports and a full standing is
        // a very different case from one the SERVER has independently watched leave three
        // matches, and a moderator should not have to open a row to tell them apart.
        const users = await listReportedUsers();
        const standings = await standingsFor(users.map((u) => u.userId));
        res.writeHead(200, { ...cors, 'content-type': 'application/json' });
        res.end(JSON.stringify({
          users: users.map((u) => ({ ...u, standing: standings[u.userId]?.score ?? null })),
        }));
        return;
      }
      /**
       * GET/POST /api/admin/score-reports — the MISSCORE queue.
       *
       * A separate queue from the player one because it is a different question. A player
       * report asks "is this person behaving"; a misscore claim asks "did the server get the
       * arithmetic wrong", which is answered by opening the replay, not by watching someone
       * drive. Each row carries the claim, the match it points at, and the reporter's own
       * history — how many they have filed and how many were rejected — because that history
       * is what separates an honest confusion from a habit before anyone reaches for a smite.
       *
       * POST ?id=&verdict=upheld|rejected&smite=N[&message=…]. The smite is standing points taken off the
       * REPORTER for a claim found malicious, and it goes through the ordinary standing ledger
       * (`falseReport`) rather than a private one, so the player sees it where they see every
       * other penalty and the tier/cooldown machinery treats it like any other offence.
       */
      if (u.pathname === '/api/admin/score-reports') {
        if (!isAdmin) {
          res.writeHead(403, cors);
          res.end('forbidden');
          return;
        }
        if (!dbEnabled) {
          res.writeHead(200, { ...cors, 'content-type': 'application/json' });
          res.end(JSON.stringify({ reports: [] }));
          return;
        }
        if (req.method === 'POST') {
          const id = u.searchParams.get('id');
          const verdict = u.searchParams.get('verdict');
          const smite = Math.max(0, Math.min(STANDING_MAX, Number(u.searchParams.get('smite') ?? 0) || 0));
          if (!id || (verdict !== 'upheld' && verdict !== 'rejected')) {
            res.writeHead(400, cors);
            res.end('bad request');
            return;
          }
          const done = await resolveScoreReport(id, verdict, user?.userId ?? 'admin', smite);
          // A SMITE ONLY EVER FOLLOWS A REJECTION. Upholding a claim means the reporter was
          // right; charging them for being right is the failure mode this whole feature is
          // supposed to guard against, so the server refuses it rather than trusting the UI
          // to never offer it.
          const charged =
            done && verdict === 'rejected' && smite > 0
              ? await chargeStanding(done.reporterId, 'falseReport', { roomCode: done.roomCode, points: smite })
              : null;
          // THE FILER IS TOLD (0057): upheld with the corrected numbers when the match has been
          // corrected, rejected with what the smite cost. `message` is the moderator's own words.
          const message = cleanMessage(u.searchParams.get('message'));
          const notified = done
            ? await noticeMisscore({
                reporterId: done.reporterId,
                matchId: done.matchId,
                game: done.game,
                verdict,
                cost: costOf(charged),
                message,
              })
            : 0;
          if (done) {
            // the TARGET of this row is the REPORTER, not the match: a misscore claim is
            // resolved against a person only when it is smitten, and "what has been done to
            // this account" has to surface that alongside their standing ledger.
            await writeAudit({
              adminId: actor,
              action: `misscore.${verdict}`,
              targetUser: smite > 0 ? done.reporterId : null,
              targetId: id,
              detail: { verdict, smite, roomCode: done.roomCode, notified },
              note: message ?? undefined,
            });
          }
          res.writeHead(200, { ...cors, 'content-type': 'application/json' });
          res.end(JSON.stringify({ ok: Boolean(done), notified }));
          return;
        }
        const reports = await listScoreReports({ status: u.searchParams.get('status') ?? undefined });
        res.writeHead(200, { ...cors, 'content-type': 'application/json' });
        res.end(JSON.stringify({ reports }));
        return;
      }
      /**
       * GET/POST /api/admin/match — READ or CORRECT one finished match's score.
       *
       *   GET  ?id=<matchId>                       who played, what it says, what has been done
       *   POST ?id=<matchId>&red=N&blue=N&note=…[&refund=1]   correct it
       *
       * This is the half the misscore queue was missing. Upholding a claim recorded that the
       * sim got a result wrong and then left the wrong number on the match, in both players'
       * history, in front of the person who filed the claim. A moderator watches the replay,
       * which re-simulates the match and shows what it should have scored, and sets it.
       *
       * THE RATING IS NOT RE-DERIVED — see `correctMatchScore`. Glicko-2 is sequential, so
       * re-rating one match in the middle means re-rating every match since for everyone in
       * it. The result is corrected, `won` follows it, the ratings stand, and the console
       * says so rather than leaving a moderator to assume either way.
       */
      if (u.pathname === '/api/admin/match') {
        if (!isAdmin) {
          res.writeHead(403, cors);
          res.end('forbidden');
          return;
        }
        const id = u.searchParams.get('id');
        if (!id || !dbEnabled) {
          res.writeHead(dbEnabled ? 400 : 503, cors);
          res.end(dbEnabled ? 'bad request' : 'database disabled');
          return;
        }
        /* A COMPETITION MATCH IS ITS REFEREES' TO CORRECT (0060). Its result lives on the
           competition's own row, with facts and rulings this tool cannot edit, so a correction here
           would change the history and tell the drivers while the competition (and every ranking
           point) stayed as it was. The read says which competition match it is; a write is refused
           with that sentence, and nobody is told anything. */
        const comp = await competitionOfArchived(id);
        if (req.method === 'POST' && comp) {
          res.writeHead(409, { ...cors, 'content-type': 'application/json' });
          res.end(JSON.stringify({ error: comp.refusal, competition: comp }));
          return;
        }
        if (req.method === 'POST') {
          const red = Number(u.searchParams.get('red'));
          const blue = Number(u.searchParams.get('blue'));
          // A SCORE IS A NON-NEGATIVE INTEGER and nothing else. `Number('')` is 0 and
          // `Number('x')` is NaN, and either one written into a published result silently is
          // worse than a 400 — this endpoint exists precisely because the number was wrong.
          if (!Number.isFinite(red) || !Number.isFinite(blue) || red < 0 || blue < 0) {
            res.writeHead(400, cors);
            res.end('bad score');
            return;
          }
          // the note is SHOWN TO THE PLAYERS now (0057), so it goes through the same cleaning as
          // every other moderator message
          const note = cleanMessage(u.searchParams.get('note'));
          const done = await correctMatchScore(id, { red, blue }, user?.userId ?? 'admin', note ?? undefined);
          let refunds: { userId: string; points: number }[] = [];
          let notified = 0;
          if (done) {
            console.log(
              `[admin] match ${id} score corrected by ${user?.userId ?? 'admin'}: ` +
                `${done.redBefore}-${done.blueBefore} -> ${done.redAfter}-${done.blueAfter}`,
            );
            const after = { red: done.redAfter, blue: done.blueAfter };
            const match = await matchScoreDetail(id);
            /* RATING GIVEN BACK, when the moderator asked for it (VALORANT's ranked rollback,
               lichess's refund). `ratingRefund` judges each player against the result the
               rating was computed from, gives back only a LOSS, and only to a player whose
               result got better; `refundMatchRatings` applies each once and only on a live
               ladder. Nobody's rating goes down here. */
            if (match && u.searchParams.get('refund') === '1' && match.liveBoard) {
              const want = match.participants.map((p) => ({
                userId: p.userId,
                points: ratingRefund(p, match.original, after),
              }));
              refunds = await refundMatchRatings(id, want, user?.userId ?? 'admin').catch((e) => {
                console.error('[admin] rating refund failed:', e);
                return [];
              });
            }
            // EVERY PLAYER IN THE MATCH IS TOLD (0057): the old and new totals, whether their
            // result changed, and any rating given back.
            if (match) {
              notified = await noticeCorrection({
                match,
                before: { red: done.redBefore, blue: done.blueBefore },
                after,
                refunds,
                message: note,
              });
            }
            await writeAudit({
              adminId: actor,
              action: 'match.rescore',
              targetId: id,
              detail: {
                before: `${done.redBefore}-${done.blueBefore}`,
                after: `${done.redAfter}-${done.blueAfter}`,
                refunds: refunds.map((r) => `${r.userId}:+${r.points}`),
                notified,
              },
              note: note ?? undefined,
            });
          }
          res.writeHead(done ? 200 : 404, { ...cors, 'content-type': 'application/json' });
          res.end(JSON.stringify(done ? { ok: true, ...done, refunds, notified } : { error: 'no such match' }));
          return;
        }
        const match = await matchScoreDetail(id);
        res.writeHead(match ? 200 : 404, { ...cors, 'content-type': 'application/json' });
        res.end(JSON.stringify(match ? { match, ...(comp ? { competition: comp } : {}) } : { error: 'no such match' }));
        return;
      }
      /**
       * GET/POST /api/admin/standing — read or EDIT one account's standing.
       *
       *   GET  ?user=<id>
       *   POST ?user=<id>&score=N&pardon=all|<id,id>&lock=clear|<minutes>&note=…
       *
       * Standing is charged entirely by a server watching sockets (server/standing.ts), and
       * some of those readings are wrong: a router died mid-match, a room crashed and billed
       * everyone in it, a brigade moved someone two tiers before anybody read the reports.
       * Until this endpoint the honest answer to "that penalty was not mine" was a shrug.
       *
       * A PARDON VOIDS RATHER THAN DELETES (migration 0036): the offence stops counting toward
       * escalation and stops costing points, and stays on the record with who forgave it. Both
       * halves matter — a pardon that left the ladder intact is a pardon in name only, and one
       * that erased the row leaves the next moderator unable to see this is the fourth.
       */
      if (u.pathname === '/api/admin/standing') {
        if (!isAdmin) {
          res.writeHead(403, cors);
          res.end('forbidden');
          return;
        }
        const target = u.searchParams.get('user');
        if (!target || !dbEnabled) {
          res.writeHead(dbEnabled ? 400 : 503, cors);
          res.end(dbEnabled ? 'bad request' : 'database disabled');
          return;
        }
        if (req.method === 'POST') {
          const rawScore = u.searchParams.get('score');
          const score = rawScore === null || rawScore === '' ? undefined : Number(rawScore);
          if (score !== undefined && (!Number.isFinite(score) || score < 0 || score > STANDING_MAX)) {
            res.writeHead(400, cors);
            res.end('bad score');
            return;
          }
          const pardon = u.searchParams.get('pardon');
          const rawLock = u.searchParams.get('lock');
          // THREE-VALUED on purpose: absent leaves a cooldown somebody is legitimately serving
          // alone, `clear` lifts it, a number sets one. Folding absent into "clear" would make
          // every unrelated edit — a note, a single pardon — quietly unlock the queue.
          const lock =
            rawLock === null || rawLock === ''
              ? undefined
              : rawLock === 'clear'
                ? (false as const)
                : Math.max(0, Math.round(Number(rawLock) || 0));
          const note = cleanMessage(u.searchParams.get('note'));
          const out = await adminEditStanding(target, user?.userId ?? 'admin', {
            score,
            pardonAll: pardon === 'all',
            pardonIds: pardon && pardon !== 'all' ? pardon.split(',').filter(Boolean) : undefined,
            lock,
            note: note ?? undefined,
          });
          // the ledger row already carries the note; the notice is what makes the player SEE it
          // the next time they are in the menus, rather than when they next open their career
          const notified = await noticeStandingEdit({
            target,
            scoreBefore: out.scoreBefore,
            scoreAfter: out.scoreAfter,
            pardoned: out.pardoned,
            lock,
            note,
          });
          console.log(
            `[standing] ${target} edited by ${user?.userId ?? 'admin'}: ` +
              `${out.scoreBefore} -> ${out.scoreAfter}` +
              `${out.pardoned ? `, ${out.pardoned} offence(s) voided` : ''}` +
              `${lock === false ? ', lock cleared' : ''}`,
          );
          await writeAudit({
            adminId: actor,
            action: 'standing.edit',
            targetUser: target,
            detail: {
              scoreBefore: out.scoreBefore,
              scoreAfter: out.scoreAfter,
              pardoned: out.pardoned,
              lock: lock === false ? 'cleared' : lock,
              notified,
            },
            note: note ?? undefined,
          });
          res.writeHead(200, { ...cors, 'content-type': 'application/json' });
          res.end(JSON.stringify({ ok: true, ...out, notified }));
          return;
        }
        const [standings, events, profile] = await Promise.all([
          standingsFor([target]),
          listStandingEvents(target, 50),
          getProfile(target),
        ]);
        res.writeHead(200, { ...cors, 'content-type': 'application/json' });
        res.end(JSON.stringify({
          userId: target,
          handle: profile?.handle ?? null,
          username: profile?.username ?? null,
          standing: standings[target] ?? null,
          events,
        }));
        return;
      }
      /**
       * GET/POST /api/admin/maintenance — the lockdown window.
       *
       * POST body (query params): active=1|0, startsAt/endsAt (ms epoch, blank for
       * "now"/"open-ended"), msg. Setting a FUTURE start is the normal path: it
       * announces the window to everyone without locking anyone out yet, which is
       * the difference between scheduled maintenance and an outage.
       */
      /**
       * POST /api/admin/rating-recalc?game=biobuzz[&apply=1] — re-rate the game's current act
       * under today's rules (`server/ratingRecalc.ts`).
       *
       * Without `apply` it is a DRY RUN: one read-only snapshot, nothing written, every board
       * row old → new and whether the log replays exactly as it was rated. With `apply=1` it
       * does the same under a lock on the rating tables and writes, refusing (409) unless that
       * replay was exact. ADMIN_SECRET is accepted so the run can be driven from a shell.
       */
      if (req.method === 'POST' && u.pathname === '/api/admin/rating-recalc') {
        const secretOk =
          !!process.env.ADMIN_SECRET && u.searchParams.get('secret') === process.env.ADMIN_SECRET;
        if (!isAdmin && !secretOk) {
          res.writeHead(403, cors);
          res.end('forbidden');
          return;
        }
        if (!dbEnabled) {
          res.writeHead(503, cors);
          res.end('database disabled');
          return;
        }
        const game = coerceGameId(u.searchParams.get('game'));
        const apply = u.searchParams.get('apply') === '1';
        try {
          const r = await recalcAct({ game, apply, adminId: actor });
          if (r.applied) {
            await writeAudit({
              adminId: actor,
              action: 'rating.recalc',
              detail: { game: r.game, act: r.act, rules: r.rules, changed: r.changed, notices: r.notices },
            });
          }
          const refused = apply && !r.applied;
          res.writeHead(refused ? 409 : 200, { ...cors, 'content-type': 'application/json' });
          res.end(JSON.stringify(r));
        } catch (e) {
          console.error('[recalc] failed:', e);
          res.writeHead(500, { ...cors, 'content-type': 'application/json' });
          res.end(JSON.stringify({ ok: false, error: String((e as Error)?.message ?? e) }));
        }
        return;
      }
      /**
       * POST /api/admin/name-sweep[?apply=1] — the names ALREADY STORED, against today's word list
       * (`server/db/nameSweep.ts`). The filter runs when a name is written, so a word added to the
       * list never reached a name from before it. Without `apply` it writes nothing and lists what
       * it would change: read that list, add a `-word` exception for a false hit, then apply.
       */
      if (req.method === 'POST' && u.pathname === '/api/admin/name-sweep') {
        const secretOk =
          !!process.env.ADMIN_SECRET && u.searchParams.get('secret') === process.env.ADMIN_SECRET;
        if (!isAdmin && !secretOk) {
          res.writeHead(403, cors);
          res.end('forbidden');
          return;
        }
        if (!dbEnabled) {
          res.writeHead(503, cors);
          res.end('database disabled');
          return;
        }
        try {
          const r = await sweepNames({ apply: u.searchParams.get('apply') === '1', adminId: actor });
          res.writeHead(200, { ...cors, 'content-type': 'application/json' });
          res.end(JSON.stringify(r));
        } catch (e) {
          console.error('[name-sweep] failed:', e);
          res.writeHead(500, { ...cors, 'content-type': 'application/json' });
          res.end(JSON.stringify({ ok: false, error: String((e as Error)?.message ?? e) }));
        }
        return;
      }
      if (u.pathname === '/api/admin/maintenance') {
        // ADMIN_SECRET is accepted here, like the restart notice, the season roll and the
        // announcement routes. A deploy is scripted end to end (scripts/announce-deploy.sh),
        // and the one lever that could not be driven from a script was the one that takes
        // players OUT of harm's way before it starts — so the window had to be opened by
        // hand in a browser while everything around it was automated. Same secret, same
        // exposure as the four routes that already take it, and strictly less dangerous
        // than the one that restarts the server.
        const secretOk =
          !!process.env.ADMIN_SECRET && u.searchParams.get('secret') === process.env.ADMIN_SECRET;
        if (!isAdmin && !secretOk) {
          res.writeHead(403, cors);
          res.end('forbidden');
          return;
        }
        if (!dbEnabled) {
          res.writeHead(200, { ...cors, 'content-type': 'application/json' });
          res.end(JSON.stringify({ ok: false, error: 'no database — maintenance needs one to be shared across regions' }));
          return;
        }
        if (req.method === 'POST') {
          const num = (k: string): number | null => {
            const v = u.searchParams.get(k);
            if (!v) return null;
            const n = Number(v);
            return Number.isFinite(n) && n > 0 ? n : null;
          };
          /* SCOPE, REDIRECT AND BYPASS (0051). Each is optional and ABSENT MEANS THE OLD
             BEHAVIOUR — an older console, or the release doc's curl, posts none of them and
             still means "no new matches, nobody bypasses". A bad value is refused rather than
             dropped: a lockdown that silently lost its bypass list locks the testers out. */
          const scopeRaw = u.searchParams.get('scope');
          const redirectRaw = (u.searchParams.get('redirect') ?? '').trim();
          const bypassRaw = (u.searchParams.get('bypass') ?? '').split(',').map((g) => g.trim()).filter(Boolean);
          const bad = (error: string): void => {
            res.writeHead(400, { ...cors, 'content-type': 'application/json' });
            res.end(JSON.stringify({ ok: false, error }));
          };
          if (scopeRaw && scopeRaw !== 'matches' && scopeRaw !== 'site') return bad('scope must be matches or site');
          if (redirectRaw && !/^https:\/\/[^\s]+$/i.test(redirectRaw)) return bad('redirect must be an https:// URL');
          const unknown = bypassRaw.filter((g) => !isAccessGroup(g));
          if (unknown.length) return bad(`unknown group(s): ${unknown.join(', ')} (use ${ACCESS_GROUPS.join(', ')})`);
          const next = await setMaintenance({
            active: u.searchParams.get('active') === '1',
            startsAt: num('startsAt'),
            endsAt: num('endsAt'),
            message: (u.searchParams.get('msg') ?? '').slice(0, 200),
            scope: scopeRaw === 'site' ? 'site' : 'matches',
            redirectUrl: redirectRaw ? redirectRaw.slice(0, 300) : null,
            redirectLabel: (u.searchParams.get('redirectLabel') ?? '').trim().slice(0, 40) || null,
            bypass: bypassRaw.filter(isAccessGroup),
          });
          await refreshLockdown(true); // this machine stops/starts enforcing NOW
          pushSiteStatus(); // and tells its sockets; the other machines follow on their timer
          await writeAudit({
            adminId: actor,
            action: next.active ? 'maintenance.schedule' : 'maintenance.lift',
            detail: {
              startsAt: next.startsAt,
              endsAt: next.endsAt,
              scope: next.scope,
              bypass: next.bypass,
              redirect: next.redirectUrl,
            },
            note: next.message || undefined,
          });
          res.writeHead(200, { ...cors, 'content-type': 'application/json' });
          res.end(JSON.stringify({ ok: true, maintenance: next, biting: maintenanceBiting(next) }));
          return;
        }
        const cur = await getMaintenance();
        res.writeHead(200, { ...cors, 'content-type': 'application/json' });
        res.end(JSON.stringify({ ok: true, maintenance: cur, biting: maintenanceBiting(cur) }));
        return;
      }
      if (req.method === 'POST' && u.pathname === '/api/admin/announce') {
        const secretOk =
          !!process.env.ADMIN_SECRET && u.searchParams.get('secret') === process.env.ADMIN_SECRET;
        if (!isAdmin && !secretOk) {
          res.writeHead(403, cors);
          res.end('forbidden');
          return;
        }
        /* A DATABASE ROW NOW (0052), so every machine shows it — see `pushSiteStatus`. This
           machine pushes at once; the rest within `SITE_PUSH_MS`. `notified` counts this
           machine's sockets only, which is all it ever counted. */
        if (u.searchParams.get('cancel')) {
          await cancelRestart();
          const n = broadcastAll({ t: 'serverNotice', kind: 'info', message: '' }); // empty => clear on client
          pushSiteStatus();
          await writeAudit({ adminId: actor, action: 'notice.cancel', detail: { notified: n } });
          res.writeHead(200, { ...cors, 'content-type': 'application/json' });
          res.end(JSON.stringify({ ok: true, cancelled: true, notified: n }));
          return;
        }
        const seconds = Math.min(24 * 3600, Math.max(0, Number(u.searchParams.get('seconds') ?? 300) || 0));
        const message = (u.searchParams.get('msg') || 'Server restarting for an update').slice(0, 200);
        const row = await announceRestart(message, seconds, actor);
        const until = row.endsAt ?? Date.now();
        const notified = broadcastAll({ t: 'serverNotice', kind: 'restart', message, until });
        pushSiteStatus();
        console.log(`[admin] restart notice in ${seconds}s -> ${notified} clients here, every region by DB: "${message}"`);
        await writeAudit({
          adminId: actor,
          action: 'notice.restart',
          detail: { seconds, notified },
          note: message,
        });
        res.writeHead(200, { ...cors, 'content-type': 'application/json' });
        res.end(JSON.stringify({ ok: true, notified, until }));
        return;
      }
      /**
       * ACCESS GROUPS (0051) — beta testers, developers, contributors.
       *
       *   GET  /api/admin/access[?group=beta]                         the members
       *   POST /api/admin/access?action=grant&group=beta&tag=<tag>    add one (tag = display
       *                                                               name, @username or id)
       *   POST /api/admin/access?action=revoke&group=beta&userId=<id> remove one
       *   POST /api/admin/access?action=bulk&group=beta  (body: tags, one per line or comma)
       *
       * The tag is resolved to an ACCOUNT ID here and the id is what is stored, so a rename
       * keeps the membership. ADMIN_SECRET works, so testers can be added from a shell.
       */
      if (u.pathname === '/api/admin/access') {
        const secretOk =
          !!process.env.ADMIN_SECRET && u.searchParams.get('secret') === process.env.ADMIN_SECRET;
        if (!isAdmin && !secretOk) {
          res.writeHead(403, cors);
          res.end('forbidden');
          return;
        }
        const out = (code: number, body: unknown): void => {
          res.writeHead(code, { ...cors, 'content-type': 'application/json' });
          res.end(JSON.stringify(body));
        };
        if (!dbEnabled) return out(200, { ok: false, error: 'no database: access groups need one' });
        const groupRaw = u.searchParams.get('group');
        if (groupRaw && !isAccessGroup(groupRaw)) {
          return out(400, { ok: false, error: `unknown group (use ${ACCESS_GROUPS.join(', ')})` });
        }
        const group = (groupRaw ?? undefined) as AccessGroup | undefined;
        if (req.method === 'GET') return out(200, { ok: true, members: await listAccessMembers(group) });
        if (req.method !== 'POST') return out(405, { ok: false, error: 'method not allowed' });
        const action = u.searchParams.get('action');
        if (!group) return out(400, { ok: false, error: 'group is required' });
        const note = (u.searchParams.get('note') ?? '').slice(0, 200);
        const grantOne = async (tag: string) => {
          const r = await resolvePlayerTag(tag);
          if (!r.ok) return { tag, ok: false as const, error: r.error };
          const added = await grantAccess(r.userId, group, actor, note);
          forgetAccess(r.userId);
          if (added) {
            await writeAudit({ adminId: actor, action: 'access.grant', targetUser: r.userId, detail: { group, tag }, note: note || undefined });
          }
          return { tag, ok: true as const, userId: r.userId, handle: r.handle, username: r.username, added };
        };
        if (action === 'grant') {
          const tag = u.searchParams.get('tag') ?? '';
          const r = await grantOne(tag);
          return out(r.ok ? 200 : 404, r.ok ? { ...r } : { ok: false, error: r.error });
        }
        if (action === 'bulk') {
          let body = '';
          try {
            body = await readAdminBody(req);
          } catch {
            return out(413, { ok: false, error: 'list too long (16 KB)' });
          }
          const tags = [...new Set(body.split(/[\n,]+/).map((t) => t.trim()).filter(Boolean))].slice(0, 200);
          if (!tags.length) return out(400, { ok: false, error: 'no tags' });
          const results = [];
          for (const t of tags) results.push(await grantOne(t));
          return out(200, { ok: true, results });
        }
        if (action === 'revoke') {
          const userId = u.searchParams.get('userId') ?? '';
          const removed = await revokeAccess(userId, group);
          forgetAccess(userId);
          if (removed) await writeAudit({ adminId: actor, action: 'access.revoke', targetUser: userId, detail: { group } });
          return out(200, { ok: true, removed });
        }
        return out(400, { ok: false, error: 'action must be grant, revoke or bulk' });
      }
      /**
       * SITE BANNERS (0052) — the lines in the strip where the restart countdown shows.
       *
       *   GET  /api/admin/banners                        the open set and recent history
       *   POST /api/admin/banners?action=create&kind=known-bug&msg=…[&startsAt&endsAt&game&channel]
       *   POST /api/admin/banners?action=update&id=N&…   same fields; bumps the revision
       *   POST /api/admin/banners?action=end&id=N | action=delete&id=N
       *
       * `restart` is not created here: `/api/admin/announce` owns the countdown.
       */
      if (u.pathname === '/api/admin/banners') {
        const secretOk =
          !!process.env.ADMIN_SECRET && u.searchParams.get('secret') === process.env.ADMIN_SECRET;
        if (!isAdmin && !secretOk) {
          res.writeHead(403, cors);
          res.end('forbidden');
          return;
        }
        const out = (code: number, body: unknown): void => {
          res.writeHead(code, { ...cors, 'content-type': 'application/json' });
          res.end(JSON.stringify(body));
        };
        if (req.method === 'GET') {
          await refreshBanners(true);
          return out(200, { ok: true, banners: await adminBannerList() });
        }
        if (req.method !== 'POST') return out(405, { ok: false, error: 'method not allowed' });
        const action = u.searchParams.get('action');
        const id = Number(u.searchParams.get('id'));
        const input = (): BannerInput | string => {
          const kind = u.searchParams.get('kind') ?? 'info';
          if (!isBannerKind(kind) || kind === 'restart') return 'kind must be info, known-bug or warning';
          const message = (u.searchParams.get('msg') ?? '').trim();
          if (!message) return 'message is required';
          if (message.length > 280) return 'message is over 280 characters';
          const t = (k: string): number | null => {
            const n = Number(u.searchParams.get(k));
            return Number.isFinite(n) && n > 0 ? n : null;
          };
          const game = u.searchParams.get('game') || null;
          if (game && !isGameId(game)) return `unknown game ${game}`;
          const channel = u.searchParams.get('channel') || null;
          if (channel && channel !== 'stable' && channel !== 'alpha') return 'channel must be stable or alpha';
          const startsAt = t('startsAt');
          const endsAt = t('endsAt');
          if (startsAt && endsAt && endsAt <= startsAt) return 'end must be after start';
          return { kind, message, startsAt, endsAt, game, channel };
        };
        if (action === 'create' || action === 'update') {
          const b = input();
          if (typeof b === 'string') return out(400, { ok: false, error: b });
          const row = action === 'create' ? await addBanner(b, actor) : await editBanner(id, b);
          if (!row) return out(404, { ok: false, error: 'no such banner' });
          pushSiteStatus();
          await writeAudit({
            adminId: actor,
            action: action === 'create' ? 'banner.create' : 'banner.update',
            targetId: String(row.id),
            detail: { kind: row.kind, revision: row.revision, game: row.game, channel: row.channel, startsAt: row.startsAt, endsAt: row.endsAt },
            note: row.message,
          });
          return out(200, { ok: true, banner: row });
        }
        if (action === 'end' || action === 'delete') {
          const done = action === 'end' ? await endBannerNow(id) : await removeBanner(id);
          if (done) {
            pushSiteStatus();
            await writeAudit({ adminId: actor, action: action === 'end' ? 'banner.end' : 'banner.delete', targetId: String(id) });
          }
          return out(200, { ok: true, done });
        }
        return out(400, { ok: false, error: 'action must be create, update, end or delete' });
      }
      // SEASONS: archive the live boards and open a fresh season, or purge the
      // replays of an archived season (frees storage; boards stay, watchability
      // drops). Both are admin-gated (JWT admin id OR the ADMIN_SECRET query).
      if (
        req.method === 'POST' &&
        (u.pathname === '/api/admin/season/start' || u.pathname === '/api/admin/season/purge-replays')
      ) {
        const secretOk =
          !!process.env.ADMIN_SECRET && u.searchParams.get('secret') === process.env.ADMIN_SECRET;
        if (!isAdmin && !secretOk) {
          res.writeHead(403, cors);
          res.end('forbidden');
          return;
        }
        if (!dbEnabled) {
          res.writeHead(503, { ...cors, 'content-type': 'application/json' });
          res.end(JSON.stringify({ ok: false, error: 'DB disabled' }));
          return;
        }
        // which game's period to advance — every game runs its own Act → Season progression, and
        // the roll pays permanent badges and cannot be undone, so the game is REQUIRED: an absent or
        // unknown one (a typo, a console tab loaded before a deploy) used to read as DECODE and roll
        // DECODE's boards instead. Case-sensitive on purpose: `BIOBUZZ` is refused, not guessed.
        const gameParam = u.searchParams.get('game');
        if (!isGameId(gameParam)) {
          res.writeHead(400, { ...cors, 'content-type': 'application/json' });
          res.end(JSON.stringify({ ok: false, error: 'game required: decode, chain or biobuzz' }));
          return;
        }
        const adminGame = gameParam;
        if (u.pathname === '/api/admin/season/start') {
          const name = u.searchParams.get('name') ?? undefined;
          // `act=new` opens a fresh ACT (act++, season resets to 1); otherwise a
          // new season in the current act.
          const bumpAct = u.searchParams.get('act') === 'new';
          const { season, act, seasonNo, rewards, rewardsError } = await startNewSeason(BALANCE_VERSION, name, bumpAct, adminGame);
          const label = periodLabel({ name, act, seasonNo });
          console.log(
            `[admin] started new ${bumpAct ? 'act' : 'season'}: bv=${season} (${label})`,
          );
          await writeAudit({
            adminId: actor,
            action: bumpAct ? 'season.newAct' : 'season.start',
            detail: { game: adminGame, season, act, seasonNo, label, rewards, rewardsError },
          });
          // auto-publish a cinematic announcement (editable/retire-able from the
          // admin console). `announce=0` opts out for a silent roll.
          if (u.searchParams.get('announce') !== '0') {
            await createAnnouncement({
              kind: bumpAct ? 'act' : 'season',
              title: label,
              tagline: bumpAct ? 'A NEW ACT BEGINS' : 'A NEW SEASON BEGINS',
              // the announcement goes to every game's players, so it says whose boards rolled.
              // Ratings are keyed by ACT: only an act roll starts them over, a season roll keeps them.
              body: bumpAct
                ? `Fresh ${seasonFor(adminGame).name} leaderboards and ranked ratings are live.`
                : `Fresh ${seasonFor(adminGame).name} record boards are live. Ranked ratings carry over.`,
            }).catch((e) => console.error('[admin] announcement failed:', e));
          }
          res.writeHead(200, { ...cors, 'content-type': 'application/json' });
          // `rewards` / `rewardsError`: what the award job paid straight after the roll (or why it
          // did not), so the console never says "started" about a roll that paid nobody
          res.end(JSON.stringify({ ok: true, season, act, seasonNo, rewards, rewardsError }));
          return;
        }
        // purge-replays: default to every season BEFORE the live one when unspecified
        const seasonArg = u.searchParams.get('season');
        const current = await currentSeasonNumber(BALANCE_VERSION, adminGame);
        let freed = 0;
        if (seasonArg !== null) {
          const s = Number(seasonArg);
          if (s >= current) {
            res.writeHead(400, { ...cors, 'content-type': 'application/json' });
            res.end(JSON.stringify({ ok: false, error: 'refusing to purge the live season' }));
            return;
          }
          freed = await purgeSeasonReplays(s, adminGame);
        } else {
          for (let s = 1; s < current; s++) freed += await purgeSeasonReplays(s, adminGame);
        }
        console.log(`[admin] purged ${freed} archived-season replays`);
        await writeAudit({
          adminId: actor,
          action: 'season.purgeReplays',
          detail: { game: adminGame, season: seasonArg ?? `every season before ${current}`, freed },
        });
        res.writeHead(200, { ...cors, 'content-type': 'application/json' });
        res.end(JSON.stringify({ ok: true, freed }));
        return;
      }

      // MODERATION — inspect/delete leaderboard records + rename inappropriate
      // display names. Same admin gate as above (JWT admin id OR ADMIN_SECRET);
      // every action is re-authorized here on the server, never trusting the UI.
      if (
        u.pathname === '/api/admin/records' ||
        u.pathname === '/api/admin/record/delete' ||
        u.pathname === '/api/admin/user/records/clear' ||
        u.pathname === '/api/admin/users' ||
        u.pathname === '/api/admin/user/rename' ||
        u.pathname === '/api/admin/user/username' ||
        u.pathname === '/api/admin/user/suspend' ||
        u.pathname === '/api/admin/user/delete' ||
        u.pathname === '/api/admin/supporter/grant' ||
        u.pathname === '/api/admin/supporter/revoke' ||
        u.pathname === '/api/admin/supporter/history' ||
        u.pathname === '/api/admin/supporter/refund'
      ) {
        const secretOk =
          !!process.env.ADMIN_SECRET && u.searchParams.get('secret') === process.env.ADMIN_SECRET;
        if (!isAdmin && !secretOk) {
          res.writeHead(403, cors);
          res.end('forbidden');
          return;
        }
        if (!dbEnabled) {
          res.writeHead(503, { ...cors, 'content-type': 'application/json' });
          res.end(JSON.stringify({ ok: false, error: 'DB disabled' }));
          return;
        }
        const jsonOut = (code: number, body: unknown): void => {
          res.writeHead(code, { ...cors, 'content-type': 'application/json' });
          res.end(JSON.stringify(body));
        };

        // GET /api/admin/records?mode=&drivetrain=&limit= — moderation board view
        if (req.method === 'GET' && u.pathname === '/api/admin/records') {
          const mode = u.searchParams.get('mode') === 'duo' ? 'duo' : 'solo';
          const drivetrain = u.searchParams.get('drivetrain') ?? 'overall';
          const limit = Math.min(500, Math.max(1, Number(u.searchParams.get('limit') ?? 100)));
          const adminRecGame = coerceGameId(u.searchParams.get('game'));
          const season = await currentSeasonNumber(BALANCE_VERSION, adminRecGame);
          const rows = await adminListRecords({ mode, drivetrain, balanceVersion: season, limit, game: adminRecGame });
          jsonOut(200, { season, mode, drivetrain, rows, game: adminRecGame });
          return;
        }
        // POST /api/admin/record/delete?id= — remove one run (+ its replay)
        if (req.method === 'POST' && u.pathname === '/api/admin/record/delete') {
          const id = u.searchParams.get('id') ?? '';
          if (!id) {
            jsonOut(400, { ok: false, error: 'missing id' });
            return;
          }
          const deleted = await deleteRecordById(id);
          console.log(`[admin] delete record ${id} -> ${deleted}`);
          if (deleted) {
            await writeAudit({
              adminId: actor,
              action: 'record.delete',
              targetUser: u.searchParams.get('userId') || null,
              targetId: id,
              note: u.searchParams.get('note') ?? undefined,
            });
          }
          jsonOut(deleted ? 200 : 404, { ok: deleted });
          return;
        }
        // POST /api/admin/user/records/clear?userId= — nuke a cheater's runs
        if (req.method === 'POST' && u.pathname === '/api/admin/user/records/clear') {
          const uid = u.searchParams.get('userId') ?? '';
          if (!uid) {
            jsonOut(400, { ok: false, error: 'missing userId' });
            return;
          }
          const removed = await deleteUserRecords(uid);
          console.log(`[admin] cleared ${removed} records for user ${uid}`);
          await writeAudit({
            adminId: actor,
            action: 'record.clearAll',
            targetUser: uid,
            detail: { removed },
            note: u.searchParams.get('note') ?? undefined,
          });
          jsonOut(200, { ok: true, removed });
          return;
        }
        // GET /api/admin/users?q= — find profiles to rename/moderate
        if (req.method === 'GET' && u.pathname === '/api/admin/users') {
          const query = (u.searchParams.get('q') ?? '').trim();
          // PAGED AND CAPPED. It was a bare `searchProfiles(query)` behind a box with no
          // way to ask for the rest, so a common name silently showed its first 25 matches
          // as though they were all of them — which for a moderation search is not a
          // cosmetic limit, it is the wrong answer to "is this account here".
          const limit = Math.min(50, Math.max(1, Number(u.searchParams.get('limit')) || 25));
          const offset = Math.max(0, Math.min(5000, Number(u.searchParams.get('offset')) || 0));
          // one row past the page, so "is there more" needs no second count(*)
          const found = query ? await searchProfiles(query, limit + 1, offset) : [];
          jsonOut(200, { users: found.slice(0, limit), more: found.length > limit });
          return;
        }
        // POST /api/admin/user/rename?userId=&handle= — force a clean display name
        if (req.method === 'POST' && u.pathname === '/api/admin/user/rename') {
          const uid = u.searchParams.get('userId') ?? '';
          const handle = cleanName(u.searchParams.get('handle') ?? '');
          if (!uid) {
            jsonOut(400, { ok: false, error: 'missing userId' });
            return;
          }
          if (handle.length < 2 || handle.length > 24) {
            jsonOut(400, { ok: false, error: 'name must be 2–24 characters' });
            return;
          }
          const profile = await getProfile(uid);
          if (!profile) {
            jsonOut(404, { ok: false, error: 'no such user' });
            return;
          }
          await setHandle(uid, handle);
          console.log(`[admin] renamed ${uid}: "${profile.handle}" -> "${handle}"`);
          // BOTH names in the detail. A forced rename is the one moderation action whose
          // evidence it destroys: after it runs, nothing anywhere still says what the name
          // was that made somebody reach for the button.
          await writeAudit({
            adminId: actor,
            action: 'user.rename',
            targetUser: uid,
            detail: { from: profile.handle, to: handle },
            note: u.searchParams.get('note') ?? undefined,
          });
          jsonOut(200, { ok: true, userId: uid, handle });
          return;
        }

        /**
         * POST /api/admin/user/username?userId=&note= — TAKE AN ABUSIVE @USERNAME AWAY.
         *
         * The rename above forces a clean DISPLAY name, which is the one its owner can change
         * back as soon as nobody is looking. The @username is the permanent, unique, public
         * one — it goes on every leaderboard row and every profile URL — and nothing in this
         * console could touch it, so a name-policy report about a username had no remedy at
         * all short of a psql session.
         *
         * CLEARED, NOT SET: `clearUsername` says why. The account goes back through
         * `UsernameGate`, which already validates format, uniqueness and content.
         */
        if (req.method === 'POST' && u.pathname === '/api/admin/user/username') {
          const uid = u.searchParams.get('userId') ?? '';
          if (!uid) {
            jsonOut(400, { ok: false, error: 'missing userId' });
            return;
          }
          if (!(await getProfile(uid))) {
            jsonOut(404, { ok: false, error: 'no such user' });
            return;
          }
          const was = await clearUsername(uid);
          // THE OLD NAME IS THE EVIDENCE. Like `user.rename`, this action destroys the only
          // record of what made somebody reach for the button, so the audit row carries it.
          if (was) {
            await writeAudit({
              adminId: actor,
              action: 'user.username.clear',
              targetUser: uid,
              detail: { from: was },
              note: u.searchParams.get('note') ?? undefined,
            });
          }
          jsonOut(200, { ok: true, userId: uid, cleared: was });
          return;
        }

        /**
         * POST /api/admin/user/suspend?userId=&days=&reason=   suspend
         * POST /api/admin/user/suspend?userId=&lift=1&reason=  lift it
         *
         * THE LEVER THE CONSOLE DID NOT HAVE. Everything else here stops short of stopping
         * somebody: a rename takes a word off them, clearing their records takes the scores
         * off the boards, and a standing charge locks RANKED and nothing else. None of those
         * keeps an account out of the custom rooms other players are in.
         *
         * A DEADLINE IN DAYS, not a flag — see migration 0043. `days` is capped at 3650,
         * which is how a permanent ban is expressed: a decision with a date on it rather
         * than a boolean nobody remembers to clear.
         *
         * THE REASON IS SHOWN TO THE PLAYER at the door, so it is not the place for a private
         * note — `admin_notes` is, and the console says so beside the box.
         */
        if (req.method === 'POST' && u.pathname === '/api/admin/user/suspend') {
          const uid = u.searchParams.get('userId') ?? '';
          const lift = u.searchParams.get('lift') === '1';
          const days = Math.floor(Number(u.searchParams.get('days') ?? 0));
          if (!uid) {
            jsonOut(400, { ok: false, error: 'missing userId' });
            return;
          }
          if (!lift && (!Number.isFinite(days) || days < 1 || days > 3650)) {
            jsonOut(400, { ok: false, error: 'days must be 1–3650' });
            return;
          }
          const reason = (u.searchParams.get('reason') ?? '').slice(0, 300);
          const before = await getSuspension(uid);
          const next = await setSuspension(uid, lift ? null : Date.now() + days * 86_400_000, reason);
          if (next === null) {
            jsonOut(404, { ok: false, error: 'no such user' });
            return;
          }
          await writeAudit({
            adminId: actor,
            action: lift ? 'account.unsuspend' : 'account.suspend',
            targetUser: uid,
            detail: lift ? { wasUntil: before.until } : { days, until: next.until },
            note: reason || undefined,
          });
          jsonOut(200, { ok: true, userId: uid, suspension: next });
          return;
        }

        /**
         * POST /api/admin/user/delete?userId=&note= — REMOVE AN ACCOUNT AND EVERYTHING IT OWNS.
         *
         * For a spam or bot signup, where a suspension leaves the abusive name, the records
         * and the reports sitting on the service with nobody behind them. The same
         * `deleteAccount` the player's own Delete-my-account button calls, so the cascade is
         * the one `npm run dbtest` already exercises rather than a second spelling of it.
         *
         * ⚠️ THE AUDIT ROW OUTLIVES THE ACCOUNT, which is exactly what `admin_audit` has no
         * foreign keys for (0041). It is written BEFORE the delete, because afterwards there
         * is no `profiles` row for the log's own join to resolve a name from — and because a
         * delete that half-succeeded must still leave a record that it was attempted.
         */
        if (req.method === 'POST' && u.pathname === '/api/admin/user/delete') {
          const uid = u.searchParams.get('userId') ?? '';
          if (!uid) {
            jsonOut(400, { ok: false, error: 'missing userId' });
            return;
          }
          const profile = await getProfile(uid);
          if (!profile) {
            jsonOut(404, { ok: false, error: 'no such user' });
            return;
          }
          // AN ADMIN IS NOT DELETABLE FROM HERE. The staff role is a projection of
          // ADMIN_USER_IDS and `syncStaffRoles` re-creates the row at the next boot, so the
          // delete would be undone silently while the records it cascaded away stayed gone.
          if (ADMIN_IDS.has(uid)) {
            jsonOut(409, { ok: false, error: 'that account is staff — remove it from ADMIN_USER_IDS first' });
            return;
          }
          await writeAudit({
            adminId: actor,
            action: 'account.delete',
            targetUser: uid,
            detail: { handle: profile.handle, username: profile.username },
            note: u.searchParams.get('note') ?? undefined,
          });
          const gone = await deleteAccount(uid);
          console.log(`[admin] deleted account ${uid} ("${profile.handle}") -> ${gone}`);
          jsonOut(200, { ok: gone });
          return;
        }

        // SUPPORTER MEMBERSHIPS. Ko-fi grants arrive by webhook, but two cases
        // will always need a human: comping someone (a contributor, a botched
        // payment, a currency Ko-fi settled oddly) and taking a membership back
        // after a chargeback. Without these the only remedies were a psql session
        // or nothing, which is not a remedy.
        //
        // Every change is written to `supporter_grants` with the acting admin's
        // id, so a membership can always be traced to who gave it and why.

        // POST /api/admin/supporter/grant?userId=&months=&note= — comp a membership
        if (req.method === 'POST' && u.pathname === '/api/admin/supporter/grant') {
          const uid = u.searchParams.get('userId') ?? '';
          const months = Math.floor(Number(u.searchParams.get('months') ?? 1));
          if (!uid) {
            jsonOut(400, { ok: false, error: 'missing userId' });
            return;
          }
          if (!Number.isFinite(months) || months < 1 || months > 60) {
            jsonOut(400, { ok: false, error: 'months must be 1–60' });
            return;
          }
          if (!(await getProfile(uid))) {
            jsonOut(404, { ok: false, error: 'no such user' });
            return;
          }
          const note = (u.searchParams.get('note') ?? '').slice(0, 200);
          const until = await grantSupporter(
            uid,
            months,
            'admin',
            `by ${user?.userId ?? 'secret'}${note ? `: ${note}` : ''}`,
          );
          console.log(`[admin] supporter +${months}mo for ${uid} -> ${until}`);
          await writeAudit({
            adminId: actor,
            action: 'supporter.grant',
            targetUser: uid,
            detail: { months, until },
            note: note || undefined,
          });
          jsonOut(200, { ok: true, userId: uid, until });
          return;
        }

        // POST /api/admin/supporter/revoke?userId=&note= — chargeback / mistake
        if (req.method === 'POST' && u.pathname === '/api/admin/supporter/revoke') {
          const uid = u.searchParams.get('userId') ?? '';
          if (!uid) {
            jsonOut(400, { ok: false, error: 'missing userId' });
            return;
          }
          const note = (u.searchParams.get('note') ?? '').slice(0, 200);
          const revoked = await revokeSupporter(
            uid,
            `by ${user?.userId ?? 'secret'}${note ? `: ${note}` : ''}`,
          );
          console.log(`[admin] supporter revoked for ${uid} -> ${revoked}`);
          await writeAudit({
            adminId: actor,
            action: 'supporter.revoke',
            targetUser: uid,
            detail: { revoked },
            note: note || undefined,
          });
          jsonOut(200, { ok: true, userId: uid, revoked });
          return;
        }

        // POST /api/admin/supporter/refund?txn= — flag a payment as charged back.
        // Separate from revoke on purpose: the entitlement may cover other
        // payments too, so ending it is a second, deliberate decision.
        if (req.method === 'POST' && u.pathname === '/api/admin/supporter/refund') {
          const txn = (u.searchParams.get('txn') ?? '').trim();
          if (!txn) {
            jsonOut(400, { ok: false, error: 'missing txn' });
            return;
          }
          const flagged = await refundKofiPayment(txn);
          console.log(`[admin] payment ${txn} flagged refunded -> ${flagged}`);
          if (flagged) {
            await writeAudit({ adminId: actor, action: 'supporter.refund', targetId: txn });
          }
          jsonOut(flagged ? 200 : 404, { ok: flagged });
          return;
        }

        // GET /api/admin/supporter/history?userId= — why does this account have one?
        if (req.method === 'GET' && u.pathname === '/api/admin/supporter/history') {
          const uid = u.searchParams.get('userId') ?? '';
          if (!uid) {
            jsonOut(400, { ok: false, error: 'missing userId' });
            return;
          }
          jsonOut(200, { grants: await listSupporterGrants(uid) });
          return;
        }
        jsonOut(404, { ok: false, error: 'unknown admin route' });
        return;
      }

      // ANNOUNCEMENTS — publish patch notes / new-season / new-act reveals, or
      // retire an existing one. Same admin gate (JWT admin id OR ADMIN_SECRET);
      // reads go through the PUBLIC GET /api/announcements (active feed).
      if (u.pathname === '/api/admin/announcement' || u.pathname === '/api/admin/announcement/delete') {
        const secretOk =
          !!process.env.ADMIN_SECRET && u.searchParams.get('secret') === process.env.ADMIN_SECRET;
        if (!isAdmin && !secretOk) {
          res.writeHead(403, cors);
          res.end('forbidden');
          return;
        }
        if (!dbEnabled) {
          res.writeHead(503, { ...cors, 'content-type': 'application/json' });
          res.end(JSON.stringify({ ok: false, error: 'DB disabled' }));
          return;
        }
        const jsonOut = (code: number, body: unknown): void => {
          res.writeHead(code, { ...cors, 'content-type': 'application/json' });
          res.end(JSON.stringify(body));
        };
        if (req.method === 'POST' && u.pathname === '/api/admin/announcement/delete') {
          const id = u.searchParams.get('id') ?? '';
          if (!id) {
            jsonOut(400, { ok: false, error: 'missing id' });
            return;
          }
          const deleted = await deleteAnnouncement(id);
          console.log(`[admin] retire announcement ${id} -> ${deleted}`);
          if (deleted) {
            await writeAudit({ adminId: actor, action: 'announcement.retire', targetId: id });
          }
          jsonOut(deleted ? 200 : 404, { ok: deleted });
          return;
        }
        // POST /api/admin/announcement — publish. Body: {kind,title,body,tagline}
        if (req.method === 'POST' && u.pathname === '/api/admin/announcement') {
          let payload: { kind?: string; title?: string; body?: string; tagline?: string };
          try {
            payload = JSON.parse(await readAdminBody(req));
          } catch {
            jsonOut(400, { ok: false, error: 'bad request' });
            return;
          }
          const title = (payload.title ?? '').trim();
          if (title.length < 2 || title.length > 80) {
            jsonOut(400, { ok: false, error: 'title must be 2–80 characters' });
            return;
          }
          const body = (payload.body ?? '').slice(0, 8000); // long-form Markdown patch notes
          const tagline = (payload.tagline ?? '').trim().slice(0, 80) || null;
          const row = await createAnnouncement({ kind: payload.kind ?? 'patch', title, body, tagline });
          console.log(`[admin] published ${row.kind} announcement "${row.title}"`);
          await writeAudit({
            adminId: actor,
            action: 'announcement.publish',
            targetId: row.id,
            detail: { kind: row.kind, title: row.title },
          });
          // a live-info banner nudges connected players to look — the feed itself
          // shows on their NEXT load (localStorage "seen" gate), but this makes it
          // feel immediate for anyone already online.
          jsonOut(200, { ok: true, announcement: row });
          return;
        }
        jsonOut(404, { ok: false, error: 'unknown admin route' });
        return;
      }
      res.writeHead(404, cors);
      res.end();
    })().catch((e) => {
      console.error('[admin] handler error:', e);
      if (!res.headersSent) res.writeHead(500, cors);
      res.end();
    });
    return;
  }
  /**
   * LOOK UP ONE ROOM BY CODE — `GET /api/room?code=XXXXXX`.
   *
   * Answers "is this match live, and WHICH REGION is hosting it". Spectating needs
   * both: a custom room's code is a bare 6 characters with no region prefix, so a
   * spectate socket opened without a region lands on whichever machine anycast is
   * nearest and finds no such room. Ranked codes ARE region-coded and route
   * themselves, but they come through here identically so there is one path.
   *
   * NOT a directory: it answers about a code you already hold, and holding the code
   * is what lets you join the room in the first place — so this discloses nothing
   * that typing the code into the join box did not already. Custom rooms are absent
   * from the public `/api/live` list precisely so they can only be reached this way.
   */
  // ⚠️ `/api/room?code=` EXACTLY: a bare `startsWith('/api/room')` also answered `/api/rooms` (Browse
  // rooms, below) with "no such live match"
  if (req.method === 'GET' && /^\/api\/room(\?|$)/.test(req.url ?? '')) {
    const code = (new URL(req.url ?? '', 'http://x').searchParams.get('code') ?? '').toLowerCase();
    const send = (room: LiveRoom | null): void => {
      res.writeHead(room ? 200 : 404, {
        'content-type': 'application/json',
        'cache-control': 'no-store',
        'access-control-allow-origin': '*',
      });
      res.end(JSON.stringify(room ? { room } : { error: 'no such live match' }));
    };
    const find = (list: unknown[]): LiveRoom | null =>
      (list as LiveRoom[]).find((r) => r.room.toLowerCase() === code) ?? null;
    if (!code) {
      send(null);
      return;
    }
    const local = find(localLive());
    if (local || !dbEnabled) {
      send(local);
      return;
    }
    aggregateLive().then(
      (all) => send(find(all)),
      (e) => {
        console.error('[live] room lookup failed:', e);
        send(null);
      },
    );
    return;
  }
  // BROWSE ROOMS: the Public rooms across every region. Rides the same heartbeat and 3 s cache as
  // `/api/live`, so a poll costs nothing extra. Only rooms whose host is signed in and who chose
  // Public are on it (`Room.listing`); nothing here is a secret, a Private room's code never is.
  if (req.method === 'GET' && req.url?.startsWith('/api/rooms')) {
    const send = (list: unknown[]): void => {
      res.writeHead(200, {
        'content-type': 'application/json',
        'cache-control': 'no-store',
        'access-control-allow-origin': '*',
      });
      res.end(JSON.stringify({ region: REGION, rooms: browseRooms(list) }));
    };
    const local = localListings();
    if (!dbEnabled) {
      send(local);
      return;
    }
    aggregateLive().then(
      (all) => send(unionListings(local, all)),
      (e) => {
        console.error('[rooms] listing failed:', e);
        send(local);
      },
    );
    return;
  }
  // live presence (served here, not in api.ts, because the counts live on this
  // process: the socket registry + the in-memory matchmaker queues)
  // "Watch Live": every currently-running RANKED match ACROSS EVERY REGION. Each
  // entry's `room` code is spectated via the WS `spectate` message.
  if (req.method === 'GET' && req.url?.startsWith('/api/live')) {
    const local = localLive();
    const send = (list: unknown[]): void => {
      res.writeHead(200, {
        'content-type': 'application/json',
        'cache-control': 'no-store',
        'access-control-allow-origin': '*',
      });
      res.end(JSON.stringify({ region: REGION, rooms: list.filter(isPublicLive) }));
    };
    // EVERY region, not just this one. Anycast lands each caller on their nearest
    // machine, and a machine only knows its OWN rooms — so this answered with
    // whatever happened to be running in the caller's region and silently omitted
    // the rest of the service. Matches are hosted wherever the matchmaker judged
    // fairest, which is frequently not where a given spectator is, so "no live
    // matches right now" was routinely just wrong. Rooms ride the presence
    // heartbeat (0021); this machine's own list is unioned in on top so a room
    // started since the last beat is never missing from its own region's answer.
    if (dbEnabled) {
      aggregateLive().then(
        (all) => send(unionLive(local, all)),
        (e) => {
          console.error('[live] aggregate failed, using local:', e);
          send(local);
        },
      );
    } else {
      send(local);
    }
    return;
  }
  /**
   * GET /api/lobbies?group=<id> — OPEN lobbies for a Discord Activity.
   *
   * The Discord lobby browser lists the rooms of ONE activity so more than four
   * players can split into several games cleanly. Scoped strictly by `group` (the
   * activity instance id, set by each room's creator): a request without a group,
   * or for a group with no rooms, gets an empty list — this never exposes the
   * global custom-room set (those are private-by-code, deliberately absent from
   * every public list). LOCAL rooms only: Discord's `/gs` mapping targets a single
   * region, so an activity's rooms all live on one machine.
   */
  if (req.method === 'GET' && req.url?.startsWith('/api/lobbies')) {
    const u = new URL(req.url, 'http://x');
    // Region PIN (see the Discord client's DISCORD_REGION): all of an activity's
    // rooms live on one machine, so the listing must be READ from that same machine
    // or an anycast-nearest read returns a different region's (empty) set. On Fly we
    // fly-replay this GET to the requested region; locally (REGION='') we answer here.
    /* ⚠️ VALIDATE THE REGION BEFORE IT REACHES A HEADER. `want` is untrusted and goes into a
       `fly-replay` header value; Node rejects a CRLF there by THROWING `ERR_INVALID_CHAR` inside
       the request handler, and the process-level `uncaughtException` hook only logs it — so the
       socket is left with no response until it times out. `?region=%0Ax` in a loop is then a
       free way to pile up hung sockets. A Fly region is three lowercase letters; anything else
       is simply not a region and is answered locally. (`/health` above takes the same untrusted
       value the same way and wants the same guard — flagged, not fixed here, because it is not
       this change's to make.) */
    const want = u.searchParams.get('region');
    if (REGION && !SINGLE_REGION && want && /^[a-z]{3}$/.test(want) && want !== REGION && !req.headers['fly-replay-src']) {
      res.writeHead(200, {
        'fly-replay': `region=${want}`,
        'access-control-allow-origin': '*',
        'cache-control': 'no-store',
      });
      res.end();
      return;
    }
    const group = (u.searchParams.get('group') ?? '').replace(/[^A-Za-z0-9._:-]/g, '').slice(0, 64);
    // every room in the group, joinable or not — the browser needs to SAY a match is running,
    // not silently omit the room and let the client call it non-existent (see `lobbySummary`)
    const lobbies = group ? [...rooms.values()].filter((r) => r.group === group).map((r) => r.lobbySummary()) : [];
    res.writeHead(200, {
      'content-type': 'application/json',
      'cache-control': 'no-store',
      'access-control-allow-origin': '*',
    });
    res.end(JSON.stringify({ region: REGION, lobbies }));
    return;
  }
  // machine-sizing evidence for THIS machine (see the perf probe above). Public and
  // read-only: counts and timings, no player or account data. `?reset=1` zeroes the
  // lag histogram so a sample can be scoped to one match instead of since boot.
  if (req.method === 'GET' && req.url?.startsWith('/api/perf')) {
    const live = localLive();
    // read once, up front: `snapSendGap` DRAINS each room's accumulator when asked to, and it
    // runs while the body is being built, i.e. before the `?reset=1` branch below
    //
    // ⚠️ THE RESET IS AN OPERATOR ACTION, so on Fly it needs the ADMIN_SECRET the other operator
    // routes take. The endpoint is public (read-only numbers, no player data), and a public
    // reset let anyone wipe the lag histogram and the snapshot-gap window an operator was in the
    // middle of reading. Off Fly (`REGION` unset: dev, the load harness, a LAN box) it stays
    // open. An unauthorised `?reset=1` is simply a read.
    const perfQs = new URL(req.url, 'http://x').searchParams;
    const gapReset =
      !!perfQs.get('reset') &&
      (!REGION || (!!process.env.ADMIN_SECRET && perfQs.get('secret') === process.env.ADMIN_SECRET));
    const ms = (n: number): number => Math.round((n / 1e6) * 100) / 100; // ns → ms
    const heap = v8.getHeapStatistics();
    const mb = (n: number): number => Math.round(n / 1048576);
    const body = {
      region: REGION,
      machine: MACHINE,
      uptimeS: Math.round(process.uptime()),
      cores: Math.round(coresInUse() * 1000) / 1000,
      loopBusy: loopBusy(),
      rooms: live.length,
      // the admission cap and whether it is currently biting. An operator debugging
      // "players say the region is full" needs both numbers in one place.
      maxRooms: MAX_ROOMS,
      // what the cap counts: the registry minus finished matches still showing results
      capRooms: roomsHoldingCapacity(),
      admitting: MAX_ROOMS === 0 || roomsHoldingCapacity() < MAX_ROOMS,
      players: onlineCount,
      rssMb: Math.round(process.memoryUsage().rss / 1048576),
      // HEAP, not just RSS. RSS alone cannot distinguish "V8 is holding freed pages it
      // hasn't returned to the OS" (harmless) from "the live set is near the heap cap"
      // (pathological: every allocation triggers a full GC, and those pauses ARE the
      // stutter players report). `usedMb` against `limitMb` is the ratio that tells them
      // apart — a long-lived machine sitting at a high fraction of the limit while idle
      // is the one to restart or profile.
      heapMb: {
        used: mb(heap.used_heap_size),
        total: mb(heap.total_heap_size),
        limit: mb(heap.heap_size_limit),
      },
      // the decisive numbers: a p99 approaching the 16.67ms step budget means the
      // loop is already late, and a max past the /health timeout means a flap.
      // `windowS` is how long these have been accumulating: without it `max` is a
      // since-BOOT figure, so a week-old machine reports the one-off JIT/WASM stall
      // from its own startup forever and every reading looks alarming. Sample with
      // `?reset=1` to start a fresh window, then read it again during a real match —
      // that pair is the only way to attribute a stall to current load.
      windowS: Math.round((Date.now() - loopDelaySince) / 1000),
      loopLagMs: {
        mean: ms(loopDelay.mean),
        p50: ms(loopDelay.percentile(50)),
        p99: ms(loopDelay.percentile(99)),
        max: ms(loopDelay.max),
      },
      // HOW EVENLY THIS MACHINE IS SENDING SNAPSHOTS, summed over its live rooms.
      //
      // `loopLagMs` says the event loop is late; this says the players FELT it. They are not
      // the same reading — the loop can be healthy while one room's sends bunch and gap,
      // because snapshots COALESCE (at most one per timer fire, see `startLoop`), and it is
      // inter-arrival JITTER rather than RTT that reads as stutter (CONNECTION-QUALITY HUD).
      //
      // `scripts/loadtest.ts` already measures this properly, with percentiles — but only with
      // a harness attached. The point of putting it here is to be able to read it on a real
      // machine with real players and no harness. Percentiles are deliberately NOT kept: they
      // would need a per-room histogram for a number an operator reads by eye against
      // loadsummary's 45 ms median line. `rooms` is how many rooms contributed a sample, so a
      // `mean` drawn from one room is not mistaken for a fleet figure.
      //
      // ⚠️ NOT `snapshotGapMs` — `scripts/loadsummary.ts` reads a CLIENT-side field of that
      // name out of this same JSON.
      snapSendGapMs: snapSendGap(gapReset),
      // THE ROOM WORKERS (SIM_WORKERS, server/roomHost.ts): per worker, the rooms it holds, its
      // own loop lag and how busy its loop was over the last second. With workers, `loopLagMs`
      // above is the SOCKET thread, and these are the loops that step the simulation. Absent
      // when rooms run in-process. Lag resets with `?reset=1` like the socket thread's; `busy`
      // is always the last second, and like `snapSendGapMs` it is up to a second old.
      workers: workerPerf(),
    };
    if (gapReset) {
      loopDelay.reset();
      loopDelaySince = Date.now();
      resetWorkerPerf();
    }
    res.writeHead(200, {
      'content-type': 'application/json',
      'cache-control': 'no-store',
      'access-control-allow-origin': '*',
    });
    res.end(JSON.stringify(body));
    return;
  }
  /**
   * YOUR OWN ACCOUNT STANDING, with the ledger behind it.
   *
   * Authed and self-only: the standing endpoint answers for the account on the token and
   * takes no user parameter at all, so it cannot be turned into a lookup for whether some
   * other player has been penalised. Moderators see other people's standing through the
   * admin reports API, which is separately gated.
   *
   * The EVENTS come with it, unasked. A number that dropped with no explanation attached is
   * the thing that makes a penalty system feel arbitrary, and the player should not have to
   * ask a human what happened to them.
   */
  if (req.method === 'GET' && new URL(req.url ?? '/', 'http://x').pathname === '/api/standing') {
    const head = { 'content-type': 'application/json', 'cache-control': 'no-store', 'access-control-allow-origin': '*' };
    const auth = req.headers['authorization'];
    const token = typeof auth === 'string' && auth.startsWith('Bearer ') ? auth.slice(7) : undefined;
    void (async () => {
      const user = await verifyAuthToken(token).catch(() => null);
      if (!user || !dbEnabled) {
        res.writeHead(200, head);
        res.end(JSON.stringify({ standing: null }));
        return;
      }
      try {
        const s = await getStanding(user.userId);
        const events = await listStandingEvents(user.userId, 20);
        res.writeHead(200, head);
        res.end(JSON.stringify({ standing: { score: s.score, restrictedUntil: s.restrictedUntil }, events }));
      } catch (e) {
        console.error('[standing] read failed:', e);
        res.writeHead(200, head);
        res.end(JSON.stringify({ standing: null }));
      }
    })();
    return;
  }
  /**
   * GET /api/status — THE SITE STATUS every page reads at boot and on a timer: the lockdown,
   * the live banners, the restart countdown, and (with a valid token) whether the caller gets
   * past the lockdown. Cheap: two cached rows, plus one cached membership read per account.
   *
   * A signed-in caller's profile row is made here if it does not exist yet. That is what lets
   * the owner grant a tester BY NAME on the alpha database: signing in once on the closed
   * screen is enough for the tag to resolve.
   *
   * `?ev=<cursor>` asks for the COMMUNITY ANNOUNCEMENTS since the cursor (`server/communityEvents.ts`).
   * The parameter is the capability: without it the body is exactly what it always was.
   */
  if (req.method === 'GET' && new URL(req.url ?? '/', 'http://x').pathname === '/api/status') {
    const auth = req.headers['authorization'];
    const token = typeof auth === 'string' && auth.startsWith('Bearer ') ? auth.slice(7) : undefined;
    const evCursor = new URL(req.url ?? '/', 'http://x').searchParams.get('ev');
    void (async () => {
      await Promise.all([refreshLockdown(), refreshBanners(), evCursor !== null ? refreshCommunityEvents() : null]);
      const body: SiteStatus = siteStatus();
      const ev = communityFeed(evCursor);
      if (ev) body.ev = ev;
      if (token) {
        const user = await verifyAuthToken(token).catch(() => null);
        if (user) {
          if (dbEnabled) {
            await ensureProfile(user.userId, user.handle).catch(() => {});
            void adoptProdUsername(user.userId); // alpha only, never awaited, never throws
          }
          body.access = await siteAccess(user.userId);
          // the tag a refused account sends to be let in; one read, and only for those
          if (!body.access.passes && dbEnabled) {
            const names = await profileNames([user.userId]).catch(() => null);
            body.access.username = names?.get(user.userId)?.username ?? null;
          }
        } else {
          body.access = null;
        }
      }
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store', 'access-control-allow-origin': '*' });
      res.end(JSON.stringify(body));
    })().catch((e) => {
      console.error('[status] failed:', e);
      if (!res.headersSent) res.writeHead(500);
      res.end();
    });
    return;
  }
  if (req.method === 'GET' && new URL(req.url ?? '/', 'http://x').pathname === '/api/presence') {
    // `?full=1` opts out of the idle short-circuit in `aggregatePresence` — the
    // ranked screen asks for it because its queue depth is a number people act on.
    const wantFull = new URL(req.url ?? '/', 'http://x').searchParams.get('full') === '1';
    // keep the cached lockdown and banners fresh off this same poll (both TTL-limited)
    void refreshLockdown();
    void refreshBanners();
    // include any LIVE restart notice so the client can show the restart banner
    // (and block starting new games) on EVERY page — even disconnected ones
    // like Home/solo where no WebSocket delivers `serverNotice`.
    const live = legacyNotice();
    const notice = live
      ? { kind: live.kind, message: live.message, until: live.until }
      : desktopBundleNotice(req.headers, new URL(req.url ?? '/', 'http://x').searchParams);
    const respond = (
      online: number,
      signedIn: number,
      queues: Record<string, number>,
      gameQueues: Record<string, Record<string, number>>,
    ): void => {
      res.writeHead(200, {
        'content-type': 'application/json',
        'cache-control': 'no-store',
        'access-control-allow-origin': '*',
      });
      // `caps` tells a NEW client what this (possibly older) deploy can honour —
      // see SERVER_CAPS. One app serves every client build, so a feature that
      // would misbehave rather than degrade has to be gated on the answer.
      //
      // `queues` (all games combined) STAYS for older clients that only know that
      // shape. `gameQueues` is the one a player can act on: pairing is bucketed by
      // game, so a combined count advertises a pool the reader cannot match from.
      // the maintenance window rides the presence poll every page already makes, so
      // the banner reaches disconnected screens (Home, solo) too — the same reason
      // `notice` is here rather than only on the WebSocket.
      // `scope` is additive (0051); an older client reads the other four and treats a site
      // lockdown as a maintenance window, which is what it can act on.
      const w = currentLockdown();
      const m = w.active
        ? { startsAt: w.startsAt, endsAt: w.endsAt, message: w.message, biting: maintenanceBiting(w), scope: w.scope ?? 'matches' }
        : null;
      res.end(JSON.stringify({ region: REGION, online, signedIn, queues, gameQueues, notice, maintenance: m, caps: presenceCaps }));
    };
    // GLOBAL count: aggregate every region's heartbeat (this machine only sees its
    // own sockets — anycast routing means the caller often lands on an empty region).
    // Fall back to this machine's local numbers if the DB read fails.
    if (dbEnabled) {
      aggregatePresence(wantFull).then(
        (g) => respond(g.online, g.signedIn, g.queues, g.gameQueues ?? {}),
        (e) => {
          console.error('[presence] aggregate failed, using local:', e);
          respond(onlineCount, authedUsers.size, matchmaker.queueSizes(), matchmaker.queueSizesByGame());
        },
      );
    } else {
      respond(onlineCount, authedUsers.size, matchmaker.queueSizes(), matchmaker.queueSizesByGame());
    }
    return;
  }
  // public leaderboard / replay read API (GET /api/*)
  if (req.url?.startsWith('/api/')) {
    handleApi(req, res).catch((e) => {
      console.error('[api] handler crash:', e);
      if (!res.headersSent) res.writeHead(500);
      res.end();
    });
    return;
  }
  /**
   * THE BUILT CLIENT, for a self-hosted LAN server only (`SERVE_CLIENT=/path/to/dist`).
   *
   * LAST, deliberately: `/health`, `/api/admin/*` and `/api/*` are all dispatched above, so
   * nothing real can be shadowed by a file that happens to share a name. Off by default,
   * which is what keeps the Fly deployment — which has a CDN in front of it — from ever
   * serving a bundled copy of its own. See `server/static.ts`.
   */
  if (servingClient()) {
    void serveClient(req, res)
      .then((handled) => {
        if (handled) return;
        res.writeHead(404, { 'content-type': 'text/plain' });
        res.end('not found');
      })
      .catch((e) => {
        console.error('[static] handler crash:', e);
        if (!res.headersSent) res.writeHead(500);
        res.end();
      });
    return;
  }
  res.writeHead(426, { 'content-type': 'text/plain' });
  res.end('WebSocket only');
});
// LOW-LATENCY SOCKETS. Disable Nagle's algorithm on every connection: the room
// loop streams a ~20 Hz burst of SMALL delta frames, and Nagle batches small
// writes (waiting on the peer's ACK) — which, against TCP delayed-ACK, injects
// 40–200 ms stalls. That is exactly the symptom seen here: a healthy p50 (~40 ms)
// but a p95/p99 tail of 400–570 ms (periodic spikes / rubberbanding), and the
// classic Fly.io 60 Hz-game report. Nagle is PER-SOCKET (no OS/Dockerfile toggle
// works), so we set TCP_NODELAY on each socket in-process. Covers WS upgrades and
// the small HTTP (health/API) responses too.
httpServer.on('connection', (socket) => socket.setNoDelay(true));

// COMPRESSION IS ON, AND WHAT MAKES IT PAY IS THE WINDOW SURVIVING BETWEEN
// MESSAGES. This was `perMessageDeflate: false` for a long time, on the reasoning
// that "compression buffers/among-frames context adds latency + memory for our tiny
// JSON frames and buys little on already-delta'd snapshots". The latency and memory
// halves of that are real costs and are priced below; the last clause is simply
// wrong for this workload, and load testing measured how wrong (`docs/capacity.md`
// §6, over 300 REAL consecutive snapshot frames):
//
//   as sent today          6,424 B   (DECODE, 4 robots)
//   stateless deflate L1   1,724 B   (-73%)  — each message compressed alone
//   context takeover L1      446 B   (-93%)  — the window remembers the last frames
//
// A delta snapshot is already delta'd against the client's ACK, but CONSECUTIVE
// snapshots are still nearly identical to EACH OTHER: 30 Hz means a robot has moved
// a fraction of an inch, and the ball id ORDER is re-sent every frame by design
// (determinism). Frame-to-frame redundancy is exactly the structure a deflate window
// exploits and exactly the structure a per-message compressor throws away — hence the
// 73% vs 93% split above, and hence `serverNoContextTakeover: false` being the single
// load-bearing line in this block. Setting it true keeps the memory cost and gives up
// most of the saving.
//
// WHY THIS IS WORTH CPU AND MEMORY: the ceiling we actually hit first is BANDWIDTH,
// not compute. At the 1,000-concurrent target the uncompressed wire is ~440 GB/hour,
// which spends the entire daily infrastructure budget on egress for a single 3-hour
// peak before any compute is paid for (§5). Compression is the only lever that closes
// that gap without an architecture change.
//
// WHY THE WINDOW IS 15/8 AND NOT THE 13/6 §6 RECOMMENDED. §6 picked 13/6 (64 KB/socket)
// as the knee, priced against holding 63 MB of windows at 1,000 SOCKETS ON ONE MACHINE —
// and §3 of the same document proves that machine cannot exist. Node is single-threaded,
// one process is one core, and a core carries ~13 driven rooms; a machine therefore holds
// tens of sockets, not a thousand. At 20 sockets, 15/8 costs 5 MB and 13/6 costs 1.3 MB,
// so the memory axis the knee was chosen on is not a real constraint in any reachable
// topology. (Room workers, 2026-09-27, lift a machine to ~250 sockets, where the socket thread
// saturates: ~64 MB of windows, still no constraint on any size in use.) Measured end to end
// (`scripts/zz-deflate-cost.ts`), the difference is large:
//
//                       13/6              15/8
//   decode-solo   15.2 KB/s (-83%)   12.5 KB/s (-88%)
//   decode-1v1    38.3 KB/s (-80%)   26.0 KB/s (-86%)
//   decode-2v2    91.1 KB/s (-67%)   48.9 KB/s (-83%)
//   chain-solo    90.8 KB/s (-78%)   68.8 KB/s (-82%)
//
// Note how 13/6 DEGRADED AS THE ROOM GOT BUSIER, down to -67% on a 2v2. That is the knee
// argument turned around: a 2v2 frame is bigger, so 64 KB holds fewer consecutive frames
// and less of the redundancy is in reach. A room with four robots is the expensive one, so
// losing the ratio exactly there is the worst place to save 192 KB. `level: 1` stays,
// because the gain comes from the window and not from searching harder within a frame.
//
// ⚠️ THIS NEEDS NO `CLIENT_CAPS` GATE AND IS NOT A PROTOCOL CHANGE. permessage-deflate
// is a WebSocket extension negotiated per connection in the HTTP upgrade (RFC 7692), so
// a client that does not offer it is not given it and keeps receiving byte-for-byte what
// it receives today. Backward compatibility is structural, which matters here because
// ONE Fly app serves every client version.
//
// ⚠️ THE LATENCY HALF OF THE ORIGINAL COMMENT IS STILL UNVERIFIED ON LINUX. Two things
// to watch, both of which a Windows dev box cannot measure: whether the added per-message
// time shows up in the SNAPSHOT GAP (jitter is the choppiness signal players feel, not
// mean RTT), and whether the windows plus ws's own send buffers stay inside the machine
// at full population. Node runs permessage-deflate's zlib on the libuv THREADPOOL rather
// than the event loop, so the cost should land beside the room loop rather than inside it
// — that is the thing most worth confirming, because §6 priced it as if it were on-loop.
//
// THE KILL SWITCH IS `WS_COMPRESS=0`, and it exists because the latency half of this is
// the one thing that could not be measured before shipping. Everything above is a wire
// WIN; the risk is entirely on the other axis, and it lands on the day the population is
// largest. Turning the extension off is a restart of the machines with one env var set —
// no deploy, no code change, no client change (a client that offered the extension simply
// is not given it, which is the same path every old client already takes). Named as the
// rollback in docs/launch-load-test.md §3a, so it has to keep working.
//
// ⚠️ THE PARSE IS FORGIVING ON PURPOSE. This is a rollback lever somebody reaches for
// under load, from a phone, on the worst day the population has ever had — and it used to
// disable only the exact string `"0"`, so `WS_COMPRESS=false` (the spelling half of the
// world reaches for first, and the one `fly secrets` examples tend to show) left the
// extension ON while the operator believed they had turned it off. A switch that silently
// ignores a reasonable spelling of "off" is worse than no switch, because it costs the
// minutes spent looking somewhere else.
const WS_COMPRESS = !/^(0|false|no|off)$/i.test((process.env.WS_COMPRESS ?? '').trim());

/**
 * Below this many bytes a frame is sent UNCOMPRESSED: deflating a pong, a two-field roster
 * patch or a `spectators` count costs a zlib round trip on the libuv threadpool for a
 * saving measured in tens of bytes, and those messages outnumber snapshots.
 *
 * Applied per send rather than through ws's own `threshold` option, which does not apply
 * while context takeover is on — see the note on `perMessageDeflate` below. Skipping a
 * message is protocol-legal with context takeover (RFC 7692 §7.1: compression is per
 * message, signalled by RSV1, and an uncompressed message simply contributes nothing to
 * the shared LZ77 window), so the deflate history stays valid either way.
 *
 * The test is on `String#length` — UTF-16 units, not bytes. Our ServerMsg JSON is ASCII
 * apart from player names, so it under-counts by a few bytes at worst, and a threshold
 * this coarse does not care.
 */
const COMPRESS_THRESHOLD = 1024;
/** Unsent bytes past which a socket is dropped. At 1 MB a one-second stall of this thread dropped a player who was
 *  reading normally: a worker room's `visualChunk`s all land at once. */
const MAX_SOCKET_BACKLOG = 4 * 1024 * 1024;

/**
 * Largest inbound frame this server will read. Past it `ws` closes the connection (1009)
 * rather than buffering.
 *
 * Left at ws's default it is 100 MiB per socket — a single unauthenticated socket could
 * make the machine hold 100 MiB before anything in this file had a chance to look at the
 * message, and the machine hosts every room in its region. The clients that exist send
 * ~100-byte quantized commands at 60 Hz and, once per connection, a `join` carrying a
 * sanitized `LobbyPlayer` (spec + assists + start pose, low single-digit KB). 64 KiB is
 * three orders of magnitude above the hot path and roughly an order above the largest
 * legitimate message, so nothing real is refused; replays and other genuinely large
 * payloads travel over HTTP, never over this socket.
 */
const WS_MAX_PAYLOAD = 64 * 1024;

// noServer: we intercept the upgrade ourselves (below) to do region routing. The
// extension is negotiated inside `wss.handleUpgrade`, so these options still apply.
const wss = new WebSocketServer({
  maxPayload: WS_MAX_PAYLOAD,
  noServer: true,
  perMessageDeflate: WS_COMPRESS ? {
    zlibDeflateOptions: { level: 1, windowBits: 15, memLevel: 8 },
    // advertised to the peer AND used for our deflate window; keep the two equal
    serverMaxWindowBits: 15,
    // THE LOAD-BEARING LINE — see above. False = the window survives between messages.
    serverNoContextTakeover: false,
    // the UPSTREAM direction is quantized RobotCommands, ~100 B, and carries no
    // frame-to-frame win worth an inflate window per socket. Asking the client to reset
    // its context each message bounds what we hold for a direction that is not the cost.
    clientNoContextTakeover: true,
    // ⚠️ INERT IN THIS CONFIGURATION, AND KEPT ONLY BECAUSE IT IS NOT ALWAYS INERT.
    // `ws` consults `threshold` in exactly one place (`lib/sender.js`, `Sender#send`) and
    // only when the NEGOTIATED params carry this direction's `*_no_context_takeover`:
    //
    //     if (rsv1 && perMessageDeflate && perMessageDeflate.params[
    //           perMessageDeflate._isServer ? 'server_no_context_takeover'
    //                                       : 'client_no_context_takeover']) {
    //       rsv1 = byteLength >= perMessageDeflate._threshold;
    //     }
    //
    // We deliberately run WITH context takeover on our side (`serverNoContextTakeover:
    // false` — the load-bearing line above), so `server_no_context_takeover` is absent
    // from the negotiated params and that branch never runs: every outbound frame was
    // being deflated, pongs and two-field roster patches included. The size test is
    // therefore applied at the SEND SITE instead (see `COMPRESS_THRESHOLD`), which is
    // where we know the byte count anyway. This line still matters for a peer that asks
    // us for no-context-takeover in its own offer, which ws accepts.
    threshold: COMPRESS_THRESHOLD,
    concurrencyLimit: 20,
  } : false,
});

// WS-level liveness. A half-open TCP connection (laptop lid closed, wifi dropped,
// a tab hard-killed) does NOT fire 'close' until the OS keepalive eventually times
// out — minutes to hours. Until then the socket is a GHOST: it stays in the ranked
// QUEUE (so the bucket reads e.g. "4/4" and a match is staged against a player who
// will never reconnect) and holds its ROOM slot. A periodic ping/pong reaps them:
// any socket that missed the previous ping is terminated, which fires 'close' and
// runs the normal teardown (matchmaker.remove + room.detach). See the heartbeat
// interval at the bottom of this file.
const socketAlive = new WeakMap<WebSocket, boolean>();

// ---- region routing (fly-replay) --------------------------------------------
// One Fly app, one machine per region. A WebSocket upgrade carries a routing hint
// in its query string; if it belongs to a DIFFERENT region we answer the upgrade
// with a `fly-replay` header instead of accepting it, and Fly's proxy replays the
// whole upgrade to the target region's machine (which then holds the connection).
// Hints:  ?mm=1 → the designated matchmaker region;  ?room=<region>-<code> → that
// room's host region;  ?region=<code> → an explicit pick.
// Only active on Fly (FLY_REGION set); locally REGION='' so we always accept here.
/**
 * The region a `?mm=1` connection was FIRST received in, from Fly's `fly-replay-src`
 * header (format `instance=…;region=<r>;t=…`). Anycast lands the connection on the
 * client's NEAREST region, which then replays it here to the matchmaker — so this
 * is a SERVER-OBSERVED home region, immune to the client's `/health` probe failing
 * (a cold/auto-stopped satellite makes that probe fall back to the warm primary or
 * to '', which then defaults every player to iad and hosts every match one-sided).
 * Used only as a FALLBACK when the client didn't report its own homeRegion, so the
 * working path is unchanged. Empty string when not replayed (already nearest here).
 */
function replaySrcRegion(req: IncomingMessage): string {
  const h = req.headers['fly-replay-src'];
  const raw = Array.isArray(h) ? h[0] : h;
  if (!raw) return '';
  const m = /(?:^|;)\s*region=([a-z]{3})(?:;|$)/i.exec(raw);
  return m ? m[1].toLowerCase() : '';
}


httpServer.on('upgrade', (req, socket, head) => {
  try {
    const url = new URL(req.url ?? '/', 'http://x');
    const target = routeTarget(url, MATCHMAKER_REGION);
    // `fly-replay-src` is set by Fly after it has already replayed once — never
    // replay again (loop guard); accept locally as a graceful fallback.
    const alreadyReplayed = !!req.headers['fly-replay-src'];
    if (REGION && !SINGLE_REGION && target && target !== REGION && !alreadyReplayed) {
      socket.write(
        'HTTP/1.1 200 OK\r\n' +
          `fly-replay: region=${target}\r\n` +
          'content-length: 0\r\n' +
          'connection: close\r\n\r\n',
      );
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
  } catch {
    socket.destroy();
  }
});

// resilience: a game server must never let one stray error kill every room. Log
// loudly and keep listening (the ws / room handlers already catch closer in).
wss.on('error', (e) => console.error('[server] websocket server error:', e));
httpServer.on('error', (e: NodeJS.ErrnoException) => {
  console.error('[server] http server error:', e);
  // The port is somebody else's and this process will never serve anyone: go, so whoever started it
  // (the desktop app's Host LAN) can say so. Every other error is only logged, as below. The empty
  // write is there to let the line above out of a pipe first.
  if (e.code === 'EADDRINUSE') process.stderr.write('', () => process.exit(1));
});
process.on('uncaughtException', (e) => console.error('[server] uncaughtException:', e));
process.on('unhandledRejection', (e) => console.error('[server] unhandledRejection:', e));

wss.on('connection', (ws: WebSocket, req: IncomingMessage) => {
  // liveness: mark alive now and on every pong; the heartbeat interval (bottom of
  // file) pings and reaps anything that stops answering
  socketAlive.set(ws, true);
  ws.on('pong', () => socketAlive.set(ws, true));

  // server-observed home region (see replaySrcRegion) — the fallback for a client
  // whose own region probe failed, so a cold-satellite player is no longer
  // mis-hosted at iad
  const edgeRegion = replaySrcRegion(req);

  let id: string = randomUUID(); // reassigned to the reclaimed clientId on a rejoin
  let room: RoomHandle | null = null;
  // the owning-connection stamp this socket was issued for its slot (0 until it
  // joins/rejoins). Passed to detach on close so a stale socket that a newer
  // reconnect already superseded can't knock the live player offline.
  let conn = 0;
  /**
   * This socket has gone away. Read by the ASYNC join path, which runs several awaits
   * (a staged-match claim, a JWT verify, a maintenance refresh, a supporter lookup)
   * between claiming a room and adding anyone to it — `ws.on('close')` can land in any of
   * those gaps, and at that moment `room` is still null, so the close handler's
   * `room?.detach` does nothing at all. Without this flag the attempt finishes against a
   * socket nobody is holding. See `joinRoom`.
   */
  let closed = false;
  /** a `rejoin` is waiting on a room worker's answer (never set for an in-process room) */
  let rejoining = false;
  /**
   * Which ranked-queue ATTEMPT is the live one.
   *
   * Entering the queue is four awaits deep (token, standing, party, profile) and none of
   * them can be cancelled, so a player who pressed CANCEL — or whose socket closed, or who
   * pressed SEARCH a second time — still had the original attempt finish and call
   * `matchmaker.enqueue` unconditionally. `matchmaker.remove` at that moment removes an
   * entry that does not exist yet, so the cancel does nothing and the pool keeps a ghost:
   * an entry whose socket is gone, which is then paired and staged into a ranked match the
   * player never sees. Every attempt takes a generation here and re-checks it after each
   * await; a bump makes the in-flight one a no-op.
   */
  let queueGen = 0;
  /** true once this socket is attached as a SPECTATOR, so the global tally can be
   *  decremented exactly once on close (a spectator never becomes a driver — the
   *  `spectate` branch is only reachable while `room` is null, and it sets it). */
  let spectating = false;
  /** true once this socket is counted in `spectatorsByNet` (decremented exactly once on close) */
  let spectatingNet = false;
  /** the last time this socket sent something other than `ping`/`input` (see IDLE_RELEASE_MS) */
  let saidAt = Date.now();
  /** a LAN host waits on this socket for guests; it is not idle while it does */
  let lanHosting = false;
  /** the server closed this socket for idleness — its detach is a clean leave */
  let idleReleased = false;
  if (AUTO_STOPS) {
    idleWatch.set(ws, {
      saidAt: () => saidAt,
      // in a LIVE match (driving or watching), or hosting a LAN room: never idle
      busy: () => lanHosting || (room !== null && room.summary() !== null),
      release: () => {
        if (idleReleased) return;
        idleReleased = true;
        console.log(`[idle] releasing ${id} (${room ? `room ${room.code}` : 'no room'}) after ${Math.round((Date.now() - saidAt) / 60_000)} min`);
        ws.close(IDLE_CLOSE_CODE, 'idle');
      },
    });
  }
  const wasEmpty = onlineCount === 0;
  onlineCount++;
  /**
   * THIS socket's row in `liveSockets`, held by reference. The map is keyed by the client id,
   * and a reclaim (`rejoin`, or an account taking its own seat back) moves a NEW socket onto
   * the id the old one still has — so the old socket's close used to delete the new socket's
   * row, and a player who reconnected vanished from the operator view. Only our own row is
   * ever deleted now (see `ws.on('close')`).
   */
  const mySock = { authed: false };
  liveSockets.set(id, mySock);
  /** the client network this socket came from, hashed (see `netKeyOf`) */
  const netKey = netKeyOf(req);
  // FIRST arrival after a quiet spell: publish immediately rather than waiting up to
  // 5s for the next tick, and drop the cached answer — it was computed when this
  // machine was empty, so serving it again would report a zero we already know is
  // wrong. Only on the EDGE, so a busy machine still writes at its normal cadence.
  if (wasEmpty) {
    presenceCache = null;
    beatNow();
  }
  // the authed user this socket belongs to (set once its JWT verifies), so the
  // signed-in tally can be decremented cleanly on close
  let authedUserId: string | null = null;
  /** a WATCHER's verified account (`attachSpectator`), which is not counted as a signed-in socket
   *  but does key its `visualGet`s by account (`visualGetGate`) */
  let watcherUserId: string | null = null;
  const markAuthed = (userId: string): void => {
    if (authedUserId) return; // count each connection's user exactly once
    authedUserId = userId;
    mySock.authed = true; // no longer a guest row
    authedUsers.set(userId, (authedUsers.get(userId) ?? 0) + 1);
    authedSinceSweep.star = authedSinceSweep.boost = authedSinceSweep.tombstone = true;
  };
  // the one place a frame actually reaches the socket. `compress` is decided here rather
  // than by ws's `threshold` option, which is inert while context takeover is on — see
  // COMPRESS_THRESHOLD. (With the extension off, ws ignores the flag entirely.)
  const write = (s: string): void => {
    if (ws.readyState !== WebSocket.OPEN) return;
    if (ws.bufferedAmount > MAX_SOCKET_BACKLOG) {
      console.warn(`[backlog] dropping ${id}: ${ws.bufferedAmount} bytes unsent`);
      ws.terminate(); // not `close`, whose own frame would wait behind the backlog
      return;
    }
    // ⚠️ A `visualChunk` IS BASE64 OF A PNG OR A GLB, ALREADY COMPRESSED. Deflating it saves the
    // 25% base64 added and costs a zlib pass on the socket thread per 33 KB, and — worse — it
    // would fill this socket's shared LZ77 window (context takeover is on) with bytes that never
    // repeat, so the next snapshot would compress against noise. Uncompressed frames contribute
    // nothing to the window (see COMPRESS_THRESHOLD).
    ws.send(s, { compress: s.length >= COMPRESS_THRESHOLD && !s.startsWith('{"t":"visualChunk"') });
  };
  const send = (m: ServerMsg): void => {
    write(encodeMsg(m));
  };
  // the room encodes a broadcast ONCE and hands every recipient the same string —
  // see `Client.sendRaw` in room.ts for why that matters in a 2v2. This is the only
  // place that knows the string is already a serialized ServerMsg.
  const sendRaw = (s: string): void => {
    write(s);
  };
  /** what this socket still owes the kernel. The room reads it to coalesce snapshots for
   *  a client that has stopped draining — see `Client.backlog` in room.ts. */
  const backlog = (): number => ws.bufferedAmount;
  // a room on a worker names this socket by key rather than holding it (server/roomHost.ts).
  // Nothing happens here without SIM_WORKERS.
  registerSocket(send, { write, backlog, close: (code, reason) => ws.close(code, reason) });

  /**
   * This socket's identity FOR SIGNALLING, and the reason it is not `id`.
   *
   * `id` is reassigned when a client reclaims an in-match slot (`rejoin`), which is correct
   * for a room — the point is to inherit the old identity — but it would silently strand a
   * LAN registration under a key nobody holds any more. Signalling is a lobby-time activity
   * that outlives nothing, so it gets a stamp that never moves.
   */
  const signalId: string = id;
  const signalSocket = { id: signalId, send };

  /**
   * The four LAN signalling messages. Kept off the room dispatch chain below because none of
   * them touches a room: a LAN host has no `Room` here, and a guest signalling for one is not
   * joining anything on this server.
   */
  const handleLanSignal = async (m: ClientMsg): Promise<void> => {
    /* THE GATE, BEFORE ANYTHING ELSE IS LOOKED AT. A deployment with the rendezvous closed
       must not register a code, remember a peer, or forward a byte — so this sits ahead of
       every branch rather than inside `claim`, which would still have parsed and bookkept.
       It ANSWERS rather than ignoring: silence would hang the client until its 10s request
       timeout and read as a broken server, and a player is owed the actual reason. */
    if (!LAN_SIGNALLING) {
      send({ t: 'lanError', reason: 'closed', message: LAN_REFUSALS.closed });
      return;
    }
    if (m.t === 'lanHost') {
      // hosting requires an account — see `LanSignalling.claim`, and `LAN_ANON_HOSTS` for the
      // one server that cannot ask for one
      const u = await verifyAuthToken(m.authToken).catch(() => null);
      // a LAN match is a match: refused under either lockdown scope, like a room join
      const locked = await lockdownRefusal(u?.userId, 'match');
      if (closed) return;
      if (locked) {
        send({ t: 'lanError', reason: 'auth', message: locked });
        return;
      }
      const hostId = u?.userId ?? (LAN_ANON_HOSTS ? `anon:${signalId}` : undefined);
      const res = lanSignals.claim(signalSocket, m.code, hostId, (c) => rooms.has(c));
      if (res.ok) {
        // only a VERIFIED user is counted in the signed-in tally; an anonymous host is not
        // somebody this server knows, and saying otherwise would inflate presence
        if (u) markAuthed(u.userId);
        send({ t: 'lanHosting', code: res.code, hostId: signalId });
      } else {
        send({ t: 'lanError', reason: res.reason, message: LAN_REFUSALS[res.reason] });
      }
      return;
    }
    if (m.t === 'lanStopHosting') {
      lanSignals.release(signalId);
      return;
    }
    if (m.t === 'lanJoin') {
      // a closed SITE also closes joining somebody's LAN room (a matches lockdown does not:
      // the host's match was allowed to start, and its guests are part of it)
      if (currentLockdown().active && currentLockdown().scope === 'site') {
        const u = await verifyAuthToken(m.authToken).catch(() => null);
        const locked = await lockdownRefusal(u?.userId, 'site');
        if (closed) return;
        if (locked) {
          send({ t: 'lanError', reason: 'auth', message: locked });
          return;
        }
      }
      const res = lanSignals.join(signalSocket, m.code);
      if (res.ok) send({ t: 'lanJoined', code: res.code, hostId: lanSignals.hostIdFor(res.code) ?? '' });
      else send({ t: 'lanError', reason: res.reason, message: LAN_REFUSALS[res.reason] });
      return;
    }
    if (m.t === 'lanSignal') {
      const res = lanSignals.relay(signalSocket, m.peer, m.data);
      if (!res.ok) send({ t: 'lanError', reason: res.reason, message: LAN_REFUSALS[res.reason] });
    }
  };
  // a late joiner still gets the countdown banner (older clients) and the site status (newer
  // ones), from this machine's cache — sent only when there is something to show
  {
    const live = legacyNotice();
    if (live) send(live);
    const st = siteStatus();
    if (st.lockdown || st.banners.length) send({ t: 'siteStatus', lockdown: st.lockdown, banners: st.banners });
  }

  // Join (or create) a room. Async because a region-coded code may name a ranked
  // match the designated matchmaker STAGED in Postgres: the first joiner claims it
  // (atomic delete-returning) and makes the room authoritative from that roster, and
  // we verify identity BEFORE adding so a ranked room can map each driver to a roster
  // slot by user id. The registry slot is claimed synchronously (before any await) so
  // a racing second joiner finds the same room instead of creating a duplicate.
  const joinRoom = async (msg: Extract<ClientMsg, { t: 'join' }>): Promise<void> => {
    // THE CODE IS VALIDATED BEFORE IT CAN NAME A ROOM (see `ROOM_CODE_RE` for every format it
    // admits). It used to be taken verbatim: a 60 KB code, or one with a newline in it, became a
    // room, a presence row and an `[admit]` log line.
    const code = typeof msg.room === 'string' ? msg.room.toLowerCase() : '';
    if (!legalRoomCode(code)) {
      send({ t: 'error', message: 'That room code isn’t valid. Check it and try again.' });
      return;
    }
    let r = rooms.get(code);
    let created = false;
    // sanitize the untrusted room game to a known id (unknown ⇒ 'decode'); the room
    // resolves its sim module from this, and a mismatched joiner is refused below.
    const cfg: RoomConfig = {
      // KIND and RECORD forced to their enums (`coerceRoomKind` says what went wrong before)
      ...coerceRoomKind(msg.config ?? DEFAULT_ROOM_CONFIG),
      game: coerceGameId(msg.config?.game),
      // the untrusted physics, forced to the enum. Anything that is not the one known
      // non-default value becomes ABSENT, i.e. `'2d'` — a room is a thing the server has to
      // be able to step, so an unrecognised string must not reach `createWorld`.
      //
      // ⚠️ `Room.physics` NO LONGER READS THIS (owner ruling, 2026-09-18: every server room of
      // a 3D-capable game is 3D). It is still coerced rather than dropped because old clients
      // keep sending it and the config is echoed back in the operator snapshot; nothing
      // downstream may treat it as the room's answer.
      physics: msg.config?.physics === '3d' ? '3d' : undefined,
      // the host-controlled shape is built from the untrusted request, never taken as sent; a
      // staged ranked / competition code ignores it (they are not the host's to shape)
      settings: isStagedRoomCode(code)
        ? undefined
        : coerceRoomSettings(msg.config?.kind === 'record' ? 'record' : 'versus', msg.config?.record, msg.config?.settings),
    };
    /**
     * READ BEFORE THE CAPACITY REFUSAL, not just before the group guard below, because the
     * refusal's SENTENCE depends on it: "pick a different region" is an instruction only a
     * client with a region picker can follow, and a grouped joiner is a Discord participant
     * who has none (`parseServers()` collapses to one entry in the embed and `DISCORD_REGION`
     * is a constant, so every activity in the world is pinned to one machine). The guard's own
     * reasoning is in the comment below; this is only its value moved earlier.
     */
    const wantGroup = typeof msg.group === 'string' ? msg.group.replace(/[^A-Za-z0-9._:-]/g, '').slice(0, 64) : '';
    // the player was given this code, so an empty room under it is never what they meant
    if (!r && msg.mustExist === true) {
      send({ t: 'error', code: 'no_room', message: 'No room with that code.' });
      return;
    }
    if (!r && MAX_ROOMS > 0 && roomsHoldingCapacity() >= MAX_ROOMS) {
      // AT CAPACITY. Refuse to HOST anything new; joining a room that already exists
      // here is always allowed, because that player's partner is already on this
      // machine and bouncing them would break a room that is under way.
      //
      // `code` lets a new client offer another region — the same room code is joinable
      // elsewhere, so this is a "try over there", not a dead end. `message` stays
      // self-sufficient for every client that predates the field.
      //
      // ⚠️ AND IT IS A DEAD END FOR A GROUPED JOINER, so it must not say otherwise. There is
      // one region in the embed and the activity's room code is DETERMINISTIC, so if the first
      // participant to open an instance's lobby is refused, nobody in that voice channel can
      // reach a room at all. Waiting is the only move they have; the sentence says so.
      console.warn(`[admit] refused room ${code}: at cap (${roomsHoldingCapacity()}/${MAX_ROOMS}, ${rooms.size} in registry)`);
      send({
        t: 'error',
        code: 'region_full',
        message:
          wantGroup ?
            'Every server for the Discord activity is busy right now. Try again in a minute.'
          : 'This region is busy. Pick a different region and try again.',
      });
      return;
    }
    /**
     * THE ACTIVITY'S GROUP IS PART OF THE KEY, NOT JUST A LABEL.
     *
     * `GET /api/lobbies?group=` lists a Discord activity's open rooms AND THEIR CODES to any
     * unauthenticated caller who knows the group — and the group is the activity `instance_id`,
     * which sits in the iframe URL, is shared by every participant and never rotates. Without
     * this guard a code harvested from that list stayed a bearer token FOREVER AND EVERYWHERE:
     * it could be typed into the ordinary web join box, from any browser, long after the voice
     * channel emptied. That is the "private by code" invariant the custom-room path is built on,
     * handed away by a public list.
     *
     * So a room that was CREATED with a group is joinable only by a client presenting the same
     * group. The code alone is no longer enough; you need the code and the activity. It does not
     * make the list private — anyone with the instance id can still enumerate, which is the
     * activity's own trust boundary and is Discord's model, not ours — but it stops what the
     * list hands out from being useful anywhere else.
     *
     * ⚠️ Only for rooms that HAVE a group. Every web, LAN and matchmade room has `group === ''`
     * and is completely unaffected, which is why this is not gated on `caps`: an older client
     * has no `group` to send and could never have been in an activity room in the first place.
     *
     * (`wantGroup` itself is read above the capacity refusal — see the note there.)
     */
    if (r && r.group && r.group !== wantGroup) {
      console.warn(`[admit] refused room ${code}: grouped room, group mismatch`);
      send({ t: 'error', message: 'That code belongs to a Discord activity. Open it from the activity to join.' });
      return;
    }
    if (!r) {
      const created0: RoomHandle = createRoom(
        code,
        // ONLY IF THE REGISTRY STILL NAMES *THIS* ROOM. A room can empty twice — a cancelled
        // staging calls `onEmpty` with its clients still attached, and their later leave empties
        // it again — and by then a reconnecting client may have opened a NEW room under the same
        // code, which an unconditional delete dropped out of the registry while it was in use.
        () => {
          if (rooms.get(code) === created0) rooms.delete(code);
        },
        cfg,
        persistMatch,
        (uid) => userRoom.set(uid, code),
        (uid) => {
          if (userRoom.get(uid) === code) userRoom.delete(uid);
        },
        persistDodges,
        // AFK / leave / card charges and the clean-match heal. Omitted here for months, so
        // every one of them was dead in production while the DB-off dev path ran them fine.
        (b) => void persistBehaviour(b),
      );
      r = created0;
      roomNet.set(created0, netKey); // who is hosting it, for MAX_HOSTED_PER_IP
      // tag a freshly-created room with the creator's group (the Discord Activity
      // instance) so the lobby browser can list this activity's rooms. Sanitized:
      // the id is untrusted, so clamp to a bounded, safe token. Only set on
      // creation — a joiner never changes an existing room's group.
      if (typeof msg.group === 'string') {
        r.group = msg.group.replace(/[^A-Za-z0-9._:-]/g, '').slice(0, 64);
      }
      rooms.set(code, r);
      created = true;
    }
    const theRoom = r;
    /**
     * GIVE BACK A ROOM THIS ATTEMPT CLAIMED AND NEVER FILLED.
     *
     * The registry slot is taken SYNCHRONOUSLY, before any await, so a racing second
     * joiner finds this room instead of opening a duplicate under the same code. The
     * joiner itself is only added several awaits later, and every path between the two
     * has to be able to hand the slot back — otherwise the room is counted against
     * `MAX_ROOMS` for the lifetime of the process, and a client that opens a socket,
     * sends `join`, and closes can exhaust the cap 24 times in a second. That is the
     * whole failure: `ws.on('close')` fires while `room` is still null, so its
     * `room?.detach` runs nothing, and Room's own `onEmpty` teardown is only ever
     * reached THROUGH detach.
     *
     * `rooms.get(code) === r` because the room we created may already have been deleted
     * and re-created by a later attempt; `isAbandonable()` because somebody else may
     * have joined it while we were awaiting, and because a room that has claimed a
     * STAGED ranked match must reap itself on its own grace instead (see room.ts).
     */
    const abandon = (): void => {
      if (created && rooms.get(code) === theRoom && theRoom.isAbandonable()) {
        rooms.delete(code);
        theRoom.release?.(); // a room on a worker: nothing here holds it any more
      }
    };
    // Room codes are KIND-SCOPED: a custom (versus) code must never admit a
    // duo-record joiner, or vice-versa (both mint codes from the same generator, so
    // a shared/typo'd code could otherwise drop you into the wrong game mode — wrong
    // capacity, alliance layout, and leaderboard). The client sends its intended
    // config on every join; when the code already names a room, its config wins and a
    // mismatched joiner is refused. (A just-created room can't mismatch — its config
    // IS the joiner's.)
    if (!created) {
      const want = cfg;
      const theirGame = r.config.game ?? 'decode';
      const ourGame = want.game ?? 'decode';
      /**
       * ⚠️ A SEASON MISMATCH IS NOT A "GAME MODE" MISMATCH, AND SAYING SO NAMED NOTHING.
       *
       * One sentence used to answer both halves of this guard — a versus code typed into the
       * duo-record box, and a BIOBUZZ client arriving at a DECODE room — and for the second it
       * was unactionable in every word: it named neither season, carried no code, and landed
       * on a screen with no season control. In the Discord activity that is a dead end for the
       * whole voice channel, because the room code is deterministic: retrying in place fails
       * identically, forever, since the client's own season is what is wrong.
       *
       * So the season case gets its own sentence, which NAMES BOTH SEASONS, and its own code
       * so a client can offer the switch. `message` stays self-sufficient for every build that
       * predates the code — it says what to change and what to change it to.
       */
      if (theirGame !== ourGame && r.config.kind === want.kind && r.config.record === want.record) {
        send({
          t: 'error',
          code: 'game_mismatch',
          message: `That room is playing ${seasonFor(theirGame).name}, and you are set to ${seasonFor(ourGame).name}. Switch to ${seasonFor(theirGame).name}, then join again.`,
        });
        return; // unreachable for a just-created room — its config IS the joiner's
      }
      if (r.config.kind !== want.kind || r.config.record !== want.record || theirGame !== ourGame) {
        send({ t: 'error', message: 'That code is for a different game mode.' });
        return; // unreachable for a just-created room — its config IS the joiner's
      }
    }
    if (created && dbEnabled) {
      // one retry: a read that fails is usually Neon waking, and failing here strands a match.
      // A COMPETITION call (0059) is claimed off its own row rather than `pending_matches`: it
      // waits minutes for its drivers, longer than that table's reaper keeps anything.
      const take = (): Promise<PendingMatch | null> =>
        isCompetitionRoomCode(code) ? claimCompetitionRoom(code) : takePendingMatch(code);
      let pending: PendingMatch | null = null;
      let unread = false;
      // registered before the first await, so a join racing this one finds it (`stagedClaims`)
      let rosterIn: () => void = () => {};
      if (isStagedRoomCode(code)) {
        const claiming = new Promise<void>((resolve) => {
          rosterIn = resolve;
        });
        stagedClaims.set(code, claiming);
        void claiming.then(() => {
          if (stagedClaims.get(code) === claiming) stagedClaims.delete(code);
        });
      }
      try {
        try {
          pending = await take().catch(() => take());
        } catch (e) {
          unread = true;
          console.error(`[admit] couldn't read the staged match for ${code}:`, e);
        }
        if (pending) {
          // a room on a worker answers once the roster is in, so every read below sees it
          const applied = r.applyPending(pending);
          if (applied instanceof Promise) await applied;
        }
      } finally {
        rosterIn();
      }
      if (!pending && isStagedRoomCode(code)) {
        /**
         * A MATCHMAKER CODE WITH NO ROOM AND NO ROW IS A MATCH THAT IS OVER. Its room was
         * cancelled (the join grace or the strategy window ran out) or its machine restarted,
         * and the row went with whoever claimed it first. Creating the room here made an empty
         * custom room under a ranked code, and the client, which only ever waits for
         * `strategyStart`, `matchStart` or `error`, sat on "Match found" until the socket was
         * reaped: 15 minutes on a satellite, never on iad. It is usually a reconnect landing
         * after the cancel it missed, or the reload path (`stagedMatch.ts`).
         *
         * Refused, so every client build treats it as the cancellation it is. A failed read is
         * refused too: the opponent's join can still claim the row, and an empty room here
         * would keep them out of it.
         */
        console.warn(`[admit] refused room ${code}: staged match ${unread ? 'unreadable' : 'gone'}`);
        send({
          t: 'error',
          code: 'match_gone',
          message: isCompetitionRoomCode(code)
            ? 'That call is over. Check the competition page for your next match.'
            : unread
              ? 'Couldn’t load that match. Find a new one.'
              : 'That match was cancelled before it started.',
        });
        abandon();
        return;
      }
    }
    /**
     * THE PER-NETWORK HOSTING CAP (`MAX_HOSTED_PER_IP` says why, and why it is generous).
     * Only for a room THIS attempt created, and only AFTER the staged-pairing claim above: a
     * ranked room is never refused for somebody else's lobbies on the same school network.
     * The plain refusal every client renders — NOT `region_full`, which would tell them to try
     * another region, and the cap follows them there.
     */
    if (created && MAX_HOSTED_PER_IP > 0 && !r.staging()) {
      const hosting = hostedBy(rooms.values(), netKey, (x) => roomNet.get(x), (x) => x !== theRoom && x.countsTowardHostCap());
      if (hosting >= MAX_HOSTED_PER_IP) {
        console.warn(`[admit] refused room ${code}: network already hosting ${hosting}/${MAX_HOSTED_PER_IP}`);
        send({
          t: 'error',
          message: 'Too many rooms are open from your network right now. Close one you are not using and try again.',
        });
        abandon();
        return;
      }
    }
    /**
     * THE `'bb3d'` GATE — asked here, after the room's physics is knowable and before a seat
     * is spent on a client that cannot simulate it.
     *
     * After `applyPending`, because a matchmaker-staged room is `'3d'` by virtue of its
     * staged roster and reads `'2d'` until that roster has been claimed — gating before it
     * would let an old client into the one kind of room that must never contain one.
     *
     * `abandon()` on the way out for the same reason every other early return here calls it:
     * this attempt may have created the room, and a room nobody ever joined would otherwise
     * be counted against `MAX_ROOMS` for the life of the process.
     */
    if (!physicsAllowed(r.physics, coerceCaps(msg.caps)) || !runLengthAllowed(r.config.settings, coerceCaps(msg.caps))) {
      send({ t: 'error', message: BB3D_REFUSAL });
      abandon();
      return;
    }
    /**
     * THE IMPORTED-ROBOT GATE (docs/area/netcode.md, IMPORTED ROBOTS), in the same place and for
     * the same reason as the `'bb3d'` one above: after `applyPending`, so a staged ranked room
     * already reads as one. Two refusals, both from `importAdmission`: a joiner bringing an
     * imported robot into a room that may not field one (staged ranked, record) or that holds a
     * seat or watcher without the capability, and a joiner without the capability walking into a
     * room that already has an imported robot. The wire is read, not the sanitised player — what
     * the client SENT is the intent, and it does not depend on what `coerceSpec` kept.
     * `Room.add` asks the same question again for a mirror that was a message behind.
     */
    {
      const refusal = importAdmission(r.importState(), {
        imported: isImportedSpec(msg.player?.spec),
        sandbox: isSandboxSpec(msg.player?.spec),
        caps: coerceCaps(msg.caps),
        // two seats may not hold one robot id (its look is relayed and drawn by that id)
        id: importIdOf(msg.player?.spec),
      });
      if (refusal) {
        send(importErrorFrame(refusal)); // the host's "Not allowed" carries `code: 'imports_off'`
        abandon();
        return;
      }
    }
    let user: Awaited<ReturnType<typeof verifyAuthToken>> = null;
    if (msg.authToken) user = await verifyAuthToken(msg.authToken).catch(() => null);
    // the socket went away mid-join, or a concurrent frame already placed it — either
    // way nobody is going to occupy what this attempt claimed
    if (closed || room) {
      abandon();
      return;
    }
    /**
     * A STAGED ROOM SEATS ITS ROSTER AND NOBODY ELSE (a competition call or a ranked pairing).
     *
     * Nothing asked. A called match's code is on the public competition page, so anyone, signed
     * out included, could take a seat in it. A staged room starts only when the sockets connected
     * equal the roster (`maybeBeginRanked`, `onStrategyDeadline`), so one extra seat cancelled the
     * match at the deadline, and `competitionCallFailed` then forfeited an alliance or wrote a
     * no-show against a driver who was kept out of a full room. In a ranked room a second,
     * signed-out socket from one of the two players cancelled the pairing with nobody charged.
     *
     * After the token is read (the roster is keyed by verified user id) and after the claim has
     * settled, whichever join made it. `handleSeat` comes through here, so a watcher cannot step
     * into a seat either; watching and `rejoin` are other doors and are unchanged. A stranger whose
     * join created the room is refused the same way: a room that has claimed its match is not
     * abandonable, so it stays and waits out its own grace for the real drivers.
     * `dbEnabled` because without a database nothing is ever staged and such a code is a plain room.
     */
    if (dbEnabled && isStagedRoomCode(code)) {
      const claiming = stagedClaims.get(code);
      if (claiming) {
        await claiming;
        if (closed || room) {
          abandon();
          return;
        }
      }
      if (!r.stagedFor(user?.userId ?? '')) {
        const comp = isCompetitionRoomCode(code);
        if (rooms.get(code) !== theRoom) {
          // the join that made this room found no match behind the code and gave the room back;
          // it was told `match_gone`, and so is everyone who was waiting on its read
          send({
            t: 'error',
            code: 'match_gone',
            message: comp ? 'That call is over. Check the competition page for your next match.' : 'That match was cancelled before it started.',
          });
          return;
        }
        console.warn(`[admit] refused room ${code}: ${user ? 'not on the staged roster' : 'signed out at a staged room'}`);
        send({
          t: 'error',
          message:
            !user ? 'Sign in to join this match.'
            : comp ? 'This match is for the drivers it was called for. You can watch it from the competition page.'
            : 'This match is between other players.',
        });
        abandon();
        return;
      }
    }
    // MAINTENANCE: refuse new games while the window is biting. Enforced HERE, not
    // only in the client's start guard — the lockdown exists to protect a migration
    // mid-flight, and a guard anyone can skip by holding a stale tab is not one.
    // A room the matchmaker staged is exempt for the same reason it beats the
    // one-live-game guard: the server already committed those players to it.
    await refreshLockdown();
    if (!r.stagedFor(user?.userId ?? '')) {
      const refusal = await lockdownRefusal(user?.userId, 'match');
      if (closed || room) {
        abandon();
        return;
      }
      if (refusal) {
        send({ t: 'error', message: refusal });
        abandon();
        return;
      }
    }
    /**
     * SUSPENSION (0043) — the door a moderator's decision actually has to reach.
     *
     * HERE rather than only in the ranked queue, and unlike the maintenance window it has NO
     * staged-room exemption: a suspension is about this account playing with other people at
     * all, so the custom rooms are the point of it and a pairing the matchmaker happened to
     * stage is not a reason to let it through.
     *
     * A DATABASE READ ON THE JOIN PATH, deliberately, where maintenance is cached on a timer.
     * The two are different shapes: a lockdown window is one row every socket asks about, so
     * caching it costs nothing and staleness is measured against a window announced minutes
     * ahead. A suspension is per account, and the moment it matters most is the moment after
     * a moderator presses the button — a cached answer would let somebody keep joining rooms
     * for as long as the timer runs. A join is a rare event; this is one indexed read on it.
     */
    if (user) {
      const susp = await getSuspension(user.userId);
      if (closed) {
        abandon();
        return;
      }
      if (susp.until) {
        send({ t: 'error', message: suspensionMessage(susp) });
        abandon();
        return;
      }
    }
    /**
     * ONE ACCOUNT, ONE SEAT IN THIS ROOM — ASKED BEFORE `canJoin`, because the answer is
     * sometimes "you already have a seat here" and that outranks "the room is full".
     *
     * The single-game guard below compares room CODES, so it has never had an opinion about
     * the same person arriving at the SAME code twice (`other === code` reads as "this is
     * your room", which it is). Two tabs on one account therefore took two seats, and in a
     * 1v1 ranked room that is the entire room: capacity 2, both seats spent on one person,
     * and the real opponent refused at the door and charged a no-show for a match they were
     * standing outside of.
     *
     * THE SEAT IS TAKEN OVER RATHER THAN THE JOINER REFUSED, which is the same rule
     * `reattach` already applies to `rejoin` and for the same reason: the three ways to get
     * here are indistinguishable from the outside. A reload (the client id is gone with the
     * page, so `rejoin` is not available to them), a reconnect (`join` is re-sent on every
     * `onReopen`, and a partitioned socket outlives the client that gave up on it, so the
     * old seat can still read as connected), and a genuine second tab all arrive as one
     * authenticated `join` from an account that already holds a seat. Handing the seat to
     * the newest socket serves all three: the first two get their own seat back, and the
     * third gets the match while the tab it displaced is told so instead of being left on a
     * session that has been silently unplugged.
     *
     * Reclaiming keeps the HELD CLIENT ID, which is what `slotOf` and `robotOf` are keyed
     * by — so the returning player lands on their own roster slot and their own robot. That
     * is what makes refreshing during the ranked strategy window survivable; see the
     * matching seat-hold in `Room.detach`.
     */
    if (user) {
      const seat = r.seatFor(user.userId);
      if (seat) {
        // TRUSTED: `seatFor` matched a VERIFIED user id off the signed auth token, which
        // proves more than the seat secret does. See the note in `Room.reattach`.
        // the returning build's caps replace the seat's (an older build back in a room that
        // holds an imported robot is refused there, as the door above refuses a new one)
        const reclaim = r.reattach(seat, send, sendRaw, backlog, undefined, true, coerceCaps(msg.caps));
        // a room on a worker answers later; an in-process one answers now and keeps its timing
        const nc = reclaim instanceof Promise ? await reclaim : reclaim;
        if (nc !== null && (closed || room)) {
          // only reachable across that await: the socket went, or another frame seated it,
          // while the worker was answering. The seat goes back to its reconnect grace.
          r.detach(seat, nc, false);
          return;
        }
        if (nc !== null) {
          if (liveSockets.get(id) === mySock) liveSockets.delete(id);
          id = seat; // adopt the reclaimed identity on this socket
          liveSockets.set(id, mySock);
          room = r;
          conn = nc;
          markAuthed(user.userId);
          // the lock follows the seat: this room owns it again (registration is by user
          // id, so re-asserting it here is idempotent) — BUT ONLY IF THE ROOM HOLDS ONE. A
          // lobby seat never did, and writing it anyway left a lock nothing would release
          // (the lobby leave path has no lock to hand back), refusing the account every
          // other game for as long as the lobby existed.
          if (r.holdsLockFor(user.userId)) userRoom.set(user.userId, code);
          r.maybeStartRanked(); // they may have been the last one missing
          return;
        }
      }
    }
    /**
     * ONE LIVE GAME PER ACCOUNT, ACROSS MACHINES (see `remoteLiveConflict`).
     *
     * The local guard further down only knows this machine's rooms, so an account in a live
     * versus match hosted in another region was admitted here — the "live versus admitted to a
     * new solo record room" gap. The heartbeat is the server's own record and is cached for a
     * few seconds, so this is one shared read, not one per join. Same exemptions as the local
     * guard: a room the matchmaker staged for this account, and a solo record run of its own.
     * FAILS OPEN: a database that cannot answer must not lock everybody out of every room.
     */
    if (user && dbEnabled && !r.stagedFor(user.userId)) {
      const live = await liveRoomsByUser().catch(() => null);
      if (closed || room) {
        abandon();
        return;
      }
      if (live && remoteLiveConflict(live.get(user.userId), code, (c) => rooms.has(c), true)) {
        send({
          t: 'error',
          message: 'You already have a game in progress. Rejoin or leave it first.',
          code: 'active_game',
        });
        abandon();
        return;
      }
    }
    if (!r.canJoin()) {
      /**
       * ⚠️ "FULL OR MID-MATCH" IS TWO DIFFERENT ANSWERS, AND ONLY ONE OF THEM ENDS.
       *
       * One sentence covered both, so a client could do nothing with either. A full room is a
       * standing state somebody has to leave; a room mid-match (or in its strategy window) is
       * a room that WILL open again, on its own, in a couple of minutes — and in the Discord
       * activity that difference is the whole thing. A participant whose phone backgrounded
       * the iframe past `RECONNECT_GRACE_MS` (45 s) has no seat to reclaim any more, the
       * account-based reclaim above is `if (user)`-gated and nobody in an embed is signed in,
       * and the activity's room code is DETERMINISTIC — there is no other room to go to. The
       * generic sentence left them tapping JOIN and being refused with no idea it would ever
       * stop, until a host they may not have pressed "Back to lobby".
       *
       * `lobbySummary()` is the room's own answer to "what state are you in" and is already
       * what `GET /api/lobbies` reports, so the refusal and the lobby browser cannot drift.
       *
       * The code is what the activity retries on; `message` stays self-sufficient for every
       * build that predates it, as `region_full` and `active_game` already do.
       */
      const state = r.lobbySummary().state;
      const busy = state === 'match' || state === 'strategy';
      send({
        t: 'error',
        // FULL IS CODED TOO: a client that sees it watches the room instead (`Lobby`'s spectate
        // fallback). An older client ignores the code and reads the sentence, as before.
        code: busy ? ('in_progress' as const) : ('room_full' as const),
        message:
          busy ?
            'A match is already running in this room. You can join when it finishes.'
          : 'This room is full.',
      });
      abandon(); // don't leave an empty just-created room behind
      return;
    }
    /**
     * A RECORD RUN IS A LEADERBOARD SUBMISSION, so it wants the same confirmed email
     * address ranked does — and it is refused AT THE DOOR rather than at the end.
     * Dropping the row silently would be the cruel version: somebody drives a personal
     * best and only then learns it was never going to count.
     *
     * ONLY A SIGNED-IN JOINER CAN TRIP THIS. An anonymous one was never reaching the
     * board anyway (`persistMatch` keeps authed participants only), so refusing them
     * would take away a practice mode they are entitled to — and on a LAN server
     * nobody is authenticated at all, so the gate cannot reach one.
     *
     * Here rather than in `Room.startMatch`, beside the duo-record 'both drivers must
     * be signed in' guard it otherwise belongs with, because room.ts is bundled into
     * the browser worker that hosts a LAN game and may not import this module.
     * Off unless REQUIRE_VERIFIED_EMAIL=1 (server/auth.ts says why).
     */
    if (r.config.kind === 'record' && user) {
      const refusal = emailGateRefusal(user);
      if (refusal) {
        send({
          t: 'error',
          message:
            'Verify your email to save a record run. Enter the code we emailed you on your Profile page.',
          code: 'email_unverified',
        });
        abandon();
        return;
      }
    }
    // one live game per user: refuse a second game while one is in progress (they
    // rejoin/leave it from Home). Reconnects use `rejoin`, so this never blocks
    // returning to your OWN match.
    //
    // ONE EXCEPTION, and it is the whole point of the background queue: a room the
    // MATCHMAKER STAGED FOR THIS USER is not a second game they chose to start — it
    // is the match the server has already committed them to, and it is about to
    // cost them ELO. Get matched while a solo record run is still in flight and the
    // run's slot is held for the reconnect grace, so this guard would refuse the
    // ranked join and turn "matched out of a background queue" into an automatic
    // forfeit. The staged roster is the server's own record of who belongs here, so
    // it wins: release the stale slot and let them in. (The abandoned room finalizes
    // on its own grace; its `onUserInactive` is code-scoped, so it can't then clear
    // the lock this match takes out.)
    if (user && activeElsewhere(user.userId, code)) {
      if (r.stagedFor(user.userId)) {
        userRoom.delete(user.userId);
      } else if (releaseSoloRecordHold(user.userId)) {
        /* a solo run of their own was in the way; it is not any more — see below */
      } else {
        // CODED, because this is one of the few refusals a client can do something about:
        // the record launcher turns it into "go to that game" instead of a dead card. The
        // sentence stays self-sufficient for every build that predates the code.
        send({
          t: 'error',
          message: 'You already have a game in progress. Rejoin or leave it first.',
          code: 'active_game',
        });
        abandon();
        return;
      }
    }
    // a driver called to this match is seated whatever they brought (`admitCalled`); anyone else's robot has to fit
    let player = admitPlayer(msg.player, r.gameId);
    if (!player && user && r.stagedFor(user.userId)) {
      const fitted = calledFits.get(r) ?? new Map<string, RobotSpec>();
      calledFits.set(r, fitted);
      player = admitCalled(msg.player, r.gameId, fitted, user.userId);
    }
    if (!player) {
      send({ t: 'error', code: ROBOT_REFUSED_CODE, message: ROBOT_UNFIT });
      abandon();
      return;
    }
    const client: Client = {
      id,
      send,
      sendRaw,
      backlog,
      // NEVER trust the wire spec: sanitize the whole player to legal ranges
      // before it lands on the roster (a spoofed devtools spec is clamped here).
      // ⚠️ WITH THE ROOM'S GAME, not the joiner's claim. A matchmaker-staged room's game
      // comes from `applyPending`, and the client joins it with NO config — so `cfg.game`
      // read 'decode', and a BIOBUZZ driver's spec was coerced as a DECODE one on the way
      // in: `bbMech` dropped and the mounts reset, i.e. a default robot in every ranked
      // BIOBUZZ match. For a custom room the two agree (a mismatched joiner is refused above).
      player: { ...player, clientId: id },
      connected: true,
      disconnectAt: 0,
      // protocol capabilities this client build understands (mixed-version safe:
      // the room only opens the strategy window if EVERY member supports it)
      caps: coerceCaps(msg.caps),
      // release channel: alpha rooms are segregated + never persisted (in-dev)
      channel: typeof msg.channel === 'string' ? msg.channel : undefined,
      // who pays for this seat's imported-robot visuals: its account, else its address, hashed
      budgetKey: visualSourceKey(user ? `u:${user.userId}` : `ip:${clientNetwork(req)}`),
      // `'rooms3'`: a fresh join lands where the open seats are (`Room.add`)
      ...(msg.anySide === true ? { anySide: true } : {}),
    };
    if (user) {
      client.userId = user.userId;
      // THE DISPLAY NAME IS `profiles.handle`, NEVER `user.handle`. The latter is the
      // JWT `name` claim — i.e. whatever the account was called at the identity provider
      // ("syun gin" off a Google sign-up) — and its ONLY legitimate job is SEEDING the
      // profile row on first insert (`ensureProfile`). Renaming yourself in Profile
      // settings writes the column and never touches the token, so trusting the claim
      // put the stale provider name on the roster of every lobby while the friends list
      // beside it (which joins `profiles`) showed the real one. `profiles.handle` is also
      // the MODERATED value — `POST /api/user/handle` length-bounds it and runs
      // `moderateName` — which is the property `room.ts` already assumes of this field.
      client.player.name = coerceName(user.handle, 'Player');
      // ONE READ FOR NAME + BADGES, resolved once at join rather than per broadcast. A
      // lapse mid-match therefore keeps the badge until the next join, which is the right
      // trade: the alternative is a database read on every roster frame. `getProfile`
      // carries the handle, the supporter predicate, the staff role AND this account's
      // earned cosmetic unlocks, so this is the same single query the supporter lookup
      // already cost.
      // Never fatal — a DB hiccup costs a badge, not a join.
      if (dbEnabled) {
        const p = await getProfile(user.userId).catch(() => null);
        if (p?.handle) client.player.name = coerceName(p.handle, client.player.name);
        if (p?.supporter) client.player.supporter = true;
        if (p?.role) client.player.role = p.role;
        // the worn badges and their counters (0048), on the same server-authored terms
        if (p?.badges?.length) client.player.badges = p.badges;
        client.earnedCosmetics = p?.cosmetics ?? [];
      }
      markAuthed(user.userId);
    }
    // ENTITLEMENT STRIP (docs/cosmetics-plan.md §3.3), AFTER the badge fields above are
    // known and AFTER `admitPlayer` above only shape-clamped the spec (`coerceSpec`
    // never checks entitlement — see its header) — a hand-edited or spoofed join can ask
    // for any allowlisted key, gold chassis included, and an anonymous guest owns nothing
    // at all. Never runs over replay re-simulation or `createWorld`, neither of which
    // reaches this handler.
    client.player.spec = stripUnentitledCosmetics(
      client.player.spec,
      !!client.player.supporter,
      client.earnedCosmetics ?? [],
    );
    // LAST GAP: the supporter lookup above is another await, and a socket that went away
    // inside it would be added to a room that will never hear its close (detach finds no
    // client and returns before `onEmpty`). Nothing may await between here and `add`.
    // `room` IS TAKEN HERE, IN THE SAME STEP AS THE SEAT, and asked about as after every other await: a
    // socket that was given a role in the meantime keeps that one, and a seat always has its socket.
    if (closed || room) {
      abandon();
      return;
    }
    // THE ROOM THIS JOIN FOUND MAY BE GONE: another player's join opened it and was refused, or it emptied.
    // A seat in it could not be reached by its code, so the join is made again on whatever the code names now.
    if (rooms.get(code) !== theRoom) return joinRoom(msg);
    room = r;
    room.add(client);
    conn = client.conn ?? 0; // remember which socket-generation owns our slot
    room.maybeStartRanked(); // no-op unless a staged ranked room is now fully present
    // A CHALLENGE IS SPENT THE MOMENT ITS RECIPIENT JOINS THE ROOM IT NAMED. Scoped to the joiner
    // AS RECIPIENT, not to the room code: the host re-joining after a reconnect must not delete
    // an invite nobody has answered yet, and one friend joining a lobby must not clear the
    // others' invites to it. The accepting client dismisses its own copy too (`onJoinInvite`),
    // but every older client does not, which is how an accepted challenge outlived its match.
    // Fire-and-forget, after `add` per the no-await rule above; a miss leaves the row to its TTL.
    if (dbEnabled && client.userId) void clearRoomInvitesTo(code, client.userId).catch(() => {});
  };

  /** joins this socket has under way: until they end, it may not also queue, watch or rejoin */
  let joining = 0;
  const enterRoom = (msg: Extract<ClientMsg, { t: 'join' }>, sorry: string): void => {
    joining++;
    void joinRoom(msg)
      .catch((e) => {
        console.error(`[server] join error from ${id}:`, e);
        // A join that throws used to answer nothing at all, and every waiting screen waits
        // for an answer: a ranked client sat on "Match found" with nothing coming.
        if (!room && !closed) send({ t: 'error', message: sorry });
      })
      .finally(() => joining--);
  };

  /** attach this socket to a live room as a watcher (the `spectate` message, once any gate has passed) */
  const attachSpectator = (msg: Extract<ClientMsg, { t: 'spectate' }>): void => {
    if (room) return;
    // (a LOBBY may be watched: the import-visuals relay serves watchers of a room that has not
    // started, so `Room.hasWorld` is deliberately not a gate here — the per-network cap below is)
    const r = typeof msg.room === 'string' ? rooms.get(msg.room.toLowerCase()) : undefined;
    if (!r) {
      send({ t: 'error', message: 'That match is no longer live.' });
      return;
    }
    // ADMISSION CONTROL FOR WATCHERS. A spectator costs the same 30 Hz snapshot stream
    // a driver does and passes none of the checks a driver does — no room cap (the room
    // already exists), no roster slot, no sign-in — so the two caps are the only thing
    // between a shared match link and an unbounded broadcast. Per-room first, because
    // one popular match is the realistic shape; machine-wide as well, because
    // `MAX_ROOMS` bounds rooms, not audiences, and the sum is what the event loop pays.
    //
    // NOT `region_full`: that code tells the client to try a different region, which is
    // exactly wrong here — the room is on THIS machine and exists nowhere else. This is
    // the plain-message refusal every client since the first build already renders.
    if (isCustomRoom(r) && r.spectatorCount() >= MAX_SPECTATORS_CUSTOM) {
      send({ t: 'error', message: WATCHERS_FULL, code: 'spectators_full' });
      return;
    }
    if (
      r.spectatorCount() >= MAX_SPECTATORS_PER_ROOM ||
      spectatorTotal >= MAX_SPECTATORS ||
      (MAX_SPECTATORS_PER_IP > 0 && (spectatorsByNet.get(netKey) ?? 0) >= MAX_SPECTATORS_PER_IP)
    ) {
      send({ t: 'error', message: 'This match already has as many spectators as it can carry. Try again in a moment.' });
      return;
    }
    // A WATCHER STEPS THE WORLD TOO. A spectator session has no robot to predict, but it
    // still advances the world between snapshots off the authoritative commands (see
    // `stepServer`'s spectator arm), so a build that cannot run this room's physics cannot
    // watch it either — and the honest answer is the same sentence a driver gets.
    if (!physicsAllowed(r.physics, coerceCaps(msg.caps)) || !runLengthAllowed(r.config.settings, coerceCaps(msg.caps))) {
      send({ t: 'error', message: BB3D_REFUSAL });
      return;
    }
    // ...and the same for a watcher of a room that holds an imported robot: it steps that robot too
    {
      const refusal = importAdmission(r.importState(), { imported: false, caps: coerceCaps(msg.caps) });
      if (refusal) {
        send(importErrorFrame(refusal));
        return;
      }
    }
    const addressKey = visualSourceKey(`ip:${clientNetwork(req)}`);
    const spec = {
      id,
      send,
      sendRaw,
      backlog,
      // a watcher is named on a custom room's lobby (`roster.watchers`): what it typed, or Guest
      player: { ...sanitizePlayer(undefined, r.config.game), name: coerceName(msg.name, 'Guest'), clientId: id },
      connected: true,
      disconnectAt: 0,
      caps: coerceCaps(msg.caps),
      // a watcher only downloads visuals: its serve window is its address's
      budgetKey: addressKey,
      claimsAccount: typeof msg.authToken === 'string' && !!msg.authToken,
    };
    room = r; // route this socket's close → r.detach (drops the spectator)
    // HIDDEN OBSERVER: an admin may watch without moving the spectator count.
    // The flag is NEVER taken from the message — `hidden: true` off the wire
    // would let anyone make themselves invisible. It is set only after this
    // server verifies the JWT and finds the subject in ADMIN_USER_IDS. Attach
    // immediately either way so a slow/failed verify never costs the admin the
    // start of the match; the count is corrected the moment it resolves.
    if (typeof msg.authToken === 'string' && msg.authToken) {
      const watcherId = id;
      let verified = false;
      void verifyAuthToken(msg.authToken)
        .then((u) => {
          if (!u) return;
          // A SIGNED-IN WATCHER PAYS BY ACCOUNT (`'imports2'`): its look-serve window moves off the
          // address it attached with, and so does the get gate below. Only from a VERIFIED token.
          r.rekeyWatcher(watcherId, visualSourceKey(`u:${u.userId}`));
          if (room === r && id === watcherId) watcherUserId = u.userId;
          verified = true;
          if (ADMIN_IDS.has(u.userId)) r.hideSpectator(watcherId);
        })
        .catch(() => {})
        .then(() => {
          if (!verified) r.rekeyWatcher(watcherId, addressKey); // a guest after all, bans included
        });
    }
    spectating = true;
    spectatorTotal++;
    spectatingNet = true;
    spectatorsByNet.set(netKey, (spectatorsByNet.get(netKey) ?? 0) + 1);
    const key = r.addSpectator(spec);
    if (typeof key === 'number') conn = key; // a room on a worker: what this socket's detach carries
  };

  /** this socket stops counting as a watcher (its spectator seat was given up on purpose) */
  const leaveWatching = (): void => {
    if (spectating) {
      spectating = false;
      spectatorTotal = Math.max(0, spectatorTotal - 1);
    }
    if (spectatingNet) {
      spectatingNet = false;
      const left = (spectatorsByNet.get(netKey) ?? 1) - 1;
      if (left <= 0) spectatorsByNet.delete(netKey);
      else spectatorsByNet.set(netKey, left);
    }
  };

  /**
   * MOVE THIS SOCKET BETWEEN A SEAT AND THE WATCHERS (`'rooms3'`, docs/rooms-redesign.md).
   *
   * It used to be a reconnect: drop the socket, dial again, take a new client id, and land 350-660
   * ms later on a lobby that had flashed. Now it is the two existing doors on the SAME socket,
   * composed: leave the role this socket holds (`detach`, a lobby leave, which a room on a worker
   * receives as an ordinary posted op), then go through `attachSpectator` or `joinRoom` exactly as a
   * fresh socket would, every check included (capacity and sides, the one-game lock, the 3D and
   * import gates, the watcher caps). The client id is this socket's and does not change.
   *
   * Lobby only: a match in progress keeps its seats and its audience. The cap that would refuse
   * the new role is asked BEFORE the old one is given up, so the common refusal leaves the player
   * where they were; one that still lands after (somebody took the last seat in the same instant)
   * is the door's own `error`, and the socket is roomless, so the client asks the opposite door.
   */
  const handleSeat = (msg: Extract<ClientMsg, { t: 'seat' }>): void => {
    const r = room;
    if (!r || rejoining) return;
    const state = r.lobbySummary().state;
    if (state !== 'lobby' && state !== 'full') {
      send({ t: 'error', message: 'Seats change between matches.' });
      return;
    }
    if (msg.to === 'watch') {
      if (spectating) return;
      if (!isCustomRoom(r)) {
        send({ t: 'error', message: 'This room can’t be watched from a seat.' });
        return;
      }
      if (r.spectatorCount() >= MAX_SPECTATORS_CUSTOM) {
        send({ t: 'error', message: WATCHERS_FULL, code: 'spectators_full' });
        return;
      }
      r.detach(id, conn || undefined, true);
      room = null;
      conn = 0;
      attachSpectator({ t: 'spectate', room: r.code, caps: msg.caps, authToken: msg.authToken, name: msg.name });
      return;
    }
    if (msg.to !== 'red' && msg.to !== 'blue') return;
    if (!spectating) return; // a seated driver changes side with `update`, where the room's rules are
    if (!r.canJoin()) {
      send({ t: 'error', message: 'This room is full.', code: 'room_full' });
      return;
    }
    const code = r.code;
    r.detach(id, conn || undefined, true);
    leaveWatching();
    room = null;
    conn = 0;
    const player = { ...((msg.player ?? {}) as Omit<LobbyPlayer, 'clientId'>), alliance: msg.to };
    enterRoom({ t: 'join', room: code, player, config: msg.config, authToken: msg.authToken, caps: msg.caps, channel: msg.channel, group: msg.group }, 'Couldn’t take that seat. Try again.');
  };

  // inbound rate bucket for this socket — see MSG_RATE_LIMIT
  let msgWindow = 0;
  let msgCount = 0;
  let flooding = false;
  ws.on('message', (data: unknown) => {
    if (flooding) return; // closed below, and still sending
    // RATE LIMIT FIRST, before `String(data)` and the parse — the point is to not pay for
    // a flood, and both of those are the cost being defended against.
    const now = Date.now();
    if (now - msgWindow >= 1000) {
      msgWindow = now;
      msgCount = 0;
    }
    msgCount++;
    if (msgCount > MSG_RATE_LIMIT) {
      if (msgCount > MSG_RATE_KILL) {
        console.warn(`[rate] closing ${id}: ${msgCount} messages in one second`);
        flooding = true;
        ws.close(1008, 'rate');
        setTimeout(() => ws.terminate(), 1000).unref(); // a close waits for the other side to answer it
      }
      return;
    }
    let msg;
    try {
      msg = decodeClientMsg(String(data));
    } catch {
      return; // ignore malformed frames
    }
    // a person did something (timers send `ping` and `input` whether anyone is there or not)
    if (msg.t !== 'ping' && msg.t !== 'input') saidAt = now;
    if (msg.t === 'lanHost') lanHosting = true;
    else if (msg.t === 'lanStopHosting') lanHosting = false;
    // never let a bad message take down the process (and every other room)
    try {
      if (msg.t === 'ping') {
        // latency probe — echo the client's timestamp straight back so it can
        // measure RTT for the connection-quality HUD (answered in lobby OR match)
        send({ t: 'pong', ts: msg.ts });
        return;
      }
      if (msg.t === 'lanHost' || msg.t === 'lanStopHosting' || msg.t === 'lanJoin' || msg.t === 'lanSignal') {
        void handleLanSignal(msg).catch((e) => console.error(`[server] lan signal error from ${id}:`, e));
        return;
      }
      if (msg.t === 'join') {
        if (room) return; // already in a room on this connection
        enterRoom(msg, 'Couldn’t join that room. Try again.');
      } else if (msg.t === 'spectate') {
        if (room || joining) return;
        /* A CLOSED SITE CLOSES WATCHING TOO. Asked only while a site lockdown is armed, so the
           common path stays synchronous. */
        if (currentLockdown().active && currentLockdown().scope === 'site') {
          const m = msg;
          void (async () => {
            const u = await verifyAuthToken(m.authToken).catch(() => null);
            const refusal = await lockdownRefusal(u?.userId, 'site');
            if (closed || room || joining) return;
            if (refusal) send({ t: 'error', message: refusal });
            else attachSpectator(m);
          })();
          return;
        }
        attachSpectator(msg);
      } else if (msg.t === 'seat') {
        handleSeat(msg);
      } else if (msg.t === 'rejoin') {
        if (room || rejoining || joining) return;
        if (typeof msg.room !== 'string') return send({ t: 'rejoined', ok: false });
        const r = rooms.get(msg.room.toLowerCase());
        // THE THIRD DOOR. A seat in a `'3d'` room can only have been taken by a client that
        // passed the gate on `join`, so this refuses almost nothing — but it refuses it with
        // the sentence that explains it, instead of a bare `rejoined: ok=false` that reads as
        // "your slot expired".
        if (r && (!physicsAllowed(r.physics, coerceCaps(msg.caps)) || !runLengthAllowed(r.config.settings, coerceCaps(msg.caps)))) {
          send({ t: 'error', message: BB3D_REFUSAL });
          return;
        }
        // ...and the fourth: a seat held in a room that has an imported robot, taken back by a
        // build that cannot play it (a tab reloaded onto an older version across a deploy)
        if (r) {
          const refusal = importAdmission(r.importState(), { imported: false, caps: coerceCaps(msg.caps) });
          if (refusal) {
            send({ t: 'error', message: refusal });
            return;
          }
        }
        // hand over EVERY sender, not just `send` — see the note in `Room.reattach`
        // the returning build's caps replace the seat's (`Room.reattach`)
        const res = r ? r.reattach(msg.clientId, send, sendRaw, backlog, msg.seatToken, false, coerceCaps(msg.caps), msg.lobby === true, visualSourceKey(`ip:${clientNetwork(req)}`)) : null;
        const clientId = msg.clientId;
        const authToken = msg.authToken;
        const settle = (nc: number | null): void => {
          if (r && nc !== null) {
            if (closed || room) {
              // only reachable when a worker answered — see the reclaim in `joinRoom`
              r.detach(clientId, nc, false);
              return;
            }
            if (liveSockets.get(id) === mySock) liveSockets.delete(id);
            id = clientId; // adopt the reclaimed identity on this socket
            liveSockets.set(id, mySock);
            room = r;
            conn = nc; // this socket now owns the slot (supersedes the dropped one)
            // a lobby return is signed in again, as `join` makes it, but only as the seat's own
            // account; asked after the handover, so the seat is never held open on the token
            if (authToken) {
              void verifyAuthToken(authToken)
                .catch(() => null)
                .then((u) => {
                  if (u && !closed && room === r && r.seatFor(u.userId) === clientId) markAuthed(u.userId);
                });
            }
          } else {
            send({ t: 'rejoined', ok: false });
          }
        };
        // a room on a worker answers later, and a second `rejoin` in the meantime must not race
        // the first for the same seat; an in-process room answers now, exactly as before
        if (res instanceof Promise) {
          rejoining = true;
          void res.then((nc) => {
            rejoining = false;
            settle(nc);
          });
        } else settle(res);
      } else if (msg.t === 'abandon') {
        /**
         * ABANDON A HELD SLOT FROM OUTSIDE THE ROOM. One frame, no reply: the client has
         * already left as far as it is concerned, and the only thing left is to stop the
         * server holding a lock on its behalf for the rest of the reconnect grace.
         *
         * ⚠️ THE CLIENT ID WAS NEVER A SECRET, AND THIS COMMENT USED TO SAY IT WAS.
         *
         * `broadcastRoster` puts every driver's id on the wire, `broadcast` fans it out to
         * spectators as well, and `spectate` needs no account and no invitation — so anyone
         * who could watch a match could read the ids out of the first roster frame and boot
         * its drivers one frame at a time. The credential is now the SEAT TOKEN, which is
         * sent only to its owner and appears in no broadcast (`Room.seatOwner`).
         *
         * Still no reply, for the original reason: answering nothing keeps it from being a
         * probe for which rooms and which seats exist.
         */
        rooms.get(String(msg.room).toLowerCase())?.abandonSlot(msg.clientId, msg.seatToken);
      } else if (msg.t === 'reportScore') {
        /**
         * A MISSCORE claim from this room. No target to resolve — see the protocol note —
         * so the only questions are who filed it and which match they were looking at.
         *
         * Answered `ok` unconditionally, like a player report and for the same reason: a
         * duplicate and a signed-out filer must be indistinguishable from a filed claim, or
         * the button becomes a probe. Unlike a player report it charges NOTHING on arrival:
         * an unreviewed claim about arithmetic is evidence of nothing until a moderator has
         * opened the replay, and the only standing that ever moves for it is the SMITE that
         * follows a rejection.
         */
        const detail = typeof msg.detail === 'string' ? msg.detail.slice(0, REPORT_DETAIL_MAX).trim() : '';
        const fileScore = (sc: Awaited<ReturnType<RoomHandle['resolveScoreReport']>>): void => {
          // one row per reporter per match reaches the database (`Room.claimReportSlot`)
          if (sc && detail && dbEnabled && room!.claimReportSlot(`score|${sc.reporterId}|${sc.matchId ?? ''}`)) {
            void submitScoreReport({
              reporterId: sc.reporterId,
              matchId: sc.matchId,
              roomCode: sc.roomCode,
              game: room!.gameId,
              detail,
            }).catch((e) => console.error('[report] score report failed:', e));
          }
        };
        // a room on a worker resolves the filer later; the reply below never waits for it
        const sc = room ? room.resolveScoreReport(id) : null;
        if (sc instanceof Promise) void sc.then(fileScore);
        else fileScore(sc);
        send({ t: 'reported', ok: true });
      } else if (msg.t === 'report') {
        /**
         * A player reporting another driver in their room. The ROOM resolves the robot id
         * onto an account (see `Room.resolveReport`) — this handler never sees a user id
         * from the client, so a crafted message cannot report an arbitrary person.
         *
         * Always answered `ok`, including when nothing was written: a duplicate, an
         * anonymous target and an unknown robot are all indistinguishable to the reporter
         * by design. Telling them apart would turn the button into a probe for who is
         * signed in and who has already been reported.
         */
        const m = msg;
        const fileReport = (r: Awaited<ReturnType<RoomHandle['resolveReport']>>): void => {
          if (!r || !dbEnabled || !isReportReason(m.reason)) return;
          // one row per (reporter, target, reason) per room reaches the database — the key the
          // table's unique index would have dropped the repeat on anyway (`Room.claimReportSlot`)
          if (!room!.claimReportSlot(`player|${r.reporterId}|${r.reportedId}|${m.reason}`)) return;
          const said = typeof m.detail === 'string' ? m.detail.slice(0, REPORT_DETAIL_MAX) : null;
          void submitReport({
            reportedId: r.reportedId,
            reporterId: r.reporterId,
            reason: m.reason,
            // a LOOK is never stored, so its report names the robot (`'imports2'`): the room says which
            // one (`resolveReport`), never the client, and the note leads with it
            detail: m.reason === 'look' && r.robot ? lookReportDetail(r.robot, said ?? '') : said,
            roomCode: room!.code,
            game: room!.gameId,
          })
            .then((fresh) => {
              // A NEW report (not a duplicate) nudges the reported player's standing. It is
              // the weakest evidence in the system — one person's opinion, filed in a temper
              // as often as not — so it moves the number a little, never restricts anything,
              // and is capped per match inside `applyStandingEvent`. What it is really for is
              // SURFACING someone to a moderator; the moderator upholding it is what bites.
              if (!fresh) return;
              return distinctReporters(r.reportedId, room!.code).then((count) =>
                chargeStanding(r.reportedId, 'report', {
                  game: room!.gameId,
                  roomCode: room!.code,
                  count,
                }),
              );
            })
            .catch((e) => console.error('[report] write failed:', e));
        };
        // as for a score report: a room on a worker resolves the target later
        const found = room && isReportReason(msg.reason) ? room.resolveReport(id, msg.robotId) : null;
        if (found instanceof Promise) void found.then(fileReport);
        else fileReport(found);
        send({ t: 'reported', ok: true });
      } else if (msg.t === 'queue') {
        if (room || joining) return; // already in a room/match, or on the way into one
        // a mode the matchmaker has no pool for used to throw inside `enqueue` AFTER it had
        // already evicted this account's other queue entries, leaving a silent dead search
        if (!isQueueMode(msg.mode)) {
          send({ t: 'error', message: 'Couldn’t join the queue. Refresh the page and try again.' });
          return;
        }
        /**
         * THE FOURTH DOOR, and the only one that refuses before a room exists.
         *
         * Every matchmade BIOBUZZ room is staged `'3d'` (the server decides — see
         * `stagedPhysics` in matchmaking.ts and `Room.physics`), so a client that cannot step
         * it must be turned away HERE rather than at the door of the room it is about to be
         * paired into. Refusing at the door instead would cancel a staged pairing and charge
         * three other people for a dodge that was a version skew.
         *
         * ⚠️ BIOBUZZ IS PUBLIC ON THE STABLE CHANNEL, so this refusal is not a corner case:
         * every production client built before the `'bb3d'` cap existed hits it, for every
         * BIOBUZZ queue, until it reloads. That makes DEPLOY ORDER part of the feature — ship
         * and verify the CLIENT (Vercel) before the server (Fly) — and a tab held open across
         * the deploy stays refused until the version gate reloads it.
         *
         * Asked of the GAME MODULE (`serverPhysics`) rather than by naming BIOBUZZ, so a third
         * game that gains a 3D solve is gated the day it declares one.
         */
        if (
          serverPhysics(simModuleFor(coerceGameId(msg.game))) === '3d' &&
          !physicsAllowed('3d', coerceCaps(msg.caps))
        ) {
          send({ t: 'error', message: BB3D_REFUSAL });
          return;
        }
        /**
         * THE FIFTH DOOR: RANKED USES A STANDARD ROBOT, and it is refused HERE for the reason the
         * BIOBUZZ one above is — before a pairing exists. Refusing at the staged room's door
         * instead would cancel a pairing and charge the other players for it. Read off what the
         * client SENT (`msg.player.spec`), not the sanitised spec, so it holds whatever
         * `coerceSpec` keeps. This one door covers the open pool, a rated challenge and a ranked
         * 2v2 party alike: they are all this message. (A record run is a `join`, gated above.)
         */
        if (isImportedSpec(msg.player?.spec)) {
          send({ t: 'error', message: IMPORT_REFUSED_RANKED });
          return;
        }
        if (isSandboxSpec(msg.player?.spec)) {
          send({ t: 'error', message: SANDBOX_REFUSED_RANKED });
          return;
        }
        const gen = ++queueGen;
        /** has this queue attempt been overtaken — cancelled, closed, re-issued, or already
         *  seated in a room or joining one — while one of its awaits was outstanding? */
        const stale = (): boolean => closed || room !== null || joining > 0 || gen !== queueGen;
        /** a queue step that THREW (a database error mid-chain). It used to surface only as an
         *  unhandledRejection line while the player sat on a search that did not exist. */
        const queueFailed = (e: unknown): void => {
          console.error(`[server] queue attempt from ${id} failed:`, e);
          if (!stale()) send({ t: 'error', message: 'Couldn’t join the queue. Try again in a moment.' });
        };
        // ranked REQUIRES a verified account (ELO/leaderboard only make sense with
        // an identity). Anonymous players can still use custom rooms, just not
        // ranked. Verify the JWT, then enqueue; on a match the matchmaker sets our
        // `room` so subsequent input routes there.
        verifyAuthToken(msg.authToken).then(async (u) => {
          if (stale()) return;
          if (!u) {
            send({ t: 'error', message: 'Sign in to play ranked.' });
            return;
          }
          /**
           * ...AND THE ADDRESS BEHIND THAT ACCOUNT IS CONFIRMED.
           *
           * Ranked is the one mode where an account is not just a name on a board: it
           * carries a rating other people are measured against, and a throwaway address
           * is what makes a fresh one free. Casual rooms, free drive and practice PLAY
           * stay open to anyone signed in or not — this is the narrowest gate that
           * makes a smurf cost something.
           *
           * Refused HERE, at the same door as the sign-in check, for the reason that
           * door exists: refusing after the matchmaker has staged a pairing would
           * charge three other people for it. Off unless REQUIRE_VERIFIED_EMAIL=1
           * (server/auth.ts says why).
           */
          {
            const refusal = emailGateRefusal(u);
            if (refusal) {
              send({ t: 'error', message: refusal, code: 'email_unverified' });
              return;
            }
          }
          {
            const locked = await lockdownRefusal(u.userId, 'match');
            if (stale()) return;
            if (locked) {
              send({ t: 'error', message: locked });
              return;
            }
          }
          /**
           * ALREADY IN A RANKED MATCH THAT IS LOADING IN — its own refusal, and its own
           * sentence.
           *
           * `Room.applyPending` takes the single-game lock the moment a pairing is staged,
           * so the generic guard below would already catch this. It is called out first
           * because the two states are not the same thing to the person reading the
           * message: "rejoin or leave it first" describes a game they can go back to, and
           * a staged match that has not started is not that — there is nothing to rejoin
           * and leaving it costs standing. Saying so plainly is the difference between a
           * player waiting out the twenty seconds and a player pressing FIND MATCH again.
           *
           * It is also the backstop that does not depend on the lock: a room is staged
           * for this user, and that is checked directly.
           */
          if (stagedElsewhere(u.userId)) {
            send({ t: 'error', message: 'You’re already in a ranked match. Go back and load into it.' });
            return;
          }
          // one live game per user: can't queue ranked while another game is live
          if (activeElsewhere(u.userId, '')) {
            send({ t: 'error', message: 'You already have a game in progress. Rejoin or leave it first.' });
            return;
          }
          // ...and in a live match on ANOTHER machine: the matchmaker lives on one region and
          // a custom game or record run is usually somewhere else, so the line above cannot see
          // it. Fails open, like the join-path twin of this check.
          if (dbEnabled) {
            const live = await liveRoomsByUser().catch(() => null);
            if (stale()) return;
            if (live && remoteLiveConflict(live.get(u.userId), '', (c) => rooms.has(c), false)) {
              send({ t: 'error', message: 'You already have a game in progress. Rejoin or leave it first.' });
              return;
            }
          }
          markAuthed(u.userId);
          const enqueueNow = (): void => {
          if (stale()) return;
          void verifyParty(u.userId, msg).then(async (party) => {
            if (stale()) return;
            if (party === 'bad-token') {
              // Never silently fall back to the OPEN queue here. The player asked
              // to play one specific person; quietly matching them against a
              // stranger for rating is worse than saying it didn't work.
              send({ t: 'error', message: 'That challenge expired. Send a new one.' });
              return;
            }
            // Same rule as the join path above: the roster name is `profiles.handle`,
            // not the JWT `name` claim. It matters more here, because the ranked client
            // does not even send a real one — `Matchmaking.tsx` sends the ROBOT's
            // `teamName` — so this read is the only thing that can name the player.
            //
            // ...AND A SUSPENDED ACCOUNT DOES NOT QUEUE (0043). It rides along with the
            // profile read rather than taking a round trip of its own — the two are the same
            // row — and it is refused HERE rather than at the room door the pairing will
            // reach, for the reason the sign-in check is here: a refusal after the matchmaker
            // has staged a match charges three other people for it.
            const [prof, susp] = await Promise.all([
              dbEnabled ? getProfile(u.userId).catch(() => null) : Promise.resolve(null),
              getSuspension(u.userId).catch(() => ({ until: null, reason: null })),
            ]);
            if (stale()) return;
            if (susp.until) {
              send({ t: 'error', message: suspensionMessage(susp) });
              return;
            }
            // LAST GAP, and the one that matters: nothing may await between here and
            // `enqueue`, or the entry outlives the cancel that was meant to stop it.
            if (stale()) return;
            // sanitize the ranked player's spec/assists too (same clamp as join), THEN the
            // same entitlement strip (docs/cosmetics-plan.md §3.3) — this spec is what the
            // roster's strategy-window build preview shows to teammates and opponents
            // BEFORE this player's own `join` lands on the staged room, so an unstripped
            // one would leak an unentitled cosmetic there even though the later join would
            // have corrected it. `prof` (fetched above) carries supporter + earned in one
            // query, same as the join path.
            const queuedPlayer = admitPlayer(msg.player, coerceGameId(msg.game));
            // refused before a pairing exists, like the doors above
            if (!queuedPlayer) {
              send({ t: 'error', code: ROBOT_REFUSED_CODE, message: ROBOT_UNFIT });
              return;
            }
            // neither kind reaches the pool: refused above, and dropped here as the backstop
            queuedPlayer.spec = stripUnranked(stripUnentitledCosmetics(
              queuedPlayer.spec,
              !!prof?.supporter,
              prof?.cosmetics ?? [],
            ));
            matchmaker.enqueue({
            id,
            send,
            player: {
              ...queuedPlayer,
              name: coerceName(prof?.handle || u.handle, queuedPlayer.name),
            },
            userId: u.userId,
            mode: msg.mode,
            // the client's home region (Fly's x-region for its connection) + measured
            // access latency; the matchmaker estimates cross-region ping from these to
            // pick a fair host. Prefer the client's own measurement; if it failed
            // (empty — a cold satellite Anycast-fell-back to the warm primary), use the
            // SERVER-OBSERVED source region from fly-replay-src before defaulting to
            // THIS instance's region (iad) — otherwise every unprobed player lands on
            // iad and every match hosts one-sided.
            homeRegion: coerceHomeRegion(msg.homeRegion) || edgeRegion || REGION,
            // BOUNDED (`coerceAccessMs`): it steers the host pick, and an unbounded value let one
            // player pin every match they were in to their own region
            accessMs: coerceAccessMs(msg.accessMs),
            noWiden: msg.noWiden ?? false,
            caps: coerceCaps(msg.caps),
            // segregate the queue by GAME (a CR queuer never pairs into a DECODE room)
            game: coerceGameId(msg.game),
            channel: typeof msg.channel === 'string' ? msg.channel : undefined,
            // segregate the pool by build too (two builds never share a match)
            build: typeof msg.build === 'string' ? msg.build : undefined,
            // "play a friend": only ever the VERIFIED token (see verifyParty) —
            // never the raw one off the wire
            party: party?.token,
            partySize: party ? PARTY_SIZE : undefined,
            enqueuedAt: 0, // stamped by enqueue()
            expandBumps: 0,
            onRoom: (r) => {
              room = r; // dev/no-DB local fallback only
            },
            });
          }).catch(queueFailed);
          };
          // ACCOUNT STANDING gate — checked HERE rather than in the matchmaker, because a
          // locked player must never enter the pool at all. Refusing them at PAIRING time
          // would mean the other players had already been staged and would have to be
          // requeued, which costs the wrong people their minutes. Fails OPEN (see
          // `rankedLock`): a database that cannot answer must not lock everybody out.
          void rankedLock(u.userId).then((lock) => {
            if (stale()) return;
            if (!lock) {
              enqueueNow();
              return;
            }
            const tier = tierOf(lock.score);
            if (coerceCaps(msg.caps).includes('standing')) {
              // a lock is a state with a CLOCK, so the client is sent the deadline and
              // counts it down itself rather than being handed a sentence that is wrong
              // thirty seconds later
              send({ t: 'standingLock', until: lock.until, score: lock.score, tier: tier.key });
            } else {
              send({
                t: 'error',
                message:
                  `Ranked is locked for another ${lockRemaining(lock.until, Date.now())} ` +
                  `- your account standing is ${tier.name.toLowerCase()}.`,
              });
            }
          }).catch(queueFailed);
        }).catch(queueFailed);
      } else if (msg.t === 'expandSearch') {
        matchmaker.expand(id);
      } else if (msg.t === 'leaveQueue') {
        queueGen++; // cancels an attempt still working through its awaits
        matchmaker.cancel(id);
      } else if (room) {
        /* A NEW MATCH INSIDE A ROOM THAT ALREADY EXISTS (a lobby's start, a host restart, a
           rematch vote) is refused under a lockdown like a join is, or a lobby formed before
           the window opened could play straight through it. A matchmade room is exempt, as it
           is at the join door. */
        const newMatch = msg.t === 'start' || msg.t === 'restart' || (msg.t === 'rematch' && msg.on);
        if (newMatch && currentLockdown().active && !(authedUserId && room.stagedFor(authedUserId))) {
          const r0 = room;
          const m = msg;
          void lockdownRefusal(authedUserId, 'match').then((refusal) => {
            if (refusal) send({ t: 'error', message: refusal });
            else if (room === r0) r0.onMessage(id, m, conn || undefined);
          });
          return;
        }
        /*
         * THE MACHINE-WIDE GET GATE (`'imports2'`, `VisualGetGate`): a `visualGet` is counted per
         * SOURCE (this socket's account once verified, else its address) before it reaches any room,
         * and over `VISUAL_GETS_PER_SOURCE_MIN` a minute it is answered `busy` here and not forwarded.
         * The rooms' own serve caps are per room; this is what bounds one source across all of them.
         */
        // (a malformed one is not counted: the room ignores it unanswered and it costs no egress)
        if (msg.t === 'visualGet' && isVisualKind(msg.kind)) {
          const uid = authedUserId ?? watcherUserId;
          if (!visualGetGate.take(uid ? `u:${uid}` : `ip:${clientNetwork(req)}`, now)) {
            const g = msg as unknown as Record<string, unknown>;
            send({
              t: 'visualRefused',
              op: 'get',
              owner: typeof g.owner === 'string' && g.owner.length <= 64 ? g.owner : '',
              id: typeof g.id === 'string' && VISUAL_ID_RX.test(g.id) ? g.id : '',
              kind: msg.kind,
              reason: 'busy',
              message: VISUAL_REFUSAL_COPY.busy,
            });
            return;
          }
        }
        // `conn` so a socket a reconnect has REPLACED no longer drives the seat (Room.onMessage).
        // 0 is "never stamped" (the dev matchmaker's local fallback seats a socket without one),
        // which keeps the old behaviour rather than dropping every frame.
        room.onMessage(id, msg, conn || undefined);
      }
    } catch (e) {
      console.error(`[server] error handling ${msg.t} from ${id}:`, e);
    }
  });

  ws.on('close', (code: number) => {
    closed = true; // an in-flight async join must stop and hand its room back
    idleWatch.delete(ws);
    onlineCount--;
    leaveWatching();
    if (liveSockets.get(id) === mySock) liveSockets.delete(id);
    if (authedUserId) {
      const n = (authedUsers.get(authedUserId) ?? 1) - 1;
      if (n <= 0) authedUsers.delete(authedUserId);
      else authedUsers.set(authedUserId, n);
    }
    queueGen++; // an in-flight queue attempt must not enqueue a socket that is gone
    matchmaker.remove(id); // drop from any ranked queue
    unregisterSocket(send); // frames a room worker has not delivered yet are dropped, as ws would
    lanSignals.release(signalId); // a LAN host going away takes its room's guests with it
    // lobby ⇒ leave; mid-match ⇒ hold the slot for a reconnect. `conn` lets the room
    // ignore this close if a newer socket already reclaimed the slot (fast reconnect).
    // 1000/1005 is the client closing on purpose (`transport.close()`: a restart, back to
    // the menu); a dropped network is 1006 and a closing tab 1001, both of which keep the
    // grace — a phone that backgrounds the tab may send 1001 and come straight back.
    // An idle release (IDLE_CLOSE_CODE) is clean too: nobody was there, and holding the seat
    // for the grace only let the client's auto-reconnect take it straight back.
    // Only a lost connection holds a LOBBY seat: a reload (1001) comes back as a fresh join.
    room?.detach(id, conn, code === 1000 || code === 1005 || idleReleased, code !== 1001);
  });

  ws.on('error', () => {
    /* a close event follows; teardown happens there */
  });
});

// bind 0.0.0.0 explicitly — Fly (and most platforms) route to the app there, NOT
// localhost/127.0.0.1 (a bind to localhost is unreachable ⇒ 502 / "not listening").
// LISTEN FIRST so GET /health answers within the platform's boot window, THEN load
// the Rapier WASM: loading it before listen() left nothing bound to the port during
// the (sub-second, but real on a shared CPU) WASM init, so Fly saw "app not listening
// on 8080" and flapped the machine. A match can't start until physicsReady() (guarded
// in room.ts), so serving /health ahead of physics is safe.
httpServer.listen(PORT, '0.0.0.0', () => {
  console.log(`[server] DECODE game server listening on 0.0.0.0:${PORT}`);
/**
 * WHICH DEPLOYMENT, AND WHICH DATABASE. One line, at boot, because the single most
 * expensive mistake available here is an ALPHA server pointed at the PRODUCTION database:
 * everything would work, and test matches, test ratings and test standing charges would
 * quietly land in real boards. The host is printed (never the credentials) so the answer is
 * visible in `fly logs` instead of being inferred from behaviour.
 */
console.log(
  `[server] channel=${SERVER_CHANNEL} db=${
    process.env.DATABASE_URL
      ? (process.env.DATABASE_URL.match(/@([^/?]+)/)?.[1] ?? 'set')
      : 'none'
  }${LAN_MODE ? ' lan=1 (self-hosted: nothing here persists)' : ''}${
    isAlphaServer() ? ' (alpha results PERSIST here)' : ''
  } imports=${IMPORTS_OPEN_HERE ? 'open' : 'closed'}`,
);
});
/**
 * BOTH physics backends, resolved before any room can be started.
 *
 * `initPhysics()` is the shared Rapier 2D solve every game runs; `initPhysics3d()` is
 * BIOBUZZ's deterministic Rapier 3D one, which a ranked/matchmade/record BIOBUZZ room steps on
 * its very first tick. Awaited TOGETHER and treated as one gate, for the reason the 2D one has
 * always exited on failure: a server that accepts joins it cannot simulate is worse than a
 * server that is not there — the room opens, four people are seated, and the first tick throws
 * into a loop nobody is watching.
 *
 * It costs a wasm compile at boot on a deploy where no 3D room may ever be opened. That is
 * accepted deliberately: the alternative is loading it lazily on the first 3D room, i.e. an
 * await on the path that stages a ranked match, where a slow or failed load becomes a
 * cancelled pairing and a dodge charge for four people who did nothing.
 */
/**
 * THE ROOM WORKERS (`SIM_WORKERS`, `server/roomHost.ts`, docs/scaling-multicore.md). Unset or 0:
 * every room runs on this thread, as it always has. Otherwise rooms are spread over that many
 * `worker_threads`, each loading both physics backends for itself, and this thread keeps the
 * sockets, the matchmaker, the database and the registry. This thread still loads physics
 * below: a room is created in-process whenever no worker is alive to take it.
 */
const roomWorkers = startRoomWorkers(simWorkerCount());
if (roomWorkers > 0) console.log(`[server] ${roomWorkers} room worker thread(s): rooms step off the socket thread`);

Promise.all([initPhysics(), initPhysics3d()])
  .then(() => {
    console.log('[server] Rapier physics ready (2D + BIOBUZZ 3D) - matches enabled');
    // THE JIT WARM-UP (`server/warmup.ts`): a short headless busy match per game, so the first
    // real player on a freshly woken machine does not pay for V8 compiling the sim (their match
    // cost 30-60% more CPU, with 100-390 ms ticks). Sliced and yielding: `/health` and joins are
    // served throughout, nothing waits on it. `WARMUP=0` turns it off.
    if (!warmupEnabled(process.env.WARMUP)) return;
    const cpu0 = process.cpuUsage();
    void warmUp().then((r) => {
      const cpu = process.cpuUsage(cpu0);
      console.log(
        `[server] JIT warm-up: ${r.ticks} ticks across ${r.games.join('/')} in ${Math.round(r.ms)} ms ` +
          `(${Math.round((cpu.user + cpu.system) / 1000)} ms CPU)`,
      );
    });
  })
  .catch((e) => {
    console.error('[server] failed to init physics:', e);
    process.exit(1);
  });

/* THE SITE PUSH LOOP (see `pushSiteStatus`). Only while this machine has sockets: a machine
   with nobody on it has nobody to tell, and an idle one must not keep the database awake. */
setInterval(() => {
  if (onlineCount === 0) return;
  void Promise.all([refreshLockdown(), refreshBanners()])
    .then(() => pushSiteStatus())
    .catch((e) => console.error('[site] push failed:', e));
}, SITE_PUSH_MS).unref?.();

/* THE IDLE-LOBBY SWEEP (see `LOBBY_IDLE_MS`). One pass over this machine's rooms a minute; a
   room is closed only while it is a plain lobby, so a match, a results screen, a start window
   and a staged ranked room are all untouched. Snapshot the list first: closing a room deletes
   it from the registry mid-iteration. */
if (LOBBY_IDLE_MS > 0) {
  setInterval(() => {
    const now = Date.now();
    for (const r of [...rooms.values()]) {
      if (r.idleLobbyMs(now) < LOBBY_IDLE_MS) continue;
      console.log(`[admit] closing idle lobby ${r.code} after ${Math.round(r.idleLobbyMs(now) / 60_000)} min`);
      try {
        r.closeIdleLobby(LOBBY_IDLE_MESSAGE);
      } catch (e) {
        console.error(`[admit] closing idle lobby ${r.code} failed:`, e);
      }
    }
  }, LOBBY_REAP_EVERY_MS).unref?.();
}

/**
 * `migrate()` with a second chance. One failed file stops the whole scan, and with it the post-
 * migrate chain below (lockdown refresh, staff sync, reward job, competition runner), on this
 * machine until its next boot; every record insert fails meanwhile if the file was a column the
 * insert writes. The usual cause is transient: 0059, 0061, 0062 and 0065 carry a 5 s
 * `lock_timeout`, so a long reader holding `profiles`, `matches` or `records` fails the file
 * instead of queueing every query behind it, and the next attempt finds the table free. Each file
 * is its own transaction, so a retry resumes at the file that failed.
 */
const MIGRATE_RETRIES = 3;
const MIGRATE_RETRY_MS = 20_000;
async function migrateWithRetry(): Promise<void> {
  for (let attempt = 0; ; attempt++) {
    try {
      await migrate();
      return;
    } catch (e) {
      if (attempt >= MIGRATE_RETRIES) {
        console.error(
          `[server] MIGRATIONS INCOMPLETE after ${attempt + 1} attempts: later migrations were not applied and this machine will not persist records or run its startup jobs until it restarts. Last error:`,
          e,
        );
        throw e;
      }
      console.error(`[server] migration attempt ${attempt + 1} failed; retrying in ${MIGRATE_RETRY_MS / 1000} s:`, e);
      await new Promise<void>((resolve) => setTimeout(resolve, MIGRATE_RETRY_MS));
    }
  }
}

// apply DB migrations at boot (off the hot path; no-ops without DATABASE_URL). A
// DB failure must NOT take the game server down — records just won't persist.
migrateWithRetry()
  .then(async () => {
    console.log('[server] database ready');
    // Project ADMIN_USER_IDS / OWNER_USER_ID onto profiles.role. The env stays the
    // source of truth; this is what lets a badge be JOINED by the leaderboard and
    // roster queries instead of post-processed row by row (0020_staff_roles.sql).
    // Symmetric — an id removed from the env loses its role here.
    if (!dbEnabled) return;
    // the lockdown and banners are enforced from the first join, not from the first poll
    await Promise.all([refreshLockdown(true), refreshBanners(true)]);
    await syncStaffRoles(OWNER_ID, ADMIN_LIST);
    console.log(
      `[server] staff synced: ${OWNER_ID ? '1 owner' : 'no owner'}, ${Math.max(0, ADMIN_LIST.filter((id) => id !== OWNER_ID).length)} admin(s)`,
    );
    /* THE COMPETITIVE AWARD JOB, at every boot (docs/area/accounts.md, REWARDS). It pays any
       closed act or season that has not been paid — which on the first boot after 0048 is
       the BACKFILL of every past period, and afterwards is a safety net under the roll's own
       run (`startNewSeason`). Every machine runs it; `reward_periods` makes the first one pay
       and the rest skip, so it is one read per game once there is nothing to do. Its own
       catch: a failure here must not read as "migration failed (records disabled)". */
    await runRewardJob()
      .then((paid) => console.log(`[rewards] boot award job: ${paid.grants} grant(s) over ${paid.periods} new period(s)`))
      .catch((e) => console.error('[rewards] boot award job failed; the next boot or roll retries it:', e));
    await clearSpentRows().catch((e) => console.error('[server] tombstone sweep failed; the next one retries it:', e));
    // the team badges follow the access groups (`syncTeamBadges`); a failure is retried next boot
    await syncTeamBadges()
      .then((t) => console.log(`[rewards] team badges synced: +${t.granted} -${t.revoked}`))
      .catch((e) => console.error('[rewards] team badge sync failed; the next boot retries it:', e));
    /* THE COMPETITION RUNNER (0059) — on the matchmaker's machine only, and asleep unless a
       competition is running: one read at boot, then it arms itself from the API. */
    startCompetitionRunner(REGION === '' || REGION === MATCHMAKER_REGION);
  })
  .catch((e) => console.error('[server] migration failed (records disabled):', e));

/*
 * IDLE MEANS SILENT. Everything below is a recurring timer that touches Postgres,
 * and Neon bills COMPUTE HOURS: the compute suspends only after five consecutive
 * minutes with NO queries, and bills for every second it is awake. So a timer that
 * fires unconditionally does not cost "one small query" — it costs the entire
 * month of compute. `min_machines_running = 1` (fly.toml) keeps iad up forever, so
 * an unconditional beat there pinned the database on 24/7 whether or not a single
 * person was playing.
 *
 * Rule for anything added here: fire only when there is something to say.
 */
if (dbEnabled) {
  // Reap staged ranked matches nobody claimed (both clients vanished after assign).
  // Self-arming: rows only exist after THIS machine stages one (`stagePending`
  // below), so an idle machine sweeps nothing. A sweep that finds nothing left
  // disarms until the next match is staged. Rows orphaned by a crash are inert —
  // their code only ever went to the two clients, so nobody can claim them — and
  // the next staged match sweeps the whole table, so it still self-heals.
  const reaper = setInterval(() => {
    if (!pendingStaged) return;
    cleanupStalePending(60_000)
      .then((n) => {
        if (n === 0) pendingStaged = false;
      })
      .catch((e) => console.error('[server] pending cleanup:', e));
  }, 60_000);
  reaper.unref();

  // PRESENCE HEARTBEAT — publish this machine's live counts so /api/presence can
  // aggregate a GLOBAL total across regions. A stopped/crashed machine simply stops
  // beating and its row ages out of the freshness window; a restart with the same
  // FLY_MACHINE_ID overwrites its own row, so no ghosts accumulate.
  //
  // An EMPTY machine beats once to publish the zero and then goes quiet until
  // someone shows up. Nothing reads a missing row as anything but absent —
  // `globalPresence` already filters to rows updated inside its freshness window,
  // so silence and a zero row mean the same thing to every consumer.
  let lastBeatEmpty = false;
  const beat = (): void => {
    const qs = matchmaker.queueSizes();
    const empty =
      onlineCount === 0 && authedUsers.size === 0 && qs['1v1'] === 0 && qs['2v2'] === 0;
    if (empty && lastBeatEmpty) return; // nothing here, and we already said so
    lastBeatEmpty = empty;
    const snap = operatorSnapshot();
    upsertPresence(
      MACHINE, REGION, onlineCount, [...authedUsers.keys()], qs['1v1'], qs['2v2'],
      // live rooms ride the SAME beat, so "Watch Live" sees every region (0021).
      // UNFILTERED — the admin view reads this too, and a beat that had already
      // dropped custom/record rooms could not be widened back at the endpoint.
      [...localLive(), ...localListings()],
      snap.players, snap.anon, matchmaker.queueSizesByGame(), snap.guests,
    ).catch((e) => console.error('[presence] heartbeat failed:', e));
  };
  beat();
  beatNow = beat;
  const hb = setInterval(beat, 5_000);
  hb.unref();
}

/**
 * THE GITHUB STAR REWARD's hourly sweep (`server/stargazers.ts`).
 *
 * `unref()` like every other interval here, so it never holds the process open. It is a
 * no-op with no database and a no-op until somebody has actually linked a GitHub account
 * — which is the state this sits in until the provider is enabled in the Neon Auth
 * project, so switching the feature on takes no code change here. It also skips any hour in
 * which this machine had no signed-in player (`sweepWanted`), because even the "anyone linked?"
 * read wakes the database.
 *
 * ⚠️ IT NEVER THROWS INTO THE TIMER. An unhandled rejection from a scheduled task is an
 * `uncaughtException` the process-level hook only logs, and a sweep that dies quietly is
 * indistinguishable from one that ran and found nothing.
 */
const STAR_REPO = process.env.GITHUB_STAR_REPO ?? 'genius0412/dsim';
/* ⚠️ SAID AT BOOT, NOT AT THE FIRST SWEEP. The sweep is HOURLY, so a warning raised inside it
   arrives an hour after the deploy that got the configuration wrong — long after whoever ran
   the deploy has stopped reading the log. `warnNoToken` is once-per-process, so this is the
   only place it actually prints. */
if (dbEnabled && !process.env.GITHUB_TOKEN) warnNoToken();
/**
 * ⚠️ **ONE SWEEP SHORTLY AFTER BOOT, BECAUSE `setInterval` IS CREATED AT BOOT AND ITS FIRST
 * FIRE IS A WHOLE HOUR AWAY.** On a day with several deploys the hourly pass may never run at
 * all — measured: after an afternoon of alpha deploys the live log had no `[rewards]` line of
 * any kind, and a star nobody had swept for looks exactly like a reward that does not work.
 *
 * It is also the only thing that catches a star made while the process was DOWN. The link
 * route sweeps on its own now, but that only helps somebody who links from here on.
 *
 * 30 s of delay so it is not competing with Rapier's WASM init and the first rooms for a cold
 * machine's single shared CPU, and `unref` like every other timer here so it never holds the
 * process open. With no links it returns before making a request at all, which is the state
 * every satellite is in.
 */
const starBoot = setTimeout(() => {
  if (!dbEnabled) return;
  void runStarSweep(STAR_REPO, process.env.GITHUB_TOKEN, fetch, 'boot').catch((e) =>
    console.error('[rewards] the boot star sweep failed:', e),
  );
}, 30_000);
starBoot.unref();
const starSweeper = setInterval(() => {
  if (!dbEnabled || !sweepWanted('star')) return;
  void runStarSweep(STAR_REPO, process.env.GITHUB_TOKEN, fetch, 'hourly').catch((e) =>
    console.error('[rewards] star sweep failed:', e),
  );
}, STAR_SWEEP_MS);
starSweeper.unref();

/**
 * THE DISCORD BOOST SWEEP. Same shape as the star sweep above, and a no-op until the guild
 * and bot token are configured AND somebody has linked a Discord account — which is the
 * state it sits in until the owner creates the application.
 */
const BOOST_GUILD = process.env.DISCORD_GUILD_ID ?? '';
const boostSweeper = setInterval(() => {
  if (!dbEnabled || !BOOST_GUILD || !process.env.DISCORD_BOT_TOKEN || !sweepWanted('boost')) return;
  void runBoostSweep(BOOST_GUILD, process.env.DISCORD_BOT_TOKEN).catch((e) =>
    console.error('[rewards] boost sweep failed:', e),
  );
}, BOOST_SWEEP_MS);
boostSweeper.unref();

/** what the privacy policy says is deleted once it has run out (`clearSpentRows`) */
const tombstoneSweeper = setInterval(() => {
  if (!dbEnabled || !sweepWanted('tombstone')) return;
  void clearSpentRows().catch((e) => console.error('[server] tombstone sweep failed:', e));
}, 60 * 60_000);
tombstoneSweeper.unref();

// WS heartbeat — reap ghost sockets (see socketAlive above). Every interval:
// terminate any socket that didn't pong since the last ping (fires 'close' → the
// normal matchmaker.remove + room.detach teardown), then ping the rest. A live
// client answers pong automatically at the protocol level (no app code needed).
// 15s cadence ⇒ a dead socket is gone within ~30s instead of lingering for the OS
// TCP timeout, so it can no longer pad a ranked bucket or hold a match slot.
const WS_HEARTBEAT_MS = 15_000;
const pinger = setInterval(() => {
  for (const ws of wss.clients) {
    if (socketAlive.get(ws) === false) {
      ws.terminate();
      continue;
    }
    socketAlive.set(ws, false);
    try {
      ws.ping();
    } catch {
      ws.terminate();
    }
  }
}, WS_HEARTBEAT_MS);
pinger.unref();

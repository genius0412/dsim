import { lazy, Suspense, startTransition, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ComponentProps, ComponentType, ReactNode } from 'react';
import { OverlayDialog } from './OverlayDialog';
import { useDialog } from './useDialog';
import type { GameSettings } from '../game';
import { hasStoredSettings, keepImportActive, loadSettings, rememberStandardRobot, saveSettings, switchGame, syncAudioMirrors, withoutImport } from '../settings';
import {
  saveAccountSettings,
  fetchAdminStatus,
  fetchProfile,
  dismissRoomInvite,
  serverCaps,
  type RoomInvite,
} from '../net/api';
import { isValidRoomCode, normalizeRoomCode } from '../net/roomCode';
import { ROOMS3_CAP } from '../net/protocol';
import { uploadPracticeRun, uploadLanRun, reportPlayed, type LanParticipant } from '../net/api';
import { tabHosting } from '../lan/hosting';
import { GAME_IDS } from '../games/types';
import { devRoutesEnabled, gameVisible, importerEnabled } from '../seasonVisibility';
import { moduleFor } from '../games';
import { preloadRoomPhysics } from '../net/roomPhysics';
import { preloadRoomView } from '../net/roomView';
import { FriendsProvider, FriendToasts } from './friendsContext';
import { CloseGlyph } from './CloseGlyph';
import { challengeOf, type PendingChallenge } from './challenge';
import type { RoomConfig, RoomKind, RoomSettings } from '../net/protocol';
import { useNewVersion } from '../net/version';
import { useServerNotice } from '../net/notice';
import { useSiteState } from '../net/siteStatus';
import { setGoHome, setShellState } from './shellState';
import { NewRobotDialog } from './NewRobotDialog';
import { showRobotBuild } from './Menu';
import { enterGame, freshSettings } from './robotPresets';
import { setSetupPending, setupPending } from './setupStore';
import { withTouchPreset } from './mobileActions';
import { setToastNavigator, setToastPrefs, type ToastTarget } from '../eventToasts';
import { reopenRewards } from './rewardsStore';
// once per device, so a returning player never downloads it
const FirstSetup = lazy(() => import('./FirstSetup').then((m) => ({ default: m.FirstSetup })));
/**
 * THE WHOLE ADMIN CONSOLE IS A LAZY CHUNK, and this import is the split point.
 *
 * `Admin` statically pulls in `AdminLive`, `AdminReports`, `AdminAudit`, `AdminUser`,
 * `AdminStanding`, `adminBits` and `adminCopy`. Imported eagerly, every one of them shipped in
 * the chunk a PLAYER downloads to drive a robot — a route exactly one account on the service can
 * reach. `npm run bundleaudit` ratchets `main`, and the console is the fastest-growing thing in
 * it. Splitting HERE rather than per panel is what makes it one boundary instead of seven, and
 * it takes `AdminAnalytics`'s own `lazy()` with it as a nested chunk.
 */
const Admin = lazy(() => import('./Admin').then((m) => ({ default: m.Admin })));
/**
 * THE ROBOT IMPORT EDITOR (`/configure/robot/import[/<id>]`), lazy for the reason `Admin` is: it
 * is a screen most players never open, and the engine behind it (three.js, the loaders) is lazier
 * still — the editor fetches it only on the first file. `bundleaudit` routes the chunk to `importer`.
 */
const ImportEditor = lazy(() => import('../robotImport/ui/ImportEditor'));
/**
 * COMPETITIONS (0059), lazy for the reason `Admin` is: most players never open them, and the
 * pages, their sheet and their client stay out of the bundle that drives a robot. The play screen
 * is the same chunk (one module, two exports). `bundleaudit` routes it to `competitions`.
 */
const Competitions = lazy(() => import('./Competitions'));
const CompMatchPlay = lazy(() => import('./Competitions').then((m) => ({ default: m.CompMatchPlay })));
/** CONTRIBUTORS, lazy for the reason `Admin` is: a page of names that nothing else needs (`bundleaudit`: `credits`). */
const Contributors = lazy(() => import('./Contributors').then((m) => ({ default: m.Contributors })));
/**
 * DSIM WRAPPED (`/<game>/wrapped`, `src/ui/wrapped/`), lazy for the reason `Admin` is: a page each
 * player opens once or twice a year, with its own sheet, cards and share-image drawer.
 * `bundleaudit` routes the chunk to `wrapped`.
 */
const Wrapped = lazy(() => import('./wrapped/Wrapped'));
/** THE REPLAY VIEWER, with its phone pages and video export: lazy for the reason `Admin` is */
const ReplayView = lazy(() => import('./ReplayView').then((m) => ({ default: m.ReplayView })));
import { useQuiet, useWrappedEntry, wrappedStore } from './wrappedEntry';
import { wrappedClosed } from '../wrapped';
import { WrappedInvite } from './WrappedInvite';
import { useWinter, useWinterUnasked, winterUnasked } from './winterKit';
import { coerceAssists, PLAYER_ASSISTS } from '../sim/spawn';
import type { RobotSpec } from '../types';
import { Announcements } from './Announcements';
import { AccountReset } from './AccountReset';
import { AccountSync } from './AccountSync';
import { AccountVerify } from './AccountVerify';
import { EMAIL_VERIFIED_EVENT } from './VerifyCodeForm';
import { GameView } from './GameView';
import { Lobby } from './Lobby';
import { LobbyClient, type SeatClaim } from '../net/lobbyClient';
import { AppShell, type ShellNav } from './AppShell';
import { HomeMenu } from './HomeMenu';
import {
  inDiscordActivity,
  discordInstanceId,
  discordGroup,
  roomCodeForInstance,
  watchDiscordParticipants,
  type DiscordParticipant,
} from '../net/discordActivity';
import { DiscordLobbyList } from './DiscordLobbyList';
import { ModeSelect, type PlayProps } from './ModeSelect';
import { PlayRehearsal } from './PlayRehearsal';
import { SoloSetup, type SetupTab } from './SoloSetup';
import { isPhone, usePhonePages } from './device';
import { tutorialSeen } from '../tutorial/flag';
import { PhoneLobby } from './PhoneLobby';
import { PhoneModes } from './PhoneModes';
import { MenuStage, stageAtRest, usePhone, type StageView } from './MenuStage';
import { afterBoot } from './screenFade';
import { RoomBrowser } from './RoomBrowser';
import { LanPanel } from './LanPanel';
import { Configure, isConfigureSection, type ConfigureSection } from './Configure';
import { Records } from './Records';
import { recordsViewOf } from './recordsPages';
import { DEFAULT_BOARD_QUERY, boardQueryString, canonicalBoardQuery, parseBoardQuery, type BoardKey, type BoardQuery } from './recordsQuery';
import { rememberBoard, rememberedBoard } from './boardMemory';
import { crumbsFor } from './crumbs';
import { arrive, cameFrom, pushRoute, replaceRoute } from './pageScroll';
import { addressMark, addressRoom, backToRoomAddress, dropRoomAddress, roomAfterSignIn } from './roomLink';
import type { AddressRoom } from './roomLinkRules';
import { RoomLinkAsk, RoomSwitchAsk } from './RoomLinkAsk';
import { RecordRun } from './RecordRun';
import { Matchmaking } from './Matchmaking';
import { QueueBar, useParkedQueue } from './QueueBar';
import { rememberPopup } from './queueShrink';
import { CompCallBar } from './CompCallBar';
import { usePresence } from './usePresence';
import { maintenanceLine } from './MaintenanceBanner';
import { dropQueue, peekQueue } from './queueKeeper';
import { ProfileMenu } from './ProfileMenu';
import { Download } from './Download';
import { Privacy, Terms } from './Legal';
import { Donate } from './Donate';
import { Changelog } from './Changelog';
import { Profile } from './Profile';
import { TermsGate } from './TermsGate';
import { UsernameGate } from './UsernameGate';
import { Account } from './Account';
import { Appearance } from './Appearance';
import { RewardDialog } from './RewardDialog';
import { NoticeDialog } from './NoticeDialog';
import type { PhoneProfileNav, PhoneProfileTab } from './ProfileTabs';
import { authClient, authEnabled } from '../lib/authClient';
import { useLanEnabled } from './useLanEnabled';
import { lanEnabled, gameServerConfigured, lanActive, setSelectedServer, selectedServer, selectedServerId, gameServerUrlWith } from '../net/env';
import { roomJoinRegion } from '../net/roomRegion';
import { ServerMenu } from './ServerMenu';
import type { MatchResultInfo, NetSession } from '../net/session';
import { ServerSession } from '../net/serverSession';
import { WebSocketTransport } from '../net/transport';
import { CLIENT_CAPS, encodeMsg } from '../net/protocol';
import { loadActiveGame, saveActiveGame, clearActiveGame, type ActiveGameRef } from '../net/activeGame';
import { loadStagedMatch } from '../net/stagedMatch';
import type { ResumedRoom } from './roomReturn';
import { type Replay, type ReplayResult } from '../sim/replay';
import type { PaceCurve } from './pace/curve';
import {
  savePracticeRun,
  markPracticeUploaded,
  pendingPracticeUploads,
  loadPracticeReplay,
} from '../net/practiceRuns';
import {
  saveLanRunLocal,
  markLanUploaded,
  markLanRefused,
  pendingLanUploads,
  loadLanReplay,
} from '../net/lanRuns';
import { applyRouteMeta } from '../seo';
import { trackPageview } from '../pageviews';
import { gaPageview } from '../ga';
import type { GameId } from '../games/types';
import { chainDisclaimerSeen, markChainDisclaimerSeen } from '../chainDisclaimer';
import { startSelectionLegal } from './startPositions';
import { setPadNavPrefs } from '../input/padNav';
import { LoadBoundary } from './LoadBoundary';
import { setViewBindings } from '../games/biobuzz/graphics/viewKey';

/** the rehearsed Play page's handlers (`PlayRehearsal`) */
const noop = (): void => {};

/**
 * `/admin` FOR AN ACCOUNT THAT IS NOT AN ADMIN SAYS SO. The console renders only for an admin, so the
 * route used to draw an empty page under the bar. It waits for the two answers that decide it (the
 * session, and the admin status `App` fetches once the session names a user), so an admin opening the
 * address directly never sees the refusal flash up first. The server enforces every admin action; this
 * is only the page's own answer.
 */
function AdminRefused({ signedIn, checked, onSignIn }: { signedIn: boolean; checked: boolean; onSignIn: () => void }) {
  // `authEnabled` is a build constant, so the hook is called on every render or on none
  const session = authEnabled ? authClient!.useSession() : null;
  const resolving = !checked || (!signedIn && !!session && (session.isPending || !!session.data?.user));
  if (resolving) return <p className="ds-loading">Loading…</p>;
  return (
    <>
      <h1 className="ds-h1">Admin</h1>
      <div className="ds-empty">
        <div className="big">Admin sign-in required</div>
        {signedIn ? 'This account doesn’t have admin access. Sign in with an admin account.' : 'Sign in with an admin account to open the console.'}
        {!signedIn && authEnabled && (
          <div>
            <button className="ds-btn primary small" onClick={onSignIn}>
              Sign in
            </button>
          </div>
        )}
      </div>
    </>
  );
}

type Screen =
  | 'home'
  /** `/modes`, the Play page: the robot setup over the menu stage (`ModeSelect`). Match setup and
   *  Practice setup are its right-hand column, so `/match-setup`, `/practice-setup`, `/solo-setup`
   *  and `/configure/match` all land here. */
  | 'modes'
  | 'configure'
  /** `/configure/robot/import` and `/configure/robot/import/<id>`: the robot import editor. A screen
   *  of its own, not a Configure section, so its preview has the page's whole width. */
  | 'robotimport'
  | 'records'
  | 'lobby'
  /** `/rooms`: Browse rooms, the Public rooms hosted right now */
  | 'rooms'
  | 'discordlobbies'
  | 'record'
  | 'duorecord'
  | 'matchmaking'
  | 'lan'
  | 'replay'
  | 'game'
  | 'download'
  | 'contributors'
  | 'privacy'
  | 'terms'
  | 'donate'
  | 'changelogs'
  | 'profile'
  | 'account'
  /** `/account/reset` and `/account/verify` — the two screens an auth email lands
   *  on. Separate screens rather than a `sub` of `account`, because neither is a tab
   *  of the Profile page: they are reached once, from a link, by someone who may not
   *  be signed in at all. */
  | 'accountreset'
  | 'accountverify'
  | 'admin'
  /** `/competitions`, `/competitions/<slug>[/<tab>]`, `/competitions/new` — the competitions
   *  pages (a lazy chunk). `sub` is everything after `/competitions/`. */
  | 'competitions'
  /** `/competitions/<slug>/play`: joining a called competition match. Full screen, like ranked. */
  | 'compmatch'
  /** `/wrapped`: the player's year in review (`src/ui/wrapped/`). Full screen, outside the shell. */
  | 'wrapped'
  /** a game's own alpha-only dev route (`GameModule.devRoutes`) */
  | 'dev';

/** everything a route needs beyond the screen itself */
interface RouteArgs {
  /** `/replay/<id>` */
  replayId: string | null;
  /** `/profile/<username>` */
  username: string | null;
  /** the section/tab of a screen that has them: `/configure/<sub>`, `/records/<sub>` */
  sub: string | null;
  /** the matched `GameDevRoute.path` for `screen === 'dev'` */
  dev: string | null;
  /** THE BOARD on Records' Leaderboards tab, as its query string without the `?` (`recordsQuery.ts`):
   *  the one route that keeps a query, so a board is a link. Null when the address names none (the
   *  tab then opens on the board last shown in that game, `boardMemory.ts`). */
  query: string | null;
}
const NO_ARGS: RouteArgs = { replayId: null, username: null, sub: null, dev: null, query: null };

/** the board query a route keeps: only Records' Leaderboards has one, canonical (an old `window` or
 *  `era`, or anything unknown, is dropped), and null when the address carries none */
function routeQuery(screen: Screen, sub: string | null, search: string): string | null {
  if (screen !== 'records' || sub !== 'leaderboard' || !search.replace(/^\?/, '')) return null;
  return canonicalBoardQuery(search);
}

/** a route's full address: its path, and the board query where it has one */
function urlFor(screen: Screen, a: RouteArgs, game: GameId): string {
  const q = screen === 'records' && a.sub === 'leaderboard' && a.query ? `?${a.query}` : '';
  return pathFor(screen, a, game) + q;
}

/**
 * Tiny path router (no dependency). Each screen is a real URL, and every URL is
 * PREFIXED by the selected game — /decode/modes, /chain/configure/robot,
 * /chain/records/career, … — via the History API, so links are shareable, the
 * game is always visible in the address bar, and back/forward switch both the
 * screen AND the game. DECODE and Chain Reaction never share a URL. The web build
 * uses an absolute base + a vercel.json SPA rewrite so a deep load/refresh
 * resolves. Under Electron (file://) there is no History to push, so we route by
 * state only (isWebHistory === false).
 *
 * Back-compat: an OLD unprefixed link (/modes, /leaderboard) still resolves — the
 * game falls back to the last-selected game and the URL is canonicalized to
 * include the prefix on load.
 */
const isWebHistory = typeof window !== 'undefined' && window.location.protocol !== 'file:';

/**
 * The `/decode`, `/chain`, … URL prefix, BUILT FROM `GAME_IDS` rather than written
 * out — it was a hand-typed `(decode|chain)` in two places, so a new game got no
 * route at all and its deep links silently rendered the saved game's screen.
 * Every id is a plain lowercase word, so nothing here needs escaping.
 */
const GAME_PREFIX_RE = new RegExp(`^/(${GAME_IDS.join('|')})(?=/|$)`);

/**
 * Did this document OPEN on a game-prefixed URL? Captured at module load, before
 * the mount effect canonicalizes `/` to `/decode` in the address bar.
 *
 * It decides the home route's canonical. `/` and `/decode` render the same
 * screen, so one has to point at the other, and which one depends on the URL
 * that was actually requested: arrive at `/` and the canonical is `/`, arrive at
 * `/decode` and it is `/decode`. Reading `location.pathname` from the effect
 * can't tell the two apart (the rewrite has already run), so every visit would
 * canonicalize to `/decode` and quietly deindex the homepage.
 *
 * A crawler renders exactly one URL and never navigates, so a value fixed at
 * load is right for the only consumer that reads canonicals; in-app navigation
 * back to home just keeps whichever form the tab was opened with.
 */
const ENTRY_HAS_GAME = isWebHistory && GAME_PREFIX_RE.test(window.location.pathname);

/** the screen part of a path (no game prefix); '' for home. */
function screenSuffix(screen: Screen, a: RouteArgs): string {
  switch (screen) {
    case 'home':
      return '';
    case 'modes':
      return '/modes';
    case 'configure':
      // `menu` is a phone's list of the sections; anywhere else it opens Robot
      return `/configure/${isConfigureSection(a.sub) || a.sub === 'menu' ? a.sub : 'robot'}`;
    case 'robotimport':
      return `/configure/robot/import${a.sub ? `/${a.sub}` : ''}`;
    case 'records':
      // every tab has its own address; the old hub's `/records` canonicalizes to Leaderboards'
      return `/records/${recordsViewOf(a.sub)}`;
    case 'profile':
      return a.username ? `/profile/${encodeURIComponent(a.username)}` : '/records';
    case 'lobby':
      return '/lobby';
    case 'rooms':
      return '/rooms';
    case 'discordlobbies':
      return '/discord-lobbies';
    case 'record':
      return '/record';
    case 'duorecord':
      return '/duo-record';
    case 'matchmaking':
      return '/ranked';
    case 'lan':
      return '/lan';
    case 'replay':
      return a.replayId ? `/replay/${encodeURIComponent(a.replayId)}` : '/replay';
    case 'game':
      return '/play';
    case 'download':
      return '/download';
    case 'contributors':
      return '/contributors';
    case 'privacy':
      return '/privacy';
    case 'terms':
      return '/terms';
    case 'donate':
      return '/donate';
    case 'changelogs':
      return '/changelogs';
    case 'account':
      // the Profile destination's two pages — `/account` is the ACCOUNT page and stays so,
      // because it is a shipped URL with jobs of its own (see `ProfileTabs`)
      return a.sub === 'appearance' ? '/account/appearance' : '/account';
    case 'accountreset':
      return '/account/reset';
    case 'accountverify':
      return '/account/verify';
    case 'admin':
      return '/admin';
    case 'competitions':
      return a.sub ? `/competitions/${a.sub}` : '/competitions';
    case 'compmatch':
      return a.sub ? `/competitions/${a.sub}/play` : '/competitions';
    case 'wrapped':
      return '/wrapped';
    case 'dev':
      return a.dev ?? '';
  }
}

/** the full path for a screen under a given game — always game-prefixed. */
function pathFor(screen: Screen, a: RouteArgs, game: GameId): string {
  return `/${game}${screenSuffix(screen, a)}`;
}

/** a link's own part, decoded; as it stands when a stray % makes it no encoding at all */
function decodePart(part: string): string {
  try {
    return decodeURIComponent(part);
  } catch {
    return part;
  }
}

/** parse the screen (no game prefix) from a game-stripped path.
 *
 * ⚠️ A NEW UNPREFIXED ROUTE (or a new game id) NEEDS A REWRITE in vercel.json, or its links are a real
 * 404 in production: add it to `LEGACY_SEGMENTS` in scripts/siteroutes.mjs and regenerate the rewrites.
 * `npm run build` checks this (scripts/siteroutecheck.mjs reads this function) and fails with the
 * missing route's name; it reads `startsWith('/x')`, `=== '/x'`, template strings and `^/x` regexes,
 * and refuses `split`/`includes`/`new RegExp`, so keep route tests in those forms. */
function parseScreen(rest: string): { screen: Screen } & RouteArgs {
  const at = (screen: Screen, extra: Partial<RouteArgs> = {}) => ({
    screen,
    ...NO_ARGS,
    ...extra,
  });

  const replay = rest.match(/^\/replay\/(.+)$/);
  if (replay) return at('replay', { replayId: decodePart(replay[1]) });
  // no id: a run kept on this device, which a reload cannot reopen. My records lists it
  if (/^\/replay\/?$/.test(rest)) return at('records', { sub: 'career' });
  const profile = rest.match(/^\/profile\/(.+)$/);
  if (profile) return at('profile', { username: decodePart(profile[1]) });
  // competitions: the play screen first, it is the more specific of the two
  const compPlay = rest.match(/^\/competitions\/([a-z0-9-]{3,48})\/play\/?$/);
  if (compPlay) return at('compmatch', { sub: compPlay[1] });
  const comps = rest.match(/^\/competitions(?:\/([a-z0-9-]{3,48}(?:\/[a-z]+)?))?\/?$/);
  if (comps) return at('competitions', { sub: comps[1] ?? null });

  // the old Match section of Configure, BEFORE the configure match below: the Play page holds it now
  if (/^\/configure\/match\/?$/.test(rest)) return at('modes');
  // BEFORE the configure match, which would read `/configure/robot/import` as the robot section.
  // Where the importer is closed (`importerEnabled`) it is not matched at all and the path falls
  // through to that robot section, the page the importer would return to.
  const robotImport = rest.match(/^\/configure\/robot\/import(?:\/([0-9a-f]{16}))?\/?$/);
  if (robotImport && importerEnabled()) return at('robotimport', { sub: robotImport[1] ?? null });
  const configure = rest.match(/^\/configure(?:\/([^/]+))?/);
  if (configure) return at('configure', { sub: configure[1] ?? 'robot' });
  const records = rest.match(/^\/records(?:\/([^/]+))?/);
  // THERE IS NO HUB (2026-11-04): a bare `/records`, the old `/records/hub` and anything unknown open
  // Leaderboards; `/records/<tab>` is that tab (`recordsPages.ts`)
  if (records) return at('records', { sub: recordsViewOf(records[1]) });

  // legacy paths kept alive so old links (and anything a player bookmarked
  // before the nav restructure) still resolve to their new home
  if (rest.startsWith('/my-robot')) return at('configure', { sub: 'robot' });
  if (rest.startsWith('/leaderboard')) return at('records', { sub: 'leaderboard' });
  if (rest.startsWith('/stats')) return at('records', { sub: 'career' });

  if (rest.startsWith('/modes')) return at('modes');
  // the two setup screens are the Play page's right-hand column now (2026-10-18)
  if (rest.startsWith('/match-setup') || rest.startsWith('/solo-setup') || rest.startsWith('/practice-setup')) return at('modes');
  if (rest.startsWith('/lobby')) return at('lobby');
  // `/watch` was merged into Browse rooms (2026-10-12)
  if (rest.startsWith('/rooms') || rest.startsWith('/watch')) return at('rooms');
  /* ⚠️ THE DISCORD LOBBY BROWSER NEEDS A CASE HERE OR IT IS A WRITE-ONLY ROUTE. `screenSuffix`
     pushes `/discord-lobbies` and the canonicalise effect puts it in the address bar, but with
     no arm here the path fell through to `at('home')` — so a RELOAD while browsing lobbies
     landed on home. A reload inside an activity is not hypothetical: it is why the instance id
     is persisted at all (`DISCORD_INSTANCE_KEY`). Gated like `/lan` is, because outside an
     activity the screen has nothing to list. */
  if (inDiscordActivity() && rest.startsWith('/discord-lobbies')) return at('discordlobbies');
  if (rest.startsWith('/duo-record')) return at('duorecord');
  if (rest.startsWith('/record')) return at('record');
  if (rest.startsWith('/ranked')) return at('matchmaking');
  // Unresolvable where LAN is held back, so `/lan` falls through to home rather than
  // rendering an empty screen under a "LAN play" title (`src/seo.ts` still carries that
  // entry, correctly — it comes back the moment the flag does).
  if (lanEnabled() && rest.startsWith('/lan')) return at('lan');
  if (rest.startsWith('/download')) return at('download');
  if (rest.startsWith('/contributors')) return at('contributors');
  if (rest.startsWith('/privacy')) return at('privacy');
  if (rest.startsWith('/terms')) return at('terms');
  if (rest.startsWith('/donate')) return at('donate');
  if (rest.startsWith('/changelogs')) return at('changelogs');
  // BEFORE the bare `/account`, which is a prefix of both
  if (rest.startsWith('/account/reset')) return at('accountreset');
  if (rest.startsWith('/account/verify')) return at('accountverify');
  if (rest.startsWith('/account/appearance')) return at('account', { sub: 'appearance' });
  if (rest.startsWith('/account')) return at('account');
  if (rest.startsWith('/admin')) return at('admin');
  // gone after its window, link and all (`WRAPPED_CLOSES`)
  if (rest.startsWith('/wrapped')) return at(wrappedClosed() ? 'home' : 'wrapped');
  // /play (a live game) can't be restored without a session ⇒ home
  return at('home');
}

/**
 * Parse a full URL into the game + screen. A leading game segment (/decode,
 * /chain, …) selects the game; an unprefixed (legacy) path falls back to
 * `fallbackGame`.
 *
 * A prefix for a game HIDDEN on this release channel falls back to
 * `fallbackGame` as well, but keeps its SCREEN: the link is a real link and its
 * `/records` half still means something, so `/biobuzz/records` on a stable build
 * lands on the saved game's records rather than on home. The URL is then
 * canonicalized to the fallback game by the mount effect, so the address bar
 * stops advertising a season this build does not have.
 */
function parsePath(pathname: string, fallbackGame: GameId): { game: GameId; screen: Screen } & RouteArgs {
  const gm = pathname.match(GAME_PREFIX_RE);
  const prefixed = gm ? (gm[1] as GameId) : null;
  const game: GameId = prefixed && gameVisible(prefixed) ? prefixed : fallbackGame;
  const rest = gm ? pathname.slice(gm[0].length) || '/' : pathname;
  // a game's own dev route wins over the shared screen table, but only where the
  // prefix ACTUALLY named that game — an unprefixed legacy path must not pick up
  // the fallback game's instruments
  if (prefixed === game && devRouteFor(game, rest)) return { game, ...NO_ARGS, screen: 'dev', dev: rest };
  return { game, ...parseScreen(rest) };
}

/**
 * The component for one of `game`'s dev routes, or null.
 *
 * The channel gate lives HERE rather than at the render site so a stable build
 * neither routes to one nor renders one: an unmatched path falls straight through
 * to `parseScreen`, which sends an unknown path home.
 *
 * A route path ending in `/*` matches its base AND everything under it, so one
 * entry covers an instrument that routes its own sub-paths. BIOBUZZ's scene
 * gallery is exactly that: 70 scenes, each with its own `/gallery/<id>` URL that
 * the grid links to and a feedback dump pastes, reached through ONE route rather
 * than through 70 entries the scene registry would have to stay in step with.
 * The route's own component reads the remainder off `window.location`.
 */
function devRouteFor(game: GameId, rest: string): ComponentType | null {
  if (!devRoutesEnabled()) return null;
  const routes = moduleFor(game).devRoutes;
  if (!routes) return null;
  for (const r of routes) {
    if (r.path.endsWith('/*')) {
      const base = r.path.slice(0, -2);
      if (rest === base || rest.startsWith(`${base}/`)) return r.Component;
    } else if (r.path === rest) {
      return r.Component;
    }
  }
  return null;
}

/** the landing route for each top-level destination */
function screenForNav(n: ShellNav): Screen {
  switch (n) {
    case 'home':
      return 'home';
    case 'play':
      return 'modes';
    case 'configure':
      return 'configure';
    case 'records':
      return 'records';
    case 'profile':
      return 'account';
    case 'admin':
      return 'admin';
  }
}

/**
 * THE PLAY PAGE'S POPUPS (owner, 2026-10-24: "instead of opening new pages, i want things to show up
 * the way the New room screen shows up"). Each of these screens draws over Play, which stays mounted
 * behind it, so the stage does not reload and closing lands back on the list it was opened from. The
 * URL is still the screen's own, so a reload or a shared link opens Play with the popup up.
 */
const POPUPS: Partial<Record<Screen, string>> = {
  matchmaking: 'Ranked',
  duorecord: 'Duo record',
  lobby: 'Room',
  rooms: 'Browse rooms',
  competitions: 'Competitions',
  lan: 'LAN',
  record: 'Solo record',
};

/** a popup's frame: the shell dialog's panel at the one popup width, and a close control */
function PopupPanel({ label, onClose, phone, children }: { label: string; onClose?: () => void; phone: boolean; children: ReactNode }) {
  // no `onClose` is a popup that cannot be left right now (Ranked's "Match found"): no ×, and Escape does nothing
  const ref = useDialog(onClose);
  // a layout cleanup runs while the panel is still on screen: Ranked parking its search shrinks it into the bar
  useLayoutEffect(() => {
    const panel = ref.current;
    return () => {
      if (panel) rememberPopup(panel);
    };
  }, [ref]);
  return (
    <div ref={ref} className={`overlay-panel ds-popup page${phone ? ' ph-pop' : ''}`} role="dialog" aria-modal="true" aria-label={label} tabIndex={-1}>
      {children}
      {/* LAST in the DOM, so `useDialog` focuses the popup's own first control rather than this */}
      {onClose && (
        <button className="ds-btn ghost small ds-popup-x" onClick={onClose} aria-label="Close">
          <CloseGlyph />
        </button>
      )}
    </div>
  );
}

/** Neon Auth's OAuth return param (`NEON_AUTH_SESSION_VERIFIER_PARAM_NAME` in the SDK, not
 *  exported from its public entry). See the canonicalization effect in `App`. */
const AUTH_VERIFIER_PARAM = 'neon_auth_session_verifier';

export function App() {
  /* Whether the LAN entry points exist at all. Not a build constant any more: the
     server advertises it, so this flips once the shell's first presence poll lands
     (src/net/env.ts). `parseScreen` reads the same value through `lanEnabled()`,
     which is not a component and cannot hold a hook. */
  const lanOn = useLanEnabled();
  // the URL is game-prefixed, so a deep load/refresh onto /chain/... must select
  // that game up front (switchGame swaps in its saved loadout) — do it in the
  // initializer so the very first render is already on the right game.
  /** a device that has never opened DSIM: first-time setup stands in for Home on a phone, and for Play anywhere
      else, until it is done (`FirstSetup.tsx`).
      Read before the settings below are saved, which is what makes this a returning player's device */
  const [setup, setSetup] = useState(() => !inDiscordActivity() && setupPending(!hasStoredSettings()));
  const [settings, setSettings] = useState<GameSettings>(() => {
    const stored = loadSettings();
    /**
     * A FIRST VISIT OPENS ON BIOBUZZ (owner, 2026-10-18: the newest season, and the one whose home
     * page is the 3D field). It was the Discord activity alone until then.
     *
     * The default in `defaultSettings()` stays DECODE (the smoke suite, the server and every
     * coercer read it); `freshSettings` seeds only an origin with NOTHING stored. A game-prefixed URL still
     * wins below, and a channel that hides BIOBUZZ falls back to DECODE through `gameVisible`.
     *
     * ⚠️ It seeds a DEFAULT, it does not pin a season. A player who picks another season
     * in the activity has settings stored for that origin from then on, so this stops
     * applying to them — which is why it asks `hasStoredSettings()` rather than testing
     * whether the loaded game happens to equal the default. Those are different questions:
     * somebody who deliberately chose DECODE would be overridden on every launch by the
     * second one.
     *
     * `DiscordLobbyList` is still handed `settings.game` and still says "the season picked
     * on the home page", both of which stay true — this only changes what that value
     * STARTS as, so there is no second source of truth for the season.
     */
    const s = !hasStoredSettings() ? freshSettings() : stored;
    // a new player starts field-centric, the one setup calls easier, and a new phone on Easy, so Skip leaves them
    // there (owner, approved 2026-12-26 for a phone)
    if (setup && !hasStoredSettings()) {
      s.assists = { ...s.assists, fieldCentric: true };
      if (isPhone()) s.mobileLayout = withTouchPreset(s.mobileLayout, 'simple');
    }
    // a SAVED game hidden on this channel is dropped as well, not just a hidden
    // URL prefix: `coerceSettings` validates `game` as a `GameId` and knows
    // nothing about channels, so a stored `biobuzz` from an alpha build (the same
    // origin under Electron, or a preview deploy) would open a stable build
    // straight onto a season it must not name. Measured before the guard: the
    // home eyebrow read "BIOBUZZ presented by RTX" and the URL canonicalized to
    // /biobuzz, on a build whose picker does not list it.
    const visible = gameVisible(s.game) ? s : switchGame(s, 'decode');
    if (isWebHistory) {
      const g = parsePath(window.location.pathname, visible.game).game;
      if (g !== visible.game) return enterGame(visible, g);
    }
    return visible;
  });
  const start = isWebHistory
    ? (() => {
        const p = parsePath(window.location.pathname, settings.game);
        return { ...p, query: routeQuery(p.screen, p.sub, window.location.search) };
      })()
    : { screen: 'home' as Screen, game: settings.game, ...NO_ARGS };
  /** this device has the phone's own menu pages (`docs/area/ui.md`): never a tablet, a small window or Discord */
  const phonePages = usePhonePages();
  /**
   * A PAGE LOAD WITH A RANKED MATCH STILL WAITING GOES STRAIGHT TO IT.
   *
   * `stagedMatch` is only ever written between the assignment and the first tick, and it
   * expires with the server clocks that bound that window — so if it is here and fresh,
   * there is a room holding this account's seat right now and the alternative to going
   * back to it is a dodge. The matchmaking screen adopts it on mount.
   *
   * It overrides the URL rather than deferring to it, and that is the point: the URL a
   * reload restores is whatever screen the player was on, and none of them is the one
   * with twenty seconds left on it. The path is rewritten to match below (the canonical
   * -path effect reads `screen`), so the address bar does not lie about where they are.
   */
  const startScreen: Screen = loadStagedMatch()
    ? 'matchmaking'
    : // a reload in a match: Play has the way back in (a phone's Home is it), and the seat is held for 45 s
      start.screen === 'home' && !phonePages && loadActiveGame()
      ? 'modes'
      : start.screen;
  const [screen, setScreen] = useState<Screen>(startScreen);
  /** the room in the address: this tab's own of a few minutes ago (a reload, Back, Forward) opens again;
   *  any other is asked about, and so is any while a match of this device's is still running */
  const roomFromAddress = (game: GameId) => {
    const r = addressRoom();
    if (!r) return null;
    const mark = loadActiveGame() ? null : addressMark(r.code);
    if (!mark) return { ask: r };
    const { settings: set, watch, name, seat } = mark;
    return { back: { room: r.code, region: r.region, config: { kind: 'versus', game } as RoomConfig, settings: set, watch, seat }, name };
  };
  const [addressed] = useState(() => {
    if (!isWebHistory || startScreen !== 'lobby' || inDiscordActivity()) return null;
    roomAfterSignIn();
    return roomFromAddress(settings.game);
  });
  const [route, setRoute] = useState<RouteArgs>(start);
  const [session, setSession] = useState<NetSession | null>(null);
  // read by the match-found takeover, which must fire on `found` alone — depending on
  // `screen`/`session` directly would re-run it on every navigation instead
  const sessionRef = useRef<NetSession | null>(null);
  const screenRef = useRef<Screen>('home');
  /** the session `rejoinGame` is still waiting to show (see its guard); null when none is */
  const rejoiningRef = useRef<ServerSession | null>(null);
  // which flow opened the live session — only 'record' offers an in-game NEW RUN
  const [sessionKind, setSessionKind] = useState<ActiveGameRef['kind'] | null>(null);
  /**
   * Is the live session a CO-OP (duo record) run?
   *
   * Kept apart from `sessionKind`, which is 'record' for both solo and duo — and
   * the two want opposite things from the restart control. A solo run tears itself
   * down and opens a fresh room; a duo run belongs to BOTH drivers, so restarting
   * is a vote and one player must never be able to take it away from the other. Duo
   * previously fell through to the solo path, which sent the presser off to a SOLO
   * record screen and left their partner alone in the run.
   */
  const [sessionCoop, setSessionCoop] = useState(false);
  // a just-played replay to watch in-memory (not yet persisted, so no URL id)
  const [replayObj, setReplayObj] = useState<Replay | null>(null);
  // which robot the WATCHER drove in that replay, so the viewer puts them behind
  // their own driver station instead of whichever alliance is first on the roster
  // (the camera flips a full 180° between alliances — see `replayViewpoint`).
  const [replayRobot, setReplayRobot] = useState<number | null>(null);
  /** where that replay opens: the call pressed on the results screen, else its start */
  const [replayTick, setReplayTick] = useState(0);
  /** the Records tab a run kept on this device was opened from, which Back returns to; null after a match */
  const [replayTab, setReplayTab] = useState<string | null>(null);
  /**
   * The MATCH a replay opened from a moderation surface belongs to, so the viewer can offer
   * the score editor beside it.
   *
   * In-memory state rather than a route argument, deliberately, and it is the same shape
   * `replayObj` uses: a replay URL is shareable and a match id in it would be an invitation
   * to anyone who has the link. This only ever comes from the admin panel, in this tab, this
   * session — and the server re-checks the admin gate on every call regardless, so the worst
   * a forged one could do is show a moderator's panel to somebody the API then refuses.
   */
  const [replayMatch, setReplayMatch] = useState<string | null>(null);
  // one-time "this simulation isn't realistic" disclaimer (shown the first time the Play
  // screen opens with CR selected, on this device; dismissal persists in localStorage)
  const [showChainDisclaimer, setShowChainDisclaimer] = useState(false);
  const dismissChainDisclaimer = (): void => {
    markChainDisclaimerSeen();
    setShowChainDisclaimer(false);
  };
  /** an announcement is on screen — the claim dialog waits for it rather than stacking */
  const [annActive, setAnnActive] = useState(false);
  // launched from Controls: enter Free Drive with the mobile-layout editor already open
  const [editMobileLayout, setEditMobileLayout] = useState(false);

  // kept current every render so the []-deps effects (popstate) read live settings
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  /**
   * WHAT EVERY SCREEN IS SHOWN. `settings` is the STORED copy (localStorage, the account, the
   * archived loadouts, `switchGame`); `shown` is it as this build may show it. Identical where the
   * importer is open. Where it is closed (`importerEnabled`) an imported active robot is shown as
   * the player's standard one (`withoutImport`), so practice, the tutorial, autos, the robot page,
   * the lobby and the match all get a standard robot with no check of their own, and `update` runs
   * every write back through `keepImportActive`, so the import is kept, never deleted.
   */
  const importerOn = importerEnabled();
  const shown = useMemo(() => (importerOn ? settings : withoutImport(settings)), [importerOn, settings]);
  const shownRef = useRef(shown);
  shownRef.current = shown;
  /** the settings a start or an edit reads through `settingsRef`, as this build shows them */
  const shownOf = (s: GameSettings): GameSettings => (importerOn ? s : withoutImport(s));
  // the 3D view keys listen outside React (`graphics/viewKey.ts`), so they are handed the binds
  useEffect(() => setViewBindings(settings.bindings.keys), [settings.bindings]);

  // on first load, persist the possibly-URL-switched game and canonicalize the URL
  // so an old unprefixed / cross-game link becomes a proper /<game>/... path.
  useEffect(() => {
    if (!isWebHistory) return;
    saveSettings(settingsRef.current);
    // `startScreen`, not `start.screen` — a staged ranked match overrides the restored
    // URL (see above), and the address bar has to say where the player actually is
    const canonical = urlFor(startScreen, start, settingsRef.current.game);
    // ⚠️ COMPARE THE SEARCH TOO, not just the pathname. `pathFor` never emits a query,
    // so anything in one is consumed-and-finished — including the `?token=` a reset or
    // verification link arrives with. Comparing pathnames alone meant a token sitting on
    // an ALREADY-canonical path was never stripped: it stayed in the address bar, in the
    // history entry, and in anything that reads `location.href` (a copied link, a
    // referrer, an analytics beacon). Stripping it here is safe because `entryToken.ts`
    // captured it at MODULE LOAD, which is exactly why that file exists.
    // ⚠️ KEEP THE FRAGMENT. `pathFor` emits neither a query nor a hash, so replacing the URL
    // with it alone DELETED the hash — and the admin console's whole URL state lives there
    // (`#tab=users&user=<id>`, chosen precisely because App owns the path and the query). The
    // unprefixed `/admin` canonicalizes to `/decode/admin`, which is not equal, so EVERY
    // pasted console link was rewritten to a bare path before `Admin` mounted and opened on
    // Live. The query still goes: `?token=` is consumed at module load and must not survive.
    // ⚠️ EXCEPT THE GOOGLE SIGN-IN VERIFIER. Neon Auth returns from Google to this page with
    // `?neon_auth_session_verifier=…`, and the SDK trades it for the session when its first
    // `get-session` request STARTS, reading `location.search` at that moment, then deletes the
    // param itself. This effect used to strip it first on some loads (it is a race with the
    // session fetch), and the player landed back signed out. Someone already signed in to Google
    // never sees Google's page, so it looked like "Sign in with Google just reloads the page".
    const verifier = new URLSearchParams(window.location.search).get(AUTH_VERIFIER_PARAM);
    const target = verifier
      ? `${canonical}${canonical.includes('?') ? '&' : '?'}${new URLSearchParams({ [AUTH_VERIFIER_PARAM]: verifier })}`
      : canonical;
    if (window.location.pathname + window.location.search !== target) {
      replaceRoute(target + window.location.hash);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // reflect back/forward into state (no push — the URL already changed). A game
  // prefix change (…/decode/… ↔ …/chain/…) swaps the game too.
  useEffect(() => {
    if (!isWebHistory) return;
    const onPop = (): void => {
      const cur = settingsRef.current;
      const s = parsePath(window.location.pathname, cur.game);
      const link = s.screen === 'lobby' && !inDiscordActivity() ? addressRoom() : null;
      const here = link && backToRoomAddress();
      if (link && here) {
        setRoomSwitch({ ...link, game: s.game, from: here.code, name: here.name });
        return;
      }
      if (s.game !== cur.game) {
        const ns = enterGame(cur, s.game);
        setSettings(ns);
        saveSettings(ns);
      }
      if (s.screen === 'lobby' && !inDiscordActivity()) {
        const r = roomFromAddress(s.game);
        if (r) {
          setRoomAsk(r.ask ?? null);
          if (r.back) setPendingAutoJoin(r.back);
          if (r.name) setPendingLanName(r.name);
        }
      }
      setScreen(s.screen);
      setRoute({ replayId: s.replayId, username: s.username, sub: s.sub, dev: s.dev, query: routeQuery(s.screen, s.sub, window.location.search) });
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // keep <title>/description/canonical/og:url pointed at the CURRENT route. The
  // static tags in index.html describe the homepage (all a social scraper ever
  // gets); this is the rendering-crawler + browser-tab half of the same job.
  useEffect(() => {
    const path = pathFor(screen, route, settings.game);
    applyRouteMeta(screen, path, settings.game, ENTRY_HAS_GAME);
    // The page view rides the SAME effect, because it answers the same question this one
    // does — when a route becomes the current one — and a second effect on the same deps
    // would be a second place for that answer to drift. `pathFor` never emits a query string
    // and `trackPageview` scrubs the ids out of what it is given anyway; both halves are in
    // `src/pageviews.ts`, along with every gate that decides whether anything is sent at all.
    trackPageview(path, settings.game);
    // Google Analytics, production website only: a no-op everywhere else (`src/ga.ts`)
    gaPageview(path);
  }, [screen, route, settings.game]);

  // the site gate and the banner stack live beside this component (main.tsx): tell them
  // whether a match is on screen and which game the player is on
  useEffect(() => {
    setShellState({ inMatch: screen === 'game', replay: screen === 'replay', game: settings.game, screen, sub: route.sub });
    setGoHome(() => navigate('home'));
  });
  useEffect(() => () => setShellState({ inMatch: false, replay: false, screen: '' }), []);

  /* Mirror the two pad-nav preferences into the module store the navigation layer reads. The
     layer is mounted beside `<App/>` (main.tsx) and cannot see this state; `setPadNavPrefs` is a
     no-op when neither field moved, so this costs a comparison per render. */
  useEffect(() => {
    setPadNavPrefs(settings.bindings.pad);
  }, [settings.bindings.pad]);

  // surface the one-time Chain Reaction disclaimer on the first PLAY with CR loaded, not on the
  // switch itself (design review 22-06): firing on `settings.game` threw a blocking modal over
  // home before the player had done anything. The Play screen is where a match starts, and the
  // dialog is modal, so it is read before one can.
  useEffect(() => {
    setShowChainDisclaimer(screen === 'modes' && settings.game === 'chain' && !chainDisclaimerSeen());
  }, [screen, settings.game]);

  /**
   * The single way screens change — updates state AND the URL. `anchor` lands the page at that
   * element (`#anchor` in the address, `pageScroll.ts`); a navigation to the address already shown
   * (a re-click of the tab you are on) puts the page back at its top. Where the page lands otherwise
   * follows from `scrollPage` below, with nothing to do here.
   */
  const navigate = (next: Screen, args: Partial<RouteArgs> = {}, anchor: string | null = null): void => {
    const a: RouteArgs = { ...NO_ARGS, ...args };
    const game = settingsRef.current.game;
    // the PATH, so a board's query is not a different page; against the game ON SCREEN (`settings`, not
    // the ref `selectGame` has already moved), so another season's board is not a re-click
    const again = pathFor(next, a, game) === pathFor(screen, route, settings.game);
    setScreen(next);
    setRoute(a);
    setRoomSwitch(null);
    setRoomAsk(null);
    dropRoomAddress(); // left, or the match is starting: every way out but the browser's own Back is here
    if (next !== 'replay') {
      setReplayObj(null); // leaving the viewer drops the in-memory replay
      setReplayMatch(null); // ...and the moderation context it may have been opened with
    }
    if (isWebHistory) {
      const url = urlFor(next, a, game) + (anchor ? `#${anchor}` : '');
      if (window.location.pathname + window.location.search + (anchor ? window.location.hash : '') !== url) {
        // a match that was left cannot be gone back to, so the page after it takes its place. Where that page is
        // the one it was started from, stepping back is the same without listing it twice
        if (screen !== 'game') pushRoute(url);
        else if (cameFrom() === url) window.history.back();
        else replaceRoute(url);
      }
    }
    arrive(anchor, again);
  };

  /** Leaderboards' board changed IN PLACE (a filter, not a page): the address is replaced, not pushed,
   *  so Back leaves Records rather than stepping through every filter, and the pick is remembered */
  const setBoard = (q: BoardQuery): void => {
    const query = boardQueryString(q);
    rememberBoard(settingsRef.current.game, q);
    setRoute((r) => ({ ...r, query }));
    if (isWebHistory) {
      const url = urlFor('records', { ...NO_ARGS, sub: 'leaderboard', query }, settingsRef.current.game);
      if (window.location.pathname + window.location.search !== url) replaceRoute(url);
    }
  };
  /** a board opened from elsewhere (a toast, My records' tile): Leaderboards on it; `me` scrolls to your row */
  const openBoard = (board: BoardKey | null, me = false): void =>
    navigate('records', { sub: 'leaderboard', query: board ? boardQueryString({ ...DEFAULT_BOARD_QUERY, board, me }) : null });

  /** open a player's public profile page (/profile/<username>) */
  const openProfile = (username: string): void => navigate('profile', { username });

  /**
   * WHERE WRAPPED'S CLOSE GOES: back to the screen it was opened from, which is the history entry
   * before it, so Back and Close agree. Opened straight from a link (nothing before it in this app),
   * Close goes Home rather than off the site.
   */
  const wrappedFrom = useRef<{ screen: Screen; route: RouteArgs } | null>(null);
  useEffect(() => {
    if (screen !== 'wrapped' && screen !== 'game') wrappedFrom.current = { screen, route };
  }, [screen, route]);
  const closeWrapped = (): void => {
    const from = wrappedFrom.current;
    if (from && isWebHistory) window.history.back();
    else navigate(from?.screen ?? 'home', from?.route ?? {});
  };
  /** who is offered it, and when, is `wrappedEntry` (`src/wrapped.ts`); this only goes there */
  const openWrapped = (): void => navigate('wrapped');
  /** the rail and the home menu. PROFILE lands on its Appearance page — the "profile" half of
   *  the destination (`ProfileTabs`); the rest map one to one. */
  /** a phone's Profile opens on your own page, or on Account to sign in */
  const goNav = (n: ShellNav): void =>
    n !== 'profile'
      ? navigate(n === 'play' ? playHome : screenForNav(n), n === 'configure' && phonePages ? { sub: 'controls' } : {})
      : !phonePages
        ? navigate('account', { sub: 'appearance' })
        : viewerUsername
          ? navigate('profile', { username: viewerUsername })
          : navigate('account');
  const profileTab = (t: PhoneProfileTab): void =>
    t === 'overview' && viewerUsername ? navigate('profile', { username: viewerUsername }) : navigate('account', t === 'appearance' ? { sub: 'appearance' } : {});
  /** open a replay. `matchId` is passed only from the admin panel, where the match behind the
   *  replay is known and a moderator may need to correct what it scored. */
  const watchReplay = (replayId: string, matchId?: string): void => {
    setReplayMatch(matchId ?? null);
    navigate('replay', { replayId });
  };

  // a friend's room invite, waiting to be auto-joined by the Lobby screen it
  // navigates to. One-shot: Lobby clears it once its mount effect consumes it
  // (see `onAutoJoinConsumed`), so a later NORMAL visit to the same screen never
  // re-triggers the join.
  /**
   * A ROOM TO CREATE when the Lobby opens: Browse rooms' Private room / Public room, or Play's New
   * room (Private; the host can make it Public in the room). No dialog and no form in between: the
   * Lobby creates it on mount (`Lobby.create`). Reset when the Lobby is left.
   */
  const [roomCreate, setRoomCreate] = useState<{ listed: boolean } | null>(null);
  /** the server holds the one-screen room (`'rooms3'`): any member may take a finished room back */
  const [roomsV3, setRoomsV3] = useState(false);
  useEffect(() => {
    let alive = true;
    void serverCaps().then((c) => {
      if (alive) setRoomsV3(c.includes(ROOMS3_CAP));
    });
    return () => {
      alive = false;
    };
  }, []);
  /** Play's Setup popup: the tab it shows, or null while closed */
  /** Play's New robot popup */
  const [newRobot, setNewRobot] = useState(false);
  const [setupTab, setSetupTab] = useState<SetupTab | null>(null);
  const [pendingAutoJoin, setPendingAutoJoin] = useState<
    { room: string; config: RoomConfig; region?: string; typed?: boolean; /** join as a watcher */ watch?: boolean; /** say so when nobody has it open */ find?: boolean; settings?: RoomSettings; seat?: SeatClaim | null } | null
  >(addressed?.back ?? null);
  /** a room link somebody sent, waiting for the player to say yes (`RoomLinkAsk`) */
  const [roomAsk, setRoomAsk] = useState<AddressRoom | null>(addressed?.ask ?? null);
  /** ...or one opened while in a room, which stays open under the question (`RoomSwitchAsk`) */
  const [roomSwitch, setRoomSwitch] = useState<(AddressRoom & { game: GameId; from: string; name?: string }) | null>(null);
  /** a new Lobby for the room switched to: nothing of the one that was left carries over */
  const [lobbyVisit, setLobbyVisit] = useState(0);

  // DISCORD ACTIVITY: the home page offers a "Join Discord Lobby" button (with the
  // activity participants' avatars via the Embedded App SDK) that opens a LOBBY
  // BROWSER scoped to this activity — so more than one game can run at once instead
  // of everyone piling into a single four-seat room. `discordGroupId` (the sanitized
  // instance id) is the room GROUP the server lists by; `discordMainCode` is the
  // deterministic "main lobby" code so simultaneous first-joiners still converge on
  // one room. The KIND is pinned (versus); the SEASON is the room's own — the browser
  // reports it per room and the creator's pick for a new one — and is switched to
  // BEFORE the join, exactly as an accepted invite does, because the server refuses a
  // config-mismatched joiner and the Lobby renders the PLAYER's season, not the
  // room's. (Pinned to DECODE, the activity could not play Chain Reaction or BIOBUZZ,
  // and a BIOBUZZ player saw a BIOBUZZ lobby for a DECODE match.) All captured once at
  // mount; `discordInstanceId` also remembers the id for the tab, since the router
  // canonicalizes the launch URL to a bare path and a reload would otherwise lose it.
  const discordGroupId = useMemo(() => (inDiscordActivity() ? discordGroup() : ''), []);
  /**
   * ⚠️ "AM I IN AN ACTIVITY" AND "WHICH PARTY AM I IN" ARE DIFFERENT QUESTIONS, and only one
   * of them can fail.
   *
   * `discordGroupId` needs the INSTANCE ID, which arrives once on the launch URL and is then
   * remembered per tab. With third-party storage blocked (not merely partitioned) a reload
   * inside the activity loses it for good — a fresh document, a bare URL, no storage, and the
   * SDK cannot rescue it because `instanceId` comes from the same stripped query. Gating the
   * EMBED-SHAPED decisions on it therefore turned a blocked-storage reload into a page that
   * re-advertised sign-in and ranked, dropped the region pin, and hid its own Join button —
   * all things that are wrong inside an activity whether or not we know which party it is.
   *
   * So: anything about being EMBEDDED reads `inActivity`, which is host-based and cannot be
   * lost; only the things that genuinely need a party (the lobby browser's scope, the room
   * code) read `discordGroupId`, and they degrade to "no party" rather than to "not embedded".
   */
  const inActivity = useMemo(() => inDiscordActivity(), []);
  /** where Play is: a page of its own, or on a phone the lobby */
  const playHome: Screen = phonePages ? 'home' : 'modes';
  const discordMainCode = useMemo(
    () => (discordGroupId ? roomCodeForInstance(discordInstanceId()) : ''),
    [discordGroupId],
  );
  const [discordPeople, setDiscordPeople] = useState<DiscordParticipant[]>([]);
  useEffect(() => {
    if (!discordGroupId) return;
    return watchDiscordParticipants(setDiscordPeople);
  }, [discordGroupId]);
  /**
   * ⚠️ THE ACTIVITY HAS NO SCREEN TO DOWNLOAD BIOBUZZ ON, SO THE DOWNLOAD STARTS AT MOUNT.
   *
   * `preloadRoomPhysics`' own header states the deal: holding a match start on the 3D readiness
   * handshake is only tolerable because the wait is normally zero, and "it is zero exactly when
   * the chunks were fetched while the player was doing something else". On the web that is the
   * Lobby screen — you type a code, and its preload effect has run long before you press start.
   * In the embed the player types nothing: `enterDiscordRoom` auto-joins, so the Lobby's preload
   * and its auto-join run in the same commit and the 1.1 MB fetch starts at the instant the seat
   * does. BIOBUZZ is also the season the activity now OPENS on, so this is the default path, not
   * an edge of it.
   *
   * Both halves, because they are fetched at different doors and only one of them is in the
   * readiness gate: `preloadRoomPhysics` is the Rapier 3D solve the server waits for, and
   * `scene()` is the Three.js renderer, which is first requested at GameView mount — AFTER
   * `matchStart` — and leaves the canvas deliberately blank until it lands. With a 4-second
   * pre-countdown a cold participant could be blind through the opening of AUTO while the room
   * politely waited for the smaller half.
   *
   * Keyed on the season so a pick made inside the activity warms the right chunks, and safe to
   * repeat: `initPhysics3d` resolves the same in-flight promise and a dynamic import is cached.
   * Both are UNAWAITED and both swallow — nothing on screen depends on this, and the room's own
   * gate is where a load that never lands is answered.
   */
  useEffect(() => {
    if (!inActivity) return;
    void preloadRoomPhysics(settings.game).catch(() => {});
    void moduleFor(settings.game)
      .scene?.()
      .catch(() => {});
  }, [inActivity, settings.game]);
  /**
   * WARM THE 3D CHUNK WHILE THE PLAYER IS ON SOME OTHER SCREEN. The builder's turntable and a 3D
   * practice both open on the lazy Three.js chunk (~200 KB gz), which otherwise starts downloading
   * the moment that screen mounts. `preloadRoomView` gates on a game with a scene and on the 3D
   * view, so DECODE, Chain Reaction and 2D players fetch nothing. It measured as no gain against
   * localhost (2026-09-23), where there is no network to hide; the live site has one.
   *
   * THE FULL WARM (the 3D solve, the selected venue's files: ~2.5 MB for BIOBUZZ) only on Play and
   * the popups over it, where a match is a click away. Everywhere else, Home included, the chunk
   * alone: Home's stage draws from it anyway, and a visitor who only opens Home should not pay for a
   * match they never start.
   */
  const warmAll = screen === 'modes' || !!POPUPS[screen];
  useEffect(() => {
    let dead = false;
    let t = 0;
    let h = 0;
    const warm = (): void => preloadRoomView(settings.game, warmAll);
    // NOT INSIDE THE CAMERA FLY (2026-11-04): an idle callback fires between the fly's frames, and the
    // 3D physics chunk's evaluation was a 60–120 ms task in the middle of the first one at CPU ×4–×6
    // (`npm run firstload`). Play's fly starts in the same commit, before this effect runs.
    void stageAtRest().then(() => {
      if (dead) return;
      if (typeof requestIdleCallback !== 'function') t = window.setTimeout(warm, 2000);
      else h = requestIdleCallback(warm, { timeout: 5000 });
    });
    return () => {
      dead = true;
      clearTimeout(t);
      if (h && typeof cancelIdleCallback === 'function') cancelIdleCallback(h);
    };
  }, [settings.game, warmAll]);
  /**
   * PLAY'S ROBOT CARDS ARE DRAWN WHILE HOME IS IDLE (2026-11-02, owner: "Extreme lag when clicking
   * play for the first time"). Each card on Play carries a 3D picture, made on first sight, so the
   * first click made them all during the camera fly (at the player's own tier until the same day:
   * ~620 ms of shader compiles on Ultra). They are made here instead, after the boot screen has gone
   * (so not beside the stage's own first build) and on idle, into the cache Play reads.
   */
  useEffect(() => {
    if (screen !== 'home') return;
    const m = moduleFor(settings.game);
    if (!m.warmCards) return;
    let dead = false;
    let h = 0;
    const warm = (): void => m.warmCards?.([settings.spec, ...settings.savedRobots], settings.alliance);
    void afterBoot().then(() => {
      if (dead) return;
      h = typeof requestIdleCallback === 'function' ? requestIdleCallback(warm, { timeout: 8000 }) : window.setTimeout(warm, 2000);
    });
    return () => {
      dead = true;
      if (typeof cancelIdleCallback === 'function') cancelIdleCallback(h);
      else clearTimeout(h);
    };
  }, [screen, settings.game, settings.spec, settings.savedRobots, settings.alliance]);
  /**
   * PLAY'S PAGE IS REHEARSED WHILE HOME IS IDLE (2026-11-04, `PlayRehearsal.tsx`): once per game a
   * page, after the boot screen has gone and on idle, rendered in a transition so React yields between
   * slices. The first click on Play then mounts a page the engine has already been through: its
   * click task at CPU ×4 was 80–140 ms against under 50 for every later one, ~35 ms rehearsed
   * (`npm run firstload`).
   */
  const [rehearsing, setRehearsing] = useState<GameId | null>(null);
  const rehearsed = useRef(new Set<GameId>());
  useEffect(() => {
    if (screen !== 'home' || rehearsed.current.has(settings.game)) return;
    const game = settings.game;
    let dead = false;
    let h = 0;
    const go = (): void => {
      if (!dead) startTransition(() => setRehearsing(game));
    };
    void afterBoot().then(() => {
      if (dead) return;
      h = typeof requestIdleCallback === 'function' ? requestIdleCallback(go, { timeout: 6000 }) : window.setTimeout(go, 2500);
    });
    return () => {
      dead = true;
      if (typeof cancelIdleCallback === 'function') cancelIdleCallback(h);
      else clearTimeout(h);
      // a rehearsal cut short by leaving Home is dropped, not resumed on the way back (mid-fly)
      setRehearsing(null);
    };
  }, [screen, settings.game]);
  const endRehearsal = useCallback((): void => {
    performance.mark?.('dsim:play-rehearsed');
    setRehearsing((g) => {
      if (g) rehearsed.current.add(g);
      return null;
    });
  }, []);
  const joinDiscordLobby = (): void => navigate('discordlobbies');
  /** enter a specific Discord room (from the browser) — join-or-create, tagged with
   * the activity group so it shows in everyone else's lobby browser. `game` is the
   * season the room runs; switch to it first so the lobby, the start editor and the
   * robot all belong to the match about to be played. */
  const enterDiscordRoom = (code: string, game: GameId): void => {
    selectGame(game);
    /**
     * OUR OWN SEAT FIRST, A FRESH LOBBY SECOND.
     *
     * Leaving a room that has STARTED A MATCH and coming back was refused outright with
     * "Room is full or a match is already in progress." — reproduced against a real server:
     * leave/rejoin is fine while the room is still a lobby, and refused the moment a match
     * exists, clearing on its own only once the 45s reconnect grace expires (and not at all
     * while somebody else is still playing in there).
     *
     * The server DOES hand a returning player their seat back, but that path is gated on a
     * signed-in account (`if (user)` at the join handler), and the embed cannot sign in
     * because Discord's CSP blocks auth. The web never feels this: its players are usually
     * signed in, and a stuck one just makes a room with a new code. The activity has neither
     * escape — `roomCodeForInstance` is deterministic, so every re-entry targets the one room
     * for the whole voice channel.
     *
     * `rejoin` is the signed-out reclaim the protocol already has: the client id is the proof,
     * because the server minted it and told nobody else. So if this is the room our own saved
     * record names, reclaim the seat; if that is refused (grace expired, match over, seat
     * taken), fall through to the ordinary join rather than a dead end — by then the room has
     * usually recycled into a lobby anyway.
     */
    const freshLobby = (): void => {
      setPendingAutoJoin({ room: code, config: { kind: 'versus', game } });
      navigate('lobby');
    };
    const held = loadActiveGame();
    if (held && held.room.toUpperCase() === code.toUpperCase()) {
      rejoinGame(held, freshLobby);
      return;
    }
    /**
     * ⚠️ EVERYTHING THAT IS NOT THAT RECLAIM GOES THROUGH `guardStart`, and the ORDER is the
     * whole point — this must not be wrapped around the reclaim above.
     *
     * `guardStart`'s first branch blocks on `loadActiveGame()`, which is exactly the record the
     * reclaim is built on, so wrapping the whole function would answer "reclaim my seat in this
     * room" with the "you're already in a game" dialog about that same seat. The reclaim IS the
     * dialog's Rejoin button, taken automatically because the activity knows the room is ours.
     *
     * Every other way into a room is guarded (`onCustomRoom`, `onRanked`, `onRecordRun`, the
     * results screen's Queue again); this one was not, and the server's counterpart is gated on
     * `if (user)`, which the embed can never satisfy. Two guards therefore had NO backstop here:
     *
     *  • ONE LIVE GAME. "Create a separate lobby", and any other row in the browser, joined a
     *    second room while the first seat was still held — so an alliance drove beside a
     *    coasting ghost robot for the whole reconnect grace, nothing ever sent `abandon`, and
     *    `saveActiveGame` then overwrote the single-slot record, losing the pointer the reclaim
     *    above needs. The dialog offers Rejoin or Leave match, and Leave is the frame that
     *    actually releases the seat.
     *  • THE VERSION GATE. `join` carries no `build` (only the ranked queue segregates by one),
     *    so a voice channel left open across a deploy puts mixed builds in one authoritative
     *    room, predicting against different sim constants. `guardStart` is where the refresh
     *    prompt lives.
     *
     * Maintenance and an illegal start pose are also covered by it, and those two the server
     * does refuse on its own — they are a better error, not a missing one.
     */
    guardStart(freshLobby);
  };
  // a name typed on the LAN Play entry card, waiting to seed the Lobby screen it
  // navigates to (`initialName`). One-shot like `pendingAutoJoin` above: cleared on
  // both exits from the Lobby screen it seeds, so a later NORMAL visit shows the
  // ordinary displayName/teamName default instead of a stale LAN-screen name.
  const [pendingLanName, setPendingLanName] = useState<string | null>(addressed?.name ?? null);
  // a RATED challenge waiting to be queued under its party token. Same one-shot
  // shape as pendingAutoJoin and for the same reason: the Matchmaking screen
  // consumes it on mount, so a later ordinary visit to /ranked is an ordinary
  // ranked queue rather than a resurrected challenge.
  const [pendingChallenge, setPendingChallenge] = useState<PendingChallenge | null>(null);
  const startChallenge = (c: PendingChallenge): void => {
    // A challenge names its own GAME, and the recipient accepts it from wherever
    // they already were — which is not necessarily the same game. Switch before
    // queueing: the matchmaker buckets by game, so a challenge queued under the
    // wrong one can never pair with its other half, and the pair simply waits for
    // each other until they give up.
    selectGame(c.game);
    setPendingChallenge(c);
    navigate('matchmaking');
  };

  /**
   * ACCEPT a challenge. The two rated formats have no room to join — they resolve
   * through the matchmaker — so this is the fork between "open a lobby" and "go
   * wait in the ranked queue under this token". `challengeOf` owns that decision,
   * so the sender's path and this one can't drift into disagreeing about what a
   * format means.
   */
  const onJoinInvite = (invite: RoomInvite): void => {
    // A PHONE IN A ROOM IS ASKED FIRST (owner, 2026-12-26). Here, so the list and the toast both ask;
    // `.ph-room` is on the page exactly while the phone is in a room (`PhoneRoom`)
    if (
      document.querySelector('.ph-room') &&
      !window.confirm(`Leave this room to play with ${invite.from.handle ?? `@${invite.from.username}`}?`)
    )
      return;
    // Accepting CONSUMES the challenge. The server also clears it once we actually
    // join the room (or, for a rated format, once the matchmaker stages the match
    // this token produced) — that half covers every client, including one that
    // predates this call — but doing it here too means OUR OWN friends list stops
    // showing "waiting to accept" the moment we act on it, rather than after the
    // next poll finds the server already agrees. Fire-and-forget: a failed dismiss
    // here just leaves the row for the server-side clear (or its TTL) to catch.
    void dismissRoomInvite(invite.id).catch(() => {});
    const challenge = challengeOf(invite, invite.from.username ?? invite.from.handle ?? '');
    if (challenge) {
      startChallenge(challenge);
      return;
    }
    // Same rule as a rated challenge: the INVITE names the game, and accepting it
    // from the other one would leave the app configured for a game the room isn't
    // playing — right room, wrong robot, wrong field.
    selectGame(invite.game);
    const config: RoomConfig = { kind: invite.kind, game: invite.game };
    if (invite.kind === 'record' && invite.record) config.record = invite.record;
    // GO WHERE THE ROOM IS. A custom code is bare, so a socket opened without the host's
    // region lands on whichever machine is nearest to US — and if the two of us picked
    // different servers, that machine has no such room and cheerfully makes an empty one
    // with the same code. Older invites carry no region and fall back to the old behaviour.
    setPendingAutoJoin({ room: invite.room, config, region: invite.region ?? undefined });
    navigate(invite.kind === 'record' ? 'duorecord' : 'lobby');
  };

  // "Challenge a friend": the invite has already gone out (FriendsProvider) — drop
  // the challenger into the freshly-created room as host, waiting for them to join.
  // Same one-shot pendingAutoJoin the invite-recipient path uses. `kind` picks the
  // destination: a `record` challenge is a duo co-op run, everything else is a
  // custom versus match — mirroring `onJoinInvite`'s routing for the recipient.
  const hostForChallenge = (code: string, game: GameId, kind: RoomKind): void => {
    // the HOST's own region — the same one stamped on the invite that just went out, so
    // both sides are aimed at one machine by construction rather than by agreement
    const region = selectedServer()?.region || undefined;
    if (kind === 'record') {
      setPendingAutoJoin({ room: code, config: { kind: 'record', record: 'duo', game }, region });
      navigate('duorecord');
    } else {
      setPendingAutoJoin({ room: code, config: { kind: 'versus', game }, region });
      navigate('lobby');
    }
  };

  // when signed in, mirror settings to the account (debounced) as well as local
  const [accountUserId, setAccountUserId] = useState<string | null>(null);
  /** sign-in state for the practice-upload flush, which is async and outlives a render */
  const signedInRef = useRef(false);
  /** one flush at a time — a sign-in and a finished run can land together */
  const flushingPractice = useRef(false);
  /** a flush was asked for while one was running — the running one takes another pass */
  const flushPracticeAgain = useRef(false);
  /** the same guard for the LAN backlog, which drains on exactly the same two triggers */
  const flushingLan = useRef(false);
  // the account's PUBLIC display name (the mutable `handle` behind leaderboards and
  // /profile), which is NOT `user.name` — that's the immutable Neon Auth sign-up name.
  // Lifted here so the header pill and the Profile page read the same source; before
  // this, the pill showed the stale auth name forever after a rename.
  // `undefined` = not resolved yet (render nothing rather than flashing the auth name,
  // which would show the very bug this fixes on every page load); `null` = no handle set.
  const [handle, setHandle] = useState<string | null | undefined>(undefined);
  // the signed-in account's own username (for Profile to hide friend/block actions
  // on your own page) — fetched alongside `handle`, same call, just also kept.
  const [viewerUsername, setViewerUsername] = useState<string | null>(null);
  // is this account an admin? (server-authorized against ADMIN_USER_IDS) — gates the
  // Admin entry; the server independently enforces every admin action
  const [isAdmin, setIsAdmin] = useState(false);
  /** the account the status above last answered for (null: signed out, which needs no fetch). It is
   *  compared with the CURRENT account, so the render after a sign-in is "not answered yet" at once,
   *  not one effect later. */
  const [adminFor, setAdminFor] = useState<string | null | undefined>(undefined);
  const adminChecked = adminFor === accountUserId;
  useEffect(() => {
    if (!accountUserId) {
      setIsAdmin(false);
      setAdminFor(null);
      return;
    }
    let cancelled = false;
    fetchAdminStatus().then((s) => {
      if (cancelled) return;
      setIsAdmin(s.isAdmin);
      setAdminFor(accountUserId);
    });
    return () => {
      cancelled = true;
    };
  }, [accountUserId]);

  // THE CARD PAGE'S ENTRY POINTS: Home's card, the profile menu's row and dot, and the one-time
  // invitation. Opening the page clears the dot and the invitation for this account and year.
  const wrappedUi = useWrappedEntry(accountUserId, isAdmin);
  useEffect(() => {
    if (screen === 'wrapped' && accountUserId) wrappedStore.opened(accountUserId);
  }, [screen, accountUserId]);
  // "Sign in to see your year" on Home: once the account is in, land on the page
  useEffect(() => {
    if (accountUserId && screen === 'home' && wrappedStore.takeSignIn() && !wrappedClosed()) navigate('wrapped');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accountUserId, screen]);
  // the winter decor, and the card that asks about it. ONE INVITATION A VISIT: a visit that opens with the
  // winter card owed leaves the Wrapped one for the next. Not in an activity, whose storage may not last.
  const winter = useWinter();
  // ...AND NONE in a visit that opened with another first step (setup, a phone's tutorial offer), or while that offer is up
  const offered = phonePages && !!moduleFor(settings.game).tutorial && !tutorialSeen(settings.game);
  const [firstStep] = useState(setup || offered);
  const winterAsk = useWinterUnasked() && !inActivity && !firstStep && !offered;
  const [winterFirst] = useState(() => winterUnasked() && !inActivity);
  const winterQuiet = useQuiet(screen === 'home' && winterAsk && !!winter);
  const inviteQuiet = useQuiet(screen === 'home' && wrappedUi.invite && !winterFirst && !firstStep && !offered);

  // load the account's display handle once per sign-in. Kept out of AccountSync's
  // effect on purpose: that one is guarded by a module-level `syncedUser` so settings
  // are fetched at most once per session (it prevents a remount clobbering unsaved
  // edits), and the handle shouldn't inherit that guard's retry semantics.
  useEffect(() => {
    if (!accountUserId) {
      setHandle(undefined);
      setViewerUsername(null);
      return;
    }
    let cancelled = false;
    fetchProfile(accountUserId)
      .then((p) => {
        if (!cancelled) {
          setHandle(p.handle);
          setViewerUsername(p.username);
        }
      })
      // no game server (or it's asleep) — fall back to the auth name in the pill
      .catch(() => {
        if (!cancelled) setHandle(null);
      });
    return () => {
      cancelled = true;
    };
  }, [accountUserId]);

  const saveTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  // restore the player's preferred server region (from local settings, or synced
  // from the account once AccountSync applies it) so every connect uses it
  useEffect(() => {
    if (settings.preferredServerId) setSelectedServer(settings.preferredServerId);
  }, [settings.preferredServerId]);

  /** store `next` as it is: `update` without the importer gate's write-back, for a reset */
  const commit = (next: GameSettings): void => {
    // keep the legacy audio booleans in step with the volume sliders before this
    // blob reaches localStorage or the account (old clients read only those two)
    // ...and keep `lastStandardSpec` in step, the standard robot ranked and record runs fall back
    // to while the active one is an import (this is the one choke point every settings write
    // passes through, so it is the one place that can see a standard robot go by)
    const s = rememberStandardRobot(settingsRef.current, syncAudioMirrors(next));
    setSettings(s);
    saveSettings(s);
    if (accountUserId) {
      clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(() => void saveAccountSettings(s), 700);
    }
  };
  /** every settings write from a screen: screens are shown `shown`, so where the importer is closed a
   *  write made against the standard robot standing in for a stored import keeps that import active
   *  (`keepImportActive`) and moves an edited standard robot into `lastStandardSpec` */
  const update = (next: GameSettings): void =>
    commit(importerOn ? next : keepImportActive(settingsRef.current, shownRef.current, next));

  /**
   * "EQUIP NOW" ON A COSMETIC — put a claimed decal (or any axis key) on the ACTIVE robot, the
   * same edit the builder's own swatch makes. Settings-side only: the server strips anything
   * the account does not hold at the next join (`stripUnentitledCosmetics`), and the claim
   * that precedes this is what makes the account hold it. Read through `settingsRef` because
   * the dialog's callback outlives the render that created it.
   */
  const equipCosmetic = (id: string): void => {
    const i = id.indexOf(':');
    const axis = id.slice(0, i);
    const key = id.slice(i + 1);
    if (axis !== 'decal' && axis !== 'chassisColor' && axis !== 'accent' && axis !== 'plate' && axis !== 'plateFont') return;
    // the robot on screen: where the importer is closed, the standard one standing in for an import
    const cur = shownOf(settingsRef.current);
    update({ ...cur, spec: { ...cur.spec, [axis]: key } });
  };

  /**
   * Switch the ACTIVE game (and its saved loadout), safely for a caller that is
   * about to `navigate` in the same tick.
   *
   * `settingsRef.current` is assigned BEFORE `update`, because `update` is a
   * setState that will not have landed by the synchronous `navigate` that follows
   * — and `navigate` builds its URL from the ref. Without it the app switched to
   * Chain Reaction while the address bar still read /decode/…, and since the URL is
   * authoritative for the game on load, a refresh from there landed back in the
   * wrong one. Both callers (the parked-queue takeover and an accepted challenge)
   * are exactly that shape.
   */
  const selectGame = (g: GameId): void => {
    const s = settingsRef.current;
    if (s.game === g) return;
    const next = enterGame(s, g);
    settingsRef.current = next;
    update(next);
  };

  /**
   * THE EVENT TOASTS (`src/eventToasts.ts`, drawn beside this component by `EventToasts`). A click
   * opens the page the toast is about; a record or a rating names its GAME, so the leaderboard
   * opens on that game's board, switching season if it has to, the way the season picker does.
   * Read through a ref because the toast host outlives every render.
   */
  const toastNavRef = useRef<(t: ToastTarget) => void>(() => {});
  toastNavRef.current = (t: ToastTarget): void => {
    if (t.to === 'donate') return navigate('donate');
    if (t.to === 'rewards') {
      // the claim dialog comes back on the page where badges are worn
      reopenRewards();
      return navigate('account', { sub: 'appearance' });
    }
    const g = (GAME_IDS as readonly string[]).includes(t.game) && gameVisible(t.game as GameId) ? (t.game as GameId) : null;
    if (g) selectGame(g);
    // the toast names its board (a solo record, a 2v2 rating); one that does not opens the last board
    openBoard(t.board ?? null);
  };
  useEffect(() => {
    setToastNavigator((t) => toastNavRef.current(t));
    return () => setToastNavigator(null);
  }, []);
  useEffect(() => {
    setToastPrefs({
      me: accountUserId,
      community: settings.communityToasts !== false,
      visible: (g) => (GAME_IDS as readonly string[]).includes(g) && gameVisible(g as GameId),
    });
  }, [accountUserId, settings.communityToasts]);

  const onSyncUser = useCallback((id: string | null) => setAccountUserId(id), []);
  const onSyncLoad = useCallback((s: GameSettings) => {
    // the URL is authoritative for the ACTIVE game — keep the currently-selected
    // game when the account's saved settings load in, so a /chain deep-link isn't
    // reverted to whatever game the account last saved.
    const g = settingsRef.current.game;
    const next = enterGame(s, g);
    setSettings(next);
    saveSettings(next);
  }, []);
  const onSyncSeed = useCallback(() => void saveAccountSettings(settingsRef.current), []);

  // the multiplayer game this browser is currently in (persisted to localStorage), so
  // the player can REJOIN it after navigating away and is stopped from starting a 2nd.
  const [activeGame, setActiveGame] = useState<ActiveGameRef | null>(() => loadActiveGame());
  // the server refused to give a saved seat back — the match ended or its grace lapsed.
  // Declared here rather than with the other overlays below because `rejoinGame` sets it.
  const [rejoinGone, setRejoinGone] = useState(false);
  /** why the match somebody pressed Watch on cannot be watched (`spectateRoom`) */
  const [watchGone, setWatchGone] = useState<string | null>(null);
  /** the Watch press still waiting for its match: one at a time */
  const watchTry = useRef<WebSocketTransport | null>(null);
  const [watchWait, setWatchWait] = useState(false);
  const cancelWatch = (): void => {
    watchTry.current?.close();
    watchTry.current = null;
    setWatchWait(false);
  };
  // A backgrounded ranked search that PAIRED. The match will not wait — the server
  // holds the slot for RANKED_JOIN_GRACE_MS and then forfeits it — so this takes the
  // screen back rather than offering a choice, and a solo run in flight is discarded
  // (deliberate: a practice run is worth less than the rated match it would cost).
  const parkedQueue = useParkedQueue();

  /** enter a networked game: remember it (for rejoin + the single-game guard), then
   * show the game screen. Solo play never calls this (it has no session). */
  const beginSession = (s: NetSession, kind: ActiveGameRef['kind'], coop = false): void => {
    if (s.room && s.clientId) {
      const ref: ActiveGameRef = {
        room: s.room,
        region: s.region,
        clientId: s.clientId,
        seatToken: s.seatToken,
        start: {
          seed: s.seed,
          setups: s.setups,
          yourRobotId: s.localRobotId,
          game: s.game,
          // ⚠️ THE ROOM'S PHYSICS, and it has to be here. This object is the handshake a REJOIN
          // rebuilds its whole session from, and it is written out field by field — so a field
          // that is missing is a room the returning client silently plays on the wrong solve.
          // Measured: rejoining a 3D room built a 2D world, predicted a different game from the
          // one the server was scoring, and never latched `physicsPending`.
          physics: s.physics,
          runLength: s.runLength, // an auto-only room: a rejoin that dropped it would predict a TELEOP the server never runs
          // ⚠️ AND THE MATCH GENERATION, for the same reason and with a worse symptom. The
          // server drops an `input` stamped with a stale generation, so a session rebuilt
          // without this one came back as 0 against a room on 1 and EVERY command was
          // discarded: prediction moved the robot, each snapshot snapped it back, and the
          // returning driver could not move at all. Measured against a local server on
          // 2026-09-19 — 0.000 in of travel without it, 38.7 in with it.
          gen: s.gen,
          ranked: s.ranked,
          intros: s.intros,
          // ⚠️ AND WHO IS IN THE SEATS — the third field to be listed here for the reason the
          // two above it were. The symptom is the mildest of the three (a returning driver's
          // labels fall back to chassis names, so everyone in a room of default builds is
          // labelled the same thing) but the hole is identical: this object is written field by
          // field and a field nobody copies is a field the rejoined session never has.
          drivers: s.drivers,
          region: s.region,
        },
        ranked: s.ranked,
        kind,
        savedAt: Date.now(),
      };
      saveActiveGame(ref);
      setActiveGame(ref);
    }
    setSession(s);
    setSessionKind(kind);
    setSessionCoop(coop);
    navigate('game');
  };

  /** reconnect to and re-enter the match this browser last left (reclaims our held
   * server slot within its reconnect grace; fails cleanly to the "connection lost"
   * panel if the slot is already gone). */
  const rejoinGame = (ref: ActiveGameRef, onGone?: () => void): void => {
    // ⚠️ ONE REJOIN AT A TIME. The wait below lasts up to `REJOIN_SHOW_MS` with the player
    // still on the screen they clicked from, so a second click built a second session, and
    // `setSession` dropped the first one without disposing it: a live socket holding the seat.
    if (rejoiningRef.current) return;
    // the HOST's region if the ref recorded one, ours otherwise — the same rule every other
    // room-opening path uses. A bare code with no hint lands on whichever machine anycast
    // puts nearest to US, which is not where the room we are rejoining lives.
    const region = roomJoinRegion(ref.region, selectedServer()?.region ?? '');
    const params: Record<string, string> = { room: ref.room };
    if (region) params.region = region;
    let transport: WebSocketTransport;
    try {
      transport = new WebSocketTransport(gameServerUrlWith(params));
    } catch {
      clearActiveGame();
      setActiveGame(null);
      return;
    }
    // send `rejoin` on the FIRST open (ServerSession only re-sends it on reconnects);
    // the server reattaches our held slot and a snapshot resyncs us
    /**
     * ⚠️ `caps` IS NOT OPTIONAL ON A REJOIN, AND LEAVING IT OFF LOCKED PLAYERS OUT OF 3D ROOMS.
     *
     * The server gates a `'3d'`-physics room on `'bb3d'` at every door it has, and `rejoin` is
     * one of them (`physicsAllowed(r.physics, msg.caps)`). This frame advertised nothing, so a
     * current client returning to its own live 3D match was answered with "Update DSIM to play
     * this room." — measured in a browser on 2026-09-18, and invisible in the smoke suite
     * because the lane tests the SERVER's four doors and this is the client's side of one.
     * The field has existed on the message type since Day 2 for exactly this; nothing sent it.
     */
    transport.onOpen(() =>
      transport.send(
        encodeMsg({ t: 'rejoin', room: ref.room, clientId: ref.clientId, caps: CLIENT_CAPS, seatToken: ref.seatToken }),
      ),
    );
    saveActiveGame(ref); // the seat is this tab's now: one still reconnecting elsewhere reads that and stops
    const s = new ServerSession(transport, false, ref.start, ref.clientId, ref.room, false, ref.seatToken ?? '');
    rejoiningRef.current = s;
    /**
     * A REJOIN THE SERVER REFUSES GOES BACK TO THE MENU, IT DOES NOT PARK ON A DEAD CARD.
     *
     * The record was already forgotten here — otherwise Home offers the same dead match
     * every time it opens — but the player was left on the game screen behind the
     * "connection lost" panel, which is a screen about a connection that is fine. They
     * pressed Rejoin and the answer is that the match is over; say that and put them
     * where they can start another one.
     *
     * ⚠️ ON THE REFUSAL, NOT ON `failed`. `failed` is also how an ordinary mid-match drop
     * ends (the retry budget ran out), and yanking somebody out of a real game they are
     * still in would be much worse than the dead card. `slotRefused` is `rejoined: ok=false`
     * and nothing else. The ref still goes on either, because a match we cannot reach is
     * not one to keep offering.
     */
    /**
     * ⚠️ THE GAME SCREEN OPENS ON AN ANSWER, NOT ON A HOPE.
     *
     * This used to `navigate('game')` on the line after the socket was constructed, so a STALE
     * record — the common case, since a record outlives the match it names — threw the player
     * into the full-screen match view and bounced them out again one round-trip later. On a
     * fresh document that flash is not just cosmetic: mounting `GameView` starts the 3D physics
     * and Three.js fetches and takes a WebGL context, all of it orphaned when the bounce lands.
     * Inside the activity it is the FIRST thing a returning player sees, because JOIN MAIN
     * LOBBY goes through the reclaim above.
     *
     * The proof we wait for is authoritative SNAPSHOTS FLOWING (`snapHz`), which is the one
     * positive signal a refused rejoin can never produce: the server closes the socket on
     * `rejoined: ok=false`. `waitingFor` cannot stand in — a session is born `connected` — and
     * `takeSnapshot` is destructive, so reading it here would steal the first frame from the
     * controller.
     *
     * `REJOIN_SHOW_MS` is the OTHER exit, and it exists so a quiet-but-alive room still opens:
     * snapshots normally begin within a round-trip and `snapHz` lands ~100 ms later, so a
     * second and a half is slack, not a wait anyone sits through. The poll is also what times
     * the refusal, so it is fast enough to be one: at 400 ms it added most of the visible flash.
     */
    const REJOIN_SHOW_MS = 1500;
    const openedAt = Date.now();
    /** the screen the player is standing on while we wait — see `show` */
    const from = screenRef.current;
    let shown = false;
    /** the wait is over: let the next rejoin through (the poll outlives a `show`, see below) */
    const settle = (): void => {
      if (rejoiningRef.current === s) rejoiningRef.current = null;
    };
    const show = (): void => {
      if (shown) return;
      /**
       * SOMETHING ELSE MAY HAVE MOVED THEM FIRST. `setSession` below is immediate (it is what
       * wires `onLobby`), so a room that recycled while we waited answers with `t: 'lobby'`,
       * `backToRoomLobby` takes the player to the room's lobby, and the session is torn down.
       * Navigating to `game` after that renders the match view over a null session.
       */
      if (screenRef.current !== from) {
        /**
         * ⚠️ AND A SESSION NOBODY WILL SHOW IS A SEAT NOBODY IS IN. A player who walked away
         * during the wait was left holding a live socket that kept the seat, behind no screen.
         * Unless the recycle above took it: `backToRoomLobby` released the socket to the lobby
         * (and cleared `rejoiningRef`), and closing it would pull the lobby's connection.
         */
        if (rejoiningRef.current === s) {
          s.dispose();
          if (sessionRef.current === s) {
            setSession(null);
            setSessionKind(null);
            setSessionCoop(false);
          }
        }
        window.clearInterval(watch);
        settle();
        return;
      }
      // ⚠️ CONSUMED ONLY ONCE IT ACTUALLY NAVIGATES. Setting this before the bail above meant
      // a player who moved during the wait disabled `show` for good — and `setSession` has
      // already run, so they were left holding a live session, a live socket and a held seat
      // with no screen showing any of it.
      shown = true;
      settle();
      navigate('game');
    };
    const watch = window.setInterval(() => {
      const st = s.status();
      if (!st.failed) {
        if (st.snapHz !== null || Date.now() - openedAt >= REJOIN_SHOW_MS) show();
        return;
      }
      window.clearInterval(watch);
      settle();
      // another tab has the match now: its record is that tab's too, and the match view says so
      if (st.taken) {
        show();
        return;
      }
      clearActiveGame();
      setActiveGame(null);
      // an ordinary drop, not a refusal: the player really is in that match, so open it and
      // let the HUD's own "connection lost" panel say so.
      if (!s.slotRefused()) {
        show();
        return;
      }
      setEditMobileLayout(false);
      s.dispose();
      setSession(null);
      setSessionKind(null);
      setSessionCoop(false);
      /**
       * A CALLER THAT HAS SOMEWHERE BETTER TO SEND THEM GETS TO. The Discord Activity
       * does: its room code is deterministic, so a seat it cannot reclaim is a room it
       * can simply walk back into as a fresh lobby — and a match that ENDED while the
       * player was away is exactly that case. Told "that match is over" there, they
       * would be reading a dead end about a room that is open again.
       */
      if (onGone) {
        onGone();
        return;
      }
      setRejoinGone(true);
      navigate('home');
    }, 120);
    window.setTimeout(() => {
      window.clearInterval(watch);
      settle();
    }, 30_000);
    setSession(s);
    setSessionKind(ref.kind);
    // a duo run rejoined has more than one robot on the roster; a solo one does not
    setSessionCoop(ref.kind === 'record' && (ref.start.setups?.length ?? 1) > 1);
  };

  /**
   * SPECTATE a live match read-only. Opens a socket to the room, sends `spectate`,
   * and builds a spectator ServerSession from the `matchStart` the server returns.
   * Never saved as an "active game" (it isn't yours to rejoin).
   *
   * `region` matters for CUSTOM rooms: their codes are bare (no `<region>-` prefix
   * for the proxy to route on), so a socket opened without it lands on whichever
   * machine is nearest to the WATCHER and reports no such room. Callers that
   * already know the host region (the Watch Live cards, a friend's match, the
   * admin list) pass it; the code box looks it up first.
   */
  const spectateRoom = (code: string, region?: string): void => {
    /*
     * A PLAYER-MADE ROOM IS WATCHED FROM ITS OWN SCREEN. This socket only ever listened for
     * `matchStart`, so a friend's room that was still a lobby showed nothing at all until its host
     * started, and then the field jumped in. A custom code (bare, six characters) goes to the Lobby,
     * which shows the room and hands the match to a watcher's session when it starts. A matchmaker
     * code is a match already, and keeps this path.
     */
    const bare = normalizeRoomCode(code);
    if (isValidRoomCode(bare)) {
      setPendingAutoJoin({ room: bare, config: { kind: 'versus', game: settings.game }, region, watch: true });
      navigate('lobby');
      return;
    }
    cancelWatch();
    let transport: WebSocketTransport;
    try {
      const r = roomJoinRegion(region, selectedServer()?.region ?? '');
      transport = new WebSocketTransport(
        gameServerUrlWith(r ? { room: code, region: r } : { room: code }),
      );
    } catch {
      return;
    }
    watchTry.current = transport;
    setWatchWait(true);
    const lobby = new LobbyClient(transport);
    const gone = (why: string): void => {
      transport.close();
      watchTry.current = null;
      setWatchWait(false);
      setWatchGone(why);
    };
    lobby.on('error', gone);
    lobby.on('closed', () => gone('The server can’t be reached. Check your connection and try again.'));
    lobby.on('matchStart', (m) => {
      watchTry.current = null; // the session's now
      setWatchWait(false);
      const s = new ServerSession(transport, false, m, lobby.clientId, code, true);
      setSession(s);
      setSessionKind(null); // spectating — no run of our own to restart
      navigate('game');
    });
    lobby.spectate(code);
  };

  /** Controls → "Customize touch controls": drop into Free Drive with the on-screen
   * layout editor already open, so you position controls on the real field. */
  const editTouchControls = (): void => {
    update({ ...settings, mode: 'free' });
    setEditMobileLayout(true);
    navigate('game');
  };

  /**
   * START THE TUTORIAL (roadmap item 6) — from the Modes page's first-run card, or from Controls.
   *
   * `settings` is NOT touched: `GameView` forces free drive for the run itself and leaves the
   * player's Practice setup exactly as they left it. The flag lives in React state rather than in
   * settings, so it does not persist, does not sync to the account, and does not survive a reload
   * onto a screen that has no idea which step was staged.
   *
   * GUARDED like every other way into a run (`guardStart`): a stale build or a scheduled restart
   * blocks a tutorial the same as it blocks a ranked match.
   */
  const startTutorial = (): void =>
    guardStart(() => {
      setTutorialRun(true);
      navigate('game');
    });

  /**
   * A SOLO PRACTICE run finished — keep it.
   *
   * DEVICE FIRST, account second, and the order is the point: solo practice is the primary
   * OFFLINE mode and works signed out, so a run that only survived when an upload succeeded
   * would make the offline mode depend on being online. The local copy is what the player
   * watches; the upload is what follows them to another device.
   *
   * The score stored is the one its results screen leads with (`practiceScore`): with nobody
   * opposing, the NET one, earned minus the fouls this robot itself committed.
   */
  const keepPracticeRun = (replay: Replay, result: ReplayResult, pace?: PaceCurve): void => {
    const kept = savePracticeRun(replay, result);
    // the run's pace curve, made while it was played, under the key the pace looks it up by: a
    // new best is raced from the very next match instead of after a re-simulation. A dynamic
    // import because the store reaches the replay simulator (`replayFidelity`), which is not in
    // the first download; the game screen that hands this over has already loaded it.
    if (kept && pace) {
      void import('./pace/store').then(({ curveKey, storeCurve }) =>
        storeCurve(curveKey(`l:${kept.id}`), kept.game, pace),
      );
    }
    // the homepage's games-played counter, signed in or not (the upload below is account-only)
    reportPlayed(replay.game ?? 'decode', 'practice');
    // Do not upload THIS run directly — flush the whole backlog instead, which includes it.
    // One path to the server means a run that failed on its own attempt is retried by the
    // next flush rather than being lost, and it is the same code either way.
    void flushPracticeRuns();
  };

  /**
   * Send every practice run the account does not yet have.
   *
   * The upload is the half that can fail, and for reasons that have nothing to do with the
   * run: signed out when it was played, offline, or — routinely, since the game server is a
   * Fly app that auto-stops when idle — a machine still cold-booting when the match ended.
   * So uploading is not a step in finishing a run, it is a backlog that gets drained whenever
   * draining is possible: after a run, and whenever a session appears.
   *
   * SEQUENTIAL, and it STOPS on the first failure. Ten parallel POSTs at a server that is not
   * answering is ten timeouts and no more information than one; the rest keep their place in
   * the backlog for next time.
   */
  const flushPracticeRuns = async (): Promise<void> => {
    if (!signedInRef.current) return;
    /* A TRIGGER THAT ARRIVES MID-FLUSH IS NOT DROPPED. The running pass iterates the backlog it
       read when it STARTED, so a run finished while it was uploading (or a second trigger,
       e.g. `online` right after sign-in) used to wait for the NEXT trigger — which, for a run
       played offline, might be the next match. It asks for one more pass instead. */
    if (flushingPractice.current) {
      flushPracticeAgain.current = true;
      return;
    }
    flushingPractice.current = true;
    try {
      do {
        flushPracticeAgain.current = false;
        for (const meta of pendingPracticeUploads()) {
          const replay = loadPracticeReplay(meta.id);
          if (!replay) continue; // body evicted by the local cap — nothing left to send
          const run = await uploadPracticeRun(replay, meta.score, meta.game);
          // stop on the first failure, and do not spin: a rerun asked for now would fail too
          if (!run) {
            flushPracticeAgain.current = false;
            break;
          }
          markPracticeUploaded(meta.id, run.id);
        }
      } while (flushPracticeAgain.current && signedInRef.current);
    } finally {
      flushingPractice.current = false;
    }
  };

  /**
   * A SELF-HOSTED (LAN) MATCH FINISHED — keep it, if this device is the one hosting.
   *
   * The owner's rule for this feature is "whoever is hosting the match from the computer",
   * and this is where it is enforced: exactly ONE client in a LAN room keeps and uploads the
   * match. There is no dedup to do on the cloud side because there is only ever one uploader.
   *
   * ⚠️ **A LAN SERVER WRITES NOTHING.** It runs with a blank `DATABASE_URL` by construction
   * (`electron/lanHost.cjs`), so if this client does not keep the match, nothing anywhere
   * does. Device first and account second, exactly like practice — and for a sharper reason:
   * a venue's wifi is at its worst at the final whistle, on a network with forty phones on
   * it, and the host is required to be SIGNED IN but not to be ONLINE.
   *
   * THREE CONDITIONS, and each one is load-bearing:
   *   - `lanActive() || tabHosting()` — the two ways a match can be self-hosted, and BOTH have
   *     to be listed or the newer one silently keeps nothing. `lanActive()` is a room reached
   *     by ADDRESS (the desktop app, `npm run lan`); `tabHosting()` is a room this very tab is
   *     running over WebRTC (`docs/lan-webrtc.md`), which sets no LAN server because there is
   *     no address to set. Neither is true of a CLOUD match, which is written by the server
   *     that ran it — keeping a second copy here would file an unofficial duplicate of an
   *     OFFICIAL match.
   *   - `isHost()` — the one-uploader rule above. A guest and a spectator keep nothing.
   *   - `matchId` — the archive capability, which the room sends to the HOST'S SOCKET ALONE
   *     (`matchArchive`; see the protocol note). A guest never has one, so this condition now
   *     enforces the one-uploader rule a second time and from the server's side rather than
   *     this client's. An older LAN server mints none either, and an unkeyed row would be
   *     re-uploaded as a NEW match on every retry — skipping is the safe half of that trade.
   */
  const keepLanRun = (info: MatchResultInfo, sess: NetSession): void => {
    if ((!lanActive() && !tabHosting()) || !sess.isHost() || !info.matchId) return;
    // NAMES, not account ids. The people in a LAN room are mostly not signed in on this
    // server — it has no accounts at all — so the roster is what the match itself carries.
    // The cloud re-sanitizes every field of this; see `server/api.ts`.
    const participants: LanParticipant[] = sess.setups.map((su) => ({
      name: su.spec.name || `Driver ${su.id}`,
      teamName: su.spec.teamName || undefined,
      teamNumber: su.spec.teamNumber || undefined,
      alliance: su.alliance,
      drivetrain: su.spec.drivetrain,
    }));
    saveLanRunLocal(info.matchId, info.replay, info.result.score, participants);
    // the homepage's games-played counter: a LAN server has no database, so its host counts it
    reportPlayed(info.replay.game ?? 'decode', 'lan', sess.setups.length >= 4 ? '2v2' : '1v1');
    // Same as practice: never upload THIS match directly — drain the backlog, which contains
    // it. One path to the cloud means a failure is retried by the next flush.
    void flushLanRuns();
  };

  /**
   * Send every self-hosted match the account does not yet have.
   *
   * The twin of `flushPracticeRuns`, down to stopping on the first failure — see its note for
   * why sequential. The failure modes are if anything more routine here: a LAN match is played
   * in a gym, and the whole point of the feature is that it works when the internet does not.
   */
  const flushLanRuns = async (): Promise<void> => {
    if (!signedInRef.current || flushingLan.current) return;
    flushingLan.current = true;
    try {
      for (const meta of pendingLanUploads()) {
        const replay = loadLanReplay(meta.id);
        if (!replay) continue; // body evicted by the local cap — nothing left to send
        const run = await uploadLanRun(meta.matchId, replay, meta.score, meta.participants, meta.game);
        // 'refused' is a VERDICT about this match, not about the connection: the cloud already
        // holds this match id under another account, or will never take this body. Retire it
        // and carry on — stopping here would park the whole backlog behind an item that can
        // never drain, and every match played after it would stay on the device forever.
        if (run === 'refused') {
          markLanRefused(meta.id);
          continue;
        }
        if (!run) break;
        markLanUploaded(meta.id, run.id);
      }
    } finally {
      flushingLan.current = false;
    }
  };

  /**
   * Hand the live session its end-of-match callback.
   *
   * ONE registration point for every way a session is made — a lobby room, a record run, a
   * matchmaker assignment, a spectate — which is the reason it lives here rather than beside
   * each `new ServerSession`. `onMatchResult` REPLACES, so re-running this is free.
   *
   * Keyed on the SESSION alone, deliberately: everything the callback reads is either a module
   * function (`lanActive`, the `lanRuns` store) or a ref (`signedInRef`), so there is no
   * render-scoped value to go stale — unlike `onPracticeRun`, which closes over `signedIn`.
   */
  useEffect(() => {
    if (!session) return;
    session.onMatchResult?.((info) => keepLanRun(info, session));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session]);

  /** RECORD runs: abandon this run and immediately start a fresh one.
   *
   * Deliberately a full teardown + re-entry, NOT an in-place world rebuild. A
   * record run is hosted on the server, so resetting the world client-side leaves
   * the server running the old match: snapshots snap the world back, reconcile
   * replays stale pre-reset inputs, and the robot fights its own prediction —
   * the stuck/jittery drivetrain this feature was pulled for. Re-entering makes a
   * NEW room, which is the same path a first run takes and carries no such risk.
   * RecordRun connects on mount, so this costs one reconnect, not a menu trip.
   */
  const restartRun = (): void => {
    /**
     * ⚠️ TELL THE SERVER THE OLD RUN IS OVER, AND FORGET IT LOCALLY — both halves used to
     * be missing, and both became visible the moment the single-game lock started actually
     * holding (it was released at match start by `startLoop`'s old `stop()` call, so for
     * months it bound nothing).
     *
     * The server half: the new run is a join on a BRAND-NEW `rec-` code, so the old room's
     * lock is still registered against this account until its own socket close is processed.
     * `abandon` is the same frame the you-have-a-game-in-progress card sends and it needs no
     * reply. It is sent on the LIVE session's socket before it is disposed, so it cannot race
     * the new connection. The server also yields a solo record hold at the door now, so this
     * is belt and braces rather than the only defence — but it is the half that keeps the old
     * room from sitting on a lock it no longer has any use for.
     *
     * The local half: `activeGame` still named the run we are walking away from, so Home went
     * on offering to rejoin a match that no longer exists.
     */
    session?.abandonSlot?.();
    clearActiveGame();
    setActiveGame(null);
    session?.dispose();
    setSession(null);
    setSessionKind(null);
    navigate('record');
  };

  /**
   * TAKEOVER. A parked search paired while the player was elsewhere: pull them onto
   * the matchmaking screen, which adopts the socket and carries on into the
   * pre-match strategy window.
   *
   * It does NOT ask. The server holds the slot for RANKED_JOIN_GRACE_MS and then
   * forfeits it, so a dialog would just be a way to lose the match slowly. Anything
   * in progress is discarded — per the product call, a solo run in flight is worth
   * less than the rated match it would otherwise cost.
   */
  /**
   * Open the matchmaking screen FOR THE PARKED SEARCH, restoring its game first.
   *
   * The parked queue is the authority on which game the match is for, not
   * `settings.game` — the player is free to wander into the other game while
   * waiting, and that is the entire point of parking. Adopting the queue without
   * this switched the app to the CURRENT game: queue Chain Reaction, start a DECODE
   * run, and the takeover came up as DECODE for a Chain Reaction match (wrong
   * ready-up, wrong robot, wrong field). Both ways into the queue screen — the
   * automatic takeover and the bar's View button — go through here.
   */
  const openParkedQueue = (): void => {
    const q = peekQueue();
    if (q) selectGame(q.game);
    navigate('matchmaking');
  };

  useEffect(() => {
    if (!parkedQueue?.found) return;
    // already there: the screen adopts any parked search reactively, not only on mount
    // (`Matchmaking`'s adopt effect), so there is nothing for this to do
    if (screenRef.current === 'matchmaking') return;
    sessionRef.current?.dispose();
    setSession(null);
    setSessionKind(null);
    // ABANDON whatever was in flight, for real. A record run is server-hosted, so
    // it leaves behind a rejoin record AND a held server slot; keeping either would
    // have this ranked match refused as a "second game" by the very guards that
    // exist to stop you starting one. The run is discarded by design here — it is
    // worth less than the rated match it would otherwise cost.
    clearActiveGame();
    setActiveGame(null);
    openParkedQueue();
    // `navigate` and the setters are stable for this component's life
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [parkedQueue?.found]);

  useEffect(() => {
    sessionRef.current = session;
  }, [session]);
  useEffect(() => {
    screenRef.current = screen;
    cancelWatch(); // gone elsewhere, their own match included: a late answer must not take the screen
  }, [screen]);

  /**
   * ---- BACK TO THE ROOM'S OWN LOBBY ----------------------------------------------
   *
   * A custom room used to be worth exactly one game. Everything about the ROOM was frozen
   * at the first start: a rematch replays that roster, so a group that lost a player, or
   * wanted to swap sides, had to mint a new code and all re-join it. The room is now
   * recycled in place instead — the server clears its world and puts it back in the lobby
   * state, keeping every seat.
   *
   * WHICH MEANS THE SOCKET MUST SURVIVE THE SCREEN CHANGE. We hold a seat the server is
   * still counting; closing the connection would give it up and make everyone re-join the
   * room they never left (and lose it outright if it filled in between). So the session
   * `release()`s the transport rather than disposing it, and the Lobby adopts the same
   * connection — the mirror image of the handover `Lobby.handleStart` makes on the way in.
   */
  const [resumedRoom, setResumedRoom] = useState<ResumedRoom | null>(null);

  const backToRoomLobby = (spectator = false): void => {
    const s = session;
    if (!s?.release || !s.room || !s.clientId) return;
    // a rejoin still waiting on this session no longer owns it: the socket is the lobby's now
    if (rejoiningRef.current === s) rejoiningRef.current = null;
    const transport = s.release();
    setEditMobileLayout(false);
    setSession(null);
    setSessionKind(null);
    setSessionCoop(false);
    // the match is over and the room no longer holds one: there is nothing to rejoin, and
    // leaving the record behind would offer Home a "rejoin your match" that cannot work.
    clearActiveGame();
    setActiveGame(null);
    // ⚠️ THE SEAT'S SECRET TRAVELS WITH THE SOCKET: no `welcome` is re-sent on it, and a lobby
    // that dropped it built the next match's session with an empty token, so every rejoin,
    // Home rejoin card and Abandon was refused for this seat from the room's second match on.
    setResumedRoom({
      transport,
      code: s.room,
      region: s.region,
      clientId: s.clientId,
      seatToken: s.seatToken ?? '',
      spectator,
      roster: s.lastRoster?.() ?? null,
    });
    navigate('lobby');
  };

  /**
   * EVERY MEMBER FOLLOWS THE ROOM, not just whoever pressed the button.
   *
   * `requestLobby` only ASKS; the room answers all of its clients at once (`t: 'lobby'`), and
   * that answer is what moves each of them. Driving the screen change off the press instead
   * would leave the rest of the room staring at a results screen for a match the server no
   * longer has — and would move the host even on a request the server refused (a rated room,
   * a result still being written, a member too old to understand the recycle).
   *
   * ⚠️ RE-REGISTERED ON EVERY SESSION, never mount-only: `onLobby` REPLACES, and a callback
   * captured on the first render reads the session that render had. That is the same trap
   * `onPracticeRun` fell into.
   */
  useEffect(() => {
    session?.onLobby?.((_clientId, spectator) => backToRoomLobby(spectator));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session]);

  /** tear the session down without deciding where to go next */
  const leaveSession = (): void => {
    setEditMobileLayout(false);
    /**
     * ⚠️ A SOLO RECORD RUN YOU WALK OUT OF IS OVER, SO STOP OFFERING TO REJOIN IT.
     *
     * `dispose()` is a CLEAN close (1000/1005), and `Room.detach` reaps a solo record room
     * on one rather than holding it for the reconnect grace — the room is gone before the
     * menu has finished rendering. Keeping the record left Home offering a Rejoin that the
     * server answers `rejoined: ok=false` to, which is a button whose only outcome is an
     * error. Every OTHER kind holds its seat for the grace, so their record stays and the
     * offer is real: a custom or ranked match is still there to go back to, and in ranked
     * going back is what stops the away ticks accruing against your standing.
     */
    const soloRecord = sessionKind === 'record' && !sessionCoop;
    if (soloRecord && !session?.status().taken) clearActiveGame();
    session?.dispose();
    setSession(null);
    setSessionKind(null);
    setSessionCoop(false);
    // a match that FINISHED (or whose slot is gone) clears its rejoin record in
    // GameView; a mid-match exit keeps it so Home can offer "rejoin your match".
    setActiveGame(loadActiveGame());
  };

  const exitGame = (): void => {
    leaveSession();
    setTutorialRun(false);
    // A TEST DRIVE goes back to the importer it came from, which finds its draft intact
    const drive = testDriveRef.current;
    if (drive) {
      setTestDrive(null);
      navigate('robotimport', { sub: drive.back });
      return;
    }
    const comp = compReturnRef.current;
    if (comp) {
      compReturnRef.current = null;
      navigate('competitions', { sub: `${comp}/matches` });
      return;
    }
    // TO PLAY, NOT HOME (2026-11-01, a user-perspective audit): every match but a test drive and a
    // competition's is started from Play, which is where the next one starts and the robot is changed;
    // Home cost a one-second camera fly and a click to get back there
    navigate(playHome);
  };

  /**
   * Straight from the results screen back into the ranked queue.
   *
   * The alternative was MENU → Play → Ranked, three screens to do the thing most
   * people want after a ranked match. It is the counterpart to REMATCH beside it:
   * that one plays the SAME people again, this one finds new ones.
   *
   * GUARDED FIRST, torn down second. `guardStart` is what stops a new run when a
   * newer build has shipped or maintenance is biting, and if it blocks, the player
   * has to still be on the results screen — leaving the session first would drop
   * them onto a dead one.
   */
  const queueAgain = (): void =>
    guardStart(() => {
      leaveSession();
      navigate('matchmaking');
    });

  // a newer client build shipped while this tab stayed open: prompt to refresh when
  // the player STARTS a run (never mid-run), so they aren't stuck on a stale version
  const newVersion = useNewVersion();
  const [pendingStart, setPendingStart] = useState<(() => void) | null>(null);
  /** the next `/game` mount runs the TUTORIAL (see `startTutorial`), cleared on the way out. */
  const [tutorialRun, setTutorialRun] = useState(false);
  /**
   * THE IMPORTER'S TEST DRIVE: free drive with the robot being imported, which is NOT the active
   * robot (it may never be saved). React state for the tutorial's reason: not a preference, not
   * synced, gone on a reload. `back` is the editor route to return to (a library id, or null).
   */
  const [testDrive, setTestDrive] = useState<{ spec: RobotSpec; back: string | null } | null>(null);
  const testDriveRef = useRef(testDrive);
  /** A COMPETITION MATCH returns to its competition's page, not home (see `exitGame`). Set when
   *  the match starts from the play screen, cleared on the way out. */
  const compReturnRef = useRef<string | null>(null);
  testDriveRef.current = testDrive;
  /**
   * LEAVING THE MATCH SCREEN WITHOUT MENU. Browser Back, the phone's back gesture and Forward are
   * a `popstate`, which only swaps `screen`: what a start had staged for that one mount stayed
   * set, and the NEXT Solo practice mounted `GameView` as the tutorial, as the importer's test
   * drive or with the touch-layout editor open. `exitGame` clears the same four before it
   * navigates, so after MENU this runs to no effect. The session is left by the effect below.
   */
  const leftScreenRef = useRef(screen);
  useEffect(() => {
    const was = leftScreenRef.current;
    leftScreenRef.current = screen;
    if (was !== 'game' || screen === 'game') return;
    setTutorialRun(false);
    setTestDrive(null);
    setEditMobileLayout(false);
    compReturnRef.current = null;
  }, [screen]);
  /**
   * ⚠️ AND THE SESSION IS LEFT TOO. Back used to leave the `ServerSession` open with nothing rendering
   * it (socket, 300 ms ping timer, seat attached), and Rejoin then built a second one over it.
   * `backToRoomLobby` nulls the session in the same batch as its `navigate`, so a released socket is
   * never disposed here; `exitGame` leaves first, so after MENU the ref is already null; the replay
   * path (`onWatchReplay`) now really does tear it down on the way out, as its comment says.
   */
  const sessionLeftScreenRef = useRef(screen);
  useEffect(() => {
    const was = sessionLeftScreenRef.current;
    sessionLeftScreenRef.current = screen;
    if (was !== 'game' || screen === 'game') return;
    if (sessionRef.current) leaveSession();
    // `leaveSession` is re-created every render and reads this render's session, which is the one
    // `sessionRef` holds in this same commit
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screen]);
  // a scheduled server restart is live (admin notice): don't let anyone START a new
  // game / queue — they'd just get dropped by the restart. People already in a game
  // are untouched (this only guards the start actions). Info notices don't block.
  const notice = useServerNotice();
  // MAINTENANCE LOCKDOWN. The server refuses regardless (that is what makes it a
  // lockdown rather than a suggestion); this stops a player from clicking into an
  // error they could have been told about first. Admins are exempt on both sides.
  const maintenance = usePresence()?.maintenance ?? null;
  // ...and an ACCESS GROUP the lockdown lists passes too, which only the site status knows
  const lockPasses = useSiteState().access?.passes ?? false;
  const lockedOut = !!maintenance?.biting && !isAdmin && !lockPasses;
  const restartPending =
    !!notice && notice.kind === 'restart' && (notice.until === undefined || notice.until > Date.now());
  const [startBlocked, setStartBlocked] = useState(false);
  // set when the player tries to start a new game while one is already in progress —
  // drives the "you have a game in progress" overlay (rejoin or abandon)
  const [blockedByActive, setBlockedByActive] = useState(false);
  // which game it is, so the overlay can name it and say what leaving costs
  const blockedKind = blockedByActive ? (loadActiveGame() ?? activeGame)?.kind : undefined;
  // set when a game start is refused because the active custom start pose is illegal
  // for the current chassis (block-and-warn instead of silently snapping at spawn)
  const [badStart, setBadStart] = useState(false);
  // Guards EVERY game entry — local (free/solo) AND server-provided (record, duo,
  // ranked, custom room). Even though the server snaps an illegal pose legal at
  // spawn, the player configured it for a DIFFERENT chassis, so we refuse to start
  // anywhere and send them to fix it rather than relocating their robot silently.
  const guardStart = (go: () => void): void => {
    /**
     * start-pose legality, per game: DECODE's G304 setup rules / CR's G04 Lab Area.
     *
     * ⚠️ THROUGH `settingsRef`, NOT `settings` — a caller may have just switched season.
     * `enterDiscordRoom` calls `selectGame(game)` on the line above this guard, because the
     * room's season is the room's, and `selectGame` writes the ref before it queues the state
     * update. Read from the render's `settings` instead, the guard would measure the pose of
     * the season the player is LEAVING against that season's rules, and refuse entry to a
     * BIOBUZZ room over a DECODE pose the player is not about to use.
     */
    // (`shownOf`: the robot the run will field, which is what the pose must be legal for)
    const cur = shownOf(settingsRef.current);
    const startOk = startSelectionLegal(cur.game, cur.spec, cur.alliance, cur.startPose);
    if (loadActiveGame()) setBlockedByActive(true);
    else if (lockedOut) setStartBlocked(true);
    else if (restartPending) setStartBlocked(true);
    else if (!startOk) setBadStart(true);
    else if (newVersion) setPendingStart(() => go);
    else go();
  };

  /**
   * THE IMPORTER'S TEST DRIVE (`ImportEditor`): free drive with the robot being imported.
   *
   * Every `guardStart` guard but ONE: start-pose legality. The run spawns on the named anchor
   * (`GameView` clears `startPose` for it), so a custom pose tuned for another chassis is not in
   * play and must not block it.
   */
  const startTestDrive = (spec: RobotSpec, back: string | null): void => {
    const go = (): void => {
      setTestDrive({ spec, back });
      navigate('game');
    };
    if (loadActiveGame()) setBlockedByActive(true);
    else if (lockedOut || restartPending) setStartBlocked(true);
    else if (newVersion) setPendingStart(() => go);
    else go();
  };

  /**
   * ABANDON THE IN-PROGRESS GAME — and say so to the server, which is the half that
   * used to be missing.
   *
   * This only ever cleared the BROWSER's record. That was harmless for as long as the
   * server's single-game lock was inert, and it is not inert any more: the lock is
   * registered when a match begins and released at finalize, drop or stop, so a slot
   * abandoned from the menu went on holding it for the rest of the reconnect grace.
   * The player pressed a button that said the game was gone and the next thing they
   * started was refused — "you already have a game in progress, rejoin or leave it
   * first" — advice about a game the UI had just told them did not exist.
   *
   * One frame on a throwaway socket, and nothing waited on: the local record is
   * dropped either way, because a player who cannot reach the server is not helped by
   * being kept in a room they have left. The socket closes as soon as the frame is out
   * (`abandon` is answered with nothing by design — see the protocol note).
   */
  const abandonActiveGame = (): void => {
    const ref = loadActiveGame();
    if (ref) {
      // the HOST's region if the ref recorded one, ours otherwise — the same rule every
      // other room-opening path uses (see `rejoinGame`).
      const region = roomJoinRegion(ref.region, selectedServer()?.region ?? '');
      const params: Record<string, string> = { room: ref.room };
      if (region) params.region = region;
      try {
        const t = new WebSocketTransport(gameServerUrlWith(params));
        t.onOpen(() => {
          t.send(encodeMsg({ t: 'abandon', room: ref.room, clientId: ref.clientId, seatToken: ref.seatToken }));
          // let the frame leave before the socket does
          window.setTimeout(() => t.close(), 250);
        });
        // never leave a socket dialling forever on a server that is not answering
        window.setTimeout(() => t.close(), 5000);
      } catch {
        /* no reachable server — the local record still goes */
      }
    }
    clearActiveGame();
    setActiveGame(null);
    setBlockedByActive(false);
  };

  const multiplayer = gameServerConfigured();
  // ranked needs a real account (ELO/leaderboard). accountUserId is set by
  // AccountSync on sign-in and stays null when auth is off, so signed-out and
  // no-auth builds both lock ranked — custom rooms stay open to everyone.
  const signedIn = accountUserId !== null;
  /**
   * Sign-in resolves ASYNCHRONOUSLY, and practice runs are kept whether or not anyone was
   * signed in when they were played. So the moment an account appears is exactly when the
   * backlog can move — runs from before the session resolved, from a signed-out session, and
   * from any attempt that hit a cold or unreachable server.
   */
  useEffect(() => {
    const wasSignedIn = signedInRef.current;
    signedInRef.current = signedIn;
    if (signedIn) {
      void flushPracticeRuns();
      // the LAN backlog drains on exactly the same trigger, and for a sharper version of the
      // same reason: a host who signed in after the scrimmage still owns those matches
      void flushLanRuns();
    } else if (wasSignedIn) {
      // SIGNING OUT CANCELS A PARKED RANKED QUEUE. The queue outlives the matchmaking screen
      // by design (`queueKeeper` is a module singleton), so without this it keeps searching
      // under an account that is gone and takes the screen back on a match nobody can play.
      //
      // ⚠️ THE EDGE IS LOAD-BEARING — a bare `if (!signedIn)` would be wrong. `AccountSync`
      // unmounts on every trip out to a match (and remounts between the shell and the ranked
      // screen), which is exactly the trip that parks a queue, and this effect re-runs on the
      // way back; only a real signed-in → signed-out TRANSITION means the account went away.
      // `Matchmaking` keys its staged-match record on the same edge.
      dropQueue();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signedIn]);

  /**
   * AND AGAIN THE MOMENT THE NETWORK COMES BACK.
   *
   * The whole premise of self-hosted play is that it works where the internet does not, so the
   * match that most needs uploading is the one played with no connection at all — and until
   * this existed the backlog moved only on a sign-in or on the END of a LATER match. A host who
   * played a scrimmage in a gym, closed the laptop, and opened it at home on wifi had to play
   * another match before last night's went anywhere.
   *
   * ⚠️ `online` is a COARSE signal: it fires when the machine gets a network interface, which
   * is not the same as being able to reach the cloud (a captive portal is the obvious case). So
   * this is an EXTRA trigger and never the only one — both flushes stop on the first failure
   * and leave the backlog intact, so a wrong guess costs one request.
   */
  useEffect(() => {
    const onOnline = (): void => {
      void flushPracticeRuns();
      void flushLanRuns();
    };
    window.addEventListener('online', onOnline);
    // a verified email is the one fix for a practice save the server refused (403
    // `email_unverified`), and that refusal left the backlog waiting
    const onVerified = (): void => void flushPracticeRuns();
    window.addEventListener(EMAIL_VERIFIED_EVENT, onVerified);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener(EMAIL_VERIFIED_EVENT, onVerified);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The lobby's Back did these resets itself; the app bar and the trail leave without it.
  useEffect(() => {
    if (screen !== 'lobby') return;
    return () => {
      setResumedRoom(null);
      setPendingLanName(null);
      setRoomCreate(null);
      setRoomAsk(null);
    };
  }, [screen]);

  // the shell's right-hand cluster and trail, hoisted so the pre-connection pages (`popupShell` below) share them
  const right = authEnabled ? (
    <ProfileMenu
      handle={handle}
      preferredServerId={settings.preferredServerId ?? selectedServerId()}
      onChangeServer={(id) => update({ ...settings, preferredServerId: id })}
      onAccount={() => navigate('account')}
      onAppearance={() => navigate('account', { sub: 'appearance' })}
      wrapped={
        wrappedUi.entry === 'open' || wrappedUi.entry === 'preview'
          ? { entry: wrappedUi.entry, unseen: wrappedUi.unseen, onOpen: openWrapped }
          : undefined
      }
    />
  ) : (
    <ServerMenu
      value={settings.preferredServerId ?? selectedServerId()}
      onChange={(id) => update({ ...settings, preferredServerId: id })}
    />
  );
  /** the game picked on Home, or on a phone's Play: its own loadout, and its address */
  const pickGame = (g: GameId): void => {
    update(enterGame(settings, g));
    if (isWebHistory) {
      const path = pathFor(screen, route, g);
      if (window.location.pathname !== path) pushRoute(path);
    }
  };
  const freeDrive = (): void =>
    guardStart(() => {
      update({ ...settings, mode: 'free' });
      navigate('game');
    });
  /** the popup this screen is over Play, if it is one (`POPUPS`): a competition's own page is not */
  const popup = (screen === 'competitions' && route.sub) || (screen === 'lan' && !lanOn) ? undefined : POPUPS[screen];
  /** the menu stage's view (`MenuStage.tsx`): Home's corner shot, Play's robot, or none */
  // a small window's Home is the pre-stage page, in the normal shell (owner, 2026-10-18)
  const narrow = usePhone();
  /** A PHONE'S LOBBY is Home and Play in one (owner, 2026-12-26), and what lies behind Play's popups */
  const phoneLobby = phonePages && (screen === 'home' || !!popup);
  const phoneModes = phonePages && screen === 'modes';
  const phoneBuilder = phonePages && screen === 'configure' && route.sub === 'robot';
  /** the phone pages with a frame of their own (`PhonePage`); any other shell page is put in one */
  const phoneSettings = phonePages && screen === 'configure' && !phoneBuilder;
  const phoneRecords = phonePages && screen === 'records';
  const phoneProfile = phonePages && (screen === 'profile' || screen === 'account' || screen === 'accountreset' || screen === 'accountverify');
  const stageView: StageView | null =
    phoneLobby || phoneModes || phoneBuilder ? 'setup' : screen === 'home' ? (narrow ? null : 'home') : screen === 'modes' || popup ? 'setup' : null;
  /** the bar's trail, which is also where "up" goes (`crumbs.ts`). Under a popup it is Play's. */
  const crumbs = crumbsFor(popup ? 'modes' : screen, route.sub, route.username);
  /** EVERY PHONE PAGE'S BACK IS THE LOBBY, wherever it was opened from (owner, twice, 2026-12-26) */
  const phoneBack = (): void => navigate('home');
  const profilePhone: PhoneProfileNav = { onBack: phoneBack, onTab: profileTab, username: viewerUsername };
  /** close a popup: back to the Play list it opened from (a Discord activity's room goes to its lobby list) */
  const closePopup = (): void => navigate(screen === 'lobby' && inActivity && discordGroupId ? 'discordlobbies' : playHome);
  /** the frame a popup screen draws its pre-connection states in, passed where `shell` used to be */
  const popupShell = (body: ReactNode, locked = false): JSX.Element => (
    <PopupPanel label={popup ?? ''} onClose={locked ? undefined : closePopup} phone={phonePages}>
      {body}
    </PopupPanel>
  );
  /** the year card, on Home and on a phone's lobby */
  const homeWrapped: ComponentProps<typeof HomeMenu>['wrapped'] =
    wrappedUi.entry === 'signin'
      ? authEnabled
        ? { entry: 'signin', unseen: true, onOpen: openWrapped }
        : undefined
      : wrappedUi.entry
        ? { entry: wrappedUi.entry, unseen: wrappedUi.unseen, onOpen: openWrapped }
        : undefined;
  /** what every Play page is given: the desktop's, and a phone's lobby and modes page */
  const playProps: PlayProps = {
    settings: shown,
    activeGame: activeGame ? { kind: activeGame.kind } : null,
    onRejoin: () => {
      const ref = loadActiveGame();
      if (ref) rejoinGame(ref);
      else setActiveGame(null);
    },
    // THE FIRST-RUN OFFER. Absent for a game with no tutorial.
    onTutorial: moduleFor(settings.game).tutorial ? startTutorial : undefined,
    onChange: update,
    onEditRobot: () => {
      setNewRobot(false);
      showRobotBuild();
      navigate('configure', { sub: 'robot' });
    },
    onNewRobot: () => setNewRobot(true),
    onImport: importerOn ? (id) => navigate('robotimport', { sub: id ?? null }) : undefined,
    multiplayer,
    signedIn,
    onFreeDrive: freeDrive,
    onSoloMatch: () =>
      guardStart(() => {
        update({ ...settings, mode: 'match' });
        navigate('game');
      }),
    onRecordRun: () => guardStart(() => navigate('record')),
    onDuoRecord: () => guardStart(() => navigate('duorecord')),
    onRanked: () => guardStart(() => navigate('matchmaking')),
    onCustomRoom: () =>
      guardStart(() => {
        setRoomCreate({ listed: false });
        navigate('lobby');
      }),
    onSetup: () => setSetupTab('match'),
    onGame: pickGame,
    onQueue: openParkedQueue,
    onBrowse: () => navigate('rooms'),
    onLan: () => navigate('lan'),
    onCompetitions: () => navigate('competitions'),
    compete: !inActivity,
  };
  /** a phone's Ranked is not a popup: it is a panel in the modes card's place, with the rest of Play live */
  const phoneRanked = phonePages && screen === 'matchmaking';
  const rankedPanel = (body: ReactNode): JSX.Element => (
    <section className="ds-panel ph-play-side ph-ranked" aria-label="Ranked">
      {body}
    </section>
  );
  const runSetup = (): void => {
    setSetupPending(true);
    setSetup(true);
    navigate(playHome);
  };
  const finishSetup = (): void => {
    setSetupPending(false);
    setSetup(false);
  };

  /**
   * Wrap a FULL-SCREEN surface so the "you are still queued" indicator survives it.
   *
   * The bar itself is mounted inside the menu shell, which these screens replace
   * outright — so the moment you started a practice match or a record run, the one
   * thing telling you a ranked search was still live disappeared. That is precisely
   * the situation the background queue exists to create, which made it the worst
   * possible place to hide it. `overlay` renders the compact top chip instead of
   * the bottom bar (see QueueBar).
   */
  const fullScreen = (node: JSX.Element): JSX.Element => (
    <>
      <QueueBar onOpen={openParkedQueue} overlay />
      {node}
    </>
  );

  if (setup && screen === (phonePages ? 'home' : 'modes'))
    return (
      <Suspense fallback={null}>
        <FirstSetup
          phone={phonePages}
          settings={shown}
          onChange={update}
          onGame={pickGame}
          onTutorial={
            moduleFor(settings.game).tutorial
              ? () => {
                  finishSetup();
                  startTutorial();
                }
              : undefined
          }
          onDone={finishSetup}
        />
      </Suspense>
    );

  // full-screen surfaces (outside the shell)
  if (screen === 'game') {
    return fullScreen(
      // FRIEND NOTIFICATIONS OVER A MATCH (owner, 2026-10-12). The provider also reports `match` to
      // friends, which is what the heartbeat above did for this screen.
      <FriendsProvider
        signedIn={signedIn}
        activity="match"
        game={settings.game}
        sound={settings.audio.volume.master > 0}
        onHostRoom={hostForChallenge}
        onQueueChallenge={startChallenge}
      >
      <FriendToasts inMatch onOpenProfile={openProfile} onJoinInvite={onJoinInvite} />
      <GameView
        settings={shown}
        session={session}
        signedIn={signedIn}
        onExit={exitGame}
        onSettingsChange={update}
        editLayout={editMobileLayout}
        onLayoutDone={phonePages && editMobileLayout ? () => navigate('configure', { sub: 'controls' }) : undefined}
        tutorial={tutorialRun}
        testDrive={testDrive?.spec}
        onRestartRun={sessionKind === 'record' && !sessionCoop ? restartRun : undefined}
        recordMode={session && sessionKind === 'record' ? (sessionCoop ? 'duo' : 'solo') : undefined}
        userId={accountUserId}
        onWatchReplay={(r, tick) => {
          setReplayObj(r);
          setReplayTick(tick ?? 0);
          setReplayTab(null);
          // capture the seat NOW: `session` is torn down on the way out of the game
          setReplayRobot(session?.localRobotId ?? null);
          navigate('replay');
        }}
        onPracticeRun={keepPracticeRun}
        onSignIn={() => navigate('account')}
        onQueueAgain={queueAgain}
        /* CUSTOM ROOMS ONLY. A ranked room is the matchmaker's pairing and re-opening it
           would hand a rated match a roster nobody was matched into; a record run already
           restarts into a fresh room of its own. `requestLobby` is also absent on an older
           session, so this is undefined rather than a button that does nothing. */
        onBackToLobby={
          sessionKind === 'custom' && session?.requestLobby
            ? () => session.requestLobby?.()
            : undefined
        }
        anyReturn={roomsV3}
      />
      </FriendsProvider>
    );
  }
  if (screen === 'discordlobbies') {
    return (
      <DiscordLobbyList
        group={discordGroupId}
        mainCode={discordMainCode}
        game={settings.game}
        onEnter={enterDiscordRoom}
        onBack={() => navigate('home')}
      />
    );
  }
  if (screen === 'compmatch' && route.sub) {
    const slug = route.sub;
    return (
      <>
        {/* the account, for the reason the ranked screen mounts it: this is an early return */}
        {authEnabled && <AccountSync onUser={onSyncUser} onLoad={onSyncLoad} seed={onSyncSeed} />}
        <LoadBoundary what="the match" fallback={<p className="ds-loading">Loading…</p>}>
          <CompMatchPlay
            slug={slug}
            settings={shown}
            signedIn={signedIn}
            onSettingsChange={update}
            onSelectGame={selectGame}
            onStart={(s) => {
              compReturnRef.current = slug;
              beginSession(s, 'custom');
            }}
            onBack={() => navigate('competitions', { sub: slug })}
            onSignIn={() => navigate('account')}
          />
        </LoadBoundary>
      </>
    );
  }
  if (screen === 'wrapped') {
    return fullScreen(
      <>
        {/* the account, for the reason the ranked screen mounts it: this is an early return */}
        {authEnabled && <AccountSync onUser={onSyncUser} onLoad={onSyncLoad} seed={onSyncSeed} />}
        <LoadBoundary what="your year" fallback={<p className="ds-loading">Loading…</p>}>
          <Wrapped onClose={closeWrapped} />
        </LoadBoundary>
      </>,
    );
  }
  if (screen === 'replay' && (route.replayId || replayObj)) {
    return fullScreen(
      <LoadBoundary what="the replay" fallback={<p className="ds-loading">Loading replay…</p>}>
      <ReplayView
        replayId={route.replayId ?? undefined}
        preloadReplay={replayObj ?? undefined}
        viewerRobotId={replayObj ? replayRobot : null}
        startTick={replayObj ? replayTick : 0}
        volume={settings.audio.volume}
        adminMatchId={isAdmin ? replayMatch : null}
        onClose={() => {
          if (replayObj && replayTab && !phonePages) navigate('records', { sub: replayTab });
          else navigate(replayObj || phonePages ? 'home' : 'records');
        }}
        paceKeys={
          settings.pace === 'replay'
            ? Object.values(settings.paceReplays ?? {}).map((r) => r.key)
            : undefined
        }
        onUsePace={(game, ref) => {
          // the curve can take seconds to make, so read the settings as they are when it lands
          const cur = settingsRef.current;
          update({ ...cur, pace: 'replay', paceReplays: { ...cur.paceReplays, [game]: ref } });
        }}
      />
      </LoadBoundary>
    );
  }

  // shell screens. Signed-in builds fold the region menu INTO the profile
  // avatar's popover (one control, not two) — switching server is still one
  // click away, just behind the avatar instead of permanently taking up bar
  // width. Without auth there's no avatar to hang it on, so it stays a bar-level
  // control on its own. No bar "Profile" button beside it: the home keycaps and the
  // rail both already go there, and a third copy was the bar repeating nav (review 01-06).

  const configureSection: ConfigureSection = isConfigureSection(route.sub) ? route.sub : 'robot';
  const recordsView = recordsViewOf(route.sub);
  /** the board on screen: the address's, or the one last shown in this game, or Solo */
  const boardQuery = parseBoardQuery(route.query ?? rememberedBoard(settings.game));
  /**
   * WHICH PAGE the shell shows, for where a navigation lands (`pageScroll.ts`): the screen and every
   * part of the route that REPLACES the content — a Configure section, a Records tab, Profile's page, a
   * player, a competition page, a dev route. Never the board query or the game: those change a list in
   * place. A popup is Play's page, so Play does not move under it.
   */
  const scrollPage = popup
    ? 'modes'
    : [
        screen,
        screen === 'configure' ? configureSection : screen === 'records' ? recordsView : (route.sub ?? ''),
        route.username ?? '',
        route.replayId ?? '',
        route.dev ?? '',
      ].join('/');
  /** the two public legal screens — the blocking gates below suspend on them */
  const legalScreen = screen === 'privacy' || screen === 'terms';
  /** the claim and notice dialogs wait for every other modal this shell can raise, and for a popup:
   *  a popup can be a live room or the ranked strategy window, which a backdrop must never cover */
  const modalsWait = legalScreen || annActive || showChainDisclaimer || blockedByActive || rejoinGone || !!watchGone || badStart || startBlocked || !!pendingStart || !!popup;

  return (
    <FriendsProvider
      signedIn={signedIn}
      activity={screen === 'record' ? 'match' : popup && screen !== 'rooms' && screen !== 'competitions' ? 'lobby' : 'menu'}
      game={settings.game}
      me={handle}
      sound={settings.audio.volume.master > 0}
      onHostRoom={hostForChallenge}
      onQueueChallenge={startChallenge}
    >
      {/* the standing "still queued" bar — only appears when a search is PARKED,
          i.e. the player queued and then went somewhere else */}
      <QueueBar onOpen={openParkedQueue} />
      {/* a competition match of this player's that is called (0059): the queue bar's twin */}
      {multiplayer && (
        <CompCallBar
          signedIn={signedIn}
          muted={settings.audio.volume.master <= 0}
          onJoin={(slug, g) => {
            selectGame(g);
            navigate('compmatch', { sub: slug });
          }}
        />
      )}
      {/* THE MENU STAGE behind Home and Play: ONE mount for both, so Play is a camera fly, not a page load */}
      {stageView && <MenuStage game={settings.game} view={stageView} spec={shown.spec} alliance={shown.alliance} />}
      {winter && (stageView || screen === 'home') && <winter.WinterScene menu ground={stageView ? 'stage' : 'shell'} />}
      <AppShell
        onNav={goNav}
        right={right}
        showAdmin={isAdmin}
        home={screen === 'home'}
        stage={stageView ?? undefined}
        crumbs={crumbs}
        onCrumb={(to) => navigate(to.screen as Screen, { sub: to.sub ?? null })}
        onDownload={() => navigate('download')}
        onContributors={() => navigate('contributors')}
        onChangelog={() => navigate('changelogs')}
        onPrivacy={(anchor) => navigate('privacy', {}, anchor ?? null)}
        onTerms={() => navigate('terms')}
        onDonate={() => navigate('donate')}
        signedIn={signedIn}
        onOpenProfile={openProfile}
        onJoinInvite={onJoinInvite}
        onSpectate={spectateRoom}
        myUserId={accountUserId}
        game={settings.game}
        page={popup ? 'modes' : screen}
        scrollPage={scrollPage}
        popup={popup}
        phonePage={
          !phonePages || stageView
            ? undefined
            : phoneSettings || phoneRecords || phoneProfile
              ? 'own'
              : { title: crumbs[crumbs.length - 1]?.label ?? 'DSIM', onBack: phoneBack }
        }
        decor={winter && screen === 'home' ? <winter.WinterLights menu /> : null}
      >
      {authEnabled && <AccountSync onUser={onSyncUser} onLoad={onSyncLoad} seed={onSyncSeed} />}
      {/* THE BLOCKING GATES, NESTED RATHER THAN STACKED. A brand-new account trips both
          (an OAuth sign-up has no username AND no acceptance), and two
          `.ds-modal-backdrop`s at once double-darken the page and show one dialog dimmed
          behind the other. `TermsGate` renders its children only once it is satisfied, so
          the order is structural: agree to the service, then pick a name inside it. */}
      {/* ⚠️ BOTH GATES STAND DOWN ON THE LEGAL PAGES. They are full-viewport backdrops
          rendered BESIDE the routed screen, so on `/terms` and `/privacy` they covered
          the documents themselves — including the new tab the gate's own links open.
          Those two screens are public by design (see the render site below), so a
          signed-in account that has not accepted yet can still go and read them; the
          gate is back the moment the route is anything else. */}
      {authEnabled && (
        <TermsGate suspended={legalScreen || !!popup}>
          <UsernameGate suspended={legalScreen || !!popup}>
            {/* THE CLAIM DIALOG waits behind both gates (it is their child), and behind every
                other modal this shell can raise — an announcement, a start guard — and behind a
                popup (`modalsWait`): a joined room and the ranked strategy window are popups
                inside `AppShell` now, so waiting is what keeps it off them. A match replaces
                `AppShell`, so it can never appear over a field. "Equip now" on a decal puts it on the active
                robot, the same edit the builder's own swatch makes. */}
            <RewardDialog
              blocked={modalsWait}
              onEquipCosmetic={equipCosmetic}
            />
            {/* THE NOTICE POP-UP (0057): what a moderator did about this player's report, match
                or standing. Same place and the same waits as the claim dialog, and it yields to
                that dialog too, so the two backdrops never stack. */}
            <NoticeDialog
              blocked={modalsWait}
            />
          </UsernameGate>
        </TermsGate>
      )}

      {screen === 'home' && !phoneLobby && (
        <HomeMenu
          settings={shown}
          stage={stageView === 'home'}
          multiplayer={multiplayer}
          discord={inActivity ? { people: discordPeople, onJoin: joinDiscordLobby } : null}
          wrapped={homeWrapped}
          onNav={goNav}
          onGame={pickGame}
        />
      )}

      {winter && screen === 'home' && winterQuiet && !modalsWait && <winter.WinterCard />}

      {/* THE ONE-TIME INVITATION, after everything else has had its turn (`useQuiet`) and never over a popup.
          A phone's Home has the story's ring instead */}
      {screen === 'home' && !phoneLobby && inviteQuiet && !modalsWait && accountUserId && (
        <WrappedInvite
          onOpen={() => {
            wrappedStore.invited(accountUserId);
            openWrapped();
          }}
          onLater={() => wrappedStore.invited(accountUserId)}
        />
      )}

      {newRobot && screen === 'modes' && !popup && (
        <NewRobotDialog settings={shown} onChange={update} onEditRobot={playProps.onEditRobot} onClose={() => setNewRobot(false)} />
      )}

      {/* SETUP (2026-11-01): Match setup, Practice setup and Autonomous, one tab each; they used to
          scroll in Play's right column above the modes. A popup the width of every other one, opened from the Solo group's
          Setup button; it changes settings only, so closing it is the same as Done. */}
      {setupTab && screen === 'modes' && !popup && (
        <OverlayDialog title="Setup" onClose={() => setSetupTab(null)} page phone={phonePages}>
          <div className="ds-solosetup">
            <SoloSetup settings={shown} onChange={update} part={setupTab} onPart={setSetupTab} />
          </div>
          <div className="overlay-buttons ds-dialog-actions">
            <button className="ds-btn" onClick={() => setSetupTab(null)}>
              Done
            </button>
            <button
              className="ds-btn primary"
              onClick={() =>
                guardStart(() => {
                  setSetupTab(null);
                  update({ ...settings, mode: 'match' });
                  navigate('game');
                })
              }
            >
              Start solo practice
            </button>
          </div>
        </OverlayDialog>
      )}

      {(screen === 'modes' || popup) && !phonePages && <ModeSelect {...playProps} />}
      {phoneModes && <PhoneModes {...playProps} onSignIn={() => navigate('account')} />}
      {phoneLobby && (
        <PhoneLobby
          {...playProps}
          ranked={phoneRanked}
          onModes={() => navigate('modes')}
          onNav={goNav}
          handle={handle}
          unseen={homeWrapped?.unseen}
        />
      )}
      {/* PLAY'S PAGE, REHEARSED while Home is idle (`PlayRehearsal.tsx`): what the page shows, with
          handlers that do nothing, so the first click on Play mounts a page the engine has seen */}
      {screen === 'home' && !phoneLobby && rehearsing === settings.game && (
        <PlayRehearsal onDone={endRehearsal}>
          <ModeSelect
            settings={shown}
            activeGame={activeGame ? { kind: activeGame.kind } : null}
            onRejoin={noop}
            onTutorial={moduleFor(settings.game).tutorial ? noop : undefined}
            onChange={noop}
            onEditRobot={noop}
            onNewRobot={noop}
            onImport={importerOn ? noop : undefined}
            multiplayer={multiplayer}
            signedIn={signedIn}
            onFreeDrive={noop}
            onSoloMatch={noop}
            onRecordRun={noop}
            onDuoRecord={noop}
            onRanked={noop}
            onCustomRoom={noop}
            onSetup={noop}
            onGame={noop}
            onQueue={noop}
            onBrowse={noop}
            onLan={noop}
            onCompetitions={noop}
            compete={!inActivity}
          />
        </PlayRehearsal>
      )}
      {/* THE POPUPS OVER PLAY (`POPUPS`). A state that was always full-screen (a joined room, the
          strategy window) does not call `popupShell`, and fills the host instead: the same component,
          so no socket is dropped on the way in, and `shell.css` hides the shell under it from Tab. */}
      {roomSwitch && (
        <RoomSwitchAsk
          code={roomSwitch.code}
          from={roomSwitch.from}
          name={(signedIn ? handle : roomSwitch.name) || shown.spec.teamName || 'Player'}
          onStay={() => setRoomSwitch(null)}
          onLeave={() => {
            const { code, region, game, name } = roomSwitch;
            setRoomSwitch(null);
            guardStart(() => {
              selectGame(game);
              navigate('lobby');
              setResumedRoom(null);
              setRoomCreate(null);
              setPendingAutoJoin({ room: code, config: { kind: 'versus', game }, region, find: true });
              setPendingLanName(name || null);
              setLobbyVisit((n) => n + 1);
            });
          }}
        />
      )}
      {popup && (
        <div className={phoneRanked ? 'ph-ranked-host' : 'overlay ds-popup-host'}>
          {screen === 'lobby' &&
            roomAsk &&
            popupShell(
              <RoomLinkAsk
                key={roomAsk.code}
                code={roomAsk.code}
                account={signedIn ? handle || 'you' : null}
                guestName={shown.spec.teamName ?? ''}
                onJoin={(name) =>
                  guardStart(() => {
                    setPendingAutoJoin({ room: roomAsk.code, config: { kind: 'versus', game: settings.game }, region: roomAsk.region, find: true });
                    setPendingLanName(name || null);
                    setRoomAsk(null);
                  })
                }
              />,
            )}
          {screen === 'lobby' && !roomAsk && (
            <Lobby
              key={lobbyVisit}
              settings={shown}
              onSettingsChange={update}
              shell={popupShell}
              /* Both exits from the lobby drop the handed-over socket reference, so a later,
                 ordinary visit to this screen cannot re-adopt a room the player has left. */
              onStart={(s) => {
                setResumedRoom(null);
                setPendingLanName(null);
                setRoomCreate(null);
                beginSession(s, 'custom');
              }}
              /* a room entered as a spectator: the host started, and the session watches. No run of
                 our own and no seat to come back to, so none of `beginSession`'s bookkeeping */
              onWatchStart={(s) => {
                setResumedRoom(null);
                setPendingLanName(null);
                setRoomCreate(null);
                setSession(s);
                setSessionKind(null);
                navigate('game');
              }}
              onCancel={closePopup}
              config={pendingAutoJoin?.config.kind === 'versus' ? pendingAutoJoin.config : undefined}
              signedIn={signedIn}
              listed={roomCreate?.listed ?? false}
              create={!!roomCreate && !pendingAutoJoin && !resumedRoom}
              displayName={handle}
              myUserId={accountUserId}
              onOpenProfile={openProfile}
              onJoinInvite={onJoinInvite}
              onSpectate={spectateRoom}
              autoJoin={pendingAutoJoin?.config.kind === 'versus' ? pendingAutoJoin.room : undefined}
              autoJoinRegion={pendingAutoJoin?.config.kind === 'versus' ? pendingAutoJoin.region : undefined}
              onAutoJoinConsumed={() => setPendingAutoJoin(null)}
              autoJoinTyped={pendingAutoJoin?.typed}
              autoJoinWatch={pendingAutoJoin?.config.kind === 'versus' ? pendingAutoJoin.watch : undefined}
              autoJoinFind={pendingAutoJoin?.find}
              autoJoinSettings={pendingAutoJoin?.settings}
              autoJoinSeat={pendingAutoJoin?.seat}
              /* a typed code that is a duo-record room: the partner's way in from Browse rooms */
              onRecordCode={(room, region) => {
                setPendingAutoJoin({ room, config: { kind: 'record', record: 'duo', game: settings.game }, region });
                navigate('duorecord');
              }}
              discordActivity={inActivity}
              group={discordGroupId}
              resume={resumedRoom ?? undefined}
              initialName={pendingLanName ?? undefined}
            />
          )}
          {screen === 'duorecord' && (
            <Lobby
              settings={shown}
              onSettingsChange={update}
              shell={popupShell}
              config={pendingAutoJoin?.config.kind === 'record' ? pendingAutoJoin.config : { kind: 'record', record: 'duo' }}
              onStart={(s) => beginSession(s, 'record', true)}
              onCancel={closePopup}
              signedIn={signedIn}
              displayName={handle}
              myUserId={accountUserId}
              onOpenProfile={openProfile}
              onJoinInvite={onJoinInvite}
              onSpectate={spectateRoom}
              autoJoin={pendingAutoJoin?.config.kind === 'record' ? pendingAutoJoin.room : undefined}
              autoJoinRegion={pendingAutoJoin?.config.kind === 'record' ? pendingAutoJoin.region : undefined}
              onAutoJoinConsumed={() => setPendingAutoJoin(null)}
              discordActivity={inActivity}
              group={discordGroupId}
            />
          )}
          {screen === 'matchmaking' && (
            <Matchmaking
              shell={phoneRanked ? rankedPanel : popupShell}
              settings={shown}
              signedIn={signedIn}
              myUserId={accountUserId}
              onStart={(s) => beginSession(s, 'ranked')}
              onCancel={closePopup}
              onSignIn={() => navigate('account')}
              onSettingsChange={update}
              challenge={pendingChallenge ?? undefined}
              onChallengeConsumed={() => setPendingChallenge(null)}
            />
          )}
          {screen === 'record' && (
            <RecordRun
              shell={popupShell}
              settings={shown}
              mode="solo"
              onStart={(s) => beginSession(s, 'record')}
              onCancel={closePopup}
              /* the launcher only offers this when the server refused with `active_game`, so the
                 record is the match that refusal is about — go there instead of dead-ending. */
              onRejoinActive={() => {
                const ref = loadActiveGame();
                if (ref) rejoinGame(ref);
                else navigate(playHome);
              }}
            />
          )}
          {/* `onConnected` goes to the CUSTOM ROOM screen, because that is what a LAN match is — a
              code-joined room, on a different server; only `gameServerUrl()` answers differently. */}
          {screen === 'lan' && (
            <LanPanel
              shell={popupShell}
              signedIn={signedIn}
              game={settings.game}
              onBack={closePopup}
              displayName={handle}
              onConnected={(code, game, name) =>
                guardStart(() => {
                  /* A WEBRTC ROOM IS ALREADY OPEN BY THE TIME WE GET HERE, so the lobby must
                     JOIN it rather than offer a create/join form. Without this the player lands
                     on the entry screen and has to type the code a second time — and the
                     transport waiting in `pending.ts` would then be adopted by whatever they
                     typed, which need not be the room it is connected to. Same one-shot
                     `pendingAutoJoin` an accepted invite uses; the Lobby clears it on consume. */
                  if (code) setPendingAutoJoin({ room: code, config: { kind: 'versus', game: game ?? settings.game } });
                  if (name) setPendingLanName(name);
                  navigate('lobby');
                })
              }
            />
          )}
          {screen === 'rooms' &&
            popupShell(
              <RoomBrowser
                signedIn={signedIn}
                // the page's two buttons ARE the Public/Private choice, so the dialog that asks it is skipped
                onHost={(listed) =>
                  guardStart(() => {
                    setRoomCreate({ listed });
                    navigate('lobby');
                  })
                }
                onWatchLive={spectateRoom}
                onJoinCode={(room, region) =>
                  guardStart(() => {
                    // a typed code names no season, so the room is joined in the one the player is on
                    setPendingAutoJoin({ room, config: { kind: 'versus', game: settings.game }, region, typed: true, find: true });
                    navigate('lobby');
                  })
                }
                onJoin={(room, game, region) =>
                  guardStart(() => {
                    // the same hand-off an accepted invite makes: the INVITE names the game, and joining
                    // from the other one would leave the app configured for a game the room isn't playing
                    selectGame(game);
                    setPendingAutoJoin({ room, config: { kind: 'versus', game }, region, find: true });
                    navigate('lobby');
                  })
                }
              />,
            )}
          {screen === 'competitions' &&
            popupShell(
              <LoadBoundary what="competitions" fallback={<p className="ds-loading">Loading competitions…</p>}>
                <Competitions
                  sub={null}
                  game={settings.game}
                  signedIn={signedIn}
                  onRoute={(sub) => navigate('competitions', { sub })}
                  onPlay={(slug) => navigate('compmatch', { sub: slug })}
                  onWatch={spectateRoom}
                  onWatchReplay={(id) => watchReplay(id)}
                  onProfile={openProfile}
                  onSignIn={() => navigate('account')}
                />
              </LoadBoundary>,
            )}
        </div>
      )}
      {/* one-time "this sim isn't realistic" disclaimer for Chain Reaction */}
      {showChainDisclaimer && (
        <OverlayDialog title="Chain Reaction in DSIM" onClose={dismissChainDisclaimer}>
          <p className="ds-sub overlay-sub">
            Chain Reaction is the <b>Unofficial FTC Discord’s CAD Competition</b> game.
            DSIM’s version is a rough, for-fun approximation: <b>robots here don’t drive,
            shoot or score like the real ones will</b>, so don’t base CAD decisions on it.
          </p>
          {/* SENTENCE CASE, and `.ds-dialog-actions` to drop the all-caps
              tracking with it. These five are SHELL dialogs — the same surface
              as Announcements' "Got it" and every `.ds-btn` around them — not
              the match overlays in GameView, whose caps match the HUD they sit
              on. Shipping `GOT IT` here beside `Got it` there was one word in
              two casings in one shell. */}
          <div className="overlay-buttons ds-dialog-actions">
            <button onClick={dismissChainDisclaimer}>Got it</button>
          </div>
        </OverlayDialog>
      )}
      {/* the start guards live here, not on `modes`, because a start can also be
          triggered from a lobby/queue screen that this shell doesn't render.
          NO `onClose`: both answers do something, and Escape must not pick one — least of
          all the forfeit. The body names the game and what leaving it costs (design review
          19-06): a ranked seat left mid-match is still rated, as a loss (`room.ts` `departed`). */}
      {blockedByActive && (
        <OverlayDialog title="You’re already in a game">
          <p className="ds-sub overlay-sub">
            {blockedKind === 'ranked'
              ? 'Your ranked match is still running. Leaving it counts as a loss.'
              : blockedKind === 'record'
                ? 'Your record run is still running. Leaving it ends the run.'
                : 'Your custom room match is still running.'}
          </p>
          {/* PRIMARY RIGHTMOST (ui-standard §6), in every dialog below, and `autoFocus` on it:
              `useDialog` otherwise focuses the FIRST control, which is now the forfeit */}
          <div className="overlay-buttons ds-dialog-actions">
            <button className="secondary" onClick={abandonActiveGame}>
              {blockedKind === 'ranked' ? 'Forfeit match' : blockedKind === 'record' ? 'Leave run' : 'Leave match'}
            </button>
            <button
              autoFocus
              onClick={() => {
                const ref = loadActiveGame();
                setBlockedByActive(false);
                if (ref) rejoinGame(ref);
                else setActiveGame(null);
              }}
            >
              Rejoin match
            </button>
          </div>
        </OverlayDialog>
      )}
      {/* the saved seat could not be reclaimed — see the refusal watcher in `rejoinGame`.
          One sentence on the menu, instead of the "connection lost" panel on a game screen
          for a match that no longer exists. */}
      {rejoinGone && (
        <OverlayDialog title="That match is over" onClose={() => setRejoinGone(false)}>
          <p className="ds-sub overlay-sub">
            It finished, or it was held open too long for you to get back into.
          </p>
          <div className="overlay-buttons ds-dialog-actions">
            <button onClick={() => setRejoinGone(false)}>Back to menu</button>
          </div>
        </OverlayDialog>
      )}
      {watchWait && (
        <OverlayDialog title="Connecting to the match" onClose={cancelWatch}>
          <p className="ds-sub overlay-sub" role="status">
            We keep trying for about a minute.
          </p>
          <div className="overlay-buttons ds-dialog-actions">
            <button onClick={cancelWatch}>Cancel</button>
          </div>
        </OverlayDialog>
      )}
      {watchGone && (
        <OverlayDialog title="Can’t watch that match" onClose={() => setWatchGone(null)}>
          <p className="ds-sub overlay-sub">{watchGone}</p>
          <div className="overlay-buttons ds-dialog-actions">
            <button onClick={() => setWatchGone(null)}>OK</button>
          </div>
        </OverlayDialog>
      )}
      {badStart && (
        <OverlayDialog title="Start position doesn’t fit this robot" onClose={() => setBadStart(false)}>
          <p className="ds-sub overlay-sub">
            Your saved start position isn’t legal for this build. Move it, or pick a preset
            position.
          </p>
          <div className="overlay-buttons ds-dialog-actions">
            <button className="secondary" onClick={() => setBadStart(false)}>
              Cancel
            </button>
            <button
              autoFocus
              onClick={() => {
                setBadStart(false);
                setSetupTab('match');
                navigate(playHome);
              }}
            >
              Fix start position
            </button>
          </div>
        </OverlayDialog>
      )}
      {startBlocked && (
        <OverlayDialog
          title={lockedOut ? 'Down for maintenance' : 'Server restarting soon'}
          onClose={() => setStartBlocked(false)}
        >
          <p className="ds-sub overlay-sub">
            {lockedOut
              ? maintenanceLine(maintenance) ??
                'DSIM is down for maintenance. New games are paused.'
              : 'Server is restarting shortly. New games are paused for a moment.'}
          </p>
          <div className="overlay-buttons ds-dialog-actions">
            <button onClick={() => setStartBlocked(false)}>Back to menu</button>
          </div>
        </OverlayDialog>
      )}
      {pendingStart && (
        <OverlayDialog title="Update required" onClose={() => setPendingStart(null)}>
          <p className="ds-sub overlay-sub">
            A newer version has shipped. Refresh to update before starting.
          </p>
          <div className="overlay-buttons ds-dialog-actions">
            <button className="secondary" onClick={() => setPendingStart(null)}>
              Not now
            </button>
            <button autoFocus onClick={() => window.location.reload()}>
              Refresh and update
            </button>
          </div>
        </OverlayDialog>
      )}

      {screen === 'configure' && (
        <Configure
          settings={shown}
          onChange={update}
          section={configureSection}
          onSection={(s) => navigate('configure', { sub: s })}
          onPlay={() => navigate(playHome)}
          onImport={importerOn ? (id) => navigate('robotimport', { sub: id ?? null }) : undefined}
          onEditTouchControls={editTouchControls}
          onTutorial={moduleFor(settings.game).tutorial ? startTutorial : undefined}
          onSetup={inActivity ? undefined : runSetup}
          phone={
            phoneSettings
              ? { onBack: phoneBack, onGame: pickGame, onNav: goNav, wrapped: homeWrapped }
              : phoneBuilder
                ? {
                    onBack: phoneBack,
                    onGame: pickGame,
                    onNav: goNav,
                    builder: { onBack: phoneBack, onDrive: freeDrive },
                  }
                : undefined
          }
        />
      )}

      {screen === 'robotimport' && importerOn && (
        <LoadBoundary what="the robot importer" fallback={<p className="ds-loading">Loading the importer…</p>}>
          <ImportEditor
            key={`${settings.game}:${route.sub ?? 'new'}`}
            settings={settings}
            editId={route.sub}
            onBack={() => navigate('configure', { sub: 'robot' })}
            onSaved={(spec) => {
              // a saved (or added) import becomes the active robot, as a picked card does
              const cur = settingsRef.current;
              update({ ...cur, spec, assists: coerceAssists(spec.assists, PLAYER_ASSISTS) });
              navigate('configure', { sub: 'robot' });
            }}
            onTestDrive={(spec) => startTestDrive(spec, route.sub)}
          />
        </LoadBoundary>
      )}

      {screen === 'records' && (
        <Records
          phone={phoneRecords ? { onBack: phoneBack } : undefined}
          view={recordsView}
          onView={(v) => navigate('records', { sub: v })}
          myUserId={accountUserId}
          game={settings.game}
          board={boardQuery}
          onBoard={setBoard}
          onOpenBoard={(b) => openBoard(b, true)}
          onGame={(g) => {
            // another game's boards: the same board and filters, the live period (a period is per game)
            const q = { ...boardQuery, season: null, me: false };
            selectGame(g);
            // a phone's top row picks the game on every tab, and stays on it
            navigate('records', recordsView === 'leaderboard' ? { sub: 'leaderboard', query: boardQueryString(q) } : { sub: recordsView });
          }}
          // Account at its standing and messages: an anchor (`data-anchor="standing"`), waited for while the
          // session and the standing load
          onStanding={() => navigate('account', {}, 'standing')}
          onWatch={watchReplay}
          onWatchLocal={(r) => {
            // a local practice log has no server id — hand the container straight to the
            // viewer, the same path the just-played run takes off the results screen
            setReplayObj(r);
            setReplayTick(0);
            setReplayTab(recordsView);
            setReplayRobot(r.setups[0]?.id ?? null);
            navigate('replay');
          }}
          onOpenProfile={openProfile}
        />
      )}

      {screen === 'profile' && route.username && (
        <Profile
          key={route.username}
          username={route.username}
          signedIn={signedIn}
          viewerUsername={viewerUsername}
          nav={{ game: settings.game, onWatch: watchReplay, onOpenProfile: openProfile, onOpenCompetition: (slug) => navigate('competitions', { sub: slug }) }}
          phone={phoneProfile ? profilePhone : undefined}
        />
      )}
            {screen === 'download' && <Download />}
      {screen === 'contributors' && (
        <LoadBoundary what="the contributors" fallback={<p className="ds-loading">Loading…</p>}>
          <Contributors onOpenProfile={openProfile} />
        </LoadBoundary>
      )}
      {/* legal pages are public and must stay reachable without an account —
          AdSense review fetches /privacy directly */}
      {screen === 'privacy' && <Privacy />}
      {screen === 'terms' && <Terms />}
      {screen === 'donate' && <Donate signedIn={signedIn} />}
      {screen === 'changelogs' && <Changelog />}
      {screen === 'account' && route.sub === 'appearance' && (
        <Appearance
          onTab={profileTab}
          onHandleSaved={setHandle}
          onViewProfile={openProfile}
          onRobotBuilder={() => navigate('configure', { sub: 'robot' })}
          phone={phoneProfile ? profilePhone : undefined}
        />
      )}
      {screen === 'account' && route.sub !== 'appearance' && (
        // a reset is stored as given (`commit`): through `update` the gate would keep a hidden import
        <Account settings={shown} onChange={update} onReset={commit} onDonate={() => navigate('donate')} onTab={profileTab} phone={phoneProfile ? profilePhone : undefined} />
      )}
      {screen === 'accountreset' && <AccountReset onAccount={() => navigate('account')} phone={phoneProfile} />}
      {screen === 'accountverify' && <AccountVerify onAccount={() => navigate('account')} phone={phoneProfile} />}
      {screen === 'competitions' && route.sub && (
        <LoadBoundary what="competitions" fallback={<p className="ds-loading">Loading competitions…</p>}>
          <Competitions
            sub={route.sub}
            game={settings.game}
            signedIn={signedIn}
            onRoute={(sub) => navigate('competitions', { sub })}
            onPlay={(slug) => navigate('compmatch', { sub: slug })}
            onWatch={spectateRoom}
            onWatchReplay={(id) => watchReplay(id)}
            onProfile={openProfile}
            onSignIn={() => navigate('account')}
          />
        </LoadBoundary>
      )}
      {screen === 'admin' && isAdmin && (
        <LoadBoundary what="the console" fallback={<p className="ds-loading">Loading the console…</p>}>
          <Admin onWatch={spectateRoom} onWatchReplay={watchReplay} onCompetition={(sub) => navigate('competitions', { sub })} />
        </LoadBoundary>
      )}
      {screen === 'admin' && !isAdmin && (
        <AdminRefused signedIn={signedIn} checked={adminChecked} onSignIn={() => navigate('account')} />
      )}
      {screen === 'dev' &&
        (() => {
          const Dev = devRouteFor(settings.game, route.dev ?? '');
          return Dev ? <Dev /> : null;
        })()}

      {/* Patch notes / new-season + new-act reveals — shown once on the menu shell,
          never over a live match (the game screen returns before this). Mounted
          LAST on purpose: it renders an overlay, so its position in the tree is
          cosmetically irrelevant but semantically load-bearing — first-in-DOM is
          what a crawler reads as the page's main content, and patch notes were
          winning that slot over the homepage itself. (Fresh visitors never see
          it at all now — see `useAnnouncements`.) It stands down on the legal pages like the
          gates above: a full-screen reveal over /privacy covered the document itself. */}
      {!legalScreen && !popup && (
        <Announcements muted={settings.audio.volume.master <= 0} onActiveChange={setAnnActive} />
      )}
      </AppShell>
    </FriendsProvider>
  );
}

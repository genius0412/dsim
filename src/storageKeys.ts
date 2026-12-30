/**
 * THE STORAGE REGISTRY — every browser-storage key this app writes, in one place.
 *
 * It exists because the privacy policy used to enumerate these keys in prose, and prose
 * drifts: by the time this was written `PRIVACY_MD` named four keys (`decodesim.active`,
 * `decodesim.chain`, `decodesim.friends`, `decodesim.seen`) that DO NOT EXIST under those
 * spellings, and said nothing at all about the seven added since — graphics, view, camera,
 * prediction, the tutorial flag, the practice-run logs, the LAN backlog. A policy that
 * misdescribes what it stores is worse than no policy, and nobody was ever going to catch it
 * by reading, because the list and the code were in different files.
 *
 * So the list IS the code. Two rules keep it that way, and `npm test` enforces both:
 *
 *  1. **No `decodesim.` string literal anywhere in `src/` except this file.** That is what
 *     makes a new key impossible to add without registering it — there is nowhere else it
 *     may be written down.
 *  2. **Every file that touches `localStorage`/`sessionStorage` imports from here.** The key
 *     is always an identifier off this module, or a documented `…Key(id)` accessor derived
 *     from one, which is how the two run indexes address their per-run bodies.
 *
 * The privacy page renders its table straight off `STORAGE_KEYS` (`src/ui/YourData.tsx`), so
 * adding an entry publishes it. `PRIVACY_MD` describes the CATEGORIES and points at that
 * table; it names no keys.
 *
 * ⚠️ ONE LITERAL LIVES OUTSIDE THIS FILE, deliberately: `index.html`'s blocking theme stamp,
 * which runs before any module loads and therefore cannot import anything. The smoke check
 * reads that script and asserts the literal in it still equals `THEME_KEY`.
 *
 * This module is a LEAF — no imports, no DOM, no React — in the `src/contributors.ts` sense,
 * so sim-adjacent code (`net/practiceRuns.ts`) and the UI can both take it.
 */

/** which store: `localStorage` outlives the browser closing, `sessionStorage` dies with the tab,
 *  `indexeddb` is a database on this device for things too big for either (the key is its name) */
export type StorageKind = 'local' | 'session' | 'indexeddb';

/**
 * WHAT THE KEY IS FOR, in the three buckets a consent standard recognises.
 *
 *  - `necessary`  — the app cannot do what you asked without it: the room code that lets a
 *                   reload rejoin your match, the input log of the run you just drove.
 *  - `preference` — a choice you made, remembered. Nothing here is required to play.
 *  - `analytics`  — measurement of how the app is used.
 *
 * ⚠️ NOTHING IS IN `analytics`, AND THAT IS A FACT WORTH STATING rather than a gap in the
 * list. DSIM's analytics (`server/analytics.ts`) is cookieless and writes nothing to this
 * device; `ANALYTICS_KEY` below is its OFF SWITCH, which is a preference. The category stays
 * in the type because the honest answer to "which of these are analytics" is "none", and a
 * type unable to express the question could not answer it either.
 */
export type StorageCategory = 'necessary' | 'preference' | 'analytics';

export interface StorageKeyEntry {
  key: string;
  storage: StorageKind;
  /** what it holds and why, in one sentence somebody who does not write code can read */
  purpose: string;
  /** when it goes away — the column a data-protection request actually asks about */
  retention: string;
  category: StorageCategory;
}

// ---- the keys ---------------------------------------------------------------
// One exported constant per key rather than a lookup object, so a use site reads
// `localStorage.getItem(THEME_KEY)` and the smoke check can tell an identifier from a
// literal without parsing TypeScript.

/** `GameSettings` — the whole tuned setup, and the one key that also syncs to an account */
export const SETTINGS_KEY = 'decodesim.settings.v1';
/** light / dark / follow-the-OS (`src/theme.ts`, and `index.html`'s first-paint stamp) */
export const THEME_KEY = 'decodesim.theme';
/** winter decor on/off (`src/winter.ts`, and `index.html`'s first-paint stamp). Absent means not asked yet, and on */
export const WINTER_KEY = 'decodesim.winter';
/** 3D quality preset — a property of THIS machine's GPU, so never an account setting */
export const GRAPHICS_KEY = 'decodesim.graphics';
/** 2D or 3D renderer, per device. `.v2` since the default moved to 3D (2026-09-23): a new key
 *  rather than a rewrite of the old one, so every device starts on 3D once, including those
 *  that had stored `'2d'`. The old `decodesim.view` is no longer read. */
export const VIEW_KEY = 'decodesim.view.v2';
/** which 3D camera the last match was watched from */
export const CAMERA_KEY = 'decodesim.camera';
/** the driver's own height, for the height-accurate BIOBUZZ 3D driver camera — per device */
export const DRIVER_HEIGHT_KEY = 'decodesim.driverHeight';
/** which mouse-button layout the BIOBUZZ 3D free camera uses, and its zoom direction */
export const FREE_CAM_NAV_KEY = 'decodesim.freeCamNav';
/** client-side prediction on/off — a per-device netcode preference */
export const PREDICTION_KEY = 'decodesim.prediction';
/** that the "prediction is off" notice has been shown once, so it is not shown again */
export const PREDICTION_OFF_NOTICE_KEY = 'decodesim.prediction.offNotice';
/** this tab already reloaded once for an out-of-date page file after a deploy (`main.tsx`) */
export const CHUNK_RELOAD_KEY = 'decodesim.chunkReload';
/** usage analytics on/off. Absent means ON — `src/analytics.ts` says why */
export const ANALYTICS_KEY = 'decodesim.analytics';
/** which games’ tutorials this device has finished, exited or turned down (comma-separated ids; legacy `1` = all) */
export const TUTORIAL_SEEN_KEY = 'decodesim.tutorial.v1';
/** first-time setup: `pending` until it is finished or skipped, then `done` */
export const SETUP_KEY = 'decodesim.phoneSetup.v1';
/** how many runs on this device have shown the one-line controls (`GameView`), up to three */
export const CONTROL_HINT_KEY = 'decodesim.controlHint.v1';
/** the Chain Reaction "unofficial game" disclaimer has been dismissed */
export const CHAIN_DISCLAIMER_KEY = 'decodesim.chainDisclaimer.v2';
/** which in-app announcements have been read (the last 200 ids) */
export const SEEN_ANNOUNCEMENTS_KEY = 'decodesim.seenAnnouncements.v1';
/** the address of the self-hosted (LAN) server this browser last joined */
export const LAN_SERVER_KEY = 'decodesim.lanServer.v1';
/** the multiplayer room this browser is in, so a reload rejoins instead of losing the match */
export const ACTIVE_GAME_KEY = 'decodesim.activeGame.v1';
/** a ranked match the matchmaker staged for you, so a reload still finds it */
export const STAGED_MATCH_KEY = 'decodesim.stagedMatch.v1';
/** index of your solo practice runs. Each run's log sits at `PRACTICE_RUNS_KEY.<id>` */
export const PRACTICE_RUNS_KEY = 'decodesim.practice.v1';
/** your best solo practice score per game, which outlives the ten runs kept above */
export const PRACTICE_BEST_KEY = 'decodesim.practiceBest.v1';
/** pace curves: what a reference run had scored at each point on the clock (`src/ui/pace`) */
export const PACE_CURVES_KEY = 'decodesim.paceCurves.v1';
/** index of self-hosted matches awaiting upload. Bodies at `LAN_RUNS_KEY.<id>` */
export const LAN_RUNS_KEY = 'decodesim.lanruns.v1';
/** which site banners you closed, as banner id → the revision you closed (`BannerStack.tsx`) */
export const BANNERS_DISMISSED_KEY = 'decodesim.bannersDismissed.v1';
/** the "verify your email" banner, dismissed for this tab only */
export const VERIFY_BANNER_KEY = 'decodesim.verifyBanner.v1';
/**
 * the Discord Activity instance this tab was launched into. Written ONLY inside an activity
 * embed; the launch URL carries it once and the router drops it, so a reload would otherwise
 * lose the party (`net/discordActivity.ts`)
 */
export const DISCORD_INSTANCE_KEY = 'decodesim.discordInstance.v1';
/** the Zenith auto library (`src/auto/library.ts`): auto files for AUTO, per game, this device only */
export const ZENITH_AUTOS_KEY = 'decodesim.zenithAutos.v1';
/** the IndexedDB database holding imported robots (`src/robotImport/library.ts`): mesh, pictures, setup */
export const ROBOT_LIBRARY_DB = 'decodesim.robots';
/** show other players’ imported robots as their real picture/model (default on), or as an outline — per device */
export const IMPORT_VISUALS_KEY = 'decodesim.importVisuals';
/** may this device send your imported robot’s picture and 3D model to the rooms you play it in? Absent = not asked yet, and nothing is sent */
export const IMPORT_SHARE_KEY = 'decodesim.shareImportLook';
/** Home's player and game counts as last fetched, shown until the fresh ones land (`HomeMenu.tsx`) */
export const HOME_STATS_KEY = 'decodesim.homeStats.v1';
/** a phone: the mode picked last in each game, which Play starts (`src/ui/playModes.ts`) */
export const LAST_MODE_KEY = 'decodesim.lastMode.v1';
/** the reward grants a toast has already announced on this device, so a reload does not repeat one (`src/eventToasts.ts`) */
export const TOASTS_SEEN_KEY = 'decodesim.toastsSeen.v1';
/** the board Leaderboards last showed, per game, so a bare `/records` opens on it (`src/ui/boardMemory.ts`) */
export const RECORDS_BOARD_KEY = 'decodesim.recordsBoard.v1';
/** per account, the year the year-in-review page was opened and the year its invitation was settled (`src/wrapped.ts`) */
export const WRAPPED_STATE_KEY = 'decodesim.wrapped.v1';
/** when a signed-out player pressed "Sign in" on the year-in-review card, so the page opens once they are in (`src/wrapped.ts`) */
export const WRAPPED_SIGNIN_KEY = 'decodesim.wrappedSignIn.v1';
/** the room a player left the page from to sign in with Google, so they come back to it once (`src/ui/roomLink.ts`) */
export const ROOM_RETURN_KEY = 'decodesim.roomReturn.v1';
/** the year-in-review page's sound switch, `off` once turned off (`src/ui/wrapped/Wrapped.tsx`) */
export const WRAPPED_SOUND_KEY = 'decodesim.wrappedSound.v1';
/**
 * A DEVELOPER SWITCH, NOT A STORED VALUE: `full` or `short` makes `/<game>/wrapped` draw a
 * sample year instead of asking the server (`src/ui/wrapped/source.ts`). The app only READS it,
 * and only on `localhost`/`127.0.0.1`; nothing writes it, so it is not in the inventory below
 * and the privacy table does not list it.
 */
export const WRAPPED_SAMPLE_KEY = 'dsim.dev.wrappedSample';

/**
 * THE INVENTORY, in the order the privacy page prints it: `necessary` first (the ones you
 * cannot decline and still play), then `preference`, alphabetically by key inside each group.
 *
 * `retention` answers "when does this go away", because that is what a deletion request
 * asks. "Until you clear your browser data" appears a lot, and it is a real answer: nothing
 * here has a server-side expiry, because nothing here is on a server.
 */
export const STORAGE_KEYS: readonly StorageKeyEntry[] = [
  {
    key: ACTIVE_GAME_KEY,
    storage: 'local',
    category: 'necessary',
    purpose:
      'The room code of the multiplayer match this browser is in, so closing the tab by accident and reopening it rejoins the match instead of abandoning your alliance.',
    retention: 'Removed when the match ends or you leave it.',
  },
  {
    key: DISCORD_INSTANCE_KEY,
    storage: 'session',
    category: 'necessary',
    purpose:
      'The Discord activity this tab was launched into, so a reload inside the activity still finds the same party. Only written when DSIM runs as a Discord Activity.',
    retention: 'Ends with this browser tab.',
  },
  {
    key: LAN_RUNS_KEY,
    storage: 'local',
    category: 'necessary',
    purpose:
      'Matches this device hosted on a self-hosted server, with their input logs, waiting to reach your account. Venue wifi fails at exactly the final whistle, so the match waits here until an upload succeeds.',
    retention: 'Removed once uploaded. The last 40 are kept; the oldest goes first past that.',
  },
  {
    key: PRACTICE_RUNS_KEY,
    storage: 'local',
    category: 'necessary',
    purpose:
      'Your solo practice runs: score, length, and the input log that reproduces the run. Solo practice runs on this device with no server watching it, so this is the only copy until you sign in.',
    retention:
      'The last 10 are kept; the oldest goes first past that. Deleting a run removes it at once.',
  },
  {
    key: PRACTICE_BEST_KEY,
    storage: 'local',
    category: 'necessary',
    purpose: 'Your best solo practice score in each game, for the results screen.',
    retention: 'Until you clear your browser data.',
  },
  {
    key: ROBOT_LIBRARY_DB,
    storage: 'indexeddb',
    category: 'necessary',
    purpose:
      'Robots you imported from CAD: a simplified 3D model of each, its pictures, and the setup that makes it drive like the real one. An import you have not saved yet is kept here too, so a reload does not lose it. The models stay on this device. A robot’s measurements (its outline, heights, wheel and mechanism positions) travel with your settings, go to everyone in a room you play it in, and are kept in that room’s saved replay. Its top picture and, in BIOBUZZ, a lighter copy of its model go to the room only if you share them (Configure, Network), and the room keeps them in memory only while it lasts.',
    retention:
      'Until you delete a robot from your imported robots or clear your browser data. An unsaved import goes when you save or discard it, or after 30 days.',
  },
  {
    key: ZENITH_AUTOS_KEY,
    storage: 'local',
    category: 'necessary',
    purpose:
      'Your autonomous routines: the Zenith auto files you imported or edited, which one is on, and whether it plays in AUTO. They stay on this device and are not synced to your account, because an auto file is too big for the settings that sync.',
    retention: 'Until you delete an auto from the Autonomous panel or clear your browser data.',
  },
  {
    key: SETTINGS_KEY,
    storage: 'local',
    category: 'necessary',
    purpose:
      'Your robot builds, saved robots, control bindings, driver assists, audio, start positions and mobile layout. Signed in, the same values also sync to your account.',
    retention:
      'Until you clear your browser data, or use "Reset all settings" on your profile. Signed in, the synced copy leaves with your account.',
  },
  {
    key: STAGED_MATCH_KEY,
    storage: 'local',
    category: 'necessary',
    purpose:
      'A ranked match the matchmaker has set up for you, so a reload between the queue and the field still finds it.',
    retention: 'Removed when you enter the match, or shortly after it expires.',
  },
  {
    key: WRAPPED_STATE_KEY,
    storage: 'local',
    category: 'preference',
    purpose:
      'Which of your accounts has opened your year on DSIM this year, and whether its one-time invitation was answered, so the invitation and the unread dot do not come back.',
    retention: 'Until you clear your browser data.',
  },
  {
    key: WRAPPED_SOUND_KEY,
    storage: 'local',
    category: 'preference',
    purpose: 'Whether the music on your year on DSIM is switched off.',
    retention: 'Until you clear your browser data.',
  },
  {
    key: ROOM_RETURN_KEY,
    storage: 'session',
    category: 'necessary',
    purpose: 'The room you were in when you pressed Continue with Google, so you come back to it.',
    retention: 'Removed when you come back or leave the room, or when this browser tab closes.',
  },
  {
    key: WRAPPED_SIGNIN_KEY,
    storage: 'session',
    category: 'necessary',
    purpose: 'That you pressed Sign in on your year on DSIM, so the page opens once you are signed in.',
    retention: 'Ends with this browser tab.',
  },
  {
    key: VERIFY_BANNER_KEY,
    storage: 'session',
    category: 'necessary',
    purpose: 'That you dismissed the "verify your email" banner, so it stays dismissed.',
    retention: 'Ends with this browser tab.',
  },
  {
    key: CHUNK_RELOAD_KEY,
    storage: 'session',
    category: 'necessary',
    purpose:
      'Which version of the site this tab last reloaded from to pick up a new one, so a missing file cannot make it reload forever.',
    retention: 'Ends with this browser tab.',
  },
  {
    key: ANALYTICS_KEY,
    storage: 'local',
    category: 'preference',
    purpose:
      'Whether anonymous usage analytics are on. Absent means on, because DSIM’s own measurement is cookieless and carries no identifiers. On the public website the same switch also controls Google Analytics. The switch is below.',
    retention: 'Until you clear your browser data.',
  },
  {
    key: BANNERS_DISMISSED_KEY,
    storage: 'local',
    category: 'preference',
    purpose:
      'Which site banners (known bugs, notices) you closed, so a closed one stays closed. An edited banner shows again.',
    retention: 'Until you clear your browser data. Entries for banners that have ended are dropped.',
  },
  {
    key: CAMERA_KEY,
    storage: 'local',
    category: 'preference',
    purpose: 'Which 3D camera you last watched a match from.',
    retention: 'Until you clear your browser data.',
  },
  {
    key: CHAIN_DISCLAIMER_KEY,
    storage: 'local',
    category: 'preference',
    purpose: 'That you have read the notice explaining Chain Reaction is an unofficial game.',
    retention: 'Until you clear your browser data.',
  },
  {
    key: DRIVER_HEIGHT_KEY,
    storage: 'local',
    category: 'preference',
    purpose:
      'Your own height, if you entered it, to place BIOBUZZ’s 3D driver camera at your real eye level. Kept per device, since the person in front of the screen is not an account fact.',
    retention: 'Until you clear your browser data, or use the setting’s "Clear" button.',
  },
  {
    key: FREE_CAM_NAV_KEY,
    storage: 'local',
    category: 'preference',
    purpose: 'Which mouse-button layout the free 3D camera uses, and which way the scroll wheel zooms.',
    retention: 'Until you clear your browser data.',
  },
  {
    key: GRAPHICS_KEY,
    storage: 'local',
    category: 'preference',
    purpose:
      'The 3D quality preset for this machine. Kept per device rather than per account, because a graphics card is a property of the computer in front of you.',
    retention: 'Until you clear your browser data.',
  },
  {
    key: HOME_STATS_KEY,
    storage: 'local',
    category: 'preference',
    purpose:
      'The site-wide player and game counts the home page last showed, so they are on screen while the current ones load. Public totals; nothing about you.',
    retention: 'Until you clear your browser data. Replaced each time the home page loads the counts.',
  },
  {
    key: LAST_MODE_KEY,
    storage: 'local',
    category: 'preference',
    purpose: 'On a phone, the mode you picked last in each game, so Play starts it again.',
    retention: 'Until you clear your browser data.',
  },
  {
    key: IMPORT_SHARE_KEY,
    storage: 'local',
    category: 'preference',
    purpose:
      'Whether your imported robot’s picture and 3D model are sent to the rooms you play it in. Absent means you have not chosen yet, and nothing is sent until you do.',
    retention: 'Until you clear your browser data.',
  },
  {
    key: IMPORT_VISUALS_KEY,
    storage: 'local',
    category: 'preference',
    purpose:
      'Whether you see other players’ imported robots as the real thing (their picture, and their 3D model in BIOBUZZ) or as an outline. Off means nothing is downloaded for them.',
    retention: 'Until you clear your browser data.',
  },
  {
    key: LAN_SERVER_KEY,
    storage: 'local',
    category: 'preference',
    purpose: 'The address of the self-hosted server you last joined, so you can rejoin it.',
    retention: 'Until you clear your browser data, or leave the self-hosted server.',
  },
  {
    key: PACE_CURVES_KEY,
    storage: 'local',
    category: 'preference',
    purpose:
      'For the pace read-out: the score another run (your best, the record, or a replay you picked) had at each point of its match, worked out once from its replay so it is not worked out again every match.',
    retention:
      'The last 24 are kept, plus the replay you picked for each game; the oldest goes first past that.',
  },
  {
    key: PREDICTION_KEY,
    storage: 'local',
    category: 'preference',
    purpose:
      'Whether the client predicts your robot between server updates. A per-device feel setting, not an account one.',
    retention: 'Until you clear your browser data.',
  },
  {
    key: PREDICTION_OFF_NOTICE_KEY,
    storage: 'local',
    category: 'preference',
    purpose: 'That the "prediction is off" explanation has already been shown once.',
    retention: 'Until you clear your browser data.',
  },
  {
    key: RECORDS_BOARD_KEY,
    storage: 'local',
    category: 'preference',
    purpose: 'Which leaderboard you last looked at in each game (Solo, Duo, 1v1 or 2v2, and its filters), so Records opens on it.',
    retention: 'Until you clear your browser data.',
  },
  {
    key: SEEN_ANNOUNCEMENTS_KEY,
    storage: 'local',
    category: 'preference',
    purpose:
      'Which in-app announcements you have read, as a list of the last 200 announcement ids. It works signed out, which is why it is not on your account.',
    retention: 'Until you clear your browser data.',
  },
  {
    key: THEME_KEY,
    storage: 'local',
    category: 'preference',
    purpose:
      'Light, dark, or follow your system. Read before the first paint, so the page does not flash the wrong theme.',
    retention: 'Until you clear your browser data.',
  },
  {
    key: WINTER_KEY,
    storage: 'local',
    category: 'preference',
    purpose: 'Whether you want the winter decorations, once you have picked.',
    retention: 'Until you clear your browser data.',
  },
  {
    key: TOASTS_SEEN_KEY,
    storage: 'local',
    category: 'preference',
    purpose:
      'Which unlocked badges a corner notice has already told you about, as a list of the last 50 reward ids, so a reload does not tell you again.',
    retention: 'Until you clear your browser data.',
  },
  {
    key: SETUP_KEY,
    storage: 'local',
    category: 'preference',
    purpose: 'Whether you have finished or skipped the first-time setup on this device, so it is not shown again.',
    retention: 'Until you clear your browser data.',
  },
  {
    key: CONTROL_HINT_KEY,
    storage: 'local',
    category: 'preference',
    purpose: 'How many of your first runs on this device have shown the one-line list of controls, so it stops after three.',
    retention: 'Until you clear your browser data.',
  },
  {
    key: TUTORIAL_SEEN_KEY,
    storage: 'local',
    category: 'preference',
    purpose:
      'Which games’ tutorials you have finished, left or turned down on this device, so the first-run card for that game is not shown again.',
    retention: 'Until you clear your browser data.',
  },
  {
    key: VIEW_KEY,
    storage: 'local',
    category: 'preference',
    purpose: 'Whether matches are drawn in 2D or 3D on this device.',
    retention: 'Until you clear your browser data.',
  },
];

/** the entries in one category, in registry order — what the inventory table groups by */
export function storageKeysIn(category: StorageCategory): readonly StorageKeyEntry[] {
  return STORAGE_KEYS.filter((e) => e.category === category);
}

/**
 * Every category, in the order the page shows them — INCLUDING the empty one.
 *
 * The page prints "None" against a category with no entries rather than hiding it, which is
 * the whole reason `analytics` is worth listing: a visitor looking for the tracking keys gets
 * an answer instead of an absence, and if somebody later adds one it appears there by
 * construction rather than by anyone remembering to update the copy.
 */
export const STORAGE_CATEGORY_ORDER: readonly StorageCategory[] = [
  'necessary',
  'preference',
  'analytics',
];

/** the category heading, and one line saying what the group means */
export const STORAGE_CATEGORY_LABEL: Record<StorageCategory, string> = {
  necessary: 'Needed to play',
  preference: 'Your preferences',
  analytics: 'Analytics',
};

export const STORAGE_CATEGORY_BLURB: Record<StorageCategory, string> = {
  necessary: 'Without these the thing you asked for does not work. They are not tracking.',
  preference: 'Choices you made, remembered on this device. Nothing here is needed to play.',
  analytics: 'Measurement of how the app is used.',
};

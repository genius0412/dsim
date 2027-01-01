import { StrictMode, useEffect, useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './ui/App';
import { BannerStack } from './ui/BannerStack';
import { EventToasts } from './ui/EventToasts';
import { ClosedScreen } from './ui/ClosedScreen';
import { useShellState } from './ui/shellState';
import { initTouchDevice, saveNeeded, useSaveNeeded } from './ui/device';
import { SaveScreen, TurnScreen } from './ui/PhoneScreens';
import { BOOT_WAIT_MS, BUILD_CLOSED, getSiteState, isClosed, loadSiteStatus, useSiteState } from './net/siteStatus';
import { NoticePoller } from './ui/NoticePoller';
import { PadNavLayer } from './ui/PadNavLayer';
import { initPhysics } from './sim/physicsEngine';
import { initTheme } from './theme';
import { stampWinter } from './winter';
import { initScrollbarWidth } from './ui/scrollbar';
import { AdsProvider } from './ads/AdsProvider';
import { loadCmp } from './ads/adsense';
import { adoptLanFromOrigin } from './net/lanAdopt';
import { CHUNK_RELOAD_KEY } from './storageKeys';
import { optionalChunkFailed } from './optionalChunks';
import { appBuild, probePrimary } from './net/env';
import { dismissBoot, holdBoot } from './ui/screenFade';
import { AppBoundary, StartFailed } from './ui/AppBoundary';
// Self-hosted (not a CDN <link>): the Electron build runs from file:// with
// vite `base: './'`, so fingerprinted woff2 must be bundled to resolve offline.
// Variable cuts, because shell.css asks for weights off the 100 grid (750).
import '@fontsource-variable/plus-jakarta-sans';
import '@fontsource-variable/space-grotesk';
import './ui/styles.css';
import './ui/shell.css';
// the tutorial step card (roadmap item 6). Its own file, after the two big sheets: `styles.css`/
// `shell.css` are one large, actively-edited cascade and these rules are additive. NOT last:
// the phone sheets follow it, so a phone or tablet override of the card belongs in `phone-match.css`.
import './ui/tutorial.css';
// phones and tablets, after the shell it adjusts
import './ui/phone.css';
import './ui/phone-lobby.css';
import './ui/phone-settings.css';
import './ui/phone-records.css';
import './ui/phone-match.css';
import './ui/phone-social.css';
import './ui/phone-start.css';
import './ui/phone-replay.css';

// The inline script in index.html already stamped data-theme for the first paint.
// This re-stamps from the same key and, when the pref is 'system', arms the
// prefers-color-scheme listener so an OS switch is picked up live.
initTheme();
stampWinter();
// before the first render: the app bar pads itself by the scroll track a screen lacks (`scrollbar.ts`)
initScrollbarWidth();
// a phone or tablet: keep Android's install offer and stop pinch zoom, both before React
initTouchDevice();

// Consent BEFORE the auction. index.html hardcodes the adsbygoogle tag so the
// AdSense crawler finds it on every route, which means the tag is already parsing
// by the time React mounts - a CMP that waited for the first ad slot would arrive
// far too late to gate anything. No-ops without a publisher id, and under Electron.
loadCmp();

/**
 * THE APP'S TWO FACES BEFORE THE FIRST SCREEN. Asked for now, not when the first text wants them, and
 * the boot screen waits for them (at most `FONT_HOLD_MS`), so Home is never laid out in the fallback
 * face and laid out again a moment later.
 */
const FONT_HOLD_MS = 3000;
/** ...and the app itself waits this long, so Home is laid out once even under the boot screen */
const FONT_MOUNT_MS = 1000;
const fontsLoaded: Promise<unknown> = document.fonts
  ? Promise.all(['1em "Plus Jakarta Sans Variable"', '1em "Space Grotesk Variable"'].map((f) => document.fonts.load(f))).catch(() => {})
  : Promise.resolve();
const releaseFonts = holdBoot();
void fontsLoaded.then(releaseFonts);
window.setTimeout(releaseFonts, FONT_HOLD_MS);
const fontsOrTimeout = Promise.race([fontsLoaded, new Promise<void>((r) => setTimeout(r, FONT_MOUNT_MS))]);

// Init the Rapier physics WASM (shared src/sim) before the first sim step. It
// inlines its WASM as base64 (no separate asset), so this is a fast local
// decode — block the initial render on it so no GameController steps early.
// If this page was served BY a LAN host, play on that host. Runs alongside the physics
// init rather than after it, so a guest at a venue never waits on it; it resolves in
// milliseconds on a LAN and is skipped outright on https. See src/net/lanAdopt.ts.
const lanReady = adoptLanFromOrigin().catch(() => false);

// A STALE CHUNK AFTER A DEPLOY. A tab opened before a deploy still asks for the old hashed
// `assets/<name>-<hash>.js`, which is gone, and Vite fires this before the lazy import rejects.
// Reload ONCE PER BUILD to pick up the new one; the session entry stops a loop when the file is
// missing for some other reason (offline), which `LoadBoundary` then reports on the page.
//
// ⚠️ PER BUILD, not once per tab. The entry used to be a bare '1' that nothing ever cleared, so
// a long-lived tab — the desktop shell loading the live site, a Discord Activity — reloaded for
// the FIRST deploy and then showed the error page for every deploy after it. It now records the
// build that reloaded: the same build failing again is the loop being stopped, while the NEW
// build it reloaded into going stale at the next deploy is a fresh case and reloads once more.
window.addEventListener('vite:preloadError', (e) => {
  // a chunk the app runs without (the BIOBUZZ robot kit) handles its own failure: `optionalChunks.ts`
  if (optionalChunkFailed(e.payload)) return;
  const build = appBuild();
  try {
    if (sessionStorage.getItem(CHUNK_RELOAD_KEY) === build) return;
    sessionStorage.setItem(CHUNK_RELOAD_KEY, build);
  } catch {
    return; // no storage, no loop guard: let LoadBoundary show the error instead
  }
  e.preventDefault();
  location.reload();
});

/*
 * THE SITE STATUS BEFORE THE FIRST PAINT (`src/net/siteStatus.ts`). Asked now, beside the
 * physics init, so a closed site renders the closed screen instead of the menus:
 *  - a build baked closed (the alpha) mounts the closed screen at once, no network wait;
 *  - a closed answer mounts it the moment it lands, physics or not;
 *  - otherwise the app waits for the answer at most BOOT_WAIT_MS from here, then opens (FAIL
 *    OPEN: an unreachable server is not a closed site). A later answer can still close it.
 */
probePrimary();
const statusRead = loadSiteStatus();
const statusOrTimeout = Promise.race([statusRead, new Promise<void>((r) => setTimeout(r, BOOT_WAIT_MS))]);

let bootReady = false;
/** the physics engine did not load (`initPhysics()` rejected): the gate shows `StartFailed` in place of the app */
let bootFailed = false;
/**
 * A BUILD BAKED CLOSED (the alpha) KEEPS THE BOOT SCREEN UP WHILE IT ASKS. It mounts at once, and
 * before the first answer every viewer reads as closed, so a tester saw "Alpha is closed · Checking
 * your account…" on every cold load until the token and status read came back (it wakes an idle
 * router: 4 s for `/health` and 7.8 s for `/api/status`, measured on `dsim-alpha-primary` on
 * 2026-11-02). The closed screen now waits for that answer, or for `GATE_WAIT_MS` if it never comes,
 * on the boot screen.
 */
const GATE_WAIT_MS = 10000;
let gateWait = BUILD_CLOSED;
let bootVersion = 0;
const bootSubs = new Set<() => void>();
const bumpBoot = (): void => {
  bootVersion++;
  bootSubs.forEach((f) => f());
};
const useBootVersion = (): number =>
  useSyncExternalStore(
    (cb) => {
      bootSubs.add(cb);
      return () => bootSubs.delete(cb);
    },
    () => bootVersion,
  );
if (gateWait)
  window.setTimeout(() => {
    gateWait = false;
    bumpBoot();
  }, GATE_WAIT_MS);

/**
 * THE GATE. Closed means the closed screen, in place of everything else. A player already in a
 * match keeps it until they leave the match screen (the server lets a running match finish);
 * `App` reports that through `shellState`.
 */
function Root() {
  const site = useSiteState();
  const shell = useShellState();
  useBootVersion();
  const ready = bootReady;
  const closed = isClosed(site) && !shell.inMatch;
  // a phone or tablet browser: save DSIM to the home screen first. Read off the address, so leaving a
  // legal page for the app shows it (`shell` re-renders this on every route)
  const save = useSaveNeeded();
  // the first answer is not in yet, on a build that starts closed: stay on the boot screen
  const asking = closed && gateWait && !site.loaded;
  const showing = (save && BUILD_CLOSED) || (closed ? !asking : save || ready || bootFailed);
  useEffect(() => {
    if (showing) dismissBoot();
  }, [showing]);
  return (
    <StrictMode>
      {/* on a build that is always closed (the alpha) saving comes first: a sign-in made in the browser does not
          reach the saved app, and it let the browser play on */}
      {save && (BUILD_CLOSED || !closed) ? (
        <SaveScreen />
      ) : closed ? (
        asking ? null : <ClosedScreen />
      ) : bootFailed ? (
        <StartFailed />
      ) : ready ? (
        <>
          {/* a throw anywhere in the app is a card with a way Home, never an empty page (`AppBoundary`) */}
          <AppBoundary full>
            {/* Wraps everything because the game screen renders OUTSIDE the app shell
                (App returns it early), and that is where the ad columns live. */}
            <AdsProvider>
              <App />
            </AdsProvider>
          </AppBoundary>
          <BannerStack />
          {/* THE EVENT TOASTS (`src/eventToasts.ts`): your best, your rating, a badge, the community's
              news. Beside `<App/>` for the banner stack's reason: on every page, early returns included. */}
          <EventToasts />
          {/* CONTROLLER NAVIGATION. Beside `<App/>` rather than inside it, for the reason the ad
              provider wraps it: the game, lobby, record and ranked screens are returned EARLY and
              would each have to remember to mount this. It renders through a portal to `body`, so
              its position here costs it nothing, and it polls nothing until a pad connects. */}
          <PadNavLayer />
          <TurnScreen />
        </>
      ) : null}
      {/* the site status poll runs on BOTH sides of the gate: it is what reopens a closed screen */}
      <NoticePoller />
      {/* Page views are sent by `trackPageview` (`src/pageviews.ts`) from App's route effect,
          which applies the opt-out and strips the query string itself. */}
    </StrictMode>
  );
}

// Nothing renders until there is something to show (the closed screen, or the app). Until then the
// boot screen (`#seo-home`, beside `#root`) is what is on the page, and `dismissBoot` fades it after.
let mounted = false;
const mount = (): void => {
  if (mounted) return;
  mounted = true;
  createRoot(document.getElementById('root')!).render(<Root />);
};
if (BUILD_CLOSED || saveNeeded()) mount();
void statusRead.then(() => {
  if (isClosed(getSiteState())) mount();
});
Promise.all([initPhysics(), lanReady, statusOrTimeout, fontsOrTimeout]).then(
  () => {
    bootReady = true;
    bumpBoot();
    mount();
  },
  // A REJECTION IS A SCREEN, NOT A SILENCE. `initPhysics()` is the one input that can reject (the others
  // are caught or timed), and with nothing handling it `mount()` never ran: the boot screen stayed
  // up for good, the mark and its bar, with no message and nothing to press. Mount the failure card; the
  // boot screen fades off it like off any first screen. A site closed since (`Root`) still gets its own.
  (err: unknown) => {
    // eslint-disable-next-line no-console
    console.warn('[app] Couldn’t load the physics engine.', err);
    bootFailed = true;
    bumpBoot();
    mount();
  },
);

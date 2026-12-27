/**
 * GOOGLE ANALYTICS 4, PRODUCTION WEBSITE ONLY (docs/area/monetization.md, "Google Analytics").
 *
 * It exists because an advertising partner accepts visit counts only from Google Analytics.
 * It counts visits. It is never used for advertising, and most visitors are teenagers, so
 * every advertising and personalisation feature is off.
 *
 * ⚠️ EVERYTHING GOES THROUGH `gaAllowed`. When it says no, nothing of Google's is requested
 * and nothing is defined on `window`. With `VITE_GA_ID` unset the app behaves as it did before.
 * The static content pages (`scripts/sitegen.mjs`) apply the same gate in an inline snippet;
 * `scripts/siteaudit.mjs` checks the two region lists agree.
 *
 * ⚠️ WHAT IS SENT: `page_view` is the only event THIS CODE sends (GA4's own Enhanced measurement events
 * are separate, see below), no custom events, no user id. `page_location` is the
 * origin plus `gaPathOf` (`normalizePath`, then a fixed list of router words, so a typed competition
 * slug becomes a placeholder too), so no username, room code, replay id, slug or query string leaves
 * the browser. `page_title` is derived from that same path, never from `document.title`, which on a
 * profile page holds a name. In the GA4 stream, Enhanced measurement may be on, but "Page changes based
 * on browser history events" and "Form interactions" must be OFF: the first sends a page_view with the
 * raw address (measured 2026-11-28). Scroll, outbound click and download events stay on; GA4 sends them
 * itself with the scrubbed `page_location`.
 *
 * Pure parts at the top so `scripts/smoke.ts` can test them under plain Node.
 */
import { SITE_URL } from './seo';
import { normalizePath } from './pathScrub';
import { analyticsAllowed } from './analyticsPref';

/** the shape a measurement id must have; anything else means "no Google Analytics in this build" */
const GA_ID_RE = /^G-[A-Z0-9]{6,12}$/;

/** the regions where analytics storage is DENIED: EU 27, IS, LI, NO, GB, CH and the EU outermost regions */
export const GA_DENY_REGIONS: readonly string[] = [
  'AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU', 'IE', 'IT', 'LV',
  'LT', 'LU', 'MT', 'NL', 'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE', 'IS', 'LI', 'NO', 'GB', 'CH',
  // EU outermost regions and territories that have their own country codes
  'GF', 'GP', 'MQ', 'YT', 'RE', 'MF', 'AX',
];

/** the production hosts: derived from the one site constant */
const PROD_HOST = new URL(SITE_URL).hostname;
const PROD_HOSTS: readonly string[] = [PROD_HOST, PROD_HOST.replace(/^www\./, '')];

export interface GaGate {
  /** the build's `VITE_GA_ID` */
  id: string | undefined;
  /** `location.hostname` */
  host: string;
  /** the build's first-party analytics flag (`VITE_ANALYTICS=1`), which the Your data switch also reads */
  buildOn: boolean;
  /** the desktop shell */
  desktop: boolean;
  /** the in-app usage-measurement switch */
  measurementOn: boolean;
  /** `navigator.globalPrivacyControl` */
  gpc: unknown;
}

/** every condition must hold; see the file header */
export function gaAllowed(g: GaGate): boolean {
  if (!g.id || !GA_ID_RE.test(g.id)) return false;
  if (!PROD_HOSTS.includes(g.host.toLowerCase())) return false;
  if (!g.buildOn) return false;
  if (g.desktop) return false;
  if (!g.measurementOn) return false;
  if (g.gpc === true) return false;
  return true;
}

/** the title for a scrubbed path: fixed text plus the placeholder path, never a document title */
export function gaTitleOf(scrubbedPath: string): string {
  return 'DSIM ' + scrubbedPath;
}

/**
 * The referrer as Google may see it: an external one is its origin plus '/', a same-site one is this
 * site's own root (never an earlier page's address), none is ''. Always SET, because left unset gtag
 * falls back to the raw `document.referrer`.
 */
export function gaReferrerOf(referrer: string, origin: string): string {
  try {
    const u = new URL(referrer);
    return u.hostname.toLowerCase() === new URL(origin).hostname.toLowerCase() ? origin + '/' : u.origin + '/';
  } catch {
    return '';
  }
}

/** the router's own words: game ids and every fixed route word (`parseScreen`, `screenSuffix`, `scripts/siteroutes.mjs`) */
const ROUTE_WORDS: ReadonlySet<string> = new Set([
  'decode', 'chain', 'biobuzz',
  'play', 'replay', 'profile', 'competitions', 'configure', 'records', 'my-robot', 'leaderboard', 'stats',
  'modes', 'match-setup', 'solo-setup', 'practice-setup', 'lobby', 'rooms', 'watch', 'discord-lobbies',
  'duo-record', 'record', 'ranked', 'lan', 'download', 'contributors', 'privacy', 'terms', 'donate',
  'changelogs', 'account', 'admin', 'wrapped',
  'robot', 'controls', 'audio', 'graphics', 'network', 'import', 'career', 'achievements', 'hub',
  'appearance', 'reset', 'verify', 'gallery',
]);
/** the words after `/competitions/<slug>/` */
const COMP_WORDS: ReadonlySet<string> = new Set(['overview', 'entrants', 'matches', 'rankings', 'playoffs', 'manage', 'log', 'edit', 'play']);

/**
 * THE PATH GOOGLE MAY SEE: `normalizePath`, then a segment survives only if it is a placeholder or a
 * fixed router word. FAIL CLOSED: anything else, such as a competition slug a person typed, is `:x`.
 * The segment after `/competitions/` is a slug unless it is `new`.
 */
export function gaPathOf(path: string): string {
  const segs = normalizePath(path).split('/');
  let comp = -1;
  const out = segs.map((seg, i) => {
    if (!seg || seg.startsWith(':')) return seg;
    const w = seg.toLowerCase();
    if (w === 'competitions' && comp < 0) comp = i;
    else if (comp >= 0 && i === comp + 1) return w === 'new' ? 'new' : ':slug';
    else if (comp >= 0 && i > comp + 1) return COMP_WORDS.has(w) ? w : ':x';
    return ROUTE_WORDS.has(w) ? w : ':x';
  });
  return out.join('/') || '/';
}

// ---- the live half ----------------------------------------------------------

const ID: string =
  (((import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {}).VITE_GA_ID ?? '').trim();

type GtagWindow = { dataLayer?: unknown[]; gtag?: (...a: unknown[]) => void } & Record<string, unknown>;

function gate(): boolean {
  if (typeof window === 'undefined' || !ID) return false;
  const w = window as unknown as { dsim?: { isDesktop?: boolean } };
  return gaAllowed({
    id: ID,
    host: window.location.hostname,
    buildOn: BUILD_ON,
    desktop: !!w.dsim?.isDesktop || window.location.protocol === 'file:',
    measurementOn: analyticsAllowed(),
    gpc: (navigator as unknown as { globalPrivacyControl?: unknown }).globalPrivacyControl,
  });
}

/** the build flag the Your data switch reads (`analyticsEnabled` in src/analytics.ts, which cannot be imported under Node) */
const BUILD_ON =
  ((((import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {}).VITE_ANALYTICS ?? '').trim()) === '1';

let loaded = false;
let lastPath = '';

function load(): void {
  const w = window as unknown as GtagWindow;
  w.dataLayer = w.dataLayer || [];
  w.gtag = function () {
    // gtag.js reads the `arguments` object itself, not an array
    // eslint-disable-next-line prefer-rest-params
    w.dataLayer!.push(arguments);
  };
  const gtag = w.gtag;
  gtag('consent', 'default', {
    ad_storage: 'denied',
    ad_user_data: 'denied',
    ad_personalization: 'denied',
    analytics_storage: 'denied',
    region: [...GA_DENY_REGIONS],
  });
  gtag('consent', 'default', {
    ad_storage: 'denied',
    ad_user_data: 'denied',
    ad_personalization: 'denied',
    analytics_storage: 'granted',
  });
  gtag('js', new Date());
  gtag('config', ID, { send_page_view: false, allow_google_signals: false, allow_ad_personalization_signals: false });
  const s = document.createElement('script');
  s.async = true;
  s.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(ID);
  document.head.appendChild(s);
  loaded = true;
}

/**
 * Apply the measurement switch to a session where GA is already running: off sets Google's own
 * `ga-disable-<id>` flag, on clears it. Called when the switch changes and before each page view.
 */
export function gaSync(): void {
  if (typeof window === 'undefined' || !ID) return;
  const open = gate();
  if (loaded) (window as unknown as GtagWindow)['ga-disable-' + ID] = !open;
  if (!open) clearGaCookies();
}

/**
 * Remove Google's `_ga` and `_ga_<id>` cookies once the gate is closed (the switch was turned off, or
 * GPC arrived). Only on the production host: a localhost cookie of the same name belongs to somebody else.
 */
function clearGaCookies(): void {
  try {
    const host = window.location.hostname.toLowerCase();
    if (!PROD_HOSTS.includes(host) || !/(?:^|;\s*)_ga(?:_[A-Z0-9]+)?=/.test(document.cookie)) return;
    const labels = host.split('.');
    const domains = [''];
    for (let i = 0; i < labels.length - 1; i++) domains.push(';domain=' + (i === 0 ? '' : '.') + labels.slice(i).join('.'));
    domains.push(';domain=.' + host);
    for (const c of document.cookie.split(';')) {
      const name = c.split('=')[0].trim();
      if (!/^_ga(?:_[A-Z0-9]+)?$/.test(name)) continue;
      for (const d of domains) document.cookie = name + '=;expires=Thu, 01 Jan 1970 00:00:00 GMT;path=/' + d;
    }
  } catch {
    /* nothing to clear */
  }
}

/** RECORD ONE PAGE VIEW from `App`'s route effect, beside `trackPageview`. `path` has no query. */
export function gaPageview(path: string): void {
  try {
    if (!gate()) {
      gaSync();
      return;
    }
    if (!loaded) load();
    gaSync();
    const p = gaPathOf(path);
    if (p === lastPath) return;
    lastPath = p;
    const w = window as unknown as GtagWindow;
    const set: Record<string, string> = { page_location: window.location.origin + p, page_title: gaTitleOf(p) };
    set.page_referrer = gaReferrerOf(document.referrer, window.location.origin);
    w.gtag!('set', set);
    w.gtag!('event', 'page_view', { page_location: set.page_location, page_title: set.page_title });
  } catch {
    /* measurement must never break the page it watches */
  }
}

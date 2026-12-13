/**
 * THE ROUTE SPACE the static host has to keep on the app, and the rewrites that follow from it.
 *
 * Why this file exists: `vercel.json` used to send EVERY unmatched path to /index.html, so the
 * site could never answer 404 and a crawler saw one page at every URL. The content pages
 * (`site/pages`, `scripts/sitegen.mjs`) need that catch-all gone, which makes the rewrite list
 * the only thing standing between a shared replay link and a 404. So the list is DATA, derived
 * from the router's own source by `scripts/siteaudit.mjs`, and `vercel.json` is asserted equal to
 * what `computeRewrites()` returns.
 *
 * Zero dependencies, pure, importable from vite.config.ts.
 */

/**
 * The first path segments the client router (`parseScreen` in src/ui/App.tsx) recognises when
 * there is NO game prefix: the legacy, pre-prefix links ("old links and anything bookmarked
 * before the nav restructure"), the password-reset / verify emails (`/account/reset`,
 * `/account/verify`), the profile share link (`/profile/<name>`) and the GitHub/Discord link
 * return (`/account?link=`). The router matches most of them with `startsWith`, but nothing in the
 * app ever EMITS a path with characters glued onto a segment (every emitted path is `/<seg>` or
 * `/<seg>/...`, and a word that is meant to be accepted, like `records`, is its own entry), so the
 * rewrite takes the segment or the segment plus `/...`. `/landing`, `/admin.php` and `/downloads`
 * are 404s, and a future page whose slug starts with one of these words is not swallowed.
 *
 * `siteaudit` fails if `parseScreen` grows a segment that is not in this list.
 */
export const LEGACY_SEGMENTS = [
  // `/play` is what the router EMITTED before the game prefix existed (3e8b2988, 2026-07-07). A live
  // game cannot be restored from a URL, so it always landed on Home; an old bookmark still should.
  'play',
  'replay',
  'profile',
  'competitions',
  'configure',
  'records',
  'my-robot',
  'leaderboard',
  'stats',
  'modes',
  'match-setup',
  'solo-setup',
  'practice-setup',
  'lobby',
  'rooms',
  'watch',
  'discord-lobbies',
  'duo-record',
  'record',
  'ranked',
  'lan',
  'download',
  'contributors',
  'privacy',
  'terms',
  'donate',
  'changelogs',
  'account',
  'admin',
  // DSIM Wrapped, a player's year (`src/ui/wrapped/`)
  'wrapped',
];

/** the top-level paths that are generated content pages (never rewritten to the app) */
export const CONTENT_ROOTS = ['guides', 'faq', 'about', 'patch-notes'];

/**
 * Everything the app route rewrites send to /index.html, as Vercel `source` patterns.
 * `gameIds` is `GAME_IDS` from src/games/types.ts (siteaudit reads it from the source).
 *
 * Shape follows the old catch-all, which is known to work on Vercel: ONE capture group per
 * source, with non-capturing groups inside (path-to-regexp rejects nested capturing groups).
 */
export function computeRewrites(gameIds) {
  const games = gameIds.join('|');
  const legacy = LEGACY_SEGMENTS.join('|');
  return [
    // the desktop-build proxy: first, and unchanged. It is a function, reached by this rewrite.
    { source: '/download/:asset', destination: '/api/download?asset=:asset' },
    // /<game> and everything under it: the router prefix-matches, so does this
    { source: `/((?:${games})(?:/.*)?)`, destination: '/index.html' },
    // legacy unprefixed links: the segment, or the segment and anything under it
    { source: `/((?:${legacy})(?:/.*)?)`, destination: '/index.html' },
  ];
}

/**
 * Would this pathname be served the app by the rewrites above? (The same test Vercel applies:
 * the source patterns are full-match regexes over the path with a leading slash.) A path that
 * is a real file wins before any rewrite, so callers test files separately.
 */
export function matchesAppRewrite(pathname, gameIds) {
  // skip the download rewrite: it is a function route, not the app
  for (const r of computeRewrites(gameIds).slice(1)) {
    const re = new RegExp('^' + r.source.replace(/^\//, '/') + '$');
    if (re.test(pathname)) return true;
  }
  return false;
}

/**
 * The URLs that were in public/sitemap.xml before the content pages: real PAGES of the app with
 * content a crawler can read (see `applyRouteMeta` in src/seo.ts). Live-session surfaces
 * (play, lobby, ranked, replay, account) are deliberately absent and Disallowed in robots.txt.
 * `/` is the SITE home; `/decode`, `/chain`, `/biobuzz` are the games' own landing pages.
 */
export const APP_SITEMAP = [
  { path: '/', changefreq: 'weekly', priority: '1.0' },
  { path: '/decode', changefreq: 'weekly', priority: '0.8' },
  { path: '/chain', changefreq: 'weekly', priority: '0.8' },
  { path: '/biobuzz', changefreq: 'weekly', priority: '0.8' },
  { path: '/decode/modes', changefreq: 'monthly', priority: '0.6' },
  { path: '/decode/configure/robot', changefreq: 'monthly', priority: '0.6' },
  { path: '/decode/records', changefreq: 'daily', priority: '0.6' },
  { path: '/decode/download', changefreq: 'weekly', priority: '0.7' },
  { path: '/decode/changelogs', changefreq: 'weekly', priority: '0.5' },
  { path: '/decode/contributors', changefreq: 'monthly', priority: '0.4' },
  { path: '/decode/privacy', changefreq: 'yearly', priority: '0.3' },
  { path: '/decode/terms', changefreq: 'yearly', priority: '0.3' },
];

/** legacy segments kept on purpose although `parseScreen` no longer names them */
export const LEGACY_NOT_IN_ROUTER = ['play'];

/** files in public/ and the build output that exist at the root (a request for one never reaches a rewrite) */
export const ROOT_FILES = [
  '/favicon.svg',
  '/icon-192.png',
  '/icon-512.png',
  '/apple-touch-icon.png',
  '/og.png',
  '/manifest.webmanifest',
  '/robots.txt',
  '/sitemap.xml',
  '/version.json',
  '/ads.txt',
  '/index.html',
  '/404.html',
];

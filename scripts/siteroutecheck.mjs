/**
 * THE ROUTE CHECKS, shared by `npm run siteaudit` and the Vite plugin (`scripts/sitePlugin.mjs`,
 * which runs them in every web build so `npm run build` fails when the router and `vercel.json`
 * disagree). There is no preview deployment of a branch, and with the catch-all rewrite gone a
 * route the rewrites do not name is a 404 in production, so this is the net.
 *
 * `checkRoutes({ root, contentPaths })` returns `[{ ok, rule, detail, warn? }]`. It never throws for a
 * disagreement. If it cannot READ the router (the function moved, or `parseScreen` uses a form the
 * reader does not understand) that is a failed result saying so, never a silent pass.
 */

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { CONTENT_ROOTS, LEGACY_NOT_IN_ROUTER, LEGACY_SEGMENTS, ROOT_FILES, computeRewrites, matchesAppRewrite } from './siteroutes.mjs';
import { readGameIds } from './sitegen.mjs';

const norm = (s) => s.replace(/\r\n/g, '\n');
const read = (root, p) => norm(readFileSync(join(root, p), 'utf8'));

/** the body of `function <name>(` up to its closing brace at column 0, or '' */
function functionBody(src, name) {
  const i = src.indexOf(`function ${name}(`);
  const j = i >= 0 ? src.indexOf('\n}\n', i) : -1;
  return i >= 0 && j > i ? src.slice(i, j) : '';
}

/** drop comments so a path mentioned in prose is not read as a route */
const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[\s;{}(,])\/\/.*$/gm, '$1');

/**
 * Forms of path test in `parseScreen` the reader understands: a quoted string starting `/seg`
 * (`startsWith('/x')`, `startsWith("/x")`, a template string, `=== '/x'`), and a regex starting
 * `^\/seg` or `^\/(a|b)`. Any other way of reading the path (split, indexOf, includes, slice,
 * new RegExp, ...) fails the read instead of passing silently.
 */
export function readRouterSegments(appSrc) {
  const problems = [];
  const body = stripComments(functionBody(appSrc, 'parseScreen'));
  if (!body) return { segments: new Set(), problems: ['`parseScreen` was not found in src/ui/App.tsx (moved or renamed)'] };
  for (const bad of ['.split(', 'new RegExp(', '.indexOf(', '.includes(', '.slice(', '.substring(', '.substr(', '.lastIndexOf(', '.endsWith(', '.replace(']) {
    if (body.includes(bad)) problems.push(`parseScreen uses \`${bad}\`, a way of reading the path that scripts/siteroutecheck.mjs does not understand; teach it, or the route list cannot be checked`);
  }
  const segments = new Set();
  for (const m of body.matchAll(/['"`]\/([a-z][a-z0-9-]*)/g)) segments.add(m[1]);
  for (const m of body.matchAll(/\^\\\/([a-z][a-z0-9-]*)/g)) segments.add(m[1]);
  for (const m of body.matchAll(/\^\\\/\((?:\?:)?([a-z0-9|-]+)\)/g)) for (const s of m[1].split('|')) segments.add(s);
  if (segments.size < 5) problems.push(`only ${segments.size} route segments could be read from parseScreen (expected about 28)`);
  return { segments, problems };
}

export function checkRoutes({ root, contentPaths = [] }) {
  const out = [];
  const add = (ok, rule, detail = '') => out.push({ ok, rule, detail });
  let appSrc = '';
  try {
    appSrc = read(root, 'src/ui/App.tsx');
  } catch (e) {
    add(false, 'src/ui/App.tsx is readable', String(e));
    return out;
  }
  const gameIds = readGameIds(root);

  // 1. game ids
  {
    if (gameIds.length < 3) add(false, 'GAME_IDS read from src/games/types.ts', `got ${JSON.stringify(gameIds)}`);
    const bad = gameIds.filter((g) => !matchesAppRewrite('/' + g, gameIds) || !matchesAppRewrite(`/${g}/replay/x`, gameIds));
    add(bad.length === 0, 'every game id is on the app', bad.length ? bad.join(', ') : gameIds.join(', '));
  }

  // 2. the router's own first segments. Every segment read is a WHOLE word (up to the quote or the
  // slash), so a literal like `startsWith('/record')` is its own entry, and the rewrite's "segment or
  // segment + /..." shape loses no path the app ever links to.
  {
    const { segments, problems } = readRouterSegments(appSrc);
    for (const p of problems) add(false, 'the router can be read', p);
    if (problems.length === 0) {
      const missing = [...segments].filter((s) => !LEGACY_SEGMENTS.includes(s));
      add(
        missing.length === 0,
        'parseScreen segments are all in LEGACY_SEGMENTS',
        missing.length
          ? `the router resolves ${missing.map((s) => '/' + s).join(', ')} and scripts/siteroutes.mjs does not list it, so an old link would 404`
          : `${segments.size} read from the router`,
      );
      const extra = LEGACY_SEGMENTS.filter((s) => !segments.has(s) && !LEGACY_NOT_IN_ROUTER.includes(s));
      if (extra.length) out.push({ ok: true, warn: true, rule: 'LEGACY_SEGMENTS', detail: `not found in parseScreen any more (safe to drop): ${extra.join(', ')}` });
    }
  }

  // 3. concrete URLs the app emits
  {
    const suffixSrc = stripComments(functionBody(appSrc, 'screenSuffix'));
    if (!suffixSrc) add(false, 'screenSuffix found in src/ui/App.tsx', 'moved or renamed');
    const suffixes = new Set(['']);
    for (const m of suffixSrc.matchAll(/(['`])(\/[^'`]*)\1/g)) suffixes.add(m[2].replace(/\$\{[^}]*\}/g, 'x1'));
    suffixes.add('/gallery/some-scene');
    const paths = new Set();
    for (const g of gameIds) for (const s of suffixes) paths.add(`/${g}${s}`);
    let auth = '';
    try {
      auth = read(root, 'src/lib/authFlows.ts');
    } catch {
      add(false, 'src/lib/authFlows.ts is readable', 'missing');
    }
    const resets = [...auth.matchAll(/export const (?:RESET|VERIFY)_PATH = '([^']+)'/g)];
    add(resets.length === 2, 'the password-reset and email-verify paths were found', resets.map((m) => m[1]).join(', ') || 'none');
    for (const m of resets) paths.add(m[1]);
    paths.add('/profile/someone');
    paths.add('/account');
    for (const s of LEGACY_SEGMENTS) {
      paths.add('/' + s);
      paths.add(`/${s}/x`);
    }
    // nothing relies on characters glued to a segment: every UNPREFIXED path an emitter produces
    // has a whole legacy word as its first segment
    const glued = [...resets.map((m) => m[1]), '/profile/someone', '/account'].filter((p) => !LEGACY_SEGMENTS.includes(p.split('/')[1]));
    add(glued.length === 0, 'unprefixed emitted paths start with a whole legacy segment', glued.join(', '));
    const unmatched = [...paths].filter((p) => !matchesAppRewrite(p, gameIds));
    add(unmatched.length === 0, 'every path the app emits matches an app rewrite', unmatched.length ? unmatched.slice(0, 12).join('  ') : `${paths.size} paths`);
  }

  // 4. content pages are not caught
  {
    const content = [...new Set(['/guides', '/patch-notes', '/faq', '/about', '/404', ...contentPaths])];
    const caught = content.filter((p) => matchesAppRewrite(p, gameIds));
    add(caught.length === 0, 'no content page is shadowed by a rewrite', caught.length ? caught.join(', ') : `${content.length} paths`);
    // a slug that merely STARTS with a legacy word must not be swallowed either
    const prefixed = LEGACY_SEGMENTS.map((s) => `/${s}-guide`).concat(LEGACY_SEGMENTS.map((s) => `/${s}s`).filter((p) => !LEGACY_SEGMENTS.includes(p.slice(1)))).filter((p) => matchesAppRewrite(p, gameIds));
    add(prefixed.length === 0, 'a path that only starts with a legacy word is not an app route', prefixed.slice(0, 6).join(', '));
    const roots = CONTENT_ROOTS.filter((r) => matchesAppRewrite('/' + r, gameIds) || matchesAppRewrite(`/${r}/x`, gameIds));
    add(roots.length === 0, 'content roots are free of rewrites', roots.length ? roots.join(', ') : CONTENT_ROOTS.join(', '));
  }

  // 5. junk is not caught
  {
    const junk = [
      '/foo', '/wp-login.php', '/wp-admin/setup.php', '/index.php', '/.env', '/.git/config', '/phpmyadmin', '/xmlrpc.php',
      '/favicon.ico', '/sitemap.xml.gz', '/robots.txt.bak', '/Decode', '/Decode/modes', '/decodefoo', '/biobuzzz/modes',
      '/guides/nope', '/guides/nope/x', '/about/team', '/faq/x', '/patch-notes/x', '/assets/missing.js', '/api/nope',
      '/venues/missing.glb', '/zzz-nope-9', '/a/b/c/d', '/null', '/undefined', '/home', '/login', '/signin', '/join/abc', '/room/abc',
      '/landing', '/admin.php', '/administrator', '/stats-page', '/stats.php', '/downloads', '/account.php', '/lanes', '/records-explained',
    ];
    const caught = junk.filter((p) => matchesAppRewrite(p, gameIds));
    add(caught.length === 0, 'junk paths match no app rewrite', caught.length ? caught.join(', ') : `${junk.length} paths`);
  }

  // 6. vercel.json
  try {
    const cfg = JSON.parse(read(root, 'vercel.json'));
    const want = computeRewrites(gameIds);
    const got = cfg.rewrites ?? [];
    const same = JSON.stringify(got) === JSON.stringify(want);
    add(
      same,
      'vercel.json rewrites equal computeRewrites()',
      same
        ? `${got.length} rewrites`
        : 'they differ. Regenerate with computeRewrites(GAME_IDS) from scripts/siteroutes.mjs (the expected list is ' + JSON.stringify(want.map((r) => r.source)) + ') and paste it into vercel.json',
    );
    const catchAll = got.filter((r) => {
      try {
        return new RegExp('^' + r.source + '$').test('/zzz-nope-9') && !r.source.startsWith('/download/');
      } catch {
        return false;
      }
    });
    add(catchAll.length === 0, 'no catch-all rewrite remains', catchAll.map((r) => r.source).join(' '));
    const nested = got.filter((r) => (r.source.replace(/\(\?[:!=]/g, '').match(/\(/g) ?? []).length > 1);
    add(nested.length === 0, 'each rewrite source has at most one capture group', nested.map((r) => r.source).join(' '));
    for (const k of ['cleanUrls', 'trailingSlash', 'routes']) if (k in cfg) add(false, `vercel.json has no ${k}`, `${k} changes how every path resolves and cannot be previewed; see scratch/site/notes-E.md`);
    const pub = readdirSync(join(root, 'public'));
    const unknown = pub.filter((f) => statSync(join(root, 'public', f)).isFile() && !ROOT_FILES.includes('/' + f));
    if (unknown.length) out.push({ ok: true, warn: true, rule: 'ROOT_FILES', detail: `public/ has ${unknown.join(', ')} that scripts/siteroutes.mjs ROOT_FILES does not list` });
  } catch (e) {
    add(false, 'vercel.json is readable and valid JSON', String(e));
  }
  return out;
}

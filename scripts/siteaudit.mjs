/**
 * `npm run siteaudit` — the static content pages and the route rewrites that keep the app alive.
 * Zero dependencies, not part of `npm test` (same rule as `contrast`/`docaudit`).
 *
 * PART 1, THE ROUTES. `vercel.json` has no catch-all, so an app URL the rewrites do not name is a
 * 404 in production, and there is no preview deployment to catch one. So the check derives the
 * route space from the ROUTER'S OWN SOURCE (not from a list typed here):
 *   1. every game id in `GAME_IDS` (src/games/types.ts) is on the app;
 *   2. every first segment `parseScreen` (src/ui/App.tsx) recognises is in LEGACY_SEGMENTS;
 *   3. every path `screenSuffix` can emit, under every game id, and the unprefixed paths the
 *      auth emails and share links use, matches an app rewrite and is not a content page;
 *   4. every content page path (and /guides, /patch-notes, /404) is NOT caught by a rewrite;
 *   5. a list of junk paths matches no rewrite;
 *   6. `vercel.json` rewrites equal `computeRewrites()` exactly, and no catch-all is left.
 * PART 2, THE PAGES: the output of `buildSite` (or of `dist/` with `--dist`), page by page.
 * PART 3, THE LINKS INTO THE PAGES from the app (footer, #seo-home).
 */

import vm from 'node:vm';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROOT_FILES, APP_SITEMAP, matchesAppRewrite } from './siteroutes.mjs';
import { checkRoutes, readRouterSegments } from './siteroutecheck.mjs';
import { CSS, FIRST_DISCLAIMER_HTML, GA_DENY_REGIONS, LIMITS, SITE_URL, TOKENS, FONTS, tokenName, buildSite, gaSnippet, plainText, readGameIds, readPagesDir, wordCount } from './sitegen.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const USE_DIST = process.argv.includes('--dist');
let failures = 0;
let warnings = 0;
const fail = (rule, msg) => {
  console.log(`FAIL  ${rule}\n      ${msg}`);
  failures++;
};
const warn = (rule, msg) => {
  console.log(`WARN  ${rule}: ${msg}`);
  warnings++;
};
const pass = (rule, detail = '') => console.log(`PASS  ${rule}${detail ? ` — ${detail}` : ''}`);
const read = (p) => readFileSync(join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');

const gameIds = readGameIds(ROOT);

// =============================================================== PART 1: routes ==
console.log('--- routes');
const pagesDir = join(ROOT, 'site/pages');
const sources = readPagesDir(pagesDir);
// the checks themselves live in scripts/siteroutecheck.mjs, which the Vite plugin also runs in every web build
for (const c of checkRoutes({ root: ROOT, contentPaths: sources.map((p) => '/' + p.file.replace(/\.html$/, '')) })) {
  if (c.warn) warn(c.rule, c.detail);
  else if (c.ok) pass(c.rule, c.detail);
  else fail(c.rule, c.detail);
}

// the reader of parseScreen must not be bypassable: each of these forms is either READ or FAILS the read
{
  const NL = String.fromCharCode(10);
  const wrap = (body) => ['function parseScreen(rest) {', body, "  return at('home');", '}', ''].join(NL);
  const base = ['a1', 'a2', 'a3', 'a4', 'a5'].map((x) => `  if (rest.startsWith('/${x}')) return 1;`).join(NL);
  const forms = [
    ['a double-quoted startsWith', '  if (rest.startsWith("/shop")) return 1;', 'shop', 'read'],
    ['a template string', '  if (rest.startsWith(`/shop`)) return 1;', 'shop', 'read'],
    ['a strict-equality test', "  if (rest === '/shop') return 1;", 'shop', 'read'],
    ['a regex', String.raw`  if (/^\/shop(?:\/|$)/.test(rest)) return 1;`, 'shop', 'read'],
    ['a regex alternation', String.raw`  if (/^\/(shop|store)/.test(rest)) return 1;`, 'store', 'read'],
    ['a split-based test', "  if (rest.split('/')[1] === 'shop') return 1;", '', 'fail'],
    ['an includes test', "  if (rest.includes('shop')) return 1;", '', 'fail'],
    ['a RegExp built at run time', "  if (new RegExp('^/shop').test(rest)) return 1;", '', 'fail'],
  ];
  const bad = [];
  for (const [name, line, seg, want] of forms) {
    const r = readRouterSegments(wrap(base + NL + line));
    const ok = want === 'read' ? r.problems.length === 0 && r.segments.has(seg) : r.problems.length > 0;
    if (!ok) bad.push(name);
  }
  const gone = readRouterSegments('const x = 1;');
  if (gone.problems.length === 0) bad.push('a router that cannot be found');
  bad.length ? fail('the router reader reads or refuses every form of path test', 'not handled: ' + bad.join(', ')) : pass('the router reader reads or refuses every form of path test', `${forms.length} forms + a missing router`);
}

// 7. every 12 original sitemap URLs kept
// (checked against the generated sitemap in part 2)

// =============================================================== PART 2: pages ===
console.log('--- pages');

/** WCAG contrast, as scripts/contrast.mjs does it for the app */
const lum = (hex) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const ratio = (a, b) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};
{
  const pairs = [
    ['ink', 'bg'], ['ink', 'panel'], ['inkDim', 'bg'], ['inkDim', 'panel'], ['mut', 'bg'], ['mut', 'panel'],
    ['accent', 'bg'], ['accent', 'panel'], ['accentInk', 'accent'], ['warn', 'bg'], ['accentSoftInk', 'accentSoft'], ['mut', 'bar'], ['inkDim', 'bar'],
  ];
  const bad = [];
  for (const theme of ['light', 'dark']) for (const [fg, bg] of pairs) {
    const r = ratio(TOKENS[theme][fg], TOKENS[theme][bg]);
    if (r < 4.5) bad.push(`${theme} ${fg} on ${bg} = ${r.toFixed(2)}`);
  }
  bad.length ? fail('text colours reach WCAG AA (4.5:1) in both themes', bad.join('; ')) : pass('text colours reach WCAG AA (4.5:1) in both themes', `${pairs.length * 2} pairs`);
  // the site looks like the app: every token here is the app's own value (src/ui/shell.css)
  const shell = readFileSync(join(ROOT, 'src/ui/shell.css'), 'utf8');
  const blocks = { light: /:root \{([\s\S]*?)\n\}/.exec(shell)?.[1] ?? '', dark: /:root\[data-theme='dark'\] \{([\s\S]*?)\n\}/.exec(shell)?.[1] ?? '' };
  const drift = ['light', 'dark'].flatMap((t) =>
    Object.entries(TOKENS[t]).flatMap(([k, v]) => {
      const app = new RegExp(`\\s${tokenName(k)}:\\s*([^;]+);`).exec(blocks[t])?.[1];
      return app === v ? [] : [`${t} ${tokenName(k)}: site ${v}, app ${app}`];
    }),
  );
  drift.length ? fail('site tokens are the app’s (src/ui/shell.css)', drift.join('; ')) : pass('site tokens are the app’s (src/ui/shell.css)');
  const noFont = FONTS.filter((f) => !existsSync(join(ROOT, 'node_modules', f.from)) || !CSS.includes(`url(/${f.path})`));
  noFont.length ? fail('the app’s fonts load on the site', noFont.map((f) => f.path).join(', ')) : pass('the app’s fonts load on the site');
  // the page's border and focus ring must be at least visible (3:1 for the focus ring)
  const ring = ['light', 'dark'].map((t) => ratio(TOKENS[t].accent, TOKENS[t].bg));
  ring.every((r) => r >= 3) ? pass('focus ring reaches 3:1 against the page', ring.map((r) => r.toFixed(2)).join(' / ')) : fail('focus ring contrast', ring.join(' / '));
  /focus-visible/.test(CSS) ? pass('CSS has a :focus-visible rule') : fail('CSS has a :focus-visible rule', 'missing');
  /prefers-reduced-motion/.test(CSS) ? pass('CSS respects prefers-reduced-motion') : fail('CSS respects prefers-reduced-motion', 'missing');
  /max-width:var\(--measure\)/.test(CSS) && /--measure:70ch/.test(CSS) ? pass('prose measure is 70ch') : fail('prose measure', 'expected --measure:70ch on article');
  /overflow-x:auto/.test(CSS) ? pass('tables scroll horizontally') : fail('tables scroll horizontally', 'no overflow-x rule');
}

const fixtureRows = [
  { id: 'a1', kind: 'patch', title: 'Fixture patch', body: '- one **bold** change\n- two `code` change\n\n## Heading\n\ntext [link](https://example.com)', tagline: null, publishedAt: '2026-11-20T12:00:00Z' },
];
const built = buildSite({ pages: sources, announcements: fixtureRows, channel: 'stable', gameIds });
if (built.errors.length) for (const e of built.errors) fail('site/pages validation', e);
else pass('site/pages validate against the contract', `${built.pages.length} source pages`);
for (const w of built.warnings) warn('site/pages', w);

/** the files under audit: in-process output, or dist/ */
const outputs = new Map();
if (USE_DIST) {
  const dist = join(ROOT, 'dist');
  const walk = (d, rel = '') => {
    for (const n of readdirSync(d)) {
      const p = join(d, n);
      const r = rel ? rel + '/' + n : n;
      if (statSync(p).isDirectory()) {
        if (r === 'assets' || r === 'models' || r === 'venues' || r === 'sounds' || r === 'contributors') continue;
        walk(p, r);
      } else if (r.endsWith('.html') || r === 'sitemap.xml') outputs.set(r, readFileSync(p, 'utf8'));
    }
  };
  if (!existsSync(dist)) fail('--dist', 'no dist/: run npm run build first');
  else walk(dist);
  outputs.delete('index.html');
} else for (const [k, v] of built.files) outputs.set(k, v);

const urlOf = (file) => (file === '404.html' ? '/404' : file.endsWith('/index.html') ? '/' + file.slice(0, -11) : null);
const pageFiles = [...outputs.keys()].filter((f) => f.endsWith('.html'));
const generatedUrls = new Set(pageFiles.map(urlOf).filter(Boolean));
const sitemap = outputs.get('sitemap.xml') ?? '';
const sitemapLocs = new Set([...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]));

const FIRST_TEXT = plainText(FIRST_DISCLAIMER_HTML);
let wordsReport = [];
for (const file of pageFiles) {
  const html = outputs.get(file);
  const url = urlOf(file);
  const rule = (s) => `${url}: ${s}`;
  const h1s = (html.match(/<h1[\s>]/g) ?? []).length;
  h1s === 1 ? null : fail(rule('exactly one h1'), `found ${h1s}`);
  const title = /<title>([^<]*)<\/title>/.exec(html)?.[1] ?? '';
  if (!title) fail(rule('has a title'), 'missing');
  else if (title.length > LIMITS.titleMax + 10) fail(rule('title length'), `${title.length} characters`);
  const desc = /<meta name="description" content="([^"]*)"/.exec(html)?.[1] ?? '';
  if (url !== '/404' && (desc.length < LIMITS.descMin || desc.length > LIMITS.descMax)) fail(rule('meta description 120-155'), `${desc.length} characters`);
  const canon = /<link rel="canonical" href="([^"]*)"/.exec(html)?.[1];
  if (url === '/404') {
    canon ? fail(rule('404 has no canonical'), canon) : null;
    /noindex/.test(html) ? null : fail(rule('404 is noindex'), 'missing');
  } else if (canon !== SITE_URL + url) fail(rule('canonical'), `${canon} should be ${SITE_URL + url}`);
  for (const m of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
    try {
      const j = JSON.parse(m[1]);
      if (!j['@context'] || !j['@type']) fail(rule('JSON-LD has @context and @type'), m[1].slice(0, 60));
    } catch (e) {
      fail(rule('JSON-LD parses'), String(e));
    }
  }
  if (/<script[^>]*\ssrc=/.test(html)) fail(rule('no external script'), 'a <script src> is present');
  // the Google Analytics snippet is allowed exactly when the build set an id, and then only byte for byte
  const gaId = /<script>\(function\(\)\{var I="(G-[A-Z0-9]{6,12})"/.exec(html)?.[1];
  const htmlNoGa = gaId ? html.replace(gaSnippet(gaId), '') : html;
  if (/adsbygoogle|googlesyndication|gtag|analytics|googletagmanager/i.test(htmlNoGa)) fail(rule('no ads or analytics code'), 'found');
  if (!plainText(html.slice(html.indexOf('<footer'))).includes(FIRST_TEXT)) fail(rule('footer carries the FIRST disclaimer'), 'wording missing or changed');
  for (const need of ['/decode/privacy', '/decode/terms', '/patch-notes']) if (!html.includes(`href="${need}"`)) fail(rule(`footer links ${need}`), 'missing');
  if (!/<a class="brand" href="\/">/.test(html)) fail(rule('wordmark links home'), 'missing');
  if (!/<a class="open" href="\/">Open DSIM<\/a>/.test(html)) fail(rule('"Open DSIM" link'), 'missing');
  if (!/localStorage\.getItem\('decodesim\.theme'\)/.test(html)) fail(rule('theme script uses decodesim.theme'), 'missing');
  // internal links
  const ids = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
  for (const m of html.matchAll(/<a [^>]*href="([^"]*)"/g)) {
    const href = m[1].replace(/&amp;/g, '&');
    if (href.startsWith('#')) {
      if (!ids.has(href.slice(1))) fail(rule('anchor resolves'), href);
    } else if (/^(https:|mailto:)/.test(href)) continue;
    else if (href.startsWith('/')) {
      const p = href.split('#')[0].split('?')[0].replace(/\/+$/, '') || '/';
      const ok = p === '/' || generatedUrls.has(p) || ROOT_FILES.includes(p) || matchesAppRewrite(p, gameIds);
      if (!ok) fail(rule('internal link resolves'), href);
    } else fail(rule('link is root-relative or https'), href);
  }
  if (!/<html lang="en">/.test(html)) fail(rule('html lang'), 'missing');
  if (!/<meta name="viewport"/.test(html)) fail(rule('viewport meta'), 'missing');
  const article = /<article[\s\S]*<\/article>/.exec(html)?.[0] ?? '';
  const words = wordCount(article);
  wordsReport.push([url, words]);
  if (url.startsWith('/guides/') && words < LIMITS.guideWordsWarn) warn(rule('word count'), `${words} (under ${LIMITS.guideWordsWarn})`);
  // sitemap
  if (url !== '/404' && !/noindex/.test(html) && !sitemapLocs.has(SITE_URL + url)) fail(rule('listed in the sitemap'), 'missing');
}
pageFiles.length ? pass('every generated page checked', `${pageFiles.length} pages (h1, title, description, canonical, JSON-LD, links, footer, FIRST sentence)`) : fail('pages generated', 'none');
console.log('      words: ' + wordsReport.map(([u, w]) => `${u} ${w}`).join(' | '));

// the sitemap keeps the original URLs and is well formed
{
  const lost = APP_SITEMAP.map((u) => SITE_URL + u.path).filter((u) => !sitemapLocs.has(u));
  lost.length ? fail('the sitemap keeps the 12 original URLs', lost.join(', ')) : pass('the sitemap keeps the 12 original URLs');
  const orphan = [...sitemapLocs].filter((u) => {
    const p = u.slice(SITE_URL.length) || '/';
    return !(APP_SITEMAP.some((a) => a.path === p) || generatedUrls.has(p));
  });
  orphan.length ? fail('every sitemap URL is a real page', orphan.join(', ')) : pass('every sitemap URL is a real page', `${sitemapLocs.size} URLs`);
  /<\?xml/.test(sitemap) && /<urlset/.test(sitemap) ? pass('sitemap is well formed XML (shape)') : fail('sitemap shape', 'no urlset');
}

// the alpha channel: noindex everywhere, canonical still production
{
  const alpha = buildSite({ pages: sources, announcements: fixtureRows, channel: 'alpha', gameIds });
  const html = [...alpha.files].filter(([k]) => k.endsWith('.html'));
  const missing = html.filter(([, v]) => !/<meta name="robots" content="noindex, nofollow">/.test(v)).map(([k]) => k);
  missing.length ? fail('an alpha build marks every page noindex', missing.join(', ')) : pass('an alpha build marks every page noindex', `${html.length} pages`);
  const offProd = html.filter(([k, v]) => k !== '404.html' && !new RegExp(`<link rel="canonical" href="${SITE_URL}`).test(v)).map(([k]) => k);
  offProd.length ? fail('alpha canonicals stay on production', offProd.join(', ')) : pass('alpha canonicals stay on production');
  const stableNoindex = [...built.files].filter(([k, v]) => k.endsWith('.html') && k !== '404.html' && /name="robots"/.test(v)).map(([k]) => k);
  stableNoindex.length ? fail('a stable build is indexable', stableNoindex.join(', ')) : pass('a stable build is indexable (only 404 is noindex)');
}

// Google Analytics on the static pages: absent unless a STABLE build sets a well-formed VITE_GA_ID
{
  const ID = 'G-TEST123456';
  const GA = /googletagmanager/;
  const html = (r) => [...r.files].filter(([k]) => k.endsWith('.html'));
  const unset = html(built).filter(([, v]) => GA.test(v)).map(([k]) => k);
  unset.length ? fail('with VITE_GA_ID unset no generated page mentions googletagmanager', unset.join(', ')) : pass('with VITE_GA_ID unset no generated page mentions googletagmanager');
  const on = buildSite({ pages: sources, announcements: fixtureRows, channel: 'stable', gameIds, ga: ID });
  const noSnippet = html(on).filter(([k, v]) => k !== '404.html' && !(GA.test(v) && v.includes(ID))).map(([k]) => k);
  noSnippet.length ? fail('with VITE_GA_ID set every content page carries the snippet', noSnippet.join(', ')) : pass('with VITE_GA_ID set every content page carries the snippet', `${html(on).length - 1} pages`);
  GA.test(on.files.get('404.html') ?? '') ? fail('404.html never carries the snippet', 'found one') : pass('404.html never carries the snippet');
  const sn = on.files.get('about/index.html') ?? '';
  /globalPrivacyControl/.test(sn) && /decodesim\.analytics/.test(sn) && /region:\[/.test(sn) && /allow_google_signals:false/.test(sn) && /send_page_view:false/.test(sn) && /ad_storage:'denied'/.test(sn)
    ? pass('the snippet applies the gate, the consent defaults and the config') : fail('the snippet applies the gate, the consent defaults and the config', 'a piece is missing');
  // run the snippet against stubs: it must load on the production host and nothing in the closed cases
  const run = ({ host = 'www.playdsim.com', protocol = 'https:', dsim, gpc, store = {}, referrer = '', cookie = '' }) => {
    const code = gaSnippet(ID).replace(/<\/?script>/g, '');
    const appended = [];
    const cookies = [];
    const win = { dsim, dataLayer: undefined };
    const ctx = {
      window: win,
      location: { hostname: host, protocol, origin: protocol + '//' + host, pathname: '/faq' },
      navigator: { globalPrivacyControl: gpc },
      localStorage: { getItem: (k) => (k in store ? store[k] : null) },
      document: { referrer, head: { appendChild: (e) => appended.push(e) }, createElement: () => ({}), get cookie() { return cookie; }, set cookie(v) { cookies.push(v); } },
      URL, encodeURIComponent, Date,
    };
    vm.runInNewContext(code, ctx);
    return { loaded: appended.length, defined: win.dataLayer !== undefined, cookies, win };
  };
  const open = run({});
  const closed = {
    'the desktop shell (window.dsim)': run({ dsim: { isDesktop: true } }),
    'file:': run({ host: '', protocol: 'file:' }),
    'the alpha host': run({ host: 'alpha.playdsim.com' }),
    'Global Privacy Control': run({ gpc: true }),
    'the measurement switch off': run({ store: { 'decodesim.analytics': '0' } }),
  };
  const leaks = Object.entries(closed).filter(([, r]) => r.loaded || r.defined).map(([k]) => k);
  open.loaded === 1 && open.defined && !leaks.length ? pass('the snippet loads on the production host and nothing is loaded or defined when the gate is closed') : fail('the snippet gate', `open loaded=${open.loaded}; still open for: ${leaks.join(', ')}`);
  const ref = run({ referrer: 'https://example.org/a?q=secret' }).win.dataLayer.map((a) => a[0] === 'set' ? a : null).find(Boolean);
  const ref2 = run({ referrer: 'https://www.playdsim.com/decode/profile/x' }).win.dataLayer.map((a) => a[0] === 'set' ? a : null).find(Boolean);
  ref && ref[1].page_referrer === 'https://example.org/' && ref2 && ref2[1].page_referrer === 'https://www.playdsim.com/' ? pass('the snippet sets page_referrer to an origin (external) or this site root (same site)') : fail('the snippet referrer', JSON.stringify([ref, ref2]));
  const ck = run({ store: { 'decodesim.analytics': '0' }, cookie: '_ga=GA1.1.1; _ga_ABC123=GS1; other=1' }).cookies;
  ck.length > 0 && ck.every((c) => /^_ga(_ABC123)?=;expires=Thu, 01 Jan 1970/.test(c)) && !ck.some((c) => /^other=/.test(c)) ? pass('switching off removes the _ga cookies and nothing else') : fail('the snippet cookie clearing', ck.join(' | '));
  const al = buildSite({ pages: sources, announcements: fixtureRows, channel: 'alpha', gameIds, ga: ID });
  const alHit = html(al).filter(([, v]) => GA.test(v)).map(([k]) => k);
  alHit.length ? fail('an alpha build never carries the snippet', alHit.join(', ')) : pass('an alpha build never carries the snippet');
  const bad = buildSite({ pages: sources, announcements: fixtureRows, channel: 'stable', gameIds, ga: 'UA-1' });
  html(bad).some(([, v]) => GA.test(v)) ? fail('a malformed id adds nothing', 'found one') : pass('a malformed id adds nothing');
  const same = [...built.files].every(([k, v]) => bad.files.get(k) === v);
  same ? pass('an unusable id leaves every generated file byte-identical') : fail('an unusable id leaves every generated file byte-identical', 'differs');
  const ts = read('src/ga.ts');
  const list = /GA_DENY_REGIONS[^=]*=\s*\[([^\]]*)\]/.exec(ts)?.[1].match(/'([A-Z]{2})'/g)?.map((x) => x.slice(1, 3)) ?? [];
  list.length && list.join() === GA_DENY_REGIONS.join() ? pass('the static snippet and src/ga.ts deny analytics storage in the same regions', `${list.length}`) : fail('the static snippet and src/ga.ts deny analytics storage in the same regions', list.join());
  if (USE_DIST && outputs.has('404.html') && GA.test(outputs.get('404.html'))) fail('dist 404.html carries no Google Analytics', 'found one');
}

// a failed patch-note fetch must not publish an empty indexable page
{
  const down = buildSite({ pages: sources, announcements: null, channel: 'stable', gameIds });
  const pn = down.files.get('patch-notes/index.html') ?? '';
  const sm = down.files.get('sitemap.xml') ?? '';
  /noindex/.test(pn) && !sm.includes('/patch-notes') ? pass('an unreachable announcements server gives a noindex /patch-notes outside the sitemap') : fail('patch-notes fallback', 'the page is indexable or in the sitemap with no rows');
}

// the generator refuses bad input
{
  const good = sources[0];
  const mk = (text) => buildSite({ pages: [{ file: 'guides/x-test.html', text }], announcements: [], gameIds }).errors;
  const fm = '<!--\ntitle: T\ndescription: ' + 'd'.repeat(130) + '\nnav: N\norder: 5\nschema: article\nupdated: 2026-11-27\n-->\n';
  const cases = [
    ['a missing front-matter key', fm.replace('nav: N\n', '') + '<h1>T</h1><p>x</p>'],
    ['a second h1', fm + '<h1>T</h1><h1>U</h1>'],
    ['a div', fm + '<h1>T</h1><div>x</div>'],
    ['a script', fm + '<h1>T</h1><script>1</script>'],
    ['an inline style', fm + '<h1>T</h1><p style="x:y">x</p>'],
    ['an h2 with no id', fm + '<h1>T</h1><h2>x</h2>'],
    ['a broken internal link', fm + '<h1>T</h1><p><a href="/nowhere-at-all">x</a></p>'],
    ['an http link', fm + '<h1>T</h1><p><a href="http://example.com">x</a></p>'],
    ['a long description', fm.replace('d'.repeat(130), 'd'.repeat(200)) + '<h1>T</h1>'],
    ['an unclosed element', fm + '<h1>T</h1><p>x'],
    ['an li outside a list', fm + '<h1>T</h1><li>x</li>'],
    ['a nested p', fm + '<h1>T</h1><p>a<p>b</p></p>'],
    ['an h2 inside a p', fm + '<h1>T</h1><p><h2 id="x">x</h2></p>'],
    ['a dd outside a dl', fm + '<h1>T</h1><dd>x</dd>'],
    ['a td outside a table', fm + '<h1>T</h1><td>x</td>'],
  ];
  const slipped = cases.filter(([, t]) => mk(t).length === 0).map(([n]) => n);
  slipped.length ? fail('the generator rejects bad input', `accepted: ${slipped.join(', ')}`) : pass('the generator rejects bad input', `${cases.length} cases`);
  const ok = mk(fm + '<h1>T</h1><p class="lede">x</p><p><a href="/guides/x-test">self</a> <a href="/decode/modes">app</a> <a href="https://example.com">out</a></p>');
  ok.length === 0 ? pass('the generator accepts a valid page') : fail('the generator accepts a valid page', ok.join('; '));
  void good;
}

// a bad announcement row must never fail the build (the reviewer's reproduction: a null element, a non-string body)
{
  const rows = [
    null,
    { id: 'ok1', kind: 'patch', title: 'Good row', body: '- fine', tagline: null, publishedAt: '2026-11-20T12:00:00Z' },
    { id: 'b2', kind: 'patch', title: 'Bad body', body: 42, tagline: null, publishedAt: '2026-11-19T12:00:00Z' },
    { id: 7, kind: 'patch', title: 'Bad id', body: 'x', publishedAt: '2026-11-18T12:00:00Z' },
    'a string',
  ];
  let r;
  try {
    r = buildSite({ pages: sources, announcements: rows, channel: 'stable', gameIds });
  } catch (e) {
    r = null;
    fail('malformed announcement rows do not throw out of buildSite', String(e));
  }
  if (r) {
    const pn = r.files.get('patch-notes/index.html') ?? '';
    r.errors.length === 0 && pn.includes('Good row') && !pn.includes('Bad body') && r.warnings.some((w) => /unexpected shape/.test(w))
      ? pass('malformed announcement rows are dropped with a warning; the good row stays')
      : fail('malformed announcement rows are dropped', JSON.stringify(r.errors.concat(r.warnings)));
  }
  // and if rendering itself throws, the page falls back to the failed-fetch page
  const evil = { id: 'x', kind: 'patch', title: 't', publishedAt: '2026-11-20T12:00:00Z', tagline: null, get body() { throw new Error('boom'); } };
  try {
    const r2 = buildSite({ pages: sources, announcements: [evil], channel: 'stable', gameIds });
    const pn = r2.files.get('patch-notes/index.html') ?? '';
    /noindex/.test(pn) && r2.warnings.some((w) => /boom/.test(w)) && !(r2.files.get('sitemap.xml') ?? '').includes('/patch-notes')
      ? pass('an error while building /patch-notes gives the failed-fetch page (noindex, out of the sitemap, a warning)')
      : fail('patch-notes build error fallback', JSON.stringify(r2.warnings));
  } catch (e) {
    fail('an error while building /patch-notes does not throw', String(e));
  }
}

// titles: the site name is added only when the title lacks it; the 404 has no canonical and no og:url
{
  const t = (f) => /<title>([^<]*)<\/title>/.exec(built.files.get(f) ?? '')?.[1] ?? '';
  const doubled = [...built.files].filter(([k]) => k.endsWith('.html') && /DSIM.*DSIM/.test(t(k)));
  doubled.length ? fail('no title repeats the site name', doubled.map(([k]) => t(k)).join(' | ')) : pass('no title repeats the site name', 'e.g. ' + t('about/index.html') + ' / ' + t('guides/index.html'));
  const nf = built.files.get('404.html') ?? '';
  !/rel="canonical"/.test(nf) && !/og:url/.test(nf) ? pass('the 404 page has no canonical and no og:url') : fail('the 404 page has no canonical and no og:url', 'found one');
}

// the online-play guide quotes penalty numbers: hold them to the source they describe
{
  const src = read('src/standing.ts') + read('src/rankedDecay.ts');
  const num = (re) => {
    const m = re.exec(src);
    if (!m) fail('guide numbers: the constant can be read from the source', `no match for ${re}`);
    return m?.[1];
  };
  const dodge = num(/STANDING_COST\b[^{]*\{\s*dodge:\s*(\d+)/);
  const leave = num(/STANDING_COST\b[^}]*?\bleave:\s*(\d+)/);
  const dodgeLock = num(/COOLDOWN_LADDER\b[^{]*\{[^}]*?\bdodge:\s*\[\s*(\d+)/);
  const leaveLock = num(/COOLDOWN_LADDER\b[^{]*\{[^}]*?\bleave:\s*\[\s*(\d+)/);
  const leaveRating = num(/RATING_LADDER\b[^{]*\{[^}]*?\bleave:\s*\[\s*(\d+)/);
  const floor = num(/DECAY_FLOOR = (\d+)/);
  const guide = read('site/pages/guides/online-play.html');
  const stale = [
    `A first pre-match dodge costs ${dodge} points and restricts nothing.`,
    `Leaving a live 2v2 match costs ${leave} points and locks the ranked queue for ${leaveLock} minutes the first time`,
    `It also costs ${leaveRating} rating, more each time.`,
    `a leaderboard rating above ${floor} also drops slowly`,
  ].filter((s) => !guide.includes(s));
  if (dodgeLock !== '0') stale.push(`a first dodge now locks for ${dodgeLock} minutes`);
  stale.length ? fail('the online-play guide matches src/standing.ts and src/rankedDecay.ts', `expected: ${stale.join(' | ')}`) : pass('the online-play guide matches src/standing.ts and src/rankedDecay.ts');
}

// =============================================================== PART 3: app links =
console.log('--- links into the pages');
{
  const idx = read('index.html');
  const seoHome = idx.slice(idx.indexOf('<div id="seo-home">'), idx.indexOf('<div id="root">'));
  const missing = ['/guides', '/faq', '/about'].filter((p) => !new RegExp(`href="${p}"`).test(seoHome));
  missing.length ? fail('#seo-home links the content pages', missing.join(', ')) : pass('#seo-home links the content pages');
  const shell = read('src/ui/AppShell.tsx');
  const missing2 = ['Guides', 'FAQ', 'About'].filter((l) => !new RegExp(`>\\s*${l}\\s*<`).test(shell));
  missing2.length ? fail('the app footer links the content pages', missing2.join(', ')) : pass('the app footer links the content pages');
  /target="_blank"/.test(shell.slice(shell.indexOf('SitePageLink'))) || /SitePageLink[\s\S]{0,600}target="_blank"/.test(shell)
    ? pass('footer links open in a new tab (Electron routes them to the browser; a live match is not left)')
    : fail('footer page links use target=_blank', 'a same-window navigation would put a static page in the Electron window');
}

console.log(`\n${failures === 0 ? 'siteaudit OK' : `siteaudit FAILED: ${failures} failure(s)`}${warnings ? `, ${warnings} warning(s)` : ''}`);
process.exit(failures === 0 ? 0 : 1);

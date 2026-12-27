/**
 * THE STATIC SITE GENERATOR. Zero dependencies, no clock, no network.
 *
 *   buildSite({ pages, announcements, channel, gameIds }) -> { files, pages, errors, warnings }
 *
 * is a pure function: `pages` are `{ file, text }` records (see `readPagesDir`), `announcements`
 * is the rows the app's Changes screen reads (`GET /api/announcements`, fetched by the Vite plugin
 * at build time, or `null` when that failed), and the result is a map of output path -> content:
 * one `<path>/index.html` per source page wrapped in the layout, the generated `/guides` hub and
 * `/patch-notes`, `404.html` and `sitemap.xml`.
 *
 * The source contract is scratch/site/BRIEF-common.md (front-matter comment + a body fragment from
 * a closed list of elements). The generator FAILS LOUDLY: any violation lands in `errors`, and the
 * Vite plugin throws on a non-empty list, so a bad page cannot ship. Rules and the way the pieces
 * fit are in docs/area/monetization.md ("Static content pages").
 */

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { APP_SITEMAP, ROOT_FILES, matchesAppRewrite } from './siteroutes.mjs';

export const SITE_URL = 'https://www.playdsim.com';
export const DEFAULT_GAME_IDS = ['decode', 'chain', 'biobuzz'];

/** the FIRST sentence, in the wording FIRST's trademark policy prescribes (policy rev. 2025-04-19,
 *  Q&A "What disclaimers do I have to use?"; scratch/monetization/external.md). `FIRST` is set in
 *  capitals and italics per the policy's word-mark rule. */
export const FIRST_DISCLAIMER_HTML =
  '<em>FIRST</em>&reg; and <em>FIRST</em>&reg; Tech Challenge are registered trademarks of <em>FIRST</em>&reg; ' +
  '(<a href="https://www.firstinspires.org" rel="noopener">www.firstinspires.org</a>) which is not overseeing, ' +
  'involved with, or responsible for this activity, product, or service.';
export const UNOFFICIAL_HTML =
  'DSIM is an independent, unofficial project. It is not affiliated with, endorsed by, or sponsored by <em>FIRST</em>, FTC, RTX or any of their partners.';

export const LIMITS = {
  titleMax: 55,
  descMin: 120,
  descMax: 155,
  navMax: 28,
  guideWordsWarn: 500,
};

// ------------------------------------------------------------------ reading --

/** every `*.html` under `dir`, as `{ file: 'guides/driving.html', text }`, sorted */
export function readPagesDir(dir) {
  const out = [];
  const walk = (d) => {
    let entries = [];
    try {
      entries = readdirSync(d);
    } catch {
      return;
    }
    for (const name of entries.sort()) {
      const p = join(d, name);
      if (statSync(p).isDirectory()) walk(p);
      else if (name.endsWith('.html')) {
        out.push({ file: relative(dir, p).split(sep).join('/'), text: readFileSync(p, 'utf8') });
      }
    }
  };
  walk(dir);
  return out;
}

/** `GAME_IDS` read from the client's own source, so a new game cannot be missed here */
export function readGameIds(root) {
  try {
    const src = readFileSync(join(root, 'src/games/types.ts'), 'utf8');
    const m = /export const GAME_IDS[^=]*=\s*\[([^\]]*)\]/.exec(src);
    const ids = m ? [...m[1].matchAll(/'([a-z0-9-]+)'/g)].map((x) => x[1]) : [];
    if (ids.length > 0) return ids;
  } catch {
    /* fall through */
  }
  return DEFAULT_GAME_IDS;
}

// ------------------------------------------------------------------- helpers --

const esc = (s) =>
  String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const jsonLd = (obj) =>
  `<script type="application/ld+json">${JSON.stringify(obj).replace(/</g, '\\u003c')}</script>`;

const decodeEntities = (s) =>
  s
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, '&');

/** visible text of an HTML fragment */
export const plainText = (html) =>
  decodeEntities(html.replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();

export const wordCount = (html) => {
  const t = plainText(html);
  return t ? t.split(' ').length : 0;
};

const pathOfFile = (file) => '/' + file.replace(/\.html$/, '');
const outFileOf = (path) => (path === '/' ? 'index.html' : path.slice(1) + '/index.html');

// --------------------------------------------------------------- front matter --

const FM_KEYS = ['title', 'description', 'nav', 'order', 'schema', 'updated'];

function parseFrontMatter(text, where, errors) {
  const m = /^\s*<!--([\s\S]*?)-->/.exec(text);
  if (!m) {
    errors.push(`${where}: no front-matter comment at the top of the file`);
    return null;
  }
  const meta = {};
  for (const line of m[1].split('\n')) {
    if (!line.trim()) continue;
    const kv = /^\s*([a-z]+)\s*:\s*(.*?)\s*$/.exec(line);
    if (!kv) {
      errors.push(`${where}: front-matter line is not "key: value": ${JSON.stringify(line.trim())}`);
      continue;
    }
    if (!FM_KEYS.includes(kv[1])) errors.push(`${where}: unknown front-matter key "${kv[1]}"`);
    meta[kv[1]] = kv[2];
  }
  return { meta, body: text.slice(m[0].length).replace(/^\s+/, '') };
}

function validateMeta(meta, where, errors) {
  const need = ['title', 'description', 'nav', 'schema', 'updated'];
  for (const k of need) if (!meta[k]) errors.push(`${where}: front matter is missing "${k}"`);
  if (meta.title && meta.title.length > LIMITS.titleMax)
    errors.push(`${where}: title is ${meta.title.length} characters (max ${LIMITS.titleMax})`);
  if (meta.description) {
    const n = meta.description.length;
    if (n < LIMITS.descMin || n > LIMITS.descMax)
      errors.push(`${where}: description is ${n} characters (must be ${LIMITS.descMin} to ${LIMITS.descMax})`);
  }
  if (meta.nav && meta.nav.length > LIMITS.navMax)
    errors.push(`${where}: nav is ${meta.nav.length} characters (max ${LIMITS.navMax})`);
  if (meta.schema && !['article', 'faq', 'about'].includes(meta.schema))
    errors.push(`${where}: schema must be article, faq or about, got "${meta.schema}"`);
  if (meta.updated && !/^\d{4}-\d{2}-\d{2}$/.test(meta.updated))
    errors.push(`${where}: updated must be YYYY-MM-DD, got "${meta.updated}"`);
  if (meta.schema === 'article') {
    if (meta.order === undefined || !/^\d+$/.test(meta.order)) errors.push(`${where}: an article needs a numeric "order"`);
  } else if (meta.order !== undefined && !/^\d+$/.test(meta.order)) {
    errors.push(`${where}: order must be a number`);
  }
}

// ------------------------------------------------------------------ body check --

const ALLOWED = new Set([
  'h1', 'h2', 'h3', 'p', 'ul', 'ol', 'li', 'dl', 'dt', 'dd', 'table', 'thead', 'tbody', 'tr', 'th', 'td',
  'a', 'strong', 'em', 'kbd', 'code', 'aside',
]);
const OPEN_TAG = /<(\/?)([a-zA-Z][a-zA-Z0-9-]*)((?:\s+[^<>]*?)?)\s*(\/?)>/g;
const ATTR = /([a-zA-Z-]+)\s*(?:=\s*(?:"([^"]*)"|'([^']*)'))?/g;

/** parse the body into its headings and links, and report every contract violation */
function checkBody(body, where, errors) {
  const info = { h1: null, h2: [], links: [], ids: new Set(), lede: false };
  if (/<!--/.test(body)) errors.push(`${where}: a comment inside the body`);
  const stack = [];
  let m;
  OPEN_TAG.lastIndex = 0;
  let firstTag = true;
  let sawH1 = 0;
  while ((m = OPEN_TAG.exec(body))) {
    const closing = m[1] === '/';
    const name = m[2].toLowerCase();
    if (!ALLOWED.has(name)) {
      errors.push(`${where}: element <${name}> is not allowed`);
      continue;
    }
    if (closing) {
      const top = stack.pop();
      if (top !== name) errors.push(`${where}: </${name}> closes <${top ?? 'nothing'}>`);
      continue;
    }
    if (m[4] === '/') errors.push(`${where}: self-closing <${name}/>`);
    const attrs = {};
    const attrSrc = m[3] ?? '';
    let a;
    ATTR.lastIndex = 0;
    while ((a = ATTR.exec(attrSrc))) {
      if (!a[1]) continue;
      attrs[a[1].toLowerCase()] = a[2] ?? a[3] ?? '';
    }
    for (const k of Object.keys(attrs)) {
      const ok =
        (name === 'a' && k === 'href') ||
        (name === 'h2' && k === 'id') ||
        (name === 'h3' && k === 'id') ||
        (name === 'p' && k === 'class' && attrs.class === 'lede') ||
        (name === 'aside' && k === 'class' && attrs.class === 'note');
      if (!ok) errors.push(`${where}: <${name}> has a disallowed attribute "${k}${attrs[k] ? '=' + attrs[k] : ''}"`);
    }
    if (name === 'aside' && attrs.class !== 'note') errors.push(`${where}: <aside> needs class="note"`);
    if (name === 'h1') {
      sawH1++;
      if (sawH1 > 1) errors.push(`${where}: a second <h1>`);
      if (!firstTag) errors.push(`${where}: the <h1> must be the first element`);
    }
    firstTag = false;
    if (name === 'p' && attrs.class === 'lede') {
      if (info.lede) errors.push(`${where}: more than one class="lede" paragraph`);
      info.lede = true;
    }
    if ((name === 'h2' || name === 'h3') && attrs.id !== undefined) {
      if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(attrs.id)) errors.push(`${where}: heading id "${attrs.id}" is not kebab-case`);
      if (info.ids.has(attrs.id)) errors.push(`${where}: duplicate id "${attrs.id}"`);
      info.ids.add(attrs.id);
    }
    if (name === 'h2' && !attrs.id) errors.push(`${where}: an <h2> without an id`);
    if (name === 'a') {
      if (!attrs.href) errors.push(`${where}: <a> without href`);
      else info.links.push(attrs.href);
    }
    {
      // nesting: the element must sit where HTML puts it, or the browser repairs it silently
      const parent = stack[stack.length - 1];
      const bad = (why) => errors.push(`${where}: <${name}> ${why}`);
      if (name === 'li' && parent !== 'ul' && parent !== 'ol') bad('is outside a <ul> or <ol>');
      if ((name === 'dt' || name === 'dd') && parent !== 'dl') bad('is outside a <dl>');
      if ((name === 'thead' || name === 'tbody') && parent !== 'table') bad('is outside a <table>');
      if (name === 'tr' && !['table', 'thead', 'tbody'].includes(parent)) bad('is outside a table');
      if ((name === 'th' || name === 'td') && parent !== 'tr') bad('is outside a <tr>');
      const block = ['p', 'h1', 'h2', 'h3', 'ul', 'ol', 'dl', 'table', 'aside'].includes(name);
      if (block && stack.includes('p')) bad('is inside a <p>');
      if ((name === 'h1' || name === 'h2' || name === 'h3') && stack.length && parent !== 'aside') bad('must be at the top level of the page');
      if (name === 'a' && stack.includes('a')) bad('is inside another <a>');
      if (name === 'aside' && stack.includes('aside')) bad('is inside another <aside>');
      if (['ul', 'ol', 'dl', 'table'].includes(name) && parent && !['li', 'dd', 'td', 'th', 'aside'].includes(parent)) bad(`is inside <${parent}>`);
    }
    stack.push(name);
    // record heading text by reading ahead to the closing tag
    if (name === 'h1' || name === 'h2') {
      const close = body.indexOf(`</${name}>`, OPEN_TAG.lastIndex);
      if (close >= 0) {
        const text = plainText(body.slice(OPEN_TAG.lastIndex, close));
        if (name === 'h1') info.h1 = text;
        else info.h2.push({ id: attrs.id, text, start: m.index, end: close + name.length + 3 });
      }
    }
  }
  if (stack.length) errors.push(`${where}: unclosed <${stack[stack.length - 1]}>`);
  if (sawH1 === 0) errors.push(`${where}: no <h1>`);
  if (/<(script|style|img|div|span|iframe|svg)\b/i.test(body)) errors.push(`${where}: a script/style/img/div/span/iframe/svg element`);
  if (/\sstyle\s*=/i.test(body)) errors.push(`${where}: an inline style`);
  return info;
}

function wrapTables(html) {
  return html
    .replace(/<table>/g, '<div class="table-wrap" role="region" aria-label="Table" tabindex="0"><table>')
    .replace(/<\/table>/g, '</table></div>');
}

/** external links get rel=noopener; nothing else is touched */
function decorateLinks(html) {
  return html.replace(/<a href=(["'])(https?:\/\/[^"']*)\1/g, '<a href=$1$2$1 rel="noopener"');
}

// ------------------------------------------------------------------- the layout --

/** the tokens come from src/ui/shell.css (:root and :root[data-theme='dark']); `npm run siteaudit`
 *  checks the ink/ground pairs below at WCAG AA, as `npm run contrast` does for the app */
export const TOKENS = {
  light: {
    bg: '#f9faf7', bar: '#f3f4f1', panel: '#ffffff', ink: '#191c1b', inkDim: '#404945', mut: '#5c645f', line: '#c0c9c4', lineSoft: '#d9dad8',
    accent: '#366758', accentInk: '#ffffff', accentEdge: '#24463b', accentSoft: '#b5ead7', accentSoftInk: '#1c4f41', warn: '#8f5400',
  },
  dark: {
    bg: '#20262c', bar: '#252b32', panel: '#272e35', ink: '#e8eae7', inkDim: '#b6bcb8', mut: '#949e98', line: '#404a52', lineSoft: '#04070a',
    accent: '#5fb597', accentInk: '#0f1214', accentEdge: '#3f7f69', accentSoft: '#22463c', accentSoftInk: '#8fdcc2', warn: '#e0a437',
  },
};
/** `accentSoftInk` -> `--ds-accent-soft-ink`: the app's own token name (siteaudit compares the values with shell.css) */
export const tokenName = (k) => '--ds-' + k.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase());
const tokenCss = (t) => Object.entries(t).map(([k, v]) => `${tokenName(k)}:${v};`).join('');

/** THE APP'S TWO FACES, latin only, from the packages src/main.tsx imports. The Vite plugin emits them at
 *  these fixed paths; without them the pages named the families and drew the visitor's system font. */
export const FONTS = [
  { path: 'fonts/plus-jakarta-sans.woff2', family: 'Plus Jakarta Sans Variable', weight: '200 800', from: '@fontsource-variable/plus-jakarta-sans/files/plus-jakarta-sans-latin-wght-normal.woff2' },
  { path: 'fonts/space-grotesk.woff2', family: 'Space Grotesk Variable', weight: '300 700', from: '@fontsource-variable/space-grotesk/files/space-grotesk-latin-wght-normal.woff2' },
];
const fontCss = FONTS.map((f) => `@font-face{font-family:'${f.family}';font-style:normal;font-display:swap;font-weight:${f.weight};src:url(/${f.path}) format('woff2-variations')}`).join('\n');

/* The app's components, restated: the bar and its sections (`.ds-bar`, `.ds-bar-nav-btn`), the page column
   (`.ds-main`: 1080px, 22px gutters, 28px on top), `.ds-h1`/`.ds-h2`, `.ds-btn.primary`, `.ds-panel` and
   `.ds-table`. Only the prose is a size up (16px, a reading page). Change one there, change it here. */
export const CSS = `
${fontCss}
:root{${tokenCss(TOKENS.light)}color-scheme:light;
--ds-font-ui:'Plus Jakarta Sans Variable',system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;
--ds-font-mono:'Space Grotesk Variable',ui-monospace,'SF Mono',Menlo,Consolas,monospace;
--ds-block:4px 4px 0 var(--ds-line-soft);--round-sm:4px;--round:8px;
--s-1:4px;--s-2:8px;--s-3:12px;--s-4:16px;--s-5:24px;--s-6:32px;--s-7:48px;--measure:70ch}
:root[data-theme='dark']{${tokenCss(TOKENS.dark)}color-scheme:dark}
@media (prefers-color-scheme:dark){:root:not([data-theme]){${tokenCss(TOKENS.dark)}color-scheme:dark}}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--ds-bg);color:var(--ds-ink);font:400 16px/1.65 var(--ds-font-ui)}
a{color:var(--ds-accent);text-underline-offset:2px}
a:hover{text-decoration-thickness:2px}
:where(a,button,summary,[tabindex]:not([tabindex='-1'])):focus-visible{outline:2px solid var(--ds-accent);outline-offset:2px;border-radius:var(--round-sm)}
.skip{position:absolute;left:var(--s-4);top:-100px;background:var(--ds-accent);color:var(--ds-accent-ink);padding:var(--s-2) var(--s-4);border-radius:var(--round);z-index:10}
.skip:focus{top:var(--s-2)}
.wrap{max-width:1080px;margin:0 auto;padding:0 22px}
.bar{border-bottom:1px solid var(--ds-line);background:var(--ds-bar)}
.bar .wrap{display:flex;flex-wrap:wrap;align-items:center;gap:var(--s-2) 20px;min-height:63px;max-width:none;padding-top:14px;padding-bottom:14px}
.brand{display:inline-flex;align-items:center;gap:10px;font-weight:800;font-size:15px;letter-spacing:.05em;color:var(--ds-ink);text-decoration:none}
.brand svg{display:block}
.nav{display:flex;flex-wrap:wrap;align-items:center;gap:var(--s-1);margin:0;padding:0;list-style:none}
.bar nav{margin-left:auto}
.nav a{display:block;color:var(--ds-mut);text-decoration:none;font-weight:700;font-size:14px;line-height:1.2;padding:7px var(--s-3);border:1px solid transparent;border-radius:var(--round)}
.nav a:hover{color:var(--ds-ink)}
.nav a[aria-current='page']{color:var(--ds-accent-soft-ink);background:var(--ds-accent-soft);border-color:var(--ds-accent)}
.nav li:last-child{margin-left:var(--s-2)}
.nav a.open{background:var(--ds-accent);color:var(--ds-accent-ink);font-weight:600;padding:var(--s-2) var(--s-4);box-shadow:0 3px 0 var(--ds-accent-edge)}
.nav a.open:active{transform:translateY(2px);box-shadow:0 1px 0 var(--ds-accent-edge)}
main{padding:28px 0 var(--s-7)}
.crumbs{font-size:13px;color:var(--ds-mut);margin:0 0 var(--s-3)}
.crumbs a{color:var(--ds-mut)}
.crumbs span[aria-hidden]{margin:0 var(--s-2)}
article{max-width:var(--measure)}
article h1{font-size:clamp(26px,4vw,38px);line-height:1.2;letter-spacing:-.015em;margin:0 0 var(--s-2);font-weight:800;text-wrap:balance}
article h2{font-size:clamp(19px,2.4vw,24px);line-height:1.2;margin:var(--s-6) 0 var(--s-3);font-weight:800;letter-spacing:-.015em;scroll-margin-top:var(--s-4)}
article h3{font-size:16px;line-height:1.2;margin:var(--s-5) 0 var(--s-2);font-weight:700;scroll-margin-top:var(--s-4)}
article p,article ul,article ol,article dl{margin:0 0 var(--s-4)}
article ul,article ol{padding-left:var(--s-5)}
article li{margin:var(--s-1) 0}
article li>p{margin:0}
article .lede{line-height:1.45;color:var(--ds-mut);margin-bottom:var(--s-5)}
dt{font-weight:700;margin-top:var(--s-3)}
dd{margin:0 0 var(--s-3);padding-left:var(--s-4)}
code,kbd{font-family:var(--ds-font-mono);font-size:.88em;background:var(--ds-panel);border:1px solid var(--ds-line);border-radius:var(--round-sm);padding:0 var(--s-1)}
kbd{border-bottom-width:2px;white-space:nowrap}
.table-wrap{overflow-x:auto;margin:0 0 var(--s-5);border:1px solid var(--ds-line);border-radius:var(--round);background:var(--ds-panel);box-shadow:var(--ds-block)}
table{border-collapse:collapse;width:100%;min-width:32rem;font-size:14px;line-height:1.45}
th,td{text-align:left;vertical-align:top;padding:10px var(--s-4);border-bottom:1px solid var(--ds-line-soft)}
thead th{font-family:var(--ds-font-mono);font-size:11px;font-weight:600;letter-spacing:.1em;text-transform:uppercase;color:var(--ds-mut);border-bottom-color:var(--ds-line)}
tbody tr:last-child td{border-bottom:0}
.note{border:1px solid var(--ds-line);background:var(--ds-panel);border-radius:var(--round);padding:var(--s-3) var(--s-4);margin:0 0 var(--s-4);font-size:14px}
.note p:last-child{margin-bottom:0}
.toc{border:1px solid var(--ds-line);background:var(--ds-panel);border-radius:var(--round);box-shadow:var(--ds-block);padding:var(--s-3) var(--s-4) var(--s-4);margin:0 0 var(--s-5);font-size:14px}
.toc strong{display:block;font-family:var(--ds-font-mono);font-size:12px;font-weight:400;letter-spacing:.12em;text-transform:uppercase;color:var(--ds-mut);margin-bottom:var(--s-2)}
.toc ol{margin:0;padding-left:var(--s-5)}
.pager{display:flex;flex-wrap:wrap;gap:var(--s-4);margin:var(--s-6) 0 0}
.pager a{flex:1 1 14rem;display:block;font-size:14px;font-weight:600;border:1px solid var(--ds-line);background:var(--ds-panel);border-radius:var(--round);box-shadow:var(--ds-block);padding:var(--s-3) var(--s-4);text-decoration:none;color:var(--ds-ink)}
.pager a:hover{border-color:var(--ds-accent)}
.pager small{display:block;font-size:12px;font-weight:400;color:var(--ds-mut)}
.pager .next{text-align:right}
.cards{list-style:none;padding:0;margin:0 0 var(--s-5);display:grid;gap:var(--s-4);grid-template-columns:repeat(auto-fill,minmax(min(100%,17rem),1fr))}
article .cards{padding:0}
article .cards li{margin:0}
.cards a{display:block;height:100%;border:1px solid var(--ds-line);background:var(--ds-panel);border-radius:var(--round);box-shadow:var(--ds-block);padding:var(--s-3) var(--s-4) var(--s-4);text-decoration:none;color:var(--ds-ink)}
.cards a:hover{border-color:var(--ds-accent)}
.cards b{display:block;font-size:15px;font-weight:700}
.cards span{display:block;font-size:13px;line-height:1.45;color:var(--ds-mut);margin-top:var(--s-1)}
.hubwide{max-width:none}
.ann{border-top:1px solid var(--ds-line);padding:var(--s-5) 0 0;margin:var(--s-5) 0 0}
.ann:first-of-type{border-top:0;padding-top:0;margin-top:0}
.ann header{display:flex;flex-wrap:wrap;align-items:center;gap:var(--s-2) var(--s-3);margin-bottom:var(--s-2)}
.badge{font-family:var(--ds-font-mono);font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;line-height:1.45;border:1px solid var(--ds-accent);border-radius:9999px;padding:2px var(--s-2);background:var(--ds-accent-soft);color:var(--ds-accent-soft-ink)}
.badge.season{background:transparent;border-color:var(--ds-warn);color:var(--ds-warn)}
.ann time{font-size:13px;color:var(--ds-mut)}
.ann h2{margin-top:0}
.ann h3,.ann h4,.ann h5{margin:var(--s-4) 0 var(--s-2);font-size:16px}
.ann .tag{color:var(--ds-mut)}
footer{border-top:1px solid var(--ds-line);background:var(--ds-bar);padding:var(--s-5) 0 var(--s-6);font-size:12px;line-height:1.45;color:var(--ds-mut)}
footer p{margin:0 0 var(--s-3);max-width:80ch}
footer a{color:var(--ds-mut)}
.flinks{display:flex;flex-wrap:wrap;gap:var(--s-2) var(--s-4);list-style:none;margin:0 0 var(--s-4);padding:0}
.flinks a{color:var(--ds-ink-dim);font-weight:600;text-decoration:none}
.flinks a:hover{color:var(--ds-ink);text-decoration:underline}
.big{font-size:clamp(48px,12vw,96px);font-weight:800;line-height:1;margin:0 0 var(--s-3);color:var(--ds-accent)}
@media (max-width:640px){.bar nav{margin-left:0;width:100%}.nav li:last-child{margin-left:auto}.pager .next{text-align:left}}
@media (prefers-reduced-motion:reduce){*{transition:none!important;animation:none!important;scroll-behavior:auto!important}}
@media print{.bar,footer,.pager,.toc{display:none}body{background:#fff;color:#000}}
`
  .replace(/\n+/g, '\n')
  .trim();

const THEME_SCRIPT = `(function(){var p='system';try{p=localStorage.getItem('decodesim.theme')||'system'}catch(e){}if(p!=='light'&&p!=='dark'){p=window.matchMedia&&matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'}document.documentElement.dataset.theme=p})();`;

const LOGO = `<svg width="24" height="24" viewBox="0 0 32 32" fill="none" aria-hidden="true"><defs><linearGradient id="lg" x1="0" y1="0" x2="32" y2="32" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#8fdcc2"/><stop offset="1" stop-color="#366758"/></linearGradient></defs><rect width="32" height="32" rx="7" fill="url(#lg)"/><g stroke="#14332a" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><rect x="7" y="10.5" width="18" height="14.5" rx="3.4" fill="none"/><line x1="16" y1="14.6" x2="16" y2="5.5"/></g><circle cx="16" cy="17.7" r="3.1" fill="#14332a"/></svg>`;

// ------------------------------------------------------------- Google Analytics --

const GA_ID_RE = /^G-[A-Z0-9]{6,12}$/;
/** the regions where analytics storage is denied: kept equal to `GA_DENY_REGIONS` in src/ga.ts (siteaudit checks) */
export const GA_DENY_REGIONS = ['AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU', 'IE', 'IT', 'LV', 'LT', 'LU', 'MT', 'NL', 'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE', 'IS', 'LI', 'NO', 'GB', 'CH', 'GF', 'GP', 'MQ', 'YT', 'RE', 'MF', 'AX'];

/**
 * THE INLINE GOOGLE ANALYTICS SNIPPET for the static pages, or '' without a valid id. The same gate
 * as `gaAllowed` in src/ga.ts, applied at run time: production host, no Global Privacy Control, and
 * the app's own measurement switch (`decodesim.analytics` = '0' means off), and not the desktop shell
 * (`window.dsim`, `file:`). Storage reads are wrapped. When off it also removes Google's cookies.
 * The Vite plugin passes an id only when the build's `VITE_ANALYTICS` flag is on, the flag the switch reads.
 * One `page_view` with the page's own path; no query string is ever sent.
 */
export function gaSnippet(id) {
  if (!GA_ID_RE.test(id || '')) return '';
  const host = new URL(SITE_URL).hostname;
  const hosts = [host, host.replace(/^www\./, '')];
  const js =
    '(function(){var I=' + JSON.stringify(id) + ',H=' + JSON.stringify(hosts) + ';' +
    'try{if(H.indexOf(location.hostname.toLowerCase())<0||location.protocol===\'file:\'||(window.dsim&&window.dsim.isDesktop))return;' +
    "var off=navigator.globalPrivacyControl===true;try{if(localStorage.getItem('decodesim.analytics')==='0')off=true}catch(e){}" +
    // switched off: remove Google's cookies from an earlier visit, load nothing
    "if(off){var h=location.hostname.toLowerCase(),L=h.split('.'),D=[''],i;for(i=0;i<L.length-1;i++)D.push(';domain='+(i?'.':'')+L.slice(i).join('.'));D.push(';domain=.'+h);" +
    "document.cookie.split(';').forEach(function(c){var n=c.split('=')[0].trim();if(/^_ga(_[A-Z0-9]+)?$/.test(n))D.forEach(function(d){document.cookie=n+'=;expires=Thu, 01 Jan 1970 00:00:00 GMT;path=/'+d})});return}" +
    'var w=window,p=location.pathname,r=\'\';w.dataLayer=w.dataLayer||[];' +
    "try{var u=new URL(document.referrer);r=u.hostname===location.hostname?location.origin+'/':u.origin+'/'}catch(e){}" +
    'function g(){w.dataLayer.push(arguments)}' +
    "g('consent','default',{ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied',analytics_storage:'denied',region:" + JSON.stringify(GA_DENY_REGIONS) + '});' +
    "g('consent','default',{ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied',analytics_storage:'granted'});" +
    "g('js',new Date());" +
    "g('config',I,{send_page_view:false,allow_google_signals:false,allow_ad_personalization_signals:false});" +
    "g('set',{page_location:location.origin+p,page_title:'DSIM '+p,page_referrer:r});" +
    "g('event','page_view',{page_location:location.origin+p,page_title:'DSIM '+p});" +
    "var s=document.createElement('script');s.async=true;s.src='https://www.googletagmanager.com/gtag/js?id='+encodeURIComponent(I);document.head.appendChild(s)" +
    '}catch(e){}})();';
  return `<script>${js}</script>
`;
}

const NAV = [
  ['/guides', 'Guides'],
  ['/faq', 'FAQ'],
  ['/about', 'About'],
];

function layout({ path, title, description, bodyHtml, jsonld = [], noindex, ogType = 'website', crumbs, status404 = false, channelNoindex, gaId = '' }) {
  // the site name is appended only when the title does not already say it
  const fullTitle = /DSIM/.test(title) ? title : `${title} · DSIM`;
  const canonical = SITE_URL + path;
  const robots = noindex || channelNoindex ? '<meta name="robots" content="noindex, nofollow">' : '';
  const navHtml = NAV.map(([href, label]) => {
    const here = path === href || path.startsWith(href + '/');
    return `<li><a href="${href}"${here ? ' aria-current="page"' : ''}>${label}</a></li>`;
  }).join('');
  const crumbHtml = crumbs
    ? `<nav class="crumbs" aria-label="Breadcrumb">${crumbs
        .map((c, i) => (c.href ? `<a href="${c.href}">${esc(c.name)}</a>` : `<span>${esc(c.name)}</span>`) + (i < crumbs.length - 1 ? '<span aria-hidden="true">/</span>' : ''))
        .join('')}</nav>`
    : '';
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(fullTitle)}</title>
<meta name="description" content="${esc(description)}">
${path === '/404' ? '' : `<link rel="canonical" href="${canonical}">`}
${robots}
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<meta name="theme-color" content="#f9faf7" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#20262c" media="(prefers-color-scheme: dark)">
<meta property="og:type" content="${ogType}">
<meta property="og:site_name" content="DSIM">
<meta property="og:title" content="${esc(fullTitle)}">
<meta property="og:description" content="${esc(description)}">
${path === '/404' ? '' : `<meta property="og:url" content="${canonical}">`}
<meta property="og:image" content="${SITE_URL}/og.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(fullTitle)}">
<meta name="twitter:description" content="${esc(description)}">
<meta name="twitter:image" content="${SITE_URL}/og.png">
<script>${THEME_SCRIPT}</script>
<style>${CSS}</style>
${jsonld.map(jsonLd).join('\n')}
${path === '/404' ? '' : gaSnippet(gaId)}</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<header class="bar"><div class="wrap">
<a class="brand" href="/">${LOGO}DSIM</a>
<nav aria-label="Site"><ul class="nav">${navHtml}<li><a class="open" href="/">Open DSIM</a></li></ul></nav>
</div></header>
<main id="main"><div class="wrap">
${crumbHtml}
${bodyHtml}
</div></main>
<footer><div class="wrap">
<ul class="flinks">
<li><a href="/guides">Guides</a></li>
<li><a href="/faq">FAQ</a></li>
<li><a href="/about">About</a></li>
<li><a href="/patch-notes">Patch notes</a></li>
<li><a href="/decode/privacy">Privacy</a></li>
<li><a href="/decode/terms">Terms</a></li>
</ul>
<p>${FIRST_DISCLAIMER_HTML}</p>
<p>${UNOFFICIAL_HTML}</p>
</div></footer>
</body>
</html>
`;
}

// ------------------------------------------------------------- patch-note markdown --

/** the subset of `src/ui/markdown.tsx` that announcements use, rendered to HTML (all text escaped) */
function safeHref(href) {
  const h = href.trim();
  return /^(https?:\/\/|mailto:|\/(?![/\\]))/i.test(h) ? h : '#';
}
function mdInline(text) {
  const rules = [
    [/`([^`]+)`/, (m) => `<code>${esc(m[1])}</code>`],
    [/\*\*([^*]+)\*\*/, (m) => `<strong>${mdInline(m[1])}</strong>`],
    [/__([^_]+)__/, (m) => `<strong>${mdInline(m[1])}</strong>`],
    [/(?<![*\w])\*([^*\n]+)\*(?![*\w])/, (m) => `<em>${mdInline(m[1])}</em>`],
    [/(?<![_\w])_([^_\n]+)_(?![_\w])/, (m) => `<em>${mdInline(m[1])}</em>`],
    [/\[([^\]]+)\]\(([^)\s]+)\)/, (m) => {
      const h = safeHref(m[2]);
      return `<a href="${esc(h)}"${/^https?:/i.test(h) ? ' rel="noopener"' : ''}>${esc(m[1])}</a>`;
    }],
  ];
  let out = '';
  let rest = text;
  while (rest.length) {
    let best = null;
    for (const [re, fn] of rules) {
      const m = re.exec(rest);
      if (m && (!best || m.index < best.m.index)) best = { m, fn };
    }
    if (!best) {
      out += esc(rest);
      break;
    }
    out += esc(rest.slice(0, best.m.index)) + best.fn(best.m);
    rest = rest.slice(best.m.index + best.m[0].length);
  }
  return out;
}
const LIST_RE = /^(\s*)(?:([-*•+])|(\d+)[.)])\s+(.*)$/;
const HEADING_RE = /^(#{1,6})\s+(.*)$/;
const HR_RE = /^\s*([-*_])\1{2,}\s*$/;
function mdBlocks(text, baseLevel) {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const out = [];
  let i = 0;
  const renderItems = (items) => {
    let html = '';
    let j = 0;
    while (j < items.length) {
      const ordered = items[j].ordered;
      const group = [];
      while (j < items.length && items[j].ordered === ordered) group.push(items[j++]);
      const tag = ordered ? 'ol' : 'ul';
      html += `<${tag}>${group.map((it) => `<li>${mdInline(it.text)}${it.children.length ? renderItems(it.children) : ''}</li>`).join('')}</${tag}>`;
    }
    return html;
  };
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }
    if (HR_RE.test(line)) { out.push('<hr>'); i++; continue; }
    const h = HEADING_RE.exec(line);
    if (h) {
      const lvl = Math.min(baseLevel + h[1].length - 1, 6);
      out.push(`<h${lvl}>${mdInline(h[2].trim())}</h${lvl}>`);
      i++;
      continue;
    }
    if (LIST_RE.test(line)) {
      const block = [];
      while (i < lines.length && lines[i].trim() && (LIST_RE.test(lines[i]) || /^\s+\S/.test(lines[i]))) block.push(lines[i++]);
      const roots = [];
      const stack = [];
      for (const raw of block) {
        const m = LIST_RE.exec(raw);
        if (!m) { if (stack.length) stack[stack.length - 1].item.text += ' ' + raw.trim(); continue; }
        const item = { ordered: m[3] !== undefined, text: m[4].trim(), children: [] };
        while (stack.length && stack[stack.length - 1].indent >= m[1].length) stack.pop();
        (stack.length ? stack[stack.length - 1].item.children : roots).push(item);
        stack.push({ indent: m[1].length, item });
      }
      out.push(renderItems(roots));
      continue;
    }
    const para = [];
    while (i < lines.length && lines[i].trim() && !HEADING_RE.test(lines[i]) && !HR_RE.test(lines[i]) && !LIST_RE.test(lines[i])) para.push(lines[i++].trim());
    out.push(`<p>${mdInline(para.join(' '))}</p>`);
  }
  return out.join('\n');
}

const KIND_LABEL = { patch: 'Patch notes', season: 'New season', act: 'New act' };
const fmtDate = (iso) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-US', { dateStyle: 'medium', timeZone: 'UTC' });
};

// ------------------------------------------------------------------ the builder --

const HUB_BANDS = [
  [30, 'How DSIM works'],
  [60, 'Driving'],
  [90, 'The games'],
  [Infinity, 'Playing with others'],
];

/**
 * @param {{ pages: {file:string,text:string}[], announcements?: any[]|null, channel?: string,
 *           gameIds?: string[], extraKnownPaths?: string[] }} input
 */
export function buildSite({ pages: sources, announcements = null, channel = 'stable', gameIds = DEFAULT_GAME_IDS, ga = '' }) {
  const errors = [];
  const warnings = [];
  const files = new Map();
  const channelNoindex = channel !== 'stable';
  // Google Analytics: a STABLE build with a well-formed id only (docs/area/monetization.md)
  const gaId = channel === 'stable' && GA_ID_RE.test(String(ga ?? '').trim()) ? String(ga).trim() : '';
  const pages = [];

  // ---- 1. parse + validate each source ----
  for (const src of sources) {
    const where = `site/pages/${src.file}`;
    const path = pathOfFile(src.file);
    if (/[A-Z_ ]/.test(src.file)) errors.push(`${where}: file names are lower-case kebab-case`);
    if (!/^\/(?:guides\/[a-z0-9-]+|faq|about)$/.test(path))
      errors.push(`${where}: not one of the content page paths (/guides/<slug>, /faq, /about); /guides and /patch-notes are generated`);
    const fm = parseFrontMatter(src.text, where, errors);
    if (!fm) continue;
    validateMeta(fm.meta, where, errors);
    const info = checkBody(fm.body, where, errors);
    if (fm.meta.schema === 'faq' && path !== '/faq') errors.push(`${where}: schema faq is for /faq only`);
    if (fm.meta.schema === 'about' && path !== '/about') errors.push(`${where}: schema about is for /about only`);
    if (path === '/faq' && fm.meta.schema !== 'faq') errors.push(`${where}: /faq needs schema: faq`);
    if (path === '/about' && fm.meta.schema !== 'about') errors.push(`${where}: /about needs schema: about`);
    if (path.startsWith('/guides/') && fm.meta.schema !== 'article') errors.push(`${where}: a guide needs schema: article`);
    const words = wordCount(fm.body);
    if (path.startsWith('/guides/') && words < LIMITS.guideWordsWarn)
      warnings.push(`${where}: ${words} words (a guide should be over ${LIMITS.guideWordsWarn})`);
    if (info.h1 && fm.meta.title && info.h1 !== fm.meta.title) warnings.push(`${where}: h1 "${info.h1}" differs from title "${fm.meta.title}"`);
    pages.push({ path, file: src.file, where, meta: fm.meta, body: fm.body, info, words, order: fm.meta.order !== undefined ? Number(fm.meta.order) : null });
  }
  const seenPaths = new Set();
  for (const p of pages) {
    if (seenPaths.has(p.path)) errors.push(`${p.where}: duplicate path ${p.path}`);
    seenPaths.add(p.path);
  }
  const guides = pages.filter((p) => p.path.startsWith('/guides/')).sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.path.localeCompare(b.path));
  const orders = guides.map((g) => g.order);
  if (new Set(orders).size !== orders.length) errors.push('two guides share the same order value');

  const generatedPaths = new Set([...pages.map((p) => p.path), '/guides', '/patch-notes']);
  const patchOk = Array.isArray(announcements);
  let patchMeta = { indexable: false, lastmod: '' };

  // ---- 2. links ----
  const knownTarget = (href, selfIds) => {
    if (href.startsWith('#')) return selfIds.has(href.slice(1));
    if (/^mailto:/i.test(href)) return true;
    if (/^https:\/\//i.test(href)) return true;
    if (/^http:\/\//i.test(href)) return false;
    if (!href.startsWith('/')) return false;
    const [pathAndQuery, hash] = href.split('#');
    const pathname = pathAndQuery.split('?')[0].replace(/\/+$/, '') || '/';
    if (pathname === '/') return true;
    if (generatedPaths.has(pathname)) {
      if (hash) {
        const target = pages.find((p) => p.path === pathname);
        if (target && !target.info.ids.has(hash)) return false;
      }
      return true;
    }
    if (ROOT_FILES.includes(pathname)) return true;
    return matchesAppRewrite(pathname, gameIds);
  };
  for (const p of pages) {
    for (const href of p.info.links) {
      if (!knownTarget(href, p.info.ids)) errors.push(`${p.where}: link "${href}" resolves to nothing (not a generated page, an app route or an https URL)`);
    }
  }

  // ---- 3. page output ----
  const crumbsFor = (p) => {
    if (p.path.startsWith('/guides/')) return [{ name: 'Home', href: '/' }, { name: 'Guides', href: '/guides' }, { name: p.meta.nav }];
    return [{ name: 'Home', href: '/' }, { name: p.meta.nav }];
  };
  const org = { '@type': 'Organization', name: 'DSIM', url: SITE_URL + '/' };
  const breadcrumbLd = (items) => ({
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((it, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: it.name,
      ...(it.path ? { item: SITE_URL + (it.path === '/' ? '/' : it.path) } : {}),
    })),
  });

  for (const p of pages) {
    const { meta } = p;
    let body = p.body;
    // table of contents from the h2s, on pages with enough of them to need one
    let toc = '';
    if (p.info.h2.length >= 4) {
      toc = `<nav class="toc" aria-label="On this page"><strong>On this page</strong><ol>${p.info.h2
        .map((h) => `<li><a href="#${h.id}">${esc(h.text)}</a></li>`)
        .join('')}</ol></nav>`;
      // after the lede if there is one, else after the h1
      const afterLede = /<p class="lede">[\s\S]*?<\/p>/.exec(body);
      const afterH1 = /<\/h1>/.exec(body);
      const at = afterLede ? afterLede.index + afterLede[0].length : afterH1 ? afterH1.index + 5 : 0;
      body = body.slice(0, at) + '\n' + toc + body.slice(at);
    }
    body = decorateLinks(wrapTables(body));
    let pager = '';
    if (p.path.startsWith('/guides/')) {
      const i = guides.indexOf(p);
      const prev = guides[i - 1];
      const next = guides[i + 1];
      pager = `<nav class="pager" aria-label="Guides">${prev ? `<a class="prev" href="${prev.path}" rel="prev"><small>Previous guide</small>${esc(prev.meta.nav)}</a>` : ''}${next ? `<a class="next" href="${next.path}" rel="next"><small>Next guide</small>${esc(next.meta.nav)}</a>` : ''}</nav>`;
    }
    const crumbs = crumbsFor(p);
    const ld = [];
    const url = SITE_URL + p.path;
    if (meta.schema === 'article') {
      ld.push({
        '@context': 'https://schema.org',
        '@type': 'Article',
        headline: meta.title,
        description: meta.description,
        dateModified: meta.updated,
        datePublished: meta.updated,
        inLanguage: 'en',
        mainEntityOfPage: url,
        author: org,
        publisher: org,
      });
      ld.push(breadcrumbLd([{ name: 'Home', path: '/' }, { name: 'Guides', path: '/guides' }, { name: meta.nav }]));
    } else if (meta.schema === 'faq') {
      const hs = p.info.h2;
      const qa = hs.map((h, i) => {
        const end = i + 1 < hs.length ? hs[i + 1].start : p.body.length;
        return { q: h.text, a: plainText(p.body.slice(h.end, end)) };
      });
      ld.push({
        '@context': 'https://schema.org',
        '@type': 'FAQPage',
        mainEntity: qa.map((x) => ({ '@type': 'Question', name: x.q, acceptedAnswer: { '@type': 'Answer', text: x.a } })),
      });
      ld.push(breadcrumbLd([{ name: 'Home', path: '/' }, { name: meta.nav }]));
    } else if (meta.schema === 'about') {
      ld.push({ '@context': 'https://schema.org', '@type': 'AboutPage', name: meta.title, description: meta.description, url, dateModified: meta.updated, about: org });
      ld.push(breadcrumbLd([{ name: 'Home', path: '/' }, { name: meta.nav }]));
    }
    files.set(
      outFileOf(p.path),
      layout({
        path: p.path,
        title: meta.title,
        description: meta.description,
        bodyHtml: `<article>\n${body}\n${pager}\n</article>`,
        jsonld: ld,
        ogType: meta.schema === 'article' ? 'article' : 'website',
        crumbs,
        channelNoindex,
        gaId,
      }),
    );
  }

  // ---- 4. the /guides hub ----
  {
    const bands = HUB_BANDS.map(([max, label], i) => ({ label, items: guides.filter((g) => (g.order ?? 0) < max && (i === 0 || (g.order ?? 0) >= HUB_BANDS[i - 1][0])) }));
    const hubBody =
      `<article class="hubwide">\n<h1>Guides</h1>\n<p class="lede">How DSIM models a robot, how to drive it, how to practise, and what each game looks like in the simulator.</p>\n` +
      bands
        .filter((b) => b.items.length)
        .map(
          (b) =>
            `<h2>${esc(b.label)}</h2>\n<ul class="cards">${b.items.map((g) => `<li><a href="${g.path}"><b>${esc(g.meta.nav)}</b><span>${esc(g.meta.description)}</span></a></li>`).join('')}</ul>`,
        )
        .join('\n') +
      `${guides.length === 0 ? '<p>No guides are published yet.</p>' : ''}\n</article>`;
    const description =
      'Guides to the DSIM driving simulator for FIRST Tech Challenge: how the robot physics work, driving technique, controls, a practice routine and each game.';
    if (description.length < LIMITS.descMin || description.length > LIMITS.descMax) errors.push(`hub description is ${description.length} characters`);
    files.set(
      'guides/index.html',
      layout({
        path: '/guides',
        title: 'Guides',
        description,
        bodyHtml: hubBody,
        jsonld: [
          { '@context': 'https://schema.org', '@type': 'CollectionPage', name: 'DSIM guides', url: SITE_URL + '/guides', description, isPartOf: { '@type': 'WebSite', name: 'DSIM', url: SITE_URL + '/' } },
          breadcrumbLd([{ name: 'Home', path: '/' }, { name: 'Guides' }]),
        ],
        crumbs: [{ name: 'Home', href: '/' }, { name: 'Guides' }],
        channelNoindex,
        gaId,
      }),
    );
  }

  // ---- 5. /patch-notes, from the rows the app's Changes screen reads ----
  {
    const description =
      'Every DSIM release note: patches, new seasons and new acts, newest first, with the date each went out. The same notes the in-app Changes page shows.';
    if (description.length < LIMITS.descMin || description.length > LIMITS.descMax) errors.push(`patch-notes description is ${description.length} characters`);
    // a row must have the shape the server sends; anything else is dropped, and ANY error while the page is
    // built falls back to the same page as a failed fetch, so announcements data can never fail a build
    const sane = (a) =>
      !!a && typeof a === 'object' && ['id', 'kind', 'title', 'body', 'publishedAt'].every((k) => typeof a[k] === 'string') && (a.tagline == null || typeof a.tagline === 'string');
    const render = (ok, all) => {
      const rows = ok ? all.filter(sane) : [];
      const items = rows
        .map(
          (a) =>
            `<section class="ann" id="n-${esc(String(a.id).replace(/[^a-zA-Z0-9-]/g, ''))}"><header><span class="badge ${esc(a.kind)}">${esc(KIND_LABEL[a.kind] ?? 'Patch notes')}</span><time datetime="${esc(a.publishedAt)}">${esc(fmtDate(a.publishedAt))}</time></header><h2>${esc(a.title)}</h2>${a.tagline ? `<p class="tag">${esc(a.tagline)}</p>` : ''}${a.body.trim() ? mdBlocks(a.body, 3) : ''}</section>`,
        )
        .join('\n');
      const empty = !ok
        ? '<p>The archive could not be loaded when this page was built. The same notes are on the <a href="/decode/changelogs">Changes page</a> inside DSIM.</p>'
        : rows.length === 0
          ? '<p>No release notes have been published yet.</p>'
          : '';
      const body = `<article>
<h1>Patch notes</h1>
<p class="lede">What changed in each DSIM release, newest first.</p>
${items}${empty}
</article>`;
      const newest = rows.length ? rows[0].publishedAt : '';
      const html = layout({
        path: '/patch-notes',
        title: 'Patch notes',
        description,
        bodyHtml: decorateLinks(body),
        jsonld: ok && rows.length ? [{ '@context': 'https://schema.org', '@type': 'CollectionPage', name: 'DSIM patch notes', url: SITE_URL + '/patch-notes', description, ...(newest ? { dateModified: newest.slice(0, 10) } : {}) }, breadcrumbLd([{ name: 'Home', path: '/' }, { name: 'Patch notes' }])] : [],
        crumbs: [{ name: 'Home', href: '/' }, { name: 'Patch notes' }],
        noindex: !ok || rows.length === 0,
        channelNoindex,
        gaId,
      });
      return { html, meta: { indexable: ok && rows.length > 0, lastmod: newest ? newest.slice(0, 10) : '' }, dropped: ok ? all.length - rows.length : 0 };
    };
    let result;
    try {
      result = render(patchOk, announcements);
      if (result.dropped) warnings.push(`/patch-notes: ${result.dropped} announcement row(s) had an unexpected shape and were left out`);
    } catch (e) {
      warnings.push(`/patch-notes: building the page from the announcements failed (${e && e.message}); the page was built empty`);
      result = render(false, []);
    }
    files.set('patch-notes/index.html', result.html);
    if (!patchOk) warnings.push('/patch-notes: the announcements could not be fetched; the page was built empty, noindex and left out of the sitemap');
    patchMeta = result.meta;
  }

  // ---- 6. 404 ----
  files.set(
    '404.html',
    layout({
      path: '/404',
      title: 'Page not found',
      description: 'That address is not a page on DSIM. Open the simulator, or browse the guides.',
      bodyHtml: `<article>\n<p class="big" aria-hidden="true">404</p>\n<h1>Page not found</h1>\n<p class="lede">There is nothing at this address.</p>\n<p><a href="/">Open DSIM</a>, read the <a href="/guides">guides</a>, or check the <a href="/faq">FAQ</a>.</p>\n</article>`,
      noindex: true,
      channelNoindex,
      gaId,
    }),
  );

  // ---- 7. the sitemap ----
  {
    const meta = patchMeta;
    const latest = pages.map((p) => p.meta.updated).filter(Boolean).sort().pop() ?? '';
    const urls = [
      ...APP_SITEMAP.map((u) => ({ loc: u.path, changefreq: u.changefreq, priority: u.priority })),
      { loc: '/guides', lastmod: latest, changefreq: 'monthly', priority: '0.7' },
      ...guides.map((g) => ({ loc: g.path, lastmod: g.meta.updated, changefreq: 'monthly', priority: '0.7' })),
      ...pages.filter((p) => !p.path.startsWith('/guides/')).map((p) => ({ loc: p.path, lastmod: p.meta.updated, changefreq: 'monthly', priority: '0.6' })),
      ...(meta.indexable ? [{ loc: '/patch-notes', lastmod: meta.lastmod, changefreq: 'weekly', priority: '0.4' }] : []),
    ];
    files.set(
      'sitemap.xml',
      `<?xml version="1.0" encoding="UTF-8"?>\n<!-- GENERATED by scripts/sitegen.mjs (the app's own pages from scripts/siteroutes.mjs APP_SITEMAP, the content pages from site/pages). Live-session surfaces (play, lobby, ranked, replay, account) are deliberately absent and Disallowed in robots.txt. -->\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
        urls
          .map(
            (u) =>
              `  <url>\n    <loc>${SITE_URL}${u.loc}</loc>\n${u.lastmod ? `    <lastmod>${u.lastmod}</lastmod>\n` : ''}    <changefreq>${u.changefreq}</changefreq>\n    <priority>${u.priority}</priority>\n  </url>`,
          )
          .join('\n') +
        `\n</urlset>\n`,
    );
  }

  return { files, pages, guides, errors, warnings, patchOk };
}

/** the URL path a generated output file answers (`guides/index.html` -> `/guides`), or null */
export function urlOfOutput(file) {
  if (file === '404.html') return null;
  if (file === 'sitemap.xml') return '/sitemap.xml';
  if (file.endsWith('/index.html')) return '/' + file.slice(0, -'/index.html'.length);
  return null;
}

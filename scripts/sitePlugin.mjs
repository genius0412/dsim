/**
 * The Vite plugin that turns `site/pages/**` into real pages (docs/area/monetization.md, "Static
 * content pages"). All the logic is in `scripts/sitegen.mjs` (pure) and `scripts/siteroutecheck.mjs`;
 * this file only does the I/O: fetch the patch-note rows, emit the files into `dist/`, check the
 * routes, and serve the same files in `vite dev` and `vite preview`.
 *
 * - BUILD: every generated file is emitted as an asset (`about/index.html`, `404.html`,
 *   `sitemap.xml`, ...). A page validation error THROWS: a bad page must not ship. So does a route
 *   disagreement (the router in src/ui/App.tsx versus `vercel.json`): with no catch-all rewrite, a
 *   route the rewrites do not name is a 404 in production and no preview deployment would show it.
 *   Those two are the ONLY reasons this plugin fails a build; announcements data never does.
 * - DEV: a request is looked at first and only ours (/guides, /faq, /about, /patch-notes,
 *   /sitemap.xml) does any work. The site is built once and reused until a file under `site/pages`
 *   changes. Announcements are fetched only when /patch-notes is requested, once per session, and
 *   no other request waits on them.
 * - PREVIEW: serves `dist/` the way vercel.json does (file, page directory, app rewrite, 404).
 * - ELECTRON (`ELECTRON=1`): nothing is emitted or checked. The desktop shell loads the live site
 *   when it is online and the bundled `dist` is only the offline fallback under `file://`, where
 *   root-relative page links cannot resolve.
 * - ALPHA (`VITE_APP_CHANNEL` other than stable): every page and `index.html` carry
 *   `noindex, nofollow`; canonicals stay on production (see `layout` in sitegen.mjs).
 */

import { existsSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { matchesAppRewrite } from './siteroutes.mjs';
import { checkRoutes } from './siteroutecheck.mjs';
import { FONTS, buildSite, readGameIds, readPagesDir } from './sitegen.mjs';

/** the production game server, as `src/seo.ts`'s SITE_URL is the production site. Used only for a
 *  STABLE build that sets no server URL of its own (the desktop build bakes the same host). */
const PROD_SERVER = 'wss://dohun-sim-decode.fly.dev';

/** `PRIMARY_HOSTS` from src/net/primaryHost.ts (a leaf TS module, read as text): game-server host -> router host */
function primaryHosts(root) {
  try {
    const src = readFileSync(join(root, 'src/net/primaryHost.ts'), 'utf8');
    const block = /PRIMARY_HOSTS[^=]*=\s*\{([^}]*)\}/.exec(src)?.[1] ?? '';
    return Object.fromEntries([...block.matchAll(/'([a-z0-9.-]+)'\s*:\s*'([a-z0-9.-]+)'/g)].map((m) => [m[1], m[2]]));
  } catch {
    return {};
  }
}

/**
 * The host the APP ITSELF reads announcements from: `gameServerHttpUrl()` in src/net/env.ts is the
 * selected server (the first of `VITE_GAME_SERVERS`, else `VITE_GAME_SERVER_URL`) through its PRIMARY
 * router (`primaryWsBase`: `VITE_GAME_PRIMARY_URL`, `off`, or the `PRIMARY_HOSTS` table), which is
 * how a menu poll avoids waking a satellite. This repeats that rule.
 */
export function serverHttpBase(env, channel, root) {
  let ws = '';
  try {
    const list = JSON.parse(env.VITE_GAME_SERVERS || '[]');
    if (Array.isArray(list)) ws = (list.find((s) => s && typeof s.url === 'string' && s.url) ?? {}).url ?? '';
  } catch {
    /* fall through to the single-url form */
  }
  ws = ws || (env.VITE_GAME_SERVER_URL || '').trim() || (channel === 'stable' ? PROD_SERVER : '');
  if (!ws) return '';
  const httpOf = (u) => u.replace(/^ws/, 'http').replace(/\/+$/, '');
  const override = (env.VITE_GAME_PRIMARY_URL || '').trim();
  if (override === 'off') return httpOf(ws);
  if (override) return httpOf(override);
  try {
    const router = primaryHosts(root)[new URL(ws.replace(/^ws/, 'http')).host];
    if (router) return `https://${router}`;
  } catch {
    /* an unparseable URL: use it as written */
  }
  return httpOf(ws);
}

/** the rows the app's Changes screen reads, or null if the server cannot be reached */
export async function fetchAnnouncements(base) {
  if (!base) return null;
  try {
    const res = await fetch(`${base}/api/announcements?limit=50`, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) return null;
    const data = await res.json();
    // the shape of each row is checked (and bad rows dropped) by buildSite, which cannot throw out of it
    return data && Array.isArray(data.announcements) ? data.announcements : null;
  } catch {
    return null;
  }
}

/** a cheap fingerprint of site/pages: changes when a page is added, removed or saved */
function signature(dir, files) {
  return files.map((f) => `${f.file}:${statSync(join(dir, f.file)).mtimeMs}`).join('|');
}

export function sitePagesPlugin({ root, channel, electron, env }) {
  const pagesDir = join(root, 'site/pages');
  const gameIds = readGameIds(root);
  const base = serverHttpBase(env, channel, root);
  // the snippet needs the same build flag the Your data switch reads (VITE_ANALYTICS=1)
  const gaId = (env.VITE_ANALYTICS || '').trim() === '1' ? env.VITE_GA_ID : '';

  const fontFile = (f) => readFileSync(join(root, 'node_modules', f.from));

  // ---- dev: build once, reuse until site/pages changes ----
  let devSig = '';
  let devBuild = null; // announcements-free build, for everything but /patch-notes
  let devPatch = null; // { sig, html } built with the fetched rows
  let rowsPromise = null; // fetched once per session, on the first /patch-notes request
  const current = () => {
    const pages = readPagesDir(pagesDir);
    const sig = signature(pagesDir, pages);
    if (!devBuild || sig !== devSig) {
      devBuild = buildSite({ pages, announcements: null, channel, gameIds, ga: gaId });
      devSig = sig;
      devPatch = null;
    }
    return { pages, sig };
  };
  const isOurs = (url) => url === '/sitemap.xml' || /^\/(guides|faq|about|patch-notes)(\/|$)/.test(url);

  const serve = (server) => {
    server.middlewares.use(async (req, res, next) => {
      let url;
      try {
        url = decodeURIComponent((req.url || '/').split('?')[0]).replace(/\/+$/, '') || '/';
      } catch {
        return next(); // a malformed percent-escape is not ours
      }
      const font = FONTS.find((f) => url === '/' + f.path);
      if (font) {
        res.setHeader('content-type', 'font/woff2');
        return res.end(fontFile(font));
      }
      if (!isOurs(url)) return next(); // everything else: no work at all
      try {
        const { pages, sig } = current();
        let r = devBuild;
        if (url === '/patch-notes' || url === '/patch-notes/') {
          rowsPromise ??= fetchAnnouncements(base);
          const rows = await rowsPromise;
          if (!devPatch || devPatch.sig !== sig) devPatch = { sig, build: buildSite({ pages, announcements: rows, channel, gameIds, ga: gaId }) };
          r = devPatch.build;
        }
        if (r.errors.length) {
          res.statusCode = 500;
          res.setHeader('content-type', 'text/plain; charset=utf-8');
          return res.end('site/pages failed validation:\n\n' + r.errors.join('\n'));
        }
        const wanted = url === '/sitemap.xml' ? 'sitemap.xml' : url.slice(1) + '/index.html';
        const body = r.files.get(wanted);
        if (body === undefined) return next();
        res.statusCode = 200;
        res.setHeader('content-type', wanted.endsWith('.xml') ? 'application/xml; charset=utf-8' : 'text/html; charset=utf-8');
        return res.end(body);
      } catch (e) {
        return next(e);
      }
    });
  };

  return {
    name: 'dsim-site-pages',
    // an alpha build must not compete with production in search: the app's own HTML gets the tag too
    transformIndexHtml() {
      if (electron || channel === 'stable') return undefined;
      return [{ tag: 'meta', attrs: { name: 'robots', content: 'noindex, nofollow' }, injectTo: 'head' }];
    },
    async generateBundle() {
      if (electron) return;
      const pages = readPagesDir(pagesDir);
      // 1. the router and vercel.json must agree (see scripts/siteroutecheck.mjs)
      const checks = checkRoutes({ root, contentPaths: pages.map((p) => '/' + p.file.replace(/\.html$/, '')) });
      const failed = checks.filter((c) => !c.ok);
      for (const c of checks) if (c.warn) this.warn(`${c.rule}: ${c.detail}`);
      if (failed.length) {
        throw new Error(
          `route check failed (${failed.length}). The router in src/ui/App.tsx and the rewrites in vercel.json (scripts/siteroutes.mjs) disagree, and with no catch-all rewrite a missing route is a 404 in production:\n  ` +
            failed.map((c) => `${c.rule}: ${c.detail}`).join('\n  ') +
            '\nRun `npm run siteaudit` for the full list. A new unprefixed route or game id needs scripts/siteroutes.mjs and vercel.json updated.',
        );
      }
      // 2. the pages
      const r = buildSite({ pages, announcements: await fetchAnnouncements(base), channel, gameIds, ga: gaId });
      if (r.errors.length) throw new Error(`site/pages failed validation (${r.errors.length}):\n  ${r.errors.join('\n  ')}`);
      for (const w of r.warnings) this.warn(w);
      for (const [fileName, source] of r.files) this.emitFile({ type: 'asset', fileName, source });
      for (const f of FONTS) this.emitFile({ type: 'asset', fileName: f.path, source: fontFile(f) });
    },
    configureServer(server) {
      if (!electron) serve(server);
    },
    // `vite preview` serves dist with an SPA fallback, which would answer /about with the app. Mirror
    // what vercel.json does instead: a file, else a page directory's index.html, else the app for the
    // paths the rewrites name, else 404.html with a 404. (Local fidelity only; Vercel is not run here.)
    configurePreviewServer(server) {
      if (electron) return;
      const out = resolve(server.config.root, server.config.build.outDir);
      const send = (res, status, file) => {
        res.statusCode = status;
        res.setHeader('content-type', 'text/html; charset=utf-8');
        res.end(readFileSync(join(out, file)));
      };
      server.middlewares.use((req, res, next) => {
        let path;
        try {
          path = decodeURIComponent((req.url || '/').split('?')[0]);
        } catch {
          res.statusCode = 400;
          return res.end('Bad request');
        }
        if (path === '/' || path.startsWith('/download/') || path.includes('..')) return next();
        const abs = join(out, path);
        if (existsSync(abs) && statSync(abs).isFile()) return next();
        const dir = path.replace(/\/+$/, '');
        if (existsSync(join(out, dir, 'index.html'))) return send(res, 200, join(dir, 'index.html'));
        if (matchesAppRewrite(dir, gameIds)) return send(res, 200, 'index.html');
        if (existsSync(join(out, '404.html'))) return send(res, 404, '404.html');
        return next();
      });
    },
  };
}

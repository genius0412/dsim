/**
 * `npm run test:changed` — REUSE A PASS ONLY WHEN NOTHING THE TEST TOUCHES HAS CHANGED.
 *
 * Shared by `smokeshard.mjs` (a unit is one top-level block of smoke.ts) and `bbshard.mjs` (a unit
 * is one BIOBUZZ lane). A unit's inputs are OBSERVED, never listed by hand, because a path map
 * ("src/ui → skip the sim suite") is wrong here: 140-odd blocks read UI, server and fly.toml
 * SOURCE TEXT and assert on it. The inputs are:
 *   · its own text, and the preamble helpers it names, followed through each other;
 *   · every module it can reach through imports (esbuild's own graph);
 *   · every repo file or directory it read while it ran (`testreads.mjs`, preloaded in the shard);
 *   · the installed packages, tsconfig, the Node version, and the env vars the code names.
 *
 * Only a PASS is stored. Anything this cannot see into (a child process, a computed import, a
 * `require`) is never stored, so it always runs. Plain `npm test` runs everything and only WRITES here.
 *
 * ponytail: a module outside a unit's graph that changes global state when it loads is not an input,
 * though the shared preamble loads it. Full `npm test` before a merge or deploy covers that.
 *
 * The store is in git's common directory, so every worktree shares it: it is keyed by content.
 */
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, posix, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import ts from 'typescript';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const KEEP_DAYS = 14;
/** read-variants kept per unit, so two worktrees with different UI files do not evict each other */
const VARIANTS = 6;
const sha = (x) => createHash('sha1').update(x).digest('hex');

/** what a path holds right now. `testreads.mjs` records the same function's answer at read time. */
export function stateOf(abs) {
  try {
    if (statSync(abs).isDirectory()) return `dir:${sha(readdirSync(abs).sort().join('\n'))}`;
    return sha(readFileSync(abs));
  } catch {
    return 'none';
  }
}

/** every identifier in a node, its literal `import()` targets, and whether it does something opaque */
function scan(node, sf) {
  const names = new Set();
  const dynamic = [];
  let opaque = false;
  const visit = (n) => {
    if (ts.isIdentifier(n)) {
      names.add(n.text);
      if (n.text === 'createRequire') opaque = true;
    } else if (ts.isCallExpression(n) && n.expression.kind === ts.SyntaxKind.ImportKeyword) {
      let a = n.arguments[0];
      while (a && (ts.isAsExpression(a) || ts.isParenthesizedExpression(a))) a = a.expression;
      if (a && ts.isStringLiteralLike(a)) dynamic.push(a.text.replace(/\?.*$/, ''));
      else opaque = true;
    }
    ts.forEachChild(n, visit);
  };
  visit(node);
  return { names, dynamic, opaque, text: node.getText(sf) };
}

/**
 * Open the cache for one entry file. `unitsOf(sf)` returns `[{ id, node }]`. Returns null when it
 * cannot be set up; the caller then runs everything, which is always correct.
 */
export async function openCache(entry, unitsOf) {
  try {
    return await open(entry, unitsOf);
  } catch (e) {
    console.log(`[testcache] off (${String(e?.message ?? e).split('\n')[0]}): nothing is reused`);
    return null;
  }
}

async function open(entry, unitsOf) {
  const source = readFileSync(resolve(ROOT, entry), 'utf8');
  const sf = ts.createSourceFile(entry, source, ts.ScriptTarget.ESNext, true);
  const dir = posix.dirname(entry);
  const units = unitsOf(sf).map((u) => ({ id: u.id, ...scan(u.node, sf) }));

  // ---- the module graph, from the entry plus every module a block imports lazily ----
  const locate = (spec, from) => {
    const base = posix.join(from, spec);
    return [base, `${base}.ts`, `${base}.tsx`, `${base}/index.ts`, `${base}/index.tsx`].find((p) => {
      const abs = resolve(ROOT, p);
      return existsSync(abs) && statSync(abs).isFile();
    });
  };
  const lazy = [...new Set(units.flatMap((u) => u.dynamic))].filter((s) => s.startsWith('.')).map((s) => locate(s, dir));
  const { metafile } = await build({
    absWorkingDir: ROOT,
    entryPoints: [...new Set([entry, ...lazy.filter((p) => p && /\.(tsx?|m?js)$/.test(p))])],
    bundle: true, write: false, metafile: true, outdir: 'x', platform: 'node', format: 'esm', packages: 'external', logLevel: 'silent',
    loader: Object.fromEntries(['png', 'svg', 'webp', 'jpg', 'css', 'woff2', 'glb', 'wasm', 'mp3', 'wav'].map((e) => [`.${e}`, 'empty'])),
  });
  const edges = new Map();
  const hashes = new Map();
  const envNames = new Set();
  for (const [path, input] of Object.entries(metafile.inputs)) {
    const file = path.replace(/\?.*$/, '');
    if (!existsSync(resolve(ROOT, file))) continue; // a virtual module
    const text = readFileSync(resolve(ROOT, file), 'utf8');
    hashes.set(file, stateOf(resolve(ROOT, file)));
    for (const m of text.matchAll(/process\.env\.([A-Z]\w*)/g)) envNames.add(m[1]);
    // esbuild leaves `new URL('./worker.ts', import.meta.url)` alone, but it is an input too
    const urls = [...text.matchAll(/new URL\(\s*['"](\.[^'"]+)['"]/g)].map((m) => locate(m[1], posix.dirname(file)));
    edges.set(file, [...input.imports.filter((i) => !i.external).map((i) => i.path.replace(/\?.*$/, '')), ...urls.filter(Boolean)]);
  }
  for (const list of edges.values()) for (const f of list) if (!hashes.has(f)) hashes.set(f, stateOf(resolve(ROOT, f)));

  // ---- the entry's own top level: which name comes from which module or helper ----
  const target = new Map((metafile.inputs[entry]?.imports ?? []).map((i) => [i.original, i.external ? null : i.path]));
  const importOf = new Map();
  const helperOf = new Map();
  for (const s of sf.statements) {
    if (ts.isImportDeclaration(s)) {
      const c = s.importClause;
      const b = c?.namedBindings;
      const names = [c?.name, ...(b ? (ts.isNamedImports(b) ? b.elements.map((e) => e.name) : [b.name]) : [])];
      const path = target.get(s.moduleSpecifier.text); // absent = type-only, null = a package
      if (path) for (const n of names) if (n) importOf.set(n.text, path);
    } else if ((ts.isFunctionDeclaration(s) || ts.isClassDeclaration(s)) && s.name) helperOf.set(s.name.text, scan(s, sf));
    else if (ts.isVariableStatement(s)) {
      const got = scan(s, sf);
      for (const d of s.declarationList.declarations) for (const n of scan(d.name, sf).names) helperOf.set(n, got);
    }
  }

  const common = [
    process.version, process.platform, process.arch,
    stateOf(resolve(ROOT, 'node_modules/.package-lock.json')),
    ...['tsconfig.json', 'scripts/testcache.mjs', 'scripts/testreads.mjs'].map((f) => stateOf(resolve(ROOT, f))),
    ...[...envNames].sort().map((n) => `${n}=${process.env[n] ?? ''}`),
  ].join('\n');

  for (const u of units) {
    const files = new Set();
    const seen = new Set();
    const texts = [];
    const names = [...u.names];
    const paths = [];
    for (const spec of u.dynamic) if (spec.startsWith('.')) { const p = locate(spec, dir); if (p) paths.push(p); else u.opaque = true; }
    while (names.length) {
      const n = names.pop();
      if (seen.has(n)) continue;
      seen.add(n);
      const h = helperOf.get(n);
      if (h) { names.push(...h.names); texts.push(`${n}:${h.text}`); u.opaque ||= h.opaque; }
      if (importOf.has(n)) paths.push(importOf.get(n));
    }
    while (paths.length) {
      const p = paths.pop();
      if (files.has(p)) continue;
      files.add(p);
      paths.push(...(edges.get(p) ?? []));
    }
    u.files = [...files].sort();
    u.key = sha([common, u.text, ...texts.sort(), ...u.files.map((f) => `${f}=${hashes.get(f) ?? stateOf(resolve(ROOT, f))}`)].join('\0'));
  }

  // ---- the store ----
  const gitDir = execFileSync('git', ['rev-parse', '--git-common-dir'], { cwd: ROOT, encoding: 'utf8' }).trim();
  const storePath = join(resolve(ROOT, gitDir), 'dsim-test-cache.json');
  const load = () => {
    try { return JSON.parse(readFileSync(storePath, 'utf8')); } catch { return {}; }
  };
  const store = load();
  const now = new Map();
  const current = (p) => { if (!now.has(p)) now.set(p, stateOf(resolve(ROOT, p))); return now.get(p); };
  const byId = new Map(units.map((u) => [u.id, u]));
  const logDir = mkdtempSync(join(tmpdir(), 'dsim-testcache-'));
  process.on('exit', () => rmSync(logDir, { recursive: true, force: true }));

  return {
    /** the number of checks a previous identical run passed, or null when this unit has to run */
    reusable(id) {
      const u = byId.get(id);
      if (!u || u.opaque) return null;
      const hit = (store[u.key] ?? []).find((v) => Object.entries(v.reads).every(([p, was]) => current(p) === was));
      return hit ? hit.checks : null;
    },
    /** why a unit runs, for `--why` */
    inputs: (id) => byId.get(id),
    /** node flags and env for a shard, so what it reads is recorded */
    nodeArgs: ['--import', pathToFileURL(resolve(ROOT, 'scripts/testreads.mjs')).href],
    env: (shard) => ({ ...process.env, DSIM_TEST_READS: join(logDir, `${shard}.jsonl`) }),
    /** store every unit that passed; call once, after the shards exit */
    save() {
      try {
        const fresh = load();
        for (const f of readdirSync(logDir)) {
          const rows = readFileSync(join(logDir, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
          // read outside any unit (while modules load, or on another thread): an input of all of them
          const shared = {};
          let opaque = false;
          for (const r of rows) if (r.unit === undefined) { opaque ||= !!r.opaque; if (r.path && !hashes.has(r.path)) shared[r.path] = r.state; }
          if (opaque) continue;
          for (const r of rows) {
            const u = r.unit === undefined ? null : byId.get(r.unit);
            if (!u || r.failed || r.opaque || u.opaque || r.checks === 0) continue;
            // edited while the suite ran: the pass belongs to neither version
            if (u.files.some((p) => hashes.get(p) !== stateOf(resolve(ROOT, p)))) continue;
            const reads = { ...shared, ...r.reads };
            const same = JSON.stringify(reads);
            const old = (fresh[u.key] ?? []).filter((v) => JSON.stringify(v.reads) !== same);
            fresh[u.key] = [{ checks: r.checks, at: Date.now(), reads }, ...old].slice(0, VARIANTS);
          }
        }
        const oldest = Date.now() - KEEP_DAYS * 86_400_000;
        for (const [k, v] of Object.entries(fresh)) if (v[0].at < oldest) delete fresh[k];
        const tmp = `${storePath}.${process.pid}`;
        writeFileSync(tmp, JSON.stringify(fresh));
        renameSync(tmp, storePath); // atomic; two runs at once can lose entries, which only means a rerun
      } catch (e) {
        console.log(`[testcache] not saved: ${e.message}`);
      }
    },
  };
}

export const repoPath = (abs) => relative(ROOT, abs).replace(/\\/g, '/');

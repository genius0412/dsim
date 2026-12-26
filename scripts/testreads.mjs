/**
 * Preloaded into a test shard by `testcache.mjs`: records which repo files each unit reads, and
 * whether it passed. It observes only: every call goes to the real function with its arguments
 * untouched. The shard calls `__dsimUnit.begin(id)` and `.end()` around each unit.
 */
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { createHash } from 'node:crypto';
import { dirname, resolve, relative, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isMainThread } from 'node:worker_threads';

const LOG = process.env.DSIM_TEST_READS;
if (LOG) {
  const require = createRequire(import.meta.url);
  const fs = require('node:fs');
  const real = { readFileSync: fs.readFileSync, readdirSync: fs.readdirSync, statSync: fs.statSync, appendFileSync: fs.appendFileSync };
  const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const sha = (x) => createHash('sha1').update(x).digest('hex');
  // the same answer as `stateOf` in testcache.mjs, through the unpatched functions
  const stateOf = (abs) => {
    try {
      if (real.statSync(abs).isDirectory()) return `dir:${sha(real.readdirSync(abs).sort().join('\n'))}`;
      return sha(real.readFileSync(abs));
    } catch {
      return 'none';
    }
  };
  const write = (row) => real.appendFileSync(LOG, `${JSON.stringify(row)}\n`);
  let unit = null;
  const outside = new Set();

  // ⚠️ Node's own readFileSync calls the public `fs.openSync`, so hashing a file lands back in here:
  // without this guard each file recursed to a stack overflow and a 2-minute suite took over eight.
  let busy = false;
  const saw = (p, recursive) => {
    if (busy) return;
    busy = true;
    try {
      note(p, recursive);
    } finally {
      busy = false;
    }
  };
  const note = (p, recursive) => {
    try {
      const abs = resolve(p instanceof URL ? fileURLToPath(p) : String(p));
      const rel = relative(ROOT, abs).replace(/\\/g, '/');
      if (rel.startsWith('..') || isAbsolute(rel)) return;
      if (/(^|\/)(node_modules|\.git)(\/|$)/.test(rel) || /^scripts\/(\.smokeshard-|testreads\.mjs)/.test(rel)) return;
      if (unit) {
        if (!(rel in unit.reads)) unit.reads[rel] = stateOf(abs);
      } else if (rel !== 'package.json' && !/^tsconfig.*\.json$/.test(rel) && !outside.has(rel)) {
        outside.add(rel); // package.json / tsconfig here are tsx's own lookups
        write({ path: rel, state: stateOf(abs) });
      }
      if (recursive) for (const e of real.readdirSync(abs, { withFileTypes: true })) if (e.isDirectory()) note(resolve(abs, e.name), true);
    } catch {
      /* not a path (a file descriptor, a bad argument): the real call decides what happens */
    }
  };
  const wrap = (host, names) => {
    for (const name of names) {
      const fn = host[name];
      if (typeof fn !== 'function') continue;
      const w = function (...a) {
        saw(a[0], a[1]?.recursive === true);
        return fn.apply(this, a);
      };
      host[name] = Object.assign(w, fn); // keeps `realpathSync.native` and friends
    }
  };
  const READS = ['readFile', 'readdir', 'stat', 'lstat', 'open', 'opendir', 'access'];
  wrap(fs, [...READS, ...READS.map((n) => `${n}Sync`), 'exists', 'existsSync', 'createReadStream']);
  wrap(fs.promises, READS);

  const cannotSee = () => (unit ? (unit.opaque = true) : write({ opaque: true }));
  const cp = require('node:child_process');
  for (const name of ['spawn', 'spawnSync', 'exec', 'execSync', 'execFile', 'execFileSync', 'fork']) {
    const fn = cp[name];
    // no unit yet = the tool chain starting up (tsx's esbuild service), not a test
    cp[name] = Object.assign(function (...a) { if (unit) cannotSee(); return fn.apply(this, a); }, fn);
  }
  syncBuiltinESMExports();

  if (isMainThread) {
    const log = console.log;
    console.log = function (...a) {
      if (unit && typeof a[0] === 'string') {
        if (a[0].startsWith('PASS  ')) unit.checks++;
        else if (a[0].startsWith('FAIL  ')) unit.failed = true;
      }
      return log.apply(this, a);
    };
    globalThis.__dsimUnit = {
      begin: (id) => { unit = { unit: id, checks: 0, failed: false, opaque: false, reads: {} }; },
      end: () => { if (unit) write(unit); unit = null; },
    };
  }
}

/**
 * `npm run physics:pack`: build this package and pack it.
 *
 *   dist/index.js     the API and the 2D engine
 *   dist/client.js    the page half of the worker (no physics)
 *   dist/worker.js    the worker half
 *   dist/chunks/      what they share, and the parts loaded on demand: 3D, the share file reader
 *   dist/*.d.ts       the types, self-contained
 *   out/*.tgz         `npm pack` of it all
 *
 * The physics is DSIM's `src/`, bundled as it stands; there is no second copy of it to keep in step.
 * Everything written here is gitignored.
 */
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { zenithMissing } from '../../../scripts/zenith-fallback.mjs';

const pkgDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const root = resolve(pkgDir, '../..');
const dist = join(pkgDir, 'dist');
const out = join(pkgDir, 'out');
const pkg = JSON.parse(readFileSync(join(pkgDir, 'package.json'), 'utf8'));
const die = (msg) => {
  console.error(`physics:pack: ${msg}`);
  process.exit(1);
};

// the stand-ins DSIM builds with when Zenith is absent throw on every call: never ship them
const missing = zenithMissing(root);
if (missing.length) die(`Zenith is not installed (${missing.join(', ')}). See docs/area/autos.md, “Building without Zenith”.`);

const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
let commit = 'unknown';
try {
  commit = git('rev-parse', '--short=8', 'HEAD') + (git('status', '--porcelain', '--', 'src', 'packages/biobuzz-physics') ? '-dirty' : '');
} catch {
  /* built from an export with no git: the versions still say which sim this is */
}
const versionOf = (name) => JSON.parse(readFileSync(join(root, 'node_modules', name, 'package.json'), 'utf8')).version;

rmSync(dist, { recursive: true, force: true });
rmSync(out, { recursive: true, force: true });

const result = await build({
  absWorkingDir: root,
  entryPoints: { index: join(pkgDir, 'src/index.ts'), client: join(pkgDir, 'src/client.ts'), worker: join(pkgDir, 'src/worker.ts') },
  outdir: dist,
  chunkNames: 'chunks/[name]-[hash]',
  bundle: true,
  splitting: true,
  format: 'esm',
  platform: 'neutral',
  mainFields: ['module', 'main'],
  conditions: ['import', 'browser'],
  target: 'es2022',
  minify: true,
  keepNames: false,
  legalComments: 'none',
  metafile: true,
  logLevel: 'warning',
  define: {
    __DSIM_ZENITH__: 'true',
    __PHYSICS_VERSION__: JSON.stringify(pkg.version),
    __PHYSICS_COMMIT__: JSON.stringify(commit),
    __ZENITH_VERSION__: JSON.stringify(versionOf('@horizon36596/zenith-core')),
    // DSIM's client reads its Vite environment in places the sim never calls
    'import.meta.env': '{}',
  },
});

// ── what is in the bundle ───────────────────────────────────────────────────────────────────────
const inputs = Object.keys(result.metafile.inputs);
const stub = inputs.filter((f) => f.includes('zenith-stub'));
if (stub.length) die(`a Zenith stand-in was bundled: ${stub.join(', ')}`);
const page = inputs.filter((f) => /node_modules\/(three|react|react-dom)\//.test(f) || /\.(tsx|css)$/.test(f));
if (page.length) die(`page code was bundled: ${page.slice(0, 5).join(', ')}`);
const outside = Object.values(result.metafile.outputs).flatMap((o) => o.imports.filter((i) => i.external).map((i) => i.path));
if (outside.length) die(`the bundle still imports ${[...new Set(outside)].join(', ')}`);
/** every output reached from `entry`, following static imports only */
const reach = (entry) => {
  const seen = new Set();
  const walk = (f) => {
    if (seen.has(f)) return;
    seen.add(f);
    for (const i of result.metafile.outputs[f].imports) if (i.kind === 'import-statement') walk(i.path);
  };
  walk(entry);
  return [...seen];
};
const rel = (f) => relative(root, join(dist, f)).replace(/\\/g, '/');
const holds = (files, re) => files.some((f) => Object.keys(result.metafile.outputs[f].inputs).some((i) => re.test(i)));
const main = reach(rel('index.js'));
/** the 2D engine's own chunk: `initPhysics()` imports it, so nothing reaches it statically */
const engine2d = Object.keys(result.metafile.outputs).filter((f) => f.endsWith('.js') && holds([f], /rapier2d/));
if (!engine2d.length) die('the 2D engine is not in the bundle');
if (holds(main, /rapier3d|sim3d\/engineImpl/)) die('the 3D engine is in the main entry: a 2D host would download it');
if (holds(reach(rel('client.js')), /^src\//)) die('client.js pulls in the sim');

// ── types: emitted for the whole program, and only this package's kept ───────────────────────────
const types = mkdtempSync(join(tmpdir(), 'dsim-physics-types-'));
try {
  execFileSync(process.execPath, [join(root, 'node_modules/typescript/bin/tsc'), '-p', join(pkgDir, 'tsconfig.json'), '--noEmit', 'false', '--declaration', '--emitDeclarationOnly', '--isolatedModules', 'false', '--rootDir', root, '--outDir', types], { cwd: root, stdio: 'inherit' });
  const emitted = join(types, 'packages/biobuzz-physics/src');
  const keep = ['types', 'index', 'client', 'messages', 'places', 'versions', 'run', 'robots', 'worker'];
  for (const f of keep) {
    const text = readFileSync(join(emitted, `${f}.d.ts`), 'utf8');
    const bad = [...text.matchAll(/(?:from|import\()\s*['"]([^'"]+)['"]/g)].map((m) => m[1]).filter((s) => !s.startsWith('./') || !keep.includes(s.slice(2)));
    if (bad.length) die(`${f}.d.ts refers to ${bad.join(', ')}, which is not shipped`);
    // a host on `moduleResolution: nodenext` needs the extension
    writeFileSync(join(dist, `${f}.d.ts`), text.replace(/(from\s*['"]\.\/[a-z]+)(['"])/g, '$1.js$2'));
  }
} catch (e) {
  die(`the types did not build (${e.message.split('\n')[0]})`);
} finally {
  rmSync(types, { recursive: true, force: true });
}

// ── licences: DSIM's own, and the notice of everything bundled ───────────────────────────────────
copyFileSync(join(root, 'LICENSE'), join(pkgDir, 'LICENSE'));
copyFileSync(join(root, 'NOTICE'), join(pkgDir, 'NOTICE'));
const require = createRequire(import.meta.url);
const bundled = new Map();
for (const f of inputs) {
  const at = f.lastIndexOf('node_modules/');
  if (at < 0) continue;
  const parts = f.slice(at + 13).split('/');
  const name = parts[0].startsWith('@') ? `${parts[0]}/${parts[1]}` : parts[0];
  bundled.set(join(root, f.slice(0, at + 13), name), name);
}
const APACHE = readFileSync(require.resolve('typescript/package.json').replace('package.json', 'LICENSE.txt'), 'utf8');
const notices = [...bundled].map(([dir, name]) => {
  const meta = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
  const files = readdirSync(dir).filter((f) => /^(licen[cs]e|notice)/i.test(f)).sort();
  let text = files.map((f) => readFileSync(join(dir, f), 'utf8').trim()).join('\n\n');
  // Rapier's 2D package names its licence and leaves the text out
  if (!files.length && meta.license === 'Apache-2.0' && /Apache License\s+Version 2\.0/.test(APACHE)) text = APACHE.trim();
  if (!text) die(`${name} is bundled and has no licence text`);
  return `${name} ${meta.version} (${meta.license})\n${'-'.repeat(60)}\n${text}\n`;
});
writeFileSync(join(pkgDir, 'THIRD-PARTY-NOTICES.txt'), `This package bundles the software below, each under its own licence.\nDSIM's own code is under LICENSE.\n\n${notices.sort().join('\n\n')}`);

// ── pack and report ─────────────────────────────────────────────────────────────────────────────
mkdirSync(out, { recursive: true });
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const packed = JSON.parse(execFileSync(npm, ['pack', '--json', '--ignore-scripts', '--pack-destination', out], { cwd: pkgDir, encoding: 'utf8', shell: process.platform === 'win32' }));
const tgz = join(out, readdirSync(out).find((f) => f.endsWith('.tgz')) ?? die('npm pack wrote no tarball'));
const size = (files) => {
  let raw = 0;
  let gz = 0;
  for (const f of files) {
    const b = readFileSync(join(root, f));
    raw += b.length;
    gz += gzipSync(b, { level: 9 }).length;
  }
  return `${(raw / 1024).toFixed(0).padStart(6)} KB  ${(gz / 1024).toFixed(0).padStart(5)} KB gzip`;
};
const dynamic = (re) => {
  const entry = Object.entries(result.metafile.outputs).filter(([f]) => f.endsWith('.js') && !main.includes(f) && holds([f], re)).flatMap(([f]) => reach(f));
  return [...new Set(entry)].filter((f) => !main.includes(f));
};
console.log(`physics:pack ${pkg.name} ${pkg.version} (${commit})`);
console.log(`  2D, everything it loads   ${size([...new Set([...main, ...engine2d])])}`);
console.log(`  3D, on top of that        ${size(dynamic(/rapier3d|sim3d\/engineImpl/))}`);
console.log(`  share file reader, on top ${size(dynamic(/robotImport\/shareFile/))}`);
console.log(`  client.js (the page half) ${size(reach(rel('client.js')))}`);
console.log(`  ${relative(root, tgz)}  ${(statSync(tgz).size / 1024).toFixed(0)} KB, ${packed[0].files.length} files`);
if (!existsSync(join(dist, 'index.d.ts'))) die('no types were written');

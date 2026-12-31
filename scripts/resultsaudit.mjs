/**
 * RESULTS-SCREEN AUDIT — `npm run resultsaudit` (~5 min, no build, no game server).
 *
 * Renders the real results screen with the app's real stylesheets on fixture props
 * (`scripts/results-fixture/main.tsx`): BIOBUZZ, DECODE and Chain Reaction, versus, solo and record, ranked,
 * tied, forfeited and lost, at thirteen window sizes from an ultrawide down to the two phones, and fails on:
 *
 *   gap              a figure is nearer than 3% of the window (32 px, 16 on a phone) to the slanted edge beside it,
 *                    on any row of the lines or of a panel
 *   fits, scroll     something runs off the window, or the lines scroll where there is room for them, or a phone
 *                    held sideways does not show every score line
 *   reachable, tap   an action is off the window, covered, or does not take a finger
 *   columns          a label runs into its figure
 *   penalties        no penalties line for every alliance
 *   contrast         any text on either alliance colour, in its shade, on gold or on the arena is under AA
 *   theme            the screen is not the same in both themes
 *   report           opening a report form moves the screen, or the form is not a dialog over it (off the
 *                    window, focus, Tab, Escape, the focus back on its link)
 *
 * and THE REVEAL (`src/ui/revealPlay.ts`), played in real time with every frame recorded:
 *
 *   settling         the results are over the field before the score is final
 *   reveal, length   it does not play, does not end, or runs too long
 *   bounce, jitter   something turns back or passes its place, or a counting number moves
 *   card             a referee's card shown before the count is in or not at all, with less counted than was earned, or
 *                    over a number, a name or a line
 *   landing, steady  it comes to rest off its own layout, or something moves at rest
 *   skip             a mouse, key or pad press does not bring the actions at once, or also does something else
 *   once             the same match plays it twice
 *   timed            it hides the room's countdown or a rematch vote, or plays with the room about to close
 *   rating, focus, announce, field, reduced-motion
 *
 * WHY IT EXISTS (2026-11-04). The owner opened a BIOBUZZ results screen on an ordinary laptop browser
 * and read it as broken: a short-window layout nobody had pictured. Every review of this screen had
 * been a picture at 1366x768 or 1920x1080.
 *
 * Deliberately NOT in `npm test`, for the reason `contrast` and `uiaudit` are not: a red
 * `npm test` must keep meaning "physics broke". Run it after any change to `Results.tsx`, `results.css` or the
 * reveal, and to the shared rules they sit in.
 *
 *   npm run resultsaudit
 *   npm run resultsaudit -- --cases=chainVersus --sizes=1366x625
 *   npm run resultsaudit -- --shots=scratch/results     # and a PNG of every board at rest
 *
 * Its own Vite dev server on the repo's config, with its OWN dep cache (`node_modules/.vite-
 * resultsaudit`) so it never contends with a dev server already running here; Electron offscreen
 * and muted. The first run pre-bundles the fixture's dependencies, which takes a while once.
 */
import { spawn } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const electron = createRequire(import.meta.url)('electron');

const server = await createServer({
  configFile: join(ROOT, 'vite.config.ts'),
  root: ROOT,
  cacheDir: join(ROOT, 'node_modules', '.vite-resultsaudit'),
  logLevel: 'error',
  // the fixture is the only entry, so its whole dependency graph is found BEFORE the first page
  // asks for it: with no HMR client there is no reload to rescue a late discovery
  optimizeDeps: { entries: ['scripts/results-fixture/index.html'] },
  // a worktree's `node_modules` is a link out of it, and the app's fonts are served from there
  server: { port: 5207, strictPort: false, hmr: false, open: false, fs: { allow: [ROOT, realpathSync(join(ROOT, 'node_modules'))] } },
});
let code = 2;
try {
  await server.listen();
  const port = server.httpServer.address().port;
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  const passthrough = process.argv.slice(2).filter((a) => /^--(cases|sizes|shots)=|^--verbose$/.test(a));
  // ⚠️ ASYNC, never `spawnSync`: the Vite server lives in THIS process, and a synchronous child
  // blocks the event loop it serves from — the page waited on a server that could not answer.
  const child = spawn(electron, [join(ROOT, 'scripts', 'results-fixture', 'run.cjs'), `--port=${port}`, ...passthrough], {
    cwd: ROOT,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let stderr = '';
  child.stdout.setEncoding('utf8');
  child.stderr.setEncoding('utf8');
  // Chromium's own stderr noise (GPU cache, sandbox) is not the audit's; only our lines are printed
  child.stdout.on('data', (d) => process.stdout.write(d));
  child.stderr.on('data', (d) => (stderr = (stderr + d).slice(-4000)));
  code = await new Promise((res) => child.on('close', (c) => res(c ?? 2)));
  if (code !== 0 && code !== 1) console.log(stderr.split('\n').slice(-20).join('\n'));
} finally {
  await server.close();
}
process.exit(code);

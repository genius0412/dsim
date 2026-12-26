/**
 * DSIM <-> ZENITH, END TO END, THROUGH A REAL POPUP (docs/area/autos.md). Headless Chromium drives
 * DSIM's Autonomous panel and the Zenith window it opens: New in Zenith, Save to DSIM, Simulate in
 * DSIM, a second Edit in Zenith, Play it in AUTO, closing Zenith. Nothing opens on screen.
 *
 * Needs, running: DSIM's dev server on :5173 built with VITE_ZENITH_URL=http://localhost:5245/ (put
 * it in .env.development.local, together with VITE_APP_CHANNEL=alpha: autos are on only in an alpha-
 * channel build, and without it the Autonomous panel is absent and this fails with no hint), and
 * Zenith's web dev server on :5245 from a Zenith checkout that has
 * `pnpm install` done (its Playwright is the one used here).
 *
 *   node scripts/zenith-e2e.mjs <zenith-checkout> [screenshot-dir] [--pedro]
 *
 * `--pedro` adds the Pedro Pathing flow: in Zenith's window Ctrl K, "Import from another planner",
 * the fixture `scripts/smoke-biobuzz/fixtures/zenith/pedro/south-wall-run.pp`, Save to DSIM, the
 * library entry, then the saved file is run headless (`scripts/zenith-sim.ts`) and its end pose is
 * compared with the file's last point, and a solo practice shows the routine playing in AUTO.
 * The checkout only supplies Playwright: with `VITE_ZENITH_URL` unset DSIM opens the PUBLIC Zenith
 * (which allows localhost origins), so no Zenith dev server is needed; start DSIM with
 * `VITE_APP_CHANNEL=alpha` and nothing else.
 *
 * A fresh browser context each run, so DSIM's library starts empty.
 */
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const withPedro = args.includes('--pedro');
const positional = args.filter((a) => !a.startsWith('--'));
const zenithDir = positional[0];
if (!zenithDir) {
  console.error('usage: node scripts/zenith-e2e.mjs <zenith-checkout> [screenshot-dir]');
  process.exit(2);
}
const require = createRequire(join(resolve(zenithDir), 'apps', 'web', 'package.json'));
const { chromium } = require('@playwright/test');

const here = dirname(fileURLToPath(import.meta.url));
const out = resolve(positional[1] ?? 'scratch/zenith-e2e');
mkdirSync(out, { recursive: true });
const log = (...a) => console.log('[e2e]', ...a);
const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
};

// headless and silent: nothing opens on screen and nothing plays
const browser = await chromium.launch({ headless: true, args: ['--mute-audio'] });
const ctx = await browser.newContext({ viewport: { width: 1366, height: 800 } });
// Zenith's tour and beta notice stay out of the way in the popup
await ctx.addInitScript(() => {
  if (location.port === '5245' || location.hostname.endsWith('horizon36596.org')) {
    if (localStorage.getItem('zenith.ui') === null) {
      localStorage.setItem('zenith.ui', JSON.stringify({ tour: { seen: true, coreDone: true, fullDone: false } }));
    }
  }
});
const page = await ctx.newPage();
page.on('console', (m) => {
  if (m.type() === 'error' || m.type() === 'warning') log('dsim console', m.type(), m.text().slice(0, 200));
});
await page.goto('http://localhost:5173/biobuzz/modes', { waitUntil: 'networkidle' });
const notNow = page.getByRole('button', { name: 'Not now' });
if (await notNow.isVisible().catch(() => false)) await notNow.click();
// the Autonomous panel is a tab of Play's Setup popup
await page.getByRole('button', { name: 'Setup', exact: true }).click();
await page.getByRole('tab', { name: 'Autonomous' }).click();
const newBtn = page.getByRole('button', { name: /New in Zenith/ });
await newBtn.scrollIntoViewIfNeeded();
await page.screenshot({ path: join(out, '01-dsim-panel-empty.png') });

// 1) New in Zenith
const popupP = page.waitForEvent('popup');
await newBtn.click();
const zenith = await popupP;
zenith.on('console', (m) => {
  if (m.type() === 'error') log('zenith console', m.text().slice(0, 200));
});
await zenith.setViewportSize({ width: 1440, height: 900 });
await zenith.waitForLoadState('domcontentloaded');
const autoName = zenith.getByTestId('toolbar-auto-name');
await autoName.waitFor({ timeout: 30000 });
await zenith.waitForTimeout(1500);
// dismiss any beta notice
for (const label of ['Got it', 'Close', 'OK']) {
  const b = zenith.getByRole('button', { name: label });
  if (await b.first().isVisible().catch(() => false)) await b.first().click().catch(() => {});
}
await zenith.screenshot({ path: join(out, '02-zenith-new-auto.png') });
const nameText = (await autoName.textContent()) ?? '';
check('Zenith opened a new auto from DSIM', /new-auto/.test(nameText), nameText.trim());
const outdated = await zenith.getByTestId('host-outdated').count();
check('Zenith does not call DSIM out of date (host build 2)', outdated === 0, `host-outdated count ${outdated}`);
const dsimNotice = await page.locator('.ds-hint, .ds-form-err').allTextContents();
check('DSIM says Zenith is open', dsimNotice.some((t) => /Zenith is open in another window/.test(t)), dsimNotice.join(' | ').slice(0, 200));

// 2) Save to DSIM (Ctrl S)
await zenith.keyboard.press('Control+s');
await page.waitForTimeout(2500);
await zenith.screenshot({ path: join(out, '03-zenith-saved.png') });
const status = (await zenith.getByTestId('status').textContent().catch(() => '')) ?? '';
check('Zenith reports the save to DSIM', /Saved|saved/.test(status) && !/did not|could not|needs an update/i.test(status), status.trim().slice(0, 160));
await page.bringToFront();
await page.waitForTimeout(800);
const lib = await page.evaluate(() => {
  const raw = localStorage.getItem('decodesim.zenithAutos.v1');
  return raw;
});
const parsed = lib ? JSON.parse(lib) : null;
const entries = parsed?.biobuzz?.entries ?? [];
check('the auto is in DSIM’s library', entries.some((e) => /new-auto/.test(e.name)), entries.map((e) => e.name).join(', '));
const saved = entries.find((e) => /new-auto/.test(e.name));
let startOk = false;
let savedAuto = null;
if (saved) {
  savedAuto = JSON.parse(saved.auto);
  const p = savedAuto.start?.pose ?? {};
  // DSIM default: BLUE, anchor 0 (TOP · REAR WALL) spawns at (34, 63.174, -pi/2); Zenith's field is
  // RED-canonical, so the new auto is RED at the point mirror
  startOk = savedAuto.alliance === 'RED' && Math.abs(p.xIn + 34) < 0.01 && Math.abs(p.yIn + 63.174) < 0.01 && Math.abs(p.headingRad - 1.5708) < 0.01;
  check('the new auto starts where DSIM’s robot starts (newAutoStart, mirrored to RED)', startOk, JSON.stringify({ alliance: savedAuto.alliance, ...p }).slice(0, 220));
  check('the saved auto is format 4 and DSIM accepted it', savedAuto.formatVersion === 4, `formatVersion ${savedAuto.formatVersion}`);
}
await page.screenshot({ path: join(out, '04-dsim-after-save.png') });

// 3) Simulate in DSIM
const sim = zenith.getByTestId('host-host.simulate');
if (await sim.count()) {
  await zenith.bringToFront();
  await sim.first().click();
  await zenith.waitForTimeout(4000);
  const st = (await zenith.getByTestId('status').textContent().catch(() => '')) ?? '';
  await zenith.screenshot({ path: join(out, '05-zenith-simulated.png') });
  check('Simulate in DSIM comes back with a recorded run', !/could not simulate|did not send/i.test(st), st.trim().slice(0, 200));
} else {
  check('Simulate in DSIM button is shown', false, 'no host-host.simulate');
}

// 4) A second Edit in Zenith reuses the window, no leave-site prompt
let dialogs = 0;
zenith.on('dialog', async (d) => {
  dialogs++;
  await d.dismiss();
});
await page.bringToFront();
const edit = page.getByRole('button', { name: 'Edit in Zenith' });
await edit.scrollIntoViewIfNeeded();
const pagesBefore = ctx.pages().length;
await edit.click();
await page.waitForTimeout(2500);
check('a second Edit in Zenith reuses the open window (no new window, no leave-site prompt)', ctx.pages().length === pagesBefore && dialogs === 0 && !zenith.isClosed(), `pages ${pagesBefore}->${ctx.pages().length}, dialogs ${dialogs}`);
const name2 = (await zenith.getByTestId('toolbar-auto-name').textContent().catch(() => '')) ?? '';
check('the reused window shows the auto that was asked for', /new-auto/.test(name2), name2.trim());
await zenith.screenshot({ path: join(out, '06-zenith-reopened.png') });

// 5) Play it in AUTO, then a solo practice: the HUD names the auto
await page.getByRole('button', { name: 'On', exact: true }).last().click();
await page.waitForTimeout(500);
const startNote = (await page.locator('.ds-hint').allTextContents()).find((t) => /plays in AUTO, so the robot starts/.test(t));
check('Start position says the auto decides the start', !!startNote, startNote ?? '');
await page.screenshot({ path: join(out, '07-dsim-play-in-auto.png') });


// 6) --pedro: a Pedro Pathing file imported in Zenith, saved to DSIM, run headless, played in AUTO
let pedroPlayed = false;
if (withPedro) {
  const fixture = resolve(here, 'smoke-biobuzz', 'fixtures', 'zenith', 'pedro', 'south-wall-run.pp');
  const pp = JSON.parse(readFileSync(fixture, 'utf8'));
  const lastLine = pp.lines[pp.lines.length - 1];
  // Zenith's Pedro frame for BIOBUZZ: a translation by half the visualizer's 141.5 in field
  const want = { x: lastLine.endPoint.x - 70.75, y: lastLine.endPoint.y - 70.75 };
  await zenith.bringToFront();
  await zenith.keyboard.press('Control+k');
  await zenith.getByTestId('palette-input').fill('Import from another planner');
  const chooser = zenith.waitForEvent('filechooser');
  await zenith.getByTestId('palette-item-project.import').click();
  await (await chooser).setFiles(fixture);
  // the open auto is saved, so Zenith normally does not ask; if it does, replace it
  const discard = zenith.getByTestId('unsaved-discard');
  if (await discard.isVisible({ timeout: 1500 }).catch(() => false)) await discard.click();
  await zenith.waitForTimeout(1500);
  await zenith.screenshot({ path: join(out, '08-zenith-pedro-imported.png') });
  const pedroName = (await zenith.getByTestId('toolbar-auto-name').textContent().catch(() => '')) ?? '';
  check('Zenith imported the Pedro file as a new auto', /south-wall-run/.test(pedroName), pedroName.trim());
  const notice = (await zenith.getByTestId('import-notice').textContent().catch(() => '')) ?? '';
  check('Zenith’s import notice names the file', /south-wall-run\.auto\.json/.test(notice), notice.trim().slice(0, 160));
  await zenith.keyboard.press('Control+s');
  await page.waitForTimeout(2500);
  const pedroStatus = (await zenith.getByTestId('status').textContent().catch(() => '')) ?? '';
  check('Zenith reports the Pedro auto saved to DSIM', /Saved/.test(pedroStatus) && !/did not|could not|needs an update/i.test(pedroStatus), pedroStatus.trim().slice(0, 160));
  await page.bringToFront();
  await page.waitForTimeout(800);
  const lib2 = JSON.parse((await page.evaluate(() => localStorage.getItem('decodesim.zenithAutos.v1'))) ?? 'null');
  const pe = (lib2?.biobuzz?.entries ?? []).find((e) => e.name === 'south-wall-run');
  check('the Pedro auto is in DSIM’s library', !!pe, (lib2?.biobuzz?.entries ?? []).map((e) => e.name).join(', '));
  if (pe) {
    const pa = JSON.parse(pe.auto);
    check('it is format 4 with the file’s own start, 3 steps and no commands', pa.formatVersion === 4 && pa.steps.length === 3 && pa.steps.every((st) => st.kind !== 'command') && Math.abs(pa.start.pose.xIn + 50.75) < 0.01 && Math.abs(pa.start.pose.yIn + 58.75) < 0.01, JSON.stringify({ n: pa.steps.length, start: pa.start.pose }).slice(0, 200));
    // the saved text, run headless through DSIM's own loader and seat (the command a robot repository's zenith.json uses)
    const file = join(out, 'pedro-saved.auto.json');
    writeFileSync(file, pe.auto);
    const tracePath = join(out, 'pedro-saved.trace.json');
    let ran = '';
    try {
      execFileSync(process.execPath, [join(here, '..', 'node_modules', 'tsx', 'dist', 'cli.mjs'), join(here, 'zenith-sim.ts'), file, '--out', tracePath], { stdio: 'pipe' });
      ran = 'done';
    } catch (err) {
      ran = `exit ${err.status}: ${String(err.stderr).trim().slice(0, 160)}`;
    }
    check('the headless run finishes the Pedro auto inside AUTO', ran === 'done', ran);
    if (ran === 'done') {
      const poses = JSON.parse(readFileSync(tracePath, 'utf8')).poses;
      const last = poses[poses.length - 1];
      const err = Math.hypot(last[1] - want.x, last[2] - want.y);
      check('the robot ends within 2 in of the file’s last point', err < 2, `${err.toFixed(2)} in from (${want.x}, ${want.y}); ended (${last[1].toFixed(2)}, ${last[2].toFixed(2)})`);
    }
  }
  pedroPlayed = !!pe;
  await page.screenshot({ path: join(out, '09-dsim-after-pedro.png') });
}

await zenith.close();
await page.waitForTimeout(1500);
const after = await page.locator('.ds-hint, .ds-form-err').allTextContents();
check('closing Zenith drops DSIM’s “open in another window” line', !after.some((t) => /Zenith is open in another window/.test(t)), after.join(' | ').slice(0, 200));


// 7) --pedro: the Pedro auto seated in a solo practice: the HUD names its steps, then says AUTO DONE
if (pedroPlayed) {
  await page.getByRole('button', { name: /south-wall-run/ }).first().click();
  const on = page.getByRole('button', { name: 'On', exact: true }).last();
  if ((await on.getAttribute('aria-pressed')) !== 'true') await on.click();
  const rows = await page.locator('.ds-opt-slot .od').allTextContents();
  check('the Pedro auto is the one that plays in AUTO', rows.some((t) => /Plays in AUTO/.test(t)) && (await page.getByRole('button', { name: /south-wall-run/ }).first().getAttribute('aria-pressed')) === 'true', rows.join(' | '));
  await page.getByRole('button', { name: /Start solo practice/ }).click();
  const pre = page.locator('.pre-card');
  await pre.waitFor({ timeout: 30000 });
  const preText = (await pre.textContent()) ?? '';
  check('the pre-match card names the Pedro auto', /AUTO\s*south-wall-run/i.test(preText), preText.trim().slice(0, 160));
  await page.screenshot({ path: join(out, '10-dsim-pre-match.png') });
  await page.keyboard.press('Enter');
  const seen = new Set();
  let done = false;
  for (let i = 0; i < 160 && !done; i++) {
    const body = (await page.locator('body').innerText()).toUpperCase();
    for (const step of ['RUNONE', 'WAIT1', 'RUNTWO']) if (body.includes(`AUTO · ${step}`)) seen.add(step);
    if (body.includes('AUTO DONE')) done = true;
    else await page.waitForTimeout(250);
  }
  await page.screenshot({ path: join(out, '11-dsim-solo-auto.png') });
  check('in solo AUTO the HUD follows the Pedro steps and ends AUTO DONE', done && seen.has('RUNONE') && seen.has('RUNTWO'), `${[...seen].join(' > ')}${done ? ' > AUTO DONE' : ' (never done)'}`);
}

await browser.close();
const failed = results.filter((r) => !r.ok).length;
console.log(`${results.length} checks, ${failed} failed`);
process.exit(failed ? 1 : 0);

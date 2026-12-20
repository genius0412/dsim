/* ONE REAL ROBOT STEP THROUGH THE REAL EDITOR, FIELD-TEST STYLE (a measurement, not a test).
 * One OFFSCREEN, MUTED Electron window on an in-memory partition, against an alpha-channel dev server:
 *
 *   VITE_APP_CHANNEL=alpha npx vite --config scripts/vite.window.config.ts --port 5194 --strictPort
 *   env -u ELECTRON_RUN_AS_NODE npx electron scripts/cadfieldprobe.cjs --file <abs path .step|.zip> --out <dir>
 *       [--port 5194] [--game biobuzz] [--details Light,Full] [--gpu] [--phases import,drive,stress]
 *
 * The file is handed to the drop box's <input type=file> through the debugger (DOM.setFileInputFiles), so
 * the page never holds its bytes. Phases:
 *   (flag --fixFloating: a Review blocked by floating parts is retried once after the Model step's Delete for them)
 *   import  per Detail: the drop (timeline, renderer/main/all-process peaks), the Model step's facts and
 *           every line it says, pictures (3/4, Top, Front, Side, Collision shape), each step's text and
 *           picture, Review's items, Save, the library record (descriptor, setup, stored mesh, top PNG,
 *           written to <out>), Export file (the share file) and the share file added back (the record and
 *           stored mesh compared before/after)
 *   drive   per saved robot: re-open, Review, Test drive in 2D, then 3D (needs --gpu): the mesh slots, the
 *           robot pose before/after a forward key, frame times, console errors, pictures
 *   stress  Back in the middle of a read (workers, memory, Resume card), Replace mid-edit, Detail changed on
 *           Review, a reload mid-edit and Resume, re-open, Duplicate, Delete
 * Writes <out>/results.json and <out>/*.png. Never shown, never audible.
 */
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const argOf = (n, f) => { const i = process.argv.indexOf(`--${n}`); return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : f; };
const flag = (n) => process.argv.includes(`--${n}`);
const BASE = `http://localhost:${argOf('port', '5194')}`;
const FILE = path.resolve(argOf('file', ''));
const OUT = path.resolve(argOf('out', 'scratch/cadfield'));
const GAME = argOf('game', 'biobuzz');
// `--camera chase`: the drive's camera (the player's own setting, `decodesim.camera`)
const CAMERA = argOf('camera', '');
const DETAILS = argOf('details', 'Light,Full').split(',').filter(Boolean);
const PHASES = argOf('phases', 'import,drive').split(',').filter(Boolean);
const GPU = flag('gpu');
// `--fixFloating`: when Review is blocked and the Model step offers to delete the parts that float apart, click that once,
// read Review again and carry on to Save when it is then enabled
const FIX_FLOATING = flag('fixFloating');
const TAG = argOf('tag', 'r');
// `--launcher "Single turret,Double turret"`: before Review, pick each launcher in turn in Mechanisms and read the
// Moving parts rows after each (the turret rows are searched again on a switch between the two)
const LAUNCHERS = argOf('launcher', '').split(',').filter(Boolean);
// `--effects standard`: the drive's graphics stay Low but with this effects level (Low's `minimal` turns
// no wheel), so a 3D drive can show the import's wheels turning
const EFFECTS = argOf('effects', '');
const GFX = JSON.stringify(EFFECTS ? { preset: 'custom', tier: 'low', settings: { effects: EFFECTS } } : { preset: 'low', tier: 'low' });
fs.mkdirSync(OUT, { recursive: true });
if (!GPU) app.disableHardwareAcceleration();
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
app.commandLine.appendSwitch('js-flags', '--expose-gc');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// a hung window can keep process.exit from returning: app.exit first, then a hard exit on a timer
setTimeout(() => { console.log('WATCHDOG'); dump(); setTimeout(() => process.exit(2), 3000); try { app.exit(2); } catch {} process.exit(2); }, Number(argOf('watchdog', '7200')) * 1000);
app.on('window-all-closed', () => {});

const results = { file: path.basename(FILE), bytes: fs.existsSync(FILE) ? fs.statSync(FILE).size : 0, gpu: GPU, game: GAME, details: [], drives: [], stress: [], console: [] };
function dump() { try { fs.writeFileSync(path.join(OUT, `${TAG}-results.json`), JSON.stringify(results, null, 1)); } catch {} }
const log = (...a) => {
  const line = a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' ');
  console.log(line);
  try { fs.appendFileSync(path.join(OUT, `${TAG}-progress.log`), `${new Date().toISOString().slice(11, 19)} ${line}\n`); } catch {}
};

const OBSERVE = `window.__lt = []; window.__ft = null;
try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lt.push({ t: e.startTime, d: e.duration }); }).observe({ type: 'longtask' }); } catch {}
(() => { const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) => raf((t) => { if (!window.__ft) return cb(t); const t0 = performance.now(); try { cb(t); } finally { const d = performance.now() - t0; const f = window.__ft; const last = f[f.length - 1]; if (last && last.t === t) last.d += d; else f.push({ t, d }); } });
  const W = window.Worker; window.__workers = [];
  window.Worker = function (u, o) { const w = new W(u, o); const rec = { url: String(u).split('/').pop().split('?')[0], alive: true }; window.__workers.push(rec); const t = w.terminate.bind(w); w.terminate = () => { rec.alive = false; t(); }; return w; };
  window.Worker.prototype = W.prototype;
})();`;

app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 1600, height: 1000, show: false, useContentSize: true, webPreferences: { backgroundThrottling: false, offscreen: true, partition: `cadfield-${Date.now()}` } });
  win.webContents.setAudioMuted(true);
  const downloads = [];
  win.webContents.session.on('will-download', (_e, item) => {
    const to = path.join(OUT, `${TAG}-dl-${downloads.length}-${item.getFilename()}`);
    item.setSavePath(to);
    item.once('done', (_ev, state) => downloads.push({ to, state, bytes: item.getReceivedBytes() }));
  });
  win.webContents.on('console-message', (e) => {
    const lvl = e.level;
    const m = String(e.message ?? '');
    if (lvl === 'error' || lvl === 'warning' || lvl === 3 || lvl === 2) { if (results.console.length < 300) results.console.push(`${lvl}: ${m.slice(0, 300)}`); }
  });
  win.webContents.on('render-process-gone', (_e, d) => { results.console.push(`RENDER GONE: ${JSON.stringify(d)}`); log('RENDER GONE', d); });
  // a page first: Page.enable on a window that never loaded one does not answer
  await win.loadURL(BASE + '/');
  log('first page loaded');
  const dbg = win.webContents.debugger;
  dbg.attach('1.3');
  await dbg.sendCommand('Page.enable');
  await dbg.sendCommand('Page.addScriptToEvaluateOnNewDocument', { source: OBSERVE });
  const js = (s) => win.webContents.executeJavaScript(s);
  const until = (cond, ms = 30000) => js(`(async () => { const t0 = performance.now(); while (true) { let ok = false; try { ok = !!(${cond}); } catch {} if (ok) return true; if (performance.now() - t0 > ${ms}) return false; await new Promise((r) => setTimeout(r, 100)); } })()`);
  let shotN = 0;
  const shot = async (what) => {
    await sleep(400);
    const img = await win.webContents.capturePage();
    const p = path.join(OUT, `${TAG}-${String(++shotN).padStart(2, '0')}-${what}.png`);
    fs.writeFileSync(p, img.toPNG());
    return path.basename(p);
  };
  // the moving-parts search runs after the model is shown; the size and Review settle only when it is done. Settled =
  // Save is enabled, or Save's reason reads "Fix the checks above first."; while it is disabled with no reason or the
  // reason says to wait for the moving parts, keep waiting
  const SETTLED = `(() => { const b = document.getElementById('ri-save-head'); return !!b && (!b.disabled || /Fix the checks/.test(b.title ?? '')); })()`;
  const waitFinding = async (what) => {
    const done = await until(SETTLED, 600000);
    if (!done) log(`TIMEOUT: Save never settled after 600 s (${what}): ${await js(`document.getElementById('ri-save-head')?.title ?? null`)}`);
    return done;
  };
  const click = async (sel, text, exact = false) => {
    const r = await js(`(() => { const b = [...document.querySelectorAll(${JSON.stringify(sel)})].find((x) => ${text == null ? 'true' : exact ? `x.textContent.trim() === ${JSON.stringify(text)}` : `x.textContent.trim().startsWith(${JSON.stringify(text)})`}); if (!b) return 'missing'; if (b.disabled) return 'disabled'; b.click(); return 'ok'; })()`);
    await sleep(200);
    return r;
  };
  const setInputFile = async (sel, file) => {
    const { root } = await dbg.sendCommand('DOM.getDocument', { depth: 0 });
    const { nodeId } = await dbg.sendCommand('DOM.querySelector', { nodeId: root.nodeId, selector: sel });
    if (!nodeId) return false;
    await dbg.sendCommand('DOM.setFileInputFiles', { files: [file], nodeId });
    return true;
  };
  // memory: the renderer (the import's workers are its threads), the main process, and every process
  const pid = () => win.webContents.getOSProcessId();
  let peaks = null;
  setInterval(() => {
    if (!peaks) return;
    const ms = app.getAppMetrics();
    const r = ms.find((x) => x.pid === pid());
    if (r) peaks.renderer = Math.max(peaks.renderer, r.memory.workingSetSize / 1024);
    const b = ms.find((x) => x.type === 'Browser');
    if (b) peaks.main = Math.max(peaks.main, b.memory.workingSetSize / 1024);
    peaks.gpu = Math.max(peaks.gpu, ms.filter((x) => x.type === 'GPU').reduce((s, x) => s + x.memory.workingSetSize / 1024, 0));
    peaks.all = Math.max(peaks.all, ms.reduce((s, x) => s + x.memory.workingSetSize / 1024, 0));
  }, 100);
  const memNow = () => { const ms = app.getAppMetrics(); return { renderer: Math.round((ms.find((x) => x.pid === pid())?.memory.workingSetSize ?? 0) / 1024), all: Math.round(ms.reduce((s, x) => s + x.memory.workingSetSize / 1024, 0)) }; };
  const startPeaks = () => { peaks = { renderer: 0, main: 0, gpu: 0, all: 0 }; };
  const stopPeaks = () => { const p = peaks; peaks = null; return Object.fromEntries(Object.entries(p).map(([k, v]) => [k + 'PeakMB', Math.round(v)])); };
  const longTasks = async (since) => {
    const lt = await js(`JSON.stringify((window.__lt || []).map((x) => ({ t: x.t - (${since}), d: x.d })))`).then(JSON.parse);
    const t = lt.filter((x) => x.t >= -5);
    return { longTasks: t.length, longestMs: Math.round(t.reduce((m, x) => Math.max(m, x.d), 0)), blockedMs: Math.round(t.reduce((s, x) => s + x.d, 0)) };
  };
  const lib = (what) => js(`new Promise((res) => { const q = indexedDB.open('decodesim.robots'); q.onerror = () => res('[]'); q.onsuccess = () => { const db = q.result;
    if (!db.objectStoreNames.contains(${JSON.stringify(what)})) { db.close(); return res('[]'); }
    const all = db.transaction(${JSON.stringify(what)}, 'readonly').objectStore(${JSON.stringify(what)}).getAll();
    all.onsuccess = () => { db.close(); res(JSON.stringify(all.result.map((r) => (${what === 'robots' ? `{ id: r.id, name: r.spec && r.spec.name, imported: r.spec && r.spec.imported, setup: r.setup, source: r.source, updated: r.updated, mech: r.spec && (r.spec.bbMech ?? null) }` : `{ key: r.key ?? r.id ?? null, keys: Object.keys(r) }`})))); }; all.onerror = () => res('[]'); }; })`).then(JSON.parse);
  const fileOf = (key) => js(`new Promise((res) => { const q = indexedDB.open('decodesim.robots'); q.onsuccess = () => { const g = q.result.transaction('files', 'readonly').objectStore('files').get(${JSON.stringify(key)}); g.onsuccess = async () => { if (!g.result) return res(''); const u8 = new Uint8Array(await g.result.arrayBuffer()); let s = ''; for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode(...u8.subarray(i, i + 8192)); res(btoa(s)); }; g.onerror = () => res(''); }; q.onerror = () => res(''); })`);
  const bodyText = (sel = '.ds-import, main, body') => js(`(document.querySelector(${JSON.stringify(sel)})?.innerText ?? '').replace(/[ \\t]+/g, ' ').slice(0, 6000)`);
  const panelTitle = () => js(`document.querySelector('.ds-import-body .ds-panel-title')?.textContent?.trim() ?? ''`);
  const workersAlive = () => js(`(window.__workers || []).filter((w) => w.alive).map((w) => w.url)`);
  const freshDevice = async () => {
    await win.loadURL(BASE + '/');
    await js(`localStorage.clear(); sessionStorage.clear(); localStorage.setItem('decodesim.theme', 'dark'); localStorage.setItem('decodesim.graphics', JSON.stringify({ preset: 'low', tier: 'low' })); localStorage.setItem('decodesim.view.v2', '2d');
      new Promise((r) => { const q = indexedDB.deleteDatabase('decodesim.robots'); q.onsuccess = q.onerror = q.onblocked = () => r(1); })`);
  };
  const DROP = '.ds-import-drop input[type=file]';
  const modelReady = `(document.querySelector('.ds-import-filerow') && document.querySelector('.ds-import-canvas-host canvas'))`;
  const saveReady = `(document.getElementById('ri-save-head') && !document.getElementById('ri-save-head').disabled)`;

  /** open the importer empty, pick Detail, hand the file; returns once the model is shown or an error is */
  const dropFile = async (detail, file = FILE) => {
    log(`drop: loading the importer (${detail})`);
    await win.loadURL(`${BASE}/${GAME}/configure/robot/import`);
    const there = await until(`document.querySelector('${DROP}')`, 60000);
    log(`drop: drop box ${there}, path ${await js('location.pathname')}`);
    if (!there) await shot('no-dropbox');
    await sleep(800);
    if (detail) log(`drop: detail click ${await click('.ds-import-before .ds-opt', detail)}`);
    await js(`window.__lt.length = 0; window.__tl = []; (() => { const t0 = performance.now(); window.__t0 = t0;
      const seen = (s) => { const last = window.__tl[window.__tl.length - 1]; if (!last || last.s !== s) window.__tl.push({ t: Math.round(performance.now() - t0), s }); };
      new MutationObserver(() => { const od = document.querySelector('.ds-import-drop .od'); const pt = document.querySelector('.ds-import-body .ds-panel-title'); if (od) seen(od.textContent); else if (pt) seen('title: ' + pt.textContent); }).observe(document.body, { subtree: true, childList: true, characterData: true }); })()`);
    startPeaks();
    const mem0 = memNow();
    const t0 = Date.now();
    log(`drop: setInputFile ${await setInputFile(DROP, file)}`);
    // a staged file waits for Start import
    await sleep(600);
    log(`drop: after set: ${(await bodyText('.ds-import-body')).slice(0, 200).replace(/\n/g, ' / ')}`);
    if (await js(`!!document.getElementById('ri-start')`)) await click('#ri-start', null);
    const shown = await until(`${modelReady} || document.querySelector('.ds-import-drop [role=alert]') || document.querySelector('.ds-import-drop .od.err')`, 3600000);
    const tModel = (Date.now() - t0) / 1000;
    const ok = await js(`!!document.querySelector('.ds-import-filerow')`);
    let tSave = null;
    const findingDone = ok ? await waitFinding('after the drop') : null;
    // a blocked Review never enables Save: stop waiting when the Save button says so
    const saveBlocked = `(document.getElementById('ri-save-head')?.disabled && /Fix the checks/.test(document.getElementById('ri-save-head')?.title ?? ''))`;
    if (ok) { if (await until(`${saveReady} || ${saveBlocked}`, 900000) && (await js(saveReady))) tSave = (Date.now() - t0) / 1000; }
    await sleep(1500);
    const mem = stopPeaks();
    const tl = (await js(`JSON.stringify(window.__tl)`).then(JSON.parse)).map((p) => ({ t: p.t, s: p.s.replace(/\d+(\.\d+)?%/, '').replace(/about \d+ (min|s)( left)?/, 'about N left').trim() }));
    const thin = [];
    for (const p of tl) if (!thin.length || thin[thin.length - 1].s !== p.s) thin.push(p);
    return { ok, shown, findingDone, toModelS: +tModel.toFixed(1), toSaveReadyS: tSave && +tSave.toFixed(1), memBefore: mem0, ...mem, ...(await longTasks('window.__t0')), timeline: thin.slice(0, 40).map((p) => `${(p.t / 1000).toFixed(1)}s ${p.s.slice(0, 120)}`), error: ok ? null : await js(`(document.querySelector('.ds-import-drop')?.innerText ?? '').replace(/\\s+/g, ' ')`) };
  };

  const modelFacts = async () => js(`({
    facts: [...document.querySelectorAll('.ds-facts dt')].map((d) => d.textContent.trim() + ': ' + (d.nextElementSibling?.textContent.trim() ?? '')),
    file: document.querySelector('.ds-import-filerow')?.innerText.replace(/\\s+/g, ' '),
    units: document.querySelector('#ri-units select')?.value, up: document.querySelector('#ri-up select')?.value,
    front: document.querySelector('#ri-front')?.innerText.replace(/\\s+/g, ' ').slice(0, 300),
    wheels: document.querySelector('#ri-wheels')?.innerText.replace(/\\s+/g, ' ').slice(0, 600),
    parts: document.querySelector('#ri-parts')?.innerText.replace(/\\s+/g, ' ').slice(0, 400),
    detail: (document.querySelector('#ri-detail .ds-opt.on .ot')?.textContent ?? document.querySelector('#ri-detail .ds-opt.on')?.textContent ?? '').trim(),
    hints: [...document.querySelectorAll('.ds-import-body .ds-hint, .ds-import-body [role=alert], .ds-import-body .ds-note')].map((h) => h.textContent.replace(/\\s+/g, ' ').trim()).filter(Boolean).slice(0, 20),
    title: document.querySelector('.ds-import-body .ds-panel-title')?.textContent?.trim(),
  })`);
  const cams = async (p) => {
    const out = {};
    for (const v of ['Top', 'Front', 'Side', '3/4']) { if ((await click('.ds-import-preview-tools .ds-seg', v, true)) === 'ok') { await sleep(900); out[v] = await shot(`${p}-cam-${v.replace('/', '')}`); } }
    if ((await click('.ds-import-preview-tools .ds-seg', 'Collision shape', true)) === 'ok') {
      await click('.ds-import-preview-tools .ds-seg', 'Top', true); await sleep(900); out.collisionTop = await shot(`${p}-collision-top`);
      await click('.ds-import-preview-tools .ds-seg', '3/4', true); await sleep(900); out.collision34 = await shot(`${p}-collision-34`);
      await click('.ds-import-preview-tools .ds-seg', 'Collision shape', true);
    }
    return out;
  };
  const steps = ['Drivetrain', 'Mechanisms', 'Moving parts', 'Review'];
  const walkSteps = async (p) => {
    const seen = [];
    for (let i = 0; i < steps.length; i++) {
      const r = await click('.ds-import-tabs .ds-tab, .ds-import-steps .ds-tab', steps[i], false);
      if (r !== 'ok') await js(`document.querySelectorAll('.ds-import-steps .ds-tab')[${i + 1}]?.click()`);
      await sleep(1500);
      if (steps[i] === 'Review') await until(`!/Preparing|Measuring|Looking/.test(document.querySelector('.ds-import-body .ds-panel-title')?.textContent ?? '')`, 300000);
      await sleep(800);
      seen.push({ step: steps[i], title: await panelTitle(), text: (await bodyText('.ds-import-body')).slice(0, 1500), shot: await shot(`${p}-step-${steps[i].replace(/ /g, '')}`) });
    }
    return seen;
  };

  const imported = [];
  if (PHASES.includes('import')) {
    log(`start: ${FILE} → ${OUT}, details ${DETAILS}, gpu ${GPU}`);
    await freshDevice();
    log('fresh device');
    for (const detail of DETAILS) {
      const d = { detail };
      results.details.push(d);
      const p = `${detail.toLowerCase()}`;
      log(`\n== import at ${detail}`);
      d.drop = await dropFile(detail);
      log(JSON.stringify(d.drop));
      dump();
      if (!d.drop.ok) { d.dropShot = await shot(`${p}-error`); continue; }
      d.findingBeforeModel = await waitFinding('before the Model step is read');
      d.model = await modelFacts();
      d.modelText = (await bodyText('.ds-import-body')).slice(0, 3000);
      log(JSON.stringify(d.model));
      d.modelShot = await shot(`${p}-model`);
      d.cams = await cams(p);
      d.steps = await walkSteps(p);
      if (LAUNCHERS.length) {
        const rowsNow = () => js(`[...document.querySelectorAll('.ds-import-body')].map((b) => b.innerText).join('\\n').split('\\n').map((l) => l.trim()).filter((l) => /^(Turret|Flywheel)( \\d+)?$/.test(l))`);
        const tab = async (name, i) => { if ((await click('.ds-import-tabs .ds-tab, .ds-import-steps .ds-tab', name, false)) !== 'ok') await js(`document.querySelectorAll('.ds-import-steps .ds-tab')[${i}]?.click()`); await sleep(1500); };
        await tab('Moving parts', 3);
        d.launcherSwitch = [{ launcher: 'as read', rows: await rowsNow() }];
        for (const [k, label] of LAUNCHERS.entries()) {
          await tab('Mechanisms', 2);
          const r = await click('.ds-import-body button, .ds-import-body [role=radio], .ds-import-body .ds-opt', label, false);
          await sleep(2500);
          await waitFinding(`after the launcher switch to ${label}`);
          await tab('Moving parts', 3);
          d.launcherSwitch.push({ launcher: label, click: r, rows: await rowsNow(), shot: await shot(`${p}-launcher-${k}`) });
          log('launcher switch', JSON.stringify(d.launcherSwitch[d.launcherSwitch.length - 1]));
        }
        await tab('Review', 4);
        await until(`!/Preparing|Measuring|Looking/.test(document.querySelector('.ds-import-body .ds-panel-title')?.textContent ?? '')`, 300000);
        await sleep(800);
      }
      d.review = await js(`({ title: document.querySelector('.ds-import-body .ds-panel-title')?.textContent?.trim(), items: [...document.querySelectorAll('.ds-import-checks li')].map((l) => l.className + ': ' + l.textContent.replace(/\\s+/g, ' ').trim()), save: (() => { const b = [...document.querySelectorAll('.ds-import-foot .ds-btn')].find((x) => /^Save/.test(x.textContent.trim())); return b ? { disabled: b.disabled, title: b.title } : null; })() })`);
      log('review', JSON.stringify(d.review));
      dump();
      if (d.review.save && d.review.save.disabled) {
        // blocked: every Review line is in d.review.items; the run ends here unless --fixFloating finds its control
        d.blocked = { title: d.review.title, items: d.review.items, size: (d.model.facts || [])[0] };
        log('review blocked', JSON.stringify(d.blocked));
        if (FIX_FLOATING) {
          d.fixFloating = { control: false };
          if ((await click('.ds-import-steps .ds-tab', 'Model', false)) !== 'ok') await js(`document.querySelectorAll('.ds-import-steps .ds-tab')[0]?.click()`);
          await sleep(1500);
          const had = await js(`(() => { const b = [...document.querySelectorAll('#ri-parts .ds-btn')].find((x) => x.textContent.trim() === 'Delete'); return b ? b.closest('#ri-parts').querySelector('.ds-hint[role=status]')?.textContent.replace(/\\s+/g, ' ').trim() ?? '' : null; })()`);
          if (had == null) log('fixFloating: no Delete control for floating parts in the Model step');
          else {
            d.fixFloating = { control: true, offer: had, before: d.review.items };
            d.fixFloating.click = await click('#ri-parts .ds-btn', 'Delete', true);
            await sleep(3000);
            await until(`!/Preparing|Measuring|Looking/.test(document.querySelector('.ds-import-body .ds-panel-title')?.textContent ?? '')`, 300000);
            await until(`!/Fix the checks/.test(document.getElementById('ri-save-head')?.title ?? '')`, 20000);
            d.findingAfterFix = await waitFinding('after the floating parts were deleted');
            d.model = await modelFacts();
            d.modelText = (await bodyText('.ds-import-body')).slice(0, 3000);
            d.steps = await walkSteps(p + '-fixed');
            d.review = await js(`({ title: document.querySelector('.ds-import-body .ds-panel-title')?.textContent?.trim(), items: [...document.querySelectorAll('.ds-import-checks li')].map((l) => l.className + ': ' + l.textContent.replace(/\\s+/g, ' ').trim()), save: (() => { const b = [...document.querySelectorAll('.ds-import-foot .ds-btn')].find((x) => /^Save/.test(x.textContent.trim())); return b ? { disabled: b.disabled, title: b.title } : null; })() })`);
            log('review after fixFloating', JSON.stringify(d.review));
            dump();
          }
        }
      }
      if (d.review.save && !d.review.save.disabled) {
        const before = new Set((await lib('robots')).map((x) => x.id));
        await js(`window.__lt.length = 0; window.__t3 = performance.now()`);
        startPeaks();
        const ts = Date.now();
        await click('.ds-import-foot .ds-btn.primary', 'Save');
        const left = await until(`!location.pathname.includes('/import')`, 900000);
        d.save = { left, s: +((Date.now() - ts) / 1000).toFixed(1), ...(await longTasks('window.__t3')) };
        await sleep(1500);
        Object.assign(d.save, stopPeaks());
        const rec = (await lib('robots')).find((x) => !before.has(x.id));
        if (rec) {
          fs.writeFileSync(path.join(OUT, `${TAG}-${p}-record.json`), JSON.stringify(rec, null, 1));
          fs.writeFileSync(path.join(OUT, `${TAG}-${p}-imported.json`), JSON.stringify(rec.imported, null, 1));
          const xs = rec.imported.hull.map((q) => q.x), ys = rec.imported.hull.map((q) => q.y);
          d.saved = { id: rec.id, name: rec.name, footprint: [+(Math.max(...xs) - Math.min(...xs)).toFixed(2), +(Math.max(...ys) - Math.min(...ys)).toFixed(2)], heightIn: rec.imported.heightIn, wheels: rec.imported.wheels, hullN: rec.imported.hull.length, bands: (rec.imported.bands || []).length, triBudget: rec.setup?.triBudget, motion: (rec.setup?.motion ?? []).map((g) => `${g.role}${g.corner ?? ''}x${g.bodies?.length}`), mech: rec.mech, source: rec.source, descriptorBytes: JSON.stringify(rec.imported).length };
          for (const kind of ['mesh', 'top', 'thumb']) {
            const b64 = await fileOf(`${rec.id}:${kind}`);
            if (!b64) continue;
            const buf = Buffer.from(b64, 'base64');
            const f = path.join(OUT, `${TAG}-${p}-stored-${kind}.${kind === 'mesh' ? 'glb' : 'png'}`);
            fs.writeFileSync(f, buf);
            d.saved[`${kind}Bytes`] = buf.length;
            d.saved[`${kind}Sha`] = crypto.createHash('sha256').update(buf).digest('hex').slice(0, 12);
          }
          imported.push({ rec, p });
        }
        log('saved', JSON.stringify(d.save), JSON.stringify(d.saved));
        d.robotPage = await shot(`${p}-robot-page`);
        // Export file, then the share file added back
        if (rec) {
          const n0 = downloads.length;
          let ex = 'missing';
          for (let t = 0; t < 60 && ex !== 'ok'; t++) { ex = await click('.ds-panel .ds-btn', 'Export file', true); if (ex !== 'ok') await sleep(500); }
          const te = Date.now();
          for (let i = 0; i < 1200 && downloads.length === n0; i++) await sleep(100);
          const dl = downloads[downloads.length - 1];
          d.export = { click: ex, s: +((Date.now() - te) / 1000).toFixed(1), ...(downloads.length > n0 ? { file: path.basename(dl.to), state: dl.state, bytes: dl.bytes, sha: crypto.createHash('sha256').update(fs.readFileSync(dl.to)).digest('hex').slice(0, 12) } : { file: null }) };
          log('export', JSON.stringify(d.export));
          if (downloads.length > n0 && dl.state === 'completed') {
            const recBefore = (await lib('robots')).find((x) => x.id === rec.id);
            const meshBefore = await fileOf(`${rec.id}:mesh`);
            await win.loadURL(`${BASE}/${GAME}/configure/robot/import`);
            await until(`document.querySelector('${DROP}')`, 30000);
            await sleep(600);
            const ta = Date.now();
            await setInputFile(DROP, dl.to);
            await sleep(800);
            if (await js(`!!document.getElementById('ri-start')`)) await click('#ri-start', null);
            const landed = await until(`location.pathname.endsWith('/configure/robot') || document.querySelector('.ds-import-drop [role=alert]') || document.querySelector('.ds-modal')`, 300000);
            await sleep(1500);
            const after = await lib('robots');
            const same = after.find((x) => x.id === rec.id);
            const meshAfter = same ? await fileOf(`${rec.id}:mesh`) : '';
            d.reimport = { landed, s: +((Date.now() - ta) / 1000).toFixed(1), path: await js('location.pathname'), modal: await js(`document.querySelector('.ds-modal')?.innerText ?? null`), alert: await js(`document.querySelector('.ds-import-drop [role=alert]')?.innerText ?? null`), records: after.length, sameIdKept: !!same, descriptorIdentical: !!same && JSON.stringify(same.imported) === JSON.stringify(recBefore.imported), setupIdentical: !!same && JSON.stringify(same.setup) === JSON.stringify(recBefore.setup), meshIdentical: !!same && meshAfter === meshBefore, meshBytesBefore: meshBefore.length * 0.75 | 0, meshBytesAfter: meshAfter.length * 0.75 | 0 };
            if (same) {
              const a = recBefore.setup ?? {}, b = same.setup ?? {};
              d.reimport.setupKeysChanged = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k])).map((k) => `${k}: ${JSON.stringify(a[k] ?? null).slice(0, 80)} → ${JSON.stringify(b[k] ?? null).slice(0, 80)}`);
              fs.writeFileSync(path.join(OUT, `${TAG}-${p}-record-after-share.json`), JSON.stringify(same, null, 1));
            }
            log('reimport', JSON.stringify(d.reimport));
            d.reimportShot = await shot(`${p}-share-readded`);
          }
        }
      } else {
        d.blockedShot = await shot(`${p}-review-blocked`);
      }
      dump();
    }
  }

  // `--phases edit,drive,flipback` (2026-12-20, the hand editor's Phase 1): the Moving parts step through its real
  // controls, on a DEV server (the editor and the preview publish `__dsimImportProbe` / `__dsimPreviewProbe` only
  // there). Flags: `--uiChecks` the Add menu by keyboard, the groups folding, a part clicked in 3D opening its row
  // and a Tab walk at 720x900; `--shots <dir>` pictures at 1440x900 and 1280x680 in both themes with a row and the
  // Add menu open, and at 720x900; `--flip <n>` Flip the n-th Shot (0-based) on a duplicate of the robot as read,
  // opened by clicking its turret in 3D; `--rampRedo` remove the found ramp row and the ramp intake on another
  // duplicate, then add the ramp back by Add, picks (hiding what is in the way), Pick hinge pin and travel;
  // `--twin <n>` Flip the n-th Shot, switch Double -> Single -> Double turret and Find moving parts, then Undo each
  // step; `--fixedShot` Flip a fixed launcher's Shot on a duplicate; `--typed` numbers typed into the fields are
  // stored as typed, and Show all hands focus to Hide parts. `--drive a,b` drives only those robots. Each
  // saved robot is driven by the drive phase; `flipback` then Flips the shot back and compares.
  const EP = `window.__dsimImportProbe`;
  const PP = `document.querySelector('.ds-import-canvas-host canvas')?.__dsimPreviewProbe`;
  const tabTo = async (name, i) => { if ((await click('.ds-import-steps .ds-tab', name, false)) !== 'ok') await js(`document.querySelectorAll('.ds-import-steps .ds-tab')[${i}]?.click()`); await sleep(1200); };
  const rowsOf = () => js(`JSON.parse(JSON.stringify(${EP}?.doc?.setup?.motion ?? null))`);
  const shotsOf = () => js(`JSON.parse(JSON.stringify(${EP}?.shots ?? null))`);
  const errorsNow = () => results.console.filter((l) => /^(error|3):/.test(l)).length;
  /** a row or Shot entry of the list by its title, opened (or closed) */
  const openEntry = (title) => js(`(() => { const b = [...document.querySelectorAll('.ds-import-moving-row')].find((x) => x.querySelector('.what')?.childNodes[0]?.textContent.trim() === ${JSON.stringify(title)}); if (!b) return 'missing'; b.click(); return 'ok'; })()`);
  const entryTitles = () => js(`[...document.querySelectorAll('.ds-import-moving-row .what')].map((w) => w.childNodes[0]?.textContent.trim())`);
  const openIds = () => js(`[...document.querySelectorAll('.ds-import-moving li.on')].map((l) => l.id)`);
  const setNumber = (label, value) => js(`(() => { const f = [...document.querySelectorAll('.ds-import-moving-edit .ds-field')].find((x) => x.querySelector('.cap')?.childNodes[0]?.textContent.trim() === ${JSON.stringify(label)}); const i = f?.querySelector('input'); if (!i) return 'missing'; i.focus(); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, ${JSON.stringify(String(value))}); i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); i.blur(); return 'ok'; })()`);
  /** a group's Add menu: opened by its button, a kind chosen by its name */
  const addVia = async (section, kind) => {
    const o = await click(`.ds-import-moving-sec[aria-label=${section}] .ds-import-add > button`, null);
    await sleep(300);
    const k = await click(`.ds-import-moving-sec[aria-label=${section}] .ds-import-add [role=menuitem]`, kind, true);
    await sleep(600);
    return `${o}/${k}`;
  };
  const KEYS = { Enter: 13, ArrowDown: 40, ArrowUp: 38, Escape: 27, Tab: 9, ' ': 32 };
  /** a real key press through the page's own keyboard handling, default actions included */
  const key = async (k, shift = false) => {
    const base = { key: k, code: k === ' ' ? 'Space' : k, windowsVirtualKeyCode: KEYS[k], nativeVirtualKeyCode: KEYS[k], modifiers: shift ? 8 : 0 };
    await dbg.sendCommand('Input.dispatchKeyEvent', { type: 'keyDown', ...base, ...(k === 'Enter' ? { text: '\r' } : k === ' ' ? { text: ' ' } : {}) });
    await dbg.sendCommand('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
    await sleep(250);
  };
  const views = ['3/4', 'Front', 'Side', 'Top'];
  const nextView = async (v) => { await click('.ds-import-preview-tools .ds-seg', v === '3/4' ? 'Front' : v === 'Front' ? 'Side' : v === 'Side' ? 'Top' : '3/4', true); await sleep(500); };
  /** the canvas scrolled into the window, so a point bodyScreen gives is a point a click can reach */
  const showCanvas = async () => { await js(`(() => { const c = document.querySelector('.ds-import-canvas-host canvas'); if (!c) return 0; const r = c.getBoundingClientRect(); if (r.top < 0 || r.bottom > innerHeight) c.scrollIntoView({ block: r.height > innerHeight ? 'start' : 'center' }); return 1; })()`); await sleep(150); };
  const clickAt = async (at, mods = []) => {
    win.webContents.sendInputEvent({ type: 'mouseMove', x: Math.round(at.x), y: Math.round(at.y), modifiers: mods });
    await sleep(120);
    win.webContents.sendInputEvent({ type: 'mouseDown', x: Math.round(at.x), y: Math.round(at.y), button: 'left', clickCount: 1, modifiers: mods });
    win.webContents.sendInputEvent({ type: 'mouseUp', x: Math.round(at.x), y: Math.round(at.y), button: 'left', clickCount: 1, modifiers: mods });
    await sleep(350);
  };
  /** a real click on the canvas over `body` (shift: that one body), trying each camera until one shows it */
  const clickBody = async (body, shift = false) => {
    await showCanvas();
    for (const v of views) {
      const at = await js(`${PP}?.bodyScreen(${body}) ?? null`);
      if (at) {
        await clickAt(at, shift ? ['shift'] : []);
        return v;
      }
      await nextView(v);
    }
    return null;
  };
  /**
   * PICK `body` WHEREVER IT IS: clicked where it shows; behind or inside something, what is on top of it there is
   * Alt-clicked away (hidden) first, or picked when it is one of `want` too. Returns how many parts it hid.
   */
  let usedHideButton = false;
  const pickHidden = async (body, want, row) => {
    await showCanvas();
    let hid = 0;
    const steps = [];
    for (let n = 0; n < 40; n++) {
      if (((await rowsOf())[row]?.bodies ?? []).includes(body)) return { body, ok: true, hid, steps };
      const at0 = await js(`${PP}?.bodyScreen(${body}) ?? null`);
      // the click lands on a whole pixel: only where the part is on top at that pixel
      const at = at0 && (await js(`${PP}.bodyAt(${Math.round(at0.x)}, ${Math.round(at0.y)})`)) === body ? at0 : null;
      if (at) {
        const before = ((await rowsOf())[row]?.bodies ?? []).length;
        await clickAt(at, ['shift']);
        steps.push(`shift ${before}->${((await rowsOf())[row]?.bodies ?? []).length}`);
        continue;
      }
      let any = null;
      for (const v of views) {
        any = await js(`${PP}?.bodyScreen(${body}, true) ?? null`);
        if (any) break;
        await nextView(v);
      }
      if (!any) return { body, ok: false, hid, why: 'not in view', steps, hidden: (await js(`${PP}.hidden()`)).includes(body) };
      const top = await js(`${PP}.bodyAt(${any.x}, ${any.y})`);
      steps.push(`top ${top}${want.has(top) ? ' (want)' : ''}`);
      if (top >= 0 && want.has(top) && !((await rowsOf())[row]?.bodies ?? []).includes(top)) await clickAt(any, ['shift']);
      else if (!usedHideButton) {
        // the first hide by the Hide parts button (pressed, a click, released), the rest by Alt-click
        usedHideButton = true;
        await click('.ds-import-moving-edit .ds-btn', 'Hide parts', true);
        await clickAt(any);
        await click('.ds-import-moving-edit .ds-btn', 'Hide parts', true);
        steps.push('hid by the button');
        hid++;
      } else {
        await clickAt(any, ['alt']);
        hid++;
      }
    }
    return { body, ok: ((await rowsOf())[row]?.bodies ?? []).includes(body), hid, steps };
  };
  /** Pick hinge pin on `pin`: clicked where it shows, what is in front of it Alt-clicked away first */
  const pickHiddenPin = async (pin, row) => {
    await showCanvas();
    let hid = 0;
    for (let n = 0; n < 30; n++) {
      if ((await rowsOf())[row]?.axisBody === pin) return { ok: true, hid };
      const at = await js(`${PP}?.bodyScreen(${pin}) ?? null`);
      if (at) {
        await clickAt(at);
        continue;
      }
      let any = null;
      for (const v of views) {
        any = await js(`${PP}?.bodyScreen(${pin}, true) ?? null`);
        if (any) break;
        await nextView(v);
      }
      if (!any) return { ok: false, hid, why: 'not in view' };
      await clickAt(any, ['alt']);
      hid++;
    }
    return { ok: (await rowsOf())[row]?.axisBody === pin, hid };
  };
  const pointerOut = async () => { win.webContents.sendInputEvent({ type: 'mouseMove', x: 5, y: 5 }); await sleep(250); };
  const waitShots = async (before, ms = 120000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const s = await shotsOf(); if (JSON.stringify(s) !== JSON.stringify(before)) return s; await sleep(300); } return await shotsOf(); };
  const saveHere = async () => {
    await waitFinding('before Save');
    const before = new Set((await lib('robots')).map((x) => x.id));
    const r = await click('#ri-save-head', null);
    const left = await until(`!location.pathname.includes('/import')`, 900000);
    await sleep(1500);
    const all = await lib('robots');
    return { click: r, left, rec: all.find((x) => !before.has(x.id)) ?? null, all };
  };
  const meshFaces = async (id) => {
    const b64 = await fileOf(`${id}:mesh`);
    if (!b64) return null;
    const buf = Buffer.from(b64, 'base64');
    const jl = buf.readUInt32LE(12);
    const json = JSON.parse(buf.subarray(20, 20 + jl).toString('utf8'));
    return (json.nodes ?? []).map((n) => n.extras?.dsim).filter((d) => d && d.role === 'turret').map((d) => (typeof d.face === 'number' ? +(d.face * 180 / Math.PI).toFixed(2) : null));
  };
  const duplicateOf = async (id) => {
    await win.loadURL(`${BASE}/${GAME}/configure/robot`);
    await sleep(2500);
    // the robot page shows the robot last saved; Duplicate copies it
    const before = new Set((await lib('robots')).map((x) => x.id));
    const r = await click('.ds-panel .ds-btn', 'Duplicate', true);
    await sleep(4000);
    const dupe = (await lib('robots')).find((x) => !before.has(x.id));
    return { click: r, id: dupe?.id ?? null, of: id };
  };
  const openSaved = async (id) => {
    await win.loadURL(`${BASE}/${GAME}/configure/robot/import/${id}`);
    const ok = await until(modelReady, 900000);
    await until(saveReady, 300000);
    await tabTo('Moving parts', 3);
    await until(`!!${EP}?.parts`, 120000);
    return ok;
  };
  const strip = (rows) => (rows ?? []).map((g) => JSON.stringify({ role: g.role, bodies: [...g.bodies].sort((x, y) => x - y) })).sort();
  const edits = (results.edits = []);
  const ed = (name, o) => { edits.push({ name, errors: errorsNow(), ...o }); log('edit', name, JSON.stringify(o).slice(0, 2400)); dump(); };
  const SHOTS = argOf('shots', '');
  const FLIP = argOf('flip', '');
  const RAMP_REDO = flag('rampRedo');
  const UI_CHECKS = flag('uiChecks');
  const TWIN = argOf('twin', '');
  const FIXED_SHOT = flag('fixedShot');
  const TYPED = flag('typed');
  let asRead = null;
  if (PHASES.includes('edit')) {
    await freshDevice();
    const r0 = await dropFile(DETAILS[0]);
    if (!r0.ok) ed('drop failed', r0);
    else {
      await waitFinding('edit: after the read');
      await tabTo('Moving parts', 3);
      await until(`!!${EP}?.parts`, 120000);
      const rows0 = await rowsOf();
      ed('as read', { titles: await entryTitles(), rows: rows0.map((g) => `${g.role}${g.corner ?? ''}x${g.bodies.length}${g.face !== undefined ? ` face ${g.face}` : ''}${g.axisBody !== undefined ? ` pin ${g.axisBody}` : ''}`), shots: await shotsOf(), sections: await js(`[...document.querySelectorAll('.ds-import-moving-sec')].map((s) => s.getAttribute('aria-label') + ': ' + s.querySelector('.ds-import-moving-sec-t')?.textContent)`) });
      if (TYPED) {
        // TYPED NUMBERS ARE STORED AS TYPED (N1): real keystrokes into the field, Enter, then what the document
        // holds. Each edit is undone after, so the later phases see the robot as read.
        const ty = { fields: [] };
        const typeInto = async (label, text) => {
          const ok = await js(`(() => { const f = [...document.querySelectorAll('.ds-import-moving-edit .ds-field')].find((x) => x.querySelector('.cap')?.childNodes[0]?.textContent.trim() === ${JSON.stringify(label)}); const i = f?.querySelector('input'); if (!i) return false; i.focus(); i.select(); return true; })()`);
          if (!ok) return 'missing';
          await dbg.sendCommand('Input.insertText', { text });
          await key('Enter');
          await sleep(500);
          return 'ok';
        };
        let undos = 0;
        const rowsNow = async () => (await rowsOf()) ?? [];
        const titleOf = async (pred) => {
          const t = await entryTitles();
          const r = await rowsNow();
          const names = await js(`[...document.querySelectorAll('.ds-import-moving li')].map((l) => ({ id: l.id, t: l.querySelector('.what')?.childNodes[0]?.textContent.trim() }))`);
          const k = r.findIndex(pred);
          return k < 0 ? null : (names.find((n) => n.id === `ri-mv-r${k}`)?.t ?? null);
        };
        await js(`[...document.querySelectorAll('.ds-import-moving-sec-t[aria-expanded=false]:not(:disabled)')].forEach((b) => b.click()); 1`);
        await sleep(300);
        // hide a part, then Show all by keyboard: focus lands on Hide parts, not the page (N2)
        {
          const k = (await rowsNow()).findIndex((g) => g.role !== 'wheel' && g.bodies.length);
          const t = await titleOf((g, j) => j === k);
          await openEntry(t);
          await sleep(500);
          const anyBody = (await rowsNow()).find((x, j) => j !== k && x.bodies.length)?.bodies[0];
          if (anyBody !== undefined) {
            await showCanvas();
            const at = await js(`${PP}?.bodyScreen(${anyBody}) ?? null`);
            if (at) await clickAt(at, ['alt']);
            await sleep(400);
            ty.hidBefore = (await js(`${PP}.hidden()`)).length;
            await js(`[...document.querySelectorAll('.ds-import-moving-edit .ds-btn')].find((b) => b.textContent.trim() === 'Show all')?.focus(); 1`);
            ty.focusedShowAll = await js(`document.activeElement?.textContent.trim()`);
            await key('Enter');
            await sleep(400);
            ty.hidAfter = (await js(`${PP}.hidden()`)).length;
            ty.focusAfterShowAll = await js(`document.activeElement === document.body ? 'BODY' : document.activeElement?.textContent.trim()`);
          }
          ty.rowsUnchangedByHide = JSON.stringify(await rowsOf()) === JSON.stringify(rows0);
          await openEntry(t);
          await sleep(300);
        }
        // a hinge row: Deploys by / Folds up by 96 (arrows step 5)
        {
          const k = (await rowsNow()).findIndex((g) => g.role === 'ramp' || g.role === 'fold');
          if (k >= 0) {
            const t = await titleOf((g, j) => j === k);
            await openEntry(t);
            await sleep(500);
            const label = (await rowsNow())[k].filePose === 'deployed' ? 'Folds up by' : 'Deploys by';
            const r = await typeInto(label, '96');
            const g = (await rowsNow())[k];
            ty.fields.push({ field: label, typed: 96, type: r, stored: label === 'Deploys by' ? g.deployDeg : g.foldDeg });
            undos++;
            await openEntry(t);
          }
        }
        // the first Shot: Angle 37 (arrows step 15)
        {
          const sh = await shotsOf();
          if (sh && sh.length) {
            await openEntry((await entryTitles()).find((x) => /^Shot/.test(x)));
            await sleep(400);
            const r = await typeInto('Angle', '37');
            const after = await shotsOf();
            ty.fields.push({ field: 'Angle', typed: 37, type: r, stored: after?.[0]?.deg ?? null, shown: await js(`[...document.querySelectorAll('.ds-import-moving-edit .ds-field')].find((x) => x.querySelector('.cap')?.childNodes[0]?.textContent.trim() === 'Angle')?.querySelector('input')?.value`) });
            undos++;
            await js(`document.querySelector('.ds-import-moving li.on .ds-import-moving-row')?.click(); 1`);
            await sleep(300);
          }
        }
        // a spinning row: geared to another, Ratio 1.33 (arrows step 0.05); one with no gearing: Speed 1.33 (step 0.5)
        {
          let k = (await rowsNow()).findIndex((g) => g.role === 'spin');
          if (k < 0) {
            await addVia('Other', 'Spinning part');
            undos++;
            k = (await rowsNow()).length - 1;
          } else {
            await openEntry(await titleOf((g, j) => j === k));
          }
          await sleep(500);
          if (!(await rowsNow())[k].follows) {
            const r = await typeInto('Speed', '1.33');
            ty.fields.push({ field: 'Speed', typed: 1.33, type: r, stored: (await rowsNow())[k].amount ?? null });
            undos++;
          }
          const geared = await js(`(() => { const f = [...document.querySelectorAll('.ds-import-moving-edit .ds-field')].find((x) => x.querySelector('.cap')?.textContent.trim() === 'Geared to'); const s = f?.querySelector('select'); if (!s) return null; const o = [...s.options].find((x) => x.value !== ''); if (!o) return null; Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, o.value); s.dispatchEvent(new Event('change', { bubbles: true })); return o.value; })()`);
          if (geared !== null) {
            undos++;
            await sleep(500);
            const r = await typeInto('Ratio', '1.33');
            ty.fields.push({ field: 'Ratio', typed: 1.33, type: r, stored: (await rowsNow())[k].follows?.ratio ?? null });
            undos++;
          }
          await js(`document.querySelector('.ds-import-moving li.on .ds-import-moving-row')?.click(); 1`);
        }
        ty.exact = ty.fields.every((f) => typeof f.stored === 'number' && Math.abs(f.stored - f.typed) < 1e-6);
        for (let n = 0; n < undos; n++) {
          await click('#ri-undo', null);
          await sleep(500);
        }
        ty.undone = JSON.stringify(await rowsOf()) === JSON.stringify(rows0);
        ed('typed numbers', ty);
      }
      if (UI_CHECKS) {
        const ui = {};
        const secs = () => js(`[...document.querySelectorAll('.ds-import-moving-sec')].map((s) => s.getAttribute('aria-label'))`);
        // every group folds and unfolds from its header
        ui.folds = [];
        for (const label of await secs()) {
          const sel = `.ds-import-moving-sec[aria-label=${label}]`;
          const n = () => js(`document.querySelectorAll('${sel} li').length`);
          const n0 = await n();
          const c1 = await click(`${sel} .ds-import-moving-sec-t`, null);
          await sleep(300);
          const n1 = await n();
          const c2 = await click(`${sel} .ds-import-moving-sec-t`, null);
          await sleep(300);
          ui.folds.push({ label, header: await js(`document.querySelector('${sel} .ds-import-moving-sec-t')?.textContent`), clicks: `${c1}/${c2}`, rows: [n0, n1, await n()] });
        }
        // the Add menu by keyboard: arrows on the button add nothing; Enter opens, Down moves, Enter adds ONE row
        {
          const sec = (await secs()).includes('Other') ? 'Other' : 'Intake';
          const btn = `.ds-import-moving-sec[aria-label=${sec}] .ds-import-add > button`;
          const count = async () => (await rowsOf())?.length ?? 0;
          const expanded = () => js(`document.querySelector('${btn}')?.getAttribute('aria-expanded')`);
          const k = { section: sec, start: await count() };
          await js(`document.querySelector('${btn}')?.focus(); 1`);
          for (let i = 0; i < 3; i++) await key('ArrowDown');
          await key('ArrowUp');
          k.afterArrows = await count();
          k.openAfterArrows = await expanded();
          await key('Enter');
          k.openAfterEnter = await expanded();
          k.focusInMenu = await js(`document.activeElement?.getAttribute('role')`);
          await key('ArrowDown');
          await key('ArrowDown');
          k.afterMenuArrows = await count();
          k.highlighted = await js(`document.activeElement?.textContent`);
          await key('Enter');
          await sleep(500);
          const r1 = await rowsOf();
          k.afterOneEnter = r1.length;
          k.added = r1[r1.length - 1]?.role;
          k.undo = await js(`${EP}.history.undo`);
          // Space opens it too; Escape closes it, focus back on the button, nothing added
          await js(`document.querySelector('${btn}')?.focus(); 1`);
          await key(' ');
          k.openBySpace = await expanded();
          await key('Escape');
          k.afterEscape = { open: await expanded(), rows: await count(), focusBack: await js(`document.activeElement === document.querySelector('${btn}')`) };
          await click('#ri-undo', null);
          await sleep(800);
          k.afterUndo = await count();
          ui.addMenu = k;
        }
        // a part clicked in the 3D view opens its row and scrolls it into view
        {
          const rows = await rowsOf();
          let ri = rows.findIndex((g) => g.role === 'roller' && g.bodies.length);
          if (ri < 0) ri = rows.findIndex((g) => g.bodies.length && g.role !== 'wheel');
          const c = { row: ri, role: rows[ri]?.role, openBefore: await openIds(), shotOpen: await js(`!!document.querySelector('.ds-import-moving li.on[id^=ri-mv-s]')`), rowsBefore: JSON.stringify(rows) === JSON.stringify(rows0) };
          await click('.ds-import-preview-tools .ds-seg', '3/4', true);
          await sleep(400);
          for (const b of rows[ri]?.bodies ?? []) {
            c.view = await clickBody(b, false);
            if (c.view) {
              c.body = b;
              break;
            }
          }
          await sleep(700);
          if (c.body !== undefined) {
            const at = await js(`${PP}?.bodyScreen(${c.body}) ?? null`);
            c.at = at;
            c.under = at ? await js(`(() => { const e = document.elementFromPoint(${Math.round(at?.x ?? 0)}, ${Math.round(at?.y ?? 0)}); return e ? e.tagName + '.' + (e.className?.baseVal ?? e.className) : null; })()`) : null;
            c.vp = await js(`({ w: innerWidth, h: innerHeight, sx: scrollX, sy: scrollY, dpr: devicePixelRatio, canvas: (() => { const r = document.querySelector('.ds-import-canvas-host canvas')?.getBoundingClientRect(); return r ? [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)] : null; })() })`);
            c.bodyAt = at ? await js(`${PP}.bodyAt(${Math.round(at?.x ?? 0)}, ${Math.round(at?.y ?? 0)})`) : null;
          }
          c.open = await openIds();
          c.rowsAfter = JSON.stringify(await rowsOf()) === JSON.stringify(rows);
          c.inView = await js(`(() => { const l = document.querySelector('.ds-import-moving li.on'); if (!l) return null; const r = l.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight; })()`);
          ui.clickSelects = c;
          await js(`document.querySelector('.ds-import-moving li.on .ds-import-moving-row')?.click(); 1`);
          await sleep(300);
        }
        // 720x900: Tab through the list with a row open; nothing focused ends under the sticky 3D view
        {
          win.setContentSize(720, 900);
          await sleep(1200);
          const t = (await entryTitles()).find((x) => /roller|Ramp|Flywheel/i.test(x)) ?? (await entryTitles())[0];
          // every group open, so every row is in the walk
          await js(`[...document.querySelectorAll('.ds-import-moving-sec-t[aria-expanded=false]:not(:disabled)')].forEach((b) => b.click()); 1`);
          await sleep(400);
          await openEntry(t);
          await sleep(800);
          await js(`window.scrollTo(0, 0); (document.querySelector('.ds-import-moving-sec-t') ?? document.querySelector('.ds-import-moving-row'))?.focus(); 1`);
          const where = `(() => { const a = document.activeElement; if (!a || !a.closest('.ds-import-moving-sec')) return null; const r = a.getBoundingClientRect(); const p = document.querySelector('.ds-import-preview').getBoundingClientRect(); return { text: (a.getAttribute('aria-label') || a.textContent || a.value || '').trim().slice(0, 24), top: Math.round(r.top), bottom: Math.round(r.bottom), pTop: Math.round(p.top), pBottom: Math.round(p.bottom) }; })()`;
          // forward with Tab to the end of the list, then back with Shift+Tab to its start
          const seen = [];
          for (const back of [false, true]) {
            for (let i = 0; i < 160; i++) {
              const f = await js(where);
              if (!f) {
                if (i > 0) break;
              } else seen.push({ back, ...f });
              await key('Tab', back);
              await sleep(150);
            }
            if (!back) await key('Tab', true);
          }
          const under = seen.filter((f) => f.top < f.pBottom && f.bottom > f.pTop);
          ui.tabWalk = { focused: seen.filter((f) => !f.back).length, focusedBack: seen.filter((f) => f.back).length, under: under.length, worst: under.slice(0, 4), preview: seen[0] ? [seen[0].pTop, seen[0].pBottom] : null, stuckTop: seen.find((f) => f.back)?.pTop ?? null, texts: seen.map((f) => (f.back ? "<" : ">") + f.text + "@" + f.top) };
          await openEntry(t);
          win.setContentSize(1600, 1000);
          await sleep(800);
        }
        ed('ui checks', ui);
      }
      if (SHOTS) {
        fs.mkdirSync(SHOTS, { recursive: true });
        const pic = async (name) => { await sleep(700); const img = await win.webContents.capturePage(); fs.writeFileSync(path.join(SHOTS, `${name}.png`), img.toPNG()); return name; };
        const t = (await entryTitles()).find((x) => /roller|Ramp|Flywheel/i.test(x)) ?? (await entryTitles())[0];
        const menuSec = (await js(`[...document.querySelectorAll('.ds-import-moving-sec')].map((s) => s.getAttribute('aria-label'))`)).includes('Other') ? 'Other' : 'Intake';
        const out = [];
        for (const [w, h] of [[1440, 900], [1280, 680]]) {
          win.setContentSize(w, h);
          for (const theme of ['light', 'dark']) {
            await js(`localStorage.setItem('decodesim.theme', '${theme}'); document.documentElement.dataset.theme = '${theme}'; 1`);
            await sleep(500);
            await openEntry(t);
            await sleep(900);
            await js(`document.querySelector('.ds-import-moving-sec[aria-label=${menuSec}] .ds-import-add')?.scrollIntoView({ block: 'nearest' }); 1`);
            await click(`.ds-import-moving-sec[aria-label=${menuSec}] .ds-import-add > button`, null);
            out.push(await pic(`moving-${w}x${h}-${theme}-row-and-add`));
            await key('Escape');
            await openEntry(t);
          }
        }
        win.setContentSize(720, 900);
        await js(`localStorage.setItem('decodesim.theme', 'light'); document.documentElement.dataset.theme = 'light'; 1`);
        await sleep(800);
        await openEntry(t);
        await sleep(700);
        await js(`document.querySelector('.ds-import-moving li.on')?.scrollIntoView({ block: 'nearest' }); 1`);
        await sleep(1500);
        const narrow = await js(`(() => { const p = document.querySelector('.ds-import-preview').getBoundingClientRect(); const l = document.querySelector('.ds-import-moving li.on')?.getBoundingClientRect(); return { previewTop: Math.round(p.top), previewBottom: Math.round(p.bottom), openRowTop: l ? Math.round(l.top) : null, innerHeight, position: getComputedStyle(document.querySelector('.ds-import-preview')).position }; })()`);
        out.push(await pic('moving-720x900-light-row-open'));
        await openEntry(t);
        win.setContentSize(1600, 1000);
        await js(`localStorage.setItem('decodesim.theme', 'dark'); document.documentElement.dataset.theme = 'dark'; 1`);
        ed('screenshots', { out, narrow });
      }
      if (TWIN) {
        // on the editor as read: Flip one turret, Double -> Single -> Double, Find moving parts; then Undo step by step
        const n = Number(TWIN);
        const tw = { states: [] };
        const snapRows = async (label) => { const r = await rowsOf(); tw.states.push({ label, n: r.length, turrets: r.filter((g) => g.role === 'turret').map((g) => ({ bodies: g.bodies.length, aim: g.aimDeg ?? null, found: !!g.found })), kind: await js(`${EP}.spec?.bbMech?.launcher?.kind`) }); return r; };
        const r0 = await snapRows('as read');
        const titles = (await entryTitles()).filter((x) => /^Shot/.test(x));
        await openEntry(titles[n]);
        await sleep(400);
        tw.flip = await click('.ds-import-moving-edit .ds-btn', 'Flip', true);
        await sleep(800);
        const rF = await snapRows('flipped');
        tw.openBefore = await openIds();
        const sw = async (label) => {
          await tabTo('Mechanisms', 2);
          const r = await click('.ds-import-body button, .ds-import-body [role=radio], .ds-import-body .ds-opt', label, false);
          await sleep(2500);
          await waitFinding(`twin: ${label}`);
          await tabTo('Moving parts', 3);
          await sleep(800);
          return r;
        };
        tw.toSingle = await sw('Single turret');
        const rS = await snapRows('single');
        tw.toDouble = await sw('Double turret');
        const rD = await snapRows('double');
        tw.find = await click('#ri-moving .ds-btn, .ds-import-moving .ds-btn, .ds-import-body .ds-btn', 'Find moving parts', true);
        await sleep(1500);
        await waitFinding('twin: find');
        await sleep(1500);
        const rR = await snapRows('found again');
        tw.openAfter = await openIds();
        tw.sameFoundRows = JSON.stringify(strip(rR)) === JSON.stringify(strip(r0));
        tw.lostRows = strip(r0).filter((x) => !strip(rR).includes(x)).length;
        tw.findChanged = JSON.stringify(rR) !== JSON.stringify(rD);
        // Undo, step by step: each step back to the state before it exactly
        const back = [];
        for (const want of tw.findChanged ? [rD, rS, rF, r0] : [rS, rF, r0]) {
          await click('#ri-undo', null);
          await sleep(1500);
          back.push(JSON.stringify(await rowsOf()) === JSON.stringify(want));
        }
        tw.undoExact = back;
        tw.shot = await shot('edit-twin');
        ed('twin cycle', tw);
      }
      if (FLIP || RAMP_REDO || FIXED_SHOT) {
        const s = await saveHere();
        asRead = s.rec;
        ed('saved as read', { click: s.click, left: s.left, id: s.rec?.id, faces: s.rec ? await meshFaces(s.rec.id) : null, intake: s.rec?.mech?.intake?.kind ?? null, yaw: s.rec?.mech?.shooterYawDeg ?? null });
        if (s.rec) imported.push({ rec: s.rec, p: 'asread' });
      }
      if (FLIP && asRead) {
        const n = Number(FLIP);
        const d = await duplicateOf(asRead.id);
        if (d.id && (await openSaved(d.id))) {
          const before = await shotsOf();
          const rowsB = await rowsOf();
          const key0 = before[n]?.key;
          // the turret clicked in the 3D view opens its Shot
          const ct = { key: key0 };
          await click('.ds-import-preview-tools .ds-seg', '3/4', true);
          await sleep(400);
          for (const b of typeof key0 === 'number' ? rowsB[key0].bodies.slice(0, 60) : []) {
            ct.view = await clickBody(b, false);
            if (ct.view) {
              ct.body = b;
              break;
            }
          }
          await sleep(600);
          ct.open = await openIds();
          // ...and so does its arrow
          await js(`document.querySelector('.ds-import-moving li.on .ds-import-moving-row')?.click(); 1`);
          await sleep(400);
          ct.closed = await openIds();
          await showCanvas();
          const arrowAt = await js(`${PP}?.shotScreen(${n}) ?? null`);
          ct.arrowAt = arrowAt;
          if (arrowAt) await clickAt(arrowAt);
          await sleep(600);
          ct.openByArrow = await openIds();
          if (!ct.openByArrow.length) await openEntry((await entryTitles()).filter((x) => /^Shot/.test(x))[n]);
          await sleep(300);
          const arrowsOn = await js(`${PP}?.shots()`);
          const f = await click('.ds-import-moving-edit .ds-btn', 'Flip', true);
          const after = await waitShots(before);
          const rowsA = await rowsOf();
          const shotFlipped = await shot(`edit-flip-${n}`);
          const arrowsAfter = await js(`${PP}?.shots()`);
          const undoLabel = await js(`${EP}.history.undo`);
          await click('#ri-undo', null);
          await sleep(800);
          const rowsU = await rowsOf();
          await click('#ri-redo', null);
          await sleep(800);
          const rowsR = await rowsOf();
          const sv = await saveHere();
          const rec = sv.all.find((x) => x.id === d.id);
          ed('flip', { dup: d, clickTurret: ct, flip: f, before, after, arrowsOn, arrowsAfter, undoLabel, undoExact: JSON.stringify(rowsU) === JSON.stringify(rowsB), redoExact: JSON.stringify(rowsR) === JSON.stringify(rowsA), changed: rowsA.map((g, k) => (JSON.stringify(g) !== JSON.stringify(rowsB[k]) ? { k, found: !!g.found, edited: !!g.edited, aim: g.aimDeg ?? null } : null)).filter(Boolean), facesAsRead: await meshFaces(asRead.id), facesFlipped: await meshFaces(d.id), shot: shotFlipped, saved: sv.left });
          if (rec) imported.push({ rec, p: 'flipped' });
        } else ed('flip: no duplicate', d);
      }
      if (FIXED_SHOT && asRead) {
        const d = await duplicateOf(asRead.id);
        if (d.id && (await openSaved(d.id))) {
          const before = await shotsOf();
          const fx = { before, titles: await entryTitles() };
          fx.open = await openEntry((await entryTitles()).find((x) => /^Shot/.test(x)));
          await sleep(400);
          fx.flip = await click('.ds-import-moving-edit .ds-btn', 'Flip', true);
          fx.after = await waitShots(before, 20000);
          fx.undo = await js(`${EP}.history.undo`);
          fx.yaw = await js(`${EP}.doc?.mech?.shooterYawDeg ?? null`);
          fx.arrows = await js(`${PP}?.shots()`);
          fx.shot = await shot('edit-fixed-shot');
          const sv = await saveHere();
          const rec = sv.all.find((x) => x.id === d.id);
          const yawOf = (x) => x?.mech?.shooterYawDeg ?? x?.spec?.imported?.mech?.shooterYawDeg ?? x?.imported?.mech?.shooterYawDeg ?? null;
          fx.saved = { left: sv.left, yaw: yawOf(rec), yawAsRead: yawOf(asRead), keys: rec ? Object.keys(rec) : null };
          if (rec) imported.push({ rec, p: 'fixedshot' });
          ed('fixed shot', fx);
        } else ed('fixed shot: no duplicate', d);
      }
      if (RAMP_REDO && asRead) {
        const d = await duplicateOf(asRead.id);
        if (d.id && (await openSaved(d.id))) {
          const rows = await rowsOf();
          const parts0 = await js(`JSON.parse(JSON.stringify(${EP}.parts))`);
          const ri = rows.findIndex((g) => g.role === 'ramp');
          const found = rows[ri];
          const foundPart = parts0.find((p) => p.group === ri);
          const names = await entryTitles();
          const title = names.find((x) => /^Ramp/.test(x));
          const rr = { dup: d, found: found ? { bodies: found.bodies.length, filePose: found.filePose, deployDeg: found.deployDeg, foldDeg: found.foldDeg, pin: found.axisBody } : null, foundPart: foundPart ? { pivot: foundPart.pivot, axis: foundPart.axis, deploy: foundPart.deploy } : null };
          if (found) {
            // remove the row and the ramp intake
            rr.open = await openEntry(title);
            rr.remove = await click('.ds-import-moving-edit .ds-btn', 'Remove', true);
            await sleep(800);
            await tabTo('Mechanisms', 2);
            rr.intakeOff = await click('.ds-import-body .ds-opt', 'Ground intake', false);
            await sleep(1500);
            await tabTo('Moving parts', 3);
            await click('.ds-import-moving-sec[aria-label=Intake] .ds-import-add > button', null);
            await sleep(300);
            rr.afterRemove = { rows: (await rowsOf()).map((g) => g.role), intake: await js(`${EP}.spec?.bbMech?.intake?.kind`), addKinds: await js(`[...document.querySelectorAll('.ds-import-moving-sec[aria-label=Intake] [role=menuitem]')].map((o) => o.textContent)`) };
            await key('Escape');
            // Add -> Ramp: the intake is a ramp again, on one undo step
            rr.add = await addVia('Intake', 'Ramp');
            rr.afterAdd = { rows: (await rowsOf()).map((g) => g.role), intake: await js(`${EP}.spec?.bbMech?.intake?.kind`), status: await js(`document.querySelector('.ds-import-body .ds-hint[role=status]')?.textContent`), undo: await js(`${EP}.history.undo`), open: await openIds() };
            await click('#ri-undo', null);
            await sleep(800);
            rr.undone = { rows: (await rowsOf()).map((g) => g.role), intake: await js(`${EP}.spec?.bbMech?.intake?.kind`), open: await openIds() };
            await click('#ri-redo', null);
            await sleep(800);
            rr.redone = { rows: (await rowsOf()).map((g) => g.role), intake: await js(`${EP}.spec?.bbMech?.intake?.kind`) };
            const ni = (await rowsOf()).length - 1;
            if (!(await openIds()).includes(`ri-mv-r${ni}`)) rr.reopen = await openEntry('Ramp');
            await sleep(600);
            // every part of the found ramp, picked by clicks; what is in the way is hidden (once by the Hide parts
            // button, then by Alt-click); then Show all
            const want = new Set(found.bodies);
            rr.hideButton = await click('.ds-import-moving-edit .ds-btn', 'Hide parts', true);
            rr.hidePressed = await js(`[...document.querySelectorAll('.ds-import-moving-edit .ds-btn')].find((b) => b.textContent.trim() === 'Hide parts')?.getAttribute('aria-pressed')`);
            {
              await showCanvas();
              let used = false;
              for (const b of found.bodies) {
                if (await js(`${PP}?.bodyScreen(${b}) ?? null`)) continue;
                const any = await js(`${PP}?.bodyScreen(${b}, true) ?? null`);
                if (!any) continue;
                const top = await js(`${PP}.bodyAt(${any.x}, ${any.y})`);
                if (top >= 0 && !want.has(top)) {
                  await clickAt(any);
                  used = true;
                  break;
                }
              }
              rr.hiddenByButton = used ? (await js(`${PP}.hidden()`)).length : 0;
              rr.rowAfterHide = ((await rowsOf())[ni]?.bodies ?? []).length;
            }
            await click('.ds-import-moving-edit .ds-btn', 'Hide parts', true);
            const per = [];
            for (const b of found.bodies) per.push(await pickHidden(b, want, ni));
            const extra = ((await rowsOf())[ni]?.bodies ?? []).filter((b) => !want.has(b));
            for (const b of extra) await clickBody(b, true);
            const got = new Set((await rowsOf())[ni]?.bodies ?? []);
            rr.picked = { want: want.size, got: got.size, missing: [...want].filter((b) => !got.has(b)).length, extra: [...got].filter((b) => !want.has(b)).length, hid: per.reduce((s, x) => s + x.hid, 0), failed: per.filter((x) => !x.ok).length, hiddenNow: (await js(`${PP}.hidden()`)).length, per, missingIds: [...want].filter((b) => !got.has(b)) };
            rr.showAll = await click('.ds-import-moving-edit .ds-btn', 'Show all', true);
            await sleep(500);
            rr.hiddenAfterShowAll = (await js(`${PP}.hidden()`)).length;
            // Pick hinge pin: the found one
            await click('.ds-import-moving-edit .ds-btn', 'Pick hinge pin', true);
            await sleep(400);
            let pin = found.axisBody;
            if (pin === undefined && foundPart) pin = await js(`(() => { const p = ${PP}.project(${JSON.stringify(foundPart.pivot)}); return ${PP}.bodyAt(p.x, p.y); })()`);
            rr.pinTarget = pin;
            if (pin !== undefined && pin >= 0) rr.pinClick = await pickHiddenPin(pin, ni);
            await sleep(600);
            if (found.filePose === 'folded') rr.pose = await click('.ds-import-moving-edit .ds-seg', 'In the file: Folded', true);
            await sleep(600);
            const travel = found.filePose === 'folded' ? found.deployDeg : found.foldDeg;
            if (travel !== undefined) rr.travel = await setNumber(found.filePose === 'folded' ? 'Deploys by' : 'Folds up by', travel);
            await pointerOut();
            await waitFinding('edit: after the ramp was added');
            await sleep(3000);
            const rowNew = (await rowsOf())[ni];
            const partNew = (await js(`JSON.parse(JSON.stringify(${EP}.parts))`)).find((p) => p.group === ni);
            rr.made = { row: rowNew ? { bodies: rowNew.bodies.length, filePose: rowNew.filePose, deployDeg: rowNew.deployDeg, foldDeg: rowNew.foldDeg, pin: rowNew.axisBody } : null, part: partNew ? { pivot: partNew.pivot, axis: partNew.axis, deploy: partNew.deploy } : null };
            if (partNew && foundPart) rr.vsFound = { pivotIn: +Math.hypot(...partNew.pivot.map((v, k) => v - foundPart.pivot[k])).toFixed(3), axisDot: +Math.abs(partNew.axis.reduce((s, v, k) => s + v * foundPart.axis[k], 0)).toFixed(4), deployDeg: [+(partNew.deploy * 180 / Math.PI).toFixed(1), +(foundPart.deploy * 180 / Math.PI).toFixed(1)] };
            rr.shot = await shot('edit-ramp-added');
            const sv = await saveHere();
            const rec = sv.all.find((x) => x.id === d.id);
            rr.saved = { left: sv.left, intake: rec?.mech?.intake?.kind ?? null, rows: rec?.setup?.motion?.map((g) => g.role) };
            if (rec) imported.push({ rec, p: 'ramp' });
          }
          ed('ramp redo', rr);
        } else ed('ramp: no duplicate', d);
      }
    }
  }

  if (PHASES.includes('drive')) {
    const only = argOf('drive', '').split(',').filter(Boolean);
    const robots = (imported.length ? imported : (await lib('robots')).map((rec) => ({ rec, p: `${rec.setup?.triBudget ? 'light' : 'full'}` }))).filter((x) => !only.length || only.includes(x.p));
    for (const { rec, p } of robots) {
      for (const view of GPU ? ['2d', '3d'] : ['2d']) {
        const dv = { robot: rec.name, detail: p, view };
        results.drives.push(dv);
        log(`\n== drive ${p} ${view}`);
        await js(`localStorage.setItem('decodesim.view.v2', '${view}'); localStorage.setItem('decodesim.graphics', ${JSON.stringify(GFX)}); ${CAMERA ? `localStorage.setItem('decodesim.camera', '${CAMERA}'); ` : ''}1`);
        startPeaks();
        const tr = Date.now();
        await win.loadURL(`${BASE}/${GAME}/configure/robot/import/${rec.id}`);
        await until(modelReady, 900000);
        dv.reopenS = +((Date.now() - tr) / 1000).toFixed(1);
        await until(saveReady, 300000);
        await js(`document.querySelectorAll('.ds-import-steps .ds-tab')[4]?.click()`);
        await sleep(1500);
        dv.reviewTitle = await panelTitle();
        const td = Date.now();
        dv.tdClick = await click('#ri-testdrive', null);
        await until(`!document.querySelector('.ds-import-filerow') && document.querySelectorAll('canvas').length > 0 && !document.querySelector('.game-loading')`, 600000);
        dv.toDriveS = +((Date.now() - td) / 1000).toFixed(1);
        await sleep(7000);
        const ctl = `(() => { for (const c of document.querySelectorAll('canvas')) { let f = c[Object.keys(c).find((k) => k.startsWith('__reactFiber$'))]; for (let i = 0; f && i < 60; i++, f = f.return) { let h = f.memoizedState; for (let j = 0; h && j < 80; j++, h = h.next) { const v = h.memoizedState; if (v && v.current && typeof v.current.getHud === 'function') return v.current; } } } return null; })()`;
        const pose = () => js(`(() => { const c = ${ctl}; if (!c) return null; const r = c.world.robots[0]; return { x: +r.pos.x.toFixed(2), y: +r.pos.y.toFixed(2), h: +(r.heading * 180 / Math.PI).toFixed(1), vx: +r.vel.x.toFixed(1), vy: +r.vel.y.toFixed(1), imported: !!r.spec.imported, hullN: r.spec.imported?.hull?.length ?? 0, view: c.world.view ?? null }; })()`);
        dv.assets = await js(`(async () => { const ia = await import('/src/render/importedAssets.ts'); let slots = []; try { const m = await import('/src/games/biobuzz/scene/renderImported.ts'); slots = m.importedMeshSlots(); } catch (e) { slots = ['ERR ' + e]; } return { sizes: ia.importedAssetCacheSizes(), slots, canvases: document.querySelectorAll('canvas').length, view3d: !!document.querySelector('canvas[data-engine], .scene3d canvas') }; })()`);
        dv.pose0 = await pose();
        const spins = () => js(`(() => { const c = ${ctl}; const R = c && c.scene && c.scene.robots; if (!R || !R.group) return null; const nodes = []; R.group.traverse((o) => { const m = o.userData && o.userData.importMotion; if (m) for (const n of m) nodes.push({ role: n.info.role, corner: n.info.corner ?? null, angle: +n.angle.toFixed(3) }); }); return { wheelSpin: R.wheelSpin, nodes }; })()`);
        dv.shot0 = await shot(`${p}-drive-${view}-start`);
        for (const type of ['mouseDown', 'mouseUp']) win.webContents.sendInputEvent({ type, x: 800, y: 600, button: 'left', clickCount: 1 });
        win.webContents.focus();
        await sleep(600);
        // A RAMP, PRESSED WHERE IT IS ALWAYS CLEAR (N13, 2026-12-20): at the spawn pose, before any key, the
        // robot at rest, waiting on SIM time. Pressed after the driving pattern it stood wherever the
        // pattern left it, and once that was 12 in from the hive frame's foot bar, where the 3D swing guard
        // rightly reverses the ramp. `--rampRuns n` presses out and back n times on fresh loads.
        const rampRobot = await js(`(() => { const c = ${ctl}; return !!c && c.world.robots[0].spec.bbMech?.intake?.kind === 'ramp'; })()`);
        if (rampRobot) {
          const simT = () => js(`(() => { const c = ${ctl}; return c ? c.world.time : null; })()`);
          const waitSim = async (dt) => { const t0 = await simT(); const end = Date.now() + 30000; while (Date.now() < end) { const t = await simT(); if (t !== null && t0 !== null && t - t0 >= dt) return t - t0; await sleep(50); } return null; };
          const state = () => js(`(() => { const c = ${ctl}; const r = c && c.world.robots[0]; return r ? { t: +c.world.time.toFixed(2), out: !!r.bbRampOut, blocked: !!r.bbRampBlocked, x: +r.pos.x.toFixed(2), y: +r.pos.y.toFixed(2), h: +(r.heading * 180 / Math.PI).toFixed(1), speed: +Math.hypot(r.vel.x, r.vel.y).toFixed(3), omega: +(r.omega ?? 0).toFixed(3) } : null; })()`);
          const rest = async () => { const end = Date.now() + 20000; while (Date.now() < end) { const st = await state(); if (st && st.speed < 0.05 && Math.abs(st.omega) < 0.01) return st; await sleep(100); } return await state(); };
          const pressZ = async () => { win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Z' }); await waitSim(0.1); win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Z' }); };
          dv.rampRuns = [];
          const runs = Number(argOf('rampRuns', '1'));
          for (let k = 0; k < runs; k++) {
            if (k > 0) {
              // a fresh test drive: the same spawn pose
              await win.loadURL(`${BASE}/${GAME}/configure/robot/import/${rec.id}`);
              await until(modelReady, 900000);
              await until(saveReady, 300000);
              await js(`document.querySelectorAll('.ds-import-steps .ds-tab')[4]?.click()`);
              await sleep(1500);
              await click('#ri-testdrive', null);
              await until(`!document.querySelector('.ds-import-filerow') && document.querySelectorAll('canvas').length > 0 && !document.querySelector('.game-loading')`, 600000);
              await until(`(() => { const c = ${ctl}; return !!c && c.world.time > 0.5; })()`, 120000);
              for (const type of ['mouseDown', 'mouseUp']) win.webContents.sendInputEvent({ type, x: 800, y: 600, button: 'left', clickCount: 1 });
              win.webContents.focus();
            }
            const run = { atPress: await rest() };
            await pressZ();
            await waitSim(1.8);
            run.out = await state();
            if (k === 0) {
              dv.shotRamp = await shot(`${p}-drive-${view}-ramp`);
              if (view === '3d') dv.rampNodesOut = ((await spins())?.nodes ?? []).filter((n) => n.role === 'ramp' || n.role === 'fold');
            }
            await pressZ();
            await waitSim(1.8);
            run.back = await state();
            if (k === 0 && view === '3d') dv.rampNodesBack = ((await spins())?.nodes ?? []).filter((n) => n.role === 'ramp' || n.role === 'fold');
            run.ok = !!run.out?.out && !run.out?.blocked && !run.back?.out && !run.back?.blocked;
            dv.rampRuns.push(run);
            log('ramp run', k, JSON.stringify(run));
          }
          dv.rampOut = dv.rampRuns[0]?.out ?? null;
          dv.rampBack = dv.rampRuns[0]?.back ?? null;
          dv.rampOk = `${dv.rampRuns.filter((r) => r.ok).length}/${dv.rampRuns.length}`;
        }
        // W held: whichever way it moves, compare that with the heading
        await js(`window.__lt.length = 0; window.__t4 = performance.now(); window.__ft = []`);
        // the 3D scene's import motion nodes (`importedMotionNodes`): each wheel's running angle, before W
        // and while it is held (a wheel row that turns changes its angle; Low's effects turn none)
        if (view === '3d') dv.spin0 = await spins();
        win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'W' });
        await sleep(400);
        dv.poseW = await pose();
        if (view === '3d') dv.spinW = await spins();
        await sleep(500);
        win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'W' });
        await sleep(800);
        dv.pose1 = await pose();
        dv.shot1 = await shot(`${p}-drive-${view}-afterW`);
        if (dv.pose0 && dv.pose1) {
          const dx = dv.pose1.x - dv.pose0.x, dy = dv.pose1.y - dv.pose0.y;
          const hr = dv.pose0.h * Math.PI / 180;
          dv.motion = { dist: +Math.hypot(dx, dy).toFixed(2), alongHeading: +(dx * Math.cos(hr) + dy * Math.sin(hr)).toFixed(2), sideways: +(-dx * Math.sin(hr) + dy * Math.cos(hr)).toFixed(2), dirDeg: +(Math.atan2(dy, dx) * 180 / Math.PI).toFixed(1) };
        }
        // a few seconds of driving for frame times
        const pattern = [['S', 900], ['E', 500], ['A', 700], ['W', 900], ['Q', 500], ['D', 700]];
        const end = Date.now() + 6000;
        for (let i = 0; Date.now() < end; i++) { const [k, ms] = pattern[i % pattern.length]; win.webContents.sendInputEvent({ type: 'keyDown', keyCode: k }); await sleep(ms); win.webContents.sendInputEvent({ type: 'keyUp', keyCode: k }); }
        // a page that navigated or reloaded meanwhile has no frame list (null): no frame times, not a crash
        const ft = ((await js(`JSON.stringify(window.__ft)`).then(JSON.parse)) || []).map((f) => f.d).sort((a, b) => a - b);
        await js(`window.__ft = null`);
        dv.frames = ft.length ? { n: ft.length, medianMs: +ft[ft.length >> 1].toFixed(2), p95Ms: +ft[Math.floor(ft.length * 0.95)].toFixed(2), maxMs: +ft[ft.length - 1].toFixed(2) } : null;
        Object.assign(dv, await longTasks('window.__t4'));
        dv.shot2 = await shot(`${p}-drive-${view}-moved`);
        // a launcher: aim assist off, a POLLEN and the robot's own NECTAR put in the hopper (a double turret
        // throws one from each), fire held; the elements in flight, the turret headings and the 3D turret nodes
        if (GAME === 'biobuzz' && (await js(`(() => { const c = ${ctl}; const k = c && c.world.robots[0].spec.bbMech?.launcher?.kind; return !!k && k !== 'none'; })()`))) {
          const turretState = () => js(`(() => { const c = ${ctl}; const r = c && c.world.robots[0]; if (!r) return null; const d = (v) => (typeof v === 'number' ? +(v * 180 / Math.PI).toFixed(1) : null); return { kind: r.spec.bbMech?.launcher?.kind, yaw: r.spec.imported?.mech?.shooterYawDeg ?? null, rx: +r.pos.x.toFixed(1), ry: +r.pos.y.toFixed(1), chassis: d(r.heading), turret: d(r.turretHeading), turret2: d(r.bbTurret2Heading), hopper: [...r.hopper], flying: c.world.balls.filter((b) => b.state.kind === 'flight').map((b) => ({ color: b.color, x: +b.pos.x.toFixed(1), y: +b.pos.y.toFixed(1), z: +(b.z ?? 0).toFixed(1), dir: b.vel && Math.hypot(b.vel.x, b.vel.y) > 1 ? +(Math.atan2(b.vel.y, b.vel.x) * 180 / Math.PI).toFixed(1) : null })) }; })()`);
          const turretNodes = async () => (view === '3d' ? ((await spins())?.nodes ?? []).filter((n) => n.role === 'turret') : null);
          dv.turret0 = await turretState();
          dv.turretNodes0 = await turretNodes();
          // turn the chassis: a turret that holds its aim turns against it
          win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'E' });
          await sleep(700);
          win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'E' });
          await sleep(900);
          dv.turret1 = await turretState();
          dv.turretNodes1 = await turretNodes();
          // fire what the hopper holds (the preloads), then a POLLEN and the robot's own NECTAR, fire again: a
          // double turret throws the NECTAR from its second turret
          const fire = async (label) => {
            win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Space' });
            let peak = null;
            let pic = null;
            for (let i = 0; i < 10; i++) {
              await sleep(120);
              const s = await turretState();
              if (s && (!peak || s.flying.length > peak.flying.length)) peak = s;
              if (s && s.flying.length && i >= 2 && !pic) pic = await shot(`${p}-drive-${view}-${label}`);
            }
            win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Space' });
            if (!pic) pic = await shot(`${p}-drive-${view}-${label}`);
            await sleep(1500);
            return { peak, pic };
          };
          await js(`(() => { const c = ${ctl}; const r = c && c.world.robots[0]; if (r) r.aimAssist = false; return 1; })()`);
          const f1 = await fire('shot');
          dv.fired = f1.peak;
          dv.shotFire = f1.pic;
          dv.loaded = await js(`(async () => { const c = ${ctl}; const r = c && c.world.robots[0]; if (!r) return null; const el = await import('/src/games/biobuzz/elements.ts'); const want = ['yellow', r.alliance === 'red' ? 'red' : 'blue']; const got = []; for (const color of want) { const b = c.world.balls.filter((x) => x.state.kind !== 'held' && x.state.kind !== 'flight' && x.color === color).sort((p, q) => (p.state.kind === 'ground' ? 0 : 1) - (q.state.kind === 'ground' ? 0 : 1) || Math.hypot(p.pos.x - r.pos.x, p.pos.y - r.pos.y) - Math.hypot(q.pos.x - r.pos.x, q.pos.y - r.pos.y))[0]; let ok = !!b && el.capturePollen(c.world, r, b); if (b && !ok && r.hopper.length < 4) { b.state = { kind: 'held', robot: r.id, slot: r.hopper.length, lx: 0, ly: 0, side: 0 }; b.vel = { x: 0, y: 0 }; b.z = 0; b.vz = 0; r.hopper.push(b.color); ok = 'placed'; } got.push(color + ':' + ok); } return { got, hopper: [...r.hopper] }; })()`);
          await sleep(300);
          const f2 = await fire('shot2');
          dv.fired2 = f2.peak;
          dv.shotFire2 = f2.pic;
          dv.turret2 = await turretState();
        }
        Object.assign(dv, stopPeaks());
        dv.consoleErrors = results.console.filter((l) => /^(error|3):/.test(l)).length;
        log(JSON.stringify(dv));
        dump();
      }
    }
  }

  if (PHASES.includes('flipback') && FLIP) {
    const f = imported.find((x) => x.p === 'flipped');
    if (f && (await openSaved(f.rec.id))) {
      const titles = (await entryTitles()).filter((x) => /^Shot/.test(x));
      const before = await shotsOf();
      await openEntry(titles[Number(FLIP)]);
      await sleep(400);
      const c = await click('.ds-import-moving-edit .ds-btn', 'Flip', true);
      const after = await waitShots(before);
      const rows = await rowsOf();
      const sv = await saveHere();
      ed('flip back', { click: c, before, after, aim: rows.filter((g) => g.role === 'turret').map((g) => g.aimDeg ?? null), facesAsRead: asRead ? await meshFaces(asRead.id) : null, facesBack: await meshFaces(f.rec.id), saved: sv.left });
    } else ed('flip back: nothing to open', { have: imported.map((x) => x.p) });
  }
  if (results.edits) { results.consoleErrors = errorsNow(); log('console errors', errorsNow()); dump(); }

  // `--phases up --ups +z,-y --details Light`: read once, then each Up axis in turn: what the Model step says
  // and the four views, then the steps to Review (is the guess the editor made the right one?)
  if (PHASES.includes('up')) {
    await freshDevice();
    const r = await dropFile(DETAILS[0]);
    log('up: read', JSON.stringify({ ok: r.ok, s: r.toModelS }));
    const ups = argOf('ups', '+z').split(',');
    results.up = [];
    for (const u of ups) {
      const v = await js(`(() => { const s = document.querySelector('#ri-up select'); if (!s) return 'no select'; const o = [...s.options].find((x) => x.value === ${JSON.stringify(u)}); if (!o) return 'no option: ' + [...s.options].map((x) => x.value).join(','); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, o.value); s.dispatchEvent(new Event('change', { bubbles: true })); return 'ok'; })()`);
      await sleep(1500);
      await until(`!/Measuring/.test(document.querySelector('.ds-import-body .ds-panel-title')?.textContent ?? '') && ${saveReady}`, 300000);
      await sleep(2500);
      const row = { up: u, set: v, model: await modelFacts(), cams: await cams(`up${u.replace(/[^a-z0-9]/gi, '')}`) };
      row.steps = await walkSteps(`up${u.replace(/[^a-z0-9]/gi, '')}`);
      row.review = await js(`[...document.querySelectorAll('.ds-import-checks li')].map((l) => l.className + ': ' + l.textContent.replace(/\\s+/g, ' ').trim())`);
      row.motion = await js(`[...document.querySelectorAll('.ds-import-body .ds-motion-row, .ds-import-body [class*=motion] li')].map((x) => x.textContent.replace(/\\s+/g, ' ').trim()).slice(0, 30)`);
      await js(`document.querySelectorAll('.ds-import-steps .ds-tab')[0]?.click()`);
      await sleep(800);
      results.up.push(row);
      log('up', JSON.stringify({ up: u, set: v, facts: row.model.facts, front: row.model.front, review: row.review }));
      dump();
    }
  }

  // `--phases detail --details Light,Full`: read at the first Detail, Review, then the second Detail from the
  // Model step; what Review, the facts and Moving parts say after the re-read, and after Find moving parts;
  // then Save (if it can), re-open, Duplicate, Delete
  if (PHASES.includes('detail')) {
    await freshDevice();
    const step = (i) => js(`document.querySelectorAll('.ds-import-steps .ds-tab')[${i}]?.click()`);
    const settled = `!/^(Reading|Preparing|Measuring|Looking)/.test(document.querySelector('.ds-import-body .ds-panel-title')?.textContent ?? 'Reading') && !document.querySelector('.rec-track')`;
    const snap = async (label) => {
      await step(3); await sleep(1500);
      await until(settled, 300000);
      const moving = (await bodyText('.ds-import-body')).replace(/\n+/g, ' | ').slice(0, 900);
      const sMove = await shot(`detail-${label}-moving`);
      await step(4); await sleep(1500);
      await until(settled, 300000);
      await sleep(1500);
      const o = { label, title: await panelTitle(), review: await js(`[...document.querySelectorAll('.ds-import-checks li')].map((l) => l.className + ': ' + l.textContent.replace(/\\s+/g, ' ').trim())`), moving, shots: [sMove, await shot(`detail-${label}-review`)] };
      await step(0); await sleep(1000);
      o.facts = (await modelFacts()).facts;
      o.modelShot = await shot(`detail-${label}-model`);
      log('detail', JSON.stringify(o));
      (results.detailFlow ??= []).push(o);
      dump();
      return o;
    };
    const r = await dropFile(DETAILS[0]);
    log('detail: first read', JSON.stringify({ ok: r.ok, s: r.toModelS }));
    await snap(`read-${DETAILS[0]}`);
    const t = Date.now();
    log('detail: click', await click('#ri-detail .ds-opt', DETAILS[1]));
    await sleep(1000);
    await until(settled, 1800000);
    await sleep(3000);
    log('detail: re-read took', (Date.now() - t) / 1000);
    await snap(`reread-${DETAILS[1]}`);
    await step(3); await sleep(1000);
    log('detail: find moving parts', await click('.ds-import-body .ds-btn', 'Find moving parts', true));
    await sleep(2000);
    await until(settled, 300000);
    await snap(`refind-${DETAILS[1]}`);
    // Save, then the library actions
    const can = await until(saveReady, 30000);
    const s5 = { canSave: can };
    if (can) {
      const before = new Set((await lib('robots')).map((x) => x.id));
      await click('#ri-save-head', null);
      await until(`!location.pathname.includes('/import')`, 300000);
      await sleep(1500);
      const mine = (await lib('robots')).find((x) => !before.has(x.id));
      s5.saved = !!mine;
      if (mine) {
        const tr = Date.now();
        await win.loadURL(`${BASE}/${GAME}/configure/robot/import/${mine.id}`);
        s5.reopened = await until(`${modelReady}`, 600000);
        s5.reopenS = +((Date.now() - tr) / 1000).toFixed(1);
        await sleep(2000);
        s5.reopenFacts = (await modelFacts()).facts;
        await js(`document.querySelector('.ds-back')?.click()`);
        await until(`location.pathname.endsWith('/configure/robot')`, 15000);
        await sleep(2000);
        s5.dup = await click('.ds-panel .ds-btn', 'Duplicate', true);
        await sleep(5000);
        const recs = await lib('robots');
        s5.afterDup = recs.length;
        const dupe = recs.find((x) => x.id !== mine.id);
        if (dupe) {
          s5.dupName = dupe.name;
          s5.dupMeshSame = (await fileOf(`${dupe.id}:mesh`)) === (await fileOf(`${mine.id}:mesh`));
        }
        s5.dupShot = await shot('detail-duplicated');
        s5.del = await click('.ds-panel .ds-btn', 'Delete', true);
        await until(`!!document.querySelector('.ds-modal')`, 8000);
        s5.delDialog = await js(`document.querySelector('.ds-modal')?.innerText.replace(/\\s+/g, ' ') ?? null`);
        await js(`[...document.querySelectorAll('.ds-modal .ds-btn')].find((x) => x.textContent.trim() === 'Delete')?.click()`);
        await sleep(2500);
        const left = await lib('robots');
        s5.afterDel = left.map((x) => x.name);
        s5.filesLeft = await js(`new Promise((res) => { const q = indexedDB.open('decodesim.robots'); q.onsuccess = () => { const r = q.result.transaction('files', 'readonly').objectStore('files').getAllKeys(); r.onsuccess = () => res(r.result.map(String)); r.onerror = () => res([]); }; })`);
        s5.delShot = await shot('detail-deleted');
      }
    }
    results.libraryFlow = s5;
    log('library', JSON.stringify(s5));
    dump();
  }

  if (PHASES.includes('stress')) {
    const st = (name, o) => { results.stress.push({ name, ...o }); log(name, JSON.stringify(o)); dump(); };
    // S1 Back in the middle of the read
    {
      await win.loadURL(`${BASE}/${GAME}/configure/robot/import`);
      await until(`document.querySelector('${DROP}')`, 30000);
      await sleep(600);
      await click('.ds-import-before .ds-opt', 'Full');
      const m0 = memNow();
      startPeaks();
      await setInputFile(DROP, FILE);
      await sleep(500);
      if (await js(`!!document.getElementById('ri-start')`)) await click('#ri-start', null);
      // wait until the read is well under way (a progress bar and a third of the way, or 25 s)
      await until(`document.querySelector('.rec-track')`, 60000);
      await sleep(Number(argOf('backAfterMs', '25000')));
      const mid = { label: await js(`document.querySelector('.ds-import-drop .od')?.textContent ?? null`), workers: await workersAlive(), mem: memNow() };
      const tb = Date.now();
      await js(`document.querySelector('.ds-back')?.click()`);
      await until(`location.pathname.endsWith('/configure/robot')`, 15000);
      const backS = (Date.now() - tb) / 1000;
      await sleep(2500);
      const alive2 = await workersAlive();
      await sleep(5000);
      await js(`window.gc && window.gc()`);
      await sleep(3000);
      const m1 = memNow();
      const peaksBack = stopPeaks();
      const cards = await js(`[...document.querySelectorAll('.ds-opt-add, .ds-robot-card')].map((c) => c.textContent.trim().slice(0, 60))`);
      const s1 = await shot('stress-back-midread');
      st('S1 Back mid-read (Full)', { mid, backS, workersAlive2_5s: alive2, workersAlive8s: await workersAlive(), memBefore: m0, memAfter10s: m1, ...peaksBack, cards, resumeCard: cards.some((c) => /Resume import/.test(c)), shot: s1 });
    }
    // S2 a robot read, an edit, then Replace with the same file at Light (another robot when --file2 is given)
    {
      const r = await dropFile('Light');
      if (r.ok) {
        // an edit: Track width + 0.5
        await js(`(() => { const f = [...document.querySelectorAll('#ri-wheels .ds-field')].find((x) => /Track width/.test(x.textContent)); const i = f?.querySelector('input'); if (!i) return; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, String(Number(i.value) + 0.5)); i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); })()`);
        await sleep(1200);
        const other = argOf('file2', FILE);
        const t0 = Date.now();
        const okSet = await setInputFile('.ds-import-filerow input[type=file]', other);
        await sleep(800);
        const staged = { start: await js(`!!document.getElementById('ri-start')`), keep: await js(`!!document.getElementById('ri-keep')`), text: (await bodyText('.ds-import-body')).slice(0, 400) };
        const s2a = await shot('stress-replace-staged');
        if (staged.start) await click('#ri-start', null);
        const done = await until(`${modelReady} && ${saveReady}`, 1800000);
        st('S2 Replace mid-edit', { okSet, staged, done, s: +((Date.now() - t0) / 1000).toFixed(1), after: await modelFacts(), shots: [s2a, await shot('stress-replace-done')] });
        // S3 Detail changed on Review (Light → Full), from the Model step's Detail with Review open first
        await js(`document.querySelectorAll('.ds-import-steps .ds-tab')[4]?.click()`);
        await sleep(1500);
        const rv0 = await js(`[...document.querySelectorAll('.ds-import-checks li')].map((l) => l.textContent.replace(/\\s+/g, ' ').trim())`);
        await js(`document.querySelectorAll('.ds-import-steps .ds-tab')[0]?.click()`);
        await sleep(800);
        startPeaks();
        const t3 = Date.now();
        const c3 = await click('#ri-detail .ds-opt', 'Full');
        await sleep(300);
        await js(`document.querySelectorAll('.ds-import-steps .ds-tab')[4]?.click()`);
        await sleep(500);
        const during = { title: await panelTitle(), foot: await js(`[...document.querySelectorAll('.ds-import-foot .ds-btn')].map((b) => b.textContent.trim() + (b.disabled ? ' (disabled: ' + b.title + ')' : ''))`) };
        const done3 = await until(`!/^Reading|Preparing|Measuring/.test(document.querySelector('.ds-import-body .ds-panel-title')?.textContent ?? 'Reading') && ${saveReady}`, 1800000);
        await sleep(1500);
        st('S3 Detail Light→Full with Review open', { click: c3, during, done: done3, s: +((Date.now() - t3) / 1000).toFixed(1), ...stopPeaks(), tab: await js(`[...document.querySelectorAll('.ds-import-steps .ds-tab')].findIndex((t) => t.classList.contains('on'))`), reviewBefore: rv0, reviewAfter: await js(`[...document.querySelectorAll('.ds-import-checks li')].map((l) => l.textContent.replace(/\\s+/g, ' ').trim())`), shot: await shot('stress-detail-reread') });
        // S4 a reload mid-edit, then Resume
        await js(`document.querySelectorAll('.ds-import-steps .ds-tab')[0]?.click()`);
        await sleep(600);
        await js(`(() => { const f = [...document.querySelectorAll('#ri-wheels .ds-field')].find((x) => /Wheelbase/.test(x.textContent)); const i = f?.querySelector('input'); if (!i) return; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, String(Number(i.value) - 0.5)); i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); })()`);
        await sleep(1200);
        const wb0 = await js(`[...document.querySelectorAll('#ri-wheels .ds-field')].find((x) => /Wheelbase/.test(x.textContent))?.querySelector('input')?.value ?? null`);
        startPeaks();
        const t4 = Date.now();
        await win.loadURL(`${BASE}/${GAME}/configure/robot`);
        await until(`[...document.querySelectorAll('.ds-opt-add')].some((c) => /Resume import/.test(c.textContent))`, 20000);
        const card = await js(`[...document.querySelectorAll('.ds-opt-add')].map((c) => c.textContent.trim().slice(0, 80))`);
        await js(`[...document.querySelectorAll('.ds-opt-add')].find((c) => /Resume import/.test(c.textContent))?.click()`);
        const back4 = await until(`${modelReady}`, 900000);
        await sleep(2000);
        const wb1 = await js(`[...document.querySelectorAll('#ri-wheels .ds-field')].find((x) => /Wheelbase/.test(x.textContent))?.querySelector('input')?.value ?? null`);
        st('S4 reload mid-edit, Resume', { card, restored: back4, s: +((Date.now() - t4) / 1000).toFixed(1), ...stopPeaks(), wheelbaseBefore: wb0, wheelbaseAfter: wb1, detail: (await modelFacts()).detail, title: await panelTitle(), shot: await shot('stress-resumed') });
        // S5 save, re-open, duplicate, export, delete
        await until(saveReady, 300000);
        const before = new Set((await lib('robots')).map((x) => x.id));
        await click('#ri-save-head', null);
        await until(`!location.pathname.includes('/import')`, 900000);
        await sleep(1500);
        const recs = await lib('robots');
        const mine = recs.find((x) => !before.has(x.id));
        const s5 = { saved: !!mine, records: recs.length };
        if (mine) {
          const tr = Date.now();
          await win.loadURL(`${BASE}/${GAME}/configure/robot/import/${mine.id}`);
          s5.reopened = await until(`${modelReady}`, 900000);
          s5.reopenS = +((Date.now() - tr) / 1000).toFixed(1);
          s5.reopenFacts = await modelFacts();
          await js(`document.querySelector('.ds-back')?.click()`);
          await until(`location.pathname.endsWith('/configure/robot')`, 15000);
          await sleep(1500);
          s5.dup = await click('.ds-panel .ds-btn', 'Duplicate', true);
          await sleep(4000);
          const recs2 = await lib('robots');
          s5.afterDup = recs2.length;
          const dupe = recs2.find((x) => !before.has(x.id) && x.id !== mine.id);
          if (dupe) s5.dupMeshSame = (await fileOf(`${dupe.id}:mesh`)) === (await fileOf(`${mine.id}:mesh`));
          s5.dupShot = await shot('stress-duplicated');
          s5.del = await click('.ds-panel .ds-btn', 'Delete', true);
          await until(`!!document.querySelector('.ds-modal')`, 8000);
          s5.delDialog = await js(`document.querySelector('.ds-modal')?.innerText.replace(/\\s+/g, ' ') ?? null`);
          await js(`[...document.querySelectorAll('.ds-modal .ds-btn')].find((x) => x.textContent.trim() === 'Delete')?.click()`);
          await sleep(2500);
          s5.afterDel = (await lib('robots')).length;
          s5.filesLeft = await js(`new Promise((res) => { const q = indexedDB.open('decodesim.robots'); q.onsuccess = () => { const r = q.result.transaction('files', 'readonly').objectStore('files').getAllKeys(); r.onsuccess = () => res(r.result.map(String)); r.onerror = () => res([]); }; })`);
          s5.delShot = await shot('stress-deleted');
        }
        st('S5 save, reopen, duplicate, delete', s5);
      } else st('S2 skipped: Light read failed', r);
    }
  }
  dump();
  log('\nDONE');
  app.exit(0);
});

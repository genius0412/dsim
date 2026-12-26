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
  window.Worker = function (u, o) { const w = new W(u, o); const rec = { url: String(u).split('/').pop().split('?')[0], alive: true }; window.__workers.push(rec); const t = w.terminate.bind(w); w.terminate = () => { rec.alive = false; t(); }; const pm = w.postMessage.bind(w); w.postMessage = (m, x) => { try { if (m && m.kind === 'find' && m.search && m.search.kind === 'motion' && !(m.search.have || []).length && !m.search.still) (window.__finds = window.__finds || []).push(JSON.stringify([m.frame, m.search])); } catch {} return pm(m, x); }; return w; };
  window.Worker.prototype = W.prototype;
})();`;

app.whenReady().then(async () => {
  // `--partition persist:<name>`: a library kept between runs (a robot saved by one build, opened by the next)
  const win = new BrowserWindow({ width: 1600, height: 1000, show: false, useContentSize: true, webPreferences: { backgroundThrottling: false, offscreen: true, partition: argOf('partition', `cadfield-${Date.now()}`) } });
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
    await js(`localStorage.clear(); sessionStorage.clear(); localStorage.setItem('decodesim.winter', 'off'); localStorage.setItem('decodesim.theme', 'dark'); localStorage.setItem('decodesim.graphics', JSON.stringify({ preset: 'low', tier: 'low' })); localStorage.setItem('decodesim.view.v2', '2d');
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
  // stored as typed, and Show all hands focus to Hide parts; `--trust` the Phase 2 controls (tags, Reset, Kind,
  // the axle, Isolate, Remove + Find + Restore, a Shot's Reset, Clear, a Tab walk at 720x900), `--trustShots <dir>`
  // their pictures, `--trustSave` the robot saved after for the drive phase; `--fixRound` the Phase 2 fix round (focus
  // after Remove and Reset, no Kind on a wheel or turret, a removed turret through launcher switches, Save, Clear, a
  // ramp's intake back), `--fixSave` the robot saved after Clear, `--lastRound` the last fix round (hinge pin Found,
  // two ramps, a ramp restored, an empty carrier exported and read back), `--guarRound` a long hand sequence then
  // Clear equals a fresh Find moving parts, and Clear after Save and reopen. `--drive a,b` drives only those robots. Each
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
  const TRUST = flag('trust');
  const TRUST_SAVE = flag('trustSave');
  const TRUST_SHOTS = argOf('trustShots', '');
  const FIXR = flag('fixRound');
  const FIXR_SAVE = flag('fixSave');
  const undoLabelOf = () => js(`${EP}.history?.undo ?? null`);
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
          // Speed is under All settings (Phase 2)
          if ((await js(`document.querySelector('.ds-import-moving-all')?.getAttribute('aria-expanded')`)) === 'false') await click('.ds-import-moving-all', null);
          await sleep(300);
          if (!(await rowsNow())[k].follows) {
            const r = await typeInto('Speed', '1.33');
            ty.fields.push({ field: 'Speed', typed: 1.33, type: r, stored: (await rowsNow())[k].amount ?? null });
            undos++;
          }
          // Geared to is a menu under All settings (Phase 2): opened, its first part chosen
          if ((await js(`document.querySelector('.ds-import-moving-all')?.getAttribute('aria-expanded')`)) === 'false') await click('.ds-import-moving-all', null);
          await sleep(300);
          const geared = await js(`(() => { const f = [...document.querySelectorAll('.ds-import-moving-edit .ds-field')].find((x) => x.querySelector('.cap')?.textContent.trim() === 'Geared to'); const b = f?.querySelector('.ds-listbox-btn'); if (!b) return null; b.click(); return 'open'; })()`);
          if (geared !== null) {
            await sleep(300);
            await js(`document.querySelectorAll('.ds-import-moving-more .ds-listbox-pop [role=option]')[1]?.click(); 1`);
          }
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
      if (FIXR) {
        // PHASE 2 FIX ROUND (2026-12-20): Remove and Reset by keyboard keep focus on the list; no Kind on a wheel or a
        // turret; a found turret removed, Double, Single, Find moving parts, Double: every found row live or in
        // Removed each time; one turret restored on a Double and Save (what Save says, where the player looks);
        // Clear brings every row back; Save; a swing made a Ramp and Reset gives the intake back.
        const fx = { steps: {} };
        const setupOf = () => js(`JSON.parse(JSON.stringify(${EP}?.doc?.setup ?? null))`);
        const rowsNow = async () => (await rowsOf()) ?? [];
        const li = (k) => `#ri-mv-r${k}`;
        const openAll = async () => { await js(`[...document.querySelectorAll('.ds-import-moving-sec-t[aria-expanded=false]:not(:disabled)')].forEach((b) => b.click()); 1`); await sleep(300); };
        const openRow = async (k) => { await openAll(); if (!(await js(`!!document.querySelector('${li(k)}.on')`))) { await js(`document.querySelector('${li(k)} .ds-import-moving-row')?.click(); 1`); await sleep(600); } };
        const closeRow = async () => { await js(`document.querySelector('.ds-import-moving li.on .ds-import-moving-row')?.click(); 1`); await sleep(300); };
        const allSettings = async () => { if ((await js(`document.querySelector('.ds-import-moving-all')?.getAttribute('aria-expanded')`)) === 'false') await click('.ds-import-moving-all', null); await sleep(300); };
        const focusLi = () => js(`document.activeElement?.closest('li')?.id ?? (document.activeElement === document.body ? 'BODY' : (document.activeElement?.textContent ?? '').trim().slice(0, 30))`);
        const focusIsRowBtn = () => js(`!!document.activeElement?.classList.contains('ds-import-moving-row')`);
        /** a button in row k's editor pressed by keyboard (focus, then Enter) */
        const pressIn = async (k, text) => {
          const ok = await js(`(() => { const b = [...document.querySelectorAll('${li(k)} .ds-import-moving-edit button')].find((x) => x.textContent.trim() === ${JSON.stringify(text)}); if (!b || b.disabled) return false; b.focus(); return true; })()`);
          if (!ok) return 'missing';
          await key('Enter');
          await sleep(900);
          return 'ok';
        };
        const hasKind = () => js(`[...document.querySelectorAll('.ds-import-moving-more .ds-field .cap')].some((c) => c.textContent.trim() === 'Kind')`);
        const bodiesOf = (rows) => new Set((rows ?? []).flatMap((g) => g.bodies));
        const missingOf = async (want) => { const s = await setupOf(); const have = bodiesOf([...(s?.motion ?? []), ...(s?.removedRows ?? []).map((r) => r.row)]); return [...want].filter((b) => !have.has(b)).length; };
        const snap = async (label) => { const s = await setupOf(); const r = s?.motion ?? []; return { label, n: r.length, turrets: r.filter((g) => g.role === 'turret').map((g) => g.bodies.length), removed: (s?.removedRows ?? []).map((x) => `${x.row.role}x${x.row.bodies.length}@${x.at}${x.label ? ` ${x.label}` : ''}`), kind: await js(`${EP}.spec?.bbMech?.launcher?.kind ?? null`) }; };
        const sw = async (label) => { await tabTo('Mechanisms', 2); const r = await click('.ds-import-body button, .ds-import-body [role=radio], .ds-import-body .ds-opt', label, false); await sleep(2500); await waitFinding(`fix: ${label}`); await tabTo('Moving parts', 3); await sleep(1000); return r; };
        const saveState = () => js(`(() => { const b = document.getElementById('ri-save-head'); const t = document.querySelector('.ds-import-body .ds-panel-title'); return { disabled: b?.disabled ?? null, ariaDisabled: b?.getAttribute('aria-disabled') ?? null, title: b?.title ?? null, status: t?.textContent ?? null, step: document.querySelector('.ds-import-steps .ds-tab[aria-selected=true]')?.textContent ?? null }; })()`);
        const rows0 = await rowsNow();
        const R0 = bodiesOf(rows0);
        fx.asReadSave = await saveState();
        if (flag('switchOnly')) {
          // the launcher switch alone, nothing removed: what each switch's own search gives the turret
          const so = { asRead: await snap('as read') };
          await sw('Double turret');
          so.double = { ...(await snap('double')), missing: await missingOf(R0) };
          await sw('Single turret');
          so.single = { ...(await snap('single')), missing: await missingOf(R0) };
          ed('switch only', so);
        }
        // KIND: none on a wheel or a turret
        {
          const kd = {};
          for (const role of ['wheel', 'turret']) {
            const k = rows0.findIndex((g) => g.role === role);
            if (k < 0) continue;
            await openRow(k);
            await allSettings();
            kd[role] = await hasKind();
            await closeRow();
          }
          const other = rows0.findIndex((g) => !['wheel', 'turret'].includes(g.role));
          if (other >= 0) { await openRow(other); await allSettings(); kd.other = await hasKind(); await closeRow(); }
          kd.ok = kd.wheel !== true && kd.turret !== true && kd.other === true;
          fx.steps.kind = kd;
        }
        // RESET AND REMOVE BY KEYBOARD: Reset stays on the row; Remove goes to the next row in its group
        {
          const fk = {};
          const k = rows0.findIndex((g) => g.found && (g.role === 'roller' || g.role === 'spin' || g.role === 'flywheel'));
          if (k >= 0) {
            await openRow(k);
            fk.flip = await js(`(() => { const i = document.querySelector('${li(k)} .ds-checkline input'); if (!i) return false; i.click(); return true; })()`);
            await sleep(700);
            fk.reset = await pressIn(k, 'Reset');
            fk.afterReset = { li: await focusLi(), rowBtn: await focusIsRowBtn(), exact: JSON.stringify((await rowsNow())[k]) === JSON.stringify(rows0[k]) };
            const nextId = await js(`document.querySelector('${li(k)}')?.nextElementSibling?.id ?? null`);
            const nextBodies = nextId ? rows0[Number(nextId.replace(/\D/g, ''))]?.bodies : null;
            await openRow(k);
            fk.remove = await pressIn(k, 'Remove');
            const fl = await focusLi();
            const at = /^ri-mv-r\d+$/.test(fl) ? (await rowsNow())[Number(fl.replace(/\D/g, ''))] : null;
            fk.afterRemove = { li: fl, rowBtn: await focusIsRowBtn(), isNext: !!at && !!nextBodies && JSON.stringify(at.bodies) === JSON.stringify(nextBodies) };
            await click('#ri-undo', null);
            await sleep(900);
            fk.undone = JSON.stringify(await rowsNow()) === JSON.stringify(rows0);
            fk.ok = fk.reset === 'ok' && fk.afterReset.li === `ri-mv-r${k}` && fk.afterReset.rowBtn && fk.afterReset.exact && fk.remove === 'ok' && fk.afterRemove.rowBtn && (fk.afterRemove.isNext || !nextBodies) && fk.undone;
          }
          fx.steps.focus = fk;
          await closeRow();
        }
        // THE P1 SEQUENCE on a turret build
        const ti = rows0.findIndex((g) => g.role === 'turret' && g.found);
        if (!flag('noP1') && ti >= 0 && (await js(`${EP}.spec?.bbMech?.launcher?.kind ?? null`)) === 'turret') {
          const p1 = { states: [] };
          await openRow(ti);
          p1.remove = await pressIn(ti, 'Remove');
          p1.states.push({ ...(await snap('removed')), missing: await missingOf(R0) });
          p1.toDouble = await sw('Double turret');
          const dRows = await rowsNow();
          p1.states.push({ ...(await snap('double')), missing: await missingOf(R0) });
          p1.toSingle = await sw('Single turret');
          p1.states.push({ ...(await snap('single')), missing: await missingOf(R0) });
          p1.find = await click('#ri-moving .ds-btn', 'Find moving parts', true);
          await sleep(1500);
          await waitFinding('fix: find');
          await sleep(1500);
          p1.states.push({ ...(await snap('found again')), missing: await missingOf(R0) });
          p1.toDouble2 = await sw('Double turret');
          const lastSearch = (await setupOf());
          const D = bodiesOf([...(lastSearch?.motion ?? []), ...(lastSearch?.removedRows ?? []).map((r) => r.row)]);
          p1.states.push({ ...(await snap('double again')), missing: await missingOf(R0), dRowsWere: dRows.length });
          // CLEAR (keyboard, confirmed): every row of the last search back, then one Undo
          await js(`[...document.querySelectorAll('#ri-moving .ds-btn')].find((b) => b.textContent.trim() === 'Clear edits')?.focus(); 1`);
          await key('Enter');
          await sleep(500);
          p1.clearDialog = await js(`document.querySelector('.ds-modal[role=dialog] .ds-dialog-title')?.textContent ?? null`);
          await js(`[...document.querySelectorAll('.ds-modal[role=dialog] .ds-dialog-actions button')].find((b) => b.textContent.trim() === 'Clear')?.focus(); 1`);
          await key('Enter');
          await sleep(1200);
          const sc = await setupOf();
          p1.cleared = { ...(await snap('cleared')), missingVsLast: [...D].filter((b) => !bodiesOf(sc?.motion).has(b)).length, removedLeft: sc?.removedRows?.length ?? 0, allFound: (sc?.motion ?? []).every((g) => g.found && g.aimDeg === undefined) };
          await click('#ri-undo', null);
          await sleep(1200);
          p1.undoClear = await snap('clear undone');
          // one turret restored on the Double: what Save does
          await openAll();
          const rb = await js(`(() => { const b = [...document.querySelectorAll('.ds-import-moving-out button')].find((x) => /Turret/i.test(x.getAttribute('aria-label') || '')); if (!b) return null; b.focus(); return b.getAttribute('aria-label'); })()`);
          p1.restore = rb;
          if (rb) { await key('Enter'); await sleep(1200); }
          p1.states.push({ ...(await snap('one turret restored')), missing: await missingOf(R0) });
          await waitFinding('fix: restored');
          p1.save0 = await saveState();
          p1.saveClick = await click('#ri-save-head', null);
          await sleep(2500);
          p1.save1 = await saveState();
          p1.left1 = await js(`!location.pathname.includes('/import')`);
          p1.focus1 = await js(`(document.activeElement?.textContent ?? '').trim().slice(0, 80)`);
          p1.reviewText = await js(`(document.querySelector('.ds-import-body')?.innerText ?? '').split('\\n').map((l) => l.trim()).filter(Boolean).slice(0, 14)`);
          p1.shotSave = await shot('fix-save-to-review');
          await tabTo('Moving parts', 3);
          p1.ok = p1.states.every((s) => s.missing === 0 || /double|restored/.test(s.label)) && p1.cleared.removedLeft === 0 && p1.cleared.missingVsLast === 0 && p1.cleared.allFound && p1.undoClear.removed.length === 1;
          fx.steps.p1 = p1;
          if (FIXR_SAVE) {
            // back to the build as read (Single turret), Find moving parts, then Save if Review lets it
            await sw('Single turret');
            await click('#ri-moving .ds-btn', 'Find moving parts', true);
            await sleep(1500);
            await waitFinding('fix: find for save');
            await sleep(1500);
            fx.steps.foundForSave = { ...(await snap('found for save')), missing: await missingOf(R0), save: await saveState() };
            const s = fx.steps.foundForSave.save.disabled === false && !/Review/.test(fx.steps.foundForSave.save.title ?? '') ? await saveHere() : { click: 'blocked', left: false, rec: null };
            fx.steps.saved = { click: s.click, left: s.left, id: s.rec?.id ?? null, kind: s.rec?.spec?.bbMech?.launcher?.kind ?? null, turretRows: (s.rec?.setup?.motion ?? []).filter((g) => g.role === 'turret').length };
            if (s.rec) imported.push({ rec: s.rec, p: 'fix' });
          }
        }
        // A SWING (or any found row) MADE A RAMP, THEN RESET: the intake as it was
        if (await js(`location.pathname.includes('/import')`)) await tabTo('Moving parts', 3);
        {
          const rows = await rowsNow();
          const k = (() => { const s = rows.findIndex((g) => g.role === 'swing'); return s >= 0 ? s : rows.findIndex((g) => g.found && g.role === 'roller'); })();
          if (k >= 0 && (await js(`location.pathname.includes('/biobuzz/')`))) {
            const rp = { row: k, role: rows[k].role, intake0: await js(`${EP}.spec?.bbMech?.intake?.kind ?? null`) };
            await openRow(k);
            await allSettings();
            await js(`[...document.querySelectorAll('.ds-import-moving-more .ds-field')].find((f) => f.querySelector('.cap')?.textContent.trim() === 'Kind')?.querySelector('.ds-listbox-btn')?.click(); 1`);
            await sleep(300);
            rp.pick = await js(`(() => { const o = [...document.querySelectorAll('.ds-import-moving-more .ds-listbox-pop [role=option]')].find((x) => x.textContent.trim() === 'Ramp'); if (!o) return false; o.click(); return true; })()`);
            await sleep(900);
            rp.made = { role: (await rowsNow())[k]?.role, intake: await js(`${EP}.spec?.bbMech?.intake?.kind ?? null`), rampFrom: !!(await rowsNow())[k]?.rampFrom };
            rp.reset = await pressIn(k, 'Reset');
            rp.after = { role: (await rowsNow())[k]?.role, intake: await js(`${EP}.spec?.bbMech?.intake?.kind ?? null`), exact: JSON.stringify((await rowsNow())[k]) === JSON.stringify(rows[k]) };
            rp.ok = rp.pick && rp.made.role === 'ramp' && rp.after.role === rp.role && rp.after.intake === rp.intake0 && rp.after.exact;
            fx.steps.rampReset = rp;
            await closeRow();
          }
        }
        if (flag('fixSaveEnd')) {
          const s = await saveHere();
          fx.steps.savedEnd = { click: s.click, left: s.left, id: s.rec?.id ?? null, intake: s.rec?.mech?.intake?.kind ?? null, ramp: (s.rec?.setup?.motion ?? []).filter((g) => g.role === 'ramp').length };
          if (s.rec) imported.push({ rec: s.rec, p: 'fix' });
        }
        if (flag('lastRound')) {
          // PHASE 2 LAST FIX ROUND (2026-12-20): Found on a hinge pin clears a picked pin; two ramp rows, one removed,
          // the intake stays a ramp; a ramp row removed and restored, the intake follows in one step; a removed row
          // whose carrier is empty exports and reads back
          const lr = {};
          const K2 = (v) => JSON.stringify(v);
          const J0 = K2;
          const undoTo = async (want, max = 8) => { for (let i = 0; i < max && K2(await rowsNow()) !== K2(want); i++) { await click('#ri-undo', null); await sleep(900); } return K2(await rowsNow()) === K2(want); };
          const intakeNow = () => js(`${EP}.spec?.bbMech?.intake?.kind ?? null`);
          const kindTo = async (k, label) => {
            await openRow(k);
            await allSettings();
            await js(`[...document.querySelectorAll('.ds-import-moving-more .ds-field')].find((f) => f.querySelector('.cap')?.textContent.trim() === 'Kind')?.querySelector('.ds-listbox-btn')?.click(); 1`);
            await sleep(300);
            const ok = await js(`(() => { const all = [...document.querySelectorAll('.ds-import-moving-more .ds-listbox-pop [role=option]')]; const o = all.find((x) => x.textContent.trim() === ${JSON.stringify(label)}); if (!o) return all.map((x) => x.textContent.trim()).join('|') || false; o.click(); return true; })()`);
            await sleep(900);
            return ok;
          };
          const pinSeg = (text) => js(`(() => { const g = document.querySelector('.ds-import-moving-edit .ds-segs[aria-label="Hinge pin"]'); const b = g && [...g.querySelectorAll('.ds-seg')].find((x) => x.textContent.trim() === ${JSON.stringify(text)}); if (!b) return 'missing'; b.click(); return 'ok'; })()`);
          const rowsA = await rowsNow();
          const k = rowsA.findIndex((g) => g.found && g.role === 'roller');
          if (k >= 0) {
            // 1. HINGE PIN: pick one, then Picked part (picking again), then Found: the pin goes
            const pin = {};
            pin.kind = await kindTo(k, 'Folding part');
            pin.aPart = await pinSeg('A part');
            await sleep(400);
            for (const b of rowsA.flatMap((g, j) => (j === k ? [] : g.bodies)).slice(0, 40)) {
              pin.view = await clickBody(b, false);
              if (pin.view) { pin.clicked = b; break; }
            }
            await sleep(600);
            pin.picked = (await rowsNow())[k]?.axisBody ?? null;
            pin.again = await pinSeg('Picked part');
            await sleep(400);
            pin.picking = await js(`!!document.querySelector('.ds-import-moving-edit .ds-segs[aria-label="Hinge pin"] .ds-seg.on') && [...document.querySelectorAll('.ds-import-moving-edit .ds-segs[aria-label="Hinge pin"] .ds-seg.on')].map((b) => b.textContent.trim()).join('|')`);
            pin.found = await pinSeg('Found');
            await sleep(600);
            pin.after = (await rowsNow())[k]?.axisBody ?? null;
            pin.foundOn = await js(`[...document.querySelectorAll('.ds-import-moving-edit .ds-segs[aria-label="Hinge pin"] .ds-seg')].find((b) => b.textContent.trim() === 'Found')?.getAttribute('aria-pressed') ?? null`);
            pin.undo = await undoTo(rowsA);
            pin.ok = pin.kind === true && typeof pin.picked === 'number' && pin.after === null && pin.foundOn === 'true' && pin.undo;
            lr.pin = pin;
            await closeRow();
            // 2. TWO RAMPS: one made by Kind (the intake switches), one added; the first removed, the intake stays
            const two = { intake0: await intakeNow() };
            two.kind = await kindTo(k, 'Ramp');
            two.afterKind = await intakeNow();
            two.add = await addVia('Intake', 'Ramp');
            two.rows = (await rowsNow()).filter((g) => g.role === 'ramp').length;
            await closeRow();
            await openRow(k);
            two.remove = await pressIn(k, 'Remove');
            two.afterRemove = { intake: await intakeNow(), ramps: (await rowsNow()).filter((g) => g.role === 'ramp').length };
            two.undo = await undoTo(rowsA);
            two.intakeBack = await intakeNow();
            two.ok = two.kind === true && two.afterKind === 'ramp' && two.rows === 2 && two.remove === 'ok' && two.afterRemove.intake === 'ramp' && two.afterRemove.ramps === 1 && two.undo && two.intakeBack === two.intake0;
            lr.twoRamps = two;
            await closeRow();
            // 3. A RAMP ROW REMOVED, THEN RESTORED: the intake follows, Restore is one undo step
            const rr = { intake0: await intakeNow() };
            rr.kind = await kindTo(k, 'Ramp');
            rr.afterKind = await intakeNow();
            rr.remove = await pressIn(k, 'Remove');
            rr.afterRemove = await intakeNow();
            await openAll();
            rr.restore = await js(`(() => { const b = [...document.querySelectorAll('.ds-import-moving-out button')].find((x) => /Ramp/i.test(x.getAttribute('aria-label') || '')); if (!b) return null; b.click(); return b.getAttribute('aria-label'); })()`);
            await sleep(1200);
            const back = (await rowsNow()).find((g) => g.role === 'ramp');
            rr.afterRestore = { intake: await intakeNow(), rampFrom: !!back?.rampFrom, undo: await js(`${EP}.history.undo`) };
            await click('#ri-undo', null);
            await sleep(900);
            rr.afterOneUndo = { intake: await intakeNow(), removed: ((await setupOf())?.removedRows ?? []).length };
            rr.undo = await undoTo(rowsA);
            rr.ok = rr.kind === true && rr.afterKind === 'ramp' && rr.remove === 'ok' && rr.afterRemove === rr.intake0 && !!rr.restore && rr.afterRestore.intake === 'ramp' && rr.afterRestore.rampFrom && rr.afterOneUndo.intake === rr.intake0 && rr.afterOneUndo.removed === 1 && rr.undo;
            lr.rampRestore = rr;
            await closeRow();
            // 4. AN EMPTY CARRIER: the roller rides an added Swing with no parts, the roller removed, the Swing
            // removed; the record carries no link, the robot saves, exports and reads back the same
            const ex = {};
            ex.add = await addVia('Other', 'Swinging arm');
            const swi = (await rowsNow()).length - 1;
            await openRow(swi);
            const lend = rowsA.find((g) => g.role === 'wheel')?.bodies[0];
            ex.lendView = lend === undefined ? null : await clickBody(lend, true);
            await sleep(600);
            ex.swingParts = (await rowsNow())[swi]?.bodies ?? null;
            await closeRow();
            await openRow(k);
            await allSettings();
            await js(`[...document.querySelectorAll('.ds-import-moving-more .ds-field')].find((f) => f.querySelector('.cap')?.textContent.trim() === 'Rides on')?.querySelector('.ds-listbox-btn')?.click(); 1`);
            await sleep(300);
            ex.ride = await js(`(() => { const o = [...document.querySelectorAll('.ds-import-moving-more .ds-listbox-pop [role=option]')].find((x) => /Swing/.test(x.textContent)); if (!o) return [...document.querySelectorAll('.ds-import-moving-more .ds-listbox-pop [role=option]')].map((x) => x.textContent.trim()).join('|') || false; o.click(); return true; })()`);
            await sleep(900);
            ex.rideOn = (await rowsNow())[k]?.rideOn ?? null;
            await closeRow();
            await openRow(swi);
            if (lend !== undefined) await clickBody(lend, true);
            await sleep(600);
            ex.swingAfter = (await rowsNow())[swi]?.bodies ?? null;
            await closeRow();
            await openRow(k);
            ex.remove = await pressIn(k, 'Remove');
            const sw2 = (await rowsNow()).findIndex((g) => g.role === 'swing' && !g.found && !g.edited);
            if (sw2 >= 0) { await openRow(sw2); ex.removeSwing = await pressIn(sw2, 'Remove'); }
            const sNow = await setupOf();
            ex.record = sNow?.removedRows ?? null;
            ex.noEmptyLink = (sNow?.removedRows ?? []).every((r) => !(Array.isArray(r.rideOn) && !r.rideOn.length) && !(r.follows && !r.follows.bodies.length));
            const s = await saveHere();
            ex.saved = { click: s.click, left: s.left, id: s.rec?.id ?? null, removed: s.rec?.setup?.removedRows?.length ?? 0 };
            if (s.rec) {
              const n0 = downloads.length;
              let c = 'missing';
              for (let t = 0; t < 60 && c !== 'ok'; t++) { c = await click('.ds-panel .ds-btn', 'Export file', true); if (c !== 'ok') await sleep(500); }
              for (let i = 0; i < 1200 && downloads.length === n0; i++) await sleep(100);
              const dl = downloads[downloads.length - 1];
              ex.export = { click: c, file: downloads.length > n0 ? path.basename(dl.to) : null, state: dl?.state ?? null };
              if (downloads.length > n0 && dl.state === 'completed') {
                const recBefore = (await lib('robots')).find((x) => x.id === s.rec.id);
                await win.loadURL(`${BASE}/${GAME}/configure/robot/import`);
                await until(`document.querySelector('${DROP}')`, 30000);
                await sleep(600);
                await setInputFile(DROP, dl.to);
                await sleep(800);
                if (await js(`!!document.getElementById('ri-start')`)) await click('#ri-start', null);
                const landed = await until(`location.pathname.endsWith('/configure/robot') || document.querySelector('.ds-import-drop [role=alert]') || document.querySelector('.ds-modal')`, 300000);
                await sleep(1500);
                const same = (await lib('robots')).find((x) => x.id === s.rec.id);
                ex.reimport = { landed, alert: await js(`document.querySelector('.ds-import-drop [role=alert]')?.innerText ?? null`), modal: await js(`document.querySelector('.ds-modal')?.innerText ?? null`), sameId: !!same, setupIdentical: !!same && JSON.stringify(same.setup) === JSON.stringify(recBefore.setup), rowsIdentical: !!same && JSON.stringify([same.setup?.motion, same.setup?.removedRows, same.setup?.notMoving]) === JSON.stringify([recBefore.setup?.motion, recBefore.setup?.removedRows, recBefore.setup?.notMoving]), removed: same?.setup?.removedRows?.length ?? 0 };
                if (same) { const a = recBefore.setup ?? {}, b = same.setup ?? {}; ex.reimport.keysChanged = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((x) => JSON.stringify(a[x]) !== JSON.stringify(b[x])).map((x) => `${x}: ${JSON.stringify(a[x] ?? null).slice(0, 200)} -> ${JSON.stringify(b[x] ?? null).slice(0, 200)}`); }
              }
            }
            ex.ok = ex.ride === true && ex.rideOn !== null && J0(ex.swingAfter) === '[]' && ex.remove === 'ok' && ex.noEmptyLink && ex.saved.removed === 1 && !!ex.reimport?.rowsIdentical && ex.reimport.removed === 1 && !ex.reimport.alert;
            lr.emptyCarrier = ex;
          }
          lr.errors = errorsNow();
          fx.steps.last = { ...lr, ok: ['pin', 'twoRamps', 'rampRestore', 'emptyCarrier'].every((n) => lr[n]?.ok) && lr.errors === 0 };
        }
        if (flag('guarRound')) {
          // THE GUARANTEE (2026-12-20): a long hand sequence, Clear edits, then Find moving parts: the same rows; Save,
          // reopen, edit, Clear: the list as found again. Every step through the real controls.
          const gr = { steps: [] };
          const J1 = (v) => JSON.stringify(v);
          const st = async (what, r) => { const s = await setupOf(); gr.steps.push({ what, r, rows: (s?.motion ?? []).length, removed: (s?.removedRows ?? []).length, still: (s?.notMoving ?? []).length, found: (s?.foundMotion?.motion ?? []).length }); };
          const kindTo2 = async (k, label) => {
            await openRow(k);
            await allSettings();
            await js(`[...document.querySelectorAll('.ds-import-moving-more .ds-field')].find((f) => f.querySelector('.cap')?.textContent.trim() === 'Kind')?.querySelector('.ds-listbox-btn')?.click(); 1`);
            await sleep(300);
            const ok = await js(`(() => { const o = [...document.querySelectorAll('.ds-import-moving-more .ds-listbox-pop [role=option]')].find((x) => x.textContent.trim() === ${JSON.stringify(label)}); if (!o) return false; o.click(); return true; })()`);
            await sleep(900);
            await closeRow();
            return ok;
          };
          const clearNow = async () => {
            await js(`[...document.querySelectorAll('#ri-moving .ds-btn')].find((b) => b.textContent.trim() === 'Clear edits')?.focus(); 1`);
            await key('Enter');
            await sleep(500);
            await js(`[...document.querySelectorAll('.ds-modal[role=dialog] .ds-dialog-actions button')].find((b) => b.textContent.trim() === 'Clear')?.focus(); 1`);
            await key('Enter');
            await sleep(1500);
          };
          const findNow = async (what) => { const r = await click('#ri-moving .ds-btn', 'Find moving parts', true); await sleep(1500); await waitFinding(what); await sleep(2000); return r; };
          const handSequence = async () => {
            let rows = await rowsNow();
            const ti = rows.findIndex((g) => g.role === 'turret');
            if (ti >= 0 && rows[ti].bodies.length > 1) { await openRow(ti); await st('pick out of turret', await clickBody(rows[ti].bodies[rows[ti].bodies.length - 1], true)); await sleep(600); await closeRow(); }
            rows = await rowsNow();
            const fi = rows.findIndex((g) => g.found && (g.role === 'flywheel' || g.role === 'roller'));
            if (fi >= 0) { await openRow(fi); await st('remove', await pressIn(fi, 'Remove')); await closeRow(); }
            rows = await rowsNow();
            const ki = rows.findIndex((g) => g.found && (g.role === 'roller' || g.role === 'spin'));
            if (ki >= 0) await st('kind', await kindTo2(ki, 'Spinning part') || await kindTo2(ki, 'Intake roller'));
            if ((await js(`${EP}.spec?.bbMech?.launcher?.kind ?? null`)) === 'turret') {
              await st('to Double', await sw('Double turret'));
              rows = await rowsNow();
              const t2 = rows.findIndex((g) => g.role === 'turret' && g.bodies.length > 1);
              if (t2 >= 0) { await openRow(t2); await st('pick out of turret 2', await clickBody(rows[t2].bodies[0], true)); await sleep(600); await closeRow(); }
              await st('to Single', await sw('Single turret'));
            }
            await st('find', await findNow('guar: find'));
            await openAll();
            const rb = await js(`(() => { const b = document.querySelector('.ds-import-moving-out button'); if (!b) return null; b.click(); return b.getAttribute('aria-label'); })()`);
            await sleep(1200);
            await st('restore', rb);
            rows = await rowsNow();
            const ri = rows.findIndex((g) => g.edited);
            if (ri >= 0) { await openRow(ri); await st('reset', await pressIn(ri, 'Reset')); await closeRow(); }
            rows = await rowsNow();
            const ai = rows.findIndex((g) => g.role !== 'wheel' && g.bodies.length);
            if (ai >= 0) { await openRow(ai); await st('remove 2', await pressIn(ai, 'Remove')); await closeRow(); }
          };
          gr.asRead = { rows: (await rowsNow()).length, found: !!(await setupOf())?.foundMotion };
          await handSequence();
          await clearNow();
          const sc = await setupOf();
          const cleared = { rows: J1(sc?.motion ?? []), removed: sc?.removedRows?.length ?? 0, still: sc?.notMoving?.length ?? 0, sameAsFound: J1(sc?.motion) === J1(sc?.foundMotion?.motion) };
          await findNow('guar: fresh find');
          const fresh = J1((await rowsNow()) ?? []);
          gr.clearEqualsFind = cleared.rows === fresh;
          gr.cleared = { removed: cleared.removed, still: cleared.still, sameAsFound: cleared.sameAsFound };
          if (!gr.clearEqualsFind) gr.diff = { cleared: cleared.rows.slice(0, 600), fresh: fresh.slice(0, 600) };
          gr.foundBytes = J1((await setupOf())?.foundMotion ?? null).length;
          // Save, reopen, edit, Clear: the list as found travelled with the robot
          await handSequence();
          const sv = await saveHere();
          gr.saved = { left: sv.left, id: sv.rec?.id ?? null, foundSaved: !!sv.rec?.setup?.foundMotion, foundBytes: J1(sv.rec?.setup?.foundMotion ?? null).length };
          if (sv.rec) {
            await win.loadURL(`${BASE}/${GAME}/configure/robot/import/${sv.rec.id}`);
            gr.reopened = await until(modelReady, 900000);
            await until(saveReady, 300000);
            await tabTo('Moving parts', 3);
            await sleep(1500);
            const s0 = await setupOf();
            gr.reopenFound = !!s0?.foundMotion;
            await clearNow();
            const s1 = await setupOf();
            gr.reopenClear = { exact: J1(s1?.motion) === J1(s0?.foundMotion?.motion), removed: s1?.removedRows?.length ?? 0, still: s1?.notMoving?.length ?? 0 };
            const s2 = await saveHere();
            const rec2 = s2.all.find((x) => x.id === sv.rec.id);
            gr.saved2 = { left: s2.left, id: rec2?.id ?? null };
            if (rec2) imported.push({ rec: rec2, p: 'guar' });
          }
          gr.errors = errorsNow();
          gr.ok = gr.clearEqualsFind && gr.cleared.removed === 0 && gr.cleared.still === 0 && gr.cleared.sameAsFound && gr.saved.foundSaved && gr.reopenFound && gr.reopenClear?.exact && gr.reopenClear.removed === 0 && gr.reopenClear.still === 0 && gr.errors === 0;
          fx.steps.guar = gr;
        }
        fx.okSteps = Object.fromEntries(Object.entries(fx.steps).map(([k, s]) => [k, s.ok]));
        ed('fix round', fx);
      }
      if (TRUST) {
        // PHASE 2 ("trust", 2026-12-20): every new control through its real buttons, menus and keys, on the editor as
        // read. Tags, Reset, the Kind menu, the axle pick, Isolate, Remove + Find + Restore, a Shot's Flip + Reset,
        // Clear (Escape first, then confirmed) and its one Undo, a Tab walk at 720x900 with everything open.
        const tr = { steps: {} };
        const K = (v) => JSON.stringify(v, (_, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));
        const setupOf = () => js(`JSON.parse(JSON.stringify(${EP}?.doc?.setup ?? null))`);
        const rowsNow = async () => (await rowsOf()) ?? [];
        const li = (k) => `#ri-mv-r${k}`;
        const tagOf = (g) => (g.edited || (g.found && g.aimDeg !== undefined) ? 'edited' : g.found ? 'found' : 'added');
        const summaryOf = (k) => js(`document.querySelector('${li(k)} .what small')?.textContent ?? null`);
        const openAll = async () => { await js(`[...document.querySelectorAll('.ds-import-moving-sec-t[aria-expanded=false]:not(:disabled)')].forEach((b) => b.click()); 1`); await sleep(300); };
        const openRow = async (k) => { await openAll(); if (!(await js(`!!document.querySelector('${li(k)}.on')`))) { await js(`document.querySelector('${li(k)} .ds-import-moving-row')?.click(); 1`); await sleep(600); } };
        const closeRow = async () => { await js(`document.querySelector('.ds-import-moving li.on .ds-import-moving-row')?.click(); 1`); await sleep(300); };
        const inRow = (k, text) => click(`${li(k)} .ds-import-moving-edit button`, text, true);
        const allSettings = async () => { if ((await js(`document.querySelector('.ds-import-moving-all')?.getAttribute('aria-expanded')`)) === 'false') await click('.ds-import-moving-all', null); await sleep(300); };
        const pickBtn = (label) => `[...document.querySelectorAll('.ds-import-moving-more .ds-field')].find((f) => f.querySelector('.cap')?.textContent.trim() === ${JSON.stringify(label)})?.querySelector('.ds-listbox-btn')`;
        const focusNow = () => js(`document.activeElement === document.body || !document.activeElement ? 'BODY' : ((document.activeElement.getAttribute('aria-label') || document.activeElement.textContent || '').trim().slice(0, 40))`);
        const undoNow = async () => { await click('#ri-undo', null); await sleep(900); };
        const rows0 = await rowsNow();
        const setup0 = await setupOf();
        await openAll();
        // TAGS: every row's line ends with the tag its fields say
        {
          const bad = [];
          for (let k = 0; k < rows0.length; k++) {
            const s = await summaryOf(k);
            if (s !== null && !s.endsWith(` · ${tagOf(rows0[k])}`)) bad.push(`${k}: ${s}`);
          }
          tr.steps.tags = { rows: rows0.length, bad, tags: rows0.map(tagOf) };
        }
        const rollerK = (() => { const i = rows0.findIndex((g) => g.role === 'roller' && g.bodies.length && g.found); return i >= 0 ? i : rows0.findIndex((g) => g.role !== 'wheel' && g.role !== 'turret' && g.bodies.length && g.found); })();
        // EDIT A ROLLER AND RESET IT: Turns the other way, then Reset
        if (rollerK >= 0) {
          const s = { row: rollerK, role: rows0[rollerK].role };
          await openRow(rollerK);
          s.flip = await js(`(() => { const i = document.querySelector('${li(rollerK)} .ds-checkline input'); if (!i) return 'missing'; i.click(); return 'ok'; })()`);
          await sleep(600);
          const g1 = (await rowsNow())[rollerK];
          s.edited = { flip: g1?.flip ?? null, tag: g1 && tagOf(g1), line: await summaryOf(rollerK), undo: await undoLabelOf() };
          s.resetShown = await js(`!![...document.querySelectorAll('${li(rollerK)} .ds-import-moving-edit button')].find((b) => b.textContent.trim() === 'Reset')`);
          s.reset = await inRow(rollerK, 'Reset');
          await sleep(600);
          const g2 = (await rowsNow())[rollerK];
          s.after = { exact: K(g2) === K(rows0[rollerK]), line: await summaryOf(rollerK), undo: await undoLabelOf(), resetGone: !(await js(`!![...document.querySelectorAll('${li(rollerK)} .ds-import-moving-edit button')].find((b) => b.textContent.trim() === 'Reset')`)) };
          s.ok = s.edited.flip === true && s.edited.tag === 'edited' && / · edited$/.test(s.edited.line ?? '') && s.resetShown && s.after.exact && / · found$/.test(s.after.line ?? '') && s.after.resetGone;
          tr.steps.reset = s;
          // KIND by keyboard: arrows only move, Escape closes (focus back on the button), Enter picks; one Undo back
          await allSettings();
          const kd = {};
          await js(`${pickBtn('Kind')}?.focus(); 1`);
          kd.focus0 = await focusNow();
          await key('Enter');
          kd.open = await js(`${pickBtn('Kind')}?.getAttribute('aria-expanded')`);
          kd.inList = await js(`document.activeElement?.getAttribute('role')`);
          await key('ArrowDown');
          kd.unchangedByArrows = K(await rowsNow()) === K(rows0);
          await key('Escape');
          kd.afterEscape = { open: await js(`${pickBtn('Kind')}?.getAttribute('aria-expanded')`), focus: await focusNow(), unchanged: K(await rowsNow()) === K(rows0) };
          await key('Enter');
          await key('ArrowDown');
          kd.picking = await js(`document.activeElement?.textContent`);
          await key('Enter');
          await sleep(700);
          const g3 = (await rowsNow())[rollerK];
          kd.changed = { role: g3?.role, sameParts: JSON.stringify(g3?.bodies) === JSON.stringify(rows0[rollerK].bodies), tag: g3 && tagOf(g3), undo: await undoLabelOf(), focus: await focusNow() };
          await undoNow();
          kd.undone = K(await rowsNow()) === K(rows0);
          kd.ok = kd.open === 'true' && kd.inList === 'option' && kd.unchangedByArrows && kd.afterEscape.open === 'false' && kd.afterEscape.unchanged && kd.afterEscape.focus !== 'BODY' && kd.changed.role !== rows0[rollerK].role && kd.changed.sameParts && kd.undone;
          tr.steps.kind = kd;
          // THE AXLE: A part, a click in the 3D view, then Found
          await openRow(rollerK);
          await allSettings();
          const ax = {};
          ax.aPart = await click('.ds-import-moving-more .ds-seg', 'A part', true);
          await sleep(400);
          ax.hint = await js(`document.querySelector('${li(rollerK)} .ds-import-moving-edit > .ds-hint')?.textContent`);
          const others = rows0.flatMap((g, j) => (j === rollerK ? [] : g.bodies)).slice(0, 40);
          for (const b of others) {
            ax.view = await clickBody(b, false);
            if (ax.view) { ax.clicked = b; break; }
          }
          await sleep(600);
          const g4 = (await rowsNow())[rollerK];
          ax.picked = { axisBody: g4?.axisBody ?? null, tag: g4 && tagOf(g4), seg: await js(`[...document.querySelectorAll('.ds-import-moving-more .ds-seg.on')].map((b) => b.textContent.trim())`) };
          ax.found = await click('.ds-import-moving-more .ds-seg', 'Found', true);
          await sleep(500);
          ax.back = K((await rowsNow())[rollerK]) === K(rows0[rollerK]);
          ax.ok = ax.hint === 'Click its axle.' && typeof ax.picked.axisBody === 'number' && ax.picked.tag === 'edited' && ax.back;
          tr.steps.axle = ax;
          // ISOLATE: only the row's parts; Show all brings every part back, focus on Hide parts
          const is = {};
          is.click = await inRow(rollerK, 'Isolate');
          await sleep(600);
          const hid = (await js(`${PP}.hidden()`)) ?? [];
          is.hidden = hid.length;
          is.rowShown = !rows0[rollerK].bodies.some((b) => hid.includes(b));
          is.pressed = await js(`[...document.querySelectorAll('${li(rollerK)} .ds-import-moving-edit button')].find((b) => b.textContent.trim() === 'Isolate')?.getAttribute('aria-pressed')`);
          await js(`[...document.querySelectorAll('${li(rollerK)} .ds-import-moving-edit button')].find((b) => b.textContent.trim() === 'Show all')?.focus(); 1`);
          await key('Enter');
          await sleep(500);
          is.after = { hidden: ((await js(`${PP}.hidden()`)) ?? []).length, focus: await focusNow() };
          is.unchanged = K(await rowsNow()) === K(rows0);
          is.ok = is.hidden > 0 && is.rowShown && is.pressed === 'true' && is.after.hidden === 0 && is.after.focus === 'Hide parts' && is.unchanged;
          tr.steps.isolate = is;
          await closeRow();
        }
        // REMOVE A FOUND ROW (the ramp if there is one), FIND MOVING PARTS, RESTORE (by keyboard)
        {
          const rk = (() => { const r = rows0.findIndex((g) => g.role === 'ramp' && g.found); return r >= 0 ? r : rollerK; })();
          const rm = { row: rk, role: rows0[rk]?.role };
          const gone = rows0[rk]?.bodies ?? [];
          await openRow(rk);
          rm.remove = await inRow(rk, 'Remove');
          await sleep(800);
          const sAfter = await setupOf();
          rm.recorded = sAfter?.removedRows?.length ?? 0;
          rm.section = await js(`document.querySelector('.ds-import-moving-sec[aria-label=Removed] .ds-import-moving-sec-t')?.textContent ?? null`);
          rm.undo = await undoLabelOf();
          rm.find = await click('#ri-moving .ds-btn', 'Find moving parts', true);
          await sleep(1500);
          await waitFinding('trust: find');
          await sleep(1500);
          const afterFind = await rowsNow();
          rm.stillRemoved = !afterFind.some((g) => g.bodies.some((b) => gone.includes(b)));
          rm.recordAfterFind = (await setupOf())?.removedRows?.length ?? 0;
          await openAll();
          await js(`document.querySelector('.ds-import-moving-sec[aria-label=Removed] li button')?.focus(); 1`);
          rm.focusRestore = await focusNow();
          await key('Enter');
          await sleep(900);
          const back = await rowsNow();
          rm.restored = { exact: K(back) === K(rows0), sameParts: JSON.stringify(strip(back)) === JSON.stringify(strip(rows0)), record: (await setupOf())?.removedRows?.length ?? 0, section: await js(`!!document.querySelector('.ds-import-moving-sec[aria-label=Removed]')`), focus: await focusNow() };
          rm.ok = rm.remove === 'ok' && rm.recorded === 1 && rm.stillRemoved && rm.recordAfterFind === 1 && rm.restored.exact && rm.restored.record === 0 && !rm.restored.section && rm.restored.focus !== 'BODY';
          tr.steps.removeFindRestore = rm;
        }
        // A SHOT FLIPPED ON A TURRET, THEN RESET ON ITS ROW (the second turret on a double)
        {
          const shots = (await shotsOf()) ?? [];
          const turrets = shots.filter((s) => typeof s.key === 'number');
          if (turrets.length) {
            const pick = turrets[Math.min(1, turrets.length - 1)];
            const sh = { turret: pick.key, of: turrets.length };
            const titles = (await entryTitles()).filter((x) => /^Shot/.test(x));
            const fixedFirst = shots[0] && shots[0].key === 'fixed' ? 1 : 0;
            await openEntry(titles[turrets.indexOf(pick) + fixedFirst]);
            await sleep(400);
            sh.flip = await click('.ds-import-moving-edit .ds-btn', 'Flip', true);
            await sleep(800);
            const g = (await rowsNow())[pick.key];
            sh.flipped = { aim: g?.aimDeg ?? null, tag: g && tagOf(g), line: await summaryOf(pick.key) };
            await js(`document.querySelector('.ds-import-moving li.on .ds-import-moving-row')?.click(); 1`);
            await sleep(300);
            await openRow(pick.key);
            sh.reset = await inRow(pick.key, 'Reset');
            await sleep(800);
            const g2 = (await rowsNow())[pick.key];
            sh.after = { exact: K(g2) === K(rows0[pick.key]), aim: g2?.aimDeg ?? null, line: await summaryOf(pick.key), shot: ((await shotsOf()) ?? []).find((s) => s.key === pick.key)?.deg ?? null, was: pick.deg };
            sh.ok = sh.flip === 'ok' && typeof sh.flipped.aim === 'number' && sh.flipped.tag === 'edited' && sh.after.exact && sh.after.aim === null && Math.abs((sh.after.shot ?? 999) - pick.deg) < 1e-6;
            tr.steps.shotReset = sh;
            await closeRow();
          }
        }
        // SCREENSHOTS (synthetic only): an edited row open with All settings, and the Removed group open
        // the roller's row where it is now (a removal before it moves it up)
        const rollerNow = async () => { const b0 = rows0[rollerK]?.bodies[0]; return (await rowsNow()).findIndex((g) => g.bodies.includes(b0)); };
        const editedAndRemoved = async () => {
          let other = rows0.findIndex((g, j) => j !== rollerK && g.found && g.role !== 'wheel' && g.bodies.length);
          if (other < 0) other = rows0.findIndex((g, j) => j !== rollerK && g.found && g.bodies.length);
          if (other >= 0) { await openRow(other); await inRow(other, 'Remove'); await sleep(600); }
          const rk = await rollerNow();
          await openRow(rk);
          await js(`(() => { const i = document.querySelector('${li(rk)} .ds-checkline input'); if (i && !i.checked) i.click(); return 1; })()`);
          await sleep(400);
          await allSettings();
          await openAll();
        };
        // CLEAR AFTER THREE EDITS: Escape keeps them, Clear confirmed takes them all back, one Undo brings them back
        {
          const cl = {};
          await editedAndRemoved();
          const rowsMid = await rowsNow();
          const rkMid = await rollerNow();
          const kRow = rowsMid.findIndex((g, j) => j !== rkMid && g.found && g.role !== 'wheel' && g.role !== 'turret');
          if (kRow >= 0) {
            await openRow(kRow);
            await allSettings();
            await js(`${pickBtn('Kind')}?.click(); 1`);
            await sleep(300);
            await js(`document.querySelectorAll('.ds-import-moving-more .ds-listbox-pop [role=option]')[1]?.click(); 1`);
            await sleep(700);
          } else {
            // no other row to change the kind of: a wheel turned the other way is the third edit
            const w = rowsMid.findIndex((g, j) => j !== rkMid && g.found && g.bodies.length);
            if (w >= 0) {
              await openRow(w);
              await js(`document.querySelector('${li(w)} .ds-checkline input')?.click(); 1`);
              await sleep(500);
            }
          }
          const sEdited = await setupOf();
          cl.edits = { tags: (sEdited?.motion ?? []).map(tagOf).filter((t) => t !== 'found').length, removed: sEdited?.removedRows?.length ?? 0 };
          await js(`[...document.querySelectorAll('#ri-moving .ds-btn')].find((b) => b.textContent.trim() === 'Clear edits')?.focus(); 1`);
          await key('Enter');
          cl.button = await focusNow();
          await sleep(500);
          cl.dialog = await js(`document.querySelector('.ds-modal[role=dialog] .ds-dialog-title')?.textContent ?? null`);
          await key('Escape');
          await sleep(400);
          cl.afterEscape = { dialog: await js(`!!document.querySelector('.ds-modal[role=dialog]')`), kept: K(await setupOf()) === K(sEdited), focus: await focusNow() };
          await key('Enter');
          await sleep(500);
          cl.dialogAgain = await js(`!!document.querySelector('.ds-modal[role=dialog]')`);
          await js(`[...document.querySelectorAll('.ds-modal .ds-dialog-actions .ds-btn')].find((b) => b.textContent.trim() === 'Clear')?.focus(); 1`);
          await key('Enter');
          cl.confirm = (await js(`!!document.querySelector('.ds-modal[role=dialog]')`)) ? 'open' : 'ok';
          await sleep(900);
          cl.focusAfterClear = await focusNow();
          const sCleared = await setupOf();
          cl.cleared = { exact: K(sCleared?.motion) === K(rows0), removedRows: sCleared?.removedRows ?? null, notMoving: sCleared?.notMoving ?? null, undo: await undoLabelOf(), disabled: await js(`[...document.querySelectorAll('#ri-moving .ds-btn')].find((b) => b.textContent.trim() === 'Clear edits')?.disabled`) };
          await undoNow();
          cl.undone = K(await setupOf()) === K(sEdited);
          cl.ok = cl.button === 'Cancel' && cl.edits.tags + cl.edits.removed >= (cl.edits.removed ? 3 : 2) && cl.dialog === 'Clear edits?' && !cl.afterEscape.dialog && cl.afterEscape.kept && cl.afterEscape.focus !== 'BODY' && cl.confirm === 'ok' && cl.focusAfterClear !== 'BODY' && cl.cleared.exact && cl.cleared.removedRows === null && cl.cleared.disabled === true && cl.undone;
          tr.steps.clear = cl;
        }
        // KEYBOARD at 720x900 with an edited row, All settings and Removed open (the state Undo left): every new control
        // is reached by Tab, and none ends under the 3D view
        {
          win.setContentSize(720, 900);
          await sleep(1200);
          const rkNow = await rollerNow();
          await openRow(rkNow);
          await allSettings();
          await openAll();
          // Isolate on, so Show all is a control the walk can reach
          await inRow(rkNow, 'Isolate');
          await sleep(400);
          await js(`window.scrollTo(0, 0); document.querySelector('#ri-moving .ds-btn')?.focus(); 1`);
          const where = `(() => { const a = document.activeElement; if (!a || !(a.closest('.ds-import-moving-sec') || a.closest('#ri-moving'))) return null; const r = a.getBoundingClientRect(); const p = document.querySelector('.ds-import-preview').getBoundingClientRect(); return { text: (a.getAttribute('aria-label') || a.textContent || a.value || '').trim().slice(0, 30), top: Math.round(r.top), bottom: Math.round(r.bottom), pTop: Math.round(p.top), pBottom: Math.round(p.bottom) }; })()`;
          const seen = [];
          for (let i = 0; i < 200; i++) {
            const f = await js(where);
            if (!f) { if (i > 0) break; } else seen.push(f);
            await key('Tab');
            await sleep(120);
          }
          const texts = seen.map((f) => f.text);
          const need = ['Clear edits', 'Isolate', 'Show all', 'All settings', 'Reset', 'Remove', 'Restore', 'Kind:'];
          const under = seen.filter((f) => f.top < f.pBottom && f.bottom > f.pTop);
          tr.steps.keyboard = { focused: seen.length, missing: need.filter((n) => !texts.some((t) => t.startsWith(n) || t.includes(n))), under: under.length, worst: under.slice(0, 4), texts };
          tr.steps.keyboard.ok = !tr.steps.keyboard.missing.length && !under.length;
          await inRow(rkNow, 'Show all');
          await sleep(300);
          if (TRUST_SHOTS) {
            fs.mkdirSync(TRUST_SHOTS, { recursive: true });
            const pic = async (name) => { await sleep(900); const img = await win.webContents.capturePage(); fs.writeFileSync(path.join(TRUST_SHOTS, `${name}.png`), img.toPNG()); return name; };
            const out = [];
            await js(`localStorage.setItem('decodesim.theme', 'light'); document.documentElement.dataset.theme = 'light'; 1`);
            await js(`document.querySelector('${li(rkNow)}')?.scrollIntoView({ block: 'start' }); 1`);
            out.push(await pic('moving-720x900-light'));
            for (const [w, h] of [[1440, 900], [1280, 680]]) {
              win.setContentSize(w, h);
              for (const theme of ['light', 'dark']) {
                await js(`localStorage.setItem('decodesim.theme', '${theme}'); document.documentElement.dataset.theme = '${theme}'; 1`);
                await js(`document.querySelector('${li(rkNow)}')?.scrollIntoView({ block: 'start' }); 1`);
                out.push(await pic(`moving-${w}x${h}-${theme}-edited-row`));
                await js(`document.querySelector('.ds-import-moving-sec[aria-label=Removed]')?.scrollIntoView({ block: 'end' }); 1`);
                out.push(await pic(`moving-${w}x${h}-${theme}-removed`));
              }
            }
            await js(`localStorage.setItem('decodesim.theme', 'dark'); document.documentElement.dataset.theme = 'dark'; 1`);
            tr.shots = out;
          }
          win.setContentSize(1600, 1000);
          await sleep(800);
        }
        // back to the rows as found (Clear), then saved for the drive phase
        await click('#ri-moving .ds-btn', 'Clear edits', true);
        await sleep(400);
        await click('.ds-modal .ds-dialog-actions .ds-btn', 'Clear', true);
        await sleep(900);
        tr.final = { asRead: K(await rowsNow()) === K(rows0), setupAsRead: K(await setupOf()) === K(setup0) };
        tr.ok = Object.values(tr.steps).every((s) => s.ok !== false);
        tr.okSteps = Object.fromEntries(Object.entries(tr.steps).map(([k, s]) => [k, s.ok]));
        ed('trust', tr);
        if (TRUST_SAVE) {
          const s = await saveHere();
          ed('trust saved', { click: s.click, left: s.left, id: s.rec?.id, intake: s.rec?.mech?.intake?.kind ?? null, ramp: (s.rec?.setup?.motion ?? []).filter((g) => g.role === 'ramp').length });
          if (s.rec) imported.push({ rec: s.rec, p: 'trust' });
        }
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
            await click('.ds-import-moving-edit .ds-seg', 'A part', true);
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

  // PHASE 3 (2026-12-21): `p3synth` the synthetic robot: a ramp row built with the keyboard only (Add, parts and the
  // hinge pin from the parts list by typed names, travel typed), saved, then driven (with `drive`); the list's layout
  // at 720x900 and 1280x680, Tab order, Escape; screenshots light and dark. `p3owner` a single-turret robot: rename the
  // turret, the hood's range (and the saved hood node), the exit point, Clear edits = as read. `p3axle` a fixed
  // launcher: an axle from two points on a spinning part. `p3perf`: open the list and type a filter, per keystroke.
  if (PHASES.some((p) => p.startsWith('p3') || p === 'p4')) {
    const p3 = (results.p3 = {});
    const CODES = { a: 65, Tab: 9, Enter: 13, Escape: 27, ' ': 32, ArrowDown: 40, ArrowUp: 38, Home: 36, End: 35, PageDown: 34, Backspace: 8 };
    const press = async (k, mods = 0) => {
      const base = { key: k, code: k === ' ' ? 'Space' : k, windowsVirtualKeyCode: CODES[k], nativeVirtualKeyCode: CODES[k], modifiers: mods };
      await dbg.sendCommand('Input.dispatchKeyEvent', { type: 'keyDown', ...base, ...(k === 'Enter' ? { text: '\r' } : k === ' ' ? { text: ' ' } : {}) });
      await dbg.sendCommand('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
      await sleep(160);
    };
    const typeText = async (t) => { await dbg.sendCommand('Input.insertText', { text: t }); await sleep(200); };
    const focusDesc = () => js(`(() => { const a = document.activeElement; if (!a || a === document.body) return 'BODY'; return (a.id ? '#' + a.id + ' ' : '') + a.tagName.toLowerCase() + (a.getAttribute('role') ? '[' + a.getAttribute('role') + ']' : '') + ' ' + (a.getAttribute('aria-label') || a.textContent || a.value || '').trim().slice(0, 40); })()`);
    /** Tab (or Shift+Tab) until `pred` (a JS expression over `a`, the focused element) holds; the presses and stops */
    const tabUntil = async (pred, back = false, max = 90) => {
      const stops = [];
      for (let n = 1; n <= max; n++) {
        await press('Tab', back ? 8 : 0);
        stops.push(await focusDesc());
        if (await js(`(() => { const a = document.activeElement; try { return !!(${pred}); } catch { return false; } })()`)) return { n, stops };
      }
      return { n: -1, stops };
    };
    const setupNow = () => js(`JSON.parse(JSON.stringify(${EP}?.doc?.setup ?? null))`);
    const undoLabel = () => js(`${EP}?.history?.undo ?? null`);
    const K = (v) => JSON.stringify(v ?? null);
    const listOpen = () => js(`!!document.querySelector('.ds-import-parts')`);
    const listFacts = () => js(`(() => { const l = document.querySelector('.ds-import-parts-list'); if (!l) return null; const r = l.getBoundingClientRect(); const opts = l.querySelectorAll('[role=option]'); const on = l.querySelector('.ds-import-parts-opt.on'); return { count: document.querySelector('.ds-import-parts-n')?.textContent, drawn: opts.length, top: Math.round(r.top), bottom: Math.round(r.bottom), h: Math.round(r.height), active: on ? on.querySelector('.nm')?.textContent + ' / ' + on.querySelector('.st')?.textContent : null }; })()`);
    /** what is in reach at this window size: the 3D view, the open row's Done, the list */
    const reach = () => js(`(() => { const box = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom), h: Math.round(r.height) }; };
      const done = [...document.querySelectorAll('.ds-import-moving-edit .ds-btn')].find((b) => b.textContent.trim() === 'Done');
      const canvas = document.querySelector('.ds-import-canvas-host canvas');
      const panel = document.querySelector('.ds-import-body');
      return { w: innerWidth, h: innerHeight, canvas: box(canvas), done: box(done), list: box(document.querySelector('.ds-import-parts-list')), panel: box(panel), scrollY: Math.round(scrollY), docH: document.documentElement.scrollHeight, panelScroll: panel ? { top: Math.round(panel.scrollTop), sh: panel.scrollHeight, ch: panel.clientHeight } : null }; })()`);
    const theme = async (t) => { await js(`localStorage.setItem('decodesim.theme', '${t}'); document.documentElement.dataset.theme = '${t}'; 1`); await sleep(400); };
    const size = async (w, h) => { win.setContentSize(w, h); await sleep(900); };
    const P3SHOTS = path.resolve(argOf('p3shots', 'scratch/import-edit/shots/phase3'));
    fs.mkdirSync(P3SHOTS, { recursive: true });
    const p3shot = async (name) => { await sleep(500); const img = await win.webContents.capturePage(); fs.writeFileSync(path.join(P3SHOTS, `${name}.png`), img.toPNG()); return name; };
    const saveP3 = async () => {
      const before = new Set((await lib('robots')).map((x) => x.id));
      const title = await js(`document.getElementById('ri-save-head')?.title ?? null`);
      await click('#ri-save-head', null);
      const left = await until(`!location.pathname.includes('/import')`, 120000);
      if (!left) { log('p3 save did not leave', title, await panelTitle(), (await bodyText('.ds-import-body')).slice(0, 600)); await shot('p3-save-stuck'); }
      await sleep(1500);
      const all = await lib('robots');
      return { left, rec: all.find((x) => !before.has(x.id)) ?? all[all.length - 1] ?? null };
    };
    /** the stored mesh's motion nodes (`extras.dsim` of each glb node) */
    const meshNodes = async (id) => {
      const b64 = await fileOf(`${id}:mesh`);
      if (!b64) return null;
      const buf = Buffer.from(b64, 'base64');
      const jl = buf.readUInt32LE(12);
      const json = JSON.parse(buf.subarray(20, 20 + jl).toString('utf8'));
      return (json.nodes ?? []).map((n) => n.extras?.dsim ?? (n.extras?.dsimHood ? { hood: n.extras.dsimHood } : null)).filter(Boolean);
    };
    const openWith = async () => {
      await freshDevice();
      if (flag('light')) await js(`localStorage.setItem('decodesim.theme', 'light'); 1`);
      const r0 = await dropFile(DETAILS[0]);
      if (!r0.ok) { p3.drop = r0; return false; }
      await waitFinding('p3: after the read');
      await tabTo('Moving parts', 3);
      await until(`!!${EP}?.parts`, 120000);
      await js(`[...document.querySelectorAll('.ds-import-moving-sec-t[aria-expanded=false]:not(:disabled)')].forEach((b) => b.click()); 1`);
      await sleep(400);
      return true;
    };

    if (PHASES.includes('p3synth') && (await openWith())) {
      const s = (p3.synth = {});
      const rows0 = (await setupNow())?.motion ?? [];
      s.asRead = { titles: await entryTitles(), rows: rows0.map((g) => g.role + 'x' + g.bodies.length) };
      // the Intake group's Add, by Tab from the step's tabs
      await js(`document.querySelectorAll('.ds-import-steps .ds-tab')[3]?.focus(); 1`);
      s.toAdd = await tabUntil(`a.matches('.ds-import-moving-sec[aria-label=Intake] .ds-import-add > button')`);
      await press('Enter');
      await sleep(300);
      s.menu = await js(`[...document.querySelectorAll('.ds-import-moving-sec[aria-label=Intake] .ds-import-add [role=menuitem]')].map((o) => o.textContent.trim())`);
      s.menuFocus = await focusDesc();
      let guard = 0;
      while (guard++ < 12 && !/Ramp/.test(await focusDesc())) await press('ArrowDown');
      await press('Enter');
      await sleep(800);
      const rowsA = (await setupNow())?.motion ?? [];
      const ni = rowsA.length - 1;
      s.added = { role: rowsA[ni]?.role, intake: await js(`${EP}.spec?.bbMech?.intake?.kind`), open: await openIds(), undo: await undoLabel(), focus: await focusDesc() };
      // Parts list, by Tab; its order on the way there
      s.toList = await tabUntil(`a.id === 'ri-mv-list-r${ni}'`, false, 40);
      if (s.toList.n < 0) s.toListBack = await tabUntil(`a.id === 'ri-mv-list-r${ni}'`, true, 60);
      await press('Enter');
      await sleep(400);
      s.listOpened = { open: await listOpen(), focus: await focusDesc(), facts: await listFacts() };
      // at each size: closed, then opened by its button with Enter; the 3D view stays where it was, the list is in
      // view, and Tab from the list reaches Done in view
      s.layout = {};
      for (const [w, h] of [[720, 900], [1280, 680]]) {
        await press('Escape');
        await size(w, h);
        await js(`document.getElementById('ri-mv-list-r${ni}')?.focus(); 1`);
        const closed = await reach();
        await press('Enter');
        await sleep(400);
        const open = await reach();
        const inView = (b) => !!b && b.top >= 0 && b.bottom <= open.h + 1;
        const seen = (b) => (b ? Math.max(0, Math.min(b.bottom, open.h) - Math.max(b.top, 0)) : 0);
        const tabs = await tabUntil(`a.textContent.trim() === 'Done' && !!a.closest('li.on')`, false, 30);
        const atDone = await reach();
        await js(`document.getElementById('ri-mv-list-r${ni}')?.focus(); 1`);
        await press('Enter');
        await sleep(300);
        s.layout[`${w}x${h}`] = { canvasMoved: K(closed.canvas) !== K(open.canvas), canvasShownPx: [seen(closed.canvas), seen(open.canvas)], canvas: open.canvas, list: open.list, listInView: inView(open.list), tabsToDone: tabs.n, doneInView: inView(atDone.done), stops: tabs.stops };
      }
      await size(1600, 1000);
      if (!(await listOpen())) { await js(`document.getElementById('ri-mv-list-r${ni}')?.focus(); 1`); await press('Enter'); await sleep(400); }
      // parts by typed names: two parts no row has, then a wheel for the pin
      const inRows = new Set(rowsA.flatMap((g) => g.bodies));
      const total = await js(`${EP}.doc ? document.querySelector('.ds-import-parts-n')?.textContent : null`);
      const nParts = Number(String(total ?? '').match(/(\d+) parts/)?.[1] ?? 0);
      const free = [...Array(nParts).keys()].filter((b) => !inRows.has(b));
      s.free = { nParts, free };
      const picked = [];
      for (const name of free.filter((b) => b >= 3).slice(-2).reverse().map((b) => `Part ${b + 1}`)) {
        // the filter, the name typed; Enter goes to the list and picks nothing; Space there picks
        await js(`document.querySelector('.ds-import-parts input')?.focus(); 1`);
        s.pickFocus = await focusDesc();
        await press('a', 2);
        await typeText(name);
        await sleep(300);
        const f = await listFacts();
        const before = K(((await setupNow())?.motion ?? [])[ni]?.bodies ?? null);
        await press('Enter');
        await sleep(400);
        const enter = { focus: await focusDesc(), picked: K(((await setupNow())?.motion ?? [])[ni]?.bodies ?? null) !== before };
        await press(' ');
        await sleep(500);
        picked.push({ name, facts: f, enter, after: await listFacts(), bodies: ((await setupNow())?.motion ?? [])[ni]?.bodies ?? null, undo: await undoLabel() });
      }
      s.picked = picked;
      // focus is in the list itself now
      s.listFocus = await focusDesc();
      await press('Escape');
      await sleep(400);
      s.escape = { open: await listOpen(), focus: await focusDesc() };
      // Hinge pin: A part, then the list, a wheel by name
      s.toPin = await tabUntil(`a.classList.contains('ds-seg') && a.closest('[role=group]')?.getAttribute('aria-label') === 'Hinge pin' && a.textContent.trim() === 'A part'`, false, 40);
      if (s.toPin.n < 0) s.toPinBack = await tabUntil(`a.classList.contains('ds-seg') && a.closest('[role=group]')?.getAttribute('aria-label') === 'Hinge pin' && a.textContent.trim() === 'A part'`, true, 60);
      await press('Enter');
      await sleep(400);
      s.toList2 = await tabUntil(`a.id === 'ri-mv-list-r${ni}'`, true, 40);
      await press('Enter');
      await sleep(400);
      await typeText(`Part ${rowsA.find((g) => g.role === 'wheel')?.bodies[0] + 1}`);
      await sleep(300);
      s.pinFacts = await listFacts();
      await press('Enter');
      await sleep(300);
      await press(' ');
      await sleep(600);
      await press('Escape');
      await sleep(300);
      const rowP = ((await setupNow())?.motion ?? [])[ni];
      s.pin = { axisBody: rowP?.axisBody, undo: await undoLabel(), focus: await focusDesc() };
      // travel typed
      const lbl = rowP?.filePose === 'folded' ? 'Deploys by' : 'Folds up by';
      s.toTravel = await tabUntil(`a.tagName === 'INPUT' && a.closest('.ds-field')?.querySelector('.cap')?.childNodes[0]?.textContent.trim() === '${lbl}'`, false, 30);
      await js(`document.activeElement.select?.(); 1`);
      await typeText('80');
      await press('Enter');
      await sleep(600);
      const rowT = ((await setupNow())?.motion ?? [])[ni];
      s.travel = { label: lbl, stored: lbl === 'Deploys by' ? rowT?.deployDeg : rowT?.foldDeg, undo: await undoLabel() };
      s.part = (await js(`JSON.parse(JSON.stringify(${EP}.parts))`)).find((p) => p.group === ni) ?? null;
      s.row = rowT;
      s.errorsBefore = errorsNow();
      // screenshots: the list open and filtered, a renamed row; 1440x900 and 1280x680, light and dark; 720x900
      await js(`[...document.querySelectorAll('.ds-import-moving-all')].find((b) => b.closest('li.on'))?.click(); 1`);
      await sleep(300);
      const nameIn = await js(`(() => { const f = [...document.querySelectorAll('.ds-import-moving-more .ds-field')].find((x) => x.querySelector('.cap')?.textContent.trim() === 'Name'); const i = f?.querySelector('input'); if (!i) return false; i.focus(); i.select(); return true; })()`);
      if (nameIn) { await typeText('Front ramp'); await press('Enter'); await sleep(500); }
      s.renamed = { titles: await entryTitles(), undo: await undoLabel(), name: ((await setupNow())?.motion ?? [])[ni]?.name };
      await js(`document.getElementById('ri-mv-list-r${ni}')?.click(); 1`);
      await sleep(400);
      await typeText('part 1');
      await sleep(400);
      s.shots = [];
      for (const [w, h] of [[1440, 900], [1280, 680]]) for (const t of ['light', 'dark']) {
        await size(w, h);
        await theme(t);
        await js(`(() => { const l = document.querySelector('.ds-import-parts-list'); l?.scrollIntoView({ block: 'nearest' }); document.querySelector('.ds-import-parts input')?.focus(); })(); 1`);
        s.shots.push(await p3shot(`p3-${w}x${h}-${t}`));
      }
      await size(720, 900);
      await theme('light');
      await js(`(() => { const l = document.querySelector('.ds-import-parts-list'); l?.scrollIntoView({ block: 'nearest' }); document.querySelector('.ds-import-parts input')?.focus(); })(); 1`);
      s.shots.push(await p3shot('p3-720x900-light'));
      await size(1600, 1000);
      await theme('dark');
      await press('Escape');
      await sleep(300);
      await pointerOut();
      await waitFinding('p3: before Save');
      const sv = await saveP3();
      s.saved = { left: sv.left, intake: sv.rec?.mech?.intake?.kind ?? null, rows: sv.rec?.setup?.motion?.map((g) => g.role + (g.name ? `:${g.name}` : '')) };
      if (sv.rec) imported.push({ rec: sv.rec, p: 'p3ramp' });
      s.errors = errorsNow();
      log('p3synth', JSON.stringify(s).slice(0, 4000));
      dump();
    }

    if (PHASES.includes('p3owner') && (await openWith())) {
      const o = (p3.owner = {});
      const rows0 = (await setupNow())?.motion ?? [];
      const hood0 = (await setupNow())?.hood ?? null;
      o.asRead = { titles: await entryTitles(), hood: hood0 };
      const ti = rows0.findIndex((g) => g.role === 'turret');
      const tTitle = (await entryTitles())[0] !== undefined ? await js(`document.querySelector('#ri-mv-r${ti} .what')?.childNodes[0]?.textContent.trim()`) : null;
      await js(`document.querySelector('#ri-mv-r${ti} .ds-import-moving-row')?.click(); 1`);
      await sleep(500);
      await js(`[...document.querySelectorAll('.ds-import-moving-all')].find((b) => b.closest('li.on') && b.getAttribute('aria-expanded') === 'false')?.click(); 1`);
      await sleep(300);
      await js(`(() => { const f = [...document.querySelectorAll('.ds-import-moving-more .ds-field')].find((x) => x.querySelector('.cap')?.textContent.trim() === 'Name'); const i = f?.querySelector('input'); i.focus(); i.select(); })()`);
      await typeText('Top turret');
      await press('Enter');
      await sleep(500);
      o.rename = { was: tTitle, titles: await entryTitles(), undo: await undoLabel(), rides: await js(`[...document.querySelectorAll('.ds-import-body')].map((b) => b.innerText).join(' ').includes('Top turret')`) };
      await js(`document.querySelector('#ri-mv-r${ti} .ds-import-moving-row')?.click(); 1`);
      await sleep(300);
      // the hood: range, saved node
      await js(`document.querySelector('#ri-mv-hood .ds-import-moving-row')?.click(); 1`);
      await sleep(500);
      o.hoodOpen = await openIds();
      o.lo = await setNumber('Tilts from', -10);
      await sleep(400);
      o.hi = await setNumber('Tilts to', 25);
      await sleep(400);
      o.hoodEdited = { hood: (await setupNow())?.hood ?? null, undo: await undoLabel(), summary: await js(`document.querySelector('#ri-mv-hood .what small')?.textContent`) };
      o.hoodShot = await shot('p3-owner-hood');
      await js(`[...document.querySelectorAll('#ri-mv-hood .ds-btn')].find((b) => b.textContent.trim() === 'Done')?.click(); 1`);
      await sleep(300);
      // the exit point: the Shot entry, Pick, a click on a part of the turret
      const titles = await entryTitles();
      const shotTitle = titles.find((t) => /^Shot/.test(t));
      await openEntry(shotTitle);
      await sleep(500);
      const mech0 = await js(`JSON.parse(JSON.stringify(${EP}.doc.mech ?? null))`);
      const arrow0 = await shotsOf();
      await click('#ri-moving .ds-btn, .ds-import-moving-edit .ds-btn', 'Pick', true);
      await sleep(400);
      const bodyPick = rows0[ti]?.bodies[Math.floor((rows0[ti]?.bodies.length ?? 1) / 2)];
      o.exitClick = await clickBody(bodyPick);
      await sleep(800);
      o.exit = { mechWas: mech0?.shooter ?? null, mechNow: (await js(`JSON.parse(JSON.stringify(${EP}.doc.mech ?? null))`))?.shooter ?? null, arrowWas: arrow0, arrowNow: await shotsOf(), undo: await undoLabel() };
      await key('Escape');
      await sleep(300);
      // Clear edits puts the exit point back (`FoundMotion.exit`), in the one step; one Undo returns the moved one
      {
        const shooterNow = async () => (await js(`JSON.parse(JSON.stringify(${EP}.doc.mech ?? null))`))?.shooter ?? null;
        await js(`[...document.querySelectorAll('#ri-moving .ds-btn')].find((b) => b.textContent.trim() === 'Clear edits')?.click(); 1`);
        await sleep(500);
        await js(`[...document.querySelectorAll('.ds-modal .ds-dialog-actions .ds-btn')].find((b) => b.textContent.trim() === 'Clear')?.click(); 1`);
        await sleep(900);
        const cleared = await shooterNow();
        const undoWas = await undoLabel();
        await click('#ri-undo', null);
        await sleep(900);
        const undone = await shooterNow();
        o.exitClear = { cleared, undoWas, undone, back: K(cleared) === K(o.exit.mechWas), returned: K(undone) === K(o.exit.mechNow), rowsBack: K((await setupNow())?.motion?.map((g) => g.name ?? null)) };
      }
      await pointerOut();
      await waitFinding('p3 owner: before Save');
      const sv = await saveP3();
      o.saved = { left: sv.left, hood: sv.rec?.setup?.hood ?? null, shooter: sv.rec?.imported?.mech?.shooter ?? null, importedKeys: Object.keys(sv.rec?.imported ?? {}), mechKeys: Object.keys(sv.rec?.imported?.mech ?? {}), names: sv.rec?.setup?.motion?.map((g) => g.name).filter(Boolean) };
      if (sv.rec) {
        const nodes = await meshNodes(sv.rec.id);
        o.savedHoodNodes = (nodes ?? []).filter((d) => d.hood).map((d) => ({ lo: +(d.hood.lo * 180 / Math.PI).toFixed(2), hi: +(d.hood.hi * 180 / Math.PI).toFixed(2), axis: d.hood.axis }));
        imported.push({ rec: sv.rec, p: 'p3owner' });
        // reopen, Clear edits, compare with the rows as read
        await openSaved(sv.rec.id);
        await js(`[...document.querySelectorAll('.ds-import-moving-sec-t[aria-expanded=false]:not(:disabled)')].forEach((b) => b.click()); 1`);
        await sleep(300);
        o.reopened = { titles: await entryTitles(), hood: (await setupNow())?.hood ?? null };
        await js(`[...document.querySelectorAll('#ri-moving .ds-btn')].find((b) => b.textContent.trim() === 'Clear edits')?.click(); 1`);
        await sleep(500);
        await js(`[...document.querySelectorAll('.ds-modal .ds-dialog-actions .ds-btn')].find((b) => b.textContent.trim() === 'Clear')?.click(); 1`);
        await sleep(900);
        const sc = await setupNow();
        const strip = (rows) => (rows ?? []).map((g) => { const { found, edited, foundAs, ...r } = g; return r; });
        o.cleared = { rowsEqual: K(sc?.motion) === K(rows0), sameIgnoringMarks: K(strip(sc?.motion)) === K(strip(rows0)), hoodEqual: K(sc?.hood) === K(hood0), titles: await entryTitles(), undo: await undoLabel() };
        if (!o.cleared.rowsEqual) o.cleared.diff = { now: sc?.motion?.map((g) => K(g)).filter((x) => !rows0.map((g) => K(g)).includes(x)).slice(0, 4), was: rows0.map((g) => K(g)).filter((x) => !(sc?.motion ?? []).map((g) => K(g)).includes(x)).slice(0, 4) };
      }
      o.errors = errorsNow();
      log('p3owner', JSON.stringify(o).slice(0, 4000));
      dump();
    }

    if (PHASES.includes('p3axle') && (await openWith())) {
      const a = (p3.axle = {});
      const rows0 = (await setupNow())?.motion ?? [];
      const k = rows0.findIndex((g) => g.role === 'flywheel' && g.bodies.length > 1) >= 0 ? rows0.findIndex((g) => g.role === 'flywheel' && g.bodies.length > 1) : rows0.findIndex((g) => g.role === 'roller');
      a.row = { k, role: rows0[k]?.role, n: rows0[k]?.bodies.length };
      const part0 = (await js(`JSON.parse(JSON.stringify(${EP}.parts))`)).find((p) => p.group === k);
      a.found = part0 ? { axis: part0.axis, pivot: part0.pivot } : null;
      await js(`document.querySelector('#ri-mv-r${k} .ds-import-moving-row')?.click(); 1`);
      await sleep(500);
      await js(`[...document.querySelectorAll('.ds-import-moving-all')].find((b) => b.closest('li.on') && b.getAttribute('aria-expanded') === 'false')?.click(); 1`);
      await sleep(300);
      a.seg = await click('.ds-import-moving-more .ds-seg', 'Two points', true);
      await sleep(300);
      a.hint = await js(`document.querySelector('li.on .ds-import-moving-edit > .ds-hint')?.textContent`);
      // two parts of the row on its axle: the two whose centres lie farthest apart along the found axis
      const bodies = rows0[k].bodies;
      // two parts ON its axle: what shows at points along the found axle, either side of its middle, the farthest
      // apart pair of two different parts of the row
      await showCanvas();
      const fa = part0;
      const cs = fa ? await js(`(() => { const out = []; const ax = ${JSON.stringify(fa.axis)}, pv = ${JSON.stringify(fa.pivot)}; const row = new Set(${JSON.stringify(bodies)});
        for (let k = -6; k <= 6; k += 0.25) { const p = ${PP}.project([pv[0] + ax[0] * k, pv[1] + ax[1] * k, pv[2] + ax[2] * k]); if (!p) continue; const b = ${PP}.bodyAt(p.x, p.y); if (b >= 0 && row.has(b)) out.push({ b, k, x: p.x, y: p.y }); } return out; })()`) : [];
      let two = null;
      for (let i = 0; i < cs.length && !two; i++) for (let j = cs.length - 1; j > i; j--) if (cs[i].b !== cs[j].b && cs[i].k < 0 && cs[j].k > 0) { two = [cs[i], cs[j]]; break; }
      a.shown = cs.length;
      a.along = two ? two.map((c) => c.k) : null;
      a.clicks = [];
      for (const c of two ?? []) { await clickAt(c); a.clicks.push(c.b); await sleep(500); a.hintAfter = await js(`document.querySelector('li.on .ds-import-moving-edit > .ds-hint')?.textContent`); }
      const rowL = ((await setupNow())?.motion ?? [])[k];
      const partL = (await js(`JSON.parse(JSON.stringify(${EP}.parts))`)).find((p) => p.group === k);
      a.line = { axisLine: rowL?.axisLine ?? null, axis: partL?.axis, pivot: partL?.pivot, undo: await undoLabel(), dot: part0 && partL ? +Math.abs(part0.axis.reduce((s, v, i) => s + v * partL.axis[i], 0)).toFixed(4) : null };
      a.lineShot = await shot('p3-axle-line');
      await click('#ri-undo', null);
      await sleep(600);
      a.undone = K(((await setupNow())?.motion ?? [])[k]) === K(rows0[k]);
      await click('#ri-redo', null);
      await sleep(600);
      a.redone = K(((await setupNow())?.motion ?? [])[k]?.axisLine) === K(rowL?.axisLine);
      await click('.ds-import-moving-more .ds-seg', 'Found', true);
      await sleep(600);
      a.foundBack = K(((await setupNow())?.motion ?? [])[k]) === K(rows0[k]);
      a.errors = errorsNow();
      log('p3axle', JSON.stringify(a).slice(0, 3000));
      dump();
    }

    // PHASE 4 (2026-12-20): `p4` a Detail change keeps the player's work. Read at --details' first, edit (a row's flip
    // or a field, a name, a two-point axle, the exit point, a Remove), change Detail to the second and back, Save and
    // reopen; the rows, tags, names, removed rows and the list as found compared at each step, and the one line said
    if (PHASES.includes('p4') && (await openWith())) {
      const q = (p3.p4 = {});
      const tagOf = (g) => (g.edited || (g.found && g.aimDeg !== undefined) ? 'edited' : g.found ? 'found' : 'added');
      const snap = async () => {
        const st = await setupNow();
        const mech = await js(`JSON.parse(JSON.stringify(${EP}.doc.mech ?? null))`);
        return {
          detail: st?.triBudget ?? null,
          rows: (st?.motion ?? []).map((g) => ({ role: g.role, name: g.name ?? null, tag: tagOf(g), n: g.bodies.length, flip: !!g.flip, line: !!g.axisLine, rideOn: g.rideOn ?? null, follows: g.follows?.group ?? null })),
          removed: (st?.removedRows ?? []).map((r) => `${r.label ?? ''}:${r.row.role}:${r.row.bodies.length}`),
          still: st?.notMoving?.length ?? 0,
          hood: st?.hood ? { found: !!st.hood.found, lo: st.hood.lo, hi: st.hood.hi, n: st.hood.bodies.length } : null,
          found: K(st?.foundMotion?.motion ?? null),
          foundN: st?.foundMotion?.motion?.length ?? null,
          shooter: mech?.shooter ?? null,
          shooter2: mech?.shooter2 ?? null,
          exitMemo: st?.foundMotion?.exit ?? null,
          carry: await js(`!!${EP}.doc.carry`),
        };
      };
      const rowsOf = async () => (await setupNow())?.motion ?? [];
      const openRow = async (k) => { await js(`document.querySelector('#ri-mv-r${k} .ds-import-moving-row')?.click(); 1`); await sleep(500); };
      const doneRow = async () => { await js(`document.querySelector('li.on .ds-import-turns .ds-btn.primary')?.click(); 1`); await sleep(400); };
      const allSettings = async () => { await js(`[...document.querySelectorAll('.ds-import-moving-all')].find((b) => b.closest('li.on') && b.getAttribute('aria-expanded') === 'false')?.click(); 1`); await sleep(300); };
      const rows0 = await rowsOf();
      q.asRead = await snap();
      // --p4plain: no edits, the Detail change alone (its list as found must equal the one as read)
      if (!flag('p4plain')) {
      // 1. a hinge row flipped, else a travel typed on a fold or a ramp
      const hk = rows0.findIndex((g) => g.role === 'fold' || g.role === 'ramp' || g.role === 'swing');
      if (hk >= 0) {
        await openRow(hk);
        const flip = await js(`(() => { const c = document.querySelector('li.on input[type=checkbox]'); if (!c) return 'missing'; c.click(); return 'ok'; })()`);
        await sleep(400);
        q.flip = { k: hk, role: rows0[hk].role, flip, undo: await undoLabel() };
        await doneRow();
      }
      // 2. a name on the first spinning row
      const nk = rows0.findIndex((g) => g.role === 'roller' || g.role === 'spin' || g.role === 'flywheel');
      if (nk >= 0) {
        await openRow(nk);
        await allSettings();
        const ok = await js(`(() => { const f = [...document.querySelectorAll('.ds-import-moving-more .ds-field')].find((x) => x.querySelector('.cap')?.textContent.trim() === 'Name'); const i = f?.querySelector('input'); if (!i) return false; i.focus(); i.select(); return true; })()`);
        if (ok) { await typeText('Left arm'); await press('Enter'); await sleep(500); }
        q.name = { k: nk, ok, undo: await undoLabel() };
        await doneRow();
      }
      // 3. a two-point axle on a spinning row with two parts or more on its axle (the p3axle way)
      {
        const rr = await rowsOf();
        const cand = rr.map((g, k) => ((g.role === 'flywheel' || g.role === 'roller' || g.role === 'spin') && g.bodies.length > 1 && k !== nk ? k : -1)).filter((k) => k >= 0);
        q.axle = { tried: [] };
        for (const k of cand.slice(0, 6)) {
          const part0 = (await js(`JSON.parse(JSON.stringify(${EP}.parts))`)).find((p) => p.group === k);
          if (!part0) continue;
          await openRow(k);
          await allSettings();
          const seg = await click('.ds-import-moving-more .ds-seg', 'Two points', true);
          await sleep(300);
          await showCanvas();
          const bodies = rr[k].bodies;
          const cs = await js(`(() => { const out = []; const ax = ${JSON.stringify(part0.axis)}, pv = ${JSON.stringify(part0.pivot)}; const row = new Set(${JSON.stringify(bodies)});
            for (let t = -6; t <= 6; t += 0.25) { const p = ${PP}.project([pv[0] + ax[0] * t, pv[1] + ax[1] * t, pv[2] + ax[2] * t]); if (!p) continue; const b = ${PP}.bodyAt(p.x, p.y); if (b >= 0 && row.has(b)) out.push({ b, k: t, x: p.x, y: p.y }); } return out; })()`);
          let two = null;
          for (let i = 0; i < cs.length && !two; i++) for (let j = cs.length - 1; j > i; j--) if (cs[i].b !== cs[j].b && cs[i].k < 0 && cs[j].k > 0) { two = [cs[i], cs[j]]; break; }
          if (two) for (const c of two) { await clickAt(c); await sleep(500); }
          const line = (await rowsOf())[k]?.axisLine ?? null;
          q.axle.tried.push({ k, seg, shown: cs.length, line: !!line });
          if (line) { q.axle.k = k; q.axle.undo = await undoLabel(); await doneRow(); break; }
          await click('.ds-import-moving-more .ds-seg', 'Found', true);
          await sleep(300);
          await doneRow();
        }
      }
      // 4. the exit point: the Shot entry, Pick, a click on a launcher part
      {
        const titles = await entryTitles();
        const shotTitle = titles.find((t) => /^Shot/.test(t));
        q.exit = { shotEntry: !!shotTitle };
        if (shotTitle) {
          await openEntry(shotTitle);
          await sleep(500);
          const was = (await js(`JSON.parse(JSON.stringify(${EP}.doc.mech ?? null))`))?.shooter ?? null;
          const pick = await click('#ri-moving .ds-btn, .ds-import-moving-edit .ds-btn', 'Pick', true);
          await sleep(400);
          const rr = await rowsOf();
          const tk = rr.findIndex((g) => g.role === 'turret');
          const fk = rr.findIndex((g) => g.role === 'flywheel');
          const from = rr[tk >= 0 ? tk : fk]?.bodies ?? [];
          let at = null;
          for (const b of [from[Math.floor(from.length / 2)], ...from.filter((_, i) => i % Math.max(1, Math.floor(from.length / 8)) === 0)].slice(0, 9)) {
            at = await clickBody(b);
            if (at) break;
          }
          await sleep(800);
          const now = (await js(`JSON.parse(JSON.stringify(${EP}.doc.mech ?? null))`))?.shooter ?? null;
          q.exit = { shotEntry: true, pick, at, moved: K(was) !== K(now), undo: await undoLabel() };
          await key('Escape');
          await sleep(300);
        }
      }
      // 5. a Remove (last, so the indices above hold): a found roller or spin row other than the named one
      {
        const rr = await rowsOf();
        const rk = rr.findIndex((g, k) => k !== nk && k !== q.axle?.k && g.found && (g.role === 'roller' || g.role === 'spin'));
        if (rk >= 0) {
          await openRow(rk);
          const r = await click('li.on .ds-import-turns .ds-btn', 'Remove', true);
          await sleep(600);
          q.remove = { k: rk, role: rr[rk].role, r, undo: await undoLabel() };
        }
      }
      }
      await pointerOut();
      await waitFinding('p4: after the edits');
      q.edited = await snap();
      // 6. Detail down and back up, on the Model step; each lands, carries and is searched again
      const settledCarry = `(${EP}?.doc && !${EP}.doc.carry && ${saveReady})`;
      const detailTo = async (d) => {
        await tabTo('Model', 0);
        const t = Date.now();
        const c = await click('#ri-detail .ds-opt', d);
        await sleep(1500);
        const dialog = await js(`!!document.querySelector('.ds-modal')`);
        await until(`!document.querySelector('.ds-import-drop .od') && ${modelReady}`, 1800000);
        await until(settledCarry, 1800000);
        await waitFinding(`p4: after ${d}`);
        await sleep(1500);
        await tabTo('Moving parts', 3);
        await sleep(800);
        const line = await js(`document.querySelector('.ds-import-body .ds-panel-title')?.textContent?.trim() ?? ''`);
        return { click: c, dialog, s: +((Date.now() - t) / 1000).toFixed(1), line, snap: await snap(), shot: await shot(`p4-${d}`) };
      };
      q.down = await detailTo(DETAILS[1]);
      q.up = await detailTo(DETAILS[0]);
      const same = (a, b) => K(a) === K(b);
      q.compare = {
        rowsBack: same(q.up.snap.rows, q.edited.rows),
        removedBack: same(q.up.snap.removed, q.edited.removed),
        foundBack: q.up.snap.found === q.edited.found,
        foundAsRead: q.up.snap.found === q.asRead.found,
        shooterBack: same(q.up.snap.shooter, q.edited.shooter),
        hoodBack: same(q.up.snap.hood, q.edited.hood),
        downNames: same(q.down.snap.rows.map((r) => r.name).filter(Boolean), q.edited.rows.map((r) => r.name).filter(Boolean)),
        downRemoved: q.down.snap.removed.length === q.edited.removed.length,
        downEdited: q.down.snap.rows.filter((r) => r.tag !== 'found').length,
        editedTags: q.edited.rows.filter((r) => r.tag !== 'found').length,
      };
      if (!q.compare.rowsBack) q.compare.rowsDiff = { now: q.up.snap.rows.map((r) => K(r)).filter((x) => !q.edited.rows.map((r) => K(r)).includes(x)).slice(0, 6), was: q.edited.rows.map((r) => K(r)).filter((x) => !q.up.snap.rows.map((r) => K(r)).includes(x)).slice(0, 6) };
      // the messages the worker got for the list as found (frame and search, in order): the first read's, the second Detail's, and,
      // after Find moving parts with every edit in place, one that must equal the first
      const msgs = async () => ((await js(`(window.__finds ?? [])`)) ?? []).map((m) => crypto.createHash('sha1').update(m).digest('hex').slice(0, 12));
      await tabTo('Moving parts', 3);
      q.messages = { before: await msgs(), find: await click('#ri-moving .ds-btn', 'Find moving parts', true) };
      await sleep(1500);
      await until(`[...document.querySelectorAll('#ri-moving .ds-btn')].some((b) => b.textContent.trim() === 'Find moving parts' && !b.disabled)`, 600000);
      await waitFinding('p4: find with the edits');
      {
        const f = await snap();
        q.messages.after = await msgs();
        q.messages.foundHash = crypto.createHash('sha1').update(String(f.found)).digest('hex').slice(0, 12);
        q.messages.foundHashDown = crypto.createHash('sha1').update(String(q.down.snap.found)).digest('hex').slice(0, 12);
        q.messages.equal = q.messages.after.length > q.messages.before.length && q.messages.after[q.messages.after.length - 1] === q.messages.after[0];
        // where the two differ, when they do: each path with both values
        if (!q.messages.equal) {
          const all = ((await js(`(window.__finds ?? [])`)) ?? []).map((m) => JSON.parse(m));
          const dif = [];
          const walk = (a, b, at) => { if (dif.length > 20 || JSON.stringify(a) === JSON.stringify(b)) return; if (a && b && typeof a === 'object' && typeof b === 'object') for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) walk(a[k], b[k], `${at}.${k}`); else dif.push([at, a, b]); };
          walk(all[0], all[all.length - 1], '');
          q.messages.diff = dif;
        }
        q.messages.foundSame = f.found === q.asRead.found;
        q.messages.rowsSame = K(f.rows) === K(q.edited.rows);
      }
      const clearNow = async () => {
        // the button waits for a search in flight (at most 2 min)
        const t0 = Date.now();
        const enabled = await until(`[...document.querySelectorAll('#ri-moving .ds-btn')].some((b) => b.textContent.trim() === 'Clear edits' && !b.disabled)`, 120000);
        q.clearWaits = [...(q.clearWaits ?? []), { s: +((Date.now() - t0) / 1000).toFixed(1), enabled, status: await js(`document.querySelector('.ds-import-moving-status')?.textContent ?? null`) }];
        const c = await click('#ri-moving .ds-btn', 'Clear edits', true);
        await sleep(500);
        await js(`[...document.querySelectorAll('.ds-modal[role=dialog] .ds-dialog-actions button')].find((b) => b.textContent.trim() === 'Clear')?.click(); 1`);
        await sleep(1200);
        return c;
      };
      const near = (a, b) => !!a && !!b && ['x', 'y', 'z'].every((k) => Math.abs((a[k] ?? 0) - (b[k] ?? 0)) < 1e-3);
      // F9: after the carry, Restore a removed row with the Restore button (the Removed section opened first)
      await tabTo('Moving parts', 3);
      await js(`[...document.querySelectorAll('.ds-import-moving-sec-t[aria-expanded=false]:not(:disabled)')].forEach((b) => b.click()); 1`);
      await sleep(400);
      const nRem = (await setupNow())?.removedRows?.length ?? 0;
      const rb = await js(`(() => { const b = [...document.querySelectorAll('.ds-import-moving-sec[aria-label=Removed] .ds-import-moving-out button')][0]; if (!b) return null; b.click(); return b.getAttribute('aria-label'); })()`);
      await sleep(1000);
      q.restore = { before: nRem, button: rb, after: (await setupNow())?.removedRows?.length ?? 0, undo: await undoLabel() };
      q.restore.ok = nRem === 0 || (!!rb && q.restore.after === nRem - 1);
      if (rb) { await click('#ri-undo', null); await sleep(1000); }
      // F9: a launcher switch there and back keeps the rows
      {
        const kind = await js(`${EP}.spec?.bbMech?.launcher?.kind ?? null`);
        const pair = kind === 'twinturret' ? ['Single turret', 'Double turret'] : kind === 'turret' ? ['Fixed shooter', 'Single turret'] : null;
        q.launcher = { kind };
        if (pair) {
          const sw = async (label) => { await tabTo('Mechanisms', 2); const r = await click('.ds-import-body button, .ds-import-body [role=radio], .ds-import-body .ds-opt', label, false); await sleep(2500); await waitFinding(`p4: ${label}`); await tabTo('Moving parts', 3); await sleep(1000); return r; };
          const before = await snap();
          q.launcher.away = await sw(pair[0]);
          const mid = await snap();
          q.launcher.back = await sw(pair[1]);
          const after = await snap();
          q.launcher.midRows = mid.rows.length;
          q.launcher.rowsBack = K(after.rows) === K(before.rows);
          q.launcher.removedBack = K(after.removed) === K(before.removed);
          // the two switches undone (a Mechanisms placement the switch moved is not the Moving parts step's)
          await click('#ri-undo', null); await sleep(1000); await click('#ri-undo', null); await sleep(1200);
          await waitFinding('p4: switches undone');
          const und = await snap();
          q.launcher.undone = { rows: K(und.rows) === K(before.rows), shooter: near(und.shooter, before.shooter) };
          if (!q.launcher.rowsBack) q.launcher.diff = { now: after.rows.map((r) => K(r)).filter((x) => !before.rows.map((r) => K(r)).includes(x)).slice(0, 6), was: before.rows.map((r) => K(r)).filter((x) => !after.rows.map((r) => K(r)).includes(x)).slice(0, 6) };
        }
      }
      // F1: Clear edits gives the fresh import's rows (then Undo, so Save keeps the edits)
      q.beforeClear = await snap();
      q.clear = { click: await clearNow() };
      await waitFinding('p4: clear');
      const cl = await snap();
      q.clear.rowsFresh = K(cl.rows) === K(q.asRead.rows);
      q.clear.shooterFresh = near(cl.shooter, q.asRead.shooter);
      q.clear.removed = cl.removed.length;
      q.clear.shooter = cl.shooter;
      if (!q.clear.rowsFresh) q.clear.diff = { now: cl.rows.map((r) => K(r)).filter((x) => !q.asRead.rows.map((r) => K(r)).includes(x)).slice(0, 6), was: q.asRead.rows.map((r) => K(r)).filter((x) => !cl.rows.map((r) => K(r)).includes(x)).slice(0, 6) };
      await click('#ri-undo', null);
      await sleep(1200);
      // 7. Save and reopen
      await pointerOut();
      await waitFinding('p4: before Save');
      const sv = await saveP3();
      q.saved = { left: sv.left };
      if (sv.rec) {
        imported.push({ rec: sv.rec, p: 'p4' });
        await openSaved(sv.rec.id);
        await sleep(1500);
        const re = await snap();
        q.reopened = { rowsSame: same(re.rows, q.up.snap.rows), removedSame: same(re.removed, q.up.snap.removed), foundSame: re.found === q.up.snap.found, rows: re.rows.length };
        if (!q.reopened.rowsSame) q.reopened.diff = { now: re.rows.map((r) => K(r)).filter((x) => !q.up.snap.rows.map((r) => K(r)).includes(x)).slice(0, 6), was: q.up.snap.rows.map((r) => K(r)).filter((x) => !re.rows.map((r) => K(r)).includes(x)).slice(0, 6) };
        // F6: on the reopened robot Clear edits is offered and puts the exit point back
        await tabTo('Moving parts', 3);
        await sleep(800);
        q.reopened.clearOffered = await js(`[...document.querySelectorAll('#ri-moving .ds-btn')].some((b) => b.textContent.trim() === 'Clear edits' && !b.disabled)`);
        q.reopened.exitEdited = !near(re.shooter, q.asRead.shooter);
        await clearNow();
        const rc = await snap();
        q.reopened.clearExit = near(rc.shooter, q.clear.shooter);
        q.reopened.clearRows = K(rc.rows) === K(q.asRead.rows);
        q.reopened.shooters = { asRead: q.asRead.shooter, reopened: re.shooter, cleared: rc.shooter };
      }
      q.errors = errorsNow();
      log('p4', JSON.stringify({ ...q, asRead: { rows: q.asRead.rows.length, foundN: q.asRead.foundN }, edited: { rows: q.edited.rows, removed: q.edited.removed }, down: { ...q.down, snap: { rows: q.down.snap.rows, removed: q.down.snap.removed, foundN: q.down.snap.foundN } }, up: { ...q.up, snap: { rows: q.up.snap.rows.length, foundN: q.up.snap.foundN } } }).slice(0, 8000));
      dump();
    }

    if (PHASES.includes('p3perf') && (await openWith())) {
      const pf = (p3.perf = {});
      const rows0 = (await setupNow())?.motion ?? [];
      const k = Math.max(0, rows0.findIndex((g) => g.role !== 'wheel'));
      await js(`document.querySelector('#ri-mv-r${k} .ds-import-moving-row')?.click(); 1`);
      await sleep(600);
      const frame = () => js(`new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(1))))`);
      await js(`window.__lt.length = 0; 1`);
      let t0 = Date.now();
      await js(`document.getElementById('ri-mv-list-r${k}')?.click(); 1`);
      await frame();
      pf.openMs = Date.now() - t0;
      pf.facts = await listFacts();
      pf.openLong = await longTasks('0');
      const per = [];
      for (const ch of 'motorscrew') {
        await js(`window.__lt.length = 0; 1`);
        t0 = Date.now();
        await dbg.sendCommand('Input.insertText', { text: ch });
        await frame();
        const ms = Date.now() - t0;
        const lt = await js(`(window.__lt || []).reduce((m, x) => Math.max(m, x.d), 0)`);
        per.push({ ch, ms, longest: Math.round(lt), count: (await listFacts())?.count });
      }
      pf.keys = per;
      pf.maxMs = Math.max(...per.map((x) => x.ms));
      pf.maxLong = Math.max(...per.map((x) => x.longest));
      // scrolling the full list: clear the filter, End, then a few PageUps
      await js(`(() => { const i = document.querySelector('.ds-import-parts input'); i.select(); })()`);
      await dbg.sendCommand('Input.insertText', { text: '' });
      await press('Backspace');
      await js(`document.querySelector('.ds-import-parts-list')?.focus(); 1`);
      t0 = Date.now();
      await press('End');
      await frame();
      pf.endMs = Date.now() - t0;
      pf.endFacts = await listFacts();
      pf.errors = errorsNow();
      log('p3perf', JSON.stringify(pf));
      dump();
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
        const spins = () => js(`(() => { const c = ${ctl}; const R = c && c.scene && c.scene.robots; if (!R || !R.group) return null; const nodes = []; const hoods = []; R.group.traverse((o) => { const m = o.userData && o.userData.importMotion; if (m) for (const n of m) nodes.push({ role: n.info.role, corner: n.info.corner ?? null, angle: +n.angle.toFixed(3) }); const hs = o.userData && o.userData.importHoods; if (hs) for (const h of hs) hoods.push(+(2 * Math.acos(Math.min(1, Math.abs(h.node.quaternion.w))) * 180 / Math.PI).toFixed(2)); }); return { wheelSpin: R.wheelSpin, nodes, hoods }; })()`);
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
        // the intake held (K, the default intake key): the intake rows' running angles before and while held
        if (view === '3d') {
          const before = await spins();
          win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'K' });
          await sleep(700);
          const held = await spins();
          win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'K' });
          await sleep(300);
          dv.intakeSpin = (held?.nodes ?? []).map((n, i) => ({ role: n.role, turned: +Math.abs(n.angle - (before?.nodes?.[i]?.angle ?? n.angle)).toFixed(2) })).filter((n) => n.role !== 'wheel');
        }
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

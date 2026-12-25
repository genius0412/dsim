/* THE RESULTS-SCREEN LAYOUT AUDIT, the Electron half. `scripts/resultsaudit.mjs` starts the Vite
 * server and runs this; see that file for why it exists and what each check is for.
 *
 * Offscreen and muted, like every capture in this repo: `show: false` + `offscreen: true`, audio
 * muted on the command line and on the page, one window for the whole run.
 *
 *   --port=N           the fixture's server (required)
 *   --cases=a,b        a subset of CASES
 *   --themes=dark      one theme
 *   --sizes=1366x625   a subset of SIZES (by WxH)
 *   --shots=DIR        also write a PNG per case, theme and size
 *   --verbose          say how long each board took to come up
 */
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

const arg = (k, d) => {
  const hit = process.argv.find((a) => a.startsWith(`--${k}=`));
  return hit ? hit.slice(k.length + 3) : d;
};
const PORT = arg('port', '');
const SHOTS = arg('shots', '');
const VERBOSE = process.argv.includes('--verbose');
/** a case is the fixture's own query; `&wait=1` boards are checked waiting, then again once the score lands */
const CASES = [
  'bbVersus', 'bbSolo', 'decodeVersus', 'decodeSolo', 'chainVersus',
  'bbVersus&ranked=1', 'decodeVersus&ranked=1', 'bbVersus&ranked=1&two=1&long=1', 'decodeVersus&ranked=1&two=1',
  'bbVersus&tie=1', 'decodeVersus&void=1', 'bbRecord&standing=wr', 'decodeRecord&standing=anon', 'chainRecord&standing=rank',
  'decodeVersus&ranked=1&wait=1', 'bbRecord&wait=1',
];
const THEMES = ['light', 'dark'];
/** [width, height]. 1366x625 and 1280x600 are a laptop's browser, 390x844 and 844x390 a phone, and
 *  the 1180/820 ones an iPad as Safari gives it. */
const SIZES = [
  [1920, 1080], [1440, 900], [1280, 800], [1366, 768], [1366, 625], [1280, 600], [1024, 600], [900, 700],
  [844, 390], [390, 844], [1180, 820], [820, 1180], [1180, 740],
];
const pick = (all, list, key) => (list ? all.filter((x) => list.split(',').includes(key(x))) : all);
const cases = pick(CASES, arg('cases', ''), (c) => c);
const themes = pick(THEMES, arg('themes', ''), (t) => t);
const sizes = pick(SIZES, arg('sizes', ''), ([w, h]) => `${w}x${h}`);

app.disableHardwareAcceleration();
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
app.commandLine.appendSwitch('mute-audio');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
setTimeout(() => {
  console.log('resultsaudit: WATCHDOG — gave up after 10 minutes');
  app.exit(2);
}, 600000);

/** in the page: every check, against the board as it is laid out right now. Returns failures. */
const CHECK = `(() => {
  const fails = [];
  const fail = (check, detail) => fails.push(check + ': ' + detail);
  const box = (e) => e.getBoundingClientRect();
  const stage = document.querySelector('.resx-stage');
  const table = document.querySelector('.resx-breakdown');
  if (!stage || !table) return ['mount: no results stage or breakdown on the page'];

  // NO SCROLL (docs/area/ui.md, "THE RESULTS SCREEN MUST NOT SCROLL")
  const over = stage.scrollHeight - stage.clientHeight;
  if (over > 1) fail('no-scroll', 'the stage scrolls by ' + over + 'px');

  // EVERY ACTION IS ON SCREEN AND TAPPABLE: inside the window, and the topmost thing at its centre
  const shown = [...document.querySelectorAll('.resx-foot button')].filter((e) => getComputedStyle(e).visibility === 'visible');
  if (!shown.some((e) => e.textContent.trim() === 'MENU')) fail('reachable', 'no MENU on the screen');
  for (const el of shown) {
    const b = box(el);
    const label = (el.textContent || '').trim();
    if (b.top < -1 || b.left < -1 || b.bottom > innerHeight + 1 || b.right > innerWidth + 1)
      fail('reachable', label + ' is off the window (' + Math.round(b.top) + '..' + Math.round(b.bottom) + ' of ' + innerHeight + ')');
    else {
      const hit = document.elementFromPoint((b.left + b.right) / 2, (b.top + b.bottom) / 2);
      if (!hit || !(el === hit || el.contains(hit))) fail('reachable', label + ' is covered by ' + (hit ? hit.tagName + '.' + hit.className : 'nothing'));
    }
  }

  // THE ALLIANCE FILLS: each half wears its own chip colour, resolved from the token itself, and its
  // score and its tag stay inside it
  const probe = document.createElement('i');
  stage.appendChild(probe);
  const token = (t) => { probe.style.color = 'var(' + t + ')'; return getComputedStyle(probe).color; };
  const halves = [...document.querySelectorAll('.resx-half')];
  for (const half of halves) {
    const a = half.classList.contains('red') ? 'red' : 'blue';
    const want = token('--ds-' + a + '-chip');
    const got = getComputedStyle(half).backgroundColor;
    if (got !== want) fail('alliance-fill', a + ' half is ' + got + ', not --ds-' + a + '-chip ' + want);
    const h = box(half);
    const text = document.createRange();
    text.selectNodeContents(half.querySelector('.resx-total-num'));
    for (const [what, r] of [['the score', text], ...[...half.querySelectorAll('.resx-tag, .resx-elo')].map((e) => [e.textContent, e])])
      if (r.getBoundingClientRect().right > h.right - 4) fail('half-fits', a + ': ' + what + ' runs out of the panel');
  }
  probe.remove();
  if (halves.length === 2 && Math.abs(box(halves[0]).width - box(halves[1]).width) > 1) fail('halves', 'the two halves are not one width');

  // THE BREAKDOWN: a section heads exactly its own rows, and every value sits in its alliance's column
  const heads = [...table.querySelectorAll('thead .resx-val')].map((e) => box(e).right);
  if (heads.length !== halves.length) fail('columns', heads.length + ' value columns beside ' + halves.length + ' halves');
  for (const body of table.querySelectorAll('tbody')) {
    const head = body.querySelector('.resx-section');
    if (!head || head.rowSpan !== body.rows.length) { fail('sections', 'a group without its own heading'); continue; }
    if (box(head).top > box(body.rows[0]).top + 1) fail('sections', head.textContent + ' is not on its first row');
  }
  for (const tr of table.querySelectorAll('tbody tr, tfoot tr')) {
    const vals = [...tr.querySelectorAll('.resx-val')];
    const cat = tr.querySelector('.resx-cat, .resx-sum');
    if (vals.length !== heads.length || vals.some((v, i) => Math.abs(box(v).right - heads[i]) > 1)) fail('columns', cat.textContent + ': a value is out of its column');
    const r = document.createRange();
    r.selectNodeContents(cat);
    if (r.getBoundingClientRect().right > box(vals[0]).left + 1) fail('columns', cat.textContent + ' runs into its value');
  }

  // BESIDE in a landscape window, UNDER in a portrait one
  const board = box(document.querySelector('.resx-board')), detail = box(document.querySelector('.resx-detail'));
  const beside = detail.left >= board.right - 1;
  if (beside !== innerWidth > innerHeight) fail('arrangement', beside ? 'the table is beside the card in a portrait window' : 'the table is under the card in a landscape window');
  return fails;
})()`;

/** where everything on the sheet is: the same before and after the score lands (`steady`) */
const BOXES = `Object.fromEntries(['.resx-eyebrow', '.resx-board', '.resx-half', '.resx-total-num', '.resx-roster', '.resx-detail', '.resx-breakdown tfoot', '.resx-foot', '.resx-foot button'].map((s) => {
  const b = document.querySelector(s).getBoundingClientRect();
  return [s, [b.x, b.y, b.width, b.height].map((v) => Math.round(v * 2) / 2).join(',')];
}))`;

app.whenReady().then(async () => {
  if (!PORT) {
    console.log('resultsaudit: --port=N is required (run it through `npm run resultsaudit`)');
    app.exit(2);
    return;
  }
  if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
  const win = new BrowserWindow({
    width: 1920,
    height: 1080,
    show: false,
    useContentSize: true,
    enableLargerThanScreen: true,
    webPreferences: { backgroundThrottling: false, offscreen: true, partition: 'resultsaudit' },
  });
  win.webContents.setAudioMuted(true);
  // ⚠️ A DOCUMENT BEFORE ANY EMULATION: `enableDeviceEmulation` on a webContents that has never
  // loaded took the whole process down (exit 127, nothing printed)
  await win.loadURL('about:blank');
  const js = (s) => win.webContents.executeJavaScript(s);
  const size = (w, h) => {
    win.setContentSize(w, h);
    win.webContents.enableDeviceEmulation({
      screenPosition: 'desktop',
      screenSize: { width: w, height: h },
      viewPosition: { x: 0, y: 0 },
      deviceScaleFactor: 1,
      viewSize: { width: w, height: h },
      scale: 1,
    });
  };
  /** two frames with the same layout, so a counting value or a late font cannot be caught mid-move */
  const settle = async () => {
    let last = '';
    for (let i = 0; i < 20; i++) {
      await sleep(120);
      const now = JSON.stringify(await js(BOXES));
      if (now === last) return;
      last = now;
    }
  };

  let failures = 0;
  let checked = 0;
  for (const c of cases) {
    const waiting = c.includes('&wait=1');
    const ranked = c.includes('&ranked=1');
    for (const theme of themes) {
      size(sizes[0][0], sizes[0][1]);
      for (let t = 0; ; t++) {
        try {
          await win.loadURL(`http://localhost:${PORT}/scripts/results-fixture/index.html?case=${c}&theme=${theme}`);
          break;
        } catch (e) {
          if (t >= 3) throw e;
          await sleep(1500);
        }
      }
      // skip the reveal (a stage click is the player's own skip), then let the entrances finish.
      // The first load on a cold server transforms the whole module graph, so it gets a minute.
      const t0 = Date.now();
      while (Date.now() - t0 < 60000 && !(await js(`!!document.querySelector('.resx-stage')`))) await sleep(150);
      await js(`document.querySelector('.resx-stage') && document.querySelector('.resx-stage').click()`);
      const ready = waiting ? '.resx-stage' : '.resx-actions.in';
      for (let i = 0; i < 80 && !(await js(`!!document.querySelector('${ready}')`)); i++) await sleep(100);
      if (!(await js(`!!document.querySelector('${ready}')`))) {
        console.log(`FAIL ${c} ${theme}  mount: the results screen did not reach its actions row in ${Math.round((Date.now() - t0) / 1000)}s`);
        failures++;
        continue;
      }
      if (VERBOSE) console.log(`${c} ${theme}: on screen in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
      await js(`Promise.race([
        Promise.all(document.getAnimations().filter((a) => a.effect && a.effect.getTiming().iterations !== Infinity).map((a) => a.finished.catch(() => 0))),
        new Promise((r) => setTimeout(r, 3000)),
      ]).then(() => document.fonts.ready).then(() => 1)`);
      const before = new Map();
      for (const [w, h] of sizes) {
        size(w, h);
        await settle();
        const fails = await js(CHECK);
        if (waiting) before.set(`${w}x${h}`, await js(BOXES));
        checked++;
        // A FINGER, not a mouse: every action in the row is tapped with touch events through the
        // debugger and must register a press (Safari on an iPad sends exactly this)
        if (ranked && !waiting) {
          const dbg = win.webContents.debugger;
          if (!dbg.isAttached()) dbg.attach('1.3');
          await dbg.sendCommand('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
          const pts = await js(`[...document.querySelectorAll('.resx-foot .overlay-buttons button')].map((e) => { const b = e.getBoundingClientRect(); return [(e.textContent || '').trim(), (b.left + b.right) / 2, (b.top + b.bottom) / 2]; })`);
          for (const [label, x, y] of pts) {
            const before = await js('window.__taps || 0');
            await dbg.sendCommand('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
            await dbg.sendCommand('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
            await sleep(120);
            const after = await js('window.__taps || 0');
            // the rematch vote and report links are not counted presses of their own; only the plain actions are
            if (after === before && /MENU|WATCH|QUEUE|REMATCH/.test(label)) { fails.push('tap: ' + label + ' did not register a touch press'); console.log(`FAIL ${c} ${theme} ${w}x${h}  tap: ${label} did not register a touch press`); failures++; }
          }
          await dbg.sendCommand('Emulation.setTouchEmulationEnabled', { enabled: false });
        }
        for (const f of fails) console.log(`FAIL ${c} ${theme} ${w}x${h}  ${f}`);
        failures += fails.length;
        if (SHOTS) fs.writeFileSync(path.join(SHOTS, `${c.replace(/[&=]/g, '_')}.${theme}.${w}x${h}.png`), (await win.webContents.capturePage()).toPNG());
      }
      // STEADY: the score lands on the screen that waited for it, and nothing on the sheet moves
      if (waiting) {
        await js(`window.__finish()`);
        await sleep(100);
        await js(`document.querySelector('.resx-stage').click()`);
        for (const [w, h] of sizes) {
          size(w, h);
          await settle();
          const then = before.get(`${w}x${h}`);
          const now = await js(BOXES);
          for (const k of Object.keys(now))
            if (now[k] !== then[k]) {
              console.log(`FAIL ${c} ${theme} ${w}x${h}  steady: ${k} moved when the score landed, ${then[k]} to ${now[k]}`);
              failures++;
            }
        }
      }
    }
  }
  console.log(
    failures
      ? `resultsaudit: ${failures} failure(s) across ${checked} boards`
      : `resultsaudit: ${checked} boards (${cases.length} cases x ${themes.length} themes x ${sizes.length} sizes), all pass`,
  );
  win.destroy();
  app.exit(failures ? 1 : 0);
});

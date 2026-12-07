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
const CASES = ['bbVersus', 'bbSolo', 'decodeVersus', 'decodeSolo', 'chainVersus', 'bbRanked', 'decodeRanked', 'bbRanked2v2', 'decodeRanked2v2', 'decodeRankedWait'];
const THEMES = ['light', 'dark'];
/** [width, height, one column?]. ONE is the board's own anatomy — value | label | value across the
 *  centre, each value against its alliance's panel — and every window that can hold it must get it;
 *  1366x625 and 1280x600 are a laptop's browser, where the owner met the two-column flow. The last
 *  two are the phones, which cannot hold it and flow into two columns. */
const SIZES = [
  [1920, 1080, true],
  [1366, 768, true],
  [1366, 625, true],
  [1280, 600, true],
  [1024, 600, true],
  [844, 390, false],
  [390, 844, false],
  // the iPad (10th gen) as Safari gives it: landscape, portrait, and landscape under the toolbar
  [1180, 820, true],
  [820, 1180, true],
  [1180, 740, true],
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
  console.log('resultsaudit: WATCHDOG — gave up after 5 minutes');
  app.exit(2);
}, 300000);

/** in the page: every check, against the board as it is laid out right now. Returns failures. */
const CHECK = (oneColumn, versus) => `(() => {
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
  // (a scrim or a stray layer over a button is a dead button on a touch screen)
  for (const el of document.querySelectorAll('.resx-secondary button, .resx-secondary a')) {
    const b = box(el);
    const label = (el.textContent || '').trim();
    if (b.width === 0 || b.height === 0) continue;
    if (b.top < -1 || b.left < -1 || b.bottom > innerHeight + 1 || b.right > innerWidth + 1)
      fail('reachable', label + ' is off the window (' + Math.round(b.top) + '..' + Math.round(b.bottom) + ' of ' + innerHeight + ')');
    else {
      const hit = document.elementFromPoint((b.left + b.right) / 2, (b.top + b.bottom) / 2);
      if (!hit || !(el === hit || el.contains(hit))) fail('reachable', label + ' is covered by ' + (hit ? hit.tagName + '.' + hit.className : 'nothing'));
    }
  }

  // THE ALLIANCE FILLS: each half wears its own chip colour, resolved from the token itself
  const probe = document.createElement('i');
  stage.appendChild(probe);
  const token = (t) => { probe.style.color = 'var(' + t + ')'; return getComputedStyle(probe).color; };
  for (const a of ['red', 'blue']) {
    const half = document.querySelector('.resx-half.' + a);
    if (!half) continue;
    const want = token('--ds-' + a + '-chip');
    const got = getComputedStyle(half).backgroundColor;
    if (got !== want) fail('alliance-fill', a + ' half is ' + got + ', not --ds-' + a + '-chip ' + want);
  }
  probe.remove();
  if (${versus} && !(document.querySelector('.resx-half.red') && document.querySelector('.resx-half.blue')))
    fail('alliance-fill', 'a versus board without both halves');

  // SECTIONS: a heading row, then its rows until the next heading
  const sections = [];
  for (const tr of table.querySelectorAll('tr')) {
    if (tr.classList.contains('resx-section')) sections.push({ head: tr, rows: [] });
    else if (sections.length) sections[sections.length - 1].rows.push(tr);
  }
  if (sections.length === 0) fail('sections', 'no section headings');
  for (const s of sections) {
    const title = s.head.textContent.trim();
    const h = box(s.head);
    // A SECTION NEVER BREAKS ACROSS COLUMNS: every row sits in its heading's column, under it
    for (const r of s.rows) {
      const b = box(r);
      if (Math.abs(b.left - h.left) > 1 || b.top < h.bottom - 1)
        fail('section-whole', title + ': row "' + (r.querySelector('.resx-cat') || r).textContent.trim() + '" is not under its heading (row at x ' + Math.round(b.left) + ', heading at x ' + Math.round(h.left) + ')');
    }
    // THE HEADING CENTRES OVER ITS OWN ROWS (it sat flush left when its cell shrink-wrapped)
    if (s.rows.length) {
      const range = document.createRange();
      range.selectNodeContents(s.head.querySelector('th') || s.head);
      const t = range.getBoundingClientRect();
      const left = Math.min(...s.rows.map((r) => box(r).left));
      const right = Math.max(...s.rows.map((r) => box(r).right));
      const off = (t.left + t.right) / 2 - (left + right) / 2;
      if (Math.abs(off) > 2) fail('heading-centred', title + ' is ' + Math.round(off) + 'px off the centre of its rows');
    }
  }

  // ONE COLUMN wherever one fits: every heading at one x
  const xs = [...new Set(sections.map((s) => Math.round(box(s.head).left)))];
  if (${oneColumn} && xs.length > 1) fail('one-column', 'the breakdown flows into ' + xs.length + ' columns on a window that holds one');

  // THE BOARD'S ANATOMY on one column: red value at the table's left edge, against the red panel,
  // blue value at its right edge, against the blue panel, and the label between them
  if (${oneColumn} && ${versus}) {
    const tb = box(table);
    for (const tr of table.querySelectorAll('tr:not(.resx-section)')) {
      const rv = tr.querySelector('.resx-rv'), cat = tr.querySelector('.resx-cat'), bv = tr.querySelector('.resx-bv');
      if (!rv || !cat || !bv) { fail('anatomy', 'a versus row without value | label | value'); break; }
      const label = cat.textContent.trim();
      if (Math.abs(box(rv).left - tb.left) > 1) fail('anatomy', label + ': the red value is not at the red edge');
      if (Math.abs(box(bv).right - tb.right) > 1) fail('anatomy', label + ': the blue value is not at the blue edge');
      if (!(box(rv).right <= box(cat).left + 1 && box(cat).right <= box(bv).left + 1)) fail('anatomy', label + ': value | label | value overlap');
    }
  }
  return fails;
})()`;

/** the screen before the reveal: MENU is on the window and the topmost thing at its centre */
const WAIT_CHECK = `(() => {
  const b = document.querySelector('.resx-wait .overlay-buttons button');
  if (!b) return ['wait: no MENU on the screen that waits for the final score'];
  const r = b.getBoundingClientRect();
  if (r.top < 0 || r.bottom > innerHeight || r.left < 0 || r.right > innerWidth) return ['wait: MENU is off the window'];
  const hit = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2);
  return hit && b.contains(hit) ? [] : ['wait: MENU is covered'];
})()`;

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
      const now = await js(`[...document.querySelectorAll('.resx-breakdown tr, .resx-half, .resx-secondary')].map((e) => { const b = e.getBoundingClientRect(); return [b.x, b.y, b.width, b.height].map(Math.round).join(','); }).join(';')`);
      if (now === last) return;
      last = now;
    }
  };

  let failures = 0;
  let checked = 0;
  for (const c of cases) {
    const waiting = c.endsWith('Wait');
    const ranked = /Ranked(2v2|Wait)?$/.test(c);
    const versus = c.endsWith('Versus') || ranked;
    const fixture = ranked ? c.replace(/Ranked(2v2|Wait)?$/, 'Versus') + '&ranked=1' + (c.endsWith('2v2') ? '&two=1' : '') + (waiting ? '&wait=1' : '') : c;
    for (const theme of themes) {
      size(sizes[0][0], sizes[0][1]);
      for (let t = 0; ; t++) {
        try {
          await win.loadURL(`http://localhost:${PORT}/scripts/results-fixture/index.html?case=${fixture}&theme=${theme}`);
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
      const ready = waiting ? '.resx-wait .overlay-buttons' : '.resx-secondary';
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
      for (const [w, h, one] of sizes) {
        size(w, h);
        await settle();
        const fails = waiting ? await js(WAIT_CHECK) : await js(CHECK(one, versus));
        checked++;
        // A FINGER, not a mouse: every action in the row is tapped with touch events through the
        // debugger and must register a press (Safari on an iPad sends exactly this)
        if (ranked) {
          const dbg = win.webContents.debugger;
          if (!dbg.isAttached()) dbg.attach('1.3');
          await dbg.sendCommand('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
          const pts = await js(`[...document.querySelectorAll('.resx-secondary .overlay-buttons button, .resx-wait .overlay-buttons button')].map((e) => { const b = e.getBoundingClientRect(); return [(e.textContent || '').trim(), (b.left + b.right) / 2, (b.top + b.bottom) / 2]; })`);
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
        if (SHOTS) fs.writeFileSync(path.join(SHOTS, `${c}.${theme}.${w}x${h}.png`), (await win.webContents.capturePage()).toPNG());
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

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
/** a case is the fixture's own query. These open on the SHEET; the reveal has its own cases below. */
const CASES = [
  'bbVersus', 'bbSolo', 'decodeVersus', 'decodeSolo', 'chainVersus',
  'bbVersus&ranked=1', 'decodeVersus&ranked=1', 'bbVersus&ranked=1&two=1&long=1', 'decodeVersus&ranked=1&two=1',
  'bbVersus&tie=1', 'decodeVersus&void=1', 'bbRecord&standing=wr', 'decodeRecord&standing=anon', 'chainRecord&standing=rank',
  'decodeVersus&ranked=1&lost=1',
];
/** THE REVEAL, at a laptop and a phone both ways up. Each is played whole, then skipped from every phase. */
const REVEALS = [
  'bbVersus&ranked=1&own=blue&return=28&vote=1', 'bbVersus&ranked=1&close=1&two=1&long=1&late=1500', 'decodeVersus&tie=1', 'decodeVersus&void=1&ranked=1',
  'chainVersus', 'bbVersus&own=none&ranked=1', 'bbSolo', 'bbSolo&own=blue', 'bbSolo&zero=1', 'bbSolo&beaten=1', 'decodeRecord&standing=wr&late=1200', 'bbRecord&standing=pending&two=1',
];
const REVEAL_SIZES = [[1366, 768], [390, 844], [844, 390]];
/** where each ranked board also has its two report forms opened */
const REPORT_SIZES = ['1280x800', '390x844', '844x390'];
/** ms into the reveal: the panels, the lines, the verdict, the travel */
const SKIP_AT = { versus: [150, 1900, 4300, 6050], brisk: [150, 1300, 2500, 3500], single: [100, 700, 1700, 2500] };
/** the longest a reveal may run, and a solo one, from the score landing to the live sheet */
const REVEAL_MAX_MS = 7600;
const SINGLE_MAX_MS = 5300;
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
const reveals = pick(REVEALS, arg('cases', ''), (c) => c);
const revealSizes = pick(REVEAL_SIZES, arg('sizes', ''), ([w, h]) => `${w}x${h}`);
const sizes = pick(SIZES, arg('sizes', ''), ([w, h]) => `${w}x${h}`);

app.disableHardwareAcceleration();
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
app.commandLine.appendSwitch('mute-audio');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
setTimeout(() => {
  console.log('resultsaudit: WATCHDOG — gave up after 35 minutes');
  app.exit(2);
}, 2100000);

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
  if (stage.dataset.phase !== 'sheet') fail('mount', 'the sheet is not live');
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

/** where everything on the sheet is: the same behind the reveal and after it (`steady`) */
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

  const dbg = win.webContents.debugger;
  if (!dbg.isAttached()) dbg.attach('1.3');
  const mouse = async (x, y) => {
    for (const type of ['mousePressed', 'mouseReleased'])
      await dbg.sendCommand('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
  };
  const key = (type, k, code, vk, autoRepeat = false) =>
    dbg.sendCommand('Input.dispatchKeyEvent', { type, key: k, code, windowsVirtualKeyCode: vk, autoRepeat, ...(k === 'Enter' && type === 'keyDown' ? { text: '\r' } : {}) });
  const until = async (expr, ms) => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      if (await js(`!!(${expr})`)) return true;
      await sleep(30);
    }
    return false;
  };
  /**
   * THE REPORT FORMS are a popup OVER the sheet: opened with a real press, a form moves nothing on the
   * sheet, is whole inside the window (a sheet across the foot of it on a phone), holds Tab, and one
   * Escape closes it alone and gives the focus back to its link.
   */
  const reports = async (w, h) => {
    const fails = [];
    const links = await js(`[...document.querySelectorAll('.resx-reports button')].map((e) => e.textContent.trim())`);
    if (links.length < 2) return ['report: the two report links are not on a ranked board'];
    for (const label of links) {
      const link = `[...document.querySelectorAll('.resx-reports button')].find((e) => e.textContent.trim() === ${JSON.stringify(label)})`;
      const fail = (detail) => fails.push(`report: "${label}" ${detail}`);
      const before = await js(BOXES);
      const [x, y] = await js(`(() => { const b = ${link}.getBoundingClientRect(); return [(b.left + b.right) / 2, (b.top + b.bottom) / 2]; })()`);
      await mouse(x, y);
      if (!(await until(`document.querySelector('.overlay .ds-report')`, 10000))) {
        fail('did not open');
        continue;
      }
      await sleep(250);
      const open = await js(BOXES);
      for (const k of Object.keys(before)) if (open[k] !== before[k]) fail(`moved ${k}, ${before[k]} to ${open[k]}`);
      const b = await js(`(() => { const p = document.querySelector('.overlay .ds-popup'); const b = p.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom, over: p.contains(document.elementFromPoint((b.left + b.right) / 2, b.top + 20)), wide: p.scrollWidth - p.clientWidth }; })()`);
      if (b.l < 0 || b.t < 0 || b.r > w || b.b > h) fail(`runs off the window, ${JSON.stringify(b)}`);
      if (b.wide > 0) fail(`is ${b.wide}px wider than its panel`);
      if (!b.over) fail('is under something');
      if (w <= 640 && (b.l !== 0 || b.r !== w || b.b !== h)) fail(`is not the full width of the phone, ${JSON.stringify(b)}`);
      const inside = `!!document.activeElement.closest('.overlay .ds-popup')`;
      if (!(await js(inside))) fail('does not take the focus');
      for (let i = 0; i < 14; i++) {
        await key('keyDown', 'Tab', 'Tab', 9);
        await key('keyUp', 'Tab', 'Tab', 9);
        if (await js(inside)) continue;
        fail('let Tab out');
        break;
      }
      if (SHOTS) fs.writeFileSync(path.join(SHOTS, `report-${label.split(' ').pop()}.${await js('document.documentElement.dataset.theme')}.${w}x${h}.png`), (await win.webContents.capturePage()).toPNG());
      // the match under it leaves on an Escape nobody has taken (`GameView`'s window listener)
      await js(`window.addEventListener('keydown', (e) => { window.__took = e.defaultPrevented; }, { once: true }); 1`);
      await key('keyDown', 'Escape', 'Escape', 27);
      await key('keyUp', 'Escape', 'Escape', 27);
      if (!(await until(`!document.querySelector('.ds-report')`, 1500))) fail('did not close on Escape');
      if (!(await js('window.__took === true'))) fail('let its Escape through to the match');
      if (!(await js(`document.activeElement === ${link}`))) fail('did not give the focus back to its link');
    }
    return fails;
  };

  let failures = 0;
  let checked = 0;
  for (const c of cases) {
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
      // no `&reveal=1`: the results open on the sheet, as they do in a match whose reveal never loaded.
      // The first load on a cold server transforms the whole module graph, so it gets a minute.
      const t0 = Date.now();
      while (Date.now() - t0 < 60000 && !(await js(`!!document.querySelector('.resx-stage')`))) await sleep(150);
      const ready = '.resx-stage[data-phase=sheet]';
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
      for (const [w, h] of sizes) {
        size(w, h);
        await settle();
        const fails = await js(CHECK);
        checked++;
        // A FINGER, not a mouse: every action in the row is tapped with touch events through the
        // debugger and must register a press (Safari on an iPad sends exactly this)
        if (ranked && !c.includes('&lost=1')) {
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
        if (ranked && !c.includes('&lost=1') && REPORT_SIZES.includes(`${w}x${h}`)) fails.push(...(await reports(w, h)));
        for (const f of fails) console.log(`FAIL ${c} ${theme} ${w}x${h}  ${f}`);
        failures += fails.length;
        if (SHOTS) fs.writeFileSync(path.join(SHOTS, `${c.replace(/[&=]/g, '_')}.${theme}.${w}x${h}.png`), (await win.webContents.capturePage()).toPNG());
      }
    }
  }

  // ================================================================ THE REVEAL
  /** a page waiting on the settling field, with a pad plugged in that nobody is touching */
  const settling = async (c, w, h) => {
    size(w, h);
    await win.loadURL(`http://localhost:${PORT}/scripts/results-fixture/index.html?case=${c}&reveal=1&wait=1`);
    if (!(await until(`document.querySelector('.resx-settling')`, 60000))) return false;
    // in a match the HUD has had both faces up for minutes
    await js(`Promise.all([...document.fonts].map((f) => f.load())).then(() => {
      window.__pad = { index: 0, id: 'pad', connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
      navigator.getGamepads = () => [window.__pad];
      return 1;
    })`);
    // Chromium throws away input in the first moments of a page: a key sent then never reached it
    await sleep(600);
    return true;
  };
  const SHEET = `document.querySelector('.resx-stage[data-phase=sheet]')`;
  for (const c of reveals) {
    const single = !/Versus/.test(c);
    for (const [w, h] of revealSizes) {
      const fails = [];
      const fail = (check, detail) => fails.push(`${check}: ${detail}`);
      if (!(await settling(c, w, h))) {
        console.log(`FAIL reveal ${c} ${w}x${h}  mount: no settling line`);
        failures++;
        continue;
      }
      checked++;
      // the field settles IN VIEW, and nothing of the results is over it
      if (await js(`!!document.querySelector('.resx-stage') || getComputedStyle(document.querySelector('.resx-settling')).pointerEvents !== 'none'`))
        fail('settling', 'the results are over the field before the score is final');

      // PLAYED WHOLE: it ends on the sheet, in time, with every panel and number on its own place
      await js(`window.__finish()`);
      if (!(await until(`document.querySelector('.rv')`, 1000))) fail('reveal', 'it did not play');
      const behind = await js(BOXES);
      if (!(await js(`document.querySelector('.resx-sheet').hasAttribute('inert')`))) fail('reveal', 'the sheet behind it can be pressed');
      const out = new Set();
      const covered = new Set();
      while (await js(`!${SHEET} && performance.now() - window.__shownAt < 12000`)) {
        // nothing shown runs off the window, at any moment of it
        for (const o of await js(`[...document.querySelectorAll('.rv-word, .rv-num, .rv-line, .rv-seat, .rv-final, .rv-rating, .rv-gain, .rv-corner')].filter((e) => {
          let { left, right, top, bottom } = e.getBoundingClientRect();
          // a number's line box is taller than its figures (0.73 of it)
          if (e.matches('.rv-num')) [top, bottom] = [top + (bottom - top) * 0.13, bottom - (bottom - top) * 0.13];
          return e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && e.textContent && (left < -2 || right > innerWidth + 2 || top < -2 || bottom > innerHeight + 2);
        }).map((e) => e.className)`)) out.add(o);
        for (const o of await js(`(() => {
          const c = document.querySelector('.rv-corner button')?.getBoundingClientRect();
          return !c ? [] : [...document.querySelectorAll('.rv-line > *, .rv-who, .rv-head > .rv-final')].filter((e) => {
            const r = document.createRange(); r.selectNodeContents(e); const b = r.getBoundingClientRect();
            return e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && b.width && b.right > c.left && b.left < c.right && b.bottom > c.top + 1 && b.top < c.bottom - 1;
          }).map((e) => e.textContent);
        })()`)) covered.add(o);
        await sleep(90);
      }
      for (const o of out) fail('fits', `.${o} ran off the window`);
      for (const o of covered) fail('covered', `"${o}" is under Skip`);
      const took = await js(`Math.round(window.__sheetAt - window.__shownAt)`);
      const max = single ? SINGLE_MAX_MS : REVEAL_MAX_MS;
      if (!(took <= max)) fail('length', `${took} ms, over ${max}`);
      const off = await js(`window.__landing`);
      if (!(off >= 0 && off <= 1.5)) fail('landing', `it came to rest ${off} px off the sheet`);
      if (VERBOSE) console.log(`reveal ${c} ${w}x${h}: ${took} ms, ${off.toFixed(2)} px off`);
      if (!(await until(`!document.querySelector('.rv')`, 1200))) fail('reveal', 'it is still on the page after the sheet went live');
      await sleep(c.includes('late=') ? 300 : 0);
      const after = await js(BOXES);
      for (const k of Object.keys(after)) if (after[k] !== behind[k]) fail('steady', `${k} moved, ${behind[k]} to ${after[k]}`);
      const focus = await js(`document.activeElement.textContent`);
      if (!(await js(`document.activeElement.matches('.resx-actions button.primary, .resx-actions button')`))) fail('focus', `on "${focus}", not the next action`);
      if (!(await js(`document.querySelector('.resx-stage > .ds-sr').textContent`))) fail('announce', 'the result was never said');
      if ((await js(`window.__covers.join()`)) !== 'reveal,sheet') fail('field', await js(`window.__covers.join()`));

      // ONCE: the same match's results opened again are the sheet
      await js(`window.__reopen()`);
      await sleep(200);
      if (await js(`!!document.querySelector('.rv') || !${SHEET}`)) fail('once', 'it played again on coming back');

      // SKIPPED, from each phase, each way there is: the press lands the sheet and does nothing else.
      // The pointer aims where the primary action is about to be.
      const ways = ['mouse', 'Enter', 'KeyR', 'pad'];
      for (const [i, at] of SKIP_AT[single ? 'single' : /ranked|return/.test(c) ? 'versus' : 'brisk'].entries()) {
        const way = ways[(i + reveals.indexOf(c)) % ways.length];
        const say = `at ${at} ms by ${way}`;
        if (!(await settling(c, w, h))) break;
        await js(`window.__finish()`);
        await until(`performance.now() - window.__shownAt > ${at}`, 9000);
        if (!(await js(`!!document.querySelector('.rv') && !${SHEET}`))) {
          fail('skip', `${say}: it was over already`);
          continue;
        }
        const [x, y] = await js(`(() => { const b = (document.querySelector('.resx-actions .primary') || document.querySelector('.resx-actions button')).getBoundingClientRect(); return [(b.left + b.right) / 2, (b.top + b.bottom) / 2]; })()`);
        if (way === 'mouse') await mouse(x, y);
        else if (way === 'pad') await js(`window.__pad.buttons[9] = { pressed: true, value: 1 }; 1`);
        else {
          const [k, vk] = way === 'Enter' ? ['Enter', 13] : ['r', 82];
          await key('keyDown', k, way, vk);
          for (let r = 0; r < 3; r++) await key('keyDown', k, way, vk, true);
          await until(SHEET, 400);
          for (let r = 0; r < 3; r++) await key('keyDown', k, way, vk, true);
          await key('keyUp', k, way, vk);
        }
        if (!(await until(SHEET, 400))) fail('skip', `${say}: the sheet is not live`);
        await sleep(350);
        const [taps, keys, up] = await js(`[window.__taps || 0, window.__keys, !!document.querySelector('.rv')]`);
        if (taps) fail('skip', `${say}: the press also pressed something under it`);
        if (keys) fail('skip', `${say}: the key also reached the game`);
        if (up) fail('skip', `${say}: it is still on the page`);
        // ...and the next press is an ordinary one
        await mouse(x, y);
        await sleep(60);
        if (!(await js(`window.__taps || document.querySelector('.resx-actions .on')`)) && !c.includes('Record&standing=pending')) fail('skip', `${say}: the next press did nothing`);
      }

      // WHAT IS ON A CLOCK IS NOT HIDDEN: said over the reveal, and a room about to go back has no reveal
      if (c.includes('return=')) {
        await settling(c, w, h);
        await js(`window.__finish()`);
        await sleep(1300);
        const corner = await js(`document.querySelector('.rv-corner') ? document.querySelector('.rv-corner').textContent : ''`);
        if (!/Back to the room in \d+ s/.test(corner) || !/REMATCH 1\/\d/.test(corner)) fail('timed', `the reveal hides it: "${corner}"`);
        await settling(c.replace(/return=\d+/, 'return=8'), w, h);
        await js(`window.__finish()`);
        await sleep(200);
        if (!(await js(`!!${SHEET} && !document.querySelector('.rv')`))) fail('timed', 'a reveal played with the room 8 s from closing');
      }

      // REDUCED MOTION: the same facts on one still card, and nothing travels
      await dbg.sendCommand('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
      await settling(c, w, h);
      await js(`window.__finish()`);
      await until(`document.querySelector('.rv')`, 1000);
      const moving = await js(`document.getAnimations().filter((a) => a.effect && a.effect.target && a.effect.target.closest('.rv') && a.effect.getComputedTiming().duration > 1 && a.effect.getKeyframes().some((k) => k.transform && k.transform !== 'none')).length`);
      if (moving) fail('reduced-motion', `${moving} things still travel`);
      const facts = await js(`[...document.querySelectorAll('.rv-num')].map((e) => e.textContent).sort().join()`);
      const want = await js(`[...document.querySelectorAll('.resx-total-num')].map((e) => e.textContent).sort().join()`);
      if (facts !== want) fail('reduced-motion', `it shows ${facts}, not ${want}`);
      if (!(await until(SHEET, 3200))) fail('reduced-motion', 'it did not end');
      await dbg.sendCommand('Emulation.setEmulatedMedia', { features: [] });

      for (const f of fails) console.log(`FAIL reveal ${c} ${w}x${h}  ${f}`);
      failures += fails.length;
    }
  }
  console.log(
    failures
      ? `resultsaudit: ${failures} failure(s) across ${checked} boards`
      : `resultsaudit: ${checked} boards (${cases.length} cases x ${themes.length} themes x ${sizes.length} sizes, ${reveals.length} reveals x ${revealSizes.length} sizes), all pass`,
  );
  win.destroy();
  app.exit(failures ? 1 : 0);
});

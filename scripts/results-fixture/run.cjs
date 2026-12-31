/* THE RESULTS-SCREEN AUDIT, the Electron half. `scripts/resultsaudit.mjs` starts the Vite server and
 * runs this; see that file for why it exists and what each check is for.
 *
 * Offscreen and muted, like every capture in this repo: `show: false` + `offscreen: true`, audio
 * muted on the command line and on the page, one window for the whole run.
 *
 *   --port=N           the fixture's server (required)
 *   --cases=a,b        a subset of the cases below
 *   --sizes=1366x625   a subset of the sizes (by WxH)
 *   --shots=DIR        also write a PNG per board at rest
 *   --verbose          say how long each reveal ran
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
/** THE SCREEN AT REST, a case per board that is laid out differently. It is dark in both themes, so the theme
 *  is not a dimension: one case is opened in each and must not differ. */
const CASES = [
  'bbVersus&ranked=1', 'bbVersus&ranked=1&two=1&long=1&own=blue', 'decodeVersus&ranked=1&return=300&vote=1', 'decodeVersus&ranked=1&void=1&two=1',
  'bbVersus&tie=1', 'chainVersus', 'bbSolo&beaten=1', 'decodeSolo&own=blue&foul=1', 'chainSolo&zero=1', 'bbRecord&standing=wr', 'decodeRecord&standing=anon&two=1&foul=1',
  'bbVersus&ranked=1&lost=1',
  'bbVersus&ranked=1&cards=0y', 'bbVersus&ranked=1&two=1&wide=1&cards=2r.3y', 'decodeVersus&cards=0r.1y', 'bbSolo&cards=0y', 'bbRecord&standing=rank&cards=0r',
];
/** [width, height]. 1366x625 and 1280x600 are a laptop's browser, 390x844 and 844x390 a phone, 1180x820 an iPad. */
const SIZES = [
  [1920, 1080], [2560, 1080], [1366, 768], [1366, 625], [1280, 720], [1280, 600], [1024, 768], [1180, 820],
  [844, 390], [667, 375], [390, 844], [360, 640], [820, 1180],
];
/** THE REVEAL played whole: every kind of ending at a laptop, and one match and one run on a phone both ways up */
const LAPTOP = [1366, 768];
const PHONES = [[390, 844], [844, 390]];
const REVEALS = [
  ['bbVersus&ranked=1&own=blue&return=28&vote=1', LAPTOP], ['bbVersus&ranked=1&close=1&two=1&late=1500', LAPTOP], ['decodeVersus&void=1&ranked=1', LAPTOP],
  ['bbVersus&tie=1', LAPTOP], ['chainVersus', LAPTOP], ['bbVersus&own=none&ranked=1', LAPTOP], ['bbSolo&own=blue', LAPTOP], ['bbSolo&zero=1', LAPTOP],
  ['bbSolo&beaten=1', LAPTOP], ['decodeRecord&standing=wr&late=1200', LAPTOP], ['bbRecord&standing=pending&two=1', LAPTOP],
  // the cards: a yellow on the loser, a red on who had more, both sides, two robots of one, a red each, a run
  ['bbVersus&ranked=1&cards=0y', LAPTOP], ['bbVersus&ranked=1&own=blue&cards=1r', LAPTOP], ['decodeVersus&ranked=1&cards=0r.1y', LAPTOP],
  ['bbVersus&ranked=1&two=1&wide=1&cards=2r.3y', LAPTOP], ['chainVersus&cards=0r.1r', LAPTOP], ['bbSolo&beaten=1&cards=0y', LAPTOP], ['bbRecord&standing=rank&cards=0r', LAPTOP],
  ...PHONES.map((s) => ['bbVersus&ranked=1&two=1&wide=1&cards=2r.3y', s]),
  ...PHONES.flatMap((s) => [['bbVersus&ranked=1&own=blue&return=28&vote=1', s], ['decodeSolo&beaten=1', s]]),
];
/** skipped from every phase (the panels, the lines, the verdict, the hold), each a different way */
const SKIPS = [
  ['bbVersus&ranked=1&own=blue', LAPTOP, [150, 1900, 4100, 5200]], ['chainVersus', LAPTOP, [150, 1100, 1700, 2300]], ['bbRecord&standing=wr', LAPTOP, [100, 700, 1500, 2300]],
  ['decodeVersus&ranked=1', PHONES[0], [150, 1900]], ['bbSolo', PHONES[1], [700, 1900]],
  // ...with the card on its way up, up, and the total dropping
  ['bbVersus&ranked=1&cards=1r', LAPTOP, [4200, 4700, 5100]],
];
const REPORT_SIZES = ['1280x720', '390x844', '844x390'];
/** the longest a reveal may run, and a solo one, from the score landing to live actions */
const REVEAL_MAX_MS = 6700;
const SINGLE_MAX_MS = 4300;
/** ...and what cards may add to either */
const CARDS_MAX_MS = 2500;
const only = arg('cases', '');
const onlySize = arg('sizes', '');
const pickCase = (c) => !only || only.split(',').includes(c);
const pickSize = ([w, h]) => !onlySize || onlySize.split(',').includes(`${w}x${h}`);
const cases = CASES.filter(pickCase);
const sizes = SIZES.filter(pickSize);
const reveals = REVEALS.filter(([c, s]) => pickCase(c) && pickSize(s));
const skips = SKIPS.filter(([c, s]) => pickCase(c) && pickSize(s));

app.disableHardwareAcceleration();
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
app.commandLine.appendSwitch('mute-audio');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
setTimeout(() => {
  console.log('resultsaudit: WATCHDOG — gave up after 20 minutes');
  app.exit(2);
}, 1200000);

/** in the page: what both the checks at rest and the recorder of the reveal measure with */
const TOOLS = `(() => {
  const K = Math.tan(7 * Math.PI / 180);
  const T = (window.__t = { land: () => innerWidth > innerHeight });
  /** the box of an element's own TEXT */
  T.ink = (e) => { const r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect(); };
  // a leaning box measured along the slant: where its left and its right side meet the top of the window
  T.left = (b) => b.left + K * b.bottom;
  T.right = (b) => b.right + K * b.top;
  /** the leading edge of a panel: its line (landscape), or how far down it is at x (upright) */
  T.edge = (half, x = innerWidth / 2) => {
    const b = half.querySelector('.rv-panel').getBoundingClientRect();
    const first = half.classList.contains('red') || (document.querySelector('.rv').classList.contains('single') && !T.land());
    if (T.land()) return (first ? b.right : b.left) + K * (b.top + b.bottom) / 2;
    return (first ? b.bottom : b.top) - Math.tan(3 * Math.PI / 180) * (x - innerWidth / 2);
  };
  T.first = (half) => half.classList.contains('red') || (document.querySelector('.rv').classList.contains('single') && !T.land());
  T.seen = (e) => e.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  return 1;
})()`;

/** in the page: every check on the screen at rest. Returns failures. */
const CHECK = `(() => {
  const T = window.__t;
  const fails = [];
  const fail = (check, detail) => fails.push(check + ': ' + detail);
  const rv = document.querySelector('.rv');
  if (!rv) return ['mount: no results screen'];
  if (rv.dataset.phase !== 'rest') fail('mount', 'it is not at rest');
  const land = T.land(), W = innerWidth, H = innerHeight;
  const phone = Math.min(W, H) <= 480;
  const single = rv.classList.contains('single');
  const halves = [...rv.querySelectorAll('.rv-half')];
  const mid = rv.querySelector('.rv-mid');
  const all = (s, of = rv) => [...of.querySelectorAll(s)].filter(T.seen);

  // NOTHING RUNS OFF THE WINDOW. Only the lines may scroll, and only where they cannot be read all at once.
  if (getComputedStyle(rv).overflowY !== 'clip') fail('fits', 'the screen itself can scroll');
  const over = mid.scrollHeight - mid.clientHeight;
  const tall = rv.querySelector('.rv-card.red') || rv.querySelector('.rv-tie');
  if (over > 1 && land && H >= (tall ? 760 : 600)) fail('scroll', 'the lines scroll by ' + over + ' px in a window with room for them');
  // A PHONE ON ITS SIDE SHOWS EVERY SCORE LINE AT ONCE (a TIE over them scrolls); the note under them may wait
  const last = all('.rv-line', mid).at(-1);
  if (land && phone && !tall && last && last.offsetTop + last.offsetHeight > mid.clientHeight + 1) fail('scroll', 'the last score line is under the foot of a phone held sideways');
  for (const e of all('.rv-word h2 > span, .rv-num strong, .rv-seat .rv-you, .rv-team, .rv-rate, .rv-standing, .rv-card-text > b, .rv-card-by, .rv-info p, .rv-corner')) {
    const b = e.matches('.rv-card-by') ? e.getBoundingClientRect() : T.ink(e);
    if (b.width && (b.left < -1 || b.right > W + 1 || b.top < -b.height * 0.14 || b.bottom > H + 1)) fail('fits', e.className + ' "' + e.textContent + '" runs off the window');
  }

  if (land && rv.querySelector('.rv-card')) for (const e of all('.rv-half > .rv-side :is(.rv-seat, .rv-card, .rv-standing)')) {
    const under = e.getBoundingClientRect().bottom - rv.querySelector('.rv-bar').getBoundingClientRect().top;
    if (under > 1) fail('fits', '"' + e.textContent + '" is ' + under.toFixed(0) + ' px under the bar');
  }

  // EVERY ACTION IS ON SCREEN AND TAPPABLE: inside the window, and the topmost thing at its centre
  const buttons = [...rv.querySelectorAll('.rv-bar button')].filter((e) => land || !e.closest('.rv-notes'));
  if (!buttons.some((e) => e.textContent.trim() === 'MENU')) fail('reachable', 'no MENU on the screen');
  for (const el of buttons) {
    const b = el.getBoundingClientRect();
    const label = el.textContent.trim();
    if (b.top < -1 || b.left < -1 || b.bottom > H + 1 || b.right > W + 1) fail('reachable', label + ' is off the window');
    else {
      const hit = document.elementFromPoint((b.left + b.right) / 2, (b.top + b.bottom) / 2);
      if (!hit || !(el === hit || el.contains(hit))) fail('reachable', label + ' is covered by ' + (hit ? hit.tagName + '.' + hit.className : 'nothing'));
    }
    if (el.scrollWidth > el.clientWidth + 1) fail('fits', label + ' is wider than its button');
  }

  // THE GAP (owner: "very close to the slanted lines"): on every row, from what is set there to the edge beside it
  const least = phone ? 16 : Math.max(32, W * 0.03);
  let tightest = 1e9;
  const gap = (what, px, min) => { tightest = Math.min(tightest, px); if (px < min - 1) fail('gap', what + ' is ' + px.toFixed(1) + ' px from the edge, under ' + min.toFixed(0)); };
  for (const half of halves) {
    const inside = T.first(half) ? 1 : -1;
    for (const e of all('.rv-num strong, .rv-word h2 > span, .rv-rate, .rv-team, .rv-card-text > b, .rv-card-by > span:last-child', half.querySelector('.rv-side'))) {
      const b = T.ink(e);
      if (!b.width) continue;
      // a big figure's side bearing is not ink (0.035 em)
      const bearing = e.matches('.rv-num strong') ? parseFloat(getComputedStyle(e).fontSize) * 0.035 : 0;
      if (land) gap('the panel’s "' + e.textContent + '"', bearing + inside * (T.edge(half) - (inside > 0 ? T.right(b) : T.left(b))), e.matches('.rv-num strong') ? least : least * 0.8);
      // upright, the figures' own height (0.72 of the line)
      else gap('the panel’s "' + e.textContent + '"', inside > 0 ? T.edge(half, b.right) - b.bottom + b.height * 0.14 : b.top + b.height * 0.14 - T.edge(half, b.left), 6);
    }
    if (land)
      for (const line of all('.rv-line:not(.note), .rv-mode')) {
        const cells = [...line.children];
        const e = T.first(half) ? cells[0] : cells[cells.length - 1];
        const b = T.ink(e);
        gap('"' + line.textContent + '"', T.first(half) ? T.left(b) - T.edge(half) : T.edge(half) - T.right(b), least);
      }
  }
  for (const line of all('.rv-line:not(.note)')) {
    const b = line.getBoundingClientRect();
    if (!land && (b.left < 15 || b.right > W - 15)) fail('gap', '"' + line.textContent + '" is under 16 px from the side of the window');
    // a label and its figures are clear of each other
    const inks = [...line.children].map(T.ink);
    for (let i = 1; i < inks.length; i++) if (inks[i].left - inks[i - 1].right < 4 - (land ? inks[i].height * 0.25 : 0)) fail('columns', '"' + line.textContent + '": the label runs into a figure');
  }
  // penalties are a line like any other, for every alliance on the screen
  if (!rv.querySelector('.rv-none')) {
    const row = [...rv.querySelectorAll('.rv-line.sum')].find((e) => /PENALTIES/i.test(e.textContent));
    if (!row || row.querySelectorAll('.rv-v').length !== halves.length) fail('penalties', 'no penalties line for every alliance');
  }

  // CONTRAST, on both colours, on the shade, on gold and on the arena with nothing but white behind the scrim
  const rgb = (c) => { const n = c.match(/-?[\\d.]+(e-?\\d+)?/g).map(Number); return c.startsWith('color(') ? [n[0] * 255, n[1] * 255, n[2] * 255, n[3] ?? 1] : [n[0], n[1], n[2], n[3] ?? 1]; };
  const on = (top, a, under) => under.map((v, i) => top[i] * a + v * (1 - a));
  const lum = (c) => { const [r, g, b] = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const probe = rv.appendChild(document.createElement('i'));
  const token = (t) => { probe.style.color = 'var(' + t + ')'; return rgb(getComputedStyle(probe).color).slice(0, 3); };
  const stage = token('--ds-stage-bg');
  const read = (e, ground) => {
    if (!T.ink(e).width) return;
    const s = getComputedStyle(e);
    const c = rgb(s.color);
    const got = ratio(on(c, c[3], ground), ground);
    const need = parseFloat(s.fontSize) >= 24 ? 3 : 4.5;
    if (got < need) fail('contrast', '"' + e.textContent + '" is ' + got.toFixed(2) + ':1');
  };
  for (const half of halves) {
    const a = half.classList.contains('red') ? 'red' : 'blue';
    const shade = +getComputedStyle(half.querySelector('.rv-shade')).opacity;
    const ground = on(stage, shade, token('--ds-' + a + '-chip'));
    for (const e of all(':scope > .rv-side :is(strong, .rv-word span, .rv-seat .ds-marquee-text, .rv-team, .rv-rate, .rv-standing, .rv-card-text > b, .rv-card-by)', half)) read(e, ground);
    if (rv.classList.contains('best')) for (const e of half.querySelectorAll('.rv-gold :is(strong, h2, .rv-team, .rv-standing)')) read(e, token('--ds-podium-gold'));
  }
  const scrim = rgb(getComputedStyle(rv.querySelector('.rv-scrim')).backgroundColor);
  for (const e of all('.rv-line > span, .rv-line.note, .rv-mode span, .rv-mid .rv-notes p')) read(e, on(scrim, scrim[3], [255, 255, 255]));
  for (const e of all('.rv-bar .rv-notes p, .rv-bar .ds-linkbtn, .rv-return')) read(e, stage);
  probe.remove();
  window.__tightest = tightest;
  return fails;
})()`;

/** where everything is: nothing at rest moves (`steady`) */
const BOXES = `Object.fromEntries(['.rv-panel', '.rv-half:last-of-type .rv-panel', '.rv-word', '.rv-num strong', '.rv-who', '.rv-face', '.rv-card:last-child .rv-card-text', '.rv-seat:last-child', '.rv-mode', '.rv-group', '.rv-group:last-child', '.rv-bar', '.rv-actions button:last-child'].map((s) => {
  const b = document.querySelector(s)?.getBoundingClientRect();
  return [s, b ? [b.x, b.y, b.width, b.height].map((v) => Math.round(v * 2) / 2).join(',') : 'none'];
}))`;

/** in the page, on every frame of a reveal: where the panels, the numbers and the board are */
const RECORD = `(() => {
  const T = window.__t;
  const log = (window.__log = { frames: 0, out: {}, tracks: {}, texts: 0 });
  const put = (k, v) => (log.tracks[k] ??= []).push(v);
  const step = () => {
    const rv = document.querySelector('.rv');
    if (rv && rv.dataset.at === 'rest') {
      log.frames++;
      const at = performance.now() - window.__shownAt;
      for (const half of rv.querySelectorAll('.rv-half')) {
        const a = half.classList.contains('red') ? 'red' : 'blue';
        const b = half.querySelector('.rv-panel').getBoundingClientRect();
        put(a + ' edge', T.land() ? b.left : b.top);
        const n = half.querySelector('.rv-num strong');
        const i = n.getBoundingClientRect();
        put(a + ' size', i.height);
        // the count itself: once in, the first figure stays where it is until the verdict
        if (at > 1000 && !rv.classList.contains('open')) put(a + ' first figure', T.land() ? T.left(i) : i.left);
        const text = T.ink(n);
        if (at > 950 && (text.left < -2 || text.right > innerWidth + 2)) log.out[a + ' total ' + n.textContent] = 1;
      }
      // A CARD IS SHOWN BETWEEN THE COUNT AND THE VERDICT: nothing says so before, and what was counted is what was earned
      const cards = [...rv.querySelectorAll('.rv-half > .rv-side .rv-card')];
      if (cards.length && !rv.classList.contains('open')) {
        const nums = [...rv.querySelectorAll('.rv-half > .rv-side .rv-num strong')];
        const lines = [...rv.querySelectorAll('.rv-line.sum')];
        const taken = lines.find((e) => /RED CARD/.test(e.textContent));
        const up = cards.filter(T.seen);
        if (taken && T.seen(taken) && !up.some((e) => e.matches('.red'))) log.out['the RED CARD line before the card'] = 1;
        if (up.length && !log.card) {
          log.card = at;
          nums.forEach((n, i) => {
            const sum = lines.filter((e) => e !== taken).reduce((t, e) => t + Number(e.querySelectorAll('.rv-v')[i].textContent.replace('−', '-')), 0);
            if (Number(n.textContent) !== Math.max(0, sum)) log.out['a card at ' + n.textContent + ', with ' + sum + ' earned'] = 1;
          });
        }
        // the last frame before the verdict: all of them up, clear of the figures, the words and the names
        log.held = [];
        if (up.length !== cards.length) log.held.push(cards.length - up.length + ' cards not up at the verdict');
        for (const f of rv.querySelectorAll('.rv-half > .rv-side :is(.rv-face, .rv-card-text > b, .rv-card-by)')) {
          const a = f.matches('.rv-face') ? f.getBoundingClientRect() : T.ink(f);
          if (a.left < 0 || a.right > innerWidth || a.top < 0) log.held.push('a card runs off the window');
          for (const e of rv.querySelectorAll('.rv-half > .rv-side :is(.rv-num strong, .rv-word h2, .rv-name, .rv-team), .rv-line > span')) {
            if (e.closest('.rv-mid') && !(T.land() && T.seen(e))) continue;
            // the word without its WINS, which is not up yet
            const b = T.ink(e.matches('h2') ? e.firstChild : e);
            const trim = b.height * 0.16;
            if (b.width && Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom - trim) - Math.max(a.top, b.top + trim) > 2) log.held.push('a card over "' + e.textContent + '"');
          }
        }
      }
      const c = rv.querySelector('.rv-corner button');
      if (c && T.seen(c)) {
        const s = c.getBoundingClientRect();
        const cut = rv.querySelector('.rv-mid').getBoundingClientRect().bottom;
        for (const e of rv.querySelectorAll('.rv-line > span, .rv-num strong, .rv-seat')) {
          const r = T.ink(e);
          if (at > 950 && T.seen(e) && r.right > s.left && r.left < s.right && (e.closest('.rv-mid') ? Math.min(r.bottom, cut) : r.bottom) > s.top + 1 && r.top < s.bottom - 1 && T.land()) log.out['Skip over ' + e.textContent] = 1;
        }
      }
    }
    if (rv?.dataset.phase !== 'rest') requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
  return 1;
})()`;

app.whenReady().then(async () => {
  if (!PORT) {
    console.log('resultsaudit: --port=N is required (run it through `npm run resultsaudit`)');
    app.exit(2);
    return;
  }
  if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
  const started = Date.now();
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
  const open = async (query) => {
    for (let t = 0; ; t++) {
      try {
        await win.loadURL(`http://localhost:${PORT}/scripts/results-fixture/index.html?case=${query}`);
        break;
      } catch (e) {
        if (t >= 3) throw e;
        await sleep(1500);
      }
    }
    await js(TOOLS);
  };
  /** two looks with the same layout, so a late font cannot be caught mid-move */
  const settle = async () => {
    let last = '';
    for (let i = 0; i < 30; i++) {
      await sleep(60);
      const now = JSON.stringify(await js(BOXES));
      if (now === last) return;
      last = now;
    }
  };
  const until = async (expr, ms) => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      if (await js(`!!(${expr})`)) return true;
      await sleep(20);
    }
    return false;
  };

  const dbg = win.webContents.debugger;
  if (!dbg.isAttached()) dbg.attach('1.3');
  const mouse = async (x, y) => {
    for (const type of ['mousePressed', 'mouseReleased'])
      await dbg.sendCommand('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
  };
  const key = (type, k, code, vk, autoRepeat = false) =>
    dbg.sendCommand('Input.dispatchKeyEvent', { type, key: k, code, windowsVirtualKeyCode: vk, autoRepeat, ...(k === 'Enter' && type === 'keyDown' ? { text: '\r' } : {}) });
  /**
   * THE REPORT FORMS are a popup OVER the screen: opened with a real press, a form moves nothing on it,
   * is whole inside the window (a sheet across the foot of it on a phone), holds Tab, and one Escape
   * closes it alone and gives the focus back to its link.
   */
  const reports = async (w, h) => {
    const fails = [];
    const links = await js(`[...document.querySelectorAll('.rv-reports button')].map((e) => e.textContent.trim())`);
    if (links.length < 2) return ['report: the two report links are not on a ranked board'];
    for (const label of links) {
      const link = `[...document.querySelectorAll('.rv-reports button')].find((e) => e.textContent.trim() === ${JSON.stringify(label)})`;
      const fail = (detail) => fails.push(`report: "${label}" ${detail}`);
      await js(`${link}.scrollIntoView({ block: 'nearest' }); 1`);
      const before = await js(BOXES);
      const [x, y] = await js(`(() => { const b = ${link}.getBoundingClientRect(); return [(b.left + b.right) / 2, (b.top + b.bottom) / 2]; })()`);
      await mouse(x, y);
      if (!(await until(`document.querySelector('.overlay .ds-report')`, 10000))) {
        fail('did not open');
        continue;
      }
      await sleep(250);
      const now = await js(BOXES);
      for (const k of Object.keys(before)) if (now[k] !== before[k]) fail(`moved ${k}, ${before[k]} to ${now[k]}`);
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
      if (SHOTS) fs.writeFileSync(path.join(SHOTS, `report-${label.split(' ').pop()}.${w}x${h}.png`), (await win.webContents.capturePage()).toPNG());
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
  const report = (where, fails) => {
    for (const f of fails) console.log(`FAIL ${where}  ${f}`);
    failures += fails.length;
  };
  const REST = `document.querySelector('.rv[data-phase=rest]')`;
  const LIT = `getComputedStyle(document.querySelector('.rv-half .rv-fill')).backgroundImage + getComputedStyle(document.querySelector('.rv-line .rv-l')).color + getComputedStyle(document.querySelector('.rv-bar')).backgroundColor`;

  // ================================================================ AT REST
  for (const [n, c] of cases.entries()) {
    const ranked = c.includes('&ranked=1') && !c.includes('&lost=1');
    size(...sizes[0]);
    await open(`${c}&theme=light`);
    // the first load on a cold server transforms the whole module graph, so it gets a minute
    if (!(await until(REST, 60000))) {
      report(c, ['mount: the results never came to rest']);
      continue;
    }
    await js(`Promise.all([...document.fonts].map((f) => f.load())).then(() => document.fonts.ready).then(() => 1)`);
    await sleep(700);
    if (n === 0) {
      const light = await js(LIT);
      await js(`document.documentElement.dataset.theme = 'dark'; 1`);
      if ((await js(LIT)) !== light) report(c, ['theme: the screen is not the same in both themes']);
    }
    for (const [w, h] of sizes) {
      size(w, h);
      await settle();
      const fails = await js(CHECK);
      checked++;
      if (VERBOSE) console.log(`${c} ${w}x${h}: tightest gap ${(await js('window.__tightest')).toFixed(1)} px`);
      // A FINGER, not a mouse: every action in the bar is tapped with touch events through the
      // debugger and must register a press (Safari on an iPad sends exactly this)
      if (n < 3 && Math.min(w, h) <= 820 && REPORT_SIZES.concat('1180x820').includes(`${w}x${h}`)) {
        await dbg.sendCommand('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
        const pts = await js(`[...document.querySelectorAll('.rv-bar .overlay-buttons button')].map((e) => { const b = e.getBoundingClientRect(); return [e.textContent.trim(), (b.left + b.right) / 2, (b.top + b.bottom) / 2]; })`);
        for (const [label, x, y] of pts) {
          const before = await js('window.__taps || 0');
          await dbg.sendCommand('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
          await dbg.sendCommand('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
          if (!(await until(`(window.__taps || 0) > ${before}`, 500))) fails.push(`tap: ${label} did not register a touch press`);
        }
        await dbg.sendCommand('Emulation.setTouchEmulationEnabled', { enabled: false });
      }
      if (n === 0 && ranked && REPORT_SIZES.includes(`${w}x${h}`)) fails.push(...(await reports(w, h)));
      report(`${c} ${w}x${h}`, fails);
      if (SHOTS) fs.writeFileSync(path.join(SHOTS, `${c.replace(/[&=]/g, '_')}.${w}x${h}.png`), (await win.webContents.capturePage()).toPNG());
    }
  }

  // ================================================================ THE REVEAL
  /** a page waiting on the settling field, with a pad plugged in that nobody is touching */
  const settling = async (c, w, h) => {
    size(w, h);
    await open(`${c}&reveal=1&wait=1`);
    if (!(await until(`document.querySelector('.results-settling')`, 60000))) return false;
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
  for (const [c, [w, h]] of reveals) {
    const single = !/Versus/.test(c);
    const fails = [];
    const fail = (check, detail) => fails.push(`${check}: ${detail}`);
    if (!(await settling(c, w, h))) {
      report(`reveal ${c} ${w}x${h}`, ['mount: no settling line']);
      continue;
    }
    checked++;
    // the field settles IN VIEW, and nothing of the results is over it
    if (await js(`!!document.querySelector('.rv') || getComputedStyle(document.querySelector('.results-settling')).pointerEvents !== 'none'`))
      fail('settling', 'the results are over the field before the score is final');

    // PLAYED WHOLE, with every frame of it recorded
    await js(`${RECORD}; window.__finish(); 1`);
    if (!(await until(`document.querySelector('.rv[data-phase=reveal]')`, 1000))) fail('reveal', 'it did not play');
    if (!(await js(`document.querySelector('.rv-bar').hasAttribute('inert')`))) fail('reveal', 'the actions can be pressed before they are up');
    // WHAT IS ON A CLOCK IS NOT HIDDEN
    if (c.includes('return=')) {
      await sleep(1300);
      const corner = await js(`document.querySelector('.rv-corner')?.textContent ?? ''`);
      if (!/Back to the room in \d+ s/.test(corner) || !/REMATCH 1\/\d/.test(corner)) fail('timed', `the reveal hides it: "${corner}"`);
    }
    if (!(await until(REST, 12000))) fail('reveal', 'it did not end');
    const took = await js(`Math.round(window.__restAt - window.__shownAt)`);
    if (!(took <= (single ? SINGLE_MAX_MS : REVEAL_MAX_MS) + (/cards=|void=/.test(c) ? CARDS_MAX_MS : 0))) fail('length', `${took} ms`);
    if (VERBOSE) console.log(`reveal ${c} ${w}x${h}: ${took} ms to rest`);
    const log = await js('window.__log');
    if (log.frames < 20) fail('reveal', `only ${log.frames} frames were seen`);
    for (const o of Object.keys(log.out)) fail('fits', o);
    if (/cards=|void=/.test(c) && !log.card) fail('card', 'it was not shown before the verdict');
    for (const o of new Set(log.held ?? [])) fail('card', o);
    if (/cards=/.test(c) && !/card/.test(await js(`document.querySelector('.rv > .ds-sr').textContent`))) fail('announce', 'the card was never said');
    // NO BOUNCE: a thing that travels never turns back, and never goes past where it stops
    for (const [k, v] of Object.entries(log.tracks)) {
      if (k.endsWith('first figure')) {
        if (Math.max(...v) - Math.min(...v) > 1) fail('jitter', `${k} moved ${(Math.max(...v) - Math.min(...v)).toFixed(1)} px while it counted`);
        continue;
      }
      let turns = 0;
      let way = 0;
      let from = v[0];
      for (const x of v) {
        if (Math.abs(x - from) < 1) continue;
        const d = Math.sign(x - from);
        if (way && d !== way) turns++;
        way = d;
        from = x;
      }
      // a losing panel comes in and is pushed back once
      if (turns > (k.endsWith('edge') ? 1 : 0)) fail('bounce', `${k} turned back ${turns} times`);
    }
    await sleep(c.includes('late=') ? 900 : 750);
    const at = await js(BOXES);
    if (!(await js(`document.activeElement.matches('.rv-actions button')`))) fail('focus', `on "${await js(`document.activeElement.textContent`)}", not the next action`);
    if (!(await js(`document.querySelector('.rv > .ds-sr').textContent`))) fail('announce', 'the result was never said');
    if ((await js(`window.__covers.join()`)) !== 'reveal,rest') fail('field', await js(`window.__covers.join()`));
    fails.push(...(await js(CHECK)));
    // the facts on it are the saved ones, and the player's rating change is there for good
    if (c.includes('ranked') && !c.includes('own=none')) {
      await sleep(1000);
      if (!/^Rating \d+ [+−]\d+$/.test(await js(`document.querySelector('.rv-seat.you .rv-rate')?.textContent ?? ''`))) fail('rating', `it says "${await js(`document.querySelector('.rv-seat.you .rv-rate')?.textContent`)}"`);
      if (!(await js(`parseFloat(getComputedStyle(document.querySelector('.rv-seat.you .rv-rate')).fontSize) >= 20`))) fail('rating', 'it is too small to matter');
    }
    const later = await js(BOXES);
    for (const k of Object.keys(at)) if (at[k] !== later[k]) fail('steady', `${k} moved at rest, ${at[k]} to ${later[k]}`);

    // ONCE: the same match's results opened again are simply there, in the same places
    await js(`window.__reopen()`);
    await sleep(500);
    if (!(await js(`!!${REST}`)) || (await js(`!!document.querySelector('.rv-corner')`))) fail('once', 'it played again on coming back');
    const again = await js(BOXES);
    for (const k of Object.keys(at)) if (at[k] !== again[k]) fail('landing', `${k} came to rest at ${at[k]}, and its place is ${again[k]}`);
    if (c.includes('return=')) {
      await settling(c.replace(/return=\d+/, 'return=8'), w, h);
      await js(`window.__finish()`);
      await sleep(300);
      if (!(await js(`!!${REST}`))) fail('timed', 'a reveal played with the room 8 s from closing');
    }
    report(`reveal ${c} ${w}x${h}`, fails);
  }

  // SKIPPED, from each phase, each way there is: the press brings the rest of it and does nothing else.
  // The pointer aims where the primary action is about to be.
  const ways = ['mouse', 'Enter', 'KeyR', 'pad'];
  for (const [n, [c, [w, h], phases]] of skips.entries()) {
    const fails = [];
    for (const [i, at] of phases.entries()) {
      const way = ways[(i + n) % ways.length];
      const fail = (detail) => fails.push(`skip: at ${at} ms by ${way}: ${detail}`);
      if (!(await settling(c, w, h))) break;
      await js(`window.__finish()`);
      await until(`performance.now() - window.__shownAt > ${at}`, 9000);
      if (await js(`!!${REST}`)) {
        fail('it was over already');
        continue;
      }
      const [x, y] = await js(`(() => { const b = (document.querySelector('.rv-actions .primary') || document.querySelector('.rv-actions button')).getBoundingClientRect(); return [(b.left + b.right) / 2, (b.top + b.bottom) / 2]; })()`);
      if (way === 'mouse') await mouse(x, y);
      else if (way === 'pad') await js(`window.__pad.buttons[9] = { pressed: true, value: 1 }; 1`);
      else {
        const [k, vk] = way === 'Enter' ? ['Enter', 13] : ['r', 82];
        await key('keyDown', k, way, vk);
        for (let r = 0; r < 3; r++) await key('keyDown', k, way, vk, true);
        await until(REST, 400);
        for (let r = 0; r < 3; r++) await key('keyDown', k, way, vk, true);
        await key('keyUp', k, way, vk);
      }
      if (!(await until(REST, 400))) fail('the actions are not live');
      await sleep(800);
      const [taps, keys] = await js(`[window.__taps || 0, window.__keys]`);
      if (taps) fail('the press also pressed something under it');
      if (keys) fail('the key also reached the game');
      fails.push(...(await js(CHECK)).map((f) => `skip: at ${at} ms by ${way}: ${f}`));
      // ...and the next press is an ordinary one
      await mouse(x, y);
      await sleep(60);
      if (!(await js(`window.__taps || document.querySelector('.rv-actions .on')`))) fail('the next press did nothing');
    }
    checked++;
    report(`${c} ${w}x${h}`, fails);
  }

  // REDUCED MOTION: straight to rest, with one fade and nothing that travels
  if (!only && !onlySize) {
    await dbg.sendCommand('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    for (const c of ['bbVersus&ranked=1', 'bbRecord&standing=wr&late=600']) {
      await settling(c, ...LAPTOP);
      await js(`window.__finish()`);
      const fails = [];
      if (!(await until(REST, 300))) fails.push('reduced-motion: it is not at rest at once');
      const moving = `document.getAnimations().filter((a) => a.effect?.target?.closest('.rv') && a.effect.getKeyframes().some((k) => k.transform && k.transform !== 'none')).length`;
      if (await js(moving)) fails.push('reduced-motion: something travels');
      await sleep(700);
      if (await js(moving)) fails.push('reduced-motion: something travels when the ranking lands');
      fails.push(...(await js(CHECK)));
      checked++;
      report(`reduced ${c}`, fails);
    }
  }
  const mins = ((Date.now() - started) / 60000).toFixed(1);
  console.log(
    failures
      ? `resultsaudit: ${failures} failure(s) across ${checked} boards, ${mins} min`
      : `resultsaudit: ${checked} boards (${cases.length} cases x ${sizes.length} sizes at rest, ${reveals.length} reveals, ${skips.length} skipped), all pass in ${mins} min`,
  );
  win.destroy();
  app.exit(failures ? 1 : 0);
});

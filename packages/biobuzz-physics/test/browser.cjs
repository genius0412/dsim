/**
 * `npm run physics:browser [out-folder]`: the example page in Chromium, its physics in a worker, under
 * a strict CSP. Needs Playwright on the machine (it is not a dependency of this repo) and a build from
 * `npm run physics:pack`. With an output folder it leaves a screenshot of each physics there.
 */
const { join } = require('node:path');
const { pathToFileURL } = require('node:url');
let chromium;
try {
  ({ chromium } = require('playwright'));
} catch {
  console.error('Playwright is not installed here, so nothing was checked.');
  process.exit(2);
}

/**
 * Zenith's follower uses `Math.sin` and friends, which JS engines round differently in the last digit, so
 * the same auto drives slightly differently in Chromium and in Node, in DSIM as in this package. With
 * those rounded alike everything else has to agree to the bit: DSIM's sim and Rapier.
 */
const ALIKE = `for (const f of ['sin','cos','tan','atan','atan2','asin','acos','exp','log','pow','hypot','cbrt','tanh']) {
  const real = Math[f];
  Math[f] = (...a) => Math.round(real(...a) * 1e9) / 1e9;
}`;

let failures = 0;
const check = (name, ok, detail = '') => {
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  [${detail}]` : ''}`);
};

(async () => {
  const at = (p) => pathToFileURL(join(__dirname, '..', p)).href;
  const { serve, CSP } = await import(at('examples/serve.mjs'));
  (0, eval)(ALIKE);
  const node = await import(at('dist/index.js'));
  const asked = [];
  const { server, url } = await serve({ onRequest: (p) => asked.push(p) });
  const strict = await serve({ csp: CSP.replace(" 'wasm-unsafe-eval'", '') });
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1240, height: 860 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    await page.goto(url);
    await page.waitForSelector('body[data-ready]', { timeout: 60000 });
    check('a 2D page never downloads the 3D engine or the share reader', !asked.some((p) => /\/(rapier|impl|share)-/.test(p)), asked.filter((p) => p.includes('dist')).join(' '));

    const auto = await page.evaluate(() => window.example.auto);
    const robot = await page.evaluate(() => window.example.robot());
    for (const physics of ['2d', '3d']) {
      await page.selectOption('#physics', physics);
      await page.waitForFunction((p) => window.example.run()?.physics === p, physics, { timeout: 60000 });
      const got = await page.evaluate(async (physics) => {
        const { client, auto, robot } = window.example;
        const input = { auto, robot: robot(), physics };
        const ms = [];
        let r;
        for (let i = 0; i < 5; i++) {
          const t = performance.now();
          r = await client.runAuto(input);
          ms.push(performance.now() - t);
        }
        // the same run on the page itself, with no worker
        const { runAuto } = await import('../dist/index.js');
        const page = await runAuto(input);
        return { ok: r.ok, page: page.value.digest, digest: r.value.digest, ticks: r.value.ticks, typed: r.value.poses.x instanceof Float64Array, ramp: r.value.ramp.events.map((e) => e.type).join(), ms };
      }, physics);
      check(`${physics}: the worker gives the run the page itself gives`, got.ok && got.typed && got.ticks === 1800 && got.digest === got.page, `${got.digest}; ${got.ramp}`);
      const alike = await browser.newPage();
      await alike.addInitScript(ALIKE);
      await alike.goto(url);
      const there = await alike.evaluate(async (input) => (await (await import('../dist/index.js')).runAuto(input)).value.digest, { auto, robot, physics });
      await alike.close();
      const here = await node.runAuto({ auto, robot, physics });
      check(`${physics}: with Math’s last digits rounded alike, Chromium and Node agree to the bit`, there === here.value.digest, `${there}, ${here.value.digest}`);
      console.log(`      ${physics} 30 s auto, five runs: ${got.ms.map((m) => m.toFixed(0)).join(', ')} ms`);
      if (process.argv[2]) await page.screenshot({ path: join(process.argv[2], `example-${physics}.png`) });

      const cancel = await page.evaluate(async (physics) => {
        const { client, auto, robot } = window.example;
        const input = { auto, robot: robot(), physics };
        const began = client.runAuto(input);
        await new Promise((r) => setTimeout(r, 60));
        const t = performance.now();
        const next = client.runAuto(input);
        const old = await began;
        const oldMs = performance.now() - t;
        const small = await client.standardRobot('starterbot');
        const answerMs = performance.now() - t;
        const last = await next;
        const third = client.runAuto(input);
        client.cancel();
        return { old: old.ok ? 'ok' : old.error.code, oldMs, answerMs, small: small.ok, digest: last.ok && last.value.digest, third: (await third).error?.code };
      }, physics);
      check(`${physics}: a new run cancels the one before it, and the worker is free again quickly`, cancel.old === 'aborted' && cancel.oldMs < 50 && cancel.small && cancel.answerMs < 250 && cancel.digest === got.digest && cancel.third === 'aborted', JSON.stringify(cancel));
    }
    const bad = await page.evaluate(async () => {
      const { client } = window.example;
      const share = await client.robotFromShareFile(new Uint8Array(100));
      const odd = await client.runAuto({ auto: () => 1 });
      return [share.error?.code, odd.error?.code];
    });
    check('bad input comes back through the worker as a typed error', bad[0] === 'robot' && bad[1] === 'bad-input', bad.join());
    check('no page or CSP errors', errors.length === 0, errors.slice(0, 3).join(' | '));

    const shut = await browser.newPage();
    await shut.goto(strict.url);
    await shut.waitForSelector('body[data-ready]', { timeout: 60000 });
    const said = await shut.textContent('#status');
    check("without 'wasm-unsafe-eval' a run answers with a load error", /^load: /.test(said ?? ''), said ?? '');
  } finally {
    await browser.close();
    server.close();
    strict.server.close();
  }
  console.log(failures ? `\n${failures} FAILURES` : '\nALL PASS');
  process.exit(failures ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

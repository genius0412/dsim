/**
 * `npm run physics:test`: the BUILT package against DSIM itself.
 *
 * The package under test is the tarball `physics:pack` wrote, unpacked in a folder with no
 * `node_modules`, so a missing file or a stray import fails here. What it is compared with is a loop
 * written out below on DSIM's own `createWorld`, auto seat and `step`, the calls a match makes, and
 * DSIM's `runAutoHeadless` ("Simulate in DSIM").
 */
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { autoAdapterFor, autoStartPose, createAutoSeat, loadZenithAuto, parseAutoText, runAutoHeadless } from '../../../src/auto/zenithAutos';
import type { ZenithAutoSetup } from '../../../src/auto/types';
import { SIM_DT } from '../../../src/config';
import { bbFootprint } from '../../../src/games/biobuzz/robot';
import { disposePhysics3dFor, initPhysics3d } from '../../../src/games/biobuzz/sim3d/engine';
import { simModuleFor } from '../../../src/games/sim';
import { worldHash } from '../../../src/net/checksum';
import { localizeCommand } from '../../../src/net/protocol';
import { readShareFile } from '../../../src/robotImport/shareFile';
import { coercePlayerSpec } from '../../../src/settings';
import { startMatch } from '../../../src/sim/match';
import { initPhysics } from '../../../src/sim/physicsEngine';
import { DEFAULT_ASSISTS, type RobotSetup } from '../../../src/sim/spawn';
import type { Alliance, RobotCommand, RobotSpec, StartPose } from '../../../src/types';
import { digestOf } from '../src/digest';
import { fixture, IMPORTS, INTO_HIVE, preset, RAMP, rampBlocked, rampFlower, shareFile, STROLL } from './fixtures';

const pkgDir = resolve(fileURLToPath(new URL('..', import.meta.url)));
const root = resolve(pkgDir, '../..');
let failures = 0;
let checks = 0;
const check = (name: string, ok: boolean, detail = ''): void => {
  checks++;
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  [${detail}]` : ''}`);
};

const dir = mkdtempSync(join(tmpdir(), 'dsim-physics-test-'));
process.on('exit', () => rmSync(dir, { recursive: true, force: true }));
const tgz = readdirSync(join(pkgDir, 'out')).find((f) => f.endsWith('.tgz'));
if (!tgz) throw new Error('no tarball: run npm run physics:pack');
execFileSync('tar', ['-xzf', join(pkgDir, 'out', tgz), '-C', dir]);
const built = join(dir, 'package');
const api = (await import(pathToFileURL(join(built, 'dist/index.js')).href)) as typeof import('../src/index');
type Robot = import('../src/types').Robot;
type RunInput = import('../src/types').RunInput;
type RunResult = import('../src/types').RunResult;

await initPhysics();
await initPhysics3d();

// ── DSIM's own path ─────────────────────────────────────────────────────────────────────────────
const IDLE: RobotCommand = { driveX: 0, driveY: 0, rotate: 0, leftDrive: 0, rightDrive: 0, intake: false, fire: false };
const adapter = autoAdapterFor('biobuzz')!;
const sim = simModuleFor('biobuzz');

interface Reference {
  rows: number[][];
  hashes: number[];
  elements: number[];
  hopper: number[];
  digest: string;
}
/** the longhand run: one robot (and a partner), every tick, no code shared with the package's loop */
function dsim(spec: RobotSpec, setup: ZenithAutoSetup, o: { physics: '2d' | '3d'; alliance?: Alliance; seed?: number; until?: 'done' | 'period'; partner?: { spec: RobotSpec; setup: ZenithAutoSetup } }): Reference {
  const alliance: Alliance = o.alliance ?? (parseAutoText(setup.auto).alliance === 'RED' ? 'red' : 'blue');
  const assists = { ...DEFAULT_ASSISTS, fieldCentric: false, aimAssist: true, autoIntake: false, autoFire: false };
  const startOf = (s: RobotSpec, a: ZenithAutoSetup): StartPose => autoStartPose(loadZenithAuto(a, alliance, s, adapter), alliance, adapter);
  const seats: [RobotSpec, ZenithAutoSetup][] = [[spec, setup], ...(o.partner ? [[o.partner.spec, o.partner.setup] as [RobotSpec, ZenithAutoSetup]] : [])];
  const robots: RobotSetup[] = seats.map(([s, a], id) => ({ id, alliance, spec: s, assists, startIndex: 0, zenithAuto: a, startPose: startOf(s, a) }));
  const world = sim.createWorld('match', o.seed ?? 1, robots, undefined, o.physics);
  startMatch(world);
  const drivers = seats.map(([, a], id) => createAutoSeat(world, id, a, adapter));
  const out: Reference = { rows: [], hashes: [], elements: [], hopper: [], digest: '' };
  const see = (): void => {
    const r = world.robots[0];
    out.rows.push([r.pos.x, r.pos.y, r.heading, r.vel.x, r.vel.y, r.angVel]);
    out.hopper.push(r.hopper.length);
    for (const b of world.balls) out.elements.push(b.pos.x, b.pos.y, b.z);
  };
  see();
  while (world.match.phase === 'auto') {
    const commands = new Map(drivers.map((d, id) => [id, localizeCommand(d.step(world, IDLE))]));
    world.events.length = 0;
    sim.step(world, SIM_DT, commands);
    out.hashes.push(worldHash(world));
    see();
    if (o.until === 'done' && drivers[0].status().state === 'done') break;
  }
  out.digest = digestOf(world);
  disposePhysics3dFor(world);
  return out;
}

/** every tick, bit for bit: poses, velocities, hopper, every element's position, DSIM's checksum */
function same(a: Reference, r: RunResult): string {
  if (r.ticks !== a.hashes.length) return `${r.ticks} ticks against ${a.hashes.length}`;
  const p = r.poses;
  for (let i = 0; i < a.rows.length; i++) {
    const got = [p.x[i], p.y[i], p.heading[i], p.vx[i], p.vy[i], p.omega[i]];
    const k = got.findIndex((v, j) => !Object.is(v, a.rows[i][j]));
    if (k >= 0) return `row ${i} ${['x', 'y', 'heading', 'vx', 'vy', 'omega'][k]}: ${got[k]} against ${a.rows[i][k]}`;
    if (r.hopper.count[i] !== a.hopper[i]) return `row ${i} hopper: ${r.hopper.count[i]} against ${a.hopper[i]}`;
    if (i > 0 && r.hashes![i - 1] !== a.hashes[i - 1]) return `row ${i} checksum`;
  }
  const e = r.elements!;
  if (e.xyz.length !== a.elements.length) return `${e.xyz.length} element numbers against ${a.elements.length}`;
  for (let i = 0; i < e.xyz.length; i++) if (!Object.is(e.xyz[i], Math.fround(a.elements[i]))) return `element number ${i}`;
  return r.digest === a.digest ? '' : `final world ${r.digest} against ${a.digest}`;
}

async function pkg(input: RunInput): Promise<RunResult> {
  const r = await api.runAuto({ hashes: true, elementsEvery: 1, ...input });
  if (!r.ok) throw new Error(`${r.error.code}: ${r.error.message}`);
  return r.value;
}
const must = <T>(r: { ok: true; value: T } | { ok: false; error: { message: string } }): T => {
  if (!r.ok) throw new Error(r.error.message);
  return r.value;
};

// ── robots ──────────────────────────────────────────────────────────────────────────────────────
const dsimSpec = (raw: unknown): RobotSpec => coercePlayerSpec(raw, undefined, 'biobuzz');
const fromShare = async (spec: RobotSpec): Promise<{ robot: Robot; spec: RobotSpec }> => {
  const bytes = shareFile(spec);
  const read = readShareFile(bytes);
  if (!read.ok) throw new Error(read.message);
  return { robot: must(await api.robotFromShareFile(bytes)), spec: { ...dsimSpec(read.payload.spec), name: read.payload.name } };
};
const ramp = { robot: must(api.standardRobot('pollinator', { intake: 'ramp' })), spec: dsimSpec(RAMP) };
const tank = { robot: must(api.standardRobot('starterbot')), spec: dsimSpec(preset('StarterBot')) };
const rollers = await fromShare(IMPORTS.rollers);
const rampImport = await fromShare(IMPORTS.ramp);
for (const [name, r] of Object.entries({ 'standard ramp': ramp, 'standard tank': tank, 'side-roller import': rollers, 'ramp import': rampImport })) {
  check(`robot: the package builds the ${name} DSIM does`, isDeepStrictEqual(r.robot.spec, JSON.parse(JSON.stringify(r.spec))));
}
check('robot: an import is drawn from its hull, with its ramp', rampImport.robot.summary.imported && rampImport.robot.summary.hull.length > 8 && rampImport.robot.summary.ramp?.edge === 'front' && rollers.robot.summary.ramp === null, JSON.stringify(rampImport.robot.summary.ramp));
{
  const s = ramp.robot.summary;
  check('robot: the summary has a footprint, a mouth and a ramp past it', s.hull.length === 4 && s.mouths.length === 1 && !!s.ramp && s.ramp.reachIn > 3 && s.ramp.reachIn < 4, JSON.stringify(s.ramp));
  check('robot: every standard robot builds', api.standardRobots().length === 5 && api.standardRobots().every((r) => api.standardRobot(r.id).ok));
  const file = must(api.toZenithRobot(ramp.robot));
  check('robot: toZenithRobot is the file DSIM plans with', isDeepStrictEqual(file, adapter.robot(ramp.spec)));
  const back = must(api.robotFromZenith(file));
  const b = back.summary;
  check(
    'robot: robotFromZenith keeps the size, speed, acceleration and ramp of DSIM’s own file, and says what it assumed',
    Math.abs(b.extents.front + b.extents.rear - s.extents.front - s.extents.rear) < 0.3 && Math.abs(b.topSpeedInPerS - s.topSpeedInPerS) < 0.5 && Math.abs(b.accelInPerS2 - s.accelInPerS2) < 1 && b.intake === 'ramp' && back.notes.length > 0,
    back.notes.join(' | '),
  );
  // a measured drivetrain is far slower off the line than any standard robot; it has to keep that
  const slow = must(api.robotFromZenith({ ...(file as Record<string, unknown>), kinematics: { ...(file as { kinematics: object }).kinematics, accelInPerS2: { value: 60 }, maxForwardVelInPerS: { value: 60 } } })).summary;
  check('robot: robotFromZenith takes the time between launches', (must(api.robotFromZenith(file, { shotIntervalS: 0.62 })).spec as unknown as RobotSpec).sandbox?.tune?.shotInterval === 0.62);
  check('robot: robotFromZenith gives a slow file its own acceleration and top speed', Math.abs(slow.accelInPerS2 - 60) < 1 && Math.abs(slow.topSpeedInPerS - 60) < 0.5, JSON.stringify([slow.accelInPerS2, slow.topSpeedInPerS]));
}

// ── the same run, tick for tick ─────────────────────────────────────────────────────────────────
const flowerFor = (spec: RobotSpec): string => rampFlower(bbFootprint(spec).front);
const garden = { auto: fixture('garden-cycle.auto.json') };
const park = { auto: fixture('preload-park.auto.json'), waypoints: fixture('waypoints.json') };
const kept = new Map<string, RunResult>();
for (const physics of ['2d', '3d'] as const) {
  const cases: [string, { robot: Robot; spec: RobotSpec }, ZenithAutoSetup, { alliance?: Alliance; seed?: number; until?: 'done' }][] = [
    ['standard ramp, FLOWER', ramp, { auto: flowerFor(ramp.spec) }, {}],
    ['ramp import, FLOWER', rampImport, { auto: flowerFor(rampImport.spec) }, {}],
    ['side-roller import, garden', rollers, garden, { seed: 7 }],
    ['standard tank, garden, until done', tank, garden, { until: 'done' }],
    ['standard ramp, waypoints, mirrored', ramp, park, { alliance: 'blue', until: 'done' }],
  ];
  for (const [name, r, setup, o] of cases) {
    const ref = dsim(r.spec, setup, { physics, ...o });
    const got = await pkg({ ...setup, robot: r.robot, physics, ...o });
    kept.set(`${physics} ${name}`, got);
    const why = same(ref, got);
    check(`${physics}: ${name}: ${got.ticks} ticks equal DSIM’s own, bit for bit`, why === '', why);
    if (o.until === 'done') {
      const h = runAutoHeadless({ game: 'biobuzz', spec: r.spec, setup, physics, ...(o.alliance ? { alliance: o.alliance } : {}) });
      check(`${physics}: ${name}: the trace is the one “Simulate in DSIM” gives`, JSON.stringify(got.trace) === JSON.stringify(h.trace));
    }
  }
  const pair = { spec: tank.spec, setup: { auto: STROLL } };
  const ref = dsim(ramp.spec, { auto: flowerFor(ramp.spec) }, { physics, partner: pair });
  const got = await pkg({ auto: flowerFor(ramp.spec), robot: ramp.robot, physics, partner: { robot: tank.robot, auto: STROLL } });
  const why = same(ref, got);
  check(`${physics}: a partner with its own auto: ${got.ticks} ticks equal DSIM’s own, bit for bit`, why === '' && got.partner !== null && got.partner.poses.x[got.ticks] !== got.partner.poses.x[0], why);
}

// ── what a run reports ──────────────────────────────────────────────────────────────────────────
for (const physics of ['2d', '3d'] as const) {
  for (const name of ['standard ramp, FLOWER', 'ramp import, FLOWER']) {
    const r = kept.get(`${physics} ${name}`)!;
    const types = r.ramp?.events.map((e) => e.type).join() ?? '';
    check(`${physics}: ${name}: the ramp swings out and back in`, types === 'deploy,deployed,fold,folded' && Math.max(...r.ramp!.progress) === 1 && r.ramp!.progress[r.ticks] === 0, types);
    const mine = r.events.filter((e) => e.robot === 0);
    const taken = mine.filter((e) => e.type === 'taken');
    check(`${physics}: ${name}: pollen comes out of the FLOWER into the hopper, and is fired`, taken.length > 0 && taken.some((e) => e.from === 'flower:2') && mine.filter((e) => e.type === 'fired').length > 4, `${taken.length} taken, from ${[...new Set(taken.map((e) => e.from))].join()}`);
    let held = r.hopper.start.length;
    for (const e of mine) held += e.type === 'taken' ? 1 : e.type === 'fired' || e.type === 'placed' || e.type === 'lost' ? -1 : 0;
    check(`${physics}: ${name}: the hopper’s events add up to what it ends with`, held === r.hopper.end.length && held === r.hopper.count[r.ticks], `${held} against ${r.hopper.end.length}`);
    check(`${physics}: ${name}: it touches the FLOWER`, r.contacts.some((c) => c.with === 'flower' && c.which === '2' && Math.sqrt((c.x - 68) ** 2 + (c.y - 23.4) ** 2) < 7), JSON.stringify(r.contacts.map((c) => `${c.with}${c.which}`)));
    check(`${physics}: ${name}: each path has its plan and a small deviation`, r.deviation.legs.length === 4 && r.deviation.legs.every((l) => l.planned.length >= 6 && l.maxIn < 3), r.deviation.legs.map((l) => l.maxIn.toFixed(2)).join());
    check(`${physics}: ${name}: LEAVE is scored`, r.score.blue.leave === 3 && r.end.reason === 'finished', `${r.score.blue.total}`);
  }
  const blocked = await pkg({ auto: rampBlocked(bbFootprint(ramp.spec).front), robot: ramp.robot, physics, until: 'done' });
  check(`${physics}: a ramp put out against a FLOWER is blocked`, !!blocked.ramp?.events.some((e) => e.type === 'blocked'), blocked.ramp?.events.map((e) => e.type).join());
  const hive = await pkg({ auto: INTO_HIVE, robot: tank.robot, physics, until: 'done' });
  const c = hive.contacts.find((x) => x.with === 'hive');
  check(`${physics}: driving into the HIVE’s base is a contact, where it is, with its speed`, !!c && Math.abs(c.x - 24.5) < 2 && Math.abs(c.y) < 20 && c.speed > 10, JSON.stringify(hive.contacts));
  const mate = await pkg({ auto: STROLL, robot: tank.robot, physics, until: 'done', partner: { robot: ramp.robot, start: { x: 50, y: 45, heading: 0 } } });
  check(`${physics}: a partner in the way is a contact, seen from both`, [0, 1].every((n) => mate.contacts.some((x) => x.robot === n && x.with === 'robot' && x.which === String(1 - n))), JSON.stringify(mate.contacts));
}
{
  const r = kept.get('2d standard ramp, FLOWER')!;
  check('a result is plain data: structuredClone gives it back equal', isDeepStrictEqual(structuredClone(r), r));
  const g = kept.get('2d side-roller import, garden')!;
  check('driving along the wall is a wall contact', g.contacts.some((c) => c.with === 'wall' && c.which === '-y'), JSON.stringify(g.contacts.map((c) => `${c.with}${c.which}`)));
  check('the versions are DSIM’s', r.versions.sim > 0 && r.versions.patch > 0 && /^0\./.test(r.versions.package) && /^[0-9a-f]{8}/.test(r.versions.commit), JSON.stringify(r.versions));
}

// ── slices, cancels, two at once ────────────────────────────────────────────────────────────────
for (const physics of ['2d', '3d'] as const) {
  const want = kept.get(`${physics} standard ramp, FLOWER`)!.digest;
  const want2 = kept.get(`${physics} side-roller import, garden`)!.digest;
  const a = { auto: flowerFor(ramp.spec), robot: ramp.robot, physics };
  const b = { ...garden, robot: rollers.robot, physics, seed: 7 };
  const [x, y] = await Promise.all([api.runAuto(a, { sliceMs: 1 }), api.runAuto(b, { sliceMs: 3 })]);
  check(`${physics}: two runs taking turns every few ms give what each gives alone`, x.ok && y.ok && x.value.digest === want && y.value.digest === want2);
  const abort = new AbortController();
  let last = 0;
  setTimeout(() => {
    last = performance.now();
    abort.abort();
  }, 120);
  const gone = await api.runAuto(a, { signal: abort.signal });
  const took = performance.now() - last;
  check(`${physics}: a cancel stops a run at the next slice`, !gone.ok && gone.error.code === 'aborted' && took < 100, `${took.toFixed(0)} ms`);
  const again = must(await api.runAuto(a));
  check(`${physics}: the run after a cancelled one is unchanged`, again.digest === want);
}
{
  const abort = new AbortController();
  abort.abort();
  const r = await api.runAuto({ auto: STROLL }, { signal: abort.signal });
  check('a run cancelled before it starts does nothing', !r.ok && r.error.code === 'aborted');
}

// ── bad input: a typed answer, never a throw ────────────────────────────────────────────────────
{
  const loop: Record<string, unknown> = {};
  loop.self = loop;
  const trap = Object.defineProperty({}, 'x', { enumerable: true, get: () => { throw new Error('no'); } });
  const junk: unknown[] = [undefined, null, 0, NaN, '', 'x', '{', '[]', 'null', '{}', [], {}, loop, trap, () => 1, Symbol('s'), 10n, 'a'.repeat(2_000_000), { formatVersion: 99 }, { kind: 'dsim-robot' }, { kind: 'dsim-robot', spec: 4 }, new Uint8Array(3)];
  const tries: [string, (v: unknown) => unknown][] = [
    ['runAuto', (v) => api.runAuto(v as RunInput)],
    ['runAuto auto', (v) => api.runAuto({ auto: v as string })],
    ['runAuto waypoints', (v) => (v === undefined || v === null ? null : api.runAuto({ auto: park.auto, waypoints: v as string }))],
    ['runAuto robot', (v) => (v === undefined || v === null ? null : api.runAuto({ auto: STROLL, robot: v as Robot }))],
    ['runAuto partner', (v) => (!v ? null : api.runAuto({ auto: STROLL, partner: v as NonNullable<RunInput['partner']> }))],
    ['runAuto start', (v) => (v === undefined || v === null ? null : api.runAuto({ auto: STROLL, start: v as { x: number; y: number; heading: number } }))],
    ['runAuto seed', (v) => (v === undefined || v === null || v === 0 ? null : api.runAuto({ auto: STROLL, seed: v as number }))],
    ['robotFromShareFile', (v) => api.robotFromShareFile(v as Uint8Array)],
    ['robotFromSpec', (v) => api.robotFromSpec(v)],
    ['robotFromZenith', (v) => api.robotFromZenith(v)],
    ['toZenithRobot', (v) => api.toZenithRobot(v as Robot)],
    ['standardRobot', (v) => api.standardRobot(v as string)],
  ];
  const codes = new Set(['bad-input', 'too-large', 'auto', 'robot']);
  for (const [name, f] of tries) {
    const bad: string[] = [];
    for (const [i, v] of junk.entries()) {
      try {
        const r = (await f(v)) as { ok: boolean; error?: { code: string; message: string } } | null;
        if (r === null) continue;
        if (r.ok) bad.push(`#${i} accepted`);
        else if (!codes.has(r.error!.code) || !r.error!.message) bad.push(`#${i} ${r.error!.code}: ${r.error!.message.slice(0, 80)}`);
      } catch (e) {
        bad.push(`#${i} threw ${String(e).slice(0, 80)}`);
      }
    }
    check(`junk: ${name} answers ${junk.length} kinds of it with a typed error`, bad.length === 0, bad.join('; '));
  }
  const far = STROLL.replace('"xIn":50', '"xIn":1e999');
  const r = await api.runAuto({ auto: far });
  check('junk: an auto that drives to infinity is refused, not planned', !r.ok && r.error.code === 'auto', r.ok ? '' : r.error.message);

  // a share file with bytes changed at random reads as a robot or a typed error, whatever changed
  const whole = shareFile(IMPORTS.ramp);
  let seed = 12345;
  const next = (n: number): number => (seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) % n;
  const odd: string[] = [];
  for (let i = 0; i < 400; i++) {
    const cut = i % 4 === 0 ? whole.slice(0, next(whole.length)) : whole.slice();
    for (let k = 0; k < 1 + (i % 6) && cut.length; k++) cut[next(cut.length)] = next(256);
    try {
      const got = await api.robotFromShareFile(cut);
      if (!got.ok && !codes.has(got.error.code)) odd.push(`${got.error.code}: ${got.error.message}`);
    } catch (e) {
      odd.push(String(e));
    }
  }
  check('junk: 400 damaged share files each read as a robot or a typed error', odd.length === 0, odd.slice(0, 3).join('; '));
  const wild = await api.robotFromSpec({ ...RAMP, length: 1e9, width: -4, massLb: NaN, driveRpm: Infinity });
  const s = wild.ok ? wild.value.summary : null;
  check('junk: a robot with impossible numbers comes back as one DSIM allows', !!s && s.extents.front + s.extents.rear <= 24.01 && s.extents.left > 3 && Number.isFinite(s.topSpeedInPerS) && s.massLb > 0, JSON.stringify(s?.extents));
  const { imported: _, ...noShape } = rampImport.robot.spec;
  const lost = api.robotFromSpec({ ...noShape, imported: { v: 1, hull: 'x' } });
  check('junk: an import with a broken shape is refused, not swapped for a box', !lost.ok && lost.error.code === 'robot');
}

// ── the page half, with a worker played by hand (the real one is in test/browser.cjs) ────────────
{
  const { createPhysicsClient } = (await import(pathToFileURL(join(built, 'dist/client.js')).href)) as typeof import('../src/client');
  type Sent = { t: string; id: number; call?: string };
  class Fake {
    sent: Sent[] = [];
    ended = false;
    onmessage: ((e: MessageEvent) => unknown) | null = null;
    onerror: ((e: ErrorEvent) => unknown) | null = null;
    postMessage(m: unknown): void {
      this.sent.push(m as Sent);
    }
    terminate(): void {
      this.ended = true;
    }
    say(data: object): void {
      this.onmessage?.({ data: { dsim: 1, ...data } } as MessageEvent);
    }
  }
  const made: Fake[] = [];
  const client = createPhysicsClient(() => {
    made.push(new Fake());
    return made[made.length - 1];
  });
  const codeOf = async (p: Promise<{ ok: boolean; error?: { code: string } }>): Promise<string> => (await p).error?.code ?? 'ok';
  const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
  const first = client.runAuto({ auto: STROLL });
  const second = client.runAuto({ auto: STROLL });
  await wait(5200);
  check('client: a worker still loading is not thrown away by a cancel', (await codeOf(first)) === 'aborted' && made.length === 1 && !made[0].ended);
  const list = client.standardRobots();
  made[0].say({ t: 'progress', id: made[0].sent.find((m) => m.t === 'call' && m.id > 1)!.id, at: 1, seconds: 30 });
  client.cancel();
  await wait(5200);
  const resent = made[1]?.sent.map((m) => m.call).join();
  check('client: a worker that stops answering is replaced, and what was still asked goes to the new one', (await codeOf(second)) === 'aborted' && made.length === 2 && made[0].ended && resent === 'standardRobots', resent);
  made[1].onerror?.({ message: 'blocked' } as ErrorEvent);
  check('client: a worker that fails to load answers with a load error, and the next call starts a new one', (await codeOf(list)) === 'load' && made[1].ended);
  const last = client.load();
  client.dispose();
  check('client: dispose answers what is waiting, and every later call', made.length === 3 && made[2].ended && (await codeOf(last)) === 'aborted' && (await codeOf(client.load())) === 'aborted');
}

// ── the package as a file tree ──────────────────────────────────────────────────────────────────
{
  const only2d = join(dir, 'only2d');
  cpSync(built, only2d, { recursive: true });
  const chunks = readdirSync(join(only2d, 'dist/chunks'));
  for (const f of chunks) if (/^(rapier|impl|share)-/.test(f)) rmSync(join(only2d, 'dist/chunks', f));
  const auto = readFileSync(join(built, 'examples/ramp-flower.auto.json'), 'utf8');
  const script = `import { runAuto } from './dist/index.js';
const auto = ${JSON.stringify(auto)};
const a = await runAuto({ auto, seconds: 1 }), b = await runAuto({ auto, seconds: 1, physics: '3d' });
console.log('RESULT' + JSON.stringify([a.ok, b.ok, b.ok ? '' : b.error.code]));`;
  writeFileSync(join(only2d, 'try.mjs'), script);
  const text = execFileSync(process.execPath, ['try.mjs'], { cwd: only2d, encoding: 'utf8', env: { PATH: process.env.PATH ?? '' } });
  check('2D runs with the 3D files deleted, and 3D then says it did not load', text.includes('RESULT[true,false,"load"]'), text.trim().slice(-120));

  const host = join(dir, 'host');
  cpSync(built, join(host, 'node_modules/@dsim/biobuzz-physics'), { recursive: true });
  writeFileSync(
    join(host, 'host.ts'),
    `import { load, runAuto, robotFromShareFile, PLACES, type RunResult } from '@dsim/biobuzz-physics';
import { createPhysicsClient } from '@dsim/biobuzz-physics/client';
import '@dsim/biobuzz-physics/worker';
export async function f(bytes: Uint8Array): Promise<RunResult | string> {
  await load({ physics: '3d' });
  const robot = await robotFromShareFile(bytes);
  if (!robot.ok) return robot.error.message;
  const r = await runAuto({ auto: '{}', robot: robot.value, physics: '3d' }, { signal: new AbortController().signal });
  const place: string | undefined = PLACES[r.ok && r.value.elements ? (r.value.elements.place[0] ?? 0) : 0];
  void place;
  return r.ok ? r.value : r.error.code;
}
export const client = createPhysicsClient(() => new Worker(new URL('./w.js', 'http://x/'), { type: 'module' }));
// @ts-expect-error a physics that does not exist
void load({ physics: '4d' });
`,
  );
  writeFileSync(join(host, 'package.json'), '{"type":"module"}');
  for (const mode of [['bundler', 'esnext'], ['nodenext', 'nodenext']]) {
    let said = '';
    try {
      execFileSync(process.execPath, [join(root, 'node_modules/typescript/bin/tsc'), '--noEmit', '--strict', '--noUncheckedIndexedAccess', '--exactOptionalPropertyTypes', '--verbatimModuleSyntax', '--target', 'es2022', '--lib', 'es2022,dom', '--moduleResolution', mode[0], '--module', mode[1], 'host.ts'], { cwd: host, encoding: 'utf8' });
    } catch (e) {
      said = String((e as { stdout?: string }).stdout ?? e);
    }
    check(`types: a strict host compiles against the package (${mode[0]})`, said === '', said.slice(0, 400));
  }
  const files = readdirSync(built);
  const notices = readFileSync(join(built, 'THIRD-PARTY-NOTICES.txt'), 'utf8');
  check('the tarball carries DSIM’s licence and everyone else’s notices', files.includes('LICENSE') && files.includes('NOTICE') && ['zenith-core', 'zenith-schema', 'zenith-season-biobuzz', 'zod', 'rapier2d-compat', 'rapier3d-deterministic-compat'].every((n) => notices.includes(n)));
  check('the package is private', (JSON.parse(readFileSync(join(built, 'package.json'), 'utf8')) as { private?: boolean }).private === true);
}

console.log(`\n${failures ? `${failures} FAILURES` : 'ALL PASS'} (${checks} checks)`);
process.exit(failures ? 1 : 0);

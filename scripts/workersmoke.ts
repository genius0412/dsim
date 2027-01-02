/**
 * ROOM WORKERS — `npm run test:workers` (`SIM_WORKERS`, server/roomHost.ts).
 *
 * Two halves, because the change has two halves:
 *
 *  A. THE POOL, IN THIS PROCESS. `server/roomHost.ts` driven directly with fake sockets, for the
 *     things no client can make happen on purpose: a worker dying under a live room, a socket
 *     whose send queue stops draining, a room being forgotten by its worker once nothing can
 *     reach it, and the two answers the socket thread awaits (`reattach`, the report resolvers).
 *
 *  B. THE REAL SERVER, TWICE. `server/index.ts` booted as a child process with `SIM_WORKERS=0`
 *     (every room in-process, the server as it was) and with `SIM_WORKERS=2`, and the SAME
 *     scenarios run against both over real WebSockets: a custom 1v1 from lobby to match, a
 *     spectator, a refused joiner, reports, a dropped socket reclaiming its seat, a lobby that
 *     empties, and a BIOBUZZ 3D record run. Every check has to pass on both, so the worker path
 *     is held to the behaviour of the in-process one rather than to a description of it. Both run
 *     as the alpha deployment (`SERVER_CHANNEL=alpha`, where imported robots ship); a third, with
 *     no channel, is production's import gate (`closedGate`).
 *
 * Kept out of `npm test` for the same reason `test:mm` is: a red `npm test` must keep meaning
 * "physics broke", and this boots two servers and four worker threads.
 */
import { createServer } from 'node:http';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { coerceRoomSettings } from '../src/net/protocol';
import { spawn, type ChildProcess } from 'node:child_process';
import { WebSocket } from 'ws';
import {
  CLIENT_CAPS,
  quantizeCommand,
  type ClientMsg,
  type LobbyPlayer,
  type RoomConfig,
  type ServerMsg,
} from '../src/net/protocol';
import { DEFAULT_ASSISTS, DEFAULT_SPEC } from '../src/sim/spawn';
import {
  IMPORT_HOST_OFF,
  IMPORT_HOST_OFF_CODE,
  IMPORT_ID_TAKEN,
  IMPORT_MEMBER_NEEDS_UPDATE,
  IMPORT_OFF_REFUSED,
  IMPORT_REFUSED_HERE,
  IMPORT_REFUSED_RANKED,
  IMPORT_ROOM_NEEDS_UPDATE,
  IMPORTS2_CAP,
  ROBOT_IMPORT_CAP,
} from '../src/net/imported';
import { SANDBOX_CAP, SANDBOX_REFUSED_HERE, SANDBOX_REFUSED_RANKED, SANDBOX_ROOM_NEEDS_UPDATE } from '../src/net/sandbox';
import * as IV from '../src/net/importVisuals';
import { visualBytesInUse, visualSourceKey } from '../server/importVisuals';
import { IMPORTS_OPEN_HERE } from '../server/channel';
import { glbBytes, pngBytes } from './visualFixtures';
import type { Alliance, RobotCommand } from '../src/types';
import type { Client } from '../server/room';
import {
  createRoom,
  killWorkerForTest,
  registerSocket,
  startRoomWorkers,
  workerOfForTest,
  workerPerf,
  type RoomHandle,
} from '../server/roomHost';

let failures = 0;
let passes = 0;
function check(name: string, ok: boolean, detail = ''): void {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
}
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
async function until(pred: () => boolean, ms: number, step = 20): Promise<boolean> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (pred()) return true;
    await sleep(step);
  }
  return pred();
}

function makePlayer(name: string, alliance: Alliance, startIndex: number): Omit<LobbyPlayer, 'clientId'> {
  return {
    name,
    teamName: 'Workers',
    teamNumber: 36596,
    alliance,
    startIndex,
    ready: true,
    spec: { ...DEFAULT_SPEC, name },
    assists: { ...DEFAULT_ASSISTS },
  };
}

/** a minimal imported-robot descriptor — the wire only needs it to be present */
const IMP = {
  v: 1,
  id: '0123456789abcdef',
  heightIn: 12,
  hull: [{ x: -8, y: -8 }, { x: 8, y: -8 }, { x: 8, y: 8 }, { x: -8, y: 8 }],
};

/** a full-throw stick whose direction turns slowly. A straight one pins a DECODE start pose
 *  against its wall (0.1 in on BOTH servers), and one that wanders in magnitude can sit near
 *  zero for the whole window (2.2 in, again on both) — either way the check measures nothing. */
function wander(tSec: number): RobotCommand {
  const a = tSec * 1.1;
  return { driveX: Math.cos(a), driveY: Math.sin(a), rotate: 0, leftDrive: 1, rightDrive: Math.cos(a), intake: false, fire: false };
}

// =============================================================================================
// A. the pool, in this process
// =============================================================================================

/** a socket the pool can write to, that records what it was sent */
function fakeSocket(): {
  send: (m: ServerMsg) => void;
  frames: string[];
  msgs: (t?: string) => ServerMsg[];
  setBacklog: (b: number) => void;
  closedWith: () => number | null;
} {
  const frames: string[] = [];
  let backlog = 0;
  let closed: number | null = null;
  // only the KEY: a room on a worker encodes on the worker and writes through `write`
  const send = (m: ServerMsg): void => void frames.push(JSON.stringify(m));
  registerSocket(send, {
    write: (s) => void frames.push(s),
    backlog: () => backlog,
    close: (code) => {
      closed = code;
    },
  });
  return {
    send,
    frames,
    msgs: (t) => frames.map((f) => JSON.parse(f) as ServerMsg).filter((m) => !t || m.t === t),
    setBacklog: (b) => {
      backlog = b;
    },
    closedWith: () => closed,
  };
}

function clientOn(sock: ReturnType<typeof fakeSocket>, id: string, userId: string, alliance: Alliance, startIndex = 0): Client {
  return {
    id,
    send: sock.send,
    player: { ...makePlayer(id, alliance, startIndex), clientId: id },
    connected: true,
    disconnectAt: 0,
    userId,
    caps: CLIENT_CAPS,
  };
}

const snaps = (s: ReturnType<typeof fakeSocket>): Extract<ServerMsg, { t: 'snapshot' }>[] =>
  s.msgs('snapshot') as Extract<ServerMsg, { t: 'snapshot' }>[];

/** drive one client of an in-process-API room at ~60 Hz off its own snapshots */
function driver(room: RoomHandle, id: string, sock: ReturnType<typeof fakeSocket>, gen: number): () => void {
  let tick = 0;
  const t0 = performance.now();
  const t = setInterval(() => {
    const last = snaps(sock).at(-1);
    tick = Math.max(tick + 1, (last?.serverTick ?? 0) + 1);
    const q = quantizeCommand(wander((performance.now() - t0) / 1000));
    room.onMessage(id, { t: 'input', tick, q, ack: last?.serverTick ?? 0, gen });
  }, 16);
  return () => clearInterval(t);
}

async function partA(): Promise<void> {
  console.log('\n== A. the pool, in this process ==');
  // ⚠️ THE WORKERS' ENV SAYS THE OPPOSITE OF THIS THREAD'S IMPORT GATE (read when `channel.ts`
  // loaded). A worker copies the env when it spawns, so a worker room that read its own would
  // disagree with `RemoteRoom.importState()`; the "imports across the thread" checks catch that.
  if (IMPORTS_OPEN_HERE) {
    delete process.env.ROBOT_IMPORT;
    process.env.SERVER_CHANNEL = 'stable';
  } else process.env.ROBOT_IMPORT = '1';
  check('A: SIM_WORKERS=2 starts two workers', startRoomWorkers(2) === 2);
  const ready = await until(() => (workerPerf() ?? []).every((w) => w.ready), 30_000);
  check('A: both workers load both physics backends', ready);

  // ---- a solo record run on a worker --------------------------------------------------------
  const events: string[] = [];
  let emptied = 0;
  const solo = createRoom(
    'wt-solo',
    () => {
      emptied++;
    },
    { kind: 'record', record: 'solo', game: 'decode' },
    undefined,
    (uid) => events.push(`on:${uid}`),
    (uid) => events.push(`off:${uid}`),
  );
  check('A: a new room lands on a worker', workerOfForTest(solo) >= 0);
  const s1 = fakeSocket();
  const c1 = clientOn(s1, 'a1', 'u-a', 'blue');
  solo.add(c1);
  check('A: add hands index.ts a socket key as its conn', typeof c1.conn === 'number' && c1.conn > 0);
  // before the worker has said anything: the add in flight must already count
  check('A: an add in flight is a seat (seatFor)', solo.seatFor('u-a') === 'a1');
  check('A: an add in flight fills a one-seat room (canJoin)', !solo.canJoin());
  check('A: a room with an add in flight is not abandonable', !solo.isAbandonable());
  const welcomed = await until(() => s1.msgs('welcome').length > 0, 5000);
  check('A: the worker room welcomes the client through the socket thread', welcomed);
  await until(() => solo.lobbySummary().players === 1, 2000);
  check('A: the mirror catches up (lobby players 1)', solo.lobbySummary().players === 1);
  check('A: seatFor from the mirror', solo.seatFor('u-a') === 'a1');

  solo.onMessage('a1', { t: 'start' });
  const started = await until(() => s1.msgs('matchStart').length > 0, 5000);
  check('A: start → matchStart', started);
  const ms = s1.msgs('matchStart')[0] as Extract<ServerMsg, { t: 'matchStart' }> | undefined;
  const stop = driver(solo, 'a1', s1, ms?.gen ?? 0);
  // robots are disabled through the pre-match countdown, so movement is measured from the
  // first live tick
  await until(() => snaps(s1).some((m) => m.w.match.phase !== 'pre'), 10_000, 50);
  const liveFrom = snaps(s1).findIndex((m) => m.w.match.phase !== 'pre');
  await sleep(1500);
  const ss = snaps(s1).slice(Math.max(0, liveFrom));
  const posOf = (m: Extract<ServerMsg, { t: 'snapshot' }> | undefined) => m?.w.robots.find((r) => r.id === ms?.yourRobotId)?.pos;
  const p0 = posOf(ss[0]);
  let moved = 0;
  for (const m of ss) {
    const p = posOf(m);
    if (p0 && p) moved = Math.max(moved, Math.hypot(p.x - p0.x, p.y - p0.y));
  }
  check('A: snapshots stream (≥ 20 in 1.5 s)', ss.length >= 20, `${ss.length}`);
  check('A: inputs reach the worker room (robot moved)', moved > 1, `${moved.toFixed(1)} in`);
  check('A: the one-game lock reaches the socket thread', events.includes('on:u-a'), events.join(','));
  await until(() => solo.summary() !== null, 2000);
  check('A: a live summary is mirrored (Watch Live)', solo.summary()?.kind === 'record');
  check('A: presence is mirrored', solo.presenceSnapshot().players.some((p) => p.userId === 'u-a' && p.act === 'match'));

  // ---- a host unlocks a duo-record room: the socket thread's copy of the config follows ------
  {
    const duoCfg = { kind: 'record' as const, record: 'duo' as const, game: 'decode' as const, settings: coerceRoomSettings('record', 'duo', {}) };
    const duo = createRoom('wt-duo', () => {}, duoCfg);
    const ds = fakeSocket();
    const cd = clientOn(ds, 'd1', 'u-d1', 'blue');
    duo.add(cd);
    await until(() => duo.lobbySummary().players === 1, 3000);
    check('A: a duo record room mirrors its locked config', duo.config.kind === 'record' && duo.lobbySummary().capacity === 2);
    duo.onMessage('d1', { t: 'unlockRoom' });
    const unlocked = await until(() => duo.config.kind === 'versus', 3000);
    check('A: unlocking a worker room updates the socket thread copy of the config (kind, record, settings)',
      unlocked && duo.config.record === undefined && duo.config.settings?.preset === 'custom' && !duo.soloRecord);
    duo.onMessage('d1', { t: 'roomSettings', patch: { perAlliance: { red: 2, blue: 2 } } });
    const grown = await until(() => duo.lobbySummary().capacity === 4, 3000);
    check('A: a settings change on a worker room reaches the capacity the join door reads', grown);
    duo.detach('d1', cd.conn, true); // leave, so the room empties and later room counts stay true
    await sleep(300);
  }

  // ---- a socket that stops draining is skipped, then resumes --------------------------------
  s1.setBacklog(300 * 1024);
  await sleep(250);
  const before = snaps(s1).length;
  await sleep(500);
  const during = snaps(s1).length - before;
  s1.setBacklog(0);
  await sleep(250);
  const after0 = snaps(s1).length;
  await sleep(500);
  const resumed = snaps(s1).length - after0;
  check('A: a backed-up socket is skipped (Client.backlog crosses the thread)', during === 0, `${during} snapshots while backed up`);
  check('A: ...and resumes once it drains', resumed >= 8, `${resumed} in 500 ms`);
  stop();

  // ---- the worker dies under the room --------------------------------------------------------
  const idx = workerOfForTest(solo);
  await killWorkerForTest(idx);
  const lostOk = await until(() => s1.closedWith() === 1011, 3000);
  check('A: a lost worker closes its rooms’ sockets (1011)', lostOk, String(s1.closedWith()));
  check('A: ...drops the room from the registry (onEmpty)', emptied === 1);
  check('A: ...and lets the one-game lock go', events.includes('off:u-a'), events.join(','));
  const back = await until(() => !!workerPerf()?.[idx]?.ready, 30_000);
  check('A: the dead worker is respawned', back);

  // ---- a room after the respawn; lobby leave; dispose -----------------------------------------
  let emptied2 = 0;
  const lobby = createRoom(
    'wt-lobby',
    () => {
      emptied2++;
    },
    { kind: 'versus', game: 'decode' },
  );
  const s2 = fakeSocket();
  const c2 = clientOn(s2, 'b1', 'u-b', 'red');
  lobby.add(c2);
  check('A: a room works after a respawn', await until(() => s2.msgs('welcome').length > 0, 5000));
  const w = workerOfForTest(lobby);
  await until(() => lobby.lobbySummary().players === 1, 2000);
  lobby.detach('b1', c2.conn, true);
  check('A: the last one out of a lobby empties it', await until(() => emptied2 === 1, 3000));
  const disposed = await until(() => (workerPerf()?.[w]?.rooms ?? -1) === 0, 10_000, 100);
  check('A: an emptied room is forgotten by its worker', disposed, `worker ${w} rooms ${workerPerf()?.[w]?.rooms}`);
  // a joiner that read the room out of the registry before it emptied adds itself now: an
  // in-process Room would take them, so a forgotten worker room must come back, not swallow it
  const s3 = fakeSocket();
  const c3 = clientOn(s3, 'b2', 'u-c', 'red');
  lobby.add(c3);
  check('A: a late joiner revives a forgotten room (welcomed, not left hanging)', await until(() => s3.msgs('welcome').length > 0, 5000));
  check('A: ...which counts on a worker again', await until(() => (workerPerf() ?? []).some((x) => x.rooms > 0), 2000));
  lobby.detach('b2', c3.conn, true);
  const gone = await until(() => (workerPerf() ?? []).every((x) => x.rooms === 0), 10_000, 100);
  check('A: ...and is forgotten again when it empties', gone, JSON.stringify(workerPerf()?.map((x) => x.rooms)));

  // ---- imported robots across the thread (docs/area/netcode.md, IMPORTED ROBOTS) ---------------
  // The join, rejoin and spectate doors ask `importState()` of the room, and for a room on a
  // worker that is a MIRROR a message behind plus whatever has been posted since — the same
  // arrangement `canJoin` counts an add in flight for. The worker's own Room refuses the rest.
  {
    const imp = createRoom('wt-imp', () => {}, { kind: 'versus', game: 'decode', imports: true });
    const si = fakeSocket();
    const ci = clientOn(si, 'i1', 'u-i', 'red');
    ci.player.spec = { ...ci.player.spec, imported: IMP } as typeof ci.player.spec;
    check('A: a custom room on a worker allows imported robots (answered on the socket thread)', imp.importState().allows);
    imp.add(ci);
    check('A: an imported robot still in flight already counts', imp.importState().hasImport);
    await until(() => si.msgs('welcome').length > 0, 5000);
    await until(() => imp.lobbySummary().players === 1, 2000);
    check('A: ...and so does the mirror once the worker has applied it', imp.importState().hasImport && !imp.importState().capless);
    check('A: ...and its robot id rides the mirror (one id per room)', (imp.importState().ids ?? []).includes(IMP.id));
    const sd = fakeSocket();
    const cd = clientOn(sd, 'd1', 'u-d', 'blue');
    cd.player.spec = { ...cd.player.spec, imported: IMP } as typeof cd.player.spec;
    imp.add(cd);
    check('A: a second seat with the same robot id, in flight, already shows its id', (imp.importState().ids ?? []).filter((x) => x === IMP.id).length === 2);
    await sleep(400);
    check(
      'A: the worker room refuses a second seat with the same robot id, with the sentence, and does not seat it',
      sd.msgs('welcome').length === 0 && sd.msgs('error').some((m) => (m as { message?: string }).message === IMPORT_ID_TAKEN),
    );
    const so = fakeSocket();
    const co = clientOn(so, 'o1', 'u-o', 'blue');
    co.caps = [];
    imp.add(co);
    check('A: a seat without the cap, in flight, counts as one (capless)', imp.importState().capless);
    await sleep(400);
    check(
      'A: the worker room refuses that seat beside an imported robot, with the sentence, and does not seat it',
      so.msgs('welcome').length === 0 && so.msgs('error').some((m) => (m as { message?: string }).message === IMPORT_ROOM_NEEDS_UPDATE),
    );
    check('A: ...and the mirror settles back to no seat without the cap', await until(() => !imp.importState().capless, 3000));
    // a SANDBOX robot rides the same mirror (`RoomFacts.imports.sandbox`): in flight, then applied
    const sbr = createRoom('wt-sbx', () => {}, { kind: 'versus', game: 'decode', imports: false });
    const ss = fakeSocket();
    const cs = clientOn(ss, 's1', 'u-s', 'red');
    cs.player.spec = { ...cs.player.spec, sandbox: { shot: 'topspin' } };
    check('A: a custom room on a worker allows sandbox robots with the importer closed', !!sbr.importState().sandbox?.allows && !sbr.importState().allows);
    sbr.add(cs);
    check('A: a sandbox robot still in flight already counts', !!sbr.importState().sandbox?.has);
    await until(() => ss.msgs('welcome').length > 0, 5000);
    await until(() => sbr.lobbySummary().players === 1, 2000);
    check('A: ⚠️ ...and so does the mirror once the worker has applied it', !!sbr.importState().sandbox?.has && !sbr.importState().sandbox?.capless, JSON.stringify(sbr.importState().sandbox));
    const rec = createRoom('wt-imp-rec', () => {}, { kind: 'record', record: 'solo', game: 'decode', imports: true });
    check('A: a record room on a worker does not allow imported robots', !rec.importState().allows);
  }

  // ---- where the importer ships: `RoomConfig.imports`, decided on THIS thread ---------------------
  // Each room is joined by `add`, past the door, so what seats or refuses is the worker's own Room.
  {
    const here = IMPORTS_OPEN_HERE;
    const impClient = (sock: ReturnType<typeof fakeSocket>, id: string, alliance: Alliance): Client => {
      const c = clientOn(sock, id, `u-${id}`, alliance);
      c.player.spec = { ...c.player.spec, imported: IMP } as typeof c.player.spec;
      return c;
    };
    const answered = (sock: ReturnType<typeof fakeSocket>): Promise<boolean> =>
      until(() => sock.msgs('welcome').length > 0 || sock.msgs('error').length > 0, 5000);
    const refusedHere = (sock: ReturnType<typeof fakeSocket>): boolean =>
      sock.msgs('welcome').length === 0 && sock.msgs('error').some((m) => (m as { message?: string }).message === IMPORT_REFUSED_HERE);

    const dflt = createRoom('wt-gate', () => {}, { kind: 'versus', game: 'decode' });
    check(
      `A: a worker room built with no \`imports\` takes this thread's gate (${here ? 'open' : 'closed'}), not the worker's env`,
      dflt.importState().allows === here && dflt.config.imports === here,
    );
    const sg = fakeSocket();
    dflt.add(impClient(sg, 'g1', 'red'));
    await answered(sg);
    check(
      "A: ⚠️ ...and the worker's Room agrees: it seats or refuses an imported robot by that same answer",
      here ? sg.msgs('welcome').length > 0 : refusedHere(sg),
      JSON.stringify(sg.msgs('error')),
    );

    const shut = createRoom('wt-shut', () => {}, { kind: 'versus', game: 'decode', imports: false });
    check('A: a room closed by its config does not allow imported robots (the socket thread)', !shut.importState().allows);
    const ss = fakeSocket();
    shut.add(impClient(ss, 's1', 'red'));
    await answered(ss);
    check('A: ...the worker refuses one with the sentence, and does not seat it', refusedHere(ss), JSON.stringify(ss.msgs('error')));
    const sp = fakeSocket();
    shut.add(clientOn(sp, 's2', 'u-s2', 'red'));
    await answered(sp);
    check('A: ...and seats a standard robot', sp.msgs('welcome').length > 0);
    shut.onMessage('s2', { t: 'visualPut', kind: 'top', id: IMP.id, total: 12, seq: 0, data: IV.bytesToBase64(new Uint8Array(12).fill(7)) });
    const rr = await until(() => sp.msgs('visualRefused').length > 0, 3000);
    check(
      'A: ...and its look relay refuses an upload with the room reason',
      rr && (sp.msgs('visualRefused')[0] as { reason?: string }).reason === 'room',
      JSON.stringify(sp.msgs('visualRefused')),
    );

    const op = createRoom('wt-open', () => {}, { kind: 'versus', game: 'decode', imports: true });
    const so2 = fakeSocket();
    op.add(impClient(so2, 'o1', 'red'));
    await answered(so2);
    check('A: the same room opened by its config allows them on both threads', op.importState().allows && so2.msgs('welcome').length > 0);
  }

  // ---- the host's "Imported robots" setting, across the thread (`'imports2'`) ---------------------
  // The door reads `RemoteRoom.importState()`, whose host term comes from `config.settings`, which
  // follows the worker's room through `applyFacts`: a message behind. The worker's `Room.add` asks again.
  {
    const impClient = (sock: ReturnType<typeof fakeSocket>, id: string, alliance: Alliance, iid = IMP.id): Client => {
      const c = clientOn(sock, id, `u-${id}`, alliance);
      c.player.spec = { ...c.player.spec, imported: { ...IMP, id: iid } } as typeof c.player.spec;
      return c;
    };
    const answered = (sock: ReturnType<typeof fakeSocket>): Promise<boolean> =>
      until(() => sock.msgs('welcome').length > 0 || sock.msgs('error').length > 0, 5000);
    const hostOffErr = (sock: ReturnType<typeof fakeSocket>): boolean =>
      sock.msgs('welcome').length === 0 &&
      sock.msgs('error').some((m) => (m as { message?: string; code?: string }).message === IMPORT_HOST_OFF && (m as { code?: string }).code === IMPORT_HOST_OFF_CODE);

    const pub = createRoom('wt-pub', () => {}, { kind: 'versus', game: 'decode', imports: true, settings: coerceRoomSettings('versus', undefined, { listed: true }) });
    const ps = pub.importState();
    check("A: a Public room on a worker reads 'Not allowed' on the socket thread, and says it is the host (hostOff)", !ps.allows && ps.hostOff === true);
    const sp = fakeSocket();
    pub.add(impClient(sp, 'pp', 'red'));
    await answered(sp);
    check('A: ...and the worker room refuses an imported join with the host-off sentence and its code', hostOffErr(sp), JSON.stringify(sp.msgs('error')));

    const priv = createRoom('wt-priv', () => {}, { kind: 'versus', game: 'decode', imports: true, settings: coerceRoomSettings('versus', undefined, { listed: false }) });
    const sh = fakeSocket();
    priv.add(clientOn(sh, 'ph', 'u-ph', 'red'));
    await answered(sh);
    check('A: a Private room on a worker allows imports', priv.importState().allows && priv.importState().hostOff === undefined);
    priv.onMessage('ph', { t: 'roomSettings', patch: { importedRobots: 'off' } });
    // the mirror is a message behind: the door would still let an import through...
    const stale = priv.importState().allows;
    const sj = fakeSocket();
    priv.add(impClient(sj, 'pj', 'blue', 'fedcba9876543210'));
    await answered(sj);
    check("A: ⚠️ a host's 'Not allowed' that the door's mirror has not seen yet is still enforced by the worker's Room.add, with the code",
      stale && hostOffErr(sj), JSON.stringify(sj.msgs('error')));
    check('A: ...and the mirror catches up (config.settings follows the worker, hostOff on the socket thread)',
      await until(() => priv.importState().hostOff === true && !priv.importState().allows, 3000));
    priv.onMessage('ph', { t: 'roomSettings', patch: { importedRobots: 'on' } });
    check("A: ...'on' clears it on both threads", await until(() => priv.importState().allows, 3000));
    const sk = fakeSocket();
    priv.add(impClient(sk, 'pk', 'blue', 'fedcba9876543210'));
    await answered(sk);
    check('A: ...and an imported join is seated again', sk.msgs('welcome').length > 0);
    priv.onMessage('ph', { t: 'roomSettings', patch: { importedRobots: 'off' } });
    await sleep(300);
    check("A: ⚠️ 'Not allowed' is refused while a seat holds an import (the worker's changeSettings), and the room still allows them",
      sh.msgs('error').some((m) => (m as { message?: string }).message === IMPORT_OFF_REFUSED) && priv.importState().allows);

    // visualDrop and the look report's robot, across the thread
    const png = pngBytes(64, 64, { noise: true, seed: 3 });
    const base = visualBytesInUse();
    for (let seq = 0; seq < IV.visualFrames(png.length); seq++) {
      const s = IV.visualSpan(png.length, seq);
      priv.onMessage('pk', { t: 'visualPut', kind: 'top', id: 'fedcba9876543210', total: png.length, seq, data: IV.bytesToBase64(png, s.start, s.end) });
    }
    check('A: an upload on the worker holds its bytes', await until(() => visualBytesInUse() - base === png.length, 3000));
    priv.onMessage('pk', { t: 'visualDrop' });
    check('A: ⚠️ visualDrop crosses the thread and frees them', await until(() => visualBytesInUse() === base, 3000), String(visualBytesInUse() - base));
    priv.onMessage('ph', { t: 'start' });
    await until(() => sk.msgs('matchStart').length > 0, 5000);
    const kRobot = (sk.msgs('matchStart')[0] as Extract<ServerMsg, { t: 'matchStart' }> | undefined)?.yourRobotId ?? -1;
    const rep = await priv.resolveReport('ph', kRobot);
    check("A: resolveReport names the reported import across the thread (the `look` report's robot)",
      rep?.reportedId === 'u-pk' && rep.robot?.id === 'fedcba9876543210', JSON.stringify(rep));
  }

  // ---- a signed-in watcher pays by account, across the thread (`rekeyWatcher`) ----------------------
  {
    const room = createRoom('wt-rekey', () => {}, { kind: 'versus', game: 'decode', imports: true });
    const so = fakeSocket();
    const co = clientOn(so, 'ro', 'u-ro', 'red');
    co.player.spec = { ...co.player.spec, imported: IMP } as typeof co.player.spec;
    room.add(co);
    await until(() => so.msgs('welcome').length > 0, 5000);
    const mesh = glbBytes({ tris: 25_000 }); // ~0.9 MiB
    for (let seq = 0; seq < IV.visualFrames(mesh.length); seq++) {
      const s = IV.visualSpan(mesh.length, seq);
      room.onMessage('ro', { t: 'visualPut', kind: 'mesh', id: IMP.id, total: mesh.length, seq, data: IV.bytesToBase64(mesh, s.start, s.end) });
    }
    await until(() => so.msgs('visualReady').length > 0, 5000);
    const n = Math.floor(IV.VISUAL_SERVE_CLIENT_BYTES / mesh.length);
    const addr = visualSourceKey('ip:198.51.100.7');
    const ws: ReturnType<typeof fakeSocket>[] = [];
    for (let i = 0; i <= n; i++) {
      const sw = fakeSocket();
      room.addSpectator({ id: `rw${i}`, send: sw.send, player: { ...makePlayer(`rw${i}`, 'red', 0), clientId: `rw${i}` }, connected: true, disconnectAt: 0, caps: CLIENT_CAPS, budgetKey: addr });
      ws.push(sw);
    }
    await until(() => ws.every((w) => w.msgs('welcome').length > 0), 5000);
    for (let i = 0; i <= n; i++) room.onMessage(`rw${i}`, { t: 'visualGet', owner: 'ro', id: IMP.id, kind: 'mesh' });
    const busy = (w: ReturnType<typeof fakeSocket>): boolean => w.msgs('visualRefused').some((m) => (m as { reason?: string }).reason === 'busy');
    await until(() => busy(ws[n]), 3000);
    check(`A: ${n + 1} watchers on one address share one serve window on a worker: the last is busy`, busy(ws[n]) && ws.slice(0, n).every((w) => !busy(w)));
    room.rekeyWatcher(`rw${n}`, visualSourceKey('u:acct-rw'));
    room.onMessage(`rw${n}`, { t: 'visualGet', owner: 'ro', id: IMP.id, kind: 'mesh' });
    check('A: ⚠️ rekeyWatcher crosses the thread: the same watcher, now its account, is streamed the mesh',
      await until(() => ws[n].msgs('visualChunk').length > 0, 5000) && ws[n].msgs('visualRefused').length === 1);
    // give the bytes back, so the budget checks further down start from what they read
    const held = visualBytesInUse();
    room.detach('ro', co.conn, true);
    await until(() => visualBytesInUse() === held - mesh.length, 3000);
  }

  // ---- reattach and the report resolvers answer across the thread ----------------------------
  const vs = createRoom('wt-vs', () => {}, { kind: 'versus', game: 'decode' });
  const sx = fakeSocket();
  const sy = fakeSocket();
  const cx = clientOn(sx, 'x1', 'u-x', 'red');
  const cy = clientOn(sy, 'y1', 'u-y', 'blue');
  vs.add(cx);
  vs.add(cy);
  await until(() => sy.msgs('welcome').length > 0, 5000);
  const tokenY = (sy.msgs('welcome')[0] as Extract<ServerMsg, { t: 'welcome' }> | undefined)?.seatToken ?? '';
  vs.onMessage('x1', { t: 'start' });
  await until(() => sy.msgs('matchStart').length > 0, 5000);
  const yRobot = (sy.msgs('matchStart')[0] as Extract<ServerMsg, { t: 'matchStart' }> | undefined)?.yourRobotId ?? -1;
  const rep = await vs.resolveReport('x1', yRobot);
  check('A: resolveReport answers across the thread', rep?.reporterId === 'u-x' && rep?.reportedId === 'u-y', JSON.stringify(rep));
  const srep = await vs.resolveScoreReport('x1');
  check('A: resolveScoreReport answers across the thread', srep?.reporterId === 'u-x' && srep?.roomCode === 'wt-vs', JSON.stringify(srep));
  vs.detach('y1', cy.conn, false); // a network drop mid-match: the seat is held
  await sleep(100);
  const sz = fakeSocket();
  const refused = await vs.reattach('y1', sz.send, undefined, undefined, 'not-the-token');
  check('A: reattach with the wrong seat token is refused', refused === null);
  const nc = await vs.reattach('y1', sz.send, undefined, undefined, tokenY);
  check('A: reattach with the seat token answers with the new socket key', typeof nc === 'number' && nc > 0, String(nc));
  const rj = await until(() => sz.msgs('rejoined').some((m) => (m as { ok: boolean }).ok), 3000);
  check('A: the reclaimed seat is told on its new socket', rj);
  check('A: ...and gets a snapshot there', await until(() => snaps(sz).length > 0, 3000));

  // ---- the visuals relay across the thread (docs/area/netcode.md, VISUALS RELAY) ------------------
  // The relay lives IN the worker's room: the bytes, their validation and the stream timer run on
  // the worker, and the socket thread only writes the frames. What this proves is the part a
  // headless Room cannot: frames crossing the batch boundary intact, the socket's backlog
  // (a mirror, in steps of 16 KiB) pacing the worker's stream, and the process budget being ONE
  // counter that the socket thread can read although a worker wrote it.
  {
    const png = pngBytes(128, 128, { noise: true, seed: 5 }); // 3 chunks
    const mesh = glbBytes({ tris: 6000 }); // 216 KB, 9 chunks
    const room = createRoom('wt-vis', () => {}, { kind: 'versus', game: 'decode', imports: true });
    const so = fakeSocket();
    const sv = fakeSocket();
    const co = clientOn(so, 'vo', 'u-vo', 'red');
    co.player.spec = { ...co.player.spec, imported: IMP } as typeof co.player.spec;
    const cv = clientOn(sv, 'vv', 'u-vv', 'blue');
    room.add(co);
    room.add(cv);
    await until(() => so.msgs('welcome').length > 0 && sv.msgs('welcome').length > 0, 5000);
    const base = visualBytesInUse();
    const put = (kind: IV.VisualKind, bytes: Uint8Array): void => {
      for (let seq = 0; seq < IV.visualFrames(bytes.length); seq++) {
        const sp = IV.visualSpan(bytes.length, seq);
        room.onMessage('vo', { t: 'visualPut', kind, id: IMP.id, total: bytes.length, seq, data: IV.bytesToBase64(bytes, sp.start, sp.end) });
      }
    };
    const got = (sock: ReturnType<typeof fakeSocket>, kind: IV.VisualKind): Uint8Array => {
      const cs = (sock.msgs('visualChunk') as Extract<ServerMsg, { t: 'visualChunk' }>[]).filter((m) => m.kind === kind);
      const out = new Uint8Array(cs[0]?.total ?? 0);
      for (const c of cs) out.set(IV.base64ToBytes(c.data) ?? new Uint8Array(0), IV.visualSpan(c.total, c.seq).start);
      return out;
    };
    const eq = (a: Uint8Array, b: Uint8Array): boolean => a.length === b.length && a.length > 0 && a.every((x, i) => x === b[i]);
    put('top', png);
    check('A: the owner’s upload is announced to the other seat across the thread', await until(() => sv.msgs('visualReady').length === 1, 3000));
    check('A: ...and to the owner', so.msgs('visualReady').length === 1);
    check('A: ⚠️ the process budget is one shared counter: the socket thread reads what the worker reserved', await until(() => visualBytesInUse() - base === png.length, 2000), String(visualBytesInUse() - base));
    room.onMessage('vv', { t: 'visualGet', owner: 'vo', id: IMP.id, kind: 'top' });
    check('A: a request is streamed from the worker, in order, identical', await until(() => got(sv, 'top').length === png.length && sv.msgs('visualChunk').length === 3, 3000) && eq(got(sv, 'top'), png));
    check('A: the owner, who did not ask, was sent no chunk', so.msgs('visualChunk').length === 0);
    // pacing by the socket's backlog: it is mirrored in 16 KiB steps and re-read by the pool
    sv.setBacklog(64 * 1024);
    put('mesh', mesh); // a write to the viewer's socket, which is what makes the pool read its backlog
    await until(() => sv.msgs('visualReady').length === 2, 3000);
    await sleep(150);
    room.onMessage('vv', { t: 'visualGet', owner: 'vo', id: IMP.id, kind: 'mesh' });
    await sleep(400);
    check('A: ⚠️ a viewer whose socket is backed up is handed no chunk, however long it waits', sv.msgs('visualChunk').filter((m) => (m as { kind?: string }).kind === 'mesh').length === 0);
    sv.setBacklog(0);
    check('A: ...and the stream resumes the moment it drains, and arrives identical', await until(() => eq(got(sv, 'mesh'), mesh) && sv.msgs('visualChunk').length === 3 + 9, 5000), String(sv.msgs('visualChunk').length));
    // the owner leaves the lobby: the worker frees, the shared counter shows it
    room.detach('vo', co.conn, true);
    check('A: the owner leaving frees the assets, and the budget with them (seen from the socket thread)', await until(() => visualBytesInUse() === base, 3000), String(visualBytesInUse() - base));
    // a worker that dies with assets in its rooms must not leak the process budget
    const sx2 = fakeSocket();
    const room2 = createRoom('wt-vis2', () => {}, { kind: 'versus', game: 'decode', imports: true });
    const cx2 = clientOn(sx2, 'vx', 'u-vx', 'red');
    cx2.player.spec = { ...cx2.player.spec, imported: IMP } as typeof cx2.player.spec;
    room2.add(cx2);
    await until(() => sx2.msgs('welcome').length > 0, 5000);
    const w2 = workerOfForTest(room2);
    for (let seq = 0; seq < IV.visualFrames(png.length); seq++) {
      const sp = IV.visualSpan(png.length, seq);
      room2.onMessage('vx', { t: 'visualPut', kind: 'top', id: IMP.id, total: png.length, seq, data: IV.bytesToBase64(png, sp.start, sp.end) });
    }
    check('A: a second room on a worker holds a picture', await until(() => visualBytesInUse() - base === png.length, 3000));
    await killWorkerForTest(w2);
    check('A: ⚠️ a worker that dies with a picture in one of its rooms gives the bytes back (the pool zeroes its slot)', await until(() => visualBytesInUse() === base, 5000), String(visualBytesInUse() - base));
    await until(() => !!workerPerf()?.[w2]?.ready, 30_000);
  }
}

// =============================================================================================
// B. the real server, twice
// =============================================================================================

class Sock {
  private ws!: WebSocket;
  readonly log: ServerMsg[] = [];
  clientId = '';
  seatToken = '';
  robotId = -1;
  gen = 0;
  serverTick = 0;
  snapshots = 0;
  ack = 0;
  firstPos: { x: number; y: number } | null = null;
  /** furthest the robot has been from `firstPos` */
  maxMoved = 0;
  private drive: ReturnType<typeof setInterval> | null = null;
  private sendTick = 0;
  private readonly listeners = new Set<() => void>();

  constructor(
    private readonly url: string,
    /** do the 3D loading handshake (`physicsReady` on welcome, `viewReady` on matchStart) */
    private readonly threeD = false,
    /** the network address this client comes from, as the proxy reports it */
    private readonly from?: string,
  ) {}

  open(): Promise<this> {
    return new Promise((resolve, reject) => {
      this.ws = new WebSocket(this.url, this.from ? { headers: { 'x-forwarded-for': this.from } } : {});
      this.ws.on('open', () => resolve(this));
      this.ws.on('error', reject);
      this.ws.on('message', (d) => this.onMsg(String(d)));
    });
  }

  private onMsg(s: string): void {
    const m = JSON.parse(s) as ServerMsg;
    this.log.push(m);
    if (m.t === 'welcome') {
      this.clientId = m.clientId;
      if (m.seatToken) this.seatToken = m.seatToken;
      if (this.threeD) this.send({ t: 'physicsReady' });
    } else if (m.t === 'matchStart') {
      this.robotId = m.yourRobotId;
      this.gen = m.gen ?? 0;
      if (this.threeD) this.send({ t: 'viewReady', gen: this.gen });
    } else if (m.t === 'snapshot') {
      this.snapshots++;
      this.serverTick = m.serverTick;
      this.ack = m.ackInputTick;
      const r = m.w.robots.find((x) => x.id === this.robotId);
      // movement counts from the first LIVE tick: robots are disabled through the countdown
      if (r && m.w.match.phase !== 'pre') {
        this.firstPos ??= { x: r.pos.x, y: r.pos.y };
        this.maxMoved = Math.max(this.maxMoved, Math.hypot(r.pos.x - this.firstPos.x, r.pos.y - this.firstPos.y));
      }
    }
    for (const l of this.listeners) l();
  }

  send(m: ClientMsg): void {
    if (this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m));
  }

  join(room: string, config: RoomConfig, name: string, alliance: Alliance, startIndex = 0): void {
    this.send({ t: 'join', room, config, player: makePlayer(name, alliance, startIndex), caps: CLIENT_CAPS });
  }

  /** the first message of type `t` (from `from` on) matching `pred`, or null on timeout */
  until<T extends ServerMsg['t']>(
    t: T,
    pred: (m: Extract<ServerMsg, { t: T }>) => boolean = () => true,
    ms = 8000,
    from = 0,
  ): Promise<Extract<ServerMsg, { t: T }> | null> {
    const find = (): Extract<ServerMsg, { t: T }> | null => {
      for (let i = from; i < this.log.length; i++) {
        const m = this.log[i];
        if (m.t === t && pred(m as Extract<ServerMsg, { t: T }>)) return m as Extract<ServerMsg, { t: T }>;
      }
      return null;
    };
    const hit = find();
    if (hit) return Promise.resolve(hit);
    return new Promise((resolve) => {
      const l = (): void => {
        const h = find();
        if (!h) return;
        this.listeners.delete(l);
        clearTimeout(timer);
        resolve(h);
      };
      const timer = setTimeout(() => {
        this.listeners.delete(l);
        resolve(null);
      }, ms);
      this.listeners.add(l);
    });
  }

  startDriving(): void {
    this.stopDriving();
    // every driver starts the same path from its own t = 0, so both servers see the same stick
    const t0 = performance.now();
    this.drive = setInterval(() => {
      this.sendTick = Math.max(this.sendTick + 1, this.serverTick + 1);
      const q = quantizeCommand(wander((performance.now() - t0) / 1000));
      this.send({ t: 'input', tick: this.sendTick, q, ack: this.serverTick, gen: this.gen });
    }, 16);
  }

  stopDriving(): void {
    if (this.drive) clearInterval(this.drive);
    this.drive = null;
  }

  moved(): number {
    return this.maxMoved;
  }

  /** a clean close (1000): the client leaving on purpose */
  close(): void {
    this.stopDriving();
    this.ws.close(1000);
  }

  /** the network going away: no close frame, the server sees 1006 */
  drop(): void {
    this.stopDriving();
    this.ws.terminate();
  }
}

interface Server {
  label: string;
  url: string;
  http: string;
  proc: ChildProcess;
  log: string[];
}

/** `channel`: the server's `SERVER_CHANNEL`. 'alpha' is the deployment the importer ships to; '' is
 *  production, which sets none. Neither gets `ROBOT_IMPORT`, so each reads its gate as deployed. */
async function boot(label: string, port: number, workers: number, channel = 'alpha', jwksUrl = ''): Promise<Server> {
  const env: NodeJS.ProcessEnv = { ...process.env, PORT: String(port), SIM_WORKERS: String(workers) };
  // nothing here may reach a real database, identity provider or region router
  for (const k of ['DATABASE_URL', 'NEON_AUTH_URL', 'FLY_REGION', 'SERVER_REGION', 'MAX_ROOMS', 'FLY_MACHINE_ID']) delete env[k];
  for (const k of ['ROBOT_IMPORT', 'SERVER_CHANNEL', 'LAN_MODE']) delete env[k];
  if (jwksUrl) env.NEON_AUTH_JWKS_URL = jwksUrl;
  else delete env.NEON_AUTH_JWKS_URL;
  if (channel) env.SERVER_CHANNEL = channel;
  const proc = spawn(process.execPath, ['--import', 'tsx', 'server/index.ts'], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  const log: string[] = [];
  proc.stdout!.on('data', (d) => log.push(String(d)));
  proc.stderr!.on('data', (d) => log.push(String(d)));
  const s: Server = { label, url: `ws://127.0.0.1:${port}`, http: `http://127.0.0.1:${port}`, proc, log };
  const up = await until(() => log.join('').includes('physics ready'), 60_000, 100);
  if (!up) throw new Error(`${label} did not boot:\n${log.join('')}`);
  if (workers > 0) {
    const end = Date.now() + 60_000;
    while (Date.now() < end) {
      const p = await perf(s);
      if ((p.workers ?? []).length === workers && p.workers!.every((w) => w.ready)) break;
      await sleep(200);
    }
  }
  return s;
}

interface Perf {
  rooms: number;
  capRooms: number;
  workers?: { worker: number; alive: boolean; ready: boolean; rooms: number }[];
}
async function perf(s: Server): Promise<Perf> {
  const r = await fetch(`${s.http}/api/perf`);
  return (await r.json()) as Perf;
}

let codeSeq = 0;
const newCode = (): string => `wt${Date.now().toString(36).slice(-4)}${codeSeq++}`;

async function scenarios(s: Server): Promise<void> {
  const L = (name: string): string => `B[${s.label}]: ${name}`;
  const open = (threeD = false): Promise<Sock> => new Sock(s.url, threeD).open();
  const cap0 = (await perf(s)).capRooms;

  // ---- a custom 1v1, lobby to match ------------------------------------------------------------
  const code = newCode();
  const versus: RoomConfig = { kind: 'versus', game: 'decode' };
  const A = await open();
  A.join(code, versus, 'A', 'red');
  check(L('the host is welcomed'), !!(await A.until('welcome')));
  const B = await open();
  B.join(code, versus, 'B', 'blue');
  check(L('the roster reaches both seats'), !!(await A.until('roster', (m) => m.players.length === 2)));
  check(L('a joiner with another season is refused by name'), await (async () => {
    const X = await open();
    X.join(code, { kind: 'versus', game: 'chain' }, 'X', 'red');
    const e = await X.until('error');
    X.close();
    return e?.code === 'game_mismatch';
  })());
  A.send({ t: 'start' });
  const msA = await A.until('matchStart');
  const msB = await B.until('matchStart');
  check(L('start → matchStart on both seats'), !!msA && !!msB);
  A.startDriving();
  B.startDriving();
  await until(() => A.firstPos !== null, 10_000, 50);
  await sleep(2500);
  check(L('snapshots stream (≥ 20 in 1.5 s)'), A.snapshots >= 20 && B.snapshots >= 20, `${A.snapshots}/${B.snapshots}`);
  // an idle robot moves ≤ 0.1 in; a driven one that starts against a wall can manage only a few
  const movedAB = Math.max(A.moved(), B.moved());
  check(L('inputs are applied (a robot moved, ackInputTick moving)'), movedAB > 1 && A.ack > 0, `${movedAB.toFixed(1)} in, ack ${A.ack}`);
  const p1 = await perf(s);
  check(L('/api/perf counts the live match'), p1.rooms >= 1 && p1.capRooms === cap0 + 1, `rooms ${p1.rooms} cap ${p1.capRooms}`);

  const S = await open();
  S.send({ t: 'spectate', room: code, caps: CLIENT_CAPS });
  const sms = await S.until('matchStart');
  check(L('a spectator gets the match with robot -1'), sms?.yourRobotId === -1);
  check(L('...and snapshots'), !!(await S.until('snapshot')));
  check(L('the seats are told somebody is watching'), !!(await A.until('spectators', (m) => m.n === 1)));

  const D = await open();
  D.join(code, versus, 'D', 'red');
  const busy = await D.until('error');
  check(L('a joiner at a running match is told it is in progress'), busy?.code === 'in_progress', busy?.message);
  D.close();

  const mark = A.log.length;
  A.send({ t: 'report', robotId: msB?.yourRobotId ?? 1, reason: 'afk' });
  check(L('a player report is answered'), !!(await A.until('reported', () => true, 5000, mark)));
  const mark2 = A.log.length;
  A.send({ t: 'reportScore', detail: 'test' });
  check(L('a misscore report is answered'), !!(await A.until('reported', () => true, 5000, mark2)));

  // the network drops B; B comes back on a new socket with its seat token
  const bId = B.clientId;
  const bToken = B.seatToken;
  B.drop();
  await sleep(300);
  const Bw = await open();
  Bw.send({ t: 'rejoin', room: code, clientId: bId, caps: CLIENT_CAPS, seatToken: 'wrong' });
  const nope = await Bw.until('rejoined');
  check(L('a rejoin with the wrong seat token is refused'), nope?.ok === false);
  Bw.close();
  const B2 = await open();
  B2.send({ t: 'rejoin', room: code, clientId: bId, caps: CLIENT_CAPS, seatToken: bToken });
  const rj = await B2.until('rejoined');
  check(L('a rejoin with the seat token reclaims the seat, on the live generation'), rj?.ok === true && rj.gen === msB?.gen, JSON.stringify(rj));
  B2.robotId = msB?.yourRobotId ?? -1;
  B2.gen = msB?.gen ?? 0;
  check(L('...and resyncs with a snapshot'), !!(await B2.until('snapshot')));
  B2.startDriving();
  const n0 = B2.snapshots;
  await sleep(600);
  check(L('...and keeps streaming'), B2.snapshots - n0 >= 10, `${B2.snapshots - n0}`);
  A.close();
  B2.close();
  S.close();

  // ---- a lobby that empties is gone -------------------------------------------------------------
  const code2 = newCode();
  const E = await open();
  E.join(code2, versus, 'E', 'red');
  await E.until('welcome');
  const F = await open();
  F.join(code2, versus, 'F', 'blue');
  await E.until('roster', (m) => m.players.length === 2);
  const capMid = (await perf(s)).capRooms;
  F.close();
  check(L('a lobby leave shrinks the roster'), !!(await E.until('roster', (m) => m.players.length === 1, 5000, E.log.length)));
  E.close();
  let capEnd = capMid;
  for (let i = 0; i < 30; i++) {
    capEnd = (await perf(s)).capRooms;
    if (capEnd === capMid - 1) break;
    await sleep(100);
  }
  check(L('the last one out takes the room with them'), capEnd === capMid - 1, `${capMid} → ${capEnd}`);

  // ---- a BIOBUZZ 3D record run --------------------------------------------------------------------
  const code3 = newCode();
  const R = await open(true);
  R.join(code3, { kind: 'record', record: 'solo', game: 'biobuzz' }, 'R', 'blue');
  await R.until('welcome');
  await sleep(200); // let `physicsReady` land ahead of the start
  R.send({ t: 'start' });
  const ms3 = await R.until('matchStart', () => true, 15_000);
  check(L('a BIOBUZZ record run starts in 3D'), ms3?.physics === '3d', JSON.stringify(ms3?.physics));
  R.startDriving();
  await until(() => R.firstPos !== null, 20_000, 50);
  const n3 = R.snapshots;
  await sleep(2500);
  check(L('...streams snapshots (≥ 20 in 2.5 s)'), R.snapshots - n3 >= 20, `${R.snapshots - n3}`);
  check(L('...and drives'), R.moved() > 1, `${R.moved().toFixed(1)} in`);
  const capRun = (await perf(s)).capRooms;
  R.close();
  let capAfter = capRun;
  for (let i = 0; i < 30; i++) {
    capAfter = (await perf(s)).capRooms;
    if (capAfter === capRun - 1) break;
    await sleep(100);
  }
  check(L('a solo record run is reaped on a clean close'), capAfter === capRun - 1, `${capRun} → ${capAfter}`);

  // ---- imported robots at the real doors (docs/area/netcode.md, IMPORTED ROBOTS) -----------------
  // Read off what the client SENT, so the first two do not depend on `coerceSpec` carrying the field.
  const impP = (name: string, alliance: Alliance) => ({ ...makePlayer(name, alliance, 0), spec: { ...DEFAULT_SPEC, name, imported: IMP } as typeof DEFAULT_SPEC });
  const stdP = (name: string, alliance: Alliance) => makePlayer(name, alliance, 0);
  {
    // these servers run as the alpha deployment does, where the importer ships (`closedGate` is production)
    const caps = (((await (await fetch(`${s.http}/api/presence`)).json()) as { caps?: string[] }).caps ?? []);
    check(L('the alpha server advertises robotImport and importVisuals on /api/presence'), caps.includes(ROBOT_IMPORT_CAP) && caps.includes(IV.IMPORT_VISUALS_CAP), caps.join(','));
    check(L('...and its boot line says the gate is open'), s.log.join('').includes('imports=open'));
  }
  {
    const X = await open();
    X.send({ t: 'join', room: newCode(), config: { kind: 'record', record: 'solo', game: 'decode' }, player: impP('X', 'blue'), caps: CLIENT_CAPS });
    const e = await X.until('error');
    check(L('a record room refuses an imported robot at the door, with the sentence'), e?.message === IMPORT_REFUSED_HERE, e?.message);
    X.close();
    const Q = await open();
    Q.send({ t: 'queue', mode: '1v1', player: impP('Q', 'red'), homeRegion: '', accessMs: 0, caps: CLIENT_CAPS, game: 'decode' });
    const qe = await Q.until('error');
    check(L('the ranked queue refuses an imported robot before any queue attempt exists'), qe?.message === IMPORT_REFUSED_RANKED, qe?.message);
    Q.close();
  }
  {
    // a SANDBOX robot at the same doors, by its own sentences (`src/net/sandbox.ts`)
    const sbxP = (name: string, alliance: Alliance) => ({ ...makePlayer(name, alliance, 0), spec: { ...DEFAULT_SPEC, name, massLb: 9, sandbox: { shot: 'topspin' as const } } });
    const noSbx = CLIENT_CAPS.filter((c) => c !== SANDBOX_CAP);
    for (const record of ['solo', 'duo'] as const) {
      const X = await open();
      X.send({ t: 'join', room: newCode(), config: { kind: 'record', record, game: 'decode' }, player: sbxP('X', 'blue'), caps: CLIENT_CAPS });
      const e = await X.until('error');
      check(L(`a ${record} record room refuses a sandbox robot at the door, with the sentence`), e?.message === SANDBOX_REFUSED_HERE, e?.message);
      X.close();
    }
    for (const mode of ['1v1', '2v2'] as const) {
      const Q = await open();
      Q.send({ t: 'queue', mode, player: sbxP('Q', 'red'), homeRegion: '', accessMs: 0, caps: CLIENT_CAPS, game: 'decode' });
      const qe = await Q.until('error');
      check(L(`the ranked ${mode} queue refuses a sandbox robot before any queue attempt exists`), qe?.message === SANDBOX_REFUSED_RANKED, qe?.message);
      Q.close();
    }
    const room = newCode();
    const P = await open();
    P.send({ t: 'join', room, config: versus, player: sbxP('P', 'red'), caps: CLIENT_CAPS });
    check(L('a custom room seats a sandbox robot'), !!(await P.until('welcome')));
    const seated = await P.until('roster', (m) => m.players.length === 1);
    check(L('...with its settings and its mass on the roster'), seated?.players[0].spec.sandbox?.shot === 'topspin' && seated.players[0].spec.massLb === 9);
    const O = await open();
    O.send({ t: 'join', room, config: versus, player: stdP('O', 'blue'), caps: noSbx });
    const oe = await O.until('error');
    check(L('...and turns away a build that cannot play one, with the sentence'), oe?.message === SANDBOX_ROOM_NEEDS_UPDATE, oe?.message);
    O.close();
    const W = await open();
    W.send({ t: 'spectate', room, caps: noSbx });
    const we = await W.until('error');
    check(L('...and a watcher on one'), we?.message === SANDBOX_ROOM_NEEDS_UPDATE, we?.message);
    W.close();
    P.close();
  }
  {
    // a seat without the cap is in first, and an import is not added beside it. Read off what the
    // newcomer SENT, so it does not depend on `coerceSpec` carrying the field.
    const room2 = newCode();
    const K = await open();
    K.send({ t: 'join', room: room2, config: versus, player: stdP('K', 'red'), caps: [] });
    await K.until('welcome');
    await K.until('roster', (m) => m.players.length === 1);
    const M = await open();
    M.send({ t: 'join', room: room2, config: versus, player: impP('M', 'blue'), caps: CLIENT_CAPS });
    const me = await M.until('error');
    check(L('an imported robot is not added to a room with a seat that lacks the cap'), me?.message === IMPORT_MEMBER_NEEDS_UPDATE, me?.message);
    M.close();
    K.close();
  }
  // the rest read the roster the room holds, which is what `coerceSpec` kept
  {
    const room = newCode();
    const P = await open();
    P.send({ t: 'join', room, config: versus, player: impP('P', 'red'), caps: CLIENT_CAPS });
    check(L('a custom room seats an imported robot (client with the cap)'), !!(await P.until('welcome')));
    await P.until('roster', (m) => m.players.length === 1);
    const O = await open();
    O.send({ t: 'join', room, config: versus, player: stdP('O', 'blue'), caps: [] });
    const oe = await O.until('error');
    check(L('...and turns away a build without the cap, with the sentence, at the door'), oe?.message === IMPORT_ROOM_NEEDS_UPDATE, oe?.message);
    O.close();
    const W = await open();
    W.send({ t: 'spectate', room, caps: [] });
    const we = await W.until('error');
    check(L('...and a watcher without it'), we?.message === IMPORT_ROOM_NEEDS_UPDATE, we?.message);
    W.close();
    const G = await open();
    G.send({ t: 'join', room, config: versus, player: stdP('G', 'blue'), caps: CLIENT_CAPS });
    check(L('...while a build with it is seated'), !!(await G.until('welcome')));
    const H = await open();
    H.send({ t: 'join', room, config: versus, player: impP('H', 'blue'), caps: CLIENT_CAPS });
    const he = await H.until('error');
    check(L('...and a second imported robot with the SAME robot id is turned away at the door (one id per room)'), he?.message === IMPORT_ID_TAKEN, he?.message);
    H.close();
    // A HOSTILE UPDATE COSTS NOTHING (review 2026-10-01): 16 bands of 256 far-off points, 62 KB, cost
    // 70 ms of the room's thread each. Sixty of them, then a rename: the rename must come straight back.
    const far = Array.from({ length: 256 }, () => ({ x: 99, y: 0 }));
    const hostile = { ...DEFAULT_SPEC, imported: { ...IMP, id: 'fedcba9876543210', bands: Array.from({ length: 16 }, () => ({ z0: 0, z1: 5, hull: far })) } };
    const mark = G.log.length;
    const t0 = Date.now();
    for (let i = 0; i < 60; i++) G.send({ t: 'update', patch: { spec: hostile } });
    G.send({ t: 'update', patch: { name: 'Gx' } });
    const renamed = await G.until('roster', (m) => m.players.some((p) => p.name === 'Gx'), 10_000, mark);
    const dt = Date.now() - t0;
    check(L('⚠️ sixty hostile 62 KB updates do not stall the room: a rename right behind them comes back in under 1.5 s (it was over 4 s of one thread)'), !!renamed && dt < 1500, `${dt} ms`);
    P.close();
    G.close();
  }
  {
    // A RETURNING SOCKET'S BUILD IS THE ONE THAT PLAYS (review 2026-10-01): a seat reclaimed by a
    // build without the import cap reads as one from then on, on both server shapes
    const room3 = newCode();
    const K2 = await open();
    K2.send({ t: 'join', room: room3, config: versus, player: stdP('K2', 'red'), caps: CLIENT_CAPS });
    await K2.until('welcome');
    const L2 = await open();
    L2.send({ t: 'join', room: room3, config: versus, player: stdP('L2', 'blue'), caps: CLIENT_CAPS });
    await L2.until('welcome');
    await L2.until('roster', (m) => m.players.length === 2);
    const K3 = await open();
    K3.send({ t: 'rejoin', room: room3, clientId: K2.clientId, caps: ['strategy', 'seat'], seatToken: K2.seatToken });
    const rj = await K3.until('rejoined');
    check(L('a seat reclaimed by a build without the import cap is let back into a room with no import'), rj?.ok === true);
    const mark = L2.log.length;
    L2.send({ t: 'update', patch: { spec: { ...DEFAULT_SPEC, imported: IMP } } });
    const le = await L2.until('error', () => true, 3000, mark);
    check(L('⚠️ ...and the room now knows that build: an imported robot is not added beside it (the seat kept its join’s caps before)'), le?.message === IMPORT_MEMBER_NEEDS_UPDATE, le?.message);
    K3.close();
    K2.close();
    L2.close();
  }
  {
    // THE HOST'S "IMPORTED ROBOTS" SETTING AT THE REAL DOOR (`'imports2'`): a Public room starts at
    // Not allowed, so an imported joiner is refused with the sentence AND the code a client acts on
    const caps = (((await (await fetch(`${s.http}/api/presence`)).json()) as { caps?: string[] }).caps ?? []);
    check(L('/api/presence advertises imports2'), caps.includes(IMPORTS2_CAP), caps.join(','));
    const pubCfg: RoomConfig = { kind: 'versus', game: 'decode', settings: coerceRoomSettings('versus', undefined, { listed: true }) };
    const room4 = newCode();
    const H = await open();
    H.send({ t: 'join', room: room4, config: pubCfg, player: stdP('H', 'red'), caps: CLIENT_CAPS });
    const roster = await H.until('roster');
    check(L("a room created Public reads 'Not allowed' on its roster"), roster?.settings?.importedRobots === 'off', JSON.stringify(roster?.settings));
    const J = await open();
    J.send({ t: 'join', room: room4, config: pubCfg, player: impP('J', 'blue'), caps: CLIENT_CAPS });
    const je = await J.until('error');
    check(L('⚠️ ...an imported joiner is refused at the door with the host-off sentence and code imports_off'), je?.message === IMPORT_HOST_OFF && je.code === IMPORT_HOST_OFF_CODE, JSON.stringify(je));
    J.close();
    H.send({ t: 'roomSettings', patch: { importedRobots: 'on' } });
    await H.until('roster', (m) => m.settings?.importedRobots === undefined, 5000, H.log.length);
    const J2 = await open();
    J2.send({ t: 'join', room: room4, config: pubCfg, player: impP('J2', 'blue'), caps: CLIENT_CAPS });
    check(L('...and seated once the host allows them'), !!(await J2.until('welcome')));
    const mark = H.log.length;
    H.send({ t: 'roomSettings', patch: { importedRobots: 'off' } });
    const he = await H.until('error', () => true, 3000, mark);
    check(L("...while it holds one, the host's Not allowed is refused with the sentence"), he?.message === IMPORT_OFF_REFUSED, he?.message);
    J2.close();
    H.close();
  }

  await visuals(s);
}

/**
 * THE VISUALS RELAY AT THE REAL DOOR (docs/area/netcode.md, VISUALS RELAY), on both server shapes:
 * an owner uploads a picture and a mesh as paced frames over a real WebSocket, a seat and a watcher
 * ask, and what they receive is byte-identical — through `ws`, the 64 KiB frame cap, the uncompressed
 * `visualChunk` write, and (on two workers) the batch boundary. A client without the capability is
 * sent nothing, and a record room refuses.
 */
async function visuals(s: Server): Promise<void> {
  const L = (name: string): string => `B[${s.label}]: ${name}`;
  const versus: RoomConfig = { kind: 'versus', game: 'decode' };
  const impP = (name: string, alliance: Alliance) => ({ ...makePlayer(name, alliance, 0), spec: { ...DEFAULT_SPEC, name, imported: IMP } as typeof DEFAULT_SPEC });
  const png = pngBytes(128, 128, { noise: true, seed: 8 }); // 3 chunks
  const mesh = glbBytes({ tris: 29_000 }); // ~1 MiB, 43 chunks: the largest asset the relay takes
  const noVisuals = CLIENT_CAPS.filter((c) => c !== IV.IMPORT_VISUALS_CAP);
  const room = newCode();
  const O = await new Sock(s.url).open();
  O.send({ t: 'join', room, config: versus, player: impP('O', 'red'), caps: CLIENT_CAPS });
  await O.until('welcome');
  const V = await new Sock(s.url).open();
  V.send({ t: 'join', room, config: versus, player: makePlayer('V', 'blue', 0), caps: CLIENT_CAPS });
  await V.until('welcome');
  const X = await new Sock(s.url).open();
  X.send({ t: 'join', room, config: versus, player: makePlayer('X', 'blue', 1), caps: noVisuals });
  await X.until('welcome');
  const put = async (sock: Sock, kind: IV.VisualKind, bytes: Uint8Array): Promise<void> => {
    for (let seq = 0; seq < IV.visualFrames(bytes.length); seq++) {
      const sp = IV.visualSpan(bytes.length, seq);
      sock.send({ t: 'visualPut', kind, id: IMP.id, total: bytes.length, seq, data: IV.bytesToBase64(bytes, sp.start, sp.end) });
      await sleep(IV.VISUAL_UPLOAD_GAP_MS / 3); // the real client paces at the gap; a third of it keeps this fast and far under 240/s
    }
  };
  const got = (sock: Sock, kind: IV.VisualKind): Uint8Array => {
    const cs = sock.log.filter((m) => m.t === 'visualChunk' && m.kind === kind) as Extract<ServerMsg, { t: 'visualChunk' }>[];
    const out = new Uint8Array(cs[0]?.total ?? 0);
    for (const c of cs) out.set(IV.base64ToBytes(c.data) ?? new Uint8Array(0), IV.visualSpan(c.total, c.seq).start);
    return out;
  };
  const eq = (a: Uint8Array, b: Uint8Array): boolean => a.length === b.length && a.length > 0 && a.every((x, i) => x === b[i]);
  const ownerId = O.clientId;

  await put(O, 'top', png);
  const rdy = await V.until('visualReady', (m) => m.kind === 'top');
  check(L('an upload over a real socket is announced to the other seat'), rdy?.owner === ownerId && rdy.id === IMP.id && rdy.bytes === png.length, JSON.stringify(rdy));
  check(L('...and to the owner'), !!(await O.until('visualReady', (m) => m.kind === 'top')));
  await sleep(150);
  check(L('⚠️ a build without the capability is sent nothing at all'), !X.log.some((m) => m.t.startsWith('visual')));
  V.send({ t: 'visualGet', owner: ownerId, id: IMP.id, kind: 'top' });
  await V.until('visualChunk', (m) => m.seq === 2);
  check(L('a request is answered with the picture, byte for byte'), eq(got(V, 'top'), png));
  X.send({ t: 'visualGet', owner: ownerId, id: IMP.id, kind: 'top' });
  await sleep(200);
  check(L('...and a request from the build without the capability is ignored, unanswered'), !X.log.some((m) => m.t.startsWith('visual')));

  await put(O, 'mesh', mesh);
  check(L('a 1 MiB mesh (43 frames) is accepted'), !!(await V.until('visualReady', (m) => m.kind === 'mesh', 8000)));
  const S = await new Sock(s.url).open();
  S.send({ t: 'spectate', room, caps: CLIENT_CAPS });
  await S.until('welcome');
  check(L('a watcher who arrives later is told what is ready'), !!(await S.until('visualReady', (m) => m.kind === 'mesh')) && !!(await S.until('visualReady', (m) => m.kind === 'top')));
  S.send({ t: 'visualGet', owner: ownerId, id: IMP.id, kind: 'mesh' });
  V.send({ t: 'visualGet', owner: ownerId, id: IMP.id, kind: 'mesh' });
  await S.until('visualChunk', (m) => m.kind === 'mesh' && m.seq === 42, 15_000);
  await V.until('visualChunk', (m) => m.kind === 'mesh' && m.seq === 42, 15_000);
  check(L('⚠️ two viewers stream the full 1 MiB mesh at once, each byte for byte (a watcher, and a seat)'), eq(got(S, 'mesh'), mesh) && eq(got(V, 'mesh'), mesh));
  check(L('...in order, with no chunk repeated'), (V.log.filter((m) => m.t === 'visualChunk' && m.kind === 'mesh') as Extract<ServerMsg, { t: 'visualChunk' }>[]).every((m, i) => m.seq === i));

  // a bad upload is refused at the door
  const mark = O.log.length;
  O.send({ t: 'visualPut', kind: 'top', id: IMP.id, total: 12, seq: 0, data: IV.bytesToBase64(new Uint8Array(12).fill(7)) });
  const refusal = await O.until('visualRefused', () => true, 3000, mark);
  check(L('bytes that are not a picture are refused with the format reason'), refusal?.op === 'put' && refusal.reason === 'format');

  // the owner leaves: what it held is gone
  O.close();
  await V.until('roster', (m) => m.players.length === 2, 5000, V.log.length);
  const m2 = V.log.length;
  V.send({ t: 'visualGet', owner: ownerId, id: IMP.id, kind: 'top' });
  const none = await V.until('visualRefused', () => true, 3000, m2);
  check(L('once the owner has left, a request for its picture is refused (none): the viewer keeps the outline'), none?.reason === 'none', JSON.stringify(none));

  // a record room refuses an upload outright
  const R = await new Sock(s.url).open();
  R.join(newCode(), { kind: 'record', record: 'solo', game: 'decode' }, 'R', 'blue');
  await R.until('welcome');
  const m3 = R.log.length;
  R.send({ t: 'visualPut', kind: 'top', id: IMP.id, total: 12, seq: 0, data: IV.bytesToBase64(new Uint8Array(12).fill(7)) });
  const rr = await R.until('visualRefused', () => true, 3000, m3);
  check(L('a record room refuses an upload, with the room reason'), rr?.reason === 'room', JSON.stringify(rr));

  // THE MACHINE-WIDE GET GATE (`'imports2'`): every socket here is one address, so past
  // `VISUAL_GETS_PER_SOURCE_MIN` a minute the socket thread answers `busy` and the room never sees
  // the request (it would answer `none`: the owner is gone). Last in this server's run, because the
  // gate is the process's and outlives the room.
  const m4 = V.log.length;
  const N = IV.VISUAL_GETS_PER_SOURCE_MIN + 6;
  for (let i = 0; i < N; i++) V.send({ t: 'visualGet', owner: ownerId, id: IMP.id, kind: 'top' });
  await until(() => V.log.slice(m4).filter((m) => m.t === 'visualRefused').length >= N, 5000);
  // (on a worker the forwarded ones answer later than the gate's, so the count is checked, not the order)
  const answers = (V.log.slice(m4).filter((m) => m.t === 'visualRefused') as Extract<ServerMsg, { t: 'visualRefused' }>[]).map((m) => m.reason);
  const nones = answers.filter((r) => r === 'none').length;
  const busys = answers.filter((r) => r === 'busy').length;
  check(L('⚠️ past 24 visualGets a minute from one address, the socket thread answers busy and does not forward'),
    answers.length === N && nones + busys === N && nones <= IV.VISUAL_GETS_PER_SOURCE_MIN && busys >= N - IV.VISUAL_GETS_PER_SOURCE_MIN,
    answers.join(','));
  for (const k of [V, X, S, R]) k.close();
}

/**
 * PRODUCTION'S IMPORT GATE, AT THE REAL DOORS: a server with no `SERVER_CHANNEL` (fly.toml sets
 * none) on two workers. The importer ships to alpha only (owner, 2026-10-10), so this server says
 * nothing about imports on `/api/presence` and every custom room it builds refuses them; the same
 * steps on the alpha servers above are the paired acceptances.
 */
async function closedGate(s: Server): Promise<void> {
  const L = (name: string): string => `B[${s.label}]: ${name}`;
  const versus: RoomConfig = { kind: 'versus', game: 'decode' };
  const impP = (name: string, alliance: Alliance) => ({ ...makePlayer(name, alliance, 0), spec: { ...DEFAULT_SPEC, name, imported: IMP } as typeof DEFAULT_SPEC });
  const caps = (((await (await fetch(`${s.http}/api/presence`)).json()) as { caps?: string[] }).caps ?? []);
  check(L('⚠️ /api/presence advertises neither robotImport nor importVisuals'), !caps.includes(ROBOT_IMPORT_CAP) && !caps.includes(IV.IMPORT_VISUALS_CAP) && caps.includes('rooms2'), caps.join(','));
  check(L('the boot line says the gate is closed'), s.log.join('').includes('imports=closed'));
  check(L("...and it still advertises imports2 (the flip checks every region runs this code, closed)"), caps.includes(IMPORTS2_CAP), caps.join(','));
  const open = (): Promise<Sock> => new Sock(s.url).open();
  const room = newCode();
  const P = await open();
  P.send({ t: 'join', room, config: { ...versus, imports: true } as RoomConfig, player: impP('P', 'red'), caps: CLIENT_CAPS });
  const pe = await P.until('error');
  check(L('⚠️ a custom room refuses an imported robot at the door, with the sentence (a client cannot open it with `imports`)'), pe?.message === IMPORT_REFUSED_HERE, pe?.message);
  P.close();
  const G = await open();
  G.send({ t: 'join', room, config: versus, player: makePlayer('G', 'red', 0), caps: CLIENT_CAPS });
  check(L('...and seats a standard robot'), !!(await G.until('welcome')));
  const mark = G.log.length;
  G.send({ t: 'update', patch: { spec: { ...DEFAULT_SPEC, imported: IMP } as typeof DEFAULT_SPEC } });
  const ge = await G.until('error', () => true, 3000, mark);
  check(L('...refuses an update that brings an import'), ge?.message === IMPORT_REFUSED_HERE, ge?.message);
  const m2 = G.log.length;
  G.send({ t: 'visualPut', kind: 'top', id: IMP.id, total: 12, seq: 0, data: IV.bytesToBase64(new Uint8Array(12).fill(7)) });
  const vr = await G.until('visualRefused', () => true, 3000, m2);
  check(L('...and its look relay refuses an upload with the room reason'), vr?.reason === 'room', JSON.stringify(vr));
  G.close();
}

/**
 * THE WORKERS ARE THERE. With every worker dead the server keeps serving in-process (`WorkerPool.create`),
 * so nearly every check below passes with no worker at all: tsx 4.23.0 on Node 22 did exactly that.
 */
async function workersAlive(s: Server): Promise<void> {
  const ws = (await perf(s)).workers ?? [];
  check(`B[${s.label}]: ⚠️ both workers are alive`, ws.length === 2 && ws.every((w) => w.alive && w.ready), JSON.stringify(ws.map((w) => ({ alive: w.alive, ready: w.ready }))));
}

async function spread(s: Server): Promise<void> {
  // rooms the blocks above left behind close when their grace ends, and one closing in the middle of the
  // count would look like a new room gone missing: wait until they have
  const total = (ws: { rooms: number }[]): number => ws.reduce((n, w) => n + w.rooms, 0);
  for (let i = 0; i < 45 && total((await perf(s)).workers ?? []) > 0; i++) await sleep(2000);
  const before = (await perf(s)).workers ?? [];
  const socks: Sock[] = [];
  for (let i = 0; i < 4; i++) {
    const x = await new Sock(s.url).open();
    x.join(newCode(), { kind: 'versus', game: 'decode' }, `P${i}`, 'red');
    await x.until('welcome');
    socks.push(x);
  }
  await sleep(300);
  const after = (await perf(s)).workers ?? [];
  // a new room goes to the worker holding the FEWEST, so four new rooms even out whatever was
  // already there (a match still inside its reconnect grace, say) rather than adding two each
  const counts = after.map((w) => w.rooms);
  check(
    `B[${s.label}]: ⚠️ the new rooms are on the workers`,
    total(after) === total(before) + 4 && counts.every((n) => n > 0),
    `${JSON.stringify(before.map((w) => w.rooms))} → ${JSON.stringify(counts)}`,
  );
  check(
    `B[${s.label}]: new rooms go to the least-loaded worker`,
    counts.length === 2 && Math.abs(counts[0] - counts[1]) <= 1,
    `${JSON.stringify(before.map((w) => w.rooms))} → ${JSON.stringify(counts)}`,
  );
  for (const x of socks) x.close();
}

/**
 * THE ONE-SCREEN ROOM'S SOCKET HALF (`'rooms3'`, docs/rooms-redesign.md), at the real doors and on
 * both server shapes: a join refused by a full room watches on the SAME socket, `seat` moves a
 * socket between a seat and the watchers without a reconnect (and keeps its client id), a refused
 * `seat` leaves the socket where it was, a custom room carries eight watchers, and a reaction
 * reaches the room. On a worker room every step is posted ops and the `RoomFacts` mirror.
 */
async function seats(s: Server): Promise<void> {
  const L = (name: string): string => `B[${s.label}]: rooms3 ${name}`;
  const open = (): Promise<Sock> => new Sock(s.url).open();
  // a code the player was given (`mustExist`) opens no empty room; the same code can then be made
  const given = newCode();
  const F = await open();
  F.send({ t: 'join', room: given, config: { kind: 'versus', game: 'decode' }, player: makePlayer('F', 'red', 0), caps: CLIENT_CAPS, mustExist: true });
  const gone = await F.until('error');
  check(L('⚠️ mustExist: a code nobody has open is refused as no_room'), gone?.code === 'no_room' && F.clientId === '', gone?.message);
  const M = await open();
  M.join(given, { kind: 'versus', game: 'decode' }, 'M', 'red');
  check(L('...no room was left under it: an ordinary join makes it, as host'), !!(await M.until('roster', (m) => m.players.length === 1 && m.hostId === M.clientId)));
  F.send({ t: 'join', room: given, config: { kind: 'versus', game: 'decode' }, player: makePlayer('F', 'blue', 0), caps: CLIENT_CAPS, mustExist: true });
  check(L('...and mustExist joins a room that is there'), !!(await M.until('roster', (m) => m.players.length === 2)));
  F.close();
  M.close();
  const code = newCode();
  const cfg: RoomConfig = { kind: 'versus', game: 'decode', settings: { preset: 'casual-1v1', perAlliance: { red: 1, blue: 1 }, teamSwitch: true, listed: false } };
  const H = await open();
  H.join(code, cfg, 'H', 'red');
  await H.until('welcome');
  const G = await open();
  G.join(code, cfg, 'G', 'blue');
  await G.until('welcome');
  const gId = G.clientId;
  check(L('the host sees a 1v1 with both seats taken'), !!(await H.until('roster', (m) => m.players.length === 2)));

  const W = await open();
  W.join(code, cfg, 'W', 'blue');
  const full = await W.until('error');
  check(L('a third driver is refused as room_full'), full?.code === 'room_full', full?.message);
  W.send({ t: 'spectate', room: code, caps: CLIENT_CAPS, name: 'Watcher' });
  const wWelcome = await W.until('welcome');
  check(L('...and watches on the same socket, named on the host’s roster'),
    !!wWelcome && !!(await H.until('roster', (m) => !!m.watchers?.some((w) => w.name === 'Watcher'), 5000)));
  const wId = W.clientId;

  let mark = H.log.length;
  G.send({ t: 'seat', to: 'watch', name: 'G', caps: CLIENT_CAPS });
  check(L('⚠️ a driver who picks Watch leaves the seat and joins the watchers, with no reconnect'),
    !!(await H.until('roster', (m) => m.players.length === 1 && !!m.watchers?.some((w) => w.id === gId), 5000, mark)));
  check(L('...and keeps its client id'), (await G.until('welcome', () => true, 5000, 0)) !== null && G.clientId === gId);

  mark = H.log.length;
  W.send({ t: 'seat', to: 'blue', player: makePlayer('W', 'blue', 0), config: cfg, caps: CLIENT_CAPS });
  const seated = await H.until('roster', (m) => m.players.some((p) => p.clientId === wId && p.alliance === 'blue'), 5000, mark);
  check(L('⚠️ a watcher who takes an open seat is seated on that side, same socket, same id'), !!seated && !seated.watchers?.some((w) => w.id === wId));

  mark = G.log.length;
  G.send({ t: 'seat', to: 'red', player: makePlayer('G', 'red', 0), config: cfg, caps: CLIENT_CAPS });
  const refused = await G.until('error', () => true, 5000, mark);
  const hMark = H.log.length;
  await sleep(300);
  const stillWatching = [...H.log.slice(0, hMark)].reverse().find((m) => m.t === 'roster') as Extract<ServerMsg, { t: 'roster' }> | undefined;
  check(L('⚠️ a seat in a full room is refused BEFORE the watcher’s place is given up'),
    refused?.code === 'room_full' && !!stillWatching?.watchers?.some((w) => w.id === gId) && H.log.slice(hMark).every((m) => m.t !== 'roster'), refused?.message);

  mark = W.log.length;
  H.send({ t: 'react', k: 0 });
  check(L('a reaction reaches the room'), !!(await W.until('react', (m) => m.from === H.clientId && m.k === 0, 5000, mark)));

  const crowd: Sock[] = [];
  for (let i = 0; i < 7; i++) {
    const c = await open();
    c.send({ t: 'spectate', room: code, caps: CLIENT_CAPS, name: `C${i}` });
    await c.until('welcome');
    crowd.push(c);
  }
  const ninth = await open();
  ninth.send({ t: 'spectate', room: code, caps: CLIENT_CAPS, name: 'Ninth' });
  const capErr = await ninth.until('error');
  check(L('⚠️ a custom room carries eight watchers; the ninth is told so, with a code'), capErr?.code === 'spectators_full', capErr?.message);
  for (const c of [...crowd, ninth, H, G, W]) c.close();
}

/** accounts for this run only: a key made here, its public half served to the server under test */
async function localAccounts(): Promise<{ url: string; token: (id: string) => Promise<string>; close: () => void }> {
  const { publicKey, privateKey } = await generateKeyPair('EdDSA');
  const jwk = { ...(await exportJWK(publicKey)), kid: 'k', alg: 'EdDSA' };
  const srv = createServer((_q, r) => r.setHeader('content-type', 'application/json').end(JSON.stringify({ keys: [jwk] })));
  await new Promise<void>((done) => srv.listen(0, '127.0.0.1', done));
  return {
    url: `http://127.0.0.1:${(srv.address() as { port: number }).port}/jwks`,
    token: (id) => new SignJWT({ name: id }).setProtectedHeader({ alg: 'EdDSA', kid: 'k' }).setSubject(id).setIssuedAt().setExpirationTime('1h').sign(privateKey),
    close: () => srv.close(),
  };
}

/**
 * KICK AND BAN, AND THE LOBBY SEAT A LOST CONNECTION KEEPS (docs/area/netcode.md), over real sockets.
 */
async function kicks(s: Server, token: (id: string) => Promise<string>): Promise<void> {
  const L = (name: string): string => `B[${s.label}]: kick: ${name}`;
  const open = (from: string): Promise<Sock> => new Sock(s.url, false, from).open();
  const cfg: RoomConfig = { kind: 'versus', game: 'decode', settings: { preset: 'casual-2v2', perAlliance: { red: 2, blue: 2 }, teamSwitch: true, listed: false } };
  const enter = async (code: string, name: string, from: string, account?: string, config = cfg): Promise<Sock> => {
    const k = await open(from);
    k.send({ t: 'join', room: code, config, player: makePlayer(name, 'red', 0), caps: CLIENT_CAPS, anySide: true, ...(account ? { authToken: await token(account) } : {}) });
    return k;
  };
  /** joined, or the code it was refused with */
  const outcome = async (k: Sock): Promise<string> => {
    await k.until('welcome', () => true, 100);
    await until(() => k.log.some((m) => m.t === 'welcome' || m.t === 'error'), 5000);
    const e = k.log.find((m) => m.t === 'error');
    return e && e.t === 'error' ? (e.code ?? e.message) : k.log.some((m) => m.t === 'welcome') ? 'in' : 'silence';
  };
  const code = newCode();
  const H = await enter(code, 'Host', '10.0.0.1');
  await H.until('welcome');
  const A = await enter(code, 'Alice', '10.0.0.2');
  await A.until('welcome');
  const B = await enter(code, 'Bob', '10.0.0.3', 'acct-bob');
  await B.until('welcome');
  const r0 = await H.until('roster', (m) => m.players.length === 3);
  check(L('the roster offers it, and says who is signed in'), r0?.kick === true && r0.players.map((p) => !!p.account).join() === 'false,false,true', JSON.stringify(r0?.players.map((p) => p.account)));

  // ---- who may ----
  let mark = H.log.length;
  A.send({ t: 'removeMember', id: B.clientId });
  A.send({ t: 'removeMember', id: H.clientId, ban: true });
  H.send({ t: 'removeMember', id: H.clientId });
  await sleep(300);
  A.send({ t: 'update', patch: { ready: true } });
  const r1 = await H.until('roster', (m) => m.players.some((p) => p.name === 'Alice' && p.ready), 5000, mark);
  check(L('⚠️ a player who is not the host removes nobody, and the host cannot be removed'), r1?.players.length === 3, String(r1?.players.length));

  // ---- kick ----
  mark = H.log.length;
  H.send({ t: 'removeMember', id: A.clientId });
  const ek = await A.until('error');
  check(L('⚠️ a kick puts the player out and tells them which it was'), ek?.code === 'kicked' && /removed you/.test(ek.message) && !!(await H.until('roster', (m) => m.players.length === 2, 5000, mark)), ek?.message);
  const A2 = await enter(code, 'Alice', '10.0.0.2');
  check(L('...and they may join again with the code'), (await outcome(A2)) === 'in');

  // ---- the held seat ----
  A2.send({ t: 'update', patch: { alliance: 'blue', startIndex: 1 } });
  await H.until('roster', (m) => m.players.some((p) => p.name === 'Alice' && p.alliance === 'blue' && p.startIndex === 1), 5000, mark);
  mark = H.log.length;
  A2.drop();
  const away = await H.until('roster', (m) => m.players.some((p) => p.name === 'Alice' && p.away), 5000, mark);
  check(L('⚠️ a lost connection keeps the seat, and everybody else sees that player as away'), !!away && !away.players.find((p) => p.name === 'Bob')?.away);
  const back = await open('10.0.0.99'); // another network: the seat is the token's
  mark = H.log.length;
  back.send({ t: 'rejoin', room: code, clientId: A2.clientId, seatToken: A2.seatToken, caps: CLIENT_CAPS, lobby: true });
  const mine = await H.until('roster', (m) => m.players.some((p) => p.name === 'Alice' && !p.away), 5000, mark);
  const row = mine?.players.find((p) => p.name === 'Alice');
  check(L('⚠️ ...and coming back takes it as it was: same id, side and start'), row?.clientId === A2.clientId && row.alliance === 'blue' && row.startIndex === 1, JSON.stringify([row?.alliance, row?.startIndex]));
  mark = H.log.length;
  back.drop();
  await H.until('roster', (m) => m.players.some((p) => p.name === 'Alice' && p.away), 5000, mark);
  mark = H.log.length;
  H.send({ t: 'removeMember', id: A2.clientId });
  check(L('⚠️ a player who is reconnecting can be kicked'), !!(await H.until('roster', (m) => m.players.length === 2, 5000, mark)));
  const late = await open('10.0.0.2');
  late.send({ t: 'rejoin', room: code, clientId: A2.clientId, seatToken: A2.seatToken, caps: CLIENT_CAPS, lobby: true });
  check(L('...and their reconnect is told so instead of walking back in'), (await late.until('error'))?.code === 'kicked');

  // ---- ban, by account ----
  H.send({ t: 'removeMember', id: B.clientId, ban: true });
  const eb = await B.until('error');
  check(L('⚠️ a ban puts the player out and says it lasts until the room closes'), eb?.code === 'banned' && /until the room closes/.test(eb.message), eb?.message);
  check(L('⚠️ a banned account is refused, from any network'), (await outcome(await enter(code, 'Bob', '10.7.7.7', 'acct-bob'))) === 'banned');
  const bw = await open('10.7.7.7');
  bw.send({ t: 'spectate', room: code, caps: CLIENT_CAPS, authToken: await token('acct-bob'), name: 'Bob' });
  check(L('⚠️ ...may not watch either'), (await bw.until('error'))?.code === 'banned');
  const bg = await enter(code, 'Bob2', '10.0.0.3');
  check(L('...but an account ban is not a ban on the network it came from'), (await outcome(bg)) === 'in');

  // ---- ban, by network, for a guest ----
  const gw = await open('10.0.0.3');
  gw.send({ t: 'spectate', room: code, caps: CLIENT_CAPS, name: 'Tab' });
  await gw.until('welcome');
  const side = await enter(code, 'Seated', '10.0.0.3');
  check(L('(another guest on that network has a seat)'), (await outcome(side)) === 'in');
  mark = H.log.length;
  H.send({ t: 'removeMember', id: bg.clientId, ban: true });
  check(L('a guest is banned'), (await bg.until('error'))?.code === 'banned');
  const after = await H.until('roster', (m) => !m.players.some((p) => p.name === 'Bob2'), 5000, mark);
  check(L('⚠️ ...and a guest from the same network is refused, in a new tab or watching'),
    (await outcome(await enter(code, 'New', '10.0.0.3'))) === 'banned' && (await gw.until('error'))?.code === 'banned');
  const w2 = await open('10.0.0.3');
  w2.send({ t: 'spectate', room: code, caps: CLIENT_CAPS, name: 'Tab2', authToken: 'not-a-token' });
  check(L('⚠️ ...a token that proves nothing does not get one in to watch'), (await w2.until('error'))?.code === 'banned');
  const w3 = await open('10.0.0.3');
  w3.send({ t: 'spectate', room: code, caps: CLIENT_CAPS, name: 'Tab3' });
  check(L('⚠️ ...nor does watching signed out'), (await w3.until('error'))?.code === 'banned' && !w3.log.some((m) => m.t === 'welcome'));
  check(L('...somebody already in a seat stays'), !!after?.players.some((p) => p.name === 'Seated'));
  const signed = await enter(code, 'Cara', '10.0.0.3', 'acct-cara');
  check(L('...and somebody signed in on that network is let in'), (await outcome(signed)) === 'in');

  // ---- the host's own network ----
  const twin = await enter(code, 'Twin', '10.0.0.1');
  if ((await outcome(twin)) === 'in') {
    mark = H.log.length;
    H.send({ t: 'removeMember', id: twin.clientId, ban: true });
    const no = await H.until('error', () => true, 5000, mark);
    check(L('⚠️ a signed-out host cannot ban their own network'), /cover you too/.test(no?.message ?? ''), no?.message);
  } else check(L('the twin joined'), false);

  // ---- a new host ----
  mark = side.log.length;
  H.close();
  const crowned = await side.until('roster', (m) => m.hostId !== H.clientId, 5000, mark);
  check(L('⚠️ the crown passes, and the ban stays with the room'), crowned?.hostId === side.clientId && (await outcome(await enter(code, 'Bob', '10.7.7.7', 'acct-bob'))) === 'banned');
  side.send({ t: 'removeMember', id: signed.clientId });
  check(L('...and the new host has the power'), (await signed.until('error'))?.code === 'kicked');

  // ---- where it is refused ----
  const duoCode = newCode();
  const duo: RoomConfig = { kind: 'record', record: 'duo', game: 'decode', settings: { preset: 'record-duo', perAlliance: { red: 0, blue: 2 }, teamSwitch: false, listed: false } };
  const dh = await enter(duoCode, 'D1', '10.1.0.1', undefined, duo);
  await dh.until('welcome');
  const dg = await enter(duoCode, 'D2', '10.1.0.2', undefined, duo);
  await dg.until('welcome');
  dh.send({ t: 'removeMember', id: dg.clientId, ban: true });
  const de = await dh.until('error');
  check(L('⚠️ a record room refuses both, and never offers them'), /cannot be changed/.test(de?.message ?? '') && !dg.log.some((m) => m.t === 'error' || (m.t === 'roster' && m.kick)), de?.message);
  const mCode = newCode();
  const mh = await enter(mCode, 'M1', '10.2.0.1');
  await mh.until('welcome');
  const mg = await enter(mCode, 'M2', '10.2.0.2');
  await mg.until('welcome');
  mg.send({ t: 'update', patch: { ready: true } });
  mh.send({ t: 'update', patch: { ready: true } });
  await mh.until('roster', (m) => m.players.length === 2 && m.players.every((p) => p.ready));
  mh.send({ t: 'start' });
  await mg.until('matchStart');
  mark = mh.log.length;
  mh.send({ t: 'removeMember', id: mg.clientId, ban: true });
  check(L('⚠️ a running match refuses both'), /already started/.test((await mh.until('error', () => true, 5000, mark))?.message ?? ''));
  mark = mh.log.length;
  mg.drop();
  check(L('⚠️ a driver who drops from a match is named as away to the others'), !!(await mh.until('roster', (m) => m.away?.length === 1 && m.away[0] === mg.robotId, 5000, mark)));

  const wire = JSON.stringify([H, A, B, side, signed, twin, mh].map((k) => k.log));
  check(L('⚠️ no client is ever sent an address, and none is logged'), !/10\.\d+\.\d+\.\d+/.test(wire) && !/budgetKey/.test(wire) && !/10\.0\.0\.\d/.test(s.log.join('')));
  for (const k of [A, A2, B, bw, bg, gw, side, w2, w3, signed, twin, late, dh, dg, mh]) k.close();
}

/** the browser's own lobby client, which reads `import.meta.env`, so a bundler has to build it */
async function realLobbyClient(): Promise<typeof import('../src/net/lobbyClient').LobbyClient> {
  const { build } = await import('esbuild');
  const { mkdtempSync, rmSync } = await import('node:fs');
  const dir = mkdtempSync(`${(await import('node:os')).tmpdir()}/dsim-lobby-`);
  // the sign-in is the one thing stood in for: a check sets `globalThis.__token` to what the tab holds
  const auth = { name: 'auth', setup: (b: import('esbuild').PluginBuild) => {
    b.onResolve({ filter: /\/authClient$/ }, (a) => (a.namespace === 'auth' ? undefined : { path: 'auth', namespace: 'auth' }));
    b.onLoad({ filter: /./, namespace: 'auth' }, () => ({ contents: "export * from './src/lib/authClient'; export const getAuthToken = async () => globalThis.__token ?? null;", resolveDir: '.' }));
  } };
  await build({ plugins: [auth], entryPoints: ['src/net/lobbyClient.ts'], bundle: true, platform: 'node', format: 'esm', outfile: `${dir}/c.mjs`, define: { 'import.meta.env': '{}' }, loader: { '.wasm': 'binary' }, logLevel: 'silent' });
  const { LobbyClient } = (await import(`file://${dir}/c.mjs`)) as typeof import('../src/net/lobbyClient');
  rmSync(dir, { recursive: true, force: true });
  return LobbyClient;
}

/** a browser tab: a `Transport` over a real socket, whose connection can be lost and dialled again */
class Tab {
  private ws!: WebSocket;
  private msg: (d: string) => void = () => {};
  private reopen: () => void = () => {};
  readonly log: ServerMsg[] = [];
  constructor(private readonly s: Server, private readonly from: string) {}
  dial(): Promise<void> {
    this.ws = new WebSocket(this.s.url, { headers: { 'x-forwarded-for': this.from } });
    this.ws.on('message', (d) => { this.log.push(JSON.parse(String(d)) as ServerMsg); this.msg(String(d)); });
    return new Promise((r, no) => { this.ws.on('open', () => r()); this.ws.on('error', no); });
  }
  get isOpen(): boolean { return this.ws.readyState === WebSocket.OPEN; }
  send(d: string): void { if (this.isOpen) this.ws.send(d); }
  onMessage(cb: (d: string) => void): void { this.msg = cb; }
  onOpen(cb: () => void): void { cb(); }
  onReopen(cb: () => void): void { this.reopen = cb; }
  onDown(): void {}
  onFail(): void {}
  close(): void { this.ws.close(1000); }
  drop(): void { this.ws.terminate(); }
  async redial(): Promise<void> { await this.dial(); this.reopen(); }
  names(): string { const r = this.log.filter((m) => m.t === 'roster').at(-1); return r?.t === 'roster' ? r.players.map((p) => p.name + (p.away ? '?' : '')).join() : ''; }
  host(): string { const r = this.log.filter((m) => m.t === 'roster').at(-1); return r?.t === 'roster' ? r.hostId : ''; }
  code(): string { const e = this.log.filter((m) => m.t === 'error').at(-1); return e?.t === 'error' ? (e.code ?? e.message) : ''; }
}

/**
 * COMING BACK TO A LOBBY SEAT, AND WHO A BAN REACHES WHEN NETWORKS CHANGE (docs/area/netcode.md), with the
 * browser's lobby client on real sockets.
 */
async function comebacks(s: Server, LobbyClient: Awaited<ReturnType<typeof realLobbyClient>>): Promise<void> {
  const L = (name: string): string => `B[${s.label}]: comeback: ${name}`;
  const cfg = (n: number): RoomConfig => ({ kind: 'versus', game: 'decode', settings: { preset: n === 1 ? 'casual-1v1' : 'casual-2v2', perAlliance: { red: n, blue: n }, teamSwitch: true, listed: false } });
  type Client = InstanceType<typeof LobbyClient>;
  const all: Tab[] = [];
  /** open a tab from `from` and go into `room`, asking for `seat` first when it has one */
  const enter = async (room: string, name: string, from: string, n = 2, seat?: Client['heldSeat']): Promise<{ tab: Tab; lob: Client }> => {
    const tab = new Tab(s, from);
    all.push(tab);
    await tab.dial();
    const lob = new LobbyClient(tab as never);
    lob.join(room, makePlayer(name, 'red', 0), cfg(n), undefined, true, false, seat);
    await until(() => tab.names() !== '' || tab.code() !== '', 5000);
    return { tab, lob };
  };

  // ---- a reload after a lost connection ----
  for (const n of [1, 2]) {
    const room = newCode();
    const H = await enter(room, 'Host', '10.5.0.1', n);
    const G = await enter(room, 'Gina', '10.5.0.2', n);
    const id = H.lob.clientId;
    const seat = H.lob.heldSeat;
    H.tab.drop();
    await until(() => G.tab.names() === 'Host?,Gina', 5000);
    const again = await enter(room, 'Host', '10.5.0.1', n, seat);
    await until(() => G.tab.names() === 'Host,Gina', 3000);
    check(L(`⚠️ ${n}v${n}: a reload after a lost connection is back in its own seat, crown included`),
      again.tab.code() === '' && again.lob.clientId === id && G.tab.names() === 'Host,Gina' && G.tab.host() === id, `${again.tab.code()} ${G.tab.names()}`);

    // ---- a duplicated tab ----
    const twin = await enter(room, 'Host', '10.5.0.1', n, again.lob.heldSeat);
    await until(() => again.tab.code() !== '', 3000);
    check(L(`⚠️ ${n}v${n}: a duplicated tab takes no second seat, and the first tab is told`),
      twin.lob.clientId === id && G.tab.names() === 'Host,Gina' && again.tab.code() === 'other_tab', `${G.tab.names()} ${again.tab.code()}`);
    again.tab.drop();
    await again.tab.redial();
    await sleep(400);
    check(L(`⚠️ ${n}v${n}: ...and does not take it back by itself`), twin.tab.code() === '' && G.tab.names() === 'Host,Gina');
    twin.tab.close();
    await until(() => G.tab.names() === 'Gina', 3000);
    const gone = await enter(room, 'Host', '10.5.0.1', n, seat);
    check(L(`${n}v${n}: a seat that was given up is joined for like any other`), gone.lob.clientId !== '' && gone.lob.clientId !== id && G.tab.host() === G.lob.clientId);
  }

  // ---- a guest, and a host, who changed network ----
  {
    const room = newCode();
    const H = await enter(room, 'Host', '10.6.0.1');
    const G = await enter(room, 'Gina', '10.6.0.2');
    H.tab.drop();
    G.tab.drop();
    const G2 = await enter(room, 'Gina', '10.6.0.3', 2, G.lob.heldSeat);
    const H2 = await enter(room, 'Host', '10.6.0.4', 2, H.lob.heldSeat);
    const T = await enter(room, 'Twin', '10.6.0.4');
    H2.lob.removeMember(T.lob.clientId, true);
    await until(() => H2.tab.code() !== '', 3000);
    check(L('⚠️ a host who changed network cannot ban the one they are on now'), /cover you too/.test(H2.tab.code()) && T.tab.code() === '', H2.tab.code());
    H2.lob.removeMember(G2.lob.clientId, true);
    await until(() => G2.tab.code() !== '', 3000);
    const sameNow = await enter(room, 'Again', '10.6.0.3');
    const before = await enter(room, 'Neighbour', '10.6.0.2');
    check(L('⚠️ a guest who changed network is banned on the new one, and the old one is not'), sameNow.tab.code() === 'banned' && before.tab.code() === '', `${sameNow.tab.code()} ${before.tab.code()}`);
  }

  // ---- one network, many addresses ----
  {
    const room = newCode();
    const H = await enter(room, 'Host', '10.7.0.1', 3);
    const ban = async (from: string): Promise<void> => {
      const g = await enter(room, 'Guest', from, 3);
      H.lob.removeMember(g.lob.clientId, true);
      await until(() => g.tab.code() === 'banned', 3000);
    };
    await ban('2001:db8:1:2::5');
    const sixes = [await enter(room, 'A', '2001:0DB8:1:2:aaaa:bbbb:cccc:1', 3), await enter(room, 'B', '2001:db8:1:3::5', 3)].map((x) => x.tab.code());
    check(L('⚠️ an IPv6 ban covers the network, not one address of it, and not the next network'), sixes.join() === 'banned,', sixes.join());
    await ban('::ffff:10.7.0.9');
    const fours = [await enter(room, 'C', '10.7.0.9', 3), await enter(room, 'D', '10.7.0.8', 3)].map((x) => x.tab.code());
    check(L('⚠️ an IPv4 address written as IPv6 is that IPv4 address'), fours.join() === 'banned,', fours.join());
  }

  // ---- seated on a network that was then banned ----
  {
    const room = newCode();
    const H = await enter(room, 'Host', '10.8.0.1');
    const stay = await enter(room, 'Stay', '10.8.0.2');
    const bad = await enter(room, 'Bad', '10.8.0.2');
    H.lob.removeMember(bad.lob.clientId, true);
    await until(() => bad.tab.code() === 'banned', 3000);
    const mark = stay.tab.log.length;
    const said = (t: Tab, from: number): string => t.log.slice(from).map((m) => (m.t === 'error' ? (m.code ?? m.message) : m.t === 'welcome' ? 'in' : '')).filter(Boolean).join();
    stay.lob.seat('watch', room, makePlayer('Stay', 'red', 0), cfg(2));
    await until(() => said(stay.tab, mark) !== '', 3000);
    const watching = said(stay.tab, mark);
    stay.lob.seat('blue', room, makePlayer('Stay', 'blue', 0), cfg(2));
    await until(() => said(stay.tab, mark) !== watching, 3000);
    check(L('⚠️ somebody already in a seat stays, watching and back again too'), said(stay.tab, mark) === 'in,in', said(stay.tab, mark));
    const from = bad.tab.log.length;
    bad.lob.seat('watch', room, makePlayer('Bad', 'red', 0), cfg(2));
    await until(() => said(bad.tab, from) !== '', 3000);
    check(L('⚠️ ...and the one who was banned may not watch from the same connection'), said(bad.tab, from) === 'banned', said(bad.tab, from));
  }

  // ---- a held seat runs out on its own clock ----
  {
    const room = newCode();
    const H = await enter(room, 'Host', '10.9.0.1');
    const G = await enter(room, 'Gina', '10.9.0.2');
    const W = await enter(room, 'Watch', '10.9.0.3');
    H.tab.drop();
    const t0 = Date.now();
    // somebody else blinks twice while the host is away
    for (const at of [15_000, 35_000]) {
      await sleep(t0 + at - Date.now());
      G.tab.drop();
      await sleep(500);
      await G.tab.redial();
    }
    await until(() => W.tab.host() !== H.lob.clientId, t0 + 52_000 - Date.now());
    check(L('⚠️ an absent host’s seat and crown run out on time, whoever else drops meanwhile'), W.tab.host() === G.lob.clientId && W.tab.names() === 'Gina,Watch', `${W.tab.names()} after ${Date.now() - t0} ms`);
  }
  for (const t of all) t.drop();
}

/** a lobby seat taken back by a signed-in tab is signed in again, and only for its own account */
async function signedBack(s: Server, LobbyClient: Awaited<ReturnType<typeof realLobbyClient>>, token: (id: string) => Promise<string>): Promise<void> {
  const L = (name: string): string => `B[${s.label}]: comeback: ${name}`;
  const g = globalThis as { __token?: string };
  const cfg: RoomConfig = { kind: 'versus', game: 'decode', settings: { preset: 'casual-1v1', perAlliance: { red: 1, blue: 1 }, teamSwitch: true, listed: false } };
  const signedIn = async (): Promise<number> => ((await (await fetch(`${s.http}/api/presence`)).json()) as { signedIn: number }).signedIn;
  const room = newCode();
  const enter = async (name: string): Promise<Tab> => {
    const tab = new Tab(s, '10.8.0.1');
    await tab.dial();
    new LobbyClient(tab as never).join(room, makePlayer(name, 'red', 0), cfg, undefined, true, false);
    await until(() => tab.names() !== '' || tab.code() !== '', 5000);
    return tab;
  };
  const before = await signedIn();
  g.__token = await token('acct-hana');
  const H = await enter('Host');
  g.__token = undefined;
  const G = await enter('Gina');
  const back = async (as: string): Promise<number> => {
    H.drop();
    await until(() => G.names().includes('?'), 5000);
    g.__token = as;
    await H.redial();
    await until(() => !G.names().includes('?'), 5000);
    await sleep(300);
    g.__token = undefined;
    return (await signedIn()) - before;
  };
  const own = await back(await token('acct-hana'));
  check(L('⚠️ a signed-in player back in its lobby seat counts as signed in'), own === 1, String(own));
  for (const [what, as] of [['another account’s token', await token('acct-ivan')], ['a token that proves nothing', 'not-a-token']]) {
    const n = await back(as);
    check(L(`${what} gets the seat back but signs nobody in`), n === 0 && !G.names().includes('?') && H.code() === '', `${n} ${G.names()} ${H.code()}`);
  }
  H.drop();
  G.drop();
}

/** the per-network caps count an IPv6 /64 once, as a ban does */
async function oneNetwork(port: number): Promise<void> {
  process.env.MAX_HOSTED_PER_IP = '1';
  const booting = boot('one room per network', port, 0);
  delete process.env.MAX_HOSTED_PER_IP;
  const s = await booting;
  try {
    const host = async (from: string): Promise<string> => {
      const k = await new Sock(s.url, false, from).open();
      k.send({ t: 'join', room: newCode(), config: { kind: 'versus', game: 'decode' }, player: makePlayer('H', 'red', 0), caps: CLIENT_CAPS });
      await until(() => k.log.some((m) => m.t === 'welcome' || m.t === 'error'), 5000);
      return k.log.find((m) => m.t === 'welcome' || m.t === 'error')?.t ?? 'silence';
    };
    const got = [await host('2001:db8:1:2::a'), await host('2001:db8:1:2:ffff::b'), await host('2001:db8:1:3::a')];
    check(`B[${s.label}]: ⚠️ two addresses of one IPv6 /64 share the hosting cap, and the next /64 does not`, got.join() === 'welcome,error,welcome', got.join());
  } finally {
    s.proc.kill();
  }
}

async function partB(): Promise<void> {
  console.log('\n== B. the real server, in-process and on two workers ==');
  const base = 18_700 + Math.floor(Math.random() * 500);
  const accounts = await localAccounts();
  const servers = await Promise.all([boot('in-process', base, 0, 'alpha', accounts.url), boot('2 workers', base + 1, 2, 'alpha', accounts.url), boot('production gate, 2 workers', base + 2, 2, '')]);
  const kicksOnly = process.argv[2] === 'kick';
  try {
    for (const s of servers.slice(1)) await workersAlive(s);
    for (const s of servers.slice(0, 2)) {
      if (kicksOnly) break;
      await scenarios(s);
      await seats(s);
    }
    if (!kicksOnly) {
      await spread(servers[1]);
      await closedGate(servers[2]);
    }
    for (const s of servers.slice(0, 2)) await kicks(s, accounts.token); // last: these leave held seats behind
    const Client = await realLobbyClient();
    await Promise.all(servers.slice(0, 2).map((s) => comebacks(s, Client)));
    for (const s of servers.slice(0, 2)) await signedBack(s, Client, accounts.token); // one at a time: they share `__token`
    await oneNetwork(base + 3);
    for (const s of servers) {
      const errors = s.log.join('').split('\n').filter((l) => /error|exception|failed/i.test(l) && !/deprecated/i.test(l) && !/verify FAILED: Invalid Compact JWS/.test(l) /* `kicks` sends one */);
      check(`B[${s.label}]: the server logged no errors`, errors.length === 0, errors.slice(0, 3).join(' | '));
    }
  } finally {
    for (const s of servers) s.proc.kill();
    accounts.close();
  }
}

async function main(): Promise<void> {
  const only = process.argv[2];
  if (only !== 'B' && only !== 'kick') await partA();
  if (only !== 'A') await partB();
  console.log(`\n${passes} passed, ${failures} failed`);
  process.exit(failures ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

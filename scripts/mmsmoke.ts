/**
 * Matchmaker verification — `npm run test:mm`.
 *
 * Deterministic, in-process, no DB and no sockets: `Matchmaker` takes an injected
 * clock and an injected `stage`, so a whole pairing round is a function call and
 * the staged roster is just an object to assert on.
 *
 * This exists because of "play a friend". Party pairing is the one piece of
 * matchmaking whose failure modes are all SILENT — a party split across alliances,
 * a closed challenge quietly matched against a stranger for rating, a friend left
 * waiting because their partner was consumed by an open group — and the only other
 * way to exercise it is two real accounts on two machines against the live server.
 * The open-queue cases are covered too, so this doubles as a regression net for the
 * pairing rewrite that party units required.
 *
 * `npm test` stays the SIM smoke check (a red `npm test` must keep meaning
 * "physics broke"), so this is its own script.
 */
import { Matchmaker, groupUnits, allianceOrder, type MatchmakerDeps, type QueueEntry } from '../server/matchmaking';
import { isStagedRoomCode, type PendingMatch } from '../server/matchTypes';
import type { QueueMode, ServerMsg } from '../src/net/protocol';
import { DEPLOY_REGIONS, RTT_UNKNOWN, bestHost, interRegionMs } from '../server/regions';
import {
  SKILL_BASE, skillCeiling, bestSplit, mmNumber, RATING_WAIT_MS, TEAM_BAND_BASE, teamBandCeiling,
  skillOf,
} from '../server/matchmaking';
import { ACCESS_MS_MAX, coerceAccessMs } from '../server/admission';
import { readFileSync } from 'node:fs';

let passed = 0;
const failures: string[] = [];
function check(name: string, cond: boolean, detail = ''): void {
  if (cond) passed++;
  else failures.push(`${name}${detail ? ` — ${detail}` : ''}`);
}

/** a queue entry with everything the matchmaker reads and nothing it doesn't */
function entry(id: string, mode: QueueMode, opts: Partial<QueueEntry> = {}): QueueEntry {
  return {
    id,
    send: () => {},
    player: { name: id, teamName: '', teamNumber: 0 } as QueueEntry['player'],
    userId: `u-${id}`,
    mode,
    homeRegion: 'iad',
    accessMs: 10,
    build: 'test-build',
    enqueuedAt: 0,
    expandBumps: 0,
    ...opts,
  };
}

/**
 * Enqueue everyone, then let the staging microtasks land.
 *
 * `enqueue` matches synchronously but STAGES asynchronously (`assign` awaits the
 * intro-ELO reads and the stage write), so reading `staged` on the next line sees
 * an empty array whether or not a match was made. Every assertion below waits.
 */
async function pair(
  entries: QueueEntry[],
  deps: Partial<MatchmakerDeps> = {},
): Promise<{ mm: Matchmaker; staged: PendingMatch[] }> {
  const staged: PendingMatch[] = [];
  const mm = new Matchmaker({
    // frozen clock: the search radius never widens on its own, so a cross-region
    // pairing only happens if the code deliberately skips the gate
    now: () => 0,
    stage: async (m) => {
      staged.push(m);
    },
    ...deps,
  });
  for (const e of entries) mm.enqueue(e);
  await new Promise((r) => setTimeout(r, 0));
  return { mm, staged };
}

/** who ended up on which alliance, by entry id */
const alliancesOf = (m: PendingMatch | undefined): Record<string, string> =>
  Object.fromEntries((m?.roster ?? []).map((r) => [r.name, r.alliance]));
const namesOf = (m: PendingMatch | undefined): string =>
  (m?.roster ?? []).map((r) => r.name).sort().join(',');

// ---- unit grouping (the primitive everything else rests on) -----------------
{
  const a = entry('a', '2v2', { party: 'tok', partySize: 2 });
  const b = entry('b', '2v2');
  const c = entry('c', '2v2', { party: 'tok', partySize: 2 });
  const units = groupUnits([a, b, c]);
  check('units: a party is one unit', units.length === 2, `got ${units.length}`);
  check('units: party members share a unit', units[0].length === 2 && units[0][0].id === 'a');
  check('units: a party keeps its FIRST member place in line', units[1][0].id === 'b');
}
{
  // 2v2: one premade + two solos. The index split is positional (i < half ⇒ red),
  // so the party has to come out contiguous AND front-loaded.
  const g = [
    entry('s1', '2v2'),
    entry('p1', '2v2', { party: 't', partySize: 2 }),
    entry('s2', '2v2'),
    entry('p2', '2v2', { party: 't', partySize: 2 }),
  ];
  const ids = allianceOrder(g).map((e) => e.id);
  check('allianceOrder: premade lands in one half', ids[0].startsWith('p') && ids[1].startsWith('p'), ids.join(','));
}
{
  const g = [entry('a', '1v1'), entry('b', '1v1')];
  check('allianceOrder: no parties ⇒ FIFO untouched', allianceOrder(g) === g);
}

// ---- a staging write that FAILS must not swallow the pairing ----------------
// `tryMatch` takes the group out of the queue synchronously and stages it asynchronously.
// When the stage rejected, the entries were simply gone: nobody was in the pool, nobody had
// a room, and both players sat on a search screen that could never end.
{
  const mm = new Matchmaker({ now: () => 0, stage: async () => { throw new Error('db down'); } });
  mm.enqueue(entry('a', '1v1'));
  mm.enqueue(entry('b', '1v1'));
  await new Promise((r) => setTimeout(r, 0));
  check('stage failure: both players are back in the queue, still searching',
    mm.queueSizes()['1v1'] === 2, String(mm.queueSizes()['1v1']));

  // ...but somebody who LEFT while the write was in flight stays gone — restoring them
  // would mint exactly the ghost entry this is meant to prevent.
  const mm2 = new Matchmaker({ now: () => 0, stage: async () => { throw new Error('db down'); } });
  mm2.enqueue(entry('c', '1v1'));
  mm2.enqueue(entry('d', '1v1'));
  mm2.remove('c'); // the pairing is already in flight — this is the cancel/close path
  await new Promise((r) => setTimeout(r, 0));
  check('stage failure: a player who left mid-stage is NOT resurrected',
    mm2.queueSizes()['1v1'] === 1, String(mm2.queueSizes()['1v1']));
}

// ---- a player who leaves WHILE their match is being written is not in it ----
// The write is a database round trip, so a cancel can land inside it. Sending the assignment
// anyway put the player in a match they had left, and charged them for not turning up.
{
  type Got = { t: string; message?: string };
  const got: Record<string, Got[]> = {};
  const seat = (id: string, opts: Partial<QueueEntry> = {}): QueueEntry => {
    got[id] = [];
    return entry(id, '1v1', { send: (m) => got[id].push(m as Got), ...opts });
  };
  const assigned = (id: string): boolean => got[id].some((m) => m.t === 'matchAssigned');
  /** a matchmaker whose write waits for `land()`, and the codes it was told to take back */
  const slow = () => {
    let clock = 0;
    const rows = new Set<string>();
    const waiting: (() => void)[] = [];
    const mm = new Matchmaker({
      now: () => ++clock,
      stage: (m) => new Promise<void>((r) => { waiting.push(() => { rows.add(m.code); r(); }); }),
      unstage: async (code) => rows.delete(code),
    });
    const settle = () => new Promise((r) => setTimeout(r, 0));
    return { mm, rows, land: async () => { await settle(); for (const w of waiting.splice(0)) w(); await settle(); } };
  };
  {
    const { mm, rows, land } = slow();
    mm.enqueue(seat('a'));
    mm.enqueue(seat('b'));
    mm.enqueue(seat('c', { game: 'chain' })); // waiting behind them, and not their opponent
    mm.remove('a');
    await land();
    check('⚠️ cancel while pairing: nobody is sent to the match, and its row is taken back', !assigned('a') && !assigned('b') && rows.size === 0, JSON.stringify([got, rows.size]));
    check('cancel while pairing: the opponent is back in front of whoever came later',
      mm.queuedPlayers().map((p) => p.userId).join() === 'u-b,u-c', JSON.stringify(mm.queuedPlayers()));
    mm.enqueue(seat('d'));
    await land();
    check('cancel while pairing: ...and is matched with the next player', assigned('b') && assigned('d') && !assigned('a') && rows.size === 1);
  }
  {
    // the same account searching in a second tab, during the write
    const { mm, rows, land } = slow();
    mm.enqueue(seat('a'));
    mm.enqueue(seat('b'));
    mm.enqueue(seat('a2', { userId: 'u-a' }));
    await land();
    check('second tab while pairing: the first tab is told its search was cancelled, and not matched',
      !assigned('a') && got.a.filter((m) => /another tab/.test(m.message ?? '')).length === 1, JSON.stringify(got.a));
    mm.tick();
    await land();
    check('second tab while pairing: the search that counts is the new one', assigned('a2') && assigned('b') && !assigned('a') && rows.size === 1, JSON.stringify(got));
  }
  {
    // cancel, then search again on the SAME connection before the write lands
    const { mm, rows, land } = slow();
    mm.enqueue(seat('a'));
    mm.enqueue(seat('b'));
    mm.enqueue(seat('c'));
    mm.enqueue(entry('a', '1v1', { send: (m) => got.a.push(m as Got) })); // pairs with c, both writes in flight
    await land();
    check('search again while pairing: one match, the new one', got.a.filter((m) => m.t === 'matchAssigned').length === 1 && assigned('c') && !assigned('b') && rows.size === 1 && mm.queueSizes()['1v1'] === 1, JSON.stringify([got, rows.size]));
  }
}

// ---- a party searches again on another build while its match is being written ----
// ---- and a cancel that crosses the assignment on the wire ----
{
  type Got = { t: string; room?: string; message?: string };
  const make = () => {
    let clock = 0;
    const got: Record<string, Got[]> = {};
    const rows = new Set<string>();
    const waiting: (() => void)[] = [];
    const mm = new Matchmaker({
      now: () => ++clock,
      stage: (m) => new Promise<void>((r) => { waiting.push(() => { rows.add(m.code); r(); }); }),
      unstage: async (code) => rows.delete(code),
    });
    const settle = () => new Promise((r) => setTimeout(r, 0));
    return {
      mm, got, rows,
      pass: (ms: number) => void (clock += ms),
      seat: (id: string, mode: '1v1' | '2v2', opts: Partial<QueueEntry> = {}) => mm.enqueue(entry(id, mode, { send: (m) => (got[id] ??= []).push(m as Got), ...opts })),
      land: async () => { await settle(); for (const w of waiting.splice(0)) w(); await settle(); },
      errors: (id: string) => (got[id] ?? []).filter((m) => m.t === 'error').map((m) => m.message ?? ''),
      sent: (id: string) => (got[id] ?? []).filter((m) => m.t === 'matchAssigned'),
    };
  };
  {
    const q = make();
    const party = { party: 'tok', partySize: 2 };
    q.seat('p1', '2v2', party);
    q.seat('p2', '2v2', party);
    q.seat('s1', '2v2');
    q.seat('s2', '2v2');
    q.seat('p1b', '2v2', { ...party, userId: 'u-p1', build: 'other-build' }); // the first player's other tab
    await q.land();
    check('⚠️ party on two versions while pairing: both told why, and neither is put back',
      q.errors('p1b').length === 1 && /different versions of DSIM/.test(q.errors('p1b')[0]) && q.errors('p2').join() === q.errors('p1b').join() && q.mm.queuedPlayers().map((p) => p.userId).join() === 'u-s1,u-s2',
      JSON.stringify([q.got, q.mm.queuedPlayers()]));
    q.seat('s3', '2v2');
    q.seat('s4', '2v2');
    await q.land();
    check('party on two versions while pairing: ...so no match is made of two builds', q.sent('s3').length === 1 && q.sent('p2').length + q.sent('p1b').length === 0, JSON.stringify(q.got));
  }
  {
    const q = make();
    const party = { party: 'tok', partySize: 2 };
    q.seat('p1', '2v2', party);
    q.seat('p2', '2v2', party);
    q.seat('s1', '2v2');
    q.seat('s2', '2v2');
    q.seat('p1b', '2v2', { ...party, userId: 'u-p1' }); // the same build
    await q.land();
    q.mm.tick();
    await q.land();
    check('party searching again on the same version: together again in one match', q.sent('p1b').length === 1 && q.sent('p2').length === 1 && q.sent('p1').length === 0 && !q.errors('p2').length, JSON.stringify(q.got));
  }
  {
    const q = make();
    const pairUp = async (a: string, b: string, user = `u-${a}`) => {
      q.seat(a, '1v1', { userId: user });
      q.seat(b, '1v1');
      await q.land();
      return q.sent(a)[0]?.room ?? '';
    };
    const first = await pairUp('a', 'b');
    const stood = q.rows.has(first);
    q.mm.cancel('a');
    check('⚠️ cancel crossing the assignment: a match nobody has claimed is taken back', stood && !q.rows.has(first) && q.mm.queueSizes()['1v1'] === 0, first);
    const second = await pairUp('a2', 'b2', 'u-a');
    q.mm.cancel('a2');
    check('cancel crossing the assignment: once in ten minutes, and after that it is a no-show', q.rows.has(second));
    q.pass(11 * 60_000);
    const third = await pairUp('a3', 'b3', 'u-a');
    q.mm.remove('a3');
    q.mm.cancel('a3');
    check('cancel crossing the assignment: a socket that only closes takes nothing back', q.rows.has(third));
    const fourth = await pairUp('c', 'd');
    q.rows.delete(fourth); // the host region claimed it
    q.mm.cancel('c');
    check('cancel crossing the assignment: a claimed match stands, and nobody is queued again', q.rows.size === 2 && q.mm.queueSizes()['1v1'] === 0, String(q.rows.size));
  }
}

// ---- open queue: the pre-existing behaviour must not have moved -------------
{
  const { staged } = await pair([entry('a', '1v1')]);
  check('open 1v1: one waiter does not match', staged.length === 0);
}
{
  const { staged } = await pair([entry('a', '1v1'), entry('b', '1v1')]);
  check('open 1v1: two waiters pair', staged.length === 1);
  check('open 1v1: staged ranked', staged[0]?.ranked === true);
  check('open 1v1: one per alliance', new Set(staged[0]?.roster.map((r) => r.alliance)).size === 2);
  // the join path refuses a dead room by this shape, so every minted code has to have it
  check('open 1v1: the room code is a matchmaker code', isStagedRoomCode(staged[0]?.code ?? ''), staged[0]?.code);
}
{
  const { staged } = await pair(['a', 'b', 'c', 'd'].map((id) => entry(id, '2v2')));
  check('open 2v2: four waiters pair', staged.length === 1);
  check('open 2v2: the room code is a matchmaker code', isStagedRoomCode(staged[0]?.code ?? ''), staged[0]?.code);
  check('open 2v2: two per alliance', staged[0]?.roster.filter((r) => r.alliance === 'red').length === 2);
}
{
  // different builds never share an authoritative match (desync guard)
  const { staged } = await pair([
    entry('a', '1v1', { build: 'sha-1' }),
    entry('b', '1v1', { build: 'sha-2' }),
  ]);
  check('open: mixed builds never pair', staged.length === 0);
}
{
  // the radius gate still bites for strangers: with the clock frozen at enqueue
  // time the ceiling is zero, so a cross-region pair must wait
  const { staged } = await pair([
    entry('a', '1v1', { homeRegion: 'iad' }),
    entry('b', '1v1', { homeRegion: 'syd' }),
  ]);
  check('open: cross-region strangers wait for the radius', staged.length === 0);
}

// ---- friends are teammates, never ranked opponents -------------------------
// `rated1v1` (a closed pair staged against each other) is retired. The matchmaker now
// refuses any split that puts two accounts from `friendships` on opposite alliances.
const friendsOf = (table: Record<string, string[]>) => async (u: string): Promise<string[]> => table[u] ?? [];
{
  const { staged } = await pair(
    [entry('a', '1v1'), entry('b', '1v1')],
    { friends: friendsOf({ 'u-a': ['u-b'], 'u-b': ['u-a'] }) },
  );
  check('friends 1v1: two friends are never staged as opponents', staged.length === 0);
}
{
  // one side knowing is enough (the table is read per account, either may lag)
  const { staged } = await pair(
    [entry('a', '1v1'), entry('b', '1v1')],
    { friends: friendsOf({ 'u-a': ['u-b'] }) },
  );
  check('friends 1v1: one direction of the friendship is enough', staged.length === 0);
}
{
  // ...but they do not block anyone else: a friend waits, the next stranger matches
  const { staged } = await pair(
    [entry('a', '1v1'), entry('b', '1v1'), entry('c', '1v1')],
    { friends: friendsOf({ 'u-a': ['u-b'], 'u-b': ['u-a'] }) },
  );
  check('friends 1v1: a stranger still matches', staged.length === 1);
  check('friends 1v1: ...and it is not the friend pair', !namesOf(staged[0]).includes('a,b'), namesOf(staged[0]));
}
{
  const { staged } = await pair([entry('a', '1v1'), entry('b', '1v1')], { friends: friendsOf({}) });
  check('friends 1v1: non-friends match as before', staged.length === 1);
}
{
  // 2v2: four open players, two of them friends — the split must put them together
  const { staged } = await pair(
    [entry('a', '2v2'), entry('b', '2v2'), entry('c', '2v2'), entry('d', '2v2')],
    { friends: friendsOf({ 'u-a': ['u-c'], 'u-c': ['u-a'] }) },
  );
  const al = alliancesOf(staged[0]);
  check('friends 2v2: an open group still forms', staged.length === 1);
  check('friends 2v2: the friends land on one alliance', !!al['a'] && al['a'] === al['c'], JSON.stringify(al));
}
{
  // a premade vs its own friend: the premade cannot be split and the friend is a solo
  // who must go on the premade's side, which `bestSplit` cannot do — the group is refused
  const { staged } = await pair(
    [
      entry('p1', '2v2', { party: 'tok', partySize: 2 }),
      entry('p2', '2v2', { party: 'tok', partySize: 2 }),
      entry('s1', '2v2'),
      entry('s2', '2v2'),
    ],
    { friends: friendsOf({ 'u-p1': ['u-s1'], 'u-s1': ['u-p1'] }) },
  );
  const al = alliancesOf(staged[0]);
  check('friends 2v2: a premade’s friend is never put against it', staged.length === 0 || al['p1'] === al['s1'],
    JSON.stringify(al));
}
{
  // a friends read that never lands fails open once the wait is up, like the rating
  const { staged } = await pair(
    [entry('a', '1v1'), entry('b', '1v1')],
    { friends: async () => { throw new Error('db down'); } },
  );
  check('friends: a failed read does not gate anyone', staged.length === 1);
}
{
  // a retired closed-pair queue is refused at the door, so nothing in the pool is `partyOnly`
  const src = readFileSync('server/index.ts', 'utf8');
  check('rated1v1: the queue door refuses partyOnly', /msg\.partyOnly\) return 'bad-token'/.test(src));
}

// ---- premade party (ranked 2v2 with a friend) ------------------------------
{
  const { staged } = await pair([
    entry('p1', '2v2', { party: 'tok', partySize: 2 }),
    entry('p2', '2v2', { party: 'tok', partySize: 2 }),
  ]);
  check('premade 2v2: a party of two does not fill a 4-slot match', staged.length === 0);
}
{
  const { staged } = await pair([
    entry('p1', '2v2', { party: 'tok', partySize: 2 }),
    entry('p2', '2v2', { party: 'tok', partySize: 2 }),
    entry('s1', '2v2'),
    entry('s2', '2v2'),
  ]);
  check('premade 2v2: fills from the open pool', staged.length === 1);
  const al = alliancesOf(staged[0]);
  check('premade 2v2: the party plays TOGETHER', !!al['p1'] && al['p1'] === al['p2'], JSON.stringify(al));
  check('premade 2v2: the solos are the opponents', al['s1'] === al['s2'] && al['s1'] !== al['p1'], JSON.stringify(al));
}
{
  const { staged } = await pair([
    entry('a1', '2v2', { party: 'ta', partySize: 2 }),
    entry('b1', '2v2', { party: 'tb', partySize: 2 }),
    entry('a2', '2v2', { party: 'ta', partySize: 2 }),
    entry('b2', '2v2', { party: 'tb', partySize: 2 }),
  ]);
  check('premade 2v2: two premades pair', staged.length === 1);
  const al = alliancesOf(staged[0]);
  check(
    'premade 2v2: each premade keeps its own alliance',
    !!al['a1'] && al['a1'] === al['a2'] && al['b1'] === al['b2'] && al['a1'] !== al['b1'],
    JSON.stringify(al),
  );
}
{
  // a premade must be added all-or-nothing: with only one slot left it is skipped
  // rather than half-taken, which would strand its other member
  const { staged } = await pair([
    entry('s1', '2v2'),
    entry('s2', '2v2'),
    entry('s3', '2v2'),
    entry('p1', '2v2', { party: 'tok', partySize: 2 }),
    entry('p2', '2v2', { party: 'tok', partySize: 2 }),
  ]);
  check('premade 2v2: a group forms', staged.length === 1);
  const inGroup = staged[0]?.roster.filter((r) => r.name.startsWith('p')).length ?? 0;
  check('premade 2v2: party is all-in or all-out', inGroup === 0 || inGroup === 2, `${inGroup} of 2 — ${namesOf(staged[0])}`);
  const al = alliancesOf(staged[0]);
  if (inGroup === 2) {
    check('premade 2v2: and still on one alliance', al['p1'] === al['p2'], JSON.stringify(al));
  }
}

// ---- a party in two buckets is told, not matched and not left waiting --------
{
  const split = async (a: Partial<QueueEntry>, b: Partial<QueueEntry>) => {
    const said: Record<string, string[]> = { p1: [], p2: [] };
    const on = (id: string) => (m: ServerMsg) => { if (m.t === 'error') said[id].push(m.message); };
    const { mm, staged } = await pair([
      entry('s1', '2v2'),
      entry('s2', '2v2'),
      entry('p1', '2v2', { party: 'tok', partySize: 2, send: on('p1'), ...a }),
      entry('p2', '2v2', { party: 'tok', partySize: 2, send: on('p2'), ...b }),
    ]);
    return { said, staged: staged.length, left: mm.queueSizes()['2v2'] };
  };
  for (const [name, a, b, words] of [
    ['seasons', { game: 'chain' }, { game: 'decode' }, /different seasons\. Choose the same season, then send a new challenge\.$/],
    ['versions', {}, { build: 'other-build' }, /different versions of DSIM\. Both refresh the page, then send a new challenge\.$/],
    ['sites', { channel: 'alpha' }, {}, /different DSIM sites\. Open the same site, then send a new challenge\.$/],
  ] as [string, Partial<QueueEntry>, Partial<QueueEntry>, RegExp][]) {
    const r = await split(a, b);
    check(`party on two ${name}: no match, both out of the queue, both told what to do`,
      r.staged === 0 && r.left === 2 && r.said.p1.length === 1 && words.test(r.said.p1[0]) && r.said.p2.join() === r.said.p1.join(), JSON.stringify(r));
  }
  const same = await split({}, {});
  check('party in one bucket: matched as before, and told nothing', same.staged === 1 && same.said.p1.length + same.said.p2.length === 0, JSON.stringify(same));
  // no season on the wire is DECODE, and no channel is the main site: an older client and a newer one agree
  const old = await split({ game: undefined }, { game: 'decode', channel: 'stable' });
  check('party in one bucket: a field an older client leaves out is not a difference', old.staged === 1, JSON.stringify(old));
}

// ---- NEAREST-FIRST pairing (what makes the fast radius safe) ----------------
// The radius no longer buys locality by refusing to look — it opens same-continent
// immediately and worldwide within 6s. Locality is bought here instead, by picking
// the CLOSEST eligible opponent rather than the first one in the queue that fits.
// Under the old first-fit rule these were one knob, so matching faster necessarily
// meant matching worse; if this regresses, that trade quietly comes back.
{
  // the anchor is in iad; a far opponent (nrt, 164) is ahead of a near one (lhr, 76)
  // in the queue. First-fit would take nrt purely for being earlier.
  const { staged } = await pair([
    entry('anchor', '1v1', { homeRegion: 'iad' }),
    entry('far', '1v1', { homeRegion: 'nrt' }),
    entry('near', '1v1', { homeRegion: 'lhr' }),
  ]);
  check('nearest-first: the CLOSER opponent wins over the earlier one',
    namesOf(staged[0]) === 'anchor,near', namesOf(staged[0]));
}
{
  // ...and a same-region opponent beats everyone, however late they queued
  const { staged } = await pair([
    entry('anchor', '1v1', { homeRegion: 'iad' }),
    entry('cross', '1v1', { homeRegion: 'syd' }),
    entry('local', '1v1', { homeRegion: 'iad' }),
  ]);
  check('nearest-first: a same-region opponent still wins at a wide radius',
    namesOf(staged[0]) === 'anchor,local', namesOf(staged[0]));
  check('nearest-first: ...and the match hosts in that shared region', staged[0]?.hostRegion === 'iad');
}
{
  // FIFO fairness survives it: equally-close candidates are taken in queue order,
  // because a tie does NOT displace the incumbent
  const { staged } = await pair([
    entry('anchor', '1v1', { homeRegion: 'iad' }),
    entry('first', '1v1', { homeRegion: 'iad' }),
    entry('second', '1v1', { homeRegion: 'iad' }),
  ]);
  check('nearest-first: a TIE goes to whoever waited longer', namesOf(staged[0]) === 'anchor,first', namesOf(staged[0]));
}
{
  // The radius still MEANS something: the worst pair on the map is held back on the
  // first attempt, so a wide-open queue never instantly commits someone to a distant
  // match that a few seconds of waiting might have improved. (lhr↔syd is 251ms
  // direct, but the gate reads `bestHost`'s SPREAD — 148 — because the minimax host
  // lands on sjc in the middle. 148 is the worst spread any pair can produce, which
  // is why one widening step now covers the entire map.)
  const { staged } = await pair([
    entry('a', '1v1', { homeRegion: 'lhr' }),
    entry('b', '1v1', { homeRegion: 'syd' }),
  ]);
  check('radius: the worst-case pair is NOT taken on the first attempt', staged.length === 0);
}
{
  // ...but nobody is stranded — once the radius has opened (here via two expand
  // bumps, which the frozen test clock lets us reach directly) it does match.
  const { staged } = await pair([
    entry('a', '1v1', { homeRegion: 'lhr', expandBumps: 2 }),
    entry('b', '1v1', { homeRegion: 'syd', expandBumps: 2 }),
  ]);
  check('radius: ...and DOES match once widened (nobody is stranded)', staged.length === 1);
}

// ---- a challenge must be queued under the CHALLENGE'S game -------------------
// The matchmaker buckets by game so a Chain Reaction queuer can never be paired
// into a DECODE room. That rule is correct, and it is also what made a cross-game
// challenge silently impossible: a challenge is accepted from wherever the
// recipient already is, and the client queued under the game it was CURRENTLY in
// rather than the one the challenge names. The closed pair then sat in two
// different buckets waiting for each other, with nothing on either screen to say
// why. These pin both halves — the bucket rule stays strict, and the fix is that
// both entries carry the challenge's own game.
{
  const { staged } = await pair([
    entry('a', '1v1', { game: 'decode' }),
    entry('b', '1v1', { game: 'chain' }),
  ]);
  check('challenge: a pair split across GAMES never stages (bucket rule holds)', staged.length === 0);
}
{
  const { staged } = await pair([
    entry('a', '1v1', { game: 'chain' }),
    entry('b', '1v1', { game: 'chain' }),
  ]);
  check('challenge: both sides on the challenge’s game DO pair', staged.length === 1);
  check('challenge: ...and the room is staged for that game', staged[0]?.game === 'chain', String(staged[0]?.game));
}

// ---- the one-live-game guard must not forfeit a staged ranked match ----------
// `Room.stagedFor` is the predicate that lets a matchmaker-staged join through
// the "you already have a game in progress" refusal. Without it, being matched
// out of a BACKGROUND queue while a solo record run was still in flight was an
// automatic forfeit: the run's slot is held for the reconnect grace, so the join
// that pays ELO is the one that gets refused. It must answer for exactly the
// roster and nobody else — a random code-joiner must still be turned away.
{
  const { Room } = await import('../server/room');
  const roster = [
    { userId: 'u-a', name: 'a', alliance: 'red' as const, startIndex: 0, introElo: null },
    { userId: 'u-b', name: 'b', alliance: 'blue' as const, startIndex: 0, introElo: null },
  ] as never;
  const plain = new Room('plain', () => {}, { kind: 'versus' }, undefined as never);
  check('stagedFor: an ordinary room is staged for nobody', !plain.stagedFor('u-a'));
  const staged = new Room('iad-1v1x', () => {}, { kind: 'versus' }, undefined as never);
  staged.applyPending({ code: 'iad-1v1x', hostRegion: 'iad', mode: '1v1', seed: 1, roster, ranked: true });
  check('stagedFor: a staged ranked room answers for its roster', staged.stagedFor('u-a') && staged.stagedFor('u-b'));
  check('stagedFor: ...and for nobody else (a code-guesser is still refused)', !staged.stagedFor('u-stranger'));
}

// ---- queue depth is PER GAME ------------------------------------------------
// Pairing buckets by game, so a combined count advertised a pool the reader could
// never match from: one Chain Reaction queuer made every DECODE menu read "1V1 1".
{
  const { mm } = await pair([
    entry('d1', '1v1', { game: 'decode' }),
    entry('c1', '1v1', { game: 'chain' }),
    entry('c2', '2v2', { game: 'chain' }),
  ]);
  const byGame = mm.queueSizesByGame();
  check('per-game depth: DECODE counts only its own queuer', byGame.decode?.['1v1'] === 1, JSON.stringify(byGame));
  check('per-game depth: Chain Reaction counts only its own', byGame.chain?.['1v1'] === 1);
  check('per-game depth: ...in each bucket separately', byGame.chain?.['2v2'] === 1 && byGame.decode?.['2v2'] === 0);
  check('per-game depth: a game with nobody waiting has no entry at all', !byGame.nope);
  // the combined shape stays correct too — older clients still read it
  check('per-game depth: the combined total is unchanged for old clients', mm.queueSizes()['1v1'] === 2);
}
// ---- the operator view of the queue -----------------------------------------
// A depth count cannot distinguish "nobody is queueing" from "everybody is queueing
// and nothing is pairing", which is exactly the failure an operator gets called
// about. The bucket + the WAIT is what separates them. Ranked requires an account,
// so every row here already belongs to a signed-in player — there is no guest data
// in this surface by construction.
{
  const { mm } = await pair([entry('a', '1v1'), entry('x', '2v2')]);
  const q = mm.queuedPlayers(30_000);
  check('operator queue: reports each waiting account', q.length === 2, JSON.stringify(q));
  check('operator queue: with its bucket', q.find((e) => e.userId === 'u-a')?.mode === '1v1');
  check('operator queue: and how long it has been waiting', q.find((e) => e.userId === 'u-a')?.waitedS === 30);
  check('operator queue: an anonymous entry cannot appear (ranked needs an account)',
    q.every((e) => !!e.userId));
}

// ---- queue depth reporting --------------------------------------------------
{
  // THE OPEN-POOL HALF of the same rule, which had no check at all — only the closed
  // party above did. `broadcastStatus` counts per BUCKET (game|channel|build), and the
  // count a waiter is shown decides whether the UI reads "waiting" or "nearly ready",
  // so a count that leaked across builds would promise a match that pairing can never
  // make. Two builds queued together: each must be told 1, never 2. This is also the
  // guard on the count-once rewrite of that method — the shape it replaced computed
  // the same number per recipient, so an off-by-one there would be silent.
  const seen: Record<string, ServerMsg[]> = { b1: [], b2: [], b1b: [] };
  await pair([
    entry('b1', '1v1', { build: 'build-one', send: (m) => seen.b1.push(m) }),
    entry('b2', '1v1', { build: 'build-two', send: (m) => seen.b2.push(m) }),
  ]);
  const sizeOf = (k: string): number | undefined => {
    const m = seen[k].filter((x) => x.t === 'queued').pop();
    return m?.t === 'queued' ? m.size : undefined;
  };
  check('queued: the depth is the waiter’s OWN build bucket, not the whole queue',
    sizeOf('b1') === 1 && sizeOf('b2') === 1, `b1=${sizeOf('b1')} b2=${sizeOf('b2')}`);
}
{
  // and two waiters that DO share a bucket must both be told 2 — the other direction of
  // the same count, so a bucket key that over-separated would be caught too
  const seen: Record<string, ServerMsg[]> = { s1: [], s2: [] };
  await pair([
    entry('s1', '2v2', { build: 'same', send: (m) => seen.s1.push(m) }),
    entry('s2', '2v2', { build: 'same', send: (m) => seen.s2.push(m) }),
  ]);
  const sizeOf = (k: string): number | undefined => {
    const m = seen[k].filter((x) => x.t === 'queued').pop();
    return m?.t === 'queued' ? m.size : undefined;
  };
  check('queued: waiters sharing a bucket are both told the shared depth',
    sizeOf('s1') === 2 && sizeOf('s2') === 2, `s1=${sizeOf('s1')} s2=${sizeOf('s2')}`);
}

// ---- the SERVER-STAMPED rating ---------------------------------------------
// Pairing on skill needs a rating ON the entry, and where it comes from is the whole
// security story: the queue message carries no rating field and must never gain one.
// These pin the stamp's lifecycle, which is the part that can fail quietly.
{
  const asked: string[] = [];
  const { mm } = await pair([entry('r1', '1v1', { userId: 'u-r1' })], {
    rating: async (userId) => {
      asked.push(userId);
      return { rating: 1420, placed: true };
    },
  });
  await new Promise((r) => setTimeout(r, 0));
  const e = mm.queuedPlayers(0).find((x) => x.userId === 'u-r1');
  check('rating: the queue was asked for the entry’s rating', asked.includes('u-r1'), asked.join(','));
  check('rating: ...and the entry is still queued while it resolves', !!e);
}
{
  // FAIL OPEN. A rating source that returns null — DB off, signed out, a read that
  // threw — must leave the entry unrated and matchable, never gate it out. A database
  // that cannot answer must not lock everyone out of ranked.
  const { staged } = await pair(
    [entry('f1', '1v1', { userId: 'u-f1' }), entry('f2', '1v1', { userId: 'u-f2' })],
    { rating: async () => null },
  );
  check('rating: a null read still pairs (fail open, not a gate)', staged.length === 1, String(staged.length));
}
{
  // a rating source that THROWS is the same situation and must not reject into the
  // queue press — an unhandled rejection there would take the matchmaker down
  const { staged } = await pair(
    [entry('t1', '1v1', { userId: 'u-t1' }), entry('t2', '1v1', { userId: 'u-t2' })],
    { rating: async () => { throw new Error('neon is asleep'); } },
  );
  check('rating: a THROWING read still pairs and never rejects into the join', staged.length === 1, String(staged.length));
}
{
  // the stamp must not resurrect an entry that has since left. The read is fired
  // off the join path, so a player can leave, or re-queue under a new connection id,
  // while it is in flight — writing onto the old object would at best do nothing and
  // at worst carry a departed identity onto a fresh entry.
  let release: (() => void) | null = null;
  const gate = new Promise<void>((r) => { release = r; });
  const staged: PendingMatch[] = [];
  const mm = new Matchmaker({
    now: () => 0,
    stage: async (m) => { staged.push(m); },
    rating: async () => { await gate; return { rating: 1700, placed: true }; },
  });
  mm.enqueue(entry('gone', '1v1', { userId: 'u-gone' }));
  mm.remove('gone');
  release?.();
  await new Promise((r) => setTimeout(r, 0));
  check('rating: a stamp landing after the player left does not re-add them',
    mm.queuedPlayers(0).every((x) => x.userId !== 'u-gone'));
}
{
  // THE STAMP LANDS AFTER THE JOIN, ON PURPOSE, and that is visible here: two players
  // who enqueue back-to-back pair SYNCHRONOUSLY inside the second `enqueue`, before
  // either rating read has resolved. Correct — an empty queue has nobody to choose
  // between, so there is nothing for a rating to improve — but it means a test of the
  // stamp has to let the first read land before the second player arrives, which is
  // also what a real queue looks like.
  const staged: PendingMatch[] = [];
  const mm = new Matchmaker({
    now: () => 0,
    stage: async (m) => { staged.push(m); },
    // inside the opening skill band of each other, so the gate is not what this is about
    rating: async (userId) => ({ rating: userId === 'u-i1' ? 1234 : 1300, placed: true }),
  });
  mm.enqueue(entry('i1', '1v1', { userId: 'u-i1' }));
  await new Promise((r) => setTimeout(r, 0)); // the first player's rating lands
  mm.enqueue(entry('i2', '1v1', { userId: 'u-i2' }));
  await new Promise((r) => setTimeout(r, 0));
  const elos = (staged[0]?.roster ?? []).map((r) => r.introElo);
  check('rating: the intro card is served from the stamp, not a fresh query',
    elos.includes(1234), JSON.stringify(elos));
  // and the SECOND player no longer pairs before their own read resolves: they are held
  // for it (RATING_WAIT_MS), so both intro cards come from a stamp and nothing falls
  // through to the DB path at all
  check('rating: the second player waited for their own stamp too',
    elos.length === 2 && elos.includes(1300) && !elos.includes(null), JSON.stringify(elos));
}

// ---- the fleet and the code must name the same regions ----------------------
// THE CHECK THAT ACTUALLY BITES. Iterating over DEPLOY_REGIONS cannot catch a region
// MISSING from it — the loop just runs one fewer time — and that is the direction the
// bug came from. So the fleet is declared in scripts/fly-deploy.sh and asserted here.
// Neither file can see `fly machine list`, but the deploy script is what creates the
// machines, so it is the closest thing to the truth that lives in the repo.
{
  const sh = readFileSync(new URL('./fly-deploy.sh', import.meta.url), 'utf8');
  const m = /^FLEET_REGIONS=\(([^)]*)\)/m.exec(sh);
  const fleet = (m?.[1] ?? '').trim().split(/\s+/).filter(Boolean);
  check('fleet: fly-deploy.sh declares the region list', fleet.length >= 5, fleet.join(','));
  for (const r of fleet) {
    // every machine we run must at least have a latency row, or its players are
    // unpairable rather than merely far
    check(`fleet: ${r} has an RTT row (else its players cannot be matched at all)`,
      interRegionMs(r, 'iad') !== RTT_UNKNOWN || r === 'iad', `${r}->iad = ${interRegionMs(r, 'iad')}`);
  }
  // and every region the matchmaker may HOST in must be a region we actually run
  for (const r of DEPLOY_REGIONS) {
    check(`fleet: DEPLOY_REGIONS.${r} has a machine in the fleet`, fleet.includes(r), fleet.join(','));
  }

  // ---- the two fleet-shape rules that are invisible in a diff -----------------
  // A satellite must carry its OWN room cap. server/index.ts defaults MAX_ROOMS to 24 for
  // every region with FLY_REGION set, and 24 was sized for iad's shared-cpu-4x; fly.toml's
  // own note puts a shared-cpu-1x baseline at "≈ ONE busy room" and docs/deploy.md gives it
  // 3–5 driven rooms, so the default is not a guard on a satellite at all.
  const cap = Number(/^SATELLITE_MAX_ROOMS=(\d+)/m.exec(sh)?.[1] ?? NaN);
  check('fleet: satellites declare a MAX_ROOMS below the 24 default',
    cap > 0 && cap < 24, String(cap));
  // the dedicated-core figure, same rule, and never BELOW the shared one: a performance core
  // carries more than a shared vCPU, and 2026-09-25's refusals were a dedicated core at 6
  const capDedicated = Number(/^SATELLITE_MAX_ROOMS_DEDICATED=(\d+)/m.exec(sh)?.[1] ?? NaN);
  check('fleet: dedicated-core satellites declare a MAX_ROOMS between the shared cap and 24',
    capDedicated >= cap && capDedicated < 24, `${capDedicated} vs shared ${cap}`);

  // ---- PRODUCTION IS BUILT FROM A CLEAN COMMIT ON main (2026-11-18) ---------------------------
  // With no flag the script deploys production from whatever tree it runs in, and the usual
  // checkout is alpha. `bash scripts/deploy-guard-test.sh` runs the rule's twelve cases in
  // throwaway repositories; these hold that it is still asked, first, and of the right thing.
  const lf = sh.replace(/\r\n/g, '\n');
  const asked = lf.indexOf('require_main_tree || exit 1');
  check('deploy guard: production asks the tree before the router deploy, the Zenith fetch and every fly deploy',
    asked > 0 && asked < lf.indexOf('if [ "$ROUTER" -eq 1 ]') && asked < lf.indexOf('node scripts/fetch-zenith.mjs') && asked < lf.indexOf('fly deploy --remote-only'));
  check('deploy guard: it asks the COMMIT (an ancestor of origin/main) and the tracked files, and only without --alpha',
    /git merge-base --is-ancestor "\$head" origin\/main/.test(lf) && /git status --porcelain --untracked-files=no/.test(lf) &&
      /if \[ "\$ALPHA" -eq 0 \]; then\n\s+require_main_tree \|\| exit 1/.test(lf));
  check('deploy guard: --check stops before anything is deployed', /if \[ "\$CHECK" -eq 1 \]; then\n[^\n]*\n\s+exit 0\nfi/.test(lf) && lf.indexOf('if [ "$CHECK" -eq 1 ]') < lf.indexOf('if [ "$ROUTER" -eq 1 ]'));
  // the listing after the deploy is a pipeline in a command substitution: unguarded, a flake there
  // ended the script silently with every satellite left on fly.toml's size
  check('deploy: the machine listing is tried twice, and a second failure is said and fails the script',
    /if ! ids=\$\(satellite_ids\); then\n[^\n]*trying once more[^\n]*\n\s+sleep[^\n]*\n\s+if ! ids=\$\(satellite_ids\); then\n\s+list_rc=1/.test(lf) &&
      /if \[ "\$list_rc" -ne 0 \]; then\n\s+exit 1\nfi/.test(lf) && lf.includes('COULD NOT BE LISTED'));
  const announce = readFileSync(new URL('./announce-deploy.sh', import.meta.url), 'utf8');
  check('deploy guard: announce-deploy.sh asks before it tells anyone a restart is coming',
    announce.indexOf('fly-deploy.sh" --check') > 0 && announce.indexOf('fly-deploy.sh" --check') < announce.indexOf('/api/admin/announce'));

  // ---- THE DESKTOP RELEASE'S BUILD JOBS HOLD NO WRITE TOKEN (2026-11-18) -----------------------
  // The builds are unsigned, so who can write a release is all that stands between it and every
  // installed app. Read as text: the suite has no YAML parser, and the shape is what matters.
  const rel = readFileSync(new URL('../.github/workflows/release.yml', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const job = (name: string): string => {
    const from = rel.indexOf(`\n  ${name}:\n`);
    if (from < 0) return '';
    const rest = rel.slice(from + 1);
    const next = rest.slice(1).search(/\n  [a-z]+:\n/);
    return next < 0 ? rest : rest.slice(0, next + 1);
  };
  check('release: the workflow is read-only, and only draft and publish may write',
    /\npermissions:\n  contents: read\n/.test(rel) && ['draft', 'publish'].every((j) => /\n    permissions:\n      contents: write\n/.test(job(j))) &&
      ['build', 'collect'].every((j) => job(j).length > 0 && !/permissions:/.test(job(j))));
  check('release: the build job checks out without credentials, never publishes and is handed no token',
    /persist-credentials: false/.test(job('build')) && /electron-builder --publish never/.test(job('build')) &&
      !/--publish always/.test(rel) && !/GITHUB_TOKEN|GH_TOKEN/.test(job('build')) && !/GITHUB_TOKEN|GH_TOKEN/.test(job('collect')));
  check('release: the jobs that may write run no code from the repository (no checkout, no npm, no node)',
    ['draft', 'publish'].every((j) => !/actions\/checkout|\bnpm\b|\bnpx\b|\bnode\b/.test(job(j))));
  check('release: every asset is checked before the publish job, on a dry run too',
    /needs: collect/.test(job('publish')) && !/\n    if:/.test(job('collect')) &&
      ['DSIM-Setup.exe', 'DSIM-Portable.exe', 'DSIM-mac.dmg', 'DSIM-linux.AppImage', 'latest.yml', 'latest-linux.yml'].every((f) => job('collect').includes(f)));
  // TWO checks, not one, because DECLARING the variable and PASSING it are separate
  // failures and only the first is visible in a diff: a `SATELLITE_MAX_ROOMS=6` that no
  // command line reads looks exactly like a working cap and silently leaves every
  // satellite on 24. The same applies to anyone who "tidies" the override into a fly.toml
  // `[env]` block — which is the documented WRONG move (it would cap iad too), and which
  // would take the flag off this line.
  check('fleet: the satellite MAX_ROOMS is actually passed to fly machine update',
    sh.includes('--env MAX_ROOMS='), 'no --env MAX_ROOMS= in fly-deploy.sh');
  // DEPLOY HYGIENE, not matchmaking — it lives here because this is the only suite that
  // reads the deploy script. Fly's default launches a SECOND machine per region for HA,
  // and rooms live in a process's memory while `routeTarget` resolves a code to a REGION,
  // so a duplicate means two players sharing one room code can land in two rooms with no
  // error on either screen. The ALPHA line carried --ha=false from the start and the
  // PRODUCTION line did not, for the life of the script; every-line rather than a count of
  // 2 so a third deploy line added later is covered without editing this check.
  const deployLines = sh.split('\n').filter((l) => /^\s*fly deploy /.test(l));
  check('fleet: every `fly deploy` passes --ha=false (deploy hygiene)',
    deployLines.length > 0 && deployLines.every((l) => l.includes('--ha=false')),
    deployLines.map((l) => l.trim()).join(' | '));
}

// ---- region topology: the table the whole radius gate is computed from -------
// This is a SILENT-FAILURE class and it had already fired. `interRegionMs` answers a
// RADIUS_MAX-sized penalty for any region it has no row for, so a deployed region
// missing from the table does not read as "far" — it reads as UNPAIRABLE until the
// radius saturates six seconds later, and never at all for a `noWiden` player. `ord`
// had a live machine and no row: two players in the same city measured spread 300
// against an opening ceiling of 90, and their match hosted in another region.
{
  for (const a of DEPLOY_REGIONS) {
    check(`regions: ${a} has a zero diagonal`, interRegionMs(a, a) === 0, String(interRegionMs(a, a)));
    for (const b of DEPLOY_REGIONS) {
      if (a === b) continue;
      const ab = interRegionMs(a, b);
      const ba = interRegionMs(b, a);
      check(`regions: ${a}<->${b} is symmetric`, ab === ba, `${ab} vs ${ba}`);
      // What this asserts is that a row EXISTS, not that it is short. `ab < 300` was a
      // proxy for that, and it was only ever true by luck: it holds while every deployed
      // pair happens to be closer than the sentinel, and it stops holding the moment the
      // fleet reaches Johannesburg. Four REAL rows already exceed it (syd↔jnb 395,
      // nrt↔jnb 355, gru↔jnb 340, syd↔gru 315), so adding gru/jnb to DEPLOY_REGIONS
      // would have turned eight passing checks red for a table that is entirely correct.
      // Compare against the sentinel itself instead of re-typing its value — re-typing it
      // is what let the two drift apart in meaning.
      // ⚠️ DO NOT "fix" a red one here by raising RTT_UNKNOWN. It is deliberately
      // RADIUS_MAX_MS-sized so a player from an UNRECOGNISED region still pairs once the
      // search radius saturates; raise it and such a player is unmatchable forever, which
      // is the exact silent outage DEPLOY_REGIONS' own comment records from `ord`.
      check(`regions: ${a}<->${b} has a REAL row, not the unknown-region penalty`,
        ab > 0 && ab !== RTT_UNKNOWN, String(ab));
    }
  }
}
{
  // the property that actually matters, asserted for EVERY deployed region rather
  // than for the one that broke: two players who landed in the same region must be
  // hostable there at zero spread, so they pair on the opening ceiling
  for (const r of DEPLOY_REGIONS) {
    const h = bestHost([{ homeRegion: r, accessMs: 10 }, { homeRegion: r, accessMs: 10 }]);
    check(`regions: two players in ${r} host in ${r} at spread 0`,
      h.hostRegion === r && h.spread === 0, JSON.stringify(h));
  }
}
{
  // and end to end through the matchmaker, at t=0, with the radius at its tightest —
  // including the noWiden case, which is the one that never recovers
  for (const r of DEPLOY_REGIONS) {
    const { staged } = await pair([
      entry(`${r}1`, '1v1', { homeRegion: r, noWiden: true }),
      entry(`${r}2`, '1v1', { homeRegion: r, noWiden: true }),
    ]);
    check(`regions: two region-locked players in ${r} pair immediately`,
      staged.length === 1, `${staged.length} staged`);
  }
}

// ---- the two pairing rules the tests did NOT cover --------------------------
// Both of these were found by mutation: reverting `spread < pick.spread` to first-fit,
// and replacing `Math.min(...trial.map(ceilingOf))` with the anchor's own ceiling, each
// passed all 160 checks. They are the two rules any rewrite of findMatch has to
// re-derive, so they are pinned here BEFORE the pairing core is touched.
{
  // NEAREST-FIRST: among legal candidates the matchmaker takes the one with the
  // SMALLEST resulting spread, not the first one in the queue. Anchor in iad; syd is
  // 148 away (best host sjc), nrt is 109 (best host sjc). syd is queued FIRST, so
  // first-fit takes syd and nearest-first takes nrt.
  let t = 0;
  const staged: PendingMatch[] = [];
  const mm = new Matchmaker({ now: () => t, stage: async (m) => { staged.push(m); } });
  mm.enqueue(entry('anchor', '1v1', { homeRegion: 'iad' }));
  mm.enqueue(entry('far', '1v1', { homeRegion: 'syd' }));
  mm.enqueue(entry('near', '1v1', { homeRegion: 'nrt' }));
  await new Promise((r) => setTimeout(r, 0));
  check('nearest-first: nothing is legal at the opening ceiling', staged.length === 0, `${staged.length}`);
  t = 20_000; // past RADIUS_MAX: every candidate is now legal, so the CHOICE is visible
  mm.tick();
  await new Promise((r) => setTimeout(r, 0));
  check('nearest-first: a match is made once the radius has opened', staged.length === 1, `${staged.length}`);
  check('nearest-first: it takes the CLOSEST candidate, not the first queued',
    namesOf(staged[0]) === 'anchor,near', namesOf(staged[0]));
  check('nearest-first: and hosts on the fair midpoint for that pair',
    staged[0]?.hostRegion === 'sjc', staged[0]?.hostRegion);
}
{
  // GROUP-MINIMUM CEILING: the radius a trial group is held to is the SMALLEST of its
  // members, so one freshly-arrived player caps a group of veterans. Three iad players
  // who have waited past saturation (ceiling 300) plus one syd player who just arrived
  // (ceiling 90). The syd pairing costs 148, which the anchor alone would allow and the
  // group minimum must refuse.
  let t = 0;
  const staged: PendingMatch[] = [];
  const mm = new Matchmaker({ now: () => t, stage: async (m) => { staged.push(m); } });
  mm.enqueue(entry('v1', '2v2', { homeRegion: 'iad' }));
  mm.enqueue(entry('v2', '2v2', { homeRegion: 'iad' }));
  mm.enqueue(entry('v3', '2v2', { homeRegion: 'iad' }));
  t = 20_000; // the three veterans are now saturated at RADIUS_MAX
  mm.enqueue(entry('fresh', '2v2', { homeRegion: 'syd' })); // stamped enqueuedAt = 20000
  await new Promise((r) => setTimeout(r, 0));
  check('group ceiling: a fresh arrival caps the whole group, so no match forms',
    staged.length === 0, `${staged.length} staged: ${namesOf(staged[0])}`);
  t = 40_000; // now the fresh player has saturated too and the group is legal
  mm.tick();
  await new Promise((r) => setTimeout(r, 0));
  check('group ceiling: ...and the match forms once THEY have waited, not before',
    staged.length === 1 && namesOf(staged[0]) === 'fresh,v1,v2,v3', namesOf(staged[0]));
}

// ---- the skill window --------------------------------------------------------
// Pairing now reads rating as well as latency. Latency stays PRIMARY; skill is a second
// gate plus a tiebreak, never a partition, so a same-region opponent is never passed
// over for a better-rated distant one.
{
  check('skill: the band opens at SKILL_BASE', skillCeiling(0, 0) === SKILL_BASE, String(skillCeiling(0, 0)));
  check('skill: it widens on the radius clock', skillCeiling(3000, 0) > skillCeiling(0, 0));
  check('skill: and goes UNBOUNDED, so any pairing legal before this is legal again',
    skillCeiling(6000, 0) === Infinity, String(skillCeiling(6000, 0)));
  check('skill: an expandSearch bump widens it too', skillCeiling(0, 2) === Infinity);
}
{
  // a gap wider than the opening band waits; it is not refused forever
  const rated = (id: string, rating: number): Partial<QueueEntry> =>
    ({ rating, placed: true } as Partial<QueueEntry>);
  let t = 0;
  const staged: PendingMatch[] = [];
  const mm = new Matchmaker({ now: () => t, stage: async (m) => { staged.push(m); } });
  mm.enqueue(entry('lo', '1v1', rated('lo', 900)));
  mm.enqueue(entry('hi', '1v1', rated('hi', 1900)));   // a 1000-point gap
  await new Promise((r) => setTimeout(r, 0));
  check('skill: a 1000-point gap does not pair on the opening band', staged.length === 0, `${staged.length}`);
  t = 6000; // the band is unbounded from here
  mm.tick();
  await new Promise((r) => setTimeout(r, 0));
  check('skill: ...and pairs once the band opens, so nobody starves', staged.length === 1, `${staged.length}`);
}
{
  // UNRATED MEANS DO NOT GATE. This is the floor the whole feature degrades to — a DB
  // outage, a dev box, a fresh act, or anyone inside their placement games.
  const { staged } = await pair([
    entry('u1', '1v1', { rating: 900, placed: false } as Partial<QueueEntry>),
    entry('u2', '1v1', { rating: 1900, placed: false } as Partial<QueueEntry>),
  ]);
  check('skill: two UNPLACED players pair regardless of the gap', staged.length === 1, `${staged.length}`);
}
{
  const { staged } = await pair([entry('n1', '1v1'), entry('n2', '1v1')]);
  check('skill: entries with no rating at all pair exactly as before', staged.length === 1, `${staged.length}`);
}
{
  // one rated + one unrated: the unrated member imposes no ceiling and is not in the
  // span, so there is nothing to gate on and the match is made
  const { staged } = await pair([
    entry('r', '1v1', { rating: 1900, placed: true } as Partial<QueueEntry>),
    entry('x', '1v1'),
  ]);
  check('skill: a rated player still pairs with an unrated one', staged.length === 1, `${staged.length}`);
}
{
  // THE TIEBREAK. Every player is in one region, so every spread is 0 and latency cannot
  // separate them — which is exactly where skill does its work.
  //
  // Getting a CHOICE in front of the anchor takes some care, and both details are
  // load-bearing. `enqueue` matches synchronously, so two compatible waiters pair the
  // instant the second arrives and a third never gets considered; and findMatch anchors
  // on the OLDEST unit, so the player doing the choosing must be the first to queue.
  //
  // So: all three are mutually out of band at t=0 (every pairwise gap exceeds 200), and
  // the clock is then advanced to widen the band to 500, at which point the anchor at
  // 1000 sees BOTH 1500 (span 500) and 1250 (span 250) at once and has to pick.
  let t = 0;
  const staged: PendingMatch[] = [];
  const mm = new Matchmaker({ now: () => t, stage: async (m) => { staged.push(m); } });
  mm.enqueue(entry('anchor', '1v1', { homeRegion: 'iad', rating: 1000, placed: true } as Partial<QueueEntry>));
  mm.enqueue(entry('far', '1v1', { homeRegion: 'iad', rating: 1500, placed: true } as Partial<QueueEntry>));
  mm.enqueue(entry('near', '1v1', { homeRegion: 'iad', rating: 1250, placed: true } as Partial<QueueEntry>));
  await new Promise((r) => setTimeout(r, 0));
  check('skill: nothing pairs while every gap is outside the opening band',
    staged.length === 0, `${staged.length}`);
  t = 3000; // band widens to SKILL_BASE + SKILL_STEP
  mm.tick();
  await new Promise((r) => setTimeout(r, 0));
  check('skill: among equal-latency candidates it takes the closest RATED one',
    namesOf(staged[0]) === 'anchor,near', namesOf(staged[0]));
}
{
  // the freshest arrival caps the group, exactly as it does for the radius
  let t = 0;
  const staged: PendingMatch[] = [];
  const mm = new Matchmaker({ now: () => t, stage: async (m) => { staged.push(m); } });
  mm.enqueue(entry('old', '1v1', { rating: 1000, placed: true } as Partial<QueueEntry>));
  t = 6000; // `old` alone would now accept anyone
  mm.enqueue(entry('new', '1v1', { rating: 1900, placed: true } as Partial<QueueEntry>));
  await new Promise((r) => setTimeout(r, 0));
  check('skill: a fresh arrival caps the group, so the wide gap still waits',
    staged.length === 0, `${staged.length}`);
}

// ---- 2v2 alliance balance ----------------------------------------------------
// `ratingSpan` gates how WIDE a match may be and says nothing about how that width is
// distributed. (1500,1450) vs (1050,1000) and (1500,1000) vs (1500,1000) have the same
// span and are not the same match, so the sides are evened up after the group is
// chosen. It never changes WHO plays, only which side they stand on.
{
  const r = (rating: number): Partial<QueueEntry> => ({ rating, placed: true } as Partial<QueueEntry>);
  const { staged } = await pair([
    entry('a', '2v2', r(1150)),
    entry('b', '2v2', r(1100)),
    entry('c', '2v2', r(1000)),
    entry('d', '2v2', r(980)),
  ]);
  const red = (staged[0]?.roster ?? []).filter((x) => x.alliance === 'red').map((x) => x.name).sort();
  const blue = (staged[0]?.roster ?? []).filter((x) => x.alliance === 'blue').map((x) => x.name).sort();
  const byName: Record<string, number> = { a: 1150, b: 1100, c: 1000, d: 980 };
  const sum = (names: string[]): number => names.reduce((n, x) => n + byName[x], 0);
  check('balance: a 2v2 is staged from four waiters', staged.length === 1, `${staged.length}`);
  check('balance: the two alliances are evened up, not left as they queued',
    Math.abs(sum(red) - sum(blue)) <= 70, `red ${red.join('+')}=${sum(red)} blue ${blue.join('+')}=${sum(blue)}`);
  check('balance: everybody who was matched is still in the match',
    [...red, ...blue].sort().join(',') === 'a,b,c,d', [...red, ...blue].join(','));
}
{
  // A PREMADE IS NEVER SPLIT by the balance pass. Keeping a party on one alliance is the
  // whole point of allianceOrder, and a balance step that ignored it would silently undo
  // the feature it runs after — a friend queue that puts the two friends on opposite sides.
  const r = (rating: number, extra: Partial<QueueEntry> = {}): Partial<QueueEntry> =>
    ({ rating, placed: true, ...extra } as Partial<QueueEntry>);
  // inside the opening team band as the premade stands (means 1125 v 1090), while the split
  // p1+s2 / p2+s1 (2230 v 2200) would be closer still
  const { staged } = await pair([
    entry('p1', '2v2', r(1150, { party: 'tok', partySize: 2 })),
    entry('p2', '2v2', r(1100, { party: 'tok', partySize: 2 })),
    entry('s1', '2v2', r(1100)),
    entry('s2', '2v2', r(1080)),
  ]);
  const al = alliancesOf(staged[0]);
  check('balance: a premade stays on ONE alliance even when splitting it would be fairer',
    !!al['p1'] && al['p1'] === al['p2'], JSON.stringify(al));
}
{
  // with anyone unrated there is no number to balance on, and the 1000 default must not
  // be mistaken for one — the pass leaves the order alone
  const { staged } = await pair([
    entry('u1', '2v2'), entry('u2', '2v2'), entry('u3', '2v2'), entry('u4', '2v2'),
  ]);
  check('balance: an unrated 2v2 is staged untouched', staged.length === 1 &&
    (staged[0]?.roster ?? []).length === 4, `${staged.length}`);
}

// ---- 2v2 is gated on the TEAMS, and balanced on everyone (2026-09-27) --------
// A 2v2 is rated alliance mean against alliance mean, so the pairing question is how even
// the best split is, not how far apart the best and worst player are.
{
  check('team band: opens at TEAM_BAND_BASE', teamBandCeiling(0, 0) === TEAM_BAND_BASE);
  check('team band: widens on the radius clock', teamBandCeiling(3000, 0) > TEAM_BAND_BASE);
  check('team band: and goes unbounded with the skill band, so nobody starves',
    teamBandCeiling(6000, 0) === Infinity);
}
{
  // (1500, 1000) against (1500, 1000) is dead even. The old span gate (500 > 200) held it for
  // six seconds; the team gate takes it at once and splits it evenly.
  const r = (rating: number): Partial<QueueEntry> => ({ rating, placed: true } as Partial<QueueEntry>);
  const { staged } = await pair([
    entry('h1', '2v2', r(1500)), entry('h2', '2v2', r(1500)),
    entry('l1', '2v2', r(1000)), entry('l2', '2v2', r(1000)),
  ]);
  const al = alliancesOf(staged[0]);
  check('team gate: a wide but EVEN four pairs at once', staged.length === 1, `${staged.length}`);
  check('team gate: ...split one high and one low a side',
    !!al['h1'] && al['h1'] !== al['h2'] && al['l1'] !== al['l2'], JSON.stringify(al));
}
{
  // a premade of two 1800s cannot be evened up by two 1000 solos: that waits for the band
  let t = 0;
  const staged: PendingMatch[] = [];
  const mm = new Matchmaker({ now: () => t, stage: async (m) => { staged.push(m); } });
  const r = (rating: number, extra: Partial<QueueEntry> = {}): Partial<QueueEntry> =>
    ({ rating, placed: true, ...extra } as Partial<QueueEntry>);
  mm.enqueue(entry('p1', '2v2', r(1800, { party: 'big', partySize: 2 })));
  mm.enqueue(entry('p2', '2v2', r(1800, { party: 'big', partySize: 2 })));
  mm.enqueue(entry('s1', '2v2', r(1000)));
  mm.enqueue(entry('s2', '2v2', r(1000)));
  await new Promise((res) => setTimeout(res, 0));
  check('team gate: a lopsided four (1800+1800 premade v 1000+1000) does not pair on the opening band',
    staged.length === 0, `${staged.length}`);
  t = 6000;
  mm.tick();
  await new Promise((res) => setTimeout(res, 0));
  check('team gate: ...and pairs once the band opens, so it can delay but never prevent',
    staged.length === 1, `${staged.length}`);
}
{
  // no numbers ⇒ no gate: two unrated players in a four still pair at once
  const r = (rating: number): Partial<QueueEntry> => ({ rating, placed: true } as Partial<QueueEntry>);
  const { staged } = await pair([
    entry('k1', '2v2', r(1800)), entry('k2', '2v2', r(1800)), entry('u1', '2v2'), entry('u2', '2v2'),
  ]);
  check('team gate: a four with unrated players is not gated', staged.length === 1, `${staged.length}`);
  const al = alliancesOf(staged[0]);
  check('balance: ...and is STILL balanced — the known players are split, the unknowns too',
    !!al['k1'] && al['k1'] !== al['k2'], JSON.stringify(al));
}
{
  // THE SEED: an unplaced 2v2 player is balanced on their placed 1v1 rating
  const seeded = (seed: number): Partial<QueueEntry> => ({ rating: 1000, placed: false, seed } as Partial<QueueEntry>);
  const placedAt = (rating: number): Partial<QueueEntry> => ({ rating, placed: true } as Partial<QueueEntry>);
  check('seed: a placed rating wins over a seed', mmNumber(entry('x', '2v2', { rating: 1300, placed: true, seed: 900 } as Partial<QueueEntry>)) === 1300);
  check('seed: an unplaced player reads their seed', mmNumber(entry('x', '2v2', seeded(1600))) === 1600);
  check('seed: nothing known reads undefined, never the 1000 default', mmNumber(entry('x', '2v2', { rating: 1000, placed: false } as Partial<QueueEntry>)) === undefined);
  const split = bestSplit([
    entry('a', '2v2', placedAt(1600)), entry('b', '2v2', seeded(1600)),
    entry('c', '2v2', placedAt(1000)), entry('d', '2v2', seeded(1000)),
  ]);
  const red = split.group.slice(0, 2).map((e) => e.id).sort().join('');
  check('seed: the split uses it — the two 1600s end up on opposite alliances',
    red === 'ac' || red === 'ad' || red === 'bc' || red === 'bd', red);
  check('seed: ...and a four known through seeds counts as known for the gate', split.known);
}
// ---- a 2v2 is balanced on the 2v2 rating, the card's number (2026-10-03) ---------
// The seed was the placed 1v1 rating (09-27), then a blend with the 1v1 board (10-02). The owner
// found the splits weird, and over BIOBUZZ Act 2's 2v2s the card predicted results better.
{
  check('seed: a placed 2v2 board is the number, with no seed', JSON.stringify(skillOf('2v2', { rating: 1320, games: 7 })) === JSON.stringify({ rating: 1320, placed: true }));
  const prov = skillOf('2v2', { rating: 1240, games: 3 });
  check('seed: three 2v2 games balance at that provisional rating', !prov.placed && prov.seed === 1240, JSON.stringify(prov));
  check('seed: no 2v2 game yet is no number (1000 in the split, no gate), whatever the 1v1 board says',
    skillOf('2v2', { rating: 1000, games: 0 }).seed === undefined);
  check('seed: a 0-game row a behaviour charge made still reads its rating', skillOf('2v2', { rating: 950, games: 0 }).rating === 950);
  check('seed: a 1v1 entry never takes a seed', skillOf('1v1', { rating: 1180, games: 2 }).seed === undefined);
  // THE REPORTED CASE: four straight 2v2 losses, card 1000 → 763, with a 1190 1v1 board. The
  // balancer must see 763, as the card does, not ~1000.
  const loser = entry('z', '2v2', skillOf('2v2', { rating: 763, games: 4 }) as Partial<QueueEntry>);
  check('seed: four 2v2 losses balance at the card’s 763', mmNumber(loser) === 763, String(mmNumber(loser)));
}
{
  // THE REPORTED MATCH: four players with three 2v2 games each and no 1v1 placement. Before,
  // all four read 1000, nothing moved, and red was 1240+1180 against 900+880.
  const prov: Record<string, number> = { a: 1240, b: 1180, c: 900, d: 880 };
  const staged: PendingMatch[] = [];
  const mm = new Matchmaker({
    now: () => 0,
    stage: async (m) => { staged.push(m); },
    rating: async (userId) => skillOf('2v2', { rating: prov[userId.slice(2)], games: 3 }),
  });
  for (const id of Object.keys(prov)) mm.enqueue(entry(id, '2v2'));
  await new Promise((res) => setTimeout(res, 0));
  await new Promise((res) => setTimeout(res, 0));
  const al = alliancesOf(staged[0]);
  const sum = (a: string): number => Object.keys(prov).filter((x) => al[x] === a).reduce((n, x) => n + prov[x], 0);
  check('provisional: four unplaced 2v2 players pair at once', staged.length === 1, `${staged.length}`);
  check('provisional: ...with the two strongest on opposite alliances', !!al['a'] && al['a'] !== al['b'], JSON.stringify(al));
  check('provisional: ...and the alliance sums within 70', Math.abs(sum('red') - sum('blue')) <= 70,
    `red ${sum('red')} blue ${sum('blue')}`);
}
{
  // a provisional four that cannot be evened up is now gated like a placed one
  let t = 0;
  const staged: PendingMatch[] = [];
  const prov: Record<string, number> = { p1: 1500, p2: 1450, s1: 1000, s2: 980 };
  const mm = new Matchmaker({
    now: () => t,
    stage: async (m) => { staged.push(m); },
    rating: async (userId) => skillOf('2v2', { rating: prov[userId.slice(2)], games: 2 }),
  });
  mm.enqueue(entry('p1', '2v2', { party: 'pp', partySize: 2 }));
  mm.enqueue(entry('p2', '2v2', { party: 'pp', partySize: 2 }));
  mm.enqueue(entry('s1', '2v2'));
  mm.enqueue(entry('s2', '2v2'));
  await new Promise((res) => setTimeout(res, 0));
  await new Promise((res) => setTimeout(res, 0));
  check('provisional: a lopsided premade four waits on the opening band', staged.length === 0, `${staged.length}`);
  t = 6000;
  mm.tick();
  await new Promise((res) => setTimeout(res, 0));
  check('provisional: ...and still pairs once the band opens', staged.length === 1, `${staged.length}`);
}
{
  // THE FILL DRAWS TOGETHER BY THE SAME NUMBERS THE SPLIT USES. Five seeded players, one low.
  // The old fill only saw PLACED ratings, so every span read 0 and it went FIFO: 1500, 1000,
  // 1490, 1480, which no split can even up, waited out the band and was staged at 6 s as
  // 1500+1000 against 1490+1480. The four highs are a dead-even match and pair at once.
  const seeded = (seed: number): Partial<QueueEntry> => ({ rating: 1000, placed: false, seed } as Partial<QueueEntry>);
  const { staged } = await pair([
    entry('A', '2v2', seeded(1500)),
    entry('low', '2v2', seeded(1000)),
    entry('C', '2v2', seeded(1490)),
    entry('D', '2v2', seeded(1480)),
    entry('E', '2v2', seeded(1470)),
  ]);
  check('fill: a 2v2 fill draws the four closest seeded players together at once',
    staged.length === 1 && namesOf(staged[0]) === 'A,C,D,E', `${staged.length} ${namesOf(staged[0])}`);
}
{
  // THE SEED IS STAMPED BY THE SERVER, like the rating
  const staged: PendingMatch[] = [];
  const mm = new Matchmaker({
    now: () => 0,
    stage: async (m) => { staged.push(m); },
    rating: async (userId) => ({ rating: 1000, placed: false, seed: userId.endsWith('hi') ? 1700 : 1100 }),
  });
  for (const id of ['s-hi', 't-hi', 's-lo', 't-lo']) mm.enqueue(entry(id, '2v2', { userId: `u-${id}` }));
  await new Promise((res) => setTimeout(res, 0));
  await new Promise((res) => setTimeout(res, 0));
  const al = alliancesOf(staged[0]);
  check('seed: a stamped seed balances a real pairing', staged.length === 1 && al['s-hi'] !== al['t-hi'],
    JSON.stringify(al));
}
{
  // THE RATING WAIT. An entry whose read is still in flight sits out, then pairs unrated.
  let t = 0;
  const staged: PendingMatch[] = [];
  const mm = new Matchmaker({
    now: () => t,
    stage: async (m) => { staged.push(m); },
    rating: () => new Promise(() => {}), // a database that never answers
  });
  mm.enqueue(entry('w1', '1v1', { userId: 'u-w1' }));
  mm.enqueue(entry('w2', '1v1', { userId: 'u-w2' }));
  await new Promise((res) => setTimeout(res, 0));
  check('rating wait: nobody pairs while their rating read is in flight', staged.length === 0, `${staged.length}`);
  t = RATING_WAIT_MS;
  mm.tick();
  await new Promise((res) => setTimeout(res, 0));
  check('rating wait: ...and a read that never lands costs RATING_WAIT_MS, not the match',
    staged.length === 1, `${staged.length}`);
}
{
  // PREMADE AGAINST PREMADE. Every rating read hangs, so the whole queue sits out until
  // RATING_WAIT_MS and then comes onto the table AT ONCE: the premade anchor has two solos
  // and another premade to choose from.
  let t = 0;
  const staged: PendingMatch[] = [];
  const mm = new Matchmaker({
    now: () => t,
    stage: async (m) => { staged.push(m); },
    rating: () => new Promise(() => {}),
  });
  mm.enqueue(entry('P1', '2v2', { party: 'pa', partySize: 2 }));
  mm.enqueue(entry('P2', '2v2', { party: 'pa', partySize: 2 }));
  mm.enqueue(entry('s1', '2v2'));
  mm.enqueue(entry('s2', '2v2'));
  mm.enqueue(entry('Q1', '2v2', { party: 'qa', partySize: 2 }));
  mm.enqueue(entry('Q2', '2v2', { party: 'qa', partySize: 2 }));
  await new Promise((res) => setTimeout(res, 0));
  t = RATING_WAIT_MS;
  mm.tick();
  await new Promise((res) => setTimeout(res, 0));
  check('premade v premade: a premade anchor takes the other premade over two solos',
    namesOf(staged[0]) === 'P1,P2,Q1,Q2', namesOf(staged[0]));
  const al = alliancesOf(staged[0]);
  check('premade v premade: ...one premade a side', al['P1'] === al['P2'] && al['Q1'] === al['Q2'] && al['P1'] !== al['Q1'],
    JSON.stringify(al));
  check('premade v premade: the staged roster carries each premade’s token for the rating update',
    (staged[0]?.roster ?? []).every((r) => r.party === (r.name.startsWith('P') ? 'pa' : 'qa')),
    (staged[0]?.roster ?? []).map((r) => `${r.name}:${r.party}`).join(','));
}
{
  const { staged } = await pair([entry('solo1', '1v1'), entry('solo2', '1v1')]);
  check('roster: a solo queuer stages with no party token', (staged[0]?.roster ?? []).every((r) => r.party === undefined));
}

// ---- WHICH PHYSICS A STAGED ROOM RUNS ON -----------------------------------
//
// Ranked is one population per game, so every staged match of a game must run the same solve.
// The failure mode is SILENT in exactly the way this whole file exists for: a leaderboard fed
// by two different solves looks like a leaderboard, and nothing on screen says otherwise.
//
// `stagedPhysics` is asserted as the RULE (off the game module's own `physicsOptions`) and
// then again through a real pairing, because the rule being right and the staging call site
// reading it are two different things — `assign` builds the roster entries and the
// `PendingMatch` separately, and the host recovers the value from the roster jsonb.
{
  check('physics: a BIOBUZZ pairing stages a 3D room', Matchmaker.stagedPhysics('biobuzz') === '3d',
    Matchmaker.stagedPhysics('biobuzz'));
  check('physics: DECODE stages 2D — it has no 3D solve to offer',
    Matchmaker.stagedPhysics('decode') === '2d', Matchmaker.stagedPhysics('decode'));
  check('physics: Chain Reaction stages 2D, same reason',
    Matchmaker.stagedPhysics('chain') === '2d', Matchmaker.stagedPhysics('chain'));
  check('physics: an ABSENT game stages 2D (an old client that advertises none is a DECODE queuer)',
    Matchmaker.stagedPhysics(undefined) === '2d', Matchmaker.stagedPhysics(undefined));
}
{
  const { staged } = await pair([
    entry('bb1', '1v1', { game: 'biobuzz' }),
    entry('bb2', '1v1', { game: 'biobuzz' }),
  ]);
  const m = staged[0];
  check('physics: a staged BIOBUZZ match carries physics on the PendingMatch', m?.physics === '3d',
    `physics=${m?.physics}`);
  // the host recovers it from the roster jsonb (`takePendingMatch`), so it is not enough for
  // the top-level field to be right — every entry has to carry it too, or a claimed row comes
  // back as '2d' and the host builds the wrong world from a correctly-staged pairing
  check('physics: ...and every roster entry carries it, which is what survives the DB round-trip',
    (m?.roster ?? []).length === 2 && (m?.roster ?? []).every((r) => r.physics === '3d'),
    (m?.roster ?? []).map((r) => String(r.physics)).join(','));
  check('physics: the staged match still names its game', m?.game === 'biobuzz', `game=${m?.game}`);
}
{
  // DECODE and Chain Reaction are UNTOUCHED, and that is the half worth checking: this
  // change reaches every staged room on the server, and the two games that have played every
  // ranked match to date must come out of it exactly as they went in.
  const dec = await pair([entry('d1', '1v1'), entry('d2', '1v1')]);
  check('physics: a DECODE pairing stages 2D', dec.staged[0]?.physics === '2d',
    `physics=${dec.staged[0]?.physics}`);
  check('physics: ...and its roster entries do too',
    (dec.staged[0]?.roster ?? []).every((r) => r.physics === '2d'),
    (dec.staged[0]?.roster ?? []).map((r) => String(r.physics)).join(','));
  const cr = await pair([entry('c1', '1v1', { game: 'chain' }), entry('c2', '1v1', { game: 'chain' })]);
  check('physics: a Chain Reaction pairing stages 2D', cr.staged[0]?.physics === '2d',
    `physics=${cr.staged[0]?.physics}`);
}
{
  // THE BUCKET IS UNCHANGED BY ANY OF THIS. A BIOBUZZ queuer and a DECODE queuer were never
  // pairable (`bucketKey` splits on game) and they must not become pairable now that the two
  // stage different physics — which would be the worst version of this bug, since the room
  // would be built once, on one solve, for two clients expecting different ones.
  const { staged } = await pair([entry('x1', '1v1', { game: 'biobuzz' }), entry('x2', '1v1')]);
  check('physics: a BIOBUZZ queuer and a DECODE queuer still never pair', staged.length === 0,
    `${staged.length} staged`);
}

{
  // THE HOST PICK TAKES A BOUNDED accessMs. `server/index.ts` passes every queue entry's
  // reported access latency through `coerceAccessMs`; unbounded, a player reporting 1e6 made
  // every other member's latency irrelevant and pinned the host to their own region, and a
  // string turned the estimate into concatenation.
  const liar = bestHost([
    { homeRegion: 'syd', accessMs: 1e6 },
    { homeRegion: 'iad', accessMs: 20 },
  ]);
  check('host pick: an UNBOUNDED accessMs pins the host to the liar (the bug, measured)', liar.hostRegion === 'syd');
  const bounded = bestHost([
    { homeRegion: 'syd', accessMs: coerceAccessMs(1e6) },
    { homeRegion: 'iad', accessMs: 20 },
  ]);
  check('host pick: a coerced accessMs is capped at ACCESS_MS_MAX', coerceAccessMs(1e6) === ACCESS_MS_MAX);
  check('host pick: ...so the worst estimated ping stays a real number of ms', bounded.cost < 1000 && Number.isFinite(bounded.cost), String(bounded.cost));
  const junk = bestHost([
    { homeRegion: 'syd', accessMs: coerceAccessMs('fast' as unknown) },
    { homeRegion: 'iad', accessMs: 20 },
  ]);
  check('host pick: a non-number accessMs reads 0, never string arithmetic', typeof junk.cost === 'number' && Number.isFinite(junk.cost));
}

{
  // I1 (merge audit DB-03 / SECURITY-05). THE HOSTED MODERATION BUDGET HAS TWO POOLS. A public,
  // unauthenticated probe (`GET /api/username-available`) may spend only 60 of the 300 calls a
  // minute, so it can never exhaust what a real name claim draws from; and a claim that meets a
  // spent pool is REFUSED (`budget: true`), not passed unchecked. A provider failure stays plain
  // fail-open. A stub provider stands in for the network. `server/moderation.ts` reads its env at
  // load, and `matchmaking` has already loaded one copy without a key, so each scenario imports a
  // fresh copy by query string.
  type Mod = typeof import('../server/moderation');
  const BAD = new Set(['flaggedclaim', 'flaggedprobe']);
  let calls = 0;
  let broken = false;
  const realFetch = globalThis.fetch;
  const realWarn = console.warn;
  const realNow = Date.now;
  let clock = 1_000_000_000_000;
  (globalThis as { fetch: unknown }).fetch = async (_u: unknown, init: { body: string }) => {
    calls++;
    if (broken) throw new Error('provider down');
    const input = (JSON.parse(init.body) as { input: string }).input;
    return { ok: true, json: async () => ({ results: [{ flagged: BAD.has(input), category_scores: { hate: /^hate/.test(input) ? 0.33 : 0.1, sexual: 0.9 } }] }) };
  };
  console.warn = () => {};
  Date.now = () => clock;
  const prevKey = process.env.MODERATION_API_KEY;
  const prevMax = process.env.MODERATION_MAX_PER_MINUTE;
  process.env.MODERATION_API_KEY = 'test-key';
  delete process.env.MODERATION_MAX_PER_MINUTE;
  const fresh = (tag: string): Promise<Mod> => import(`../server/moderation.ts?${tag}` as string) as Promise<Mod>;
  try {
    const m = await fresh('i1-flood');
    check('I1: the stub moderation is on, 300 a minute, probes capped at 60', m.moderationEnabled && m.MODERATION_BUDGET_PER_MIN === 300 && m.MODERATION_PROBE_PER_MIN === 60);

    // 301 distinct probe names (what a curl loop does): the provider sees 60, the rest pass unchecked
    let probeOver = 0;
    for (let i = 0; i < 301; i++) {
      const r = await m.moderateName(`probename${i}`, { probe: true });
      if (r.allowed !== true) probeOver++;
      if (i >= 60 && (r.checked !== false || r.allowed !== true)) probeOver++;
    }
    check('I1: 301 probes cost the provider 60 calls and never refuse a name', calls === 60 && probeOver === 0, `calls=${calls}`);

    // the claim pool is untouched: a flagged name is still REFUSED, with the flood in progress
    const flagged = await m.moderateName('flaggedclaim');
    check('I1: after the flood a flagged name is still refused by a claim', flagged.allowed === false && flagged.checked === true && flagged.budget === undefined);
    // 240 more claims fit in the minute (60 probes + 1 flagged above + 239 = 300)
    let claimed = 0;
    for (let i = 0; i < 239; i++) if ((await m.moderateName(`claimname${i}`)).checked === true) claimed++;
    check('I1: at least 240 of the 300 were left for claims (the whole rest of the pool)', claimed === 239 && calls === 300, `claimed=${claimed} calls=${calls}`);

    // pool spent: a claim is told so, and a flagged name is NOT silently allowed as a plain pass
    const spent = await m.moderateName('flaggedclaim2');
    check('I1: a claim on a spent pool reports budget:true (allowed, unchecked) so the route can refuse', spent.allowed === true && spent.checked === false && spent.budget === true);
    check('I1: ...and made no provider call', calls === 300);
    const probeSpent = await m.moderateName('probeafter', { probe: true });
    check('I1: a probe on a spent pool is answered unchecked, no call', probeSpent.checked === false && calls === 300);
    check('I1: a CACHED name needs no budget, spent or not', (await m.moderateName('claimname0')).checked === true);

    // the minute rolls: the pool refills and the same flagged name is refused again
    clock += 61_000;
    BAD.add('flaggedclaim2');
    const back = await m.moderateName('flaggedclaim2');
    check('I1: the next minute checks claims again and refuses the flagged name', back.allowed === false && back.checked === true && back.budget === undefined);

    // match-end writes stay fail-open: scrubName on a spent pool returns the name unchanged
    const m2 = await fresh('i1-scrub');
    clock += 61_000;
    for (let i = 0; i < 300; i++) await m2.moderateName(`spend${i}`);
    check('I1: scrubName on a spent pool keeps the name (match-end writes stay fail-open)', (await m2.scrubName('flaggedprobe', 'Player')) === 'flaggedprobe');

    // a provider FAILURE is plain fail-open, never `budget`
    const m3 = await fresh('i1-down');
    broken = true;
    const down = await m3.moderateName('provider down name');
    check('I1: a provider failure is allowed and unchecked, NOT flagged as budget', down.allowed === true && down.checked === false && down.budget === undefined);
    broken = false;

    // the provider's own flag misses a one-word name: a hate score of 0.25 refuses, no other category does
    const hate = await m3.moderateName('hateful one');
    const other = await m3.moderateName('ordinary one');
    check('names: an unflagged name with a high hate score is refused, a high score elsewhere is not', !hate.allowed && hate.checked && other.allowed && other.checked);

    // probe on a pool someone else already spent leaves the probe counter alone (no throw, no call)
    const m4 = await fresh('i1-take');
    clock += 61_000;
    let took = 0;
    for (let i = 0; i < 70; i++) if (m4.takeProviderBudget(clock, true)) took++;
    check('I1: takeProviderBudget gives a probe 60 and the shared pool keeps 240', took === 60 && m4.takeProviderBudget(clock) === true);
    let rest = 1;
    for (let i = 0; i < 300; i++) if (m4.takeProviderBudget(clock)) rest++;
    check('I1: ...exactly 240 non-probe takes in all', rest === 240, String(rest));
    check('I1: ...and it refills after a minute, probes included', m4.takeProviderBudget(clock + 60_000, true));
  } finally {
    (globalThis as { fetch: unknown }).fetch = realFetch;
    console.warn = realWarn;
    Date.now = realNow;
    if (prevKey === undefined) delete process.env.MODERATION_API_KEY;
    else process.env.MODERATION_API_KEY = prevKey;
    if (prevMax !== undefined) process.env.MODERATION_MAX_PER_MINUTE = prevMax;
  }

  // the doors, pinned in source: the public probe is a probe, every persistent claim refuses on `budget`
  const api = readFileSync('server/api.ts', 'utf8').replace(/\r\n/g, '\n');
  const comps = readFileSync('server/competitions.ts', 'utf8').replace(/\r\n/g, '\n');
  check('I1: /api/username-available is the ONLY probe', /moderateName\(username, \{ probe: true \}\)/.test(api) && (api.match(/probe: true/g) ?? []).length === 1);
  check(
    'I1: the handle and username claims answer 400 with NAME_CHECK_BUSY on budget',
    (api.match(/if \(nameCheck\.budget\) return json\(400, \{ error: NAME_CHECK_BUSY \}\), true;/g) ?? []).length === 2,
  );
  check('I1: competition public text refuses on budget too', /if \(r\.budget\) refuse\(400, NAME_CHECK_BUSY\);/.test(comps));
  check('I1: the refusal is a sentence with a next step', m_busy() === 'Couldn’t check that name right now. Try again in a minute.');
  function m_busy(): string {
    return (readFileSync('server/moderation.ts', 'utf8').replace(/\r\n/g, '\n').match(/NAME_CHECK_BUSY = '([^']*)'/) ?? [])[1] ?? '';
  }
}

{
  // I2, I3, I4, I6, I8 (merge audit server hardening), pinned in source: each is a door or a sentence
  // that cannot be driven without a database and a token.
  const rd = (f: string): string => readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
  const api = rd('server/api.ts');
  // `finish` is the write now, and it answers to POST only, which the closed-site door covers
  const link = api.slice(api.indexOf("if (action === 'finish') {"), api.indexOf('// ---- per-account settings'));
  const callback = link.slice(link.indexOf('// ---- callback ----'));
  check('I2: the account-link callback (a GET the closed-site door skips) writes nothing; `finish`, which writes, is a POST',
    callback.length > 0 && !/exchangeForId|linkProvider|ensureProfile/.test(callback) && /if \(req\.method !== 'POST'\) return json\(405/.test(link));
  check('link: `finish` refuses every account but the one that started, before the code is spent',
    link.indexOf('if (who.userId !== user.userId) {') > 0 && link.indexOf('if (who.userId !== user.userId) {') < link.indexOf('await exchangeForId('));
  check('I2: the account page words link=closed', /p === 'closed'/.test(rd('src/ui/LinkedAccounts.tsx')));
  check('I3: ?season= is refused outside int4 (400), not passed to Postgres (500)',
    /sn < 0 \|\| sn > 2147483647\) return json\(400, \{ error: 'bad season' \}\)/.test(api));
  check('I4: the Ko-fi token is compared as sha256 digests with timingSafeEqual, and never with !==',
    /timingSafeEqual\(sha\(payload\.verification_token\), sha\(secret\)\)/.test(api) && !/verification_token !== secret/.test(api) && /import \{ createHash, timingSafeEqual \} from 'node:crypto'/.test(api));
  check('I6: no comment claims a stored seed reproduces a draw', !/stored seed reproduces/.test(rd('src/competition/schedule.ts')) && /SEED is\n \* not stored/.test(rd('src/competition/schedule.ts')));
  check('I8: the auth log line does not name the alpha branch', !/alpha branch/.test(rd('server/auth.ts')));
}

// ---- linking GitHub and Discord -------------------------------------------
{
  // the client secrets are what two machines share; nothing else about them is
  process.env.GITHUB_OAUTH_CLIENT_ID = 'id';
  process.env.GITHUB_OAUTH_CLIENT_SECRET = 'github-secret';
  process.env.DISCORD_OAUTH_CLIENT_ID = 'id';
  process.env.DISCORD_OAUTH_CLIENT_SECRET = 'discord-secret';
  // a query makes each import its own instance of the module, as two processes would have
  const load = (n: number): Promise<typeof import('../server/oauthLink')> => import(`../server/oauthLink.ts?machine=${n}`);
  const [here, there] = [await load(1), await load(2)];
  const now = 1_800_000_000_000;
  const state = here.makeState('github', 'user-a', now);
  check('link: a link started on one machine is read on another', here !== there && there.readState(state, now + 60_000)?.userId === 'user-a');
  check('link: ...for ten minutes and no longer', there.readState(state, now + 11 * 60_000) === null);
  const [, ...rest] = state.split('.');
  check('link: a state belongs to one provider', there.readState(['discord', ...rest].join('.'), now) === null);
  check('link: a changed account is refused', there.readState(state.replace(rest[0], Buffer.from('user-b').toString('base64url')), now) === null);
  delete process.env.GITHUB_OAUTH_CLIENT_SECRET;
  check('link: a provider with no client secret reads no state at all', there.readState(here.makeState('github', 'user-a', now), now) === null);

  // the page takes the code out of the address in its first script, before any other can run
  const html = readFileSync('index.html', 'utf8');
  const first = /<script>([\s\S]*?)<\/script>/.exec(html);
  const run = (hash: string): { win: { __dsimLink?: unknown }; url: string | null } => {
    const win: { __dsimLink?: unknown } = {};
    let url: string | null = null;
    const history = { state: null, replaceState: (_s: unknown, _t: string, u: string) => (url = u) };
    if (first && /__dsimLink/.test(first[1])) new Function('window', 'location', 'history', first[1])(win, { hash, pathname: '/account' }, history);
    return { win, url };
  };
  check('link: the first script on the page is the one that reads the return', !!first && html.search(/<script[\s>]/) === first.index && /__dsimLink/.test(first[1]));
  const back = run('#link=github&code=c1&state=s1');
  check('link: the code and state leave the address and are kept for the page', back.url === '/account' && JSON.stringify(back.win.__dsimLink) === '{"provider":"github","code":"c1","state":"s1"}');
  check('link: a finished GitHub link reads the rewards again, so the star reward is offered on this page and not the next visit',
    /setJustLinked\(back\.provider === 'github'\)/.test(readFileSync('src/ui/LinkedAccounts.tsx', 'utf8')) && /if \(justLinked && userId\) void loadRewards\(userId\);/.test(readFileSync('src/ui/LinkedAccounts.tsx', 'utf8')));
  check('link: every other address is left alone', run('#tab=users&user=1').url === null && run('').url === null);
}

// ---- report ----------------------------------------------------------------
if (failures.length) {
  console.error(`\n✗ matchmaker: ${failures.length} failed, ${passed} passed\n`);
  for (const f of failures) console.error(`  ✗ ${f}`);
  process.exit(1);
}
console.log(`✓ matchmaker: ${passed} checks passed`);

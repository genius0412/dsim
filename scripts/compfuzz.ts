/**
 * RANDOM COMPETITIONS, PLAYED TO THE END — `npx tsx scripts/compfuzz.ts [events] [seed]`.
 *
 * Each event is a random shape (1v1, 2v2, duos; every qualification kind; both brackets) run through
 * the real routes and the real runner on PGlite, while players withdraw, are disqualified, removed or
 * reinstated, delete their accounts, never come, come and do not press Ready, or lose their room at
 * every stage, and the server goes down or a driver joins while the runner decides. Every one has to
 * complete, or be refused at the start with a sentence, and nobody who came may lose to somebody who
 * did not. `npm run dbtest` plays a few; `npm run compfuzz` plays 300, after changing how a match is
 * called or settled.
 */
import { pathToFileURL } from 'node:url';
import { mulberry32 } from '../src/competition/rng';

type Row = Record<string, unknown>;
type Query = (text: string, params?: unknown[]) => Promise<{ rows: unknown[] }>;
type Who = { userId: string; handle: string; emailVerified: boolean | null };

export interface FuzzResult {
  events: number;
  /** the event ended, with a champion still in the competition */
  champion: number;
  /** ended with no champion, because everyone in the final had left */
  nobody: number;
  /** refused at the start, in a sentence: too few players came */
  neverStarted: number;
  /** referee decisions asked for (only under "The referee decides") */
  referee: number;
  mostMatches: number;
  /** what went wrong, one line each: a stuck event, a player in two matches, a champion who had left */
  bad: string[];
}

const PASSES = 150;

/** leaves the pool on its own wrapper of `query`: a caller that goes on sets its own again */
export async function fuzzCompetitions(query: Query, events: number, seed: number): Promise<FuzzResult> {
  /** a called match somebody joins just before the runner writes to it */
  let landing: number | null = null;
  const pooled: Query = async (text, params) => {
    if (landing !== null && /update competition_matches\s+set status = '(?:void|done|scheduled)'/.test(text)) {
      await query('update competition_matches set claimed_at = now() where id = $1', [landing]);
      landing = null;
    }
    return query(text, params);
  };
  const { setPoolForTests } = await import('../server/db/pool');
  setPoolForTests({ query: pooled, connect: async () => ({ query: pooled, release: () => {} }) } as unknown as Parameters<typeof setPoolForTests>[0]);
  const C = await import('../server/competitions');
  const cdb = await import('../server/db/competitions');
  const repo = await import('../server/db/repo');
  const out: FuzzResult = { events: 0, champion: 0, nobody: 0, neverStarted: 0, referee: 0, mostMatches: 0, bad: [] };
  const person = async (id: string): Promise<Who> => {
    await repo.ensureProfile(id, id.toUpperCase());
    await repo.setUsername(id, id);
    return { userId: id, handle: id, emailVerified: null };
  };

  for (let k = 0; k < events; k++) {
    const tagOf = `z${seed}x${k}`;
    // an organizer runs three unfinished events at most, and these all finish or are cancelled
    const org = await person(`${tagOf}org`);
    const r = mulberry32(seed * 1000 + k);
    const pick = <X>(a: readonly X[]): X => a[Math.floor(r() * a.length)];
    const [format, teamMode] = pick([['1v1', 'solo'], ['2v2', 'solo'], ['2v2', 'duo']] as const);
    const per = format === '2v2' && teamMode === 'solo' ? 2 : 1;
    const kind = pick(per === 2 ? ['balanced', 'none'] : ['balanced', 'swiss', 'roundRobin', 'none', 'swiss']);
    const n = per * 2 + Math.floor(r() * 7);
    const sizes = [8, 4, 2].filter((a) => a * per <= n);
    const noShow = k % 2 ? 'hold' : 'forfeit';
    const comp = await C.competitionTestApi.create(org, {
      name: `Fuzz ${tagOf}`, game: 'decode', format, teamMode, capacity: 16,
      settings: {
        checkIn: false,
        quals: { kind, matchesPerEntry: kind === 'roundRobin' ? 1 : 1 + Math.floor(r() * 3), minGap: 0 },
        playoffs: { enabled: r() < 0.85, alliances: pick(sizes), format: pick(['single', 'double']), bestOf: pick([1, 3]), finalsBestOf: pick([1, 3]), selection: pick(['captains', 'serpentine']) },
        run: { autoCall: true, noShow, joinGraceSec: 60, maxConcurrent: 1 + Math.floor(r() * 4), restSec: 0 },
      },
    });
    const { slug, id } = comp;
    const post = async (action: string, who: Who, body: Row = {}): Promise<{ ok: boolean; error?: string }> => {
      try {
        return await C.competitionTestApi.post(slug, action, who, body);
      } catch (e) {
        out.bad.push(`${tagOf}: ${action} threw: ${e instanceof Error ? e.message : String(e)}`);
        return { ok: false, error: 'threw' };
      }
    };
    const get = async () => (await cdb.getCompetition({ id }))!;
    const entries = () => cdb.listEntries(id);
    const matches = () => cdb.listMatches(id);
    const people = new Map<string, Who>();
    await post('status', org, { to: 'published' });
    for (let i = 0; i < n; i++) {
      const w = await person(`${tagOf}p${i}`);
      people.set(w.userId, w);
      if (teamMode === 'duo') {
        const mate = await person(`${tagOf}q${i}`);
        await post('register', w, { partner: `@${mate.userId}` });
        await post('partner', mate, { accept: true });
      } else await post('register', w);
    }

    const leave = pick([0, 0.02, 0.08, 0.2]);
    const absent = pick([0.02, 0.15, 0.5]);
    const crash = pick([0, 0, 0.1]);
    const ghost = new Set([...people.keys()].filter(() => r() < pick([0, 0.2, 0.5])));
    const shuffle = async (): Promise<void> => {
      for (const e of await entries()) {
        if (e.status === 'registered' && r() < leave) {
          const how = r();
          if (how < 0.45 && e.userId) await post('withdraw', people.get(e.userId)!);
          else if (how < 0.95) await post('entries', org, { action: pick(['disqualify', 'remove']), entry: e.id });
          else await query('update competition_entries set user_id = null where id = $1', [e.id]);
        } else if ((e.status === 'withdrawn' || e.status === 'disqualified') && r() < 0.03) await post('entries', org, { action: 'reinstate', entry: e.id });
      }
    };
    const playable = (es: Awaited<ReturnType<typeof entries>>) => new Set(es.filter((e) => e.status === 'registered' && (e.userId || e.partnerId)).map((e) => e.id));

    let end = '';
    if (kind === 'balanced' || kind === 'roundRobin') await post('schedule', org, { action: 'draw' });
    await shuffle();
    for (let i = 0; i < 4 && !end; i++) {
      const s = await post('status', org, { to: kind === 'none' ? 'selection' : 'qualification' });
      if (s.ok) break;
      if (/Draw it again/.test(s.error!)) await post('schedule', org, { action: 'draw' });
      else if (/fewer playoff alliances/.test(s.error!)) await post('update', org, { settings: { playoffs: { ...(comp.settings as { playoffs: Row }).playoffs, alliances: 2 } } });
      if (i === 3) end = `not started: ${s.error}`;
    }

    let refused = 0;
    for (let i = 0; i < PASSES && !end; i++) {
      let c = await get();
      if (c.status === 'completed') break;
      await shuffle();
      if (c.status === 'selection') {
        for (let j = 0; j < 40; j++) {
          const d = (await C.competitionTestApi.detail(slug, org))!;
          if (!d.selection || d.selection.turn === null || !d.selection.available.length) break;
          const entry = pick(d.selection.available);
          if (!playable(await entries()).has(entry)) out.bad.push(`${tagOf}: an entry that left was offered as a pick`);
          await post('pick', org, { entry, ...(r() < 0.1 ? { decline: true } : {}) });
          if (r() < 0.05) await post('selection', org, { action: 'undo' });
          await shuffle();
        }
        const p = await post('status', org, { to: 'playoffs' });
        if (!p.ok && ++refused > 8) end = `stuck: selection can’t end: ${p.error}`;
        continue;
      }
      Object.assign(C._test.runnerUp, { last: Date.now(), since: 0 });
      await C.runnerPass();
      // ---- the called matches: played, failed or lost
      const called = (await matches()).filter((m) => m.status === 'called');
      const byId = new Map((await entries()).map((e) => [e.id, e]));
      const usersIn = (m: (typeof called)[number]): string[] =>
        [...m.red, ...m.blue].map((x) => byId.get(x.entry)).flatMap((e) => (e ? [e.userId, e.partnerId].filter((u): u is string => !!u) : []));
      const all = called.flatMap(usersIn);
      if (new Set(all).size !== all.length) out.bad.push(`${tagOf}: a player is in two called matches`);
      for (const m of called) {
        const users = usersIn(m);
        const missing = users.filter((u) => ghost.has(u));
        const x = missing.length ? 0 : r();
        const odd = r();
        if (odd < 0.06) {
          // the call ran out: while the server was down, or as a driver joins
          const joins = odd < 0.03;
          await query("update competition_matches set called_at = now() - interval '10 minutes' where id = $1", [m.id]);
          Object.assign(C._test.runnerUp, { last: Date.now(), since: joins ? 0 : Date.now() });
          if (joins) landing = m.id;
          await C.runnerPass();
          landing = null;
          const now = await cdb.getMatch(m.id);
          if (joins ? now?.status !== 'called' || now.attempt !== m.attempt : m.attempt < 3 && ((now?.status === 'void') || now?.status === 'done') && [m.red, m.blue].every((s) => s.some((e) => playable([...byId.values()]).has(e.entry)))) {
            out.bad.push(`${tagOf}: a match ${joins ? 'a driver joined' : 'the server was down for'} was decided (${now?.status})`);
          }
        } else if (x < absent) {
          // a room somebody joined reports who did not come; without one the runner finds the call out of time
          if (!m.claimedAt && (missing.length === users.length || r() < 0.3)) await query("update competition_matches set called_at = now() - interval '10 minutes' where id = $1", [m.id]);
          else {
            const late = missing.length ? missing : users.filter(() => r() < 0.6);
            const tag = { id, slug, name: c.name, game: c.game, matchId: m.id, label: 'M', attempt: m.attempt } as Parameters<typeof C.competitionCallFailed>[0];
            const idle = users.filter((u) => !late.includes(u) && r() < 0.5);
            await C.competitionCallFailed(tag, [...idle.map((userId) => ({ userId, kind: 'unready' })), ...late.map((userId) => ({ userId, kind: pick(['noshow', 'bail']) }))]);
            const w = (await cdb.getMatch(m.id))?.result?.winner;
            const came = (side: typeof m.red): string[] => usersIn({ ...m, red: side, blue: [] }).filter((u) => !late.includes(u));
            const here = playable([...byId.values()]);
            const still = (side: typeof m.red) => side.filter((s) => here.has(s.entry));
            if (w === 'red' || w === 'blue') {
              const lost = still(w === 'red' ? m.blue : m.red);
              if (came(lost).length && !came(still(m[w])).length) out.bad.push(`${tagOf}: drivers who came lost to an alliance that did not`);
              if (lost.length && came(lost).length === usersIn({ ...m, red: lost, blue: [] }).length) out.bad.push(`${tagOf}: an alliance that was all there lost by forfeit`);
            }
          }
        } else if (x < absent + crash) {
          await query("update competition_matches set called_at = now() - interval '30 minutes', claimed_at = now() - interval '30 minutes' where id = $1", [m.id]);
        } else {
          const red = Math.floor(r() * 50);
          const blue = r() < 0.05 ? red : Math.floor(r() * 50);
          const winner = red > blue ? 'red' : blue > red ? 'blue' : 'tie';
          await cdb.writeResult(m.id, { red, blue, redFoul: 0, blueFoul: 0, winner, source: 'played' }, { attempt: m.attempt, fromStatus: ['called'] });
          // sometimes the server restarts between the result and what follows from it
          if (r() > 0.1) await C.afterResult(id);
        }
      }
      // ---- the organizer, and the referee where one is asked for
      c = await get();
      const ms = await matches();
      out.mostMatches = Math.max(out.mostMatches, ms.length);
      const open = ms.filter((m) => m.status === 'scheduled' || m.status === 'called');
      if (c.status === 'qualification' && !open.length) {
        const swissLeft = kind === 'swiss' && Math.max(0, ...ms.map((m) => m.round)) < ((c.settings as { quals: { matchesPerEntry: number } }).quals.matchesPerEntry);
        const q = await post('status', org, { to: 'selection' });
        if (q.ok) refused = 0;
        else if (/playoff alliances/.test(q.error!)) {
          const fits = [8, 4, 2].find((a) => a * per <= Number(/; (\d+) (?:is|are) left/.exec(q.error!)?.[1] ?? 0));
          await post('update', org, { settings: { playoffs: { ...(c.settings as { playoffs: Row }).playoffs, ...(fits ? { alliances: fits } : { enabled: false }) } } });
        } else if (++refused > (swissLeft ? 8 : 5)) end = `stuck: qualifications can’t end: ${q.error}`;
      }
      if (c.status === 'qualification' || c.status === 'playoffs') {
        const here = playable(await entries());
        const asked = open.filter((m) => m.status === 'scheduled' && m.callNote && (noShow === 'hold' || /3 times/.test(String(m.callNote))) && m.red.some((s) => here.has(s.entry)) && m.blue.some((s) => here.has(s.entry)));
        // the referee is only asked once nothing else can be played
        if (asked.length && asked.length === open.length) {
          out.referee++;
          await post('match', org, { action: 'forfeit', winner: pick(['red', 'blue']), match: asked[0].id });
        }
      }
    }

    // ---- how it ended
    out.events++;
    const c = await get();
    const es = await entries();
    if (c.status === 'completed') {
      const first = es.filter((e) => e.placement === 1);
      if (first.some((e) => e.status !== 'registered')) out.bad.push(`${tagOf}: an entry that left is the champion`);
      if (first.length) out.champion++;
      else out.nobody++;
    } else {
      if (end.startsWith('not started')) out.neverStarted++;
      else {
        const most = Math.max(0, ...(await matches()).map((m) => m.attempt));
        out.bad.push(`${tagOf}: ${end || `stuck: ${PASSES} passes in ${c.status}`} (${format} ${teamMode}, ${kind}, ${noShow}; ${(await matches()).length} matches, one called ${most} times)`);
      }
      const x = await post('status', org, { to: 'cancelled' });
      if (!x.ok) out.bad.push(`${tagOf}: it can’t be cancelled: ${x.error}`);
    }
  }
  return out;
}

async function main(): Promise<void> {
  process.env.COMPETITION_CREATORS = 'signed-in';
  const { PGlite } = await import('@electric-sql/pglite');
  const { setPoolForTests } = await import('../server/db/pool');
  const { migrate } = await import('../server/db/migrate');
  globalThis.fetch = async () => {
    throw new Error('no network');
  };
  const db = new PGlite();
  const query = async (text: string, params: unknown[] = []): Promise<{ rows: unknown[] }> => {
    if (params.length) return db.query(text, params);
    const rs = await db.exec(text);
    return { rows: rs[rs.length - 1]?.rows ?? [] };
  };
  setPoolForTests({ query, connect: async () => ({ query, release: () => {} }) } as unknown as Parameters<typeof setPoolForTests>[0]);
  const say = console.log;
  console.log = () => {};
  await migrate();
  const out = await fuzzCompetitions(query, Number(process.argv[2] ?? 300), Number(process.argv[3] ?? 1));
  console.log = say;
  const { bad, ...sums } = out;
  console.log(JSON.stringify(sums));
  for (const b of bad.slice(0, 40)) console.log(`FAIL  ${b}`);
  console.log(bad.length ? `\n${bad.length} FAILURES` : '\nALL PASS');
  process.exit(bad.length ? 1 : 0);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) void main();

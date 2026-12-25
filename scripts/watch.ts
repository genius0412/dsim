/**
 * THE CLOUD WATCH'S HANDS (`npx tsx scripts/watch.ts <command>`), against `/api/watch/*`.
 *
 *   queue                                   open claims, reported players, new and changed names
 *   match <matchId> [fromSec toSec]         re-run the stored replay: score, fouls, activity, and
 *                                           (with a window) where every robot was and what it drove
 *   name <userId> handle|username <rev>     clear a bad name
 *   record-name <rev>                       replace a bad robot or team name on record rows
 *   names-done <through>                    every name in the queue has been read
 *   claim <id> rejected|upheld [red blue]   rule on a misscore, with the right totals when upheld
 *   dismiss|uphold <userId>                 close the open reports on a player
 *   flag claim:<id>|player:<userId>|name:<userId> <code>     leave it for a person
 *
 * Needs `WATCH_TOKEN`. Run it from a checkout of what production runs (`main`): a replay only
 * re-runs exactly on the sim that recorded it. Every argument is an id, a number or a word from a
 * list, checked before it is sent: text a player typed is only ever printed, inside JSON.
 */
import { initPhysics } from '../src/sim/physicsEngine';
import { initPhysics3d } from '../src/games/biobuzz/sim3d/engine';
import { ReplayPlayer, replayRefusal, type Replay } from '../src/sim/replay';
import { BALANCE_VERSION, SIM_VERSION } from '../src/config';

const API = process.env.WATCH_API ?? 'https://dohun-sim-decode.fly.dev';
const TOKEN = process.env.WATCH_TOKEN ?? '';
const [cmd, ...args] = process.argv.slice(2);

const print = (x: unknown): void => console.log(JSON.stringify(x, null, 1));
function stop(why: string): never {
  console.error(why);
  process.exit(1);
}
const arg = (i: number, shape: RegExp, what: string): string => (shape.test(args[i] ?? '') ? args[i] : stop(`${cmd}: ${what} expected`));

async function call(method: 'GET' | 'POST', path: string, params: Record<string, string> = {}): Promise<Record<string, unknown>> {
  if (!TOKEN) stop('WATCH_TOKEN is not set');
  const res = await fetch(`${API}/api/watch/${path}?${new URLSearchParams(params)}`, {
    method, headers: { authorization: `Bearer ${TOKEN}` }, signal: AbortSignal.timeout(60_000),
  });
  return (await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }))) as Record<string, unknown>;
}
async function act(params: Record<string, string>): Promise<void> {
  const r = await call('POST', 'act', params);
  print(r);
  if (!r.ok) process.exitCode = 1;
}

const ID = /^[\w-]{1,64}$/;
const REV = /^[0-9a-f]{16}$/;
const NUM = /^\d{1,4}$/;

/** the match, re-run: what the sim says it scored, and why */
async function evidence(matchId: string, window: [number, number] | null): Promise<void> {
  const m = await call('GET', 'match', { id: matchId });
  const replay = m.replay as Replay | null;
  if (!m.ok || !replay) return print({ ...m, replay: undefined, error: m.error ?? 'no replay kept' });
  await initPhysics();
  if (replay.physics === '3d') await initPhysics3d();
  const p = new ReplayPlayer(replay);
  const dt = 1 / 60;
  const round = (n: number): number => Math.round(n * 10) / 10;
  const activity = replay.setups.map((s) => ({
    robot: s.id, alliance: s.alliance, drivetrain: s.spec.drivetrain, playedS: 0, movedIn: 0, longestStillS: 0, still: 0,
  }));
  const frames: unknown[] = [];
  let last = new Map(p.world.robots.map((r) => [r.id, { ...r.pos }]));
  while (p.stepOnce()) {
    const { tick, robots, match } = p.world;
    const live = match.phase === 'auto' || match.phase === 'teleop';
    for (const r of robots) {
      const a = activity.find((x) => x.robot === r.id);
      const was = last.get(r.id);
      if (!a || !was || !live) continue;
      const d = Math.hypot(r.pos.x - was.x, r.pos.y - was.y);
      a.playedS += dt;
      a.movedIn += d;
      a.still = d < 0.02 ? a.still + dt : 0;
      a.longestStillS = Math.max(a.longestStillS, a.still);
    }
    const sec = tick * dt;
    if (window && sec >= window[0] && sec <= window[1] && tick % 15 === 0)
      frames.push({
        sec: round(sec), phase: match.phase, left: round(match.phaseTimeLeft), score: [match.scores.red.total, match.scores.blue.total],
        robots: robots.map((r) => {
          const w = last.get(r.id) ?? r.pos;
          return { robot: r.id, alliance: r.alliance, x: round(r.pos.x), y: round(r.pos.y), headingDeg: Math.round((r.heading * 180) / Math.PI), inPerS: Math.round(Math.hypot(r.pos.x - w.x, r.pos.y - w.y) / dt), driving: driving(replay, r.id, tick) };
        }),
      });
    last = new Map(robots.map((r) => [r.id, { ...r.pos }]));
  }
  const w = p.world;
  const resim = { red: w.match.scores.red.total, blue: w.match.scores.blue.total };
  const stored = m.stored as { red: number | null; blue: number | null }; // null: nobody signed in on that side
  print({
    matchId, game: m.game, mode: m.mode, ranked: m.ranked, corrected: m.corrected, participants: m.participants,
    // null = this checkout runs it exactly. Anything else, or a score that differs, is no evidence.
    replayMismatch: replayRefusal(replay, BALANCE_VERSION, SIM_VERSION),
    stored, resim, reproduces: (stored.red ?? resim.red) === resim.red && (stored.blue ?? resim.blue) === resim.blue,
    scores: w.match.scores, leave: (w as { biobuzz?: { leave?: unknown } }).biobuzz?.leave,
    robots: activity.map(({ still: _still, ...a }) => ({ ...a, playedS: Math.round(a.playedS), movedIn: Math.round(a.movedIn), longestStillS: Math.round(a.longestStillS) })),
    log: p.log.map((l) => `${round(l.tick * dt)}s ${l.phase} ${l.timeLeft}s left: ${l.text}`),
    ...(window ? { frames } : {}),
  });
}

/** was the driver steering at this tick */
function driving(replay: Replay, robot: number, tick: number): boolean {
  const t = replay.tracks[robot] ?? [];
  const stride = replay.format >= 2 ? 7 : 5;
  let on = false;
  for (let i = 0; i + stride <= t.length && t[i] <= tick; i += stride)
    on = [1, 2, 3, 5, 6].some((k) => k < stride && Math.abs(t[i + k]) > 6);
  return on;
}

switch (cmd) {
  case 'queue': print(await call('GET', 'queue')); break;
  case 'match': {
    const id = arg(0, /^[0-9a-f-]{36}$/i, 'match id');
    const window = args.length > 1 ? ([Number(arg(1, NUM, 'seconds')), Number(arg(2, NUM, 'seconds'))] as [number, number]) : null;
    if (window && window[1] - window[0] > 30) stop('match: a window is at most 30 seconds');
    await evidence(id, window);
    break;
  }
  case 'name': await act({ do: 'name', id: arg(0, ID, 'user id'), field: arg(1, /^(handle|username)$/, 'handle or username'), rev: arg(2, REV, 'rev') }); break;
  case 'record-name': await act({ do: 'record-name', id: arg(0, REV, 'rev') }); break;
  case 'names-done': await act({ do: 'names-done', id: args.join(' ') }); break;
  case 'claim': {
    const score: Record<string, string> = args.length > 2 ? { red: arg(2, NUM, 'red total'), blue: arg(3, NUM, 'blue total') } : {};
    await act({ do: 'claim', id: arg(0, /^\d{1,12}$/, 'claim id'), verdict: arg(1, /^(upheld|rejected)$/, 'upheld or rejected'), ...score });
    break;
  }
  case 'dismiss':
  case 'uphold': await act({ do: cmd, id: arg(0, ID, 'user id') }); break;
  case 'flag': await act({ do: 'flag', id: arg(0, /^(claim|player|name):[\w-]{1,64}$/, 'claim:<id>, player:<id> or name:<id>'), code: arg(1, /^[a-z-]{1,20}$/, 'code') }); break;
  default: stop('commands: queue, match, name, record-name, names-done, claim, dismiss, uphold, flag');
}

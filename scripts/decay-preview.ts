/**
 * What a ranked board would look like with decay on (`src/rankedDecay.ts`), from the PUBLIC
 * leaderboard and match-history endpoints. Read only: GET requests, one at a time.
 *
 *   npx tsx scripts/decay-preview.ts [--game biobuzz] [--mode 1v1] [--top 25] [--cache file.json] [--private ids.json] [--history]
 *
 * It assumes decay had been on since each player's first match of the act. The public history does
 * not say which matches were private challenges, so they count here unless their match ids are
 * given as a JSON array in `--private`.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { decayAfterMatch, decaySkip, decayTo, freshDecay, type DecayState } from '../src/rankedDecay';

const arg = (name: string, or: string): string => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : or;
};
const SERVER = arg('server', 'https://dohun-sim-decode.fly.dev');
const GAME = arg('game', 'biobuzz');
const MODE = arg('mode', '1v1');
const TOP = Number(arg('top', '25'));
const CACHE = arg('cache', '');
const DAY = 86_400_000;
const PRIVATE = new Set<string>(arg('private', '') ? (JSON.parse(readFileSync(arg('private', ''), 'utf8')) as string[]) : []);

interface Row { userId: string; handle: string; rating: number; games: number }
interface Match {
  id: string; mode: string; createdAt: string; eloBefore: number | null; eloAfter: number | null;
  players: { userId: string; alliance: string }[];
}
interface Data { at: number; rows: Row[]; matches: Record<string, Match[]> }

const get = async <T>(path: string): Promise<T> => {
  const r = await fetch(SERVER + path);
  if (!r.ok) throw new Error(`${r.status} ${path}`);
  return (await r.json()) as T;
};

async function load(): Promise<Data> {
  if (CACHE && existsSync(CACHE)) return JSON.parse(readFileSync(CACHE, 'utf8')) as Data;
  const { rows } = await get<{ rows: Row[] }>(`/api/elo?mode=${MODE}&game=${GAME}&limit=500`);
  const matches: Data['matches'] = {};
  for (const r of rows) {
    const all: Match[] = [];
    for (;;) {
      const page = await get<{ rows: Match[] }>(
        `/api/user/${encodeURIComponent(r.userId)}/matches?game=${GAME}&type=ranked&limit=100&offset=${all.length}`,
      );
      all.push(...page.rows);
      if (page.rows.length < 100) break;
    }
    matches[r.userId] = all.filter((m) => m.mode === MODE);
  }
  const data = { at: Date.now(), rows, matches };
  if (CACHE) writeFileSync(CACHE, JSON.stringify(data));
  return data;
}

/** one player's skill rating, decay state and games at `now` */
function replay(ms: Match[], me: string, now: number): { rating: number; state: DecayState; games: number; last: number } | null {
  let state: DecayState | null = null;
  let rating = 1000;
  let games = 0;
  let last = 0;
  const seen = new Map<string, number>();
  for (const m of [...ms].sort((a, b) => a.createdAt.localeCompare(b.createdAt))) {
    const at = Date.parse(m.createdAt);
    if (at > now) break;
    const side = m.players.find((p) => p.userId === me)?.alliance;
    // it counts if ANY opponent is one who has not counted lately
    const fresh = m.players.filter((p) => p.alliance !== side && decaySkip(PRIVATE.has(m.id), seen.get(p.userId) ?? null, at) === null);
    for (const p of fresh) seen.set(p.userId, at);
    const after = m.eloAfter ?? rating;
    state = decayAfterMatch(state ?? freshDecay(at), m.eloBefore ?? rating, after, at, fresh.length > 0);
    rating = after;
    games++;
    last = at;
  }
  return state && { rating, state: decayTo(state, rating, now), games, last };
}

const data = await load();
const now = data.at;
const out = data.rows.map((r, i) => {
  const p = replay(data.matches[r.userId] ?? [], r.userId, now);
  const debt = p?.state.points ?? 0;
  return {
    was: i + 1, handle: r.handle, rating: r.rating, debt: Math.round(debt), board: Math.round(r.rating - debt),
    games: r.games, idle: p ? Math.floor((now - p.last) / DAY) : null,
    guard: p ? Math.max(0, Math.round((p.state.protectedUntil - now) / DAY)) : 0,
    month: (data.matches[r.userId] ?? []).filter((m) => now - Date.parse(m.createdAt) < 30 * DAY).length,
    drift: p ? r.rating - p.rating : null,
  };
});
out.sort((a, b) => b.board - a.board || b.games - a.games);
console.log(`${GAME} ${MODE}, ${new Date(now).toISOString()}, ${out.length} placed players`);
console.log('now was player                rating decay board idle month guard');
out.slice(0, TOP).forEach((r, i) =>
  console.log(`${String(i + 1).padStart(3)} ${String(r.was).padStart(3)} ${r.handle.slice(0, 20).padEnd(20)} ${String(r.rating).padStart(6)} ${String(-r.debt).padStart(5)} ${String(r.board).padStart(5)} ${String(r.idle).padStart(4)} ${String(r.month).padStart(5)} ${String(r.guard).padStart(5)}`),
);
console.log(`decayed: ${out.filter((r) => r.debt >= 1).length} of ${out.length}`);
console.log(`stored rating differs from the last match by more than a point: ${out.filter((r) => Math.abs(r.drift ?? 0) > 1).length}`);
const active = out.filter((r) => r.month >= 4 && r.rating > 1200);
console.log(`above the floor with 4+ matches in 30 days: ${active.length}, of them decayed: ${active.filter((r) => r.debt >= 1).length}`);

if (process.argv.includes('--history')) {
  // the board every day of the act: who led it, and how long the leader had been away
  const first = Math.min(...Object.values(data.matches).flat().map((m) => Date.parse(m.createdAt)));
  let idleRaw = 0; let idleDecay = 0; let days = 0;
  const lead = { raw: new Map<string, number>(), decay: new Map<string, number>() };
  for (let t = first + 14 * DAY; t <= now; t += DAY) {
    const b = data.rows
      .map((r) => ({ r, p: replay(data.matches[r.userId] ?? [], r.userId, t) }))
      .flatMap(({ r, p }) => (p && p.games >= 10 ? [{ name: r.handle, raw: p.rating, board: p.rating - p.state.points, idle: (t - p.last) / DAY }] : []));
    if (!b.length) continue;
    days++;
    const a = b.reduce((x, y) => (y.raw > x.raw ? y : x));
    const c = b.reduce((x, y) => (y.board > x.board ? y : x));
    lead.raw.set(a.name, (lead.raw.get(a.name) ?? 0) + 1);
    lead.decay.set(c.name, (lead.decay.get(c.name) ?? 0) + 1);
    if (a.idle > 14) idleRaw++;
    if (c.idle > 14) idleDecay++;
  }
  console.log(`\n${days} days replayed. Leader away 14+ days: ${idleRaw} days without decay, ${idleDecay} with`);
  console.log('days at #1 without:', [...lead.raw].map(([n, d]) => `${n} ${d}`).join(', '));
  console.log('days at #1 with:   ', [...lead.decay].map(([n, d]) => `${n} ${d}`).join(', '));
}

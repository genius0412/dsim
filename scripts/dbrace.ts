/**
 * ACCOUNT DELETION AGAINST THE WRITES IT MEETS, on a real Postgres (`dbtest`'s PGlite has one connection, so
 * nothing there ever overlaps). First more deletions than the pool has connections, behind a held table lock.
 * A payment claimed while one waits. Then at least 200 rounds and 45 seconds of a match save, a duo save, a charge, a refund, a recalculation and
 * both partners leaving, with an account that has no rating row yet in three matches at once and leaving too,
 * started together. By hand, after a change to a lock in `deleteAccount`, `persistVersusMatch` or
 * `ratingRecalc.ts`, on an EMPTY local database:
 *
 *   DATABASE_URL=postgres://postgres@localhost:5499/race DB_POOL_MAX=12 npx tsx scripts/dbrace.ts
 */
import { DEFAULT_ASSISTS, DEFAULT_SPEC } from '../src/sim/spawn';
import * as repo from '../server/db/repo';
import { migrate } from '../server/db/migrate';
import { pool, q } from '../server/db/pool';
import { persistMatch } from '../server/persist';
import { recalcAct } from '../server/ratingRecalc';

if (!/@(localhost|127\.0\.0\.1)[:/]/.test(process.env.DATABASE_URL ?? '')) throw new Error('an empty LOCAL database only (DATABASE_URL)');

const ROUNDS = Number(process.env.ROUNDS ?? 200);
const SECONDS = Number(process.env.SECONDS ?? 45);
const G = 'biobuzz' as const;
let failed = 0;
const errors: string[] = [];
const say = console.error;
console.error = (...a: unknown[]) => { errors.push(a.map(String).join(' ')); };
console.log = () => {};
const check = (what: string, ok: boolean, detail = ''): void => {
  if (!ok) failed++;
  process.stdout.write(`${ok ? 'PASS' : 'FAIL'}  ${what}${detail ? `  (${detail})` : ''}\n`);
};

type Outcome = Parameters<typeof persistMatch>[0];
const outcome = (red: string, blue: string, duo: boolean): Outcome => ({
  ranked: !duo, game: G,
  config: duo ? { kind: 'record', record: 'duo' } : { kind: 'versus', game: G },
  participants: [red, blue].map((userId, i) => ({
    clientId: userId, userId, handle: userId, alliance: duo || i === 0 ? 'red' : 'blue', drivetrain: 'mecanum', score: i && !duo ? 70 : 100, spec: DEFAULT_SPEC, assists: DEFAULT_ASSISTS,
  })),
  result: { score: { red: 100, blue: duo ? 0 : 70 }, foulPoints: { red: 0, blue: 0 }, hash: 0, ticks: 60 },
  replay: { format: 2, balanceVersion: 1, sim: 2, physics: '3d', game: G, mode: 'match', seed: 5, ticks: 60, tracks: { 0: [1, 2, 3, 4, 5, 6, 7] }, setups: [] },
} as unknown as Outcome);

await migrate();
const later = async (f: () => Promise<unknown>): Promise<void> => {
  await new Promise((r) => setTimeout(r, Math.random() * 40));
  await f().catch((e: unknown) => errors.push(String(e)));
};

// deletions behind a recalculation, one more than the pool has connections
{
  const leaving = Array.from({ length: Number(process.env.DB_POOL_MAX ?? 5) }, (_, i) => `race-w${i}`);
  for (const u of leaving) await repo.ensureProfile(u, u);
  const recalc = await pool!.connect();
  await recalc.query('begin');
  await recalc.query('lock table elo_ratings, elo_history, match_participants in share row exclusive mode');
  await repo.ensureProfile('race-late', 'race-late');
  const late = await repo.deleteAccount('race-late').catch((e: unknown) => e);
  check('a deletion that waits too long says to try again', late instanceof repo.DeletionBusy, String(late));
  const gone = Promise.allSettled(leaving.map((u) => repo.deleteAccount(u)));
  await new Promise((r) => setTimeout(r, 500));
  const at = Date.now();
  const answered = await Promise.race([q('select 1').then(() => true), new Promise<boolean>((r) => setTimeout(() => r(false), 2000))]);
  check('a query answers at once while deletions wait', answered, `${leaving.length} deletions, ${Date.now() - at} ms`);
  await recalc.query('commit');
  recalc.release();
  check('...and every one of them goes through', (await gone).every((r) => r.status === 'fulfilled' && r.value));
}

// a payment claimed and a suspension set while the deletion waits for the profile
{
  const u = 'race-paid';
  await repo.ensureProfile(u, u);
  await repo.recordKofiPayment({ messageId: u, kind: 'Donation', email: 'race@paid.example', transactionId: u, amount: '3', currency: 'USD', isSubscription: false, tierName: null, months: 3 });
  const claim = await pool!.connect();
  await claim.query('begin');
  await claim.query(`update profiles set supporter_until = now() + interval '3 months', suspended_until = now() + interval '9 days' where user_id = $1`, [u]);
  await claim.query(`update kofi_payments set claimed_by = $1, claimed_at = now() where message_id = $1`, [u]);
  await claim.query(`insert into supporter_grants (user_id, source, months, until, note) values ($1, 'kofi', 3, now() + interval '3 months', $2)`, [u, `claim: ${u}`]);
  const gone = repo.deleteAccount(u);
  await new Promise((r) => setTimeout(r, 500));
  await claim.query('commit');
  claim.release();
  await gone;
  const [paid] = await q<{ email: string | null }>(`select email from kofi_payments where message_id = $1`, [u]);
  check('a payment claimed while the deletion waits loses its email too', paid.email === null, String(paid.email));
  const banned = (await repo.getSuspension(u)).until !== null;
  await repo.ensureProfile(u, u, true);
  const back = { banned, months: (await repo.getSupporter(u)).supporter, still: (await repo.getSuspension(u)).until !== null };
  check('...and its months, and a suspension set in that moment, come back with the account', Object.values(back).every(Boolean), JSON.stringify(back));
}

const saved = { asked: 0, got: 0 };
let versus = 0;
let rounds = 0;
const began = Date.now();
for (let i = 0; i < ROUNDS || Date.now() - began < SECONDS * 1000; i++, rounds++) {
  const [a, b, fresh] = [`race-a${i % 7}`, `race-b${i % 7}`, `race-n${i}`];
  await persistMatch(outcome(a, b, true));
  const first = await persistMatch(outcome(a, b, false));
  if (first.matchId) versus++;
  const run = (o: Outcome) => async () => {
    saved.asked++;
    const r = await persistMatch(o);
    if (r.matchId || r.record) saved.got++;
    if (r.matchId) versus++;
  };
  await Promise.all([
    later(run(outcome(a, b, false))),
    later(run(outcome(b, `race-c${i % 3}`, false))),
    later(run(outcome(b, a, true))),
    later(run(outcome(fresh, b, false))),
    later(run(outcome(`race-c${i % 3}`, fresh, false))),
    later(run(outcome(fresh, `race-d${i % 3}`, false))),
    later(() => repo.deleteAccount(fresh)),
    later(() => repo.deleteAccount(a)),
    later(() => repo.deleteAccount(b)),
    later(() => repo.chargeRatingForBehaviour(a, '1v1', 1, 20, 100, G)),
    later(() => (first.matchId ? repo.refundMatchRatings(first.matchId, [{ userId: b, points: 5 }], 't') : Promise.resolve())),
    later(() => recalcAct({ game: G, apply: true, adminId: 't' })),
  ]);
}
const one = async (sql: string): Promise<number> => Number((await q<{ n: string }>(sql))[0].n);
const dead = await one(`select deadlocks as n from pg_stat_database where datname = current_database()`);
check('no write waited for another in a circle', dead === 0, `${dead} deadlocks over ${rounds} rounds, ${Math.round((Date.now() - began) / 1000)} s`);
check('every match and run was saved', saved.got === saved.asked, `${saved.got} of ${saved.asked}`);
const rows = await one(`select count(*) as n from matches`);
check('...once', rows === versus, `${rows} match rows for ${versus} matches`);
const lost = await one(`select count(*) as n from matches m where (select count(*) from match_participants p where p.match_id = m.id) <> 2`);
check('every match still has both sides', lost === 0, `${lost} of ${rows} lost one`);
const other = errors.filter((e) => !/violates foreign key/.test(e));
check('nothing failed for another reason', other.length === 0, other[0]?.slice(0, 200) ?? '');
const re = await recalcAct({ game: G, apply: false, adminId: 't' });
check('the act still recalculates', re.validation.ok, re.validation.problems.slice(0, 2).join('; '));
if (failed) say(errors.slice(0, 3).join('\n'));
process.exit(failed ? 1 : 0);

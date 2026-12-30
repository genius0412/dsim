/**
 * ACCOUNT DELETION AGAINST THE WRITES IT MEETS, on a real Postgres (`dbtest`'s PGlite has one connection, so
 * nothing there ever overlaps). 200 rounds of a match save, a duo save, a charge, a refund, a recalculation
 * and both partners leaving, started together. By hand, after a change to a lock in `deleteAccount`,
 * `persistVersusMatch` or `ratingRecalc.ts`, on an EMPTY local database:
 *
 *   DATABASE_URL=postgres://postgres@localhost:5499/race DB_POOL_MAX=12 npx tsx scripts/dbrace.ts
 */
import { DEFAULT_ASSISTS, DEFAULT_SPEC } from '../src/sim/spawn';
import * as repo from '../server/db/repo';
import { migrate } from '../server/db/migrate';
import { q } from '../server/db/pool';
import { persistMatch } from '../server/persist';
import { recalcAct } from '../server/ratingRecalc';

if (!/@(localhost|127\.0\.0\.1)[:/]/.test(process.env.DATABASE_URL ?? '')) throw new Error('an empty LOCAL database only (DATABASE_URL)');

const ROUNDS = Number(process.env.ROUNDS ?? 200);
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
const saved = { asked: 0, got: 0 };
for (let i = 0; i < ROUNDS; i++) {
  const [a, b] = [`race-a${i % 7}`, `race-b${i % 7}`];
  await persistMatch(outcome(a, b, true));
  const first = await persistMatch(outcome(a, b, false));
  const run = (o: Outcome) => async () => {
    saved.asked++;
    const r = await persistMatch(o);
    if (r.matchId || r.record) saved.got++;
  };
  await Promise.all([
    later(run(outcome(a, b, false))),
    later(run(outcome(b, `race-c${i % 3}`, false))),
    later(run(outcome(b, a, true))),
    later(() => repo.deleteAccount(a)),
    later(() => repo.deleteAccount(b)),
    later(() => repo.chargeRatingForBehaviour(a, '1v1', 1, 20, 100, G)),
    later(() => (first.matchId ? repo.refundMatchRatings(first.matchId, [{ userId: b, points: 5 }], 't') : Promise.resolve())),
    later(() => recalcAct({ game: G, apply: true, adminId: 't' })),
  ]);
}
const one = async (sql: string): Promise<number> => Number((await q<{ n: string }>(sql))[0].n);
const dead = await one(`select deadlocks as n from pg_stat_database where datname = current_database()`);
check('no write waited for another in a circle', dead === 0, `${dead} deadlocks over ${ROUNDS} rounds`);
check('every match and run was saved', saved.got === saved.asked, `${saved.got} of ${saved.asked}`);
const lost = await one(`select count(*) as n from matches m where (select count(*) from match_participants p where p.match_id = m.id) <> 2`);
check('every match still has both sides', lost === 0, `${lost} of ${await one(`select count(*) as n from matches`)} lost one`);
const other = errors.filter((e) => !/violates foreign key/.test(e));
check('nothing failed for another reason', other.length === 0, other[0]?.slice(0, 200) ?? '');
const re = await recalcAct({ game: G, apply: false, adminId: 't' });
check('the act still recalculates', re.validation.ok, re.validation.problems.slice(0, 2).join('; '));
if (failed) say(errors.slice(0, 3).join('\n'));
process.exit(failed ? 1 : 0);

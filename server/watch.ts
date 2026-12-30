/**
 * THE MODERATION WATCH: `/api/watch/*`, the one door for the unattended cloud job.
 *
 * The job reads what players typed (names, report text), and a player can type instructions. So
 * the limits live HERE, where no text can talk them away, and not in the job's prompt:
 *   - its own key (`WATCH_TOKEN`), which opens these routes and nothing else;
 *   - a closed set of actions that take IDS and numbers. No route accepts free text, so nothing a
 *     player wrote can be sent on to another player through it;
 *   - a cap per action per 24 h, counted from `admin_audit` under a lock, the row written BEFORE
 *     the action: an action that could not be logged does not happen;
 *   - it never touches staff, never charges a reporter, never gives rating back, and upholds a
 *     player report only when two established accounts reported.
 * `WATCH_SUMMARY_TOKEN` opens the summary alone. That answer has no player-written text in it at
 * all, because its reader is the job that can send email.
 *
 * A token that is unset closes its routes (404), which is also the off switch.
 */
import { createHash, timingSafeEqual } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { dbEnabled, q, tx } from './db/pool';
import {
  correctMatchScore, getReplay, listReportsFor, listScoreReports, listStandingEvents, matchScoreDetail,
  resolveScoreReport, setReportsStatus, standingsFor, userRecentMatches, NOT_STAND_IN, type MatchScoreRow,
} from './db/repo';
import { RECORD_NAMES, rewriteRecordNames } from './db/nameSweep';
import { locallyBlocked } from './moderation';
import { noticeCorrection, noticeMisscore, noticeReportTriage } from './notices';
import { chargeStanding } from './standing';

/** who the audit log names for everything done here */
export const WATCH_ACTOR = 'watch';

/** most of each action in any 24 hours */
export const WATCH_CAPS = {
  name: 15,
  recordName: 10,
  dismiss: 10,
  uphold: 3,
  claim: 10,
  rescore: 3,
  flag: 60,
} as const;
type Capped = keyof typeof WATCH_CAPS;

/** the furthest one alliance's total may be moved: a few fouls, not a different match */
export const WATCH_MAX_MOVE = 60;
/** an account younger than this does not count toward the two reporters an uphold needs */
const REPORTER_AGE = '7 days';
const UPHOLD_AGAIN = '14 days';

/** why the job left something to a person. Closed, because the summary repeats it in an email. */
export const WATCH_FLAGS = ['unclear', 'sim-bug', 'one-reporter', 'penalty', 'look', 'suspicious-text', 'too-big', 'other'] as const;

const sha = (s: string): Buffer => createHash('sha256').update(s).digest();
const holds = (got: string | undefined, want: string | undefined): boolean =>
  !!want && want.length >= 32 && !!got && timingSafeEqual(sha(got), sha(want));

/** player-written text as one printable line: no controls, no direction marks, nothing invisible */
export function dataText(s: string | null | undefined, max = 300): string {
  return (s ?? '').replace(/[\p{C}\p{Zl}\p{Zp}]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

/** names what was judged, so a name changed since the read is refused, and is safe in a shell */
const rev = (...parts: (string | null)[]): string => sha(JSON.stringify(parts)).toString('hex').slice(0, 16);

export type WatchResult = { status: number; body: Record<string, unknown> };
const fail = (status: number, error: string): WatchResult => ({ status, body: { ok: false, error } });

/** count, then log, in one locked transaction. Null when today's cap is spent. */
async function reserve(
  cap: Capped,
  e: { action: string; targetUser?: string | null; targetId?: string | null; detail?: Record<string, unknown> },
): Promise<string | null> {
  return tx(async (query) => {
    await query(`select pg_advisory_xact_lock(hashtext('dsim-watch'))`);
    const n = await query<{ n: number }>(
      `select count(*)::int as n from admin_audit
        where admin_id = $1 and detail->>'cap' = $2 and at > now() - interval '24 hours'`,
      [WATCH_ACTOR, cap],
    );
    if (Number(n[0].n) >= WATCH_CAPS[cap]) return null;
    const row = await query<{ id: string }>(
      `insert into admin_audit (admin_id, action, target_user, target_id, detail, note)
       values ($1, $2, $3, $4, $5::jsonb, 'cloud watch') returning id::text as id`,
      [WATCH_ACTOR, e.action, e.targetUser ?? null, e.targetId ?? null, JSON.stringify({ ...e.detail, cap })],
    );
    return row[0].id;
  });
}
/** what came of it, on the same row */
const outcome = (id: string, detail: Record<string, unknown>) =>
  q(`update admin_audit set detail = detail || $2::jsonb where id = $1::bigint`, [id, JSON.stringify(detail)]);

const isStaff = async (userId: string): Promise<boolean> =>
  (await q<{ role: string | null }>(`select role from profiles where user_id = $1`, [userId]))[0]?.role != null;

const flagged = (targetId: string) =>
  q<{ at: string }>(
    `select at from admin_audit where admin_id = $1 and action = 'watch.flag' and target_id = $2 order by at desc limit 1`,
    [WATCH_ACTOR, targetId],
  );

/** names are read from here on. The first run looks back a week. */
async function namesFrom(): Promise<string> {
  const r = await q<{ t: string }>(
    `select coalesce(
       (select detail->>'through' from admin_audit where admin_id = $1 and action = 'watch.names' order by at desc limit 1),
       (now() - interval '7 days')::text) as t`,
    [WATCH_ACTOR],
  );
  return r[0].t;
}

/** a page, WITH its ties: a bulk write stamps many rows alike, and the next page starts after them */
const NAME_PAGE = 200;

/** when the job last asked for work, on this machine since its boot */
let lastQueueAt: number | null = null;

export async function watchQueue(): Promise<Record<string, unknown>> {
  lastQueueAt = Date.now();
  const claims = [];
  for (const c of await listScoreReports({ status: 'open', limit: 200 })) {
    if (claims.length >= 20) break;
    if ((await flagged(`claim:${c.id}`)).length) continue;
    claims.push({
      id: c.id, matchId: c.matchId, game: c.game, at: c.createdAt, claim: dataText(c.detail),
      corrected: c.corrected, reporterFiled: c.reporterFiled, reporterRejected: c.reporterRejected,
    });
  }

  const players = [];
  const open = await q<{ reported_id: string; latest: string; handle: string; username: string | null }>(
    `select r.reported_id, max(r.created_at) as latest, p.handle, p.username
       from player_reports r join profiles p on p.user_id = r.reported_id
      where r.status = 'open' group by 1, 3, 4 order by 2 desc limit 50`,
  );
  for (const p of open) {
    if (players.length >= 10) break;
    const f = await flagged(`player:${p.reported_id}`);
    if (f.length && new Date(f[0].at) >= new Date(p.latest)) continue;
    const [all, matches, standing, events] = await Promise.all([
      listReportsFor(p.reported_id), userRecentMatches(p.reported_id, 50),
      standingsFor([p.reported_id]), listStandingEvents(p.reported_id, 10),
    ]);
    const reports = all.filter((r) => r.status === 'open').slice(0, 20);
    const near = (at: string): boolean =>
      reports.some((r) => Math.abs(new Date(r.createdAt).getTime() - new Date(at).getTime()) < 30 * 60_000);
    players.push({
      userId: p.reported_id, name: dataText(p.username ?? p.handle, 40), staff: await isStaff(p.reported_id),
      reporters: await establishedReporters(p.reported_id), standing: standing[p.reported_id]?.score ?? null,
      reports: reports.map((r) => ({ reason: r.reason, text: dataText(r.detail), game: r.game, at: r.createdAt })),
      matches: matches.filter((m) => near(m.createdAt)).slice(0, 6)
        .map((m) => ({ matchId: m.matchId, game: m.game, mode: m.mode, ranked: m.ranked, at: m.createdAt })),
      events: events.map((e) => ({ kind: e.kind, at: e.at })),
    });
  }

  const from = await namesFrom();
  const rows = await q<{ user_id: string; handle: string; username: string | null; t: string }>(
    `select user_id, handle, username, updated_at::text as t from profiles
      where updated_at > $1::timestamptz and ${NOT_STAND_IN('user_id')} order by updated_at fetch first ${NAME_PAGE} rows with ties`,
    [from],
  );
  const more = rows.length >= NAME_PAGE;
  const through = more
    ? rows[rows.length - 1].t
    : (await q<{ t: string }>(`select greatest($1::timestamptz, now() - interval '5 seconds')::text as t`, [from]))[0].t;
  const names = rows.map((r) => ({
    userId: r.user_id, handle: dataText(r.handle, 60), username: dataText(r.username, 40) || null, rev: rev(r.handle, r.username),
  }));
  return { ok: true, claims, players, names: { through, more, accounts: names, records: (await recordNames(from, through)).map((n) => ({ name: dataText(n, 60), rev: rev(n) })) } };
}

/** robot and team names on record rows written in a window */
async function recordNames(from: string, through: string): Promise<string[]> {
  const rows = await q<{ n: string }>(
    RECORD_NAMES.map((r) => {
      const at = `config #>> '{${r.path.join(',')}}'`;
      return `select ${at} as n from records where created_at > $1::timestamptz and created_at <= $2::timestamptz and ${at} <> ''`;
    }).join(' union ') + ' limit 600',
    [from, through],
  );
  return rows.map((r) => r.n);
}

async function establishedReporters(userId: string): Promise<number> {
  const r = await q<{ n: number }>(
    `select count(distinct r.reporter_id)::int as n from player_reports r join profiles p on p.user_id = r.reporter_id
      where r.reported_id = $1 and r.status = 'open' and p.created_at < now() - interval '${REPORTER_AGE}'`,
    [userId],
  );
  return Number(r[0].n);
}

/** only signed-in players have rows, so a side of guests or bots has no stored total (null, not 0) */
const storedScore = (m: MatchScoreRow): { red: number | null; blue: number | null } => ({
  red: m.participants.some((p) => p.alliance === 'red') ? m.red : null,
  blue: m.participants.some((p) => p.alliance === 'blue') ? m.blue : null,
});

/** a match the job may open: one an open claim names, or one an openly reported player was in */
export async function watchMatch(matchId: string): Promise<WatchResult> {
  const ok = await q(
    `select 1 where exists (select 1 from score_reports where match_id = $1::uuid and status = 'open')
        or exists (select 1 from match_participants mp join player_reports r on r.reported_id = mp.user_id and r.status = 'open'
                    where mp.match_id = $1::uuid)`,
    [matchId],
  );
  const m = ok.length ? await matchScoreDetail(matchId) : null;
  if (!m) return fail(404, 'no such match in the queue');
  const replay = m.replayId ? await getReplay(m.replayId) : null;
  return {
    status: 200,
    body: {
      ok: true, matchId, game: m.game, mode: m.mode, ranked: m.ranked, at: m.createdAt, stored: storedScore(m),
      corrected: m.corrections.length > 0,
      participants: m.participants.map((p) => ({ userId: p.userId, alliance: p.alliance, drivetrain: p.drivetrain })),
      // the replay as recorded, without the names typed on the robots
      replay: replay && { ...replay, setups: replay.setups.map((s) => ({ ...s, spec: { ...s.spec, name: '', teamName: '' } })) },
    },
  };
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const total = (s: string | null): number | null => (s !== null && /^\d{1,4}$/.test(s) ? Number(s) : null);

export async function watchAct(p: URLSearchParams): Promise<WatchResult> {
  const id = p.get('id') ?? '';
  if (!id || id.length > 80) return fail(400, 'id required');
  switch (p.get('do')) {
    case 'name': return fixName(id, p.get('field'), p.get('rev'));
    case 'record-name': return fixRecordName(id);
    case 'dismiss': return triage(id, 'dismissed');
    case 'uphold': return triage(id, 'reviewed');
    case 'claim': return ruleClaim(id, p);
    case 'flag': return flag(id, p.get('code'));
    case 'names-done': return namesDone(id);
    default: return fail(400, 'unknown action');
  }
}

const SPENT = 'daily limit reached: leave it for a person';

async function fixName(userId: string, field: string | null, seen: string | null): Promise<WatchResult> {
  if (field !== 'handle' && field !== 'username') return fail(400, 'field is handle or username');
  const p = (await q<{ handle: string; username: string | null; role: string | null }>(
    `select handle, username, role from profiles where user_id = $1`, [userId]))[0];
  if (!p || rev(p.handle, p.username) !== seen) return fail(409, 'not the name that was read');
  if (p.role) return fail(403, 'staff');
  const from = p[field];
  if (!from) return fail(409, 'nothing to change');
  const to = field === 'username' ? null
    : p.username && p.username !== p.handle.toLowerCase() && !locallyBlocked(p.username) ? p.username : 'Player';
  if (from === to) return fail(409, 'nothing to change');
  const row = await reserve('name', {
    action: field === 'username' ? 'user.username.clear' : 'user.rename', targetUser: userId, detail: { from, to },
  });
  if (!row) return fail(429, SPENT);
  const hit = await q(
    `update profiles set ${field} = $2, updated_at = now() where user_id = $1 and ${field} = $3 returning user_id`,
    [userId, to, from],
  );
  await outcome(row, { done: hit.length > 0 });
  return { status: 200, body: { ok: hit.length > 0 } };
}

async function fixRecordName(key: string): Promise<WatchResult> {
  const name = (await recordNames(await namesFrom(), 'infinity')).find((n) => rev(n) === key);
  if (!name) return fail(404, 'not a name in this window');
  const row = await reserve('recordName', { action: 'records.names.sweep', detail: { names: [name] } });
  if (!row) return fail(429, SPENT);
  const rows = await tx((query) => rewriteRecordNames(query, [name]));
  await outcome(row, { rows });
  return { status: 200, body: { ok: true, rows } };
}

async function triage(userId: string, status: 'reviewed' | 'dismissed'): Promise<WatchResult> {
  const uphold = status === 'reviewed';
  const open = await q(`select 1 from player_reports where reported_id = $1 and status = 'open' limit 1`, [userId]);
  if (!open.length) return fail(409, 'no open report');
  if (uphold) {
    if (await isStaff(userId)) return fail(403, 'staff');
    if ((await establishedReporters(userId)) < 2) return fail(403, 'needs two established reporters: flag it');
    const again = await q(
      `select 1 from admin_audit where admin_id = $1 and action = 'report.uphold' and target_user = $2
          and at > now() - interval '${UPHOLD_AGAIN}' limit 1`,
      [WATCH_ACTOR, userId],
    );
    if (again.length) return fail(403, 'already penalised in the last two weeks: flag it');
  }
  const row = await reserve(uphold ? 'uphold' : 'dismiss', { action: uphold ? 'report.uphold' : 'report.dismiss', targetUser: userId });
  if (!row) return fail(429, SPENT);
  const closed = await setReportsStatus(userId, status, WATCH_ACTOR);
  const verdict = uphold && closed.length ? await chargeStanding(userId, 'reportUpheld', {}) : null;
  const notified = await noticeReportTriage({ target: userId, status, closed, verdict, reporterMessage: null, playerMessage: null });
  await outcome(row, { reports: closed.length, notified });
  return { status: 200, body: { ok: true, reports: closed.length } };
}

async function ruleClaim(id: string, p: URLSearchParams): Promise<WatchResult> {
  const verdict = p.get('verdict');
  if (!/^\d{1,12}$/.test(id) || (verdict !== 'upheld' && verdict !== 'rejected')) return fail(400, 'bad claim or verdict');
  const c = (await q<{ match_id: string | null }>(
    `select match_id::text as match_id from score_reports where id = $1::bigint and status = 'open'`, [id]))[0];
  if (!c) return fail(409, 'not an open claim');

  const red = total(p.get('red'));
  const blue = total(p.get('blue'));
  const rescore = p.has('red') || p.has('blue');
  let fix: { before: { red: number; blue: number }; after: { red: number; blue: number } } | null = null;
  if (rescore) {
    if (verdict !== 'upheld' || red === null || blue === null) return fail(400, 'a new score needs upheld, red and blue');
    const m = c.match_id ? await matchScoreDetail(c.match_id) : null;
    if (!m) return fail(409, 'no match to correct');
    if (m.corrections.length) return fail(403, 'already corrected once: flag it');
    // a side nobody signed in on has nothing to correct, so it stays as stored
    const has = storedScore(m);
    const after = { red: has.red === null ? m.red : red, blue: has.blue === null ? m.blue : blue };
    if (m.red === after.red && m.blue === after.blue) return fail(400, 'that is the score it has');
    if (Math.abs(m.red - after.red) > WATCH_MAX_MOVE || Math.abs(m.blue - after.blue) > WATCH_MAX_MOVE)
      return fail(403, `moves a total by more than ${WATCH_MAX_MOVE}: flag it`);
    fix = { before: { red: m.red, blue: m.blue }, after };
  }

  const row = await reserve('claim', { action: `misscore.${verdict}`, targetId: id, detail: { verdict, smite: 0 } });
  if (!row) return fail(429, SPENT);
  if (fix && c.match_id) {
    const { before, after } = fix;
    const logged = await reserve('rescore', {
      action: 'match.rescore', targetId: c.match_id,
      detail: { before: `${before.red}-${before.blue}`, after: `${after.red}-${after.blue}` },
    });
    if (!logged) {
      await outcome(row, { done: false });
      return fail(429, SPENT);
    }
    const done = await correctMatchScore(c.match_id, after, WATCH_ACTOR, 'Corrected after a misscore report.');
    const match = done && (await matchScoreDetail(c.match_id));
    if (match) await noticeCorrection({ match, before, after, refunds: [], message: 'Corrected after a misscore report.' });
  }
  const done = await resolveScoreReport(id, verdict, WATCH_ACTOR, 0);
  if (done)
    await noticeMisscore({ reporterId: done.reporterId, matchId: done.matchId, game: done.game, verdict, cost: null, message: null });
  await outcome(row, { done: !!done });
  return { status: 200, body: { ok: !!done } };
}

async function flag(target: string, code: string | null): Promise<WatchResult> {
  if (!(WATCH_FLAGS as readonly (string | null)[]).includes(code)) return fail(400, `code is one of ${WATCH_FLAGS.join(', ')}`);
  const m = /^(claim|player|name):([\w-]{1,64})$/.exec(target);
  if (!m) return fail(400, 'id is claim:<id>, player:<userId> or name:<userId>');
  const real = m[1] === 'claim'
    ? /^\d{1,12}$/.test(m[2]) && (await q(`select 1 from score_reports where id = $1::bigint and status = 'open'`, [m[2]])).length
    : (await q(`select 1 from profiles where user_id = $1`, [m[2]])).length;
  if (!real) return fail(404, 'nothing by that id');
  const row = await reserve('flag', { action: 'watch.flag', targetUser: m[1] === 'claim' ? null : m[2], targetId: target, detail: { code } });
  return row ? { status: 200, body: { ok: true } } : fail(429, SPENT);
}

/** every name up to here has been read. Only ever forward, and never past now. */
async function namesDone(through: string): Promise<WatchResult> {
  if (!/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d(\.\d{1,6})?[+-]\d\d(:\d\d)?$/.test(through)) return fail(400, 'id is the queue’s own "through"');
  const r = await q(
    `insert into admin_audit (admin_id, action, detail)
     select $1, 'watch.names', jsonb_build_object('through', $2::text)
      where $2::timestamptz > $3::timestamptz and $2::timestamptz <= now() returning id`,
    [WATCH_ACTOR, through, await namesFrom()],
  );
  return r.length ? { status: 200, body: { ok: true } } : fail(409, 'not ahead of the last read');
}

/** what was done and what waits, in ids, closed codes and numbers only */
export async function watchSummary(hours: number): Promise<Record<string, unknown>> {
  const h = Math.min(168, Math.max(1, Math.floor(hours) || 24));
  const rows = await q<{ action: string; target_user: string | null; target_id: string | null; detail: Record<string, unknown>; at: string }>(
    `select action, target_user, target_id, detail, at from admin_audit
      where admin_id = $1 and action <> 'watch.names' and at > now() - make_interval(hours => $2::int) order by at`,
    [WATCH_ACTOR, h],
  );
  const count = async (sql: string): Promise<number> => Number((await q<{ n: number }>(sql))[0].n);
  return {
    ok: true, hours: h, lastCheck: lastQueueAt ? new Date(lastQueueAt).toISOString() : null,
    done: rows.filter((r) => r.action !== 'watch.flag' && r.detail.done !== false).map((r) => ({
      action: r.action, user: r.target_user, id: r.target_id, at: r.at,
      ...(r.action === 'match.rescore' ? { before: r.detail.before, after: r.detail.after } : {}),
    })),
    forYou: rows.filter((r) => r.action === 'watch.flag').map((r) => ({ id: r.target_id, code: r.detail.code, at: r.at })),
    open: {
      claims: await count(`select count(*)::int as n from score_reports where status = 'open'`),
      players: await count(`select count(distinct reported_id)::int as n from player_reports where status = 'open'`),
    },
  };
}

/** answers every `/api/watch/` request; false for any other */
export async function handleWatch(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
  if (!req.url?.startsWith('/api/watch/')) return false;
  const send = (r: WatchResult): true => {
    res.writeHead(r.status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    res.end(JSON.stringify(r.body));
    return true;
  };
  const u = new URL(req.url, 'http://x');
  const auth = req.headers.authorization;
  const token = typeof auth === 'string' && auth.startsWith('Bearer ') ? auth.slice(7) : undefined;
  const summary = u.pathname === '/api/watch/summary';
  if (!holds(token, process.env.WATCH_TOKEN) && !(summary && holds(token, process.env.WATCH_SUMMARY_TOKEN)))
    return send(fail(404, 'not found'));
  if (!dbEnabled) return send(fail(503, 'database disabled'));
  try {
    if (req.method === 'GET' && summary) return send({ status: 200, body: await watchSummary(Number(u.searchParams.get('hours'))) });
    if (req.method === 'GET' && u.pathname === '/api/watch/queue') return send({ status: 200, body: await watchQueue() });
    const id = u.searchParams.get('id') ?? '';
    if (req.method === 'GET' && u.pathname === '/api/watch/match' && UUID.test(id)) return send(await watchMatch(id));
    if (req.method === 'POST' && u.pathname === '/api/watch/act') return send(await watchAct(u.searchParams));
    return send(fail(404, 'not found'));
  } catch (e) {
    console.error('[watch] failed:', e);
    return send(fail(500, 'failed'));
  }
}

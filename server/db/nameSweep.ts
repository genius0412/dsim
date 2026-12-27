/**
 * THE NAMES ALREADY STORED, against today's word list.
 *
 * Moderation runs when a name is WRITTEN, so a word added to `MODERATION_BLOCKLIST` changed
 * nothing about a name from before it. On 2026-12-24 production still showed accounts and record
 * rows from the summer that the list refuses today.
 *
 * LOCAL LIST ONLY. The hosted model flags ordinary names now and then ("Knockout!"), which is
 * tolerable when somebody is there to pick another and not when a sweep renames them. For the same
 * reason nothing runs this by itself: a dry run is read by a person first.
 */
import { q, tx, type Tx } from './pool';
import { writeAudit } from './repo';
import { locallyBlocked } from '../moderation';
import { DEFAULT_SPEC } from '../../src/sim/specDefaults';

export interface NameSweep {
  ok: true;
  applied: boolean;
  /** accounts with a refused display name and/or @username (null = that one is fine) */
  accounts: { userId: string; handle: string | null; username: string | null }[];
  /** refused robot and team names on record rows, distinct */
  recordNames: string[];
  /** record rows rewritten (0 on a dry run) */
  recordRows: number;
}

/** where a record keeps a name, and what replaces it */
export const RECORD_NAMES = [
  { path: ['spec', 'name'], clean: DEFAULT_SPEC.name },
  { path: ['spec', 'teamName'], clean: '' },
  { path: ['partnerSpec', 'name'], clean: DEFAULT_SPEC.name },
  { path: ['partnerSpec', 'teamName'], clean: '' },
] as const;

/** the refused ones, yielding between chunks: this runs on the thread that serves the sockets */
async function refused<T>(rows: T[], bad: (r: T) => boolean): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; i < rows.length; i += 200) {
    for (const r of rows.slice(i, i + 200)) if (bad(r)) out.push(r);
    await new Promise((done) => setImmediate(done));
  }
  return out;
}

/** replace these exact names wherever a record keeps one; how many row edits that took */
export async function rewriteRecordNames(query: Tx, names: string[]): Promise<number> {
  let n = 0;
  for (const r of RECORD_NAMES) {
    const path = r.path.join(',');
    const hit = await query<{ id: string }>(
      `update records set config = jsonb_set(config, '{${path}}', to_jsonb($2::text))
        where config #>> '{${path}}' = any($1::text[]) returning id`,
      [names, r.clean],
    );
    n += hit.length;
  }
  return n;
}

export async function sweepNames(opts: { apply: boolean; adminId: string }): Promise<NameSweep> {
  const profiles = await q<{ user_id: string; handle: string; username: string | null }>(
    `select user_id, handle, username from profiles`,
  );
  const accounts = (await refused(profiles, (p) => locallyBlocked(p.handle) || locallyBlocked(p.username))).map((p) => ({
    userId: p.user_id,
    handle: locallyBlocked(p.handle) ? p.handle : null,
    username: locallyBlocked(p.username) ? p.username : null,
    // a refused display name falls back to the @username when that one is fine
    next: p.username && !locallyBlocked(p.username) ? p.username : 'Player',
  }));
  const stored = await q<{ n: string }>(
    RECORD_NAMES.map((r) => `select config #>> '{${r.path.join(',')}}' as n from records where config #>> '{${r.path.join(',')}}' <> ''`).join(
      ' union ',
    ),
  );
  const recordNames = (await refused(stored, (r) => locallyBlocked(r.n))).map((r) => r.n);

  let recordRows = 0;
  if (opts.apply) {
    await tx(async (query) => {
      for (const a of accounts) {
        // guarded on the value that was JUDGED: a name changed since the read is not this one
        if (a.handle !== null)
          await query(`update profiles set handle = $2, updated_at = now() where user_id = $1 and handle = $3`, [a.userId, a.next, a.handle]);
        if (a.username !== null)
          await query(`update profiles set username = null, updated_at = now() where user_id = $1 and username = $2`, [a.userId, a.username]);
      }
      if (recordNames.length > 0) recordRows = await rewriteRecordNames(query, recordNames);
    });
    // the old names are the evidence, and this has just destroyed them (as `user.rename` does)
    for (const a of accounts) {
      if (a.handle !== null)
        await writeAudit({ adminId: opts.adminId, action: 'user.rename', targetUser: a.userId, detail: { from: a.handle, to: a.next }, note: 'name sweep' });
      if (a.username !== null)
        await writeAudit({ adminId: opts.adminId, action: 'user.username.clear', targetUser: a.userId, detail: { from: a.username }, note: 'name sweep' });
    }
    if (recordRows > 0)
      await writeAudit({ adminId: opts.adminId, action: 'records.names.sweep', detail: { names: recordNames, rows: recordRows } });
  }
  return {
    ok: true,
    applied: opts.apply,
    accounts: accounts.map(({ userId, handle, username }) => ({ userId, handle, username })),
    recordNames,
    recordRows,
  };
}

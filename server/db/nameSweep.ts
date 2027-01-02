/**
 * THE NAMES ALREADY STORED, against today's word list and today's name cleaner (`cleanName`).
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
import { NOT_STAND_IN, writeAudit } from './repo';
import { locallyBlocked } from '../moderation';
import { cleanName } from '../../src/sim/cleanName';
import { DEFAULT_SPEC } from '../../src/sim/specDefaults';

export interface NameSweep {
  ok: true;
  applied: boolean;
  /**
   * Accounts with a display name and/or @username to change (null = that one is fine). `to` is the
   * display name it gets. `shared`: another account already shows that name. The sweep makes the
   * change anyway, because display names are not unique; @usernames are, and it never sets one.
   */
  accounts: { userId: string; handle: string | null; username: string | null; to: string | null; shared: boolean }[];
  /** refused robot and team names on record rows, distinct */
  recordNames: string[];
  /** the ones with hidden characters in them, and what they become ('' = the default name) */
  recordFixes: { from: string; to: string }[];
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

/** does this stored name hold characters `cleanName` removes? Extra spaces alone are not worth a row. */
const hidden = (n: string): boolean => cleanName(n) !== n.replace(/ +/g, ' ').trim();
/** on the list as it stands, or once what hid the word is gone */
const listed = (n: string): boolean => locallyBlocked(n) || locallyBlocked(cleanName(n));

/** the refused ones, yielding between chunks: this runs on the thread that serves the sockets */
async function refused<T>(rows: T[], bad: (r: T) => boolean): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; i < rows.length; i += 200) {
    for (const r of rows.slice(i, i + 200)) if (bad(r)) out.push(r);
    await new Promise((done) => setImmediate(done));
  }
  return out;
}

/** replace these exact names wherever a record keeps one, with `to` or the default; how many row edits that took */
export async function rewriteRecordNames(query: Tx, names: string[], to: string[] = []): Promise<number> {
  let n = 0;
  for (const r of RECORD_NAMES) {
    const path = r.path.join(',');
    const hit = await query<{ id: string }>(
      `update records set config = jsonb_set(config, '{${path}}', to_jsonb(v.next))
         from unnest($1::text[], $2::text[]) as v(was, next)
        where config #>> '{${path}}' = v.was returning id`,
      [names, names.map((_, i) => to[i] || r.clean)],
    );
    n += hit.length;
  }
  return n;
}

export async function sweepNames(opts: { apply: boolean; adminId: string }): Promise<NameSweep> {
  const profiles = await q<{ user_id: string; handle: string; username: string | null }>(
    `select user_id, handle, username from profiles where ${NOT_STAND_IN('user_id')}`,
  );
  /** how many accounts show each name once cleaned, as people read it */
  const shown = new Map<string, number>();
  for (const p of profiles) {
    const n = cleanName(p.handle).toLowerCase();
    shown.set(n, (shown.get(n) ?? 0) + 1);
  }
  const accounts = (await refused(profiles, (p) => listed(p.handle) || hidden(p.handle) || locallyBlocked(p.username))).map((p) => {
    const clean = cleanName(p.handle);
    const change = listed(p.handle) || hidden(p.handle);
    // a refused display name, or one with nothing left to read, falls back to the @username when that one is fine
    const next = !listed(p.handle) && clean.length >= 2 ? clean : p.username && !locallyBlocked(p.username) ? p.username : 'Player';
    return {
      userId: p.user_id,
      handle: change ? p.handle : null,
      username: locallyBlocked(p.username) ? p.username : null,
      to: change ? next : null,
      shared: change && next !== 'Player' && (shown.get(next.toLowerCase()) ?? 0) > (next === clean ? 1 : 0), // itself, not counted
    };
  });
  const stored = await q<{ n: string }>(
    RECORD_NAMES.map((r) => `select config #>> '{${r.path.join(',')}}' as n from records where config #>> '{${r.path.join(',')}}' <> ''`).join(
      ' union ',
    ),
  );
  const recordNames = (await refused(stored, (r) => listed(r.n))).map((r) => r.n);
  const recordFixes = (await refused(stored, (r) => hidden(r.n) && !listed(r.n))).map((r) => ({ from: r.n, to: cleanName(r.n) }));

  let recordRows = 0;
  if (opts.apply) {
    await tx(async (query) => {
      for (const a of accounts) {
        // guarded on the value that was JUDGED: a name changed since the read is not this one
        if (a.handle !== null)
          await query(`update profiles set handle = $2, updated_at = now() where user_id = $1 and handle = $3`, [a.userId, a.to, a.handle]);
        if (a.username !== null)
          await query(`update profiles set username = null, updated_at = now() where user_id = $1 and username = $2`, [a.userId, a.username]);
      }
      if (recordNames.length > 0) recordRows = await rewriteRecordNames(query, recordNames);
      if (recordFixes.length > 0) recordRows += await rewriteRecordNames(query, recordFixes.map((f) => f.from), recordFixes.map((f) => f.to));
    });
    // the old names are the evidence, and this has just destroyed them (as `user.rename` does)
    for (const a of accounts) {
      if (a.handle !== null)
        await writeAudit({ adminId: opts.adminId, action: 'user.rename', targetUser: a.userId, detail: { from: a.handle, to: a.to }, note: 'name sweep' });
      if (a.username !== null)
        await writeAudit({ adminId: opts.adminId, action: 'user.username.clear', targetUser: a.userId, detail: { from: a.username }, note: 'name sweep' });
    }
    if (recordRows > 0)
      await writeAudit({ adminId: opts.adminId, action: 'records.names.sweep', detail: { names: recordNames, fixes: recordFixes, rows: recordRows } });
  }
  return {
    ok: true,
    applied: opts.apply,
    accounts,
    recordNames,
    recordFixes,
    recordRows,
  };
}

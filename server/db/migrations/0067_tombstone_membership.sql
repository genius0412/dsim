-- 0067 — A DELETED SUPPORTER'S UNUSED MONTHS WAIT FOR THEM
--
-- Deleting an account spent its Ko-fi payments for good (`claimed_at` stays) and dropped the months
-- they had bought. The tombstone (0054) already waits for the same sign-in, so it carries two more
-- facts: when the membership runs out, and which payments are still paying for it with the instant
-- each one runs to, as {"<kofi message id>": "<until>"}. The payments are there because a refund made
-- after the deletion has no account to be found by (`claimed_by` is nulled): what it paid for does
-- not come back.
--
-- BOTH ARE CLEARED ONCE `supporter_until` HAS PASSED (`clearSpentTombstones`), and the whole row goes
-- if it held no sanction. The privacy policy says so.
--
-- LOCKS: account_tombstones only, exclusively, for a catalog change (no rewrite, no scan). A server
-- from before this neither writes nor reads the columns.
set local lock_timeout = '5s';
alter table account_tombstones add column if not exists supporter_until timestamptz;
alter table account_tombstones add column if not exists supporter_payments jsonb;

comment on table account_tombstones is
  'What a DELETED account comes back to, carried until the same auth id re-creates a profile (ensureProfile re-applies and deletes the row): its sanctions (suspension deadline, standing score, lock) and the end of its paid membership, cleared once past. Opaque ids only; no personal data. Written by deleteAccount only when there is one of them to carry.';

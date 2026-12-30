-- 0070 — A DECLINED FRIEND REQUEST IS REMEMBERED FOR 30 DAYS
--
-- Declining deleted the request, so it could be sent again at once, for ever. The request still goes
-- (`friend_requests` holds pending ones only, as 0016 says); this keeps that it was declined. A table
-- of its own rather than a column there: a server from before this lists every row of
-- `friend_requests` as a request to answer, and would have shown the declined ones again.
--
-- One row per direction. `withdrawn`: the sender has cancelled it since, so it is off their Sent
-- list too (see `DECLINE_LIVE` in repo.ts for what the sender is shown).
--
-- LOCKS: creates an empty table. The two foreign keys take a brief lock on `profiles` that waits
-- for writes in progress and holds up none for longer than the catalog change.
set local lock_timeout = '5s';
create table if not exists friend_declines (
  from_user_id text        not null references profiles(user_id) on delete cascade,
  to_user_id   text        not null references profiles(user_id) on delete cascade,
  created_at   timestamptz not null default now(),
  declined_at  timestamptz not null default now(),
  withdrawn    boolean     not null default false,
  primary key (from_user_id, to_user_id)
);
create index if not exists friend_declines_to_idx on friend_declines (to_user_id);

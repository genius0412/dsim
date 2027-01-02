-- 0068 — A DRAWN MATCH IS A TIE: `match_participants.won` may be null
--
-- Both sides of a tie were stored `won = false`, so each read as a loss. Null now means a tie; the
-- rows already stored follow in 0069, in their own transaction so this lock is not held for them.
--
-- LOCKS: match_participants, exclusively, for a catalog change (no rewrite, no scan). A server from
-- before this still writes false for a tie, and reads a null as neither a win nor a loss in the
-- history and as a loss in the W–L record, which is what it showed already.
set local lock_timeout = '5s';
alter table match_participants alter column won drop not null;

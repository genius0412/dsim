-- 0066 — RANKED DECAY (`src/rankedDecay.ts`)
--
-- A board rating is the skill rating minus points lost to time away. `rating` keeps meaning the
-- skill rating; these three columns are the state the decay is worked out from when a board is
-- read, so nothing has to run on a timer. NULL `decay_at` = this row never decays (every board
-- that is not in DECAY_BOARDS, and every act and season closed before this).
--
-- `elo_history` carries the same three so an archived season shows the board it closed on.
-- `matches.decay_counts` says whether a ranked match counted for decay (NULL = the board does
-- not decay); it is how the same opponent is counted once per 14 days.
--
-- Rolling the server back leaves every column unread and every rating as it was.
set local lock_timeout = '5s';
alter table elo_ratings add column if not exists decay_points double precision not null default 0;
alter table elo_ratings add column if not exists protected_until timestamptz;
alter table elo_ratings add column if not exists decay_at timestamptz;
alter table elo_history add column if not exists decay_points double precision not null default 0;
alter table elo_history add column if not exists protected_until timestamptz;
alter table elo_history add column if not exists decay_at timestamptz;
alter table matches add column if not exists decay_counts boolean;

-- EVERYBODY STARTS WITH A FULL BANK (PROTECT_DAYS_MAX), however long they have been away, so no
-- rating moves on the day this ships. The live act of the one board that decays.
update elo_ratings e
   set protected_until = now() + interval '21 days', decay_at = now()
  from seasons s
 where s.game = e.game and s.act = e.act and s.active
   and e.game = 'biobuzz' and e.mode = '1v1' and e.decay_at is null;
-- the live season's snapshot too, or a season that closed before a player's next match would
-- archive them with no decay at all
update elo_history h
   set protected_until = now() + interval '21 days', decay_at = now()
  from seasons s
 where s.game = h.game and s.balance_version = h.balance_version and s.active
   and h.game = 'biobuzz' and h.mode = '1v1' and h.decay_at is null;

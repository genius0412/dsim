-- 0069 — THE TIES ALREADY STORED (0068)
--
-- Every seat carries its alliance's total, so a tie is a match whose two sides have the same score.
-- A match with one side left (its other player deleted their account before 0067) cannot be told
-- apart from a loss and is left alone.
--
-- LOCKS: no table lock; only the tied rows, and only until this commits. One hash join over the
-- table, a few seconds at a million rows. Safe to run again, and worth it if a server from before
-- 0068 was still finishing matches after this ran.
update match_participants mp
   set won = null
  from match_participants o
 where o.match_id = mp.match_id
   and o.alliance <> mp.alliance
   and o.score = mp.score
   and mp.won = false;

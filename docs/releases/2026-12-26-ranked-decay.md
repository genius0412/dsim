# Ranked decay: patch note (2026-12-26)

One `patch` announcement (`docs/patch-notes.md`), BIOBUZZ only, because no other board decays.
**Not published.** Publish it after the deploy that carries migration 0066, never before: a note is
live for every client the moment it is posted.

`BALANCE_VERSION` and `SIM_VERSION` do not move, so no board, record, season or replay resets.

---

- kind: `patch`
- title: `BIOBUZZ · Ranked 1v1 decay`
- tagline: empty

~~~markdown
- **A 1v1 rating above 1200 now drops while you are away.** One ranked match a week keeps it.
- **Nobody loses anything today.** Every player starts with 21 days before decay can begin.
- **Whatever you lose, you can win back in five matches or fewer.**

## How decay works

- **Each ranked match gives you 7 days without decay**, and you can bank up to 21.
- **After that you lose 1% a day of what you have above 1200.** At 1700 that is 5 points on the first day. At 1300 it is 1.
- **Decay stops at 250 points and never takes you below 1200.**
- **Each ranked match wins back 50 lost points**, whether you win it or lose it.

## What counts

- **Matches from the ranked queue count.** Private matches against a friend still move your rating, but they do not stop decay or win it back.
- **The same opponent counts once every 14 days.**

## Your rating

- **Matchmaking ignores decay.** You are still matched on the rating you earned, and that is the rating the results screen shows.
- **The leaderboard shows what each player has lost** beside their rating. Your own row says how many days you have left.
- **2v2, DECODE and Chain Reaction ratings do not decay.** Records are unaffected.
~~~

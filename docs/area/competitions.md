<!-- governs: src/competition/**, server/competitions.ts, server/competitionRunner.ts, server/db/competitions.ts, server/db/migrations/0059_competitions.sql, server/db/migrations/0060_competition_rp.sql, src/net/competitions.ts, src/net/myCompetitions.ts, src/ui/Comp*.tsx, src/ui/Competitions.tsx, src/ui/compBits.tsx, src/ui/AdminCompetitions.tsx, src/ui/competitions.css, scripts/compsmoke.ts, scripts/compe2e.ts, scripts/compfuzz.ts -->
# Competitions — FTC-style events: registration, qualifications, rankings, alliance selection, playoffs

Migration 0059, built 2026-10-04. Staff run them today; the permission model is already the
one a public release needs. Server rules are in `docs/area/netcode.md` and `accounts.md` too;
this guide is what is true of competitions specifically.

---

## What is stored, and what is derived

The tables hold what was DECIDED: `competitions` (settings jsonb, the frozen `seed_order`, the
alliance-selection `selection` actions, the frozen playoff `alliances`), `competition_entries`,
`competition_matches` + `competition_match_slots`, `competition_series` (the bracket as built),
`competition_staff`, `competition_log`.

**Rankings, the live alliance selection, every series' wins, the next playoff match and the
placements are recomputed from those rows on every read** by the pure modules in
`src/competition/` (`rankings.ts`, `selection.ts`, `bracket.ts`). Never store a derived number:
a corrected result has to move everything downstream of it, and a second copy would not move.
The only exceptions are deliberate freezes, each written once by an organizer's action:
`rp_table` (start of qualifications, see "Ranking points"), `seed_order` (end of qualifications,
so a correction during selection cannot reshuffle captains), `alliances` (when the bracket is
built) and `placement` (when the competition completes).

Per match, 0060 adds what the ranking points are computed FROM, never the points themselves:
`facts` (what the game measured per alliance), `rp_rulings` (a referee's bonus-RP rulings),
`cards` (the sim's, per entry, from the played match) and `ref_cards` (a referee's). A null is
UNKNOWN, never zero: a forfeit, a result typed without them, or a row from before 0060.

`settings` is coerced on every read and write (`coerceCompSettings`). An unknown or out-of-range
field falls back to its default; a shape that cannot have a setting folds it (round robin and
swiss need one entry per alliance; alliance selection exists only for 2v2 solo entries).

## Who may do what

- **Creation is ONE policy, `mayCreate`** (`server/competitions.ts`), read from
  `COMPETITION_CREATORS`: unset/`admins` = site admins only (today), `signed-in` = any account in
  good standing, capped at three unfinished competitions. Opening creation up is that env var,
  not code. A competition an admin creates is `official`; anyone else's is not, and the pages say so.
- **Roles per competition** (`roleFor`): site admin (`ADMIN_IDS`) always; the creator when not an
  admin (`created_by`, an organizer); `competition_staff` rows (organizer or referee).
  `canManage` (admin, organizer) is the lifecycle, settings, entries, schedule, selection, staff
  and messages. `canReferee` adds referees, and is calling matches and ruling on them.
- **Every staff action by a site admin also writes `admin_audit`** (`competition.<action>`), per
  the console's rule; every action by anyone writes `competition_log`, public or staff-only.
- Public text (name, summary, team names) goes through `moderateName`, so a community competition
  later is moderated the way usernames are.

## The lifecycle

`draft → published → qualification → selection → playoffs → completed`, any of them `→ cancelled`.
**Every move is an organizer's action, never a timer** (a clock that started qualifications while
the organizer fixed the entrant list would be a bug with no undo). Times on the row (registration
window, check-in, start) GATE player actions and are displayed; they move nothing by themselves
(an edit before the start refuses a check-in that opens after it, and dates outside 2020 to 2100).
`quals.kind: 'none'` goes `published → selection` directly.

What locks when (the server refuses, the editor greys): game/format/team mode once anyone has
entered; capacity, the qualification settings and the ranking-point scheme (`settings.rp`) at
`qualification`; a custom scheme's points and tiebreakers at `selection`; the playoff settings at
`playoffs`. The editor merges `rp` one level deep, so a partial edit keeps the stored scheme.
⚠️ **A CHANGE TO `settings.quals` DELETES THE DRAWN SCHEDULE**, in the edit's own transaction: the start
checks who is in the schedule, not what it was drawn from, so it played the old format. A draw checks
the row under the same lock, so it cannot land on an event that has just started.

⚠️ **A SCHEDULE THE COMPETITION CANNOT HOLD IS REFUSED, NOT CUT** (2026-11-18). Every read of a
competition's matches is capped (`MATCH_READ_MAX`, 2,000), and it used to stop there without
saying so: a round robin of 64 entries is 2,016 matches, so its last matches were never played, and
past that the playoff matches fell off the read (qualifications sort first) and each series' next
match was inserted again on every pass. A draw is refused over `QUAL_MATCHES_MAX` (1,600,
`src/competition/schedule.ts`) with both numbers in the sentence: `drawQuals` counts a round robin
before drawing it (`roundRobinMatches`), and `drawSwiss` counts the rounds so far. Balanced and
Swiss never reach it (256 entries, 12 matches each is 1,536); a round robin fits 57 entries over one
cycle, 40 over two, 33 over three. The read now fails loudly past its cap instead of returning part.
It leaves out the playoff matches an older server voided over and over ("Nobody left to play it."),
which could fill it; `lastMatchNumber` counts them, so a new match never takes one of their numbers.
⚠️ **THE ENTRY READ IS CAPPED TOO, WITH WITHDRAWN ROWS LAST** (`listEntries`, `ENTRY_READ_MAX` 1,000).
Ordered by registration alone, what fell off past the cap was the people registering now, and the
capacity and "already entered" checks stopped seeing them. Entries that count are bounded (the
capacity, and the waitlist at the capacity again); withdrawn rows are not, one per account that ever
entered. A returning captain's old row is asked for directly (`withdrawnEntryOf`).

⚠️ **ENTERING IS NOT A LOOP** (`registerRoute`, 2026-11-18). A captain's withdraw of a pending duo
deletes the entry, so register and withdraw in a loop sent the named partner a new invitation, a
pop-up, every time, without limit. One account enters one competition at most 3 times in 10 minutes
(`REGISTER_MAX`, counted off the log's own `entry.register` lines, so it holds across machines), and
the same partner is TOLD once in that window (`invitedRecently`, read off their inbox): a later
register still makes the entry, which their first invitation opens. A partner with a block on the
captain in either direction (`friend_blocks`) cannot be named, in the sentence a suspension gets, as
a friend request does not say which it was.

**Starting qualifications needs a schedule drawn for exactly the entries that will play**
(registered, and checked in when check-in is required); an entry list that changed after the draw
is refused with "draw it again". Entries left out at the start become `withdrawn`. Until the start
`matchRoute` takes nothing but a note: a redraw deletes every qualification match, results included.

**`region`** is one of `HOST_REGIONS` (`server/regions.ts`, every region with a machine; not
`DEPLOY_REGIONS`, which leaves out `gru` and `jnb`). An unknown one already stored is hosted in the main region.

## A called match is a staged room

- **Calling** (`callMatch`) mints `<region>-cm<8 base36>` (`competitionRoomCode`), bumps the
  match's `attempt`, and stores the code on the row. **Nothing goes in `pending_matches`**: that
  table's reaper drops rows after 60 s, and a call waits minutes for its drivers.
- **The first join claims the call, exactly once** (`claimCompetitionRoom` →
  `db.claimRoom`, a conditional `claimed_at` update) and returns a `PendingMatch` with
  `ranked: false` and a `competition` tag (`CompetitionTag`, `server/matchTypes.ts`). The join
  path tries it for any code `isCompetitionRoomCode` recognises; `isStagedRoomCode` recognises the
  shape too, so a gone call is REFUSED (`match_gone`) rather than opened as an empty custom room.
  A failure AFTER the claim gives it back (`unclaimRoom`): the join path retries a read that
  throws, and a retry that found its own claim would refuse the match as over.
- ⚠️ **ONLY THE ROSTER TAKES A SEAT** (`joinRoom`, `server/index.ts`, 2026-11-18). The code is on the
  public competition page and nothing asked who was joining. The room starts only when the sockets
  connected equal the roster, so one stranger's seat cancelled the match at the deadline, and
  `competitionCallFailed` then forfeited an alliance or wrote a no-show against a driver kept out
  of a full room. A join that is signed out, or signed in and not one of the match's drivers, is
  refused once the token is read. A stranger's join can still be the one that claims the call; the
  room is not abandonable, so it stays for its drivers. Watching is unchanged.
  `scripts/compe2e.ts` sends both strangers in first and leaves them connected.
- ⚠️ **THE ROOM HOLDS ITS SEATS WHILE IT WAITS** (`Room.detach`, phase `connecting`), clean close or
  not. A staged room used to drop a seat that closed before the strategy window, and with the last
  seat the ROOM — so a driver who reloaded the join screen, or went back to the competition page,
  left the call claimed with no room behind it, and every later join was refused as over (found in
  the browser, 2026-10-04; `scripts/compe2e.ts` now leaves and rejoins before the match). The wait
  is bounded by the call's own grace, and `absentRoster` counts a held seat as absent.
- **In the room** (`server/room.ts`): `applyPending` sets `ranked = !competition`, so nothing is
  rated and no standing is charged; the join grace is what is LEFT of the call's
  (`graceMs`, at least a minute); the strategy window is the ranked one, but **its deadline STARTS
  the match when every driver is present**, ready or not, instead of cancelling it; rematch votes
  and the host's return-to-lobby are ignored (a second match would be a result nobody called); the
  room keeps the server's channel rather than the first client's, so an alpha build in a stable
  competition cannot make its result unpersisted; a legacy client (no `strategy` cap) plays its own
  joined build, not the staged placeholder.
- **A finished match** reaches the competition through `persistMatch`, which archives it like a
  custom game and then calls `competitionMatchPlayed` **in a `finally`**, so no early return or
  failure on the archive path can strand a decided match. The write is conditional on the
  ATTEMPT: a room from a call the referee has since replaced finishes into nothing.
- **What the game measured rides with it.** A competition room asks the game's
  `GameSimModule.rankFacts` at three instants — the first tick after AUTO (`autoEnd`), the first
  TELEOP tick (`teleopStart`) and finalize — and merges them per alliance, the earliest instant
  winning a key (`Room.captureRankFacts`). Each game reports a number when its manual assesses
  it: INTO THE DEEP (Chain Reaction) counts the transition as TELEOP, DECODE and BIOBUZZ as AUTO.
  Every read is in a try/catch after the tick is recorded, so a hook that throws costs the facts
  (unknown), never a replay tick or the result. `MatchOutcome.rankFacts` and `.cards` (every
  carded driver) exist on competition outcomes only; neither is in `ReplayResult`, which is the
  client's wire shape.
- **A call that never became a match** (no-show at the grace, a bail, unready) reaches it
  through the dodge report: `cancelPending` fires `onDodge` for a competition room even with no
  culprit, carrying the tag, and `persistDodges` routes it to `competitionCallFailed` and returns
  no verdict. **Only an absent driver is at fault.** The room also reports, as `unready`, the drivers
  who were there and had not pressed Ready; the match could not have started for them, so they are
  ignored. `noShow: 'forfeit'` with somebody absent on one alliance forfeits it, and disqualifies the
  entries that never connected or left (G208/G203: a no-show is DQ'd from the match). With somebody
  absent on both, the alliance with nobody there forfeits; anything else is as below.
- `LiveRoom.competition` makes the room public in Watch Live and labels it; the competition page
  joins the live list by room code to show a called match as live.
- **Wire, all additive:** `strategyStart.competition` and `LiveRoom.competition`. An older client
  shows the ranked window with "Unranked" chips; an older server never sends them.

## An event always finishes

`scripts/compfuzz.ts` plays random events whose players leave at every stage; every one has to end.
The rules it holds (2026-12-30):

- **Gone.** A match with nobody left on either side is decided, not called or drawn again
  (`settleEmpty`): void in qualifications, and in the playoffs to the better seed. `afterResult` runs
  next, so the round or the series moves on.
- **Absent.** A failed call never blocks auto-calling. Under "The referee decides" a match a driver
  missed waits (`isHeld`: its `call_note` is the mark, `held` on the wire, and the run panel lists it)
  until a referee acts or an alliance leaves. Under "Their alliance forfeits", nobody there on either
  side is `settleEmpty` at once, as one absent alliance forfeits at once.
- **Nobody's fault.** ⚠️ **NOBODY WHO CAME LOSES BY FORFEIT FOR WHAT THE SERVER DID.** A room that closed (under both
  rules), or a match with somebody there and somebody missing on both sides (under forfeit), is called again
  behind the other matches, `CALL_TRIES` times: then `settleEmpty`, or the referee. A playoff match whose last failure is a closed room goes to the referee under
  both rules (`ROOM_STUCK`), never to the better seed. `putBack` marks the
  log lines that count with the rule they happened under, so a failure from before staff changed the
  rule, a referee's own cancel, and a line from an older version do not count. A call that was open
  while the runner had a gap (`runnerUp`: a restart, or the database away) is made again and never counts.
  So is one a closed site (0051, scope `site`) kept a driver out of (`shutOut`), and auto-calling skips a
  match whose drivers it keeps out: with "Their alliance forfeits" a closure used to decide the whole event.
  A bypass group passes, so testers in a closed site are called as usual.
  The server's own void, forfeit or uncall of a call nobody joined is refused if somebody has joined since.
- **Left during selection.** `selectionLog` adds a `leave` (or, reinstated, a `return`) line to the pick
  log for whoever left since the last pick; the next pick stores it, and Undo drops it with that pick, so
  one put back before the next pick has the old place and later goes last. ⚠️ Its `entry` is MINUS the id: a
  server from before these lines reads every kind but `decline` as a pick, and skips an id it does not know.
  An alliance left empty dissolves and the next seed is a captain, one left with a partner has that
  partner as captain, picking again, though never from an alliance that is already full.
  With nobody left to pick the playoffs start with the alliances there are, and byes; serpentine leaves
  the lowest seeds without a partner. Starting the playoffs with them switched off is refused.
- **Too few to pair.** Swiss with fewer than two entries draws no round, and ending qualifications does
  not ask for the missing ones.
- **Nobody who left is written as champion.** A final both sides left completes with none.

The organizer still ends qualifications and starts the playoffs: these rules make the buttons work,
they do not press them. The runner also draws a Swiss round a restart left undrawn.

## The runner

`server/competitionRunner.ts` runs `runnerPass` (put dead calls back on the schedule, or under "Their
alliance forfeits" settle one nobody joined; make sure every ready playoff series has its next match;
auto-call where enabled) **on the matchmaker's machine
only, and only while a competition is running**: one read at boot, then any API request that
touches a running competition wakes it, and the first pass that finds nothing running sends it back
to sleep. This is the IDLE MEANS SILENT rule (`server/index.ts`): Neon bills the hours it is
awake. Every call and result write is conditional, so a second runner could only waste queries.
It relies on HTTP reaching the matchmaker region through the primary router
(`router/primaryRouter.mjs` answers every request with a `fly-replay` to that region): a request that
touches a running competition is what wakes the runner. If the router is ever removed, add a
`fly-replay` to the matchmaker's region for `/api/competitions*`, or a satellite would take those
requests and the runner would stay asleep (merge audit, 2026-11-26).

Auto-calling calls the earliest scheduled matches whose drivers are free and rested, up to
`maxConcurrent`, looking a little past the head of the queue (`2 × maxConcurrent`) so one busy
driver does not stall everyone behind them.

## Playoffs

`buildBracket` makes the series (single or double elimination, 2/4/8/16 alliances, best-of per
series and for the final; double elimination has no bracket reset). `afterResult` runs under the
competition's row lock (`lockCompetition`) so the runner, a room's result and a referee cannot
insert the same next match twice. **A playoff result may not change once a later match was
played on it** (`playoffGuard`, refused with a sentence); an UNPLAYED later match whose sides no
longer agree with its series is deleted and re-created. When the final is decided the competition
completes itself: placements from the bracket, everyone else after them in seed order. Cancelling reads
no matches, so it works on a competition whose matches cannot be read.

## Ranking points — the Competition Manual

`src/competition/manual.ts` holds each game's table: win/tie/loss, the bonus RPs with their
thresholds per event level (Table 10-3), and the Table 13-1 tiebreakers. Its header says where
every reading comes from (manual text, an official Q&A answer, or arithmetic). DECODE and BIOBUZZ
use their own manuals; **Chain Reaction's manual has no ranking rules, so DSIM uses INTO THE DEEP's**
(win 2, tie 1, no bonus RPs).

- **Two schemes** (`settings.rp.scheme`). `cm` applies the game's table; `custom` is the
  organizer's win/tie/loss and tiebreakers with no bonus RPs. **A settings object without `rp` is
  `custom`** — every competition before 0060, and a create from an older client — so nothing that
  existed re-ranks. A new competition starts at `cm`. A game with no table is `custom`.
- **Frozen at the start.** Moving to `qualification` under `cm` writes the resolved table
  (`effectiveRanking`) into `competitions.rp_table`, and every later read ranks by that copy. It
  is built from the row under its lock: a settings edit saved after the request read them refuses
  the start ("Refresh and try again"), so the table always matches the stored settings. A
  Team Update edit of `manual.ts` reaches only events that start after it; a finished event keeps
  agreeing with its placements. A malformed frozen copy is ignored whole (`frozenOf`).
- **Bonus RPs come from `facts`.** `bonusEarned`: an "ineligible" ruling beats everything (Table
  10-4), then an award (a referee's, or the sim's own `patternAward` from DECODE's G417), then the
  measure against the threshold. Unknown facts earn nothing. Rulings are offered only where the
  manual has a rule that makes them: DECODE Pattern (award, ineligible) and Goal (ineligible).
- **DQ.** `effectiveDq` (derived on read) decides who takes nothing from a match: `match.dq` (a
  referee, a no-show, an entry not registered when the match was played — written with the
  result), a red card, two yellows in one match, a yellow while carrying one (§10.6.1, ordered by
  `finished_at`, which is the FIRST decision and survives a correction), or a card from a surrogate
  appearance, which lands on the entry's previous counted match (the next, when there is none
  earlier). A DQ'd entry takes 0 RP and its partner keeps the alliance's (T601). Under `cm` a DQ
  "contributes 0 to all sort criteria": a 0 in every average, counted in the denominator. Under
  `custom` it stays out of the averages, as before.
- **A forfeit** is DSIM's, not the manual's (the manual plays the match). The side present takes
  the win RP only; no bonus, no facts, out of every average.
- **One robot an alliance cannot reach** DECODE's Movement or BIOBUZZ's Swarm threshold (13 points
  is one robot's most, below 16). `unreachableBonus` lets the editor and the overview say so;
  nothing changes behind the organizer's back, and `custom` thresholds are there for it.
- **The in-match results screen stays RP-free**, competition matches included (owner, 2026-09-21).

## What a referee can and cannot change

Forfeit (optionally disqualifying the absent entries), enter or correct a result (with a public
reason; fouls given cannot exceed the score), void, reset (the result, its facts, rulings and both
kinds of card, AND its archived match and replay are cleared; the log names the referee cards
dropped), disqualify an entry in one match. On a decided qualification match a referee can also
patch the `facts` (one key at a time, null deletes), rule on a bonus RP, and show or withdraw a
card. Each of those needs a reason, is conditional on the match's `attempt` and status ("The match
changed. Refresh."; a reset and a void each start a new attempt, so a ruling from before one never
lands on a result entered after it), writes a log line, and tells the drivers whose ranking points changed
(`competition.rp`) or who were carded (`competition.card`). **A finished or cancelled
competition's results are final** (`matchRoute` refuses everything but a note): its placements
were written once from them. ⚠️ **THE STAFF ENTRY ACTIONS FOLLOW STATE TOO** (`entryActionRefusal`,
`server/competitions.ts`, merge audit 2026-11-26): a `completed` or `cancelled` competition takes no
`disqualify`, `remove` or `reinstate` (409, "its entries are final": a removal there would also notify
a player about an event that is over), and `reinstate` works only on a `disqualified` or `withdrawn`
entry (on a registered one it only wrote a log line, and on a waitlisted or pending one it let an entry
past the capacity, or a duo past its partner's acceptance, with no check). It also refuses an entry one
of whose players is in another one, a duo without both players, one past the capacity before the start, and
after it one that was never in the draw (`drawnEntries`; `neverDrawn` hides the button). Note, seed, rename, check-in,
`promote` and `demote` are corrections a referee may need at any time and are not restricted here
(`promote` and `demote` check their own state). A qualification draw's seed (the competition's plus
`Date.now()`) is NOT stored, so a re-draw differs and a draw cannot be reproduced: the matches rows are
the record (a Swiss round uses the seed plus the round, and can be). The waitlist is capped at the capacity, and nobody comes off it once
qualifications start (they would hold a place and have no matches).

⚠️ **A NOTE WRITES THE NOTE ALONE** (`setMatchNote`, 2026-11-18). It went through a status write
handed the status this request read before its other queries, so a result landing in between was
put back to `called`, and a reset back to `done` with no result. A write that changes one column
names that column and no other. `npm run dbtest` stages the race at the pool.

**A moderator's misscore correction does not reach a competition match.** `/api/admin/match`
refuses it with "<label> of <name> is corrected by its referees, from the match desk." and the
replay rail says the same: the archived row and the competition's result would disagree.

## Privacy, accounts, notices

- **Competition match replays are public** (`replayAccess` kind `competition`, while the
  competition is not a draft). Registration says so beside the button.
- **Account deletion keeps the entry and drops the name**: `user_id`/`partner_id` are SET NULL by
  the cascade so a played schedule keeps both sides, and `deleteAccount` renames the captain's
  entries 'Deleted account'.
- Notices (`src/notices.ts`, `competition.*`): invite, promoted off the waitlist, removed or
  disqualified, a result CHANGED (corrected, forfeited, voided, reset — a first result entered by
  hand is not news, any more than a played one), a card (a referee's, or the sim's when it cost a
  match), ranking points for a match changed by a ruling or a facts edit, the final placement,
  cancelled, and an organizer's message. The pop-up says "Competitions", not "From the moderators", for these.
- The account export carries the account's entries and staff rows, and every card and DQ against
  its entries (`competitionDiscipline`); `deleteAccount` deletes the replays of every match the
  account played, competition matches included.
- **Deletion also takes the name out of the competition log.** A line about an entry carries its
  id and the accounts it is about (`entry`, `users`); `deleteAccount` finds the account's entries
  by both, so an entry row deleted before the start (removed, a pending duo withdrawn, replaced by
  a re-add) is found too, and an entry still captained by someone else is not. It replaces `name`
  (a rename's `from`/`to`), and by position against their ids a forfeit's `dq` (`dqEntries`), a
  failed call's `who` (`whoEntries`), the champions (`championEntries`) and a reset's `cards`. A
  failed call's public match note names the alliance only ("Blue did not connect."); its staff-only
  `call_note` names the drivers until the next call, a reset, a void or the deletion of an account in the match (`deleteAccount` nulls `call_note` on every match the account was in, as captain or partner, before the
  entry rename). Lines written before these ids existed keep
  their names. `users` never leaves the server (`detailOf` drops it).
- A CALLED match is not a notice (it is time-critical): the call bar says it for exactly as long as
  it is true.

## Client

- **The pages are ONE lazy chunk** (`Competitions-*.js`, `bundleaudit` route `competitions`). Main
  carries only the call bar (`CompCallBar.tsx`, the queue bar's look), `myCompetitions.ts` and
  `clock.ts`. ⚠️ **A module imported by two lazy chunks becomes a third chunk `bundleaudit` cannot
  route** — which is why the pages have `compBits.tsx` instead of `adminBits`, and the console's
  tab (`AdminCompetitions.tsx`) fetches on its own instead of importing `net/competitions.ts`.
- Routes: `/competitions`, `/competitions/new`, `/competitions/<slug>[/<tab>]`,
  `/competitions/<slug>/edit`, and `/competitions/<slug>/play` (full screen, outside the shell, like
  ranked). A finished match returns to the competition's Matches tab (`compReturnRef`).
- On a phone the rail says "Events" and its Back is Home, as on every phone page (`docs/area/ui.md`); the
  page's own "← Competitions" is hidden there, so there are never two.
- `manual.ts`, `rankings.ts` and `copy.ts` are imported only from the pages and `src/competition/`;
  the games report their numbers with string-literal keys, and `scripts/smoke.ts` checks they match
  the tables. The rankings table (`.ds-comp-rank`) has a width floor and folds the bonus columns
  into a sub-line on phones. The match desk's ranking form sends only what changed, keyed on the
  match's attempt.
- ⚠️ **A COUNTDOWN'S SERVER CLOCK SKEW IS MEASURED ONCE PER FETCHED PAYLOAD** (`CompDetail`,
  `CompMatchPlay`: `skew` is a `useMemo` on the data, merge audit 2026-11-26). Re-deriving
  `data.now - Date.now()` on every render cancels the page's own 1 s clock (`now + skew` becomes the
  payload's `now` again) and freezes the countdown between polls; the `useMemo` keeps the offset
  from the payload and lets the clock run.
- ⚠️ **`entryOpenMatches` PUTS THE CALLED MATCH FIRST.** It reads two of an entry's open matches, and a held
  match stays open while later ones are called: in number order, a player with two behind them was never told.
- The call bar polls `/api/competitions/me` only while there is something to ask about: once on
  sign-in, every 2 min during registration, every 10 s while a competition is running, every 5 s
  while a match is called; never while hidden or idle.

## Tests

`npm run test:comp` (`scripts/compsmoke.ts`, the pure modules: the manual tables, every bonus at
its threshold edge, card escalation, both DQ rules); `npm run dbtest` ("competition:" and
"competition rp": the routes through `competitionTestApi`, the room half, the runner, the cascade,
the freeze, the new actions); `npm test` (the three games' `rankFacts`, a competition room's
captured facts and cards, the new notices). Both are kept out
of `npm test` for the matchmaker's reason. **`npx tsx scripts/compe2e.ts`** (about five minutes)
runs the real server on PGlite with two socket clients: a called match played out at real time, a
leave-and-rejoin while it waits, a no-show, a forfeit, completion. **`npm run compfuzz`**
(300 events, about four minutes; `npm run compfuzz -- 300 41` picks the seed) after changing how a match is called or settled; `dbtest` plays 30. `npm run adminharness` seeds a
competition in every state for clicking through.

## Opening creation to the public — what is left

`COMPETITION_CREATORS=signed-in` turns it on. Before that: a report button for a competition page,
a staff "unpublish" that the organizer cannot undo, and a per-creator rate limit on messages wider
than the 30 s one per competition.

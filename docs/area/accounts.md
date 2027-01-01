<!-- governs: server/db/**, server/ranked.ts, server/ratingRecalc.ts, server/matchmaking.ts, server/persist.ts, server/standing.ts, server/watch.ts, src/lib/**, src/standing.ts, src/awards.ts, src/badges.ts, src/rewards.ts, src/dodge.ts, src/rankedDecay.ts, src/report.ts, src/notices.ts, server/notices.ts, src/playtime.ts, src/eventToasts.ts, src/wrapped.ts, server/communityEvents.ts, server/usernameAdopt.ts, server/usernameRules.ts, src/ui/Leaderboard.tsx, src/ui/Admin.tsx -->
# Accounts, ranked, leaderboards, records, staff roles

Glicko-2, per-game boards and periods, the badge rules, challenges and the party token, and the background ranked queue.

*Split out of `CLAUDE.md` on 2026-09-16, **verbatim** — CLAUDE.md is loaded into every
session and this is not needed by most of them. The `governs:` line above is read by
`scripts/docaudit.mjs` and by the editor hook, so keep it accurate when paths move.*

---

## Accounts / ranked / leaderboards / records

Neon Postgres via `server/db/` (`repo.ts` + `migrations/`), written at match end OFF the hot
path. **Ranked is Glicko-2** (`server/ranked.ts`: rating + RD + volatility, `SCALE 173.7178`,
`CENTER 1500`, provisional RD shown with "?"), decided AFTER the score SETTLES
(the match finalizes only once the field has come to REST — `src/sim/settle.ts`, each game's
`GameSimModule.settled`, a 0.5 s hold and a 10 s cap — and the results screen reveals only on
that finalized score); an opponent who
LEAVES mid-match is retained (`departed`) so the match still rates. **SOLO RECORD RUNS**
(score-attack): results show NET score (earned − own penalties), no opponent/winner, and
PB / WR / global rank per **mode × drivetrain × season**. Boards, records, and Act→Season
periods are **keyed per game**, so DECODE and CR never share a leaderboard.
**A DUO BOARD ENTRY IS THE UNORDERED PAIR** (`entryCols` in `repo.ts`, 2026-11-01). A duo run is
one row keyed on whichever driver the room seated first (`user_id`) with the other as
`partner_id`, so keying on `user_id` listed the same two people twice with the names swapped.
The board, `personalBest`/`recordRank` (persist passes the partner), `getUserStats` (a run
counts for the driver seated second too), the admin list and the records feed all key on
`least`/`greatest` of the two ids. One person with two partners is two entries.
**A DUO RECORD STORES BOTH DRIVERS' ASSISTS** (`RecordConfig.partnerAssists`, 2026-11-01): it
kept the partner's build but only the first driver's assists, so the board showed nothing for how
the partner drove. Migration 0064 backfills older runs from the replay's `setups`, matching the
partner's setup by BUILD (`partnerSpec`, names aside) and the other setup to `spec`, never by
position: a replay names no account and a reconnect reorders participants. Identical builds
driven differently stay unknown, and the board says "Driving settings weren’t saved for this run."
On the board each duo sheet is headed "Driven by …" and the pair shares row heights (subgrid).
**TIES SHARE THE PLACE** (owner, 2026-11-01): every rank is `rank()` over score, so 1, 2, 2, 4
on the board (`BoardRow.rank`), after a run, on the profile, in the feed and in the awards;
within a tie the earlier run is listed first. Covered in `npm run dbtest` ("duo board:",
"ties:") and `npm test` ("feed:").
**A RECORD BOARD IS ALSO ONE PHYSICS** (owner ruling, 2026-09-18): every server-connected match
of a game that can step 3D runs 3D (`Room.physics` / `serverPhysics`), so the board shows 3D runs
only. `boardPhysics` in `repo.ts` is the single predicate and it is applied by the DATA LAYER,
not by a caller — `recordLeaderboard`, `personalBest`, `recordRank` and `getUserStats`'s record
half all read it, because the era filter used to be an optional argument that `/api/records`
filled from a QUERY PARAMETER and every path that forgot to ask silently mixed both eras. The
filter sits INSIDE the per-player `best` CTE: filtering after it would find a player's 2D
personal best, reject it, and leave them off a board they have a legitimate 3D score on.
**THE ERA IS PER SEASON** (owner, 2026-09-24: "BIOBUZZ Act 1's 2D records should NOT get
filtered off the boards"). The LIVE season is the live solve; an ARCHIVED season is the solve
most of its rows were played on, so Act 1 reads as a 2D board and pays its record awards off it.
Reading it as `'3d'` emptied the board and claimed the period with zero winners, permanently.
`/api/records` echoes the era and `Leaderboard.tsx` keeps rows of that era.
`submitRecord` refuses a 2D container at the table, read off the replay and never off a body.
Pre-ruling 2D rows are KEPT (no season reset); they just stop appearing. Covered in
`npm run dbtest`.
**RECORD CATEGORIES AND WINDOWS** (rooms plan M5/M7, 2026-10-08, migration 0062). `/api/records`
takes `category` (`total` default, `auto`, `teleop`) and `window` (`season` default, `day`,
`week`, `month`, `all`), echoing both plus `windowStart`/`resetsAt`; an older client sends neither
and gets what it always did. A run's `auto_score`/`teleop_score` are the NET points of each period,
captured in the room (`Room.recordSplit`, `MatchOutcome.split`): the game's own `auto` fact read at
the instant THAT game counts AUTO at (Chain `autoEnd`; BIOBUZZ and DECODE by `teleopStart`, because
they book the transition as AUTO), the fouls handed over at the same instant come off AUTO, and
TELEOP is the rest; a run whose net total is 0 (a void) is 0 in both. A row from before 0062 has
null splits and stays off the Auto/TeleOp boards, and `personalBest`/`recordRank`/the awards stay
Total/Season. **`run_length` (0063)**: an auto-only run (`replays.run_length`, `records.run_length`, default `'full'`) is read ONLY by the Auto board (`category=auto` reads every row); every other reader — Total, TeleOp, `personalBest`, `recordRank`, `getUserStats` — filters `run_length = 'full'`, inside `best`. `persistMatch` reads it off the REPLAY, stores `auto_score = score`, and returns no PB/rank reveal for it. The records feed (`recentRecords`) reads full runs only, like the board and `isNewWorldRecord` (2026-11-18: a 30-point auto run was a quiet board's "new No.1" there). Match history still lists auto-only rows unlabelled. The category column is a closed map (`CATEGORY_COLUMN`), never request text.
Windows roll over at **08:00 UTC** (day; Monday week; the 1st for month, `server/boardWindow.ts`),
computed by the SERVER; they sit inside the current season, so one era. `all` (lifetime) drops the
season filter but keeps ONE physics inside `best` (the live era, or `era=2d|3d` for a game with
both), so 2D and 3D never share a board. `$1` stays in the lifetime SQL as `$1::int is null`:
Postgres rejects a parameter it cannot type. Not built: `run_length` and the auto-only filters
(M6, the column arrives with the first auto-only run), a response cache, the one-query personal
rank. Covered in `npm test` ("split:", "window:") and `npm run dbtest` ("category:", "window:",
"lifetime:").
**ADMIN MENU** (`src/ui/Admin.tsx`, `/admin`) gated on the signed-in UUID (`ADMIN_USER_IDS`;
the server enforces every action independently). **VERSION GATE**: a new build is detected
(`__BUILD_ID__` → `/version.json` poll) and forces a refresh when a player STARTS a run
(never mid-run) — no "play anyway", everyone must be on the same version for multiplayer.

### The admin console's own rules

Seven tabs — Live, Users, Moderation, Content, Server, Audit, Analytics — and the order is the
order of an incident. **APPEND a new tab, never reorder.** Tab + open account live in the URL
HASH (`#tab=users&user=<id>`), not the path or the query: `App.tsx` owns routing and
canonicalizes `pathname + search` on mount, so anything put there is stripped.

- ⚠️ **THE CANONICALIZE MUST CARRY THE HASH FORWARD** (`App.tsx`, `replaceState(canonical +
  location.hash)`). "The hash is ignored by all of it" was the design and was NOT true:
  `pathFor` emits neither a query nor a hash, so replacing the URL with it alone DELETED the
  fragment. The unprefixed `/admin` canonicalizes to `/decode/admin`, which is never equal, so
  every pasted console link was rewritten to a bare path before `Admin` mounted and opened on
  Live — the one thing the hash exists for. The QUERY still goes; `?token=` is captured at
  module load and must not survive.
- ⚠️ **THE WHOLE CONSOLE IS A LAZY CHUNK.** `App.tsx` `React.lazy`s `Admin`, which is the only
  boundary between this graph and the bundle a player downloads to drive a robot — `Admin.tsx`
  statically imports `AdminLive`, `AdminReports`, `AdminAudit`, `AdminUser`, `AdminStanding`
  and `adminBits`, so an eager import put all of them in `main` for everyone. `npm run
  bundleaudit` has an `admin` route so the console's growth is measured where it lands instead
  of falling into `other`, whose near-zero baseline means something else.

- ⚠️ **"(no profile)" WAS THREE DIFFERENT SITUATIONS WEARING ONE LABEL, and it is now one
  function** — `AccountName` (`src/ui/adminBits.tsx`), fed by `profileNames` in repo.ts. The
  bug: `adminPresence()` resolves handles by joining `profiles` over the HEARTBEAT rows, but
  `operatorSnapshot()` in `server/index.ts` assembles this machine's own snapshot from live
  socket state and `PresencePlayer` carries no name field at all (deliberately — a name on a
  5-second heartbeat goes stale the first time somebody is renamed). `mergeMachines` then
  REPLACES the database row for the local machine with that fresher, nameless one, throwing
  away the only names it had. On a single-region deploy that is every signed-in session, all
  the time. The route now resolves names for the local snapshot too, `known: false` says "there
  genuinely is no `profiles` row yet" (it is created lazily by `ensureProfile` on the API
  routes a client hits, not when its socket authenticates), and the client merge keeps the
  database row's names as a fallback for an OLDER SERVER — one Fly app serves every client.
- **EVERY MUTATING ADMIN ROUTE WRITES TO `admin_audit`** (migration 0041), in addition to
  whatever domain record it already keeps (`supporter_grants`, `standing_events.voided_by`,
  `match_score_corrections`, `player_reports.reviewed_by`). Those four carry the before/after a
  reversal needs; this one answers "what has this moderator done", "what has been done to this
  account", "what happened on Tuesday". No foreign key either side — an admin is an env id and
  a target may be deleted — so the log outlives the account it names. `writeAudit` NEVER
  THROWS into a route (same rule as `server/standing.ts`), the tab is read-only by
  construction, and the `secret` actor is the `ADMIN_SECRET` deploy-script path, not a person.
- **`admin_notes`** is a moderator's private note on an account. It could not go in
  `standing_events`, which is read BACK to the player (0036).
- **SUSPENSION (`profiles.suspended_until` / `suspended_reason`, migration 0043) IS THE ONLY
  LEVER THAT STOPS SOMEBODY PLAYING.** Everything else stops short: a forced rename takes a
  word off them, clearing their records takes the scores off the boards, and a standing charge
  locks RANKED only — by design, since it is the automatic penalty for leaving matches and is
  sized to heal on its own. **It is a DEADLINE, not a flag**, so a temporary suspension ends by
  ARRIVING rather than by a second human action nothing schedules; a permanent ban is a
  far-future date, which reads as a decision instead of an omission. `null` and an EXPIRED date
  both mean "not suspended" (`getSuspension`), and the gate fails OPEN for an unknown id, the
  same rule `emailGateRefusal` states. Enforced at TWO doors in `server/index.ts` — the room
  `join` and the ranked `queue` — with **no staged-room exemption**, unlike maintenance: the
  custom rooms are the point of it. The join door reads the database rather than a cache
  (maintenance is cached, deliberately) because the moment it matters most is the moment after
  a moderator presses the button. **The `reason` IS SHOWN TO THE PLAYER** at the door, so it is
  not the place for a private note — that is `admin_notes`, and the console says so beside the
  box. Format it with `suspensionLeft`, never `lockRemaining`: that one is the standing lock's
  minutes-and-hours scale and rendered a one-week ban as "168 hours".
  ⚠️ **A SANCTION OUTLIVES ACCOUNT DELETION** (`account_tombstones`, 0054). Deleting DSIM's data
  does not delete the Neon Auth identity, so the same id is signed in again a second later; a
  suspended or ranked-locked player used to be one DELETE away from a clean slate. `deleteAccount`
  leaves an opaque-id row (suspension deadline, standing score, lock — no reason text, no PII)
  only when there is a sanction to carry, `getSuspension` / `getStanding` answer from it while
  no profile exists, and `ensureProfile` re-applies and deletes it when the profile is re-created.
  The same row carries a supporter's UNUSED PAID MONTHS (0067): the end date and which payments pay for
  it, so a payment refunded after the deletion gives none back. `clearSpentRows` drops both once
  the date passes (boot, and hourly while anybody is on).
- ⚠️ **A DELETED PLAYER'S MATCHES BELONG TO A STAND-IN, AND A STAND-IN IS NOBODY.** `deleteAccount` moves
  the seats (and the rating charges and refunds, stripped to the points) to a `profiles` row
  `deleted:<random>`, "Deleted player", no username, one per deletion. The opponent keeps "300 – 250" and
  the act still recalculates. **Any new read that lists, counts, finds or opens players off `profiles` or
  `match_participants` leaves it out with `isStandIn` / `NOT_STAND_IN`**, and a read that prints a match
  shows `shownId`, never the row's own id. ⚠️ **It locks in the order every other writer does** (one
  deletion at a time, the rating and standing tables whole, the profile), so a new transaction that writes a
  rating or a standing and a row pointing at the profile takes the rating or standing row first. A save it
  overtakes, or that deadlocks, is run again (`onProfiles`, `server/persist.ts`). Deletions queue in the process
  before they take a connection, and one that waits 5 seconds for a lock throws `DeletionBusy`, whose
  sentence the player reads. `scripts/dbrace.ts` runs them against each other on a
  local Postgres. A duo record goes to the partner. What is kept is listed in
  `src/legalText.ts` and the delete panel: change them together.
- **The other four things a moderator can now do**, all on the account panel, all audited:
  **clear an abusive @username** (`clearUsername` — CLEARED, not set, so the account goes back
  through `UsernameGate` and the moderator is not choosing somebody's permanent public name);
  **delete an account** (the same `deleteAccount` the player's own button calls, refused for a
  staff id because `syncStaffRoles` would re-create the row at the next boot; the audit row is
  written BEFORE the delete, since afterwards there is no `profiles` row for the log's join to
  name); **read the reports it filed and received** (`listReportsBy` — ⚠️ `player_reports`
  cascades on BOTH parties, so a "filed" count is a FLOOR, not a total); and **flag a Ko-fi
  payment charged back** (`listKofiPayments` — the refund route is keyed by the TRANSACTION and
  the panel only ever showed GRANTS, which is why it had no caller at all; flagging does not
  revoke, which stays a second decision).
- **`GET /api/admin/user?id=` is the one read behind the user detail** — nine bounded queries
  in parallel. It answers for an id with NO profile row (`known: false`) rather than 404ing:
  that is the state somebody is looking at when they arrive from a session that said it was
  signed in.
- **EVERY LIST IS PAGED AND HARD-CAPPED IN THE DATA LAYER**, not by the route (the
  `boardPhysics` argument: a default a new call site cannot forget). `listAudit` caps at 200;
  `searchProfiles` takes an offset and is tie-broken on `user_id`, because `handle` is not
  unique and two people called "Player" otherwise page one row twice. Both `ilike` searches
  ESCAPE `% _ \` — a bare `%` used to enumerate every account on the service, and those rows
  carry the membership and the staff role.
- ⚠️ **THE MODERATOR'S RECORD LIST READS EXACTLY THE ROWS THE BOARD AND THE AWARDS READ**
  (`adminListRecords`, merge audit 2026-11-26): `run_length = 'full'` and the board's `boardPhysics`
  INSIDE `best` (a filter after it would pick a player's 2D or auto-only best, drop it, and hide the best
  that actually ranks), one entry per driver (solo) or per pair (duo, with `partnerId`/`partnerHandle`).
  It is the ONLY tool for cleaning a board before a roll pays it out as permanent badges, so a view that
  differs from the board is a cheater who keeps a podium. The delete confirms name the game and mode of
  the LOADED board, and "clear all" deletes every game and season and its text says so.
- **A DETAIL PANEL ANSWERS FOR ITS OWN ACCOUNT ONLY** (`AdminUser`, `AdminStanding`, F6). Both are keyed
  on the account id and drop a response that arrives after an unmount or an id change (a `latest`
  counter). The destructive buttons act on `userId`; what the panel prints must be that account's, or a
  moderator deletes one account while reading another's name.
- **POLLING PAUSES WHILE THE TAB IS HIDDEN** (`usePolled`). The console polled presence and
  maintenance at 5s and matches at 30s on bare intervals, forever: an admin tab left open
  behind an editor was by itself enough to keep the game server — which auto-stops when idle —
  permanently awake.

### Names, reports, the boot and account deletion (merge audit, 2026-11-26)

- **LINKING GITHUB OR DISCORD ENDS ON THE ACCOUNT PAGE** (`server/oauthLink.ts`, `/api/link/*`). The
  signed `state` is keyed from that provider's client secret, so any machine reads it and a deploy does not
  break a link in progress. The callback links nothing: it sends the browser to `/account` with the code and
  state in the fragment, the first script in `index.html` takes them out of the address, and `LinkedAccounts`
  posts them to `finish`, which requires the signed-in account to be the one that started. Signed out, or a
  different account: a sentence and no link. ⚠️ **Website first, then the server.** An old server links in
  its callback and the new page still words `?link=ok`; a new server with an old page shows "Couldn’t finish
  linking" and links nothing. A link started before this deploy and finished after it is refused once.
  ⚠️ **`APP_ORIGIN` IS REQUIRED**: unset, there is no known site to finish on, so the callback carries no code
  or state, links nothing and logs `[link] APP_ORIGIN is not set`.
- ⚠️ **THE HOSTED MODERATION BUDGET HAS TWO POOLS AND TWO BEHAVIOURS** (`server/moderation.ts`). The
  provider key's rate limit is one counter of 300 calls a minute. A PUBLIC probe
  (`moderateName(raw, { probe: true })`, used only by the unauthenticated `GET /api/username-available`)
  may spend 60 of them, counted inside the shared pool; past its own 60 it is answered unchecked WITHOUT
  touching the shared counter, so a flood of probes can never starve real claims (the claim re-checks,
  so the hint is all a probe can lose). A PERSISTENT claim (`/api/user/handle`, `/api/user/username`,
  competition public text through `cleanPublic`) that meets a spent pool gets
  `ModerationResult.budget: true` and is REFUSED with `NAME_CHECK_BUSY` (400); a provider failure stays
  fail-open and never sets `budget`. Match-end writes (`scrubName`, `scrubSpecNames`) stay fail-open on
  purpose: nobody is there to tell. **Any new public, unthrottled route that moderates a name must pass
  `probe: true`; any new route that stores a name must refuse on `r.budget`.**
- ⚠️ **EVERY NAME IS CHECKED WHEN IT IS WRITTEN, INCLUDING THE FIRST ONE** (2026-12-24). `ensureProfile`
  stored the sign-up token's name (or the EMAIL when it had none) with no check, so a slur typed as the
  account name went public. It goes through `firstHandle` now, which fails CLOSED to "Player": an address,
  a refused name, or one nobody could check. The hosted model's own `flagged` also misses one-word
  spellings, so a hate score of 0.25 refuses too (`HATE_REFUSE`, measured over every live name).
- ⚠️ **ONE NAME CLEANER, `cleanName` (`src/sim/cleanName.ts`), BEFORE ANY LENGTH CHECK.** Account, sign-up,
  admin rename, guest, watcher, robot (`coerceSpec`), team and competition names all go through it: no
  invisible, control or direction characters, and at least one visible one. A new door that stores or shows a
  name calls it too. Do not swap it for `\p{C}`: that breaks emoji families, Persian and Hindi. A joiner or an
  emoji selector stays only where it does something (`KEPT`), and the word list reads a name without any.
- **THE LIST REACHES OLD NAMES ONLY THROUGH THE SWEEP** (`server/db/nameSweep.ts`,
  `POST /api/admin/name-sweep`, admin or `ADMIN_SECRET`): a dry run lists the stored display names,
  usernames and record robot / team names the list refuses, and the names holding characters `cleanName`
  removes; `apply=1` renames, clears and rewrites them, audited. A hidden-character name becomes its
  cleaned self, or the @username (else "Player") when under two characters are left. `shared: true` means
  another account already shows the new name: the rename still happens, because display names are not unique.
  An @username is never set. Local list only, and never automatic: a person reads the dry run first. Run it after every
  change to `MODERATION_BLOCKLIST`. Stored replays are cleaned as they are read (`cleanStoredSpec`).
- ⚠️ **A `-word` ENTRY IS AN EXCEPTION** (a given name containing a starred word). A server older than
  2026-12-24 reads it as a word to BLOCK: deploy the code first, then set the list.
- **THE CLOUD WATCH** (`server/watch.ts`, `/api/watch/*`, 2026-12-24). An unattended hourly cloud job reads
  new names, misscore claims and player reports and rules on them through `scripts/watch.ts`. It reads text
  players typed, so ITS LIMITS ARE SERVER CODE, never prompt text: its own key (`WATCH_TOKEN`; unset = the
  routes 404, the off switch), a closed set of actions taking ids and numbers only (no route accepts free
  text, so nothing a player wrote can reach another player), a cap per action per 24 h counted from
  `admin_audit` under a lock with the row written BEFORE the action, never staff, no smite, no rating refund,
  a total moved by at most 60 and once per match, and an uphold only on two reporters with accounts older
  than a week. Everything it does is audited as `watch`; what it leaves for a person is a `watch.flag` row.
  `WATCH_SUMMARY_TOKEN` opens `/api/watch/summary` alone, which holds ids, closed codes and numbers and NO
  player-written text, because its reader can send email. **Never add a name or a claim to that answer.**
  `npm run dbtest` ("watch:") drives it as a job that believed a hostile claim.
- **The Ko-fi webhook token is compared as two sha256 digests with `timingSafeEqual`**
  (`server/api.ts`), so the compare takes the same time wherever the strings differ; a non-string token
  is a 401.
- ⚠️ **A REPORT CAN NAME A ROBOT'S LOOK** (`REPORT_REASONS` gained `look`, "Offensive robot picture or
  model", APPENDED so the others keep their order; `src/report.ts`). A look is never stored, so the
  SERVER names the robot: `Room.resolveReport` returns `robot: { id, name }` for an imported robot (the
  match's own setup for that robot id, else the seat's current spec; never anything the client sent) and
  `fileReport` stores `lookReportDetail(robot, detail)` (`[<name> <id>] <detail>`, cut to
  `REPORT_DETAIL_MAX`) so a moderator knows which robot. The room code and the reported account are on
  every row already. No migration: `player_reports.reason` has no check constraint. The moderation panel
  prints the label through `REPORT_LABELS`, with the raw key as the fallback for an older label table.
  An older server drops the reason like any unknown one. The wire half is `docs/area/netcode.md`.
- ⚠️ **A MIGRATION FILE IS ONE TRANSACTION, AND A BOOT THAT CANNOT FINISH SAYS SO** (F7). `migrate()` runs
  each file in one transaction, so `set local lock_timeout = '5s'` as the FIRST statement bounds every
  statement of the file: a long reader on `profiles`, `matches` or `records` fails the file instead of
  queueing every query behind its `ALTER`. 0059, 0061, 0062 and 0065 carry it, edited in place because
  none had run on production and `migrate()` keeps no checksum. **A migration that HAS run on production
  must never be edited.** Boot calls `migrateWithRetry` (3 retries, 20 s apart) and logs
  `[server] MIGRATIONS INCOMPLETE` when it gives up; the post-migrate chain (lockdown refresh, staff
  sync, the award job, the competition runner) starts only after a successful run, so a machine that gave
  up serves WITHOUT persisting records until it restarts. Watch for that log line after a deploy
  (`docs/deploy.md`: restart the machine and wait for `database ready`).
- **`deleteAccount` clears `competition_matches.call_note` on every match the account was in**, as
  captain OR partner (found through the slots while the entries still point at the account), before the
  entry rename: the note names who did not connect ("@x did not connect"), and after the delete the
  cascade has already nulled the link that finds it.

### The alpha's own database: only the sign-in is shared (2026-11-04)

⚠️ **"YOUR ACCOUNT WORKS ON THE ALPHA" IS HALF TRUE, AND THE CLOSED SCREEN SAID IT FOR WEEKS.**
Both apps' `NEON_AUTH_URL` is the same Neon Auth project, so the same email and password sign in
on both. Everything DSIM stores is per database, and `dsim-alpha`'s `DATABASE_URL` is the `alpha`
Neon branch, a child of `production` taken 2026-08-10 (one project, `dsim`). So the profile,
username, settings and saved robots (`profiles.settings`), records, ratings, match history,
badges and rewards on the alpha were the 2026-08-10 copy, plus whatever was done on the alpha.
- **`neon_auth` on the alpha branch is FROZEN at the branch point.** Neon Auth writes only the
  production branch's `neon_auth` schema: on 2026-11-04 production had 2,998 users and the alpha
  664, none created after 2026-08-10. The email gate reads `neon_auth."user"."emailVerified"`
  only when the token carries no `emailVerified` claim. Neon Auth's JWT does carry it (the
  default Better Auth payload; tokens live 15 minutes), so the gate's answer is the token's, and
  the table matters only if that ever changes, which the server logs once per process. Where it
  is read on the alpha it was 50 accounts behind (2026-11-04);
  `npm run sync:alpha -- --verified-only --apply` copies production's flag alone at any time
  (run that day: 50 corrected), and the full sync does it too.
- **`scripts/sync-alpha-db.ts` (`npm run sync:alpha`) copies production into the alpha**, one
  way, right after a promotion (runbook: `docs/deploy.md`). Upsert, production wins on the same
  key, ONE alpha transaction, production read in a read-only snapshot. It refuses unless both
  have applied the same migrations, which is only true right after a promotion.
  - **Copied:** `seasons`, `profiles`, `elo_ratings`, `elo_history`, `user_activity`,
    `account_standing`, `matches`, `match_participants`, `records`, `reward_periods`,
    `reward_grants` (not `team:*`), and `neon_auth."user"."emailVerified"`. Replay logs only with
    `--replays` (3.4 GB on production against ~100 MB for the rest); without it a copied row
    whose log is not on the alpha has no replay, the state a season purge leaves.
  - **Never written:** `access_members`, `maintenance`, `banners`, `admin_audit`, `admin_notes`,
    `announcements`, competitions, analytics, notices, reports, presence. Every alpha-only row
    in a copied table stays too, so tester access cannot be lost by a sync, even half-way.
  - **Kept from the alpha on a shared row:** `profiles.role` (each app's own `ADMIN_USER_IDS`
    projection) and, for an account IN USE there (an access group or staff), `profiles.settings`:
    the robot importer is alpha-only, so a tester's imported robots exist only in that blob.
  - **Bigserial tables are not copied**: after the split both branches hand out the same id to
    different rows, so "same key" stops meaning "same row".
  - **Deletions do not propagate.** A record cleared or an account deleted on production stays on
    the alpha; the dry run counts the alpha-only rows. A username production gives another account
    is cleared on the alpha holder, who picks a new one at the prompt.
- **Usernames also sync one profile at a time, between full syncs** (`server/usernameAdopt.ts`).
  On the alpha server only (`SERVER_CHANNEL=alpha`; inert on every other channel, no request and
  no write), `/api/status` for a signed-in caller whose alpha profile has no username asks
  production's public `GET /api/user/<id>` for the one that same id holds there, 2 s timeout, at
  most one attempt per id per 10 minutes per process, fire-and-forget. A value that passes
  `normalizeUsername` (`server/usernameRules.ts`, the claim route's validator) and the name
  moderation is written by `repo.adoptUsernameIfNull`, one statement that only fills a null; a
  unique violation leaves it null and the person picks one at the gate. Nothing else is copied.
  This is not an admin route: it carries the person's own choice, made by the same account.
  `PROD_API_BASE` overrides production's origin (default is the production game server).

### Lockdown and access groups (0023, 0051)

The one `maintenance` row is the LOCKDOWN. `server/siteState.ts` caches it (10 s) and owns the
rule; `lockdownPasses` in repo.ts is the pure form smoke and dbtest pin.

- **SCOPE.** `matches` is the old window: no new matches, menus stay. `site` closes the app:
  the client shows the closed screen, and the server also refuses spectating, LAN joins and
  every `/api` POST. A POST without `scope` means `matches` (older console, release curls).
- **WHO PASSES.** Admins (`ADMIN_USER_IDS`, the owner included) always. Otherwise membership
  of a group the lockdown lists in `bypass`. Nobody else, signed in or not.
- **WINDOW.** `startsAt` null = now, `endsAt` null = until lifted. Open-ended is allowed for
  both scopes; the alpha closure is one. A scheduled one announces itself and bites at its start.
- **THE DOORS** (all `lockdownRefusal`, `match` = either scope, `site` = site scope only):
  room `join` (match, staged rooms exempt), ranked `queue` (match), a room `start`/`restart`/
  rematch vote (match, staged rooms exempt; a lobby formed before the window cannot play
  through it), `lanHost` (match), `spectate` and `lanJoin` (site; `lanJoin` now carries an
  optional token), every non-GET in `handleApi` (site; exempt, `SITE_WRITE_EXEMPT`: the Ko-fi
  webhook, `/api/user/delete`, and a sign-up's own two writes, `/api/user/username` and
  `/api/user/accept-terms`). `rejoin` and `abandon` stay open: a match already running finishes
  and persists. Reads stay open.
  ⚠️ **THE `handleApi` DOOR SEES ONLY NON-GET REQUESTS, AND ONE GET WRITES** (merge audit, 2026-11-26).
  The account-link callback is a GET that stores a link, so it asks `lockdownRefusal(who.userId,
  'site')` itself and bounces to `/account?link=closed` (the client's one sentence for it ships with the
  site). Any future GET that writes needs the same line, because the blanket door will not catch it.
  ⚠️ **THE CLOSED ALPHA IS WHERE TESTERS MAKE THEIR ACCOUNTS** (2026-11-02). With the sign-up's two
  writes refused, every account made there arrived without the @username it chose or its terms
  acceptance, and the closed screen said only "This account doesn’t have access", which testers
  read as the sign-up failing. Now the writes land, `/api/status` sends a refused account its
  `access.username`, and the alpha's closed screen says to send that name to the team (the 20 s
  status poll lifts the screen after the grant). The alpha signs in with production's Neon Auth
  project, so "Create account" with an address that plays on playdsim.com is refused; the closed
  screen says the playdsim.com email and password work there and that the alpha keeps its own
  profile, records and robots (see "The alpha's own database" below), and the sign-up failure
  says to sign in if the address already has one, without confirming that it does.
- **ACCESS GROUPS** (`access_members`): `beta`, `dev`, `contributor`, keyed by USER ID and
  cascading with the profile. Granted by player tag (`resolvePlayerTag`: id, then @username,
  then display name; a shared display name is an error naming the @usernames), listed with
  today's handle. `POST /api/admin/access` (grant / revoke / bulk), each grant and revoke in
  `admin_audit` as `access.grant` / `access.revoke`. Cached 30 s per account; the granting
  machine drops its entry at once. **Each deployment has its own list**: alpha reads the alpha
  database. A tag that has never signed in on that site does not resolve: `GET /api/status`
  creates the profile, so signing in once on the closed screen is enough.
- **EACH GROUP GIVES A TEAM BADGE** (2026-10-24): `dev` → Developer, `beta` → Beta Tester,
  `contributor` → Contributor (`TEAM_BADGES`, `src/badges.ts`). Membership IS the badge, so there
  is no second list: `grantAccess` grants it (`grantTeamBadge`, key `team:<group>`, source `team`,
  PENDING like every reward) and `revokeAccess` revokes it, which re-counts the worn badges and
  takes it off the name. A re-join re-opens the same key, so it never counts past 1.
  `syncTeamBadges` runs at every boot after the award job and reconciles both ways (members who
  predate the badges, holders removed by hand). Per deployment like the groups: alpha's badges
  are alpha's. A team badge is listed in the picker and on Achievements only to its holders
  (`listedBadges`): it is given, not something to go and earn. `profiles.role` is untouched.
  Covered in `npm run dbtest` ("team badge:") and `npm test` ("team badges:").

**STAFF ROLES — owner + admin badges, and perks, DONE.** `profiles.role`
(`0020_staff_roles.sql`) is null | 'owner' | 'admin'. It is a **PROJECTION** of
`ADMIN_USER_IDS` / `OWNER_USER_ID` (`OWNER_USER_ID` defaults to the FIRST id in
`ADMIN_USER_IDS`), reconciled by `syncStaffRoles` once per boot after `migrate()` — the
env stays the source of truth; the column exists so the badge can be JOINED by the
leaderboard/roster queries instead of post-processed row by row (or the admin list
leaked to clients). **The sweep is SYMMETRIC** — an id removed from the env loses the
badge and the perks. **THE PERK IS ONE PREDICATE**: `SUPPORTER_COL` in repo.ts is read
by the ad gate, the cosmetic chassis colours, the saved-start cap, `/api/user/
entitlements` AND the badge, so `role in ('owner','admin')` is folded into that single
expression — never add a second "is staff entitled" check, extend that one. TWO places
deliberately keep the PAID predicate instead, because the entitled one would mislead
there: `searchProfiles` (the admin console's grant/revoke row — a colleague must not
read as a supporter with no expiry when you are deciding whether to comp months) and
the Donate page (staff get their own panel; the supporter one would say "through -"
and nag them to link a Ko-fi account that will never pay). `getSupporter` returns
`supporter: true` with `supporterUntil: null` for staff — that shape is intentional.
`LobbyPlayer.role` is **server-authored** exactly like `supporter` (a self-declared
"owner" beside a driver's name is an impersonation primitive). UI: ONE
`SupporterBadge` renders owner ★ > admin ◆ > supporter ♥ — exactly one, since staff are
also `supporter: true`. All three are ONE 128×128 SVG each drawn by `BadgeIcon` (disc and
glyph in one coordinate space; a CSS disc holding a separate glyph drifted); the earned
`stargazer` disc is drawn the same way, by `BadgeArt`. **Badge colours must be SATURATED IN BOTH THEMES**: the audit
checks the glyph against its own fill, NOT the badge against the card behind it, so the
lavender pastel (#34305c in dark) passed contrast while being invisible on the dark
panel. Distinguish by SHAPE as well as hue.
**ADMIN IS `--ds-staff`** (`shell.css` `:root`, cyan `#0e6f8e` light / `#6ec8e8` dark, with
`--ds-staff-ink`): off every other job — not alliance blue (admin was `--ds-blue-chip` once and
vanished on the results board's blue half), not the owner's `--ds-accent`, not the supporter's
`--ds-gold`. It INVERTS with its ink like the accent, so the ◆ disc (`.sup-badge.admin`) stays
saturated on both panels. The admin console's role label is the same hue as a text badge:
`.ds-badge.staff` (admin) / `.ds-badge.accent` (owner), in `AdminUser.tsx` and `adminBits.tsx`.
**THE BADGE GOES ON EVERY NAME**, and the failure mode is SILENT — a query that just
doesn't project the two columns still compiles and still renders, only bare, which is how
the ranked board sat badge-less next to a record board that was fine. So: `badgeCols(alias
[, prefix])` in repo.ts writes the pair once (the `prefix` form names a SECOND person in
the same row — a duo partner — as `partnerRole`/`partnerSupporter`, and `coalesce(…,false)`
is load-bearing on the LEFT JOIN a solo run takes), and client-side every row type
`extends BadgeFields` (`src/net/api.ts`) instead of re-declaring the fields. Surfaces
covered: both leaderboards (records incl. the duo partner + ranked, live AND archived),
career/profile (the `CareerPanel` name chip — the ONLY place My Stats prints who you are),
match history (every participant + record-run partners), friends/requests/challenges (both
directions), and username search. The friends poll used to skip the columns deliberately;
it no longer does — same already-joined row, and a badge that shows on the leaderboard but
not beside the same person in your friends list reads as a bug.
**A BADGE IS DECORATION BESIDE A NAME, NEVER PART OF ONE**: render it as a SIBLING of the
name element, because the name carries the hover underline (`.lb-name-h`, `.mh-player.link`)
and the ellipsis (`.fr-name`) — nested inside, it gets underlined with the name or
truncated with it. `.fr-nameline` exists for the stacked name-over-subline rows.
Tests: covered in `npm run dbtest` (which prints its own count — an exact number written
into this file goes stale the first time anyone adds a check, as the three that said 36 and
~61 had).

**AND THE WORN BADGES GO WITH IT.** Every surface that prints a name prints
`<SupporterBadge …/><BadgeMarks badges={…}/>`, in that order, as siblings of the name element:
both leaderboards, career, profile header, match history, friends + the request toast, the
lobby roster, the ranked strategy reveal and the Appearance preview. `BadgeMarks` is a component
for the reason the status disc is one: a surface that omits it still compiles and still renders,
only bare. `getProfile` projects `equipped_badges` (the profile row the room join already
reads), so `LobbyPlayer.badges` is server-authored beside `supporter`/`role` — a badge is a claim
to have won something. `sanitizePlayer` is an allowlist and `PlayerPatch` is a `Pick`, neither of
which names it, so a client cannot put it on the wire. `MatchDriver` carries `supporter`/`role`
for the results screen but deliberately **not** the badges: a driver there is one line with a
marqueeing name (`Seats` in `src/ui/Results.tsx`).
Two surfaces print no badge because they print no person: `DiscordLobbyList` (room codes and
seat counts) and `ChallengePicker` (a `@username` in its own dialog title, reached from a
friends row that already carries both).

**TITLES ARE GONE (migration 0049, owner 2026-09-24): "titles are now essentially the same thing
as badges … remove titles completely".** Every competitive grant had delivered a title AND a
badge for one finish. 0049 stripped title items from `reward_grants`, turned the star's
`title:stargazer` into the `stargazer` badge, moved whoever was WEARING a title onto its badge
(if held, and if a slot was free), and nulled `profiles.title` — the column stays, unread.
Which act or season a badge came from is its grant's `reason`, shown in the profile's trophy
case (`AwardList`, each row drawn with `awardBadge`). ⚠️ **One Fly app serves every client**, so
`/api/user/title` still answers (GET: nothing; POST: `null` only) and the reward routes still
send `title: null, earnedTitles: []` (`RETIRED_TITLE_FIELDS`, `server/api.ts`) — an old client
calls `earnedTitles.includes` unguarded. Remove both once no pre-0049 client can connect.

**REWARDS — EVERY GRANT IS CLAIMED, NEVER SILENT (migration 0048, 2026-09-22).** Owner: "Titles
should not ever silently get added UNLESS specified." Every badge and cosmetic an account is
given is a row in `reward_grants`, unique on `(user_id, grant_key)` where the key names the
reward and its period (`ranked:<game>:act<N>:<mode>`, `record:<game>:bv<N>`, `stargazer`).
- **PENDING DELIVERS NOTHING.** A pending grant's badge is not in `badgeCounts` and its cosmetic
  is not in `profiles.cosmetics`. `claimReward` applies it in one transaction. The claim dialog
  (`src/ui/RewardDialog.tsx`) is the only way in, mounted inside `AppShell` (never over a match),
  behind `TermsGate`/`UsernameGate` (its parents) and every other shell modal (`blocked`).
- **ONE CARD PER ITEM** (owner, 2026-09-24): the star gives a badge AND a decal, and one "Equip
  now" for both did not say which it wears. `grantCards` (`src/rewards.ts`) orders a grant's
  items, badges first; each is a card with its own Claim / Equip now. The FIRST card's answer
  claims the whole grant (`answerCard`, `rewardsStore.ts`, with `equip: false`); Equip now then
  wears that card's item only (a badge via `/api/user/badges`, a decal on the active robot). The
  claimed grant is held in `revealing` so its later cards still show once it leaves `pending`.
- **`grantReward` IS THE ONE DOOR.** Silent is a per-source CODE flag (`REWARD_SOURCES`, off unless
  a row says so); the only silent source is `legacy`. `grantCosmetic` is now the inventory write a
  claim makes, not a grant path. A revoked grant keeps its row (`revoked_at`), so a re-star re-opens
  the same key as pending instead of minting a second grant.
- **BADGES COUNT** (`src/badges.ts`). Eight closed ids: `ranked-gold|silver|bronze` (act podium),
  `record-holder` (season records), `stargazer` (the GitHub star; revocable, never past 1) and
  the team badges `developer|beta-tester|contributor` (the access groups, above; same rules). The
  count is claimed, unrevoked grants carrying the id. `profiles.equipped_badges` (`[{id,n}]`, at
  most 3 — the owner kept 3 when titles folded in) is a PROJECTION of that count, rewritten only by
  `refreshEquippedBadges` on every claim, revoke and equip, and projected by `badgeCols` so every
  name surface gets it free. No evolving art by count yet (owner, 2026-09-24: not now).
- **THE CRITERIA** (`runRewardJob`, owner 2026-09-22). End of every ranked ACT: top 3 of each ladder
  via `eloLeaderboard` (placed players, `user_id` last on ties) → a podium badge. End of every
  SEASON: the solo AND duo record boards' overall top 3 and each drivetrain's #1 via
  `recordLeaderboard` (its `boardPhysics` default, `throughRank` so a tie at the cut is paid
  whole) → one grant per player per season, every placement on its `reason`, ONE
  `record-holder` badge. A duo pair pays BOTH drivers; a driver in several pairs on one board
  keeps only their best place there (owner, 2026-11-01: A+B #1 and A+C #2 ⇒ A is #1, C is #2).
  **Act 0 is never paid**, ranked or records. Duo awards start with the first season to close
  after 2026-11-01; earlier closed seasons were paid solo-only and stay claimed.
- ⚠️ **A ROLL NAMES ITS GAME** (2026-11-18). Periods are per game, and `/api/admin/season/start` and
  `/season/purge-replays` read a missing `game` as DECODE. The console sent none, so START NEW
  SEASON, START NEW ACT and the replay purge always acted on DECODE, with a confirm that named no
  game. `adminStartSeason(game, …)` and `adminPurgeReplays(game, …)` take it first and always send
  it (DECODE included, unlike the read URLs); the Acts and seasons card has a game select with NO
  default, its three buttons wait for a pick, and both confirm sentences name the game. The
  announcement a roll publishes goes to every game's players, so its body says whose boards rolled.
  ⚠️ **THE SERVER REFUSES A ROLL WITH NO GAME** (merge audit, 2026-11-26). Both routes now answer 400
  `{ ok: false, error: 'game required: decode, chain or biobuzz' }` for an absent or unknown `game`, and
  the match is case-sensitive (`BIOBUZZ` is refused, not guessed). **Neither route may fall back to
  DECODE again**: a roll is irreversible, so a typo or a console tab loaded before a deploy must fail
  instead of rolling the wrong game. A curl runbook always sends `game=`.
  ⚠️ **THE ANNOUNCEMENT DEPENDS ON `act=new`, AND SO DOES WHAT RESETS.** Ratings are keyed by ACT, so an
  act roll says the leaderboards and ranked ratings are fresh and a season roll says only the record
  boards are fresh and ratings carry over. `startNewSeason` returns `rewards: { periods, grants }` or
  `rewardsError`; the route passes them through (and into the `season.start` / `season.newAct` audit
  detail) and the console prints them after "Started". A roll whose award job failed is still a roll:
  the console says nobody was paid and the next boot retries (`reward_periods` pays once). Its confirm
  names that the roll pays permanent badges now and cannot be undone. `startNewSeason` also calls
  `clearActCache()` after the commit, on THIS machine only; the others' memo expires in 60 s, so keep
  maintenance up a minute after a roll.
- **ONE JOB FOR THE BACKFILL AND THE ROLLOVER.** `runRewardJob` pays every CLOSED period not yet in
  `reward_periods` (a season is closed once `currentSeasonNumber` is past it; an act once a seasons
  row exists in a later act). It runs at every boot on every machine and after every
  `startNewSeason`, outside the roll's transaction so it can never fail the roll. The period row is
  claimed in the same transaction as its grants: the first machine pays, the rest skip, and a period
  is never re-paid when its board later changes (a deleted record, a deleted account).
- **WHERE PAST STANDINGS COME FROM.** Nothing snapshotted an act's final ladder before this job. A
  closed act's final standings are its `elo_ratings` rows (keyed by act since 0013; nothing writes a
  closed act's row except `chargeRatingForBehaviour`, which targets a player's most recent board).
  Season records are `records` rows stamped with `balance_version`. Each grant's `reason` now stores
  the rank and the rating or score it closed on.
- **`season_awards` (0045) IS RETIRED**: nothing writes it; its rows stay in the trophy case. A
  placement both hold is one trophy-case row (`trophyCase` dedupes by `awardKey`).
- **THE STAR**: `STARGAZER_ITEMS` (`repo.ts`) is the badge and `decal:star` on ONE grant, so they
  arrive and leave together. The sweep's "already holds it" reads a live grant or the decal in the
  inventory (the badge has no inventory entry). A revoke re-counts the worn badges, so the disc
  comes off the name in the same transaction.
- **OLD CLIENTS** never call `/api/user/rewards`, so they never see a pending grant. An older server
  404s the new routes, which the client reads as "nothing pending". Tests: `npm run dbtest` (the
  job, Act 0, ties, per-drivetrain #1, pending → claimed → equipped, the counter, silent, 0049,
  the cascade) and `npm test` (keys, words, cards, queue order).

**COSMETICS — TWO SEPARATE LEDGERS, DONE** (`docs/cosmetics-plan.md`). `chassisColor` /
`accent` / `decal` / `plate` / `plateFont` (`src/cosmetics.ts`) are five closed-set axes on `RobotSpec`;
`coerceSpec` clamps their SHAPE only (see `docs/area/physics.md`). Entitlement is enforced
separately, at the server's live ingress: `stripUnentitledCosmetics(spec, supporter, earned)`
runs AFTER `coerceSpec`, at every point a client DECLARES a spec — `server/index.ts` (join,
the ranked queue player, since its spec feeds the staged roster's pre-match build preview)
and `server/room.ts` (the `update` patch, off `Client.earnedCosmetics` cached at join so a
re-pick costs no DB round trip). It NEVER runs over replay re-simulation or `createWorld` —
an old replay must keep the look it was recorded with, whoever watches it and whatever their
entitlements are today; see physics.md's note on why that check cannot live in `coerceSpec`.
A supporter's palette is the existing `SUPPORTER_COL` predicate, unlocking all at once — this
ledger holds only EARNED, permanent unlocks: `profiles.cosmetics jsonb` (migration `0044`),
`"<axis>:<key>"` strings, written only by `grantCosmetic`/`revokeCosmetic` (repo.ts, id
validated against `COSMETIC_AXES`) and logged to `admin_audit` (0041) like a supporter grant
— never by a client. The two ledgers are deliberately kept apart: a lapsed membership must
never delete something earned, and an earned unlock must never quietly become something sold.
`GET /api/user/entitlements` carries the account's unlocks as `unlockedCosmetics` (decorative
only — the server independently strips regardless of what a client remembers this said).
Tests: `npm run dbtest` (migration, grant/revoke round-trip incl. idempotent re-grant, the
audit rows, and the strip's three cases — free downgrade, supporter keeps a paid key, earned
survives a lapsed/absent membership); `npm test` for `coerceSpec`'s shape clamp, its
replay-safety invariant, and the `worldHash` non-interference check.

**MATCH REPLAYS ARE PRIVATE BY DEFAULT — THEY BELONG TO THE PEOPLE WHO PLAYED THEM**
(`profiles.replays_public`, migration `0038`). A replay is an input log re-simulated at full
fidelity, so it does not show a score, it shows the GAME PLAN — where you start, what you go for
first, when you leave for the endgame. `/api/replay/<id>` used to serve any of them to anyone and
the public profile hands out the ids, so every leaderboard row was one click from a stranger's
scouting feed.
**`replayAccess(replayId, viewerId)` in repo.ts is the ONE decision**, and the api route calls it
BEFORE `getReplay` — a refused viewer must not cost two jsonb blobs the size of a match. It
returns the refusal's KIND as well as its verdict, because a private match, somebody else's
practice run and a self-hosted event are three different answers to "why can I not watch this"
and one generic line is wrong about two of them (`replayRefusalMessage` owns the sentences, beside
the rule rather than in the route). Per owner:
- **versus** — EVERYONE WHO PLAYED IN IT, from either alliance, always. It is as much the
  opponent's match as the subject's and they watched the whole thing live, so there is nothing
  left to withhold; the Watch button therefore has to survive being reached from somebody
  ELSE's profile page, not just from your own history. Outside that roster, only when every
  participant has opted in.
- **record** — public. A record run is a leaderboard submission and its replay is the PROOF,
  which is what keeps a score checkable by the people it ranks; score-attack also has no
  opponent in it to expose.
- **practice** — owner only, matching `/api/practice`, which was already self-scoped on both
  verbs and had only an unguessable uuid protecting the replay itself.
- **lan** — THE HOST ONLY, plus staff. A self-hosted match is somebody's own event on somebody's
  own machine and `lan_runs` already exposes exactly one read path (one host's own matches,
  0033). Its drivers are NAMES rather than accounts, so there is nobody else `replays_public`
  could speak for — which is an argument for keeping it shut, not for leaving it open. It still
  lands in the database, where staff can reach it.

**UNANIMITY is the load-bearing choice for a versus match** — the log shows both alliances, so a
unilateral opt-in publishes the opponent's strategy as surely as the opter's own, and an opt-out
your opponent can defeat is not one. The consequence is real and intended: almost nothing is
public, and the account toggle says so in its own copy rather than letting somebody infer it
from a switch.
⚠️ **UNANIMITY IS OVER THE ROSTER, NOT OVER THE ROWS THAT SURVIVE.** `match_participants` holds a
row only for an AUTHED player (`persistMatch` drops the rest), and a deleted player's stand-in never
opts in, so "every row says yes" is NOT "everyone who played said yes". A 1v1 against a
signed-out opponent stores ONE row, and publishing on that row alone publishes a match against
somebody who was never asked and has no account to ask with. So the count is checked against what
`matches.mode` says the roster was — `ROSTER_SIZE`, 2 for a 1v1 and 4 for a 2v2 — and short of
that the match never goes public. A departed or anonymous player is a permanent no, which is the
safe direction for a consent check to fail in.
**DEFAULT DENY**: a replay nothing points at is refused. Every table with a `replay_id` is named
in `replayAccess` (`grep replay_id server/db/migrations/`), so an unrecognised owner is an orphan
— a gate whose unknown case is "allow" is one a later migration opens by accident. A MISSING
replay is still a 404, though, because a season purge deletes replays and telling somebody their
dead bookmark is *private* sends them asking a player to publish something that no longer exists.
**STAFF ARE EXEMPT AND THAT IS NOT OPTIONAL** — `AdminReports` reaches a match through this same
route (`watchReplay` → `/replay/<id>`), and moderation that cannot see the match is not
moderation. It reads `profiles.role`, the projection of `ADMIN_USER_IDS` that exists so exactly
this kind of question can be answered in SQL, so the exemption is SYMMETRIC with the env like
every other staff perk; the lookup runs only for a signed-in caller who has already been refused,
never on the happy path.
**EVERY CUSTOM GAME IS KEPT, ONE-SIDED OR NOT** (owner, 2026-09-24: "users can't see their
custom room games"). `persistVersusMatch` used to drop any room without an authed player on
BOTH alliances (vs a guest, alone, two accounts on one side), and a room that had seated a bot
wrote nothing. So the game never reached anyone's history. Now only a RANKED room needs both
sides. A custom one writes its row whatever the roster, and a bot room (`MatchOutcome.bots`)
does too but credits no `user_activity`. The Career panel's "Ranked W–L" is `m.ranked` only,
so these add no free wins. A TIE is `won` null (0068): played, and neither a win nor a loss, so count
losses as `not won`, never as played minus wins. A short roster never goes public (see UNANIMITY above), so a
one-sided game is watchable by its players and staff only.
**THE RECORDS FEED (`GET /api/records/recent?window&game`, 2026-10-10).** New No.1s and top-3 scores of the
CURRENT season, solo and duo, over `day` / `week` / `month` / `season`. A run is an entry when it was its
player's new personal best AND ranked 1 to 3 among the bests so far, a rank REPLAYED from `records` (every
run keeps its `created_at`), so there is no migration and no `rank_at_time` column: `server/recentRecords.ts`
is the pure ranking, `repo.recentRecords` the read (30 s cache, 200k-row cap per board). A run with no public
username is dropped (still counted for the ranks behind it); a moderator clearing a player's records removes
them from it; handles, usernames and replay ids are already public on every board. If it is ever measured
too slow, the escape hatch is a `rank_at_time` column written in `submitRecord`, a migration and a separate
decision. **A server change: needs a deploy.**
⚠️ **THE FEED'S CACHE IS ONE ANSWER PER BOARD AND WINDOW** (2026-11-18). The route is public and a
miss replays up to 200k rows per mode on the socket thread (measured 2.4 s at 200k). The key carried
`limit` and the route honoured `?season=`, so a caller looping `limit=1..50` or counting up seasons
minted a full replay per value, the map was never pruned, and concurrent misses each read the
table. Now the key is game × season × window start, the answer is computed at 50 and sliced per
request, the in-flight PROMISE is what is cached (a failed read is dropped), the map holds at most
64 keys, and the route always reads the current season. `npm run dbtest` "feed/db:".

**THE HOMEPAGE COUNTS GAMES AT THE SOURCE, NOT FROM `records`/`matches`** (owner, 2026-09-25:
count custom, practice, LAN and Discord games too). `play_counts` (migration 0050) is a counter
per UTC day × game × source (`record`/`ranked`/`custom`/`discord`/`practice`/`lan`) × mode.
Server rooms count in `persistMatch` BEFORE the anonymous drop (`playSourceOf`), so a room with
no signed-in player still counts. Practice and LAN run off the cloud, so the client reports them
to the public `POST /api/played` when it is online (LAN: the host only); the route is throttled
per hashed address and always answers 204. `getGlobalStats` folds the split for the homepage:
Solo = record solo + practice, 1v1/2v2 = ranked only, Custom = custom + Discord + LAN. Do not
derive the headline from the history tables again: they drop exactly the games this counts.
**THE MATCH HISTORY LIST STAYS PUBLIC** — results, scores, W/L and rating deltas are the
leaderboard's substance. What comes off the page is the WATCH BUTTON: `userMatchHistory` takes a
`viewerId` and nulls `replayId` on a row that reader may not watch, so the button is absent rather
than present and answering 403. The flag rides along on the participant fan-out's existing
`profiles` join, so the gate costs no extra query there.
**SETTINGS SYNC: AN OLDER BUILD'S SAVE IS MERGED, NOT STORED AS SENT** (2026-10-02,
`src/net/settingsKeep.ts`, `repo.saveSettingsFromClient`). `profiles.settings` is the blob the client
sends, and a build that predates a field rebuilds the blob without it, so ONE save from main or
pre-import alpha deleted the account's imported robot on every device. This build sends
`{ settings, caps: ['robotImport'] }`; a save without the cap is merged per game with the stored blob
in one transaction (`select … for update`): the stored IMPORTED robot is kept when the incoming one
is it minus what the older build cannot read (every field sent equals the stored one), with its
`lastStandardSpec`; a game the older build sent nothing for keeps its stored loadout if it holds an
import; anything the older build CHANGED stands. The same two rules keep a STANDARD DECODE robot
that carries what an older build cannot read (`carriesNew`: a fixed launcher, hood or setpoint
wheel, or NO intake); the older build's rewrite of `intake: 'none'` (the sloped preset, the length
clamped to 15, the width raised to 14.5, measured on alpha's coercer) counts as "not read"
(`olderReading`), not as a change. A save WITH the cap is stored as sent, so a new
build that drops the import on purpose is never "repaired". The importer's deployment gate
(robot-import.md "Where it ships") does NOT drop the caps: a gated build keeps the import in its
blob and still sends them. Backward-compatible both ways (an older
server ignores `caps`). `npm run dbtest` "settings:" drives the write on PGlite; smoke "settings
keep:" holds the rules, including the one robot an older build rewrites rather than strips (a
BIOBUZZ fixed launcher reads as a turret there) and so is not re-attached. A second cap,
`importTune` (2026-10-03), does the same for an import's practice tuning: a save from an import
build without it keeps the stored `imported.tune` when the robot is otherwise the stored one
(`keepTuneFromOlderClient`). A third, `zeroPower` (2026-11-04), keeps coast: a save without it
gets the stored `zeroPower` back on the active robot, the last standard robot and each saved
robot (paired by position) that came back as the stored one minus the field
(`keepZeroPowerFromOlderClient`); `carriesNew` lists it too, so a build with no caps at all keeps it.
A fourth, `sandbox` (2026-12-25), keeps a sandbox robot the same way (`keepSandboxFromOlderClient`),
compared without its mass, which an older build puts back inside the standard floor. The same rule undoes
the two other things that build does to a robot: it drops an intake's `rampEdge`, and it bolts the kit's
wheel (`BB_FIXED_FLY_DEFAULT`) onto a BIOBUZZ fixed launcher that has none.
A fifth, `sandbox2` (2026-12-26), is for the build that had sandbox robots and the narrow ranges
(`keepSandboxRangesFromOlderClient`): it saves each wide number back inside its own, so a robot that came back as the
stored one put through those old ranges (`sameButClamped`) is the stored one, and any other number is the player's change.
⚠️ **PRODUCTION'S BUILD SAVES TO THE SAME ROW** (2026-11-18). Production's `main` sends no caps, and
its `coerceSettings` drops everything newer than it: `runLength`, `communityToasts`, `pace`,
`paceReplays`, `audio.volume.penalty`, `bindings.modes`, `pad.turnCurve`, `pad.sticks`, the binds of
`flyPreset`, `bbReverse` and `bbBar`, a robot's `plateFont` and a BIOBUZZ intake's `feed` / `reject` (measured by
running origin/main's coercer over an alpha blob). A save with no caps now carries each back from the
stored blob when it arrives without it (`keepNewerFieldsFromOlderClient`, rule 6, inside
`keepImportsFromOlderClient`), since that build cannot have cleared a field it does not know: a bind
production gave to another action of the same game stands, and a turn curve the player never split
follows production's curve. The robot fields are `carriesNew`, so rule 1 restores the robot whole.
A new client-only setting is lost the same way until it is added to
that list or given a cap. `npm run dbtest` "settings: a save from production's build"; smoke
"settings keep 6:".
**Rule 1 covers SAVED robots too (rule 1b, `keepImportsFromOlderClient`; merge audit, 2026-11-26).**
Per game, each saved robot is paired BY POSITION with the stored one (an older build keeps the list's
order) and restored whole when the stored one carries what an older build cannot read (`carriesNew`) and
the sent one is the stored one minus those fields (`sameButDropped`). Production's build rewrote every
saved robot's plate font, fixed shooter and intake feed away, which used to stand. It lives in the
no-`robotImport`-cap path on purpose: only that build is known not to write those fields, so only there
is a missing field "not read" and not "cleared"; a build that sends the cap is stored as sent.
`keepZeroPowerFromOlderClient` keeps its own coast-only test for builds that keep imports. The limit is
the pairing: a list edit that moves robots (a delete, a reorder) leaves the moved ones as sent.
⚠️ **THE FLAG COULD NOT LIVE IN `profiles.settings`.** That blob is client-shaped,
client-validated and opaque to the server — nothing in SQL reads it — so a privacy bit stored
there would be enforced only by asking the client, which is not enforcement. It is a real column,
and it is on `profiles` rather than in a skinny table like `user_presence` (0016) because it is
written when somebody changes their mind, not on every heartbeat, and because the bit is not
itself a secret. Every public read of `profiles` projects an explicit allowlist (`ProfileCols`),
so it cannot join a payload by accident.
⚠️ **`/api/replay/<id>` AND THE TWO HISTORY ROUTES ARE NOW OPTIONALLY AUTHED** (`viewerId(req)`
server-side, `maybeAuthedJson` client-side): the token rides along when there is one and its
absence is anonymous rather than a 401. The server helper short-circuits on a missing header
instead of letting `verifyAuthToken(undefined)` answer null, because that function LOGS on the
way out and these are the routes a signed-out visitor hits. **A replay change is a SERVER change
— deploy it**, and this one is also a CLIENT change: the server half closes the hole for every
client version including stale tabs, the account toggle and the viewer's refusal copy need
Vercel. Tests: a block of its own in `npm run dbtest`, mutation-checked BOTH WAYS — reverting
to the pre-0038 world reds every assertion about access being REFUSED while the ones about
access being GRANTED (participants, the opponent, staff, the record proof, the 404, the refusal
wording) stay green, which is the point of having both halves; and dropping the roster term
from `versusReleased` reds exactly the history row whose roster is short.

**AUTHENTICATION FLOWS — password reset, email verification, terms acceptance, BUILT.**
`src/lib/authFlows.ts` is the ONE module that calls Neon Auth for any of them, because
`@neondatabase/auth` is a BETA SDK whose client surface is generated from Better Auth’s route
table — a dependency bump can rename a method nobody here touched, and this way that is a
one-file fix. It is pinned to the EXACT installed version for the same reason. Every function
returns a discriminated result and NEVER throws at a component.
⚠️ **THE SDK THROWS ITS FAILURES RATHER THAN RETURNING THEM.** The Neon adapter installs its own
`customFetchImpl` which throws a normalized `AuthApiError` on any non-2xx, so the `{data, error}`
union the `.d.mts` advertises is real but `error` is essentially never populated — everything
arrives in a `catch`. Classifying a throw as "the network failed" told somebody holding an
expired reset link to check their connection. The throw carries `status` and a lower_snake
`code` (`bad_jwt`, `weak_password`, `over_email_send_rate_limit`), which is the ADAPTER’s
vocabulary and not Better Auth’s SCREAMING_SNAKE one; `classifySdkError` speaks both, and tests
rate limiting BEFORE the address because EMAIL is a substring of that last code.
⚠️ **NEON AUTH VERIFIES AN ADDRESS WITH A CODE, NOT A LINK** (2026-09-25). `sendVerificationEmail`
sends it, but the email carries a one-time code, and the SDK's own adapter refuses link-style
verification ("Use email OTP authentication instead"). For months the app knew only the link
path, so the email arrived and there was nowhere to type the code. It is completed through
`emailOtp.verifyEmail({ email, otp })` (`verifyEmailCode`), rendered by `VerifyCodeForm` in the
Profile banner, the sign-up dialog's code step, and `/account/verify`. A refused code (INVALID_OTP,
OTP_EXPIRED, TOO_MANY_ATTEMPTS) is `invalid-code`, never the expired-LINK sentence. **No copy may
say what an unverified address is refused**: that depends on `REQUIRE_VERIFIED_EMAIL`, which the
client cannot see, and the banner claimed "ranked needs it" while the gate was off.
**A GOOGLE ACCOUNT SETS A PASSWORD BY CODE** (2026-09-25, Profile ▸ Account ▸ Password). The
client cannot call Better Auth's `setPassword` (server-scoped), but `/email-otp/reset-password`
CREATES the `credential` account when there is none, so `requestPasswordCode`
(`sendVerificationOtp` type `forget-password`) + `setPasswordWithCode` give a Google user an
email+password login, and change an existing password the same way. The row reads
`listAccounts()` (`credential` = has a password); an unreadable list is `null` and the row says
nothing definite. The same route also marks the address verified.
⚠️ **`forgetPassword` IS NOT A TOP-LEVEL METHOD** on this build — only `forgetPassword.emailOtp`,
a different flow. The top-level request is `requestPasswordReset`.
⚠️ **THE EMAILED TOKEN IS CAPTURED AT MODULE LOAD** (`src/ui/entryToken.ts`): App’s mount effect
canonicalizes the address bar with a path that has no query string, so `?token=` is gone before
a screen renders.
**THE VERIFIED-EMAIL GATE IS ONE PREDICATE** — `emailGateRefusal` (`server/auth.ts`), read by the
ranked queue door, the record-room join door and `POST /api/practice`. Extend it; never add a
second "is this account allowed" check. It is OFF unless `REQUIRE_VERIFIED_EMAIL=1`, because every
email/password account that exists today is unverified and the sender domain is an owner dashboard
action (`docs/deploy.md` §4) — default-on would refuse ranked to everybody with no way to fix it.
`null` (nobody told us) counts as VERIFIED: a gate whose unknown case refuses goes dark silently. When the JWT carries no claim, the answer comes from Neon Auth's own `neon_auth."user"` row in the game DB (`authEmailVerified`). ON on `dsim-alpha` since 2026-09-25.
⚠️ **No `/get-session` fallback any more** (2026-11-04): the server sends the JWT, and Neon Auth's
`/get-session` takes a session cookie or session token, so it answered 200 `null` and only ever
cost a 2 s timeout per token. On the alpha the table is a frozen copy (see "The alpha's own
database"); it is consulted only for a token without the claim.
⚠️ **THE RECORD GATE LIVES IN `server/index.ts`, NOT `Room.startMatch`** beside the duo-record
guard it belongs with — `server/room.ts` is bundled into the LAN host worker and may not import
`jose` or read `process.env`.
**TERMS ACCEPTANCE** is `profiles.terms_version` + `terms_accepted_at` (0040, both nullable and
deliberately NOT back-filled: recording an acceptance that never happened is the thing the columns
exist to prevent). `POST /api/user/accept-terms` takes NO body — the version is the server’s own
`LEGAL_VERSION`, so a client cannot accept a revision that does not exist or pre-accept the next
one. `termsGateState` (`src/legalText.ts`) is the pure rule and `undefined` — a server older than
the route — must never block. `TermsGate` WRAPS `UsernameGate` rather than sitting beside it: an
OAuth sign-up trips both, and two modal backdrops show one dialog dimmed behind the other.
Tests: `npm run dbtest` for the migration and the round trip; `npm test` for `termsGateState` and
the wrapper’s result shapes against a stub client.

**BACKGROUND RANKED QUEUE, LIVE (no flag).** The queue used to die when you left the
matchmaking screen — that screen owned the socket (`useEffect(() => teardown, [])`),
so queueing locked you out of the rest of the app, which is what stopped people
queueing at all. Now `Matchmaking` PARKS the live `LobbyClient` in `queueKeeper.ts`
(a module singleton — it must outlive the tree that made it) on unmount mid-search,
and ADOPTS it back on remount. **Nothing about how the socket is opened, queued or
handed to a match changed — only how long it lives**; that was the design constraint,
because this path costs real ELO when it breaks. `LobbyClient.on()` REPLACES, so both
hand-overs are plain re-registration. Two cases still tear down for real rather than
park: a match that already STARTED (the session owns the transport) and an in-flight
reconnect to the host region (`assigning`). `QueueBar` shows bucket/elapsed/cancel
while parked; match-found takes the screen back WITHOUT asking (the server forfeits
the slot after `RANKED_JOIN_GRACE_MS`, so a dialog is just a slower way to lose) and
DISCARDS any run in progress. An assignment arriving while parked is remembered on
the parked state — its event has already fired and won't fire again for the adopting
screen. **`updateQueue` must return a NEW object**: it mutated in place at first, so
`useSyncExternalStore` re-read an identical snapshot, skipped the render, and the
takeover silently never fired (the bar still looked right — it repaints on its own
1s timer). A smoke check asserts snapshot IDENTITY changes. `exposeForTesting` is
`import.meta.env.DEV`-only; a shipped bundle must never carry a handle that can
cancel a stranger's queue. **NOT yet validated end-to-end** — that needs two
signed-in accounts completing a rated match.

**MODERATION OUTCOMES ARE TOLD TO THE PEOPLE THEY CONCERN (migration 0057, 2026-10-02).** Owner:
"a clear message when a score updates or an elo update happens or a standing update happens or
a reported player got punished … PLUS admins can send an extra message back to the reporter."
Before this every outcome stopped at the moderator. `player_notices` is the inbox; a row holds
FACTS (`data`) and the moderator's own words (`message`), and `src/notices.ts` words them on the
client (`noticeView`), so copy changes need no migration. `server/notices.ts` decides who is
told what, AFTER the outcome is committed, and never throws into a route.
- **Who gets what.** Score corrected (`/api/admin/match`): every player in the match, from their
  own side (old → new totals, a flipped result, any refund), with the editor's "Why" as the
  message — it is SHOWN TO PLAYERS now. Misscore ruled: the filer (upheld with original → now
  when the match was corrected; rejected with the smite's cost). Reports triaged: each reporter
  once (`report.actioned` / `report.closed`, the reported player named, the penalty NOT), and on
  uphold the reported player (`penalty`: how many reported, for what, standing/lock/rating cost).
  A dismissal tells the reported player nothing. Standing edited: the player, with the note.
  Two optional messages on triage (`reporterMessage`, `playerMessage`), one on a misscore
  (`message`). `setReportsStatus` returns the rows it closed so a second triage tells nobody.
- **The pattern is other games'**: Riot's in-client penalty notice (the punished player sees it
  on return), Overwatch/League/VALORANT report feedback (a reporter hears action was taken, never
  the size), Epic's "My reports" (`GET /api/user/reports`, the career page's Your reports list),
  VALORANT ranked rollback / lichess refunds (the exact amount given back).
- ⚠️ **A CORRECTION CAN GIVE RATING BACK, AND ONLY GIVE.** "Ratings are not recalculated" still
  holds (Glicko-2 is sequential). With `refund=1`, `ratingRefund` returns a player's LOSS in the
  match when their corrected result beats the ORIGINAL one (`MatchScoreRow.original`, the oldest
  correction's before, because the rating came from it). The wrongly-awarded winner keeps their
  gain: the misscore was the sim's fault. `rating_refunds` (PK match+player) makes it ONCE, and a
  refund reaches only the LIVE ladder (`liveBoard`): a closed act was paid out by `runRewardJob`.
  Arithmetic on the row; `updated_at` untouched because `effectiveRd` reads it as last played.
- **Delivery.** `NoticeDialog` is mounted beside `RewardDialog` (menus only, same `blocked`) and
  waits for it, so two backdrops never stack. Escape counts as read; `NoticeInbox` on the career
  page keeps everything. Old server: the routes 404 and the client reads an empty inbox; an old
  client never asks. Notices are in the account export and cascade on deletion.
Tests: `npm test` ("notices:" — wording, copy rules, the refund rule, the route wiring) and
`npm run dbtest` ("notices:", "refund:", "who:").

**EVENT TOASTS — personal and community (migration 0065, 2026-11-04).** Owner: "a global
achievement message/alert/toast system where IMPORTANT EVENTS … would be displayed everywhere.
Make this lightweight and do not put too much new load on the servers." One compact toast in the
bottom-left corner of every page (`src/ui/EventToasts.tsx`, beside `<App/>` in `main.tsx`); the
rules, the queue and the copy are `src/eventToasts.ts` (DOM-free, held by `npm test`).
- **PERSONAL, always on, zero new bytes.** Built from the message that already carries the result
  to this client: `recordResult` (a new personal best, or #1 of the bucket, which the results
  screen calls a world record), `eloResult` (the rating change; silent through placement, then
  "Placement done" on the last placement game; silent when nothing moved, e.g. a voided 2v2), and
  the rewards read (`rewardsStore.loadRewards`) for the **Stargazer** badge. Never for a
  spectator. **Records-based badges never toast** (owner): the season's record award is the same
  news the world-record toast already gave. A stargazer grant toasts once per device
  (`TOASTS_SEEN_KEY`); its click reopens the claim on Appearance.
- **COMMUNITY, Configure ▸ Audio and Visual ▸ "Show community announcements"** (`GameSettings.
  communityToasts`, absent = on). Three kinds, written to `community_events` by whichever machine
  saw them (`server/communityEvents.ts`, never throws, after the commit):
  - `record`: a run strictly above every OTHER full run on the game's OVERALL board for its season
    × mode, in the board's era (`isNewWorldRecord`). A tie is not a new record. Asked only of a run
    that is already #1 of its bucket and a new best for its entry, so an ordinary run costs nothing.
  - `ranked1`: a rated match that changed who is #1 on the live ladder (game × mode × act). ONE
    read, the top `players + 1` placed rows after the match; `newRankedTop` rebuilds the board
    before it from those rows and the players' own rows from before the match (nothing else moved).
    The new #1 can be someone who did not play. A board with under two placed players is skipped.
  - `supporter` (`supporterAnnouncement`): a person's FIRST payment that bought at least one month.
    A subscription renewal, a repeat tip and a resubscription after a lapse are not news
    (`hadEarlierSupport`: any other months-buying payment from that email or claimed by that account,
    or any membership grant on it other than the one this payment made; a failed read counts as
    "seen", so nobody is announced twice). NAMED by DSIM @username only when Ko-fi marks it public
    AND it is linked to an account (`profiles.kofi_email`); otherwise "A new supporter joined DSIM".
    A first payment is not linked yet (the claim links it, later), so it is anonymous and the claim
    announces nothing: one person, one toast.
  An event naming you is skipped on your own client (`uid`/`pid`): the personal toast said it. A
  season hidden on the client's channel never toasts.
- **TRANSPORT: the status poll every page already makes.** `GET /api/status?ev=<cursor>`
  (`NoticePoller`, 20 s while somebody is at the keyboard). The PARAMETER IS THE CAPABILITY: no
  parameter, no `ev` key, so an older client sees nothing new, and an older server ignores the
  parameter. A first read (empty cursor) gets the head alone, so nothing from before the page
  opened replays; a cursor at the head, or ahead of a lagging machine's head, gets no key at all;
  behind it, the newer events younger than 15 min. ⚠️ **THE CURSOR NEVER MOVES BACKWARDS** (the client
  keeps the larger of itself and any head), and a machine whose reads have all failed (a cold Neon
  wake) answers no `ev` rather than a head of 0: either one let the next healthy machine hand a page
  fifteen minutes of history as news. Each machine caches the newest 20 rows, re-read at most every
  10 s (the banners' TTL) and only when a poll asks. ⚠️ **A ROW IS READ ONLY ONCE IT IS 2 s OLD**
  (`COMMUNITY_SETTLE_MS`): a bigserial id is taken at insert and visible at commit, so a reader past
  id 11 would never see an id 10 that committed late; the insert + prune transaction takes
  milliseconds. That is what crosses Fly machines, satellites and room workers: persistence, and so
  every emission, is on the socket thread.
- **THE TABLE STAYS TINY.** Every insert prunes to the newest 200 rows and the last 24 h, in the
  same transaction. Both foreign keys (`user_id`, `partner_id`) cascade and lead an index. It is
  NOT `announcements` (0008), which is the "What's new" patch notes.
- **LOAD AT 2,000 ONLINE** (measured sizes, 2026-11-04). Polls are unchanged in number (~6,000/min
  if everyone is active). Bytes: 0 on a poll with nothing new (the common case); 16 on a tab's first
  read; ~180 per record or ranked event and ~90 per anonymous supporter, once per online client. At
  10 community events an hour that is ~30 bytes per client per minute, ~3.6 MB an hour across 2,000
  clients, ~2.6 GB a month: cents of egress. Personal toasts add nothing. DB: ≤ 6 cursor reads a
  minute per machine that is answering polls (the router sends them to the primary, so ~6 in
  total), whatever the client count, inside the window the banner read already keeps Neon awake;
  plus one insert per event, one top-of-ladder read per rated ranked match, one `exists` per record
  run that is already its bucket's #1, and one username read per public linked Ko-fi payment.
- **UI.** One at a time, 5 s, paused on hover or focus; a click opens the page (the game's
  leaderboard, switching season if it has to; Donate; Appearance) and closes it. Personal toasts
  first; community at most one per 30 s, and whatever arrived in between collapses into one ("3 new
  world records", or "New on DSIM · 2 new world records · 1 new supporter"). HELD during the match
  screen (results included), a replay, and any open dialog (`useDialog` counts them, and every
  popup and modal uses it); a toast on screen when a hold starts goes back to the front of the
  queue. `aria-live="polite"`, reduced motion respected, fixed so nothing moves.
Tests: `npm test` ("community:", "ranked No.1:", "supporter:", "toasts:") and `npm run dbtest`
("community/db:"). **A server change: deploy it** (the table, the route, the emitters). An older
server simply never answers `ev`, and the personal toasts work against any server.

**PLAY A FRIEND — challenges (chess.com's model), DONE.** A challenge (`room_invites` +
migration `0019`) carries a **`format`**: `casual1v1`/`casual2v2` (a `versus` room),
`duorecord` (a `record`/`duo` room), or the RATED one (`ranked2v2`). Rating is only ever applied to a
matchmaker-STAGED room (`Room.ranked` ← `pending_matches`), so a code-joined room can NEVER
rate — the rated formats therefore resolve through the MATCHMAKER, not through a room code.
The challenge's `room` column doubles as a **party token** both sides send on `queue`
(`party`/`partyFormat`; `RATED_FORMATS` in protocol.ts maps format → mode). The matchmaker
pairs on **UNITS** (`groupUnits`), never individual entries: `ranked2v2` is a PREMADE that
queues into the OPEN pool and is kept on one alliance by `allianceOrder`.
**FRIENDS ARE TEAMMATES, NEVER RANKED OPPONENTS** (2026-10-07, rooms plan M0). `rated1v1`, the
closed pair that staged two friends against each other, is RETIRED: `/api/friends/invite`
answers it **410** (an unknown format would coerce to null and become a bogus casual invite),
and a `queue` carrying `partyOnly` or that format is REFUSED at `verifyParty`, never downgraded
into the open pool. Leftover pending rows read "Retired challenge" with only Dismiss. The
matchmaker stamps each queued account's friends (`friendIdsOf`, `friendships`) like its rating
and refuses any group that puts two of them on opposite alliances (`friendsOpposed`; in 2v2
`bestSplit` prefers a clash-free split, and a group with none is skipped). Cost: two friends
alone in one bucket cannot match each other and wait for a third player. **`partySize` (2) is load-bearing** — the members enqueue seconds apart, and
without it the first arrival reads as a complete unit and is swallowed by an open group.
**A party is one bucket** (`bucketKey`: season, site, build): when a member arrives in another one than its mate,
queued or in a match being written, `enqueue` takes both out and tells both what to do. The client learns of a new build within two minutes
(`src/net/version.ts`), so after a deploy this is a refresh, and the open queue already splits the same way.
**A player who leaves while the match is being WRITTEN is not in it**: `assign` checks the `staging` map after
the write and, when a member is gone, deletes the row, sends nobody, and `restoreGroup` puts the rest back in
their places. **A cancel that crosses `matchAssigned`** takes the match back if nobody has claimed its row
(`Matchmaker.cancel`, the same delete-returning as a room's claim, so only one of them gets it), once per account per
ten minutes. The others get `match_gone` at the room's door and search again: they are not re-queued, because their
clients have already closed the queue. A socket that only closes, or a player who never comes, is still a no-show.
**The token is VERIFIED, never trusted** (`challengeParty` → `verifyParty`): it resolves
against the real challenge row and only answers for an account named on it, so two clients
can't agree on a string and stage themselves a rated match, and a guessed token can't join a
pair. A token that fails is REFUSED, never downgraded to an open queue. Rated formats are
gated on **`SERVER_CAPS`** (`/api/presence` `caps`, read via `serverCaps()`) — the first
server→client capability, and NOT optional: an older server IGNORES the party fields rather
than rejecting them, silently matching two friends against strangers. Lifecycle is
Accept/**Decline** (decline MARKS `declined` so the sender is told once, then their client
cancels the row; dismiss stays a silent clear), the sender SEES their outgoing challenge
(`listFriends`'s `snt` CTE → `sent`) and can cancel it, and one live challenge per direction
(`inviteToRoom` replaces — stacked rated rows would let someone accept an abandoned token).
`src/ui/challenge.ts` `challengeOf` is the ONE place deciding lobby-vs-queue. Tests:
**`npm run test:mm`** (`scripts/mmsmoke.ts`, injected clock + `stage`, no DB) —
party pairing fails SILENTLY, so it is covered there rather than by a live two-account run.
NOTE `enqueue` matches synchronously but STAGES asynchronously; assertions must await a
microtask flush. Rated friend games are farmable by a colluding pair and deliberately
unmitigated (as chess.com), except that a rated 1v1 challenge takes no margin multiplier
(below); damp repeat-opponent deltas in `ranked.ts` if it shows up.

**FRIEND REQUESTS HAVE A LIMIT (0070).** 50 waiting at once per sender (`FRIEND_REQUESTS_MAX`), and a
declined one cannot reach the same player again for 30 days (`friend_declines`). ⚠️ **The sender must not
be able to tell**: a declined request stays in their Sent list, answers "Request already sent.", can be
cancelled and sent again, and counts towards the 50, like one nobody has answered, for as long as they
leave it there. `clearSpentRows` deletes one that is 30 days old AND cancelled. So anything that
shows or counts a sender's requests reads `OUTGOING_SQL`, never `friend_requests` alone. If the player
who declined adds the sender while it is there, they are friends at once.

**RATING ADJUSTMENTS AND 2v2 BALANCE (2026-09-27, owner-approved, NO ranked reset).** Plain
Glicko-2 with one game per rating period had three measured failures, and each fix is applied
when a rating is READ or COMPUTED, never by rewriting stored rows:
- **Placement luck.** RD fell below 180 by the end of placement and volatility NEVER moves
  with one-game periods (0.060 through 39 straight wins). `effectiveRd` holds RD at
  `max(60, 200 − 7·games)` (gone by game 20; it was `250 − 9.5·games` until 2026-10-03), never
  rates above `RD_MAX` 250 (a new row is still SEEDED at 350 and read down), and grows it after
  14 idle days, capped at 150. It reads `games` and `updated_at`, so an existing account is
  affected from its next game. A streak rule was measured and REJECTED by the owner as
  exploitable; do not add one.
- **Margin.** `marginMultiplier`: ×0.8 for a one-point result up to ×1.5 at
  `DECISIVE_MARGIN` 0.30 of `|R−B|/(R+B)` — ONE number for every game (owner: 550–300 in
  BIOBUZZ is "massive"). The part above ×1 is scaled by `2·(1 − E_winner)` (538's damping,
  so favourites don't inflate). A rated 1v1 challenge (one token on both alliances) is ×1.
- **2v2 carry.** The EXPECTED score is the player's ALLIANCE mean against the other's; their
  own rating moves, sized by their own RD. 1v1 is unchanged by this. A premade whose partners
  are more than 400 apart moves at half (the boosting guard team expectation needs).
- **Partner absence** (`MatchParticipant.away/early/party`, measured by the room —
  `absenceOf` in `src/standing.ts`). A driver away for ALL of the first 20 s of live play, or a
  seat nobody filled, VOIDS a ranked 2v2 for everyone else: nothing is written to their board
  (the lock's seed row is dropped, `dropUntouchedRatings`) and the reveal shows ±0; the
  absentee takes a loss. Later, a teammate's LOSS is scaled by `clamp(1 − 2a, 0, 1)` and the
  opponents' WIN by `1 − a`. **Never protected by your own premade** (League / Overwatch 2's
  rule); a blip under 5% is not an absence. The leaver's deterrent stays in STANDING, not
  rating.
- **Matchmaking.** 1v1 keeps the span gate. A 2v2 is gated on the TEAMS: the best
  party-respecting split (`bestSplit`) must be within `|E_red − 0.5| ≤ 0.10`, widening every
  3 s and unbounded at 6 s. `bestSplit` ALWAYS runs, on the **2v2 RATING ONLY** — the number
  on the intro card, provisional from one game (`skillOf`); a player with no 2v2 game reads 1000
  and turns the gate off. The 2v2 fill's tie-break span uses the same numbers, so the four
  closest players are drawn together. A new entry sits out while its rating read is in flight,
  up to 1.5 s. A premade anchor takes another premade before two solos (a tie-break after
  latency).
  ⚠️ **No 1v1 rating, no earlier act.** 09-27 seeded an unplaced 2v2 player from their placed
  1v1 rating and 10-02 blended the 1v1 board in; the owner found the splits weird (10-03), and
  over BIOBUZZ Act 2's 54 decided 2v2s the card predicted results better than the blend
  (log-loss 0.5659 vs 0.5929). One player lost four straight 2v2s (card 1000 → 763) and was
  still balanced as ~1000-1150 off a 1190 1v1 rating. And before 10-02 a provisional 2v2 rating
  was ignored altogether: four players at 1240/1180/900/880 read 1000 each and were staged
  1240+1180 against 900+880 in queue order.
- **`match_participants.premade`** (0056): true / false for a ranked row, NULL for custom and
  older rows. It exists to decide, at a future act rollover, whether premades need their own
  queue (owner, 2026-09-27: not now, the pool is too small).
Tests: `npm test` (the ranked blocks in `scripts/smoke.ts`, incl. a real room reporting
presence), `npm run test:mm`, `npm run dbtest` ("ranked review:").

**RULE SETS AND THE RECALCULATION (2026-10-03, owner-approved).** BIOBUZZ Act 2's 1v1 #1 was
5-0 at 1685 (RD ~200) over players with 30 games at ~1490: the 09-27 rules rated a new board at
RD 350 with the full margin bonus, so its first win over a 1226 paid +413. Replayed over the
act's 751 real matches (exported read-only, the replay reproduced all 1608 stored results and
all 246 boards), 453 rule variants were scored on ONLINE log-loss (each match predicted from
the ratings before it). The winner, `team-2026-10-03`, is RD ≤ 250 and the floor 200 → 60 over
20 games; 1v1 log-loss 0.5500 → 0.5405 (better in 99.7% of bootstrap resamples). Rejected: a
per-game cap (no gain), no margin bonus (worse), start RD ≤ 200 (worse), a ×2 margin (fits
slightly better, but makes a blowout swing more). 2v2 (53 matches) read worse and is too small
to decide on.
- **`RatingRules`** (`server/ranked.ts`): `plain-2026-09-25`, `team-2026-09-27`,
  `team-2026-10-03`; `RATING_RULES` is the live one. `matches.rating_rules` (0058) stamps the
  set that rated each match; an unstamped row is dated by `ruleSetAt` (09-27 went live 21:25Z,
  measured). **Add a set, never edit one**: a stamp pointing at edited numbers replays wrong.
  0058 also stores `match_participants.away/early`, the absence the update was given.
- **`server/ratingRecalc.ts`** + `POST /api/admin/rating-recalc?game=…[&apply=1]` (admin or
  `ADMIN_SECRET`). Re-rates a game's CURRENT ACT in order under `RATING_RULES`. It replays the
  log twice: AS RATED (each match under its own set, charges and refunds at their times, the
  score each match was last rated on) — this must reproduce every stored before/after, board
  and season snapshot, else it REFUSES (409) and lists where — then under the new rules from the
  corrected scores. Inferred only where the rows are silent: a rated challenge (×1 margin) and,
  for a 2v2 with no stored absence, a void (named by the one player whose rating moved) or a
  forgiven share. A dry run is one REPEATABLE READ snapshot and writes nothing. An apply takes
  SHARE ROW EXCLUSIVE on `elo_ratings`, `elo_history` and `match_participants` BEFORE reading
  the log, so every match finished before it is in it and one finishing during it waits and rates
  on top; it rewrites boards (never games), snapshots, every match's before/after and stamp,
  stores the overwritten values in `rating_recalcs.backup`, and sends `rating.recalculated` to
  each player whose rating moved, all in that one transaction. A second run is a no-op. A deleted
  player's stand-in is rated against and its match rows are rewritten, but it has no board, snapshot or
  notice. A match that lost a player before stand-ins existed (0067) is a `problem`, and its act stays
  refused.
- **Placement is per mode: 10 games for 1v1, 7 for 2v2** (`RANKED_PLACEMENT`, owner
  2026-10-03), for the live board, the profile rank, the in-match "?" and the act podium.
  Archived seasons keep 5 (`boardMinGames`, from each game's live season that day: DECODE 7,
  Chain Reaction 5, BIOBUZZ 5) so a past board names who its awards named. `/api/elo` returns
  the board's `minGames`. `PLACEMENT_GAMES` (5) is now the MATCHMAKER's trust threshold only.

**RANKED DECAY (0066, `src/rankedDecay.ts`).** BIOBUZZ 1v1 on 2026-12-26 had a #1 who had not
played for 47 days and a #4 gone for 80. The board now shows `skill rating − decay`:
- **The rule.** A counting match banks 7 days without decay, up to 21. After that the board rating
  loses 1% a day of what it has above 1200, never more than 250. A counting match wins back 50,
  win or lose, so the worst case is 5 matches.
- ⚠️ **`elo_ratings.rating` IS STILL THE SKILL RATING and decay never writes it.** The matchmaker,
  the intro card, the results screen's before → after, behaviour charges, refunds and
  `ratingRecalc.ts` read the raw row, so a returning player is matched at their real strength and
  the recalculation still reproduces every match. **Anything that RANKS players or prints a board
  rating must subtract decay**: go through `eloLeaderboard` / `eloUserStanding` / `getUserStats`,
  or use `decaySql`. A query that sorts by `rating` by itself disagrees with the board.
- **Which is which.** BOARD rating: the leaderboard, your place on it, career and profile, My records,
  the friend cards, the ranked screen, the podium awards (`runRewardJob`), the new-No.1 toast
  (`announceRankedTop`, whose "before" map is board ratings too). SKILL rating: the intro card, the
  results screen and its toast, match history, wrapped, notices, the admin rating histogram.
- **What counts.** A ranked match, once per opponent every 14 days OF THE SAME ACT (`lastDecayMatch`):
  the bank is per act, so a new act's first match always counts, whoever it is against. A closed party
  (`isClosedParty`) never counts; that is a retired format (`rated1v1`), so no screen mentions it. A
  match lost by leaving counts like any loss: it costs rating and standing already.
  `matches.decay_counts` stores the answer: one per match, since both sides of a 1v1 met the same opponent.
- **Lazy, no job.** `decay_points`, `protected_until` and `decay_at` on the row are brought up to
  date when it is read. The sum exists twice, `decayTo` in TypeScript and `decaySql` in repo.ts,
  because the board sorts in the database; `npm run dbtest` holds them together, halves included
  (`floor(x + 0.5)`: SQL `round` takes a half to the even number, `Math.round` takes it up).
- **It stops when the board does.** `boardEnd` evaluates a closed act or archived season as of the
  day it ended, so a podium cannot change afterwards. A NULL `decay_at` never decays: every act
  closed before 0066, and every board not in `DECAY_BOARDS`.
- **BIOBUZZ 1v1 only.** DECODE 1v1 had 15 matches in 30 days and 2v2 is thinner; there a weekly
  match is not something a player can choose to do. Adding a board needs a backfill like 0066's.
- **The numbers** were chosen on Act 2's 2,336 public 1v1 matches with `scripts/decay-preview.ts`
  (reads the public endpoints; `--history` replays the board day by day). Of the player-days with 4+
  matches in the last 30 and a rating over 1200, these numbers took 10 or more points on 4.7%
  (the author's figure; a check over the top 30 on 2026-12-28 gave 5.9%).
  A 14-day bank did on 11.0%, 2% a day on 8.9%, and both together on 18.4%.
Tests: `npm test` ("decay:") and `npm run dbtest` ("decay:", through the real write and boards).


---


## DSIM Wrapped (2026-12)

`GET /api/user/wrapped?tz=<IANA>&year=2026` (Bearer JWT; any other year, or any call after `WRAPPED_CLOSES`, is a 404). Shape and rules: `src/wrapped.ts`; reads: `server/db/wrapped.ts`. **No migration, no new tracking.** A UTC calendar year on `created_at`. Matches are `records` rows on either side of a duo (full AND auto-only) plus `match_participants`; `best` is `run_length = 'full'` only, and its rank comes from `recordRank` only when the run sits in the live season and the board's era (`boardPhysics`). An account without a `username` is never named as rival, partner or opponent.
- **Caches**: the population read (match-count distribution for "top X%", `play_counts`, `user_activity` hours) is one in-flight promise for 1 h, dropped on failure; each account's answer is 10 min per user and zone, at most 2000 entries.
- `tz` goes through `coerceWrappedTz` (shape + `Intl`), else 'UTC', and reaches SQL only as a bound parameter.
- Caveat: playtime is `user_activity`, a lifetime counter that began 2026-08-09 (`PLAYTIME_SINCE`); offline practice runs were first kept 2026-09-05. Covered in `npm run dbtest` ("wrapped:").

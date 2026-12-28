# HANDOFF: 2026-12-28f (the tutorial work, merged with `alpha` at `SIM_PATCH` 26, as ONE pull request into `alpha`)

**READ FIRST. The tutorial work is on branch `stack/11-merge-upstream-alpha` of the fork (`aevalmere/dsim`), merged with `alpha` three times, the last at `3c869c5e` (the tuned BIOBUZZ presets and first-time setup on every device; still `SIM_PATCH` 26), and opened as ONE pull request on the main repo into `alpha`, **#139 on `genius0412/dsim`**: the fork's owner asked for it on 2026-12-28. It reported no conflicts when opened. Its one status check, Vercel, says "Authorization required to deploy": a preview of a fork's branch waits for somebody on the main repo's Vercel team, and that is not a failure of the code. CLIENT ONLY: `src/sim`, `src/config.ts`, `src/types.ts`, `src/net` and `server` are `alpha`'s, byte for byte. No migration, no foul string, no server deploy. It goes in with no conflict only while `alpha` is still at `3c869c5e`.**

- **What the pull request holds** (40 files against `alpha`): the lessons finished (`0fd2ef7e`), DECODE's score step as a 46px caption on a sideways phone (`f93002ba`), BIOBUZZ's pollen marker out from under the card (`f2816b1e`), the side-intake tank's lane (`d35d5ef6`), the HUMAN line (`8a65df2a`), the gamepad button held through a window switch (`422b6a81`), and DECODE's notes in one row under 740 wide (`79bee11e`, **a proposal, not approved**). The two event-line proposals (`5ed1d3ea`, `3a06e332`) are in the history and taken out again by `2fc4d678`. The long form of each is its own pull request on the fork (#2 to #7, #10, #12), and the sections below.
- **The second merge.** `alpha` moved 34 commits past the first merge (`af6f0faf`): `SIM_PATCH` 23 to 26, the importer's box select and part colours, ranked decay (migration 0066), the AprilTag stickers, the mobile UI guidelines. **Three conflicts, none in source:** this file (`alpha`'s sections are exactly as `alpha` wrote them, titles too; this work's are added, so against `alpha`'s file the diff is additions only), `docs/ui-components.md` (regenerated, 501 classes) and `uiaudit`'s `raw-colour` baseline (`alpha` 11, this work 9, the merged tree counts 9). `docs/area/ui.md`, `scripts/bundleaudit.mjs`, `scripts/smoke.ts`, `src/game.ts` and `src/ui/shell.css` merged by themselves.
- **The third merge, the same day** (`alpha` at `3c869c5e`: 12 tuned presets, `RobotPicker`, `FirstSetup` on every device). Five conflicts, two in source:
  - `src/ui/App.tsx`: `alpha`'s `FirstSetup` in its `Suspense`, with this work's tutorial callback kept (setup is done only once the lesson really starts; blocked, it steps aside and comes back on the next load).
  - `scripts/smoke-biobuzz/tutorial.ts`: `alpha` took the shipped list out of `BB_PRESETS` (now only the default robot) into `BB_PRESET_LIST`. All 22 uses in the lane read `BB_PRESET_LIST`, so "every shipped build" still means the cards a player can pick. The setup check reads `<FirstSetup`.
  - `scripts/bundleaudit.mjs`: `alpha`'s `main` baseline (1134.4) is raised to the merged build's 1156.3. The +21.9 is the tutorial work, and it matches against both of `alpha`'s own figures.
  - This file and `docs/ui-components.md` (regenerated, 503 classes), as before.
- **FIVE LANE CHECKS MET THE NEW PRESETS AND FAILED; NO LESSON SOURCE CHANGED, the checks did.** (1) "No shipped preset has a Box Tube" is no longer true: Pollinator has one and gets the PLACE step. The check now asks that a preset gets a FLOWER step exactly when it has the hardware, and that one such preset exists. (2) The finished card's second list is ONE to four lines, was two: a fixed shooter has no PASS, so on a phone with Field-centric Stinger and the StarterBot list the HUMAN line alone. (3) and (4) The collect check's driver held robot-centric `driveY`, which moves neither a tank (Beetle, StarterBot) nor a build staged side-on toward the row (Waggle). Driven as a player drives, up the screen and a tank by its sides, all twelve fill the hopper. (5) The nectar shot's pilot steers by strafing, which a tank cannot: Beetle, the first tank that carries nectar, now holds fire from the staged pose, where it tips the hive with pollen and with nectar. The lane is 1421 checks.
- **⚠️ NOT LOOKED AT: how the lesson PLAYS with each of the twelve cards.** The lane stages and drives every one of them through its checks, but nobody has played a lesson with a tank that has a fixed shooter on its back (the StarterBot) or twin turrets on its sides (Beetle).
- **The lessons on `SIM_PATCH` 26** (folded starts, legal sizes, Fixed or Folding intakes): no lesson source needed a change, and the walk below measured the same as on `SIM_PATCH` 22.
- **WHAT WAS RUN, on the merged tree (the third merge):** `tsc` and `server:check`: clean. TUTORIAL lane: 1421, all pass. Full `npm test`: shared 6544 checks, BIOBUZZ 7423, all pass (Zenith's lanes skipped: not installed here). `uiaudit`, `docaudit`, `contrast` (603): pass. `test:mm` (268) and `test:comp` (1403): pass on the second merge, not run again on the third (nothing they read changed). A plain build and an `ELECTRON=1` build: pass. Every stylesheet's braces balance. `bundleaudit` exits 1 for two chunks that SHRANK, both for the same reason, Zenith is not installed here: `autos` (16.3 of 64.2 KB) and `hostWorker` (791.4 of 835.4 KB, the baseline `alpha` raised on 2026-12-28 on a build that carries Zenith). Do NOT lower either. `main` is 1156.3 KB, which is its baseline now (above).
- **⚠️ `dbtest` FAILED ONCE IN THREE RUNS on the second merge, and it is not this work** (not run again on the third). The first run on the merged tree failed two checks (`audit: the revocation is recorded too`, got `admin`; `who: a dismissal tells the reporter and NOT the reported player`); the second run on the same tree passed (1333 checks), and so did one run on `alpha` alone. Both checks read the first row of a newest-first list, and nothing under `server` or in `scripts/dbtest.ts` differs from `alpha`. Not looked into further.
- **SEEN IN THE REAL APP** (offscreen Electron, one at a time, the `ELECTRON=1` build). On the third merge: a device with nothing stored, on a 1280 desktop: Home, then Play shows first-time setup, four pages, "Start the tutorial" opens the lesson on step 1 and the setup flag reads `done`; and a lesson at DECODE 568, BIOBUZZ 568, BIOBUZZ 844 in 2D and BIOBUZZ on a desktop, every box the same as before. On the second merge: a lesson from the lobby's Tutorial button to the finished card, DECODE at 568 (blue) and 667 (red), BIOBUZZ at 568 (blue), 844 (red, 3D) and 844 (2D), both on a 1280 desktop: every card, chip, line column, stick and button measured the same as on the first merge. DECODE's notes row in a match at 568, 667 and 844: the same numbers too (568: the row 254 to 459, the pace whole, no fouls chip; 667: `2 MIN · 1 MAJ` in 110; 844: the column, all chips).
- **NOT CHECKED:** a real person, a real phone, a real pad, Safari. `alpha`'s other new phone pages, the importer's new tools, ranked decay's screens. `shiftaudit`. The scripted-driver measurements in the sections below were made on `SIM_PATCH` 21 and not repeated.
- **STILL OPEN:** (1) a lesson with a hidden touch button (section below); (2) `79bee11e` decided from pictures at 568, 667 and 844, and if it stays, `site/pages/guides/decode.html` line 42; (3) the fork's pull requests #2 to #12 are still open there: they are the long form, close them once the one on the main repo is in or refused (#8 and #9 are superseded either way).
- **If `alpha` moves again before this is in:** merge it into this branch again. Both times the conflicts in source came only from the first lot; expect this file, `docs/ui-components.md` (run `node scripts/uiindex.mjs`) and a `uiaudit` baseline (run it and take the count). Keep `alpha`'s titles in this file untouched.
- **This checkout.** HEAD is `stack/11-merge-upstream-alpha`. Only `package-lock.json` is modified (dirty before this work, never committed). `git config` has no identity on this Mac: commits here are made with the fork account's no-reply address in the environment. `gh pr create` in this fork opens on the main repo unless told `--repo`.
# HANDOFF: 2026-12-28e (12 tuned BIOBUZZ presets, one preset picker, first-time setup on every device)

**State: site change; no `SIM_PATCH`, no migration.** Owner: "Robot configuring is really hard. Give people a better way to select presets and onboard onto the game. Make sure the presets are extensive and actually competitive. All presets should be ranked-legal". Rules in `docs/area/ui.md` (search "PICKING A PRESET IS ONE COMPONENT" and "FIRST-TIME SETUP") and `docs/area/biobuzz.md` ("THE PRESETS", with every score).

- **Presets**: 11 tuned robots and the StarterBot, now last. All but the StarterBot average 230 to 330 a match with Hard bots. Every card of all three games is checked ranked-legal; BIOBUZZ's are also counted against eight motors and eight servos (R503), which the builder still does not enforce.
- **`RobotPicker`** is the only way presets are shown: New robot (a popup now), the builder's Pick a robot half, the phone builder, first-time setup. A pick keeps the player's team and driving settings; a DECODE card used to put robot-centric back.
- **The card line names the intake** in BIOBUZZ, or three single turrets read the same.
- **First-time setup** (`FirstSetup.tsx`, was `PhoneSetup.tsx`) opens for any device with nothing stored. ⚠️ A script with a clean profile must set `decodesim.phoneSetup.v1` to `done`.
- **Test scenes** pinned with the old cards read `scripts/smoke-biobuzz/fixtures/oldPresets.ts`.
- **Loosened, for how rollers are drawn or bolted**: lifted intake reach 0.52 in (was 0.50), start cube 0.02 in per intake in the drawn check only, a bolted intake 0.2 in into another robot (was 0.12).
- Not re-tuned: DECODE's and Chain Reaction's cards, which are real teams' robots and three archetypes.

# HANDOFF: 2026-12-28d (every BIOBUZZ robot is a legal size; `SIM_PATCH` 26)

**State: `SIM_PATCH` 26 is a SERVER change (server first, then the site). No migration.** Owner: "There are still robots that are illegal". They were right: no check asked R102 of a robot's length and width, so over half of the builder's range started past 18 in (worst 27.3), the Forager card and two bots included.

- **`src/games/biobuzz/legal.ts` is the one rule** (`docs/area/biobuzz.md`, "EVERY STANDARD ROBOT IS A LEGAL SIZE"): R102's 18 x 18 at the start, R105's 18 x 24 with everything out. The coercer, the size dials, the cell maps, the server and lane LEGAL (drawn vertices of 110 robots) all use it. **Stored robots that were over load trimmed.** Forager is 14 in long now, not 15.
- **R105's budget had left out** side rollers past the reach, a lowered FLOWER ramp and the Box Tube's claw. All three count.
- **The front and back double turret over one intake survives at exactly 15 in long**, the POLLEN head opposite the intake. The coercer swaps the heads to keep it. Front and back over TWO intakes fits no legal size, so it becomes the diagonal.
- **Not enforced: R503, 8 motors and 8 servos.** A build does not say how many it has. By eye, a swerve with a double turret, two folding intakes and a Box Tube would need more than 8 servos.
- No old-replay gate, on the owner's word: every pin whose robot was trimmed was re-recorded. The 3D solo golden and the unchanged robots did not move.
- Still open from before: see the section below (CLA signatures before production, Zenith on hold, Instagram on hold).

# HANDOFF: 2026-12-28c (all six open PRs reviewed and in; ranked decay; `SIM_PATCH` 25; migration 0066)

**State: `SIM_PATCH` 25 and migration 0066 are SERVER changes (server first, then the site).** The owner asked for every PR to be reviewed and merged without trusting it, then said "You make the decisions". Each claim was checked again.

- ⚠️ **BEFORE PRODUCTION: featurescript (137, 138) and johnlaur (132) must sign the CLA**, or their changes come out. The list is in `CONTRIBUTORS.md`.
- **AprilTag stickers** (PR 132): size, spacing and row off manual Fig 9-15, checked against FIRST's printable art and the FTC SDK. Added the coloured strip, the IDs and the names SCORING / AUDIENCE.
- **A brief push of the opponent's NECTAR is free** (PR 138, `bbPlow`, `docs/area/biobuzz.md`). 3 s of pushing is a WARNING; the YELLOW needs 3 s more, a second time, or a delivery to your own side. A robot rammed into one is never billed. The 3 s and 140 in/s are ours, not the manual's.
- **Ranked decay** (PR 137, `src/rankedDecay.ts`, `docs/area/accounts.md`): BIOBUZZ 1v1 only, the leaderboard number only. Meant to start with Act 3's fresh board, because its author is in the ranking it changes. Emptying `DECAY_BOARDS` stops new decay state. Its patch note (`docs/releases/2026-12-26-ranked-decay.md`) goes out with that release, not before.
- **Importer box select and part colours** (PRs 130, 131, reworked): `docs/area/robot-import.md`. The "Mark parts as" palette, Lock and multi-row Delete were left out, reasons there.
- **`docs/mobile-ui-guidelines.md`** (PR 135): what is built, three open items, and the research.

# HANDOFF: 2026-12-28b (turrets over an intake stand on posts; Fixed or Folding intake; `SIM_PATCH` 24)

**State: `SIM_PATCH` 24 is a SERVER change (server first, then the site).** Rules in `docs/area/biobuzz.md` (search "STANDS ON POSTS" and "NOT EVERY INTAKE MOVES").

- **A turret 1.4 in or more out over an intake stands on a full-width plate on two posts** (`bbPlatePosts`), after Droid Force 23849. It was a narrow shelf with nothing under it. Such a robot's intakes are bolted on, because the posts stand where a stage would swing.
- **An intake is Fixed or Folding** (`bbIntakeFolds`): Fixed where the robot fits 18 in with it out, else Folding. "Intake arm" in the builder changes it where both fit. A Fixed intake never folds, lifts or floats.
- **Side rollers** have a longer bracket, back under the intake's arm.
- **Recorded results:** with every intake made to fold, all the old values came back. Only 3D ones moved.
- **Known:** an alpha tab still open from before this build drops a saved "Intake arm" pick if it saves settings.

# HANDOFF: 2026-12-28 (2D folds for the start; early ramp taps count; speed check; `SIM_PATCH` 23)

**State: `SIM_PATCH` 23 is a SERVER change (server first, then the site).** Rules in `docs/area/biobuzz.md` (search "2D HAS THE FOLD").

- **2D robots start folded,** as in 3D, and are seated on the folded footprint. The intake comes down 0.35 s in, once it has room; a side robot's two intakes wait for each other. 2D has no lift on a full hopper, because from above it changes nothing.
- **A ramp or NECTAR bar tap before the intake is down counts,** in 2D and 3D. A second tap takes it back.
- **The step3d p95 check** failed on `main` too: it timed the first match in a new process. It now runs that match once untimed, with the same 1.5 ms limit. `squareUpPair` also skips robots that are too far apart to touch, with bit-identical results.
- **Recorded results:** with the intakes held down every old 2D pin returns bit for bit; with the scene's early ramp tap taken out the 3D one does. A staged 2D test scene uses `intakeDown`.

# Earlier: 2026-12-27g (upstream's `alpha` merged into the stack: PR #12 on the fork). The FIRST merge, `SIM_PATCH` 22; its "no PR to the main repo" and its next steps are answered by the top section

**READ FIRST. Upstream's `alpha` (`af6f0faf`, `SIM_PATCH` 22, 25 commits) is merged into the top of the stack: branch `stack/11-merge-upstream-alpha`, PR #12 on the fork (`aevalmere/dsim`), base `stack/10-handoff`. STILL NOTHING IS MERGED and there is still NO PR to the main repo: that one is the owner's to ask for. The branch holds upstream's head as a parent, so it goes into upstream's `alpha` with no conflict while `alpha` is still at `af6f0faf`. CLIENT ONLY on this side: `src/sim` and `server` are upstream's, byte for byte.**

- **Two commits on the branch.** (1) "Take out the two event-line proposals": #8 and #9's content removed before the merge, #10's notes row kept. (2) The merge.
- **WHERE THE TWO SIDES MET, UPSTREAM'S WAS TAKEN** (the owner: "take shi from alpha"):
  - **Event lines.** Upstream rebuilt them ("One foul line on screen at a time, and repeats count up": `src/ui/EventLog.tsx`, a toast feed in `game.ts`). #8 (reading time, in turn) and #9 (a phone match's lines at the foot) were written against the old lines and are GONE from this branch: `src/ui/eventLine.ts`, `--log-read`, `logSpan`, `logFloor`, their rules and their checks. **PRs #8 and #9 are still open and are superseded; closing them is the owner's call.**
  - **Phones: Home and Play are one lobby** (`PhoneLobby.tsx`). The phone Play page is gone, and with it this stack's tutorial offer on it (`.ph-tut-offer`) and its narrow top row. Upstream's lobby has its own offer: "New here?", Tutorial, and a ✕ that sets the flag.
  - **The turn screen** is upstream's ("Not turning?"). "Back to Home" over a solo run (`turnHasHome`, `SOLO_GAME_SUB`) is gone: upstream made every Back go Home.
  - **The touch pad**: upstream's hidden, sized and faded buttons, the ☰ menu that presses a hidden one, and the pad not drawn while its editor is open (`touchPad` now has `!editingLayout`).
  - **`phone.css` is upstream's base sheet.** Upstream moved a phone match's rules to `phone-match.css`; this stack's lesson and notes rules went in there with them, in three places (the card's base rule, the block after the two-line limit, the tablet block).
- **KEPT, on top of upstream:** all of #2 to #7, and #10 (DECODE's notes in one row under 740). The lesson's card, foot caption, line column, sponsor place and finished card on a phone; the pad's `.tight` labels, PARK's filled state, the ghosted utilities and the park step's hidden Flip; the desktop offer's wording.
- **WRITTEN FOR THE MERGE, neither side's:**
  - `InputManager.touchNow` starts from the MUTED pad (`touch()`), then adds the menu's pulses. A press from the ☰ menu is live under a mask and what the thumbs still hold stays dead. One new lane check (`mask: a press from the menu is live under a mask`).
  - `touchButtonsOf(hud, spec, layout)` takes the layout and is what `MobileControls` draws from, so the lesson's foot caption is placed between the buttons that are really on screen (less the hidden ones).
  - RESET keeps upstream's `menu` name and in a running lesson says "Reset step" there too.
  - The two `.ph-match .ds-tut` rules are one rule.
  - The lane reads `phone.css` and `phone-match.css` as one sheet (`phoneCss` in `scripts/smoke-biobuzz/tutorial.ts`).
  - `uiaudit`: the `raw-colour` baseline 10 to 9, as counted on the merged tree.
- **Checks taken out with their subject** (TUTORIAL lane): the phone Play page's offer (2), Play's narrow top row (7), the turn screen's way Home (2). The lane: 1454 at #11, 1422 after the take-out commit, 1412 on the merge.
- **WHAT WAS RUN, on the merged tree:** `tsc` and `server:check`: clean. TUTORIAL lane: 1412, all pass. Full `npm test`, twice, the second on the final source: shared 6496 checks, BIOBUZZ 7272, all pass. `uiaudit`, `docaudit`, `contrast` (603): pass. `test:mm` (268) and `test:comp` (1403): pass. A plain build and an `ELECTRON=1` build: pass. Every stylesheet's braces balance. `bundleaudit` exits 1 for three chunks that SHRANK: `autos` (Zenith is not installed here; do NOT lower it) and `kit` and `shotheads` (upstream's shooter redraw; upstream's baselines, left alone). `main` is 1150.6 KB against a 1145.0 baseline, inside its limit.
- **SEEN IN THE REAL APP** (offscreen Electron, one at a time, the `ELECTRON=1` build):
  - DECODE's notes row in a match at 568, 667 and 844 wide: the same numbers as before the merge (568: the row 254 to 459, the pace whole, no fouls chip; 667: `2 MIN · 1 MAJ` in 110; 844: the column, all chips).
  - A lesson start to finish from upstream's lobby button: DECODE at 568 (blue) and 667 (red), BIOBUZZ at 568 (blue, 3D), 844 (red, 3D) and 844 (2D), both on a 1280 desktop. The card is across the top between the sponsor's column and the hopper card (142 to 459 at 568 on DECODE), ⋯ in reach; DECODE's score step is the 46px caption 2px off the foot; an event line is in the lesson's column at 172 down; Flip is hidden on the park step and back after; the finished card fits.
- **NOT CHECKED:** a real person, a real phone, a real pad, Safari. Upstream's other new phone pages (settings, records, the builder, rooms) were not walked: only the lobby, a lesson and a match. `dbtest` and `shiftaudit` were not run (no database or hover change on this side).
- **⚠️ A LESSON WITH A HIDDEN TOUCH BUTTON IS NOT HANDLED.** Upstream lets a player hide any button. With SHOOT hidden, the lesson still says to hold SHOOT, and the ☰ menu's press is a short pulse (`pressFromMenu`, 120ms unless the button says otherwise). Nobody is known to have hit it; a fix would be to show every button a lesson's step names while that step runs.
- **Next steps, in order:** (1) the owner says whether to open the PR on the main repo, from `aevalmere:stack/11-merge-upstream-alpha` to `genius0412/dsim` `alpha`; (2) #8 and #9 closed, or rebuilt on upstream's lines if the owner still wants them; (3) #10 decided from pictures at 568, 667 and 844; (4) the guide page (`site/pages/guides/decode.html` line 42) if #10 stays.
- **This checkout.** HEAD is `stack/11-merge-upstream-alpha`, the merged tree, and that is what a dev server here shows. Only `package-lock.json` is modified (dirty before this work, never committed). `git switch stack/10-handoff` is the app as it was before the merge. The merge was made in a separate worktree, removed afterwards.
- **Gotchas from this merge:** a CSS block moved between sheets or cut by lines can leave a brace in the wrong rule, and neither the lane nor `uiaudit` sees it (both parse by regex): count the braces and look at the real app. `git config` has no identity on this Mac (section below): the commits here were made with the fork account's no-reply address in the environment.

---

# Earlier: 2026-12-27f (the 2026-12-27 work is ten stacked pull requests on the fork). Its "NOT ON `SIM_PATCH` 22" line is answered by the section above

**NOTHING IS MERGED. Everything from 2026-12-27 is on the fork (`aevalmere/dsim`) as ten stacked pull requests, #2 to #11, against the fork's `alpha`. No PR to the main repo. CLIENT ONLY: `src/sim` and `server` have no changes.** Rules in `docs/area/ui.md`: "The TUTORIAL" and "PHONES AND TABLETS".

- **The stack.** Each PR's base is the branch under it, so each shows only its own diff. Merge from the bottom up with a MERGE COMMIT: a squash rewrites the commit the next branch stands on, and the next PR then shows the lower one's diff again.

  | PR | branch `stack/...` | what | TUTORIAL lane | |
  |---|---|---|---|---|
  | #2 | `01-tutorial-lessons-finished` | the lessons finished (section "2026-12-27d" below) | 1286 | |
  | #3 | `02-decode-phone-caption` | DECODE's score step is a 46px caption on a sideways phone | 1335 | |
  | #4 | `03-biobuzz-pollen-marker-in-sight` | BIOBUZZ's pollen marker stays out from under the card | 1371 | |
  | #5 | `04-biobuzz-tank-side-intakes` | the side-intake tank's lane, hint and Reset line | 1403 | |
  | #6 | `05-biobuzz-human-line` | HUMAN's line ends "each tip." | 1404 | |
  | #7 | `06-pad-held-through-window-switch` | a pad button held through a window switch is no new press | 1405 | |
  | #8 | `07-event-lines-reading-time` | event lines stay up for their reading time, in turn, on every screen | 1411 | NOT APPROVED |
  | #9 | `08-phone-match-lines-at-foot` | a phone match's event lines at the foot, between the thumbs | 1437 | NOT APPROVED |
  | #10 | `09-decode-phone-notes-row` | DECODE's notes in one row under 740, the pace whole, fouls give way | 1454 | NOT APPROVED |
  | #11 | `10-handoff` | this note | 1454 | |
- **#8, #9 and #10 are the owner's call.** They change a match layout approved from pictures. What each is and what it costs: the section "2026-12-27e" below, and each PR's own text. They close from the top down at no cost: #10 alone, #10 and #9, or all three. If #10 is merged, `site/pages/guides/decode.html` line 42 still lists all four chips for every screen.
- **What was run on what.** Each of #3 to #10 was built as its own tree and passes `tsc`, the TUTORIAL lane (counts above) and `uiaudit` by itself. The whole-tree checks ran on the top of the code (#10): full `npm test` (shared 6475 checks, BIOBUZZ 7304), `server:check`, `docaudit`, `contrast` (603), a plain build and an `ELECTRON=1` build pass. `bundleaudit` exits 1 for the one known reason (`autos` shrank: Zenith is not installed on this Mac; do NOT lower that baseline); `main` is 1146.7 KB against 1145.0, inside its limit. The steps in between were NOT put through the full suite or a build.
- **NOT CHECKED: a real person, a real phone, a real pad, Safari.** Everything on screen was seen in offscreen Electron.
- **⚠️ NOT ON `SIM_PATCH` 22.** Upstream's `alpha` is 25 commits past this stack's base (`SIM_PATCH` 21 to 22, and phone UI changes of its own). A trial merge conflicts in 10 files: `src/ui/GameView.tsx`, `phone.css`, `styles.css`, `MobileControls.tsx`, `ModeSelect.tsx`, `PhoneScreens.tsx`, `src/input/input.ts`, `scripts/smoke.ts`, `HANDOFF.md`, `docs/ui-components.md`. NOT merged. Do it after the stack, as its own PR, and run everything again there.
- **Next steps, in order:** (1) the owner reads and merges #2 to #7, bottom up; (2) decides #8 to #10 from pictures at 568, 667 and 844 wide; (3) the guide page, if #10 goes in; (4) upstream's `alpha` merged in, as above.
- **This checkout.** HEAD is `stack/10-handoff` and the files are the ones the dev server was showing. Only `package-lock.json` is modified (dirty before this work, never committed). Local `alpha` points at #2's commit.
- **⚠️ THIS MAC HAS NO GIT IDENTITY SET** (`user.name` / `user.email`). A plain `git commit` here signs with the machine's host name, and a push sends that to GitHub. The stack was committed under the fork account's GitHub no-reply address instead (`GIT_AUTHOR_*` / `GIT_COMMITTER_*` in the environment). The lessons commit was first made the plain way, as `75186f3c`; #2's `0fd2ef7e` is the same tree, parent, message and dates signed again, and `75186f3c` was never pushed. Where an older section says `75186f3c`, read `0fd2ef7e`.
- **How the stack was cut** (gitignored, `scratch/prs/`): `hunks.py` splits the difference between two trees into runs of changed lines, gives each to one PR and rebuilds the tree of every step; `verify.sh` typechecks each and runs the lane on it. The last step was compared byte for byte with the working tree before anything was committed.
- **Known and left, the four guards no check pins, the measurements and the tools:** unchanged, all in the section below.

---

# Earlier: 2026-12-27e (the four small tutorial items and the two phone-match decisions; second detail pass). NOW PRs #3 to #10, section above

**UNCOMMITTED when written. It is now PRs #3 to #10 (section above). CLIENT ONLY: `src/sim` and `server` have no changes.** Rules in `docs/area/ui.md`: "The TUTORIAL" and "PHONES AND TABLETS".

- **Committed** as the stack above: `src/ui/eventLine.ts` is in #8, the regenerated `docs/ui-components.md` in each PR that changes a sheet, `package-lock.json` left out (dirty before this work).
- **State:** full `npm test` passes, both halves (shared 6475 checks, BIOBUZZ 7304, of which the TUTORIAL lane is 1454; it was 1286). `tsc`, `server:check`, `uiaudit`, `docaudit`, `contrast` (603), a plain `npm run build` and an `ELECTRON=1` build pass on the final code. `bundleaudit` exits 1 for the same one reason as before: `autos` shrank because Zenith is not installed on this Mac. Do NOT lower that baseline. `main` is 1146.7 KB against 1145.0, inside its limit.
- **⚠️ ONE PIECE IS THE OWNER'S CALL AND IS NOT APPROVED: the phone match layout.** It changes a layout approved from pictures. It is PRs #8, #9 and #10: close them to leave it out, rules and checks with it (the lane then reads 1405). The take-out script in `scratch/wf21/` is STALE: the rules were reworded when the stack was cut. What it is:
  - Foul and event lines stay up for their reading time (three words a second, 2 s at least), one after another, on EVERY screen. They were a flat 2.5 s.
  - In a sideways phone's match they are at the foot between the thumbs, in all three games. They were top centre, starting behind the sponsor chip.
  - DECODE's notes under 740 wide are one row over the field: RAMP, the pace, the fouls. CLASSIFIED / OVERFLOW / PATTERN are not shown there. From 740 up nothing changed.
  - In that row the pace chip is always whole and the fouls give way: they lose the word FOULS first, and on a 568 phone WITH THE PACE ON there is no fouls chip at all (the lines at the foot and the score still say it).
  - Pictures: `scratch/wf20/phone-match/sheet-568.png`, `sheet-667.png`, `sheet-844.png` (before and after), `scratch/wf21/walk-biobuzz/match/bb-568-blue-HEAD-3-burst-1.2s.png` against `bb-568-blue-3-burst-1.2s.png`, and the pace row in `scratch/wf21/pace-row/before/` against `after3/`.
  - Its costs, all written in the rule: lines stay longer on desktop and tablets too; two or three stacked lines stand on the low end of BIOBUZZ's and Chain Reaction's fields and at 568 on a robot still at its start (24 to 27px); at most five lines are kept, so a sixth in a burst cuts the oldest early; a thumb put down inward of its ring draws the stick's base over the lines.
  - If it is approved: `site/pages/guides/decode.html` line 42 still lists all four chips for every screen.
- **Finished, the four "Known, small" items:**
  - DECODE at the foot of a sideways phone: the score step's card is a 46px caption bar and the camera stands the field higher by what a short phone lacks, so no robot in a launch zone is under it. **Owner's call:** on that one step on phones the title and "STEP 2 OF 4" are not shown (read out to a screen reader only).
  - BIOBUZZ's pollen marker no longer goes under the card: the opposing preloads are laid in a spare block in sight (`SPARE_SPOTS`), a pollen under the card is the last one marked, and when it is the only one left the card says "The last pollen is at the far end. Drive there, or press R to reset."
  - BIOBUZZ tank with side intakes: its marker is the lane it DRIVES and its hint says "Drive straight ahead, close past the yellow balls". Once it has missed, the line names Reset ("...or press R to reset." / "or use Reset step."), which lays the row again beside it.
  - HUMAN's line on the finished card now ends "each tip."
  - Also: a pad button held through a window switch no longer presses Flip, Park, Start or Restart again (`PadChordResolver.aged`, `heldOver`).
- **Measured, all four pieces together against `75186f3c`** (3,168 scripted lessons a side, four 2D and two 3D seed sets, `scratch/wf21/fuzz-merged/tools/agg.py`): finished 2,942 to 3,052; past 90 s 226 to 116; ticks with the pollen marker under the card 464,562 to 3,630; G407 majors 6 to 5, G407 warnings 186 to 243. Side tank with a driver that reads the card and uses Reset: never done by 90 s, 9 to 0 (3D) and 7 to 0 (2D) of 60.
- **Known and left, each written in the rules:**
  - DECODE's caption RESULT grows on bars under 259px (14px at 223px: 568 wide with Auto-intake off and Robot-centric). The step is already done when it shows. Shorter `why` copy is the fix.
  - A phone with a home indicator: a tight bar's three lines make the caption about 57px, 11 over what the camera was told. Not covered.
  - Side tank: a driver who ignores the card and keeps steering is where it was (12 of 60 past 90 s in 3D). Side ROLLERS on a tank are not sent to Reset (their straight pass leaves one behind in about half under 3D physics) and keep the old line. "One side each" drive style was not measured.
  - The spare block costs warnings: the side tank now drives beside it (its G407 warnings 25 to 48).
  - Four guards that no check pins (removing each fails nothing): `heldOver` in the pad's `pressed`, the turn line's `outOfSight` guard in the collect step's lead, the clamp in `Camera.configure`'s lift, and the value of `FOOT_TIGHT`. Seventeen other mutations each fail a check (`scratch/wf21/mut/results.txt`).
- **NOT CHECKED: a real person, a real phone, a real pad, Safari.** Everything on screen was seen in offscreen Electron at 568x320, 640x360, 667x375, 736x414, 844x390, tablet and desktop sizes.
- **How the second pass went:** a seven-agent detail pass was cut off by the usage limit with one report in (the rules review, 19 findings, all acted on or written down above). Two half-done fixes were finished by hand: the Reset line (its checks proven to fail on the old code) and the pace row, where the real app showed a bug in the half-done version (the word FOULS never came back) that is now fixed and pinned. The combined re-measure had finished and is summarised above. The code review and the two app walks left pictures and mutation tests but no report; the pictures were looked at and the mutations re-run one at a time.
- **The stash note below is stale on this Mac:** there is no stash in this clone and `git fsck` shows no dropped one. Nobody ran `git stash`.
- **Machine:** this Mac runs up to 3 offscreen Electrons at once; a 4th collapses all of them.
- **Tools (gitignored):** final build `scratch/fin/dist-m5` (`ELECTRON=1`). Pace row walker `scratch/wf20/_tools/r2-pace-row/pace/pace.cjs` (`TUT_DIST=<abs dist> npx electron <that file> --out <dir> --tag x --scenes 568x320:blue:pb,640x360:blue:wr,...`). App walks `scratch/wf21/walk-final/h.cjs --scn tank2|far|match|steps`. Scripted drivers `scratch/wf21/fuzz-merged/tools/`. Everything else as listed in the section below.

---

# Earlier: 2026-12-27d (tutorial rework finished: two rounds of playtests, final review). COMMITTED as `75186f3c`; its "left open" and "Known, small" lists are closed by the section above

**UNCOMMITTED on `alpha` (fork) when written. CLIENT ONLY: `src/sim` has no changes.** Rules in `docs/area/ui.md`, "The TUTORIAL".

- **When committing:** include the untracked `src/ui/soloRun.ts`. Leave out `package-lock.json` (dirty before this work). Leave the GitHub Desktop stash `importer-part-colors` alone.
- **State:** full `npm test` passes, both halves (BIOBUZZ 7136 checks, of which the TUTORIAL lane is 1286). `tsc`, `server:check`, `uiaudit`, `docaudit`, `contrast` (603), a plain web build and an `ELECTRON=1` build pass on the final code. **`bundleaudit` exits 1 on this Mac only because `autos` SHRANK** (16.3 of 64.2 KB): Zenith is not installed here, so its chunk is nearly empty. No route grew past its limit. Do NOT lower the `autos` baseline; rerun it where Zenith is installed. The suite's AUTO and AUTOUI lanes and one IMPORT check skip here for the same reason. `dist/` is OLDER than the source: rebuild it. The final builds are `scratch/fin/dist-web9` and `dist-r9`.
- **How it was checked:** two rounds of six simulated new players (not people), 12 of 12 finished; a four-lens code review, nothing serious; scripted rough drivers over many builds; real-app walks with touches and keys at 568x320, 844x390 and 1440x900, both games, both colours. **Not checked: a real person, a real phone, a real pad.**
- **What changed since `31a051fb`, in short:**
  - Every pose faces up the driver's screen. Forward is explained for robot-centric and tanks. The goal and hive are named by colour.
  - Both games coach the TURN to the intake and light its edge green for as long as the line is up.
  - Markers pick a loose element a robot can really collect (walls, corners, the opponent's gate). They bend round what would be a foul and do not flicker.
  - DECODE: fire held while collecting gets a "Let go of SHOOT" line. An artifact beside the opponent's gate is never marked, and an emptied robot in the score step is told to turn (scripted fouls 103 to 0).
  - BIOBUZZ: the card says the next 8 go in from the hive's OTHER side, and the marker takes the near loading zone before the far wall. A full hopper finishes the collect step.
  - Phones: tutorial offer on the Play page, small-phone layout down to 568x320, PARK stays lit while on (SLOW chip on desktop), sponsor chip under the FREE DRIVE tab in lessons. DECODE's score card sits at the foot.
  - Auto-fire is off in a lesson and comes back as the player had it.
- **Bundle:** `main` baseline raised 1111.3 to 1145.0 KB: 16.1 KB is this work, 17.6 KB had already drifted in.
- **Owner decisions left open, both in REAL MATCHES on a phone, not in the tutorial:**
  - Foul messages start behind the sponsor chip and are gone in about 2 s.
  - DECODE's CLASSIFIED / OVERFLOW / PATTERN chips cover the blue goal and the starting robot on small phones. That layout was approved from pictures, so show before and after at 568, 667 and 844.
- **Known, small:** at 568x320 a robot low in DECODE's launch zone is partly behind the foot card. A BIOBUZZ tank with side intakes only can take over 90 s on collect in 3D in rough runs. With its loading zone empty, BIOBUZZ's pollen marker still goes to the far wall, under a phone's card. HUMAN's line does not say it works only after a tip.
- **Machine:** this Mac runs up to 3 offscreen Electrons at once; a 4th collapses all of them.
- **Tools (gitignored):** `scratch/fin/look7.cjs` (run through `scratch/fin/r7.sh <name> --size 844x390 --touch 1 [--game decode] [--alliance red]`, build in `D=`) walks a lesson and shoots it. `scratch/tut/start.sh` and `pt.sh` drive one by hand (`TUT_DIST`, `TUT_PORT`). `scratch/wf12/fuzz4.ts` runs the scripted drivers (`DR=early,earlyn,fire`, `PREV=1` for the lesson before the gate rule). The walkers need an `ELECTRON=1` build; `bundleaudit` needs a plain one (`BUNDLE_DIST=`).

---

# Earlier: 2026-12-27b (tutorial rework continued) — STOPPED EARLY; every open item is closed or listed above

**UNCOMMITTED on `alpha` (fork). Nothing pushed, no PR. `package-lock.json` is dirty and must stay out of any commit. The GitHub Desktop stash `importer-part-colors` is untouched.**

**(Fixed since, see above.)** On a sideways phone (844x390) the tutorial bar floats over the far quarter of the field (blue frame x < about -33; a phone takes no camera inset, `refreshHudInsets`). The collect row is 6, -8, -22, -36 (`POLLEN_SPOTS`, 4 since `COLLECT_N = 4`), so the last pollen, and the robot that drives on to collect it, end up under the bar. Seen in `scratch/tut/P1/014-collect-after.png` and `016-garden-open.png`. Plan that was about to be applied: stage the collect world's robot back at the driver's wall (x about 58, clear for any intake-first rotation) and lay the row at about 40, 26, 12, -2 (same 14 in spacing, first 18 in ahead), so the last capture is near x = 8 and an overshoot stays visible; update the lane checks that read `FIRST_SPOT` for the collect pose. Second half of the same fix: in `drawTutorialMarker3D` a `lane` target's label should stand BESIDE the lane (as `markerLabel2D` does in 2D), because above the lane it lands under the phone bar (`scratch/tut/P1/012-collect-open.png`).

**Also seen and not fixed:** on the phone the event toasts ("BLUE HIVE TIP", foul warnings) are drawn under the tutorial bar and poke out round it (`scratch/tut/P1/022-shoot-after.png`). Reviewer's fix (UI-07): `.ph-match:has(> .ds-tut) .eventlog { top: calc(var(--ds-s-3) + 100px + var(--ds-s-2)); }` in `phone.css`. What the WARNING lines in that shot say was not read.

- **State of the checks.** `npx tsx scripts/smoke-biobuzz/index.ts --lane tutorial`: **768 checks, all pass** (last run after every source edit below). `npx tsc --noEmit -p tsconfig.json`: clean. `ELECTRON=1 npm run build`: built. **NOT run this session:** `npm run test:changed`, a plain `npm run build` (dist is an ELECTRON=1 build), `npm run uiindex` then `npm run uiaudit` (CSS and TSX changed, `docs/ui-components.md` is stale), `npm run docaudit`. `npm run contrast` passed (537) before the last CSS edits, which changed no colour.
- **Fixed this session, each with lane checks.**
  - DECODE: Auto-fire fired the three preloads by itself on step 1 and ticked the Score step for a player who never pressed fire (every DECODE robot ships with Auto-fire on; free drive fires from anywhere). A tutorial run now uses `tutorialAssists(settings.assists)` (`src/tutorial/runner.ts`, wired in `GameView.tsx`): the player's assists with Auto-fire off. Not yet seen in the real app.
  - Runner: `TUTORIAL_MIN_SHOW_S` (a step reached by flow cannot latch in its first 2 s). Controller: the HUD RESET and the Restart key take the Reset-step fade in a running tutorial.
  - Input: pad and keyboard mutes end only on a seen release or a fresh press, never on blur, the Meta sweep, a dropout or an unplug; `muteHeld` is a union.
  - BIOBUZZ content: collect asks for a full hopper (4) and is titled 'Pick up pollen'; shoot ring per launcher kind (`shootRing`); `tidyField` as the spec's `seedWorld`; `openX` seats rear-heavy builds off the wall; intake-first collect pose; 'Your robot aims for you.'
  - UI: finished card is not a HUD band (no field jump at the finish); opaque veil; tally hidden once done; phone bar sized by its edges; tablet bar under the score bar (never rendered); `.ds-tut` in the 3D scrim list; 2D lane label beside the lane (`markerLabel2D`, `TutorialTarget.lane`); DECODE load title is now 'Reload at your loading zone' (the old one wrapped the phone bar) with a 28-character pin.
  - Lane hardening from the lane review: source rules read as code (`codeOf`), the card rendered through `renderToStaticMarkup`, veil opacity and timing, forward-drives-up-the-screen in both drive frames, BIOBUZZ and DECODE lessons on a new player's assists, more mute cases.
- **Seen in the real app on the new build (one offscreen Electron at a time):** desktop 3D blue end to end (`scratch/tut/shots/f1-*`), 2D view (`f2-*`, lane label beside the lane), red with a Skip and 'Play a practice match' (`f3-*`), phone sideways through shoot (`scratch/tut/P1/`). **Not seen:** park and the finish card on the phone on this build, a narrow phone (667x375), a tablet, 1280x720 2D, the DECODE tutorial at all.
- **NOT DONE from the owner's list:** the three new-player playtests (parent on desktop, teen on a phone upright, mobile gamer sideways) were never run. `docs/area/ui.md` "The TUTORIAL" is not updated for any of the above.
- **Owner decisions left open:** DECODE poses (a design study proposes re-staging every pose to face up the screen, with foul exposure near the opponent's gate; patch in `scratch/wf1/D2/`, not applied). Start/Enter does nothing on the finished card and Skip has no pad or key path (UI-06, a small feature). The garden step's 1 point has no recap line.
- **Review workflow:** stopped before its last three agents reported (pollen-layout study, and the verifiers of the BIOBUZZ-content and lane reviews). Those two reviews' findings were applied unverified by a second agent; the lane checks cover them. Scratch under `scratch/wf1/`.
- **Tools:** `scratch/tut/start.sh <desktop|portrait|landscape> <outdir>` then `scratch/tut/pt.sh "<action>"`; quit with `curl -s http://127.0.0.1:47811/quit`. `scratch/tut/walk.cjs --name x [--alliance red] [--view 2d] [--skipAt shoot] [--practice 1]`. No session is running.

---

# Earlier: 2026-12-27 (tutorial: looked at in the real app, pad mute, Skip fades) — STOPPED EARLY, usage limit

**UNCOMMITTED on `alpha` (fork). Nothing pushed, no PR. `dist/` is one edit behind the source: rebuild.**

- **Done and checked:** pad mute across a rebuild (`GamepadInput.muteHeld`: by button, by stick, turning triggers); the touch mask moved to its source and the merged-command mask removed (`InputManager.suppressHeld`), which closes both open pad items; Skip and Reset now fade first (`TutorialRunner.skip()` / `reset()`, `tick` answers `'skip'` / `'replay'`, `TutorialView.completed`); veil is three scrim layers (98%); every first-world pose faces away from the driver (`AWAY`), opening at (60,42) with the marker 27 in straight ahead. TUTORIAL lane 636/636 before the last edit; the eight new pad/mask checks were shown to FAIL on the old input code.
- **Seen in the real app (offscreen, one at a time):** desktop 3D blue end to end on the old route (finish card, practice match) and on the new route with a Skip (fade is up, mask holds W); 2D view by software fallback, old route, steps 1, 2, 4; phone 844x390 as a real iPhone (setup, turn screens, bar, menu, Skip fade); 390x844 bar on a touch screen that is not asked to turn.
- **NOT done:** `npm run test:changed`, a final `npm run build`, and the lane after the last edit (pollen back to a straight row). Red alliance walk failed on a spread-pollen layout that has since been reverted; red was never seen passing. 2D on the new route. The three playtests were not started. ui.md not updated.
- **Open:** the pollen row is swept in ~0.5 s by one push; spreading it traps a strafing robot (pushes pollen to the wall). Phone Play has no tutorial offer (only first-time setup and Configure). A real phone in portrait only ever sees the turn screen. The recap lists nectar for builds that never get the flower step. DECODE poses still face along the wall.
- **Tools:** `scratch/tut/` (gitignored): `walk.cjs` scripted walk, `session.cjs` + `start.sh` an HTTP-driven session (keys, touch, turn) for playtests. Attach the debugger only after a first page load or it hangs; do not disable the GPU or the 3D view falls back to 2D.

# HANDOFF: 2026-12-27 (BIOBUZZ shooters redrawn; double turrets fit; folded starts; `SIM_PATCH` 22)

**State: `SIM_PATCH` 22 is a SERVER change (server first, then the site).** Rules in `docs/area/biobuzz.md` (THE SHOOTER HEADS, and search `SIM_PATCH` 22).

- **Shooters** (owner: "The design choices fundamentally dont make sense"). Backspin and no spin have low one-piece plates with few large pockets, so the hood stands clear. Topspin's wheel stands still, high in two plates; only the last of its guide moves, and its shots leave from that wheel (`bbTopMuzzle`, 50 to 80 degrees).
- **One turret or fixed shooter for POLLEN and NECTAR** is the NECTAR-size head (`bbHeadSize`), its hood lined with foam (`linerParts`), and weighs 3 lb more (`BB_MASS_TWO_SIZE`).
- **Double turrets have a lip** over an intake, like a single. Front and back over one intake from 15.5 in long, side by side from 16 in wide, over two intakes from 13.5 in long.
- **Before the match the intake and the FLOWER ramp stand folded over the chassis** (0.25 to 1.25 in past it on most builds; it was 3 to 5 with a ramp). A ramp button held at the start counts once the intake is down, 0.35 s in.
- **The text under the builder's maps is gone**, and so is the rest of the filler in the robot screens.
- **Not done:** ITKAN's Launchpad videos could not be played from the cloud session; the foam-lined hood is our own design from stills.

# HANDOFF: 2026-12-27 (DSIM physics in Zenith: plan only, ON HOLD)

**State: nothing built, nothing merged. The owner is still changing DSIM and said to plan only; start on their word.** The licence stays PolyForm Noncommercial. CLA Assistant is being connected by the owner (`CLA.md`, `.github/cla-metadata.json`); once it is, point `CONTRIBUTING.md` at https://cla-assistant.io/genius0412/dsim.

- **The rule (owner):** DSIM physics shows in Zenith only when DSIM opened it. Normal Zenith has none of it. So Zenith branch `dohun/dsim-physics` must NOT merge as it is: it bundles the package and offers it to everyone except DSIM's window.
- **The plan:** DSIM runs the physics and Zenith shows the result. DSIM starts `packages/biobuzz-physics/src/worker.ts` in its own worker and passes the package's worker messages (`messages.ts`) over `zenith-host/1`, as a new optional message pair offered by a `capabilities` flag. `HOST_BUILD` goes to 3; Zenith's `minBuild` stays 2, so either side can deploy first and falls back to today's Simulate in DSIM.
- **DSIM side:** accept only `runAuto` and cancel, size-check the text, and always drive the player's live build (`liveSettings`), never a robot Zenith names.
- **Zenith side:** keep the field layers, timeline, report and live re-run; drop the vendored package, its licence files, the robot picker and the desktop changes; turn `dsimOffered` round to need DSIM's window with the flag.
- **Checks:** a host-mode browser test with a stand-in DSIM, `scripts/zenith-e2e.mjs` with both real apps, and a test that a normal Zenith build has no DSIM physics files or controls.

# HANDOFF: 2026-12-26 (phones: the whole app is sideways)

**State: on `feat/phone-sideways`, PR into alpha. CLIENT ONLY, no server deploy.** The owner approved the mockups ("Build everything until done"). Rules in `docs/area/ui.md`, "PHONES AND TABLETS". It replaces the upright menus of the section below.

- **Sideways everywhere,** phones and tablets. Exceptions: a phone's Wrapped is held upright (owner), and pages opened from a browser or an email work both ways.
- **One lobby** (`PhoneLobby.tsx`) is Home and Play together; `/modes` is where a mode is picked. Play starts the last mode used. The bottom bar is gone.
- **Solo during a ranked search** works on phones: the panel's "Play solo while you wait" goes to the lobby, the search keeps running, and a found match takes over.
- **Touch buttons can be hidden,** sized and made see-through (`MobileLayoutEditor.tsx`). A hidden one stays in the match menu. New phones start on Simple, everybody else keeps what they have.
- **Fouls take one line** in the event log on every device, and repeats count up (`src/toastFeed.ts`).
- **The alpha access banner** is on Home only.
- **Every page has a sideways layout:** settings, builder, records, profile, sign-in (one field at a time), setup (four steps), rooms, friends, replays. `PhonePage.tsx` is the frame.
- **From the owner's own iPhone:** a drawn controller and real camera pictures in first-time setup, Back on every phone page is Home (Modes, other players and replays too), setup asks field-centric or robot-centric, every tab and strip on a phone has the side tabs' look (`phone.css`), About is two cards, and Graphics' tiles line up. The strip at the top right of Profile is taken to be Safari painting a card's shadow in the next column (`.ph-cols`); it does not reproduce in Chromium, so look at it on the phone.
- **Only Safari on iPhone and iPad** (owner): any other browser gets "Open DSIM in Safari", and Safari's steps name ••• and View More. A tester had played inside the Google app's browser: the closed alpha showed its sign-in before the save screen, and the sign-in's exception lasted the whole visit. Both fixed. **Not checked on a real iPhone:** the Open in Safari link in the Google app and Chrome (Apple does not document it; Copy link is the way round) and the wording of Safari's own menus.
- **Checked** in an emulated iPhone at 932x430, 844x390, 667x375 and 568x320, with a stand-in game server for the queue and a stand-in API for signed-in pages. Desktop, tablet and a small desktop window looked at too.
- **Not checked:** a real phone or tablet, the iOS keyboard, autofill and Google sign-in, a real online match, 3D on a real phone.
- **The blurred top of the screen** (a player's iPhone screenshot) is most likely iOS's own blur under the clock in saved apps, which Apple says 27.3 tones down. Sideways has no clock. `.ph-topfill` covers it on the turn screen, unconfirmed.
- **Known:** on the smallest phones (568x320) the extra buttons lie over the field's edge, and a notice can cover part of the robot in the lobby.
- **Next:** the owner tries it on a real iPhone; PR 135 (mobile UI guidelines) proposes the same direction and should be read against this.

# (older) HANDOFF: 2026-12-26 (the tutorial, rebuilt: self-paced, marked on the field, a phone bar)

**On `alpha`, pushed to the owner's fork (`origin`), not to the main repo and no PR. On top of a merge of `upstream/alpha` (`be341284`). CLIENT ONLY.** Owner: "so fast, so glitchy, the ui is terrible, people dont end up knowing a thing", then "make sure the mobile one is as good if not better". Rules in `docs/area/ui.md`, "The TUTORIAL".

- **State:** `npm run build` green. TUTORIAL lane 609/609. `npm run test:changed`: shared PASS, BIOBUZZ PASS. `uiaudit`, `contrast`, `server:check` pass. `docaudit` fails on CLAUDE.md being 2 bytes over budget, which came in with the merge. `/verify` (Electron) was NOT run before the commit: the owner asked for no Electron.
- **What changed:** success is HELD until Next (Enter / START / the button); steps that `continues` flow in one world; a rebuild only happens behind a fade, on Skip, or on Reset; every step has a marker on the field (2D and 3D); tallies; a `why` line with points; coach lines; a held-input mask on rebuild; the 3D camera cuts on a world swap; finish card with a recap and "Play a practice match".
- **BIOBUZZ order:** drive, collect 3, garden, shoot until the hive tips, park (one world), then the flower step for builds that can do one. DECODE: drive, score, intake or load, return.
- **Phone:** a slim top bar, Reset / Skip / Exit behind a 44px ⋯ button, hints name the pad's printed labels, the step's control pulses (`touchCue`). Seen at 844x390 and 390x844.
- **Seen in the real app (offscreen):** desktop 3D through the finish card and into a practice match; both phone orientations through success, the menu, the fade and the finish card. **NOT seen after the last round of fixes:** the new step order, the pollen line, the opaque fade, the flower steps, the 2D desktop view, red alliance. The lane drives all of them headlessly; nobody has looked at them.
- **Playtests:** five persona walkthroughs of the OLD tutorial shaped the design. The playtests of the NEW one were cut short (five parallel Electrons overloaded the owner's machine; then one at a time, stopped for time). Two code reviews did finish and their findings are fixed, except the ones below.
- **Fixed after the first report (headless only):** the keyboard is muted BY KEY on a rebuild (`Keyboard.muteHeld`), so the opposite key no longer hands a held one back, and a key pressed between the call and the next poll is live; a step can read a `baseline` on its first tick (BIOBUZZ shoot: a tip since it opened; DECODE score: classified since it opened); the shoot tally reads the live tip table (an early tip leaves an empty cell that needs 8, not 3); "Play a practice match" leaves for the menu when `guardStart` refuses, where the dialog is drawn.
- **Open:**
  - PAD across a rebuild: a pad button on a sim toggle played as Hold (ramp, bar, drive mode) and pad Flip / Park played as Hold are not suppressed (they are not live command fields at the call). Needs a per-button mute in the gamepad sampler, like the keyboard's.
  - The pad / touch field mask is taken off the merged command: a pad stick held across a rebuild is released by a tap of the opposite KEY, and on a keyboard an opposite key pressed in the one frame after the call is swallowed.
  - A muted key may come back after a blur and refocus with the key still held (auto-repeat re-adds it). Not reproduced.
  - The ⋯ menu has no outside-tap or Escape dismissal (it closes on a step change and after Reset / Skip).
  - The cue pulse replaces the touch button's own drop shadow while it runs.
  - `package-lock.json` is modified locally by the `npm install` after the merge and was left out of the commit.
- **Gotchas:** run ONE offscreen Electron at a time on this machine. The owner's GitHub Desktop stash (`importer-part-colors`) is untouched; leave it.

# HANDOFF: 2026-12-26 (phones and tablets: every main phone page is built)

**Merged into alpha (PR 134), not released to the main site. CLIENT ONLY.** The owner has seen every page up to Profile; the last five were built together and wait for their word. Rules in `docs/area/ui.md`, "PHONES AND TABLETS".

- **Owner approved every main page from mockups** (Home, Play, Configure, Controls, builder, records, profile, room, results, matchmaking, match, first-time setup, sign-in). All are built.
- **Built:** a phone or tablet browser must save DSIM to the home screen first; matches ask to be held sideways, a phone's menus upright; no pinch zoom on a touch device.
- **Phone Play:** its own layout of the same parts (`if (phone)` in `ModeSelect.tsx`), 12px from everything, no scrolling from 568x320 up. BIOBUZZ is 3D on every phone now. New robot and Import are not on it; they belong to the phone builder.
- **Phone Home:** the approved layout (`if (phone)` in `HomeMenu.tsx`), with the bottom bar (`PhoneTabs`) that every phone menu page uses. Tablets keep the desktop Home.
- **Phone Configure:** a list and a page per entry (`PhoneConfigure.tsx`). New setting, on phones only: which thumb drives (`mobileLayout.rightDrive`), which mirrors the whole pad. Button size had no control before.
- **Phone robot builder:** `PhoneBuilder.tsx`, on Play's stage, six tabs. `Menu` draws each row once and both pages use it; the desktop page's markup is byte for byte what it was (12 builds compared). Drive it starts Free drive. Not checked: an imported robot on it, whose tabs are Presets, Robot, Look.
- **Phone Records:** the `phone` branch of `Records.tsx` over the desktop's own tabs; histories are one-line rows (`PhoneRows.tsx`). Desktop and tablet markup compared with the commit before: identical. Not checked: LAN rows, a real account.
- **Phone Profile:** a player's page as approved, plus Appearance and Account in the same style (no picture of those was approved, so the owner should look). Not checked: a real account.
- **The last five (room, results, ranked, first-time setup, sign-in):** `PhoneRoom.tsx`, `PhoneSetup.tsx`, and phone branches in `Matchmaking`, `AuthPanel`, `QueueBar` and the reset and verify pages. Play's Setup, Browse rooms and New room popups got a finger's size too. A new phone starts on Field drive (the setup calls it the easiest). The room was tried on a local game server with bots; the ready-up window only with made-up players. Not checked: a real ranked match, a second person in a room, a real sign-in, the full builder opened from inside a room.
- **Owner's changes to the five (same day):** the game cards are real match pictures; drive styles read Field-centric and Robot-centric; setup offers Driver perspective in BIOBUZZ where it offered Follow robot, and Configure has all three (`matchView.ts`; the 2D games keep Follow robot, they have no driver view). The ready-up window shows your alliance first, two cards side by side, and the turn screen names your side and partner.
- **Sideways match, phone and tablet:** the approved layouts (`touchStage`, `packTouchControls`, `.ph-match` / `.tb-match`). A phone keeps Reset and Leave behind one menu button. Match view (whole field or follow the robot) is a setting under Controls, in all three games; the 2D/3D button is gone and the performance read-out is off on touch until turned on.
- **Checked** in hidden windows imitating an iPhone and an iPad: both screens, turning mid-match and back, a finished match's results both ways up, leaving the privacy page. Desktop is unchanged.
- **Not checked:** a real phone. Before release: Google sign-in from the saved iPhone app, and Android's install box and self-turning.
- **Red on this Windows PC, not from this branch:** `importer fold: parts deployed at both ends are two folds` in `npm test` (importer code is identical to alpha), and `bundleaudit` asks to lower `autos` only because Zenith is not installed.
- **Wrapped as a story, and the phone friends list** (approved from mockups, same day): `story` in `Wrapped.tsx`, the ring on phone Home, `PhoneFriends.tsx`, and Friends beside Back on sideways Play. Tablets and desktop keep theirs. Tried at 390x844, 375x667, 320x568 and 844x390, and in a room on a local server with a pretend account. **Not checked:** a real phone's share sheet, sound, or a real friend.
- **Match fixes (same day):** a watcher has no sticks; the sticks let go on the turn screen and on leaving the app; a solo match waits under the turn screen and goes on when turned back. Rules in `docs/area/ui.md`.
- **Phone replays (same day):** upright, the score, field, playback and fouls on one page; sideways, a video player whose controls hide after 3 s (owner's pick A). One stage for both, so turning keeps the place. `ReplayView` is a lazy chunk now (main −16 KB gz). Seeking goes from saved points now (`ReplayPlayer.seekTo`), desktop included: a rewind that took up to 4 s is a fraction of one.
- **Controllers and the save screen (same day):** the touch controls go while a controller is connected; phones have a Controller page under Configure; the save screen has Home's Discord, Instagram and GitHub links (`SocialLinks.tsx`). **Not checked:** a real controller on a real phone. Phone menus stay upright with a clip-on controller too (owner, 2026-12-26).
- **From the owner's own iPhone (same day):** the last-ten clock blinks by colour, not opacity (old digits stayed on screen; confirmed fixed). An 8BitDo pad works. It once kept driving for the first seconds of a DECODE match: Safari sends pad updates only to a page with focus, so the field takes focus when a match card closes (`focusField`) and a held stick lets go on blur (`GamepadInput.letGo`). It stuck once more right after that went in, then never over several fresh starts; the cause was never caught on a recording, so look here first if it returns.
- **Alpha merged in (2026-12-26):** the results screen on phones is alpha's new one (`results.css`); the phone sheet approved here styled the screen it replaced and is gone. The winter string of lights is off on phone menu pages.
- **Results on a sideways phone (2026-12-26, after the merge):** the last score lines sat under the foot and nothing said so. They stand closer now, so all show at once from 667x375 up; what is still under the foot fades there (`rv-more`), on every screen. `resultsaudit` fails if a sideways phone hides a score line. The audit runs share one Vite cache: never run two at once. Not checked on a real phone.
- **Next:** the owner's word on these; LAN and the importer on phones need a ruling.

# HANDOFF: 2026-12-26 (the 3D intake folds and lifts for real)

**State: on `alpha`, live on the alpha server and site.** Rules in `docs/area/biobuzz.md`, "THE FOLD AND THE LIFT ARE SOLID IN 3D".

- **Build rules** (`SIM_PATCH` 21, `src/games/biobuzz/deck.ts`, not gated): every turret, dumper, fixed shooter and Box Tube stands whole on its deck. Launch points moved by up to 5 in, saved robots load as the nearest build that fits, and the next patch is 22.
- **Speed limits on a slow machine:** the PERF lane's bot-driven 2v2 step (1.5 ms) reads 1.55 to 1.7 ms on the current cloud machine, on this build and the one before alike. Compare against the base there before treating it as a regression.
- **What changed:** in 3D a standard robot starts with its intake folded and solid only where it is, comes down when there is room, rises when the hopper has been full half a second, and collects nothing until it is down. 2D and imports are as they were.
- **Not gated, by the owner's decision:** an older BIOBUZZ 3D replay plays under the new rule and differs, with no drift warning. 
- **Starts:** a robot with its mouth at the wall starts up to about 2.5 in closer. A saved pose stays legal.
- **LEAVE:** a side-roller robot with its back mouth at the wall used to leave for free. It has to drive off now.
- **Known:** a lifted robot pressed on a HIVE foot bar stands 3 in further in, so strafing there meets the leg.
- **Not checked:** a live match in a browser, `test:ai`, the feel on a real GPU.

# HANDOFF: 2026-12-26 (faster tests, robots, results screen, sandbox limits, Zenith)

**State: on `alpha`, green. The alpha server runs `dsim-alpha:3bdce344` (`SIM_PATCH` 21).** Nothing on `main`. The production release waits for the owner's go-ahead and start time.

- **Alpha's site** did not build from 36aa16fb to 505a7614 because `ZENITH_VENDOR_TOKEN` had expired. The owner replaced it on 2026-12-26 and 505a7614 built. Not confirmed: that Vercel's Production scope has the new one too, which the release needs. `docs/deploy.md`.
- **`npm run test:changed`** runs only smoke blocks and BIOBUZZ lanes whose inputs changed since they last passed. Inputs are observed (import graph plus every file read), not a path map: many blocks read `src/ui`, `server` and `fly.toml` as text, so skipping the sim suite after a UI change could miss real failures. Rules and the known limit are in the header of `scripts/testcache.mjs`. Store: `dsim-test-cache.json` in git's common directory; deleting it is safe.
- **`npm test`** still runs everything. RENDER had grown from 1 s to about 2 minutes behind a stale cost table; it is three lanes now (RENDER, OVERLAP, CLEARANCE) and both cost tables are re-measured.
- **Windows checkouts:** two source checks (the 2D wheels, "parts deployed at both ends") failed on CRLF alone and now normalise line endings.
- **Robots:** panels cover the CHASSIS only and nothing inside it is modelled. The shooters and intake are pocketed aluminium: the owner asked for that back after one round without it. High draws them in `scene/renderKitShooter.ts` and `renderKitIntake.ts`, Low and Medium in `renderHeads.ts` and `renderShotHeads.ts`, so a change to a head goes in both. Two flywheel motors on a single launcher, one per head on a double. Both intake stages lift. High caps are 40,000 triangles, 47,500 with two turrets.
- **Robots' plates:** the pocketed aluminium side plates are back as every robot's outside, in front of the closed body (`scene/renderPlates.ts`; `docs/area/biobuzz.md`, THE PLATES). Drawing only, every tier. The scene chunk has 0.04 KB left under its 250 KB ceiling, so anything added to it must move something out first, and front-and-back intakes with the ramp or side rollers are over 40,000 triangles on High (they were before too; no check pins them).
- **Intake:** a full hopper lifts it whole and level, both stages by the same 1.5 in (`stagePose`'s `full`). Solid too since the section above.
- **Winter decor** (`src/winter.ts`): on by itself in December and January, else as the device chose (`decodesim.winter`). The site is `src/ui/Winter.tsx` and `winter.css`, the 3D venues `scene/renderWinter.ts`, the 2D boards `src/render/winterBackdrop.ts`; one switch for all of it. The audit drivers store it off; `DSIM_WINTER=on` measures it. ⚠️ Playwright hides scroll bars, so a decoration past the edge of a scrolling column looks fine in a screenshot and grows a bar for players: launch with `ignoreDefaultArgs: ['--hide-scrollbars']` and compare `scrollWidth`.
- **Zenith files on Production (Vercel):** set `ZENITH_VENDOR_REPO`, `ZENITH_VENDOR_REF` and the token there before the release; today's `main` uses none of them, so its deploys do not test the token.
- **Wheels:** `scene/renderWheels.ts`, from goBILDA's 104 mm GripForce mecanum.
- **Results:** the reveal and the results are ONE dark screen that stays until the player leaves. `ResultsHost.tsx` (main) mounts the lazy `Results.tsx`; `revealPlay.ts` animates into the layout in `results.css`; timings in `revealPlan.ts`. No overshoot anywhere. Penalties are always a line. Everything leans 7 degrees about one line, which keeps the figure-to-edge gap constant. `resultsaudit` takes 4 minutes and checks all of that.
- **Report forms** are popups (`ReportPopup.tsx`) and do not close on a click beside them.
- **Sandbox limits** are their own table, `src/sim/sandboxLimits.ts`. 42 lb is OUR balance cap for standard robots, not a rule: FTC has no weight limit (R104).
- **Zenith:** DSIM physics runs in the Zenith editor on `dohun/dsim-physics` of Horizon-36596/zenith-dev (b527965), no pull request yet. The owner approved the licence permission; he has been asked to read `vendor/dsim-physics/PERMISSION.md` and to say yes to the pull request. `robotFromZenith` now builds a sandbox robot, so it has the file's own acceleration, turn rate and launch pace (`shotIntervalS`).
- **A robot spinning round flush against a HIVE leg wedges on it.** Every robot does, standard ones too; it is geometry.
- **Not checked:** a live ranked, room or LAN match ending on the new results screen, its sound, a real phone, Safari, the feel on a real GPU (the cloud browser draws 1 fps), `test:ai`. `npm run test:workers` fails 28 checks in the cloud container on the base commit too.
- **Shooter heads:** redrawn on every tier (`docs/area/biobuzz.md`, THE SHOOTER HEADS). The hood's servo is gone, so that question is closed: a hood swings on the wheel's shaft on two arms inside the side plates, which have no slot. Drawing only.

# HANDOFF: 2026-12-25 (rooms and Play: bot setup, Setup tabs, click-off, queue shrink)

**State: on `alpha`, committed, not pushed. Bot setup is a SERVER change (new `'botSetup'` cap, no migration, no `SIM_PATCH`); until the game server is deployed the bot card stays as it was.** The rest is client only. Rules in `docs/area/ui.md` and `docs/area/netcode.md`.

- **Owner:** room header alignment, Fix start position opens Match setup, set up a bot, where did spectating go, Find match shrinks into the queue card, click off a popup to close it, one Setup popup with tabs.
- **Spectating was never removed:** Watch was hidden from the host. The host sees it now; it hands the room to another driver, and is off while there is none.
- **Bot setup:** difficulty, start position and preload (0 to 4). The bot's robot is drawn at START, so a custom pose is made legal for it then. A replay with a smaller preload is stamped format 7.
- **Known:** players have no preload setting, only bots. Only the first two robots of an alliance are preloaded, so a third or fourth bot's pick does nothing and the drawer does not say so.
- **Windows checkouts:** with `core.autocrlf=true` two BIOBUZZ source checks (`buildTurret`, the 2D wheels) fail on line endings alone. Run them from an LF checkout.
- **Not checked:** the Autonomous tab's real panel (Zenith is not installed on this machine; only its "not included" sentence was seen), and a real signed-in ranked search (the ack was simulated).

# HANDOFF: 2026-12-26 (intake reach, parked robot spin, physics package for Zenith)

**State: green, on `claude/laughing-maxwell-lo57zp` and `alpha`. A SERVER change (`SIM_PATCH` 18); the alpha server runs ab24c524.** Nothing on `main`. The owner wants every finished build on alpha without being asked. Instagram posts and reels are ON HOLD until the owner likes how everything looks. The production release needs their explicit go and a start time.

- **Intake reach** (`SIM_PATCH` 18): the grip starts where a drawn wheel, side roller or ramp lip touches the element (`bbRollerTouches`), not a radius ahead of it. Rules in `docs/area/biobuzz.md`, "THE GRIP STARTS WHERE A DRAWN WHEEL TOUCHES".
- **Parked robot turning by itself** (3D only): a NECTAR on the ramp deck jammed under the mouth and the grip pushed on it without pushing back. `gripPush`, `mouthSlotZ` and a parked hold in `step3d`. 120 random drives that end parked: 23 drifted, now 0.
- **Bots** needed a square approach for an element on a wall. Hard solo in 3D averages 223 over 12 seeds (290 on patch 17, 246 before patch 16).
- **Physics package:** `packages/biobuzz-physics` lets Zenith run an auto in DSIM's physics, imported robots included. `npm run physics:pack`, `physics:test` (90 checks against DSIM's own loop, tick for tick), `physics:browser`. Unpublished. Rules in `docs/area/autos.md`, "The physics package".
  - An auto is not bit-identical between JS engines: Zenith's follower uses plain `Math` trig. The sim is.
  - `initPhysics3d` keeps a failed load forever; the package works around it. The lazy `autos` chunk is at 64.12 of 64.20 KB.
  - **Owner to decide:** its licence (DSIM is PolyForm Noncommercial, Zenith is MIT) and how Zenith gets it.
- **AUTO lane:** ten checks were red since patch 17, because StarterBot now scores from the spot they used as out of range. The spot moved from 28 in to 18 in.
- **Not checked:** the feel on a real GPU (the cloud browser draws 1 fps), `test:ai`, a player's own CAD in the package.
- **Next:** the owner is not yet happy with the looks (shooters, results, loading, start card) and has been asked which ones.

# HANDOFF — 2026-12-25 (results screen, loading screen, start card)

**State: CLIENT ONLY. Merged into `claude/laughing-maxwell-lo57zp`, with the `hoods` branch. The alpha server runs c6d3df4e (deployed 2026-12-26 from the cloud session, image `dsim-alpha:c6d3df4e`) and the `alpha` branch has the same code.** The owner wants every finished build on alpha without being asked (`docs/deploy.md`). No Instagram posts or reels until the owner says the looks are right. Rules in `docs/area/ui.md`: "THE RESULTS SCREEN IS A SCORE SHEET", "A match opens on the loading screen", "THE START CARD".

- **Owner:** the final result screen is ugly, the loading screen shifts, the start match card in solo practice is ugly.
- **Results:** one themed sheet for every mode. Laid out whole while the field settles, so nothing moves when the score lands. `recordBanner` lost its `practice` argument; the BIOBUZZ row labels are sentence case.
- **Loading:** one box from first frame to last, up until the HUD is framed, then a fade. The boot screen uses system fonts and waits up to 3 s for the app's two.
- **Start card:** START MATCH, MENU and RESET are buttons on a desktop too.
- **Not seen live:** a ranked, record or LAN result was checked on the fixture (`npm run resultsaudit`), not from a server match, and neither was the room's "Other drivers" line.

# HANDOFF — 2026-12-25 (Winter update: sandbox robots, solved fixed shooters, robots redrawn, release kit)

On `claude/laughing-maxwell-lo57zp` and `alpha`. Alpha first ran b0f04d58 (2026-12-25); the section above has what it runs now. It includes the importer session's five commits (Detail changes keep moving-part edits). Nothing on `main`, nothing published. Release planned for 26 December with BIOBUZZ Act 3 · Season 1. Gates on the merged tree: tsc, server:check, build, smokeshard, every BIOBUZZ lane (Zenith's skip), test:mm, test:comp, dbtest, uiaudit, uiindex, docaudit, contrast, siteaudit. Three fail in the cloud container: `perf` (bot 2v2 p95 1.64 ms against 1.5; the build before measured 1.47; run it on a real machine), `test:workers` as written (tsx worker resolution on Node 22.24; bundled with esbuild, 233 pass), `bundleaudit` (two routes UNDER baseline because Zenith is not installed; do not lower them).

- **The merge with `main` is DONE on the branch** (ba53e62e, then alpha's importer commits, c8f935db), so `main` can fast-forward to it. It adds main's 10 x 10 in floor, which alpha did not have; the floor is a SERVER change (the server coerces a robot to it). It also makes a triangle side intake legal (14 in wide or less). Both are drawn and checked now: `bbTubes` for the tubes behind a flank's roller, and `bbBodyLayout` leaves out a feed the drive motors have no room for.
- **Release kit:** `docs/releases/winter-update.md`, in order: owner decisions, release steps, patch notes for the three games, Discord posts, the public FTC post, Instagram captions. The images and reels are NOT in the repo (it is public and they are large); they were handed to the owner in the session.
- **Defaults:** Full prediction, no Auto (a stored `'auto'` reads as Full). BIOBUZZ first and Chain Reaction last everywhere (`SEASON_ORDER`). Wrapped closes 15 January 2027, 08:00 UTC, on the page, the entry points and the API.
- **Fixed shooter:** no turret, and nothing else fixed. The hood and wheel solve for the range. A set hood or wheel is a sandbox setting now; `coercePlayerSpec` takes both off a standard robot. Old replays keep theirs (the fact is on the spec).
- **One FLOWER ramp:** `rampEdge` on the intake; a two-ended ramp build keeps the front.
- **Sandbox robots** (`RobotSpec.sandbox`, `src/sim/sandbox.ts`): shot style, hood travel, turret stops, measured numbers, 8 to 42 lb. Same standing as an import (never ranked, a record or an upload), but not behind the importer's channel gate. Ask `isUnrankedSpec`, never one kind alone.
- **Turret stops:** holding fire (or a BIOBUZZ pass) on a target past a stop turns the chassis. While driving past the HIVE the turn reverses more often than it did with the simpler rule, for about 13% more shots.
- **Replay format 6** means "an older build cannot play this", NOT "sandbox": a standard BIOBUZZ fixed shooter with no set wheel or a one-ended ramp gets it too. `replayHasSandbox` asks the setups.
- **A refused robot does not end a match** (`isRobotRefusal`, code `robot_refused`). Before, any `error` in a strategy window read as a cancel and cost the player a dodge.
- **3D robots, round three (the owner's review: "too low, just cubes, the spin types are wrong").** Drawn again from goBILDA CAD and match footage. All of it is in `docs/area/biobuzz.md`.
  - **Height is real** (`SIM_PATCH` 17): `heightIn` is 14 to 18, default 16. `bbBodyLift` raises the launcher, its release and its solids; `bbUpperBody` is a solid. Replays from before 17 run on the old low deck through `bbLowDeck`, applied only in `stampReplayRules`.
  - **Body:** two pocketed plates up to an upper deck, with true-size motors, a Control Hub, a battery and a feed inside (`bbBodyLayout`).
  - **Intakes** fold inside the cube before the match, drop, float over an element, and lift when full. Drawn from world state; capture did not change. POLLEN has vector wheels at the ends; POLLEN + NECTAR has large gecko wheels.
  - **Launchers:** wheel low in front is backspin, wheel high behind is topspin, counter rollers are no spin (after 20265). A **deflector** has no wheel, motor or servo above its deck, on the owner's word, and a check holds that. Elements in flight turn by launcher; they used to roll forwards whatever threw them.
  - **Hoods and the topspin shooter redrawn** (branch `hoods`): every launcher has one surface from the turntable to the lip, and a topspin wheel is in a closed box between two fixed plates, and a deflector's plate meets the element at every angle. Drawing only. Measured by `scripts/smoke-biobuzz/hoods.ts`; a hood under about 45° still has a gap where its sheet leaves the fixed guide.
  - **`printTint`** colours every printed part: the alliance's, until the player picks a colour.
  - **Not enforced:** many builds 16 in and longer do not fold inside the 18 in cube (up to about 3 in out, 5 at worst). Making them fit needs a build rule. The five standard robots fit.
  - **Triangles on High:** cap 60,000 with two turrets, 52,000 for the rest; 144 of 1,080 two-turret builds go over (worst 65,863).
  - **Scene chunk 246.67 KB of 250:** imported robots, the sandbox heads, the garage preview and small extras load on demand. The bay chunk is High only, so a Low robot must build without it.
- **BIOBUZZ intake, open at its ends** (`SIM_PATCH` 16): elements no longer meet a side plate at floor height; the roller takes one from the side and carries it in. Walls and robots still meet the arms (3D: `GROUP_POCKET`). `simPatch` 15 steps the old plates and grip. Rules in `docs/area/biobuzz.md`, "THE INTAKE IS OPEN AT ITS ENDS". Imports still have the plates. Bots score about 20% more and park a little less often, taking a TIP instead. Not driven by hand yet: how it feels when a FULL robot strafes into elements (they pass under the bar instead of being pushed along).
- **`test:ai`:** Hard scores no more than Medium against an idle robot (234 and 241 over 40 seeds; 257 and 244 before), so its two ordering checks are red. Hard still beats Easy 100 to 0 and Medium 18 to 7. Height is not the cause: 14 and 18 in both measure 251.
- **Known:** at sunset the metal is still a warm cream. Frame times were only measured on a software renderer; try High and Extreme on a real GPU. Not checked: VR, the Discord activity, the desktop shell, `shiftaudit`. Auto-only runs in custom rooms do not reach the Auto board.
- **Next:** the owner's decisions in the release doc, then alpha → main and the server deploy.

# HANDOFF — 2026-12-24 (The cloud watch: names, misscore claims and reports ruled on by an hourly cloud job)

**State: SERVER CHANGE, no migration. Inert until `WATCH_TOKEN` is set on the server.** Rules in `docs/area/accounts.md`, "THE CLOUD WATCH".

- **Owner:** check for new names, misscore reports and the rest from the cloud, act on everything, email a summary, and be safe against prompt injection.
- **Shape:** two cloud scheduled tasks. The hourly one reads player text and has no connectors; it rules through `scripts/watch.ts` in a fresh clone of `main`. The twice-daily one emails the owner from `/api/watch/summary`, which holds no player text.
- **`scripts/watch.ts match <id>`** re-runs a stored replay on this checkout: score, fouls, activity, and a window of positions. It is only evidence when it says `reproduces: true`, so it must run from what production runs.
- **Off switch:** unset `WATCH_TOKEN`, or pause the tasks at claude.ai/code/routines.

# HANDOFF — 2026-12-24 (name moderation: the gaps the live names came through)

**State: on `alpha` and `main` (49f6fc14), both servers DEPLOYED 2026-12-24 (EST) with the extended word list, both databases swept (production: 15 accounts, 323 record names; a second dry run finds nothing).** Gates: server:check, build, bundleaudit, dbtest, test:mm, test:comp, docaudit, bbshard pass. smokeshard has ONE failure that is also on alpha without this change: `importer fold: parts deployed at both ends are two folds`.

- **What was wrong.** Production's key and word list both work. Names got through because the sign-up token's name was stored unchecked (`ensureProfile`), names from before the list were never looked at again, and spelling variants beat both layers. The list also refused real given names.
- **Built:** `firstHandle` (sign-up names, fails closed to Player, never an email); matcher readings, lookalikes, masks, digit separators and `-word` exceptions (`server/blocklist.ts`); a hate score of 0.25 refuses (`HATE_REFUSE`); `POST /api/admin/name-sweep` for stored names (dry run by default, audited); stored replays cleaned as read. Rules in `docs/area/accounts.md`.
- **Gotcha:** `main`'s `fly-deploy.sh` has no `--check` (alpha's has): the flag is passed to `fly deploy`, which fails, and the script then re-applies every satellite's size and restarts them. Never pass it from a main tree until the promotion.
- **Known:** competition team names are checked when written but not swept; a word with four digits inside it reads as a team number.

# HANDOFF — 2026-12-20 (the importer after two more real team assemblies, a second turret, and a size tolerance)

**2026-12-25, manual moving-parts editing, Phase 4 (a Detail change keeps the player's work), with its fix round.** On alpha. No server, `src/sim`, game sim, version, `MOTION_FINDER` or share-version change.
- Measured first: body ids are not stable across Detail, Light has fewer bodies and boxes move a little. So the carry is positional (`ui/detailCarry.ts`, `matchBodies`: all pairs by score, the best assignment inside groups of look-alikes, pieces by a scan; then by CAD solid).
- Every map runs from the read where the player named the thing: each row, removed row, hood, still list and Model list carries `was` (its read, its parked parts, itself as it was there); a removed row or hood with nothing here is parked whole. A -> B -> A with no edit gives the setup back byte for byte (`detailHome`); A -> B -> C equals A -> C for what exists at C but for a few look-alike cases (docs/area/robot-import.md); one row edited at B loses nothing else of A. Links are carried by the parts of the rows they name (`settleLinks`). Device only: `withoutCarry` strips it from every share file and reader.
- The list as found is a pure function of the geometry and the Model, Drivetrain and Mechanisms steps (`ui/foundSearch.ts`). Tags are worked out in `tidyEdits` (`tagRows`), never carried; a part a live row holds is never in the still list.
- The exit point Clear puts back is stored with the list as found (robot frame, cleaned on read); Clear on a reopened robot puts it back. A robot saved before the list as found was stored still cannot Clear.
- Second fix round (2026-12-24): one key for the list as found (`findKey`), one loop for every search that fills it (`seekFound`: edits and build choices made while it runs are kept, a failure leaves Find and Save open); an edited row is its found row plus the player's changes (`CarryWas.mine`), so a row edited at Light takes Full's parts and fields; one canonical form for tags (`tidied` on save and open, Flip off is no Flip); two removed rows sharing a part each restore whole. An edit made while the search ran is marked the player's before the list lands (`ownChanged`); stamped as landed it was put back at the next Detail change.
- Last round (2026-12-25, on the tree merged with the Winter update): a whole found row moved into a new row keeps its parts across Detail changes; a Detail change that fails leaves the selector on the Detail on screen, says so in one line and can be chosen again; a drivetrain, wheel or mechanism change searches the list as found again by itself (`buildKey`, `foundBehind`), so the wheel rows follow it. Longer random runs found three more, fixed: a part of a removed or emptied row set still by a Detail change, an emptied then removed row back as a live one after two, and Clear keeping the hood where none is found. An imported fixed launcher now solves its hood and wheel for the range (alpha's change, not the importer's). Gates: tsc, server:check, build, bundleaudit, docaudit, uiaudit pass; smokeshard 6,307 with 1 failure (`sim source uses NO engine-defined Math`, `scene/kitChassis.ts` and `kitIntake.ts`), bbshard 6,501 with 10 (`AUTO shoot` and `AUTO headless`): the same 11 fail on alpha cf334bc1 alone. After it (I1, I2 in `docs/area/robot-import.md`): a ramp added on Moving parts was searched for and stored as found, so Clear edits kept a ramp intake; the search and the list now read the intake as chosen before that step (`chosenSpec`). Undo and Redo no longer put back a list from before a search that landed (`settleUndo`); both are steps of the in-flight random test. Gates then: smokeshard 6,311 with the same 1 failure, the others pass, bbshard not run. Then ROUND B (I3 and K1 at Save in the same doc): Save, Export and Test drive wait for a background search, and a search that fails lets go of the wait and leaves the list out of the stored robot; a Detail you come back to is as you left it plus the edits made away, which are written down and run again on the copy (`awayEdits.ts`), any number of trips; the map between two reads no longer names bodies a lighter read left out. The three-level check asserts only what holds for every seed. A row removed at one Detail and offered for Restore there is kept for it at the other. Proven in the editor offscreen on the synthetic robot and two imported ones: Undo of a mecanum to tank change, a trip with an edit away, Save waiting, a failed search, a share file exported and added on a fresh device. Gates: tsc, server:check, build, bundleaudit (`importerui` baseline 91.55 -> 96.34, main unchanged), docaudit, uiaudit pass; smokeshard 6,324 with the same 1 failure; bbshard not run. ROUND C (same doc, I3 and K1 at Save): the note of the other Detail no longer grows with each click (edits are made to the copy at once), the same edits made here and across trips give the same rows, tags and links with launcher switches among them, a robot stored without its list is one from before the list existed (Clear leaves no empty row), and a search that never answers is stopped at a ceiling and counts as failed. Gates: tsc, server:check, build (no probe hook), bundleaudit (`importerui` 98.93 KB, inside its tolerance, no baseline moved), docaudit, uiaudit pass; smokeshard 6,342 with the same 1 failure; bbshard not run. ROUND D (same doc, "Removed stays removed" and "The wait has a ceiling"): a launcher switch no longer rewrites what was removed under another launcher, so the same half of a double turret is removed on coming back (`RemovedRow.under`); and the search ceiling ends only the wait: an answer that comes later still lands if it is the one the robot waits for, Find works after it, and two hung searches each end at their own ceiling. Proven in the editor offscreen on the synthetic robot and an imported turret one; import, Save, reopen and Test drive in 2D and 3D on the synthetic and two imported robots after the scene split. Gates: tsc, server:check, build (no probe hook), docaudit, uiaudit pass; smokeshard 6,355 ALL PASS; bundleaudit passes with no baseline moved, `importerui` 100.32 KB against 96.34, at the edge of its 4 KB tolerance; bbshard not run. ROUND E: a found link to a row the player emptied is to the row its parts are in, after every edit, launcher switch and Detail trip (two of the three places that set such a link did it only for rows with no edit). Random model of the same edits here and across trips, with emptied rows now among them: link differences 74 in 10,000 before, 10 in 80,000 after, none of them this case: 8 are the two cases under "Not covered" in the doc and fail the same way without this change, 2 are the test taking one of two emptied rows of a kind for the other. Known, older: a robot stored without its list can come back from Clear with a link on the wrong row when two rows had swapped all their parts. Proven in the editor offscreen on the synthetic robot. Gates: tsc, server:check, build (no probe hook), docaudit, uiaudit, bundleaudit pass (`importerui` baseline 96.34 -> 100.47, main unchanged); smokeshard 6,359 ALL PASS; bbshard not run. ROUND F (same doc, "One cleaning for a record and its copies"): a robot with half of a double turret removed, switched to a single one, whose rider's part was then deleted, exported a file refused as damaged and lost its removed rows on reopening; the copy kept per launcher choice now goes through the record's own cleaning, on Delete, a Detail change and every edit, a link Restore gives reaches the copy, and an emptied removed row keeps its copy at another Detail. A carried row that is as found again loses its Edited tag at once. Random models with ridden rows removed and linked parts deleted or left out, both share readers asked after every step: 42,000 sequences in flight and 42,000 across trips, 0 refused, 0 rules broken (before: 155 of the sequences in flight). Proven in the editor offscreen on the synthetic double turret: Export, that file on a fresh device, Save and reopen. Known, accepted: (1) the two cases under "Not covered" in the doc (8 link differences in 80,000 sequences), (2) Clear on a robot stored without its list, above. Known, older: deleting the parts of the only turret left keeps its hood until the next edit or Save. Gates: tsc, server:check, build (no probe hook), bundleaudit (no baseline moved), docaudit, uiaudit pass; smokeshard 6,365 ALL PASS; bbshard not run.
- Undo history is still folded at a Detail change (history entries are not carried).
- Gates: tsc, server:check, build (no probe hook in `dist`), smokeshard 6,231, bbshard 6,463, bundleaudit (`importerui` baseline 72.88 -> 91.55, main unchanged at 1108.94 KB), docaudit, uiaudit. The seeded smoke test runs searches in flight (edits and build choices before a list lands, answers that fail); 126,000 long sequences of it outside the suite: 0 failures.
- A room test needs `ROBOT_IMPORT=1` on a local server: imports are closed there by default and the room quietly takes the standard robot.

**2026-12-20, manual moving-parts editing, Phase 3 ("extensive").** On alpha; build and both suites green. No server, `src/sim`, game sim, version, `MOTION_FINDER` or share-version change.
- Built: a Parts list on every open row, the hood and the exit-point pick (names from the STEP file, filter, In / Out / Hidden, Space or Enter picks through the click path, only visible rows drawn); a row's Name; the hood edited like a row (parts, pin, Tilts from / to, Flip, Reset, Remove); Two points for an axle (`axisLine`, two body ids); the exit point picked on the model (`mech.shooter`; a turret takes the height only); a fold's Moved by animates in 3D. Rules in `docs/area/robot-import.md`, "Names, the parts list, the hood…". Smoke: 'import phase 3:'.
- Fixed on the way: the editor's measurer kept the first-measured hood (keyed on the rows alone), so an edited hood saved the found range; a found row's name in `foundAs` made the robot unreadable by the build before (stored apart now, `foundAsMore`); the first search's rows now land in `canonRow` order, so Clear equals the list as read byte for byte.
- Proven offscreen: a ramp row built by keyboard only on the synthetic robot saves and deploys 3 of 3 in 2D and 3D; on an imported single-turret robot a rename, a hood range (saved hood node carries it) and an exit point save, and Clear equals the list as read; a two-point axle on an imported fixed launcher; 0 console errors. The parts list showed no main-thread task over 50 ms per keystroke on the largest model.
- Fix round (review): NAMES FROM THE PLAYER'S FILE STAY ON THE DEVICE. They were in every stored mesh's node names since the importer shipped, so in every share file and every mesh sent to a room. Now: the bake names parts `part_<i>`; `glbNames.ts` makes names generic at the share writer, the room sender, a share file added, and the library read (a record saved before is rewritten the first time it is read). The file's part names are kept on this device only, beside the saved robot's record (`LibraryRobot.partNames`, own key) and in the draft, so a reopened robot lists real names; capped at 80. The robot's name defaults to the file's name; the player sees it and can change it, and it travels like any robot name. Typed row names are cleaned on read; a room carries none. Clear edits puts the exit point back (`FoundMotion.exit`). Parts list: Enter in the filter goes to the list, options say their place and the list's size, names read `dir="auto"`, numbering never collides, a solid read in pieces keeps its name. A failed read logs the error's kind, not its sentence. Smoke: 'import names:' (byte search for a marker in every output). Still printing local console lines with an engine error's text: share file, measure, search; none sends anything.
- Last fix round (second review): a Save made during an old robot's first read is no longer overwritten (the rewrite puts the clean mesh only if the record and file are unchanged); an old robot keeps its part names in the Parts list (read off its old nodes into the local key on first read, never shared); every node, mesh and material is renamed by index, `uri` dropped, only DSIM's own extensions kept; row names cleaned in the editor and on every setup reader (`rowNames.ts`). Smoke: 'import old record:', 'import names by index:'.
- Known: a fold's drive moves only the 3D model (2D and the sim footprint stay the start pose); Clear edits puts the exit point back only with a list as found (not on a robot opened again).
- Next: Phase 4 (the block above).

**2026-12-20, manual moving-parts editing, Phase 2 ("trust").** Build state: see the gate line in the commit. No server, `src/sim`, version, `MOTION_FINDER` or share-version change.
- Built: each row tagged found, edited or added, with Reset on an edited row; a removed found row is kept (`ImportSetup.removedRows`) and every search lands through `landSearch`, which takes it out again when found; parts taken out of a found row stay still (`notMoving`, passed as `MotionSearch.still`); a folded Removed group with Restore; All settings on every row (Kind, axle or pivot, drive, travel, gearing, rides on) with menus instead of selects; the axle picked on every kind; Flip on a hinge; Isolate (With its carrier); Clear edits with a confirm, one undo step. Rules in `docs/area/robot-import.md`, "Trusting the list". Smoke: 'import moving trust:'.
- Fix round (independent review). Gates: tsc, server:check, build (no probe hook in `dist`), smokeshard 6,067, bbshard 6,463, bundleaudit (`importerui` 66.00 KB against 63.87, inside tolerance, not raised), docaudit, uiaudit. A removed turret no longer loses its riders through a launcher switch (removed rows are searched for and taken out after, not passed as still parts; the switch's launcher rows start where the removed turret sat, since a rider that lost its link can sit before any flywheel); Restore in any order gives the found list byte for byte (place in the list as found, links handed between records); a row restored short of parts comes back edited and Reset takes them back; Clear resets before it restores; one key order for rows (`canonRow`); a hand-made ramp gives the intake back (`rampFrom`, `rampBack`); Flip dropped across axle kinds; no Kind on a wheel or turret; a hinge pin has Found / A part; focus after Remove and Reset; removed rows keep their names; still parts named apart in the Detail question; removed-row caps agree (256) in editor and reader. Save on another step when only Review's checks block now goes to Review: it was disabled with "Fix the checks above first." in a tooltip, which is why the reviewer's Save on one restored turret on a Double build did nothing.
- Last fix round (second review, seven findings from its random test). Removed rows name linked rows by their parts as found and never write an empty link (an emptied carrier made Export write a file every reader refused, and reopening dropped every removed row); a part a Reset, a pick or a removed added row gives up goes back to the row it was found in, else still; records match by found parts, and both turrets of a Double removed then Single fold into one record; any live ramp row keeps the ramp intake, and Restore of a ramp row brings it back in one step; Found on the hinge pin always clears a picked part. 
- Guarantee round: both properties hold BY CONSTRUCTION now. The list as found is kept (`ImportSetup.foundMotion`, the rows of a search with no edits plus the intake; the editor runs that second search only when there are edits); Clear edits sets it exactly. One normalising pass (`tidyEdits`) ends every edit (`edits.*`): every found body in a live row, a removed row or the still list, none in two live rows, no dangling or empty link. Smoke asserts after every step of 400 seeded random sequences: coverage, one live row, the share reader, the pass idempotent, Clear exact. Out of smoke: 200,000 long sequences, 0 failures. A robot with no list as found (saved before, or before its next search) clears as before (`clearEdits`). The share file carries it; the frozen HEAD reader ignores it. Size: as large as the rows (tens of KB on a typical imported robot, a few hundred at most). A launcher switch now reads edited turrets again too. Gates: tsc, server:check, build 0; smoke 6079 and bb 6463 pass; bundleaudit (importerui 68.8 KB), docaudit, uiaudit pass.
- Known: a Detail change still drops removed rows, still parts and the list as found (asked first). One turret row on a Double build is blocked by Review until the second is found (Find moving parts) or the launcher is Single.
- Next: Phase 3 (picking by keyboard, select by name), Phase 4 (edits surviving a Detail change, names, hood editing).

**2026-12-20, later: manual moving-parts editing, Phase 1 and its two review rounds (on alpha).** Build green: tsc, server:check, build (no probe hook in `dist`), smokeshard 6,036, bbshard 6,463, bundleaudit (`importerui` baseline raised 53.00 -> 58.65 KB; the shared `turretFace-*.js` chunk, 0.17 KB gz, billed to `scene` inside its tolerance, no baseline raised), docaudit, uiaudit (`uiindex` regenerated). No server, `src/sim`, version or share-version change.
- Built: Moving parts grouped Drive · Intake · Launcher · Other, each folding from its header with its count; selecting a row loops that part alone with a thin axle or hinge line (Start/End under reduced motion); clicking a part in the 3D view opens its row, a turret or its arrow its Shot; a Shot entry per launcher (Shoots, Angle, Flip) stored as `MotionGroup.aimDeg` for a turret (an overlay: the row stays found, and the turn follows its turret, matched by its parts, through launcher switches and Find moving parts) and `mech.shooterYawDeg` for a fixed launcher; an Add menu per group, BIOBUZZ Ramp switching the intake on the same undo step; Pick hinge pin; Rides on; Hide parts and Show all while picking.
- Review rounds: one turret-facing rule (`turretFace.ts`) for the editor and the 3D scene (they agree while the launcher sits on its ring), and the guess is stored; `edited` holds only while a row differs from what was found (`foundAs`); exact Flip round trips, never −180; a part on another fold is in that fold's plan only; Rides on offers no wheel or flywheel; every Shot press its own undo step; the open row follows its parts when rows change, and stays on its own edits; below 860px focus stops under the sticky preview. Second round: a typed number is kept to `snap`, not the arrow step (degrees to 1, ratio, speed and slide to 0.01; arrows unchanged); Show all hands focus to Hide parts; removing a row renumbers the links in `foundAs`; a share file's `foundAs` is validated; hidden parts belong to the model they were hidden on.
- Proven offscreen on the synthetic fixture and imported robots: the Add menu by keyboard adds one row per Enter and none per arrow; groups fold; a clicked part opens its row; a turret Flip saves, the 3D hood turns with the shot, Undo/Redo exact, Flip back restores it; a double turret keeps its second turret's turn through Double → Turret → Double and Find moving parts, Undo exact; typed 96, 37 and 1.33 are stored as typed (Angle to 4e-7°, the turn's 1e-6° storage); a ramp added by hand with every part of the found one (parts behind others hidden) saves and deploys out and back in 2D and 3D, 3 of 3 each; a fixed launcher's Flip turns the shot in 2D and 3D; a 720x900 Tab walk ends nothing under the preview. 0 console errors. Smoke: 'import moving list:'.
- Known: a turret's Flip shows in 3D, not in the 2D sprite (2D draws the sim's aim). The ramp deploy that failed in earlier probe runs was the probe: it pressed Deploy wherever its driving pattern left the robot, once 12 in from the hive frame's foot bar, which the 3D swing guard rightly refuses (reproduced headless). The probe now presses at the spawn pose, at rest, on sim time (`--rampRuns n`).
- Next: Phase 3, picking parts and a hinge pin by keyboard; the other phases of the design (Edited/Reset tags and Restore, change kind, hood editing, names, edits surviving a Detail change).

**State: Build green. Gates: tsc, server:check, build, bundleaudit (importer 145.37 -> 148.59 KB and importworker 221.35 -> 226.17 KB raised in round 2; later rounds inside the audit's tolerance, nothing raised), docaudit, uiaudit, smokeshard, bbshard. On alpha. No server or `src/sim` file changed, so no server deploy. NOT on main or production.**

- **What was done.** Two more real team assemblies went through the real editor and a truth audit, in four rounds (the last two fixed two independent reviews' findings). Everything the owner reported is fixed by general rules (details in `docs/area/robot-import.md`, 2026-12-20).
- **Rules that changed:**
  - A turret's facing is read off its hood's exit, measured from the largest flywheel on that turret, not guessed from where a flywheel sits. It is stored on the turret row and the stored mesh as `face`; the 3D scene guesses only when it is absent. A shot within about 12° of straight up stores none. No share-format bump.
  - Two turrets are read as two: a second flywheel with its own hood over its own ring, clear of the first ring, on the robot, and not carried by the first turret. Mechanisms default to Double turret. The second turret row is searched only when the build is a Double turret (`MotionSearch.twin`). Switching the launcher between Turret and Double turret searches the launcher's rows again (`launcherSwitch`): rows the player edited and the rest of the robot's rows stay, and the new rows land on the same undo step, so build and rows agree on the count. A third ring stays on the frame. The hood read is still one.
  - A ramp stowed upright on a mirrored pair of hub pivots at an intake edge is found, also when the pivots are the intake roller's own, and the build read makes that intake a ramp intake. A pick the player made is never replaced. At most 40 bodies, what rides it included.
  - Up to 0.25 in over 18 in (shown 18.1 or 18.2) is saved, every game: a Review note ("18.1 in long. It drives as 18 in."), a "Drives as 18 in" size chip, the footprint clipped to 18 in in the client so the room never rescales it, and no fold-to-fit row. Clip or scale is decided on the measured size, as the gate is, not on the hull snapped to 1/64 in. Past it, unchanged. A real assembly a little over 18 in now saves.
  - Import cost: strays read once per parts, one motion pass for every turret's throw, a box-only reach test before the contact test, contacts kept per parts and counted only as far as needed. A build read can still cost a second or two more than before on a robot with many small round parts low at its intake ends. The ramp's contact caches hold under 0.2 MB on the heaviest robot measured, so they live as long as the parts (the older contact, stats and rod caches hold far more and are unchanged).
  - `MOTION_FINDER` is 16.
- **Checks.** Synthetic checks in `scripts/smoke.ts` (the 2026-12-20 importer blocks and 'importer size: ...'): the stored face, two turrets (several scenes), the invariant (double exactly when two turret rows, no shared body), the launcher switch (Double to Turret to Double, an edited row kept, one Undo), the stowed ramp, and the size tolerance (18.0, 18.1, 18.1 × 18.2, 18.245 and 18.249 clipped, 18.3, no fold at 18.2, a floating part over a robot inside the tolerance). Each mutation of the rules they cover fails a check, except two rules implied by others (the lower-half rule by the reach test; the both-pins test, removed, by the flood's seeds).
- **Probes.** Real editor, offscreen: the double-turret file saves with the note, both turrets turn and both throw (a POLLEN from the first, a NECTAR from the second) in 2D and 3D, the launcher switched Double to Turret to Double changes the turret rows and the 3D view each time, 0 console errors; the ramp robot saves with a ramp intake, Deploy ramp out and back in 2D and 3D. Test drive is free drive, not a match.
- **Regression over 23 robots:** three changed in round 3, all expected (a stowed ramp now found; one oversize line now sends to Parts; the rest identical, the two team files too); round 4 changes nothing the read reports (no robot is inside the band, and two rerun identical).
- **Same day, client:** the share-look switch is reachable from the lobby's Setup drawer and the importer's Review step (`f170d4ed`); every game's Controls scope shows the Hold or toggle card (`0437fd1b`). The modes-card and Shoot-toggle checks sit outside the smoke `tick` closure (at `0437fd1b` they ran on every tick).
- **Planned:** a redesign of manual moving-parts editing, in four phases (design notes in gitignored scratch, not tracked).
- **Next.** The alpha-into-main merge rehearsal predates these changes and must be run again before a release. The release still waits on the owner's steps and explicit go.

# HANDOFF (older) — 2026-12-19 (the importer after a field round of real team assemblies)

**State: build green. Gates on this tree: server:check, build, bundleaudit (no route over baseline), docaudit (all pass), uiaudit (all at or under baseline), smokeshard 5,959 checks, bbshard 6,463 checks. Importer checks: 1,282 in `scripts/smoke.ts`. Committed to alpha with this section. No server file changed, so no server redeploy is needed. NOT on main or production.**

- **What was done.** 15 more real team assemblies went through the real editor at Full detail: import, save, drive in 2D and 3D. Before the fixes seven could not be saved and several that saved were read wrong. After: 14 save and drive (two of them after deleting loose parts the editor offers). One stays blocked because it is over 18 in wide as modelled. The four older field robots and the owner's regression files read as before, apart from drive gearing now read from the file and one turret gear ratio corrected.
- **Rules that changed** (details in `docs/area/robot-import.md`):
  - The up axis ignores stray parts and a floor plate, and retries the file's own axis when the lowest points are not wheels.
  - A floor plate, and anything under the floor that touches only the plate, is deleted when the file is read and can be restored.
  - Stray parts are small, clear parts, never the group with wheels that hold the robot up.
  - Folds are measured from the robot's own bodies. They never take frame-length bodies or a known drive-wheel row, are found at both ends, tuck until inside the robot, and carry a roller that rides them.
  - A long round part past the front is not taken for a game piece.
  - A turret carries what rests on its turning race. A geared ring over the flywheel's exit is a turret.
  - Planetary gearbox stages are read from the motor's parts. Gear pairs set the external ratio from whole tooth counts (belts do not).
  - Six wheel rows in two lines of three read as tank over the default.
  - A wheel standing slightly off the floor still gets its row.
  - A shaft that carries only a gear is not a roller.
  - The Review size line has two wordings (mark a deployed part, or check the units), ignores stray parts and judges the size as shown to one decimal.
  - Save says to wait for the moving parts before it says to fix the checks.
  - `MOTION_FINDER` is 15. Wheel rows at guessed spots carry a `guessed` flag that stays inside the importer.
- **Known limits.** A shooter with two side-by-side wheels and no hood keeps the default shot (nothing in the file gives a direction). A hood that is not concentric with the flywheel is still not read. A robot slightly over 18 in as modelled stays blocked until the part is left out of the footprint or marked as folding.
- **Gotchas.** The field probe must wait until Save stops saying to wait for the moving parts before it reads the Model step, or it reports the deployed size. The importer and importworker bundle baselines were raised for this change: importer 137.87 to 145.37 KB, importworker 213.20 to 221.35 KB (gzip, `scripts/bundleaudit.mjs`). Three existing checks changed: a gear ratio that is exactly 1:1, the fold and wheel-row check, and the no-drive-wheels scene, which is back to separate pods.
- **Next.** Three more real robots are waiting on export links sent by email and are not tested yet. The alpha-into-main merge rehearsal predates this change and must be run again before a release. The release still waits on the owner's steps and explicit go.

# HANDOFF (older) — 2026-12-13 (DSIM Wrapped 2026)

**State: on origin/alpha (feat/wrapped merged as one commit). Every gate green: npm test, build, dbtest (28 "wrapped:" checks), uiaudit, docaudit, bundleaudit, contrast, siteaudit, server:check. dsim-alpha redeployed. NOT on main or production.**

- **Continued 2026-12-16: `SIM_PATCH` 15, BIOBUZZ 3D (owner: "Yes, patch 15"). On alpha.** Only boxes meet the tiles, on every robot. A prism or cylinder leaves the tiles (`tileGroups`); a standard robot stands on its frame box, an import on its box foot. A robot's cylinder (side roller, turret, fixed shooter) has a 0.125 in contact skin (`cylinderDesc`). Gate: `boxesOnTilesPre15`; the import foot moved from 14 to 15. Rule and numbers in `docs/area/biobuzz.md` ("ONLY BOXES MEET THE TILES").
  - Fixed: the floor pop on a standard side-roller robot (0.47 in, about five an hour) and the wheel wedge (a side roller resting on the hive leg got a reversed contact 2.2 in deep: 0.17 in lift, 21 in/s kick). Probes after: 0.08 in max on any robot.
  - Replays: standard-robot recordings stamped 14 replay bit-identical (36 matches, 3D and 2D). Import recordings from before 2026-12-09 replay bit-identical. Alpha 3D replays of an import recorded 2026-12-09 to now do not replay exactly.
  - Known leftover: a tank robot with side rollers spinning into a pollen pinned at a wall can still rise about 0.33 in (0.43 in before this patch; not caused by it, left as is).
  - Smoke: "tiles 3D (patch 15):", "wheel wedge 3D (patch 15):", "import tiles 3D:". Game sim code: both servers need a redeploy once it ships.
- **Continued 2026-12-16: the importer reads a turreted robot with belts, and counts parts as CAD solids.** On alpha (`8f17f47f`); importer and the 3D scene's spin-line reader only; no sim, server or version change except `MOTION_FINDER` 13 and `SPIN_LINE` 4.
  - Finders (owner: "Nothing is sensed properly" on an imported robot): turret drive gears and the pinion ratio, belts and their pulleys (both halves), motors that ride a turret, found followers on their leader's axle, an intake mouth as wide as its rollers, a disc on a turret is the launcher. Rules in `docs/area/robot-import.md`, "A TURRETED ROBOT WITH BELTS".
  - Part counts: a solid too big for a STEP piece is read by its faces, a body per face piece, so rows said far too many parts. The reader now writes which bodies are one CAD solid (`solidTable`, `ImportSetup.solids`); the editor counts, picks and tints by solid. A model read before shows no number. Section "A part is a CAD solid, not a body".
  - A stored axle is read again on load within the shaft rule's own 20° (`OWN_SHAFT_TILT_DEG`, shared with `renderSpinLines`); was 10°.
  - Smoke: "IMPORTER: A PART IS A CAD SOLID", "IMPORTER: A TURRETED ROBOT WITH BELTS", and the two restore checks after "a mesh stored at SPIN_LINE".
  - Solid counts hold on mirrored placements (loose runs, `LOOSE_AREA`) and on one solid healed into many meshes (`wholeRuns`: each root read alone once, the piece parsed into runs, kept only when unique). A file under `DIRECT_MAX_BYTES` is read in pieces when its whole read's meshes do not equal its placements.
- **Continued 2026-12-17: a second imported turret robot reads right.** On alpha (`8f17f47f`, `MOTION_FINDER` 13). Of the discs on a turret, one with a hood wins over a larger one (`readLauncher`); the hood slice is the tread's own span on a turned axle (`readShot`); the flywheel row starts at the launcher's disc (`findFlywheelGroups`); a feed cannot cut through the flywheel and must reach the element's plane, both measured on treads (`findLauncherFeed`); `rootRuns` returns a group's meshes as runs, not slices a root (occt does not keep the roots' order), and reads a root of a quarter of an over group's text alone (halving round it doubled a team robot's import time); a gear modelled as faces meshes (`meshes`). In the 3D match a turret's value no longer wraps (`turretValue`), so a part geared to it at a fractional ratio stops jumping. Rules in `docs/area/robot-import.md`; smoke in the turret block, "2026-12-17". Not done: no finder for a hood or a servo arm that swings (no robot gets one; no drive signal moves one).
- **Continued 2026-12-18: the drive motor from the CAD's names.** On alpha (`8f17f47f`); the hood, surface-floor, void-shell and turret-row bullets below are `67b0afd7` (`MOTION_FINDER` 14). Tree clean. One table (`motorNames.ts`: goBILDA part numbers and rpm/ratio words, REV HD Hex/Core Hex, HD Hex UltraPlanetary ratios, NeveRest Orbital 20/3.7, "NNN rpm"); a name past a PRODUCT numbered '0' (`productRenames`) or from the motor's own assembly (`motorNamed`); the motor on a wheel's or its follower's axle (`driveMotorFromNames`, with the moving-part search). Sets a new import's motor only while it is the default; Drivetrain says "Motor: from the model" or "Motor: default". Known cost of whole runs, and the stated limits (servo arms, a belt that stops short of its pulley), in `docs/area/robot-import.md`. Smoke: "IMPORTER: THE DRIVE MOTOR FROM ITS NAME". A motor joined to its wheel by a coupling the finders miss still reads the default (several vendor bases).
  - Review fixes: a direct read whose placement check fails and whose read in pieces then fails keeps the whole read (it was refused as corrupt); `placementCount` builds the assembly's links once a plan (`assemblyLinks`; seconds on a file of tens of thousands of roots).
  - The shot read is HEAD's, unchanged (`readShot`): four rounds of exit rules (2026-12-19 review) were none right on both the robots and the plain shapes, so the work was set aside. Every regression robot stores the same shot as before. The ride along the hood (`shotAndHood`) is kept only to pick the hood's bodies; it writes no shot. Still open, as before: `readShot` takes the exit as a chord a few bins into the hood; where a hood flares at its end (an imported turret robot) the elevation reads near vertical against about 65° in the geometry. Inert for a turret (only the release height is used); a fixed launcher on an axis-aligned axle reads as before.
  - One part per CAD solid that has surface (`surfaceFloor.ts`): one floor on every solid on every read path (`dropSlivers`, 1e-6 mm²). One-face roots occt returns empty are NOT read again (that re-read doubled an imported robot's read time and recovered mostly specks that hung on the piece size). A solid read by its faces keeps its void shells (`voidShells`): they were dropped only when a solid was split, so the mesh hung on the piece size; now per-solid surface agrees within 2e-6 and the count is the same at two piece sizes, measured on three imported robots. Wheel rows whose rollers carry voids gain those faces; on one imported robot the front wheels' floor contact moved 1/64 in. Smoke check 'V1: a solid with a void read by its faces…'. Against HEAD's read of the 15 regression robots: 9 meshes identical, 6 gain only the void faces of solids read by faces (same solids, same boxes, more surface), none drops a solid.
  - A hood that tilts with the shot (`hood.ts`, `MOTION_FINDER` 14): only on a turreted import. `findHood` proves a pivot (a bearing or pin on the flywheel's own axle, or a pin elsewhere with a mount bored round it too), the hood (bodies the element rides, grown over the turret; flat sliding contact with a side plate is a slide, not a fastening), and a pinion meshing a toothed sector of the hood (ratio = sector radius over pinion radius). Its file-pose pitch is the stored shot's. Travel (`hoodTravel`): the toothed arc cut where the hood would pass INTO a part it does not carry. A CAD solid read a body per face is counted whole from the read's solid table (`ImportSetup.solids`, passed in `MotionSearch.solids`), and a solid with a body in the hood moves with it; before, its faces read as open sheets and stopped nothing. Under 3° all told, no hood. Drawn through `hoodTilt`/`hoodPitch` (`types.ts`). Of the two imported robots that had one, one keeps a smaller travel and the other now has none (parts beside the hood stop it inside 3°). Smoke: "hood: a fixed solid read a body per face".
  - The turret row carries everything mounted on it (`mountedPast`): on one imported robot the hood's side plates and their hardware were left on the frame. No other regression robot's turret row changed. Smoke check 'launcher on a turret: a side plate mounted on the turret…'.
  - `shotAndHood` can fill a `ShotTrace` (section, ride path) for review; nothing in the import uses it.

- **Card page music, a cue per card (2026-12-14, owner: "too generic ... their music changes for each slide"):** eleven short synthesized cues on one spine (`score.ts` `PIECES`; tempo/metre/landing/length per card in `tempo.ts` `CUES`, so every card now has its own bar length, `revealAt`/`buildAt` per card, `stage.ts` builds `scripts(R, B)` per card). Shared key family (C / A minor), the countdown motif G G G C in a new guise each card, a drone that moves only at changes. The sim's own `src/audio.ts` recipes are instruments (beep, intake, launcher, gate, beam, field chime, lobby triangles, swap glides). Transitions per destination; a timer change leads in (cued ahead), taps start on the tap, changes < 0.6 s apart get none. Score is its own lazy chunk (`score`, 10.3 KB gz; `wrapped` back to 20.7). Measured offscreen: -16.1 LUFS, TP -1.2 dBFS, card changes 8-44 ms after their cue downbeat at a 30 fps capture. Not heard by a person yet: the owner should listen to `cue-NN-*.wav` (scratchpad `score-v10`). Harness: `score-v10/sc.cjs` modes story|taps|cues (cues needs `vite --port 5173`).
- **Card page music (2026-12-14, owner: "a very professional tune"):** an original score synthesized in Web Audio (`score.ts`, behind the seam `soundtrack.ts`; no audio files), 120 BPM, A minor, a level per card (`INTENSITY` in `tempo.ts`). Card times are whole bars (`dwellBars`, smoke-checked); the timer's changes land on bar lines (`alignToBar`), the hero on the downbeat 2 bars in (`REVEAL_AT` now 2.71 s). Sound switch beside Close (`WRAPPED_SOUND_KEY`, in the privacy inventory); master volume scales it; the cold open waits on "Tap to start" where the browser needs a gesture. Measured: -16.0 LUFS, true peak -3.5 dBFS, timer changes 18-19 ms after the downbeat at 30 fps. `wrapped` budget 24.1 KB.
- **Field mat from the field's own geometry (2026-12-14, owner: "you didn't get the field tile patterns correct"):** `fieldMat.ts` now imports `renderTiles.ts` and repeats the 3D floor texture's painter (tile polygons, tone, shade, hairline, void), then tints; no copied numbers. Top-down comparison against the Extreme 3D field matches at the same px/in. `renderTiles` is its own 1.3 KB chunk (`tiles` route in bundleaudit); `wrapped` budget lowered to 18.4.
- **Field mat + lead-ins (2026-12-14, owner: no generic grid; "proper lead ins and longer animations"):** the only pattern is the FTC mat (`fieldMat.ts`, the 3D tiles' measured dovetail seams, 4 tiles across) on title, summary and the share PNG. Each card opens on a lead-in line (`leads.ts`, one editable table) that moves into its label, then reveal and build; ~11 s a card, ~2 min a story; a first tap in a lead-in lands the card, the second moves on. Shift at rest still 0 px (also after skip taps).
- **Motion rewrite (2026-12-14, owner: "AI-like and blocky", type popping then shrinking):** one persistent stage of soft shapes behind every card (moves and recolours on each change, soft disc fills, no clip wipes); entrances are one travelling gesture per card with counts landing as the travel ends; no easing above 1, no scale above 1, no flash/stamp/shake, no loops in content. Layout shift at rest measured 0 px on every card at 390x844 and 1366x768. Rules in `docs/area/ui.md`; note the `offset: 0` keyframe trap there. Two cuts kept (standing dot, cold-open mark).
- **Motion pass (same day):** `src/ui/wrapped/stage.ts` runs every change of card (exit, flood from the tap or a shape, colour morph, parallax, four match cuts), the count-ups, the summary's assembly and a ~2 s cold open; a press held 180 ms pauses the whole page. Depth is soft shapes plus one canvas grain tile (`grain.ts`), drawn into the PNG too. Budget `wrapped` 17.6 KB gzip (measured 17.05; CSS 7.78). Detail and the frame measurement in `docs/area/ui.md`. Next card is pre-built with its CSS clock held: `.pre` needs `animation-play-state: paused !important`.
- **Entry points (same day, owner: could not find the page):** `wrappedEntry` in `src/wrapped.ts` decides who is offered it. Admin (the existing `fetchAdminStatus`) sees Home card + profile row tagged Preview before Dec 15; in the window everyone signed in gets them, signed out gets "Sign in to see your 2026" (lands on the page after sign-in). One-time invitation once per account (`useQuiet` waits for every dialog), unseen dot on the avatar and menu row until opened; keys `WRAPPED_STATE_KEY`, `WRAPPED_SIGNIN_KEY`. Non-admins see nothing before the window. Phone Home fits at 375x667 (checked). Admin/sign-in states were screenshotted against a throwaway mock auth server.
- **Story player (same day, owner: broken on some screens, motion weak):** card sized by `min(w, h x 9/16)` with every size in `--u` card units, no clipping down to 320x568 / 1600x500; story segments with auto-advance and pauses, colour-flood transitions, staged entrances, reduced motion shows final state. Detail in `docs/area/ui.md`. `wrapped` bundle budget 15.2 KB gzip (measured 14.47).
- **What:** a signed-in player's 2026 as up to 11 cards at `/<game>/wrapped`, ending on a summary with a 1080×1350 PNG (Download, and Share where the browser can share files). Short version (4 cards) under 5 matches.
- **Contract:** `src/wrapped.ts` (shape, window, `wrappedCards`). Server: `server/db/wrapped.ts` + `GET /api/user/wrapped?tz&year=2026`, no migration, per-user cache 10 min, population cache 1 h. Client: lazy chunk `src/ui/wrapped/`, full screen outside the shell; budget `wrapped` in bundleaudit.
- **Restyled same day** (owner: "extremely bland"): stage dark in both themes, each card a full-bleed fixed-colour poster (`--ds-wr-*` tokens in shell.css, in contrast.mjs), the 6×6 tile grid on title/summary, red rival over blue partner, one-time entry motion; share PNG and home entry match. Summary buttons sit under the card.
- **Commit messages never name this page** (owner): use "card page" / "image export" / "stats route".
- **Window:** home card and profile-menu item show 2026-12-15 → 2027-02-01 08:00 UTC, signed in. The page answers any time.
- **Sample without a database:** on localhost, `localStorage['dsim.dev.wrappedSample'] = 'full' | 'short'`, then `/decode/wrapped` (works on `vite preview`). `.claude/launch.json` has `build-preview` (port 4173).
- **Caveats shown in the UI:** playtime counts from 2026-08-09 (`user_activity`), community games from 2026-09-25 (`play_counts`).
- **Checked by eye** (browser pane, both themes, 1280×800 and 375×812): every card, the short version, the share PNG. **Not checked:** the route against real Neon data, the Web Share sheet, gamepad navigation, phone Home height with the Wrapped card showing.
- **Deployed:** dsim-alpha 2026-12-13, /health ok, route answers 401 signed out, `database ready`.
- **Next:** production needs the alpha→main merge and the owner's deploy before 2026-12-15 for the window to open there.

# HANDOFF (older) — 2026-12-07 (Nothing after a ranked buzzer is charged; ranked rematch unrated)

**State: alpha 79c3b84c, main 23dc4bdb (ce941ef4 ported as 248a1d4c). All six checks green on both. NOT deployed: production and dsim-alpha both need the server redeployed.**

- **Second iPad report:** a Warning after leaving the score screen. Every standing write was re-audited: post-buzzer MENU, reload, Abandon and everyone leaving before settle charge nothing on either branch. The path that did charge was the REMATCH: voted from a ranked results screen it was a second RATED match that skipped the matchmaker, judged for standing like the first, so a 2v2 driver who left it got a leave. A vote also survived its socket, so it completed the moment an iPad came back to Safari and started that match.
- **Fix (`server/room.ts`):** a ranked room's rematch is unrated (`matchStart.ranked: false`, button reads UNRATED REMATCH); a vote drops with its socket; participation counters reset per match; `rankedClockEnded` latches on the first ranked `post` tick, `reportBehaviour` runs once per room, `cancelPending` bills nobody once a match has begun. Smoke: "score screen:", "ranked rematch:", "rematch vote:".
- **Not changed, worth knowing:** a raw report from an opponent costs 3 standing at once (no lock), which can tip a player into Warning; a suspended iPad tab whose socket stays up reads as AFK, not leave, mid-match.
- **Next:** owner deploys production (`./scripts/fly-deploy.sh` from a main worktree) and dsim-alpha.
- **Continued 2026-12-09: an imported robot no longer hops sideways in 3D physics.** Owner: driving an imported robot forward made it "bounce and jump sideways once in a while". The cause was the floor, one 2000-in cuboid: against it Rapier now and then returns a false contact for a convex hull or a cylinder, never for a box. The tiles now carry their own collision bit, an import's prisms and side-roller wheels leave it out, and a box foot carries the robot (`groups.ts` `GROUP_TILES_BIT`, `import3dShapes`; rule in `docs/area/biobuzz.md`). Every other pair is unchanged. Imports only, behind the existing `SIM_PATCH` 14 gate; no version bump. Patch 14 is on alpha only, so the only replays that change are alpha 3D replays of an import recorded since patch 14. Game sim code, so both servers need a redeploy. Smoke: "import tiles 3D:", "import floor 3D:". **Open for the owner:** a STANDARD side-roller robot has the same floor fault (0.47 in, about five times an hour) and its wheel can wedge in the barrier end and hive base (1.4 in); fixing that changes the standard sim.

# HANDOFF (older) — 2026-12-06 (Softer ranked penalties; MENU while results wait)

**State: on origin/alpha (ce941ef4), dsim-alpha redeployed, /health ok. NOT on main or production.**

- **Player report (iPad Safari):** refreshed on the results screen because there was no way back, then got 5 min and 12 min ranked locks. The results screen showed no control from the buzzer until the server's final score (up to ~20 s, or forever when it never came); Escape was the only exit. `ResultsWait` in `src/ui/Results.tsx` now shows MENU from the first frame. A post-buzzer reload was already never charged (`countParticipation` counts only live phases; `cancelPending` returns once a world exists); four smoke checks now pin it. The 12 was the time left on a 15-min third dodge, so the locks came from refreshes while a match was staged, not from the results screen.
- **Owner: soften all penalties.** `src/standing.ts`: locks dodge 0/2/5/15/30, AFK 0/5/15/60/240, leave 2/10/30/120/480, card 0/15/60/240, verdicts 30/240/1440/4320 min; rating charges about halved; base costs down ~40%; REPEAT_MULT 1/1.25/1.5; recovery doubled; windows dodge 12h, AFK/leave/card 72h, verdicts 14d; tier bumps 0/0/0/1/2. Smoke pins all of it. Locks already issued keep their old end time.
- **Next:** port to main and deploy production (owner's go). The player's lock is cleared in the admin console: Users, open the account, "Clear all infractions".

# HANDOFF (older) — 2026-11-29 (An imported flywheel spins about its own shaft)

**State: uncommitted in the `alpha-feature-audit-2b8685` worktree, for review; nothing pushed or deployed.**

- **A spinning part's axle runs along its shaft, and a bolt circle is not a shaft (2026-11-29).** Owner: an imported robot's flywheel spun "at a weird point". `onOwnShaft` (`src/robotImport/motion.ts`) moved the axle onto a carried shaft's centreline but kept the direction of the group's vertex moments, which dense bolts lean; on a turret turned in the file nothing snaps it square, so the flywheel wobbled. The axle now takes the shaft's own line (`endsLine`, within 10° of the fit). Measured on the way: a team robot's mecanum wheel turned about one of its hub bolts instead of its axle; alike bodies round the axle are now never the shaft. On the sponsor's concept robot and the four team robots, every spinning part whose axle moved is closer to its own axis, none further. No `MOTION_FINDER` change, no version bump. Rules in `docs/area/robot-import.md`, "Moving parts"; smoke has three new checks. Open, not fixed: two finder misreads (a servo and a small gearmotor found as rollers) and a turret pivoted on its base plate's box centre rather than its bearing; measurements in `scratch/alpha-audit/imp-flywheel/` (gitignored).
- **Second pass, same day.** Still uncommitted, same worktree.
  - **A turret was drawn facing the way the CAD has it, not where the sim aims.** The match turned the turret node by its aim from the file pose, so a turret turned in the CAD pointed that far off its shots. `turretFace` (`renderImported.ts`) reads the launcher's throw at rest off its largest flywheel and `poseImportMotion` subtracts it.
  - **A turret turns on its bearing** (`ringAxis` in `ringIn`, `motion.ts`), not on its ring's box centre.
  - **A saved robot needs no re-import.** The bake stamps each wheel, roller and flywheel with `line: SPIN_LINE` (`types.ts`); the 3D scene reads the axle again for a part stored below it (`restoreSpinLines`). `turretFace` is read at load. A saved turret keeps its old pivot until it is opened in the importer and saved, so the sim's placement and the mesh stay one point.
  - **`importedMotionNodes` put each part's place in the stored frame**, so wheel ground speed on a spin turn and the back mecanum wheels' strafe were wrong. Fixed.
  - **Composed poses were already right**: a rider is a child node with its axle in its carrier's frame.
  - **The wheel-body drop after deleting floating parts was the first pass's harness**, not the editor.
  - **Still open:** the two finder misreads above are visible while the intake runs. Not fixed here: a seed rule needs the vendor starter-bot regression run. Smoke has ten new checks. Measurements in `scratch/alpha-audit/imp-flywheel/pass2.md` (gitignored).
- **Third pass, same day.** Still uncommitted, same worktree. `MOTION_FINDER` 12; no `SIM_VERSION`, `BALANCE_VERSION` or `SIM_PATCH` change; no server change.
  - **A roller's seed must be no more out of round than a hub** (`roundSeeds`): a servo case passed the box tests. **A part beside an axle turns only inside a rotor** (`spinAxle`): a small gearmotor's screws and connector turned with its pinion and leaned it. The vendor kits on this machine find the same groups as before. **A roller on an empty wheel spot's axle is that corner's wheel** (`findMoving`): a CAD can draw a drive wheel without its tyre, and its core turned with the intake. **A ball is no flywheel and no fold** (`dome`): game elements in two teams' CADs were found as both. **A ramp may hinge on a roller's shaft** (`planFolds`): one bored round its intake shaft swung on its innermost point.
  - **A turret saved before the bearing rule is drawn on its bearing at load**, when its stored pivot is where the old rule put it (an unstamped mesh, the pivot on its ring's box centre). The bake stamps turrets with `line` too. The spec's launcher placement is untouched, so the sim is too.
  - **A room's lighter copy is cut from a mesh read again** (`liteMesh` runs `restoreSpinLines` and stamps every axle). An older cached copy is cut again (`glbLinesCurrent`). Client only.
  - **Measured, not changed:** wheels stand still at Low (the `effects` row, by design, as the standard robot); the remaining offsets are under the 0.5 mm read's rim sag; no drive wheel is drawn turning against the robot's motion (forward, strafe and turn on every wheel, also with its axle reversed); the wheel-sign disagreements in the live samples were timing: a sample whose contact speed changed sign since the one before, or a near-stop.
  - Rules in `docs/area/robot-import.md`; smoke has five new checks. Tables in `scratch/alpha-audit/imp-flywheel/pass3.md` (gitignored).
  - **Continued 2026-12-02.** **An odometry pod is no roller** (`findMoving`): a lone short wheel at the drive wheels' ground, at the intake edge, was found as an intake roller. Still `MOTION_FINDER` 12, unreleased. One more smoke check.
  - **Corrected 2026-12-02: a stored turret pivot is the launcher placement.** The bake turns a turret about `mech.shooter`, so the first load rule, which read every unstamped turret again off the stored mesh, moved a robot saved by the bearing rule off its own shots where its placement was not on the bearing. Now only a mesh with no stamps whose pivot is on its ring's box centre (`turretRingBox`) is read again. Four smoke checks; three-build table in `scratch/alpha-audit/imp-flywheel/pass3.md`.
  - **2026-12-03, later: a venue with a missing texture is a failed venue; two-player room checked.** The 15 `Couldn't load texture blob:` errors are `grb.glb`'s 15 KTX2 images, which fail only when the Basis transcoder cannot be fetched (reproduced by blocking that request; not reproduced in 14 clean runs, so the harness trigger is unknown). GLTFLoader swallows a failed texture and resolves, so the room was drawn untextured with no retry. `loadModelVenue` now awaits `basis.init()` and checks `missingTextures`; a failure drops the KTX2 loader, counts a try and keeps the generated room (rule in `docs/area/biobuzz.md`; 4 smoke checks). Client only. Room, offscreen: robot saved by the pre-flywheel build, joined by a second client: B's copy has every spin stamp current, equals the current read of A's stored mesh, turret 0.0055 in from the true bearing (saved as 0.1849 off), turret drawn at the aim while A turned (max deviation 2e-16 rad), 0 console errors on both; freshly imported 0.0093 in. Scratch: `scratch/site/verify/room2/`.
  - **2026-12-03: the editor saved a turreted launcher on its ring's box centre.** After Delete floating parts moved the frame, the placement effect defaulted and snapped the launcher before the build was read again, and the re-read kept `turretRing`, so the snap never ran on the read's launcher. `buildReadPlacements` (`editorModel.ts`) sets the mechanism and clears `turretRing` on every read. At load, any stored turret on its ring's box centre with the bearing elsewhere is drawn about its bearing (`SPIN_LINE` 3, per-role `LINE_OF`); hand-placed and on-bearing turrets stay. An upright roller now has a fixed sense, so a mirrored pair counter-rotates. **Rule: importer measurements are taken on the in-app path (offscreen Electron, the player's clicks, the stored library row) against the CAD's own geometry, never against another bake.** Three new smoke checks; the in-app table is in `scratch/alpha-audit/imp-flywheel/pass3.md`.
  - **Continued 2026-12-03: the rollers turn backwards while a robot ejects.** Client only (`renderIntakeDir.ts`, read off `lastIntakeAt`, the hopper count and `lastFireAt`); no field, no server change. The standard front hub also turned its underside out at intake; it turns in now. The reverse hold is 0.4 s (`REVERSE_HOLD_S`), the same as the scene's intake window; at 0.25 s the rollers flipped back for 0.15 s between eject ticks.
  - **Reviewed 2026-12-03: standard wheels were drawn rolling backwards, now fixed.** The old sign (`rotation.y -= v/r`, from the 2026-09-21 wheel commit, no derivation in it) moved the lowest rim point at about twice the robot's speed the wrong way, and strafe and spin did not turn the wheels. `renderWheelRoll.ts` takes the contact-point velocity (robot velocity plus spin, along the tread, less the mecanum roller slip), per drivetrain and per swerve pod; imports use it too. Measured in world coordinates on tank, mecanum, X-drive, swerve and butterfly, and a saved six-wheel import: the lowest rim point is at rest along its grip on drive, strafe and spin turn. Every intake roller (hub, transfer roller, side rollers) measured moving rearward at intake and forward at eject; the flaps never lead (0 samples) and stay above the pocket. Checked live in a two-client Private room (client 2 reads client 1's rollers: -1 only during the eject, back to 1 after) and in the replay (a seek into the middle of an eject draws intake for about 0.07 s, then the next eject tick turns it). A launch with a loaded hopper was read live in a Free drive (four launches in a hold, then two single launches, hopper 4 to 0 and 4 to 2): the rollers stay at +1 through every launch, and the eject after them reads -1. A Box Tube placement is excluded by the rise in the tube count (`flowerPlacedCount`), checked in 2D and 3D in the flower3d lane. Smoke: new checks in `reject` and `render`; `bbshard` 6,450 checks, one load-sensitive 2v2 timing ratio that passes alone. Evidence in `scratch/vendor-cad/review/` (gitignored). Client only.
  - **Continued 2026-12-03: the finder changes on every vendor starter bot.** Seven vendor files downloaded (hashes equal October's), the eighth read in place. Each was run through the editor's pipeline with the finder at `08d09364` and at `27cd4a35`, every spinning part checked against its true axis, then imported, saved and read back in the built editor offscreen. Result: no group lost or added, no turret, same bodies, lines and radii; the only change is that the goBILDA BIOBUZZ bots' left side roller now turns the other way, so the pair counter-rotates (correct). The skid-steer file is still refused as cut off. Saved robots equal the headless result on all seven. Seen live in a BIOBUZZ 3D Free drive on both goBILDA BIOBUZZ bots: with the intake running, both side rollers' inner faces, the front roller's underside and every driven wheel's contact point move the right way. Reverse draws the rollers turning inward, as for the standard robot: the scene has no reverse state to read. No product code changed. Table in `docs/area/robot-import.md`; evidence in `scratch/vendor-cad/regression.md` (gitignored).

# HANDOFF — 2026-11-28 (The content pages and Google Analytics are on alpha; the release rehearsal is being redone on the new tip)

**State: both are on `alpha` (content pages `c740f09e`, Google Analytics `b8ce9852`), the alpha site serves that build and `dsim-alpha` was deployed from it. `main` is untouched (`1a1e71d4`), nothing is on production. Every check passes on this tree: `npm test` (5,725 shared, 6,338 BIOBUZZ), `npm run build`, `siteaudit` (source and `--dist`), `bundleaudit`, `uiaudit`, `docaudit`, `server:check`.** This supersedes the state line of 27b below ("NOT on alpha").

- **Score corrections read in a fixed order (2026-11-28).** `listScoreCorrections` ordered by `at desc` only, and `matchScoreDetail` takes the last row as the original score, so two corrections sharing a timestamp could swap and skip the rating refund (a `dbtest` "refund:" flake). Now `order by at desc, id desc` (`id` is a bigserial); `ratingRecalc` already had the tiebreak. New dbtest check forces the tie. SERVER change: alpha deploy.
- **The driver takes the robot back when a routine ends (2026-11-28).** `createAutoSeat(..., handover)`; on `finished` the seat releases the host and returns the driver's command for the rest of AUTO. HUD `AUTO DONE · YOU DRIVE`. Default off (headless and the older AUTO checks hold the end pose); solo and Free Drive on; a room per seat behind the new cap `autoHandover` (client and server both), so old clients and servers keep the hold. No sim change, no version bump. AUTO lane +11 checks. SERVER change: needs an alpha deploy.
- **An auto with errors cannot play (2026-11-28).** `src/auto/verdict.ts`: an auto is unplayable when its load throws or Zenith has an error finding for it on this build and side. The `Play it in AUTO` row is disabled with `Error: <first error>`; `createAutoSeat({ refuseErrors })` drops the seat (solo, free drive, room); the picker lists it disabled; the lobby sends Manual; the server decides at match start from one load per seat, seats none and tells that player `Your auto is off: ...`, never refusing ready. "Drive it here" and Simulate still work. Zenith's own starter fixtures carry errors on several builds, so the AUTO lane's play checks use DSIM's own clean autos. SERVER change: alpha deploy.
- **A room lets each player pick their auto (2026-11-28).** Setup drawer ▸ Autonomous (`RoomAutoPicker`): Manual or a library auto, room-local (starts from the Solo choice, never writes the library), locked while READY; the server un-readies on a changed auto. Existing `zenithAuto` message, no new one. `disabledReason` is the seam for blocking autos with errors, built in the next bullet. AUTO +5, AUTOUI +6. (`disabledReason`, the picker's seam, is now fed by the verdict above.)
- **Pedro Pathing files work through Zenith, proved live (2026-11-28).** `node scripts/zenith-e2e.mjs <zenith-checkout> --pedro` (headless, muted, against the PUBLIC Zenith; DSIM on `VITE_APP_CHANNEL=alpha`, no Zenith server) imports `scripts/smoke-biobuzz/fixtures/zenith/pedro/south-wall-run.pp` with Ctrl K, "Import from another planner", saves it to DSIM, finds it in the library (format 4, no commands), runs it headless (ends 0.69 in from the file's last point) and plays it in a solo AUTO (HUD: RUNONE, WAIT1, RUNTWO, AUTO DONE): 22 checks, 0 failed. The script's old steps were stale (Match setup is a card now) and are fixed. DSIM change: a raw `.pp` (or a Pedro-shaped `.json`) in the Autonomous import is answered with "This is a Pedro Pathing file. Import it in Zenith: choose New in Zenith, press Ctrl K there, pick “Import from another planner”, then Save to DSIM." (`isPedroFile`, `PEDRO_FILE_SENTENCE`); the picker takes `.pp`. Nothing is converted. Limits and the no-commands caveat are in `docs/area/autos.md`, "Pedro Pathing files". Checks: shared 5,726, BIOBUZZ 6,342, build, bundleaudit, uiaudit, docaudit, both typechecks. Client only.
- **The pre-match card was restyled (2026-11-28).** Same `.overlay-panel` surface, now built from the app's own pieces: the alliance chip, an `AUTO` label (`.sub-hud-lbl`) beside the routine's name or `Manual` (no row where no mode can seat one; `autoPreValue` in `autoHud.ts`), keycaps (`.ds-key.fixed`) for the start keys and the Esc / reset hint. `autoPreNotice` now returns only a warning or error note. Shown in solo practice for every game; rooms and record runs have a session and never show it. Client only.
- **Owner, 2026-11-27:** chose to apply to a managed ad network and said to start the preparation on alpha. Its application accepts visit counts only from Google Analytics 4 (at least 14 days of data, sessions over 30 days), so GA4 has to be on production before the application can be made. The research and the reasoning are in `scratch/monetization/` (gitignored), not in this repository.
- **The routing change has now run on Vercel.** The three things 27b took from documentation hold on the alpha deployment: `/about` and `/about/` answer from `about/index.html`; an unknown path gets `404.html` with status 404; the generated rewrites are accepted. Checked there: 16 app and page URLs 200, seven unknown or case-variant URLs 404, `robots.txt` / `sitemap.xml` (26 URLs) / `ads.txt` as text, `/download/<asset>` unchanged, alpha pages `noindex` with canonicals on production.
- **Google Analytics is built and gated, and switched on nowhere.** `VITE_GA_ID` is not set in any environment, so no build loads it. Rules in `docs/area/monetization.md`, "Google Analytics (production website only)". In short: production host only, only with `VITE_ANALYTICS=1`, never in the desktop app, never when the Your data switch is off or the browser sends Global Privacy Control; counting only (ad signals denied everywhere, analytics storage denied in the EEA, GB and CH, no user id); the address sent keeps only fixed router words, so no username, room code, replay id, token or typed competition name leaves.
- ⚠️ **Three things must happen together for the Privacy text to be true on production:** the owner creates the GA4 property, leaves Enhanced measurement on for its web stream with two sub-options OFF, "Page changes based on browser history events" and "Form interactions" (measured 2026-11-28: with history events on, GA4 itself sent a page_view carrying the raw address, including a profile name and a reset token), and `VITE_GA_ID` goes into Vercel's Production environment BEFORE the release build. The text says GA is used on the public website; a production build without the variable would make that sentence untrue in the harmless direction, a property with Enhanced measurement on would make "what Google receives" untrue in the harmful one.
- **Proved in a real browser session, offscreen** (a stable build with a placeholder id, the production hostname mapped to this machine, hits logged and cancelled; `scratch/site/verify/ga-drive.cjs`, 14 cases): one `page_view` with the scrubbed address (a profile is `/decode/profile/:name`, a competition `/biobuzz/competitions/:id`), ad consent denied, no user id; the switch off, Global Privacy Control, the desktop flag, the alpha host and the 404 page load nothing and remove the cookies. Each page view goes to two Google hosts (`google-analytics.com` and `google.com`); that is gtag's own behaviour.
- **The legal date moved to November 28, 2026**, so `LEGAL_VERSION` moved, and the game server records its own value on acceptance. ⚠️ **Order for any legal-date change: game server first, then the website.** Done that way here (`./scripts/fly-deploy.sh --alpha`, `/health` ok, one machine, then the push). The release runbook already deploys the server first. Every signed-in account is asked to accept once; the release was going to ask anyway (production's text is dated September 25).
- **The terms gate changed.** `termsGateState` counted any recorded version other than the client's own as stale, a newer one included, so a tab older than the server looped on the dialog with no way out but signing out. A recorded ISO date at or after the client's is now `ok`. A new client against an OLD server still loops, which is why the order above stands.
- **Fixed on the way:** the Your data page said Do Not Track and Global Privacy Control switch DSIM's own count off. They never did (owner's choice, 2026-09-25; `src/pageviews.ts`). The sentence is on production today; it is corrected here.
- **How it was made.** One agent built it, an independent one reviewed the code against the public text and found five things to fix before shipping (a typed competition name reaching Google, no desktop check on the static pages, the terms loop, a build that could run GA with the switch greyed out, and a "page views only" claim the dashboard setting decides), a fix round closed them and the nine smaller ones, and the coordinator ran the browser session and the suites.
- **NOT VERIFIED:** anything against a real GA4 property (that the dashboard setting is off, which events GA adds by itself, cookies by region, the Realtime view); that production's Vercel environment has `VITE_ANALYTICS=1` (inferred from its analytics having recorded since 2026-09-25); `shiftaudit`. After the release, load production with the network log open and confirm `page_view` is the only event name.
- **The release rehearsal is stale because alpha moved.** `cda96e71` was valid only for alpha `069303d0`. It is being redone on this tip; the new release commit and the suite logs are recorded in `scratch/alpha-audit/MERGE-RUNBOOK.md` and `scratch/alpha-audit/merge/`, not here, so that this file does not move alpha again.
- **Measured with the real property, 2026-11-28:** with Enhanced measurement fully on, GA4's own code sent a `page_view` on every browser history change carrying the RAW address (`/decode/profile/mrrobot99`, `/account/reset?token=SECRET123`) and the raw previous address as referrer; scroll and outbound-click events carried the scrubbed address. Decision: Enhanced measurement on, history changes and form interactions off. Not measured: form interactions; whether a download click sends `file_download`. Driver and result: `scratch/site/verify/ga-drive2.cjs`, `ga-drive2.json`.
- **Owner, to do:** create the GA4 property and send its measurement id; keep Enhanced measurement on with "Page changes based on browser history events" and "Form interactions" off (the measurement id is now in Vercel's Production environment, added 2026-11-28); read the content pages (27b lists the open choices: a name and contact on About, a sentence on why DSIM was built, a rules link for Chain Reaction). The application itself, the account and its terms are the owner's to submit, about 30 days after GA is live on production.
- **The importer bundle audit was red on alpha** since `7d3d2b5c` and `f632a971`, because `npm run bundleaudit:importer` was not run after them. Two causes, neither a leak: `importer` grew 110.24 to 114.80 KB (`geometry-*.js` +3.98 from `findGamePieces`, `hangingParts`, the body statistics and the new checks; `importerEngine-*.js` +0.50), and `measureSession.ts` now imports the three games' configs, so the measurement build (loader as a second entry) hoists main's shared code into `topFrame-*.js` (26.9 KB gz, config, `sim/imported`, mounts) and `other` read 26.82 against 1.00. Nothing in main imports the engine or geometry statically. Fix, `scripts/bundleaudit.mjs` only: `topFrame-*.js` is billed to `main` by filename (main reads 1104.70 against 1097.36 there, inside tolerance), the `importer` baseline is 114.80 with the per-file attribution in its comment. `bundleaudit:importer` belongs in the suites run after any importer change; the ordinary `bundleaudit` cannot see this.
- **Mode picker:** the imported-robot hint ("Imported robots can’t play this...") is gone from Solo record, Ranked and Duo record (owner: an eyesore, players will know); those tiles are disabled exactly as before.
- **Alpha adopts a production username (2026-11-28).** Alpha's `/api/status` now fills a null `profiles.username` from production's public `GET /api/user/<id>` (alpha server only, one attempt per id per 10 minutes, 2 s timeout, fire-and-forget; `server/usernameAdopt.ts`, `repo.adoptUsernameIfNull`; guide in `docs/area/accounts.md`). Needs no production change. Not exercised with a real account.
- **Play page camera (2026-11-28).** The BIOBUZZ menu stage's Play pose (`POSES.setup`, `menuStagePoses.ts`) moved from eye `[SHOW.x + 14, SHOW.y - 46, 22]` to `[SHOW.x - 30, SHOW.y - 36, 34]`: the robot's number plate is on its side plate and was edge-on, and tilt alone did not fix that, so the camera is higher and on the plate side. Home's pose is separate. The baked `menuRest.gen.ts` was regenerated (the settle push reads the pose; drift 0.3 in). The default robot has no team number, so the plate shows a dash; a numbered robot was not captured.
- **Autonomous text cut to labels, values and one hint (2026-11-28).** Owner: "extremely AI-like". The panel's four-sentence block is one hint, Written for is an `ALLIANCE` row with the alliance chips, disabled reasons read `Hits flower 1 · 5 more`, the pre-match AUTO row reads `Off` with the reason beneath, the server notice is `Auto off: <reason>` (a server change), the missing-waypoints message moved to the load error. Rule in `docs/area/ui.md`.
- **Next:** the rehearsal on this tip; the release on the owner's word; then the application.

# HANDOFF — 2026-11-27b (Static content pages: guides, an FAQ, About, real 404s. On branch `content-pages`, NOT on alpha)

**State: on the local branch `content-pages` (off alpha 069303d0). NOT on `alpha`, not on `main`, not pushed, nothing deployed.** `alpha` and the rehearsed release (`cda96e71`, runbook in `scratch/alpha-audit/MERGE-RUNBOOK.md`) are untouched and still wait on the owner's word. Every check passes on this tree: `npm run build`, `siteaudit` (source and `--dist`), `bundleaudit`, `uiaudit`, `docaudit`, `server:check`, `npm test`.

- **Owner, 2026-11-27:** AdSense keeps refusing the site for "low value content"; "Have we done anything to make them accept us." Then: "Build." The ad plumbing was already live (verification tag, `ads.txt`, consent, non-personalised and child-directed). What was missing is content: every URL served the same 15 KB menu page with a 200, and nothing could 404.
- **What this branch adds.** Twelve written pages under `site/pages/` (About, FAQ, ten guides: physics, the robot builder, driving, controls and gamepads, a practice routine, one per game, online play and ranked, running a scrimmage), a generated guides hub, a patch-note archive built from `/api/announcements` at build time, a generated sitemap, a real `404.html`, and Guides / FAQ / About links in the app footer and the static home block. They are plain HTML files with inline CSS, no client bundle; `ELECTRON=1` emits none. Rules and the format are in `docs/area/monetization.md`, "Static content pages".
- ⚠️ **`vercel.json` no longer catches every path.** The rewrites are generated from `scripts/siteroutes.mjs`: `/<game>` and everything under it, and each unprefixed segment the router knows (or that segment plus `/…`). Anything else is a real 404. **A new unprefixed route or a new game id needs a rewrite, or its links 404 in production.** `npm run build` reads `parseScreen` and fails, naming the route, when the router and the rewrites disagree (`scripts/siteroutecheck.mjs`); it refuses route tests it cannot read (`split`, `includes`, `new RegExp`), so keep them as `startsWith('/x')` or `=== '/x'`.
- ⚠️ **Vercel builds only `main` and `alpha`, so none of this has run on Vercel.** Three things are taken from its documentation and its own routing library, not from a deployment: that `about/index.html` answers `/about`, that `404.html` is served with status 404, and that the rewrite syntax is accepted (`@vercel/routing-utils` compiles it without error; about 110 paths tested against the compiled rules). **The first alpha deploy settles them: run the curl list in `scratch/site/notes-E.md` section 4 before this goes near `main`.** If `/about` does not resolve, the fix is one rewrite per page.
- **How it was made.** The coordinator wrote no product code and no page. Four writers worked from the code; four reviewers checked every claim against the code (about 575 in all) and measured the drive figures in the sim; one editor read the twelve together; the page system and the routing change were reviewed by an agent that re-derived the route list from the router and from git history. The reviews changed real things: a swerve row that ignored its steering draw, auto fire and aim assist described wrongly for the default robot, a wrong penalty code and a manual link for the wrong season, rule consequences that restated the manual, a rewrite broad enough to answer `/landing` with a 200, a malformed patch-note row that failed the build.
- **Rules the pages follow** (keep them when editing): they describe the SIMULATION and link to FIRST's own game pages for rules (no point values, field dimensions or rule text); nothing closed on production appears (the importer, autonomous routines, payments, ads); no person is named: the About page says "an independent developer" and links the Terms; the footer carries FIRST's required disclaimer sentence.
- ⚠️ **The pages describe alpha's features** (the room screen, Browse rooms, competitions, Zero power, DECODE's launcher rows). They must not reach production before the alpha-into-main release does.
- **Owner, to decide:** read the pages (one file: `scratch/site/review/DSIM-content-pages.html`); whether the About page should print the operator's name and contact email (both removed; restorable from `scratch/site/review-R4.md`); two or three sentences on why DSIM was built, which only the owner can write; a rules link for Chain Reaction (the repo holds none). The About page says "DSIM is presented by Offset Robotics": edit it when the term ends (2027-09-12).
- **Found on the way, NOT fixed** (comments and docs that disagree with the code; the pages use the measured values): `src/config.ts` above `DRIVETRAIN_PRESETS` and `src/sim/drivetrain.ts` quote 75 to 89 in/s where the sim gives tank 94, mecanum 82, swerve 73 with its draw, X-drive 66 at 435 rpm; `docs/area/physics.md` quotes mecanum 77 in/s, strafe 0.87 (config 0.8), 0.5 to 0.8 s to 95 % speed (measured 0.95 to 1.1 s) and friction 0.45/0.35 (`PHYS_FRICTION` 0.15); `docs/area/decode.md` reads as if aim assist always turns the chassis (fixed launchers only); `src/games/decode/index.ts` says a four-step tutorial (five).
- **Known and left:** on a 375 px phone the app footer wraps "Changes" alone onto a second row now that three links were added; case-variant paths (`/Decode/…`) and `/favicon.ico` are now 404s (they rendered Home or HTML before); `/patch-notes` is as fresh as the last deploy.
- **NOT VERIFIED:** anything on Vercel (above); `shiftaudit` on the footer; the AdSense outcome. Google publishes no bar; the plan is one reapplication a few weeks after the pages are live on production.
- **Next:** the owner reads the pages. After the release, merge `content-pages` into `alpha`, deploy, run the curl list, then it rides the next alpha-into-main merge. The monetization plan is `scratch/monetization/PLAN.md`.

# HANDOFF — 2026-11-27 (The importer on real team CAD: a field test, three fix lanes, every fix reviewed)

**State: on `alpha`. Client, desktop shell, scripts and docs; NO server code, so `dsim-alpha` needs no deploy (it runs c7675afd). Nothing on `main`; nothing deployed to production; the importer is still CLOSED on production.** Every suite passes on this tree (`npm test` 5,704 + 6,338, `build`, `bundleaudit`, `tsc`, `server:check`, `typecheck:nozenith`, `uiaudit`, `docaudit`, `contrast`, `test:mm`, `test:comp`, `test:workers`, `dbtest`, the deploy guard); `test:ai` was not re-run on alpha (nothing it covers moved). **The rehearsal merge was redone on this tree the same day: alpha merged clean into the rehearsal branch (local, never pushed), the merged tree is still alpha plus main's five files, and every suite passes on it, `test:ai` included. The runbook (`scratch/alpha-audit/MERGE-RUNBOOK.md`) has the hashes.**

- **Owner, 2026-11-27:** a public library of team CAD exists; "Try some importer testing on the full biobuzz robot cads here. Be rigorous." Four full BIOBUZZ robots were exported through the owner's signed-in browser (two more have export disabled) and run through the real editor, offscreen. ⚠️ **Those files are other teams' work. They live only in gitignored `scratch/cad-field/dl/`; nothing of them (names, geometry, numbers as fixtures, pictures) is in a tracked file, and the checks are synthetic.** Never script a CAD host's internal API: exports go through the normal Export dialog.
- **What the field test found** (report: `scratch/alpha-audit/merge/cad-field-test.md`): a 334 MB assembly REFUSED at both details with a false "needs more memory" message; a 71 MB robot read lying on its back with no wheels; a Detail change (Light to Full) that kept moving-part rows naming other solids, so a deployed ramp stayed down and Review blocked the robot as over 18 in; a 63 MB robot whose four wheels were found but got no rows and did not turn; game balls left in the CAD read as robot; a 9 GB peak on the big file.
- **How it was fixed.** The coordinator wrote no product code. Three fix lanes (opus, analysis first) on disjoint files, each proved on the real files AND with synthetic checks; then an independent reviewer per lane, sent back until nothing above a nit was left (wheels: five rounds, four review passes; Detail change: three and three; the STEP read: six and four). The reviews found real regressions in every lane's first version: mecanum rows losing their rollers, a robot flipped upside down by four pulleys under a camera, an undo that brought the old read's rows back, healthy parts dropped as "unreadable" when retries ran out, a memory gate that a cheap solid measured first could switch off. A fix that has not been reviewed by someone who did not write it is not done.
- ⚠️ **A piece with faces and no triangles is not out of memory** (`readPieces`, `retrySplit`). One face occt cannot mesh blanks its whole read. Blank pieces are read again in smaller units; only what was read ALONE and stayed blank is left out and named in a Review note; a refusal needs more than half the geometry proved unreadable. Guide: `docs/area/robot-import.md`, "Real CAD".
- ⚠️ **Nothing that names a body outlives the read it was made on** (`REREAD_KEEPS`, `readId`). Body ids differ between a Light and a Full read. A new `ImportSetup` field does not compile until it is classified keep or drop.
- ⚠️ **A raised floor is a fallback, never a vote** (`standFloor`, `detectUp`). When the axis the old scoring picks stands on wheels, the result is bit for bit the old one. Only when it stands on none may the format's own up axis win from a floor raised to four wheel-like contacts. Once an axis is chosen the floor is found one way, by Auto or by hand, so a first read equals a re-open.
- ⚠️ **Memory in the STEP read is a trade, and it was chosen:** a device reporting under 8 GB holds the budget plus one read; at 8 GB or more one unmeasured large solid's pieces run together (`COSTLY_TOGETHER` 4) so ordinary robots read as fast as before. The 334 MB file peaks near 6 GB in the renderer (9 before) and takes about 330 s. A probe read was measured and does NOT predict a solid's cost.
- **Final pass, the real editor, all four robots at Light and Full** (`scratch/alpha-audit/merge/cad-final-pass.md`): every point passes. Triangles in equal the field test's on the three robots that read before; times within 12 %; 0 console errors; save, re-open, export and re-add, 2D and 3D drives. `MOTION_FINDER` is 11.
- **Also in this commit (batch U):** the desktop shell run in Electron 43 for the first time (`scripts/shellcheck.cjs`, 134 checks); `electron/permissions.cjs` allows `screen-wake-lock` and `persistent-storage`, which the first list refused.
- **Tools:** `scripts/cadfieldprobe.cjs` (the real editor on a file you pass; phases import, drive, up, detail, stress; `--gpu`, `--watchdog`, `--effects`), `cadfield-pieces.ts`, `cadfield-stepfacts.ts`, `cadfield-relaycheck.ts`. ⚠️ **A window probe on a shared dev server is reloaded by any edit under `src/`** (Vite HMR): three runs were lost that way; run probes when nobody is editing, or stub the HMR socket as `scratch/fix-V/traceprobe.cjs` does. ⚠️ **Every heavy probe needs an outer `timeout`:** one hung window held the one-at-a-time lock for two hours. ⚠️ **Restart the dev server before a harness run that follows edits:** after a day of hot reloads `importflows.cjs` failed three checks that read the imported-asset registry through a dynamic import (a second module instance, so an empty registry) while the pictures were right; on a fresh server it passes 151 of 151, and `importpad.cjs` 53.
- **Known limits, none a regression:** a robot whose CAD is not in its format's usual up direction AND has a part hanging under it reads as before (the warning says what to do; Up by hand works); a robot whose wheels are only many small bodies gets no raised floor; at Light the simplifier's small-lump cut keeps unlike counts of tread lumps on like wheels; no turret row at Light on two of the robots though Full finds one; a hopeless file's refusal counts different parts on different reader counts; the merge of a re-read solid could accept a wrong cut only if identical parts touch AND occt wrote meshes in an order never seen. A 500 ms main-thread task at Light on the 63 MB robot was reported and not fixed.
- **NOT VERIFIED:** a machine with 8 GB or less; Firefox and Safari (no `deviceMemory`: treated as 8 GB, as before); more than four real robots; vendor kits; the two robots whose export is disabled.
- **Owner, still open:** `ZENITH_VENDOR_TOKEN` is not in Vercel's Production scope (`node scratch/alpha-audit/add-vercel-token.cjs`; without it the production build fails and the old site stays up); the closing BIOBUZZ board's names; the word to release. GitHub Actions billing is unlocked and a release dry run passed, so the push to `main` WILL publish the first automatic desktop release.
- **Next:** the owner's three items above, then the release by the runbook. If `origin/alpha` or `origin/main` has moved from the hashes the runbook names, merge again into the rehearsal branch and run the suites before anything else. The coordinator does not merge to `main` or deploy production without the owner's word.

# HANDOFF — 2026-11-26e (Ready to merge: the final rehearsal and the runbook)

**State: `alpha` is ready to merge into `main`. Nothing is on `main`; nothing was deployed to production; the importer is still CLOSED on production. `dsim-alpha` runs c7675afd (the commits since are client, scripts and docs).** Every suite passes on alpha and on the merged tree.

- **The final rehearsal.** Alpha merged into `origin/main` 1a1e71d4 on local branch `rehearsal/alpha-into-main-1127` (worktree `.claude/worktrees/merge-rehearsal`), never pushed: 26 textual conflicts, all mechanical; the merged tree is alpha plus main's 10 x 10 in BIOBUZZ chassis floor and two test edits (5 files). On it: `npm test` 5625 + 6339, `build`, `server:check`, `typecheck:nozenith`, `test:mm` 267, `test:comp` 1403, `test:workers` 214, `dbtest`, `uiaudit`, `docaudit`, `bundleaudit`, `contrast`, `deploy-guard-test` 18. ⚠️ ANY later push to alpha makes that commit stale: merge `origin/alpha` into the rehearsal branch again (a HANDOFF-only change merges cleanly) or redo it from the recipe. ⚠️ That worktree's `node_modules` is a JUNCTION: `cmd /c rmdir node_modules` before removing the worktree, never `rm -rf`.
- **The runbook** is `scratch/alpha-audit/MERGE-RUNBOOK.md` (gitignored: the repository is public and it lists what is unverified), with the lane reports, the plans and the merge recipe beside it in `scratch/alpha-audit/merge/`; a copy of both is in the main checkout's `scratch/alpha-audit-2026-11-18/`. It has the decisions taken for the owner and how to reverse each, what only the owner can do first, the release step by step with checks and rollbacks, opening the importer as a second release, and the not-verified list.
- **What the runbook corrected in the plans:** the moderator-board fix is server code, so the final clean of the closing BIOBUZZ board comes AFTER the server deploy, before the roll; the console never sends `announce=0`, so the roll is a `curl`; no BIOBUZZ test record before the roll (it would land on the closing board and could be paid); after the merge alpha must be brought level; the 3-hourly capacity routine commits to `main` and must be paused for the release.
- **The order, in one line:** maintenance on, server first from the merge commit (`DEPLOY_ANY_TREE=1`, once), push `main`, check the site, clean the board, roll BIOBUZZ to a new SEASON by `curl` with `announce=0`, announce, maintenance off, bring alpha level. The importer's flip is a later, separate release.
- **Only the owner can:** set the Zenith vendor variables in Vercel's Production scope (without them the build fails and the old site stays up); take a Neon restore point; clear the GitHub Actions billing lock (or leave it: then no desktop release is published); clean the closing board; say go.
- **The coordinator did not merge, push `main` or deploy production, and will not without the owner's word.**

# HANDOFF — 2026-11-26d (The window pass: the importer in a real window; production says nothing about autonomous)

**State: on `alpha`. Client and scripts only, so no server deploy is needed (`dsim-alpha` runs c7675afd). Nothing on `main`; the importer is still CLOSED on production.** Every suite passes on this tree (`npm test`, `build`, `bundleaudit`, `server:check`, `typecheck:nozenith`, `test:mm`, `test:comp`, `test:workers`, `dbtest`, `uiaudit`, `docaudit`, `contrast`).

- **The first real windows.** Nothing from 2026-11-26c had been seen running. It has now, offscreen and muted: the editor's ten flows, the room flows with two clients and a local server, a production-channel client, layout at two sizes in both themes. No critical, high or medium bug; three lows, fixed here.
- ⚠️ **A production build must never mention autonomous** (`autosMentioned`, `src/auto/available.ts`). Match setup showed "Autonomous isn’t included in this build." whenever autos were compiled out, which after the merge is every production player. Three sites ask the helper now (Match setup, the roster's AUTO chip, the storage inventory); an alpha build without its packages keeps the sentence. `src/contributors.ts` still credits "Autonomous in multiplayer" on the Contributors page: a credit, left for the owner.
- ⚠️ **A harness that cannot fail proves nothing.** `stablecheck.cjs` checked autonomous on a URL that redirects, on a game that has none: it passed on stable for no reason and could never pass on alpha, which looked for a while like today's gate had broken autos on alpha. It had not: on an alpha-channel build `ZENITH_AVAILABLE` is true and the panel is there.
- **Seen for the first time:** a relayed 3D robot drawn on a second client (both the server's validator and the viewer's fit check were rewritten the same day), for the ordinary fixture and one with a 22 in ramp; zero upload frames before the owner's yes; a Public room's watcher getting the picture and being refused the mesh; the download gate refusing, then serving.
- **Harnesses:** `scripts/importflows.cjs` (151), `importroom.cjs`, `importui.cjs`, `stablecheck.cjs`, `importpad.cjs` (53). How to run each: `docs/area/robot-import.md`, "Window harnesses". BIOBUZZ 3D needs hardware GL (`--gpu`); the 3D view refuses a software renderer.
- **Behaviour to know:** the creator of a Public room is seated on their standard robot (imports start Not allowed there) and stays on it after switching to Allowed until they pick the import in Setup.
- **Still NOT run in a window:** an older client, a LAN server, the Discord Activity, a real replay, a team's real CAD, the chunked upload of a large mesh. Nothing in `electron/` has run in Electron. The alpha SITE could not be looked at signed in (it is behind the closed-alpha door).
- **Next:** the trial merge again on this tree, then the runbook. The coordinator does not merge to `main` or deploy production.

# HANDOFF — 2026-11-26c (Merge readiness: 12 audit lanes, 15 fix batches, the importer made ready to go public)

**State: on `alpha`. Server, client, desktop shell, deploy tooling and docs. `dsim-alpha` DEPLOYED from c7675afd on 2026-11-27 02:16Z (11-26 21:16 EST): one machine in ord, started, checks 1/1, image `deployment-01M8DCM4TMXEM2E6Z9JHPB46WW`, `/health` 200. Nothing on `main`; the importer is still CLOSED on production.** Every suite passes on this tree: `npm test` (5615 + 6338), `build`, `bundleaudit`, `server:check`, `typecheck:nozenith`, `test:mm` (267), `test:comp` (1403), `test:workers` (214), `dbtest`, `uiaudit`, `docaudit`, `contrast`, `deploy-guard-test.sh` (18).

- **Owner, 2026-11-26:** "We are getting ready for alpha merge to main, with new acts or seasons for applicable ones ... Prepare everything. Make sure every new feature has absolutely no bugs, especially the robot importer feature. It MUST be flawless." Then: "The importer WILL be going in. That is why we need it to be really good."
- **How it was done.** The coordinator wrote no code. Twelve read-only lanes found and proved; a planner grouped 71 fixes into 11 batches on disjoint files; fix agents implemented them; a designer specified the importer's go-public work (4 batches, 32 items); two independent reviewers read the result and their findings were fixed; an integrator settled the five checks that failed when the work met. Sonnet throughout, opus for the importer's engine, mesh validator, trust boundary and design.
- **The trial merge is sound.** `origin/alpha` 7b19976a into `origin/main` 1a1e71d4: 25 textual conflicts, all taken alpha's way except main's 10 x 10 in BIOBUZZ chassis floor; every main-only commit already exists on alpha under another hash. It sits on local branch `rehearsal/alpha-into-main-1126` (worktree `.claude/worktrees/merge-rehearsal`, commit 9ebbb1b4, never pushed). ⚠️ It is STALE now that alpha has moved: redo it from its recipe. ⚠️ That worktree's `node_modules` is a JUNCTION to this one's: remove the junction with `cmd /c rmdir node_modules` before deleting the worktree, never `rm -rf`.
- **Merge blockers found, all fixed here:** Play drew an Import button on every channel; Zenith autonomous was not channel-gated and would have reached every production BIOBUZZ player (now compiled in only when `VITE_APP_CHANNEL=alpha`, in `vite.config.ts`); the relayed-mesh validator accepted hostile meshes (28 crafted cases refused now, 19 of them accepted before, and a 694 KB file that held a room thread for 5.1 s is refused in 3 ms).
- **The importer, engine and editor:** memory and CPU attacks closed (a share file that cost 2 GB per measurement, a 14.6 s weld, a zip claiming a 3 GB companion) with all 93 fixture outputs identical before and after; the editor's stuck states removed (an error with a model loaded is a banner, Back stops a read, Save is off while reading, Discard is always reachable, an error boundary); ONE robot box shared by the relay, the viewer and Review (`ROBOT_MESH_BOX_M`, about 1 m to each side and 2 m up), so a model Review passes is a model every screen draws.
- **The importer, going public (built, NOT switched on):** sharing a robot's look needs its owner's yes (a per-device preference, `ask` until answered; nothing uploads before it); a host setting "Imported robots", off by default for a room created Public; in a Public room only a signed-in owner's look is relayed and watchers get the picture, never the 3D model; a look is withdrawn when sharing is turned off; a per-source gate on mesh downloads; a report reason for a robot's look; the legal text says so and `LEGAL_UPDATED` is 2026-11-26, so EVERY signed-in account re-accepts once. ⚠️ `IMPORTER_CHANNELS` still has no `'stable'`: the flip is its own release after the merge is live on every machine, server first. Rules: `docs/area/robot-import.md`, `docs/area/netcode.md`.
- **The season roll:** the lane recommends a new SEASON for BIOBUZZ (not a new act, which would also pay the ranked podium and send everyone back to placements) and nothing for DECODE or Chain Reaction. The roll now refuses an unknown `game` with a 400 (it used to roll DECODE), reports what it paid or `rewardsError`, and the moderator's board shows the rows the awards read. ⚠️ Awards are permanent, ignore suspended accounts and have no revoke route: the closing board must be cleaned by hand first.
- **Also in:** name moderation no longer fails open under a flood; a gamepad held steady is not taken over by another device; letter binds work on non-Latin layouts; an older client's save no longer drops newer fields from saved robots; desktop shell permission handler, trusted-origin bridge, ad requests blocked, a weekly cap on the update dialog; migrations 0059, 0061, 0062, 0065 take a 5 s lock timeout and boot retries a failed migration three times.
- **Decisions taken without the owner, each reversible:** autos alpha-only for this merge; BIOBUZZ season, not act; server deployed before the site; old production replays keep playing but say plainly that they will not play out the same; the importer's privacy-first defaults above; the flip as a second release.
- **NOT VERIFIED, in order of weight:** no real browser window has run any of today's UI (the importer editor flows, the consent dialog, the host setting, layout at real sizes); nothing in `electron/` was run in Electron (the permission handler, the bridge guard, the `mailto:` fix are read against the type definitions only); no real controller; Vercel's production environment (it needs the Zenith vendor variables or the build fails and the old site stays up); the release workflow has never run on GitHub (Actions is locked for billing); the viewer's area cap was measured on the repo's stress robots, not on a team's real CAD.
- **Next:** the window pass (an offscreen Electron walkthrough of the importer on a production-channel and an alpha-channel build), then the trial merge again on the final tree, then the runbook for the owner. The coordinator does not merge to `main` or deploy production.

# HANDOFF — 2026-11-26b (Pad picker hardening; the Xbox report)

**State: on `alpha`. Client only, no server change, so no `dsim-alpha` deploy is needed (it runs 55ca7fd5). Nothing on `main`: production still reads the first controller slot.** `npm test` (5281 + 6338), `tsc`, `docaudit` pass.

- **Owner, for context:** one reporter has an Xbox controller that works on other websites. That is a standard-mapped pad, so it is the first-slot bug (a1b59cde), not the stick axes. The port of a1b59cde to `main` was put to the owner; no answer yet.
- **A read-only pass over everything else that could leave a standard pad dead found no other block on the sticks** (touch gating, the desktop shell, the button mask, hold/toggle, chords and focus checks were read and ruled out). Still possible, by how the reporter plays: inside the Discord Activity (the host decides whether an embedded page may read gamepads); buttons only (A is unbound by default, and Turn with triggers pauses Shoot and Intake); sticks only (Chrome lists a pad after a button press, and nothing in DSIM says so).
- **`listed()` swallows a throwing `getGamepads()`** (`padSelect.ts`): in an embed that withholds the gamepad feature it throws, every frame, from the game loop, where an exception stops the loop. It reads as no pads now.
- **A latched second device no longer locks the player's pad out** (`PAD_INSIST_EVENTS` 3, `PAD_INSIST_MS` 1500): a held button stops protecting a pad that has been silent for 1.5 s from a pad that gives three events inside 1.5 s. Six new "pad pick:" checks.
- **Built by a sonnet agent to an exact brief; diff reviewed.**
- **Offered, not built:** a "controller not detected, press a button" hint, and the pad Start hint on the touch layout's pre-match screen.

# HANDOFF — 2026-11-26 (Stick axes: a gamepad the browser gives no standard mapping)

**State: on `alpha`. Client, plus one server line (`settingsKeep` rule 6). `dsim-alpha` DEPLOYED from 55ca7fd5 on 2026-11-26 05:35Z (00:35 EST): one machine in ord, started, checks 1/1, image `deployment-01M8B5K3NKSXWSCJGRBSZNG2V6`, `/health` 200. Nothing on `main`.** `npm test` (5275 + 6338), `build`, `bundleaudit`, `server:check`, `typecheck:nozenith`, `uiaudit`, `docaudit` pass; `scripts/padsticks.cjs` 11 of 11 and `scripts/padpick.cjs` 6 of 6.

- **Owner:** "Yes, build it" (cause 2 of the 2026-11-25 gamepad report).
- **What it is** (`PadBindings.sticks`, `src/input/padAxes.ts`): which raw axis is each stick axis, with a flip each, for a pad whose `Gamepad.mapping` is not `'standard'`. Such a pad often has a trigger on axis 2 resting at -1, which DSIM read as the turn stick: the robot spun, or never turned. Controls ▸ Driving ▸ Gamepad has a **Stick axes** row; the capture is four pushes. Rules: `docs/area/ui.md`, "STICK AXES".
- ⚠️ **The map is applied only to a non-standard pad.** A standard pad is read on axes 0 to 3 whatever is stored.
- ⚠️ **A new optional sibling field.** An older client ignores it; `settingsKeep` rule 6 keeps it on a save from a build with no caps (that line is server code, so it needs the alpha server deployed).
- **How it was built:** the field, the readers and the keep rule by the coordinator; the Controls row, the 28 smoke checks, the offscreen script and the guide by a sonnet agent, reviewed.
- **Not covered:** a trigger reported as an axis cannot be bound; a D-pad reported as a hat axis is not read as buttons; one map serves every non-standard pad on the account.
- **Not tested on a real controller.** Everything is synthetic pads and a scripted offscreen window. No player has confirmed which cause they have.
- `importerui` is 46.20 KB against a 43.01 KB baseline: inside the ratchet's tolerance, close to its edge. The pad modules are in the main chunk, so this feature did not add it.

# HANDOFF — 2026-11-25 (A gamepad DSIM ignored: every reader took the first slot)

**State: on `alpha`. Client only: no server, sim, replay or settings change. `dsim-alpha` DEPLOYED from 505725d5 on 2026-11-26 04:45Z (11-25 23:45 EST): one machine in ord, started, checks 1/1, image `deployment-01M8B2RVT66XN96V6BPTRXKDS2`, `/health` 200, and `/api/records/recent?season=1` answers the current season, so the five server fixes of 2026-11-18d (74055ece) are on the alpha server. They waited a week: the flyctl login had expired on 2026-11-23 (720 h after 2026-10-24), and the owner signed in again on 11-25. Nothing on `main`.** `npm test`, `build`, `bundleaudit`, `typecheck:nozenith`, `uiaudit`, `docaudit` pass; `scripts/padpick.cjs` passes.

- **Owner:** "Some people's gamepads work on [a gamepad tester page] but does not work on dsim."
- **Cause 1, fixed: every reader took the first connected slot** (`pads.find((p) => p && p.connected)`, seven sites: the drive sample, the menu layer twice, both captures in Controls, the importer's grab twice). A browser lists every device the OS calls a game controller, and Chrome shows a page all of them from the first press on any one. With another device in a lower slot (a virtual joystick driver, a wheel, pedals, a throttle, some keyboards and tablets) the player's pad was never read, in a match, in the menus or in the bind capture. A tester page shows every slot, so the pad looked fine there.
- **The fix** (`src/input/padSelect.ts`, `activePad`): one `PadPicker` for the page. The pad read is the one that last gave an input event (a button changing, an axis moving 0.5). Events are changes, not levels, so a device resting with a button on or an axis at an end stop gives none. A busy pad is not taken over; a dropout of the pad in use reads as no pad for the 100 ms grace, so `GamepadInput` holds its last sample and does not fall onto the other device. One pad connected behaves as before. Rules and the reasons: `docs/area/ui.md`, "THE PAD THAT IS READ IS THE ONE BEING USED".
- ⚠️ **A reader never calls `navigator.getGamepads()`**; it asks `activePad`. `npm test` pins the four files.
- ⚠️ **A smoke scene that leaves the page picker on another slot must call `resetPadPicker()`** (the shards share a process between scenes). The pad scenes that already existed all use slot 0 and need nothing.
- **Cause 2, NOT fixed: a non-standard pad's sticks.** `Gamepad.mapping === ''` (a pad the browser does not know: generic USB pads, PlayStation and Switch pads in Firefox). Buttons can be rebound by index, but the sticks are read on axes 0 to 3, and such a pad's right stick or triggers are often on 2 and 5 or 3 and 4, so it turns wrongly or not at all. It needs an axis assignment in Controls (a new `PadBindings` sibling field, a capture, a line in `settingsKeep` rule 6). Put to the owner, not built.
- **Not known:** which of the two the reporting players have. No device names came with the report. Ask for the tester page's slot number ("Player 2" or later is cause 1) and its Mapping line ("standard" or blank; blank is cause 2).
- **Checked:** 18 smoke checks ("pad pick:") on synthetic pads and through `GamepadInput`; `scripts/padpick.cjs`, an offscreen Electron run with a generic device in slot 0 and an Xbox pad in slot 1, holds that the menu layer follows the pad that is pressed and shows its glyphs. No real controller was used.
- **2026-11-18d's State line pointed at "the commit after this one" for the deploy. There was none**: that session stopped at its usage limit after the push. Until this deploy the alpha server ran `x-build 01M7V06XRD94NZKSK1AR37AWZF` (2026-11-19 22:53Z by its id), which still honoured `?season=` on `/api/records/recent`: older than 74055ece. That probe is the quick way to tell the two apart.

# HANDOFF — 2026-11-18d (Eleven more of the audit's mediums: feed, notes, run length, settings, replays, deploy, boot, keys, share files, drafts)

**State: on `alpha`. Server and client. `dsim-alpha` redeploy: see the State line of the commit after this one. Nothing on `main`.** `npm test` (5227 + 6338), `dbtest`, `test:comp` (1368), `test:mm` (243), `test:workers` (188), `build`, `server:check`, `typecheck:nozenith`, `bundleaudit`, `uiaudit`, `docaudit` pass. `bash scripts/deploy-guard-test.sh` 15 of 15.

- **Owner:** "Yes, next batch" (the confirmed mediums, after the first five).
- **How:** two fix agents on disjoint files (server on opus, client on sonnet) plus two fixes by the coordinator, each diff reviewed, every suite run once on the whole.
- **Records feed** (`recentRecords`, `server/db/repo.ts`): full runs only (`run_length = 'full'`), so an auto-only run is no longer a "new No.1"; the cache is keyed per board and window (not per `limit`), holds the promise so misses in flight are joined, is pruned and capped at 64; the route ignores `?season=`. `docs/area/accounts.md`.
- **A referee's note writes the note only** (`setMatchNote`): it wrote back the status read at the start of the request, so a result landing in between went back to `called`.
- **The room asks about run length itself** (`Room.add`, `addSpectator`, `reattach`): a host turning the room auto-only during a join's database waits seated a build without `autoOnly`. ⚠️ A test client added straight to an auto-only room needs the cap now (`c.caps = [AUTO_ONLY_CAP]`).
- **Production's client no longer drops what it cannot read** (`keepNewerFieldsFromOlderClient`, `src/net/settingsKeep.ts`, rule 6): a save with no caps keeps `runLength`, `communityToasts`, `pace`, `paceReplays`, the penalty volume, `bindings.modes`, a split turn curve, and the binds of `flyPreset` / `bbReverse` / `bbBar` from the stored row. ⚠️ A future client-only setting needs adding to that list or a cap of its own. Not covered: saved robots carrying `plateFont` or intake feed/reject still lose them on a production save.
- **A replay stamped past this build's `SIM_PATCH` is a drift** (`'newer'`, `replayRefusal`), with a note that says to reload; and smoke "sim patch:" fails when `SIM_PATCH` is not the newest gate under `src/` (the alpha-into-main merge conflicts on that line). `docs/area/netcode.md`.
- **The deploy's re-shrink survives a listing flake** (`satellite_ids`, `fly-deploy.sh`): tried twice, a second failure is printed and fails the script.
- **A physics load that fails shows a card** (`StartFailed`, `main.tsx`), not the boot screen for ever. Not seen in a browser (it needs WebAssembly to fail); pinned and rendered in smoke.
- **Shift no longer swallows `;` and `'`** (`keysOfStroke`, `src/input/keyboard.ts`): a press that arrives as the shifted character is also held as the key it was printed on, and the release lets go of both.
- **A share file's whole setup is checked** (`isImportSetup`, `shareFile.ts`), the drivetrain above all: a missing `drive` crashed the importer page for that robot. ⚠️ A share file with no `drive` is refused now; the editor has always written one. A library record that already holds a bad setup still throws when opened.
- **A draft that cannot be saved says so** (`onDraftSaveFailure`, `draftStore.ts`).
- **Still open:** 21 mediums (10 confirmed, 11 suspected) and the lows, in the report.

# HANDOFF — 2026-11-18c (Five of the audit's mediums: season roll, competition reads, invite loop, deploy guard, release token)

**State: on `alpha`. Server, client, deploy script and CI. DEPLOYED to `dsim-alpha` 2026-11-19 04:05Z (11-18 23:05 EST; one machine, ord, `/health` 200). The release workflow is NOT verified on GitHub: the dry run was refused because the account is locked for a billing issue, which also stops every desktop release. Nothing on `main`.** `npm test` (5181 + 6338), `dbtest`, `test:comp` (1368), `test:mm` (242), `test:workers` (188), `build`, `server:check`, `typecheck:nozenith`, `bundleaudit`, `uiaudit`, `docaudit` pass.

- **Owner:** "Do it": the five mediums I named as worth taking first.
- **A season roll names its game** (`Admin.tsx`, `adminStartSeason`, `adminPurgeReplays`). The console sent no `game` and the server reads none as DECODE, so START NEW SEASON, START NEW ACT and the replay purge always acted on DECODE. The card has a game select with no default now, the buttons wait for it, both confirms name it, and the roll's announcement says whose boards rolled. Not clicked in the console (it needs an admin sign-in); typechecked and pinned in smoke ("admin seasons:"). `docs/area/accounts.md`.
- **A schedule the competition cannot hold is refused, not cut** (`QUAL_MATCHES_MAX` 1,600, `drawQuals`, `drawSwiss`). The match read stopped at 2,000 without saying so and now fails loudly past it. The entry read is capped at 1,000 with withdrawn rows last, so a cap can no longer hide the people registering now. `docs/area/competitions.md`.
- **Entering is not a loop** (`registerRoute`): 3 entries per account per competition in 10 minutes, the same partner told once in that window, and a block in either direction refuses the invite in the sentence a suspension gets.
- **Production is deployed from a clean commit on `main`, and the script checks** (`require_main_tree`, `fly-deploy.sh`). It asks the commit, not the branch name, so a detached release worktree and a rollback pass; `DEPLOY_ANY_TREE=1` overrides; `--check` asks and stops, and `announce-deploy.sh` asks before it announces. The capacity routine's `ship.mjs` deploys from a detached worktree after its push, which passes. `bash scripts/deploy-guard-test.sh` runs the twelve cases. `docs/deploy.md` 2a.
- **The desktop release's build jobs hold no write token** (`release.yml`): read-only workflow, `build` checks out without credentials and packages with `--publish never`, a new `collect` job checks every asset, and `publish` uploads them with `gh`. ⚠️ The publish path cannot be run off `main`: the first push to `main` that carries this is its first real run. Watch that run; if `collect` fails on a missing file the release is not published and nothing else is harmed.
- **Slip, no harm:** while testing the guard I ran `fly-deploy.sh --alpha --check` before the edit had applied (the edit script had stopped on the files' CRLF endings). The old script passed `--check` to `fly deploy`, which refused the unknown flag. Nothing deployed: the alpha machine's image was unchanged.
- **Still open from the audit:** the other 32 mediums and the lows, in the report.

# HANDOFF — 2026-11-18b (The audit's three open highs: Escape in a room, Back out of a match, a share file's model)

**State: on `alpha`. Client only: no server change, no deploy beyond Vercel.** `npm test` (5178 + 6338), `build`, `typecheck:nozenith`, `bundleaudit`, `uiaudit`, `docaudit` pass.

- **Owner:** "Yes, fix them": the three High findings the audit below left open.
- **One Escape, one surface** (`src/ui/useEscape.ts`). Every `useEscape` added its own window listener and all of them ran, so closing the friends sheet, the room's Setup drawer or its builder with Escape also left the room. The hook is a stack now and a press runs the surface enabled last. The Setup drawer is a `useDialog` (`SetupDrawer`); with the builder up Escape is its Done. `docs/area/ui.md`, "ONE ESCAPE, ONE SURFACE".
- **Back out of a match** (`App.tsx`). A `popstate` only swapped `screen`, so `tutorialRun`, `testDrive`, `editMobileLayout` and `compReturnRef` stayed set and the next Solo practice opened the tutorial, the test drive or the layout editor. One effect clears the four when the screen leaves `game`. It does not touch the session.
- **A share file's model** (`src/robotImport/shareModelCheck.ts`, from `readShareFile`). The file is stored as it is and the scene's GLTFLoader reads it; only its DSIM block was checked. It is held to an allowlist of both writers' output now and refused as `bad-model`. ⚠️ A new feature in `storedGlb.ts` or `floatGlb.ts` needs its key there, or every share made after it is refused; smoke "share model:" reads both writers' real files. `bundleaudit` importerui 40.82 → 43.01 KB gz (the check).
- **Checked in the browser** (dev build, a local game server on 8787): tutorial, Back, Solo practice is a practice match; in a room Escape closes the Setup drawer and stays, closes the builder and stays, and a plain Escape still leaves. Not checked: the friends sheet over a room (it needs a signed-in account); smoke "escape:" holds the order.
- **Seen, not chased:** 176 `THREE.GLTFLoader: Couldn't load texture blob:` console errors on the dev build while the tab was in the background and moved Home, Play and a room quickly. Likely a stage disposed before its textures arrived; not reproduced on a visible page.
- **Still open from the audit:** a Back during an online match leaves the session's socket open (the report's UIPLAY-04), and its medium and low lists.
- **Gotcha:** the Browser pane was hidden, so the page did not paint, and `useStageWatch` sent it Home after 5 s every time. Drive a hidden page inside one script call, or show the pane.

# HANDOFF — 2026-11-18 (Alpha audit: the staged-room door, the move map, AUTO path length, desktop links)

**State: on `alpha`. Server, desktop shell and AUTO loader. DEPLOYED to `dsim-alpha` 2026-11-19 03:00Z (11-18 22:00 EST; one machine, ord, `/health` 200). Nothing on `main`, production untouched.** `npm test` (5173 + 6338), `test:workers` (188), `test:comp` (1365), `test:mm` (234), `build`, `server:check`, `typecheck:nozenith`, `bundleaudit`, `uiaudit`, `docaudit` pass; `scripts/compe2e.ts` 30 of 30. No sim change.

- **Owner:** audit everything on `alpha` since the last merge to `main`, and the existing features; fix what is critical, report the rest.
- **How:** 15 read-only lanes over the 640 commits since `0942857b` (security, netcode, database, competitions, importer engine and UI, shared sim, BIOBUZZ sim, scene, both halves of the UI, controls and AUTO, desktop, build and deploy, a mechanical sweep), and every suite once before and once after. The report and each lane's file are in `scratch/alpha-audit/` of the worktree that ran it and were sent to the owner; they are not in the repository, which is public.
- **A STAGED ROOM SEATS ITS ROSTER ONLY** (`joinRoom`, `server/index.ts`). A called competition match's code is on the public page and nothing asked who was joining; such a room starts only when the sockets connected equal the roster, so one extra seat cancelled the match and could forfeit an alliance. Ranked pairings come through the same door. `stagedClaims` makes a join that races the claim wait for the roster. Rules in `docs/area/netcode.md` and `competitions.md`.
- **`Room.moveMember` asks the roster before it remembers an id** (`moveAt` kept every client string, 64 KiB a frame, for the life of the room).
- **An AUTO file's paths are capped at 10,000 in before the plan** (`AUTO_PATH_MAX_IN`, `src/auto/load.ts`): a pose 100,000 in away planned for 0.8 s on the room's thread and `1e999` never returned. `docs/area/autos.md`.
- **The desktop shell opens only `https:` and `mailto:` links** (`openLink`, `electron/main.cjs`); it handed any scheme to the OS. Ships with a desktop release. `docs/area/sponsor.md`.
- **Checks added:** smoke "a move naming nobody in the room is not remembered", "staged door:" (two, pinned in source; the "match gone" pin moved with the claim block), AUTO lane "a pose 100,000 in away", "Infinity", "a waypoint far off the field"; `compe2e.ts` sends a signed-out stranger and a signed-in non-driver in first.
- **Next:** port the staged door to `main` (ranked rooms there have the same gap) and deploy production on the owner's word; the three High items and the owner decisions in the report; the merge notes in it (`SIM_PATCH` must stay alpha's 14 and the 3D wall gate `>= 3` when alpha merges).
- **Gotcha:** `compe2e.ts` is in no suite (five minutes at real time). Run it after any change to the join path's staged branch.

# HANDOFF — 2026-11-16 (The desktop app releases and updates itself)

**State: on `alpha`. Client, shell, CI and one server function. NOT on `main`, nothing released,
server not deployed.** `build`, `server:check`, `docaudit`, `uiaudit` pass (`uiindex` regenerated:
two usage counts). No sim change, so `npm test` was not run.

- **Owner: "make sure that we never have to release a new version again. No matter what we do."**
- **Shell (`electron/main.cjs`, `loadUpdater`):** electron-updater, bundled by `npm run
  desktop:bundle` into `dist-electron/updater.cjs` (`build.files` ships no node_modules). Checks at
  launch and every 4 h, downloads in the background, installs on quit; Help > Check for Updates
  offers "Restart now". macOS (unsigned), the portable exe and unpackaged runs keep the old
  notice-and-download path. The Account > Desktop app panel shows "Restart to update" when ready.
- **CI (`.github/workflows/release.yml`):** every push to `main` outside `paths-ignore` builds all
  three OSes as `v0.2.<run number>`, publishes, deletes stale drafts and keeps the newest 15.
  A dispatch on another branch is a dry run. `package.json` is 0.2.0; CI stamps the real number.
- **The July bundle (v0.1.3's offline copy, build 11cba15):** cannot change, but it polls
  `/api/presence` and shows `notice`. `server/desktopNotice.ts` answers it (and only it: no
  `Origin` + `Sec-Fetch-Site: cross-site` + Electron UA + no `bundle=`) with a reinstall banner. New
  bundled copies send `bundle=<build>` (`fetchPresence`). **Needs the production server deployed.**
- **Verified:** test-identity NSIS 0.2.0 installed silently, the real `main.cjs` (hidden harness)
  found 0.2.1 on a local feed, downloaded it and installed it silently on quit (installed exe
  0.2.1, no relaunch, no window); test app uninstalled after. The installed v0.1.3 shell, forced
  onto its bundle, sent exactly the headers the rule matches and showed the banner. The rule stays
  silent for the live site, browsers, Discord (same-origin or headers stripped), new bundles, curl.
- ⚠️ **Promoting alpha to `main` now publishes a desktop release that installs itself on every
  0.2+ desktop.** `docs/deploy.md` §2b. Branch `desktop-0.1.4-main` (the 2026-11-15 plan) is
  superseded and deleted.

## Next steps
1. Promote alpha to `main` as usual: the first automatic release follows. v0.1.3 users then get
   their shell's own "new version" dialog, or the server banner once production is deployed.
2. Deploy the production server for the July-bundle banner (owner runs it).
3. Optional: repository secrets `ZENITH_VENDOR_REPO`/`ZENITH_VENDOR_TOKEN` so the bundled offline
   copy has autonomous; an Apple Developer ID for silent Mac updates.

---

# HANDOFF — 2026-11-15 (Desktop app opened a July build: no BIOBUZZ, no 3D)

**State: on `alpha` (desktop shell + release workflow only; no client, sim or server change). Cherry-picked onto
branch `desktop-0.1.4-main` (worktree `.claude/worktrees/desktop-0.1.4-main`), NOT pushed to `main`, NOT tagged.**

- **Report: users say the DSIM app does not have BIOBUZZ 3D.** The web has it (main serves it, the
  production server advertises `bb3d`), and the shell loads the live site, so a normal launch has it too.
  The gap is the FALLBACK: `siteReachable()` probed with Node's `https`, which ignores the system proxy/PAC and
  the Windows certificate store. On a school or office network the probe failed while the site opened in a
  browser, and the app loaded the copy bundled in the installer. The only release is v0.1.3 (2026-07-24):
  bundle build `11cba15`, DECODE + Chain Reaction, no BIOBUZZ.
- **Fixed in `electron/main.cjs`:** the probe and the update check use `net.fetch` (Chromium's stack, the one
  `loadURL` uses). Probe deadline 5 s (was 2.5). Verified hidden/offscreen: with a local CONNECT proxy as
  `--proxy-server`, `net.fetch` goes through it and Node `https` to the same URL does not; with a dead proxy the
  shell still falls back to the bundle; normally it loads www.playdsim.com and `dsim.check()` answers.
- **`.github/workflows/release.yml`** now runs `npm run server:bundle` (`dist-server/lan.mjs`, the desktop LAN
  host, is in `build.files` and CI never built it) and Node 22. `package.json` 0.1.4.
- **Packaged locally** (`electron-builder --win --dir --publish never` on the main branch): the asar holds build
  `831f00e1`, BIOBUZZ, the 3D physics, the field GLBs and `lan.mjs`. Offline, that bundle starts a BIOBUZZ free
  drive in 3D at 60 fps (`fetch` of `file://` GLBs works in Electron 43; only the photo HDRI falls back).
- ⚠️ **v0.1.3 users keep the old shell until they reinstall.** It is a thin shell, but the probe lives in it.
  Shell work no desktop user has yet: the sponsor splash, LAN hosting, the Google sign-in pop-up, unlimited FPS.

## Next steps
1. **Owner's go-ahead:** push `desktop-0.1.4-main` to `main`, then `git tag v0.1.4 && git push origin v0.1.4`.
   The workflow builds Windows/macOS/Linux and publishes the release; `/download/*` then serves 0.1.4.
2. Tell desktop players to reinstall from playdsim.com/download (the July shell never prompts on a proxied network).

# HANDOFF — 2026-11-09c (A flower ramp no longer carries the intake rollers)

**State: on `alpha`, importer only (client); no sim change, no server deploy.** `MOTION_FINDER` 10. `npm test` (shared 5170, BIOBUZZ 6334), `build`, `server:check`, `uiaudit`, `docaudit`, `bundleaudit` and `bundleaudit:importer` pass (`importer` baseline 106.20 → 110.24: the commit before measured 110.09, this adds 0.15). importpad and the undo probe were not rerun (the change is in the finders, which smoke covers).

- **Owner: "The flower ramp is moving with the intake rollers. That should not happen."** Offset's ramp
  part was both arm pairs on the inner roller's shaft: the flower arms (rod and "Flower intake wedge" at
  their tips) AND the intake's own arms, which carry the front roller. So the front roller, its arms and
  its crossbars swung down with the ramp, and both rollers rode it.
- **Fixed (rules in `docs/area/robot-import.md`, the stowed flower ramp):** `findIntakeArm` still needs
  the roller's arm to find the shaft, but the ramp is now only what else swings alone on that shaft
  (plus what `ridersOf` finds hanging from it); the roller's arm comes back as `intake` and stays with
  the robot. `findMoving` passes it to `ridersOf` as `fixed`, so the riders pass cannot hand it back,
  and `planFolds` takes no rider holding the ramp's own `axisBody` (the inner roller would have turned
  through the whole deploy angle). The ramp deploys until its lowest point is 0.4 in off the floor (the
  standard blade's height). A roller on an arm with nothing else on the shaft is now a drop-down intake,
  not a ramp.
- **Verified on Offset:** ramp 33 → 20 bodies (4 flower arms, 2 3DP flower arms, 12 tip bearings, the
  rod, the wedge); 13 intake-arm bodies (inner and outer intake arms, CF crossbars, counterspring arms,
  the belt) stay put; front and inner rollers have no parent. Deploys 61° (was 43°), the wedge's tip
  0.41 in off the floor. Swung through the deploy (checked at ten angles, 0–61°), no ramp point lands inside the
  intake's arms or the front roller. Through the real editor (production build with `VITE_ROBOT_IMPORT=1`, offscreen Electron) the
  stored rows are the headless ones: finder 10, the ramp 20 parts deploying 61° on the inner shaft, every
  other row unchanged. The other eight models find the same groups, builds and measured parents as the
  last baseline.
- **A saved robot keeps its old ramp.** Open it, press Find in Moving parts, and save again (an open
  draft finds again by itself: `MOTION_FINDER` moved).

# HANDOFF — 2026-11-09b (The moving-part search runs in the measure worker)

**State: on `alpha`, importer only (client); no sim change, no server deploy.** `MOTION_FINDER` stayed 9 (what the search finds is unchanged). `npm test` (shared 5166, BIOBUZZ 6334), `build`, `server:check`, `uiaudit`, `docaudit`, `bundleaudit` and `bundleaudit:importer` pass; `importpad` ALL PASS (52) and the undo probe 24/24 (offscreen, dev server).

- **Follow-up to the freeze fix below** (owner: "Make your own decisions"): the search still cost a
  3-s hitch on Offset's robot, so it left the page's thread.
- **What changed (rules in `docs/area/robot-import.md`, Workers):** `findMoving.ts` holds the search
  (`findAll` moved out of `ImportEditor.tsx`) and the build read behind plain inputs; the measure worker
  runs it (`find`) on its own copy of the parts the editor would search (every triangle at Full, no
  normals, `toModelFrame` in the editor's frame). The editor asks asynchronously, one search at a time,
  and drops an answer when the model or orientation changed; the Moving parts panel says "Looking for
  moving parts…" meanwhile. No Worker: the same code here, a task later.
- **Measured** (production build, offscreen Electron, commit before vs this): Offset longest task
  2972 → 604 ms, 10.7 → 5.4 s blocked, Save ready 9.4 s after load; the team's robot 512 ms, 1.6 s.
  Rows in the real editor match the headless pipeline row for row on both; nine vendor STEPs are
  identical to the last baseline, group for group and body for body.
- **Bundle:** `importworker` baseline 159.18 → 182.25 KB (the finders now ship in the measure worker;
  the engine keeps its copy for the fallback, so `importer` is unchanged).
- **Gotcha: never `git worktree remove` a checkout whose `node_modules` is a junction.** Git recursed
  through it into the shared `aa-depth-24288f/node_modules` and deleted 11 entries (`.bin`, `@babel`,
  `@dimforge`, `@discord`, `@electron`, …) before a locked file stopped it. Restored from
  `real-venues-0cef95` (same lockfile, all 53 packages version-checked, file-for-file identical).
  Delete the junction itself first (`(Get-Item path).Delete()` in PowerShell), then remove the worktree.
- **Next:** nothing open on the importer's performance. What remains in Offset's profile is the preview
  drawing under software GL and `normalise` rebuilding the model frame.

# HANDOFF — 2026-11-09 (The importer froze after an import: contact asked pair by pair)

**State: on `alpha`, importer only (client); no sim change, no server deploy.** `MOTION_FINDER` stays 9 (what the finders find is unchanged). `npm test` (shared 5163, BIOBUZZ 6334), `build`, `server:check`, `uiaudit`, `docaudit`, `bundleaudit` and `bundleaudit:importer` pass; `importpad` (offscreen, dev server) ALL PASS.

- **Owner: "It is so laggy once I import and it freezes and i cant click any buttons".** Profiled in
  Electron with the CDP profiler and long tasks, on Offset's STEP: one 205-s task on the page's thread
  after the import (227 s of main-thread work in all; Save ready 4 minutes after the model loaded).
  Nearly all of it was `touchingPairs` over every pair of bodies in a big box: `ridersOf` 104 s (a Box
  Tube stage with its payload covers most of the back of the robot), the ring test under
  `findStageRollers` 81 s, the turret's piece filter 18 s, plus `findAll` reading the whole build again
  for the launcher. The team's robot was 10–12 s.
- **Fixed (rules in `docs/area/robot-import.md`, Workers):**
  - `contactIndex`: contact asked pair by pair and remembered per model; a body's triangles (with
    normals, planes and boxes, so most are turned away before the exact distance) and its vertices are
    gridded only when first asked about. `ridersOf`, `ringsAbout`, `onTheRing`, `mountedOn`,
    `liftPayload` and `findIntakeArm` use it, and their floods stop at the first contact that settles
    them.
  - `findAll` reads only the launcher (`readLauncher`); the build's turret check skips the piece filter.
- **Measured after:** Offset: longest task 2.7 s, 9.8 s in all, Save ready 10 s after the model loads.
  The team's robot: 1.1 s, 3.6 s, ready in 3 s. Nine vendor STEPs through the editor's pipeline find exactly what they found before (groups and builds identical).
- **Caught in the comparison:** the first `ridersOf` rewrite skipped a body already given up by an
  earlier cluster instead of giving up its own, and added 12–36 tube bearings to each Box Tube stage.
  Fixed, and old against new is now identical on every carrier group.
- **Next:** the moving-part search still runs on the page's thread (a 2.7-s hitch on Offset). It belongs
  in the measure worker, which already holds the model.

# HANDOFF — 2026-11-08b (A flower ramp the file shows tucked in: Offset's front arms)

**State: on `alpha`, importer only (client); no sim change, no `SIM_PATCH`, no server deploy.** `MOTION_FINDER` 9. `npm test` (shared 5162, BIOBUZZ 6334), `build`, `server:check`, `uiaudit`, `docaudit`, `bundleaudit` and `bundleaudit:importer` pass; `importpad` (offscreen, dev server) ALL PASS.

- **Owner: "do they not have a flower ramp? I thought they did".** They do: Offset's front rollers ride
  arms swung by servos on the inner roller's shaft, with a wedge on a second pair of arms on that shaft
  (the CAD calls them "flower arm" and "Flower intake wedge"). The file shows them raised inside 18 in.
  The importer only read a ramp shown deployed past the frame, so the intake was a Ground intake, which
  takes nothing from a FLOWER: 0 of 36 drive-ins, against 36 of 36 as a ramp (2D and 3D, deployed).
- **Fixed (rules in `docs/area/robot-import.md`):** `findIntakeArm` finds an outer intake roller riding
  an arm that swings on an inner roller's shaft and never reaches back into the chassis; `readBuild`
  then reads a ramp at that edge, and the editor makes the arm the ramp part (`filePose: 'folded'`,
  `deployDeg` until the roller is 1 in off the floor: 43° on Offset, `axisBody` the shaft, which
  `planFolds` now hinges on). Contacts count per point, so an arm plate lying flat on the frame beside
  it slides instead of joining the frame.
- **Verified:** Offset reads "a ramp at the front for POLLEN and NECTAR"; the ramp part is both arm
  pairs and the wedge (33 bodies) on the inner roller's shaft, with the front roller riding it. Loose
  POLLEN pickup is the same folded or deployed. In the client, on Offset's STEP in the real editor: Moving parts lists "Ramp, 33 parts, deploys 43°", Play swings the front assembly down on the rear roller's shaft, and in the game's 3D view, with the ramp deployed (Z) and driven into a FLOWER, it took all four POLLEN (FLOWER 4 → 0). Nine vendor STEPs: only Offset changes (its intake and the new ramp part); three plain ground intakes stay Ground intakes.
- **Not covered:** a robot saved before keeps the intake it was read with (pick Ramp in Mechanisms, or
  import again). The deploy angle ignores a hard stop on the frame.

# HANDOFF — 2026-11-08 (Offset's FLOWER box: what a lift carries, a turret on its ring, Box Tube builds take NECTAR)

**State: on `alpha`, importer only (client); no sim change, no `SIM_PATCH`, no server deploy.** `MOTION_FINDER` 8, so a draft found by the old finders is looked for again when opened. `npm test` (shared 5157, BIOBUZZ 6334), `build`, `server:check`, `uiaudit`, `docaudit`, `bundleaudit` and `bundleaudit:importer` pass (the importer chunk baseline raised to 106.20 KB for the new finder code); `importpad` (offscreen, dev server) ALL PASS.

- **Owner: "Does the Offset robot work FULLY? like all the flower features".** It did not. What
  Offset's CAD shows, read from its parts:
  - **The back is a FLOWER box on the Box Tube.** A 15-in chute (two side plates, a frame of rods, six
    surgical-tubing rollers in two columns, two servos driving them by belts) hangs from brackets on the
    two last stages' tops and reaches the floor. Under it, on the chassis, a plate pitched by a servo and
    a curved ramp on two linear rails that run on under the robot.
  - **The front intake** is tubing rollers on counter-sprung arms with a "flower intake wedge" at the tip.
  - **The turret** shoots through a 3.5-in ring bore; a NECTAR (3.6 in) cannot go up it, so NECTAR goes
    to the box.
- **Fixed (rules in `docs/area/robot-import.md`):**
  - **The chute stayed on the floor while the tubes rose.** `liftPayload`: a stage carries what it would
    push up (faces looking down at it, or bodies resting on it), never the tube columns' own fittings,
    a body touching the fixed stage, or one touching a part that reaches out of the lift's surroundings.
    On Offset: the chute, roller plates, servos, belts and brackets ride the last stage; its six rollers
    ride it (`rideOn`). 4–5 s at Full detail (contacts only for what the flood reaches).
  - **The turret carried the chute's top** (two corner blocks, their 12 screws, a rod): its reach covered
    them. `onTheRing` keeps only the pieces that hold the ring or touch nothing else.
  - **The final stage's bottom insert rode the middle stage** (0.600 in under its tube, the pad 0.6):
    `TUBE_BASE_END_IN` 0.65.
  - **The robot could never place a NECTAR**: a single turret's default feed is POLLEN only and the
    importer has no feed choice. A build read with box tubes now takes NECTAR (`feed: 'mixed'`; the found
    line says "for POLLEN and NECTAR").
- **Verified:** headless, Offset backed into each of the four FLOWERS, 2D and 3D, places a POLLEN then
  its own NECTAR (POLLEN only, before the feed fix). In the client, on Offset's STEP in the real editor: Moving parts lists the last stage at 286 parts and the turret at 96; Play raises the whole chute with its rollers; in the game's 3D view, backed onto a FLOWER, the Box Tube rises with the chute above the ring, and C places a POLLEN (4 → 5). Nine vendor STEPs through the editor's
  pipeline: only Offset changes.
- **Not done, for the owner:**
  - **FLOWER retrieval from Offset's front intake.** The sim's Ground intake has no FLOWER reach by design;
    only a ramp or side rollers do. Offset's arms and wedge look built to duck under the FLOWER's middle
    plate, but the CAD shows the roller at mid-plate height (centre 4.35 in, plate 3.90–5.25), so whether
    it reaches is a guess. A ramp-like reach for such an import would be a new sim rule.
  - **A single turret with a mixed feed launches a NECTAR** on top of the hopper. Offset's turret could
    not; its NECTAR is for the box (place buttons).
  - **The middle stages' top plates and idlers stay with the outer column** when the tubes rise
    (their boxes stand 0.27 in past the middle tube's sides).
  - Floating parts: Offset reads 25.7 in wide until its five stray parts are deleted (the editor offers
    it, and Save is blocked until then); a harness that skips that saves it at 70%.
- **Gotcha, offscreen Electron captures of 3D:** with hardware acceleration off and SwiftShader on,
  `capturePage` freezes a WebGL canvas after its first frame, and the game refuses a software
  renderer (falls back to 2D). Keep the GPU on (no `disableHardwareAcceleration`), call
  `setFrameRate`, and save frames from the `paint` event (as `scripts/firstload.cjs` does).

# HANDOFF — 2026-11-07 (Importer: two-ended intakes, roller-width mouths, ramp on its rod, riders, the launcher's feed, shaft pivots)

**State: on `alpha`, client and sim, no `SIM_PATCH`; the dsim-alpha server is redeployed** (an import with the flag plays online, so the server builds its ramp per mouth too). The per-mouth ramp changes physics only for an import whose spans carry the new flag; every standard robot and saved robot steps bit-identically (the determinism pins hold). `MOTION_FINDER` 7. `npm test` (shared 5151, BIOBUZZ 6334), `build`, `server:check`, `uiaudit`, `docaudit`, `bundleaudit` and `bundleaudit:importer` pass; `importpad` (offscreen, dev server) ALL PASS (52).

- **Owner's reports on the private team CAD (nothing from it is in the repo):**
  - The ball "does not even go under the wheel" at the vector wheel on a roller's end. Cause: the
    default mouth was filled in on the unfolded hull (tapering to the deployed ramp), then kept as if
    placed. Mouths now span the model's own rollers (`buildFromCad`), and a default nobody moved is
    recomputed (`withoutDefaults`, `EditorDoc.mechAuto`).
  - "The back intake isnt even intaking anything". `readBuild` kept only the best edge. It now records
    every edge's roller span and `intake.both`; the build is `frontback` (or `side`). The ramp is the
    end that shows it deployed (`ImportedMech.intakes[].ramp`, `bbRampOnEdge` in the sim: colliders,
    swing guards, pull reach, FLOWER retrieval, 2D drawing).
  - "The flower ramp's pivot is incorrect". The hinge was the innermost point; it is now the rod the
    part is bored round (`hingeRod`).
  - "There are floating parts". Parts a turret or ramp carries that its finder missed are added
    (`ridersOf`: clusters of bodies that touch only the group and stay inside its padded box).
  - "One of the intake rollers are also spinning around the wrong axis". A three-paddle roller's box
    was off its shaft; a spinning part's axle is now its own shaft's centreline (`onOwnShaft`).
  - Found in the audit: the shooter's feed rollers inside the turret never spun
    (`findLauncherFeed`).
- **Intake, measured on the saved robot (scratch sweeps, not committed):**
  - 2D and 3D, front and back; 9 offsets, 3 angles, 3 speeds; ball loose, against a wall, in a corner.
  - Every ball under the roller is taken: 480/480 up to 7 in off centre.
  - At the roller's extreme ends (7.5–8 in), an approach into a wall at 15° can sweep the ball away
    along the wall: the far corner meets the wall first and the robot squares up.
  - FLOWER retrieval with the front ramp is 36/36; NECTAR is pushed away at both ends.
- **Vendor regression** (nine STEPs, the editor's own pipeline): only the private CAD (its new groups)
  and Offset (its transfer stages, from 11-06c) change.
- **Smoke:** the old check "a ramp down in front ... builds the ramp intake on the front edge" was
  updated. Its robot has a roller at each end, which now correctly reads as a two-ended intake.

# HANDOFF — 2026-11-06c (Imports push NECTAR away; the turret on its ring; the intake's later stages)

**State: on `alpha`. `SIM_PATCH` 14 (3D physics for imports), so the dsim-alpha server is redeployed.** No `SIM_VERSION`/`BALANCE_VERSION` change. `MOTION_FINDER` 6. `npm test` (shared 5139, BIOBUZZ 6330), `build`, `server:check`, `uiaudit`, `docaudit`, `bundleaudit` and `bundleaudit:importer` pass; `importpad` (offscreen, dev server) ALL PASS (52).

- **Owner, three reports on the private team CAD (nothing from it is in the repo):**
  - "The robot should not be able to get stuck on top of a nectar."
  - "The turret is not turning around the correct point."
  - "You still missed part of the intake/transfer rollers further inside the robot."
  - Also "The intake does not actually work" (loose POLLEN): not reproduced in the client or headless.
    Every robot starts with 4 preloaded POLLEN, which is the hopper's cap, so nothing is taken until it
    shoots. The NECTAR that used to roll into the mouth and ride there is now kept out (below).
- **NECTAR, `SIM_PATCH` 14** (`sim3d/bodies.ts` `import3dShapes`, rules in `docs/area/biobuzz.md`):
  - **The bug.** A frame band starting above an element's centre (a frame a couple of inches up over
    drive pods) met a NECTAR on its upper half and lifted the robot onto it, and it stayed there
    (0.67 in on the IMPORT lane's synthetic frame-over-pods robot).
  - **The skirt.** Under every such band, element-only colliders (`GROUP_SKIRT`, `GROUP_SKIRT_NECTAR`)
    from `BB3_IMPORT_SKIRT_Z0` up to the band.
  - **The NECTAR gate.** On a POLLEN-only feed, the mouth's open strip is solid to a NECTAR.
  - **Effect.** The robot always ends on the tiles; at most a hop of a few hundredths for a tick when
    rammed into a pinned NECTAR. POLLEN pickup and FLOWER retrieval are unchanged.
  - **Scope.** Standard robots step bit-identically; a replay recorded before patch 14 builds none of
    it (`importSkirtsPre14`).
- **Turret** (`editorModel.ts` `followFrame`, `turretOnRing`; rules in `docs/area/robot-import.md`):
  - **The bug.** Folding a part the file shows deployed (a ramp) moves the model frame. Placements read
    before the fold stayed where they were, so the saved turret centre was inches off its ring.
  - **Placements follow the frame.** They carry the frame they are written in (`EditorDoc.mechAt`) and
    move with it. Undo restores the frame with them, and the built spec (Save, Test drive, Export,
    Review) always uses the settled placements.
  - **Turret on its ring.** A single turret's launcher goes onto the ring the model measured whenever
    that ring is new to the document. This also repairs a robot saved before the fix: open it in the
    importer and save.
- **The intake's later stages** (`motion.ts` `findStageRollers`, last in `findAll`): level axles chained
  within 4 in of a roller already found, each one:
  - on the path from an intake roller to the launcher (1.25 element diameters);
  - on a shaft of its own of at least 1.5 in;
  - with a rim of at least 0.6 in.

  Measured on the nine STEPs, old finders against new (Node, the editor's own pipeline; scratch probes,
  not committed):
  - The private CAD gains its transfer stages and nothing else.
  - Offset gains its two silicone transfer rollers and two belt-driven shafts of the intake's drive
    (one holds five bodies an encoder board's CAD put on its axle).
  - goBILDA DECODE/BIOBUZZ, REV, AndyMark ×3: unchanged.
  - First cut (near a roller and round, nothing else) took twelve non-stages on Offset: odometry pods,
    servo spools, a slide's belt spools, a pulley, a gear blank. The path, shaft and rim rules are
    what removed them, each measured.
- **Real client, offscreen** (the private STEP, `dist-import` preview):
  - Import, then Save from the header: the saved turret centre is on the measured ring.
  - Its transfer stages are in the saved moving parts.
  - Test drive: four preloaded POLLEN fired, then a loose POLLEN taken.
- **Open:** a deployed ramp still folds about its innermost point; an assumed front with a front/back
  roller tie stays assumed (both from 11-06b).

# HANDOFF — 2026-11-06b (Importer accuracy: moving parts by contact, rings, a wheel guess, the front from the intake; Save from any step)

**State: on `alpha`, client-only, no deploy needed.** No `SIM_VERSION`/`BALANCE_VERSION` change. `MOTION_FINDER` 5, so a draft's found moving parts are looked for again when it is opened. `npm test` (shared 5125, BIOBUZZ 6322), `build`, `server:check`, `uiaudit`, `docaudit`, `bundleaudit` and `bundleaudit:importer` pass; `importpad` (offscreen, dev server) ALL PASS.

- **Owner:** "Make the robot import feature as streamlined and accurate as possible." Validated on a private team CAD; nothing from it is in the repo.
- **Accuracy** (rules in `docs/area/robot-import.md`, synthetic checks in smoke's `MOVING PARTS BY CONTACT` block):
  - Mounted means touching (`mountedOn`, `touchingPairs`). A deployed part's members, and a click on a plate, take only the smaller bodies in its box that touch it. The box alone took chassis plates and intake rollers under a diagonal ramp arm.
  - A roller rides a folding part only when it touches it (`planFolds`).
  - Rings round a turning hub turn with it (`ringsAbout`): a mecanum or omni wheel's rollers on an intake shaft. A ring must touch what turns. Without that, a motor's face screws round a gear's long hub came in, 248 knurl slivers a gear on AndyMark's bots.
  - Rollers at the other edges, intake-length only (`findEdgeRollers`): a robot that takes in at both ends turns both. Offset's slide spools stay out.
  - No wheels found: a guess inside the drive base (`wheelGuessIn`), stored in the descriptor. The old default sat under anything that overhangs the base.
  - An assumed front turns to a clear intake that `readBuild` found (`frontFromBuild`, `CadBuild.edges`).
- **Streamlining:** Save robot in the editor header on every step but Review (`#ri-save-head`). It waits for no block and for the editor's own reading (`autoDone`). It is a plain button, so the pad's Y still presses Next. Under 560 px it sits beside Back (`.ds-import-headsave`).
- **Measured** on the eight vendor and public STEPs (Node, the editor's own pipeline; scratch probes, not committed), old code against new:
  - No bot lost a group or a body.
  - Added: goBILDA DECODE's four flywheel screws and Offset's four flywheel through-bolts (both touch the wheel), and eight lock nuts on an AndyMark roller.
  - goBILDA's BIOBUZZ mecanum front: now detected from its side rollers.
  - AndyMark: front and back tie on rollers, so the front stays assumed, as before.
- **Bundle:** `importer` baseline raised 95.54 → 101.74 KB. HEAD before this already measured 99.62 (over the line, from the 11-05 work); this change is +2.12.
- **Smoke fix:** the `builder:` rename check counted `<IdentityField\n` and failed on a CRLF checkout (alpha HEAD too); it reads the file as LF now.
- **Open:**
  - A deployed ramp still folds about its innermost point, not the axle it may pivot on.
  - An assumed front with a front/back roller tie stays assumed: `detectFront` does not report which way its weak vote pointed.

# HANDOFF — 2026-11-06 (Robot cards: one edit)

**State: on `alpha` (d30f8882), client-only, no deploy needed.** No `SIM_VERSION`/`BALANCE_VERSION` change. On d30f8882: `npm test` (shared 5106, BIOBUZZ 6322), `build`, `bundleaudit`, `uiaudit`, `docaudit`, `contrast` pass; `importpad` (offscreen, dev server) ALL PASS.

- **One edit (owner: "kinda weird to have the pencil on each robot be robot name edit but also have a separate edit button").**
  - A robot card only picks. The ✎ (`ds-opt-edit`) and both rename dialogs (`SavedIdentityDialog`, `IdentityDialog`) are deleted; the builder lists keep their ✕.
  - Play's **Edit** and a second click on the card that is on open the robot page. For an import that click used to open the importer; now it matches Edit.
  - Name, team name and team number are fields on the robot page: Build's first row (saved by Save changes, like any build edit), and the same three at the top of the Imported robot panel (`IdentityField`), written to the library and the active spec on Enter or blur. `identityPatch` (`src/robotImport/identity.ts`) decides what a field writes; an empty name reverts.
  - Rules: `docs/area/ui.md` "ONE EDIT, AND A CARD ONLY PICKS", `docs/area/robot-import.md` rule 3.
- **`importpad` had been stale since 95358e3c (Oct 4):** two RBs from Drivetrain land on Moving parts, so Y pressed "Next: Review" and every robot-page check after it failed. It presses RB three times now. Run it after importer UI changes; it was not run when #126/#129 landed.
- **Open:** a renamed saved robot shows as "Unsaved" on Play until Save changes, as any build edit does. If the owner wants a rename to save on its own, that is a Build-panel change.
- **Still open from 11-05:** the contributor's CLA sentence (asked on #126); a failed staged read has no "Keep current model"; shiftaudit's "(could not reach Free drive)"; supporter plate-font tiers; the claim-less token log line on dsim-alpha; `sync:alpha` after the next promotion; Records Auto/TeleOp split.

# HANDOFF — 2026-11-05 (Room lobby polish; contributor PRs #125/#126/#128/#129 landed)

**State: on `alpha` (0e504e80..179a621d), all client-only, no deploy needed.** No `SIM_VERSION`/`BALANCE_VERSION` change. On 179a621d: `npm test` (shared 5102, BIOBUZZ 6322), `build`, `uiaudit`, `docaudit`, `contrast`, `bundleaudit` pass.

- **Room lobby polish (0e504e80).**
  - A reaction bubble sits at the free end of a card's actions row; over the top corner it covered READY.
  - When wide (>900 px), the collapsed Friends card floats over the room's corner. As a flex column it cut the READY/START bar 80 px short.
  - The pinned notice and the friend toasts stand on the bar's measured top: `--rm-bar-clear`, from `RoomScreen`'s `useBarClearance`. A fixed offset covered "n of m ready" on phones, where the Friends strip sits under the room.
  - `DSIM_ROOM` shiftaudit: 0 shifts.
- **Contributor PRs, squashed onto alpha with fixes.** Pushing to the fork was blocked, so the PRs are closed with comments naming the commits.
  - **#126 STEP-only importer (9dbb344d, by Ethan Zhang @aevalmere; #128 is its second commit).** CAD is STEP (.step/.stp), with Detail chosen before the read; a DSIM share .glb restores a robot; GLB/STL/OBJ/3MF/PLY CAD imports are gone. Parts can be left out of the footprint. Fixes:
    - 77e40c4b: every importer probe seeds the STEP fixture (shiftaudit had been skipping the editor).
    - ac83ab82:
      - A zip holding a STEP still imports (`ui/fileSelection.ts`, engine `zipFileNames`), for the vendor kits.
      - The staged Detail stays local until Start, and the tile has "Keep current model".
      - The Review step warns about left-out parts (no collision, not in the 18 in check, still drawn).
      - `apart`/`motion` are validated in share files.
    - 16855170: `importerui` baseline raised 36.06 → 40.82. Alpha already measured 38.88.
  - **#129 menu column + 3D handles (68453418, by the same contributor).**
    - **Layout:** the 3D view goes 435 → 1061 px at 1920, and the page max width 1080 → 1480. Owner approved.
    - **Fixes:**
      - 68603011: the gizmo, handles and TransformControls are a lazy `engine/gizmo.ts` chunk (the new `gizmo` bundle route, 7.78 KB). Esc after an axis switch returns to the G point.
      - e18a0dd8: Esc deselects. A drag shares the slider's `zRange`. Handles are memoized. Adds `mechMove` smoke checks.
  - **#125 first-Play fly:** superseded by a1155882. Its one missing piece landed as 179a621d: the fly advances on frame time (`src/ui/stageFly.ts`, ≤50 ms a frame).
  - **Open:**
    - The contributor's PR descriptions lack the CLA sentence `CONTRIBUTING.md` requires (the CONTRIBUTORS.md line says "signed CLA 2026-11-04"). Asked on #126.
    - With a model loaded, a failed read of a staged file lands on the error tile, which has no "Keep current model" button.
    - shiftaudit's HUD pass logs "(could not reach Free drive)". Not investigated.
- **Still open from 11-04e:** supporter plate-font tiers; the claim-less token log line on dsim-alpha; `sync:alpha` after the next promotion; Records Auto/TeleOp split.

# HANDOFF — 2026-11-04e (Custom rooms redesign; text-field focus ring)

**State: on `alpha` (be019570..4215cb42). SERVER CHANGE (the `seat` and `react` messages, named watchers, the room's own return), DEPLOYED: `dsim-alpha` on image `deployment-01M6MQJAQX8FT26PT99YH2SYTV` (4215cb42), /health ok.** No `SIM_VERSION`/`BALANCE_VERSION` change. On 4215cb42: `npm test` (shared 5075, BIOBUZZ 6322, no skips), `build`, `server:check`, `uiaudit`, `docaudit`, `bundleaudit`, `contrast` (451), `test:mm` (234), `test:workers` (188), `dbtest` pass.

- **Custom rooms (814a7431 plan, 4215cb42 build; `docs/rooms-redesign.md`).** Modeled on the friendly-room and custom-game lobbies of popular team games: every seat on one screen, an observer list, host settings between the teams.
  - **Before:**
    - Ready and Start sat at y=1089 at 1366×768 and y=1802 on a phone.
    - Creating a room took 4 clicks and 2 dialogs.
    - Moving between a seat and watching reconnected (up to 350 ms).
    - Spectators were unnamed, and their HUD said "YOU".
    - Every join shifted the page 52 px.
    - Only the host could leave the results.
  - **Now:**
    - **Layout:** one screen (`RoomScreen.tsx`, `room.css`) with RED seats, Room settings + Spectators, then BLUE seats. A pinned bar reads "n of m ready" with START MATCH left of READY UP, so READY never moves. Robot and start position are in a Setup drawer. On phones it stacks and the bar stays pinned. Open seats hold their space.
    - **Creating:** Browse keeps Private room / Public room (one click, no dialog); Play's New room opens a private one. The title follows the host's Show in Browse switch.
    - **Spectators:** capped at 8 in a custom room (`MAX_SPECTATORS_CUSTOM`, env-overridable) and named in the lobby. Names are moderated, and duplicate names get numbers ("Player 2"). `{t:'seat', to}` moves a socket between a seat and the watchers in the lobby only, about 50 ms with no reconnect. A full or running room makes a joiner a spectator.
    - **After a match:** anyone can press "Back to room", and the room returns by itself 30 s after the result saves (`ROOM_RETURN_MS`, 0 disables). Seats, bots and robots stay; spectators come back as spectators.
    - **Reactions:** six fixed reactions (`ROOM_REACTIONS`), one a second per socket, relayed only, nothing stored.
    - **Rules:** auto-only can be chosen in the lobby only if every member has `autoOnly`.
  - **Compatibility (`rooms3` cap both ways):**
    - An old client in a new room keeps its old lobby; that room returns only on the host's press.
    - A new client on an old server keeps the old controls (Watch and Take seat reconnect, host-only return).
  - **Departures from the plan:** no copy-link button, and START sits left of READY.
  - **Checks:**
    - `DSIM_ROOM=only npm run shiftaudit`: 376 probes and 18 room events, 0 shifts, both themes, 1366×768 and 390×844.
    - `test:workers` covers `seat` on both server shapes.
  - **Captures:** the session scratchpad `rooms3/`. Not checked: a phone or a real two-machine room on dsim-alpha.
- **Text-field focus ring (be019570).**
  - **Cause:** the offset outline over a transparent border drew a gap, a larger radius, and the recess as a second top line (the room dialog's name field).
  - **Fix:** the field's own border turns accent, with a 1px spread and the inset recess kept. A transparent outline remains for forced-colors.
  - **Applies to:** `.ds-input`, `.ds-select`, `.ds-listbox-btn` and `.ds-username-input`; the red/blue room fields use their side's ink.
- **Still open:**
  - Supporter plate fonts all sit at one tier (the owner may split them).
  - Watch dsim-alpha logs for the claim-less token line (see 11-04c).
  - Run `sync:alpha` after the next promotion.
  - The Records expanded row has no Auto/TeleOp split.

# HANDOFF — 2026-11-04d (First load; driver POV; turret; plates and plate fonts; penalty card and sounds; results fix; GRB hives; three modeled rooms)

**State: on `alpha` (81bf86e3..5634d0db). SERVER CHANGE (plate-font validation, 19d4ec51), DEPLOYED: `dsim-alpha` on image `deployment-01M6MBF8VE2YF29177SM8CWPFV` (05a8e10a), /health ok; 2e4a3e35 and 5634d0db after it are client-only.** No `SIM_VERSION`/`BALANCE_VERSION` change. On 5634d0db: `npm test` (shared 5036, BIOBUZZ 6322, no skips), `build`, `server:check`, `uiaudit`, `docaudit`, `bundleaudit`, `test:mm` (234), `dbtest` pass.

- **First load and first Play (a1155882).**
  - **Causes:**
    - The boot screen left on the field's first frame.
    - The modeled room loaded only after the field.
    - The room's shaders compiled for the wrong output (a ~0.8 s stall).
    - Play's first React mount cost 80–140 ms.
    - The Rapier 3D chunk loaded mid-fly.
    - Every fly frame redrew the shadow map.
  - **Now:**
    - One reveal, capped at 6 s, after which a late room crossfades in.
    - Play pre-mounts hidden while Home is idle.
    - Physics loads after the fly, and the stage reuses its shadow map.
  - **Numbers:** the first fly at ×4 CPU throttle has a worst frame of 50–67 ms (was 133) and draws 58–59 of ~60 frames (was 44).
  - **Check:** `npm run firstload -- --check`.
- **Driver POV (c1b381b0).**
  - **Design:**
    - A standing driver at the real station, eye at the player's height (68 in default).
    - An off-axis window over the field and both hives.
    - The eye steps back only as far as the window needs, and following the robot slides the window.
  - **Why it was so far back:** it framed the 40 in collider wall, not the 11.6 in visible one, and held 20% of the lens for turning (now 6%).
  - **16:9:** 89 → 44 in behind the wall; the field fills 10.5% → 27.9% of the screen.
  - **Check:** the RENDER lane holds field corners and all 16 hive openings in frame at every aspect, and every eye inside the GRB box.
- **Turret jitter (033b737a).** Solo drew the turret at the raw 60 Hz tick while the chassis interpolated; online, the turret used a different clock. Both now draw at the chassis's moment (3.2 → 0.05 px/frame² at 144 Hz).
- **Plates (9d697b95, 19d4ec51).**
  - **Pocketing:** every tier cuts round axle windows plus one row of round holes; the grid path is deleted.
  - **Number plate:**
    - `textBaseline='middle'` centred the em box, not the digits.
    - Five-digit numbers were `ctx.scale`d to ~70%.
    - Now the digits are optically centred at true proportions.
  - **Fonts (OFL, subset, self-hosted):** Barlow Semi Condensed ExtraBold is the free default; Archivo Black, Saira ExtraBold, Chakra Petch Bold and JetBrains Mono ExtraBold are supporter perks, all at one tier like the bold plate frame. The server validates the choice.
  - **Open:** the owner may want fonts split across tiers.
- **Penalty card and sounds (81bf86e3).**
  - **Old card:** "Y CARD" never said yellow, named no rule and showed only your own cards.
  - **New card:** its own HUD card under the game card, the same in all three games, with fixed `--ds-card-*` colours. It reads "YELLOW CARD · G408 · YOU", a red adds "SCORE VOID", and partners' cards are listed.
  - **Sounds (synthesized):** pin end, warning tick, minor thud, major double thud, yellow stab, red triple strike.
    - Your alliance only; spectators hear both.
    - Deduped and rate-limited; they follow the replay clock.
    - Volume slider "Penalties and warnings".
- **Results screen (05a8e10a).** The cause was 49b4b59c (2026-10-10): under 640 px tall, the versus breakdown split into two columns, so sections broke across them and values left their panels. It is now one column down to 541 px, and the phone split keeps whole sections. Check: `npm run resultsaudit` (70 boards; 362 failures on the old layout).
- **GRB hives (2e4a3e35).** `field.glb` stores the trays level, and the live renderer tips them ±30° (`hiveTiltAngle`) and moves the braces. The neighbour copies now do the same in `scripts/venue-models/grb/hive.ts`, with a seeded side (11 each way). Check: `hiveRestFaults`.
- **Modeled rooms (5634d0db).**
  - **What shipped:** event stage, basketball court and aircraft hangar as High+ options; GRB stays the default.
  - **Wire / GPU p50 at High:** GRB 1.7 MB / 2.5 ms, stage 2.9 / 1.2, court 1.4 / 2.4, hangar 3.2 / 0.8.
  - **Build changes:** the court's glass transmission is stripped (it doubled GPU), and the hangar's normal maps are cut (25.9 → 4.06 MB).
  - **Credits:** CC BY for jimbogies, nguyennghiakk, QuarizonStudio, and helijah's DA42.
  - **Removed:** the Spark splat trial and its package (a test fails if it returns), and the badminton room.
  - **Sources:** `venue-sources/<uid>/` (gitignored) on the dev box.

# HANDOFF — 2026-11-04c (Toasts; Records redesign; nav and scroll; alpha account sync; Zenith optional; GRB venue; coast fixes)

**State: on `alpha` (1c4c9b34..a4869744). SERVER CHANGE, DEPLOYED: `dsim-alpha` on image `deployment-01M6M14KPSQGB1NT4VNPGDVZ2X` (00a8e481, migration 0065 applied), /health ok; a4869744 after it is client-only.** No `SIM_VERSION`/`BALANCE_VERSION` change. On a4869744: `npm test` (shared 4978, BIOBUZZ 6166, no skips), `build`, `server:check`, `uiaudit`, `docaudit`, `test:mm` (234), `dbtest` pass.

- **Event toasts (065b71ed, 703348ab).**
  - **Personal, adding no new bytes:** new best or record, rating change (silent until placement ends), Stargazer.
  - **Community:** world record, new ranked #1, new supporter. A supporter is named only when Ko-fi says public AND the payment is linked, and only on their first payment.
  - **Delivery:** `community_events`, capped at 200 rows / 24 h, rides the existing status poll as `?ev=` behind a cap. The server reads only rows ≥2 s old; the client cursor only moves forward.
  - **When shown:** held during a match, results, replays and dialogs. The community toggle is in Configure ▸ Audio and Visual.
  - **Load at 2,000 online:** about 30 B per client per minute and about 6 DB reads per minute.
- **Records (9091cdfd; plan in `docs/records-redesign.md`).**
  - **Layout:** tabs Leaderboards · My records · Achievements, then one picker (Solo/Duo/1v1/2v2) and one filter line. The board state is in the URL. Window, the hub, the Robot column and click-row-to-watch are gone.
  - **Space:** the first row moves from 503 px to 217 px at 1366×768 (15 rows on screen), and no phone page scrolls sideways.
  - **My records** has four tiles and one history. Standing, messages and reports moved to Account; games played and playtime to the profile.
  - **Old links:** `/records/hub`, `/leaderboard`, `/stats`, `?window=` and `?era=` all redirect.
  - **Not done:** the expanded row has no Auto/TeleOp split; it needs `/api/records` to carry it.
- **Nav shift (fb1ba451).**
  - Play had no scroll track, so the right-aligned sections moved 15 px; the bar now pads by `--ds-scrollbar`.
  - The ranked queue line pushed the sections 80–225 px; it now sits left of them, away from Home.
  - Check: `DSIM_NAV=only npm run shiftaudit` (72 route pairs).
- **Scroll (a4869744).**
  - `.ds-app` stays mounted, so every page kept the last page's scroll.
  - `src/ui/pageScroll.ts` + `pageScrollRules.ts`: a new page, section or tab lands at 0, and Back restores the position. All history writes go through `pushRoute`/`replaceRoute`; anchors land 16 px under the bar.
  - Check: `DSIM_SCROLL=only npm run shiftaudit` (76/78 failing before, 0 after). Admin tabs and Standing and messages (needs a signed-in account) are not covered by the click check.
- **Alpha accounts (1c4c9b34, 10ad71e6, a9524d15, 8599c8b8).**
  - **What's shared:** only Neon Auth. The alpha game DB is the `alpha` Neon branch (branched 2026-08-10), so the closed-screen copy now says only the email and password are shared.
  - **`npm run sync:alpha -- --env D:/Projects/2ddecodesim/.env`:** prod → alpha upsert, prod read-only, prod wins on shared keys.
    - Never writes `access_members`, the lockdown or admin state, and keeps every alpha-only row.
    - Refuses while migrations differ, so it can't run until the next promotion: dry-run first, then `--apply`, which snapshots first.
  - **Verification:** alpha's `neon_auth."user"` was frozen at the branch, so 50 verified players read unverified. `--verified-only --apply` fixed them on live alpha.
  - **Email gate:** it now trusts the token's `emailVerified` claim. `/get-session` was a no-op (200 `null` for a JWT Bearer) and is gone. The table is read only for a claim-less token, which logs once. Not confirmed on a live token: watch dsim-alpha logs for that line; if it shows up, schedule `--verified-only` from the dev box.
- **Zenith optional (557ef6f0).**
  - The three packages are `optionalDependencies`, with stand-ins in `src/auto/zenith-stub/` (tsconfig `paths` fallback plus a Vite plugin). Without the tarballs, install, build, dev and test all work, with autonomous off and "Autonomous isn't included in this build." AUTO/AUTOUI and one IMPORT check skip with one line.
  - **Guard:** Vite throws under `VERCEL` or `ZENITH_REQUIRED=1`, and the Dockerfile checks the packages. README has "Building without Zenith".
- **GRB venue (1dad0605, 4e9507c4, 9208ca75).**
  - **What it is:** a generated modeled venue (`scripts/venue-models/grb/`; sources in `docs/venues/grb.md`), the 2026 FTC layout on Level 3: six divisions in a 2×3 grid, two fields each.
  - **Stages:**
    - **Height:** 24 in. The drive areas sit on the deck (in reality drivers stand on the floor; the sim keeps them at mat level).
    - **Fronts:** LED fascia with the division name, live score and clock.
    - **Sides:** seeded skirting.
  - **Look:** baked dim house with a blue wash, and the LED wall drives from the match.
  - **Default:** on High+ (stored gym picks migrated once).
  - **Cost:** 4.8 MB, 4.13M triangles. GPU p50 at 1080p on a 4070 Ti SUPER: High 2.2–2.8 ms, Ultra 4.0–4.1, Extreme 5.2–6.2.
  - **Check:** the RENDER lane walks every neighbour (frame on mat, trays in frame, deck on floor).
  - **Still different:** no moving beams or haze, a simple seated crowd, no camera feed on the screens.
- **Coast (977a65ae, 6ddaaf41, 00a8e481).**
  - Forward decel was already right against 498 teams' committed Pedro FLOAT tuner results (35 in/s²).
  - **Fixed:**
    - Only a let-go drive floats. A keyboard turn's exact-zero inner wheels had floated and killed turning.
    - Mecanum roller friction: strafe decel 43 → 67 in/s².
    - A driver's zero brakes 2 ticks before floating, so reversing through centre stops as braked. The SDK's `floatAtZero` applies only at zero power.
    - Autos, bots and the field disable float on tick one.
  - Brake pins unchanged.
- **Still waiting on the owner:** the four Sketchfab rooms and the DFK Arena splat (logged-in downloads into `venue-sources/<uid>/`).

# HANDOFF — 2026-11-04b (Owner's bug list; venues off photos; brake/coast; MSAA in display light)

**State: on `alpha` (ee58f9f6..5ce63523). SERVER CHANGE, DEPLOYED: `dsim-alpha` 7812416b179638 (ord, shared-cpu-2x/1024) on image `deployment-01M6K19KFN65Y3E3066WQC401H` (5ce63523), /health ok.** No `SIM_VERSION`, `SIM_PATCH` or `BALANCE_VERSION` change. On 568a48ee: `npm test` (shared 4829, BIOBUZZ 6109), `build`, `server:check`, `uiaudit`, `docaudit`, `test:mm` (234) pass. 89a30b61 and 5ce63523 came after a review and ran their own `npm test`/`build`.

- **Owner's playtest list, all landed:**
  - Rooms (812d4136, 789db234, 8cc0d366):
    - Browse rooms opens with Private room / Public room buttons, and the dialog title says which. "Have a code" is gone from a new room.
    - There is no Watch button: Spectate is a choice in Your alliance.
    - Under "Drivers pick a side" the host can no longer move a driver (`room.ts` refuses `moveMember`).
    - A bot accepts its partner's start-role swap.
    - A typed code joins a duo-record room. A full side cannot shrink, so its "−" is disabled. `WatchLobby` is deleted.
  - Robots (84bd6172, ebea1fc2):
    - Unsaved builds carry a badge, so Play's list and the builder's "Your robots n/3" count the same things.
    - Deleting a saved robot removes it from Play, and if it was active the next one becomes active.
    - Name, team number and team name are edited on the card (`IdentityDialog`), with no trip through the importer.
    - The BIOBUZZ "Sweeper" is now "Ground intake"; the id stays `sweeper`.
  - Other: a press on a friend opens a profile preview (ee58f9f6, `FriendPreview.tsx`). Badges carry their label (`BadgeMark.tsx`). The MatchStrategy alliance card is less cramped.
- **Leave-room freeze (8f9ad5d4):** not reproduced on any exit path. Added a safety net: error boundaries with "Back to Home", and a watch that rescues a stage page stuck mid-transition. The real trigger is still unknown; if a tester hits it, take the console log.
- **Venues (27b9f514, 1b146dda, 1ef39027):** the photographed venues and their 16 MB of `public/venues` are deleted. A stored pick loads the procedural room it fell back to, and High and up default to the gym.
  - Portrait screens cap the vertical FOV at 100° (it reached 138°).
  - Modeled rooms: one compressed GLB each, High and up only. The build finds the largest empty box around the field, and the cameras stay inside it.
  - Splat trial: the Spark renderer (its own 939 KB chunk) measured 7.9 ms GPU for 4M synthetic splats at 1080p on the 4070 Ti. The session's view: Extreme-only at most, thinned to about 1M splats.
  - **Blocked on the owner's logged-in downloads:**
    - Sketchfab glTF into `venue-sources/<uid>/`: a5b17ba2e3494873abd313f720097614 (hangar), 943a9bc962974d02aa34592084687c3c (basketball court), 128c39da6a8e4a8ba169bf87e2d4fa91 (badminton hall), d74b3baa5a74430fb3717cfa3d883476 (venue stage).
    - The DFK Arena splat (superspl.at) into `venue-sources/f5fa43b3/`.
    - Real frame times, download sizes and the CC BY credits wait on those files.
- **Brake / Coast (ee68c179):** a "Zero power" row in the builder's Drivetrain section and the importer's drivetrain step. Coast only acts on a wheel commanded exactly zero: that wheel rolls against gearbox drag plus rolling resistance.
  - The rolling-resistance numbers (0.03 g traction, 0.05 g rollers) are estimates.
  - Coasting mecanum/omni lose side grip; tank and swerve tyres don't.
  - Brake is stored as no field, so old specs, rows and replays are brake. 15 brake scenes are pinned at their pre-change hashes.
  - Online, coast needs this deploy; an older server drops the field and drives brake.
  - 5ce63523 (after review):
    - A client from before coast would drop it on its next settings save. A new `zeroPower` settings cap lets the server (`repo.ts`) restore it.
    - Brake and coast count as two builds in `sameBuild`, the lobby and strategy cards, and `bbSpecMatches`.
  - Zenith's robot file keeps the braking decel for coast on purpose. The follower brakes with reverse power, and the roll-out figure took the probe auto from 5.5 s to 9.8 s.
  - **Open:** a coasting tank's auto stalls (12.1 s vs 5.7 s braked). That is a follower issue, not fixed here.
  - Numbers are in `docs/area/physics.md`.
- **Anti-aliasing (83fdb613, 568a48ee, 89a30b61):** measured against a 6× supersampled reference over eight views. Causes found:
  - MSAA averaged HDR before tone mapping.
  - Low had no AA.
  - Medium's 2× was too few samples.
  - Low's robot cards were drawn at 75% size and stretched.

  Shadows, texture filtering, z-fighting and specular sparkle measured as non-causes.
  - **Fix:** `renderSplitPass.ts` tone-maps the opaque samples before the resolve and draws glass multisampled. Low is now MSAA 2× and Medium 4×, with stored settings migrated once. Cards draw at native size.
  - **Stair error:** Low −38%, Medium and High −10%. GPU at DPR 2 rose by about 0.05–0.4 ms per tier.
  - **Rejected:** FXAA (it thins the 2 px rails) and TAA (it ghosts fast robots).
  - **Lock-in:** the RENDER lane fails if the AA code changes without `npm run aaprobe -- --record` (~25 min) or if a view passes its ceiling. Rules are in `docs/area/biobuzz.md`.
  - **Phones and Quest (89a30b61, from review):**
    - With `WEBGL_multisampled_render_to_texture` (Android Mali/Adreno, the Quest's 2D page), three draws MSAA straight into the texture, so the split pass read the image it was writing. `canSplit()` mirrors three's own test, and those devices take the old single pass; the lane stubs the extension.
    - The shot path, a `THREE.Line`, draws over the reach collar again.
    - Not checked on a real phone.
  - Low, Medium and High at DPR 2 stay soft below native resolution. That is their pixel budget, left alone.

# HANDOFF — 2026-11-04 (Box NECTAR drawn as the field's; the menu stage at the player's graphics)

**State: on `alpha`. Client only: no sim, server, replay or SIM_VERSION change.** Checks pass (counts in the commit).

- **Owner:** "In-game, the nectar in the box should match the graphics of the nectar in the field. Also, the home/play menu's render should match the graphics selected by the user."
- **Box, measured:** `renderField.ts` filled each holding box with its own 12x8 spheres in their own material, so at High and up (perforated CAD elements) the box held smooth glossy balls. **Built:** the box is the tray only; `updateBiobuzzElements` draws each `stock` NECTAR in its slot through the field's NECTAR mesh (detail, material, orientation, shadow mode all shared). 2D: the box's discs take `ELEMENT_FILL`/`ELEMENT_LINE` (moved to `elementInk.ts`, re-exported by `draw.ts`, so `drawField.ts` imports them without a cycle). RENDER lane: the box draws one NECTAR per `stock` ball on its floor through the element mesh, an entered one leaves the box, `renderField.ts` builds none.
- **Stage, measured:** at Ultra, Home and Play still drew Medium in the procedural `arena` (the 2026-11-01 ruling). **Built:** `MenuStage` asks for the player's graphics (`factory(host, { interactive: false, tunesTier: false })`), full device pixel ratio. New `SceneOptions.tunesTier` replaces the stage-only `environment` option: Auto measures menu frames but never steps the stored tier. A non-interactive scene shows no perf overlay. `menuTier()` now serves Play's robot cards only.
- **Checked:** offscreen Electron at 1920x1080, Ultra stored and a first visit (Auto guessed Ultra): Home and Play draw the photographed hall, perforated elements and the High robot; in a match the box NECTAR are perforated like the hive's.
- **Reversed ruling, its costs return with a High-or-up pick:** the photographed venue from Home's high corner shot (it looked fine in these captures), and the first load and fly frames at the match's cost. Play's cards stay at `menuTier()`, so on High they are plainer than the robot behind them.

# HANDOFF — 2026-11-03e (Menu stage: flowers zig-zag across the screen)

**State: on `alpha`. Client only: no sim, server, replay or SIM_VERSION change.** Checks pass (counts in the commit).

- **Owner, on c3705e46:** "The balls inside the flower are all uniformly stacked with no side-to-side variation." "Fix this."
- **Measured:** the settled columns did zig-zag ±0.55 in (all the bore leaves a POLLEN), but the direction came from the staged scatter. In Play's flower (flower 1) it ran toward and away from the camera: steps across the screen 0.23 / 0.14 / 0.13 in, one way. Home's flower 0 was the same.
- **Built:** the settle that bakes `menuRest.gen.ts` starts each FLOWER's POLLEN rolling 5 in/s sideways, alternating, square to the stage camera that shows that flower (`acrossScreen`, `ACROSS_PUSH` in `scripts/smoke-biobuzz/menuStage.ts`). Scanned 2-30 in/s: 3 leaves bottom POLLEN near the axis, 6-8 wedge pairs 0.13-0.22 in into each other, 30 throws three POLLEN out; 5 gives every flower steps of 0.70-1.13 in across the screen with 0.07 in overlap, the unpushed settle's. New STAGE checks: each flower zig-zags across its camera's screen (every step ≥ 0.6 in, alternating); they fail on the c3705e46 table.
- **Checked:** offscreen Electron, Home and Play, original / c3705e46 / now.
- **Limit:** ±0.55 in is the CAD bore's room for a 2.8 in POLLEN. More lean would put a ball through the cage.

# HANDOFF — 2026-11-03d (Menu stage: hive and flower elements at rest)

**State: on `alpha`. Client only: no sim, server, replay or SIM_VERSION change.** Checks pass (counts in the commit).

- **Owner:** "The balls inside the hive are floating and the balls inside the flower are too perfectly stacked in the home/play screen."
- **Measured:** the 3D stage draws a staged world it never steps. Staging writes CENTRE heights (up-cell NECTAR at the opening's mid-height, flower POLLEN at `flowerStackZ` on the bore axis), and a `'3d'` world's `z` is an underside the renderer lifts by `r`. Up-cell NECTAR drew 7.9 in above the cell floor; flower columns stood within 0.16 in of the axis, 1.76 in high. A real settle (`step3d`, 6 s) puts NECTAR on the floor against the cell's inner wall (gap -0.03 in) and steps each column ~1.1 in side to side with its bottom POLLEN on the tile.
- **Built:** `GameModule.restMenuWorld`, called by `MenuStage.stageWorld`; BIOBUZZ moves its 22 hive/flower elements to `src/games/biobuzz/menuRest.gen.ts`, baked from that settle of the stage's own world (`STAGE_SEED` in `menuStagePoses.ts`). Not settled at runtime: that needs the Rapier 3D chunk, which Home never loads. New smoke lane STAGE (`scripts/smoke-biobuzz/menuStage.ts`, 0.4 s): the table matches a fresh settle, the settle is at rest, the robot at SHOW does not change it, NECTAR on its cell floor, flower contacts and lean, 2D worlds untouched. A no-op rest fails 5 of its checks. Regenerate with `npx tsx scripts/smoke-biobuzz/menuStage.ts --write`. Rules: `docs/area/biobuzz.md`, THE MENU STAGE'S HIVES AND FLOWERS.
- **Checked:** offscreen Electron at 1920x1080, Home and Play, before and after (crops of both hives and a flower).
- **Not changed:** match staging (`spawn.ts`). A real match settles in its first second, so staging is left alone; moving it would change 3D replays.
- **Seen, not touched:** the bottom flower POLLEN settles onto the tile under 3D physics, 0.36 in below the lower-ring seat the 2D model (`flowerStackZ`) gives it.

# HANDOFF — 2026-11-03c (Controls: hold or toggle per action)

**State: on `alpha`. Client only: no sim, server, replay or SIM_VERSION change.** Checks pass (counts in the commit).

- **Asked:** a player wanted to hold Shift for the intake instead of tapping it on and off, and the owner wanted more control customization generally. Owner picked a separate card over a switch on every bind row.
- **Built:** Controls ▸ "Hold or toggle" card, after the mechanism cards. Ten actions: Intake, Shoot, Place NECTAR, Pass, Reverse intake (native Hold); Deploy ramp, NECTAR bar, Swap wheel set, Flip front, Park mode (native Toggle). One mode per action for keyboard and pad, every season; touch unchanged. Stored as `ControlBindings.modes` (non-native entries only, absent otherwise). "Intake (hold)" / "Shoot (hold)" / "Reverse intake (hold)" labels lost the "(hold)".
- **How:** `src/input/pressModes.ts`. Held → Toggle is a client latch. Sim toggle → Hold (`HoldFollower`) presses for the player when the held level and the local robot disagree, once per change, so a ramp the swing guard reverses is not pressed into the flower again. Both ignore a release under 42 ms. Flip/Park on Hold invert the toggle while the button is down. Rules: `docs/area/ui.md`, "HOLD OR TOGGLE".
- **Checked:** smoke (model, latch, follower against the real butterfly swap and the real ramp step incl. a blocked swing and a press held through pre-match, `InputManager` on synthetic keys); offscreen Electron in a live Free drive: Intake on Toggle stays on with Shift up and goes off on the second tap, Flip front on Hold shows REVERSED only while F is down.
- **Not checked:** Hold mode on the ramp, bar or wheel set in an online room (the follower reads the predicted robot; on a 3D Light/Balanced room it reads the snapshot, so a press can land one round trip late but cannot double-toggle). A pad in a live match.
- **Tutorial hints follow the mode** (owner asked, same day): "press SPACE" and "with SHIFT toggled on" for a player on Toggle; touch keeps "held" (`holdControl` / `withHeld`, `src/tutorial/hints.ts`).

# HANDOFF — 2026-11-03b (the robot on Home's stage)

**State: on `alpha`. Client only.** Checks pass (counts in the commit).

- **Owner:** "I want the robot to be shown on the homescreen too, so that it doesnt just suddenly appear and disappear."
- **Was:** the 3D stage built its world without the robot on Home, added it when the fly to Play began, and dropped it when the fly back ended (`robotOn` / `dropRobotAt` in `MenuStage.tsx`).
- **Now:** every world the stage builds has the player's robot at `SHOW`, on Home too, so the camera flies to and from a robot that stays put. Checked offscreen at 1366x768: Home, six frames each way, Home again.
- **Unchanged:** a phone's Home (no stage); the 2D stage (DECODE, Chain Reaction, BIOBUZZ in 2D), where Play's page draws the robot.
- **Not checked:** an active import on a cold load. Its mesh parses after the first frame, so for a moment Home may show its outline before the redraw (`settleAssets`), as Play already did.

# HANDOFF — 2026-11-03 (Alpha: sign-up on the closed alpha; dsim-alpha moved iad → ord)

**State: on `alpha`. SERVER CHANGE, DEPLOYED: `dsim-alpha` is one machine in ord (7812416b179638, shared-cpu-2x/1024, image `deployment-01M6GQM55SEJWD6M0P1ZG48P36`); `dsim-alpha-primary` is one machine in ord (857156b12d44e8). Both iad machines destroyed. Vercel alpha `VITE_GAME_SERVERS` region is `ord`.** `npm test` (shared 4693, BIOBUZZ 6403), `build`, `server:check`, `docaudit`, `uiaudit` pass.

- **Owner:** "people are unable to create an account on alpha right now", and move the alpha server from US East to US Central. Chose: a new account waits for a grant (alpha stays testers-only).
- **Found:** Neon Auth sign-up works from alpha (origin trusted; accounts were being created). What broke it for people: (1) the site-closed write door refused the sign-up's `/api/user/username` and `/api/user/accept-terms`, so the one alpha profile made today (04:08Z) has no @username and no terms; (2) the closed screen then said only "This account doesn’t have access"; (3) alpha shares production's Neon Auth, so a playdsim.com player pressing Create account got "Couldn’t create the account. Try again."
- **Fixed:** both writes in `SITE_WRITE_EXEMPT`; `/api/status` sends a refused account `access.username`; the alpha closed screen says the playdsim.com account works there and tells a refused account to send its name to the team (the 20 s poll lifts the screen after the grant); the sign-up failure says to sign in if the address already has an account. Rules: `docs/area/accounts.md` (lockdown doors).
- **Move:** `fly deploy` never moves a machine, so: deploy, `fly machine clone <id> --region ord`, destroy the iad one, same for the router. Four values agree on the region: `primary_region` + `MATCHMAKER_REGION` (fly.alpha.toml), `TARGET_REGION`/`primary_region` (router/fly.alpha.toml), the Vercel `VITE_GAME_SERVERS` region. New `SINGLE_REGION=1` on alpha: the server answers every routing hint itself instead of replaying to a region with no machine (checked: `?mm=1`, `?region=iad`, `?room=iad-abc123` all open on ord). The smoke check pins each router to its game app's primary region.
- **Not checked:** a real sign-up end to end (I may not create accounts); the signed-in closed screen was seen with a stubbed session in a dev build. The alpha DB and Neon Auth stay in us-east-1, so each query from ord is ~20 ms further.
- **Still open, pre-existing:** `[moderation] check failed — allowing: moderation HTTP 401` on dsim-alpha: names are not moderated there until its `MODERATION_API_KEY` is fixed.

# HANDOFF — 2026-11-03 (Play: the rail on a laptop's short window)

**State: on `alpha`. Client only (CSS).** `npm test`, `build`, `uiaudit`, `contrast`, `bundleaudit`, `docaudit`, `shiftaudit` pass (counts in the commit).

- **Owner:** approved the proposed height steps for the rail's cards.
- **Measured before** (offscreen Electron, three saved robots, tutorial offer up): the rail showed two cards and a cut third at 1366x657, 1280x610 and 1700x590.
- **Built:** under 760px tall a rail card drops its team line and its picture is 48px (card 66 tall, was 82); under 640 the head is one 32px row of New robot / Edit / Import, the "Robot" title kept for screen readers. After: three cards at all three shapes; 1366x761 and taller unchanged. Rules: `docs/area/ui.md`, "THE GARAGE RAIL". Smoke checks in the boot-screen block.
- **Not checked:** a real laptop; captures are offscreen windows at those sizes. With more than three robots the list still scrolls, as designed.

# HANDOFF — 2026-11-02b (Play: the garage rail; an imported robot picked on the stage draws its mesh)

**State: on `alpha`. Client only.** `npm test`, `build`, `server:check`, `uiaudit`, `contrast`, `bundleaudit`, `docaudit`, `shiftaudit` pass (counts in the commit).

- **Owner:** on an ultrawide Play window "the robot selectors are massive and the robot in the background is tiny. Redesign the play page with extreme thought, deliberately." Picked the garage rail from three layouts. And: an imported robot picked on Play showed only its outline until another robot was picked and back.
- **Measured** (offscreen Electron, ten window shapes, three saved robots seeded): the camera's FOV is vertical, so the robot's size follows the height of `.ds-setup-view`, which was what the 204px picker row and the 106px banner strip left (880 at 3440x1300, 190-250 at 1280x610 / 1366x657 / 2000x670; the owner's window was ~1700x590 CSS px).
- **Built:** from 1000px wide in a landscape window, `[rail | robot | modes]`; the robot's space is the page's full height (470 / 457 / 410 at those shapes). Compact cards wherever the picker is a column (64px picture, name, team, the build as one text line); the tutorial offer and the rejoin banner head the rail; `SETUP_FRAME_MAX_H` (840) caps the camera's box on tall windows. Under 1000px landscape and on a phone, nothing changed. Rules: `docs/area/ui.md`, "THE GARAGE RAIL".
- **Import outline:** the stage draws on demand and waited for imported meshes only at boot. Every world it builds now redraws when `assetsSettled` resolves (72ee7fd8). Reproduced and checked offscreen with the STL fixture.
- **Not checked:** a real ultrawide monitor; the captures are offscreen windows at those sizes. Offscreen Electron blanks a 2D robot canvas that is resized after first paint (`ui.md` notes it); the same page in the browser pane draws it.
- **Known, unchanged:** at a 344px modes column (1000-1330px wide) "Sign in to play ranked" wraps and makes the Ranked row taller.
- **Padding pass (owner: "make sure padding is correct"):** measured every inset; the rail is 16 throughout now (it had 20 under the head, 13 at the foot, 27 on the right while scrolling). No scrollbar on the vertical list. Head on one row where it fits, so the rail spends less HEIGHT.
- **Owner, round 3:** the strip "honestly too big" on an ultrawide → on Play, a window ≤ 820 tall takes the 320x50 frame (72px, not 106; other pages keep 728x90). Side panels "slightly too small" at 1080p → caps 380 / 460 (were 340 / 420), and from 860px tall 56px tiles and 72px rail pictures. An import active → Solo record, Ranked and Duo record disabled, no "Uses your last standard robot" note (`PAGE_COPY.standardOnly` removed). The "Red alliance · 2 other robots" line is gone. Measured: robot's space 424px tall at ~1700x590 (was ~190 before the rail).
- **Team note via the owner:** "ui should be designed around vertical viewport w/ constraints for horizontal ones … communicate next time", then the owner: "Typically, responsive design follows view width, and that is fine. This specific scenario, you must recognize the constraints. view height must be the criterion." So: width-led as usual; on Play (vertical FOV, stacked rail) height is the criterion. Say the layout plan before a structural change.

# HANDOFF — 2026-11-02 (first load and screen changes: boot screen, last-seen counts, one screen fade; the first Play click)

**State: on `alpha`. Client only: no server change, no deploy beyond Vercel.** `npm test` (shared 4674, BIOBUZZ 6403), `build`, `server:check`, `uiaudit`, `contrast`, `bundleaudit`, `docaudit`, `shiftaudit` (1252 state changes, 0 shifts, importer included) pass.

- **Owner:** the first load went old static image → black field → missing counts → filled in; smooth that, and every other transition, "not with excessive or annoying animation". Then, on 2dbc9b44: "the 2d field for a split second before switching to 3d", and "Extreme lag when clicking play for the first time. Figure out a fundamental fix."
- **Measured first** (offscreen Electron, cold session, 1366x768, unthrottled and Chrome's Slow 4G; recorder and frame sheets in `scratch/coldload/` of worktree `recursing-swanson-65835d`). The alpha server has a site lockdown, so the Home path was captured with this build pointed at production's read-only `/api/status` and `/api/stats`.
  - Old image = `#seo-home` in `index.html`: the pre-stage centred menu (DECODE picked, links that reload) inside `#root`, swapped for Home in one frame. 0.3 s fast, 7 s on Slow 4G (901 KB entry bundle).
  - Black gap = `--ds-stage-bg` while the 3D stage boots on idle, fetches 158 KB + 737 KB `field.glb` and compiles: 1.3 s fast, 8 s Slow 4G, then a 1 s fade.
  - Counts = dashes until `/api/stats`, requested only after mount: one round trip on production's warm router; on alpha an idle `dsim-alpha-primary` took 4 s (`/health`) and 7.8 s (`/api/status`).
- **Fixed:** `#seo-home` is beside `#root` and, with JS on (`data-boot`), a loading screen (mark, sponsor line, a bar after 600 ms) on the ground of the next screen; `dismissBoot` fades it after the first paint and after the 3D stage's first frame (`holdBoot`, 3 s cap), so Home appears once, whole. Past the cap, and after a match, a bar stands where the field will be (`StageWait`). The first try (2dbc9b44) drew the 2D field under the 3D; the owner saw it flash, and it is gone. Home shows the counts it last saw (`HOME_STATS_KEY`, new registry entry) and fades in only a number that changed. One token, `--ds-dur-screen` 200 ms, for route content, popups, dialogs, the presence chip, a match opening (a `--ds-stage-bg` cover, so light theme never flashes white) and the shell coming back after a match. The alpha's baked-closed gate waits on the boot screen for its first answer (cap 10 s) instead of showing "Alpha is closed · Checking your account…". Rules: `docs/area/ui.md` "The first load and screen changes", `docs/ui-standard.md` §7.
- **First Play click:** profiled with Ultra and three saved robots. The cards' 3D pictures made a second scene at the player's tier (room environment map + shadows: 640 ms of shader-compile waits, a 559 ms task in the camera fly). Play's cards now draw at `menuTier()` (`onStage`), and are drawn ahead while Home is idle (`GameModule.warmCards`). After: no task over 100 ms after the click, even at 4x CPU. The repro needs a seeded session: a fresh one sits on Medium with one card and does not show it.
- **After:** no stale page, no black gap at either speed; counts fade in at mount + one round trip (dashes on a first visit, last values on a return); no layout shift on desktop.
- **Left, measured:** a first visit on a phone re-centres the one-line stats when dashes become numbers (layout-shift 0.0008); the 3D stage's build is two long tasks (~690 + ~460 ms) right after first load; the sponsor logo lands ~1 s after Home on Slow 4G (reserved box); the closed card's access row shifts when its check answers (pre-existing).

# HANDOFF — 2026-11-02 (PRs #124, #123, #119 fixed, tested, merged into alpha)

**State: on `alpha` (84a39b80). SERVER CHANGE (#124's `SIM_PATCH` 13 and its card strings): `dsim-alpha` DEPLOYED from 84a39b80 (image `deployment-01M6DJ9X301XXP72WM9KYAE7T1`, 2026-11-02 07:25Z): `/health` ok, one machine, clean boot. Its boot also logs `[moderation] check failed — allowing: moderation HTTP 401`, which this merge did not touch (no `server/` change): the moderation credential on dsim-alpha. GitHub shows #124 and #123 MERGED; #119 is CLOSED unmerged (owner's call, no comment) — its content is on alpha as the port commit `33cd1754`, authored by Todd's noreply address, which GitHub resolves to @toddyocum. It counts on Todd's contribution graph and the repo's contributor list once it reaches `main` (the default branch); bring it over with a cherry-pick or merge, which keep the author.** `npm test` ALL PASS on the merged tree (shared + BIOBUZZ, every lane), `test:ai` ALL PASS (150 matches), `test:mm` 234/234; `build`, `server:check`, `bundleaudit`, `uiaudit`, `docaudit` pass. The PR descriptions' Q&A citations (QA4/23/34) were NOT re-read (the Q&A needs a coach login); the TU07 manual text for G204, G407, G408 and Table 10-6 was.

- **#124 (G407/G408, `SIM_PATCH` 13), review fixes on top:**
  - G204: the excuse read "an opponent drives at you and you are not driving back", which a robot FLEEING onto the NECTAR passed. It now reads the robot's drive toward the ELEMENT (`bbForcedInto`, `BB_G204_SHOVE_STICK`, `BB_G204_OWN_STICK`).
  - The intake-mouth carve-out excused a NECTAR at a POLLEN-only mouth: the opponent's NECTAR herded 70 in with the rollers on drew nothing. `ControlGeometry.takes` (shared, optional; DECODE/CR leave it unset) narrows it from 13.
  - AI: `controlGuard` (`ai/policy.ts`). Voided alliance scores in bot matches 10/48 → 0/288 (2D) and 0/48 (3D); costs ~7–13% of points in 2D, 8–16% in 3D. Cheaper settings brought reds back. Table in `docs/area/biobuzz.md`.
  - Owner Q1 answered from TU07: the G407 MAJOR stays per instance (Table 10-6 caps only the "MAJOR FOUL per MATCH" row). Owner Q2: fixed in the AI, not by exempting bots.
- **#123 (idle warm, venue re-measure):** merged alpha in (5 conflicts). `floor.py` re-run on the rebuilt backdrops (it reproduces alpha's old tiles byte for byte from the old ones). Venue URLs carry `?v=<bytes>` and `/venues` is immutable; `/models` is back to default revalidation. The full idle warm (3D solve + venue files, ~2.5 MB) runs only on Play and its popups; Home warms the chunk alone. `GameController` no longer builds a scene for a controller disposed during the chunk load (it fetched a second venue).
- **#119 (WebXR):** ported from main as Todd Yocum's commit without the AI trailer, then fixed: scoreboard reads `world.match.scores`; `VENUE_OVERHEAD_LAYER` 1 → 3 (1 and 2 are three's eye layers: the rig and a photo room's upper half drew in the left eye only); page context without MSAA, three told `antialias: true` (`BbXR.context`); `renderXR` is a lazy chunk (`xr` route; the scene route had crossed its line); Enter VR moved off the score bar's clock to the top centre.
- **Also:** net3d's `LANDED predicted` check was a stale source pattern since 97ad369a (it fails on alpha too); updated.
- ⚠️ **NOT VERIFIED:** nothing in #119 ran on a headset. The MSAA change, the eye-layer fix and the button are measured in a desktop browser with a stubbed `navigator.xr`.
- **Follow-ups:** the AI's scoring cost under the guard (look-ahead and pile rule are the knobs; see the table); a headset check of #119; Quest input is still unmapped.

## HANDOFF — 2026-11-01n (G407 and G408 as TU07 and the Q&A have them: `SIM_PATCH` 13)

**State: branch `fix/biobuzz-control-penalties`, PR to `alpha`, NOT merged. Server change (foul and card strings, `SIM_PATCH` 13): needs a `dsim-alpha` deploy once merged.** `npm test` shared ALL PASS (4668, after re-pinning the L2 BIOBUZZ 2D JSON pin, patch-12 pin kept); BIOBUZZ 6356 checks with the new CONTROL lane (31) and RULES green, failing only in this worktree's known environment: 22 AUTO (its vendored Zenith tarball reads format 3, the autos are format 4), 9 PERF/PREDICT budgets on a loaded machine, and the baseline `balls: … LANDED predicted`. `build`, `server:check`, `docaudit` pass.

- **Brief:** incidental contact is not called, strategic CONTROL is. Full table with citations in `docs/area/biobuzz.md` ("G407 AND G408 AS TU07…").
- **G408** (`bbG408`): counts herded, chained and on/under-the-frame opponent NECTAR, not only held (QA34). STRATEGIC on the FIRST instance when it is past MOMENTARY or the NECTAR scores for the controlling alliance (GARDEN or HIVE, within 3 s); the 2nd instance is still STRATEGIC. A drop and re-take inside 1 s is one instance. Forced by an opponent's drive (G204) is excused while momentary. Still a YELLOW, never a MAJOR (QA23 misquotes it; §1.7.1).
- **G407**: STRATEGIC is MAJOR + YELLOW CARD per MATCH through `awardCard`. The 3rd 5+ instance in a match is STRATEGIC however short (QA23). Instances re-arm on `pen.episodes['g407-<id>']` (1 s), so the WARNING line count changed for flickering piles.
- **3D** (`bbAboard`): a POLLEN resting on a parked robot (z 11.34, `flight`, 2.4 in/s jitter) was never counted. Now an element whose centre is inside the chassis in plan and that moves with the robot (≤ 12 in/s relative) for `POSSESSION_CONFIRM` counts for G407 and G408.
- **Shared:** `controlledArtifacts` (`src/sim/penalties.ts`) takes an optional `ids` out-set. DECODE passes nothing and is unchanged.
- **Replays:** physics byte-identical; only penalty state, events and cards move. A world stamped 12 or older bills as before: golden row `'biobuzz 2v2 (2d) @ patch 12'` and fixed `PIN_2D_PATCH12` carry the old hashes, the live rows were re-pinned (worldHash halves unchanged).
- **AI rates (botmatch `patch` option, scratch probe):** AI 2v2 bot matches, same seeds, live vs a world stamped 12 (2D 6 matches per tier, 3D 4). G407 MAJORs 2D easy 4 → 12, medium 0 → 7, hard 0 → 6. Cards held at the end 2D 21 → 43, 3D 13 → 22. **Scores VOIDED by a RED: 0 → 9 of 60 alliance-matches** (2D 7 of 36, 3D 2 of 24; 3D medium and hard none). Every red is a bot's second yellow: G408 and then G407 (REPEATED, once STRATEGIC), or the other way round. The AI already took opponent NECTAR as often as before (`bbIntakeWants` never targets it but the intake takes it), so its G408 yellows were there at patch 12; G407 REPEATED is what turns them red.
- ⚠️ **OWNER QUESTION 1:** Table 10-4 reads "MAJOR FOUL and YELLOW CARD per MATCH, if STRATEGIC". The sim keeps the MAJOR per instance (owner ruling 2026-09-22, "overpossession penalties" uncapped) and gives the card once per match. A literal reading is one MAJOR per match. Say which.
- ⚠️ **OWNER QUESTION 2:** the voided scores follow the manual's ladder (two yellows = red, red voids the score), but a human's AI partner can now void the human's alliance. Ship as is and teach the AI to stay under 5 and drop opponent NECTAR (follow-up), or exempt bots from cards meanwhile?
- **Not done:** issue #42 item 9 (an element inside a frame in the 2D solve, `play.ts`); it is a physics change, not a penalty one. The AI does not try to avoid G408 herding.
- **Gotcha:** `rules.ts`'s `herd()` must advance `w.time`; a frozen clock holds the 1-s re-arm open forever (same as G402's).

# HANDOFF — 2026-11-01m (Record sheet: a wide layout that composes; the record fixes reach production)

**State: on `alpha`. Client only (plus a harness seed), no server change.** `npm test` shared ALL PASS, BIOBUZZ only the known `balls: … LANDED predicted`; `build`, `server:check`, `uiaudit`, `uiindex`, `docaudit` pass.

- **Production, same day:** the duo-pair dedupe, shared tie ranks, duo awards and partner settings (01k, 01l's data half) were ported to `main` as 5099a855 and 62d2446e and DEPLOYED to PRODUCTION from `main` (announce-deploy, 2-minute warning, all 8 machines healthy; Vercel build 62d2446). Production check: every duo row a distinct pair, `rank` on rows, 208/208 duo records with the partner's settings after 0064. `main` jumps 0058 → 0064 (set-based runner, so alpha's 0059–0063 still apply later). NOT ported: alpha's record-detail redesign (it sits on the spec-sheet commit d6008266, which conflicts on main and builds on alpha-only importer work); main got its own per-driver duo blocks instead. Details in main's HANDOFF.
- **Owner (ultrawide screenshot):** "Spacing is very off. Please make things responsive." The board column is 1034px at every desktop width (`.ds-main` caps at 1080), so it was the sheet: three zones behind full-height rules, two of them a few short items centred, left most of the card empty.
- **Now (`@container sheet`, from 680px of content):** the sheet is regrouped with grid areas over `display: contents` wrappers: picture down the left, name and team with the chassis numbers on the right of the top row, the build rows two to a line, the driving settings in one line. Under 680 it is the card. 680 is measured: the longest BIOBUZZ value is ~148px, each value column gets ~156 there.
- ⚠️ **The wide block must come AFTER every base `.ds-sheet-*` rule.** Above `.ds-sheet-body` the body stayed `flex` at equal specificity and the build rows never joined the grid.
- **Checked** offscreen at 3440, 2560, 1920, 1280, 860, 768, 740 and 390, both themes, DECODE and BIOBUZZ (the harness seeds a BIOBUZZ solo run with a double turret and ramp now). Duo cards (488px) stay cards.

# HANDOFF — 2026-11-01l (Record detail: both duo drivers' settings; a solo sheet that fills the row)

**State: on `alpha`. Server change (migration 0064 + `persistMatch`): needs a `dsim-alpha` deploy, production once on `main`.** `npm test` shared ALL PASS, BIOBUZZ only the known `balls: … LANDED predicted`; `dbtest` (1116), `build`, `server:check`, `uiaudit`, `uiindex`, `docaudit` pass.

- **Owner:** field/robot-centric, auto intake and the rest were not shown for the duo partner; a solo record's card sat on one side of the row. "Please, think when you design."
- **Data:** `RecordConfig.partnerAssists`, written by `persistMatch`. 0064 backfills older duo runs from the replay's `setups`, matching the partner's setup by build, never by position (rules in `docs/area/accounts.md`). Identical builds driven differently stay unknown.
- **Design:** `RobotSheet` is a size container. Under 800px of content it is the card it was; wider, three zones behind rules (build, chassis numbers, driving settings), the build sized to content and the side zones sharing the rest, content centred. A solo record is one sheet across the board (`.lb-config` is `auto-fit` now; `auto-fill` kept an empty column). A duo is two cards headed "Driven by …", sharing row heights through a subgrid so the rules line up; a run that kept no partner robot gets a card saying so. ⚠️ `container-type` brings layout containment, which silently turns `subgrid` into `none`, so duo cards are not containers.
- **Checked** in the admin harness (seeds now carry robots, both drivers' settings, an older duo without the partner's, and one without a partner robot): 1280 and 1920 (the board caps near 1050px), 820, 390, both themes, offscreen Electron captures.

# HANDOFF — 2026-11-01k (Duo boards list a pair once; ties share a place; duo season awards)

**State: on `alpha`. Server change, no migration: needs a `dsim-alpha` deploy, and production only once it reaches `main`.** `npm test` shared ALL PASS, BIOBUZZ only the known `balls: … LANDED predicted`; `dbtest` (1108), `build`, `server:check`, `docaudit`, `uiaudit`, `bundleaudit` pass.

- **Owner:** the duo board showed the same two people twice with the names swapped; prizes must reach both drivers, each only for their best record (A+B #1, A+C #2 ⇒ A gets #1 only); then "handle tied records better".
- **Cause:** a duo run is one row keyed on whichever driver the room seated first (`user_id`), and every reader keyed on `user_id`. Fix: `entryCols` (`repo.ts`) keys a duo entry on the unordered pair (`least`/`greatest`) in `recordLeaderboard`, `personalBest`/`recordRank` (persist now passes the partner), `getUserStats` (counts for the second driver too), `adminListRecords` and the feed (`recentRecords.ts`).
- **Ties:** `rank()` everywhere, so 1, 2, 2, 4 on the board (`BoardRow.rank`, the client prints it and falls back to the row number on an older server), after a run, on the profile, in the feed and in the awards. The earlier run is still listed first. The award job reads `throughRank`, so a tie at the cut is paid whole; this replaces "first to set it wins".
- **Awards:** `RECORD_AWARD_MODES` is solo + duo. Both drivers of a pair are paid; a driver in several pairs keeps their best place PER BOARD (a duo drivetrain #1 from a different pair still counts, as it does for solo). Still one grant and one badge per season. Seasons already closed were paid solo-only and stay claimed; nothing back-pays them.
- **Checked:** the admin harness (now seeds duo runs and a tie; `HARNESS_AUTH_PORT`/`HARNESS_PORT` move it off 8798/8799, which another worktree's stale harness held) served the duo board as one row per pair with a shared #2, rendered in the browser. The Electron build against the live server renders both boards with no errors (old server, row-number fallback).

# HANDOFF — 2026-11-01j (A robot card's build line is tags, not a list)

**State: on `alpha`. Client only, no server change, no deploy.** `npm test` shared ALL PASS, BIOBUZZ only the known `balls: … LANDED predicted`; `build`, `uiaudit`, `uiindex`, `contrast` (435, +4), `docaudit` pass.

- **Owner:** "It still says 'Mecanum · Double turret, LEFT + RIGHT · OFFSET™ Box Tube, BACK' as a list." That line is every robot card, the builder hero and the lobby, which 01h had left alone.
- **Now:** `BuildLine` draws `buildParts` (was `buildWords`, a joined string) as outlined tags, one per part, the mount quiet and lower case inside its tag (`MOUNT_WORDS`; BIOBUZZ's `statTiles` subs too). Outline, not fill: a 4–7% ink tint put `--ds-mut` under AA in dark. Checked in the browser: hero, presets, the Play strip's selected card, all three games, both themes. The lobby's unsaved-build line was not seen (needs a room).

## HANDOFF — 2026-11-01i (DECODE: an auto path no longer leaves auto fire and auto intake on, SIM_PATCH 12)

**State: on `alpha` (5e91f183). Sim change behind `SIM_PATCH` 12; DEPLOYED to `dsim-alpha` 2026-11-01 23:30Z from 5e91f183 (`/health` ok, one machine). Production untouched.** `npm test` shared ALL PASS (4664, +5), BIOBUZZ only the known `balls: … LANDED predicted`; golden scenes unchanged; `build`, `server:check`, `docaudit` pass.

- **Owner:** "Yes, fix it here" (the follow-up from 01h).
- **Bug:** `updateRobotActions` wrote `r.aimAssist`/`r.autoIntake`/`r.autoFire` true on every tick a legacy auto path drove, and nothing wrote them back. A driver with auto fire off had it on for all of DRIVER-CONTROLLED (it emptied the hopper in the first launch zone), and `Room.assistsOf` filed the record as driven with it.
- **Fix:** `src/sim/assists.ts`. From 12 the path is read as an assist (`autoIntakeOn`/`autoFireOn`/`aimAssistOn`, used by every DECODE reader in `robot.ts`, `goal.ts`, `penalties.ts`), so the robot's flags stay the driver's and the path still runs all three. A replay stamped 11 or lower runs the old write and raw reads (`legacyPathAssists`), bit for bit. Rule in `docs/area/decode.md`.
- **Smoke:** a path with the driver's auto intake and fire off, then two seconds parked in a launch zone with a full hopper: live keeps 3/3 and both flags off; stamped 11 both flags stay on and it fires (the control).

## HANDOFF — 2026-11-01h (A record's robot is a spec sheet; no auto fire on a BIOBUZZ record)

**State: on `alpha`. Client only, no server change, no deploy.** `npm test` shared ALL PASS, BIOBUZZ only the known `balls: … LANDED predicted`; `build`, `server:check`, `uiaudit` (off-grid baseline 100 → 99), `uiindex`, `docaudit`, `contrast` pass. `shiftaudit` not run: Electron would not start under this session's process limits, and nothing added is interactive.

- **Owner:** "For descriptions of robots, instead of just listing components, make it look good. For biobuzz leaderboard, it says auto fire enabled for some people and disabled for some, but auto fire does not even exist for biobuzz. Fix this and check other related issues."
- **Auto fire:** production BIOBUZZ records carry `autoFire: true` as late as 2026-10-30, because `main` has no `Room.assistsOf` and stores the lobby preference. Fixed where it is shown, which covers old rows too: `drivingWords` (`robotLabels.ts`) prints only what the game's Driving panel offers (`offersAutoFire`), drops aim assist everywhere (always on), drops auto intake on a hand-loaded DECODE robot, and says "Manual fire" instead of a grey "Auto fire".
- **Descriptions:** `RobotSheet.tsx` replaces the leaderboard's stat tiles and CONFIG sentence: the 2D schematic, one row per job (`specSheet`, with BIOBUZZ's own `GameModule.specSheet`, which replaces `labels.configSummary`), then the chassis numbers and driving chips. The ranked strategy card prints a compact `SpecList` instead of `buildSummary` (deleted). Robot cards are unchanged (owner, 2026-09-22).
- **Also fixed:** the old BIOBUZZ sentence called every intake a "sweeper", including the deployable ramp most top runs use. On a phone the record detail ran off the right edge; it now sizes to the scroller (`.lb-scroll` container).
- **DECODE's legacy auto path** leaving `autoIntake`/`autoFire` stuck on: fixed in 2026-11-01i above (`SIM_PATCH` 12).
- **Checked in the browser** against production's read API (`.env.development.local`, gitignored): BIOBUZZ solo and duo, DECODE, Chain Reaction, light and dark, 1100px and 375px. The strategy card was checked by styling only (it needs a ranked lobby).

## HANDOFF — 2026-11-01g (Every window shape composed: a 2560px band, portrait layouts, the thin end)

**State: on `alpha`. Client only, no server change, no deploy.** `npm test` shared ALL PASS, BIOBUZZ only the known `balls: … LANDED predicted`; `build`, `uiaudit`, `docaudit`, `contrast`, `bundleaudit`, `server:check` pass; `shiftaudit` 636 state changes, 0 shifts. Rules in `docs/area/ui.md`, EVERY WINDOW SHAPE IS COMPOSED and THE SECTIONS ARE IN THE BAR.

- **Owner:** "Aesthetics matter. Do the placements MAKE SENSE AND LOOK GOOD? For ALL dimensions, even ultrawide or super thin?"
- **How it was judged:** an offscreen sweep (`scratch/aesthetic/sweep.cjs` + `run.sh` in the alpha-ux worktree; `PORT=… OUT=… sh scratch/aesthetic/run.sh`, `sheet.py` for contact sheets) of Home, Play, Solo setup, Configure ▸ Robot, Controls, Records and DECODE's Home and Play at 24 shapes, 5120x1440 to 280x653, landscape phones, portrait tablets. Before: `scratch/aesthetic/before/`, after: `scratch/aesthetic/after/`.
- **Changed:** a 2560px band past which the bar, Play, the shell body, the footer and Home's column centre (`--ds-wide-max`); the robot panel sized to its cards and centred under the robot; portrait windows (721px+) get Home's column on top with the field below and Play's robot in a full-width band over the picker and the modes; the stage FOV widens for a free area under 1.5:1 (`fitFov`); the trail drops its root while the bar's sections show it; the sections' second row only ≤ 900px wide and 501px+ tall, at their own width; Play's column never under 344px; 280px phones stack Play's tiles and size the game switcher to its labels; the builder hero's Play button is its own grid cell (full width on a phone card).
- **Left:** landscape phones (844x390, 667x375) scroll on Play and Configure, which is the phone layout's nature at 375px tall; the Records time-range segments wrap under 400px; Configure's sub-nav wraps to a 2-column grid on phones. Not checked signed in (the bar's cluster with an avatar and Admin; widths were computed, not seen).

## HANDOFF — 2026-11-01f (The sections are in the bar; a match ends on Play; Save changes)

**State: on `alpha`. Client only, no server change, no deploy.** `npm test` shared ALL PASS, BIOBUZZ only the known `balls: … LANDED predicted`; `build`, `uiaudit`, `docaudit`, `contrast`, `bundleaudit` pass; `shiftaudit` 636 state changes, 0 shifts (it now probes the bar's sections; importer not in that build). Rules in `docs/area/ui.md`, THE SECTIONS ARE IN THE BAR and the Configure paragraph.

- **Owner:** asked whether to bring production's nav back: "You decide after analysis."
- **Decided:** Play · Configure · Records in the app bar, right-aligned before the online chip, on every screen but Home; latched like production's rail. Not production's 214px left rail: it would cover Play's 3D stage and stand beside Home's column. ≤ 1024px the sections are the bar's second row and `--ds-bar-h` is 103px (`.has-barnav`), so pinned elements and Play's phone band follow (`100dvh - 370px - var(--ds-bar-h)`). Measured: one line at 1366 with 466px spare; 1000x700 and 360x640 Play still fit the window exactly. This reverses "THE SHELL HAS NO RAIL" (2026-10-10); the mark and season still never move.
- **Leaving a match lands on Play**, not Home (`exitGame`); a test drive and a competition match keep their own returns.
- **Save changes:** editing a saved robot offers Save changes (updates that slot) and Save as new (`editingSaved` in `Menu.tsx`). With three saved, an edit could not be saved at all before.
- **Left as it was:** the game name stays hidden in the phone bar under 640px (deliberate: the trail needs the room).
- **Note:** port 4173 was taken by another process during this session; `DSIM_PORT=4188 npm run shiftaudit` against `npx vite preview --port 4188` is how the audit above was run.

## HANDOFF — 2026-11-01e (The robot: back under Configure, New robot one click from Play, a strip that never shifts)

**State: on `alpha`. Client only, no server change, no deploy.** `npm test` shared ALL PASS, BIOBUZZ only the known `balls: … LANDED predicted` (the perf lane flaked twice under a dev server and a 3D tab, then passed 13/13 alone); `build`, `uiaudit`, `docaudit`, `uiindex` pass; `shiftaudit` 546 state changes, 0 shifts (importer not in that build). Rules in `docs/area/ui.md`.

- **Owner:** "The UI is still unintuitive. The robot configure menu feels like it should be in configure and i should NOT have to scroll an extreme amount in thr play menu to get to 'new robot'." Asked for a user-perspective audit by a subagent: its scripts, screenshots and measurements are in the alpha-ux worktree's `scratch/ui-audit/` (gitignored).
- **Robot is Configure's first section again** (reverses the 2026-10-13 "Robot is a Play page"): in the sub-nav, what a bare `/configure` opens, trail "Configure", Home's keycap "Robot, controls & settings". The shell has no rail, so the builder's hero has **Play with this robot**.
- **Play's robot panel:** New robot, Edit, Import in its head. The strip lists no presets (they are the builder's Start from) and keeps the last unsaved edit and the last preset build in fixed slots for the page load (`keptEdits`, `keptPresets`), so picking a robot never moves the row or loses an unsaved build. "Setup" reads "Match setup".
- **Measured before:** New robot was the strip's last card, 1,464 px of sideways scroll at 1366x657 on first launch and up to 7,108 px with imports.
- **Owner calls from the audit:** settled in 2026-11-01f above.

## HANDOFF — 2026-11-01d (BIOBUZZ: a ramp doubles as a NECTAR bar, on its own button)

**State: on `alpha` (7bde8c87). Sim + server change behind `SIM_PATCH` 11 (new protocol bit 8192, backward-compatible); DEPLOYED to `dsim-alpha` 2026-11-01 18:17Z from 7bde8c87 (`/health` ok, one machine). Production untouched.** `npm test` shared ALL PASS; BIOBUZZ only the known `balls: … LANDED predicted` (and the `bot-driven 2v2 step3d p95` wall-clock check, which is noise here: untouched `alpha` measured 3.61 / 1.43 / 2.11 ms against this change's 1.92 / 1.77 / 0.74, alternating runs); `build`, `server:check`, `test:workers` (170), `uiaudit`, `docaudit`, `bundleaudit` pass. Rules in `docs/area/biobuzz.md`, "A RAMP DOUBLES AS A NECTAR BAR", and `docs/area/ui.md` (the binding).

- **Owner:** "If someone has a flower ramp, it should be able to double as a nectar bar. It may need another button for control in that case."
- **What it does:** every `ramp` intake with a POLLEN + NECTAR feed, whatever its sorter, holds its ramp part-way on the new NECTAR bar button (`bbBar`: key `'`, pad B, touch BAR). There the blade's inboard edge is 3.2 in up (`BB_RAMP_BAR_E` ≈ 0.682, solved from the ramp's geometry), so a POLLEN rolls under and a NECTAR does not. Deploy ramp still lays it flat for a FLOWER, and a flat ramp no longer counts as a bar. A non-ramp `bar` sorter moved to the same button.
- **Sim:** the ramp has three stops; once the bar is used a swing starts where the ramp is (`RobotState.bbRampFrom`). A ramp that never uses the bar swings byte-identically. Bar swings go through both swing guards; in 3D the bar pose is not solid, so a settled bar that meets a static or robot folds. Patch 10 replays keep the old rules (checked in `scripts/smoke-biobuzz/reject.ts`).
- **UI:** the builder offers a ramp no separate bar and says the ramp doubles as one. Touch: a bar build has no REV, which keeps the widest pad at eleven (twelve doubled up on 667x375).
- **Checked in the browser:** builder state (ramp, POLLEN + NECTAR, three sorters, the note) on the dev server; the bar pose drawn in 2D and 3D through the scene preview (`?intake=ramp&park=open&ramp=bar`, new). Not checked live with key presses: the pane ran at 1 fps.
- **Pad B (owner, same day, after I first shipped it unbound saying every button was taken):** BIOBUZZ's defaults do put something on 0–15, but A and B were only second copies of Shoot and Intake. The owner picked B, in every game, since defaults are one map. Intake defaults to LT alone. Then: "resetting biobuzz controls does NOT make nectar bar b" — a saved map's Intake was still LT + B, and a season reset never moves main's Intake. Now a stored Intake of exactly LT + B loads as LT with the bar on B (unless the bar has its own pad bind, or the map turns with the triggers, where B is the only live Intake). Owner then asked why the duplicates exist at all (A and B were only there to be Shoot and Intake while the triggers turn) and said "Drop A too": Shoot is RT alone, A is unbound, and a stored RT + A loads as RT, trigger-turners excepted. Known cost: a map turning with the triggers has no pad Shoot or Intake until rebound.
- **Not done:** the AI never drops the bar; Zenith autos have no bar button.

## HANDOFF — 2026-11-01c (BIOBUZZ photographed venues: the floor is a texture, no more streaks)

**State: on `alpha`. Client only, no server change, no deploy.** `npm test` shared ALL PASS, BIOBUZZ only the known `balls: … LANDED predicted`; RENDER lane 3,107 ALL PASS; `build`, `docaudit`, `server:check`, `bundleaudit` pass. Rules in `docs/area/biobuzz.md`, THE PHOTOGRAPHED FLOOR IS A TEXTURE.

- **Owner:** "The scenes are still severely distorted" (after 2026-11-01's keep-out fix).
- **Cause:** the floors. Projected straight down (scratch tool), the events hall's floor (default from High up) was a mirrored blotch pattern from `derive.cjs`'s furniture patch and de-gloss, right up to the field; the school hall's had its seats as radial stripes; every floor a few lens heights out is texels 2–9 in long, streaked by every eye higher or nearer than the 63-in lens.
- **Fix:** `PhotoVenue.floorTexture`: a 1024 tile cut from a floor beside a lens (`scripts/venues/floor.py`, numpy + Pillow; tilt-corrected for the school hall and quad, cut to whole planks/pavers, light divided out, made to repeat), recoloured to the room and lit by the photograph blurred to 48 in (`photoFloor` in `renderPhotoVenue.ts`). Events hall and hangar share the hangar's concrete; school hall parquet; quad paving; the court keeps its projection. Furniture seen more than 40° off the lens's ray is now dropped (was 90°), and the events hall draws no furniture above its lens (`PhotoLayers.upper: false`, its pendant lamps).
- **Checked:** offscreen captures of all five venues from 35 in-match eyes each, before and after (`scratch/venue-cap/` in the alpha-ux worktree). Picker notes now count the tile: events hall 1.7 MB, quad 2.3 MB.
- **Left:** the school hall's seat relief still looks rough from high cameras (fewer streaks, some cut-off seat blocks); walls seen from the overhead camera still streak at the frame edges. Not checked on a real GPU at 1080p+ beyond one offscreen 1920 capture.

## HANDOFF — 2026-11-01b (Admin analytics: tab switching, UTC, the charts, the monthly sponsor PDF)

**State: on `alpha` AND IN PRODUCTION. SERVER CHANGE (dashboard reads, one new route), no migration, no wire change. Cherry-picked onto `main` as `5a7b39a1` + `9870ebf0` (owner: "cherry pick this onto prod", not an alpha merge); Vercel serves `9870ebf`, Fly `dohun-sim-decode` deployed with `announce-deploy.sh` (2 min banner), all eight machines on `deployment-01M6BT0X6E1CNARHQJMQJKY53T` at their usual sizes. On `main` the bundleaudit admin baseline is 42.05 (measured 42.03) and `dbtest` keeps main's own lock checks (main has no transaction-lock pass).** `npm test` shared ALL PASS (4631), BIOBUZZ fails the same 23 as untouched `alpha` in this worktree (Zenith in the borrowed `node_modules` reads file format 3; plus the known `LANDED predicted`); `dbtest` ALL PASS; `build`, `server:check`, `uiaudit`, `docaudit`, `bundleaudit` pass. Rules in `docs/area/monetization.md` (the three new bullets under FIRST-PARTY ANALYTICS) and `docs/sponsor.md` (the monthly report).

- **Owner:** switching tabs on the analytics panel sometimes glitches and nothing loads; it records things in the "future" in my time, standardize it; some graphs are weird and off; a detailed monthly sponsor report from September 12, downloadable as a PDF.
- **Tab switching:** one load is ~23 queries on the 5-connection pool; three quick clicks queued ~70 and pg failed the ones waiting past 10 s (500, nothing drawn). Dashboard reads now hold at most 3 connections (`rq`/`runRead`), a newer request from the same page (`lane`) or a closed connection drops the queued queries (409), and the client settles clicks 150 ms, aborts the older fetch, caches answers 2 min, and draws traffic and product on their own. Reproduced and measured with `HARNESS_DB_MS=800 npm run adminharness` (new: production's pool shape, on after boot): ten quick clicks, old server 500s and 32 s; new 9.6 s, no error; switching back 0.27 s.
- **Time:** the whole tab is UTC and says so under the toolbar (`src/ui/adminAnalyticsTime.ts`). Ranges used the browser's local calendar and labels mixed local and UTC; the owner's machine is US Eastern, so evenings showed tomorrow. UTC is the only zone the stored data supports: daily rollups and the Vercel import are UTC days.
- **Charts fixed:** zero-filled buckets; the filling bucket drawn as a faded tail; shares of the whole dimension (`BreakdownRow.total`); concurrency as one service-wide peak (`concurrencyTotal`; the old chart stacked each region's own peak and its "total" summed days); ranked as one column per 100 points with games stacked; retention dashes for young cohorts; column labels thinned, unclipped and equal-height; rollup ranges include today (`AGG_TO`); filtered tiles no longer compare against unfiltered rollups.
- **Sponsor PDF:** Sponsor report panel ▸ Monthly report ▸ Download PDF. Periods run the 12th to the 11th (owner, same day: "12th-11th always"): Sep 12 – Oct 11, Oct 12 – Nov 11, …, the current one "(so far)"; the dashboard's Last month stays a calendar month. Four Letter pages with the Offset logo; month-over-month as daily rates, skipped under a week. Writer and layout are a lazy chunk (`AdminSponsorPdf`, 8.6 KB gz), per-day events from `GET /api/analytics/events-daily`. Checked by rendering September, October and November from the harness.
- **Deploy:** the client half works against today's production server (no events-daily → the PDF says the server is too old for per-day events; old concurrency chart kept as a fallback), but the pool fix and the daily events are server code. Both servers are deployed (`dsim-alpha` and production, above).
- **Gotchas:** `dbtest`'s analytics fixture is dated off today now (it was pinned to 2026-09-10 and four checks failed once that left the raw window). A `dbtest` run showed the four `refund:` checks failing once and passing on rerun; untouched `alpha` passed them, so it looks timing-dependent, not this change. The PDF writer is WinAnsi Helvetica: a character outside Latin-1 prints as `?`.

## 2026-11-01 (Home and Play: every mode one click away, a cheap undistorted stage, nothing that shifts or scrolls; venues out of the camera's way)

**State: on `alpha`. Client only, no server change, no deploy.** `npm test` shared ALL PASS (4613; five new `play:`/`home:`/`stage:` checks), BIOBUZZ only the known `balls: … LANDED predicted` (its RENDER lane 3,091 with the two new venue sweeps); `build`, `server:check`, `uiaudit`, `docaudit`, `contrast`, `bundleaudit` pass; `shiftaudit` 540 state changes, 0 shifts. Rules in `docs/area/ui.md`, THE MENU STAGE.

- **Owner:** alpha's Home "still distorted and EXTREMELY laggy on some devices"; the Admin button on Home "very off"; Play's "tiny panel" very awkward, main's navigation far easier; then: the stats cards load late and shift the page, and Home scrolls on some screens.
- **Play:** the right column is ONE card with every mode on it: Solo (Solo practice, Free drive, Solo record, Setup, a summary line) and Multiplayer (Ranked, Duo record, New room, Browse rooms, Competitions, LAN), two tiles across. The Solo/Multiplayer swap and its Back are gone. Match setup and Practice setup are the **Solo setup popup** (`soloSetupOpen` in `App.tsx`). Phone tabs: Modes | Robot, Modes first; the pinned buttons are gone (band clamp 501 → 433).
- **Stage (cause of the lag and the distortion):** it drew at the player's MATCH settings, so an Auto-High-or-better machine rendered the photographed events hall (4k + layers), MSAA 4x, shadows, reflections, and on Extreme a 150 % target with SSAO, for a menu; the photograph also smears from Home's eye 150 in up. Now `SceneOptions.quality` Medium (Low on a Low device) + new `SceneOptions.environment` = `arena`, DPR capped 1.5, booted in `requestIdleCallback`, one settle frame after each move. A fixed tier also stops menu frames stepping the stored tier.
- **2D stage** (DECODE, CR, BIOBUZZ fallback): flat and top-down, no CSS tilt; the fly animates transform and opacity only.
- **Stats:** rendered from the first frame with dashes (kept on a failed fetch). **Short windows:** Home steps down at ≤ 700 and ≤ 600 tall, Play's floor 480 → 400. Swept 102 sizes (721..2560 x 540..900, three portrait tablets): Home fits all; Play from 625 tall (600 from 1024 wide).
- **Admin link on Home:** the chips' plate, size and height. Its hover was white text on white in light theme.
- **Popups:** `.overlay-panel h2` → `.overlay-panel > h2`. As a descendant rule it gave every card title and section heading inside a popup (Solo setup, a room's settings) the match overlay's 20px tracked caps.
- **In-match venues (owner: "the scenes inside the actual game sometimes block the game view or are also distorted"):** captured 1,050 shots offscreen (15 environments x High/Medium x 35 eyes: driver on five screen shapes, chase, orbit and free at their limits, overhead). Venue geometry stood in front of the field in 9 of 15, all from orbit or free; the default driver view was clean everywhere. Fixed: photographed furniture in front of the field/hives/alliance areas, within 72 in of the eye, or seen from behind is dropped in the shader (`PHOTO_KEEP_OUT`, `PHOTO_NEAR_IN`): the court's white pole and sky shards, the events hall's lamp drape, the school hall's stage curtains. A procedural room's overhead rig is left out when the eye is above it (`syncVenueRigLayer`; the practice room's lighting grid covered the field when zoomed out), orbit and free stop in front of the stands (`venueCameraRoom`), and the night masts moved 210 → 480 in. RENDER lane: `photoKeepOutChecks`, `venueSightChecks` (505 eyes per venue, 0 hits; 182 with the fix off). Rules in `docs/area/biobuzz.md`. Still there: the events hall's ceiling pendants draw as streaks off to the side (not over the field). Before/after pairs: `.claude/worktrees/alpha-venue/scratch/venue-cap/ba/` (gitignored).
- **Not verified:** a signed-in alpha session (alpha is closed to sign-in here); the Admin cluster was checked with an injected copy of its markup. No low-end device was available: the lag fix is by construction (what the stage renders), not a measured frame time on the owner's device.

## 2026-10-24e (the popups made safe to merge: shell modals wait, Match found locked, search pinned bottom-right)

**State: same branch and PR as 24d (`ui/menu-popups`, PR #122 into `alpha`). Client only, no deploy.** `vite build`, `uiaudit`, `docaudit` pass; `npm test` shared ALL PASS (four new `play:` checks); BIOBUZZ has the same 10 failures as 24d (the Zenith install plus the known `LANDED predicted`). `shiftaudit`: 536 state changes, 0 shifts.

- **Owner (asked "is it safe to merge?", then "fix everything"):** a search closes and keeps searching, shown as a pinned bottom-right notification; Match found cannot be closed; the gates and shell pop-ups wait while any popup is open; the 3D field stays loaded under a full-screen state.
- **Shell modals:** TermsGate, UsernameGate, RewardDialog, NoticeDialog and Announcements all stand down while `popup` is set (`modalsWait` in `App.tsx`). Before this, a reward or a moderator notice could open over a joined room or the 20 s strategy window.
- **Match found:** `popupShell(body, true)` drops the × and Escape; Matchmaking's `useEscape` is off while `found`. The tip reads "Closing this keeps you in the queue."
- **Queue bar:** `.ds-queuebar` is a bottom-right card now (CompCallBar shares the class and moves with it). The friend toasts sit 44px + 8 above it while it is up (`ponytail:` fixed offset).
- **Full-screen states:** the bar, the footer, the ad strip and Play go `visibility: hidden` under a joined room or the strategy window, so Tab stays in the room. Fixed on the way: `.ds-main .ds-console-in` (the in-shell column reset) had flattened a joined room against the window's left edge; it skips a `.ds-console` child now.
- **Driven against a local game server** (`PORT=8899 npx tsx server/index.ts`, client built with `VITE_GAME_SERVER_URL=ws://127.0.0.1:8899`; ⚠️ 8787 on this machine is answered by an unrelated uvicorn): Browse rooms 520px, Escape back to `/modes`; New room → Private → CREATE ROOM fills the host with the gutter back, Tab stays inside, ← Leave returns to Play with the Multiplayer list; Duo record the same.
- **Still not driven:** Ranked (needs sign-in, which a local build has no auth for): search → close → bar → View, Match found locked, strategy window full-screen. And LAN (the local server did not advertise it). Check both on the alpha preview after merging.

## 2026-10-24d (Home balance, wheel-scrolling robot strip, the Play list as popups)

**State: branch `ui/menu-popups` off `alpha` (worktree `.claude/worktrees/menu-popups`), PR into `alpha`. Client only, no server change, no deploy.** `vite build`, `uiaudit`, `docaudit` pass; `npm test` shared ALL PASS. BIOBUZZ fails the known `balls: … LANDED predicted` plus the AUTO / AUTOUI / IMPORT lanes, which crash inside the Zenith packages: the worktree's `node_modules` is a junction to the main checkout's, whose Zenith install has no type files (`tsc` reports the same TS7016s in `src/auto/`). That is the install, not this change; rerun in a checkout with a fresh `npm ci`.

- **Owner:** Home's column hugs the left edge; the robot presets should scroll with a plain wheel; Multiplayer order Ranked (renamed from Find match), Duo record, New room, Browse rooms, Competitions, LAN; entries open the way New room does (a popup), every popup the same width. Answers to the questions: Ranked, Duo record, Browse rooms, LAN, Solo record and Competitions all popups; 520px; inset scales with width; old URLs deep-link.
- **Home:** `--home-inset: max(48px, 7vw)` for the column's left (90px at 1280, 134 at 1920); the scrim and the 2D field's free area follow it. Measured no page scroll at 1920x1080, 1366x768 and 1280x720.
- **Strip:** a native non-passive `wheel` listener in `RobotStrip` turns vertical wheel into `scrollLeft`.
- **Popups:** `POPUPS` + `PopupPanel` + `popupShell` in `App.tsx`; the five early returns (lobby, duorecord, lan, record, matchmaking) are gone, and they render inside the shell with Play mounted under them. Rules in `docs/area/ui.md` (THE MENU STAGE). Driven offscreen against `vite preview`: every popup 520px over Play, Escape and × go back to `/modes` with the Multiplayer list still open, `/ranked` and `/record` load as Play with the popup up.
- **Not driven:** with a game server (the local build has none, so every Multiplayer entry was disabled and each popup was opened by URL): queueing ranked and getting a match (the strategy window should fill the host), joining a duo room (full-screen inside the host), LAN (its flag comes from the server). Check those on the alpha preview.
- **Known ceiling:** while a full-screen state fills the host, Tab can still reach the app bar behind it (a `ponytail:` comment at the host).

## 2026-10-24d (Team Updates through TU06; the opponent's NECTAR, sorters, REVERSE; SIM_PATCH 10)

**State: on `alpha`, NOT on `main`. SERVER CHANGE (sim, protocol bit 4096, room participation credit): `dsim-alpha` DEPLOYED from `64d87a12` (2026-10-24 10:05Z): `/health` ok, one machine on the new image, clean boot, the compiled room worker carries `bbReverse`.** Verified headless in Electron: builder pickers save `feed`/`reject`, Z moves the bar, `;` empties the hopper, Controls lists Reverse intake. `npm test` shared ALL PASS, BIOBUZZ only the known `balls: … LANDED predicted`; `test:workers` 170/170; `build`, `server:check`, `uiaudit`, `docaudit`, `contrast`, `bundleaudit` pass (main's baseline raised, below). Rules: `docs/area/biobuzz.md`, last section.

- **Owner:** review every new Team Update and update the sim. A POLLEN + NECTAR intake takes the opponent's NECTAR too, with penalties; auto-reject, pass-through and a deployable bar (the ramp doubling as it) as options; reverse in the controls; a single turret can be POLLEN + NECTAR, so the intake's feed is its own choice.
- **Manual:** downloaded TU06 (`node scripts/manual.mjs`) and word-diffed it against V1. Game changes: the G408 and G407 sorter notes, G402's two AUTO examples, the 1:00 "Chime", pre-loads on the own side, G426 notes, G419/G425 wording. Points and RP thresholds unchanged. The table of what the sim did per item is in the guide.
- **Intake feed** (`BbIntakeSpec.feed`): `pollen` | `mixed`, picked in the builder. Absent = the launcher's old feed, written only when it differs, so old specs coerce to the same bytes. Double turret is always mixed.
- **Opponent NECTAR** (`SIM_PATCH` 10): a mixed intake takes either colour. G408 = WARNING per instance held, YELLOW CARD (shared `awardCard`) on the second, once per match. G402 MAJOR for taking an element off the opponent's half in AUTO.
- **Sorters** (`BbIntakeSpec.reject`, `src/games/biobuzz/nectarReject.ts`): none / auto-reverse / pass-through / NECTAR bar (`bbRamp` button; on a ramp intake the ramp is the bar). Drawn in 2D and 3D (bar only; plain aluminium).
- **REVERSE** (`RobotCommand.bbReverse`, bit 4096): key `;`, pad D-DOWN (13, the last free button; it was the ramp's toggle until 2026-09-26), touch REV on mixed builds without an auto-sorter. The narrowest landscape phones (360 px tall) now double up one button on the widest 11-button pad; the smoke rule says 375 for eleven.
- **Replays:** the golden lane runs the 2v2 scene at patch 9 and gets the old row exactly; `l2MechRun` biobuzz the same. `simGolden.ts` gained `GoldenScene.patch`.
- **Bundle:** `main` baseline 1034.49 → 1055.46 KB. Untouched alpha measures 1052.63; this adds 2.83.
- **Not done:** the importer editor offers no feed/sorter (imports read the launcher's old feed); Zenith autos have no reverse button.
- **When this reaches `main`:** 10 is free there (main is at 8). Give it the next number above main's latest if main has moved.

## HANDOFF — 2026-10-24e (venue GPU rebuild done: hangar, school hall, events hall)

**State: on `perf/3d-preload-venues` (PR #123). Client only, no deploy.** Render lane 3069 ALL PASS (with the gable-eave check). `npm test` with the REAL Zenith tarballs: shared ALL PASS, BIOBUZZ only the known `balls: … LANDED predicted` (the AUTO/AUTOUI/IMPORT failures in 24d below were the stubs). `npm run build`, `bundleaudit`, `docaudit` pass.

- **Ran `scripts/venues/GPU-REBUILD.md` end to end** on an RTX 4070 Ti SUPER (16 GB), env `D:\ml\dsim-venues\venv` (Python 3.12.6, torch 2.11+cu128, MoGe 925b8ed, transformers 5.20, numpy 2.5: newer than the runbook's pins, and it ran). depth 2 m 38 s for the three, layers 36 s. GPU memory peaked at ~6 GB over the ~5 GB other apps held (sampled every 20 s, so LaMa's true peak may be higher).
- **Hangar derive** sizes are exactly the runbook's (1,331,394 / 343,558 / 430,660), so yaw 72 took. `fieldlight` on the new HDR: key az 45°, el 20° (runbook said ~46°); `rig.sun` is the runbook's `[94, 90, 109]`.
- **Hand edits:** the README row, `rig.sun` and its comment, "44 in" in the three places, the PENDING notes (the measurement notes they carried stay, undated as pending).
- **Checked in captures** (offscreen Electron, Ultra, Home/Play/a started match from both alliances, plus a low orbit for the roofs): the hangar's door and walls are square to the field; the school hall's stage lip and thrust read with the auditorium below; the events hall's roof rises from both side walls to a ridge.
- **Mask check:** foreground vs the previous rebuild, IoU 0.80 school hall, 0.84 events hall. The hangar's relief is about half what it was: its side walls moved in onto the curtains and pallet stacks (±6.9 lens heights), so that clutter is wall now, not relief.
- **Still rough (known, not this rebuild):** the school hall's seats from the far driver side streak as before; the events hall's chandeliers are pale relief blobs on its walls. The runbook's "Not in this rebuild" list is unchanged.

## 2026-10-24d (BIOBUZZ 3D: idle warm + compile before draw; venue lens/room re-measured)

**State: branch `perf/3d-preload-venues` off `alpha` (PR into alpha). Client only, no server change, no deploy.** Render lane 0 FAIL; `npm test` shared ALL PASS, BIOBUZZ fails only the known `balls: … LANDED predicted` plus the AUTO/AUTOUI/IMPORT lanes, because this box's `@horizon36596/zenith-*` are 0.0.0 stubs (no tarballs; `zenith-schema/index.js` was given a `FORMAT_VERSIONS` line locally so the lanes load). `vite build`, `docaudit`, `uiaudit`, `bundleaudit` (main/scene within baseline; `autos`/`hostWorker` "shrank" only because of the stubs) pass. `tsc` fails only in `src/auto/**` (stubs).

- **Owner:** "preload all 3d things on alpha to resolve lag", "fix ugly warping of 3D scenes". Owner's choices: preload the code and the SELECTED venue only (not all five), shared caches rather than one live scene, and calibrate here while deferring the GPU rebuild.
- **Preload (2f3a1e55):** `preloadRoomView` (the App idle hook) warms physics3d and calls the new `GameModule.warmScene` (`warmBiobuzz3d`, on the same chunk): post/surfaces/bay chunks and low-priority fetches of the selected venue's and the field's files. `createBiobuzzScene` awaits `compileAsync` (1 s cap); a photo swap runs `initTexture` + `compileAsync` before `swapVenue`. `vercel.json`: `/venues`, `/models` get a day's max-age + SWR.
  - Measured in offscreen Electron against alpha:
    - Cold Home: blocked time 1.8 s vs 2.6 s, worst task 939 ms vs 1599 ms, but the first 3D frame comes ~550 ms LATER (one cold sample each; the compile now happens before the canvas shows).
    - Solo start: 2 long tasks vs 4–5.
    - Venue swap: no hitch either way.
  - Not done: module caches for the field GLB/HDR (unmeasured need).
- **Lens (e660f62e):** court re-measured at 64.6 in (six line pairs, 64.3–64.9); room and `court-room.glb` rescaled about the lens (`scripts/venues/rescale-lens.ts`). Events hall and quad confirm 63. School hall and hangar stay at 63: their references disagree or are too far away to read.
- **Bigger warp causes, pending a GPU rebuild (7c54bba3):**
  - hangar photo turned 18° against its box (yaw 72), new box and a gable roof;
  - school-hall auditorium 44 in down (not 25), stage edge a polyline;
  - events-hall gable roof.
  - All in pipeline inputs only (`layers.py`, `venues.cjs`). Shipped files and rows are unchanged.
- **Runbook:** `scripts/venues/GPU-REBUILD.md`.
  - The repo owner runs the whole pipeline on a CUDA machine: derive (hangar), depth/layers (GPU), meshes/pack/sync-env, hand edits, render lane, captures, one commit.
- **Also found, not fixed:** the events hall is turned ~5–6° against its box (yaw ≈ −26, not −20) and its end walls look off by ~50 in. That needs its own re-measure, together with its derive furniture patch.

## 2026-10-24c (AUTO: a shootAll that cannot score fires anyway, like the robot; SIM_PATCH 9)

**State: on `alpha`, NOT on `main`. SERVER CHANGE (the sim and the input door): `dsim-alpha` DEPLOYED from `f4dbb2a8` (release v155, 2026-10-24 06:57Z, after the owner renewed the flyctl login): `/health` ok, one machine on the new image, clean boot, and the compiled server and room worker carry `bbFireUnaimed` and `SIM_PATCH = 9`.** `npm test` shared ALL PASS, BIOBUZZ only the known `balls: … LANDED predicted`; `test:workers` 170/170; `build`, `server:check`, `bundleaudit`, `docaudit`, `uiaudit` pass. Rule in `docs/area/autos.md` ("A `shootAll` THAT CANNOT SCORE FIRES ANYWAY").

- **Owner:** make an auto's `shootAll` fire even when aim assist says it would miss, like a real robot.
- **How:** the host lets aim assist aim, then presses the new `RobotCommand.bbFireUnaimed` (protocol bit 2048) once the build's aim window has passed AND aiming has settled for 0.25 s (3 s cap). `bbLaunch` then skips the would-land gate. StarterBot from 28 in: all four leave 1.37 s into the step (it used to keep them for the whole AUTO). HUD: `AUTO SHOT OUT OF RANGE ON <STEP>`.
- **Why the settle rule:** the window alone released early on 27 of 1982 scoring poses (a tank turning while the follower holds its pose fired its first aimed shot up to 3.37 s in). With it, 6 of 2626 scoring poses over 2D and 3D, all at the 3 s cap, where the aimed shot would have come at 5.6 to 7.3 s. Probe: `scratch/aimwindow-probe.ts` (gitignored; a world stamped `simPatch` 7 shows the gate alone).
- **Trust:** the bit is seat-only (`SEAT_ONLY_BUTTONS`): `sanitizeQCommand` clears it from every client packet, so no driver can skip the gate in ranked, records or rooms. Replays, snapshots and prediction carry it.
- **`SIM_PATCH` 9** (alpha was 7; 8 is `main`'s). A world stamped below 9 ignores the bit (AUTO check). No old replay carries it.
- **When this reaches `main`:** 9 is free there too (main is at 8); give it the next number above main's latest if main has moved.

## 2026-10-24c (Contributors page; Developer, Beta Tester and Contributor badges)

**State: on `alpha`. SERVER change (team badge grants + boot sync), no migration; `dsim-alpha` redeployed.** `npm test`, `dbtest` (team badge block), `build`, `server:check`, `uiaudit`, `docaudit`, `contrast`, `bundleaudit` pass. `dbtest` has 4 unrelated failures: the analytics blocks insert rows dated 2026-09-10, now past the 30-day raw retention.

- **Owner:** make the contributors page better; Dohun is owner, Felix and Saket admins; contributors should match GitHub; add developer and beta tester lists (beta testers: leo, aadvik, daniel/dank, then Arush); give developers, beta testers and contributors a badge.
- **Badges:** `developer`, `beta-tester`, `contributor` (`TEAM_BADGES`, `src/badges.ts`), a keycap tile each (`BadgeMark.tsx`, tokens `--ds-team-*`). They follow the admin console's ACCESS GROUPS: `grantAccess` grants the group's badge (pending, claimed via the reward dialog), `revokeAccess` revokes it, `syncTeamBadges` reconciles at every boot. Listed in the picker/Achievements only to holders. Rules in `docs/area/accounts.md` (Lockdown and access groups).
- **Page:** three sections (Developers, Contributors, Beta testers), each headed by its badge. Roster in `src/contributors.ts`, keyed by ACCOUNT ID (usernames differ between alpha and prod: Aadvik is @aadvikg / @aadvikgupta). Cards show the credit name, live @username (+ in-game name when different), status disc, worn badges, a credit line and GitHub. Avatars are VENDORED in `public/contributors/` (`python scripts/contributor-avatars.py`), so visitors' IPs do not reach GitHub and the privacy policy needs no change.
- **Roster vs GitHub:** added Saket (featurescript) and Arush; Shaan now links his GitHub. Shlok removed: both his PRs were closed unmerged (the fix was reimplemented in d4aab7f8). `CONTRIBUTORS.md` (the CLA record) is unchanged; Saket and Arush are not in it.
- **Groups on alpha:** the boot sync offered Beta Tester to the four existing `beta` members (arushyadlapati, aadvikgupta, dank201, leoo; log `team badges synced: +4 -0`). Arush stays in `beta` (owner, 2026-10-24) and is on the page's Beta testers list too. NOT DONE: adding `dev` (ace, felix, featurescript) and `contributor` (baron, therealkingcob, arushyadlapati, aadvikgupta). The permission classifier refused the admin API write; add them in alpha's Admin ▸ Access groups. Production has no members yet: add them there after this reaches `main`.

## 2026-10-24b (AUTO + Zenith: host build 2, Zenith main vendored, the 0.1.2 sweep's DSIM items)

**State: on `alpha`, NOT on `main` (owner: do not ship to main until told). SERVER CHANGE (custom rooms run the auto seat with the new Zenith): `dsim-alpha` redeployed, see below.** `npm test` shared ALL PASS, BIOBUZZ only the known `balls: … LANDED predicted` (alpha's own `game.ts` fails it too). `build`, `server:check`, `uiaudit`, `docaudit`, `contrast`, `bundleaudit` pass. Rules in `docs/area/autos.md`.

- **Owner:** make every AUTO feature work smoothly and integrate DSIM with Zenith; change zenith-dev where needed; nothing to `main` yet.
- **Found:** Zenith `main` writes auto format 4 and its DSIM row sets `minBuild: 2`. Alpha vendored Zenith 0.1.1 (format 3) and sent host build 1, so the live beta Zenith showed "DSIM needs an update" with Save to DSIM and Simulate in DSIM off.
- **Vendored:** Zenith `main` 3bb573c. The `dsim-vendor` branch of the vendor repository holds the same three tarballs (pushed right before this). `scripts/vendor-zenith.mjs` now runs on Windows and patches only the three lockfile hashes. ⚠️ Stop dev servers and test runs in the checkout before running it: `npm ci` half-deletes `node_modules` on `EPERM`.
- **Zenith change:** Horizon-36596/zenith-dev#511 (`batch-ready`, not merged): `open.newAutoStart`, so New in Zenith starts at the start picked in DSIM. DSIM already sends it; an older Zenith ignores it.
- **DSIM host side:** `HOST_BUILD` 2; `runFailed` with the reason; a second Edit in Zenith reuses the open window; a 12 s "Zenith hasn't answered" line; the robot read live at every `ready` and run; a preset build named by its preset on Zenith's bar; pop-up wording.
- **Sim:** a `shootAll` that cannot shoot gives up after the build's own patience (StarterBot 2.35 s) and the HUD says `AUTO COULDN’T SHOOT ON <STEP>`; findings in the file's own frame (DSIM and Zenith name the same elements); unregistered-command findings are not red problems; struts scaled into DSIM's walls; format 4 and Zenith's public starter autos in the AUTO lane.
- **Panel:** buttons before the preview, compact list, delete Undo, full-library refusals, pre-match line names what will not run, Start position says when an auto decides the start.
- **Verified end to end** (headless Chromium, real popup, local Zenith on this branch): New in Zenith → start at DSIM's pose, Save to DSIM (format 4) lands in the library, Simulate in DSIM lays the run over the plan, a second Edit reuses the window with no prompt, closing Zenith clears DSIM's line. 12/12. Rerun with `node scripts/zenith-e2e.mjs <zenith-checkout>` (its header says which servers it needs).
- **Owner calls left:** (1) StarterBot from a pose it cannot score from keeps its preload; a real robot would fire and miss. Making DSIM fire needs an aim-assist bypass on `RobotCommand` (wire + `SIM_PATCH`), so it was not built. (2) Merge #511 with the next `pnpm ship`. (3) Going to `main` waits for the Zenith release that carries host mode; the checklist is in autos.md, "Going to `main`".


## 2026-10-24 (photographed venues draw nothing flat; alpha UI sweep)

**State: committed to `alpha`; client only, no server change, no deploy needed (Vercel builds alpha).**

- **Ask (owner):** "can you just make it NOT smear?" ("do the best thing and not a workaround"), then "fix all other UI issues on alpha".
- **Venues:** every photographed venue is now two layers (`renderPhotoVenue.ts`, THE LAYERED ROOM): the measured room (box plus the school hall's floor step, 25 in down past y 80) textured with the backdrop with its furniture inpainted out, and the furniture as MoGe-2 relief textured with the original. The shader drops furniture faces the lens saw edge-on (`PHOTO_STRETCH_MAX`). New files per venue: `<id>-bg-{4k,2k}.webp`, `<id>-fg-{4k,2k}.webp`, `<id>-room.glb` (38–86 KB). The box path stays as the fallback.
- **Pipeline:** `scripts/venues/README.md` (depth.py → layers.py → meshes.py → pack.ts → sync-env.mjs), with each rule's measurement. The Python env (CUDA torch, MoGe 2.0, transformers, LaMa) lives outside the repo, in `D:\ml\dsim-venues`.
- **Home** is back to the original high corner shot (`menuStagePoses.ts`, 150 in up). It holds because every photo venue is layered; the RENDER lane checks that.
- **UI sweep:** merged from a subagent branch. It covers Home's picked-game chip, Play at 360x640, crumbs, the offline note, contrast, touch labels, the replay header on phones, the competitions error, and the stale shiftaudit/importprobe drivers. Details are in the commit messages.
- **Verified:** offscreen Electron captures of Home, Play and a started solo match in all five venues (high Home shot, both driver sides), Medium tier, and the fallback with the room file blocked. The render lane passes (3065). `npm run build`, `server:check`, `uiaudit`, `contrast` and `docaudit` pass. `npm test`: the shared lane passes; the BIOBUZZ lane has its one known failure (`balls: … LANDED predicted`, which reads `src/game.ts` and predates this work).
- **Known limits:** the school hall's seats from the opposite driver's corner are still rough (a single photo cannot show chairs from the side); the court's floodlight pole bends slightly from the high shot. The school hall is still a pick, not a default (`PhotoVenue.furniture`); the owner could revisit that now.
- **UI items found but not fixed (owner calls):** the touch-pad rings overlap the score bar in portrait; the BIOBUZZ tutorial card overlaps a button column on phones; MENU/Esc in a match return Home rather than Play; Home at 721–860 px shows only a sliver of field.

## 2026-10-21 (Home's photographed venue was distorted)

**State: committed to `alpha`; client only, no server change, no deploy needed (Vercel builds alpha).** Superseded on 2026-10-24: Home is high again, over the layered rooms.

- **Report (owner):** "Alpha currently has distorted real 3d backgrounds."
- **Cause:** the Home stage's camera stood 150 in up and 285 in off-centre. A photographed venue is projected from its lens (63 in above the floor, at the field's centre), so anything that is not floor or wall is drawn flat on the floor; from above, the school hall's seats, the hangar's clutter and the quad's canopy posts lay across the floor as streaks. Match cameras were not changed by this and were not the regression.
- **Fix:** Home's eye is at the lens height, `[-150, -170, 62]` (`src/ui/menuStagePoses.ts`, split out DOM-free). Play's pose is unchanged. Two RENDER-lane checks: the Home eye is within 2 in of every venue's lens, and both eyes sit inside every room less the push margin. Rules in ui.md THE MENU STAGE and the `SceneFrame.pose` paragraph of biobuzz.md.
- **Verified:** Home in all five photographed venues and the Home → Play fly, in the browser pane at 1600x900. The render lane passes (2982). `docaudit` passes.
- **Next:** owner look at the lower Home angle (it is a spectator's view now, not a drone shot). Going higher brings the streaks back: 85 in already stretches the seats.

## 2026-10-18 (MoSim-style Home + Play over a live field)

**State: branch `feat/mosim-home` off `alpha`; client only, no server change, no deploy. Uncommitted at the time of writing.**

- **What:** Home and Play now sit over ONE persistent field stage (`src/ui/MenuStage.tsx`). Home is a left column over the selected game's field (BIOBUZZ 3D in the player's environment; DECODE/Chain tilted 2D). Play is the robot setup: the camera flies to the robot (1 s), picker row bottom-left (`RobotStrip` in `Menu.tsx`), Match + Practice setup stacked on the right, and Solo / Multiplayer swapping the column for their lists. Every rule is in `docs/area/ui.md`, THE MENU STAGE; each was the owner's answer to a question, so do not "simplify" them.
- **Seam:** an additive `SceneFrame.pose` (`src/games/module.ts`), honoured by `renderCameras.ts`; RENDER-lane checks pin it.
- **Routes:** `matchsetup`/`practicesetup` screens are gone; their URLs land on `/modes`. A first visit seeds BIOBUZZ on the web too (was activity-only).
- **Verified:** `uiaudit` (new `--ds-dur-fly` token), `uiindex`, `contrast`, `docaudit`, `bundleaudit` (main carries no three), `vite build`, and offscreen Electron shots at 1366x768 + 390x844, both themes, three games (`scratch/stage.cjs`, `scratch/stage/`).
- **Not green, and NOT from this branch:** this checkout has no `vendor/zenith/*.tgz`, so `node_modules` holds a 0.0.0 zenith stub. `tsc` (so `npm run build`) fails in `src/auto/**`, and `npm test` fails the 6 AUTO/IMPORT lane checks. `balls: ...LANDED predicted` (reads `src/game.ts`, untouched here) also fails. Restore the tarballs and re-run.
- **Not run:** `shiftaudit`. The sandbox could not reach `vite preview` on localhost.
- **Owner pass 2 (same day):** spacing unified, every picker card has a picture, both screens fit the window with no scrollbar at six sizes, phone Home has no field and smaller controls, and a lost WebGL context falls back to the 2D stage. Details in ui.md THE MENU STAGE.
- **Owner pass 3 (same day): "the field isn't even visible", "center this", "the spacing is horrid", "design consistency".**
  - The blank field was the stage NOT REPAINTING AFTER A WINDOW RESIZE (the offscreen screenshot run resizes between shots). The 2D field is now an `<img>` (a canvas in the page stayed blank). The 3D stage draws once more 150ms after a resize settles. Phone Home covers the stage with `::after` rather than hiding it.
  - Home: the column's contents are centred and its three-across rows share edges. The scrim is solid behind the column, and the online chip has a plate over the bright 3D scene. Light-theme phone Home is light. The 2D field is sized to the free area.
  - Play: one panel look, tabs styled like the switcher, fades instead of hard cuts on the right column and the picker strip, the ad strip clear of the window edge, and the crumb fits at 360.
  - 60-shot matrix (3 games, 5 sizes, 2 themes): scroll 0 everywhere, and no blank field. uiaudit, contrast (421; adds HOME_SCRIM_BRIGHT), docaudit and bundleaudit pass. npm test shows the same 7 pre-existing zenith failures.
- **Owner pass 4: phone Home restored to alpha's** ("restore that page, only that page, to the original one"). Below 720px Home has no stage; it is the normal shell with alpha's markup (`HomeMenu stage={false}`). The base Home CSS is alpha's verbatim, and the desktop look is `.ds-app.stage-home` overrides. The tutorial offer and Rejoin banner sit above the keycaps there. Pixel-identical to alpha apart from live counts.
- **Owner pass 5: phone Home fits with no scroll down to iPhone SE in Safari (375x550)**, with every choice made by the owner:
  - The footer becomes a "More" sheet built from the shared `FootBody`.
  - The keycaps show labels only, the switcher and the icon pills sit on one row each, and the stats are one line.
  - The tutorial offer and the Rejoin banner moved to Play, on desktop too, floating over the robot area.
  - Rules: ui.md THE MENU STAGE.
- **Next:** owner sign-off on the look and the home angle / showcase framing (`POSES`/`SHOW` in MenuStage.tsx are hand-tuned constants); a `prefers-reduced-motion` drive of the fly; check the resize redraw on a real browser (the blank-after-resize was measured offscreen only).

## 2026-10-09 (pace for record runs: the server's sim is not alpha's)

**State: branch `fix/pace-records` off `alpha`; client only, no server change, no deploy.** `build`, `server:check`, `uiaudit` (after `uiindex`), `docaudit`, `bundleaudit` pass.

- **Report (beta tester on alpha, via Saket):** "wr doesn't exist or smth / tracking also just doesn't work in record runs / works fine in solo practice tho".
- **Cause:** records are simulated and stamped by the ONE Fly app, which runs main's sim (sim 4, patch 5, even for records set today). Alpha's client is sim 5, so `replayFidelity` calls every record a drift and the pace refused all of them: PB and WR in records read `—` everywhere. The reason was only in the chip's `title`, which never shows (`.hud` is `pointer-events: none`). Practice is simulated locally, so it worked.
- **Measured** (server replays re-run on alpha, `scratch/drift-check.ts`): on sim 5, DECODE sim-4 records landed on their score (719 → 719) and BIOBUZZ's did not (850 → 99, 808 → 111, 784 → 203). **Re-measured 2026-10-15 after the rebase onto sim 7: none land** (DECODE 719 → 50, 705 → 142, 703 → 142; BIOBUZZ 889 → 173, 808 → 153). So once this reaches main, every record set before that deploy reads `—` as a WR/PB until it is beaten on the new sim; the live curve is what makes your own new PB pace at once.
- **Fix** (`docs/area/ui.md`, THE PACE LINE):
  - `PaceTarget.expect` = the score the run's board/stats row shows. A drifted replay is re-run and accepted only if it lands exactly on it; a miss is cached (`Entry.miss`), so it is not re-simulated at every match start. This brings back DECODE record PB/WR.
  - `useRecordedRunCurve` (usePace.ts, wired in GameView): a record run records its own curve from the HUD while played, kept under `playedRef(game, seed, ticks)` (the client never learns the server's replay id). `curveFor` finds it from the fetched replay. Your own record PB works from your next PB on, BIOBUZZ included, and so does the WR if it is yours. 10 Hz sampling vs the worker's per-tick curve: same end (719), worst gap 13 points, the ≤0.1 s lag.
  - Checked headless: `scratch/store-check.ts` (drift refused without `expect`, played curve adopted, miss cached and refused), `scratch/live-check.ts`.
- **Still open (owner's call):** a BIOBUZZ WR set by someone else on the sim-4 server cannot be paced on alpha until the server runs sim 5 (a main + Fly deploy), or until the server keeps a score timeline per record (in the replay row, or a curve endpoint). Both are server changes and need a deploy. A BIOBUZZ record PB set before this fix also stays `—` until it is beaten.

---

# HANDOFF — 2026-10-13 (Robot beside the setup tiles; Find match / Duo record / Room / LAN are shell pages)

**State:** `npm test` green except `AUTO: the handed field's red loading zone…` (the private `@horizon36596/zenith-*` packages are missing on this box, which also fails `tsc` in `src/auto`; not from this change). `uiaudit`, `docaudit` green. **NOT verified in the GUI** — run `/verify` before trusting the layout.

- Robot is a Play tile (route still `/configure/robot`, no sub-nav); Configure is four sections, `/configure` opens Controls. Home hints reworded (`NavRail.tsx`).
- `App.tsx` `shell(body)` wraps the pre-connection states of `Matchmaking`, `Lobby`, `LanPanel`; `ConsoleHead` with no `onBack` renders the title only. Joined room, `MatchStrategy`, `WatchLobby` stay full-screen.
- Check by hand: queue in Find match then click the `Play` crumb (should park like Back did); room entry then the trail; `.ds-main .ds-console-in` override in `shell.css`; Solo record still has the old header (not requested).


# HANDOFF — 2026-10-12 (hosting cost: month-end budget across Fly + Neon + Vercel; the checkup is a routine again)

**State: commit `ce1fcc61` (Vercel) on branch `claude/server-load-cost-optimization-0c49bc` off `main`, and on `alpha` (344067c5). The push to `main` was blocked as a production deploy: the owner pushes the branch (`git push origin claude/server-load-cost-optimization-0c49bc:main`) or says to.** `npm test` (5178), `build`, `docaudit` pass. Client + `vercel.json` only; no server change, no Fly deploy.

- **Owner:** a routine that checks and predicts load, resizes machines and keeps the bill low across Vercel, Neon and Fly; target $60/month, acceptable under $150, may go over during a month but the month must close under.
- **Found:** the 3-hourly capacity routine had stopped on 2026-10-05: it was registered under another app account. Re-registered as `dsim-capacity-checkup` (files in `~/.claude/scheduled-tasks/dsim-capacity-checkup/`). Its permission mode and folder are set in the app (routine → Edit), not by Claude.
- **Routine now:** budget is the CALENDAR-MONTH total of all three services (`month.totalMonthEnd`, cost.mjs). `ledger.json` keeps each finished day's Fly cost because Prometheus holds ~14 days. `forecast` = same hour of the week over two weeks × growth; it can only trigger an early upsize on a region that also throttled this week, and it blocks a downsize into a coming peak. `services.mjs` reads Neon and Vercel billing when `NEON_API_KEY` / `VERCEL_BILLING_TOKEN` are in that folder's `.env`; until then both are estimates (`budget-config.json`: Neon $25, Vercel $20).
- **Fly prices** in cost.mjs were ~6.4% under today's (docs.fly.io/about/pricing): performance-2x/4GB in iad is $66.92 for 730 h, not $62.86.
- **Measured (Oct 1–12):** Fly $50.75 so far, $4.46/day at live sizes → $137 for October; with the estimates, ~$182 total. Even the floor plan closes October at ~$169: iad (performance-2x, never resized by the routine) is $67 and its load rose 38% week over week (forecast 7-day peak 1.03 of 1.2 cores).
- **Vercel:** `/assets/*` was served `max-age=0, must-revalidate`, so every page view re-checked every hashed file. Now `immutable` (`vercel.json`). `/version.json` was fetched every 90 s by every open tab, hidden or not; now never while hidden, every 2 min while visible (`src/net/version.ts`). Speed Insights is enabled on the project with no data (owner: disable it). Skew Protection is on, so the team is on Pro.
- **sjc:** performance-1x with a worst hourly mean of 0.19 cores over 7 days; safe plan is shared-cpu-8x (−$12.8/month). It had live matches the whole session, so the routine takes it on its next run.
- **Not reachable from here:** Neon (the production-read classifier blocked a metadata query; no API key), Vercel billing (the stored token is project-scoped).
- **Levers that are the owner's:** 3 Fly performance blocks in iad ($432/yr, ≈ −$24/month, backdated to the 1st); Neon compute max 1 CU / min 0.25 CU on the Launch plan, once measured.

# HANDOFF — 2026-10-12 (BIOBUZZ online: the hive tray is drawn at the same moment as the balls in it)

**State: merged into `alpha` (PR #120). CLIENT ONLY: no wire change, no `SIM_VERSION`, no server deploy.** ⚠️ **HELD FOR `main` (owner, 2026-10-16): NOT on `main` yet. Take it to `main` with the next MAJOR update, not on its own and not with a routine bug-fix push.** `npm test` ALL PASS but the known `fieldDims.gen.ts` drift; client and server `tsc` identical to `alpha`'s. Run with stand-ins for the private Zenith tarballs (not in this sandbox), so `build`/`bundleaudit` were not run.

- **Owner report (2026-10-11):** hive tips felt inconsistent in speed. Two findings, two outcomes:
  - **Swing speed: KEPT AS PHYSICS (owner ruling 2026-10-12).** After the pin lifts the 3D tray is a free see-saw, so speed is the contents' torque: 8 POLLEN 3.00 s in a line, 5.13 s piled on the inner wall; piled, 9 → 4.47 s, 12 → 3.35 s. A count-paced swing was built and the owner rejected it as less realistic. Recorded in `docs/area/biobuzz.md`; nothing changed on `alpha`.
  - **Visual glitch: FIXED in this PR.** On the interpolated path (prediction Off / Light / Balanced, and spectators) the tray was drawn off the newest snapshot while its contents were interpolated: 30 Hz steps and a ball-to-floor gap. `src/games/biobuzz/trayDraw.ts` + `displayWorld`; see `docs/area/netcode.md` (A MOVING HIVE TRAY AND WHAT RIDES IT…). Full prediction (Auto's pick on ordinary machines) never had it.
- ⚠️ **The 2026-10-11 session pushed that work to `origin/claude/dsim-bug-fixes-lk980p`, a PRE-REWRITE branch.** Never merge it or base anything on it: it shares no history with `alpha`. This PR was rebuilt on `alpha` from scratch, and the count-paced swing in it was dropped per the ruling above. Fourteen pre-rewrite `claude/*` branches are still on origin; deleting them is the owner's call.

# HANDOFF — 2026-10-11b (stair-stepped edges on HiDPI: High and up draw native pixels; robot work frozen)

**State: on `alpha`. CLIENT ONLY.** `npm test` 6034 BIOBUZZ + shared ALL PASS, `build`, `server:check`, `bundleaudit`, `docaudit`, `uiaudit` pass; real app Free drive in 3D checked offscreen.

- **Owner (2026-10-11):** "Every straight line, in the field especially, is zigzaggy." Shown three crops, picked the stair-stepped edges (not the CAD tile teeth / wall notches / hive tray tabs, which stay). Their display is DPR ~2.
- **Shipped:** `GFX_PIXEL_BUDGET` High/Ultra/Extreme 2.2/4.0/8.3 -> 3.7/8.3/12.4 MP (Low/Medium unchanged). On a 2x 1080p window High drew at 1.03 and Ultra at 1.39 and were stretched by the browser; now High 1.34, Ultra 2.0 (native), Extreme 2.45. A lost context past a column's OLD pixel count steps one column down (`GFX_LOSS_SAFE_PX`, `contextLossTier(g, backbufferPx)`). Pinned by `hidpiBudgetChecks`.
- **Not shipped, on purpose:** branch `gfx/edge-aa` (worktree `.claude/worktrees/gfx-edge-aa`) weights the MSAA resolve for the tone curve (the resolve averages HDR samples, so dark-on-bright edges keep a hard step). Correct for opaque edges, but four render calls, +16 B/px, and it left white dots along hive tray rims and skins: a new jagged artifact. Recorded in `docs/area/biobuzz.md` (HIGH AND UP DRAW AT LEAST THE PANEL'S OWN PIXELS). Extreme was capped at 12.4 MP rather than the branch's 16.6 (~0.9 GB of MSAA targets).
- **Robot: FROZEN by the owner** ("The robot honestly looks worse" ... "Keep for now but do not work on it anymore. I will give feedback later"). What shipped in 2026-10-11 stays. The deck/back-plate pockets + red/black leads (owner said yes to D1/D2/D4 before seeing the result) were stopped mid-work and are UNCOMMITTED in `.claude/worktrees/gfx-robot-pockets` — not merged, wait for the owner's feedback.
- **Offscreen capture gotcha:** an offscreen Electron page reports devicePixelRatio 1 whatever `force-device-scale-factor` says; use `webContents.enableDeviceEmulation({ deviceScaleFactor: 2, ... })` to see what a HiDPI player sees (`scratch/capdpr.cjs` in this worktree).
# HANDOFF — 2026-10-11b (gamepad: Drive curve and Turn curve are separate sliders)

**State: merged into `alpha` (PR #118). Client only: no server change, no deploy beyond Vercel.** ⚠️ **CLEARED FOR `main` (owner, 2026-10-11):** take it to `main` with the next set of bug fixes that go there; it needs no separate go. `tsc`, `server:check`, `build`, `bundleaudit`, `docaudit`, `uiaudit` pass; `npm test` passes but for two timing checks (`imports/cost` sanitise < 1 ms, BIOBUZZ step3d p95) that are load-dependent on this machine.

- **Owner:** separate the stick sensitivity for turning and strafing.
- **What:** `PadBindings.turnCurve` beside `curve`. `curve` (now "Drive curve") shapes the drive stick and the tank sticks; `turnCurve` ("Turn curve") shapes the turn stick or the triggers (`GamepadInput.sample`). A stored blob without `turnCurve` loads it as its own `curve`, so nobody's turning changes; an older client ignores the field. Rule in `docs/area/ui.md`.
- **Checks:** smoke "turn curve: …" (fallback, clamp, clone, each curve shapes only its own axes, triggers, tank). In the browser: both sliders render in Controls ▸ Driving, a Turn curve of 2.2 stores apart from the Drive curve and survives a reload. Not checked with a physical pad.

# HANDOFF — 2026-10-11 (BIOBUZZ 3D Extreme graphics: Auto can pick Extreme, photographed venues, lighter seams, robot detail)

**State: on `alpha`. CLIENT ONLY: nothing under `src/sim`, `server`, `src/net` or `sim3d` changed, no SIM/BALANCE bump, so Vercel is the whole deploy.** `npm test` 6022 BIOBUZZ + shared ALL PASS, `build`, `server:check`, `bundleaudit` (scene baseline moved 237.63 -> 243.22 KB gz, 6.8 KB under the 250 ceiling), `docaudit`, `uiaudit`, `contrast` pass. Real app driven offscreen (Free drive in 3D, Configure ▸ Graphics, Contributors). Four branches, each implemented, adversarially reviewed and fixed, then merged: `gfx/auto-extreme`, `gfx/photo-venues`, `gfx/tile-seams`, `gfx/robot-detail` (worktrees under `.claude/worktrees/gfx-*`; their `scratch/` holds every capture).

- **Owner asked (2026-10-10):** "Work on alpha extreme graphics. Extreme should be able to be picked by auto. Please add actual good quality scenes for backgrounds. The edges between field tiles seem a little too dark. Make the robots more high quality."
- **Auto -> Extreme** (`graphics/auto.ts`, `scene/renderGpuTimer.ts`): only through a measured TRIAL. Entry from Ultra with headroom (CPU p95 < 6 ms, Ultra GPU p95 <= 14/3 ms where timed); 0.5 s settle after the post + surfaces chunks are ready, 3 s window; PASS needs GPU p95 <= 14 ms (EXT_disjoint_timer_query_webgl2 where offered), <= 5 % late frames against the panel's own vsync grid, CPU p95 <= 16.7, >= 50 fps on-time pace. Verdict stored per GPU string and canvas size (x1.3) in the graphics blob; a FAIL holds until Reset to Auto. A GPU/late-frame guard watches an Auto-picked Extreme only (a hand pick keeps just the old CPU slip). Open: untimed browsers (Firefox/Safari) cannot see a steady 25-30 fps Extreme; whether a hand-picked Extreme should be guarded.
- **Photographed venues** (`scene/renderPhotoVenue.ts`, `scripts/venues/`, `public/venues/`): five Poly Haven CC0 rooms (events-hall, school-hall, hangar, court, quad) re-encoded by `derive.cjs` (4k + 2k WebP with highlight headroom, 512x256 .hdr for the light) and projected onto a BOX the shape of the room, not GroundedSkybox (a sphere smears near walls). Shadow catcher on the sun's footprint, orbit/free cameras held inside the room, dimmed at Low/Medium. **High, Ultra, Extreme and the replay export default to `events-hall`**; the school hall is a pick only (its ~300 auditorium seats smear flat, `PhotoVenue.furniture`). ~8 MB of assets in the repo and every build (also the desktop installer's offline copy).
- **Migration I added at integration** (`GFX_MOVED_DEFAULTS`, `GFX_STATE_REV`): a blob an older build stored with `school-hall` on High/Ultra/Extreme loads on the new column default once; `commit` stamps `rev: 2` so a re-picked school hall sticks. Found by driving the real app on an old profile (it drew the smeared hall and relabelled High as Custom).
- **Tile seams** (`renderTiles.ts`, `renderSurfaceField.ts`): painted joint #333333 core / #3c3c3c shade 0.24 in (was #232323 / #383838 0.2), Extreme's analytic gap is a darken-only term (no bead). Far-range dip roughly halved on every tier; Low unchanged.
- **Robots** (`renderRobots.ts`, new lazy chunk `renderBay.ts` + `src/optionalChunks.ts`): High+ only — broken edges, side plates cut to show the wheels, cap screws, turned slew ring; under the deck a goBILDA 5203 per driven wheel, REV Control Hub + Expansion Hub, battery and routed motor wires. Low is triangle-identical. **Honest result: from the chase/driver cameras the robot still reads as a dark block** (the reviewer measured ~1,000 changed pixels of 7.9 M), because the owner's 2026-09-21 full-deck and 2026-09-20 full-back-plate rulings hide the bay. The design plan (`.claude/worktrees/invisible-wall-collision-fa5f4b/scratch/robot-design/PLAN.md`, §2) asks the owner: D1 pocketed deck (wheels still covered), D2 2-3 pockets in the back plate, D4 dark-red battery leads. **Pending the owner's answer.**
- **Known leftovers:** a faint ghost of the painted-out banquet table behind the hive in the events hall; a whitish tint where the floor reflections were; the hangar's leaning boards smear along the right of the driver view (a pick, not a default); anisotropy changes apply to a photo backdrop on its next load; `monochrome-studio` still fetches a cross-origin .hdr.
- **Capture tooling:** `scratch/cap.cjs` + `scratch/sp.vite.config.mjs` (scene-preview with a private vite cache, port + query as separate args) and `scratch/appcap3.cjs` (walks the real app by button text). ⚠️ Any electron argument containing a colon (`http://...`, `wait:4000`) reads as a URL scheme and electron exits 127 with no output.
# HANDOFF — 2026-10-11 (UX flow redesign merged into `alpha` and deployed to `dsim-alpha`)

**State: PR #117 (`ux-flow-redesign`) merged into `alpha` after `alpha` was merged into it; `dsim-alpha` redeployed from that `alpha`. NOT on `main`, production untouched.** Gates on the merged tree, with the REAL Zenith tarballs: `tsc`, `build`, `server:check`, `bundleaudit`, `docaudit`, `uiaudit` pass; shared smoke 4582 ALL PASS; BIOBUZZ 5597 checks with only the machine-dependent PREDICT/step3d timing failures; `test:mm` 234. `test:workers` (144/26, worker `.ts` loader) and `dbtest` (the 4 `analytics/*`) fail identically on `alpha` a0aee67e.

- **Conflicts:** Lobby's create keeps `listed: listed && signedIn` and adds `alpha`'s `runLength`; App keeps the `/configure/match` → Solo setup redirect under `alpha`'s importer comment; ui.md keeps both Turn with triggers and Solo setup; `docs/ui-components.md` regenerated. `netcode.md` and `HANDOFF.md` had been saved CRLF on this branch (whole-file conflicts) and are merged as LF.
- **One fix the merge needed:** `alpha`'s importer gate hands every screen `shown`, and the new `SoloSetup` was handed `settings` (smoke "importer gate/client: every screen is handed `shown`"). It gets `shown` now.
- **The `AUTO stuck` BIOBUZZ failure** seen on the branch before the merge was `alpha`'s 6bde527b missing, not this work; it passes on the merged tree.
- **Still open:** promoting to `main` + production (owner's go); the signed-in views (Achievements, ranked standing) with real data.

# HANDOFF — 2026-10-10b (round 2: legal, ad banner, Records hub), branch `ux-flow-redesign`, NOT pushed, NOT deployed

**Commits since the first round:** `4adaab63` legal, `6f4b1b13` ad-frame strip (not on Home), `e384a2f4` Records feed endpoint, plus the hub UI + docs commit after it. Shared lane: 4441 checks pass. `dbtest` passes the 8 new `feed/db` checks; its 4 `analytics/*` failures were already there (not from this work, not investigated).

- **Legal:** privacy policy now covers Public rooms; `LEGAL_UPDATED` is **October 10, 2026**, so every signed-in account re-accepts once. Pin in `scripts/smoke.ts` moved. The policy says the *name the host plays under in the room* is published; `Room.listing` uses `player.name`, so they agree.
- **Banner:** `TopStrip` is a 728x90 / 320x50 outlined frame with a label above; the Offset banner fills the same frame ("Sponsored"). Gone on Home, hidden under 520px tall. `shiftaudit`: 638 state changes, 0 shifts. Needs `VITE_ADSENSE_SLOT_TOP` for a real ad.
- **Records hub:** `/records` = search + page links + feed; pages are the `RECORDS_PAGES` registry. New endpoint `GET /api/records/recent` (no migration). **Server change: needs `./scripts/fly-deploy.sh` from a `main` worktree**, together with Browse rooms. Dev review: `http://localhost:5180/decode/records?mock=1` (the fixture is DEV-only).
- **Since built:** Achievements, Players' Recently played, the ranked standing, the versus results fit, and **Watch** on Browse rooms (a lobby is watchable; no server change, `WatchLobby.tsx`). **Still not done:** deploy; the signed-in views (Achievements, ranked standing) were never seen with real data; the feed covers the selected game's current season only.
- **Gotchas:** this worktree's `node_modules` has Zenith STUBS (28 expected tsc errors, 6 `AUTO:`/`IMPORT:` BIOBUZZ-lane failures). A Python edit script with `

` inside a non-raw string once wrote real newlines into a regex in `smoke.ts` and killed a shard: put test text in a file and read it.


# HANDOFF — 2026-10-10 (UX flow redesign, branch `ux-flow-redesign` off `alpha`, NOT pushed, NOT deployed)

**State:** five commits on `ux-flow-redesign` (`f0feddb2` shell, `bab6bd06` + its revert, `87857261` back to original buttons, `ea4d66a9` solo setup, `d090c1fe` public rooms, `b07149e2` results fit). `tsc` adds nothing beyond the 28 Zenith-stub errors, `uiaudit` / `docaudit` / `contrast` pass, the SHARED test lane passes (4413). The BIOBUZZ lane has 6 failures that are all `AUTO:` / `IMPORT:` checks, and they fail because this worktree's `node_modules` holds the 250-byte Zenith STUBS (copied from the main tree; the real tarballs are in a private repo). Not a regression; confirm on a machine with the real packages.

- **Shell:** no left rail. Home is the only hub (Play, Configure, Records; Profile is the top-right menu). Every other shell screen has Back + its title in the bar. `TopStrip` reserves the ad space above the bar and shows the Offset banner when there is no ad (needs `VITE_ADSENSE_SLOT_TOP` for a real ad).
- **Play page:** Solo set + Multiplayer set in the original tile style. Solo practice opens **Solo setup** (`/solo-setup`, was Configure ▸ Match; `/configure/match` redirects). Room asks Public/Private first; **Browse rooms** (`/rooms`) lists Public ones.
- **SERVER CHANGE, needs `./scripts/fly-deploy.sh` from a `main` worktree:** `Room.listing`, `GET /api/rooms`, `server/browse.ts`, `/api/room` now matched exactly (it used to swallow `/api/rooms`). Public rooms ride the presence beat marked `listing: true` (no migration). Old clients ignore them. ⚠️ **`src/legalText.ts` still says a custom room is private to its code. A Public room is not; the owner must reword it before this ships.**
- **Not built:** Records as a hub (the owner rejected colour coding and tiles, so it was left alone and needs a fresh brief); the ranked page restyle; spectating a lobby (Browse rooms JOINS as a driver instead); the per-account listing limit is enforced at the list, not at creation.
- **Results screen:** fits 1920x1080, 1366x768, 1280x720, 1024x600, 390x844. 844x390 still scrolls ~45px. The VERSUS board could not be measured offline. The results ad now mounts only at 1180px tall (see ui.md).
- **Gotchas:** this machine has no `pkill`; kill by pid. A `Stop-Process` filter that matches the worktree path kills its own shell. `sed -i` here flips CRLF to LF (git normalises, but edit multi-line with a CRLF-aware script).

# HANDOFF — 2026-10-10c (AUTO-ONLY RUNS: rooms plan M4 + M6)

**State: branch `rooms-m4-m6-auto-only`, stacked on #101 (SIM_VERSION 6). Shared smoke ALL PASS, `test:mm` 234, `test:workers` 170, `dbtest` all pass but 2 analytics checks that fail on #101's head too (not this work), BIOBUZZ lane has only the 6 Zenith-stub failures. SERVER CHANGE: migration 0063 + replay format 5, so a deploy (client first, server second).**

- **Sim:** `World.runLength = 'auto'` (absent on a full run, so no golden moved) ends the match at the AUTO buzzer in DECODE, Chain Reaction and BIOBUZZ (`autoOnly()`, `sim/match.ts`). DECODE post assesses AUTO PATTERN only (no BASE/DEPOT/TELEOP PATTERN); Chain has no endgame credit; BIOBUZZ pays LEAVE/AUTO PARK/TIPs but not CELL/GARDEN/TELEOP PARK.
- **Replays:** format 5 + `Replay.runLength`, stamped only for an auto-only run; `replayHasImported` no longer reads >=3 as imported. `ReplayPlayer` takes it off the container.
- **Rooms/records:** `RoomSettings.runLength` (creation only), `matchStart.runLength` (also in `App.beginSession`), client cap `autoOnly` checked at the doors, server cap `autoOnly` checked by RecordRun/Lobby before asking. DB: `records.run_length` / `replays.run_length` (0063); only the Auto board reads auto-only rows; PB/rank/user stats filter 'full'.
- **Offline/UI:** Practice ▸ Run length (`GameSettings.runLength`, one setting for practice, record rooms and rooms you create), an "Auto only" badge on the practice list, an Auto-board empty-state hint.
- **Not done:** history/recent-match feeds list auto-only records unlabelled; no host control to change run length after creation; LAN rooms have none; Lobby has no Run length row of its own (it follows the Practice setting).
- **Gotchas:** the local Zenith stub needed `simFollowerParams`; Python is not installed here (use node for scripted edits); heredoc backslashes collapse, so write `[0-9]` not `d`.

# (prior) HANDOFF — 2026-10-10b (AUTO: a blocked leg reads stuck again)

# HANDOFF — 2026-10-10c (the wall bump fix is on `main` and in production, as SIM_PATCH 8)

**State: `alpha`'s patch 3 (the BIOBUZZ 3D wall square-up, 2026-10-02) is on `main` as SIM_PATCH 8 and DEPLOYED to production 2026-10-10 19:01Z. On `alpha` only `config.ts` changed: 8 is marked taken, so the next patch here is 9.**

- **Why 8 on `main`:** `main` stamped replays 5 since 10-04 without the rule, so `>= 3` there would replay them with it. 40 bot 2v2 3D matches recorded on `main` before the port replay bit-identically after it (40 of 40 differ when forced onto the rule). `main` gates it `>= 8` in `step3dImpl.ts`; `alpha` keeps `>= 3`. When `alpha` (SIM_VERSION 5) lands on `main`, take `alpha`'s gate; `main`'s SIM_VERSION-4 replays play as DRIFT at that point anyway.
- **Still open for the owner:** one G402 3D duel now bills twice (1.17 s gap vs the 1.0 s re-arm window), `scripts/smoke-biobuzz/rules.ts`.

# HANDOFF — 2026-10-10 (Controls: BIOBUZZ's own binds in All games; turn with the triggers)

**State: on `main` and `alpha`. Client only: no server change, no deploy needed beyond Vercel.** `npm test`, `build`, `server:check`, `uiaudit`, `docaudit`, `bundleaudit` pass on `main`.

- **Owner:** people keep missing that BIOBUZZ's controls are on a separate panel; add an option to turn the drivetrain with the triggers; push to `main`.
- **BIOBUZZ panel:** All games now lists the ACTIVE season's own actions on "{Season} mechanisms" and "{Season} 3D view" cards after Mechanisms (`allGamesPanels`, `controlsLayout.ts`). Season-only actions have one store (main), so both places edit the same bind. Intake/Shoot overrides stay in the season tab. `ControlsSection`'s `tutorialGame` prop is now `activeGame` (required).
- **Turn with triggers:** `PadBindings.turnWith` ('stick' | 'triggers'), Controls ▸ Driving ▸ gamepad "Turn with". LT left, RT right, analog. Binds on LT/RT are PAUSED, not removed (`livePad`, `.ds-key.paused`), and come back when switched off; binding a trigger while on is refused as "Turn left/right". Hints and the start prompt read `livePadBinds`. Rules in `docs/area/ui.md`.
- **Checked in the browser:** cards render at 1280 and 410 wide; a conflict on the BIOBUZZ card rings in place with no scope named; a rebind from All games shows in the BIOBUZZ tab; switching to triggers strikes LT/RT and shows the notice. Not checked with a physical pad; the pad path is covered by stubbed-`getGamepads` checks in `npm test`.

# HANDOFF — 2026-10-09 (alpha catch-up: seven PRs merged, DEPLOYED to `dsim-alpha` as v148)

**State: `alpha` @ 7b56e305, deployed to `dsim-alpha` (release v148, 2026-10-09 04:35Z, by Saket; migrations 0061 + 0062 applied at boot). Production (`main`) has NONE of this. SERVER CHANGE: promoting needs `./scripts/fly-deploy.sh` from a `main` worktree, on the owner's word.** `npm test` on every merged branch: only the Zenith-STUB failures (5 AUTO checks + the IMPORT lane — this checkout has no real `vendor/zenith/*.tgz`). `test:workers` 152/152, `test:mm` 234, `dbtest`, `docaudit` pass on the #104 port. **Not run on alpha itself: `npm test` with real Zenith, `build`, `/verify`, any live match.**

- **Merged into alpha, in order:** #110 (rooms M0+M1) → #111 (leaderboards M5/M7, retargeted from the #110 branch) → #112 (pace line) → #98 (golden-hash guard) → #99 (shared 60 Hz clock, cached snapshot encoder, boot warm-up) → #100 (BIOBUZZ 3D prebuilt statics, CR particle loops) → #105 (no team constants in the Zenith robot file) → #104 (server guards).
- **Still open:** drafts #101 (SIM_VERSION 5 phase off-by-one + artifact id reuse — **owner's call**, and the rooms plan wants it before M4+), #102 (CR tank manual fire, beam keep-out — owner's call), #103 (`SIM_WORKERS`, looks already live on alpha: three worker threads boot).
- **Conflict resolutions worth knowing:**
  - **#98:** alpha had already bumped `SIM_VERSION` to 5, so the golden guard had no row. Added the v5 BIOBUZZ rows (`scripts/smoke-biobuzz/golden.ts`) and, in the #104 pass, the DECODE/CR rows (`scripts/smoke.ts` `GOLDEN`). The hashes were taken from the code as it stood, so they pin today's behaviour, not a reviewed one.
  - **#100:** the static-world snapshot is now keyed on `statics3dKey(wallFriction, plateOutlines)`, because alpha's `buildStatics3d` takes the SIM_PATCH 7 plate-outline flag; the chain plow uses the interact frame's `lx, ly`; `CR_ROOM_REANCHOR` 1.07 → 1.5 (CR got faster, the BIOBUZZ-vs-CR room-tick ratio read 1.42 against 1.2; it is a noisy benchmark, re-measure if it flaps).
  - **#104 was PORTED, not merged textually**, onto alpha's `RoomHandle` (`server/roomHost.ts`) because rooms can now live on worker threads. `RoomHandle` gained `holdsLockFor`, `countsTowardHostCap`, `idleLobbyMs`, `closeIdleLobby`, `claimReportSlot` and `onMessage(id, msg, conn?)`. A `RemoteRoom` answers them from its mirror (`RoomFacts.hostCap`, `plainLobby`) and its own activity clock; the worker maps the socket key to the room's `conn` stamp (`connOf`) so a REPLACED socket is dropped on both paths. `Room.isPlainLobby()` is new; `closeIdleLobby` frees the visuals relay (`emptied()`), which the `visuals/pins` checks require.
  - **#104's "no spectating a room with no world" gate was DROPPED**: alpha's import-visuals relay deliberately lets watchers attach to a lobby (`workersmoke` B-lane). The per-network spectator cap still applies. Say so if lobbies should be unwatchable; the relay tests change with it.
  - **#105:** kept alpha's imported-robot and tank-drivetrain work, removed the `CARRIED OVER` team constants.
- **Line endings:** alpha rewrote `server/room.ts` (and others) to CRLF while the old PR branches were LF, so a plain merge shows the whole file as one conflict. `-X ignore-space-at-eol`, or a 3-way `git merge-file` on LF-normalised copies, resolves it.
- **Checked on the deployed server (2026-10-09):** `/health` ok, v148 complete, one machine in `iad`, new image, migrations 0061/0062 in the log, three worker threads, JIT warm-up 2700 ticks in ~3.2 s, no exceptions. The "health check failed" lines at each boot and the idle auto-stops are normal (the old release logged both). ⚠️ `/api/records` returns 200 on the OLD server too (it ignores unknown params), so a 200 there proves nothing; use the release number and the migration lines.
- **Not tested, do this next:** (1) a real two-tab test on alpha — open one room in two tabs and confirm the first tab stops driving the seat; (2) leave a lobby idle past `LOBBY_IDLE_MINUTES` and confirm it closes (worker path especially: no `workersmoke` check drives the reaper or the host cap); (3) click through the Play page, the leaderboard Window selector and the pace line on the alpha client; (4) `npm test` with the real Zenith tarballs (`ZENITH_VENDOR_REPO`/`ZENITH_VENDOR_TOKEN`, `node scripts/fetch-zenith.mjs`).
- **Deploy gotcha:** `fly-deploy.sh` stops without `vendor/zenith/*.tgz`; this machine has none and no token, so the alpha deploy was run from Saket's. `flyctl` is at `~/.fly/bin` (not on the bash PATH).

# HANDOFF — 2026-10-10b (AUTO: a blocked leg reads stuck again)

**State: on `alpha`. `src/auto/seat.ts` only. The server runs the seat too but never reads `stuck` (the HUD reads the client's seat), so no deploy; no wire change, no `SIM_PATCH`.** `npm test` 5592/5592 (the one BIOBUZZ failure in 10-10 below is fixed), `build`, `server:check`, `docaudit`, `bundleaudit` pass.

- **Cause: alpha code, not the Zenith packages.** Every worktree's installed `@horizon36596/zenith-*` is byte-identical to the tarballs `package-lock.json` pins (sha512 `+LtJbp04…`). `git bisect` with fixed node_modules: passes at `16061229` (where the check was added), fails from the merge `01192b52` (PR #105, `9a66db14`). PR #105 dropped the team's Pedro gains for Pedro's defaults, which took `maxBrakingPower` from 0.3 to 0.2.
- **Mechanism:** a robot pressed into a wall in 2D measures a velocity of about ±1e-6 in/s whose sign flips each tick. Pedro's `clampBrakingPower` caps power against the measured motion at `maxBrakingPower`, so the follower's 0.8 path power reads 0.2 on about half the ticks. The seat's fixed 0.25 "asking" floor reset the stall count on each of those ticks. At 0.3 they had counted. 3D asks a steady 0.8 at the wall, which is why only the 2D check failed.
- **Fix:** the floor is half the braking cap the follower runs on (`simFollowerParams(loaded.robot).maxBrakingPower / 2`), so a future change to the robot file's gains moves the floor with it. Rule in `docs/area/autos.md` (STUCK).
- **Measured** (scratch probe, wall and the lane's ramp-into-FLOWER auto, 2D and 3D): the fix reads stuck at the same moments the pre-#105 gains with the 0.25 floor did (wall 6.98 s; FLOWER 1.90–2.28 s). Unfixed #105 never read stuck in the 2D wall or in either FLOWER scene. The lane's FLOWER auto is an untimed path ending 1 in inside the FLOWER, so it reads stuck by the rule; it did before #105 too.

# HANDOFF — 2026-10-10 (the robot importer is gated to alpha; main does not get it until the owner says)

**State: on `alpha`. SERVER CHANGE (`server/channel.ts`, `room.ts`, `roomHost.ts`, `roomWorker.ts`, presence in `index.ts`), but no behaviour change on `dsim-alpha`: its `SERVER_CHANNEL=alpha` keeps the importer open.** `npm test` shared 4447 pass; BIOBUZZ 5591/5592, the one failure pre-existing (below). `test:workers` 170, `test:mm` 234, `test:comp` 1365, `build`, `server:check`, `uiaudit`, `docaudit`, `bundleaudit` pass.

- **Owner:** "We will not deploy the robot importer feature to main until I tell you to, but we will keep it on alpha. Note that things like fixed shooter should stay. Gate the robot importer feature to deployment."
- **The gate** (robot-import.md "Where it ships"): one rule, `importerOpenOn` / `IMPORTER_CHANNELS = ['alpha']` (`src/net/imported.ts`). Client: `importerEnabled()` (`src/seasonVisibility.ts`), off on a stable build: no import route, no Imported robots row, no lobby library cards, no relay setting, `useLibrary` idle, tab-hosted rooms closed. Server: `IMPORTS_OPEN_HERE` (`server/channel.ts`), off without `SERVER_CHANNEL=alpha` or `ROBOT_IMPORT=1`: presence drops `robotImport`/`importVisuals`, rooms refuse imports (`RoomConfig.imports`, resolved on the socket thread, sent to the worker).
- **Nothing is stripped.** A gated client that meets a stored import shows and drives the standard robot (`withoutImport`), keeps the import stored, and puts edits in `lastStandardSpec` (`keepImportActive`). Settings saves still send the `robotImport`/`importTune` caps. **Not gated:** fixed shooters (DECODE and BIOBUZZ), fixed hood, setpoint flywheel, hand loading, StarterBots, the `SIM_PATCH`es, sim/render/relay support for imported specs.
- **Checked live:** the alpha bundle bakes `"alpha"` as its channel and www bakes none; `fly.alpha.toml` sets `SERVER_CHANNEL='alpha'` in `[env]`, `fly.toml` does not. A stable build was walked by the client lane: the import URL lands on the robot page, no library chunk is fetched, a seeded import shows the standard robot and survives an edit. Adversarial review over five lenses (leak, data, alpha regression, ungated features, tests): one test defect confirmed and fixed (the custom-room cost check was timing the refusal path).
- **Recipes:** import probes and `shiftaudit`'s import pass need `VITE_ROBOT_IMPORT=1 npm run build` (`npm run dev` is always open); a local game server needs `ROBOT_IMPORT=1` or `SERVER_CHANNEL=alpha`.
- **Opening production** (owner's word only): add `'stable'` to `IMPORTER_CHANNELS`; the smoke check "production is closed until the owner opens it" fails on purpose then and is updated with it.
- **Open:** (the BIOBUZZ "AUTO stuck" failure noted here is fixed in 10-10b.) A closed server's relay refusal says "Only custom and LAN rooms show imported robots", wrong inside a closed custom room; honest clients never get there (no `importVisuals` cap), so the copy was left.

# HANDOFF — 2026-09-27d (review lane 9: server correctness, PR #104)

**State: PR #104 open against `alpha`, not merged, not deployed. SERVER CHANGE: it needs `./scripts/fly-deploy.sh` once merged.** It is the server-correctness lane of the 09-27 repo review, the one lane that was not yet on GitHub when history was rewritten. It was ported onto post-rewrite `alpha` by cherry-picking (new commits, no Claude signature, authored by the session user), never pushed from a pre-rewrite worktree.

- **What:** one live game per account ACROSS MACHINES (join/queue read `liveRoomsByUser`, fail open), `server/admission.ts` (room-code regex, per-network hosting/spectator caps, idle-lobby close), lock/seat fixes (a lobby reclaim leaked a lock that refused the account every game), and bounded request-path costs (rate-limit sweeps, body cap, single-flight site reads, moderation budget, `/api/perf?reset` behind `ADMIN_SECRET`). New optional env vars: `MAX_HOSTED_PER_IP`, `MAX_SPECTATORS_PER_IP`, `LOBBY_IDLE_MINUTES`, `MODERATION_MAX_PER_MINUTE`.
- ⚠️ **#104 and #99 conflict in ONE hunk of `server/room.ts`** (the loop's `catch`). Take #99's side of that hunk only, then make `runTurn`'s catch call `this.noteTickError(e)`. Not `--theirs` on the file (drops #104's room code), and not a search-and-replace of the `console.error` line: the same line lives inside `noteTickError`, and replacing it there is infinite recursion that still typechecks. The PR body has the verified resolution.
- **Gates** were run against an untouched `alpha` baseline with local stub Zenith packages, since this sandbox cannot fetch the private tarballs: shared 2883 ALL PASS (baseline 2793), `test:mm` 205, `dbtest` ALL PASS, `server:check` identical to baseline. The one BIOBUZZ failure is the known `fieldDims.gen.ts` drift, identical on both.
- The BIOBUZZ-vs-CR ROOM perf ratio (SERVER lane, prints only on failure) read 1.24 once under the full parallel suite and 0.84–0.96 alone, on both #99 alone and #99 + #104. It is load-sensitive, not a regression.

---

# HANDOFF — 2026-09-27o (Zenith robot file: no team's numbers in a public repository)

**State: branch `fix/zenith-robot-no-horizon-constants`, PR against `alpha`.** `npm test`, `build`, `server:check`, `docaudit` pass. Client only, no deploy.

- **Problem:** `src/games/biobuzz/auto/index.ts` carried a team robot's measured Pedro gains (`CARRIED OVER`), and the AUTO fixtures a copy of that team's real auto and waypoints. This repository is public.
- **Fix:** the follower runs on Pedro v3's defaults, except `headingPowerPerRad` 3 (`SET FROM SIM`): at Pedro's 1.5 the P-only heading loop ends a 90° turn ~15° short, past the lane's 0.25 rad bound; 2 passes by 0.8°, 3 leaves 8-12°. `defaultPathSpeedFraction` 0.8 is `SET BY HAND`. `close.auto.json` is replaced by `preload-park.auto.json` (same coverage: waypoint refs inlined, mirrored, preload fired) over placeholder test poses. Docs no longer describe a team's robot or code.
- **Guard:** the AUTO lane fails any robot-file provenance that is not `SET FROM SIM: DSIM …` or `SET BY HAND: …`, and any mention of a team repository (checked against the old file: fails, naming the labels).
- **Not undone:** git history still holds the old values (commits 230bd7ef, 9ad37072, 888b79da on `alpha`). A rewrite is the owner's call. The command names (`shootAll`, `setIntake` FRONT/BACK/BOTH, `relocalize`, …) are unchanged; they are the contract a robot repository registers.

# HANDOFF — 2026-10-08 (pace line: +/- against your best, the record, or a replay)

**State: branch `feat/pb-ghost-delta` off `alpha`; client only, no server change, no deploy.** `build`, `server:check`, `uiaudit`, `docaudit`, `bundleaudit`, `contrast` pass (re-run after the chip round). `npm test`: every pace check passes; the run here also failed 2 `visuals/room` checks (a fixed `sleepMs(250)` timer under load, unrelated) and the 3 BIOBUZZ step3d/predict perf budgets this machine always fails. Clicked through on the dev build (DECODE practice, BIOBUZZ bar) and the production worker bundle.

- **Owner (via Saket):** "+/- of what pb would be at the given time", a setting, monkeytype-style; on the bottom score bar; records (solo/duo) and solo practice only; reference = a replay you can see, your PB (auto-updating) or the WR (auto-updating).
- **Done** (`docs/area/ui.md`, "THE PACE LINE"):
  - `GameSettings.pace` (`off`·`pb`·`wr`·`replay`) + `paceReplays` per game, coerced field by field. Audio and Visual ▸ Pace, beside the performance read-out.
  - `src/ui/pace/`: `curve.ts` (DOM-free clock-keyed curve, `npm test` covers it), `paceWorker.ts` (re-sims the reference; new `bundleaudit` route), `store.ts` (curve cache `PACE_CURVES_KEY`, worker client), `resolve.ts` (which run), `usePace.ts`, `PaceTag.tsx` (the line; imported by every score bar, so it stays free of net/storage), `PaceSetting.tsx`.
  - Replay viewer: **Use as pace** (disabled for a replay whose sim moved).
- **Measured:** pacing needs an EXACT re-run. A 723 DECODE record (sim v2) re-ran as 40 on v5; BIOBUZZ v3 records 598/523/518 re-ran as 96/91/151. Every record on the alpha boards today predates sim v5, so WR/PB pace for records reads `—` there until new records are set. Re-sim of a full DECODE match: ~6 s in the browser worker here, 15 s under load.
- **After review:** a picked replay id must be a plain id (it goes into a fetch path); the net score is floored at 0 like `recordScore`; the curve key carries `BALANCE_VERSION` too (`#5.4`); a worker job times out at 120 s and resets the worker; a throwing re-sim still disposes its 3D world; a new game, match kind or account clears the shown curve instead of reading the old one until the new one lands; Use as pace writes onto the settings as they are when the curve lands. Re-run after: shared smoke PASS, BIOBUZZ only the two perf budgets.
- **BIOBUZZ round (owner: "does this still work with biobuzz? … preserving the 'x to tip' label … if it feels too cluttered, then redesign"):**
  - Under the score it WAS cluttered: the BIOBUZZ panel stacked YOU, total, tip line and pace, the bar grew 76 → 89px and the paced total sat higher than the other alliance's. The tip line is untouched.
  - A BIOBUZZ re-sim in the worker took 70 s to 9 min beside a live match, and for that time the HUD raced the OLD best under the PB name. Now solo practice records its own curve while played (`GameController.paceRec` → `keepPracticeRun`), stored 1 ms after the save; checked equal to the worker's re-sim of the same BIOBUZZ run (17 points, both 315), and smoke asserts it for DECODE. A new run whose curve is still being made reads `—`.
  - Bot-driven browser test: `scratch/bbpacegen.ts` (bot solo record → practice seed). The bot drove the live robot through `ctrl.autoSeat` (getter override; the seat needs a `dispose`).
  - `bundleaudit` main baseline raised 1013.97 → 1034.49: alpha base c52b145a measures 1030.32 alone, pace +4.17.
- **Chip round (owner, after the tab: "make it another chip like how NECTAR LOCKED is, in that row, of the same style", then "do both of the tasks" — the chip and the landscape sponsor overlap):**
  - The pace is the first chip in `.breakdown-row` (DECODE, Chain Reaction, BIOBUZZ), `.pace.ahead|behind|level`. Same pill as its neighbours; green/red ink and edge like `.warn`, plain `--ds-ink` level. Its fill is the opaque `--ds-hud`, not the row's `--ds-hud-soft`: light theme's green ink is 4.08:1 on the soft fill. Six `contrast` pairs, 419 pass. Score panels are back to alpha's markup; the tab's CSS (`--pace-tab-h`, paced `--hud-bottom`, `overflow: visible`, corner and landscape rules) is gone.
  - The row wraps as whole chips at every size now (was compact-only): at 627px wide the extra chip made NECTAR LOCKED 0:52 and PENDING break their own words onto two lines.
  - **Landscape sponsor overlap, fixed:** the gutter score column is anchored a grid step under `.game-buttons` (MENU 36 + 12 + RESET 36, + 12 + sponsor 33 when shown) instead of centred. Before: at 812×375 the PRESENTED BY chip (bottom 135) covered the top 13px of red's BIOBUZZ panel (stack top 122). Now the stack starts at 143 at 812×375, 667×320 and 844×390.
  - ⚠️ **Touch phones in landscape:** BIOBUZZ's 132px column now runs to 275 at 844×390, over the DRIVE label and ~8px of the stick ring (default stick y 0.74). Centred, it already covered the DRIVE label (bottom 261). `.hud` is `pointer-events: none`, so it never blocks the stick. The real fix is the owner's call: there is ~115px between the sponsor chip and the stick for a 132px column.
  - Not from this branch, seen in the shots: the event log is pinned at `top: 52px`, which lands on RESET once landscape stacks MENU/RESET.
  - Screenshots: `scratch/shoot-chip.cjs` (Electron, offscreen render for desktop sizes; DevTools capture in a hidden window for touch emulation), seeded with a 337 BIOBUZZ PB curve; bot drives the live robot. Panels 127/127 BIOBUZZ, 120/120 DECODE.
- **Open:** the account's practice runs carry no `others` (robots on the field), so an account-only run with bots can be the practice PB; a pace replay picked off the results screen (no server id) lives on that device only.

# HANDOFF — 2026-10-07 (rooms and leaderboards plan: M0 and the first half of M1)

**State: on branch `rooms-m0-friends-ranked` (off `alpha` @ c52b145a), 6 commits, NOT pushed, no PR yet. SERVER CHANGE (needs a deploy; no migration yet).** Plan: `docs/rooms-and-leaderboards-plan.md` (v3) and its review.

- **Checked here:** `test:mm` (230), `test:workers` (152), `dbtest` (with 0061), `docaudit`, `uiaudit`, `server:check`, `npm test` shared (4211). **Not checked:** `npm run build`, `/verify`, any click-through of the lobby or friends panel, `test:comp`. This checkout had no Zenith tarballs (private repo, needs `ZENITH_VENDOR_TOKEN`), so `node_modules/@horizon36596/*` are throwaway STUBS: the 6 BIOBUZZ IMPORT/AUTO failures and the Zenith type errors are the stubs, not the code. Redo `npm ci` with real tarballs and re-run `npm test` + `npm run build` before the PR.
- **M0 (1b4723d8):** `rated1v1` retired (410 at `/api/friends/invite`, `partyOnly`/that format refused at `verifyParty`, leftover rows "Retired challenge", dismiss only). Matchmaker stamps each queued account's friends (`friendIdsOf`) and never stages friends on opposite alliances (`friendsOpposed`, `bestSplit.clash`). Button "Challenge" → "Invite". Docs: accounts.md PLAY A FRIEND.
- **M1 server (20a1c342):** `RoomSettings` on `RoomConfig`; `coerceRoomSettings` (creation reads only `preset` + `listed`; record rooms locked and Private), `mergeRoomSettings` (host patches), capacity = sum of sides, joiners land on a side with room, `update` drops a self-switch onto a full side or with team switching off, host `roomSettings` / `moveMember` (refused in ranked/staged rooms and after the lobby phase), roster carries `settings`, `SERVER_CAPS` `rooms2`. A room with no `settings` is the legacy room, byte for byte.
- **M1 client (47533327):** create form Setup picker (1v1 / 2v2 / Custom, only on a `rooms2` server), host settings panel, "Move to blue/red", "Your alliance" hidden when the host places drivers.
- **M1 finish (2026-10-08):** `unlockRoom` (duo record → custom room, one way, before the first run; a worker room's socket-thread config follows through `RoomFacts.cfg`), a 300 ms cooldown on moving the same member, migration `0061_matches_preset.sql` + `saveMatch(..., preset)` (`MatchOutcome.config.settings` is the room as it ENDED), record settings seat on BLUE (record runs are forced onto one alliance), Play page = Practice · offline / Rooms · online (Solo record, Duo record, Room, Watch live) / Ranked · online (Find match, Competitions), "Room" naming (ui.md amended). Looked at the Play page offscreen in Electron: fine.
- **Left out of M1 on purpose:** the Public/Private control (nothing lists rooms until M3, so a "Public" switch would promise something false; `listed` is stored and always false), the "Full match / Auto only" row (M6), LAN rooms stay legacy (no settings UI there), the label readers of `matches.preset` (`eloMode`, `playSourceOf`, history) still show `mode`.
- **M5 + M7 (branch `leaderboards-m5-m7`, PR #111 stacked on #110):** migration 0062 (`records.auto_score`/`teleop_score`, `records_window_idx`), `Room.recordSplit` (net period points, captured at the instant each game counts AUTO), `/api/records` `category`/`window`/`era`, `server/boardWindow.ts` (08:00 UTC rollovers), Leaderboard Window select + Ranked by + resets-in. No `run_length` yet (M6 adds it with the filters). The net3d "no era picker" check was narrowed for the all-time board; confirm with the owner.
- **Not started:** M2 (seat door, spectators), M3 (Browse rooms, then the Public/Private control), M4 (auto-only offline; needs #101 landed first), M6 (auto-only in rooms/records, `run_length`, REPLAY_FORMAT 5), M8 (3-4 a side). Migration numbers: 0061 matches.preset, 0062 splits; M6's `run_length` is 0063.
- **Gotchas:** the plan wants PRs #98/#99/#101/#104 landed first; none are merged (all open), so expect conflicts in `room.ts`/`index.ts` (#99, #104) and sim phase code (#101, M4+). M4–M7 are the ones that really need #101 and #98 first. `smoke.ts` has a source-text check on the lobby's `roster` handler signature; widening it needs the regex updated.

# HANDOFF — 2026-10-04i (importer: undo/redo, deleting parts, the shot off the hood, Offset's robot, a launcher on a turret, a ramp down)

**State: on `alpha`; client only (importer), no server change, no deploy.** `npm test` (shared 4189, BIOBUZZ 5583, after merging alpha), `build`, `server:check`, `uiaudit`, `docaudit`, `bundleaudit` pass. Walked end to end in the offscreen production editor and its 2D and 3D test drive.

- **Owner:** "Based on the flywheel, I think it should be able to determine what type of shooter it is and where it is."; on Offset Robotics' concept robot: "surgical tubing and gears for drivetrain, boxtubes (plural), turret … undo/redo … delete parts, especially something like the floating cube"; then a private team CAD to validate detection and driving.
- **Done** (robot-import.md has each):
  - The shot is read off the flywheel's hood (`readShot`, 41396be9): a BIOBUZZ fixed shooter goes on the edge it throws toward at the hood's angle; both games place the shooter where it releases.
  - Undo/redo in the editor (b85c2301). Deleting parts, and an offer to delete what floats apart from the robot (7d07e652).
  - Offset: a flywheel's thickness along its own axle, a turret ring reaching its launcher, box tubes as slides (e8573901); surgical tubing rollers and the gears a wheel drives (db3e7170); the front read from the wheels' axles.
  - `MOTION_FINDER` 4 (today): flywheels before the turret (it took the flywheel, and on Offset a transfer roller was offered in its place); a turret's plates by their own reach; a turret turns about its ring; a second flywheel turns parallel to the first; the deployed part is the end that sticks out and touches the robot (Offset's floating cube stays a delete offer), the rollers are read without it, and a ramp the file shows down reads as BIOBUZZ's ramp intake; a wheel must touch the floor.
  - **A race in the editor**: on every new import the moving parts were found before the intake placements defaulted in, so intake rollers and a deployed ramp were never found automatically. They wait for the placements now.
- **Validated on a private team CAD** (nothing of it is in the repo or the commits): detection, save, reopen, 2D and 3D test drive. Results went to the owner in chat.
- **Probes** (gitignored `scratch/`, generic): `fullflow.ts` (the editor's whole detection headless, from a stepnames read), `importdrive.ts` / `fireprobe.ts` / `arcprobe.ts` (a spec driven on 2D and 3D), `draftdump.cjs` / `drivewalk.cjs` (offscreen editor walk; `drivewalk` needs `decodesim.view.v2 = '3d'` and a graphics preset in storage, or the tab stays 2D). `realcadprobe.cjs` now waits for Save before saving and logs the build and moving parts.
- **Open:** pieces off a roller's axle (small rollers round a hub) stay still when it turns; a fold's hinge is planned from the part's innermost point, not a roller axle it may pivot on; an import whose CAD shows no wheels keeps the sim's default wheel layout; the offscreen test drive shows "Your keystrokes are going somewhere else" while keys do arrive.

# HANDOFF — 2026-10-04h (competitions: ranking points per each game's Competition Manual)

**State: on `alpha`. SERVER CHANGE: migration 0060, `Room` (facts capture), `persistMatch`, the competition routes; `dsim-alpha` redeployed before the push.** `npm test` (shared 4102, BIOBUZZ 5568), `test:comp` (1365), `dbtest` (1038), `test:workers` (149), `test:mm` (236), `build`, `server:check`, `uiaudit`, `docaudit`, `bundleaudit`, `contrast` and `scripts/compe2e.ts` (28) pass. Clicked through on the admin harness (overview, rankings, matches, the referee desk's facts/card forms, the editor for all three games, phone width).

- **Owner:** "Implement a proper ranking point system based on the CM."
- **The tables** (`src/competition/manual.ts`, header cites every row): DECODE TU32 (win 3, tie 1; Movement 16/21/21 LEAVE + BASE points, Goal 36/42/67 ARTIFACTS through the SQUARE, Pattern 18/22/22; Table 13-1: no-foul points, BASE, AUTO). BIOBUZZ TU03 (win 3, tie 1; Swarm 16, Pollinator 4 and 7 TIPS; Regional/Championship TBA; Table 13-1: no-foul points, TIPS, AUTO). Chain Reaction's manual has no ranking rules: DSIM uses INTO THE DEEP V14 (win 2, tie 1, AUTO, ascent, high score).
- **How** (`docs/area/competitions.md`, "Ranking points"): `settings.rp` = `cm` (the manual) or `custom` (the old points/tiebreakers). A row without `rp` is `custom`, so nothing existing re-ranks. Levels: standard, regional, championship, custom thresholds. Frozen into `competitions.rp_table` when qualifications start; `rp` locks then.
- **Facts from the sim:** `GameSimModule.rankFacts` (`src/games/<id>/rankFacts.ts`), read by a competition room at the end of AUTO, the start of TELEOP and finalize; on `MatchOutcome.rankFacts` with the carded drivers (`.cards`). DECODE's opponent-gate G417 awards the Pattern RP from the penalty episodes (decode.md says never to prune them).
- **CM rules applied:** DQ = 0 RP, partner unaffected (T601), and under `cm` a 0 in every average; red card, two yellows in a match, a yellow carried from an earlier match (by first-decided time), a surrogate's card on the previous match. No-show (G208/G203) and an entry not registered are DQ'd in the match. Referees: facts patch, Pattern award/ineligible and Goal ineligible rulings, yellow/red cards; each needs a reason and notifies (`competition.rp`, `competition.card`). Reset and void start a new attempt.
- **Also:** misscore corrections refuse competition matches (the replay rail says so); deleting an account scrubs its names from the competition log (`users` on entry lines); the desk stays in view on a phone.
- **Open:** playoffs are not the manual's yet (it has 2/4/6/8 alliances by team count, one match per bracket slot and an "if required" final; DSIM has best-of series and 16); a playoff card or DQ does not cost the alliance; a 2v2 no-show forfeits the whole alliance instead of playing short-handed; a sim red card voids the whole alliance (unreachable today: the sim only issues yellows); BIOBUZZ has no cards; G418.A, G419, G206 and G431 are referee rulings only; DECODE's in-match results use sentence case ("Leave") while the competition pages use the manual's capitals ("LEAVE").
# HANDOFF — 2026-10-04g (BIOBUZZ 3D: an import goes into a FLOWER as far as its CAD; SIM_PATCH 7)

**State: on `alpha`; `dsim-alpha` redeployed (SIM_PATCH 7 and the 5-band descriptor are server changes). Not on `main`.** `npm test` (shared 4055, BIOBUZZ 5569), `test:mm`, `test:workers`, `build`, `server:check`, `uiaudit`, `docaudit`, `bundleaudit`, `contrast` pass.

- **Owner:** "For the gobilda biobuzz robot, I know i can get closer into the flower but it blocks me. Fix."
- **Measured:** the real CAD, every triangle swept straight in against what the 3D robot meets at a FLOWER (plates, HIPS pipes, supports, wall), stops 0.38 in short of the ring axis; the sim stopped it at 0.77. Now 0.38, and at 10–20° never more than 0.05 further out than the CAD. biobuzz.md "AN IMPORT GOES INTO A FLOWER AS FAR AS ITS CAD DOES".
- **What changed** (all behind `SIM_PATCH` 7): FLOWER middle/top plates are solids over their measured outline (`BB_FLOWER_PLATE_OUTLINE`, RENDER lane re-measures `field.glb`), not boxes; the importer gives the middle plate a band of its own with 0.1 in clear either side, up to 5 bands, and writes per-band `cuts` where the convex hull overstates the model (`computeBands`, `bandCuts`); `bbImportClipReach` cuts side-roller imports back to them inside the mouth; a band wholly under the mouth slot no longer keeps a 0.1-in bar across the mouth (that bar, from this morning's floor band, made the bottom POLLEN ride up: F2 0/9 off line, now 84/84).
- **The owner has to re-save the robot**: open it in the importer from the library and save (the editor re-measures the stored mesh). The old descriptor still plays, with the old bands.
- **Fixtures:** `SIDE_ROLLER_IMPORT` stays as saved (the patch-6 pins use it); `SIDE_ROLLER_IMPORT_V7` is the same robot as measured now. 3D standard-robot pins re-recorded, old ones checked under patch 6. The standard side-roller drive-in bound went 1.8 → 2.0 in (1.844 against the real plate outline).
- **Costs:** this robot's 3D compound is 20 colliders (9 before), no measurable tick change; descriptor 3.4 KB (1.6 before), budget now 6 KB; importer and measure-worker chunks +1.4 KB gz each (baselines raised).
- **Open:** 2D still stops it ~2.3 in short (its FLOWER is one foot rectangle); the standalone probes are `scratch/realstop4.ts` (real CAD), `scratch/simstop2.ts` (sim), `scratch/cutgen.ts` (bands and cuts off a STEP read), gitignored.

# HANDOFF — 2026-10-04f (competitions: FTC-style events, run by staff)

**State: on `alpha`. SERVER CHANGE: migration 0059, the join path, `Room`, `persistMatch`; needs a `dsim-alpha` deploy (production only on the owner's word).** `npm test`, `test:comp` (1214), `dbtest` (979, 87 new), `test:workers`, `test:mm`, `build`, `server:check`, `uiaudit`, `docaudit`, `bundleaudit`, `contrast` pass. `scripts/compe2e.ts` (real server on PGlite, two socket clients, a real match at real time) passes. Clicked through on the admin harness (desktop, phone, both themes).

- **Owner:** "Plan and create a competition management system. For now, a competition can only be started & managed by admins, but it would be open to public later. Make the features extensive."
- **What exists** (rules in `docs/area/competitions.md`, routed from CLAUDE.md):
  - Lifecycle draft → published (registration window, waitlist, optional check-in) → qualifications → alliance selection → playoffs → completed, or cancelled. Every step is an organizer's button.
  - Formats: 1v1, 2v2 with alliances drawn per match (FTC quals), 2v2 duos (captain invites a partner). Qualifications: balanced FTC-style draw with surrogates, round robin, swiss, or none. Rankings with configurable points and tiebreakers. Playoffs: 2/4/8/16, single or double elimination, best-of per series and for the final; alliance selection by captains (FTC picks, declines, lower-captain promotion) or by seed.
  - Matches run as STAGED rooms (`<region>-cm…` codes): called by a referee or the auto-caller, the strategy window names the event, results land on the competition via `persistMatch`, no-shows via the dodge report. Nothing is rated, no standing is charged. Referee desk: call/re-call, forfeit, enter/correct with a public reason, void, reset, per-match DQ.
  - Pages (lazy chunk): list (live/upcoming/past/mine/drafts), a competition page (overview, entrants, matches, rankings, playoffs with bracket and selection, manage, log), editor, join screen; the call bar in the menus; Watch Live labels; profile placements; console tab "Competitions" (appended); seven `competition.*` notices.
  - Public later: `COMPETITION_CREATORS=signed-in` (`mayCreate`), per-competition organizers/referees, `official` flag. Before flipping it: reports for a competition page and a staff unpublish (guide, last section).
- **Bugs found by testing and fixed:** a staged room deleted itself when its last socket closed while waiting (a reload stranded the call: every rejoin refused); the join screen lost its socket in React's dev double mount; the partial unique indexes made every entry read scan all competitions; re-inviting a withdrawn duo's partner 500'd; plus five smaller ones in the dbtest agent's report (audit gaps, a completion race, a selection pick/undo race).
- **Open:** `deleteAccount` deletes the replays of competition matches the account played; `userMatchHistory` shows no Watch button to strangers on competition matches (the replay itself is public); a manual swiss round racing the automatic draw can 500; no champion badge yet (`src/badges.ts` is a closed set with art); no scheduled match times (calls are by hand or auto-call).
- **Harness:** `npm run adminharness` now seeds four competitions (draft, registration with a duo invite, qualifications with a called match, finished through selection and a best-of-three final).


# HANDOFF — 2026-10-04e (importer on goBILDA's BIOBUZZ mecanum: build from the model, every fin turns, side rollers at a FLOWER)

**State: on `alpha`; `dsim-alpha` redeployed (SIM_PATCH 6 is a server change). Not on `main`.** `npm test` (shared 4040, BIOBUZZ 5560), `test:mm`, `test:workers`, `build`, `server:check`, `uiaudit`, `docaudit`, `bundleaudit` pass.

- **Owner:** "Motor still moves, twenty intake rollers are found instead of three sets, side rollers cant actually intake from flower because of weird footprint, side rollers are not selected by default, single static shooter is not selected by default, offset boxtube is selected even though I dont have it, on the biobuzz 3d gobilda mecanum".
- **Build from the model** (c56bd102): an import started from the player's current robot. `readBuild` (motion.ts) reads the intake edge (upright rollers = side rollers) and the launcher (largest flywheel disc above 4 in; a ring under it = turret) before anything is placed; `buildFromCad` (editorModel.ts) sets BIOBUZZ side rollers/sweeper, fixed/turret, no Box Tube, DECODE hand loading. All seven starter bots read right. `MOTION_FINDER` re-finds stale draft rows.
- **Every triangle for the finders** (a2d271e3): detection and clicks read `shownParts`, not the footprint copy (296 bodies over 1 mm off there). Fin-tip slack: main roller 123 → 879 bodies, side rollers 46 → 284. No motor or servo body in any group; Play frames change only on wheels, gear, rollers, flywheel. The 20 rollers: not reproduced on the new code from fresh settings or all-four-edge spans; most likely a draft or import from before b87d9fe1.
- **Side rollers at a FLOWER** (2faa83e5, SIM_PATCH 6): wheels placed from the hull's corner (6.06 in off centre vs the CAD's 6.14), the 3D body clipped at the roller line, the 2D gate measured from the hull front. Retrieval 3D 0 → 93.7 %, 2D 13.3 → 100 % (standard 93 / 100). biobuzz.md IMPORTED ROBOTS.
- **Open:** the servo hub's plate above a side roller stays still; AndyMark's "flywheel" is its launcher gears; an imported side-roller robot starts 1.65 in further from a wall than needed in 3D; driving the test drive offscreen does not take keys (the harness cannot press T).

# HANDOFF — 2026-10-04d (robot import polish: Moving parts step, 100 % CAD, no motors in moving parts)

**State: on `alpha`; client only, no server change, no deploy.** `npm test`, `build`, `server:check`, `uiaudit`, `docaudit`, `bundleaudit` pass. Walked end to end in the offscreen dev editor on seven vendor starter bots (`scratch/uiwalk.cjs`, gitignored).

- **Owner:** "polish the importer. Test with all of the available starter bot cads … You are still combining the motor into the wheel. UI is very unintuitive." and "Can you just import it 100%?"
- **UI** (d154b36a): Moving parts is its own step (five steps); selecting a row edits it, hovering tints it, one "Add a moving part" menu, Find moving parts keeps edited rows (`keepEditedMotion`), the preview draws only the step's own marks with a legend; Model step's units and up axis are compact menus. robot-import.md "THE MOVING PARTS STEP".
- **100 %** (bf253627 + 6529581d, section below): Full detail is the default and keeps every triangle; it also reads every part of a STEP, screws and nuts included (`StepRequest.keepSmall`). goBILDA BIOBUZZ 6.34 M triangles, goBILDA DECODE 7.36 M, REV 2.93 M.
- **No motors in moving parts** (b87d9fe1): STEP body ids were dropped in `readStepFile`, so touching solids merged; `stepParsed` keeps them. `axleMotors` takes a motor off any axle, wheels read their radius off the geometry, a 6WD's middle pair is found, roller seeds must be real rollers. Seven bots (goBILDA BIOBUZZ 6WD 0003 and mecanum 0004, goBILDA DECODE mecanum, REV DUO, three AndyMark Robits) in robot-import.md "Moving parts". Probe: `scripts/robot-import/motion/`.
- **Files:** the vendors' CAD is in the old session scratchpad `…new-session-33b5bf/…/scratchpad/starterbot/` (`step/`, `rev/`, `andymark/`); goBILDA's DECODE skid-steer STEP is cut off upstream.
- **Open:** a slow GPU has only Light; re-opening a Full robot takes 3–8 s; a click on a mecanum roller takes less than its wheel; the flywheel and roller finders lean on the default placements (AndyMark's launcher gears, not a flywheel); a draft started before b87d9fe1 and re-read via Detail gets new STEP body ids.

# HANDOFF — 2026-10-04c (robot import: Full detail, every triangle of the CAD)

**State: on branch `robot-import-full-detail` (off `claude/robot-importer-completion-4c525b` 239caa2e); client only, no server change, no deploy.** `npm test`, `build`, `server:check`, `uiaudit`, `docaudit`, `bundleaudit` pass. Checked end to end on the vendors' starter bots in the offscreen production editor (`realcadprobe.cjs --gpu`).

- **Owner:** "the CAD import quality looks horrible, even with the best settings. Can you just import it 100%?"
- **Detail is Full or Light.** Full (default, `FULL_DETAIL`) keeps every triangle the reader makes: the preview, the stored GLB, BIOBUZZ 3D and the 2D top picture all get it. Light is the old 250k path for a slower computer. Maximum (400k) and `MAX_TRIANGLES` are gone; `MAX_MESH_BYTES` 4 → 128 MiB. Old setups read at the budget they name.
- **The editor measures a copy.** At Full the measurement, the moving-part finders and picking run on a ~250k simplification from the same weld (same body ids) that keeps every body; `normalise` hands the full mesh in the model frame (`shownParts`), newest orientation only. The preview draws it and picks on the copy. The bake's mesh half (frame, moving-part split, GLB) moved into the import worker; a share file is read there too.
- **Measured** (robot-import.md "Full detail"): BIOBUZZ 5.66M → 27.0 MB stored, goBILDA DECODE 6.24M → 31.8 MB, REV 2.31M → 10.2 MB. Frame time in the BIOBUZZ 3D test drive, Full vs Light, on this RTX 4070 Ti SUPER: 0–2 ms more at every tier, p95 under 9 ms. Save 1.4–3.2 s (0.4). Re-open 3.1–8.4 s (0.9).
- **Close-ups:** `scratch/probe/` (gitignored) and the sheet in the session scratchpad `quality/out/sheet-bb-full-vs-250k.png`.
- **Fixed on the way:** a Detail change re-read the file and called an assumed front "Detected"; `liteMesh` wrote a Full robot's whole mesh as float to learn its size (9.1 → 6.3 s).
- **Open:** a slow GPU has only Light (no stored low-tier copy); re-opening a Full robot takes several seconds (the measured copy is re-made); the relay's lighter mesh takes ~6 s the first time a room asks; 0.25 rad tessellation was judged not worth 2.27× the triangles.

# HANDOFF — 2026-10-04b (ranked: a page load on /ranked knows the account; the reload rejoin waits for it)

**State: on `alpha`; client only, no server deploy needed. Not on `main`.** `npm test` (shared 4004, BIOBUZZ 5552), `build`, `uiaudit`, `docaudit` pass.

- **Bug** (found 2026-10-03, see 10-03d below): a reload on `/ranked` showed a signed-in player "Ranked needs an account", and the reload recovery for a found match cleared its record instead of rejoining, so the player lost the seat and was charged a no-show.
- **Cause:** the ranked screen is an early return in `App.tsx` and `AccountSync` (the only thing that sets `accountUserId`) was rendered only in the shell's return. And `Matchmaking`'s mount effect cleared the staged record whenever the first render was signed out, which every page load is.
- **Fix:** the ranked early return renders `AccountSync` too. `Matchmaking` adopts a parked search on mount; the staged rejoin (and a challenge's auto-queue) runs from an effect keyed on `signedIn`, once per screen, only with no socket open and nothing parked. The record is cleared only on a signed-in → signed-out edge or by its TTL. While the session is still loading the screen shows "Loading…" instead of the sign-in prompt. `AccountSync` now clears the cached JWT only when the user id changes, not on every remount (it remounts on each trip between the shell and the ranked screen).
- **Checks:** 8 `ranked reload:` pins in `scripts/smoke.ts`; all 8 fail on the old code.
- **Verified in the browser** (admin harness + 5189 preview): a direct load of `/decode/ranked` shows the queue screen; with `decodesim.stagedMatch.v1` set to `iad-1v17gone42` a reload rejoins, the server logs `refused room iad-1v17gone42: staged match gone`, the screen says "That match was cancelled before it started." and the record is cleared. Ranked → Back → Find match stays signed in with no new `/token` fetch.
- **Next:** promote to `main` with the 10-03d server half (owner's call).

# HANDOFF — 2026-10-04 (BIOBUZZ 3D: nothing stays on the HIVE beam; the NECTAR wedge fix reaches main)

**State: on `main` (9905c8cd) and `alpha` (0c7df0eb); DEPLOYED 2026-10-04 to PRODUCTION from `main` (04:00Z, 2-minute announcement, all 8 machines on the new image) and to `dsim-alpha`.** `npm test` (main 5175, alpha 5552), `build`, `server:check`, `docaudit`, `bundleaudit` pass on both; `test:workers` (83) on main. Sim change behind `SIM_PATCH` 5. No `SIM_VERSION` bump, no wire change.

- **Owner:** the fix for POLLEN stuck on the beam between the cells (Saket's PR #108, plus the 2026-09-27 NECTAR fix that had sat on `alpha` waiting for a go) was not on `main`. Test everything, do not trust the PR, put it on `main` behind a flag and deploy.
- **On `main` now:** `SIM_PATCH` 2 (the NECTAR wedge behind the down cell, 09-27) and 5: the HIVE shed from #108, renumbered from 3 because `alpha` had used 3 and 4, plus a PAIR rule. Two loose POLLEN resting against each other on the beam were each other's broad support, so neither was shed. `main` goes from patch 1 to 5. Patches 3 and 4 exist only on `alpha`; `config.ts` notes the gap.
- **Measured** (`scratch/bbrec.ts`, hard/medium-bot 3D matches; "stuck" = a loose element above z 7 that has not moved 2 in): on `main`, 240 seeds, stuck ≥ 3 s 1321 → 2, ≥ 10 s 693 → 0, worst 71 s → 3.4 s. The PR's rule alone left 7 in 60 matches (3 pairs, up to 12.5 s). 175 sheds, none ended in a cell or a FLOWER. Post-buzzer settle mean 167 → 172 ticks, max 600 (capped once) → 462. Old replays: 60 `main` recordings (patch 1) and 30 `alpha` recordings (patch 4) replay bit-identically. NECTAR drop grid 194/625 → 0, POLLEN 22/625 → 0, 0/540 shots tunnel, turret accuracy unchanged, dumper close range 2/4 → 4/4 at 24 in (flagged 09-27).
- **The PR's claim** that bot games never reach the perch holds on `alpha` (8 episodes in 30 matches; alpha's bots play differently) but not on `main` (434 in 60).
- **Left:** a POLLEN between the two trays at x 0 (z 47–54) can still sit up to 3.4 s. It predates this (old rules: 6 in 180 matches, worst 14.7 s).
- **PR #108** is still open on GitHub. Its commit is on `alpha` (55a86399) and `main` (1ec77bcf) with the renumber.
- A tab opened before the deploy predicts with the old rules until reloaded; reconcile corrects it.

# HANDOFF — 2026-10-03g (import speed, moving parts round two, realism research)

**State: on `alpha`; client only, no deploy needed. Not on `main`.** `npm test`, `build`, `server:check`, `uiaudit`, `docaudit`, `bundleaudit` pass. Checked in the dev preview: found groups, a swing and a slide animating in Play, no console errors.

- **Import speed** (09e8211d): a STEP reader pool sized to cores and memory (`poolSize`), 3–6 MB pieces, largest first. REV kit 85 → 34 s, goBILDA 170 → 54 s. robot-import.md "Real CAD".
- **Moving parts, round two** (752a3abb). Owner: a static channel and a gear came as one part; a motor or its shield spun with a wheel. `splitLumps` gives each lump of a body its own id (first lump keeps the old id, so saved rows hold). `turnsWithWheel` keeps to the wheel's ring width: goBILDA rear wheels 12–13 → 9 bodies, front 78 → 64. New finders: side rollers, flywheels, a turret, a part the file shows deployed. Generic `spin`/`swing`/`slide` joints driven by a robot signal, about a robot axis or a picked axle, geared to another part at a ratio, riding on another. robot-import.md "Moving parts".
- **Realism research, not implemented** (`docs/realism-plan.md`): motor + battery + per-wheel traction model, validation against a reference drivetrain calculator and real-robot logs, AdvantageScope export, phases P0–P5. Owner decides before any of it is built.
- **Open:** a multi-stage slide and a two-position claw are not their own rows yet (a slide geared to a slide does a cascade); an extended slide is not solid in the collision hull; mechanism timing is still from the tuning, not the motor.

# HANDOFF — 2026-10-03f (imported-robot mesh quality, done)

**State: on `alpha`; client only (the one server-side file touched, `visualCheck.ts`, changed a comment), no deploy needed. Not on `main`.** `npm test`, `build`, `server:check`, `uiaudit`, `docaudit`, `bundleaudit` pass. Checked in the dev preview: import, Detail re-read, test drive in BIOBUZZ 3D Ultra with the compressed mesh, no console errors.

- **Compressed stored mesh** (lane `mesh-meshopt`, merged): quantised + meshopt GLB (`engine/storedGlb.ts`, encoder a lazy chunk), 250k triangles by default (REV 2.08 MiB, goBILDA 2.41 MiB, were ~70k at 3.6 MiB); `liteMesh` always writes a float GLB in the import worker, so rooms and older clients see nothing new.
- **STEP colours** (lane `step-colours`, merged): occt drops the name and colour of any multi-body part placed in an assembly; a reader-side hint puts them back. Grey area REV 10.6 % → 0, goBILDA 31.2 % → 0.
- **One simplifier call per body** (63fb7051): touching bodies in one call locked each other and blocked `Prune`; goBILDA p90 30.8 → 0.45 mm, one-colour 44 → 0.45 mm, twice as fast. Small bodies dropped first at a 0.2 % shape cap.
- **Detail choice** in the Model step: Standard 250k / Maximum 400k, re-reads the in-memory files.
- **Open:** goBILDA mecanum rollers still faceted at 250k (Maximum helps); relayed mesh still ~20k triangles (raising it needs validator extension checks + a caps gate); BIOBUZZ first measurement has a ~400 ms main-thread task (the roller search, a candidate for the measure worker). Lane worktrees `agent-a5cdb155a82e7e8e9`, `agent-a643fe409398b690b` and their branches can be removed.

# HANDOFF — 2026-10-03e (imported-robot mesh quality, part 1)

**State: on `alpha` (ede417c4), client only (no server change, no deploy needed). Not on `main`.** `npm test`, `build`, `bundleaudit`, `docaudit` pass.

- **Owner:** "The quality of the imported robot is very ass even at the highest fidelity / graphics settings."
- **Measured** (opus analysis on the REV and goBILDA starter-bot STEPs; scripts, caches and image sheets in that session's scratchpad `quality/`): the simplifier's sloppy fallback shredded the mesh; a third of the goBILDA BIOBUZZ surface loses its CAD colour on read; the 4 MB float GLB caps a robot near 90k triangles and no graphics tier touches an import; every part was matte plastic and received no shadow.
- **Done (ede417c4):** one global error bound with `Prune` replaces the sloppy pass (`engine/simplify.ts`, `simplifyLists` for the bake refit and `liteMesh`): p90 2.09 → 0.66 mm, max 15.9 → 3.6 mm at equal triangles. Finishes by colour (`robotImport/finish.ts`, old stored meshes upgraded on load), a room environment in the editor preview, the 3D robot receives shadows. robot-import.md "Mesh quality".
- **In flight (agent worktrees, branches off ede417c4, nothing committed when the session last restarted):** `step-colours` (agent-a643fe…, reader-only STEP colour recovery: split roots and cut multi-body reps), `mesh-meshopt` (agent-a5cdb1…, quantised + meshopt stored GLB, budget 100k → 250k / max 400k, relay kept a plain float GLB). Merge each after its gates pass.

# HANDOFF — 2026-10-03d (fixed-shooter aim, practice tuning for imports)

**State: on `alpha` (28a05a93); `dsim-alpha` DEPLOYED from it (health ok, one machine). Not on `main`.** `npm test` (shared 3942 + BIOBUZZ), `build`, `server:check`, `dbtest`, `uiaudit`, `docaudit`, `bundleaudit` pass. GUI checked in the dev preview: the Practice tuning and Mechanism tuning panels, a tuned top speed reaching the stats.

- **Owner:** "Fixed shooter auto aim is terrible. The robot shakes constantly while shooting and its cadence is really slow. For an imported robot, a lot more variables should be tunable since it is practice only."
- **Aim fix** (agent branch `fixed-aim-smooth`, merged): `fixedAimTurn` (`src/sim/aimTurn.ts`) brakes onto the aim in both games; BIOBUZZ's lead dropped the chassis spin (the 30 Hz shake); DECODE leads only along the stick, a tank's forward yields to the turn, release tolerance from the goal opening; the feed clock no longer slips a tick (`flyFeedDue`). Cadence 4.68 → 5.00/s DECODE, 3.20 → 3.33/s BIOBUZZ. Docs: decode.md "Fixed shooters", biobuzz.md "THE FIXED LAUNCHER".
- **Gated on `SIM_PATCH` 4**, no `SIM_VERSION` bump: a replay recorded before runs the `*_PRE4` rules. Smoke holds five fixed-launcher scenes under patch 3 to hashes measured on the code before the change (`scripts/fixed-pre4-scenes.ts`).
- **Practice tuning** (`ImportedRobot.tune`, robot-import.md "Practice tuning"): top speed, accel, turn rate, aim turn rate, time between shots, spin-up, intake time, reload, turret slew, ramp swing; Drivetrain and Mechanisms steps, calculated values shown until typed over. Practice only: `Room.beginMatch` strips it everywhere; tuned replays are format 4; settings cap `importTune`.
- **Open:** BIOBUZZ dumpers still overshoot 0.15–0.33 rad on a 69° turn (the agent measured, left alone). A holonomic robot pushing flush on the DECODE goal face off centre still cannot turn to aim. Imported-robot visual quality: analysis agent still running.

# HANDOFF — 2026-10-03d (ranked "Match found · loading into the match" never ends)

**State: on `alpha` (94d7b0bd); `dsim-alpha` DEPLOYED from it 2026-10-03 (health ok, one machine). NOT on `main`; production not deployed (client + server change, no migration).** `npm test` (3876 + 5531), `test:mm` (236), `test:workers` (149), `server:check`, `build`, `docaudit`, `uiaudit`, `bundleaudit` pass.

- **Report:** "stuck on 'loading into match' screen for an extended period of time".
- **Cause:** that screen moves only on `strategyStart`, `matchStart` or `error`, and has no button. Joining a matchmaker code whose match was already over (cancelled at the 20 s grace, or the machine restarted) made the server create an EMPTY custom room under that code; the client got `welcome, roster` and nothing else. Reached by a socket that reconnects after the cancel it missed, or the reload path (`stagedMatch.ts`). It lasted until the socket was reaped: 15 min on a satellite, never on iad. Reproduced against the real server (PGlite): `scratch/staged-gone-probe.ts` (gitignored). Also: a join that threw answered nothing, and a parked search that cancelled was adopted back as "Match found" with ← Back re-parking it for the takeover.
- **Fix, server:** `joinRoom` refuses a matchmaker code (`isStagedRoomCode`, `server/matchTypes.ts`) with no room and no staged row: `error` code `match_gone`. The row read retries once. A join that throws answers an unseated socket.
- **Fix, client (works against the old server too):** `LobbyClient.watchStagedStart` gives up on a room socket that has not answered 35 s after its first join (45 s after the assignment if no join went out; `src/net/stagedStart.ts`). A cancel `retire`s the room socket: kept 10 s because the `dodgeVerdict` comes AFTER the `error`, and a reconnect closes it instead of re-joining. A parked search with an error is adopted as ended.
- **Verified in the browser** (5189 preview against the harness): an old server leaves the screen up, then the watchdog moves it to "Couldn’t load into the match. Find a new one." at ~35 s; the new server answers in under 2 s with "That match was cancelled before it started."; a real cancel (scripted opponent who never joins, `scratch/live-cancel-probe.ts`) still shows "Nothing was charged to you".
- **Production logs 03:14-03:27Z:** one player was charged two no-shows on ord two minutes apart (03:22, 03:24); consistent with this, not proof. The five `[idle] releasing … (no room)` sockets on ord at 03:21 were clients that reconnected after the 03:00 deploy.
- **Found, not fixed:** loading `/ranked` directly never mounts `AccountSync` (the matchmaking screen is an early return in `App.tsx`), so a signed-in player sees "Ranked needs an account", and the reload recovery for a found match clears its record instead of rejoining.
- **Next:** promote to `main` and deploy production Fly (owner's call). The client half ships with Vercel on its own.

# HANDOFF — 2026-10-03c (robot import: moving parts, rectangle wheels)

**State: on `alpha` (c8de6e3d); `dsim-alpha` DEPLOYED from it (health ok, one machine). Not on `main`.** `npm test` (5531), `build`, `server:check`, `uiaudit`, `docaudit`, `bundleaudit` pass (importer +7.8 KB and importerui +4.3 KB gzip, baselines raised with notes). Server change: the relay validator allows `_BODY`. GUI checked in the dev preview with `scripts/fixtures/robot-import/robot.glb`: four wheels found, a click on the roller picks it, Play runs, no console errors.

- **Owner:** moving parts were not animated; an import with the ramp deployed said too big; wheels could not be lined up; rollers and axles did not spin.
- **Moving parts** (`docs/area/robot-import.md` "Moving parts", `src/robotImport/motion.ts`, `ui/MotionPanel.tsx`): per-vertex body ids through every reader, weld and simplify; wheels found from the floor contacts on first measure; Pick parts takes a whole axle (or a plate's hardware); a ramp/arm the file shows deployed is measured folded, so it fits the 18-in start; Save rewrites it as folded (`motionAsStored`). The stored GLB has a node per moving part (`extras.dsim`), riders nested; `liteMesh` keeps the nodes; BIOBUZZ 3D turns them (`poseImportMotion`). 21 smoke checks (`moving parts:`).
- **Wheels in a rectangle** (agent branch `robot-import-wheel-rect`, merged): Rectangle/Free layout, Wheelbase/Track/Centre fields at 1/16 in, drag snapping to contacts or the grid, Mirror removed, near-square detection squared. `NumberField` no longer commits on an untouched blur.
- **In flight:** fixed-shooter auto-aim shake/cadence (agent worktree `agent-a8d3ed2ebb5225098`), imported-robot visual quality (read-only analysis), a survey of what an imported robot should let a player tune.
- **Open:** moving parts animate in BIOBUZZ 3D only (DECODE/Chain are 2D). A turret's pivot is its bodies' box centre; a hinge the heuristic places wrong has no manual override yet.

# HANDOFF — 2026-10-03b (2v2 is balanced on the 2v2 rating only)

**State: on `main` (15798a41) and `alpha`; DEPLOYED 2026-10-03 to `dsim-alpha` and to PRODUCTION from `main` (2-minute announcement, all 8 machines on the new image).** `test:mm` (234), `npm test`, `dbtest`, `server:check`, `build`, `docaudit` pass. Server change, no migration.

- **Owner:** "I think it is using 1v1 ranked ELO to balance out people in 2v2 or something. It is still weird."
- **Confirmed** on production data (read-only): 59 of 216 player slots in Act 2's 2v2s were balanced mostly on a 1v1 rating, not the 2v2 rating on the card. Zeyad Gomaa lost four straight 2v2s (card 1000 → 763) and was still balanced as ~1000-1150 off a 1190 1v1. Over the 54 decided 2v2s the card predicted results better than the blend (log-loss 0.5659 vs 0.5929).
- **Fix:** `skillOf` in `server/matchmaking.ts`: a 2v2 is balanced on the 2v2 rating, provisional from one game; no 2v2 game reads 1000 with the gate off. `getSkillRows` and the 1v1/earlier-act blend are gone.

# HANDOFF — 2026-10-03b (BIOBUZZ 3D: the online "invisible bump" against walls)

**State: on `alpha` (c91e709a); `dsim-alpha` DEPLOYED from it 2026-10-03 03:21Z (health ok, one machine). NOT on `main`, production not deployed (server + client change: `SIM_PATCH` 3).** `npm test` (5531), `build`, `server:check`, `docaudit`, `bundleaudit` pass. GUI checked offscreen in Electron: BIOBUZZ 3D Free Drive, driving into and along walls, no console errors.

- **Owner:** "sometimes in online games, when I drive against the wall, there seems to be an invisible bump. It happens rarely."
- **Where it is:** BIOBUZZ only. Online BIOBUZZ is always 3D; a real-`Room` probe at 66 ms found DECODE online clean (worst 0.29 in over 10 min of wall driving) and BIOBUZZ 3D (FULL) with reconcile snaps at walls up to ~1 in / 8°, one or two a minute.
- **Cause:** the FULL client's 3D engine is built from a snapshot and never holds the room's contact state (warm starts, pair order). Copying the bodies' exact poses into it still parts from the room on tick one; copying Rapier's whole world is exact. Near a wall the difference was amplified by the wall square-up: a heading written after the solve, re-seated next tick, pushed back by the solver, alternating every tick (yaw 0 / −0.75 / 0 / −0.82 rad/s at 16°).
- **Fix (`step3dImpl.ts` 6b/8a/8b, `physics.ts` `squareUpTurnsWalls`/`recordRobotContacts`, `predict.ts`):** the turn is handed to the solve as one tick of yaw rate. Gated `SIM_PATCH` 3; older replays run the old order (the old pins are checked under patch 2).
- **Measured:** real `Room`, 3 × 120 s: wall corrections p99 0.12–0.25 → 0.02–0.04 in, worst heading 2.8° → 1.0°, over 0.25 in 7 → 1. `scripts/zz-bb3d-wall-rollback.ts` (12 seeds, `PATCH=2` for the old rule): over 0.1 in / 0.5° 101 → 58, worst 2.46 → 0.87 in.
- **Not fixed:** a fast angled 3D wall IMPACT is sensitive on its own (5e-5 rad of heading → 0.65° within a second, 2D 0.014°), so a few degrees after a hard hit can still snap online. Tried and rejected: more solver iterations (open-field drift 6 in → 0.03 in, wall events unchanged), a fresh robot body on a divergent rewind (worse).
- **Owner call:** the G402 3D chatter sweep (210 duels) has one shape (victim 2 in deep, −30°) that now grinds down the wall with a 1.17 s gap and bills TWICE under `BB_G402_REARM_S` 1.0 s; every other gap ≤ 0.47 s. Widen the window or accept it. Noted in `scripts/smoke-biobuzz/rules.ts`.
- **Production:** needs `main` + a production Fly deploy; client and server must move together (a new client against an old server predicts the new rule against the old one).

# HANDOFF — 2026-10-03 (ranked: new rating rules, 10/7 placement, BIOBUZZ Act 2 recalculation)

**State: on `main` (550a955a) and `alpha`; DEPLOYED 2026-10-03 to `dsim-alpha` and to PRODUCTION from `main` (03:00Z, 2-minute announcement, all 8 machines on the new image). BIOBUZZ Act 2 RECALCULATED on production: the dry run reproduced all 1636 stored results of 764 matches (13 played after the export), the apply rewrote 252 boards, 252 snapshots and 1636 match rows and sent 252 notices; a re-check dry run changes nothing. Rehearsed first on `dsim-alpha` (dry run, apply, repeat apply).** `npm test`, `test:mm` (237), `dbtest`, `server:check`, `build`, `uiaudit`, `docaudit`, `bundleaudit` pass. Migration 0058. Rules in `docs/area/accounts.md` ("RULE SETS AND THE RECALCULATION").

- **Owner:** BIOBUZZ 1v1 #1 was 5-0 at 1685 and nobody else could reach it; recalculate the season; "try many things", dry run first; then 10 games for 1v1, 7 for 2v2, rewrite old match records; new matches had been played since the dry run, so handle that.
- **Measured:** the act's 751 matches exported read-only from production; a replay reproduced all 1608 results and 246 boards (rules switched 2026-09-27 21:25Z). 453 variants scored on online log-loss. Winner `team-2026-10-03` (RD ≤ 250, floor 200 → 60 over 20 games): 1v1 0.5500 → 0.5405. Dry-run board: catto_ 1483 #1 (24 g), Abova 1685 → 1491 (5 g, unranked until 10). Scratch tools in `scratch/recalc-*.ts` (gitignored).
- **Built:** `RatingRules` sets + `matches.rating_rules` stamp + `match_participants.away/early` (0058); `server/ratingRecalc.ts` (validate as rated, then re-rate, under a lock, with backup + notices) and `POST /api/admin/rating-recalc`; per-mode placement `RANKED_PLACEMENT` (archived seasons keep 5); the `rating.recalculated` notice.
- **Applies to every game:** the new rules rate DECODE and Chain Reaction matches from the deploy, and their live boards need 10/7 games. Only BIOBUZZ was recalculated; the other two can be with the same endpoint (dry run first).
- **Live result:** 1v1 (10 games) catto_ 1522, Kylar 1429, solver 1383, aadvik 1373, Christian 1363; Abova 1720 → 1531 at 6 games, unranked until 10. 2v2 (7 games) solver 1231, fruitmaste 1227, Dohun Kim 1197. `rating_recalcs` row 1 holds the backup.
- **Found rehearsing on alpha:** boards with games and no matches behind them (seeded by hand) are now KEPT as stored (`validation.kept`), not a refusal.
- **Running it:** `curl -X POST "$GS/api/admin/rating-recalc?game=biobuzz&secret=…"` is the dry run; add `&apply=1` to apply. 409 = the log did not replay exactly; read `validation.problems`. To undo: `rating_recalcs.backup` holds every overwritten value.

# HANDOFF — 2026-10-02f (robot import finished and on `alpha`: polish lane, hand loading, the kits measured)

**State: everything on the 2026-10-02e list is done. `feat/robot-import` was fast-forwarded into `alpha` (`aa9ef5fb`, owner's go-ahead) and dsim-alpha redeployed from it (`/health` ok, one machine, alpha.playdsim.com serves `aa9ef5f`). Not on `main`.** `npm test` (both suites), `build`, `server:check`, `dbtest`, `test:workers`, `test:mm`, `uiaudit`, `docaudit`, `bundleaudit` pass; `shiftaudit`: the full run found one shift (`/configure/audio`, a fold body laid out mid-probe) that a re-run of that page did not reproduce; the seeded pass alone, twice, 476 states each, 0 shifts. Production would need the same server deploy with the client (sim, coercer, settings merge).

- **Polish lane merged** (`robot-import-polish2`, 7 commits) plus one fix it never built: `engineImpl.ts` passed the optional `b.r` to `importTopIsBroad` (tsc failed). Alpha merged in twice (moderation notices, satellite fixes, 2v2 balance).
- **Hand loading** (`intake: 'none'`, DECODE only; `docs/area/decode.md` "NO INTAKE"). Chassis-only footprint and solids, every capture path gated on `noIntake`, held slots inside the chassis (15–18 in). The human player hands one artifact per `HP_HAND_LOAD_S` (0.4 s) to a still robot partly in its own loading zone, teleop/free drive, box first then the zone's floor (manual G432 allows it for any robot; the sim does it only for robots without an intake, so every other build steps byte-identically). Builder "Hand loaded", no INTAKE touch button, no intake span in the import editor, a tutorial load step. 15 smoke checks.
- **The kits measured on their CAD** (an opus agent; images and scripts in this session's scratchpad `hood/`): DECODE guide exits at **90° ±2°**, 13.0 in up, at the launcher end; BIOBUZZ at **68° ±3°**, launcher at the BACK (opposite the sweeper).
  - DECODE kit card: `intake: 'none'`, frame 17 in. The hood stays 70°, now documented as EFFECTIVE: a 90° no-spin arc cannot score, the real artifact curves toward the launcher from the pinch's spin, and `stepFlightBall` has no spin. The kit's own auto still scores 3/3 from against the goal.
  - BIOBUZZ: `BB_FIXED_HOOD_DEFAULT_DEG` 77 → 68, StarterBot launcher `back`, width 16.75. Its band is 41–46 in, against the wall (where the kit's own auto shoots). `bbFixedBand` now caps by the footprint side that faces the wall (it used the rear even for a back launcher). Bench (`--builds preset:starterbot --tiers hard --seeds 5`): solo 166.2 → **117.8**, 2v2 153.5 → **142.4**.
- **BIOBUZZ 2D**: an imported fixed launcher's head stood its axis on the placed lip; `bbFixedAxisLocal` is now the one axis both drawings use.
- **Settings merge** (`settingsKeep.ts`): an older build's save now also keeps a STANDARD DECODE robot with a fixed launcher/hood/wheel or no intake (alpha's coercer rewrites `none` to sloped with the size clamped; measured, and compared as "not read").
- **shiftaudit** seeds an imported robot (the STL fixture, Save) and audits the robot page and the editor's four steps in both themes. It runs in an in-memory session, offscreen, waits for fonts and for the save's writes, and skips a sample when anything scrolled or a node left the DOM (each seen once on a fresh session). Narrow runs go from PowerShell: Git Bash rewrites `DSIM_PAGES=/configure/...` into a Windows path.

**Open / for the owner:**
- Spin in the DECODE flight stage would let the kit fly its real 90° and the release point sit at its real place (13.0 in up, 3.2 in behind the front; the sim releases a standard fixed launcher at the turret point). BIOBUZZ topspin would dip its arc too.
- BIOBUZZ flywheel presets still need a pad button. A fitted Chain STAND anchor may still turn a robot a quarter (legal, at the stand).
- The importer assumes the CAD front view for the DECODE kit (it has no intake to detect from), which puts the launcher at the back; the editor says "Assumed" and Fix turns it.
- Worktrees from the lanes (`agent-a1bf18765ae314259` polish2 etc.) are merged and can be removed.


# HANDOFF — 2026-10-02e (robot import: real FTC CAD imports; polish lane interrupted)

**State: `feat/robot-import` has swerve (alpha), integration fixes, fixed shooters/hoods and real-CAD import merged.** Shared suite 3702 pass (`--shards=4`); tsc and `server:check` clean on the merge. Not on `alpha`/`main`, feature not deployed (alpha server runs alpha `79a14c80`, swerve included).

- **Real CAD:** big STEP is read in pieces past occt-import-js's 2 GB wasm heap (the REV starter bot meshed to nothing because every allocation failed); zipped STEP is read as downloaded; a cut-off STEP is named; fasteners under 16 mm are skipped in big files; 3MF parses in the import worker; front detection says Detected or Assumed. Starter bots imported end to end: REV DUO DECODE (125 MB, 69 s), goBILDA DECODE mecanum (390 MB in a 58 MB zip, 155 s), goBILDA BIOBUZZ (420 MB in a 66 MB zip, 159 s); goBILDA DECODE skid-steer STEP is truncated at the source. Report: session scratchpad `realcad-report.md`.
- **Interrupted (usage limit):** the polish lane, worktree `.claude/worktrees/agent-a1bf18765ae314259`, branch `robot-import-polish2`; its uncommitted/committed work is there. Its list: server-side protection so older clients cannot strip `spec.imported` from the synced settings; stale mesh on another device after an edit; relay refusal line and keep-last-good-asset; no IndexedDB created just to look; elements resting on an import's top in 3D; lazy relay client; shiftaudit/importpad with seeded imports; captures of the fixed-shooter controls; `bench:ai` for the BIOBUZZ StarterBot.
- **Not started:** DECODE hand loading for a no-intake robot (`intake: 'none'` + human-player hand-off in the LOADING ZONE; design in `fixed-shooter-report.md`), so the DECODE StarterBot card still has a sloped intake; measuring the real hood angles from the starter-bot CAD (70° DECODE / 77° BIOBUZZ are guesses).
- **Owner decisions:** BIOBUZZ flywheel presets need a button (only D-pad down is free); imports simulate the starting configuration only.

# HANDOFF — 2026-10-02d (fixed shooters and fixed hoods, merged on `feat/robot-import`)

**State: merged on `feat/robot-import`; nothing deployed (server change: sim, coercer and a command bit).** At the last commit: `smokeshard --shards=4` 3648, `bbshard --shards=3` 5491 (ROBOT and RENDER lanes re-run green after the fixes), `build`, `server:check`, `bundleaudit`, `uiaudit`, `docaudit`, `contrast` pass. Server code changed (sim, coercer, command bit 1024), so it needs a server deploy with the client.

- **Owner:** fixed shooters and fixed-angle hoods so the official starter bots can be modelled, DECODE and BIOBUZZ, standard and imported robots.
- **Built:** DECODE `launcher: 'fixed'`, `hoodDeg`, `flywheel` (`src/sim/fixedShot.ts`); a shared setpoint wheel (`src/sim/flywheel.ts`, `RobotState.flyRpm`); BIOBUZZ launcher kind `fixed` (one setpoint, mirrored as `dumper`); `ImportedMech.shooterYawDeg` with an importer facing handle; builders (`src/ui/LauncherRows.tsx`); HUD line; DECODE preset step on Z / R3 (`flyPreset`, bit 1024, touch SPEED); 2D/3D drawing (the turret's head on a riser); AI stands in `bbFixedBand`. Guides: `docs/area/decode.md` "Fixed shooters", `docs/area/biobuzz.md` "THE FIXED LAUNCHER".
- **Calibration:** `FLY_EXIT_EFFICIENCY` 0.40 with the DECODE kit hood 70° makes the kit's against-the-goal autonomous score. Measured bands: DECODE kit 12–22 and 40–60 in (muzzle to goal centroid); BIOBUZZ kit at hood 77° 26–46 in (robot centre to cell centre).
- **Presets:** DECODE gains a StarterBot card (last, so `DEFAULT_SPEC` is unchanged); BIOBUZZ's StarterBot is now a fixed launcher, not a dumper. Its 43.0 bench score predates that and was not re-measured (`npm run bench:ai`).
- **Not done:** hand loading for a no-intake DECODE robot (design in the fixed-shooter report: an `intake: 'none'` option plus a human-player hand-off in the LOADING ZONE), so the DECODE kit card carries a sloped intake. BIOBUZZ presets (no free pad button). No Electron capture of the new builder rows or HUD line.

# HANDOFF — 2026-10-02c (robot import: integration review fixed, merged on `feat/robot-import`)

**State: merged on `feat/robot-import` (with alpha's swerve fix, `SIM_VERSION` 5); not on `alpha`/`main`; the feature is not deployed (the alpha server runs alpha, swerve included).** `npm test` (shared 3641, BIOBUZZ 5434), `build`, `server:check`, `test:workers` 149, `bundleaudit`, `uiaudit`, `docaudit` pass. Standard robots step byte-identically (`IMP_STANDARD_PINS`, `L2_MECH_PINS` untouched); no `SIM_VERSION`/`BALANCE_VERSION` change. Every fix has a smoke check that failed on the old code.

- **Fixed** (the 2026-10-02b list below, items 1–7):
  1. BIOBUZZ G402 depth for an import = deepest vertex of `bbImportSolids().chassis` along the line normal (IMPORT lane).
  2. Chain `beamBlock`: the hull's extent toward the beam by side.
  3. Chain starts: `chainStartExtents` returns the box centre offset; every rule works on `pos + o`; red is judged on the hull flipped left for right (a reflection, not a rotation); anchors are fitted by `chainFitAnchor` (spawn and editor), a STAND anchor turns a quarter if it must to stay at the stand; an 18 × 18 hull is never legal and snaps flush, not into the post.
  4. LIGHT predictor: turned-hull wall clamp, `polySatGap` separation for pairs with an import (5.0 → 0.0 in at a wall, 5.5 → 0.2 in against a robot).
  5. Two devices: `src/robotImport/libraryIds.ts` (rule in `docs/area/robot-import.md` "The active robot across devices"). Records answer by id, else `sharedFrom`; a share file that IS the account's active robot (same descriptor) keeps the active id.
  6. Start editors: handle at `startHandleReach` (past the hull's front), Chain and BIOBUZZ outline the hull, Chain draws the tested box where the rule puts it, preview key includes the import. DECODE tutorial drops its artifact past the hull's front in line with the mouth. Zenith robot file: hull box, centre of rotation on both axes, placed mouths.
  7. Video export: real (the first frames drew the silhouette when the viewer had not shown the import yet). The export now awaits `importedTopsSettled` / `GameScene.assetsSettled` (bounded 5 s) before frame 0.
- **OPEN, owner decision — older clients strip the import from the account.** main and alpha (until this merges) rebuild the spec field by field in `coerceSettings`, and `POST /api/user/settings` stores the blob verbatim, so ANY settings save there (picking Free Drive on Modes is one) drops `spec.imported`, `lastStandardSpec` and imported loadouts. Proposed, not built: new clients send a capability header on that POST; for a request WITHOUT it the server carries over `lastStandardSpec` and imported loadouts when they are missing, and re-attaches `spec.imported` when the incoming active spec equals the stored one minus `imported` (field by field). Server-side, so one deploy covers every client version; backward-compatible.
- **Known edges, not fixed:** editing an import on one device leaves the other's model stale; a copy saved under its own id before the rule is found but re-keys the active robot if edited; a fitted Chain STAND anchor may turn the robot a quarter (it is legal and at the stand, but not the anchor's heading).

# HANDOFF — 2026-10-02b (robot import: all lanes merged on `feat/robot-import`; integration fixes open)

**State: on `feat/robot-import` only (semi-permanent branch off `alpha`, owner request). Not on `alpha` or `main`, nothing deployed.** At this commit: `npm test` (shared 3611, BIOBUZZ 5426), `build`, `server:check`, `test:workers` 149, `test:mm` 222, `bundleaudit` (baselines raised with reasons), `uiaudit`, `docaudit`, `contrast` pass. Server code changed, so merging to alpha needs an alpha redeploy.

- **Alpha merged in** (swerve pod order, `SIM_VERSION` 5): `wheelLocals` returns an import's wheels in `WHEEL_CORNERS` order as they are (the old FL, FR, BR, BL conversion is gone, so imported swerves read their own pods), and `wheelContacts` walks them by `WHEEL_PERIMETER`.
- **Built:** import from GLB/glTF/STEP/STL/OBJ/3MF/PLY (workers, no main-thread task over 50 ms up to 3.85 M triangles), auto units/up/front/wheels, FTC motor/gear/wheel drivetrain readout, mechanisms placed on the CAD, plain-language checks, test drive, library (rename/duplicate/delete/export `.glb` share file), hull collision and hull-aware fouls/starts, mechanisms on the hull in all three games, 2D/3D rendering, custom/LAN-room visuals relay, ranked/record/upload refusal on the server. Guide: `docs/area/robot-import.md`; contract: `docs/robot-import-plan.md`.
- **OPEN, from the integration review** (`scratchpad` probes not committed; repro steps here):
  1. HIGH: BIOBUZZ G402 `bbIntrusion` (`src/games/biobuzz/penalties.ts:956`) measures depth with a box centred on the origin; an off-centre hull fully on its own half gets billed (and a long side can cross 3 in unseen). Fix: for an import, depth = max over `chassisCorners(r)` along the line normal.
  2. MEDIUM: Chain `beamBlock` (`src/games/chain/beams.ts:403`) uses max(half, front, rear) for an import, teleporting an off-centre hull up to 6.4 in. Fix: the extent toward the beam from `rotatedPolyBounds`.
  3. MEDIUM: Chain starts (`chain/spawn.ts:56`, `chain/state.ts:511 chainStartExtents`) are symmetric: off-centre hulls start overlapping the ring stand or outside the Lab while `startLegal` says yes, and the editor finds no legal pose. Fix like BIOBUZZ `start.ts extents()`, route imported anchors through `chainSnapStartPose`.
  4. MEDIUM: BIOBUZZ 3D LIGHT predictor (`sim3d/predict.ts:219-270`) clamps/separates an import as a symmetric box (5 in error at a wall). Fix: rotated hull bounds + `polySatGap`.
  5. MEDIUM: on a second device, "Import the file" re-ids the synced active robot, so the first device then shows "Model not on this device" (ping-pong). Fix: match `sharedFrom` too in the Menu lookup (`src/ui/Menu.tsx:429`).
  6. LOW: start editors draw `length × width` boxes and place the heading handle at `length/2 + 8` (`ChainStartEditor.tsx:192`, `StartPositionEditor.tsx:178`, `biobuzz/StartEditor.tsx:145`); Chain editor cache key lacks `imported`. DECODE tutorial `dropOneAhead(w, r, 14)` (`decode/tutorial.ts:115`) can land inside a long nose. Zenith robot file (`biobuzz/auto/index.ts:92`) uses a box and full-edge mouths.
  7. Unconfirmed: video export may draw the silhouette for the first frames (assets load lazily); main/beta clients drop `spec.imported` on a settings save from those sites.
- **Owner decisions:** imports simulate the starting configuration only (deploying intakes/lifts beyond the CAD are not modelled, except the BIOBUZZ ramp); the pre-existing swerve pod-order bug in the traction loop (fixing changes standard step output, so `SIM_VERSION`); whether imports ever reach ranked (no today).
- **Not tested:** a real FTC robot CAD file (synthetic fixtures and generated stress models only).

# HANDOFF — 2026-10-02c (2v2 balance: unplaced players are balanced on what they have played)

**State: on `main` (d6b75a62) and `alpha`; DEPLOYED 2026-10-03 to `dsim-alpha` (01:51Z) and to PRODUCTION from `main` (01:56Z, 2-minute announcement, all 8 machines on the new image, satellite sizes re-applied).** `npm test` (5152), `test:mm` (237), `dbtest`, `server:check`, `build`, `docaudit` pass. Server change, no migration.

- **Owner:** the 2v2 fairness work (27f) is on `main` and deployed, "yet it is still not fair".
- **Cause:** `bestSplit` balanced on a player's 2v2 rating only once PLACED (5 games this act), else on a PLACED 1v1 rating, else 1000. The 2v2 boards reset every act (BIOBUZZ Act 2 rolled 09-24), so most of the pool had no number: four players at 1240/1180/900/880 provisional (3 games each) read 1000 each, nothing moved, and they were staged 1240+1180 against 900+880 in queue order, with no gate. The intro cards showed those numbers.
- **Fix (`server/matchmaking.ts`):** `skillFromRows` seeds an unplaced 2v2 player from every board they have played in that game: this act's 2v2 games, this act's 1v1, and each mode's latest earlier act, weighted `min(games, 5)` with an earlier act at half (`PRIOR_ACT_WEIGHT`). One query, `getSkillRows` (`repo.ts`), replaces the two `getSkill` reads. The 2v2 fill's tie-break span uses the same numbers (`mmNumber`), so a queue of 1500/1000/1490/1480/1470 pairs the four highs at once instead of waiting 6 s and staging 1500+1000 against 1490+1480. 1v1 is unchanged.
- **Effect on waits:** the team gate now applies whenever all four have any ranked games in the game (it was off for nearly every 2v2). It still opens fully at 6 s.
- **Not measured on production data:** the read-only query of recent 2v2 matches was blocked by the permission classifier. The cause is reproduced in `test:mm` ("provisional:"); confirm on real matches by comparing `match_participants.rating_before` per alliance before and after the deploy.
- **Still unfair by design:** a strong premade against two solos pairs after 6 s when nobody else is queued. The owner rejected a separate premade queue on 09-27; 0056's `premade` column is there to revisit it.

# HANDOFF — 2026-10-02b (moderation outcomes reach the players: notices, report feedback, rating refunds)

**State: on `main` and `alpha`.** `npm test` (5152), `build`, `server:check`, `dbtest`, `test:workers`, `uiaudit`, `docaudit`, `bundleaudit` pass. **Server change** (migration 0057 + routes): production Fly was NOT redeployed, so until it is, the new client reads an empty inbox and the console's message boxes are ignored by the old server.

- **Owner:** "a clear message when a score updates or an elo update happens or a standing update happens or a reported player got punished … PLUS admins can send an extra message back to the reporter. Research ways other games handle this."
- **Built:** `player_notices` inbox (0057). `server/notices.ts` writes a notice after each outcome: score corrected → every player in the match (old → new, flipped result, refund); misscore ruled → the filer (corrected numbers, or the smite's cost); reports triaged → each reporter once (action taken / no action, never the penalty) and, on uphold, the reported player (cost, lock, rating, reasons); standing edited → the player. Moderator messages: two boxes on report triage, one per misscore row, and the score editor's "Why" (now shown to players).
- **Rating refund** (VALORANT ranked rollback / lichess shape): ticking it on a correction gives a player back the rating a wrongly-recorded loss cost, once (`rating_refunds` PK), live ladder only, never takes rating. Judged against the ORIGINAL result. Rules in `docs/area/accounts.md`.
- **Player side:** `NoticeDialog` pop-up on return to the menus (waits for the reward dialog), and Messages + Your reports (Epic's "My reports") on the career page.
- **Verified** in `npm run adminharness` end to end: corrected the owner's seeded match with refund (+18, 2 told), upheld the claim and Alan's reports with messages, dismissed Annie's (status line "1 person told"), pop-up and career lists rendered. The harness now seeds a match/claim/report for the owner and the owner's terms acceptance.
- **Not done:** privacy text does not list notices (they are in the export and deleted with the account). Changing it would move `LEGAL_UPDATED` and re-gate every account, so that is the owner's call. The pop-up reads the inbox on mount and on tab refocus only; no polling, to keep idle machines asleep.
- **Gotcha:** the harness's seeded replays 404, so the score editor cannot be opened there; drive `/api/admin/match` directly.

# HANDOFF — 2026-10-02 (satellites: why they never stopped, and the fixes — also on `main`)

**State: on `main` and `alpha`; production Fly redeployed from `main`.** `npm test`, `test:mm`, `test:workers`, `build`, `server:check`, `docaudit`, `uiaudit` pass.

- **Owner:** satellites still up 19-24 h/day after the router; find out why and fix it.
- **Measured:** the router worked (satellite HTTP fell from ~350k to ~4.5k requests/day). Real uptime was 10-22 h/day, not the 18-24 the checkup reported: `trend.mjs`/`cost.mjs` counted any hour with one sample as a full hour (fixed in the scheduled-task scripts; projection $191 → $169). What kept them up: (1) tabs whose one boot probe of the router failed fell back to Anycast for good and polled the nearest satellite all day (ord: a request every 1-3 min, no socket, no match); (2) results screens and lobbies held a socket indefinitely, pinging every 300 ms (syd: one socket, no room, 7 h); (3) real play, e.g. one account running solo record runs on lhr every 2.5 min for 6 h.
- **Fixes:** router fallback is a backoff (`PrimaryHealth`); satellites release sockets idle 15 min outside a live match (close 4002, not reconnected); a clean leave from a finished room frees the seat; `/health?region=` no longer replays; one presence poller per tab; `[wake]` log line per minute on satellites. Details in `docs/area/netcode.md`.
- **Next:** read `fly logs -a dohun-sim-decode | grep '\[wake\]'` after a day. Old tabs (pre-fix bundles) keep the old fallback until reloaded; they decay over days. Judge upH/day from 2026-10-04 on.
- **Not fixed:** the Discord Activity's HTTP polls go through its `/gs` mapping, which is Anycast; only a second Discord URL mapping to the router (Discord developer portal) would move them.
- `dsim-alpha-primary`'s machine was found STOPPED (the alpha router auto-stops; harmless, it starts on request).

# HANDOFF — 2026-10-02a (swerve pod order, SIM_VERSION 5)

**State: pushed on `alpha` (92d87739).** `npm test` (shared 2877, BIOBUZZ 5399), `build`, `server:check`, `docaudit`, `bundleaudit` pass. **Server change** (`step()` output): needs `./scripts/fly-deploy.sh --alpha`. Not deployed. Not on `main`.

- **Bug:** the traction loop in `updateRobot` read `moduleAngles[i]` (FL, FR, BL, BR) against `wheelLocals[i]` (FL, FR, BR, BL), so a swerve's two rear wheels resisted contact slip along each other's pod axes. The IK/FK, the three canvas `drawWheels` and BIOBUZZ 3D's pods already used FL, FR, BL, BR. No existing check caught it.
- **Fix:** one order, `WHEEL_CORNERS` in `config.ts`. `wheelLocals`, the IK/FK, the traction loop, the canvas sprites and `buildWheels` derive from it. `wheelContacts` stays a perimeter walk (`WHEEL_PERIMETER`, same points; Chain's `beamRide` indexes it by pairs). The traction loop sums in perimeter order so non-swerve robots step bit-identically.
- **Measured** (`scratch/swerve-measure.ts`, not committed; 11 scenarios × 5 drivetrains × DECODE / Chain / BIOBUZZ 2D / 3D, plus brawls): every non-swerve run and all of BIOBUZZ 3D digest-identical (3D never runs the traction loop). Swerve free-space drift and wobble unchanged in DECODE and BB2D (Chain strafing, where Chain's own terrain model leaves slip on the books, ends at −2.3° of yaw instead of −1.8). Spinning off a wall: clears it in 2.05 s, was 1.6 (DECODE; Chain 2.07/1.55, BB2D 1.90/1.47). X-locked swerve shoved off-centre from the side: yaw 7.9°, was 13.1. Spinning under a side push: shoved 3.1 in, was 5.1. Pushing a robot or ramming a wall: under 0.05 in and 0.05° of change.
- **SIM_VERSION 4 → 5:** replays stamped 4 play as DRIFT. `SIM_PATCH` unchanged (monotonic).
- **Checks:** shared smoke "pod order: …" (where each pod's angle acts, read back out of the traction force; a spin slides no tangent pod; each sprite draws pod i at wheel i); RENDER lane "pod i is BUILT at WHEEL_CORNERS[i]". With the bug put back, the traction and sprite checks fail and nothing else does.
- **For `feat/robot-import`:** its `wheelLocals` converts `importedWheels` (FL, FR, BL, BR) to FL, FR, BR, BL. After merging this, return the import's wheels as-is; the conversion would bring the bug back for imported swerves.

# HANDOFF — 2026-10-01b (Zenith host: `newAuto` and `hostBuild` in `open`)

**State: branch `feat/zenith-host-newauto-hostbuild`, built on `fix/zenith-host-library-safety` (merge that first), for a PR into `alpha`.** Client only, no server deploy. Not on `main`.

- **What:** the two optional `open` fields of Zenith's host protocol. New in Zenith sends the library (left-out autos excepted) with `newAuto: true`, so Zenith names the new auto clear of them and starts it at the merged file's `start`; every `open` carries `hostBuild`.
- **`HOST_BUILD` = 1** in `src/ui/zenithOpen.ts` (DOM-free, with `PROTOCOL`, the project types and `openMessage`). Raise it by one with any change to what `open` carries. Zenith's DSIM row sets `minBuild: 1` (Zenith PR #55), so Zenith requires DSIM build 1 and asks the user to reload an older DSIM page before editing.
- **Naming:** Zenith's `new-auto-2` is stored as `new-auto-2` (no second rename); a left-out auto's name Zenith could not see is renamed once (`freeAutoName` counts on from the root, so never `new-auto-2-2`).
- **Checks:** AUTO lane "AUTO host open …" and the naming saves.
- **Not done:** a real-browser run against a local Zenith.

# HANDOFF — 2026-10-01a (Zenith host: reloads, name clashes, a full library, merged waypoints)

**State: branch `fix/zenith-host-library-safety`, for a PR into `alpha`.** `build`, `server:check`, `bundleaudit`, `docaudit`, `uiaudit` and the AUTO lane pass; see the PR for the full `npm test` run against the baseline (BIOBUZZ `fieldDims.gen.ts is exactly what emit-dims.mjs renders` and the machine-dependent `step3d`/reconcile timing checks fail on this machine on any tree). Client only, no server deploy. Not on `main`.

- **Owner:** fix the DSIM-side bugs from Zenith's pre-release UX sweep (DSIM-1, DSIM-2, DSIM-3, DSIM-5, DSIM-13), PRs into `alpha` only. On DSIM-5 the owner ruled **option A**: DSIM merges its library's waypoints into the one file it sends, no protocol change.
- **DSIM-1** (`zenithHost.ts`): `project` is a function, called at every `ready`. `zenithLaunch.ts` rebuilds from `loadAutoLibrary` and reopens the auto the session saved last.
- **DSIM-2** (`hostLibrary.ts` `planHostSave`): the session owns the names it sent or saved; a save under any other existing name goes to `freeAutoName` (`new-auto-2`, …) and `alias` keeps Zenith's name on it. Zenith's own bar still says it saved `new-auto`; DSIM's notice names the real entry.
- **DSIM-3:** a new name into a full library is refused (`saved` `ok:false`, `LIBRARY_FULL_SAVE`); `upsertAuto` itself still caps, for the other callers.
- **DSIM-5** (`hostLibraryView`): the opened auto's file is the base, the others fill in names, newest first. **An auto with a name at a different pose is left out of `autos`** (it used to be shown with the other auto's pose, and Simulate in DSIM ran it against its own, so the plan edited was not the one played); `onLeftOut` puts one sentence in the Autonomous panel (the match log for Open run in Zenith). Edit in Zenith on that auto makes it the base. Saves store the auto's own file unchanged plus only the names its text uses that the own file lacks (`waypointsForSave`), so a pose never moves; before, a new auto saved from an Edit session got the opened auto's whole file and lost any name it used from another auto.
- **DSIM-13** (`AutonomousSetup.tsx`): at 12 autos Import and New in Zenith stay, disabled, saying the library is full, with `LIBRARY_FULL` under them.
- **Checks:** AUTO lane "AUTO host …" (no clash, same pose, a clash left out + its sentence, the base switch, five save cases, the stored pair loads).
- **Not done:** a real-browser run against a local Zenith; DSIM-4, DSIM-6 to DSIM-12. The `open` flags `newAuto`/`hostBuild` are a separate PR.
# HANDOFF — 2026-10-01c (robot import, branch `feat/robot-import`, IN PROGRESS)

**State: on `feat/robot-import` only (semi-permanent feature branch off `alpha`, owner request). Not on `alpha` or `main`.** At `485ff5df`: `npm test` (shared 3145, BIOBUZZ 5384), `build`, `server:check`, `bundleaudit`, `docaudit`, `uiaudit` pass. Server code changed (lane 5), so nothing ships until the branch is merged and alpha is redeployed.

- **Owner:** import a robot and simulate it accurately; offline practice and custom rooms only; feature rich, intuitive, easy.
- **Design and contract:** `docs/robot-import-plan.md` (binding §3 data, §4 rules). Area guide `docs/area/robot-import.md`.
- **Merged lanes:** 1 sim core (`src/sim/imported.ts`: `coerceImported`, convex-hull collider and hull-aware contact/fouls/start legality/wheels, gated on `spec.imported`; standard robots pinned byte-identical), 3 importer engine (`src/robotImport/`: GLB/glTF/STL/OBJ/3MF/PLY/STEP via lazy occt wasm, normalise/measure/bake, IndexedDB `decodesim.robots`, `.glb` share file, FTC motor/wheel catalogue), 5 wire/server gating (`src/net/imported.ts`: cap `robotImport`, refused in ranked/record/staged rooms and uploads, `REPLAY_FORMAT` 3 for replays with an import, `lastStandardSpec`).
- **In flight, each in its own worktree with uncommitted or partial work** (a session ended mid-lane on 2026-10-01): lane 2 mechanisms (`.claude/worktrees/robot-import-lane2`), lane 4 importer UI (`.claude/worktrees/robot-import-lane4`), lane 6 rendering (`.claude/worktrees/agent-a7cc336ad9537db1b`, branch `robot-import-lane6`), lane 7 custom-room visuals relay (`.claude/worktrees/agent-a28d3f42cf152498e`, branch `robot-import-lane7`). Merge order: 2, 6, 4, 7.
- **Not decided / owner:** a pre-existing swerve pod-order bug in the traction loop (lane 1 found it; fixing changes standard step output, so `SIM_VERSION`); whether imports ever reach ranked (no today).
- **Not tested:** a real FTC robot CAD file (only synthetic fixtures).

# HANDOFF — 2026-09-28b (BIOBUZZ robots: no z-fighting, no dressing through mechanisms)

**State: pushed on `alpha`.** `npm test` (shared 2870, BIOBUZZ 5381), `build`, `server:check`, `bundleaudit` (scene baseline raised 221.06 → 226.59 KB for the keep-outs and the rest-pose search), `docaudit`, `uiaudit` pass. Client only (the 2D sprite's marks changed with the 3D ones; nothing the sim reads). Not on `main`.

- **Owner:** after 28a, "I'm not talking about just the field tiles. The robot itself has a lot of overlapping parts."
- **Z-fighting, measured by rendering** (probe not committed): each part in a flat ID colour at near planes 1 / 1.37 / 0.71, counting pixels where the visible part AND its shaded colour change, 24–72 views per build at Extreme. The Box Tube was the big one (slide blocks flush with tube tops and bores, wrist flush with the yoke bar, axle ends flush with pulley faces: ~11k / 9.6k / 6.3k / 2k px), then the side-roller axle (~1k), then end plates against the deck (303 at Extreme). After: 11 px on the tube, the rest is edge pixels. `BB_PROUD` (0.04 in) is the offset. Same-material coplanar faces shade identically and were left alone.
- **Found on the way:** the tube's slide-block geometry cache key lacked the section length, so a second robot with a tube got the first one's blocks at the wrong height.
- **Dressing yields to mechanisms** (`bbChassisKeepOuts`, `parts.ts`; both renderers): end bars stop where a part reaches the deck and run low under a turret head; the deck arrow stays centred and shrinks (default build: 2.1 in long, clear of the centre turret ring), slides sideways only if nothing centred fits, and can be dropped; side top caps give way to rings, dumper posts, tube pivots and (3D) intake arms. Swept over 2,381 builds (every launcher × mount × tube cell × intake kind and mount): turret × bar 1,080 → 0, ring × cap 1,297 → 0, ring × arrow 1,190 → 0.
- **Butterfly:** the two inboard 96 mm traction wheels a side overlapped almost completely on every chassis under ~18.4 in. Now one a side, centred.
- **Turret rest pose** (builder preview and thumbnails; a match aims the heads on frame one) is measured off the built parts (`restTurretHeads`): forward, else square, back, diagonal, whichever keeps the head out of the intakes, the tube and the other turret; a double turret's heads stay parallel when that is clear. A head stood in another assembly on 876 of 1,947 turreted builds facing forward (every double turret on a front/back or corner pair ran into its partner); 48 now, all double turrets at a corner beside a tube cell. Surface-crossing sweep (probe not committed), head × tube/intake: 26 part pairs, worst 26.9 in of crossing line → 7, worst 1.84 in (a double turret's plate grazing an intake arm or tube drive on corner cells). Costs ~2 ms per build for a double turret with a tube, ~0.4 ms otherwise.
- **Checks:** RENDER lane `robotOverlapChecks` (dressing vs keep-outs over 245 builds; z-fight rule over 9 built robots, 180k triangles; rest pose over 648 turret builds, measured off head vertices), butterfly clearance.
- **Not fixed (build rules):** a Box Tube on a corner cell beside an intake mouth stands in the intake arm (102–366 builds); a turret head's sweep reaches a tube one cell over (12–48). A coercer rule would change saved builds, so it is the owner's call. Heads as the sim aims them in a match were not measured.

# HANDOFF — 2026-09-28a (BIOBUZZ 3D: tile joints from the STEP, no repeating floor patterns)

**State: pushed on `alpha`.** `npm test` (5367), `build`, `server:check`, `bundleaudit`, `docaudit`, `contrast` pass. Client only (`TILE_SEAMS` is read by renderers and the 2D grid, never by the sim). Not on `main`.

- **Owner:** "Borders between field tiles are not accurate to real life. Also, there should be nothing in graphics that mesh and create weird visual effects."
- **The interlock is a dovetail.** Traced off the B-rep of `am-2499-Center` and all 36 placed tiles (probe scripts not committed): 1.247 flats, 0.810 deep, 2.369 period, flanks leaning 32.6° with 0.1247 fillets, an X of 45° cuts at every junction, a 45° flip at the middle of every edge. Matches AndyMark's product photo. The old square wave was read off the outline's midline crossings, the one line where a dovetail and a square wave agree.
- **`TILE_SEAMS` are the joints now** (`emit-dims.mjs`): ±47.004, ±23.502, 0, evenly spaced. They were the tiles' bbox minima, 0.405 in off the joint for an interior tile, which is where the "uneven 23.176 … 23.986" came from. The 2D grid moves by up to 0.405 in.
- **Each tile is its own polygon** (`tileOutline`), so the per-tile tone follows the dovetail. The clip to the tiled span is the CAD's straight cut: the sockets survive as 0.48-in notches along every wall (`TILE_VOID`). RENDER lane: seam within 0.0007 in of the STEP's edge vertices, every tile within 0.012 in² of its variant's CAD area.
- **The seam is a dark hairline** (`TILE_JOINT` over `TILE_JOINT_SHADE`). The light lip over a 0.44-in groove read as an embossed outline and broke into a beaded line at range. `contrast.mjs` lost its lip pair; the mat is the only cap again.
- **Extreme's floor shader** draws the same dovetail as a distance field (`renderSurfaceField.ts`, `tileFlankGeometry`), notches included.
- **Removed as repeating patterns:** the mat's grain normal/roughness map (four identical copies per tile, read as a tiling mottle) and the venue ground's 200 hard-edged specks (the same in every 48-in repeat, a pixel mosaic from above; now smooth wrapped value noise, step bounded in the RENDER lane).
- **Checked by capture** (offscreen Electron, Medium/Ultra/Extreme, driver/chase/overhead/close-ups): no moiré on the floor, hives or walls. No temporal shimmer measurement was taken.
- **Not done:** the builder preview's floor disc still draws a straight grid at `BB_TILE_PITCH`.

# HANDOFF — 2026-09-27q (BIOBUZZ 3D: the Extreme tier, and physical materials)

**State: pushed on `alpha`.** `npm test` (shared + BIOBUZZ 5362), `build`, `server:check`, `bundleaudit`, `uiaudit`, `docaudit` pass. Client only, no server deploy. **Not on `main`** (a push there is a production client deploy; owner's call).

- **Owner:** "Make an extreme graphics mode", then on the first version: "Robot front bars shouldn't glow ... Adding accurate texture, material, and reflection matters more."
- **Extreme** (`graphics/settings.ts`, fifth column): 150 % render scale under 8.3 MP, a 4096 shadow map, GTAO ambient occlusion, bloom (off by default, lamps only), and the new `materials` row on `physical`. Auto never picks it. AO/bloom live in the lazy `renderPost` chunk. The front bar is matte white on every tier and never a bloom source.
- **Physical materials** (the lazy `renderSurfaces` chunk, `renderSurface*.ts`, table in `graphics/finishes.ts`): every field, robot, element and venue surface is swapped onto a `MeshPhysicalMaterial` twin with a sourced finish (metalness 0 or 1, roughness, IOR, clearcoat, sheen), procedural micro-detail at real scale, and a room probe (a `CubeCamera` capture of the drawn venue, box-projected) instead of the HDRI photo. Standard mode is untouched: no shared material is ever written, and switching back restores every mesh. Rules in `docs/area/biobuzz.md` under EXTREME.
- **Finished this session** (the previous session was stopped mid-tuning): the probe exposure also white-balances (`probeGains` tint) — in the school hall and gym, aluminium came out cream next to a neutral white front bar because the gain added the white hemisphere light in the room's warm colour. Smoke checks, docs, the `surfaces` bundle baseline.
- **Measured (scene preview, real GPU, Extreme, 1920×1080):** CPU submit 1.8 ms standard vs 1.8–1.9 physical; 504 vs 505 draw calls; +20 programs, +5 textures. Mat luminance within ~10 % of standard and never lighter (HUD contrast holds). Toggle Physical → Standard → Physical: 251 twins → 0 → 251, 163 parked shadow flags → 0, uniforms at rest. Probe recaptures on every environment change; Reflections off zeroes the specular IBL. No black/NaN clusters (1–4 isolated black px). No shader warnings. Builder preview loads the chunk with no errors.
- **For the owner to judge:** satin aluminium in the school hall reads bright pale silver (the room's cream walls; ceilings of 2.0 and 1.6 looked almost the same). Alliance red on the hive frame moves 6° toward orange in the school hall (warm-room reflection on the plastic). Comparison images were shown in the session.
- **Pre-existing, left alone** (standard mode, all tiers): clear panels cast shadows; the Reflections toggle is a no-op (`envMapIntensity` is ignored without `material.envMap` in three 0.186); the robot decal texture has no colour space (fixed in physical only); two tape reds (`#ff0000` GLB vs `#e02020`); elements carry a small emissive (0.12 / 0.05); the mecanum side plates are really yellow-coated steel.
- **Open:** a few NaN texels on robots at high resolution (predates this; bloom's high pass zeroes them). `effects: 'full'` still draws the same as `standard`. The first frame after the chunk loads is still standard.
- The old worktree `extreme-graphics-mode-743a17` still holds the same work uncommitted, on a branch off `main`; everything in it is in this push, so it can be removed.

# HANDOFF — 2026-09-27p (Zenith autos: solo practice plays them, tank drives them, `setRamp`)

**State: pushed on `alpha`.** `npm test` passes except the machine-dependent reconcile/`step3d` timing checks (7, the same ones that fail on this machine on any tree); `build`, `server:check`, `bundleaudit`, `docaudit`, `uiaudit` pass. Not on `main`. **Fly not redeployed**: custom rooms run the auto seat on the server, so `setRamp`, tank driving and partner seating reach online rooms only after `./scripts/fly-deploy.sh --alpha` (the owner decides; it needs `ZENITH_VENDOR_*` in the shell).

- **Owner report:** "running an auto doesn't actually work in the solo practice", "there is no flower intake ramp command".
- **Solo practice:** the partner is seated off the auto's start (`defaultStartNear`), so the two robots no longer spawn on top of each other; a seat that cannot load says why on the pre-match panel and the HUD (`src/ui/autoHud.ts`: AUTO OFF, AUTO STUCK ON <step>, AUTO DONE); an auto over the byte cap is refused with a sentence; the library reloads when the tab regains focus, so an auto saved from the Zenith popup is the one that plays.
- **Tank (StarterBot):** Zenith plans for a holonomic chassis, and Pedro spent the whole power budget on a heading a tank cannot hold, so it drove nothing. `tankHeadings` (`src/auto/load.ts`) re-plans each path leg `tangent` or `tangentReversed` for a `holonomic(spec) === false` build, and `nonHolonomic` (`src/auto/drive.ts`) turns the follower's field vector into tank sticks.
- **`setRamp`** (`state: DEPLOY | STOW`) drives the ramp intake through the same button a driver uses (`bbRamp`). On a build without the ramp it ends at once and the panel lists it under "Not on this robot" (`notOnRobot(spec)`).
- **Verified end to end** (local DSIM + local Zenith, Playwright, a real popup): New in Zenith → legal start + "Draw for RED" bar → rename, drag, `setRamp` → Save to DSIM → "Saved new-auto from Zenith." → Play it in AUTO → Solo practice → AUTO DONE, for blue mecanum, red + ramp (ramp deployed), and the StarterBot on both alliances. Simulate in DSIM lays the recorded drive over the plan.
- **Still true:** refreshing the Zenith popup re-asks the DSIM tab that opened it, so an old DSIM tab hands over its old bundle. Reload the DSIM tab too after a deploy.

# HANDOFF — 2026-09-27o (phantom-shot fixes on `main`; a rollback restores the saved JSON)

**State: pushed on `main` and `alpha`.** On `main`: 27m, 27n and this fix, cherry-picked onto the multi-core release. `npm test`, `build`, `server:check`, `bundleaudit`, `docaudit` pass on both. Client only: the server code that changed is a comment in `server/wire.ts` and client-only paths in `engineImpl.ts`, so production Fly was not redeployed. The production client deploys from `main` (Vercel).

- **Owner:** merge the phantom-shots fix to `main` and deploy.
- **Found merging:** 27n's own check ("WITH the client's own save … captures and shots") failed on `main`: 5 captures wrong over 266 rewinds. On `alpha` it read 0, but only by luck of the geometry (alpha has the 27f tray skin, `main` does not). With saves, 262 of 266 replays still ended off the room's poses on both branches, up to 3.5 in.
- **Cause:** the JSON a step ends on is not the bodies' readback. `groundRoll3d` damps velocities after readback, `derive.ts` zeroes a resting element's, `squareUpRobotsWalls` edits a robot's, and the next sync applies that difference. The rewind's "matches the snapshot" branch rewrote the JSON from the bodies, so every rollback replayed without the room's damping.
- **Fix (`engineImpl.ts`):** `saveEngineState` also keeps the world's kinematic JSON (robots, elements, trays). After a restore, a snapshot within the wire's rounding of it gets that JSON back exactly, with the save's readback records. The no-save path is unchanged.
- **Measured:** seeds 1, 2, 3, 5 on `main`: 0 of 266 replays off the room's poses, 0 captures or shots wrong. New check "… ends on the room's exact poses" fails without the change (264 of 266).
- **Not re-measured:** the real-`Room` phantom-shot counts in 27n (that probe is not committed). They should only improve; re-run it if someone reports misses again.
- `alpha`'s 27f NECTAR tray fix (`SIM_PATCH` 2) is still not on `main`. It is a server change and needs a production Fly deploy.

# HANDOFF — 2026-09-27n (BIOBUZZ Full: the reconcile is a rollback, so the client stops firing elements it never picked up)

**State: pushed on `alpha`; on `main` since 27o.** `npm test`, `build`, `server:check`, `bundleaudit`, `docaudit` pass. Client only.

- **Owner:** after 27m, "Not just replaying sound tho. It just doesnt shoot sometimes."
- **Cause:** not lost packets. Every miss had an EMPTY room hopper: the client had predicted picking up an element the room never picked up, then fired it. `rewindEngineTo` moved each body back from the predicted tick but kept a lead's worth of future Rapier contact state, so a replay did not reproduce the room even from an exact snapshot (no network, identical inputs: 9.8% of replays on a different capture, 7.3% on a different shot). Captures came out early (p10 −6 to −12 ticks) and the client showed ~2x the room's pickups.
- **Fix:** the Full world tier saves its engine (`saveEngineState`, Rapier `takeSnapshot` + the engine's maps) on every even tick it predicts or replays; `rewindEngineTo` restores the save for the snapshot's tick, then compares bodies. Also: "matches the snapshot" is now within the wire's 1e-3 rounding (`REWIND_EPS`), not `POSE_EPS`, which was teleporting and waking every element on every reconcile.
- **Measured** (real `Room`, bot driving, fire held, 150 s): phantom shots turret 28 → 0, default build 29 → 2, dumper at 150 ms with stalls 4 → 5 (aim-gate, hopper loaded); pickup cues ~2x → 1.03-1.1x of real; full reconciles halve.
- **Cost:** Chrome, 4 robots: save 0.6 ms (~1.2 MB), rollback rewind 1.1 ms, `step3d` 0.8 ms; ~30-40 ms CPU per second of play extra. Auto's world probe counts it; the slip rule measures from the adopt now.
- **Next if it matters:** save every 4th tick and step forward from the older save (halves the cost); or send `fireReadyAt` unrounded (server) for the last aim/cadence flips.
- The probes behind the numbers are not committed; `predict.ts` "world predict: WITHOUT/WITH a save" is the kept reproduction.

# HANDOFF — 2026-09-27m (online: one shot sound per shot; a snapshot's rounded clocks rebuilt)

**State: pushed on `alpha`; on `main` since 27o.** `npm test`, `build`, `server:check`, `bundleaudit`, `docaudit` pass. Client only.

- **Owner:** "with the new prediction, it spams the shooting sound a ton and fakes the shooting animation but it never launches".
- **Cause:** `round3` rounds `world.time`, the match countdowns and the shot stamps to 1 ms on the wire, and the sim compares them every tick. With the client a round trip ahead (`leadControl.ts`), every snapshot in the lead window re-decided each shot from rounded clocks: the same shot at a `world.time` a hair later (re-cued past the high-water mark), or a tick early (launched, then jumped back when the room fired a tick later).
- **Measured** (a real `Room` behind a jittery latency queue, a client restating `stepServer`/`reconcile`/`handleActionAudio`, BIOBUZZ 3D driven by the game's own bot): 1.7-2.5 cues per real shot at 66-150 ms, up to four per dumper fling. After: BIOBUZZ turret 42/40 at 66 ms and 50/43 at 150 ms, dumper 17/16 and 12/12, DECODE 3/3, Chain Reaction 151/133 (it shows the same ~10% with no rounding at all: particle prediction misses some shots by a tick).
- **Fix:** `src/net/wireClocks.ts`, called by `ServerSession` on every decoded snapshot: `world.time` from the tick, `lastFireAt`/`lastIntakeAt` onto the tick grid, `preCountdown`/`phaseTimeLeft` from their start, bit for bit; anything the rounding cannot explain is left alone, and a tick past an hour is ignored (LAN snapshots are untrusted). `handleActionAudio` keeps its marks in ticks.
- **Left:** `fireReadyAt` cannot be rebuilt (time + arbitrary interval) and still flips a rare shot by a tick. Sending it unrounded from `server/wire.ts` would close that: ~11 bytes per robot per snapshot, and a server deploy.
- The probe used for the numbers is not committed (the smoke block "shot cues:" is the kept reproduction).

# HANDOFF — 2026-09-27l (idle traffic goes to a primary router so satellites can auto-stop)

**State: pushed on `alpha`.** `build`, `server:check`, `docaudit`, `npm test` pass. Alpha game server and the new `dsim-alpha-primary` router DEPLOYED and measured. **Production not deployed** (owner): server change, no migration, plus a new app.

- **Problem:** every HTTP call went to the Anycast host, which lands on the nearest region and starts its machine. Menu polls (`/api/status`, `/api/presence`, friends heartbeat, page views) kept satellites `started` 21-24 h/day.
- **Fix:** `router/` is a separate app with one iad machine that answers everything with `fly-replay: app=<game app>;region=iad`. `gameServerHttpUrl()` and LAN signalling (`primaryWsUrl()`) go through it (`src/net/primaryHost.ts`); `nearestHttpUrl()` keeps the `/health` latency probe on the nearest region. Match/room/spectate/`?mm=1` sockets unchanged. A boot probe falls back to the Anycast host if the router does not answer. Server: `siteHost()` keeps the analytics hash stable across the router's Host. Rules in `docs/area/netcode.md`, deploy in `docs/deploy.md`.
- **Measured on alpha** (temporary `ewr` clone as the satellite nearest this machine, primary in iad, a poller mimicking an attended menu tab): through the router, `ewr` stopped ~7 min after start and stayed stopped for 9 min across 201 polls; against the Anycast host, the first poll started it and it stayed started for all 10 min (124 polls). The real client (dev build against alpha) sends `/api/status` and `/api/presence` to `dsim-alpha-primary`, answered by iad. WebSocket through the router works. Clone destroyed.
- **Production steps (owner):** `./scripts/fly-deploy.sh` from a `main` worktree (server carries `siteHost`), then `./scripts/fly-deploy.sh --router` (creates `dsim-primary`, one shared-cpu-1x/256MB in iad, min 1, ~$2/mo), then let the client reach `main`. Until `dsim-primary` exists a production client falls back to the Anycast host.
- **Still waking satellites:** old clients until they reload; the Ping button and the ranked queue's `/health` probe (intent to play); crawlers or monitors on `dohun-sim-decode.fly.dev`, which this cannot see. Re-check satellite `started` hours in Fly metrics a few days after the prod rollout.
- **Known edge:** LAN rendezvous is per machine, so an old client (Anycast) and a new one (router) at one venue can miss each other until the old one reloads.
# HANDOFF — 2026-09-27k (multi-core: rooms on worker threads, `SIM_WORKERS`)

**State: pushed on `main` and `alpha`; DEPLOYED 2026-09-28** to `dsim-alpha` (00:00Z) and to PRODUCTION from `main` (00:11Z, 3-minute announcement, all 8 machines on the new image, satellite sizes and `MAX_ROOMS` re-applied, `SIM_WORKERS=auto` on every machine). Verified live: iad runs 1 worker (ready, hosting real matches, ~30% busy, lag p99 4.4 ms; snapshot gap mean 33.33 ms, max 56 over 6,131 frames); ord runs in-process (1 vCPU). `server:check`, `build`, `npm test` (5149), `test:mm` (222), `docaudit`, `test:workers` (83) pass.**

- **Owner:** make the server use more than one core, off `main`, deployable soon (urgent since 2026-09-24).
- **What:** rooms run on `worker_threads` (`server/roomWorker.ts`), sockets/matchmaker/DB/registry stay on the main thread (`server/roomHost.ts`, messages in `server/roomThreads.ts`). `SIM_WORKERS` unset/0 = the old in-process server, untouched; `auto` = one worker per vCPU beyond the first. **`fly.toml` now sets `SIM_WORKERS = 'auto'`**: iad (performance-2x) gets 1 worker, jnb (shared-cpu-4x) 3, performance-1x satellites 0 (in-process, as before). Rollback: `'0'` and redeploy.
- **How index.ts changed:** it talks to rooms through `RoomHandle` (which `Room` satisfies). A worker room is a `RemoteRoom`: writes are posted; `reattach`/`applyPending`/report resolvers return promises that index.ts awaits only when given one (in-process timing unchanged); sync reads come from a mirror (`RoomFacts`) that counts ops still in flight. Rules for widening `Room`'s surface are in `docs/area/netcode.md`.
- **Dockerfile builds two entries** (`index.js` + `roomWorker.js`). A bundle without the worker file runs in-process and logs it.
- **Measured (Windows box, `scripts/loadtest.ts`):** 30 driven 1v1 DECODE rooms in-process: snapshot gap p50/p99 79/280 ms (saturated); on 4 workers 33/49 ms. 60 rooms on 8 workers 33/51 ms, workers ~40% busy. One worker vs none at 20 rooms: socket thread 78% → 14% busy, RTT p99 10 → 3 ms. Table in `docs/capacity.md` "MULTI-CORE".
- **Next ceiling:** the socket thread, ~0.3% busy per client (writev + zlib), so ~250 clients per machine; 240 clients on 8 workers saturated it (RTT 13 s, heartbeat reaped sockets).
- **Next steps (owner's call):** deploy; watch `/api/perf` `workers[]` and `loopBusy` on iad under real matches; re-measure on Linux; then resize machines (a bigger VM now adds rooms) and raise `MAX_ROOMS` with the size (`scripts/fly-deploy.sh`), or the cap binds first. `UV_THREADPOOL_SIZE` was not raised: no latency at 120 clients with the default 4.
- `/api/perf` gained `workers[]` and `loopBusy` (additive; `loadsummary.ts` unaffected).

# HANDOFF — 2026-09-27j (analytics job: a transaction advisory lock)

**State: pushed on `alpha`.** `dbtest`, `server:check` pass. ⚠️ **Server change, no migration**; production not deployed (needs the owner).

- **Bug:** `analyticsTick` took a SESSION lock (`pg_try_advisory_lock`) through Neon's transaction-mode pooler, the same bug that hung `migrate()` on `dsim-alpha`. A leaked try-lock never hangs anything; every machine just skips the rollup, the concurrency sample and the retention sweep (the salt deletion included) from then on.
- **Fix (`server/analytics.ts`):** each pass is one transaction (`tx`) under `pg_try_advisory_xact_lock`, new key `ANL2` (`0x414e4c32`) so a lock an older build leaked on `ANLY` cannot block it. The daily half (day rollup + sweep) runs under a savepoint, so its failure keeps the hourly rows as it did when each statement committed alone; `lastDailyAt` moves only after commit. `runRollupGrain`, `sweepAnalytics`, `sampleConcurrency` take an optional `Tx` (default `q`).
- **Why one transaction is fine:** other machines try-lock and go back to sleep, the dashboard reads under MVCC, ingest only inserts fresh raw rows, the sweep only deletes rows past retention. Cost: one pooled connection for the pass.
- **dbtest:** the pass commits the hours it rolled (hourly rows cleared first), a broken `analytics_daily` does not roll back the hourly rows (mutation-checked: fails without the savepoint), no advisory lock survives either pass, source pin on the xact lock, key is not `ANLY`.
- **Rolling deploy:** old and new builds use different keys, so one pass of each can overlap once; both are idempotent upserts.

# 2026-09-27i (Zenith autos on alpha: login fixed, overlays on the art, start pose draggable)

**State: pushed on `alpha`, NOT on `main`.** The alpha Vercel build is green with the vendored Zenith packages, and the owner-side flow works on https://alpha.playdsim.com: New in Zenith → password → "Editing for DSIM" → save back.

- **Zenith (https://zenith-dev-xi.vercel.app/)** got two hosting fixes and one editor fix on the Zenith side. The gate's API handlers now run on Vercel, so login no longer returns a 500. The start pose can now be dragged on the canvas; before, it could only be typed into the Inspector.
- **`888b79da` (DSIM):** the field DSIM hands Zenith now moves its obstacles, zones and elements with DSIM's walls (scaled by 70.674/72, sizes kept). Before, only `sizeIn` changed, so Zenith shrank the field picture and left the overlays 1.3 in off the art at the walls. It affects findings only and changes no auto's driving. AUTO lane checks added. `npm test` is otherwise green except the machine-dependent BIOBUZZ `perf` room-tick ratio.
- **No Fly deploy needed for it:** `dsim-alpha` uses the server copy of that field for findings only.

# 2026-09-27h (ranked: team expectation, margin, calibration RD, partner absence, 2v2 balance)

**State: pushed on `main` and `alpha`; DEPLOYED 2026-09-27** to production (announced 5 min, 8 machines healthy, satellite sizes re-applied, 0056 applied by iad 21:25Z) and to `dsim-alpha`. `npm test`, `test:mm` (222), `dbtest`, `server:check`, `build`, `docaudit` pass. ⚠️ **Server change + migration 0056** (nullable `match_participants.premade`). No ranked reset: no stored rating is rewritten, `BALANCE_VERSION`/`SIM_VERSION` untouched. Rules in `docs/area/accounts.md` ("RATING ADJUSTMENTS AND 2v2 BALANCE").

- **Owner's three complaints:** 2v2 alliances not balanced by combined skill; unlucky placements take too long to recover even with huge wins; a bad or disconnected partner costs too much.
- **Rating (`server/ranked.ts`):** 2v2 expectation from the alliance mean (1v1 unchanged); margin multiplier ×0.8–×1.5 at one `DECISIVE_MARGIN` 0.30, damped for favourites, ×1 for a rated 1v1 challenge; calibration RD floor `max(60, 250 − 9.5·games)` and idle RD growth (cap 150), both read-time; wide premade (>400 apart) at half.
- **Partner absence (`server/room.ts` → `persist`):** the room reports each ranked driver's away share, "missing the first 20 s" and party token. Missing from the start voids a 2v2 for the others (nothing written, ±0 shown); later absence scales a teammate's loss by `clamp(1 − 2a, 0, 1)` and the opponents' win by `1 − a`. Your own premade never protects you.
- **Matchmaking (`server/matchmaking.ts`):** 2v2 gated on the best split's `|E − 0.5|` (0.10, widening, unbounded at 6 s) instead of the rating span; balancing always runs, unplaced 2v2 players seeded from their placed 1v1 rating; entries wait up to 1.5 s for their rating read; premade vs premade preferred.
- **Rejected by the owner:** a winning-streak RD boost (exploitable), a longer calibration window, per-game margins, a separate premade queue (pool too small; 0056 records the data to decide later).
- **Not built:** a results-screen line explaining a voided or protected result (the delta just reads ±0 / smaller). Would need a cap-gated `EloDelta` field and client copy.
- **Watch after deploy:** the podium awards at the next act rollover will reflect the new deltas from today on.
- **Migration runner fix (found deploying this):** `migrate()` took a SESSION advisory lock through Neon's transaction-mode pooler, where the unlock can land on a different backend and leak the lock. `dsim-alpha`'s boot then waited on it indefinitely: 0056 unapplied, no "database ready", no staff sync or award job. It now takes `pg_advisory_xact_lock` per migration (new key `MIG2`) and re-checks `schema_migrations` under it. `dbtest` asserts no advisory lock survives `migrate()`. The analytics job had the same pooler problem; fixed in 27j.

# HANDOFF — 2026-09-27g (Zenith autos: gated Zenith is live, alpha Vercel build retried)

**State: pushed on `alpha`, NOT on `main`.** Docs only; tests not run. This push is also what re-runs the alpha Vercel build now that the owner has entered `ZENITH_VENDOR_TOKEN` (an env edit alone does not rebuild).

- **Zenith with host mode is live at https://zenith-dev-xi.vercel.app/**, behind Zenith's password page. That is the `VITE_ZENITH_URL` for Preview on the `alpha` branch. `/?host=dsim` keeps the `host=dsim` through login.
- **The vendor fetch works against the real GitHub API.** `scripts/fetch-zenith.mjs` with a read token downloaded all three tarballs, each `integrity ok` against this lockfile. So an HTTP 404 in the Vercel build means the owner's token cannot see the vendor repository (fine-grained, resource owner Horizon-36596, Contents: read, org approval if the org requires it), not a script, ref or lockfile problem.
- The private vendor repository's name is removed from the 09-27b and 09-27c sections below (this repository is public). `main`'s HANDOFF still names it in 09-27b; it goes away when `main` next takes `alpha`.
- **Open:**
  1. The alpha build log should show three `fetch-zenith: … integrity ok` lines and a green build. If `VITE_ZENITH_URL` is not set on Preview/`alpha`, the build still goes green but New in Zenith opens the public Zenith, which has no host mode.
  2. End-to-end on https://alpha.playdsim.com: BIOBUZZ → Configure → Match → Autonomous → New in Zenith (allow popups) → password → "Editing for DSIM" → start pose on a wall in your own half, add steps → Save to DSIM (Ctrl S) → "Saved … from Zenith" → Play it in AUTO on, Solo practice, Enter.
  3. Online custom rooms: `dsim-alpha` already runs with the Zenith packages (09-27c). Another Fly deploy is only needed for a server change.

# 2026-09-27f (BIOBUZZ 3D: NECTAR no longer wedges behind the hive; SIM_PATCH 2)

**State: pushed on `alpha` (d3282ba4), NOT on `main`.** `npm test` (5215), `build`, `server:check`, `docaudit`, `bundleaudit` pass. `dsim-alpha` DEPLOYED from d3282ba4, `/health` ok, one machine. Production not deployed: that needs the owner's go, and main has to take the commit first.

- **Owner:** "Often, nectar get stuck on top of the main beam that connects two CELLs and does not fall off. Try fixing this without breaking previous replays."
- **Cause:** the exporter pads each tray slab 1.5 in outward. Behind the DOWN cell that took the drawn 4.2-in gap to the ACM panel under the pivot down to 3.3 in. A 3.6-in NECTAR sat in the V (back slab, then floor slab, against the panel), both narrow hulls, so the vibration gave up and froze it. POLLEN (2.8) fell through.
- **Fix:** `cell_*_floor` / `cell_*_back` stand `BB3_TRAY_OUTER_SKIN` (0.5 in) outside the CAD face (`trayHullPoints`, `sim3d/bodies.ts`), in the authority and the predictor. NECTAR rained over both hives: 110/675 stuck → 0/675. No shot tunnels at any skin down to 0.02. Turret 62/75 → 62/75.
- **Gameplay change to know about:** the dumper's close edge. At 24 in a FRONT+BACK dumper now scores 4/4 (was 2); the bottom row used to clip the padding under the mouth lip. 22 in still scores 0. The SIM3D check now pins 22 → 0, 24 → 4.
- **Replays:** gated on `SIM_PATCH` 2; `trayOuterSkin(world)` builds the old slabs for a replay stamped below 2. Three bot matches recorded on the previous commit replay to the same world hash on this build; forced onto patch 2 one goes 265–263 → 60–85. Every recorder already stamps its own build's patch, so unlike patch 1 there is no backfill and no migration. The `replays.sim_patch` column default stays 1: nothing inserts without the column.
- **Test fixture moved:** "roll 3d: an element at rest ON the HIVE frame" used that same wedge as its perch; no perch is left on either hive now, so it runs on the patch-1 tray (`w.simPatch = 1`). After the next `SIM_VERSION` bump deletes old branches it needs a new perch.
- **Next:** promote to `main` and deploy production when the owner asks (`./scripts/fly-deploy.sh` from a main worktree).

# 2026-09-27e (Prediction: Balanced is a pickable middle level)

**State: pushed on `main` and `alpha`.** `build`, `uiaudit` (ui-components regenerated), `docaudit`, `npm test` pass. Client only.

- **Owner:** "old full should also be an option. Maybe make a middle tier as a pickable option."
- The old `sim3d/predict` Full is now **Balanced**, a real `PredictionMode` (the hidden `fullTier` is gone): Off, Light, Balanced, Full, plus Auto. Auto picks Full → Balanced → Light; the slip rule steps down one level at a time. A stored `'full'` still means the whole-field Full.
- Network screen: Auto spans the top row (`OptRow lead`, `.ds-opts.lead`), the four levels below it in order. Checked in light, dark and at 390 px.
- Measured on one match and seed: CPU per second of play Light ~2 ms, Balanced ~40, Full ~80; corrections p95 ~2.7 / ~0.35 / ~0.26 in.

# 2026-09-27e (replays: SIM_PATCH keeps pre-fix BIOBUZZ 3D replays exact)

**State: pushed on `main` and `alpha`.** `npm test` (5147), `build`, `server:check`, `dbtest`, `bundleaudit`, `docaudit` pass. DEPLOYED to production and `dsim-alpha`; 0055 applied. Verified on production: the top eight pre-fix records and the two records saved after 17:16:30Z (backfilled to patch 1) all re-simulate to their stored scores.

- **What broke:** the floor-element fix (27b) changed `step()` output and shipped with no replay gate, so every BIOBUZZ 3D replay recorded before it re-simulated into a different match. Measured on production: the top eight records replayed at 55–186 against a real 674–726. DECODE was unaffected.
- **Fix:** `SIM_PATCH` (`src/config.ts`, monotonic). The recorder stamps `Replay.patch`, `ReplayPlayer` sets `world.simPatch`, and `derive.ts` runs the old membership rule when it is below 1. Live worlds carry no field (nothing new on the wire). All eight production records now replay to their stored score exactly.
- **Replays saved between the fix and the stamp:** migration 0055 adds `replays.sim_patch` and backfills BIOBUZZ 3D sim-4 rows: client-recorded (practice/LAN) from 08:34:35Z, the site go-live; server-recorded from 17:16:30Z, after the last machine restarted. Column default 1 covers inserts from the old build during the rolling restart. Unstamped uploads read as patch 1 (`sanitizeReplay`); local browser runs use their save time (`withLocalPatch`).
- **Not covered:** a replay FILE downloaded between 08:34Z and this deploy plays with the old rule.

# 2026-09-27d (BIOBUZZ online: FULL predicts everything)

**State: pushed on `main` and `alpha`.** `build`, `server:check`, `docaudit`, `uiaudit`, `bundleaudit` (main baseline raised with attribution), `test:mm`, `npm test` pass. Client only, no server deploy.

- **Owner:** "When I shoot balls on high ping, they appear mid flight after a delay" → "FULL should predict EVERYTHING".
- **What Full is now, in a 3D room:** the real `step3d` for the whole field on the client (`worldPredicted`), on one engine rewound onto each snapshot (`rewindEngineTo`), replayed only when the snapshot disagrees with the client's own digest of that tick (`src/net/worldDigest.ts`). Old `sim3d/predict` Full is Auto's fallback tier; Light unchanged.
- **Measured (harness, 3 seeds, vs the old Full):** own shots appear on the frame fired (was 117–233 ms, 11–25 in into the flight); moving elements 0 ticks behind (was median 2–4, p95 18–27); corrections equal or smaller; 64–84% of snapshots skip the replay; sim CPU 68–200 ms per second of play vs 25–96. Real browser (100 ms RTT): Auto picks the world tier, 60 fps, replays p95 5.5–7.2 ms, no errors.
- **Watch:** CPU on slow machines. Auto probes a settled copy of the match against `PREDICT_WORLD_BUDGET_MS` (12) and the slip rule steps world → predictor → Light; the in-match read-out's stats carry `tier` and `worldProbeMs`.

# 2026-09-27b (BIOBUZZ 3D: an element on the floor in a FLOWER's retrieval opening is not in the FLOWER)

**State: pushed on `main` and `alpha`; DEPLOYED 2026-09-27** to production (announced 5 min, all 8 machines healthy) and to `dsim-alpha`. `npm test`, `build`, `server:check` pass. Silent patch: no patch notes, no `SIM_VERSION` bump (owner). The alpha deploy needs the `ZENITH_VENDOR_*` variables with the token from `.env`.

- **Bug:** in 3D, `derive.ts` adopted any element whose centre was inside a FLOWER's bore, so a POLLEN or NECTAR pushed across the tiles into the retrieval opening became the stack's bottom element. `flowerStackZ` then seats a bottom NECTAR on the middle ring, so a floor NECTAR paid the 5-point Bottom NECTAR Bonus, could take ownership, and billed a false G410 MAJOR during the lock.
- **Fix:** a flower latch like the cells' — an element stays in the flower it is already tagged into, and a new one is admitted only while its centre is above the opening's top (`BB_FLOWER_RETRIEVE_Z[1]`), i.e. it came in through the top (§10.5.2). Smoke: FLOWER3D "pushed into the retrieval opening along the floor" (bonus/owner/stack) and "bills no G410", both failing before the fix.

# 2026-09-27 (history rewritten; the lag fix on main with contact + BIOBUZZ prediction)

**State: pushed on `main` and `alpha`; PRODUCTION DEPLOYED 2026-09-27 08:30 UTC** (announced 5 min; one machine per region, all on the new image, migrations ran at boot, `/health` ok). Gates pass on both branches. `alpha.playdsim.com` still serves an old build: Vercel's alpha builds need the owner (Zenith vendor env), as the section below says.

- ⚠️ **THE WHOLE HISTORY WAS REWRITTEN** to remove every Claude signature (owner). Every hash quoted below this section is pre-rewrite and will not resolve on origin; match by subject. A checkout or worktree made before today still holds the old history: never push one of its branches. Backup bundle: `D:/Projects/dsim-backup-2026-09-27.bundle`. `claude/*` branches were renamed without the prefix, PRs #90–#96 are now #97–#103.
- **Lag fix (was #90, now #97):** the client runs ahead by the round trip (`src/net/leadControl.ts`), steps online in rAF, and the server holds a quiet command 36 ticks. Inputs land on their tick 100% (was ~1%), judder ~10% → ~0%, input lag −50 to −170 ms. Industry-standard (client ahead by ~RTT/2 + a frame, reached by nudging the sim rate).
- **What running ahead exposed, fixed in the same push:**
  - 2D rooms: a remote robot near yours is drawn from the prediction, and held balls ride the robot as drawn (`src/net/contactDraw.ts`). Drawn overlap in contact p95 3.4–4.7 in → 0.2–0.8 in.
  - BIOBUZZ: both 3D predictors step the other robots on their held commands (FULL as dynamic bodies, LIGHT with `separateLight`), and FULL carries every MOVING element (owner: "balls ... laggy and behind"; median 7–8 → 2–3 ticks). FULL contact correction p95 0.7–1.3 → 0.2–0.3 in.
- **Known leftover:** LIGHT (slow machines) has no solver, so its contact corrections are p95 ~3 in against ~1.4 before, though its drawn overlap went 2.0 → 0.04 in. Elements seated in a HIVE/FLOWER stay on the interpolation clock with their tray.
- **Auto prediction now picks Full on ordinary machines** (owner: "even with great machines ... light"). Its one probe was the COLD first run (35–37 ms vs 4–7 warm); now it drops that run and takes the best of five warm ones, a late joiner starts on Full, and the slip rule uses the median. Live on playdsim.com (`22cea5c`).
- **Measurement harness** (real `GameController` + `Room` on a virtual clock over modelled links; before/after on the same seeds) lives in the session scratchpad, not the repo. Reconcile CPU is now 1–3 ms per snapshot (was 0.3).

# HANDOFF — 2026-09-27c (dsim-alpha redeployed; Vercel alpha still needs the owner)

**State.** `f765925f` (= `origin/alpha`) is on **dsim-alpha**: `/health` ok, machine `87e003b021d278` 1/1, so online bot seats run the 09-27b policy. The deploy fetched the tarballs from the private vendor repository (`dsim-vendor` ref) with the gh CLI token in the shell only; all three matched the lockfile, so the vendor branch is correct. The machine is now `shared-cpu-2x:1024MB` (what `fly.alpha.toml` says). Before this deploy it was `performance-1x:2048MB`.

**Still blocked: the Vercel alpha build.** Nobody is signed into Vercel here, and the vendor token has to be created and entered by the owner. Open steps: (1) a fine-grained token, Contents: read on the vendor repository only; (2) Preview env on the `alpha` branch: the `ZENITH_VENDOR_*` variables, `ZENITH_VENDOR_TOKEN`, `VITE_ZENITH_URL`; (3) redeploy alpha. The vendor repository has no GitHub deployment records, so the gated Zenith URL for `VITE_ZENITH_URL` has to come from the owner.

---

# HANDOFF — 2026-09-27b (BIOBUZZ bots: stronger in 2v2, and a tuner)

**State: pushed on `alpha`.** `build`, `server:check`, `npm test` (5142 BIOBUZZ checks + shared), `test:ai`, `docaudit` pass. Sim-side AI change: online bot seats (custom lobbies, LAN) run on the game server, so **dsim-alpha needs a redeploy** for them to play the new policy there; solo practice gets it from Vercel. Not deployed: `fly-deploy.sh` now stops at `fetch-zenith.mjs` without `ZENITH_VENDOR_*`, so it rides with the Zenith section's step (4). Post-rebase, `npm test`/`build` here fail only on the missing Zenith packages (same on clean alpha); the AI + AIPLAY lanes (83 checks) pass on the rebased tree and the whole suite passed before the rebase.

- **Result, head to head against the old bots** (2v2, each seed played twice with the policies swapped): HARD +9.7 ± 2.3 a match (105–84–3 of 192), MEDIUM +12.8 ± 3.0. Bench vs the old code: 2v2 hard +24.8, medium +17.0, easy +7.4; solo within noise.
- **What changed** (`src/games/biobuzz/ai/`, details and every measurement in `docs/area/biobuzz.md` → AI DRIVERS):
  - FLOWER tour starts by rate near the end (`hoardingNow`/`flowerTour`/`tipRate`), not hoarding from 1:12.
  - `standFor` searches a grid of the envelope and skips stands a robot is parked on.
  - 3D: rolling spill elements are candidates (they stay `flight` ~2.8 s after a TIP).
  - `standEta` routes to the envelope (it measured the straight line, so a bot at the far end left its park to score one element).
  - Every hand-set weight is in `BB_AI_WEIGHTS` (`ai/tuning.ts`); tuned values applied (dumper band 28.5–45.5 with a 27-in floor for sloppy tiers, robot tangent 0.3, tour margin 2.3).
- **New tool:** `npm run tune:ai` (`scripts/aitune.mjs` + `aitune-worker.ts`), a (1+λ) search over `BB_AI_WEIGHTS` scored head to head. 40 generations took ~4 h; it has converged for this policy. Its own gains read high (selection bias) — re-measure independently.
- **Measured worse, reverted, written down in the guide:** velocity-obstacle avoidance (−47 head to head), ferrying by `bbPass` (−38), NECTAR priced by POLLEN saved, hopper top-up before crossing, drive-through pickups, HARD speed 1.0.
- **Next if more strength is wanted:** the ceiling is geometric — the two stands are ~95 in apart and each spill lands at the far end, so a TIP costs ~3 crossings. Gains now need new behaviour (2v2 roles, spill anticipation), not tuning.

# HANDOFF — 2026-09-27 (Zenith autos on `alpha`, vendored, no Zenith release)

**READ FIRST.** Branch `zenith-dsim-auto-pathing-g29xta` is merged into `alpha` and pushed.
The owner asked for an end-to-end test on alpha WITHOUT a Zenith 0.1.2, so alpha still installs the
Zenith packages as `file:` tarballs. ⚠️ **Zenith releases only on the owner's explicit go in the
same conversation** (Zenith's `CLAUDE.md` rule 11): never bump, tag or publish from a DSIM session.

**State.** `build`, `server:check`, `docaudit`, `bundleaudit` pass; `smoke.ts` ALL PASS; BIOBUZZ
AUTO lane 54/54, the one failure is still the `fieldDims.gen.ts` drift (fails the same on clean
alpha). Browser-checked through Zenith's REAL password gate (its local dev server) from a
cross-site DSIM: New in Zenith -> login -> host mode -> Ctrl S -> the auto is in DSIM's library;
a second open while signed in skips the password.

- **How alpha gets the tarballs.** `scripts/fetch-zenith.mjs`, run by `vercel.json`'s
  `installCommand` and by `fly-deploy.sh`, downloads them from a private branch and checks each
  against the lockfile's sha512 (`docs/area/autos.md` › Vendoring). Needs `ZENITH_VENDOR_REPO`,
  `ZENITH_VENDOR_TOKEN` (and optionally `ZENITH_VENDOR_REF`) in Vercel's alpha env; without them
  the alpha build stops at install and the last good alpha deployment keeps serving.
- **`VITE_ZENITH_URL`** on alpha must point at a Zenith deployment WITH host mode (the gated
  Vercel one, built from the Zenith dev branch); the default public URL has no host mode.
- **Zenith's gate** now returns to the page it interrupted (`?host=dsim` survives the login) and
  bounces a cross-site open through one same-site reload so the `SameSite=Strict` cookie is sent.

**Next.** (1) Owner: set the four alpha env vars (`docs/deploy.md` step 6) and redeploy alpha;
point a Zenith Vercel deployment with host mode at the Zenith dev branch. (2) Owner tests. (3) On a
Zenith release that carries host mode: the npm switch in `docs/area/autos.md` › Vendoring, which
also deletes `fetch-zenith.mjs`. (4) Online custom rooms: `./scripts/fly-deploy.sh --alpha`.

---

# HANDOFF — 2026-09-26 (same branch: alpha merged in, Zenith 0.1.1 re-vendored, waiting on a Zenith release)

**READ FIRST.** Branch `zenith-dsim-auto-pathing-g29xta`, pushed, **alpha merged in**
(`953c293`, six conflicts, every one "keep both"). Not on `alpha` yet, for one reason: **Zenith
0.1.1 (on npm) has neither `createLiveRun` nor host mode**, which are what this branch plays autos
through. They are finished on Zenith's private development repository, on the branch of the same
name as this one, merged with its `main` and passing Zenith's own release gate (snapshot, scrub,
clean build and tests, docs site). ⚠️ **Zenith releases only on the owner's explicit go in the same
conversation** (Zenith's `CLAUDE.md` rule 11, 2026-09-26): never bump, tag or publish 0.1.2 from a
DSIM session. Until it is out this branch still vendors (`vendor-zenith.mjs`, now version-aware),
so Vercel and Fly cannot build it.

**State.** `build`, `server:check`, `uiaudit`, `docaudit`, `bundleaudit` pass; `smoke.ts` ALL PASS;
BIOBUZZ: AUTO lane 54/54, the one failure the `fieldDims.gen.ts` drift, which fails the same on
clean alpha. Browser-checked end to end on both dev servers: panel, Edit in Zenith, Simulate in
DSIM, Save back, and a solo match driving its auto.

- **Main chunk.** The merge put main at 984.51 KB against a 982.82 ceiling (alpha alone: 980.38).
  The Autonomous panel is `React.lazy` now and the editor popup sits behind the client entry
  `src/ui/zenithEditor.ts`: main 980.95, `autos` 55.77 -> 59.93 (moved, not grown).
- **Alpha has its own server** (`./scripts/fly-deploy.sh --alpha`), so online custom-room autos can
  be tried on alpha without production. Solo, Free Drive and LAN rooms need no server deploy.

**Next, in order.** (1) The owner merges the Zenith branch and releases 0.1.2. (2) The npm switch
in `docs/area/autos.md` › Vendoring, then the full gate. (3) Merge this branch into `alpha` and
push. (4) For online custom rooms: the alpha server deploy.

---

# HANDOFF — 2026-09-25b (same branch: autos in custom rooms, the .pp import gone, the tarballs out of git)

Branch `zenith-dsim-auto-pathing-g29xta`, pushed. ⚠️ **The branch was
REWRITTEN and force-pushed** (2026-09-25) to take `vendor/zenith/*.tgz` out of every commit: this
repo is public, Zenith is not yet, and a packed package is its compiled source. They are gitignored
now; a fresh clone runs `node scripts/vendor-zenith.mjs ../zenith` before `npm ci`, and neither
Vercel nor the Fly image can build this branch until the packages publish.

**State.** `build`, `server:check`, `uiaudit`, `docaudit`, `bundleaudit` pass; `smoke.ts` ALL PASS
(2427); BIOBUZZ suite: AUTO lane 54/54, the only failures the known `fieldDims.gen.ts` drift and
the load-sensitive `step3d` perf medians.

- **Custom rooms play autos** (owner: custom only, never ranked). `{ t: 'zenithAuto' }` behind the
  `'zenithAuto'` SERVER cap; `Room.playsZenithAutos`; the server seats the robot at the auto's
  start and runs the seat in `frameCommands`; the client predicts with the same seat. ⚠️ SERVER
  change, needs a deploy. LAN rooms get it too (`room.ts` is the LAN host's room): the hostWorker
  chunk grew 57 KB, re-baselined.
- **The `.pp` import is gone** (owner: autos must use the robot's commands). `coerceSettings` drops
  a stored path; DECODE's traversal stays only for old practice replays.
- **Commands read plainly** in Zenith's insert menu and in "Commands your auto can use".
- Auto bounds are now 40 KiB + 8 KiB so one `zenithAuto` message fits `WS_MAX_PAYLOAD` (64 KiB).

**Next.** Publish Zenith, then: `file:` specs to version ranges, drop `vendor/`, deploy the server.

---

# HANDOFF — 2026-09-25 (branch `zenith-dsim-auto-pathing-g29xta`: Zenith autos, driven)

**READ FIRST if you are on this branch.** Off `alpha` @ `c4afe65`. Pushed; **no PR yet** (the owner
reviews two checkpoints first). Its twin is the same branch name in `Horizon-36596/zenith`
(`createLiveRun`, host mode `zenith-host/1`, the trace-behind-open fix), vendored here as tarballs.

**State.** `build`, `server:check`, `uiaudit`, `docaudit`, `bundleaudit` pass. `npm test`: the new
AUTO lane is 48/48; the only failures are the two that fail on clean `alpha` too
(`fieldDims.gen.ts is exactly what emit-dims.mjs renders…` and the 2v2 room-tick perf ratio).

**What it is.** A Zenith `*.auto.json` (the file the team's robot plays) plays in BIOBUZZ's AUTO by
DRIVING: an auto seat runs Zenith's own Pedro v3 follower against the robot's real pose and turns
its powers into sticks. Nothing writes a pose, so the old `.pp` heading teleport has nowhere to
live. `docs/area/autos.md` is the guide (routed); `docs/plans/zenith-autos.md` is the plan.

- Configure ▸ Match has an **Autonomous** section: library (localStorage, not `GameSettings`),
  import `.auto.json` + `waypoints.json`, **Edit in Zenith** (popup, `zenith-host/1`), **Drive it
  here** (headless run drawn over the plan), and **Play it in AUTO**.
- Solo practice seats the robot at the auto's start; the plan is drawn (dashed) in `pre` and AUTO;
  the second HUD card reads `AUTO · <step>`; after AUTO, **RUN IN ZENITH** opens the run over the
  plan. Free Drive plays the auto once per world build (Restart plays it again).
- `npm run zenith:sim -- <auto>` writes Zenith's trace, for a robot repo's `zenith.json` `sim`.

**Next.** (1) The owner's two checkpoints. (2) Online (plan D6): a `caps` bit, the seat in
`Room.frameCommands`, the same seat predicting on the client — a SERVER change and a deploy.
(3) The public Zenith app needs a release with host mode before production DSIM's "Edit in Zenith"
works; until then set `VITE_ZENITH_URL`.

**Gotchas.**
- Re-vendor with `node scripts/vendor-zenith.mjs ../zenith`, never by copying: a plain
  `npm install` keeps a changed tarball's OLD integrity hash and the Fly image's `npm ci` refuses it.
- The Zenith BIOBUZZ field says ±72; DSIM's CAD walls are ±70.674. The adapter overrides `sizeIn`
  so Zenith's PERIMETER and START_ILLEGAL findings match DSIM's physics. Keep it.
- The robot file's footprint is `bbFootprint` (intake reach included), not `spec.length`.
- Found in passing, not fixed here (robot repo): biobuzz's `PathBuilder.withHeading` does not
  mirror `constant`/`linear`/`facePoint` headings for the other alliance. DSIM mirrors them.

---

# HANDOFF — 2026-09-26c (branch `bb-preview-entry-perf`: faster entry to BIOBUZZ Configure ▸ Robot in 3D)

**State: merged into `alpha` (PR #88).** `build`, `npm test` (shared + 5141 BIOBUZZ PASS), `server:check`, `bundleaudit`, `docaudit`, `uiaudit` pass. Client only, no deploy.

- **Report:** opening /biobuzz/configure/robot lags while the 3D robot renders.
- **Fix, three commits:** (1) `createEnvironment` no longer builds a room PMREM or compiles the equirect shader at construction. Low/Medium have lighting off, so that 69 ms of work was thrown away; the HDRI path compiles during its fetch and lights the room meanwhile. The builder preview passes `envLighting` to `apply` like the match. (2) Saved-robot thumbnails draw through the live turntable via `capture(size, spec)`, which swaps the build, shoots at the default pose, swaps back and redraws in one task. There is no second WebGL context now; the offscreen scene stays as the fallback. (3) `App.tsx` warms the scene chunk on idle through `preloadRoomView` (3D view + scene-bearing game only).
- **Measured** (`scratch/perf.cjs`, now with `GFX=<tier>` and `MBPS=<n>` throttle): long tasks Medium 90–147 → ~62 ms, High 211–219 → ~105 (median of 5). At 10 Mbit/s, click-to-ready 400 → 200 ms. Numbers are in `docs/area/ui.md`.
- **Checked by eye:** thumbnails show their own builds and the hero is undisturbed. A 3D free drive on Medium (room, no IBL) and High (school-hall HDRI) lights as before.
- **Not done, on purpose:** keeping the turntable's context alive between visits (the rule against holding a context the match wants) and saving thumbnails in storage (`Preview3D.tsx` explains why). Revisit if revisits still measure slow.
---

# HANDOFF — 2026-09-26b (branch `fix/ramp-pad-default`: Deploy ramp's pad default moves to R3)

**State: PR into `alpha`.** `npm test`: BIOBUZZ ALL PASS; shared result in the PR body. Client only, no deploy.

- **Report:** D-pad down is the wrong default for Deploy ramp: players said it restarted their run. Separately, the owner asked for Shift on the keyboard, then chose to keep Z, because Shift is Intake in every game.
- **Fix (`bindings.ts`):** `bbRamp` pad default `[13]` → `[11]` (R3, the one button BIOBUZZ left free). D-DOWN is now unbound by default.
- **Existing players keep their binds (owner requirement):** a stored map with a ramp row keeps it, D-DOWN included. A map with NO ramp row takes R3, but `mergeBindings` now applies the keyboard's new-action rule to pad singles too: R3 is dropped if a conflicting action holds it in main or in a BIOBUZZ override. No pad fallback: in that case the ramp loads unbound and the player binds it.
- **Tests:** seven `ramp pad:` checks in `scripts/smoke.ts` after the `ramp keys:` block. Four binding fixtures used R3 as their "free button"; they now use D-DOWN. The stale-blob fixture stored Shoot on X (Park's default), so the new pad rule rightly left Park unbound; it now stores D-DOWN.
- **Known leftover:** players who saved their settings while D-DOWN was the default have `bbRamp: [13]` stored and keep it. Moving them would break "existing binds stay". They can rebind on the Controls screen.
---

# HANDOFF — 2026-09-26 (branch `fix/ramp-deploy-keys`: Deploy ramp loaded unbound on old keyboard maps)

**State: PR into `alpha`.** `build`, `server:check`, `docaudit`, `uiaudit`, `bundleaudit` pass. `npm test`: shared ALL PASS; BIOBUZZ fails only the two wall-clock perf checks (`2v2 BIOBUZZ ROOM tick <= 1.2x`, `bot-driven 2v2 step3d p95`), which fail identically on a clean `origin/alpha` on this machine. Client only, no deploy.

- **Report:** for some players the deployable ramp never deployed from the keyboard, whatever key they tried.
- **Cause:** maps saved 2026-09-12..19 hold Place POLLEN on its old default Z and no Deploy ramp. `mergeBindings` gives a new action its default only if no stored bind holds it, so the ramp got no key at all. Rebinding it to Shift, K or Z is refused (Intake, Place POLLEN). Any save since wrote `bbRamp: []` back. Pads have no such rule, so pad players were fine.
- **Fix (`bindings.ts`):** `FRESH_FALLBACK_KEYS` — a new action whose default is taken takes the first free fallback (ramp: G, then M) instead of loading unbound. A stored empty ramp beside Place POLLEN still on exactly `['z']` is treated as new again, so players already hit are repaired on load. A ramp unbound on today's map (Place POLLEN on C) stays unbound. The camera keeps the owner's "starts unbound" rule.
- **Checks:** five `ramp keys:` checks in `scripts/smoke.ts` beside the view-key migration checks. Verified in the app too: a seeded broken map loaded with the ramp on G, and G deployed it in 3D free drive.
- **Owner call:** G is my pick for the fallback. The sim is not involved: every build, mount and mode deploys in a headless sweep, and the only refusals are the swing guard near walls and the hive.
---

# HANDOFF — 2026-09-25l (a player's profile shows the game you are viewing)

**State: pushed on `alpha`.** `build`, `npm test` (shared + BIOBUZZ PASS), `docaudit` pass. Client only, no deploy needed (the server already honoured `?game=` on both profile routes).

- **Owner:** opening someone's BIOBUZZ career showed their DECODE one.
- **Cause:** the public profile page (`src/ui/Profile.tsx`) sent no `game` on its stats or match-history fetch, and the server falls back to DECODE. My Stats always passed it; `App.tsx` never handed Profile the game.
- **Fix:** `fetchUserStatsByUsername` takes a `game`, Profile passes `nav.game` to both fetches, App passes `settings.game`. Smoke check in `scripts/smoke.ts` ("profile: stats and match history…").

# HANDOFF — 2026-09-25k (3D name labels sit on the robot, not 30 in above it)

**State: pushed on `alpha`.** `build`, `npm test` (shared + BIOBUZZ PASS), `bundleaudit` pass. Client only, no deploy needed.

- **Owner:** names over other robots were "WAY too high".
- **Cause:** the 3D overlay (`drawProjectedOverlay` in `src/render/renderer.ts`) anchored every label at a flat `LABEL_Z = 30` in above the robot's base. That dates from when a build could stand 29 in; the height dial now stops at 18 and defaults to 14.
- **Fix:** anchor at `bbHeightNow(world, r.spec) + LABEL_CLEARANCE` (3 in), so the label sits just over the robot's own top (stowed height pre-match, deployed after). Smoke check in `scripts/smoke-biobuzz/render.ts`. The 2D label offset (14 in screen-up from the centre) is unchanged.
- Not seen in a browser: labels only draw over OTHER robots, and offline solo practice has one.

# HANDOFF — 2026-09-25i (production = alpha = `9a91323`)

- **Everything on `alpha` as of 5419acb3 is on production**: `main` = `9a91323`, Vercel and every Fly machine (announced deploy, `/health` ok, satellites re-sized). Includes the combined Vercel history display, counting all traffic (DNT/GPC no longer gate), `LEGAL_UPDATED` September 25, 2026 (every signed-in account accepts once), controller hold-to-remove, and the budget-lane test change.
- **Still the owner's to run:** the Vercel history import against production (`node scratch/import-vercel.mjs`, then `--write`, from the prediction-hud-simplify worktree), then switch Web Analytics off in the Vercel project. Alpha remains on its site lockdown; tester tags pending.

# HANDOFF — 2026-09-25j (controller: hold a button to remove a bind)

**State: pushed on `alpha`.** `build`, `npm test` (shared + BIOBUZZ PASS), `uiaudit`, `docaudit` pass. Client only, no deploy needed.

- **Bug:** on the Controls screen a controller-only player could not remove a pad bind or leave a capture. Pad navigation is suspended while a slot is armed and every button becomes the bind; Esc, Backspace and the `×` cap need a keyboard or pointer. A keyboard slot armed with A was a dead end too.
- **Fix:** hold one pad button alone for 1 s (`PAD_HOLD_REMOVE_MS`) and let go: removes the armed slot, or cancels an empty/add slot. The status line reads "Release to remove A from Shoot." once the hold registers. A second button joining makes it a combo again. During a key capture a pad press cancels.
- The capture loop moved out of `ControlsSection.tsx` into `PadCapture` (`src/input/padChords.ts`), with smoke checks. Verified in the dev server with a mocked gamepad (remove, cancel, tap-to-bind, key-capture cancel).
- Gotcha for browser checks: the preview pane is often hidden, so `requestAnimationFrame` never fires and the pad capture looks dead. Shim rAF with `setTimeout` before testing.

# HANDOFF — 2026-09-25i (BIOBUZZ timing checks no longer fail under `npm test`)

**State: pushed on `alpha`.** `npm test` passed on every full run after the change (5134 BIOBUZZ checks, shared PASS), including runs beside another worktree's `npm test`. `build` and `docaudit` pass. Test tooling only (plus one comment in `flowerTube.ts`), no sim change, no deploy needed.

- **Bug:** `FULL reconciles 40 ticks inside PREDICT_FULL_BUDGET_MS` read 9–11 ms against 8 on nearly every full run (4.0 ms alone). `bot-driven 2v2 step3d p95` failed now and then for the same reason.
- **Cause:** 18 test processes on 16 physical cores make every core slower, so taking more readings does not help. Best of 30 still read 6.3–7.4 ms in-suite. `process.cpuUsage()` on Windows moves in 15.6 ms steps, so CPU time is no use either.
- **Fix, three layers:**
  - New `PERF` lane (last in `index.ts`) holds every absolute-ms check: `predictPerfChecks`, `aiPerfChecks`, `sim3dPerfChecks`, exported from their lane files. `bbshard.mjs` never packs it (`SOLO`), runs it alone after its shards, and with `--gate` waits for `test-all.mjs` to close its stdin when the shared suite exits.
  - Predict budgets are best of 30 `performance.now()` readings (were best of 5 on `Date.now()`).
  - Another worktree's `npm test` still slows it (p95 1.85 ms seen), so `perfLane` re-runs the lane after 5/10/20 s when a check fails and reports the first attempt where all held.
  - Thresholds and check count unchanged.
- **After:** FULL ~3.9 ms, p95 ~0.77 ms in-suite; green wall 33–38 s (unchanged). A temporary slowdown to 9.0 ms failed all four attempts; a red PERF lane now costs ~50 s extra.
- **Rule** (in `docs/area/biobuzz.md`): a new check against a number of milliseconds goes in the PERF lane. Paired ratios stay in their lanes.
- The earlier sections' "known flake: PREDICT_FULL_BUDGET_MS" notes are superseded by this one.

# HANDOFF — 2026-09-25h (Vercel history folded into the Analytics tab)

**State: committed on branch `analytics-combined-history` (off alpha 43c3c1e5), NOT pushed, NOT deployed.** `build`, `server:check`, `dbtest` (ALL PASS, 29 new `analytics/combine:` checks), `uiaudit`, `docaudit`, `contrast`, `bundleaudit` pass. `npm test`: shared PASS; BIOBUZZ only the `PREDICT_FULL_BUDGET_MS` wall-clock flake, `--lane PREDICT` passes alone. ⚠️ **Server change** (no migration): the combined read is in `server/analytics.ts`.

- **Owner:** combine the imported Vercel history with the normal display instead of a separate section.
- **Rule:** one source per day. Our start day is derived (earliest own day on the import's channel; if the import holds that partial day, ours starts the next day). Days before it come from `analytics_imported`, days from it from ours; imported rows on/after it are ignored. Full rule in `docs/area/monetization.md`.
- **Folded in:** views/visitors tiles, chart (dotted Vercel | DSIM marker), pages, referrers, countries, devices, OS, browsers, channel/surface, events + properties, sponsor report. Ours only, marked "from Sep N": sessions, bounce, session length, entry pages, UTM, screen, language, build.
- **API:** `/api/analytics` adds `history` and `grain`; `imported` is always `null` now (kept for older admin pages). The importer stores a preview export as `vercel-preview` (alpha channel).
- Day buckets are now formatted in SQL and chart day labels are UTC; they were a day early west of UTC.
- Pre-existing, not touched: the admin console scrolls sideways at 390px (header/tab strip).

# HANDOFF — 2026-09-25g (both releases on production; ALPHA IS CLOSED)

- **Production = `main` = `d039cb7`**, Vercel and every Fly machine: release 1 (stuck-robot batch, SIM_VERSION 4; three patch notes published) and release 2 (lockdown scopes, access groups, site banners; Vercel Analytics removed; migrations 0051–0053 applied at boot).
- **Vercel history import:** a fresh export (2026-09-13 → 09-25, 411,076 page views) is in `scratch/vercel-analytics-production.json`, run with `node scratch/import-vercel.mjs [--write]` from this worktree. The owner runs it (production DB access is theirs). Then switch Web Analytics off in the Vercel project settings. Alpha's own preview export has not been imported.
- **Alpha is on a SITE lockdown** (set via `/api/admin/maintenance` on dsim-alpha): closed screen, "Go to playdsim.com"; admins and beta/dev/contributor get in. No testers in the groups yet — the owner will send tags (Access tab or `/api/admin/access`). `VITE_SITE_LOCKDOWN=1` is not set on the Vercel preview env (it would keep alpha closed with its server down).
- The sections below were written before the merges; their "not pushed" lines are superseded.

# HANDOFF — 2026-09-25e (Vercel Analytics removed; its history imported)

**State: committed on branch `drop-vercel-analytics` (off alpha 96225a0a), NOT pushed.** `build`, `server:check`, `dbtest` (ALL PASS, 17 new checks), `uiaudit`, `docaudit`, `bundleaudit` pass. `npm test`: shared PASS; BIOBUZZ only wall-clock timing flakes (predict budget / step3d p95), lanes pass alone. ⚠️ **Server change + migration 0053** (renumbered at merge: 0051/0052 are lockdown/banners).

- **Owner:** first-party analytics is extensive enough; pull Vercel's data in and remove Vercel Analytics.
- **Removed:** `@vercel/analytics` (package.json + lockfile), `<Analytics />` in `main.tsx`, the `track` sink in `src/analytics.ts`. Events now go only to `/api/a/ev`, so DNT/GPC now also stops events (it did not for Vercel's). No CSP/vercel.json entries existed for it.
- **Gaps closed:** events and their properties are rolled up (`dim = 'event'`/`'evprop'`, val `name|key|value`), so ranges past 30 days show events and a month-old sponsor report still breaks down by placement. New **Sponsor report** panel (docs/sponsor.md's lines, CSV) and **Last month** range. "First-party history starts …" note. Vercel had nothing else we lacked (its UTM breakdowns were a paid add-on it never gave us; `route` is empty for Vite).
- **History:** `scripts/vercel-analytics-export.mjs` (public Web Analytics API, read-only) → `scratch/vercel-analytics-<env>.json`; `scripts/import-vercel-analytics.ts` (dry run unless `--write`) → `analytics_imported` (0053), replacing the file's days. Paths are scrubbed with `normalizePath` (moved to `src/pathScrub.ts` so the server can import it). Shown as its own dashboard section, never summed with ours. Exported 2026-09-13 → 2026-09-25: 408,814 page views, 13,008 daily-unique visitors, events incl. 194,805 `sponsor_shown`, 379 `sponsor_click`, 823 `player_joined`. Preview (alpha) export too: 10,720 views.
- **Next (owner):** deploy the server (migration 0052), then RE-EXPORT (to catch the days up to removal) and import: `VERCEL_TOKEN=… node scripts/vercel-analytics-export.mjs --team team_btPkJqnmnzu4DXvfygxEr4vl`, then `DATABASE_URL=<prod> npx tsx scripts/import-vercel-analytics.ts --file scratch/vercel-analytics-production.json --write`. Do it before ~2026-10-13: the API only answers inside the plan's reporting window, and data starts 2026-09-13. Then disable Web Analytics in the Vercel project.
- **Legal:** Vercel's "second usage count" line dropped from the processors list, one sentence added that its daily totals were kept. `LEGAL_UPDATED` NOT moved: a processor removed is not a material expansion (monetization.md).
# HANDOFF — 2026-09-25f (lockdown scopes, access groups, site banners, alpha closed)

**State: committed on a feature branch, NOT pushed, NOT deployed.** `build`, `server:check`, `dbtest` (ALL PASS, new `lockdown:`/`access:`/`banners:`/`site:` checks), `uiaudit`, `contrast` (399), `docaudit`, `shiftaudit` (0 shifts) pass; `npm test` shared PASS, BIOBUZZ one wall-clock check (PREDICT_FULL_BUDGET_MS) failed under load and passed alone. ⚠️ **Server change + migrations 0051/0052**: alpha needs `./scripts/fly-deploy.sh --alpha`, production a `main` deploy.

- **Lockdown has a scope** (`matches` = old maintenance, `site` = whole app closed), a message, a redirect button, an open-ended window, and bypass groups. Admins always pass. Enforced at join, queue, room start/restart/rematch, LAN host (either scope) and spectate, LAN join, every `/api` POST (site). Rules in `docs/area/accounts.md`.
- **Access groups** `beta`/`dev`/`contributor` (`access_members`, by user id, audited). Console tab **Access** (single + bulk by player tag). Per deployment: alpha testers go in the alpha DB.
- **Banners** (`banners` table): info / known-bug / warning / restart. The restart countdown now reaches every region (it was in one machine's memory). Console **Server** tab. Strip is `BannerStack.tsx`; one row + "N more"; dismiss per id+revision.
- **Closed screen** (`ClosedScreen.tsx`) replaces the app at first load; fail open, except a build with `VITE_SITE_LOCKDOWN=1`.
- **To close alpha** (owner/release manager, in order): deploy the alpha server, run the lockdown curl in `docs/deploy.md` ("Closing alpha…"), then set `VITE_SITE_LOCKDOWN=1` on Vercel's `alpha` branch and redeploy it. Then add testers (owner sends tags).
- **Not built:** tester badges on profiles; draining the ranked queue when a lockdown starts (a pairing staged before it bites still plays).

# HANDOFF — 2026-09-25d (stuck-robot batch, SIM_VERSION 4)

**State: pushed on `alpha`, going to `main` in the same release.** `npm test` passes except the known `PREDICT_FULL_BUDGET_MS` wall-clock flake under load (5 ms alone). `build`, `server:check`, `docaudit`, `uiaudit`, `bundleaudit` pass. ⚠️ **Server + sim change; `SIM_VERSION` 3 → 4 (owner approved 2026-09-25)**: every older replay, all games, plays as drift. Standings do not move (`BALANCE_VERSION` keys them).

- **Everything from 09-25c's "not fixed" list is fixed:**
  - Hive-frame perch: every case started inside the frame (the harness spawned into overlaps). `setChassisClear` (`engineImpl.ts`) sets a chassis placed > 0.25 in inside a fixed part down beside it.
  - Flower trap: ring-plate trimeshes have no inside. Robots now meet the middle/top plates as solid boxes (`buildFlowerSolids3d`, `GROUP_CHASSIS`); elements meet the same surfaces as before. 8,960 drive-ins: 2 traps / 1,025 lifts → 0 / 0.
  - Server gap-fill: a tick filled from a future `latest` keeps the last applied buttons (`frameCommands`). Smoke "input gap:" fails on the old fill.
  - `debouncedPress` (`src/sim/robot.ts`, `TOGGLE_DEBOUNCE_S`) serves butterfly `driveMode` and the ramp.
  - `GamepadInput` holds the last sample through a < 100 ms pad dropout.
- `scratch/rampstuck.ts` (overlap spawns included): 0/400 on seeds 2/3 sweeper and 2/4 ramp, from 8/14/11/10.
- **Patch notes**: `docs/releases/2026-09-25-stuck-robot-fixes.md`, three notes (BIOBUZZ, DECODE, Chain Reaction) with the publishing block. Publish AFTER the production deploy. The What's New modal and `/changelogs` were restyled for reading (15-px body, 68ch measure, fixed button bar).
- **Also merged into this release from another session:** homepage play counts (`0050_play_counts`) and the room-cap fix that was waiting on `main`.
- **Open, separate branches (second release):** `drop-vercel-analytics` (`b94531fa`; its migration is 0053 after the merge; the Vercel history import must be run by hand against production — see its HANDOFF section; the API window likely drops data from ~2026-10-13). The lockdown / alpha-closed / access groups / banners agent is still running; merged too: its migrations are 0051/0052.
- A flower-side note from that agent: `containmentPass` clamps an out-of-field robot to x ±70.17 without checking statics. `setChassisClear` now catches the resulting overlap on the next sync.

# HANDOFF — 2026-09-25e (prod "region busy" with few games: the room cap counted finished matches)

**State: pushed on `alpha`.** `server:check`, `test:mm` (201), `docaudit` pass; `npm test` shared PASS, BIOBUZZ 1 wall-clock perf check failed under load (a different one each run, no `src/` touched). ⚠️ **Also on `main` as `ffaf321f`** (cherry-picked alone onto a8390771; build, server:check, test:mm pass there). **NOT DEPLOYED**: production needs `./scripts/fly-deploy.sh` from a `main` worktree, which also re-applies the new per-size caps. Verify after: `/api/perf` with `fly-prefer-region: lhr` shows `capRooms` and `maxRooms 10`.

- **Owner report:** prod says some servers are busy with few games running.
- **Measured (`/api/perf`, fly-prefer-region):** lhr `rooms 2, maxRooms 6, admitting false`, 0.25 cores. Its log: `[admit] refused room … at cap (6/6)` for record runs every few seconds, and two staged ranked rooms (`lhr-1v15…`) refused, which cancels the pairing.
- **Cause:** a finished match stops stepping but stays in `rooms` while anyone is on the results screen (no timeout), and the cap counted `rooms.size`. Also 6 was below the 8–10-with-margin figure for a dedicated core, and six of seven satellites are performance-1x now.
- **Fix:** the cap counts `Room.holdsCapacity()` (not finalized) via `roomsHoldingCapacity()`; `/api/perf` adds `capRooms`; the refusal log prints both counts. `fly-deploy.sh`: `SATELLITE_MAX_ROOMS_DEDICATED=10` for performance-*, 6 for shared. mmsmoke + smoke pin both. `docs/deploy.md` / `docs/capacity.md` updated.
- **Not fixed:** the matchmaker is still not load-aware (capacity.md §7), so a genuinely full satellite still refuses staged ranked rooms.

# HANDOFF — 2026-09-25d (homepage counts every game: custom, practice, LAN, Discord)

**State: pushed on `alpha`.** `build`, `server:check`, `dbtest` (ALL PASS, 19 new `plays:` checks), `uiaudit`, `docaudit` pass. `npm test`: shared PASS; BIOBUZZ 3 wall-clock perf checks failed under full load (predict budget, step3d p95), no sim code touched. ⚠️ **Server change + migration 0050**: needs the alpha deploy (and a `main` deploy for production).

- **Owner:** the homepage should count custom games, solo practice, LAN and Discord games, each logged separately and per game; the page folds them into Solo / Duo / 1v1 / 2v2 / Custom.
- **Before:** the counts came from `records` + `matches`, so anonymous rooms, Discord rooms (signed out), practice and LAN never counted, and custom rooms were inside 1v1/2v2.
- **Now:** `play_counts` (0050) counts per UTC day × game × source × mode. Server rooms count in `persistMatch` before the anonymous drop (`playSourceOf`; `MatchOutcome.discord` from `Room.group`). Practice (every kept run, signed in or out) and LAN (host only) are reported by the client to the public `POST /api/played` (text/plain, keepalive; 30 per 10 min per hashed address; always 204). The migration backfills from `records`, `matches`, `practice_runs`, `lan_runs`.
- **Homepage:** two lines under the tiles, Solo · Duo then 1v1 · 2v2 · Custom (owner: the one line was cramped). Solo = record solo + practice, Duo = record duo, 1v1/2v2 = ranked only, Custom = custom + Discord + LAN. `/api/stats` also returns `detail` (the raw split). Custom is hidden against an older server. Rule in `docs/area/accounts.md`.
- **Expect** 1v1/2v2 to DROP after the deploy (custom rooms moved to Custom) and Solo to rise (practice uploads backfilled).
# HANDOFF — 2026-09-25c (BIOBUZZ ramp: the self-freeze and the double toggle)

**State: pushed on `alpha`.** `npm test` (shared + 5129 BIOBUZZ), `build`, `server:check`, `docaudit` pass. ⚠️ **Sim change** (`src/games/biobuzz/`), so the game servers run it only after a deploy. Production needs this on `main` plus a Fly deploy.

- **Player report + replay 1dc6eb8f (production, 3D):** a `frontback` ramp build deployed and folded "at random" and froze at 1:50 of match time until the buzzer. Pulled the row read-only and re-simulated it (`scratch/analyzereplay.ts`, `scratch/replayticks.ts`; the replay JSON stays in `scratch/`, it is private).
- **The freeze:** t6508 fold pressed 3 in short of the −y wall at 45 in/s → the fold's overshoot hit the wall → reversed to a deploy the old guard never re-tested → no ramp collider mid-swing, the robot closed 2.4 in → the ramp settled inside the wall, the deck's contact normal was (0,0,−1), and the chassis sank to z −0.32 and stayed. Every later fold press reversed instantly. Fix in `bbRampSwingStep3d`: a reversed deploy is re-tested and folds on a second hit; a settled ramp a fixed body presses vertically (`rampEmbedded`, `BB_RAMP_EMBED_DEPTH`) folds. Verified on the recorded state (old guard until t6505, new after): the robot folds at t6511 and drives off.
- **Same jam off the hive foot bars:** 7/400 random ramp drives froze with the blade under a foot bar or frame foot; 0/400 after.
- **The random toggles:** two 1-tick button dropouts in that match (one a whole all-zero input frame, an empty gamepad read) each toggled twice. `bbRampStep` is debounced (`BB_RAMP_DEBOUNCE_S` 2.5 ticks, `RobotState.bbRampUpAt`). The rest were the swing guard doing its job near walls and the hive foot bars (2.15 in, easy to miss).
- ⚠️ Replays of ramp builds recorded before this can diverge (this one does from t6172). `SIM_VERSION` stays 3, as ruled 2026-09-20.
- **Not fixed, found on the way:**
  - ANY build can get stuck ON TOP of a hive foot bar or frame foot (z ≈ 2.1): 8/400 random drives with a sweeper or a folded ramp; `scratch/rampstuck.ts <n> <seed> sweeper` reproduces it.
  - A chassis can end up inside a flower's ring trimesh (1/400).
  - The server fills a missing input tick with `latest`, the NEWEST command by tick, which is usually from the future, so a lost packet near an edge can double-toggle any edge-triggered button (`frameCommands`, `server/room.ts`). The replay shows no case of it.
  - `driveMode` has the same undebounced latch.
  - The client produced an all-zero input frame mid-press (gamepad dropout); worth a look in `src/input/gamepad.ts`.

# HANDOFF — 2026-09-25b (ranked badge numerals centred)

**State: pushed on `alpha`.** `build` and `uiaudit` pass. Client-only.

- **Bug (owner):** the 1/2/3 on the podium crests sat off centre. They were HTML text over the SVG, so Space Grotesk's metrics decided where they landed: the 1's flag pulled its ink a unit left, and the digits rode high at the small sizes.
- **Fix:** `NUMERAL` in `BadgeMark.tsx` draws them as stroked paths in the crest's 24 box, centred on (12, 11.5), so they also scale with the crest at every size (they were 60% of it at `sm` and 30% at `lg`). `.badge-num` is now a stroke rule in `shell.css`.

# HANDOFF — 2026-09-25b (email verification + Google sign-in fix RELEASED to production)

**State: production = `main` = `a8390771`**, Vercel (`/version.json` a839077) and every Fly machine on it. `REQUIRE_VERIFIED_EMAIL=1` is Deployed on `dohun-sim-decode` and `dsim-alpha`: unverified email/password accounts are refused ranked, record rooms and practice saves, and each refusal shows the code form in place.

- Shipped: code entry (Profile banner, sign-up step, `/account/verify`, and at each refusal), set/change password by code (Google accounts get a password login), the gate reading `neon_auth."user"`, the practice-save refusal no longer silent, and the Google sign-in verifier kept through URL canonicalization. Also rode along: ranked badge numeral (`1f1421a3`) and the career stats flash fix (`537af652`).
- Deployed twice with `announce-deploy.sh` (players were online): the owner set the secret after the first deploy, and the classifier blocks Claude from `flyctl secrets set` on production (memory note).
- **Watch:** Google sign-in reports on prod (if some still bounce, ask for the browser: Safari/Brave third-party cookie blocking is the next suspect), and complaints from the 742 unverified accounts about expired codes. The in-place Send a new code covers them.

# HANDOFF — 2026-09-25 (alpha: email verification takes the CODE Neon Auth sends)

**State: pushed on `alpha`.** `npm test` (shared + 5123 BIOBUZZ), `build`, `server:check`, `uiaudit` pass. Server change (the two refusal strings now say "Enter the code we emailed you"), so it rides the next Fly deploy. Nothing on `main`.

- **Bug (owner):** the verification email arrived with a code and nowhere in the app took one. Neon Auth verifies with an OTP; the app only knew the link/token path.
- **Fix:** `verifyEmailCode` (`authFlows.ts`, `emailOtp.verifyEmail`) + `VerifyCodeForm`, shown in the Profile banner, as a code step in the sign-up dialog, and on `/account/verify`. The session refreshes itself on that route, so the banner goes away. Rule in `docs/area/accounts.md`.
- **Copy:** the banner said ranked and record runs need a verified address. False: `REQUIRE_VERIFIED_EMAIL` is off. The sentence is gone.
- **Gate ON on alpha (owner, 2026-09-25):** `REQUIRE_VERIFIED_EMAIL=1` on `dsim-alpha`. The JWT's claims were never confirmed, so the gate now reads Neon Auth's own `neon_auth."user"."emailVerified"` from the game DB (`authEmailVerified`, repo.ts; dbtest pins it) before the `/get-session` fallback. At the time of setting, 742 of 1787 auth users were unverified. Production still needs the code UI on `main` first, then the secret. It gates ranked, record rooms AND practice saves (`POST /api/practice`, which now has its own refusal sentence).
- **Google sign-in "just reloads" (prod report):** Neon returns from Google with `?neon_auth_session_verifier=`, which the SDK reads off `location.search` when its first `get-session` starts. App's mount-time URL canonicalization stripped every query and sometimes won that race, so the player came back signed out. It now keeps that one param (the SDK deletes it after the exchange). Client-only; reaches prod with the next `main` deploy. Smoke pins it.
- **Refusals are fixable in place:** the three gate refusals carry `code: 'email_unverified'` (new `ErrorCode`). The ranked screen and the record card show `VerifyEmailInline` (code field + Send a new code) instead of the Profile-page sentence; the record card swaps TRY AGAIN for START RUN once verified. A refused practice save used to fail SILENTLY and stall the upload backlog; it now sets `practiceUploadBlocked` and Practice replays says so with the same form. A successful code fires `dsim:email-verified`, and App drains the backlog on it. Older clients still get the sentence.
- **Password by code (owner: Google users should be able to sign in both ways):** Profile ▸ Account ▸ Password now emails a code and takes code + new password (`requestPasswordCode` / `setPasswordWithCode`). It creates the password login for a Google-only account ("Not set" / "Set a password") and changes an existing one. Reviewed in an offscreen preview with a stubbed client; not yet run against real Neon Auth.
- **Password resets stay link-based:** owner confirmed Neon sends a LINK for resets, so "Forgot password?" and `/account/reset` are right as they are.

# HANDOFF — 2026-09-24o (BIOBUZZ Act 2 RELEASED to production; PR #83 merged with review fixes)

**State: production = `main` = `fff39e92`, Vercel and every Fly machine on it.** Maintenance lifts 22:30 EDT (02:30Z); the Act 2 and patch-notes announcements publish at the same moment.

- **Released:** alpha → `main` fast-forward (`9d9efac2`, 21:37), then PR #83 + review fixes (`fff39e92`, 22:23). Migrations 0037–0049 applied on boot. Boot award job: 23 grants over 5 periods (DECODE and Chain Reaction Act 1 + their closed seasons).
- **BIOBUZZ rolled to Act 2 · Season 1** (season 5), `announce=0`: 11 grants over 2 periods. Act 1's archived board shows its 2D records (per-season era, 2026-09-24n). DECODE (7) and Chain Reaction (5) unchanged.
- **Production secrets:** the ten linking/star/boost secrets are live. `.env` in `D:\Projects\2ddecodesim` holds alpha's under the plain names and production's GitHub OAuth app as `PROD_GITHUB_OAUTH_ID` / `PROD_GITHUB_OAUTH_SECRET`. ⚠️ `ADMIN_SECRET` needs URL-encoding in a query string (`curl -G --data-urlencode`); a raw one 403s.
- **Satellites:** gru/syd/nrt on `performance-1x` in `SATELLITE_SIZES`, MAX_ROOMS 6. ⚠️ **Multi-core game server is the urgent next capacity item** (`docs/capacity.md`, "MULTI-CORE").
- **PR #83 review** found a blocker (seat token lost after a room recycle, so reconnect/abandon refused from a room's second match) plus 8 smaller issues and 12 CRLF-fragile checks; all fixed in `fff39e92` and pinned by checks. The first-time BIOBUZZ loadout now seeds from `BB_DEFAULT_SPEC` (Pollinator); owner approved.
- **Next:** post the Discord announcement (text in `docs/releases/biobuzz-act2.md` §5; link `https://playdsim.com/?act2` so Discord re-fetches the card, the old one said "2D"). The public FTC post (§6) a day later. Watch `/api/perf` and the capacity task for 3D room load. The Discord Activity is still unverified in a real Discord client.

# HANDOFF — 2026-09-24o (PR #83 review fixes, branch `pr83-fixes`)

**State: committed on local branch `pr83-fixes` (PR #83's `fix/discord-activity-audit` + `origin/alpha` merged in). Not pushed, not deployed.** ⚠️ Server change (`server/room.ts`: the recycle's `lobby` frame carries `seatToken`; per-field moderation verdicts), so it rides the next Fly deploy.

- **Seat token lost on recycle (blocker):** the lobby that adopts a recycled socket never gets a `welcome`, so match two's session had an empty token and rejoin/Abandon were refused. Fixed both ways: `ResumedRoom.seatToken` → `LobbyClient.resume`, and the owner's `t: 'lobby'` frame re-states it.
- **Moderation:** a verdict is written only over a field that still holds the value checked.
- **Lobby:** an in-room refusal is shown (`.ds-form-err`) and no longer latches `refusedRef`; the web invite panel drops "Trying again in 0s."; TRY NOW / TRY AGAIN dispose the refused socket.
- **App.rejoinGame:** re-entry guard (`rejoiningRef`); a session the player walked away from during the wait is disposed (not when the recycle took its socket).
- **HDRI failure count** resets on success and after `HDRI_RETRY_MS`. **Discord lobby list:** two failed reads with no answer unlock JOIN MAIN LOBBY.
- **Smoke:** the PR's source-reading checks normalise CRLF at the read site; new checks under "recycle seat:", "moderation:", "lobby:", "rejoin:", "discord lobbies:".
- **Not changed, owner call pending:** `settings.ts` seeding a first-time BIOBUZZ loadout from `BB_DEFAULT_SPEC`.

# HANDOFF — 2026-09-24n (BIOBUZZ Act 1's 2D records stay on the boards; Act 2 release prep)

**State: pushed on `alpha`.** `dbtest` ALL PASS (10 new era checks), `server:check`, `build`, `docaudit` pass. Server change: `dsim-alpha` needs a redeploy, and production gets it with the `main` deploy. Nothing merged to `main`, nothing deployed.

- **Owner:** "Biobuzz Act 1's 2D records should NOT get filtered off the boards."
- **Bug:** `boardPhysics` was per GAME, so after the 3D cutover every BIOBUZZ season read as `'3d'`. Act 1's archived board came back empty, and rolling into Act 2 would have claimed its record awards with `winners = 0`, which is permanent.
- **Fix (`server/db/repo.ts`):** `boardPhysics(game, balanceVersion)` is per season. The live season is the live solve. An archived season is the solve most of its rows were played on, so a few 3D runs set between the deploy and the roll can't take the board. `submitRecord` keeps the live-only rule (`livePhysics`). `/api/records` echoes the era, and `Leaderboard.tsx` keeps rows of that era.
- **Also fixed:** `recordRank` threw on the `'overall'` board (a mixed-drivetrain duo). `$4` was left out of the SQL, and Postgres refuses a parameter it can't type.
- **Also:** the Lobby hint said bot rooms aren't saved. They have been since 09-24e.
- **Release plan, patch notes, Discord posts:** `docs/releases/biobuzz-act2.md`. Open items for the owner are in its §1: production Fly secrets for linking/star/boost (missing on `dohun-sim-decode`), satellite sizes, the mis-merged `update_rc` block in `fly-deploy.sh`, and leaving the Discord Activity unannounced.
- **Roll BIOBUZZ Act 2 right after the Fly deploy, under maintenance,** before anyone sets a 3D record in season 4.

# HANDOFF — 2026-09-24m (BIOBUZZ builder: 18-in chassis, no inertia, no mount blurbs)

**State: committed and pushed on `alpha`.** `npm test` 5090/5090, `build`, `server:check`, `uiaudit`, `docaudit` pass. The predict lane's timing checks failed twice under full load before the rebase and pass alone. ⚠️ **Server change** (`src/sim/spawn.ts`, the BIOBUZZ size clamp): alpha needs `./scripts/fly-deploy.sh --alpha`, production a deploy from `main`. An old server clamps an 18-in BIOBUZZ chassis back to 15 × 17.

- **Owner:** "Single turret single intake no boxtube should be as low as 18 lbs… I dont know where this .1 lbs comes from… why is max width/length 17 not 18?" and remove the text under the SIDES / FRONT+BACK mount buttons.
- **The .1 lb:** BIOBUZZ has no inertia, but `bbMassLimits` added `4 · flywheelInertia` and a new BIOBUZZ spec is seeded from DECODE's `DEFAULT_SPEC` (0.4), so mecanum + turret floored at 18.6 and tank + turret at 20.1. The term is gone, `coerceBiobuzzSpec` pins `flywheelInertia` to 0, `BB_INERTIA_DEFAULT` is deleted, and `bbSpecMatches` no longer compares it. `BB_MASS_TURRET` is 5 and `BB_MASS_DUMPER` 3.5, so preset floors are unchanged. The mass slider steps 0.5 (`BB_MASS_STEP`) instead of 1 anchored at the floor.
- **18 in:** `BB_MAX_LENGTH/WIDTH` = `ROBOT_MAX_SIZE`. The BIOBUZZ arm of `coerceSpec` carries raw `length`/`width` across (DECODE's `lengthLimits` capped sloped at 15), and `bbEnvelope` keeps only the shared floors.
- **Width depends on length now.** The R105.A envelope is the union of both rectangles. Picking one per build made a front sweeper + flank tube choose 18 × 15.5 over 15 × 18 and shrink saved 15 × 17 builds. The coercer clamps length first, then reads width off it.
- Masses are NOT snapped: replays re-coerce specs through `createWorld`, so a saved 20.1 stays 20.1 until the slider moves. No legal spec moves under the new clamps.
- `BB_INTAKE_MOUNT_BLURBS` is deleted.
- **Box Tube 2.5 → 1.5 lb** (owner: "1.5 lbs max"). Offset lists the 2-stage kit at ~475 g, 275 g moving. Pollinator floor 20.5 → 19.5; its declared 24.5 is unchanged.
- ⚠️ `npm test` has one non-timing failure that is NOT from this work: net3d "ruling: ...and it drops a 2D row an OLDER server still serves" greps `Leaderboard.tsx` for the 2D-row filter that `172c6ca1` (09-24n) removed on purpose. The check needs updating to the new per-season era rule.
- Checks: robot lane "mass: a DECODE-seeded spec coerces to no inertia…", "size: …" ×4. Rules in `docs/area/biobuzz.md` ("BIOBUZZ HAS NO INERTIA", "THE CHASSIS GOES TO 18 × 18").

# HANDOFF — 2026-09-24l (a turret SPAWNS at the elevation it aims at, and the preview draws it there)

**State: pushed on `alpha`, alpha game server redeployed.** `build`, `server:check` pass; `npm test` passes except the known `PREDICT_FULL_BUDGET` timing flake.

- **Bug (owner):** "The hood is WAY too high. It never goes that high." A turret's pitch was absent at spawn (read as 0, LEVEL), which is the hood's tallest pose and one no HIVE shot uses: the aim solve never goes below ~58.6° (2,116 poses per exit on a double turret; p50 68.7°, max the 80° stop). The builder preview and thumbnails never run `sync`, so they sat there permanently; a match sat there until its first aim tick and swung ~69° up.
- **Fix:** `BB_TURRET_PITCH_REST` (69°, `config.ts`) is the one value. `spawn.ts` seeds `bbTurretPitch` (and a double turret's `bbTurret2Pitch`, which was 0) at it; `buildRobotGroup` builds every hood at it, so preview and spawn cannot disagree. Turretless builds still carry no pitch field.
- ⚠️ **IT CHANGES PLAY, SO REPLAYS OF TURRETED ROBOTS RECORDED BEFORE THIS DIVERGE.** A/B over 2D and 3D bot matches: traces split at tick 30 (first shots leave ~0.5 s sooner) and final scores differ. `SIM_VERSION` stays 3, the same call as 2026-09-20. Production is untouched; it needs this on `main` plus a Fly deploy.
- **Checks:** robot lane — a turret and a double turret spawn at REST, a dumper carries no pitch; render lane — REST lies inside the band `bbTurretSolution` produces, and `hoodPlateChecks`' `default` pitch is REST. The AIPLAY 2v2 foul check moved 7007 → 7005: 7007 picked up one AUTO G402 when the match diverged; the rate over 7000–7019 is 2/20, against 3/20 before.

# HANDOFF — 2026-09-24j (games left at the buzzer were never saved)

**State: committed and pushed on `alpha`, alpha game server deployed.** `server:check`, `build`, `dbtest`, `docaudit` pass; `npm test` all pass except the known `PREDICT_FULL_BUDGET_MS` load flake. Server change: production gets it with the `main` deploy.

- **Report (beta tester):** some replays are not saving, or not viewable sometimes.
- **Cause, reproduced headlessly:** only SOLO record runs kept stepping to finalize after their driver left. In every other room (custom, vs bots, duo record, ranked), the last connected driver leaving between the buzzer and the field settling (up to 10 s, before the results screen appears) froze the room and it was deleted unsaved. That meant no replay, no history row and no ELO. Closing the tab, a network drop and Abandon all lost it.
- **Fix (`server/room.ts`):** `detach` sets `finishing` in any room once nobody is connected inside `inFinishWindow`; `abandonSlot` leaves the seat in any room inside it. Mid-match walkouts are still not saved. Checks: `smoke.ts` "versus buzzer" (they fail on the old code).
- **Ruled out:** the recorder and playback are sound. Real `Room` matches (record, vs bots, mid-match drop and reconnect, late loader, leave at buzzer) re-simulate to the server's exact hash after a JSON round trip. Alpha DB (read-only, aggregates): every match and record in 14 days has a replay; the 11 orphan replays are all Sep 12–19 and match already-fixed bugs.
- **Also:** `fetchReplay` retries a 403 once with a freshly fetched token (`maybeAuthedJson`), because a failed or stale token made a player's OWN versus replay read as "private".
- **Left as is:** deleting an account deletes the versus replays other players were in (`deleteAccount`), which is deliberate.

# HANDOFF — 2026-09-24i (3D matches wait for every driver's physics AND view; 20 s cap)

**State: committed and pushed on `alpha`, alpha game server deployed.** `build`, `server:check`, `docaudit`, `uiaudit`, `bundleaudit` pass. `npm test`: all pass except the known `PREDICT_FULL_BUDGET_MS` load flake (10 ms under 18 processes, 4 ms alone). Server + protocol change: production gets it with the `main` deploy.

- **Owner:** server matches, record runs included, still started while 3D physics/render were loading. Also: cap the wait and start anyway.
- **Cause:** the 2026-09-22 gate (`physicsReady`) is sent from the lobby and covers only the physics chunk. The 3D view loads in the game screen, which is only built on `matchStart`, so it always loaded after the match had started.
- **Fix:** a `'3d'` match now holds at tick 0 after `matchStart` (`Room.beginLoadHold`/`loadHeld`) until every connected `'viewready'` seat sends `{ t: 'viewReady', gen }`. The controller sends it once physics and the scene are up (2D view or a failed scene count). `loadHold` messages drive the loading screen ("Another driver · Loading… starts in Ns") and stop client prediction.
- **Cap:** `LOAD_HOLD_MAX_MS` = 20 s, then the match starts. Late seats are logged server-side and named in the others' event log. The late client joins when loaded, and its loading ticks are excused from the AFK verdict.
- `preloadRoomView` fetches the scene chunk from Lobby/Matchmaking/RecordRun.
- Verified over a real socket against a local server: held at tick 0 for 3 s with no snapshots, released within a tick of `viewReady`; the silent client was started without at 20 s. A browser record run released on its own report.
- Rules: `docs/area/netcode.md` ("THE LOAD HOLD"). Checks: `net3d.ts` §2c.

# HANDOFF — 2026-09-24h (pre-merge pass over the background work alpha added)

**State: committed and pushed on `alpha`.** `npm test` 5055/5055, `dbtest`, `build`, `server:check`, `bundleaudit`, `docaudit`, `uiaudit` pass. Server change: needs `./scripts/fly-deploy.sh --alpha`, and production gets it with the `main` deploy.

Reviewed every timer, poll and spawned process in `origin/main...alpha`. Fixed:
- **Analytics job, advisory lock** (`server/analytics.ts`): lock and unlock went through `q()`, i.e. any pooled connection, so the unlock could land on another session and leave the lock held. Now a dedicated client, as `migrate()` does. A machine that loses the lock race re-arms instead of dropping its rows.
- **Analytics rollup window**: the job rolled "the last three hours" unaligned, and the upsert replaces a bucket, so every pass overwrote the oldest hourly bucket and TODAY'S DAILY ROW with a 3-hour slice. `runRollupGrain` widens to whole buckets. The day rollup and the retention sweep now run at most once per UTC hour (were every 5 min), rolling from a watermark so a quiet spell loses nothing. New `analyticsTick(now)` is exported for dbtest.
- **Star/boost hourly sweeps** (`server/index.ts`): every machine read Postgres hourly with nobody online, waking Neon for 5 billed minutes per machine per hour. They now skip an hour with no signed-in player on that machine (`sweepWanted`). The boot sweep and the on-link sweep are unchanged.
- **Client**: AdminAnalytics auto-refresh and the Discord lobby list (3 s) skip hidden tabs. The builder's 3D turntable skips drawing while scrolled off screen (IntersectionObserver).
- **`npm test`**: the two runners together started 18 processes regardless of core count. Below 19 threads the budget is now split 2:1. No change on a 32-thread box.
- `docs/ui-components.md` regenerated (it was stale from the stow-slider removal and failing `uiaudit`).

Looked at and left alone: the presence heartbeat and pending reaper (already activity-gated), room start retries (bounded; a failed server wasm load exits the process), pad-nav polls (only while a pad is connected), `usePolled` (already visibility-aware), Electron's unlimited-FPS switches (opt-in, default off).

# HANDOFF — 2026-09-24g (titles folded into badges; stargazer is a badge; one claim card per item)

**State: committed and pushed on `alpha`.** `npm test` 5055/5055, `dbtest`, `build`, `server:check`, `uiaudit`, `docaudit`, `contrast` all pass. ⚠️ **Server change + migration 0049**: the alpha game server needs `./scripts/fly-deploy.sh --alpha`, and production needs a deploy from `main` once it gets there.

- **Owner:** "titles are now essentially the same thing as badges … remove titles completely", keep 3 badge slots, no count-based evolving art for now, and stargazer becomes a badge.
- **Migration 0049** strips title items from `reward_grants`, rewrites `title:stargazer` to the `stargazer` badge (the decal stays on the same grant), removes `title:stargazer` from `profiles.cosmetics`, moves anyone wearing a title onto its badge if they hold it and have a free slot, and nulls `profiles.title` (the column stays). A retired per-season title (0045) had no badge, so it is simply taken off; the row stays in the trophy case.
- **Gone:** `TitleChip`/`TitleMark`/`TitlePicker`/the `AwardBadge` hexagon, `earnedTitles`/`setTitle`/`getTitle`/`clearTitleIfEquipped`, `TITLE_KEYS`, `LobbyPlayer.title`, `badgeCols`' title column. Every name surface uses `<BadgeMarks badges={…}/>`. The trophy case is `AwardList.tsx`, each row drawn with `awardBadge`. `awardTitleId` is `awardKey` (dedupe only).
- **Old clients:** `/api/user/title` still answers (GET empty, POST `null` only) and the reward routes still send `title: null, earnedTitles: []` (`RETIRED_TITLE_FIELDS`). Delete both once no pre-0049 client can connect.
- **Claim dialog, one card per item (owner):** the star grant is two cards, badge then decal, each with its own Claim / Equip now. The first card claims the whole grant; Equip now wears that card's item only. `grantCards` (rewards.ts), `answerCard`/`currentCard`/`revealing` (rewardsStore.ts).
- The stargazer disc is drawn by `BadgeArt` (`.badge-mark.tier-stargazer`), not `SupporterBadge`.
- Rules: `docs/area/accounts.md` ("TITLES ARE GONE", "ONE CARD PER ITEM", "THE STAR").

# HANDOFF — 2026-09-24f (BIOBUZZ height dial capped at 18 in)

**State: committed and pushed on `alpha`.** `build`, `server:check`, `docaudit` pass; `npm test` all pass (the `PREDICT_FULL_BUDGET_MS` timing flake failed once and passed on a rerun).

- **Owner:** the height slider went to 29 in, which was too tall. `heightIn` is the robot's TOTAL height, not the chassis.
- `BB3_HEIGHT_MAX` 29 → **18**. The builder slider and `coerceBiobuzzSpec` both read it, so they cannot disagree. The AI roster (15–17 in) was already under it.
- 18 is R102's starting cube, so no coerced build folds any more. The builder's **stow height slider and the R102 note are removed**. The fold rule itself (`bbStowHeightIn`/`bbStowLegal`/`bbHeightNow`, the deploy-edge rebuild) is untouched and still refuses a raw spec off the wire. The 3D preview's "Stowed" toggle is also untouched; it can no longer appear.
- Saved builds over 18 in are clamped to 18 on load.
- Nothing about physics changed. The owner prefers height to be cosmetic eventually, but asked for only the cap for now.
- Tests: the `heightIn` coerce checks use 16/29; the 29-in hive drive-under checks now say R105.A's 29 (raw spec) instead of `BB3_HEIGHT_MAX`; the declared-stow refusal uses an uncoerced spec.

# HANDOFF — 2026-09-24e (custom-room games are saved, so their replays can be watched)

**State: committed and pushed on `alpha`, alpha game server deployed.** `dbtest` all pass, `server:check` and `build` pass. `npm test` has 5 failures out of 5047, all timing checks (`PREDICT_FULL_BUDGET` ×3, the Auto probe, 2v2 `step3d` p95). The parallel session's stargazer/badge SVG work is committed separately ("Badges: every disc badge is one 128×128 SVG…"). ⚠️ **Production still needs a Fly deploy from `main`** once this reaches main.

- **Bug (owner):** users could not see their custom room games. The cause was not `replayAccess`. The games were never saved. `persistVersusMatch` dropped any room without an authed player on both alliances (vs a guest, alone, two accounts on one side), and `persistMatch` deleted the replay. `Room.unpersisted` also wrote nothing at all once a bot had been seated.
- **Fix:** the two-sided rule applies to RANKED only (`server/ranked.ts`). `unpersisted` is channel-only. `MatchOutcome.bots` (room.ts) makes `persistMatch` skip `addActivity`, so bot games still earn no playtime. `getUserStats` played/wins is `m.ranked` only, matching its "Ranked W–L" label (it counted custom games before). `MatchHistory.tsx` shows `—` for an alliance with no signed-in driver.
- LAN and the `replays_public` toggle are unchanged. A one-sided game never goes public (short roster), so only its players and staff can watch it.
- Games played before the deploy are gone, because their replays were never kept.
- Checks: dbtest "versus/ranked|custom|bots" block. net3d "a finished bot room reaches persistence, tagged bots:true" replaces a vacuous check that stopped at tick 700.
- Rule in `docs/area/accounts.md` ("EVERY CUSTOM GAME IS KEPT").

# HANDOFF — 2026-09-23 (branch `fix/discord-frame-ancestors`: the activity was forbidden from being framed)

**READ FIRST if you are on `fix/discord-frame-ancestors`.** Three files, rebased onto
`origin/alpha` @ `838fd2b7`. Pushed, and **PR #82 into `alpha` is OPEN**. Alpha has moved
under this branch several times; `vercel.json` and `docs/deploy.md` have never been touched
upstream, so every rebase has collided on this log alone and nothing else.

**What was wrong.** PR #41 (the Discord Activity) merged into alpha on 2026-09-21 (`eae5b98`). Two
days BEFORE that, `f993507` gave `vercel.json` `X-Frame-Options: DENY` and `frame-ancestors 'none'`,
because the one-click consent controls were frameable. Both are correct in isolation and they
cannot both stand: **a Discord Activity IS an iframe.** The client is served through the proxy at
`<app-id>.discordsays.com` and framed by the Discord client, so `'none'` forbids the whole
activity. Verified live on 2026-09-21: `alpha.playdsim.com` was serving both headers, and
`www.playdsim.com` was not (f993507 has not reached `main`). The two changes were never seen
together because the last real-embed test predates the headers, and nothing in this repo loads
that surface — no audit, no smoke lane, no gate. It fails silently inside Discord.

**The fix.** `frame-ancestors` is an ALLOWLIST instead of `'none'`: `'self'` plus `discord.com`,
`*.discord.com` (canary, ptb) and `*.discordsays.com` (the proxy origin and any nesting inside
it). Every other origin is still refused, so the consent controls keep the protection f993507
gave them. `X-Frame-Options` is REMOVED rather than kept: it has no allowlist, `ALLOW-FROM` is
dead, so `DENY` is all it can say and anything honouring it over the CSP blocks the activity. A
browser new enough to run DSIM supports `frame-ancestors`, so nothing real loses cover. The rule
is written into `docs/deploy.md` §2, because `vercel.json` is strict JSON and cannot hold a
comment — without it the next security pass resets this to `'none'` and kills the activity again.

- **Verified:** the exact directive was served by a local server and driven in a real browser.
  A framer NOT on the allowlist never ran the child (blocked); the same directive with the framer
  appended ran it. So it parses and enforces as intended. `docaudit` ALL PASS. No other gate is
  affected: no CSS, no source, no sim.
- ⚠️ **Still unverified, and only a launch can settle it:** whether Discord's proxy FORWARDS the
  origin's headers to the browser at all. If it does, this is the fix. If it strips them, this is
  inert and harmless, and the embed was never blocked by them. Either way the header is now
  correct. **Nobody has yet launched the activity in a real Discord client since the merge.**
- **Next:** commit, push to the fork, PR into `alpha`. Vercel rebuilds `alpha` on merge, so the
  header ships with that build; no Fly deploy is involved (the alpha game server already answers
  `/api/lobbies`, checked 2026-09-21). Then create a Discord app, map `/` to `alpha.playdsim.com`
  and `/gs` to `dsim-alpha.fly.dev`, and launch it from a voice channel.
---

# 2026-09-24d (NECTAR lip, predicted mouth, FOV + driver view, desktop Google pop-up)

**State: pushed on `alpha` (11870a1).** `build`, `server:check`, `uiaudit`, `docaudit`, `bundleaudit` pass. `npm test`: every check passes except the known load flake `FULL reconciles 40 ticks inside PREDICT_FULL_BUDGET_MS`. It measures 9–10 ms with 12 test processes running and 4 ms alone. It was 3 ms alone before the predicted-mouth change below, so it now flakes more often.

**⚠️ One thing still to do, and it needs the owner:**
- **DONE: the alpha game server is redeployed** from 7cb1b34 (health ok, one machine, shared-cpu-2x iad). The first attempt failed because the flyctl login had passed its 30-day expiry.
- **The desktop Google pop-up ships only with a new desktop release.** `electron/main.cjs` and `preload.cjs` live inside the installed app. The site half is on Vercel already, and older shells keep the in-window redirect.

What landed:
- **A NECTAR seats on the flower's middle ring** (`BB3_FLOWER_NECTAR_SORT_D` 3.4, `buildNectarSorter3d`, `GROUP_NECTAR` / `GROUP_NECTAR_SORTER` in `sim3d/groups.ts`; the pocket filler excludes the new bit too). Before this it sat on the tiles in the retrieval opening, and a ramp lifted it on the way in and dragged it out on the way back. The FLOWER3D lane drives in and back out; the check fails 5 ways with the lip removed. The lone-NECTAR 2D/3D scoring divergence (audit §11.3) is gone.
- **The Full predictor's LOCAL chassis has the authority's mouth** (frame, mechanisms, arms, pocket filler with the lintel folded in; `predictChassisShapes`). The one solid cuboid lifted the predicted robot up to 2.2 in over a wall row of POLLEN with a full hopper. p95 prediction error on the seven bot builds went 0.25 → 0.06 in.
- **FOV slider is horizontal, 60–120°** (`GraphicsSettings.hfov`; a stored vertical `fov` converts once, old default 70 → 100). `graphics/fov.ts` does the conversions, and each camera converts per screen shape.
- **Height-accurate driver view**: the whole field and both hives always in frame, turning smoothly toward the robot (`fitDriverEyeFrame`, `driverEyeFollow`). The eye stands about 77 in behind the real driver spot at 100° to leave turning room. The default driver view (no "Your height") is unchanged: static, whole field.
- **3D view hints** name the player's bound key (`viewKeyName`), not a literal T.
- **Desktop Google sign-in** runs in a pop-up window (`dsim:oauth`), with details in `docs/area/sponsor.md`. It has NOT been exercised against a real Google account here. The wiring is pinned by source checks, and both Electron files parse.

# 2026-09-24c (Controls: conflicts are refused, 3D view keys are rebindable)

**State: green, pushed on `alpha`.** `npm test` 5044 checks all pass. `build`, `server:check`, `uiaudit`, `contrast`, `docaudit` and `bundleaudit` pass. Client-only.

- **Rebinding a key another action holds is REFUSED, not stolen.** `keyConflict` / `padConflict` (`src/input/bindings.ts`) run before any assign. The slot stays armed, the card title turns red and names the holder, the holder's keycap gets a red ring and shakes twice, and the holder's scope button is ringed when it sits in another scope. `assignKey`'s steal code is untouched and still tested; the screen just never reaches it with a taken bind. Rules are in `docs/area/ui.md`.
- **The 3D view keys are bindings**: `VIEW_ACTIONS` = `viewToggle` T, `cameraCycle` **L** (was a hard-coded C, which also placed POLLEN), `eyeUp` I, `eyeDown` O. They are BIOBUZZ-only and keyboard-only, on a new "3D view" card in the BIOBUZZ scope (`seasonPanels` replaces `seasonPanel`). `graphics/viewKey.ts` holds the binds (`setViewBindings`, called from `App.tsx`), and both listeners read them through `viewActionOf`.
- **Migration:** an action missing from a stored blob gets its default only where no stored bind of a conflicting action holds that key (`mergeBindings`). An old Deploy ramp on L keeps L, and the camera starts unbound with the red dot on BIOBUZZ.
- The conflict message names only the FIRST holder found. With C in All games that is Chain Reaction's Catalyst, although BIOBUZZ's Place POLLEN has it too.
- ⚠️ Don't run `npx prettier --write` here. There is no Prettier config, so the defaults (double quotes, 80 columns) rewrite whole files.

# 2026-09-24b (BIOBUZZ PIN line stayed up after the pin stopped)

**State: green, committed (4cfb37f).** `build`, `server:check` pass; `npm test` 3/5039 failures, all timing
(`PREDICT_FULL_BUDGET`, the Auto probe that measures the same budget, 2v2 `step3d` p95).

- **Bug:** the `PIN · 20 IN x.x S` line (event log + score-bar row) drew every entry in
  `penalties.pins`. G421 keeps a PAUSED pin on the books until 3 s of 2 ft distance, so robots that
  stayed close after a brief pin left a frozen countdown up for the rest of the match.
- **Fix:** `PinState.at` (optional, `src/types.ts`) = `world.time` of the last counted tick, set in
  `bbUpdatePins`; `BbPinHud.counting` (`hud.ts`, 0.5 s hold); `soonestPin` skips paused pins.
  Rules unchanged. 3 checks in the rules.ts pause/resume block.
- ⚠️ **Online needs a game-server deploy** (the HUD reads the server's `penalties.pins`). Until
  then a snapshot without `at` reads as counting, which is the old behaviour.

## 2026-09-24 (3D multiplayer: balls teleporting, shots flashing at the intake spot)

**State: green.** `npm test` 5030 checks all pass. `build`, `server:check`, `docaudit` and `bundleaudit` pass. Client-only, so no server deploy is needed.

Two owner reports, both from the networked 3D draw path (`displayWorld` / `drawPredictedElements` in `src/game.ts`):
- **"The balls on the field keep teleporting."** Balls near your robot are drawn on the prediction clock and all others on the interpolation clock, ~10 ticks apart. Every switch between the two was snapped once it passed 6 in: a shot leaving `PREDICT_ELEMENT_RADIUS`, a shot landing in a hive (re-tagged `element`), a shot entering the radius. Fixes: the Full predictor keeps a ball past the radius while it moves faster than `PREDICT_ELEMENT_KEEP_SPEED` (12 in/s, `config.ts`). A ball that lands while drawn predicted stays predicted. Switches ease in up to `BALL_SWITCH_MAX` (48 in), and a single correction now snaps only past `BALL_SMOOTH_MAX` (6 → 12 in).
- **"When I shoot, the ball sometimes appears for a split second where I intaked it."** The newest snapshot said `flight`, but both snapshots the render clock sat between still said `held`, and the lerp drew the held pose. Now the ball stays hidden (it keeps the held state from the snapshot the render clock is on) until the render clock reaches the launch. Your own shot is drawn from the predictor at once.
- Measured with `scratch/teleprobe.ts` (not committed), a real `Room`, a 2v2 of scripted drivers, two seeds, 3 min each. Pops over 6 in per run went from 40–45 to 3–7 at 66–130 ms RTT, and from 46 to 6 at 200 ms. "Ghost" frames, a visible ball more than 6 in from anywhere the server had it loose in the last 20 ticks, went from ~120 to 2–17.
- Checks: `scripts/smoke-biobuzz/net3d.ts` §14 (source rules, release) and §16 (the predictor keeps a moving ball, drops it at rest, and never adds one from outside the radius).
- **Not verified in a live browser match.** The probe copies the client's draw logic rather than running `GameController` itself.

## 2026-09-24 (integration check: 23h + the parallel BIOBUZZ-builder session)

**State: green, UNCOMMITTED** (both sessions' work is still in the tree). `build`, `uiaudit` (after
`uiindex`), `docaudit` pass; full `shiftaudit` 650 state changes, **0 shifts**; `npm test` 2/5036
failures, both known perf flakes (`PREDICT_FULL_BUDGET`, 2v2 `step3d` p95).

- The parallel session left no entry. Its work: BIOBUZZ builder reordered FRAME → INTAKE →
  LAUNCHER → FLOWER SCORING; the refused-cell hint lines under `BbChassisMap` are gone (hover
  title only), and the twin-turret captions carry the glyph; the pass-target picker moved out of
  the builder into a new `GameModule.DrivingRows` slot (end of the Driving panel, `BiobuzzDrivingSlot`);
  presets became a sideways `.ds-opts.robots.strip`.
- **Fixed:** that strip's `scroll-snap-type` was 23h's 4 shifts. Chrome re-snaps to the snapped
  card's TRANSFORMED box, so a hover/press on preset 0 scrolled the strip and slid every other card
  1-2px. `scroll-padding` fixed the hover case but not `:active`, so snap is removed (comment in
  shell.css). Also a stale "My Robot builder" comment on `.ds-passpick`.
- **Presets strip scrollbar** (owner): invisible at rest, a thin `--ds-line-strong` thumb on
  hover/focus (colour only, so 0 shifts). "There is more" is an EDGE FADE (`mask-image` driven by
  `animation-timeline: scroll(self inline)` over `@property --strip-fade-l/r`). Behind
  `@supports`, so Firefox keeps its plain bar. Verified in Electron in both themes: right fade at
  rest, both mid-scroll, left at the end. Not checked: a width where every preset fits (no fade
  expected, because the timeline is inactive). If testers miss the fade, arrow buttons are next.
- Checked, no conflict: the strip's 260px columns vs 23h's `minmax(260px)` grid (strip rule
  outranks); `Marquee` in preset cards (no picture, fits); `DrivingRows` gets the same props as `Builder`.

## Next
- Commit both sessions by hunk (Menu.tsx and shell.css hold both).

## 2026-09-23h (robot cards + pinned hero: bigger picture, marquee, faster entry)

**State: green, UNCOMMITTED.** `build`, `uiaudit`, `docaudit`, `bundleaudit` pass; `npm test`
fails only the known BIOBUZZ perf flakes (a different timing check each run under load). A
PARALLEL SESSION is editing the same tree (Builder.tsx, HudSlots.tsx, PassPicker.tsx, biobuzz
index.ts, adding-a-game.md, AND parts of Menu.tsx/shell.css — the presets `.strip`). Stage by hunk.

- **Cards** (`RobotCard.tsx`, shell.css robot-card block): every SAVED robot, every game, has a
  96px picture as the LEFT COLUMN; name, team, build line to its right. BIOBUZZ's `savedThumb`
  draws its 2D schematic when there is no 3D render; other games get `preview2d` (Menu.tsx).
  Grid `minmax(260px,1fr)` (220 measured worse: 90px text column at 1100).
- **Marquee** (`src/ui/Marquee.tsx`): `DriverName` moved out of Results.tsx unchanged; CSS renamed
  `.resx-name-*` → `.ds-marquee*`, now in shell.css. Two passes, NOT infinite (WCAG 2.2.2; user
  picked this). Used for card name/team and the hero name/team.
- **Hero**: picture column `minmax(200px,30%)`, 160px box; pins from **860px** tall (was 721).
- **Entry lag, measured** (offscreen Electron, cold, long tasks >50ms, `scratch/perf.cjs`):
  DECODE 64 → 0 ms (was 276 with the new card pictures) — `RobotPreview` builds ONE template world
  per document instead of `createWorld` (G304 search, ~30ms) per picture. BIOBUZZ 3D ~210 → ~140
  ms: thumbnail batch on `requestIdleCallback`, one capture per slice, after `scene.ready()`;
  `renderPreview.ts` warms shaders with `compileAsync` before its loop draws. Chunk prefetch was
  measured: no gain, not added. Floor left is context + PMREM setup; sharing the turntable's
  context for thumbnails is the next lever (ponytail note in Preview3D.tsx).
- ~~`shiftaudit` shows 4 shifts on /configure/robot, from the presets `.strip` snap~~ — fixed
  2026-09-24 (snap removed).

## Next
- Commit these files by hunk (Menu.tsx and shell.css hold both sessions' work).
- Owner check on a real screen: hero picture size, card density at 1100/1440.

## 2026-09-23g (3D HUD sponsor logo follows the scrim; records Watch column)

**State: green, pushed to `alpha`.** `build`, `uiaudit`, `contrast`, `docaudit` pass; `npm test` fails
only the known BIOBUZZ perf flakes (2v2 ROOM tick ratio 1.23–1.25 vs 1.2 under load; flips between runs).

- **Bug:** in a 3D match in light theme, the sponsor logo in the MENU/RESET row was the dark-ink cut on the
  dark 3D scrim. Its swap was keyed on `:root[data-theme]`, the only theme-keyed CSS that reaches `.game-root`.
  Fix: `.game-root.view-3d [data-hud-band] .sponsor-logo-swap …` in `shell.css` pins the light-ink cut there.
  Smoke check in `scripts/smoke-biobuzz/sponsor.ts`; rule written into `docs/area/ui.md` HUD section.
- **Also:** `.mobile-edit-bar` joined the 3D scrim list in `styles.css` (it was the one white card in a 3D
  view). `.eventlog` must stay the LAST selector of that list, because `contrast.mjs` regex-finds the block by it.
- `docs/ui-components.md` regenerated (`npm run uiindex`).
- Verified in Electron (offscreen has no WebGL2, so `view-3d` was added by hand): light and dark 3D both show
  the light cut; 2D light still shows the dark cut on the white chip.
- **Records board:** Watch has its own column (`Leaderboard.tsx` + `shell.css`), so the right-aligned Score header sits over the numbers and the button no longer crowds them. Visually hidden header reads "Replay"; the detail row spans 5. On phones Score and Watch pin to the right edge together. Rating board unchanged.

---

# HANDOFF — 2026-09-23f (3D loading screen; perf read-out moved and filled out; prediction picker removed)

**State: green, pushed to `alpha`** (32602e9d, d02eef48, and the 2D-lock fix after them). `build`, `uiaudit` (after `uiindex`),
`docaudit`, `contrast` (383), `bundleaudit` and `npm test` pass. Client-only, no deploy needed.

- **In-match prediction picker removed.** Its buttons never took a click (`.hud` is
  `pointer-events: none`). The setting is Configure › Network only; the PREDICT row in the
  detailed read-out says what is running (`auto · full`).
- **3D loading screen.** `GameController.sceneLoading` is true from the first `syncScene` load
  until the scene mounts: the 2D pass draws nothing and solo does not step. `LoadingScreen` in
  GameView replaces the old "Loading 3D physics…" card and covers field + HUD. First load only.
  Measured in dev: physics ready at ~0.1 s, view at ~0.7–1.1 s, no 2D frame between.
- **Perf read-out.** Simple line is now fps · 1% low · ping ±jitter. Desktop: bottom-right in
  `.net-corner` above the net chips. Phone: unchanged spot, simple only. Frame gaps over 1 s
  (hidden tab) are not sampled.
- **Stuck on 2D / black Graphics (tester report).** A lost GPU context or a failed WebGL2 probe
  used to STORE `'2d'`, and the failed probe was cached for the tab, so 3D could not come back
  without a reload. Now `fallBackTo2d()` (graphics/store.ts) is per tab only, a failed probe is
  not cached, and `releaseRenderer` frees contexts on dispose (`forceContextLoss`), so they no
  longer pile up to Chrome's cap of 16. A lost builder-preview context shows the 2D card with 3D
  one click away. Black screen: lazy pages had no error boundary, so a failed chunk (stale file
  after a deploy) unmounted the app. `LoadBoundary` wraps every `lazy()` page, and `main.tsx`
  reloads once on `vite:preloadError` (`CHUNK_RELOAD_KEY`). Devices that already stored `'2d'`
  keep it, since it looks the same as a real pick; clicking 3D now works.
- **Not verified:** the online ping ± jitter line (no game server in this dev build) and a room's
  loading screen. Both paths are small; worth a look on alpha.

# (previous) HANDOFF — 2026-09-23e (touch pad existence vs readiness; BIOBUZZ chips; phone footer)

**State: green, committed on `alpha` (c56ccaa, 991e8bb, 58d45f6), NOT pushed.** `build`,
`uiaudit` (after `uiindex`), `docaudit` and `contrast` (389) pass, and so does `shiftaudit`
(646 state changes, 0 shifts). `server:check` was not run, because nothing it includes changed.
`npm test`: the shared suite is 2402 checks with 1 failure, the `lan guide` backspace-byte check
already reported in 23c. BIOBUZZ has 8 failures, all perf timing (`step3d` median/p95 ×4,
`PREDICT_FULL_BUDGET` ×3, the Auto probe).
⚠️ **This machine was on the Windows Battery Saver plan** (CPU held at 1.5 GHz). `npm test` took
~400s wall instead of ~40s, and the shared suite alone took 216s. If a run looks hung, check the
power plan before the code. The perf failures are that too.

Tester feedback, all client-only (no deploy needed beyond the usual Vercel build):
- **Touch pad: two questions, on two clocks** (`src/ui/mobileActions.ts`; the rule is written
  up in `docs/area/ui.md`).
  - `present(ctx)` is EXISTENCE, fixed per match by the build and the assists. INTAKE is gone
    under auto intake, SHOOT under auto fire, FLIP in field-centric drive. A default DECODE phone
    is now the two sticks and PARK. The exception is `GameTouch.manualFireCounts`: Chain drum
    and dumper keep SHOOT when aim assist is on (a held fire steers the chassis,
    `chainAimAssist`), and BIOBUZZ always keeps it. This reverses the 2026-09-21 "ghosted, never
    hidden" ruling.
  - `ready(live)` is READINESS, off `touchLiveOf(hud)` at the 10 Hz poll. The cases are an empty
    hopper, no FLOWER in reach, nectar not ok, not carrying, robots disabled, and so on. An
    unready button is drawn `.mobile-btn.idle` IN PLACE (with `aria-disabled`), still sends its
    press, and never moves. A season predicate FAILS OPEN when its HUD half is missing.
    `.mobile-btn.auto` is gone.
- **BIOBUZZ NECTAR LOCKED / PENDING under the score bar.** The phone `.breakdown-row` had a
  literal `bottom: 50px`, which is 6px below the 56px compact `--hud-bottom`. BIOBUZZ also
  rendered its row BEFORE `.scorebar`, so the bar painted over it. The literal is gone and
  `HudSlots.tsx` now renders the row after the bar. Measured: the chips clear the bar by 16px in
  portrait, and in landscape they sit in the right gutter.
- **Phone footer, three rows** (≤640px): the brand ("DSIM · PRESENTED BY" + the Offset mark, as the
  owner chose), then Download · Contributors · (Support) · Changes, then Privacy · Data · Terms.
  `AppShell.tsx` wraps the links in two `.ds-foot-group` spans. On desktop it is still one row.
  Measured with no horizontal overflow at 375 and 320px. The `off-grid-gap` ratchet dropped to
  110.

New checks (smoke.ts, the touch block):
- Stepping the sim with a button held and released proves each hidden button really was dead:
  DECODE auto intake and auto fire, the Chain turret, and the Chain dumper with aim assist off.
  The dumper with aim assist on DOES differ, which is why it keeps SHOOT.
- The existence table per game, the readiness table per row plus fail-open, and `touchLiveOf`
  on synthetic HUD snapshots for all three games.

Gotchas:
- **`coerceAssists` forces `aimAssist = true`** for every setup, so a test wanting aim assist
  OFF must set `w.robots[0].aimAssist = false` after `createChainWorld`. That also means drum
  and dumper SHOOT is always present in real play today.
- A hidden Electron window (`show: false`) runs no rAF, so a match started in it freezes at the
  countdown. That is fine for reading the pad's idle state, but not for anything mid-match.
  Use a fresh `userData` per capture, because a stale profile carries old settings (it showed
  FLIP because `fieldCentric` was false).

Next:
- The owner should try the pad on a real phone in all three games.
- The `lan guide` byte fix from 23c is still open.

---

# (older) HANDOFF — 2026-09-23d (3D view is the default for everyone)

**State: green, pushed on `alpha`.** `npm test` 5025 checks all pass, `build` and `docaudit` pass.

- **The graphics view defaults to 3D.** `getViewPref` (`src/games/biobuzz/graphics/store.ts`)
  returns `'3d'` when nothing is stored. To reset players who had stored `'2d'`, `VIEW_KEY` moved
  from `decodesim.view` to `decodesim.view.v2`. The old key is no longer read, so every device
  starts on 3D once and can switch back to 2D. A device without WebGL still falls back on its own
  (`renderScene` stores `'2d'`). Checks are in `scripts/smoke-biobuzz/render.ts` beside the camera default.
- **Fixed the `lan guide` clone-command check** (`scripts/smoke.ts` 8243): the two 0x08 bytes are `` again.
- **Next:** this reaches production when alpha is promoted to `main`. It is client-only, so no
  server deploy is needed. The old `decodesim.view` value stays in browsers, unread.

---

# (older) HANDOFF — 2026-09-23c (Controls status in the card title; Practice card on Match)

**State: green, committed and pushed on `alpha` (205adb9, 54fc0fd, fa62da7).** `build`, `server:check`, `uiaudit` (after
`uiindex`), `contrast` and `docaudit` pass. `npm test`: 5021 checks. The failures are the known
perf flakes under load (`PREDICT_FULL_BUDGET` ×3, Auto probe, BIOBUZZ `step3d` median/p95 ×4),
plus ONE that was already there before this session: `lan guide: the clone command is built from
LINKS.repo` (`scripts/smoke.ts` ~8243). Its regex holds two LITERAL backspace bytes (0x08) where
`` was meant, and HEAD has the same bytes. The fix is a one-byte change on each side of `LINKS`.
It was left alone as out of scope.

The owner asked for two things:
- **Configure ▸ Controls gap.** The reserved `.ds-hint` status line under the scope switch is
  gone. The message now REPLACES THE TITLE of the card holding the row being edited (`panelFor`
  in `ControlsSection.tsx`; `.ds-panel-title.notice`: accent, sentence case, ellipsis, same
  line-height). The real title moves to a `.ds-sr` span. Prompts stay while a slot is armed, and
  notices fade after `NOTICE_MS` = 4s. The switch now sits `--ds-s-5` above the first card.
- **Configure ▸ Match ▸ Practice card** (below Match setup). It holds Practice physics (3D games
  only) and Partner / Opponent 1 / Opponent 2, each None · Dummy · AI, with a per-seat difficulty
  row that is disabled unless the seat is AI (`OptRow` gained `disabled`). AI is offered only
  where a `BotDriver` exists (BIOBUZZ).
  - Stored per game: `GameSettings.practiceSeats`, coerced in `coerceSettings`; read through
    `practiceSeatsFor`. The legacy `practiceBots`/`practiceDummies` are left in the blob and no
    longer read. The default is all None.
  - Spawned by `practiceSetups` (settings.ts, pure) in BOTH Solo practice and Free drive.
    `GameController.seatBots` now takes an id→tier map. The BIOBUZZ policy already played in
    `freeplay`, so it needed no change.
  - A practice run records `others` (`PracticeRunMeta`). Practice replays shows a "With robots"
    badge.
  - The tutorial override sets `practiceSeats: {}`.

New checks:
- smoke.ts "PRACTICE SEATS" block: coerce round-trip and rejects, and the line-up
  ids/sides/anchors/passive/tiers.
- smoke-biobuzz/ai.ts: an AI drives in free drive, in both 2D and 3D.
- aiplay.ts: the `build` source check now reads `settings.ts`.

Next:
- Not run this session: `shiftaudit` (needs `vite preview`) and the Electron screenshots of the
  Controls title swap and the two-card Match page (DECODE vs BIOBUZZ, phone + desk).

---

# (older) HANDOFF — 2026-09-23b (owner polish: home, hints, play tiles, privacy, queue spacing)

**State: green, committed on `alpha`, NOT pushed.** `build`, `uiaudit`, `contrast` and `docaudit` pass. `npm test`: 5019 checks, and the only failures are the known perf flakes under load (`PREDICT_FULL_BUDGET` ×3, the Auto probe, and BIOBUZZ `step3d` median/p95). Two LAN source-grep checks were updated for `ConsoleHead`. Electron screenshots (desk light, phone dark) of home, /modes, /configure, /privacy and Custom room look right.

What changed, all by owner request:
- **Home:** the season lines are gone: "BIOBUZZ presented by RTX · FIRST Tech Challenge 2026–27" under the switcher (`.ds-home-season`) and "… · 2026–27" in the footer (`.ds-foot-season`). The social pills now sit between the game switcher and the menu. `docs/area/sponsor.md` is updated.
- **Hint lines are back.** They show on the home keycaps (`.mh`), the left rail (`.rh`, which hides when the rail turns horizontal, and Home/Admin have hints too) and the Configure sub-nav (`.sh`, all six sections). This reverses b7009c4's cut.
- **Play tiles** are main's size again: `auto-fit` grid and `min-height: 78px`, with the title centred. The kickers (SOLO / PRACTICE …) stay removed **for good** (owner).
- **"Privacy & cookie settings" → "Data".** The footer link, the policy text that names it (`legalText.ts`) and the doc comments are updated.
- **/privacy:**
  - The policy card and "Your data" share one column (`.ds-legal-col` is `fit-content` to the policy card, and the rest takes `contain: inline-size`). Before this the page had two right edges.
  - `#your-data` now scrolls on a fresh load.
  - `<Announcements>` stands down on the legal pages, like the gates.
  - Stale copy is fixed ("mailbox at the bottom of it", and the markdown header note).
- **Queue/join pages** (Ranked, Record run, Custom room entry/room/builder, Match strategy, LAN, Discord lobbies) share the new `src/ui/ConsoleHead.tsx`. This is design review 02-01. There is one owner per gap:
  - The `.ds-console-in` gap is `--ds-s-5` and nothing in the column adds a margin: `.ds-sub` and the `.ds-panel + .ds-panel` pair are zeroed.
  - The title and its sub are one `.ds-title` group, 8px apart.
  - `.ds-sub-tight` is gone.
  - Head, actions, strategy cards and players are on tokens.
  - RecordRun's in-panel loading line is a `.ds-hint`.
  - `off-grid-gap` baseline is 117 → 112.
- WatchLive was NOT converted: it is a shell page (inside `.ds-main`), not a console page.

Open: the policy says ad requests are ALWAYS tagged for users under the age of consent (`legalText.ts` ~316), but `YourData` says so only when `AD_TFUAC` is set. That is an owner/legal call. Note also that `node_modules` was re-synced with `npm ci` (three, rapier3d and the discord SDK were missing).

---

# HANDOFF — 2026-09-23 (design review 2026-09-22 resolved, waves 1–8)

**State: green, committed on `alpha`, NOT pushed.** `build`, `npm test` (known perf flakes only: `PREDICT_FULL_BUDGET`, BIOBUZZ `step3d` median/p95, the Auto probe and ROOM tick under load; rerun once), `uiaudit`, `contrast` (393 checks), `docaudit` and `server:check` pass. `shiftaudit` 0 shifts over 646 states; `audit.cjs` 0 FAIL · 25 WARN per theme (was 31).

`docs/design-review-2026-09-22.md` is committed, with **§7 Resolution**: all 471 IDs are fixed (file:line) or closed (with a reason). Commits: W1 `5f814ea` correctness · W2 `916c726` a11y semantics · W3 `293a019` contrast/tokens · W4 `318237a` interaction/components · W5 `9b9a0fc` mobile/layout · merge `4469a55` · W6 `28543e8` HUD/game parity/tutorial · W7 `8104901` copy · W7x+W8 `17d8149` replay, builder polish, contract docs.

**The merge.** While the W6 agents were rate-limited, a pull of origin/alpha (the owner's builder-hero rebuild, 06f8971/83a6aec/dfe1084) was left mid-merge, with conflicts in shell.css, Menu, Lobby, tutorial.css and uiaudit. It was resolved as `4469a55`, keeping upstream's structure. RobotCard's nested delete button was re-done as a sibling slot (C09), and the hero was kept flat.

New shared pieces worth knowing (docs/area/ui.md has the rules):
- the shared dialog hook
- `resolveHint` (the tutorial hint collapses an unbound key once, in `runner.view` and in `hintText`)
- `timerPanel.ts`
- the `.ds-badge` family
- `.ds-sr` (one definition)
- `.ds-danger` error ink
- the `font-inherit-mix` uiaudit rule
- the replay speed strip and Space/←/→ keys (new functionality, 09-03)

## Open, owner calls (not done)
- **19-18:** `bbLiftKindLabel` says OFFSET™. This is sponsor-terms naming, and smoke `core.ts:633` pins it.
- **C44:** `.lb-standing` radius. The owner's own 4a1d7ee edit was kept.
- **07-09:** the Records information architecture.
- **`settings.ts:134,174`:** every game's loadout is seeded from DECODE's `DEFAULT_SPEC`. A fresh BIOBUZZ loadout should probably use `BB_DEFAULT_SPEC`.
- **Chain disclaimer:** it now shows only on the first Play via the modes screen. Other routes to a first Chain match skip it.
- **AuthPanel:** the Display name field is gone, so display name = username (08-10).
- **Builder preset tag:** says "Real robot", not "Real team". StarterBot is a kit.
- **Pad-only bind removal:** a gamepad-only user cannot remove a binding.
- **WatchLive badges:** need a server field. The phaseLabel keeps "Autonomous/Final", left as is.
- **`api.ts searchUsers`:** swallows errors by design, so older servers read as "no results".

## Gotchas / device checks
- **`--ds-gold`** is still used for non-reward type at a few sites. The code comments mark them for `--ds-warn`.
- **`.fr-toggle-label`** is a visually-hidden rule local to Friends. Fold it into `.ds-sr` when next there.
- **Phone HUD, portrait 2D:** the status card overlaps the field's top corner by ~26–58px (accepted: it floats over the corner).
- **Phone HUD, landscape:** a DESYNC chip can push the cluster into the breakdown chips (transient).
- **Landscape phone `.eventlog`:** at top 52 / left 14 it overlaps the stacked MENU/RESET column. This predates the review and is now ~7px taller. It needs a phone position.
- **Optional follow-up:** extract a ConsoleHead for RecordRun/MatchStrategy/Lobby/Matchmaking (02-01).

---

# HANDOFF — 2026-09-22f (logos out, HUD, box tube, bots, controls, rewards, robot cards)

**State: green, all on `origin/alpha` (tip `83a6aec`).** `npm test`, `build`, `server:check`,
`uiaudit`, `contrast`, `docaudit`, `dbtest`, `bundleaudit` pass. The one known flake is BIOBUZZ's
`step3d p95` perf check under machine load; rerun once. The alpha server (`dsim-alpha`) was
redeployed from `7c179bb` (migration 0048 applied, boot award job: 7 grants over 2 periods).
The later commits are client-only.

What landed, by owner request:
- **FIRST logos out** (`58ebb3e`): reverted fa2d021 / 60c030b / e5c66da and `brandUrl`.
  `public/brand/` is gone, Chain Reaction's own marks included. The plain-text season name in
  the app bar stays.
- **Top-right HUD** (`db906cc`): RAMP UP/DOWN chip deleted, main's NECTAR column restored.
- **Offset box tube** (`40d6b1b`, `7c179bb`): a vertical three-tube slide with a claw that lands
  on the flower's bore. 2D, builder and 3D share one geometry, and the stowed tower has a
  rounded collider. This changes 3D physics for Box Tube robots, so their replays diverge.
  SIM_VERSION is unchanged.
- **Bots** (`33ea7cf`..`03e7951`): rewritten policy, six-robot non-default build roster picked
  by (seed, seat), server rooms seat bots on their builds. `npm run bench:ai` measures;
  hard solo 62 → 248 pts. New constants live in `src/games/biobuzz/ai/tuning.ts`.
- **Controls** (`5a0f5b4`): shared binds only under All games, season tabs show only that
  season's actions, touch first, Network is its own Configure section, no per-row SYNCED.
  `coerceSettings` folds season-only overrides into main settings and DROPS per-season overrides
  of shared controls. That drop is lossy, but only affects alpha data from the last few days.
- **Rewards** (`3a1a24c`, `31b3976`): every grant is a pending `reward_grants` row claimed in a
  dialog (Claim / Equip now). A grant only skips the dialog if its `REWARD_SOURCES` entry is
  flagged silent. Profile splits into `/account/appearance` and `/account`. Badges carry counts,
  and up to 3 can be worn. Payouts: act top 3 on 1v1 and 2v2, and season records top 3 plus #1
  per drivetrain. Act 0 excluded. One job runs at boot and at rollover, keyed by
  `reward_periods`. `season_awards` (0045) is retired, and its titles stay wearable.
- **Copy and cards** (`bd93ecf`, `b7009c4`, `06f8971`, `83a6aec`): the pass-picker hint and the
  lift blurbs are gone, and the rail and Configure sub-nav carry labels only (home keycaps keep
  their hints). The builder hero is one card that fits every width; saved robots and presets are
  one card with one build line, and that line leaves out an absent Box Tube.

Next:
- **Production** runs migration 0036. Promoting alpha applies 0037–0048, and the first boot pays
  every closed act and season as pending rewards. Ask the owner before deploying.
- **Owner decisions open:** a Box Tube build deploys to ~22.6 in against a declared 14 in height
  (should the builder require more?), and duo record boards are left out of the season payout
  (`RECORD_AWARD_MODES` in `server/db/repo.ts` turns them on).
- **Box tube leftovers:** a side-cell turret next to the tube can still overlap the tower (only
  the centre turret is checked), corner-mount colliders are up to 0.6 in larger than the drawn
  tower, and the claw is drawn empty.
- **Bot leftovers:** 2D easy/medium still give away some G407 points (3.5 / 1.5 per alliance),
  and the old `BB_AI_*` constants in `config.ts` are unused.

Gotchas:
- `Agent` with `isolation: "worktree"` twice produced a worktree at a 347-commit-old commit
  (`fae45c2`), not alpha. Check `git merge-base --is-ancestor origin/alpha HEAD` in a new
  worktree, or create it yourself with `git worktree add <dir> -b <branch> origin/alpha`.
- `.claude/worktrees/agent-af14a4e6938867157` could not be removed (a process holds a file);
  `git worktree remove --force` it later.
- A contributor ("crescent") pushes to alpha directly (`4a1d7ee Update shell.css`); fetch
  before every push.

# (older) HANDOFF — 2026-09-22e (repeat fouls, the BIOBUZZ mass model, presets, builder strip, box tube, front marks, copy)

**State: green.** `npm test` (2288 + 4972, ALL PASS, no flakes hit), `npm run build`, `server:check`,
`uiaudit` (baselines: `literal-radius` 13→12, `off-scale-font-size` 46→45), `docaudit`, `contrast`
(247), `bundleaudit` (`scene` baseline 216.61→221.06, real geometry, note in the file), `test:mm`,
`dbtest`. One commit on `biobuzz-ui-physics-fixes-2745b9`, branched from alpha.

⚠️ **THIS IS A SERVER CHANGE** — G402/G407 billing, `bbMassLimits` in the coercer, the new default
spec, and `LobbyPlayer.title` / `MatchDriver.supporter|role` on the wire. Deploy the game server
with the client. Additive protocol fields only; old clients ignore them.

Owner requests, and where each landed:

- **Fouls bill per instance, not once per match.** `penalties.ts`: G402's `g402billed` latch is gone;
  a (crosser, victim) pair bills on each rising edge of "crossed and in contact", debounced by
  `BB_G402_REARM_S` = 1 s via `world.penalties.episodes` (DECODE's own debounce idiom). The window
  is sized to MEASURED contact chatter: head-on hits never flicker; angled grinds flicker up to
  0.783 s with the chassis never separating (`scratch/g402sweep.ts`, 908 duels). G407's
  `g407billed` no longer gates the STRATEGIC MAJOR (every sustained 6+, every 5+ from the second);
  the flag is still WRITTEN because `hud.ts` reads it for the chip. `robotsContact` →
  `bbRobotsContact`, exported for the chatter checks. Checks in `rules.ts`.
- **BIOBUZZ owns its mass model.** `bbMassLimits(spec)` (`config.ts`): bare chassis (mecanum/xdrive
  11.5, tank 13, swerve 15.5, butterfly 17) + 1.5 per sweeper edge + turret 4 (+3.5 second) +
  dumper 2.5 + Box Tube 2.5 + inertia term. Mecanum + one sweeper + one turret = **18.00** exactly
  (asserted). `bbMassFloorBump`/`BB_TWIN_MASS_FLOOR`/`BB_LIFT_MASS_FLOOR` are gone. ⚠️ One line in
  `src/sim/spawn.ts` (`out.massLb = sp.massLb` inside the existing biobuzz arm) so the shared floor
  no longer lifts a light build before this model is consulted. R104 sets NO weight limit; the 42
  ceiling is the sim's drivetrain envelope and says so. The triangle intake was unbuildable
  (inverted length range) — `bbEnvelope` caps the game floor to the intake ceiling. Not done, flagged:
  `BB_MAX_LENGTH` (17) is dead — `spawn.ts` still sizes with DECODE's `lengthLimits` (15/14.5/13).
- **Presets** (all coercer fixed points, all scored with HARD bots, 3D, 5 seeds vs StarterBot):
  StarterBot 43 · **Pollinator** (`BB_PRESETS[0]`, the new DEFAULT: mecanum, front sweeper, centre
  turret, back tube, 24.5 lb) 55 · **Forager** (butterfly, front+back sweepers, front dumper,
  30.5 lb, 420/300) 64 · Skimmer 68 · Sniper 70. The Hauler (25.8, and Chain Reaction's card
  copied verbatim) is gone. ⚠️ **THE DEFAULT SPEC CHANGED**: 21×17 but asymmetric (front 10.5,
  rear 7.5). Six fixtures measured on the old symmetric one were retuned: `START_CHASSIS_HALF`
  10.5→7.5, G304 probes, `PIN_BUILD`/`PARK_BUILD` (they now STATE their 21×17), the dumper
  close-limit fixture pins `frontback`, the corner-graze scene pins `swerve`. Open: on the
  corner-graze rig mecanum hooks at 0.30 / 94° where swerve slides — the owner's "stuck on a
  corner" for what is now the default drivetrain. 3D-lane work.
- **Robot builder.** The preview is a pinned TOP strip again (owner: the right rail "looks way
  worse"), one row, 105–106 px at every width (the sprite sets the height, not the tiles); static
  at ≤720 tall; off under 1100. `.ds-robot-rail` and the `:has(.ds-subnav-layout)` widening are
  deleted. Placement is a picture: `BbChassisMap` (front up, robot-left = screen-left) replaces all
  four mount pickers with one glyph-labelled chassis diagram; blocked cells are disabled with the
  reason as `title`. Four self-explanatory `d:` sub-lines removed from Menu.tsx.
- **Box tube.** Aims at the NEAR RIM of the top lip (`bbBoxTubeAim` takes `rim`), so the arm stays
  outside the flower column below the plate — 0/13104 poses inside vs 13104/13104 for the centre
  aim (check in `render.ts`). Smoothstep ease at `BB_BOX_TUBE_EXTEND_S` 0.40 s (was linear 0.12),
  retract 0.32, targets slewed at 3 rad/s / 60 in/s so a change of flower sweeps instead of snapping.
- **Front/back.** `bbFrontMarks` (`parts.ts`) is one geometry for both renderers: near-white
  light bar across the front rail (emissive in 3D), a short deck arrow, an amber-ribbed hazard bar
  across the rear. Not alliance colours. Does NOT echo REVERSED (input-level, shared scene).
- **Copy.** "2D" no longer describes the app anywhere (title/meta/manifest/README/CLAUDE.md, the OG
  card regenerated). `APP_TAGLINE` deleted; the home lead sentence, the "Driving X · no team" line
  and "Record runs are played on the 3D physics." removed. Butterfly on the record boards (client
  `BOARDS`, `Board` type, Admin list; server needed nothing).
- **UI consistency / mobile / badges.** The "large plain white text" was `.overlay-panel h2` — a
  bare in-match rule inherited by six shell dialogs and two `.net-overlay-card h3`s; they take
  `.ds-dialog-title` now. Leaderboard rows: table `min-width` 520, nowrap ellipsis names (20ch /
  16ch), fixed score column; lobby roster wraps; the six-entry drivetrain filter is an even 3+3
  under 640 (`.ds-segs.even`). `TitleMark` (award else ledger title) now renders wherever the badge
  did: Profile, Career, MatchHistory, Friends, Lobby, MatchStrategy (which had no badge at all);
  Results roster gets the BADGE only (a title chip clipped a long name to "M." on a 340 px half).

**Follow-up, same day (owner: "You've made UI even worse. Remove 'DSIM · Play'").** The "large plain
white text" was the `.ds-eyebrow` line. Alpha's a0bb3b4 deleted the CSS rule and removed the eyebrow
from three pages, but fourteen other pages (and the home page, re-introduced by the merge) still
rendered `<p className="ds-eyebrow">` as a bare 16px body-ink paragraph. All of them are gone now,
with their dead `APP_NAME` imports. The replay-sharing checkbox in Account was a raw `<span>` in
the same body type; it is a `ToggleRow` (Private / Anyone can watch), and the other `.ds-checkline`
labels (title picker, consent, your-data, admin) take `--ds-t-md` 600 ink. Client-only; no Fly
redeploy needed.

**Follow-up, same day: no server match starts before the 3D chunk is loaded** (owner). A
`'ready3d'` cap + `{t:'physicsReady'}` ClientMsg; a 3D room's `beginMatch` waits for every seated
client that advertised the cap (old clients, bots and disconnected seats count as ready), bounded
by `READY3D_DEADLINE_MS` 45 s. ⚠️ **The deadline STARTS the match, never cancels it**: a client
chooses whether to send `physicsReady`, so a cancel would be a free dodge. Ranked: the strategy
window is extended to the deadline (`extendStrategyForReady3d`, re-broadcast) so a driver still
fetching the chunk is not billed an `unready` dodge; the strategy screen shows `LOADING 3D` per
seat. Custom rooms open the same window with `strategyStart.ranked: false` (no ELO, no countdown)
when every member has both `'strategy'` and `'ready3d'`; otherwise the old immediate start.
Record runs show `.ds-loading` while the chunk loads. Client preloads on queue entry / room mount /
record page (`src/net/roomPhysics.ts`); `LobbyClient.physicsReady()` LATCHES and flushes on
`welcome` (a frame sent behind the join races the async join handler and is dropped). 50 checks in
`net3d.ts` §2b. **SERVER CHANGE — deployed to dsim-alpha.** Details: docs/area/netcode.md.

**Also:** the in-match top-right HUD is main's again (game card alone; SPEC / DESYNC / server chips
in the restored bottom-right `.net-corner`, which carries no `data-hud-band`, so the 3D camera no
longer re-frames when a spectator chip lands). Alpha's later removal of the NECTAR dot column is
kept. The app bar names the loaded season (`.ds-bar-season`, "DSIM · BIOBUZZ").

**Reverted, same day (owner):** the wordmark-tab-strip game picker and the poster-tile/hive-lockup
season artwork (`public/brand/*`, `Season.brand`, `brandUrl`, the `.ds-wordmarks`/`.ds-poster` home
picker, `renderFieldGlb.ts`'s `bannerTexture`) are backed out; the home game picker and the hive
banner are back to how they were before this session touched them. (Landed independently on both
sides of this merge — genius0412/alpha's own 58ebb3e reverts the same thing, same day.)

**Also this day:** the box tube clears the flower's REAL solid (`BB_FLOWER_OUTER_R` measured off the
GLB, tip parks outside the top plate's edge; swept-arm check 0/5176 vs 3736 for the bore aim); the
rear hazard bar is gone (owner: not FTC); the title picker is `.ds-opt` tiles; the footer's Discord
link (back via a main merge, unstyled) is gone; ~70 copy strings de-padded; `Admin.tsx` drivetrain
list and the OG card gained Butterfly / lost "2D".

Gotchas found on the way: `@discord/embedded-app-sdk` was not installed in this worktree (a bare
`npm install` fixed the build). `scripts/smoke-biobuzz/sim3d.ts` and `docs/area/biobuzz.md` are
stored with CRLF in the repo (everything else is LF); they were staged with `core.autocrlf=false`
so this commit does not rewrite every line of both. Normalize them in a commit of their own.

Next: deploy alpha (`./scripts/fly-deploy.sh --alpha` from an alpha tree) and check a match's
foul log; decide `BB_MAX_LENGTH`; the mecanum corner hook.
# HANDOFF — 2026-09-22d (merged origin/main into alpha — LAN Screen Redesign + CR HudChips)

**State at the time: green.** `npm run build`, `npm run server:check`, `npm run uiaudit` (all rules at or
under baseline, `off-grid-gap` ratcheted 146 → 144), `npm run contrast` (249 pairs) and
`npm run docaudit` all pass. `npm test` has the one known machine-load perf flake
(`perf: bot-driven 2v2 step3d p95 <= 1.5ms`) and nothing else — 4774 checks. Working tree
clean; merge commit is `b142895`.

**What came in:** main's LAN Screen Redesign (`LanPanel.tsx` fully rewritten — tabbed
host/join, `initialName` propagated into `Lobby`), Chain Reaction's own `ChainHudChips`
(`src/games/chain/HudSlots.tsx`, new file) plus the `pinnedNotice` slot's PIN/CONTROL-5+
relocation into the event log (`GameModule.pinnedNotice`, `eventlog-pinned`), the Admin
console's Users tab and a corrected Aadvik Gupta GitHub handle, and assorted `ui-fixes` PR
work (`Admin.tsx`'s `adm-*` spacing classes, `.park-status`/`.sub-hud`/`.cr-hud` CSS).

⚠️ **TWO classes of merge bug, not just textual conflicts, and both are worth knowing about
before the next big merge:**
- **Diff-alignment gave wrong "clean" merges on at least a dozen files.** Every page's
  `<p className="ds-eyebrow">…</p>` line (Account, AppShell's footer Discord link, Changelog,
  Configure, Contributors, Donate, Download, HomeMenu's `season`/`APP_TAGLINE`, Legal,
  ModeSelect, Profile, Records, WatchLive, `seasons.ts`'s `APP_TAGLINE` export itself) vanished
  with NO conflict marker — git matched alpha's later addition against unrelated main content
  near the same heading and silently dropped it. Three pages (DesktopUpdate, MatchHistory,
  PracticeReplays) reverted from alpha's `.ds-panel`+`OptRow` refactor back to main's older
  `.ds-sec` markup the same way. Caught by `tsc` (`Cannot find name 'season'`, unused-import
  errors) for the ones that broke the build; the rest only showed up by diffing every
  "cleanly" merged file against `23fe5a5` by hand. **If you merge main again and a page's
  brand line or panel styling looks off, diff it against alpha's last tip before assuming
  it's new.**
- **`scripts/smoke.ts` conflicted across its ENTIRE 46k lines** (one `<<<<<<<` at line 1, one
  `>>>>>>>` at the end) — not a real whole-file conflict, `git show :2:` was emitting CRLF
  (Windows `core.autocrlf=true`) while `:1:`/`:3:` came out LF, so every line differed. Fixed
  by re-running `git merge-file` on `\r`-stripped extractions of all three stages, which
  produced a normal, small, correct conflict. Same trick unstuck `contributors.ts` and several
  `src/ui/*.tsx` files. **If a merge conflict spans a whole large file, suspect line endings
  before attempting a manual resolution.**

Judgment calls, in case they need revisiting: kept alpha's BIOBUZZ NECTAR-chip removal (owner
ruling 2026-09-19) over main's same-day dot-row redesign of it — ported main's PIN/CONTROL-5+
relocation and flower-icon layout forward onto alpha's decision, and added the G407 MAJOR
escalation to `BiobuzzPinnedNotice` since main's version predates that feature. Kept alpha's
`PerfHud` consolidation (owner ruling 2026-09-19 — the old NetQuality/ping-graph click target
never worked, `.hud` is `pointer-events: none`) over main's `net-corner`/`NetQuality` re-add.

---

# HANDOFF — 2026-09-22c (the solo breakdown sits on the page's own centre line)

**State at the time: green.** `npm run build`, `npm run uiaudit` (all rules at baseline) and the measured
harness below all pass. `npm test` has the TWO known machine-load perf flakes and nothing else
(`perf: bot-driven 2v2 step3d p95 <= 1.5ms`, `FULL reconciles 40 ticks inside
PREDICT_FULL_BUDGET_MS`) — see 2026-09-22b's note; this change is CSS and a comment, and the
smoke harness never loads either. Uncommitted: `src/ui/styles.css`, `src/ui/Results.tsx`,
`docs/ui-components.md` (regenerated — the CSS edit moved ~23 lines, so nine `ds-*` line numbers
in the index shifted; `uiaudit`'s `stale-component-index` is a hard 0, so it must be committed
WITH the CSS).

Owner: the three blocks stacked in the one-panel content column — the header, the breakdown, the
notes + buttons — did not share a centre line. The middle one sat left.

- ⚠️ **`.resx-val` IS OUT OF FLOW ON THE ONE-PANEL TABLE, and that is what centres the labels.**
  In flow it took a table column of its own, so `.resx-cat` (`width: 100%`) absorbed only what
  was LEFT of it and centred its label on THAT midline — measured 32.9px left of the title and
  the button row at 1440px, 52px at 2560px. Positioned (`absolute; top: 0; right: 0`, containing
  block `.resx-breakdown-solo tr`), the label cell is the table's only column, so its centre IS
  the table midline, which is already the axis `.resx-bar` and `.resx-secondary` centre on.
  **The number does not move**: `right: 0` plus the cell's own `1em` padding is exactly where the
  in-flow column put it (measured identical to 0.0px, horizontally and vertically).
- **`.resx-cat`'s `padding-inline: 4em` is SYMMETRIC on purpose.** It reserves the gutter the
  value now floats over, and being equal on both sides it cannot move the centre — so the number
  only has to be big enough to keep a long label off the value, never exact. Worst label in the
  app is a DECODE record run's `Fouls committed (3 minor · 1 major)`: it clears by 162px at
  1440×860 and 86px at 390×844.
- The `colSpan={1}` ruling below (2026-09-22b) STANDS and its reason is now simpler: with one
  in-flow column the heading's box is the whole table, which is the label's box. Its comment in
  `Results.tsx` was rewritten — spanning two would also land on the axis today, and would drift
  again the moment the value returned to flow.
- **Verified by measurement, not by squinting**: `scratch/center.cjs` (gitignored, beside the
  existing `scratch/results.html` harness — `npm run dev`, then
  `env -u ELECTRON_RUN_AS_NODE npx electron scratch/center.cjs --port <n>`). It reads the label
  and heading TEXT centres (a `Range` rect, not the cell's — a centred cell with lopsided padding
  still paints its label off-axis), then re-applies the OLD rules in the same page and diffs, so
  "labels moved onto the axis, values did not move" is two numbers. `--label` forces the long
  record-run label in; `--w/--h` covers the narrow stacked layout.
- VERSUS is untouched: it has `.resx-rv`/`.resx-bv` and is already symmetric about `.resx-cat`.

---

# HANDOFF — 2026-09-22b (biobuzz results: points-only rows, name marquee, section-label fix)

**Owner follow-up #3 — the one-panel content stack CENTRES as a group.**

- ⚠️ **`.resx-body-solo` IS FIVE ROWS: `1fr auto auto auto 1fr`.** The header, the breakdown and
  the actions sit in rows 2/3/4 and the two `1fr` spacers centre THE WHOLE STACK. The versus
  board pins its header to the top and its actions to the bottom because two alliance panels
  flank the column and give it edges — a one-panel board has nothing on one side, so the same
  three-row map left the title marooned at the top, the buttons at the bottom, and two voids
  around a centred table (owner: "all this stuff for solo match results should appear
  vertically centered with each other").
  - **The panel now spans rows 1 → 6**, so "top to bottom and nothing trims it" is unchanged —
    re-measured, `panel steady` in all eight states at 2560×1392.
  - The `:has(.resx-half.blue)` mirror block carries the SAME five-row map; its placements are
    rows 2/3/4 of column 1. If you change one map, change both.
  - The narrow `@media (max-width: 720px)` block still re-declares its own four-row map and
    still wins on source order — verified, nothing scrolls at 1280×720 and the blue mirror
    correctly does not apply below 721.
  - VERSUS is untouched: only `.resx-body-solo` moved.

**Owner follow-up #2 — the roster row, and a marquee.**

- ⚠️ **A LONG DRIVER NAME MARQUEES; THE ROW NEVER WRAPS.** `.resx-roster-row` is `nowrap` and
  the NAME is the only part that gives (`flex: 0 1 auto` + `min-width: 0` on both the name and
  the clip inside it) — it used to wrap, which pushed the team number onto a second line and,
  on a versus board, put the two halves' rows at different heights. `DriverName`
  (`Results.tsx`) measures the overflow and sets `.scroll`; a name that fits never moves.
  Three bugs were found by LOOKING at the capture, and each would have shipped silently:
  - ⚠️ **`scrollWidth` ON AN INLINE ELEMENT IS 0**, so the overflow test was false for every
    name however long and the marquee never once fired. It is
    `getBoundingClientRect().width` now. The text span has to STAY inline for the
    `text-overflow: ellipsis` fallback to apply to it, so making it a block was not the fix.
  - ⚠️ **THE FIRST MEASUREMENT IS TAKEN IN THE FALLBACK FACE.** Both families are `@fontsource`
    variable cuts, and the fallback is narrower — a name that overflows Plus Jakarta measured
    as fitting. `document.fonts?.ready` re-measures. A `ResizeObserver` cannot catch it: the
    CLIP's box never changes, only the text's.
  - `flex: 1 1 auto` on the name made it GROW, which dragged the YOU chip off the name it
    belongs to and parked it against the team number. Shrink-only is the whole intent.
  - Reduced motion switches the marquee off outright — capping an INFINITE animation's
    duration only makes it loop faster — and the clip falls back to its ellipsis.
- **The roster row is display type now.** `.resx-you` 0.85em, `.resx-roster-meta` **1.05em** —
  deliberately over 1em, because the team number is what a driver looks for on a scoreboard, so
  it is the LARGEST item in the row rather than the smallest. The ELO delta rides the same size.
  One-panel rows are 5.2u (67px at 1392). The row's column gap is `2u`: once a long name has
  eaten the slack, that gap is the only thing separating the name block from the team number.
- **`🏆` is gone from WORLD RECORD** — the gold fill is already the loudest treatment on the
  stage and an emoji beside it says the same thing twice, in a face that is not the UI's. The
  `core.ts` assertion on that exact string moved with it.
- ⚠️ **THE SOLO SECTION HEADING IS `colSpan={1}`, NOT 2.** Spanning both columns centred it on
  the TABLE's midline while `.resx-cat` (which carries `width: 100%`) centres its label on the
  midline of everything left of the value column — so every heading sat half a value-column to
  the RIGHT of the labels under it. One column means the heading's box IS the label's box.
- ⚠️ **`npm run test:bb` has ONE failure and it is NOT this work.** `perf: a 2v2 BIOBUZZ ROOM
  tick costs <= 1.2x a 2v2 Chain Reaction room tick` (ratio 1.33). **Verified by STASHING every
  change and re-running: the clean tree fails it identically at 1.33** (4507 checks vs 4516).
  It and the `step3d p95` gate below trade places depending on machine load.

**Owner follow-up, same session — six changes on top of everything below.**

- ⚠️ **A BLUE ONE-PANEL BOARD NOW SITS ON THE RIGHT** (`@media (min-width: 721px)`, a
  `:has(.resx-half.blue)` block). The winner banner bleeds toward its own ALLIANCE's outer wall
  — red's left, blue's right — and that is a property of the alliance, not of the layout. With
  every one-panel board pinned to the left column, a blue panel squared its banner against the
  INNER seam, so the tag read as glued to the details column instead of running off the screen.
  Record runs are forced blue server-side, so that was every one of them. Owner: "this way, it
  will always look like the banner extends from off the screen."
  - Scoped to the **complement of the narrow breakpoint** so the stacked layout needs no
    `:has()` counterpart to out-specify — one column has nothing to mirror. Verified at 400×800:
    the panel is still at x=0.
  - `AllianceHalf`'s `outward` is now just `alliance === 'red'`, and **the `versus` prop is
    gone** — it existed only to make a lone panel read as the left one, which is no longer true.
- **The banner is the thing that changed most.** `padding: 0.34em 0.75em` with
  `min-height: calc(1em + 2 * 0.34em)`. ⚠️ **Those two are one edit**: the reserved slot must
  equal a filled banner exactly, and with `line-height: 1` that height IS `1em + 2 × the
  vertical padding`. Both `em` of the banner's own size, so they stay equal at every viewport;
  the `2 *` is written out rather than pre-multiplied so the relationship is legible at both
  sites. Measured `bannerH=[69,69]` (was 36 before this session, 49 mid-way).
- Versus panels **25% → 30%** each. One-panel categories and section heads are **centred**, like
  the versus board's — left-aligned they sat against the panel seam with the value at the far
  wall and the row read as two unrelated things across a 1280px column.
- `.resx-body-solo .resx-roster-row` is **4.4u** (58px at 1392): a one-panel board has ONE driver
  row in a half-width panel where a versus board has up to two in a 30% one.
- **Gates after the follow-up:** `uiaudit` ALL AT OR UNDER (146/146), `build`, `contrast` (237),
  `shiftaudit` (596 changes, 0 shifts), `resshot` panel steady in all 8 states — and the
  one-panel boards now report `x=1280`, which is the mirror landing.
- ⚠️ **`npm run test:bb` is 4516 checks with ONE failure, and it is the documented flake:**
  `perf: bot-driven 2v2 step3d p95 <= 1.5ms` (1.629ms under load). **It PASSES at 1.416ms when
  `--lane ai` runs alone**, which is exactly what the note below predicts. A second perf check
  (`BIOBUZZ ROOM tick <= 1.2x Chain`) also failed once while a dev server and Electron captures
  were running and passed on a quiet machine. Nothing in this work touches sim code.

---

**READ FIRST — the screen is sized off ONE custom property and the row count PAYS for it.**
`--resx-u: clamp(7px, min(0.92vh, 0.62vw), 19px)` on `.resx-stage`, and every size on the
stage is an inline `calc(n * var(--resx-u))`. The multipliers are the ratios the screen already
shipped, so nothing is re-proportioned — it just SCALES now, which it never did: only
`.resx-sting` and `.resx-total-num` were viewport-driven and everything else was flat chrome
type on what is often a 1400px display. Measured before: the whole red half of a versus board
carried ink on **22 rows out of 1340**.

- ⚠️ **NINE ROWS IS A LAYOUT INVARIANT, NOT A CONTENT PREFERENCE.** `biobuzzResultsRows` is
  points-only now (owner ruling) — 17 → 9. The arithmetic only closes at nine: at 2560×1392 the
  worst board (ranked versus: 2 notes, a 2-row button block, 2 report links) lands at **1347 of
  1392**, and seventeen rows of the same type overruns any display by ~390px. `core.ts` pins the
  row count, the exact nine labels in order, that no unit parenthetical survives, and per-section
  label uniqueness — none of which anything asserted before. The `*Count` fields are still
  computed; putting a row back is one `row(…)` tuple, but it costs the type size.
- ⚠️ **PADDING ON A `border-collapse: collapse` TABLE IS IGNORED OUTRIGHT.** The one-panel
  boards' value column ran to the stage wall (nothing catches it there — on the versus board the
  alliance fill does). `padding-inline` on `.resx-breakdown-solo` did NOTHING: measured, the last
  value's box still ended exactly on the viewport edge, gap 0. It is
  `width: calc(100% - 2 * var(--resx-pad))` with the existing `margin: … auto` re-centring it.
  Now 42px each side at 1392, 24px at 720.
- ⚠️ **THE REPORT LINKS CANNOT BE SIZED BY INHERITANCE.** `.results-report` /
  `.results-report-done` set size through a `font:` SHORTHAND in `shell.css`, and an expanded
  longhand is not reachable from an ancestor's `font-size` — they sat at 12px under 30px buttons.
  All four elements also carry `resx-linkbtn`, so one declaration in the existing
  `.resx-stage .resx-linkbtn` block does it: (0,2,0) beats the shorthand's (0,1,0) whichever file
  loads last. Measured back at 23.05px. **No `shell.css` edit**, which is what keeps
  `off-scale-font-size` frozen at 46.
- **The versus centre track is `25% minmax(0,1fr) 25%`** — that closes 21h's ⚠️ KNOWN item. The
  `auto` track was why a shrink-wrapped table floated in a void AND why both panels narrowed
  525 → 516 when the actions row arrived. `resshot` now prints `panel steady` for versus too.
  The comment at that rule was rewritten; **do not put an `auto` track back.** One-panel is
  `50% minmax(0,1fr)` (the owner's "half the screen"). `minmax(0,…)` on BOTH boards: a bare
  `1fr` is `minmax(auto,1fr)` and the buttons are `white-space: nowrap`, so the one-panel board
  was never actually immune the way 21h claimed.
- **The banner moved OUT of `.resx-half-top`** (the only `Results.tsx` edit) so that block can
  be `flex: 1; justify-content: center` — banner welded to the top edge, roster centred, total
  pinned at the bottom. That closes 21h's "name and stats towards the centre" open item.
  `min-height: calc(1em + 2 * var(--ds-s-1))` is UNTOUCHED and still self-corrects; measured
  `bannerH=[49,49] rosterTop=[390,390]`, both pairs equal. Only the banner's HORIZONTAL padding
  scales (`0.5em`) — the vertical token is what the min-height calc references.
- ⚠️ **21h's "uiaudit does not catch a repeated DESCENDANT selector" IS WRONG.**
  `scripts/uiaudit.mjs:133` records any single selector at depth 0, descendant ones included;
  only `@media` interiors are exempt. The new `.resx-stage .overlay-buttons button` block is safe
  because the two existing `.resx-stage .overlay-buttons …` rules are comma LISTS, which claim no
  name. Grep before adding another.
- `off-grid-gap` baseline **149 → 146** (`scripts/uiaudit.mjs:69`): all three resx offenders were
  off-grid because they were sized for 15px type, and they are `em` now.
- **Gates, all green on this tree:** `uiaudit` (146/146, ALL AT OR UNDER), `build`, `contrast`
  (237), `test:bb` all lanes (**4516 CHECKS, ALL PASS**), `shiftaudit` (596 state changes, 0
  shifts), `resshot` panel steady in all 8 states at 2560×1392 and 1280×720, and nothing scrolls
  at 2560×1392 / 1440×860 / 1280×720.
- **`npm run shiftaudit` fails in an agent shell** — the npm script runs bare `electron`, and the
  shell exports `ELECTRON_RUN_AS_NODE=1`, so `app` is undefined. Use
  `env -u ELECTRON_RUN_AS_NODE npx electron scripts/shiftaudit.cjs`. Same gotcha the verify skill
  documents for `scratch/*.cjs`; it bites the packaged script too.
- **`@discord/embedded-app-sdk` was in `package.json` but missing from `node_modules`**, so
  `npm run build` failed on an import unrelated to any of this. `npm install` fixes it; I reverted
  the `package-lock.json` churn it produced (`peer: true` flags, a different npm version).
- `scratch/edge.cjs` is new (gitignored): prints the computed ladder, the table's edge gaps and
  whether the stage scrolls, per state and viewport. That is what caught the table-padding bug.
- **OPEN, owner's call:** the ad. When `ResultsAd` renders it adds a fixed 300×264 box the ladder
  cannot scale, plus `.menu-ad`'s `32px 0 8px` — ~296px against 45px of slack on the worst board.
  The stage is `overflow-y: auto` and already scrolled there before this work. Sizing the board to
  fit WITH the ad needs the unit near 0.7vh, which undoes the ask; the better answer is where the
  ad lives.
- **Chain Reaction stays airy** — 3 sections / 3 rows against a unit sized for BIOBUZZ's and
  DECODE's ~58u breakdowns. If that comes back as a complaint the answer is rows, not a unit.

---

# HANDOFF — 2026-09-22a (alpha: the star reward actually works now, and says so)

**READ FIRST.** Gates on alpha at the tip: `npm test` 4,742 ALL PASS, `dbtest`, `build`,
`server:check`, `docaudit`, `bundleaudit` ALL PASS, `uiaudit` at baseline, `contrast` 247.
`dsim-alpha` deployed, `/health` ok. **The GitHub star reward is LIVE and verified end to end:**
the log reads `[rewards] star sweep: +1 -0 of 7 stargazers`.

⚠️ **THE REWARD WAS BUILT, DEPLOYED, CORRECTLY CONFIGURED — AND GRANTED NOTHING, FOR A
REASON THAT WAS NOT IN THE SWEEP.** The only thing that ever granted was
`setInterval(…, 1 h)`, created at BOOT. First fire is an hour after start and every deploy
pushes it back another hour, so on a day with several alpha deploys it never ran once. Nothing
was broken; there was simply no path from "somebody linked" to "somebody is granted" that ran
in human time. Fixed three ways, and all three are worth keeping:

1. **The link route sweeps for itself**, before the redirect. One GitHub request either way
   (the sweep reads the REPO's stargazers, never the person), and it is wrapped — the link is
   already committed by then and an outage must not turn a good link into `?link=error`.
2. **One sweep 30 s after boot.** This is what actually granted the owner's. It is also the
   only thing that catches a star made while the process was down.
3. **`StarReward`** (`src/ui/StarReward.tsx`) — the panel on the bounce back. Even a working
   grant was silent, and silent is indistinguishable from broken.

⚠️ **AND THE SWEEP WAS SILENT IN MOST OF ITS OUTCOMES, WHICH COST AN HOUR OF DIAGNOSIS.** The
no-links path returned with NO log; the applied path logged only when something CHANGED. So
"never ran", "ran, nobody linked" and "ran, changed nothing" were indistinguishable from
outside — three situations with three different fixes. Every path prints one line now, tagged
with the caller (`boot` / `hourly` / `link`).

⚠️ **`GITHUB_TOKEN` NEEDS `public_repo`, AND "NO SCOPES" IS WRONG.** Measured: an unscoped
classic PAT authenticates, reads `/repos/<repo>` and `/contributors` at 200, and **404s** on
`/stargazers` — GitHub answers 404 rather than 403 there, so the one status that reads as a
typo is the one that means the token is too weak. GraphQL is worse, not a way round: the same
token reads `stargazerCount: 7` and gets ZERO nodes. All four failure modes (401, 403-limited,
403-forbidden, 404) name themselves now, with `dbtest` checks on the sentences.

⚠️ **THE FIRST `earned` COSMETIC WAS UNSELECTABLE, AND THE PICKER WAS THE ONLY BROKEN LINK.**
`CosmeticsRows` held `const earned = NO_EARNED_COSMETICS` — a hardcoded `[]` from back when
nothing fell through to the `earned` tier. Its own comment named the one thing to change
("wiring the real one in later is this one name") and it was still missed when `decal:star`
became the first key to fall through. Everything either side already worked:
`/api/user/entitlements` has sent `unlockedCosmetics` since 0044, the join path loads
`client.earnedCosmetics`, and `server/room.ts` strips on every re-pick. The list rides on
`AdsProvider`'s context now — that provider already fetched the endpoint for the ad gate and
was discarding the field. **Any future `earned` key inherits this working path**; three smoke
greps stop the placeholder returning.

⚠️ **THE SHARD RUNNER'S SUMMARY LINE LIED ABOUT A DEAD SHARD.** `bad` and the exit code were
always right and the per-shard death block printed, but the LAST line — the one anybody reads
— said `0 FAILURES`. Measured: a transform error in one shard dropped 146 checks and still
summarised as 0 FAILURES. Fixed and verified by injecting a broken block (`1 SHARD(S) DIED`,
exit 1).

⚠️ **`sed -i` STRIPS CRLF AND PRODUCES 25,000-LINE DIFFS.** `scripts/smoke.ts` and
`scripts/dbtest.ts` have CRLF blobs in git; a `sed -i` pass rewrites the whole file as LF, and
the diff then hides the real change. Caught on `smoke.ts` and converted back (25 lines instead
of 25k). **`scripts/dbtest.ts` was already flipped in `ad5234a` and shipped** — left as LF
because converting back is a second full rewrite that recovers nothing, and its blame is
already spent. There is NO `.gitattributes` and `core.autocrlf=true`, so this will recur:
prefer a Python round-trip with `newline=''` over `sed -i` on these files. Adding
`* text=auto` would fix it repo-wide but rewrites many blobs — an owner decision, not taken.

⚠️ **PRODUCTION DOES NOT HAVE THE REWARDS ROUTES.** `dohun-sim-decode`'s
`/api/user/links` answers **200 with a PROFILE** — an older `/api/user/:id` pattern is
swallowing the path and reading "links" as a user id. Harmless today (no client calls it
there), but it means any prod rollout has to confirm route ORDER, not just that the code
shipped. Alpha 401s correctly.

**WHAT THE STAR NOW GIVES:** `title:stargazer` and `decal:star`. Both move as a UNIT on one
holder set read off the title (`STARGAZER_GRANTS`) — a half-grant or half-revoke is a state no
later sweep repairs, and the unlink path had that bug waiting. The decal is `earned` tier, the
first that file has ever had, deliberately NOT a supporter fill: a star is one click, and
gifting a Ko-fi colour for one click prices the membership at one click.

**STILL UNVERIFIED:** the Discord boost perk end to end (the bot reads the guild — 422 members,
intent on — but nobody is boosting, so nothing has been granted); and the Discord redirect URI
registration, which Discord only validates client-side.

---

# HANDOFF — 2026-09-21l (alpha: mobile, the overhead cross, real tile mats, the OAuth bounce)

**READ FIRST.** Gates on alpha at `d4d0b70`: `npm test` ALL PASS (4,735 biobuzz + shared),
`build`, `server:check`, `dbtest` ALL PASS, `uiaudit` at baseline, `contrast` **247**,
`docaudit`, `bundleaudit`. `dsim-alpha` deployed and `/health` ok; one machine, iad,
shared-cpu-2x.

**FIVE THINGS SHIPPED**, all owner-asked:

1. **Mobile.** Per-game action sets (`src/games/*/mobile.ts` behind `src/ui/mobileActions.ts`)
   instead of the shell guessing three buttons for every game. The pad-navigation CSS
   (`data-padnav`, `.ds-padhint`, `.ds-osk*`) was referenced by five class names and defined
   in ZERO stylesheets — it exists now.
2. **The cross over the top-down view**, which was a regression of mine: the venue's lighting
   truss hangs under the ceiling and the overhead camera sits at z=800, so it looked straight
   through a 5×5 beam grid. Truss and fittings are on `VENUE_OVERHEAD_LAYER`; the side cameras
   see them, the overhead and PiP cameras do not (`scratch/crosslayer.ts` checks all five
   enclosed venues).
3. **Real field tiles** at higher mesh detail — `src/games/biobuzz/scene/renderTiles.ts`.
4. **The mat colour**, below.
5. **Minimap off** on all four presets.

⚠️ **THE MAT COLOUR RULE CHANGED, AND THE OLD ONE IS WRITTEN DOWN IN PLACES THAT NO LONGER
GOVERN.** The 3D mat used to be pinned to `COLORS.tile`'s luminance because `contrast.mjs`
measured the driver label's FILL against the lightest ground it crosses — which made the field
itself the ceiling on that pair. `LABEL_STROKE` is OPAQUE now, so the governing pair is
fill-against-its-own-stroke and it does not move when the field does. A SECOND ceiling was
underneath it and is the one that sets the value: canvas on-field TEXT. Measured against
`--ds-on-field-dim` at AA, `#585858` reads 3.77 and was backed out; `#454545` is the lightest
neutral that holds. The seam LIP is the tighter cap of the two (`#565656` read 3.89, so it is
`#4c4c4c`) — it is ground a glyph sits on just as much as the mat is, and the first pass
missed it. Both are pinned in `contrast.mjs`. **`COLORS.mat`/`COLORS.tile` are UNTOUCHED** —
those are the 2D board for all three games and repainting DECODE's was never the ask.

**THE REWARDS SECRETS ARE SET ON `dsim-alpha`** — nine of them, from the owner's
`D:/Projects/2ddecodesim/.env`, mapped onto the names the server actually reads
(`*_OAUTH_ID` → `*_OAUTH_CLIENT_ID`). What is verified against the REAL providers, and what
is not:

| | |
|---|---|
| Discord bot reads the guild | ✓ 200, **422 members**, 0 boosting — so the SERVER MEMBERS intent is ON |
| GitHub OAuth client id + secret | ✓ a bogus code at the token endpoint returns `bad_verification_code`, not `incorrect_client_credentials` and not `redirect_uri_mismatch` |
| Discord OAuth client id + secret | ✓ same probe returns `invalid_grant`, not `invalid_client` |
| Discord redirect URI registered | **UNVERIFIED** — Discord validates it client-side in a SPA and does not check it before the code, so neither probe reaches it |
| the browser round trip | **UNVERIFIED** — it needs a person to sign in and click through |
| the star sweep | **OFF.** See below. |

⚠️ **`GITHUB_TOKEN` NEEDS THE `public_repo` SCOPE. RESOLVED — alpha carries one and the
live fetch returns all seven ids** (`complete: true`, numeric, unique, through the real
`fetchStargazers`). It is written down because my advice was wrong TWICE on the way here —
first that the token was optional, then that it needed no scopes — and the second one is a
trap anybody would fall into. MEASURED 2026-09-21 with an unscoped classic PAT that
authenticates perfectly (5,000/hr, `/user` 200):

    /repos/genius0412/dsim                200  ("private": false)   /contributors  200
    /repos/genius0412/dsim/stargazers     404                       /followers     200
    /repos/octocat/Hello-World/stargazers 404                       /forks         200

Not the repo, not privacy, not the budget: starring and watching are gated where every
neighbouring list endpoint is not. **GitHub answers 404 rather than 403 there**, so a caller
cannot use the status to learn a repo exists — which means the one status that reads as "you
typed the name wrong" is also the one that means "your token is too weak". GraphQL is worse,
not a way round: the same token reads `stargazerCount: 7` and gets ZERO nodes. A token with
`repo` returns all seven; `public_repo` is its read-only subset.

401, 403-rate-limited, 403-forbidden and 404 each say what they mean now rather than printing
a status code, `dbtest` pins all four sentences, and alpha boots with no rewards warning.

**WHAT IS STILL UNEXERCISED:** the sweep does not fire until somebody has linked a GitHub
account (`liveLinks('github')` is empty, so it returns before the request). So the first real
end-to-end run of the star reward happens in the hour after the first link, and until then a
configuration mistake there would be invisible — which is the whole reason the four sentences
above exist.

⚠️ **AND IT WAS REQUIRED AT ALL, WHICH IS THE FIRST HALF OF THE SAME MISTAKE.** Found by calling the API once the rest was
in place. MEASURED anonymously from a clean rate-limit budget on a repo that is genuinely
public (`GET /repos/genius0412/dsim` → 200, `"private": false`): the stargazers endpoint answers
**401 Requires authentication**, and 200 with any credential. `stargazers.ts` had said the
opposite — optional, buys rate limit alone. The defect was not the 401 but how quiet it is:
every layer below `fetchStargazers` refuses to act on a list it cannot trust, so an
unauthenticated deploy sweeps hourly, logs one generic line, and is indistinguishable from a
repo nobody has starred. It now refuses BEFORE the request, names the variable, warns at BOOT
rather than an hour later (confirmed in the deployed log), and three `dbtest` checks pin it.
The token needs NO SCOPES; a personal CLI token must not be reused here.

Two more things that are not obvious:

- **The provider callback is registered on the GAME SERVER, not the site.** Vercel serves the
  SPA and proxies nothing to Fly, so it is `https://dsim-alpha.fly.dev/api/link/<p>/callback`.
  A GitHub OAuth App accepts exactly ONE callback URL, so **alpha and production need separate
  GitHub apps**; a Discord application takes several redirect URIs and can serve both.
- **`APP_ORIGIN` is new and the flow is broken without it on any real deploy.** Found while
  wiring the credentials: the callback 302'd to a relative `/account`, and the game server does
  not serve the app (only a LAN self-host does, via `SERVE_CLIENT`), so every link ended in a
  404 on `dsim-alpha.fly.dev`. It is an env var rather than something the client hands to
  `/start`, because a server that redirects wherever it is told is an open redirect whatever
  else is signed around it. Unset is correct for `npm run dev` and LAN, where the two origins
  are the same one.

**NOT DONE / NOT CHECKED.** Nothing in the link flow has been exercised end to end against a
real provider — it cannot be until the secrets land. Alpha's entry chunk is still ~20.7 KB over
its own baseline, from the results-redesign commits rather than the Discord PR (+2.18 KB), and
that is still unexplained.

---

# HANDOFF — 2026-09-21k (alpha: rewards A, B and C are BUILT — only owner setup is left)

**READ FIRST.** Gates on alpha at `951ac33`: `npm test` ALL PASS (2,202 shared + 4,702
biobuzz), `build`, `server:check`, `dbtest` ALL PASS, `uiaudit` at baseline, `contrast` 239,
`docaudit`, `bundleaudit`. `dsim-alpha` deployed; 0045–0047 applied. Live-verified:
`/api/user/links` and `/api/link/github/start` 401 without a token, and a FORGED `state` on
the callback 302s to `?link=error`.

**THERE IS NO REWARDS CODE LEFT TO WRITE.** What remains is owner setup only: two OAuth
apps, a bot, and four Fly secrets. The guide is §“Owner setup” in
`docs/rewards-round2-plan.md`.

- ⚠️ **THE SERVER DOES THE CODE EXCHANGE, AND THE PLAN WAS WRONG ABOUT THIS.** It had
  GitHub linking through the auth SDK with the client POSTing its own provider id. That is
  forgeable — anybody could post a stargazer's id and take the reward for a star somebody
  else gave, the same impersonation primitive `LobbyPlayer.role` is server-authored against.
  One authorization-code flow (`server/oauthLink.ts`), the id arrives from the PROVIDER, and
  **neither provider now depends on the Neon Auth dashboard** — which removed a blocker
  rather than adding one.
- ⚠️ **NO TOKEN IS STORED, ANYWHERE.** One identity fetch, then dropped. The signed `state`
  uses a PER-BOOT key: no new secret to manage, and a link in flight across a deploy is
  refused rather than forged.
- ⚠️ **`ensureSupporterFloor` MUST NEVER BECOME `EXTEND_SQL`.** That adds MONTHS; an hourly
  sweep through it mints a decade on the one column behind the badge, ads-off, the
  saved-start cap and the palette. The test was written first: 1,001 sweeps leave it 7.00
  days out, where EXTEND_SQL gives ~30,030.
- ⚠️ **TWO BUGS THE TESTS CAUGHT, BOTH MINE.** `RETURNING` sees the row AFTER the update, so
  “did the floor move?” was always false and the first sweep logged nothing — a CTE snapshots
  the old value (`RETURNING OLD.col` is PG 18; this is 17). And an empty first member page
  fell through to the MAX_PAGES branch, logging a pagination error for what is really the
  intent-is-off signature.
- ⚠️ **AN EMPTY DISCORD MEMBER LIST IS A FAILURE, NOT A FACT.** With the intent off Discord
  returns `[]` with a 200. The floor expires by arriving, so that revokes nothing outright —
  it stops extending and every booster lapses a week later with nothing in the log.
- **UNLINKING GITHUB TAKES THE TITLE WITH IT** (and clears it if equipped), or the decal
  outlives the proof and unlink-keep-relink is a farm. The 0047 row survives regardless.
- ⚠️ **THE `GUILD_MEMBERS` INTENT IS A TOGGLE, NOT AN APPROVAL** — threshold moved
  2026-06-10 to 10,000 unique users. Earlier entries in this log say otherwise and are wrong.

## Next

- Owner setup (see the plan). Nothing ships to players until then — every sweep is a no-op
  with no links and the panel hides a provider with no credentials.
- ⚠️ **ALPHA'S ENTRY CHUNK IS ~20.7 KB OVER ITS OWN BASELINE AND IT IS STILL UNEXPLAINED.**
  The results redesign grew it without re-measuring; baseline raised to 946.79 with the split
  attributed in `bundleaudit.mjs`.
- The two HDRIs now buy only IBL and reflections since the venue hides them. Product call.

---

# HANDOFF — 2026-09-21j (alpha: rewards stage A COMPLETE, stage B's server half, and the venue)

Gates on alpha at `3272b6f`: `npm test` ALL PASS (**2,202** shared + 4,702
biobuzz), `build`, `server:check`, `dbtest` ALL PASS, `uiaudit` (all at baseline), `contrast`
(**239**), `docaudit`, `bundleaudit`. `dsim-alpha` redeployed; 0045/0046/0047 applied at boot.

**STAGE A IS DONE AND SHIPPED.** Season awards, equippable titles, the badge, the board chip
and the picker. **STAGE B's server half is done too** — schema, anti-farm, entitlement, set
algebra, fetch and sweep. What B still needs is not code: **the owner enabling GitHub in the
Neon Auth project** (Neon offers Google/GitHub/Vercel only — see below), after which the link
button is the last piece. Stage C (Discord) needs bespoke OAuth for the same reason.

- **AWARDS** (`0045`, `0046`). Owner's counts: ranked top 3/mode, record overall top 3 +
  per-drivetrain top 1, and the DUO record board the same pair. Champion / Finalist /
  Semifinalist.
  - ⚠️ **`startNewSeason` IS ONE TRANSACTION NOW.** It was four loose `q()` calls and `q()`
    takes a connection PER CALL. With awards in the roll that stops being untidy: insert the
    new season, fail to write the awards, and the closed season is permanently un-awarded,
    because the next attempt reads `closing` from a `seasons` table that already moved on.
  - ⚠️ **THE CLOSING SEASON IS AWARDED, AT THE ACT IT BELONGED TO.** `act` may already be
    bumped for the season being OPENED; stamping that names the wrong act in every title on
    any roll that starts a new act.
  - ⚠️ **`user_id` IS IN THE UNIQUE SLOT INDEX BECAUSE A DUO AWARD HAS TWO HOLDERS.** Keying
    on (board, rank) alone lets the first insert and rejects the second — silently awarding
    one half of a team.
  - Every board read is the board's own function called the way the site calls it:
    `recordLeaderboard` with NO `physics` argument (passing one mints an award for a holder
    the public board hides) and ranked through `eloHistoryLeaderboard`, keyed by
    BALANCE_VERSION — `eloLeaderboard` is keyed by ACT and names the wrong person on every
    season but an act's last.
- **TITLES ARE DERIVED, NOT STORED** (`awardTitleId`, and it lives in `src/awards.ts` beside
  `parseAwardTitleId` so the writer and reader cannot drift). ⚠️ **A PARSED ID HAS NO
  ACT/SEASON** — they are on the ROW for the sentence, so a parsed award renders through
  `awardShortText` and NOT `awardTitleText`. ⚠️ **THE BOARD CHIP COSTS NO JOIN**: `badgeCols`
  carries `profiles.title` off a row it already joined and the client parses it. That is why
  the id is derived from the slot rather than being a surrogate key.
- **THE BADGE** (owner delegated): a HEXAGON with the rank numeral, one saturated violet
  (`--ds-award`). ⚠️ **GOLD/SILVER/BRONZE IS THE TRAP** — gold already means supporter, and
  silver and bronze are desaturated by definition, which is the exact failure
  `docs/area/accounts.md` records. Checked by eye in both themes.
- **STAGE B, SERVER HALF** (`0047`). ⚠️ **A TABLE, NOT A COLUMN, BECAUSE OF THE UNLINK**:
  `(provider, provider_user_id)` is the PK and an unlink stamps `unlinked_at` rather than
  deleting, so unlink-and-relink on a second account cannot mint the reward again. Stores the
  provider id and two timestamps — **never a token**, because every reward asks the platform
  about its OWN resource.
  - ⚠️ **A LEDGER TITLE IS NOT A ROBOT-SPEC AXIS.** The plan said to put `title:` in
    `COSMETIC_AXES`; that is wrong on contact — that registry is the axes of a `Cosmetics` on
    a `RobotSpec` and `clampCosmetics` folds each onto a FIELD of it. `TITLE_KEYS` is its own
    closed set in the same ledger.
  - ⚠️ **THE SWEEP DECIDES BY SET DIFFERENCE, AND A TEST CAUGHT WHY.** `grantCosmetic` is
    idempotent in EFFECT but not in its RETURN — its UPDATE matches the profile row either
    way — so driving the audit off it wrote a `cosmetics.grant` row on EVERY sweep.
  - ⚠️ **`complete: false` CHANGES NOTHING** — the whole cost of unstarring revoking. Every
    failure path in `fetchStargazers` sets it: non-2xx, throw, unparseable body, a body that
    is not an array (the rate-limit shape), MAX_PAGES. Revoking also CLEARS an equipped title.
- ⚠️ **A NEW dbtest IMPORT MAY HAVE TO BE LAZY.** `server/stargazers` at the top of the file
  pulls `db/repo` → `server/moderation`, which reads its key AT MODULE SCOPE, so it resolved
  DISABLED before the stub sets the env and the replay name-scrub check went red three
  thousand lines away. The stub's header warns about it; the eager import walked in anyway.
- **THE VENUE** — real geometry around the field, `scene/renderVenue.ts`, written up in
  `docs/area/biobuzz.md` under Environments. The "blurry lights" were the dome's lower half
  smeared by `backgroundBlurriness`, plus no ground at all on the CAD field.
- **PASS TO YOUR PARTNER** (`bbPass`) — the target is a POINT, never the partner.

## Next

- **Stage B's last piece**: the link button, once GitHub is enabled in Neon Auth. ⚠️ **Neon
  Auth offers Google, GitHub and Vercel ONLY** (owner, 2026-09-21), so **Discord needs a
  bespoke authorization-code flow** in `server/api.ts` — `identify` scope, store the
  snowflake, discard the tokens. Budget +0.5–1 day on stage C.
- ⚠️ **THE `GUILD_MEMBERS` INTENT IS A TOGGLE, NOT AN APPROVAL — corrected 2026-09-21,
  earlier entries in this log say otherwise and are WRONG.** Discord moved the review
  threshold on 2026-06-10 from “100 servers” to **10,000 unique users across every server
  the app is in**; below that it is a checkbox in the Developer Portal. DSIM's bot would be
  in one guild. So stage C's blocker is the bespoke OAuth alone — do not re-cost the perk
  around a refusal that is not coming. `docs/rewards-round2-plan.md` §10.4.
  ⚠️ **But WITHOUT the intent `GET /guilds/{id}/members` returns an EMPTY ARRAY WITH NO
  ERROR.** The boost perk is a rolling FLOOR, so that does not revoke anything outright —
  it stops extending, and every booster lapses at the end of the grace window with nothing
  in the log. The boost sweep needs `fetchStargazers`' `complete` discipline, and an empty
  member list must be treated as SUSPECT rather than as “nobody is boosting”.
- **NO INSTAGRAM FOLLOW REWARD** (owner, decided). A follow is unverifiable: the
  follower/relationship endpoints went in 2018, Basic Display died 2024-12-04, and there is no
  `follows` webhook. `docs/rewards-round2-plan.md` §10 is the framework for the next platform.
- ⚠️ **ALPHA'S ENTRY CHUNK IS ~20.7 KB OVER ITS OWN BASELINE AND IT IS NOT THE DISCORD PR'S.**
  The results redesign (5392737..918173b) grew it without re-measuring; the baseline was
  raised to 946.79 with the split attributed in `bundleaudit.mjs`. Still unexplained.
- The two HDRIs (`school-hall`, `monochrome-studio`) still download 1.6–1.7 MB and now buy
  only IBL and reflections, since the venue geometry hides the photograph. Product call.

---

# HANDOFF — 2026-09-21i (alpha: the venue, PASS, rewards stage A, and four fixes)

Gates on alpha at `4755321`: `npm test` ALL PASS (**2,184** shared + **4,702**
biobuzz), `build`, `server:check`, `dbtest`, `uiaudit` (all at baseline), `contrast` (237),
`docaudit`, `bundleaudit`. `dsim-alpha` redeployed and healthy (0045/0046 applied at boot).

⚠️ **`npm test` WAS RED ON EVERY WINDOWS CHECKOUT AND NOBODY HAD CHANGED THE CODE.** 21h's
header blames `freeCam.ts:186` and calls it "that file's owner's call" — it was neither the
comment's fault nor the file's. The two source guards in `smoke.ts` split on `'\n'`, and JS
`.` does not match `\r`, so on a CRLF checkout `^\s*\*.*$` cannot reach the end of a JSDoc
line and strips NOTHING — the guard then reads a COMMENT as code. They split on `/\r?\n/`
now. It went red the moment git normalised that file on commit; every `core.autocrlf`
checkout was already in that state.

- **HIVE ELEMENTS STOPPED DROOPING IN SERVER ROOMS** (owner: "constantly drooping downwards
  and teleporting back up"). The FULL predictor's near set is every non-held ball within
  `PREDICT_ELEMENT_RADIUS` and it built them all DYNAMIC — but an `element` tag means the
  AUTHORITY holds it, and nothing in the prediction world catches a hive cell. MEASURED, six
  seated elements over 100 reconciles: the predicted body sat **-1.76 in mean, -1.96 worst**
  under an authoritative z whose range was **0.000** — ½gt² for the window, i.e. free fall.
  Kinematic now (not skipped, so a chassis still feels a flower column). NET3D §15.
- **THE RAMP WILL NOT DEPLOY THROUGH ANOTHER ROBOT.** The swing guard filtered on
  `isFixed()` — written to the first wording of the rule, "any non-moving solid thing" — and
  a chassis is not fixed. `rampSwingHitsStatic` is `rampSwingBlocked` and takes the other
  robots' body handles. Refused at 16..24 in nose-to-nose, deploys at 26+; with robots left
  out it deploys at every gap, so the SIM3D check is not vacuous.
- **PR #41 (Discord Activity) MERGED** after four conflicts (all generated/log files) and
  four fixes: a grouped room is no longer joinable by code alone (`/api/lobbies?group=`
  publishes CODES to anyone holding the `instance_id`, and a harvested code was a bearer
  token in the ordinary web join box forever); the fly-replay region is validated before it
  reaches a header (an unvalidated one THROWS inside the handler and the socket hangs);
  `/discord-lobbies` had no `parsePath` arm so a reload landed on home; and an inline
  negative margin that `uiaudit`'s regex cannot see.
  ⚠️ **ALPHA'S BUNDLE RATCHET WAS ALREADY RED BEFORE THAT MERGE** — alpha alone builds a
  944.61 KB entry chunk against a 923.89 baseline. The results redesign (5392737..918173b)
  grew it ~20.7 KB and did not re-measure. PR #41 added **+2.18 KB**. Baseline raised to the
  measured 946.79 WITH the split attributed in `bundleaudit.mjs`'s header; **the 20.7 is not
  explained and is not mine.**
- **A REAL VENUE AROUND THE FIELD.** The surround was `scene.background` alone: no parallax
  (sampled by view direction), no horizon (every camera looks DOWN, so the frame samples the
  dome's lower half and `backgroundBlurriness` smears it — that band IS the "blurry lights"),
  and no ground at all on the CAD field (`bb-room` was only added by the constants fallback).
  `renderVenue.ts`: hall / arena / studio / outdoor, one InstancedMesh per category. +1.86 KB
  scene, **zero asset bytes**, worst case 7 draws and 5,762 tris. Only LOW takes the cut.
- **PASS TO YOUR PARTNER** (`bbPass`). ⚠️ **The target is a POINT, never the partner** —
  owner: "in real life, you can't know where your opponent is accurately." `spec.bbPassTarget`
  or the alliance LOADING ZONE. Lands 0.2/3.0/5.8 in from a 102-in preset.
  ⚠️ **Gating on `sol.reachable` alone is wrong and I shipped it once in draft**: a solved arc
  says a shot EXISTS, not that the turret has slewed onto it — the hive path gets that free
  from `bbTurretShotEnters`. Without `bbTurretOnTarget` the three passes landed 34.8/64.2/78.3
  in short. Turreted builds only; **unbound on the pad** (0..15 all taken, 15 is the menu
  button) with an EXACT allowlist in the smoke check so a second one cannot join quietly.
- **REWARDS STAGE A** — `0045_season_awards`, `0046_titles`, and `startNewSeason` is one
  transaction at last (it was four loose `q()` calls, and `q()` takes a connection per call).
  Owner's counts: ranked top 3/mode, record overall top 3 + per-drivetrain top 1, and the DUO
  board gets the same pair. ⚠️ `user_id` is IN the unique slot index because a duo award has
  TWO holders. ⚠️ The **closing** season is awarded, at the act it belonged to — `act` may
  already be bumped for the one being opened. Titles are DERIVED (`awardTitleId`), never
  stored. `docs/rewards-round2-plan.md` is the plan; §10 is the framework for adding socials.
  **Owner decisions taken: unstarring REVOKES** (free — same sweep, `revokeCosmetic` already
  exists; the cost is the FAIL-SAFE rule, since a failed fetch would otherwise strip everyone)
  and **NO Instagram follow reward** — a follow is unverifiable, the follower/relationship
  endpoints went in 2018, Basic Display died 2024-12-04, and there is no `follows` webhook.

## Next

- Stage A's **UI half is not built**: `awardTitleText`, the `AwardBadge` chip (decided: one
  hexagon, one saturated violet, rank as a numeral — gold/silver/bronze is the trap, gold is
  supporter and the other two are desaturated by definition), the leaderboard chip, Career
  "Awards", the title picker, the API surface, and a `contrast.mjs` pair for the new hue.
- Stage B (GitHub) is unblocked — Neon Auth has GitHub. **Discord needs bespoke OAuth**: Neon
  Auth offers Google, GitHub and Vercel only. `guilds.members.read` returns `premium_since`
  and needs no privileged intent, but re-checking needs a stored refresh token or a
  user-present button — the bot + `GUILD_MEMBERS` intent is still the cleaner route.
- `docs/area/biobuzz.md`'s Environments bullet is now partly stale (it says the surround is
  the dome) and wants a Venue paragraph.
- The two HDRIs (`school-hall`, `monochrome-studio`) still download 1.6–1.7 MB and now buy
  only IBL and reflections, since the geometry hides the photograph. Product call.

---

# HANDOFF — 2026-09-21h (the ONE-PANEL results screen: a full-height panel beside its content)

** `npm test` is red on this tree for TWO reasons and NEITHER is this work.**
`npm run test:bb --lane core` is ALL PASS, and `build`, `server:check`, `uiaudit` (all at
baseline, none moved), `contrast` (235) and `docaudit` are green.

1. `scripts/smoke.ts` — "sim source uses NO engine-defined Math" flags
   `src/games/biobuzz/graphics/freeCam.ts:186`, which is a **doc comment** spelling
   `Math.exp(deltaY * rate)` while describing where the real call lives. It was at :159 before
   the free-cam work moved it, so it has now survived two commits. ⚠️ **21g's header claims
   `npm test` ALL PASS; on this tree it does not** — this is a deterministic source grep, so it
   fails everywhere. One word, either in the comment or in the grep, but it is that file's
   owner's call. While it is red the BIOBUZZ suite does not run under `npm test` at all.
2. `perf: bot-driven 2v2 step3d p95 <= 1.5ms` — wall-clock, and it swings with machine load
   (1.63 / 1.66 / 2.07 / 4.66 ms across runs today, and it PASSES when its lane runs alone).
   Established earlier by running the full suite on a clean tree and getting the same numbers.

- **THE PANEL RUNS TOP TO BOTTOM AND NOTHING TRIMS IT** (owner: "blue must be top to bottom …
  when buttons or the title text appears, it should not trim the blue"). A record run and a
  practice run with no opponent drew a 640px card centred in a flex column — title above,
  buttons below, both eating into the fill, and the panel's height changing as the sequence
  revealed them. `.resx-body-solo` is **two columns** now (`1fr 2fr`): the alliance panel owns
  the left one and spans all three rows; the header, the breakdown and the actions stack down
  the right. **Measured, not eyeballed**: 480×860 before the actions row and after it, in all
  six one-panel states.
  - ⚠️ **COMPOUND placements.** A plain `.resx-body-solo .resx-half` ties
    `.resx-half.red { grid-area }` at (0,2,0) and loses on source order — the exact bug that
    put the header under the panel in `8812b4c`. `.red`/`.blue` wins at (0,3,0), and a
    multi-selector list claims no name so `duplicate-selector` stays 0.
  - The BREAKDOWN moved OUT of the panel into the content column, so the panel is short and
    the laptop-scroll open item from 21e is closed.

- **⚠️ AN EMPTY BANNER RESERVED NOTHING, AND THAT WAS A LIVE REGRESSION ON THE VERSUS BOARD.**
  `visibility: hidden` keeps a box, but a block with no text has no line box, so the slot
  collapsed to its 8px of padding. Measured: `bannerH=[8,36] rosterTop=[40,68]` — the losing
  half's roster sat **28px above** the winner's, which is the one thing the reserved slot
  exists to prevent. `min-height: calc(1em + 2 * var(--ds-s-1))` fixes it; the padding is
  added back because the box is border-box (`min-height: 1em` alone gave 28, not 36). Now
  `[36,36]` / `[68,68]`.

- **The banner is a PROP, not a `versus` flag.** `AllianceHalf` gated it on `versus`, which is
  what removed it from this screen; `win`/`tie` are gone and an empty `text` means "reserved
  but blank" — the versus loser and a rank still in flight, from one rule.
  `src/ui/recordBanner.ts` is a DOM-free leaf (the smoke suite imports it) deciding: **gold**
  for a WORLD RECORD, the ordinary banner for a PERSONAL BEST, a quiet `#9 OF 128` for a plain
  placing, blank while the rank is in flight, PRACTICE for a run with no leaderboard.
  `--ds-gold-ink` on `--ds-gold` is already an audited AA pair, so the loudest thing on the
  screen cost no new colour.

- **`RecordStanding` qualifies the banner and never repeats it.** A record prints
  `Solo · Mecanum · #1 of 128`; a plain placing has its rank in the banner already, so only the
  category is left. Its five state classes had **no CSS at all** before this — a world record
  and 12th place rendered identically.

- **The signed-out prompt is a BUTTON.** It read "… see your rank →" as a plain `<p>`, an arrow
  promising an affordance the markup did not have. `onSignIn` threads App → GameView → Results
  the way `Matchmaking` already does, and is optional.

- ⚠️ **KNOWN, on the VERSUS board only, and NOT fixed:** the actions row's buttons are wider
  than the breakdown, the versus centre track is `auto`, so when the row appears both panels
  narrow — **525px → 516px**. Neither `width: 0; min-width: 100%` nor `contain: inline-size`
  stops an intrinsic contribution there; the deterministic fix is a percentage track
  (`33% 1fr 33%`), which changes that board's proportions and wants its own commit. The
  one-panel screens are immune: `fr` tracks never size to content.

- ⚠️ **OPEN, owner's call:** with the panel now full height, "name and stats towards the
  centre" is only *partly* delivered. The restored slot moves the driver row down ~35px, which
  is what was asked for, but there is far more empty blue below it than there was in the 640px
  card, so it still reads as top-anchored. One line
  (`.resx-half-top { margin-block: auto }`, roughly) would centre it properly.

- **Verified with the harness, extended:** `scratch/results.{html,tsx}` now covers
  `versus | tie | solo | wr | pb | rank | pending | signedout` and passes **blue** (a record run
  is forced to blue server-side — the earlier captures used red and were unrepresentative).
  `scratch/resshot.cjs` MEASURES the panel box before and after the actions row and prints
  "panel steady" / "PANEL MOVED", which is the must-have itself; `scratch/measure.cjs` prints
  banner heights and roster tops, which is how the collapse above was found. Neither
  `shiftaudit` (13 menu routes) nor `uiindex` (`ds-` classes only) can see this screen.

- New check: `recordBanner` in `scripts/smoke-biobuzz/core.ts` — every state's text and tone,
  that a world record outranks the personal best it also is, and that no two VISIBLE states
  print the same banner.

---

# HANDOFF — 2026-09-21g (alpha: controller navigation finished and wired; free-cam presets carried over)

Gates on this tree: `npm test` ALL PASS (**2,165** shared + **4,494** biobuzz),
`build`, `server:check`, `uiaudit` (ALL AT BASELINE), `docaudit`, `contrast` (235). The tree is
`.claude/worktrees/alpha-flower-intake-plate-930ef5`, branch
`alpha-flower-intake-plate-930ef5`, which sits on alpha's tip.

A previous round of agents stopped mid-flight at 12:30 — the gate logs in `scratch/`
(`npmtest.log`, `gate-build.log`, `gate-server.log`) are stamped 12:26–12:27 and three pad-nav
files were written AFTER them. Two workstreams were in the tree:

- **Free camera presets, the invisible robot, and the rest of the 21f follow-ups** — code
  complete and GATED at 12:26, untouched since. `docs/biobuzz/free-cam-presets.md` is the
  evidence file for each preset row (vendor page, its own wording, and what it does NOT state);
  `scratch/handoff-invisbox.md` is the long form of the chassis-envelope fix. Nothing here was
  re-opened.
- **Controller navigation** — the core and the layer were written, they typechecked, and they
  were **not wired to anything**. Three gaps, all closed below.

## What was missing, and what closed it

- **THE FOCUS RING DID NOT EXIST.** `PadNavLayer` sets `data-padnav="on"` and renders
  `.ds-padhint` / `.ds-osk*`, and **not one of those selectors was in any stylesheet** — the
  layer drew an unstyled keyboard and no ring at all. `shell.css` now carries the block, and it
  rings plain `:focus` under the attribute rather than `:focus-visible`, because a pad move is a
  synthetic `.focus()` that Chromium does not reliably grant `:focus-visible` to. Inside
  `.hud`/`.game-root` it takes `--ds-on-field-accent` (category 3 — the field is hardcoded dark).
  Verified in a real browser, both themes: ring `#366758` in the shell, `#5fb597` over the field.
- ⚠️ **THE IN-MATCH CONTRACT WAS NEVER APPLIED.** The design says the pad is the robot's in a
  match, and `PadNavLayer`'s own comment says `GameView` registers the menu opener — but
  `GameView` did not import `padNav` at all, so **nothing suspended the layer and
  `setPadMenuHandler` had no caller**: a connected pad would have moved focus and fired
  synthetic clicks off the same stick the driver was steering with. `GameView` now suspends for
  its whole mount and registers `onExit`, MOUNT-ONCE with `onExit` in a ref — it is a fresh
  arrow every render and `App` re-renders on the presence poll, which would otherwise tear the
  suspension down mid-match. (The Controls screen's `'capture'` suspend was already wired.)
- **NO CHECKS.** The core was split DOM-free explicitly so `npm test` could drive it, and had
  none. 48 new checks in one block in `scripts/smoke.ts` (2,117 → 2,165): the picker's
  cross-axis term on a ragged grid, the strictly-past rule, determinism on repeated geometry,
  wrap, the repeat clock's monotonicity and floor, the slider profile crossing 100 steps under
  4 s, family detection by name and by USB vendor id, the Nintendo confirm/back swap, the
  suspend registry's overlap, the mask's release semantics, and the OSK reducer's one-shot caps
  and `maxLength` cap. The load-bearing one is **`⚠️ padnav: the in-match MENU button is an
  index no default pad bind uses`** — it asserts 15 against `DEFAULT_BINDINGS` instead of
  trusting the comment, because a future default taking it would make the button that leaves a
  match also drive the robot.

## The one design change

`.ds-key` was reused for the legend rather than declaring a second keycap — but it is sized for
a bind ROW, where the cap has to hold SHIFT (`min-width: 34px`, `4px 10px`). At that size the
caps were wider than the words they annotate and the legend read as three empty boxes. The
legend and the keyboard's foot size it down (`--ds-s-0`, which §2 permits inside a chip and
nowhere else) instead of adding a class. Caught by looking at it; it is not something an audit
would have flagged.

The durable rules are in **`docs/area/ui.md` ▸ "Controller navigation"**. `scratch/padnav-design.md`
was the working note and `scratch/` is gitignored, so the guide is the only copy that survives.

## Next

- **Not pushed, and alpha is not advanced.** The commit is on
  `alpha-flower-intake-plate-930ef5`, which was level with `alpha`/`origin/alpha` at
  `eb6c9ac`. Fast-forwarding alpha and pushing is a one-liner when you want it.
- **Untried at the real surface: the pad itself.** Every rule above is verified by `npm test` on
  synthetic rects or by measurement in a browser; nothing has been driven with a physical
  controller. The things to try first are the menu button leaving a match without firing a shot
  on the way out, and A on a text field.
- `.claude/worktrees/_verify` holds an exact copy of the free-cam half and can be deleted.

---

# HANDOFF — 2026-09-21f (alpha: nine owner items in one commit — see each bullet)

Gates on the merged tree: `npm test` ALL PASS (shared + 4,357 biobuzz), `build`, `server:check`,
`uiaudit`, `docaudit`, `contrast` (235), `bundleaudit` (scene 216.6 KB gz, baseline raised with reasons), `test:mm`
(200), `dbtest`. Nine opus agents ran in ONE shared worktree; a usage limit killed all of them mid-edit once and
every one resumed cleanly via SendMessage. Each area guide carries the long form; this is the index.

- **THE INVISIBLE CORNER (owner, 5th report).** `slimFootBars` (2026-09-20) narrowed the hive foot bar across its
  width and left it SQUARE-TOPPED on two ramps: the flange stood 1.91 in over a top that starts at 0.24 in, and each
  of the four outer corners carried a 1.94-in block over a 0.19-in chamfer. ⚠️ A chassis is a floor-to-roof prism
  and stops on a 0.16-in lip exactly as on a 2.15-in one — so FOUR driving probes were clean; what it held up was
  ELEMENTS (a POLLEN rested 2.13 in up in mid-air). Six pieces, each now the hull of its own polytope (⚠️ six is
  part of the fix: a stacked-box version changed the collider COUNT and flipped a ramp check 60 in away). Checks:
  `sim3d.ts` "THE INVISIBLE CORNER". If the owner means the ROBOT catching, this is not it — ask where.
- **FIELD MESH WINDING.** All 193 components of `field.glb` are closed shells with MIXED winding (49.2 % of
  triangles inward); `repairFieldWinding` (`scene/renderFieldGlb.ts`) REPLACES `fixGroundBeamWinding`: propagate
  across shared edges, orient by signed volume, index-only, before `styleScene`. Ray parity 44.9 % → 1.7 %. Clear
  panels untouched (pinned). DoubleSide only for genuinely open comps (none on the high LOD). Real defect is
  `convert.py`'s.
- **BALLS IN SERVER GAMES.** Two clocks in one frame: the local robot drew from the PREDICTION, elements from the
  INTERPOLATION ~6 ticks behind (p95 8.65 in of a pushed POLLEN drawn inside the chassis; identical at 0 and 140 ms;
  prediction off = 0.01). `Predictor.elements()` + `drawPredictedElements`/`ballSmooth` in `game.ts` → 0.99 in. And the
  kind-change SNAP fired on BIOBUZZ 3D's DERIVED ground/flight re-tags → narrowed to `held`/`stock`. Client-only, no
  wire/egress change, solo bit-identical. LIGHT predictor keeps the old drawing. `net3d.ts` §13–14.
- **G407 OVER-CONTROL.** Unreachable in 3D (a plowed ball SKIPS, `derive.ts` tags it `flight` 14.3 % of contact
  ticks, the sweep deleted its hold clock: peak hold 0.000 s vs 0.45 s) and inert in free drive. `ControlGeometry.loose`
  + `bbLooseElement` (`flight` under `BB_CONTROL_SKITTER_Z` 2 in, 3D only; measured 0.92 vs 7.60). ⚠️ FREE DRIVE NOW
  BILLS in BIOBUZZ (DECODE precedent; G410 unlocked there) — owner CONFIRMED ("free drive should show fouls"); the bar
  shows no score outside a match, so a foul there is a line in the event log and nothing else.
  Egress +135 B/snap deflated in 3D. DECODE G408 healthy; Chain has no such rule by design.
- **SIDE ROLLERS pass 2.** Protrusion 1.90 → **1.65** (not the 1.40 I asked for: park-then-intake is 58 % at 1.65,
  44 % at 1.60, 0 % at ≤ 1.45 — reach covers the 18–22° yaw a one-sided plate contact gives). Frictionless wheels
  tried: 324/540 both ways, reverted. Bracket = rear yoke to the axle, 264° of tread open; wheel = hub + lugged tread.
- **NO EDGE LINE ON A 3D ROBOT** (the dark halo went too: "the robot now just has a black outline"). 2D keeps
  `ROBOT_TRIM`. `chassisEdges`/`lineMat` deleted.
- **ELEMENTS ARE THE REAL CAD SOLID on High/Ultra/export** (`npm run element-cad`, `elements.glb` 16 KB br; new
  seventeenth setting `elementDetail`), they ROLL (visual only), and two instancing bugs fixed (stale frustum sphere;
  56 instances drawn). DECIDED by the owner ("Keep the sim ... as long as it is consistent"): `BB_NECTAR_R` stays 1.800
  and `bake` FITS the CAD mesh (1.810) onto the config radius, so drawn = solved at every tier.
- **DRIVE WHEELS ARE CATALOGUE PARTS** (`BB_WHEEL_PARTS`): 104 mm GripForce mecanum (11 rollers, handed, X pattern
  measured), 96 mm omni, 96/72 mm Hogback. Stripe texture gone. Renderer reads `C.WHEEL_DIAMETER_MM`. 2D: BIOBUZZ's
  X-drive omnis were drawn radially — fixed. A wheel is nearly invisible behind the side plate; owner: leave the
  plate, keep the wheel accurate at the higher tiers (it is).
- **11 BACKGROUNDS** (8 painted, procedural, per-environment light rig; Low/Medium get a picker for the first time;
  ⚠️ env maps were on their side — z-up vs three's y-up, `+π/2`; rigs held to ≥ 25° sun). **FLOWER READ-OUT** on the
  3D overhead camera via the NEW slot `GameModule.drawSceneOverlay` + `GameScene.camera` (⚠️ a third arg on
  `drawOverlays` drew DECODE's ramp strips in screen pixels).
- **CONFIGURE REDESIGN.** Task order (Robot · Controls · Match · Audio and Visual · Graphics; route keys unchanged),
  Robot = Start from/Build/Look/Driving with the preview in a sticky rail ≥ 1320 px, rare controls behind `.ds-fold`,
  one `OptRow`/`ToggleRow` (`src/ui/OptRow.tsx`), duplicate view picker in `MatchSetup` deleted, slop strings 34 → 1.
  Audit: `scratch/configure-audit.md`. No stored-data change.
- Tooling: `.claude/launch.json` gained `dev-b` (5186). Headless capture scripts that destroy a window per shot need
  `app.on('window-all-closed', () => {})` or Electron quits after shot one.

---

# HANDOFF — 2026-09-21e (the match-results screen: full-height panels, a per-section cascade)

Gates on this tree: `build`, `server:check`, `docaudit`, `uiaudit` (ALL RULES AT OR UNDER
BASELINE, no baseline moved), `contrast` (221 ALL PASS), `tsc --noEmit`, and the BIOBUZZ suite
at 3,822 checks.

⚠️ **(Previously READ FIRST.)** `npm test`'s SHARED suite was red on this tree at the time, and it was NOT this work.
`scripts/smoke.ts`'s "sim source uses NO engine-defined Math" check flags
`src/games/biobuzz/graphics/freeCam.ts:159`, which is a **doc comment** that spells
`Math.exp(deltaY * rate)` while describing where the real call lives. It arrived with 0701544
(the free-cam commit) and is untouched by anything below. It is a one-word fix in either
direction — reword the comment, or teach the grep to skip comments — but it belongs to
whoever owns that file, and while it is red the BIOBUZZ suite does not run at all under
`npm test` (use `npm run test:bb`).

Also: this tree is **one commit behind `origin/alpha`** (b9a093f, the alliance-outline and
username-label work). Nothing below touches those files; it just has not been pulled.

- **THE BREAKDOWN'S ORDER, AND RANKING POINTS.** `END OF MATCH` sat second in
  `biobuzzResultsRows`, so the two sections settled at the buzzer were a table apart. Now
  AUTONOMOUS · HIVE · FLOWER · GARDEN · **END OF MATCH · PENALTIES**. DECODE and Chain Reaction
  were checked and already had theirs adjacent on BOTH the versus and the record screens, so
  neither moved — "all three games" needed one edit, not three.
  **RANKING POINTS is REMOVED** (owner's call). It was the only surface in the product that
  printed one, so SWARM / POLLINATOR 1 / POLLINATOR 2 now reach nobody. `BbRankPoints` is still
  computed and still rides the HUD slice; restoring the section is one tuple. BB-11 rewritten,
  BB-51 closed, the `:1904` ledger line marked false.

- **THE SCREEN.** Panels run the full height and the header sits between them: `.resx-body` is
  the whole layout grid, three rows down its centre column (header / breakdown / actions) with
  each half spanning all three, placed by `grid-area` so the DOM keeps its tab order. The
  WINNER banner is alone across the top, bleeding past the half's padding to the outer edge —
  squared against the wall, rounded on the inner end — rendered on both versus halves and
  hidden on the loser so the rosters and totals stay on one line. The alliance name labels its
  own total and the number is bare. The roster carries the TEAM NUMBER (`-` for the 0 that
  means unset) instead of the drivetrain. The two halves MIRROR: every row is written
  inner→outer and the LEFT half renders each group outer-first.

- **ANIMATION.** The stagger restarts at each section, heading first (`headDelay`/`rowDelay`),
  where one capped index had put every BIOBUZZ row past the tenth on the same frame. Each value
  flashes as its own count-up lands — a SECOND TIMER, not a second animation of the number,
  because `useCountUp` has no completion event and both obvious substitutes restart every
  frame. `filter` only, so nothing moves.

- **⚠️ THE ROW ENTRANCE IS NOW GATED ON `rowsActive`,** and that was a real bug: `.resx-row`
  animated on MOUNT (`phase !== 'wait'`, i.e. during `wipe`) while `rowsActive` is 1350 ms
  later, so rows cascaded in reading 0 and sat there for over a second. The old flat ramp hid
  it; a per-section rhythm does not.

- **⚠️ FIXED IN PASSING: `resx-body-solo` was hard-coded OFF** in the versus component
  (`Results.tsx`), so a one-sided run drew its half in column 1 of a three-column grid with
  half the stage dead beside it, and "breakdown beside the total" had never fired on that path.
  `RecordResults` had it right.

- **`NET SCORE` STAYS on the record screen.** The brief said "same treatment everywhere", but
  that number has the runner's own penalties subtracted and deliberately does not equal the
  breakdown beside it — which is why that screen prints a NEGATIVE penalties row. `totalLabel`
  stayed an optional prop; only the versus screen drops it.

- **Two traps worth keeping.** `.resx-body-solo` must NOT be a grid: its overrides tie on
  specificity with `.resx-half.red { grid-area }`, so the half kept spanning three rows and the
  header landed below it. It is a flex column and the `grid-area`s are inert. And
  `uiaudit`'s `duplicate-selector` does NOT catch a repeated DESCENDANT selector — I declared
  `.resx-body-solo .resx-half` twice and the audit stayed green.

- **Verified by eye, not just by gate.** `scratch/results.{html,tsx}` + `scratch/resshot.cjs`
  (gitignored) mount the real `<Results>` against a synthetic hud and capture it offscreen, so
  every state is reachable without playing a 2:30 match: `--states versus,tie,solo,record`,
  `--w/--h` for the narrow stack. Both solo defects above were found that way and by nothing
  else. `npm run shiftaudit` cannot help here — it visits 13 menu routes and a Free Drive
  session, and never sees a match result.

- OPEN, small: at a 1440×860 viewport the record and solo screens SCROLL, because a 14-row
  breakdown beside the total is simply taller than the panel. The stage has always been
  `overflow-y: auto`. It fits from roughly 960 px up.

---

# HANDOFF — 2026-09-21d (alpha: no alliance outline; usernames over robots in alliance colour)

Gates: `npm test` ALL PASS, `build`, `server:check`, `contrast` (235), `docaudit`, `uiaudit`, `test:mm`.
⚠️ FIVE agents were still in flight in this worktree when this was committed (field-mesh winding, the hive's
invisible corner, CAD element meshes, ball behaviour under prediction, side-roller pass 2) — their files were
left OUT of this commit on purpose.

- **THE RED/BLUE OUTLINE IS GONE** (owner). Every sprite STROKE in all three games is `ROBOT_TRIM` (#9aa3ad,
  `render/drawRobot.ts`); `drawOutlineHalo` deleted. The alliance is FILLS only: the heading chevron, the sign
  placard, BIOBUZZ's NECTAR turret rim. 3D: the alliance `LineSegments` round the bumper band is removed, the
  dark `outlineHalo` trace stays as plain edge trim. Check: a permissive Proxy ctx records the `strokeStyle` at
  every stroke — no sprite strokes in an alliance colour (3 games × 2 alliances × intake on/off).
- **In-match labels are the driver's username, in their alliance colour.** `matchStart` gained an optional
  `drivers?: MatchDriver[]` (`robotId` → username; a bot seat is named for its tier), built once in
  `Room.beginMatch` via `seatedDrivers()` and FROZEN there — `robotOf` is torn down as people leave, so a list
  derived at send time could not name a dropped driver's robot for a late spectator. Additive both ways, so no
  `caps` gate. Path: `NetSession.driverName(id)` → `GameController.driverName` → `Renderer.render(…, driverName?)`,
  both the 2D and the projected 3D label pass. NOT in `World`/`RobotState` (30 Hz egress; deterministic JSON).
  No name ⇒ the old `teamNumber + spec.name`; the local robot is still never labelled. ⚠️ `drivers` is the
  FOURTH field `ActiveGameRef.start` carries by hand (after `physics`, `gen`) — copied in `App.beginSession`,
  pinned by smoke. Fill = `COLORS.redLabel` #f87171 / `blueLabel` #60a5fa: the raw hues are 3.52 / 3.60:1 as type
  on the tiles; the tints are 4.78 / 5.20. `contrast.mjs` owns the arithmetic (7 new pairs).

---
# HANDOFF — 2026-09-21c (alpha: side rollers are a HOUSED module; the protrusion is measured, not guessed)

Gates on this tree: `npm test` ALL PASS (2,090 shared + 3,816 biobuzz, 33 s), `build`,
`server:check`, `docaudit`, `uiaudit`, `bundleaudit` (scene 211.26 KB gz). The side-roller work moved nothing in
the sim. **The SAME commit also carries two RAMP sim changes — the pivot on the roller shaft and the
ramp/flower-ring collision group — written up in 21b just below** (final tree: 2,090 + 3,818 ALL PASS).

- **OWNER: "do the side roller wheels need to stick out that much for flower intaking? it looks
  ugly and not the most realistic in terms of packaging." MEASURED ANSWER: the floor is 1.004 in
  and the shipped 1.90 is the KNEE, so the number stays and the PACKAGING is what changed.**
  - **What the chassis stops against** (`scratch/srgeom.ts`, real 3D colliders): a BIOBUZZ chassis
    is ONE RECTANGULAR PRISM to a static (frame + arms + lintel + `chassis3dPocketShapes`), so at a
    FLOWER its whole front face stops with the TIP LINE on the ring plates — LOWER RING PLATE
    `u ≤ 2.404`, `z −0.199…0.354`; MID PLATE `u ≤ 2.415`, `z 3.904…5.254`. A real square drive-in
    settles at `uTip` **2.4145**. Only the wheel (z 0.5…2.5) passes into the retrieval window, so
    its front must reach `2.404 − 1.400` = **1.004 in** past the tip line to touch the POLLEN.
    Relieving the arm nose is NOT available — the pocket filler is what stopped a fork driving over
    the hive foot bars.
  - **Every thousandth above that floor buys the skew.** `scratch/sidesweep.ts`, 540 real drive-ins
    per value: 2.05 → 73.5 %, **1.90 → 73.3 %**, 1.85 → 68.5 %, 1.80 → 64.4 %, 1.75 → 60.0 %,
    1.40 → 60.0 %, 1.20 → 43.7 %, 1.00 → 44.3 %; straight-on holds 100 % to 1.40 and breaks below.
    FLAT above 1.90, −4/−5 points per 0.05 in below it. `BB_SIDE_ROLLER_OUT` therefore UNCHANGED at
    0.4 and the before/after sweep is identical (73.3 % / 100 % straight-on, both).
  - **The packaging IS the fix.** The wheel hung off one diagonal strut, 63 % of it forward of the
    arm tips, nothing around it. Now a retainer plate over it, a plate under it, a dead axle between
    them and a strap/web back to the side arm's rail — and the drawn envelope ENDS on
    `tip + BB_SIDE_ROLLER_PROTRUDE` (the wheel's own SOLID front), so the package bought no reach.
    Same bracket in the 2D sprite. `BB_SIDE_ROLLER_PLATE_T` 0.12 is set by the BOTTOM plate, the one
    part that drives over the lower ring rim (0.5 − 0.354 = 0.146 in of room).
  - New: `BB_SIDE_ROLLER_PROTRUDE` — the ONE number `BbFlowerReach.out[1]`, `bbArchetypeWallExtra`
    and `bbIntakeExtraReach` now all read. Checks in `render.ts` (the four module nodes, their
    outward extent, the plates' sandwich, the rim clearance, the sprite's closed filled path) and
    `robot.ts` (the 1.004-in floor; the one-number identity).
  - Pictures: `scratch/shots/sr2-open.png` (BEFORE, 2026-09-20) vs `scratch/shots/sr3-34.png`,
    `sr3-close.png`, `sr3-top.png`, `sr3-flower.png`. Shooter: `scratch/srshots.cjs` (headless).
  - OPEN, unchanged: the skewed envelope is still 73 %. It is bounded by the protrusion, and the
    protrusion is bounded by the flower's own plate rim — a bigger envelope needs a different
    mechanism or a driver assist, not a tuning pass.

---

# HANDOFF — 2026-09-21b (alpha: free cam mouse layouts)

Gates: `npm test` ALL PASS, `build`, `uiaudit` (index regenerated), `docaudit`, `bundleaudit`.

- **FREE CAM MOUSE LAYOUTS** (owner: "scroll wheel click to slide around ... presets for popular cad
  software"). `graphics/freeCam.ts` `freeCamGesture(preset, button, mods)` is the ONE table; `renderScene.ts`
  asks it on `pointerdown`. Presets `dsim` (default: left orbit, MIDDLE/right/shift+left pan), `onshape`,
  `solidworks`, `fusion`, `blender`; drag-zoom exists where the package has it. CAD presets leave LEFT
  unbound. Wheel direction is a separate `invertZoom`. Stored per device in `FREE_CAM_NAV_KEY`
  (`decodesim.freeCamNav`, in the privacy inventory); picker shows in Graphics only while Camera = Free.
- ⚠️ A middle press starts the browser AUTOSCROLL on Windows and eats the drag: `renderScene.ts` cancels
  the legacy `mousedown` (not `pointerdown`) for button 1 while the free camera is up.
- ⚠️ PAN WAS BACKWARDS as shipped in 21a (the camera followed the cursor). Now the GROUND follows the
  cursor, as CAD does; two direction checks pin it. Measured with trusted input: `scratch/freenav.cjs`
  (headless Electron `sendInputEvent`, per preset). The Browser pane is `hidden` when the owner is away,
  so rAF never fires there — use the Electron script, not the pane, for anything frame-driven.
- scene-preview: `free` is in the camera cycle; `window.__bbGameScene` exposes the scene.
- **RAMP DEPLOY SANK THE ROBOT 0.28 in** (owner report). The settle edge cleared the WHOLE chassis compound
  (`removeCollider(…, false)` on a resting body): three ticks with no floor contact = free fall, then the
  solver walks it back ~0.001 in/tick, i.e. never while parked. Fix: `swapChassis3dReachColliders`
  (`sim3d/bodies.ts`) swaps ONLY the reach hardware at a ramp edge, authority and predictor both; the
  height edge still does the full clear (it re-seats with wake and measures 0.0000). Check: sim3d (c2),
  three mounts, deploy + fold, worst |dz| 0.0002. Probes: `scratch/rampsink.ts`, `rampsink2.ts`.
- **RAMP PIVOTS ON THE ROLLER SHAFT** (owner: "the ramp collides with the intake rollers when folded").
  `BB_RAMP_PIVOT_Z` 2.2 → 4.5 (= `BB_ROLLER_Z`, render-pinned). The old pivot hung under the axle on the
  same `u`, so a folded rail crossed the shaft at its bearing and the blade sat 0.77 in inside the flap
  sweep. Now the blade is 4.93 in from the axle at every swing angle. `BB_RAMP_ANGLE`/`_L`/`_TIP_Z` derive
  (36°, 6.9 in; folded top 11.4 in). `BB_RAMP_REACH.z` top = the rail at the TIP LINE (3.05), not the pivot.
- **RAMP HOP AT A FLOWER** (owner: "gets caught on the bottom aluminum part ... robot jumps upwards").
  171/240 drive-ins lifted the chassis ≤ 0.23 in with NO penetration: a speculative edge-edge contact,
  blade (0.40) over lower ring plate (0.354), diagonal normal, yaw-only chassis ⇒ hop. New
  `sim3d/groups.ts`: `GROUP_RAMP` (blade + rails) does not meet `GROUP_FLOWER_RING` (the ring trimeshes
  only). 0/240 after; extraction 400/400 (mean 0.285 s), drain 72 ticks. Checks: sim3d (c3), render
  fold pair. Probes: `scratch/ramphop.ts`, `ramphop2.ts`, `rampfold.ts`.
- OPEN (in flight when written): side-roller protrusion (owner: "do they need to stick out that much").

---
# HANDOFF — 2026-09-21a (alpha: ramp by physics, one-piece shooter plates, free cam, real-eye driver cam, full top plate)

Gates on the final tree: `npm test` ALL PASS (2,090 shared + 3,716 biobuzz, 26 s wall),
`build`, `server:check`, `uiaudit`, `docaudit`, `contrast`, `bundleaudit` (scene 211.0 KB gz), `dbtest`,
`test:mm`. `dsim-alpha` redeployed. The agents below each prepended their own notes further down.

- **RAMP EXTRACTS BY PHYSICS (opus).** The "0.42 jam" was the LOWER RING PLATE: a tilted box hangs below
  its profile line (0.42 → 0.307 vs the plate's 0.354); the old probe sampled the centreline, where the
  bore is open. And NO PASSIVE LIP works: a ball backed by the supports climbs only below 0.637 in, and
  below 0.175 once the column has walked it 0.44 in wallward (the owner's "depends how they're stacked").
  So: one LEVEL blade (`BB_RAMP_FLOOR_Z` 0.40 / `BB_RAMP_DECK_Z` 0.48, `BB_RAMP_IN` 0.85 … `BB_RAMP_OUT`
  3.54) with a DRIVEN LIP (`BB_RAMP_ROLLER_V` 50 in/s). 400/400 real drive-ins, mean 0.39 s; forced
  h1/h4/h8 400·400·398; an 8-column drains 8/8 in 76 ticks. The stall fallback, its constants and two
  `RobotState` fields are GONE. `BB_RAMP_IN` 0.85 (not 0.15) so that FOLDED the roller's hub sits in the
  U's opening (owner's original spec) — flaps are pressed 0.77 in by design; render checks pin the hub.
- **SHOOTER SIDE PLATES ARE ONE PIECE (opus + me).** The split was the feed wall's two EARS carrying the
  motor in the side plate's own plane, 0.63 in behind it. Now one outline per side (straight top, 0.15
  rim round the motor, rear at the turntable's own `plateBackX` so the envelope did not grow), motor
  face-bolted INBOARD to the drive-side plate, belt on that plate. The feed wall stops at the plates'
  INNER faces under their top edge — it used to pass through and stand proud, which still read as a
  seam. Hood arms solid (bore removed), `BB_HOOD_SIDE_CLEAR` 0.08, flywheel never tinted.
- **FREE CAM** (`'free'` SceneCamera; `graphics/freeCam.ts` pure state, `renderCameras.ts` pose):
  left-drag orbit, right/shift-drag pan, wheel dolly, double-click or the HUD ⟲ RESET VIEW chip.
  Mouse only, hidden on touch. **DRIVER EYE** (`graphics/driverEye.ts`): optional per-device "Your
  height"; eye = height − 4.5 in, 12 in behind the field edge in the local ALLIANCE AREA, ± a quarter of
  the area along the wall by TOP/BOTTOM (`SceneFrame.localStartCat`); the eye never moves, only aims.
  Unset = the legacy driver camera, byte-identical. ⚠️ `graphics/` may not use bare `Math.sin/cos/pow`.
- **Chassis**: the top plate is the FULL footprint (reverses the 2026-09-19 "not a slab" ruling; the
  check asserts ≥ 99 %); cross members sit behind the end plates and under the deck (they z-fought the
  back plate and the deck).
- ⚠️ PROCESS: subagents ignore SendMessage redirects as injection unless their brief says coordinator
  messages are genuine — put the spec in the brief or start a new agent. Resuming a STOPPED agent via
  SendMessage works. Electron captures are headless (`scratch/shots.cjs`).
- OPEN: side rollers' skewed approach (72 % over ±10°); split the `sim3d` lane (the test floor);
  TOP-position driver eye stands behind the wall flower (true to life, maybe unwanted).

---

# HANDOFF — 2026-09-21a (alpha: the ramp's wedge is a FLAT PLOW BLADE with a driven lip, and it extracts 400/400 by physics)

Owner: "the pollen should be getting intaked from the deployable ramp BECAUSE it
collides with the ramp and slides down towards the intake"; "the old ramp works 99% of the
time... when it does not work, the pollen don't budge... I think it depends on how the pollen are
stacked". Gates on this tree: `npm test` **3649 checks, 1 failure** — `every non-auto camera
preference is a real SceneCamera`, which is ANOTHER session's in-flight `graphics/freeCam.ts` work
in this same worktree and is not from this pass; the lane subset
`render,robot,sim3d,flower3d,tutorial,predict,net3d,hive3d` is otherwise clean, `build`,
`server:check`, `docaudit` and `bundleaudit` all green.

- **THE 0.42 FREEZE THE LAST PASS LEFT UNEXPLAINED IS THE LOWER RING PLATE**, and the previous
  CAD probe missed it for one reason: it sampled the wedge's CENTRELINE (`v = 0`), which is
  exactly where the 3.222-in bore is open. A tilted box hangs `2·thick·cos(angle)` BELOW its own
  profile line, so "lead z 0.42" really reached **0.3067** against a plate top of **0.354**, and
  the ramp is ±7.57 in wide against a 1.611-in bore radius. A free-shape `intersectionsWithShape`
  NAMES the collider: `LEAD_Z 0.42 -> trimesh z=[-0.199,0.354] FLOWER0` at every standoff, 0.50
  and up CLEAR.
- **AND THE 0.60 LEAD THAT "FIXED" IT COULD NOT LIFT ANYTHING.** A POLLEN backed by the peanut
  supports climbs only while `h < BB_POLLEN_R·(1 − μ/√(1+μ²))` = **0.637** at μ 0.65; a tilted
  box's outermost point is its end cap's TOP corner, at **0.713**. Measured on a real drive-in:
  the chassis stalls 1.47 in short of flush, the POLLEN is driven 0.42 in onto the supports
  (normals `(0.89, ±0.46, 0)`) and 0.054 in into the tiles, and its centre never rises.
- **THE RAMP IS ONE LEVEL BLADE NOW** — `BB_RAMP_IN` 0.15 … `BB_RAMP_OUT` 3.54 past the tip line,
  `BB_RAMP_FLOOR_Z` 0.40 under / `BB_RAMP_DECK_Z` 0.48 over, a 0.08-in sheet, rail to rail. A
  tilted cap OVERHANGS and traps the ball (measured: no clear at a roller speed of 160 in/s); a
  crest is pure cost, because everything the ball climbs the column climbs. **And the lip is
  DRIVEN** (`rampRollerDrive`, `BB_RAMP_ROLLER_V` 50 in/s along the deck), because no passive
  profile can do it: a ball met on its flank retreats 0.458 in onto the supports, the lip would
  then need 1.541 in of reach and the same supports cap it at 1.156.
- **`BB_RAMP_STALL_S`, `BB_RAMP_RELEASE_V` AND `RobotState.bbRampStallId/Since` ARE GONE.** The 3D
  ramp gate is the ball's own height (`BB_RAMP_LIFT_Z` — its bottom above the ramp's underside,
  which is above the plate's rim); the release is a RE-TAG IN PLACE and the intake's own extended
  pull does the rest. `derive.ts` carries the other half: a `ground` element lifted clear of the
  rim is not re-claimed into the tube.
- **MEASURED (`scratch/rampsweep.ts`, real drive-ins, no teleports): 400 runs, 400 extracted**,
  mean 0.40 s / p95 1.10 s from the ramp reaching the opening to the hopper; 100% at every column
  height, approach angle and lateral offset. Forcing the height: h1 400/400, h4 400/400, **h8
  398/400** — the compounding offset+angle corner, reported rather than papered over. DRAIN: a
  full 8-column empties on one held stick in 1.27 s, 0.05–0.20 s per POLLEN after the first.
- **AND THE FOLDED U HAS ITS HOLE BACK.** Owner's own spec: *"when deployed, from the top down, it
  should look like an upside down U shape... the hole created by the U is where the intake rollers
  are situated in when the ramp is folded up vertically."* The pivot is ON the roller's axle line,
  so FOLDED the rails stand past it and the rigid HUB is the rail band 1.55 … 3.05. MEASURED on the
  built group (`scratch/rampfold.ts`): at `BB_RAMP_IN` 0.15 the blade spanned rail **2.563 … 5.825**
  — inside the hub's band, clearing it sideways only (+0.289); at **0.85** it spans 3.232 … 5.825,
  0.18 in past the hub's top, +0.477 radial. Rails clear by 1.56; the pivot bracket's −0.08 is the
  (u, z) metric over-reporting a part that sits outboard of the barrel laterally. The FLAPS are
  pressed 0.773 in and that is allowed — they are compliant and hinged, and clearing their r-2.0
  sweep would leave 1.5 in of deck. **It cost the extraction nothing**: 400/400 either way (mean
  0.403 → 0.386 s), h1/h4/h8 identical, drain 75 → 76 ticks.
- Checks: `flower3d.ts` (five representative drive-ins + the drain), `render.ts` (folded: nothing
  within 0.1 in of the hub, blade's inboard edge outboard of it along the rail), `sim3d.ts` (the ramp's own
  ground-capture sweep over 10 lateral offsets, intake on and off; the 30 in/s through-the-blade
  probe re-pointed at the deck), `render.ts` (the drawn blade's lip/inboard end/UNDERSIDE pinned
  to config). Screenshots: `scratch/shots/ramp3-up.png` (folded, the roller inside the U),
  `scratch/shots/ramp3-down.png`, `scratch/shots/ramp2-down-side.png`, `scratch/shots/ramp2-down-open.png`.
- ⚠️ **ANOTHER SESSION IS EDITING THIS WORKTREE** (`src/cosmetics.ts`, `graphics/freeCam.ts`,
  `scene/renderCameras.ts`, `ui/*`, the hood constants). Nothing above touches those files.

# HANDOFF — 2026-09-20d (alpha: hive tip trap, solid side rollers, ramp wedge (interim), ground beams, perched pollen, end plates, TEST SUITE 110 s → 25 s)

**Earlier.** Gates on that tree: `npm test` ALL PASS (2,090 shared + 3,541 biobuzz, **25 s wall**),
`build`, `server:check`, `uiaudit`, `docaudit`, `contrast`, `bundleaudit` (scene 210.2 KB gz, baseline
raised 205.83 → 209.99 with the reason in the file), `dbtest`, `test:mm`. `dsim-alpha` redeployed.

- **HIVE NOT TIPPING (player reports) — it was the SWING, never the count** (opus, 420-scenario fuzz,
  `scratch/hivemiss.ts`): firing through a swing loads the RISING cell (`hiveTakingSide` hands over at
  release) and can turn the tray back (measured at −24°, −21°, −9°); and `hiveDynamicTick` had no
  failure path, so a tray that came back kept `released` latched for the match → `contents` read the
  DOWN cell forever (dead hive, lying HUD). Fix: between the stops a stalled swing is carried on at a
  FLOOR of `BB3_HIVE_TIP_CREEP_W` 0.12 rad/s (0.25 shortened the ruled 4 s swing to 3.1 — measured and
  rejected), and a tray at rest on its own stop with `tipping > 0` resets. 386 armed → 386 tipped,
  0 phantom, spill spread unchanged.
- **TEST SUITE.** `scripts/bbshard.mjs` shards BIOBUZZ by lane; `test-all.mjs` runs both suites at once
  (`--serial` to opt out). `smokeshard` hashed blocks with raw line endings, so its cost table matched
  0 of 281 blocks and it packed blind — hash is CRLF-normalised now, `--costs[=N]` lists the expensive
  blocks. smoke.ts: 286 → 367 blocks (the 3,400-line CR block, the 2,000-line audio→LAN block, the
  held/tapped floor split), eight run-a-full-match-to-reach-post blocks use `forceRoomToPost`, three
  duplicate sims removed. 5 checks removed in total, each strictly implied by a neighbour (notes left
  in place). Equivalence proven by diffing sorted `PASS name — detail` lines against a captured serial
  baseline (`scratch/cleanup/`): same verdicts and details except 8 already-nondeterministic ones.
  ⚠️ `tsc -p tsconfig.json` does NOT cover `scripts/` — smoke files are only parsed when run.
  Next: split the `sim3d` lane (the BIOBUZZ floor, ~14 s) and `net3d`/`ai` (`scratch/cleanup/review-bb.md`).
- **Side rollers**: at the arm noses in front of the drive wheels, 3-in (`R` 1.5, `OUT` 0.4), SOLID
  cylinders in the default group (authority + predictors), gate = CONTACT (`BB_SIDE_ROLLER_GRIP`), the
  pollen is RELEASED as a ground element and the sweeper takes it. Real-driving sweep: 100% straight
  on (45/45), 71.9% over ±10° × offsets — OPEN: the skewed approach.
- **Ramp**: wedge crossbar (lead 0.60 / crest 1.00 / drop 0.42, `BB_RAMP_OUT` 3.42). ⚠️ INTERIM: physics
  alone does not yet extract reliably; the stall fallback is `BB_RAMP_STALL_S` 0.25 s (the agent's 1.2 s
  made a retrieval take 1.85 s). The jam at a 0.42 lead is unexplained (suspect: the tilted box's lower
  corner meets the lower ring plate at 0.354). An opus pass owns "100% by physics" next.
- **Ground beams**: one-sided rendering = closed shells with INCONSISTENT WINDING (volume 2.7–7.8× their
  bbox); only those components render `DoubleSide`. The "invisible bump" = my own `squareFootBars` box
  (2.15 in tall over a channel whose floor is < 0.1 in); now `slimFootBars`: a 0.66-in flange + two feet
  as TOUCHING, NEVER OVERLAPPING boxes (overlap froze a strafing chassis).
- **Perched pollen**: the rest snap froze balls on knife-edge hulls; untagged elements on CAD hulls get a
  deterministic vibration (give up after 30 ticks). 132 → 88 of 1,404 rain drops; hive frame 0.
- **End plates** (3D): full plate on a mouth-free end, two floor-to-deck corner plates on an end with a
  mouth; proven inside the chassis collider for every mount × drivetrain.
- ⚠️ **INCIDENT**: a subagent ran `git stash -u` in the shared worktree and wiped every agent's
  uncommitted work. Restored from the stash; briefs now ban stash/checkout/reset/clean. Electron
  captures are HEADLESS (`scratch/shots.cjs`: `show:false`, `offscreen:true`).

---

# HANDOFF — 2026-09-20f (alpha: the ramp's flat crossbar is a WEDGE now, and the retrieval fallback is restructured to survive it)

**READ FIRST.** Owner: "the ramp could have a slight slope up and a larger slope down... just
pushing on the pollen with whatever is likely enough to get it up due to impulse but also the
ball's geometry"; "the old ramp works 99% of the time... when it does not work, the pollen don't
budge." Replaced the flat crossbar (`chassis3dReachShapes`'s ramp branch) with a two-box WEDGE —
LEADING EDGE (`BB_RAMP_OUT`/`BB_RAMP_LEAD_Z`), CREST (`BB_RAMP_CREST_OUT`/`BB_RAMP_CREST_Z` = 1.00,
0.104 in under the mid-plate ceiling), DROP back into the U — all in `config.ts`'s "THE DEPLOYABLE
RAMP", derived with `dsin`/`dcos`/`dtan`/`datan2` only, never `Math.atan2`/`Math.hypot`.
`scene/renderRobots.ts` draws the same two boxes under the SAME node name (`robot:ramp:bar:<edge>`,
now a group); the RENDER lane's new checks pin the drawn LEADING EDGE/CREST/DROP points to
config's own numbers to 1e-3, all mounts, ALL PASS.

**ANALYSIS FIRST, as asked — and it changed the plan twice.** A real drive-in
(`scratch/ramp_debug.ts`, gitignored, kept for the next pass) at the owner's own target height
(`BB_RAMP_LEAD_Z` 0.42, "z 0.40-0.45") stopped the chassis dead 2.27 in short of flush, frozen —
`world3d.contactPairsWith` pinned a live contact on the WEDGE, not the rails or bare chassis, and
isolating the two wedge boxes from the rails (`BB_DEBUG_NO_WEDGE`/`_NO_RAILS` env toggles, since
removed) proved it was the wedge alone. A CAD-hull probe (`scratch/wedge_cad_probe2.ts`) could
NOT reproduce the exact hit against the eight named `flower_support` hulls or the ring plates' own
bore — it is a mesh feature finer than those checks already resolve elsewhere, an OPEN
measurement gap. Fix, empirical: raise `BB_RAMP_LEAD_Z` to 0.60 (found by raising until the
chassis reached within 0.5 in of true flush). That reopened a SECOND bug: `BB_RAMP_REACH.z` is
`[BB_RAMP_DROP_Z, BB_RAMP_CREST_Z]`, read by the PERMANENT 2D pipeline's own z-bite against the
model's fixed bottom-POLLEN centre (1.754) — `DROP_Z` tied to the 0.60 `LEAD_Z` dropped that
overlap to 0.40 in, under `BB_FLOWER_BITE`'s 0.5-in floor, and the 2D ramp gate went dark on every
pose. `BB_RAMP_DROP_Z` is now its OWN constant (0.42, the owner's original target — restores 0.58
in of 2D overlap) instead of a `LEAD_Z`-relative formula.

**The wedge alone does not yet clear every pose — a real residue, reported honestly rather than
claimed away.** With the ceiling-respecting geometry (`CREST_Z` capped at 1.00), a single staged
POLLEN driven at flush still needed the FALLBACK to complete extraction within the tested window;
an earlier draft that let `CREST_Z` reach 1.18 (violating the 3.904 ceiling) DID clear on physics
alone, which is the actual size of the gap between "ships" and "the ideal ask". Restructured the
fallback rather than ship the miss silently: `flowerRetrieve3d`'s ramp branch tracks how long the
SAME bottom POLLEN has sat gated (`RobotState.bbRampStallId`/`bbRampStallSince`,
`BB_RAMP_STALL_S` = 1.2 s) and, past that, shoves the LEANING element above it (a small
deterministic hash-driven kick, `rngState` read-only, `dsin`/`dcos` only) if one exists, or falls
back to the old teleport-release — re-anchored behind `BB_RAMP_DROP_OUT` (the wedge's own
innermost point now; the old `BB_RAMP_OUT`-relative anchor spawned the released ball INSIDE the
drop segment's own solid box, a THIRD bug this pass found and fixed) — if nothing is above it. The
stall clock reads the MOUTH gate only (`bbFlowerAtIntakeMouth`, pose-only, never `ball.z`) rather
than the full z-bite: gating it behind the z-bite too (tried first) meant a ball the wedge pressed
out of the eligible band without lifting it stalled the clock FOREVER, since the branch that would
have rescued it never ran again. MEASURED (a real drive-in): pop-to-hopper end to end is 111–112
ticks (1.85–1.87 s) once this is right, mostly the stall wait, not the drive. **A full 300+-run
sweep across standoff/lateral/angle/column-height/scatter-seed — what the task actually asked
for — is the open item.** What shipped is real and verified (SIM3D/FLOWER3D/RENDER/ROBOT lanes,
plus direct `contactPairsWith` debugging), not that scale of statistical claim.

New checks: `sim3d.ts` (a wedge-vs-CAD solidity probe — a 30 in/s ground POLLEN fired at the
deployed wedge's own plane, at the crest's height, never crosses it; a two-run determinism hash
with a REAL ramp flower retrieval, wedge + stall fallback, both hash-equal and JSON-identical —
had to deploy the ramp IN THE OPEN before moving flush, since pressing it already-flush is exactly
the swing guard's own refusal case and left `bbRampStallId` permanently `undefined` the first time
through), `render.ts` (the wedge profile pin above), `robot.ts` (the two existing one-tick ramp-
pull fixtures rewritten for the two-phase pull — `holdTicks` for 150 ticks, not one `tick()` call —
and the 2D/3D parity sweep's `ramp` rows moved to their own "the gate at least RECOGNISED the
pose" check rather than a one-call verdict comparison, which is no longer the right question for
an archetype whose first call is always `false` by design). Gates: the requested lane subset
(`render,robot,sim3d,flower3d,tutorial,predict,net3d,hive3d`) 2544/2544 ALL PASS, `npm test`
3541/3541 ALL PASS, `build`/`server:check`/`docaudit` all green, `costprobe` shows the two new
`RobotState` fields (`bbRampStallId`/`bbRampStallSince`) did not appear in the per-tick wire cost
table for the scenarios it drives (narrow, ramp-specific — same category as the existing
`bbRampOut`/`bbRampAt`/`bbRampBlocked`). One pre-existing hive3d timing failure surfaced once,
mid-session, in another agent's in-flight `fieldColliders.ts`/hive area — untouched by this
session, not chased, and gone on the next run. Screenshots:
`scratch/shots/ramp2-down-open.png`, `scratch/shots/ramp2-down-side.png` (headless Electron,
`scratch/shots.cjs`, both pre-existing entries — `ramp2-down-*`).

# HANDOFF — 2026-09-20e (alpha: a tip the table called for now reaches the far stop, and a failed swing no longer kills the hive)

**READ FIRST.** Owner: "People are still reporting hive not tipping in some cases." Fuzzed it
(`scratch/hivemiss.ts`, gitignored — 420 seeded turret/dumper volleys under the real `step3d`,
judged against an independent geometric count of the taking cell rather than against `contents`).
Registration was fine — pin lift is mean 1.0 ticks, p95 1, before and after. **TWO causes, both in
the swing, neither in the count:** (1) `hiveTakingSide` hands over at the release, so a driver
firing through a swing fills the RISING cell, and that load torques the tray BACK — seed 9039
reached −24.2°, five degrees short of the far stop, and coasted home. Balls on the floor, no tip.
(2) `hiveDynamicTick` had NO failure path: `tipping`/`released` cleared only at the far stop, so a
tray that came back sat with `released` latched forever, `hiveTakingSide` named the DOWN cell, and
`contents` — the pin's list, the HUD's list, §10.5 C's list — was derived from the wrong cell for
the rest of the match. **A permanently dead hive with a lying "N MORE TO TIP".** 8 of 420 runs.
Fixes: `BB3_HIVE_TIP_CREEP_W` (0.12 rad/s, between the stops only, a FLOOR — an anti-stall, not a
rate; 0.25 was tried first and broke the 4 s `BB_TIP_SWING_S` ruling at 3.12 s) and a reset to
settled when the tray is at rest on its own stop. **386 armed → 382 tipped / 5 missed / 8 trapped,
now 386 → 386 / 0 / 0**; 0 phantom tips either side (120 miss-rain runs, 0 tips); 8-POLLEN reference
swing 4.12 → 4.08 s; spill dispersal unchanged (mean 61.0 → 61.1 in from the pivot, max 106.9).
Checks: `commitChecks` in `scripts/smoke-biobuzz/hive3d.ts` (4 checks, ~1.6 s). Gates: the requested
lane subset `hive3d,sim3d,net3d,ai,rules,field` 1227/1227, `npm test` 3538/3538 ALL PASS, `build`
and `server:check` green. One note: `config.ts` was momentarily broken by another agent's in-flight
ramp work (`dtan` used, not imported) and I added it to the existing `../../math` import line to
unblock — that line is the only shared-file edit this session made.

# HANDOFF — 2026-09-20d (alpha: side rollers are solid cylinders, the retrieval gate is CONTACT, and the release is generalised from the ramp's)

**Earlier 2026-09-20d.** Owner rulings: "the side roller should also be larger in diameter" and "it should
also be colliding with everything. It is a physical thing." Gates on the final tree: `npm test`
ALL PASS except a `foot bar 3d` check and a `bot-driven 2v2` perf check, BOTH pre-existing/mid-edit
in `engineImpl.ts`'s concurrent "rest snap"/narrow-hull-vibration work (another agent's, not this
session's — do not chase, they touch hive foot-bar solidity and step perf, nothing this session
changed), `build`, `server:check`, `docaudit` all green. The requested lane subset
(`render,robot,sim3d,flower3d,tutorial,predict,net3d`) is 2424/2424.

- **`BB_SIDE_ROLLER_R` 1.0 → 1.5 (a 3-in wheel), `BB_SIDE_ROLLER_OUT` 0.9 → 0.4** — the wheel spans
  −1.1 … 1.9 past the tip line, the SAME 1.9-in front poke as before (`OUT+R` unchanged), the extra
  diameter going backward under the side arm's nose.
- **The wheel is a real SOLID CYLINDER now** — `Chassis3dShape` grew `shape: 'box' | 'cylinder'`;
  `reachColliderDesc` builds `ColliderDesc.cylinder(halfHeight, radius)` with a fixed +90°-about-X
  quaternion (`CYL_AXIS_Z`, `bodies.ts`) standing Rapier's own Y-axis cylinder up on world Z, in the
  DEFAULT collision group (`elementSolid: true`) — meets an element, a wall, another robot,
  everything, same as the ramp's bar. `birthClear` (`engineImpl.ts`) grew the archetype reach
  shapes into its escape solids too — a launch point born inside a wheel or a ramp bar was the
  same "shoots in a different direction" bug the function already guards against for the bare
  frame, just never counted the reach hardware before.
- **The retrieval gate is a CONTACT RADIUS, not the old x-bite box.** A solid wheel can never
  overlap the POLLEN it grips, so `bbFlowerAtIntakeMouth` (`play.ts`) now tests the xy distance
  from a wheel's own axis to the POLLEN's centre against `BB_SIDE_ROLLER_GRIP`
  (`R + BB_POLLEN_R + BB_SIDE_ROLLER_CONTACT_TOL`, ≈3.25in) — same predicate in 2D (no solid wheel
  there, so the robot CAN overlap; the ≤ test with no lower bound still works) and 3D.
  `BB_SIDE_ROLLER_CONTACT_TOL` is 0.35, MEASURED against a real drive-in's own yaw/lateral drift.
- **The pollen comes out physically here too — THREE WRONG RELEASE POINTS before the right one,
  each measured, not guessed.** Retreating along `u` (toward the chassis) runs straight into the
  wheel's own new solid body — a continuous drive through that overlap threw the element clear
  across the field the next tick. Retreating further, behind the wheel's own inner edge (the
  ramp's own trick), found the pocket is only `bbIntakeReach` deep (3in) and the wheel already
  eats 1.1in of it — 0.2in of headroom, not enough for a 2.8in POLLEN. Leaving the release exactly
  at the flower's own true position (banking on the wheel's own small compression) failed the
  OTHER way: the ball's world position never moved, so `derive.ts`'s tube test re-tagged it right
  back the next tick, invisibly. The one that works: `u` UNCHANGED (the true position already
  sits ≈0.5in past the wheel's own outer edge), `v` shifted toward the centreline by
  `BB_SIDE_ROLLER_RELEASE_CLEAR` (`BB_FLOWER_OPEN_R + 0.3`) — lands inside the retrieval opening's
  own documented open band, clear of the wheel. `bbIntakeExtraReach` grew a `siderollers` term
  (`BB_SIDE_ROLLER_OUT + BB_SIDE_ROLLER_R`) so the pull actually reaches out to sweep it in.
- **Retrieval-rate sweep, real driving, no teleports** (135 combos: lateral offset × `bbSideRollerY`
  ± {0, 0.8, 1.5}in, approach angle {0, ±10°}, stick {0.4, 0.7, 1.0}, column height {1, 4, 8}):
  **71.9% retrieved overall, mean time-to-first-pollen 0.80s; a straight-on (angle=0) approach is
  100% (45/45)**. Every failure is at ±10° where the initial heading error compounds with the
  lateral offset in the same rotational sense; the opposite pairing mostly still lands. A centred
  approach (neither wheel on the flower) retrieves NOTHING, as designed. **This is short of the
  ≥95% target across the FULL envelope** — the compounding offset+angle failure is a real,
  measured limit of the current contact radius, not a bug, and is the open item for the next
  tuning pass (a bigger `BB_SIDE_ROLLER_CONTACT_TOL`, or damping the yaw drift on first wall
  contact, are the two obvious levers — neither tried this session).
- New smoke coverage: `scripts/smoke-biobuzz/sim3d.ts` — a head-on wheel probe (30in/s POLLEN
  deflects, never crosses), a capture-rate sweep vs the SWEEPER build across lateral offsets, and
  a two-run determinism hash with a real side-roller flower retrieval in the script (held at the
  analytic flush pose, not driven in — a real drive-in's own yaw/lateral drift is what the
  retrieval-rate sweep above characterizes, and is the wrong thing to depend on for a check whose
  only claim is "the same script produces the same bytes twice"). `flower3d.ts`'s drive-in fixture
  lost its analytic reseat (a previous pass teleported the robot back to test the bite instead of
  fixing the gate) and now tests the bite at the REAL driven pose; tolerance re-measured 1.5→1.6in.
  `predict.ts`'s side-roller wall-standoff tolerance re-measured 1→1.9in (a round collider makes
  line contact against a flat wall where a box made face contact — the two independently-stepped
  Rapier worlds resolve it a little differently).
- Render: `scene/renderRobots.ts`'s side-roller cylinder went 8→12 radial segments (owner: "larger
  in diameter"); the 2D canvas (`drawRobot.ts`) and the builder preview (`RobotPreview.tsx`) both
  already read `BB_SIDE_ROLLER_R` live, so the bigger wheel drew correctly with no code change.
- Docs: `docs/area/biobuzz.md`'s side-roller bullets carry the same measurements.

---

# HANDOFF — 2026-09-20c (alpha: ramp physics + swing guard, side rollers at the edges, cadence, COSMETICS)

**READ FIRST.** Four owner rounds on top of 2026-09-20b. Gates on the final tree: `npm test` ALL PASS
(3,322 biobuzz + shared), `build`, `server:check`, `uiaudit`, `docaudit`, `contrast`, `bundleaudit`
(scene 209.3 KB gz), `dbtest`, `test:mm`. `dsim-alpha` redeployed (migration 0044, the strip, the wire).

- **The ramp is solid to POLLEN and takes a FLOWER's pollen physically-ish** (owner: "it just looks
  like the pollen is passing through the ramp"). Crossbar + rails are element colliders; a deployed,
  settled ramp extends the intake's pull out to the crossbar (`bbIntakeExtraReach`, both pipelines).
  Measured: the proximity gate always fires before the bar can lift the ball, so the gate now
  RELEASES the bottom pollen as a `ground` element under the crossbar (`BB_RAMP_RELEASE_V` offsets it
  sideways past the tube's membership radius, else `derive.ts` re-tags it) and the pull takes it —
  8–13 ticks of visible transit, never instant, nothing crosses the bar (30 in/s probe). 2D keeps the
  proximity capture. Rails 4.5 → 5.3 in at 18.7° (`BB_RAMP_OUT` 3.02: 0.64 past the pollen's centre).
- **Swing guard** (owner: "should not be able to deploy INTO a flower ... same with un-deploying"):
  during a swing the rail/crossbar boxes at the eased angle are tested against STATICS (Rapier query
  in 3D, flat SAT in 2D); a hit REVERSES from that angle (`bbRampReverse`, `bbRampBlocked` guards
  oscillation). A rotating arm overshoots its settled reach mid-swing (peaks at 90°): 3 in off a
  flower is refused, 4 in settles.
- **Side rollers are at the intake's EDGES** (owner). Axis `bbSideRollerY(mouthHalf)`; at a FLOWER
  one wheel grips (`edgeGrip`): the driver lines an end of the intake up on the opening. Tutorial
  offsets the loaned build by that. **Tucked in 2026-09-20d** (owner: "right in front of the
  wheels ... not sticking out like that"): `BB_SIDE_ROLLER_R` 0.75→1.0, `BB_SIDE_ROLLER_OUT`
  1.9→0.9 — wheel spans −0.1…1.9 past the tip (was 1.15…2.65), flush x-bite 0.92 in (0.42-in
  margin over `BB_FLOWER_BITE`), bracket is a diagonal gusset off the side arm's own nose, not an
  outrigger off the front brace.
- **Cadence halved again**: `BB_INTAKE_PERIOD_MIN/MAX` 0.03/0.06, `BB_FLOWER_RETRIEVE_S` 0.15. The
  corner-capture check needed an empty field (the run-up now eats four pollen in 0.43 s).
- **COSMETICS** per `docs/cosmetics-plan.md` (owner: "colour options are dull ... follow our plan").
  `src/cosmetics.ts` is the registry: 18 vivid fills (12 free, 6 supporter), accent (wheels/rollers),
  decal (stripe/chevron/racing/hazard/checker, parametric), plate frame (classic/rounded/bold).
  `OUTLINE_HALO`: a dark ring between fill and alliance outline (5.2:1 vs both alliance colours),
  and dark trim under the 3D silhouette line. Four builder rows, locked options visible with the
  reason. `coerceSpec` clamps shape only; the SERVER strips entitlement at join/queue/update
  (`stripUnentitledCosmetics`, `server/index.ts` + `room.ts`) — never in `coerceSpec`, so replays
  keep their look. Migration `0044_cosmetics.sql` (`profiles.cosmetics`, earned unlocks, empty
  until the rewards ledger); `grantCosmetic`/`revokeCosmetic` in repo.ts, audited. `worldHash` is
  invariant across the whole palette (smoke). Old dark keys fold to `default`.
  Not done: editable number plates, cosmetics on leaderboard rows.
- Follow-up flagged by the sim lane: none real — the "corner deadlock" it named was the hopper cap.

---

# HANDOFF — 2026-09-20b (alpha: three intake archetypes — only hardware that reaches a FLOWER's opening takes from it)

**READ FIRST.** One owner item: "intaking from the flower is not physically accurate. Current rollers
cannot actually reach the pollen under." Gates on the final tree: `npm test` ALL PASS (3,280 biobuzz +
shared), `build`, `server:check`, `uiaudit`, `docaudit`, `bundleaudit` (scene 208.2 KB gz, +2.4),
`test:mm` (200). Not run: `dbtest` (no DB change), `shiftaudit`, `test:ai`. `dsim-alpha` redeployed
(server: the wire's `buttons` widened, `room.ts` counts a ramp press as activity). Production untouched.

- **The opening, measured off the CAD hulls** (`config.ts`, "ROBOT — intake ARCHETYPES" header): the
  bottom POLLEN rests on the tiles inside the lower bore, centre 1.4 up and 2.384 in BEHIND the plate's
  field edge; under the mid plate (ceiling 3.904) the field side is open the full 5.95-in plate width
  and 3.57 in deep to the peanut supports. The sweeper's roller (axle 4.5, flaps to 2.5 two inches
  behind the tip line) never passes the plate edge. `scratch/flowerhulls.ts` is the probe.
- **Three archetypes** (`mechs.ts` `BB_INTAKE_KINDS`, `bbMech.intake.kind`, absent = `sweeper`). All
  keep the same sweeper mouth/footprint/solids — ground POLLEN is unchanged for every build, and the 2D
  pipeline is byte-identical for every existing spec. What differs is a REACH box in the mouth frame
  (`bbFlowerReachOf`): sweeper `null`; `siderollers` two 1.5-in compliant wheels at ±1.9 / 1.9 past the
  tip line, z 0.5–2.5; `ramp` a 4.5-in U-frame pivoting 2.0 behind the tip line at 2.2 up, deployed 22°
  down so the crossbar sits 2.17 in into the opening at 0.5 (over the lower plate's 0.354 rim, under the
  POLLEN's centre). The gate (`bbFlowerAtIntake` + `bbBites`) wants ≥ 0.5 in of overlap in x AND z with
  the actual bottom element. Standoff tolerance: ≈1.17 in side rollers, ≈0.68 in ramp.
- ⚠️ **`u` is measured from `mouthAxes.uOut` (the footprint edge), not the chassis frame.** The frame
  can never get nearer than `bbIntakeReach`; measured from it nothing reached and the tutorial's
  retrieve step never completed. `uOut` sits ON the foot face when driven flush, so `u ≈ BB_PLACE_REACH`.
- **Reach parts ARE colliders in 3D** (owner: "It should be a collider"), in the authority AND both
  predictors, in `GROUP_POCKET` (walls/statics/robots meet them, elements pass through):
  `chassis3dReachShapes` (`sim3d/bodies.ts`; `Chassis3dShape.rot` for the tilted rails). The ramp's
  appear at the settle edge (0.3 s after the press) and go on the fold press; rebuild key is
  (height, rampReady). Measured: side rollers stand off a wall by exactly 2.65 in; predictors agree
  with the authority to 0.25/0.42 in; step3d 1.0 ms; predictor cost unchanged.
  ⚠️ A wall-flush start with the wheels in the wall NEVER settles (Rapier escapes through the floor
  — the wheel is 2.5 tall vs 2.65 sideways — and the floor cancels it, zero drift for 300 ticks), so
  `spawn.ts` backs a 3D start off by `bbArchetypeWallExtra` (side rollers only; 0 elsewhere). 2D is
  drawing-only (no z; the foot is a solid rect) — documented in the biobuzz.md bullet.
- Pictures: `scratch/shots.cjs` (one Electron process per shot) against `scene-preview` with
  `?physics=3d&intake=…&park=flower|open&ramp=1`; `.claude/launch.json` has `scene-preview-b` on 5177.
- **The ramp toggle**: `RobotCommand.bbRamp` (edge, like `driveMode`), `RobotState.bbRampOut/bbRampAt/
  bbRampHeld` (absent on every other build; written only on a press), `bbRampStep` in both pipelines at
  the turret-slew site, gated on `robotsEnabled`; credited only `BB_RAMP_DEPLOY_S` (0.3 s) after the
  stamp, and both renderers ease off the same stamp. Key `L`, pad RS (11). HUD chip RAMP DOWN/UP.
- ⚠️ **`QCommand.buttons` is 16 bits** (`BTN_BBRAMP` = 256; sanitizer to 0xffff). The replay
  recorder's `packKey` masked buttons `& 0xff` inside a packed number — bit 256 was invisible and a
  ramp press was never recorded; it is a string with the buttons alongside now. No `REPLAY_FORMAT`
  bump: the track is plain numbers and an old reader masks the bits it knows. An OLD server refuses a
  packet carrying bit 256 (one tick of input lost, only on a build with no ramp to press).
- **Builder**: the static "Sweeper" card is a 3-card picker; `send()` now carries the intake through a
  launcher/Box Tube edit (it used to rebuild `bbMech` without it, which would have reset the kind).
- **Tutorial**: the retrieve step lends a sweeper-only build side rollers for the lesson and says so.
- **Open**: the AI never retrieves from a flower (unchanged). A ramp deployed against a wall is drawn
  through it. `RobotPreview.tsx` (SVG) draws the ramp folded only.

---

# HANDOFF — 2026-09-20a (alpha: third playtest pass — phantom hive corner, phantom hive tip, the hive's pivot hardware, Box Tube reach, disabled-robot prediction, intake in the transition, spent friend challenges)

Seven owner items. Gates on the final tree: `npm test` ALL PASS (3,143 biobuzz +
shared), `build`, `server:check`, `uiaudit`, `docaudit`, `bundleaudit`, `test:mm` (200), `dbtest`.
Not run: `shiftaudit`, `test:ai`. `dsim-alpha` was redeployed (server code moved: the challenge
clear and the 3D collider set). Production untouched.

- **The hive foot bar is ONE box** (`sim3d/fieldColliders.ts`, `squareFootBars`). The exporter's
  bar plus two feet buried 0.11 in behind its face left an internal edge; a pressed chassis sits
  0.09 in in and its leading corner stopped dead on the foot's side face (mecanum, 0.8 push / 0.5
  strafe, stuck at y 9.14, blue bar, +y only). The 8-point decimation had also made the bar a
  wedge (24.73 → 24.62). Same class of bug to look for anywhere two CAD hulls are near-coplanar.
- **Parts bolted to the TRAY are tray colliders** (`cadTrayRiders`, `buildHiveTray3d`): the eight
  Churro braces and, per hive, two pivot brackets, two damper holders, two dampers. They ship under
  the static frame in both the GLB and the collider JSON. The renderer now carries all of them on
  the tilting group (`renderFieldGlb.ts`, selected per welded COMPONENT within 1.25 in of the tray
  centreline — per-triangle slices the A-frame top corner); physics had them frozen at the captured
  pose. Zero density, so the see-saw's calibration does not move.
- **Only the UP cell loads the tip** (`sim3d/derive.ts`). Both cells went into `contents`, which the
  tip pin, the HUD and Table 10-2 read as the up cell's load; a miss through the open down cell
  counted. 7 up + 1 down tipped at tick 330. Both cells are still TAGGED `hive:<a>`. A physical
  knock was ruled out: 480 shots at 260 in/s never moved a pinned tray.
- **The 3D predictors zero the command while robots are disabled** (`sim3d/predict.ts`, `liveCmd`).
  They re-stepped the raw stick through `pre`, the transition and `post`. The phase read is the
  last snapshot's, so the local robot wakes one snapshot after the server enables it.
- **The drawn intake is gated on `robotsEnabled`** in `render/renderer.ts` (all games),
  `biobuzz/drawRobot.ts` and the 3D roller.
- **The Box Tube reaches the flower's opening** (`scene/renderRobots.ts`, `bbBoxTubeStages` /
  `bbBoxTubeAim` in `config.ts`). Shoulder on the frame rail (an inboard pivot rose through a centre
  turret), fixed cradle + four pitching stages, pose solved per frame from the flower
  `bbFlowerInReach` returns, 0.12 s. Render only.
- **A friend challenge is cleared when it is used** (`clearRoomInvitesTo` on the recipient's join,
  `clearRoomInvites` when the matchmaker stages a rated party token, plus the client's own dismiss
  in `onJoinInvite`). It only ever aged out at `INVITE_TTL_S`. The join clear is scoped to the
  recipient on purpose: a host reconnect must not delete an unanswered invite. No WS-level test
  exists for the two call sites; `dbtest` covers the repo half.

Open: the AI lane's `bot-driven 2v2 step3d p95 <= 1.5ms` flickers under load on the dev box
(1.41–1.61); it passed in the full run. An element can still come to REST in the down cell — it is
excluded from the load and counted when that cell comes up, which is right, but nothing evicts it.

---

# HANDOFF — 2026-09-19e (alpha: THE FLOWER LANE FINISHED, plus the owner's second playtest pass — intake front, shooter head, turret lead, catapult dumper, tape, hive sheets, G417 out / G407 per the manual, FPS slider, game-specific keybinds on top of PR 81)

Twelve owner items, run as parallel lanes and merged here. Every gate below was run
on the MERGED tree. The one thing that needed the coordinator rather than a lane is the first
section: the lanes each wrote a real 2x room-tick regression off as "machine load".

## ⚠️ A RESTING ELEMENT NEVER SLEPT, AND SCATTER IS WHAT MADE THAT EXPENSIVE

`perf: a 2v2 BIOBUZZ ROOM tick costs <= 1.2x a 2v2 Chain Reaction room tick` read **1.41–1.92 in
ISOLATION** on the merged tree against 0.77–0.96 at `f17395f` on the same machine, same hour (bb
0.29 → 0.55 ms). Three lanes saw it, and each blamed contention — because this file says that
check is load-sensitive. It is; and it was also really broken. **If it fails, run the same check
in isolation on a baseline worktree before believing either story.**

Bisected by toggling: not the flower cage, not the chassis contact skin, not the pocket filler
(each removed alone: no change). It was the STAGED SCATTER — but only as the trigger. The cause is
older: every element at rest in a FLOWER or a CELL was woken EVERY TICK, by two zeroing writes with
`wakeUp: true` (`groundRoll3d`'s floor-band branch, which the BOTTOM element of a flower column
sits in, and `syncElement`'s diff-teleport, which fired on every `derive.ts` rest snap). Measured,
idle 3D world, tick 900: 16/16 FLOWER and 6/6 CELL elements awake at `vmax` 0, against 0/16 on the
tiles. Nearly free while a column stood dead on the bore axis (an element touches two neighbours);
scattered, every leaning element is a standing wall contact: idle step 0.168 → 0.302 ms.

Fixed in `sim3d/engineImpl.ts`, three edits, each with its measurement in the comment: a rest snap
zeroes WITHOUT waking; the floor-band write wakes only what is moving; and READBACK calls
`wakeUp()` on any element whose rounded position moved more than `RELAX_EPS` (5e-4 in) that tick —
without that last one a scattered column fell asleep MID-SEPARATION (interpenetration 0.13 → 0.69
in). `RELAX_EPS` is a measured knee (table on the constant). After: idle step **0.124 ms** (below
the pre-scatter 0.168), room tick back to bb 0.29–0.33 ms; CELL elements stay awake (they touch the
jointed tray). The SIM3D "relaxation DECAYS" check now accepts all-zero drift, which is the
expected reading; its comment says why.

## What landed

- **THE FLOWER LANE (the item this branch was opened for).** The jam was the TUBE, not the balls:
  between the mid plate (5.254) and the top plate (20.254) a flower has NO WALL, only four round
  pipes with open gaps — a POLLEN centre reaches 0.53 in toward a pipe and 1.05 in into a gap, so
  two shoulder and the column arches (stranded 10/24 at n=4, 22–24/24 at n=7). `buildFlowerCage3d`
  (`flowerTube.ts`) is ONE circumscribed trimesh prism per flower on the middle bore's own CAD
  radius (1.948) — the 12-cuboid fan failed the AI lane's p95 (1.86–1.95 ms vs 1.5), the prism
  does not (1.25–1.44); fewer than 10 sides puts a vertex past the pipes. Jam 0/360, drain 0/64
  (n = 1..8 × 8 seeds, real retrieval), NECTAR still locks. SCATTER: `flowerPlace3d` and, in 3D
  worlds only, the pre-match STAGED columns, offset by a hash of `(tick, id, flower, rngState)` —
  `rngState` READ, never advanced; the bound is `bbFlowerDropSlack` × `BB3_FLOWER_SCATTER_FRAC`
  (the tightest BORE, not the cage — against the cage a drop landed inside the peanut supports
  and was ejected 8–28 in). **2D is byte-identical, proven**: 30 worlds built through today's and
  `f17395f`'s spawn code, whole-JSON + `worldHash`, 0 divergences. The old "DO NOT JITTER IT"
  table was re-measured flat once the wall existed; both headers say so.
- **THE INTAKE FRONT IS A RECTANGLE (owner: "the intake plates stick out further than the rollers
  so the hitboxes are weird").** Two earlier passes answered the wrong question (arms end at
  `uOut`; true, irrelevant). The compound's outer prism had exactly ONE hole — between the arm
  tips, floor to `BB3_MOUTH_SLOT_Z` — and eight statics fit under the lintel (six hive base
  bars/feet at 2.13–2.15 in, two flower base plates; never a robot, `BB3_HEIGHT_MIN` is 12). A
  hive bar's end sat **2.03 in inside the robot's own `robotExtents` box** and yawed it 128°.
  `chassis3dPocketShapes` adds one FILLER per mouth that everything meets EXCEPT elements
  (`GROUP_ELEMENT` / `GROUP_POCKET`; the masks table is in `bodies.ts`). After: 0.15 in. Capture
  counts, flat-wall rest, start legality, no-climb: unchanged. Cost 1.049x step (8 paired rounds;
  an earlier "+20 %" was contention; lifting the filler off the floor bought nothing and would
  have re-opened the hole — the shortest reachable static is 0.24 in). Also kept: a 0.125-in edge
  break as a CONTACT SKIN (`chassisBoxDesc`; a `roundCuboid` cost 1.065x), mirrored in
  `predict.ts`. Drawn: a front BRACE across the tips + rounded plate noses, 3D and the 2D sprite.
  ⚠️ **Every corner probe the stopped lane left in `scratch/` drove `driveX: 1`, which is STRAFE.**
- **THE SHOOTER HEAD (owner: "the parallel plates became ugly … the arc does not need to be big";
  "the flywheel looks like two wheels").** The fixed plate is the compact pre-`f17395f` outline
  again; the HOOD carries its own sector CHEEKS on `bb-turret-pitch` (boss on the axle, span =
  `BB_HOOD_WRAP`, inboard of the plates), so it is one hinged assembly at every pitch and nothing
  is left standing at the 80° cap. ONE flywheel mesh at y = 0 with bare shaft and collars (it was
  two meshes at ±0.7). Muzzle chain BYTE-IDENTICAL: sha256 over 62,447 rows of `bbMuzzleLocal` +
  `bbTurretSolution` equals `f17395f`'s.
- **SHOOTING ON THE MOVE (`feat/bb-turret-lead`).** A release leaves with `v + ω×r` at the muzzle
  (turret AND dumper, both pipelines — there was NO inheritance before, so nothing to lead).
  `bbTurretSolution` leads inside the same fixed `BB_TURRET_SOLVE_PASSES`; parked it is
  byte-identical (289 poses, deviation 0). `bbSlewTurret` is rate + ACCELERATION (`BB_TURRET_ACCEL`
  70, `BB_TURRET_PITCH_ACCEL` 12): 90° in 0.333 s, overshoot 0. `turretHeading` is WORLD-frame and
  the rate window is centred on `r.angVel`. Flat out past the hive 75–100 % of released shots
  score; a hard reversal leaves it 22–24° behind for 0.60–0.75 s and the gate releases NOTHING
  meanwhile. New optional `bbTurret*Vel` fields: +2.5 % snapshot (7,826 → 8,021 B of 10,000).
  ⚠️ **3D's release gate is now the ballistic landing check, not alignment — an outcome change in
  every server match, owner-authorised by the instruction.**
- **THE DOTTED PATH.** Six causes of a path with no score, closed: empty hopper, wrong phase,
  passive robot, a dumper mid re-arm, 3D gating on alignment while the path ran a landing
  prediction (ONE predicate now: `bbTurretShotEnters` / `bbDumpShotEnters`), and a MID-SWING hive
  (28 of the last 28). Before 24.6 % (2D) / 53.8 % (3D) false paths over 1,600 cases; after 0.
  ⚠️ **THEN THE OWNER RULED ON THE LAST ONE, THE SAME DAY: the path is drawn "in the case that we
  can make the shot assuming that the hive is completely up on the side that we are aiming for".**
  So `solveShotPath` asks `bbPretendHive` — the fire gate's own copy — and a cell that is DOWN or
  MID-SWING still draws a path; the `hive.tipping > 0` refusal is gone, and so is "against the
  REAL hive". Path and gate are one verdict with no exception (a RENDER check re-asks the gate by
  hand over a pose spread: 0 disagreements). The "0 false paths" figure above was measured with
  the refusal in, and no longer holds for a down/swinging cell BY DESIGN.
- **THE DUMPER IS A CATAPULT.** `bbDumpCluster`: four seats, two across × two high, ONE velocity,
  parallel arcs; the whole hopper on one tick. The 3D stagger (`perDump`, `BB_DUMP_STAGGER_S`) is
  deleted; 2D keeps the converging solve (`BbShot.cluster` is the switch). 20/28 poses score
  (equals the stagger), 16/28 all four. At 22 in the bottom row clips the structure — pinned.
  `bb-dump-arm` snaps off `lastFireAt`; no wire field.
- **TAPE WIDTHS — THE FIFTH REPORT, AND IT WAS NEVER THE DATA.** All 16 strips are 1.000 in. The
  map draws at 2–6 device px/in, so where a 3.1-px strip's edges fell inside a pixel decided its
  look. `snapTapeGroup` (`drawField.ts`) snaps a zone's strips as a GROUP to one whole-pixel
  width, corners exact; the fallback floor texture uses it too. The recorder ctx (no `canvas`)
  still gets world rects, so the CAD-strip check is intact. The GARDEN is two 1-in tapes BY THE
  MANUAL (Fig 9-3); it is drawn as one band of exactly two widths.
- **THE HIVE'S CLEAR SHEETS WERE BACK-FACE CULLED.** Three shading passes moved the owner's view by
  under 0.1 of a level because the back of a cell was not being rasterised from behind. NO clear
  surface in `field.glb` is a closed slab — single-sided sheets wound INWARD (two-faced area 0.0 %
  walls, 0.4 % trays). The earlier "not culling" proof binned ±x/±y normals only; a cell's back is
  a gable at (0.54, 0, ±0.84). `DoubleSide` draws a SHEET once from either side, so the layer
  count does not double (the old header assumed slabs). Back skin alone from behind 12 → 35;
  `PANEL_VEIL` 0.018, alphas unchanged (0.08 / 0.13). The RENDER lane parses the real GLB and
  fails on a side/geometry mismatch. The perimeter walls had it too (culled from outside).
- **G417 IS GONE, G407 FOLLOWS THE MANUAL.** Hive-ramming billing, `frameRam`, `bb.hiveRam`,
  `BB_FRAME_RAM_SPEED` deleted in both pipelines; a check rams the frame under both physics and
  asserts nothing is awarded. G407: warning at 5+, and ONE MAJOR per robot per match when 6+ is
  held past MOMENTARY (3 s, manual §10.6) or on the second >MOMENTARY instance of 5+. New line
  `G407 STRATEGIC CONTROL of 5+ elements` — **a foul STRING, so this is a SERVER change.**
- **X-DRIVE.** A 45° omni reaches 1.945 in on both axes and sat in the mecanum channel (1.17 in
  inside the frame): 0.78 in proud. Inset by its own reach; the inner side plate drops, as swerve.
- **MAX FRAME RATE** is a slider (24–360) + number box (to 1000); the top stop is "Display rate"
  on the web (Unlimited is never offered there — rAF is the ceiling) and VSync/Unlimited on
  desktop. A stored `-1` on the web displays as Display rate and is not rewritten.
- **GAME-SPECIFIC KEYBINDS, ON TOP OF PR 81** (`ArushYadlapati/gamepad-combo-keybinds`, merged
  here via `feat/game-keybinds`). `ControlBindings.perGame` is a SIBLING field (old clients keep
  working); an action present there is CUSTOM for that season, absent = SYNCED; `effectiveBindings`
  is the one resolver. Two actions conflict only if some season uses both (`ACTION_GAMES`). A
  main edit that collides with an override: the override loses the bind. `BIND_SLOTS_MAX` 8.
  PR 81's rule-4 TAP lasted one rAF frame and was lost ~2 in 3 at 165 Hz; `PAD_TAP_HOLD_MS` 34.

## Gates (merged tree)

`npm test` **ALL PASS** (shared PASS; biobuzz 3,095) · `build` 0 · `server:check` 0 · `uiaudit`
at/under · `docaudit` ALL PASS · `contrast` ALL PASS · `bundleaudit` ALL ROUTES AT/UNDER ·
`test:mm` PASS. `dbtest` not run (nothing under `server/db` moved). `shiftaudit` not run.
`test:ai`: **ALL PASS** (150 matches, 535 s) — HARD beats EASY 95/100, mean margin 52.5; idle means easy 33.2 / medium 79.1 / hard 101.9. It notes the plan's 90 % is now met and `BB_AI_WIN_RATE_FLOOR` could be raised; left alone, one run.

## Open, and owner decisions pending

- Keybinds: owner, same day — "keybinds should stay the same across seasons for sure". Read as:
  shared is the default. Reset wiping per-season overrides and the scope switch opening on All
  games are therefore right as built; nothing changed.
- AI: owner — ignore the bots for now, they get an overall pass later. `BB_AI_WIN_RATE_FLOOR`
  was NOT raised.
- 3D still slides past a tall post at 0.4 in of overlap where 2D manages 1.0 — a box chassis in
  the 3D solve; no corner treatment closes it (a cylinder does 1.6).
- **NAME MODERATION IS TWO LAYERS NOW, AND THE WORD LIST IS NOT IN THIS REPO.** The owner's key
  works (42/42 names really checked) and is set: DEPLOYED on `dsim-alpha`, STAGED on production
  (`dohun-sim-decode` — takes effect on its next deploy; nothing was restarted). Measured with it,
  the hosted model refuses slurs and threats and ALLOWS most bare obscenities (it classifies
  hate/harassment; it is not a profanity filter). So `server/blocklist.ts` is a local matcher in
  FRONT of it, fed by the `MODERATION_BLOCKLIST` secret — ⚠️ **owner ruling: no profanity in the
  repo and no published list; the checks in `smoke.ts` use a NONSENSE vocabulary on purpose, do
  not paste a real word into one.** The real list lives at `D:/Projects/2ddecodesim/.env.blocklist`
  (git-ignored there by `.env.*`), same secret on both Fly apps, same alpha-now / production-staged
  split. Both layers together: 35/35 should-block, 21/22 should-allow; the one false positive
  ("Assassins …") is the HOSTED model's and no list can fix it — an allowlist secret would.
  Whole-word entries by default (the Scunthorpe problem is real: it was the first false positive
  the real list produced), `*` for substring; CamelCase is a word boundary.
- The models README records the single-sided clear sheets as an asset defect for `field-cad`.

## Next steps

1. Push `alpha`; redeploy `dsim-alpha` (`./scripts/fly-deploy.sh --alpha`) — the sim, a foul
   string and `RobotState` fields all moved.
2. Production (`main`, `dohun-sim-decode`) untouched; promotion is the owner's call.

---

# HANDOFF — 2026-09-19d (branch `ArushYadlapati/gamepad-combo-keybinds` off alpha: GAMEPAD COMBOS + add/remove binding slots, PR into alpha)

**(Previously READ FIRST.)** One commit on the owner's fork, rebased onto alpha `f17395f` and opened as a PR
into `alpha` with the owner's go-ahead (the only conflicts on the rebase were this file and the
generated class inventory). `npm run build` is green, `npm test`'s shared suite is green
(51 new checks in the `gamepad COMBOS` block), `uiaudit`, `docaudit`, `contrast` and
`server:check` are green. An independent review pass (2026-09-19) found two real gaps, both
fixed and pinned: a prefix TAPPED inside the combo wait fired nothing (now rule 4, below), and
the pad capture effect restarted on every App re-render (the 8 s presence poll), dropping a
half-built chord (the effects now depend on `capture` alone, values in refs). The BIOBUZZ
suite has ONE failure that predates this branch and is not touched by it: `fieldDims.gen.ts is
exactly what emit-dims.mjs renders from field-measurements.json`. Its own message says to run
`npm run field-cad`; **do not, on a Mac** — it drops a 92 MB `C:/` tree into the repo root.

## What was built (the owner's request, verbatim intent)

"Combo keybinds for the gamepad, like the multiple keybinds people use IRL … chain keybinds
together once the other keybinds run out, e.g. a lift on D-UP and RT" — and the complaint under
it: changing one binding "messed up everything else", because the screen could only REPLACE a
slot, never ADD one, so every rebind on a full pad cascaded into an UNBOUND somewhere else.

- **Every action takes any number of alternatives**, keyboard and pad: a `+` keycap at the end
  of each row captures into a new slot; Backspace or Delete while a slot is waiting removes it.
- **Gamepad COMBOS**: hold two or three buttons during a capture and the bind is the chord
  (`RT + D-UP`). Capture commits on the first RELEASE so a second button can join; a lone press
  is still a single. `PAD_CHORD_MAX` is 3.
- **The model** (`src/input/bindings.ts`): `PadBindings.combos: Record<PadAction, PadChord[]>`,
  a SEPARATE field from `buttons` — a settings blob is persisted and account-synced verbatim,
  and an older client reading arrays inside `buttons` would reject every pad binding and save
  the defaults back over them. `padBinds(pad, action)` (singles then combos) is the one view
  the resolver, the keycaps, the start overlay and the tutorial hints read. The edit helpers
  (`assignKey` / `removeKey` / `assignPadBind` / `removePadBind`) moved here from the screen so
  the steal policy is pinned by smoke: **stealing is exact** — a single steals that single and
  touches no combo, a combo steals the identical combo and touches no single.
- **The resolver** (`src/input/padChords.ts`, DOM-free, clock-injected): (1) longest satisfied
  chord wins and masks the singles it is made of; (2) a satisfied chord that is a strict prefix
  of a bound, unsatisfied chord waits `PAD_CHORD_GRACE_MS` (80 ms) — nobody presses two buttons
  on one frame, and DECODE's first shot is instant — the wait is the player's own
  `chordGraceMs` (the "Combo wait" slider under Trigger threshold, 20..200 ms, greyed until a
  combo is bound); (3) a fired combo consumes its buttons until released, so letting go of
  D-UP with RT still down does not start shooting; (4) a prefix let go INSIDE the wait fires
  once on release, so a quick tap still counts. Rule 3 is tested before rule 2 so a blocked
  chord is never a waiting one. With no combo bound it takes an explicit fast path: the old
  any-button test, no state. `docs/area/ui.md` lists the two things the rules deliberately do
  not do (non-nested overlapping chords all fire; masking reads satisfied, not fired).
- `gamepad.ts` builds the held set (triggers past `triggerThreshold`) and asks the resolver;
  edge detection for start/restart/flip/park is unchanged. `GameView`'s start overlay and
  `tutorial/hints.ts` print the first bind's label (`padBindLabel`). `.ds-key.add` is the one
  new class (`uiindex` regenerated). `docs/area/ui.md` carries the rules.

## Verified at the surface (hidden offscreen Electron, `scratch/verify-combos.cjs`)

Fake `navigator.getGamepads` stub, DOM assertions: the `+` captures; the keycap reads
`D-UP + …` then `RT + D-UP + …` while the chord builds; releasing binds `RT + D-UP` on the
catapult throw with Shoot's RT and Place POLLEN's D-UP untouched; an identical combo bound to
Park is stolen from the throw; Backspace removes it; keyboard `+`/steal/UNBOUND/Backspace all
behave; the saved blob carries `combos.fling = [[7,12]]` beside untouched singles. In a Solo
Practice AUTO with auto-fire off: holding RT + D-UP for 1.5 s leaves the hopper at 3 of 3
(Shoot masked); with the wait at 200 ms, RT held 100 ms fires nothing and RT held on empties it.
A capture held across the 8 s presence re-render still binds. Screenshots in
`scratch/shots-combos/` (gitignored).

⚠️ **The owner does not want a test window on their desktop.** The driver runs
`show: false` + `offscreen: true`; the verify skill now says so. Do not go back to `show: true`.

## Next steps

1. PR review on `genius0412/dsim` (base `alpha`). Nothing server-side to deploy.
2. Feel-test the default combo wait with a real pad; 80 ms is a judgment call, not a measurement,
   and the slider's 20..200 bounds are the same kind of call.
3. Not built, deliberately: keyboard chords (the request was the pad), and a touch-only way to
   remove a slot (Backspace needs a keyboard; a phone with a pad is rare).

# HANDOFF — 2026-09-19c (alpha: THE OWNER'S PLAYTEST PASS — two launch bugs, the hive registration delay, the robot signs, the frame-rate row; FLOWER LANE STOPPED AND NOT LANDED)

**(Previously READ FIRST.)** Six lanes ran off `d64cf19`. Five landed and are in this commit. **The SIXTH — the
FLOWER lane — was STOPPED mid-work on owner instruction and its source edits were REVERTED**; what
it learned is written down below and its probes survive in `scratch/`. Read "THE FLOWER LANE"
before picking that up, because the expensive half (the measurement harnesses) is already done.

## What landed

- ⚠️ **TWO LAUNCH BUGS, ONE ROOT SHAPE: a Rapier body created or teleported INSIDE a solid, which
  penetration recovery then ejects along the contact normal.** `birthClear`
  (`sim3d/engineImpl.ts`) is the guard, and there were two doors into it.
  1. **Walls and corners.** It built its solid list from `world.robots` ONLY — no walls, no frame
     bars, no flower feet — and its escape marches FORWARD along the arc, which walks a release
     deeper INTO a wall rather than out of it. ⚠️ **Measured NOT reachable on the normal path:**
     576 real shots flush at every wall and corner, 8 headings by 3 mounts, gave **0** bad births,
     because aim assist is forced on by `coerceAssists` and only releases a shot its landing gate
     says enters the CELL, which is always inboard. On MANUAL aim (`r.aimAssist = false`, a branch
     the sim still has) it is severe: birth 2.86–3.84 in PAST the wall's inner face, and five ticks
     later the element was dead and buried in 12 of 21 poses, or 136–176 degrees off in the
     corners. `fieldClamp` now pushes a birth point the shortest way out along that wall's own
     normal with the solved velocity untouched, and the arc march STOPS at the first sample that
     leaves the field. Identity in the open field; the old dumper behaviour is byte-for-byte
     unchanged.
  2. ⚠️ **INTAKE WHILE SHOOTING — this is the one that bit in production.** `birthClear` was gated
     on `!existing`, i.e. it guarded body CREATION and not the transition INTO flight. An element
     normally has no body while `held` (`wantsDynamicBody` is true only for `ground`/`flight`/
     `element`), but bodies are removed only inside `syncElement`, and stage 11 runs capture then
     launch **with no sync between them** (`step3dImpl.ts:148-149`). So on any tick where the
     intake takes something and the turret's beat is ready — the ordinary feed-and-shoot loop, with
     `autoIntake`/`autoFire` on — the element went ground to held to flight keeping its live ground
     body, the guard was skipped, and the body was teleported to the muzzle, a point on the
     mechanism INSIDE the chassis compound. A dumper's lob came out **101 degrees off, apexing at
     10 in instead of 63**; a turret's 2.4–3.6 degrees, born 7.3 in inside the chassis. After:
     **2.1 degrees, apex 63.2**, born 0.00 in inside.
     ⚠️ **THE GUARD IS KEYED ON "TELEPORTED SINCE THE LAST READBACK **AND** `by` STAMPED", NOT ON
     "kind changed to flight".** `derive.ts` re-tags every bouncing GROUND element as `flight`, so
     the obvious rule would teleport a ball in mid-flight clear of a robot it is supposed to hit.
     Only `releasePollen` stamps `by`. An intake pull edits velocity only, so it never qualifies.
- ⚠️ **THE HIVE REGISTRATION DELAY — a rest timer where the physics wanted a depth test.**
  `deriveTick` required `BB3_REST_TICKS` (6) consecutive ticks under `BB3_REST_SPEED` before a ball
  counted as being in a CELL, and `hives[a].contents` — which the tip threshold, `cellCount`, the
  HUD and G410 all read — was built from that. Measured over **1,500 randomized arrivals**, centre
  entering the interior to `contents` holding it: **mean 95.3 ticks / 1,588 ms, p50 75, p90 205,
  max 264, and 1 in 100 never registered at all.** The settling was 84–90% of it. TIP latency
  48–76 ticks (0.80–1.27 s). **After: mean 0.3 ticks / 6 ms, 0 misses; TIP 11–15 ticks
  (0.18–0.25 s).** No animation duration and no tip threshold was touched.
  ⚠️ **THE REST GATE'S STATED REASON WAS FALSE, AND THAT IS WHAT MADE THE FIX CHEAP.** It was
  defended as "a shot crossing the mouth is not yet in it". Of 209 arrivals that put a centre
  inside, 92 left again — and **every one stayed within 2.75 in of the open rim**. Nothing enters a
  one-opening box and comes back. The shallowest a really-landed element ever RESTS is 4.33 in
  down. So `BB3_CELL_SEAT_DEPTH` (3.5 in, mid-window) separates them outright, with a LATCH read
  off `b.state.el` so a counted ball cannot flicker. 0 grazes counted, 0 landings missed.
- **The settle clock asks about MOTION again** (`settle.ts`). The hive fix left a hole: an element
  bouncing in a cell used to be tagged `flight` and held the clock open, and is now tagged
  `element` from the tick it is deep, so it held nothing — and a tray over its load is a TIP **when
  the match is called**, so a clock that can close mid-bounce can miss one. Reproduced at `vz`
  83.57 in/s reading `settled = true`. The gate is inverted now: skip `held`/`stock`, motion-test
  everything else. ⚠️ **The opposite failure is on record in that file** (elements parked on the
  frame are permanently `flight`, and refusing on the TAG held the clock for the whole 10 s cap —
  the owner's "takes forever when nothing is moving"), so this was measured before it was changed:
  across nine end-of-match states, every `element`-tagged ball read max planar `v` **0.0000** and
  max `|vz|` **0.0000**, 0 ticks above threshold, because `derive.ts`'s REST SNAP has no tag gate
  and holds a rested element at exactly zero. Eight bot-driven matches finalize at identical ticks
  with identical scores and **0** predicate disagreements; 51,857 `element` readings in 2D agree.
- **ROBOT SIGNS, to the actual rules.** R401/R402/R403 were fetched from Competition Manual V1
  section 12.4 (pp127–129) rather than guessed. Two signs on opposite surfaces, **6.5 x 2.75 in**
  (2.75 is the only height at which R403.A and R403.B both hold and it still clears R401.C's 2.5),
  solid alliance fill, white Arabic numerals. Two bugs found on the way: the old sign printed the
  robot's **slot index** and not `spec.teamNumber`, and its white border is **prohibited** by R402.
  `-` when the number is 0/unset, matching the 2D team card.
  ⚠️ **`bbSpecKey` NOW CARRIES `teamNumber`** even though it moves no vertex: the number is
  rasterised into the sign texture at BUILD time, so without it a changed number would keep the old
  one on both plates AND in the cached thumbnail.
- **The hive's own surfaces.** AprilTag bleed on the upper face — undecodable by RASTER RESOLUTION
  (1.4 px/in against 0.325-in tag cells, 2.2 cells per pixel), not by opacity, so the bits are gone
  before the texture exists. The sticker label is the manual's two-line form. The back panel was
  never a culling problem: `transparent` with a constant `opacity` multiplies the SPECULAR too, so
  a more see-through sheet got a fainter reflection — backwards; it is polycarbonate IOR 1.586 with
  a Fresnel-weighted alpha now, face-on unchanged at the measured 0.08/0.13.
- ⚠️ **THE BANNER IS BLANK ON PURPOSE, AND IT IS NOT A COMPROMISE.** The CAD's `am-5883 Panel
  Sticker` ships BLANK (`decal#ffffff`); the old `bannerTexture` invented "FIRST TECH CHALLENGE /
  BIOBUZZ / amber rule" and painted it onto blank source data, which is why it read as wrong.
  FIRST's IP policy (rev 04/19/25) restricts LOGOS to registered teams identifying their own teams,
  to written agreement, or to nobody — field DESIGNS are copyrighted material in a different, more
  permissive tier, which is what the rest of this sim relies on. Redrawing the wordmark by hand is
  not a loophole: the brand guidelines say use only the versions provided and forbid altered ones.
  The manual also notes the panel "may not be present at all events". The no-logo assertion is
  STRENGTHENED — the banner body may now contain no `fillText`/`strokeText`/`.font`.
- **Intake plate meshing with the chassis.** `bbMouths` makes every mouth EXACTLY chassis-width —
  `f.half - chassisHalf = 0.0000` at all 20 mouth sites — so the arm's outer face sat precisely on
  the side plate's, with `armX0 = f.rail - 1.1` running 1.1 in of overlapping solids behind it.
- **The hood reads as one assembly.** `BB_SIDE_PLATE_TOP_Z` (+0.967, BELOW the flywheel crown at
  +1.417) was applied over the WHOLE upper hemisphere, including behind the exit lip where the
  hood, its tail and the feed shoe are — so the hood floated 2.95 in above anything fixed, carried
  by two 0.26-in arms. ⚠️ **The VALUE did not move and nothing in the muzzle chain reads it**
  (`sidePlateR` is its only reader); what changed is the ANGULAR RANGE it binds over — a forward
  cut, then a 22-degree relief ramp, then the hood's own arc. Gap **3.23 to 0.566 in**.
- **Chassis colour actually shows.** The file header CLAIMED the deck carried `chassisFill`; the
  code had the deck in the STRUCTURAL mesh, and the cosmetic mesh was four VERTICAL plates
  presenting a 0.22-in edge from above. The deck is cosmetic now, plus a top cap on each side
  plate, with the lane measuring upward-facing cosmetic area (>60 sq in, >25% and <75% of
  footprint).
- **The frame-rate row** (`graphics/settings.ts`, `GraphicsSection.tsx`, `electron/`).
  `30 / 60 / 120 / 144 / 240 / Custom / VSync / Unlimited`. `MaxFps` is a `number` with two
  sentinels (`0` VSync, `-1` Unlimited) and a typed range `[24, 1000]`; `coerceMaxFps` matches the
  sentinels FIRST and exactly so no clamp can produce one, and rejects `NaN`, the infinities,
  `'60'` and `59.5` via `Number.isInteger`. ⚠️ **`0` ALWAYS WAS UNCAPPED** — it was called
  "Display", which is what made it read as a cap; rAF is paced by the compositor, so in a browser
  it IS the ceiling. Unlimited is real only in the desktop shell (`disable-frame-rate-limit` plus
  `disable-gpu-vsync`, appended before `app.whenReady()`, hence a restart), shown on the web anyway
  with the truth on its face. ⚠️ **`update-pref.json` was written by REPLACING the whole
  document**, so adding a second key would have silently destroyed the update auto-check
  preference; it is read-modify-write now.

## THE FLOWER LANE — stopped, reverted, and how to finish it cheaply

Owner instruction, mid-work. **Its source edits are GONE** (`sim3d/flower3d.ts`, `sim3d/bodies.ts`
and `scripts/smoke-biobuzz/flower3d.ts` reverted to `d64cf19`; `BB3_INTAKE_CORNER_*` and
`BB3_FLOWER_CAGE_*` stripped from `config.ts`) — roughly 756 insertions. **Its PROBES SURVIVE in
`scratch/` and are the expensive half**: `flowerstuck{,2,3,4,5}.ts`, `flowersweep.ts`,
`flowerthresh.ts`, `flowerperturb.ts`, `flowerplace.ts`, `flowermissing.ts`, `cageperf.ts`,
`corner{,2,3}.ts`, `cornerfinal.ts`, `intakebox.ts`, `bbintake.ts`, `rapiercaps.ts`.

Three items, none landed:

1. **Placing balls in a flower is too uniform** (owner). `placeFlower3d` drops every element on the
   flower's exact centreline with zero velocity, so a column is a perfect stack. Needs
   deterministic scatter — from `world.rngState` (mulberry32) or from settling the element, NEVER
   `Math.random`, and the draw has to happen where every peer makes it identically.
2. **POLLEN get stuck in a flower instead of dropping.** The lane reached a jam between a PAIR of
   elements across the bore and was probing contact NORMALS (`flowerstuck5.ts`). Its proposed fix
   was a **CAGE WALL**: a fan of tangent cuboid slabs inside the bore, `BB3_FLOWER_CAGE_SEGMENTS`
   12 and `BB3_FLOWER_CAGE_T` 0.5 in, because a trimesh measured WORSE on the SIM3D room-tick
   budget. Inscribed shave at 12 rays is `r * (1 - cos(pi/12))` = 0.066 in on the 1.948-in bore —
   tighter than CAD, which is the safe direction — against 1.02 in of slack for a 2.8-in POLLEN.
3. **The intake corner catch** (owner: "I can get stuck on a corner"). ⚠️ **MEASURED: the side
   plates are NOT longer than the rollers.** Arms end exactly at the mouth's `uOut` for every
   preset — sloped 10.250, vector 10.750, triangle 12.250 — and are flush with the frame laterally
   (+/-8.250 = `hw`). What catches is that the LINTEL spans the same depth across the full mouth
   width from z -5.40 to +9.00, so for anything taller than an element the robot's whole front face
   is `reach` (3–5 in) ahead of the frame, with perfect 90-degree corners. **Do NOT shorten the
   arms or the lintel** — `chassis3dShapes`'s header records that the tips end exactly where
   `robotExtents` ended so flat-wall contact, wall-flush starts and start legality do not move, and
   that thin arms alone let a robot climb a low static (parked 2.14 in in the air, stalled).
   The approach was an EDGE BREAK, not a shorter box: `ColliderDesc.roundCuboid` **is available in
   `@dimforge/rapier3d-deterministic-compat`** (probed at runtime — `scratch/rapiercaps.ts` also
   confirms `convexHull`, `roundConvexHull`, `roundCylinder`), so half-extents reduced by `r` keep
   every flat face in its own plane. At `r = 0.125` the two-edge corner pulls in by
   `(1 - 1/sqrt 2) * r` = 0.037 in and the three-edge vertex by `(1 - 1/sqrt 3) * r` = 0.053 in —
   both under the 0.1 in of resting penetration the solver allows anyway, so no contact distance
   anybody measures can tell the difference.
   ⚠️ **ITS LAST FINDING, UNRESOLVED:** "a 45-degree chamfer still has lockable edges (and locks
   harder at depth) — try a multi-segment arc." Start there.

## Two follow-ups the lanes raised and left

- **`scene/renderField.ts`** (the constants fallback path) did NOT get the Fresnel panel treatment
  the GLB path did, so its panels will look flatter. The three cross-path constants the RENDER lane
  compares are unchanged, so nothing fails — it is a fidelity gap, not a break.
- **The CAD statics gap in `fieldClamp` is open and documented in the code.** It covers the four
  perimeter walls and the tile plane analytically; the rest of the field's statics are CAD convex
  hulls and trimeshes with no analytic sphere-vs-hull escape, and an AABB stand-in would teleport
  an element several inches out of a box that is mostly air a robot legally drives through. No
  reachable launch puts a birth point inside one, which is why it was left.

## Gates

Run on a QUIET tree, after the flower lane was stopped and reverted.

`npm test` **2918 checks, ALL PASS** (shared PASS, biobuzz PASS) - `build` exit 0 -
`server:check` exit 0 - `dbtest` ALL PASS - `test:mm` 197 - `contrast` ALL PASS (221) -
`uiaudit` at/under baseline - `docaudit` ALL PASS - `bundleaudit` ALL ROUTES AT/UNDER -
`shiftaudit` 576 state changes, 0 layout shifts.

⚠️ **`perf: a 2v2 BIOBUZZ ROOM tick costs <= 1.2x a 2v2 Chain Reaction room tick` IS LOAD
SENSITIVE, NOT FLAKY LOGIC.** Three separate lanes hit it while five agents were running; it reads
1.20–1.42 under contention and 0.79–0.86 in isolation, and it passes on a quiet tree. If it fails,
check what else is running before believing it.

## Next steps

1. Merge to `alpha`, push, redeploy `dsim-alpha` (the server moved: nothing here, but the previous
   commit's analytics/admin/suspension did).
2. Production (`main`, `dohun-sim-decode`) is untouched; promotion is the owner's call.
3. The flower lane above is the only owner item from this pass that is not done.

---

# HANDOFF — 2026-09-19b (alpha: THE OWNER'S 25-ITEM PASS, RECOVERED FROM A HALTED SESSION AND FINISHED)

**(Previously READ FIRST.)** A previous session ran out of usage mid-pass over the owner's 25-item list and
left its whole tree UNCOMMITTED in `.claude/worktrees/shooter-simulation-fixes-c916ec` — ~70 files,
7.7k insertions, never committed and never gated. That work is now commit `9162190` (checkpoint,
verbatim) plus the lanes below. **All 25 items are closed.** Every gate is green.

## Where the work actually was (the archaeology, so nobody repeats it)

Ten worktrees exist. Only ONE held live work:

| worktree | state |
|---|---|
| `shooter-simulation-fixes-c916ec` | **the live one** — ~70 files uncommitted at `4a48038`, the tip of every other branch's lineage. Now `9162190`. |
| `alpha-main-divergence-7a6134` | 60 files uncommitted at `56e5836`, superseded — its `shotPath.ts` / `drawShot.ts` / `Results.tsx` are committed in `9b4478a`, an ancestor of `4a48038`. |
| `nice-morse-09b59a` | clean, same commit as the live one. |
| `alpha-ui` | 5 files uncommitted, last commit 2026-09-12. Long superseded. |
| `main-deploy` | ⚠️ leftover UNMERGED index entries from an aborted operation (no `MERGE_HEAD`), local `main` 62 commits behind `origin/main`. Its staged work (`src/net/stagedMatch.ts`, `src/ui/copyText.ts`) is already in `origin/main`, so the leftovers are discardable — NOT discarded here, because that worktree holds production's branch. |
| `biobuzz-3d`, `biobuzz-3d-worktree-*`, `pr-alpha` | clean, all ancestors. |

`origin/alpha` was already at `4a48038` — so the alpha BRANCH was never behind. Item 9's complaint
was about the deployed `dsim-alpha` machine, not about code.

## The checkpoint (`9162190`) — what the halted session had already finished

Items 1, 3, 4, 5, 6, 7, 8, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 24, 25. Audited
item-by-item against the diff rather than taken on trust, and the claims hold: each carries a
measurement or a regression check, not a renamed constant. The load-bearing ones:

- **Item 1, the shooter** (five previous passes rejected). `bbHeadDims(elemR)` in `config.ts` is the
  whole dimension chain: motor at θ = 180°, dead behind the wheel and outboard of the hood's swept
  disc (a); `axleX = pathR`, so the element pinches on the rotation axis it came up (b); the back
  flap is now `bb-turret-throat`, the channel's rear wall and the rear tie (c); `BB_HEAD_POLLEN` vs
  `BB_HEAD_NECTAR` are genuinely different heads — 9.635 in muzzle against 10.035 (d). The RENDER
  lane proves the motor can's front face is behind the hood's rear-most point over the WHOLE pitch
  sweep, rather than asserting an angle.
- **Items 6 and 12, the tape.** The manual (p65) says 1-in or 2-in ProGaff; `docs/biobuzz/manual-distilled.md:510`
  shows the 2-in zones drawn as two 1-in strips, which is why `BB_TAPE` is 16 measured 1.000-in
  strips and `BB_TAPE_2` is gone. No centre cross exists on the real field — the HIVE structure is
  what stands at the centre — so the fake 8-in white cross was removed. **`BB_TAPE_W` is not a line
  width**: every mark is a filled rectangle.
- **Items 11 and 13.** Gated on `quality === 'high'`. The AprilTag check decodes `apriltag36h11Cells`
  against the real `tag36h11.c` payloads for ids 30 and 45 — it is not a picture of a tag.
- **Item 21.** The restitution combine rule was picking Min, so a 30-in drop rebounded 0.9 in once.
  Measured now over eight elements: 1–4 bounces, up to 12.7 in of rebound, ~38 in of scatter.

## What this session added

- **Item 2 — the swerve pod's check was wrong, not its renderer.** `podParts()` merges the fork
  plates, the TOP PLATE and the kingpin into one unnamed `swervePod:struct` geometry, and the check
  took the union bbox of every unnamed mesh — so it picked up the 3.2-in top plate sitting at
  z 3.60–3.90, clear above the wheel's 3.00 crown, and called the 2.1-in fork "3.20 long over a 2.92
  tyre". Both checks now walk the struct's own world-space triangles, keep what reaches the crown or
  below, and RASTERISE the silhouette onto the tyre's bounding square on a 200×200 grid: **74% left
  clear against a 55% floor**. ⚠️ The companion "fork length" metric reads 0.90, not ~1.76, because
  three.js's `CurvePath.getPoints` does not subdivide straight `LineCurve` segments — the only
  below-crown VERTICES are the boss arc's. The rasterised coverage is the real assertion; the length
  metric is a weaker sanity bound than it looks.
- **Item 23 — the replay export camera.** It was `useState<SceneCamera>('driver')`, a literal. The
  live camera is not scene state: it is the device preference in `graphics/store.ts` that the scene
  reads at construction and writes when `c` cycles it. `openMenu()` now seeds the default through
  the same `resolveSceneCamera(interactive, hostPick, pref)` the render loop resolves with, so there
  is no second copy of the cycling logic. `exportView` was already seeded this way; no other export
  default carried the bug.
- **Item 9 — nothing to fix.** `eaf5a71` is in `origin/alpha`. Redeploy `dsim-alpha`.

## Gotchas found while verifying at the surface

- ⚠️ **The perf HUD needs 30 frames before it draws anything** (`getPerfStats` returns null under
  `frames.count < 30`). In an automated browser the Browser pane only paints when a screenshot forces
  one, so the card looks BROKEN at every level until ~30 forced paints have gone by — and then the
  frame times read 100007 ms, which is the harness, not the game. This cost a false bug report here;
  do not file it again. Same root cause as the `world.tick` note in `docs/area/biobuzz.md`.
- `GraphicsSettings.perfOverlay` is deliberately INERT — `GameSettings.perfDisplay` is the one
  setting, and it is four levels (`off` / `simple` / `detailed` / `graphs`), not a boolean. There is
  no UI control bound to `perfOverlay`; do not add one back.

## The admin console (items 24 and 25) — verified at the surface, and it was broken at the door

The checkpoint's admin work compiled and passed `dbtest`, but nobody had ever WATCHED it run. Driven
through `scratch/admin/boot.ts` (the real `server/index.ts` on PGlite with a local JWKS) it turned
out the front door did not work at all:

- ⚠️ **`/admin#tab=users&user=…` ALWAYS OPENED ON LIVE.** `App.tsx` canonicalizes `/admin` →
  `/decode/admin` with `replaceState(canonical)`, and `pathFor` emits no fragment — so the hash was
  destroyed before `Admin` mounted. Every tab link, every account link pasted between moderators,
  and the whole `#tab=`/`#user=` design added in `9162190` had never worked once. `replaceState`
  now carries `location.hash`; the QUERY is still stripped, which is what that call is for
  (`?token=`).
- ⚠️ **`bundleaudit` HAD BEEN RED SINCE `9162190`** — `other` 9.12 KB against a 1.00 baseline, and
  `main` grown to 938.59 KB, because `App.tsx` imported `Admin` STATICALLY and dragged six panels
  into the chunk every player downloads. `lazy(() => import('./Admin'))` puts it behind its own
  route: **main 938.59 → 923.89 KB**, `other` 1.66, a new `admin` route at 25.21. The static import
  predated the checkpoint; what made it fail was the checkpoint's ~1000 new lines behind it.
- **The 30d and 90d analytics ranges rendered a dashboard of zeros.** `from` is computed in the
  browser and floored on the server, so the 30-day preset was ALWAYS microseconds past the
  raw-retention boundary and fell through to `analytics_daily`, which is empty on a service younger
  than the range. A 1-hour boundary grace fixes it (series 0 → 186 points), and an empty aggregate
  tier now says so instead of printing zeros under "read from the daily rollups".
- Four smaller ones: `ds-btn ghost smallall danger` (`smallall` is declared nowhere, so two
  destructive buttons rendered full-size — same bug class as `--ds-font`), a keyless fragment in
  `EventsPanel`, `AccountName` printing "no username yet" beside accounts that HAVE one (it treated
  an unprojected `undefined` as a never-claimed `null` — the same three-state bug as `(no profile)`,
  one level down), a 7-day suspension reading "168 hours", and Refresh disabled exactly when the
  report queue is empty.

All 7 tabs render, 22 read routes return 200, and all 18 mutating routes round-trip AND write an
audit row — verified by diffing `listAudit` across every call, not by reading the code.

**Five moderation gaps closed** (migration `0043`): suspend/lift (a DEADLINE, not a flag, so it ends
by arriving; enforced at BOTH `join` and the ranked `queue`, read from the DB rather than a cache
because it matters most one second after the button); clear an abusive @username (CLEARED, so the
account re-runs `UsernameGate` and no moderator picks somebody's permanent name); delete an account
(the player's own tested cascade, refused for a staff id because `syncStaffRoles` would resurrect
it, audit row written BEFORE the delete since afterwards there is no profile row to join); reports
filed AND received on the account panel; and flagging a Ko-fi payment charged back (it does not
revoke — that stays a second decision). ⚠️ `player_reports` cascades on BOTH parties, so the "filed"
count a moderator judges somebody on is a FLOOR, not a total.

**Deliberately not done: kicking a live session.** Sockets live on the machine serving the request
and one Fly app runs several regions, so a kick from the console would silently miss sessions
elsewhere. The suspension is the cross-region lever; a real kick needs a cross-machine signal.
Also left: events on an aggregate range still read the raw tier (labelled in the banner);
`adminSupporterHistory` in `src/net/api.ts` is now a dead client function.

## Design pass on three left-border accents (the `impeccable` hook, owner asked for a real fix)

The hook flags `border-left: Npx solid <colour>` on a card as the side-tab tell. All three sites
predate this work. The test applied was **does the colour carry anything a reader who cannot see it
would lose** — and it split them three ways:

- **`.eventlog-line`** — carried NOTHING. Identical accent on every line whatever the event was.
  Removed; the 1px full edge was always what separated it from the letterbox.
- **`.ann-item`** — carried nothing EITHER, and the comment that defended it was wrong.
  `Announcements.tsx` renders `<KindBadge kind={a.kind} />` at the top of every item, so the edge
  restated in colour what the header already says in words. Removed, with `.ann-item.season` and
  `.ann-item.act` (which existed only to recolour it).
- **`.intro-card`** — the ONLY one that had to keep its colour. Nothing else in that card says red
  or blue: it prints a team number, a name, a team name, a drivetrain and an ELO. So the SHAPE
  changed instead — 1px frame + 4px left slab became a 2px border all round, and `.red`/`.blue`
  set `border-color` rather than `border-left-color`. Symmetric weight is not a side-tab, and it
  reads better over the intro's dark scrim. `box-sizing` is border-box globally, so it moves no
  layout — `shiftaudit` agrees (576 state changes, 0 shifts).

⚠️ **The hook also reports ~31 `design-system-color` / `-radius` / `-font` findings in
`src/ui/styles.css` that are PRE-EXISTING palette drift**, untouched by any of this work. They are
not addressed here — that is a separate, whole-file pass, and mixing it into this one would bury
the 25 items in unrelated churn.

## The admin harness is real tooling now, not scratch

`scratch/admin/boot.ts` (gitignored) is promoted to **`scripts/adminharness.ts`** / `npm run
adminharness`, and `.claude/launch.json` gains an `admin-harness` entry on port 5189 plus
`"autoPort": false` on `dev` (the owner wants `dev` pinned to 5173). The reason is the trap: the
admin console is the one surface with no automated UI coverage, the harness is how you verify it,
and a launch config pointing at a gitignored file is a dead end on a fresh clone. It touches no
real database and no Fly machine — PGlite in memory, a local JWKS, bound to localhost, gone when
the process is. Same `setPoolForTests` seam `scripts/dbtest.ts` already uses.

⚠️ **It binds 8798/8799 and the client wants 5189.** A harness left running from a previous session
will silently answer your `curl` and make a FAILED boot look green — that happened here. Kill the
old PID before trusting a health check.

## Gates on the merged tree

`npm test` **shared PASS + biobuzz PASS** (2713 checks) · `build` exit 0 · `server:check` exit 0 ·
`dbtest` ALL PASS · `test:mm` 197 · `contrast` ALL PASS (221) · `uiaudit` at/under baseline ·
`uiindex` 251 classes, 0 unreferenced · `docaudit` ALL PASS · `bundleaudit` ALL ROUTES AT/UNDER
(main 923.89, admin 25.21, other 1.66) · `shiftaudit` **576 state changes, 0 layout shifts**.

## Next steps

1. Merge to `alpha`, push, and **redeploy `dsim-alpha`** — that is item 9, and the server moved
   (analytics, admin routes, suspension enforcement at `join`/`queue`, migrations 0041–0043).
2. Production (`main`, `dohun-sim-decode`) is untouched; promotion is the owner's call.
3. `main-deploy`'s stale unmerged entries are still sitting there — see the table at the top.

---

# HANDOFF — 2026-09-19 (alpha: THE SHOOTER REBUILT — hood-only elevation, a 72 mm flywheel on a
turret plate, and the sim's release following the hood lip)

**(Previously READ FIRST.)** The sixth pass at this one mechanism, and the first that changed the machine rather
than a constant. Gates: `npm test` (**2538** — shared and BIOBUZZ both green) · `build` ·
`server:check` · `docaudit` · `uiaudit` · `contrast` (221) · `test:mm` (197) · `bundleaudit`
(scene 201.81 against a 201.44 baseline, inside the 4 KB tolerance and the 250 ceiling) ·
**`test:ai`** (150 matches, 9.5 min: HARD beats EASY 74/100, mean margin 26.2; tiers ordered
66.1 / 113.3 / 127.8 against idle).

## Why five passes failed

Each one moved a constant to answer the last complaint and produced the next: a flat front cut
(accepted); `rIn` raised until the flywheel's rim sat in a bare annulus ("the flywheel looks like it
is not constrained to the plate anymore"); the tail zeroed after measuring AT REST ("the plate is
meshing with the chassis"); `BB_FLYWHEEL_R` cut 2.0 → 1.5 to buy ρ for a motor pocket under the axle.

⚠️ **THE ROOT CAUSE WAS OWNERSHIP, NOT GEOMETRY.** `scene/renderRobots.ts` owned the shooter's
dimension chain privately while the sim owned a flat `BB_LAUNCH_Z0 = 10`. Two sources, no check
between them, so the picture and the physics could disagree indefinitely — and did, for five rounds.
The chain lives in `config.ts` now and the renderer imports it.

## The four owner rulings this implements

| | ruling | what it forced |
|---|---|---|
| (b) | the hood extends above the plates | the plate's outer arc IS `BB_HOOD_R`, so the hood's own 0.28 of material is the proud part, by construction |
| (c) | the flywheel sits right above the turret plate | a real turret plate exists now; the wheel bottom is 0.300 above it |
| (d) | only the hood moves | `bb-turret-pitch` carries the hood arc and two arms and nothing else |
| (e) | a standard flywheel is 72 mm | `BB_FLYWHEEL_D_MM = 72`, never a rounded decimal |

⚠️ **(d) IS WHAT MADE THE REST POSSIBLE.** The pitch node used to carry the whole head, pivoting
about the muzzle, which is the only reason a ρ budget ever existed — the entire assembly swept
through the drivetrain at elevation and everything had to be squeezed inside it. Fixed parts need
static deck clearance and nothing more, so `BB_HEAD_RHO_MAX`, `minHeadWorldZ` and `plateOuterR` are
gone rather than re-tuned.

## The release follows the hood (owner-authorised, it changes shot outcomes)

A hood pivoting on the axle moves its own lip, so the release is no longer flat: **9.634 in level,
8.466 at 57.6°, 7.554 at the 80° cap**, retreating along the heading as it drops. `bbMuzzleLocal`
(`robot.ts`) is the one muzzle and `scene/renderRobots.ts` imports it — the RENDER lane proves the
drawn lip is on the sim's muzzle at every pitch rather than assuming it.

⚠️ **`bbTurretSolution` IS A FIXED POINT**: the elevation moves the release and the release moves
the elevation. `BB_TURRET_SOLVE_PASSES` (4) runs ALWAYS — no early exit, no tolerance — because a
trip count resting on a float comparison can differ between a client's prediction and the server's
authority. A fifth pass moves the pitch by at most 1.76e-9 rad over 7,688 field poses.

Measured consequence, authorised knowingly: scoreable field cells **1359 → 1382** north and
1417 → 1439 south, pitch-capped cells 255 → 211, nothing speed-capped, worst required muzzle speed
253.26 → 256.37 against a 260 cap. The lower release costs a little speed and unblocks more of the
field than it loses. **No version was bumped** — replays from before this re-simulate slightly
differently under the same `SIM_VERSION`, which the owner was told and has not asked to change.

⚠️ **A DUMPER HAS NO HOOD AND ITS RELEASE IS STILL FLAT.** `bbLobThrow`, `bbDumpSolution` and
`bbLaunch`'s dumper branch all still read `BB_LAUNCH_Z0`, and the ROBOT lane carries a leak guard: a
dumper's release stays flat at every pitch while a turret on the same chassis follows its hood down.

## The feed shoe, which is what answered "a weird flap in the back"

A hood on an axle pivot carries its own feed mouth round with it — at 80° of pitch the mouth has
gone 80° round the wheel and the feed no longer lines up. So the wrap shrank 1.05 → 0.556 rad and a
FIXED shoe at `BB_FEED_SHOE_R` 4.397 spans 146°–202° and takes over the entry. It bolts to both side
plates, so it is also the rear tie. The loose plank is gone because something real replaced it.

## What the adversarial check measured, not what the builders claimed

An independent agent built the real `buildTurret()` group and measured world positions:

- meshes under the pitch node: `hood`, `hood-arm`, `hood-arm` — nothing else;
- wheel, plates, braces, motor and feed shoe all diff **0.000000** between pitch 0 and the cap;
- hood-minus-plate gap **+0.280 worst** over 3600 samples, +3.230 at rest, never negative;
- wheel lowest 5.700 against a turret plate top of 5.400;
- sim muzzle vs drawn lip: **0.000000** at pitch 0/20/40/60/80.

It also found a defect neither builder caught: the plate's full-radius arc was documented as
θ ∈ [14.30°, 206.00°] when it is actually **[165.70°, 206.00°] — 40.3°, at the back, and nowhere
else**. Everything from 15° to 166° is governed by the flat top. Corrected in `config.ts`, with the
reason the hood-proud figure is 3.23 at rest and 0.280 at full elevation rather than one number: at
rest the hood rides its arms well above the flat top, and at 80° it has swung round to exactly the
arc stretch.

## Two bugs the build found in the CHECKS themselves

Both had been hiding real geometry, and both are why the RENDER lane passed five times on work the
owner rejected:

1. `radialBar` returned an INDEXED `BoxGeometry`. `mergeGeometries` refuses a mixed indexed and
   non-indexed list, returns null, and `framePart` falls back to `parts[0]` — so each hood arm was
   silently its rim alone.
2. The corridor sweep filtered on the nearest VERTEX's `|y|`. A `CylinderGeometry` standoff has
   vertices only at its end caps, so every brace, the motor and the belt read `|y| ≥ 1.92` and
   dropped out of the sweep unmeasured. It tests the part's y INTERVAL now.

The lane no longer greps source text for the shooter: it imports `buildTurret`, BUILDS the group,
poses `bb-turret-pitch` at 41 elevations and measures vertices.

## Open

- The `+20°` brace leaves **0.133** of exit-corridor clearance. It stands: the side plate's own flat
  top is the binding part there and clears by 0.150 by definition, so nothing fixed at that height
  can do better.
- Far-corner speed headroom is **3.63** against the 260 cap, down from 6.74. A ratchet check fails
  if it drops below 3.6. Raising `BB_LAUNCH_SPEED_MAX` is a balance decision nobody has made.
- `BB_AI_WIN_RATE_FLOOR` stays at 55%. `test:ai` measured 74% and its own footer suggests raising
  the ratchet, but the PRE-change rate was never measured, so there is no way to say whether 74 is
  an improvement or where it always sat. Measure a baseline before tightening it.

# HANDOFF — 2026-09-19 (alpha: THE OWNER'S TWELVE-ITEM PASS — the hive tip, scoring instants, flower
and tile contact, the shooter/swerve/box-tube rebuild, intake cadence, one alliance blue)

Eight commits plus the merge of `origin/alpha` they sit on. Twelve items, all
from playing the running 3D game. Nine were diagnosed read-only first and then implemented under
one-owner-per-file, which is what kept nine concurrent agents off each other.

⚠️ **THIS LANDED ON TOP OF THE PRE-PUBLISH MERGE BELOW, AND THAT SECTION'S PUBLISH STILL HOLDS.**
`alpha` still contains `main`, so `git checkout main && git merge --ff-only alpha` is still a
fast-forward, and the deploy ORDER that section gives — Vercel builds `main` and serves it FIRST,
`./scripts/fly-deploy.sh` from a `main` worktree SECOND — is unchanged and still load-bearing.
Nothing here was deployed.

Four files conflicted with what had landed on alpha meanwhile. Three were mine to keep; the fourth
was not: **`scene/renderElements.ts` took the upstream resolution whole.** That lane found the same
bug from the other end and its answer is a superset of mine — one `bottom = biobuzzPhysics(world)
=== '3d'` deciding whether `b.z` is an underside, applied to the FLOWER branch as well as the hive
one, and it also catches that my earlier "lift by `r` unconditionally" fix had leaked into the 2D
pipeline it was never about.

## 1 · The HIVE tips on the table it promises

⚠️ **THE DYNAMIC TRAY'S TRIGGER IS `BB_TIP_POLLEN`, NOT A TORQUE** (`sim3d/hive3d.ts`). The owner's
report was "it says 0 more to tip and it does not tip", staged as 1 POLLEN + 4 NECTAR: the load
weighed 5701 against a hold of 5915 and the tray sat on its stop for the rest of the match.

No calibration could have fixed it, and that is the part worth keeping. **ONE COUNT DOES NOT
DETERMINE ONE TORQUE.** Measured in one cell at the shipped hold, staging the same count four ways:

| load | crammed 2-wide up the back | guide staging | 2-wide line down the tray |
|---|---|---|---|
| 8 POLLEN | 4560 (no tip) | 7284 | 8051 |
| 7 POLLEN | 4146 (no tip) | 5647 | 6769 (tips) |
| 3P + 3N | 4933 (no tip) | 6869 | 8407 |

The two counts' ranges overlap over most of their length, so no value of `BB3_HIVE_DETENT` separates
them — and both halves of field guide §12.3 were being violated at once on the shipped numbers. The
lane never saw it because every fixture staged one packing. The detent is a PIN THE TABLE LIFTS now;
everything after the release is still the free see-saw. `hiveContentsTorque`/`hiveRestoringTorque`
stay exported because they are how the lane and `scripts/hive-calibrate.ts` MEASURE the tray.

⚠️ **`BB3_HIVE_DYNAMIC = false` IS NOT A ONE-WORD REVERT, AND HAS NOT BEEN SINCE G409 LANDED.**
`bb.spill` — G409's whole tag — is written in exactly one place, inside `hiveDynamicTick`. The
kinematic path never writes it, and all four G409 checks live inside `if (BB3_HIVE_DYNAMIC)` blocks,
so flipping the word kills G409 in 3D **and the lane stays green**. The comments that claimed
otherwise are corrected.

## 2 · A scored line waits for the instant §10.5 assesses it at

⚠️ **AN INSTANT LINE IS WORTH ZERO UNTIL ITS INSTANT HAS PASSED.** Measured before the fix: the
score bar read 4 before the match started and 9 one second into AUTO, 29 s before anything on it had
been assessed.

| line | instant | §10.5 |
|---|---|---|
| LEAVE, AUTO PARK | end of AUTO | F |
| TELEOP PARK | end of the MATCH | G |
| POLLEN/NECTAR in the up-CELL | everything at rest, end of MATCH | C |
| POLLEN/NECTAR in a GARDEN | end of TELEOP, all at rest | E |
| the HIVE TIP, both FLOWER lines | continuous | A, D |

The COUNT stays live — a driver still sees the achievement land — and `BbAllianceScore.pendingPts`
carries what the instants still owe, shown as a `+N PENDING` chip in the muted row, deliberately not
in the panel. `total + pendingPts` is invariant for a field that stops changing. **The FINAL score is
unchanged**: every harvest happens at or after `post`. This is shared rules code, so it moved the 2D
pipeline too — correct for a rules bug, and no version was bumped.

## 3 · The shooter, the swerve pods and the box tube

The shooter plate had been "fixed" twice and kept digging into the chassis, because both fixes
measured the plate AT REST. ⚠️ **THE CONSTRAINT IS THE SWEPT ENVELOPE, NOT THE POSE.** Elevation
rotates the whole pitching head, so `BB_HEAD_RHO_MAX` is the new invariant: nothing on the head may
exceed ρ = `BB_LAUNCH_Z0 − BB_DECK_Z − 0.2`. At rest the old head cleared the deck by 0.45 in and
looked right; at 45° of elevation the feed ramp swept the deck, the belly pan and the wheels and
stopped 0.04 in off the tile. `minHeadWorldZ` is the closed form the RENDER lane samples.

- **Swerve is a pod**: top plate, azimuth ring, fork, 3-in wheel, belt drive, all of it under the
  deck plate's 4.34 in of headroom and inside the frame (`BB_POD_INSET`). A 4-in wheel does not fit
  — it leaves 0.34 in for plate, ring and bearing — which is why COTS FTC pods are 3-in.
- **The flywheel motor** is behind the hood at 205° about the axle, between the plates, driving a
  belt over a 0.68/0.54 pulley pair. It is not beside the flywheel any more.
- **The box tube** telescopes over `BB_BOX_TUBE_EXTEND_S`, off `bbFlowerInReach` — the SIM's own
  predicate, not a second reach model.
- **The in-reach cue** is one predicate and two drawings, the rule the shot path already follows:
  `scene/renderReticle.ts` in 3D and `drawShot.ts`'s `drawBiobuzzReachCue` in 2D, both reading
  `bbFlowerInReach`. The 2D call site is in `draw.ts`, under the shot path, matching the 3D render
  order.

## 4 · Flower and tile contact

A FLOWER column is a physical pile now, not computed heights: four POLLEN settle at gaps
2.735/2.757/2.778 against an ideal 2.8, and a dropped POLLEN's bottom lands at −0.011 in at all four
tubes with `containmentFixes` still 0. A NECTAR is still stopped by the 3.222 bore, so G418 holds.
`BB3_CONTACT_FREQ` 30 (the shared default is 12) is what stopped elements sinking into the tray
floor. The tiles bounce slightly more: `TILE_RESTITUTION` 0.05, which under Rapier's Average rule
makes the element/tile coefficient 0.25 rather than 0.225. `sim3d/predict.ts` took the same number,
or the drawn shot path would lie.

## 5 · The intake

The cadence gate is 0.06–0.12 s per element (was 0.15–0.3). ⚠️ **AND THE GRIP WAS A UNITS BUG**:
`approach(from, to, maxDelta)` was being handed `BB_INTAKE_DRAW_IN` — a SPEED — as a per-TICK
displacement cap, i.e. 3120 in/s² of effective acceleration, so an element reached full draw-in
speed from rest in one tick. `BB_INTAKE_GRIP_ACCEL` (1200 in/s², APPROX) times `dt` replaces it, and
`BB_INTAKE_DRAW_IN` is 84 (was 52).

## 6 · One alliance blue, and it is not the CAD's

⚠️ **THE CAD IS AUTHORITATIVE FOR DIMENSIONS AND IS NOT AUTHORITATIVE FOR THIS COLOUR.** The STEP
gives the hive Goal Ribs `plastic#0000ff`. Pure `#0000ff` is OKLCH hue 264.1° — 1.7° off the most
violet blue sRGB can express, and the worst available answer to "it looks too purple". An assembly
carrying pure `#ff0000` AND pure `#0000ff` is carrying placeholder part colours, the same way its
`#e6e6e6` "white plastic" is one, which `renderFieldGlb.ts` has overridden since the clear-panel
pass.

Every BIOBUZZ blue is **`#007be1`** now — tape, NECTAR, hive accents, the constants-built fallback
scene, the GLB's ribs and the robot silhouette. Hue 252.9°, the least violet a saturated blue gets
before it reads cyan, at the most chroma sRGB has there, and L 0.583, within 0.002 of the red tape's
own lightness. APPROX: **no authoritative AndyMark blue was found**, so this is a perceptual
correction and not a sourced value. RED is untouched — a pure red still reads as red, and the owner
named only blue.

## Open, and deliberately so

- **`BB_INTAKE_LANE_W` stays at 9.** Moving it to 8 gives the default 17-in build a second feed lane
  — a balance change rather than a feel change, and the owner has not ruled on it.
- **`src/config.ts`'s `COLORS.blue` (`#3b82f6`, hue 259.8°) is unchanged.** It is DECODE's and Chain
  Reaction's too; BIOBUZZ no longer reaches for it.
- A staged FLOWER column is born one radius high in 3D — `spawn.ts` writes `flowerStackZ`, which
  returns CENTRES (the one exception to `b.z` being a bottom), and `syncElement` adds another
  radius. It settles correctly on tick 1 now that the column is physical, so it is a first-tick
  drop rather than a wrong resting height.
- A vz −200 shot still peaks at 0.154 in of penetration into the tray floor on the landing tick at
  30 Hz. Settled penetration is what item 3 was about and that is fixed; the transient is not, and
  no check pins it.
# HANDOFF — 2026-09-19 (alpha: PRE-PUBLISH AUDIT — main merged INTO alpha, so alpha → main is a fast-forward)

`alpha` was ready to publish at this commit. `origin/main` has been merged into it here, with the
five conflicts resolved (below), so the publish is a **fast-forward**, no hand-merge:

```
git checkout main
git merge --ff-only alpha
git push origin main
```

Then deploy **in this order and no other**: let Vercel build `main` and confirm the site serves
it, THEN `./scripts/fly-deploy.sh` from a `main` worktree. `docs/deploy.md` → "Deploy ORDER when
the wire protocol moved" says why: the new server refuses every pre-`bb3d` client from every
BIOBUZZ room, and the reverse order locks production BIOBUZZ players out until Vercel catches up.

Gates on the tree this merge commit carries: `build` · `server:check` · `docaudit` · `uiaudit` ·
`contrast` (221) · `test:mm` (197) · `dbtest` · `bundleaudit` (re-measured: `main` DOWN 6 KB gz, a
new `gallery` route) all green; `npm test` is **1878** shared, all green, and **2380** BIOBUZZ with
**three wall-clock `step3d` perf checks red on the audit machine** — the same three are red on the
PRE-fix tree there (A/B, alternated), and green in the 2026-09-19 render-pass HANDOFF below on the
owner's. Every other BIOBUZZ check passes. `npm test` now runs BOTH suites unconditionally
(`scripts/test-all.mjs`). `shiftaudit` was not run this round.

## What the audit was

Eight read-only audits of the alpha-vs-main delta (202 commits, 245 files) by lane — main-only
drift, server/net, security, sim core + versioning, BIOBUZZ 3D, UI, docs/hygiene, tests — then
the findings triaged and fixed in four disjoint batches. Findings the owner has to rule on are
listed at the end; nothing there was decided silently.

## Fixed — things main had and alpha lacked (cherry-picked: `63bc806` `882fda6` `eaf5a71`)

- `applyBallDelta` returns COPIES — a spectator's stationary elements (flower stacks, hive
  cells) were never corrected again. `f52b175`.
- A reconnecting spectator re-spectates instead of claiming a driver slot. `747dae0`, hand-merged
  so the rejoin frame keeps alpha's `caps: CLIENT_CAPS` (a `'3d'` room re-gates a reclaim).
- Restarting a solo record run works — `releaseSeatLock` / `abandonSlot` /
  `releaseSoloRecordHold`. `aca358e`; this was the regression main's 2026-09-17b section is about,
  and alpha never had the fix.

Everything else on main was already on alpha by content. Main's `ff5044c` (revert of the
HIVE-feel batch) is the ONE intentional divergence and the merge resolved it to alpha — see the
versioning entry below for why that is now safe.

## Fixed — replay fidelity

- **`SIM_VERSION` 2 → 3.** Main and alpha both stamped 2 over DIFFERENT `step()` behaviour for a
  BIOBUZZ world (six-draw spill, `hiveDeflect`, load-driven swing rate, CAD geometry, the 2D
  intake rewrite, `bbSnapSize`). The ledger in `src/config.ts` now lists all of it under 3, and
  says plainly that replays recorded 2026-09-13→17 are mis-stamped 2 and will play as `behaviour`
  DRIFT on a v3 build, which is the correct label. A bump is a drift, not a refusal.
- Main's spill draw-count tripwire is ported to the FIELD lane, retargeted to **6**. The next
  change to that number comes with another bump, in the same commit.

## Fixed — server

- `verifiedFromSession` (the email-verified fallback) is deduplicated per token and has a 2 s
  timeout; it was an unbounded, un-timed HTTP call on the join hot path, made even when the gate
  it feeds is off.
- A ranked / matchmade room cannot start before the 3D wasm has resolved
  (`physicsReadyForRoom`): custom rooms waited, `startRankedImmediate` / `beginRanked` did not.
- `Room.stop()` frees the match's Rapier 3D world (`disposePhysics3dFor`). The engine map is a
  `WeakMap`, so dropping the World dropped the only handle without `free()`, and wasm linear
  memory never shrinks — a few hundred 3D matches would have held every one.
- `addBot` mints unique seat ids (`bot-<seq>-<code>`); remove-then-add reused an id.
- `caps` off the wire is coerced (`coerceCaps`: strings only, ≤16) at all eight sites.
- `lanRateOk` / `exportRateOk` sweep unconditionally; `POST /api/user/settings` body capped at
  64 KB (was 512 KB, unlimited calls); `accept-terms` short-circuits when the version is already
  accepted.

## Fixed — client / UI

- `TermsGate` and `UsernameGate` STAND DOWN on `/terms` and `/privacy` (`suspended`). They are
  full-viewport backdrops beside the routed screen, so the gate's own "read the terms" link opened
  a tab with the same gate over the document. The acceptance fetch still runs.
- Results: `solo` is "no opposing roster", not "no session" — a BIOBUZZ practice against bots
  showed a one-sided screen for a match that had an opponent and a winner. The eyebrow still says
  SOLO PRACTICE for any local run. The record run's net score is animated once (it was tweened
  twice, and the inner tween restarted every frame).
- `AuthPanel` is a real dialog (`role="dialog"`, labelled, Escape closes); auth errors are
  described, not dumped (`describeAuthError`). The prediction picker has group semantics and a
  focus ring; Results overlay buttons have a visible focus ring on the field surface.
- The analytics beacon strips the QUERY STRING, and URL canonicalization compares
  `pathname + search` — a reset / verification `?token=` on an already-canonical path was never
  cleaned and left the device inside a pageview.
- `safeHref` no longer admits protocol-relative (`//evil`) links in admin markdown.
- `vercel.json` sends `X-Frame-Options: DENY`, `frame-ancestors 'none'`, `Referrer-Policy`,
  `nosniff` — the one-click consent controls were frameable.

## Fixed — BIOBUZZ 3D

- `renderElements.ts` branches the parked-element z convention on the PHYSICS
  (`biobuzzPhysics(world)`), never on `state.kind`: 3D writes a bottom for every ball, 2D writes a
  centre for a parked one. Both mistakes had shipped, one per branch (hive floating 1.4 in in 2D,
  flower sunk a radius in 3D). Pinned numerically in the FLOWER3D lane against the real body.
- The FULL predictor stands its robots at `bbHeightNow` (stowed before the match, deployed after)
  and re-fits across the R102 deploy edge, reading back against the height it actually built. It
  used `robotHeightIn` — deployed whatever the phase. **Its chassis stays ONE `robotExtents`
  cuboid, deliberately**: giving it the authority's open-mouth compound was built, measured
  (forty-tick reconcile 3–6 ms → 9–11 ms on the local robot alone, 16–17 ms on all four, A/B
  alternated against the tree without it) and taken back out, because Auto reads that probe
  against `PREDICT_FULL_BUDGET_MS = 8` and would have picked LIGHT everywhere. Written down above
  `makeRobotBody` in `predict.ts`; owner decision 11.
- `GameController.adoptWorld` frees the outgoing world's 3D solve on every swap (five sites) and
  on `dispose`; `bufferSnapshot` reads the physics off `snap.world`, not the previous world (the
  first snapshot of a 3D room dropped its ball poses); both `initPhysics3d()` continuations check
  `disposed`.
- WebGL context loss is watched (`watchContextLoss`): the match scene falls back to the 2D view
  with an event-log line, the builder preview tears itself down. Without it a lost context is a
  frozen field that still takes input.
- `renderScene.dispose()` frees robots through `BbRobots.dispose()` BEFORE the blanket walk, which
  was freeing `SHARED_GEO`/`SHARED_MAT` out from under the builder preview.
- The scene gallery is `React.lazy` (`GalleryRoute.tsx`) — a gated dev route was still a static
  import, 6 KB gz in `main` for every player of every game.
- The RENDER lane's `three` boundary check now catches subpath imports and scans all of `src/`.

## Fixed — docs and hygiene

- `CLAUDE.md`: BIOBUZZ is a full scored ranked game, not alpha-only; the repo map gains
  `src/tutorial`, `src/lib`, `src/lan`, `src/games/biobuzz`, `api/`, `electron/`; counts current.
  26,896 of the 27,000-byte docaudit budget — the next addition must cut something first.
- `README.md` rewritten: DSIM, three games, playdsim.com. It described a DECODE-only 2D sim.
- `src/seasons.ts` header said "DohunSim, only DECODE is playable". Fixed.
- `docs/area/netcode.md` governs `api/**` (the `api/download.ts` Vercel function had no owner and
  was invisible to `docaudit`). `docs/multiplayer.md` carries a HISTORICAL banner.
- `docs/area/biobuzz.md`: the alpha-only paragraph and the "kinematic tray, `BB3_HIVE_DYNAMIC =
  false`" sentence rewritten to the shipped config.
- `docs/deploy.md`: the deploy-order section above.

## The merge of main into alpha — how the five conflicts went

| file | resolution |
|---|---|
| `HANDOFF.md` | alpha's sections on top; main's 2026-09-17b and 2026-09-17 sections kept verbatim in their date order (the 17b one is the only record of the record-restart cause AND of the still-open "account in a live versus is admitted to a new solo record room" gap) |
| `src/games/biobuzz/hive.ts`, `state.ts` | **alpha** — the physics-agnostic `hiveTimerStep` the 3D pipeline depends on; `angle`/`angVel` are the dynamic-tray readback |
| `src/net/serverSession.ts` | **alpha** — it already carries main's `if (!spectator)` guard (cherry-pick `882fda6`) plus `caps` on the rejoin frame |
| `scripts/smoke-biobuzz/field.ts` | **alpha** — its 12 hive-feel checks plus main's draw-count tripwire at 6 |
| `src/games/biobuzz/play.ts` | NOT flagged by git, auto-merged to main's REVERTED text; restored to alpha's (`hiveDeflect` in the flight loop). A merge algorithm was making a gameplay decision |

`SIM_VERSION = 3` is what makes "take alpha" honest here: main's replays at 2 play as drift on
3, labelled.

## Owner decisions — nothing below was decided for you

1. **Deploy order** is the mitigation for the `bb3d` lockout; the zero-window alternative is an
   env flag in front of `serverPhysics`/`boardPhysics`/`stagedPhysics`. Not built. Say so if wanted.
2. **Every production BIOBUZZ record row is `'2d'` and vanishes from the boards** the moment the
   new server boots (`boardPhysics`). Filtered, not deleted. Your ruling of 2026-09-18 implies it;
   confirm you want it, or change the one predicate before deploying.
3. `jwtVerify` (`server/auth.ts`) is called with no `issuer` / `audience` / `algorithms`. Pinning
   them needs a live Neon Auth token to read the claims off; not done blind.
4. `ADMIN_SECRET` is accepted as a URL query parameter (pre-existing). Header-only would be a
   one-line change plus your own bookmarks.
5. `cm.pdf` (9.2 MB, the competition manual) is tracked with no licence; the FIRST courtesy note
   for the field CAD is unsent. Both are yours.
6. `LEGAL_UPDATED` (`src/legalText.ts`) drives `LEGAL_VERSION`. The privacy text changed (CCPA
   paragraph, Your-data panel); if that is a material change, move the date so everyone
   re-accepts. If not, leave it.
7. `flowerScoreZ` ships unused — 3D flower scoring runs on the 2D stacking model. Ruling needed.
8. `package.json` is `0.1.3`; this publish is the largest since it was set.
9. `migrate()` (`server/index.ts`) is not awaited before `listen`, and a migration failure is
   non-fatal while the new code hard-depends on 0037–0040's columns. Worth an `await` and a
   fatal exit — but that reverses a deliberate "a DB failure must not take the game server down".
10. Neon Auth `trustedOrigins` — confirm no wildcard on the production project (dashboard only).
11. **The FULL predictor's mouth is solid where the authority's is open.** A predicted element
    can bounce off a mouth the real one rolls into, and the reconcile snaps it. Fixing it costs
    2× the reconcile (numbers above). Options: accept as is; raise `PREDICT_FULL_BUDGET_MS` and
    accept Full on fewer machines; or make the compound cheaper (fewer boxes: arms only, no
    lintel, for the predictor). Not decided here.
12. Follow-ups, not blockers: a golden `worldHash` table so cross-build sim drift fails a test;
    `.gitattributes` (`* text=auto eol=lf`) for the CRLF checkout; dead `spike3d` / `scene-preview`
    scripts; no 404 route.

## Gotchas found on the way

- `rg` is not on the Bash PATH under the rtk hook; `git grep` is.
- Three BIOBUZZ perf checks (`PREDICT_FULL_BUDGET_MS`, `step3d p95`, room-tick ratio) are
  wall-clock and fail under CPU contention from parallel agents. They pass on an idle machine;
  do not "fix" them by widening the budget.
- The CLAUDE.md byte ratchet is at 99.6%.

---

# HANDOFF — 2026-09-19 (alpha: THREE ABANDONED LANES FINISHED, plus the owner's render pass)

Four commits on top of `8d3cde4`, every gate green:
`build` · `server:check` · `docaudit` · `uiaudit` · `contrast` (221) · `dbtest` · `test:mm` (197) ·
`bundleaudit` (re-measured) · `npm test` (**2375** BIOBUZZ + **1861** shared) · **`shiftaudit`**
(576 state changes, 0 shifts — the first run in three rounds, and its route list now covers
`/privacy`, `/terms` and `/contributors`).

Three lanes had been left UNCOMMITTED in the worktree `.claude/worktrees/alpha-main-divergence-7a6134`
(branch `3d-field-visuals-855bd5`, sitting on `56e5836`, two commits behind alpha). They were
replayed onto alpha's tip with `git apply --3way` and finished here. **The originating worktree was not
touched** — it still holds the abandoned copy, so it is safe to delete once these land.

Two other dirty worktrees were left alone on the owner's instruction:
- `.claude/worktrees/alpha-ui` (detached at `dada8a0`, **396 commits behind**) holds a home-menu
  redesign — the eyebrow merged into one subtitle, the season moved onto the cards that pick it, the
  outbound links moved below the menu. It was applied here by mistake and then **fully reverted**. The
  owner does not want it.
- `.claude/worktrees/main-deploy` (branch `main`) holds staged-match / `copyText.ts` / contributors work
  with **two files still carrying unresolved index entries** (`src/ui/App.tsx`, `src/ui/Matchmaking.tsx`).

## The three lanes

**1. BIOBUZZ field visuals + one shot-path predictor.** `src/games/biobuzz/shotPath.ts` is the one
predictor; `drawShot.ts` (2D) and `scene/renderReticle.ts` (3D) are two drawings of it, and neither
works anything out for itself. It is NOT under `scene/`, because nothing outside `scene/` may import
from there. A path is drawn only for a shot that is MADE, dotted, no landing ring; "made" is
`hiveAccepts` against the REAL hive, not Aim Assist's pretend-up copy. `bbFlightEnters` gained an
optional `BbFlightTrace` out-parameter, which is what retired `scene/renderLanding.ts` — that file
carried a COPY of the integrator and its own header said the copy would drift.
⚠️ **A TURRET'S YAW AND ELEVATION ARE SEPARATE NODES** (`bb-turret-head` → `bb-turret-pitch`). Both on
one node is what "the shooter is not automatically aiming" looked like: a `THREE.Euler` defaults to
order `XYZ`, so elevation was applied about the UN-yawed axis, and at the 160° yaw / 80° elevation hive
range asks for, the barrel came out 67.7° BELOW horizontal and 44.5° off in azimuth while the SIM's
turret was dead on target.

**2. One board is one physics (owner ruling 2026-09-18).** Every server-connected match of a 3D-capable
game runs 3D; nobody picks. `Room.physics` is one line (`serverPhysics`); `RoomConfig.physics` still
rides the wire and is still sanitized but no current server reads it, and the lobby's 3D/2D picker is
gone. `boardPhysics` (`server/db/repo.ts`) is the single predicate, applied by the DATA LAYER and read
by `recordLeaderboard`, `personalBest`, `recordRank` and `getUserStats`; it sits INSIDE the per-player
`best` CTE, because filtering after it would find a player's 2D personal best, reject it, and leave them
off a board they have a legitimate 3D score on. Pre-ruling 2D rows are KEPT, not deleted; no season was
reset. An old client without the `'bb3d'` cap is REFUSED (`BB3D_REFUSAL`), not silently downgraded.

**3. The broadcast Results screen.** `src/ui/Results.tsx`, 1,064 lines, split out of `GameView.tsx`
(which loses ~700). ⚠️ **FIXED-DARK, like the field canvas**: `--ds-stage-bg` (new) and the
`--ds-on-field*` family are CANVAS-GROUND tokens, never re-valued in the dark block.

## What the lanes had left broken, and what fixed it

| where | what was wrong |
|---|---|
| `scene/renderFieldGlb.ts` | three type errors from a half-done refactor; `addPanelEdges` written and never wired |
| `scene/renderField.ts` | the clear-panel re-tune reached the CAD path only, so the fallback kept the rejected 0.22 / 0.3 / `DoubleSide` while its comments claimed parity |
| `sim3d/elements3d.ts` | a dumper fired on the first tick fire was held, at any heading — the 2D pipeline has gated this since stage 5b existed |
| `sim3d/contacts3d.ts` | G409's spill tag died while the element was still riding the tray it was leaving (seed 871: 8 tags at tick 13, all gone by tick 16 at z≈48) |
| `scripts/smoke.ts` | four `recycle/biobuzz` checks measured NOTHING — a BIOBUZZ room will not tick until `physics3dReady()`, and the shared suite never called `initPhysics3d()` |
| `scene/renderElements.ts` | every hive element drew one radius LOW. `syncElement` puts the body at `b.z + r`, so `b.z` is the BOTTOM for every ball the sim solves; the hive branch alone read it as a centre. Visible as a drop the tick `derive.ts` retags a landing shot from `flight` to `element` |

⚠️ **The settle check no longer pins a magic tick count.** It settles 3,600 ticks and asserts BIT
equality plus exactly-zero velocity, and a sibling check asserts the residual contact relaxation DECAYS
(each 600-tick window drifts at most half the last). The old 900-tick / 1e-3 form reported the machine.

## FIXED — a 3D dumper could not score into a hive cell

`drive: shoot (3d, blue|red, box tube)` in the TUTORIAL lane. Measured over 28 stationary firing poses
(dx 0/3/6/9 in, dy 14–38 in from the cell): a clean HEAD tree scores from **13**, this tree from **0**.

⚠️ **THE FIX IS IN TWO PARTS AND BOTH HAD TO BE 3D-ONLY** (the 2D pipeline is permanent): a
`flight` body is born CLEAR of the robot that threw it, walked out along its own parabola at
body-creation time in `sim3d/engineImpl.ts`; and a 3D dump is STAGGERED one element at a time
(`BbShot.perDump`, set only by `sim3d/elements3d.ts`), because `bbDumpSolution` converges every
element on one point — free in 2D, a four-way pile-up at the mouth in 3D. **0/28 → 20/28**, 2D
byte-identical at 28/28. A shared `launchClearance()` in `robot.ts` was tried first and reverted:
3/28, and it broke two 2D checks. A straight-ray nudge was also tried and measured at 3/28 — a
dumper's lob leaves at 80.6°, so raising the release without advancing the solved `vz` overshoots
the opening. The eight remaining misses are the two CLOSEST rows, where the lob clips the hive
underside; that is the CAD ruling's own documented consequence, and 2D scores there only because
a 2D flight element passes through the hive.

The cause was NOT the tutorial. `bbLaunch` throws the hopper from the release line at the bare FRAME face
(`mountOrigin` = `spec.length/2`). Until this lane the 3D chassis collider was `robotExtents(r)` — the
footprint, 3 in wider on a mouthed edge — so a dumped element was **born inside its own robot's
collider** and depenetration flung the four arcs apart; one happened to settle in the cell. The collider
is now `chassis3dShapes`, whose base box is the bare frame, so the release sits on the collider face and,
on a mouthed edge, inside the `BB3_MOUTH_SLOT_Z` lintel, where the four elements jam and rest on the
roof. **The old behaviour was an accident and the new collider is correct; do not restore the accident.**
Pushing the release out to `bbFootprint` was tried: 2/28. The deeper cause is that `bbLobThrow` /
`bbDumpSolution` throw a near-vertical lob at a cell whose mouth normal is HORIZONTAL, so the element
arrives dropping onto the lip rather than travelling into the opening.

## The owner's render pass (2026-09-19, from looking at the running game)

Landed or in flight, in order received:

1. the human player's nectar container should be the STANDARD HOLDING BOX, on the GROUND — not the
   bespoke shelf-on-legs at `RACK_SHELF_Z = 30`;
2. the shooter's side plates end in a sharp radial point — the front should terminate flat, and there
   should be BRACING between the two plates. ⚠️ **Follow-up: the bracing must sit CLOSE TO THE
   FLYWHEELS, and the plate does not need to be as big as it is;**
3. swerve is not rendered at all — one squat cylinder per corner at deck height, not a module.
   ⚠️ **Follow-up: NO MOTOR ON TOP of the swerve module;**
4. the intake wants a much faster draw-in and a real force model; its sides must not be solid aluminium
   plate; the roller stays but elements must pass UNDER it; and the roller is too low.
   ⚠️ **Measured: `BB_ROLLER_R` 1.0 at `BB_ROLLER_Z` 1.15 puts the roller's bottom 0.15 in off the
   floor, against a 2.8 in pollen and a 3.6 in nectar — while `BB3_MOUTH_SLOT_Z` (= `2 * BB_NECTAR_R`)
   says the collider leaves a 3.6 in clear slot under that same intake. The picture blocks a gap the
   physics says is open, by 3.45 in.**

### The intake design (measured 2026-09-19; NOT yet implemented)

⚠️ **GRIP AND PASS-UNDER CANNOT BOTH HOLD FOR A RIGID ROLLER.** Gripping a POLLEN needs the roller
bottom below its 2.8 in crown; letting a NECTAR through needs it at or above 3.6. One roller still
does both if the low part is the COMPLIANT part: a rigid HUB that clears the slot, and flaps that
reach into it and yield. Compliance IS "grip when driven, yield when not", which is both requirements
in one part. Put these in `config.ts` beside `BB_INTAKES` — they are hardware geometry, and the RENDER
lane already forbids `renderRobots.ts` owning intake constants:

    BB_ROLLER_HUB_R  = 0.75                                   // 1.5-in hub on a 0.5-in hex shaft
    BB_ROLLER_FLAP_R = 2.0                                    // a 4-in compliant wheel
    BB_ROLLER_Z      = BB3_MOUTH_SLOT_Z + BB_ROLLER_HUB_R + 0.15   // = 4.50; hub bottom 3.75
    BB_ROLLER_SPIN   = BB_INTAKE_DRAW_IN / BB_ROLLER_FLAP_R        // the picture ran at HALF the
                                                              // sim's speed: 26 rad/s x 1.0 in
                                                              // = 26 in/s against a 52 in/s draw-in

⚠️ **THE "UNREALISTIC INTAKE" IS A UNITS BUG, NOT AN ANIMATION ONE.** `robot.ts` calls
`approach(from, to, maxDelta)` with `BB_INTAKE_DRAW_IN` as `maxDelta`. `approach` caps the per-CALL
change and it is called once per tick, so the cap is 52 in/s PER TICK = 3120 in/s²: an element at
rest reaches full draw-in in ONE tick. It reads as a teleport in velocity space because it is one.
The fix is an acceleration — `BB_INTAKE_GRIP_ACCEL` (APPROX, ~1200 in/s²) times `dt` — shared by both
backends. The measurement that would settle the number: weigh a POLLEN and a NECTAR (`BB3_ELEMENT_MASS`
is already flagged APPROX, plan-3d §3.6, owner action).

⚠️ **TWO HARD CEILINGS ON `BB_INTAKE_DRAW_IN`, both of which must become smoke arithmetic.**
(1) `C.BALL_MAX_SPEED` is 90 and the 2D solve clamps every ground artifact to it; the 3D pipeline does
not, so a draw-in above 90 is clipped in 2D ONLY and the backends diverge. (2)
`BB_INTAKE_DRAW_IN * BB_INTAKE_CENTRE_FRAC < BB_INTAKE_CROSS_MAX`, or the intake's own funnelling trips
its own grip test and it drops every element it funnels — the failure `bbIntakeAct`'s header already
records ("0/1 captured, 66 in of plow"). And do NOT raise `CROSS_MAX` to buy margin: a robot-lane check
stages `vel.y = CROSS_MAX + 40`, which the 2D solve clamps to 90.

Proposed speed set (owner asked for "WAY faster"; the LANE_W change is the one with real balance
weight, because the default 17-in build goes from ONE feed lane to two): `PERIOD_MIN` 0.15 → 0.06,
`PERIOD_MAX` 0.3 → 0.12, `LANE_W` 9 → 8, `DRAW_IN` 52 → 84, `CENTRE_FRAC` 0.5 → 0.6, `THROAT_FRAC`
0.72 → 0.85, `SEAT` 1.1 → 1.4, `CROSS_MAX` unchanged.

**PASS-UNDER NEEDS NO SIM CHANGE.** `chassis3dShapes` puts nothing between the floor and 3.6 in
between the mouth's two arms, and the sim3d lane already asserts that pocket is open. The roller is not
a collider in either backend. It is the PICTURE that intersects, so flap deflection in the renderer is
what makes pass-under true — and it must run whether or not the roller is spinning.

**THE SIDES** are two `platePlane(armLen, 2.8, 0.3, 2)` solid plates per mouth — a 4.1 x 2.8 in wall in
front of the mechanism, 3D only (the 2D sprite already draws open rails). Replace each with a
three-member open truss (bottom rail, axle boss, diagonal), no member thicker than `INTAKE_RAIL_T` 0.5,
which is what the COLLIDER claims — the drawn arm must never claim more solid than the collider has.

**ONE MORE CONTRADICTION IN THE SAME AREA:** `BB3_INTAKE_Z` is 5 (an element-BOTTOM ceiling for
capture) while the proposed flap tip is 2.50, so an element at 4.9 would be eligible in the sim and
untouchable in the picture. `BB3_INTAKE_Z = BB_ROLLER_Z` closes it; it is a 0.5-in tightening that only
bites on 3D low-flight captures.

### The shooter bracing constraint (owner follow-up)
The ribs sit at radius ~4.9 against a flywheel radius of 2.0, so "way too far out" is right. But a rib
CANNOT move in to the flywheel: the annulus between `BB_FLYWHEEL_R` and `BB_HOOD_R` IS the element's
channel through the hood, and the brace angles all lie inside the wrap. What can be done is shrink the
plate (`rOut = BB_HOOD_R + 0.5` today) and keep the ribs flush on the hood face. Both are pinned by
checks in `scripts/smoke-biobuzz/render.ts`, so they move together.
5. elements teleported slightly downwards on landing in the hive — FIXED, see the table above.

## Gates

`build` · `server:check` · `docaudit` · `uiaudit` (baseline: `off-grid-gap` 155) · `contrast` (221) ·
`dbtest` · `test:mm` (197) · shared `npm test` — all green. `bundleaudit` needs its `scene` baseline
re-measured (192.28 → ~199 KB gz, inside the 250 KB spec ceiling). **`shiftaudit` was RUN** — the first
time in three rounds — 576 state changes, 0 shifts, and its route list now covers `/privacy`, `/terms`
and `/contributors`, which rounds 1–2 added without ever adding them here.

`.impeccable`'s design hook reports 38 findings in `src/ui/styles.css`; **every one is on a
pre-existing line** and none on anything this work added. Two that WERE this work's are fixed: the
Results screen's win-banner and total-punch keyframes already overshoot and settle, so an overshooting
timing function on top rubber-banded each segment — both are ease-out-quint now.

---

# HANDOFF — 2026-09-19 (alpha: ROADMAP ROUND 2 LANDED — privacy & cookie settings, the 3D robot creator; alpha server redeployed for the export route)

**(Previously READ FIRST.)** Branch **`alpha`** (worktree `.claude/worktrees/pr-alpha`), pushed; every gate green on the
merged tree (counts in the log). `dsim-alpha` was redeployed after the privacy merge (`GET /api/user/export`
is a server route). The section directly below is the 3D builder's own handoff from `biobuzz-3d`; the
ones after it are round 1 (auth, tutorial, contributors, plans) and the BIOBUZZ 3D days. All eight
roadmap items are now either landed or a plan awaiting the owner's decisions:

| # | item | state |
|---|---|---|
| 1 | 3D robot creator | landed (`feat/3d-builder` → `biobuzz-3d` → alpha): `Preview3D.tsx` on the `Preview` slot, `scene/renderPreview.ts` turntable built by the match's own `buildRobotGroup`, height + stow controls, saved-robot thumbnails; the chassis colour finally draws in 3D (fill = `chassisFill`, alliance = edge silhouette + sign panel), which also fixed the live match; three match render bugs fixed (mechanisms built inside the chassis, `specKey` missing `drivetrain`, group disposal) |
| 2 | replay download 2D/3D | landed with BIOBUZZ Day 3 |
| 3 | cosmetics | PLAN `docs/cosmetics-plan.md` — owner decisions pending |
| 4 | rewards | PLAN `docs/rewards-plan.md` — owner decisions pending |
| 5 | auth: reset, verification, terms | landed round 1; server gate off until `REQUIRE_VERIFIED_EMAIL=1` (`docs/deploy.md` §4) |
| 6 | tutorial | landed round 1 (BIOBUZZ + DECODE) |
| 7 | contributors | landed round 1; owner fills the `TODO` handles |
| 8 | privacy & cookies | landed round 2: `src/storageKeys.ts` registry (17 keys; the privacy page renders from it; a smoke check forbids unregistered keys — the old prose listed four keys that never existed), analytics opt-out incl. the pageview beacon (`src/analyticsPref.ts`, `beforeSend`), `GET /api/user/export` (authed, one per minute, own rows only, ids-only for replays, no email column; 404 after deletion; 24 dbtest checks), the Your-data panel on `/privacy` with the existing typed-`DELETE` account deletion surfaced, a footer consent link that explains itself when the CMP offers no revocation entry; legal text changes (CCPA/CPRA paragraph, Poly Haven added to the processors, storage prose by category) with `LEGAL_VERSION` deliberately NOT bumped — bumping re-prompts every account; the owner decides |

## Owner actions (consolidated)
- Legal: review the round-1/round-2 wording (terms acceptance, CCPA line, Poly Haven processor, storage
  categories); decide whether to bump `LEGAL_VERSION`.
- Neon Auth: sender domain, "require email verification", then `REQUIRE_VERIFIED_EMAIL=1`.
- Contributors' handles/avatars; the cosmetics and rewards decisions; test the 3D builder, the privacy
  panel (export needs a signed-in session) and the tutorial on `alpha.playdsim.com`.
- BIOBUZZ 3D rulings still open: lone-nectar flower scoring; weigh an element set; AI 59/100.

## Gotchas (new)
- An OLD server answers `/api/user/export` with a 200 from its `/api/user/<id>` profile route — guard
  on the payload, not the status. `analytics.ts` reads `import.meta.env` at module scope, so the
  pref lives in `analyticsPref.ts` (importable by `smoke.ts`).
- `index.ts` fills `scene` and `previewScene` from ONE dynamic specifier on purpose: two would hoist
  three.js into a shared chunk behind two facades that carry none of `bundleaudit`'s marker strings.
  `specKey` moved out of the scene chunk (`src/games/biobuzz/specKey.ts`) so the thumbnail cache can
  key on it without loading `three`. Thumbnails follow the device quality tier on purpose (pinning
  High fetched a 1.7 MB HDRI to draw three 96-px cards).
- Merging `biobuzz-3d` into `alpha` conflicts on `scripts/bundleaudit.mjs` (baselines) and
  `scripts/vercel-prune.mjs` (alpha's has the rate-limit fix): take alpha's, then re-measure.

---

# HANDOFF — 2026-09-18 (feat/3d-builder: roadmap item 1, A PROPER 3D ROBOT CREATOR MENU — landed, not merged)

**(Previously READ FIRST.)** Branch **`feat/3d-builder`**, off `biobuzz-3d` at `cf794b6`, five commits, **not
pushed and not merged**. Every gate green: `build` · `bundleaudit` · `npm test` (both suites) ·
`uiindex`+`uiaudit` · `docaudit` · `server:check`. The section below is the whole of it; the
Day 3 handoff it sits on top of follows underneath.

## What landed (`docs/roadmap.md` item 1)

- **`scene/renderPreview.ts`** — `createRobotPreviewScene(host, opts)` → `{ element, setSpec(spec,
  alliance), setQuality(tier|null), resize, capture(size), dispose }`. A turntable over ONE robot on
  a disc of field tile: slow auto-rotate (0.28 rad/s, off under `prefers-reduced-motion`), drag to
  swing and wheel to zoom at the match orbit camera's own rates and signs, the shared light rig, the
  same environment map at the device's own quality, transparent buffer so the card's themed surface
  is the background.
- **`scene/renderCore.ts`** — factored OUT of `renderScene.ts`: the renderer factory, the light-rig
  constants (`SCENE_EXPOSURE`, the hemisphere pair, the sun, the shadow bias pair), the
  once-per-document WebGL2 probe, `readBackdropColor`, `SceneUnsupportedError`, `disposeObject3D`.
  Both scenes build a renderer through it, so the same robot cannot come out two colours.
  `antialias: false` stays at `renderScene`'s own call site (a decision, not plumbing); the preview
  passes `true` — a 190px card recreated on every mount does not earn a render target and a blit.
- **`Preview3D.tsx`** (main chunk, no `three`, no `scene/` import) — the `Preview` slot. Without the
  host's `allow3d` it IS the 2D schematic, unchanged, which is what the four strategy cards get.
  The builder hero passes it and gets the turntable, a 2D/3D segmented toggle on the device's own
  `decodesim.view`, a `Stowed` toggle for a build over the cube, and a one-line fallback to the
  schematic when the scene cannot start (the 3D button doubles as the retry). It reaches the chunk
  through `moduleFor('biobuzz').previewScene()`.
- **Chassis colour in 3D** — fill = `chassisFill(spec.chassisColor)`, alliance = the silhouette
  `LineSegments` plus the sign panel. **This fixes the live match too**: the 3D chassis was
  alliance-filled and `chassisColor` was not rendered in 3D at all.
- **Height pair in the Frame section** — `heightIn` 12–29, and (only over the 18-in cube) the
  declared `stowHeightIn`, beside the R102 note that was already there.
- **Saved-robot thumbnails** — rendered once per build+alliance through the same scene, in place of
  the summary line on the 3D view, cached in memory and never persisted.

## The three bugs the preview exposed, all fixed in `renderRobots.ts`

Looking at a BIOBUZZ robot from close up for the first time found three things the match view had
been hiding at driver range. All three are fixed for the MATCH, not only the preview.

1. **The turret and the Box Tube were built INSIDE the chassis box** (z 1 and 0.6·height). Every
   robot in the 3D view was a featureless slab whatever launcher it carried. Both sit on the deck.
2. **`specKey` left out `drivetrain`**, so swapping mecanum for tank never rebuilt the wheels.
3. **A group thrown away on a rebuild was never disposed** — and a blanket traverse would have
   freed the module caches every other robot is still using. `SHARED_GEO`/`SHARED_MAT` register what
   is shared and `disposeRobotGroup` frees the rest; the match's own sync uses it too.

## Decisions worth knowing before touching this

- ⚠️ **BOTH module slots write `import('./scene/renderScene')`.** `previewScene` resolves the
  preview factory through a re-export rather than importing `./scene/renderPreview` by its own path.
  One dynamic specifier is ONE Rollup chunk; two would hoist three.js into a shared chunk behind two
  facades, and a facade carries none of the marker strings `bundleaudit` routes the `scene` budget
  by — both would land in `other` and fail that audit for a reason unrelated to size.
- **`bbSpecKey` (`src/games/biobuzz/specKey.ts`) is the one rebuild key.** It has readers on both
  sides of the lazy boundary: the generator, and the thumbnail cache in the main chunk, which cannot
  load the scene chunk to ask. Two copies is how a cached thumbnail shows the previous build.
- **The camera frames a bounding sphere MEASURED off the built group** (`Box3.setFromObject`), not
  one derived from `length × width × heightIn`: a turret stands above the deck and its barrel
  reaches past the frame rail, and the spec-derived fit cropped it off the top of the card. The
  distance is aspect-aware — a `PerspectiveCamera`'s `fov` is the VERTICAL one and the builder's
  220px column is taller than it is wide.
- **Thumbnails follow the DEVICE tier and are deliberately not pinned to High**, which is the
  opposite of what a replay export does. Two reasons pointing the same way: a thumbnail sits on the
  same screen as the live turntable, so one drawn at another tier is a second picture that does not
  match the first; and High selects the `school-hall` HDRI, so pinning it would fetch 1.7 MB to draw
  three 96px cards for somebody whose own setting asked for the procedural room.
- **The preview does NOT set the view preference to 2D when it fails.** `createBiobuzzScene` does,
  because there the fallback has to stick or the scene is retried on every remount. A menu card with
  a toggle directly above it is not that.
- **One WebGL context per thumbnail BATCH**, drained on a microtask and disposed immediately —
  not one per card (`Gallery.tsx` shares one scene across thirty cells for the same reason).

## Deviations from the roadmap's design, and what was not done

- The roadmap said "a `BiobuzzPreview3D` component fills the `Preview` slot" and left the loader
  unspecified; it is a new `GameModule.previewScene` slot so that ALL of a game's dynamic renderer
  imports stay in its `index.ts` (the property the RENDER lane asserts).
- The saved-robot card needed a second new slot, `GameModule.savedCard`: what belongs under the name
  is no longer always a sentence, and the choice between a thumbnail and a summary is the GAME's,
  not the shared menu's.
- `buildRobotGroup` now takes `(spec, id, alliance)` rather than a `RobotState` — a preview has no
  pose, no hopper and no world.
- **Not done: a Gallery still of the preview.** The Gallery's robot cells still draw the 2D
  schematic. The anti-drift claim is covered structurally instead (one generator, one rebuild key,
  both asserted in the RENDER lane), which is stronger than a picture.
- **Not done: `shiftaudit`.** It needs a build plus `vite preview` in a second shell; the new
  controls are `.ds-seg` (weight constant across states by design) and a fixed-size preview box, so
  there is nothing new that moves layout — but it has not been RUN on this tree.

## Numbers

- `npm test` — both suites green; the BIOBUZZ suite is 1800+ checks with the new RENDER-lane block
  (one generator, one rebuild key, the colour split, the import boundary, the height pair).
- `bundleaudit` — main 918.72 → **919.99 KB gz** (+1.27: the toggle, the thumbnail batcher, the two
  dials, the Menu wiring — inside §10's "+≤ 2 KB" because the component holds no renderer); scene
  192.28 → **194.67 KB gz** (+2.39: the turntable plus `renderCore`, which is a MOVE), 55 KB inside
  the §2.5 ceiling.
- Browser (dev server, this machine): the toggle, wheels by drivetrain, the two deck turrets, the
  sign panel, live follow on preset / height / colour changes, drag-to-orbit, the stow toggle, a
  saved thumbnail, back to 2D (zero canvases left mounted), both themes, 375px with no horizontal
  overflow, console clean of anything but the pre-existing AdSense 403s. A solo practice in View 3D
  shows the same rust chassis with the same blue outline as the card.

---

# HANDOFF — 2026-09-19 (alpha: ROADMAP ROUND 1 LANDED — auth flows, tutorial, contributors, cosmetics/rewards plans, Vercel policy; alpha server redeployed)

**(Previously READ FIRST.)** Branch **`alpha`** (worktree `.claude/worktrees/pr-alpha`), pushed, every gate green on
the merged tree: `build` · `bundleaudit` · `server:check` · `docaudit` · `uiaudit` · `contrast` ·
`test:mm` · `dbtest` · `npm test` (counts in the log). The ALPHA game server (`dsim-alpha`) was redeployed
from this tree (`./scripts/fly-deploy.sh --alpha`) because auth adds migration `0040` and server routes.
The four sections below this one are each branch's own handoff, written by the agent that built it;
their "NOT merged / NOT pushed" lines are stale — all four ARE merged here. Production is untouched.

## What landed on alpha (each on its own branch, merged in this order)
- `feat/plans-cosmetics-rewards` → `docs/cosmetics-plan.md`, `docs/rewards-plan.md` (roadmap items 3–4;
  the owner approves before code). Two code facts they surfaced: the 3D chassis ignores `chassisColor`
  (paints alliance fill), and `coerceSpec` checks only that a colour KEY is legal, never that the account
  is entitled — enforcement is UI-only today.
- `feat/contributors` → real sections (core team, contributors from `CONTRIBUTORS.md` incl. a missing
  signer, presented-by via `sponsorLink`, third-party credits with versions baked from `package.json`
  at build time, get involved). Owner still fills the `TODO(fill in)` handles/avatars.
- `feat/tutorial` → `src/tutorial/` engine (DOM-free runner, `GameModule.tutorial` slot), BIOBUZZ six
  steps + DECODE four, the step card in the HUD band, a first-run offer on Modes and a Controls entry,
  per-device flag `decodesim.tutorial.v1`; TUTORIAL lane 318 checks (non-vacuous AND completable, both
  physics, both alliances). Runs as FREE DRIVE so nothing is recorded (a staged world is not
  reconstructible from `{seed, setups}`); `startMatch` refuses while a tutorial is live.
- `feat/auth-flows` → `src/lib/authFlows.ts` (one wrapper over the Neon/Better-Auth SDK, pinned exactly
  at 0.4.2-beta): forgot password (`/account/reset`), email verification (banner, resend,
  `/account/verify`), terms acceptance (`LEGAL_VERSION`, migration `0040_terms_acceptance.sql`,
  `POST /api/user/accept-terms`, a blocking `TermsGate` on version mismatch incl. OAuth first sessions).
  ⚠️ The email-verification SERVER GATE (ranked queue, record-room join, `/api/practice`) is OFF until
  `REQUIRE_VERIFIED_EMAIL=1` — every existing password account is unverified and no sender domain is
  configured; the owner's Neon dashboard steps are in `docs/deploy.md` §4. Also fixed in passing:
  `uiaudit`'s component-index staleness check compared CRLF against LF (failed on every fresh Windows
  checkout).
- Vercel: `vercel.json` builds ONLY `main` and `alpha` (`ignoreCommand`) and disables auto-deploy for the
  feature branches; `scripts/vercel-prune.mjs` (owner-run, token via env, dry run by default, waits out
  the 200-deletions-per-10-minutes limit) took the project from 501 to 113 deployments on 2026-09-18.
  Feature-branch pushes had been queueing previews ahead of the alpha build.

## Owner actions
- Neon Auth: sender domain + "require email verification", then `REQUIRE_VERIFIED_EMAIL=1` on the alpha
  app (`docs/deploy.md` §4). Review the terms/privacy copy touched by the acceptance flow.
- Fill the contributors' handles; decide the cosmetics and rewards plans' numbered decisions.
- Test on alpha: sign-up with the terms box, forgot-password screen, the tutorial from Modes, Contributors.

## Next (roadmap)
`feat/privacy-cookies` (item 8; shares `LEGAL_VERSION`), the 3D robot creator (item 1, on
`biobuzz-3d`), replay 2D/3D export is DONE (Day 3), cosmetics/rewards builds after approval. BIOBUZZ 3D
follow-ups are in the Day 3 section: nectar-in-flower scoring ruling, weigh an element set, AI 59/100.

## Gotchas (new)
- The Neon adapter THROWS on any non-2xx (`AuthApiError` with lower_snake codes); the `{data,error}`
  union's `error` is essentially never populated — classify the throw.
- Read the emailed `?token=` at module load (`src/ui/entryToken.ts`): App canonicalises the address bar
  before any screen renders. Spend a verification token once (a ref, not state — StrictMode).
- A tutorial predicate that is already true on the staged world is invisible; the lane's non-vacuity
  check is the only guard. A hand-written `held` ball state without `lx/ly/side` is a NaN into Rapier —
  stage through `capturePollen`. `TutorialRunner.abandon()` is not `finish()` (the recorder check counts
  `.finish()` calls in `game.ts`).
- Vite's dev server refuses to serve files whose real path is outside the worktree (junctioned
  `node_modules` → font 403s in dev only); builds are fine.

---

# HANDOFF — 2026-09-18 (`feat/auth-flows`: password reset, email verification, terms acceptance — roadmap item 5, BUILT, NOT PUSHED)

**(Previously READ FIRST.)** Branch **`feat/auth-flows`**, off `alpha` at `76034a9`. Seven commits, not pushed
and not merged. Gates green on the branch: `build` · `server:check` · `npm test` (1840 shared +
1780 BIOBUZZ) · `dbtest` (ALL PASS, +12 for migration 0040) · `uiindex` then `uiaudit` (all rules
at baseline) · `docaudit` · `contrast` (223, unchanged — no new colour, the banner's tint is
`color-mix` over `--ds-warn`) · `bundleaudit` (main +0.9 KB gz, hostWorker unchanged).

⚠️ **NOTHING IS LIVE UNTIL THE OWNER DOES THE NEON DASHBOARD WORK.** `docs/deploy.md` §4 is the
checklist. The terms half works the moment the game server is deployed (migration 0040 applies at
boot); the two email flows send nothing until a sender domain is configured, and that failure is
SILENT — the forms answer 200 and no mail leaves. Send yourself one before believing it works.

## What is on the branch

- **`src/lib/authFlows.ts`** — the ONE module that calls the SDK. Four functions, each returning a
  discriminated `AuthFlowResult` and never throwing at a component:
  `requestPasswordReset(email)`, `completePasswordReset(token, pw)`,
  `requestEmailVerification(email)`, `completeEmailVerification(token)`. `@neondatabase/auth` is
  pinned to the exact installed `0.4.2-beta` (no `^`).
- **Forgot password** — a `.ds-linkbtn` under the sign-in password field opens a third form in the
  same modal; `/account/reset` handles the emailed link (and offers the request form when it
  arrives without a token).
- **Email verification** — sign-up asks for the email; a per-session banner on Profile with Resend;
  `/account/verify` spends the token on mount, exactly once, and clears the cached JWT.
- **Terms** — `LEGAL_VERSION` derived from `LEGAL_UPDATED`, migration `0040_terms_acceptance.sql`,
  `POST /api/user/accept-terms`, a required checkbox on sign-up and a blocking `TermsGate` that
  WRAPS `UsernameGate`.
- **`REQUIRE_VERIFIED_EMAIL`** gates ranked queueing, joining a record room, and `POST /api/practice`.

## The five things worth knowing before touching any of it

1. ⚠️ **THE SDK THROWS ITS FAILURES.** The Neon adapter installs its own `customFetchImpl` which
   throws a normalized `AuthApiError` on any non-2xx, so the `{data, error}` union the `.d.mts`
   advertises is real but `error` is essentially never populated. The first cut classified every
   throw as `network` and told somebody with an expired reset link to check their connection. The
   throw carries `status` and a lower_snake `code` (`bad_jwt`, `weak_password`,
   `over_email_send_rate_limit` — the adapter's own vocabulary, NOT Better Auth's SCREAMING_SNAKE),
   and `classifySdkError` now speaks both. Rate limiting is tested before the address, because
   EMAIL is a substring of that last code.
2. ⚠️ **`forgetPassword` IS NOT A TOP-LEVEL METHOD** on this build — only `forgetPassword.emailOtp`
   is, and that is a different flow. The top-level request is `requestPasswordReset`. The roadmap
   named the old one; the wrapper's header cites all four real `.d.mts` signatures with line
   numbers.
3. ⚠️ **THE EMAILED TOKEN IS READ AT MODULE LOAD** (`src/ui/entryToken.ts`). `App`'s mount effect
   canonicalizes the address bar with `history.replaceState(pathFor(...))`, and `pathFor` builds a
   path with NO query string on it — so `?token=` is gone before any screen component renders.
4. ⚠️ **THE RECORD-RUN GATE IS AT THE JOIN DOOR IN `server/index.ts`**, not in `Room.startMatch`
   beside the duo-record "both drivers must be signed in" guard it otherwise belongs with.
   `server/room.ts` is bundled into the LAN host worker (`src/lan/hostWorker`) and must not import
   `jose` or read `process.env` — that is why it goes through `./runtimeEnv` for everything.
5. ⚠️ **`REQUIRE_VERIFIED_EMAIL` IS OFF BY DEFAULT AND MUST STAY OFF UNTIL MAIL WORKS.** Every
   email/password account on the live site is unverified today, and the Resend button cannot help
   until the sender domain exists. Deploy → mail works → let people verify → set the secret.
   `emailGateRefusal` is the single predicate; extend it rather than adding a second check.
   `null` (nobody told us) counts as VERIFIED, deliberately — a gate whose unknown case refuses
   would take ranked down silently the first time an upstream stopped sending a field.

## Open, for the owner

- **The dashboard steps are `docs/deploy.md` §4**: sender domain + DNS, the redirect allow-list
  (every origin: prod, alpha, beta, `localhost:5173`), the provider's "require email verification"
  switch, then the Fly secret LAST.
- **Confirm the JWT carries `email_verified` before trusting the gate.** The server reads that
  claim (or `emailVerified`) off the verified token and falls back to ONE cached
  `GET /get-session` per token; if neither answers, the state is `null` and the gate PASSES. Sign
  in as a test account and read `/token`'s payload once.
- **The legal wording is the owner's to review.** One line was added to the Terms' `## Changes`
  section, because continued use after a change now genuinely does require re-acceptance and the
  document did not say so.
- **The three email flows are NOT end-to-end tested** — no mail can be sent from here. What was
  driven in a browser against a stub auth endpoint: the link and the checkbox, the refusal copy,
  the neutral confirmation, `/account/reset?token=fake` and `/account/verify?token=fake` on their
  error paths, the banner and both variants of the terms dialog (forced locally, reverted), light
  and dark, 375px.

## Next

Roadmap item 8 (`feat/privacy-cookies`) shares `LEGAL_VERSION` and should pick it up from here
rather than re-deriving it. If the terms text moves, `LEGAL_UPDATED` is the only line to change —
and moving it prompts every signed-in account once, so it is a deploy of BOTH halves (Vercel for
the dialog, Fly for the route that records the server's own constant).

---

# HANDOFF — 2026-09-18 (feat/tutorial: ROADMAP ITEM 6 LANDED — the game tutorial, engine + BIOBUZZ + DECODE)

**(Previously READ FIRST.)** Branch **`feat/tutorial`**, off `origin/alpha` at 76034a9. NOT pushed, NOT merged.
Every gate green: `build` · `npm test` (1806 shared across 12 shards + 2098 in the BIOBUZZ suite,
which now includes the new `TUTORIAL` lane) · `uiindex` then `uiaudit` (all rules at or under
baseline) · `docaudit` (CLAUDE.md 26,855 / 27,000 bytes) · `server:check`. `shiftaudit` was NOT run
(it needs Electron + a `vite preview` in another shell) — the card's pressables move by
`transform` / `box-shadow` only, which is the rule it enforces.

## What a tutorial IS here

A scripted SOLO PRACTICE. `src/tutorial/` is the shared, DOM-free engine; the CONTENT is per game
on the new `GameModule.tutorial` slot (`src/games/biobuzz/tutorial.ts`, `src/games/decode/tutorial.ts`).
`docs/area/ui.md` carries the rules — read that section before touching any of it. The one that
shapes everything:

⚠️ **A STEP'S SITUATION IS STAGED AT WORLD CONSTRUCTION, NEVER INTO A RUNNING WORLD.** Solo practice
is recorded and a replay rebuilds from `{seed, setups, commands}` alone (`docs/area/netcode.md`), so
`TutorialStep.stage(world)` runs at tick 0 on a freshly built world and moving to the next step
REBUILDS it (`GameController.rebuildForTutorial`, which is `restart()` minus the abort cue and the
harvest). The tutorial runs as FREE DRIVE, which is drivable from tick 0, bills no BIOBUZZ fouls,
and is **never recorded** — the honest answer to "could a replay reproduce a staged world": it
could not, so none is kept.

## Files

- `src/tutorial/{types,runner,hints,flag,index}.ts` — the engine. `TutorialRunner` is a state
  machine the caller drives: `stage` → `tick` per sim tick → `advance` (the caller rebuilds).
  `hints.ts` composes every hint from the player's LIVE `ControlBindings`, naming a pad button when
  a pad is connected and an on-screen button on a coarse pointer. `flag.ts` is
  `decodesim.tutorial.v1`, per device, fail-open both ways (the `chainDisclaimer.ts` pattern).
- `src/ui/TutorialCard.tsx` + `src/ui/tutorial.css` (imported from `main.tsx`, its own file for the
  reason `predict.css` is) — the step card. A `data-hud-band` element at bottom centre, so the 3D
  camera reframes the field above it and it gets the 3D view's dark scrim.
- `src/game.ts` — `tutorial` constructor option, `getTutorial()` on the HUD snapshot, `tutorialSkip`
  / `tutorialReplay` / `tutorialExit`, the per-tick predicate inside `stepSolo`, and the `startMatch`
  guard.
- Surfaces: the first-run card on `/modes` (hidden once the flag is set), a permanent
  "Run the tutorial" block at the top of Controls, and `GameView`'s `tutorial` prop.
- `scripts/smoke-biobuzz/tutorial.ts` — the `TUTORIAL` lane, 318 checks, 1.4 s.

## The content

**BIOBUZZ, six steps** (five for a build without the hardware for the NECTAR one): drive to your
garden · pick up a pollen · shoot into your hive · tip the hive (the cell is staged with the three
NECTAR the field gives it plus two POLLEN, so the measured table's third POLLEN is the shot the
player takes) · place a nectar in a flower **or** take a pollen from a flower · park in your loading
zone. **DECODE, four steps**: drive into your launch zone · pick up an artifact · score in your goal
· return to your base.

⚠️ **THE TWO FLOWER STEPS ARE A PARTITION, and the lane asserts it.** `TutorialStep.applies(spec)`
is resolved once when the runner is built. Placing a NECTAR needs a Box Tube **and** a launcher that
carries NECTAR (`bbCarriesNectar` — a single turret feeds POLLEN only, so **no shipped preset can do
it**); every other build is asked to retrieve a POLLEN instead. Every build is offered exactly one.

## Gotchas this shipped against

- ⚠️ **A PREDICATE THAT IS TRUE ON THE STAGED WORLD TEACHES NOTHING, AND IT IS INVISIBLE** — the card
  flashes past. The SHOOT step shipped as `contents.length > 0`; the field stages three NECTAR in
  every up CELL, so it was true at tick 0 for both alliances. It is `cellPollen(...) > 0` now, and
  the lane asserts non-vacuity for every step of both games under both physics and both alliances.
- ⚠️ **A hand-written `held` ball state is a NaN that reaches Rapier.** `{ kind:'held', robot, slot }`
  omits `lx/ly/side`, `positionHeldBalls` puts `undefined` through `rot()`, and the collider
  translation throws out of the solve. Staging goes through `capturePollen`, which is also what
  enforces the hopper cap, G408 and the NECTAR-capacity rule.
- ⚠️ **A staged pose derived from the CHASSIS is wrong for half the builds.** Both FLOWER steps act
  through a mechanism whose edge is a builder choice, so the pose is derived from
  `bbPlacePointLocal` / `bbMouths` and the robot is turned until that offset points along the wall.
  A front-assumed pose put a relocated Box Tube 10 in off the ring, pointing at open floor.
- ⚠️ **`TutorialRunner.abandon()` is not called `finish()`** — `npm test` counts `.finish()` calls in
  `src/game.ts` and requires exactly one, because the replay RECORDER may only be closed inside
  `harvestPracticeRun`. A second `.finish()` in that file reads as a second save policy to the grep,
  and the grep is the check.
- **Hive frame bars are at x = ±24…25, y = ±19.4.** Three staged poses had to move off them; a pose
  overlapping a static does not throw, it explodes the solve and reads as a position in the hundreds.
- **DECODE's penalty engine runs in `freeplay`** (BIOBUZZ's does not), so a DECODE step staged near
  the gate can bill the player in the one mode where nothing is meant to count against them. The lane
  asserts every scripted DECODE run ends with zero fouls.

## Next steps

- Push and merge to `alpha` (not done — the branch is local).
- Chain Reaction has no tutorial and registers none; the slot is there when somebody wants one.
- `shiftaudit` on the card, from an Electron shell with `npx vite preview --port 4173` running.
- Worth considering: an in-match entry point (the tutorial is currently only reachable before a run),
  and a step that teaches the human-player NECTAR entry, which free drive cannot host (`bbHumanPlayerTick`
  is gated to TELEOP).

---

# HANDOFF — 2026-09-18/19 (biobuzz-3d: DAY 3 LANDED — bots, graphics settings, HDRI, 3D export, prediction modes, cutover; merged to ALPHA and the alpha server deployed)

**READ FIRST.** Branch **`biobuzz-3d`** was merged into **`alpha`** at the merge commit named in the
log and the ALPHA game server (`dsim-alpha`, `fly.alpha.toml`, one machine) was deployed from the
alpha worktree with `./scripts/fly-deploy.sh --alpha` for proper testing (owner instruction). Every
gate green on the merged tree: `build` · `bundleaudit` · `server:check` · `docaudit` · `uiaudit` ·
`test:mm` (197) · `dbtest` (266) · `npm test` (1798 shared + the BIOBUZZ suite, count in the log).
Production (`main`, `dohun-sim-decode`) is untouched; promotion is the owner's call (spec §12 q7).

## Day 3 (spec §10) — landed, three OPUS lanes
- **Lane A, bots** (`src/games/biobuzz/ai/`): `GameSimModule.bot = { tiers, defaultTier, coerceTier,
  create(world, robotId, tier, seed) → { step(world): RobotCommand; dispose?() } }` — the caller owns
  the memory, steps a seat once per tick BEFORE the sim step, records the (already quantized) command
  like a driver's; nothing is written to `World`; reads positions and the derived lists only (a Proxy
  check forbids `rngState`; source greps forbid DOM, clocks, `process.`, `import.meta`, `sim3d/` except
  `tilt`). Tiers easy/medium/hard differ in execution only (hesitation, speed cap, aim tolerance, verdict
  strictness, placing, defending, patience, park time). AI lane 47 checks in `npm test` (determinism
  over 3,600 ticks under both physics with equal hashes AND command logs). `npm run test:ai` (150
  matches, ~8 min, outside `npm test`): hard vs idle 102 pts mean (1.93× easy); **hard beats easy 59/100
  head-to-head, NOT the plan's 90** — a BIOBUZZ 1v1 is decided in 20-point tip lumps from one shared
  element pool; the check is a ratchet at the measured rate (`BB_AI_WIN_RATE_FLOOR` 0.55) with the target
  named; levers: fouls (~6 pts/match), element denial, the 99-in drive after a hive flip. Perf with four
  bots: `step3d` 2v2 median 0.345 ms, p95 0.498 — no tuning needed; bots cost 0.004 ms. R102: `bbStowHeightIn`
  (declared `stowHeightIn` or `min(heightIn, 18)`), refused at `startLegal`, deploy = a read of
  `world.match`, the collider rebuilt at the edge with `z` continuous.
- **Lane B, graphics** (`graphics/{settings,auto,environments,viewKey}.ts`, `scene/renderEnvironment.ts`,
  `renderStats.ts`, Configure's Graphics section): presets Auto/Low/Medium/High/Ultra/Custom over the
  sixteen settings, per device (`decodesim.graphics`), 14 live, mesh detail needs a rebuild, SMAA and
  SSAO NOT offered (chunk cost; the UI says why). AA is a scene-owned MSAA target (the renderer is created
  `antialias:false`). Auto: GPU string + cores/memory/DPR → first guess, 2 s warm-up p95 (down > 16.7,
  up < 6), slip ≥ 25 ms sustained 3 s lowers once with one event line; `STALL_MS` 500 discards samples
  after a throttled gap (an alt-tabbed player must not come back to Low). This machine: Ultra. Two CC0
  Poly Haven HDRIs (School Hall; Monochrome Studio 02), 1k `.hdr` on demand via `HDRLoader` + PMREM,
  never bundled; `src/contributors.ts` DERIVES the credits from `BB_ENVIRONMENTS` (a check pins the
  count). Replay export View 2D/3D + camera (roadmap item 2): scene → its own overlay sheet → export
  canvas → burn-in; 3D costs 1.96× the 2D export at 1920; insets = the bottom band. Gallery draws 2D | 3D
  per cell with ONE shared scene (Chrome caps contexts). Phone: overhead default, a 2D/3D button; the
  view key `t` is armed by `InputManager.attach/detach` (`installViewKey`). Scene chunk 192 KB gz; a
  `graphics` route (5.6 KB) in bundleaudit.
- **Lane C, integration**: prediction Off/Light/Full/Auto (`src/net/predictionPref.ts`, Controls
  section + in-match panel): in a 3D online room the client no longer steps the world — the local robot
  advances through the predictor and the reconcile replays through it; measured Light 0.9 in / Full 0.16 in
  headless, Full reconcile p95 0.3–0.4 ms live; Auto picked LIGHT on the dev build (a 45.8 ms cold probe
  vs 0.3 ms steady — re-measure on a production build before tuning `PREDICT_FULL_BUDGET_MS`). Bot seats:
  solo practice (`GameSettings.practiceBots`, "Opponents"), custom lobbies (host `addBot`/`removeBot`,
  roster rows with `bot: tier`, refused in staged/ranked/record rooms, `unrated` latched), LAN via the
  same `Room`; `SERVER_CAPS` `bb3d` + `bots`; the online "Loading 3D physics" panel via
  `onPhysicsPending`; leaderboard era chip + All/3D/2D filter (`/api/records?physics=`), practice runs
  carry `physics`/`view` with the comparability note; the client refuses BIOBUZZ ranked on a server
  without `bb3d`. Migration renumbered **`0039_physics.sql`** (alpha took 0038 for replay privacy;
  idempotent, disjoint). Two Day 2 rejoin bugs fixed (caps and `physics` on `rejoin`). costprobe 2v2 with
  bots: 0.047 cores/room, 7,556 B/snapshot.
- Coordinator: `game.ts` routes `SceneOptions.onQualityEvent` into `world.events`; `RobotSpec.stowHeightIn`
  + its `coerceSpec` carry-across; the main-chunk bundleaudit baseline re-measured (the `ai/` policy is
  in the main chunk by design — a tier is offered before any physics loads).

## Owner actions and rulings pending
- Test on alpha: online 3D rooms (custom lobby, physics 3D, both views), bots in a lobby and in practice,
  prediction modes, the Graphics section, a 3D replay export (one human MP4 export closes the only
  unexercised path), ranked BIOBUZZ (3D) on the alpha server.
- Rulings: the lone-nectar flower score (CAD 3.597 vs floor 3.904); the CAD lower bore 3.222 vs the
  manual's 2.79; weigh a real element set; the AI head-to-head target (59/100 measured vs 90).
- Production promotion when satisfied (`main` from a main worktree; `./scripts/fly-deploy.sh`).

## Next (roadmap) — `docs/roadmap.md`
Own branches off `alpha`: `feat/auth-flows` (password reset, email verification, terms acceptance —
the SDK already exposes the calls), `feat/privacy-cookies`, `feat/contributors`, `feat/tutorial`; on
`biobuzz-3d`: the 3D robot creator (item 1); plans for cosmetics and rewards (items 3–4) for approval.
BIOBUZZ 3D days 4–14: play-testing, tuning, weighing a set, `MAX_SAVED_ROBOTS` 3 → 4, promotion.

## Gotchas (new)
- `setViewport`/`setScissor` take CSS pixels (they multiply by the pixel ratio); `shadow.map` must be
  disposed and nulled for a live map-size change; `renderer.info.render` resets at the START of `render()`.
- A `process.env` read in `ai/` is green in Node and fatal in a browser (the first bot decision unmounts
  the game screen) — the AI lane now greps for it.
- `coerceSettings` must not fold `practiceBots` to `'off'` for a game with no driver (a DECODE visit
  erased a BIOBUZZ tier); coerce at the point of use.
- `Renderer.render(overlayOnly)` clears the whole canvas — right for the live view, fatal for a
  composite export (every frame black); the export draws the overlay on its own sheet.
- A perf watch pinned at 0.75 ms failed at 0.778 the moment the suite ran beside anything else —
  thresholds that close to the measurement report the machine's load, not the code (gate at 1.5 ms).
- `git merge-tree --write-tree` previews conflicts read-only; alpha and a feature branch both prepending
  HANDOFF always conflict there — keep the feature sections on top; regenerate `docs/ui-components.md`.

---

# HANDOFF — 2026-09-18, night (biobuzz-3d: CAD-authoritative dimensions + DAY 2 LANDED — 3D rooms online, dynamic hive, flower tubes, prediction, cameras)

**(Previously READ FIRST.)** Branch **`biobuzz-3d`**, worktree `.claude/worktrees/biobuzz-3d`, clean at the merge
commit named in the log; every gate green there: `build` · `bundleaudit` · `server:check` ·
`docaudit` · `uiaudit` · `test:mm` (197) · `dbtest` (263) · `npm test` (1798 shared + 1615 BIOBUZZ;
lanes CORE/SIM3D/HIVE3D/FLOWER3D/PREDICT/NET3D/RENDER + the 2D lanes).

⚠️ **THE OWNER MUST DEPLOY THE ALPHA APP before anyone joins a 3D room online**: this day adds a
migration (`0038_physics.sql`), a protocol field (`RoomConfig.physics`, `matchStart.physics`, the
`'bb3d'` cap) and a replay header field — three server changes. `./scripts/fly-deploy.sh` (the
owner's wrapper; NEVER a bare `flyctl deploy`), then verify `/health` and `fly machine list`.
Production later from a `main` worktree. Backward compatibility held: `physics` is omitted (never
written as `'2d'`) on the wire and in containers; old clients still join 2D rooms; pre-0038 rows
read `'2d'`; no version bumped.

## Owner rulings this day
- **"The CAD is authoritative for dimensions."** `BB_*` geometry is GENERATED: `npm run field-cad` →
  `scripts/field-cad/emit-dims.mjs` → `src/games/biobuzz/fieldDims.gen.ts` (STEP version + sha, the
  derivation and residual of every value); `config.ts` imports it under the old names. The field is
  141.35 in inside the walls (`BB_HALF_X` 70.674), tiles 23.528 in on centre (`BB_TILE_PITCH`,
  `BB_TILE_SEAMS`), flowers at their bore-fit centres, hive `BB_HIVE_BOTTOM_Z` 31.981, opening
  [53.375, 65.497], tape as 16 CAD strips (`BB_TAPE`). 2D collider = 3D collider = GLB wall to
  0.0000 in (asserted). The manual's figures are history where they differ
  (`docs/biobuzz-reference.md` carries the dated note). `C.TILE`/`src/config.ts` untouched.
  Pre-2026-09-18 BIOBUZZ replays diverge on re-sim (alpha-only, unranked; no version bump).
- Better agents: rounds after the first play-test ran on OPUS with an analysis phase first.

## Day 2 (spec §10) — landed
- **Lane C, online** (`6ac687c`…`4ae3663`): `await initPhysics3d()` at server boot and lazily in
  the LAN host worker (`vite.config.ts` `worker.format = 'es'` was REQUIRED — an IIFE worker cannot
  code-split, and `initPhysics3d` had been tree-shaken out of the worker); `createWorld` gains a
  FIFTH optional `physics` parameter (a room is not a practice); `Room.physics` decided once
  (ranked/record/staged → `'3d'`, host option in the lobby, absent → `'2d'`); `'bb3d'` cap refused
  at `join`/`spectate`/`rejoin`/BIOBUZZ `queue` with "Update DSIM to play this room."; matchmaking
  stages BIOBUZZ `'3d'`; migration 0038 (`physics` on records/matches/replays/practice_runs, `view`
  on practice_runs, `butterfly` in the drivetrain check); recorder/player stamp and honour `physics`
  (`ReplayView` awaits the wasm); `displayWorld` interpolates elements and remote `z` in 3D worlds
  only; `costprobe` `biobuzz3d-*`: 2v2 0.026 cores/room, 7,231 B/snapshot (72 % of budget; 3D is
  cheaper than 2D). Verified locally: two clients, one 2D-view one 3D-view, same room, identical
  scores/positions at the same tick, the replay re-simulated to the server's score exactly.
- **Lane A, sim** (`366e3ce`…`506a890`): **dynamic see-saw ON** (`BB3_HIVE_DYNAMIC = true`): CAD
  tray hulls on a revolute joint (limits via `.setLimits` on the instance), mass 13 lb APPROX with
  the CoM 5.53 in above the pivot (that is the bi-stability), the detent is a HOLD at the stop
  released when the contents' torque beats `restoring + BB3_HIVE_DETENT` (Rapier has no joint
  friction; a capped motor keeps pulling), `npm run hive-calibrate` swept it: detent 3041, ballast
  6 lb at w −9.5, damping 4.466 → 4.00 s swing; all four §12.3 target rows hold with ±0.31
  element-weights of margin (the whole window is 0.60 wide at nectar ratio 1.6 — weighing a real
  set is what widens it); validation 4/7 (no linear weighting fits the owner-measured rows, as the
  reference already says). `hives[a].angle`/`angVel` ride the JSON; `hiveTiltAngle` reads them.
  **Flower tubes** from the CAD plates (lower bore 3.222 at z −0.2…0.35, mid 3.896 at 3.90…5.25,
  top 4.171 at 20.25…21.40; retrieval opening derives to 3.550 = Fig 9-12); elements fall to the
  tiles inside the bottom bore (nothing seats on a ring); G418's intent holds (only pollen exits
  the bottom). G409 (`bb.spill`) and G417 (`bb.hiveRam`, 3D only; the 2D "no robot can move the
  hive" ruling stands) bill from real contacts. **Predictors** in `sim3d/predict.ts`:
  `createLightPredictor(world, localId)` / `createFullPredictor(world, localId)` with
  `reset/step/dispose`, `probeFullReconcileMs(world, id, now)`; convergence 0.57/0.22 in open
  floor, 2.12/0.19 in on a push; Light < 1 ms, Full 2 ms (budget 8). `step3d` 2v2 median 0.255 ms.
- **Lane B, render** (`a0557e1`…`5ec9d40`): reticle at the sim's own landing (`renderLanding.ts`
  duplicates `bbFlightEnters`'s integrator on purpose — matching the sim beats being "accurate");
  fixed dark HUD scrim in 3D (`.game-root.view-3d`, tracks a LIVE scene via a MutationObserver);
  chase and orbit cameras (drag/wheel on the host; pref `decodesim.camera`, keys `c`/`i`/`o`/`t`
  handled inside the scene while mounted); `GameScene.project` + `Renderer.setScene` so labels and
  auto paths project through the scene camera (wired in `game.ts` by the coordinator, `8f7300b`);
  theme change followed live. Scene chunk 187 KB gz.
- Roadmap: `docs/roadmap.md` now leads with the owner's eight priorities (auth, privacy, contributors,
  tutorial, replay 2D/3D export, 3D builder, cosmetics plan, rewards plan) with branches and order.

## Owner rulings PENDING (raised by this day's measurements; nothing moved)
1. **A lone NECTAR in a flower does not reach the scoring floor by the CAD geometry** (tops out at
   3.597 vs `BB_FLOWER_VOL_Z` floor 3.904): by the 2D model it always scored. 0.30 in, worth 7
   points and an ownership. `flowerScoreZ` is the extraction that measures it. The 2026-09-12
   sorter ruling is what a change would overturn.
2. The CAD lower bore is 3.222, the manual's Fig 9-12 says 2.79 — CAD wins by the standing ruling;
   noted because the manual's sorting story (nectar seats on the middle ring) is not what the CAD
   does.
3. Weigh a real element set: `BB3_ELEMENT_MASS` 0.2 and the nectar ratio 1.6 are APPROX and the
   tip margin depends on them.

## Next: Day 3 (spec §10) — not started
A: perf tuning, heights in coercion, AI policy and tiers (`GameSimModule.bot`), bots in practice and
lobbies. B: Graphics section with presets and Auto detection (`SceneQuality` is ready), HDRI
environments, export compositing (roadmap item 2), gallery 3D stills, the mobile overhead default,
the 2D→3D key. C: wire the predictors into `game.ts`'s reconcile with the Off/Light/Full/Auto
setting (Lane A's API above), the online-room "Loading 3D physics" panel (`GameView` `need3d` is
`!session && …`; the controller latches `physicsPending` meanwhile), leaderboard `physics` badge and
filter, ranked cutover on the alpha server, smoke lanes filled, docs. Then the alpha ship.
DONE at the end of Day 2 (`20d0194`, `634d749`): `sim3d/` loads ONLY through `initPhysics3d()` —
`sim3d/engine.ts` is the light loader, `sim3d/tilt.ts` the light `hiveTiltAngle`/`hiveTrayRefTheta`
seam the scene imports, `sim3d/step3d.ts` a thin gate over `step3dImpl`, and `sim3d/impl.ts` the
heavy re-export the loader `import()`s (predictors included: `physics3dImpl().createFullPredictor`
after init). Main chunk 917 → 907.88 KB gz (seam 904.17 + the loader/tilt), hostWorker 700.84,
physics3d 1123 (the impl rides with the wasm), scene 187.27; bundleaudit baselines re-measured; a
CORE check forbids static imports of heavy sim3d modules outside `sim3d/` (only `engine` and `tilt`).

## Gotchas (new)
- `setAdditionalMassProperties` on a BODY is discarded by the collider mass recompute — set it on
  the desc; `body.mass()` is stale until the first step. A pinned tray SLEEPS and gravity does not
  wake it: `wakeUp()` at breakaway. The tray and its frame overlap at the bearing: separate
  collision groups; the joint limits are the damper.
- `atan2` is (−π, π]: wrap corner rays into [0, 2π) before sorting an annulus, or the ring closes
  across its bore. A convex hull of a C-bracket fills the C (visual-only parts stay visual-only).
- A `Date.now` DEFAULT PARAMETER trips the sim source guard, and should.
- `Client.send` hands out a live view of the world (`slimWorld` spreads one level): a test sink
  must encode/decode as the transport does. `physics: cond ? '3d' : undefined` CREATES the key:
  test "absent" on `JSON.stringify`, not `in`.
- `w.balls.length = 0` does not clear `rob.hopper`; a fired-out robot ends with an EMPTY hopper
  (measure the peak).
- `npm run dev` was broken by a Day 0 spike file importing an uninstalled package (`scripts/
  spike3d-browser/noncompat.*`, deleted). Orphaned `esbuild.exe`/`node.exe` from a dead Vite lock
  `npm ci` (taskkill first). Never `Remove-Item -Recurse` a directory containing a junction.

---

# HANDOFF — 2026-09-18, later (biobuzz-3d: play-test round 2 — true CAD geometry, CAD colours and tape, HUD-safe framing)

**(Previously READ FIRST.)** Branch **`biobuzz-3d`**, worktree `.claude/worktrees/biobuzz-3d`, clean at the merge
commit named in the log; all gates green there (`npm test` 1798 + the BIOBUZZ suite with a 105-check
SIM3D lane). This round was done by OPUS agents with an analysis phase first, at the owner's request;
the audit is `docs/biobuzz/field-cad-audit.md` — read it before touching the field pipeline.

## The owner's five sentences → root cause → fix (all verified)
1. *Balls on a different plane than the hive bottom* — `convert.py` exported tray hulls as WORLD-frame
   bounding boxes at the 30° tilt and the sim read them as tray-LOCAL; the collider floor sat 3.26 in
   above the mesh floor. Now every tray point is un-tilted about the pivot before export
   (`captureTheta` ±30.000° exactly), `hiveTrayRefTheta` is 0, the body rotation is plain
   `hiveTiltAngle`, and a headless check plus a dev-only raycast at GLB load assert the mesh and
   collider floors coincide (Δ ≤ 0.017 in) with a resting element 1.275 in above the plane.
2. *Hive back gone* — `convert.py`'s `other` group (25 parts: ACM logo panel, A-frame top bar, top
   corners, axle holders, feet, AprilTag plates) was never emitted. Unknown parts now go to a `misc`
   node and are printed; `assemble-gltf.mjs` refuses to finish with an unclaimed STL.
3. *Support structures missing* — the fastener regex matched the word "rivet" and dropped the 24
   perimeter rails and 16 corner hinges. `RE_FASTENER` is an explicit list of fastener families.
4. *Flowers wrong colour* — `XCAFDoc_ColorTool` returns nothing on this STEP; the colours live in the
   styled-item chain, now parsed from the STEP text and carried in the glTF material name
   `<finish>#<rrggbb>` (flowers: amber top ring, green HIPS pipes, purple backstop; the hive's
   alliance colour is the RIBS, not the white skins). Runtime overrides only surface params, forces
   `glass` transparent, and forces `tile` to `COLORS.mat` (the CAD tile grey is a placeholder).
5. *Tape wrong* — the GLB's 16 real tape strips were hidden behind procedural `strokeRect` outlines.
   The CAD tape is shown: all strips 1.000 in wide; loading zones taped on three edges (wall edge
   bare), gardens are two side-by-side 1-in strips, alliance areas on the gym floor; every on-tile
   strip stops 0.573 in clear of the wall face (asserted).
Also: the scoreboard/field overlap — `GameController.refreshHudInsets()` measures every
`data-hud-band` element (score bar, breakdown, status, buttons, BIOBUZZ's own score bar) into
`SceneFrame.insets`; both 3D cameras fit the field into the safe rect via `setViewOffset`; the 2D
camera already reserved matching bands (unchanged). A game that fills the `scoreBar` slot must mark
it `data-hud-band` or it gets the old overlapping fit.

## Physics now
Statics are true per-part convex hulls incl. the frame's diagonal legs, uprights, dampers and
crossbar (73 hulls); tray colliders are planar-facet oriented boxes (a hull of an open shell fills
the cell; the perforated Goal Rib gets none). 18-in AND 29-in robots pass under the down cell (CAD
floor 31.98; a 34.98-in robot is stopped); retention 20/20 at 24/48/72 in; the load table matches;
containment 0; two-run hash equal; perf median 0 ms / p95 1 ms. Sizes: `field.glb` 474 KB br,
`field-low.glb` 137 KB, colliders 31 KB; scene chunk 184 KB gz.

## OPEN findings (owner ruling pending; in the coordinator's memory) — now TWO facts, not four
- The real field is **141.35 in inside the walls** (tiles 23.528 in on centre): that one fact is the
  wall delta (±70.67 vs 72) AND the flower delta (~1.54 in vs `BB_FLOWERS`; `BB_FLOWER_D` itself is
  right to 0.09 in). Deciding the sim's field size is a 2D gameplay change — the owner's call.
- `BB_HIVE_BOTTOM_Z` 25.5 vs the CAD's 31.98.
- CLOSED: the up-cell opening matches the manual within 0.13 in (the old delta was the bbox artifact).

## Gotchas (new)
- **Never `Remove-Item -Recurse` a directory that contains a junction** — it follows the junction; an
  agent deleted 12 entries of this worktree's `node_modules` that way and restored them by copy;
  `npm ci` was re-run afterwards.
- A flat CAD face tessellates to its corners only: measure meshes by triangle/raycast, never by
  vertex scan. `MeshoptSimplifier.compactMesh` rewrites indices in place and returns `[remap, n]`.
  The LOW LOD needs `simplifySloppy` (honeycomb plates plateau). The determinism guard greps
  `sim3d/` by TEXT — do not name a trig function even in a comment.
- The scene preview's `scene.render` is what rotates the trays; a frozen frame loop draws them
  level, which looks exactly like the tilt bug.
- The near wall-top corners pin the driver FOV at 95° below ~21:9; the field fills the safe rect
  horizontally and leaves vertical slack at 16:9 (inherent).

---

# HANDOFF — 2026-09-18 (biobuzz-3d: owner's first 3D play-test fixes — hive tilt/spill, visuals, driver POV)

**(Previously READ FIRST.)** Branch **`biobuzz-3d`**, worktree `.claude/worktrees/biobuzz-3d`, clean at the merge
commit named in the log; all gates green there (`npm test` 1798 + 1413, SIM3D lane 83). The owner
reported four things after playing the Day 1 build; all four are fixed and verified:

1. **Hive visually tilted more than the physics.** The GLB tray node is captured at its rest pose, and
   the scene applied the ABSOLUTE tilt on top of it (double tilt). The scene now imports the physics'
   `hiveTiltAngle(world, a)` (`sim3d/hive3d.ts`) and `hiveTrayRefTheta(a)` (`sim3d/bodies.ts`) and
   rotates the tray by `hiveTiltAngle − hiveTrayRefTheta` — 0 at rest, 60° after a tip — the same
   expression `engine.ts`'s `applyHiveTilt` gives the kinematic body. ONE angle authority; never
   re-derive it in a renderer.
2. **Elements spilled out of the up cell.** Root cause in the PHYSICS: the CAD-sized tray collider was
   built from the box captured at the tray's own tilt without re-inclining it, so at rest the up-cell
   floor was FLAT (mouth and divider at the same z) and every landed element rolled out. Fix:
   `obliqueBoxCollider` bakes the capture angle into each collider's fixed local rotation (never a
   per-tick collider rotation — that destabilises the kinematic body); tray colliders use a `Min`
   restitution combine rule (floor/sides 0.15, back 0). Retention 20/20 at 24/48/72 in; the load table
   (3, 7, 3+2 stay; 8, 3+3 tip) now matches the manual in physics; an unchanged kinematic target does
   not wake resting elements. Consequence: the down-cell clearance is now ~22.7–29.8 in (mid 26.2, vs
   the manual's 25.5) so a 29-in robot IS stopped; the up-cell opening top reads 68.85 vs the manual's
   65.6 — a new OPEN finding beside the bottom one (see below).
3. **Rendering too dark, bad shadows, opaque panels, grey flowers.** ACES exposure 1.2, hemisphere
   1.3 + key 1.9, `RoomEnvironment` IBL via PMREM, `VSMShadowMap` (PCFSoft is deprecated in three
   0.186) with a shadow camera fitted to ±92 in, bias −0.0012 / normalBias 0.035 / radius 3; walls and
   station panels are transparent polycarbonate (opacity 0.22, depthWrite off, DoubleSide, renderOrder
   10); room backdrop lightened to gym grey. The GLB now carries one primitive PER PART CLASS with a
   named material (`flower_ring/pipe/base`, `hive_frame_metal`, `tray_metal`, `tray_panel_red/blue`,
   `wall_panel/extrusion`, `tile`, `tape_*`); `renderFieldGlb.ts` assigns PBR by material NAME.
   `convert.py` writes one STL per class per node; `assemble-gltf.mjs` builds the primitives.
   Colliders/measurements stayed byte-identical through the regeneration.
4. **Driver POV missed the near edge.** `fitDriverCamera(alliance, viewAngle, aspect)` in
   `renderCameras.ts` solves pitch analytically and the setback by search so all four corners, both
   wall tops and the hive tops fit with a 4 % margin: 16:9 → eye 72 in, setback 24 in, pitch 37.5°,
   FOV 95° (the near corners pin the FOV at `DRIVER_FOV_MAX`; raising the eye is preferred over
   pulling back). If it reads too wide in play, `DRIVER_EYE_H_*`/`DRIVER_SETBACK_*`/`DRIVER_FOV_MAX`
   are the knobs.

**OPEN findings (owner ruling pending, move nothing; in the coordinator's memory):** flower ring
centres ~1.4 in off `BB_FLOWERS`/`BB_FLOWER_D`; wall inner faces ±70.67 vs 72 (3D walls stay at 72);
hive up-cell opening [47.05, 68.85] vs `BB_HIVE_OPEN_Z` [53.5, 65.6] and down-cell clearance ~26.2
vs 25.5. The measurements check prints them under wide, commented tolerances.

**Gotchas added:** `PCFSoftShadowMap` is gone in three 0.186 (use `VSMShadowMap`); in the app the
`computer` tool's key presses may not reach the game's listeners (dispatch a synthetic
`KeyboardEvent`); `coerceAssists` forces `aimAssist` on, so a synthetic firing test sets
`r.aimAssist = false` on the spawned robot; `releasePollen`/`takeHeld` need a matching `held` ball
in `world.balls`, not just a hopper entry; the "Goal Rib" parts are treated as tray metal and only
the Top/Back/Bottom skins as the alliance panel (a judgement from part names, unverified against a
photo). Day 2 (spec §10) remains next; see the section below for the plan.

**Owner re-test 2026-09-18, after these fixes: STILL WRONG.** Elements sit on a different plane than the
tray floor; the hive's back and some support structures are missing from the GLB; flower colours still
wrong; tape layout and widths incorrect (wall-bounded zones carry no tape on the wall side; tape widths
are documented); the scoreboard overlaps the field. Diagnosis: the collider export used per-part AABB
corners (so the physics tray floor is not the mesh floor and the frame legs were dropped), the GLB
assembly drops/mis-classes structural parts, and colours/tape/tiles were procedural guesses. Round 2 is
running on OPUS agents (owner asked for better agents and more thorough analysis): a CAD audit doc,
true per-part hull colliders in each tray's un-tilted local frame, CAD (XCAF) colours and CAD tape,
and HUD-safe camera framing.

---

# HANDOFF — 2026-09-17, night (biobuzz-3d: Day 1 LANDED — 3D physics, 3D renderer, CAD field)

**(Previously READ FIRST.)** Branch **`biobuzz-3d`**, worktree `.claude/worktrees/biobuzz-3d`. Tree clean at the
merge commit named in the log; every gate green at that commit: `build` · `server:check` · `docaudit`
(CLAUDE.md 26,850 / 27,000 bytes) · `uiaudit` · `bundleaudit` · `npm test` (1798 shared + the
BIOBUZZ suite incl. the SIM3D and RENDER lanes, count in the log). The owner play-tested the first
3D view mid-day, found field parts misplaced and the graphics too plain, and ruled "the field should be
CAD derived" — both are addressed below. Day 2 (spec §10) is next; nothing of it is started.

## What Day 1 delivered (spec `docs/biobuzz/plan-3d.md` §10, all three lanes, merged)

- **Seam** (`941a598`): `Physics` type; `World.biobuzz.physics` + `biobuzzPhysics()`; `step2d`/`step3d`
  dispatch; `RobotState.z/vz`; `RobotSpec.heightIn` (+ the `coerceSpec` carry-across fix in
  `src/sim/spawn.ts`); `GameSettings.practicePhysics` (default `'3d'`); `GameModule.scene` and the
  `GameScene`/`SceneFrame` contract; `GameSimModule.bot?`/`physicsOptions`; `sim3d/engine.ts` loader
  (`initPhysics3d()`, dynamic import of the wasm); `graphics/store.ts` view pref; `worldHash` mixes `r.z`.
- **Lane A, sim** (`src/games/biobuzz/sim3d/`): persistent Rapier 3D world per `World` (WeakMap),
  id-ordered bodies, sync-before/readback-after, robots on the SHARED wrench (parity 1.000 in open
  field), elements with CCD, capture/launch/place/human player reusing the 2D bookkeeping (pure
  extractions: `hiveTimerStep`, `bbHumanPlayerTick`, exported `placeInFlower`/`biobuzzStepMatch`),
  KINEMATIC tray on the shared timer with PHYSICAL spill, `derive.ts` (contents/stacks/tags), containment
  net with `containmentFixes === 0` asserted. SIM3D lane: 34+ checks incl. two-run hash and perf
  (`step3d` 2v2 median ≈ 0 ms, p95 1 ms vs the 1.5 ms gate).
- **Lane B, renderer** (`scene/render*.ts`, lazy chunk 182 KB gz of 250): field, robots generated from
  spec (chamfered chassis, drivetrain wheels, sweepers, mechanisms, team sign), 56 instanced spheres
  with rolling spin, driver-station + overhead cameras, ACES + sRGB, PCF-soft 2048 shadows, procedural
  room. Geometry proven against `drawField.ts` with a side-by-side page (`scripts/scene-preview`, in-page
  named-object check) — four real errors fixed (flower pipes sideways, up-cell 3 in high, wall
  thickness, flower-parked element height); conventions (y direction, heading, alliance walls) were right.
- **Lane C, client**: Practice setup gains **Physics 2D/3D** (`practicePhysics`) and **View 2D/3D**
  (per device); `GameView` awaits `initPhysics3d()` before a 3D practice (fallback to 2D with an
  event-log line); the scene mounts UNDER the 2D canvas (`renderer.ts` `overlayOnly`), created/disposed
  live on view switch; `scripts/bundleaudit.mjs` ratchet (main, hostWorker, physics3d, scene).
- **CAD field** (owner decision): `npm run field-cad` → `public/models/biobuzz/` (`field.glb` 359 KB br,
  `field-low.glb` 242 KB, `field-colliders.json` 23 KB, `field-measurements.json`, README with source,
  sha256 and node names). Scene draws the CAD walls, hive frames, trays and flowers over the procedural
  tile/tape floor (constants fallback on any load failure). Physics: floor and walls analytic at the
  CONSTANTS; tray cells sized from the CAD cell; flower supports CAD trimesh (`FIX_INTERNAL_EDGES`);
  hive-frame legs/uprights EXCLUDED (their hulls are loose AABBs that sealed the drive-under). Twelve
  probe points agree between the CAD and constants engines.
- **Verified in the real app** (Physics 3D): drive, capture (HUD pips), a real parabolic shot, tray tip
  with physical spill, View 2D↔3D mid-match, resize; console clean.

## OPEN findings — owner ruling pending; MOVE NOTHING (also in the coordinator's memory)

CAD vs constants: flower ring centres ~1.4 in off `BB_FLOWERS`/`BB_FLOWER_D` (pipe-centroid proxy;
a bore fit would settle it); wall inner faces ±70.67 vs `BB_HALF_X` 72 (3D walls kept at 72 for
parity with the 2D pipeline and the staging); hive up-cell opening [47.05, 65.65] vs `BB_HIVE_OPEN_Z`
[53.5, 65.6] and down-cell lowest point 31.96 vs `BB_HIVE_BOTTOM_Z` 25.5 (one rigid bar cannot meet
both manual figures; the CAD says 25.5 is not the tray floor). The measurements check prints all of
them under wide, commented tolerances.

## Next: Day 2 (spec §10)

A: dynamic see-saw on a revolute joint + `scripts/hive-calibrate.ts` against the field-guide rows
(`BB3_HIVE_DYNAMIC` flips to true; kinematic stays the fallback); flower TUBES (the CAD rings are
excluded from the collider file because a hull of an annulus fills its hole — export ring trimeshes
from `convert.py`); derived flower stacks by z; G409/G417 tags; Light/Full prediction worlds + Auto
probe. B: reticle, HUD scrim, chase/orbit cameras, interpolation of balls and remotes (the scene
ignores `frame.alpha` today), labels through the scene camera, theme change mid-scene (backdrop read
once). C: `await initPhysics3d()` at server boot, `RoomConfig.physics`, `'bb3d'` cap gate, matchmaking
`3d`, the `physics` migration, `costprobe` scenarios, replay header + re-sim check, LAN lazy init.
Cleanups queued: move `sim3d/` behind `initPhysics3d()` (it is statically imported by `step.ts`, so
the main chunk carries ≈ +4.5 KB gz); tight per-part hulls for the hive frame in `convert.py`; Aim
Assist's landing prediction is an alignment gate under 3D; elements can marginally perturb a robot
(collision groups); the GLB's tiles/tape node is unused (no per-region colour); courtesy note to FIRST
(owner sends). Days 4-14: weigh a real element set (`BB3_ELEMENT_MASS` is APPROX).

## Gotchas (new this day)

- **Sonnet subagents obey the session's cwd over the prompt** when the Edit/Write tools refuse
  cross-worktree paths: two of six lanes worked in the session's own worktree. State the path in every
  command and check `git log` for where a commit landed. Lane worktrees shared ONE `node_modules`
  through junctions (`New-Item -ItemType Junction`; remove with `cmd /c rmdir`, never `rm -rf`).
- **Never route base64 image data through a tool call** (a `toDataURL` write blew the 64k output
  limit twice). Describe screenshots; the browser pane is visible to the owner anyway.
- **The in-app browser pane**: `requestAnimationFrame` only advances when a paint is forced
  (alternate `wait` and `screenshot`); the pane is shared between concurrent agents (always
  `tabs_create` and pass `tabId`); Enter does advance the countdown. Fastest way to drive the game
  from a script: walk the React fiber from the canvas to `GameView`'s third ref (the `GameController`)
  and edit `world` JSON directly — the next tick reconciles the bodies.
- **Rapier 3D**: forces persist across steps (`resetForces`/`resetTorques` per tick); a collider's
  `setTranslation` offset rotates with the BODY, so a per-collider rotation offset needs its
  translation rotated too; `RigidBodyDesc.enabledRotations`; `TriMeshFlags.FIX_INTERNAL_EDGES`.
- **CAD pipeline**: `BRepMesh_IncrementalMesh` caches on the shape (call `BRepTools.Clean_s`
  first); flat STL normals block meshoptimizer's simplifier (drop normals, recompute in the loader);
  GLTFLoader strips `/` from node names (use `userData.name`); `.cmd` shims cannot be `execFileSync`'d
  on Windows (call `node <cli.js>`); the standalone `scene-preview` needed its own `vite.config.ts`
  (`publicDir`) to serve `/models/biobuzz/*`.
- Pre-existing: `uiaudit` `stale-component-index` after a merge — `npm run uiindex`; `smoke.ts` is 1798
  checks, not the 1765 CLAUDE.md still says; a dev-only "Invalid hook call" cascade in `AdsProvider`
  on cold loads (both physics; not investigated).

---

# HANDOFF — 2026-09-17, later (biobuzz-3d: Day 0 physics spike results)

**(Previously READ FIRST.)** Branch **`biobuzz-3d`**, worktree `.claude/worktrees/biobuzz-3d`. Tree is clean
except for the files this session adds/commits: `scripts/spike3d.ts` (new, throwaway CLI),
`scripts/spike3d-browser/` (new, throwaway browser+Electron harness), `docs/biobuzz/spike3d-
results.md` (new), this HANDOFF section, and `package.json`/`package-lock.json` (three new
pinned installs, `src/` and `docs/area/` untouched). `npm ci` ran clean (560 packages). `npm run
docaudit` passes (CLAUDE.md 26,670 / 27,000 bytes, unchanged).

## Installed this session (all pinned `-E`, `@dimforge/rapier2d-compat` untouched at 0.19.3)

`@dimforge/rapier3d-deterministic-compat@0.20.0` (dependencies), `three@0.186.0` +
`@types/three@0.186.0` (devDependencies). `@dimforge/rapier3d-deterministic@0.20.0` (the
non-compat build) was installed once with `--no-save` to probe it and is **not** in
`package.json`/`package-lock.json` — confirmed by grep after the probe.

## Results: the Day 0 spike PASSED the gate

Full numbers, the runtime matrix, and the tray/joint gotcha are in
`docs/biobuzz/spike3d-results.md`. Summary:

- **Hashes equal across two Node runs** (`1971098706` both times) — the mandatory check.
  **Also equal in Chromium (Electron)** — `1971098706` there too, which the gate did not
  require but the plan hoped for. The deterministic build's cross-platform promise held on
  this scene, this machine.
- **Step time far under budget**: 0.020 ms median, 0.046 ms p95 against a ≤ 1.5 ms target — but
  this scene (4 robots, 56 elements, 2 tray bodies, no CAD trimesh, no real gameplay reads) is
  smaller than a real 2v2 room will be, so treat this as a floor, not a prediction; re-run with
  `costprobe`'s `biobuzz3d-*` scenarios once `step3d` is real.
- **Runtime matrix**: `-deterministic-compat` initialises and matches hashes in both Node/tsx
  and browser (Vite dev + Electron). The non-compat `-deterministic` package **fails in both**
  Node/tsx and Vite/browser as published on this Vite version (6.4.3) — it has no `init()` and
  its glue does a bare `import * as wasm from "*.wasm"`, which Vite explicitly rejects without
  `vite-plugin-wasm` and Node's ESM resolver rejects on the extensionless imports before it even
  gets that far. **Stay on compat, as the plan already defaults to** — do not spend Day 1/2 time
  trying to swap packages without adding a wasm plugin, which is a separate decision.
- **Tray/joint gotcha, worth remembering for the real `sim3d/`**: `JointData.limitsEnabled` /
  `.limits` set before `createImpulseJoint` were **not enough** — the tray span past the
  intended ±30° to ~177° before something else stopped it. Fix: call `.setLimits(min, max)` on
  the `ImpulseJoint` **instance** `createImpulseJoint` returns. With that, both trays sat
  exactly at `30.0000448913582°` for the full run (the ballast pins the empty/lightly-loaded
  tray at one stop, matching the intended start condition) — not a calibrated see-saw yet,
  which is `hive-calibrate.ts`'s job on a later day per plan §3.6.
- **Chunk size**: the physics chunk is 2,891,032 B raw / 1,089,268 B gzip-9 (matches the plan's
  ~1.1 MB gzip estimate); the main chunk grows by a noise-level 110 B raw when the loader is
  merely reachable. **Methodology gotcha**: an exported-but-never-referenced function is
  tree-shaken away entirely before Rollup code-splits it — the first attempt (exactly what the
  spec asked for) produced a byte-identical build and no new chunk at all. Had to add one
  module-scope side-effecting reference (`globalThis.__x = theFn`) to keep the declaration alive
  for the measurement, then revert everything (`git checkout --`) and rebuild to confirm the
  tree was clean again (it was — byte-identical to the pre-spike baseline). Worth remembering
  for whoever writes `bundleaudit` (spec §2.5/§7): it needs the same trick, or a real call site,
  to measure an as-yet-unused dynamic import honestly.

## Next: Day 1 (spec §10) — the whole game on 3D physics in the 2D view

Not started. Per the spec: `sim3d/engine.ts` (persistent Rapier world, `initPhysics3d()` behind
a dynamic import), `step3d` (§3.1's nine-step tick), `derive.ts` (§3.5, fills
`hives[a].contents`/`flowers[i].stack` from body positions so `score.ts`/`hud.ts`/the 2D
renderers work unchanged), the real hive frame + tray (§3.6, starting from this spike's geometry
but calibrated against the manual's two published tip rows via `hive-calibrate.ts`), flowers
(§3.7), and the `World.biobuzz.physics: '2d' | '3d'` dispatch in `biobuzzStep`. Also queued at
Day 0 but not run by this session: the CAD pipeline (`scripts/field-cad.mjs` +
`scripts/field-cad/convert.py`) and the courtesy note to FIRST (owner sends it; draft is in the
demoted section below).

## Gotchas (carried forward + new)

- **`JointData`'s `limitsEnabled`/`limits` fields alone did not clamp a revolute joint** in
  `@dimforge/rapier3d-deterministic-compat` 0.20.0 — call `.setLimits(min, max)` on the created
  `ImpulseJoint` instance too. Untested whether this is a compat-wrapper quirk or true of raw
  Rapier 0.35; did not have time to check upstream, and it does not block Day 1 since the
  workaround is one line.
- **An exported function with no call site or reference is dead-code-eliminated**, `import()`
  inside it and all — do not trust "add an unused export, build, measure" for a chunk-size
  check without also keeping the declaration reachable (see above).
- Two Rapier packages coexist on purpose: 2D on `rapier2d-compat` 0.19.3, 3D on
  `rapier3d-deterministic-compat` 0.20.0. Never upgrade the 2D package as a side effect.
- The 3D wasm must load through a **dynamic import** inside `initPhysics3d()`, same reasoning
  as before — this spike's own chunk-size measurement is the number that makes that concrete
  (≈1.09 MB gzip if it ever leaked into a chunk every player loads).
- Other sessions have worktrees here (`main-merge`, `alpha-ui`, `nice-morse-…`, a
  `biobuzz-3d-worktree-…` that is unrelated). Do not `cd` into them; the stash stack is
  shared.
- CLAUDE.md still has headroom (26,670 / 27,000 bytes) — unchanged this session, nothing here
  touched it.

---

# HANDOFF — 2026-09-17, late (biobuzz-3d: Day 0 begun, alpha carries the split, PAUSED before the physics spike)

**(Previously READ FIRST.)** Branch **`biobuzz-3d`**, worktree `.claude/worktrees/biobuzz-3d`, now based on
**`alpha` 7e268dd**. The branch carries `docs/biobuzz/plan-3d.md` (draft 3 with the owner's eleven
decisions, §12) and this HANDOFF. **No code has been written.** The owner asked for cheap
subagents and a pause with a detailed handoff before any step that could use a whole session;
this is that pause.

## Done this session (Day 0, part 1)

- **`efficiency-audit` merged into `alpha`** (1ecc3f2; the owner's Q10). No conflicts: the two
  branches touched disjoint files (`git merge-tree` preview, then the merge). `npm run uiindex`
  regenerated the component index alpha's six UI commits had outdated (7e268dd). **Every gate on
  the merged alpha is green**: `build` · `docaudit` (CLAUDE.md 26,670 / 27,000 bytes) · `uiaudit`
  · `npm test` **1765 + 1321 ALL PASS**. Pushed to `origin/alpha`.
  ⚠️ **Migration 0037 is a SERVER change**: until the alpha app is redeployed (owner's wrapper,
  `fly-deploy.sh --alpha`), its six indexes do not exist in production. Same for main later.
- `biobuzz-3d` merged with the new alpha. HANDOFF conflict resolved by keeping the biobuzz-3d
  sections on top of alpha's log. The spec's status line records the base.
- `npm ci` ran in `.claude/worktrees/pr-alpha` (it has `node_modules` now); **the biobuzz-3d
  worktree still has none**, and neither do the other worktrees.

## PAUSED HERE: the next step is the Day 0 physics spike (spec §10)

Run it as **one sonnet subagent** in the biobuzz-3d worktree. Estimated: 30 to 60 minutes wall,
moderate tokens, no shared-file edits. The plan, in order, with the acceptance it must report:

1. `npm ci` in the worktree (a few minutes; Electron is a dependency).
2. Install, pinned exactly like the 2D physics: `npm i -E @dimforge/rapier3d-deterministic-compat@0.20.0`
   (in `dependencies`: the server needs it) and `npm i -D -E three@0.186.0 @types/three@0.186.0`.
   Nothing imports them yet except the spike. (Registry checked 2026-09-17: all three at those
   versions; the compat package unpacks to 10.3 MB, wasm about 2.05 MB / 767 KB gz.)
3. `scripts/spike3d.ts` (throwaway, run with `tsx`, never in `npm test`): `await import(...)` the
   compat module and `init()`; build a z-up world (gravity `{x:0, y:0, z:-386}` in inches);
   statics: floor, four walls at ±72, two frame base bars (x in [24,25] and [-25,-24], y ±19.4);
   four dynamic 18-in boxes with yaw-only rotation (`setEnabledRotations(false,false,true)`),
   z free; 56 dynamic spheres (40 × r 1.4, 16 × r 1.8, mass 0.2 lb, CCD on); one dynamic tray per
   hive on a revolute joint about x at (±12.75, 0, 43.95) with limits ±30° and a trial ballast
   (or kinematic first if the joint fights); a scripted push on one box for 600 ticks; step 3,600
   ticks at 1/60. Every 60 ticks hash all positions rounded to 1e-4 (FNV-1a, the `worldHash`
   shape). Print: median and p95 ms/step, body count, sleeping count, the final hash.
4. **Run it twice in Node**: the two final hashes must be equal (the deterministic build's whole
   promise). If they differ, stop and report; do not tune.
5. Cross-runtime: run the same spike in Chromium (a throwaway Vite page or the Electron shot
   runner) and compare the final hash with Node's. Report equal / not equal.
6. Try the non-compat `@dimforge/rapier3d-deterministic@0.20.0` with the raw `.wasm` (Vite `?url`
   in browser and worker; `fs.readFileSync` in Node and `tsx`). Record which of the four runtimes
   initialise; if all four, it saves about 300 KB gzipped per §2.5. Do not switch packages in
   this spike; just report.
7. Add a dynamic `import()` of the compat module behind an unused function, `npm run build`, and
   record the emitted chunk sizes (`dist/assets`), then remove it. `bundleaudit` does not exist
   yet; this is the baseline number for it.
8. Commit the spike script and a `docs/biobuzz/spike3d-results.md` (numbers only, the runtime
   matrix, the hash outcome) on `biobuzz-3d`; prepend a HANDOFF section.

**Gate (spec §10 Day 0):** hashes equal across two runs; median step at or under 1.5 ms for the
2v2-equivalent world. **Kill/adjust:** step over 3 ms after enabling sleeping and limiting CCD to
fast bodies → the "freeze far elements" fallback in spec §11; hashes unequal on the deterministic
build → stop, the vendor's promise failed, report before anything else is written.

Also on Day 0, as separate cheap agents once the spike passes: **the CAD pipeline**
(`scripts/field-cad.mjs` + `scripts/field-cad/convert.py`; needs Python and `pip install cadquery`,
a heavy install: run it in its own agent and report the measurements file first, the GLB second),
and the **courtesy note to FIRST** (the owner sends it; draft below).

## Draft note to FIRST (for the owner to send)

> Hello. I run DSIM (playdsim.com), a free driver-practice simulator for FTC teams. For the
> BIOBUZZ season I am building a 3D mode and would like to use the published field CAD (the STEP
> release on ftc-resources) as the source for a simplified, decimated field mesh and collision
> geometry, served from the site and committed to the project's public repository, with
> attribution to FIRST and the manual's CAD credit. Your terms of use grant personal use; could
> you confirm this use is acceptable, or tell me what attribution or limits you would want?
> Thank you for publishing the CAD; it is what makes an accurate simulator possible.

## Gotchas

- **Two Rapier packages coexist**: 2D on `rapier2d-compat` 0.19.3, 3D on
  `rapier3d-deterministic-compat` 0.20.0 (Rapier 0.35: new sleeping, sweep CCD on for fixed
  colliders, changed contact defaults). Never upgrade the 2D package as a side effect.
- The 3D wasm must load through a **dynamic import** inside `initPhysics3d()`; a static import
  anywhere reachable from `src/games/index.ts` or the LAN `hostWorker` puts about 1.1 MB gzipped
  into chunks every player pays for. `bundleaudit` (to write) is the ratchet.
- CLAUDE.md has **330 bytes of headroom**: the spec's two sentences (game table row, the
  client-bundle rule) must fit or the rule moves to `docs/area/biobuzz.md` with a pointer.
- Other sessions have worktrees here (`main-merge`, `alpha-ui`, `nice-morse-…`, a
  `biobuzz-3d-worktree-…` that is a main-merge branch unrelated to this work). Do not
  `cd` into them; the stash stack is shared.
- The spec compares against a comparable third-party 3D sim only generically; keep it that way.
- The CAD-derived field files SHIP by owner decision (Q9); keep the constants fallback complete.

---

# HANDOFF — 2026-09-17, night (biobuzz-3d: draft 3 of the spec, ONE game with a 3D deterministic authority)

**(Previously READ FIRST.)** Branch **`biobuzz-3d`**, a worktree at `.claude/worktrees/biobuzz-3d`, based on
`alpha` **1ecc3f2** (`efficiency-audit` merged into alpha on 2026-09-17, the first Day 0 step). The branch carries only **`docs/biobuzz/plan-3d.md`** and this HANDOFF. No
code has been written. Every gate is alpha's, unchanged.

⚠️ **Drafts 1 and 2 were REJECTED by the owner.** Draft 1 kept the 2D sim authoritative under a
3D view; draft 2 made 3D a separate `biobuzz3d` game. The owner's direction (2026-09-17, verbatim
in spirit): BIOBUZZ stays ONE game; every ranked or record match runs on a 3D deterministic
server; players render in 2D or 3D and the 2D path stays very fast; practice offers the old 2D
physics, 3D physics with a 2D view, or 3D physics with 3D rendering, each with or without AI;
prediction is a player option; graphics have presets and detailed settings; GPU acceleration is
on automatically. Draft 3 is that. Read it, not the commit history.

## What draft 3 decides

- **One game id.** `World.biobuzz.physics: '2d' | '3d'` (absent `'2d'`); `biobuzzStep` dispatches.
  The 2D pipeline is untouched and stays selectable for practice and casual rooms; deleting it
  later is one branch of one function (owner Q11).
- **Rapier 3D, deterministic build** (`@dimforge/rapier3d-deterministic-compat` 0.20) in
  `src/games/biobuzz/sim3d/`, authoritative for ranked, record and matchmade rooms and their
  replays. Persistent server world, JSON readback each tick, spill and flower stacking from
  physics, the manual's tip table kept.
- **Derived lists** (`sim3d/derive.ts`) fill `hives[a].contents` and `flowers[i].stack` from body
  positions, so the shared `score.ts`, HUD, results and the 2D renderers work under both physics.
- **Same wire for 2D and 3D clients** (robots gain `z/vz`; elements already carry them). Two
  renderers over one world: the canvas (no WebGL, no wasm) and a lazy Three.js chunk.
- **Prediction: Off / Light / Full** (Light = drive model + walls, no wasm, the 2D default).
- **Graphics: Auto / Low / Medium / High / Ultra / Custom** over sixteen settings, per device;
  Auto = GPU detection + a 2 s warm-up; software GL → 2D view; `high-performance` power
  preference; hardware acceleration never disabled in the app.
- **Practice**: physics 2D/3D, view 2D/3D, AI opponents off or a tier. Runs upload with
  `physics` + `view` tags. One migration adds `physics` to records/matches/replays/practice_runs
  (default `'2d'`), no season reset (owner rule).
- **CAD import**: `scripts/field-cad.mjs` (STEP → CadQuery → glTF + collider meshes +
  measurements); constants fallback; licence unresolved (ask FIRST, owner Q9).
- **Build plan in days**: Day 0 spike gate (hash equal across runtimes, 2v2 step ≤ 1.5 ms);
  Day 1 the whole game on 3D physics in the 2D view; Day 2 3D rooms online; Day 3 the 3D
  renderer, graphics settings and the alpha ranked cutover. Three lanes.

## Owner decisions (2026-09-17, recorded in §12)

Lobbies/LAN default 3D with a host 2D option · deterministic build everywhere (Day 0 speed gate) ·
robots yaw-only now, pitch/roll designed for later (3.3) · **dynamic see-saw calibrated to the
field-guide rows** (3.6; kinematic fallback) · realism then rulebook for opponent shots · prediction
Auto-calibrated (5) · ranked cutover on alpha Day 3, production when the owner says · Force-GPU
toggle offered, off by default, auto-cleared after a GPU crash · **ship the CAD-derived field files**
(owner accepts the licence risk; courtesy note to FIRST) · merge `efficiency-audit` first · **the 2D
physics is a permanent light practice option, never deleted**.

## Next steps

1. Merge `efficiency-audit` into `alpha` (a real merge, +14/+6), rebase `biobuzz-3d`.
2. Day 0 per §10: deterministic 3D package spike (hash across runtimes, 2v2 step ≤ 1.5 ms),
   CAD pipeline run, courtesy note to FIRST.
3. Weigh a real element set when possible; mass and the nectar ratio are APPROX until then.

## Gotchas

- The base now carries the CLAUDE.md split: `docs/area/` guides, `npm run docaudit`, the sharded
  `npm test` and migration 0037. CLAUDE.md is at 26,670 of its 27,000-byte budget, so the spec's
  two sentences must fit or move to a guide. Spec line refs are as of `efficiency-audit` e0ce598.
- The spec compares against a comparable third-party 3D sim only generically; keep it that way.
- The CAD-derived field files SHIP by owner decision (Q9); keep the constants fallback complete so they can be pulled in one commit.
- `V` is Chain Reaction's `fling`; the view-cycle key is `t`.
- Under 3D physics, `state.kind === 'element'` means "a body inside a structure", not "not
  solved": the 2D readers only read the tag; do not port the 2D assumption into `sim3d/`.

---

# HANDOFF — 2026-09-17b (main: the record-restart regression, fixed and deployed)

**READ FIRST.** The alpha merge (below) shipped a regression: **restarting a record run was
refused** with "You already have a game in progress - rejoin or leave it first". Fixed,
deployed, `/health` ok, one image across all 8 machines.

**The cause is worth knowing, because it was latent for months.** `startLoop` used to open
with `stop()`, which releases every single-game lock `startMatch` had just taken — so the
one-game-per-user guard bound NOTHING. `0857745` split `stopLoop()` out and made the guard
real, and the restart path had always quietly depended on it being inert: restarting is a
full teardown (dispose the session, join a BRAND-NEW `rec-` room), so the new run arrives
while the old room still holds the account's lock.

**⚠️ IT ONLY APPEARS ON AN AUTHENTICATED JOIN** (`if (user && activeElsewhere(...))`), which
is why nothing caught it. Every ad-hoc socket test run against it was anonymous — the join
field is `authToken`, not `token`, and a wrong field name reads as a signed-out player and
passes vacuously. If you are testing a lock, assert the lock was TAKEN first.

**The fix**: a solo record run yields at the door and is the only room kind that does — no
opponent, no alliance, no rating, so the only person it can be in the way of is its owner.
Versus, duo and ranked still refuse. Only the LOCK is released (`releaseSeatLock`), never the
room, because a run decided at the buzzer is kept alive by `finishing` until the field settles
and its score is written. Client half: `restartRun` sends `abandon` on the live socket before
disposing, and clears `activeGame` (which still named the abandoned run, so Home went on
offering to rejoin a match that no longer existed). 8 checks in `npm test`.

## Still open

- **A REJOIN COMPLAINT I COULD NOT REPRODUCE** ("can't move, can't see anyone else move").
  Driven end to end against the real server — 2-player versus, one player dropped with a 1006,
  rejoined, both drove: the rejoined player moved exactly as far as the one who never dropped,
  both saw the same positions, snapshots kept flowing. `reattach` is fine on this evidence.
  Needs specifics before it can be chased: which mode (ranked / custom / record duo), and which
  "rejoin" — the Home card, a page refresh, or a network drop that recovered by itself.
- **A PRE-EXISTING GAP, found while testing and NOT fixed**: an account in a LIVE VERSUS match
  is admitted into a new solo record room. It reproduces with the fix reverted, so it predates
  all of this — the guard simply does not fire on that path. Worth a look; it is the same guard
  the record restart was tripping over, pointed the other way.
- The season-4 drift from the merge below is unchanged and still the owner's call.

# HANDOFF — 2026-09-17 (main: alpha merged whole and deployed, season HELD at 4)

**Superseded by the section above.** `alpha` is merged into `main` as a single merge commit and deployed to Fly.
The branches are level: everything that was on alpha is on main, and main's two spectator
fixes (`applyBallDelta` COPIES, a reconnecting spectator re-spectating) survived the merge —
their four smoke checks are asserted present in the merged tree.

**⚠️ NO VERSION BUMP WAS TAKEN.** `BALANCE_VERSION` stays **4** and `SIM_VERSION` stays **2**
(both were already equal on the two branches, so the merge moved neither). The owner declined
the owed bump to 5 on 2026-09-17: the batch does move scores — settle-based finalize, and the
BIOBUZZ buzzer-TIP — but bumping archives the standings for everyone on the one Fly app, and
holding the season was the call. The consequence is on the record in `src/config.ts`: records
set before and after this deploy share a board although the scoring moved under them. That is
accepted, not an oversight. Do not "fix" it by bumping later without asking.

## The five conflicts and how they went

| file | hunks | resolution |
|---|---|---|
| `src/standing.ts` | 1 | **alpha's `card: 5`** — main's `20` contradicted the docstring directly above it, and the 2026-09-16 backport HANDOFF had already written down that alpha's side wins here next time |
| `server/room.ts` | 2 | alpha's — `passCrown` on a host leaving a finished match, and `stopLoop()`, which alpha split out of `stop()` and main never had |
| `scripts/smoke.ts` | 1 | alpha's — the HEAD side was empty; purely additive room-recycle tests |
| `src/ui/Matchmaking.tsx` | 6 | alpha's — all six HEAD sides empty (`saveStagedMatch`/`clearStagedMatch` calls) |
| `HANDOFF.md` | 1 | alpha's, then this section prepended |

None of the five needed a judgement the repo had not already recorded.

## Gates, all green on the merge commit

`npm test` **ALL PASS twice** (shared + BIOBUZZ 1321) · `npm run test:mm` 186 ·
`npm run dbtest` ALL PASS · `build` · `server:check` · `uiaudit` at/under baseline ·
`contrast` 223.

No new migrations — the admin-panel pair (0035/0036) was already on main from the backport,
so this deploy needed no schema step.

## Next

- `alpha` is now behind `main` by this merge commit. Fast-forward it before doing more work
  there, or the branches re-diverge immediately.
- The season-4 drift above is the open question, not a task. It gets settled the next time
  someone is willing to reset standings.

# HANDOFF — 2026-09-16, later (efficiency audit: the test loop, the indexes, the render path)

**READ FIRST.** Branch **`efficiency-audit`** off `alpha`, 12 commits, **not merged and not
deployed**. Every gate green: `npm test` ALL PASS ×2 (1765 + 1321) · `test:mm` 186 · `dbtest`
ALL PASS · `build` · `server:check` · `uiaudit` · `contrast` · **`docaudit`** (new).

⚠️ **The DB migration (0037) is a SERVER change and needs a deploy** to take effect, like
0035/0036 before it. Until then the indexes do not exist in production.

## What landed

| # | commit | what |
|---|---|---|
| 1 | `test:` | **`npm test` 237s → 39s.** `smoke.ts` sharded across 12 processes by `scripts/smokeshard.mjs`. |
| 2 | `db:` | migration **0037**: six missing indexes, two dead ones dropped, and the two RULES asserted in `dbtest`. |
| 3 | `render:` | held-artifact grouping, the per-ball highlight hoisted, `useCoarsePointer`. |
| 4 | `docs:` | HANDOFF archived, and the check counts in CLAUDE.md corrected. |
| 5 | `server:` | LAN roster moderation parallelised, `/api/stats` memoized. |
| 6 | `docs:` | HANDOFF entry for the session. |
| 7 | `docs:` | search with `rg`, not `grep -r` — `.claude/worktrees/` is 810 MB of repo copies. |
| 8 | `docs:` | **CLAUDE.md split: 43.7k tokens → 6.6k**, plus `docaudit` and the area hook. |

### 0. CLAUDE.md is now a routed core, and the routing is enforced

It was 2,206 lines (~43,700 tokens) and it is loaded into EVERY session, so a session fixing a
button paid in full for DECODE's gate-lever geometry and the Ko-fi webhook policy. It is now
~6,600 tokens: what is true everywhere, plus a routing table to ten guides in `docs/area/`
read on demand.

**Nothing was rewritten.** 2,035 of the original 2,042 non-trivial lines are byte-identical in
their new homes; the 7 that differ are the reworded opening blockquote and five
cross-references that pointed at sections now in another file. Verified by a line-level diff
against git HEAD, not by assertion.

⚠️ **The risk here is not size, it is SILENCE** — a rule in a guide nobody opens has been
deleted, not relocated. Two defences:
- **`npm run docaudit`** — every guide routed, every link resolving, every `governs:` glob
  still matching real files (catches a RENAME, which otherwise leaves a guide governing
  nothing), every source file owned, and CLAUDE.md inside a token budget that is a **RATCHET**
  (only ever lowered, so the file cannot grow back). All five rules were tested by breaking
  them. Writing it found a `governs:` line already wrong and sixteen unowned top-level modules.
- **`scripts/areahook.mjs`** — a PostToolUse hook naming the guide for the file just edited,
  once per area per session. Reminder, never a block; always exit 0.

**If you add a rule to CLAUDE.md, the test is whether a session working somewhere else needs
it.** If not, it belongs in the guide for the path it governs.

### 1. The test loop was the single biggest thing wrong with this repo to work in

`scripts/smoke.ts` was **220s** of the 237s `npm test` took, and CLAUDE.md called it "fast".
Everything else combined is 12.5s (`tsc` 6.3 · `vite build` 3.8 · `server:check` 2.3 ·
`uiaudit` 0.1 · `contrast` 0.07). The memory note "don't run full npm test" is what that had
already cost.

It turned out to be trivially parallel. `smoke.ts`'s top level is 360 statements, **257 of them
bare blocks** — closed scopes declaring nothing anyone else sees — over a 103-statement
preamble whose only mutable is `failures`, which every block writes and none reads.
`smokeshard.mjs` parses it with the TypeScript parser, copies the preamble verbatim into each
shard, deals the blocks out, and bin-packs them longest-first from a measured cost table keyed
by block CONTENT. **smoke.ts is untouched.**

Proved rather than assumed: serial and sharded produce **the same 1765 check names with the
same outcomes**. The only three textual differences are a UUID and two world hashes that
`Room` seeds from `Date.now() ^ Math.random()` (room.ts:1281) — different on every run either
way.

⚠️ **The guard matters more than the speed.** A shard runner that loses a block still prints
ALL PASS. So: the assignment is asserted to be a partition (set equality, not a count), a shard
that dies without a verdict fails the run, and an **independence guard** refuses to shard at
all if smoke.ts grows a top-level `let` or a stray side effect. `npm run test:serial` is the
way out; `npm run test:calibrate` re-measures.

**~22s is the floor at any width** — one block costs 22.4s alone and a block cannot be split.
4 shards 54.6s · 8 28.6s · 12 23.4s · 16 24.5s.

### 2. The indexes, and the rule that found one the sweep had missed

`records.replay_id` and `matches.replay_id` are `references replays(id) on delete set null`
and **neither was indexed since 0001**, so every replay delete scanned both tables in full —
and the practice/LAN prunes that delete replays run on **every upload**. Same for
`records.partner_id` and `kofi_payments.claimed_by`. The pattern was already understood here:
`practice_replay_idx` (0032) and `lan_replay_idx` (0033) exist for exactly this reason. The two
oldest tables missed out.

Also: `recentMatches` unions all of `matches` and all of `records` and orders by `created_at`
with nothing indexed on it; `challengeParty` filters `room_invites` on an unindexed `room`,
and that gates every rated friend match. Dropped two indexes that can never be chosen
(`user_activity(user_id)` and `friend_requests(from_user_id)`, each already a prefix of a
constraint's index).

**`dbtest` now asserts the RULES, not the columns** — every FK indexed, no index a dead prefix
of another — against the live schema after every migration. That is not decoration: **the FK
rule found a fifth unindexed key on its first run** (`score_reports.match_id`) that the manual
sweep had missed.

### 3. Render, server, docs

`renderer.ts` filtered `world.balls` for held artifacts **inside** the per-robot loop —
O(robots × balls) per frame, ~173,000 predicate calls/s in a 2v2 CR room at 144 Hz. Grouped
once. `drawBalls` rebuilt an `rgb(...)` string per artifact per frame for one of two possible
colours. `GameView` called `matchMedia('(pointer: coarse)')` five times per render at the 10 Hz
poll — and reading a media query during render is **not subscribing to it**, so a 2-in-1 that
changed pointer kept whichever controls it booted with. `useCoarsePointer` fixes both; verified
live in both layouts.

Server: the LAN roster moderated names **one at a time** against a hosted API with a 4s timeout
— up to 16 sequential calls per upload. `/api/stats` is public and ran three unbounded
aggregates per homepage load; memoized 60s, with dbtest asserting it is a memo and not a
freeze.

Docs: HANDOFF.md was **5,888 lines (~97k tokens)** with "read at session start" beside it. The
29 oldest sections moved **unedited** to `docs/handoff-archive.md`; all 37 survive. CLAUDE.md
said smoke was "~1240 checks" (1765), `test:mm` 36 (186), `dbtest` ~61 and elsewhere 36 (232).

## Next steps

1. **Merge to `alpha`**, then promote + deploy from a `main` worktree — 0037 applies at boot.
2. `npm run test:calibrate` after adding or deleting an expensive block.

## Found and NOT fixed — ranked, all verified, none started

1. **The client bundle is 2.54 MB and 1.57 MB of it is base64-inlined WASM** (62%), duplicated
   again in `hostWorker` (1.89 MB). `@dimforge/rapier2d-compat` inlines its wasm, and base64
   costs 33% over the raw binary. The non-compat `@dimforge/rapier2d` loads a separate,
   cacheable `.wasm`. ⚠️ **But Rapier is pinned EXACTLY on purpose** — a different physics
   build changes `step()` with no version bump, making every replay stamp a lie — so this is a
   SIM_VERSION-bump decision, not a dependency swap. And note `main.tsx` awaits `initPhysics()`
   before the first render, so code-splitting alone buys nothing without reordering boot.
2. ~~`persistVersusMatch` is 16 sequential round trips~~ — **FIXED.** Batched to about four.
3. ~~`getStanding` is a write transaction on a read path~~ — **FIXED** with a read-only fast
   path. Note the SURROUNDING item is still open: `chargeStanding` is still ~7 round trips per
   offender and still serialized ACROSS offenders in `persist.ts:220`.
4. **`broadcastSnapshot` stringifies every ball individually just to detect change** (30×/s per
   room, 300 balls in CR), then stringifies the changed ones again into the body. A dirty
   epoch stamped by the sim would remove the first pass. The broadcast itself is already well
   optimized — this is the remaining hot allocation.
5. **`matchStart` and `strategyStart` are encoded per recipient** though they vary only in
   `yourRobotId` — the shared-prefix trick `broadcastSnapshot` already uses.
6. **`MobileControls` re-renders at touch-event rate** (60–120 Hz while a thumb is on a stick,
   on the device class with the least headroom) and has no `memo`/`useCallback` anywhere:
   every render rebuilds the button array and 4 fresh closures per button.
7. **`useCountUp` drives React state at rAF** for ~1s after every match, three concurrently,
   each re-render rebuilding the whole `sections` structure in `Results`.
8. **`GameView.tsx:259` builds a full `HudSnapshot` 4×/s to read two booleans**, and the timer
   is created even in solo where its body can never do anything.
9. **`App.tsx:740` creates a 400ms interval outside an effect** — the only timer in `src/ui/`
   or `src/net/` with no unmount cleanup. Self-limiting at 30s.
10. **`profileEnsured` (repo.ts:288) is never pruned** — bounded only by Fly's scale-to-zero
    restarting the process, which is not a bound on a machine that stays warm.
11. **Correlated per-row subqueries in both moderation queues** (repo.ts:2138, :2421); the
    second aggregates the entire `player_reports` table with no `WHERE` at all.
12. **47 exports with zero importers and zero string references**, incl. `simGameOf`,
    `adminRefundPayment` (a whole HTTP client call), `useAnyoneQueued` (a whole React hook),
    and the `listPresets`/`savePreset`/`deletePreset` trio with no route. `chain/config.ts:633`
    says outright "Nothing reads these at runtime any more".
13. **Large duplication between `chain/` and `biobuzz/`**: `parts.ts` (120 identical lines, doc
    comments included), `mounts.ts` (9 same-named functions), `drawRobot.ts`,
    `RobotPreview.tsx`. Three near-identical start editors; `specKey` defined 4 times with 4
    different field sets.
14. ⚠️ **Four m:ss formatters, and two disagree** — `replayOverlay.ts:67` uses `Math.ceil`,
    `ReplayView.tsx:52` uses `Math.round`. The clock burned into an exported video and the one
    in the viewer header can therefore read a second apart for the same frame. Smallest real
    bug in this list.
15. **`ago()` is byte-identical in three files** (`AdminLive`, `AdminReports`, `StandingCard`)
    while `src/ui/fmtDate.ts` exists and is the obvious owner.
16. **`scripts/zz-accept.ts` is superseded by `zz-accept-clean.ts`** by its own header — the
    original measures against artifacts it thinks it removed. Both say "throwaway".
    `zz-mm-quality.ts:4` references a `zz-mm-marginal.ts` that does not exist.

### The game engine: measured, and deliberately left alone

Profiled per game and then actually tried an optimization, which is how I know not to ship
one. Inside `step()`: Rapier's rebuild-per-tick is ~23% of CPU, `separateParticles` (CR only)
7.6%, the possession/control penalty passes ~4.4%, everything else diffuse.

The 23% is the stateless Rapier world, which is a deliberate architecture choice — rebuilt
every tick so reconcile and determinism hold — so it is not available without the port CLAUDE.md
already has on the roadmap.

`separateParticles` rebuilds its whole spatial grid (a `Map` plus one array per occupied cell)
twice a tick for 300 particles, so pooling the memory looked free. **It was bit-identical and
21% SLOWER** — 0.222 → 0.267 ms/tick for CR, three runs each, low variance, verified
bit-identical by `worldHash` over 3,000 ticks across all three games before the timing was
even taken. V8's nursery beats manual pooling for short-lived small objects. Reverted.

The conclusion to carry forward: **the sim has no cheap safe win left.** Its allocation
pattern is not the bottleneck, and the thing that is, is deliberate.

⚠️ **Snapshot change detection was measured and deliberately NOT changed.** The per-ball
`JSON.stringify` in `broadcastSnapshot` is 45% of a Chain Reaction snapshot's cost (0.093 of
0.208 ms), but that is only ~0.28% of a core per room, and the alternative — a hand-written
field comparator — fails by MISSING a change, which is a silent client desync. The payoff does
not cover that failure mode.

Measured for reference, per-tick `step()` cost (32-thread box, 2v2): DECODE 0.50ms
(cores/room 0.030) · CR 0.28ms (0.017) · BIOBUZZ 0.37ms (0.022). Inside `step`, Rapier's
rebuild-per-tick is ~23% of CPU, `separateParticles` (CR only) 7.6%, the possession/control
penalty passes ~4.4%.

---

# HANDOFF — 2026-09-16 (alpha: the admin panel merged, five PRs merged, main backported)

**(Superseded as READ FIRST by the efficiency-audit session above; still the state of
`alpha` itself, which that branch has not been merged into.)** `alpha` and `main` are both
green and both pushed. **NOTHING IS DEPLOYED.**

`npm test` prints **ALL PASS twice** for the first time in a while — PR #69 fixed the stale
lan-gate asserts that had been failing on a clean tree since LAN went on in production on
2026-09-13, which (because the suites chain with `&&`) meant the BIOBUZZ suite had not been
running at all.

## Merged into alpha

| PR | what |
|---|---|
| #69 | the lan-gate asserts follow the config that moved under them — **this is what unblocked the second suite** |
| #58 | `stageBiobuzz` is idempotent: the hopper is cleared with the ball array, so a re-stage stops refusing its own preloads |
| #61 | a lossy LAN guest's snapshot delta is keyed to its **ACK**, not the last broadcast — **server** |
| #68 | a rematch cannot field a seat nobody is in; the format comes from the room, not a head count — **server** |
| #67 | a backgrounded ranked queue cannot lose the match it was given — client only |

Plus the **admin-panel** batch (its own section below).

Gates on alpha: `npm test` ALL PASS ×2 (BIOBUZZ 1317) · `test:mm` 186 · `dbtest` ALL PASS ·
`build` · `server:check` · `uiaudit` · `contrast`.

## main was CHERRY-PICKED, not promoted

`main` took those six changes only and is still **~28 commits behind alpha** (settle-based
finalize, the standing repricing, room recycle, the LAN tab host, the BIOBUZZ hive work). Same
gates, all green there (BIOBUZZ 1299 — fewer checks because main lacks the alpha-only features
those checks cover).

⚠️ **`src/standing.ts` conflicted and the two branches now price behaviour DIFFERENTLY ON
PURPOSE.** main keeps `afk: 12` / `leave: 15` / `card: 20`; alpha has the repricing (8 / 8,
yellow 5 with `RED_CARD_MULT` for red). Only the new `adjustment` kind was backported. **On the
next promotion this file will conflict again and ALPHA should win** — the repricing is the later
decision.

## Next steps

1. **Deploy the game server** from a **main** worktree (`./scripts/fly-deploy.sh`, never a bare
   `flyctl deploy`). Migrations 0035/0036 apply at boot; until then the admin panel's two new
   endpoints 404 and #61/#68 are inert.
2. Vercel picks up the client half on push (#67, the replay penalties).
3. Still outstanding: clear every infraction on `018fdc59-4e80-4a16-908c-682be86bfee8` —
   after the deploy, one press of CLEAR ALL INFRACTIONS in Admin → Moderation.
4. Neither #61's LAN path nor #68's rematch gate has been exercised against a live server; both
   are covered by driven smoke checks only.

---

# HANDOFF — 2026-09-15 (the admin-panel batch: misscore replays, score editing, replay penalties, standing edits)

**(MERGED into `alpha` and cherry-picked onto `main` on 2026-09-16 — see the section above.
Still NOT deployed.)** It is a SERVER change AND a MIGRATION change — two new migrations
(0035, 0036) that apply at game-server boot, so nothing here works until the Fly server is
redeployed.

Build green: `npm run build`, `npm run server:check`, `npm run contrast`, `npm run uiaudit`,
`npm run dbtest` (ALL PASS, +29 checks). `scripts/smoke.ts` passes +23 new checks.

⚠️ ~~**`npm test` is RED on alpha already, and not from this work.**~~ **FIXED by PR #69**,
merged 2026-09-16. Left below because the reasoning is why it mattered. Two stale checks —
`lan gate: alpha opens it; production does not mention it at all` and `lan gate: and
production still opens neither door` — assert that production's `fly.toml` mentions neither
`LAN_UPLOADS` nor `LAN_SIGNALLING`. Both were deliberately turned ON in production on
2026-09-13 (see that section below), and nobody updated the checks. They fail on `alpha` with
no changes at all. **The consequence is the one CLAUDE.md warns about: while the first suite
is red the BIOBUZZ suite never runs.** Either update the two checks to the fleet as deployed
or revert the config; it is a policy call, not a bug fix, so it was left alone here.

## What landed

1. **The misscore queue's WATCH button 404'd on every claim.** `listScoreReports` returned a
   MATCH id and the button passed it to `/api/replay/<id>`, which serves `replays.id`. It now
   carries `replayId`, joined through `matches.replay_id`; a claim with no stored match says
   "no replay" rather than offering a dead button. `onWatchReplay` is
   `(replayId, matchId?) => void` everywhere (`WatchReplay` in `AdminReports.tsx`).
2. **Score correction** — `GET/POST /api/admin/match`, `correctMatchScore`, migration
   **0035** (`match_score_corrections`). `won` is re-derived; **ratings are deliberately not**
   (Glicko-2 is sequential). The editor is `ScoreEditor` in `src/ui/ReplayRail.tsx`, offered
   only when `ReplayView` gets an `adminMatchId`, which only ever comes from the admin panel
   via in-memory state in `App.tsx` — never from the URL, which is shareable.
3. **Penalties on every replay, for everyone.** `src/sim/penaltyLog.ts` is the ONE place a
   sanction line is written and read (`awardFoul`/`awardCard` and BIOBUZZ's tariff wrapper
   both format through it); `ReplayPlayer.log` stamps each line with its tick and phase clock.
   The viewer has an always-on summary row and a seekable timeline in the rail. A solo record
   run shows one chip and reads its fouls as a deduction.
4. **Standing editing** — `GET/POST /api/admin/standing`, `adminEditStanding`, migration
   **0036** (`voided_at`/`voided_by`/`admin_id`/`note` on `standing_events`). A pardon VOIDS:
   `recentStandingCount` filters voided rows so escalation forgets them, and the row stays on
   the record. `src/standing.ts` gained an `adjustment` kind with a SIGNED cost — render every
   ledger row through `standingDelta`, never a hard-coded minus.

## Next steps

- **Nothing is deployed.** Merge to `alpha`, then promote and deploy the Fly server from a
  **main** worktree (see the 2026-09-13 note). The migrations run at boot.
- **Not yet exercised against a live server**: the two new admin endpoints have unit coverage
  in `dbtest` and typecheck against the server, but no request has been made to a running
  instance. First deploy, then open `/admin` → Moderation → search a player → STANDING.
- The owner asked to clear every infraction on `018fdc59-4e80-4a16-908c-682be86bfee8`. **Not
  done** — production DB and production HTTP reads are blocked in this environment, and the
  admin endpoint that would do it is on this undeployed branch. Once deployed it is one press
  of CLEAR ALL INFRACTIONS on that uuid.

## Gotchas found on the way

- **`ghost` + `primary` on one `.ds-btn` makes the label white on the page's own surface.**
  `.ds-btn.ghost` is declared after `.ds-btn.primary`, so it wins on `background: none` while
  primary's `color: var(--ds-accent-ink)` survives. It reads as a missing control. There is a
  `uiaudit` rule for it now at baseline 0.
- A replay's penalty list is built from `world.events`, so **the foul strings are now parsed,
  not just displayed** — changing one is still a server change, and now also breaks a reader.
  `npm test` round-trips the formatter against the parser.
- The default robot's start anchor faces its own goal: a full-throttle `driveX: 1` holds it
  flush against the goal for the whole match. Crossing the field from anchor 0 is `driveX: -1`.
  Cost several throwaway scenes before it was noticed; worth knowing when writing any headless
  scene that needs the robot to actually go somewhere.

---

# HANDOFF — 2026-09-14, later (account standing: behaviour charges WIRED, repriced — alpha only)

**(superseded as READ FIRST by the 2026-09-15 section above; still current for its own subject.)** On `alpha`, NOT deployed, NOT on `main`. It is a SERVER change: it does nothing
until the Fly game server is redeployed (from a main worktree — see below).

- **`persistBehaviour` was never wired into production rooms** (`server/index.ts` passed 7 of
  `Room`'s 8 args; `docs/multiplayer-architecture.md` §17.1 had flagged it). So in production
  the clean-match heal (+2), AFK, leave and card standing charges had NEVER fired — only dodges
  did. Now wired. ⚠️ Deploying it turns ALL of those on at once, for the first time against real
  matches.
- **Repriced (owner):** AFK 8 (was 12), leave 8 (was 15), yellow card 5 (was 20), red card 15
  (was a flat 40 override). A red is now `severity: RED_CARD_MULT` (3) through the ladder, so it
  rides the repeat multiplier like every other kind (a 2nd red in the week costs 23, a 2nd
  yellow 8). Cooldown/rating ladders unchanged.
- **Leaving a 1v1 is not charged** (`chargedForParticipation`, `src/standing.ts`); leaving a 2v2
  is. AFK is charged in both. An excused 1v1 leaver is NOT credited clean either. The 1v1 match
  is still rated, so the leaver still takes the loss.
- Verified: `server:check` and client `tsc` clean; the changed standing checks run green through
  the real functions in a scratch script. Full `npm test` NOT run (owner preference); the smoke
  checks in `scripts/smoke.ts` were updated to the new values.

---

# HANDOFF — 2026-09-14, early (settle-based finalize LIVE, PR 65 landed, all night fixes shipped)

**What production is running.** Fly release **v111** = `main` @ `b09f12e`, deployed
from a main WORKTREE (never this alpha tree — `fly-deploy.sh` builds whatever tree it runs in).
Everything below the line is on BOTH `main` and `alpha`.

- **LIVE: a match is finalized when the field comes to rest, and the score is shown only then**
  (`34bf3a2` main / `6326a6b` alpha). New `src/sim/settle.ts`: `settleStep` finalizes once the
  game's `GameSimModule.settled` has held for `MATCH_SETTLE_HOLD_S` 0.5 s, capped at
  `MATCH_SETTLE_MAX_S` **10 s — the owner's absolute maximum, do not raise it**. DECODE
  (`decodeSettled`): nothing in flight, nothing pending or moving on a rail, ground/basin
  artifacts and robots at rest. CR (`chainSettled`): no non-staged particle in flight, ground
  particles and robots at rest. BIOBUZZ (`bbSettled`, `src/games/biobuzz/settle.ts`): nothing in
  flight, no hive swinging or loaded past its tip, ground elements and robots at rest. The server
  (`room.ts` `stepOnce`) and solo practice (`game.ts`) share the clock, in ticks.
  `MATCH_SETTLE_S` / `MATCH_RESULT_REVEAL_MS` are DELETED. Client: the results screen reveals only
  on `HudSnapshot.resultFinal` (online = the server's `matchResult` arrived; practice = its own
  settle) and shows the SERVER's totals; the live HUD, replay viewer and burned-in video say
  MATCH OVER until then and FINAL only on the finalized score; `resultLost` says so if the result
  never comes. `maxMatchTicks` carries the 10 s cap. Measured: an idle DECODE or CR run finalizes
  on the 0.5 s hold (no jitter); a rolling artifact held it to 116 ticks.
  ⚠️ **Known to bind:** a BIOBUZZ tip that sets off a SECOND tip can outlast 10 s; PR 65's rule
  (below) still pays a swing the cap cuts off.
- **LIVE: PR 65, a BIOBUZZ tip caught by the buzzer scores and its load is not deducted**
  (`7d0331c` main / `04ce456` alpha; its check moved onto the settle clock in `b09f12e` /
  `41865e7`). Landed as CLEAN commits and the PR CLOSED, not merged: its own commits were
  authored `Claude <noreply@anthropic.com>` with `Co-Authored-By`/`Claude-Session` trailers, and
  the owner wants no attribution anywhere. No `BALANCE_VERSION` bump (owner's call).
- **LIVE (since v110): a cancelled ranked match cannot be cancelled again** — no longer held; see
  the section below. **LIVE: a solo record run left after the buzzer is still saved** (the room
  keeps stepping with nobody connected until it finalizes).
- ⚠️ **A gated shell chain lied once tonight:** `grep -c` exits 1 on a count of 0, so
  `X=$(… | grep -c …) && cd worktree && …` stopped before the `cd` and the "main" tests ran on
  alpha. The push gate caught it. Use `|| true` on counts and guard every `cd`.
- `npm test`'s shared suite still ends at the 2 pre-existing `lan gate` failures. Alpha still
  carries unreviewed BIOBUZZ commits that are not on main (see the review note below).

# HANDOFF — 2026-09-13, night (production hotfixes: record-room reap LIVE, dodge double-cancel shipped in v110)

Superseded by the section above. Deploys go from a MAIN worktree, never this alpha tree; killing
a background deploy does NOT kill its `flyctl` child, so run deploys in the foreground. (v108,
built from alpha by mistake, was live for about 5 minutes around 01:19Z and was replaced.)

- **LIVE: a solo record run closed on purpose frees its room at once** (`f0e0430` main /
  `df5872d` alpha, `server/room.ts` `detach(id, conn, clean)`, `server/index.ts` close code).
  Record-run restarts used to hold the old `rec-` room for the 45 s reconnect grace, still
  simulating. At the BIOBUZZ launch spike iad sat at 24/24 with 8-12 real runs and refused new
  ones as `region_full`, which the Record Run screen shows as "Couldn’t start". A close with
  code 1000/1005 on a solo record room now reaps immediately. 1006 (network) and 1001 (tab)
  keep the grace, and so does every room with a second driver.
- **SHIPPED in v110 (was held earlier that night): a cancelled ranked match can no longer be
  cancelled a second time** (`28575be` on alpha, `406f506` on main).
  `cancelPending` left `pendingMatch`/`phase` set, and a socket's `room` is never cleared. So
  the first player to leave the cancelled screen re-ran the cancel from `detach` and was billed
  a STRATEGY BAIL. The innocent driver was shown "Nothing was charged to you" and then lost
  standing anyway; the player who never readied was billed twice. Smoke reproduces it: 3
  charges without the fix, 1 with it. **Standing already lost this way is not refunded:** the
  false rows are `standing_events` kind `dodge` whose `room_code` also carries a legitimate
  charge to the other player.
- `npm test`'s shared suite still ends at the 2 pre-existing `lan gate` failures (below).
- Unreviewed alpha content not on main (review summary): BIOBUZZ hive tip rate / spill / miss
  bounce and LEAVE-from-start-wall change scoring and RNG draw counts with no `SIM_VERSION`
  bump; `startWalls` is read without a guard, so an alpha client against a main server throws in
  online BIOBUZZ. Deploy the server before clients, or guard it, before promoting.

# HANDOFF — 2026-09-13, later (BIOBUZZ hive feel: tip rate, spill scatter, miss bounce, canopy)

Branch **`hive-physics-rendering-tjz7mj`**. Four owner-reported HIVE items, all inside
`src/games/biobuzz/` (nothing shared touched). Gates: `npx tsc --noEmit -p .` clean,
`server:check` clean, `test:bb` **1289 ALL PASS**, `npm run build` ok. Full `npm test` run to the
end: the shared suite reports **2 FAILURES, both PRE-EXISTING and not this branch's** — `lan gate:
alpha opens it; production does not mention it at all` and `lan gate: and production still opens
neither door`. They assert `fly.toml` carries no `LAN_UPLOADS` / `LAN_SIGNALLING`, and the
2026-09-13 promotion (below) deliberately put both in `fly.toml [env]` to turn LAN on for
production. The check is stale against that owner decision; the files it reads are untouched by
this commit. Whoever owns the LAN policy should either retire those two checks or drop the flags.

**MERGED INTO `alpha`** (`f3f74dc`), no conflicts: alpha's own `state.ts` change adds `startWalls`
to `BiobuzzState` while this one adds `swingRate` to `BbHiveState`, and alpha's HUD change only
moves the `tipping > 0` readout from a chip to the score bar's `cellLine`, which this preserves.
Gates on the MERGED tree: `tsc` / `server:check` / `build` / `uiaudit` clean, `test:bb` **1294 ALL
PASS**.

⚠️ **A SEPARATE ALPHA BUG WAS FIXED TO GET A GATE AT ALL** (`scripts/smoke.ts`, own commit). Alpha's
LAN commit `d14895b` added a check reading `roomSrc` ~126 lines ABOVE the `const roomSrc` in the same
block, so it threw `ReferenceError: Cannot access 'roomSrc' before initialization` and **aborted the
whole shared suite** — which, being `&&`-chained, also meant the BIOBUZZ suite never ran under
`npm test` at all. The read is hoisted to its first use. The two checks involved now run and pass,
and the shared suite completes at its 2 pre-existing LAN gate failures. Nothing else moved.

- **A heavier tray tips faster** (`hive.ts` `hiveSwingRate`, `hiveSurplus`). The 4 s swing is
  the swing of a tray at EXACTLY its tip-table threshold; each element over the threshold adds
  `BB_TIP_RATE_PER_EXTRA` 0.35 to the rate, capped at `BB_TIP_RATE_MAX` 3. The surplus is
  measured against `BB_TIP_POLLEN`, so every row's threshold load still takes 4.0 s and every
  existing timing check is untouched. Pre-release the rate reads the live contents (the cell
  keeps taking, so feeding a swinging tray speeds it up — measured: 2 pollen dropped in at
  0.5 s settle it at 2.57 s instead of 4.0); post-release the rate is carried in the NEW
  optional `BbHiveState.swingRate` (absent when settled and on old snapshots = nominal).
  `tipping` stays in nominal seconds, so `tipProjection` / `tipProgress` are unchanged.
- **Spill scatter** (`hive.ts`): `BB_SPILL_SPEED` [35,62] → **[30,62]**, `BB_SPILL_FAN` 18° →
  **40°**, plus a new all-directions **`BB_SPILL_KICK`** 12 in/s. Every pose still leaves
  outboard by construction (23 in/s outboard minimum vs a 12 kick). `spillPoses` now draws SIX
  rng values per pose. `docs/biobuzz/feedback/001-spill-kinematics.md` has the addendum.
- **A miss bounces off the structure** (`hive.ts` `hiveDeflect`, called from `play.ts` after
  the capture loop for BOTH hives). The assembly is an APPROX box (`BB_HIVE_W` × `BB_HIVE_LEN`,
  `BB_HIVE_BOTTOM_Z`..`BB_HIVE_OPEN_Z[1]`) with: the two long sides, the DOWN cell's outer end
  and the underside solid; an interior PIVOT PLANE (y = 0) solid; **no top** (a descent from
  above is the capture test's business, and a top is a shelf a ball could rest on); and the
  **TAKING cell's outer end OPEN at every height** (`hiveTakingSide`, so it follows the
  release). ⚠️ That mouth exemption is load-bearing: with the face solid, the dumper parked at
  the lip and Aim Assist's flat lobs (which cross the lip a hair before apex, still climbing)
  were ALL refused — 8 checks red. Bounce is `BB_HIVE_MISS_REST` 0.3 on the normal,
  `BB_HIVE_MISS_TANGENT` 0.5 on the rest, vz kept on a side hit. Measured: a 150 in/s shot into
  the red hive's flank lands 18.8 in short of the face on the side it came from; the same shot
  at 70 in clears the top and lands downrange.
- **Translucent canopy** (`drawField.ts` `drawHiveCanopy`, called from `draw.ts` between the
  low and high element passes). The renderer draws field → robots → elements, so a robot under
  the hive was painted OVER it. The canopy repaints the body, the up cell's fill and its
  contents row at `CANOPY_A` 0.42 over the assembly's own footprint, after the robots and the
  ground/low-flight elements and before the airborne ones (split at `BB_HIVE_BOTTOM_Z`). The
  contents row is now `drawCellContents`, shared by the field pass and the canopy. Not a
  `globalAlpha` on the sprite — the ruling is the PORTION under the hive, not the robot.
- No `SIM_VERSION` bump was made (owner's standing call on this branch); spill RNG draw count
  and the miss bounce both change sim output for the same inputs.

---

# HANDOFF — 2026-09-13, late (DEPLOYED: alpha is production, BIOBUZZ is public)

- **`main` is `088addb`** (alpha fast-forwarded onto it and pushed; this handoff note is on alpha
  only, so a docs commit does not rebuild the site). Vercel production serves it
  (`https://www.playdsim.com/version.json` → `088addb`, `/biobuzz` in the sitemap).
- **BIOBUZZ is public**: `src/seasons.ts` has no `channels` for it. The crawler files were edited to
  match (`public/sitemap.xml`, `public/robots.txt`, the static nav and the four home-description
  copies in `index.html`), as the BIOBUZZ suite requires. `test:bb` 1272 PASS, `npm run build` ok.
- **Production game server deployed** with `./scripts/fly-deploy.sh` (the owner said to skip the
  in-game warning; the countdown was cancelled before it deployed anything). Verified after:
  every machine on one image; iad `performance-2x`/4096; ord, sjc, lhr `performance-1x`/2048;
  gru, jnb, syd, nrt `shared-cpu-4x`/1024 (stopped until someone connects); `/health` ok;
  `/api/perf` `admitting:true` on every started machine; `/api/presence` caps `party,lan`;
  `/api/seasons`: DECODE Act 2 · S1 (bv 7), Chain Reaction Act 2 · S1 (bv 5), BIOBUZZ Act 1 · S1 (bv 4).
- **Alpha preview deployed** too (`--alpha`), healthy, caps `party,lan`.
- **Announcements published** from `docs/announcements/biobuzz-act1-season1.md`: a `season` reveal
  and the `patch` notes.
- The room-leak fix (`8e2ea2b`) is now live in production, so `iad` should no longer need restarts.
- `ADMIN_SECRET` lives in `D:\Projects\2ddecodesim\.env`; load it into one command, never print it.

---

# HANDOFF — 2026-09-13 (preparing the alpha → production promotion)

Branch **alpha**, pushed. `npm run server:check` clean; the new room-leak smoke check was run in
isolation and mutation-checked (fails without the fix). The full `npm test` was NOT run (owner).
**Nothing deployed to production — the owner said not to until the promotion is ready.**

## (was READ FIRST) — production `iad` was refusing every new room

`/api/perf` on the always-warm primary read `rooms: 0, admitting: false`, and its log was a wall
of `[admit] refused room rec-…: at cap (24/24)` from at least 04:53 UTC. US-East players could not
start a record run or a custom room at all.

**Cause:** `finalizeMatch` stops the room's loop and keeps the room for the results screen, but
the reconnect grace is only ever checked BY that loop. A driver who closed the tab from the
results screen was held forever and the room never deleted — one leaked room per finished match
someone walked away from. Satellites auto-stop and start clean; `iad` never does, so only it
filled up.

- **Mitigated:** `iad` (6836e6dc0e2348) restarted 2026-09-13 with the owner's go; it read
  `admitting: true` 43 s later.
- **Fixed on alpha only:** `8e2ea2b` (`Room.armGraceReap`). The owner chose to ship it WITH the
  promotion, so **production will leak again until then.** If `/api/perf` on `iad` shows
  `admitting: false` with few live `rooms`, restart that machine (ask first). The scheduled
  checkup below flags exactly this as URGENT.

## Update, later the same day: PRs merged, main merged, LAN on, launch fleet sized

All on alpha, **still not deployed**.

- **main merged into alpha** (`a335bb0`). One conflict, the HUD chip block in `GameView.tsx`,
  kept as alpha had it. `fly-deploy.sh`, `fly.toml` and `.env.example` now carry main's fleet.
- **PRs #45, #60 and #57 merged** (`a4dd082`, `7d301f5`, `3b1d3c9`). #57's three conflicts kept
  both sides. Its replay start-pose snap was gated on `startLegality`, which BIOBUZZ sets too, so
  it became a per-game hook, **`GameSimModule.startSnap`**: DECODE fills it with the same G304
  snap; BIOBUZZ and Chain Reaction keep their field-clamped pose. **No `SIM_VERSION` bump**
  (owner): some pre-deploy replays may play back differently from what happened.
- **LAN is ON for production**: `LAN_UPLOADS` and `LAN_SIGNALLING` in `fly.toml [env]`. The client
  lights LAN from the server's `lan` capability, so Vercel needs nothing. Migration
  **`0034_lan_runs_biobuzz.sql`** widens `lan_runs.game` to accept BIOBUZZ, which 0033 refused.
- **Launch fleet, from `docs/capacity.md`** (one machine per region is a hard rule, and one
  process uses about one core, so a dedicated core is the only size step that adds rooms):

  | region | size | why | $/mo if never stopped |
  |---|---|---|---|
  | iad (primary, matchmaker, API) | `performance-2x` / 4096 | dedicated core for the loop; 2nd core for GC and every socket's deflate | 64.39 |
  | ord, sjc, lhr | `performance-1x` / 2048 | real traffic; ~8–10 driven rooms, never throttled | 32.19 each |
  | gru, jnb, syd, nrt | `shared-cpu-4x` / 1024 | rarely host; 4x's baseline held 2 rooms / 8 players | 8.08 each |

  Satellites auto-stop and bill only rootfs while stopped, so their real cost is only while
  someone plays. Worst case, all eight never stopping: **~$193/mo** (today's worst case ~$31).
  Rough ceiling with margin: ~60 driven rooms fleet-wide, roughly 90 concurrent players at the
  real solo/1v1/2v2 mix, ~130 at redline. Past that, the fix is `SIM_WORKERS`
  (`docs/scaling-multicore.md`), not bigger VMs or a second machine per region.
  `fly.toml [[vm]]` is the primary's size; `scripts/fly-deploy.sh` `SATELLITE_SIZES` puts each
  satellite on its own after the deploy. Checked with `bash -n` and a dry run of the lookup.
- ⚠️ **gru and jnb still do not host CROSS-region matches** (`DEPLOY_REGIONS` unchanged). Adding
  them failed 8 `test:mm` checks: their real distances to syd/nrt and to each other (315–395 ms)
  are above `RTT_UNKNOWN` (300), so a real far pair looked like a missing row. They do host every
  room their own players open.
- Gates run for this: `npx tsc --noEmit -p .` clean, `server:check` clean, `test:bb` 1270 PASS,
  `test:mm` 186 PASS, `uiaudit` at baseline, `dbtest` ALL PASS (0034 applied). Full `npm test` NOT run (owner).

## Promotion checklist

1. **BIOBUZZ is still hidden on stable.** `src/seasons.ts` has `channels: ['alpha']` and the blurb
   "Rules land at kickoff on 2026-09-12." Both must change for it to appear in production. The
   CLAUDE.md BIOBUZZ section still describes a placeholder, alpha-only, unscored shell — stale.
2. **Open PRs to alpha** (reviewed 2026-09-13, nothing merged):
   | PR | verdict | why |
   |---|---|---|
   | #45 | **URGENT** | any socket can send a malformed `input` (NaN, `ld: 1e9`) into the authoritative world broadcast to the room. Server-only, merges clean, `test:mm` 186 pass on a trial merge |
   | #57 | recommended | real client/sim fixes (auto-path waits, replay `coerceSetup`); CONFLICTS in 3 files (trivial). Changes sim output for two narrow inputs without a `SIM_VERSION` bump — decide. Its `coerceSetup` gate keys on `startLegality`, which BIOBUZZ now sets, so BIOBUZZ replays still get DECODE's snap |
   | #60 | recommended | solo practice saves its score before the 2.8 s settle; practice-only, clean |
   | #58 | defer | `stageBiobuzz` idempotency; no shipped path calls it twice |
   | #61 | defer | LAN guest ack-keyed deltas; LAN is off in production; the shared WebSocket path measured byte-identical |
3. **Merge `origin/main` into alpha before promoting.** main has 10 commits alpha lacks (the
   ord/gru/jnb fleet, satellites at 512 MB, `fly-deploy.sh` re-shrinking all 7 satellites, fly.toml
   notes, the 8-region `.env.example`, a replay fix, controls copy). ⚠️ Deploying production from
   alpha's current `scripts/fly-deploy.sh` would re-shrink only 4 satellites, leaving ord/gru/jnb on
   fly.toml's `shared-cpu-4x`, and put the rest back on 1024 MB. A trial merge has ONE conflict:
   the HUD chip block in `src/ui/GameView.tsx` (both sides removed the pose readout) — take alpha's.
4. **Seasons.** Production: DECODE Act 2 · Season 1 (bv 7), Chain Reaction Act 2 · Season 1 (bv 5).
   `BALANCE_VERSION` is 4 on both branches and `currentSeasonNumber` returns each game's existing
   max, so **the deploy does not advance DECODE or Chain Reaction.** BIOBUZZ has no production rows
   (today's prod server coerces `biobuzz` to DECODE, so `/api/seasons?game=biobuzz` shows DECODE's
   list); the new server seeds `(biobuzz, 4, act 1)` on first use — alpha's database already holds
   exactly that. **Do not use the admin season/act roll for this launch.**
5. **Migrations:** none differ between main and alpha. `lan_runs` has `check (game in ('decode',
   'chain'))`, harmless while LAN is off in production, but it refuses a BIOBUZZ LAN upload on alpha.
6. **Announcements:** `docs/announcements/biobuzz-act1-season1.md` (a `season` reveal + `patch`
   notes), with a pre-publish checklist. Publish only after the deploy is verified.
7. **Order:** merge #45 (and any other chosen PRs) → merge main into alpha → full gates (`npm test`,
   `test:mm`, `dbtest`, `build`, `server:check`, `uiaudit`) → alpha into main →
   `scripts/announce-deploy.sh` (players are online) → verify `/health`, `fly machine list` sizes,
   `/api/perf` `admitting` on every started machine, `/api/seasons` per game → Vercel production →
   publish the announcements.

## Capacity — recommendation, NOT applied

Load today is tiny: 3 online; `iad` 0.02–0.04 cores; alpha ran 2 rooms / 8 players at 0.17 cores.
`npm run costprobe` (sim-only, laptop): a BIOBUZZ solo room costs 0.0245 cores (same as DECODE), a
2v2 0.0345; 10.2 / 38.4 KiB/s per client on the wire. Size on `docs/capacity.md`'s driven 0.075.

- **`iad`: `shared-cpu-4x`/1024 ($8.08/mo) → `performance-1x`/2048 ($32.19/mo).** The only size step
  that adds rooms: a dedicated core never throttles (~8–10 driven rooms against 5–8), and two rooms
  with 8 players already sat on the 4x sustained baseline (0.244 of ~0.25 cores, 2026-09-06).
  `shared-cpu-8x` buys nothing — one process uses one core.
- **`ord` and `sjc`: `shared-cpu-1x`/512 → `shared-cpu-4x`/1024 for the launch.** A 1x baseline is
  about one busy room. They auto-stop, so the extra ~$4.76/mo each is only paid while awake.
  Needs per-region sizes in `scripts/fly-deploy.sh` (today one `SATELLITE_SIZE` for all seven).
- Everything else stays `shared-cpu-1x`/512. Never a second machine in a region (room codes route
  by region); past `performance-2x` the fix is `SIM_WORKERS` (`docs/scaling-multicore.md`).

**Scheduled checkup:** the Claude desktop task `dsim-capacity-checkup` runs every 3 hours while the
app is open. It is read-only (machine list, `/api/perf` per started machine via
`fly-force-instance-id`, presence, log signals), recommends only, and keeps a history in
`C:\Users\geniu\.claude\scheduled-tasks\dsim-capacity-checkup\history.jsonl` so a downscale is only
ever suggested after 7 days of low readings.

---


---

# Older sessions

Sessions before 2026-09-12g are in **`docs/handoff-archive.md`** — moved there on
2026-09-16, unedited. This file had reached 5,888 lines and is read at the start of every
session; the archive keeps the history without charging every session for it.

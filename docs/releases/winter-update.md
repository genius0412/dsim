# Winter update release (alpha → main)

Prepared 2026-12-25, checked against the 2027-01-02 build (`SIM_PATCH` 30). Nothing here has been
published or deployed.

Alpha already has `main` (`49f6fc14`) as an ancestor, so `main` fast-forwards to it. If `main` has moved
since, merge it in again and run the gates again before going on.

## 1. Owner decisions

1. **DSIM Wrapped closes on 15 January 2027, 08:00 UTC.** It only exists on alpha, so every day before
   the merge is a day production players do not see it. If the release lands after that date, cut the
   Wrapped lines from every text below. The winter decorations end with January (`src/winter.ts`): after
   that, cut their lines too.
2. **DECIDED 2026-12-25: BIOBUZZ opens Act 3 · Season 1.** Contact, fouls and the intake all changed. DECODE
   and Chain Reaction do not roll. The planned day, 26 December 2026, has passed. **Pick a new one.**
3. **Three contributors have not signed the CLA** (`CONTRIBUTORS.md`, “Merged into alpha, not signed yet”).
   They sign before the release, or their changes come out. Ranked decay, the free brief push in G408 and the
   AprilTag stickers are among them, and so are PRs 140 to 148 (BaronClaps). If decay or the free push comes out, cut its lines below.
4. **The robot importer stays on alpha** (`IMPORTER_CHANNELS` in `src/net/imported.ts`). Nothing below
   mentions it. Sandbox robots are not behind that gate and do ship.
5. **Self-updating desktop app: checked 2026-12-25.** The workflow has run twice by hand, on `alpha`: the
   19 November run failed, the 27 November one built Windows, macOS and Linux. It has never published (the
   newest release is still v0.1.3 on 1 January). The push to `main` publishes the first release by itself. Once
   `releases/latest` shows it, add the desktop line in section 4 to the release post. The installed 0.1.3 app
   has no updater, so its users install once more.

## 2. Order

Follow `docs/deploy.md`. This merge is the **server first** case in its “Deploy ORDER” section: the new server
takes every old client, and the new client needs the new server. So: maintenance window, Neon restore point,
`./scripts/fly-deploy.sh` from the merge commit (`DEPLOY_ANY_TREE=1`, for that commit only), fast-forward
`main` to it, Vercel, verify, roll BIOBUZZ, publish. The table in `biobuzz-act2.md` §3 has the commands, but its
client-first order was for Act 2 only.

- **Before the merge**, check that Vercel's Production scope has the variables `docs/deploy.md` lists for it. A
  missing one fails the build, and the old site stays up against the new server.
- **The server deploy is not optional.** Sandbox robots in rooms, G408, cards, Browse rooms, ranked decay and
  eleven migrations (`0059` to `0063` and `0065` to `0070`) are all server side.
- **Do not roll the server back once it is up** unless you must: the old server runs on the new tables, but drops the paid
  months of a supporter who deleted their account and came back.
- A client on the new build talking to the old server keeps its sandbox robot out of rooms and sends the
  last standard robot instead, so a gap between the two deploys is safe.
- **Roll BIOBUZZ into Act 3 after the server is verified, with maintenance still up**: admin console, Acts and
  seasons, BIOBUZZ, START NEW ACT; or `curl -X POST "$GS/api/admin/season/start?game=biobuzz&act=new&announce=0&secret=$ADMIN_SECRET"`.
  It cannot be undone, and it pays Act 2's podium and record badges at once. Check `/api/seasons?game=biobuzz`
  then says act 3, season 1 (production was on act 2, season 1 on 25 December). Keep maintenance up one more
  minute, so every machine sees the new act.
- **Ranked decay starts with that empty board.** `0066` gives Act 2's rows 21 days without decay, so Act 2
  closes with nothing lost. Its rules are in the BIOBUZZ note below: do not publish
  `2026-12-26-ranked-decay.md` as well.
- `BALANCE_VERSION` stays 4, `SIM_VERSION` goes 4 → 7, `SIM_PATCH` 8 → 30, `REPLAY_FORMAT` 2 → 7 and the
  terms go from 25 September to 30 December 2026. Only the Act 3 roll resets anything, and only in BIOBUZZ.
- START NEW ACT publishes its own `act` announcement, so edit that one. After a roll with `announce=0`, publish it first: title `BIOBUZZ · Act 3 · Season 1`, tagline
  `A NEW ACT BEGINS`, body “Record boards and ranked ratings start fresh. Act 2’s boards stay viewable.”
- Publish the patch notes after the deploy is verified. They are live to everybody at once.

## 3. Patch notes

Admin console, kind `patch`, tagline empty, one entry per game. Paste everything inside the fence.

### BIOBUZZ, title `BIOBUZZ · Act 3`

```markdown
# Welcome to BIOBUZZ · Act 3 · Season 1

- **Fresh record boards and ratings**, and 1v1 ratings above 1200 now drop while you are away.
- **Sandbox robots**: build the robot your team really has.
- **12 presets and fixed shooters** that set their own hood and flywheel speed.
- **Robots redrawn in 3D**, and four new venues to drive in.
- **G408 and yellow cards**, as the Team Updates have them.
- **DSIM Wrapped 2026**, until January 15.

## Before you play

- **Record boards start empty.** Ranked ratings reset and you play your placements again.
- **Act 2 is kept.** Its boards stay viewable, and its top drivers have badges to claim.
- **You can now pick up the opponent’s NECTAR, and it can cost you a card.** Saved dumpers and double turrets do, unless you add a NECTAR bar.
- **Every standard robot now fits FTC’s size rules**: 18 × 18 in to start, and 18 × 24 in with everything out. Mechanisms have to fit on the deck too. Saved robots load as the nearest build that fits.
- **A robot has one FLOWER ramp.** With a double turret and a Box Tube it has none: that robot gets a sweeper.
- **Height is now 14 to 18 in, with the launcher on top**, so a taller robot shoots from higher up.
- **On a phone or tablet, add DSIM to your home screen to play.** On iPhone and iPad, use Safari.
- **Older replays still play**, but may end differently. Board scores are unaffected.
- **You accept new terms once** when you sign in.

## Ranked decay

- **Each ranked 1v1 gives you 7 days without decay**, and you can bank up to 21. One a week keeps your rating.
- **After that you lose 1% a day of what you have above 1200.** At 1700 that is 5 points on the first day.
- **Decay stops at 250 points and never takes you below 1200.** Each ranked match wins back 50, win or lose.
- **The same opponent counts once every 14 days.**
- **You are still matched on the rating you earned.** The leaderboard shows what each player has lost, and your row shows your days left.
- **Only BIOBUZZ 1v1 decays.**

## Presets and getting started

- **12 presets**, up from 5, and new builds for the old ones. New robot shows a picture of each: filter them by what they do, pick one and play.
- **First-time setup** helps a new player pick a robot, which way is forward and a camera. Run it from Configure, under Controls.
- **New tutorial**: it marks where to go on the field and names your own controls. Run it from the same place.

## Sandbox robots

- **Choose Sandbox under Robot type** in the builder.
- **Four launchers**: backspin, no spin, topspin and deflector. Spin bends the flight, and the robot aims for it.
- **Hood travel** between any angles you set, or one fixed angle.
- **Turret travel**: continuous, or with a stop on each side.
- **Type your own numbers**: 20 to 2000 drive rpm, wheel size, 5 to 150 lb, a flywheel up to 15000 rpm, and the top speed, acceleration, turn rate and shot interval you measured.
- **Sandbox robots play** solo practice, Free drive, custom rooms and LAN. Ranked and records use standard robots, and a host can limit a room to them.

## Building

- **Fixed shooter**: no turret. Hold the fire button and the robot turns onto the HIVE, then the hood and flywheel set themselves. The StarterBot has one now.
- **Pick what the intake collects**: POLLEN only, or POLLEN + NECTAR. A single turret or fixed shooter can shoot NECTAR too, and weighs 3 lb more for it.
- **Sorters**: Auto-reverse and Pass-through take the opponent’s NECTAR in and put it back, which still counts for G408. A NECTAR bar keeps all NECTAR out while it is down.
- **Intake arm**: Fixed or Folding. A Folding one starts folded, so you can line up closer to a wall. It comes down when it has room, and in 3D it lifts half a second after your hopper fills.
- **Strafe into an element** and the intake takes it in from the side.
- **Reverse intake** is on `;` or D-pad down. The NECTAR bar is on `'` or B.

## Fouls

- **G408**: controlling the opponent’s NECTAR is a warning. A second time, holding it past 3 seconds, or scoring with it is a YELLOW CARD.
- **A brief push of their NECTAR is free.** Push it for 3 seconds and you get the warning. Push for 3 more and you get the YELLOW CARD.
- **G407**: driving through loose elements with a full hopper is free. Push them for 3 seconds and they count toward your 4.
- **G407 cards**: STRATEGIC over-possession is now a YELLOW CARD as well as a MAJOR. A third time holding five or more counts as STRATEGIC, however short.
- **G402**: taking an element from the opponent’s half in AUTO is a MAJOR.
- **Two YELLOW CARDS on one robot make a RED CARD**, which voids its alliance’s score for the match.
- **Fouls take one line on screen**, and repeats count up in it.

## 3D

- **Robots have** panelled bodies, pocketed aluminium side plates, and printed parts in your alliance’s colour or your own.
- **New venues**: Championship hall, Event stage, Basketball court and Aircraft hangar.
- **Extreme** is a new graphics preset above Ultra.
- **The driver view** stands closer to the field.
- **Enter VR** from the 3D view in a headset’s browser.

## Contact

- **You can drive closer to a FLOWER.** At an angle, a robot used to stop up to 0.7 in short of the plate.
- **Side-roller robots** no longer pop up or get thrown.
- **A parked robot** no longer turns slowly with an element jammed at its intake.

## Phones and tablets

- **Hold it sideways**, in menus and matches.
- **On a phone, Home and Play are one screen.** You can play solo during a ranked search.
- **Hide, resize or fade the touch buttons.** A hidden one stays in the match menu.
- **Connect a controller** and the touch controls go away.

## Everywhere in DSIM

- **DSIM Wrapped 2026** is on Home. Sign in to see yours.
- **Home and Play are new.** Your robot stands on the field, and every mode is one click away.
- **Full prediction is the default online**: every robot and element responds at once. To pick a lighter one, go to Configure, Network.
- **Browse rooms**: make your room Public and anyone can find it.
- **Share a room with a link.** The host can kick or ban, and a dropped connection keeps your seat for 45 seconds.
- **Competitions**: when one is open, sign up and follow its matches from Play.
- **A new room screen**: pick sides, set up bots, or switch to watching.
- **A new results screen** keeps the breakdown, the penalties and your rating change in one place.
- **Winter decorations** stay up through January. Turn them off in Configure, under Audio and visual.
- **Auto and TeleOp boards** beside Total, for records set from now on. Custom rooms can play AUTO only.
- **Pace** shows how far you are ahead of or behind your best, the world record or a replay.
- **Brake or Coast** at zero power, hold or toggle for each button, and separate drive and turn curves for sticks.
- **Friends never meet in ranked**, and rated 1v1 challenges are gone.
- **Ties** show as ties in your match history, and both drivers see a duo run.
```

### DECODE, title `DECODE · Winter update`

```markdown
# Welcome to the DECODE winter update

- **Sandbox robots**: build the robot your team really had.
- **Fixed shooters**, and a StarterBot your human player loads.
- **DSIM Wrapped 2026**, until January 15.

## Before you play

- **Boards, ratings and placements carry over**, and no foul changed.
- **On a phone or tablet, add DSIM to your home screen to play.** On iPhone and iPad, use Safari.
- **Older replays still play**, but may end differently. Board scores are unaffected.
- **You accept new terms once** when you sign in.

## Sandbox robots

- **Choose Sandbox under Robot type** in the builder.
- **Four launchers**: backspin, no spin, topspin and deflector. Spin bends the flight, and the robot aims for it.
- **Hood travel** between any angles you set, or one fixed angle.
- **Turret travel**: continuous, or with a stop on each side. Hold the fire button on a goal past a stop and the robot turns to help.
- **Flywheel**: automatic, one speed, or up to three presets you step through with Z or R3.
- **Type your own numbers**: 20 to 2000 drive rpm, wheel size, 5 to 150 lb, a flywheel up to 15000 rpm, and the top speed, acceleration, turn rate and shot interval you measured.
- **Sandbox robots play** solo practice, Free drive, custom rooms and LAN. Ranked and records use standard robots.

## Building and driving

- **Fixed shooter**: no turret. Hold the fire button and the robot turns onto the goal, then the hood and flywheel set themselves.
- **StarterBot**: tank drive, no intake. Stop in your loading zone and the human player loads one artifact every 0.4 seconds.
- **Swerve holds its ground** when it is shoved.
- **New tutorial**: it marks where to go on the field and names your own controls. Run it from Configure, under Controls.
- **Brake or Coast** at zero power, hold or toggle for each button, and separate drive and turn curves for sticks.

## Phones and tablets

- **Hold it sideways**, in menus and matches.
- **On a phone, Home and Play are one screen.** You can play solo during a ranked search.
- **Hide, resize or fade the touch buttons.** A hidden one stays in the match menu.
- **Connect a controller** and the touch controls go away.

## Everywhere in DSIM

- **DSIM Wrapped 2026** is on Home. Sign in to see yours.
- **Home and Play are new.** Your robot stands on the field, and every mode is one click away.
- **Browse rooms**: make your room Public and anyone can find it.
- **Share a room with a link.** The host can kick or ban, and a dropped connection keeps your seat for 45 seconds.
- **Competitions**: when one is open, sign up and follow its matches from Play.
- **A new room screen**: pick sides, set up bots, or switch to watching.
- **A new results screen** keeps the breakdown, the penalties and your rating change in one place.
- **Fouls take one line on screen**, and repeats count up in it.
- **Winter decorations** stay up through January. Turn them off in Configure, under Audio and visual.
- **Auto and TeleOp boards** beside Total, for records set from now on. Custom rooms can play AUTO only.
- **Pace** shows how far you are ahead of or behind your best, the world record or a replay.
- **Friends never meet in ranked**, and rated 1v1 challenges are gone.
- **Ties** show as ties in your match history, and both drivers see a duo run.
```

### Chain Reaction, title `Chain Reaction · Winter update`

```markdown
# Welcome to the Chain Reaction winter update

- **Tank drums and dumpers aim themselves** while you hold fire.
- **Sandbox robots**: a limited turret, your own mass and your own measured numbers.
- **DSIM Wrapped 2026**, until January 15.

## Before you play

- **Boards, ratings and placements carry over**, and no foul changed.
- **Tank drum and dumper scores may go up**, because their fire button now works from any heading.
- **On a phone or tablet, add DSIM to your home screen to play.** On iPhone and iPad, use Safari.
- **Older replays still play**, but may end differently. Board scores are unaffected.
- **You accept new terms once** when you sign in.

## Robots

- **Hold the fire button on a tank drum or dumper**, or a Butterfly in tank mode, and the robot turns onto the goal, then shoots.
- **Low-clearance robots with one intake** no longer park it on top of a beam.
- **Choose Sandbox under Robot type** for a turret with stops, a mass from 5 to 150 lb, your own drive rpm and wheel size, and measured top speed, acceleration and turn rate. Sandbox robots play solo practice, Free drive, custom rooms and LAN.
- **Swerve holds its ground** when it is shoved.
- **Brake or Coast** at zero power, hold or toggle for each button, and separate drive and turn curves for sticks.

## Phones and tablets

- **Hold it sideways**, in menus and matches.
- **On a phone, Home and Play are one screen.** You can play solo during a ranked search.
- **Hide, resize or fade the touch buttons.** A hidden one stays in the match menu.
- **Connect a controller** and the touch controls go away.

## Everywhere in DSIM

- **DSIM Wrapped 2026** is on Home. Sign in to see yours.
- **Home and Play are new.** Your robot stands on the field, and every mode is one click away.
- **Browse rooms**: make your room Public and anyone can find it.
- **Share a room with a link.** The host can kick or ban, and a dropped connection keeps your seat for 45 seconds.
- **Competitions**: when one is open, sign up and follow its matches from Play.
- **A new room screen**: pick sides, set up bots, or switch to watching.
- **A new results screen** keeps the breakdown, the penalties and your rating change in one place.
- **Winter decorations** stay up through January. Turn them off in Configure, under Audio and visual.
- **Auto and TeleOp boards** beside Total, for records set from now on. Custom rooms can play AUTO only.
- **Pace** shows how far you are ahead of or behind your best, the world record or a replay.
- **Friends never meet in ranked**, and rated 1v1 challenges are gone.
- **Ties** show as ties in your match history, and both drivers see a duo run.
```

## 4. DSIM Discord

Heads-up, one hour before:

```
@everyone DSIM goes down for maintenance at <time> for the winter update, for about 30 minutes. Finish your match before then. Matches already running are not cut off, but new ones can't start during the window.
```

Release post, after the deploy is verified (Discord's limit is 2,000 characters):

```
@everyone **The winter update is live.**

**Build your real robot**
Pick Sandbox in the builder and set the launcher (backspin, no spin, topspin or deflector), the hood travel, where the turret stops, the mass, and the speeds you measured on your own robot. Drive it in practice, custom rooms and LAN. Ranked stays on standard robots.

**BIOBUZZ Act 3**
• Empty record boards and fresh ratings. Act 2's boards stay viewable
• 12 presets, and fixed shooters that turn onto the HIVE and set their own hood and flywheel
• Robots redrawn in 3D, and four new venues
• Sorters, a NECTAR bar and an intake reverse
• G408 for the opponent's NECTAR, YELLOW CARDS and RED CARDS. Two yellows on one robot void its alliance's score, so read the notes before your next ranked match
• 1v1 ratings above 1200 drop while you are away. One ranked match a week keeps yours

**DECODE and Chain Reaction**
• Boards and ratings carry over
• DECODE: turret or fixed shooters, and a StarterBot your human player loads
• Chain Reaction: tank drums and dumpers aim themselves while you hold fire

**Everywhere**
• DSIM Wrapped 2026, on Home until January 15
• Phones and tablets: add DSIM to your home screen and hold it sideways. On iPhone and iPad, use Safari
• New Home, Play, room and results screens
• Browse rooms, Auto and TeleOp record boards, and pace against your best run

Full notes are in the app under Changes. Play at https://playdsim.com and tell us what breaks in #bug-reports.
```

Swap `#bug-reports` for the real channel. Once the desktop release is up, add this under **Everywhere**:

```
• The desktop app updates itself from now on. Install it once more from the Download page to get there
```

## 5. Public FTC Discord post

Check the server's self-promotion rules and post in the channel they allow.

```
**DSIM: practise driving your own robot, free, in a browser**

https://playdsim.com. Nothing to install on a computer. BIOBUZZ, DECODE and Chain Reaction.

New this week: sandbox robots. Set your launcher (backspin, no spin, topspin or deflector), hood travel, turret stops, mass, and the top speed and turn rate you measured, then drive that robot on the BIOBUZZ field in 3D.

• Gamepad or keyboard, or a phone or tablet with DSIM added to the home screen (from Safari on an iPhone)
• Solo practice, bots, custom rooms, LAN for a team meeting, 1v1 and 2v2 ranked
• Scored to the game manual, with the fouls and cards from the Team Updates
• Replays you can export as video

Tell us where it doesn't match your robot: https://discord.gg/YB4tXnx7Pj

DSIM is a community project and is not affiliated with or endorsed by FIRST.
```

## 6. Instagram (@playdsim)

Images are 1080 × 1350 and reels are 1080 × 1920. Every frame is captured from the build. Post one a
day, the reel first. No sound is added to the reels, so pick a track in the app. Three of the venues
are CC BY 4.0 models, so keep the credit line in each caption that has one. The launcher names are the
builder's own labels.

**Reel 1: sandbox robots**

```
Your robot, on the BIOBUZZ field.

Pick Sandbox in the DSIM builder and set the launcher, the hood travel, where the turret stops, the mass and the speeds you measured. Then drive it.

Free, in your browser. Link in bio.

Venue models: “Indoor Basketball Court” by nguyennghiakk, “Aircraft Hangar” by jimbogies and “Diamond Da42” by helijah (Sketchfab, CC BY 4.0).

#FTC #BIOBUZZ #FIRSTTechChallenge #robotics #DSIM
```

**Reel 2: a BIOBUZZ match in 3D**

```
BIOBUZZ in DSIM, after the winter update.

New robots, new venues, and the G408 and card rules from the Team Updates.

Free, in your browser. Link in bio.

Venue models: “Indoor Basketball Court” by nguyennghiakk, “venue stage for great events” by QuarizonStudio, “Aircraft Hangar” by jimbogies and “Diamond Da42” by helijah (Sketchfab, CC BY 4.0).

#FTC #BIOBUZZ #FIRSTTechChallenge #robotics #DSIM
```

**Post 1: the update (carousel)**

```
The DSIM winter update is live.

1. BIOBUZZ Act 3: fresh boards and ratings
2. Sandbox robots: build the one your team really has
3. Fixed shooters that set their own hood and flywheel
4. Robots redrawn in 3D
5. Four new venues

BIOBUZZ, DECODE and Chain Reaction. Free, link in bio.

Venue models: “Indoor Basketball Court” by nguyennghiakk, “venue stage for great events” by QuarizonStudio, “Aircraft Hangar” by jimbogies and “Diamond Da42” by helijah (Sketchfab, CC BY 4.0).

#FTC #BIOBUZZ #DECODE #FIRSTTechChallenge #robotics #DSIM
```

**Post 2: which launcher is yours?**

```
Backspin, no spin, topspin or deflector. Which one did your team build?

All four are in the DSIM sandbox, and each one flies its own arc. Link in bio.

Venue model: “Indoor Basketball Court” by nguyennghiakk (Sketchfab, CC BY 4.0).

#FTC #BIOBUZZ #FIRSTTechChallenge #robotics #DSIM
```

**Post 3: Wrapped** (only before 15 January)

```
Your 2026 on the field: matches, playtime, best runs.

DSIM Wrapped is on the home screen until January 15. Post your card and tag @playdsim.

#FTC #DSIM #FIRSTTechChallenge #robotics
```

DSIM is a community project and is not affiliated with or endorsed by FIRST. Keep that line in the
account's bio.

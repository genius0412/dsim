# Winter update release (alpha → main)

Prepared 2026-12-25. Nothing here has been published or deployed.

The merge is done and tested on the working branch, with `main` at `49f6fc14` as a parent, so `main`
fast-forwards to it. It is alpha plus main's 10 × 10 in BIOBUZZ chassis floor. If `main` has moved since,
merge it in again and run the gates again before going on.

## 1. Owner decisions

1. **DSIM Wrapped closes on 15 January 2027, 08:00 UTC.** It only exists on alpha, so every day before
   the merge is a day production players do not see it. If the release lands after that date, cut the
   Wrapped lines from every text below.
2. **DECIDED 2026-12-25: BIOBUZZ opens Act 3 · Season 1.** Contact, fouls and the intake all changed. DECODE
   and Chain Reaction do not roll. Planned release day: 26 December 2026.
3. **The robot importer stays on alpha** (`IMPORTER_CHANNELS` in `src/net/imported.ts`). Nothing below
   mentions it. Sandbox robots are not behind that gate and do ship.
4. **Self-updating desktop app: checked 2026-12-25.** The workflow has run twice by hand, on `alpha`: the
   19 November run failed, the 27 November one built Windows, macOS and Linux. It has never published. The
   push to `main` publishes the first release by itself. Once `releases/latest` shows it, add the desktop
   line in section 4 to the release post. The installed 0.1.3 app has no updater, so its users install once more.

## 2. Order

Follow `docs/deploy.md` and the table in `biobuzz-act2.md` §3: maintenance window, Neon restore point,
merge, Vercel, then `./scripts/fly-deploy.sh` from a `main` worktree, then verify, then publish.

- **The server deploy is not optional.** Sandbox robots in rooms, G408, cards, Browse rooms and six
  migrations (`0059` to `0063`, and `0065`) are all server side.
- A client on the new build talking to the old server keeps its sandbox robot out of rooms and sends the
  last standard robot instead, so the gap between the two deploys is safe.
- **Roll BIOBUZZ into Act 3 after the server is verified, with maintenance still up**: admin console, Acts and
  seasons, BIOBUZZ, START NEW ACT; or `curl -X POST "$GS/api/admin/season/start?game=biobuzz&act=new&announce=0&secret=$ADMIN_SECRET"`.
  It cannot be undone, and it pays Act 2's podium and record badges at once. Check `/api/seasons?game=biobuzz`
  then says act 3, season 1 (production was on act 2, season 1 on 25 December). Keep maintenance up one more
  minute, so every machine sees the new act.
- `BALANCE_VERSION` stays 4, `SIM_VERSION` goes 4 → 7, `SIM_PATCH` 8 → 21 and `REPLAY_FORMAT` 2 → 6. Only
  the Act 3 roll resets anything, and only in BIOBUZZ.
- After the roll, publish an `act` announcement first: title `BIOBUZZ · Act 3 · Season 1`, tagline
  `A NEW ACT BEGINS`, body “Record boards and ranked ratings start fresh. Act 2’s boards stay viewable.”
- Publish the patch notes after the deploy is verified. They are live to everybody at once.

## 3. Patch notes

Admin console, kind `patch`, tagline empty, one entry per game. Paste everything inside the fence.

### BIOBUZZ, title `BIOBUZZ · Act 3`

```markdown
# Welcome to BIOBUZZ · Act 3 · Season 1

- **Sandbox robots**: build the robot your team really has.
- **Fixed shooters** that set their own hood and flywheel speed.
- **Robots redrawn in 3D** with panelled bodies, pocketed aluminium side plates, shooters and intakes and true-to-life wheels, and four new venues to drive in.
- **Every part sits on the robot**: turrets, dumpers and Box Tubes stand whole on the deck, so some layouts need a bigger chassis. Your saved robots move to the nearest one that fits.
- **G408 and yellow cards**, as the Team Updates have them.
- **DSIM Wrapped 2026**, until January 15.

## Before you play

- **BIOBUZZ opens Act 3 · Season 1.** Record boards start empty. Ranked ratings reset and you play your placements again.
- **Act 2 is kept.** Its boards stay viewable under Act 2 · Season 1, and its top drivers have badges to claim.
- **You can now pick up the opponent’s NECTAR, and it can cost you a card.** See G408 below. Saved dumpers and double turrets collect both elements, so add a sorter if you don’t want theirs.
- **A robot has one FLOWER ramp.** A saved robot with a ramp on two sides keeps one.
- **A robot’s height is now real.** It is 14 to 18 in, and the launcher sits on top, so a taller robot shoots from higher up. A saved robot under 14 in becomes 14 in.
- **Every standard robot fits FTC’s size rules**: 18 × 18 in to start, and 18 × 24 in with everything out. A saved robot that was too big loads at the nearest size that fits.
- **Every standard robot can be built from 8 motors and 8 servos**, FTC’s limit. The builder shows both counts and greys out a part that would go over. A saved robot that was over loads without its sorter, folding intake or second intake, or on mecanum.
- **Set hood angles and one-speed wheels are for sandbox robots now.** A saved fixed shooter with either one sets both itself. To keep your own, switch it to Sandbox and set them again.
- **Older replays still play.** Some show a note that the ending may land differently. Scores on the boards are unaffected.
- **You accept the updated terms once** when you sign in.

## Presets and getting started

- **New robot** opens a page of presets with a picture of each. Filter them by what they do, pick one and play.
- **BIOBUZZ has 12 presets**, up from 5, each tuned by playing full matches. Every preset in every game can play ranked.
- **First-time setup** asks for your game, your robot, which way is forward and your camera, and shows your controls. Run it again from Configure, under Controls.
- **The robot page has two halves**: Pick a robot, and Build.

## Sandbox robots

- **Choose Sandbox under Robot type** in the builder. A standard robot stays a few picks; a sandbox robot opens the rest.
- **Four launchers**: backspin, no spin, topspin and deflector. Spin bends the flight, and the robot aims for it.
- **Hood travel** at any angles you set, or one fixed angle. The no spin launcher starts at 45° to 70°.
- **Turret travel**: continuous, or limited with a stop you set on each side.
- **Type any number**: drive speed from 20 to 2000 rpm, your own wheel size, 5 to 150 lb, a flywheel up to 15000 rpm, and what you measured for top speed, acceleration, turn rate and shot interval.
- **Sandbox robots play** solo practice, Free drive, custom rooms and LAN. Ranked and records use standard robots.
- **Hosts can limit a room** to standard robots.

## Building

- **Fixed shooter**: a launcher with no turret. Hold the fire button and the robot turns onto the HIVE, then the hood and flywheel set themselves for the range.
- **Intakes choose what they collect**: POLLEN only, or POLLEN + NECTAR.
- **Sorters** deal with the opponent’s NECTAR: Auto-reverse, Pass-through or a NECTAR bar.
- **The intake collects from its sides.** Strafe into an element and the roller takes it in, on every mount. It has to touch the wheels.
- **The intake really folds and lifts in 3D.** It starts folded, so you can line up closer to a wall. It comes down when it has room, and lifts half a second after your hopper fills.
- **A parked robot stays parked.** An element jammed at the intake no longer turns it slowly by itself.
- **Reverse intake** is on `;` or D-pad down. The NECTAR bar is on `'` or B.
- **The StarterBot preset** is now a fixed shooter on 6WD tank.

## Fouls

- **G408**: controlling the opponent’s NECTAR is a warning. A second time, holding it past 3 seconds, or scoring with it is a YELLOW CARD.
- **G407**: STRATEGIC over-possession is a MAJOR and a YELLOW CARD. A third time holding five or more counts as STRATEGIC, however short.
- **G402**: taking an element from the opponent’s half in AUTO is a MAJOR.
- **Two YELLOW CARDS make a RED CARD**, which voids your alliance’s score for the match.

## 3D

- **Robots are redrawn** with panelled bodies, pocketed aluminium side plates, shooters and intakes, and mecanum wheels modelled on the real ones. High and above show the most detail.
- **Intakes fold up** to start the match, drop when it begins, and lift again when the hopper is full.
- **POLLEN intakes have vector wheels at the ends.** POLLEN + NECTAR intakes have large gecko wheels on a stage that rides up over each element.
- **Each sandbox launcher has its own mechanism**, and elements in the air turn the way it spins them.
- **Printed parts match your alliance**, or your own colour once you pick one.
- **New venues**: Championship hall, Event stage, Basketball court and Aircraft hangar.
- **Extreme** is a new graphics preset above Ultra.
- **The driver view** stands closer to the field, at your eye height.
- **Enter VR** from the 3D view in a headset’s browser.

## Contact

- **Robots meet a FLOWER at its real outline.** A corner used to get 0.7 in closer than the real plate allows.
- **Side-roller robots no longer pop up or get thrown** when they are pushed.
- **Swerve holds its ground** when it is shoved.

## Everywhere in DSIM

- **DSIM Wrapped 2026** is on the home screen until January 15. Sign in to see yours.
- **Full prediction is the default.** Your robot, the others and the elements all respond at once online. Auto is gone; Balanced, Light and Off are still in Settings › Network.
- **Browse rooms**: make your room Public and anyone can find it.
- **A new room screen**: pick seats and sides, add bots, and watch without reconnecting.
- **A new results screen**: your score counts up, and the breakdown, the penalties and your rating change stay on it.
- **Winter decorations**: snow, string lights and trees on the site and round the field through the end of January. Turn them off in Configure, under Audio and visual.
- **Auto-only runs** in custom rooms, and Auto and TeleOp boards beside Total for records set from now on.
- **Pace**: see how far ahead or behind you are of your best, the world record or a replay.
- **Brake or Coast** at zero power.
- **Hold or toggle** for every button, with separate drive and turn curves for sticks.
- **Friends are never matched against each other in ranked.** Rated 1v1 challenges between friends are gone.
```

### DECODE, title `DECODE · Winter update`

```markdown
# Welcome to the DECODE winter update

- **Sandbox robots**: build the robot your team really had.
- **Fixed shooters** that set their own hood and flywheel speed.
- **A StarterBot preset** with no intake, loaded by its human player.
- **DSIM Wrapped 2026**, until January 15.

## Before you play

- **Boards, ratings and placements carry over**, and no foul changed.
- **Set hood angles and one-speed wheels are for sandbox robots now.** A saved robot with either one sets both itself. To keep your own, switch it to Sandbox and set them again.
- **Older replays still play.** Some show a note that the ending may land differently. Scores on the boards are unaffected.
- **You accept the updated terms once** when you sign in.

## Sandbox robots

- **Choose Sandbox under Robot type** in the builder. A standard robot stays a few picks; a sandbox robot opens the rest.
- **Four launchers**: backspin, no spin, topspin and deflector. Spin bends the flight, and the robot aims for it.
- **Hood travel** at any angles you set, or one fixed angle. The no spin launcher starts at 45° to 70°.
- **Turret travel**: continuous, or limited with a stop you set on each side. Hold the fire button on a goal past a stop and the robot turns to help.
- **Flywheel**: automatic, one speed, or up to three presets you step through with Z or R3.
- **Type any number**: drive speed from 20 to 2000 rpm, your own wheel size, 5 to 150 lb, a flywheel up to 15000 rpm, and what you measured for top speed, acceleration, turn rate and shot interval.
- **Sandbox robots play** solo practice, Free drive, custom rooms and LAN. Ranked and records use standard robots.

## Building

- **Turret or fixed.** A fixed shooter turns the whole robot onto the goal while you hold fire, then sets its hood and flywheel for the range.
- **StarterBot**: tank drive, no intake. Stop in your loading zone and the human player loads one artifact every 0.4 seconds.

## Driving

- **Swerve holds its ground** when it is shoved.
- **Brake or Coast** at zero power.
- **Hold or toggle** for every button, with separate drive and turn curves for sticks.

## Everywhere in DSIM

- **DSIM Wrapped 2026** is on the home screen until January 15. Sign in to see yours.
- **BIOBUZZ is now the first game** a new player sees. Yours stays on the game you last played.
- **Browse rooms**: make your room Public and anyone can find it.
- **A new room screen**: pick seats and sides, add bots, and watch without reconnecting.
- **A new results screen**: your score counts up, and the breakdown, the penalties and your rating change stay on it.
- **Winter decorations**: snow, string lights and trees on the site and round the field through the end of January. Turn them off in Configure, under Audio and visual.
- **Auto-only runs** in custom rooms, and Auto and TeleOp boards beside Total for records set from now on.
- **Pace**: see how far ahead or behind you are of your best, the world record or a replay.
- **Friends are never matched against each other in ranked.** Rated 1v1 challenges between friends are gone.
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
- **Older replays still play.** Some show a note that the ending may land differently. Scores on the boards are unaffected.
- **You accept the updated terms once** when you sign in.

## Robots

- **Hold the fire button on a tank drum or dumper** and the robot turns onto the goal, then shoots. A Butterfly in tank mode does the same.
- **Low-clearance robots with one intake** no longer park it on top of a beam.
- **The HUD no longer calls a catalyst in reach** when only a catapult throw is available.
- **Choose Sandbox under Robot type** for a turret with stops, a mass from 5 to 150 lb, your own drive rpm and wheel size, and measured top speed, acceleration and turn rate. Sandbox robots play solo practice, Free drive, custom rooms and LAN.

## Everywhere in DSIM

- **DSIM Wrapped 2026** is on the home screen until January 15. Sign in to see yours.
- **Browse rooms**: make your room Public and anyone can find it.
- **A new room screen**: pick seats and sides, add bots, and watch without reconnecting.
- **A new results screen**: your score counts up, and the breakdown, the penalties and your rating change stay on it.
- **Winter decorations**: snow, string lights and trees on the site and round the field through the end of January. Turn them off in Configure, under Audio and visual.
- **Auto-only runs** in custom rooms, and Auto and TeleOp boards beside Total for records set from now on.
- **Pace**: see how far ahead or behind you are of your best, the world record or a replay.
- **Brake or Coast** at zero power, and hold or toggle for every button.
- **Friends are never matched against each other in ranked.** Rated 1v1 challenges between friends are gone.
```

## 4. DSIM Discord

Heads-up, one hour before:

```
@everyone DSIM goes down for maintenance at <time> for the winter update, for about 30 minutes. Finish your match before then. Matches already running are not cut off, but new ones can't start during the window.
```

Release post, after the deploy is verified:

```
@everyone **The winter update is live.**

**Build your real robot**
Pick Sandbox in the builder and set the launcher (backspin, no spin, topspin or deflector), the hood travel, where the turret stops, the mass, and the speeds you measured on your own robot. Drive it in practice, custom rooms and LAN. Ranked stays on standard robots.

**BIOBUZZ Act 3**
• Fixed shooters that turn onto the HIVE and set their own hood and flywheel
• Robots redrawn in 3D, with intakes that fold, drop and lift, and four new venues
• Sorters, a NECTAR bar and an intake reverse
• G408 for the opponent's NECTAR, YELLOW CARDS and RED CARDS. Two yellows void your score, so read the notes before your next ranked match

**DECODE and Chain Reaction**
• DECODE: turret or fixed shooters, and a StarterBot your human player loads
• Chain Reaction: tank drums and dumpers aim themselves while you hold fire

**Everywhere**
• DSIM Wrapped 2026, on the home screen until January 15
• Full prediction is on by default, so online feels like practice
• Browse rooms, Auto and TeleOp record boards, and pace against your best run

BIOBUZZ opens Act 3 with empty record boards and fresh ratings. Act 2's boards stay viewable. DECODE and Chain Reaction carry over. Full notes are in the app under Changes. Play at https://playdsim.com and tell us what breaks in #bug-reports.
```

Swap `#bug-reports` for the real channel. Once the desktop release is up, add this under **Everywhere**:

```
• The desktop app updates itself from now on. Install it once more from the Download page to get there
```

## 5. Public FTC Discord post

Check the server's self-promotion rules and post in the channel they allow.

```
**DSIM: practise driving your own robot, free, in a browser**

https://playdsim.com. No install. BIOBUZZ, DECODE and Chain Reaction.

New this week: sandbox robots. Set your launcher (backspin, no spin, topspin or deflector), hood travel, turret stops, mass, and the top speed and turn rate you measured, then drive that robot on the BIOBUZZ field in 3D.

• Gamepad, keyboard or phone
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

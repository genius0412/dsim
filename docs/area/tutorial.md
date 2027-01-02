<!-- governs: src/tutorial/**, src/games/biobuzz/tutorial.ts, src/games/decode/tutorial.ts, src/render/tutorialMarker.ts, src/ui/TutorialCard.tsx, src/ui/tutorial.css -->
# The TUTORIAL (`src/tutorial/`, content in `src/games/<id>/tutorial.ts`)

A tutorial is a scripted solo practice: a list of STEPS, each a staged field, a goal predicate
over the world, a hint naming the player's own bound keys, and a step card in the HUD band. The
ENGINE is shared and DOM-free; the CONTENT is per game, on `GameModule.tutorial`.

⚠️ **STAGING IS WORLD CONSTRUCTION, NEVER A MID-RUN TELEPORT.** `docs/area/netcode.md` states the
invariant solo practice depends on: a run is fully SIM-DRIVEN so `{seed, setups, commands}` alone
reproduce it. So a step's `stage(world)` is applied to a world that has just been built, at tick 0,
before the robot may move — the same moment `stageBiobuzz` lays the field out. A step that does
not `continues` from the one before it, a Skip and a Reset **REBUILD** the world and stage that
step, exactly as `startMatch`/`restart` do (`GameController.rebuildForTutorial`). A step marked
`continues` gets NO stage call when the player reaches it by playing: the same world keeps
stepping, which is not a teleport because nothing is written. Everything else follows from that:

⚠️ **THE PLAYER SETS THE PACE (rebuilt 2026-12-26; owner: "so fast, so glitchy, people dont end up
knowing a thing").** Measured on the old one: six steps took 7-8 s of input, each rebuilt the world
on the tick its predicate went true, and a key still held from one step completed the next. Now:

- **SUCCESS IS HELD.** The tick a predicate goes true (after `settleS`, so a drive-through does not
  count) the runner latches `success`, the chime plays, and the SAME world keeps stepping. The card
  shows the tick, `why` (what the action scores, one line) and Next. Nothing else changes.
- **THE START CONTROL IS THE CARD'S** (`TutorialRunner.start`; a tutorial never calls `startMatch`). On
  a done step it is NEXT, as the button is, ignored for `TUTORIAL_MIN_HOLD_S` so the press that finished
  the step cannot dismiss it. On an active step it SKIPS when held `TUTORIAL_SKIP_HOLD_S`: a hold,
  because a tap a moment too early must cost nothing, and only a press made on that step counts.
- **WHERE NEXT GOES.** Into a `continues` step it advances at once, and such a step also flows by
  itself after `TUTORIAL_FLOW_S`, or the step's own `flowS` where its reason line is long
  (BIOBUZZ's shoot step). Into any other step the card goes to `leaving`, the field fades
  behind `.ds-tut-veil` for `TUTORIAL_LEAVE_S`, and the rebuild happens under the fade. The veil is
  OPAQUE: every scrim tried let the robot's jump show through. The last step never rebuilds: the
  finished card sits over the world the player just drove.
- **A REBUILD ARMS THE HELD-INPUT MASK** (`Input.suppressHeld`): whatever is held at that moment
  reads as released until it is physically released. Without it a held W or Space drove the new
  world from tick 0 and finished its step unseen. The mute is AT THE SOURCE (`Keyboard.muteHeld` by
  key, `GamepadInput.muteHeld` by button and stick, the touch pad by control), never on the merged
  command, and it ends only on a release that was seen or a fresh press: not on blur, a pad dropout or
  an unplug. A pad START or Restart already down on an input's FIRST read is not a press either: it was
  made on the screen before.
  ⚠️ A stick counts as held only past `muteStick` (deadzone + 0.1, at least 0.25), never the bare
  deadzone: a worn stick resting at 0.14 against 0.12 was muted at rest and never came back. The touch
  sticks take the same 0.25 (`TOUCH_HELD`): at 0.05 a resting thumb was muted.
- **SKIP, RESET, THE HUD'S RESET AND THE RESTART KEY ALL FADE FIRST** (`TutorialRunner.skip()` /
  `reset()`); nothing rebuilds the world in view.
- **A STEP REACHED BY FLOW CANNOT LATCH IN ITS FIRST `TUTORIAL_MIN_SHOW_S`**, so its card is read.
- **A LESSON RUNS WITH AUTO-FIRE OFF** (`tutorialAssists`, `GameView.tsx`), whatever the player's own
  setting: DECODE's robots ship with it on and it fired the preload and ticked the Score step for a
  player who had pressed nothing. Their other assists are theirs. When the lesson is left the SETTINGS get
  Auto-fire back at once (`assistsAfterTutorial`, `tutorialExit`), so RESET uses it, but the robot on the
  field gets it on the player's next new press of fire (`AutoFireReturn`): on "Keep driving" itself a
  DECODE robot emptied its hopper from outside a launch zone.
  ⚠️ A key held through a window switch comes back as AUTO-REPEAT. It drives, but it is not a press:
  anything that waits for a NEW press of fire asks `InputManager.fireHeldOver` (`Keyboard.heldOver(key)` and
  `GamepadInput.heldOver(action)`: a pad button comes back the same way). A Toggle is flipped by a real press only.
  The pad's own edges (Flip, Park, Start, Restart) ask `heldOver` too, and a held-over button is `aged` in the
  chord resolver: as a combo's prefix it waited a second time and came back as a new press, or as a tap when let go.
- **EVERY STEP HAS A MARKER ON THE FIELD** (`TutorialStep.target`, `render/tutorialMarker.ts`): a ring
  or a zone, a label, and a dotted lead from the robot. Canvas ink, so it does not theme. A counted
  step shows its tally (`progress`), and `coach(world)` may replace the hint with what is wrong right
  now ("Out of pollen. Drive over more ...").
  - ONE DRAWING FOR BOTH VIEWS, in CSS PIXELS, through one projection (`drawTutorialMarker`). Never
    size its text in field inches: 4.6 in is about 11 px on a sideways phone.
  - A LABEL HAS EIGHT PLACES (four sides, four corners) AND A MEMORY: it leaves a side that the card, an
    edge, the robot, a touch control, a HUD chip or the other label takes at once, returns only with 16 px
    to spare and after the side has been free for 1 s (`RETURN_MS`: a stick's base floats to the thumb, and
    the label moved with every tap), and changes by fading, never by sliding over the robot. One the card
    has pushed down past its shape has lost its place too. With no place free it fades out under a control,
    never stands behind it (`soften`). Anything new that can cover a label belongs in `room()`.
  - THE BOXES IT KEEPS OFF ARE READ FROM THE DOM (`MARKER_KEEP_OFF` in `renderer.ts`; add any new HUD element
    drawn over the canvas): at once when the canvas changes size, every 50 ms for 0.4 s, then twice a
    second. Never per frame.
    The `aim` label also keeps off the main target's own shape (`mark`), but stays on it rather than fade out.
  - THE CARD MAY BE AT EITHER END OF THE SCREEN (`cardLow`, `offCard`): a shape it covers gets its name on the
    open side with the arrow pointing back. The renderer re-reads the card's box at once only when the target's
    LABEL changes, so a card that changes ends in the middle of a step does it together with a new label.
  - A ZONE IS OUTLINED AT THE SIZE THAT COUNTS (`zonePad`): players stopped on a padded outline and nothing
    happened. Only a strip under 8 in wide is grown (3 in), and its step's `done` tests the grown one (garden).
  - A `lane`'S LABEL IN 3D goes on the outer side, then over the far end, then the inner side; 2D has the two
    sides only.
  - THE LEAD'S DOTS ARE SPACED FROM THE TARGET. From the robot, every dot shifts with each inch driven.
  - `via` BENDS THE LEAD round what the robot would hit, so put corners where it really passes. A
    corner is dropped within 3 in of the leg after it (14 cut through the hive frame). In BIOBUZZ's
    `lead()` the clearance test and the corner stand-off are ONE number: with two, a bend appears off
    the straight line and flickers.
  - `aim` is something to look at, never a place to drive to ("Your hive", "Your goal": the two are
    alike and one is theirs). Its label gives way to the main one, and fades with the last of its ring at
    the canvas edge. `aim.z` is how high the 3D view draws the ring, facing the camera (BIOBUZZ's `UP_CELL_Z`:
    on the floor it read as a second place to drive to); 2D ignores it.
  - THE SHOT PATH IS HIDDEN FOR THE WHOLE LESSON, Done and fades too, except while the step's `shot(world, id)`
    is true (`TutorialRunner.hidesShot`, passed to `Renderer.setTutorialTarget`, which tells a scene that loads
    late). A new shooting step must give one, and its `cueIdle` asks the same question.
  - `edges` LIGHTS THE ROBOT'S INTAKE EDGES in both views in one fixed green, and copy calls that "the green side": a line that
    says it needs the edges on the same condition. BIOBUZZ's turn step always; both collect steps and BIOBUZZ's
    shoot step while `turn` says so. They go out with the marker on Done, so a reason line says "was green".
- ⚠️ **TURN ADVICE GOES THROUGH `TutorialStep.turn(world, id, on, ctx)`**, never a bare angle test in `coach`:
  at the limit that blinked several times a second. The runner asks every sim tick, holds a change for
  `TUTORIAL_STEADY_S` (0.5 s) and hands the held answer to `coach`, `target` and `cueIdle` as their last
  argument, so line and edges change together, and `target` gets false until `coachS`. `on` is the answer in
  force: let go at a looser limit (60 degrees on, 50 off). Every OTHER line is a live read ("Out of
  pollen", "Your nectar is gone"), so test it independently of `turn`.
  - The steadying does NOT wait for a cause to last: one tick of it shows the line for 0.5 s. A test that reads
    speed needs its own delay (`PAUSE_S`, or a strafing player who lets go for a moment is told to turn).
  - BIOBUZZ's garden and park steps tell a robot-view driver to turn along the dots (`offLead`): by the lead's
    first leg, and quiet while the robot is going that way however it faces.
  - DECODE's pick-up step gives none while ANY loose artifact is just ahead of the intake (`oneAhead`): the marker
    may be on another. A check scene for its turn line must clear the spike rows first.
  - A coach line takes the hint's place, so `coachS` leaves time to read the hint (three words a second) wherever
    the line can be true from the start and does not say the same thing.
- ⚠️ **A LINE OR MARKER WITH A LIMIT NEEDS TWO OF THEM.** One distance for on and off flickers in a rough
  player's hands: "Drive to the marker first" comes at 26 in and goes at the spot (`farFromSpot`), and a
  marker leaves the ball it is on only for one enough nearer (`KEEP_IN`: 8 in in BIOBUZZ, 3 in DECODE,
  measured, and more of DECODE's worst lessons ran long at 8). Such a memory is keyed on the WORLD (a Reset
  starts clean) and `done` never reads it.
- **UNDER 3D PHYSICS A BALL THAT IS BUMPED OR RIDING UP AN INTAKE IS `flight`** for a few ticks, with no `by`.
  A marker that asked for `ground` flashed up across the field and came back (`loose`).
- **DECODE: FIRE STILL HELD IN THE PICK-UP STEP SHOOTS EACH ARTIFACT STRAIGHT OUT**, and the tally sat at 0 / 3 with
  no reason given. A shot since the step opened brings "Let go of SPACE" for `SHOT_S` (`shootsAway`), ahead of the
  turn line and its edge. A toggle's line has to stay true after the press that ends it. The hand-loading step
  has it too, and says when the human player has none left.
- **AN EMPTY HOPPER WITH SHOTS IN THE AIR IS NOT OUT OF ANYTHING.** The shoot steps keep their marker
  and do not say "out" until the last shot lands; the old one sent players off for more while the
  tipping shot was still flying. BIOBUZZ far from the marker keeps "Drive to the marker first" for that time: the
  hint under it flashed "Hold SPACE" at an empty robot. Once dry, the touch cue stops pulsing SHOOT (`cueIdle`).
- **EVERY BUILD NEEDS A WAY OUT OF A STEP.** A DECODE robot with no intake that has missed with
  everything is sent to its loading zone, not to an artifact it can only shove. A BIOBUZZ tank with
  its intakes on its sides is staged ALONGSIDE the pollen row and collects in passing, with no turn
  coach (`sideOnlyTank`, `SIDE_REACH`; the band that works is about an inch wide, so re-measure it if
  the side intake moves), and is not offered the retrieve step, which it could never finish. Once it has
  missed one the card says to drive close PAST the pollen (`PASS_LINE`), in the collect and shoot steps: "turn
  your intake to it" is wrong for it, since a tank that has turned its side to a ball cannot reach it.
- ⚠️ **A MARKER IS WHERE TO DRIVE, AND FOR A BUILD THAT COLLECTS IN PASSING THAT IS NOT WHERE THE POLLEN IS.**
  The dotted lead ends at the middle of the target, and a player goes where it ends. BIOBUZZ's side-intake tank
  had the row's own lane, 14 to 17 degrees off its nose, under "Drive over the yellow balls": following either
  rammed the row inside 0.7 s. Its lane is now the one it DRIVES (`passY`, `pollenLane`): 2 x (`sideReach` + 3)
  wide (24 to 28 in for a 14 to 18 in chassis), its middle on the staged line, the row just inside one edge,
  still labelled Pollen. Its hint says "Drive
  straight ahead, close past the yellow balls".
  - FORWARD ONLY TAKES ALL FOUR, at any stick from 0.2 to 1, in taps or ramped, both physics (0.8 to 2.6 s).
    ANY TURN INPUT LOSES THE PASS: the turn control 0.05 off centre, or one 2-tick tap, leaves 0 to 3 of 4. So
    nothing in that step may ask this build to steer. On the default drive style a tank's turn is its own
    control on every device (`arcadeTank(driveY, rotate)`), so a hand that only pushes forward gives none.
    NOT MEASURED: "One side each", where two keys pressed a tick apart, or two sticks not pushed alike, are a
    turn input.
  - Scripted, lessons still collecting at 90 s of 60: a driver that holds the lane, 3D 21 to 0 and 2D 8 to 1,
    medians 2 to 5 s. One that steers at the lane's middle with the fuzz's rough hand, 3D 21 to 12 and 2D 8 to
    14: the lane does not help a hand that weaves.
  - ⚠️ **ONCE IT HAS MISSED, ITS LINE NAMES RESET** (`passLine`, 2026-12-27): "Your intakes are on your sides.
    Drive close past the pollen, or press R to reset." (the player's own key or button; "or use Reset step." on
    touch and with no key bound). Reset lays the row again beside the robot, and forward only takes it inside
    3 s. Scripted, 60 lessons each, a driver that reads the card and uses Reset once told: still collecting at
    90 s, 3D 9 to 0 and 2D 7 to 0; from being told to done, 20.5 to 5.5 s and 11.9 to 5.8. A ramp, 3D: 15 to 0.
    A driver that ignores the line is where it was.
    - NOT FOR SIDE ROLLERS (`passTakesRow`): under 3D physics their straight pass leaves one behind in about
      half, however straight. Sent to Reset they reset up to 12 times a lesson and 24 of 53 never finished.
      They keep "not at it". A lane check drives all three intakes straight and holds the line to the result.
    - THE LINE WAITS 4.5 s FOR THIS BUILD (`PASS_READ_S`): it takes the hint's place, a pass is lost half a
      second in, and the hint is 13 words. So `TutorialStep.coachS` may be a function of the build.
    - The shoot step's two lines for this build name Reset too, whatever its intake: Reset there hands back
      a full hopper with the shooting spot straight ahead.
  - `TutorialStep.hint(ctx, spec)` gets the robot, for a line that differs by build. `coach` is too late for
    it: `coachS` is when the player acts. Check such a line through `TutorialRunner.view`: asked of the step
    alone, the check passed with the runner still calling `hint(ctx)`.
  - Measured and not kept: a nearer, tighter row does not widen the band, and a spin on the spot takes pollen
    only in patches.
  - `scratch/wf12/fuzz4.ts` reads "close past" as a pass a side's width from the marker: right over a ring,
    wrong over a lane. `scratch/wf20/bb-sidetank-verify/fuzz8.ts` drives the lane (`LANE=`, `WOBK=`, `PASSWOB=`).
- **THE 3D CAMERA CUTS ON A WORLD SWAP** (`renderCameras.ts`, `world.tick` going backwards): the
  chase camera used to ease across the field from the old robot to the new one.
- ⚠️ **THE CARD COVERS THE FAR END OF THE FIELD, WALL TO WALL, IN EVERY FLAT VIEW. NOTHING A LESSON POINTS AT
  MAY BE UNDER IT.** Lower edge, in the player's own frame (BIOBUZZ): about x = -25 at 568x320, -32 to -33 at
  667x375, -34 to -36 at 844x390 and -35 on a 1280x720 desktop in 2D. Only the desktop 3D camera takes an inset
  for the card. So BIOBUZZ's pollen row is on the driver's half (`POLLEN_SPOTS`, `COLLECT_X`), and a `lane`
  target's label stands BESIDE the lane in 2D and 3D, not over its far end. The event toasts drop under the bar
  (`.ph-match:has(> .ds-tut) .eventlog`).
  - BIOBUZZ's tidy laid the opposing preloads along that far wall, and a player who tipped the hive early (the
    next cell needs 8) was led there, robot and marker both out of sight: 9,400 to 22,400 ticks of the shoot
    step in 34 to 52 of 528 scripted lessons, and 40,800 to 98,500 in 117 to 160 of the collect step.
  - `tidyField` lays them on **`SPARE_SPOTS`**: two columns of four past the south end of the hives (x = -5
    and -15, y = -36 to -61.5). In sight on the smallest phone, 9 in off the wall, 29 from the flower, 8.5 and
    10 in apart, 12 in clear of the widest shooting ring, 33 in from the nearest staged pose of any build.
  - A pollen under the card is the LAST one `nearestLoose` takes, in the collect and the shoot step
    (`UNDER_IN`), behind a garden and a corner. **Two limits**: the marker leaves one that rolls past `BAR_X`
    (-24) and takes one up only this side of `BAR_BACK_X` (-19). ONE line for every screen, the smallest
    phone's: lesson content does not know the screen.
  - `FAR_IN` alone did not do it (a stray 35 in away beat the loading zone's row). Order alone, without the
    re-lay, sent players to the garden corner: lessons past 90 s in the shoot step went 26 to 27. Both: 26 to 3.
  - When the marked pollen IS under the card (nothing else on the floor), the card says so and names the way
    back: "The last pollen is at the far end. Drive there, or press R to reset." (touch: "or use Reset step."),
    in place of every turn line, intake edges unlit (`outOfSight`, `farLine`). The same two limits, and either
    answer must stand for `UNSEEN_S` (0.5 s): a shot landing in sight for a few ticks made the line flash.
  - **THAT MEMORY IS KEYED ON THE WORLD AND THE STEP.** The collect step's world runs on through the garden to
    the shoot step and nothing asks in between: by world alone, a player who took the last pollen from under
    the card opened the shoot step on the far-end line for half a second.
  - A pollen at rest above `FLOOR_Z` (10 in) is not on the floor. Under 3D physics a shot can stop on top of
    the hive frame, `ground` and 51 in up, and the marker stood on it with the robot underneath.
  - After (five runs of 528, three 2D and two 3D): shoot-step ticks under the card 0, 0, 0, 1,400, 0; lessons
    past 90 s in all steps 43/37/37/34/30 to 13/15/22/27/26.
  - ⚠️ **NOT FREE.** G407 fouls over those runs: 5 before, 9 after, and every one of the 9 is a robot in or
    just out of the block, six of them a side-intake build pushing one of its pollen across the field. Tank
    builds run past 90 s in the garden step more often (21 to 29): the collect step can now end across the hive
    from the garden. Re-measure on five seed sets or more before moving the block; two do not show a difference
    this size.
  - **THE FAR-END, SIDE-TANK AND CAPTION FIXES TOGETHER, AGAINST THE LESSONS BEFORE THEM** (the commit "Tutorial:
    BIOBUZZ and DECODE lessons finished"; six sets of 528 a side, four 2D and two 3D,
    `scratch/wf21/fuzz-merged/`, `tools/agg.py`): finished 2,942 to 3,052 of 3,168; past 90 s 226 to 116 (shoot
    119 to 26, collect 80 to 55, garden 27 to 34); ticks with the pollen marker under the card 464,562 to 3,630,
    all nine lessons of the rest under 3D physics; G407 majors 6 to 5, warnings 186 to 243 (the side-intake
    tank's 25 to 48: it now drives beside the spare block). Medians by step moved 0.1 s at most.
  - THE TANK'S GARDEN NUMBER IS MOSTLY THE TOOL. Its driver never backs off a wall while the fire button is
    held, and a tank pressed on the hive there stays for good. Given the back-off (`BACKFIRE=1`), tanks past
    90 s in the garden step are 0 of 480 before them and 2 of 480 after, against 21 and 27 without.
- ⚠️ **A NEW DRIVER DOES NOT TURN, AND AN INTAKE HAS A FACE.** Drive a robot sideways at a loose
  element and it shoves it along the floor for as long as the stick is held (BIOBUZZ measured: from 50
  degrees off the mouth; DECODE in the real app: 0 / 3 after 22 s). Both collect steps have a `coach`
  that says to turn once the marked element is more than 60 degrees off, with the player's own turning
  control (`turnHint`). BIOBUZZ's row is spaced so a stick 5 degrees off straight takes it all; at 10,
  8 of 64 runs shoved one away.
- **BIOBUZZ'S COLLECT MARKER IS THE LANE ONLY WHILE ITS MIDDLE CAN BE DRIVEN AT** (`pollenLane`): no gap over
  `ROW_GAP` and the robot still at the near end. After that it is one pollen until the step ends (`strayed`):
  a rough driver circled the bare middle for good with a pollen at each end.
- **BIOBUZZ'S TURN STEP IS DONE BY AN INTAKE FACING THE MARKER**, not the nose, because an intake may be
  on any edge: test it on front, back, side and front-and-back mounts. A robot already facing it on
  arrival is asked to drive to the marker instead (`baseline`). Facing counts only when the robot has
  nearly stopped turning, or a slow turner is told it is done as it swings past.
- **A STEP THAT CAN OPEN ALREADY MET NEEDS A `baseline`.** DECODE's return step can open with a wheel in
  base, because the intake step ends beside it, and then asks for more wheels: `wheelsToPass(opened)` is the
  one count its `coach` line and `done` both use (1; one more than 1 to 3; 1 again when all 4 are in). The
  line does not read the live count, so it cannot flicker, and the full-robot warning holds `WARN_S` after its
  cause.
- **"YOU DRIVE THE WAY YOUR ROBOT FACES" NEEDS A KNOWN DRIVE STYLE** (one sentence in both games; "Forward is
  where..." left out left and right): said when `fieldCentric` is exactly
  false, never when it is undefined, and for a tank on either setting, which always drives by its nose.
  With Flip front on it is the back (`flipped`), except on a tank with one stick a side. BIOBUZZ's coach line
  then names the button that switches it back, not where Flip is a hold, unbound or off the screen (`wayLine`).
- **SAY WHAT THE MATCH DOES WHERE THE LESSON DIFFERS.** Free drive fires from anywhere, the lesson's hive tips at 3
  and the next one needs 8, Auto-fire is off here: six new players each learned one of those wrongly.
- **PARK MODE SHOWS ITSELF**, and a line that hands PARK over where it is a toggle (always on touch) says "until you
  press it again": three of six thought the crawling robot was broken. BIOBUZZ's park step says only that PARK is not
  needed: the longer line read as an order to press it. The touch button is FILLED while
  `hud.parked` (`.mobile-btn.park.on`); a keyboard or pad player gets a SLOW chip, never both.
- **EVERY STAGED POSE FACES UP THE DRIVER'S SCREEN** (`AWAY`), so the first push up goes up the screen in
  both drive styles. Judge a pose over a small patch of positions, not one point: which wrong pushes
  reach DECODE's gate changes within an inch.
- ⚠️ **DECODE: THE OPPONENT'S GATE IS ON THE PLAYER'S OWN WALL**, with a spike row 11 to 13 in either side
  of it. A marker on the NEAREST artifact made half of all rough runs draw a foul, mostly the G417
  MAJOR. So the marker prefers the row beside base, rows by the gate come after it, and the other half
  only when the robot's own has none left (`nearestArtifact`, `lead`). Scored artifacts come out over
  there, and a clumsy player was left at 2 / 3 with no marker. The gate cost ramps (y = -31 to -28,
  `gateCost`), because a hard line made the marker jump to artifacts pushed over it, and within 36 in one
  off the intake's axis costs more (`offAxis`). Re-measure before moving either.
  An artifact beside that gate is NEVER marked, not even the last one (`atTheirGate`): the robot cannot take
  it with its bumper off the arm, and a player who shoots everything away was sent there. The score step gives
  an emptied robot the same turn line and lit edge as the intake step. In 48 scripted lessons whose player
  fires early and turns only when told, the two took fouls from 103 to 0; firing all the time, 91 to 16.
- **A MARKER ON A LOOSE ELEMENT IS NOT THE NEAREST ONE.** One against a wall or in a corner counts as
  farther, because a robot has no room to turn there. BIOBUZZ's shoot step marks pollen until the robot
  holds what the cell still needs or is full (`shortBy`): sent back after each one, a player who had
  tipped the hive early made five trips.
- **A LESSON DOES NOT WARN A PLAYER FOR DOING WHAT IT SAYS** (`TutorialSpec.hushes`): BIOBUZZ's shoot
  marker is under its own hive's spill, so the G409 warning is neither shown nor sounded while the
  tutorial runs. Presentation only; the rule still runs in the world. `TutorialRunner.hushes` also drops
  the lines Auto graphics writes about itself, which land in a new player's first step. Such a line
  starts `Graphics: ` and contains `(auto`; a fallback notice must not, or nobody sees it.
- **NO LENT HARDWARE.** A step the player's build cannot do does not `applies`; the old one fitted
  a mechanism for one step and taught a robot the player does not own.

- **It runs as FREE DRIVE**, and both consequences are wanted. Drivable from tick 0 (no countdown and no
  30-second AUTO, six times over), and **never recorded** (`startMatch` is never reached), which is the
  honest answer to "could a replay reproduce a staged world": it could not, so none is kept.
  ⚠️ **BOTH GAMES' PENALTY ENGINES RUN IN `freeplay`.** In BIOBUZZ only G410 and G402 are inert there,
  which is why the nectar step cannot draw a G410 MAJOR; a pile the robot herds can still bill G407.
  In DECODE a step near the gate can bill the player. The TUTORIAL lane asserts every scripted run ends
  with zero fouls.
- **THE RUN'S SETTINGS COME FROM `soloRunSettings`** (`src/ui/soloRun.ts`), never from a spread at the
  call site: free drive, no practice robots, Auto-fire off, no saved start position. The 2D fallback is
  laid over THOSE. Spread over the player's own, a lesson whose 3D chunk failed to load opened as a
  real match that nothing could start.
- **WHAT STOPS A START STOPS THE TUTORIAL (`startBlock`), EXCEPT A START POSITION THAT DOES NOT FIT**: each
  step places the robot, so the saved position is never used. `startTutorial` answers whether it
  started, and phone setup is marked done only on a yes: its button is the one prompt a phone gets, and
  "Refresh and update" used to spend it.
- **THE RANKED QUEUE CHIP GOES UNDER THE CARD** (one at the foot leaves it in its ordinary place; shell.css, `body:has(.ds-tut) .ds-queuechip`): on top of
  it, a tap meant for the card opened the queue and ended the lesson. On a sideways phone it and the event
  log, and on a tablet the chip, are placed from `--tut-bottom`, which `TutorialCard` writes on the root
  element; the px in the CSS are only fallbacks. On a tablet free drive's bar is a 44 px tab and the card is
  under it at y 64.
- **It is not a `GameSettings` field.** A run is not a preference: settings persist to
  localStorage and sync to Postgres per account, so a "in the tutorial right now" bit would follow
  the account to another machine and survive a reload onto a screen with no idea what was staged.
  It is a `GameView` prop and a `GameController` option, and it does not survive a refresh.
- **The seen flag is `decodesim.tutorial.v1`**, per device, PER GAME, and FAIL-OPEN both ways
  (`src/tutorial/flag.ts`, the `chainDisclaimer.ts` pattern): a read that throws answers "not
  seen" so the offer appears, and a write that throws is swallowed. Set on completion, on Exit,
  and on the Modes card's Not now. The value is a comma list of game ids; the legacy value
  `'1'` means EVERY game (whichever tutorial wrote it cannot be recovered, and re-offering one
  to somebody who has done one is the nag the flag exists to stop).
- **Predicates are evaluated every SIM TICK**, not at the 10 Hz HUD poll: several of the things a
  step asks for are cleaned up by the ticks that follow them (an up CELL is emptied by the tip it
  caused), so a predicate read six ticks late can look at a field that has already been tidied.
- ⚠️ **A PREDICATE MUST BE FALSE ON THE STAGED WORLD.** A step that is already true when it opens
  completes instantly and teaches nothing, and the failure is invisible — the card flashes past.
  The SHOOT step shipped as `contents.length > 0` and the field stages three NECTAR in every up
  CELL, so it was true at tick 0 for both alliances. The TUTORIAL lane asserts non-vacuity for
  every step under both physics and both alliances, which is the only place that can catch it.
- **Hints are functions of `ControlBindings`**, never strings. Every control in this app is
  rebindable, and a tutorial that names a key the player has moved is worse than one with no hints:
  they press what it says, nothing happens, and the step they are stuck on is the one that was
  meant to teach them the control. A connected pad names the BUTTON instead.
  **They also follow how the robot DRIVES** (`TutorialHintCtx.tank`, `flipped`, `fieldCentric`): a tank
  has no strafe keys, and on "One side each" the keys and sticks each run one side, so WASD names dead
  controls. The touch pad is always DRIVE and TURN, on that setting too (`resolveTankSides`): nothing on
  it writes a side, so such a tank did not move at all on a phone. A side the keys or a pad DO give wins,
  or a palm on a tablet's glass turned a spin into driving straight.
  **Compose them with the `say` template tag** (`src/tutorial/hints.ts`):
  `` say`Hold ${control(c, 'fire', 'fire')}. Your robot aims for you.` ``. A hint is a list of
  parts: prose, and controls that `TutorialCard` renders as `.ds-key.fixed` keycaps with the
  key's spoken name in a `.ds-sr` span (an `aria-label` on a `<kbd>` may be ignored). **An
  unbound control collapses the WHOLE hint** to "Shoot has no key. Bind one in Controls." via
  `resolveHint`, applied ONCE at the top (`runner.view`, `hintText`), never inside `say`, or a
  nested `driveHint` would collapse mid-sentence. So a control the step does not NEED (Park) is left out
  of the sentence when it is unbound, or the instruction goes with it. The TUTORIAL lane holds the prose: **≤ 16
  words** on every device (25 for a tank), about 80 characters on a phone (two lines of the bar), titles
  28 characters or fewer, opens with a capital, **game nouns lowercase** in hint prose (the
  caps belong to the HUD chips; a keycap part keeps its own), and aim assist worded once, the
  same in both games: "Your robot aims for you." (some builds have no turret)
- **The finished card** reads eyebrow "Tutorial complete", title "You can play a match now", the `recap`
  lines (what scores, with points and WHEN: base, parking and pollen in the hive pay only at the end of
  the match), "More controls" (`TutorialSpec.extras`), and two buttons: "Keep driving" and "Play a
  practice match", which remounts `GameView` (`gameEpoch` in `App.tsx`) as a Solo practice match.
  A next action on the card, not directions to a menu. It is SOLID, because it is a list to read.
  - Its keys: Start is the practice match, after `TUTORIAL_MIN_HOLD_S` (`finishSeen`). Escape and the
    pad's menu button are "Keep driving", and the next one leaves: one Escape, one surface.
  - A line for a step not every build gets is that step's own `recap`, or a robot that cannot place a
    nectar is told what one scores. `extras` names only what this robot and device have: a touch button
    only when it is on the pad (`BB_TOUCH`), no unbound control, no Flip on Field-centric. HUMAN and PASS say they
    are for a teammate, and every HUMAN line says a tip is what it takes ("gives teammates a blue ball each tip",
    to a robot that takes pollen: "after a tip" is 284 px behind a pad's D-LEFT cap). DECODE's Auto fire line is the one with no keycap, and only for a player who has it on
    (`autoFireAfter`): their match has no SHOOT button on a phone.
  - Only `.ds-tut-lists` scrolls, never the buttons. On a sideways phone the card stands between the
    score stack and the hopper card, and the pad (z 12, above it) is hidden by OPACITY until it is
    answered, so a held stick is not dropped. The lists have about 144px at 568x320: four short extras,
    each a CONTROL (keycap first, then what it does, no colon) on one line of 280 px. A keycap in the lists is
    `inline-block`, so it sets its line's height.
  - Its heading stays the second child with `role="status"`, like the step card's: React then keeps the
    element, so the change of text is announced.
- **`data-own-keys` GIVES A CONTAINER'S FOCUSED BUTTONS THEIR OWN Enter AND Space** (`input/keyboard.ts`):
  Enter on a tabbed-to Skip acted as Next. Opt-in, because a HUD button clicked with the mouse keeps
  focus, and Space after RESET has to shoot.
- **A step may not apply to a build.** `TutorialStep.applies(spec)` is resolved once, when the
  runner is constructed, so the card numbers the steps that are actually going to be asked for.
  BIOBUZZ's two FLOWER steps never both apply (place a NECTAR needs a Box Tube *and* an intake that
  carries NECTAR; retrieve a POLLEN needs side rollers), and the lane asserts every build is offered
  AT MOST one of them, the default build none.
- ⚠️ **THE CARD IS TOP CENTRE, AND ITS BOX DOES NOT CHANGE DURING A RUN**, except on DECODE's score step (id
  `score`), where it is at the FOOT (`cardAtFoot`, `.ds-tut.foot`): the top of that screen is the player's own goal.
  Not in BIOBUZZ, whose 3D camera re-fits to it. It goes up when the robot is empty and has a coach line, and comes
  down only with something held AND no coach line, so a new general line there keeps it over the goal. On a sideways
  phone `footSpan` puts it between the thumb controls, or leaves it at the top under 190px. Bottom centre it covered
  the player's own loading zone, garden and nearest flower in the 2D view and sat under the touch
  buttons. Fixed width, reserved lines for the hint and the nudge: a band that resizes moves the 3D
  field under the driver.
- ⚠️ **AT THE FOOT OF A SIDEWAYS PHONE IT IS A 46px CAPTION, AND NO ROBOT IN A LAUNCH ZONE IS UNDER IT**
  (two exceptions, both below: the result on a bar under 259px, and a phone with a home indicator)
  (phone-match.css, `.ph-match .ds-tut.foot`; tablets and desktop keep the card). The hint's two lines and ⋯; the
  result is a tick, the reason in three 12px lines and Next, with ⋯ hidden (the ☰ menu still resets and
  leaves). The counter is hidden and the title is clipped like `.ds-sr`, never `display: none`: it is the live
  region. Same box active, coached and done from 259px of bar up. The title is clipped by a rule of its own and
  not by `.ds-sr`: the class would have to come from `TutorialCard`, which does not know a phone's bar from a
  tablet's card. The result's tick is CSS `content`, so a screen reader may say it; the alt-text form of
  `content` is not safe on older WebKit.
  - As the card (100px, 12 off the edge) it lay over part of the robot in 21.7% of the places a default robot
    can stand in a launch zone at 568x320, 17.1% at 667x375, 15.4% at 844x390, and over all of it low in the
    zone.
  - The one free strip: both launch zones meet the driver's wall only where the OPPONENT'S classifier runs
    (`CLASSIFIER_W`, 6 in, a solid), so the bar's top is on that line. A lesson says so with
    `TutorialSpec.footClearIn`, and `Camera.configure` stands the field higher by what a short phone lacks
    (`PHONE_FOOT_BAR` 48: 7.7px at 568x320, 3.1 at 640x360, 1.3 at 667x375, 0 from 390 tall). **For the WHOLE
    lesson, never with the card**: every DECODE step `continues`, and a field that moves when the card does
    moves under the driver. It stays after "Keep driving" for the same reason. THE COST: at 568x320 the top
    card of the other three steps covers 4.2 in more of the far side (49.8 in, was 45.5).
  - `Camera.follow` (a phone's "Follow robot") lets the driver's wall come up to the same line: stopped 12px
    short as in a match, up to 4 in of a robot pressed on the classifier were under the bar. A match's follow
    view is unchanged.
  - The classifier's contact is soft: a robot spun hard against it puts a corner 0.9 in past the line, 2px.
  - A bar under 276px (`FOOT_TIGHT`, `.tight`) takes its hint at 12px in three lines, and every line of the
    step is then 46px down to `footSpan`'s 190. **The RESULT is the one state that grows**, under 259px: 14px
    taller down to 222 (568 wide with INTAKE and FLIP in the row leaves 223), 28 down to 212, 42 below that.
    A pad made larger in Configure leaves 199 to 248px on 568 to 852 wide phones, so that last case is the
    smallest of them only. Shorter `why` copy is the fix, not smaller type.
  - Where a phone has a home indicator the hint keeps up to 12px under it (`env(safe-area-inset-bottom)`), in
    every state. Two 13px lines still fit; a `.tight` bar's three lines and a three-line result then make the
    bar about 57px, 11 over the line the camera was told. NOT COVERED, and unproven on a device.
  - The bar's 44, its border and its 2px gap ARE `PHONE_FOOT_BAR`: change one and change the other, the lane
    ties them.
- ⚠️ **ON TOUCH AND NARROW IT IS A SLIM BAR, NOT THE CARD SHRUNK** (owner, 2026-12-26: "make sure
  the mobile one is as good if not better"). Counter, instruction, one hint line; Reset, Skip and
  Exit fold behind a 44px ⋯ button; upright it sits under the top row and stops short of the hopper
  column. Touch hints name the labels printed on the pad (`TOUCH_LABELS` in `hints.ts`: DRIVE, TURN,
  SHOOT, INTAKE, NECTAR…), and `TutorialStep.touchCue` PULSES that control while the
  step is active, on an `::after` layer so the button keeps its shadow (a steady ring under reduced motion). During a step FLIP, WHEELS and the flywheel preset
  are ghosted like `.mobile-btn.idle`, because the field runs under the pad and FLIP sat on a loading
  zone. If a step ever names one of them, take it off that selector in `styles.css`. On a phone's BIOBUZZ
  park step FLIP is hidden outright, keyed on `data-step='park'`: renaming that step breaks the rule. DECODE's
  titles are 23 characters or fewer, because its bar at 667x375 is narrower than BIOBUZZ's. Check
  both orientations (844x390, 390x844).
- **THE TOUCH PAD STANDS ON THE LETTERBOX, WHICH THEMES, AS WELL AS ON THE FIELD** (in every game and real
  matches), so its controls carry their own dark ground (`--pad-fill`, `--pad-press`, `--pad-plate` on
  `.mobile-overlay`): on-field ink on a thin fill cannot be read over the light one. `--pad-plate` at 0.8 is
  4.58:1 behind the upright phone's DRIVE/TURN label, which stands above its ring (inside it when sideways),
  so it cannot get lighter. `tightLabel` picks the 9 px size from widths measured in Plus Jakarta Sans at
  11 px: re-measure if the pad's font, label size or glyph size changes.
- **The card is a `data-hud-band` element, never an overlay** — no popups over the field, per the
  HUD rules above, and a step card is up for the whole of a step. `data-hud-band` is load-bearing:
  `GameController.refreshHudInsets` measures it so the 3D camera reframes the field above it, and
  `.game-root.view-3d [data-hud-band]` is what gives it the fixed dark scrim a lit 3D background
  needs. The FINISHED card is not a band: it is taller, and its arrival re-framed the field. The CSS is
  `src/ui/tutorial.css`, imported after `shell.css` and before the phone sheets: `phone-match.css` holds the
  phone and tablet overrides.
- **Surfaces**: the first-run card on the Modes page (hidden once THIS game's flag is set), and a
  permanent "{Season} tutorial" row with a Start button in Controls ▸ All games (`activeGame`), running the
  ACTIVE season's tutorial — which is where somebody who skipped it, or who has just rebound half
  their keys, gets it back. A phone's lobby offers it in one line (`PhoneLobby`: "New here?", Tutorial, and a
  ✕ that sets the flag) until the flag is set, never beside Rejoin or a queue; its other two are the last page
  of first-time setup and a row in Configure. A game with no `tutorial` (Chain Reaction) shows neither.
- **Verification**: the `TUTORIAL` lane in `scripts/smoke-biobuzz/` (`npm run test:bb`, also
  inside `npm test`). It drives every step of both games to completion with scripted commands
  under both physics and both alliances, and asserts non-vacuity, ball conservation, the
  hopper/held mirror, determinism of staging, the `applies` partition, and that the hints follow
  rebound keys and a connected pad.

**A TOUCH HINT NAMES ONLY BUTTONS THAT ARE ON THE PAD** (`inReach`, `hints.ts`, 2027-01-01). Easy, the layout every new
phone starts on, takes PARK, FLIP and PASS off it, and the cards still named them. A clause or a finished-card line about
a button the player took off is left out; the NECTAR step, which needs its button, says it is in the match menu.

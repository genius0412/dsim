<!-- governs: src/ui/**, src/input/**, src/render/**, src/tutorial/**, src/settings.ts, src/theme.ts, src/winter.ts, src/audio.ts, src/penaltyFeed.ts, src/main.tsx, src/optionalChunks.ts, src/seo.ts, src/download.ts, src/contributors.ts, src/desktop.ts, src/perfStats.ts -->
# UI — controls, settings, audio, HUD, and the copy rules

Rebindable controls, assists, persisted settings, HUD product rules, and the UI COPY house rules — which were settled by a measured audit, so read them before writing any user-visible string. `docs/ui-standard.md` is the CSS half.

*Split out of `CLAUDE.md` on 2026-09-16, **verbatim** — CLAUDE.md is loaded into every
session and this is not needed by most of them. The `governs:` line above is read by
`scripts/docaudit.mjs` and by the editor hook, so keep it accurate when paths move.*

## Before you add a class, look it up

`docs/ui-components.md` is the generated inventory of every `ds-` class: where it is declared
and how many times `src/**` uses it, grouped by family. There are 233 of them across 8,700
lines of CSS, which is not greppable in practice — and a new class written because the grep
was inconclusive is the mechanism by which this design system drifts.

`npm run uiindex` regenerates it; `npm run uiaudit` fails if the committed copy is stale.

The other three are not interchangeable: **`DESIGN.md`** (repo root) is the look — the
driver-station keycap language, the palette, the ONE depth model. **`docs/ui-standard.md`** is
the geometry and the scales, and it is STRICT: if a rule there is wrong, change the rule first
and then the code. **`uiaudit`** is what actually enforces both, as ratchets.

---

## Controls, settings, audio

- **Controls are fully rebindable** (`src/input/bindings.ts`, `src/ui/ControlsSection.tsx`):
  every keyboard action, gamepad buttons, AND the drive/turn stick assignment. Escape is
  reserved (menu/cancel — never bindable). Defaults: WASD drive, Q/E or ←/→ turn, Shift/K intake,
  Space fire, C catalyst (CR), F flip-front, P park, Enter start, R restart.
  ⚠️ **CONFLICT POLICY: A TAKEN BIND IS REFUSED, NEVER STOLEN** (owner, 2026-09-24: binding a
  key another function uses "shouldn't unbind the other one. Instead, it should show a
  conflict error"). The screen asks `keyConflict` / `padConflict` (`bindings.ts`) BEFORE it
  assigns. On a hit the slot STAYS ARMED, the card title turns red ("C is taken by Place
  POLLEN (BIOBUZZ). Press another key, or Esc."), the holder's keycap is ringed red and shakes
  twice (`.ds-key.conflict`), and when the holder is listed in another scope that scope's
  button is ringed too (`.ds-seg.conflict`). The ring outlives the capture by `NOTICE_MS`, so
  following the red button still finds the keycap. The query covers what the old steal
  reached: main vs every action sharing a game, and main vs a season's own override. The
  steal code in `assignKey` / `assignPadBind` is still there and still tested, but the screen
  only calls it once the bind is free. Everything below that says "steals" describes those
  model functions, not what the player sees.
  **THE 3D VIEW KEYS ARE BINDINGS** (`VIEW_ACTIONS`: `viewToggle` T, `cameraCycle` L,
  `eyeUp` I, `eyeDown` O; BIOBUZZ-only, keyboard-only, on a "3D view" card in the BIOBUZZ
  scope). They were hard-coded in `graphics/viewKey.ts` and `scene/renderScene.ts`, missing from
  this screen, and the camera sat on C with Place POLLEN, so one press did both. The listeners
  read the player's binds through `viewActionOf`, which the App keeps current with
  `setViewBindings`. `mergeBindings` gives an action newer than the stored blob its default
  only where no stored bind in a conflicting action holds that key. An old Deploy ramp on L keeps
  L, and the camera starts unbound, with the red dot on BIOBUZZ.
  ⚠️ **A MECHANISM DOES NOT LOAD UNBOUND** (2026-09-26). A map from before the ramp (Place
  POLLEN on its old default Z) gave Deploy ramp no key, the ramp never deployed from the
  keyboard, and a save wrote the empty row back. An action in `FRESH_FALLBACK_KEYS` takes the
  first free fallback instead (the ramp: G, then M), and a stored empty ramp beside Place POLLEN
  still on exactly Z is repaired the same way. View keys have no fallback.
  **The pad follows the same new-action rule** (2026-09-26): Deploy ramp's pad default moved
  from D-DOWN (13) to R3 (11), because players reported D-DOWN restarting their run. A stored
  map keeps its own ramp button, D-DOWN included. A map with no ramp row takes R3 unless a
  conflicting action already holds R3 in main or in a BIOBUZZ override; then it loads unbound
  (no pad fallback). D-DOWN went to Reverse intake on 2026-10-24.
  **NECTAR bar has its own action** (`bbBar`, 2026-11-01; it rode Deploy ramp before): key `'`,
  fallbacks `[` then `]`, pad B. B was Intake's second bind, so **Intake defaults to LT alone in
  every game** (owner's pick: every other button carries a BIOBUZZ bind, and the defaults are one
  map for all games). A saved map whose Intake is exactly the old LT + B moves too, on load
  (`mergeBindings`): a season reset never touches main's Intake, so without that Reset BIOBUZZ
  could not give the bar B (owner report, same day). Not on a map that turns with the triggers,
  where B is the only live pad Intake; its bar loads unbound and marks BIOBUZZ.
  **No duplicate defaults** (owner, same day: "why even have the duplicate controls?", then "Drop
  A too"). A and B were Shoot's and Intake's second binds, and their one job was to be Shoot and
  Intake while the triggers turn. Shoot is RT alone and A is unbound; a stored Shoot of exactly
  RT + A loads as RT, by the same rule and with the same trigger exception. The cost, known and
  checked in smoke: a map that turns with the triggers has no pad Shoot or Intake until the player
  binds them, and the tutorial hint says "Shoot has no button. Bind one in Controls."
  **Every action carries as many alternatives as the player wants**: the `+` keycap at the end
  of a row captures into a new slot, and Backspace or Delete while a slot is waiting removes
  it (neither key is anywhere a driving hand goes, so nothing bindable is lost). **On a pad,
  HOLD one button alone for `PAD_HOLD_REMOVE_MS` (1 s) and let go**: that removes the armed slot,
  or cancels an empty one (`PadCapture`, `padChords.ts`). Pad navigation is suspended while a
  capture is armed and every button is the bind, so before this a controller-only player could
  neither remove a bind nor leave a capture. The same stepper runs during a KEY capture, where a
  pad press cancels. The screen
  used to let you REPLACE a slot and never ADD one, which with sixteen buttons and twelve pad
  actions meant every rebind cascaded into an UNBOUND somewhere else.
- ⚠️ **A KEY HELD UNDER SHIFT IS ALSO THE KEY IT WAS PRINTED ON** (`keysOfStroke`, `keyboard.ts`).
  Binds are the unshifted character and `e.key` is not: Shift is the default Intake, so a driver
  holding it pressed `;` (Reverse) or `'` (the NECTAR bar) and the browser said `:` and `"`, which no
  bind names, so neither did anything until Shift was let go. A keydown whose `key` is the US shifted
  character of its `code` (`:` on `Semicolon`, `!` on `Digit1`, ...) is held and pressed as BOTH, so a
  bind stored as `:` keeps working. `codeKey` keeps the LIST per physical key, and the release lets go
  of all of it whichever way the keyup arrives (`:` after Shift went down over a held `;`, `;` after
  Shift was let go first): nothing sticks. Any other layout is left as it comes, since there `code`
  names a different character and a `;` would be a phantom.
  ⚠️ **A NON-LATIN LAYOUT TYPES THE WRONG LETTER, SO EVERY LETTER BIND WAS DEAD** (merge audit,
  2026-11-26). On a Russian, Greek, Hebrew, Arabic or Korean layout the W key reports `ц`, `ω`, ...
  and binds are the US legend. `latinOf(key, code)` (`keyboard.ts`) gives the Latin letter or digit of
  a `KeyX` / `DigitN` code when `key` is ONE non-ASCII character that is not Latin script; `keysOfStroke`
  then returns the native key AND the Latin one, so a bind already stored as `ц` still works. **An ASCII
  `key` and any Latin-script character is never rewritten** (Dvorak, AZERTY, Colemak, Turkish `ı`,
  Czech `ě` on a digit key): the physical key is the wrong guide there, and rewriting would move binds
  for players whose layout was already right. A rebind is stored through `canonicalKey(e.key, e.code)`,
  so a bind made on a Russian layout is `w` on every layout. Release stays symmetric through `codeKey`,
  whichever key the keyup arrives as.
- ⚠️ **THE PAD THAT IS READ IS THE ONE BEING USED, NOT THE FIRST SLOT** (`activePad`,
  `src/input/padSelect.ts`; player reports 2026-11-25: a pad that a gamepad tester page showed
  working did nothing here). All seven readers took the first connected entry of
  `navigator.getGamepads()`. A browser lists every device the OS calls a game controller (a virtual
  joystick driver, a wheel or pedals, a throttle, some keyboards and tablets), and Chrome shows a page
  all of them from the first press on any one, so with such a device in a lower slot the player's pad
  was never read, in a match, in the menus or in the bind capture. One `PadPicker` for the page now:
  the pad read is the one that last gave an INPUT EVENT (a button changing, an axis moving 0.5), and
  events are changes, never levels, so a device resting with a button on or an axis at an end stop
  gives none. It stays while it is listed; another pad takes over on an event of its own unless the
  current one is busy (a button it was seen to press is still down, an axis of it is `PAD_WAKE_AXIS`
  (0.5) or more from the value that axis had when the pad was FIRST SEEN (`Slot.rest`), or an event
  inside 400 ms); a
  current pad that drops out reads as NO pad for the 100 ms dropout grace, so `GamepadInput` holds
  its last sample and does not fall onto the other device. With no event yet: a pad with a button
  down when first seen, then the standard mapping, then the lowest slot. One pad connected behaves
  as before. `listed()` swallows a throwing `getGamepads()` (a `SecurityError` in a cross-origin
  embed whose host withholds the gamepad feature) and reads no pads, because it runs every frame
  and an exception there stops the game loop. A busy pad is not safe for ever: a device latched
  with a button down (a throttle's toggle) would lock the real pad out, so a pad that gives
  3 events inside 1.5 s takes over from a current pad that has itself been silent for 1.5 s, and
  that escape applies to a held stick as it does to a held button. ⚠️ **A HELD STICK IS BUSY** (merge
  audit, 2026-11-26): a stick held out is a LEVEL and gives no event after 400 ms, so one twitch on a
  second device took the pad over and the robot stopped mid-drive. The distance is taken from
  `Slot.rest`, never from zero, so a throttle resting at -1 never counts as held. **Never call `navigator.getGamepads()` from a reader**; `npm test` pins the four files.
  `PadNavLayer` drops its button history and re-reads the glyph family when the pad changes;
  `scripts/padpick.cjs` (offscreen Electron, a generic device in slot 0 and an Xbox pad in slot 1)
  holds that the layer follows the pad that is pressed.
- **STICK AXES** (`PadBindings.sticks`, `src/input/padAxes.ts`; same reports as the pad above).
  `Gamepad.mapping === ''` is a pad the browser does not know (generic USB pads, PlayStation and
  Switch pads in Firefox, most pads on Linux): its axes come in the device's own order, often the
  right stick on 3 and 4 with a trigger on 2 that RESTS AT -1. Read on axes 0 to 3, that trigger was
  the turn stick, so the robot spun for as long as the pad was connected, or never turned. Buttons
  were always rebindable by index; the sticks were not. `sticks` is `{ axes: [lx, ly, rx, ry], flip }`,
  and it is applied ONLY to a pad whose mapping is not `'standard'` (`sticksOf`), so a map on the
  account cannot break the Xbox pad the same player uses elsewhere. The Driving card's **Stick axes**
  row (`STANDARD` / `CUSTOM`, a `×` to reset) runs `StickCapture`: four pushes (left stick right and
  down, right stick right and down), each taking the ONE axis that moved 0.6 from where it rested
  when the capture began, which is why a trigger sitting at -1 is never a push. A diagonal push (a
  second axis past 0.6 of the first) and an axis already taken are not taken, the next push is not
  read until the taken axis is back near rest, and a push that reads negative sets that role's flip.
  Four pushes in the standard order leave no map (`coerceStickMap` returns `undefined` for it, so a
  blob that never used the field round-trips without the key). The capture reads the pad it STARTED
  on (`padInSlot`), not whichever is active, because its resting values are taken once; it starts
  from `nonStandardPad`, since it is begun with a mouse before the pad has given an event. A button
  held for `PAD_HOLD_REMOVE_MS` or Esc cancels it, and a standard pad is told its sticks are already
  in order. Read by `GamepadInput`, `PadNavLayer` (menus) and `useHandleGrab` (the importer's grab),
  all through `sticksOf`; the last two get it through `PadNavPrefs.sticks`, mirrored by App.
  A NEW OPTIONAL SIBLING FIELD, so an older client ignores it, and `settingsKeep` rule 6 carries it
  from the stored row when a save with no caps omits it. `npm test` "pad sticks:" holds the coercer,
  the reader, the capture, rule 6 and the prefs store; `scripts/padsticks.cjs` (offscreen Electron,
  one non-standard pad with a trigger on axis 2) holds the screen, and `scripts/padpick.cjs` the
  layer. ⚠️ **NOT COVERED:** a trigger a pad reports as an AXIS (not as a button) cannot be bound
  to Shoot or Intake; a D-pad reported as a hat axis is not read as buttons; and one map serves
  every non-standard pad on the account.
- **GAMEPAD COMBOS** (`PadBindings.combos`, `src/input/padChords.ts`): two or three buttons
  held together fire one action (`RT + D-UP` for a lift), the way real drive-team code reads
  `gamepad.dpad_up && gamepad.right_trigger > 0.5`. Capture commits on the first RELEASE, so a
  second button can join; a chord is stored canonical (ascending, unique, `2..PAD_CHORD_MAX`)
  and `padBinds(pad, action)` is the one view — singles then combos — that the resolver, the
  keycaps, the start overlay and the tutorial hints all read.
  ⚠️ **`combos` is a SEPARATE field from `buttons`, on purpose.** A settings blob is persisted
  and account-synced VERBATIM, so an older client reading `buttons` full of arrays would reject
  every pad binding and, on its next save, write the defaults back over them. Kept apart, an
  older client ignores the field and the singles keep working.
  **Stealing is EXACT**: a single steals that single from every action and touches no combo; a
  combo steals the identical combo and touches no single. RT can be Shoot AND half of a lift
  combo at once, which is the whole point.
  **The resolver has three rules, and each one wrong is a lift that fires a shot** (DECODE's
  first shot is instant): (1) the longest satisfied chord wins, masking the singles it is made
  of; (2) a satisfied chord that is a strict prefix of a bound, unsatisfied chord WAITS
  the COMBO WAIT from the moment it completed, because nobody presses two buttons on the
  same frame — `PadBindings.chordGraceMs`, the player's own slider under the gamepad block
  (default `PAD_CHORD_GRACE_MS` 80 ms, clamped to 20..200 on load, disabled rather than
  hidden while no combo is bound so the rows under it never move); (3) a fired combo CONSUMES its buttons until they are released, so
  letting go of D-UP with RT still down does not start shooting, and one finger lifting off a
  three-chord does not fire the two-chord under it; (4) a tap INSIDE the wait still counts —
  a prefix let go before the wait runs out, with no wider chord having fired, fires once on
  the frame of the release, so a quick RT tap is still one shot and park / flip / start /
  restart still work on a button that also lives in a combo (rule 2 alone swallowed it, which
  a review caught). ⚠️ **A rule-4 tap is held asserted for `PAD_TAP_HOLD_MS` (34 ms), not one
  frame.** `resolve()` runs once per FRAME, but the HELD-level bits it produces are consumed by
  the SIM on a fixed 60 Hz accumulator, and above 60 fps most frames step ZERO ticks — so a
  one-frame pulse landed on a frame that stepped nothing about two in three at 165 Hz and the
  shot was silently lost (multiplayer has the same hole: a jittery `setInterval` at the sim
  period). With frame period `p` and sim period `T`, at most `floor(T/p)` frames in a row step
  nothing, so the gap between stepping frames is always under `2T` = 33.34 ms; 34 is that floor
  rounded up. The window is CONTINUOUS, so `gamepad.ts`'s `prev*` detectors still see exactly
  one rising edge. Two things the rules deliberately do NOT do, so nobody rediscovers them:
  overlapping chords that are not nested all fire (`LB + RT` and `RB + D-UP` held together
  also satisfies an `RT + D-UP` bound elsewhere, exactly as `&&` on the real pad would), and
  masking reads SATISFIED rather than fired, so under a three-chord the two-chord's wait also
  silences the single for its length. With no combo bound, none of this runs: the fast path is
  the old any-button test with no state. All of it is pinned in `npm test`.
- **GAME-SPECIFIC BINDS — three kinds of action** (`ControlBindings.perGame`,
  `effectiveBindings`, `SHARED_ACTIONS` in `bindings.ts`). `ControlBindings` (keys + pad + combos)
  stays THE MAIN SETTING. Every action is exactly one of three kinds, and the kind decides where
  its binds live and which scope of the Controls screen lists it (`npm test` holds all three):
  - **SHARED** — the drive keys, Swap wheel set, Flip front, Park mode (a speed cap on the drive
    command), Start and Restart. Every game reads them and they mean the same thing in every
    game: main only, listed under All games only, never overridden.
  - **SEASON-ONLY** — an action one game uses (Catalyst, Catapult, the five BIOBUZZ ones). Main
    only as well, because main's bind for it already reaches that one game and no other; listed
    in its season's scope, and in All games while that season is the active one.
  - **OVERRIDABLE** — a mechanism more than one game has: Intake and Shoot. Main is what every
    season starts from (All games), and a season may override it.
  `perGame?: Partial<Record<GameId, {keys?, padButtons?, padCombos?}>>` is a NEW SIBLING FIELD —
  same reasoning as `combos`: an older client ignores it and plays the main map. An overridable
  action PRESENT in a game's override is **DESYNCED** there; ABSENT inherits main, and "sync back"
  is the deletion of the entry. `padButtons` and `padCombos` for one action are ONE UNIT. Stick
  role, deadzone, both curves, trigger threshold and the combo wait stay GLOBAL.
  ⚠️ **THE MIGRATION (2026-09-22).** `perGame` used to take an override of ANY action a game
  used, so every season scope listed the drive keys and stick sliders again with SYNCED beside
  each (owner: "Shared settings like drivetrain controls SHOULD BE only shown on global"), and a
  season-only action had two stores for its one bind. `mergePerGame` migrates on every load, so it
  is idempotent: a season-only override FOLDS into main (lossless — it reaches the same one game);
  a shared override is DROPPED (the one lossy step, alpha-only and three days old, and usually not
  a choice at all but the victim of a season-scope steal); and a game that had one dropped is
  SCRUBBED, its own actions giving up any bind a shared control now holds again — otherwise W
  drives forward AND shoots. A scrubbed override left empty reads UNBOUND. Every reader
  (`keyDesynced`, `effectiveBindings`, …) also ignores an override of a kind that may not have one.
  **`effectiveBindings(b, game)` is the one resolver**, and everything that drives or NAMES a
  control reads it, never `settings.bindings`: `InputManager` (via `GameController.bindings`,
  resolved once from `gameId`), the start overlay, and the tutorial hints. It returns a plain
  main-shaped `ControlBindings` with the overrides applied, `perGame` stripped, and the actions
  the game does not use **EMPTIED** — not ignored later. That emptying is load-bearing: the
  chord resolver reads a `PadBindings` and has no idea what a game is, so a Chain Reaction combo
  left in a BIOBUZZ map would mask a single, consume its buttons, and make a tap wait for a
  combo that can never fire.
  ⚠️ **`ACTION_GAMES` (`bindings.ts`) is the table that makes a duplicate legal**, and every row
  was checked against which `RobotCommand` bit that game's SIM reads: `catalyst`/`fling` are
  Chain Reaction only, `bbPlace`/`bbPlaceNectar`/`bbNectar` are BIOBUZZ only, everything else is
  every game (`driveMode` included — it is read in `src/sim/robot.ts`, which all three route
  through). **Two actions conflict only if some game uses both.** So MAIN may put one key on
  both `catalyst` and `bbPlace` — no session offers both — while `fire` still steals from
  everything. **The season-scope editors are the main editors run against that season's
  EFFECTIVE map**, so the steal scope is right by construction, and each changed action is then
  written where it lives: a season-only one to main, an overridable one to the override (a steal
  victim among them is DESYNCED there). **A season scope may not take a bind from a shared
  control** — `assignKeyInGame` / `assignPadBindInGame` REFUSE (`sharedKeyHolder` /
  `sharedPadHolder` name the holder for the screen), rather than steal a drive key in one season
  or, from a screen that says it edits one season, in all of them. **Main-edit vs override**: when
  a main edit would put a bind on an action that is SYNCED in game G while some other action G
  uses holds it in a DESYNCED override, **the override loses that bind**. **Sync is the same rule
  run the other way**: the binds a synced action comes back to WIN, and the season's other actions
  give them up. `resetGame` (the season scope's Reset) syncs the season and puts its season-only
  actions back on their defaults, minus any default a shared or overridable bind now holds.
  `mergeBindings` validates `perGame` entry by entry (unknown game ids, unknown actions, and
  actions a game does not use are all dropped; lists go through the same validators as main),
  and **`BIND_SLOTS_MAX` (8) caps every list, main included** — `+` could grow one without
  bound, and the server caps the settings blob at 64 KB. A blob with no `perGame` round-trips
  byte for byte, and the field is pruned back to absent when the last override is synced away.
  **UI** (`ControlsSection.tsx`, with the row lists in the DOM-free `controlsLayout.ts` so the
  smoke run can hold them to the kinds): the scope switch comes first — `All games` plus one
  entry per **visible** season. All games opens with ONE panel of two rows — Touch controls, then
the ACTIVE season's tutorial, titled "{Season} tutorial" (`activeGame`; the row is absent when
that season has none) — then the bind panels —
  Driving, Mechanisms (Intake and Shoot), the active season's own cards, Match — each a keyboard
  column and a gamepad column, and a Gamepad panel for the trigger threshold, combo wait and menu
  navigation (the stick role, Turn with, deadzone, Drive curve and Turn curve head the Driving panel's gamepad
  column). A season scope is ONE panel: that season's own actions.
  ⚠️ **THE ACTIVE SEASON'S OWN MECHANISMS ARE IN ALL GAMES TOO** (owner, 2026-10-10: "People keep
  missing the fact that there is a separate panel for biobuzz controls"). `allGamesPanels(active)`
  puts "{Season} mechanisms" and, for BIOBUZZ, "{Season} 3D view" after Mechanisms, holding only
  SEASON-ONLY actions. Those have one store (main), so the row in All games and the row in the
  season scope edit the same bind; Intake and Shoot overrides are still the season scope's alone.
  Only the active season's: all three would bury the shared rows. A conflict whose holder is on
  one of those cards is ringed in place and names no scope (`holderListed`). A row carries **Sync only while it differs** from All games, and nothing
  while it matches — the SYNCED/CUSTOM marker on every row is gone, and so is a reserved
  invisible slot for the button, which wrapped Intake's keycaps on a phone in every season. **The
  status message takes the place of the TITLE of the card holding the row it is about**
  (`panelFor`): while Park mode is armed, "Press a key for Park mode…" replaces DRIVING; the title
  stays in a `.ds-sr` span so the card keeps its heading. The title slot keeps its line-height and
  ellipsizes (`.ds-panel-title.notice`), so a message never moves the panels. That is also why
  there is no status line under the switch any more: a reserved empty line there cost ~25px of gap
  above the first card. A prompt stays while its slot is armed, and so does a conflict (in red,
  in place of the prompt); a confirmation ("Place POLLEN: J") fades after `NOTICE_MS` (4s). A season's
  button carries a red dot while one of its own rows has no bind (`seasonUnbound`).
  ⚠️ **The capture effects on the controls screen depend on `capture` ALONE**, with
  `bindings`/`onChange` in refs: `onChange` is a fresh arrow every render and the App re-renders
  on its own every few seconds (the presence poll), which restarted the pad effect mid-capture
  and swept the buttons still held into `alreadyDown` — the release then bound nothing. A
  single-press capture never showed it; commit-on-release made it a real window.
- **TURN WITH TRIGGERS** (`PadBindings.turnWith`, owner 2026-10-10; Controls ▸ Driving ▸ gamepad
  "Turn with": the other stick, or Triggers). LT turns left and RT right, analog, through the
  stick deadzone and the turn curve (`GamepadInput.sample`); the other stick then turns nothing. A new
  sibling field, so an older client ignores it and turns with the stick. ⚠️ **The Menu button's capture
  refuses LT and RT while `turnWith` is `triggers`** (INPUT-05, merge audit 2026-11-26): they are held
  all the time the robot turns, so a Menu bound there would open the menu mid-turn. The capture stays
  ARMED and says so on the live line ("The triggers turn the robot, so Menu can’t be LT or RT. Press
  another button.").
- **DRIVE CURVE AND TURN CURVE ARE TWO SLIDERS** (owner 2026-10-11). `PadBindings.curve` shapes the
  drive stick (strafe and forward, radially) and the two tank sticks; `PadBindings.turnCurve` shapes
  turning, on the stick or the triggers. `turnCurve` is a new sibling field: an older client ignores
  it and turns on `curve`, and a stored blob without it loads it as its own `curve`, so the split
  changes nobody's turning until they move the slider.
  ⚠️ **A BIND ON A TRIGGER IS PAUSED, NEVER REMOVED.** Shoot and Intake default to RT and LT, so
  removing them on the switch is the silent unbind the conflict policy forbids. `livePad` drops
  every bind with a trigger in it (combos too) from the map the chord resolver plays, the keycap
  stays on its row struck through (`.ds-key.paused`), and switching back restores it. Every
  reader that NAMES a pad control reads `livePadBinds` (tutorial `padFor`, the start prompt), so
  a hint never says "Hold RT" while RT turns; `seasonUnbound` counts a paused bind as none.
  Binding a trigger while it is on is refused by `padConflict` as held by Turn left / Turn right.
  Switching says what happened in the Driving title when any map has a trigger bind.
- **HOLD OR TOGGLE** (`ControlBindings.modes`, `MODE_ACTIONS`, `src/input/pressModes.ts`; player
  request 2026-11-03: "hold down shift for flower intake instead of it toggling"). Ten actions
  have a Hold | Toggle choice on a "Hold or toggle" card after the mechanism cards: Intake, Shoot,
  Place NECTAR, Pass and Reverse intake (native Hold); Deploy ramp, NECTAR bar, Swap wheel set,
  Flip front and Park mode (native Toggle). Single presses (Catalyst, Catapult throw, Place
  POLLEN, Human player, Next flywheel speed, the view keys, Start…) have none: audited
  against every `RobotCommand` bit, a press there acts once and is not a state to hold or latch. One mode per action, for keyboard and pad alike and the same in every
  season; touch is unchanged. A new sibling field that stores only non-native entries, so an
  older client ignores it and a blob that never used it round-trips byte for byte. Every scope
  lists every mode action its game uses (`modeColumns`): All games the shared ones and the
  active season's own, a season its own and the shared ones, so Shoot has its Hold | Toggle
  under DECODE too. The value is one per action wherever it is listed. Reset of a season resets
  only the modes it owns; the shared ones stay.
  ⚠️ **IT IS ALL IN THE INPUT LAYER, NEVER THE SIM.** A held action on Toggle is a client latch
  (`ToggleLatch`) whose level the command carries. A SIM toggle on Hold (ramp, bar, wheel set)
  cannot be a level on the wire, because the sim flips on press edges (`debouncedPress`), so
  `HoldFollower` presses FOR the player when the held level and the robot (`poll(localRobot)`)
  disagree, waiting out the sim's latch between presses. It presses ONCE per change of the held
  level, not until the robot agrees: the swing guard reverses a ramp that hits the flower, and
  pressing until it agreed would flap it into the flower for as long as the button stayed down.
  Both ignore a release under `RELEASE_DEBOUNCE_MS` (42 ms, the client twin of
  `TOGGLE_DEBOUNCE_S`). Flip front and Park mode were client toggles already: on Hold the button
  inverts the toggle while down (`flippedNow` / `parkedNow`), and a touch tap still flips it. No
  server, replay or SIM_VERSION change: the commands are what the sim always read.
  Tutorial hints follow the mode: `holdControl` ("hold SPACE" / "press SPACE") and `withHeld`
  ("with SHIFT held" / "toggled on") in `src/tutorial/hints.ts`. A touch button is always held, so
  the on-screen pad keeps the hold wording.
- **MATCH SETUP AND PRACTICE SETUP (`SoloSetup.tsx`) ARE NOT CONFIGURE SECTIONS**
  (owner, 2026-10-12). Solo practice used to open one setup screen with a sticky start bar; it now
  STARTS straight away (behind `guardStart`). They live in Play's **Setup
  popup** (the Solo group's Setup button and the bad-start dialog's Fix start position; App's `setupTab`,
  an `OverlayDialog page` with Done and Start solo practice) as tabs, Match setup | Practice setup |
  Autonomous (the last only where the game plays autos), one showing at a time, opening on Match setup;
  not Play's right column (see THE MENU STAGE below); `/match-setup`, `/practice-setup`, `/solo-setup` and
  `/configure/match` all land on `/modes`. Match setup: alliance and start position. Autonomous: the Zenith autos (`docs/area/autos.md`, "The Autonomous panel").
  Practice setup: Practice physics (only where the game offers 3D) and the three other robots —
  Partner / Opponent 1 / Opponent 2, each None · Dummy · AI (AI only where the game registers a
  `BotDriver`) with its own difficulty row, which is always rendered and DISABLED unless the seat is AI
  (§1.4: no rows appear or vanish). `/configure/match` and the old `/solo-setup` land on Match setup.
  ⚠️ THE RUN LENGTH PICKER IS GONE; `GameSettings.runLength` is still read by Solo practice, record
  runs and the rooms you create, so it keeps its stored value and nothing can change it now. Seats are
  stored per game in `GameSettings.practiceSeats`, a sibling of the legacy `practiceBots`/
  `practiceDummies` (left in the blob, no longer read, so older clients keep theirs). Applies in Solo
  practice AND Free drive; the spawn is `practiceSetups` in `settings.ts`, DOM-free so `npm test`
  holds it. A run with other robots gets a "With robots" badge in Practice replays
  (`PracticeRunMeta.others`) — practice runs are never ranked anyway.
- "Flip front" reverses robot-centric drive so the shooter side leads — applied at INPUT level
  in `GameController`, sim untouched; REVERSED chip in the HUD.
- All `GameSettings` persist to `localStorage['decodesim.settings.v1']` via `src/settings.ts`
  (validated field-by-field on load — corrupt/stale data falls back per field) and sync to
  Postgres per account.
- **Assists are menu-only** (field/robot-centric, auto intake, auto fire) — NO in-game toggle
  keybinds. Auto-fire/intake must respect match phases (no firing in `pre`/`transition`).
- **AIM ASSIST IS ALWAYS ON, in BOTH games, and is NOT configurable.** `coerceAssists`
  (sim/spawn.ts) forces `aimAssist` true — deliberately in the SHARED coercer, not the UI,
  because a stored `false` can arrive from localStorage, a synced account blob, a saved robot
  slot, or the wire, and forcing it only in the menu would strand anyone who had switched it
  off with no control to switch back. The FLAG and both sims' manual-aim branches stay
  (DECODE's chassis-locked turret in `updateRobotActions`, Chain's `chainAimAssist` guard),
  tested by setting `r.aimAssist` on the spawned robot — restoring the option is deleting one
  line in `coerceAssists` and putting the toggle back in `Menu.tsx`. A DECODE "auto align"
  assist (hold fire → steer the chassis onto the shot) was built and then REMOVED: with the
  turret always tracking there is nothing for it to do. Chain's turretless hold-to-steer is a
  different thing and STAYS — see `chainAimAssist`.
- Audio: real FIRST field sounds (`public/sounds`, from Team254/cheesy-arena) + an announcer
  VOICE via speechSynthesis. Countdown digits must interrupt in-flight speech to stay on the
  visual beat. Menu has Sounds ON/OFF (master) + Voice lines ON/OFF (falls back to beeps).
  Shoot/intake/gate SFX are SYNTHESIZED (WebAudio, `sfx*` in `audio.ts`) and triggered by
  edge-detection on world state in `GameController.handleActionAudio` — **the sim core stays
  event-free for these**.
- **PENALTY CUES** (`src/penaltyFeed.ts`, `MatchAudio.sfxPenalty`; 2026-11-04, owner: "proper,
  appropriate sound effects for penalties and warnings"). Six synthesized cues, ordered by
  severity: `cleared` (two soft falling notes: a pin ENDED), `warning` (one soft high tick: a pin
  count STARTED, or BIOBUZZ's verbal WARNING line), `minor` (one low thud bending down), `major`
  (the thud twice, the second lower), `yellow` (a bright two-strike stab), `red` (three falling
  tritone strikes over a low floor, the longest). Nothing sampled and nothing shaped like the FIRST
  WAVs. `npm test` holds the scale in order by an A-weighted estimate (`cueLoudness`) and the
  non-card cues under 400 ms. Their own slider, Audio ▸ Individual sounds ▸ **Penalties and
  warnings** (`volume.penalty`, a new key an older client drops back to the default).
  ⚠️ **SOUNDED FROM THE AUTHORITATIVE LOG, NEVER THE PREDICTION.** Every sanction is one
  `world.events` line (`parsePenaltyEvent`). Online the lines are fed from `collectNetEvents` by
  their ABSOLUTE log index, and the cue player drops an id at or under its high-water mark, so a
  reconcile that re-delivers a tick cannot sound it twice; pins are read off the snapshot BEFORE
  the replay re-steps the world, and latched per pair (gone for `PIN_CLEAR_HOLD_MS` before it
  counts as ended). Solo numbers its drained lines. One cue a frame (the strongest: a G408 tick
  bills six MINORs and the card together), per-cue gaps (`CUE_GAP_MS`: warnings 2 s, fouls
  600 ms, cards never), and no weaker cue over a stronger one still sounding. A driver hears their
  own ALLIANCE's sanctions; a spectator, and a replay watched without a driver, hears both.
  Replays sound them on the frame playback steps past the line, at any speed; a seek is silent.
- **THE CARD SIGNAL** (`src/ui/CardSignal.tsx`, same day, owner: "The Y CARD UI looks very odd").
  It was a 12×16 tile holding a "Y" beside the word CARD in the `.sub-hud`: it read "Y CARD", wore
  the supporter gold and the alliance red, named no rule and no robot, showed only the local
  robot's card, and on a landscape phone was a lone "Y". Now: its own HUD card directly under the
  game's card, one row per carded robot on the viewed alliance (the driver's first, `YOU`), a 3:4
  card glyph in `--ds-card-yellow` / `--ds-card-red` (category 2, its own tokens), the colour in
  WORDS in the themed caution/danger inks, and `G408 · YOU` (the rule's CODE, `ruleCode`, and the
  robot as the line names it, `cardSubject`). A red adds SCORE VOID. The rule comes from the card's
  event line (`CardLedger`), since the world keeps only the colour; a mid-match joiner learns it
  from the history it adopts. On a portrait phone `.status-wrap` is stacked above the event log, so
  a toast no longer paints over the card the moment it lands.

## Controller navigation — the pad drives the MENUS too

One focus-navigation layer for the whole app (`src/input/padNav.ts` + `src/ui/PadNavLayer.tsx`).
It drives NATIVE focus and NATIVE activation on the real DOM, so everything keyboard-reachable
is pad-reachable and every fix it forces is an accessibility fix in its own right. **Nothing
here invents a parallel selection state** — a second model of "what is selected" would drift
from the one the browser already keeps, and the two would disagree first on exactly the screens
that are hardest to test.

- **The split is what makes it testable.** `padNav.ts` is DOM-free, clock-free and
  `navigator`-free: the geometry picker, the repeat clock, the glyph families, the on-screen
  keyboard's reducer, the suspend registry and the button mask. `npm test` drives all of it on
  synthetic rects and an injected clock, which is the only way to test spatial navigation
  without a browser. `PadNavLayer.tsx` is the half that touches focus, and it is the ONLY half
  that may.
- **The layer is mounted beside `<App/>` (`main.tsx`), not inside it**, for the reason the ad
  provider wraps it: the game, lobby, record and ranked screens are returned EARLY, so anything
  inside `App` would have to be remembered by each of them. It renders through a portal to
  `body`, so its position in the tree costs it nothing, and it polls nothing until a pad
  connects.
- **Focus moves by GEOMETRY, and the cross-axis term is the whole trick.** A candidate qualifies
  when its centre is strictly past the source's on that axis (strictly, or a row whose centres
  line up is a candidate for itself and a move sits still); the winner minimises
  `alongDistance + 2 × crossGap`, where `crossGap` is 0 while the two boxes overlap on the other
  axis. That is what makes a ragged grid behave — moving down out of a narrow tile picks
  whatever is actually UNDERNEATH it, not whatever is nearest by straight-line distance. With no
  candidate it scrolls, then wraps within the container, then stays put.
- ⚠️ **THE RING IS ON `:focus`, NOT `:focus-visible`.** A pad move is a synthetic `.focus()`,
  which the browser treats as programmatic — Chromium grants `:focus-visible` after keyboard-ish
  interaction but not reliably from a gamepad, so the app's own rings cannot be leaned on. The
  layer sets `data-padnav="on"` on `<html>` while a pad is the ACTIVE input (any pointer move
  clears it, so a mouse user never sees a ring), and one rule set in `shell.css` rings plain
  `:focus` underneath it. It is an `outline`, so it moves no layout. Inside `.hud`/`.game-root`
  it takes `--ds-on-field-accent` — **category 3**, because the field is hardcoded dark.

### The in-match contract

**In a match the pad is the robot's.** `GameView` calls `suspendPadNav('match')` for its whole
mount, so there are no focus moves and no synthetic clicks while somebody is driving. The
Controls screen stands the layer down the same way while a rebind is armed
(`suspendPadNav('capture')`) — without it, A-to-activate binds A to whatever row was just opened.

- **A registry, not a boolean.** The two reasons OVERLAP (Controls is reachable from a match),
  and with a boolean the second release would undo the first.
- ⚠️ **`GameView`'s effect is MOUNT-ONCE, with `onExit` in a ref.** It is a fresh arrow every
  render and `App` re-renders on its own every few seconds (the presence poll), so depending on
  it would tear the suspension down and rebuild it mid-match — the same trap the capture effects
  above document.
- **The way back in is the MENU button**, watched even while the layer is suspended because it
  is the way back out. Default `PAD_MENU_BUTTON` (15, D-RIGHT): the one standard-mapping index
  no default bind uses, and `npm test` asserts that against `DEFAULT_BINDINGS` rather than
  trusting the comment, because a future default taking it would make the button that leaves a
  match also drive the robot.
- ⚠️ **EDGE CONSUMPTION.** The press that opens the menu must not also drive, and the press that
  closes it must not fire a shot. `maskPadButtons(held)` records everything held at that instant;
  `GamepadInput.sample` runs `applyPadMask` over the held list **before the chord resolver sees
  it**, and an entry clears when its button is physically released. Same rule as the chord
  resolver's rule 3, same reason. It is module state because the two sides are different objects
  on different loops — the pad-nav rAF sets it, the sim's input manager reads it.

### Preferences, text and glyphs

- **Two new `PadBindings` fields, both NEW SIBLINGS** validated field-by-field like
  `chordGraceMs`: `menuButton` (0..31) and `navEnabled` (default true, the "Controller menu
  navigation" toggle in Controls ▸ Gamepad). Same reasoning as `combos` — an older client ignores
  them and keeps its Esc-only exit. No new storage key: both ride the settings blob that already
  persists and syncs. `App` mirrors them into `padNav.ts`'s little store because the layer is
  mounted outside it; importing `PadBindings` as a value there would close the cycle
  `bindings.ts → padNav.ts`.
- **A text field activated BY PAD gets an on-screen keyboard.** Ordinary buttons, so the same
  layer navigates it and no second input model exists. Caps is ONE-SHOT, and the cap on length
  is the field's own `maxLength` — a keyboard that let a pad user past it would write a value
  the form then rejects.
- ⚠️ **Confirm is not always index 0.** In the standard mapping 0 is the BOTTOM face button and
  1 the RIGHT one; on a Switch pad the RIGHT one is A, so `padConfirmButton`/`padBackButton`
  SWAP for `nintendo`. Relabelling alone would hand that player a legend saying A and a layer
  listening to B. An unrecognised pad stays `generic` rather than guessing Xbox — a wrong glyph
  is worse than a neutral one, because the player trusts it and presses it.
- **No keyboard view keys, and the arrows stay the driver's.** Every bind in this app is
  rebindable, so a navigation layer that ate the arrows would either steal a driving control or
  need a runtime conflict check against `effectiveBindings` on every keystroke.

### Screens with their own step rail, and things you drag

- **LB/RB step through `[data-padnav-sections]` when a screen names one** (`sectionStep` in
  `PadNavLayer.tsx`). Without it, LB/RB step through the list that holds focus, and from a
  control in a body that list is the PAGE rail, so RB on the importer's Model step left for
  Records. The importer's `nav.ds-tabs` is the first user; a wizard or tabbed editor that adds
  one gets the same behaviour from any control on the screen.
- **A draggable thing on a 2D map is a real `<button>`** laid over the drawing by percent, so
  keyboard, screen reader and pad reach it as an ordinary control. Keyboard: arrows move a
  fixed step (Shift a finer one), Home puts it back, each press commits. Pad: A GRABS it
  (`suspendPadNav('handle')`, the layer stops reading the stick and D-pad), the D-pad steps on
  `PAD_SLIDER_REPEAT`, the stick moves at a rate, A drops, B restores the pre-grab position,
  and the status line under the map names the buttons in `PAD_GLYPHS`. Pointer: the drawing
  follows the drag and the move commits on release. `src/robotImport/ui/useHandleGrab.ts` +
  `TopDownMap.tsx` are the reference; `scripts/importpad.cjs` proves all three inputs.
- ⚠️ **Several key presses can land inside one React render.** A handler that computes "move
  from the current position" off a prop reads the SAME stale prop for each, and two presses
  move once. Keep the last emitted position in a ref until the props catch up (`moved` in
  `TopDownMap.tsx`).
- **A pad walkthrough needs a window that paints.** `requestAnimationFrame` does not run in a
  hidden browser tab, and the layer polls the pad on rAF, so a stubbed gamepad in a background
  tab does nothing at all. `scripts/importpad.cjs` stubs `navigator.getGamepads` in an
  OFFSCREEN Electron window, which keeps painting; copy it for a new screen.

## THE MENU STAGE — Home and Play over the field (owner, 2026-10-18, after another sim's home page)

The owner asked for DSIM's front door to look like that home page, and answered every layout question; the
rulings below are theirs, not defaults.

- **ONE stage behind both screens** (`src/ui/MenuStage.tsx`, mounted by `App` while `screen` is `home`
  or `modes`). Going Home → Play is a change of `view`, not a remount, which is what lets the camera
  FLY (`FLY_MS`, `--ds-dur-fly`: 1 s ease-in-out, instant under reduced motion; Back flies it back).
  The 3D fly runs on FRAME time (`stageFly.ts`): a frame advances it at most 50 ms' worth and its first
  frame not at all, so a long task in it (the click's commit, the robot built) holds the camera
  instead of skipping part of the path.
- **The selected game's field.** BIOBUZZ: the match's own 3D scene (`createBiobuzzScene`, lazy,
  `interactive: false`), drawn through `SceneFrame.pose` ON DEMAND (while the camera moves, once more
  50 ms after a move ends, and once when `assetsSettled` resolves for EVERY world it builds: 2026-11-02, it was only the boot's, so an import picked on Play stayed on its outline until another robot was picked and back), not every frame.
  DECODE and Chain Reaction, and BIOBUZZ when the device's view pref is 2D, it is a coarse-pointer
  phone, or the scene fails: the game's own 2D `drawField`/`drawBalls`, drawn once and shown FLAT.
  The scene took 1.3 s (fast line) to 8 s (Slow 4G) to appear, on a dark empty backdrop. ⚠️ **ONE
  REVEAL** (2026-11-04): the stage shows once it is WHOLE (field, robot, the room its tier draws, its
  light), and on the first load the boot screen waits for that (`holdBoot`, capped); otherwise, and
  past the cap, a loading bar stands where the field will be (`StageWait`, after 600 ms), and a room
  that lands after the stage is shown crossfades in. Rules and numbers: `docs/area/biobuzz.md`, THE
  MENU STAGE LOADS IN ONE REVEAL. ⚠️ **NOT THE 2D FIELD UNDER IT**: tried
  the same day, it was a second picture of the field that the 3D replaced a second later (owner: "the 2d
  field for a split second before switching to 3d"). The 3D fades in at `--ds-dur-screen`. ⚠️ **THE
  PLAYER'S ROBOT IS ON THE 3D FIELD ON HOME TOO**, at Play's showcase spot (owner, 2026-11-03: "so that it
  doesn't just suddenly appear and disappear"): it used to join when the fly to Play began and leave
  when the camera was back at Home, so it popped in and out. The 2D stage's robot is still Play's page.
- **The stage's world is never stepped, so the game rests it** (`GameModule.restMenuWorld`, 2026-11-03):
  BIOBUZZ moves its hive NECTAR and flower POLLEN to where a match's physics leaves them, baked from a
  real settle of the stage's `STAGE_SEED` world (`docs/area/biobuzz.md`, THE MENU STAGE'S HIVES AND
  FLOWERS). A new `STAGE_SEED` needs that table regenerated; the STAGE smoke lane fails until it is.
- ⚠️ **THE 3D STAGE DRAWS AT THE PLAYER'S GRAPHICS** (owner, 2026-11-04: "the home/play menu's render
  should match the graphics selected by the user"): their tier, room, shadows, AA, element detail,
  render scale and the device's full pixel ratio, following a change to them. It REVERSES the
  2026-11-01 ruling (Home "still distorted and EXTREMELY laggy on some devices"), under which the stage
  drew Medium in the procedural `arena` at 1.5 dpr whatever the player chose. The distortion was the
  photographed venues, retired the same day (`docs/area/biobuzz.md`, NO PHOTOGRAPH IS PROJECTED ONTO
  GEOMETRY); the cost comes back with a High-or-up pick: the first load and every fly frame pay the
  match's cost. What stayed: the scene draws on demand and boots on idle, shows no perf overlay
  (non-interactive), and `SceneOptions.tunesTier: false` lets Auto measure menu frames without
  stepping the stored tier. A first visit runs Auto's GPU guess on Home, as the first match used to.
- **Home** (`HomeMenu.tsx`): no app-bar fill or mark (the bar keeps only its right-hand cluster:
  profile, Admin, online chip), ONE LEFT COLUMN on a left-to-right scrim — wordmark, sponsor, game
  switcher, the keycaps, the labelled
  social pills, the stats — and the normal footer. Text drawn ON the scrim is category 3 (on-field
  tokens, the sponsor's light-ink cut); the keycaps, pills, switcher and cards keep their themed fills.
  ⚠️ Do not put a colour on `.ds-home` itself: it leaked into the white tutorial card in light theme.
- **Play** (`ModeSelect.tsx`) keeps the app bar (its fill slides down during the fly, a `::before`
  moved by `transform`), the ad strip, no footer, no friends panel. The robot's free area
  (`.ds-setup-view`) is the 3D ORBIT's drag surface (`stageOrbit`; it eases back on release) — the stage
  is behind the shell, so the page owns the pointer — and on a 2D stage the page draws the 2D preview
  there itself (`useStageMode`). Bottom-left: `RobotStrip` (`Menu.tsx`), ONE scrolling row (a plain wheel scrolls it sideways, owner 2026-10-24) of
  `RobotCard`s — the kept unsaved edit, the kept preset build, saved robots, imports. Picking the card
  that is ALREADY on opens the builder (an import's opens the importer). Header: **New robot, Edit,
  Import**. Every gate the old tiles had is kept.
  ⚠️ **THE IMPORT BUTTON IS GATED LIKE EVERY OTHER WAY INTO THE IMPORTER** (merge audit, 2026-11-26).
  `ModeSelect`'s `onImport` is optional and the button is drawn only when it is set; `App` passes it
  only when `importerEnabled()` is true, at BOTH `<ModeSelect` call sites (the live page and the
  `PlayRehearsal` copy, which must lay out the same). It was passed unconditionally and, where the
  importer is closed, just navigated to the robot page, so every production player saw an Import button
  for a feature that is not shipped. A new entry to the importer anywhere in `src/ui` takes the same
  gate (`importerEnabled`, from `seasonVisibility`) or is not drawn. Smoke: "A1:".
  ⚠️ **A DISABLED TILE SAYS WHY ON SCREEN.** A disabled button takes no focus, so a title is never met by
  a keyboard or pad player. Any tile disabled for a reason the player can fix takes a `note`, not only a
  `title`. EXCEPTION (owner, 2026-11-28: "an eyesore, players will know"): Solo record, Ranked and Duo
  record are disabled for an active import and say NOTHING about it; Ranked's "Sign in to play ranked"
  is also suppressed then, since signing in would not enable it. Smoke: "A2:".
- ⚠️ **THE GARAGE RAIL: FROM 1000PX WIDE, IN A LANDSCAPE WINDOW, THE ROBOTS ARE A COLUMN ON THE LEFT**
  (owner, 2026-11-02, on an ultrawide: "the robot selectors are massive and the robot in the
  background is tiny"; picked from three layouts). Measured first: the camera's FOV is VERTICAL, so the
  robot's size follows the HEIGHT of `.ds-setup-view`, and the view was what the 204px picker row and
  the 106px banner strip left: 880px at 3440x1300 but 190-250 at 1280x610, 1366x657, 2000x670 and the
  owner's ~1700x590, beside 320px cards that each repeated the robot's picture. Now `[rail | robot |
  modes]` (`--play-rail` clamp 300..340, `--play-side` clamp 344..420, shared with the 2D stage, which
  centres under the same space): the view is the page's full height (470 at 2000x670, 457 at 1366x657,
  410 at 1280x610). The rail is as tall as its cards, never past the page, and scrolls vertically.
  Wherever the picker is a column (the rail; a portrait window's, beside the modes) a card is COMPACT:
  a 64px picture, the name, the team, and the build as ONE text line ("Mecanum · Single turret center",
  ending in an ellipsis), with the three actions sharing a row under the title. Under 1000px (the robot
  would be a slit between two columns) and on a phone, the row layout is unchanged. `SETUP_FRAME_MAX_H`
  (840) caps the box the camera frames, so a tall window (3440x1300) does not blow the robot up beside
  fixed-size panels.
  **ONE INSET IN THE RAIL, 16, like the modes card** (measured with `scratch`-style DOM probes, owner
  2026-11-02: "make sure padding is correct"): the head's padding, the first card under the head's
  line, the list's sides and foot. The horizontal strip's track room had left 20 / 13, and a thin
  scrollbar took the right inset to 27 while the list scrolled, so the vertical list has NO BAR (the
  wheel scrolls a column natively; the fades say there is more). The title is a 32px row like a modes
  group's head, so "Robot" and "Solo" stand on one line. ⚠️ **THE RAIL IS HEIGHT-BOUND**: the actions
  share the title's row where they fit (a 340px rail) and wrap under it only on a narrower one; the
  second row put the third card out of view at 2000x670. The columns' caps are a 1080p window's
  (`--play-rail` 380, `--play-side` 460; owner, 2026-11-02: "slightly too small" there at 340 / 420), and
  from 860px tall the modes' tiles are 56px and the rail's pictures 72px. Two steps DOWN on a laptop's
  short window (2026-11-03; 1366x657, 1280x610 and 1700x590 showed two cards and a cut third with the
  tutorial offer up, three now): under 760px tall a card drops its team line and its picture is 48px;
  under 640 the head is one 32px row of the actions, its title `.ds-sr`-style. The banner strip under Play
  is the compact 72px frame on a window 820px tall or less (`BannerStrip fitted`, `docs/area/
  monetization.md`). ⚠️ **AN IMPORT DISABLES SOLO RECORD, RANKED AND DUO RECORD** (owner, same day):
  they start no import (`robot-import.md`), and used to start the last standard robot under a "Uses your
  last standard robot" note. ⚠️ **ON PLAY, VIEW HEIGHT IS THE CRITERION**
  (owner, 2026-11-02): responsive layout elsewhere follows width as usual, but here the camera's FOV is
  vertical and the rail stacks its cards, so Play's budgets and breakpoints read the window's height.
  Name the binding constraint from measurements before choosing one.
- ⚠️ **NEW ROBOT IS A BUTTON, AND THE STRIP HOLDS NO PRESETS** (owner, 2026-11-01: "i should NOT have
  to scroll an extreme amount in thr play menu to get to 'new robot'"). It was the strip's LAST card,
  after saved robots, imports and every preset: 1,464 px of sideways scroll at 1366x657 on first
  launch, 7,108 px for Chain Reaction with ten imports (measured by a user-perspective audit). As the
  first card it pushed the robot being driven off a phone's panel, so it is in the panel head
  (`startNewRobot`: the first preset's build under the player's name, then the builder). The presets
  are the builder's Start from. **Edit** says what a second click on the card that is on does.
- ⚠️ **A PICK NEVER MOVES THE ROW OR LOSES A BUILD** (same audit): the build on was a card only while
  it was on, so picking a saved robot removed it, the row slid 332 px left under the cursor, and an
  unsaved build was gone. Two per-game slots for the page load (`keptEdits`, `keptPresets` in
  `Menu.tsx`) hold the last unsaved edit (an "Unsaved" badge) and the last preset build driven, each
  in a fixed place; a slot empties only when its build is saved. Which card is on is the build object
  itself, because the presets' own match and the cards' `sameRobot` disagree on the default robot.
  ⚠️ **EVERY CARD THAT IS NOT A SAVED ROBOT OR AN IMPORT SAYS WHAT IT IS** (owner, 2026-11-04: Play listed
  four robots beside the builder's "Your robots 3/3"). The kept PRESET build had no badge, so after New
  robot it read as a fourth saved robot: it says "Preset" now and the kept edit says "Unsaved", a word
  for a build the player made and never saved. The strip is the builder's two lists
  (`settings.savedRobots`, this device's library) plus those slots, and the 3/3 cap counts only the saved
  list. **DELETING A SAVED ROBOT REMOVES IT FROM PLAY** (`removeSavedRobot`, `src/ui/savedRobots.ts`): when
  it was the robot being driven, the next saved robot (the one that took its place, else the last) is
  driven instead, else the default preset's build under a fresh player's name; and no copy of it stays in
  the kept slots. It used to drive on with the deleted build, which Play then listed as an "Unsaved" card.
  ⚠️ **ONE EDIT, AND A CARD ONLY PICKS** (owner, 2026-11-06: "kinda weird to have the pencil on each
  robot be robot name edit but also have a separate edit button to go into the actual edit menu"). A
  robot card carries no ✎ (`RobotCard` takes no `onEdit`; `ds-opt-edit` is deleted): a ✎ reads as "edit
  this robot", and it opened a rename dialog while Play's Edit opened the robot page. Now Play's **Edit**
  (the robot panel head) and a second click on the card that is on, an import's included, open the robot
  page; a builder-list card loads the robot into the panel under the list. The NAME, TEAM NAME and TEAM
  NUMBER are fields there beside everything else about the robot: Build's first row for a robot built
  here (saved by Save changes, as any build edit is), and the same three fields at the top of the
  Imported robot panel for an import (`IdentityField` in `robotImport/ui/ImportedRobots.tsx`), written to
  the device library (`updateIdentity`) and the active spec on Enter or when focus leaves, with the
  limits `coerceSpec` has (`identityPatch`/`cleanIdentity`, `src/robotImport/identity.ts`: 24 / 48 /
  0-99999; an empty name puts the stored one back). Renaming an import never opens the importer.
  The builder lists keep their ✕.
- ⚠️ **PLAY'S RIGHT COLUMN IS EVERY MODE, ONE CLICK AWAY** (owner, 2026-11-01: "VERY, VERY awkward to
  navigate the tiny panel on the play page. The current main's navigation is 1000% easier"). ONE card
  (`.ds-play-modes`), two labelled groups the way main's "Pick a mode" page lays them out: **Solo**
  (Solo practice, Free drive, Solo record, a Setup button; the one-line summary under them, "Red
  alliance · 2 other robots", is GONE: owner, 2026-11-02, "I dont know why this is here") and
  **Multiplayer** (Ranked, Duo record, New room, Browse rooms, Competitions, LAN), two
  tiles across (`.ds-play-tiles`; an odd count gives the first tile the whole row). It used to be
  Match setup and Practice setup scrolling in a 420px column with Solo and Multiplayer pinned under
  them, each REPLACING the column with its list and a Back: two clicks and a scroll to any mode, in a
  column that showed a card and a half at 1366x768. The setup cards are the Setup popup (above).
  One card, not one per group: the second head and padding scrolled the column at a 1366x768 laptop's
  657px viewport.
- **The camera frames what the page leaves free**: `insetsFor` reads `.ds-setup-view` (Play) and the
  column's right edge (Home) off the DOM and hands them to the scene as `insets`. Poses are the
  hand-tuned `POSES`/`SHOW` constants in `menuStagePoses.ts` (DOM-free, so the BIOBUZZ RENDER lane
  reads them); the showcase spot is on open floor, clear of the hive's legs.
- **HOME'S HIGH SHOT** (150 in up) smeared every photographed venue, even drawn as relief; that is
  one of the reasons they were retired (2026-11-04). The RENDER lane sweeps both stage eyes with the
  match's (`sweepMatchEyes`), so a venue that blocks or smears from there fails like one that does
  in a match.
- ⚠️ **A PHONE'S HOME IS NOT ON THE STAGE, AND IT FITS AN iPHONE SE IN SAFARI WITH NO SCROLL**
  (owner, 2026-10-18: "restore that page … to the original one", alpha's; then "fit without needing
  to scroll for any phone"). Below 720px `App.tsx` mounts no `MenuStage` for Home and passes no
  `stage`: it is the normal shell (`.ds-app.is-home`) and `HomeMenu stage={false}` renders alpha's
  order, compacted by `.ds-app.is-home …` rules in the phone block:
  - no footer (`> .ds-foot` hidden); a "More" link opens a bottom sheet (`MoreSheet`, `useDialog`)
    with the stats breakdown and the SAME footer contents (`FootBody` from AppShell, via
    `FootContext`). So the sponsor's footer credit and the consent link are never copied.
  - labels-only keycaps (`.mh` hidden; Play keeps its queue count), the switcher on one row of
    three equal segments, and the social pills as three equal icon + name pills on one row (owner:
    "full text instead of icons"; `--ds-t-md`, which is what fits "Instagram" at 360).
  - the stats as one line ("N players · N games played") on ONE BASELINE (`align-items: baseline`,
    tight line-heights; the tiles had been centred on each other, owner: "on the same row"), no bar queue line (it ran the profile
    button 2px off a 390 screen), and the column centred in the height left.

  Measured `scroll 0` at 375x550, 360x640, 390x664, 360x740, 414x736 and 390x844, all three games,
  both themes; the column ends at 499px. A smaller or sideways phone may scroll (owner's call).
  **The base `.ds-home*` / `.ds-homestats*` / `.ds-menu` / `.ds-menu-btn` rules are alpha's
  verbatim**; the desktop look is `.ds-app.stage-home …` overrides and the phone look
  `.ds-app.is-home …` overrides, so neither reaches the other. Scope any new Home rule the same way.
  ⚠️ **A `.ds-app.stage-home` override out-weighs the shared `.ds-seg.on`**, so every state it restyles needs
  its own `.on` twin. The switcher's unpicked fill (`--ds-panel`) won over the picked chip's accent, and
  the accent-ink label vanished into it (white on white in light, dark on dark in dark) until
  `.ds-app.stage-home .ds-home-games .ds-seg.on` set its own `background`.
- ⚠️ **THE TUTORIAL OFFER AND THE REJOIN BANNER ARE ON PLAY**, desktop and phone (owner,
  2026-10-18), as `.ds-setup-notice`, opaque, with the floating edge. It is a SIBLING of
  `.ds-setup-view` (2026-11-02), placed against `.ds-setup`: in the garage rail it HEADS the rail
  (`.ds-setup.has-notice` adds the row), and everywhere else it floats at the top-left of the robot's
  space as before. There the view gets `.has-notice` and a left padding the width of the stack, so
  the 2D robot (sized off the content box) and the 3D camera (`insetsFor` reads the content box)
  stand BESIDE the cards. On a phone they span the robot band, over the robot (the owner's choice).
- Phone Play keeps its stage: the robot in a top 42dvh band, Modes | Robot toggle buttons under
  it (Modes first; the page scrolls on Modes), no per-game queue line and no "· N signed in" in the bar (≤ 440px), and
  no scroll track (a narrow desktop window carried Home's track into Play and overflowed it by 10px
  at 360x740).
  ⚠️ **The band is CLAMPED so a short phone's Robot tab fits** (2026-10-24): `height: clamp(120px,
  100dvh - 370px - var(--ds-bar-h), 42dvh - bar - 16px)`. 370 is everything else on the Robot tab but
  the bar (tabs 36, picker 214, the 72px banner strip, the gaps; 438 with the pinned Solo / Multiplayer
  buttons, gone 2026-11-01); the bar is 103px since it holds the sections' row (2026-11-01). Without it
  the strip alone pushed 360x640 Play 51px past the window; measured after the row, 360x640 fits to
  the pixel. Change the picker's or the strip's height and that number moves with it.
- ⚠️ **EVERY WINDOW SHAPE IS COMPOSED, NOT ONLY FITTED** (owner, 2026-11-01: "Aesthetics matter. Do the
  placements MAKE SENSE AND LOOK GOOD? For ALL dimensions, even ultrawide or super thin?"). Swept
  offscreen at 24 shapes (5120x1440 and 3440x1440 down to a 280px folding phone, landscape phones,
  portrait tablets) over Home, Play, Setup, Configure, Controls, Records and DECODE's 2D stage
  (`scratch/aesthetic/` in the alpha-ux worktree has the sweep). What it changed:
  - **A 2560px BAND** (`--ds-wide-max`): past it the bar's items, Play, the shell's body, the footer
    and Home's column (`--home-inset`) keep to a centred band, and the 3D field frames inside it
    (`insetsFor`'s right inset); only the stage stays full-bleed. At 3440 and 5120 the robot panel
    ran 1,800-4,600px wide for one card and the bar's sections were 2,000px from their page.
  - **THE ROBOT PANEL IS AS WIDE AS ITS CARDS, CENTRED UNDER THE ROBOT** (721-999px landscape since
    2026-11-02; wider is the garage rail): full width it was one card at the left of a 900-1,800px
    panel, unrelated to the robot above.
  - **A PORTRAIT WINDOW (721px+, taller than wide)** puts Home's column on top, centred, and the
    field below (its scrim is laid on the column, so it ends under it at any height; the 2D field
    sits at the window's foot), and gives Play a full-width robot band on top with the picker and
    the modes side by side under it. Beside the column the field had ~300px at 820x1180 and ran off
    the edge; beside the modes the 3D camera could only fill a 460x800 space with floor.
  - **THE STAGE'S FOV WIDENS FOR A TALL FREE AREA** (`fitFov`, `STAGE_MIN_ASPECT` 1.5): the poses'
    FOV is vertical and was set on landscape windows, so a narrow area cut the field and robot off.
  - **Play's settings column is never under 344px** (`max(38vw, 344px)`): at 311 "Browse rooms"
    wrapped. **A 280px phone** takes one tile a row and sizes the game switcher to its labels.
  - **The builder hero's Play button is its own grid cell** (`'view play stats'`), the card's full
    width on a phone-width card, where in the name's column it broke onto two lines.
- ⚠️ **BOTH SCREENS FIT THE WINDOW; THERE IS NO PAGE SCROLLBAR** (owner, 2026-10-18). Measured
  `scrollHeight - clientHeight` = 0 on Home and Play at 1920x1080, 1536x864, 1366x768, 1280x720,
  and on both at 390x844 and 360x740 (`scratch/stage.cjs` prints it per size); a phone's Home down
  to 375x550 (above). A landscape phone (844x390) scrolls. Home's bar is OUT OF FLOW and a window ≤ 820px tall takes a tighter column. `.ds-app.on-stage` is `overflow-y: auto`, not the shell's always-on `scroll`.
  ⚠️ **"TALL ENOUGH" IS A LAPTOP'S BROWSER VIEWPORT, NOT ITS SCREEN** (owner, 2026-11-01: "for some
  weird screen types, the entire homepage does NOT fit"). The tabs, address bar and taskbar take
  ~110px: a 1280x720 screen shows ~610 and a 1366x768 one 625..657. Home scrolled at every width under
  ~640 tall. So Home steps down twice more: ≤ 700px tall drops the stats breakdown, the column's
  padding to 16 and its gap to 8; ≤ 600 drops the keycaps' sub-lines. Play's floor is 400 (not 480)
  and its tiles a step tighter at ≤ 700. Swept 721..2560 wide x 540..900 tall plus three portrait
  tablets (`scratch`-style sweep, one offscreen window resized through 102 sizes): Home fits at all
  102; Play fits from 625 tall at every width and from 600 at 1024 wide and up. Under that the
  column scrolls on a thin track rather than cutting a tile off.
- **HOME'S STATS ARE ON SCREEN FROM THE FIRST FRAME** (owner, 2026-11-01: they "load AFTER the data is
  received from the server, so it shifts UI"). Home's column is centred, so a block that arrived a
  second in moved every keycap up by half its height. With a game server configured the tiles and the
  breakdown render at once, a dash for each number until `fetchGlobalStats` lands; a failed fetch keeps
  the dashes rather than removing the block, which would be the same shift the other way. Since
  2026-11-02 a returning device shows the counts it last saw (`HOME_STATS_KEY`) instead of dashes, with
  `aria-busy` on until the fetch answers; each number is keyed on its text, so only one that changed
  fades in (`.ds-arrive`). The fetch starts only after mount and waits on the router (one round trip
  warm, ~4 s when an idle one wakes). Still measured: a first visit on a PHONE re-centres its one-line
  stats when the dashes become numbers (layout-shift 0.0008); the desktop tiles do not move.
- **THE ADMIN LINK ON HOME is a plate like the two chips beside it** (owner, 2026-11-01: "genuinely
  very off"): it was the bar's outlined ghost button, an unfilled box with a pale edge over the scene,
  taller than the chips, whose hover fill (`--ds-panel`) was white under on-field white text in light
  theme. On `.stage-home` it takes the chips' `--ds-scrim-strong` plate, size and height.
- ⚠️ **THE PLAY LIST'S ENTRIES OPEN AS POPUPS OVER PLAY, ALL 520px** (owner, 2026-10-24: "instead of
  opening new pages, i want things to show up the way the New room screen shows up. use the same width
  for every popup"). Multiplayer reads Ranked (renamed from Find match), Duo record, New room, Browse
  rooms, Competitions, LAN. `POPUPS` in `App.tsx` lists the screens (`matchmaking`, `duorecord`,
  `lobby`, `rooms`, `competitions` without a `sub`, `lan`, `record`): each keeps its URL, so a reload or a
  link opens Play with it up, but it renders in ONE `.overlay.ds-popup-host` in the SHELL's tree with
  `ModeSelect` mounted under it. They used to be early returns, and an early return remounts the stage
  (the WebGL scene) and Play (its list state) on every open. `popupShell` (`PopupPanel`: `useDialog`,
  a close control LAST in the DOM so focus lands on the popup's own first control, Escape closes) is
  handed to `Matchmaking`, `Lobby`, `LanPanel` and `RecordRun` where `shell` used to be, and wraps
  `RoomBrowser` and `CompList` directly; closing is `navigate('modes')`, so Play's list is where it
  was. A state that was ALWAYS full-screen (a joined room, `MatchStrategy`) does not call it and fills
  the host, opaque, as the same component instance, so no socket drops. The shell's `FriendsProvider`
  reports `lobby` (`match` for Solo record) under one, which is why the separate presence heartbeat
  and ranked's own `AccountSync` mount are gone. Every `OverlayDialog` takes `.ds-popup` too, so New
  room and the start guards are the same width. Browse rooms' Host a room closes the popup before
  New room opens, so two scrims never stack.
  ⚠️ **NO SHELL BACKDROP OVER A POPUP.** The early returns used to keep the gates, the claim and notice
  dialogs and the announcements off a room by replacing `AppShell`; inside it, they would land on a
  joined room or the 20-second strategy window. So all of them wait while `popup` is set (`modalsWait`,
  the gates' `suspended`, Announcements unmounted) and show once the player is back on Play. Under a
  full-screen state `shell.css` sets the bar, the footer and Play to `visibility: hidden` so Tab cannot
  reach behind it. Ranked's **Match found** is `popupShell(body, true)`: no × and Escape does nothing,
  because the clocks are running and leaving only parks the seat for the takeover to pull back. A
  plain search closes and keeps searching in the queue bar.
- **ONE SPACING**: Home has one inset (`--ds-s-7`, the bar's too) EXCEPT the column's left, which is
  `--home-inset` = `max(48px, 7vw)` (owner, 2026-10-24: "all the homepage things are too left"; 90px
  at 1280, 134px at 1920). The scrim's solid stop, its width and the 2D field's free area all add it,
  and the 3D camera needs nothing (`insetsFor` reads the column off the DOM), and one gap between groups
  (`--ds-s-4`, `--ds-s-3` when short); no group carries a margin of its own.
  **Every group is CENTRED on the column's axis** (owner: "center this"), and the switcher, the pills
  and the two stat tiles stretch to the column's width, so it has one left and one right edge. The
  three-across rows (switcher, pills, stat tiles) share ONE gap (`--ds-s-2`) and EQUAL items
  (`flex: 1 1 0`), so the switcher's and the pills' edges line up; "Chain Reaction" fits a third
  only at the 8px inset given and never wraps.
- **The desktop scrim is SOLID behind the whole column** (to the inset + 444px) and only then fades,
  and the online chip has a `--ds-scrim-strong` plate: the BIOBUZZ warehouse is bright in places
  (`contrast.mjs` checks the pale text against its 99th-percentile wall). **The 2D field** is FLAT and
  top-down (2026-11-01; it was tilted in CSS, `rotateX(50deg) rotateZ(-30deg)`, which drew a flat map
  in perspective and read as distorted, and BIOBUZZ falls back to it): one size on both screens,
  `--stage2d-size`, the free area right of the column and between the bar's cluster (64) and the footer
  (48), 24px clear of each edge. Play moves it under the robot's space and dims it to 0.35. The fly
  animates `transform` and `opacity` only; it used to animate width and height, a layout per frame. Play uses 16px for the page edge, the gap between areas and
  the panel padding. `.ds-panel + .ds-panel`'s margin is zeroed in the setup column, whose flex gap
  owns it, so a 32px gap never appears.
- **A lost WebGL context drops the stage to its 2D field** (`webglcontextlost`), the way a match
  drops to 2D. Before this, the stage showed an empty backdrop.
- ⚠️ **THE 2D STAGE IS AN `<img>`, NOT A CANVAS IN THE PAGE.** The field is drawn once into a
  detached canvas and shown through `toBlob`. A canvas left in the page went BLANK after any window
  resize (pixels still readable in it, nothing on screen, a redraw did not bring it back; a fresh
  canvas or an image did) — measured offscreen 2026-10-18, and a phone rotating is a resize. The 3D
  stage draws once more 150ms after a resize settles, for the same reason. Never HIDE a mounted stage
  (`display: none`, `visibility: hidden`): a 3D scene that drew and was then hidden came back blank.
- **Every picker card carries its robot's picture**, presets included (owner: "I can't see the
  robot"). The 2D robot on Play is sized to the free area (`ResizeObserver`, 96..400px).
- **BIOBUZZ is the default, Chain Reaction is last** (owner, 2026-12-25). `SEASONS` is the order every
  picker lists; a list a player reads uses it (or `SEASON_ORDER`), never `GAME_IDS`, whose first entry
  is the unknown-game fallback and stays DECODE. A first visit and Account's reset start on
  `newPlayerSettings()`; `defaultSettings()` stays DECODE for the coercers.

## The first load and screen changes (2026-11-02)

Owner: the first load was an old static page, then a black field, then missing counts; every
transition should feel smooth "but not with excessive or annoying animation". Measured cold, in an
offscreen Electron window, unthrottled and on Chrome's Slow 4G profile (`scratch/coldload/` in the
worktree that did it; frame sheets in HANDOFF's 2026-11-02 section).

- ⚠️ **THE BOOT SCREEN IS `#seo-home`, BESIDE `#root`, NOT IN IT.** It was the pre-stage centred
  menu inside `#root` (DECODE picked, links that reload the page), replaced by the real Home in one
  frame when React mounted: 0.3 s on a fast line, 7 s on Slow 4G (the 901 KB entry bundle). With JS on
  (`data-boot`, stamped by an inline script) it is now a loading screen: the mark, the sponsor line,
  a bar that shows after 600 ms. Its ground is the screen it hands over to: `stage` (the menu stage's
  colours, pinned to the tokens by `npm test`) or `shell` (themed `--ds-bg`), from the path and the
  phone breakpoint. React mounts under it and `dismissBoot` (`screenFade.ts`) fades it once the first
  screen has painted, and once a 3D stage is whole, its room included (`holdBoot`; at most
  `HOLD_MAX_MS`, 6 s after mount since 2026-11-04, past which the stage shows what it has), so Home
  appears once, whole. The menu, game
  links and footer are hidden in that look, not removed: they are still what a crawler and a no-JS
  client get, and the sponsor line is a contracted placement.
  ⚠️ **It names system fonts only**: with the app's families in its list the words jumped 7px when their files
  landed. And it waits for those two files (`main.tsx`, at most `FONT_HOLD_MS`, 3 s), so Home is never laid
  out twice.
- **A baked-closed build (the alpha) waits on the boot screen for its first access answer**
  (`main.tsx`, `GATE_WAIT_MS` 10 s), so a tester no longer sees "Alpha is closed · Checking your
  account…" on every cold load. An idle `dsim-alpha-primary` took 7.8 s to answer `/api/status`.
- **ONE SCREEN FADE, `--ds-dur-screen` (200 ms), entry only** (`docs/ui-standard.md` §7): a route's
  content (`AppShell`'s `page`, App's screen, or `modes` under a popup; not the sub-route), popups
  and dialogs (`.overlay`, `.ds-modal-backdrop`), the presence chip, the 2D stage picture, a match
  opening (a `--ds-stage-bg` cover lifts off `.game-shell`: a fade from opacity 0 showed the page's
  `--ds-bg`, white in light theme, between two dark screens), and the shell mounting again after a
  match (`.ds-arrive` on `.ds-app`, decided at mount by `bootDone`; never flipped onto a mounted
  element, which would start the fade on a screen already showing). The stage itself does not fade
  on return: its ground is there at once and its field fades in on its own.
- ⚠️ **NEVER A BLANK SCREEN** (owner, 2026-11-04: a tester left a room and sat on Play's field with
  no bar, rail or modes; the cause was not reproduced). Two nets. `AppBoundary`: a page that throws
  shows "Couldn’t show this page." and Back to Home under the bar (reset by the next page), and a
  throw outside the shell gets a full card whose button reloads Home (`main.tsx`). `useStageWatch`
  (`shellWatch.ts`) on Home, Play and the popups over Play: when none of the page's own UI is on
  screen (faded out, hidden, off screen, or under the stage) for 3 s it finishes the shell's
  fades, removes a boot screen that never left and resets the scroll; 2 s later, still blank, it
  goes Home, once per page. Both log a warning (`[app]`, `[shell]`). Smoke: "blank page:".
  **A physics engine that does not load is a card too** (`StartFailed`, `AppBoundary.tsx`): nothing
  mounts until `initPhysics()` answers, so a rejection (a browser or mode that refuses WebAssembly) left
  the boot screen up for good, with no message and nothing to press. `main.tsx` handles the rejection:
  `bootFailed` mounts the card (named cause, one Reload button) and the boot screen fades off it like
  off any first screen; a site closed in the meantime still gets the closed screen first. Smoke: "boot:".
- ⚠️ **THE FIRST PLAY CLICK** (owner, same day: "Extreme lag when clicking play for the first time").
  Profiled: every card on Play carries a BIOBUZZ 3D picture, made on first sight, and with no builder
  turntable to borrow the batch made a scene of its own at the PLAYER's tier. On Ultra that scene built
  a room environment map and drew with shadows: 640 ms of shader-compile waits (`getProgramInfoLog`),
  a 559 ms task and a 191 ms frame gap in the camera fly, on a fast desktop. Fixed at the cause: a card
  on Play (`onStage`) is drawn at `menuTier()` (Medium, Low on a Low device), never through the
  turntable; since 2026-11-04 the stage beside it draws at the player's own tier, so on High or up a
  card is plainer than the robot behind it; the cache keys on the tier, so the builder still draws its own at the
  device's. And the cards are drawn ahead, while Home is idle after the boot screen
  (`GameModule.warmCards`), so the click does none of it and no card swaps a schematic for a render
  under the cursor. After, same session: no task over 100 ms after the click even at 4x CPU, worst fly
  frame gap 58 ms (70 at 4x). What is left is the fly's own per-frame rendering.
  **2026-11-04, the rest of it** (owner: "it looks like there is no animation at all"): Play's page is
  rehearsed on Home idle (`PlayRehearsal.tsx`), the match warm-up waits for the fly (`stageAtRest`),
  and the stage's frames keep the sun's shadow map (`SceneFrame.still`). `npm run firstload -- --check`
  holds it; numbers in `docs/area/biobuzz.md`, THE MENU STAGE LOADS IN ONE REVEAL. ⚠️ **ANYTHING NEW
  ON PLAY'S PAGE IS IN THE REHEARSAL FOR FREE; ANYTHING NEW THAT RUNS ON ITS MOUNT RUNS THERE TOO**:
  a mount effect with a side effect (a fetch, a focus, a log) must tolerate a hidden, inert mount.
- Not changed, measured: the 3D scene's build costs two long tasks (~690 and ~460 ms on this machine)
  right after the first load, under the boot screen now; the sponsor logo (two 30 KB PNGs) lands about
  a second after Home on Slow 4G, into its reserved box.

## Where a navigation lands (2026-11-04)

Owner: Configure ▸ Network clicked from a scrolled Graphics stayed scrolled; "make sure weird things like
this dont happen for all other page transitions". Cause: shell screens scroll inside `.ds-app`, which stays
mounted across every shell navigation, so each new page inherited the old offset (clamped to its height);
`window.scrollTo` does nothing here. Measured on the alpha build before the fix: **76 of 78 landings wrong**.
All of it now lives in `src/ui/pageScroll.ts` (DOM) and `src/ui/pageScrollRules.ts` (the rules, DOM-free).

- **A new page lands at its top**: a route, a Configure section, a Records tab, Profile's two pages, a
  player, a competition page. `AppShell` runs `useRouteScroll` on App's `scrollPage` (the screen plus the
  route part that replaces the content); it zeroes `.ds-app` and every scroller nested in `<main>`, before
  paint. A popup is Play's page, so Play does not move under it. Navigating to the address already shown
  (a re-click) goes to the top too.
- **Back and Forward restore** the offset the page was left at. Every history entry is keyed:
  ⚠️ **write history only through `pushRoute` / `replaceRoute`**, never `history.pushState`; a raw
  `replaceState(null, …)` wipes the key. A restore waits up to 2.5 s for content still loading and gives
  up when the player scrolls.
- **Anchors**: `navigate(screen, args, 'standing')` or an address `#id` lands the element (`id`, or
  `data-anchor="…"`) 16px under the bar, waiting up to 4 s for it to render. My records' "Standing and
  messages" and the footer's Data (`/privacy#your-data`) use it. No `setTimeout(scrollIntoView)`.
- **In place does not move the page**: a filter, a board pick, a select, a toggle, a fold, a game switch
  on the same page. A list whose rows are replaced calls `useListTop(key, panelRef)`: its own scroller goes
  to its first row, and the page moves only if that first row is above the view (Leaderboards' board and
  filters, match history's filters and Prev/Next, the competitions scopes). "Load more" appends.
- **A tab strip that is not a route** calls `usePageTop(key, regionRef)` (the console's tabs, the
  importer's steps). `npm test` ("page scroll:") fails any new `ds-tabs`/`ds-subnav`/`tablist` strip that is
  neither listed as routed nor calls one of the two hooks, and any history write, shell reset or anchor jump
  outside `pageScroll.ts`.
- **Focus follows**: after a page change focus goes to `[data-page-focus]` (Configure's section), else the
  page's `h1`, else `<main>`, with `preventScroll`; an anchor takes focus itself. Not on the first load, and
  never out of a dialog or popup. ARIA tablists keep focus on the tab (`usePageTop(…, false)`). Those
  targets take no ring (`[data-scroll-focus]:focus`).
- **Instant, always.** Nothing here animates, so `prefers-reduced-motion` has nothing to cap.

**The check:** `DSIM_SCROLL=only npm run shiftaudit` (build, then `npx vite preview --port 4173`; ~2 min,
offscreen and muted). At 1366x768 and 390x844 it opens 18 transitions (the bar's sections, the mark, five
Configure sections, Records' tabs, Profile's pages, footer links, the Data anchor) scrolled down, clicks
with real input events, and asserts the new page is at 0 (or the anchor under the bar), nothing nested is
still scrolled, focus is in the new page, and Back restores the old offset; plus two in-place controls and
a cold `/privacy#your-data` load. Every shell page is padded to 3000px so a short destination cannot pass by
clamping (`DSIM_SCROLL_PAD=0` turns it off). A full `npm run shiftaudit` includes it; `DSIM_SCROLL=0` skips it.

## Configure — the sections, and the three rules that hold them together

`src/ui/Configure.tsx` routes five keys at `/configure/<key>`. ⚠️ **ROBOT IS CONFIGURE'S FIRST SECTION** (owner, 2026-11-01: "The robot configure menu feels like it should be in configure"; it was a Play page without the sub-nav from 2026-10-13). It is in the sub-nav (hint "Build, save & import" where the importer is open, "Presets, build, intake" where it is closed: `hintOf`; the Network entry follows the same rule), a bare `/configure` opens it, its trail is Configure's, and the importer's up is Configure. Home's Configure keycap reads "Robot, controls & settings". The builder also carries a way back in its hero, **Play with this robot** (`onPlay`), beside the bar's sections. **Save changes** updates the saved robot being edited (`editingSaved`, the slot last on, forgotten on another kind of pick), with **Save as new** beside it: Save used to add a copy every time, so with three saved an edit could not be saved at all. Leaving a match lands on **Play**, not Home (`exitGame`; a test drive and a competition match keep their own returns). Play still picks the robot (the strip) and opens the builder (Edit, New robot). **Robot type** (Standard / Sandbox, `RobotKindRow`) is the first row of the
Build panel; Sandbox adds rows to the blocks already there (`src/ui/SandboxRows.tsx`) and a Measured numbers
block at the end, never a page of its own, and Standard and back restores what was set
for that robot and no other (`src/ui/sandboxKept.ts`), every number Standard clamped included, less one the
player changed in between. **A builder number is a `DialField`**: on a sandbox robot a typed field with its unit
over a slider that runs in ratio and round numbers when its range is 10 to 1 or wider (`dialScale.ts`), on a
standard robot the readout and even slider it always was. A new sandbox control
goes in the block of the mechanism it belongs to, and a standard robot never shows it. **The ARRAY is the order on
screen; the KEYS are shipped URLs** (`audio` is Audio and Visual), so reordering must never
rename one. Order is task order — Robot, Controls, Audio and Visual, Graphics, Network:
build it, learn to drive it, set up the session, the two output sections, then the connection.
**Network** (`NetworkSection.tsx`) holds client prediction, which sat in a Controls fold until
2026-09-22 (owner: "Network prediction should NOT be part of controls") — it is how this machine
draws its own robot in a 3D-physics room, not a control, and not Graphics either.
It also holds "Show other players’ imported robots" (`importVisualsPref.ts`, the room relay's download): per
device, and every game has it — Graphics is hidden for a game with no 3D view, and the 2D picture is a
download too. **A sub-nav hint
is optional**: Audio and Visual's "Follows your account" and Graphics' "This device only" said
where the settings are stored, which nobody picks a section by, and went as clutter.

- **ONE SPELLING OF A PICK: `OptRow` / `ToggleRow` (`src/ui/OptRow.tsx`).** There used to be
  three — a single tile whose LABEL carried the state (`Auto intake ON`), a two-tile `Off`/`On`
  row, and a segmented strip — and the first is the bad one: the tile is already filled accent
  when it is on, so the word says a second time what the fill says, and an unlit `Sorter OFF`
  beside a lit `Sorter ON` reads as two different controls. Every boolean and small enum in
  Configure goes through this component, which is also where the `aria-pressed` fourteen
  hand-rolled toggles were missing comes from. **Toggle buttons, never an ARIA radiogroup** —
  a radiogroup owes roving tabindex and arrow keys, and half that pattern is worse than none.
- **RARE CONTROLS FOLD; THEY ARE NOT ROUTED ELSEWHERE.** `<details class="ds-fold">` — Graphics
  ▸ Advanced (the sixteen overrides the Quality preset already sets), Audio ▸ Individual sounds
  (the six per-emitter trims). A fold is for a RARE control, not an ORPHAN one: Controls ▸ More
  held touch controls and network prediction because neither was a binding, which put the one
  control a phone needs last on the page — touch is the first panel now, prediction is Network. Closed
  it is one row; open it is exactly where it was, so nothing is hidden from somebody who knows
  it exists. `.ds-fold.inset` is the variant for inside a panel body, where a second card would
  be nesting. The marker rotates and `[open]` changes a border COLOUR, never a width.
- **THE ROBOT PREVIEW STAYS ON SCREEN, AT THE TOP.** Owner ruling, 2026-09-22: the 260px rail is
  gone — it kept the robot on screen but read as a widget parked beside the build — and `.ds-hero`
  is pinned flush under the app bar from 1100px up (not at 720px tall or less). ⚠️ **The strip that
  was reverted before held 26% of a 720px viewport, and the cause was the stat tiles**, never the
  sprite. The chip wall that replaced them failed the other way: nine chips wrapped inside 96px,
  scrolling in both directions between 1100 and 1280 with the top chip clipped and the name cut to
  "My Ro…", and under 1100 the card was 509px tall (690 on a phone). **It is ONE card now, laid
  out by a CONTAINER query on its own width** — the viewport breakpoint gave a 535px card a strip it
  could not hold. The picture is a 160px-tall box in a column of `minmax(200px, 30%)` (owner,
  2026-09-23: "the robot should take up the left fourth - third"; it was 96px and too small to
  read); beside it the name and the team, ONE LINE each, scrolling when they do not fit (`Marquee`
  — wrapped, a 24-character name broke mid-word across three lines at 1100), and ONE build line
  (`buildWords`); then a FIXED grid of six numbers, 3×2 or 2×3, so no season's stat can widen or
  deepen the card. About 178px as a strip, so it pins only from **860px** tall (it was 721 at
  114px). On a phone the numbers go under the picture. A 3D preview that cannot start marks its 3D
  segment (dashed, reason in the title); it does not print a sentence into the picture column.
- **ONE ROBOT CARD** (`src/ui/RobotCard.tsx`): a saved robot, a preset, and the "Your robot" swap
  row in the lobby and the ranked strategy window. Name, the team when there is one (a preset's
  only when it is a real team — a demo's `teamName` is a tagline), and ONE line, `buildWords`: the
  drivetrain and the mechanisms, no numbers. A preset card used to carry a tagline, a spec line and
  a loadout chip — three readings of one robot. **Every SAVED robot in the builder carries a 96px
  picture** (owner, 2026-09-23), as the card's LEFT COLUMN with the name, team and line stacked to
  its right: the game's `GameModule.savedThumb` when it has one (BIOBUZZ: the 3D render, else its
  2D schematic), otherwise the same 2D schematic the hero draws. The name and team are one line
  each through `Marquee` (the results roster's — two passes, hover pauses, off under reduced
  motion; not infinite, WCAG 2.2.2). Presets and the lobby pass no picture and are unchanged.
  `.ds-opts.robots` is auto-FILL at `minmax(260px, 1fr)`, so a lone saved robot is one card wide;
  at 220 two cards shared 1100px with a 90px text column.
- ⚠️ **ENTERING CONFIGURE ▸ ROBOT IS MEASURED, 2026-09-23** (cold, offscreen Electron, long tasks
  over 50 ms). DECODE's `RobotPreview` used to call `createWorld` per picture, whose G304 start
  search is ~30 ms a call; with the saved cards that was a 276 ms task, so it now builds ONE
  template world per document (0 ms after). BIOBUZZ 3D was ~210 ms: the thumbnail batch now waits
  for idle and captures one per slice, and the preview warms its shaders with `compileAsync`
  before it draws (~140 ms after, the floor being context + PMREM setup). A new picture on this
  page gets measured the same way.
  **2026-09-26, the rest of that floor** (`scratch/perf.cjs`, 5 runs, `GFX=` tier, `MBPS=`
  throttle): (1) `createEnvironment` built a room PMREM at construction (69 ms) that Low/Medium,
  lighting off, never used; it now builds nothing until `apply`. (2) The thumbnails draw through
  the live turntable (`capture(size, spec)`), not a second context. (3) `App.tsx` warms the scene
  chunk on idle via `preloadRoomView`. Long tasks: Medium 90–147 → ~62 ms, High 211–219 → ~105. The
  "prefetch bought nothing" finding was localhost, which has no network to hide: at 10 Mbit/s,
  click-to-ready goes 400 → 200 ms.
- **THE IDLE WARM COVERS MORE THAN THE CHUNK (BIOBUZZ 3D, 2026-10-24).** `preloadRoomView` also
  starts the 3D physics solve (solo practice has no lobby to do it) and calls the game's
  `warmScene` (`warmBiobuzz3d`, same `./scene/renderScene` specifier as `scene`): the post /
  surfaces / kit chunks its settings want, plus a low-priority fetch of the field glb (`/models`
  carries a day's `max-age` in `vercel.json`, so it fills the cache). The first draw's hitch now
  runs BEFORE it: `createBiobuzzScene` awaits `compileAsync` (capped 1 s) before resolving. Field glb / HDR module caches were NOT added (unmeasured).

**Configure copy.** No decorative glyph (the `🎯` on preset cards, the `＋` on the add cards and
the `✎` on Edit build are gone), no sentence whose content is where another screen is, and no
sub-line naming a KEY —
every control in this app is rebindable, so `L-stick/W-S: Fwd/Back` is a claim that goes stale
the moment somebody opens Controls. A blurb survives only where it names a trade-off the player
is choosing between (`docs/ui-standard.md` §8): the archetype and drivetrain descriptions, the
four `PERF_DISPLAY_BLURB` lines, an option's download size, and the R102 stow note.

**The fixed-shooter controls** (`src/ui/LauncherRows.tsx`): DECODE's Scoring block gains
Launcher (Turret / Fixed), Hood (Adjustable / Fixed + angle) and Flywheel (Auto / One speed /
Presets + speed, wheel and feed sliders, each with the exit speed it throws); BIOBUZZ's fixed
launcher shows its firing edge, hood and one speed. Every envelope is the coercer's constant.
The preset step (`flyPreset`) is a DECODE action on Z / R3 — the MODE TOGGLE role, shared with
BIOBUZZ's Deploy ramp — with a touch SPEED button only on a presets wheel. The HUD's sub-card
names a setpoint wheel's speed (and preset) and READY / SPIN UP.

## HUD / UX product rules

- **THE BANNER STRIP** (`BannerStack.tsx`, beside `<App/>` in `main.tsx`) is where the restart
  countdown always was, now also admin notices (info, known bug, warning) and the line that
  tells an admin or tester they are past a lockdown. Fixed, so it never moves layout. ONE row
  shows, most important first (restart, warning, known bug, notice); the rest sit behind "N
  more". **In a match only the restart shows.** A player closes a banner per id + revision
  (`BANNERS_DISMISSED_KEY`); an edit brings it back; a restart cannot be closed. Filtering is
  client-side by the current game and the build's channel (`visibleBanners`, siteRules.ts).
- **THE CLOSED SCREEN** (`ClosedScreen.tsx`) replaces the whole app while the site is closed
  to this viewer, for every URL. The way out (the redirect, "Go to DSIM") is the primary action
  and takes focus; the way in is Sign in, after which the status is asked again and the app
  replaces the screen with no reload. Copy: DSIM or "Alpha" is closed, never a game name.
  On the alpha the sign-in line adds that the playdsim.com email and password work there (one
  Neon Auth project) and that the alpha keeps its own profile, records and robots, copied from
  playdsim.com at each release. Never say the "account" works there: only the sign-in is shared
  (`docs/area/accounts.md`, "The alpha's own database"). A signed-in account that does not pass
  is told its tag (`access.username`, else its name) and to send it to the DSIM team; elsewhere
  it still reads "doesn’t have access".
- HUD mimics the FTC live scoring display: red|timer|blue bar at the BOTTOM.
- **THE PACE LINE** (`src/ui/pace/`, 2026-10-07; owner asked for a "+/- of what PB would be at
  the given time"): `+12 PB`, the FIRST CHIP in the row over the score bar (second, after RAMP, in a phone's DECODE row under 740
  wide; `.breakdown-row`,
  beside NECTAR LOCKED / CLASSIFIED / PARTICLES), in SOLO PRACTICE and RECORD runs only.
  Setting `GameSettings.pace` (Off · Your best · World record · Replay) in Audio and Visual beside
  the other read-outs; the replay is picked with **Use as pace** in the replay viewer
  (`paceReplays`, per game). A replay is an input log, so the reference's score-over-time is
  re-simulated ONCE in `paceWorker.ts` and stored per replay (`PACE_CURVES_KEY`); the live run is
  matched on the CLOCK `(phase, ticks left)`, never the tick, because practice starts AUTO on a
  keypress and records count a pre-match in the sim. Score is NET (`recordScore`). PB/WR are
  looked up again every match, so a new best is the pace from the next match on.
  ⚠️ **ONLY AN EXACT RE-RUN IS A PACE** (`replayFidelity === 'ok'`), stricter than the viewer:
  measured, a 723-point DECODE record from sim v2 re-ran as 40 on v5 and BIOBUZZ v3 records ran
  598 → 96. WR takes the first PLAYABLE run tied at the top; practice PB the best run on this sim.
  After a `SIM_VERSION` or `BALANCE_VERSION` bump every older PB/WR shows `—` until beaten — expected, not a bug.
  ⚠️ **A RECORD IS STAMPED WITH THE SERVER'S SIM** (2026-10-09, tester: "WR doesn't exist, record
  runs don't work, practice is fine"). The one Fly app runs main's sim, so while alpha's client is
  ahead EVERY record — set today included — is a drift here, and record pace was `—` everywhere.
  Two ways back in, both checked against the score the run is known by (`PaceTarget.expect`, its
  board/stats row): (1) a RECORD RUN RECORDS ITS OWN CURVE from the HUD while played
  (`useRecordedRunCurve`), stored under the replay's seed + length (`playedRef`; the client never
  learns the server's replay id) and found again from the fetched replay; (2) a drifted replay is
  re-run and accepted only if it lands EXACTLY on its score — a miss is cached (`Entry.miss`) so it
  is not re-simulated every match. On sim 5 DECODE's sim-4 records landed (719 → 719) and
  BIOBUZZ's did not (850 → 99); on sim 7 none land (DECODE 719 → 50, BIOBUZZ 889 → 173). So a
  record from before a sim change, set by someone else, is `—` until it is beaten on the new sim.
  The chip is rendered from the first frame of a paced match (`— WR` while it is worked out), so
  the row's height never changes mid-match. ⚠️ **A REFUSAL IS SAID ON THE CHIP**, not only in its
  tooltip: `WR · OLD VERSION`, `PB · SIGN IN`, `· NONE YET`, `· NOT PICKED`, `· UNAVAILABLE`
  (`PaceState.short`). `.hud` takes no pointer, so the tooltip never shows in a match, and a bare
  `—` read to a tester as "WR doesn't exist" (2026-10-09). GREEN ahead, RED behind (ink and edge, like `.warn`),
  plain `--ds-ink` level; on the opaque `--ds-hud` fill, not the row's soft one, because light
  theme's green ink is 4.08:1 on `--ds-hud-soft` (contrast-checked, both themes and the 3D scrim).
  ⚠️ **NOT IN THE SCORE BAR** (owner, 2026-10-08: in-panel versions "broke the clean, symmetrical
  scoring look"; then "make it another chip like how NECTAR LOCKED is, in that row, of the same
  style"). Under the total it made a BIOBUZZ panel four lines, beside it it pushed the total off
  centre, and a tab on the panel's edge was a third shape in the HUD. The row now wraps as whole
  chips at every size (it did only in the compact block; the one exception is a phone's DECODE row under 740
  wide, one row where a chip with no room is not shown, PHONES AND TABLETS): at 627px wide the extra chip made
  NECTAR LOCKED and PENDING break their own words onto two lines.
  ⚠️ **SOLO PRACTICE RECORDS ITS OWN CURVE WHILE IT IS PLAYED** (`GameController.paceRec`, stored
  with the run by `keepPracticeRun`). Re-simulating a BIOBUZZ run in the worker beside a live match
  took 70 s to 9 min here, and for all of it a new best could not be raced; smoke asserts the live
  curve equals the re-simulated one. While a NEW run's curve is still being made the tag reads `—`,
  never the previous run's curve under the new run's name (`usePace`'s `shownRun`).
- **No popup toasts over the field** — events go to the muted left-edge log (in a sideways phone's match, to
  the foot between the thumbs, where they do stand on the field's low end: PHONES AND TABLETS); zone status lives
  in the top-right chips. The EVENT TOASTS (`EventToasts.tsx`, rules in `docs/area/accounts.md`)
  keep this by WAITING: the queue is held while the match screen is up, results included, while a
  replay plays, and while any `useDialog` is open, and a toast on screen when a hold starts goes
  back to the front of the queue. They sit bottom-LEFT (the friend toasts and the queue bar own the
  bottom-right), and on a phone they lift above both. ONE exception, owner 2026-10-12 ("allow notifications from people while in
  match"): friend toasts (`FriendToasts inMatch`, top-left, information only — no Accept on an invite,
  no profile link, because either would leave the match). The ranked search is a bottom-RIGHT
  pinned card (`QueueBar`, owner 2026-10-24; it was bottom-left), with the friend toasts stacked above it;
  closing Ranked while it searches parks the search there, it is not a page. Find match closes it
  itself on the server's first `queued` ack (a refusal stays in the popup; a challenge stays open). The popup SHRINKS INTO
  the card (`queueShrink.ts`, owner: obvious that you are in the queue): a copy of the panel travels to
  the bar's box over `--ds-dur-shrink` as the bar fades in. Only a bar mounting right after a popup
  unmounted plays it; not the overlay chip, not a reload, not under `prefers-reduced-motion`.
- Visible MENU/RESET buttons on the game screen (don't rely on Esc/R knowledge); "MATCH
  BEGINS IN" text lead-in before the 3-2-1 digits.
- END GAME at 20 s left (`ENDGAME_START` / `CHAIN_ENDGAME_S`): warning cue + HUD label/tint.
- Games opt into chrome via `GameModule.ui` (`showScoreHud`, `startEditor`, `intakes`).
- **THE LABEL OVER A ROBOT IS THE DRIVER'S USERNAME, IN THEIR ALLIANCE COLOUR**
  (`renderer.ts`, both the 2D pass and the 3D projected one). It answers "who is that", so the
  username wins over the build's `spec.name` and the team-number prefix goes with it; a seat the
  server did not name — solo, a bot before `matchStart.drivers` existed, a replay, an old server
  — falls back to the old `teamNumber + spec.name`. The LOCAL robot is still never labelled.
  The fill is `COLORS.redLabel` / `COLORS.blueLabel`, a separate pair because `COLORS.red`/`blue`
  are under 4.5:1 as 12-px type on the field; the dark stroke stays, and it is what carries the
  glyphs onto the light backdrop and onto a 3D background. Category 3 (their ground is the
  canvas), so they do not theme.
- **AN IMPORTED ROBOT IS DRAWN FROM ITS HULL, IN ALL THREE GAMES** (`src/render/drawImported.ts`,
  robot import 2026-10-01). Each game's sprite branches on `spec.imported`: the clip is the HULL (the
  collider), not the box; the body is the import's top-down PNG when this device has it, else the
  hull in the chassis fill with wheels at `importedWheels`; the outline stays the neutral trim and
  the alliance stays a FILL (DECODE/Chain chevron, BIOBUZZ's NECTAR rim). Over a PICTURE only STATE
  is drawn — the mouths' grab areas with a live/idle lip, the turret's aim (`drawAimMark`), held
  elements, the hopper bar, the place marker — never a second set of hardware; over a silhouette
  the game's own mechanisms are drawn where its accessors put them. ⚠️ **"Its accessors" means the
  SIM's import-aware ones, never the bounding box**: DECODE's mouth is `decodeImportMouth` /
  `decodeImportGrabRect` / `decodeImportSolids`, BIOBUZZ's `bbMouths`, `turretLocal`,
  `bbPlacePointLocal`, `bbDumperFrame`, Chain's `chainIntakeMouths`, `catalystOrigin`,
  `launcherFrame` (= `chainImportLaunchLine`); BIOBUZZ's held discs are searched on the hull. The
  shared smoke pins each drawn rect, ring and frame to its accessor. The deck arrow moves ahead of
  a turret ring rather than under it (`frontArrowSpot`, shared with 3D and `FootprintSvg`).
  - ⚠️ **ONE FRAME FOR THE PICTURE, AND IT IS THE IMPORTER'S** (`topImageFrame`,
    `docs/area/robot-import.md` "Frames"), re-exported by `src/render/importedAssets.ts`. Its map has
    determinant −1 in the robot frame on purpose: the camera's y-flip cancels it, and smoke checks
    the picture is not mirrored nose-up. Never re-derive it in a renderer.
  - **The pictures come from `importedAssets`**, a capped LRU over a source (the device library by a
    dynamic import, so main never carries IndexedDB code) plus blobs the editor or the relay lend.
    It owns its object URLs and revokes them on eviction — the one exception to "only `saveBlob`
    revokes". A canvas that draws once (the builder previews) subscribes with
    `useImportedAssetVersion`; the match redraws every frame and needs nothing.
  - **`FootprintSvg`** (`src/ui/`) is the import's SVG: cards and the hero when there is no
    thumbnail, and the Chain/BIOBUZZ builder previews (with the picture and the accessors' marks).
    Nose up through `ROBOT_FRAME`, on the field mat, category-3 tokens only.
- ⚠️ **NOTHING IN `.game-root` MAY KEY A COLOUR OR AN ASSET ON `:root[data-theme]`.** The 3D
  view's scrim (`.game-root.view-3d …`, styles.css) makes every HUD plate dark in BOTH themes by
  REDEFINING tokens, so anything themed by the attribute instead misses it. The sponsor logo swap
  did, and put the dark-ink cut on a dark chip in light theme. Draw with a token the scrim
  redefines, or add a `.game-root.view-3d` override beside the theme rule.
- ⚠️ **`.hud` IS `pointer-events: none`** so the canvas keeps a drag. Anything in it meant to
  be clicked re-enables them ON ITSELF (`.game-btn`, `.sponsor-chip`, `.mobile-btn`).
  The connection chip did not, for months: its `onClick` opened a ping graph and the click never
  arrived. The in-match prediction picker had the same bug and was removed (2026-09-23); the
  setting lives in Configure › Network only. **Before adding a control to the HUD, add the rule.**
- ⚠️ **THE TOUCH PAD'S BUTTON SET IS DERIVED FROM `ACTION_GAMES`** (`src/ui/mobileActions.ts`
  + each game's `src/games/<id>/mobile.ts`), and `npm test` asserts the coverage per game: every
  action a season uses is either a button, a stick, on-screen chrome, or a written entry in
  `TOUCH_OTHER_ACTIONS`. It was a hand-written list of four, so BIOBUZZ shipped `bbPlace`,
  `bbPlaceNectar`, `bbRamp` and `bbPass` with a keybind, a pad button and nothing at all on a
  phone — three of its own handoffs recorded that and none of them could fail a build.
  **Two questions, on two clocks.** `present(ctx)` asks whether a press could EVER act for this
  build and these assists, which only the menu can change. A button that can't is not drawn:
  INTAKE under auto intake, SHOOT under auto fire, FLIP in field-centric drive. Each of those
  is checked by STEPPING THE SIM with the button held and released, not by reading the table
  back. The exception is Chain Reaction's drum and dumper with aim assist on, where a held
  SHOOT steers the chassis onto the goal (`chainAimAssist`) and so keeps its button (the
  `manualFireCounts` hook). This reverses the 2026-09-21 "ghosted, never hidden" ruling (tester
  feedback, 2026-09-23). A default DECODE phone really is the two sticks and PARK, because
  nothing else on it would do anything. `ready(live)` asks whether a press would act NOW
  (hopper empty, no FLOWER in reach, robots disabled), off `touchLiveOf(hud)` at the 10 Hz HUD
  poll. An unready button is drawn IDLE in place (`.mobile-btn.idle`, `aria-disabled`), still
  sends its press, and **never moves or vanishes under a thumb**, which was the real concern
  behind the old ruling. Sub-second cooldowns, BIOBUZZ's shot-lands gate and Chain alignment are
  deliberately NOT modelled, because at 10 Hz they would flicker while the driver aims. A
  season-specific predicate FAILS OPEN when its half of the HUD is missing. The idle look is the
  fill, the ring, the glyph at 0.45 and a `--ds-on-field-dim` label, **never `opacity` on the
  button**, which would take the hit area's feedback down with it. And **positions are
  computed, not stored** —
  a `mobileLayout` fraction cannot be right in both orientations (the shipped default overlapped
  SHOOT with INTAKE in portrait and hung the drive stick off the left edge), so the pad packs
  itself into two thumb columns against the live viewport and reads a stored position only once
  the player has dragged that control. In LANDSCAPE the score bar and the breakdown chips are in
  the left and right gutters (DECODE's chips under 740 wide: one row over the field), and the packer treats both as obstacles.
  **Touch labels sit on the 11px floor** (`.mb-lbl` is `1em` of the button's 11px, 12px on SHOOT; it was
  `0.82em` = 9px, and an `em` is why the type audit never saw it). The one exception is CATALYST, eight
  capitals that touch the ring of a 64px circle at 11px, so `.mobile-btn.catalyst .mb-lbl` keeps 9px. In a
  short landscape phone the DRIVE / TURN label is inside the ring's top, not above it: above, it lay across
  the score stack's last tile. Still open (the pad's packer is the owner's): in PORTRAIT the sticks' rings
  cross the score bar and the breakdown chips, and the tutorial card sits over BIOBUZZ's second button column.
- **ONE performance read-out**, `PerfHud`, bottom-right above the net chips on a desktop (the
  top-right cluster on a phone, where the bottom-right is the thumb pad), driven by
  `GameSettings.perfDisplay` alone (off · simple · detailed · graphs, default simple = fps,
  1% low, ping ± jitter). It used to hang under the top-right chip column and moved with each
  game's column height. It is NOT interactive and NOT a `[data-hud-band]`: a band reserves an edge and the 3D
  camera reframes the field around it, so a diagnostic carrying one would change the shot it
  was turned on to measure. Its three ancestors each drew their own corner box and two of them
  landed on something — `?perf=1` over MENU/RESET, the 3D overlay over the event log.
- **A match opens on the loading screen, never on half a match.** `GameController.sceneLoading`
  is true until the first scene mounts; the 2D pass draws nothing meanwhile and `LoadingScreen`
  (GameView) covers the field and HUD. First load only: a mid-match 2D → 3D switch keeps the 2D
  view until the scene lands.
  ⚠️ **ONE BOX FROM ITS FIRST FRAME TO ITS LAST (2026-12-25).** Its lines are worked out at mount
  (`loadLines`: physics, view, other drivers) and only change their status word, in a fixed-width column; a
  line added when its wait began moved the card 10px. It stays, in both views, until the HUD is mounted and
  the field has been framed around it (`framed`, two frames), then fades. It used to leave ~240 ms before the
  first HUD, and over the 2D view it flashed from dark to the light page: `.flat` is that view's themed ground.
- **THE START CARD** (solo practice, before the countdown; `.pre-card`): the side as a filled band, robot,
  auto and motif as label and value rows, then START MATCH, MENU and RESET as buttons that carry their key.
  The mouse can start a match now. The field behind it is not blurred. Free Drive has no card: it is drivable
  from tick 0.
- **`data-hud-band` goes on the thing that covers the field, not on its wrapper.** It is on
  `.status-row` (the chips), not on `.status-wrap`, so a panel stacked under the chips cannot
  grow the reserved inset mid-match.

### UI COPY — the house rules, settled by measurement

A seven-slice audit of every user-visible string (2026-09-06) found the voice already
strong — almost no marketing vocabulary, no "Oops!", no exclamation marks — and the real
yield in CONSISTENCY. These are the rulings, with the counts that decided them, so the
same arguments are not had again:

- **Typographic punctuation: `’` `“` `”` and `…`**, never the ASCII ones (measured 60:18
  for the apostrophe; the ellipsis was already 50:0). A file full of `’` with an ASCII
  hyphen doing an em dash's job is the actual inconsistency.
- ⚠️ **PREFER A FULL STOP OR A COLON TO A DASH.** The hyphen-vs-em-dash split was 50/50
  across the app — genuine drift, not a convention — so it had to be ruled on, and
  "normalise every ` - ` to ` — `" is the WRONG answer to a request that is explicitly
  anti-AI-slop: a dash-joined appositive is the single most-cited tell of machine-written
  prose. Almost every one of them was two sentences. Where a dash is genuinely the right
  mark, it is `—`.
- **Failures are `Couldn’t <verb the thing>.` plus a concrete next step** (`Couldn’t` beat
  `Could not` 12:5). No "Something went wrong.", ever — it tells a person nothing, and it
  was on the claim form and the sign-in form, which are the two worst places for it.
  The admin console composes its own through **`adminFail()` (`src/ui/adminCopy.ts`)**,
  which existed because five spellings of `Failed - check admin sign-in` had accumulated
  across two files, none of which said WHICH action failed.
- **Sentence case** for `ds-btn`, every heading, and the mode tiles (`Solo practice`, `Free
  drive`, `Room`). ALL CAPS is correct in exactly five places and they are all
  deliberate: `.overlay-buttons button` (13/13), the HUD chips (the FTC scoring display is
  uppercase), `ds-cta` (14/14), the admin console (29/34), and `.ds-panel-title` — mono,
  uppercased BY CSS, often an `<h2>`, so its source text stays sentence case.
- **A feature's text is labels, values and at most one hint** (owner, 2026-11-28: "extremely AI-like").
  State is a label and a value (`AUTO` + the name), never a sentence. One short hint per panel, and
  only where a player would otherwise be stuck. Help for one situation shows in that situation (an
  error, an empty state), not on the panel. A disabled reason is two to five words with no coaching;
  ids are shown as words ("flower 1"), counts as counts ("5 more").
- **One name per thing.** The rating is "rating", never "ELO", in anything a player reads (the
  system is Glicko-2). A player-made room is a **"room"** everywhere it is named (the setup option that starts from scratch is "Custom").
- **A rank is written `#3`** in a table, a tile or a feed line, never `No.3` or `No. 3` (the
  Wrapped posters keep their own setting).
- **A button names where it is now.** Copy that tells a player to press something is checked
  against the screen: a rename or a removed setting leaves the sentence behind it wrong, and the
  guides in `site/pages` are the first to go stale.
- **A CTA carries no trailing ▶**, and **no label is a dingbat alone**: a ✕ or ▶ is
  `aria-hidden` beside words or under an `aria-label` that names the target.
- **Errors are plain language.** The raw text ("Failed to fetch", "HTTP 502", a server
  message) goes to `console.warn` with a `[area]` prefix; the screen says `Couldn’t …` and
  what to do next.
- **`.ds-empty` for an empty list** (`.big` headline, no period, then one sentence with
  one), **`.ds-loading` for a loading state** (9/10 already did).
- **A name always gets `SupporterBadge`, as a SIBLING** — see the badge rules above — and
  **`BadgeMarks` beside it** (the worn badges; titles folded into badges in 0049): see
  `docs/area/accounts.md` for the surfaces.
- **Terminology.** DSIM is the app; DECODE and Chain Reaction are seasons. DECODE has
  ARTIFACTS, CR has PARTICLES, and a leak either way is a bug. CR's ring is a **CATALYST**
  — the **RING STAND** is a different object in the same game, so the HUD chips that said
  RING now say CATALYST. Teleop is **DRIVER-CONTROLLED** on all THREE surfaces that name it
  (the live HUD, `world.events`, and the burned-in video overlay); it used to be
  DRIVER-CONTROLLED on one and TELEOP on the other two, and free drive was FREE DRIVE and
  PRACTICE. `npm test` now pins the overlay to the HUD's words.
- **No padding**: simply / just / please note / be sure to / feel free to. **No helper text
  that restates its own label** — a hint under a button that already says what it does is
  the most common form of it here.
- **Foul lines name the ACT, not the place** (`G424 contact in the gate zone`, not
  `G424 gate zone`), because a driver reads them mid-match; CR's `G05`/`G06` used to be
  bare rule ids. ⚠️ Those strings live in `src/sim/` and `src/games/chain/`, so **changing
  them is a SERVER change and needs a deploy.**
- Code comments and JSDoc are OUT of this ruleset. The verbose in-code voice this file is
  written in is deliberate house style.

## The TUTORIAL (`src/tutorial/`, content in `src/games/<id>/tutorial.ts`)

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
- **THE TURN SCREEN HAS "BACK TO HOME" OVER A SOLO RUN** (`turnHasHome`). The tutorial starts from pages
  held upright, and with rotation lock on there was no way back. Never over an online match, which keeps
  running underneath.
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
  (phone.css, `.ph-match .ds-tut.foot`; tablets and desktop keep the card). The hint's two lines and ⋯; the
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
  `src/ui/tutorial.css`, imported after `shell.css` and before `phone.css`, which holds the phone and
  tablet overrides.
- **Surfaces**: the first-run card on the Modes page (hidden once THIS game's flag is set), and a
  permanent "{Season} tutorial" row with a Start button in Controls ▸ All games (`activeGame`), running the
  ACTIVE season's tutorial — which is where somebody who skipped it, or who has just rebound half
  their keys, gets it back. A phone's Play page offers it over the robot's row (`.ph-tut-offer`: Start, Not now)
  until the flag is set, never beside Rejoin or in Ranked; its other two are the last page of first-time setup and
  a row in Configure. A game with no `tutorial` (Chain Reaction) shows neither.
- **Verification**: the `TUTORIAL` lane in `scripts/smoke-biobuzz/` (`npm run test:bb`, also
  inside `npm test`). It drives every step of both games to completion with scripted commands
  under both physics and both alliances, and asserts non-vacuity, ball conservation, the
  hopper/held mirror, determinism of staging, the `applies` partition, and that the hints follow
  rebound keys and a connected pad.



## Dialog titles, and the phone sweep (2026-09-22)

- **A SHELL DIALOG'S TITLE IS `ds-dialog-title`.** `.overlay-panel h2` is a bare element rule
  carrying the MATCH overlay's 3px all-caps tracking, and exactly one element wants it
  (`GameView`'s `RED ALLIANCE`). The six sentence-case dialogs in `App.tsx` inherited it and
  came out as 20px of plain ink spaced like a sign — no chosen weight (the browser's `bold`
  stood in), no token colour, no line-height, and the one heading in the app that belonged to
  no design system. `.ds-dialog-title` is `--ds-t-xl` at 800, `--ds-track-tight`,
  `--ds-lh-heading`, `--ds-ink` (NOT `.ds-h2`'s clamp), and the same class fixes
  `.net-overlay-card h3` ("Connection lost", "Reconnecting…"), a bare `h3` for the same reason.
  It is declared BARE as well as compound, because it is the title of EVERY shell dialog,
  **`.ds-modal` included** (`AuthPanel`, `ChallengePicker`, `TermsGate`, `UsernameGate`,
  `RewardDialog`), not only the `App.tsx` overlays. It pairs with `.ds-dialog-actions`, which
  made exactly this split for the BUTTONS already.
- **`useDialog` (`src/ui/useDialog.ts`) IS the dialog behaviour.** Attach its ref to the element
  carrying `role="dialog" aria-modal="true" aria-labelledby=…` — those stay in the JSX, where a
  reader of the markup sees them — and it moves focus in on open (first control, else the card:
  give it `tabIndex={-1}`), traps Tab, calls `onClose` on Escape and on a scrim press (below; omit it for a dialog that must
  be answered, like `TermsGate`), and hands focus back on close. Do not hand-roll a trap.
  With focus on `<body>` (a press on the scrim) only the dialog on TOP answers a key.
- **`OverlayDialog` (`src/ui/OverlayDialog.tsx`) is the popup itself**: scrim, panel, title, the corner X. A form over
  the results takes `sheet` (above that screen, full width at the foot of a phone) and is portalled to `<body>`.
- **CLICK OFF TO CLOSE** (owner) is `useDialog`'s too: a primary-button press that starts AND ends
  on the `.overlay` / `.ds-modal-backdrop` that is the card's DOM parent runs the same `onClose` (not
  one dragged out of or into the card, not its scrollbar, not anything floating above it, and only the
  top of a stack). A scrim takes no `onClick` of its own: a bare one also fires on a drag out of the
  card. `useDialog(onClose, false)` keeps the scrim inert (`AuthPanel` once something is typed, and the
  report forms).
- ⚠️ **ONE ESCAPE, ONE SURFACE** (`src/ui/useEscape.ts`, 2026-11-18). Every enabled `useEscape` is on
  one stack and a press runs the LAST one alone. Each call used to add its own `window` listener and
  all of them ran, so the Escape that closed the friends sheet also left the room, the ranked screen,
  the record run or the LAN panel under it, and a host who leaves gives the room up. A handler that
  is a new arrow every render keeps its place (the stack holds a ref); only `enabled` moves it. A
  `useDialog` still goes first, because it listens on `document` and consumes the key. In a room:
  the Setup drawer is a `useDialog` (`SetupDrawer`, `RoomScreen.tsx`; it claimed `aria-modal` with no
  focus handling and no Escape), and with the builder up Escape is its "← Done". Smoke: "escape:".
  ⚠️ **A HELD ESCAPE IS ONE PRESS** (merge audit, 2026-11-26): `onKey` ignores `e.repeat`. The first
  keydown closes the top surface and its holder leaves the stack, so the auto-repeat keydown would land
  on the one under it (the friends sheet closes, then the room is left). Smoke: "A7:".
- ⚠️ **LEAVING THE MATCH SCREEN WITHOUT MENU CLEARS WHAT THE START STAGED** (`App.tsx`, same day).
  Browser Back, the phone's back gesture and Forward are a `popstate`, which only swaps `screen` and
  never ran `exitGame`: `tutorialRun`, `testDrive`, `editMobileLayout` and `compReturnRef` stayed set,
  and the next Solo practice mounted `GameView` as the tutorial, the importer's test drive or the
  touch-layout editor. One effect keyed on `screen` clears the four whenever the screen leaves
  `game`; `exitGame` clears the same ones, so after MENU it does nothing.
  **The session is left by a second effect on the same transition** (merge audit, 2026-11-26; its own
  ref, so the first effect's smoke pin stays exact): Back during an online match used to leave the
  socket, the 300 ms ping and the seat alive with nothing rendering them, and Rejoin then built a
  second `ServerSession` over the first. It calls `leaveSession()` when `sessionRef.current` is set.
  `backToRoomLobby` nulls the session in the same batch as its `navigate`, so a released socket is never
  disposed; `exitGame` leaves first. Smoke: "A3:".
- **A FAILED PAGE CLEARS WHEN ANYTHING THAT REPLACES THE CONTENT CHANGES** (merge audit, 2026-11-26).
  `AppShell`'s boundary keys on `page`, `scrollPage` (screen plus section or tab) and the Play `popup`,
  so a Configure section, a Records tab or a Ranked-to-Room popup that follows a throw is not stuck
  behind the failure card. **`/admin` for an account that is not an admin renders `AdminRefused`**
  ("Admin sign-in required"), not an empty page, and only after the session and the admin status have
  both answered, so an admin never sees it flash. Smoke: "A4:", "A6:".
- **`.ds-title h1` is `.ds-h1`'s type.** It was 26→40 against 26→38 — the same heading on two
  page shells, two clamps, visible only by navigating between them.
- **A NAME CLAMPS; IT DOES NOT BREAK ITS ROW.** `.lb-name-h` / `.lb-at` are nowrap ellipses
  with `ch` caps, and `.lb-scroll .ds-table` has a 520px floor so the board SCROLLS instead of
  squeezing the one column with prose in it (`.mh-table` has had that floor since its own
  sweep). Without both, a 24-character handle came apart one word per line and a duo row stood
  five lines tall beside one-line rank and score cells.
- **`.ds-player` WRAPS.** The lobby/strategy roster row was one non-wrapping flex line, so on a
  phone READY — the chip a driver actually watches — was off the right edge of a `.ds-panel`
  that clips. It wraps at `row-gap: --ds-s-1` now: name line, then the chips.
- **`.ds-segs.even`** is the modifier for a strip that cannot fit: under 640px it becomes an
  `auto-fit` grid, so the six drivetrain filters read as a deliberate 3 + 3 rather than a
  ragged 4 + 2. Not a scroller — a filter must not hide how many options there are.

## PHONES AND TABLETS: saved, turned, never zoomed (owner, 2026-12-26)

`src/ui/device.ts` decides, `src/ui/PhoneScreens.tsx` draws, `src/ui/phone.css` styles (`ph-` classes).
The decisions are pure functions checked in smoke.

- **THE SAVE SCREEN blocks the whole site** in a phone or tablet browser until DSIM is opened from the
  home screen. `main.tsx` renders it in place of the app, before physics. ⚠️ A wrong yes locks somebody
  out, so the exceptions are a list (`mustSave`): a plain-http LAN host (Android cannot save one), the
  Discord activity, the desktop shell, a VR headset, crawlers, and `openWithoutSaving`: the legal pages
  and every address a sign-in email or Google returns to. **A new sign-in return address goes there.**
  Windows touch laptops are not touch devices here.
- iOS has no install call, so it gets steps. Android gets a button on `beforeinstallprompt`, which fires
  once and early (`initTouchDevice` keeps it); with no offer the button shows the steps instead.
- **THE TURN SCREENS lie over the app**, so a match keeps running and what was asked for is there on
  turning. `turnFor` is the table: matches sideways everywhere, Play sideways on a phone, a phone's
  menus upright, results and rooms either way. A new screen works either way until it is listed. The
  saved Android app turns by itself (`holdOrientation`); iOS refuses, so it is asked. The manifest
  carries no `orientation`: one value would be wrong for half the screens.
  - **A solo match waits under it** (`GameController.setCovered`, owner 2026-12-26) and goes on when the
    device is turned back; an online one, a solo record run included, cannot. `useTurn` says whether it is up.
- **A PHONE'S REPLAY, HELD UPRIGHT (2026-12-26)** is `ReplayView`'s `phone` branch: the score, the field at the
  phone's width, playback, then the fouls (`PhoneFouls`), on a page that scrolls. ⚠️ Both pages draw AROUND one
  `.ds-replay-stage`, which keeps its place in the tree, so turning the phone keeps the player, the canvases and a
  save under way; anything new goes beside the stage, never around it. The stage's size never depends on what is
  under it. The sheet's cameras are Match view's (`matchViews`) and set the device's own Camera; the video is saved
  in the view on screen. The viewer is a lazy chunk (`App.tsx`). A seek goes from a saved point (`ReplayPlayer.seekTo`, netcode.md).
  HELD SIDEWAYS (`wide`, `.ph-vid`) it is a video player: the field over the whole screen, the score always at the
  left, and a tap for the controls, which go away `HIDE_AFTER_MS` after the last touch while it plays. `stay` lists
  what keeps them up. Hidden controls are see-through, never removed, so a keyboard or a screen reader still reaches
  them. The seek bar is the SAME element both ways up, or turning mid-drag would leave the player waiting for a
  release that never comes. The drift note and the admin score editor are in the ⋯ sheet, there being no page below.
- **THE STICKS LET GO** (`InputManager.releaseVirtual`) on the turn screen, on leaving the app and when the pad
  or a pressed button goes away: no touchend is promised for any of them, and the robot kept driving. A finger
  left on the glass does nothing until it is put down again. A watcher gets no sticks.
- **A CONTROLLER ON A PHONE OR TABLET** (owner, 2026-12-26): while one is connected the sticks and buttons are
  not drawn, and they are back the moment it drops (`usePad`; the layout editor keeps them). ⚠️ A browser lists a
  controller only after its first button press. A phone sets it up on a page of its own, `/configure/controller`:
  `ControlsSection` with `padOnly`, the controller's half of every panel, readable with none connected. Anywhere
  else that address is Controls, where a tablet's binds fold opens while one is on.
- **No zoom on any page of a touch device**: the viewport tag, `touch-action` on the root, and the iOS
  gesture events (iOS ignores the tag). The owner's ruling, over WCAG 1.4.4.
- **A PHONE'S PLAY is its own layout of the same parts** (`ModeSelect.tsx`, `if (phone)`): the robot
  fills the screen behind one modes card, with Back and the game top left, the robot's name and Edit
  bottom left. Every gap and every edge is 12px, and nothing scrolls down to 568x320. No bar, banner
  strip or tutorial card, so Rejoin and Back live on the page. `useIsPhone` / `usePhoneSideways`
  (`device.ts`) decide, never a width: a tablet or a small desktop window keeps the desktop page.
  - The robot's name and the game are `PhonePick`: a real `<select>` over a button, so the phone opens
    its own wheel.
  - The camera frames the robot in `.ph-play-view` plus `PHONE_UNDER` (`insetsFor`), which keeps it large
    with its intake clear of the card.
  - ⚠️ iOS reports the notch's inset on BOTH sides. `data-notch` (`device.ts`) says which side it is on,
    and `phone.css` turns that into `--ph-notch-l` / `--ph-notch-r`: use those, never `env()` itself. The
    corners ignore the notch, which covers only the middle of its side.
- **A PHONE'S HOME is its own layout too** (`HomeMenu.tsx`, `if (phone)`), held upright at Play's camera
  (`stageView` is `'setup'`, so Play moves nothing). `phoneHome` in `App.tsx` decides: tablets, small
  windows and the Discord activity keep the desktop Home.
  - `StageRobot` is the drag surface and 2D robot, shared with Play. The camera frames the robot in
    `.ph-home-view` and a third below it.
  - The footer, socials and counts are in the menu sheet. Friends is the shell's own panel, restyled.
  - `PhoneTabs` is the bottom bar for every upright page. The search bar sits on it, and Home makes room.
  - A notice floats under the game buttons (`.ds-maint-wrap`); it used to lie behind both phone pages.
- **A PHONE'S MENU PAGES** (`PhoneConfigure.tsx` is the first) take `tabs` on `AppShell`: no app bar,
  footer, ad strip or friends column; the page brings `PhoneBar` (its name, Back, one control) and the
  shell draws `PhoneTabs`. `phonePages` in `App.tsx` decides who gets them.
  - Configure is a list at `/configure/menu` (any other device opens Robot there), and Controls is the
    phone's own page. Audio, Graphics and Network are the desktop sections in the phone frame. The robot
    builder is its own page, below.
  - A pad's binds show on Controls only while a gamepad is connected.
  - **Which thumb drives** is `MobileLayout.rightDrive`. Set it with `withDriveThumb`, never by hand: the
    whole pad mirrors, SHOOT and any dragged button included. The picture on Controls is the match's packer.
- **A PHONE'S ROBOT BUILDER** (`PhoneBuilder.tsx`) is held sideways, on Play's stage and camera, with six tabs.
  `Menu` draws every row once, as a const, and both pages use it: a new builder row goes in a const AND in a
  tab. A game's own blocks take `part` (`GameBuilderProps`). Team and Robot type are under Presets, the stats
  and Measured numbers under Frame, tank sticks, park speed and Pass target under Drive, FLOWER scoring and
  Catalyst under Shooter. Drive style, Auto intake and Auto fire are on Controls. An imported robot has three
  tabs. Drive it starts Free drive; Back goes to the page it was opened from.
- **A PHONE'S RECORDS (2026-12-26).** `Records.tsx`'s `phone` branch: `PhoneBar` (game, search), three
  full-width tabs, then the desktop's own tab components, sized for a finger under `.ph-menu`. The game picker
  works on every tab and stays on it. History lists (`MatchHistory`, `PracticeReplays`, `LanReplays`) take
  `phone` and draw `PhoneRow`s: the player's own score first, and who played, the time and the rating change on a
  tap. Your pinned row stops floating while the queue bar or the maintenance notice is up.
- **A PHONE'S PROFILE (2026-12-26).** `phoneProfile` covers a player's page (`Profile.tsx`) and the bottom
  bar's own Profile (`Appearance`, `Account`). The player's page has Back, the name and Share on top, the period
  pickers with no heading, one card (`CareerPanel`'s `phone`), the friend buttons, then `MatchHistory` in rows.
  Badges sit on the @name's line so a long name keeps its room. Back is `backInApp` (`pageScroll.ts`): the page it
  was opened from, or Records when a link opened it. Use it for any phone page reached from many places.
  Appearance and Account's sizes hang on `.ph-menu:has(> .ds-tabs)`: a bare `.ph-menu .ds-panel-body …` rule
  also resizes the approved Configure and Records pages.
- **A SIDEWAYS MATCH is `.ph-match` or `.tb-match` on `.game-root`** (`touchStage`, `mobileActions.ts`: by
  the screen's shape and height, under 600 is a phone). The owner approved both from pictures and smoke
  pins the two pads to the pixel at 844x390 and 1180x820.
  - `packTouchControls` places the sticks and buttons, `phone.css` everything else, and each knows where
    the other ends. Move the score, the hopper card or the notes and move `PHONE_SCORE` or the corner
    numbers in `sidewaysCells` too. A position the player dragged still wins.
  - A phone's one top button opens a menu holding Reset, so a thumb never restarts a run by accident.
    `actions` in `GameView` is the one list both layouts draw.
  - **No view button and no frame rate over the field.** Match view (whole field, or follow the robot) is
    in Controls and is the Camera pick (`auto` / `chase`); the 2D games follow through `Camera.follow`,
    which stops near the field's edge. The performance read-out is off on touch until it is turned on.
  - ⚠️ **EVENT LINES (`.eventlog-line`): UP FOR THEIR READING TIME, IN TURN, IN THE ORDER WRITTEN**
    (2026-12-27). A line stays three words a second, 2 s at least, then the half-second fade
    (`src/ui/eventLine.ts`; it was a flat 2.5 s, and BIOBUZZ's longest foul line is 15 words). One written
    while another is up gets a turn of its own after it (`eventLineUntil`: its words, a second at least, six
    seconds' wait at most for a whole turn). It is never taken away before the line ahead of it has been gone a
    second and its fade, until it is `EVENT_LINE_LAST_MS` (12 s) old: a phone shows a line with no room only
    when the ones ahead of it have gone, and with the wait alone four lines in a second lost the fourth unseen
    on a 568 phone. One limit for every length, or the order breaks at the limit. EVERY SCREEN gets the times:
    on tablets and desktop the lines are where they were and stay longer.
    - AT MOST FIVE LINES ARE KEPT (`GameController`, `.slice(-5)`, as before). A sixth written while five are
      up takes the oldest off at once, with no fade and before its time: six fouls half a second apart cut the
      first 1.3 s early. Left as it was: the other end would drop a foul nobody had seen.
    - `GameController` drops a toast at its `until`; `GameView` gives the sheet the same number as
      `--log-read`. Never a second number in CSS: the fade would start after the line was removed.
    - Checks: TUTORIAL lane, `match log: a line is up for as long as it takes to read` and the five after it.
  - ⚠️ **IN A SIDEWAYS PHONE'S MATCH THE EVENT LINES ARE AT THE FOOT, BETWEEN THE THUMBS** (2026-12-27), in
    every game, in the span `logSpan` measures from the pad (`--log-left`, `--log-width`), no higher than
    `LOG_STRIP` (104). Top centre, a foul line began behind the sponsor chip and ended on the goal. NOT OFF THE
    FIELD: in DECODE at 568 wide one line covers 9px of its low edge and two cover 33 (34 before), at 667 two
    cover 14; BIOBUZZ's and Chain Reaction's fields reach the foot, so two or three stacked lines stand on the
    low end and, at 568 wide, on a robot still at its start (24 to 27px). "No popup toasts over the field" is
    bent here, knowingly.
    - The span is the pad AT REST. A stick's base floats to the thumb and is drawn over the HUD, so a thumb put
      down inward of its ring stands the base on the lines' end.
    - PINNED LINES SHARE THE STRIP (`GamePinnedNotice`, WAITING; about 24px each): with all three of BIOBUZZ's
      up (CONTROL 5+, G408, a PIN count) no foul line of two rows fits, and it waits unseen in the hidden column.
    - A LESSON keeps its lane (left gutter, top 172) and stops at the stick under it (`logFloor`,
      `--log-floor`), but the box is never shorter than the tallest line there is, or that line is never shown.
    - Checks: TUTORIAL lane, `match log (WxH, game)`, `match log: with a button of the player's own` and
      `lesson log:`.
  - ⚠️ **DECODE'S NOTES UNDER 740 WIDE ARE ONE ROW OVER THE FIELD** (2026-12-27): RAMP at the card, then the
    pace, then the fouls; CLASSIFIED / OVERFLOW / PATTERN (`.tally`) are not shown there. The gutter beside the
    85px hopper card holds the column only from 740 up; at 568 it lay on blue's goal and starting robot. One
    row only: a second is back on the goal, so a chip with no room is not shown. A new chip in that row has
    205px at 568.
    - ⚠️ **IN THAT ROW THE FOULS GIVE WAY, NEVER THE PACE** (THE PACE LINE: a refusal is said on the chip). The
      pace is whole at every width (the widest refusal is 130 and RAMP 65, of 205). The fouls chip is as wide
      as the room left (`foul-room`, a container): it drops its word first (`2 MIN · 1 MAJ`), and under 100px
      there is NO fouls chip, whatever the tally, so one never goes when a foul is added. Under 620 wide a
      paced row has none (the room turns on the pace's digits); from 620 every pace value leaves it room, and
      from 667 every refusal. So on a 568 phone with the pace on, the fouls are the event lines and the
      score. Pace last, one foul of each kind took the pace off a 568 phone.
    - The two `@container` rules that bring the word back are spelled with the row's whole selector: shorter,
      they lost to the rule that takes it out and the word never came back (caught in the real app, 736 wide).
    - Checks: TUTORIAL lane, `notes`.
- **A PHONE'S ROOM** (`PhoneRoom.tsx`) takes `RoomScreenProps` and works either way up; `Lobby` picks it.
  A new room control needs a home in both. Ready and Start hold still and the seats scroll. A seat's
  actions, the settings and React are sheets (`PhoneSheet`); `SetupDrawer` is the desktop's own.
- **A PHONE'S RANKED is a panel on Play, not a popup**: `Matchmaking` draws the same body through another
  `shell` (`rankedPanel`), and `ModeSelect` leaves the modes out (`ranked`). A search still running is one
  line: Play draws its own `QueueBar` on its top row and `phone.css` hides the shell's there.
  - ⚠️ A match can be found with the phone upright, under the turn screen. `Matchmaking` puts the ready-up
    deadline in `shellState.found`, and the turn screen says "Match found", counts it down and drops Back.
- **A PHONE'S FRIENDS LIST** (`PhoneFriends.tsx`, owner 2026-12-26) is the screen upright and a panel on the
  right sideways; `FriendsPanel` opens it and keeps the state both share. One button a row (Watch, Invite in a
  room, else Challenge; none for Do not disturb), and a tap on the person opens a sheet with the rest.
  `TILES` and `useSendChallenge` (`ChallengePicker`) are the formats for both. The toasts are off while it is
  open. `App.onJoinInvite` asks before it leaves a phone's room, so the list and a toast both do.
  - Play's Friends button is `AppShell`'s, pinned beside Back: 112px wide, and `.ph-play-top` leaves that gap.
- **PLAY'S POPUPS** take `.ph-pop` on a phone; upright they are the whole page.
- **FIRST-TIME SETUP** (`PhoneSetup.tsx`) stands in Home's place on a phone that had nothing stored.
  `phoneSetupStore.ts` writes `pending` on that first load, because settings are saved on the first render
  and a reload would otherwise look like a returning player. A pick applies at once. The two view pictures
  are `public/setup/<game>-<game|auto|driver|chase>.webp` (`driver` on BIOBUZZ only, `chase` on the 2D games, `matchView.ts`), all from real matches: retake them when a field or its cameras change.
- **SIGN-IN ON A PHONE** is a page (`AuthPanel`, portalled to the body). Focus goes to the page, not the first
  field, which would raise the keyboard. A field under 16px makes iOS zoom to it.
- **RESULTS ON A PHONE** are the last blocks of the `.resx-*` rules: 12px edges, the notch's side moved in, and
  sideways the board and the table take the height there is.

## Shared primitives, touch and phone layout (design review 2026-09-22)

- **The phone app bar is two rows, always** (2026-12-25): the trail, the presence chip and the staff
  Admin button share the first and may not wrap, or the section buttons land on a third row that
  hangs below the bar's fixed 103px. The trail shrinks to an ellipsis (`.ds-crumbs{flex:1 1 0}`),
  and at 480px and under the chip steps aside for it on any page that has a trail.

- ⚠️ **A LINK IN RENDERED MARKDOWN IS ONE OF THREE SHAPES** (`safeHref`, `src/ui/markdown.tsx`, exported;
  merge audit 2026-11-26). It admits `http(s)://`, `mailto:` and a single-slash path (`/x`), and returns
  `#` for everything else. `//host`, `/\host` and `\\host` are NOT paths: the browser resolves a
  protocol-relative URL against the page's own scheme and treats a backslash as a slash in a
  special-scheme URL, so a bare `/` prefix test followed a competition's or announcement's text off-site.
  A bare relative path (`rel/x`) is dropped too. Every link the renderer makes goes through it, so any
  new link rule belongs there and not at a call site.
- **`.ds-sr` is the ONE visually-hidden utility** (`shell.css`). Use it for a spoken name
  beside a glyph or a keycap, a live region's text, a table caption. Do not write another
  clip-rect rule for a single component. (One exception, with its reason: the title of a phone's lesson
  caption, `.ph-match .ds-tut.foot > .ds-tut-row`. Only the sheet knows that card is a phone's bar.)
  ⚠️ **It is `position: absolute`, so it needs a positioned ancestor INSIDE `.ds-app`.** The app
  scrolls in `.ds-app`; `html` and `body` are `overflow: hidden`. A `.ds-sr` with no
  positioned ancestor is placed against the page at its static spot, outside `.ds-app`'s clip,
  so one 1,500px down a long screen made the ROOT 660px taller than the window. Nothing shows
  until something scrolls the root — `scrollIntoView` does, overflow hidden or not, and every
  pad focus move calls it — and then the whole window is blank below the first screenful. A
  long screen's own wrapper takes `position: relative` (`.ds-import` does). Check with
  `document.documentElement.scrollHeight === innerHeight` on the screen scrolled to its end.
- **A LAZY screen's sheet lives in `src/ui/<name>.css` and is imported by the lazy module**
  (`importer.css` by `ImportEditor.tsx`), so Vite ships it with the chunk and `uiaudit` /
  `uiindex` still read it. Its own prefix is exempt from `ds-outside-shell` the way `.ds-tut*`
  is (`(?!tut|import)` in `uiaudit.mjs`); compounds of shared classes stay scoped under that
  prefix (`.ds-import .ds-facts dd.warn`). A class the MAIN chunk draws (the robot page's import
  thumbnail, the hero image) goes in `shell.css`.
- **`.ds-facts` is the one label/value list** (it was `.ds-auto-facts`, the autos panel's;
  the imported-robot panel and the importer's Model step use it too). A `dt`/`dd` grid, mono
  values; do not write a per-panel one.
- **A one-shot notice handed across screens is PEEKED while rendering and TAKEN in an effect**
  (`useRobotNotice`). StrictMode renders twice and throws one away; a `useState` initialiser
  that consumed the notice consumed it in the discarded render, and "Saved Ironclad." never
  showed.
- **`.ds-badge` is the one inline status tag** (`shell.css`): neutral on `--ds-tile`, mono
  `--ds-t-xs` caps, pill. Tones `.accent` / `.ok` / `.warn` / `.danger` / `.staff` colour the
  TEXT and EDGE only; `.count` is the one filled form. Never `--ds-red` (that is an alliance,
  not an error). It replaced `.adm-pill`, `.ann-badge` and `.fr-badge` — do not revive a
  per-screen pill.
- **`.ds-table-scroll` is the one table scroller** (it replaced `mh-`/`yd-`/`an-scroll` and
  `adm-table-wrap`): edge shadows show there is more, `[aria-busy='true']` fades it to 0.5
  while a page loads. `.tall` caps it at 70vh and makes the header row sticky — at ≥641px only,
  because a sticky header on a phone eats the rows it is labelling.
- **TOUCH TARGETS KEY ON `(pointer: coarse)`, NOT WIDTH** (18-02). A narrow desktop window has a
  mouse; a landscape tablet is wide and has a finger. The coarse block only raises SIZES
  (min-height / padding) — `.ds-key` and the range track are deliberately left alone (a keycap
  is a label, not a button). The sponsor mark's coarse rule sits AFTER its base rule on
  purpose; the file position is the tiebreak.
- **`--hud-bottom`** is the height the in-match score bar reserves: 68px on `.game-root`, 56px
  under `@media (pointer: coarse), (max-height: 520px)` — the SAME query as the compact score
  bar, so the two cannot disagree. `.breakdown-row` and the tutorial card read it, on phones
  too; anything new that sits above the bar reads it too instead of a literal. The phone row
  used to carry its own `bottom: 50px`, 6px under the bar, and BIOBUZZ rendered its row BEFORE
  `.scorebar`, so the bar painted over NECTAR LOCKED and PENDING. **Render a chip row AFTER the
  bar it sits on**, as all three games do now, because DOM order is the paint order between
  siblings.
- **Contrast blind spots are audited now.** `scripts/contrast.mjs` covers the in-match
  surfaces that used to be skipped: the 3D view's scrim (its tokens are parsed from
  `.game-root.view-3d .eventlog` in `styles.css`, so retuning the scrim retunes the check), the
  prediction panel, the server notice, the touch pad's idle labels, the score-bar
  tips and the replay-video labels, and both grounds of the loading screen. A new in-match
  surface gets its pairs there.
  **A pair must be the one that RENDERS.** The Home primary keycap's sub-line was `color-mix(accent-ink 74%,
  transparent)` (4.40:1 in light) while `contrast.mjs` held solid `--ds-accent-ink` for it, so the audit
  passed for a colour nobody saw. When a rule mixes alpha into an ink, check the mixed result.
- **PATCH NOTES ARE READ AT `.ann-md`, NOT `.md`** (2026-09-25, owner: the card was "pretty
  small so it is hard to read"). The "What’s new" modal, `/changelogs` and the admin preview all
  render `AnnouncementItem`/`.ann-md`: body `--ds-t-lg` at `--ds-lh-long` and 68ch, title
  `--ds-t-xl`, `##` a mono-caps accent label (every bullet already opens in bold, so a bold
  heading read as one more bullet). Items are FLAT, divided by a rule: no tile inside the panel.
  The base `.md` stays compact for everything else. The modal scrolls between a fixed action
  bar and the panel top, so "Got it" never scrolls away. ⚠️ A class added beside a `.ds-*` one
  (`.cl-body` on `.ds-panel-body`, `.cl-head` on `.ds-panel-h`) is written COMPOUND: at equal
  specificity file position decides, `shell.css` loads after `styles.css`, and `.ds-panel-h` sits
  below `.cl-head` in shell.css. `.cl-head` lost that way, and its lone GitHub button
  sat on the left. (A compound `.ds-*` rule belongs in shell.css, or `uiaudit` counts it as
  `ds-outside-shell`.)
- **Career tiles hide when empty** (G9). `CareerPanel` renders `.ds-stats` only when the player
  has played a match or holds a best — a wall of zeros tells a new player nothing.
- ⚠️ **THE SECTIONS ARE IN THE BAR (2026-11-01; it was "THE SHELL HAS NO RAIL", 2026-10-10).** Play,
  Configure and Records (`AppShell`'s `BAR_NAV`, from `RAIL_ITEMS`) sit right-aligned in the bar
  before the cluster on every screen but Home, the one you are in latched (`--ds-accent-soft`, the
  rail's style; the trail's root names it). Owner: production's navigation was "1000% easier and more
  intuitive"; the owner left the call to analysis, and a user-perspective audit ranked the missing nav
  among the top causes: every move between sections went through the mark, Home and a 1 s camera
  fly. Production's 214px left rail was not brought back: it would cover Play's stage and stand
  beside Home's own column. Home has none (its keycaps are this menu): on the stage it fades with
  the bar's left side (`.stage-home .ds-bar > :not(.ds-bar-right)`), off it (a phone) it is not
  rendered. **The trail drops its root while the sections show it** (`AppShell`'s `trail`): "PLAY"
  twice in one bar said nothing twice, so Play's bar is "DSIM · BIOBUZZ" and Leaderboards' "DSIM ·
  BIOBUZZ  LEADERBOARDS", the latched section being the way up. ≤ 900px wide AND 501px+ tall the
  sections are the bar's SECOND ROW, at their own width, left-aligned (stretched to thirds they were
  330px slabs at 1024), and `.has-barnav` sets `--ds-bar-h` to 103px (63 + a gap + a 32px row), so
  what pins under the bar and Play's phone band follow; the band's clamp is `100dvh - 370px -
  var(--ds-bar-h)`. A landscape phone (≤ 500px tall) keeps one line and drops the season name, a row
  being a quarter of its window. One line needs ~900px with a signed-in cluster and the longest
  trail; with Admin the trail ellipsizes its last ~70px. Profile stays the avatar's menu. Home is still the
  hub for the game switcher. Every other shell screen also
  shows a BREADCRUMB TRAIL after the season name (`AppShell`'s `crumbs`; Admin is a bar link). **There is no Back button, because one that only exists off Home moves the DSIM mark ~80px between Home and every other screen** (owner, 2026-10-11): nothing left of the trail depends on the screen, so the mark, the season, the bar height and the right-hand cluster are pixel-identical everywhere (measured on six screens at 1366 and 390). `src/ui/crumbs.ts` is the ONE table of trails and of "up" (`parentOf`: the second-to-last crumb), so what the bar shows and where up goes cannot drift. Parents are links, the last crumb is `aria-current` text, a phone shows the last two. A public profile's up is Records (it was Home). **Ranked, Duo record, Room entry, LAN and Solo record are popups over Play** (2026-10-24, THE MENU STAGE above; shell pages from 2026-10-13): `App`'s `popupShell(body)` is handed to `Matchmaking`, `Lobby`, `LanPanel` and `RecordRun`, which wrap only their pre-connection states in it (title + panels, `ConsoleHead` with no `onBack`), and the bar shows Play's trail under one. A joined room, `MatchStrategy`, the game and replays stay full-screen and keep their Back: it leaves a live socket. Leaving a shell page by the trail skips `onCancel`, so App resets the lobby hand-over state when `screen` leaves `lobby`. Play is the robot setup over the menu stage (2026-10-18, THE MENU STAGE above): its Solo list is Solo practice, Free drive, Solo record, and its Multiplayer list holds Duo record (a two-driver run). ⚠️ **NO
  PER-SCREEN COLOUR** (owner, 2026-10-10: "let's not do color coding"): a per-section hue and
  full-width colour tiles were built and dropped; the one accent stays mint and the buttons are the
  keycaps and cards they were. **`BannerStrip`** (NOT on Home; it is the `banner` ad unit, env `VITE_ADSENSE_SLOT_BANNER`) sits at the BOTTOM, just above the footer, on every
  shell screen and RESERVES its height: the `banner` ad unit (728x90, 320x50 under 760px) when ads can
  run, the sponsor's banner (`SponsorStripMark`, placement `strip`) when there is no ad or AdSense
  answers `unfilled`, nothing once both are gone. Both fill the SAME `.ds-adframe` (728x90, 320x50 under 760px, a hairline outline, a 14px label above: “Advertisement” for the unit, “Sponsored” for the placement), so swapping them moves nothing; under 520px tall the strip is hidden. **FRIENDS IS AN OVERLAY (owner, 2026-10-10: it must not push the page).** The toggle card stays in the layout; opening it shows `.ds-friends-overlay`, a `position: fixed` sheet from the right edge under the app bar (full height in a room, which has no bar) with a transparent `.fr-scrim` behind it. Escape or a click outside closes it. It always starts closed: the stored open state (`decodesim.friendsPanelOpen`) and the squeeze media query are gone. At ≤900px `.ds-body` wraps so the toggle takes the first line and the content its own (`.ds-body > .ds-main`); at ≤640px the toggle is icon-only, its label visually hidden but still read. The
  profile hero is a CONTAINER query (`@container hero (max-width: 439px)`): picture + name on top,
  stats three across below.
- ⚠️ **THE SECTIONS SIT AT ONE x/y/SIZE ON EVERY ROUTE (2026-11-04, owner: "a layout shift of nav items
  for different pages").** Two causes, both measured. (1) Every shell screen keeps an always-on scroll track
  but Play and its popups (`.on-stage` is `overflow-y: auto`), so the bar was 15px wider there and the
  right-aligned sections jumped between Play and the rest. The bar now pads itself by the track its screen
  lacks: `--bar-fix` = `--ds-scrollbar` (measured by `src/ui/scrollbar.ts` before the first render; 0 for
  an overlay scrollbar) less the track it shows (`100vw - 100%`), and the wide-window band is computed on
  the width WITH a track, so the mark agrees too. (2) The ranked queue line rode in the cluster right of the
  sections and pushed them 80-230px whenever somebody queued; off Home it sits BEFORE them, nowrap with an
  ellipsis, hidden under 721px. Home keeps it in its cluster (no sections to push). Anything new in the bar
  that comes and goes goes LEFT of the sections, or into a reserved box. `npm run shiftaudit` compares the
  sections across ten routes at 1920, 1366 and 390 in both themes (`DSIM_NAV=only` runs just that).
- **RECORDS IS THREE TABS (2026-11-04, `docs/records-redesign.md`; it was a hub of link cards from
  2026-10-10).** Leaderboards, My records, Achievements (`RECORDS_PAGES` in `recordsPages.ts`, DOM-free, one
  entry plus one component in `Records.tsx`'s `PAGES`), with the player search at the right of the tab row.
  ⚠️ **HEIGHT BINDS HERE, AND THE BUDGET IS MEASURED:** the first board row sits at most 230px down at 1366x768
  (15 rows show) and 300px on a 390x844 phone, with nothing sideways-scrolling. The old page put it at 503px
  under seven controls. Anything added above the rows spends that budget, so re-measure.
  - **There is no hub.** `/records`, `/records/hub` and anything unknown open Leaderboards (`recordsViewOf`);
    `/leaderboard` and `/stats` still resolve. The tabs are siblings, so up from any of them is Home.
  - **The board is the address.** `?board=solo|duo|1v1|2v2&cat=&dt=&season=&me=1` (`recordsQuery.ts`, the one
    route that keeps a query: `RouteArgs.query`, `urlFor`). Defaults are omitted, the order is fixed, a filter
    change REPLACES the address (Back leaves Records), and the last board per game is remembered
    (`boardMemory.ts`, `RECORDS_BOARD_KEY`). An old `?window=` or `?era=` is dropped: **THE WINDOW CONTROL IS
    GONE** (Today to All time, and the 2D/3D switch only All time had). The server still answers both for
    older clients. A toast names its board (`ToastTarget.board`).
  - **A row has three targets with one job each:** the name opens the profile, ▶ plays the replay, the rest
    of the row (or Enter) opens the robot sheets and the date. Rows are one height (36px, 44 on a coarse
    pointer). Your row is highlighted; off the list it is a sticky foot row (`.rb-foot`, which is why the
    board panel is `overflow: clip`): your Overall · Total best from `fetchUserStats`, or ranked placement
    progress from `/api/elo`'s `me`. Latest records (the old feed, season only) is a column from 1200px and a
    closed disclosure below.
  - **My records is four tiles and one history list** (`MyRecords.tsx`). Each tile opens its board at your row
    (`me=1`). The list's type covers Practice and LAN as well (their panels take a `head`). Account standing,
    Messages and Your reports moved to Account (`Standing and messages` is one click to them); games played
    and playtime stay on the public profile, which keeps `CareerView`; awards are on Achievements.
  - On a phone the tabs read Boards · My records · Badges (the accessible name stays the full label), the
    search and the filter line are each behind one button, and the history table drops its floor.
  **`?mock=1` on a DEV build** fills Latest records from `recordsFeedMock.ts`; the admin harness seeds a
  20-row DECODE solo board for layout work.
- **BROWSE ROOMS: ONE CONTROL PER ROW, TWO BUTTONS TO HOST, ONE BOX FOR A CODE (2026-11-04, owner playtest; rebuilt the same day as the one-screen room, `docs/rooms-redesign.md`).** A row is a single button: **Join →** while a seat is free, **Spectate →** when the room is full or in its match (the row names which, and how many watch). There is no Watch button on entry. The header's **Private room** and **Public room** buttons (owner ruling: they stay, before a room is made) each CREATE the room and open it, one click, no dialog and no form (`Lobby.create`, created once the server's caps are known so it gets its settings); Play's **New room** does the same, Private. The name is the account's (or the last one used), the region the player's own, the shape a 2v2. **Join with a code** is the one code box (the old Watch-a-custom-room box is gone): a code into a full or playing room watches. A typed code names no kind, so it is joined as an ordinary room and, when the server answers "different game mode", goes again on the Duo record screen (`retriesAsRecord`, `onRecordCode`); that screen's own entry still has **New room | Have a code**, because a record partner has no browser to go to. A friend's custom room (`spectateRoom` with a bare code) is watched through the Lobby, so a lobby shows its room instead of nothing.
- **THE ONE-SCREEN ROOM (`RoomScreen.tsx`, `room.css`; 2026-11-04).** Height binds, so it is a grid of four rows inside the window (head, a notice line, the seats, a pinned bar): RED seats | room panel | BLUE seats on a desktop, one column with the bar still pinned under 760 px. READY sits at y=702 at 1366×768 (it was 1089, below the fold) and 725 at 390×844 (1802). ⚠️ **NOTHING MOVES ON A ROOM EVENT**: a side draws every seat it has, open ones included (`seatMap`), so a join or a leave swaps a card's content in place; a seat card is one height in every state, its alliance stripe an inset shadow; the notice line, each side's note line and the bar's second line keep their height while empty; the bar keeps the height its buttons give it for a watcher who has none; START sits LEFT of READY, so a crown arriving never moves READY (on a phone the two share the width); the title reserves "Private room"'s width so the code beside it holds when the host switches. `DSIM_ROOM=only npm run shiftaudit` holds all of it (a watcher joining and leaving, READY, the Setup drawer, the crown). **Moves**: an open seat's **Take seat** (a watcher's, or a driver's where drivers pick a side), drawn at once (`PendingSeat`) and put back with a line on that side if the room does not make it; **Watch** in the Spectators box (not in a record run, a LAN room or an activity: `canWatch`; the host's is off until another driver is there to take the room over, `watchBlocked`). On a `'rooms3'` server both are the `seat` message on the same socket; an older server gets the old reconnect. With **Drivers pick a side** the host moves bots only (`hostMoveOffered`, and `Room.moveMember` refuses a human); **Host places drivers** adds drag between the columns and a Move button. Bots are seated from an open seat's **+ Bot** and moved or removed on their own card, whose **Setup** opens the same drawer for that bot: difficulty, the start editor (`startEditorFor`, the player's own) and preloaded POLLEN (`'botSetup'` servers; an older one re-tiers on the card). A card under about 270 px says "Blue" for "Move to blue", so three buttons fit it. The Close/Far swap is on your card. **The Setup drawer** holds the start position, the robot and (signed out, or in an activity) your name; it opens FIRST for a nameless activity player, where the "You" card above the roster used to be. **Spectators** are listed by name with a count of 8; a watcher's match HUD has no YOU, no "Click the field to drive", no robot card and no my-alliance highlight (`HudSnapshot.spectator`). After a match every member sees **BACK TO ROOM** and the countdown (`returnIn`); a watcher comes back as one (`lobby.spectator`, `LobbyClient.resumeWatching`, with the roster the match's session kept). Six fixed reactions show as a 3 s bubble on the sender's card. The decisions are `src/ui/lobbyRules.ts` ("rooms:", "spectate:", "move lock:", "shrink:", "rooms3:" in `scripts/smoke.ts`).
- ⚠️ **IMPORTED ROBOTS IN A ROOM: THE THREE CONTROLS** (2026-11-26; the rules and the wire are
  `docs/area/robot-import.md` "Relayed to a room" and `netcode.md`; only the surfaces are here).
  (1) **`ShareLookDialog`** (`src/ui/ShareLookDialog.tsx`; its answer can be changed later in `ShareLookRow`, drawn in the lobby's Your robot section, Configure ▸ Network and the importer's Review step) is the consent dialog: a `useDialog` whose
  Escape, backdrop click and the pad's B (`data-padnav-back`) all answer "Keep it private" (the safe
  answer is the easy one), neither button is `.primary` (the pad's Y presses the first primary on the
  page, so nothing may be a default yes). `Lobby` shows it only when this client is seated (not
  watching), an import is on the wire, the room relays and no answer is stored. (2) **The room card's
  Outline button** for ANOTHER player's imported robot is a `.ds-seg` in a `.ds-segs` (`on` AND
  `aria-pressed` when it is hidden, so the pressed state is drawn and announced, and the card's height
  does not change), shown to seats and watchers. (3) **The host's "Imported robots" row** (Allowed / Not
  allowed) is drawn only on a server that advertises `robotImport` and `imports2` (`RoomHostPanel.imports`,
  from `roomTakesImportSettings()`), never for a record or LAN room. "Not allowed" is a DISABLED `.ds-seg`
  with a `title` while any player holds an import; a disabled button takes no focus, so a keyboard or pad
  player does not meet the reason there, and the server's own refusal sentence still reaches the bar if
  the press comes another way.
- **THE RANKED SCREEN OPENS ON YOUR STANDING** (`RankedStanding`, above the 1v1/2v2 pick): the rating for the picked format, its rank, the games it is over and the overall W–L, from the one `fetchUserStats` read, in a box that is RESERVED while the read is in flight and stays empty on failure.
- **THE RESULTS SCREEN IS THE SCORE REVEAL, AT REST (`Results.tsx`, 2026-12-26; owner: "I'm not even sure if there
  is a need for this second screen with the white background. Just style the actual cool stuff better").** One screen
  for solo, record, versus, ranked and LAN: the alliances' panels over the dimmed arena, the verdict and the totals
  on them, every line of the score between them, the actions in a bar along the foot. The show plays into that
  layout and it stays until the player leaves. There is no second sheet and nothing turns light.
  - **Rest is the layout, and it is plain CSS** (`results.css`). The show (`revealPlay.ts`) only animates the live
    DOM INTO it, from where `[data-at='count']` lays the same elements out, so a skip, reduced motion, a reopened
    screen and a late fact are all "at rest" and nothing has to be landed or measured twice.
  - **Everything leans 7 degrees about one line** (`--lean`): the edge, the type, the rows. That is what holds the gap
    from every figure to the edge beside it constant: `--gap` is at least 3% of the width and 32 px, 16 px on a phone
    (owner: "the scores in the middle are very close to the slanted lines"). A new row gets it by being in the lean;
    `resultsaudit`'s `gap` check measures every one. Upright the edge is 3 degrees across and the type stands.
  - **The panels carry who and what**: the word, the total (`--n-own` digits wide, so it never shifts as it counts),
    each driver with team number and rating. The player's own rating change is the large one, counts from the old
    value once, and stays. The winner's panel is lit and wide, the other in shade; a tie is two halves alike.
  - **PENALTIES is a line like any other, 0 included, for every alliance**, under the game's own rows. A run with no
    opponent shows what its own fouls gave away (taken off a record's net). A red card adds a RED CARD line that
    takes the points away, so the lines still reach the 0.
  - One row of numbers comes from the game's `resultsRows` per SECTION with its rows under it; a section of one row
    names it without repeating the figure. Nothing here knows a game.
  - **It does not scroll** at a laptop's height or more. In a short window or held upright only the lines do
    (`.rv-mid`), with the totals and the actions always on screen; there the notes and report links are at their foot.
    The results ad (`ResultsAd`, a 300x250) sits under the lines from `min-height: 1180px`.
  - It lies on the arena, so it is dark in both themes, on category 3 tokens and the alliance chips. Low graphics
    has all of it.
  - **While the field settles** the arena and the HUD stay, under one line, "Field settling" (`ResultsHost.tsx`, in
    `main`). It mounts the lazy chunk (`resultsLoader.ts`, asked for once a match is on the screen); if that never
    comes, a dialog gives the score, MENU and TRY AGAIN.
  - **Report a player and Report a misscore open in the app's popup** (`ReportPopup.tsx`), never in the stage.
    `GameView`'s own Escape listener skips a press a dialog took, or closing the form left the match.
- **THE SHOW (`revealPlay.ts`, `revealPlan.ts`; owner: "It needs to be grand", and of its first cut "the little bounce
  animation for solo is very ai-like and sloppy").** The panels sweep in, the lines come up while the totals count, the
  winner's panel lights and takes the screen, the rest of the facts and the bar arrive.
  - ⚠️ **NOTHING BOUNCES.** No overshoot, spring, scale pop, wind-up or wobble. One curve (`OUT`, `--drive` in the CSS):
    at speed, slowing to a stop on its mark. The weight is in the light, the contrast, the timing and the sound,
    cued to one frame. No confetti, no light sweep, no shadow under a figure. `resultsaudit` records every frame and
    fails on a panel or a number that turns back.
  - Lengths, score final to live actions: a match 5.5 to 6.2 s (a close one is held 0.6 s before its last line),
    practice against bots 2.7 s, a run alone 2.6 s, a best 3.2 s. The first number of a match and the total of a run
    land on the strike in `match_result.wav` (1.35 s).
  - ⚠️ **It says only what is true.** The bright chord is the viewer's own win (or a watcher's). PERSONAL BEST in
    practice is `practiceBestBefore` (`net/practiceRuns.ts`): net points, same game, physics, run length and sim. The
    first run of a kind beats nothing and says nothing. A 0 says MATCH OVER, with no hit, light or sound.
  - ⚠️ **It never hides anything on a clock.** The room's countdown and a rematch vote show in its corner, and
    with the room under 12 s from closing (`REVEAL_ROOM_MS`) the screen opens at rest.
  - ⚠️ **The press that skips it is only a skip** (`revealSkip.ts`). Keys are taken in the capture phase with their
    repeats and release, a pointer with its click, a pad button is masked until it is up, and
    `GameController.setResultsCover` makes start, restart and the vote deaf meanwhile. Escape skips; a second leaves.
  - **The field is not drawn behind the screen** (the same call): the last frame stands under a scrim. Only
    transforms and opacities animate. Reduced motion is the screen at rest with one fade.
- **`npm run resultsaudit` (~4 min, no build, no server)** renders the real screen and stylesheets on fixture props
  (`scripts/results-fixture/`). AT REST: a dozen boards that are laid out differently, thirteen sizes: figure-to-edge
  gaps on every row, contrast on both colours, anything off the window, actions reachable by mouse and finger, the
  report popups. THE SHOW, in real time with every frame recorded: no bounce, no jitter, rest exactly on the layout,
  skips by mouse, key and pad that do nothing else, once per match, nothing on a clock hidden, reduced motion. Run
  it after any change to `Results.tsx`, `results.css` or the reveal; `--cases=`, `--sizes=` narrow it and
  `--shots=DIR` writes a PNG of every board. Not in `npm test`, for `contrast`'s reason. As root it needs
  `ELECTRON_DISABLE_SANDBOX=1` and a display (`xvfb-run`).
- ⚠️ **Breakpoints are literals, repeated across CSS and TS** (18-10: no shared module yet).
  `FriendsPanel.tsx`'s `SQUEEZE` query (`(max-width: 1099px) and (min-width: 901px)`) must
  match `shell.css` by hand — change one, grep for the other.
- **A PRESS ON A FRIENDS-PANEL ROW OPENS A PROFILE PREVIEW, NOT THE PROFILE** (owner, 2026-11-04: "add
  profile previews on press for friendslist"). `FriendPreview.tsx`: avatar monogram, name and badges,
  the presence line (friends only), 1v1 and 2v2 rating and rank, ranked W–L, playtime, and View profile.
  It reads the profile page's own `fetchUserStatsByUsername` for the viewer's game (`friends.game`), so
  there is no endpoint of its own. `PersonRow`'s `onPreview` wins over `onOpenProfile`; `UserSearchBar`'s
  rows still navigate. In a room (`allowProfileNavigation` false) the preview opens but has no profile link.
  - **Beside the sheet from 721px, a bottom sheet at 720px and under** (`--fr-pv-top`/`--fr-pv-right` are
    measured off the row and the sheet and ignored by the phone rule). It is a `useDialog`: focus goes to
    View profile, Tab stays in, Esc closes the preview ALONE (the sheet's `useEscape` yields to a consumed
    Escape), focus returns to the row. An outside press closes the preview only; the scrim's click that
    ends the same press is swallowed (`scrimSwallowAt`), so the second outside click closes the sheet.
  - **Every state is one height**: tiles show a dash while loading, on an error and for a player with no
    games, so the card never jumps when the numbers land.
  - ⚠️ Two traps, both measured: React re-renders BETWEEN the preview's document-level `pointerdown` and the
    scrim's own React `onPointerDown`, so the scrim cannot reset the swallow (it is a timestamp);
    and `autoFocus` loses to the previous row's card when switching rows (its `useDialog` cleanup
    runs after the new card mounts), so View profile is focused from an effect declared after `useDialog`.

## Wrapped (`/<game>/wrapped`, December 2026)

- **Where.** The contract is `src/wrapped.ts` (which cards, in what order: `wrappedCards`); the page is
  `src/ui/wrapped/` (`Wrapped.tsx` the player, `stage.ts` the motion, `motion.ts` its timings, `grain.ts`,
  `cards.tsx`, `charts.tsx`, `shareImage.ts`, `wrapped.css`).
  Full screen outside the shell, like a replay; `App.tsx` mounts it as an early return. Close goes back
  to the screen it was opened from (`history.back()`), Home from a cold link.
- **A lazy chunk with its own sheet.** `Wrapped-*.js` + `Wrapped-*.css`, `bundleaudit` route `wrapped`.
  Classes are `wr-*`, not `ds-*`, because the sheet is not `shell.css`; `uiaudit` scans `src/ui/wrapped/`.
- **Sample data, no database.** On `localhost`/`127.0.0.1` only, `localStorage['dsim.dev.wrappedSample']`
  = `full` (every card) or `short` (3 matches) draws `src/ui/wrapped/sample.ts` instead of fetching. Works
  on `vite preview`. The key is `WRAPPED_SAMPLE_KEY`, read and never written, so it is not in the
  privacy inventory.
- **The window.** Home's card and the profile menu's row show only inside `wrappedOpen()` (Dec 15 to
  Jan 15 08:00 UTC, midnight Pacific) and signed in. At the close everything goes (`wrappedClosed()`):
  `/wrapped` opens Home and the API route is a 404.
- **The look: match-day posters on a dark stage** (2026-12-13, after the owner called the first cut
  "EXTREMELY bland"). The stage is dark in BOTH themes (category 3: `--ds-stage-bg`,
  `--ds-on-field*`), and so are its controls: the progress bar and `.wr-btn`, not `.ds-btn`. Each card
  is a 9:16 poster, height-bound, with a full-bleed fill and fixed ink of its own (category 2:
  `--ds-wr-<name>` / `-ink` in `shell.css` `:root`, every pair and the 80% "dim" ink composite in
  `contrast.mjs`). The card slot is a size container, so heroes are `cqw`/`cqh`, and a number is sized
  from its digit width (`--wr-n`). Nothing on the page themes.
- **ON A PHONE IT IS A STORY** (owner, 2026-12-26: "behave like instagram stories"; `story` in `Wrapped.tsx`,
  `.story` in the sheet). The card is the screen and the chrome lies on it in the card's own ink
  (`palette` on both rows). `--wr-top` and `--wr-foot` are what the chrome covers and `--u` shrinks to fit
  between them, so a new card needs no phone rule: check it at 320x568. Tap right or left, hold to hide
  everything but the card, swipe down to close, a pause button. A tap always moves on; the desktop's first
  one lands a card's lead-in. Pause, the share sheet and the turn screen stop the clock through `setPaused`.
  - **Share is on every card** (`drawCardImage`): a 4:5 picture whose words are read off the card, so they
    cannot differ; charts are left out. A card with a new kind of text needs its class in that list. It is
    drawn on pointerdown, because iOS refuses a share sheet that comes too long after the tap.
  - **Home's ring** replaces `WrappedInvite` there, which covered Play. Lit until watched.
- **The summary's Download, Share and Close are on the stage**, in the step row under the card (they
  replace the count and Next), so the card itself is the poster the share image copies.
- **Layout.** The frame is sized from whichever runs out first: `min(avail w, avail h x 9/16)` after the
  nav row (`--wr-h`/`--wr-w`, stage `cqh`/`cqw`, safe areas already out). The slot is a size container and
  every type size and gap is a multiple of `--u` (card width / 36), so the poster scales as a unit; a
  number is capped by its digit count (`--wr-n`). Short wide windows (<=640 px tall) move the arrows
  beside the card and the summary actions into a column. Nothing is ever clipped; check any change at 320x568
  and 1600x500 with long names and 5-digit values.
- **Story player.** Segmented progress, one segment per card; the current one fills over `dwellMs` (6.5
  to 8.5 s, none on the summary) as a WAAPI animation, so every pause is one call. A press held past
  `HOLD_MS` (180 ms) pauses EVERY animation on the page and dims the chrome; the pointer over the page
  (fine pointer) or focus inside holds the progress only; a hidden tab holds everything (`setPaused`).
  Left third back, the rest forward; swipe, keys and gamepad as before.
- **Motion rules (2026-12-14, after the owner called the first motion "AI-like and blocky").** No easing
  with y > 1 and no scale above 1 once anything is visible; no flash, shake or stamp; nothing in a card
  loops. Four curves only, in `motion.ts` and as `--wr-ease-*`: out, in-out, quint out, exit.
- **One stage behind every card.** `.wr-world` is rendered once and driven by `stage.ts`: a fill layer
  and four soft shapes (pre-blurred radial gradients, `BLOBS`, sized and placed in `cqw`/`cqh`). Each
  change grows the next fill as a soft disc from the side you travel toward (the tap's height), then
  moves, rescales and recolours the shapes from wherever they are. The cards themselves are transparent.
  Slow drift on the shapes is the only ambient motion; it stops on the summary so the screen is the PNG.
  The grain is one tile drawn once on a canvas (`grain.ts`). No animated blur or filter.
- **A change of card is `runChange`, one path.** The old card fades out while its layers keep moving
  the way you are going (additive `translate`, `DEPTH`); the next card's entrance starts 240 ms in and
  continues that direction. Back mirrors forward. A tap mid-change ends the exit at once.
- **Pattern: the field mat only (owner 2026-12-14: no generic grid, "make it match the field tiles").**
  `fieldMat.ts` IMPORTS the 3D mat (`renderTiles.ts`: `tileOutline`, `tileTone`, `TILE_JOINT*`,
  `TILE_VOID`, `TILE_MAT`) and repeats `buildFloorTexture`'s painter step for step, so the poster is a
  crop of that texture: the whole field depth fills the height, centred across, +y up. Then it tints:
  each pixel darkens the card's colour by `1 - grey / TILE_MAT`. A first pass that copied the numbers
  and redrew the seam was wrong (no fillets, its own hash and weights); do not re-derive the tile.
  `renderTiles.ts` is pure numbers, so Rollup gives it its own ~1.3 KB chunk (`tiles` in bundleaudit),
  shared with the 3D floor. The 0.07-in hairline is thickened only where it falls under 1 canvas pixel
  (`lineScale`, 1.6x at ~9 px/in). Compared top-down against the Extreme 3D field at the same px/in:
  same seam, teeth, X junctions, mid-run flips and tone order; the 3D adds lighting, so its tile-to-tile
  spread is larger (7 % against 3 %). On the title, the summary and the share image only.
- **Each card is paced (owner 2026-12-14: "proper lead ins and longer animations").** Lead-in: the
  card's line (`leads.ts`, one table the owner edits) travels in alone and large on the new colour,
  holds, then moves into the card's label as one move of the same words, shrinking only, and the label
  fades in under it (`leadIn`). The label at rest IS the line, so a reader hears it once. Then the hero
  travels in and counts (`revealAt`, landing on its cue's downbeat 3.4 to 4.8 s into the card), the
  details build (`buildAt`, 1.2 s later), and the card holds. `dwellMs` is whole bars of the card's OWN
  cue (9 to 14 s; ~2 min for the full story; smoke checks hold both). A first tap or key while the
  lead-in moves lands the card at rest (`Entrance.settle`); the next one moves on. The title has no
  lead-in (the cold open is its opening). The summary's actions fade in with its build.
- **Music (owner 2026-12-14: "a very professional tune"; then "too generic ... their music changes for
  each slide").** An ORIGINAL score synthesized in Web Audio, no audio files: ELEVEN CUES, one per card,
  each its own short piece (`score.ts` `PIECES`; tempo, metre, landing bar and length in `tempo.ts`
  `CUES`). One spine holds them together: one key family (C major / A minor, hopping to E minor, F,
  D minor, A major), one motif (the match countdown: three beeps on G, the start on C, the lift to E on
  the summary) in a different guise per card, and a low drone that changes note only at a change.
  title 80 BPM bells and half-time drums | time 120 motorik, a drivetrain motor hum, gate-knock ticks |
  game 108, by the top game: DECODE plucks and intake blips, Chain Reaction struck metal and a chain
  rattle, BIOBUZZ mallets and an FM bee | best 150, an accelerating run into an A major chord | ranked
  140 half time, D minor (a winning record lands major) | people 104, call and response, crossing into
  thirds when the partner arrives | rhythm 126 swung 2-step, hats from the hour chart, bass from the
  month chart | badges 6/8, one field chime per badge as it lands | standing 112, no drums, strings
  rising higher the nearer the top | community 124, choir and the motif in octaves | summary 60, EP,
  the motif resolved, a quiet loop.
  **THE SIM'S SOUNDS ARE INSTRUMENTS**: the recipes in `src/audio.ts` (countdown beep, intake, launcher,
  classifier gate, beam knock, field chime, lobby triangles, the role-swap crossing glides) are reused
  tuned and on the grid (`beep`, `slurp`, `thwump`, `clack`, `thunk`, `chime`, `tri`, `cross`).
  **Transitions are designed per destination** (`enter`, and the leaving cue's `exit`): motor spin-up,
  launcher shot, chain rattle, filter opening, single impact, tape stop, reversed swell, chime
  glissando, drop to silence, choir swell, low-pass down. A timer change leads INTO the downbeat (it is
  cued ahead); a tap's starts on it; changes under 0.6 s apart play none, the newest cue wins.
  **One reveal grammar** (`impact`): low hit, the field chime on the cue's note, a short tail, the cue
  dipping 4 dB, on the downbeat the hero lands on. The player's figures shape the cues (`scoreData`).
  **THE SEAM is `soundtrack.ts`**: the page only calls `Soundtrack` (`card`, `cue`, `held`, `hidden`,
  `enabled`, `close`); a licensed recording would be a second `Score` (a buffer per card started on its
  downbeat). The score is its OWN LAZY CHUNK (`score-*.js`, bundleaudit route `score`), fetched when
  the page opens; the audio context is made at once so the opening gesture can unlock it, and calls made
  before it arrives are replayed (a card under way is joined where it is).
  **EACH CARD'S GRID** (`tempo.ts` `Grid`, `performance.now()` ms): a card's change is its cue's first
  downbeat (the cold open's is the title arriving), the progress bar is slowed onto the card's next bar
  line (`alignToBar`: slowed, or nudged by at most 150 ms, ending a frame early), and the hero lands on
  the cue's `land` downbeat (`revealAt` derives from it). The score maps times onto the audio clock with
  `getOutputTimestamp` and schedules 250 ms ahead. The timer's coming change is CUED at its bar line
  (so its lead-in can start early) and withdrawn by any pause. A held press muffles and ducks it, a
  hidden tab mutes it, leaving closes the context. Where the browser needs a gesture, the cold open
  waits under "Tap to start", and that press is not also a step. The switch beside Close is
  `WRAPPED_SOUND_KEY`; the app's master volume scales it. Reduced motion does not change the sound.
  `performance.mark('dsim-cue')` records each cue's start (the capture harness reads it).
- **Entrances are `scripts(R, B)`** in `stage.ts`, built per card from its `revealAt`/`buildAt` (travels 1.3 to 1.7 s, items 90 to 250 ms apart; the badges an eighth of their cue apart).
  ⚠️ Each animation is ONE keyframe with `offset: 0` and `fill: 'backwards'`: the end is the element's
  own resting style, so nothing snaps when it ends. A lone keyframe WITHOUT `offset: 0` is read as the
  END keyframe and the animation runs backwards; that shipped for one build.
- **Numbers count while they travel** (`count`, the travelling ancestor's clock, so a hold freezes
  them) and land as the travel ends. Each number reserves its final width (`.wr-tok-res`, hidden) with
  the live text right-aligned over it, so nothing beside it moves while it counts.
- **Match cuts:** standing's own dot blooms into the community card's colour; the cold open's mark flies
  to the title's mark. Nothing else.
- **Cold open** (~1.8 s, once, a tap skips): the mark, the name and the year rise; the shapes gather on
  the mark and spread as the title's colour blooms from it; the mark lands in the title's logo box.
- **Reduced motion:** a 180 ms cross-fade, final values, no loops, no cold open, no auto-advance (the
  segments are a step indicator); the colour still changes.
- **Measured** (2026-12-14, offscreen Electron, 4x CPU throttle, 390x844): p95 frame 16.8 ms through every change and entrance; the worst single frame 67 ms, once, on standing to community. Layout at
  rest: every element of every card, read when its entrance ends, 600 ms and 3 s later, forward, back,
  after a lead-in skip tap and across a hold, at 390x844 and 1366x768: 0 px.
- **Rules it keeps.** Only `transform`, `translate`, `scale` and `opacity` animate (and the rating line's dash). Bars start at 0; the rating line is the one figure on its own
  range, with its ends and peak printed, and it is drawn in measured pixels (a stretched viewBox needs
  `non-scaling-stroke`, which breaks the dash draw into dashes). Figures are drawn in the poster's own
  ink; the time card's split bar keeps `--ds-viz-1/2/3` on an ink slab, and the game card, the
  community bands and the summary strip use the game fields `--ds-wr-decode/chain/biobuzz`. The share
  image is 1080×1350 on the poster tokens, read at draw time, in the app's fonts.

## WINTER DECOR (December and January, owner 2026-12-26)

Snow, a string of lights, a snow drift with firs, and settled snow on a few things. On by default in season, off in one press. `src/winter.ts` is the switch; `<html data-winter>` is the only thing CSS reads.

- **ONE SCENE, IN `index.html`.** `.wx` (four snow layers, the drift, the lights) is inline CSS and SVG because the boot screen shows before any file loads. The same rules then dress the match's loading screen, Home and Play, so nothing is written twice. The markup is in `index.html` and `src/ui/Winter.tsx`; a smoke check compares them. It costs `index.html` 4.3 KB gzipped, so keep the artwork small.
- **The rest is lazy.** `src/ui/winterKit.ts` (`useWinter()`) fetches `Winter.tsx` and `winter.css` only while the decor shows, through `loadOptionalChunk`: a chunk that fails is a page without decor, never an error.
- **Every rule starts `:root[data-winter]`** (checked). Turning the decor off is removing that attribute, so a rule outside it would stay up.
- **Where the snow falls:** the boot screen, the loading screen, Home, Play and the popups over Play. Always behind the content. Not on reading pages, tables, forms or a live match. The results screen has none: its own rules allow no decoration.
- **The drift and firs only where there is no stage:** the two loading screens and a phone's Home. Over the 3D hall they read as a sticker, and over the 2D field they grew out of it. The 3D scene has its own trees.
- **NOTHING IS DRAWN HALF BEHIND A PANEL.** Play has no string of lights, because its panels cut it into pieces; its robot and modes panels carry a corner of settled snow instead. That snow sits outside the panel's box, so `winter.css` lifts those two panels' `overflow: hidden`.
- **Ordinary pages** get a small still string of lights under the bar. It is `.ds-app`'s own background, so it takes no space, has no stacking context and scrolls away. `--wx-end` is where its last peg is: clear of the friends panel, open or collapsed. It is 34px tall, which keeps the bulbs off the page title and the search box.
- **No flake group is seen twice.** The snow tiles of the three larger sizes are wider than 1920 and taller than 1080, and no two layers share a size. A smaller tile saves bytes and shows as a pattern.
- **The snow layers move by `transform` and `translate`, the glow by `opacity`,** and nothing else. They pause under a dialog, whose scrim blurs what is behind it. Reduced motion stops them all.
- **One snowfall across screens:** `useSharedClock` starts a new scene's animations where the boot screen's were, so flakes do not jump at the handover.
- **The first-visit card** (`WinterCard`) is asked once per device, on Home, after everything else has had its turn (`useQuiet`). A visit that opens with it owed does not show the Wrapped invitation; that waits for the next visit. Not shown in a Discord activity, where storage may not last.
- **The sponsor's marks are never covered or dressed.** The card sits above Home's footer for that reason.
- **Audits run with it off** (`decodesim.winter` = `off` in `shiftaudit`, `shots`, `firstload` and the importer drivers), so a December run compares with a June one. `DSIM_WINTER=on` turns it on in `shiftaudit` and `firstload`.

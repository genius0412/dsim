# Mobile UI guidelines

How DSIM's phone and tablet UI should behave, based on public research into five mobile games:
Brawl Stars, Clash Royale, Clash of Clans, Genshin Impact and Honkai: Star Rail. Researched
2026-12-26.

This file covers flow and structure. [ui-standard.md](ui-standard.md) governs spacing, type and
component anatomy, and [area/ui.md](area/ui.md) records shipped UI rulings. **If this file disagrees
with either, they win,** except for [Landscape only](#landscape-only) and
[Lobby and mode select](#lobby-and-mode-select), which are proposed changes, not built yet. DSIM facts are from the main
repo's `alpha` at `ae90caf6` (2026-12-27).

**Evidence labels** (each links to its source)

- **[O]** official page from the developer, platform or standards body, read directly
- **[T]** third-party page, read directly; its date is given where it matters
- **[S]** search summary only; the page itself was not opened
- **[D]** DSIM's own code or docs

## Executive summary

The clearest pattern is to get players acting first and explain the rest later. Clash Royale splits
onboarding into five short tutorials, and Apple advises against opening with menus or agreements [O](https://developer.apple.com/app-store/onboarding-for-games/).

DSIM is held sideways everywhere, and its lobby follows Brawl Stars: see your robot, pick a mode, press
PLAY.

Settings work when a preset covers most players and detail sits behind it. For touch controls, that
means a good default layout, an editor, and an easy reset.

Each feature gets one home and one name.

Top three priorities: measure the path to a first match, build the lobby, and make Back safe.

**Boundary.** These guidelines exclude variable-reward
pressure, timers that punish absence, loss-aversion prompts, and purchase nudges aimed at minors.
Players should return because the practice is useful.

## Contents

- **Rules:** [Landscape only](#landscape-only) · [Lobby and mode select](#lobby-and-mode-select) · [Navigation](#navigation) · [Touch](#touch) · [Checklist](#checklist-for-a-mobile-ui-change)
- **Plan:** [Recommendations](#prioritized-recommendations) · [Reference flow](#reference-flow) · [DSIM gaps](#dsim-gaps)
- **Research:** [Findings](#findings) · [Limitations](#limitations) · [Sources](#sources)

## Landscape only

Every DSIM screen on a phone or tablet is held sideways, from the lobby to results.

**Already built [D]:** matches, Play, ranked and the robot builder ask for landscape. The saved Android app
turns itself; iOS does not allow that, so players see a "turn your phone" screen. A solo match waits under
it, but an online match keeps running.

**To change [D]:** a phone's Home, Configure, Records and Profile are held **upright** today. Rooms, results
and replays work either way. `turnFor` in `src/ui/device.ts` decides this for every screen.

1. **One rule, one place.** Change `turnFor`, not single screens.
2. **Rebuild menus for a short, wide screen:** list on the left, detail on the right, no long columns.
3. **Replace the bottom bar** with the lobby's top row, which saves height.
4. **Check typing.** Keep the field and its button visible above the keyboard.
5. **Exception:** the save screen works either way, because it appears before the app opens.

## Lobby and mode select

**Brawl Stars is the main model.** Its lobby shows your Brawler, an Events button beside Play picks the
mode [S](https://sportskeeda.com/mobile-games/brawl-stars-uno-challenge-schedule-play), and Play "simply lets you dive into a game" [T, 2019](https://samurai-gamers.com/brawl-stars/main-menu-guide/). DSIM swaps the Brawler for the robot.
This merges today's phone Home (upright) and Play (sideways), so nobody turns the phone just to start.

```text
+----------------------------------------------------+
| DSIM   Configure   Records    [Friends]   [avatar] |
|                                                    |
|                   [ your robot ]                   |
|                    tap to edit                     |
|                                                    |
| [Rooms]              [ BIOBUZZ           ]  [PLAY] |
|                      [ Solo practice   v ]         |
+----------------------------------------------------+
```

1. **Choose, then play.** Tapping a mode selects it and returns to the lobby. It never starts a match.
2. **PLAY starts what is shown.** The mode button beside it always names the game and mode.
3. **Remember the last choice.** New players start on Solo practice, so PLAY works without sign-in.
4. **One picker.** Game tabs on top, then mode cards. This is the only place to change either.
5. **Cards say what matters:** name, one line, players, and queue size where there is one.
6. **Locked modes stay visible** with the reason, such as "Sign in to play ranked".
7. **Mode options open from the card,** such as 1v1 or 2v2, alliance and start position.
8. **Queueing shows a strip** with Cancel, as Play does today. PLAY still starts solo modes meanwhile.

| In the mode picker | Behind Rooms |
|---|---|
| Solo practice, Free drive, Solo record | New room, Browse rooms, Join with a code |
| Ranked, Duo record | Competitions, LAN |

**Do not copy** reward tracks, shop offers or countdown timers onto the lobby.

## Navigation

### Where things live

| Area | Holds | Phone entry |
|---|---|---|
| Lobby | Robot, mode select, PLAY, Rooms, Friends, rejoin | DSIM mark |
| Configure | Robot, Controls, Controller, Audio and visual, Graphics, Network | Lobby or bar |
| Records | Leaderboards, own records, badges | Lobby or bar |
| Profile | Appearance and account | Avatar in the bar |

1. **Keep these destinations.** New features go inside one of them. Add another only if it fits none.
2. **Keep the bar fixed.** Its items stay in the same place on every menu screen, with the current one
   highlighted. The DSIM mark always returns to the lobby.
3. **Aim for two levels:** section, then page. Fold rare options in place. The robot importer is the exception.

### One home for everything

- **One owner.** Each feature or setting lives on one screen.
- **Shortcuts link, they don't copy.** A shortcut opens the original screen.
- **One name.** The menu item, page title and any link to it use the same words.

### Moving around

4. **Up and Back differ.** Breadcrumbs go up a level. Back returns to the last screen at its old scroll
   position.
5. **New pages open at the top.** Filters and toggles change content in place.
6. **Every page has a link.** Opening one directly must show the right game and a way up.
7. **Back closes the top layer first:** sheet, then popup, then page.
8. **Back never silently ends a live match.** Ask first, and say what leaving costs.

### Choosing the container

| Use | For | Closes with |
|---|---|---|
| Page | Content worth linking to or returning to | Back or breadcrumb |
| Popup over the lobby | Mode picker, Rooms, short setup | Close, outside tap or Back |
| Side panel or sheet | Quick detail, friends, extra links | Close, outside tap or Back |
| Dialog | A decision that must be made | Its buttons |
| Full screen | Match, joined room, replay | Its own exit button |

9. **One layer at a time.** Never stack popups or open one over a live match.
10. **Tabs switch related views.** Keep labels to one or two words.

## Touch

1. **Size.** Aim for 44 × 44 CSS px. WCAG 2.2 sets a 24 px minimum (AA) and 44 px at the enhanced
   level [O](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html). Android suggests 48 dp with 8 dp between targets [O](https://support.google.com/accessibility/android/answer/7101858).
2. **Match controls.** Keep the 82 px primary and 64 px secondary sizes, and the choice of button size and
   driving thumb [D].
3. **Detect the pointer, not the width.** Use `(pointer: coarse)` for target sizes and width queries
   for layout [D].
4. **Notch.** iOS reports it on both sides when sideways. Use `--ph-notch-l` and `--ph-notch-r`, not `env()` [D].
   Test with the phone turned each way.
5. **Dragging.** Give every drag a tap alternative, unless dragging is essential [O, WCAG 2.5.7](https://www.w3.org/WAI/WCAG22/Understanding/dragging-movements.html).
6. **Stability.** A control never appears, disappears or moves during a match.
7. **Coverage.** Every action a game uses must be reachable by touch. `npm test` checks this [D].
8. **Text.** Nothing below 11 px, the existing floor. CATALYST is the one documented exception [D].

## Checklist for a mobile UI change

- [ ] Tested at 844 × 390, 667 × 375, 568 × 320 and 1180 × 820, in light and dark
- [ ] Turning the phone upright shows the turn screen and loses nothing
- [ ] Works with touch alone: no hover, keyboard or drag-only step
- [ ] Targets meet the touch rules, and nothing sits under a notch or the home indicator
- [ ] One primary action per screen
- [ ] Back closes the top layer, returns to the right place, and cannot silently end a match
- [ ] Loading, empty, error and disabled states are designed
- [ ] `npm run uiaudit`, `npm run contrast` and `npm run shiftaudit` pass

## Prioritized recommendations

Targets are proposals. Record a baseline before committing to them.

| # | Recommendation | Rationale | Success metric |
|---|---|---|---|
| 1 | Measure the first session, from open to results | Drop-off cannot be fixed until it is located | 100% of funnel steps recorded; session-1 drop-off known per step |
| 2 | Build one lobby with mode select beside PLAY, defaulting to Solo practice | Players see what they are about to play, and repeat it in one press | After setup, median taps from lobby to first match ≤ 2, with no sign-in |
| 3 | Make Back safe: close the top layer first, and confirm before leaving a live match | A stray swipe should not cost a match | 0 matches ended by Back without a confirmation |
| 4 | Hold every screen in landscape through `turnFor` | Turning the phone between menus and play is friction | 0 screens that ask for upright |
| 5 | Let players move touch buttons by tapping, not only dragging | Dragging excludes some players | Every movable control can be placed without dragging |
| 6 | Measure the save-to-home-screen step, and keep setup and the tutorial skippable | It is the first thing a phone player meets, before any play | Share who see the save screen and later open the saved app |
| 7 | Keep one primary action on results | Removes a decision after every match | Median taps from results to next match = 1 where the mode allows |
| 8 | Lead each settings section with a preset or a good default | Most players should not need the detail | Settings completion rate: share of visits that end in a kept change |
| 9 | Say why something is disabled and what enables it | Turns a dead end into a next step | 0 disabled menu entries without a reason |
| 10 | Show queue state and always allow cancel | Waiting is easier when it is visible and optional | Cancel reachable in 1 tap from the queue screen |

## Reference flow

```text
BEFORE THE FIRST SESSION
[Phone browser] --> [Save to home screen] --> [Open saved app] --> [Setup, can skip] --> [Lobby]

FIRST SESSION
[Setup done] --> [Lobby: robot, "Solo practice", PLAY] <-----------------+
                  |          |            |                            |
           tutorial offer  mode button   PLAY                          |
                  |          |            |                            |
                  v          v            v                            |
             [Tutorial]  [Mode picker]  [START MATCH] --> [Match]      |
                  |          |            ^                  |         |
                  +--> lobby +--> lobby   |                  v         |
                                          +---- again --- [Results] ---+

RETURN SESSION
[App open] --> [Lobby: saved robot, last mode]
                  |              |                |
             Rejoin match   change mode         PLAY
                  |              |                |
                  |              +--> lobby       v
                  +----------------------> [Match or queue] --> [Results] --> again, or leave
```

1. Save DSIM to the home screen and open it from there.
2. Finish or skip setup. The lobby opens with a mode selected.
3. Optional: take the tutorial or change the mode.
4. Tap PLAY. Solo modes open the field; ranked queues.
5. Read the results, then play again or return to the lobby.
6. Next session, PLAY repeats the last mode. Rejoin appears only if a match is still live.

## DSIM gaps

Found by reading the code [D], not by testing on a phone. The new phone pages already use 44 px buttons.

- Home and Play are separate, and the menus are upright, so the phone must be turned between them. Tapping a mode opens it at once.
- Back leaves a match without asking first. No code was found that makes Back close a dialog or sheet.
- Moving touch buttons is drag only.
- No analytics events cover saving, setup, the tutorial or matches.
- The Solo record, Duo record and New room tiles give no reason when disabled.

## Findings

### 1. Onboarding and first session

| Pattern | Game | Why it works | Example |
|---|---|---|---|
| Play before menus | Clash Royale | The goal is learned by doing it | The tutorial opens "straight into the arena" [T, 2020](https://www.therookies.co/blog/game-design-ux-best-practices-detailed-breakdown-of-clash-royale/) |
| Several short lessons | Clash Royale | Each step adds one idea | "Five short tutorials", with less guidance as they progress [O, Apple](https://developer.apple.com/app-store/onboarding-for-games/) |
| Safe early opponents | Clash Royale | Mistakes cost little while learning | First games were against AI, with PvP after 7 wins [T, 2020; may have changed](https://www.therookies.co/blog/game-design-ux-best-practices-detailed-breakdown-of-clash-royale/) |

Apple also advises making onboarding skippable and delaying rating and notification requests [O](https://developer.apple.com/app-store/onboarding-for-games/).

### 2. Navigation architecture

| Pattern | Game | Why it works | Example |
|---|---|---|---|
| Group by task | Clash of Clans | Preparation sits beside the action | Battle Log and army editing are inside Battle; upgrades are inside Build [O, Oct 2026](https://supercell.com/en/games/clashofclans/blog/news/weve-revamped-the-clash-of-clans-user-interface/) |
| One dominant action | Brawl Stars | The next step is obvious | Play is "big and bold in bright yellow" [T, 2025](https://ixd.prattsi.org/2025/02/design-critique-brawl-stars/) |
| Mode chosen before Play | Brawl Stars | Choosing and starting are separate, so mistakes are cheap | The Event menu lists unlocked modes [T, 2019](https://samurai-gamers.com/brawl-stars/main-menu-guide/); it sits beside Play [S, 2025](https://sportskeeda.com/mobile-games/brawl-stars-uno-challenge-schedule-play) |
| Persistent bottom bar | Clash Royale | Main areas are one tap away | Switch views by tapping a bottom icon or swiping [T, 2020](https://www.therookies.co/blog/game-design-ux-best-practices-detailed-breakdown-of-clash-royale/) |
| Link from goal to place | Genshin Impact | No searching the map | In the Adventurer Handbook, **Navigate** shows where an enemy is; **Prerequisite Quest** explains how to unlock it [T](https://www.hoyolab.com/article/32385951) |

**Not confirmed:** back-stack behavior and external deep links in all five games, and Star Rail's
current phone-menu layout.

### 3. Settings and configuration

| Pattern | Game | Why it works | Example |
|---|---|---|---|
| Preset first, custom second | Genshin Impact (mobile) | One choice covers many technical ones | Graphics runs from Lowest to Highest, plus Custom [T, 2021](https://www.alphr.com/genshin-impact-how-to-open-settings/) |
| Plain categories | Genshin Impact | Players can predict where an option is | Controls, Graphics, Audio, Messages, Language, Account [T, 2021](https://www.alphr.com/genshin-impact-how-to-open-settings/) |
| Editable touch layout | Brawl Stars | Fits different hands and screens | Move and resize buttons, or lock the movement stick [S](https://game8.co/games/Brawl-Stars/archives/316910) |
| Try before saving | Brawl Stars | The effect is visible immediately | Controls can be tested from the edit screen [S](https://game8.co/games/Brawl-Stars/archives/316910) |
| Settings under identity | Clash of Clans | Frees main-screen space | Settings and Inbox moved inside Profile [O](https://supercell.com/en/games/clashofclans/blog/news/weve-revamped-the-clash-of-clans-user-interface/) |

Game Accessibility Guidelines recommend offering control profiles **and** full remapping [O](https://gameaccessibilityguidelines.com/basic/).

**Not confirmed:** Star Rail's settings groups, and default values in any game.

### 4. Core loop transitions

| Pattern | Game | Why it works | Example |
|---|---|---|---|
| Continue from results | Brawl Stars | Skips the lobby | **Play Again** in Ranked on the battle end screen [O, Nov 2026](https://supercell.com/en/games/brawlstars/blog/game-updates/release-notes-november-2026/) |
| Button matches what is possible | Brawl Stars | Avoids a failed attempt | At Masters and above it becomes **Queue Again** [O](https://supercell.com/en/games/brawlstars/blog/game-updates/release-notes-november-2026/) |
| Player-controlled pace | Honkai: Star Rail | Less waiting in familiar fights | Auto-battle and 2x speed toggles, with limits in some battles [S](https://www.gamepur.com/guides/honkai-star-rail-how-to-turn-on-auto-battle) |

### 5. Feedback and clarity

| Pattern | Game | Why it works | Example |
|---|---|---|---|
| Consistent action color | Clash Royale | Important buttons are easy to spot | Yellow for key actions, green for secondary ones [T, 2020](https://www.therookies.co/blog/game-design-ux-best-practices-detailed-breakdown-of-clash-royale/) |
| Dismissible popups | Clash Royale | Players keep their place | Popups are not full screen; tapping outside closes them [T, 2020](https://www.therookies.co/blog/game-design-ux-best-practices-detailed-breakdown-of-clash-royale/) |
| Several cues for urgency | Clash Royale | Noticed without reading | The screen edge blinks red as time runs out [T, 2020](https://www.therookies.co/blog/game-design-ux-best-practices-detailed-breakdown-of-clash-royale/) |

Color should back up text, a symbol or a shape, never replace it [O, Game Accessibility Guidelines](https://gameaccessibilityguidelines.com/basic/).

**Not confirmed:** connection-error handling.

## Limitations

- **Public sources only.** No internal analytics, player interviews or usability tests. The reasons
  patterns work are UX judgment unless a source is cited.
- **Brawl Stars' lobby details** come from third-party guides. Check
  exact button positions in the game.
- **No hands-on testing.** The five games were not played for this report, and live games change often.
- **Uneven evidence.** Clash of Clans and Brawl Stars have official 2026 sources. Clash Royale's UI
  details date mostly from 2020 and Genshin's settings from 2021. Star Rail's evidence is [S] only.
- **Blocked sources.** Game8, VideoGamer, Prima Games and GamePur refused access. Apple's Human
  Interface Guidelines did not load, so they are not cited.
- **No retention benchmark.** Secondary summaries disagreed, so none is used.

## Sources

- Supercell: [Clash of Clans UI revamp](https://supercell.com/en/games/clashofclans/blog/news/weve-revamped-the-clash-of-clans-user-interface/), [Brawl Stars, November 2026](https://supercell.com/en/games/brawlstars/blog/game-updates/release-notes-november-2026/)
- Apple: [Onboarding for Games](https://developer.apple.com/app-store/onboarding-for-games/)
- W3C: [Target Size](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html), [Dragging Movements](https://www.w3.org/WAI/WCAG22/Understanding/dragging-movements.html)
- Google: [Android touch targets](https://support.google.com/accessibility/android/answer/7101858)
- [Game Accessibility Guidelines](https://gameaccessibilityguidelines.com/basic/)
- Clash Royale: [The Rookies, 2020](https://www.therookies.co/blog/game-design-ux-best-practices-detailed-breakdown-of-clash-royale/)
- Brawl Stars: [Pratt design critique, 2025](https://ixd.prattsi.org/2025/02/design-critique-brawl-stars/), [Samurai Gamers menu guide, 2019](https://samurai-gamers.com/brawl-stars/main-menu-guide/)
- Genshin Impact: [HoYoLAB player guide](https://www.hoyolab.com/article/32385951), [Alphr, 2021](https://www.alphr.com/genshin-impact-how-to-open-settings/)
- [S] pages, not opened: [Brawl Stars controls](https://game8.co/games/Brawl-Stars/archives/316910), [Brawl Stars Events button, 2025](https://sportskeeda.com/mobile-games/brawl-stars-uno-challenge-schedule-play), [Star Rail auto-battle](https://www.gamepur.com/guides/honkai-star-rail-how-to-turn-on-auto-battle)
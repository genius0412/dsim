# Mobile UI guidelines

What five mobile games do well on a phone (Brawl Stars, Clash Royale, Clash of Clans, Genshin Impact,
Honkai: Star Rail), and what DSIM still has to do about it. Researched 2026-12-26; the DSIM facts and the
sources were checked again on 2026-12-28.

**The rules are not here.** [area/ui.md](area/ui.md), "PHONES AND TABLETS", holds the owner's rulings and
[ui-standard.md](ui-standard.md) governs spacing, type and components. If this file disagrees with either,
they win.

**Evidence labels** (each links to its source)

- **[O]** official page from the developer, platform or standards body, read directly
- **[T]** third-party page, read directly; its date is given where it matters
- **[S]** search summary only; the page itself was not opened
- **[D]** DSIM's own code or docs

**Boundary.** Nothing here may lean on variable rewards, timers that punish absence, loss-aversion prompts, or
purchase nudges aimed at minors.

## What DSIM already does

| Pattern | Where [D] |
|---|---|
| One lobby: the robot, the mode, Play | `PhoneLobby.tsx` |
| Choosing a mode never starts it; Play starts the last one picked, Solo practice at first | `playModes.ts`, `PhoneModes.tsx` |
| A mode that is off says why | `off` in `playModes.ts` |
| A search shows on the lobby, and solo stays playable meanwhile | `QueueBar.tsx`, `queueKeeper.ts` |
| Every page is sideways, but Wrapped (upright) and the pages a browser or an email opens (either way) | `turnFor` in `device.ts` |
| Back on a phone page is always Home | `phoneBack` in `App.tsx` |
| Setup and the tutorial can be skipped | `PhoneSetup.tsx` |
| Touch buttons can be moved without dragging, resized, hidden and reset | `MobileLayoutEditor.tsx` |

Sideways-only goes against WCAG 1.3.4 and a Game Accessibility Guidelines suggestion
[O](https://gameaccessibilityguidelines.com/full-list/). It is the owner's ruling, because the field needs the width.

## Touch

1. **Size.** Aim for 44 × 44 CSS px. WCAG 2.2 sets a 24 px minimum (AA) and 44 px at the enhanced
   level [O](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html). Android suggests 48 dp with 8 dp between targets [O](https://support.google.com/accessibility/android/answer/7101858).
2. **Match controls.** 82 px for the main buttons and 64 px for the rest, before the player's own size [D].
3. **Detect the pointer, not the width,** for target sizes: `(pointer: coarse)`. A phone's own pages are picked by
   `usePhonePages()`, never a width [D].
4. **Dragging.** Give every drag another way, unless dragging is essential [O, WCAG 2.5.7](https://www.w3.org/WAI/WCAG22/Understanding/dragging-movements.html).
5. **Stability.** A control never appears, disappears or moves during a match.

## Checklist for a mobile UI change

- [ ] Tested sideways at 844 × 390, 667 × 375, 568 × 320 and 1180 × 820, in light and dark
- [ ] Turning the phone upright shows the turn screen and loses nothing
- [ ] Works with touch alone: no hover, keyboard or drag-only step
- [ ] Nothing sits under a notch or the home indicator, with the phone turned each way
- [ ] One primary action per screen
- [ ] Loading, empty, error and disabled states are designed
- [ ] `npm run uiaudit`, `npm run contrast` and `npm run shiftaudit` pass

## Still open

Found by reading the code [D], not by testing on a phone. None of these is decided.

1. **Back leaves a match without asking.** `onPop` in `App.tsx` swaps the screen and the session is left. In an online match
   the seat is held for a while and Home offers Rejoin; a solo record run is lost.
2. **The phone's own Back does not close a sheet or a dialog.** It changes the page under it. (The popups with an
   address of their own, such as Ranked and Browse rooms, do close.)
3. **Nothing measures the first session.** `src/analytics.ts` has no event for the save screen, setup, the
   tutorial or a first match, so nobody can say where new players leave. Counts only, never an id.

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

Game Accessibility Guidelines list remappable controls as basic [O](https://gameaccessibilityguidelines.com/basic/), and settings saved to profiles as advanced [O](https://gameaccessibilityguidelines.com/full-list/).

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
| Several cues for urgency | Clash Royale | Noticed without reading | The screen blinks with a red outline as time runs out [T, 2020](https://www.therookies.co/blog/game-design-ux-best-practices-detailed-breakdown-of-clash-royale/) |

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
- **Blocked sources.** Sportskeeda and GamePur refused access. Apple's Human
  Interface Guidelines did not load, so they are not cited.
- **No retention benchmark.** Secondary summaries disagreed, so none is used.

## Sources

- Supercell: [Clash of Clans UI revamp](https://supercell.com/en/games/clashofclans/blog/news/weve-revamped-the-clash-of-clans-user-interface/), [Brawl Stars, November 2026](https://supercell.com/en/games/brawlstars/blog/game-updates/release-notes-november-2026/)
- Apple: [Onboarding for Games](https://developer.apple.com/app-store/onboarding-for-games/)
- W3C: [Target Size](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html), [Dragging Movements](https://www.w3.org/WAI/WCAG22/Understanding/dragging-movements.html)
- Google: [Android touch targets](https://support.google.com/accessibility/android/answer/7101858)
- Game Accessibility Guidelines: [basic](https://gameaccessibilityguidelines.com/basic/), [full list](https://gameaccessibilityguidelines.com/full-list/)
- Clash Royale: [The Rookies, 2020](https://www.therookies.co/blog/game-design-ux-best-practices-detailed-breakdown-of-clash-royale/)
- Brawl Stars: [Pratt design critique, 2025](https://ixd.prattsi.org/2025/02/design-critique-brawl-stars/), [Samurai Gamers menu guide, 2019](https://samurai-gamers.com/brawl-stars/main-menu-guide/)
- Genshin Impact: [HoYoLAB player guide](https://www.hoyolab.com/article/32385951), [Alphr, 2021](https://www.alphr.com/genshin-impact-how-to-open-settings/)
- [S] pages, not opened: [Brawl Stars controls](https://game8.co/games/Brawl-Stars/archives/316910), [Brawl Stars Events button, 2025](https://sportskeeda.com/mobile-games/brawl-stars-uno-challenge-schedule-play), [Star Rail auto-battle](https://www.gamepur.com/guides/honkai-star-rail-how-to-turn-on-auto-battle)
<!-- governs: src/ads/**, server/kofi.ts, src/legalText.ts, src/analytics.ts, src/analyticsPref.ts, src/pageviews.ts, src/pathScrub.ts, src/ga.ts, src/storageKeys.ts, server/analytics.ts, server/analyticsImport.ts, site/**, scripts/sitegen.mjs, scripts/siteroutes.mjs, scripts/sitePlugin.mjs, scripts/siteroutecheck.mjs, scripts/siteaudit.mjs, vercel.json, public/robots.txt -->
# Monetization — ads and the supporter tier

Perks are cosmetic or convenience ONLY — never anything affecting how a robot drives or scores.

*Split out of `CLAUDE.md` on 2026-09-16, **verbatim** — CLAUDE.md is loaded into every
session and this is not needed by most of them. The `governs:` line above is read by
`scripts/docaudit.mjs` and by the editor hook, so keep it accurate when paths move.*

---

## Monetization (branch `monetization`) — ads + supporter tier

Not yet deployed. `HANDOFF.md` has the full write-up; the load-bearing rules:

- **`src/ads/adsense.ts` is the single gate.** Ads are OFF unless `VITE_ADSENSE_CLIENT`
  is set, and are suppressed unconditionally in the Electron build (AdSense forbids app
  wrappers), on touch, and for supporters. ⚠️ **The desktop shell enforces it too, not only the
  gate** (2026-11-26): the shell loads the live site, which carries the publisher tag in
  `index.html` for the web crawler, so `lockDownSession` (`electron/main.cjs`, hosts in
  `electron/permissions.cjs`) cancels the AdSense, DoubleClick, ad-services and ad-quality requests
  with `webRequest.onBeforeRequest` before any script runs. Add a new ad host there as well as to
  the gate (`docs/area/sponsor.md`, "Desktop shell: what a page may do"). `AdsProvider` FAILS CLOSED — ads stay off
  until the entitlement check settles, so a supporter never sees a flash of them.
- **Ads are NON-PERSONALIZED by default and tagged TFUAC.** DSIM simulates FTC
  (grades 7–12) and the sim is fully playable SIGNED OUT, so most impressions carry no
  age signal. `VITE_ADSENSE_PERSONALIZED=1` is a deliberate opt-in. TFCD (COPPA) stays
  off: the terms set 13+, so asserting child-directed would be inaccurate, not cautious.
- **A CMP (Google Funding Choices) is REQUIRED, not optional** — without a certified CMP
  Google serves EEA/UK/CH users no ads at all. It loads with the client id; the message
  itself is authored in the AdSense dashboard. The footer "Data" (was "Privacy & cookie settings")
  link must keep existing (consent you can't withdraw isn't consent).
- **WHO NEVER SEES AN AD (owner, 2026-10-11): a supporter, an owner/admin and a CONTRIBUTOR** (`src/ads/adFree.ts`,
  one pure rule, held by `npm test`). Staff already arrive as `supporter`; the contributor is the access group, sent
  by `/api/user/entitlements` as `contributor` and NOT folded into `supporter`, because that flag also means "has the
  perks" (badge, saved starts, cosmetics) and a contributor gets none of them. Beta testers and devs are NOT exempt.
  UX only, nothing server-enforced; an older server omits the field, which reads as not a contributor.
- **IN-MATCH AD SPACES FOLLOW THE WINDOW'S SHAPE (2026-10-11).** The field is square, so it has slack on ONE axis:
  `game` (160x600 columns, `VITE_ADSENSE_SLOT_GAME`) takes a window at least 8:5 wide, and the new `gameh` (728x90, 320x50
  under 760px, `VITE_ADSENSE_SLOT_GAME_H`) takes one at most 3:5 (taller than wide) and sits BELOW the field. They never
  show together. Each carries the 150px clearance gutter (310px / 254px). The 8:5 is new: at 1280x900 the columns left
  660px of canvas for a ~900px field. The 3:5 is derived (the field needs W + ~152px of HUD bands, the banner 254px),
  so a window that cannot spare it gets NO banner rather than a smaller field. **`gameh` is the one unit allowed on a
  TABLET** (`adsConfigured('gameh')`: touch and at least 768 wide); in practice a tablet in portrait is 3:4, nowhere near
  3:5, so it appears on tall desktop windows and large foldables, and the way to give tablets one is to relax that ratio
  and accept a smaller field. **Same sign-off as `game`: compare p95 frame time with `?perf=1` before setting the slot.**
- **THE TOP STRIP'S LABEL IS BESIDE THE BOX, NOT ABOVE IT (owner, 2026-10-18).** The owner wanted the desktop strip
  smaller and kept the 728x90 slot for revenue, so the only height left to cut was the 14px label. At 760px and wider
  `BannerStrip`'s `banner` unit (`AdSlot`, `w === 728`) and the sponsor's `.ds-adframe` both take `.side-label`: the
  label is sideways text (`writing-mode: vertical-rl` + `rotate(180deg)`, reads bottom-to-top) on the box's left, so
  the frame is 728 + 14 + 4 wide and 90 tall and the strip is `calc(90px + 2 * var(--ds-s-2))` = 106px on EVERY page
  (the old Play-only `height: auto` override is gone). ⚠️ **EXCEPT PLAY ON A SHORT WINDOW** (owner, 2026-11-02, on
  an ultrawide: "honestly too big"): Play fits the window, so the strip's height comes out of the robot's, and on a
  window 820px tall or less (`COMPACT_MAX_H`) `BannerStrip fitted` takes the 320x50 frame at any width, label
  above, 72px (`AdSlot small`, keyed so a size change is a new unit). Every other page keeps the 728x90. The label text stays "Advertisement" (AdSense requires it).
  The two frames must keep identical outer dimensions so a swap moves nothing. Every other unit (`gameh`, `menu`, ...)
  and the 320x50 phone strip keep the label above. The `max-height: 519px` rule still hides the strip.
- **Three ad units, each with its own slot id**: `menu` (shell pages) and `results`
  (post-match) are SAFE; `game` (columns flanking the live field) is the risky one —
  60 Hz canvas + AdSense's 150px game-clearance rule. **Do not enable
  `VITE_ADSENSE_SLOT_GAME` without first comparing p95 frame time via `?perf=1`**
  (`GameController.getFrameStats`).
- **`/ads.txt` is GENERATED** from `VITE_ADSENSE_CLIENT` in `vite.config.ts` — never
  commit one, it would drift.
- **Supporter tier is Ko-fi.** `server/kofi.ts` is a PURE policy module (no DB, no
  import-time env) deciding what a payment buys: a subscription payment is always
  exactly 1 month; a one-off buys `floor(amount/price)` months, capped; a foreign
  currency buys nothing. Months are priced ONCE at webhook time and stored on the row.
- **`profiles.kofi_email` is what makes a membership RENEW.** The first manual claim
  links the payer address; every later webhook from it grants automatically. The UNIQUE
  index is also the only thing stopping one subscription covering many accounts.
- **Every write to `supporter_until` logs a `supporter_grants` audit row** (source =
  kofi/admin/revoke). Two actors can move that column; "why does this account have a
  membership?" has to stay answerable.
- **Perks are cosmetic/convenience ONLY** — never anything affecting how a robot drives
  or scores. That is a product rule AND a statement in the terms. All four advertised
  perks are BUILT (badge, ads-off, 6 saved starts, and — since the cosmetics registry,
  `src/cosmetics.ts` — the six premium chassis colours, every accent, the four patterned
  decals, the bold plate, and since 2026-11-04 the four alternative plate-number fonts); **do
  not list a perk on the Donate page before it exists.**
- **PLATE FONTS: THE DEFAULT IS FREE, THE OTHER FOUR ARE THE SUPPORTER'S** (`plateFont`, the fifth
  cosmetic axis; faces and layout in `src/plateFonts.ts`, the tier call explained at `SUPPORTER` in
  `src/cosmetics.ts`). Every face prints the number at R403's height and margin, so a paid font
  buys a look, never a more readable sign, and the free default is itself the heavier sport face
  the owner asked for. It rides `RobotSpec` like the other axes (roster and replays, never a
  snapshot) and is stripped at the server's ingress like them, so it needs a game-server deploy:
  until then the live server's `coerceSpec` drops the field and other players see the default.
- **The saved-start PERSIST cap is the SUPPORTER ceiling**
  (`MAX_SAVED_STARTS_SUPPORTER`), in `coerceSettings` AND `saveStart`. Only the editor's
  Save button applies the free cap. Sanitizing to the free cap would DELETE a supporter's
  poses before the entitlement resolved, and on every lapse.
- **The chassis colour is an ALLOWLIST key** (`CHASSIS_COLORS`), never a free colour
  string on the wire, and it recolours only the FILL — alliance identity is the OUTLINE.
- **`LobbyPlayer.supporter` is SERVER-AUTHORED** (set at join). `sanitizePlayer` is an
  allowlist and `PlayerPatch` is a `Pick`, so a client cannot self-declare a paid badge.
- **`LEGAL_VERSION` is DERIVED from `LEGAL_UPDATED`** (`legalVersionOf`), not written beside it:
  two hand-kept spellings of one date is how the version everybody re-accepts ends up disagreeing
  with the date on the page they are accepting. ⚠️ **Moving `LEGAL_UPDATED` prompts EVERY
  signed-in account to accept again, once** (`termsGateState`, `src/ui/TermsGate.tsx`) — that is
  the point of it, so move it for a material change and not for a typo. It is a CLIENT change AND
  a SERVER change (the accept route records the server’s own constant), so deploy both.
- ⚠️ **`LEGAL_OPERATOR`/`LEGAL_JURISDICTION` in `src/legalText.ts` are PLACEHOLDERS.**
  Until filled, the Terms page shows a visible warning to every visitor. Fill them
  before taking a payment; do not guess them from a timezone or an email domain.
- **FIRST-PARTY ANALYTICS — the admin console's Analytics tab.** DSIM measures itself now
  (`server/analytics.ts`, migration `0042`, `src/pageviews.ts`, `src/ui/AdminAnalytics.tsx`),
  and since September 2026 ONLY itself: the host's analytics script was dropped once the tab
  covered everything it showed. The first reason to build it was the thing a third party structurally
  cannot do is put traffic beside the PRODUCT tables — matches per game × mode × physics,
  signups, D1/D7/D30 retention, the ranked distribution, replay storage, moderation load,
  Ko-fi conversions. Every one of those is a query over tables that already existed; the
  feature added no column to any of them.
  - **COLLECTED, per page view**: the scrubbed path, the game, the referrer's HOST, the three
    UTM parameters, a two-letter country, device/OS/browser family, a screen BUCKET
    (`sm`/`md`/`lg`/`xl`), the primary language subtag, `web`/`electron`, the release channel
    and the build id. Named events land beside them with at most four bounded properties.
  - ⚠️ **NEVER COLLECTED, and this is a SCHEMA guarantee rather than a discipline**: no IP
    address, no full user agent, no account id, no exact viewport, no click or input. `dbtest`
    asserts against `information_schema` that no `analytics_*` table has such a column, because
    a column somebody adds later for a good reason is exactly how this would be lost.
  - **THE VISITOR KEY IS `sha256(daily salt || ip || ua || site)` truncated to 16 hex**, and
    the salt is DESTROYED at two days (`analytics_salt`). That deletion is the guarantee: past
    it, nobody can recompute yesterday's hash from an address. The consequence is stated on the
    dashboard and in the policy rather than hidden — **a visitor count over a range is a SUM OF
    DAILY UNIQUES**, and the same person on two days is two visitors. Sessions are DERIVED in
    SQL from a 30-minute gap; there is no session identifier to store.
  - **COUNTRY** comes from `fly-client-country` (or `cf-ipcountry` / `x-vercel-ip-country`)
    when the edge sets one, else from the browser's coarse IANA timezone mapped by a table in
    `server/analytics.ts`. The timezone string is used for that line and discarded. **Never a
    third-party geo-IP service.**
  - **SCRUBBING HAPPENS ON THE CLIENT**, in `normalizePath`: the query string goes
    unconditionally (`?token=` is how a password reset arrives) and `/replay/<id>`,
    `/profile/<name>` and room codes become placeholders, so an id never leaves the browser.
    `npm test` exercises the scrubbers headlessly, which is why `src/pageviews.ts` reads
    `import.meta.env` through a guard and reaches `net/env` by dynamic import.
  - **RETENTION**: raw rows 30 days, `analytics_hourly` 35 days, `analytics_daily` kept,
    `analytics_concurrency` 120 days, the salt 2 days. The rollup and the sweep run on a
    five-minute interval, each pass ONE transaction under `pg_try_advisory_xact_lock`, so exactly
    one Fly machine does the work — and the interval is **started by the first beacon**, never at
    boot, because Neon bills the wall-clock time the compute is awake and an unconditional timer
    costs the month. ⚠️ **Never a session lock here:** `DATABASE_URL` is Neon's transaction-mode
    pooler, where the unlock can land on another backend and leak the lock, after which every
    machine skips the job silently (2026-09-27; key `ANL2`, not the leaked-by-old-builds `ANLY`).
    The daily half (day rollup + sweep) runs under a savepoint, so its failure keeps the hourly rows.
  - **GATES**: `VITE_ANALYTICS=1` **and** a configured cloud game server, plus
    `analyticsAllowed()` (the in-app switch). Browser `doNotTrack`/GPC do NOT gate it (owner,
    2026-09-25: count all traffic; no identifier, first-party only). A self-hosted, LAN or offline build sends
    nothing. The ingest route needs `DATABASE_URL` on the Fly side and nothing else.
  - **The dashboard is a LAZY chunk** and is gated on `isStaffUser` — `profiles.role`, the
    projection of `ADMIN_USER_IDS`, not a second env read. A range inside the raw window is
    exact and cross-filterable; one reaching further back is served from the daily rollups and
    the panel SAYS so rather than silently degrading. Events and their properties are rolled
    up too (`dim = 'event'` / `'evprop'`, val `name|key|value`), so a month-old sponsor report
    still breaks down by placement. The **Sponsor report** panel lays out `docs/sponsor.md`'s
    lines, and its **Monthly report** control downloads the month's PDF (`docs/sponsor.md`).
  - ⚠️ **THE TAB IS UTC, ALL OF IT** (owner, 2026-11-01: "sometimes it records stuff in the future
    in my time"). The server buckets UTC days and hours, `analytics_daily` and the imported history
    are UTC days, so a local day cannot be drawn past the raw window. Ranges, the date pickers,
    Last month, chart labels and the readout are UTC (`src/ui/adminAnalyticsTime.ts`) and the page
    says so under the toolbar. Before, ranges were picked on the operator's LOCAL calendar while
    days were labelled in UTC, so an evening in New York showed tomorrow's date. Presets are aligned:
    "7 days" is today plus six UTC days from midnight, "24 hours" the current hour plus 23, and they
    are recomputed at every load, so Refresh moves a rolling range forward. A day in the product
    report is formatted in SQL (`to_char`), never handed back as a `date` the driver turns into the
    server's local midnight.
  - ⚠️ **THE DASHBOARD GETS `READ_SLOTS` (3) OF THE POOL'S 5 CONNECTIONS** (`rq`/`runRead` in
    `server/analytics.ts`). One load is ~23 queries; three quick range clicks used to queue ~70 on
    the shared pool, pg failed the ones waiting past 10 s, and the tab drew nothing (owner,
    2026-11-01). Each read runs under the request's AbortSignal: a newer request for the same
    account + endpoint + `lane` (a per-page id the client sends) or a closed connection drops its
    queued queries, and the route answers 409. The client settles clicks for 150 ms, aborts the
    older fetch, keeps two minutes of answers so switching back is instant, and draws the traffic
    and product halves on their own. Measured on `npm run adminharness` with
    `HARNESS_DB_MS=800` (production's pool shape): ten quick clicks went from 500s and 32 s to no
    errors and 9.6 s. Only dashboard reads are gated; the ingest and the rollup job are not.
  - **CHARTS DRAW EVERY BUCKET.** The server returns only buckets with rows; the client fills the
    rest with zeros (`fillSeries`, `daysOf`), or a quiet night closed up and the columns skipped
    days. The bucket still filling (today, this hour) is a faded dashed tail with no area under it.
    A breakdown row's share is of `BreakdownRow.total`, the whole dimension, not the twelve rows
    shown. Concurrency is ONE series, `concurrencyTotal`: regions summed at the same sample, then
    the day's max (stacking each region's own peak added people online at different hours). The
    ranked chart is one column per 100 points with games stacked and empty buckets kept. Retention
    prints a dash for a cohort younger than D1/D7/D30. A filtered range whose previous period is
    past the raw window shows no change rather than comparing against unfiltered rollups. A
    rollup-tier range includes the day holding its end (`AGG_TO`), so a range ending now has today.
  - **VERCEL HISTORY IS FOLDED IN, ONE SOURCE PER DAY.** `analytics_imported` (0053) holds Vercel
    Web Analytics' daily aggregates from before it was removed, loaded by
    `scripts/vercel-analytics-export.mjs` + `scripts/import-vercel-analytics.ts` (dry run unless
    `--write`; replaces the file's days, so re-runs are safe; a preview export is stored as
    `vercel-preview`). Paths go through `normalizePath` on import. The READ decides, in
    `server/analytics.ts` (`importContext`, `importWindow`, `importMode`):
    - **The boundary is derived from the data.** `ownFirst` = the earliest day our own tables
      hold traffic on the import's channel (`vercel` = `stable`, `vercel-preview` = `alpha`). That
      day is partial (the pipeline was switched on during it), so if the import holds it too, ours
      starts the day after (`ownFrom`); if not, ours starts on it. Days before `ownFrom` are
      read from the import, days from it on from ours. **Imported rows on or after `ownFrom` are
      never read** — never a sum on the overlap. Loading overlapping days is harmless.
    - **Folded into** the tiles (views, visitors), the chart, every breakdown the import has
      (pages, referrers, countries, devices, OS, browsers, UTM if present; its "Others" row shows
      as "Other"), the channel and surface panels (imported rows count as `stable`/`alpha` +
      `web`), events and their properties, and so the sponsor report. Top N is taken AFTER the
      sum. Visitors are a sum of daily uniques on both sides.
    - **Ours alone:** sessions, bounce rate, session length, entry pages, screen, language, build,
      online now. The page says "from Sep N" beside them when the range reaches imported days.
    - **Filters:** a game pick leaves imported days out (no game split). A channel/surface chip
      keeps them if it names what they are, else leaves them out. ONE chip on a dimension the
      import has is answered from that breakdown's row (totals, chart, that panel); two such
      chips, or a chip on screen/language/build, leave them out. Events ignore chips on both
      sides. The note under the range says which applies (`history` in the response).
    - Imported days are whole UTC days: range ends round to the nearest midnight, and an hourly
      range that reaches them is returned by day (`grain`). The chart marks the boundary.
    - `imported` stays in the response as `null` so a pre-change admin page does not break.
  - **`LEGAL_UPDATED` moved to November 26, 2026** (merge audit; `LEGAL_VERSION` is now `2026-11-26`)
    for imported robots in rooms: the privacy section "Imported robots in rooms" (everyone in the room
    and any watcher sees the robot's outline and measurements; its top picture and, in BIOBUZZ, a lighter
    copy of its model go only if its owner turns sharing on, are held in the game server's memory while
    the room lasts and are never written to a database or a replay; a Public room's watchers get the
    picture only and only signed-in players' looks are shown; turning sharing off stops it, though
    someone who already received it keeps it until they leave), the Replays bullet (a replay of a room
    match with an imported robot holds its measurements, never its model or pictures), the storage
    registry's `ROBOT_LIBRARY_DB` row (measurements travel with the settings and reach the room and its
    saved replay) and the new `IMPORT_SHARE_KEY` row, and the terms' "Imported robots." paragraph. **EVERY
    signed-in account accepts the terms once more**, and it is a CLIENT and a SERVER change (the accept
    route records the server's own constant), so both deploy. It ships with the merge and not with the
    importer's opening, so production accounts accept once and not twice. Earlier: **October 10, 2026** (owner) for Public rooms: a signed-in host's in-room name, the game, the seats and the room code are listed in Browse rooms while the room is still a lobby. Earlier: **September 25, 2026** (owner) for first-party analytics, the host's
    count removed and browser DNT/GPC no longer gating it: every signed-in account accepts once.
- Analytics events (`src/analytics.ts`, `VITE_ANALYTICS=1`, cookieless, one sink: our own).
  **Rule: no identifiers in any event payload** — counts and enums only.
  It has an **OFF SWITCH**, `src/analyticsPref.ts`, read by `trackEvent` on EVERY call
  (not cached: it is an opt-OUT, so a second tab turning it off must stop a session already
  running). DEFAULT ON, and storage that THROWS answers on — failing closed would mute every
  locked-down browser and bias the numbers the sponsor report is read off. It lives in its own
  leaf module because `analytics.ts` reads `import.meta.env` at module scope and therefore
  cannot be imported from `scripts/smoke.ts` at all.

---

## Privacy: the storage registry, "Your data", and the export

Built on branch `feat/privacy-cookies` for roadmap item 8.

- ⚠️ **`src/storageKeys.ts` IS THE ONLY PLACE A `decodesim.` KEY MAY BE WRITTEN DOWN**, and
  `npm test` enforces exactly that: no such literal anywhere in `src/` outside that file
  (comments stripped), every storage call site naming its key by identifier or a documented
  `…Key(id)` accessor, every file touching storage importing from the registry, and no dead
  entries. It exists because `PRIVACY_MD` used to enumerate the keys in prose and had drifted
  to FOUR names that did not exist plus SEVEN keys missing — undetectable by reading, because
  the list and the code were different files.
- **`PRIVACY_MD` NAMES NO KEY, and must not start again.** It describes the three categories
  (`necessary` / `preference` / `analytics`) and points at the live table, which
  `src/ui/YourData.tsx` renders off `STORAGE_KEYS`. The `analytics` group is printed EMPTY
  on purpose: "none" is the most reassuring line on the page and it stays true by construction.
- **ONE LITERAL LIVES OUTSIDE THE REGISTRY**: `index.html`'s blocking theme stamp, which runs
  before any module loads. A smoke check pins it to `THEME_KEY`.
- ⚠️ **THE FOOTER CONSENT LINK MUST NEVER DELETE ITSELF.** `ConsentLink` used to `return null`
  once `showConsentSettings()` answered false — the NORMAL case outside the EEA/UK/CH — so the
  one control the privacy policy names by name vanished for most of the world. It now falls back
  to `/privacy#your-data`, where the row says why no dialog opened. A smoke check greps for the
  early return coming back.
- **`GET /api/user/export`** (`exportAccount` in `server/db/repo.ts`, written NEXT TO
  `deleteAccount` so a table added to one list and not the other is one screenful apart).
  Rate-limited to **one per minute per account** — seventeen queries on compute that bills by
  the minute. **Only rows keyed to the caller**, plus a match's own facts: the other players in
  a versus match are absent entirely, and `dbtest` asserts that against the SERIALIZED
  document, because the leak to fear is a join somebody adds later for a good reason. Replay
  BODIES are out (ids and metadata only); no email address is selected at all. A missing profile
  row is a **404**, which is what a just-deleted account gets.
- ⚠️ **AN OLD SERVER ANSWERS `/api/user/export` WITH A 200.** That path also matches the older
  build's `/api/user/<id>` profile route, which cheerfully reports a profile for the user id
  `"export"`. One Fly app serves every client version, so `fetchMyExport` guards on the
  payload (`format`), not on the status — handing that object to somebody as their personal
  data would be the worst failure this route has available to it.
- **`DeleteAccount` is ONE component rendered in two places** (Profile and "Your data"). The
  typed confirmation and the paragraph about what SURVIVES a deletion are the load-bearing
  parts; two copies of that copy would drift. The full list, with how long each thing is kept, is the
  policy's "What stays after you delete your account"; `deleteAccount` is what both describe.

---

---

## Static content pages (`site/pages`), real 404s, the route rewrites

AdSense refused the site as "low value content" because every URL answered the same menu page. The
fix is real HTML: guides, an FAQ, About and a patch-note archive, generated at build time. No
framework, no client bundle (`npm run bundleaudit` must not move).

- **Source**: one file per page, `site/pages/<path>.html` (`/guides/driving` is
  `site/pages/guides/driving.html`): a front-matter comment (`title` max 55, `description` 120 to
  155, `nav` max 28, `order`, `schema` article|faq|about, `updated`) and a body from a closed element
  list (h1 first and once, `p`, `p.lede`, `h2[id]`, `h3`, lists, `dl`, `table`, `a`, `strong`, `em`, `kbd`,
  `code`, `aside.note`). `scripts/sitegen.mjs` `buildSite()` is pure and **throws on a violation**
  (missing key, length, a disallowed element or attribute, a second h1, an internal link that resolves
  to nothing). `/guides` (the hub), `/patch-notes`, `404.html` and `sitemap.xml` are generated, not
  written. Voice and truth rules for the writers are in `scratch/site/BRIEF-common.md`.
- **Look**: the app's own. `TOKENS` in `sitegen.mjs` copies `shell.css`'s values and the page CSS
  restates the app's bar, buttons, panels and table; both fonts are served from `/fonts/`.
  `siteaudit` fails when a token drifts from `shell.css` or a font is not emitted.
- **Plugin**: `scripts/sitePlugin.mjs`, in `vite.config.ts`. Build emits `<path>/index.html` per page and
  fails ONLY for a page validation error or a route disagreement, never for announcements data (rows of
  the wrong shape are dropped, any error building `/patch-notes` gives the failed-fetch page). `vite
  dev` answers only /guides, /faq, /about, /patch-notes and /sitemap.xml (every other request is passed
  on untouched), builds once and rebuilds when a file under `site/pages` changes, and fetches
  announcements only when /patch-notes is first requested. `vite preview` mirrors vercel.json over `dist`.
  `ELECTRON=1` emits nothing (the shell loads the live site; page links cannot resolve under `file://`).
  `public/sitemap.xml` is GONE: the sitemap is generated, the app's own 12 URLs live in
  `scripts/siteroutes.mjs` `APP_SITEMAP`. Styles are inline in each page (tokens copied from
  `src/ui/shell.css`; the audit checks their contrast), so there is no fingerprinted asset to chase.
- ⚠️ **`/patch-notes` is built from the same rows the app's Changes screen reads**
  (`GET /api/announcements`, which are DATABASE rows, not files), fetched AT BUILD TIME with an
  8 s timeout from the host the app itself polls (`gameServerHttpUrl()`: the first of
  `VITE_GAME_SERVERS`/`VITE_GAME_SERVER_URL` through its primary router, `PRIMARY_HOSTS` in
  `src/net/primaryHost.ts`, so no satellite is woken; stable builds with neither fall back to the
  production host). So it is as fresh as the last deploy; publish a note, then deploy (or redeploy) to
  list it. A failed fetch does not fail the build: the page is built empty, `noindex`, and left out of the
  sitemap, so an outage cannot publish an empty page to search.
- ⚠️ **THE CATCH-ALL REWRITE IS GONE, so the rewrite list in `vercel.json` is load-bearing.** Vercel
  resolves the filesystem (files, functions) first, then rewrites, then serves `404.html` with a 404
  for anything left (and never serves it while a rewrite matches every request). `vercel.json` keeps
  `/download/:asset` and adds two rewrites to `/index.html`: `/<game>` plus everything under it (one
  alternation built from `GAME_IDS`) and the legacy unprefixed first segments `parseScreen` still
  resolves (`LEGACY_SEGMENTS` in `scripts/siteroutes.mjs`; the password-reset and verify emails are
  among them, and `play`, which the router emitted before game prefixes existed). Each rule takes the
  segment or the segment plus `/...`, never characters glued on: `/landing`, `/admin.php` and
  `/downloads` are 404s, and a future page whose slug starts with a legacy word is not swallowed (a
  word the router accepts as its own, like `records`, is its own entry). Unknown top-level paths 404. **A new game id, or a new unprefixed route in
  `parseScreen`, must be added here or its links 404 in production**; there is no preview deployment
  of a branch (`ignoreCommand` builds only main and alpha), so the route checks are the safety
  net, and they run IN EVERY WEB BUILD: `scripts/siteroutecheck.mjs` (also `npm run siteaudit`) reads
  `GAME_IDS`, `parseScreen` and `screenSuffix` from source and `sitePlugin.mjs` fails `npm run build`,
  naming the route, if a path the app emits is not caught, a content page is, a junk path is, or
  `vercel.json` differs from `computeRewrites()`. The reader understands `startsWith('/x')`, double
  quotes, template strings, `=== '/x'` and `^/x` regexes, and FAILS (never passes silently) on
  `split`, `includes`, `new RegExp` and the like or when `parseScreen` cannot be found: write route
  tests in the understood forms, or teach the reader. Do not turn on `cleanUrls` or `trailingSlash` (the audit refuses it).
  Ship to alpha first and run the curl list in `scratch/site/notes-E.md` before main.
- **Alpha**: every non-stable build (`VITE_APP_CHANNEL`) stamps `noindex, nofollow` on `index.html`
  and every page; canonicals stay on `https://www.playdsim.com`. `robots.txt` stays crawlable on
  purpose: a `Disallow: /` would stop a crawler ever reading the noindex.
- **Links in**: the app footer (`SitePageLink` in `AppShell.tsx`) and `#seo-home` link Guides, FAQ and
  About as plain anchors with `target="_blank"`. Not router links: a same-window navigation would
  drop a live match, leave the Discord Activity frame, and in the desktop shell load a chrome-less page
  with no way back (`electron/main.cjs` hands only new-window requests to the browser, and filters
  `will-navigate` for `mailto:` alone).
- **Titles**: `<title>`, `og:title` and `twitter:title` are the page's own title plus ` · DSIM`, the suffix
  added only when the title does not already say DSIM. The 404 page has no canonical and no `og:url`.
- **The FIRST sentence** in every page footer (`FIRST_DISCLAIMER_HTML`) is the wording of FIRST's
  trademark policy (rev. 2025-04-19, "What disclaimers do I have to use"). The audit pins it. No ads
  code. These pages carry no analytics of their own except the Google Analytics snippet below, which exists
  only in a stable build that sets `VITE_GA_ID`.

## Google Analytics (production website only)

An advertising partner accepts visit counts only from Google Analytics, so GA4 is on the PRODUCTION
WEBSITE and nowhere else. It counts visits; it is never used for advertising, and most visitors are
teenagers.

- **The gate** is `gaAllowed` in `src/ga.ts`; the app and the static pages both apply it. GA loads only
  when ALL hold: the build has `VITE_GA_ID` matching `^G-[A-Z0-9]{6,12}$`; the build's first-party flag
  `VITE_ANALYTICS=1` is on (the flag the Your data switch reads, so the switch is never greyed out while
  GA runs); the host is `www.playdsim.com` or `playdsim.com` (from `SITE_URL`); not the desktop app or
  `file:`; the Your data switch (`analyticsAllowed`) is on; `navigator.globalPrivacyControl` is not true.
  Otherwise nothing of Google's is requested and nothing is defined on `window`. The desktop shell also
  cancels the Google hosts (`electron/permissions.cjs`).
- **Env**: `VITE_GA_ID`, set ONLY in Vercel's Production environment, next to `VITE_ANALYTICS=1`. Alpha and
  every other build leave it unset and the generated HTML is byte-identical to before. A non-stable channel
  never gets the snippet, and neither does a build without `VITE_ANALYTICS=1`.
- **What this code sends**: `page_view` is the only event THIS CODE sends, no user id, no custom events
  (GA4's own Enhanced measurement events, see the dashboard setting below, are separate).
  Consent Mode: ad storage, ad user data and ad personalisation are denied everywhere; analytics storage is
  denied in the EEA, GB, CH and the EU outermost regions (`GA_DENY_REGIONS`, no banner) and granted elsewhere.
  Google signals and ad personalisation signals are off. `page_location` is the origin plus `gaPathOf`
  (`normalizePath`, then only fixed router words survive, so a typed competition slug is `:slug` and an
  unknown word is `:x`); `page_title` is `DSIM` plus that path; `page_referrer` is always set (an origin,
  this site's root, or empty).
- **The switch**: turning measurement off sets `ga-disable-<id>` at once and deletes the `_ga` and `_ga_*`
  cookies (`gaSync`).
- **Static pages** (`/about`, `/faq`, `/guides/*`, `/guides`, `/patch-notes`; not `404.html`) get an inline
  snippet from `gaSnippet` in `scripts/sitegen.mjs`, with the same gate read at run time (hostname, desktop
  shell, `file:`, `globalPrivacyControl`, the `decodesim.analytics` key). `siteaudit` runs it against stubs.
- **Owner dashboard setting**: in the GA4 web stream, Enhanced measurement may be ON, with two sub-options
  OFF: "Page changes based on browser history events" and "Form interactions". Measured 2026-11-28: with
  history events on, GA4 itself sent a `page_view` on every history change carrying the RAW address (a
  profile name, a reset token) and the raw previous address as referrer. Scroll, outbound-click and
  download events are sent by GA4 itself and carry the scrubbed `page_location`. Before any release that
  turns GA on, run `scratch/site/verify/ga-drive2.cjs` on a stable build with the real id; its scenario A
  must show no address containing a name or a token.
- **Privacy text** (`src/legalText.ts`) says this by place, with no build flag. Changing `LEGAL_UPDATED`
  moves `LEGAL_VERSION`, which the game server records on acceptance. DEPLOY ORDER for any change of the
  legal date: game server first, then the website; a tab opened before the deploy needs a reload. The client
  accepts a recorded version at or after its own (`termsGateState`), so an older client does not loop.
  Every signed-in account is asked to accept the terms once.

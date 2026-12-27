import { createContext, useContext, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { showConsentSettings } from '../ads/adsense';
import { APP_NAME, seasonFor } from '../seasons';
import { SITE_URL } from '../seo';
import { SUPPORT_ENABLED } from '../net/env';
import { inDiscordActivity } from '../net/discordActivity';
import { useLanEnabled } from './useLanEnabled';
import type { GameId } from '../games/types';
import { MenuAd } from './AdSlot';
import { PhoneTabs } from './PhoneTabs';
import { FriendsPanel } from './FriendsPanel';
import { FriendToasts } from './friendsContext';
import { Logo } from './Logo';
import type { Crumb, CrumbTarget } from './crumbs';
import { BannerStrip } from './BannerStrip';
import { usePhoneSideways } from './device';
import { SponsorFooterMark } from './Sponsor';
import { usePresence } from './usePresence';
import { MaintenanceBanner } from './MaintenanceBanner';
import { LanBanner } from './LanBanner';
import { PresenceProvider, QueueCounts } from './QueueCounts';
import { RAIL_ITEMS } from './NavRail';
import { bootDone, fadeIn } from './screenFade';
import { AppBoundary } from './AppBoundary';
import { useStageWatch } from './shellWatch';
import { useRouteScroll } from './pageScroll';
import type { Presence, RoomInvite } from '../net/api';

export type ShellNav = 'home' | 'play' | 'configure' | 'records' | 'profile' | 'admin';

/**
 * THE SECTIONS IN THE BAR (2026-11-01). The owner had called production's navigation "1000% easier and
 * more intuitive", and a user-perspective audit ranked "no nav outside Home" among the top causes:
 * every move between sections went through the mark, Home and a one-second camera fly. Production's
 * answer is a 214px left rail; here it would cover Play's stage and stand beside Home's own column,
 * so the three sections sit in the bar instead, right-aligned before the cluster, on every screen but
 * Home (whose keycaps ARE this menu). Profile stays the avatar's menu. Nothing left of them depends
 * on the screen, so the mark and the season still never move (the 2026-10-11 rule).
 */
const BAR_NAV = RAIL_ITEMS.filter((it) => it.id !== 'profile');

/** ambient "who's around" chip in the top bar: a live-green dot + the online /
 * signed-in tally. Renders nothing until presence lands (server unconfigured /
 * asleep / first poll pending) — `.ds-bar-live` holds the space so the bar does
 * not re-flow when it does. */
function PresenceChip({ p }: { p: Presence }) {
  return (
    <span className="ds-presence">
      <span className="ds-presence-dot" />
      <b>{p.online}</b> online
      {p.signedIn > 0 && <span className="ds-presence-sub">· {p.signedIn} signed in</span>}
    </span>
  );
}

/**
 * App chrome for the routed content screens. There is no persistent navigation: the home menu
 * is the only hub, so every other screen carries a Back button and its own title in the top bar,
 * and its own title.
 *
 * Full-screen surfaces (the game, lobby, record run, ranked, replay) render
 * outside this shell entirely and own their own back/Esc semantics.
 */
export function AppShell({
  onNav,
  right,
  children,
  showAdmin,
  home = false,
  wide = false,
  stage,
  crumbs,
  onCrumb,
  onDownload,
  onContributors,
  onPrivacy,
  onTerms,
  onDonate,
  onChangelog,
  signedIn,
  onOpenProfile,
  onJoinInvite,
  onSpectate,
  myUserId,
  game,
  page,
  scrollPage,
  popup,
  tabs,
  decor,
}: {
  onNav: (n: ShellNav) => void;
  /** A PHONE'S MENU PAGE: the page's own top row and the bottom bar on this section, in place of the app
   *  bar, the footer, the ad strip and the friends column (`PhoneConfigure.tsx`) */
  tabs?: ShellNav;
  right?: ReactNode;
  children: ReactNode;
  /** show the Admin entry (only the signed-in admin account) */
  showAdmin?: boolean;
  /** a screen that uses the whole width and height under the bar (Solo setup) instead of a column */
  wide?: boolean;
  /** home has no Back, no title and no friends panel, and its menu is the navigation */
  home?: boolean;
  /**
   * THE MENU STAGE is behind this screen (`MenuStage.tsx`): the shell goes transparent over it. On
   * `home` the bar keeps only its right-hand cluster (no mark, no season, no fill); on `setup` (Play)
   * the bar's fill slides down while the camera flies, and there is no footer and no friends panel.
   */
  stage?: 'home' | 'setup';
  /** where you are, after the season name: parents are links, the last is plain text. Empty on home. */
  crumbs: readonly Crumb[];
  /** go to a crumb */
  onCrumb: (to: CrumbTarget) => void;
  /** Download is a footer destination, not one of the four `ShellNav` tabs */
  onDownload: () => void;
  /** Contributors, likewise a footer destination (but public, unlike Download) */
  onContributors: () => void;
  /** Privacy policy — public, and a hard prerequisite for the AdSense application. `anchor` lands it
   *  at a section (`your-data`, the Data link's fallback) */
  onPrivacy: (anchor?: string) => void;
  /** Terms of use — public, paired with the privacy policy */
  onTerms: () => void;
  /** Support/donate page — Ko-fi link + the supporter-membership claim flow */
  onDonate: () => void;
  /** Changelog, likewise a footer destination (public) — replaces the old bare GitHub link */
  onChangelog: () => void;
  /** drives the friends panel: signed out it shows a sign-in prompt and never polls */
  signedIn: boolean;
  /** click-through from a friend/search row to that player's public profile */
  onOpenProfile: (username: string) => void;
  /** a friend's "Join" click on a room invite, from anywhere the panel is open */
  onJoinInvite: (invite: RoomInvite) => void;
  /** "Watch" on a friend who is mid-match — spectates their room read-only */
  onSpectate: (room: string, region?: string) => void;
  /** the signed-in account's own user id — drives the panel's "Recently played"
   * suggestions (opponents/teammates from recent matches you can friend) */
  myUserId?: string | null;
  /** the selected game — the app bar names its season, and footer links carry its URL prefix */
  game: GameId;
  /** WHICH PAGE this is (App's screen, Play under a popup): a new one fades its content in
   * (`screenFade.ts`). Not the sub-route, so a Configure section or a Records page does not. */
  page?: string;
  /** WHICH PAGE this is for where a navigation lands (`pageScroll.ts`): the screen AND the part of the
   *  route that replaces the content (a section, a tab, a profile), never a filter. A change lands the
   *  new page at its top (or its anchor), Back restores the offset it was left at. */
  scrollPage: string;
  /** the Play popup that is up (`POPUPS` in App), if any: with `page` and `scrollPage` it is what
   *  clears a failed page, since a popup changes the content and neither of those */
  popup?: string;
  /** the winter lights over Home (`Winter.tsx`): fixed, behind the bar and the page's content */
  decor?: ReactNode;
}) {
  const lanOn = useLanEnabled();
  const presence = usePresence();
  const season = seasonFor(game);
  /**
   * ⚠️ THE AUTH SLOT IS NOT RENDERED INSIDE A DISCORD ACTIVITY, because nothing behind it
   * can succeed there and the failure blames the wrong thing.
   *
   * `authEnabled` is a BUILD constant and it is true on the bundle the activity loads, so
   * App hands this slot a `ProfileMenu` — a "?" avatar, in the top bar of the FIRST screen a
   * participant sees, whose popover offers sign-in. Discord's CSP blocks the auth host, so the
   * fetch rejects with a bare `TypeError`, and the sentence that reaches the player is
   * "Couldn’t reach the sign-in service. Check your connection and try again." — advice that
   * can never work, on a page that is at that moment showing a live player count.
   *
   * Dropping it is the same ruling `compete={!inActivity}` already made for the ranked tiles
   * one call up: an account, a download and a local network are all unreachable in the embed,
   * and advertising one is a dead end. It also matches what a build WITHOUT auth renders here —
   * `ServerMenu`, which returns null in the activity anyway, since the proxy's URL mapping
   * collapses the server list to one entry and there is no region to pick (the activity pins
   * its own). So this is the no-auth bar, not a new third state.
   *
   * `inDiscordActivity()` and not `discordGroup()`: this is a question about being EMBEDDED,
   * which is host-based and cannot be lost, not about which party we are in — see the note on
   * the predicate itself, and App's `inActivity`.
   */
  const inActivity = inDiscordActivity();
  // the section you are in is the trail's root (`crumbs.ts` names them as the rail does)
  const section = BAR_NAV.find((it) => it.label === crumbs[0]?.label)?.id;
  // on the stage it is always there and Home's stage rule fades it with the rest of the bar's left
  // side; off the stage (a phone's Home page) Home simply has none
  const barNav = !!stage || !home;
  // A PHONE'S PLAY fills the screen: its own Back, no bar and no strip (`PhonePlay` in ModeSelect.tsx)
  const sideways = usePhoneSideways();
  const phonePlay = stage === 'setup' && sideways;
  // ...and so does its Home, over Play's camera: its own top row and bottom bar (`HomeMenu`)
  const phoneHome = home && stage === 'setup';
  const phonePage = phonePlay || phoneHome || !!tabs;
  // ...and the trail drops that root while the sections show it: "PLAY" twice in one bar said nothing
  // twice. Deeper crumbs stay ("RANKED", "LEADERBOARDS"); the section button is the way up.
  const trail = barNav && section ? crumbs.slice(1) : crumbs;
  // A NEW PAGE FADES IN, the bar and the footer do not. Not on a mount: the first one is under the
  // boot screen's fade, and a later one (back from a match or a replay) fades the whole shell
  // (`arrive`). Before paint, so no frame shows it at full opacity first.
  const [arrive] = useState(bootDone);
  const mainRef = useRef<HTMLElement>(null);
  const shownPage = useRef(page);
  useLayoutEffect(() => {
    if (shownPage.current === page) return;
    shownPage.current = page;
    fadeIn(mainRef.current);
  }, [page]);
  // a stage page that shows nothing of its own is brought back, or sent Home (`shellWatch.ts`)
  const appRef = useRef<HTMLDivElement>(null);
  useStageWatch(!!stage, page, appRef, () => onNav('home'));
  // where a navigation lands: the top, an anchor, or (Back) where the page was left
  useRouteScroll(appRef, mainRef, scrollPage);
  // a page that throws says so, under the bar, instead of unmounting the app (`AppBoundary`)
  const content = (
    // THE FAILURE CLEARS ON ANY PAGE CHANGE, not only a new screen: a Configure section, a Records tab
    // and a Play popup (Ranked, Room…) all REPLACE the content while `page` stays the same
    <AppBoundary resetKey={`${page ?? ''}/${scrollPage}/${popup ?? ''}`} onHome={() => onNav('home')}>
      {children}
    </AppBoundary>
  );
  return (
    // ONE poller for the whole shell — every menu that shows queue depth reads this
    // value rather than starting its own (see QueueCounts.tsx)
    <PresenceProvider value={presence} game={game}>
    <FootContext.Provider value={{ game, onDownload, onContributors, onPrivacy, onTerms, onDonate, onChangelog }}>
    {/* `is-home` is Home OFF the stage (a phone), where the footer is the "More" sheet instead */}
    <div
      ref={appRef}
      className={`${stage ? `ds-app on-stage stage-${stage}` : home ? 'ds-app is-home' : 'ds-app'}${barNav ? ' has-barnav' : ''}${phoneHome ? ' ph-home-app' : phonePlay && !popup ? ' ph-play-app' : tabs ? ' ph-menu-app' : ''}${arrive ? ' ds-arrive' : ''}`}
    >
      {decor}
      {!phonePage && (
      <header className="ds-bar">
        <button className="ds-mark" onClick={() => onNav('home')} aria-label={`${APP_NAME} home`}>
          <Logo size={24} cap />
          {APP_NAME}
        </button>
        {/* WHICH SEASON IS LOADED, on every shell screen (owner, 2026-09-22: "the UI does not show
            which game mode I am in"). The app is DSIM and the season is what is loaded, so the
            two are separate words with a separator, not one name. A link home, like the mark
            (owner, 2026-10-12); the game is still switched on the home page. */}
        <button className="ds-bar-season" onClick={() => onNav('home')}>
          <span className="sep" aria-hidden="true">·</span>
          {season.name}
        </button>
        {/* THE TRAIL, in the place the old title was. Nothing LEFT of it (the mark, the season) depends
            on the screen, so the bar never shifts when you navigate; the trail only grows to the right.
            Every crumb but the last is a link, which is also how you go back (`crumbs.ts`). */}
        {trail.length > 0 && (
          <nav className="ds-crumbs" aria-label="Breadcrumb">
            <ol>
              {trail.map((c, i) => (
                <li key={`${i}:${c.label}`}>
                  {i > 0 && (
                    <span className="sep" aria-hidden="true">
                      ›
                    </span>
                  )}
                  {c.to ? (
                    <button className="ds-crumb" onClick={() => onCrumb(c.to as CrumbTarget)}>
                      {c.label}
                    </button>
                  ) : (
                    <span className="ds-crumb here" aria-current="page">
                      {c.label}
                    </span>
                  )}
                </li>
              ))}
            </ol>
          </nav>
        )}
        {/* THE RANKED QUEUE LINE sits BEFORE the sections off Home, in the bar's free middle. It comes and
            goes with the queues and runs 80-230px, and in the cluster to their right it pushed all three
            sections sideways by that much whenever somebody queued. Home has no sections to push, so it
            keeps the line in its cluster. */}
        {!home && <QueueCounts className="bar" allGames />}
        {barNav && (
          <nav className="ds-bar-nav" aria-label="Sections">
            {BAR_NAV.map((it) => (
              <button
                key={it.id}
                className={`ds-bar-nav-btn${section === it.id ? ' on' : ''}`}
                aria-current={section === it.id ? 'page' : undefined}
                onClick={() => onNav(it.id)}
              >
                {it.label}
              </button>
            ))}
          </nav>
        )}
        <div className="ds-bar-right">
          {/* the header is on EVERY menu screen, so this is the one placement that
              makes queue depth visible everywhere rather than only where someone
              already went looking for a match. Off Home the queue line is left of the
              sections (above); the online chip stays here, and its reserved box holds it.

              BOTH of these render nothing until the presence poll lands, and the
              cluster is `margin-left: auto` — so without a reserved box the whole
              right-hand side of the bar re-flows a second after every page load.
              `.ds-bar-live` owns that reservation. `shiftaudit` forces hover and
              state classes but never an async fetch, so it cannot catch this. */}
          <span className="ds-bar-live">
            {home && <QueueCounts className="bar" allGames />}
            {presence && <PresenceChip p={presence} />}
          </span>
          {showAdmin && (
            <button className="ds-bar-link" onClick={() => onNav('admin')}>
              Admin
            </button>
          )}
          {!inActivity && right}
        </div>
      </header>
      )}
      {/* the maintenance window, on every menu screen. Fed by the presence poll
          rather than the socket so it also reaches the screens that hold no
          connection — which is exactly where somebody stands when they are about to
          start the thing we need them not to start. */}
      <MaintenanceBanner presence={presence} />
      {/* "LAN game · address · not ranked", whenever this device is pointed at a self-hosted
          server. On the SHELL screens specifically, which is where the misunderstanding
          would actually happen: somebody looking at a leaderboard and wondering why the
          match they just played is not on it. A joined room covers this shell (an opaque popup
          state, `App.tsx`) and says it its own way (`.ds-room-layout` is a 100dvh flex box — a strip above
          it would push the room off the bottom of the viewport). */}
      {lanOn && <LanBanner />}

      {stage === 'setup' ? (
        // THE PLAY PAGE OVER THE STAGE: the robot is the picture, so no page ad under it and no friends
        // panel beside it (owner, 2026-10-18); the banner strip below still runs
        <main ref={mainRef} className={phonePage ? 'ph-main' : 'ds-main ds-main-stage'}>{content}</main>
      ) : tabs ? (
        <>
          <main ref={mainRef} className="ph-menu">
            {content}
            <MenuAd />
          </main>
          <PhoneTabs on={tabs} onNav={onNav} />
        </>
      ) : !home ? (
        <div className="ds-body">
          <main ref={mainRef} className={wide ? 'ds-main wide' : 'ds-main'}>
            {content}
            {/* The SAFE ad inventory: a shell page is not a gameplay page, so
                there is no clearance rule and no frame budget to protect. It
                sits BELOW the page content, after the thing the visitor came
                for — an ad above the leaderboard would be the interstitial
                pattern AdSense's own policies discourage. */}
            <MenuAd />
          </main>
          <FriendsPanel
            signedIn={signedIn}
            onOpenProfile={onOpenProfile}
            onJoinInvite={onJoinInvite}
            onSpectate={onSpectate}
            myUserId={myUserId}
          />
        </div>
      ) : (
        // The home screen deliberately gets NO ad of any kind (no page ad, and no top strip above). It is the first thing a new
        // visitor sees and the page an AdSense reviewer lands on; it should read
        // as a product, not as inventory.
        <main ref={mainRef} className="ds-main ds-main-home">{content}</main>
      )}

      {/* on Play sideways it stands beside Back; a room or a queue over Play has its own */}
      {(phoneHome || (phonePlay && !popup)) && (
        <FriendsPanel
          signedIn={signedIn}
          onOpenProfile={onOpenProfile}
          onJoinInvite={onJoinInvite}
          onSpectate={onSpectate}
          myUserId={myUserId}
        />
      )}

      {/* floating friend-request / challenge notifications. A live match mounts its own
          (`inMatch`, App.tsx). Inside the FriendsProvider that wraps AppShell in App. */}
      <FriendToasts onOpenProfile={onOpenProfile} onJoinInvite={onJoinInvite} />

      {/* the ad strip sits at the BOTTOM, just above the footer, on every screen but HOME: the first
          thing a visitor (and an AdSense reviewer) sees should read as a product, not as inventory,
          and nothing above the page's own content is an ad. `.ds-body` takes the spare height, so on a
          short page the strip still lands at the foot of the window. */}
      {!home && !phonePage && <BannerStrip fitted={stage === 'setup'} />}

      {stage !== 'setup' && !tabs && (
        <footer className="ds-foot">
          <FootBody />
        </footer>
      )}
    </div>
    </FootContext.Provider>
    </PresenceProvider>
  );
}

/** the footer's destinations, handed down so Home's "More" sheet (`HomeMenu.tsx`) can show the SAME
 * links rather than a copy that drifts — the consent link above all must never fall out of one */
interface FootNav {
  game: GameId;
  onDownload: () => void;
  onContributors: () => void;
  onPrivacy: (anchor?: string) => void;
  onTerms: () => void;
  onDonate: () => void;
  onChangelog: () => void;
}
const FootContext = createContext<FootNav | null>(null);

/** the footer's contents: the brand run and the two link groups. Rendered in the shell's footer and
 * in a phone Home's "More" sheet, which replaces that footer there (owner, 2026-10-18). */
export function FootBody() {
  const nav = useContext(FootContext);
  if (!nav) throw new Error('FootBody outside AppShell');
  const { game, onDownload, onContributors, onPrivacy, onTerms, onDonate, onChangelog } = nav;
  return (
    <>
      <span className="ds-foot-brand">
        {APP_NAME}
        {/* the app's presenting sponsor, on EVERY shell screen. The home menu
            announces it; this is the standing credit that makes "presented by"
            a property of the product rather than of its landing page. */}
        <SponsorFooterMark />
      </span>
      <span className="ds-foot-links">
        {/* TWO GROUPS, by position and weight: the product's own destinations at the
            link weight, then the legal set small and muted (design review 11-19). The
            consent link's label ("Data") is fixed by the privacy policy, which names it verbatim
            (legalText.ts), and outside the EEA/UK/CH it lands on the same page as Privacy
            — so the two sit together at the legal weight instead of reading as six peers.
            No `.bold` on any of them: within a group they are peers. No Discord link
            here: the home page carries it. Each group is its own element, so a phone can
            give each one its own row instead of breaking wherever the width runs out. */}
        <span className="ds-foot-group">
          <FootLink href={`/${game}/download`} go={onDownload}>
            Download
          </FootLink>
          <FootLink href={`/${game}/contributors`} go={onContributors}>
            Contributors
          </FootLink>
          {/* hidden until the tier is actually open for business - see
              SUPPORT_ENABLED. A link to a page that cannot take a payment is a
              dead end, and a broken purchase path is a cited AdSense rejection. */}
          {SUPPORT_ENABLED && (
            <FootLink href={`/${game}/donate`} go={onDonate}>
              Support
            </FootLink>
          )}
          {/* the static content pages (site/pages, docs/area/monetization.md "Static content
              pages"): real pages the server renders, not routes of this app */}
          <SitePageLink path="/guides">Guides</SitePageLink>
          <SitePageLink path="/faq">FAQ</SitePageLink>
          <SitePageLink path="/about">About</SitePageLink>
          <FootLink href={`/${game}/changelogs`} go={onChangelog}>
            Changes
          </FootLink>
        </span>
        <span className="ds-foot-group">
          <FootLink href={`/${game}/privacy`} go={onPrivacy} legal>
            Privacy
          </FootLink>
          <ConsentLink onPrivacy={onPrivacy} />
          <FootLink href={`/${game}/terms`} go={onTerms} legal>
            Terms
          </FootLink>
        </span>
      </span>
    </>
  );
}

/**
 * A link to one of the site's STATIC pages (Guides, FAQ, About). A plain anchor in a NEW tab, on
 * purpose: these are not routes of the app, and a same-window navigation would drop a live lobby
 * or match, would leave the Discord Activity's frame, and in the desktop shell would load a
 * chrome-less page into the app window with no way back (`electron/main.cjs` hands only
 * new-window requests to the browser). Under `file:` (the bundled offline copy) the path would
 * resolve against the disk, so it is made absolute.
 */
function SitePageLink({ path, children }: { path: string; children: ReactNode }) {
  const href = typeof window !== 'undefined' && window.location.protocol === 'file:' ? SITE_URL + path : path;
  return (
    <a className="ds-foot-link" href={href} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  );
}

/**
 * A footer DESTINATION: a real `<a href>` so it works without JS (Legal.tsx needs the policy
 * reachable that way), is crawlable, and opens in a new tab on middle/modifier click. A plain
 * left click stays in the SPA through the app's own `navigate` (`go`). The hrefs mirror
 * `screenSuffix` in App.tsx, which the router's `parseScreen` reads back.
 *
 * The destination opens at its TOP (owner, 2026-09-23), like every navigation: `useRouteScroll`
 * (`pageScroll.ts`) does it for all of them now, so this link no longer resets the scroll itself.
 */
function FootLink({
  href,
  go,
  legal,
  children,
}: {
  href: string;
  go: () => void;
  /** the small, muted legal group at the end of the row */
  legal?: boolean;
  children: ReactNode;
}) {
  return (
    <a
      className={legal ? 'ds-foot-link legal' : 'ds-foot-link'}
      href={href}
      onClick={(e) => {
        if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        go();
      }}
    >
      {children}
    </a>
  );
}

/**
 * "Data" — reopens the consent message, or explains why it cannot. It was labelled
 * "Privacy & cookie settings" until 2026-09-23 (owner); the policy names it by its label
 * (legalText.ts), so the two change together.
 *
 * Required rather than a nicety: consent that cannot be withdrawn as easily as it was given is
 * not valid consent, and the privacy policy points at this exact link BY NAME, so it has to
 * exist wherever that policy is served.
 *
 * ⚠️ IT USED TO DELETE ITSELF, and that was the bug this is the fix for. `showConsentSettings()`
 * answers false whenever Funding Choices has no revocation entry — which is not an edge case, it
 * is the NORMAL case everywhere outside the EEA, the UK and Switzerland — so the link vanished
 * on first click for most of the world, from a footer whose own privacy policy promises it is
 * there. "A footer link that silently does nothing is worse than no link" was the right
 * premise and the wrong conclusion: the fix is for the link to LEAD somewhere, not to stop
 * existing.
 *
 * So the fallback is the privacy page's "Your data" panel, which carries the same controls plus
 * the sentence saying why no dialog opened (`CONSENT_UNAVAILABLE`). It renders whether or not
 * this build ships a CMP at all, because the panel behind it is useful either way — it is where
 * the analytics switch, the storage inventory, the export and the delete live.
 *
 * It lands there as an ANCHOR (`/privacy#your-data`, `pageScroll.ts`), under the bar, and on the
 * privacy page itself, where there is no page to change, the jump is still made. It used to
 * `scrollIntoView` the heading on a timeout, which put it behind the sticky bar.
 */
function ConsentLink({ onPrivacy }: { onPrivacy: (anchor?: string) => void }) {
  return (
    <button
      className="ds-foot-link legal"
      onClick={() => {
        if (showConsentSettings()) return;
        onPrivacy('your-data');
      }}
    >
      Data
    </button>
  );
}

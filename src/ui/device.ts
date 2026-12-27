import { useSyncExternalStore } from 'react';
import { inDiscordActivity } from '../net/discordActivity';

/**
 * PHONES AND TABLETS (owner, 2026-12): DSIM is played from the home screen, matches are held sideways
 * and a phone's menus upright. This file decides who that applies to; `PhoneScreens.tsx` draws it.
 * The decisions are pure functions, checked in smoke. Rules: `docs/area/ui.md`, "PHONES AND TABLETS".
 */

export type TouchOs = 'ios' | 'android';

export interface DeviceFacts {
  ua: string;
  /** the main pointer is a finger */
  coarse: boolean;
  touchPoints: number;
}

/** iPhone, iPad or Android with a finger as its main pointer; null for everything else */
export function touchOs({ ua, coarse, touchPoints }: DeviceFacts): TouchOs | null {
  if (!coarse || touchPoints === 0) return null;
  // the desktop app is already an app; a VR headset's browser says Android and has no home screen
  if (/Electron|OculusBrowser|\bQuest\b|\bVR\b/i.test(ua)) return null;
  if (/iPhone|iPad|iPod/.test(ua)) return 'ios';
  // an iPad asks for desktop sites, so it says Macintosh; no Mac has a touch screen
  if (/Macintosh/.test(ua) && touchPoints > 1) return 'ios';
  // an Android tablet asks for desktop sites too, and says Linux
  if (/Android/.test(ua) || (/Linux/.test(ua) && touchPoints > 1)) return 'android';
  return null;
}

/** search engines, ad review and link previews: they read the site, they never save it. (CUBOT is a phone.) */
export const isCrawler = (ua: string): boolean =>
  /bot\b|crawl|spider|slurp|mediapartners|google-|lighthouse|facebookexternalhit/i.test(ua.replace(/cubot/gi, ''));

/** a page inside another app (Instagram, Discord, a mail app), which has no Add to Home Screen */
export const inAppBrowser = (os: TouchOs, ua: string): boolean =>
  os === 'ios' ? !/Safari\//.test(ua) || /Instagram|FBAN|FBAV/.test(ua) : /; wv\)|Instagram|FBAN|FBAV/.test(ua);

/** the pages a browser may open without saving: legal text, and where a sign-in email or Google lands */
export function openWithoutSaving(path: string, search: string): boolean {
  if (/[?&](neon_auth_session_verifier|dsim_oauth)=/.test(search)) return true;
  return /^(\/(decode|chain|biobuzz))?\/(privacy|terms|account\/(reset|verify))\/?$/.test(path);
}

export interface SaveFacts {
  os: TouchOs | null;
  ua: string;
  /** opened from the home screen */
  saved: boolean;
  /** https (or localhost). A LAN host is plain http, where Android cannot save an app at all */
  secure: boolean;
  /** inside Discord */
  embedded: boolean;
  open: boolean;
}

/** must this visitor save DSIM before anything else? */
export const mustSave = (f: SaveFacts): boolean =>
  f.os !== null && !f.saved && f.secure && !f.embedded && !f.open && !isCrawler(f.ua);

export type Turn = 'sideways' | 'upright' | null;

/** pages that work either way: rooms, competitions, the watchers, legal text, and anything not here */
const UPRIGHT = new Set(['home', 'records', 'profile', 'account', 'configure', 'accountreset', 'accountverify', 'contributors', 'download', 'donate', 'changelogs', 'wrapped']);

/**
 * Which way a screen has to be held. Matches: sideways on every touch device. Play: sideways on a
 * phone. A phone's menus: upright. Match results and rooms work either way, so a rematch never needs
 * a turn. The robot builder is Play's stage, so it is sideways too.
 */
export function turnFor(screen: string, sub: string | null, results: boolean, phone: boolean): Turn {
  if (screen === 'game') return results ? null : 'sideways';
  if (!phone) return null;
  // ranked is a panel on Play, and its ready-up leads straight into a match
  if (screen === 'modes' || screen === 'matchmaking' || (screen === 'configure' && sub === 'robot')) return 'sideways';
  return UPRIGHT.has(screen) ? 'upright' : null;
}

/* ---- the live answers ------------------------------------------------ */

const media = (q: string): boolean => typeof matchMedia === 'function' && matchMedia(q).matches;
const browser = typeof window !== 'undefined' && typeof navigator !== 'undefined';

export const deviceOs = (): TouchOs | null =>
  browser ? touchOs({ ua: navigator.userAgent, coarse: media('(pointer: coarse)'), touchPoints: navigator.maxTouchPoints ?? 0 }) : null;

/** a phone, not a tablet: the short side is under 600 (the largest iPhone is 440, the smallest iPad 744) */
export const isPhone = (): boolean => deviceOs() !== null && Math.min(screen.width, screen.height) < 600;

const isSaved = (): boolean =>
  (navigator as { standalone?: boolean }).standalone === true ||
  ['standalone', 'fullscreen', 'minimal-ui'].some((m) => media(`(display-mode: ${m})`));

/** the address this page load arrived on: the app strips a sign-in's query once it has read it */
const arrivedSearch = browser ? window.location.search : '';

export const saveNeeded = (): boolean =>
  browser &&
  mustSave({
    os: deviceOs(),
    ua: navigator.userAgent,
    saved: isSaved(),
    secure: window.isSecureContext,
    embedded: inDiscordActivity(),
    open: openWithoutSaving(window.location.pathname, arrivedSearch),
  });

/** Discord holds its own activities, so nothing is asked to turn there */
export const turnApplies = (): boolean => deviceOs() !== null && !inDiscordActivity();

const watch = (onChange: () => void): (() => void) => {
  const events = ['resize', 'orientationchange', 'popstate'] as const;
  events.forEach((e) => window.addEventListener(e, onChange));
  // iOS can send `resize` before the new orientation is readable, so the query's own event is heard too
  const upright = typeof matchMedia === 'function' ? matchMedia('(orientation: portrait)') : null;
  upright?.addEventListener?.('change', onChange);
  return () => {
    events.forEach((e) => window.removeEventListener(e, onChange));
    upright?.removeEventListener?.('change', onChange);
  };
};
export const useSaveNeeded = (): boolean => useSyncExternalStore(watch, saveNeeded, () => false);
export const useHeldUpright = (): boolean => useSyncExternalStore(watch, () => media('(orientation: portrait)'), () => false);
export const useIsPhone = (): boolean => useSyncExternalStore(watch, isPhone, () => false);
/** a phone held sideways: the phone pages made for it (Play) */
export const usePhoneSideways = (): boolean => {
  const phone = useIsPhone();
  const upright = useHeldUpright();
  return phone && !upright;
};

/* ---- Android's own install box --------------------------------------- */

interface InstallPrompt extends Event {
  prompt(): Promise<unknown>;
}
let installPrompt: InstallPrompt | null = null;

/**
 * Before React mounts: keep the browser's install offer, which fires once and early, and stop pinch
 * zoom. iOS ignores `user-scalable=no` in the page head, so its gesture events are refused here;
 * `touch-action` on the root (`phone.css`) does the same for everything else.
 */
export function initTouchDevice(): void {
  if (deviceOs() === null) return;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    installPrompt = e as InstallPrompt;
  });
  for (const e of ['gesturestart', 'gesturechange', 'gestureend'])
    document.addEventListener(e, (ev) => ev.preventDefault(), { passive: false });
  // THE NOTCH IS ON ONE SIDE. iOS reports the same inset on both, which pushed everything 47-59px in from
  // an edge with nothing on it; `phone.css` keeps a panel clear of the right edge unless it is on the left
  const stamp = (): void => {
    const angle = screen.orientation?.angle ?? (window as { orientation?: number }).orientation;
    if (deviceOs() === 'ios') document.documentElement.dataset.notch = angle === 90 ? 'left' : 'right';
  };
  stamp();
  watch(stamp);
}

/** opens Android's install box; false when the browser has not offered one, so the steps are shown */
export async function askToInstall(): Promise<boolean> {
  const p = installPrompt;
  if (!p) return false;
  installPrompt = null; // an offer can be used once; the browser sends another after a refusal
  try {
    await p.prompt();
    return true;
  } catch {
    return false;
  }
}

/** Android turns the screen itself in the saved app; everything else refuses, and the turn screen asks */
export function holdOrientation(turn: Turn): void {
  const o = screen.orientation as (ScreenOrientation & { lock?: (t: string) => Promise<void> }) | undefined;
  try {
    if (turn) void o?.lock?.(turn === 'sideways' ? 'landscape' : 'portrait').catch(() => {});
    else o?.unlock?.();
  } catch {
    // not supported here
  }
}

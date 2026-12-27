import { useSyncExternalStore } from 'react';
import { inDiscordActivity } from '../net/discordActivity';

/**
 * PHONES AND TABLETS (owner, 2026-12): DSIM is played from the home screen and held sideways. This file decides who that applies to; `PhoneScreens.tsx` draws it.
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

/** iOS browsers and apps that name themselves: Chrome, Firefox, Edge, Opera, the Google app, DuckDuckGo, Instagram, Facebook */
const NOT_SAFARI = /CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|OPX\/|GSA\/|DuckDuckGo|YaBrowser|Instagram|FBAN|FBAV/;

/**
 * NOT THE BROWSER TO SAVE FROM. On iOS that is anything but Safari (owner, 2026-12-26: "make everyone use safari"):
 * only Safari's steps are written down here, and the Google app ran DSIM in a page it cannot save. Only Safari
 * itself says both `Version/` and `Safari/` and no other name. On Android, a page inside another app.
 */
export const wrongBrowser = (os: TouchOs, ua: string): boolean =>
  os === 'ios' ? !/Version\/.*Safari\//.test(ua) || NOT_SAFARI.test(ua) : /; wv\)|Instagram|FBAN|FBAV/.test(ua);

/** opened from the home screen. ⚠️ A named browser on iOS never is, whatever it answers: a saved app runs in none of them */
export const savedApp = (f: { ua: string; standalone: boolean; displayMode: boolean }): boolean =>
  !NOT_SAFARI.test(f.ua) && (f.standalone || f.displayMode);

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

/** pages that work either way, because they open in a browser: legal text, and where a sign-in email lands */
const EITHER = new Set(['privacy', 'terms', 'accountreset', 'accountverify']);

/**
 * EVERYTHING ELSE IS SIDEWAYS, on phones and tablets (owner, 2026-12-26: "No more vertical"), but a phone's
 * Wrapped: its story cards are upright (owner, same day: "force wrapped to be vertical and that's it").
 */
export const turnFor = (screen: string, phone: boolean): Turn =>
  EITHER.has(screen) ? null : screen === 'wrapped' && phone ? 'upright' : 'sideways';

/* ---- the live answers ------------------------------------------------ */

const media = (q: string): boolean => typeof matchMedia === 'function' && matchMedia(q).matches;
const browser = typeof window !== 'undefined' && typeof navigator !== 'undefined';

export const deviceOs = (): TouchOs | null =>
  browser ? touchOs({ ua: navigator.userAgent, coarse: media('(pointer: coarse)'), touchPoints: navigator.maxTouchPoints ?? 0 }) : null;

/** a phone, not a tablet: the short side is under 600 (the largest iPhone is 440, the smallest iPad 744) */
export const isPhone = (): boolean => deviceOs() !== null && Math.min(screen.width, screen.height) < 600;

const isSaved = (): boolean =>
  savedApp({
    ua: navigator.userAgent,
    standalone: (navigator as { standalone?: boolean }).standalone === true,
    displayMode: ['standalone', 'fullscreen', 'minimal-ui'].some((m) => media(`(display-mode: ${m})`)),
  });

export const saveNeeded = (): boolean =>
  browser &&
  mustSave({
    os: deviceOs(),
    ua: navigator.userAgent,
    saved: isSaved(),
    secure: window.isSecureContext,
    embedded: inDiscordActivity(),
    // the address as it is NOW: a sign-in's query goes once it is used, and the exception with it. It used to
    // last the whole visit, so signing in with Google on the closed alpha let a browser play on
    open: openWithoutSaving(window.location.pathname, window.location.search),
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
/** this device gets the phone's own pages: never a tablet, a small window, or Discord. How it is HELD never
 *  decides: held upright the turn screen lies over the same sideways page */
export const usePhonePages = (): boolean => useIsPhone() && !inDiscordActivity();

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

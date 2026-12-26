import { useEffect, useState, type ReactNode } from 'react';
import { askToInstall, deviceOs, holdOrientation, inAppBrowser, turnApplies, turnFor, useHeldUpright, useIsPhone, type Turn } from './device';
import { goHome, useShellState } from './shellState';
import { SocialLinks } from './SocialLinks';

const ICON = `${import.meta.env.BASE_URL}icon-192.png`;

function Glyph({ children }: { children: ReactNode }) {
  return (
    <span className="ph-ic" aria-hidden="true">
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        {children}
      </svg>
    </span>
  );
}
const SHARE = <path d="M12 15V3M8 7l4-4 4 4M7 11H5v10h14V11h-2" />;
const PLUS = (
  <>
    <rect x="4" y="4" width="16" height="16" rx="4" />
    <path d="M12 8v8M8 12h8" />
  </>
);
const MENU = <path strokeWidth="4" d="M12 5v.01M12 12v.01M12 19v.01" />;
const BROWSER = (
  <>
    <circle cx="12" cy="12" r="9" />
    <path d="M15.5 8.5 13.5 13.5 8.5 15.5 10.5 10.5z" />
  </>
);

function Step({ icon, note, children }: { icon?: ReactNode; note?: string; children: ReactNode }) {
  return (
    <li className="ph-step">
      {icon ? (
        <Glyph>{icon}</Glyph>
      ) : (
        <span className="ph-ic" aria-hidden="true">
          <img src={ICON} alt="" />
        </span>
      )}
      <span>
        {children}
        {note && <small>{note}</small>}
      </span>
    </li>
  );
}

/**
 * THE SAVE SCREEN: in place of the whole app in a phone or tablet browser (`saveNeeded`). A browser
 * cannot be asked whether DSIM is already saved, so the last step doubles as the way in for someone
 * who has it.
 */
export function SaveScreen() {
  const os = deviceOs();
  const [steps, setSteps] = useState(false);
  const embedded = os !== null && inAppBrowser(os, navigator.userAgent);
  const button = os === 'android' && !embedded && !steps;
  return (
    <main className="ph-save" aria-labelledby="ph-save-title">
      <div className="ph-page">
        <div className="ph-head">
          <img className="ph-app" src={ICON} alt="" />
          <h1 id="ph-save-title" className="ph-title">
            Add DSIM to your home screen
          </h1>
          <p className="ph-sub">Matches need the full screen, so DSIM plays from your home screen.</p>
        </div>
        <div className="ph-do">
          {button ? (
            <>
              <button className="ds-btn primary ph-btn" onClick={() => void askToInstall().then((asked) => setSteps(!asked))}>
                Add to home screen
              </button>
              <p className="ph-note">Then open DSIM from your home screen.</p>
            </>
          ) : (
            <ol className="ds-panel ph-steps">
              {embedded && (
                <Step icon={BROWSER} note="Look for “Open in browser” in this app’s menu">
                  Open this page in {os === 'ios' ? 'Safari' : 'Chrome'}
                </Step>
              )}
              {os === 'ios' ? (
                <>
                  <Step icon={SHARE} note="It may be under the ••• button">
                    Tap Share
                  </Step>
                  <Step icon={PLUS} note="Scroll down if you don’t see it">
                    Tap Add to Home Screen
                  </Step>
                </>
              ) : (
                <>
                  <Step icon={MENU}>Open the browser’s menu</Step>
                  <Step icon={PLUS} note="It may say Install app">
                    Tap Add to home screen
                  </Step>
                </>
              )}
              <Step>Open DSIM from your home screen</Step>
            </ol>
          )}
          <SocialLinks />
          <p className="ph-legal">
            <a href="/privacy">Privacy</a>
            <a href="/terms">Terms</a>
          </p>
        </div>
      </div>
    </main>
  );
}

function TurnPicture({ to }: { to: Exclude<Turn, null> }) {
  const side = to === 'sideways';
  return (
    <svg className="ph-turn-pic" viewBox="14 30 172 136" fill="none" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {side ? <rect className="from" x="72" y="42" width="56" height="112" rx="10" /> : <rect className="from" x="38" y="70" width="124" height="60" rx="10" />}
      {side ? <rect className="to" x="38" y="70" width="124" height="60" rx="10" /> : <rect className="to" x="69" y="38" width="62" height="124" rx="10" />}
      <path className="arrow" d="M150 34a82 82 0 0 1 30 40M181 56l-1 18-17-5" />
    </svg>
  );
}

/** which way this page has to be held, and whether the turn screen is up because it is not */
export function useTurn(): { turn: Turn; shown: boolean } {
  const { screen, sub, results } = useShellState();
  const phone = useIsPhone();
  const upright = useHeldUpright();
  const turn = turnApplies() ? turnFor(screen, sub, results, phone) : null;
  return { turn, shown: !!turn && (turn === 'upright') !== upright };
}

/**
 * THE TURN SCREENS, over the app and never in place of it: what was asked for is there the moment the
 * device is turned. An online match keeps running underneath; a solo one waits (`GameView`).
 */
export function TurnScreen() {
  const { screen, found, foundWith } = useShellState();
  const phone = useIsPhone();
  const { turn, shown } = useTurn();
  useEffect(() => {
    if (turnApplies()) holdOrientation(turn);
  }, [turn]);
  /** a match was found while the phone was upright: the ready-up clock is running behind this */
  const ready = turn === 'sideways' && screen === 'matchmaking' && found !== null;
  const [, tick] = useState(0);
  useEffect(() => {
    if (!shown || !ready) return;
    const iv = window.setInterval(() => tick((n) => n + 1), 500);
    return () => window.clearInterval(iv);
  }, [shown, ready]);
  if (!turn || !shown) return null;
  const left = found ? Math.max(0, Math.ceil((found - Date.now()) / 1000)) : null;
  const thing = phone ? 'phone' : 'tablet';
  return (
    <div className="ph-turn" role="alertdialog" aria-modal="true" aria-labelledby="ph-turn-title" aria-describedby="ph-turn-sub">
      <div className="ph-page">
        <div className="ph-head">
          <TurnPicture to={turn} />
          <div className="ph-words">
            <h2 id="ph-turn-title" className="ph-title">
              {ready ? 'Match found' : `Turn your ${thing} ${turn}`}
            </h2>
            <p id="ph-turn-sub" className="ph-sub">
              {ready
                ? `Turn your ${thing} sideways to get ready.`
                : turn === 'upright'
                ? 'Menus are made for holding your phone upright.'
                : screen === 'modes' || screen === 'matchmaking'
                  ? 'Play opens as soon as you turn it.'
                  : screen === 'configure'
                    ? 'Your robot opens as soon as you turn it.'
                    : 'Matches are played sideways.'}
            </p>
            {ready && foundWith && <p className="ph-turn-with">{foundWith}</p>}
            {ready && left !== null && <p className="ph-turn-clock">{left} s</p>}
          </div>
        </div>
        <div className="ph-do">
          <p className="ph-note">Not turning? Switch off your {thing}’s rotation lock.</p>
          {(screen === 'modes' || screen === 'configure' || (screen === 'matchmaking' && !ready)) && turn === 'sideways' && (
            <button className="ds-btn ph-btn" onClick={goHome}>
              Back to Home
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

import { useEffect, useState, type ReactNode } from 'react';
import { askToInstall, deviceOs, holdOrientation, turnApplies, turnFor, useHeldUpright, useIsPhone, wrongBrowser, type Turn } from './device';
import { addressRoom } from './roomLink';
import { useShellState } from './shellState';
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
const DOTS = <path strokeWidth="4" d="M5 12v.01M12 12v.01M19 12v.01" />;
const MORE = <path d="M6 9l6 6 6-6" />;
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

/** an iPhone or iPad in any browser but Safari: hand the page over to it */
function OpenInSafari() {
  const [copied, setCopied] = useState(false);
  return (
    <>
      {/* Safari's own link scheme, which Apple does not document: some apps ignore it, so there is the link too */}
      <a className="ds-btn primary ph-btn" href={`x-safari-${window.location.href}`}>
        Open in Safari
      </a>
      <button className="ds-btn ph-btn" onClick={() => void navigator.clipboard?.writeText(window.location.href).then(() => setCopied(true), () => {})}>
        {copied ? 'Link copied' : 'Copy link'}
      </button>
      <p className="ph-note" role="status">
        If Safari doesn’t open, open it yourself and paste the link, or type <b>{window.location.host}</b>.
      </p>
    </>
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
  const embedded = os !== null && wrongBrowser(os, navigator.userAgent);
  const safari = os === 'ios' && embedded;
  const button = os === 'android' && !embedded && !steps;
  const room = addressRoom();
  return (
    <main className="ph-save" aria-labelledby="ph-save-title">
      <div className="ph-page">
        <div className="ph-head">
          <img className="ph-app" src={ICON} alt="" />
          <h1 id="ph-save-title" className="ph-title">
            {safari ? 'Open DSIM in Safari' : 'Add DSIM to your home screen'}
          </h1>
          <p className="ph-sub">
            {safari
              ? 'On iPhone and iPad, DSIM is added to your home screen from Safari.'
              : 'Matches need the full screen, so DSIM plays from your home screen.'}
          </p>
          {/* the app opens on Home, without the address this page was opened on */}
          {room && !safari && (
            <p className="ph-sub">
              To join room <b>{room.code}</b>, open Browse rooms in the app and type that code.
            </p>
          )}
        </div>
        <div className="ph-do">
          {safari ? (
            <OpenInSafari />
          ) : button ? (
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
                  Open this page in Chrome
                </Step>
              )}
              {os === 'ios' ? (
                <>
                  <Step icon={DOTS} note="Skip this if you can already see Share">
                    Tap ••• beside the address
                  </Step>
                  <Step icon={SHARE}>Tap Share</Step>
                  <Step icon={MORE} note="If it isn’t there, scroll down">
                    Tap View More
                  </Step>
                  <Step icon={PLUS} note="Then tap Add at the top. Leave Open as Web App on">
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

/** which way this page has to be held, and whether the turn screen is up because it is not */
export function useTurn(): { turn: Turn; shown: boolean } {
  const { screen } = useShellState();
  const phone = useIsPhone();
  const upright = useHeldUpright();
  const turn = turnApplies() ? turnFor(screen, phone) : null;
  return { turn, shown: !!turn && (turn === 'upright') !== upright };
}

/**
 * THE TURN SCREEN, over the app and never in place of it: what was asked for is there the moment the
 * device is turned. An online match keeps running underneath; a solo one waits (`GameView`). Android's saved
 * app is locked sideways (the manifest, `holdOrientation`), so mostly an iPhone opened upright sees it.
 */
export function TurnScreen() {
  const { screen, found, foundWith } = useShellState();
  const phone = useIsPhone();
  const { turn, shown } = useTurn();
  useEffect(() => {
    if (turnApplies()) holdOrientation(turn);
  }, [turn]);
  /** a match was found while the phone was upright: the ready-up clock is running behind this */
  const ready = screen === 'matchmaking' && found !== null;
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
      <div className="ph-topfill" aria-hidden="true" />
      <div className="ph-page">
        <div className="ph-head">
          <svg className="ph-turn-pic" viewBox="14 30 172 136" fill="none" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect className={turn === 'sideways' ? 'from' : 'to'} x="72" y="42" width="56" height="112" rx="10" />
            <rect className={turn === 'sideways' ? 'to' : 'from'} x="38" y="70" width="124" height="60" rx="10" />
            <path className="arrow" d="M150 34a82 82 0 0 1 30 40M181 56l-1 18-17-5" />
          </svg>
          <div className="ph-words">
            <h2 id="ph-turn-title" className="ph-title">
              {ready ? 'Match found' : `Turn your ${thing} ${turn}`}
            </h2>
            <p id="ph-turn-sub" className="ph-sub">
              {ready ? `Turn your ${thing} sideways to get ready.` : turn === 'upright' ? 'Your year is told upright.' : 'All of DSIM is played this way.'}
            </p>
            {ready && foundWith && <p className="ph-turn-with">{foundWith}</p>}
            {ready && left !== null && <p className="ph-turn-clock">{left} s</p>}
          </div>
        </div>
        <div className="ds-panel ph-turn-why">
          <b>Not turning?</b>
          <p>
            Rotation lock is on.{' '}
            {deviceOs() === 'ios'
              ? 'Swipe down from the top right corner of the screen and tap the lock with the arrow around it.'
              : 'Swipe down from the top of the screen and turn on Auto-rotate.'}
          </p>
        </div>
      </div>
    </div>
  );
}

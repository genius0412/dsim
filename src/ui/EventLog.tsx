import type { ComponentType, ReactNode } from 'react';
import type { HudSnapshot } from '../game';
import type { FoulBanner, ToldCard } from '../toastFeed';

/**
 * THE EVENT LOG: what just happened, on the quiet side of the field, and a FOUL or a CARD in a banner beside the field, never
 * over it (`.foul-banner`), which nobody could miss in the corner's small type.
 * polite: match events shouldn't interrupt, but they are the only non-visual channel for scoring/gate/penalty
 * state, so the REGION IS ALWAYS MOUNTED (design review C39: 05-11, 17-10). The "In-match messages" toggle hides
 * the fading TOASTS from the eye only — they go `.ds-sr`, still announced — and never the pinned lines, which
 * are calls to action (a PIN counting, LET ONE GO, CONTROL 5+, WAITING) and were the one thing a driver who cleared the
 * corner could not afford to lose. With the toggle off and nothing pinned the column is empty and draws
 * nothing. The canvas label's promise ("announced in the event log") holds either way.
 */
export function EventLog({ hud, show, Pinned, hint }: { hud: HudSnapshot; show: boolean; Pinned?: ComponentType<{ hud: HudSnapshot }>; hint?: ReactNode }) {
  return (
    <div className="eventlog" aria-live="polite">
      {Pinned && <Pinned hud={hud} />}
      {hud.overLine && <div className="eventlog-line eventlog-pinned eventlog-over">{hud.overLine}</div>}
      {hud.net?.waitingFor && <div className="eventlog-line eventlog-pinned">WAITING · {hud.net.waitingFor}</div>}
      {hint}
      {/* the pre-match countdown, spoken: the big digits are keyed per tick and in no live
          region, so "3, 2, 1" was never announced (17-10). A changing text node in a polite
          region is. */}
      {hud.phase === 'pre' && hud.countdown !== null && (
        <div className="ds-sr">{hud.countdown > 3 ? 'Match begins in' : hud.countdown}</div>
      )}
      {/* a counted-up foul restarts its fade by swapping keyframes: remounting it would announce
          it again */}
      {hud.toasts.map((t) => (
        <div key={t.id} className={!show ? 'ds-sr' : `${t.foul?.banner ? `foul-banner ${t.foul.banner.offender}` : `eventlog-line${t.foul ? ' eventlog-foul' : ''}`}${t.foul && t.foul.times % 2 === 0 ? ' again' : ''}`}>
          {t.foul ? (
            <>
              {t.foul.banner ? <FoulFace act={t.text} count={t.foul.count} card={t.foul.card} {...t.foul.banner} /> : <span aria-hidden="true">{t.text}</span>}
              {/* its own node: when the card's time is up nothing is announced */}
              {t.foul.card && <span className="ds-sr">{`${t.foul.card.said}, `}</span>}
              <span className="ds-sr">{t.foul.said}</span>
            </>
          ) : (
            t.text
          )}
        </div>
      ))}
    </div>
  );
}

/** who and the grade, the card, the act, and the points in the colour of who got them. `.ds-sr` beside it is what is spoken */
function FoulFace({ who, grade, act, award, to, count, card }: FoulBanner & { act: string; count: number; card?: ToldCard }) {
  return (
    // a new function each render, so the row is measured again as the buttons, the text and the window change
    <div className="foul-face" aria-hidden="true" ref={(el) => el && fitRow(el.parentElement!)}>
      <span className="foul-who">
        <span className={`foul-name${who === 'YOUR' ? ' yours' : ''}`}>{who}</span>
        {grade && (
          <span className="foul-grade">
            {grade}
            {count > 1 && ` ×${count}`}
          </span>
        )}
      </span>
      {card && (
        <span className={`foul-card ${card.colour}`}>
          {card.colour === 'red' && <span className="foul-card-why">2ND YELLOW = </span>}
          {card.colour.toUpperCase()} CARD
        </span>
      )}
      <span className="foul-act">{act}</span>
      {award && <span className={`foul-award ${to}`}>{award}</span>}
    </div>
  );
}

/** px that hold a usual banner (`YOUR MAJOR FOUL ×2 | G421 PINNING | +40 RED` is 474), and the least for a grade and its points */
const ROOMY = 600;
const NARROWEST = 240;

/** Gives the banner the free part of its row (`--foul-l`, `--foul-r`): the middle of the window if that is roomy
 *  (not if the text fits: a count going up would move it), else the gap between the corners, over the sponsor if
 *  there is none. */
function fitRow(banner: HTMLElement): void {
  const root = banner.closest('.game-root');
  if (!root) return;
  const { left, right } = root.getBoundingClientRect();
  const { top, bottom } = banner.getBoundingClientRect();
  const mid = (left + right) / 2;
  const gap = (buttons: string): [number, number] => {
    let l = left;
    let r = right;
    for (const el of root.querySelectorAll(`${buttons}, .status-wrap > *, .breakdown-row > *`)) {
      const b = el.getBoundingClientRect();
      if (!b.width || b.top >= bottom || b.bottom <= top) continue;
      if (b.left + b.right < 2 * mid) l = Math.max(l, b.right);
      else r = Math.min(r, b.left);
    }
    return [l + 8, r - 8];
  };
  let [l, r] = gap('.game-buttons > *');
  if (r - l < NARROWEST) [l, r] = gap('.game-buttons > button');
  const half = Math.min(mid - l, r - mid);
  if (half >= ROOMY / 2) [l, r] = [mid - half, mid + half];
  banner.style.setProperty('--foul-l', `${l}px`);
  banner.style.setProperty('--foul-r', `${window.innerWidth - r}px`);
}

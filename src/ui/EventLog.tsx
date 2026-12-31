import type { ComponentType, ReactNode } from 'react';
import type { HudSnapshot } from '../game';
import type { FoulBanner } from '../toastFeed';

/**
 * THE EVENT LOG: what just happened, on the quiet side of the field, and a FOUL in a banner at the top centre
 * (`.foul-banner`), which nobody could miss in the corner's small type.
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
        <div key={t.id} className={!show ? 'ds-sr' : `${t.foul?.banner ? `foul-banner ${t.foul.banner.offender}` : `eventlog-line${t.foul ? ' eventlog-foul' : ''}`}${t.foul && t.foul.count % 2 === 0 ? ' again' : ''}`}>
          {t.foul ? (
            <>
              {t.foul.banner ? <FoulFace act={t.text} count={t.foul.count} {...t.foul.banner} /> : <span aria-hidden="true">{t.text}</span>}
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

/** who and the grade over the act, and the points in the colour of who got them. `.ds-sr` beside it is what is spoken */
function FoulFace({ who, grade, act, award, to, count }: FoulBanner & { act: string; count: number }) {
  return (
    <div className="foul-face" aria-hidden="true">
      <span className="foul-who">
        <span className="foul-name">{who}</span> {grade}
        {count > 1 && ` ×${count}`}
      </span>
      <span className={`foul-award ${to}`}>{award}</span>
      <span className="foul-act">{act}</span>
    </div>
  );
}

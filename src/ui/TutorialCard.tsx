import { useEffect, useState, type MouseEvent } from 'react';
import type { Hint, TutorialView } from '../tutorial/types';

/** how long Exit stays armed after the first press, waiting for the second */
const EXIT_ARM_MS = 4000;

/**
 * THE TUTORIAL STEP CARD — the one surface a tutorial adds to the game screen. The on-field
 * marker is the other half of a step and is drawn by the renderer (`render/tutorialMarker.ts`).
 *
 * ── WHERE IT SITS ─────────────────────────────────────────────────────────────
 * TOP CENTRE. It used to be bottom centre, and measured there it covered the player's own
 * loading zone, garden and nearest flower in the 2D view (their half is drawn at the bottom) and
 * sat under the touch buttons on a phone. The top of the screen is the opponent's wall, which no
 * step sends the player to.
 *
 * `data-hud-band` is load-bearing: `GameController.refreshHudInsets` measures every band and
 * the 3D camera frames the field clear of it, and it is what gives the card its fixed dark scrim
 * over a lit 3D background. The card's BOX DOES NOT CHANGE during a run (fixed width, reserved
 * lines), because a band that resizes moves the field under the driver.
 *
 * ── WHAT IT SAYS ──────────────────────────────────────────────────────────────
 * One instruction, in the largest type on it, with the player's own controls as keycaps. When the
 * step is done the same card shows the tick, what the action scores, and Next; nothing else
 * changes until the player has seen it (`TutorialRunner`). Reset, Skip and Exit are quiet text,
 * and Exit asks twice: it ends the lesson for good.
 */
export function TutorialCard({
  view,
  onNext,
  onSkip,
  onReplay,
  onExit,
  onPractice,
}: {
  view: TutorialView;
  onNext: () => void;
  /** the id of the step the card was SHOWING, so a late click cannot skip the one after it */
  onSkip: (stepId: string) => void;
  /** the same guard as `onSkip`: Reset must put back the step the card was showing */
  onReplay: (stepId: string) => void;
  onExit: () => void;
  /** start a full solo practice match; absent ⇒ the finished card offers free drive only */
  onPractice?: () => void;
}) {
  const [exitArmed, setExitArmed] = useState(false);
  /** on a phone Reset, Skip and Exit fold behind one button (tutorial.css): three thumb-size
   *  targets beside the instruction cost the field a third of its height */
  const [more, setMore] = useState(false);
  useEffect(() => {
    if (!exitArmed) return;
    const t = setTimeout(() => setExitArmed(false), EXIT_ARM_MS);
    return () => clearTimeout(t);
  }, [exitArmed]);

  // a new step starts with the menu folded and Exit disarmed: left open, the popover sat over
  // the field through the steps that followed
  useEffect(() => {
    setMore(false);
    setExitArmed(false);
  }, [view.id]);

  /** a clicked button keeps focus, and Space and Enter are driving keys: let go of it at once */
  const act = (fn: () => void) => (e: MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.blur();
    fn();
  };

  if (view.finished) {
    return (
      <div className="ds-tut done" data-hud-band role="status">
        <p className="ds-tut-step">Tutorial complete</p>
        <p className="ds-tut-title">You can play a match now</p>
        {view.recap.length > 0 && (
          <ul className="ds-tut-recap">
            {view.recap.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        )}
        <div className="ds-tut-foot">
          <button className="game-btn" onClick={act(onExit)}>
            Keep driving
          </button>
          {onPractice && (
            <button className="game-btn primary" onClick={act(onPractice)}>
              Play a practice match
            </button>
          )}
        </div>
      </div>
    );
  }

  const success = view.phase !== 'active';
  return (
    <div className={success ? 'ds-tut ok' : 'ds-tut'} data-hud-band data-cue={view.touchCue ?? undefined}>
      <div className="ds-tut-head">
        <p className="ds-tut-step">
          Step {view.index + 1} of {view.count}
        </p>
        {/* the counter already says it in words, so the pips are for the eye only */}
        <span className="ds-tut-pips" aria-hidden="true">
          {Array.from({ length: view.count }, (_, i) => (
            <span key={i} className={i < view.index || (success && i === view.index) ? 'on' : i === view.index ? 'cur' : undefined} />
          ))}
        </span>
        <button
          className="ds-tut-more"
          aria-label="More: reset this step, skip it, or exit"
          aria-expanded={more}
          onClick={act(() => setMore((m) => !m))}
        >
          ⋯
        </button>
        <span className={more ? 'ds-tut-quiet open' : 'ds-tut-quiet'}>
          <button onClick={act(() => { setMore(false); onReplay(view.id); })} title="Put this step back the way it started">
            Reset step
          </button>
          <button onClick={act(() => { setMore(false); onSkip(view.id); })} title="Move on to the next step">
            Skip
          </button>
          <button
            className={exitArmed ? 'armed' : undefined}
            onClick={act(() => (exitArmed ? onExit() : setExitArmed(true)))}
            title="Leave the tutorial"
          >
            {exitArmed ? 'Exit for good?' : 'Exit'}
          </button>
        </span>
      </div>
      {/* ONE ATOMIC LIVE REGION: the title and the tally, which change a handful of times a run,
          the cadence a live region is for. The hint stays out: it is rebuilt when a pad connects. */}
      <div className="ds-tut-row" role="status" aria-atomic="true">
        <p className="ds-tut-title">
          {success && (
            <span className="ds-tut-tick" aria-hidden="true">
              ✓
            </span>
          )}
          {success ? `Done: ${view.title.charAt(0).toLowerCase()}${view.title.slice(1)}` : view.title}
        </p>
        {view.progress && (
          <span className="ds-tut-tally">
            {Math.min(view.progress.have, view.progress.need)} / {view.progress.need}
          </span>
        )}
      </div>
      <div className="ds-tut-body">
        {success ? (
          <p className="ds-tut-hint">{view.why}</p>
        ) : view.coach ? (
          <HintLine hint={view.coach} coach />
        ) : (
          <HintLine hint={view.hint} />
        )}
        {success && (
          <button className="game-btn primary ds-tut-next" disabled={!view.canContinue} onClick={act(onNext)}>
            Next
            {view.nextKey && <kbd className="ds-key fixed">{view.nextKey.key}</kbd>}
          </button>
        )}
      </div>
      {/* the slot is always there, so the line appearing cannot resize the band */}
      <p className="ds-tut-nudge">{!success && view.stuck ? 'Stuck? Reset step puts the field back. Skip moves on.' : ''}</p>
    </div>
  );
}

/** the hint line: prose as text, each control as a non-interactive keycap (`.ds-key.fixed`). */
function HintLine({ hint, coach = false }: { hint: Hint; coach?: boolean }) {
  return (
    <p className={coach ? 'ds-tut-hint coach' : 'ds-tut-hint'}>
      {hint.map((p, i) =>
        typeof p === 'string' ? (
          p
        ) : (
          // a <kbd> has no role, so an aria-label on it may be ignored: the spoken name is text
          <kbd key={i} className="ds-key fixed">
            <span aria-hidden={p.name ? true : undefined}>{p.key}</span>
            {p.name && <span className="ds-sr">{p.name}</span>}
          </kbd>
        ),
      )}
    </p>
  );
}

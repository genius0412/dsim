import { useEffect, useRef, useState, type MouseEvent } from 'react';
import type { GameId } from '../games/types';
import type { Hint, HintKey, TutorialView } from '../tutorial/types';

/** how long Exit stays armed after the first press, waiting for the second */
const EXIT_ARM_MS = 4000;

/**
 * A PHONE'S BAR AT THE FOOT NARROWER THAN THIS takes its hint a size down (`.tight`, phone-match.css): three lines
 * of 12px are the bar's 44, and at 13px the third made it taller, over the robot. 279px, a 568-wide phone
 * with the pad a new player has, is the narrowest seen to hold the hint in two lines of 13px. Beside INTAKE
 * and FLIP (Auto-intake off, Robot-centric) that phone leaves 223px: three lines of 12px, and a RESULT of
 * four, 14px taller than the bar. The result is the one state that grows, under 259px (phone-match.css has the
 * widths); a pad made larger in Configure leaves 199 to 248px on 568 to 852 wide phones.
 */
const FOOT_TIGHT = 276;

/**
 * DOES THIS STEP'S CARD GO TO THE FOOT OF THE SCREEN? DECODE's score step, whose goal and ramp are
 * under the usual place. Back at the top once the robot is empty and the card is sending the player for
 * more: the artifacts it means are at the foot. Not while the last shots are still in the air, when the
 * card has nothing new to say (`coach` is null) and the goal is what to watch.
 *
 * `was` is the last answer, and most of the rule is not to move the card without a reason:
 *  - From the top it comes down only when there is something to shoot AND nothing to be told. On the first
 *    artifact picked up alone it crossed the screen and landed on the robot (a phone's card was 100px then,
 *    over the rows it is sent to; its caption ends short of them), to go back up when that one was shot.
 *  - A result or a fade (Skip, Reset) leaves it where it is. A fade has no `coach`, so the card used to drop
 *    to the foot for its half second and jump back up for the next step.
 */
export const cardAtFoot = (game: GameId, view: TutorialView, held: number, was: boolean): boolean => {
  if (game !== 'decode' || view.finished || view.id !== 'score') return false;
  if (view.completed || view.phase === 'leaving') return was;
  return was ? held > 0 || !view.coach : held > 0 && !view.coach;
};

/**
 * THE TUTORIAL STEP CARD — the one surface a tutorial adds to the game screen. The on-field
 * marker is the other half of a step and is drawn by the renderer (`render/tutorialMarker.ts`).
 *
 * ── WHERE IT SITS ─────────────────────────────────────────────────────────────
 * TOP CENTRE. It used to be bottom centre, and measured there it covered the player's own
 * loading zone, garden and nearest flower in the 2D view (their half is drawn at the bottom) and
 * sat under the touch buttons on a phone. The top of the screen is the opponent's wall, which no
 * step of BIOBUZZ's sends the player to.
 *
 * ONE STEP IS AT THE FOOT: DECODE's "Score in your goal" (`cardAtFoot`). In DECODE the top of the
 * screen is the player's OWN goal and ramp, so up there the card hid the shots it was asking for.
 * On a sideways phone it is a caption down there, the hint alone (phone-match.css, `.ph-match .ds-tut.foot`):
 * the card hid a robot standing low in the launch zone.
 *
 * `data-hud-band` is load-bearing: `GameController.refreshHudInsets` measures every band and
 * the 3D camera frames the field clear of it. The card's BOX DOES NOT CHANGE during a run (fixed
 * width, reserved lines), because a band that resizes moves the field under the driver.
 *
 * THE FINISHED CARD IS NOT A BAND, for that reason: it is taller (the recap), the last step ends
 * with no fade, and the camera re-fits with no easing, so as a band it redrew the whole field
 * smaller under the parked robot on the final Next. Without the attribute the inset stays where
 * the step card left it and nothing moves; the recap overlaps a strip of the far wall instead.
 * The fixed dark scrim a band gets over a lit 3D field is given to `.ds-tut` by name (styles.css).
 *
 * ── WHAT IT SAYS ──────────────────────────────────────────────────────────────
 * One instruction, in the largest type on it, with the player's own controls as keycaps. When the
 * step is done the same card shows the tick, what the action scores, and Next; nothing else
 * changes until the player has seen it (`TutorialRunner`). Reset, Skip and Exit are quiet text,
 * and Exit asks twice: it ends the lesson for good.
 *
 * ── ITS KEYS ──────────────────────────────────────────────────────────────────
 * The Start control is the card's (`TutorialRunner.start`): Next on a done step, held to skip on an
 * active one, the practice match on the finished card. `data-own-keys` gives a button reached with
 * Tab its own Enter and Space (`input/keyboard.ts`), so pressing Skip does not also press Next.
 */
export function TutorialCard({
  view,
  foot = null,
  onNext,
  onSkip,
  onReplay,
  onExit,
  onPractice,
}: {
  view: TutorialView;
  /** at the foot of the screen (`cardAtFoot`): in the middle, or where the thumb controls leave room */
  foot?: 'middle' | { left: number; width: number } | null;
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

  // ...AND IT CLOSES LIKE ANY MENU: a touch anywhere else, or Escape. It had neither, so once
  // opened it sat over the field until one of its three buttons was pressed, and the only way to
  // put it away without acting was the ⋯ button again.
  // CAPTURE, on the window: the thumb sticks take their own pointer events, and a touch on one is
  // exactly the "anywhere else" this is for. That touch still drives; it is not swallowed.
  // Escape is marked handled, because the game screen's own Escape leaves the match and skips a
  // handled one (`GameView`): the first press closes the menu, a second one leaves.
  useEffect(() => {
    if (!more) return;
    const close = (): void => {
      setMore(false);
      setExitArmed(false);
    };
    const away = (e: PointerEvent): void => {
      if (e.target instanceof Element && e.target.closest('.ds-tut-more, .ds-tut-quiet')) return;
      close();
    };
    const esc = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      close();
    };
    window.addEventListener('pointerdown', away, true);
    window.addEventListener('keydown', esc, true);
    return () => {
      window.removeEventListener('pointerdown', away, true);
      window.removeEventListener('keydown', esc, true);
    };
  }, [more]);

  // WHERE THE CARD ENDS, for the queue chip under it on a phone or a tablet: `--tut-bottom`. A stated
  // height was wrong where the hint takes a third line. On the root, because the chip is not in the game's
  // box. At the foot nothing is under it, and the chip has its usual place (shell.css).
  const box = useRef<HTMLDivElement>(null);
  const atFoot = foot !== null;
  useEffect(() => {
    const el = box.current;
    if (!el || atFoot) return;
    const root = document.documentElement;
    const place = (): void => {
      root.style.setProperty('--tut-bottom', `${el.offsetTop + el.offsetHeight}px`);
    };
    place();
    const seen = new ResizeObserver(place);
    seen.observe(el);
    return () => {
      seen.disconnect();
      root.style.removeProperty('--tut-bottom');
    };
  }, [view.finished, atFoot]);

  // ESCAPE ON THE FINISHED CARD IS "KEEP DRIVING": one Escape, one surface. The card is the thing in
  // front, so the first press puts it away and the next one leaves the game, as with the ⋯ menu above.
  const exit = useRef(onExit);
  exit.current = onExit;
  useEffect(() => {
    if (!view.finished) return;
    const esc = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape' || e.repeat || e.defaultPrevented) return;
      e.preventDefault();
      exit.current();
    };
    window.addEventListener('keydown', esc, true);
    return () => window.removeEventListener('keydown', esc, true);
  }, [view.finished]);

  /** a clicked button keeps focus, and Space and Enter are driving keys: let go of it at once */
  const act = (fn: () => void) => (e: MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.blur();
    fn();
  };
  /** ...but a button that is pressed twice, or opens the ones after it, keeps the focus a KEYBOARD
   *  put there (a click with `detail` 0), or the second press has nothing to land on */
  const actAndStay = (fn: () => void) => (e: MouseEvent<HTMLButtonElement>) => {
    if (e.detail !== 0) e.currentTarget.blur();
    fn();
  };

  if (view.finished) {
    return (
      <div className="ds-tut done" data-own-keys ref={box}>
        <div className="ds-tut-head">
          <p className="ds-tut-step">Tutorial complete</p>
        </div>
        {/* the SAME second child as the step card's live region, so React keeps the element and a
            reader hears its text change; a region that arrives with its text is often not read */}
        <div className="ds-tut-row" role="status" aria-atomic="true">
          <p className="ds-tut-title">{view.title}</p>
        </div>
        {/* only the lists give way on a short screen: the buttons under them are always in reach */}
        <div className={view.extras.length > 0 ? 'ds-tut-lists two' : 'ds-tut-lists'}>
          {view.recap.length > 0 && (
            <ul className="ds-tut-recap" aria-label="What scores">
              {view.recap.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          )}
          {view.extras.length > 0 && (
            <div className="ds-tut-extras">
              <p className="ds-tut-sub">More controls</p>
              <ul>
                {view.extras.map((hint, i) => (
                  <li key={i}>
                    <HintParts hint={hint} />
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
        <div className="ds-tut-foot">
          <button className="game-btn" onClick={act(onExit)}>
            Keep driving
            {view.stayKey && <Cap k={view.stayKey} />}
          </button>
          {onPractice && (
            <button className="game-btn primary" disabled={!view.canContinue} onClick={act(onPractice)}>
              Play a practice match
              {view.nextKey && <Cap k={view.nextKey} />}
            </button>
          )}
        </div>
      </div>
    );
  }

  const success = view.completed;
  const tight = typeof foot === 'object' && foot !== null && foot.width < FOOT_TIGHT;
  return (
    <div
      className={`ds-tut${success ? ' ok' : ''}${atFoot ? ' foot' : ''}${tight ? ' tight' : ''}`}
      style={typeof foot === 'object' && foot ? foot : undefined}
      data-hud-band data-own-keys data-step={view.id} data-cue={view.touchCue ?? undefined} ref={box}>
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
          onClick={actAndStay(() => setMore((m) => !m))}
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
            onClick={actAndStay(() => (exitArmed ? onExit() : setExitArmed(true)))}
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
        {/* gone once the step is done: the tick says it, and "Done: <title>" beside a tally wrapped
            to a second line on the phone bar, which grew the band at the moment of the result */}
        {view.progress && !success && (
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
            {view.nextKey && <Cap k={view.nextKey} />}
          </button>
        )}
      </div>
      {/* the slot is always there, so the line appearing cannot resize the band */}
      <p className="ds-tut-nudge" aria-live="polite">{success ? '' : <Nudge view={view} />}</p>
    </div>
  );
}

/**
 * THE LINE UNDER THE HINT. Once a step is slow it offers the two ways out by the player's own
 * controls, and by the names of the card's buttons where there is no control to name (touch, unbound).
 * While the Start control is held it says what staying on it will do.
 */
function Nudge({ view }: { view: TutorialView }) {
  if (view.skipping && view.nextKey)
    return (
      <>
        Keep holding <Cap k={view.nextKey} /> to skip this step.
      </>
    );
  if (!view.stuck) return null;
  return (
    <>
      Stuck?{' '}
      {view.resetKey ? (
        <>
          Press <Cap k={view.resetKey} /> to put the field back.
        </>
      ) : (
        'Reset step puts the field back.'
      )}{' '}
      {view.nextKey ? (
        <>
          Hold <Cap k={view.nextKey} /> to skip.
        </>
      ) : (
        'Skip moves on.'
      )}
    </>
  );
}

/** one control as a non-interactive keycap. A <kbd> has no role, so an aria-label on it may be
 *  ignored: the spoken name is text */
function Cap({ k }: { k: HintKey }) {
  return (
    <kbd className="ds-key fixed">
      <span aria-hidden={k.name ? true : undefined}>{k.key}</span>
      {k.name && <span className="ds-sr">{k.name}</span>}
    </kbd>
  );
}

/** a composed hint: prose as text, each control as a keycap */
function HintParts({ hint }: { hint: Hint }) {
  return <>{hint.map((p, i) => (typeof p === 'string' ? p : <Cap key={i} k={p} />))}</>;
}

function HintLine({ hint, coach = false }: { hint: Hint; coach?: boolean }) {
  return (
    <p className={coach ? 'ds-tut-hint coach' : 'ds-tut-hint'}>
      <HintParts hint={hint} />
    </p>
  );
}

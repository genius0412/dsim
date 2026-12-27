import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { GameSettings } from '../types';
import type { GameId } from '../games/types';
import { getCameraPref, setCameraPref } from '../games/biobuzz/graphics/store';
import { moduleFor } from '../games';
import { visibleGames } from '../seasonVisibility';
import { seasonFor } from '../seasons';
import { PadPicture, ThumbPicks, touchBuild } from './PhoneConfigure';
import { matchViewOf, matchViews, type MatchView } from './matchView';
import { touchPresetOf, visibleTouchButtons, withTouchPreset } from './mobileActions';
import { withAssists } from './sandboxKept';

/**
 * FIRST-TIME SETUP ON A PHONE (owner, approved 2026-12-26): a game, how to drive, which way is forward, your buttons.
 * A pick applies at once, so Skip keeps what was picked and the defaults for the rest; a new phone's
 * default is Easy (`App.tsx`). Run again from Settings, nothing changes until something is picked.
 * `setupPending` (`phoneSetupStore.ts`) says who sees it.
 */

const GAME_LINE: Record<GameId, string> = {
  biobuzz: 'FTC 2026–27 season, in 3D',
  decode: 'FTC 2025–26 season',
  chain: '2026 CAD competition game',
};

/** Easy: auto intake and the Simple buttons, as one answer (which way is forward is the next page's) */
const easy = (s: GameSettings): GameSettings => ({
  ...withAssists(s, { autoIntake: true }),
  mobileLayout: withTouchPreset(s.mobileLayout, 'simple'),
});
const all = (s: GameSettings): GameSettings => ({ ...s, mobileLayout: withTouchPreset(s.mobileLayout, 'all') });

const PadArt = () => (
  <svg className="ph-gamepad" viewBox="0 0 240 150" aria-hidden="true">
    <path className="under" d="M58 38c2-13 11-19 25-18l13 3 4 12zM182 38c-2-13-11-19-25-18l-13 3-4 12z" />
    <path
      className="body"
      d="M80 28C62 26 50 34 45 51L29 101c-6 20 0 34 13 34 12 0 19-10 28-21 7-9 13-13 24-13h52c11 0 17 4 24 13 9 11 16 21 28 21 13 0 19-14 13-34l-16-50c-5-17-17-25-35-23-7 1-10 5-17 5h-46c-7 0-10-4-17-5z"
    />
    <g className="stick">
      <circle cx="75" cy="57" r="13" />
      <circle cx="144" cy="82" r="13" />
      <circle className="cap" cx="75" cy="57" r="8" />
      <circle className="cap" cx="144" cy="82" r="8" />
    </g>
    <path className="key" d="M92 71h8v7h7v8h-7v7h-8v-7h-7v-8h7z" />
    <circle className="key" cx="120" cy="48" r="7" />
    <path className="key" d="M100 57h7M133 57h7" />
    <g className="key">
      <circle cx="168" cy="45" r="5.5" />
      <circle cx="168" cy="69" r="5.5" />
      <circle cx="156" cy="57" r="5.5" />
      <circle cx="180" cy="57" r="5.5" />
    </g>
  </svg>
);

/** the stick pushed up, and which way a robot turned to the right then drives */
const ForwardArt = ({ field }: { field: boolean }) => (
  <svg className="ph-forward" viewBox="0 0 240 150" aria-hidden="true">
    <circle cx="58" cy="84" r="32" />
    <circle className="cap" cx="58" cy="68" r="17" />
    <g transform="translate(168 96) rotate(50)">
      <rect x="-23" y="-23" width="46" height="46" rx="5" />
      <path d="M-10 -8L0 -17L10 -8" />
      {!field && <path className="go" d="M0 -32V-66M-11 -55L0 -66L11 -55" />}
    </g>
    {field && <path className="go" d="M168 54V14M157 25L168 14L179 25" />}
  </svg>
);

function Choice({ on, title, line, art, onPick }: { on: boolean; title: string; line?: string; art: ReactNode; onPick: () => void }) {
  return (
    <button type="button" className="ph-choice" aria-pressed={on} onClick={onPick}>
      <span className="art">{art}</span>
      <b>{title}</b>
      {line && <small>{line}</small>}
    </button>
  );
}

/** a real match, taken by hand: retake them when a field changes */
const picture = (game: GameId, of: 'game' | MatchView): string => `${import.meta.env.BASE_URL}setup/${game}-${of}.webp`;

const TITLES = ['Pick a game', 'How do you want to drive?', 'Which way is forward?', 'Your buttons'];
const SUBS = ['You can switch any time.', 'You can change this any time in Settings.', 'What pushing the stick up does. Field-centric is easier to start with.', 'Move any of them later in Settings.'];

export function PhoneSetup({
  settings,
  onChange,
  onGame,
  onTutorial,
  onDone,
}: {
  settings: GameSettings;
  onChange: (s: GameSettings) => void;
  onGame: (g: GameId) => void;
  /** absent for a game with no tutorial */
  onTutorial?: () => void;
  /** finished or skipped: to Home */
  onDone: () => void;
}) {
  const [step, setStep] = useState(0);
  const [camera, setCamera] = useState(getCameraPref);
  const [controller, setController] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  // a new page is heard from its question
  useEffect(() => heading.current?.focus(), [step]);
  const { assists, game } = settings;
  const build = touchBuild(settings);
  const has3d = !!moduleFor(game).scene;
  const preset = touchPresetOf(settings.mobileLayout, game, build);
  const isEasy = assists.autoIntake && preset === 'simple';
  // the line says Shoot only where the pad draws it: auto fire takes the button away
  const shoots = visibleTouchButtons(game, build).some((b) => b.action === 'fire');
  const last = step === TITLES.length - 1;
  return (
    <main className="ph-setup">
      <div className="ph-setup-head">
        <div>
          <h1 ref={heading} tabIndex={-1}>
            {TITLES[step]}
          </h1>
          <p>{SUBS[step]}</p>
        </div>
        <span>
          Step {step + 1} of {TITLES.length}
        </span>
      </div>
      <div className={`ph-setup-body${last ? ' last' : ''}`}>
        {step === 0 &&
          visibleGames().map((g) => (
            <Choice key={g.id} on={g.id === game} title={seasonFor(g.id).name} line={GAME_LINE[g.id]} art={<img src={picture(g.id, 'game')} alt="" />} onPick={() => g.id !== game && onGame(g.id)} />
          ))}
        {step === 1 && (
          <>
            <Choice
              on={!controller && isEasy}
              title="Easy"
              line={`Two sticks${shoots ? ' and Shoot' : ''}. The robot picks pieces up by itself.`}
              art={<PadPicture settings={easy(settings)} />}
              onPick={() => {
                setController(false);
                onChange(easy(settings));
              }}
            />
            <Choice
              on={!controller && preset === 'all'}
              title="All controls"
              line="Every button your robot has, on screen from the start."
              art={<PadPicture settings={all(settings)} />}
              onPick={() => {
                setController(false);
                onChange(all(settings));
              }}
            />
            <Choice
              on={controller}
              title="Controller"
              line="Connect one by Bluetooth. The touch buttons go away."
              art={<PadArt />}
              onPick={() => {
                setController(true);
                onChange(easy(settings));
              }}
            />
          </>
        )}
        {step === 2 && (
          <>
            <Choice
              on={assists.fieldCentric}
              title="Field-centric"
              line="Up is always up the field, whichever way the robot faces."
              art={<ForwardArt field />}
              onPick={() => onChange(withAssists(settings, { fieldCentric: true }))}
            />
            <Choice
              on={!assists.fieldCentric}
              title="Robot-centric"
              line="Up is the way the robot’s front points, like driving a car."
              art={<ForwardArt field={false} />}
              onPick={() => onChange(withAssists(settings, { fieldCentric: false }))}
            />
          </>
        )}
        {last && (
          <>
            <div>
              <PadPicture settings={settings} />
              {controller && <p>Turn it on in your phone’s Bluetooth settings, then press any button on it.</p>}
            </div>
            <div>
              <ThumbPicks settings={settings} onChange={onChange} />
              <div className="ph-cams" role="group" aria-label="Camera">
                {matchViews(has3d).map(({ v, t }) => (
                  <Choice
                    key={v}
                    on={v === matchViewOf(camera, has3d)}
                    title={t}
                    art={<img src={picture(game, v)} alt="" />}
                    onPick={() => {
                      setCameraPref(v);
                      setCamera(v);
                    }}
                  />
                ))}
              </div>
            </div>
          </>
        )}
      </div>
      <div className="ph-setup-foot">
        {step > 0 && (
          <button className="ds-btn back" onClick={() => setStep(step - 1)} aria-label="Back">
            <span aria-hidden="true">←</span>
          </button>
        )}
        {!last ? (
          <>
            <button className="ds-btn skip" onClick={onDone}>
              Skip
            </button>
            <button className="ds-btn primary go" onClick={() => setStep(step + 1)}>
              Next
            </button>
          </>
        ) : (
          <>
            {onTutorial && (
              <button className="ds-btn skip" onClick={onTutorial}>
                Start the tutorial
              </button>
            )}
            <button className="ds-btn primary go" onClick={onDone}>
              Play
            </button>
          </>
        )}
      </div>
    </main>
  );
}

import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { GameSettings } from '../types';
import type { GameId } from '../games/types';
import { getCameraPref, setCameraPref } from '../games/biobuzz/graphics/store';
import { moduleFor } from '../games';
import { visibleGames } from '../seasonVisibility';
import { seasonFor } from '../seasons';
import { PadPicture, Pick, ThumbPicks, touchBuild } from './PhoneConfigure';
import { matchViewOf, matchViews, type MatchView } from './matchView';
import { touchPresetOf, visibleTouchButtons, withTouchPreset } from './mobileActions';
import { withAssists } from './sandboxKept';

/**
 * FIRST-TIME SETUP ON A PHONE (owner, approved 2026-12-26): a game, how to drive, then your buttons.
 * A pick applies at once, so Skip keeps what was picked and the defaults for the rest; a new phone's
 * default is Easy (`App.tsx`). Run again from Settings, nothing changes until something is picked.
 * `setupPending` (`phoneSetupStore.ts`) says who sees it.
 */

const GAME_LINE: Record<GameId, string> = {
  biobuzz: 'FTC 2026–27 season, in 3D',
  decode: 'FTC 2025–26 season',
  chain: '2026 CAD competition game',
};

/** Easy: field-centric, auto intake and the Simple buttons, as one answer */
const easy = (s: GameSettings): GameSettings => ({
  ...withAssists(s, { fieldCentric: true, autoIntake: true }),
  mobileLayout: withTouchPreset(s.mobileLayout, 'simple'),
});
const all = (s: GameSettings): GameSettings => ({ ...s, mobileLayout: withTouchPreset(s.mobileLayout, 'all') });

const PadArt = () => (
  <svg viewBox="0 0 200 100" aria-hidden="true">
    <path d="M55 20h90c24 0 38 22 38 48 0 13-6 18-13 18-11 0-18-22-33-22H63c-15 0-22 22-33 22-7 0-13-5-13-18 0-26 14-48 38-48z" />
    <circle cx="74" cy="42" r="8" />
    <circle cx="126" cy="42" r="8" />
  </svg>
);

function Choice({ on, title, line, art, onPick }: { on: boolean; title: string; line: string; art: ReactNode; onPick: () => void }) {
  return (
    <button type="button" className="ph-choice" aria-pressed={on} onClick={onPick}>
      <span className="art">{art}</span>
      <b>{title}</b>
      <small>{line}</small>
    </button>
  );
}

/** a real match, taken by hand: retake them when a field changes */
const picture = (game: GameId): string => `${import.meta.env.BASE_URL}setup/${game}-game.webp`;

const TITLES = ['Pick a game', 'How do you want to drive?', 'Your buttons'];
const SUBS = ['You can switch any time.', 'You can change this any time in Settings.', 'Move any of them later in Settings.'];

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
  const isEasy = assists.fieldCentric && assists.autoIntake && preset === 'simple';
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
            <Choice key={g.id} on={g.id === game} title={seasonFor(g.id).name} line={GAME_LINE[g.id]} art={<img src={picture(g.id)} alt="" />} onPick={() => g.id !== game && onGame(g.id)} />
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
        {last && (
          <>
            <div>
              <PadPicture settings={settings} />
              {controller && <p>Turn it on in your phone’s Bluetooth settings, then press any button on it.</p>}
            </div>
            <div>
              <ThumbPicks settings={settings} onChange={onChange} />
              <Pick<MatchView>
                label="Camera"
                value={matchViewOf(camera, has3d)}
                options={matchViews(has3d)}
                onPick={(c) => {
                  setCameraPref(c);
                  setCamera(c);
                }}
              />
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

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { livePadBinds, keyLabel, padBindLabel, type KeyAction, type PadAction } from '../input/bindings';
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
import { ACTION_LABELS } from './controlsLayout';
import { pickPreset } from './Menu';
import { RobotPicker } from './RobotPicker';
import { useCoarsePointer } from './useCoarsePointer';

/**
 * FIRST-TIME SETUP: a game, a robot, which way is forward, the controls; a phone is also asked how to drive
 * (owner, approved 2026-12-26 for a phone; every device since 2026-12-28, "onboard onto the game"). A phone's
 * is in Home's place, any other device's in Play's, so the site still opens on Home. A pick applies at once,
 * so Skip keeps what was picked and the defaults for the rest. Run again from Configure, nothing changes until
 * something is picked. `setupPending` (`setupStore.ts`) says who sees it.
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

/** the cameras' are a real match, taken by hand: retake them when a field changes */
const picture = (game: GameId, of: 'game' | MatchView): string => `${import.meta.env.BASE_URL}setup/${game}-${of === 'overhead' ? 'auto' : of}.webp`;

/** a "Pick a game" picture, drawn by `scripts/setup-art`: near square, or a strip where a narrow window stacks the
    cards (`phone-start.css`), which a phone's own layout never does */
function GamePicture({ game, phone }: { game: GameId; phone: boolean }) {
  return (
    <picture>
      {!phone && <source media="(max-width: 720px)" srcSet={`${import.meta.env.BASE_URL}setup/${game}-game-wide.webp`} />}
      <img src={picture(game, 'game')} alt="" />
    </picture>
  );
}

type Step = 'game' | 'robot' | 'drive' | 'forward' | 'buttons' | 'keys';
const STEPS: Record<Step, { title: string; sub: string }> = {
  game: { title: 'Pick a game', sub: 'You can switch any time.' },
  robot: { title: 'Pick a robot', sub: 'Every one can play ranked. You can change any part of it later.' },
  drive: { title: 'How do you want to drive?', sub: 'You can change this any time in Settings.' },
  forward: { title: 'Which way is forward?', sub: 'What pushing the stick up does. Field-centric is easier to start with.' },
  buttons: { title: 'Your buttons', sub: 'Move any of them later in Settings.' },
  keys: { title: 'Your controls', sub: 'Change any of them later in Configure.' },
};

/** the keys and the controller's buttons for this robot: driving, then each mechanism it has, as bound now */
function ControlsTable({ settings }: { settings: GameSettings }) {
  const { bindings, game } = settings;
  const { pad } = bindings;
  const [drive, turn] = pad.driveStick === 'left' ? ['Left stick', 'Right stick'] : ['Right stick', 'Left stick'];
  const keys = (...of: KeyAction[]): string[] => of.flatMap((a) => bindings.keys[a].slice(0, 1).map(keyLabel));
  const own = visibleTouchButtons(game, touchBuild(settings)).filter((b) => b.action in pad.buttons);
  const rows: { label: string; keys: string[]; pad: string[] }[] = [
    { label: 'Drive', keys: keys('driveUp', 'driveLeft', 'driveDown', 'driveRight'), pad: [drive] },
    { label: 'Turn', keys: keys('rotateCCW', 'rotateCW'), pad: pad.turnWith === 'triggers' ? ['LT', 'RT'] : [turn] },
    ...own.map((b) => ({
      label: ACTION_LABELS[b.action],
      keys: keys(b.action),
      pad: livePadBinds(pad, b.action as PadAction).slice(0, 1).map(padBindLabel),
    })),
  ];
  const caps = (list: string[]) => (list.length ? list.map((k) => <kbd key={k} className="ds-key fixed">{k}</kbd>) : 'None');
  return (
    <table className="ph-setup-keys">
      <thead>
        <tr>
          <th scope="col">
            <span className="ds-sr">Control</span>
          </th>
          <th scope="col">Keyboard</th>
          <th scope="col">Controller</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.label}>
            <th scope="row">{r.label}</th>
            <td>{caps(r.keys)}</td>
            <td>{caps(r.pad)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function FirstSetup({
  phone,
  settings,
  onChange,
  onGame,
  onTutorial,
  onDone,
}: {
  /** a phone held sideways: its own sizes, and its touch buttons */
  phone: boolean;
  settings: GameSettings;
  onChange: (s: GameSettings) => void;
  onGame: (g: GameId) => void;
  /** absent for a game with no tutorial */
  onTutorial?: () => void;
  /** finished or skipped: to the page it stood in for */
  onDone: () => void;
}) {
  const [at, setAt] = useState(0);
  const touch = useCoarsePointer();
  const steps: Step[] = phone ? ['game', 'robot', 'drive', 'forward', 'buttons'] : ['game', 'robot', 'forward', touch ? 'buttons' : 'keys'];
  const step = steps[at];
  const [camera, setCamera] = useState(getCameraPref);
  const [controller, setController] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  // a new page is heard from its question
  useEffect(() => heading.current?.focus(), [step]);
  const { assists, game } = settings;
  const build = touchBuild(settings);
  const has3d = !!moduleFor(game).scene;
  const cams = matchViews(has3d, touch);
  const preset = touchPresetOf(settings.mobileLayout, game, build);
  const isEasy = assists.autoIntake && preset === 'simple';
  // the line says Shoot only where the pad draws it: auto fire takes the button away
  const shoots = visibleTouchButtons(game, build).some((b) => b.action === 'fire');
  const last = at === steps.length - 1;
  return (
    <main className={phone ? 'ph-setup' : 'ph-setup wide'}>
      <div className="ph-setup-head">
        <div>
          <h1 ref={heading} tabIndex={-1}>
            {STEPS[step].title}
          </h1>
          <p>{STEPS[step].sub}</p>
        </div>
        <span>
          Step {at + 1} of {steps.length}
        </span>
      </div>
      <div className={`ph-setup-body${last ? ' last' : ''}${step === 'robot' ? ' robots' : ''}`}>
        {step === 'game' &&
          visibleGames().map((g) => (
            <Choice key={g.id} on={g.id === game} title={seasonFor(g.id).name} line={GAME_LINE[g.id]} art={<GamePicture game={g.id} phone={phone} />} onPick={() => g.id !== game && onGame(g.id)} />
          ))}
        {step === 'robot' && (
          <RobotPicker spec={settings.spec} game={game} alliance={settings.alliance} onStage onPick={(p) => pickPreset(settings, onChange, p)} />
        )}
        {step === 'drive' && (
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
        {step === 'forward' && (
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
              {step === 'keys' ? <ControlsTable settings={settings} /> : <PadPicture settings={settings} />}
              {controller && <p>Turn it on in your phone’s Bluetooth settings, then press any button on it.</p>}
            </div>
            {(step !== 'keys' || cams.length > 0) && (
              <div>
                {step === 'keys' ? <h2>Camera</h2> : <ThumbPicks settings={settings} onChange={onChange} />}
                <div className="ph-cams" role="group" aria-label="Camera">
                  {cams.map(({ v, t }) => (
                    <Choice
                      key={v}
                      on={v === matchViewOf(camera, has3d, touch)}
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
            )}
          </>
        )}
      </div>
      <div className="ph-setup-foot">
        {at > 0 && (
          <button className="ds-btn back" onClick={() => setAt(at - 1)} aria-label="Back">
            <span aria-hidden="true">←</span>
          </button>
        )}
        {!last ? (
          <>
            <button className="ds-btn skip" onClick={onDone}>
              Skip
            </button>
            <button className="ds-btn primary go" onClick={() => setAt(at + 1)}>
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

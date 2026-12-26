import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { GameSettings } from '../types';
import type { GameId } from '../games/types';
import { getCameraPref, setCameraPref } from '../games/biobuzz/graphics/store';
import { moduleFor } from '../games';
import { visibleGames } from '../seasonVisibility';
import { seasonFor } from '../seasons';
import { PadPicture, ThumbPicks, sizeOf } from './PhoneConfigure';
import { matchViewOf, matchViews, type MatchView } from './matchView';
import { withAssists } from './sandboxKept';

/**
 * FIRST-TIME SETUP ON A PHONE (owner, approved 2026-12-25): one choice per page with a picture of each
 * answer, then an offer to start the tutorial. A pick applies at once, so Skip keeps what was picked and
 * the defaults for the rest. `setupPending` (`phoneSetup.ts`) says who sees it.
 */

const GAME_LINE: Record<GameId, string> = {
  biobuzz: 'FTC 2026–27 season, in 3D',
  decode: 'FTC 2025–26 season',
  chain: '2026 CAD competition game',
};

/* the stick and driving help pictures are drawn on the field's dark ground, 326x120 */
const Bot = ({ x, y }: { x: number; y: number }) => (
  <g transform={`translate(${x} ${y})`}>
    <rect className="bot" x="-17" y="-17" width="34" height="34" rx="4" />
    <path className="nose" d="M0-8 8 0 0 8" />
  </g>
);
const Stick = () => (
  <>
    <circle className="ring" cx="68" cy="64" r="32" />
    <circle className="knob" cx="68" cy="50" r="14" />
  </>
);
const PIECES = [222, 242, 262].map((x) => <circle key={x} fill="#f0d060" cx={x} cy="60" r="9" />);

function Choice({ on, title, line, art, onPick }: { on: boolean; title: string; line: string; art: ReactNode; onPick: () => void }) {
  return (
    <button type="button" className="ph-choice" aria-pressed={on} onClick={onPick}>
      {typeof art === 'string' ? (
        <img src={art} alt="" />
      ) : (
        <svg viewBox="0 0 326 120" aria-hidden="true">
          {art}
        </svg>
      )}
      <span>
        <b>{title}</b>
        <small>{line}</small>
      </span>
      {on && (
        <svg className="tick" width="26" height="26" viewBox="0 0 26 26" aria-hidden="true">
          <circle cx="13" cy="13" r="13" />
          <path d="M8 13.5 11.5 17 18 9.5" />
        </svg>
      )}
    </button>
  );
}

/** a real match, taken by hand: retake them when a field or its cameras change */
const picture = (game: GameId, of: 'game' | MatchView): string => `${import.meta.env.BASE_URL}setup/${game}-${of}.webp`;

const STEPS = 5;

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
  const heading = useRef<HTMLHeadingElement>(null);
  // a new page starts at its top, and a screen reader hears its question
  useEffect(() => {
    heading.current?.focus();
    heading.current?.closest('.ph-setup-body')?.scrollTo(0, 0);
  }, [step]);
  const { assists, game, mobileLayout } = settings;
  const fires = moduleFor(game).offersAutoFire !== false;
  const has3d = !!moduleFor(game).scene;
  const view = matchViewOf(camera, has3d);
  const pickCamera = (c: MatchView): void => {
    setCameraPref(c);
    setCamera(c);
  };
  // auto intake and auto fire are one question here, and two switches in Configure
  const pickHelp = (on: boolean): void => onChange(withAssists(settings, { autoIntake: on, ...(fires ? { autoFire: on } : {}) }));

  const pages: { title: string; sub: string; body: ReactNode }[] = [
    {
      title: 'Pick a game',
      sub: 'You can switch any time.',
      body: visibleGames().map((g) => (
        <Choice key={g.id} on={g.id === game} title={seasonFor(g.id).name} line={GAME_LINE[g.id]} art={picture(g.id, 'game')} onPick={() => g.id !== game && onGame(g.id)} />
      )),
    },
    {
      title: 'How should the stick work?',
      sub: 'Both robots below are facing right.',
      body: (
        <>
          <Choice
            on={assists.fieldCentric}
            title="Field-centric"
            line="Push up and the robot goes up the screen. Easiest to learn."
            art={
              <>
                <Stick />
                <path className="way" d="M210 70V22" />
                <circle className="end" cx="210" cy="16" r="6" />
                <Bot x={210} y={86} />
              </>
            }
            onPick={() => onChange(withAssists(settings, { fieldCentric: true }))}
          />
          <Choice
            on={!assists.fieldCentric}
            title="Robot-centric"
            line="Push up and the robot goes the way it’s facing."
            art={
              <>
                <Stick />
                <path className="way" d="M224 64H290" />
                <circle className="end" cx="298" cy="64" r="6" />
                <Bot x={196} y={64} />
              </>
            }
            onPick={() => onChange(withAssists(settings, { fieldCentric: false }))}
          />
        </>
      ),
    },
    {
      title: fires ? 'Pick up and shoot for you?' : 'Pick up pieces for you?',
      sub: fires ? 'These are called auto intake and auto fire.' : 'This is called auto intake.',
      body: (
        <>
          <Choice
            on={assists.autoIntake && (!fires || assists.autoFire)}
            title={fires ? 'Yes, do it for me' : 'Yes, pick up for me'}
            line={fires ? 'Your robot takes the pieces you drive into and shoots when it can score. Easiest to learn.' : 'Drive into pieces and your robot takes them. Easiest to learn.'}
            art={
              <>
                <Bot x={120} y={60} />
                <path className="way" d="M144 60H192" />
                <circle className="end" cx="200" cy="60" r="6" />
                {PIECES}
              </>
            }
            onPick={() => pickHelp(true)}
          />
          <Choice
            on={!assists.autoIntake && !(fires && assists.autoFire)}
            title="No, I’ll do it"
            line={fires ? 'You hold a button to pick up and another to shoot.' : 'You hold an Intake button to pick up.'}
            art={
              <>
                <circle className="press" cx="52" cy="60" r="28" />
                <text x="52" y="60">
                  Intake
                </text>
                <Bot x={120} y={60} />
                <path className="way" d="M144 60H192" />
                <circle className="end" cx="200" cy="60" r="6" />
                {PIECES}
              </>
            }
            onPick={() => pickHelp(false)}
          />
        </>
      ),
    },
    {
      title: 'How do you want to see the match?',
      sub: 'Your phone will be sideways when you play.',
      body: (
        <>
          <Choice on={view === 'auto'} title="Whole field" line="See everything from above." art={picture(game, 'auto')} onPick={() => pickCamera('auto')} />
          {has3d ? (
            <Choice on={view === 'driver'} title="Driver perspective" line="Stand at the side of the field, like at a real match." art={picture(game, 'driver')} onPick={() => pickCamera('driver')} />
          ) : (
            <Choice on={view === 'chase'} title="Follow robot" line="The view stays close to your robot." art={picture(game, 'chase')} onPick={() => pickCamera('chase')} />
          )}
        </>
      ),
    },
    {
      title: 'Set up your thumbs',
      sub: 'The picture changes as you pick.',
      body: (
        <>
          <PadPicture settings={settings} />
          <ThumbPicks settings={settings} onChange={onChange} />
          <p>You can drag each button where you want it later, in Configure.</p>
        </>
      ),
    },
  ];
  const done = step === STEPS;
  const help = [assists.autoIntake && 'intake', fires && assists.autoFire && 'fire'].filter(Boolean).join(' and ');
  const picked: [string, string][] = [
    ['Game', seasonFor(game).name],
    ['Drive style', assists.fieldCentric ? 'Field-centric' : 'Robot-centric'],
    ['Driving help', help ? `Auto ${help} on` : 'Off'],
    ['Match view', matchViews(has3d).find((o) => o.v === view)!.t],
    ['Thumbs', `Drive ${mobileLayout.rightDrive ? 'right' : 'left'}, ${sizeOf(mobileLayout.scale).toLowerCase()}`],
  ];
  return (
    <main className="ph-setup">
      <div className="ph-setup-top">
        {step > 0 ? (
          <button className="ds-btn ph-key" onClick={() => setStep(step - 1)} aria-label="Back">
            <span aria-hidden="true">←</span>
          </button>
        ) : (
          <span className="ph-key" />
        )}
        {!done && (
          <>
            <div className="ph-setup-steps" role="img" aria-label={`Step ${step + 1} of ${STEPS}`}>
              {pages.map((p, i) => (
                <i key={p.title} className={i <= step ? 'on' : undefined} />
              ))}
            </div>
            <button className="ph-setup-skip" onClick={onDone}>
              Skip
            </button>
          </>
        )}
      </div>
      <div className="ph-setup-head">
        <h1 ref={heading} tabIndex={-1}>
          {done ? 'You’re ready to drive' : pages[step].title}
        </h1>
        <p>{done ? 'Here’s what you picked. Change it any time in Configure.' : pages[step].sub}</p>
      </div>
      <div className="ph-setup-body">
        {done ? (
          <>
            <dl className="ds-panel">
              {picked.map(([k, v]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
            {onTutorial && (
              <section className="ds-panel">
                <h2>New to DSIM?</h2>
                <p>The tutorial teaches the controls and scoring in a few minutes.</p>
              </section>
            )}
          </>
        ) : (
          pages[step].body
        )}
      </div>
      <div className="ph-setup-foot">
        {!done ? (
          <button className="ds-btn primary ph-go" onClick={() => setStep(step + 1)}>
            {step === STEPS - 1 ? 'Finish' : 'Next'}
          </button>
        ) : (
          <>
            {onTutorial && (
              <button className="ds-btn primary ph-go" onClick={onTutorial}>
                Start the tutorial
              </button>
            )}
            <button className={onTutorial ? 'ds-btn ph-btn' : 'ds-btn primary ph-go'} onClick={onDone}>
              Go to Home
            </button>
          </>
        )}
      </div>
    </main>
  );
}

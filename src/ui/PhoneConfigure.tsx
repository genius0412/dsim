import { useEffect, useState, type ReactNode } from 'react';
import type { GameSettings } from '../types';
import type { GameId } from '../games/types';
import { getCameraPref, setCameraPref, subscribeCameraPref } from '../games/biobuzz/graphics/store';
import { matchViewOf, matchViews } from './matchView';
import { moduleFor } from '../games';
import { importerEnabled, visibleGames } from '../seasonVisibility';
import { seasonFor } from '../seasons';
import type { ConfigureSection } from './Configure';
import { packTouchControls, visibleTouchButtons, withDriveThumb } from './mobileActions';
import { PhonePick } from './PhonePick';
import { usePad } from './usePad';
import { buildParts } from './robotLabels';
import { withAssists } from './sandboxKept';

/**
 * CONFIGURE ON A PHONE (owner, approved 2026-12-25): a list, and a page of its own for each entry, over the
 * bottom bar. The pages other than Controls are the desktop's own sections (`Configure.tsx`). The robot
 * builder is not here: it is held sideways and has its own page.
 */

/** the top of a phone's menu page: Back when there is somewhere to go up to, the name, and one control */
export function PhoneBar({ title, sub, onBack, back = '←', children }: { title: string; sub?: ReactNode; onBack?: () => void; back?: ReactNode; children?: ReactNode }) {
  return (
    <div className="ph-bar">
      {onBack && (
        <button className="ds-btn ph-key" onClick={onBack} aria-label="Back">
          {back}
        </button>
      )}
      {sub ? (
        <div className="ph-bar-name">
          <h1>{title}</h1>
          <small>{sub}</small>
        </div>
      ) : (
        <h1>{title}</h1>
      )}
      {children}
    </div>
  );
}

const ICONS = {
  controls: (
    <>
      <rect x="2" y="5" width="20" height="14" rx="3" />
      <circle cx="7.5" cy="13" r="2" />
      <circle cx="16.5" cy="13" r="2" />
    </>
  ),
  controller: (
    <>
      <rect x="2" y="6" width="20" height="12" rx="5" />
      <path d="M6 12h4M8 10v4M15.5 13h.01M18 11h.01" />
    </>
  ),
  audio: <path d="M4 9v6h4l5 4V5L8 9zM17 9a4 4 0 0 1 0 6" />,
  graphics: <path d="M12 2.5l8.5 4.7v9.6L12 21.5l-8.5-4.7V7.2zM3.5 7.2L12 12l8.5-4.8M12 12v9.5" />,
  network: <path d="M2.5 9a14 14 0 0 1 19 0M6 12.8a9 9 0 0 1 12 0M9.3 16.4a4.2 4.2 0 0 1 5.4 0M12 20h.01" />,
  tutorial: <path d="M6 4l13 8-13 8z" />,
  setup: <path d="M4 7h16M4 12h16M4 17h10M17 15v4M15 17h4" />,
};

function Row({ icon, label, hint, onClick }: { icon: keyof typeof ICONS; label: string; hint: string; onClick: () => void }) {
  return (
    <button className="ph-item" onClick={onClick}>
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {ICONS[icon]}
      </svg>
      <span>
        <b>{label}</b>
        <small>{hint}</small>
      </span>
      <i aria-hidden="true">›</i>
    </button>
  );
}

export function PhoneConfigureList({
  settings,
  onSection,
  onGame,
  onTutorial,
  onSetup,
}: {
  settings: GameSettings;
  onSection: (s: ConfigureSection) => void;
  onGame: (g: GameId) => void;
  onTutorial?: () => void;
  /** run first-time setup again */
  onSetup: () => void;
}) {
  const games = visibleGames();
  const spec = settings.spec;
  return (
    <>
      <PhoneBar title="Configure">
        {games.length > 1 && (
          <PhonePick
            label="Game"
            value={settings.game}
            options={games.map((g) => ({ value: g.id, label: seasonFor(g.id).name }))}
            onChange={(g) => onGame(g as GameId)}
          />
        )}
      </PhoneBar>
      <section className="ds-panel ph-robot" aria-label="Robot">
        <div>
          <b>{spec.name || 'Unnamed'}</b>
          <small>{buildParts(spec, settings.game).map((p) => p.value).join(' · ')}</small>
        </div>
        <button className="ds-btn primary ph-key" onClick={() => onSection('robot')}>
          Edit robot
        </button>
      </section>
      <nav className="ds-panel" aria-label="Configure sections">
        <Row icon="controls" label="Controls" hint="Thumbs, driving help, match view" onClick={() => onSection('controls')} />
        <Row icon="controller" label="Controller" hint="Buttons, sticks, triggers" onClick={() => onSection('controller')} />
        <Row icon="audio" label="Audio and visual" hint="Sounds, voice, theme" onClick={() => onSection('audio')} />
        {/* only a game with a 3D view has anything to set there */}
        {moduleFor(settings.game).scene && (
          <Row icon="graphics" label="Graphics" hint="3D quality, frame rate" onClick={() => onSection('graphics')} />
        )}
        <Row
          icon="network"
          label="Network"
          hint={importerEnabled() ? 'Prediction, imported robots' : 'Online prediction'}
          onClick={() => onSection('network')}
        />
      </nav>
      <div className="ds-panel">
        {onTutorial && <Row icon="tutorial" label="Play the tutorial" hint="Learn the controls in a few minutes" onClick={onTutorial} />}
        <Row icon="setup" label="Run first-time setup again" hint="Game, driving help, view, thumbs" onClick={onSetup} />
      </div>
    </>
  );
}

/** one setting: its name, and its choices beside it */
export function Pick<T extends string | number | boolean>({
  label,
  value,
  options,
  onPick,
}: {
  label: string;
  value: T;
  options: readonly { v: T; t: string }[];
  onPick: (v: T) => void;
}) {
  return (
    <div className="ph-set" role="group" aria-label={label}>
      <span aria-hidden="true">{label}</span>
      <div>
        {options.map((o) => (
          <button key={String(o.v)} className="ph-seg" aria-pressed={o.v === value} onClick={() => onPick(o.v)}>
            {o.t}
          </button>
        ))}
      </div>
    </div>
  );
}

const SIZES = [
  { v: 0.85, t: 'Small' },
  { v: 1, t: 'Medium' },
  { v: 1.15, t: 'Large' },
] as const;
/** the size a stored scale is nearest to */
const nearest = (scale: number): (typeof SIZES)[number] => SIZES.reduce((a, b) => (Math.abs(b.v - scale) < Math.abs(a.v - scale) ? b : a));
export const sizeOf = (scale: number): string => nearest(scale).t;
const ON_OFF = [
  { v: true, t: 'On' },
  { v: false, t: 'Off' },
] as const;

/** the player's own pad, drawn by the match's own packer, so it moves with every choice under it */
export function PadPicture({ settings }: { settings: GameSettings }) {
  const w = Math.max(screen.width, screen.height);
  const h = Math.min(screen.width, screen.height);
  const { assists, game, spec } = settings;
  const autoFire = assists.autoFire && moduleFor(game).offersAutoFire !== false;
  const p = packTouchControls(visibleTouchButtons(game, { ...assists, autoFire, spec }), settings.mobileLayout, { w, h });
  return (
    <svg className="ph-pad" viewBox={`0 0 ${w} ${h}`} role="img" aria-label={`The ${settings.mobileLayout.rightDrive ? 'right' : 'left'} thumb drives, the other turns`}>
      <rect className="field" x={(w - h) / 2 + 12} y={12} width={h - 24} height={h - 24} />
      {p.buttons.map((b) => (
        <circle key={b.button.action} className={b.button.primary ? 'main' : undefined} cx={b.x} cy={b.y} r={b.size / 2} />
      ))}
      {(['drive', 'turn'] as const).map((k) => (
        <g key={k}>
          <circle cx={p[k].x} cy={p[k].y} r={p[k].size / 2} />
          <text x={p[k].x} y={p[k].y} fontSize={w / 28} textAnchor="middle" dominantBaseline="central">
            {k === 'drive' ? 'Drive' : 'Turn'}
          </text>
        </g>
      ))}
    </svg>
  );
}

/** which thumb drives, and how big the buttons are */
export function ThumbPicks({ settings, onChange }: { settings: GameSettings; onChange: (s: GameSettings) => void }) {
  const layout = settings.mobileLayout;
  return (
    <>
      <Pick
        label="Drive with"
        value={!!layout.rightDrive}
        options={[
          { v: false, t: 'Left thumb' },
          { v: true, t: 'Right thumb' },
        ]}
        onPick={(right) => onChange({ ...settings, mobileLayout: withDriveThumb(layout, right) })}
      />
      <Pick<number>
        label="Button size"
        value={nearest(layout.scale).v}
        options={SIZES}
        onPick={(scale) => onChange({ ...settings, mobileLayout: { ...layout, scale } })}
      />
    </>
  );
}

/** Controller: is one on, then its settings (`ControlsSection`, `padOnly`), which can be read with none connected */
export function PhoneController({ binds }: { binds: ReactNode }) {
  const pad = usePad();
  return (
    <>
      <p className="ds-hint" role="status">
        {pad
          ? 'Controller connected. The touch controls are hidden in matches while it is.'
          : 'No controller found. Connect one in your phone’s Bluetooth settings, then press any button on it.'}
      </p>
      {binds}
    </>
  );
}

/** Controls: the touch pad, the match view and the driving help */
export function PhoneControls({
  settings,
  onChange,
  onMove,
}: {
  settings: GameSettings;
  onChange: (s: GameSettings) => void;
  /** open the layout editor on the field */
  onMove: () => void;
}) {
  const [camera, setCamera] = useState(getCameraPref);
  useEffect(() => subscribeCameraPref(setCamera), []);
  const { assists } = settings;
  const has3d = !!moduleFor(settings.game).scene;
  return (
    <>
      <section className="ds-panel">
        <div className="ds-panel-h">
          <h2 className="ds-panel-title">Touch controls</h2>
        </div>
        <div className="ds-panel-body stack">
          <PadPicture settings={settings} />
          <ThumbPicks settings={settings} onChange={onChange} />
          <button className="ds-btn ph-btn" onClick={onMove}>
            Move the buttons
          </button>
        </div>
      </section>
      <section className="ds-panel">
        <div className="ds-panel-h">
          <h2 className="ds-panel-title">Match view</h2>
        </div>
        <div className="ds-panel-body stack">
          <Pick
            label="Camera"
            value={matchViewOf(camera, has3d)}
            options={matchViews(has3d)}
            onPick={setCameraPref}
          />
        </div>
      </section>
      <section className="ds-panel">
        <div className="ds-panel-h">
          <h2 className="ds-panel-title">Driving</h2>
        </div>
        <div className="ds-panel-body stack">
          <Pick
            label="Drive style"
            value={assists.fieldCentric}
            options={[
              { v: true, t: 'Field-centric' },
              { v: false, t: 'Robot-centric' },
            ]}
            onPick={(fieldCentric) => onChange(withAssists(settings, { fieldCentric }))}
          />
          <Pick label="Auto intake" value={assists.autoIntake} options={ON_OFF} onPick={(autoIntake) => onChange(withAssists(settings, { autoIntake }))} />
          {moduleFor(settings.game).offersAutoFire !== false && (
            <Pick label="Auto fire" value={assists.autoFire} options={ON_OFF} onPick={(autoFire) => onChange(withAssists(settings, { autoFire }))} />
          )}
        </div>
      </section>
    </>
  );
}

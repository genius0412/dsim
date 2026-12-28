import { useEffect, useState, type ComponentProps, type ReactNode } from 'react';
import type { GameSettings } from '../types';
import { getCameraPref, setCameraPref, subscribeCameraPref } from '../games/biobuzz/graphics/store';
import { matchViewOf, matchViews } from './matchView';
import { moduleFor } from '../games';
import {
  hideableTouchButtons,
  packTouchControls,
  touchPresetOf,
  visibleTouchButtons,
  withDriveThumb,
  withTouchHidden,
  withTouchPreset,
  type TouchBuild,
} from './mobileActions';
import { usePad } from './usePad';
import { withAssists } from './sandboxKept';
import { fetchGlobalStats, type GlobalStats } from '../net/api';
import { gameServerConfigured } from '../net/env';
import { FootBody } from './AppShell';
import { YearButton, type HomeMenu } from './HomeMenu';
import { SocialLinks } from './SocialLinks';

/**
 * SETTINGS ON A PHONE (owner, approved 2026-12-26): the sections are side tabs in `PhonePage`. Controls,
 * Controller and About are drawn here; the others are the desktop's own sections (`Configure.tsx`).
 */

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
  { v: 1.3, t: 'Extra' },
] as const;
/** the size a stored scale is nearest to */
const nearest = (scale: number): (typeof SIZES)[number] => SIZES.reduce((a, b) => (Math.abs(b.v - scale) < Math.abs(a.v - scale) ? b : a));
export const sizeOf = (scale: number): string => nearest(scale).t;
/** what the match's touch buttons are decided from, with the settings on screen */
export const touchBuild = ({ assists, game, spec }: GameSettings): TouchBuild => ({
  ...assists,
  autoFire: assists.autoFire && moduleFor(game).offersAutoFire !== false,
  spec,
});

/** the player's own pad, drawn by the match's own packer, so it moves with every choice under it */
export function PadPicture({ settings }: { settings: GameSettings }) {
  const w = Math.max(screen.width, screen.height);
  const h = Math.min(screen.width, screen.height);
  const p = packTouchControls(visibleTouchButtons(settings.game, touchBuild(settings), settings.mobileLayout), settings.mobileLayout, { w, h });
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

/** a setting that is on or off: the whole row is the target */
function Switch({ label, note, on, onFlip }: { label: string; note?: string; on: boolean; onFlip: (on: boolean) => void }) {
  return (
    <button type="button" role="switch" className="ph-switch" aria-checked={on} onClick={() => onFlip(!on)}>
      <span>
        {label}
        {note && <small>{note}</small>}
      </span>
      <i aria-hidden="true" />
    </button>
  );
}

/** Controls: the pad, the thumbs and the size on the left; which buttons and the driving help on the right */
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
  const { assists, game, mobileLayout: layout } = settings;
  const has3d = !!moduleFor(game).scene;
  const build = touchBuild(settings);
  const preset = touchPresetOf(layout, game, build);
  const setLayout = (mobileLayout: GameSettings['mobileLayout']) => onChange({ ...settings, mobileLayout });
  return (
    <div className="ph-cards">
      <section className="ds-panel ph-card" aria-label="Touch controls">
        <div className="ds-panel-h">
          <h2 className="ds-panel-title">Touch controls</h2>
        </div>
        <PadPicture settings={settings} />
        <ThumbPicks settings={settings} onChange={onChange} />
      </section>
      <section className="ds-panel ph-card" aria-label="Buttons and driving">
        <div className="ds-panel-h">
          <h2 className="ds-panel-title">Buttons and driving</h2>
        </div>
        {/* Custom is what hand-picked switches add up to, not a thing to pick */}
        <div className="ph-segs" role="group" aria-label="Buttons">
          <button className="ph-seg" aria-pressed={preset === 'simple'} onClick={() => setLayout(withTouchPreset(layout, 'simple'))}>
            Simple
          </button>
          <button className="ph-seg" aria-pressed={preset === 'all'} onClick={() => setLayout(withTouchPreset(layout, 'all'))}>
            All buttons
          </button>
          <span className={`ph-seg${preset === 'custom' ? ' on' : ''}`} aria-current={preset === 'custom' || undefined}>
            Custom
          </span>
        </div>
        <div className="ph-switches">
          {hideableTouchButtons(game, build).map((b) => (
            <Switch
              key={b.action}
              label={b.aria}
              on={!layout.hidden?.includes(b.action)}
              onFlip={(on) => setLayout(withTouchHidden(layout, b.action, !on))}
            />
          ))}
          <Switch
            label="Auto intake"
            note="Picks up when you drive over"
            on={assists.autoIntake}
            onFlip={(autoIntake) => onChange(withAssists(settings, { autoIntake }))}
          />
          {moduleFor(game).offersAutoFire !== false && (
            <Switch label="Auto fire" on={assists.autoFire} onFlip={(autoFire) => onChange(withAssists(settings, { autoFire }))} />
          )}
        </div>
        <Pick
          label="Drive style"
          value={assists.fieldCentric}
          options={[
            { v: true, t: 'Field-centric' },
            { v: false, t: 'Robot-centric' },
          ]}
          onPick={(fieldCentric) => onChange(withAssists(settings, { fieldCentric }))}
        />
        <Pick label="Match view" value={matchViewOf(camera, has3d)} options={matchViews(has3d)} onPick={setCameraPref} />
        <button className="ds-btn ph-btn" onClick={onMove}>
          Size and position of each button
        </button>
      </section>
    </div>
  );
}

/** About: the year card, the tutorial and setup, the links, and everything the site's footer holds */
export function PhoneAbout({
  wrapped,
  onTutorial,
  onSetup,
}: {
  wrapped?: ComponentProps<typeof HomeMenu>['wrapped'];
  onTutorial?: () => void;
  /** run first-time setup again; absent inside a Discord Activity */
  onSetup?: () => void;
}) {
  const [stats, setStats] = useState<GlobalStats | null>(null);
  useEffect(() => {
    if (!gameServerConfigured()) return;
    let alive = true;
    fetchGlobalStats()
      .then((s) => alive && setStats(s))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  return (
    <>
      {wrapped && <YearButton wrapped={wrapped} />}
      <div className="ph-about">
        <section className="ds-panel ph-card" aria-label="DSIM">
          {!!stats?.users && (
            <p className="ph-about-stats">
              <span>
                <b>{stats.users.toLocaleString()}</b> players
              </span>
              <span>
                <b>{stats.games.toLocaleString()}</b> games played
              </span>
            </p>
          )}
          <SocialLinks />
        </section>
        {/* the site's own footer, laid out as a list */}
        <footer className="ds-panel ph-card ph-about-foot">
          <FootBody />
        </footer>
        <div className="ph-about-keys">
          {onTutorial && (
            <button className="ds-btn ph-btn" onClick={onTutorial}>
              Play the tutorial
            </button>
          )}
          {onSetup && (
            <button className="ds-btn ph-btn" onClick={onSetup}>
              Run first-time setup again
            </button>
          )}
        </div>
      </div>
    </>
  );
}

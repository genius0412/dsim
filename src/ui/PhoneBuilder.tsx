import { useState, type ReactNode } from 'react';
import type { GameSettings } from '../types';
import { StageRobot } from './StageRobot';

export interface BuilderTab {
  id: string;
  label: string;
  body: ReactNode;
}

/**
 * THE ROBOT BUILDER ON A PHONE, HELD SIDEWAYS (owner, approved 2026-12-25): Play's stage with the robot on
 * the left, and the builder's rows in tabs on the right. The rows are the desktop page's own, handed in by
 * `Menu`, so a control is written once. The name is edited where it stands: at the top, clear of a keyboard.
 */
export function PhoneBuilder({
  settings,
  tabs,
  onBack,
  onDrive,
  onName,
  save,
}: {
  settings: GameSettings;
  tabs: readonly BuilderTab[];
  onBack: () => void;
  /** into Free drive with this robot */
  onDrive: () => void;
  /** absent for an imported robot, whose name is in its own panel */
  onName?: (name: string) => void;
  /** `onChanges` when this build is an edit of a saved robot; `blocked` says why a new save is off */
  save?: { saved: boolean; blocked?: string; onNew: () => void; onChanges?: () => void };
}) {
  const [tab, setTab] = useState('presets');
  const shown = tabs.find((t) => t.id === tab) ?? tabs[0];
  const { name } = settings.spec;
  return (
    <div className="ph-play ph-build">
      <h1 className="ds-sr">Robot</h1>
      <StageRobot settings={settings} className="ph-play-view" />
      <div className="ph-play-top">
        <button className="ds-btn ph-key" onClick={onBack} aria-label="Back">
          <span aria-hidden="true">←</span>
        </button>
        {onName ? (
          <label className="ds-btn ph-key ph-name">
            {/* the span sets the width: the field lies over it */}
            <span className="grow">
              <span aria-hidden="true">{name || 'Unnamed'}</span>
              <input
                type="text"
                maxLength={24}
                value={name}
                placeholder="Unnamed"
                aria-label="Robot name"
                enterKeyHint="done"
                autoComplete="off"
                onChange={(e) => onName(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
              />
            </span>
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" aria-hidden="true">
              <path d="M2 12l.6-2.9L9.6 2.1l2.3 2.3-7 7zM8.2 3.5l2.3 2.3" />
            </svg>
          </label>
        ) : (
          <span className="ds-btn ph-key ph-name still">{name || 'Unnamed'}</span>
        )}
      </div>
      <div className="ph-play-foot">
        {/* a phone has no hover, so the reason a new save is off is written out */}
        {save?.blocked && !save.saved && !save.onChanges && <p className="ph-build-why">{save.blocked}</p>}
        <div className="ph-play-row">
          <button className="ds-btn primary ph-key" onClick={onDrive}>
            Drive it
          </button>
          {save?.onChanges && (
            <button className="ds-btn ph-key" onClick={save.onChanges}>
              Save
            </button>
          )}
          {/* with every slot full an edit can only go over its own robot */}
          {save && !(save.onChanges && save.blocked) && (
            <button className="ds-btn ph-key" disabled={!!save.blocked} onClick={save.onNew}>
              {save.onChanges ? 'Save as new' : save.saved ? 'Saved' : 'Save'}
            </button>
          )}
        </div>
      </div>
      <div className="ph-play-side ds-panel">
        {/* toggle buttons, not a tablist (OptRow's ruling) */}
        <div className="ph-build-tabs" role="group" aria-label="Robot settings">
          {tabs.map((t) => (
            <button key={t.id} className="ph-seg" aria-pressed={t === shown} onClick={() => setTab(t.id)}>
              {t.label}
            </button>
          ))}
        </div>
        {/* keyed, so a new tab starts at its top */}
        <div key={shown.id} className="ph-build-body">
          {shown.body}
        </div>
      </div>
    </div>
  );
}

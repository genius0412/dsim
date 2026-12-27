import type { SandboxTuning } from '../../types';
import { TUNE_COPY } from './tuneCopy';
import { NumberField } from './NumberField';
import { setTune, type TuneField } from './tuneFields';

/**
 * PRACTICE TUNING (`ImportTuning`): one field per number the build has, showing what the sim
 * derives until the player types over it, and a Reset beside a tuned one. Tuned numbers play in
 * solo practice, Free Drive and the test drive; a room plays the calculated ones (`stripTune`).
 */
export function TunePanel({
  id,
  title,
  hint = TUNE_COPY.hint,
  fields,
  tune,
  onTune,
}: {
  id: string;
  title: string;
  hint?: string;
  fields: readonly TuneField[];
  tune: SandboxTuning | undefined;
  onTune: (next: SandboxTuning | undefined) => void;
}) {
  if (!fields.length) return null;
  const tuned = fields.some((f) => tune?.[f.key] !== undefined);
  return (
    <>
      <h3 className="ds-subh" id={id} tabIndex={-1}>
        {title}
      </h3>
      {hint && <p className="ds-hint">{hint}</p>}
      <div className="ds-import-tune">
        {fields.map((f) => {
          const v = tune?.[f.key];
          return (
            <div key={f.key} className={`ds-import-tune-row${v !== undefined ? ' on' : ''}`}>
              <NumberField label={f.label} unit={f.unit} value={v ?? f.calculated} min={f.min} max={f.max} step={f.step} onCommit={(n) => onTune(setTune(tune, f.key, n))} />
              {v !== undefined ? (
                <button type="button" className="ds-btn ghost small" aria-label={TUNE_COPY.resetAria(f.label)} onClick={() => onTune(setTune(tune, f.key, undefined))}>
                  {TUNE_COPY.reset}
                </button>
              ) : (
                <span className="ds-hint">{TUNE_COPY.calculated}</span>
              )}
            </div>
          );
        })}
      </div>
      {tuned ? (
        <div>
          <button type="button" className="ds-btn ghost small" onClick={() => onTune(fields.reduce<SandboxTuning | undefined>((t, f) => setTune(t, f.key, undefined), tune))}>
            {TUNE_COPY.resetAll}
          </button>
        </div>
      ) : null}
    </>
  );
}

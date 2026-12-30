/**
 * NO SEAT WITHOUT THE 2D ENGINE. A seat whose engine is missing cannot step the match, so it would idle in it
 * (and in ranked be charged for it). The ranked queue and the room screen take their button from here until it
 * is in, which it normally is long before either opens. Someone already CALLED to a match, or rejoining a live
 * one, still goes in: `GameView` keeps trying there.
 */
import { useEffect, useState } from 'react';
import { initPhysics, physicsReady } from '../sim/physicsEngine';
import { ENGINE_FAILED } from './AppBoundary';
import { usePhonePages } from './device';

/** The way on from a failed load. Safari and older Firefox keep a failed `import()` for the life of the
 *  page, so a retry that fails too offers the reload that clears it. */
export function engineRetry(retried: boolean, retry: () => void): { label: string; press: () => void } {
  return retried ? { label: 'Reload the page', press: () => window.location.reload() } : { label: 'Try again', press: retry };
}

export interface EngineGate {
  /** what the button says and does in place of its own */
  label: string;
  press: () => void;
  busy: boolean;
  /** why, once it has failed */
  why: string | null;
}

export function engineGate(state: 'in' | 'loading' | 'failed', tries: number, retry: () => void): EngineGate | null {
  if (state === 'in') return null;
  if (state === 'loading') return { label: 'Loading physics…', press: () => {}, busy: true, why: null };
  return { ...engineRetry(tries > 0, retry), busy: false, why: ENGINE_FAILED };
}

/** null once the engine is in */
export function useEngineGate(): EngineGate | null {
  const [state, setState] = useState<'in' | 'loading' | 'failed'>(() => (physicsReady() ? 'in' : 'loading'));
  const [tries, setTries] = useState(0);
  useEffect(() => {
    let live = true;
    initPhysics().then(
      () => live && setState('in'),
      () => live && setState('failed'), // `main.tsx` and the preloads log it
    );
    return () => {
      live = false;
    };
  }, [tries]);
  return engineGate(state, tries, () => {
    setState('loading');
    setTries((n) => n + 1);
  });
}

/** the gate as a panel's own button row */
export function EngineWait({ gate }: { gate: EngineGate }) {
  const phone = usePhonePages();
  return (
    <>
      {gate.why && (
        <p className="ds-form-err" role="alert">
          ⚠ {gate.why}
        </p>
      )}
      <div className="ds-actions">
        <button className="ds-cta" disabled={gate.busy} onClick={gate.press}>
          {phone ? gate.label : gate.label.toUpperCase()}
        </button>
      </div>
    </>
  );
}

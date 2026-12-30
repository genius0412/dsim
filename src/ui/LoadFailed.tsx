import type { ReactNode } from 'react';

/** WHAT A PAGE OR A LIST SHOWS WHEN IT DID NOT LOAD, never its empty text. A saved phone app has no reload of
 *  its own, so the button is always here. `what` finishes "Couldn’t load …"; the raw error goes to the console. */
export function LoadFailed({ what, onRetry, children = 'Check your connection and try again.' }: { what: string; onRetry: () => void; children?: ReactNode }) {
  return (
    <div className="ds-empty" role="alert">
      <div className="big">Couldn’t load {what}</div>
      {children}
      <button type="button" className="ds-btn" onClick={onRetry}>
        Try again
      </button>
    </div>
  );
}

/** a load that failed takes the page only when it has nothing to show: rows already on screen stay */
export const showFailed = (failed: boolean, rows: readonly unknown[] | null): boolean => failed && !rows?.length;

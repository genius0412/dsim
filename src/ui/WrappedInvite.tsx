import { useEffect, useRef } from 'react';
import { WRAPPED_YEAR } from '../wrapped';

/**
 * THE ONE-TIME INVITATION to the year card page, a poster-coloured sheet over Home's foot. Not a
 * modal: it takes no backdrop and holds no focus trap, so the pad's navigation layer reaches its
 * two buttons like any others, and Escape is Later. `App` shows it only once nothing else is
 * asking for the player (`useQuiet`) and settles it for the year on either button.
 */
export function WrappedInvite({ onOpen, onLater }: { onOpen: () => void; onLater: () => void }) {
  const openRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    openRef.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onLater();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onLater]);
  return (
    <section className="ds-wr-invite" role="dialog" aria-modal="false" aria-label={`Your ${WRAPPED_YEAR} on DSIM`}>
      <p className="ds-wr-invite-title">
        Your <b className="ds-wr-invite-year">{WRAPPED_YEAR}</b> is ready
      </p>
      <div className="ds-wr-invite-actions">
        <button ref={openRef} className="ds-wr-invite-open" onClick={onOpen}>
          Open
        </button>
        <button className="ds-wr-invite-later" onClick={onLater}>
          Later
        </button>
      </div>
    </section>
  );
}

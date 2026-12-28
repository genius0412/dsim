import { useId, type ReactNode } from 'react';
import { CloseGlyph } from './CloseGlyph';
import { useDialog } from './useDialog';

/**
 * ONE SHELL DIALOG over the `.overlay` scrim (design review C07). Every start guard in
 * `App.tsx` is one of these, and so are the results screen's report forms (`ReportPopup.tsx`), so the dialog semantics live in one place: the PANEL is the dialog (not the
 * scrim), labelled by its visible title, and `useDialog` moves focus in, traps Tab and hands
 * focus back. `onClose` is the SAME handler as Escape and the corner X; omit it for one that
 * has to be answered, and there is no X and Escape does nothing. The X is LAST in the DOM
 * (placed by CSS) so `useDialog`'s first-control focus still lands on the dialog's own buttons.
 */
export function OverlayDialog({
  title,
  onClose,
  page = false,
  wide = false,
  sheet = false,
  phone = false,
  children,
}: {
  title: ReactNode;
  onClose?: () => void;
  /** a dialog that holds a page's cards (Setup): left-aligned, like the popups over Play */
  page?: boolean;
  /** ...of robot cards, three or four to a row (New robot): the one shell dialog wider than 520px */
  wide?: boolean;
  /** a form over a fixed, full-screen surface (the results screen): above it, and on a phone a
   *  full-width sheet at the foot of the window */
  sheet?: boolean;
  /** a phone's popup: the height of the screen, at a finger's size */
  phone?: boolean;
  children: ReactNode;
}) {
  // a form holds typed text, so a press beside it does not throw that away
  const ref = useDialog(onClose, !sheet);
  const titleId = useId();
  return (
    <div className={sheet ? 'overlay over-stage' : 'overlay'}>
      <div
        ref={ref}
        className={`overlay-panel ds-popup${page ? ' page' : ''}${wide ? ' wide' : ''}${phone ? ' ph-pop' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
      >
        <h2 className="ds-dialog-title" id={titleId}>
          {title}
        </h2>
        {children}
        {onClose && (
          <button className="ds-btn ghost small ds-popup-x" onClick={onClose} aria-label="Close">
            <CloseGlyph />
          </button>
        )}
      </div>
    </div>
  );
}

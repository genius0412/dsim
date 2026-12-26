import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { OverlayDialog } from './OverlayDialog';

/**
 * The results screen's report forms in the app's own popup. PORTALLED to <body>: the results stage is
 * a flex row, a scroller and a modal of its own, so a form inside it took width from the score sheet,
 * and the stage's focus trap would share the Tab key with this one.
 */
export function ReportPopup({
  title,
  onClose,
  actions,
  children,
}: {
  title: string;
  onClose: () => void;
  /** the action row, primary last */
  actions: ReactNode;
  children: ReactNode;
}) {
  return createPortal(
    <OverlayDialog title={title} onClose={onClose} page sheet>
      <div className="ds-report">{children}</div>
      <div className="ds-dialog-actions">{actions}</div>
    </OverlayDialog>,
    document.body,
  );
}

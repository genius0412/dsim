import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { OverlayDialog } from './OverlayDialog';

/**
 * The results screen's report forms in the app's own popup. PORTALLED to <body>: the results stage
 * leans, clips and is a modal of its own, whose focus trap would share the Tab key with this one.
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
  const dialog = (
    <OverlayDialog title={title} onClose={onClose} page sheet>
      <div className="ds-report">{children}</div>
      <div className="ds-dialog-actions">{actions}</div>
    </OverlayDialog>
  );
  // the headless suite renders the forms to a string, where there is no page to portal to
  return typeof document === 'undefined' ? dialog : createPortal(dialog, document.body);
}

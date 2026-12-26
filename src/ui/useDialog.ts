import { useEffect, useRef, useSyncExternalStore } from 'react';
import { FOCUSABLE } from './PadNavLayer';

/**
 * HOW MANY DIALOGS ARE OPEN, for the one thing outside them that must not talk over one: the event
 * toasts (`EventToasts.tsx`) wait while this is above zero. Every shell dialog, popup (a joined
 * room, ranked, the record runs) and modal goes through `useDialog`, so counting here counts them
 * all without each remembering to.
 */
let openDialogs = 0;
/** the open dialogs, the one on top last */
const stack: HTMLElement[] = [];
const dialogSubs = new Set<() => void>();
const bumpDialogs = (by: number): void => {
  openDialogs = Math.max(0, openDialogs + by);
  dialogSubs.forEach((f) => f());
};
export function useOpenDialogs(): number {
  return useSyncExternalStore(
    (cb) => {
      dialogSubs.add(cb);
      return () => dialogSubs.delete(cb);
    },
    () => openDialogs,
    () => openDialogs,
  );
}

/**
 * The ONE dialog behaviour (design review C07): attach the returned ref to the element that
 * carries `role="dialog" aria-modal="true" aria-labelledby=…` and the hook
 *
 * - moves focus into it on open (the first control, or the dialog itself — give it
 *   `tabIndex={-1}` so that fallback works),
 * - keeps Tab / Shift+Tab inside it,
 * - calls `onClose` on Escape (omit it for a dialog that must be answered, e.g. TermsGate),
 * - hands focus back to whatever had it when the dialog closes.
 *
 * The key listener is on `document` but only acts while focus is inside the dialog, or has
 * fallen to <body> (a disabled-while-busy button, a press on the scrim) with this dialog on
 * top; stacked dialogs cannot both act because the first to handle a key preventDefaults it. The role/aria attributes stay in
 * the JSX, where a reader of the markup can see them.
 */
export function useDialog<T extends HTMLElement = HTMLDivElement>(onClose?: () => void) {
  const ref = useRef<T>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  // ⚠️ THE OPENER IS READ WHILE RENDERING, NOT IN THE EFFECT. A child with `autoFocus` (the rename
  // field) takes focus in the commit, before the effect runs, so the effect read that CHILD as the
  // opener; it left with the dialog and focus fell to <body> on close (importpad, 2026-10-02: B on
  // Rename lost the pad's place on the robot page). The first render still sees what opened it.
  const openerRef = useRef<HTMLElement | null>(null);
  if (openerRef.current === null && typeof document !== 'undefined') openerRef.current = document.activeElement as HTMLElement | null;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    bumpDialogs(1);
    stack.push(el);
    const atOpen = document.activeElement as HTMLElement | null;
    const first = openerRef.current;
    const opener = first && !el.contains(first) ? first : atOpen && !el.contains(atOpen) ? atOpen : null;
    const items = (): HTMLElement[] => [...el.querySelectorAll<HTMLElement>(FOCUSABLE)];
    // a child that already focused itself on mount (autoFocus, an equip button) keeps it
    if (!el.contains(document.activeElement)) (items()[0] ?? el).focus();

    const onKey = (e: KeyboardEvent): void => {
      if (e.defaultPrevented) return;
      const at = document.activeElement;
      if (at === document.body ? stack[stack.length - 1] !== el : !el.contains(at)) return;
      if (e.key === 'Escape' && closeRef.current) {
        e.preventDefault();
        closeRef.current();
      } else if (e.key === 'Tab') {
        const list = items();
        if (list.length === 0) return e.preventDefault();
        const first = list[0];
        const last = list[list.length - 1];
        if (at === document.body) {
          e.preventDefault();
          (e.shiftKey ? last : first).focus();
        } else if (e.shiftKey && (at === first || at === el)) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && at === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      stack.splice(stack.indexOf(el), 1);
      bumpDialogs(-1);
      if (opener?.isConnected) opener.focus();
    };
  }, []);

  return ref;
}

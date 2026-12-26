/**
 * THE RANKED POPUP SHRINKS INTO THE QUEUE BAR, so parking a search reads as "you are still queued".
 *
 * A popup hands over a copy of itself as it goes (`PopupPanel`); if the bar appears right after, the
 * copy travels from the popup's box to the bar's and the bar fades in under it. A bar that appears
 * for any other reason finds nothing fresh and just appears. Visual only: the queue is untouched.
 */
import { reducedMotion } from './screenFade';

/** longer than the popup's unmount and the bar's mount are ever apart (one commit and its effects) */
const FRESH_MS = 300;

let left: { ghost: HTMLElement; rect: DOMRect; into: Element; at: number } | null = null;
let stop: (() => void) | null = null;

/** call while the popup is still in the document (a layout-effect cleanup) */
export function rememberPopup(panel: HTMLElement): void {
  if (reducedMotion() || typeof panel.animate !== 'function') return;
  left = {
    ghost: panel.cloneNode(true) as HTMLElement,
    rect: panel.getBoundingClientRect(),
    into: document.querySelector('.ds-app') ?? document.body,
    at: performance.now(),
  };
}

/** the queue bar's ref: a stable function, so it runs once as the bar mounts and once (null) as it goes */
export function shrinkInto(bar: HTMLElement | null): void {
  stop?.();
  stop = null;
  const from = left;
  left = null;
  if (!bar || !from || performance.now() - from.at > FRESH_MS) return;
  const { ghost, rect } = from;
  const to = bar.getBoundingClientRect();
  ghost.setAttribute('aria-hidden', 'true');
  ghost.removeAttribute('role'); // not a second dialog for anything that looks for one
  ghost.inert = true;
  Object.assign(ghost.style, {
    position: 'fixed',
    left: `${rect.left}px`,
    top: `${rect.top}px`,
    width: `${rect.width}px`,
    height: `${rect.height}px`,
    maxHeight: 'none',
    margin: '0',
    overflow: 'hidden',
    pointerEvents: 'none',
    transformOrigin: '0 0',
    animation: 'none',
    zIndex: '59', // just under the bar (60)
  });
  from.into.appendChild(ghost);
  const css = getComputedStyle(document.documentElement);
  const timing = {
    duration: parseFloat(css.getPropertyValue('--ds-dur-shrink')) || 400,
    easing: css.getPropertyValue('--ds-ease').trim() || 'ease-out',
  };
  const travel = ghost.animate(
    [
      { transform: 'none', opacity: 1 },
      { opacity: 1, offset: 0.6 },
      {
        transform: `translate(${to.left - rect.left}px, ${to.top - rect.top}px) scale(${to.width / rect.width}, ${to.height / rect.height})`,
        opacity: 0,
      },
    ],
    timing,
  );
  const arrive = bar.animate([{ opacity: 0 }, { opacity: 0, offset: 0.6 }, { opacity: 1 }], timing);
  travel.onfinish = () => ghost.remove();
  stop = () => {
    travel.cancel();
    arrive.cancel();
    ghost.remove();
  };
}

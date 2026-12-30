import { useEffect, useLayoutEffect, useRef } from 'react';
import { setWinter } from '../winter';
import { useEscape } from './useEscape';
import { usePhonePages } from './device';
import './winter.css';

/**
 * WINTER DECOR's lazy half (`winterKit.ts` fetches it, only while the decor shows). The scene is the
 * boot screen's own (`.wx` in `index.html`: its rules stay on the page), so the markup here must match
 * it. Decoration only: hidden from readers, takes no pointer, takes no space.
 */

/** when the snow started, on the document's clock */
let began: number | null = null;

/**
 * ONE SNOWFALL ACROSS SCREENS. A scene that mounts puts its animations on the clock of the boot
 * screen's, so the flakes carry on where they were as one screen hands over to the next.
 */
function useSharedClock(ref: React.RefObject<HTMLElement>): void {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el?.getAnimations) return;
    if (began === null) {
      const boot = document.querySelector('#seo-home .wx')?.getAnimations({ subtree: true })[0];
      began = Number(boot?.startTime ?? 0);
    }
    for (const a of el.getAnimations({ subtree: true })) if (a instanceof CSSAnimation) a.startTime = began;
  }, [ref]);
}

/**
 * Snow and the drift, filling the box it is in. `ground` is what it lies on: the dark stage, or the
 * themed page (`shell`), whose light theme has its own colours. `menu` is Home and Play. Over the menu
 * stage there is snow alone: a painted drift in front of the 3D hall reads as a sticker on it.
 */
export function WinterScene({ ground, menu = false, lights = false }: { ground: 'stage' | 'shell'; menu?: boolean; lights?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useSharedClock(ref);
  return (
    <div ref={ref} className={`wx${ground === 'shell' ? ' shell' : ''}${menu ? ' menu' : ''}`} aria-hidden="true">
      <i />
      <i />
      {!(menu && ground === 'stage') && <div className="wx-drift" />}
      <i />
      <i />
      {lights && <WinterLights />}
    </div>
  );
}

/** the string of lights along the top; the three layers are its bulbs' glow, each on its own period */
export function WinterLights({ menu = false }: { menu?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useSharedClock(ref);
  return (
    <div ref={ref} className={`wx-wire${menu ? ' menu' : ''}`} aria-hidden="true">
      <b />
      <b />
      <b />
    </div>
  );
}

/**
 * THE FIRST-VISIT CARD: the decor is up, keep it or not. Not a modal, like `WrappedInvite`: no backdrop
 * and no focus trap, so the pad reaches its two buttons like any others. `App` shows it once nothing
 * else is asking for the player (`useQuiet`). Either button writes the choice, which is what stops it
 * showing again; Escape keeps the decor.
 */
export function WinterCard() {
  const keep = useRef<HTMLButtonElement>(null);
  const phone = usePhonePages();
  useEffect(() => keep.current?.focus({ preventScroll: true }), []);
  useEscape(() => setWinter(true));
  return (
    <section className="wx-card" role="dialog" aria-modal="false" aria-labelledby="wx-card-title">
      <h2 id="wx-card-title">Winter decorations are up</h2>
      <p>You can change this in {phone ? 'Settings' : 'Configure'}.</p>
      <div className="wx-card-acts">
        <button className="ds-btn" onClick={() => setWinter(false)}>
          Turn them off
        </button>
        <button ref={keep} className="ds-btn primary" onClick={() => setWinter(true)}>
          Keep them
        </button>
      </div>
    </section>
  );
}

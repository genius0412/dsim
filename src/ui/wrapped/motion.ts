import { useEffect, useState } from 'react';

/**
 * MOTION FOR THE WRAPPED CARDS: one count-up per hero number, once, and nothing under
 * `prefers-reduced-motion`. The card change itself is CSS (`.wr-card` in `wrapped.css`).
 */

const query = '(prefers-reduced-motion: reduce)';

export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(query).matches);
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia(query);
    const on = (): void => setReduced(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return reduced;
}

/** how long a hero number takes to reach its value */
export const COUNT_MS = 600;

/**
 * 0 → 1 over `COUNT_MS` on an ease-out, starting at mount; 1 at once when `run` is false. The
 * caller maps it onto its own number, so a win–loss pair or a "top N%" counts the same way.
 */
export function useProgress(runAtMount: boolean): number {
  // LATCHED at mount: a re-render that says "not any more" must not jump a count in progress to its end
  const [run] = useState(runAtMount);
  const [k, setK] = useState(run ? 0 : 1);
  useEffect(() => {
    if (!run) {
      setK(1);
      return;
    }
    let raf = 0;
    const t0 = performance.now();
    const tick = (now: number): void => {
      const t = Math.min(1, (now - t0) / COUNT_MS);
      setK(1 - Math.pow(1 - t, 3));
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [run]);
  return k;
}

import type { WrappedData } from '../../wrapped';
import { WRAPPED_SAMPLE_KEY } from '../../storageKeys';
import { WRAPPED_SAMPLES, type WrappedSampleName } from './sample';

/**
 * The sample year to draw instead of the server's, or null. Only on a local host (`localhost` or
 * `127.0.0.1`, so a `vite preview` of a production build answers too) and only when
 * `localStorage['dsim.dev.wrappedSample']` is `full` or `short`. A deployed site never reads one.
 */
export function sampleWrapped(): WrappedData | null {
  if (typeof window === 'undefined') return null;
  const host = window.location.hostname;
  if (host !== 'localhost' && host !== '127.0.0.1') return null;
  let pick: string | null = null;
  try {
    pick = localStorage.getItem(WRAPPED_SAMPLE_KEY);
  } catch {
    return null;
  }
  return pick === 'full' || pick === 'short' ? WRAPPED_SAMPLES[pick as WrappedSampleName] : null;
}

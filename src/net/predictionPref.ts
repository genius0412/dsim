/**
 * CLIENT PREDICTION MODE — Off / Light / Balanced / Full, PER DEVICE
 * (`docs/biobuzz/plan-3d.md` §5, Day 3 lane C).
 *
 * How much work this machine does to render its OWN robot ahead of the authoritative snapshot
 * in a 3D-physics room. It is a property of the MACHINE, not of the account — the whole point
 * of the setting is that a Chromebook and a desktop answer it differently — so it lives beside
 * `decodesim.view.v2` and `decodesim.theme` in localStorage rather than in `GameSettings`, which
 * syncs to Postgres per account. Same shape as `graphics/store.ts`, deliberately: read it
 * without React, subscribe for in-tab changes, never throw.
 *
 * ── WHAT EACH MODE COSTS, AND WHO SHOULD PICK IT ──────────────────────────────────────────
 *  · `off`   — no prediction at all. The local robot is rendered from interpolated snapshots
 *              exactly like a remote one, so it answers the stick about `INTERP_DELAY_TICKS`
 *              (~83 ms) plus half the round trip later. Costs nothing;
 *              it exists for a machine that cannot afford even Light, and for anyone who
 *              would rather see the truth late than see a guess corrected.
 *  · `light` — the shared drive model plus the walls (`createLightPredictor`). Under 1 ms per
 *              reconcile and exact on open floor.
 *  · `balanced` — a small Rapier 3D prediction world (`createFullPredictor`): this robot, the
 *              ones near it and the moving balls.
 *  · `full`  — the DEFAULT: the real game step, every robot and every ball.
 *
 * There is no Auto (owner: "Anything that is not FULL prediction is honestly unplayable. Make that
 * default. Get rid of AUTO as an option."). A stored `'auto'` from an older build reads as Full, and
 * an explicit pick is kept. A slow machine is told once a match, never switched
 * (`GameController.notePredictionCost`).
 *
 * ⚠️ **THE SETTING IS A 3D-ROOM SETTING AND NOTHING ELSE.** A 2D-physics room (every DECODE
 * room, every Chain Reaction room, every BIOBUZZ room an older server hosts) keeps replaying
 * the whole `mod.step`, byte for byte, whatever is stored here — see `GameController.reconcile`.
 * That is the owner's permanence rule for the 2D pipeline applied to the netcode half.
 */

import { PREDICTION_KEY as PREDICT_KEY, PREDICTION_OFF_NOTICE_KEY as OFF_NOTICE_KEY } from '../storageKeys';

/** the stored preference */
export type PredictionPref = 'off' | 'light' | 'balanced' | 'full';

/** what is running this match. The same four; apart from `PredictionPref` only where Balanced
 *  failed to build and the controller fell back to Light. */
export type PredictionMode = PredictionPref;

/** what a device that never picked gets */
export const PREDICTION_DEFAULT: PredictionPref = 'full';

/** the order the control lists them, the default first */
export const PREDICTION_PREFS: readonly PredictionPref[] = ['full', 'balanced', 'light', 'off'];

/** the words the two controls print, in one place so Controls and the in-match panel cannot
 *  drift. Sentence case per `docs/area/ui.md`. */
export const PREDICTION_LABELS: Record<PredictionPref, string> = {
  off: 'Off',
  light: 'Light',
  balanced: 'Balanced',
  full: 'Full',
};

/** one line under each option — what it costs and what it feels like. */
export const PREDICTION_BLURBS: Record<PredictionPref, string> = {
  full: 'Predicts every robot, every ball and your shots. Needs the most CPU.',
  balanced: 'Predicts your robot, the robots near it and the moving balls.',
  light: 'Predicts driving and walls. Pushing another robot jumps.',
  off: 'Draws your robot from the server, about 80 ms behind your stick.',
};

export const isPredictionPref = (v: unknown): v is PredictionPref =>
  typeof v === 'string' && (PREDICTION_PREFS as readonly string[]).includes(v);

/** the stored preference, or Full when absent, corrupt, or storage is unavailable (private
 * browsing, a locked-down profile). Never throws. */
export function getPredictionPref(): PredictionPref {
  try {
    const v = localStorage.getItem(PREDICT_KEY);
    return isPredictionPref(v) ? v : PREDICTION_DEFAULT;
  } catch {
    return PREDICTION_DEFAULT;
  }
}

type Listener = (pref: PredictionPref) => void;

/** listeners for a change made THROUGH `setPredictionPref`, in this tab — same rule as
 * `subscribeViewPref`: no cross-tab `storage` relay, because a prediction mode changing under
 * a driver mid-match because another tab changed its mind is a worse surprise than one that
 * catches up on the next match. */
const listeners = new Set<Listener>();

/** persist a preference and notify this tab's subscribers. Best-effort: a storage failure
 * still notifies, so the pick applies for this session even though it will not survive a
 * reload. */
export function setPredictionPref(pref: PredictionPref): void {
  try {
    localStorage.setItem(PREDICT_KEY, pref);
  } catch {
    /* non-fatal: the pick still applies for this session */
  }
  for (const fn of listeners) fn(pref);
}

/** subscribe to `setPredictionPref` calls made anywhere in this tab (the Controls section, the
 * in-match connection panel). Returns an unsubscribe function — call it on unmount/dispose. */
export function subscribePredictionPref(fn: Listener): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/**
 * HAS THIS DEVICE ALREADY BEEN TOLD WHAT `off` COSTS?
 *
 * Plan §5: "an event-log line explains Off's latency the first time it is chosen". FIRST time,
 * not every match — the event log is the toast surface and a line that reappears at every
 * kickoff stops being an explanation and becomes noise. Stored rather than held in memory so
 * a reload does not re-earn it.
 */
// OFF_NOTICE_KEY is imported at the top, beside PREDICT_KEY (src/storageKeys.ts)

export function offNoticeShown(): boolean {
  try {
    return localStorage.getItem(OFF_NOTICE_KEY) === '1';
  } catch {
    // storage unavailable ⇒ say it HAS been shown. The alternative is repeating it at every
    // kickoff for the whole session, which is the failure this flag exists to prevent.
    return true;
  }
}

export function markOffNoticeShown(): void {
  try {
    localStorage.setItem(OFF_NOTICE_KEY, '1');
  } catch {
    /* nothing to do — see `offNoticeShown` */
  }
}

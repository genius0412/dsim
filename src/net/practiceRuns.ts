import type { GameId } from '../types';
import { recordScore, withLocalPatch, type Replay, type ReplayResult } from '../sim/replay';
import * as C from '../config';
import { getViewPref } from '../games/biobuzz/graphics/store';
import { replayStaysLocal } from './unranked';

/**
 * SOLO PRACTICE REPLAYS, kept on this device.
 *
 * Solo practice runs offline on the local sim — there is no authoritative server watching it,
 * which is exactly why it is not a leaderboard score and never will be. What it IS is the
 * player's own match, and the sim is deterministic, so the input log reproduces it exactly.
 * This is where that log lives until (and whether) it reaches the account.
 *
 * LOCAL FIRST, upload second, deliberately:
 *  - solo practice is the primary OFFLINE mode and works signed out. A run you can only keep
 *    by having an account would be a worse mode than the one that existed before.
 *  - the upload can fail (offline, cold server, no session) and a run must not evaporate
 *    because of it. `uploaded` records what the account already has; everything else is still
 *    watchable from here.
 *
 * Storage is an INDEX plus one entry per run rather than a single blob, because a replay is
 * tens of kilobytes and rewriting every run to append one is how a 5 MB quota is spent. The
 * index is small enough to rewrite on every change.
 */

import { PRACTICE_BEST_KEY, PRACTICE_RUNS_KEY as KEY } from '../storageKeys';
const bodyKey = (id: string): string => `${KEY}.${id}`;

/**
 * How many runs this device keeps. Ten is roughly a practice session's worth, and it bounds
 * the footprint at a few hundred KB against a ~5 MB localStorage quota — a match-length replay
 * is tens of KB, so the cap is what stops a long practice night filling it. Oldest goes first.
 */
export const MAX_LOCAL_RUNS = 10;

/** what the Career list and the local list both show — everything except the log itself */
export interface PracticeRunMeta {
  /** local id; also the key of the stored body */
  id: string;
  /** epoch ms the run finished */
  at: number;
  game: GameId;
  /** the number its results screen led with (`practiceScore`). A run against bots kept before that was net too */
  score: number;
  ticks: number;
  balanceVersion: number;
  /** SIM_VERSION when recorded — `replayRefusal` compares this to decide playability */
  sim: number;
  /** the server's id once this run has been uploaded; absent ⇒ local only */
  remoteId?: string;
  /**
   * WHICH SOLVE RAN IT, off the container's own stamp (`Replay.physics`) — never off the
   * SETTING, which can differ from what was played for a whole run when a 3D chunk load fails
   * and the session falls back to 2D (`physicsFallbackNotice`). Absent on a run kept before
   * this field existed, which is genuinely unknown rather than 2D.
   */
  physics?: string;
  /** 'auto' = an AUTO-ONLY run (`Replay.runLength`); absent = a full match */
  runLength?: 'auto';
  /**
   * WHICH RENDERER IT WAS WATCHED IN. The one fact the container has no room for, because it is
   * a property of the screen rather than of the simulation — the same asymmetry
   * `uploadPracticeRun` documents on the POST.
   */
  view?: string;
  /**
   * HOW MANY OTHER ROBOTS WERE ON THE FIELD (`Solo setup`: dummies and AI seats), off the
   * container's own setups. A score made beside an AI partner, or against defenders, is not a
   * solo score, and the list says so. Absent on a run kept before this field, which was solo or
   * one of the old all-three line-ups — unknown, so no mark.
   */
  others?: number;
  /**
   * AN IMPORTED OR A SANDBOX ROBOT DROVE IT (`replayStaysLocal`). Such a run STAYS ON THIS DEVICE: it is never
   * in `pendingPracticeUploads`, so it is never offered to `/api/practice` (which refuses it too).
   * Off the container's own setups, so it cannot disagree with what the log holds. Absent ⇒ a
   * standard robot, which is every run kept before imports existed.
   */
  imported?: true;
}

const readIndex = (): PracticeRunMeta[] => {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const list = JSON.parse(raw) as PracticeRunMeta[];
    return Array.isArray(list) ? list.filter((m) => m && typeof m.id === 'string') : [];
  } catch {
    // storage unavailable, or an index this build cannot read: practice replays are a
    // convenience, so lose them rather than break the mode
    return [];
  }
};

const writeIndex = (list: PracticeRunMeta[]): void => {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    /* nothing to do — the bodies are already written or already gone */
  }
};

const dropBody = (id: string): void => {
  try {
    localStorage.removeItem(bodyKey(id));
  } catch {
    /* ignore */
  }
};

/** newest first — the order both the local list and the Career feed show */
export function listPracticeRuns(): PracticeRunMeta[] {
  return readIndex().sort((a, b) => b.at - a.at);
}

/** the stored input log for a run, or null if the body is gone (quota eviction, cleared site
 *  data, or a run that only exists on the account) */
export function loadPracticeReplay(id: string): Replay | null {
  try {
    const raw = localStorage.getItem(bodyKey(id));
    return raw ? withLocalPatch(JSON.parse(raw) as Replay, readIndex().find((m) => m.id === id)?.at) : null;
  } catch {
    return null;
  }
}

export function deletePracticeRun(id: string): void {
  dropBody(id);
  writeIndex(readIndex().filter((m) => m.id !== id));
}

/**
 * YOUR BEST SOLO PRACTICE SCORE of each kind: game, field physics, run length, and the sim and balance it was
 * scored under (scores from two sims are not comparable, the rule `src/ui/pace/resolve.ts` picks a pace by).
 * The list above keeps ten runs, so its best is not a personal best; this mark outlives it.
 */
const bestBefore = new WeakMap<Replay, number>();

/**
 * WHAT A PRACTICE RUN SCORED, on its results and in the list. With nobody opposing it is net of the run's own
 * fouls, because that is what a solo run means everywhere else (`recordScore`); against bots it is the total.
 */
export function practiceScore(setups: Replay['setups'], result: ReplayResult): number {
  const own = setups[0]?.alliance ?? 'blue';
  return setups.some((s) => s.alliance !== own && !s.passive) ? result.score[own] : recordScore(result, own);
}

/** the clock ran out: a recording opens with the countdown, and one given up on is shorter than its match */
const played = (m: PracticeRunMeta): boolean =>
  (m.ticks + 1) * C.SIM_DT >=
  C.PRE_COUNTDOWN + C.AUTO_DURATION + (m.runLength === 'auto' ? 0 : C.TRANSITION_DURATION + C.TELEOP_DURATION);

/** the run just kept is the first match played out on this device */
export const firstPracticeRun = (): boolean => readIndex().filter(played).length === 1;

/** raise the mark to this run, remembering what it stood at; a run with other robots in it is no solo score,
 *  and one that was given up on is no best, nor something to beat */
function markBest(replay: Replay, m: PracticeRunMeta): void {
  if (m.others || m.imported || !played(m)) return;
  const kind = (x: PracticeRunMeta): string => [x.game, x.physics, x.runLength, x.sim, x.balanceVersion].join();
  const key = kind(m);
  try {
    const marks = (JSON.parse(localStorage.getItem(PRACTICE_BEST_KEY) ?? 'null') ?? {}) as Record<string, number>;
    // the list seeds the mark, for the runs from before there was one
    const seen = readIndex().filter((x) => kind(x) === key && !x.others && !x.imported && played(x)).map((x) => x.score);
    const before = Math.max(marks[key] ?? -1, ...seen);
    if (before >= 0) bestBefore.set(replay, before);
    marks[key] = Math.max(before, m.score);
    localStorage.setItem(PRACTICE_BEST_KEY, JSON.stringify(marks));
  } catch {
    /* no storage or a broken mark: a best is not claimed */
  }
}

/** the best before this run, once it has been saved; null when it was the first of its kind */
export const practiceBestBefore = (replay: Replay): number | null => bestBefore.get(replay) ?? null;

/**
 * Keep a finished run on this device, evicting the oldest past `MAX_LOCAL_RUNS`.
 *
 * Returns the metadata (so the caller can upload it) or null when nothing could be stored —
 * a private window, a cleared quota, storage switched off. The caller must treat null as "not
 * kept" rather than assuming success: the results screen still offers the replay it holds in
 * memory, which is the run you just played and the one you are most likely to want.
 *
 * A QUOTA FAILURE EVICTS AND RETRIES rather than giving up. The cap is a policy about how many
 * runs are worth keeping; the quota is a hard limit that other things on the origin share, and
 * the newest run is the one the player just asked for.
 */
export function savePracticeRun(replay: Replay, result: ReplayResult): PracticeRunMeta | null {
  const id = `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  const meta: PracticeRunMeta = {
    id,
    at: Date.now(),
    game: replay.game ?? 'decode',
    score: practiceScore(replay.setups, result),
    ticks: replay.ticks,
    balanceVersion: replay.balanceVersion,
    sim: replay.sim ?? 0,
    physics: replay.physics,
    ...(replay.runLength === 'auto' ? { runLength: 'auto' as const } : {}),
    view: getViewPref(),
    others: Math.max(0, replay.setups.length - 1),
    ...(replayStaysLocal(replay) ? { imported: true as const } : {}),
  };

  // before the list is cut: the oldest run may be the best one
  markBest(replay, meta);

  const body = JSON.stringify(replay);
  let index = readIndex().sort((a, b) => b.at - a.at);
  // evict down to the cap BEFORE writing, so the common path writes once
  for (const old of index.slice(MAX_LOCAL_RUNS - 1)) dropBody(old.id);
  index = index.slice(0, MAX_LOCAL_RUNS - 1);

  for (;;) {
    try {
      localStorage.setItem(bodyKey(id), body);
      break;
    } catch {
      const oldest = index.pop();
      if (!oldest) return null; // nothing left to give back; the run stays in memory only
      dropBody(oldest.id);
    }
  }

  writeIndex([meta, ...index]);
  return meta;
}

/**
 * Runs this device has that the ACCOUNT does not, oldest first.
 *
 * The other half of "device first, account second". An upload can fail for reasons that have
 * nothing to do with the run — signed out at the time, offline, or (routinely, on a Fly app
 * that auto-stops when idle) a server still cold-booting when the match ended. Without a list
 * of what has not landed, every one of those is a run permanently missing from the account,
 * and nothing would ever notice.
 *
 * Oldest first so a flush replays them in the order they were played, which is the order the
 * server's own prune assumes when it drops the oldest past the cap.
 */
export function pendingPracticeUploads(): PracticeRunMeta[] {
  return readIndex()
    // an imported robot's run never leaves the device (see `PracticeRunMeta.imported`)
    .filter((m) => !m.remoteId && !m.imported)
    .sort((a, b) => a.at - b.at);
}

/** record that the account now holds this run too (so the list can stop offering to retry) */
export function markPracticeUploaded(id: string, remoteId: string): void {
  const index = readIndex();
  const hit = index.find((m) => m.id === id);
  if (!hit) return;
  hit.remoteId = remoteId;
  writeIndex(index);
}

/**
 * THE ACCOUNT REFUSED A PRACTICE SAVE BECAUSE THE EMAIL IS NOT VERIFIED.
 *
 * Set by `uploadPracticeRun` on a 403 carrying `email_unverified`, cleared by the next upload
 * that lands. The upload itself used to fail SILENTLY: the run stayed on the device, the
 * backlog stopped behind it, and nothing anywhere said why. Practice replays reads this to say
 * so and to offer the code form. IN MEMORY on purpose: every page load re-tries the backlog on
 * sign-in, which re-learns it within a request, and a stored flag could outlive the refusal.
 */
let uploadBlocked = false;
const blockedListeners = new Set<() => void>();
export function practiceUploadBlocked(): boolean {
  return uploadBlocked;
}
export function setPracticeUploadBlocked(v: boolean): void {
  if (uploadBlocked === v) return;
  uploadBlocked = v;
  blockedListeners.forEach((l) => l());
}
export function onPracticeUploadBlocked(l: () => void): () => void {
  blockedListeners.add(l);
  return () => {
    blockedListeners.delete(l);
  };
}

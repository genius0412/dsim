import { useEffect, useState, type ReactNode } from 'react';
import type { GameId } from '../types';
import type { Replay } from '../sim/replay';
import { fetchLanRuns, type LanRun } from '../net/api';
import {
  listLocalLanRuns,
  loadLanReplay,
  deleteLocalLanRun,
  MAX_LOCAL_LAN_RUNS,
  type LanRunMeta,
} from '../net/lanRuns';
import { SIM_DT } from '../config';
import { fmtDay } from './fmtDate';
import { PhoneRow, PhoneRows } from './PhoneRows';
import { useLanEnabled } from './useLanEnabled';
import { LoadFailed } from './LoadFailed';

/**
 * SELF-HOSTED (LAN) MATCHES — the ones you hosted, on your own Career page.
 *
 * The twin of `PracticeReplays`, and built to the same shape for the same reasons: two
 * sources merged into one list, self-only, and the local copy preferred for playback. Read
 * that file's header first; only the differences are spelled out here.
 *
 * ⚠️ **IT RENDERS NOTHING WHEN THERE IS NOTHING**, unlike the practice panel, which shows an
 * empty state. Solo practice is the mode most players spend most of their time in and a
 * player who has not tried it benefits from being told it exists. Hosting a LAN game is a
 * thing a handful of people do at a venue, so an empty "Self-hosted matches" panel on every
 * Career page would be furniture explaining a feature to the people not using it.
 *
 * THIS LIST IS THE HOST'S, and nobody else's — only the host keeps a LAN match
 * (`keepLanRun`). A guest who played in the room has nothing here, which is correct and is
 * the owner's rule, not an omission.
 */

/** m:ss from a tick count */
const runLength = (ticks: number): string => {
  const s = Math.max(0, Math.round(ticks * SIM_DT));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/** one row, from whichever side has it */
interface Row {
  key: string;
  at: number;
  score: { red: number; blue: number };
  /** how many drivers were in it — a LAN match has no ELO, so this is the size of the thing */
  drivers: number;
  ticks: number;
  replayId: string | null;
  localId: string | null;
}

/** merge the account's matches with this device's, newest first. `matchId` is the identity on
 *  both sides — the local row records the cloud id it was uploaded as, and the cloud row
 *  carries the same `matchId` that minted it, so a match in both places appears once. */
function mergeRuns(remote: LanRun[], local: LanRunMeta[]): Row[] {
  const rows: Row[] = [];
  const claimed = new Set<string>();
  for (const m of local) {
    const match = remote.find((r) => r.matchId === m.matchId);
    if (match) claimed.add(match.matchId);
    rows.push({
      key: m.id,
      at: m.at,
      score: m.score,
      drivers: m.participants.length,
      ticks: m.ticks,
      replayId: match?.replayId ?? null,
      localId: m.id,
    });
  }
  for (const r of remote) {
    if (claimed.has(r.matchId)) continue;
    rows.push({
      key: r.matchId,
      at: new Date(r.createdAt).getTime(),
      score: r.score,
      drivers: r.participants.length,
      // a cloud row carries no tick count of its own — the length is in the replay, which is
      // not fetched to render a list
      ticks: 0,
      replayId: r.replayId,
      localId: null,
    });
  }
  return rows.sort((a, b) => b.at - a.at);
}

interface LanReplaysProps {
  signedIn: boolean;
  game?: GameId;
  /** watch a match the ACCOUNT holds — the ordinary replay route, by id */
  onWatchId?: (replayId: string) => void;
  /** watch a match only this DEVICE holds — the log is handed over directly */
  onWatchLocal?: (replay: Replay) => void;
  /** the panel header's contents in place of "LAN matches" (My records' history picker) */
  head?: ReactNode;
  /** a phone's own page: one-line rows (`PhoneRows.tsx`) in place of the table */
  phone?: boolean;
}

/**
 * The LAN gate, kept in ONE place rather than at the call sites: Career alone renders this
 * four times, and a fifth added later would silently miss a check spread across them.
 *
 * It is a WRAPPER, not an early return inside the panel, because the panel's first statement
 * would otherwise be a conditional `return null` standing in front of its hooks. That used to
 * be defensive — `LAN_ENABLED` was a build constant, so the hook count could never actually
 * change between renders — and the comment here warned it would stop being true the moment
 * somebody made the flag dynamic. Somebody did: the flag is now `useLanEnabled()`, which
 * flips false→true when the server answers. The wrapper is what keeps that legal, since the
 * panel's own hooks are never mounted behind the guard.
 */
export function LanReplays(props: LanReplaysProps) {
  const lanOn = useLanEnabled();
  if (!lanOn) return null;
  return <LanReplaysPanel {...props} />;
}

function LanReplaysPanel({ signedIn, game, onWatchId, onWatchLocal, head, phone = false }: LanReplaysProps) {
  const [remote, setRemote] = useState<LanRun[]>([]);
  const [local, setLocal] = useState<LanRunMeta[]>([]);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);

  const reload = (): void => setLocal(listLocalLanRuns());

  useEffect(() => {
    setLocal(listLocalLanRuns());
    if (!signedIn) return;
    let dead = false;
    void fetchLanRuns(game).then((runs) => {
      if (dead) return;
      setRemote(runs ?? []);
      setFailed(runs === null);
    });
    return () => {
      dead = true;
    };
  }, [signedIn, game, retry]);

  const rows = mergeRuns(remote, local);
  const canWatch = (r: Row): boolean => !!(r.localId && loadLanReplay(r.localId)) || !!r.replayId;
  const watch = (r: Row): void => {
    // prefer the LOCAL log: no round trip, and it is the copy that exists
    // whether or not the upload ever landed
    const body = r.localId ? loadLanReplay(r.localId) : null;
    if (body && onWatchLocal) onWatchLocal(body);
    else if (r.replayId && onWatchId) onWatchId(r.replayId);
  };
  /* named and confirmed, naming the match (design review 09-01): a LAN log
     that never uploaded exists nowhere else */
  const remove = (r: Row): void => {
    const what = `the ${fmtDay(r.at)} LAN match (${r.score.red}–${r.score.blue})`;
    if (!window.confirm(`Remove ${what} from this ${phone ? 'device' : 'computer'}?`)) return;
    deleteLocalLanRun(r.localId!);
    reload();
  };
  // no loading state on purpose: there is nothing to say while a list that is usually empty
  // loads, and a spinner that resolves to nothing is worse than nothing. PICKED in My records'
  // history (`head`), it is what the player asked for, so it says it is empty instead.
  if (rows.length === 0 && !head) return null;
  if (rows.length === 0) {
    return (
      <div className="ds-panel">
        <div className="ds-panel-h">{head}</div>
        {signedIn && failed ? (
          <LoadFailed what="your LAN matches" onRetry={() => setRetry((n) => n + 1)} />
        ) : (
          <div className="ds-empty">
            <div className="big">No LAN matches</div>
            Matches you host on a local network are kept here.
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="ds-panel">
      <div className="ds-panel-h">{head ?? <span className="ds-panel-title">LAN matches</span>}</div>
      {phone ? (
        <PhoneRows>
          {rows.map((r) => (
            <PhoneRow
              key={r.key}
              title={fmtDay(r.at)}
              sub={[`${r.drivers} ${r.drivers === 1 ? 'driver' : 'drivers'}`, r.ticks > 0 && runLength(r.ticks)].filter(Boolean).join(' · ')}
              value={`${r.score.red}–${r.score.blue}`}
              actions={
                <>
                  <button className="ds-btn small ph-row-act" aria-label={`Watch the ${fmtDay(r.at)} LAN match, ${r.score.red} to ${r.score.blue}`} disabled={!canWatch(r)} onClick={() => watch(r)}>
                    <span aria-hidden="true">▶</span>
                  </button>
                  {r.localId && (
                    <button className="ds-btn small ghost ph-row-act" aria-label={`Remove the ${fmtDay(r.at)} LAN match, ${r.score.red} to ${r.score.blue}, from this device`} onClick={() => remove(r)}>
                      <span aria-hidden="true">✕</span>
                    </button>
                  )}
                </>
              }
            />
          ))}
        </PhoneRows>
      ) : (
      <div className="ds-table-scroll">
        <table className="ds-table">
          <thead>
            <tr>
              <th>Played</th>
              <th className="num">Score</th>
              <th className="num">Drivers</th>
              <th className="num">Length</th>
              <th className="r" />
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key}>
                <td>{fmtDay(r.at)}</td>
                {/* RED then BLUE, the way the scoring display reads it */}
                <td className="num">
                  {r.score.red} – {r.score.blue}
                </td>
                <td className="num">{r.drivers}</td>
                <td className="num">{r.ticks ? runLength(r.ticks) : '—'}</td>
                <td className="r">
                  <span className="pr-actions">
                    <button
                      className="ds-btn small"
                      onClick={() => watch(r)}
                      disabled={!canWatch(r)}
                    >
                      <span aria-hidden="true">▶</span> Watch
                    </button>
                    {r.localId && (
                      <button
                        className="ds-btn small ghost"
                        onClick={() => remove(r)}
                        aria-label={`Remove the ${fmtDay(r.at)} LAN match, ${r.score.red} to ${r.score.blue}, from this computer`}
                      >
                        <span aria-hidden="true">✕</span>
                      </button>
                    )}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      )}
      <p className="ds-panel-foot ds-hint">
        {signedIn
          ? `Matches you hosted. The last ${MAX_LOCAL_LAN_RUNS} stay on this computer.`
          : 'Matches you hosted, kept on this computer. Sign in to save them to your account.'}
      </p>
    </div>
  );
}

import { useEffect, useMemo, useState } from 'react';
import { loadAutoLibrary } from '../auto/library';
import { AUTO_OK, disabledReason, type AutoVerdict } from '../auto/verdict';
import type { GameId } from '../games/types';
import type { RobotSpec, Alliance } from '../types';
import { roomServerHas } from '../net/api';

/**
 * THE AUTO A PLAYER RUNS IN THIS ROOM (docs/area/autos.md): `Manual`, or one of their own library autos,
 * in the room's Setup drawer. Room-local: it starts from the player's Solo choice and changing it here
 * leaves that choice alone (`onPick` goes to the lobby, never to the library). Lazy, like the Solo panel.
 *
 * An auto with errors for this seat's build and side is listed, disabled, with its first error (`verdict.ts`,
 * `disabledReason`: the one seam); the verdicts are planned lazily, one auto at a time.
 */

export function RoomAutoPicker({
  game,
  picked,
  locked,
  alliance,
  spec,
  onPick,
}: {
  game: GameId;
  /** this seat's side and build: what an auto's verdict is read against */
  alliance: Alliance;
  spec: RobotSpec;
  /** the library id this room plays, or null for Manual */
  picked: string | null;
  /** READY is on: the choice is changed by un-readying first */
  locked: boolean;
  onPick: (id: string | null) => void;
}) {
  // the server must be able to play one (`'zenithAuto'`): otherwise the choice would do nothing
  const [served, setServed] = useState(false);
  useEffect(() => {
    let live = true;
    void roomServerHas('zenithAuto').then((y) => live && setServed(y), () => undefined);
    return () => {
      live = false;
    };
  }, []);
  const lib = loadAutoLibrary(game);
  // THE VERDICTS, lazily: the Zenith chunk loads here (not with the drawer), then each auto is planned on its own
  // turn so a long library never holds the screen. Keyed by build and side, so a change of either recomputes.
  const specKey = useMemo(() => JSON.stringify(spec), [spec]);
  const [verdicts, setVerdicts] = useState<{ key: string; by: Record<string, AutoVerdict> }>({ key: '', by: {} });
  const entriesKey = lib.entries.map((e) => `${e.id}:${e.savedAt}`).join(',');
  const ask = served && lib.entries.length > 0;
  useEffect(() => {
    if (!ask) return;
    let live = true;
    const key = `${alliance}|${specKey}|${entriesKey}`;
    void import('./zenithEditor').then(async (mod) => {
      const adapter = mod.autoAdapterFor(game);
      const by: Record<string, AutoVerdict> = {};
      for (const e of loadAutoLibrary(game).entries) {
        if (!live) return;
        by[e.id] = adapter ? mod.autoVerdictOf(e, alliance, spec, adapter) : AUTO_OK;
        setVerdicts({ key, by: { ...by } });
        await new Promise((r) => setTimeout(r, 0));
      }
    }, () => undefined);
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ask, game, alliance, specKey, entriesKey]);
  const current = verdicts.key === `${alliance}|${specKey}|${entriesKey}` ? verdicts.by : {};
  // a pick that has become unplayable (the build or side changed under it) goes back to Manual
  const pickedBad = picked !== null && current[picked] !== undefined && !current[picked].ok;
  useEffect(() => {
    if (pickedBad) onPick(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pickedBad]);
  if (!served) return null;
  const rows: { id: string | null; name: string; detail: string; why: string | null }[] = [
    { id: null, name: 'Manual', detail: 'You drive in AUTO', why: null },
    ...lib.entries.map((e) => ({ id: e.id, name: e.name, detail: e.source === 'zenith' ? 'From Zenith' : 'Imported', why: disabledReason(e, current) })),
  ];
  return (
    <section className="ds-sec">
      <h2>Autonomous</h2>
      <div className="ds-opts list" role="group" aria-label="Your auto in this room">
        {rows.map((r) => {
          const on = (picked ?? null) === r.id;
          return (
            <div key={r.id ?? 'manual'} className="ds-opt-slot">
              <button
                className={`ds-opt ${on ? 'on' : ''}`}
                aria-pressed={on}
                title={locked && !on ? 'Unready to change' : (r.id !== null && current[r.id]?.full) || r.name}
                disabled={r.why !== null || (locked && !on)}
                onClick={() => onPick(r.id)}
              >
                <span className="ot">{r.name}</span>
                <span className="od">{r.why ?? r.detail}</span>
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );
}

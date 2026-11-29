import { useEffect, useState } from 'react';
import { loadAutoLibrary, type AutoLibraryEntry } from '../auto/library';
import type { GameId } from '../games/types';
import { roomServerHas } from '../net/api';

/**
 * THE AUTO A PLAYER RUNS IN THIS ROOM (docs/area/autos.md): `Manual`, or one of their own library autos,
 * in the room's Setup drawer. Room-local: it starts from the player's Solo choice and changing it here
 * leaves that choice alone (`onPick` goes to the lobby, never to the library). Lazy, like the Solo panel.
 *
 * ⚠️ THE ONE SEAM FOR A VERDICT: `disabledReason` is the single place an entry can be marked unplayable. It
 * says nothing today; a row for which it returns a string renders disabled with that string as its detail.
 */
export const disabledReason = (_entry: AutoLibraryEntry): string | null => null;

export function RoomAutoPicker({
  game,
  picked,
  locked,
  onPick,
}: {
  game: GameId;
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
  if (!served) return null;
  const rows: { id: string | null; name: string; detail: string; why: string | null }[] = [
    { id: null, name: 'Manual', detail: 'You drive in AUTO', why: null },
    ...lib.entries.map((e) => ({ id: e.id, name: e.name, detail: e.source === 'zenith' ? 'From Zenith' : 'Imported', why: disabledReason(e) })),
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
                title={locked && !on ? 'Unready to change' : r.name}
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

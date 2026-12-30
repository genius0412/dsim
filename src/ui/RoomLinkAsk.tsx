import { useState } from 'react';
import { ConsoleHead } from './ConsoleHead';
import { useDialog } from './useDialog';

/** ANOTHER ROOM'S LINK OPENED WHILE IN A ROOM: nothing is left until the player says so. */
export function RoomSwitchAsk({ code, from, name, onLeave, onStay }: { code: string; from: string; name: string; onLeave: () => void; onStay: () => void }) {
  const ref = useDialog(onStay);
  return (
    <div className="ds-modal-backdrop" role="presentation">
      <div ref={ref} className="ds-modal" role="alertdialog" aria-modal="true" aria-labelledby="rm-switch-title" aria-describedby="rm-switch-body" tabIndex={-1}>
        <div className="ds-modal-h">
          <h2 className="ds-dialog-title" id="rm-switch-title">
            Leave this room for {code}?
          </h2>
        </div>
        <div className="ds-form">
          <p id="rm-switch-body">
            You are in room {from}. Joining {code} gives up your place here, and everyone there will see you as {name}.
          </p>
        </div>
        <div className="ds-dialog-actions">
          <button type="button" className="ds-btn" data-padnav-back onClick={onStay}>
            Stay here
          </button>
          <button type="button" className="ds-btn" onClick={onLeave}>
            Leave and join
          </button>
        </div>
      </div>
    </div>
  );
}

/** A ROOM LINK SOMEBODY SENT. It asks first: joining at once would show whoever posted it who opened it. */
export function RoomLinkAsk({
  code,
  account,
  guestName,
  onJoin,
}: {
  code: string;
  /** the signed-in display name, which is the name the room will show */
  account: string | null;
  guestName: string;
  /** `name` only for a guest, who types one here */
  onJoin: (name?: string) => void;
}) {
  const [name, setName] = useState(guestName);
  const go = (): void => onJoin(account ? undefined : name.trim());
  return (
    <div className="ds-console-in narrow">
      <ConsoleHead title={`Join room ${code}`} />
      <form
        className="ds-panel ds-panel-body stack"
        onSubmit={(e) => {
          e.preventDefault();
          go();
        }}
      >
        {account ? (
          <p className="ds-hint">Everyone in the room will see your name.</p>
        ) : (
          <label className="ds-field">
            <span className="cap">Your name</span>
            <input className="ds-input" value={name} onChange={(e) => setName(e.target.value)} maxLength={20} placeholder="Player" />
          </label>
        )}
        <div className="ds-actions">
          <button type="submit" className="ds-cta">
            Join as {account || name.trim() || 'Player'}
          </button>
        </div>
      </form>
    </div>
  );
}

import { useState } from 'react';
import { ConsoleHead } from './ConsoleHead';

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

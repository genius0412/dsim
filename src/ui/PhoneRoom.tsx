import { useEffect, useState, type ReactNode } from 'react';
import type { Alliance } from '../types';
import { ROOM_REACTIONS, type LobbyPlayer, type RoomSettings } from '../net/protocol';
import { isImportedSpec } from '../net/imported';
import { BadgeMarks } from './BadgeMark';
import { BanDialog, HostPanel, SetupDrawer, type RoomScreenProps } from './RoomScreen';
import { SupporterBadge } from './SupporterBadge';
import { botLabel } from './SoloSetup';
import { canTakeSeat, seatMap, watchBlocked } from './lobbyRules';
import { useDialog } from './useDialog';

/** a sheet over a phone page, up from the bottom edge: Done, Escape or a tap outside closes it */
export function PhoneSheet({
  title,
  head,
  onClose,
  children,
}: {
  title: string;
  /** in place of the title, when it is more than words */
  head?: ReactNode;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useDialog(onClose);
  return (
    <div className="ds-modal-backdrop ph-sheet-back">
      <div ref={ref} className="ph-sheet" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1}>
        <div className="ph-sheet-h">
          {head ?? <h2>{title}</h2>}
          <button type="button" className="ds-btn ph-key" onClick={onClose}>
            Done
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

const roomShape = (s: RoomSettings | undefined, capacity: number): [string, string, string] => [
  s ? `${s.perAlliance.red}v${s.perAlliance.blue}` : `${capacity} seats`,
  s ? ` · ${s.runLength === 'auto' ? 'Auto only' : 'Full match'} · ${s.importedRobots === 'off' ? 'Standard robots' : 'Any robot'}` : '',
  !s || s.teamSwitch ? 'Drivers pick sides' : 'The host places drivers',
];

/**
 * THE ROOM ON A PHONE (owner, approved 2026-12-25): the same props as `RoomScreen`, with every seat a
 * card you tap for its options instead of a card of small buttons. Red, blue and the panel; Ready is
 * always at the bottom by the thumb.
 */
export function PhoneRoom(props: RoomScreenProps) {
  const { players, settings, capacity, pending, myId, spectating, bar, bots } = props;
  /** the player a ban is being asked about */
  const [banning, setBanning] = useState<LobbyPlayer | null>(null);
  /** what the open sheet is about: a seat's holder, an open side, or one of the panel's buttons */
  const [sheet, setSheet] = useState<{ id: string } | { open: Alliance } | 'settings' | 'react' | 'watch' | null>(null);
  const close = (): void => setSheet(null);
  const act = (f: () => void) => (): void => {
    close();
    f();
  };
  const map = seatMap(players, settings, capacity, pending);
  const watchingNow = spectating || pending?.to === 'watch';
  const me = players.find((p) => p.clientId === myId) ?? null;
  const watchers = props.watchers.filter((w) => !(pending && pending.to !== 'watch' && w.id === pending.id));
  const noWatch = watchBlocked(players, props.hostId, myId);
  const canTake = (a: Alliance): boolean =>
    (!watchingNow || props.canSeat) && canTakeSeat(a, { spectating: watchingNow, me: watchingNow ? null : me, set: settings, record: props.record });
  const isFull = (a: Alliance): boolean => map[a].every((s) => s.p);
  const other = (p: LobbyPlayer): Alliance => (p.alliance === 'red' ? 'blue' : 'red');

  /** what a tap on this player's card offers; empty and the card is not a button */
  const optionsFor = (p: LobbyPlayer): ReactNode[] => {
    const mine = p.clientId === myId && !watchingNow;
    const to = other(p);
    const out: ReactNode[] = [];
    const add = (key: string, label: string, onClick: () => void, disabled = false): void => {
      out.push(
        <button key={key} type="button" className="ds-btn ph-btn" disabled={disabled} onClick={act(onClick)}>
          {label}
        </button>,
      );
    };
    if (mine) {
      add('setup', 'Robot and start position', props.onSetup);
      if (canTake(to)) add('side', `Move to ${to}`, () => props.onTake(to), isFull(to));
      if (props.swap) out.push(<div key="swap" className="ph-room-swap">{props.swap}</div>);
      if (props.canWatch) add('watch', 'Watch instead', props.onWatch, !!noWatch || (props.watchersKnown && watchers.length >= props.watcherCap));
    } else if (props.isHost && props.canMove(p)) {
      add('move', `Move to ${to}`, () => props.onMove(p.clientId, to), isFull(to));
    }
    if (props.onKick && !mine && !p.bot) {
      add('kick', `Kick ${p.name}`, () => props.onKick?.(p.clientId, false));
      if (p.account || props.guestBan !== false) add('ban', `Ban ${p.name}`, () => setBanning(p));
    }
    if (p.bot && bots) {
      if (bots.onSetup) add('bot', 'Bot setup', () => bots.onSetup?.(p.clientId));
      else
        for (const t of bots.tiers.filter((t) => t !== p.bot))
          add(`tier-${t}`, `Make it a ${t} bot`, () => {
            bots.onRemove(p.clientId);
            bots.onAdd(p.alliance, t);
          }, bots.waiting);
      add('remove', 'Remove the bot', () => bots.onRemove(p.clientId));
    }
    if (props.outline && !p.bot && p.clientId !== myId && isImportedSpec(p.spec))
      add('outline', props.outline.isHidden(p.clientId) ? 'Show their robot' : 'Show their robot as an outline', () => props.outline?.toggle(p.clientId));
    return out;
  };

  const card = (p: LobbyPlayer, i: number): JSX.Element => {
    const mine = p.clientId === myId && !watchingNow;
    const options = optionsFor(p).length > 0;
    const bubble = props.bubbles[p.clientId];
    const cls = `ph-seat ${p.alliance}${mine ? ' mine' : ''}${pending && pending.id === p.clientId ? ' moving' : ''}`;
    const inner = (
      <>
        <span className="ph-seat-top">
          <b>
            {p.bot ? `${botLabel(p.bot)} bot` : p.name}
            {mine ? ' (you)' : ''}
          </b>
          <SupporterBadge supporter={p.supporter} role={p.role} />
          <BadgeMarks badges={p.badges} />
          {p.clientId === props.hostId && <span className="host">Host</span>}
          <span className={p.ready ? 'st on' : 'st'}>{p.away ? 'Reconnecting' : p.ready3d === false ? 'Loading' : p.ready ? 'Ready' : 'Not ready'}</span>
        </span>
        <span className="ph-seat-sub">
          <span>{[p.bot ? null : p.spec.name, props.startLabel(p)].filter(Boolean).join(' · ')}</span>
          {options && <i aria-hidden="true">›</i>}
        </span>
        {bubble !== undefined && (
          <span className="rm-bubble" role="status">
            {ROOM_REACTIONS[bubble]}
          </span>
        )}
      </>
    );
    const key = p.clientId || `m-${i}`;
    return options ? (
      <button key={key} type="button" className={cls} onClick={() => setSheet({ id: p.clientId })}>
        {inner}
      </button>
    ) : (
      <div key={key} className={cls}>
        {inner}
      </div>
    );
  };

  const openSeat = (a: Alliance, i: number): JSX.Element => {
    const take = canTake(a);
    const inner = (
      <>
        <span className="ph-seat-top">
          <b>Open seat</b>
        </span>
        <span className="ph-seat-sub">
          <span>{take && bots ? 'Take it or add a bot' : take ? 'Tap to take it' : bots ? 'Tap to add a bot' : 'Waiting for a driver'}</span>
          {(take || bots) && <i aria-hidden="true">›</i>}
        </span>
      </>
    );
    const go = take && bots ? () => setSheet({ open: a }) : take ? () => props.onTake(a) : bots ? () => bots.onAdd(a) : null;
    return go ? (
      <button key={`open-${i}`} type="button" className={`ph-seat open ${a}`} disabled={!take && bots?.waiting} onClick={go}>
        {inner}
      </button>
    ) : (
      <div key={`open-${i}`} className={`ph-seat open ${a}`}>
        {inner}
      </div>
    );
  };

  const side = (a: Alliance): JSX.Element => (
    <section className="ph-room-side" aria-label={`${a === 'red' ? 'Red' : 'Blue'} alliance`}>
      <h2>
        <span className={`ds-chip ${a}`}>{a.toUpperCase()}</span>
        <span className="n">
          {map[a].filter((s) => s.p).length} of {map[a].length}
        </span>
        <span className="note" aria-live="polite">
          {props.seatNote?.to === a ? props.seatNote.text : ''}
        </span>
      </h2>
      {map[a].map((s, i) => (s.p ? card(s.p, i) : openSeat(a, i)))}
    </section>
  );

  const picked = sheet && typeof sheet === 'object' && 'id' in sheet ? players.find((p) => p.clientId === sheet.id) : undefined;
  // the player a sheet is about can leave while it is open
  const gone = !!sheet && typeof sheet === 'object' && 'id' in sheet && !picked;
  useEffect(() => {
    if (gone) setSheet(null);
  }, [gone]);

  const [size, rest, sides] = roomShape(settings, capacity);
  // Start says how many are ready, so the line under the panel only speaks when there is something else
  const line = bar.error ?? bar.warn ?? props.notice ?? (bar.start && !props.record ? null : bar.status);
  const everyone = players.length > 0 && players.every((p) => p.ready);
  return (
    <div className="ph-room">
      <header className="ph-room-top">
        <button type="button" className="ds-btn ph-key" onClick={props.onLeave} aria-label="Leave the room">
          <span aria-hidden="true">←</span>
        </button>
        <h1>{props.title}</h1>
        {props.code && (
          <button type="button" className="ds-btn ph-key ph-room-code" onClick={props.onCopy} aria-label={`Copy the room code, ${props.code.split('').join(' ')}`}>
            {props.code} · {props.copied === 'code' ? 'Copied' : 'Copy'}
          </button>
        )}
        {props.onCopyLink && (
          <button type="button" className="ds-btn ph-key" onClick={props.onCopyLink}>
            {props.copied === 'link' ? 'Copied' : 'Copy link'}
          </button>
        )}
        {props.onInvite && (
          <button type="button" className="ds-btn ph-key" onClick={props.onInvite}>
            Invite
          </button>
        )}
      </header>
      <div className="ph-room-sides">
        {side('red')}
        {side('blue')}
      </div>
      <div className="ph-room-do">
        <section className="ds-panel ph-room-panel" aria-label="Room">
          <p>
            <b>{size}</b>
            {rest}
            <br />
            {sides}
            <br />
            {props.region ? `${props.region} · ` : ''}
            {props.watchersKnown ? `${watchers.length} watching` : ''}
          </p>
          <p className={bar.error ? 'line err' : bar.warn || props.notice ? 'line warn' : 'line'} aria-live="polite">
            {line}
          </p>
          {props.swapAsk && <div className="ph-room-swap">{props.swap}</div>}
          <div className="ph-room-acts">
            {props.host && (
              <button type="button" className="ds-btn ph-key" onClick={() => setSheet('settings')}>
                Settings
              </button>
            )}
            {watchers.length > 0 && (
              <button type="button" className="ds-btn ph-key" onClick={() => setSheet('watch')}>
                Watchers
              </button>
            )}
            {props.onReact && (
              <button type="button" className="ds-btn ph-key" onClick={() => setSheet('react')}>
                React
              </button>
            )}
          </div>
        </section>
        {bar.ready && (
          <button
            type="button"
            className={`ds-btn ph-room-go${bar.ready.on ? '' : ' primary'}`}
            aria-pressed={bar.ready.on}
            disabled={bar.ready.disabled}
            onClick={bar.ready.onClick}
          >
            {bar.ready.label ?? (bar.ready.on ? '✓ Ready' : 'Ready up')}
          </button>
        )}
        {bar.start && (
          <button type="button" className={`ds-btn ph-room-go${bar.start.disabled ? '' : ' primary'}`} disabled={bar.start.disabled} onClick={bar.start.onClick}>
            {everyone && !bar.start.disabled ? (props.record ? 'Start the run' : 'Start the match') : `Start · ${players.filter((p) => p.ready).length} of ${players.length} ready`}
          </button>
        )}
      </div>
      {picked && (
        <PhoneSheet title={picked.bot ? `${botLabel(picked.bot)} bot` : picked.name} onClose={close}>
          <div className="ph-sheet-list">{optionsFor(picked)}</div>
        </PhoneSheet>
      )}
      {sheet && typeof sheet === 'object' && 'open' in sheet && (
        <PhoneSheet title={`Open ${sheet.open} seat`} onClose={close}>
          <div className="ph-sheet-list">
            <button type="button" className="ds-btn ph-btn" onClick={act(() => props.onTake(sheet.open))}>
              Take this seat
            </button>
            {bots?.tiers.map((t) => (
              <button key={t} type="button" className="ds-btn ph-btn" disabled={bots.waiting} onClick={act(() => bots.onAdd(sheet.open, t))}>
                Add {t === 'easy' ? 'an' : 'a'} {t} bot
              </button>
            ))}
          </div>
        </PhoneSheet>
      )}
      {sheet === 'settings' && props.host && (
        <PhoneSheet title="Room settings" onClose={close}>
          <HostPanel host={props.host} players={players} capacity={capacity} bots={bots} />
        </PhoneSheet>
      )}
      {sheet === 'react' && (
        <PhoneSheet title="React" onClose={close}>
          <div className="ph-sheet-list two">
            {ROOM_REACTIONS.map((r, k) => (
              <button key={r} type="button" className="ds-btn ph-btn" disabled={props.reactBusy} onClick={act(() => props.onReact?.(k))}>
                {r}
              </button>
            ))}
          </div>
        </PhoneSheet>
      )}
      {sheet === 'watch' && (
        <PhoneSheet title={`${watchers.length} watching`} onClose={close}>
          <ul className="ph-sheet-names">
            {watchers.map((w) => (
              <li key={w.id}>
                {w.name}
                {w.id === myId ? ' (you)' : ''}
              </li>
            ))}
          </ul>
        </PhoneSheet>
      )}
      {banning && <BanDialog player={banning} onBan={() => props.onKick?.(banning.clientId, true)} onClose={() => setBanning(null)} />}
      {props.drawerOpen && (
        <SetupDrawer title={props.drawerTitle} onClose={props.onCloseDrawer}>
          {props.drawer}
        </SetupDrawer>
      )}
    </div>
  );
}

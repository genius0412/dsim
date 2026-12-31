import { effectiveBindings, keyLabel, livePadBinds, padBindLabel, type ControlBindings, type KeyAction, type PadAction } from '../input/bindings';
import type { GameId } from '../games/types';
import type { GameSettings } from '../types';
import { visibleTouchButtons, type TouchBuild } from './mobileActions';
import { ACTION_LABELS } from './controlsLayout';

export interface ControlRow {
  id: 'drive' | 'turn' | KeyAction;
  label: string;
  keys: string[];
  pad: string[];
}

/** the keys and the controller's buttons for one robot: driving, then each mechanism it has, as bound now */
export function controlRows(bindings: ControlBindings, game: GameId, build: TouchBuild, tank: GameSettings['tankControlMode']): ControlRow[] {
  const map = effectiveBindings(bindings, game);
  const { pad } = map;
  const [drive, turn] = pad.driveStick === 'left' ? ['Left stick', 'Right stick'] : ['Right stick', 'Left stick'];
  const keys = (...of: KeyAction[]): string[] => of.flatMap((a) => map.keys[a].slice(0, 1).map(keyLabel));
  const own = visibleTouchButtons(game, build).filter((b) => b.action in pad.buttons);
  // a tank driven one stick a side has no Turn of its own
  const isTank = build.spec.drivetrain === 'tank'; // it cannot strafe
  const sides = isTank && tank === 'traditional';
  return [
    ...(sides
      ? [
          { id: 'drive' as const, label: 'Left side', keys: keys('driveUp', 'driveDown'), pad: ['Left stick'] },
          { id: 'turn' as const, label: 'Right side', keys: keys('tankRightUp', 'tankRightDown'), pad: ['Right stick'] },
        ]
      : [
          { id: 'drive' as const, label: 'Drive', keys: isTank ? keys('driveUp', 'driveDown') : keys('driveUp', 'driveLeft', 'driveDown', 'driveRight'), pad: [drive] },
          { id: 'turn' as const, label: 'Turn', keys: keys('rotateCCW', 'rotateCW'), pad: pad.turnWith === 'triggers' ? ['LT', 'RT'] : [turn] },
        ]),
    ...own.map((b) => ({
      id: b.action,
      label: ACTION_LABELS[b.action],
      keys: keys(b.action),
      pad: livePadBinds(pad, b.action as PadAction).slice(0, 1).map(padBindLabel),
    })),
  ];
}

const caps = (list: string[]) => (list.length ? list.map((k) => <kbd key={k} className="ds-key fixed">{k}</kbd>) : 'None');

/** first-time setup's last page, and the match menu */
export function ControlsTable({ rows }: { rows: ControlRow[] }) {
  return (
    <table className="ph-setup-keys">
      <thead>
        <tr>
          <th scope="col">
            <span className="ds-sr">Control</span>
          </th>
          <th scope="col">Keyboard</th>
          <th scope="col">Controller</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.label}>
            <th scope="row">{r.label}</th>
            <td>{caps(r.keys)}</td>
            <td>{caps(r.pad)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

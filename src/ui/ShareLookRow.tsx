import { useSyncExternalStore } from 'react';
import { getShareOwnLook, setShareOwnLook, subscribeShareOwnLook } from '../net/importVisualsPref';
import { ToggleRow } from './OptRow';

const subscribe = (cb: () => void): (() => void) => subscribeShareOwnLook(() => cb());

/**
 * "SHARE MY IMPORTED ROBOT'S LOOK" — the owner's per-device switch (`importVisualsPref.ts`), drawn where its
 * state is seen: Configure > Network, the lobby's "Your robot" section and the importer's Review step.
 * One component, so the words and the store are the same everywhere. Unanswered reads as Off; picking
 * either side is an answer, so the consent dialog does not ask again.
 */
export function ShareLookRow() {
  const v = useSyncExternalStore(subscribe, getShareOwnLook, getShareOwnLook);
  return (
    <ToggleRow
      label="Share my imported robot’s look in rooms"
      value={v === 'on'}
      onPick={setShareOwnLook}
      onDesc="Others see its picture, and its model in the BIOBUZZ 3D view"
      offDesc="Others see its outline. Nothing is sent"
    />
  );
}

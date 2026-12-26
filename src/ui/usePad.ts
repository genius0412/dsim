import { useEffect, useState } from 'react';
import { anyPadConnected } from '../input/padSelect';

/** Is a controller connected? A browser lists one only after its first button press. Set from the events and
 *  never read during render: `getGamepads()` can miss a Bluetooth pad for one frame (`padSelect.ts`). */
export function usePad(): boolean {
  const [pad, setPad] = useState(anyPadConnected);
  useEffect(() => {
    const on = (): void => setPad(anyPadConnected());
    on();
    window.addEventListener('gamepadconnected', on);
    window.addEventListener('gamepaddisconnected', on);
    return () => {
      window.removeEventListener('gamepadconnected', on);
      window.removeEventListener('gamepaddisconnected', on);
    };
  }, []);
  return pad;
}

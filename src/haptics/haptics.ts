/** The app's haptics: the real device and the real clock. */
import { device } from './device';
import { createHaptics } from './player';
import type { Haptics } from './player';

export const haptics: Haptics = createHaptics(device, {
  now: () => performance.now(),
  set: (fn, ms) => setTimeout(fn, ms),
  clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
});

/** The app's sounds: the real device and the real clock. */
import { device } from './device';
import { createSounds } from './player';
import type { Sounds } from './player';

export const sounds: Sounds = createSounds(device, () => performance.now());

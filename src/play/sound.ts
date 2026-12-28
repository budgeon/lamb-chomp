/**
 * Sound: what each event plays, and its files.
 *
 * Pure data for the player in `src/sound`. No React, React Native or timers.
 * The moments are those of the haptics: both come from `makePlans`.
 */
import { makePlans } from './haptics';
import type { Plans } from './haptics';

export type SoundKind = 'bite' | 'blocked' | 'flowerbed' | 'clear';

/** One sound for each event. The two knocks of a blocked swipe are in its one file. */
export const SOUND_PLANS: Plans<SoundKind> = makePlans({
  bite: [{ at: 0, kind: 'bite' }],
  blocked: [{ at: 0, kind: 'blocked' }],
  flowerbed: [{ at: 0, kind: 'flowerbed' }],
  clear: [{ at: 0, kind: 'clear' }],
});

/** The files in `assets/sounds`, without `.wav`. */
export const SOUND_FILES = ['bite1', 'bite2', 'bite3', 'bite4', 'bite5', 'blocked', 'flowerbed', 'clear'] as const;
export type SoundFile = (typeof SOUND_FILES)[number];

/** A stopped sound is silent within this many ms. */
export const SILENCE_MS = 100;

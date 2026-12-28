/**
 * Plays sound plans (`src/play/sound.ts`). Haptics wait for a timer each; sounds are
 * handed to the audio engine all at once, with their times, so a busy JavaScript
 * thread cannot delay them. This part decides what is planned, dropped and allowed,
 * and has no timers. The clock and the device are passed in, so no React or Expo here.
 *
 * - A plan without bites starts no sooner than `GAP_MS` after the last bite that came due.
 * - Off, or with the app away, nothing is planned, and nothing is made up for later.
 */
import type { Haptics } from '../haptics/player';
import { GAP_MS } from '../play/haptics';
import type { SoundKind } from '../play/sound';

/** One planned sound. */
export interface Cue {
  kind: SoundKind;
  bite: boolean;
  /** When it should be heard, on `performance.now()`'s clock. */
  due: number;
}

/** No call ever throws or rejects. Every call may come twice, or with nothing sounding. */
export interface SoundDevice {
  /** Plans these together, in time order. */
  play(cues: readonly Cue[]): void;
  /** Drops everything that has not started. */
  drop(): void;
  /** Drops the bites that have not started; a waiting flowerbed stays. */
  dropBites(): void;
  /** `drop()`, and fades a ringing flowerbed, clear or blocked sound. A bite may finish. */
  silence(): void;
  /** `drop()`, and fades everything, bites too. */
  cut(): void;
  /** The app is in front with sound on: engine running. */
  wake(): void;
  /** Sound is off: `cut()`, then stops the engine. */
  sleep(): void;
}

export type Sounds = Haptics<SoundKind>;

/** A skipped clear this close is left alone: planned again, it could sound twice. */
const SOON_MS = 50;

export function createSounds(device: SoundDevice, now: () => number): Sounds {
  /** The last plan, less what was dropped. In time order; some may have sounded. */
  let cues: readonly Cue[] = [];
  /** When the last bite that was not dropped came due. */
  let lastBite = -Infinity;
  let enabled = true;
  let foreground = true;

  /** Before cues are replaced or forgotten: the bites that came due still count for the gap. */
  function noteBites() {
    const time = now();
    for (const cue of cues) if (cue.bite && cue.due <= time) lastBite = cue.due;
  }

  function forget() {
    noteBites();
    cues = [];
  }

  /** Replaces what waits. */
  function hand(next: readonly Cue[]) {
    device.drop();
    cues = next;
    if (next.length > 0) device.play(next);
  }

  function wake() {
    if (enabled && foreground) device.wake();
  }

  return {
    play(plan) {
      if (!enabled || !foreground) return;
      noteBites();
      const pattern = plan.length > 0 && plan.every((p) => !p.bite);
      const start = pattern ? Math.max(now(), lastBite + GAP_MS - plan[0].at) : now();
      hand(plan.map(({ at, kind, bite }) => ({ kind, bite, due: start + at })));
    },
    stop() {
      forget();
      device.silence();
    },
    dropBites() {
      noteBites();
      cues = cues.filter((cue) => !cue.bite);
      device.dropBites();
    },
    skipWait() {
      const time = now();
      const rest = cues.filter((cue) => !cue.bite);
      if (rest.length === 0 || rest[0].due - time <= SOON_MS) return;
      noteBites();
      const early = rest[0].due - time;
      hand(rest.map((cue) => ({ ...cue, due: cue.due - early })));
    },
    setEnabled(on) {
      enabled = on;
      if (on) return wake();
      forget();
      device.sleep();
    },
    setForeground(on) {
      foreground = on;
      if (on) return wake();
      forget();
      device.cut();
    },
  };
}

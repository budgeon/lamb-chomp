/**
 * Plays haptic plans (`src/play/haptics.ts`): one queue of waiting pulses and
 * one timer. The clock and the device are passed in, so no React or Expo here.
 *
 * - Every pulse has its own due time, so late timers do not add up.
 * - A bite more than `LATE_MS` late is skipped, so a stall never ends in a burst.
 * - Any other pulse always plays. When it is late, the rest of its pattern moves
 *   by the same amount and keeps its rhythm.
 * - A pattern without bites starts no sooner than `GAP_MS` after the last bite.
 */
import { GAP_MS, LATE_MS } from '../play/haptics';
import type { Plan, PulseKind } from '../play/haptics';

export interface HapticDevice {
  /** Never throws, never rejects. */
  pulse(kind: PulseKind): void;
}

export interface HapticClock {
  now(): number;
  set(fn: () => void, ms: number): unknown;
  clear(handle: unknown): void;
}

/** The sound player (`src/sound/player.ts`) has the same calls, so the kind is open (`K`). */
export interface Haptics<K = PulseKind> {
  /** Replaces what is pending; an empty plan just clears it. */
  play(plan: Plan<K>): void;
  /** Drops everything pending. */
  stop(): void;
  /** A run ended: drops the bites still ahead and keeps a flowerbed pattern. */
  dropBites(): void;
  /** A pattern that has not started plays from now; otherwise nothing. */
  skipWait(): void;
  /** The switch. Off stops and ignores plays. */
  setEnabled(on: boolean): void;
  /** Whether the app is in front. False stops and ignores plays. */
  setForeground(on: boolean): void;
}

interface Waiting {
  due: number;
  kind: PulseKind;
  bite: boolean;
}

export function createHaptics(device: HapticDevice, clock: HapticClock): Haptics {
  /** In time order. */
  let queue: Waiting[] = [];
  let timer: { handle: unknown } | null = null;
  /** The planned time of the last bite that came due. */
  let lastBite = -Infinity;
  /** Whether the pattern in the queue has played its first pulse. */
  let started = false;
  let enabled = true;
  let foreground = true;

  function clearTimer() {
    if (timer) clock.clear(timer.handle);
    timer = null;
  }

  /** Wait for the first pulse in the queue. Whole ms, so a timer never comes back just too soon. */
  function arm() {
    clearTimer();
    if (queue.length === 0) return;
    timer = { handle: clock.set(onTimer, Math.max(0, Math.ceil(queue[0].due - clock.now()))) };
  }

  function onTimer() {
    timer = null;
    playDue();
    // Also when the timer came too soon and nothing was due yet.
    arm();
  }

  function playBite({ due, kind }: Waiting, now: number) {
    lastBite = due;
    if (now - due <= LATE_MS) device.pulse(kind);
  }

  function playDue() {
    const now = clock.now();
    while (queue.length > 0 && queue[0].due <= now) {
      const [next, ...rest] = queue;
      queue = rest;
      if (next.bite) {
        playBite(next, now);
      } else {
        started = true;
        shiftPattern(now - next.due);
        device.pulse(next.kind);
      }
    }
  }

  function shiftPattern(ms: number) {
    queue = queue.map((w) => (w.bite ? w : { ...w, due: w.due + ms }));
  }

  /** The run may end before its last timer has fired: play the bites that are due, forget the rest. */
  function endBites() {
    const now = clock.now();
    for (const w of queue) if (w.bite && w.due <= now) playBite(w, now);
    queue = queue.filter((w) => !w.bite);
  }

  function stop() {
    queue = [];
    clearTimer();
  }

  return {
    play(plan) {
      if (!enabled || !foreground) return;
      endBites();
      const now = clock.now();
      const pattern = plan.length > 0 && plan.every((p) => !p.bite);
      const start = pattern ? Math.max(now, lastBite + GAP_MS - plan[0].at) : now;
      queue = plan.map(({ at, kind, bite }) => ({ due: start + at, kind, bite }));
      started = false;
      playDue();
      arm();
    },
    stop,
    dropBites() {
      endBites();
      arm();
    },
    skipWait() {
      const first = queue.find((w) => !w.bite);
      if (started || !first) return;
      queue = queue.filter((w) => !w.bite);
      shiftPattern(clock.now() - first.due);
      playDue();
      arm();
    },
    setEnabled(on) {
      enabled = on;
      if (!on) stop();
    },
    setForeground(on) {
      foreground = on;
      if (!on) stop();
    },
  };
}

/** Plays nothing, whatever it is asked. */
export const SILENT: Haptics<unknown> = {
  play() {},
  stop() {},
  dropBites() {},
  skipWait() {},
  setEnabled() {},
  setForeground() {},
};

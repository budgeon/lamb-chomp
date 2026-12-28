/**
 * Haptics: which pulses each event plays, and when. `makePlans` holds the times;
 * the sounds (`sound.ts`) use it too, so the two cannot drift apart.
 *
 * Pure data for the players in `src/haptics` and `src/sound`. No React, React Native or timers.
 *
 * A run's pulses are planned once, when it starts. A bite is felt at the moment
 * the head dips and the tile pops (`BITE_LEAD`), a flowerbed when its picture
 * changes to trampled, and a clear when the sheep hop (`FINISH`).
 */
import { BITE_LEAD } from './chew';
import { FINISH } from './finish';
import { STEP_MS } from './session';
import type { Run } from './session';

export type PulseKind =
  | 'light'
  | 'medium'
  | 'heavy'
  | 'soft'
  | 'rigid'
  | 'selection'
  | 'success'
  | 'warning'
  | 'error';

export interface Pulse<K = PulseKind> {
  /** ms from the event's moment. */
  at: number;
  kind: K;
}

/** What each event plays. */
export type Patterns<K> = Record<'bite' | 'blocked' | 'flowerbed' | 'clear', readonly Pulse<K>[]>;

/** The pattern the owner chose ("Crisp"). Tune the feel here and nowhere else. */
export const PATTERNS: Patterns<PulseKind> = {
  bite: [{ at: 0, kind: 'light' }],
  blocked: [
    { at: 0, kind: 'rigid' },
    { at: 110, kind: 'rigid' },
  ],
  flowerbed: [{ at: 0, kind: 'error' }],
  clear: [{ at: 0, kind: 'success' }],
};

/** A flowerbed or blocked pattern starts at least this long after the last bite, so the two do not blur. */
export const GAP_MS = 100;
/** A bite later than this is skipped. */
export const LATE_MS = 70;

/** One pulse of a plan; `at` is ms from the moment the plan is played. */
export interface PlannedPulse<K = PulseKind> extends Pulse<K> {
  /** Bites are dropped when late or when their run ends early; other pulses are not. */
  bite: boolean;
}

/** In time order. */
export type Plan<K = PulseKind> = readonly PlannedPulse<K>[];

/** The plans of one set of patterns. */
export interface Plans<K> {
  /** One bite, now. */
  bite: Plan<K>;
  blocked: Plan<K>;
  /**
   * A run's bites and its flowerbed. `end` is how the run leaves the field; the
   * clear itself is `clear`, played when the run is over. Under Reduce Motion
   * the sheep jumps to its end cell, so the run plays at most one thing, at once.
   */
  run(run: Run, end: 'open' | 'failed' | 'cleared', reduced: boolean): Plan<K>;
  /** The clear, counted from the end of the run. Under Reduce Motion the card appears at once, and so does this. */
  clear(reduced: boolean): Plan<K>;
}

function planned<K>(pattern: readonly Pulse<K>[], from: number, bite: boolean): PlannedPulse<K>[] {
  return pattern.map(({ at, kind }) => ({ at: from + at, kind, bite }));
}

/** ms from the start of a run until the sheep reaches path step `k`. */
function stepAt(k: number): number {
  return (k + BITE_LEAD) * STEP_MS;
}

export function makePlans<K>(patterns: Patterns<K>): Plans<K> {
  const bite: Plan<K> = planned(patterns.bite, 0, true);
  return {
    bite,
    blocked: planned(patterns.blocked, 0, false),
    run(run, end, reduced) {
      if (reduced) {
        if (end === 'failed') return planned(patterns.flowerbed, 0, false);
        return end === 'open' && run.bites.length > 0 ? bite : [];
      }
      const bites = run.bites.flatMap((k) => planned(patterns.bite, stepAt(k), true));
      if (end !== 'failed') return bites;
      const lastBite = run.bites.length > 0 ? stepAt(run.bites[run.bites.length - 1]) : -Infinity;
      const trampled = Math.max(stepAt(run.cells - 1), lastBite + GAP_MS);
      return [...bites, ...planned(patterns.flowerbed, trampled, false)];
    },
    clear: (reduced) => planned(patterns.clear, reduced ? 0 : FINISH.hopDelayMs, false),
  };
}

export const HAPTIC_PLANS: Plans<PulseKind> = makePlans(PATTERNS);
export const { bite: BITE_PLAN, blocked: BLOCKED_PLAN, run: runPlan, clear: clearPlan } = HAPTIC_PLANS;

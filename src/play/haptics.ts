/**
 * Haptics: which pulses each event plays, and when.
 *
 * Pure data for the player in `src/haptics`. No React, React Native or timers.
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

export interface Pulse {
  /** ms from the event's moment. */
  at: number;
  kind: PulseKind;
}

/** The pattern the owner chose ("Crisp"). Tune the feel here and nowhere else. */
export const PATTERNS: Record<'bite' | 'blocked' | 'flowerbed' | 'clear', readonly Pulse[]> = {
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
export interface PlannedPulse extends Pulse {
  /** Bites are dropped when late or when their run ends early; other pulses are not. */
  bite: boolean;
}

/** In time order. */
export type Plan = readonly PlannedPulse[];

function planned(pattern: readonly Pulse[], from: number, bite: boolean): PlannedPulse[] {
  return pattern.map(({ at, kind }) => ({ at: from + at, kind, bite }));
}

/** ms from the start of a run until the sheep reaches path step `k`. */
function stepAt(k: number): number {
  return (k + BITE_LEAD) * STEP_MS;
}

export const BLOCKED_PLAN: Plan = planned(PATTERNS.blocked, 0, false);
/** One bite, now. */
export const BITE_PLAN: Plan = planned(PATTERNS.bite, 0, true);

/**
 * A run's bites and its flowerbed. `end` is how the run leaves the field; the
 * clear itself is `clearPlan`, played when the run is over. Under Reduce Motion
 * the sheep jumps to its end cell, so the run plays at most one thing, at once.
 */
export function runPlan(run: Run, end: 'open' | 'failed' | 'cleared', reduced: boolean): Plan {
  if (reduced) {
    if (end === 'failed') return planned(PATTERNS.flowerbed, 0, false);
    return end === 'open' && run.bites.length > 0 ? BITE_PLAN : [];
  }
  const bites = run.bites.flatMap((k) => planned(PATTERNS.bite, stepAt(k), true));
  if (end !== 'failed') return bites;
  const lastBite = run.bites.length > 0 ? stepAt(run.bites[run.bites.length - 1]) : -Infinity;
  const trampled = Math.max(stepAt(run.cells - 1), lastBite + GAP_MS);
  return [...bites, ...planned(PATTERNS.flowerbed, trampled, false)];
}

/** The clear, counted from the end of the run. Under Reduce Motion the card appears at once, and so does this. */
export function clearPlan(reduced: boolean): Plan {
  return planned(PATTERNS.clear, reduced ? 0 : FINISH.hopDelayMs, false);
}

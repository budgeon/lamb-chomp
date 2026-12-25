/**
 * The nudge: how a sheep answers a blocked swipe. It leans towards the obstacle
 * and springs back. Under Reduce Motion nothing moves and its eyes close briefly.
 *
 * Pure data for `Sheep`. No React, React Native or timers.
 */
import type { Dir } from '../game';

/**
 * `lean` is a share of the cell. `upMs` out and `backMs` back make the nudge.
 * `restMs` is how long it takes back to rest when a new run or the other sheep's
 * nudge cuts it short; shorter than the time to a run's first dip (42 ms).
 * `shutMs` is how long the eyes stay closed under Reduce Motion.
 */
export const NUDGE = { lean: 0.1, upMs: 51, backMs: 169, restMs: 30, shutMs: 280 } as const;

const LEANS: Record<Dir, { x: number; y: number }> = {
  up: { x: 0, y: -NUDGE.lean },
  down: { x: 0, y: NUDGE.lean },
  left: { x: -NUDGE.lean, y: 0 },
  right: { x: NUDGE.lean, y: 0 },
};

/** How far the sheep leans for a swipe in `dir`, as shares of the cell. Down is positive. */
export function leanOf(dir: Dir): { x: number; y: number } {
  return LEANS[dir];
}

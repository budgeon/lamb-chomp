/**
 * Chew: which cells of a run the sheep eats, and when its head dips.
 *
 * Pure data for `Sheep`'s head animation. No React, React Native or timers.
 *
 * A bite is a path step whose grass count dropped in the move: grass became
 * soil, or tall grass became grass. Entering soil, mud or a flowerbed is not a
 * bite. Step 0 is the first cell the sheep enters.
 *
 * Timing follows the prototype's tile pop (`paintTile(p, true)` at
 * `(k + 0.6) * STEP`): the dip for bite `k` starts `(k + 0.6) * stepMs` after
 * the run starts and lasts at most `stepMs`, split 3/7 down and 4/7 up. Every
 * dip also ends by `cells * stepMs` (the run end), so the head is at rest when
 * the sheep stops and the reset at run end is never a visible jump. That only
 * shortens a bite on the last step (to `0.4 * stepMs`).
 */
import type { State } from '../game';

/** Head dip depth as a share of the cell. */
export const CHEW_DEPTH = 0.05;

/** Share of a step after which the bite starts (prototype pop moment). */
const BITE_LEAD = 0.6;
/** Share of a dip spent going down; the rest is the way back up. */
const DOWN_SHARE = 3 / 7;

/**
 * 0-based path steps of the straight run `from` -> `to` whose grass count
 * dropped between `before` and `after`, ascending. `[]` when `from === to`.
 */
export function biteSteps(before: State, after: State, from: number, to: number): number[] {
  const w = before.width;
  const fx = from % w;
  const fy = Math.floor(from / w);
  const tx = to % w;
  const ty = Math.floor(to / w);
  const dx = Math.sign(tx - fx);
  const dy = Math.sign(ty - fy);
  const cells = Math.abs(tx - fx) + Math.abs(ty - fy);
  const bites: number[] = [];
  for (let k = 0; k < cells; k++) {
    const p = (fy + dy * (k + 1)) * w + (fx + dx * (k + 1));
    if (after.grass[p] < before.grass[p]) bites.push(k);
  }
  return bites;
}

/** One head dip, in ms. `wait` is the gap after the previous dip ended (or after the run start). */
export interface Dip {
  wait: number;
  down: number;
  up: number;
}

/**
 * Turn bite steps into back-to-back dip segments for a run of `cells` steps of
 * `stepMs` each. Dips never overlap and all end by `cells * stepMs`. Bites at
 * or past `cells` are ignored.
 */
export function chewPlan(bites: readonly number[], cells: number, stepMs: number): Dip[] {
  const dips: Dip[] = [];
  let prev = -1;
  for (const b of bites) {
    if (b < 0 || b >= cells || b <= prev) continue;
    // In units of a step: this dip starts at b + LEAD and the previous one ended
    // at prev + LEAD + 1 (only the last dip is ever shortened, and it has no
    // successor), so the gap is a whole number of steps.
    const wait = prev < 0 ? (b + BITE_LEAD) * stepMs : (b - prev - 1) * stepMs;
    const length = Math.min(1, cells - b - BITE_LEAD) * stepMs;
    const down = length * DOWN_SHARE;
    dips.push({ wait, down, up: length - down });
    prev = b;
  }
  return dips;
}

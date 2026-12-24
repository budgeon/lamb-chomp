/**
 * Chew: which cells of a run the sheep eats, when its head dips, and the
 * munches after a run that ate.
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
 *
 * `dipAt` and `nodDegrees` run on the UI thread inside an animated style, so
 * they carry the 'worklet' directive. They may use only plain values and other
 * worklets, and the constants they use must be declared above them: a worklet
 * copies those values at the moment it is defined.
 */
import type { State } from '../game';

/** Head dip depth as a share of the cell. */
export const CHEW_DEPTH = 0.14;

/**
 * The munches after a run that ate. `depth` and `between` are head positions as
 * shares of the cell; `nodDegrees` is the nod at full depth. `cutMs` is how long
 * the head takes back to rest when a new run cuts the munches short.
 */
export const MUNCH = {
  depth: 0.22,
  between: 0.1,
  nodDegrees: 10,
  downMs: 130,
  upMs: 130,
  lastUpMs: 170,
  cutMs: 30,
} as const;

/** Share of a step after which the bite starts (prototype pop moment). Shared with the tile pop in `pop.ts`. */
export const BITE_LEAD = 0.6;
/** Share of a dip spent going down; the rest is the way back up. */
const DOWN_SHARE = 3 / 7;
/** Slack in ms that absorbs rounding, so the head is at exactly 0 once a dip has ended. */
const TIME_SLACK = 1e-6;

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

/**
 * Head dip as a share of the cell, `t` ms into the run: 0 outside the dips,
 * CHEW_DEPTH at the lowest point of each. Both halves use `inOut(quad)`,
 * written out because a worklet cannot call an ordinary helper. UI thread.
 */
export function dipAt(dips: readonly Dip[], t: number): number {
  'worklet';
  let start = 0;
  for (const d of dips) {
    start += d.wait;
    if (t <= start) return 0;
    const end = start + d.down + d.up;
    if (t < end - TIME_SLACK) {
      const falling = t < start + d.down;
      const p = falling ? (t - start) / d.down : (end - t) / d.up;
      return CHEW_DEPTH * (p < 0.5 ? 2 * p * p : 1 - 2 * (1 - p) * (1 - p));
    }
    start = end;
  }
  return 0;
}

/**
 * Head positions (shares of the cell) after a run with `bites` bites, each
 * reached in `ms`: 2 munches for 1 or 2 bites, 3 for more, `[]` for none. Ends at rest.
 */
export function munchPlan(bites: number): { to: number; ms: number }[] {
  if (bites <= 0) return [];
  const count = bites <= 2 ? 2 : 3;
  const steps: { to: number; ms: number }[] = [];
  for (let k = 1; k <= count; k++) {
    steps.push({ to: MUNCH.depth, ms: MUNCH.downMs });
    steps.push(k < count ? { to: MUNCH.between, ms: MUNCH.upMs } : { to: 0, ms: MUNCH.lastUpMs });
  }
  return steps;
}

/**
 * Nod in degrees for a head `depth` (share of the cell): none up to the dip
 * depth, so dips never nod, then rising evenly to the full nod. UI thread.
 */
export function nodDegrees(depth: number): number {
  'worklet';
  const p = (depth - CHEW_DEPTH) / (MUNCH.depth - CHEW_DEPTH);
  return MUNCH.nodDegrees * Math.min(1, Math.max(0, p));
}

/**
 * Finish celebration timeline (ms from the clear), one source of truth for
 * `Finish.tsx` and `Sheep`'s hop. Pure constants, no platform code.
 *
 * - Butter wash over the grid: up to `washPeak` opacity, then back, 0–400 ms.
 * - Every sheep hops `hopLift` of a cell: 350–850 ms.
 * - The cleared card mounts at `cardAtMs` and fades in over `cardFadeMs`.
 */
export const FINISH = {
  washPeak: 0.45,
  washUpMs: 200,
  washDownMs: 200,
  hopDelayMs: 350,
  hopUpMs: 250,
  hopDownMs: 250,
  hopLift: 0.12,
  cardAtMs: 900,
  cardFadeMs: 200,
} as const;

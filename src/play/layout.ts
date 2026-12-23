/**
 * Cell sizing for the paddock. Same formula as the prototype's `size()`:
 *   clamp(floor(min((areaW - 14) / cols, (areaH - 26) / rows)), 28, 76)
 * where 14 and 26 are the board's own margin on both sides plus padding. Pure, no platform code.
 */

/**
 * Board margin per side, in points: the prototype's 6px fence, kept so that cells
 * keep their size. It is not the drawn fence's thickness: that reaches `FENCE_REACH`
 * (`fenceArt.ts`) past the grid and never affects sizing.
 */
export const FENCE = 6;
export const CELL_MIN = 28;
export const CELL_MAX = 76;

/** Extra horizontal room kept beside the board (prototype: 14 - 2*6). */
export const PAD_W = 2;
/** Extra vertical room kept around the board (prototype: 26 - 2*6). */
export const PAD_H = 14;

/**
 * Side length of one cell, in points, for a paddock area of `areaW` x `areaH`.
 * When the unclamped size is at least CELL_MIN, `cols * size + 2 * FENCE` fits
 * in `areaW` and `rows * size + 2 * FENCE` fits in `areaH`.
 */
export function cellSize(areaW: number, areaH: number, cols: number, rows: number): number {
  const byW = (areaW - 2 * FENCE - PAD_W) / cols;
  const byH = (areaH - 2 * FENCE - PAD_H) / rows;
  return Math.max(CELL_MIN, Math.min(CELL_MAX, Math.floor(Math.min(byW, byH))));
}

/** The narrowest window (iPhone SE) the header and page are drawn for. */
export const FULL_WIDTH = 375;
/** Text sizes this close to 1 are the default: the system's number may be a rounding error off. */
export const TEXT_SIZE_TOLERANCE = 0.01;

/**
 * How far the star row is drawn above its place in the layout, in points. The fence
 * reaches 26 pt above the grid (`FENCE_REACH`) and the grid may be only 13 pt below
 * the paddock's top, so a back row can come 13 pt into the header. Small letters end
 * 12.4 pt above the paddock; 2 is the smallest whole number that leaves 1 pt between.
 * Narrow windows have the least room at the default size. Elsewhere nothing moves.
 */
export function starRowLift(windowWidth: number, fontScale: number): number {
  return windowWidth < FULL_WIDTH || fontScale < 1 - TEXT_SIZE_TOLERANCE ? 2 : 0;
}

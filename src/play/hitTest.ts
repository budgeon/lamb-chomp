/**
 * Hit test: a point in the paddock to a board cell. Pure, no platform code.
 *
 * The paddock centres the fenced board on both axes (`alignItems` and
 * `justifyContent: 'center'` in FieldScreen). The fenced board is
 * `cols * cell + 2 * FENCE` wide and `rows * cell + 2 * FENCE` high, so the
 * fence cancels out and the grid's top-left corner sits at
 * `((areaW - cols * cell) / 2, (areaH - rows * cell) / 2)`.
 *
 * Each cell covers the half-open square [left, left + cell) x [top, top + cell).
 * Points on the fence, in the empty paddock around the board, or non-finite
 * points give `null`. Never clamps into the grid.
 */
import type { Point } from '../input/swipe';

/**
 * Index (`row * cols + col`, scan order) of the cell under `p`, where `p` is
 * relative to the paddock's top-left corner, or `null` if `p` is not on the grid.
 */
export function cellAt(
  p: Point,
  areaW: number,
  areaH: number,
  cols: number,
  rows: number,
  cell: number,
): number | null {
  if (!(cell > 0) || cols < 1 || rows < 1) return null;
  const left = (areaW - cols * cell) / 2;
  const top = (areaH - rows * cell) / 2;
  const col = Math.floor((p.x - left) / cell);
  const row = Math.floor((p.y - top) / cell);
  if (!Number.isFinite(col) || !Number.isFinite(row)) return null;
  if (col < 0 || col >= cols || row < 0 || row >= rows) return null;
  return row * cols + col;
}

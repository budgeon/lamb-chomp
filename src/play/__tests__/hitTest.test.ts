/// <reference types="jest" />
/**
 * Hit test (AC5: the fence and the paddock around the board hit nothing;
 * AC24: pure module under src/play, scanned by purity.test.ts).
 *
 * Areas are sized like the paddock on the iPhone SE (375 x 667) and the
 * iPhone Pro Max (440 x 956), with cells from the real `cellSize`, on the
 * 6 x 6 boards (fields 2 to 6) and the 6 x 7 boards (fields 7 and 8).
 */
import * as fc from 'fast-check';

import { cellAt } from '../hitTest';
import { FENCE, cellSize } from '../layout';

interface Case {
  name: string;
  areaW: number;
  areaH: number;
  cols: number;
  rows: number;
}

const CASES: Case[] = [
  { name: 'SE 6x6', areaW: 343, areaH: 381, cols: 6, rows: 6 },
  { name: 'SE 6x7', areaW: 343, areaH: 381, cols: 6, rows: 7 },
  { name: 'Pro Max 6x6', areaW: 408, areaH: 641, cols: 6, rows: 6 },
  { name: 'Pro Max 6x7', areaW: 408, areaH: 641, cols: 6, rows: 7 },
];

function geometry(c: Case) {
  const cell = cellSize(c.areaW, c.areaH, c.cols, c.rows);
  const left = (c.areaW - c.cols * cell) / 2;
  const top = (c.areaH - c.rows * cell) / 2;
  return { cell, left, top };
}

describe('cellAt', () => {
  it.each(CASES)('$name: the centre and four inside corners of every cell map to it', (c) => {
    const { cell, left, top } = geometry(c);
    // The board is not flush with the paddock's corner, so a missing centring
    // offset would shift every cell.
    expect(left).toBeGreaterThan(FENCE);
    expect(top).toBeGreaterThan(FENCE);
    for (let r = 0; r < c.rows; r++) {
      for (let col = 0; col < c.cols; col++) {
        const x0 = left + col * cell;
        const y0 = top + r * cell;
        const points = [
          { x: x0 + cell / 2, y: y0 + cell / 2 },
          { x: x0 + 0.5, y: y0 + 0.5 },
          { x: x0 + cell - 0.5, y: y0 + 0.5 },
          { x: x0 + 0.5, y: y0 + cell - 0.5 },
          { x: x0 + cell - 0.5, y: y0 + cell - 0.5 },
        ];
        for (const p of points) {
          expect(cellAt(p, c.areaW, c.areaH, c.cols, c.rows, cell)).toBe(r * c.cols + col);
        }
      }
    }
  });

  it.each(CASES)('$name: the fence, the paddock beside the board and outside points give null', (c) => {
    const { cell, left, top } = geometry(c);
    const right = left + c.cols * cell;
    const bottom = top + c.rows * cell;
    const midX = c.areaW / 2;
    const midY = c.areaH / 2;
    const half = FENCE / 2;
    const misses = [
      // On the fence, each side (middle of the fence's thickness).
      { x: left - half, y: midY },
      { x: right + half, y: midY },
      { x: midX, y: top - half },
      { x: midX, y: bottom + half },
      // Fence corners.
      { x: left - half, y: top - half },
      { x: right + half, y: bottom + half },
      // Empty paddock beside, above and below the board.
      { x: 1, y: midY },
      { x: c.areaW - 1, y: midY },
      { x: midX, y: 1 },
      { x: midX, y: c.areaH - 1 },
      // Outside the paddock altogether.
      { x: -20, y: midY },
      { x: midX, y: c.areaH + 20 },
      // Non-finite input.
      { x: Number.NaN, y: midY },
      { x: midX, y: Number.POSITIVE_INFINITY },
    ];
    for (const p of misses) {
      expect(cellAt(p, c.areaW, c.areaH, c.cols, c.rows, cell)).toBeNull();
    }
  });

  it('edges: the grid origin is in column 0 and row 0; one cell past the grid is null', () => {
    // 375 x 400, 6 x 6: cell 60, origin (7.5, 20) (the FieldScreen test harness size).
    const cell = cellSize(375, 400, 6, 6);
    expect(cell).toBe(60);
    const left = 7.5;
    const top = 20;
    expect(cellAt({ x: left, y: top }, 375, 400, 6, 6, cell)).toBe(0);
    expect(cellAt({ x: left + 6 * cell - 0.01, y: top }, 375, 400, 6, 6, cell)).toBe(5);
    expect(cellAt({ x: left + 6 * cell, y: top }, 375, 400, 6, 6, cell)).toBeNull();
    expect(cellAt({ x: left, y: top + 6 * cell }, 375, 400, 6, 6, cell)).toBeNull();
    expect(cellAt({ x: left - 0.01, y: top }, 375, 400, 6, 6, cell)).toBeNull();
    expect(cellAt({ x: left, y: top - 0.01 }, 375, 400, 6, 6, cell)).toBeNull();
  });

  it('property: every point strictly inside cell (c, r) maps to r * cols + c', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...CASES),
        fc.nat(),
        fc.nat(),
        fc.double({ min: 0.001, max: 0.999, noNaN: true }),
        fc.double({ min: 0.001, max: 0.999, noNaN: true }),
        (c, ci, ri, fx, fy) => {
          const { cell, left, top } = geometry(c);
          const col = ci % c.cols;
          const r = ri % c.rows;
          const p = { x: left + (col + fx) * cell, y: top + (r + fy) * cell };
          return cellAt(p, c.areaW, c.areaH, c.cols, c.rows, cell) === r * c.cols + col;
        },
      ),
    );
  });
});

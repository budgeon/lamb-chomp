/// <reference types="jest" />
import * as fc from 'fast-check';

import { LEVELS } from '../../game';
import { FENCE_REACH } from '../fenceArt';
import { CELL_MAX, CELL_MIN, FENCE, cellSize, starRowLift } from '../layout';

describe('cellSize (AC3 sizing)', () => {
  it('matches the prototype insets (14 wide, 26 high)', () => {
    // floor(min((343-14)/5, (500-26)/5)) = floor(min(65.8, 94.8)) = 65
    expect(cellSize(343, 500, 5, 5)).toBe(65);
  });

  it('iPhone SE estimate fits field 1 with its fence', () => {
    const c = cellSize(343, 500, 5, 5);
    expect(5 * c + 2 * FENCE).toBeLessThanOrEqual(343);
  });

  it('clamps a large area to CELL_MAX (76)', () => {
    expect(CELL_MAX).toBe(76);
    expect(cellSize(2000, 2000, 5, 5)).toBe(76);
  });

  it('clamps a tiny area to CELL_MIN (28)', () => {
    expect(CELL_MIN).toBe(28);
    expect(cellSize(100, 100, 5, 5)).toBe(28);
  });

  it('is limited by height when height is the tighter side', () => {
    // width allows floor((400-14)/5) = 77, height allows floor((300-26)/5) = 54
    expect(cellSize(400, 300, 5, 5)).toBe(54);
  });

  it('uses columns for width and rows for height', () => {
    // 6 cols x 4 rows: floor(min((314-14)/6, (226-26)/4)) = min(50, 50) = 50
    expect(cellSize(314, 226, 6, 4)).toBe(50);
    expect(cellSize(314, 1000, 6, 4)).toBe(50);
    expect(cellSize(1000, 226, 6, 4)).toBe(50);
  });

  it('property: board plus fence fits whenever the unclamped size is at least CELL_MIN', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 3000 }),
        fc.integer({ min: 0, max: 3000 }),
        fc.integer({ min: 3, max: 10 }),
        fc.integer({ min: 3, max: 10 }),
        (w, h, cols, rows) => {
          const unclamped = Math.floor(Math.min((w - 14) / cols, (h - 26) / rows));
          const c = cellSize(w, h, cols, rows);
          expect(c).toBeGreaterThanOrEqual(CELL_MIN);
          expect(c).toBeLessThanOrEqual(CELL_MAX);
          expect(Number.isInteger(c)).toBe(true);
          if (unclamped >= CELL_MIN) {
            expect(cols * c + 2 * FENCE).toBeLessThanOrEqual(w);
            expect(rows * c + 2 * FENCE).toBeLessThanOrEqual(h);
          }
        },
      ),
    );
  });

  it('property: field 1 (5x5) fits for any area where the unclamped size is at least CELL_MIN', () => {
    fc.assert(
      fc.property(fc.double({ min: 0, max: 3000, noNaN: true }), fc.double({ min: 0, max: 3000, noNaN: true }), (w, h) => {
        const c = cellSize(w, h, 5, 5);
        if (Math.floor(Math.min((w - 14) / 5, (h - 26) / 5)) >= CELL_MIN) {
          expect(5 * c + 2 * FENCE).toBeLessThanOrEqual(w);
          expect(5 * c + 2 * FENCE).toBeLessThanOrEqual(h);
        }
      }),
    );
  });
});

// AC1 of art run 3: the drawn fence must not change a single cell. The areas are the
// paddock's on each phone, measured before the fence was drawn.
describe('cell sizes are frozen on both phones (AC1)', () => {
  const SIZES: Record<string, { se: number; max: number }> = {
    '5x5': { se: 65, max: 76 },
    '5x6': { se: 61, max: 76 },
    '6x5': { se: 54, max: 65 },
    '6x6': { se: 54, max: 65 },
    '6x7': { se: 52, max: 65 },
    '7x6': { se: 47, max: 56 },
    '7x7': { se: 47, max: 56 },
  };

  it.each([
    ['se', 343, 396],
    ['max', 408, 600],
  ] as const)('%s: all 100 fields', (phone, w, h) => {
    expect(LEVELS).toHaveLength(100);
    const shapes = LEVELS.map(({ rows }) => ({ cols: rows[0].length, rows: rows.length }));
    expect([...new Set(shapes.map((s) => `${s.cols}x${s.rows}`))].sort()).toEqual(Object.keys(SIZES));
    const wrong = shapes
      .map((s, i) => ({ field: i + 1, shape: `${s.cols}x${s.rows}`, cell: cellSize(w, h, s.cols, s.rows) }))
      .filter(({ shape, cell }) => cell !== SIZES[shape][phone]);
    expect(wrong).toEqual([]);
  });
});

describe('the star row stays clear of the fence (AC8)', () => {
  const SHAPES = [...new Set(LEVELS.map(({ rows }) => `${rows[0].length}x${rows.length}`))].map((s) => s.split('x').map(Number));
  /**
   * How far the lowest ink of the star row ends above the paddock: the 10 pt gap and
   * the room under the letters, from the font's own numbers on an iPhone SE
   * simulator, rounded down. The stars reach a little lower than the digits.
   */
  const CASES = [
    { width: 375, size: 0.823, ends: 12.38, lift: 2 },
    { width: 375, size: 0.882, ends: 12.61, lift: 2 },
    { width: 375, size: 0.941, ends: 12.85, lift: 2 },
    { width: 360, size: 1, ends: 12.76, lift: 2 },
    { width: 320, size: 1, ends: 13.09, lift: 2 },
  ];

  it('every board has at least 13 pt above it in the paddock', () => {
    expect(SHAPES).toHaveLength(7);
    for (const [cols, rows] of SHAPES) {
      for (const width of [320, 360, 375, 440]) {
        for (let height = 260; height <= 700; height += 0.5) {
          const cell = cellSize(width - 32, height, cols, rows);
          expect((height - rows * cell) / 2).toBeGreaterThanOrEqual(13);
        }
      }
    }
  });

  it.each(CASES)('is lifted $lift pt at $width pt wide and text size $size, at least 1 pt clear', ({ width, size, ends, lift }) => {
    expect(starRowLift(width, size)).toBe(lift);
    // The fence's top over the paddock's, on the board with the least room.
    const fence = FENCE_REACH.end - 13;
    expect(ends + starRowLift(width, size) - fence).toBeGreaterThanOrEqual(1);
  });

  it('does not move at the default or a larger size from 375 pt wide', () => {
    for (const width of [375, 393, 440, 1032]) {
      for (const size of [1 - 1e-6, 1, 1 + 1e-6, 1.118, 1.235, 1.353, 3.571]) expect(starRowLift(width, size)).toBe(0);
    }
  });
});

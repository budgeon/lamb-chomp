/// <reference types="jest" />
/**
 * Text sizes and row heights (art run 4, AC4, AC5, AC14). The star row is checked
 * with the real font and the real star pictures.
 *
 * What it cannot model: iOS's own text placement (Verify, screenshots).
 */
import * as fc from 'fast-check';
import { join } from 'path';

import { LEVELS } from '../../game';
import { pictureLoader } from '../../theme/__testutils__/compose';
import { FONTS } from '../../theme/__testutils__/font';
import { FENCE_REACH } from '../fenceArt';
import { cellSize, starRowLift } from '../layout';
import {
  FIELD_TEXT,
  HINT_MIN,
  NARROW_LIMIT,
  TEXT_LIMIT,
  WORLD_TITLE_LIMIT,
  headerRows,
  starDrop,
  textLimit,
  textScale,
  titleSize,
} from '../textLayout';
import { starSize } from '../uiArt';
import { GAP, NARROW, PRO_MAX, SE, SIDE, TEXT_SIZES, paddock, pixelsUp } from '../__testutils__/fieldRows';
import type { Phone } from '../__testutils__/fieldRows';

describe('text scale', () => {
  it('follows the text size up to XXXL, or 1.118 under 375 pt', () => {
    const scales = (width: number, max?: number) => [...new Set(TEXT_SIZES.map((size) => textScale(width, size, max)))];
    expect(scales(375)).toEqual([0.823, 0.882, 0.941, 1, 1.118, 1.235, TEXT_LIMIT]);
    expect(scales(375, WORLD_TITLE_LIMIT)).toEqual([0.823, 0.882, 0.941, 1, 1.118, WORLD_TITLE_LIMIT]);
    expect(scales(374.5)).toEqual([0.823, 0.882, 0.941, 1, NARROW_LIMIT]);
    expect(scales(320, WORLD_TITLE_LIMIT)).toEqual([0.823, 0.882, 0.941, 1, NARROW_LIMIT]);
  });

  it('the title is 38 pt, or 34 under 375 pt', () => {
    expect([320, 374.5, 375, 440].map(titleSize)).toEqual([34, 34, 38, 38]);
  });

  it('property: the scale never passes its limit, and rows never shrink as text grows', () => {
    const size = fc.double({ min: 0.5, max: 4, noNaN: true });
    fc.assert(
      fc.property(fc.integer({ min: 280, max: 1100 }), size, size, fc.constantFrom(TEXT_LIMIT, WORLD_TITLE_LIMIT), fc.constantFrom(2, 3), (width, a, b, max, scale) => {
        const [small, large] = [Math.min(a, b), Math.max(a, b)].map((s) => textScale(width, s, max));
        expect(large).toBeLessThanOrEqual(textLimit(width, max));
        expect(textLimit(width, max)).toBeLessThanOrEqual(width < 375 ? NARROW_LIMIT : max);
        expect(small).toBeLessThanOrEqual(large);
        const [low, high] = [headerRows(small, scale), headerRows(large, scale)];
        expect(low.numbers).toBeLessThanOrEqual(high.numbers);
        expect(low.stars).toBeLessThanOrEqual(high.stars);
        // Whole pixels, so everything placed in and under the rows stands on them too.
        for (const row of [low.numbers, low.stars]) expect(row * scale).toBeCloseTo(Math.round(row * scale), 6);
      }),
    );
  });
});

describe('the default text size keeps every cell (AC4, AC5)', () => {
  /** The same sizes as in `layout.test.ts`. */
  const CELLS: Record<string, [se: number, max: number]> = {
    '5x5': [65, 76],
    '5x6': [61, 76],
    '6x5': [54, 65],
    '6x6': [54, 65],
    '6x7': [52, 65],
    '7x6': [47, 56],
    '7x7': [47, 56],
  };

  it.each([
    // Measured in the app before the lettering, on both phones.
    [SE, 0, { top: 147, height: 396 }],
    [PRO_MAX, 1, { top: 188.333, height: 609.667 }],
  ] as const)('$name', (phone, column, place) => {
    const { top, height } = paddock(phone, 1, HINT_MIN);
    expect(top).toBeCloseTo(place.top, 2);
    expect(height).toBeCloseTo(place.height, 2);
    expect(LEVELS).toHaveLength(100);
    const wrong = LEVELS.flatMap(({ rows }, i) => {
      const cell = cellSize(phone.width - 2 * SIDE, height, rows[0].length, rows.length);
      return cell === CELLS[`${rows[0].length}x${rows.length}`][column] ? [] : [{ field: i + 1, cell }];
    });
    expect(wrong).toEqual([]);
  });
});

describe('the star row ends above the fence (AC14)', () => {
  const load = pictureLoader(join(__dirname, '../../../assets/ui'));

  /** Room under a star's ink inside its box, measured on the picture. */
  function underStar(size: number, on: boolean, scale: number): number {
    const { width, height, data } = load(`star-${on ? 'on' : 'off'}-${size}`, scale);
    let last = -1;
    for (let i = 0; i < width * height; i++) if (data[4 * i + 3] >= 16) last = Math.floor(i / width);
    expect(last).toBeGreaterThan(0);
    return size + 1 - (last + 1) / scale;
  }

  /** How far the lowest digit and the lowest star ink end above the paddock, placed on whole pixels like the app. */
  function ends(phone: Phone, size: number): { digits: number; stars: number } {
    const { width, scale } = phone;
    const k = textScale(width, size);
    const { top } = paddock(phone, size, HINT_MIN);
    const row = headerRows(k, scale).stars;
    const rowTop = top - GAP - row;
    const onPixel = (y: number) => Math.round(y * scale) / scale;
    const font = FIELD_TEXT.targets * k;

    const line = pixelsUp(FONTS.hand.natural * font, scale);
    const baseline = onPixel(rowTop + (row - line) / 2) + FONTS.hand.ascent * font;
    const star = starSize(FIELD_TEXT.star * k);
    const starEnd = onPixel(rowTop + (row - star) / 2 - starDrop(k)) + star;
    const under = Math.min(underStar(star, true, scale), underStar(star, false, scale));
    const lift = starRowLift(width, size);
    return {
      digits: top + lift - (baseline - FONTS.hand.ink('0123456789≤·Bestin', font)!.bottom),
      stars: top + lift - (starEnd - under),
    };
  }

  describe.each([SE, PRO_MAX, NARROW])('$name', (phone) => {
    it.each(TEXT_SIZES)('at text size %d', (size) => {
      const { digits, stars } = ends(phone, size);
      // A board has at least 13 pt above it (`layout.test.ts`), and the fence reaches 26.
      expect(FENCE_REACH.end - 13).toBe(13);
      expect(digits).toBeGreaterThanOrEqual(14);
      expect(stars).toBeGreaterThanOrEqual(14);
      // Level with the digits, but for whole pixels and the room under each star.
      expect(Math.abs(stars - digits)).toBeLessThanOrEqual(1);

      const { height } = paddock(phone, size, HINT_MIN);
      const close = LEVELS.flatMap(({ rows }, i) => {
        const cell = cellSize(phone.width - 2 * SIDE, height, rows[0].length, rows.length);
        const fence = FENCE_REACH.end - (height - rows.length * cell) / 2;
        const clear = Math.min(digits, stars) - fence;
        return clear >= 1 ? [] : [{ field: i + 1, clear }];
      });
      expect(close).toEqual([]);
    });
  });
});

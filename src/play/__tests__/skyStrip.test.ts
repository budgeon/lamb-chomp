/// <reference types="jest" />
/** Where the strip of sky and its ink line go (art run 4: AC15). Numbers only; `topBarContrast.test.ts` has the pixels. */
import { PAGE_PARTS } from '../pageArt';
import type { Placed } from '../pictureParts';
import { STRIP_LINE_REACH, skyStrip, topBarHeight } from '../skyStrip';
import { UI_PARTS } from '../uiArt';

type Part = 'page-sky' | 'strip-line';
const size = (part: Part) => (part === 'page-sky' ? PAGE_PARTS[part] : UI_PARTS[part]);

/** One of the two layers from left to right, checked to cover `width` once. */
function layer(items: Placed<Part>[], part: Part, width: number): Placed<Part>[] {
  const pieces = items.filter((p) => p.part === part);
  let at = 0;
  for (const p of pieces) {
    expect(p.left).toBeCloseTo(at, 6);
    at += p.width;
    // The picture fills its window, at its own size.
    const { width: w, height: h } = size(part);
    expect(p.dx).toBeLessThanOrEqual(0);
    expect(p.dy).toBeLessThanOrEqual(0);
    expect(p.dx + w).toBeGreaterThanOrEqual(p.width - 1e-6);
    expect(p.dy + h).toBeGreaterThanOrEqual(p.height - 1e-6);
  }
  expect(at).toBeCloseTo(width, 6);
  return pieces;
}

describe.each([
  { name: 'iPhone SE', width: 375, top: 20, scale: 2 },
  { name: 'Pro Max', width: 440, top: 62, scale: 3 },
  { name: '320 pt', width: 320, top: 20, scale: 2 },
  { name: 'iPad', width: 1032, top: 24, scale: 2 },
  { name: 'iPad on its side', width: 1376, top: 24, scale: 2 },
])('$name', ({ width, top, scale }) => {
  const height = topBarHeight(top);
  const items = skyStrip(width, height, scale);

  it('the sky covers the strip, and the line its lower edge', () => {
    expect(height).toBe(top + 68);
    for (const p of layer(items, 'page-sky', width)) expect({ top: p.top, height: p.height }).toEqual({ top: 0, height });
    for (const p of layer(items, 'strip-line', width)) {
      expect({ top: p.top, height: p.height, dy: p.dy }).toEqual({ top: height - 4, height: 8, dy: 0 });
      expect(p.top + p.height).toBe(height + STRIP_LINE_REACH);
    }
    // The line is drawn over the sky.
    expect(items.findIndex(({ part }) => part === 'strip-line')).toBeGreaterThan(items.findLastIndex(({ part }) => part === 'page-sky'));
  });

  it('every second copy is mirrored, and everything is on whole pixels', () => {
    for (const part of ['page-sky', 'strip-line'] as const) {
      const pieces = layer(items, part, width);
      expect(pieces).toHaveLength(width > 480 ? 3 : 1);
      expect(pieces.map(({ flipX }) => !!flipX)).toEqual(width > 480 ? [true, false, true] : [false]);
    }
    for (const p of items) {
      for (const v of [p.left, p.top, p.width, p.height, p.dx, p.dy]) expect(Math.abs(v * scale - Math.round(v * scale))).toBeLessThan(1e-6);
    }
  });
});

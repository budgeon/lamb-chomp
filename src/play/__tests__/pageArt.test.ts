/// <reference types="jest" />
/** Where the pieces of the page go (AC10, AC11). Geometry only; the pixels are in `pageContrast.test.ts`. */
import * as fc from 'fast-check';

import { PAGE_PARTS, pageLayout } from '../pageArt';
import type { Fill, PagePart, PageWindow } from '../pageArt';
import type { Placed } from '../pictureParts';

type Item = Placed<PagePart> | Fill;
type Shown = Placed<PagePart>;

const isPicture = (item: Item): item is Shown => 'part' in item;
const right = (item: Item) => item.left + item.width;
const bottom = (item: Item) => item.top + item.height;
const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;

/** Everything wrong with a layout, or an empty list. */
function problems(win: PageWindow, items: Item[]): string[] {
  const found: string[] = [];
  const pictures = items.filter(isPicture);

  // From the first flat colour that touches the top, down to the bottom.
  let y = 0;
  for (const fill of items.filter((i): i is Fill => !isPicture(i))) {
    if (!near(fill.left, 0) || !near(fill.width, win.width)) found.push(`${fill.fill} is not as wide as the window`);
    if (fill.top <= y + 1e-6) y = Math.max(y, bottom(fill));
  }
  if (!near(y, win.height)) found.push(`the flat colours stop at ${y}`);

  for (const item of pictures) {
    const { width, height } = PAGE_PARTS[item.part];
    const inside = [item.left, item.top, win.width - right(item), win.height - bottom(item)].every((v) => v >= -1e-6);
    if (!inside) found.push(`${item.part} leaves the window`);
    const cropped = [-item.dx, -item.dy, item.dx + width - item.width, item.dy + height - item.height];
    if (cropped.some((v) => v < -1e-6)) found.push(`${item.part} shows more than its picture`);
  }

  // Each row of copies runs right across, and neighbours meet at the same edge of the picture.
  const rows = new Map<string, Shown[]>();
  for (const item of pictures.filter((i) => PAGE_PARTS[i.part].bleed.includes('left'))) {
    const row = `${item.part} at ${item.top}`;
    rows.set(row, [...(rows.get(row) ?? []), item]);
  }
  if (!pictures.some((i) => i.part === 'page-sky')) found.push('no sky');
  if (!pictures.some((i) => i.part === 'page-foreground')) found.push('no foreground');
  for (const [row, copies] of rows) {
    let x = 0;
    copies.forEach((copy, i) => {
      if (!near(copy.left, x)) found.push(`${row} has a gap or overlap at ${x}`);
      x = right(copy);
      if (i === 0) return;
      const last = copies[i - 1];
      const whole = near(copy.dx, 0) && near(last.width - last.dx, PAGE_PARTS[last.part].width);
      if (!whole || !!copy.flipX === !!last.flipX || !!copy.flipY !== !!last.flipY) {
        found.push(`${row} does not mirror its neighbour at ${copy.left}`);
      }
    });
    if (!near(x, win.width)) found.push(`${row} stops at ${x}`);
  }
  return found;
}

describe('the page covers the window (AC11)', () => {
  it.each([
    [320, 568],
    [360, 640],
    [375, 667],
    [390, 844],
    [440, 956],
    [744, 1133],
    [834, 1194],
    [1032, 1376],
    [1133, 744],
    [1376, 1032],
  ])('covers %d x %d', (width, height) => {
    for (const scale of [1, 2, 3]) {
      for (const inset of [0, 20, 34]) {
        const win = { width, height, bottom: inset };
        expect(problems(win, pageLayout(win, 149, scale))).toEqual([]);
      }
    }
  });

  it('covers any window, with any header, and never scales a picture', () => {
    const size = (min: number, max: number) => fc.integer({ min, max });
    fc.assert(
      fc.property(
        size(300, 1400),
        size(480, 1400),
        size(0, 40),
        fc.double({ min: 0, max: 1, noNaN: true }),
        fc.constantFrom(1, 2, 3),
        (width, height, inset, header, scale) => {
          const win = { width, height, bottom: inset };
          const items = pageLayout(win, 100 + header * (height / 2 - 100), scale);
          expect(problems(win, items)).toEqual([]);
          // Whole pixels, or the ink lines blur.
          for (const item of items) {
            const edges = [item.left, item.top, item.width, item.height, ...(isPicture(item) ? [item.dx, item.dy] : [])];
            expect(edges.filter((v) => !near(v * scale, Math.round(v * scale)))).toEqual([]);
          }
        },
      ),
      { numRuns: 300 },
    );
  });

  it('covers the last part of a pixel of a window between pixels', () => {
    const items = pageLayout({ width: 375.3, height: 667.4, bottom: 0 }, 149, 2);
    const sky = items.filter(isPicture).filter((i) => i.part === 'page-sky');
    expect(right(sky[sky.length - 1])).toBeGreaterThanOrEqual(375.3);
    expect(Math.max(...items.map(bottom))).toBeGreaterThanOrEqual(667.4);
  });
});

describe('the sun shows only where it is clear of the text (AC13)', () => {
  const win = { width: 375, height: 667, bottom: 0 };
  const withoutSun = (items: Item[]) => items.filter((i) => !(isPicture(i) && i.part === 'page-sun'));

  it('shows the sun at the default text size, also a rounding error away from it', () => {
    const page = pageLayout(win, 149, 2);
    expect(page.filter((i) => isPicture(i) && i.part === 'page-sun')).toHaveLength(1);
    for (const fontScale of [1, 1 + 1e-6, 1 - 1e-6]) expect(pageLayout(win, 149, 2, fontScale)).toEqual(page);
  });

  // The multipliers React Native uses for iOS's text sizes (`RCTUtils.mm`), and one accessibility size.
  it.each([0.823, 0.882, 0.941, 1.118, 1.235, 1.353, 3.571])('leaves out only the sun at text size %d', (fontScale) => {
    const page = pageLayout(win, 149, 2);
    const resized = pageLayout(win, 149, 2, fontScale);
    expect(resized).toHaveLength(page.length - 1);
    expect(resized).toEqual(withoutSun(page));
  });

  it.each([
    [320, false],
    [360, false],
    [374, false],
    [375, true],
    [393, true],
    [1032, true],
  ])('at %d pt wide the sun shows: %s', (width, sun) => {
    const items = pageLayout({ ...win, width }, 149, 2);
    expect(items.some((i) => isPicture(i) && i.part === 'page-sun')).toBe(sun);
    expect(items.filter((i) => isPicture(i) && i.part === 'page-trees')).toHaveLength(1);
  });
});

describe('the horizon follows the paddock (AC10)', () => {
  const win = { width: 440, height: 956, bottom: 34 };
  /** Where the top of a whole picture is, or would be if it were not cropped. */
  const tops = (hz: number) => {
    const at = (part: PagePart) => {
      const item = pageLayout(win, hz, 3).find((i): i is Shown => isPicture(i) && i.part === part)!;
      return item.top + item.dy;
    };
    return { sky: at('page-sky'), sun: at('page-sun'), trees: at('page-trees'), front: at('page-foreground') };
  };

  it('the hills move with the paddock, and the foreground stays with the buttons', () => {
    // The horizon lies 240 below the top of the sky picture; the buttons end 16 above the safe area.
    expect(tops(191)).toEqual({ sky: 191 - 240, sun: 191 - 78, trees: 191 - 24, front: 956 - 34 - 16 - 185 });
    expect(tops(260)).toEqual({ sky: 260 - 240, sun: 260 - 78, trees: 260 - 24, front: 956 - 34 - 16 - 185 });
  });

  it('the sun is 48 from the right edge, where it shows, and the trees near the middle, at any width', () => {
    for (const width of [320, 375, 440, 1032]) {
      const items = pageLayout({ ...win, width }, 191, 2).filter(isPicture);
      const middle = (part: PagePart) => {
        const all = items.filter((i) => i.part === part);
        expect(all).toHaveLength(1);
        return all[0].left + all[0].width / 2;
      };
      if (width >= 375) expect(middle('page-sun')).toBe(width - 48);
      expect(Math.abs(middle('page-trees') - width * 0.53)).toBeLessThanOrEqual(0.25);
    }
  });
});

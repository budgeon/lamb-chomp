/// <reference types="jest" />
/**
 * Where the drawn panels, stars and lines go (art run 4: AC15). Numbers only;
 * `panelJoins.test.ts` measures the pictures.
 */
import * as fc from 'fast-check';

import {
  CORNERS,
  PANEL_FAMILY,
  PANEL_MARGIN,
  PANEL_SAFE,
  PANEL_VARIANTS,
  STAR_SIZES,
  UI_PARTS,
  panelWindows,
  ruleWindows,
  starSize,
} from '../uiArt';
import type { PanelVariant } from '../uiArt';
import type { Placed } from '../pictureParts';

type Box = Pick<Placed<string>, 'left' | 'top' | 'width' | 'height'>;

const area = (b: Box) => b.width * b.height;
const overlap = (a: Box, b: Box) =>
  Math.max(0, Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left)) *
  Math.max(0, Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top));

/** What is wrong with windows that should cover `whole` once: gaps, overlaps, or a picture that ends too soon. */
function problems(windows: readonly Placed<keyof typeof UI_PARTS>[], whole: Box): string[] {
  const found: string[] = [];
  windows.forEach((a, i) => {
    for (const b of windows.slice(i + 1)) if (overlap(a, b) > 1e-6) found.push(`${a.part} overlaps ${b.part}`);
    const { width, height } = UI_PARTS[a.part];
    if (a.dx > 1e-6 || a.dy > 1e-6 || a.dx + width < a.width - 1e-6 || a.dy + height < a.height - 1e-6) {
      found.push(`${a.part} does not fill its window`);
    }
    if (Math.abs(overlap(a, whole) - area(a)) > 1e-6) found.push(`${a.part} leaves the panel`);
  });
  const covered = windows.reduce((sum, w) => sum + area(w), 0);
  if (Math.abs(covered - area(whole)) > 1e-6) found.push(`covers ${covered} of ${area(whole)}`);
  return found;
}

const around = (w: number, h: number): Box => ({
  left: -PANEL_MARGIN,
  top: -PANEL_MARGIN,
  width: w + 2 * PANEL_MARGIN,
  height: h + 2 * PANEL_MARGIN,
});

const panels = fc
  .record({ variant: fc.constantFrom(...PANEL_VARIANTS), scale: fc.constantFrom(1, 2, 3), x: fc.nat(1000), y: fc.nat(1000) })
  .map(({ variant, scale, x, y }) => {
    const { min, arm } = PANEL_FAMILY[variant];
    const pick = (lo: number, hi: number, part: number) => Math.round((lo + ((hi - lo) * part) / 1000) * scale) / scale;
    return { variant, scale, w: pick(min.width, 2 * arm.width, x), h: pick(min.height, 2 * arm.height, y) };
  });

describe('a panel is four windows, at any size (AC15)', () => {
  it('they cover the panel and its margin exactly once, one picture for each corner', () => {
    fc.assert(
      fc.property(panels, ({ variant, scale, w, h }) => {
        const windows = panelWindows(variant, w, h, scale);
        expect(windows.map(({ part }) => part)).toEqual(CORNERS.map((corner) => `${variant}-${corner}`));
        expect(problems(windows, around(w, h))).toEqual([]);
        for (const p of windows) {
          for (const v of [p.left, p.top, p.width, p.height, p.dx, p.dy]) {
            expect(Math.abs(v * scale - Math.round(v * scale))).toBeLessThan(1e-6);
          }
        }
      }),
      { numRuns: 500 },
    );
  });

  it('each picture lies with its own corner on the corner of the panel', () => {
    fc.assert(
      fc.property(panels, ({ variant, scale, w, h }) => {
        for (const p of panelWindows(variant, w, h, scale)) {
          const { x, y } = UI_PARTS[p.part];
          expect(p.left + p.dx - x).toBeCloseTo(p.part.endsWith('l') ? 0 : w, 6);
          expect(p.top + p.dy - y).toBeCloseTo(/-t.$/.test(p.part) ? 0 : h, 6);
        }
      }),
    );
  });

  it('windows that are not cut at the middle are reported', () => {
    const uncut = panelWindows('cream', 163, 48, 2).map((p) => ({ ...p, left: p.left + p.dx, dx: 0, width: UI_PARTS[p.part].width }));
    expect(problems(uncut, around(163, 48))).toContain('cream-tl overlaps cream-tr');
  });

  it.each([
    ['cream', 513, 48],
    ['cream', 163, 33],
    ['tile-cream', 249, 249],
    ['card', 343, 449],
    ['row', 561, 56],
    ['pill', 42, 16],
  ] as const)('%s refuses %d x %d, which its pictures cannot draw', (variant, w, h) => {
    expect(() => panelWindows(variant, w, h, 2)).toThrow(`${variant} cannot be ${w} x ${h} pt`);
  });

  it.each([
    ['cream', 495, 48], // Undo on a 1032 pt window
    ['cream', 512, 48], // and on every window over 1066 pt
    ['thin', 96, 34],
    ['tile-cream', 241, 241],
    ['tile-locked', 63, 76], // 320 pt window
    ['card', 560, 390],
    ['row', 560, 90],
    ['pill', 170, 34],
    ['pill', 42, 17],
  ] as [PanelVariant, number, number][])('%s covers %d x %d', (variant, w, h) => {
    expect(panelWindows(variant, w, h, 3)).toHaveLength(4);
  });

  it('the room for text is never empty, even in the smallest panel', () => {
    for (const variant of PANEL_VARIANTS) {
      const { min } = PANEL_FAMILY[variant];
      expect(min.width - 2 * PANEL_SAFE[variant].x).toBeGreaterThan(0);
      expect(min.height - 2 * PANEL_SAFE[variant].y).toBeGreaterThan(0);
    }
  });
});

describe('the line under a world title', () => {
  it.each([288, 343, 408, 1000, 1008])('is two halves that cover %d pt once, the second mirrored', (w) => {
    const windows = ruleWindows(w, 3);
    expect(problems(windows, { left: 0, top: -3, width: w, height: 6 })).toEqual([]);
    expect(windows.map(({ flipX }) => !!flipX)).toEqual([false, true]);
    // Each half's thin end lies at an end of the line.
    expect(windows[0].dx).toBe(0);
    expect(windows[1].left + windows[1].dx + UI_PARTS.rule.width).toBeCloseTo(w, 6);
  });

  it('refuses a line longer than two halves', () => {
    expect(() => ruleWindows(1009, 2)).toThrow('at most 1008 pt');
  });
});

describe('star sizes', () => {
  it('takes the largest drawn star that is not larger than asked for', () => {
    expect([14, 14.5, 14 * 1.353, 18.9, 26 * 1.353, 100].map(starSize)).toEqual([14, 14, 16, 16, 32, 32]);
    expect(STAR_SIZES.map(starSize)).toEqual([...STAR_SIZES]);
  });

  it('never goes below the smallest one, and forgives a rounding error', () => {
    expect([5, 11.9, 12, 13.9999999].map(starSize)).toEqual([12, 12, 12, 14]);
  });
});

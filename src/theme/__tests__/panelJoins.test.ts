/// <reference types="jest" />
/**
 * The drawn panels put together from their four pictures (art run 4: AC15, AC16).
 * Reads the exported PNGs and stacks them as the app does, at every size a panel
 * can have: Undo is 139 pt wide on a 320 pt window and 495 on a 1032 pt one, and
 * odd numbers of pixels are included.
 */
import { join } from 'path';

import manifest from '../../../assets/ui/manifest.json';
import { PANEL_FAMILY, PANEL_MARGIN, PANEL_VARIANTS, panelWindows } from '../../play/uiArt';
import type { PanelPart, PanelVariant } from '../../play/uiArt';
import { rgb } from '../__testutils__/colour';
import { compose, pictureLoader } from '../__testutils__/compose';
import type { LoadPicture, Rgba } from '../__testutils__/compose';

const load: LoadPicture<PanelPart> = pictureLoader(join(__dirname, '../../../assets/ui'));
const LINE: Record<PanelVariant, number> = {
  cream: 2.4,
  butter: 2.4,
  dull: 2.4,
  thin: 1.6,
  'tile-cream': 2.4,
  'tile-butter': 3,
  'tile-locked': 1.5,
  card: 2.8,
  row: 1.8,
  'row-trying': 3.4,
  pill: 1.6,
};
/** The line is never thinner than this part of its nominal width. */
const THINNEST = 0.45;
/**
 * Largest difference (0..255) between two pixels that touch across a cut. It is not 0:
 * the arms are not quite level, and a panel an odd number of pixels wide is cut a pixel
 * further from one corner than from the other; Chrome also smooths mirrored edges a little
 * differently. Measured on the export: at most 49, a fifth of a pixel. A line 1 pt out of
 * place gives over 120, even at 1x.
 */
const JOIN_TOLERANCE = 60;

/** The two rows of pixels on both sides of a cut, each in RGBA. `across`: the left and right halves meet. */
function cut(variant: PanelVariant, across: boolean, size: number, scale: number, from = load): [Uint8Array, Uint8Array] {
  const { min } = PANEL_FAMILY[variant];
  // The other direction does not matter here: any size will do.
  const other = Math.max(48, across ? min.height : min.width);
  const [w, h] = across ? [size, Math.min(other, 2 * PANEL_FAMILY[variant].arm.height)] : [other, size];
  const windows = panelWindows(variant, w, h, scale);
  const px = 1 / scale;
  const box = across
    ? { left: windows[1].left - px, top: -PANEL_MARGIN, width: 2 * px, height: h + 2 * PANEL_MARGIN }
    : { left: -PANEL_MARGIN, top: windows[2].top - px, width: w + 2 * PANEL_MARGIN, height: 2 * px };
  const { data, width, height } = compose({ ...box, scale }, windows, from);
  const count = across ? height : width;
  const [a, b] = [new Uint8Array(count * 4), new Uint8Array(count * 4)];
  for (let i = 0; i < count; i++) {
    const at = across ? i * 2 : i;
    a.set(data.subarray(at * 4, at * 4 + 4), i * 4);
    const next = across ? at + 1 : at + width;
    b.set(data.subarray(next * 4, next * 4 + 4), i * 4);
  }
  return [a, b];
}

/** The largest difference in one channel, colours weighted by their alpha. */
function step(a: Uint8Array, b: Uint8Array): number {
  let worst = 0;
  for (let i = 0; i < a.length; i += 4) {
    worst = Math.max(worst, Math.abs(a[i + 3] - b[i + 3]));
    for (let c = 0; c < 3; c++) worst = Math.max(worst, Math.abs(a[i + c] * a[i + 3] - b[i + c] * b[i + 3]) / 255);
  }
  return worst;
}

/** How far a pixel is from the panel's fill (0) towards its line (1). See-through pixels count as fill. */
function darkness(variant: PanelVariant): (data: Uint8Array, i: number) => number {
  const { fill, line } = manifest.signatures.panels[variant];
  const sum = (hex: string) => rgb(hex).reduce((total, c) => total + c, 0);
  const [light, dark] = [sum(fill), sum(line)];
  return (data, i) => (data[i + 3] < 128 ? 0 : (light - data[i] - data[i + 1] - data[i + 2]) / (light - dark));
}

/** Pixels of line at the two ends of one side of a cut. */
function lineAtEnds(variant: PanelVariant, side: Uint8Array): [number, number] {
  const dark = darkness(variant);
  const count = side.length / 4;
  const ends: [number, number] = [0, 0];
  for (let i = 0; i < count; i++) if (dark(side, i * 4) >= 0.5) ends[i < count / 2 ? 0 : 1]++;
  return ends;
}

/** Every size in whole pixels, from the smallest panel to the largest its pictures cover. */
function sizes(variant: PanelVariant, across: boolean, scale: number): number[] {
  const { min, arm } = PANEL_FAMILY[variant];
  const [lo, hi] = across ? [min.width, 2 * arm.width] : [min.height, 2 * arm.height];
  return Array.from({ length: (hi - lo) * scale + 1 }, (_, i) => lo + i / scale);
}

/** A copy of the pictures in which `part` is moved 1 pt down (`dy`) or right. */
function shifted(part: PanelPart, dx: number, dy: number): LoadPicture<PanelPart> {
  return (name, scale) => {
    const good = load(name, scale);
    if (name !== part) return good;
    const { width, height } = good;
    const data = new Uint8Array(good.data.length);
    for (let y = dy * scale; y < height; y++) {
      for (let x = dx * scale; x < width; x++) {
        const from = ((y - dy * scale) * width + x - dx * scale) * 4;
        data.set(good.data.subarray(from, from + 4), (y * width + x) * 4);
      }
    }
    return { width, height, data };
  };
}

describe.each(PANEL_VARIANTS)('%s (AC16)', (variant) => {
  it.each([1, 2, 3])('has no step, and at least 45%% of its line, at either cut at every size at %dx', (scale) => {
    // A line of less than a pixel is only a shade at 1x; there the steps are enough.
    const least = scale === 1 ? 0 : Math.floor(LINE[variant] * THINNEST * scale);
    const wrong: string[] = [];
    for (const across of [true, false]) {
      for (const size of sizes(variant, across, scale)) {
        const [a, b] = cut(variant, across, size, scale);
        const what = `${across ? 'width' : 'height'} ${size.toFixed(2)}`;
        const difference = step(a, b);
        if (difference > JOIN_TOLERANCE) wrong.push(`${what}: step of ${difference.toFixed(0)}`);
        if (Math.min(...lineAtEnds(variant, a), ...lineAtEnds(variant, b)) < least) wrong.push(`${what}: thin line`);
      }
    }
    expect(wrong).toEqual([]);
  });

  it.each([
    ['top right', 'tr', 0, 1, true],
    ['bottom left', 'bl', 1, 0, false],
  ] as const)('a %s picture 1 pt out of place is caught', (_what, corner, dx, dy, across) => {
    const { min } = PANEL_FAMILY[variant];
    for (const scale of [1, 2, 3]) {
      const size = (across ? min.width : min.height) + 1;
      expect(step(...cut(variant, across, size, scale, shifted(`${variant}-${corner}`, dx, dy)))).toBeGreaterThan(2 * JOIN_TOLERANCE);
    }
  });
});

describe('the outline is closed all the way round (AC16)', () => {
  /** Whether a path that never crosses the line leads from the middle of the panel to outside it. */
  function leaks(variant: PanelVariant, { width, height, data }: Rgba): boolean {
    const dark = darkness(variant);
    const seen = new Uint8Array(width * height);
    const start = (height >> 1) * width + (width >> 1);
    const todo = [start];
    seen[start] = 1;
    while (todo.length) {
      const at = todo.pop()!;
      const x = at % width;
      if (x === 0 || x === width - 1 || at < width || at >= width * (height - 1)) return true;
      for (const next of [at - 1, at + 1, at - width, at + width]) {
        if (seen[next] || dark(data, next * 4) >= 0.5) continue;
        seen[next] = 1;
        todo.push(next);
      }
    }
    return false;
  }
  const whole = (variant: PanelVariant, w: number, h: number, scale: number) =>
    compose(
      { left: -PANEL_MARGIN, top: -PANEL_MARGIN, width: w + 2 * PANEL_MARGIN, height: h + 2 * PANEL_MARGIN, scale },
      panelWindows(variant, w, h, scale),
      load,
    );

  it.each(PANEL_VARIANTS)('%s, from the smallest to the largest', (variant) => {
    const { min, arm } = PANEL_FAMILY[variant];
    for (const scale of [2, 3]) {
      expect(leaks(variant, whole(variant, min.width, min.height, scale))).toBe(false);
      expect(leaks(variant, whole(variant, 2 * arm.width, 2 * arm.height, scale))).toBe(false);
    }
  });

  it('a 1 pt gap in the line is caught', () => {
    const picture = whole('cream', 163, 48, 2);
    const data = Uint8Array.from(picture.data);
    // Clears 1 pt of the top line, 60 pt from the left.
    for (let y = 0; y < 18; y++) data.fill(0, (y * picture.width + 126) * 4, (y * picture.width + 128) * 4);
    expect(leaks('cream', { ...picture, data })).toBe(true);
  });
});

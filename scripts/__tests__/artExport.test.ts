/// <reference types="jest" />
/**
 * The export of drawings that each have their own canvas (art run 3, AC21), and
 * the helper that puts the exported pictures together for the tests. Uses small
 * made-up pictures: it never starts Python or Chrome.
 */
import { PNG } from 'pngjs';

import type { Edge, Placed } from '../../src/play/pictureParts';
import { compose } from '../../src/theme/__testutils__/compose';
import type { FlatFill, Rgba } from '../../src/theme/__testutils__/compose';
import { SHEET_WIDTH, checkDrawing, cutOut, placeCanvases } from '../artExport';
import { scaleProblems } from '../tileCapture';
import type { Picture } from '../tileCapture';

/** A transparent picture with some opaque pixels. */
function dots(width: number, height: number, at: readonly (readonly [number, number])[], alpha = 255): Picture {
  const data = new Uint8Array(width * height * 4);
  for (const [x, y] of at) data[(y * width + x) * 4 + 3] = alpha;
  return { width, height, data };
}

const MIDDLE = [5, 3] as const;
const ON_EDGE: readonly [Edge, number, number][] = [
  ['left', 0, 3],
  ['top', 5, 0],
  ['right', 9, 3],
  ['bottom', 5, 6],
];

describe('a drawing may only run off the edges it lists', () => {
  it.each(ON_EDGE)('rejects paint on an unlisted edge: %s', (edge, x, y) => {
    const others = ON_EDGE.filter(([e]) => e !== edge);
    const cutOff = `reaches the edge of its canvas at ${x},${y}`;
    expect(() => checkDrawing(dots(10, 7, [MIDDLE, [x, y]], 1), 'copy')).toThrow(cutOff);
    // Listing the three other edges, and reaching them, does not excuse this one.
    const all = dots(10, 7, [MIDDLE, ...ON_EDGE.map(([, px, py]) => [px, py] as const)]);
    expect(() => checkDrawing(all, 'copy', others.map(([e]) => e))).toThrow(cutOff);
  });

  it.each(ON_EDGE)('allows paint on a listed edge: %s', (edge, x, y) => {
    expect(() => checkDrawing(dots(10, 7, [MIDDLE, [x, y]]), 'copy', [edge])).not.toThrow();
  });

  it('a corner counts for both its edges', () => {
    const corner = dots(10, 7, [MIDDLE, [0, 0]]);
    expect(() => checkDrawing(corner, 'copy', ['left'])).toThrow('reaches the edge of its canvas at 0,0');
    expect(() => checkDrawing(corner, 'copy', ['left', 'top'])).not.toThrow();
  });

  it.each(ON_EDGE)('a strip must reach its end: %s', (edge, x, y) => {
    const short = `stops short of the ${edge} edge`;
    expect(() => checkDrawing(dots(10, 7, [MIDDLE]), 'copy', [edge])).toThrow(short);
    // A trace of paint too faint to see does not count.
    const trace = dots(10, 7, [MIDDLE]);
    trace.data[(y * 10 + x) * 4 + 3] = 8;
    expect(() => checkDrawing(trace, 'copy', [edge])).toThrow(short);
  });

  it('still rejects a blank drawing', () => {
    expect(() => checkDrawing(dots(10, 7, []), 'copy', ['left', 'right'])).toThrow('is blank');
  });
});

describe('drawings of different sizes share one sheet', () => {
  // Two long strips fill a row; the rest have to wrap, below the tallest of their row.
  const canvases = {
    a: { width: 580, height: 30 },
    b: { width: 40, height: 580 },
    c: { width: 580, height: 24 },
    d: { width: 480, height: 264 },
    e: { width: 21, height: 33 },
    f: { width: 1200, height: 5 },
  };
  const names = Object.keys(canvases);
  const sheet = placeCanvases(names, canvases);

  it('every canvas lies inside the sheet', () => {
    expect(sheet.width).toBe(SHEET_WIDTH);
    expect(sheet.spots.map((s) => s.name)).toEqual(names);
    const outside = sheet.spots.filter(
      (s) => s.left < 0 || s.top < 0 || s.left + s.width > sheet.width || s.top + s.height > sheet.height,
    );
    expect(outside).toEqual([]);
  });

  it('no two canvases overlap', () => {
    const overlaps = sheet.spots.flatMap((s, i) =>
      sheet.spots
        .slice(i + 1)
        .filter(
          (t) => s.left < t.left + t.width && t.left < s.left + s.width && s.top < t.top + t.height && t.top < s.top + s.height,
        )
        .map((t) => `${s.name} and ${t.name}`),
    );
    expect(overlaps).toEqual([]);
  });

  it.each([1, 2])('each one is cut back out whole at %dx', (scale) => {
    const image = new PNG({ width: sheet.width * scale, height: sheet.height * scale });
    sheet.spots.forEach((s, i) => {
      for (let y = s.top * scale; y < (s.top + s.height) * scale; y++) {
        image.data.fill(i + 1, (y * image.width + s.left * scale) * 4, (y * image.width + (s.left + s.width) * scale) * 4);
      }
    });
    sheet.spots.forEach((s, i) => {
      const png = cutOut(image, s, scale);
      const { width, height } = canvases[s.name as keyof typeof canvases];
      expect({ name: s.name, width: png.width, height: png.height }).toEqual({
        name: s.name,
        width: width * scale,
        height: height * scale,
      });
      expect(png.data.every((byte) => byte === i + 1)).toBe(true);
    });
  });

  it.each([
    ['wider than the sheet', 1201, 10],
    ['not a whole number of points wide', 10.5, 10],
    ['not a whole number of points high', 10, 10.5],
    ['empty', 0, 10],
  ])('rejects a canvas that is %s', (_what, width, height) => {
    expect(() => placeCanvases(['bad'], { bad: { width, height } })).toThrow('Use whole points');
  });
});

describe('completeness of a drawing with its own size', () => {
  const size = { width: 20, height: 8 };
  const solid = (scale: number, w = size.width): Picture => {
    const picture = dots(w * scale, size.height * scale, []);
    picture.data.fill(255);
    return picture;
  };
  const good = { 1: solid(1), 2: solid(2), 3: solid(3) };

  it('passes when the three scales agree, and rejects a wrong size', () => {
    expect(scaleProblems('strip', good, size)).toEqual([]);
    expect(scaleProblems('strip', { ...good, 3: solid(3, 19) }, size)).toEqual(['strip has the wrong size at 3x']);
  });

  it('uses the tolerance of its own export, and the shared one without it', () => {
    const faded = solid(3);
    for (let i = 3; i < faded.data.length; i += 4) faded.data[i] = 255 - 70;
    const bad = { ...good, 3: faded };
    expect(scaleProblems('strip', bad, size).join()).toMatch(/differ by 70/);
    expect(scaleProblems('strip', bad, size, 75)).toEqual([]);
  });
});

describe('compose stacks fills and pictures as the app does', () => {
  // 3 x 2, each pixel its own red: 10 20 30 / 40 50 60.
  const reds: Rgba = { width: 3, height: 2, data: new Uint8Array([10, 20, 30, 40, 50, 60].flatMap((r) => [r, 0, 0, 255])) };
  const view = { left: 0, top: 0, width: 3, height: 2, scale: 1 };
  const whole: Placed<'p'> = { part: 'p', left: 0, top: 0, width: 3, height: 2, dx: 0, dy: 0 };
  const paint = (items: (Placed<'p'> | FlatFill)[], v = view, picture = reds) => compose(v, items, () => picture);
  const red = ({ data }: Rgba) => Array.from({ length: data.length / 4 }, (_, i) => (data[i * 4 + 3] ? data[i * 4] : null));

  it('shows a crop, and nothing beyond the picture or the window', () => {
    expect(red(paint([{ ...whole, left: 1, width: 2, height: 1, dx: -1, dy: -1 }]))).toEqual([null, 50, 60, null, null, null]);
    expect(red(paint([{ ...whole, width: 1 }]))).toEqual([10, null, null, 40, null, null]);
    expect(red(paint([{ ...whole, height: 1 }]))).toEqual([10, 20, 30, null, null, null]);
    expect(red(paint([{ ...whole, dx: -2 }]))).toEqual([30, null, null, 60, null, null]);
  });

  it('cuts off what lies outside the view', () => {
    const narrow = { left: 1, top: 0, width: 1, height: 2, scale: 1 };
    expect(red(paint([{ ...whole, height: 1 }], narrow))).toEqual([20, null]);
  });

  it('mirrors a picture about its own middle, before the crop', () => {
    expect(red(paint([{ ...whole, flipX: true }]))).toEqual([30, 20, 10, 60, 50, 40]);
    expect(red(paint([{ ...whole, flipY: true }]))).toEqual([40, 50, 60, 10, 20, 30]);
    expect(red(paint([{ ...whole, width: 2, dx: -1, flipX: true }]))).toEqual([20, 10, null, 50, 40, null]);
  });

  it('places points at the scale, from the corner of the view', () => {
    const at2 = { left: -1, top: 0, width: 2, height: 1, scale: 2 };
    const window = { ...whole, left: -0.5, width: 1.5, height: 1 };
    expect(red(paint([window], at2))).toEqual([null, 10, 20, 30, null, 40, 50, 60]);
    expect(() => paint([{ ...window, left: 0.25 }], at2)).toThrow('between pixels at 2x');
  });

  it('blends what is see-through, in order', () => {
    const one = { left: 0, top: 0, width: 1, height: 1, scale: 1 };
    const box = { left: 0, top: 0, width: 1, height: 1 };
    const white = { ...box, colour: '#ffffff' };
    const half: Rgba = { width: 1, height: 1, data: new Uint8Array([200, 0, 0, 51]) };
    expect([...paint([white, { ...box, colour: '#00000080' }], one).data]).toEqual([127, 127, 127, 255]);
    expect([...paint([white, { ...whole, width: 1, height: 1 }], one, half).data]).toEqual([244, 204, 204, 255]);
    // On nothing, the colour stays itself and only the alpha is low.
    expect([...paint([{ ...whole, width: 1, height: 1 }], one, half).data]).toEqual([200, 0, 0, 51]);
    expect([...paint([{ ...box, colour: '#000000' }, white], one).data]).toEqual([255, 255, 255, 255]);
  });

  it('leaves the corners of a rounded fill unpainted', () => {
    const square = { left: 0, top: 0, width: 6, height: 6, scale: 1 };
    const { data } = paint([{ left: 0, top: 0, width: 6, height: 6, colour: '#ffffff', radius: 3 }], square);
    const alpha = (x: number, y: number) => data[(y * 6 + x) * 4 + 3];
    expect([alpha(0, 0), alpha(5, 0), alpha(0, 5), alpha(5, 5)]).toEqual([0, 0, 0, 0]);
    expect([alpha(2, 0), alpha(0, 3), alpha(3, 3)]).toEqual([255, 255, 255]);
  });
});

/// <reference types="jest" />
/**
 * The field screen's text on the real page (AC13), measured on the exported
 * pictures put together the way the app does it, and the joins between the
 * pictures and the flat colours.
 *
 * The boxes are deliberately wider than the text, so a longer number still
 * counts. `at` is the top of the paddock, `W` the width of the window.
 */
import { join } from 'path';

import { PAGE_FILLS, PAGE_PARTS, pageLayout } from '../../play/pageArt';
import type { PagePart } from '../../play/pageArt';
import { TILE_SCALES } from '../../play/tiles';
import { contrastOf, linear, luminance, luminanceOf, rgb } from '../__testutils__/colour';
import { compose, pictureLoader } from '../__testutils__/compose';
import type { Rgba } from '../__testutils__/compose';

const load = pictureLoader(join(__dirname, '..', '..', '..', 'assets', 'page'));

const TEXT_FLOOR = 4.5;
const INK = '#1c2333';
const SOFT = '#2f3a52';
/** Text above the paddock: title row, numbers, star row, and their gaps. */
const HEADER = 14 + 44 + 10 + 29 + 10 - 6 + 16 + 10;
/** The horizon is this far below the paddock's top. */
const HORIZON = 2;

interface Screen {
  name: string;
  width: number;
  height: number;
  top: number;
  bottom: number;
  scale: number;
}

const PHONES: Screen[] = [
  { name: 'iPhone SE', width: 375, height: 667, top: 20, bottom: 0, scale: 2 },
  { name: 'Pro Max', width: 440, height: 956, top: 62, bottom: 34, scale: 3 },
];
const OTHERS: Screen[] = [
  { name: '320 x 568', width: 320, height: 568, top: 20, bottom: 0, scale: 2 },
  { name: '360 x 640', width: 360, height: 640, top: 24, bottom: 0, scale: 3 },
  { name: '390 x 844', width: 390, height: 844, top: 47, bottom: 34, scale: 3 },
  { name: '393 x 852', width: 393, height: 852, top: 59, bottom: 34, scale: 3 },
  { name: '744 x 1133', width: 744, height: 1133, top: 24, bottom: 20, scale: 2 },
  { name: '834 x 1194', width: 834, height: 1194, top: 24, bottom: 20, scale: 2 },
  { name: '1032 x 1376', width: 1032, height: 1376, top: 24, bottom: 20, scale: 2 },
];

interface TextBox {
  name: string;
  colours: string[];
  left: number;
  right: number;
  top: number;
  bottom: number;
}

function textBoxes({ width: W, height, top, bottom }: Screen): TextBox[] {
  const at = top + HEADER;
  const hint = height - bottom - 16 - 48 - 10;
  return [
    { name: 'title', colours: [INK], left: 16, right: 230, top: at - 113, bottom: at - 69 },
    { name: 'field number', colours: [SOFT, INK], left: W - 116, right: W - 16, top: at - 113, bottom: at - 73 },
    { name: 'numbers', colours: [INK, SOFT], left: 16, right: W - 110, top: at - 59, bottom: at - 30 },
    { name: 'star targets', colours: [INK], left: 16, right: 160, top: at - 26, bottom: at - 10 },
    { name: 'best result', colours: [INK], left: W - 160, right: W - 16, top: at - 26, bottom: at - 10 },
    { name: 'hint', colours: [INK], left: 16, right: W - 16, top: hint - 40, bottom: hint },
  ];
}

/** The page inside a text box; `only` leaves out every other piece. */
function pageIn(screen: Screen, box: TextBox, only?: PagePart[]): Rgba {
  const items = pageLayout(screen, screen.top + HEADER + HORIZON, screen.scale)
    .filter((item) => !only || ('part' in item && only.includes(item.part)))
    .map((item) => ('part' in item ? item : { ...item, colour: PAGE_FILLS[item.fill] }));
  const view = {
    left: box.left,
    top: box.top,
    width: box.right - box.left,
    height: box.bottom - box.top,
    scale: screen.scale,
  };
  return compose(view, items, load);
}

const LINEAR = Array.from({ length: 256 }, (_, c) => linear(c));

/** The lowest contrast of a text colour with any pixel of a picture. */
function lowest({ data }: Rgba, text: string): number {
  const ink = luminance(text);
  let min = Infinity;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] !== 255) throw new Error('the page has a hole');
    min = Math.min(min, contrastOf(ink, luminanceOf([LINEAR[data[i]], LINEAR[data[i + 1]], LINEAR[data[i + 2]]])));
  }
  return min;
}

const painted = ({ data }: Rgba) => data.some((alpha, i) => i % 4 === 3 && alpha > 0);

describe.each(PHONES)('text on the page: $name (AC13)', (screen) => {
  it.each(textBoxes(screen))('$name is at least 4.5:1 on every pixel behind it', (box) => {
    const page = pageIn(screen, box);
    const weak = box.colours.map((colour) => ({ colour, ratio: lowest(page, colour) })).filter((c) => c.ratio < TEXT_FLOOR);
    expect(weak).toEqual([]);
  });

  it('the softer ink would be too weak on the star row', () => {
    const row = textBoxes(screen).filter(({ name }) => name === 'star targets' || name === 'best result');
    expect(row).toHaveLength(2);
    for (const box of row) expect(lowest(pageIn(screen, box), SOFT)).toBeLessThan(TEXT_FLOOR);
  });

  it('the sun and the trees are behind no text', () => {
    const behind = textBoxes(screen).filter((box) => painted(pageIn(screen, box, ['page-sun', 'page-trees'])));
    expect(behind.map(({ name }) => name)).toEqual([]);
  });
});

it.each(OTHERS)('the darkest ink is at least 4.5:1 at $name', (screen) => {
  const weak = textBoxes(screen)
    .map((box) => ({ name: box.name, ratio: lowest(pageIn(screen, box), INK) }))
    .filter(({ ratio }) => ratio < TEXT_FLOOR);
  expect(weak).toEqual([]);
});

describe.each(TILE_SCALES)('no line between fill and picture at %dx', (scale) => {
  /** The largest difference in any channel between one row of a picture and a flat colour. */
  function difference(part: PagePart, edge: 'top' | 'bottom', fill: keyof typeof PAGE_FILLS): number {
    const { width, height, data } = load(part, scale);
    expect(width).toBe(PAGE_PARTS[part].width * scale);
    const colour = [...rgb(PAGE_FILLS[fill]), 255];
    const row = (edge === 'top' ? 0 : height - 1) * width * 4;
    let worst = 0;
    for (let i = 0; i < width * 4; i++) worst = Math.max(worst, Math.abs(data[row + i] - colour[i % 4]));
    return worst;
  }

  it.each([
    ['page-sky', 'top', 'skyTop'],
    ['page-sky', 'bottom', 'meadow'],
    ['page-shade', 'bottom', 'shade'],
    ['page-foreground', 'bottom', 'ground'],
  ] as const)('%s %s edge is the flat %s', (part, edge, fill) => {
    expect(difference(part, edge, fill)).toBeLessThanOrEqual(1);
  });
});

/// <reference types="jest" />
/**
 * The top bar of the field list and the Shop (art run 4: AC9, AC10, AC11, AC12) on its
 * strip of sky, and the other headings on their swashes: the exported pictures put
 * together as `TopBar` and `Heading` do. Text on the Back button and coin pills is
 * covered by `panelContrast.test.ts`. Not modelled: iOS's kerning, hence `SPARE`.
 */
import { join } from 'path';

import { HORIZON_BELOW, PAGE_FILLS, pageLayout } from '../../play/pageArt';
import type { Placed } from '../../play/pictureParts';
import { HEADING_WIDTH, TOP_BAR, skyStrip, topBarHeight } from '../../play/skyStrip';
import { HINT_MIN, TITLE_ROW, textScale, titleSize } from '../../play/textLayout';
import { PANEL_SAFE, UI_PARTS } from '../../play/uiArt';
import type { UiPart } from '../../play/uiArt';
import { PRO_MAX, SE, TEXT_SIZES, paddock } from '../../play/__testutils__/fieldRows';
import type { Phone } from '../../play/__testutils__/fieldRows';
import { contrastOf, linear, luminance, luminanceOf } from '../__testutils__/colour';
import { compose, pictureLoader } from '../__testutils__/compose';
import type { FlatFill, Rgba } from '../__testutils__/compose';
import { FONTS } from '../__testutils__/font';
import { palette } from '../palette';

const ASSETS = join(__dirname, '../../../assets');
const folders = { page: pictureLoader(join(ASSETS, 'page')), ui: pictureLoader(join(ASSETS, 'ui')) };
const load = (part: string, scale: number) => folders[part.startsWith('page-') ? 'page' : 'ui'](part, scale);

const TEXT_FLOOR = 4.5;
const LINE_FLOOR = 3;
/** The font reader can be about a point off on each text. */
const SPARE = 3;

const LINEAR = Array.from({ length: 256 }, (_, c) => linear(c));
const INK = luminance(palette.pageInk);
/** The contrast of the darkest ink with every pixel of a picture. */
function ratios({ data }: Rgba): number[] {
  const found: number[] = [];
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] !== 255) throw new Error('there is a hole');
    found.push(contrastOf(INK, luminanceOf([LINEAR[data[i]], LINEAR[data[i + 1]], LINEAR[data[i + 2]]])));
  }
  return found;
}

interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}
const onPixel = (points: number, scale: number) => Math.round(points * scale) / scale;

/** A swash with its 0,0 at the left end of a text and the middle of its height. */
function swashAt(part: UiPart, x: number, y: number, scale: number): Placed<UiPart> {
  const own = UI_PARTS[part];
  return { part, left: onPixel(x + own.x, scale), top: onPixel(y + own.y, scale), width: own.width, height: own.height, dx: 0, dy: 0 };
}

/** The box of a heading's letters: as wide as the text, and as high as its ink. */
function letters(text: string, size: number, x: number, middle: number, scale: number): Box {
  const { ascent, natural, ink, width } = FONTS.brush;
  const baseline = middle - (natural * size) / 2 + ascent * size;
  const { top, bottom } = ink(text, size)!;
  const [from, to] = [Math.floor((baseline - top) * scale), Math.ceil((baseline - bottom) * scale)];
  return { left: onPixel(x, scale), top: from / scale, width: Math.ceil(width(text, size) * scale) / scale, height: (to - from) / scale };
}

/** The first and last letters' ink ends at least this far inside a heading's width, in points (the "S" of "Shop"). */
const BEARING = 0.7;

/** The swash alone inside the letters' middle: the brush must reach both ends of the text. */
function covers(swash: Placed<UiPart>, box: Box, scale: number): { ends: boolean; ragged: boolean } {
  const middle = swash.top - UI_PARTS[swash.part].y;
  const inset = Math.floor(BEARING * scale) / scale;
  // The strokes stand in a stripe of about 16 pt; above and below it a letter may leave the swash.
  const { width, height, data } = compose({ left: box.left + inset, top: onPixel(middle - 6, scale), width: box.width - 2 * inset, height: 12, scale }, [swash], load);
  let holes = 0;
  let ends = 0;
  for (let y = 0; y < height; y++) {
    if (data[4 * (y * width) + 3] === 255 && data[4 * (y * width + width - 1) + 3] === 255) ends++;
    for (let x = 0; x < width; x++) if (data[4 * (y * width + x) + 3] !== 255) holes++;
  }
  return { ends: ends === height, ragged: holes > 0 };
}

const strip = ({ width, top, scale }: Pick<Phone, 'width' | 'top' | 'scale'>): (Placed<string> | FlatFill)[] => [
  { colour: PAGE_FILLS.skyTop, left: 0, top: 0, width, height: topBarHeight(top) },
  ...skyStrip(width, topBarHeight(top), scale),
];

describe.each([SE, PRO_MAX])('the top bar on $name', (phone) => {
  const { width, top, scale } = phone;
  const middle = top + TOP_BAR.above + TOP_BAR.row / 2;

  it.each([
    ['Fields', 'fields'],
    ['Shop', 'shop'],
  ] as const)('"%s" is at least 4.5:1 on the sky and its swash, with no ragged end behind it (AC10, AC11)', (text, name) => {
    expect(Math.abs(FONTS.brush.width(text, 32) - HEADING_WIDTH[name])).toBeLessThan(0.5);
    const x = (width - HEADING_WIDTH[name]) / 2;
    const swash = swashAt(`swash-${name}`, x, middle, scale);
    const box = letters(text, 32, x, middle, scale);
    expect(Math.min(...ratios(compose({ ...box, scale }, [...strip(phone), swash], load)))).toBeGreaterThanOrEqual(TEXT_FLOOR);
    expect(covers(swash, box, scale)).toEqual({ ends: true, ragged: false });
    // Moved by the length of its ragged end, it would lie under the text.
    expect(covers({ ...swash, left: swash.left + 16 }, box, scale)).toEqual({ ends: false, ragged: true });
  });

  it('the outlines of Back and the coin pills are at least 3:1 on the sky (AC12)', () => {
    const row = top + TOP_BAR.above;
    for (const box of [
      { left: TOP_BAR.side - 1, top: row - 1, width: 97, height: TOP_BAR.row + 2 },
      { left: width - 200, top: row + 1, width: 185, height: 42 },
    ]) {
      expect(Math.min(...ratios(compose({ ...box, scale }, strip(phone), load)))).toBeGreaterThanOrEqual(LINE_FLOOR);
    }
  });
});

it.each([320, 375, 440].flatMap((width) => TEXT_SIZES.map((size) => ({ width, size }))))(
  'Back, the heading and 99,999 coins fit $width pt at text size $size (AC9)',
  ({ width, size }) => {
    const k = textScale(width, size);
    const back = Math.max(76, FONTS.brush.width('‹ Back', 20 * k) + 2 * PANEL_SAFE.cream.x);
    const room = width - 2 * TOP_BAR.side - 2 * TOP_BAR.gap - HEADING_WIDTH.fields;
    const pill = FONTS.brush.width('99999 coins', 19 * k) + 2 * PANEL_SAFE.butter.x;
    expect(back + pill + SPARE).toBeLessThanOrEqual(room);
    expect(FONTS.brush.natural * 20 * k).toBeLessThanOrEqual(TOP_BAR.row - 2 * PANEL_SAFE.cream.y);
  },
);

describe.each([SE, PRO_MAX, { ...SE, name: '320 x 568', width: 320, height: 568 }])('"Lamb Chomp" on $name (AC10, AC11)', (phone) => {
  it('is at least 4.5:1 on the page and its swash, with no ragged end behind it', () => {
    const { width, top, scale } = phone;
    const size = titleSize(width);
    const middle = top + 14 + TITLE_ROW / 2;
    const swash = swashAt(size === 38 ? 'swash-title' : 'swash-title-narrow', 16, middle, scale);
    const box = letters('Lamb Chomp', size, 16, middle, scale);
    const page = pageLayout(phone, paddock(phone, 1, HINT_MIN).top + HORIZON_BELOW, scale).map((item) =>
      'part' in item ? item : { ...item, colour: PAGE_FILLS[item.fill] },
    );
    expect(Math.min(...ratios(compose<string>({ ...box, scale }, [...page, swash], load)))).toBeGreaterThanOrEqual(TEXT_FLOOR);
    expect(covers(swash, box, scale)).toEqual({ ends: true, ragged: false });
  });
});

it.each([2, 3])('"Field cleared" on the card at %dx (AC10, AC11)', (scale) => {
  const swash = swashAt('swash-cleared', 14, 28, scale);
  const box = letters('Field cleared', 26, 14, 28, scale);
  const card: FlatFill = { colour: '#fff8e6', left: 0, top: 0, width: 343, height: 60 };
  expect(Math.min(...ratios(compose<string>({ ...box, scale }, [card, swash], load)))).toBeGreaterThanOrEqual(TEXT_FLOOR);
  expect(covers(swash, box, scale)).toEqual({ ends: true, ragged: false });
});

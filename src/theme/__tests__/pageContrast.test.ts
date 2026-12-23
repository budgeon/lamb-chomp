/// <reference types="jest" />
/**
 * The field screen's text on the real page (art run 4: AC10, AC11), measured on the exported
 * pictures put together the way the app does it, and the joins between the
 * pictures and the flat colours.
 *
 * Each box is as wide as the longest text it can hold on any field, measured with the
 * shipped fonts, and as high as its row, which holds all its ink. "Field N" stands on
 * a button (`panelContrast.test.ts`) and the title on a swash (`topBarContrast.test.ts`):
 * here the title only has to be readable without it.
 *
 * What it cannot model: iOS's kerning, hence `SPARE`.
 */
import { join } from 'path';

import { LEVELS, starLimits } from '../../game';
import { FULL_WIDTH, starRowLift } from '../../play/layout';
import { HORIZON_BELOW, PAGE_FILLS, PAGE_PARTS, pageLayout } from '../../play/pageArt';
import type { PagePart } from '../../play/pageArt';
import {
  CONTROLS_ROW,
  FAILED_TITLE,
  FIELD_BUTTON,
  FIELD_TEXT,
  HINT_DROP,
  HINT_MIN,
  HINT_TEXT,
  TIGHT_LINE_ROOM,
  TITLE_ROW,
  headerRows,
  textScale,
  titleSize,
} from '../../play/textLayout';
import { TILE_SCALES } from '../../play/tiles';
import { PANEL_SHADOW, starSize } from '../../play/uiArt';
import { GAP, NARROW, PRO_MAX, SE, SIDE, TEXT_SIZES, paddock } from '../../play/__testutils__/fieldRows';
import type { Phone } from '../../play/__testutils__/fieldRows';
import { contrastOf, linear, luminance, luminanceOf, rgb } from '../__testutils__/colour';
import { compose, pictureLoader } from '../__testutils__/compose';
import type { Rgba } from '../__testutils__/compose';
import { FONTS } from '../__testutils__/font';

const load = pictureLoader(join(__dirname, '..', '..', '..', 'assets', 'page'));

const TEXT_FLOOR = 4.5;
const INK = '#1c2333';
const SOFT = '#2f3a52';
/** The font reader can be about a point off on each text. */
const SPARE = 3;

const PHONES = [SE, PRO_MAX];
const OTHERS: Phone[] = [
  NARROW,
  { name: '360 x 640', width: 360, height: 640, top: 24, bottom: 0, scale: 3 },
  { name: '390 x 844', width: 390, height: 844, top: 47, bottom: 34, scale: 3 },
  { name: '393 x 852', width: 393, height: 852, top: 59, bottom: 34, scale: 3 },
  { name: '744 x 1133', width: 744, height: 1133, top: 24, bottom: 20, scale: 2 },
  { name: '834 x 1194', width: 834, height: 1194, top: 24, bottom: 20, scale: 2 },
  { name: '1032 x 1376', width: 1032, height: 1376, top: 24, bottom: 20, scale: 2 },
  // An iPad on its side.
  { name: '1133 x 744', width: 1133, height: 744, top: 24, bottom: 20, scale: 2 },
  { name: '1210 x 834', width: 1210, height: 834, top: 24, bottom: 20, scale: 2 },
  { name: '1366 x 1024', width: 1366, height: 1024, top: 24, bottom: 20, scale: 2 },
  { name: '1376 x 1032', width: 1376, height: 1032, top: 24, bottom: 20, scale: 2 },
];

interface Box {
  name: string;
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** The longest a text gets on any field, with `write` at the default text size. */
const longest = (write: (par: number, three: number, two: number) => number) =>
  Math.max(...LEVELS.map(({ par }) => write(par, starLimits(par).three, starLimits(par).two)));

/** Every text that stands on the page itself, at a text size, on whole pixels. */
function textBoxes({ width: W, height, top, bottom, scale }: Phone, size = 1): Box[] {
  const k = textScale(W, size);
  const { brush, hand } = FONTS;
  const { numbers, stars } = headerRows(k, scale);
  const down = (y: number) => Math.floor(y * scale) / scale;
  const up = (y: number) => Math.ceil(y * scale) / scale;
  const box = (name: string, left: number, width: number, from: number, row: number): Box => ({
    name,
    left: down(left),
    right: up(left + width),
    top: down(from),
    bottom: up(from + row),
  });

  const value = (text: string) => brush.width(text, FIELD_TEXT.value * k);
  const caption = (text: string) => hand.width(text, FIELD_TEXT.caption * k, FIELD_TEXT.captionSpacing);
  const small = (text: string) => hand.width(text, FIELD_TEXT.targets * k);
  const star = starSize(FIELD_TEXT.star * k) + 1;

  const titleTop = top + 14;
  const numbersTop = titleTop + TITLE_ROW + GAP;
  const starsTop = numbersTop + numbers + GAP - 6 - starRowLift(W, size);
  const numbersWidth = value('88') + 6 + caption('MOVES') + 18 + longest((par) => value(String(par))) + 6 + caption("SHEPHERD'S BEST");
  const targets = longest((_, three, two) => small(`3 ≤ ${three} · 2 ≤ ${two}`)) + 2 * star;
  const best = small('Best  in 88') + 3 * star;

  const room = W - 2 * SIDE;
  const lines = (text: string) => hand.wrap(text, HINT_TEXT.size * k, room).length * HINT_TEXT.line * k;
  const failed = FAILED_TITLE.line * k + lines('Undo that run or restart the field.');
  const words = Math.max(HINT_MIN, failed, ...LEVELS.map(({ hint }) => lines(hint ?? '')));
  const hintEnd = height - bottom - 16 - CONTROLS_ROW - GAP;

  return [
    box('title', SIDE, brush.width('Lamb Chomp', titleSize(W)) + SPARE, titleTop, TITLE_ROW),
    box('numbers', SIDE, numbersWidth + SPARE, numbersTop, numbers),
    box('star targets', SIDE, targets + SPARE, starsTop, stars),
    box('best result', W - SIDE - best - SPARE, best + SPARE, starsTop, stars),
    // The ink of the first line starts a little above the text's own box, and all of it is drawn lower.
    box('hint', SIDE, room, hintEnd - words - TIGHT_LINE_ROOM, words + TIGHT_LINE_ROOM + HINT_DROP * k),
  ];
}

/** The "Field N ›" button on field 100, the widest, with its outline and shadow. */
function fieldButton({ width: W, top }: Phone, size = 1): Box {
  const text = FONTS.brush.width('Field 100›', FIELD_TEXT.fieldButton * textScale(W, size));
  const line = 1;
  return {
    name: 'Field N',
    left: Math.floor(W - SIDE - text - FIELD_BUTTON.gap - 2 * FIELD_BUTTON.padding - SPARE - line),
    right: W - SIDE + Math.max(line, -PANEL_SHADOW.right),
    top: top + 14 - line,
    bottom: top + 14 + TITLE_ROW + Math.max(line, -PANEL_SHADOW.bottom),
  };
}

const horizonOf = (screen: Phone, size: number) => paddock(screen, size, HINT_MIN).top + HORIZON_BELOW;

/**
 * The page inside a box at a text size; `only` leaves out every other piece. `drawnFor`
 * is the text size the page is told, the same unless a test says otherwise.
 */
function pageIn(screen: Phone, box: Box, size = 1, only?: PagePart[], drawnFor = size): Rgba {
  const items = pageLayout(screen, horizonOf(screen, size), screen.scale, drawnFor)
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
const SUN_AND_TREES: PagePart[] = ['page-sun', 'page-trees'];

/** Boxes with a weak pixel, or with the sun or a tree in them. */
const wrong = (screen: Phone, size: number, drawnFor = size) =>
  textBoxes(screen, size).flatMap((box) => {
    const ratio = lowest(pageIn(screen, box, size, undefined, drawnFor), INK);
    const behind = painted(pageIn(screen, box, size, SUN_AND_TREES, drawnFor));
    return ratio >= TEXT_FLOOR && !behind ? [] : [{ name: box.name, ratio, behind }];
  });

const EVERY_SIZE = [...PHONES, ...OTHERS.filter(({ width }) => width < FULL_WIDTH)].flatMap((screen) =>
  TEXT_SIZES.map((size) => ({ name: screen.name, screen, size })),
);
/** Without the larger sizes that draw the same screen as the one before. */
const DIFFERENT = EVERY_SIZE.filter(({ screen: { width }, size }) => {
  const smaller = TEXT_SIZES[TEXT_SIZES.indexOf(size) - 1];
  return smaller === undefined || textScale(width, smaller) !== textScale(width, size);
});

describe('text on the page (AC10, AC11)', () => {
  it.each(DIFFERENT)('$name at text size $size: at least 4.5:1 on every pixel, and no sun or tree behind it', ({ screen, size }) => {
    expect(wrong(screen, size)).toEqual([]);
  });

  it.each(TEXT_SIZES)('the rows hold all the ink of their text at text size %d', (size) => {
    const k = textScale(SE.width, size);
    // Rows at 3x are the lower ones.
    const { numbers, stars } = headerRows(k, 3);
    const { brush, hand } = FONTS;
    const value = FIELD_TEXT.value * k;
    // The captions stand on the baseline of the numbers.
    const numbersAt = (numbers - brush.natural * value) / 2 + brush.ascent * value;
    const targets = FIELD_TEXT.targets * k;
    const starsAt = (stars - hand.natural * targets) / 2 + hand.ascent * targets;
    for (const [row, baseline, ink] of [
      [numbers, numbersAt, brush.ink('0123456789', value)!],
      [numbers, numbersAt, hand.ink("MOVES SHEPHERD'S BEST", FIELD_TEXT.caption * k)!],
      [stars, starsAt, hand.ink('Best in 0123456789 ≤ ·', targets)!],
    ] as const) {
      expect(baseline - ink.top).toBeGreaterThanOrEqual(0);
      expect(baseline - ink.bottom).toBeLessThanOrEqual(row);
    }
  });

  it.each(OTHERS)('$name: at least 4.5:1 at the default size', (screen) => {
    const weak = textBoxes(screen)
      .map((box) => ({ name: box.name, ratio: lowest(pageIn(screen, box), INK) }))
      .filter(({ ratio }) => ratio < TEXT_FLOOR);
    expect(weak).toEqual([]);
  });

  it.each(PHONES)('the softer ink would be too weak on the star row: $name', (screen) => {
    const row = textBoxes(screen).filter(({ name }) => name === 'star targets' || name === 'best result');
    expect(row).toHaveLength(2);
    for (const box of row) expect(lowest(pageIn(screen, box), SOFT)).toBeLessThan(TEXT_FLOOR);
  });

  it("a sun drawn at XXXL would be behind SHEPHERD'S BEST, and is caught", () => {
    expect(wrong(SE, 1.353, 1).map(({ name, behind }) => ({ name, behind }))).toContainEqual({ name: 'numbers', behind: true });
  });
});

describe('the sun (AC11)', () => {
  /** Radius of the disc with its outline (`page.py`: 13.5 pt and half a pen line); the rays and glow go further. */
  const DISC = 15;

  /** The middle of the sun, or null where there is none. */
  function sunAt(screen: Phone, size = 1): { x: number; y: number } | null {
    const sun = pageLayout(screen, horizonOf(screen, size), screen.scale, size).find((item) => 'part' in item && item.part === 'page-sun');
    const { x, y } = PAGE_PARTS['page-sun'];
    return sun ? { x: sun.left - x, y: sun.top - y } : null;
  }
  const reaches = (at: { x: number; y: number }, box: Box) =>
    Math.hypot(Math.max(box.left - at.x, 0, at.x - box.right), Math.max(box.top - at.y, 0, at.y - box.bottom)) < DISC;

  it('its outline is where this test takes it to be', () => {
    const { width, data } = load('page-sun', 3);
    const middle = -PAGE_PARTS['page-sun'].x * 3;
    // Down and to the sides of the middle there are no rays: the outline is the furthest dark pixel.
    const dark = (x: number, y: number) => {
      const i = 4 * (y * width + x);
      return data[i + 3] === 255 && data[i] + data[i + 1] + data[i + 2] < 300;
    };
    const furthest = Array.from({ length: middle }, (_, d) => d).filter((d) => dark(middle, middle + d)).at(-1)! / 3;
    expect(furthest).toBeGreaterThan(DISC - 2.5);
    expect(furthest).toBeLessThanOrEqual(DISC);
  });

  it.each([...PHONES, ...OTHERS].filter(({ width }) => width >= FULL_WIDTH))(
    'its disc is behind no text, and the "Field N" button leaves it free: $name',
    (screen) => {
      const at = sunAt(screen)!;
      expect(at).not.toBeNull();
      expect([...textBoxes(screen), fieldButton(screen)].filter((box) => reaches(at, box)).map(({ name }) => name)).toEqual([]);
      // Three points higher and the button would cover its edge.
      expect(reaches({ ...at, y: at.y - 3 }, fieldButton(screen))).toBe(true);
    },
  );

  it('is left out at every other text size and in narrower windows', () => {
    const shown = EVERY_SIZE.filter(({ screen, size }) => sunAt(screen, size) !== null);
    expect(shown.map(({ name, size }) => ({ name, size }))).toEqual(PHONES.map(({ name }) => ({ name, size: 1 })));
  });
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

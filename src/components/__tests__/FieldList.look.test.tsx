/// <reference types="jest" />
/**
 * The drawn field list (art run 4: AC1, AC9, AC10, AC17, AC18, AC23): the panel of each
 * kind of tile, that everything on a tile fits it at every text size, the opaque pinned
 * headers, the coin pill, and that the tiles do not render again for nothing.
 *
 * Text is measured with the shipped fonts and placed from the rendered styles. That
 * text inside `PANEL_SAFE` is readable is `panelContrast.test.ts`'s. Not modelled: real
 * layout, scrolling and pinning (Maestro), and iOS's kerning, hence `SPARE`.
 */
import { act } from 'react';
import type { ComponentProps } from 'react';
import { StyleSheet } from 'react-native';
import type { TestInstance } from 'test-renderer';

import { LEVELS } from '../../game';
import { defaultProgress } from '../../play/progress';
import type { Progress } from '../../play/progress';
import { STRIP_LINE_REACH } from '../../play/skyStrip';
import { WORLD_TITLE_LIMIT, textLimit, textScale } from '../../play/textLayout';
import { PANEL_FAMILY, PANEL_SAFE, PANEL_SHADOW, UI_PARTS } from '../../play/uiArt';
import { TEXT_SIZES } from '../../play/__testutils__/fieldRows';
import { contrast } from '../../theme/__testutils__/colour';
import { FONTS } from '../../theme/__testutils__/font';
import { INK_FAMILY } from '../../theme/inkFamily';
import { palette } from '../../theme/palette';
import { panelBehind, panelVariant, textOf, uiPart } from '../__testutils__/glyphs';
import { byTestID, pictures, render, styleOf, texts, unmount } from '../__testutils__/render';
import { FieldList } from '../FieldList';
import type { InkButton } from '../InkButton';

/** How often each button has rendered, by testID. */
const mockRenders = new Map<string, number>();
jest.mock('../InkButton', () => {
  const actual = jest.requireActual<{ InkButton: typeof InkButton }>('../InkButton');
  return {
    InkButton: (props: ComponentProps<typeof InkButton>) => {
      mockRenders.set(props.testID!, (mockRenders.get(props.testID!) ?? 0) + 1);
      return actual.InkButton(props);
    },
  };
});

beforeEach(() => {
  jest.useFakeTimers();
  mockRenders.clear();
});
afterEach(() => {
  unmount();
  jest.useRealTimers();
});

const WIDTHS = [320, 375, 440];
/** The font reader can be about a point off on each text. */
const SPARE = 1;

/** Field 1 has the badge, 2 has two stars, 3 is open and the rest are locked. */
function someCleared(): Progress {
  const p = defaultProgress();
  p.coins = 300;
  p.fields[LEVELS[0].id] = { stars: 3, badge: true, bestMoves: LEVELS[0].par };
  p.fields[LEVELS[1].id] = { stars: 2, badge: false, bestMoves: 99 };
  return p;
}
const allBadges = (count = LEVELS.length): Progress => ({
  ...defaultProgress(),
  fields: Object.fromEntries(LEVELS.slice(0, count).map(({ id, par }) => [id, { stars: 3 as const, badge: true, bestMoves: par }])),
});

const noop = () => {};
const list = (progress: Progress, props: Partial<ComponentProps<typeof FieldList>> = {}) => (
  <FieldList levels={LEVELS} progress={progress} onOpenField={noop} onBack={noop} onOpenShop={noop} {...props} />
);
const children = (n: TestInstance) => n.children.filter((c): c is TestInstance => typeof c !== 'string');
const tile = (root: TestInstance, n: number) => byTestID(root, `field-tile-${n}`);

describe('tiles', () => {
  it.each([
    [1, 'tile-cream', '1★★★Best!', palette.pageInk, true],
    [2, 'tile-cream', '2★★☆', palette.pageInk, true],
    [3, 'tile-butter', '3Play', palette.pageInk, true],
    [4, 'tile-locked', '4Locked', palette.dullInk, false],
    [100, 'tile-locked', '100Locked', palette.dullInk, false],
  ] as const)('tile %d is %s and reads %s (AC10, AC17, AC23)', (n, variant, text, colour, shadow) => {
    const at = tile(render(list(someCleared())), n);
    expect(textOf(at)).toBe(text);
    const [number, ...rest] = texts(at);
    const { variant: drawn, panel, box, inset } = panelBehind(number);
    expect([drawn, box]).toEqual([variant, at]);
    expect(pictures(panel).map(uiPart)).toEqual(['tl', 'tr', 'bl', 'br'].map((corner) => `${variant}-${corner}`));
    expect(children(panel).some((c) => styleOf(c).backgroundColor === PANEL_SHADOW.colour)).toBe(shadow);
    expect(inset.left).toBeGreaterThanOrEqual(PANEL_SAFE[variant].x);
    expect(styleOf(number)).toMatchObject({ color: colour, fontFamily: INK_FAMILY.brush });
    for (const t of rest) {
      const pill = textOf(t) === 'Best!';
      expect(panelBehind(t).variant).toBe(pill ? 'pill' : variant);
      expect(styleOf(t)).toMatchObject({ color: colour, fontFamily: INK_FAMILY[pill ? 'brush' : 'hand'] });
    }
    // Solid: never see-through, locked ones included.
    for (const view of [at, ...at.queryAll(() => true)]) expect(styleOf(view).opacity ?? 1).toBe(1);
  });

  // Every picture is drawn again in each frame of a scroll, and one with a mask costs many times more.
  it('no tile shows more than 11 pictures, and none in the list has a mask (AC23)', () => {
    const root = render(list(allBadges()));
    const counts = LEVELS.map((_, i) => pictures(tile(root, i + 1)).length);
    // Four for the tile, four for the pill, three stars.
    expect(new Set(counts)).toEqual(new Set([4 + 4 + 3]));
    const all = pictures(byTestID(root, 'field-list'));
    expect(all.length).toBeGreaterThan(1100);
    expect(all.filter((p) => styleOf(p).overflow !== 'visible').map(uiPart)).toEqual([]);
  });

  it('a locked tile is disabled and an open one opens its field', () => {
    const onOpenField = jest.fn();
    const root = render(list(someCleared(), { onOpenField }));
    const press = (n: number) => act(() => tile(root, n).props.onClick({ currentTarget: tile(root, n), target: tile(root, n), nativeEvent: {} }));
    expect(tile(root, 4).props.accessibilityState).toMatchObject({ disabled: true });
    expect(tile(root, 3).props.accessibilityState).toMatchObject({ disabled: false });
    press(4);
    expect(onOpenField).not.toHaveBeenCalled();
    press(3);
    expect(onOpenField.mock.calls).toEqual([[2]]);
  });
});

/** Where the ink of everything on a tile ends, from the tile's top, and its widest row. */
function fit(at: TestInstance, windowWidth: number, fontScale: number) {
  const k = textScale(windowWidth, fontScale);
  const [, content] = children(at);
  const { paddingTop, gap } = styleOf(content);
  const heightOf = (row: TestInstance): number => {
    const own = styleOf(row).height;
    if (typeof own === 'number') return own;
    // The stars: as high as one of them.
    const star = styleOf(pictures(row)[0]);
    return Number(star.height) + 2 * Number(star.margin);
  };
  let y = Number(paddingTop);
  let widest = 0;
  const ends: number[] = [];
  const pill: number[] = [];
  for (const row of children(content)) {
    const height = heightOf(row);
    const [text] = texts(row);
    if (text) {
      const s = styleOf(text);
      const font = FONTS[s.fontFamily === INK_FAMILY.brush ? 'brush' : 'hand'];
      const size = Number(s.fontSize) * k;
      const ink = font.ink(textOf(text), size)!;
      // The line is centred in its row.
      const baseline = height / 2 - (font.natural * size) / 2 + font.ascent * size;
      const [top, bottom] = [baseline - ink.top, baseline - ink.bottom];
      ends.push(y + top, y + bottom);
      const padding = Number(styleOf(row).paddingHorizontal ?? 0);
      widest = Math.max(widest, font.width(textOf(text), size) + 2 * padding + SPARE);
      if (children(row).some((c) => panelVariant(c) === 'pill')) {
        ends.push(y, y + height);
        pill.push(top, height - bottom);
        expect(height).toBeGreaterThanOrEqual(PANEL_FAMILY.pill.min.height);
        expect(padding).toBeGreaterThanOrEqual(PANEL_SAFE.pill.x);
      }
    } else {
      const stars = pictures(row).map(styleOf);
      ends.push(y, y + height);
      widest = Math.max(widest, stars.reduce((sum, s) => sum + Number(s.width) + Number(s.marginLeft) + Number(s.margin), 0));
    }
    y += height + Number(gap);
  }
  return { top: Math.min(...ends), bottom: Math.max(...ends), widest, pill };
}

// The accessibility sizes are all drawn alike: the first and the largest stand for them.
const DRAWN_SIZES = TEXT_SIZES.filter((size) => size <= 1.786 || size === Math.max(...TEXT_SIZES));
const SIZES = WIDTHS.flatMap((width) => DRAWN_SIZES.map((fontScale) => ({ width, fontScale })));

it.each(SIZES)('number, stars and pill fit their tiles, $width pt wide at text size $fontScale (AC9)', ({ width, fontScale }) => {
  // Every kind of tile with its widest number: cleared with a badge, next, and locked.
  const locked = render(list(defaultProgress()), { width, fontScale });
  const check = (at: TestInstance) => {
    const { height, flex } = styleOf(at);
    const room = (width - 2 * 16 - 3 * 12) / 4;
    expect(flex).toBe(1);
    const { min, arm } = PANEL_FAMILY['tile-cream'];
    expect(room).toBeGreaterThanOrEqual(min.width);
    expect(Number(height)).toBeGreaterThanOrEqual(Math.max(min.height, room));
    expect(Number(height)).toBeLessThanOrEqual(2 * arm.height);
    const { top, bottom, widest, pill } = fit(at, width, fontScale);
    const safe = PANEL_SAFE['tile-cream'];
    expect(top).toBeGreaterThanOrEqual(safe.y);
    expect(bottom).toBeLessThanOrEqual(Number(height) - safe.y);
    expect(widest).toBeLessThanOrEqual(room - 2 * safe.x);
    for (const gap of pill) expect(gap).toBeGreaterThanOrEqual(PANEL_SAFE.pill.y);
    return pill.length;
  };
  expect(check(tile(locked, 100))).toBe(0);
  const cleared = render(list(allBadges(99)), { width, fontScale });
  expect(check(tile(cleared, 100))).toBe(0);
  expect(textOf(tile(cleared, 100))).toBe('100Play');
  expect(check(tile(cleared, 88))).toBe(2);
});

it('on an iPad a tile fits its pictures', () => {
  const height = Number(styleOf(tile(render(list(allBadges()), { width: 1032, height: 1376 }), 1)).height);
  expect(height).toBe(241);
  expect(height).toBeLessThanOrEqual(2 * PANEL_FAMILY['tile-cream'].arm.height);
});

describe('world headers', () => {
  it.each(SIZES)('title, stars and line fit, $width pt wide at text size $fontScale (AC9)', ({ width, fontScale }) => {
    const root = render(list(allBadges()), { width, fontScale });
    const k = textScale(width, fontScale);
    for (let world = 1; world <= 5; world++) {
      const header = byTestID(root, `world-header-${world}`);
      const { height, paddingHorizontal } = styleOf(header);
      const [row, rule] = children(header);
      const [title, stars] = children(row);
      const { fontSize } = styleOf(title);
      const size = Number(fontSize) * Math.min(fontScale, Number(title.props.maxFontSizeMultiplier));
      expect(title.props.maxFontSizeMultiplier).toBe(textLimit(width, WORLD_TITLE_LIMIT));
      expect(textOf(stars)).toBe('★ 60 / 60');
      const star = styleOf(pictures(stars)[0]);
      const starsWidth = Number(star.width) + 2 * Number(star.margin) + FONTS.hand.width(' 60 / 60', 16 * k);
      const used = FONTS.brush.width(textOf(title), size) + Number(styleOf(row).gap) + starsWidth;
      expect(used + 2 * SPARE).toBeLessThanOrEqual(width - 2 * Number(paddingHorizontal));

      expect(Number(height)).toBeGreaterThanOrEqual(44);
      // The letters end above the line, and the line ends inside the header.
      const { natural, ascent } = FONTS.brush;
      const ink = FONTS.brush.ink(textOf(title), size)!;
      const lowest = Number(height) / 2 - (natural * size) / 2 + ascent * size - ink.bottom;
      const line = Number(styleOf(rule).top);
      expect(lowest).toBeLessThanOrEqual(line);
      expect(line + UI_PARTS.rule.height).toBeLessThanOrEqual(Number(height));
    }
  });

  it('are opaque in the page colour across the whole window, so nothing shows beside or through a pinned one', () => {
    const root = render(list(someCleared()));
    const page = styleOf(byTestID(root, 'field-list'));
    expect(page.backgroundColor).toBe(palette.paperGreen);
    expect(page.paddingHorizontal).toBeUndefined();
    const scroll = byTestID(root, 'field-list-scroll');
    const content = StyleSheet.flatten(scroll.props.contentContainerStyle);
    for (const s of [styleOf(scroll), content]) {
      for (const side of ['padding', 'paddingHorizontal', 'margin', 'marginHorizontal'] as const) expect(s[side]).toBeUndefined();
    }
    for (let world = 1; world <= 5; world++) {
      // The sticky wrapper takes this style over, so it must be on the header itself.
      const s = styleOf(byTestID(root, `world-header-${world}`));
      expect(s).toMatchObject({ backgroundColor: palette.paperGreen, paddingHorizontal: 16 });
      expect(s.opacity).toBeUndefined();
    }
    expect(contrast(palette.pageInk, palette.paperGreen)).toBeGreaterThanOrEqual(4.5);
  });

  it('are pinned below the ink line of the top bar', () => {
    const root = render(list(someCleared()));
    expect(Number(styleOf(byTestID(root, 'field-list-scroll')).marginTop)).toBeGreaterThanOrEqual(STRIP_LINE_REACH);
  });
});

describe('the coin pill', () => {
  const touch = (at: TestInstance) => ({
    persist() {},
    currentTarget: { measure() {} },
    target: at,
    nativeEvent: { pageX: 10, pageY: 10, timestamp: 0, touches: [], changedTouches: [] },
  });

  it('is a butter panel; pressing the button over it lowers panel and text, and opens the Shop (AC10, AC17, AC18)', () => {
    const onOpenShop = jest.fn();
    const root = render(list(someCleared(), { onOpenShop }));
    const [coins, shop] = [byTestID(root, 'coin-balance'), byTestID(root, 'shop-button')];
    const look = () => {
      const { variant, panel } = panelBehind(coins);
      const shadow = children(panel).some((c) => styleOf(c).backgroundColor === PANEL_SHADOW.colour);
      return { variant, shadow, moved: [panel, coins].map((n) => styleOf(n).transform) };
    };
    const { box, inset } = panelBehind(coins);
    // Siblings: iOS hides what is inside an accessible view from Maestro.
    expect(coins.parent).toBe(shop.parent);
    expect(styleOf(box)).toMatchObject({ height: 40, minWidth: 96 });
    expect(inset.left).toBeGreaterThanOrEqual(PANEL_SAFE.butter.x);
    expect(textOf(coins)).toBe('300 coins');
    expect(coins.props.accessibilityLabel).toBe('300 coins');
    expect(shop.props).toMatchObject({ accessibilityRole: 'button', accessibilityLabel: 'Shop, 300 coins', hitSlop: 8 });
    expect(styleOf(shop)).toMatchObject({ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 });

    mockRenders.clear();
    const lower = [{ translateY: 2 }];
    expect(look()).toEqual({ variant: 'butter', shadow: true, moved: [undefined, undefined] });
    act(() => shop.props.onResponderGrant(touch(shop)));
    expect(look()).toEqual({ variant: 'butter', shadow: false, moved: [lower, lower] });
    act(() => {
      shop.props.onResponderRelease(touch(shop));
      jest.runAllTimers();
    });
    expect(look()).toEqual({ variant: 'butter', shadow: true, moved: [undefined, undefined] });
    expect(onOpenShop).toHaveBeenCalledTimes(1);
    // The pill alone rendered.
    expect(mockRenders.size).toBe(0);
  });
});

it('the open-time scroll and sticky sync do not render the tiles again (AC23)', () => {
  const root = render(list(allBadges(20)));
  expect([...mockRenders.keys()].filter((id) => id.startsWith('field-tile-'))).toHaveLength(100);
  mockRenders.clear();
  const at = (y: number, height: number) => ({ nativeEvent: { layout: { x: 0, y, width: 375, height } } });
  const scroll = byTestID(root, 'field-list-scroll');
  act(() => {
    scroll.props.onLayout(at(0, 500));
    scroll.props.onContentSizeChange(375, 3000);
    byTestID(root, 'world-header-2').props.onLayout(at(600, 44));
    tile(root, 21).parent!.props.onLayout(at(656, 77));
  });
  // The list did render again, for the sync, and its Back button with it.
  expect(mockRenders.get('field-list-back')).toBeGreaterThan(0);
  expect([...mockRenders.keys()]).toEqual(['field-list-back']);
});

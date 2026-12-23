/// <reference types="jest" />
/**
 * The drawn Shop and buy confirm (art run 4: AC9, AC10, AC12, AC17, AC18, AC19).
 *
 * What this models: the rendered styles, the real fonts' widths and heights, the
 * exported fence pictures and React Native's own stack of status bars. That a panel's
 * ink and colours leave room for text inside `PANEL_SAFE` is `panelContrast.test.ts`.
 * Not modelled: iOS's kerning, hence `SPARE`, and real layout (screenshots in Verify).
 */
import { act } from 'react';
import { NativeModules } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { join } from 'path';
import type { TestInstance } from 'test-renderer';

import { ECONOMY } from '../../economy/config';
import type { CosmeticCategory } from '../../economy/config';
import { FENCE_IDS, FENCE_REACH, FENCE_VERGE, fenceLayout } from '../../play/fenceArt';
import { defaultProgress } from '../../play/progress';
import type { Progress } from '../../play/progress';
import { itemsIn } from '../../play/shop';
import { SWATCH, confirmCellSize, previewCellSize } from '../../play/shopPreview';
import { textScale } from '../../play/textLayout';
import { PANEL_FAMILY, PANEL_SAFE } from '../../play/uiArt';
import { NARROW, PRO_MAX, SE, TEXT_SIZES } from '../../play/__testutils__/fieldRows';
import type { Phone } from '../../play/__testutils__/fieldRows';
import { contrastOf, linear, luminance, luminanceOf } from '../../theme/__testutils__/colour';
import { compose, pictureLoader } from '../../theme/__testutils__/compose';
import { FONTS } from '../../theme/__testutils__/font';
import { palette, panelInk } from '../../theme/palette';
import { panelBehind, panelVariant, textOf, uiPart } from '../__testutils__/glyphs';
import { byTestID, pictures, render, styleOf, texts, unmount } from '../__testutils__/render';
import { Shop } from '../Shop';

// jest.mock calls are hoisted above the imports by babel-jest. Same Reanimated
// 4.7.1 source paths as Sheep.runEnd.test.tsx.
jest.mock('react-native-worklets', () => jest.requireActual('react-native-worklets/src/mock'));
jest.mock('react-native-reanimated/src/mutables.native.ts', () =>
  jest.requireActual('react-native-reanimated/src/mutables.ts'),
);
jest.mock('react-native-reanimated', () => {
  const { View } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: { View },
    Easing: jest.requireActual('react-native-reanimated/src/Easing.ts').Easing,
    withTiming: jest.requireActual('react-native-reanimated/src/animation/timing.ts').withTiming,
    useSharedValue: jest.requireActual('react-native-reanimated/src/hook/useSharedValue.ts')
      .useSharedValue,
    useAnimatedStyle: () => ({}),
    withRepeat: jest.fn(() => 0),
    useReducedMotion: jest.fn(() => false),
    cancelAnimation: jest.fn(),
  };
});

/** The font reader can be about a point off on each text. */
const SPARE = 3;
const TABS: readonly [string, CosmeticCategory][] = [
  ['sheep', 'sheep-skin'],
  ['fence', 'fence'],
  ['paddock', 'paddock'],
];
const progressWith = (over: Partial<Progress>): Progress => ({ ...defaultProgress(), ...over });
/** One look of each kind of action on the Sheep tab: equipped, equip and need more. */
const MIXED = progressWith({ coins: 300, spent: 100, owned: ['skin-black'] });
const noop = () => {};
const shop = (progress: Progress) => <Shop progress={progress} onBuy={noop} onEquip={noop} onBack={noop} />;
const open = (progress: Progress, { width, height, scale, top }: Phone = SE, fontScale = 1) =>
  render(shop(progress), { width, height, scale, top, fontScale });

function press(root: TestInstance, id: string) {
  const host = byTestID(root, id);
  act(() => host.props.onClick({ currentTarget: host, target: host, nativeEvent: {} }));
}
const views = (n: TestInstance) => n.children.filter((c): c is TestInstance => typeof c !== 'string');
const has = (root: TestInstance, id: string) => root.queryAll((n) => n.props.testID === id).length > 0;
/** The panel drawn in a view itself, not behind it. */
const panelIn = (n: TestInstance) => views(n).map(panelVariant).find((v) => v !== null);
const num = (value: unknown): number => {
  if (typeof value !== 'number') throw new Error(`expected a number, got ${String(value)}`);
  return value;
};
const fontOf = (text: TestInstance) => FONTS[styleOf(text).fontFamily === 'Kalam-Bold' ? 'hand' : 'brush'];

afterEach(unmount);

describe('panels (AC10, spec 2.5)', () => {
  it('the selected tab differs from the others in its panel, not only in colour', () => {
    const root = open(MIXED);
    const tabs = () => TABS.map(([key]) => panelIn(byTestID(root, `shop-tab-${key}`)));
    expect(tabs()).toEqual(['butter', 'thin', 'thin']);
    press(root, 'shop-tab-paddock');
    expect(tabs()).toEqual(['thin', 'thin', 'butter']);
  });

  it('the row being tried on differs from the others in its panel', () => {
    const root = open(MIXED);
    const rows = () => ['classic', 'black', 'golden'].map((id) => panelIn(byTestID(root, `shop-item-skin-${id}`).parent!));
    expect(rows()).toEqual(['row', 'row', 'row']);
    press(root, 'shop-item-skin-golden');
    expect(rows()).toEqual(['row', 'row', 'row-trying']);
  });

  it('each of the four actions has its own look', () => {
    const root = open(MIXED);
    const action = (id: string) => byTestID(root, `shop-action-${id}`);
    const equipped = action('skin-classic');
    expect(panelIn(equipped)).toBeUndefined();
    expect(pictures(equipped).map(uiPart)).toEqual(['icon-tick']);
    expect(panelIn(action('skin-black'))).toBe('cream');
    expect(panelIn(action('skin-golden'))).toBe('dull');
    press(root, 'shop-tab-fence');
    expect(panelIn(action('fence-picket'))).toBe('butter');
  });

  it('the coin pill is thin, and only Buy is butter on the confirm card', () => {
    const root = open(progressWith({ coins: 300 }));
    expect(panelBehind(byTestID(root, 'shop-coins')).variant).toBe('thin');
    press(root, 'shop-action-skin-black');
    expect(panelIn(byTestID(root, 'shop-confirm-preview').parent!)).toBe('card');
    expect(panelIn(byTestID(root, 'shop-confirm-cancel'))).toBe('cream');
    expect(panelIn(byTestID(root, 'shop-confirm-buy'))).toBe('butter');
  });

  it('every text has the colour of its panel and stands inside its room, with the confirm open too (AC10)', () => {
    const root = open(MIXED);
    press(root, 'shop-tab-fence');
    press(root, 'shop-action-fence-picket');
    const found = texts(root).filter((text) => textOf(text) !== 'Shop');
    expect(found.map(textOf)).toEqual(expect.arrayContaining(['‹ Back', '300 coins', 'Fence', 'Equipped', 'Buy · 150', 'Cancel']));
    for (const text of found) {
      const { variant, inset } = panelBehind(text);
      const at = { text: textOf(text), variant };
      expect({ ...at, colour: styleOf(text).color }).toEqual({ ...at, colour: panelInk(variant) });
      // The rows are measured below: their texts share the width with the swatch and the button.
      if (variant === 'row' || variant === 'row-trying') continue;
      const { x } = PANEL_SAFE[variant];
      expect({ ...at, clear: inset.left >= x && inset.right >= x }).toEqual({ ...at, clear: true });
    }
  });
});

describe('touch areas (AC18)', () => {
  it('every button, tab and look is at least 44 pt high, and a button at least 44 pt wide', () => {
    const root = open(MIXED);
    press(root, 'shop-tab-fence');
    press(root, 'shop-action-fence-picket');
    const buttons = root.queryAll((n) => ['button', 'tab'].includes(n.props.accessibilityRole));
    expect(buttons).toHaveLength(1 + 3 + 3 + 2 + 2);
    for (const button of buttons) {
      const { height, minHeight, width, minWidth, flex } = styleOf(button);
      const id = button.props.testID;
      expect({ id, high: num(height ?? minHeight) >= 44 }).toEqual({ id, high: true });
      expect({ id, wide: flex === 1 || num(width ?? minWidth) >= 44 }).toEqual({ id, wide: true });
    }
  });

  it('the actions on a row are at least 118 pt wide', () => {
    const root = open(MIXED);
    for (const id of ['classic', 'black', 'golden']) {
      expect(styleOf(byTestID(root, `shop-action-skin-${id}`)).minWidth).toBe(118);
    }
  });
});

/** The rendered styles of one tab, added up with the real fonts. */
function measure(phone: Phone, size: number, key: string, slot: CosmeticCategory, progress: Progress) {
  const root = open(progress, phone, size);
  press(root, `shop-tab-${key}`);
  const k = textScale(phone.width, size);
  const [content] = views(byTestID(root, 'shop'));
  const [bar, preview, looks] = views(content).map((view) => ({ view, ...styleOf(view) }));
  const board = styleOf(byTestID(root, 'shop-preview-board'));
  const [tabs, rows] = views(looks.view).map((view) => ({ view, ...styleOf(view) }));
  const width = Math.min(phone.width - 2 * num(looks.paddingHorizontal), num(rows.maxWidth));
  const wide = (text: TestInstance) => fontOf(text).width(textOf(text), num(styleOf(text).fontSize) * k);
  const textIn = (view: TestInstance) => texts(view)[0];

  const measured = itemsIn(ECONOMY.catalog, slot).map((item) => {
    const main = byTestID(root, `shop-item-${item.id}`);
    const action = byTestID(root, `shop-action-${item.id}`);
    const row = styleOf(main.parent!);
    const name = textIn(main);
    const own = styleOf(name);
    const label = wide(textIn(action));
    // "Equipped" has a 21 pt tick before it, and no padding.
    const inside = panelIn(action) ? label + 2 * num(styleOf(action).paddingHorizontal) : label + 21 + num(styleOf(action).gap);
    const actionWidth = Math.max(num(styleOf(action).minWidth), inside);
    const room = width - num(row.paddingLeft) - num(row.paddingRight) - num(row.gap) - actionWidth - SWATCH - num(styleOf(main).gap);
    const font = num(own.fontSize) * k;
    const lines = FONTS.hand.wrap(item.name, font, room - SPARE).length;
    const text = lines * FONTS.hand.natural * font + 2 * num(own.marginVertical);
    const ink = FONTS.hand.ink(item.name, font)!;
    const content = Math.max(num(styleOf(main).minHeight), num(styleOf(action).height), text);
    const outside = num(row.paddingVertical) + (content - text) / 2 + num(own.marginVertical);
    const words = Math.max(...item.name.split(' ').map((word) => FONTS.hand.width(word, font)));
    return {
      height: 2 * num(row.paddingVertical) + content,
      lines,
      allowed: name.props.numberOfLines as number,
      /** Room left beside the longest word. */
      spare: room - words,
      /** From the row's edges to the name's ink above and below. */
      above: outside + FONTS.hand.ascent * font - ink.top,
      below: outside - FONTS.hand.descent * font + ink.bottom,
      /** From the row's right edge to "Equipped", the only text there without a panel of its own. */
      right: panelIn(action) ? Infinity : num(row.paddingRight) + (actionWidth - inside) / 2,
    };
  });
  const above = num(bar.height) + num(preview.marginTop) + 2 * num(preview.paddingVertical) + num(board.height);
  const top = above + num(looks.marginTop) + num(tabs.height ?? styleOf(views(tabs.view)[0]).height) + num(looks.gap);
  const tabWidth = (width - 2 * num(tabs.gap)) / 3;
  return {
    bottom: top + measured.reduce((sum, row) => sum + row.height, 0) + 2 * num(rows.gap),
    foot: num(styleOf(byTestID(root, 'shop')).paddingBottom),
    rows: measured,
    tabSpare: Math.min(...views(tabs.view).map((tab) => tabWidth - 2 * num(styleOf(tab).paddingHorizontal) - wide(textIn(tab)))),
  };
}

describe('everything fits (AC9)', () => {
  /** Short and long actions beside the names: "Need 400 more", and "Buy · 350" or "Equip". */
  const PROGRESSES = [progressWith({ coins: 0 }), progressWith({ coins: 1000 })];

  it.each([SE, NARROW, PRO_MAX].flatMap((phone) => TEXT_SIZES.map((size) => ({ phone, name: phone.name, size }))))(
    'three rows, their names and the tabs at text size $size on $name, without scrolling',
    ({ phone, size }) => {
      for (const progress of PROGRESSES) {
        for (const [key, slot] of TABS) {
          const shown = measure(phone, size, key, slot, progress);
          expect(shown.rows).toHaveLength(3);
          // The smallest window gives up some of the margin under the rows, never the rows.
          const limit = phone === NARROW ? phone.height - 4 : phone.height - shown.foot;
          expect(shown.bottom).toBeLessThanOrEqual(limit);
          expect(shown.tabSpare).toBeGreaterThanOrEqual(SPARE);
          for (const row of shown.rows) {
            expect(row.height).toBeLessThanOrEqual(2 * PANEL_FAMILY.row.arm.height);
            expect(row.lines).toBeLessThanOrEqual(row.allowed);
            expect(row.spare).toBeGreaterThanOrEqual(phone === NARROW ? 1 : SPARE);
            expect(Math.min(row.above, row.below)).toBeGreaterThanOrEqual(PANEL_SAFE.row.y);
            expect(row.right).toBeGreaterThanOrEqual(PANEL_SAFE.row.x);
          }
        }
      }
    },
  );

  it.each([SE, NARROW, PRO_MAX].flatMap((phone) => TEXT_SIZES.map((size) => ({ phone, name: phone.name, size }))))(
    'the buy confirm at text size $size on $name',
    ({ phone, size }) => {
      const k = textScale(phone.width, size);
      const root = open(progressWith({ coins: 99999 }), phone, size);
      press(root, 'shop-tab-fence');
      press(root, 'shop-action-fence-hedge');
      const card = byTestID(root, 'shop-confirm-preview').parent!;
      const preview = styleOf(byTestID(root, 'shop-confirm-preview'));
      const padding = num(styleOf(card).padding);
      const width = phone.width - 2 * num(styleOf(byTestID(root, 'shop-confirm')).paddingHorizontal);
      const room = width - 2 * padding;
      const heights = ['shop-confirm-question', 'shop-confirm-after'].map((id) => {
        const text = byTestID(root, id);
        const font = num(styleOf(text).fontSize) * k;
        expect(text.props.numberOfLines).toBeUndefined();
        return fontOf(text).wrap(textOf(text), font, room - SPARE).length * fontOf(text).natural * font;
      });
      const buttons = styleOf(byTestID(root, 'shop-confirm-buy').parent!);
      const height =
        2 * padding +
        2 * num(preview.paddingVertical) +
        num(styleOf(byTestID(root, 'shop-confirm-preview-board')).height) +
        num(preview.marginBottom) +
        heights[0] +
        heights[1] +
        num(styleOf(byTestID(root, 'shop-confirm-after')).marginTop) +
        num(buttons.marginTop) +
        num(styleOf(byTestID(root, 'shop-confirm-buy')).height);
      expect(height).toBeLessThanOrEqual(2 * PANEL_FAMILY.card.arm.height);
      // Clear of the status bar, with the card in the middle of the window.
      expect((phone.height - height) / 2).toBeGreaterThanOrEqual(phone.top);
      const button = (room - num(buttons.gap)) / 2;
      const cancel = texts(byTestID(root, 'shop-confirm-cancel'))[0];
      expect(fontOf(cancel).width('Cancel', num(styleOf(cancel).fontSize) * k) + SPARE).toBeLessThanOrEqual(button - 2 * PANEL_SAFE.cream.x);
    },
  );

  it('in a wide window the tabs, rows and card are no wider than their pictures', () => {
    const root = open(progressWith({ coins: 300 }), { ...SE, width: 1032, height: 1376 });
    const row = byTestID(root, 'shop-item-skin-black').parent!;
    expect(styleOf(row.parent!).maxWidth).toBe(560);
    expect(styleOf(byTestID(root, 'shop-tab-sheep').parent!).maxWidth).toBe(560);
    press(root, 'shop-action-skin-black');
    expect(styleOf(byTestID(root, 'shop-confirm-preview').parent!).maxWidth).toBe(560);
  });
});

describe('the status bar (AC19)', () => {
  const setStyle = NativeModules.StatusBarManager.setStyle as jest.Mock;
  /** React Native tells iOS once per frame, and only of changes. */
  const shown = async () => {
    await act(() => new Promise<void>((resolve) => setImmediate(resolve)));
    return setStyle.mock.lastCall?.[0];
  };

  it.each([
    ['Cancel', 'shop-confirm-cancel'],
    ['Buy', 'shop-confirm-buy'],
  ])("is light while the buy confirm is open, and App's own dark one again after %s", async (_name, id) => {
    const root = render(
      <>
        <StatusBar style="dark" />
        {shop(progressWith({ coins: 300 }))}
      </>,
    );
    expect(await shown()).toBe('dark-content');
    press(root, 'shop-action-skin-black');
    expect(await shown()).toBe('light-content');
    press(root, id);
    expect(has(root, 'shop-confirm')).toBe(false);
    expect(await shown()).toBe('dark-content');
  });
});

describe('fence outlines (AC12)', () => {
  const load = pictureLoader(join(__dirname, '../../../assets/fences'));
  const FLOOR = 3;
  /** Highlights and petals break the line in places. */
  const SHARE = 0.95;
  /** The prototype's page, on which the outlines vanished. */
  const OLD_PAGE = '#12342c';
  const CARD = '#fff8e6';

  /** Luminance of the first solid pixel met from each side, all round a fenced preview. */
  function edge(id: (typeof FENCE_IDS)[number], cell: number, scale: number): number[] {
    const [w, h] = [4 * cell, 3 * cell];
    const { side, end } = FENCE_REACH;
    const { back, front } = fenceLayout(id, w, h, scale);
    const verge = {
      colour: FENCE_VERGE.edge,
      left: -FENCE_VERGE.side,
      top: -FENCE_VERGE.top,
      width: w + 2 * FENCE_VERGE.side,
      height: h + FENCE_VERGE.top + FENCE_VERGE.bottom,
      radius: FENCE_VERGE.radius,
    };
    const view = { left: -side, top: -end, width: w + 2 * side, height: h + 2 * end, scale };
    const { width, height, data } = compose<string>(view, [verge, ...back, ...front], load);
    const found: number[] = [];
    const walk = (steps: number, at: (d: number) => number) => {
      for (let d = 0; d < steps; d++) {
        const i = 4 * at(d);
        if (data[i + 3] !== 255) continue;
        found.push(luminanceOf([linear(data[i]), linear(data[i + 1]), linear(data[i + 2])]));
        return;
      }
    };
    for (let x = 0; x < width; x++) {
      walk(height / 2, (d) => d * width + x);
      walk(height / 2, (d) => (height - 1 - d) * width + x);
    }
    for (let y = 0; y < height; y++) {
      walk(width / 2, (d) => y * width + d);
      walk(width / 2, (d) => y * width + width - 1 - d);
    }
    return found;
  }
  const strong = (edges: number[], ground: string) =>
    edges.filter((dark) => contrastOf(dark, luminance(ground)) >= FLOOR).length / edges.length;

  it.each(FENCE_IDS)('%s is at least 3:1 on the Shop page and on the confirm card, and was not on the old page', (id) => {
    for (const phone of [SE, PRO_MAX]) {
      const cell = previewCellSize(phone.width, phone.height);
      const [preview, confirm] = [edge(id, cell, phone.scale), edge(id, confirmCellSize(cell), phone.scale)];
      expect(strong(preview, palette.paperGreen)).toBeGreaterThanOrEqual(SHARE);
      expect(strong(confirm, CARD)).toBeGreaterThanOrEqual(SHARE);
      expect(strong(preview, OLD_PAGE)).toBeLessThan(0.1);
    }
  });

  it('the Shop is that page, with the preview straight on it', () => {
    const root = open(progressWith({ coins: 300 }));
    expect(styleOf(byTestID(root, 'shop')).backgroundColor).toBe(palette.paperGreen);
    for (let n = byTestID(root, 'shop-preview'); n.props.testID !== 'shop'; n = n.parent!) {
      expect(styleOf(n).backgroundColor).toBeUndefined();
    }
  });
});

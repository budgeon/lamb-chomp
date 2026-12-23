/// <reference types="jest" />
/**
 * The top bar of the field list and the Shop (art run 4: AC1, AC15, AC17, AC18). Its
 * pixels are in `topBarContrast.test.ts` and the strip's layout in `skyStrip.test.ts`.
 */
import { act } from 'react';
import { Text } from 'react-native';
import type { TestInstance } from 'test-renderer';

import { PAGE_PARTS } from '../../play/pageArt';
import { TOP_BAR, skyStrip, topBarHeight } from '../../play/skyStrip';
import { UI_PARTS } from '../../play/uiArt';
import { panelBehind, textOf, uiPart } from '../__testutils__/glyphs';
import { byTestID, pictures, render, styleOf, texts, unmount } from '../__testutils__/render';
import { TopBar } from '../TopBar';

afterEach(unmount);

const WINDOWS = [
  { name: 'iPhone SE', width: 375, top: 20, scale: 2 },
  { name: 'Pro Max', width: 440, top: 62, scale: 3 },
  { name: 'iPad', width: 1032, top: 24, scale: 2 },
  { name: 'iPad on its side', width: 1376, top: 24, scale: 2 },
];

const onBack = jest.fn();
const bar = (window = WINDOWS[0]) =>
  render(
    <TopBar heading="fields" backTestID="field-list-back" onBack={onBack}>
      <Text testID="right">300 coins</Text>
    </TopBar>,
    window,
  );

it.each(WINDOWS)('draws the strip of sky as laid out, behind the row, on $name (AC15)', (window) => {
  const root = bar(window);
  const items = skyStrip(window.width, topBarHeight(window.top), window.scale);
  const isStrip = (n: TestInstance) => /page-sky|strip-line/.test(JSON.stringify(n.props.source));
  const shown = pictures(root).filter(isStrip).map((picture) => {
    const { left, top, width, height, overflow } = styleOf(picture.parent!);
    expect(overflow).toBe('hidden');
    const own = styleOf(picture);
    const part = uiPart(picture) === 'strip-line' ? 'strip-line' : 'page-sky';
    const canvas = part === 'page-sky' ? PAGE_PARTS[part] : UI_PARTS[part];
    expect({ width: own.width, height: own.height }).toEqual({ width: canvas.width, height: canvas.height });
    return { part, left, top, width, height, dx: own.left, dy: own.top, ...(own.transform ? { flipX: true } : {}) };
  });
  expect(shown).toEqual(items);

  const strip = pictures(root).find(isStrip)!.parent!.parent!;
  expect(strip.props).toMatchObject({ accessible: false, accessibilityElementsHidden: true });
  expect(styleOf(strip)).toMatchObject({ pointerEvents: 'none', height: topBarHeight(window.top) });
  expect(strip.parent!.children.indexOf(strip)).toBe(0);
  expect(styleOf(strip.parent!)).toEqual({ height: window.top + 68, paddingTop: window.top + 14 });
});

it('Back is a drawn button with the label, role and touch area it had (AC17, AC18)', () => {
  const back = byTestID(bar(), 'field-list-back');
  expect(back.props).toMatchObject({ accessibilityRole: 'button', accessibilityLabel: 'Back', hitSlop: 8 });
  expect(textOf(back)).toBe('‹ Back');
  expect(panelBehind(texts(back)[0]).variant).toBe('cream');
  expect(styleOf(back)).toMatchObject({ height: 44, minWidth: 76 });
  act(() => back.props.onClick({ currentTarget: back, target: back, nativeEvent: {} }));
  expect(onBack).toHaveBeenCalledTimes(1);
});

it('the heading is a header, between two sides that leave it in the middle', () => {
  const root = bar();
  const heading = texts(root).find((t) => textOf(t) === 'Fields')!;
  expect(heading.props.accessibilityRole).toBe('header');
  const row = byTestID(root, 'right').parent!.parent!;
  expect(styleOf(row)).toMatchObject({ height: TOP_BAR.row, paddingHorizontal: 16, gap: 12 });
  const [left, , right] = (row.children as TestInstance[]).map(styleOf);
  // Half of the 375 - 32 - 24 - 67 pt beside "Fields"; the left side takes what is left.
  expect(right).toMatchObject({ minWidth: 126, alignItems: 'flex-end' });
  expect(right.flex).toBeUndefined();
  expect(left).toMatchObject({ flex: 1, alignItems: 'flex-start' });
});

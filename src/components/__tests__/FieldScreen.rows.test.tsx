/// <reference types="jest" />
/**
 * The field screen's rows as rendered (art run 4: AC4, AC5, AC8, AC10, AC11, AC14): their
 * heights leave the paddock the place `textLayout.ts` gives it, and their texts have
 * the sizes and room that `titleRow`, `hintLines` and `textLayout.test.ts` measure.
 *
 * What it cannot model: Yoga's and iOS's own layout (Verify compares the paddock's
 * bounds with a build of main).
 */
import 'react-native-gesture-handler/jestSetup';

import { StyleSheet } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import type { TestInstance } from 'test-renderer';

import { LEVELS } from '../../game';
import {
  FIELD_BUTTON,
  FIELD_TEXT,
  HINT_DROP,
  HINT_MIN,
  HINT_TEXT,
  headerRows,
  starDrop,
  textLimit,
  textScale,
} from '../../play/textLayout';
import { PANEL_SAFE, starSize } from '../../play/uiArt';
import { GAP, NARROW, PRO_MAX, SE, SIDE, TEXT_SIZES, paddock } from '../../play/__testutils__/fieldRows';
import type { Phone } from '../../play/__testutils__/fieldRows';
import { FONTS } from '../../theme/__testutils__/font';
import { panelBehind, textOf, uiPart } from '../__testutils__/glyphs';
import { byTestID, pictures, render, styleOf, texts, unmount } from '../__testutils__/render';
import { FieldScreen } from '../FieldScreen';

jest.mock('../Finish');
jest.mock('../TilePops');
// No board is drawn, so no sheep: Reanimated does not load without its own setup.
jest.mock('../Sheep', () => ({ Sheep: () => null }));

afterEach(unmount);

/** Field 1 with a saved best. The board is not drawn: nothing lays the paddock out. */
function screen(phone: Phone, fontScale: number): TestInstance {
  const { width, height, scale, top } = phone;
  return render(
    <GestureHandlerRootView style={StyleSheet.absoluteFill}>
      <FieldScreen
        level={LEVELS[0]}
        index={0}
        best={{ stars: 2, badge: false, bestMoves: 7 }}
        onClear={() => {
          throw new Error('nothing is played here');
        }}
        onOpenFields={() => {}}
      />
    </GestureHandlerRootView>,
    { width, height, scale, top, fontScale },
  );
}

/** The rows in order: title, numbers, stars, then the hint area and the buttons. */
function rowsOf(root: TestInstance) {
  return {
    title: byTestID(root, 'fields-button').parent!,
    numbers: byTestID(root, 'moves-count').parent!.parent!,
    stars: byTestID(root, 'star-targets').parent!,
    hint: byTestID(root, 'field-hint').parent!,
    controls: byTestID(root, 'controls'),
  };
}

const CASES = [SE, PRO_MAX, NARROW].flatMap((phone) => TEXT_SIZES.map((size) => ({ name: phone.name, phone, size })));

describe.each(CASES)('$name at text size $size', ({ phone, size }) => {
  const k = textScale(phone.width, size);

  it('the rows leave the paddock its place (AC4, AC5)', () => {
    const root = screen(phone, size);
    const app = styleOf(byTestID(root, 'app-root'));
    const { title, numbers, stars, hint, controls } = rowsOf(root);
    const [t, n, s] = [title, numbers, stars].map(styleOf);
    expect({ title: t.height, numbers: n.height, stars: s.height }).toEqual({ title: 44, ...headerRows(k, phone.scale) });
    expect(styleOf(hint).minHeight).toBe(HINT_MIN);
    const buttons = ['undo-button', 'restart-button'].map((id) => styleOf(byTestID(controls, id)).height);

    const rows = Number(t.height) + Number(n.height) + Number(s.height) + Number(s.marginTop);
    const top = Number(app.paddingTop) + rows + 3 * Number(app.gap);
    // The bottom safe area is 0 here: `render` sets only the one at the top.
    const under = Number(app.gap) + HINT_MIN + Number(app.gap) + Math.max(...buttons.map(Number)) + Number(app.paddingBottom);
    const expected = paddock(phone, size, HINT_MIN);
    expect(top).toBeCloseTo(expected.top, 6);
    expect(phone.height - phone.bottom - under - top).toBeCloseTo(expected.height, 6);
    // Nothing else stands between the rows.
    const paddockView = byTestID(root, 'paddock');
    for (const row of [title, numbers, stars, hint, controls]) {
      expect(row.parent!.props.testID).toBe('app-root');
      expect(row.queryAll((v) => v === paddockView)).toHaveLength(0);
    }
    expect((byTestID(root, 'app-root').children as TestInstance[]).length).toBe(6);
  });

  it('the hint is drawn lower, without taking more room (AC9)', () => {
    expect(styleOf(byTestID(screen(phone, size), 'field-hint')).top).toBeCloseTo(HINT_DROP * k, 6);
  });

  it('the stars are drawn at their size and raised clear of the fence (AC14)', () => {
    const root = screen(phone, size);
    const wanted = starSize(FIELD_TEXT.star * k);
    const { stars } = rowsOf(root);
    const drawn = pictures(stars);
    expect(drawn.map(uiPart)).toEqual(['on', 'on', 'on', 'on', 'off'].map((on) => `star-${on}-${wanted}`));
    for (const star of drawn) expect(styleOf(star).top).toBeCloseTo(-starDrop(k), 6);
  });

  it('the text on each button stands in the clear part of its panel (AC8, AC10, AC11)', () => {
    const root = screen(phone, size);
    for (const [id, width] of [
      ['fields-button', null],
      ['undo-button', (phone.width - 2 * SIDE - GAP) / 2],
      ['restart-button', (phone.width - 2 * SIDE - GAP) / 2],
    ] as const) {
      const button = byTestID(root, id);
      const found = texts(button);
      const { variant, box, inset } = panelBehind(found[0]);
      expect(box).toBe(button);
      const safe = PANEL_SAFE[variant];
      expect(Math.min(inset.left, inset.right)).toBeGreaterThanOrEqual(safe.x);

      const middle = Number(styleOf(button).height) / 2;
      let content = width === null ? 0 : 21 + 7;
      for (const text of found) {
        const font = Number(styleOf(text).fontSize) * k;
        content += FONTS.brush.width(textOf(text), font);
        const { ascent, natural, ink } = FONTS.brush;
        const baseline = middle - (natural * font) / 2 + ascent * font;
        const { top, bottom } = ink(textOf(text), font)!;
        expect(baseline - top).toBeGreaterThanOrEqual(safe.y);
        expect(baseline - bottom).toBeLessThanOrEqual(2 * middle - safe.y);
      }
      // Undo and Restart share the width; "Field N" is as wide as its text (`titleRow.test.ts`).
      if (width !== null) expect(content + 3).toBeLessThanOrEqual(width - 2 * safe.x);
    }
  });
});

it.each([
  // Measured in the app before the lettering, on both phones.
  { phone: SE, rows: [29, 16], top: 147, height: 396 },
  { phone: PRO_MAX, rows: [28.667, 15.667], top: 188.333, height: 609.667 },
])('at the default size the paddock is where it was before the lettering, to the pixel: $phone.name', ({ phone, rows, top, height }) => {
  const { title, numbers, stars } = rowsOf(screen(phone, 1));
  const [t, n, s] = [title, numbers, stars].map(styleOf);
  expect([t.height, s.marginTop]).toEqual([44, -6]);
  expect(n.height).toBeCloseTo(rows[0], 2);
  expect(s.height).toBeCloseTo(rows[1], 2);
  const at = paddock(phone, 1, HINT_MIN);
  expect(at.top).toBeCloseTo(top, 2);
  expect(at.height).toBeCloseTo(height, 2);
});

it('the texts have the sizes and room the fit tests measure', () => {
  const root = screen(SE, 1.353);
  const size = (id: string) => styleOf(byTestID(root, id)).fontSize;
  expect(size('field-title')).toBe(FIELD_TEXT.fieldButton);
  expect(size('moves-count')).toBe(FIELD_TEXT.value);
  expect(size('par-value')).toBe(FIELD_TEXT.value);
  expect(styleOf(byTestID(root, 'par-caption'))).toMatchObject({
    fontSize: FIELD_TEXT.caption,
    letterSpacing: FIELD_TEXT.captionSpacing,
  });
  for (const id of ['star-targets', 'field-best']) {
    for (const text of texts(byTestID(root, id))) expect(styleOf(text).fontSize).toBe(FIELD_TEXT.targets);
  }
  expect(styleOf(byTestID(root, 'field-hint'))).toMatchObject({ fontSize: HINT_TEXT.size, lineHeight: HINT_TEXT.line });

  const { title, numbers } = rowsOf(root);
  expect(styleOf(title).gap).toBe(12);
  expect(styleOf(numbers).gap).toBe(18);
  expect(styleOf(byTestID(root, 'moves-count').parent!).gap).toBe(6);
  expect(styleOf(byTestID(root, 'fields-button')).paddingHorizontal).toBe(FIELD_BUTTON.padding);
  expect(styleOf(byTestID(root, 'field-title').parent!).gap).toBe(FIELD_BUTTON.gap);

  // The title never grows; everything else stops at the same limit.
  const all = texts(byTestID(root, 'app-root'));
  const heading = all.find((text) => textOf(text) === 'Lamb Chomp')!;
  expect(heading.props.allowFontScaling).toBe(false);
  for (const text of all.filter((t) => t !== heading)) {
    expect(text.props).toMatchObject({ allowFontScaling: true, maxFontSizeMultiplier: textLimit(SE.width) });
  }
});

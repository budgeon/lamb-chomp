/// <reference types="jest" />
/**
 * The app's text component and the headings (art run 4: AC1, AC2, AC8): fonts, growth
 * limits and line boxes, read from the rendered styles. How iOS draws them is Verify's.
 */
import type { ReactElement } from 'react';

import { FULL_WIDTH } from '../../play/layout';
import { TIGHT_LINE_ROOM } from '../../play/textLayout';
import { TEXT_SIZES } from '../../play/__testutils__/fieldRows';
import { FONTS } from '../../theme/__testutils__/font';
import { INK_FAMILY, NATURAL_LINE, SPACE_WIDTH } from '../../theme/inkFamily';
import { InkFontContext } from '../../theme/inkFontContext';
import { palette } from '../../theme/palette';
import { uiPart } from '../__testutils__/glyphs';
import { pictures, render, styleOf, texts, unmount } from '../__testutils__/render';
import { Heading } from '../Heading';
import { InkText } from '../InkText';

afterEach(unmount);

function only(element: ReactElement, window: Parameters<typeof render>[1] = {}) {
  const found = texts(render(element, window));
  expect(found).toHaveLength(1);
  return found[0];
}

describe('InkText', () => {
  it.each(['brush', 'hand'] as const)('%s: its family alone, never a weight', (font) => {
    const s = styleOf(only(<InkText font={font} size={20}>Hello</InkText>));
    expect(s).toMatchObject({ fontFamily: INK_FAMILY[font], fontSize: 20, color: palette.pageInk });
    expect(s).not.toHaveProperty('fontWeight');
  });

  it('without the fonts it is the bold system font at the same size (AC2)', () => {
    const s = styleOf(
      only(
        <InkFontContext.Provider value="system">
          <InkText font="hand" size={15}>Hello</InkText>
        </InkFontContext.Provider>,
      ),
    );
    expect(s).toMatchObject({ fontWeight: '700', fontSize: 15 });
    expect(s).not.toHaveProperty('fontFamily');
  });

  it.each([
    [320, 1.118, 1.118],
    [FULL_WIDTH, 1.353, 1.2],
    [440, 1.353, 1.2],
  ])('at %d pt wide it grows up to %d, a world title up to %d', (width, limit, title) => {
    const growth = (element: ReactElement) => {
      const { props } = only(element, { width, fontScale: 3.571 });
      expect(props.allowFontScaling).toBe(true);
      return props.maxFontSizeMultiplier;
    };
    expect(growth(<InkText font="hand" size={15}>Hello</InkText>)).toBe(limit);
    expect(growth(<InkText font="brush" size={24} max={1.2}>Hello</InkText>)).toBe(title);
  });

  it('one that is fixed never grows', () => {
    expect(only(<InkText font="brush" size={38} fixed>Hello</InkText>, { fontScale: 3.571 }).props.allowFontScaling).toBe(false);
  });

  it('the line heights and spaces are those of the font files', () => {
    for (const font of ['brush', 'hand'] as const) {
      expect(NATURAL_LINE[font]).toBeCloseTo(FONTS[font].natural, 6);
      expect(SPACE_WIDTH[font]).toBeCloseTo(FONTS[font].width(' ', 1), 6);
    }
  });

  it.each(TEXT_SIZES)('a single line keeps its whole height in a lower row at text size %d', (fontScale) => {
    const k = Math.min(fontScale, 1.353);
    const { minHeight } = styleOf(only(<InkText font="hand" size={13.5}>3</InkText>, { fontScale }));
    // As iOS measures it: rounded up to whole pixels.
    expect(minHeight).toBeCloseTo(Math.ceil(FONTS.hand.natural * 13.5 * k * 2 - 1e-3) / 2, 6);
  });

  it('a line lower than the font has room for its ink that takes no space', () => {
    const s = styleOf(only(<InkText font="hand" size={15} line={18}>Hello</InkText>));
    expect(s).toMatchObject({ lineHeight: 18, paddingTop: TIGHT_LINE_ROOM, marginTop: -TIGHT_LINE_ROOM });
    expect(styleOf(only(<InkText font="hand" size={15} line={24}>Hello</InkText>))).not.toHaveProperty('paddingTop');
  });

  it('every other prop and style reaches the text', () => {
    const text = only(
      <InkText testID="t" accessibilityLabel="l" accessibilityRole="header" numberOfLines={2} font="hand" size={15} style={{ textAlign: 'center' }}>
        Hello
      </InkText>,
    );
    expect(text.props).toMatchObject({ testID: 't', accessibilityLabel: 'l', accessibilityRole: 'header', numberOfLines: 2 });
    expect(styleOf(text).textAlign).toBe('center');
  });
});

describe('Heading', () => {
  it.each([
    ['title', 375, 'Lamb Chomp', 38, 'swash-title'],
    ['title', 320, 'Lamb Chomp', 34, 'swash-title-narrow'],
    ['fields', 375, 'Fields', 32, 'swash-fields'],
    ['shop', 320, 'Shop', 32, 'swash-shop'],
    ['cleared', 375, 'Field cleared', 26, 'swash-cleared'],
  ] as const)('%s at %d pt', (name, width, words, size, swash) => {
    const root = render(<Heading name={name} testID="heading" accessibilityRole="header" />, { width, fontScale: 3.571 });
    const [text] = texts(root);
    expect(text.children).toEqual([words]);
    expect(text.props).toMatchObject({ testID: 'heading', accessibilityRole: 'header', allowFontScaling: false });
    expect(styleOf(text)).toMatchObject({ fontFamily: INK_FAMILY.brush, fontSize: size });
    // The swash is behind the text, its 0,0 at the left end and the middle.
    expect(pictures(root).map(uiPart)).toEqual([swash]);
    const at = pictures(root)[0].parent!;
    expect(styleOf(at)).toMatchObject({ position: 'absolute', left: 0, top: '50%', width: 0, height: 0 });
    expect(at.parent!.children.indexOf(at)).toBe(0);
  });
});

/// <reference types="jest" />
/** Text with drawn stars and ticks (art run 4: AC3, AC15, AC17). */
import { FIELD_TEXT, starDrop, textScale } from '../../play/textLayout';
import { STAR_SIZES, UI_PARTS } from '../../play/uiArt';
import type { TestInstance } from 'test-renderer';
import { SPACE_WIDTH } from '../../theme/inkFamily';
import { textOf, uiPart } from '../__testutils__/glyphs';
import { byTestID, pictures, render, styleOf, texts, unmount } from '../__testutils__/render';
import { GlyphText, Icon, Star } from '../GlyphText';

afterEach(unmount);

const show = (text: string, fontScale = 1): TestInstance =>
  byTestID(render(<GlyphText testID="t" font="hand" size={13.5} star={FIELD_TEXT.star} text={text} />, { fontScale }), 't');

it.each(['3★ ≤ 7 · 2★ ≤ 9', 'Best ★★☆ in 9', '★ 0 / 60', '★★★', '☆☆☆', '✓ Equipped', 'no stars'])('"%s" reads back unchanged', (text) => {
  expect(textOf(show(text))).toBe(text);
});

it('the glyphs are pictures, never letters the fonts lack', () => {
  const row = show('Best ★★☆ ✓');
  expect(texts(row).map((t) => t.children.join(''))).toEqual(['Best', ' ', ' ']);
  expect(pictures(row).map(uiPart)).toEqual(['star-on-14', 'star-on-14', 'star-off-14', 'icon-tick']);
});

it('stars grow in drawn sizes with the text and are never scaled', () => {
  const sizes = [0.823, 1, 1.235, 1.353, 3.571].map((fontScale) => {
    const [star] = pictures(show('★', fontScale));
    const { width, height } = styleOf(star);
    const part = uiPart(star)!;
    expect({ width, height }).toEqual({ width: UI_PARTS[part].width, height: UI_PARTS[part].height });
    return part;
  });
  expect(sizes).toEqual(['star-on-12', 'star-on-14', 'star-on-16', 'star-on-19', 'star-on-19']);
});

it('a star takes its own size in the row, whatever the canvas has round it', () => {
  for (const size of STAR_SIZES) {
    const { width, height, marginLeft, margin } = styleOf(pictures(render(<Star on size={size} />))[0]);
    expect(Number(width) + Number(marginLeft) + Number(margin)).toBe(size);
    expect(Number(height) + 2 * Number(margin)).toBe(size);
  }
});

it('spaces beside a glyph have a width of their own, and a glyph stands 1 pt from what is before it', () => {
  const row = show('3★ ≤ 7', 1.235);
  const space = texts(row).find((t) => t.children[0] === ' ')!;
  expect(styleOf(space).width).toBeCloseTo(SPACE_WIDTH.hand * 13.5 * 1.235, 6);
  const gaps = (text: string) => pictures(show(text)).map((star) => Number(styleOf(star).marginLeft) + 1);
  expect(gaps('3★')).toEqual([1]);
  expect(gaps('★★☆')).toEqual([0, 1, 1]);
});

it('`raise` lifts the stars alone, without a transform', () => {
  const k = textScale(375, 1);
  const root = render(<GlyphText font="hand" size={13.5} text="3★" raise={starDrop(k)} />);
  expect(starDrop(k)).toBeGreaterThan(0);
  expect(styleOf(pictures(root)[0]).top).toBe(-starDrop(k));
  expect(styleOf(pictures(root)[0])).not.toHaveProperty('transform');
  expect(styleOf(texts(root)[0])).not.toHaveProperty('top');
});

it('with a label it is one accessible element; without one it leaves that to its parent', () => {
  const props = (label?: string) =>
    byTestID(render(<GlyphText testID="t" accessibilityLabel={label} font="hand" size={14} text="★★☆" />), 't').props;
  expect(props('2 of 3 stars')).toMatchObject({ accessible: true, accessibilityLabel: '2 of 3 stars' });
  expect(props().accessible).toBe(false);
});

it('the pictures are hidden and take no part in the reading', () => {
  for (const picture of pictures(show('★☆✓'))) {
    expect(picture.props).toMatchObject({ accessible: false, accessibilityElementsHidden: true, fadeDuration: 0 });
    expect(picture.props.accessibilityLabel).toBeUndefined();
  }
});

it('an icon is 21 pt and takes a tint', () => {
  const [icon] = pictures(render(<Icon name="undo" tint="#33443f" />, { fontScale: 1.353 }));
  expect(uiPart(icon)).toBe('icon-undo');
  expect(styleOf(icon)).toMatchObject({ width: 21, height: 21, tintColor: '#33443f' });
});

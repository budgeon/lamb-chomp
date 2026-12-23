/// <reference types="jest" />
/**
 * The rows above the paddock fit the window at every text size (art run 4, AC8, #56),
 * measured with the shipped fonts.
 *
 * What it cannot model: iOS's kerning and alternate letters, hence `SPARE`.
 */
import { LEVELS, starLimits } from '../../game';
import { FIELD_BUTTON, FIELD_TEXT, TITLE_ROW, headerRows, textScale, titleSize } from '../../play/textLayout';
import { starSize } from '../../play/uiArt';
import { SIDE, TEXT_SIZES } from '../../play/__testutils__/fieldRows';
import { FONTS } from '../__testutils__/font';

const WIDTHS = [320, 375, 440];
/** The font reader can be about a point off on each text. */
const SPARE = 3;
/** Smallest gap between the two ends of a row. */
const ROW_GAP = 12;

const CASES = WIDTHS.flatMap((width) => TEXT_SIZES.map((size) => ({ width, size })));

describe.each(CASES)('$width pt wide at text size $size', ({ width, size }) => {
  const k = textScale(width, size);
  const room = width - 2 * SIDE;

  it('the title and "Field N ›" stand side by side on fields 1 to 100', () => {
    const title = FONTS.brush.width('Lamb Chomp', titleSize(width));
    const font = FIELD_TEXT.fieldButton * k;
    const wide = LEVELS.flatMap((_, i) => {
      const text = FONTS.brush.width(`Field ${i + 1}`, font) + FIELD_BUTTON.gap + FONTS.brush.width('›', font);
      const row = title + ROW_GAP + text + 2 * FIELD_BUTTON.padding;
      return row + SPARE <= room ? [] : [{ field: i + 1, row }];
    });
    expect(LEVELS).toHaveLength(100);
    expect(wide).toEqual([]);
    expect(FONTS.brush.natural * font).toBeLessThanOrEqual(TITLE_ROW);
  });

  it('the numbers and captions fit with a three-digit move count', () => {
    const value = (text: string) => FONTS.brush.width(text, FIELD_TEXT.value * k);
    const caption = (text: string) => FONTS.hand.width(text, FIELD_TEXT.caption * k, FIELD_TEXT.captionSpacing);
    const par = Math.max(...LEVELS.map((level) => value(String(level.par))));
    const row = value('888') + 6 + caption('MOVES') + 18 + par + 6 + caption("SHEPHERD'S BEST");
    expect(row + SPARE).toBeLessThanOrEqual(room);
    const ink = FONTS.brush.ink('0123456789', FIELD_TEXT.value * k)!;
    expect(ink.top - ink.bottom).toBeLessThanOrEqual(headerRows(k, 3).numbers);
  });

  it('the star targets fit beside a best result of two digits', () => {
    const text = (part: string) => FONTS.hand.width(part, FIELD_TEXT.targets * k);
    const star = starSize(FIELD_TEXT.star * k) + 1;
    const targets = Math.max(
      ...LEVELS.map((level) => {
        const { three, two } = starLimits(level.par);
        return text(`3 ≤ ${three} · 2 ≤ ${two}`) + 2 * star;
      }),
    );
    const best = text('Best  in 88') + 3 * star;
    expect(targets + ROW_GAP + best + SPARE).toBeLessThanOrEqual(room);
  });
});

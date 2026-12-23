/**
 * Text sizes and row heights of the drawn screens, in points. Rows have heights set
 * here and not by the font, so the paddock and its cells never depend on it.
 *
 * Pure, no platform code. `k` is the text scale: the player's text size up to a limit.
 */
import { FULL_WIDTH } from './layout';
import { starSize } from './uiArt';

/** Text grows up to iOS's XXXL and stays there at the accessibility sizes. */
export const TEXT_LIMIT = 1.353;
/** World titles are large already. */
export const WORLD_TITLE_LIMIT = 1.2;
/** The limit for all text in a window under `FULL_WIDTH`. */
export const NARROW_LIMIT = 1.118;

/** How far text may grow in a window this wide. Pass it as `maxFontSizeMultiplier`. */
export function textLimit(windowWidth: number, max: number = TEXT_LIMIT): number {
  return windowWidth < FULL_WIDTH ? Math.min(max, NARROW_LIMIT) : max;
}

/** The scale React Native draws text at that has `textLimit` as its `maxFontSizeMultiplier`. */
export function textScale(windowWidth: number, fontScale: number, max: number = TEXT_LIMIT): number {
  return Math.min(fontScale, textLimit(windowWidth, max));
}

/** "Lamb Chomp" has one size for each window and does not follow the text size. */
export function titleSize(windowWidth: number): number {
  return windowWidth < FULL_WIDTH ? 34 : 38;
}

/** Font sizes on the field screen at the default text size. */
export const FIELD_TEXT = {
  fieldButton: 20,
  value: 28,
  caption: 12.5,
  /** Letter spacing of the captions. It does not follow the text size. */
  captionSpacing: 0.6,
  targets: 13.5,
  /** Stars in the star row: `starSize(FIELD_TEXT.star * k)`. Just over 14, so XXXL takes the 19 pt star. */
  star: 14.1,
  controls: 24,
} as const;

/** Room left and right of the text on the "Field N ›" button, and between its two texts. */
export const FIELD_BUTTON = { padding: 12, gap: 5 } as const;

/** Texts that can take more than one line: font size and line height at the default text size. */
export const HINT_TEXT = { size: 15, line: 18 } as const;
export const FAILED_TITLE = { size: 21, line: 22 } as const;
/**
 * These lines are lower than the fonts' own, and iOS cuts off the top of the first
 * one, up to 4.3 pt of an apostrophe at XXXL. Give such a text this `paddingTop` and as
 * much negative `marginTop`, so it takes no more room.
 */
export const TIGHT_LINE_ROOM = 5;
/**
 * iOS sets the letters of such lines high in their box, where a long hint would touch
 * the grass under the fence. Draw the hint and the fail message this much lower, times
 * `k`, as `top`: it moves nothing else and lands on a whole pixel.
 */
export const HINT_DROP = 5;

export const TITLE_ROW = 44;
/** At least the 44 pt minimum touch target. */
export const CONTROLS_ROW = 48;
/** The hint and the fail message take at least this, so most fields keep one paddock. */
export const HINT_MIN = 40;

/**
 * Heights of the rows above the paddock that follow the text size, on a screen with
 * `scale` pixels to a point. They are the line heights of the system font the rows had
 * before the lettering (24 and 13 pt, 1.1934 em), rounded up to whole pixels as iOS
 * does with text: 29 and 16 pt at 2x, 28.67 and 15.67 at 3x. So the paddock stays.
 */
export function headerRows(k: number, scale: number): { numbers: number; stars: number } {
  const line = (points: number) => Math.ceil(points * k * scale - 1e-6) / scale;
  return { numbers: line(28.64), stars: line(15.514) };
}

/** Lowest ink of Kalam's digits below the middle of its line, in em. */
const DIGITS_BELOW_MIDDLE = 0.284;
/** Room under the ink of a drawn star, as a part of its size. */
const UNDER_STAR = 0.125;

/**
 * How far to raise a star in the star row above the middle of the row, in points, so
 * that it ends level with the digits. The fence can come close below them.
 * Set it as `top: -starDrop(k)`, which lands on a whole pixel; a transform would not.
 */
export function starDrop(k: number): number {
  const star = starSize(FIELD_TEXT.star * k);
  return Math.max(0, star * (0.5 - UNDER_STAR) - FIELD_TEXT.targets * k * DIGITS_BELOW_MIDDLE);
}

/**
 * The two Ink and wash fonts (D10), by their PostScript names. Each family has one
 * weight: set `fontFamily` only, never `fontWeight`.
 *
 * Kept apart from `useInkFonts`, so components and tests can name a font without
 * loading `expo-font`.
 */
export const INK_FAMILY = {
  /** Headings, buttons and large numbers. */
  brush: 'CaveatBrush-Regular',
  /** Captions, hints and other small text. */
  hand: 'Kalam-Bold',
} as const;

export type InkFont = keyof typeof INK_FAMILY;

/** The fonts' own line heights and the width of a space, in em (`InkText.test.tsx` reads them from the files). */
export const NATURAL_LINE: Readonly<Record<InkFont, number>> = { brush: 1.26, hand: 1.594 };
export const SPACE_WIDTH: Readonly<Record<InkFont, number>> = { brush: 0.212, hand: 0.385 };

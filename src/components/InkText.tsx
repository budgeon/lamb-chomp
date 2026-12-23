import { useContext } from 'react';
import { PixelRatio, StyleSheet, Text, useWindowDimensions } from 'react-native';
import type { TextProps } from 'react-native';

import { TEXT_LIMIT, TIGHT_LINE_ROOM, textLimit, textScale } from '../play/textLayout';
import { INK_FAMILY, NATURAL_LINE } from '../theme/inkFamily';
import type { InkFont } from '../theme/inkFamily';
import { InkFontContext } from '../theme/inkFontContext';
import { palette } from '../theme/palette';

/** The scale text is drawn at now, up to `max` or the narrow window's limit: for row heights and pictures. */
export function useTextScale(max: number = TEXT_LIMIT): number {
  const { width, fontScale } = useWindowDimensions();
  return textScale(width, fontScale, max);
}

export interface InkTextProps extends Omit<TextProps, 'allowFontScaling' | 'maxFontSizeMultiplier'> {
  /** `brush`: headings, buttons, numbers. `hand`: everything else. */
  font: InkFont;
  /** Font size at the default text size. Never multiply it by the text scale: iOS does. */
  size: number;
  /**
   * Line height at the default text size, for text of more than one line. A line lower
   * than the font's own gets room above it for its ink (`TIGHT_LINE_ROOM`) that takes no
   * space. That room uses `paddingTop` and `marginTop`: put your own on a view around it.
   */
  line?: number;
  /** How far the text may grow, `TEXT_LIMIT` unless given. Narrow windows still limit it further. */
  max?: number;
  /** One size whatever the text size: headings on a swash. */
  fixed?: boolean;
  /** The darkest ink unless given. */
  color?: string;
}

/**
 * All text in the app's own fonts. Takes every other `Text` prop unchanged. Never set
 * `fontFamily` or `fontWeight`: each font has one weight. Without the fonts it is
 * the bold system font at the same sizes.
 */
export function InkText({ font, size, line, max = TEXT_LIMIT, fixed = false, color = palette.pageInk, style, ...rest }: InkTextProps) {
  const ink = useContext(InkFontContext) === 'ink';
  const { width, fontScale } = useWindowDimensions();
  const k = fixed ? 1 : textScale(width, fontScale, max);
  const natural = size * (ink ? NATURAL_LINE[font] : SYSTEM_LINE);
  return (
    <Text
      {...rest}
      allowFontScaling={!fixed}
      maxFontSizeMultiplier={fixed ? undefined : textLimit(width, max)}
      style={[
        styles.text,
        ink ? { fontFamily: INK_FAMILY[font] } : styles.system,
        { color, fontSize: size },
        line === undefined
          ? // React Native cuts a text off at the height of its row. This keeps the whole
            // line, so a row lower than the line centres it and loses no ink.
            { minHeight: PixelRatio.roundToNearestPixel(Math.ceil(natural * k * PixelRatio.get() - 1e-3) / PixelRatio.get()) }
          : { lineHeight: line },
        line !== undefined && line < natural && styles.tight,
        style,
      ]}
    />
  );
}

/** Line height of the system font, in em. */
const SYSTEM_LINE = 1.1934;

const styles = StyleSheet.create({
  // Android would add its own room above and below the letters.
  text: { includeFontPadding: false },
  system: { fontWeight: '700' },
  tight: { paddingTop: TIGHT_LINE_ROOM, marginTop: -TIGHT_LINE_ROOM },
});

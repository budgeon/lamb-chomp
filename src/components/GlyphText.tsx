import { Fragment } from 'react';
import { StyleSheet, View } from 'react-native';
import type { StyleProp, ImageStyle, ViewProps } from 'react-native';

import { UI_PARTS, starSize } from '../play/uiArt';
import type { StarSize, UiPart } from '../play/uiArt';
import { SPACE_WIDTH } from '../theme/inkFamily';
import type { InkFont } from '../theme/inkFamily';
import { UI_IMAGES } from '../theme/uiImages';
import { DECORATION } from './Drawing';
import { InkText, useTextScale } from './InkText';
import { Picture } from './Picture';

interface InlineProps {
  part: UiPart;
  /** Room before it. */
  gap?: number;
  style?: StyleProp<ImageStyle>;
}

/** A picture in the flow of its row. The room its canvas has round the drawing takes no space. */
function Inline({ part, gap = 0, style }: InlineProps) {
  const { x: edge, width, height } = UI_PARTS[part];
  return <Picture {...DECORATION} source={UI_IMAGES[part]} style={[{ width, height, margin: edge, marginLeft: edge + gap }, style]} />;
}

/** A drawn star that takes `size` x `size`. Find the size with `starSize(wanted * k)`; it is never scaled. */
export function Star({ on, size, ...rest }: { on: boolean; size: StarSize } & Omit<InlineProps, 'part'>) {
  return <Inline part={`star-${on ? 'on' : 'off'}-${size}`} {...rest} />;
}

export type IconName = 'undo' | 'restart' | 'tick';

/** A drawn 21 x 21 icon in ink, or in `tint`. It does not grow with the text. */
export function Icon({ name, tint, style, ...rest }: { name: IconName; tint?: string } & Omit<InlineProps, 'part'>) {
  return <Inline part={`icon-${name}`} {...rest} style={[tint !== undefined && { tintColor: tint }, style]} />;
}

interface Props extends Omit<ViewProps, 'children'> {
  /** The string as it always was. `★ ☆ ✓`, which the fonts lack, are drawn. One line. */
  text: string;
  font: InkFont;
  /** Font size at the default text size, as in `InkText`. */
  size: number;
  /** Star size at the default text size; the largest drawn star that fits is used. `size` unless given. */
  star?: number;
  /** How far to raise the stars above the middle of the row, in points on screen (`starDrop(k)`). */
  raise?: number;
  /** Room between a star or tick and what stands before it. */
  gap?: number;
  max?: number;
  color?: string;
}

/**
 * One line of text with drawn stars and ticks: a row, its parts centred on each other.
 *
 * It is a `View`, so give it the `testID` and `accessibilityLabel` the text had; with a
 * label it is one accessible element, as a `Text` is. Without one, use it only inside
 * an accessible parent (a button, a header), or VoiceOver reads the pieces one by one.
 */
export function GlyphText({ text, font, size, star = size, raise = 0, gap = 1, max, color, style, ...rest }: Props) {
  const k = useTextScale(max);
  const words = { font, size, max, color, numberOfLines: 1 };
  const space = SPACE_WIDTH[font] * size * k;
  return (
    <View accessible={rest.accessibilityLabel !== undefined} {...rest} style={[styles.row, style]}>
      {text.split(/([★☆✓])/).map((piece, i, pieces) => {
        // A glyph at the start of the text comes after one empty piece.
        const room = i === 1 && pieces[0] === '' ? 0 : gap;
        if (piece === '✓') return <Icon key={i} name="tick" tint={color} gap={room} />;
        if (piece === '★' || piece === '☆') {
          return <Star key={i} on={piece === '★'} size={starSize(star * k)} gap={room} style={{ top: -raise }} />;
        }
        if (piece === '') return null;
        // iOS leaves spaces at the end of a text out of its width, so each gets its own.
        const [, before, middle, after] = /^( *)(.*?)( *)$/.exec(piece)!;
        return (
          <Fragment key={i}>
            {before ? <InkText {...words} style={{ width: before.length * space }}>{before}</InkText> : null}
            {middle ? <InkText {...words}>{middle}</InkText> : null}
            {after ? <InkText {...words} style={{ width: after.length * space }}>{after}</InkText> : null}
          </Fragment>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
});

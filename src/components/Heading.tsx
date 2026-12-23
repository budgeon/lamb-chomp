import { useContext } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import type { TextProps } from 'react-native';

import { FULL_WIDTH } from '../play/layout';
import { titleSize } from '../play/textLayout';
import type { UiPart } from '../play/uiArt';
import { InkFontContext } from '../theme/inkFontContext';
import { Drawing } from './Drawing';
import { InkText } from './InkText';

/** Each swash is drawn for one text at one size, so the text belongs to it. */
const HEADINGS = {
  title: { text: 'Lamb Chomp', size: 38, swash: 'swash-title' },
  fields: { text: 'Fields', size: 32, swash: 'swash-fields' },
  shop: { text: 'Shop', size: 32, swash: 'swash-shop' },
  cleared: { text: 'Field cleared', size: 26, swash: 'swash-cleared' },
} as const satisfies Record<string, { text: string; size: number; swash: UiPart }>;
/**
 * The bold system font is about 1.4 times as wide as Caveat Brush. This much smaller, a
 * heading stays on its swash and the title row fits an iPhone SE without the fonts too.
 */
const SYSTEM_SCALE = 0.68;
export type HeadingName = keyof typeof HEADINGS;

interface Props extends Omit<TextProps, 'children' | 'style'> {
  name: HeadingName;
}

/**
 * A heading on its yellow swash. It never grows with the text size. The box is the
 * text's; the swash reaches up to 15 pt outside it on both sides. `testID`, role and
 * the like go to the text.
 */
export function Heading({ name, ...rest }: Props) {
  const { width } = useWindowDimensions();
  const heading = HEADINGS[name];
  const scale = useContext(InkFontContext) === 'ink' ? 1 : SYSTEM_SCALE;
  const narrow = name === 'title' && width < FULL_WIDTH;
  return (
    <View style={styles.heading}>
      <View style={styles.middle}>
        <Drawing part={narrow ? 'swash-title-narrow' : heading.swash} />
      </View>
      <InkText {...rest} font="brush" size={(name === 'title' ? titleSize(width) : heading.size) * scale} fixed numberOfLines={1}>
        {heading.text}
      </InkText>
    </View>
  );
}

const styles = StyleSheet.create({
  heading: { flexDirection: 'row', alignItems: 'center' },
  // The left end of the text at the middle of its height: 0,0 of every swash.
  middle: { position: 'absolute', left: 0, top: '50%', width: 0, height: 0, pointerEvents: 'none' },
});

import { memo } from 'react';
import type { ReactNode } from 'react';
import { PixelRatio, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PAGE_FILLS, PAGE_PARTS } from '../play/pageArt';
import { HEADING_WIDTH, TOP_BAR, skyStrip, topBarHeight } from '../play/skyStrip';
import { UI_PARTS } from '../play/uiArt';
import { PAGE_IMAGES } from '../theme/pageImages';
import { UI_IMAGES } from '../theme/uiImages';
import { DECORATION, PlacedPicture } from './Drawing';
import { Heading } from './Heading';
import { InkButton } from './InkButton';

interface Props {
  heading: 'fields' | 'shop';
  /** The Back button's `testID`. */
  backTestID: string;
  onBack: () => void;
  /** At the right margin: the coin balance. */
  children: ReactNode;
}

/** The strip of sky and its ink line. Memoised: opening the Shop or a new balance never draws it again. */
const SkyStrip = memo(function SkyStrip({ width, height }: { width: number; height: number }) {
  return (
    <View {...DECORATION} style={[styles.strip, { height }]}>
      {skyStrip(width, height, PixelRatio.get()).map((at, i) => (
        <PlacedPicture
          key={i}
          at={at}
          canvas={at.part === 'page-sky' ? PAGE_PARTS[at.part] : UI_PARTS[at.part]}
          source={at.part === 'page-sky' ? PAGE_IMAGES[at.part] : UI_IMAGES[at.part]}
        />
      ))}
    </View>
  );
});

/**
 * The top of the field list and the Shop, across the whole window and up under the
 * status bar: a strip of dawn sky, Back, the heading and what the screen puts at the
 * right. The heading stands in the middle of the window, and gives way when the right
 * side needs more than its half. It is `topBarHeight(insets.top)` high, and its ink
 * line reaches `STRIP_LINE_REACH` further down.
 */
export function TopBar({ heading, backTestID, onBack, children }: Props) {
  const { width } = useWindowDimensions();
  const { top } = useSafeAreaInsets();
  const { side, gap } = TOP_BAR;
  // Half of what the heading leaves. The left side takes the rest: as much, or less when the right needs more.
  const half = (width - 2 * side - 2 * gap - HEADING_WIDTH[heading]) / 2;
  return (
    <View style={{ height: topBarHeight(top), paddingTop: top + TOP_BAR.above }}>
      <SkyStrip width={width} height={topBarHeight(top)} />
      <View style={styles.row}>
        <View style={styles.left}>
          <InkButton testID={backTestID} accessibilityLabel="Back" onPress={onBack} hitSlop={8} text="‹ Back" size={BACK_TEXT} style={styles.back} />
        </View>
        <Heading name={heading} accessibilityRole="header" />
        <View style={[styles.right, { minWidth: half }]}>{children}</View>
      </View>
    </View>
  );
}

const BACK_TEXT = 20;

const styles = StyleSheet.create({
  strip: { position: 'absolute', left: 0, right: 0, top: 0, backgroundColor: PAGE_FILLS.skyTop, pointerEvents: 'none' },
  row: { height: TOP_BAR.row, flexDirection: 'row', alignItems: 'center', gap: TOP_BAR.gap, paddingHorizontal: TOP_BAR.side },
  left: { flex: 1, alignItems: 'flex-start' },
  right: { alignItems: 'flex-end' },
  back: { height: TOP_BAR.row, minWidth: 76 },
});

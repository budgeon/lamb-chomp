import { memo } from 'react';
import { Image, PixelRatio, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PAGE_FILLS, PAGE_PARTS, pageLayout } from '../play/pageArt';
import type { PagePart } from '../play/pageArt';
import type { Placed } from '../play/pictureParts';
import { PAGE_IMAGES } from '../theme/pageImages';

/** One page picture at its exported size, in a window that clips it, mirrored about its own middle. */
function Part({ part, left, top, width, height, dx, dy, flipX, flipY }: Placed<PagePart>) {
  const full = PAGE_PARTS[part];
  return (
    <View style={[styles.window, { left, top, width, height }]}>
      <Image
        source={PAGE_IMAGES[part]}
        accessible={false}
        fadeDuration={0}
        resizeMode="stretch"
        style={[
          styles.placed,
          { left: dx, top: dy, width: full.width, height: full.height },
          (flipX || flipY) && { transform: [{ scaleX: flipX ? -1 : 1 }, { scaleY: flipY ? -1 : 1 }] },
        ]}
      />
    </View>
  );
}

/**
 * The dawn landscape behind the field screen, over the whole window. `horizon` is
 * its distance from the top of the window. Memoised, and it knows nothing of the
 * session: only another horizon, window size, text size or safe area renders it again.
 * Takes no touches and is hidden from VoiceOver and Maestro.
 */
export const Page = memo(function Page({ horizon }: { horizon: number }) {
  const { width, height, fontScale } = useWindowDimensions();
  const { bottom } = useSafeAreaInsets();
  return (
    <View
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={styles.page}
    >
      {pageLayout({ width, height, bottom }, horizon, PixelRatio.get(), fontScale).map((item, i) => {
        if ('part' in item) return <Part key={`${item.part}-${i}`} {...item} />;
        const { fill, ...at } = item;
        return <View key={`${fill}-${i}`} style={[styles.placed, at, { backgroundColor: PAGE_FILLS[fill] }]} />;
      })}
    </View>
  );
});

const styles = StyleSheet.create({
  page: {
    ...StyleSheet.absoluteFill,
    overflow: 'hidden',
    pointerEvents: 'none',
  },
  placed: { position: 'absolute' },
  window: { position: 'absolute', overflow: 'hidden' },
});

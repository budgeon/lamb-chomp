import { Image, StyleSheet, View } from 'react-native';
import type { ImageSourcePropType } from 'react-native';

import type { PartCanvas, Placed } from '../play/pictureParts';
import { UI_PARTS } from '../play/uiArt';
import type { UiPart } from '../play/uiArt';
import { UI_IMAGES } from '../theme/uiImages';

/** Hides a drawing from touches (with `styles.untouched`), VoiceOver and Maestro. */
export const DECORATION = {
  accessible: false,
  accessibilityElementsHidden: true,
  importantForAccessibility: 'no-hide-descendants',
} as const;

/** Props of every picture. It is always given its exported size, so nothing is stretched. */
export const PICTURE = {
  ...DECORATION,
  fadeDuration: 0,
  resizeMode: 'stretch',
} as const;

interface DrawingProps {
  part: UiPart;
  /** Where the drawing's own 0,0 goes (`UI_PARTS`), in the parent's coordinates. */
  x?: number;
  y?: number;
}

/** One whole picture, placed absolutely. It may reach outside its parent. */
export function Drawing({ part, x = 0, y = 0 }: DrawingProps) {
  const own = UI_PARTS[part];
  return (
    <Image
      {...PICTURE}
      source={UI_IMAGES[part]}
      style={[styles.placed, { left: x + own.x, top: y + own.y, width: own.width, height: own.height }]}
    />
  );
}

/** One piece of a layout: a window onto a picture, mirrored about the picture's own middle. */
export function PlacedPicture({ at, canvas, source }: { at: Placed<string>; canvas: PartCanvas; source: ImageSourcePropType }) {
  return (
    <View style={[styles.window, { left: at.left, top: at.top, width: at.width, height: at.height }]}>
      <Image
        {...PICTURE}
        source={source}
        style={[
          styles.placed,
          { left: at.dx, top: at.dy, width: canvas.width, height: canvas.height },
          at.flipX && styles.mirrored,
        ]}
      />
    </View>
  );
}

/**
 * The thin line under a world's title, as wide as its parent (at most 1008 pt), its
 * middle `y` points from the parent's top. Two halves cut in the middle, the second mirrored.
 */
export function Rule({ y }: { y: number }) {
  const { width, height, y: above } = UI_PARTS.rule;
  return (
    <View {...DECORATION} style={[styles.rule, { top: y + above, height }]}>
      <View style={[styles.window, styles.leftHalf]}>
        <Image {...PICTURE} source={UI_IMAGES.rule} style={[styles.placed, { left: 0, top: 0, width, height }]} />
      </View>
      <View style={[styles.window, styles.rightHalf]}>
        <Image {...PICTURE} source={UI_IMAGES.rule} style={[styles.placed, styles.mirrored, { right: 0, top: 0, width, height }]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  placed: { position: 'absolute', pointerEvents: 'none' },
  window: { position: 'absolute', overflow: 'hidden', pointerEvents: 'none' },
  mirrored: { transform: [{ scaleX: -1 }] },
  rule: { position: 'absolute', left: 0, right: 0, pointerEvents: 'none' },
  leftHalf: { left: 0, top: 0, bottom: 0, width: '50%' },
  rightHalf: { left: '50%', top: 0, bottom: 0, width: '50%' },
});

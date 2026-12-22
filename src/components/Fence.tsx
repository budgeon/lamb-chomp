import { memo } from 'react';
import { Image, PixelRatio, StyleSheet, View } from 'react-native';

import { FENCE_PARTS, FENCE_VERGE, fenceLayout, fenceSwatch } from '../play/fenceArt';
import type { FenceId, FencePart } from '../play/fenceArt';
import { FENCE } from '../play/layout';
import type { Placed } from '../play/pictureParts';
import { FENCE_IMAGES } from '../theme/fenceImages';

interface Props {
  id: FenceId;
  /** Size of the grid in points. */
  width: number;
  height: number;
}

/**
 * One fence picture at its exported size. A cut part sits in a window that clips
 * it; a whole one needs no window.
 */
function Part({ part, left, top, width, height, dx, dy }: Placed<FencePart>) {
  const full = FENCE_PARTS[part];
  const whole = dx === 0 && dy === 0 && width === full.width && height === full.height;
  const picture = (x: number, y: number) => (
    <Image
      source={FENCE_IMAGES[part]}
      accessible={false}
      fadeDuration={0}
      resizeMode="stretch"
      style={[styles.placed, { left: x, top: y, width: full.width, height: full.height }]}
    />
  );
  if (whole) return picture(left, top);
  return <View style={[styles.placed, styles.window, { left, top, width, height }]}>{picture(dx, dy)}</View>;
}

/** The part is in the key, so a picture is never shown for a moment at another part's size. */
const drawParts = (parts: readonly Placed<FencePart>[]) =>
  parts.map((p, i) => <Part key={`${p.part}-${i}`} {...p} />);

/** Hides a layer from touches, VoiceOver and Maestro. */
const DECORATION = {
  accessible: false,
  accessibilityElementsHidden: true,
  importantForAccessibility: 'no-hide-descendants',
} as const;

/**
 * The grass verge, the far row, the sides and the top corners: everything behind
 * the paper. `FenceBack` and `FenceFront` fill the grid's box, so their children
 * use the coordinates of `fenceLayout`, and draw outside it on every side.
 * Memoised with plain props: a move, undo or restart never re-renders the fence.
 */
export const FenceBack = memo(function FenceBack({ id, width, height }: Props) {
  return (
    <View {...DECORATION} style={[styles.layer, { width, height }]}>
      <View
        style={[
          styles.verge,
          {
            width: width + 2 * FENCE_VERGE.side,
            height: height + FENCE_VERGE.top + FENCE_VERGE.bottom,
          },
        ]}
      />
      {drawParts(fenceLayout(id, width, height, PixelRatio.get()).back)}
    </View>
  );
});

/** The near row and the bottom corners: over the paper's rim, behind the tiles. */
export const FenceFront = memo(function FenceFront({ id, width, height }: Props) {
  return (
    <View {...DECORATION} style={[styles.layer, { width, height }]}>
      {drawParts(fenceLayout(id, width, height, PixelRatio.get()).front)}
    </View>
  );
});

/** A piece of the front row at full size on grass, `size` x `size`, for the Shop's rows. */
export function FenceSwatch({ id, size }: { id: FenceId; size: number }) {
  return (
    <View {...DECORATION} style={[styles.swatch, { width: size, height: size }]}>
      {drawParts(fenceSwatch(id, size))}
    </View>
  );
}

const styles = StyleSheet.create({
  layer: {
    position: 'absolute',
    left: FENCE,
    top: FENCE,
    pointerEvents: 'none',
  },
  placed: { position: 'absolute' },
  window: { overflow: 'hidden' },
  verge: {
    position: 'absolute',
    left: -FENCE_VERGE.side,
    top: -FENCE_VERGE.top,
    borderRadius: FENCE_VERGE.radius,
    borderWidth: FENCE_VERGE.borderWidth,
    borderColor: FENCE_VERGE.edge,
    backgroundColor: FENCE_VERGE.fill,
  },
  swatch: {
    borderRadius: 8,
    overflow: 'hidden',
    backgroundColor: FENCE_VERGE.fill,
    pointerEvents: 'none',
  },
});

import { Image, StyleSheet } from 'react-native';
import type { ImageSourcePropType } from 'react-native';

import { SHEEP } from '../play/sheepArt';
import type { SheepLook } from '../theme/cosmetics';
import { SHADOW_IMAGES, SHEEP_IMAGES } from '../theme/sheepImages';

interface Props {
  source: ImageSourcePropType;
  /** Cell side in points. */
  cell: number;
  /**
   * False hides the picture but keeps it mounted and decoded, so showing it later
   * takes effect at once.
   */
  visible?: boolean;
}

/**
 * One sheep picture (a body, head, shadow or the ring), placed over its cell. Its
 * margins reach outside the cell. All the pictures share one canvas, so they line up.
 */
export function SheepPicture({ source, cell, visible = true }: Props) {
  const k = cell / SHEEP.cell;
  return (
    <Image
      source={source}
      accessible={false}
      fadeDuration={0}
      resizeMode="stretch"
      style={[
        styles.picture,
        {
          left: -SHEEP.left * k,
          top: -SHEEP.top * k,
          width: (SHEEP.left + SHEEP.cell + SHEEP.right) * k,
          height: (SHEEP.top + SHEEP.cell + SHEEP.bottom) * k,
          opacity: visible ? 1 : 0,
        },
      ]}
    />
  );
}

/** A still, half-full sheep facing left, for the Shop's swatches. */
export function SheepThumbnail({ skin, cell }: { skin: SheepLook; cell: number }) {
  const { body, head } = SHEEP_IMAGES[skin.id].half;
  return (
    <>
      <SheepPicture source={SHADOW_IMAGES.half} cell={cell} />
      <SheepPicture source={body} cell={cell} />
      <SheepPicture source={head} cell={cell} />
    </>
  );
}

const styles = StyleSheet.create({
  picture: { position: 'absolute' },
});

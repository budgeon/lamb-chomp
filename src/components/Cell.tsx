import { memo } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import type { ImageSourcePropType } from 'react-native';

import type { CellKind } from '../play/boardView';
import { TILE, tileArt } from '../play/tiles';
import type { PaddockLook } from '../theme/cosmetics';
import { GROUND_IMAGES, PIECE_IMAGES } from '../theme/tileImages';

interface Props {
  kind: CellKind;
  /** Column and row, from 0: with `kind`, they choose the drawing. */
  x: number;
  y: number;
  /** The equipped paddock: which set of ground pictures to show. */
  paddock: PaddockLook;
  size: number;
  testID: string;
  label: string;
}

/**
 * One tile picture. Its margins reach outside the cell, over the cells already
 * drawn. `fadeDuration={0}` stops Android fading every grazed tile in.
 */
function Drawing({ source, size }: { source: ImageSourcePropType; size: number }) {
  const k = size / TILE.cell;
  return (
    <Image
      source={source}
      accessible={false}
      fadeDuration={0}
      resizeMode="stretch"
      style={[
        styles.drawing,
        {
          left: -TILE.left * k,
          top: -TILE.top * k,
          width: (TILE.left + TILE.cell + TILE.right) * k,
          height: (TILE.top + TILE.cell + TILE.bottom) * k,
        },
      ]}
    />
  );
}

/**
 * One board tile: a ground picture, plus a rock, mud or flowerbed picture over it.
 * Its own accessibility element so Maestro can read its label. Memoised: a swipe
 * re-renders only tiles whose kind changed. The pictures get no key: an image view
 * that is kept shows its old picture until the new one is ready, so a grazed tile
 * never blinks.
 */
function CellImpl({ kind, x, y, paddock, size, testID, label }: Props) {
  const { ground, piece } = tileArt(kind, x, y);
  return (
    <View testID={testID} accessible accessibilityLabel={label} style={{ width: size, height: size }}>
      <Drawing source={GROUND_IMAGES[paddock.id][ground]} size={size} />
      {piece ? <Drawing source={PIECE_IMAGES[piece]} size={size} /> : null}
    </View>
  );
}

export const Cell = memo(CellImpl);

const styles = StyleSheet.create({
  drawing: { position: 'absolute' },
});

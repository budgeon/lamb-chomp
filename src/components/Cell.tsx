import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import type { ImageSourcePropType } from 'react-native';

import type { CellKind } from '../play/boardView';
import type { TileLayer, TilePop } from '../play/pop';
import { TILE, tileArt } from '../play/tiles';
import type { PaddockLook } from '../theme/cosmetics';
import { GROUND_IMAGES, PIECE_IMAGES } from '../theme/tileImages';
import { Picture } from './Picture';
import { TileLayerView } from './TilePops';
import type { Clocks } from './TilePops';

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
  /** The layers of a tile that has popped; keeps its identity until the tile changes. Default: one layer. */
  tile?: TilePop;
  /** The run clocks the layers' cues refer to. The same array on every render. */
  clocks: Clocks;
}

/** The layers of a tile that has never popped. */
const WHOLE: readonly TileLayer[] = [{ key: 0 }];

/**
 * One tile picture. Its margins reach outside the cell, over the cells already
 * drawn.
 */
function Drawing({ source, size }: { source: ImageSourcePropType; size: number }) {
  const k = size / TILE.cell;
  return (
    <Picture
      source={source}
      accessible={false}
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
 * Its own accessibility element so Maestro can read its label, which always follows the
 * committed state. Memoised: a swipe re-renders only tiles whose kind or layers changed.
 *
 * The pictures are in layers, bottom first. A tile at rest has one, which shows `kind`.
 * While it pops, the older layers keep their old pictures on top until the sheep gets
 * there (`play/pop.ts`). The layer is keyed and always there, also at rest, because an
 * image view that is kept shows its old picture until a new one is ready, so a tile
 * never blinks. The pictures inside a layer get no key for the same reason.
 */
function CellImpl({ kind, x, y, paddock, size, testID, label, tile, clocks }: Props) {
  return (
    <View testID={testID} accessible accessibilityLabel={label} style={{ width: size, height: size }}>
      {(tile?.layers ?? WHOLE).map((layer) => {
        const { ground, piece } = tileArt(layer.kind ?? kind, x, y);
        return (
          <TileLayerView key={layer.key} layer={layer} clocks={clocks} size={size}>
            <Drawing source={GROUND_IMAGES[paddock.id][ground]} size={size} />
            {piece ? <Drawing source={PIECE_IMAGES[piece]} size={size} /> : null}
          </TileLayerView>
        );
      })}
    </View>
  );
}

export const Cell = memo(CellImpl);

const styles = StyleSheet.create({
  drawing: { position: 'absolute' },
});

/**
 * The drawn tile pictures (D10), exported from `docs/art/ink-and-wash` by
 * `npm run art:tiles`. Metro needs literal `require` paths, so the table is
 * written out; the plain file name also stands for its `@2x` and `@3x` files.
 */
import type { ImageSourcePropType } from 'react-native';

import type { GroundKey, PieceKey } from '../play/tiles';
import type { PaddockId } from './cosmetics';

/** Grass, tall grass and soil, drawn for each paddock. */
export const GROUND_IMAGES: Readonly<
  Record<PaddockId, Readonly<Record<GroundKey, ImageSourcePropType>>>
> = {
  'paddock-summer': {
    'grass-0': require('../../assets/tiles/summer-grass-0.png'),
    'grass-1': require('../../assets/tiles/summer-grass-1.png'),
    'grass-2': require('../../assets/tiles/summer-grass-2.png'),
    'tall-0': require('../../assets/tiles/summer-tall-0.png'),
    'tall-1': require('../../assets/tiles/summer-tall-1.png'),
    'soil-0': require('../../assets/tiles/summer-soil-0.png'),
    'soil-1': require('../../assets/tiles/summer-soil-1.png'),
    'soil-2': require('../../assets/tiles/summer-soil-2.png'),
    'soil-3': require('../../assets/tiles/summer-soil-3.png'),
  },
  'paddock-autumn': {
    'grass-0': require('../../assets/tiles/autumn-grass-0.png'),
    'grass-1': require('../../assets/tiles/autumn-grass-1.png'),
    'grass-2': require('../../assets/tiles/autumn-grass-2.png'),
    'tall-0': require('../../assets/tiles/autumn-tall-0.png'),
    'tall-1': require('../../assets/tiles/autumn-tall-1.png'),
    'soil-0': require('../../assets/tiles/autumn-soil-0.png'),
    'soil-1': require('../../assets/tiles/autumn-soil-1.png'),
    'soil-2': require('../../assets/tiles/autumn-soil-2.png'),
    'soil-3': require('../../assets/tiles/autumn-soil-3.png'),
  },
  'paddock-moonlit': {
    'grass-0': require('../../assets/tiles/moonlit-grass-0.png'),
    'grass-1': require('../../assets/tiles/moonlit-grass-1.png'),
    'grass-2': require('../../assets/tiles/moonlit-grass-2.png'),
    'tall-0': require('../../assets/tiles/moonlit-tall-0.png'),
    'tall-1': require('../../assets/tiles/moonlit-tall-1.png'),
    'soil-0': require('../../assets/tiles/moonlit-soil-0.png'),
    'soil-1': require('../../assets/tiles/moonlit-soil-1.png'),
    'soil-2': require('../../assets/tiles/moonlit-soil-2.png'),
    'soil-3': require('../../assets/tiles/moonlit-soil-3.png'),
  },
};

/** Laid over `soil-0`; the same in every paddock. */
export const PIECE_IMAGES: Readonly<Record<PieceKey, ImageSourcePropType>> = {
  'rock-0': require('../../assets/tiles/rock-0.png'),
  'rock-1': require('../../assets/tiles/rock-1.png'),
  mud: require('../../assets/tiles/mud.png'),
  flowerbed: require('../../assets/tiles/flowerbed.png'),
  'trampled-flowerbed': require('../../assets/tiles/trampled-flowerbed.png'),
};

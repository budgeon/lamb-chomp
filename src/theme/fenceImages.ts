/**
 * The drawn fence parts (D10), exported from `docs/art/ink-and-wash` by
 * `npm run art:fences`. Metro needs literal `require` paths, so the table is
 * written out; the plain file name also stands for its `@2x` and `@3x` files.
 * `fenceLayout` in `../play/fenceArt.ts` says where each part goes.
 */
import type { ImageSourcePropType } from 'react-native';

import type { FencePart } from '../play/fenceArt';

export const FENCE_IMAGES: Readonly<Record<FencePart, ImageSourcePropType>> = {
  'timber-rails-back': require('../../assets/fences/timber-rails-back.png'),
  'timber-rails-front': require('../../assets/fences/timber-rails-front.png'),
  'timber-side': require('../../assets/fences/timber-side.png'),
  'timber-post-0': require('../../assets/fences/timber-post-0.png'),
  'timber-post-1': require('../../assets/fences/timber-post-1.png'),
  'timber-post-2': require('../../assets/fences/timber-post-2.png'),
  'picket-rails': require('../../assets/fences/picket-rails.png'),
  'picket-row': require('../../assets/fences/picket-row.png'),
  'picket-row-tufts': require('../../assets/fences/picket-row-tufts.png'),
  'picket-side-rail': require('../../assets/fences/picket-side-rail.png'),
  'picket-side-0': require('../../assets/fences/picket-side-0.png'),
  'picket-side-1': require('../../assets/fences/picket-side-1.png'),
  'picket-side-2': require('../../assets/fences/picket-side-2.png'),
  'picket-side-tuft': require('../../assets/fences/picket-side-tuft.png'),
  'picket-post': require('../../assets/fences/picket-post.png'),
  'hedge-row': require('../../assets/fences/hedge-row.png'),
  'hedge-row-blooms': require('../../assets/fences/hedge-row-blooms.png'),
  'hedge-side': require('../../assets/fences/hedge-side.png'),
  'hedge-side-blooms': require('../../assets/fences/hedge-side-blooms.png'),
  'hedge-corner-tl': require('../../assets/fences/hedge-corner-tl.png'),
  'hedge-corner-tr': require('../../assets/fences/hedge-corner-tr.png'),
  'hedge-corner-bl': require('../../assets/fences/hedge-corner-bl.png'),
  'hedge-corner-br': require('../../assets/fences/hedge-corner-br.png'),
};

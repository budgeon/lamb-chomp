/**
 * The page pictures behind the field screen (D10), exported from
 * `docs/art/ink-and-wash` by `npm run art:page`. Metro needs literal `require`
 * paths, so the table is written out; the plain file name also stands for its
 * `@2x` and `@3x` files.
 */
import type { ImageSourcePropType } from 'react-native';

import type { PagePart } from '../play/pageArt';

export const PAGE_IMAGES: Readonly<Record<PagePart, ImageSourcePropType>> = {
  'page-sky': require('../../assets/page/page-sky.png'),
  'page-sun': require('../../assets/page/page-sun.png'),
  'page-trees': require('../../assets/page/page-trees.png'),
  'page-shade': require('../../assets/page/page-shade.png'),
  'page-foreground': require('../../assets/page/page-foreground.png'),
};

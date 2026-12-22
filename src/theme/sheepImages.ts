/**
 * The drawn sheep pictures (D10), exported from `docs/art/ink-and-wash` by
 * `npm run art:sheep`. Metro needs literal `require` paths, so the table is
 * written out; the plain file name also stands for its `@2x` and `@3x` files.
 */
import type { ImageSourcePropType } from 'react-native';

import type { SHEEP_LAYERS } from '../play/sheepArt';
import type { SheepSize } from '../play/sheepPose';
import type { SheepSkinId } from './cosmetics';

export type SheepLayer = (typeof SHEEP_LAYERS)[number];

/** Body, head and closed-eye head (`munch`) of every fleece, in each size. */
export const SHEEP_IMAGES: Readonly<
  Record<SheepSkinId, Readonly<Record<SheepSize, Readonly<Record<SheepLayer, ImageSourcePropType>>>>>
> = {
  'skin-classic': {
    thin: {
      body: require('../../assets/sheep/classic-thin-body.png'),
      head: require('../../assets/sheep/classic-thin-head.png'),
      munch: require('../../assets/sheep/classic-thin-munch.png'),
    },
    half: {
      body: require('../../assets/sheep/classic-half-body.png'),
      head: require('../../assets/sheep/classic-half-head.png'),
      munch: require('../../assets/sheep/classic-half-munch.png'),
    },
    full: {
      body: require('../../assets/sheep/classic-full-body.png'),
      head: require('../../assets/sheep/classic-full-head.png'),
      munch: require('../../assets/sheep/classic-full-munch.png'),
    },
  },
  'skin-black': {
    thin: {
      body: require('../../assets/sheep/black-thin-body.png'),
      head: require('../../assets/sheep/black-thin-head.png'),
      munch: require('../../assets/sheep/black-thin-munch.png'),
    },
    half: {
      body: require('../../assets/sheep/black-half-body.png'),
      head: require('../../assets/sheep/black-half-head.png'),
      munch: require('../../assets/sheep/black-half-munch.png'),
    },
    full: {
      body: require('../../assets/sheep/black-full-body.png'),
      head: require('../../assets/sheep/black-full-head.png'),
      munch: require('../../assets/sheep/black-full-munch.png'),
    },
  },
  'skin-golden': {
    thin: {
      body: require('../../assets/sheep/golden-thin-body.png'),
      head: require('../../assets/sheep/golden-thin-head.png'),
      munch: require('../../assets/sheep/golden-thin-munch.png'),
    },
    half: {
      body: require('../../assets/sheep/golden-half-body.png'),
      head: require('../../assets/sheep/golden-half-head.png'),
      munch: require('../../assets/sheep/golden-half-munch.png'),
    },
    full: {
      body: require('../../assets/sheep/golden-full-body.png'),
      head: require('../../assets/sheep/golden-full-head.png'),
      munch: require('../../assets/sheep/golden-full-munch.png'),
    },
  },
};

/** The shadow on the ground, for each size; the same for every fleece. */
export const SHADOW_IMAGES: Readonly<Record<SheepSize, ImageSourcePropType>> = {
  thin: require('../../assets/sheep/shadow-thin.png'),
  half: require('../../assets/sheep/shadow-half.png'),
  full: require('../../assets/sheep/shadow-full.png'),
};

/** The selection ring. */
export const RING_IMAGE: ImageSourcePropType = require('../../assets/sheep/ring.png');

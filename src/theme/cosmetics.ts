/**
 * Colours for the cosmetics catalogue (D9). Keyed by catalogue id, one table per
 * slot. The starters reproduce today's palette exactly, so a player who never
 * opens the shop sees the same board pixel for pixel (AC7). The paid looks are
 * placeholders until final art; `__tests__/cosmetics.test.ts` keeps every theme
 * readable (AC9: WCAG contrast floor plus a CIE76 colour-distance floor, and every
 * wool at least 1.5:1 against every paddock tile).
 *
 * Rock, mud, flowerbed and trampled colours are not themed: they stay `palette`.
 */
import type { Equipped } from '../economy/catalog';
import { palette } from './palette';

export interface SheepLook {
  wool: string;
  face: string;
}

export interface FenceLook {
  fence: string;
}

/** Tile backgrounds; the `Alt` shades are the checkerboard's darker tiles. */
export interface PaddockLook {
  grass: string;
  grassAlt: string;
  tall: string;
  tallAlt: string;
  soil: string;
  soilAlt: string;
}

export interface Look {
  sheep: SheepLook;
  fence: FenceLook;
  paddock: PaddockLook;
}

export const SHEEP_LOOKS: Readonly<Record<string, SheepLook>> = Object.freeze({
  'skin-classic': Object.freeze({ wool: palette.wool, face: palette.sheepFace }),
  'skin-black': Object.freeze({ wool: '#3b3633', face: '#1d1b1a' }),
  // Pale gold, not the spec's #d9a441, which is only 1.03:1 on Summer grass (plan design note 2).
  'skin-golden': Object.freeze({ wool: '#f2d98a', face: palette.sheepFace }),
});

export const FENCE_LOOKS: Readonly<Record<string, FenceLook>> = Object.freeze({
  'fence-timber': Object.freeze({ fence: palette.fence }),
  'fence-picket': Object.freeze({ fence: '#efe9dc' }),
  'fence-hedge': Object.freeze({ fence: '#2e5d34' }),
});

export const PADDOCK_LOOKS: Readonly<Record<string, PaddockLook>> = Object.freeze({
  'paddock-summer': Object.freeze({
    grass: palette.grass,
    grassAlt: palette.grassAlt,
    tall: palette.tall,
    tallAlt: palette.tallAlt,
    soil: palette.soil,
    soilAlt: palette.soilAlt,
  }),
  'paddock-autumn': Object.freeze({
    grass: '#c9a24a',
    grassAlt: '#bf9944',
    tall: '#9a4a2a',
    tallAlt: '#914527',
    soil: '#a68f6c',
    soilAlt: '#9d8766',
  }),
  'paddock-moonlit': Object.freeze({
    grass: '#5c9e8c',
    grassAlt: '#559583',
    tall: '#2a6466',
    tallAlt: '#275d5f',
    soil: '#56607e',
    soilAlt: '#505978',
  }),
});

const STARTER_SHEEP = 'skin-classic';
const STARTER_FENCE = 'fence-timber';
const STARTER_PADDOCK = 'paddock-summer';

/** Today's look: what a new save (all starters equipped) renders. */
export const STARTER_LOOK: Look = Object.freeze({
  sheep: SHEEP_LOOKS[STARTER_SHEEP],
  fence: FENCE_LOOKS[STARTER_FENCE],
  paddock: PADDOCK_LOOKS[STARTER_PADDOCK],
});

const own = (table: object, id: string) => Object.prototype.hasOwnProperty.call(table, id);

/**
 * The colours for the equipped ids. An id with no look (unknown or of another
 * slot) falls back to that slot's starter. Returns the shared constant objects,
 * never copies, so `memo` and effect dependencies stay stable across renders.
 */
export function resolveLook(equipped: Equipped): Look {
  const sheepId = equipped['sheep-skin'];
  const fenceId = equipped.fence;
  const paddockId = equipped.paddock;
  if (sheepId === STARTER_SHEEP && fenceId === STARTER_FENCE && paddockId === STARTER_PADDOCK) {
    return STARTER_LOOK;
  }
  return {
    sheep: own(SHEEP_LOOKS, sheepId) ? SHEEP_LOOKS[sheepId] : STARTER_LOOK.sheep,
    fence: own(FENCE_LOOKS, fenceId) ? FENCE_LOOKS[fenceId] : STARTER_LOOK.fence,
    paddock: own(PADDOCK_LOOKS, paddockId) ? PADDOCK_LOOKS[paddockId] : STARTER_LOOK.paddock,
  };
}

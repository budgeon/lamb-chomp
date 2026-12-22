/**
 * Colours for the cosmetics catalogue (D9). Keyed by catalogue id, one table per
 * slot. The starter paddock has the `palette` colours. Paddocks are drawn
 * (D10): a paddock's `id` picks its tile pictures in `tileImages.ts`, `paper` shows
 * between them, and `grass`, `tall` and `soil` are their signature colours, used by
 * the Shop's swatch. Sheep are drawn too: a sheep's `id` picks its pictures in
 * `sheepImages.ts`, and `wool` is their signature colour, which the readability
 * rule measures. A fence's `id` picks its pictures in `fenceImages.ts`.
 * `__tests__/readability.test.ts` keeps every theme readable.
 *
 * Rock, mud, flowerbed and trampled drawings are not themed.
 */
import type { Equipped } from '../economy/catalog';
import type { FenceId } from '../play/fenceArt';
import { palette } from './palette';

/** The fleeces that have drawn sheep: the catalogue's sheep ids. */
export type SheepSkinId = 'skin-classic' | 'skin-black' | 'skin-golden';

export interface SheepLook {
  /** Picks the sheep pictures. */
  id: SheepSkinId;
  /** Signature colour of the wool in the drawings. */
  wool: string;
}

export interface FenceLook {
  /** Picks the fence pictures. */
  id: FenceId;
}

/** The paddocks that have drawn tiles: the catalogue's paddock ids. */
export type PaddockId = 'paddock-summer' | 'paddock-autumn' | 'paddock-moonlit';

export interface PaddockLook {
  /** Picks the tile pictures. */
  id: PaddockId;
  /** Signature colours of the grass, tall grass and soil drawings. */
  grass: string;
  tall: string;
  soil: string;
  /** The board behind the tiles: it shows as the grid between them. */
  paper: string;
}

export interface Look {
  sheep: SheepLook;
  fence: FenceLook;
  paddock: PaddockLook;
}

export const SHEEP_LOOKS: Readonly<Record<string, SheepLook>> = Object.freeze({
  'skin-classic': Object.freeze({ id: 'skin-classic', wool: '#fffaf0' }),
  // Darker than the first drawing's #3b3f5c, which was too close to the tall grass
  // of Moonlit Pasture and Autumn Field (#50).
  'skin-black': Object.freeze({ id: 'skin-black', wool: '#363a55' }),
  'skin-golden': Object.freeze({ id: 'skin-golden', wool: '#ffd24a' }),
});

export const FENCE_LOOKS: Readonly<Record<string, FenceLook>> = Object.freeze({
  'fence-timber': Object.freeze({ id: 'fence-timber' }),
  'fence-picket': Object.freeze({ id: 'fence-picket' }),
  'fence-hedge': Object.freeze({ id: 'fence-hedge' }),
});

export const PADDOCK_LOOKS: Readonly<Record<string, PaddockLook>> = Object.freeze({
  'paddock-summer': Object.freeze({
    id: 'paddock-summer',
    grass: palette.grass,
    tall: palette.tall,
    soil: palette.soil,
    paper: palette.paper,
  }),
  'paddock-autumn': Object.freeze({
    id: 'paddock-autumn',
    grass: '#e58f35',
    tall: '#97401d',
    soil: '#8a6274',
    paper: '#f3dcc4',
  }),
  'paddock-moonlit': Object.freeze({
    id: 'paddock-moonlit',
    grass: '#4fae9d',
    tall: '#1b6066',
    soil: '#7f8cc4',
    paper: '#dbe4f5',
  }),
});

const STARTER_SHEEP = 'skin-classic';
const STARTER_FENCE = 'fence-timber';
const STARTER_PADDOCK = 'paddock-summer';

/** The starter look: what a new save (all starters equipped) renders. */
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

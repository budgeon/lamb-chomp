/**
 * Which drawing each board cell shows, and the shape of the exported tile
 * pictures (`assets/tiles`, written by `npm run art:tiles`).
 *
 * The choice depends only on the cell's kind, column and row, so undo, restart
 * and reopening a field always give the same picture. Pure: no images are
 * loaded here, because the export script and the tests use this module too.
 */
import type { CellKind } from './boardView';

/**
 * A tile picture in points: a 76 pt cell plus margins for ink and grass that
 * reach outside it. The canvas is 92 x 99.
 */
export const TILE = { cell: 76, left: 8, right: 8, top: 19, bottom: 4 } as const;
export const TILE_SCALES = [1, 2, 3] as const;

export type GroundKey =
  | 'grass-0'
  | 'grass-1'
  | 'grass-2'
  | 'tall-0'
  | 'tall-1'
  | 'soil-0'
  | 'soil-1'
  | 'soil-2'
  | 'soil-3';
export type PieceKey = 'rock-0' | 'rock-1' | 'mud' | 'flowerbed' | 'trampled-flowerbed';

/** Drawn once per paddock. */
export const GROUND_KEYS: readonly GroundKey[] = [
  'grass-0',
  'grass-1',
  'grass-2',
  'tall-0',
  'tall-1',
  'soil-0',
  'soil-1',
  'soil-2',
  'soil-3',
];

/** Shared by every paddock, transparent around the drawing, laid over `soil-0`. */
export const PIECE_KEYS: readonly PieceKey[] = ['rock-0', 'rock-1', 'mud', 'flowerbed', 'trampled-flowerbed'];

export interface TileArt {
  ground: GroundKey;
  piece: PieceKey | null;
}

/** The drawing for a cell of `kind` at column `c`, row `r` (both from 0). */
export function tileArt(kind: CellKind, c: number, r: number): TileArt {
  switch (kind) {
    case 'grass':
      return { ground: `grass-${((c + 2 * r) % 3) as 0 | 1 | 2}`, piece: null };
    case 'tall grass':
      return { ground: `tall-${(r % 2) as 0 | 1}`, piece: null };
    case 'soil':
      return { ground: `soil-${((3 * c + 5 * r + r * c) % 4) as 0 | 1 | 2 | 3}`, piece: null };
    case 'rock':
      return { ground: 'soil-0', piece: `rock-${((c + r) % 2) as 0 | 1}` };
    case 'mud':
      return { ground: 'soil-0', piece: 'mud' };
    case 'flowerbed':
      return { ground: 'soil-0', piece: 'flowerbed' };
    case 'trampled flowerbed':
      return { ground: 'soil-0', piece: 'trampled-flowerbed' };
  }
}

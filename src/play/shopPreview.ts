/**
 * The Shop's preview paddock (coin-shop plan T5a, AC3, AC8): a small static
 * board drawn with the real `Board`, `Cell` and `Sheep`, and the looks it shows
 * while the player tries one on.
 *
 * Pure: no React, React Native, Expo or storage imports. The preview's testIDs
 * carry their own prefix (`shop-preview-`, `shop-confirm-preview-`), so they
 * never collide with the field screen's `cell-…`, `sheep-…` and `board`.
 */
import { findCosmetic, starterOf } from '../economy/catalog';
import type { Equipped } from '../economy/catalog';
import { ECONOMY } from '../economy/config';
import type { Cosmetic } from '../economy/config';
import type { BoardView, CellKind } from './boardView';
import type { SheepPose } from './sheepPose';

/**
 * The preview paddock, 4 × 3: grass, tall grass, soil, a rock, a mud cell and
 * one sheep on soil (sheep start on soil). Letters as the level format:
 * `.` soil, `g` grass, `G` tall grass, `#` rock, `m` mud, `S` the sheep.
 */
const PREVIEW_ROWS = ['gG.#', 'gSmg', '.gG.'] as const;

const KIND: Readonly<Record<string, CellKind>> = {
  '.': 'soil',
  S: 'soil',
  g: 'grass',
  G: 'tall grass',
  '#': 'rock',
  m: 'mud',
};

/**
 * The preview board. Every testID starts with `prefix`: cells are
 * `<prefix>cell-<x>-<y>`, the sheep is `<prefix>sheep`. The labels follow the
 * field screen's wording; the Shop hides them behind one accessible preview.
 */
export function previewBoard(prefix: string): BoardView {
  const height = PREVIEW_ROWS.length;
  const width = PREVIEW_ROWS[0].length;
  const cells: BoardView['cells'] = [];
  const sheep: BoardView['sheep'] = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const ch = PREVIEW_ROWS[y][x];
      const p = y * width + x;
      const kind = KIND[ch];
      const where = `column ${x + 1}, row ${y + 1}`;
      cells.push({ p, x, y, kind, testID: `${prefix}cell-${x}-${y}`, label: `${kind}, ${where}` });
      if (ch === 'S') {
        sheep.push({
          i: sheep.length,
          p,
          x,
          y,
          testID: `${prefix}sheep`,
          label: `Sheep, ${where}`,
          selectable: false,
          selected: false,
        });
      }
    }
  }
  return { width, height, cells, sheep };
}

/** The preview's sheep is half full and faces left, as on the approved fleece pictures. */
export const PREVIEW_POSES: readonly SheepPose[] = [{ size: 'half', side: 'left' }];

/** Smallest and largest preview cell, in points. */
export const PREVIEW_CELL_MIN = 28;
export const PREVIEW_CELL_MAX = 64;

/**
 * The preview's cell side for a window of `w` × `h` points: about 7% of the
 * window height (46 on an iPhone SE, so the fenced preview is about 150 pt
 * tall; 64 on a Pro Max, about 200 pt), never wider than the window allows.
 */
export function previewCellSize(w: number, h: number): number {
  const byH = Math.floor(h * 0.07);
  const byW = Math.floor((w - 64) / PREVIEW_ROWS[0].length);
  return Math.max(PREVIEW_CELL_MIN, Math.min(PREVIEW_CELL_MAX, byH, byW));
}

/** The cell side on the buy-confirm card, for a preview of `cell` points: 32 on an iPhone SE, 45 on a Pro Max. */
export function confirmCellSize(cell: number): number {
  return Math.max(20, Math.round(cell * 0.7));
}

/** Side of the small drawing in a look's row, in points. The sheep on it is one of this cell size. */
export const SWATCH = 32;

/**
 * The looks the preview shows: the equipped ones, with the tried-on item (if
 * any, and known) in its own slot instead. Try-on never changes `equipped`.
 */
export function shownLooks(
  equipped: Equipped,
  tryOn: string | null,
  catalog: readonly Cosmetic[] = ECONOMY.catalog,
): Equipped {
  const item = tryOn === null ? undefined : findCosmetic(catalog, tryOn);
  return item ? { ...equipped, [item.category]: item.id } : equipped;
}

/** The catalogue names of the shown looks, in slot order sheep, fence, paddock (for `previewLabel`). */
export function shownNames(
  shown: Equipped,
  catalog: readonly Cosmetic[] = ECONOMY.catalog,
): [string, string, string] {
  const name = (slot: keyof Equipped) =>
    (findCosmetic(catalog, shown[slot]) ?? starterOf(catalog, slot)).name;
  return [name('sheep-skin'), name('fence'), name('paddock')];
}

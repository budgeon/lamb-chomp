/// <reference types="jest" />
/**
 * The Shop's preview paddock and try-on looks (coin-shop plan T5a, AC3, AC8).
 */
import { defaultEquipped } from '../../economy/catalog';
import { ECONOMY } from '../../economy/config';
import {
  PREVIEW_CELL_MAX,
  PREVIEW_CELL_MIN,
  PREVIEW_POSES,
  SWATCH,
  confirmCellSize,
  previewBoard,
  previewCellSize,
  shownLooks,
  shownNames,
} from '../shopPreview';

const STARTERS = defaultEquipped(ECONOMY.catalog);

describe('previewBoard (AC8)', () => {
  const board = previewBoard('shop-preview-');

  it('is 4 × 3 with grass, tall grass, soil, a rock, a mud cell and one sheep on soil', () => {
    expect([board.width, board.height]).toEqual([4, 3]);
    expect(board.cells).toHaveLength(12);
    const kinds = new Set(board.cells.map((c) => c.kind));
    for (const k of ['grass', 'tall grass', 'soil', 'rock', 'mud'] as const) expect(kinds.has(k)).toBe(true);
    expect(kinds.has('flowerbed')).toBe(false);
    expect(board.sheep).toHaveLength(1);
    const s = board.sheep[0];
    expect(board.cells[s.p].kind).toBe('soil');
    expect([s.selectable, s.selected]).toEqual([false, false]);
  });

  it('cells are in scan order with matching positions', () => {
    board.cells.forEach((c, p) => {
      expect(c.p).toBe(p);
      expect([c.x, c.y]).toEqual([p % 4, Math.floor(p / 4)]);
    });
  });

  it('every testID carries the prefix, and none is a field screen id', () => {
    const ids = [...board.cells.map((c) => c.testID), ...board.sheep.map((s) => s.testID)];
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) {
      expect(id.startsWith('shop-preview-')).toBe(true);
      expect(id).not.toMatch(/^(cell-|sheep-|board$)/);
    }
    expect(board.sheep[0].testID).toBe('shop-preview-sheep');
    expect(board.cells[5].testID).toBe('shop-preview-cell-1-1');
  });

  it('another prefix gives the confirm panel its own ids', () => {
    const confirm = previewBoard('shop-confirm-preview-');
    expect(confirm.cells.every((c) => c.testID.startsWith('shop-confirm-preview-cell-'))).toBe(true);
    expect(confirm.sheep[0].testID).toBe('shop-confirm-preview-sheep');
  });
});

describe('PREVIEW_POSES (AC1)', () => {
  it('one pose per preview sheep: half full, facing left', () => {
    expect(PREVIEW_POSES).toEqual([{ size: 'half', side: 'left' }]);
    expect(PREVIEW_POSES).toHaveLength(previewBoard('shop-preview-').sheep.length);
  });
});

describe('previewCellSize (AC8)', () => {
  it('about 150 pt of preview on an iPhone SE, about 200 on a Pro Max', () => {
    const se = previewCellSize(375, 667);
    const max = previewCellSize(440, 956);
    expect(3 * se + 12).toBeGreaterThanOrEqual(140);
    expect(3 * se + 12).toBeLessThanOrEqual(160);
    expect(3 * max + 12).toBeGreaterThanOrEqual(190);
    expect(3 * max + 12).toBeLessThanOrEqual(210);
  });

  it('stays within its bounds and the window width', () => {
    for (const [w, h] of [[200, 300], [320, 568], [375, 667], [1024, 1366]] as const) {
      const c = previewCellSize(w, h);
      expect(c).toBeGreaterThanOrEqual(PREVIEW_CELL_MIN);
      expect(c).toBeLessThanOrEqual(PREVIEW_CELL_MAX);
      if (c > PREVIEW_CELL_MIN) expect(4 * c + 12).toBeLessThanOrEqual(w - 32);
    }
  });
});

describe('the drawn screens keep every preview size (art run 4)', () => {
  it.each([
    ['iPhone SE', 375, 667, 46, 32],
    ['Pro Max', 440, 956, 64, 45],
  ])('%s', (_device, w, h, preview, confirm) => {
    expect(previewCellSize(w, h)).toBe(preview);
    expect(confirmCellSize(preview)).toBe(confirm);
  });

  it('the smallest confirm cell is 20 pt, and a swatch is 32 pt', () => {
    expect(confirmCellSize(PREVIEW_CELL_MIN)).toBe(20);
    expect(confirmCellSize(20)).toBe(20);
    expect(SWATCH).toBe(32);
  });
});

describe('shownLooks and shownNames (AC3)', () => {
  it('no try-on shows the equipped looks, the same object', () => {
    expect(shownLooks(STARTERS, null)).toBe(STARTERS);
    expect(shownNames(STARTERS)).toEqual(['Classic Wool', 'Timber Rail', 'Summer Pasture']);
  });

  it('a tried-on look replaces only its own slot and leaves equipped unchanged', () => {
    const before = { ...STARTERS };
    expect(shownLooks(STARTERS, 'skin-black')).toEqual({ ...STARTERS, 'sheep-skin': 'skin-black' });
    expect(shownLooks(STARTERS, 'paddock-moonlit')).toEqual({ ...STARTERS, paddock: 'paddock-moonlit' });
    expect(STARTERS).toEqual(before);
    expect(shownNames(shownLooks(STARTERS, 'skin-black'))).toEqual([
      'Black Sheep',
      'Timber Rail',
      'Summer Pasture',
    ]);
  });

  it('an unknown try-on id shows the equipped looks', () => {
    expect(shownLooks(STARTERS, 'skin-unknown')).toBe(STARTERS);
  });
});

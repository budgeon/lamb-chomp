/// <reference types="jest" />
/**
 * The committed tile pictures in `assets/tiles` (AC5, AC6, AC20). Reads files
 * only: it never starts Python or Chrome, so it also runs in CI.
 */
import { createHash } from 'crypto';
import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';
import { PNG } from 'pngjs';

import manifest from '../../assets/tiles/manifest.json';
import { LEVELS } from '../../src/game';
import { cellSize } from '../../src/play/layout';
import { previewCellSize } from '../../src/play/shopPreview';
import { GROUND_KEYS, PIECE_KEYS, TILE, TILE_SCALES } from '../../src/play/tiles';

const ROOT = join(__dirname, '..', '..');
const TILES = join(ROOT, 'assets', 'tiles');
const PADDOCKS = ['summer', 'autumn', 'moonlit'];
const FIX = 'out of date: run `npm run art:tiles` and commit assets/tiles';

const sha256 = (path: string) => createHash('sha256').update(readFileSync(path)).digest('hex');
const fileName = (name: string, scale: number) => `${name}${scale === 1 ? '' : `@${scale}x`}.png`;

const names = [...PADDOCKS.flatMap((p) => GROUND_KEYS.map((k) => `${p}-${k}`)), ...PIECE_KEYS];
const pictures = names.flatMap((name) => TILE_SCALES.map((scale) => ({ name, scale, file: fileName(name, scale) })));

/** Width and height from the PNG header. */
function pngSize(path: string): { width: number; height: number } {
  const head = readFileSync(path);
  return { width: head.readUInt32BE(16), height: head.readUInt32BE(20) };
}

describe('the pictures match the drawing script (AC20)', () => {
  it('the manifest covers the drawing script and both export scripts, and none has changed since', () => {
    expect(Object.keys(manifest.sources).sort()).toEqual([
      'docs/art/ink-and-wash/export_tiles.py',
      'docs/art/ink-and-wash/ink_gen.py',
      'scripts/export-tiles.ts',
    ]);
    const stale = Object.entries(manifest.sources)
      .filter(([source, hash]) => sha256(join(ROOT, source)) !== hash)
      .map(([source]) => `${source} changed, so the tiles are ${FIX}`);
    expect(stale).toEqual([]);
  });

  it('there are exactly 96 pictures, on disk and in the manifest', () => {
    const expected = pictures.map((p) => p.file).sort();
    expect(expected).toHaveLength(96);
    expect(Object.keys(manifest.files).sort()).toEqual(expected);
    // .DS_Store is macOS litter, ignored by git.
    const onDisk = readdirSync(TILES).filter((f) => f !== 'manifest.json' && f !== '.DS_Store');
    expect(onDisk.sort()).toEqual(expected);
  });

  it('every picture is the one that was exported', () => {
    const wrong = Object.entries(manifest.files)
      .filter(([file, entry]) => {
        const path = join(TILES, file);
        const size = pngSize(path);
        return sha256(path) !== entry.sha256 || size.width !== entry.width || size.height !== entry.height;
      })
      .map(([file]) => `${file} is ${FIX}`);
    expect(wrong).toEqual([]);
  });

  it('was exported with the geometry the app uses', () => {
    expect(manifest.geometry).toEqual(TILE);
  });
});

describe('the pictures are sharp at every size (AC5)', () => {
  it('each picture is 92 x 99 points at its scale, 76 of them the cell', () => {
    expect(TILE.cell).toBe(76);
    for (const { file, scale } of pictures) {
      expect({ file, ...pngSize(join(TILES, file)) }).toEqual({ file, width: 92 * scale, height: 99 * scale });
    }
  });

  // Paddock areas worked out from the screen layout: iPhone SE and iPhone 17 Pro Max.
  it.each([
    ['iPhone SE', 343, 396],
    ['Pro Max', 408, 600],
  ])('%s: no field shows a cell larger than the picture', (_device, w, h) => {
    expect(LEVELS.length).toBeGreaterThanOrEqual(100);
    const enlarged = LEVELS.map((level) => ({
      id: level.id,
      cell: cellSize(w, h, level.rows[0].length, level.rows.length),
    })).filter(({ cell }) => cell > TILE.cell);
    expect(enlarged).toEqual([]);
  });

  it.each([
    ['iPhone SE', 375, 667],
    ['Pro Max', 440, 956],
  ])('%s: neither Shop preview shows a cell larger than the picture', (_device, w, h) => {
    const preview = previewCellSize(w, h);
    const confirm = Math.max(20, Math.round(preview * 0.7)); // as in Shop.tsx
    expect(preview).toBeLessThanOrEqual(TILE.cell);
    expect(confirm).toBeLessThanOrEqual(TILE.cell);
  });
});

describe('tall grass covers at most 20% of the cell above (AC6)', () => {
  const tall = pictures.filter((p) => p.name.includes('-tall-'));

  it('checks two drawings, three paddocks and three scales', () => {
    expect(tall).toHaveLength(18);
  });

  it.each(tall)('$file', ({ file, scale }) => {
    const png = PNG.sync.read(readFileSync(join(TILES, file)));
    let top = 0; // first row with a visible pixel
    const visible = (y: number) => {
      for (let x = 0; x < png.width; x++) if (png.data[(y * png.width + x) * 4 + 3] > 8) return true;
      return false;
    };
    while (top < png.height && !visible(top)) top++;
    expect(top).toBeLessThan(png.height);
    const risePercent = ((TILE.top * scale - top) / (TILE.cell * scale)) * 100;
    expect(risePercent).toBeLessThanOrEqual(20);
  });
});

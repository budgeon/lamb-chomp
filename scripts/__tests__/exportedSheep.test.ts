/// <reference types="jest" />
/**
 * The committed sheep pictures in `assets/sheep` (AC17, AC19). Reads files only:
 * it never starts Python or Chrome, so it also runs in CI.
 */
import { createHash } from 'crypto';
import { readFileSync, readdirSync, statSync } from 'fs';
import { join } from 'path';
import { PNG } from 'pngjs';

import manifest from '../../assets/sheep/manifest.json';
import { LEVELS } from '../../src/game';
import { cellSize } from '../../src/play/layout';
import { HEAD_CENTRE, SHEEP, SHEEP_DRAWINGS } from '../../src/play/sheepArt';
import { previewCellSize } from '../../src/play/shopPreview';
import { TILE_SCALES } from '../../src/play/tiles';
import { checkDrawing } from '../artExport';
import { scaleProblems } from '../tileCapture';
import type { Picture } from '../tileCapture';

const ROOT = join(__dirname, '..', '..');
const PICTURES = join(ROOT, 'assets', 'sheep');
const FIX = 'out of date: run `npm run art:sheep` and commit assets/sheep';
const MAX_BYTES = 1_000_000;

const sha256 = (path: string) => createHash('sha256').update(readFileSync(path)).digest('hex');
const fileName = (name: string, scale: number) => `${name}${scale === 1 ? '' : `@${scale}x`}.png`;
const read = (name: string, scale: number): Picture =>
  PNG.sync.read(readFileSync(join(PICTURES, fileName(name, scale))));
const readAll = (name: string) => ({ 1: read(name, 1), 2: read(name, 2), 3: read(name, 3) });

const pictures = SHEEP_DRAWINGS.flatMap((name) =>
  TILE_SCALES.map((scale) => ({ name, scale, file: fileName(name, scale) })),
);

describe('the pictures match the drawing script (AC17)', () => {
  it('the manifest covers the drawing script and all three export scripts, and none has changed since', () => {
    expect(Object.keys(manifest.sources).sort()).toEqual([
      'docs/art/ink-and-wash/export_sheep.py',
      'docs/art/ink-and-wash/ink_gen.py',
      'scripts/artExport.ts',
      'scripts/export-sheep.ts',
    ]);
    const stale = Object.entries(manifest.sources)
      .filter(([source, hash]) => sha256(join(ROOT, source)) !== hash)
      .map(([source]) => `${source} changed, so the sheep are ${FIX}`);
    expect(stale).toEqual([]);
  });

  it('there are exactly 93 pictures, on disk and in the manifest', () => {
    const expected = pictures.map((p) => p.file).sort();
    expect(new Set(expected).size).toBe(93);
    expect(expected).toHaveLength(93);
    expect(Object.keys(manifest.files).sort()).toEqual(expected);
    // .DS_Store is macOS litter, ignored by git.
    const onDisk = readdirSync(PICTURES).filter((f) => f !== 'manifest.json' && f !== '.DS_Store');
    expect(onDisk.sort()).toEqual(expected);
  });

  it('every picture is the one that was exported, 92 x 86 points at its scale', () => {
    const files: Record<string, { sha256: string; width: number; height: number }> = manifest.files;
    for (const { name, scale, file } of pictures) {
      const { width, height } = read(name, scale);
      expect({ file, width, height }).toEqual({ file, width: 92 * scale, height: 86 * scale });
      expect({ file, width, height }).toEqual({ file, width: files[file].width, height: files[file].height });
    }
    const wrong = pictures
      .filter(({ file }) => sha256(join(PICTURES, file)) !== files[file].sha256)
      .map(({ file }) => `${file} is ${FIX}`);
    expect(wrong).toEqual([]);
  });

  it('was exported with the geometry and head centres the app uses', () => {
    expect(manifest.geometry).toEqual(SHEEP);
    expect(manifest.heads).toEqual(HEAD_CENTRE);
    // A mirrored picture must turn about the middle of the cell.
    expect(SHEEP.left).toBe(SHEEP.right);
  });
});

describe('every picture is complete at every scale (AC17)', () => {
  it('the 1x, 2x and 3x pictures of each drawing show the same thing', () => {
    expect(SHEEP_DRAWINGS).toHaveLength(31);
    expect(SHEEP_DRAWINGS.flatMap((name) => scaleProblems(name, readAll(name), SHEEP))).toEqual([]);
  });

  /** A copy of `p`, transparent from (x, y) for w x h points. */
  function erase(p: Picture, scale: number, x: number, y: number, w: number, h: number): Picture {
    const data = Uint8Array.from(p.data);
    for (let row = y * scale; row < (y + h) * scale; row++) {
      data.fill(0, (row * p.width + x * scale) * 4, (row * p.width + (x + w) * scale) * 4);
    }
    return { width: p.width, height: p.height, data };
  }

  describe.each(TILE_SCALES)('rejects damage at %dx only', (scale) => {
    it.each([
      ['the bottom cut off, as a half-painted screenshot leaves it', 'classic-full-body', 0, 43, 92, 43, /bottom edge/],
      ['a 2 x 2 pt hole in the wool', 'classic-full-body', 56, 24, 2, 2, /differ by/],
    ] as const)('%s', (_what, name, x, y, w, h, message) => {
      const good = readAll(name);
      const bad = { ...good, [scale]: erase(good[scale], scale, x, y, w, h) };
      expect(scaleProblems(name, bad, SHEEP).join('\n')).toMatch(message);
    });
  });
});

describe('nothing is cut off at the edge of its canvas (AC17)', () => {
  it('no picture is blank or has a painted pixel on an edge', () => {
    for (const { name, scale, file } of pictures) {
      expect(() => checkDrawing(read(name, scale), file)).not.toThrow();
    }
  });

  it.each([
    ['left', 0, 40],
    ['top', 40, 0],
    ['right', 91, 40],
    ['bottom', 40, 85],
  ])('rejects a copy painted on the %s edge', (_edge, x, y) => {
    const good = read('classic-full-body', 1);
    const data = Uint8Array.from(good.data);
    data[(y * good.width + x) * 4 + 3] = 1;
    expect(() => checkDrawing({ ...good, data }, 'copy')).toThrow(`reaches the edge of its canvas at ${x},${y}`);
  });
});

describe('the pictures are sharp at every size, and small (AC19)', () => {
  // Paddock areas worked out from the screen layout: iPhone SE and iPhone 17 Pro Max.
  it.each([
    ['iPhone SE', 343, 396],
    ['Pro Max', 408, 600],
  ])('%s: no field shows a sheep larger than the picture', (_device, w, h) => {
    expect(LEVELS.length).toBeGreaterThanOrEqual(100);
    const enlarged = LEVELS.map((level) => ({
      id: level.id,
      cell: cellSize(w, h, level.rows[0].length, level.rows.length),
    })).filter(({ cell }) => cell > SHEEP.cell);
    expect(enlarged).toEqual([]);
  });

  it.each([
    ['iPhone SE', 375, 667],
    ['Pro Max', 440, 956],
  ])('%s: no Shop preview or swatch shows a sheep larger than the picture', (_device, w, h) => {
    const preview = previewCellSize(w, h);
    const confirm = Math.max(20, Math.round(preview * 0.7)); // as in Shop.tsx
    const swatch = 32; // as in Shop.tsx
    expect(Math.max(preview, confirm, swatch)).toBeLessThanOrEqual(SHEEP.cell);
  });

  it('all the pictures together are under 1 MB', () => {
    const total = pictures.reduce((sum, { file }) => sum + statSync(join(PICTURES, file)).size, 0);
    expect(total).toBeLessThan(MAX_BYTES);
  });
});

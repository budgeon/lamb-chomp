/// <reference types="jest" />
/**
 * The committed fence pictures in `assets/fences` (art run 3, AC21). Reads files
 * only: it never starts Python or Chrome, so it also runs in CI.
 */
import { createHash } from 'crypto';
import { readFileSync, readdirSync, statSync } from 'fs';
import { join } from 'path';
import { PNG } from 'pngjs';

import manifest from '../../assets/fences/manifest.json';
import { FENCE_PARTS } from '../../src/play/fenceArt';
import type { FencePart } from '../../src/play/fenceArt';
import type { PartCanvas } from '../../src/play/pictureParts';
import { TILE_SCALES } from '../../src/play/tiles';
import { checkDrawing } from '../artExport';
import { scaleProblems } from '../tileCapture';
import type { Picture } from '../tileCapture';

const ROOT = join(__dirname, '..', '..');
const PICTURES = join(ROOT, 'assets', 'fences');
const FIX = 'out of date: run `npm run art:fences` and commit assets/fences';
/** All three scales together, and one fence held decoded at 3x. */
const MAX_BYTES = 2_000_000;
const MAX_DECODED = 5_000_000;

const NAMES = Object.keys(FENCE_PARTS) as FencePart[];
const canvasOf = (name: FencePart): PartCanvas => FENCE_PARTS[name];
const sha256 = (path: string) => createHash('sha256').update(readFileSync(path)).digest('hex');
const fileName = (name: string, scale: number) => `${name}${scale === 1 ? '' : `@${scale}x`}.png`;
const decoded = new Map<string, Picture>();
function read(name: string, scale: number): Picture {
  const file = fileName(name, scale);
  if (!decoded.has(file)) decoded.set(file, PNG.sync.read(readFileSync(join(PICTURES, file))));
  return decoded.get(file)!;
}
const readAll = (name: string) => ({ 1: read(name, 1), 2: read(name, 2), 3: read(name, 3) });

const pictures = NAMES.flatMap((name) =>
  TILE_SCALES.map((scale) => ({ name, scale, file: fileName(name, scale) })),
);

describe('the pictures match the drawing script', () => {
  it('the manifest covers both drawing scripts and all three export scripts, and none has changed since', () => {
    expect(Object.keys(manifest.sources).sort()).toEqual([
      'docs/art/ink-and-wash/export_fences.py',
      'docs/art/ink-and-wash/fences.py',
      'docs/art/ink-and-wash/ink_gen.py',
      'scripts/artExport.ts',
      'scripts/export-fences.ts',
    ]);
    const stale = Object.entries(manifest.sources)
      .filter(([source, hash]) => sha256(join(ROOT, source)) !== hash)
      .map(([source]) => `${source} changed, so the fences are ${FIX}`);
    expect(stale).toEqual([]);
  });

  it('there are exactly 69 pictures, on disk and in the manifest', () => {
    const expected = pictures.map((p) => p.file).sort();
    expect(new Set(expected).size).toBe(69);
    expect(Object.keys(manifest.files).sort()).toEqual(expected);
    // .DS_Store is macOS litter, ignored by git.
    const onDisk = readdirSync(PICTURES).filter((f) => f !== 'manifest.json' && f !== '.DS_Store');
    expect(onDisk.sort()).toEqual(expected);
  });

  it('every picture is the one that was exported, on the canvas the app uses', () => {
    expect(manifest.canvases).toEqual(FENCE_PARTS);
    const files: Record<string, { sha256: string; width: number; height: number }> = manifest.files;
    for (const { name, scale, file } of pictures) {
      const { width, height } = read(name, scale);
      const canvas = canvasOf(name);
      expect({ file, width, height }).toEqual({ file, width: canvas.width * scale, height: canvas.height * scale });
      expect({ file, width, height }).toEqual({ file, width: files[file].width, height: files[file].height });
    }
    const wrong = pictures
      .filter(({ file }) => sha256(join(PICTURES, file)) !== files[file].sha256)
      .map(({ file }) => `${file} is ${FIX}`);
    expect(wrong).toEqual([]);
  });
});

describe('every picture is complete at every scale', () => {
  it('the 1x, 2x and 3x pictures of each part show the same thing', () => {
    expect(NAMES.flatMap((name) => scaleProblems(name, readAll(name), canvasOf(name)))).toEqual([]);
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
      ['the end cut off, as a half-painted screenshot leaves it', 'timber-rails-front', 510, 0, 70, 20, /right edge/],
      ['a 2 x 2 pt hole in the leaves', 'hedge-row', 300, 14, 2, 2, /differ by/],
      ['a 2 x 2 pt hole in a post', 'picket-post', 8, 16, 2, 2, /differ by/],
    ] as const)('%s', (_what, name, x, y, w, h, message) => {
      const good = readAll(name);
      const bad = { ...good, [scale]: erase(good[scale], scale, x, y, w, h) };
      expect(scaleProblems(name, bad, canvasOf(name)).join('\n')).toMatch(message);
    });
  });
});

describe('nothing is cut off at the edge of its canvas', () => {
  it('no picture is blank, and only the cut ends of the strips reach an edge', () => {
    for (const { name, scale, file } of pictures) {
      expect(() => checkDrawing(read(name, scale), file, canvasOf(name).bleed)).not.toThrow();
    }
    expect(NAMES.filter((name) => canvasOf(name).bleed.length).sort()).toEqual([
      'hedge-row',
      'hedge-side',
      'picket-rails',
      'picket-side-rail',
      'timber-rails-back',
      'timber-rails-front',
      'timber-side',
    ]);
  });
});

describe('the pictures are small', () => {
  it('all the files together are under 2 MB', () => {
    const total = pictures.reduce((sum, { file }) => sum + statSync(join(PICTURES, file)).size, 0);
    expect(total).toBeLessThan(MAX_BYTES);
  });

  it.each(['timber', 'picket', 'hedge'])('the %s takes under 5 MB decoded at 3x', (fence) => {
    const own = NAMES.filter((name) => name.startsWith(`${fence}-`)).map(canvasOf);
    expect(own.length).toBeGreaterThan(0);
    const bytes = own.reduce((sum, { width, height }) => sum + width * 3 * height * 3 * 4, 0);
    expect(bytes).toBeLessThan(MAX_DECODED);
  });
});

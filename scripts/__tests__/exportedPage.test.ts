/// <reference types="jest" />
/**
 * The committed page pictures in `assets/page` (AC21). Reads files only: it
 * never starts Python or Chrome, so it also runs in CI.
 */
import { createHash } from 'crypto';
import { readFileSync, readdirSync, statSync } from 'fs';
import { join } from 'path';
import { PNG } from 'pngjs';

import manifest from '../../assets/page/manifest.json';
import { PAGE_FILLS, PAGE_PARTS } from '../../src/play/pageArt';
import type { PagePart } from '../../src/play/pageArt';
import { TILE_SCALES } from '../../src/play/tiles';
import { checkDrawing } from '../artExport';
import { scaleProblems } from '../tileCapture';
import type { Picture } from '../tileCapture';

const ROOT = join(__dirname, '..', '..');
const PICTURES = join(ROOT, 'assets', 'page');
const FIX = 'out of date: run `npm run art:page` and commit assets/page';
const MAX_BYTES = 800_000;
/** Decoded at 3x, 4 bytes to a pixel. */
const MAX_MEMORY = 10_000_000;

const NAMES = Object.keys(PAGE_PARTS) as PagePart[];
const sha256 = (path: string) => createHash('sha256').update(readFileSync(path)).digest('hex');
const fileName = (name: string, scale: number) => `${name}${scale === 1 ? '' : `@${scale}x`}.png`;
/** Each file decoded once: the wide pictures are slow to read. */
const decoded = new Map<string, Picture>();
function read(name: string, scale: number): Picture {
  const file = fileName(name, scale);
  const picture = decoded.get(file) ?? PNG.sync.read(readFileSync(join(PICTURES, file)));
  decoded.set(file, picture);
  return picture;
}
const readAll = (name: string) => ({ 1: read(name, 1), 2: read(name, 2), 3: read(name, 3) });

const pictures = NAMES.flatMap((name) => TILE_SCALES.map((scale) => ({ name, scale, file: fileName(name, scale) })));

/** A copy of `p`, transparent from (x, y) for w x h points. */
function erase(p: Picture, scale: number, x: number, y: number, w: number, h: number): Picture {
  const data = Uint8Array.from(p.data);
  for (let row = y * scale; row < (y + h) * scale; row++) {
    data.fill(0, (row * p.width + x * scale) * 4, (row * p.width + (x + w) * scale) * 4);
  }
  return { width: p.width, height: p.height, data };
}

describe('the pictures match the drawing script (AC21)', () => {
  it('the manifest covers every file that decides the pictures, and none has changed since', () => {
    expect(Object.keys(manifest.sources).sort()).toEqual([
      'docs/art/ink-and-wash/export_page.py',
      'docs/art/ink-and-wash/ink_gen.py',
      'docs/art/ink-and-wash/page.py',
      'scripts/artExport.ts',
      'scripts/export-page.ts',
    ]);
    const stale = Object.entries(manifest.sources)
      .filter(([source, hash]) => sha256(join(ROOT, source)) !== hash)
      .map(([source]) => `${source} changed, so the page is ${FIX}`);
    expect(stale).toEqual([]);
  });

  it('there are exactly 15 pictures, on disk and in the manifest', () => {
    const expected = pictures.map((p) => p.file).sort();
    expect(expected).toHaveLength(15);
    expect(Object.keys(manifest.files).sort()).toEqual(expected);
    // .DS_Store is macOS litter, ignored by git.
    const onDisk = readdirSync(PICTURES).filter((f) => f !== 'manifest.json' && f !== '.DS_Store');
    expect(onDisk.sort()).toEqual(expected);
  });

  it('every picture is the one that was exported, at its own size', () => {
    const files: Record<string, { sha256: string; width: number; height: number }> = manifest.files;
    for (const { name, scale, file } of pictures) {
      const { width, height } = read(name, scale);
      const size = { file, width: PAGE_PARTS[name].width * scale, height: PAGE_PARTS[name].height * scale };
      expect({ file, width, height }).toEqual(size);
      expect({ file, width: files[file].width, height: files[file].height }).toEqual(size);
    }
    const wrong = pictures
      .filter(({ file }) => sha256(join(PICTURES, file)) !== files[file].sha256)
      .map(({ file }) => `${file} is ${FIX}`);
    expect(wrong).toEqual([]);
  });

  it('was exported with the canvases and flat colours the app uses', () => {
    expect(manifest.canvases).toEqual(PAGE_PARTS);
    expect(manifest.signatures).toEqual({ fills: PAGE_FILLS });
  });
});

describe('every picture is complete at every scale (AC21)', () => {
  it('the 1x, 2x and 3x pictures of each drawing show the same thing', () => {
    expect(NAMES.flatMap((name) => scaleProblems(name, readAll(name), PAGE_PARTS[name]))).toEqual([]);
  });

  describe.each(TILE_SCALES)('rejects damage at %dx only', (scale) => {
    it.each([
      ['the bottom cut off, as a half-painted screenshot leaves it', 'page-foreground', 0, 200, 480, 35, /bottom edge/],
      ['a 2 x 2 pt hole in the sky', 'page-sky', 201, 61, 2, 2, /differ by/],
      ['a 2 x 2 pt hole in the sun', 'page-sun', 25, 25, 2, 2, /differ by/],
    ] as const)('%s', (_what, name, x, y, w, h, message) => {
      const good = readAll(name);
      const bad = { ...good, [scale]: erase(good[scale], scale, x, y, w, h) };
      expect(scaleProblems(name, bad, PAGE_PARTS[name]).join('\n')).toMatch(message);
    });
  });
});

describe('the edges are right (AC21)', () => {
  it('each picture reaches the edges it continues over, and no other', () => {
    for (const { name, scale, file } of pictures) {
      expect(() => checkDrawing(read(name, scale), file, PAGE_PARTS[name].bleed)).not.toThrow();
    }
  });

  it('nothing shows through the sky', () => {
    for (const scale of TILE_SCALES) {
      const { data } = read('page-sky', scale);
      let holes = 0;
      for (let i = 3; i < data.length; i += 4) if (data[i] !== 255) holes++;
      expect({ scale, holes }).toEqual({ scale, holes: 0 });
    }
  });

  it('rejects a sun cut off at the top, and a sky that stops short', () => {
    const sun = read('page-sun', 1);
    const data = Uint8Array.from(sun.data);
    data[26 * 4 + 3] = 1;
    expect(() => checkDrawing({ ...sun, data }, 'copy', PAGE_PARTS['page-sun'].bleed)).toThrow('reaches the edge');
    const sky = erase(read('page-sky', 1), 1, 479, 0, 1, 264);
    expect(() => checkDrawing(sky, 'copy', PAGE_PARTS['page-sky'].bleed)).toThrow('stops short of the right edge');
  });
});

describe('the pictures are small (AC21)', () => {
  it('all the files together are under 0.8 MB', () => {
    const total = pictures.reduce((sum, { file }) => sum + statSync(join(PICTURES, file)).size, 0);
    expect(total).toBeLessThan(MAX_BYTES);
  });

  it('the page takes less than 10 MB of memory at 3x', () => {
    const total = NAMES.reduce((sum, name) => sum + PAGE_PARTS[name].width * PAGE_PARTS[name].height * 9 * 4, 0);
    expect(total).toBeLessThan(MAX_MEMORY);
  });
});

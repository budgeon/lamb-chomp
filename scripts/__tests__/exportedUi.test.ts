/// <reference types="jest" />
/**
 * The committed panels, swashes, stars, icons and lines in `assets/ui` (art run 4:
 * AC13, AC15). Reads files only: it never starts Python or Chrome, so it also runs
 * in CI. `panelJoins.test.ts` checks how the panels fit together.
 */
import { createHash } from 'crypto';
import { readFileSync, readdirSync, statSync } from 'fs';
import { join } from 'path';
import { PNG } from 'pngjs';

import manifest from '../../assets/ui/manifest.json';
import { TILE_SCALES } from '../../src/play/tiles';
import { PANEL_VARIANTS, STAR_SIZES, UI_PARTS } from '../../src/play/uiArt';
import type { UiPart } from '../../src/play/uiArt';
import { contrastOf, deltaEOf, labOf, linear, luminance, luminanceOf, rgb } from '../../src/theme/__testutils__/colour';
import type { Triple } from '../../src/theme/__testutils__/colour';
import { DELTA_E_FLOOR } from '../../src/theme/__testutils__/readability';
import { palette } from '../../src/theme/palette';
import { checkDrawing } from '../artExport';
import { scaleProblems } from '../tileCapture';
import type { Picture } from '../tileCapture';

const ROOT = join(__dirname, '..', '..');
const PICTURES = join(ROOT, 'assets', 'ui');
const FIX = 'out of date: run `npm run art:ui` and commit assets/ui';
const MAX_BYTES = 1_000_000;
/** Decoded at 3x, 4 bytes to a pixel. */
const MAX_MEMORY = 30_000_000;

const NAMES = Object.keys(UI_PARTS) as UiPart[];
const sha256 = (data: Buffer) => createHash('sha256').update(data).digest('hex');
const fileName = (name: string, scale: number) => `${name}${scale === 1 ? '' : `@${scale}x`}.png`;
/** Each file decoded once. */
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

/** The sources whose content no longer has the recorded hash. */
const stale = (contentOf: (source: string) => Buffer) =>
  Object.entries(manifest.sources)
    .filter(([source, hash]) => sha256(contentOf(source)) !== hash)
    .map(([source]) => `${source} changed, so the pictures are ${FIX}`);
const onDisk = (source: string) => readFileSync(join(ROOT, source));

describe('the pictures match the drawing script (AC15)', () => {
  it('the manifest covers every file that decides the pictures, and none has changed since', () => {
    expect(Object.keys(manifest.sources).sort()).toEqual([
      'docs/art/ink-and-wash/export_ui.py',
      'docs/art/ink-and-wash/ink_gen.py',
      'docs/art/ink-and-wash/page.py',
      'docs/art/ink-and-wash/ui.py',
      'scripts/artExport.ts',
      'scripts/export-ui.ts',
    ]);
    expect(stale(onDisk)).toEqual([]);
  });

  it('one changed byte in a source is reported', () => {
    const edited = (source: string) => {
      const data = Buffer.from(onDisk(source));
      if (source.endsWith('/ui.py')) data[100] ^= 1;
      return data;
    };
    expect(stale(edited)).toEqual([`docs/art/ink-and-wash/ui.py changed, so the pictures are ${FIX}`]);
  });

  it('there are exactly 207 pictures, on disk and in the manifest', () => {
    const expected = pictures.map((p) => p.file).sort();
    expect(expected).toHaveLength(207);
    expect(Object.keys(manifest.files).sort()).toEqual(expected);
    // .DS_Store is macOS litter, ignored by git.
    const found = readdirSync(PICTURES).filter((f) => f !== 'manifest.json' && f !== '.DS_Store');
    expect(found.sort()).toEqual(expected);
  });

  it('every picture is the one that was exported, at its own size', () => {
    const files: Record<string, { sha256: string; width: number; height: number }> = manifest.files;
    for (const { name, scale, file } of pictures) {
      const { width, height } = read(name, scale);
      const size = { file, width: UI_PARTS[name].width * scale, height: UI_PARTS[name].height * scale };
      expect({ file, width, height }).toEqual(size);
      expect({ file, width: files[file].width, height: files[file].height }).toEqual(size);
    }
    const wrong = pictures
      .filter(({ file }) => sha256(readFileSync(join(PICTURES, file))) !== files[file].sha256)
      .map(({ file }) => `${file} is ${FIX}`);
    expect(wrong).toEqual([]);
  });

  it('was exported with the canvases and panels the app uses', () => {
    expect(manifest.canvases).toEqual(UI_PARTS);
    expect(Object.keys(manifest.signatures.panels).sort()).toEqual([...PANEL_VARIANTS].sort());
  });
});

describe('every picture is complete at every scale (AC15)', () => {
  it('the 1x, 2x and 3x pictures of each drawing show the same thing', () => {
    expect(NAMES.flatMap((name) => scaleProblems(name, readAll(name), UI_PARTS[name]))).toEqual([]);
  });

  describe.each(TILE_SCALES)('rejects damage at %dx only', (scale) => {
    it.each([
      ['the bottom cut off, as a half-painted screenshot leaves it', 'card-tl', 0, 190, 283, 37, /bottom edge/],
      ['a 2 x 2 pt hole in a panel', 'cream-tl', 101, 17, 2, 2, /differ by/],
      ['a 2 x 2 pt hole in a star', 'star-on-14', 7, 7, 2, 2, /differ by/],
    ] as const)('%s', (_what, name, x, y, w, h, message) => {
      const good = readAll(name);
      const bad = { ...good, [scale]: erase(good[scale], scale, x, y, w, h) };
      expect(scaleProblems(name, bad, UI_PARTS[name]).join('\n')).toMatch(message);
    });
  });
});

describe('the edges are right (AC15)', () => {
  it('each picture reaches the edges it is cut at, and no other', () => {
    for (const { name, scale, file } of pictures) {
      expect(() => checkDrawing(read(name, scale), file, UI_PARTS[name].bleed)).not.toThrow();
    }
  });

  it('rejects a star cut off at the top, and an arm that stops short', () => {
    const star = read('star-on-14', 1);
    const data = Uint8Array.from(star.data);
    data[8 * 4 + 3] = 1;
    expect(() => checkDrawing({ ...star, data }, 'copy', [])).toThrow('reaches the edge');
    const arm = erase(read('cream-tl', 1), 1, 258, 0, 1, 35);
    expect(() => checkDrawing(arm, 'copy', UI_PARTS['cream-tl'].bleed)).toThrow('stops short of the right edge');
  });
});

describe('filled and empty stars (AC13)', () => {
  const pixel = ({ data }: Picture, i: number): Triple => [linear(data[i]), linear(data[i + 1]), linear(data[i + 2])];
  /** ΔE of the two stars at their middle, which holds no ink. */
  function middleDeltaE(a: Picture, b: Picture): number {
    const middle = (Math.floor(a.height / 2) * a.width + Math.floor(a.width / 2)) * 4;
    return deltaEOf(labOf(pixel(a, middle)), labOf(pixel(b, middle)));
  }
  /** Opaque pixels close to the ink colour, as a share of all the star's pixels. */
  function inkShare(p: Picture): number {
    const dark = luminance(palette.pageInk);
    let [ink, all] = [0, 0];
    for (let i = 0; i < p.data.length; i += 4) {
      if (p.data[i + 3] < 128) continue;
      all++;
      if (contrastOf(luminanceOf(pixel(p, i)), dark) < 2) ink++;
    }
    return ink / all;
  }

  it.each(STAR_SIZES)('at %d pt they differ enough, and both have an ink outline', (size) => {
    for (const scale of TILE_SCALES) {
      const [on, off] = [read(`star-on-${size}`, scale), read(`star-off-${size}`, scale)];
      expect(middleDeltaE(on, off)).toBeGreaterThanOrEqual(DELTA_E_FLOOR);
      for (const star of [on, off]) expect(inkShare(star)).toBeGreaterThan(0.1);
    }
  });

  it('a filled star used as the empty one is caught', () => {
    expect(middleDeltaE(read('star-on-14', 2), read('star-on-14', 2))).toBeLessThan(DELTA_E_FLOOR);
  });

  it('the filling of each star is the colour it was drawn with', () => {
    const fill = (name: UiPart) => {
      const p = read(name, 3);
      const i = (Math.floor(p.height / 2) * p.width + Math.floor(p.width / 2)) * 4;
      return [p.data[i], p.data[i + 1], p.data[i + 2]];
    };
    expect(fill('star-on-32')).toEqual([...rgb('#ffcf33')]);
    expect(fill('star-off-32')).toEqual([...rgb('#fff8e6')]);
  });
});

describe('the pictures are small (AC15)', () => {
  it('all the files together are under 1 MB', () => {
    const total = pictures.reduce((sum, { file }) => sum + statSync(join(PICTURES, file)).size, 0);
    expect(total).toBeLessThan(MAX_BYTES);
  });

  it('all of them together take less than 30 MB of memory at 3x', () => {
    const total = NAMES.reduce((sum, name) => sum + UI_PARTS[name].width * UI_PARTS[name].height * 9 * 4, 0);
    expect(total).toBeLessThan(MAX_MEMORY);
  });
});

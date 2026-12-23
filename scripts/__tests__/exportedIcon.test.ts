/// <reference types="jest" />
/**
 * The committed icons and splash picture in `assets/icon` (icon run: AC2, AC5, AC6,
 * AC14). Reads files only: it never starts Python or Chrome, so it also runs in CI.
 * `iconLegibility.test.ts` checks that the icon can be recognised when small.
 */
import { createHash } from 'crypto';
import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';
import { PNG } from 'pngjs';
import { crc32 } from 'zlib';

import manifest from '../../assets/icon/manifest.json';
import { deltaEOf, lab, labOf, linear } from '../../src/theme/__testutils__/colour';
import { checkDrawing } from '../artExport';
import { ICON_CANVASES, ICON_FILES, opaquePng } from '../iconArt';
import type { IconPart } from '../iconArt';
import { PAINTED } from '../tileCapture';
import type { Picture } from '../tileCapture';

const ROOT = join(__dirname, '..', '..');
const PICTURES = join(ROOT, 'assets', 'icon');
const FIX = 'out of date: run `npm run art:icon` and commit assets/icon';
/** PNG colour types. */
const RGB = 2;
const RGBA = 6;
/** ΔE under which a pixel counts as one of the drawing's colours. */
const SAME = 10;

const SIZES: Record<IconPart, number> = {
  icon: 1024,
  'icon-dark': 1024,
  'icon-tinted': 1024,
  'android-background': 432,
  'android-foreground': 432,
  'android-monochrome': 432,
  splash: 840,
  favicon: 96,
};
const NAMES = Object.keys(SIZES) as IconPart[];
const OPAQUE: IconPart[] = ['icon', 'icon-dark', 'icon-tinted', 'android-background'];

const sha256 = (data: Buffer) => createHash('sha256').update(data).digest('hex');
const bytes = (name: string) => readFileSync(join(PICTURES, `${name}.png`));
/** Each file decoded once: the iOS icons are slow to read. */
const decoded = new Map<string, Picture>();
function read(name: string): Picture {
  const picture = decoded.get(name) ?? PNG.sync.read(bytes(name));
  decoded.set(name, picture);
  return picture;
}

/** The colour type and the chunks of a PNG file, in order. */
function structure(file: Buffer): { colourType: number; chunks: { type: string; body: Buffer; crc: number }[] } {
  const chunks = [];
  for (let at = 8; at < file.length; ) {
    const length = file.readUInt32BE(at);
    const body = file.subarray(at + 8, at + 8 + length);
    chunks.push({ type: file.toString('latin1', at + 4, at + 8), body, crc: file.readUInt32BE(at + 8 + length) });
    at += 12 + length;
  }
  return { colourType: chunks[0].body[9], chunks };
}

/** The indexes of the solid pixels within `SAME` of a colour. */
function pixelsLike(p: Picture, hex: string): number[] {
  const wanted = lab(hex);
  const found: number[] = [];
  for (let i = 0; i < p.width * p.height; i++) {
    if (p.data[i * 4 + 3] !== 255) continue;
    const colour = labOf([linear(p.data[i * 4]), linear(p.data[i * 4 + 1]), linear(p.data[i * 4 + 2])]);
    if (deltaEOf(colour, wanted) <= SAME) found.push(i);
  }
  return found;
}

describe('the pictures match the drawing script (AC14)', () => {
  it('the manifest covers every file that decides the pictures, and none has changed since', () => {
    expect(Object.keys(manifest.sources).sort()).toEqual([
      'docs/art/ink-and-wash/export_icon.py',
      'docs/art/ink-and-wash/icon.py',
      'docs/art/ink-and-wash/ink_gen.py',
      'scripts/artExport.ts',
      'scripts/export-icon.ts',
      'scripts/iconArt.ts',
    ]);
    const stale = Object.entries(manifest.sources)
      .filter(([source, hash]) => sha256(readFileSync(join(ROOT, source))) !== hash)
      .map(([source]) => `${source} changed, so the icons are ${FIX}`);
    expect(stale).toEqual([]);
  });

  it('there are exactly 8 pictures, on disk and in the manifest', () => {
    const expected = NAMES.map((name) => `${name}.png`).sort();
    expect(expected).toHaveLength(8);
    expect(Object.keys(manifest.files).sort()).toEqual(expected);
    // .DS_Store is macOS litter, ignored by git.
    const onDisk = readdirSync(PICTURES).filter((f) => f !== 'manifest.json' && f !== '.DS_Store');
    expect(onDisk.sort()).toEqual(expected);
  });

  it('every picture is the one that was exported, at its own size', () => {
    const files: Record<string, { sha256: string; width: number; height: number }> = manifest.files;
    for (const name of NAMES) {
      const size = { name, width: SIZES[name], height: SIZES[name] };
      expect({ name, width: read(name).width, height: read(name).height }).toEqual(size);
      expect({ name, width: files[`${name}.png`].width, height: files[`${name}.png`].height }).toEqual(size);
      expect({ name, width: ICON_CANVASES[name].width * ICON_FILES[name].scale, height: ICON_CANVASES[name].height * ICON_FILES[name].scale }).toEqual(size);
    }
    const wrong = NAMES.filter((name) => sha256(bytes(name)) !== files[`${name}.png`].sha256).map((name) => `${name}.png is ${FIX}`);
    expect(wrong).toEqual([]);
  });

  it('was exported on the canvases of iconArt.ts, and none is blank or cut off', () => {
    expect(manifest.canvases).toEqual(ICON_CANVASES);
    for (const name of NAMES) expect(() => checkDrawing(read(name), name, ICON_CANVASES[name].bleed)).not.toThrow();
  });
});

describe('the pictures without see-through pixels have no alpha channel (AC2)', () => {
  it.each(OPAQUE)('%s.png is plain RGB, marked sRGB and nothing else', (name) => {
    const { colourType, chunks } = structure(bytes(name));
    expect(colourType).toBe(RGB);
    const types = chunks.map((chunk) => chunk.type);
    expect(types.slice(0, 2)).toEqual(['IHDR', 'sRGB']);
    expect(types.filter((type) => ['sRGB', 'iCCP', 'cICP', 'gAMA', 'cHRM', 'tRNS'].includes(type))).toEqual(['sRGB']);
    const { body, crc } = chunks[1];
    expect([...body]).toEqual([0]);
    expect(crc).toBe(crc32(Buffer.concat([Buffer.from('sRGB'), body])));
  });

  it('the other pictures keep theirs', () => {
    const others = NAMES.filter((name) => !OPAQUE.includes(name));
    expect(others.map((name) => structure(bytes(name)).colourType)).toEqual(others.map(() => RGBA));
  });

  it('writing without alpha keeps every colour, and refuses a see-through pixel', () => {
    const picture = { width: 2, height: 1, data: Uint8Array.from([255, 210, 63, 255, 28, 35, 51, 255]) };
    expect([...PNG.sync.read(opaquePng(picture, 'copy.png')).data]).toEqual([...picture.data]);
    picture.data[7] = 254;
    expect(() => opaquePng(picture, 'copy.png')).toThrow('copy.png is see-through at 1,0');
  });

  it('the tinted icon is grey all over, and black in the corners', () => {
    const { width, data } = read('icon-tinted');
    let coloured = 0;
    for (let i = 0; i < data.length; i += 4) if (data[i] !== data[i + 1] || data[i] !== data[i + 2]) coloured++;
    expect(coloured).toBe(0);
    expect([0, width - 1].map((i) => data[i * 4])).toEqual([0, 0]);
  });
});

describe('the Android icon (AC5)', () => {
  it('the face and ears lie inside the circle every launcher shows: 66 of 108 dp', () => {
    const picture = read('android-foreground');
    const middle = picture.width / 2;
    const radius = (picture.width * 66) / 108 / 2;
    for (const colour of [manifest.signatures.face, manifest.signatures.ear]) {
      const found = pixelsLike(picture, colour);
      expect(found.length).toBeGreaterThan(500);
      const farthest = Math.max(
        ...found.map((i) => Math.hypot((i % picture.width) + 0.5 - middle, Math.floor(i / picture.width) + 0.5 - middle)),
      );
      expect(farthest).toBeLessThanOrEqual(radius);
    }
  });

  it('the one-colour picture is a line drawing: solid ink, a faint face, clear wool and background', () => {
    const { data } = read('android-monochrome');
    const foreground = read('android-foreground');
    const average = (list: number[]) => list.reduce((sum, a) => sum + a, 0) / list.length;
    const solidity = (hex: string) => average(pixelsLike(foreground, hex).map((i) => data[i * 4 + 3]));
    expect(solidity(manifest.signatures.ink)).toBeGreaterThan(230);
    expect(solidity(manifest.signatures.wool)).toBeLessThan(25);
    expect(solidity(manifest.signatures.face)).toBeGreaterThan(50);
    expect(solidity(manifest.signatures.face)).toBeLessThan(125);
    let [paintedAround, coloured] = [0, 0];
    for (let i = 0; i < data.length; i += 4) {
      if (foreground.data[i + 3] === 0 && data[i + 3] > PAINTED) paintedAround++;
      if (data[i + 3] !== 0 && Math.min(data[i], data[i + 1], data[i + 2]) !== 255) coloured++;
    }
    expect({ paintedAround, coloured }).toEqual({ paintedAround: 0, coloured: 0 });
  });
});

describe('the splash picture (AC6)', () => {
  it('is square, with 3 px to a point', () => {
    const { width, height } = read('splash');
    expect(width).toBe(height);
    expect(width).toBeGreaterThanOrEqual(ICON_CANVASES.splash.width * 3);
  });

  it('has nothing painted on its edge', () => {
    const { width, data } = read('splash');
    let painted = 0;
    for (let i = 0; i < width; i++) {
      for (const at of [i, (width - 1) * width + i, i * width, i * width + width - 1]) if (data[at * 4 + 3] !== 0) painted++;
    }
    expect(painted).toBe(0);
  });
});

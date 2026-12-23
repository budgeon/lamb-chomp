/**
 * Exports the app icon, the Android and web icons and the splash picture from the
 * drawing script to `assets/icon`.
 *
 *   npm run art:icon
 *
 * Runs `docs/art/ink-and-wash/export_icon.py` and photographs its 8 drawings with
 * headless Chrome (`scripts/artExport.ts`), on the canvases of `scripts/iconArt.ts`.
 * All three scales are made and checked against each other in a temporary folder;
 * one file per drawing is kept, because `app.json` takes one picture for each use.
 * The iOS icons and the Android background are written without an alpha channel.
 *
 * It then puts the exported files together into three pictures to look at, in
 * `docs/art/ink-and-wash`:
 * - `icon-sizes.png`: 60, 40, 29 and 20 pt, first at 2x and then at 3x, with iOS's
 *   rounded corners, on a light and a dark wallpaper.
 * - `splash-se.png`, `splash-max.png`: the splash on an iPhone SE at 2x and a Pro
 *   Max at 3x.
 *
 * Needs Python 3 and Google Chrome (`CHROME_PATH` overrides the macOS path), so
 * it runs on a developer's Mac only. CI and Jest never run it: they compare the
 * committed files with the manifest (`scripts/__tests__/exportedIcon.test.ts`).
 */
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { PNG } from 'pngjs';
import { PAGE_FILLS } from '../src/play/pageArt';
import { linear, rgb } from '../src/theme/__testutils__/colour';
import { exportArt } from './artExport';
import { ICON_CANVASES, ICON_FILES, fromLinear, insideCorners, opaquePng, shrink } from './iconArt';
import type { IconPart } from './iconArt';
import type { Picture } from './tileCapture';

const ROOT = resolve(__dirname, '..');
const OUT = join(ROOT, 'assets', 'icon');
const DOCS = join(ROOT, 'docs', 'art', 'ink-and-wash');
const PARTS = Object.keys(ICON_FILES) as IconPart[];

function exportPictures(): void {
  const tmp = mkdtempSync(join(tmpdir(), 'lamb-chomp-icon-'));
  try {
    exportArt({
      command: 'npm run art:icon',
      python: 'docs/art/ink-and-wash/export_icon.py',
      sources: [
        'docs/art/ink-and-wash/icon.py',
        'docs/art/ink-and-wash/ink_gen.py',
        'scripts/artExport.ts',
        'scripts/export-icon.ts',
        'scripts/iconArt.ts',
      ],
      canvases: ICON_CANVASES,
      namesFrom: 'scripts/iconArt.ts',
      out: relative(ROOT, tmp),
    });
    const kept = PARTS.map((name) => {
      const { scale, opaque } = ICON_FILES[name];
      const file = `${name}.png`;
      const data = readFileSync(join(tmp, scale === 1 ? file : `${name}@${scale}x.png`));
      return { file, data: opaque ? opaquePng(PNG.sync.read(data), file) : data };
    });
    const manifest = JSON.parse(readFileSync(join(tmp, 'manifest.json'), 'utf8')) as Record<string, unknown>;
    manifest.files = Object.fromEntries(
      kept
        .sort((a, b) => (a.file < b.file ? -1 : 1))
        .map(({ file, data }) => {
          const { width, height } = PNG.sync.read(data);
          return [file, { sha256: createHash('sha256').update(data).digest('hex'), width, height }];
        }),
    );
    mkdirSync(OUT, { recursive: true });
    for (const { file, data } of kept) writeFileSync(join(OUT, file), data);
    writeFileSync(join(OUT, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
    console.log(`Kept ${kept.length} of them in assets/icon.`);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

const exported = (name: IconPart): Picture => PNG.sync.read(readFileSync(join(OUT, `${name}.png`)));

/** Paints a `width` x `height` rectangle of one colour. */
function fill(sheet: PNG, colour: string, left: number, top: number, width: number, height: number): void {
  const [r, g, b] = rgb(colour);
  for (let y = top; y < top + height; y++) {
    for (let x = left; x < left + width; x++) sheet.data.set([r, g, b, 255], (y * sheet.width + x) * 4);
  }
}

/** Lays a picture over an opaque sheet. `cover` is how much of each pixel shows, 0..1. */
function lay(sheet: PNG, p: Picture, left: number, top: number, cover: (x: number, y: number) => number = () => 1): void {
  for (let y = 0; y < p.height; y++) {
    for (let x = 0; x < p.width; x++) {
      const from = (y * p.width + x) * 4;
      const to = ((top + y) * sheet.width + left + x) * 4;
      const alpha = (p.data[from + 3] / 255) * cover(x, y);
      for (let c = 0; c < 3; c++) {
        sheet.data[to + c] = fromLinear(linear(p.data[from + c]) * alpha + linear(sheet.data[to + c]) * (1 - alpha));
      }
    }
  }
}

/** How much of a pixel lies inside iOS's rounded corners, from 8 x 8 points in it. */
function cornerCover(x: number, y: number, size: number): number {
  let inside = 0;
  for (let j = 0; j < 8; j++) {
    for (let i = 0; i < 8; i++) if (insideCorners((x + (i + 0.5) / 8) / size, (y + (j + 0.5) / 8) / size)) inside++;
  }
  return inside / 64;
}

function drawIconSizes(): void {
  const icon = exported('icon');
  const gap = 40;
  const rows = [2, 3].map((scale) => [60, 40, 29, 20].map((points) => points * scale));
  const width = gap + rows[1].reduce((sum, size) => sum + size + gap, 0);
  const height = gap + rows.reduce((sum, row) => sum + row[0] + gap, 0);
  const sheet = new PNG({ width, height: height * 2 });
  ['#f0ece1', '#111722'].forEach((wallpaper, i) => {
    fill(sheet, wallpaper, 0, i * height, width, height);
    let bottom = i * height;
    for (const row of rows) {
      bottom += gap + row[0];
      row.reduce((left, size) => {
        lay(sheet, shrink(icon, size), left, bottom - size, (x, y) => cornerCover(x, y, size));
        return left + size + gap;
      }, gap);
    }
  });
  writeFileSync(join(DOCS, 'icon-sizes.png'), PNG.sync.write(sheet));
}

/** The splash as a phone shows it: centred on the window, `width` x `height` points. */
function drawSplash(file: string, width: number, height: number, scale: number): void {
  const sheet = new PNG({ width: width * scale, height: height * scale });
  fill(sheet, PAGE_FILLS.skyTop, 0, 0, sheet.width, sheet.height);
  const splash = shrink(exported('splash'), ICON_CANVASES.splash.width * scale);
  lay(sheet, splash, Math.round((sheet.width - splash.width) / 2), Math.round((sheet.height - splash.height) / 2));
  writeFileSync(join(DOCS, file), PNG.sync.write(sheet));
}

exportPictures();
drawIconSizes();
drawSplash('splash-se.png', 375, 667, 2);
drawSplash('splash-max.png', 440, 956, 3);

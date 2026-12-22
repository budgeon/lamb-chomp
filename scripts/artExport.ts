/**
 * Turns the drawings of `docs/art/ink-and-wash` into PNGs with a manifest.
 * Shared by `scripts/export-tiles.ts` and `scripts/export-sheep.ts`.
 *
 * Runs a Python script that prints the drawings, lays them on one sheet, takes
 * headless Chrome screenshots of it at each scale until two in a row are
 * identical, cuts the sheet into PNGs and writes them with `manifest.json`.
 * Nothing is written unless every drawing passes the checks below and matches
 * itself across the three scales (`scripts/tileCapture.ts`).
 *
 * The exact pixels depend on where a drawing sits on the sheet, so changing the
 * sheet layout or the Chrome flags changes every picture a little.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { PNG } from 'pngjs';
import { TILE_SCALES } from '../src/play/tiles';
import { captureUntilStable, scaleProblems } from './tileCapture';
import type { Geometry, Picture } from './tileCapture';

const ROOT = resolve(__dirname, '..');
const TIME_LIMIT_MS = 60_000;
const SHEET_COLS = 8;

export interface ArtExport {
  /** The command that runs this export, for the manifest. */
  command: string;
  /** The script that prints `{ drawings, ... }`. Everything but `drawings` goes into the manifest. */
  python: string;
  /** Every other file that decides what the pictures look like. Paths from the repository root. */
  sources: string[];
  /** One picture in points. */
  geometry: Geometry;
  /** The drawings the app expects, and the file that says so. */
  names: readonly string[];
  namesFrom: string;
  /** The output folder, from the repository root. */
  out: string;
}

interface Drawings {
  drawings: Record<string, string>;
  [manifestEntry: string]: unknown;
}

interface Canvas {
  geometry: Geometry;
  width: number;
  height: number;
}

const sha256 = (data: Buffer) => createHash('sha256').update(data).digest('hex');

function chromePath(): string {
  const path = process.env.CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  if (!existsSync(path)) throw new Error(`Google Chrome not found at ${path}. Install it or set CHROME_PATH.`);
  return path;
}

function draw({ python, names, namesFrom }: ArtExport): Drawings {
  // -B: no __pycache__ beside the drawing script.
  const json = execFileSync('python3', ['-B', join(ROOT, python)], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    timeout: TIME_LIMIT_MS,
  });
  const art = JSON.parse(json) as Drawings;
  const expected = [...names].sort();
  const got = Object.keys(art.drawings).sort();
  if (got.join() !== expected.join()) {
    throw new Error(`Drawings differ from ${namesFrom}.\n  expected ${expected.join()}\n  got      ${got.join()}`);
  }
  return art;
}

/** Every drawing at a whole-pixel place on a transparent page; its own canvas clips it. */
function sheetHtml(names: string[], drawings: Record<string, string>, { geometry, width, height }: Canvas): string {
  const unit = 100 / geometry.cell; // the script draws a cell as 100 units
  const viewBox = [-geometry.left * unit, -geometry.top * unit, width * unit, height * unit].join(' ');
  const svgs = names.map((name, i) => {
    const left = (i % SHEET_COLS) * width;
    const top = Math.floor(i / SHEET_COLS) * height;
    return `<svg style="left:${left}px;top:${top}px" width="${width}" height="${height}" viewBox="${viewBox}">${drawings[name]}</svg>`;
  });
  return `<!doctype html><meta charset="utf-8"><style>html,body{margin:0;background:transparent}svg{position:absolute;overflow:hidden}</style>${svgs.join('')}`;
}

/** `width` and `height` are the sheet's, in points. */
function screenshot(chrome: string, dir: string, page: string, width: number, height: number, scale: number): Buffer {
  const shot = join(dir, `sheet-${scale}.png`);
  rmSync(shot, { force: true }); // or a launch that wrote nothing would look like a repeat
  execFileSync(
    chrome,
    [
      '--headless',
      '--disable-gpu',
      '--hide-scrollbars',
      '--no-first-run',
      '--force-color-profile=srgb',
      '--default-background-color=00000000',
      // Asks Chrome to finish painting before it draws. A precaution only: the checks in
      // tileCapture.ts are what keep a half-painted sheet out.
      '--run-all-compositor-stages-before-draw',
      `--force-device-scale-factor=${scale}`,
      `--window-size=${width},${height}`,
      `--user-data-dir=${join(dir, 'profile')}`,
      `--screenshot=${shot}`,
      pathToFileURL(page).href,
    ],
    { stdio: 'ignore', timeout: TIME_LIMIT_MS, killSignal: 'SIGKILL' },
  );
  if (!existsSync(shot)) throw new Error(`Chrome wrote no screenshot at ${scale}x.`);
  return readFileSync(shot);
}

function readSheet(data: Buffer, width: number, height: number, scale: number): PNG {
  const sheet = PNG.sync.read(data);
  const [w, h] = [width * scale, height * scale];
  if (sheet.width !== w || sheet.height !== h) {
    throw new Error(`Sheet at ${scale}x is ${sheet.width} x ${sheet.height}, expected ${w} x ${h}.`);
  }
  return sheet;
}

/** Stops on a blank drawing, or one that reaches the canvas edge and would be cut off. */
export function checkDrawing(png: Picture, file: string): void {
  let painted = false;
  for (let y = 0; y < png.height; y++) {
    for (let x = 0; x < png.width; x++) {
      if (png.data[(y * png.width + x) * 4 + 3] === 0) continue;
      painted = true;
      if (x === 0 || y === 0 || x === png.width - 1 || y === png.height - 1) {
        throw new Error(`${file} reaches the edge of its canvas at ${x},${y} and would be cut off.`);
      }
    }
  }
  if (!painted) throw new Error(`${file} is blank.`);
}

export function exportArt(job: ArtExport): void {
  const { geometry } = job;
  const canvas: Canvas = {
    geometry,
    width: geometry.left + geometry.cell + geometry.right,
    height: geometry.top + geometry.cell + geometry.bottom,
  };
  const chrome = chromePath();
  const version = execFileSync(chrome, ['--version'], { encoding: 'utf8', timeout: TIME_LIMIT_MS });
  const { drawings, ...manifestEntries } = draw(job);
  const names = Object.keys(drawings).sort();
  const sheetWidth = SHEET_COLS * canvas.width;
  const sheetHeight = Math.ceil(names.length / SHEET_COLS) * canvas.height;
  const files = new Map<string, { data: Buffer; width: number; height: number }>();
  const pictures = Object.fromEntries(names.map((name) => [name, {} as Record<1 | 2 | 3, PNG>]));

  const dir = mkdtempSync(join(tmpdir(), 'lamb-chomp-art-'));
  try {
    const page = join(dir, 'sheet.html');
    writeFileSync(page, sheetHtml(names, drawings, canvas));
    for (const scale of TILE_SCALES) {
      const shot = captureUntilStable(
        () => screenshot(chrome, dir, page, sheetWidth, sheetHeight, scale),
        `Sheet at ${scale}x`,
      );
      const sheet = readSheet(shot, sheetWidth, sheetHeight, scale);
      const [width, height] = [canvas.width * scale, canvas.height * scale];
      names.forEach((name, i) => {
        const file = `${name}${scale === 1 ? '' : `@${scale}x`}.png`;
        const png = new PNG({ width, height });
        PNG.bitblt(sheet, png, (i % SHEET_COLS) * width, Math.floor(i / SHEET_COLS) * height, width, height, 0, 0);
        checkDrawing(png, file);
        pictures[name][scale] = png;
        files.set(file, { data: PNG.sync.write(png), width, height });
      });
    }
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }

  const problems = names.flatMap((name) => scaleProblems(name, pictures[name], geometry));
  if (problems.length) {
    throw new Error(`Incomplete pictures, nothing written. Run the command again.\n  ${problems.join('\n  ')}`);
  }

  const manifest = {
    command: job.command,
    chrome: version.replace(/[^\d.]/g, ''),
    geometry,
    sources: Object.fromEntries([...job.sources, job.python].sort().map((s) => [s, sha256(readFileSync(join(ROOT, s)))])),
    ...manifestEntries,
    files: Object.fromEntries(
      [...files.keys()].sort().map((file) => {
        const { data, width, height } = files.get(file)!;
        return [file, { sha256: sha256(data), width, height }];
      }),
    ),
  };
  const out = join(ROOT, job.out);
  mkdirSync(out, { recursive: true });
  for (const [file, { data }] of files) writeFileSync(join(out, file), data);
  writeFileSync(join(out, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  const bytes = [...files.values()].reduce((sum, f) => sum + f.data.length, 0);
  console.log(`Wrote ${files.size} PNGs (${(bytes / 1e6).toFixed(2)} MB) and manifest.json to ${job.out}.`);
}

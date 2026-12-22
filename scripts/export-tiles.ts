/**
 * Exports the board tiles from the drawing script to `assets/tiles`.
 *
 *   npm run art:tiles
 *
 * Runs `docs/art/ink-and-wash/export_tiles.py`, lays its 32 drawings on one
 * sheet, takes headless Chrome screenshots of it at each scale until two in a
 * row are identical, cuts the sheet into PNGs and writes them with
 * `manifest.json`. Nothing is written unless every drawing passes the checks
 * below and matches itself across the three scales (`scripts/tileCapture.ts`).
 *
 * Needs Python 3 and Google Chrome (`CHROME_PATH` overrides the macOS path), so
 * it runs on a developer's Mac only. CI and Jest never run it: they compare the
 * committed files with the manifest (`scripts/__tests__/exportedTiles.test.ts`).
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { PNG } from 'pngjs';
import { GROUND_KEYS, PIECE_KEYS, TILE, TILE_SCALES } from '../src/play/tiles';
import { captureUntilStable, scaleProblems } from './tileCapture';

const ROOT = resolve(__dirname, '..');
const OUT = join(ROOT, 'assets/tiles');
const EXPORT_PY = 'docs/art/ink-and-wash/export_tiles.py';
const SOURCES = ['docs/art/ink-and-wash/ink_gen.py', EXPORT_PY, 'scripts/export-tiles.ts'];
const PADDOCKS = ['summer', 'autumn', 'moonlit'];
const TIME_LIMIT_MS = 60_000;

const WIDTH = TILE.left + TILE.cell + TILE.right;
const HEIGHT = TILE.top + TILE.cell + TILE.bottom;
const SHEET_COLS = 8;

interface Drawings {
  drawings: Record<string, string>;
  signatures: Record<string, Record<string, string | string[]>>;
}

const sha256 = (data: Buffer) => createHash('sha256').update(data).digest('hex');

function chromePath(): string {
  const path = process.env.CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  if (!existsSync(path)) throw new Error(`Google Chrome not found at ${path}. Install it or set CHROME_PATH.`);
  return path;
}

function draw(): Drawings {
  // -B: no __pycache__ beside the drawing script.
  const json = execFileSync('python3', ['-B', join(ROOT, EXPORT_PY)], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    timeout: TIME_LIMIT_MS,
  });
  const art = JSON.parse(json) as Drawings;
  const expected = [...PADDOCKS.flatMap((p) => GROUND_KEYS.map((k) => `${p}-${k}`)), ...PIECE_KEYS].sort();
  const got = Object.keys(art.drawings).sort();
  if (got.join() !== expected.join()) {
    throw new Error(`Drawings differ from src/play/tiles.ts.\n  expected ${expected.join()}\n  got      ${got.join()}`);
  }
  return art;
}

/** Every drawing at a whole-pixel place on a transparent page; its own canvas clips it. */
function sheetHtml(names: string[], drawings: Record<string, string>): string {
  const unit = 100 / TILE.cell; // the script draws a cell as 100 units
  const viewBox = [-TILE.left * unit, -TILE.top * unit, WIDTH * unit, HEIGHT * unit].join(' ');
  const svgs = names.map((name, i) => {
    const left = (i % SHEET_COLS) * WIDTH;
    const top = Math.floor(i / SHEET_COLS) * HEIGHT;
    return `<svg style="left:${left}px;top:${top}px" width="${WIDTH}" height="${HEIGHT}" viewBox="${viewBox}">${drawings[name]}</svg>`;
  });
  return `<!doctype html><meta charset="utf-8"><style>html,body{margin:0;background:transparent}svg{position:absolute;overflow:hidden}</style>${svgs.join('')}`;
}

function screenshot(chrome: string, dir: string, page: string, rows: number, scale: number): Buffer {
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
      `--window-size=${SHEET_COLS * WIDTH},${rows * HEIGHT}`,
      `--user-data-dir=${join(dir, 'profile')}`,
      `--screenshot=${shot}`,
      pathToFileURL(page).href,
    ],
    { stdio: 'ignore', timeout: TIME_LIMIT_MS, killSignal: 'SIGKILL' },
  );
  if (!existsSync(shot)) throw new Error(`Chrome wrote no screenshot at ${scale}x.`);
  return readFileSync(shot);
}

function readSheet(data: Buffer, rows: number, scale: number): PNG {
  const sheet = PNG.sync.read(data);
  const [w, h] = [SHEET_COLS * WIDTH * scale, rows * HEIGHT * scale];
  if (sheet.width !== w || sheet.height !== h) {
    throw new Error(`Sheet at ${scale}x is ${sheet.width} x ${sheet.height}, expected ${w} x ${h}.`);
  }
  return sheet;
}

/** Stops on a blank drawing, or one that reaches the canvas edge and would be cut off. */
function checkDrawing(png: PNG, file: string): void {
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

function main(): void {
  const chrome = chromePath();
  const version = execFileSync(chrome, ['--version'], { encoding: 'utf8', timeout: TIME_LIMIT_MS });
  const { drawings, signatures } = draw();
  const names = Object.keys(drawings).sort();
  const rows = Math.ceil(names.length / SHEET_COLS);
  const files = new Map<string, { data: Buffer; width: number; height: number }>();
  const pictures = Object.fromEntries(names.map((name) => [name, {} as Record<1 | 2 | 3, PNG>]));

  const dir = mkdtempSync(join(tmpdir(), 'lamb-chomp-tiles-'));
  try {
    const page = join(dir, 'sheet.html');
    writeFileSync(page, sheetHtml(names, drawings));
    for (const scale of TILE_SCALES) {
      const shot = captureUntilStable(() => screenshot(chrome, dir, page, rows, scale), `Sheet at ${scale}x`);
      const sheet = readSheet(shot, rows, scale);
      const [width, height] = [WIDTH * scale, HEIGHT * scale];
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

  const problems = names.flatMap((name) => scaleProblems(name, pictures[name]));
  if (problems.length) {
    throw new Error(`Incomplete tiles, nothing written. Run the command again.\n  ${problems.join('\n  ')}`);
  }

  const manifest = {
    command: 'npm run art:tiles',
    chrome: version.replace(/[^\d.]/g, ''),
    geometry: TILE,
    sources: Object.fromEntries(SOURCES.map((s) => [s, sha256(readFileSync(join(ROOT, s)))])),
    signatures,
    files: Object.fromEntries(
      [...files.keys()].sort().map((file) => {
        const { data, width, height } = files.get(file)!;
        return [file, { sha256: sha256(data), width, height }];
      }),
    ),
  };
  mkdirSync(OUT, { recursive: true });
  for (const [file, { data }] of files) writeFileSync(join(OUT, file), data);
  writeFileSync(join(OUT, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  const bytes = [...files.values()].reduce((sum, f) => sum + f.data.length, 0);
  console.log(`Wrote ${files.size} PNGs (${(bytes / 1e6).toFixed(2)} MB) and manifest.json to assets/tiles.`);
}

main();

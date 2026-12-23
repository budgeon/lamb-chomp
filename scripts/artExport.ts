/**
 * Turns the drawings of `docs/art/ink-and-wash` into PNGs with a manifest.
 * Shared by every `scripts/export-*.ts`.
 *
 * Tiles and sheep give one `geometry` for all their drawings, which are drawn in
 * 100ths of a cell. Fences and the page give `canvases` instead: every drawing
 * has its own size, is drawn in points, and may run off the edges it lists.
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
import type { Edge, PartCanvas } from '../src/play/pictureParts';
import { TILE_SCALES } from '../src/play/tiles';
import { PAINTED, captureUntilStable, scaleProblems, sizeOf } from './tileCapture';
import type { Geometry, Picture, Size } from './tileCapture';

const ROOT = resolve(__dirname, '..');
const TIME_LIMIT_MS = 60_000;
const SHEET_COLS = 8;
/** Width in points of a sheet of drawings that each have their own canvas. */
export const SHEET_WIDTH = 1200;

interface Job {
  /** The command that runs this export, for the manifest. */
  command: string;
  /** The script that prints `{ drawings, ... }`. Everything but `drawings` goes into the manifest. */
  python: string;
  /** Every other file that decides what the pictures look like. Paths from the repository root. */
  sources: string[];
  /** The file that names the drawings the app expects. */
  namesFrom: string;
  /** The output folder, from the repository root. */
  out: string;
}

/** Every drawing has the same canvas: one cell and its margins. */
interface CellJob extends Job {
  /** One picture in points. */
  geometry: Geometry;
  /** The drawings the app expects. */
  names: readonly string[];
  canvases?: undefined;
}

/** Every drawing has its own canvas. */
interface CanvasJob extends Job {
  /** The drawings the app expects, by name. */
  canvases: Readonly<Record<string, PartCanvas>>;
  /** Only with a measured reason: see `scaleProblems`. */
  blockTolerance?: number;
}

export type ArtExport = CellJob | CanvasJob;

interface Drawings {
  drawings: Record<string, string>;
  [manifestEntry: string]: unknown;
}

/** Where a drawing lies on the sheet, in points. */
export interface Spot extends Size {
  name: string;
  left: number;
  top: number;
}

interface Sheet extends Size {
  spots: Spot[];
}

const sha256 = (data: Buffer) => createHash('sha256').update(data).digest('hex');

function chromePath(): string {
  const path = process.env.CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  if (!existsSync(path)) throw new Error(`Google Chrome not found at ${path}. Install it or set CHROME_PATH.`);
  return path;
}

function draw({ python, namesFrom }: Job, names: readonly string[]): Drawings {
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

/** Drawings of one size, `SHEET_COLS` to a row. */
function placeCells(names: readonly string[], { width, height }: Size): Sheet {
  return {
    width: SHEET_COLS * width,
    height: Math.ceil(names.length / SHEET_COLS) * height,
    spots: names.map((name, i) => ({
      name,
      left: (i % SHEET_COLS) * width,
      top: Math.floor(i / SHEET_COLS) * height,
      width,
      height,
    })),
  };
}

/** Drawings of different sizes, left to right in the order given, in rows of at most `SHEET_WIDTH`. */
export function placeCanvases(names: readonly string[], canvases: Readonly<Record<string, Size>>): Sheet {
  const spots: Spot[] = [];
  let [left, top, rowHeight] = [0, 0, 0];
  for (const name of names) {
    const { width, height } = canvases[name];
    if (![width, height].every((side) => Number.isInteger(side) && side > 0) || width > SHEET_WIDTH) {
      throw new Error(`${name} is ${width} x ${height} pt. Use whole points, at most ${SHEET_WIDTH} wide.`);
    }
    if (left + width > SHEET_WIDTH) {
      left = 0;
      top += rowHeight;
      rowHeight = 0;
    }
    spots.push({ name, left, top, width, height });
    left += width;
    rowHeight = Math.max(rowHeight, height);
  }
  return { width: SHEET_WIDTH, height: top + rowHeight, spots };
}

/** The part of the drawing's own coordinates that its canvas shows. */
function viewBox(job: ArtExport, { name, width, height }: Spot): string {
  if (job.canvases) return [job.canvases[name].x, job.canvases[name].y, width, height].join(' ');
  const { geometry } = job;
  const unit = 100 / geometry.cell; // the script draws a cell as 100 units
  return [-geometry.left * unit, -geometry.top * unit, width * unit, height * unit].join(' ');
}

/** Every drawing at a whole-pixel place on a transparent page; its own canvas clips it. */
function sheetHtml(job: ArtExport, spots: Spot[], drawings: Record<string, string>): string {
  const svgs = spots.map((spot) => {
    const { name, left, top, width, height } = spot;
    return `<svg style="left:${left}px;top:${top}px" width="${width}" height="${height}" viewBox="${viewBox(job, spot)}">${drawings[name]}</svg>`;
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

/** Cuts one drawing out of the sheet. */
export function cutOut(sheet: PNG, spot: Spot, scale: number): PNG {
  const [width, height] = [spot.width * scale, spot.height * scale];
  const png = new PNG({ width, height });
  PNG.bitblt(sheet, png, spot.left * scale, spot.top * scale, width, height, 0, 0);
  return png;
}

/**
 * Stops on a blank drawing, or one that reaches the canvas edge and would be cut
 * off. A drawing may reach the edges in `bleed`, and must: a strip that stops
 * short of its end would leave a gap.
 */
export function checkDrawing(png: Picture, file: string, bleed: readonly Edge[] = []): void {
  let painted = false;
  const reached = new Set<Edge>();
  for (let y = 0; y < png.height; y++) {
    for (let x = 0; x < png.width; x++) {
      const alpha = png.data[(y * png.width + x) * 4 + 3];
      if (alpha === 0) continue;
      painted = true;
      if (x !== 0 && y !== 0 && x !== png.width - 1 && y !== png.height - 1) continue;
      const edges: Edge[] = [];
      if (x === 0) edges.push('left');
      if (y === 0) edges.push('top');
      if (x === png.width - 1) edges.push('right');
      if (y === png.height - 1) edges.push('bottom');
      if (edges.some((edge) => !bleed.includes(edge))) {
        throw new Error(`${file} reaches the edge of its canvas at ${x},${y} and would be cut off.`);
      }
      if (alpha > PAINTED) edges.forEach((edge) => reached.add(edge));
    }
  }
  if (!painted) throw new Error(`${file} is blank.`);
  const short = bleed.filter((edge) => !reached.has(edge));
  if (short.length) throw new Error(`${file} stops short of the ${short.join(' and ')} edge of its canvas.`);
}

export function exportArt(job: ArtExport): void {
  const chrome = chromePath();
  const version = execFileSync(chrome, ['--version'], { encoding: 'utf8', timeout: TIME_LIMIT_MS });
  const { drawings, ...manifestEntries } = draw(job, job.canvases ? Object.keys(job.canvases) : job.names);
  const names = Object.keys(drawings).sort();
  const sheet = job.canvases ? placeCanvases(names, job.canvases) : placeCells(names, sizeOf(job.geometry));
  const files = new Map<string, { data: Buffer; width: number; height: number }>();
  const pictures = Object.fromEntries(names.map((name) => [name, {} as Record<1 | 2 | 3, PNG>]));

  const dir = mkdtempSync(join(tmpdir(), 'lamb-chomp-art-'));
  try {
    const page = join(dir, 'sheet.html');
    writeFileSync(page, sheetHtml(job, sheet.spots, drawings));
    for (const scale of TILE_SCALES) {
      const shot = captureUntilStable(
        () => screenshot(chrome, dir, page, sheet.width, sheet.height, scale),
        `Sheet at ${scale}x`,
      );
      const image = readSheet(shot, sheet.width, sheet.height, scale);
      for (const spot of sheet.spots) {
        const file = `${spot.name}${scale === 1 ? '' : `@${scale}x`}.png`;
        const png = cutOut(image, spot, scale);
        checkDrawing(png, file, job.canvases?.[spot.name].bleed);
        pictures[spot.name][scale] = png;
        files.set(file, { data: PNG.sync.write(png), width: png.width, height: png.height });
      }
    }
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }

  const problems = names.flatMap((name) =>
    job.canvases
      ? scaleProblems(name, pictures[name], job.canvases[name], job.blockTolerance)
      : scaleProblems(name, pictures[name], job.geometry),
  );
  if (problems.length) {
    throw new Error(`Incomplete pictures, nothing written. Run the command again.\n  ${problems.join('\n  ')}`);
  }

  const manifest = {
    command: job.command,
    chrome: version.replace(/[^\d.]/g, ''),
    ...(job.canvases ? { canvases: job.canvases } : { geometry: job.geometry }),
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

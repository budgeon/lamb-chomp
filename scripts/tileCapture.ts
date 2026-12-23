/**
 * Checks that an export of pictures is complete. Used by
 * `scripts/artExport.ts` before it writes anything, and by Jest on the committed
 * files.
 *
 * Why: Chrome paints a page in blocks (about 510 px) and on a busy Mac can take
 * the screenshot before every block is painted. The missing blocks are
 * transparent, so the sheet has the right size but drawings are cut off.
 */
import { TILE } from '../src/play/tiles';

/** Decoded RGBA picture (the part of a pngjs `PNG` used here). */
export interface Picture {
  width: number;
  height: number;
  data: Uint8Array;
}

/** A picture in points: one cell plus the margins drawn around it. */
export interface Geometry {
  readonly cell: number;
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

/** The size of one picture in points. */
export interface Size {
  readonly width: number;
  readonly height: number;
}

export function sizeOf(geometry: Geometry): Size {
  return {
    width: geometry.left + geometry.cell + geometry.right,
    height: geometry.top + geometry.cell + geometry.bottom,
  };
}

export const MAX_CAPTURES = 6;

/** Captures until two captures in a row are byte-identical, or throws after `MAX_CAPTURES`. */
export function captureUntilStable(capture: () => Buffer, what: string): Buffer {
  let last = capture();
  for (let n = 2; n <= MAX_CAPTURES; n++) {
    const next = capture();
    if (next.equals(last)) return next;
    console.warn(`${what}: capture ${n} differs from the one before it, capturing again.`);
    last = next;
  }
  throw new Error(`${what}: no two captures in a row were the same in ${MAX_CAPTURES} tries. Try again when the Mac is less busy.`);
}

/** Alpha (0..255) above which a pixel counts as painted, as in the tall grass test. */
export const PAINTED = 8;
/** One 1x pixel. The complete export differs by at most 0.67 pt between scales. */
export const BOUNDS_TOLERANCE = 1;
/**
 * Side of the squares whose average colours are compared, in points, and the
 * largest difference allowed (0..255). Edge smoothing makes complete pictures
 * differ by up to 36.4 (tiles) and 47.9 (sheep). A transparent hole of 2 x 2 pt
 * covers at least a quarter of one square wherever it falls, which is 64 in a
 * solid area.
 */
const BLOCK = 2;
export const BLOCK_TOLERANCE = 60;

/** Squares in one row of a picture. */
const blockCols = (p: Picture, scale: number) => Math.ceil(p.width / scale / BLOCK);

/** Edges of the painted area, in points. */
function paintedBounds(p: Picture, scale: number): Record<'left' | 'top' | 'right' | 'bottom', number> {
  let [left, top, right, bottom] = [p.width, p.height, 0, 0];
  for (let y = 0; y < p.height; y++) {
    for (let x = 0; x < p.width; x++) {
      if (p.data[(y * p.width + x) * 4 + 3] <= PAINTED) continue;
      left = Math.min(left, x);
      right = Math.max(right, x + 1);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y + 1);
    }
  }
  return { left: left / scale, top: top / scale, right: right / scale, bottom: bottom / scale };
}

/** Average colour (times alpha) and alpha of every square, four numbers each. */
function blocks(p: Picture, scale: number): Float64Array {
  const cols = blockCols(p, scale);
  const rows = Math.ceil(p.height / scale / BLOCK);
  const sums = new Float64Array(cols * rows * 4);
  const counts = new Float64Array(cols * rows);
  const side = BLOCK * scale;
  for (let y = 0; y < p.height; y++) {
    for (let x = 0; x < p.width; x++) {
      const i = (y * p.width + x) * 4;
      const b = Math.floor(y / side) * cols + Math.floor(x / side);
      const alpha = p.data[i + 3];
      counts[b]++;
      for (let c = 0; c < 3; c++) sums[b * 4 + c] += (p.data[i + c] * alpha) / 255;
      sums[b * 4 + 3] += alpha;
    }
  }
  return sums.map((sum, i) => sum / counts[i >> 2]);
}

/**
 * Compares the 1x and 3x pictures of one drawing with its 2x picture. They show
 * the same thing, so a part missing at one scale shows up as a difference.
 * Returns what is wrong, or an empty list.
 *
 * Only an export whose complete pictures were measured above `BLOCK_TOLERANCE`
 * may pass its own `blockTolerance`; a 2 x 2 pt hole must still be found.
 */
export function scaleProblems(
  name: string,
  pictures: Record<1 | 2 | 3, Picture>,
  shape: Geometry | Size = TILE,
  blockTolerance: number = BLOCK_TOLERANCE,
): string[] {
  const problems: string[] = [];
  const { width, height } = 'cell' in shape ? sizeOf(shape) : shape;
  const wrongSize = ([1, 2, 3] as const).filter(
    (s) => pictures[s].width !== width * s || pictures[s].height !== height * s,
  );
  if (wrongSize.length) return wrongSize.map((s) => `${name} has the wrong size at ${s}x`);

  const bounds2 = paintedBounds(pictures[2], 2);
  const blocks2 = blocks(pictures[2], 2);
  for (const scale of [1, 3] as const) {
    const bounds = paintedBounds(pictures[scale], scale);
    for (const edge of ['left', 'top', 'right', 'bottom'] as const) {
      if (Math.abs(bounds[edge] - bounds2[edge]) > BOUNDS_TOLERANCE) {
        problems.push(
          `${name}: ${edge} edge is at ${bounds[edge].toFixed(1)} pt at ${scale}x but ${bounds2[edge].toFixed(1)} pt at 2x`,
        );
      }
    }
    const other = blocks(pictures[scale], scale);
    let worst = 0;
    for (let i = 1; i < other.length; i++) {
      if (Math.abs(other[i] - blocks2[i]) > Math.abs(other[worst] - blocks2[worst])) worst = i;
    }
    const difference = Math.abs(other[worst] - blocks2[worst]);
    if (difference > blockTolerance) {
      const b = worst >> 2;
      const cols = blockCols(pictures[2], 2);
      const at = `${(b % cols) * BLOCK},${Math.floor(b / cols) * BLOCK}`;
      problems.push(`${name}: ${scale}x and 2x differ by ${difference.toFixed(0)} of 255 at ${at} pt`);
    }
  }
  return problems;
}

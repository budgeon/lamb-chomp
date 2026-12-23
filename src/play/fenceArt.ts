/**
 * The drawn fences: the canvas of every exported part (`assets/fences`, written
 * by `npm run art:fences`), and where the parts go round a grid of any size.
 *
 * The fence has a fixed size in points. It never scales with the cell: long parts
 * are cut to length, repeats are shown whole and centred, and posts are placed.
 * Every cut lies under a corner post or bush.
 *
 * All coordinates are in points from the top-left corner of the grid, which is
 * `w` x `h`. Pure: no images are loaded here, because the export script and the
 * tests use this module too.
 */
import type { PartCanvas, Placed } from './pictureParts';

export const FENCE_IDS = ['fence-timber', 'fence-picket', 'fence-hedge'] as const;
/** The fences that are drawn: the catalogue's fence ids. */
export type FenceId = (typeof FENCE_IDS)[number];

/** Longest strip. The longest side to cover is 7 cells of 76 pt plus 24 pt. */
const LONG = 580;

const canvas = (x: number, y: number, width: number, height: number, bleed: PartCanvas['bleed'] = []): PartCanvas => ({
  x,
  y,
  width,
  height,
  bleed,
});

/**
 * Along a strip, 0 is its start. What 0 means across it, and for a post or
 * corner, is said in `docs/art/ink-and-wash/fences.py`.
 */
export const FENCE_PARTS = {
  'timber-rails-back': canvas(0, -22, LONG, 20, ['left', 'right']),
  'timber-rails-front': canvas(0, 2, LONG, 20, ['left', 'right']),
  'timber-side': canvas(-8, -6, 16, LONG, ['bottom']),
  'timber-post-0': canvas(-12, -28, 24, 32),
  'timber-post-1': canvas(-12, -28, 24, 32),
  'timber-post-2': canvas(-12, -28, 24, 32),
  'picket-rails': canvas(0, -18, LONG, 18, ['left', 'right']),
  'picket-row': canvas(-2, -24, LONG, 27),
  'picket-row-tufts': canvas(-2, -8, LONG, 12),
  'picket-side-rail': canvas(-5, -4, 10, LONG, ['bottom']),
  'picket-side-0': canvas(-7, -21, 14, 24),
  'picket-side-1': canvas(-7, -21, 14, 24),
  'picket-side-2': canvas(-7, -21, 14, 24),
  'picket-side-tuft': canvas(-7, -9, 14, 12),
  'picket-post': canvas(-10, -29, 20, 32),
  'hedge-row': canvas(0, -15, LONG, 30, ['left', 'right']),
  'hedge-row-blooms': canvas(-2, -13, LONG, 24),
  'hedge-side': canvas(-12, 0, 24, LONG, ['top', 'bottom']),
  'hedge-side-blooms': canvas(-10, -2, 20, LONG),
  'hedge-corner-tl': canvas(-25, -28, 30, 32),
  'hedge-corner-tr': canvas(-5, -28, 30, 32),
  'hedge-corner-bl': canvas(-25, -4, 30, 32),
  'hedge-corner-br': canvas(-5, -4, 30, 32),
} as const satisfies Record<string, PartCanvas>;

export type FencePart = keyof typeof FENCE_PARTS;

/** How far fence ink may reach outside the grid. `cellSize()` does not use this. */
export const FENCE_REACH = { side: 23, end: 26 } as const;

/**
 * The strip of grass under the fence: a plain view, `side` pt wider than the grid
 * at the left and right, `top` above it and `bottom` below it. The colours match
 * the manifest's `signatures`.
 */
export const FENCE_VERGE = {
  side: 17,
  top: 9,
  bottom: 22,
  radius: 6,
  borderWidth: 2,
  fill: '#5d9b43',
  edge: '#3d793d',
} as const;

/** The posts stand this far outside the grid, on all fences. */
const OUT = 12;
/** Repeats, in points: one picket, a tuft for every four pickets, one flower or berry group. */
const PICKET = 10.8;
const PICKET_TUFT = 4 * PICKET;
const ROW_BLOOM = 32;
const SIDE_BLOOM = 21;

type Part = Placed<FencePart>;
type Axis = 'x' | 'y';

/** A whole picture with its 0,0 at `x`, `y`. */
function stamp(part: FencePart, x: number, y: number): Part {
  const c = FENCE_PARTS[part];
  return { part, left: x + c.x, top: y + c.y, width: c.width, height: c.height, dx: 0, dy: 0 };
}

/** The piece `from`..`to` (measured along the strip) of a picture with its 0,0 at `x`, `y`. */
function piece(part: FencePart, axis: Axis, x: number, y: number, from: number, to: number): Part {
  const c = FENCE_PARTS[part];
  return axis === 'x'
    ? { ...stamp(part, x, y), left: x + from, width: to - from, dx: c.x - from }
    : { ...stamp(part, x, y), top: y + from, height: to - from, dy: c.y - from };
}

/** As many whole repeats as fit in `room`. The small number allows for rounding in the division. */
const wholeRepeats = (room: number, pitch: number) => Math.floor(room / pitch + 1e-9);

/**
 * The parts of a fence, in paint order. `back` (the far row and the sides) goes
 * behind the paper; `front` goes over the paper's rim, behind the tiles.
 * Everything lies on whole pixels at `scale`.
 */
export function fenceLayout(
  id: FenceId,
  w: number,
  h: number,
  scale: number,
): { back: Part[]; front: Part[] } {
  const px = (points: number) => Math.round(points * scale) / scale;
  const [left, right] = [-OUT, w + OUT];

  /** `n` even gaps between `a` and `b`: n + 1 places. */
  const spread = (a: number, b: number, n: number) => Array.from({ length: n + 1 }, (_, i) => px(a + ((b - a) * i) / n));
  /** `n` whole repeats, centred on `middle`. */
  const repeats = (part: FencePart, axis: Axis, middle: number, across: number, pitch: number, n: number): Part => {
    const length = px(n * pitch);
    const start = px(middle - length / 2);
    return axis === 'x'
      ? piece(part, axis, start, across, 0, length)
      : piece(part, axis, across, start, 0, length);
  };

  switch (id) {
    case 'fence-timber': {
      const post = (i: number, x: number, y: number) => stamp(`timber-post-${(i % 3) as 0 | 1 | 2}`, x, y);
      const xs = spread(left, right, Math.max(2, Math.round((w + 2 * OUT) / 52)));
      const ys = spread(-1, h + 22, Math.max(2, Math.round((h + 22) / 62))).slice(1, -1);
      return {
        // The sides end behind the corner post and the front row's lower rail.
        back: [
          piece('timber-rails-back', 'x', left, 0, 0, w + 2 * OUT),
          ...[left, right].map((x) => piece('timber-side', 'y', x, 0, FENCE_PARTS['timber-side'].y, h + 17)),
          ...xs.map((x, i) => post(i, x, -1)),
          ...[left, right].flatMap((x, side) => ys.map((y, i) => post(i + side, x, y))),
        ],
        front: [
          piece('timber-rails-front', 'x', left, h, 0, w + 2 * OUT),
          ...xs.map((x, i) => post(i + 1, x, h + 23)),
        ],
      };
    }
    case 'fence-picket': {
      const n = wholeRepeats(w + OUT, PICKET);
      const row = (foot: number): Part[] => {
        const pickets = repeats('picket-row', 'x', w / 2, foot, PICKET, n);
        // One tuft after pickets 1, 5, 9 and so on, lined up with the pickets.
        const tufts = px(Math.ceil((n - 1) / 4) * PICKET_TUFT);
        return [
          piece('picket-rails', 'x', left, foot, 0, w + 2 * OUT),
          pickets,
          piece('picket-row-tufts', 'x', pickets.left, foot, 0, tufts),
        ];
      };
      // The sides are seen along their length. The corner posts stand at both ends of `ys`.
      const ys = spread(-1, h + 22, Math.max(2, Math.round((h + 22) / 16))).slice(1, -1);
      const side = (x: number, outward: number): Part[] => [
        piece('picket-side-rail', 'y', x, 0, FENCE_PARTS['picket-side-rail'].y, h + OUT),
        ...ys.map((y, i) => stamp(`picket-side-${(i % 3) as 0 | 1 | 2}`, x, y)),
        ...ys.filter((_, i) => i % 3 === 1).map((y) => stamp('picket-side-tuft', x + outward, y + 1)),
      ];
      return {
        back: [
          ...row(-2),
          ...side(left, -5),
          ...side(right, 5),
          ...[left, right].map((x) => stamp('picket-post', x, 0)),
        ],
        front: [...row(h + 22), ...[left, right].map((x) => stamp('picket-post', x, px(h + 23.5)))],
      };
    }
    case 'fence-hedge': {
      // The room for blooms ends where a corner bush would start to cover them.
      const row = (middle: number): Part[] => [
        piece('hedge-row', 'x', left, middle, 0, w + 2 * OUT),
        repeats('hedge-row-blooms', 'x', w / 2, middle, ROW_BLOOM, wholeRepeats(w + 8, ROW_BLOOM)),
      ];
      return {
        back: [
          ...row(px(-12.5)),
          ...[left, right].flatMap((x) => [
            piece('hedge-side', 'y', x, -OUT, 0, px(h + 2 * OUT + 0.5)),
            repeats('hedge-side-blooms', 'y', h / 2, x, SIDE_BLOOM, wholeRepeats(h + 6, SIDE_BLOOM)),
          ]),
          stamp('hedge-corner-tl', 0, 0),
          stamp('hedge-corner-tr', w, 0),
        ],
        front: [...row(h + OUT), stamp('hedge-corner-bl', 0, h), stamp('hedge-corner-br', w, h)],
      };
    }
  }
}

/** Cuts a window down to the part inside a `size` x `size` box. */
function clipTo(size: number, p: Part): Part {
  const [left, top] = [Math.max(0, p.left), Math.max(0, p.top)];
  return {
    ...p,
    left,
    top,
    width: Math.min(size, p.left + p.width) - left,
    height: Math.min(size, p.top + p.height) - top,
    dx: p.dx + p.left - left,
    dy: p.dy + p.top - top,
  };
}

/** A piece of the front row at full size, for the Shop's `size` x `size` swatch (32 pt). Whole points. */
export function fenceSwatch(id: FenceId, size: number): Part[] {
  const middle = Math.round(size / 2);
  const parts: Record<FenceId, Part[]> = {
    'fence-timber': [
      piece('timber-rails-front', 'x', 0, middle - 11, 0, size),
      stamp('timber-post-1', middle, middle + 12),
    ],
    'fence-picket': [
      piece('picket-rails', 'x', 0, middle + 11, 0, size),
      piece('picket-row', 'x', 0, middle + 11, 0, size),
      piece('picket-row-tufts', 'x', 0, middle + 11, 0, size),
    ],
    'fence-hedge': [
      piece('hedge-row', 'x', 0, middle, 0, size),
      piece('hedge-row-blooms', 'x', 0, middle, 0, size),
    ],
  };
  return parts[id].map((p) => clipTo(size, p));
}

/// <reference types="jest" />
/**
 * The fence put together round the grid (art run 3: AC5, AC6, AC7, AC20). The
 * first part checks the numbers for every grid size; the second measures the
 * exported pictures as the app would stack them.
 */
import * as fc from 'fast-check';
import { join } from 'path';

import manifest from '../../../assets/fences/manifest.json';
import { PAINTED } from '../../../scripts/tileCapture';
import { LEVELS } from '../../game';
import { compose, pictureLoader } from '../../theme/__testutils__/compose';
import type { View } from '../../theme/__testutils__/compose';
import { FENCE_IDS, FENCE_PARTS, FENCE_REACH, FENCE_VERGE, fenceLayout, fenceSwatch } from '../fenceArt';
import type { FenceId, FencePart } from '../fenceArt';
import { cellSize } from '../layout';
import type { PartCanvas, Placed } from '../pictureParts';
import { previewBoard, previewCellSize } from '../shopPreview';

type Part = Placed<FencePart>;

const canvasOf = (p: Part): PartCanvas => FENCE_PARTS[p.part];
const allParts = (id: FenceId, w: number, h: number, scale: number): Part[] => {
  const { back, front } = fenceLayout(id, w, h, scale);
  return [...back, ...front];
};
const isStamp = (p: Part) => /-post|-corner|-side-\d|-side-tuft/.test(p.part);

/** Strips of whole repeats: pitch, and whether the repeats are centred on their side. */
const REPEATS: Partial<Record<FencePart, { axis: 'x' | 'y'; pitch: number; centred: boolean }>> = {
  'picket-row': { axis: 'x', pitch: 10.8, centred: true },
  'picket-row-tufts': { axis: 'x', pitch: 43.2, centred: false }, // starts with the pickets
  'hedge-row-blooms': { axis: 'x', pitch: 32, centred: true },
  'hedge-side-blooms': { axis: 'y', pitch: 21, centred: true },
};

describe('the layout at every grid size (AC6)', () => {
  const sizes = {
    id: fc.constantFrom(...FENCE_IDS),
    cols: fc.integer({ min: 4, max: 7 }),
    rows: fc.integer({ min: 3, max: 7 }),
    cell: fc.integer({ min: 20, max: 76 }),
    scale: fc.constantFrom(1, 2, 3),
  };
  const everySize = (check: (parts: Part[], w: number, h: number, scale: number, id: FenceId) => void) =>
    fc.assert(
      fc.property(fc.record(sizes), ({ id, cols, rows, cell, scale }) =>
        check(allParts(id, cols * cell, rows * cell, scale), cols * cell, rows * cell, scale, id),
      ),
      { numRuns: 500 },
    );

  it('every window lies on whole pixels, inside its picture, and is never empty', () => {
    everySize((parts, _w, _h, scale) => {
      for (const p of parts) {
        const { width, height } = canvasOf(p);
        for (const v of [p.left, p.top, p.width, p.height, p.dx, p.dy]) {
          expect(Math.abs(v * scale - Math.round(v * scale))).toBeLessThan(1e-6);
        }
        expect(p.width).toBeGreaterThan(0);
        expect(p.height).toBeGreaterThan(0);
        expect(Math.max(p.dx, p.dy)).toBeLessThanOrEqual(0);
        expect(p.width - p.dx).toBeLessThanOrEqual(width);
        expect(p.height - p.dy).toBeLessThanOrEqual(height);
      }
    });
  });

  it('posts and corners are whole pictures; strips are cut only along their length', () => {
    everySize((parts) => {
      for (const p of parts) {
        const { width, height } = canvasOf(p);
        const crossed = width > height ? 'y' : 'x';
        if (isStamp(p)) expect([p.width, p.height, p.dx, p.dy]).toEqual([width, height, 0, 0]);
        else if (crossed === 'y') expect([p.height, p.dy]).toEqual([height, 0]);
        else expect([p.width, p.dx]).toEqual([width, 0]);
      }
    });
  });

  it('only whole pickets show, and whole tufts and blooms, centred on their side', () => {
    everySize((parts, w, h, scale) => {
      for (const p of parts) {
        const repeat = REPEATS[p.part];
        if (!repeat) continue;
        const { axis, pitch, centred } = repeat;
        const pixel = 1 / scale + 1e-6;
        const [start, length] = axis === 'x' ? [p.left, p.width] : [p.top, p.height];
        const whole = Math.round(length / pitch);
        expect(whole).toBeGreaterThan(0);
        expect(Math.abs(length - whole * pitch)).toBeLessThanOrEqual(pixel);
        // The window starts at the first repeat.
        expect(axis === 'x' ? p.dx - canvasOf(p).x : p.dy - canvasOf(p).y).toBe(0);
        if (centred) expect(Math.abs(start + length / 2 - (axis === 'x' ? w : h) / 2)).toBeLessThanOrEqual(pixel);
      }
      const rows = parts.filter((p) => p.part === 'picket-row');
      const tufts = parts.filter((p) => p.part === 'picket-row-tufts');
      expect(tufts.map((p) => p.left)).toEqual(rows.map((p) => p.left));
      // As many pickets as fit between the posts.
      for (const p of rows) expect(w + 12 - p.width).toBeLessThan(10.8 + 1 / scale);
    });
  });

  it('posts are evenly spaced from corner to corner, with none doubled', () => {
    everySize((parts, w, h, scale, id) => {
      const feet = parts
        .filter((p) => /-post|-side-\d/.test(p.part))
        .map((p) => ({ x: p.left - canvasOf(p).x, y: p.top - canvasOf(p).y }));
      const even = (at: number[], first: number, last: number) => {
        const s = [...at].sort((a, b) => a - b);
        expect(Math.abs(s[0] - first)).toBeLessThanOrEqual(1 / scale + 1e-6);
        expect(Math.abs(s[s.length - 1] - last)).toBeLessThanOrEqual(1 / scale + 1e-6);
        return s.slice(1).map((v, i) => v - s[i]);
      };
      const checkGaps = (gaps: number[]) =>
        expect(Math.max(...gaps) - Math.min(...gaps)).toBeLessThanOrEqual(1 / scale + 1e-6);
      if (id === 'fence-hedge') {
        expect(parts.filter((p) => p.part.startsWith('hedge-corner'))).toHaveLength(4);
        return;
      }
      if (id === 'fence-timber') {
        const top = feet.filter((f) => f.y === -1).map((f) => f.x);
        const bottom = feet.filter((f) => f.y === h + 23).map((f) => f.x);
        expect(bottom).toEqual(top);
        checkGaps(even(top, -12, w + 12));
      }
      for (const x of [-12, w + 12]) {
        const ys = feet.filter((f) => f.x === x).map((f) => f.y);
        const gaps = even(ys, id === 'fence-timber' ? -1 : 0, id === 'fence-timber' ? h + 23 : h + 23.5);
        // The corner posts stand up to 1.5 pt off the line of the others.
        checkGaps(gaps.slice(1, -1).length ? gaps.slice(1, -1) : [0]);
        const pitch = (h + 23) / gaps.length;
        for (const end of [gaps[0], gaps[gaps.length - 1]]) expect(Math.abs(end - pitch)).toBeLessThanOrEqual(1.5 + 1 / scale);
      }
    });
  });

  it('the longest side of any shipped field at 76 pt cells fits in the strips', () => {
    const longest = Math.max(...LEVELS.flatMap(({ rows }) => [rows[0].length, rows.length]));
    expect(longest).toBe(7);
    for (const id of FENCE_IDS) {
      for (const p of allParts(id, longest * 76, longest * 76, 3)) {
        expect(p.width - p.dx).toBeLessThanOrEqual(canvasOf(p).width);
        expect(p.height - p.dy).toBeLessThanOrEqual(canvasOf(p).height);
      }
    }
  });
});

/** Every grid the app shows: all fields on both phones, and both Shop previews. */
const DEVICES = [
  { device: 'iPhone SE', scale: 2, area: [343, 396], window: [375, 667] },
  { device: 'Pro Max', scale: 3, area: [408, 600], window: [440, 956] },
] as const;
const GRIDS = DEVICES.flatMap(({ device, area, window }) => {
  const shapes = [...new Set(LEVELS.map(({ rows }) => `${rows[0].length}x${rows.length}`))];
  const fields = shapes.map((shape) => {
    const [cols, rows] = shape.split('x').map(Number);
    const cell = cellSize(area[0], area[1], cols, rows);
    return { what: `${device} ${shape}`, w: cols * cell, h: rows * cell };
  });
  const { width, height } = previewBoard('');
  const preview = previewCellSize(window[0], window[1]);
  const previews = [preview, Math.max(20, Math.round(preview * 0.7))].map((cell) => ({
    what: `${device} preview ${cell}`,
    w: width * cell,
    h: height * cell,
  }));
  return [...fields, ...previews];
});
const load = pictureLoader(join(__dirname, '..', '..', '..', 'assets', 'fences'));

/** Pixels of `parts` in `view` with alpha above `min`. */
function painted(view: View, parts: Part[], min = PAINTED): boolean[] {
  const { data } = compose(view, parts, load);
  return Array.from({ length: data.length / 4 }, (_, i) => data[i * 4 + 3] > min);
}

/** The painted box of a window, in points round the grid. Windows onto the same pixels are measured once. */
const boxes = new Map<string, { left: number; top: number; right: number; bottom: number }>();
function paintedBox(p: Part, scale: number) {
  const key = [p.part, scale, p.dx, p.dy, p.width, p.height].join();
  let box = boxes.get(key);
  if (!box) {
    box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
    const view = { left: 0, top: 0, width: p.width, height: p.height, scale };
    const cols = Math.round(p.width * scale);
    const on = painted(view, [{ ...p, left: 0, top: 0 }]);
    for (let i = 0; i < on.length; i++) {
      if (!on[i]) continue;
      const [x, y] = [i % cols, Math.floor(i / cols)];
      box.left = Math.min(box.left, x / scale);
      box.right = Math.max(box.right, (x + 1) / scale);
      box.top = Math.min(box.top, y / scale);
      box.bottom = Math.max(box.bottom, (y + 1) / scale);
    }
    boxes.set(key, box);
  }
  return { left: p.left + box.left, top: p.top + box.top, right: p.left + box.right, bottom: p.top + box.bottom };
}

function reach(id: FenceId, w: number, h: number, scale: number) {
  const all = allParts(id, w, h, scale).map((p) => paintedBox(p, scale));
  return {
    left: Math.max(...all.map((b) => -b.left)),
    right: Math.max(...all.map((b) => b.right - w)),
    top: Math.max(...all.map((b) => -b.top)),
    bottom: Math.max(...all.map((b) => b.bottom - h)),
  };
}

describe.each([2, 3])('the pictures put together at %dx', (scale) => {
  it('the test covers all seven field shapes and both previews on both phones', () => {
    expect(GRIDS).toHaveLength(2 * (7 + 2));
  });

  it.each([
    ['timber', 'fence-timber'],
    ['picket', 'fence-picket'],
    ['hedge', 'fence-hedge'],
  ] as const)('the %s stays in its room: 23 pt at the sides, 26 pt above and below (AC7)', (_name, id) => {
    expect(FENCE_REACH).toEqual({ side: 23, end: 26 });
    for (const { what, w, h } of GRIDS) {
      const r = reach(id, w, h, scale);
      expect({ what, sides: Math.max(r.left, r.right) <= 23, ends: Math.max(r.top, r.bottom) <= 26, r }).toEqual({
        what,
        sides: true,
        ends: true,
        r,
      });
      // It is all there: each side of the fence reaches well past the paper.
      expect(Math.min(r.left, r.right, r.top, r.bottom)).toBeGreaterThan(18);
    }
  });

  /**
   * The paint on the last line of pixels at each cut of a strip that the parts in
   * front of it do not hide, in points: the longest run, so each side of a post
   * counts by itself.
   */
  function exposed(parts: Part[]): { part: FencePart; points: number }[] {
    // The front row's rails cross the ends of the timber sides.
    const cover = parts.filter((p) => isStamp(p) || p.part === 'timber-rails-front');
    return parts.flatMap((p) =>
      canvasOf(p).bleed.map((edge) => {
        const line = 1 / scale;
        const view = {
          left: edge === 'right' ? p.left + p.width - line : p.left,
          top: edge === 'bottom' ? p.top + p.height - line : p.top,
          width: edge === 'left' || edge === 'right' ? line : p.width,
          height: edge === 'top' || edge === 'bottom' ? line : p.height,
          scale,
        };
        const strip = painted(view, [p]);
        expect(strip).toContain(true);
        const hidden = painted(view, cover.filter((c) => c !== p), 250);
        let [run, longest] = [0, 0];
        strip.forEach((on, i) => {
          run = on && !hidden[i] ? run + 1 : 0;
          longest = Math.max(longest, run);
        });
        return { part: p.part, points: longest / scale };
      }),
    );
  }

  it.each(FENCE_IDS)('%s: no cut shows (AC6)', (id) => {
    for (const { what, w, h } of GRIDS) {
      const cuts = exposed(allParts(id, w, h, scale));
      expect(cuts.length).toBeGreaterThanOrEqual(6);
      // The timber side rails are a little wider than the post they end behind, as in the approved drawing.
      const showing = cuts.filter(({ part, points }) => points > (part === 'timber-side' ? 1.5 : 0));
      expect({ what, showing }).toEqual({ what, showing: [] });
    }
  });

  it('no picket or tuft of the front row, and no bloom, is cut through (AC6)', () => {
    for (const id of FENCE_IDS) {
      for (const { what, w, h } of GRIDS) {
        for (const p of allParts(id, w, h, scale)) {
          const repeat = REPEATS[p.part];
          if (!repeat) continue;
          const line = 1 / scale;
          const ends =
            repeat.axis === 'x'
              ? [p.left, p.left + p.width - line].map((left) => ({ left, top: p.top, width: line, height: p.height, scale }))
              : [p.top, p.top + p.height - line].map((top) => ({ left: p.left, top, width: p.width, height: line, scale }));
          expect({ what, part: p.part, cut: ends.some((view) => painted(view, [p], 128).includes(true)) }).toEqual({
            what,
            part: p.part,
            cut: false,
          });
        }
      }
    }
  });

  it('no corner bush covers part of a bloom (AC6)', () => {
    for (const { what, w, h } of GRIDS) {
      const parts = allParts('fence-hedge', w, h, scale);
      const blooms = parts.filter((p) => p.part.endsWith('-blooms'));
      expect(blooms).toHaveLength(4);
      for (const bush of parts.filter((p) => p.part.startsWith('hedge-corner'))) {
        const view = { left: bush.left, top: bush.top, width: bush.width, height: bush.height, scale };
        const over = painted(view, [bush]);
        const under = painted(view, blooms);
        expect({ what, bush: bush.part, covered: under.filter((on, i) => on && over[i]).length }).toEqual({
          what,
          bush: bush.part,
          covered: 0,
        });
      }
    }
  });

  it.each(FENCE_IDS)('%s: the swatch is a full-size piece inside its 32 pt box (AC20)', (id) => {
    const parts = fenceSwatch(id, 32);
    for (const p of parts) {
      expect(p.left).toBeGreaterThanOrEqual(0);
      expect(p.top).toBeGreaterThanOrEqual(0);
      expect(p.left + p.width).toBeLessThanOrEqual(32);
      expect(p.top + p.height).toBeLessThanOrEqual(32);
      expect(p.width - p.dx).toBeLessThanOrEqual(canvasOf(p).width);
      expect(p.height - p.dy).toBeLessThanOrEqual(canvasOf(p).height);
    }
    const on = painted({ left: 0, top: 0, width: 32, height: 32, scale }, parts).filter(Boolean).length;
    expect(on / (32 * scale) ** 2).toBeGreaterThan(0.4);
  });
});

it('the verge has the drawing script’s colours and stays under the fence', () => {
  expect(manifest.signatures.verge).toEqual({ fill: FENCE_VERGE.fill, edge: FENCE_VERGE.edge });
  expect(FENCE_VERGE.side).toBeLessThan(FENCE_REACH.side);
  expect(Math.max(FENCE_VERGE.top, FENCE_VERGE.bottom)).toBeLessThan(FENCE_REACH.end);
});

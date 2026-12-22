/**
 * Pixel checks for the drawn selection ring and the fleeces, for
 * `cosmetics.test.ts`: how strong the ink on each side of the ring's yellow is, how
 * much of the yellow a sheep leaves uncovered, and how much of a picture is close to
 * one colour. Pure functions over decoded pictures, so tests can also feed them bad
 * ones.
 */
import { SHEEP } from '../../play/sheepArt';
import { contrastOf, deltaEOf, lab, labOf, linear, luminance, luminanceOf } from './colour';
import type { Triple } from './colour';

/** Decoded RGBA picture (the part of a pngjs `PNG` used here). */
export interface Picture {
  width: number;
  height: number;
  data: Uint8Array;
}

/** WCAG contrast of the ink against the ring's yellow, on both sides of it. */
export const RING_INK_FLOOR = 3;
/** Share of the ring's yellow that a sheep at rest leaves uncovered. */
export const RING_VISIBLE_FLOOR = 0.65;
/** Largest ΔE at which a pixel counts as a given colour, as in R2 of the readability rule. */
export const NEAR_DELTA_E = 10;
/** Pixels (@2x) next to the yellow in which the ink must appear. */
export const INK_REACH = 3;

/** The ring's middle line in % of the cell, from `ring()` in `ink_gen.py`. */
export const RING = { cx: 50, cy: 84, rx: 49, ry: 12.5 } as const;
const POINTS = 72;
/**
 * How far from the middle line the yellow is looked for, in % of the cell. The band
 * is 6.6 wide, but near the ring's tight ends a line across it runs at a slant.
 */
const YELLOW_REACH = 6;
/** Alpha from which a pixel counts as covering, or as painted. */
const COVERS = 128;
const STEP = 0.25;

const lightAt = ({ data }: Picture, i: number): Triple => [
  linear(data[i * 4]),
  linear(data[i * 4 + 1]),
  linear(data[i * 4 + 2]),
];
const covers = ({ data }: Picture, i: number) => data[i * 4 + 3] >= COVERS;

/** Whether pixel `i` is painted in (nearly) the Lab colour. */
const isNear = (p: Picture, i: number, colour: Triple) =>
  covers(p, i) && deltaEOf(labOf(lightAt(p, i)), colour) <= NEAR_DELTA_E;

/** Share of a picture's opaque pixels that are close to a colour. */
export function nearShare(p: Picture, hex: string): number {
  const colour = lab(hex);
  let opaque = 0;
  let near = 0;
  for (let i = 0; i < p.width * p.height; i++) {
    if (p.data[i * 4 + 3] < 255) continue;
    opaque++;
    if (isNear(p, i, colour)) near++;
  }
  return near / opaque;
}

/**
 * Contrast of the ink with the ring's yellow, inside and outside the band. At 72
 * points around the ring it takes the best contrast within `INK_REACH` pixels of the
 * yellow, and returns the lowest of the 72 for each side. A point with no yellow, or
 * with nothing painted beside it, counts as 0.
 */
export function ringInk(p: Picture, yellow: string): { inner: number; outer: number } {
  const colour = lab(yellow);
  const own = luminance(yellow);
  /** Pixels per point, and per % of the cell. */
  const px = p.width / (SHEEP.left + SHEEP.cell + SHEEP.right);
  const unit = (px * SHEEP.cell) / 100;
  const lowest = { inner: Infinity, outer: Infinity };
  for (let n = 0; n < POINTS; n++) {
    const a = (2 * Math.PI * n) / POINTS;
    const x0 = SHEEP.left * px + (RING.cx + RING.rx * Math.cos(a)) * unit;
    const y0 = SHEEP.top * px + (RING.cy + RING.ry * Math.sin(a)) * unit;
    // The ellipse's outward direction at this point.
    const length = Math.hypot(Math.cos(a) / RING.rx, Math.sin(a) / RING.ry);
    const nx = Math.cos(a) / RING.rx / length;
    const ny = Math.sin(a) / RING.ry / length;
    const at = (t: number) => Math.floor(y0 + ny * t) * p.width + Math.floor(x0 + nx * t);

    const reach = YELLOW_REACH * unit;
    let first = Infinity;
    let last = -Infinity;
    for (let t = -reach; t <= reach; t += STEP) {
      if (!isNear(p, at(t), colour)) continue;
      first = Math.min(first, t);
      last = t;
    }
    /** Best contrast next to the band, going away from it. */
    const ink = (edge: number, direction: 1 | -1) => {
      let best = 0;
      if (!Number.isFinite(edge)) return best;
      for (let d = STEP; d <= INK_REACH; d += STEP) {
        const i = at(edge + direction * d);
        if (covers(p, i)) best = Math.max(best, contrastOf(own, luminanceOf(lightAt(p, i))));
      }
      return best;
    };
    lowest.inner = Math.min(lowest.inner, ink(first, -1));
    lowest.outer = Math.min(lowest.outer, ink(last, 1));
  }
  return lowest;
}

/**
 * Share of the ring's yellow left uncovered by the pictures over it. `mirrored` flips
 * those pictures, as for a sheep facing right; the ring itself never flips. All the
 * pictures share one canvas.
 */
export function ringVisible(
  ring: Picture,
  yellow: string,
  over: readonly Picture[],
  mirrored: boolean,
): number {
  const colour = lab(yellow);
  let total = 0;
  let clear = 0;
  for (let y = 0; y < ring.height; y++) {
    for (let x = 0; x < ring.width; x++) {
      if (!isNear(ring, y * ring.width + x, colour)) continue;
      total++;
      const i = y * ring.width + (mirrored ? ring.width - 1 - x : x);
      if (!over.some((p) => covers(p, i))) clear++;
    }
  }
  return clear / total;
}

/**
 * Paints flat fills and placed pictures into one picture, the way the app stacks
 * its views, so tests can measure what the player sees.
 *
 * Anything a window shows beyond its picture stays unpainted, as on a phone, so
 * a gap in a layout is a gap in the pixels.
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { PNG } from 'pngjs';

import type { Placed } from '../../play/pictureParts';

/** Decoded RGBA picture. */
export interface Rgba {
  width: number;
  height: number;
  data: Uint8Array;
}

/** A plain view, in points. */
export interface FlatFill {
  /** `#rrggbb` or `#rrggbbaa`. */
  colour: string;
  left: number;
  top: number;
  width: number;
  height: number;
  /** Rounded corners, without edge smoothing. */
  radius?: number;
}

/** The part of the layout's coordinates to paint, in points, and the screen scale. */
export interface View {
  left: number;
  top: number;
  width: number;
  height: number;
  scale: number;
}

export type LoadPicture<N extends string> = (part: N, scale: number) => Rgba;

/** Reads the exported PNGs of one folder, each once. */
export function pictureLoader(folder: string): LoadPicture<string> {
  const read = new Map<string, Rgba>();
  return (part, scale) => {
    const file = `${part}${scale === 1 ? '' : `@${scale}x`}.png`;
    let picture = read.get(file);
    if (!picture) {
      picture = PNG.sync.read(readFileSync(join(folder, file)));
      read.set(file, picture);
    }
    return picture;
  };
}

function channels(colour: string): readonly [number, number, number, number] {
  const m = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(colour);
  if (!m) throw new Error(`not a #rrggbb or #rrggbbaa colour: ${colour}`);
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255, m[2] ? parseInt(m[2], 16) : 255];
}

/** Points to pixels. Throws between pixels, where a phone would blur the picture. */
function pixels(points: number, scale: number, what: string): number {
  const px = Math.round(points * scale);
  if (Math.abs(points * scale - px) > 1e-6) throw new Error(`${what} is at ${points} pt, between pixels at ${scale}x`);
  return px;
}

/** Lays one pixel over `out[to]`. */
function over(out: Uint8Array, to: number, r: number, g: number, b: number, alpha: number): void {
  if (alpha === 0) return;
  const top = alpha / 255;
  const under = (out[to + 3] / 255) * (1 - top);
  const sum = top + under;
  out[to] = Math.round((r * top + out[to] * under) / sum);
  out[to + 1] = Math.round((g * top + out[to + 1] * under) / sum);
  out[to + 2] = Math.round((b * top + out[to + 2] * under) / sum);
  out[to + 3] = Math.round(sum * 255);
}

/** Whether the middle of pixel (x, y) is inside a w x h box with corners of radius r. */
function insideCorners(x: number, y: number, w: number, h: number, r: number): boolean {
  const dx = Math.max(r - (x + 0.5), x + 0.5 - (w - r), 0);
  const dy = Math.max(r - (y + 0.5), y + 0.5 - (h - r), 0);
  return dx === 0 || dy === 0 || dx * dx + dy * dy <= r * r;
}

/** Paints `items` in order, first at the bottom, on a transparent picture. */
export function compose<N extends string>(
  view: View,
  items: readonly (Placed<N> | FlatFill)[],
  load: LoadPicture<N>,
): Rgba {
  const { scale } = view;
  const width = pixels(view.width, scale, 'the view width');
  const height = pixels(view.height, scale, 'the view height');
  const data = new Uint8Array(width * height * 4);

  for (const item of items) {
    const what = 'part' in item ? item.part : item.colour;
    const left = pixels(item.left - view.left, scale, `${what} left`);
    const top = pixels(item.top - view.top, scale, `${what} top`);
    const w = pixels(item.width, scale, `${what} width`);
    const h = pixels(item.height, scale, `${what} height`);
    const [x0, x1] = [Math.max(0, -left), Math.min(w, width - left)];
    const [y0, y1] = [Math.max(0, -top), Math.min(h, height - top)];

    if ('part' in item) {
      const picture = load(item.part, scale);
      const dx = pixels(item.dx, scale, `${what} dx`);
      const dy = pixels(item.dy, scale, `${what} dy`);
      for (let y = y0; y < y1; y++) {
        const py = item.flipY ? picture.height - 1 - (y - dy) : y - dy;
        if (py < 0 || py >= picture.height) continue;
        for (let x = x0; x < x1; x++) {
          const px = item.flipX ? picture.width - 1 - (x - dx) : x - dx;
          if (px < 0 || px >= picture.width) continue;
          const from = (py * picture.width + px) * 4;
          const p = picture.data;
          over(data, ((y + top) * width + x + left) * 4, p[from], p[from + 1], p[from + 2], p[from + 3]);
        }
      }
    } else {
      const [r, g, b, alpha] = channels(item.colour);
      const radius = (item.radius ?? 0) * scale;
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          if (radius && !insideCorners(x, y, w, h, radius)) continue;
          over(data, ((y + top) * width + x + left) * 4, r, g, b, alpha);
        }
      }
    }
  }
  return { width, height, data };
}

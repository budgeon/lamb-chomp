/**
 * The icon and splash pictures in `assets/icon`: their canvases, which exported
 * scale is kept, and the picture steps the icon export adds to `artExport.ts`.
 *
 * Used by `scripts/export-icon.ts` and by Jest. The app never loads it: iOS,
 * Android and the browser read these pictures through `app.json`.
 */
import { crc32 } from 'node:zlib';
import { PNG } from 'pngjs';
import type { PartCanvas } from '../src/play/pictureParts';
import { linear } from '../src/theme/__testutils__/colour';
import type { Picture } from './tileCapture';

const ALL_EDGES = ['left', 'top', 'right', 'bottom'] as const;
const IOS: PartCanvas = { width: 512, height: 512, x: 0, y: 0, bleed: ALL_EDGES };
/** 108 dp at 2 pt to a dp. */
const ANDROID: PartCanvas = { width: 216, height: 216, x: 0, y: 0, bleed: [] };

export type IconPart =
  | 'icon'
  | 'icon-dark'
  | 'icon-tinted'
  | 'android-background'
  | 'android-foreground'
  | 'android-monochrome'
  | 'splash'
  | 'favicon';

export const ICON_CANVASES: Readonly<Record<IconPart, PartCanvas>> = {
  icon: IOS,
  'icon-dark': IOS,
  'icon-tinted': IOS,
  'android-background': { ...ANDROID, bleed: ALL_EDGES },
  'android-foreground': ANDROID,
  'android-monochrome': ANDROID,
  // The middle square of the approved 280 x 300 pt box, so the sheep keeps its size and place.
  splash: { width: 280, height: 280, x: 0, y: 10, bleed: [] },
  favicon: { width: 96, height: 96, x: 0, y: 0, bleed: ALL_EDGES },
};

/** The one scale each picture is kept at, and whether it is written without an alpha channel. */
export const ICON_FILES: Readonly<Record<IconPart, { scale: 1 | 2 | 3; opaque: boolean }>> = {
  icon: { scale: 2, opaque: true },
  'icon-dark': { scale: 2, opaque: true },
  'icon-tinted': { scale: 2, opaque: true },
  'android-background': { scale: 2, opaque: true },
  'android-foreground': { scale: 2, opaque: false },
  'android-monochrome': { scale: 2, opaque: false },
  splash: { scale: 3, opaque: false },
  favicon: { scale: 1, opaque: false },
};

/** End of the PNG signature (8 bytes) and the IHDR chunk (25 bytes). */
const AFTER_IHDR = 33;

/** pngjs writes no colour tag. This chunk says the colours are sRGB. */
function srgbChunk(): Buffer {
  const body = Buffer.concat([Buffer.from('sRGB'), Buffer.from([0])]); // 0: perceptual
  const chunk = Buffer.alloc(4 + body.length + 4);
  chunk.writeUInt32BE(1, 0);
  body.copy(chunk, 4);
  chunk.writeUInt32BE(crc32(body), 4 + body.length);
  return chunk;
}

/** A PNG file without an alpha channel, marked sRGB. Stops if any pixel lets something through. */
export function opaquePng({ width, height, data }: Picture, file: string): Buffer {
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] !== 255) {
      const at = i >> 2;
      throw new Error(`${file} is see-through at ${at % width},${Math.floor(at / width)}.`);
    }
  }
  const png = new PNG({ width, height });
  png.data = Buffer.from(data);
  const file8 = PNG.sync.write(png, { colorType: 2, inputHasAlpha: true });
  return Buffer.concat([file8.subarray(0, AFTER_IHDR), srgbChunk(), file8.subarray(AFTER_IHDR)]);
}

const LINEAR = Array.from({ length: 256 }, (_, c) => linear(c));

/** Linear light to an sRGB channel, 0..255. */
export function fromLinear(light: number): number {
  const s = light <= 0.0031308 ? light * 12.92 : 1.055 * light ** (1 / 2.4) - 0.055;
  return Math.round(Math.min(1, Math.max(0, s)) * 255);
}

/** Which source pixels each smaller pixel covers along one side, and how much of each. */
function shares(from: number, to: number): { first: number; weights: number[] }[] {
  return Array.from({ length: to }, (_, i) => {
    const [a, b] = [(i * from) / to, ((i + 1) * from) / to];
    const first = Math.floor(a);
    const last = Math.min(from, Math.ceil(b - 1e-9));
    const weights = Array.from({ length: last - first }, (_unused, k) => Math.min(b, first + k + 1) - Math.max(a, first + k));
    return { first, weights };
  });
}

/** A square picture scaled down by area averaging in linear light, the way a camera or an eye adds light. */
export function shrink(p: Picture, size: number): Picture {
  if (p.width !== p.height || size > p.width) throw new Error(`cannot shrink ${p.width} x ${p.height} to ${size}`);
  const across = shares(p.width, size);
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let alpha = 0;
      let area = 0;
      const row = across[y];
      const col = across[x];
      for (let j = 0; j < row.weights.length; j++) {
        for (let i = 0; i < col.weights.length; i++) {
          const at = ((row.first + j) * p.width + col.first + i) * 4;
          const weight = row.weights[j] * col.weights[i];
          const paint = weight * p.data[at + 3];
          r += LINEAR[p.data[at]] * paint;
          g += LINEAR[p.data[at + 1]] * paint;
          b += LINEAR[p.data[at + 2]] * paint;
          alpha += paint;
          area += weight;
        }
      }
      if (alpha === 0) continue;
      const to = (y * size + x) * 4;
      data[to] = fromLinear(r / alpha);
      data[to + 1] = fromLinear(g / alpha);
      data[to + 2] = fromLinear(b / alpha);
      data[to + 3] = Math.round(alpha / area);
    }
  }
  return { width: size, height: size, data };
}

/** Whether a point (0..1 across the icon) lies inside iOS's rounded corners: a superellipse of power 5. */
export function insideCorners(x: number, y: number): boolean {
  return Math.abs(2 * x - 1) ** 5 + Math.abs(2 * y - 1) ** 5 <= 1;
}

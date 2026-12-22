/**
 * Colour maths for the readability tests: WCAG 2 contrast and CIE76 ΔE, for hex
 * colours and for the pixels of a picture.
 */

export type Triple = readonly [number, number, number];

/** `#rrggbb` to sRGB channels, 0..255. */
export function rgb(hex: string): Triple {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) throw new Error(`not a #rrggbb colour: ${hex}`);
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** sRGB channel (0..255) to linear light (WCAG 2 / IEC 61966-2-1). */
export function linear(c: number): number {
  const s = c / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

export function linearRgb(hex: string): Triple {
  const [r, g, b] = rgb(hex);
  return [linear(r), linear(g), linear(b)];
}

/** Relative luminance of a linear-light colour. */
export function luminanceOf(light: Triple): number {
  return 0.2126 * light[0] + 0.7152 * light[1] + 0.0722 * light[2];
}

export function luminance(hex: string): number {
  return luminanceOf(linearRgb(hex));
}

/** WCAG 2 contrast ratio of two luminances, 1..21. */
export function contrastOf(a: number, b: number): number {
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

export function contrast(a: string, b: string): number {
  return contrastOf(luminance(a), luminance(b));
}

/** Linear light to CIE Lab (D65 white). */
export function labOf(light: Triple): Triple {
  const r = light[0];
  const g = light[1];
  const b = light[2];
  const x = (0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047;
  const y = 0.2126729 * r + 0.7151522 * g + 0.072175 * b;
  const z = (0.0193339 * r + 0.119192 * g + 0.9503041 * b) / 1.08883;
  const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : ((24389 / 27) * t + 16) / 116);
  const fx = f(x);
  const fy = f(y);
  const fz = f(z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

export function lab(hex: string): Triple {
  return labOf(linearRgb(hex));
}

/** CIE76 colour difference: Euclidean distance in Lab. */
export function deltaEOf(a: Triple, b: Triple): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

export function deltaE(a: string, b: string): number {
  return deltaEOf(lab(a), lab(b));
}

/** A square opaque picture, its colours converted once so that comparing is cheap. */
export interface Pixels {
  /** Width and height. */
  size: number;
  /** L, a, b of each pixel, row by row. */
  lab: Float64Array;
  /** Relative luminance of each pixel. */
  luminance: Float64Array;
  /** Average colour, in linear light. */
  average: Triple;
}

// The per-pixel code below reads by index: Babel makes array destructuring slow.
const LINEAR = Array.from({ length: 256 }, (_, c) => linear(c));

/** Converts opaque 8-bit RGB data (3 bytes per pixel, row by row). */
export function toPixels(data: Uint8Array, size: number): Pixels {
  const count = size * size;
  if (data.length !== count * 3) throw new Error(`expected ${count * 3} bytes, got ${data.length}`);
  const out = { size, lab: new Float64Array(count * 3), luminance: new Float64Array(count) };
  const sum = [0, 0, 0];
  for (let i = 0; i < count; i++) {
    const light: Triple = [LINEAR[data[i * 3]], LINEAR[data[i * 3 + 1]], LINEAR[data[i * 3 + 2]]];
    const colour = labOf(light);
    out.luminance[i] = luminanceOf(light);
    for (let c = 0; c < 3; c++) {
      out.lab[i * 3 + c] = colour[c];
      sum[c] += light[c];
    }
  }
  return { ...out, average: [sum[0] / count, sum[1] / count, sum[2] / count] };
}

/** ΔE between pixel `i` of a picture and a Lab colour. */
export function pixelDeltaE(p: Pixels, i: number, colour: Triple): number {
  const dl = p.lab[i * 3] - colour[0];
  const da = p.lab[i * 3 + 1] - colour[1];
  const db = p.lab[i * 3 + 2] - colour[2];
  return Math.sqrt(dl * dl + da * da + db * db);
}

/** ΔE between pixel `i` of two pictures of the same size. */
export function pixelPairDeltaE(p: Pixels, q: Pixels, i: number): number {
  const dl = p.lab[i * 3] - q.lab[i * 3];
  const da = p.lab[i * 3 + 1] - q.lab[i * 3 + 1];
  const db = p.lab[i * 3 + 2] - q.lab[i * 3 + 2];
  return Math.sqrt(dl * dl + da * da + db * db);
}

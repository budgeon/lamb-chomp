/**
 * The readability rule for drawn tiles (D10): R1 to R5, as pure functions over
 * pixel data and colours, so tests can also feed them bad tiles. Each check
 * returns everything it measured; `failures` keeps what is under its floor.
 *
 * R1 to R4 use the whole cell, paper edge included. R5 uses the central area.
 */
import {
  contrast,
  contrastOf,
  deltaE,
  lab,
  luminance,
  luminanceOf,
  pixelDeltaE,
  pixelPairDeltaE,
  toPixels,
} from './colour';
import type { Pixels } from './colour';

/** Lowest ΔE and WCAG contrast between two flat tiles of the pre-D10 Summer theme, frozen. */
export const DELTA_E_FLOOR = 23.779;
export const CONTRAST_FLOOR = 1.00801;
/** WCAG contrast of every wool against the ground it stands on or beside. */
export const WOOL_FLOOR = 1.5;
/** R2: share of the cell within `R2_DELTA_E` of the signature colour (about the old petal dot's share). */
export const R2_MIN_SHARE = 0.125;
export const R2_DELTA_E = 10;
/** R3: share of the cell in which two kinds differ by `DELTA_E_FLOOR`. */
export const R3_MIN_SHARE = 0.4;
/** R5: share of the central area that reaches `WOOL_FLOOR`. */
export const R5_MIN_SHARE = 0.85;
/** R5: pixels cut from each side of the 152 px cell (@2x). The paper there is the grid line, not the tile. */
export const R5_INSET = 8;

export type TileKind = 'grass' | 'tall' | 'soil' | 'rock' | 'mud' | 'flowerbed';

export interface KindArt {
  kind: TileKind;
  /** The flowerbed has two reds; every other kind has one signature colour. */
  signatures: readonly string[];
  variants: readonly { name: string; pixels: Pixels }[];
}

export interface Measurement {
  check: 'R1 deltaE' | 'R1 contrast' | 'R2' | 'R3' | 'R4 signature' | 'R4 average' | 'R5';
  subject: string;
  value: number;
  floor: number;
}

/** What is under its floor. A value that is not a number fails too. */
export function failures(measured: readonly Measurement[]): Measurement[] {
  return measured.filter((m) => !(m.value >= m.floor));
}

/** Part of a decoded RGBA picture. */
export interface Layer {
  data: Uint8Array;
  width: number;
}

/** The `size` px square at (`left`, `top`) of each layer, bottom first, over the paper colour. */
export function flatten(
  layers: readonly Layer[],
  paper: readonly number[],
  { left, top, size }: { left: number; top: number; size: number },
): Pixels {
  const out = new Uint8Array(size * size * 3);
  for (let i = 0; i < out.length; i++) out[i] = paper[i % 3];
  for (const { data, width } of layers) {
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const from = ((y + top) * width + x + left) * 4;
        const to = (y * size + x) * 3;
        const alpha = data[from + 3] / 255;
        for (let c = 0; c < 3; c++) {
          out[to + c] = Math.round(data[from + c] * alpha + out[to + c] * (1 - alpha));
        }
      }
    }
  }
  return toPixels(out, size);
}

function kindPairs(kinds: readonly KindArt[]): [KindArt, KindArt][] {
  return kinds.flatMap((a, i) => kinds.slice(i + 1).map((b): [KindArt, KindArt] => [a, b]));
}

/** R1: the signature colours of every two kinds are far enough apart, each red on its own. */
export function measureR1(kinds: readonly KindArt[]): Measurement[] {
  return kindPairs(kinds).flatMap(([a, b]) =>
    a.signatures.flatMap((x) =>
      b.signatures.flatMap((y): Measurement[] => {
        const subject = `${a.kind} ${x} / ${b.kind} ${y}`;
        return [
          { check: 'R1 deltaE', subject, value: deltaE(x, y), floor: DELTA_E_FLOOR },
          { check: 'R1 contrast', subject, value: contrast(x, y), floor: CONTRAST_FLOOR },
        ];
      }),
    ),
  );
}

/** R2: the signature colour is really in the picture. Both flowerbed reds count together. */
export function measureR2(kinds: readonly KindArt[]): Measurement[] {
  return kinds.flatMap(({ signatures, variants }) => {
    const colours = signatures.map(lab);
    return variants.map(({ name, pixels }): Measurement => {
      const total = pixels.luminance.length;
      let near = 0;
      for (let i = 0; i < total; i++) {
        if (colours.some((c) => pixelDeltaE(pixels, i, c) <= R2_DELTA_E)) near++;
      }
      return { check: 'R2', subject: name, value: near / total, floor: R2_MIN_SHARE };
    });
  });
}

/** Share of pixels that differ by `DELTA_E_FLOOR`, with the two pictures lined up. */
function differingShare(a: Pixels, b: Pixels): number {
  if (a.size !== b.size) throw new Error(`sizes differ: ${a.size} and ${b.size}`);
  const total = a.luminance.length;
  let differ = 0;
  for (let i = 0; i < total; i++) {
    if (pixelPairDeltaE(a, b, i) >= DELTA_E_FLOOR) differ++;
  }
  return differ / total;
}

/** R3: enough of the cell differs, for every variant against every variant of another kind. */
export function measureR3(kinds: readonly KindArt[]): Measurement[] {
  return kindPairs(kinds).flatMap(([a, b]) =>
    a.variants.flatMap((x) =>
      b.variants.map(
        (y): Measurement => ({
          check: 'R3',
          subject: `${x.name} / ${y.name}`,
          value: differingShare(x.pixels, y.pixels),
          floor: R3_MIN_SHARE,
        }),
      ),
    ),
  );
}

const GROUNDS: readonly TileKind[] = ['grass', 'tall', 'soil'];
/** A sheep never rests on tall grass: entering it leaves grass. */
const RESTING_GROUNDS: readonly TileKind[] = ['grass', 'soil'];

/** R4: every wool stands out from each ground's signature colour and average colour. */
export function measureR4(kinds: readonly KindArt[], wools: Readonly<Record<string, string>>): Measurement[] {
  const grounds = kinds.filter((k) => GROUNDS.includes(k.kind));
  return Object.entries(wools).flatMap(([wool, colour]) =>
    grounds.flatMap(({ kind, signatures, variants }): Measurement[] => [
      ...signatures.map(
        (s): Measurement => ({
          check: 'R4 signature',
          subject: `${wool} on ${kind}`,
          value: contrast(colour, s),
          floor: WOOL_FLOOR,
        }),
      ),
      ...variants.map(
        ({ name, pixels }): Measurement => ({
          check: 'R4 average',
          subject: `${wool} on ${name}`,
          value: contrastOf(luminance(colour), luminanceOf(pixels.average)),
          floor: WOOL_FLOOR,
        }),
      ),
    ]),
  );
}

/** Share of the central area whose contrast with the wool reaches `WOOL_FLOOR`. */
function woolShare(woolLuminance: number, { size, luminance: lum }: Pixels): number {
  let clear = 0;
  for (let y = R5_INSET; y < size - R5_INSET; y++) {
    for (let x = R5_INSET; x < size - R5_INSET; x++) {
      if (contrastOf(woolLuminance, lum[y * size + x]) >= WOOL_FLOOR) clear++;
    }
  }
  return clear / (size - 2 * R5_INSET) ** 2;
}

/** R5: every wool stands out from most of the ground a sheep can rest on. */
export function measureR5(kinds: readonly KindArt[], wools: Readonly<Record<string, string>>): Measurement[] {
  const grounds = kinds.filter((k) => RESTING_GROUNDS.includes(k.kind));
  return Object.entries(wools).flatMap(([wool, colour]) =>
    grounds.flatMap(({ variants }) =>
      variants.map(
        ({ name, pixels }): Measurement => ({
          check: 'R5',
          subject: `${wool} on ${name}`,
          value: woolShare(luminance(colour), pixels),
          floor: R5_MIN_SHARE,
        }),
      ),
    ),
  );
}

/// <reference types="jest" />
/**
 * The app icon is easy to recognise when iOS shows it small (icon run: AC3).
 *
 * Measured on the committed `icon.png`: scaled down by area averaging in linear
 * light, then only the pixels inside iOS's rounded corners count. The floors were
 * frozen before the icon was built. If a drawing misses one, change the drawing
 * and show it to the owner again; never lower a floor.
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { PNG } from 'pngjs';

import { signatures } from '../../assets/icon/manifest.json';
import { contrast, contrastOf, deltaE, lab, luminance, pixelDeltaE, rgb, toPixels } from '../../src/theme/__testutils__/colour';
import type { Pixels } from '../../src/theme/__testutils__/colour';
import { DELTA_E_FLOOR } from '../../src/theme/__testutils__/readability';
import { insideCorners, shrink } from '../iconArt';
import type { Picture } from '../tileCapture';

const INK_FLOOR = 4.5;
const WIDTH_FLOOR = 0.6;
const WOOL_FLOOR = 0.15;
const EYE_FLOOR = 3;
/** ΔE under which a pixel counts as one of the drawing's colours. */
const SAME = 10;
/** 20 pt and 29 pt at 2x. */
const SMALLEST = 40;
const SETTINGS = 58;
/** Only the sheep is looked for above the strip of grass, whose ink line runs the full width. */
const GRASS_TOP = 0.88;

const icon: Picture = PNG.sync.read(readFileSync(join(__dirname, '..', '..', 'assets', 'icon', 'icon.png')));

/** Drops the alpha channel: the icon has none. */
function pixelsOf(p: Picture): Pixels {
  const colours = new Uint8Array(p.width * p.height * 3);
  for (let i = 0; i < colours.length; i++) colours[i] = p.data[((i / 3) | 0) * 4 + (i % 3)];
  return toPixels(colours, p.width);
}
/** The icon at its full size, converted once: a million pixels are slow. */
const full = pixelsOf(icon);

/** Share of the pixels inside the corners that are wool-coloured, on a 40 px icon. */
function woolShare(p: Picture): number {
  const small = pixelsOf(shrink(p, SMALLEST));
  const wool = lab(signatures.wool);
  let [inside, woolly] = [0, 0];
  for (let i = 0; i < SMALLEST * SMALLEST; i++) {
    if (!insideCorners(((i % SMALLEST) + 0.5) / SMALLEST, (Math.floor(i / SMALLEST) + 0.5) / SMALLEST)) continue;
    inside++;
    if (pixelDeltaE(small, i, wool) <= SAME) woolly++;
  }
  return woolly / inside;
}

/** Contrast of the darkest pixel of each eye with the face colour, on a 58 px icon. */
function eyeContrasts(p: Picture): number[] {
  const small = pixelsOf(shrink(p, SETTINGS));
  return signatures.eyes.map(([x, y]) => {
    let darkest = 1;
    for (let i = 0; i < SETTINGS * SETTINGS; i++) {
      const [px, py] = [((i % SETTINGS) + 0.5) / SETTINGS, (Math.floor(i / SETTINGS) + 0.5) / SETTINGS];
      if (Math.hypot(px * 100 - x, py * 100 - y) <= signatures.eyeRadius) darkest = Math.min(darkest, small.luminance[i]);
    }
    return contrastOf(darkest, luminance(signatures.face));
  });
}

/** Width of everything drawn in wool or ink above the grass, as a share of the icon. */
function sheepWidth(): number {
  const colours = [lab(signatures.wool), lab(signatures.ink)];
  let [left, right] = [full.size, 0];
  for (let i = 0; i < full.size * Math.floor(full.size * GRASS_TOP); i++) {
    const x = i % full.size;
    if (x >= left && x < right) continue;
    if (!colours.some((colour) => pixelDeltaE(full, i, colour) <= SAME)) continue;
    left = Math.min(left, x);
    right = Math.max(right, x + 1);
  }
  return (right - left) / full.size;
}

/** The icon blurred: each 64 px square becomes one flat colour. */
function blurred(p: Picture): Picture {
  const blocks = p.width / 64;
  const small = shrink(p, blocks);
  const data = new Uint8Array(p.data.length);
  for (let i = 0; i < p.width * p.height; i++) {
    const from = ((i / p.width / 64) | 0) * blocks + (((i % p.width) / 64) | 0);
    for (let c = 0; c < 4; c++) data[i * 4 + c] = small.data[from * 4 + c];
  }
  return { width: p.width, height: p.height, data };
}

/** The icon with its wool in the yellow of the background. */
function yellowWool(): Picture {
  const wool = lab(signatures.wool);
  const yellow = rgb(signatures.backgrounds[0]);
  const data = Uint8Array.from(icon.data);
  for (let i = 0; i < full.size * full.size; i++) if (pixelDeltaE(full, i, wool) <= SAME) data.set(yellow, i * 4);
  return { ...icon, data };
}

describe('the colours of the drawing stand apart (AC3)', () => {
  it('wool against each yellow of the background', () => {
    const differences = signatures.backgrounds.map((yellow) => deltaE(signatures.wool, yellow));
    expect(differences).toHaveLength(3);
    expect(Math.min(...differences)).toBeGreaterThanOrEqual(DELTA_E_FLOOR);
  });

  it('ink against wool and against the face', () => {
    expect(contrast(signatures.ink, signatures.wool)).toBeGreaterThanOrEqual(INK_FLOOR);
    expect(contrast(signatures.ink, signatures.face)).toBeGreaterThanOrEqual(INK_FLOOR);
  });
});

describe('the committed icon is easy to recognise when small (AC3)', () => {
  it('the sheep fills at least 60% of the width', () => {
    expect(sheepWidth()).toBeGreaterThanOrEqual(WIDTH_FLOOR);
  });

  it('at 40 px, at least 15% of it is wool', () => {
    expect(woolShare(icon)).toBeGreaterThanOrEqual(WOOL_FLOOR);
  });

  it('at 58 px, each eye has at least 3:1 against the face', () => {
    const eyes = eyeContrasts(icon);
    expect(eyes).toHaveLength(2);
    expect(Math.min(...eyes)).toBeGreaterThanOrEqual(EYE_FLOOR);
  });
});

describe('the floors reject a bad icon (AC3)', () => {
  it('blurred: too little wool, and neither eye can be seen', () => {
    const bad = blurred(icon);
    expect(woolShare(bad)).toBeLessThan(WOOL_FLOOR);
    expect(Math.max(...eyeContrasts(bad))).toBeLessThan(EYE_FLOOR);
  });

  it('wool in the background yellow: too little wool', () => {
    expect(woolShare(yellowWool())).toBeLessThan(WOOL_FLOOR);
  });
});

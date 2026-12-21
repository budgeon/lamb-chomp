/// <reference types="jest" />
/**
 * Cosmetic colour tables (coin-shop plan T4): the starters are today's palette
 * (AC7), every catalogue id has a look and vice versa (spec 5.6), and every
 * theme stays readable (AC9).
 *
 * AC9 has two distinctness rules with the same form: within each paddock theme,
 * every pair among grass, tall grass, soil, rock, mud and flowerbed petal must be
 * at least as distinct as the starter theme's least distinct pair, measured once
 * by WCAG 2 contrast ratio (spec) and once by CIE76 ΔE in CIE Lab (plan design
 * note 3: the WCAG floor from the starter is about 1.008:1, nearly vacuous).
 * Every wool must also reach 1.5:1 against every theme's grass, tall grass and
 * soil, both checkerboard shades.
 */
import { ECONOMY } from '../../economy/config';
import type { CosmeticCategory } from '../../economy/config';
import { defaultEquipped } from '../../economy/catalog';
import {
  FENCE_LOOKS,
  PADDOCK_LOOKS,
  SHEEP_LOOKS,
  STARTER_LOOK,
  resolveLook,
} from '../cosmetics';
import type { PaddockLook } from '../cosmetics';
import { palette } from '../palette';

// --- colour maths ----------------------------------------------------------

function rgb(hex: string): [number, number, number] {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) throw new Error(`not a #rrggbb colour: ${hex}`);
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** sRGB channel (0..255) to linear light (WCAG 2 / IEC 61966-2-1). */
function linear(c: number): number {
  const s = c / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

function luminance(hex: string): number {
  const [r, g, b] = rgb(hex).map(linear);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG 2 contrast ratio, 1..21. */
function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** sRGB to CIE Lab (D65 white). */
function lab(hex: string): [number, number, number] {
  const [r, g, b] = rgb(hex).map(linear);
  const x = (0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047;
  const y = 0.2126729 * r + 0.7151522 * g + 0.072175 * b;
  const z = (0.0193339 * r + 0.119192 * g + 0.9503041 * b) / 1.08883;
  const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);
  const [fx, fy, fz] = [f(x), f(y), f(z)];
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

/** CIE76 colour difference: Euclidean distance in Lab. */
function deltaE(a: string, b: string): number {
  const [l1, a1, b1] = lab(a);
  const [l2, a2, b2] = lab(b);
  return Math.hypot(l1 - l2, a1 - a2, b1 - b2);
}

/** The six tile colours a player must tell apart in one paddock theme. */
function tiles(p: PaddockLook): Record<string, string> {
  return {
    grass: p.grass,
    tall: p.tall,
    soil: p.soil,
    rock: palette.rock,
    mud: palette.mud,
    petal: palette.petal,
  };
}

function pairs(p: PaddockLook): [string, string, string, string][] {
  const entries = Object.entries(tiles(p));
  const out: [string, string, string, string][] = [];
  for (let i = 0; i < entries.length; i++) {
    for (let j = i + 1; j < entries.length; j++) {
      out.push([entries[i][0], entries[j][0], entries[i][1], entries[j][1]]);
    }
  }
  return out;
}

const minOver = (p: PaddockLook, metric: (a: string, b: string) => number) =>
  Math.min(...pairs(p).map(([, , a, b]) => metric(a, b)));

const idsOf = (category: CosmeticCategory) =>
  ECONOMY.catalog.filter((c) => c.category === category).map((c) => c.id).sort();

// --- tests -----------------------------------------------------------------

describe('starter looks are today\'s palette (AC7)', () => {
  it('STARTER_LOOK equals the palette colours exactly', () => {
    expect(STARTER_LOOK).toEqual({
      sheep: { wool: palette.wool, face: palette.sheepFace },
      fence: { fence: palette.fence },
      paddock: {
        grass: palette.grass,
        grassAlt: palette.grassAlt,
        tall: palette.tall,
        tallAlt: palette.tallAlt,
        soil: palette.soil,
        soilAlt: palette.soilAlt,
      },
    });
  });

  it('the catalogue starters resolve to STARTER_LOOK itself', () => {
    expect(resolveLook(defaultEquipped(ECONOMY.catalog))).toBe(STARTER_LOOK);
    expect(STARTER_LOOK.sheep).toBe(SHEEP_LOOKS['skin-classic']);
    expect(STARTER_LOOK.fence).toBe(FENCE_LOOKS['fence-timber']);
    expect(STARTER_LOOK.paddock).toBe(PADDOCK_LOOKS['paddock-summer']);
  });
});

describe('coverage (spec 5.6)', () => {
  it.each([
    ['sheep-skin', SHEEP_LOOKS],
    ['fence', FENCE_LOOKS],
    ['paddock', PADDOCK_LOOKS],
  ] as const)('%s: every catalogue id has a look and every look is a catalogue id', (cat, table) => {
    expect(Object.keys(table).sort()).toEqual(idsOf(cat));
  });

  it('every colour is a #rrggbb hex', () => {
    const all = [
      ...Object.values(SHEEP_LOOKS).flatMap((l) => [l.wool, l.face]),
      ...Object.values(FENCE_LOOKS).map((l) => l.fence),
      ...Object.values(PADDOCK_LOOKS).flatMap((l) => Object.values(l)),
    ];
    for (const c of all) expect(c).toMatch(/^#[0-9a-f]{6}$/i);
  });
});

describe('readability (AC9)', () => {
  const starter = PADDOCK_LOOKS['paddock-summer'];
  const wcagFloor = minOver(starter, contrast);
  const deltaFloor = minOver(starter, deltaE);

  it('the starter floors are the plan\'s measured values', () => {
    // Grass vs petal is the starter's least distinct pair by luminance, grass vs
    // tall grass by ΔE (plan design note 3).
    expect(wcagFloor).toBeCloseTo(1.008, 3);
    expect(contrast(starter.grass, palette.petal)).toBe(wcagFloor);
    expect(deltaFloor).toBeCloseTo(23.8, 1);
    expect(deltaE(starter.grass, starter.tall)).toBe(deltaFloor);
  });

  it.each(Object.keys(PADDOCK_LOOKS))(
    '%s: every tile pair has WCAG contrast at least the starter minimum',
    (id) => {
      for (const [n1, n2, a, b] of pairs(PADDOCK_LOOKS[id])) {
        expect({ pair: `${n1}/${n2}`, ok: contrast(a, b) >= wcagFloor }).toEqual({
          pair: `${n1}/${n2}`,
          ok: true,
        });
      }
    },
  );

  it.each(Object.keys(PADDOCK_LOOKS))(
    '%s: every tile pair has CIE76 ΔE at least the starter minimum',
    (id) => {
      for (const [n1, n2, a, b] of pairs(PADDOCK_LOOKS[id])) {
        expect({ pair: `${n1}/${n2}`, ok: deltaE(a, b) >= deltaFloor }).toEqual({
          pair: `${n1}/${n2}`,
          ok: true,
        });
      }
    },
  );

  it.each(Object.keys(SHEEP_LOOKS))(
    '%s: wool reaches 1.5:1 against every paddock\'s grass, tall grass and soil (both shades)',
    (skin) => {
      const wool = SHEEP_LOOKS[skin].wool;
      for (const [paddock, look] of Object.entries(PADDOCK_LOOKS)) {
        for (const [tile, colour] of Object.entries(look)) {
          const ratio = contrast(wool, colour);
          expect({ on: `${paddock}.${tile}`, ok: ratio >= 1.5 }).toEqual({
            on: `${paddock}.${tile}`,
            ok: true,
          });
        }
      }
    },
  );
});

describe('the selection ring stays visible on every skin (spec 2.4)', () => {
  // The ring stays butter yellow on every skin. Luminance contrast cannot be the
  // rule here: Classic Wool itself is only 1.44:1 against butter, and Golden
  // Fleece 1.17:1 (pale gold, plan design note 2). What keeps the ring readable is
  // its hue against the wool, plus its dark under-stroke (RING_EDGE). So every
  // wool must differ from butter by at least the AC9 ΔE floor, the starter
  // paddock's least distinct tile pair (≈ 23.8). Measured: Classic 63.1, Black
  // 88.0, Golden 27.6.
  const deltaFloor = minOver(PADDOCK_LOOKS['paddock-summer'], deltaE);

  it.each(Object.keys(SHEEP_LOOKS))('%s: wool differs from the butter ring by at least the ΔE floor', (skin) => {
    const d = deltaE(SHEEP_LOOKS[skin].wool, palette.butter);
    expect({ skin, ok: d >= deltaFloor }).toEqual({ skin, ok: true });
  });
});

describe('resolveLook (AC7)', () => {
  it('maps each equipped id to its look, returning the constant objects', () => {
    const look = resolveLook({
      'sheep-skin': 'skin-black',
      fence: 'fence-hedge',
      paddock: 'paddock-autumn',
    });
    expect(look.sheep).toBe(SHEEP_LOOKS['skin-black']);
    expect(look.fence).toBe(FENCE_LOOKS['fence-hedge']);
    expect(look.paddock).toBe(PADDOCK_LOOKS['paddock-autumn']);
  });

  it('falls back to the slot\'s starter look for an unknown or wrong-slot id', () => {
    const look = resolveLook({
      'sheep-skin': 'skin-plaid',
      fence: 'paddock-moonlit',
      paddock: 'toString',
    });
    expect(look.sheep).toBe(STARTER_LOOK.sheep);
    expect(look.fence).toBe(STARTER_LOOK.fence);
    expect(look.paddock).toBe(STARTER_LOOK.paddock);

    const mixed = resolveLook({ 'sheep-skin': 'skin-golden', fence: 'nope', paddock: 'paddock-moonlit' });
    expect(mixed.sheep).toBe(SHEEP_LOOKS['skin-golden']);
    expect(mixed.fence).toBe(STARTER_LOOK.fence);
    expect(mixed.paddock).toBe(PADDOCK_LOOKS['paddock-moonlit']);
  });
});

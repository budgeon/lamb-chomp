/// <reference types="jest" />
/**
 * Cosmetic colour tables (coin-shop plan T4): the starters are the palette
 * colours (AC7), every catalogue id has a look and vice versa (spec 5.6), and the
 * tile colours are the ones the drawn tiles were exported with. How far apart the
 * tiles and wools must be is `readability.test.ts`.
 */
import manifest from '../../../assets/tiles/manifest.json';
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
import { palette } from '../palette';
import { deltaE } from '../__testutils__/colour';
import { DELTA_E_FLOOR } from '../__testutils__/readability';

const idsOf = (category: CosmeticCategory) =>
  ECONOMY.catalog.filter((c) => c.category === category).map((c) => c.id).sort();

describe('starter looks are the palette (AC7)', () => {
  it('STARTER_LOOK equals the palette colours exactly', () => {
    expect(STARTER_LOOK).toEqual({
      sheep: { wool: palette.wool, face: palette.sheepFace },
      fence: { fence: palette.fence },
      paddock: {
        id: 'paddock-summer',
        grass: palette.grass,
        tall: palette.tall,
        soil: palette.soil,
        paper: palette.paper,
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
      ...Object.values(PADDOCK_LOOKS).flatMap((l) => [l.grass, l.tall, l.soil, l.paper]),
      ...Object.values(palette),
    ];
    for (const c of all) expect(c).toMatch(/^#[0-9a-f]{6}$/i);
  });
});

describe('the tile colours are the ones the pictures were drawn with (AC9)', () => {
  const { summer, autumn, moonlit, shared } = manifest.signatures;

  it('every paddock look has its own id and the exported grass, tall grass, soil and paper', () => {
    expect(PADDOCK_LOOKS).toEqual({
      'paddock-summer': { id: 'paddock-summer', ...summer },
      'paddock-autumn': { id: 'paddock-autumn', ...autumn },
      'paddock-moonlit': { id: 'paddock-moonlit', ...moonlit },
    });
  });

  it('the palette has the exported rock, mud and flowerbed colours', () => {
    const { rock, mud, petal, petalAlt } = palette;
    expect({ rock, mud, flowerbed: [petal, petalAlt] }).toEqual(shared);
  });
});

describe('the selection ring stays visible on every skin (spec 2.4)', () => {
  // The ring stays butter yellow on every skin. Luminance contrast cannot be the
  // rule here: Classic Wool itself is only 1.44:1 against butter, and Golden
  // Fleece 1.17:1 (pale gold, plan design note 2). What keeps the ring readable is
  // its hue against the wool, plus its dark under-stroke (RING_EDGE). So every
  // wool must differ from butter by at least the readability rule's
  // frozen ΔE floor (≈ 23.8). Measured: Classic 63.1, Black
  // 88.0, Golden 27.6.
  it.each(Object.keys(SHEEP_LOOKS))('%s: wool differs from the butter ring by at least the ΔE floor', (skin) => {
    const d = deltaE(SHEEP_LOOKS[skin].wool, palette.butter);
    expect({ skin, ok: d >= DELTA_E_FLOOR }).toEqual({ skin, ok: true });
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

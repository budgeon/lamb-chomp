/// <reference types="jest" />
/**
 * Cosmetic colour tables (coin-shop plan T4): the starters (AC7), every catalogue id
 * has a look and vice versa (spec 5.6), the tile and wool colours are the ones the
 * pictures were exported with, and the drawn selection ring stays clear under every
 * sheep. How far apart the tiles and wools must be is `readability.test.ts`.
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { PNG } from 'pngjs';

import sheepManifest from '../../../assets/sheep/manifest.json';
import manifest from '../../../assets/tiles/manifest.json';
import { ECONOMY } from '../../economy/config';
import type { CosmeticCategory } from '../../economy/config';
import { defaultEquipped } from '../../economy/catalog';
import { FENCE_IDS } from '../../play/fenceArt';
import { SHEEP_FLEECES, SHEEP_SIZES } from '../../play/sheepArt';
import {
  FENCE_LOOKS,
  PADDOCK_LOOKS,
  SHEEP_LOOKS,
  STARTER_LOOK,
  resolveLook,
} from '../cosmetics';
import { palette } from '../palette';
import { contrast, rgb } from '../__testutils__/colour';
import {
  RING,
  RING_INK_FLOOR,
  RING_VISIBLE_FLOOR,
  nearShare,
  ringInk,
  ringVisible,
} from '../__testutils__/ring';
import type { Picture } from '../__testutils__/ring';

/** A committed sheep picture at 2x. */
const read = (name: string): Picture =>
  PNG.sync.read(readFileSync(join(__dirname, '..', '..', '..', 'assets', 'sheep', `${name}@2x.png`)));

const idsOf = (category: CosmeticCategory) =>
  ECONOMY.catalog.filter((c) => c.category === category).map((c) => c.id).sort();

describe('starter looks (AC7)', () => {
  it('STARTER_LOOK is Classic Wool, Timber Rail and the palette colours exactly', () => {
    expect(STARTER_LOOK).toEqual({
      sheep: { id: 'skin-classic', wool: '#fffaf0' },
      fence: { id: 'fence-timber' },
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

  it('every fence look is the drawn fence of its own id (AC5)', () => {
    expect(FENCE_LOOKS).toEqual(Object.fromEntries(FENCE_IDS.map((id) => [id, { id }])));
  });

  it('every colour is a #rrggbb hex', () => {
    const all = [
      ...Object.values(SHEEP_LOOKS).map((l) => l.wool),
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

describe('the wools are the ones the sheep were drawn with (AC15)', () => {
  it('every sheep look has its own id and the exported wool', () => {
    const { wools } = sheepManifest.signatures;
    expect(SHEEP_LOOKS).toEqual({
      'skin-classic': { id: 'skin-classic', wool: wools['skin-classic'] },
      'skin-black': { id: 'skin-black', wool: wools['skin-black'] },
      'skin-golden': { id: 'skin-golden', wool: wools['skin-golden'] },
    });
  });

  // The rest is shade, curls and ink. Lowest measured: 28.5%, Black thin.
  it.each(SHEEP_FLEECES)('%s: at least 25%% of each body is that wool', (fleece) => {
    const { wool } = SHEEP_LOOKS[`skin-${fleece}`];
    const low = SHEEP_SIZES.map((size) => ({ size, share: nearShare(read(`${fleece}-${size}-body`), wool) }));
    expect(low.filter(({ share }) => !(share >= 0.25))).toEqual([]);
  });
});

// The ring is a yellow band with an ink line on each side. Golden Fleece is nearly
// the same yellow, so the ink is what keeps the ring apart from the wool, and from
// every tile (owner-approved rule, art run 2).
describe('the selection ring stays clear under every sheep (AC16)', () => {
  const { yellow, ink } = sheepManifest.signatures.ring;
  const ring = read('ring');

  it('has ink on both sides of its yellow, all the way round', () => {
    expect(contrast(yellow, ink)).toBeGreaterThanOrEqual(RING_INK_FLOOR);
    const { inner, outer } = ringInk(ring, yellow);
    expect(inner).toBeGreaterThanOrEqual(RING_INK_FLOOR);
    expect(outer).toBeGreaterThanOrEqual(RING_INK_FLOOR);
  });

  it.each(['inner', 'outer'] as const)('rejects a ring with no ink on the %s side', (side) => {
    // The ring's middle line, in pixels at 2x (a cell is 152 px, after 16 and 8 px margins).
    const at = (percent: number, margin: number) => margin + percent * 1.52;
    const bad: Picture = { ...ring, data: Uint8Array.from(ring.data) };
    const [r, g, b] = rgb(ink);
    for (let y = 0; y < ring.height; y++) {
      for (let x = 0; x < ring.width; x++) {
        const dx = (x + 0.5 - at(RING.cx, 16)) / (RING.rx * 1.52);
        const dy = (y + 0.5 - at(RING.cy, 8)) / (RING.ry * 1.52);
        if (Math.hypot(dx, dy) < 1 !== (side === 'inner')) continue;
        const i = (y * ring.width + x) * 4;
        // Erase the ink and the pixels where it blends into the yellow.
        const d = ring.data;
        if (Math.hypot(d[i] - r, d[i + 1] - g, d[i + 2] - b) < 200) bad.data[i + 3] = 0;
      }
    }
    const measured = ringInk(bad, yellow);
    expect(measured[side]).toBeLessThan(RING_INK_FLOOR);
    expect(measured[side === 'inner' ? 'outer' : 'inner']).toBeGreaterThanOrEqual(RING_INK_FLOOR);
  });

  // Lowest measured: 69.7%, Black full, facing left.
  it('at least 65% of its yellow is uncovered at rest, for 9 sheep facing either way', () => {
    const measured = SHEEP_FLEECES.flatMap((fleece) =>
      SHEEP_SIZES.flatMap((size) => {
        const over = ['body', 'head'].map((layer) => read(`${fleece}-${size}-${layer}`));
        return (['left', 'right'] as const).map((side) => ({
          sheep: `${fleece} ${size} ${side}`,
          visible: ringVisible(ring, yellow, over, side === 'right'),
        }));
      }),
    );
    expect(measured).toHaveLength(18);
    expect(measured.filter(({ visible }) => !(visible >= RING_VISIBLE_FLOOR))).toEqual([]);
  });

  it('counts what is covered, mirroring the sheep but not the ring', () => {
    /** The part of a picture left of the middle, or a cover over that part. */
    const leftHalf = (alpha: (i: number) => number): Picture => {
      const data = Uint8Array.from(ring.data);
      for (let i = 0; i < ring.width * ring.height; i++) {
        data[i * 4 + 3] = i % ring.width < ring.width / 2 ? alpha(i) : 0;
      }
      return { ...ring, data };
    };
    const halfRing = leftHalf((i) => ring.data[i * 4 + 3]);
    const cover = leftHalf(() => 255);
    expect(ringVisible(halfRing, yellow, [cover], false)).toBe(0);
    expect(ringVisible(halfRing, yellow, [cover], true)).toBe(1);
    expect(ringVisible(ring, yellow, [cover], false)).toBeLessThan(RING_VISIBLE_FLOOR);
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

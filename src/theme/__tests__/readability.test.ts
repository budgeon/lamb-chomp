/// <reference types="jest" />
/**
 * The readability rule on the committed tile pictures (AC9, AC10): a player can
 * tell the kinds apart, and every wool stands out from the ground.
 *
 * Measured on the @2x files, cropped to the 152 px cell, each piece laid over its
 * themed soil and the paper colour. R1 to R4 use the whole cell. R5 is measured on
 * the central area, 8 px cut from each side (R5_INSET), with the 85% floor: the
 * pale paper at the edge is the grid line, not the tile, and is always close to
 * Golden wool. The figures approved in the spec were measured this way.
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { PNG } from 'pngjs';

import manifest from '../../../assets/tiles/manifest.json';
import { GROUND_KEYS, PIECE_KEYS, TILE } from '../../play/tiles';
import { PADDOCK_LOOKS, SHEEP_LOOKS } from '../cosmetics';
import { contrast, deltaE, rgb } from '../__testutils__/colour';
import {
  CONTRAST_FLOOR,
  DELTA_E_FLOOR,
  R2_DELTA_E,
  R2_MIN_SHARE,
  R3_MIN_SHARE,
  R5_INSET,
  R5_MIN_SHARE,
  WOOL_FLOOR,
  failures,
  flatten,
  measureR1,
  measureR2,
  measureR3,
  measureR4,
  measureR5,
} from '../__testutils__/readability';
import type { KindArt, TileKind } from '../__testutils__/readability';

const TILES = join(__dirname, '..', '..', '..', 'assets', 'tiles');
const SCALE = 2;
const CELL = { left: TILE.left * SCALE, top: TILE.top * SCALE, size: TILE.cell * SCALE };

const PADDOCKS = ['summer', 'autumn', 'moonlit'] as const;
type Paddock = (typeof PADDOCKS)[number];

const WOOLS = Object.fromEntries(Object.entries(SHEEP_LOOKS).map(([id, look]) => [id, look.wool]));

const read = (name: string) => PNG.sync.read(readFileSync(join(TILES, `${name}@${SCALE}x.png`)));

/** The six kinds a player must tell apart in one paddock, with every variant. */
function loadKinds(paddock: Paddock): KindArt[] {
  const colours = manifest.signatures[paddock];
  const { rock, mud, flowerbed } = manifest.signatures.shared;
  const soil = read(`${paddock}-soil-0`);
  const ground = (kind: 'grass' | 'tall' | 'soil'): KindArt => ({
    kind,
    signatures: [colours[kind]],
    variants: GROUND_KEYS.filter((key) => key.startsWith(`${kind}-`)).map((key) => ({
      name: `${paddock}-${key}`,
      pixels: flatten([read(`${paddock}-${key}`)], rgb(colours.paper), CELL),
    })),
  });
  const piece = (kind: 'rock' | 'mud' | 'flowerbed', signatures: string[]): KindArt => ({
    kind,
    signatures,
    variants: PIECE_KEYS.filter((key) => key.startsWith(kind)).map((key) => ({
      name: `${paddock}-${key}`,
      pixels: flatten([soil, read(key)], rgb(colours.paper), CELL),
    })),
  });
  return [
    ground('grass'),
    ground('tall'),
    ground('soil'),
    piece('rock', [rock]),
    piece('mud', [mud]),
    piece('flowerbed', flowerbed),
  ];
}

const KINDS: Record<Paddock, KindArt[]> = {
  summer: loadKinds('summer'),
  autumn: loadKinds('autumn'),
  moonlit: loadKinds('moonlit'),
};

/** The same paddock with one kind replaced. */
const withKind = (kinds: KindArt[], kind: TileKind, change: Partial<KindArt>) =>
  kinds.map((k) => (k.kind === kind ? { ...k, ...change } : k));

describe('the floors', () => {
  it('are the lowest values of the flat colours the drawn tiles replaced', () => {
    const [grass, tall, petal] = ['#6fbd4b', '#2f8a3a', '#f58aae'];
    expect(deltaE(grass, tall)).toBeCloseTo(DELTA_E_FLOOR, 3);
    expect(contrast(grass, petal)).toBeCloseTo(CONTRAST_FLOOR, 5);
  });

  it('are the approved numbers', () => {
    expect({ DELTA_E_FLOOR, CONTRAST_FLOOR, WOOL_FLOOR }).toEqual({
      DELTA_E_FLOOR: 23.779,
      CONTRAST_FLOOR: 1.00801,
      WOOL_FLOOR: 1.5,
    });
    expect({ R2_MIN_SHARE, R2_DELTA_E, R3_MIN_SHARE, R5_MIN_SHARE, R5_INSET }).toEqual({
      R2_MIN_SHARE: 0.125,
      R2_DELTA_E: 10,
      R3_MIN_SHARE: 0.4,
      R5_MIN_SHARE: 0.85,
      R5_INSET: 8,
    });
  });
});

describe('the drawn tiles are readable (AC9)', () => {
  it('covers every paddock in the Shop', () => {
    expect(PADDOCKS.map((p) => `paddock-${p}`).sort()).toEqual(Object.keys(PADDOCK_LOOKS).sort());
  });

  // The counts make sure no kind, variant or wool drops out of a check:
  // 3 grass, 2 tall grass, 4 soil, 2 rock, 1 mud and 1 flowerbed drawing.
  describe.each(PADDOCKS)('%s', (paddock) => {
    const kinds = KINDS[paddock];

    it('R1: the signature colours are far enough apart', () => {
      const measured = measureR1(kinds);
      expect(measured).toHaveLength(2 * 20); // 10 pairs, plus 5 for each flowerbed red
      expect(failures(measured)).toEqual([]);
    });

    it('R2: each signature colour is really in the picture', () => {
      const measured = measureR2(kinds);
      expect(measured).toHaveLength(13);
      expect(failures(measured)).toEqual([]);
    });

    it('R3: enough of the cell differs between every two kinds', () => {
      const measured = measureR3(kinds);
      expect(measured).toHaveLength(67);
      expect(failures(measured)).toEqual([]);
    });

    it('R4: every wool stands out from grass, tall grass and soil', () => {
      const measured = measureR4(kinds, WOOLS);
      expect(measured).toHaveLength(3 * (3 + 9));
      expect(failures(measured)).toEqual([]);
    });

    it('R5: every wool stands out from most of the grass and soil', () => {
      const measured = measureR5(kinds, WOOLS);
      expect(measured).toHaveLength(3 * 7);
      expect(failures(measured)).toEqual([]);
    });
  });
});

describe('the rule rejects the first Black Sheep wool (AC14, #50)', () => {
  it('#3b3f5c fails R4 on Moonlit and Autumn tall grass, and nowhere else', () => {
    const wools = { 'first black': '#3b3f5c' };
    const failed = PADDOCKS.flatMap((paddock) =>
      failures([...measureR4(KINDS[paddock], wools), ...measureR5(KINDS[paddock], wools)]).map(
        ({ check, subject, value }) => ({ paddock, check, subject, value: Number(value.toFixed(3)) }),
      ),
    );
    const subject = 'first black on tall';
    expect(failed).toEqual([
      { paddock: 'autumn', check: 'R4 signature', subject, value: 1.495 },
      { paddock: 'moonlit', check: 'R4 signature', subject, value: 1.419 },
    ]);
  });
});

describe('the rule rejects bad tiles (AC10)', () => {
  const grass = KINDS.summer.find((k) => k.kind === 'grass')!;

  it('tall grass drawn as grass fails R1 and R3', () => {
    const bad = withKind(KINDS.summer, 'tall', { signatures: grass.signatures, variants: grass.variants });
    const pair = `grass ${grass.signatures[0]} / tall ${grass.signatures[0]}`;
    expect(failures(measureR1(bad)).map((f) => [f.check, f.subject])).toEqual([
      ['R1 deltaE', pair],
      ['R1 contrast', pair],
    ]);
    // Every grass drawing against every "tall grass" drawing, and nothing else.
    expect(failures(measureR3(bad)).map((f) => f.subject)).toEqual(
      grass.variants.flatMap((a) => grass.variants.map((b) => `${a.name} / ${b.name}`)),
    );
  });

  it('a signature colour that is not in the picture fails R2', () => {
    const bad = withKind(KINDS.summer, 'grass', { signatures: ['#ff00ff'] });
    expect(failures(measureR2(bad)).map((f) => f.subject)).toEqual(grass.variants.map((v) => v.name));
  });

  it('wool in the grass colour fails R4 and R5', () => {
    const wools = { bad: grass.signatures[0] };
    const onGrass = grass.variants.map((v) => `bad on ${v.name}`);
    const r4 = failures(measureR4(KINDS.summer, wools));
    expect(r4.filter((f) => f.check === 'R4 signature').map((f) => f.subject)).toContain('bad on grass');
    expect(r4.filter((f) => f.check === 'R4 average').map((f) => f.subject)).toEqual(
      expect.arrayContaining(onGrass),
    );
    expect(failures(measureR5(KINDS.summer, wools)).map((f) => f.subject)).toEqual(
      expect.arrayContaining(onGrass),
    );
  });

  it('the first Moonlit dark blade, #17595f, fails R4 with Black Sheep only', () => {
    const bad = withKind(KINDS.moonlit, 'tall', { signatures: ['#17595f'] });
    const failed = failures(measureR4(bad, WOOLS));
    expect(failed.map((f) => [f.check, f.subject])).toEqual([['R4 signature', 'skin-black on tall']]);
    expect(failed[0].value).toBeCloseTo(1.389, 3);
  });
});

/// <reference types="jest" />
/**
 * The written-out picture table (AC2): every paddock in the catalogue has every
 * ground drawing, every piece resolves, and each entry points to its own file.
 * Jest turns `require('x.png')` into `{ testUri: '…/x.png' }`.
 */
import { defaultEquipped } from '../../economy/catalog';
import { ECONOMY } from '../../economy/config';
import { GROUND_KEYS, PIECE_KEYS } from '../../play/tiles';
import { resolveLook } from '../cosmetics';
import { GROUND_IMAGES, PIECE_IMAGES } from '../tileImages';

const fileOf = (source: unknown) => (source as { testUri: string }).testUri.split('assets/tiles/')[1];
const filesOf = (table: object) =>
  Object.fromEntries(Object.entries(table).map(([key, source]) => [key, fileOf(source)]));

const PADDOCK_IDS = ECONOMY.catalog.filter((c) => c.category === 'paddock').map((c) => c.id);

describe('tile pictures (AC2)', () => {
  it('has a set for exactly the paddocks in the catalogue', () => {
    expect(PADDOCK_IDS).toHaveLength(3);
    expect(Object.keys(GROUND_IMAGES).sort()).toEqual([...PADDOCK_IDS].sort());
  });

  it.each(Object.entries(GROUND_IMAGES))('%s: each ground drawing is its own file', (id, table) => {
    const paddock = id.replace('paddock-', '');
    expect(GROUND_KEYS).toHaveLength(9);
    expect(filesOf(table)).toEqual(
      Object.fromEntries(GROUND_KEYS.map((key) => [key, `${paddock}-${key}.png`])),
    );
  });

  it('each piece is its own file', () => {
    expect(PIECE_KEYS).toHaveLength(5);
    expect(filesOf(PIECE_IMAGES)).toEqual(
      Object.fromEntries(PIECE_KEYS.map((key) => [key, `${key}.png`])),
    );
  });

  it.each(['paddock-unknown', 'toString', 'fence-hedge'])(
    'the unknown paddock id %s shows the Summer pictures',
    (paddock) => {
      const { id } = resolveLook({ ...defaultEquipped(ECONOMY.catalog), paddock }).paddock;
      expect(fileOf(GROUND_IMAGES[id]['grass-0'])).toBe('summer-grass-0.png');
    },
  );
});

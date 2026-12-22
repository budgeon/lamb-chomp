/// <reference types="jest" />
/**
 * The written-out sheep picture table (AC1): every fleece in the catalogue has every
 * layer in every size, and each entry points to its own file. Jest turns
 * `require('x.png')` into `{ testUri: '…/x.png' }`.
 */
import { defaultEquipped } from '../../economy/catalog';
import { ECONOMY } from '../../economy/config';
import { SHEEP_DRAWINGS } from '../../play/sheepArt';
import { resolveLook } from '../cosmetics';
import { RING_IMAGE, SHADOW_IMAGES, SHEEP_IMAGES } from '../sheepImages';

const fileOf = (source: unknown) => (source as { testUri: string }).testUri.split('assets/sheep/')[1];

/** [the drawing an entry should show, the file it points to], for the whole table. */
const entries: [string, string][] = [
  ...Object.entries(SHEEP_IMAGES).flatMap(([id, sizes]) =>
    Object.entries(sizes).flatMap(([size, layers]) =>
      Object.entries(layers).map(([layer, source]): [string, string] => [
        `${id.replace('skin-', '')}-${size}-${layer}`,
        fileOf(source),
      ]),
    ),
  ),
  ...Object.entries(SHADOW_IMAGES).map(([size, source]): [string, string] => [
    `shadow-${size}`,
    fileOf(source),
  ]),
  ['ring', fileOf(RING_IMAGE)],
];

describe('sheep pictures (AC1)', () => {
  it('has a set for exactly the sheep in the catalogue', () => {
    const ids = ECONOMY.catalog.filter((c) => c.category === 'sheep-skin').map((c) => c.id);
    expect(ids).toHaveLength(3);
    expect(Object.keys(SHEEP_IMAGES).sort()).toEqual(ids.sort());
  });

  it('has all 31 drawings, each its own file', () => {
    expect(entries).toHaveLength(31);
    expect(entries.map(([name]) => name).sort()).toEqual([...SHEEP_DRAWINGS].sort());
    expect(entries.map(([, file]) => file)).toEqual(entries.map(([name]) => `${name}.png`));
  });

  it.each(['skin-unknown', 'toString', 'fence-hedge'])(
    'the unknown sheep id %s shows the Classic pictures',
    (skin) => {
      const { id } = resolveLook({ ...defaultEquipped(ECONOMY.catalog), 'sheep-skin': skin }).sheep;
      expect(fileOf(SHEEP_IMAGES[id].thin.body)).toBe('classic-thin-body.png');
    },
  );
});

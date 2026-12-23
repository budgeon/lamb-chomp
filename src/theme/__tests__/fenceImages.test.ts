/// <reference types="jest" />
/**
 * The written-out fence picture table (AC5, AC20): every part has its own file,
 * and every fence is built only from its own parts. Jest turns `require('x.png')`
 * into `{ testUri: '…/x.png' }`.
 */
import { ECONOMY } from '../../economy/config';
import { FENCE_IDS, FENCE_PARTS, fenceLayout, fenceSwatch } from '../../play/fenceArt';
import type { FencePart } from '../../play/fenceArt';
import { FENCE_IMAGES } from '../fenceImages';

const fileOf = (part: FencePart) =>
  (FENCE_IMAGES[part] as unknown as { testUri: string }).testUri.split('assets/fences/')[1];

describe('fence pictures (AC5)', () => {
  it('has all 23 parts, each its own file', () => {
    const parts = Object.keys(FENCE_IMAGES) as FencePart[];
    expect(parts).toHaveLength(23);
    expect([...parts].sort()).toEqual(Object.keys(FENCE_PARTS).sort());
    expect(parts.map(fileOf)).toEqual(parts.map((part) => `${part}.png`));
  });

  it('draws exactly the fences in the catalogue', () => {
    const ids = ECONOMY.catalog.filter((c) => c.category === 'fence').map((c) => c.id);
    expect(ids).toHaveLength(3);
    expect([...FENCE_IDS].sort()).toEqual(ids.sort());
  });

  it.each([
    ['fence-timber', 'timber-', 6],
    ['fence-picket', 'picket-', 9],
    ['fence-hedge', 'hedge-', 8],
  ] as const)('%s shows only its own files, and all of them', (id, prefix, count) => {
    const { back, front } = fenceLayout(id, 5 * 65, 5 * 65, 2);
    const files = new Set([...back, ...front].map(({ part }) => fileOf(part)));
    expect(files.size).toBe(count);
    for (const file of files) expect(file.startsWith(prefix)).toBe(true);
    for (const { part } of fenceSwatch(id, 32)) expect(files).toContain(fileOf(part));
  });
});

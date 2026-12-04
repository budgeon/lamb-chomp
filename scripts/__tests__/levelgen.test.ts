/// <reference types="jest" />
/**
 * The generator's fast fill check must give the same answer as the production
 * solver: fitsWithin(rows, d) === (solve(level, { maxDepth: d }) !== null).
 * Checked on every shipped one-sheep level at depths par - 1 and par (two-sheep
 * levels fall back to solve() inside fitsWithin, so they prove nothing here).
 */
import { LEVELS, parseLevel, solve } from '../../src/game';
import { fitsWithin } from '../levelgen';

const oneSheep = LEVELS.filter((l) => parseLevel(l).sheep.length === 1);

describe('fitsWithin', () => {
  it('covers the one-sheep levels, World 2 included', () => {
    expect(oneSheep.filter((l) => l.id.startsWith('w2-'))).toHaveLength(19);
  });

  it.each(oneSheep.map((l) => [l.id, l] as const))('%s: matches solve() at par - 1 and par', (_id, level) => {
    for (const depth of [level.par - 1, level.par]) {
      expect(fitsWithin(level.rows, depth)).toBe(solve(level, { maxDepth: depth }) !== null);
    }
    expect(fitsWithin(level.rows, level.par)).toBe(true);
    expect(fitsWithin(level.rows, level.par - 1)).toBe(false);
  });
});

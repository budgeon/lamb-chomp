/// <reference types="jest" />
/**
 * The generator's fast fill check must give the same answer as the production
 * solver: fitsWithin(rows, d) === (solve(level, { maxDepth: d }) !== null).
 * Checked on every shipped one-sheep level at depths par - 1 and par. Two-sheep
 * levels use the two-sheep search (twoSheepPar), checked the same way below,
 * and its full state-space walk (analyseTwoSheep) must match analyse().
 */
import { LEVELS, parseLevel, solve } from '../../src/game';
import { analyse, analyseTwoSheep, fitsWithin, twoSheepPar } from '../levelgen';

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

const twoSheep = LEVELS.filter((l) => parseLevel(l).sheep.length === 2);

describe('two-sheep search', () => {
  it('covers the two-sheep levels', () => {
    expect(twoSheep.length).toBeGreaterThanOrEqual(2);
  });

  it.each(twoSheep.map((l) => [l.id, l] as const))('%s: twoSheepPar and fitsWithin match solve()', (_id, level) => {
    expect(twoSheepPar(level.rows, level.par + 2)).toBe(level.par);
    expect(twoSheepPar(level.rows, level.par - 1)).toBeNull();
    for (const depth of [level.par - 1, level.par]) {
      expect(fitsWithin(level.rows, depth)).toBe(solve(level, { maxDepth: depth }) !== null);
    }
  });

  // field-06 has rocks only; w5-14 adds tall grass and flowerbeds, so it also
  // covers the tall-grass masks and the trample flag behind deadStates and trapMoves.
  it.each(['field-06', 'w5-14'])('%s: analyseTwoSheep walks the same state graph as analyse()', (id) => {
    const level = LEVELS.find((l) => l.id === id);
    if (!level) throw new Error(`${id} missing`);
    const a = analyse(level, 3_000_000);
    const b = analyseTwoSheep(level, 3_000_000);
    for (const k of ['par', 'parSolutions', 'states', 'deadStates', 'optimalMoves', 'trapMoves', 'capped'] as const) {
      expect(b[k]).toBe(a[k]);
    }
    expect(b.solution).toHaveLength(level.par);
  }, 60_000);
});

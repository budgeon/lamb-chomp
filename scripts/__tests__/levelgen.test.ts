/// <reference types="jest" />
/**
 * The generator's fast fill check must give the same answer as the production
 * solver: fitsWithin(rows, d) === (solve(level, { maxDepth: d }) !== null).
 * Checked on every shipped one-sheep level at depths par - 1 and par. Two-sheep
 * levels use the two-sheep search (twoSheepPar), checked the same way below,
 * and its full state-space walk (analyseTwoSheep) must match analyse().
 */
import { LEVELS, parseLevel, solve } from '../../src/game';
import {
  analyse,
  analyseTwoSheep,
  evaluate,
  fitsWithin,
  generateBoard,
  nearDuplicateLegend,
  rng,
  scoreOf,
  twoSheepPar,
  type BandSpec,
  type Candidate,
  type WorldSpec,
  WORLDS,
} from '../levelgen';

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

describe('mud', () => {
  // A minimal one-sheep mud world: only mud must matter, and every other check is switched off.
  const band: BandSpec = {
    name: 'M',
    sizes: [[5, 5]],
    rocks: [0, 1],
    walk: [3, 6],
    par: [4, 8],
    fill: 0.9,
    minCoverage: 0,
    minRockShare: 0,
    mud: [2, 3],
    count: 1,
    pool: 1,
    maxAttempts: 1,
  };
  const world: WorldSpec = { world: 'mud', seed: 1, sheep: 1, mustMatter: ['m'], nearDuplicate: 0.86, bands: [band] };
  const mudIn = (rows: string[]) => rows.join('').split('m').length - 1;

  it('a mud band places between its min and max mud cells', () => {
    const counts: number[] = [];
    for (let seed = 0; seed < 40; seed++) {
      const rows = generateBoard(world, band, rng(seed));
      if (rows) counts.push(mudIn(rows));
    }
    expect(counts.length).toBeGreaterThanOrEqual(30);
    for (const n of counts) {
      expect(n).toBeGreaterThanOrEqual(2);
      expect(n).toBeLessThanOrEqual(3);
    }
    expect(counts).toContain(2);
    expect(counts).toContain(3);
  });

  it('a band without mud draws the same boards as before mud existed', () => {
    const { mud: _mud, ...noMud } = band;
    const boards = [1, 2, 3, 4, 5].map((seed) => generateBoard(world, noMud, rng(seed)));
    expect(boards).toEqual([
      ['ggggg', 'g..gg', 'g..Sg', 'g..gg', 'ggggg'],
      ['ggggg', 'ggSgg', 'g...g', 'g...g', 'gg.gg'],
      ['gg...', 'gg...', 'gS...', '.g...', 'gg...'],
      ['ggggg', 'Sgggg', 'g...g', 'g...g', 'ggggg'],
      ['.....', '#....', 'g.ggg', 'Sgggg', 'ggggg'],
    ]);
  });

  it('accepts a board whose mud changes par, counting the mud that matters', () => {
    // Without the mud at (0, 3) the field cannot be cleared at all.
    const rows = ['ggSgg', 'g....', 'g....', 'mg.gg', 'gggg.'];
    const { cand, reason } = evaluate(world, band, rows, 3_000_000);
    expect(reason).toBeUndefined();
    expect(cand).toMatchObject({ par: 6, parWithout: null, mudCells: 1, mudThatMatter: 1 });
  });

  it('rejects a board whose only component is mud that changes nothing', () => {
    // Par is 6 with or without the mud; with the check gone this board would be accepted.
    const rows = ['ggggg', 'g...g', 'Sgggg', 'm...g', 'ggggg'];
    expect(evaluate(world, band, rows, 3_000_000)).toEqual({ reason: 'component does not matter' });
  });

  it('rejects mud that does nothing on its own under minMudShare', () => {
    // Removing all mud makes the field unsolvable, but only the mud at (2, 2) matters on its own; (0, 4) does not.
    const rows = ['ggggg', 'g.g..', 'g.mSg', 'g....', 'm....'];
    expect(evaluate(world, band, rows, 3_000_000).cand).toMatchObject({ mudCells: 2, mudThatMatter: 1 });
    expect(evaluate(world, { ...band, minMudShare: 1 }, rows, 3_000_000)).toEqual({ reason: 'mud that does nothing' });
  });

  describe('score term', () => {
    const base: Omit<Candidate, 'score' | 'id'> = {
      band: 'M',
      seed: 0,
      bandIndex: 0,
      attempt: 0,
      width: 5,
      height: 5,
      rows: [],
      par: 6,
      solution: [],
      parSolutions: 2,
      parSolutionsCapped: false,
      states: 100,
      deadStates: 10,
      deadRatio: 0.1,
      trapRate: 0.2,
      coverage: 0.8,
      grassCells: 16,
      rocks: 1,
      parWithout: 5,
      rocksThatMatter: 1,
      tallCells: 0,
      tallThatMatter: 0,
      mudCells: 2,
      mudThatMatter: 1,
    };

    it('scores a higher share of mud that matters higher', () => {
      expect(scoreOf({ ...base, mudThatMatter: 2 })).toBeGreaterThan(scoreOf({ ...base, mudThatMatter: 1 }));
    });

    it('scores a bigger par gap without mud higher, whichever way par moves', () => {
      expect(scoreOf({ ...base, parWithout: 4 })).toBeGreaterThan(scoreOf({ ...base, parWithout: 5 }));
      expect(scoreOf({ ...base, parWithout: 8 })).toBeGreaterThan(scoreOf({ ...base, parWithout: 7 }));
    });
  });
});

describe('nearDuplicateLegend', () => {
  const count = (text: string, word: string) => text.split(new RegExp(`\\b${word}\\b`)).length - 1;

  it('names both World 4 thresholds and the bands that use each', () => {
    const legend = nearDuplicateLegend(WORLDS.w4);
    expect(legend).toMatch(/86% and up for E and A\b/);
    expect(legend).toMatch(/over 80% for B, N, U and D$/);
    for (const band of ['E', 'A', 'B', 'N', 'U', 'D']) expect(count(legend, band)).toBe(1);
  });

  it('gives World 5 its one threshold with no band split', () => {
    const legend = nearDuplicateLegend(WORLDS.w5);
    expect(legend).toContain('over 80%');
    expect(legend).not.toContain('86%');
    expect(legend).not.toContain(' for ');
    for (const band of WORLDS.w5.bands) expect(count(legend, band.name)).toBe(0);
  });
});

/// <reference types="jest" />
/// <reference types="node" />
import * as fs from 'fs';
import * as path from 'path';

import { PROTOTYPE_IDS, levelById } from '../__testutils__/levels';
import { CHECK_SOLUTIONS, loadPrototype, parseSolution } from '../__testutils__/prototype';
import { LEVELS, grassRemaining, isCleared, parseLevel, rateClear, slide } from '../index';

/** World 1 par solutions, from scripts/levelgen.ts (.delivery/candidates/world1.json). */
const WORLD1_SOLUTIONS: [string, string][] = [
  ['w1-03', 'L U R D L'],
  ['w1-04', 'D L U R D L'],
  ['w1-05', 'R U L D R U'],
  ['w1-06', 'D L U R D L U'],
  ['w1-07', 'D L R U L D R'],
  ['w1-08', 'U R U L D R U'],
  ['w1-09', 'U L D R U R D L'],
  ['w1-10', 'U D R U R D L U'],
  ['w1-11', 'L U D R U R D L U'],
  ['w1-12', 'L R D L D U R U L'],
  ['w1-13', 'D L D U L D R U R D'],
  ['w1-14', 'U D R L U R U L D R'],
  ['w1-15', 'R D U R L D R U D L U'],
  ['w1-16', 'R D U L R D L U R U L D'],
  ['w1-17', 'U R L U D R U L D U R D'],
  ['w1-18', 'D U R D R L U R D L D U L'],
  ['w1-19', 'U D L R D U L U R D L D R'],
  ['w1-20', 'U R U D L D R U L U R D U R'],
];

/** World 2 par solutions, from scripts/levelgen.ts (.delivery/candidates/world2.json). */
const WORLD2_SOLUTIONS: [string, string][] = [
  ['w2-02', 'L D R U L R'],
  ['w2-03', 'U R L U D R U'],
  ['w2-04', 'L R U L D R L U'],
  ['w2-05', 'R L D R U L R L'],
  ['w2-06', 'L D U D R U L R L'],
  ['w2-07', 'U D U R D U L D R'],
  ['w2-08', 'L U R U D L U R L D'],
  ['w2-09', 'L D U L R D L U R D'],
  ['w2-10', 'D U L R L R D L D R L'],
  ['w2-11', 'U D U L R L D R U L U'],
  ['w2-12', 'U D L U R L D U R D L'],
  ['w2-13', 'U D U L U L R D L U R U'],
  ['w2-14', 'R L U D U R D R D U L D'],
  ['w2-15', 'D R L U R D U L D R U D'],
  ['w2-16', 'R L U D U R D U L D R L U'],
  ['w2-17', 'L D U D R L U R D R U R U D'],
  ['w2-18', 'R L U D R U L R D L U R D U'],
  ['w2-19', 'R L U D U R D U D L D U D L R'],
  ['w2-20', 'U D U R D R L U D R U L U D U L'],
];

/** World 3 par solutions, from scripts/levelgen.ts (.delivery/candidates/w3-{early,mid,late}.json). */
const WORLD3_SOLUTIONS: [string, string][] = [
  ['w3-02', 'U L D R U L'],
  ['w3-03', 'U L D R U L'],
  ['w3-04', 'R D U L D R U'],
  ['w3-05', 'U L U R D L D'],
  ['w3-06', 'R D R L U R D L'],
  ['w3-07', 'L U R L D R U L'],
  ['w3-08', 'D L R U L U R D L'],
  ['w3-09', 'L U D R L R U L U'],
  ['w3-10', 'U L R U L L D R D L'],
  ['w3-11', 'R U L D R U R D L U'],
  ['w3-12', 'L D U D R U L U R U L'],
  ['w3-13', 'L R L D U D R D U U L D'],
  ['w3-14', 'L R D R L U R U L L L R L'],
  ['w3-15', 'U U D U L D R L U R L D R U'],
  ['w3-16', 'U D U L D R D L U D R U L D R'],
  ['w3-17', 'D U D R L U U R D D U U L D D R'],
  ['w3-18', 'L L R D L R U D L U D R U L D U'],
  ['w3-19', 'U U U R L D D R U L D U D L U R L'],
  ['w3-20', 'U D R U L D L D U R D L R D L U D'],
];

/** World 4 par solutions, from scripts/levelgen.ts (.delivery/candidates/world4.json, regenerations 0 and 1). */
const WORLD4_SOLUTIONS: [string, string][] = [
  ['w4-02', 'L R D U L D R'],
  ['w4-03', 'L U D R U L D'],
  ['w4-04', 'U D R L U R U L'],
  ['w4-05', 'L R U L D L U R'],
  ['w4-06', 'D U L R U L R D L'],
  ['w4-07', 'D U R D U L D L U'],
  ['w4-08', 'D D U L U R D L U L'],
  ['w4-09', 'L U D L U L D R R U'],
  ['w4-10', 'R R L L D U R U L D R'],
  ['w4-11', 'R L R U D L U L D L U'],
  ['w4-12', 'R L U R D L U L D U R D'],
  ['w4-13', 'U R U D L R L D R U L R L'],
  ['w4-14', 'U D U L L D R D U D L U D U'],
  ['w4-16', 'D U R D R L R U L R L U D U'],
  ['w4-17', 'L R D D L U R U D U L D U D R'],
  ['w4-18', 'R R L R U L R L D R L U R L U R'],
  ['w4-19', 'U R L D L U L U R D D R U L L L U'],
  ['w4-20', 'L R L U D R U L D R U L U R D R U L'],
];

/**
 * World 5 par solutions (two sheep), from scripts/levelgen.ts (.delivery/candidates/world5.json). Moves are sheep then
 * direction, with sheep in scan (prototype) order.
 */
const WORLD5_SOLUTIONS: [string, string][] = [
  ['w5-02', '0U 0R 1U 1R 1D 1L 1U'],
  ['w5-03', '1D 0R 0D 1R 1U 0L 0U 0R'],
  ['w5-04', '0U 1L 1U 0R 1R 1D 1L 0D'],
  ['w5-05', '0D 0R 0D 0L 0U 0R 1U 1R 1D'],
  ['w5-06', '0L 0D 1L 0U 1U 1R 1D 0R 1L'],
  ['w5-07', '0R 1U 1R 0U 0L 1D 0R 1U 1L 1D'],
  ['w5-08', '0R 0L 0D 0R 0U 0L 0D 1L 1R 1U'],
  ['w5-09', '0U 1U 0R 0D 0U 1D 1L 1U 1R 0R 1D'],
  ['w5-10', '0D 0R 0U 0D 1R 1U 0L 0U 0R 0D 0U 0L'],
  ['w5-11', '0U 0L 0D 0D 0R 0D 0L 1R 0U 1U 1R'],
  ['w5-12', '1U 1R 1D 1D 1R 0D 1L 1U 0R 0U 0L 0D'],
  ['w5-13', '0L 1L 0D 1R 1U 1L 1D 0R 0U 1R 1R 0D 0L'],
  ['w5-14', '0L 1D 1L 1U 1R 0D 1L 1D 1R 0U 0R 0L 0R'],
  ['w5-16', '1U 1L 1U 1R 0U 0D 0L 1U 1D 0R 0U 0L 0D 0U'],
  ['w5-17', '0R 1U 1D 0D 0L 0U 0D 1L 0U 0R 0D 1U 1R 0D 1D'],
  ['w5-18', '0L 0R 0L 0U 1U 1L 1D 0R 0U 0D 0L 0U 0D 0U 0L 0R'],
  ['w5-19', '0R 0L 0U 0R 0R 0L 0U 1U 0L 0D 1R 1D 1L 1U 0R 1R 0U'],
  ['w5-20', '0R 0D 0U 0D 0R 1R 1D 1U 1R 0U 0L 0U 1D 1L 1U 1D 1U'],
];

/** Every shipped level with a stored par solution: the prototype fields (tools/check.js) and Worlds 1-5. */
const GOLDEN: [string, string][] = [
  ...PROTOTYPE_IDS.map((id, i) => [id, CHECK_SOLUTIONS[i]] as [string, string]),
  ...WORLD1_SOLUTIONS,
  ...WORLD2_SOLUTIONS,
  ...WORLD3_SOLUTIONS,
  ...WORLD4_SOLUTIONS,
  ...WORLD5_SOLUTIONS,
];

/**
 * Play order (briefs, 2, 4, 7, 18 and 19 Dec 2026): World 1, World 2 (opened by field-03), World 3 (opened by field-04),
 * World 4 (opened by field-05, with field-07 at slot 15), World 5 (opened by field-06, with field-08 at slot 15).
 */
const PLAY_ORDER = [
  'field-01',
  'field-02',
  ...WORLD1_SOLUTIONS.map(([id]) => id),
  'field-03',
  ...WORLD2_SOLUTIONS.map(([id]) => id),
  'field-04',
  ...WORLD3_SOLUTIONS.map(([id]) => id),
  'field-05',
  ...WORLD4_SOLUTIONS.slice(0, 13).map(([id]) => id),
  'field-07',
  ...WORLD4_SOLUTIONS.slice(13).map(([id]) => id),
  'field-06',
  ...WORLD5_SOLUTIONS.slice(0, 13).map(([id]) => id),
  'field-08',
  ...WORLD5_SOLUTIONS.slice(13).map(([id]) => id),
];

describe('golden replay of tools/check.js solutions', () => {
  it('uses the same solutions as tools/check.js', () => {
    const check = fs.readFileSync(path.resolve(__dirname, '../../../tools/check.js'), 'utf8');
    const m = check.match(/const sols=(\[[^\]]*\])/);
    expect(m).not.toBeNull();
    expect(JSON.parse(m![1])).toEqual(CHECK_SOLUTIONS);
  });

  it('levels.json matches the prototype LEVELS and tools/levels.json (rows, par, hint)', () => {
    const proto = loadPrototype().LEVELS;
    const tools = JSON.parse(
      fs.readFileSync(path.resolve(__dirname, '../../../tools/levels.json'), 'utf8'),
    ) as { rows: string[]; par: number }[];
    expect(proto).toHaveLength(PROTOTYPE_IDS.length);
    expect(tools).toHaveLength(PROTOTYPE_IDS.length);
    PROTOTYPE_IDS.forEach((id, i) => {
      const l = levelById(id);
      expect(l.rows).toEqual(proto[i].rows);
      expect(l.par).toBe(proto[i].par);
      expect(l.hint).toBe(proto[i].hint);
      expect(l.rows).toEqual(tools[i].rows);
      expect(l.par).toBe(tools[i].par);
    });
  });

  it('has 100 levels in the planned play order, each with a golden solution', () => {
    expect(LEVELS).toHaveLength(100);
    expect(LEVELS.map((l) => l.id)).toEqual(PLAY_ORDER);
    expect(GOLDEN.map(([id]) => id).sort()).toEqual(LEVELS.map((l) => l.id).sort());
  });

  it.each(GOLDEN)('%s clears in exactly par moves', (id, sol) => {
    const level = levelById(id);
    const moves = parseSolution(sol);
    expect(moves).toHaveLength(level.par);
    let s = parseLevel(level);
    moves.forEach((m, k) => {
      expect(isCleared(s)).toBe(false); // not cleared early
      const r = slide(s, m.sheep, m.dir);
      expect({ k, moved: r.moved, failed: r.failed }).toEqual({ k, moved: true, failed: false });
      s = r.state;
    });
    expect(s.moves).toBe(level.par);
    expect(grassRemaining(s)).toBe(0);
    expect(isCleared(s)).toBe(true);
  });

  it.each(GOLDEN)('%s par solution rates 3 stars and the shepherd\'s best badge', (id, sol) => {
    const moves = parseSolution(sol);
    expect(rateClear(levelById(id).par, moves.length)).toEqual({ stars: 3, badge: true });
  });
});

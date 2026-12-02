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

/** Every shipped level with a stored par solution: the prototype fields (tools/check.js) and World 1. */
const GOLDEN: [string, string][] = [
  ...PROTOTYPE_IDS.map((id, i) => [id, CHECK_SOLUTIONS[i]] as [string, string]),
  ...WORLD1_SOLUTIONS,
];

/** Play order (brief, 2 Dec 2026): World 1, then the prototype fields that open later worlds. */
const PLAY_ORDER = [
  'field-01',
  'field-02',
  ...WORLD1_SOLUTIONS.map(([id]) => id),
  'field-03',
  'field-04',
  'field-05',
  'field-06',
  'field-07',
  'field-08',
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

  it('has 26 levels in the planned play order, each with a golden solution', () => {
    expect(LEVELS).toHaveLength(26);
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

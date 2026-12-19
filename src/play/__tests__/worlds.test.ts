/// <reference types="jest" />
/**
 * World grouping, star sums, header copy and the world layout check (issue #18:
 * AC1, AC2, AC3, AC6). Pure: no rendering.
 */
import * as fc from 'fast-check';

import { LEVELS } from '../../game';
import type { Level } from '../../game';
import { defaultProgress } from '../progress';
import type { Progress } from '../progress';
import {
  groupByWorld,
  groupStars,
  worldHeaderLabel,
  worldHeaderTestID,
  worldProblems,
  worldStarsText,
  worldTitle,
} from '../worlds';

const range = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => from + i);

/** A synthetic level: a real board with a unique id and the given world (omitted when undefined). */
function syn(n: number, world: number | undefined): Level {
  const base = LEVELS[n % LEVELS.length];
  const level: Level = { id: `syn-${n}`, par: base.par, rows: base.rows };
  if (world !== undefined) level.world = world;
  return level;
}

/** Levels from runs of [world, count], numbered in order. */
function runs(...spec: [number | undefined, number][]): Level[] {
  const out: Level[] = [];
  for (const [world, count] of spec) {
    for (let k = 0; k < count; k++) out.push(syn(out.length, world));
  }
  return out;
}

/** A plain { id, world } list for worldProblems, from runs of [world, count]. */
function layout(...spec: [unknown, number][]): { id: string; world?: unknown }[] {
  const out: { id: string; world?: unknown }[] = [];
  for (const [world, count] of spec) {
    for (let k = 0; k < count; k++) {
      const id = `L${out.length + 1}`;
      out.push(world === undefined ? { id } : { id, world });
    }
  }
  return out;
}

describe('shipped world data (AC1)', () => {
  it('fields 1-20 are world 1, 21-40 world 2, 41-60 world 3 (field-04 first), 61-80 world 4 (field-05 first, field-07 at 75), and 81-82 (field-06, field-08) have no world', () => {
    expect(LEVELS).toHaveLength(82);
    for (let i = 0; i < 20; i++) expect([i, LEVELS[i].world]).toEqual([i, 1]);
    for (let i = 20; i < 40; i++) expect([i, LEVELS[i].world]).toEqual([i, 2]);
    for (let i = 40; i < 60; i++) expect([i, LEVELS[i].world]).toEqual([i, 3]);
    for (let i = 60; i < 80; i++) expect([i, LEVELS[i].world]).toEqual([i, 4]);
    expect(LEVELS[40].id).toBe('field-04');
    expect(LEVELS[60].id).toBe('field-05');
    expect(LEVELS[74].id).toBe('field-07');
    expect(LEVELS.slice(80).map((l) => l.id)).toEqual(['field-06', 'field-08']);
    for (const l of LEVELS.slice(80)) {
      expect([l.id, Object.prototype.hasOwnProperty.call(l, 'world')]).toEqual([l.id, false]);
    }
  });

  it('every entry has only the keys id, par, hint, rows and world', () => {
    const allowed = new Set(['id', 'par', 'hint', 'rows', 'world']);
    const extra = LEVELS.flatMap((l) => Object.keys(l).filter((k) => !allowed.has(k)).map((k) => `${l.id}.${k}`));
    expect(extra).toEqual([]);
  });
});

describe('groupByWorld (AC2)', () => {
  it('groups the shipped levels into worlds 1, 2, 3, 4 and the world-less rest', () => {
    expect(groupByWorld(LEVELS)).toEqual([
      { world: 1, indices: range(0, 20) },
      { world: 2, indices: range(20, 40) },
      { world: 3, indices: range(40, 60) },
      { world: 4, indices: range(60, 80) },
      { world: null, indices: range(80, 82) },
    ]);
  });

  it('groups by runs of world, not by position (18, 15, 3)', () => {
    const groups = groupByWorld(runs([1, 18], [2, 15], [undefined, 3]));
    expect(groups.map((g) => g.world)).toEqual([1, 2, null]);
    expect(groups.map((g) => g.indices.length)).toEqual([18, 15, 3]);
    expect(groups.map((g) => g.indices[0])).toEqual([0, 18, 33]);
    expect(groups).toEqual([
      { world: 1, indices: range(0, 18) },
      { world: 2, indices: range(18, 33) },
      { world: null, indices: range(33, 36) },
    ]);
  });

  it('returns [] for no levels', () => {
    expect(groupByWorld([])).toEqual([]);
  });

  it('property: groups cover 0..n-1 in order and each index has its group world', () => {
    const run = fc.record({
      world: fc.option(fc.integer({ min: 1, max: 5 }), { nil: undefined }),
      count: fc.integer({ min: 1, max: 25 }),
    });
    fc.assert(
      fc.property(fc.array(run, { maxLength: 8 }), (spec) => {
        const levels = runs(...spec.map((r): [number | undefined, number] => [r.world, r.count]));
        const groups = groupByWorld(levels);
        expect(groups.flatMap((g) => g.indices)).toEqual(range(0, levels.length));
        for (const g of groups) {
          expect(g.indices.length).toBeGreaterThan(0);
          for (const i of g.indices) expect(levels[i].world ?? null).toBe(g.world);
        }
        // Neighbouring groups differ, so each group is a maximal run.
        for (let k = 1; k < groups.length; k++) expect(groups[k].world).not.toBe(groups[k - 1].world);
      }),
    );
  });
});

describe('worldProblems (AC3)', () => {
  it('passes the shipped levels', () => {
    expect(worldProblems(LEVELS)).toEqual([]);
  });

  it('passes worlds of exactly 15 and exactly 20 levels, with world-less levels last', () => {
    expect(worldProblems(layout([1, 15], [2, 20], [undefined, 5]))).toEqual([]);
    expect(worldProblems(layout([1, 20], [3, 15]))).toEqual([]);
    expect(worldProblems(layout([undefined, 4]))).toEqual([]);
    expect(worldProblems([])).toEqual([]);
  });

  it.each<[string, unknown]>([
    ['0', 0],
    ['6', 6],
    ['1.5', 1.5],
    ['the string "1"', '1'],
    ['null', null],
  ])('flags world %s as not an integer from 1 to 5', (_name, bad) => {
    const levels = layout([1, 15]);
    levels[7] = { id: 'L8', world: bad };
    const problems = worldProblems(levels);
    expect(problems).toEqual(
      expect.arrayContaining([expect.stringMatching(/^L8: world must be an integer from 1 to 5/)]),
    );
  });

  it('flags a level with a world after a level with no world', () => {
    const problems = worldProblems(layout([1, 15], [undefined, 1], [2, 15]));
    // L16 has no world; L17 is the first of the world-2 run.
    expect(problems).toEqual([expect.stringMatching(/^L17: has world 2 but comes after a level with no world/)]);
  });

  it('flags a world that is not contiguous (1, 1, 2, 1)', () => {
    const problems = worldProblems(layout([1, 15], [2, 15], [1, 1]));
    expect(problems).toEqual([expect.stringMatching(/^L31: world 1 is not contiguous/)]);
  });

  it('flags worlds that do not ascend (2 then 1)', () => {
    const problems = worldProblems(layout([2, 15], [1, 15]));
    expect(problems).toEqual([expect.stringMatching(/^L16: world 1 comes after world 2 \(worlds must ascend\)/)]);
  });

  it('flags a world with 14 levels', () => {
    const problems = worldProblems(layout([1, 14], [2, 15]));
    expect(problems).toEqual(['world 1 (L1 … L14): has 14 levels, expected 15–20']);
  });

  it('flags a world with 21 levels', () => {
    const problems = worldProblems(layout([1, 15], [2, 21]));
    expect(problems).toEqual(['world 2 (L16 … L36): has 21 levels, expected 15–20']);
  });
});

describe('groupStars (AC6)', () => {
  const groups = groupByWorld(LEVELS);
  const progress: Progress = {
    ...defaultProgress(),
    fields: {
      [LEVELS[0].id]: { stars: 3, badge: true, bestMoves: LEVELS[0].par },
      [LEVELS[1].id]: { stars: 2, badge: false, bestMoves: LEVELS[1].par + 3 },
      [LEVELS[20].id]: { stars: 1, badge: false, bestMoves: 99 },
      [LEVELS[42].id]: { stars: 3, badge: true, bestMoves: LEVELS[42].par },
      [LEVELS[62].id]: { stars: 2, badge: false, bestMoves: LEVELS[62].par + 2 },
      [LEVELS[81].id]: { stars: 1, badge: false, bestMoves: 99 },
      'ghost-id': { stars: 3, badge: true, bestMoves: 1 },
    },
  };

  it('sums the stars of each group out of 3 per field', () => {
    expect(groups.map((g) => groupStars(progress, LEVELS, g))).toEqual([
      { stars: 5, total: 60 },
      { stars: 1, total: 60 },
      { stars: 3, total: 60 },
      { stars: 2, total: 60 },
      { stars: 1, total: 6 },
    ]);
  });

  it('a saved entry for an id not in the levels counts toward no group', () => {
    const ghostOnly: Progress = { ...defaultProgress(), fields: { 'ghost-id': progress.fields['ghost-id'] } };
    expect(groups.map((g) => groupStars(ghostOnly, LEVELS, g).stars)).toEqual([0, 0, 0, 0, 0]);
  });

  it('is zero with default progress', () => {
    expect(groups.map((g) => groupStars(defaultProgress(), LEVELS, g))).toEqual([
      { stars: 0, total: 60 },
      { stars: 0, total: 60 },
      { stars: 0, total: 60 },
      { stars: 0, total: 60 },
      { stars: 0, total: 6 },
    ]);
  });
});

describe('header copy', () => {
  it('titles', () => {
    expect(worldTitle(1)).toBe('World 1 · Rocks');
    expect(worldTitle(2)).toBe('World 2 · Tall grass');
    expect(worldTitle(3)).toBe('World 3 · Mud');
    expect(worldTitle(4)).toBe('World 4 · Flowerbeds');
    expect(worldTitle(5)).toBe('World 5 · Two sheep');
    expect(worldTitle(null)).toBe('More fields');
  });

  it('stars text', () => {
    expect(worldStarsText(41, 60)).toBe('★ 41 / 60');
    expect(worldStarsText(0, 15)).toBe('★ 0 / 15');
  });

  it('accessibility labels', () => {
    expect(worldHeaderLabel(1, 41, 60)).toBe('World 1, Rocks, 41 of 60 stars');
    expect(worldHeaderLabel(2, 1, 60)).toBe('World 2, Tall grass, 1 of 60 stars');
    expect(worldHeaderLabel(null, 3, 15)).toBe('More fields, 3 of 15 stars');
  });

  it('testIDs', () => {
    expect(worldHeaderTestID(1)).toBe('world-header-1');
    expect(worldHeaderTestID(2)).toBe('world-header-2');
    expect(worldHeaderTestID(null)).toBe('world-header-more');
  });
});

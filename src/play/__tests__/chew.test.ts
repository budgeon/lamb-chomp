/// <reference types="jest" />
/**
 * Chew data (AC1, groundwork for AC2): which run steps are bites, and the dip
 * schedule built from them. Pure, no React.
 */
import * as fc from 'fast-check';

import { DIRS, LEVELS, parseLevel, slide } from '../../game';
import type { Dir, Level, State } from '../../game';
import { runPath } from '../../game/rules';
import { CHEW_DEPTH, MUNCH, biteSteps, chewPlan, dipAt, munchPlan, nodDegrees } from '../chew';
import { STEP_MS, initialSession, sessionReducer } from '../session';

const STEP = STEP_MS;

function level(rows: string[]): Level {
  return { id: 'synthetic', rows, par: 1 };
}

/** Swipe sheep 0 on a synthetic board through the real reducer; returns the bites of the run. */
function bitesOf(rows: string[], dir: Dir, sheep = 0): readonly number[] | null {
  const s = sessionReducer(initialSession(level(rows)), { type: 'swipe', sheep, dir });
  return s.run ? s.run.bites : null;
}

/** biteSteps straight from slide(), without the reducer. */
function direct(before: State, dir: Dir, sheep = 0): { bites: number[]; after: State } {
  const r = slide(before, sheep, dir);
  const after = r.state;
  return { bites: biteSteps(before, after, before.sheep[sheep], after.sheep[sheep]), after };
}

describe('biteSteps (AC1)', () => {
  it('Sg.Gm right: grass and tall grass are bites; soil and the mud stop are not', () => {
    expect(bitesOf(['Sg.Gm'], 'right')).toEqual([0, 2]);
  });

  it('tall grass passed twice gives one bite per pass, in two separate moves', () => {
    // S G . . on top; the sheep runs right to the fence, then back left over the same tall grass.
    const start = parseLevel(level(['SG..', '...g']));
    const first = direct(start, 'right');
    expect(first.bites).toEqual([0]);
    expect(first.after.grass[1]).toBe(1);
    const second = direct(first.after, 'left');
    expect(second.bites).toEqual([1]); // from cell 3: path 2, 1, 0, the tall grass cell is step 1
    expect(second.after.grass[1]).toBe(0);
    const third = direct(second.after, 'right');
    expect(third.bites).toEqual([]); // nothing left to eat on that row
  });

  it('Sgf right: the flowerbed step is not a bite', () => {
    const start = parseLevel(level(['Sgf']));
    const r = slide(start, 0, 'right');
    expect(r.failed).toBe(true);
    expect(bitesOf(['Sgf'], 'right')).toEqual([0]);
  });

  it('S.. and Sm give no bites', () => {
    expect(bitesOf(['S..', '..g'], 'right')).toEqual([]);
    expect(bitesOf(['Sm', '.g'], 'right')).toEqual([]);
  });

  it('works vertically and leftwards (field 1, swipe up gives [0, 1])', () => {
    const s = sessionReducer(initialSession(LEVELS[0]), { type: 'swipe', sheep: 0, dir: 'up' });
    expect(s.run).not.toBeNull();
    expect(s.run!.bites).toEqual([0, 1]);
    expect(bitesOf(['g.gS', '...g'], 'left')).toEqual([0, 2]);
  });

  it('a blocked swipe makes no run, so no bites', () => {
    expect(bitesOf(['#S', 'g.'], 'left')).toBeNull();
  });

  it('property: run.bites is exactly the path steps whose grass dropped, sorted, each below cells', () => {
    const cellArb = fc.constantFrom('g', 'G', '.', '#', 'm', 'f');
    const boardArb = fc
      .record({
        w: fc.integer({ min: 2, max: 6 }),
        h: fc.integer({ min: 1, max: 5 }),
      })
      .chain(({ w, h }) =>
        fc.record({
          w: fc.constant(w),
          h: fc.constant(h),
          cells: fc.array(cellArb, { minLength: w * h, maxLength: w * h }),
          sheepAt: fc.uniqueArray(fc.integer({ min: 0, max: w * h - 1 }), { minLength: 1, maxLength: 2 }),
          grassAt: fc.integer({ min: 0, max: w * h - 1 }),
          sheep: fc.integer({ min: 0, max: 1 }),
          dir: fc.constantFrom(...DIRS),
        }),
      );
    fc.assert(
      fc.property(boardArb, ({ w, h, cells, sheepAt, grassAt, sheep, dir }) => {
        const grid: string[] = [...cells];
        if (!sheepAt.includes(grassAt)) grid[grassAt] = 'g';
        for (const p of sheepAt) grid[p] = 'S';
        if (!grid.some((c) => c === 'g' || c === 'G')) return; // no valid level
        const rows = Array.from({ length: h }, (_, y) => grid.slice(y * w, (y + 1) * w).join(''));
        const lvl = level(rows);
        const before = parseLevel(lvl);
        const who = sheep % before.sheep.length;
        const s = sessionReducer(initialSession(lvl), { type: 'swipe', sheep: who, dir });
        const { path } = runPath(before, who, dir);
        if (path.length === 0) {
          expect(s.run).toBeNull();
          return;
        }
        const run = s.run!;
        expect(run.cells).toBe(path.length);
        const after = s.game;
        const expected = path.flatMap((p, k) => (after.grass[p] < before.grass[p] ? [k] : []));
        expect(run.bites).toEqual(expected);
        expect([...run.bites].sort((a, b) => a - b)).toEqual(run.bites);
        for (const k of run.bites) expect(k).toBeLessThan(run.cells);
      }),
      { numRuns: 500 },
    );
  });
});

describe('chewPlan (groundwork for AC2)', () => {
  /** Absolute [start, end] of each dip. */
  function windows(bites: number[], cells: number): [number, number][] {
    let t = 0;
    return chewPlan(bites, cells, STEP).map((d) => {
      const start = t + d.wait;
      t = start + d.down + d.up;
      return [start, t];
    });
  }

  it('[] gives []', () => {
    expect(chewPlan([], 4, STEP)).toEqual([]);
  });

  it('dip k starts at (b_k + 0.6) x step and is split 3/7 down, 4/7 up', () => {
    const bites = [1, 3, 4];
    const w = windows(bites, 7);
    bites.forEach((b, k) => expect(w[k][0]).toBeCloseTo((b + 0.6) * STEP, 6));
    const first = chewPlan(bites, 7, STEP)[0];
    expect(first.down).toBeCloseTo(30, 6);
    expect(first.up).toBeCloseTo(40, 6);
  });

  it('consecutive bites have wait 0, and dips never overlap', () => {
    const plan = chewPlan([0, 1, 2, 3], 5, STEP);
    expect(plan[0].wait).toBeCloseTo(0.6 * STEP, 6);
    for (const d of plan.slice(1)) expect(d.wait).toBe(0);
    for (const d of plan) {
      expect(d.wait).toBeGreaterThanOrEqual(0);
      expect(d.down + d.up).toBeLessThanOrEqual(STEP + 1e-9);
    }
  });

  it('every dip ends by cells x step; a bite on the last step lasts 0.4 x step', () => {
    const w = windows([0, 1, 2], 3);
    for (const [, end] of w) expect(end).toBeLessThanOrEqual(3 * STEP + 1e-9);
    const last = w[w.length - 1];
    expect(last[1] - last[0]).toBeCloseTo(0.4 * STEP, 6);
    expect(last[1]).toBeCloseTo(3 * STEP, 6);
  });

  it('property: dips start at (b + 0.6) x step, never overlap and end by the run end', () => {
    const arb = fc.integer({ min: 1, max: 8 }).chain((cells) =>
      fc.record({
        cells: fc.constant(cells),
        bites: fc.uniqueArray(fc.integer({ min: 0, max: cells - 1 })).map((a) => [...a].sort((x, y) => x - y)),
      }),
    );
    fc.assert(
      fc.property(arb, ({ cells, bites }) => {
        const w = windows(bites, cells);
        expect(w).toHaveLength(bites.length);
        bites.forEach((b, k) => expect(w[k][0]).toBeCloseTo((b + 0.6) * STEP, 6));
        for (let k = 0; k < w.length; k++) {
          expect(w[k][1] - w[k][0]).toBeLessThanOrEqual(STEP + 1e-9);
          expect(w[k][1]).toBeLessThanOrEqual(cells * STEP + 1e-9);
          if (k > 0) expect(w[k][0]).toBeGreaterThanOrEqual(w[k - 1][1] - 1e-9);
        }
      }),
    );
  });
});

describe('dipAt (AC6)', () => {
  it('the dip depth is 14% of the cell', () => {
    expect(CHEW_DEPTH).toBe(0.14);
  });

  it('is 0 up to each start, 0.14 at each lowest point and 0 at each end, on the chewPlan times', () => {
    const cells = 7;
    const bites = [1, 3, 4, 6]; // a gap, back to back, and the shortened last step
    const dips = chewPlan(bites, cells, STEP);
    dips.forEach((d, k) => {
      const start = (bites[k] + 0.6) * STEP;
      const end = start + d.down + d.up;
      expect(dipAt(dips, start)).toBeCloseTo(0, 9);
      expect(dipAt(dips, start + 1)).toBeGreaterThan(0);
      expect(dipAt(dips, start + d.down / 2)).toBeCloseTo(0.07, 9);
      expect(dipAt(dips, start + d.down)).toBeCloseTo(0.14, 9);
      expect(dipAt(dips, start + d.down + d.up / 2)).toBeCloseTo(0.07, 9);
      expect(dipAt(dips, end - 1)).toBeGreaterThan(0);
      expect(dipAt(dips, end)).toBeCloseTo(0, 9);
    });
    // Before the first dip and in the gap between bites 1 and 3.
    expect(dipAt(dips, 0)).toBe(0);
    expect(dipAt(dips, 1.6 * STEP - 1)).toBe(0);
    expect(dipAt(dips, 3 * STEP)).toBe(0);
    // Exactly at rest from the end of the run on.
    expect(dipAt(dips, cells * STEP)).toBe(0);
    expect(dipAt(dips, cells * STEP + 500)).toBe(0);
  });

  it('no dips: always 0', () => {
    for (const t of [0, 42, 1000]) expect(dipAt([], t)).toBe(0);
  });

  it('property: stays within 0 and 0.14, and is 0 from the run end on', () => {
    const arb = fc.integer({ min: 1, max: 8 }).chain((cells) =>
      fc.record({
        cells: fc.constant(cells),
        bites: fc.uniqueArray(fc.integer({ min: 0, max: cells - 1 })).map((a) => [...a].sort((x, y) => x - y)),
        t: fc.double({ min: 0, max: cells * STEP, noNaN: true }),
        after: fc.double({ min: 0, max: 1000, noNaN: true }),
      }),
    );
    fc.assert(
      fc.property(arb, ({ cells, bites, t, after }) => {
        const dips = chewPlan(bites, cells, STEP);
        const depth = dipAt(dips, t);
        expect(depth).toBeGreaterThanOrEqual(0);
        expect(depth).toBeLessThanOrEqual(0.14);
        expect(dipAt(dips, cells * STEP)).toBe(0);
        expect(dipAt(dips, cells * STEP + after)).toBe(0);
      }),
      { numRuns: 500 },
    );
  });
});

describe('munchPlan and nodDegrees (AC7)', () => {
  const total = (bites: number) => munchPlan(bites).reduce((ms, step) => ms + step.ms, 0);

  it('no bites: no munches', () => {
    expect(munchPlan(0)).toEqual([]);
  });

  it.each([1, 2])('%i bite(s): 2 munches in 560 ms, ending at rest', (bites) => {
    expect(munchPlan(bites)).toEqual([
      { to: 0.22, ms: 130 },
      { to: 0.1, ms: 130 },
      { to: 0.22, ms: 130 },
      { to: 0, ms: 170 },
    ]);
    expect(total(bites)).toBe(560);
  });

  it.each([3, 4, 7])('%i bites: 3 munches in 820 ms, ending at rest', (bites) => {
    expect(munchPlan(bites)).toEqual([
      { to: 0.22, ms: 130 },
      { to: 0.1, ms: 130 },
      { to: 0.22, ms: 130 },
      { to: 0.1, ms: 130 },
      { to: 0.22, ms: 130 },
      { to: 0, ms: 170 },
    ]);
    expect(total(bites)).toBe(820);
  });

  it('a new run cuts the munches within two 60 fps frames, inside the 40 ms limit', () => {
    expect(MUNCH.cutMs).toBe(30);
  });

  it('nods only below the dip depth: 0 at 0.10 and 0.14, 5 halfway, 10 at 0.22 and never more', () => {
    expect(nodDegrees(0)).toBe(0);
    expect(nodDegrees(0.1)).toBe(0);
    expect(nodDegrees(0.14)).toBe(0);
    expect(nodDegrees(0.18)).toBeCloseTo(5, 9);
    expect(nodDegrees(0.22)).toBe(10);
    expect(nodDegrees(0.3)).toBe(10);
  });
});

describe('UI-thread safety', () => {
  it('dipAt and nodDegrees are worklets that capture only plain values', () => {
    for (const fn of [dipAt, nodDegrees]) {
      const w = fn as unknown as { __workletHash?: number; __closure?: unknown };
      expect(typeof w.__workletHash).toBe('number');
      // Survives JSON: numbers and plain objects only, no functions or undefined.
      expect(JSON.parse(JSON.stringify(w.__closure))).toEqual(w.__closure);
      expect(Object.values(w.__closure as object).every((v) => typeof v !== 'function' && v !== undefined)).toBe(true);
    }
  });
});

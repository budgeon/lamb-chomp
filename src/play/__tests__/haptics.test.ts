/// <reference types="jest" />
/**
 * Haptic plans (haptics spec, AC1, AC2, AC3, AC7): which pulses a run, a
 * flowerbed, a clear and a blocked swipe play, and when. Runs come from the
 * real session reducer. Pure, no React.
 */
import { isCleared } from '../../game';
import type { Dir } from '../../game';
import { BITE_PLAN, BLOCKED_PLAN, GAP_MS, LATE_MS, PATTERNS, clearPlan, runPlan } from '../haptics';
import type { Plan } from '../haptics';
import { initialSession, sessionReducer } from '../session';
import type { Session } from '../session';

const start = (rows: string[]) => initialSession({ id: 'synthetic', rows, par: 1 });
const swipe = (s: Session, dir: Dir) => sessionReducer(s, { type: 'swipe', sheep: 0, dir });
const finish = (s: Session) => sessionReducer(s, { type: 'runEnd', runId: s.run!.id });

/** The plan of the run that is playing. */
function planOf(s: Session, reduced = false): Plan {
  const end = s.game.failed ? 'failed' : isCleared(s.game) ? 'cleared' : 'open';
  return runPlan(s.run!, end, reduced);
}

function expectPlan(plan: Plan, expected: [at: number, kind: string, bite: boolean][]) {
  expect(plan.map((p) => [p.kind, p.bite])).toEqual(expected.map(([, kind, bite]) => [kind, bite]));
  plan.forEach((p, i) => expect(p.at).toBeCloseTo(expected[i][0], 6));
}

const bite = (at: number): [number, string, boolean] => [at, 'light', true];

it('is the Crisp pattern the owner chose', () => {
  expect(PATTERNS).toEqual({
    bite: [{ at: 0, kind: 'light' }],
    blocked: [
      { at: 0, kind: 'rigid' },
      { at: 110, kind: 'rigid' },
    ],
    flowerbed: [{ at: 0, kind: 'error' }],
    clear: [{ at: 0, kind: 'success' }],
  });
  expect([GAP_MS, LATE_MS]).toEqual([100, 70]);
  expectPlan(BITE_PLAN, [bite(0)]);
  expectPlan(BLOCKED_PLAN, [
    [0, 'rigid', false],
    [110, 'rigid', false],
  ]);
});

describe('bites (AC1)', () => {
  it.each([
    ['grass', 'right', ['Sggg', 'g...'], [42, 112, 182]],
    ['the other way', 'left', ['gggS', 'g...'], [42, 112, 182]],
    ['down a column', 'down', ['S.', 'gg', '..', 'g.'], [42, 182]],
    ['gaps', 'right', ['Sg.g.g', 'g.....'], [42, 182, 322]],
    ['only soil', 'right', ['S...', 'g...'], []],
    ['mud', 'right', ['S.gmg'], [112]],
    ['a clear', 'right', ['Sgg'], [42, 112]],
  ] as [string, Dir, string[], number[]][])('%s: one tap (k + 0.6) x 70 ms into the run', (_, dir, rows, times) => {
    expectPlan(planOf(swipe(start(rows), dir)), times.map(bite));
  });

  it('tall grass: one tap for each pass', () => {
    const first = swipe(start(['SG.', 'g..']), 'right');
    expectPlan(planOf(first), [bite(42)]);
    const second = swipe(finish(first), 'left');
    expectPlan(planOf(second), [bite(42)]);
    const third = swipe(finish(second), 'right');
    expectPlan(planOf(third), []);
  });
});

describe('a flowerbed (AC2)', () => {
  it('straight after a bite: waits until 100 ms after it', () => {
    expectPlan(planOf(swipe(start(['Sggf', 'g...']), 'right')), [bite(42), bite(112), [212, 'error', false]]);
  });

  it('after a gap: when the bed is trampled', () => {
    expectPlan(planOf(swipe(start(['Sg.f', 'g...']), 'right')), [bite(42), [182, 'error', false]]);
  });

  it('with no bites: when the bed is trampled', () => {
    expectPlan(planOf(swipe(start(['Sf', 'g.']), 'right')), [[42, 'error', false]]);
  });
});

it('a clear plays 350 ms after the run, or at once with Reduce Motion (AC3, AC7)', () => {
  expectPlan(clearPlan(false), [[350, 'success', false]]);
  expectPlan(clearPlan(true), [[0, 'success', false]]);
});

describe('Reduce Motion: at most one thing for each run, at once (AC7)', () => {
  it.each([
    ['a run that ate', ['Sggg', 'g...'], [bite(0)]],
    ['a run that ate nothing', ['S...', 'g...'], []],
    ['a flowerbed', ['Sggf', 'g...'], [[0, 'error', false]]],
    ['a clear, which clearPlan plays', ['Sggg'], []],
  ] as [string, string[], [number, string, boolean][]][])('%s', (_, rows, expected) => {
    expectPlan(planOf(swipe(start(rows), 'right'), true), expected);
  });
});

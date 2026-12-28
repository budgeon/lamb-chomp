/// <reference types="jest" />
/**
 * Sound plans (sound spec, AC1, AC3, AC5): one sound for each event, at the
 * moments of the haptics. Pure, no React.
 */
import * as fc from 'fast-check';

import { GAP_MS, HAPTIC_PLANS } from '../haptics';
import type { Plan } from '../haptics';
import type { Run } from '../session';
import { SOUND_PLANS } from '../sound';
import type { SoundKind } from '../sound';

const run = (bites: number[], cells: number): Run => ({ id: 1, sheep: 0, from: 0, to: cells, cells, bites });

function expectPlan(plan: Plan<SoundKind>, expected: [at: number, kind: SoundKind, bite: boolean][]) {
  expect(plan.map((p) => [p.kind, p.bite])).toEqual(expected.map(([, kind, bite]) => [kind, bite]));
  plan.forEach((p, i) => expect(p.at).toBeCloseTo(expected[i][0], 6));
}
const bite = (at: number): [number, SoundKind, boolean] => [at, 'bite', true];

it('bites sound (k + 0.6) x 70 ms into the run, and nothing else does (AC1)', () => {
  expectPlan(SOUND_PLANS.run(run([0, 1, 3], 5), 'open', false), [bite(42), bite(112), bite(252)]);
  expectPlan(SOUND_PLANS.run(run([], 5), 'open', false), []);
  expectPlan(SOUND_PLANS.run(run([0, 1], 2), 'cleared', false), [bite(42), bite(112)]);
});

it('a flowerbed sounds as it is trampled, 100 ms after the last bite at the soonest (AC3)', () => {
  expectPlan(SOUND_PLANS.run(run([0, 1], 3), 'failed', false), [bite(42), bite(112), [212, 'flowerbed', false]]);
  expectPlan(SOUND_PLANS.run(run([0], 3), 'failed', false), [bite(42), [182, 'flowerbed', false]]);
});

it('a clear, a blocked swipe and the bite that proves the switch are one sound each (AC3)', () => {
  expectPlan(SOUND_PLANS.clear(false), [[350, 'clear', false]]);
  expectPlan(SOUND_PLANS.blocked, [[0, 'blocked', false]]);
  expectPlan(SOUND_PLANS.bite, [bite(0)]);
});

it('Reduce Motion: at most one sound for a run, at once (AC5)', () => {
  expectPlan(SOUND_PLANS.run(run([0, 1, 2], 3), 'open', true), [bite(0)]);
  expectPlan(SOUND_PLANS.run(run([], 3), 'open', true), []);
  expectPlan(SOUND_PLANS.run(run([0, 1], 3), 'failed', true), [[0, 'flowerbed', false]]);
  expectPlan(SOUND_PLANS.run(run([0, 1], 2), 'cleared', true), []);
  expectPlan(SOUND_PLANS.clear(true), [[0, 'clear', false]]);
});

it('any run sounds exactly when it is felt, with each bite at its own step', () => {
  const runs = fc
    .integer({ min: 1, max: 12 })
    .chain((cells) =>
      fc.record({
        cells: fc.constant(cells),
        steps: fc.uniqueArray(fc.integer({ min: 0, max: cells - 1 })),
        end: fc.constantFrom('open' as const, 'failed' as const, 'cleared' as const),
        reduced: fc.boolean(),
      }),
    );
  fc.assert(
    fc.property(runs, ({ cells, steps, end, reduced }) => {
      // A run that fails ends on the flowerbed, which is not a bite.
      const bites = steps.filter((k) => end !== 'failed' || k < cells - 1).sort((a, b) => a - b);
      const sounds = SOUND_PLANS.run(run(bites, cells), end, reduced);
      const pulses = HAPTIC_PLANS.run(run(bites, cells), end, reduced);
      expect(sounds.map((p) => [p.at, p.bite])).toEqual(pulses.map((p) => [p.at, p.bite]));
      expect(sounds.every((p) => p.kind === (p.bite ? 'bite' : 'flowerbed'))).toBe(true);
      if (reduced) return;
      const heard = sounds.filter((p) => p.bite);
      expect(heard).toHaveLength(bites.length);
      heard.forEach((p, i) => expect(p.at).toBeCloseTo((bites[i] + 0.6) * 70, 6));
      const [bed] = sounds.filter((p) => !p.bite);
      if (bed && heard.length > 0) expect(bed.at - heard[heard.length - 1].at).toBeGreaterThanOrEqual(GAP_MS - 1e-6);
    }),
  );
});

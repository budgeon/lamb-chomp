/// <reference types="jest" />
/**
 * The haptics player (haptics spec, AC3 to AC6, AC14): its queue, late timers,
 * the gap after a bite, and everything that stops it. Driven by a fake clock
 * and a recording device.
 */
import * as fc from 'fast-check';

import { BITE_PLAN, BLOCKED_PLAN, clearPlan, runPlan } from '../../play/haptics';
import type { Plan, PulseKind } from '../../play/haptics';
import { SILENT, createHaptics } from '../player';

/** A player with its clock. Each timer fires `lag` ms late. */
class Rig {
  now = 1000;
  lag = 0;
  /** Every pulse as [ms since the rig began, kind]. */
  log: [number, PulseKind][] = [];
  timers = new Map<number, { at: number; fn: () => void }>();
  private ids = 0;

  haptics = createHaptics(
    { pulse: (kind) => void this.log.push([this.now - 1000, kind]) },
    {
      now: () => this.now,
      set: (fn, ms) => {
        this.timers.set(++this.ids, { at: this.now + ms, fn });
        return this.ids;
      },
      clear: (handle) => void this.timers.delete(handle as number),
    },
  );

  private fireNext(until: number): boolean {
    const next = [...this.timers].sort(([, a], [, b]) => a.at - b.at)[0];
    if (!next || next[1].at + this.lag > until) return false;
    this.timers.delete(next[0]);
    this.now = Math.max(this.now, next[1].at + this.lag);
    next[1].fn();
    return true;
  }

  /** Time passes and timers fire. */
  to(ms: number): this {
    while (this.fireNext(1000 + ms));
    this.now = Math.max(this.now, 1000 + ms);
    return this;
  }

  /** Time passes while JavaScript is stuck: timers wait. */
  stall(ms: number): this {
    this.now += ms;
    return this;
  }
}

let rig: Rig;
beforeEach(() => {
  rig = new Rig();
});

/** A run with these bites. */
const run = (bites: number[], cells: number, end: 'open' | 'failed' | 'cleared' = 'open') =>
  runPlan({ id: 1, sheep: 0, from: 0, to: cells, cells, bites }, end, false);

describe('bites on time (AC1, AC6)', () => {
  it('plays each at its moment, and only once', () => {
    rig.haptics.play(run([0, 1, 3], 4));
    rig.to(5000);
    expect(rig.log).toEqual([[42, 'light'], [112, 'light'], [252, 'light']]);
    expect(rig.timers.size).toBe(0);
  });

  it('drops bites more than 70 ms late; one exactly 70 ms late still plays', () => {
    rig.haptics.play(run([0, 1, 2, 3, 4], 5));
    rig.to(50).stall(132); // now 182: the bites due at 112 and 182 are 70 and 0 late
    rig.to(190);
    expect(rig.log).toEqual([[42, 'light'], [182, 'light'], [182, 'light']]);
    rig.stall(200).to(390); // due at 252 and 322, now 390
    expect(rig.log.slice(3)).toEqual([[390, 'light']]);
    rig.to(5000);
    expect(rig.log).toHaveLength(4);
  });

  it('a stall of 200 ms does not end in a burst', () => {
    rig.haptics.play(run([0, 1, 2], 3));
    rig.stall(200).to(1000);
    expect(rig.log).toEqual([[200, 'light']]);
  });

  it('timers that are each 9 ms late do not add up over ten bites', () => {
    rig.lag = 9;
    rig.haptics.play(run([0, 1, 2, 3, 4, 5, 6, 7, 8, 9], 10));
    rig.to(5000);
    expect(rig.log.map(([at]) => at)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((k) => 42 + 70 * k + 9));
  });

  it('a timer that fires too soon is set again', () => {
    rig.haptics.play(run([0], 1));
    const [[id, { fn }]] = rig.timers;
    rig.timers.delete(id);
    rig.stall(37);
    fn();
    expect(rig.log).toEqual([]);
    rig.to(100);
    expect(rig.log).toEqual([[42, 'light']]);
  });
});

describe('a blocked swipe (AC4)', () => {
  it('after a bite: waits out the 100 ms, with its pulses 110 ms apart', () => {
    rig.haptics.play(run([0], 1));
    rig.to(70);
    rig.haptics.dropBites();
    rig.haptics.play(BLOCKED_PLAN);
    rig.to(1000);
    expect(rig.log).toEqual([[42, 'light'], [142, 'rigid'], [252, 'rigid']]);
  });

  it('long after a bite: at once', () => {
    rig.haptics.play(run([0], 1));
    rig.to(300);
    rig.haptics.play(BLOCKED_PLAN);
    rig.to(1000);
    expect(rig.log.slice(1)).toEqual([[300, 'rigid'], [410, 'rigid']]);
  });

  it('keeps its rhythm when it starts late', () => {
    rig.haptics.play(run([0], 1));
    rig.to(70);
    rig.haptics.play(BLOCKED_PLAN); // due at 142 and 252
    rig.stall(100).to(1000);
    expect(rig.log.slice(1)).toEqual([[170, 'rigid'], [280, 'rigid']]);
  });

  it('repeated: the earlier pattern makes way', () => {
    rig.haptics.play(BLOCKED_PLAN);
    rig.to(50);
    rig.haptics.play(BLOCKED_PLAN);
    rig.to(1000);
    expect(rig.log).toEqual([[0, 'rigid'], [50, 'rigid'], [160, 'rigid']]);
  });

  it('a new run ends it and plays its own taps', () => {
    rig.haptics.play(BLOCKED_PLAN);
    rig.to(50);
    rig.haptics.play(run([0], 1));
    rig.to(1000);
    expect(rig.log).toEqual([[0, 'rigid'], [92, 'light']]);
  });
});

describe('the end of a run (AC2, AC3)', () => {
  it('a clear plays 350 ms after the run, also when its last step was a bite', () => {
    rig.haptics.play(run([0, 1], 2, 'cleared'));
    rig.to(140);
    rig.haptics.dropBites();
    rig.haptics.play(clearPlan(false));
    rig.to(2000);
    expect(rig.log.slice(2)).toEqual([[490, 'success']]);
  });

  it('a flowerbed run with no bites, straight after a bite, waits only for the 100 ms', () => {
    rig.haptics.play(run([0], 1));
    rig.to(70);
    rig.haptics.play(run([], 1, 'failed')); // trampled at 112
    rig.to(1000);
    expect(rig.log.slice(1)).toEqual([[142, 'error']]);
  });

  it('dropBites drops the bites ahead and keeps the flowerbed', () => {
    rig.haptics.play(run([0, 1, 2], 4, 'failed')); // 42, 112, 182, then 282
    rig.to(50);
    rig.haptics.dropBites();
    rig.to(1000);
    expect(rig.log).toEqual([[42, 'light'], [282, 'error']]);
  });

  it.each([
    ['dropBites', () => rig.haptics.dropBites()],
    ['an empty plan', () => rig.haptics.play([])],
    ['a new run', () => rig.haptics.play(run([], 1))],
  ])('%s still plays a last bite whose timer is slow, but not one that is too late', (_, end) => {
    rig.haptics.play(run([0], 1));
    rig.stall(70);
    end();
    rig.to(1000);
    expect(rig.log).toEqual([[70, 'light']]);

    rig.haptics.play(run([0], 1)); // due at 1042
    rig.stall(113);
    end();
    rig.to(3000);
    expect(rig.log).toHaveLength(1);
  });
});

describe('skipWait (AC3)', () => {
  it('before the clear: plays it now, once', () => {
    rig.haptics.play(clearPlan(false));
    rig.to(100);
    rig.haptics.skipWait();
    expect(rig.log).toEqual([[100, 'success']]);
    rig.haptics.skipWait();
    rig.to(2000);
    expect(rig.log).toHaveLength(1);
  });

  it('after the clear, or with nothing waiting: nothing', () => {
    rig.haptics.skipWait();
    rig.haptics.play(clearPlan(false));
    rig.to(500);
    rig.haptics.skipWait();
    rig.to(2000);
    expect(rig.log).toEqual([[350, 'success']]);
  });

  it('does not wait for the 100 ms after a bite', () => {
    rig.haptics.play(run([0], 1));
    rig.to(70);
    rig.haptics.play(clearPlan(false));
    rig.haptics.skipWait();
    expect(rig.log).toEqual([[42, 'light'], [70, 'success']]);
  });

  it('leaves a pattern that has started and bites on their own alone', () => {
    rig.haptics.play(BLOCKED_PLAN);
    rig.to(50);
    rig.haptics.skipWait();
    rig.to(200);
    rig.haptics.play(run([0], 1));
    rig.haptics.skipWait();
    rig.to(1000);
    expect(rig.log).toEqual([[0, 'rigid'], [110, 'rigid'], [242, 'light']]);
  });
});

describe('what stops it (AC5, AC14)', () => {
  const plans: [string, Plan][] = [
    ['bites', run([0, 1, 2], 3)],
    ['a flowerbed', run([0], 3, 'failed')],
    ['a blocked swipe', BLOCKED_PLAN],
    ['a clear', clearPlan(false)],
  ];

  it.each(plans)('stop: no more of %s', (_, plan) => {
    rig.haptics.play(plan);
    rig.to(45);
    const played = rig.log.length;
    rig.haptics.stop();
    expect(rig.timers.size).toBe(0);
    rig.to(5000);
    // Nothing left behind that something else could still set off.
    rig.haptics.skipWait();
    rig.haptics.dropBites();
    rig.to(6000);
    expect(rig.log).toHaveLength(played);
  });

  it.each([
    ['the switch', (on: boolean) => rig.haptics.setEnabled(on)],
    ['the app in front', (on: boolean) => rig.haptics.setForeground(on)],
  ])('%s: off stops, ignores plays and replays nothing; on plays again', (_, set) => {
    rig.haptics.play(run([0, 1, 2], 3));
    rig.to(50);
    set(false);
    rig.to(100);
    for (const [, plan] of plans) rig.haptics.play(plan);
    rig.haptics.skipWait();
    rig.to(2000);
    set(true);
    rig.to(4000);
    expect(rig.log).toEqual([[42, 'light']]);
    rig.haptics.play(BITE_PLAN);
    expect(rig.log.slice(1)).toEqual([[4000, 'light']]);
  });

  it('coming back to the front does not turn the switch on', () => {
    rig.haptics.setEnabled(false);
    rig.haptics.setForeground(false);
    rig.haptics.setForeground(true);
    rig.haptics.play(BITE_PLAN);
    expect(rig.log).toEqual([]);
  });
});

it('never plays a bite over 70 ms late, or anything after a stop', () => {
  const steps = fc.array(
    fc.oneof(
      fc.record({
        type: fc.constant('run' as const),
        bites: fc.uniqueArray(fc.integer({ min: 0, max: 8 }), { maxLength: 9 }),
        failed: fc.boolean(),
      }),
      fc.record({ type: fc.constantFrom('wait' as const, 'stall' as const), ms: fc.integer({ min: 1, max: 400 }) }),
      fc.record({ type: fc.constantFrom('stop' as const, 'blocked' as const, 'drop' as const) }),
    ),
    { maxLength: 30 },
  );
  fc.assert(
    fc.property(steps, fc.integer({ min: 0, max: 30 }), (list, lag) => {
      const r = new Rig();
      r.lag = lag;
      const due = new Set<number>();
      let quiet = false;
      for (const step of list) {
        const before = r.log.length;
        if (step.type === 'run') {
          const bites = [...step.bites].sort((a, b) => a - b);
          const plan = run(bites, 10, step.failed ? 'failed' : 'open');
          plan.filter((p) => p.bite).forEach((p) => due.add(r.now - 1000 + p.at));
          r.haptics.play(plan);
          quiet = false;
        } else if (step.type === 'wait') r.to(r.now - 1000 + step.ms);
        else if (step.type === 'stall') r.stall(step.ms);
        else if (step.type === 'blocked') {
          r.haptics.play(BLOCKED_PLAN);
          quiet = false;
        } else if (step.type === 'drop') r.haptics.dropBites();
        else {
          r.haptics.stop();
          quiet = true;
        }
        if (quiet) expect(r.log).toHaveLength(before);
      }
      r.to(r.now - 1000 + 5000);
      for (const [at, kind] of r.log) {
        if (kind === 'light') expect([...due].some((d) => at >= d - 1e-6 && at - d <= 70 + 1e-6)).toBe(true);
      }
    }),
  );
});

it('SILENT takes every call', () => {
  SILENT.play(BITE_PLAN);
  SILENT.stop();
  SILENT.dropBites();
  SILENT.skipWait();
  SILENT.setEnabled(true);
  SILENT.setForeground(true);
});

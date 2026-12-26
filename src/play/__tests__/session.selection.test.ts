/// <reference types="jest" />
import * as fc from 'fast-check';

import { DIRS, LEVELS, isCleared, parseLevel, slide, solve } from '../../game';
import type { Dir, Level, State } from '../../game';
import { levelById } from '../../game/__testutils__/levels';
import { initialSession, sessionReducer } from '../session';
import type { Session, SessionAction } from '../session';

/**
 * Two-sheep selection in the session reducer (T3). The existing session tests
 * in session.test.ts are unchanged; these cover `selected`, `queuedSheep`,
 * `movers` and the `select` action.
 */

const FIELD6 = levelById('field-06');
const FIELD8 = levelById('field-08');

const swipe = (sheep: number, dir: Dir): SessionAction => ({ type: 'swipe', sheep, dir });
const select = (sheep: number): SessionAction => ({ type: 'select', sheep });
const runEnd = (runId: number): SessionAction => ({ type: 'runEnd', runId });
const undo: SessionAction = { type: 'undo' };
const restart: SessionAction = { type: 'restart' };

type Step = [sheep: number, dir: Dir];

/** Swipe, then finish the run it started (if any). */
function settle(s: Session, [sheep, dir]: Step): Session {
  const next = sessionReducer(s, swipe(sheep, dir));
  return next.run ? sessionReducer(next, runEnd(next.run.id)) : next;
}

function playOn(level: Level, steps: Step[]): Session {
  return steps.reduce(settle, initialSession(level));
}

/** The committed state after playing `steps` straight through `slide()`. */
function slideAll(level: Level, steps: Step[]): State {
  return steps.reduce<State>((st, [sheep, dir]) => {
    const r = slide(st, sheep, dir);
    expect(r.moved).toBe(true);
    return r.state;
  }, parseLevel(level));
}

/** Cell index on a 6-wide field, 0-based column and row. */
const C6 = (col: number, row: number) => row * 6 + col;

describe('two-sheep fields', () => {
  it('field 6 and field 8 are the two-sheep fields used here', () => {
    expect(FIELD6.id).toBe('field-06');
    expect(FIELD8.id).toBe('field-08');
    expect(parseLevel(FIELD6).sheep).toEqual([C6(1, 4), C6(2, 5)]);
    expect(parseLevel(FIELD8).sheep).toEqual([C6(4, 2), C6(4, 3)]);
  });
});

describe('selection: start, tap select (AC2, AC3, AC4, AC17)', () => {
  it('AC2/AC17: a fresh session selects sheep 0, with no movers and no buffered sheep', () => {
    for (const level of [FIELD6, FIELD8, LEVELS[0]]) {
      const s = initialSession(level);
      expect(s.selected).toBe(0);
      expect(s.movers).toEqual([]);
      expect(s.queuedSheep).toBeNull();
    }
  });

  it('AC3: select 1 from the start changes only the selection', () => {
    const s = initialSession(FIELD6);
    const t = sessionReducer(s, select(1));
    expect(t).not.toBe(s);
    expect(t.selected).toBe(1);
    expect(t.game).toBe(s.game);
    expect(t.game.moves).toBe(0);
    expect(t.history).toBe(s.history);
    expect(t.movers).toBe(s.movers);
    expect(t.run).toBe(s.run);
    expect(t.queued).toBe(s.queued);
    expect(t.queuedSheep).toBe(s.queuedSheep);
    expect(t.nextRunId).toBe(s.nextRunId);
    expect(t.start).toBe(s.start);
  });

  it('AC4: selecting the selected sheep returns the same session object', () => {
    const s = initialSession(FIELD6);
    expect(sessionReducer(s, select(0))).toBe(s);
    const t = sessionReducer(s, select(1));
    expect(sessionReducer(t, select(1))).toBe(t);
  });

  it('select of an index that is not a sheep returns the same session object', () => {
    const s = initialSession(FIELD6);
    for (const bad of [-1, 2, 7, 0.5, Number.NaN]) {
      expect(sessionReducer(s, select(bad))).toBe(s);
    }
    const one = initialSession(LEVELS[0]);
    expect(sessionReducer(one, select(1))).toBe(one);
  });
});

describe('selection: swipes (AC7, AC8)', () => {
  it('AC7: after 0R 0U, a swipe UP of sheep 1 moves it, selects it and records it as the mover', () => {
    const before = playOn(FIELD6, [
      [0, 'right'],
      [0, 'up'],
    ]);
    expect(before.selected).toBe(0);
    expect(before.movers).toEqual([0, 0]);

    const s = settle(before, [1, 'up']);
    expect(s.game).toEqual(
      slideAll(FIELD6, [
        [0, 'right'],
        [0, 'up'],
        [1, 'up'],
      ]),
    );
    expect(s.game.sheep[1]).not.toBe(before.game.sheep[1]);
    expect(s.game.moves).toBe(3);
    expect(s.selected).toBe(1);
    expect(s.movers).toEqual([0, 0, 1]);
    expect(s.history).toHaveLength(3);
  });

  it('AC8: a blocked swipe of the unselected sheep selects it, with no move and no history entry', () => {
    const s = initialSession(FIELD6);
    expect(slide(s.game, 1, 'down').moved).toBe(false); // sheep 1 is on the bottom row
    const t = sessionReducer(s, swipe(1, 'down'));
    expect(t.selected).toBe(1);
    expect(t.game).toBe(s.game);
    expect(t.game.moves).toBe(0);
    expect(t.history).toBe(s.history);
    expect(t.movers).toBe(s.movers);
    expect(t.run).toBeNull();
    expect(t.nextRunId).toBe(s.nextRunId);
  });

  it('a blocked swipe of the selected sheep changes nothing but the blocked mark', () => {
    const s = sessionReducer(initialSession(FIELD6), select(1));
    const t = sessionReducer(s, swipe(1, 'down'));
    expect(Object.keys(t).sort()).toEqual(Object.keys(s).sort());
    // Everything except `blocked` and `nextBlockedId` is identical, by reference.
    for (const key of Object.keys(s) as (keyof Session)[]) {
      if (key !== 'blocked' && key !== 'nextBlockedId') expect(t[key]).toBe(s[key]);
    }
  });
});

describe('selection during a run (AC13, Q1 = a)', () => {
  it('a buffered swipe keeps its own sheep and selects it when it is applied', () => {
    const s0 = initialSession(FIELD6);
    const s1 = sessionReducer(s0, swipe(0, 'right'));
    const runA = s1.run!;
    expect(runA.sheep).toBe(0);

    const s2 = sessionReducer(s1, swipe(1, 'up'));
    expect(s2.queued).toBe('up');
    expect(s2.queuedSheep).toBe(1);
    expect(s2.selected).toBe(0); // not selected until it is applied
    expect(s2.game).toBe(s1.game);

    const s3 = sessionReducer(s2, runEnd(runA.id));
    expect(s3.game).toEqual(
      slideAll(FIELD6, [
        [0, 'right'],
        [1, 'up'],
      ]),
    );
    expect(s3.run).not.toBeNull();
    expect(s3.run!.sheep).toBe(1);
    expect(s3.selected).toBe(1);
    expect(s3.movers).toEqual([0, 1]);
    expect(s3.queued).toBeNull();
    expect(s3.queuedSheep).toBeNull();
  });

  it('the latest buffered swipe wins, with its own sheep', () => {
    let s = sessionReducer(initialSession(FIELD6), swipe(0, 'right'));
    s = sessionReducer(s, swipe(1, 'up'));
    s = sessionReducer(s, swipe(0, 'up'));
    expect(s.queued).toBe('up');
    expect(s.queuedSheep).toBe(0);
  });

  it('a select during a run applies at once and keeps the buffer', () => {
    let s = sessionReducer(initialSession(FIELD6), swipe(0, 'right'));
    s = sessionReducer(s, swipe(1, 'up'));
    const t = sessionReducer(s, select(1));
    expect(t.selected).toBe(1);
    expect(t.run).toBe(s.run);
    expect(t.queued).toBe('up');
    expect(t.queuedSheep).toBe(1);
    expect(t.game).toBe(s.game);
    expect(t.history).toBe(s.history);
    expect(t.movers).toBe(s.movers);
  });

  it('a blocked buffered swipe of the unselected sheep still selects it at runEnd', () => {
    let s = sessionReducer(initialSession(FIELD6), swipe(0, 'right'));
    const runA = s.run!;
    s = sessionReducer(s, swipe(1, 'down')); // sheep 1 is on the bottom row
    s = sessionReducer(s, runEnd(runA.id));
    expect(s.run).toBeNull();
    expect(s.selected).toBe(1);
    expect(s.game.moves).toBe(1);
    expect(s.movers).toEqual([0]);
  });

  it('undo during a run with a buffered swipe drops the buffer and selects the run\'s sheep', () => {
    let s = sessionReducer(initialSession(FIELD6), select(1));
    s = sessionReducer(s, swipe(0, 'right')); // swipe started on sheep 0: selects it
    const runA = s.run!;
    s = sessionReducer(s, swipe(1, 'up'));
    s = sessionReducer(s, select(1));
    expect(s.queuedSheep).toBe(1);

    const u = sessionReducer(s, undo);
    expect(u.run).toBeNull();
    expect(u.queued).toBeNull();
    expect(u.queuedSheep).toBeNull();
    expect(u.game).toEqual(parseLevel(FIELD6));
    expect(u.selected).toBe(0);
    expect(u.movers).toEqual([]);
    expect(sessionReducer(u, runEnd(runA.id))).toBe(u);
  });

  it('restart during a run with a buffered swipe drops the buffer and selects sheep 0', () => {
    let s = playOn(FIELD6, [[1, 'up']]);
    s = sessionReducer(s, swipe(1, 'down'));
    const runA = s.run!;
    expect(runA).not.toBeNull();
    s = sessionReducer(s, swipe(0, 'right'));
    expect(s.queuedSheep).toBe(0);

    const r = sessionReducer(s, restart);
    expect(r.run).toBeNull();
    expect(r.queued).toBeNull();
    expect(r.queuedSheep).toBeNull();
    expect(r.selected).toBe(0);
    expect(r.movers).toEqual([]);
    expect(sessionReducer(r, runEnd(runA.id))).toBe(r);
  });
});

describe('undo and restart selection (AC14, AC15, A1)', () => {
  const STEPS: Step[] = [
    [0, 'right'],
    [0, 'up'],
    [1, 'up'],
  ];

  it('AC14: undo selects the sheep that made the undone move, even after selecting the other one', () => {
    const played = sessionReducer(playOn(FIELD6, STEPS), select(0));
    expect(played.selected).toBe(0);

    const u = sessionReducer(played, undo);
    expect(u.game).toEqual(slideAll(FIELD6, STEPS.slice(0, 2)));
    expect(u.game.moves).toBe(2);
    expect(u.selected).toBe(1);
    expect(u.movers).toEqual([0, 0]);

    const u2 = sessionReducer(sessionReducer(u, select(1)), undo);
    expect(u2.selected).toBe(0);
    expect(u2.movers).toEqual([0]);
  });

  it('AC15: restart restores the starting layout with sheep 0 selected', () => {
    const played = playOn(FIELD6, STEPS);
    expect(played.selected).toBe(1);
    const r = sessionReducer(played, restart);
    expect(r.game).toEqual(parseLevel(FIELD6));
    expect(r.selected).toBe(0);
    expect(r.movers).toEqual([]);
    expect(r.history).toEqual([]);
    expect(r.queuedSheep).toBeNull();
  });
});

describe('finished fields ignore selection (AC16, AC17)', () => {
  const FLOWERBED_8 = C6(5, 4); // column 6, row 5

  it('AC16: field 8 1R 1D tramples the flowerbed; select and swipes change nothing; undo goes on', () => {
    const failed = playOn(FIELD8, [
      [1, 'right'],
      [1, 'down'],
    ]);
    expect(failed.game.failed).toBe(true);
    expect(failed.game.trampled).toBe(FLOWERBED_8);
    expect(failed.selected).toBe(1);

    expect(sessionReducer(failed, select(0))).toBe(failed);
    for (const sheep of [0, 1]) {
      for (const dir of DIRS) {
        expect(sessionReducer(failed, swipe(sheep, dir))).toBe(failed);
      }
    }

    const u = sessionReducer(failed, undo);
    expect(u.game).toEqual(slideAll(FIELD8, [[1, 'right']]));
    expect(u.game.failed).toBe(false);
    expect(u.selected).toBe(1);
    const t = sessionReducer(u, select(0));
    expect(t.selected).toBe(0);
  });

  it('AC16: a select during the fatal run is ignored', () => {
    let s = playOn(FIELD8, [[1, 'right']]);
    s = sessionReducer(s, swipe(1, 'down'));
    expect(s.run).not.toBeNull();
    expect(s.game.failed).toBe(true);
    expect(sessionReducer(s, select(0))).toBe(s);
  });

  it('AC17: field 6 cleared at par ignores select and swipes', () => {
    const sol = solve(FIELD6);
    expect(sol).not.toBeNull();
    expect(sol!.par).toBe(FIELD6.par);
    const cleared = playOn(
      FIELD6,
      sol!.solution.map((m): Step => [m.sheep, m.dir]),
    );
    expect(isCleared(cleared.game)).toBe(true);
    expect(cleared.game.moves).toBe(FIELD6.par);

    const other = 1 - cleared.selected;
    expect(sessionReducer(cleared, select(other))).toBe(cleared);
    for (const sheep of [0, 1]) {
      for (const dir of DIRS) {
        expect(sessionReducer(cleared, swipe(sheep, dir))).toBe(cleared);
      }
    }
  });
});

describe('selection property (AC20)', () => {
  type Act =
    | { kind: 'swipe'; sheep: number; dir: Dir }
    | { kind: 'select'; sheep: number }
    | { kind: 'end'; stale: number }
    | { kind: 'undo' }
    | { kind: 'restart' };

  const actArb: fc.Arbitrary<Act> = fc.oneof(
    {
      weight: 4,
      arbitrary: fc.record({
        kind: fc.constant('swipe' as const),
        sheep: fc.integer({ min: 0, max: 1 }),
        dir: fc.constantFrom(...DIRS),
      }),
    },
    {
      weight: 3,
      arbitrary: fc.record({ kind: fc.constant('select' as const), sheep: fc.integer({ min: -1, max: 2 }) }),
    },
    {
      weight: 3,
      arbitrary: fc.record({ kind: fc.constant('end' as const), stale: fc.integer({ min: 0, max: 2 }) }),
    },
    { weight: 1, arbitrary: fc.constant({ kind: 'undo' as const }) },
    { weight: 1, arbitrary: fc.constant({ kind: 'restart' as const }) },
  );

  it.each([
    [FIELD6.id, FIELD6],
    [FIELD8.id, FIELD8],
  ] as const)('%s: select is bookkeeping only, and the selection fields stay consistent', (_id, level) => {
    fc.assert(
      fc.property(fc.array(actArb, { maxLength: 40 }), (acts) => {
        let s = initialSession(level);
        for (const act of acts) {
          let action: SessionAction;
          if (act.kind === 'swipe') action = swipe(act.sheep, act.dir);
          else if (act.kind === 'select') action = select(act.sheep);
          else if (act.kind === 'end') {
            const current = s.run ? s.run.id : s.nextRunId;
            action = runEnd(current - act.stale);
          } else action = { type: act.kind };

          const prev = s;
          s = sessionReducer(prev, action);

          if (action.type === 'select') {
            expect(s.game).toBe(prev.game);
            expect(s.history).toBe(prev.history);
            expect(s.movers).toBe(prev.movers);
            expect(s.run).toBe(prev.run);
            expect(s.queued).toBe(prev.queued);
            expect(s.queuedSheep).toBe(prev.queuedSheep);
            expect(s.nextRunId).toBe(prev.nextRunId);
            const applies =
              action.sheep !== prev.selected &&
              (action.sheep === 0 || action.sheep === 1) &&
              !prev.game.failed &&
              !isCleared(prev.game);
            expect(s.selected).toBe(applies ? action.sheep : prev.selected);
          }

          expect(s.movers).toHaveLength(s.history.length);
          expect(s.queuedSheep === null).toBe(s.queued === null);
          expect(s.selected).toBeGreaterThanOrEqual(0);
          expect(s.selected).toBeLessThan(s.game.sheep.length);
          // movers[k] is the sheep that moved between history[k] and the next state.
          s.movers.forEach((m, k) => {
            const before = s.history[k];
            const after = k + 1 < s.history.length ? s.history[k + 1] : s.game;
            expect(after.sheep[m]).not.toBe(before.sheep[m]);
            expect(after.sheep[1 - m]).toBe(before.sheep[1 - m]);
          });
        }
      }),
      { numRuns: 200 },
    );
  });
});

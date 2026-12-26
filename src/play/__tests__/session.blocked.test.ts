/// <reference types="jest" />
/**
 * The blocked mark in the session reducer (AC10, AC11): set by each blocked swipe
 * when it is applied, cleared by the next move, undo or restart, and nothing else
 * in the session changes with it.
 */
import type { Dir, Level } from '../../game';
import { initialSession, sessionReducer } from '../session';
import type { Session } from '../session';
import { sheepPoses } from '../sheepPose';

const start = (rows: string[]) => initialSession({ id: 'synthetic', rows, par: 1 } satisfies Level);
const swipe = (s: Session, dir: Dir, sheep = 0) => sessionReducer(s, { type: 'swipe', sheep, dir });
const finish = (s: Session) => sessionReducer(s, { type: 'runEnd', runId: s.run!.id });

/** Sheep 0 eats two to the right and is then blocked right and up. Sheep 1 is blocked left. */
const FIELD = ['Sgg', 'S..', 'g..'];
const moved = () => finish(swipe(start(FIELD), 'right'));

/** `after` is `before` but for the mark, and `selected` when the other sheep was swiped. */
function expectUntouched(after: Session, before: Session): void {
  const { blocked: _a, nextBlockedId: _b, selected: _c, ...rest } = before;
  expect(Object.keys(after).sort()).toEqual(Object.keys(before).sort());
  for (const key of Object.keys(rest) as (keyof typeof rest)[]) expect(after[key]).toBe(before[key]);
  expect(sheepPoses(after)).toEqual(sheepPoses(before));
}

describe('a blocked swipe sets the mark (AC10)', () => {
  it('none at the start, after a move or while a swipe is only buffered', () => {
    const s = start(FIELD);
    expect(s.blocked).toBeNull();
    expect(s.nextBlockedId).toBe(1);
    const running = swipe(s, 'right');
    expect(running.blocked).toBeNull();
    expect(swipe(running, 'up').blocked).toBeNull();
    expect(finish(running).blocked).toBeNull();
  });

  it('idle: names the sheep and the direction, and nothing else changes', () => {
    const before = moved();
    expect(before.munch).not.toBeNull();
    const after = swipe(before, 'up');
    expect(after.blocked).toEqual({ id: 1, sheep: 0, dir: 'up' });
    expect(after.nextBlockedId).toBe(2);
    expect(after.selected).toBe(0);
    expectUntouched(after, before);
  });

  it('buffered: set when the run ends, and otherwise as that run ending on its own', () => {
    const running = swipe(start(FIELD), 'right');
    const alone = finish(running);
    const after = finish(swipe(running, 'right'));
    expect(after.blocked).toEqual({ id: 1, sheep: 0, dir: 'right' });
    expect(after.run).toBeNull();
    expect(after.queued).toBeNull();
    const { blocked: _a, nextBlockedId: _b, ...rest } = after;
    const { blocked: _c, nextBlockedId: _d, ...expected } = alone;
    expect(rest).toEqual(expected);
    expect(after.game).toBe(running.game);
  });

  it('the other sheep: it is selected, as today, and marked', () => {
    const before = moved();
    const after = swipe(before, 'left', 1);
    expect(after.blocked).toEqual({ id: 1, sheep: 1, dir: 'left' });
    expect(after.selected).toBe(1);
    expectUntouched(after, before);
  });

  it('each repeat is a new mark with the next id', () => {
    const one = swipe(moved(), 'up');
    const two = swipe(one, 'up');
    expect(two.blocked).toEqual({ id: 2, sheep: 0, dir: 'up' });
    expect(two.nextBlockedId).toBe(3);
  });

  it('a select keeps it', () => {
    const s = swipe(moved(), 'up');
    expect(sessionReducer(s, { type: 'select', sheep: 1 }).blocked).toBe(s.blocked);
  });

  it.each([
    ['failed', ['Sf', 'g.']],
    ['cleared', ['Sg']],
  ])('no mark on a %s field, also for a swipe buffered before it ended', (_how, rows) => {
    const running = swipe(start(rows), 'right');
    expect(finish(swipe(running, 'up')).blocked).toBeNull();
    const over = finish(running);
    expect(swipe(over, 'up')).toBe(over);
  });
});

describe('what clears the mark (AC11)', () => {
  it('a move, in the same update', () => {
    const s = swipe(swipe(moved(), 'up'), 'down');
    expect(s.run).not.toBeNull();
    expect(s.blocked).toBeNull();
    expect(s.nextBlockedId).toBe(2);
    expect(swipe(finish(s), 'down').blocked!.id).toBe(2);
  });

  it.each(['undo', 'restart'] as const)('%s, and the next id still grows', (type) => {
    const s = sessionReducer(swipe(moved(), 'up'), { type });
    expect(s.blocked).toBeNull();
    expect(s.nextBlockedId).toBe(2);
    expect(swipe(s, 'up').blocked).toEqual({ id: 2, sheep: 0, dir: 'up' });
  });

  it.each(['undo', 'restart'] as const)('%s with no move to take back does nothing', (type) => {
    const s = swipe(start(FIELD), 'up');
    expect(sessionReducer(s, { type })).toBe(s);
  });
});

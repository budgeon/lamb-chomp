/// <reference types="jest" />
/**
 * The munch mark in the session reducer (AC8, AC9, AC10): set when a run that
 * ate finishes on an unfinished field, cleared by the next move, undo or
 * restart, and never a reason to hold a swipe back.
 */
import { isCleared } from '../../game';
import type { Dir, Level } from '../../game';
import { initialSession, sessionReducer } from '../session';
import type { Session } from '../session';

function level(rows: string[]): Level {
  return { id: 'synthetic', rows, par: 1 };
}

const swipe = (s: Session, dir: Dir, sheep = 0) => sessionReducer(s, { type: 'swipe', sheep, dir });
const finish = (s: Session) => sessionReducer(s, { type: 'runEnd', runId: s.run!.id });
const start = (rows: string[]) => initialSession(level(rows));

/** Two bites to the right, with more grass below. Munching afterwards. */
const FIELD = ['Sgg.', '...g', 'g...'];
function munching(): Session {
  const s = finish(swipe(start(FIELD), 'right'));
  expect(s.munch).toEqual({ id: 1, sheep: 0, bites: 2 });
  return s;
}

describe('when a run leaves a munch (AC10)', () => {
  it('none at the start or while the run plays; set when a run that ate ends', () => {
    const s = start(FIELD);
    expect(s.munch).toBeNull();
    const running = swipe(s, 'right');
    expect(running.munch).toBeNull();
    const done = finish(running);
    expect(done.run).toBeNull();
    expect(done.munch).toEqual({ id: running.run!.id, sheep: 0, bites: 2 });
  });

  it('names the sheep that ate', () => {
    const s = finish(swipe(start(['Sg..', 'Sggg', 'g...']), 'right', 1));
    expect(s.munch).toEqual({ id: 1, sheep: 1, bites: 3 });
  });

  it('set after a run that ate and ended in mud', () => {
    const s = finish(swipe(start(['Sgm.', 'g...']), 'right'));
    expect(s.game.sheep[0]).toBe(2);
    expect(s.munch).toEqual({ id: 1, sheep: 0, bites: 1 });
  });

  it('null after a run with no bites', () => {
    const running = swipe(start(['S...', 'g...']), 'right');
    expect(running.run).not.toBeNull();
    expect(finish(running).munch).toBeNull();
  });

  it('null after a run that clears the field', () => {
    const running = swipe(start(['Sgg']), 'right');
    expect(isCleared(running.game)).toBe(true);
    expect(running.run!.bites).toHaveLength(2);
    expect(finish(running).munch).toBeNull();
  });

  it('null after a run that ate and entered a flowerbed', () => {
    const running = swipe(start(['Sgf', 'g..']), 'right');
    expect(running.game.failed).toBe(true);
    expect(running.run!.bites).toHaveLength(1);
    expect(finish(running).munch).toBeNull();
  });

  it('a late runEnd for an undone run leaves no munch', () => {
    const running = swipe(start(FIELD), 'right');
    const undone = sessionReducer(running, { type: 'undo' });
    const late = sessionReducer(undone, { type: 'runEnd', runId: running.run!.id });
    expect(late.munch).toBeNull();
  });
});

describe('swipes and a munch (AC8)', () => {
  it('a swipe that moves starts its run in the same update and clears the munch', () => {
    const s = swipe(munching(), 'down');
    expect(s.run).not.toBeNull();
    expect(s.run!.id).toBe(2);
    expect(s.queued).toBeNull();
    expect(s.munch).toBeNull();
  });

  it('the other sheep moving clears it too', () => {
    const s = finish(swipe(start(['Sg..', 'S...', 'g...']), 'right', 0));
    expect(s.munch).not.toBeNull();
    const other = swipe(s, 'right', 1);
    expect(other.run!.sheep).toBe(1);
    expect(other.munch).toBeNull();
  });

  it('a buffered swipe that moves goes straight to the next run, with no munch', () => {
    const s = finish(swipe(swipe(start(FIELD), 'right'), 'down'));
    expect(s.run!.id).toBe(2);
    expect(s.munch).toBeNull();
  });

  it('a buffered swipe that is blocked keeps the munch', () => {
    const s = finish(swipe(swipe(start(FIELD), 'right'), 'up'));
    expect(s.run).toBeNull();
    expect(s.munch).toEqual({ id: 1, sheep: 0, bites: 2 });
  });

  it('a blocked swipe and a select keep it', () => {
    const one = munching();
    expect(swipe(one, 'right').munch).toBe(one.munch);

    const two = finish(swipe(start(['Sg..', 'S...', 'g...']), 'right', 0));
    expect(two.munch).not.toBeNull();
    const chosen = sessionReducer(two, { type: 'select', sheep: 1 });
    expect(chosen.selected).toBe(1);
    expect(chosen.munch).toBe(two.munch);
    const blockedOther = swipe(two, 'left', 1);
    expect(blockedOther.selected).toBe(1);
    expect(blockedOther.munch).toBe(two.munch);
  });
});

describe('undo and restart clear a munch (AC9)', () => {
  it('undo', () => {
    const s = sessionReducer(munching(), { type: 'undo' });
    expect(s.game).toBe(s.start);
    expect(s.munch).toBeNull();
  });

  it('restart', () => {
    expect(sessionReducer(munching(), { type: 'restart' }).munch).toBeNull();
  });

  it('restart that leaves the sheep on the cell it is on', () => {
    // Right over tall grass and back: the sheep munches on its start cell.
    let s = finish(swipe(start(['SG.', 'g..']), 'right'));
    s = finish(swipe(s, 'left'));
    expect(s.game.sheep).toEqual(s.start.sheep);
    expect(s.munch).toEqual({ id: 2, sheep: 0, bites: 1 });
    const fresh = sessionReducer(s, { type: 'restart' });
    expect(fresh.game.sheep).toEqual(s.game.sheep);
    expect(fresh.munch).toBeNull();
  });
});

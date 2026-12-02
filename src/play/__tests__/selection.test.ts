/// <reference types="jest" />
import { DIRS, LEVELS, parseLevel, slide } from '../../game';
import { levelById } from '../../game/__testutils__/levels';
import type { Gesture } from '../../input/gesture';
import { gestureAction, sheepAt } from '../selection';

const FIELD1 = parseLevel(LEVELS[0]);
const FIELD6 = parseLevel(levelById('field-06'));
const TAP: Gesture = { kind: 'tap' };
const swipeG = (dir: (typeof DIRS)[number]): Gesture => ({ kind: 'swipe', dir });

describe('sheepAt (A4: committed cells)', () => {
  it('finds each sheep on its committed cell', () => {
    FIELD6.sheep.forEach((cell, i) => expect(sheepAt(FIELD6, cell)).toBe(i));
    expect(sheepAt(FIELD1, FIELD1.sheep[0])).toBe(0);
  });

  it('returns null for no cell and for cells without a sheep', () => {
    expect(sheepAt(FIELD6, null)).toBeNull();
    for (let c = 0; c < FIELD6.cells.length; c++) {
      if (!FIELD6.sheep.includes(c)) expect(sheepAt(FIELD6, c)).toBeNull();
    }
  });

  it('uses the committed state: after a slide the sheep is on its end cell only', () => {
    const r = slide(FIELD6, 0, 'right');
    expect(r.moved).toBe(true);
    expect(sheepAt(r.state, r.state.sheep[0])).toBe(0);
    expect(sheepAt(r.state, FIELD6.sheep[0])).toBeNull();
  });
});

describe('gestureAction', () => {
  it('AC1: a tap on a one-sheep field does nothing, on the sheep or anywhere else', () => {
    expect(gestureAction(FIELD1, 0, 0, TAP)).toBeNull();
    expect(gestureAction(FIELD1, 0, null, TAP)).toBeNull();
    // Whatever `selected` is passed in (even a stale value), a one-sheep field never selects.
    expect(gestureAction(FIELD1, 1, 0, TAP)).toBeNull();
  });

  it('AC1: a swipe on a one-sheep field always moves sheep 0', () => {
    for (const dir of DIRS) {
      expect(gestureAction(FIELD1, 0, 0, swipeG(dir))).toEqual({ type: 'swipe', sheep: 0, dir });
      expect(gestureAction(FIELD1, 0, null, swipeG(dir))).toEqual({ type: 'swipe', sheep: 0, dir });
    }
  });

  it('AC3: a tap on the unselected sheep selects it', () => {
    expect(gestureAction(FIELD6, 0, 1, TAP)).toEqual({ type: 'select', sheep: 1 });
    expect(gestureAction(FIELD6, 1, 0, TAP)).toEqual({ type: 'select', sheep: 0 });
  });

  it('AC4: a tap on the selected sheep or on no sheep does nothing', () => {
    expect(gestureAction(FIELD6, 0, 0, TAP)).toBeNull();
    expect(gestureAction(FIELD6, 1, 1, TAP)).toBeNull();
    expect(gestureAction(FIELD6, 0, null, TAP)).toBeNull();
    expect(gestureAction(FIELD6, 1, null, TAP)).toBeNull();
  });

  it('AC7: a swipe that starts on a sheep moves that sheep', () => {
    expect(gestureAction(FIELD6, 0, 1, swipeG('up'))).toEqual({ type: 'swipe', sheep: 1, dir: 'up' });
    expect(gestureAction(FIELD6, 1, 0, swipeG('left'))).toEqual({
      type: 'swipe',
      sheep: 0,
      dir: 'left',
    });
  });

  it('AC6: a swipe that starts on no sheep moves the selected sheep', () => {
    expect(gestureAction(FIELD6, 0, null, swipeG('right'))).toEqual({
      type: 'swipe',
      sheep: 0,
      dir: 'right',
    });
    expect(gestureAction(FIELD6, 1, null, swipeG('down'))).toEqual({
      type: 'swipe',
      sheep: 1,
      dir: 'down',
    });
  });
});

/// <reference types="jest" />
import * as fc from 'fast-check';

import { classifyGesture, FingerTracker, TAP_MAX_MS } from '../gesture';
import { swipeBetween } from '../swipe';

const O = { x: 100, y: 200 };
const at = (dx: number, dy: number) => ({ x: O.x + dx, y: O.y + dy });

describe('classifyGesture', () => {
  it('uses a 500 ms tap window (A3)', () => {
    expect(TAP_MAX_MS).toBe(500);
  });

  // AC9: the 16 pt boundary, measured from touch-down.
  describe('16 pt threshold (AC9)', () => {
    it('15.9 pt at 100 ms is a tap', () => {
      expect(classifyGesture(O, at(15.9, 0), 100)).toEqual({ kind: 'tap' });
      expect(classifyGesture(O, at(0, -15.9), 100)).toEqual({ kind: 'tap' });
    });

    it.each([
      [16, 0],
      [-16, 0],
      [0, 16],
      [0, -16],
    ])('exactly 16 pt (%p, %p) at 100 ms is a swipe in swipeBetween direction', (dx, dy) => {
      const dir = swipeBetween(O, at(dx, dy));
      expect(dir).not.toBeNull();
      expect(classifyGesture(O, at(dx, dy), 100)).toEqual({ kind: 'swipe', dir });
    });

    it('a zero-length touch is a tap', () => {
      expect(classifyGesture(O, O, 0)).toEqual({ kind: 'tap' });
    });
  });

  // AC12 / A3: a long press under 16 pt is nothing.
  describe('500 ms tap window (AC12)', () => {
    it('under 16 pt at exactly 500 ms is a tap', () => {
      expect(classifyGesture(O, at(3, 4), 500)).toEqual({ kind: 'tap' });
    });

    it('under 16 pt at 500.1 ms is nothing', () => {
      expect(classifyGesture(O, at(3, 4), 500.1)).toBeNull();
      expect(classifyGesture(O, O, 5000)).toBeNull();
    });
  });

  it('a slow swipe (16+ pt after 5 s) is still a swipe', () => {
    expect(classifyGesture(O, at(0, 40), 5000)).toEqual({ kind: 'swipe', dir: 'down' });
    expect(classifyGesture(O, at(-16, 0), 500.1)).toEqual({ kind: 'swipe', dir: 'left' });
  });

  it.each([
    [{ x: NaN, y: 0 }, O, 100],
    [O, { x: 0, y: Infinity }, 100],
    [O, { x: -Infinity, y: 0 }, 100],
    [O, at(40, 0), NaN],
    [O, at(1, 1), Infinity],
  ])('non-finite input gives null (%p -> %p, %p ms)', (s, e, ms) => {
    expect(classifyGesture(s, e, ms)).toBeNull();
  });

  it('property: >= 16 pt is swipeBetween, < 16 pt is never a swipe, non-finite is null', () => {
    const coord = fc.oneof(
      fc.double({ min: -24, max: 24, noNaN: true }),
      fc.double({ min: -1000, max: 1000, noNaN: true }),
    );
    const ms = fc.oneof(
      fc.double({ min: 0, max: 1000, noNaN: true }),
      fc.constantFrom(TAP_MAX_MS, TAP_MAX_MS + 0.1),
    );
    fc.assert(
      fc.property(coord, coord, coord, coord, ms, (x0, y0, x1, y1, t) => {
        const start = { x: x0, y: y0 };
        const end = { x: x1, y: y1 };
        const g = classifyGesture(start, end, t);
        if (Math.hypot(x1 - x0, y1 - y0) >= 16) {
          expect(g).toEqual({ kind: 'swipe', dir: swipeBetween(start, end) });
        } else {
          expect(g?.kind).not.toBe('swipe');
          expect(g).toEqual(t <= TAP_MAX_MS ? { kind: 'tap' } : null);
        }
      }),
      { numRuns: 1000 },
    );

    const bad = fc.constantFrom(NaN, Infinity, -Infinity);
    const finite = fc.double({ min: -1000, max: 1000, noNaN: true });
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 4 }),
        bad,
        finite,
        finite,
        finite,
        finite,
        (slot, b, a1, a2, a3, a4) => {
          const v = [a1, a2, a3, a4, Math.abs(a1)];
          v[slot] = b;
          expect(classifyGesture({ x: v[0], y: v[1] }, { x: v[2], y: v[3] }, v[4])).toBeNull();
        },
      ),
      { numRuns: 300 },
    );
  });
});

describe('FingerTracker', () => {
  it('measures each finger from its own touch-down (AC10)', () => {
    const t = new FingerTracker();
    t.down(0, { x: 0, y: 0 }, 0, null); // resting finger
    t.down(1, { x: 100, y: 100 }, 1000, 1); // thumb on sheep 1
    t.move(1, { x: 100, y: 120 });
    expect(t.up(1, { x: 100, y: 140 }, 1100)).toEqual({
      gesture: { kind: 'swipe', dir: 'down' },
      startSheep: 1,
    });
    // The resting finger has not moved: a tap if lifted inside its window.
    expect(t.up(0, { x: 0, y: 0 }, 400)).toEqual({ gesture: { kind: 'tap' }, startSheep: null });
  });

  it('a resting finger never decides the thumb swipe direction (AC10, AC12)', () => {
    const t = new FingerTracker();
    t.down(0, { x: 200, y: 0 }, 0, 0); // resting finger far to the right, on sheep 0
    t.down(1, { x: 50, y: 300 }, 2000, null);
    // Thumb goes 20 pt left; the vector from finger 0 would point down-left (mostly down).
    expect(t.up(1, { x: 30, y: 300 }, 2050)).toEqual({
      gesture: { kind: 'swipe', dir: 'left' },
      startSheep: null,
    });
    // Resting finger lifts after 3 s without moving: nothing, even on a sheep.
    expect(t.up(0, { x: 202, y: 1 }, 3000)).toBeNull();
  });

  it('two swipes during a hold give two gestures, each on its own lift (AC11)', () => {
    const t = new FingerTracker();
    t.down(0, { x: 10, y: 10 }, 0, null); // held throughout
    t.down(1, { x: 100, y: 100 }, 100, 1);
    expect(t.up(1, { x: 130, y: 100 }, 200)).toEqual({
      gesture: { kind: 'swipe', dir: 'right' },
      startSheep: 1,
    });
    t.down(2, { x: 100, y: 100 }, 300, null);
    expect(t.up(2, { x: 100, y: 70 }, 400)).toEqual({
      gesture: { kind: 'swipe', dir: 'up' },
      startSheep: null,
    });
    expect(t.size).toBe(1);
  });

  it('a cancelled finger never classifies (AC25)', () => {
    const t = new FingerTracker();
    t.down(1, { x: 0, y: 0 }, 0, 1);
    t.move(1, { x: 0, y: 40 });
    t.cancel(1);
    expect(t.up(1, { x: 0, y: 40 }, 100)).toBeNull();
    expect(t.size).toBe(0);
  });

  it('a new down on a reused id starts a fresh track (AC25)', () => {
    const t = new FingerTracker();
    t.down(1, { x: 0, y: 0 }, 0, 1);
    t.cancel(1);
    t.down(1, { x: 50, y: 50 }, 1000, null);
    // Measured from the new touch-down (50,50), not the old one (0,0), and timed from 1000.
    expect(t.up(1, { x: 55, y: 50 }, 1200)).toEqual({ gesture: { kind: 'tap' }, startSheep: null });
  });

  it('down overwrites a still-tracked id', () => {
    const t = new FingerTracker();
    t.down(1, { x: 0, y: 0 }, 0, 1);
    t.down(1, { x: 50, y: 50 }, 100, null);
    expect(t.get(1)).toEqual({
      start: { x: 50, y: 50 },
      last: { x: 50, y: 50 },
      downAt: 100,
      startSheep: null,
    });
    expect(t.size).toBe(1);
  });

  it('up deletes the track; a second up gives null', () => {
    const t = new FingerTracker();
    t.down(3, { x: 0, y: 0 }, 0, null);
    expect(t.up(3, { x: 0, y: 0 }, 10)).not.toBeNull();
    expect(t.up(3, { x: 0, y: 0 }, 20)).toBeNull();
  });

  it('move and up on an unknown id are ignored', () => {
    const t = new FingerTracker();
    t.move(9, { x: 1, y: 1 });
    expect(t.size).toBe(0);
    expect(t.up(9, { x: 1, y: 1 }, 10)).toBeNull();
  });

  it('move updates last but classification uses the lift point', () => {
    const t = new FingerTracker();
    t.down(0, { x: 0, y: 0 }, 0, null);
    t.move(0, { x: 0, y: 40 });
    expect(t.get(0)?.last).toEqual({ x: 0, y: 40 });
    // Moved away and came back: a tap.
    expect(t.up(0, { x: 2, y: 2 }, 300)).toEqual({ gesture: { kind: 'tap' }, startSheep: null });
  });

  it('clear drops every track without classifying', () => {
    const t = new FingerTracker();
    t.down(0, { x: 0, y: 0 }, 0, 0);
    t.down(1, { x: 0, y: 0 }, 0, 1);
    t.clear();
    expect(t.size).toBe(0);
    expect(t.up(0, { x: 0, y: 40 }, 10)).toBeNull();
    expect(t.up(1, { x: 0, y: 0 }, 10)).toBeNull();
  });

  it('get returns a copy that cannot change the track', () => {
    const t = new FingerTracker();
    t.down(0, { x: 0, y: 0 }, 0, null);
    const copy = t.get(0)!;
    copy.start.x = 999;
    expect(t.up(0, { x: 0, y: 0 }, 10)).toEqual({ gesture: { kind: 'tap' }, startSheep: null });
  });
});

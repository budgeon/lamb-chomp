/**
 * How round each sheep is and which way it faces, worked out from the session.
 *
 * Nothing is stored: both follow from the counted moves (`history`, `movers`
 * and `game`), so undo and restart are right by construction. No React, React
 * Native or timers.
 *
 * - Size: what the sheep has eaten against its fair share, which is the field's
 *   grass divided by the number of sheep (tall grass counts twice). Thin below
 *   1/3 of the share, half full from 1/3, full from 2/3. The run now playing is
 *   left out, so the size changes when the sheep stops, never on the way.
 * - Side: the direction of the sheep's latest left or right move, including the
 *   run now playing. Up and down keep the side. No such move yet: left, as drawn.
 */
import { grassRemaining } from '../game';
import type { Session } from './session';

export type SheepSize = 'thin' | 'half' | 'full';
export type Side = 'left' | 'right';

export interface SheepPose {
  size: SheepSize;
  side: Side;
}

/** Compared in whole numbers, so the exact thresholds never depend on rounding. */
function sizeOf(eaten: number, sheepCount: number, total: number): SheepSize {
  const scaled = 3 * eaten * sheepCount;
  if (scaled >= 2 * total) return 'full';
  return scaled >= total ? 'half' : 'thin';
}

/** One pose per sheep, in scan order. */
export function sheepPoses(
  s: Pick<Session, 'game' | 'run' | 'start' | 'history' | 'movers'>,
): SheepPose[] {
  const { width } = s.game;
  const count = s.start.sheep.length;
  const eaten = s.start.sheep.map(() => 0);
  const sides = s.start.sheep.map((): Side => 'left');

  s.movers.forEach((sheep, k) => {
    const before = s.history[k];
    const after = s.history[k + 1] ?? s.game;
    const dx = (after.sheep[sheep] % width) - (before.sheep[sheep] % width);
    if (dx !== 0) sides[sheep] = dx > 0 ? 'right' : 'left';
    const playing = s.run !== null && k === s.movers.length - 1;
    if (!playing) eaten[sheep] += grassRemaining(before) - grassRemaining(after);
  });

  const total = grassRemaining(s.start);
  return eaten.map((e, i) => ({ size: sizeOf(e, count, total), side: sides[i] }));
}

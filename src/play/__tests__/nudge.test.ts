/// <reference types="jest" />
import { DIRS } from '../../game';
import { BITE_LEAD } from '../chew';
import { NUDGE, leanOf } from '../nudge';
import { STEP_MS } from '../session';

describe('nudge', () => {
  it('leans 10% of a cell towards the obstacle, on one axis', () => {
    expect(leanOf('up')).toEqual({ x: 0, y: -0.1 });
    expect(leanOf('down')).toEqual({ x: 0, y: 0.1 });
    expect(leanOf('left')).toEqual({ x: -0.1, y: 0 });
    expect(leanOf('right')).toEqual({ x: 0.1, y: 0 });
    expect(DIRS).toHaveLength(4);
  });

  it('takes 220 ms: 51 out and 169 back', () => {
    expect([NUDGE.upMs, NUDGE.backMs]).toEqual([51, 169]);
    expect(NUDGE.upMs + NUDGE.backMs).toBe(220);
  });

  it('is cut short before a new run\'s first dip', () => {
    expect(NUDGE.restMs).toBeLessThan(BITE_LEAD * STEP_MS);
  });
});

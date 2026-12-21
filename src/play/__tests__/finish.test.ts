/// <reference types="jest" />
/** Finish timeline (groundwork for AC12 and AC17): the wash and the hop are over before the card mounts. */
import { FINISH } from '../finish';

describe('FINISH timeline', () => {
  it('the hop and the wash end by cardAtMs, and the card is fully in at about 1.1 s', () => {
    expect(FINISH.hopDelayMs + FINISH.hopUpMs + FINISH.hopDownMs).toBeLessThanOrEqual(FINISH.cardAtMs);
    expect(FINISH.washUpMs + FINISH.washDownMs).toBeLessThanOrEqual(FINISH.cardAtMs);
    expect(FINISH.cardAtMs + FINISH.cardFadeMs).toBeGreaterThanOrEqual(1000);
    expect(FINISH.cardAtMs + FINISH.cardFadeMs).toBeLessThanOrEqual(1200);
    expect(FINISH.washPeak).toBeGreaterThan(0);
    expect(FINISH.washPeak).toBeLessThan(1);
  });
});

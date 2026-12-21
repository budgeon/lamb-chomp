/// <reference types="jest" />
/**
 * Issue #36: a hand-edited save whose field entry claims a different rating
 * (stars or badge) than its bestMoves earns must not change what the field
 * pays. Sibling of progress.droppedEntryCoins.test.ts (#12).
 *
 * Invariant (v1 saves, which load as v2 with nothing spent or bought), as in
 * #12: after loading and replaying, the balance equals the value of the saved
 * bests, sum(coinsForClear(NO_BEST, best)),
 * and each kept best's rating is what its bestMoves earns (rateClear), which is
 * what honest play always produces.
 */
import { LEVELS, rateClear } from '../../game';
import { NO_BEST, coinsForClear } from '../../economy/check';
import { ECONOMY } from '../../economy/config';
import { parseProgress, recordClear } from '../progress';
import type { Progress } from '../progress';

const EARN = ECONOMY.earn;
const FIELD1 = LEVELS[0]; // field-01, par 5: 5 moves {3, badge} 25; 6 moves {3} 20; 7-8 moves {2} 15; 9+ {1} 10

const valueOf = (p: Progress) =>
  Object.values(p.fields).reduce((sum, e) => sum + coinsForClear(EARN, NO_BEST, e), 0);

const replay = (saved: object, moves: number) => {
  const loaded = parseProgress(JSON.stringify(saved)).progress;
  return { loaded, ...recordClear(loaded, FIELD1, moves, EARN) };
};

describe('issue #36: a saved rating that disagrees with bestMoves does not pay extra coins', () => {
  it('field-01 saved as {1 star, no badge, bestMoves 5} with 25 coins: a par replay leaves 25, not 40 (the report)', () => {
    expect(FIELD1).toMatchObject({ id: 'field-01', par: 5 });
    expect(rateClear(5, 5)).toEqual({ stars: 3, badge: true });
    const { progress, outcome } = replay(
      { version: 1, coins: 25, fields: { 'field-01': { stars: 1, badge: false, bestMoves: 5 } } },
      FIELD1.par,
    );
    expect(progress.fields['field-01']).toEqual({ stars: 3, badge: true, bestMoves: 5 });
    expect(outcome.coins).toBe(0);
    expect(progress.coins).toBe(25);
    expect(progress.coins).toBe(valueOf(progress));
  });

  it.each<[string, { stars: number; badge: boolean; bestMoves: number }, number, number]>([
    // [case, saved field-01 entry, saved coins (the honest value of bestMoves), replay moves]
    // Understated: the replay pays the difference again.
    ['2 stars at par', { stars: 2, badge: false, bestMoves: 5 }, 25, 5],
    ['3 stars, badge false at par', { stars: 3, badge: false, bestMoves: 5 }, 25, 5],
    ['1 star at 6 moves (3-star range)', { stars: 1, badge: false, bestMoves: 6 }, 20, 6],
    ['1 star at 8 moves (2-star range)', { stars: 1, badge: false, bestMoves: 8 }, 15, 8],
  ])('understated, %s: a replay at bestMoves pays nothing', (_case, entry, saved, moves) => {
    const { progress, outcome } = replay({ version: 1, coins: saved, fields: { 'field-01': entry } }, moves);
    expect(progress.fields['field-01']).toEqual({ ...rateClear(5, entry.bestMoves), bestMoves: entry.bestMoves });
    expect(outcome.coins).toBe(0);
    expect(progress.coins).toBe(saved);
    expect(progress.coins).toBe(valueOf(progress));
  });

  it.each<[string, { stars: number; badge: boolean; bestMoves: number }, number]>([
    // [case, saved field-01 entry, saved coins (the honest value of bestMoves)]
    // Overstated: no coins are paid twice, but the field shows a rating it never earned,
    // and the overstated part can never be earned by play.
    ['3 stars at 8 moves (2-star range)', { stars: 3, badge: false, bestMoves: 8 }, 15],
    ['3 stars and badge at 6 moves', { stars: 3, badge: true, bestMoves: 6 }, 20],
  ])('overstated, %s: the kept best is what bestMoves earns', (_case, entry, saved) => {
    const { loaded, progress } = replay({ version: 1, coins: saved, fields: { 'field-01': entry } }, entry.bestMoves);
    expect(loaded.fields['field-01']).toEqual({ ...rateClear(5, entry.bestMoves), bestMoves: entry.bestMoves });
    expect(progress.coins).toBe(saved);
    expect(progress.coins).toBe(valueOf(progress));
  });

  it.each<[string, { stars: number; badge: boolean; bestMoves: number }, number, number]>([
    // [case, saved field-01 entry (badge already matches bestMoves), saved coins above the true value, true value]
    // Only stars disagree, so the stars mismatch alone must count as lost and cap the balance (#12).
    ['overstated {3 stars, no badge, bestMoves 8}', { stars: 3, badge: false, bestMoves: 8 }, 20, 15],
    ['understated {1 star, no badge, bestMoves 6}', { stars: 1, badge: false, bestMoves: 6 }, 25, 20],
  ])('%s saved with more coins than it is worth: capped at its real value', (_case, entry, saved, value) => {
    const { loaded, progress, outcome } = replay(
      { version: 1, coins: saved, fields: { 'field-01': entry } },
      entry.bestMoves,
    );
    expect(loaded.coins).toBe(value);
    expect(outcome.coins).toBe(0);
    expect(progress.coins).toBe(value);
    expect(progress.coins).toBe(valueOf(progress));
  });

  it('overstated {3 stars, badge, bestMoves 7} with an invalid balance: rebuilt at its real value 15, not 25', () => {
    const loaded = parseProgress(
      JSON.stringify({ version: 1, coins: 'x', fields: { 'field-01': { stars: 3, badge: true, bestMoves: 7 } } }),
    ).progress;
    expect(loaded.coins).toBe(15);
  });
});

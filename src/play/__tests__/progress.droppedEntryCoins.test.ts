/// <reference types="jest" />
/**
 * Issue #12: a hand-edited save whose field entry is dropped (or cleaned) on
 * load must not let that field pay its first-clear coins a second time.
 *
 * Invariant (v1 saves, which load as v2 with nothing spent or bought): after
 * loading and replaying, the balance equals the value of the saved bests,
 * sum(coinsForClear(NO_BEST, best)), which is what honest play always produces
 * (see the coins property in progress.test.ts). The v2 form with spending is
 * in progress.v2.test.ts.
 */
import { LEVELS } from '../../game';
import { NO_BEST, coinsForClear } from '../../economy/check';
import { ECONOMY } from '../../economy/config';
import { defaultProgress, parseProgress, recordClear } from '../progress';
import type { Progress } from '../progress';

const EARN = ECONOMY.earn;
const FIELD1 = LEVELS[0]; // field-01, par 5: a par clear is worth 25 (10 + 10 + badge 5)

const valueOf = (p: Progress) =>
  Object.values(p.fields).reduce((sum, e) => sum + coinsForClear(EARN, NO_BEST, e), 0);

describe('issue #12: a dropped entry does not pay its first-clear coins twice', () => {
  it('field-01 saved with bestMoves below par and its 25 coins counted: a par replay leaves 25 coins, not 50', () => {
    expect(FIELD1).toMatchObject({ id: 'field-01', par: 5 });
    const edited = JSON.stringify({
      version: 1,
      coins: 25, // field-01's {3 stars, badge} payout, as an honest save would hold
      fields: { 'field-01': { stars: 3, badge: true, bestMoves: 4 } }, // 4 < par 5: hand-edited
    });

    const loaded = parseProgress(edited).progress;
    expect(loaded.fields).toEqual({}); // the entry is dropped, as designed

    const { progress } = recordClear(loaded, FIELD1, FIELD1.par, EARN);
    expect(progress.fields['field-01']).toEqual({ stars: 3, badge: true, bestMoves: 5 });
    expect(progress.coins).toBe(valueOf(progress)); // 25
  });

  const replayAtPar = (saved: object) => {
    const loaded = parseProgress(JSON.stringify(saved)).progress;
    return { loaded, ...recordClear(loaded, FIELD1, FIELD1.par, EARN) };
  };

  it('field-01 saved with bad stars and its 25 coins counted: a par replay leaves 25 coins', () => {
    for (const stars of [0, '3']) {
      const { loaded, progress, outcome } = replayAtPar({
        version: 1,
        coins: 25,
        fields: { 'field-01': { stars, badge: true, bestMoves: 5 } },
      });
      expect(loaded.fields).toEqual({});
      expect(outcome.firstClear).toBe(true);
      expect(progress.coins).toBe(25);
      expect(progress.coins).toBe(valueOf(progress));
    }
  });

  it('a cleared badge does not let the 5-coin badge bonus be paid twice', () => {
    // {3, badge "yes"} loads as {3, no badge} (worth 20); the saved 25 included the badge.
    const { loaded, progress, outcome } = replayAtPar({
      version: 1,
      coins: 25,
      fields: { 'field-01': { stars: 3, badge: 'yes', bestMoves: 6 } },
    });
    expect(loaded.fields['field-01']).toEqual({ stars: 3, badge: false, bestMoves: 6 });
    expect(loaded.coins).toBe(20);
    expect(outcome.coins).toBe(5);
    expect(progress.coins).toBe(25);
    expect(progress.coins).toBe(valueOf(progress));
  });

  it.each<[string, unknown, number, number, Record<string, unknown>]>([
    // [case, saved field-01 entry, saved coins (its claimed payout), loaded coins, loaded fields]
    ['a non-object entry "x"', 'x', 25, 0, {}],
    ['a null entry', null, 25, 0, {}],
    ['a missing bestMoves', { stars: 3, badge: true }, 25, 0, {}],
    ['a non-integer bestMoves 5.5', { stars: 3, badge: true, bestMoves: 5.5 }, 25, 0, {}],
    // {2, badge} claims 15 + 5; it loads as {2, no badge}, worth 15.
    ['a badge on 2 stars', { stars: 2, badge: true, bestMoves: 7 }, 20, 15, { 'field-01': { stars: 2, badge: false, bestMoves: 7 } }],
    // No badge key at bestMoves == par: the rating is re-derived from bestMoves, so it loads as
    // {3, badge, 5}, worth 25 = min(25, 25) (#36; owner decision 21 Dec 2026, "keep and correct").
    // Before #36 it loaded as {3, no badge} with 20 (review-1, #12). The end check is unchanged.
    ['no badge key', { stars: 3, bestMoves: 5 }, 25, 25, { 'field-01': { stars: 3, badge: true, bestMoves: 5 } }],
  ])('%s: a par replay of field-01 leaves 25 coins, not more', (_case, entry, saved, loadedCoins, loadedFields) => {
    const { loaded, progress } = replayAtPar({ version: 1, coins: saved, fields: { 'field-01': entry } });
    expect(loaded.fields).toEqual(loadedFields);
    expect(loaded.coins).toBe(loadedCoins);
    expect(progress.fields['field-01']).toEqual({ stars: 3, badge: true, bestMoves: 5 });
    expect(progress.coins).toBe(25);
    expect(progress.coins).toBe(valueOf(progress));
  });

  it('a missing fields key backs no coins: a par replay of field-01 leaves 25, not 50', () => {
    const { loaded, progress } = replayAtPar({ version: 1, coins: 25 });
    expect(loaded).toEqual({ ...defaultProgress(), coins: 0, fields: {} });
    expect(progress.coins).toBe(25);
  });

  it.each([
    [5, 5], // saved below the kept value: kept, never raised to 15
    [40, 15], // saved above the kept value: capped at 15
  ])('a load never adds coins: saved %i loads as min(saved, kept value 15) = %i', (saved, expected) => {
    // field-01 dropped (bestMoves < par); field-02 {2 stars} kept, worth 10 + 5 = 15.
    const kept = { stars: 2, badge: false, bestMoves: LEVELS[1].par + 3 };
    const loaded = parseProgress(
      JSON.stringify({
        version: 1,
        coins: saved,
        fields: { 'field-01': { stars: 3, badge: true, bestMoves: 4 }, 'field-02': kept },
      }),
    ).progress;
    expect(loaded.fields).toEqual({ 'field-02': kept });
    expect(valueOf(loaded)).toBe(15);
    expect(loaded.coins).toBe(expected);
  });
});

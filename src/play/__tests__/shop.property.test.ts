/// <reference types="jest" />
/**
 * Purchase logic property (AC10, AC20): any sequence of buys, equips and clears.
 *
 * - coins never go negative;
 * - coins + spent changes only by each clear's payout (a buy moves coins into
 *   spent, an equip moves nothing);
 * - spent equals the prices of the owned looks, so each look is charged at most once;
 * - every equipped look is its slot's starter or an owned look of that slot;
 * - the result survives a save round trip unchanged.
 */
import * as fc from 'fast-check';

import { LEVELS } from '../../game';
import { CATEGORIES, findCosmetic } from '../../economy/catalog';
import { ECONOMY } from '../../economy/config';
import type { CosmeticCategory } from '../../economy/config';
import { defaultProgress, parseProgress, recordClear, serializeProgress } from '../progress';
import type { Progress } from '../progress';
import { buyCosmetic, equipCosmetic } from '../shop';

const CATALOG = ECONOMY.catalog;
const EARN = ECONOMY.earn;
// Every catalogue id plus ids the catalogue does not know.
const IDS = [...CATALOG.map((c) => c.id), 'skin-cream', 'fence-stone', ''];

type Op =
  | { kind: 'buy'; id: string }
  | { kind: 'equip'; slot: CosmeticCategory; id: string }
  | { kind: 'clear'; index: number; moves: number };

const opArb: fc.Arbitrary<Op> = fc.oneof(
  fc.record({ kind: fc.constant('buy' as const), id: fc.constantFrom(...IDS) }),
  fc.record({
    kind: fc.constant('equip' as const),
    slot: fc.constantFrom(...CATEGORIES),
    id: fc.constantFrom(...IDS),
  }),
  fc
    .integer({ min: 0, max: LEVELS.length - 1 })
    .chain((index) =>
      fc.record({
        kind: fc.constant('clear' as const),
        index: fc.constant(index),
        moves: fc.integer({ min: LEVELS[index].par, max: 3 * LEVELS[index].par + 3 }),
      }),
    ),
);

function checkInvariants(p: Progress) {
  expect(Number.isSafeInteger(p.coins)).toBe(true);
  expect(p.coins).toBeGreaterThanOrEqual(0);
  expect(p.owned).toEqual([...new Set(p.owned)].sort());
  const ownedValue = p.owned.reduce((sum, id) => sum + findCosmetic(CATALOG, id)!.price, 0);
  expect(p.spent).toBe(ownedValue);
  for (const slot of CATEGORIES) {
    const item = findCosmetic(CATALOG, p.equipped[slot]);
    expect(item?.category).toBe(slot);
    expect(item!.starter === true || p.owned.includes(item!.id)).toBe(true);
  }
}

describe('buy / equip / clear property (AC10, AC20)', () => {
  it('never negative, charged at most once, equipped always owned, ledger holds, round trip stable', () => {
    fc.assert(
      fc.property(
        // A starting balance (as if credited by a coin pack) so buys happen early as well as late.
        fc.integer({ min: 0, max: 1500 }),
        fc.array(opArb, { maxLength: 60 }),
        (start, ops) => {
          let p: Progress = { ...defaultProgress(), coins: start, purchased: start };
          let paid = 0;
          const charges = new Map<string, number>();
          for (const op of ops) {
            const before = p;
            if (op.kind === 'clear') {
              const r = recordClear(p, LEVELS[op.index], op.moves, EARN);
              paid += r.outcome.coins;
              p = r.progress;
            } else if (op.kind === 'buy') {
              p = buyCosmetic(p, op.id);
              if (p !== before) {
                charges.set(op.id, (charges.get(op.id) ?? 0) + 1);
                expect(before.coins - p.coins).toBe(findCosmetic(CATALOG, op.id)!.price);
                expect(p.equipped[findCosmetic(CATALOG, op.id)!.category]).toBe(op.id);
              }
            } else {
              p = equipCosmetic(p, op.slot, op.id);
              expect(p.coins).toBe(before.coins);
              expect(p.owned).toBe(before.owned);
            }
            checkInvariants(p);
            expect(p.coins + p.spent).toBe(start + paid);
          }
          for (const n of charges.values()) expect(n).toBe(1);

          const loaded = parseProgress(serializeProgress(p));
          expect(loaded.corrupt).toBe(false);
          expect(loaded.readOnly).toBe(false);
          expect(loaded.progress).toEqual(p);
        },
      ),
      { numRuns: 300 },
    );
  });
});

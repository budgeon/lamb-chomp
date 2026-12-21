/// <reference types="jest" />
/**
 * Coin shop, save schema v2 (spec 4.x; AC13, AC15, AC16).
 *
 * - The coin rule with spending (spec 4.3): with
 *   available = max(0, value of the kept entries - spent + purchased),
 *   valid coins with nothing lost are kept, valid coins with something lost
 *   are capped at `available`, and invalid coins become `available`.
 * - The repair table for the new fields (spec 4.4).
 * - The v1 -> v2 migration and `recordClear` carrying the new fields.
 * - #12 and #36 still hold once coins can be spent and bought.
 *
 * Ledger for honest play: coins == value(fields) - spent + purchased.
 */
import * as fs from 'fs';
import * as path from 'path';
import * as fc from 'fast-check';

import { LEVELS } from '../../game';
import { NO_BEST, coinsForClear } from '../../economy/check';
import { ECONOMY } from '../../economy/config';
import { defaultProgress, parseProgress, recordClear, serializeProgress } from '../progress';
import type { FieldBest, Progress } from '../progress';

const EARN = ECONOMY.earn;
const CATALOG = ECONOMY.catalog;
const FIELD1 = LEVELS[0]; // field-01, par 5: a par clear is worth 25
const STARTERS = { 'sheep-skin': 'skin-classic', fence: 'fence-timber', paddock: 'paddock-summer' };

const fixture = (name: string) => fs.readFileSync(path.join(__dirname, 'fixtures', name), 'utf8');
const valueOf = (p: Pick<Progress, 'fields'>) =>
  Object.values(p.fields).reduce((sum, e) => sum + coinsForClear(EARN, NO_BEST, e), 0);
const load = (doc: object) => parseProgress(JSON.stringify(doc));

/** The first `n` levels cleared at par (25 coins each). */
function atPar(n: number): Record<string, FieldBest> {
  const fields: Record<string, FieldBest> = {};
  for (const l of LEVELS.slice(0, n)) fields[l.id] = { stars: 3, badge: true, bestMoves: l.par };
  return fields;
}

/** A well-formed v2 document; override any key. */
const doc = (over: Record<string, unknown> = {}) => ({
  version: 2,
  coins: 0,
  spent: 0,
  purchased: 0,
  owned: [] as unknown,
  equipped: { ...STARTERS } as unknown,
  fields: {} as unknown,
  ...over,
});

/** field-01 saved below par (hand-edited): dropped on load, which counts as lost. */
const DROPPED = { stars: 3, badge: true, bestMoves: 4 };

describe('v1 -> v2 migration (AC13)', () => {
  it('a v1 save gains spent 0, purchased 0, owned [] and the starters, and keeps coins and fields', () => {
    const fields = atPar(3);
    const r = load({ version: 1, coins: 75, fields });
    expect(r).toEqual({
      progress: { version: 2, coins: 75, spent: 0, purchased: 0, owned: [], equipped: STARTERS, fields },
      corrupt: false,
      readOnly: false,
    });
  });

  it('a valid v1 balance above the value of its fields is kept (nothing lost, so no cap)', () => {
    expect(load({ version: 1, coins: 999, fields: atPar(1) }).progress.coins).toBe(999);
  });

  it('v2 keys hand-added to a v1 save are replaced by the migration, not trusted', () => {
    const p = load({
      version: 1,
      coins: 25,
      spent: 7,
      purchased: 500,
      owned: ['skin-golden'],
      equipped: { 'sheep-skin': 'skin-golden', fence: 'fence-timber', paddock: 'paddock-summer' },
      fields: atPar(1),
    }).progress;
    expect(p).toEqual({ ...defaultProgress(), coins: 25, fields: atPar(1) });
  });

  it('never throws on any object with version 1, and never calls it corrupt or read-only', () => {
    fc.assert(
      fc.property(fc.dictionary(fc.string(), fc.jsonValue()), (rest) => {
        const r = parseProgress(JSON.stringify({ ...rest, version: 1 }));
        expect(r.corrupt).toBe(false);
        expect(r.readOnly).toBe(false);
        expect(r.progress.version).toBe(2);
      }),
      { numRuns: 300 },
    );
  });
});

describe('the coin rule with spending (spec 4.3, AC15)', () => {
  // progress-v2-spent-dropped.json: field-01 and field-02 at par (50) kept, w1-03
  // below par dropped; spent 100 (Black Sheep), purchased 200, saved coins 175
  // (the honest 75 - 100 + 200). available = 50 - 100 + 200 = 150.
  const SPENT_DROPPED = () => JSON.parse(fixture('progress-v2-spent-dropped.json'));

  it('valid coins, nothing lost: kept as saved, even above available', () => {
    expect(load(doc({ coins: 40, spent: 100, fields: atPar(2) })).progress.coins).toBe(40);
    expect(load(doc({ coins: 999, spent: 100, fields: atPar(2) })).progress.coins).toBe(999);
  });

  it('progress-v2-spent-dropped.json: something lost caps the balance at min(saved, rebuilt - spent + purchased)', () => {
    const r = parseProgress(fixture('progress-v2-spent-dropped.json'));
    expect(r.corrupt).toBe(false);
    expect(r.progress).toEqual({
      version: 2,
      coins: 150,
      spent: 100,
      purchased: 200,
      owned: ['skin-black'],
      equipped: { 'sheep-skin': 'skin-black', fence: 'fence-timber', paddock: 'paddock-summer' },
      fields: atPar(2),
    });
    expect(r.progress.coins).toBe(valueOf(r.progress) - r.progress.spent + r.progress.purchased);
  });

  it('something lost with saved coins below available: kept, never raised', () => {
    expect(load({ ...SPENT_DROPPED(), coins: 30 }).progress.coins).toBe(30);
  });

  it.each<[string, unknown]>([
    ['"x"', 'x'],
    ['-3', -3],
    ['2.5', 2.5],
    ['null', null],
    ['missing', undefined],
  ])('invalid coins %s: rebuilt as rebuilt - spent + purchased', (_name, coins) => {
    expect(load({ ...SPENT_DROPPED(), coins }).progress.coins).toBe(150);
  });

  it('invalid coins with more spent than the kept fields are worth: 0, never negative', () => {
    expect(load(doc({ coins: 'x', spent: 400, owned: ['skin-golden'], fields: atPar(2) })).progress.coins).toBe(0);
  });

  it('a repair never refunds spent coins', () => {
    // Honest: four fields at par (100 earned), Black Sheep bought (100 spent), 0
    // left. Then field-01 is damaged and the balance is unreadable.
    const fields = { ...atPar(4), 'field-01': DROPPED };
    const p = load(doc({ coins: 'x', spent: 100, owned: ['skin-black'], fields })).progress;
    expect(valueOf(p)).toBe(75);
    expect(p.coins).toBe(0); // not 75: the 100 spent still counts
    expect(p.spent).toBe(100);
    expect(p.owned).toEqual(['skin-black']);
  });

  it('a repair never wipes purchased coins', () => {
    const p = load(doc({ coins: 'x', purchased: 500, fields: { 'field-01': DROPPED } })).progress;
    expect(p.fields).toEqual({});
    expect(p.coins).toBe(500);
    expect(p.purchased).toBe(500);
  });

  it('a huge purchased still gives a safe integer balance', () => {
    const p = load(doc({ coins: 'x', purchased: Number.MAX_SAFE_INTEGER, fields: atPar(1) })).progress;
    expect(p.coins).toBe(Number.MAX_SAFE_INTEGER);
    expect(load(JSON.parse(serializeProgress(p))).progress).toEqual(p);
  });

  describe('property: a load never returns more coins than a valid saved balance', () => {
    const ids = [...LEVELS.slice(0, 10).map((l) => l.id), 'field-99'];
    const entry = fc.record(
      {
        stars: fc.oneof(fc.constantFrom(1, 2, 3), fc.anything()),
        badge: fc.oneof(fc.boolean(), fc.anything()),
        bestMoves: fc.oneof(fc.integer({ min: 0, max: 40 }), fc.anything()),
      },
      { requiredKeys: [] },
    );
    const count = fc.oneof(fc.integer({ min: 0, max: 3000 }), fc.integer({ min: -5, max: -1 }), fc.anything());
    const itemIds = [...CATALOG.map((c) => c.id), 'skin-cream'];
    const savedDoc = fc.record(
      {
        version: fc.constantFrom(1, 2),
        coins: fc.integer({ min: 0, max: 3000 }),
        spent: count,
        purchased: count,
        owned: fc.oneof(fc.array(fc.oneof(fc.constantFrom(...itemIds), fc.anything()), { maxLength: 6 }), fc.anything()),
        equipped: fc.oneof(fc.dictionary(fc.constantFrom('sheep-skin', 'fence', 'paddock'), fc.constantFrom(...itemIds)), fc.anything()),
        fields: fc.oneof(fc.dictionary(fc.constantFrom(...ids), fc.oneof(entry, fc.anything())), fc.anything()),
      },
      { requiredKeys: ['version', 'coins'] },
    );

    it('loaded coins <= saved coins', () => {
      fc.assert(
        fc.property(savedDoc, (d) => {
          const r = parseProgress(JSON.stringify(d));
          expect(r.progress.coins).toBeLessThanOrEqual(d.coins);
        }),
        { numRuns: 1000 },
      );
    });
  });
});

describe('cleaning the new fields (spec 4.4, AC16)', () => {
  // Five fields at par (125), Black Sheep owned (100 spent), 25 coins: an honest ledger.
  const HONEST = () => doc({ coins: 25, spent: 100, owned: ['skin-black'], fields: atPar(5) });
  // The same save with 125 coins: only valid when nothing is lost (no cap applies).
  const ABOVE = () => ({ ...HONEST(), coins: 125 });

  it('an honest v2 save loads exactly as saved', () => {
    const d = HONEST();
    expect(load(d).progress).toEqual(d);
  });

  describe('spent', () => {
    it('a valid spent is kept, not cross-checked against today\'s prices', () => {
      const p = load({ ...ABOVE(), spent: 3 }).progress;
      expect(p.spent).toBe(3);
      expect(p.coins).toBe(125); // not lost
    });

    it.each<[string, unknown]>([
      ['missing', undefined],
      ['negative', -1],
      ['fractional', 1.5],
      ['a string', '100'],
      ['null', null],
      ['above the safe range', Number.MAX_SAFE_INTEGER + 2],
    ])('%s: rebuilt as the current prices of the known owned items, and lost', (_name, spent) => {
      const d = { ...ABOVE(), spent, owned: ['skin-black', 'fence-hedge', 'skin-cream'] };
      const p = load(d).progress;
      expect(p.spent).toBe(100 + 250); // skin-cream is unknown: kept, but priced at nothing
      expect(p.owned).toEqual(['fence-hedge', 'skin-black', 'skin-cream']);
      expect(p.coins).toBe(0); // lost: min(125, max(0, 125 - 350)) = 0
    });
  });

  describe('purchased', () => {
    it.each<[string, unknown]>([
      ['missing', undefined],
      ['negative', -200],
      ['fractional', 0.5],
      ['a string', '200'],
    ])('%s: 0, and lost', (_name, purchased) => {
      const p = load({ ...ABOVE(), purchased }).progress;
      expect(p.purchased).toBe(0);
      expect(p.coins).toBe(25); // lost: min(125, 125 - 100 + 0)
    });
  });

  describe('owned', () => {
    it.each<[string, unknown]>([
      ['missing', undefined],
      ['a string', 'skin-black'],
      ['an object', { 'skin-black': true }],
      ['null', null],
    ])('not an array (%s): [], and lost; spent still holds, so no refund', (_name, owned) => {
      const p = load({ ...ABOVE(), owned }).progress;
      expect(p.owned).toEqual([]);
      expect(p.spent).toBe(100);
      expect(p.equipped).toEqual(STARTERS);
      expect(p.coins).toBe(25); // lost: min(125, 125 - 100)
    });

    it('a non-string element is dropped, and lost', () => {
      const p = load({ ...ABOVE(), owned: ['skin-black', 7, null, { id: 'x' }] }).progress;
      expect(p.owned).toEqual(['skin-black']);
      expect(p.coins).toBe(25);
    });

    it('starter ids and duplicates are dropped silently (not lost)', () => {
      const owned = ['skin-black', 'skin-classic', 'skin-black', 'fence-timber', 'paddock-summer'];
      const p = load({ ...ABOVE(), owned }).progress;
      expect(p.owned).toEqual(['skin-black']);
      expect(p.coins).toBe(125);
    });

    it('unknown ids are kept (not lost), sorted, and survive serialize', () => {
      const p = load({ ...ABOVE(), owned: ['skin-cream', 'skin-black', 'hat-x'] }).progress;
      expect(p.owned).toEqual(['hat-x', 'skin-black', 'skin-cream']);
      expect(p.coins).toBe(125);
      expect(JSON.parse(serializeProgress(p)).owned).toEqual(['hat-x', 'skin-black', 'skin-cream']);
    });
  });

  describe('equipped (never lost: no coin effect)', () => {
    it.each<[string, Record<string, unknown>]>([
      ['an unowned paid look', { 'sheep-skin': 'skin-golden' }],
      ['an unowned look of another slot', { fence: 'paddock-autumn' }],
      ['an owned look of another slot', { fence: 'skin-black' }],
      ['a starter of another slot', { paddock: 'fence-timber' }],
      ['an unknown id', { paddock: 'paddock-spring' }],
      ['a non-string', { 'sheep-skin': 7 }],
      ['a reserved prototype key', { fence: '__proto__' }],
    ])('%s falls back to that slot\'s starter', (_name, over) => {
      const equipped = { ...STARTERS, 'sheep-skin': 'skin-black', ...over };
      const p = load({ ...ABOVE(), equipped }).progress;
      const expected = { ...STARTERS, 'sheep-skin': 'skin-black' };
      for (const slot of Object.keys(over)) expected[slot as keyof typeof expected] = STARTERS[slot as keyof typeof STARTERS];
      expect(p.equipped).toEqual(expected);
      expect(p.coins).toBe(125);
    });

    it('a missing slot, or a non-object equipped, gives the starters', () => {
      expect(load({ ...ABOVE(), equipped: { fence: 'fence-timber' } }).progress.equipped).toEqual(STARTERS);
      for (const equipped of [undefined, null, 'skin-black', ['skin-black']]) {
        const p = load({ ...ABOVE(), equipped }).progress;
        expect(p.equipped).toEqual(STARTERS);
        expect(p.coins).toBe(125);
      }
    });

    it('an owned look and a starter are kept', () => {
      const equipped = { 'sheep-skin': 'skin-black', fence: 'fence-timber', paddock: 'paddock-summer' };
      expect(load({ ...ABOVE(), equipped }).progress.equipped).toEqual(equipped);
    });

    it('a look whose ownership is dropped with a malformed owned falls back to the starter', () => {
      const equipped = { ...STARTERS, 'sheep-skin': 'skin-black' };
      expect(load({ ...ABOVE(), owned: 'skin-black', equipped }).progress.equipped).toEqual(STARTERS);
    });
  });

  it('progress-v2-malformed.json: every new field repaired at once', () => {
    // 5 fields at par (125); spent "lots" -> Black Sheep's 100; purchased -1 -> 0;
    // owned drops the starter, the 7 and the duplicate, keeps the unknown skin-cream;
    // fence equips a paddock look and paddock an unowned one -> starters.
    const r = parseProgress(fixture('progress-v2-malformed.json'));
    expect(r).toEqual({
      progress: {
        version: 2,
        coins: 25, // lost, so min(25, 125 - 100 + 0)
        spent: 100,
        purchased: 0,
        owned: ['skin-black', 'skin-cream'],
        equipped: { 'sheep-skin': 'skin-black', fence: 'fence-timber', paddock: 'paddock-summer' },
        fields: atPar(5),
      },
      corrupt: false,
      readOnly: false,
    });
    const text = serializeProgress(r.progress);
    expect(parseProgress(text).progress).toEqual(r.progress);
  });
});

describe('recordClear carries the v2 fields (supports AC20)', () => {
  it('keeps spent, purchased, owned and equipped, and pays the clear on top', () => {
    const before: Progress = {
      version: 2,
      coins: 30,
      spent: 250,
      purchased: 40,
      owned: ['fence-hedge', 'skin-cream'],
      equipped: { 'sheep-skin': 'skin-classic', fence: 'fence-hedge', paddock: 'paddock-summer' },
      fields: {},
    };
    const { progress } = recordClear(before, FIELD1, FIELD1.par, EARN);
    expect(progress).toEqual({ ...before, coins: 55, fields: { 'field-01': { stars: 3, badge: true, bestMoves: 5 } } });
    expect(before.coins).toBe(30); // not mutated
  });
});

describe('#12 and #36 with spending (AC15)', () => {
  const ledger = (p: Progress) => valueOf(p) - p.spent + p.purchased;

  it('#12: a dropped entry on a save with spent coins pays its first clear once', () => {
    // Honest: field-01 and field-02 at par (50), Black Sheep bought: 50 - 100 + 200 = 150.
    const saved = doc({
      coins: 150,
      spent: 100,
      purchased: 200,
      owned: ['skin-black'],
      fields: { 'field-01': DROPPED, [LEVELS[1].id]: atPar(2)[LEVELS[1].id] },
    });
    const loaded = load(saved).progress;
    expect(loaded.fields['field-01']).toBeUndefined();
    expect(loaded.coins).toBe(125); // capped at 25 - 100 + 200
    const { progress, outcome } = recordClear(loaded, FIELD1, FIELD1.par, EARN);
    expect(outcome.firstClear).toBe(true);
    expect(progress.coins).toBe(150); // what the honest save held, not 175
    expect(progress.coins).toBe(ledger(progress));
  });

  it('#36: an understated rating on a save with spent coins pays nothing extra on replay', () => {
    // field-01 at par saved as 1 star (honest value 25) plus w1-03..w1-05 at par
    // (75): 100 earned, 100 spent, coins 0.
    const fields = { ...atPar(5), 'field-01': { stars: 1, badge: false, bestMoves: 5 } };
    delete (fields as Record<string, unknown>)['field-02'];
    const saved = doc({ coins: 0, spent: 100, owned: ['skin-black'], fields });
    const loaded = load(saved).progress;
    expect(loaded.fields['field-01']).toEqual({ stars: 3, badge: true, bestMoves: 5 });
    const { progress, outcome } = recordClear(loaded, FIELD1, FIELD1.par, EARN);
    expect(outcome.coins).toBe(0);
    expect(progress.coins).toBe(0);
    expect(progress.coins).toBe(ledger(progress));
  });
});

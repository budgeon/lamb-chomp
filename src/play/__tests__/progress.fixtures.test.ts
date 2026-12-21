/// <reference types="jest" />
/**
 * AC14: saved-progress fixtures. `progress-v1.json` locks the v1 schema and
 * proves its migration to v2 loses nothing (coin shop AC13); `progress-v2.json`
 * locks today's schema. The other fixtures cover the malformed and
 * future-version cases the loader must survive. The v2-only rules (spending,
 * owned and equipped looks) are in progress.v2.test.ts.
 */
import * as fs from 'fs';
import * as path from 'path';
import * as fc from 'fast-check';

import { LEVELS } from '../../game';
import { ECONOMY } from '../../economy/config';
import { PROGRESS_VERSION, defaultProgress, parseProgress, serializeProgress } from '../progress';
import type { FieldBest, Progress } from '../progress';

const fixture = (name: string) => fs.readFileSync(path.join(__dirname, 'fixtures', name), 'utf8');

const STARTERS = { 'sheep-skin': 'skin-classic', fence: 'fence-timber', paddock: 'paddock-summer' };
const DEFAULTS: Progress = { version: 2, coins: 0, spent: 0, purchased: 0, owned: [], equipped: STARTERS, fields: {} };
/** A v2 progress with nothing spent, bought or owned (what a v1 save migrates to). */
const v2 = (coins: number, fields: Progress['fields']): Progress => ({ ...DEFAULTS, coins, fields });

describe('parseProgress fixtures (AC14)', () => {
  it('schema version is 2 and defaults are empty, with the starters equipped', () => {
    expect(PROGRESS_VERSION).toBe(2);
    expect(defaultProgress()).toEqual(DEFAULTS);
    expect(defaultProgress()).not.toBe(defaultProgress()); // a fresh object each time
  });

  it('missing file (null): defaults, neither corrupt nor read-only', () => {
    expect(parseProgress(null)).toEqual({ progress: DEFAULTS, corrupt: false, readOnly: false });
  });

  it('progress-v1.json loads as v2 with its coins and fields exactly, nothing spent or owned, starters equipped', () => {
    expect(parseProgress(fixture('progress-v1.json'))).toEqual({
      progress: {
        version: 2,
        coins: 50,
        spent: 0,
        purchased: 0,
        owned: [],
        equipped: STARTERS,
        fields: {
          'field-01': { stars: 3, badge: true, bestMoves: 5 },
          'field-02': { stars: 2, badge: false, bestMoves: 11 },
          'field-03': { stars: 1, badge: false, bestMoves: 20 },
        },
      },
      corrupt: false,
      readOnly: false,
    });
  });

  // Was 'progress-v1.json round-trips byte-stable through serialize'. A v1 save
  // is now written back as v2, so the byte-identity check moves to
  // progress-v2.json below. Here the migrated save must reload unchanged, and
  // its fields must be written exactly as the v1 file held them.
  it('progress-v1.json migrated, serialized and reloaded is stable, and its fields are written unchanged', () => {
    const v1 = fixture('progress-v1.json');
    const migrated = parseProgress(v1).progress;
    const text = serializeProgress(migrated);
    expect(parseProgress(text)).toEqual({ progress: migrated, corrupt: false, readOnly: false });
    expect(serializeProgress(parseProgress(text).progress)).toBe(text);
    expect(JSON.parse(text).version).toBe(2);
    expect(JSON.parse(text).coins).toBe(50);
    expect(JSON.stringify(JSON.parse(text).fields)).toBe(JSON.stringify(JSON.parse(v1).fields));
  });

  it('progress-v2.json loads exactly', () => {
    const fields: Progress['fields'] = {};
    for (const l of LEVELS.slice(0, 12)) fields[l.id] = { stars: 3, badge: true, bestMoves: l.par };
    fields['field-02'] = { stars: 2, badge: false, bestMoves: 12 };
    expect(parseProgress(fixture('progress-v2.json'))).toEqual({
      progress: {
        version: 2,
        coins: 40, // the honest ledger: 290 earned - 250 spent + 0 purchased
        spent: 250,
        purchased: 0,
        owned: ['fence-hedge'],
        equipped: { 'sheep-skin': 'skin-classic', fence: 'fence-hedge', paddock: 'paddock-summer' },
        fields,
      },
      corrupt: false,
      readOnly: false,
    });
  });

  it('progress-v2.json round-trips byte-identically through serialize', () => {
    const text = fixture('progress-v2.json');
    expect(serializeProgress(parseProgress(text).progress)).toBe(text);
  });

  it('serialize sorts ids and owned, and fixes key order, whatever the in-memory order', () => {
    const entry = (stars: 1 | 2 | 3, badge: boolean, bestMoves: number) =>
      ({ bestMoves, badge, stars }) as unknown as FieldBest; // keys deliberately reversed
    const loaded = parseProgress(fixture('progress-v2.json')).progress;
    const scrambledFields: Record<string, FieldBest> = {};
    for (const id of Object.keys(loaded.fields).reverse()) {
      const e = loaded.fields[id];
      scrambledFields[id] = entry(e.stars, e.badge, e.bestMoves);
    }
    const scrambled = {
      fields: scrambledFields,
      equipped: { paddock: 'paddock-summer', fence: 'fence-hedge', 'sheep-skin': 'skin-classic' },
      owned: ['fence-hedge'],
      purchased: 0,
      spent: 250,
      coins: 40,
      version: 2,
    } as unknown as Progress;
    expect(Object.keys(scrambled.fields)[0]).toBe('w1-12');
    expect(serializeProgress(scrambled)).toBe(fixture('progress-v2.json'));
  });

  it('serialize writes owned sorted and unique whatever the in-memory order', () => {
    const loaded = parseProgress(fixture('progress-v2.json')).progress;
    const owned = ['skin-black', 'fence-hedge', 'paddock-autumn', 'skin-black'];
    const text = serializeProgress({ ...loaded, owned });
    expect(JSON.parse(text).owned).toEqual(['fence-hedge', 'paddock-autumn', 'skin-black']);
    expect(owned).toEqual(['skin-black', 'fence-hedge', 'paddock-autumn', 'skin-black']); // not mutated
  });

  it('progress-corrupt.txt (not JSON): defaults and corrupt', () => {
    expect(parseProgress(fixture('progress-corrupt.txt'))).toEqual({
      progress: DEFAULTS,
      corrupt: true,
      readOnly: false,
    });
  });

  it.each<[string, string]>([
    ['empty text', ''],
    ['JSON null', 'null'],
    ['a number', '42'],
    ['a string', '"progress"'],
    ['an array', '[{"version": 1}]'],
    ['no version (P: corrupt)', '{"coins": 25, "fields": {}}'],
    ['version as a string', '{"version": "1", "coins": 25, "fields": {}}'],
    ['fractional version', '{"version": 1.5, "coins": 25, "fields": {}}'],
    ['version 0 (no migration)', '{"version": 0, "coins": 25, "fields": {}}'],
  ])('%s: defaults and corrupt', (_name, raw) => {
    expect(parseProgress(raw)).toEqual({ progress: DEFAULTS, corrupt: true, readOnly: false });
  });

  it('progress-bad-entries.json: bad entries dropped, badge cleared below 3 stars, good ones kept', () => {
    const result = parseProgress(fixture('progress-bad-entries.json'));
    expect(result.corrupt).toBe(false);
    expect(result.readOnly).toBe(false);
    expect(result.progress).toEqual({
      ...DEFAULTS,
      coins: 40, // valid, so kept as saved
      fields: {
        // field-01 stars 0, field-02 stars 4, field-03 stars "3": dropped
        'field-04': { stars: 2, badge: false, bestMoves: 12 }, // badge with 2 stars: cleared
        // field-05 bestMoves 5.5, field-06 bestMoves 9 < par 10, field-08 not an object: dropped
        'field-07': { stars: 3, badge: true, bestMoves: 12 },
        // field-96 bestMoves 0, field-98 no bestMoves: dropped
        'field-97': { stars: 3, badge: false, bestMoves: 7 }, // non-boolean badge: not earned
        'field-99': { stars: 1, badge: false, bestMoves: 4 }, // unknown id: integer >= 1 is enough
      },
    });
  });

  it('a non-object fields gives no entries', () => {
    for (const fields of ['"x"', '[]', 'null', '7']) {
      const r = parseProgress(`{"version": 1, "coins": 5, "fields": ${fields}}`);
      // 0, not 5: no field backs those coins (#12; owner decision at the risk gate, 20 Dec 2026).
      expect(r).toEqual({ progress: v2(0, {}), corrupt: false, readOnly: false });
    }
  });

  it('progress-bad-coins.json: coins -3 rebuilt from the entries', () => {
    // field-01 {3, badge} 25 + field-02 {2} 15 + field-99 {1} 10
    expect(parseProgress(fixture('progress-bad-coins.json')).progress.coins).toBe(50);
  });

  it.each<[string, unknown]>([
    ['"x"', 'x'],
    ['2.5', 2.5],
    ['null', null],
    ['missing', undefined],
  ])('coins %s rebuilt from the entries', (_name, coins) => {
    const doc = JSON.parse(fixture('progress-bad-coins.json'));
    doc.coins = coins;
    const r = parseProgress(JSON.stringify(doc));
    expect(r.progress.coins).toBe(50);
    expect(Object.keys(r.progress.fields)).toEqual(['field-01', 'field-02', 'field-99']);
  });

  // Renamed from progress-v2.json ("version": 2) when v2 became today's schema:
  // still a file from a newer app, so the same assertions hold.
  it('progress-v3.json (newer app): defaults and read-only, not corrupt', () => {
    expect(parseProgress(fixture('progress-v3.json'))).toEqual({
      progress: DEFAULTS,
      corrupt: false,
      readOnly: true,
    });
  });

  it('unknown field id field-99 survives parse and serialize', () => {
    const text = serializeProgress(parseProgress(fixture('progress-bad-entries.json')).progress);
    expect(JSON.parse(text).fields['field-99']).toEqual({ stars: 1, badge: false, bestMoves: 4 });
    expect(parseProgress(text).progress.fields['field-99']).toEqual({ stars: 1, badge: false, bestMoves: 4 });
  });

  it('an id of "__proto__" is kept as plain data and does not touch the prototype', () => {
    const r = parseProgress('{"version": 1, "coins": 10, "fields": {"__proto__": {"stars": 1, "badge": false, "bestMoves": 3}}}');
    expect(Object.getPrototypeOf(r.progress.fields)).toBe(Object.prototype);
    expect(Object.keys(r.progress.fields)).toEqual(['__proto__']);
    expect(JSON.parse(serializeProgress(r.progress)).fields).toEqual(
      JSON.parse('{"__proto__": {"stars": 1, "badge": false, "bestMoves": 3}}'),
    );
  });
});

describe('parseProgress property', () => {
  const ids = [...LEVELS.map((l) => l.id), 'field-99', 'other'];
  const pars = new Map(LEVELS.map((l) => [l.id, l.par]));
  const looseEntry = fc.record(
    {
      stars: fc.oneof(fc.integer({ min: -1, max: 4 }), fc.constant('3'), fc.constant(null)),
      badge: fc.oneof(fc.boolean(), fc.constant('yes'), fc.constant(1)),
      bestMoves: fc.oneof(fc.integer({ min: -2, max: 60 }), fc.double({ noNaN: false }), fc.constant('7')),
    },
    { requiredKeys: [] },
  );
  // v2 (coin shop AC16): loose spent, purchased, owned and equipped.
  const catalog = ECONOMY.catalog;
  const itemIds = [...catalog.map((c) => c.id), 'skin-cream', 'hat-x', '__proto__'];
  const looseCount = fc.oneof(
    fc.integer({ min: -5, max: 2000 }),
    fc.constant(Number.MAX_SAFE_INTEGER),
    fc.double(),
    fc.constant('x'),
    fc.constant(null),
  );
  const looseOwned = fc.oneof(
    fc.array(fc.oneof(fc.constantFrom(...itemIds), fc.constantFrom(...itemIds), fc.anything()), { maxLength: 8 }),
    fc.anything(),
  );
  const looseEquipped = fc.oneof(
    fc.record(
      {
        'sheep-skin': fc.oneof(fc.constantFrom(...itemIds), fc.anything()),
        fence: fc.oneof(fc.constantFrom(...itemIds), fc.anything()),
        paddock: fc.oneof(fc.constantFrom(...itemIds), fc.anything()),
      },
      { requiredKeys: [] },
    ),
    fc.anything(),
  );
  const looseDoc = fc.record(
    {
      version: fc.oneof(fc.constant(1), fc.constant(2), fc.constant(2), fc.integer({ min: -1, max: 3 }), fc.constant('1')),
      coins: fc.oneof(fc.integer({ min: -5, max: 500 }), fc.double(), fc.constant('x')),
      spent: looseCount,
      purchased: looseCount,
      owned: looseOwned,
      equipped: looseEquipped,
      fields: fc.oneof(fc.dictionary(fc.constantFrom(...ids), fc.oneof(looseEntry, fc.anything())), fc.anything()),
    },
    { requiredKeys: [] },
  );

  const isSafeCount = (n: number) => Number.isSafeInteger(n) && n >= 0;

  it('never throws, and what it returns is valid and stable through serialize', () => {
    fc.assert(
      fc.property(fc.oneof(looseDoc.map((d) => JSON.stringify(d)), fc.string(), fc.jsonValue().map((v) => JSON.stringify(v))), (raw) => {
        const r = parseProgress(raw);
        const p = r.progress;
        expect(p.version).toBe(2);
        expect(isSafeCount(p.coins)).toBe(true);
        expect(isSafeCount(p.spent)).toBe(true);
        expect(isSafeCount(p.purchased)).toBe(true);
        // owned: strings, sorted, unique, never a starter.
        expect(p.owned.every((id) => typeof id === 'string')).toBe(true);
        expect(p.owned).toEqual([...new Set(p.owned)].sort());
        for (const id of p.owned) expect(catalog.find((c) => c.id === id)?.starter).toBeUndefined();
        // equipped: each slot holds a known id of that slot that is a starter or owned.
        expect(Object.keys(p.equipped).sort()).toEqual(['fence', 'paddock', 'sheep-skin']);
        for (const slot of ['sheep-skin', 'fence', 'paddock'] as const) {
          const item = catalog.find((c) => c.id === p.equipped[slot]);
          expect(item?.category).toBe(slot);
          expect(item?.starter === true || p.owned.includes(p.equipped[slot])).toBe(true);
        }
        for (const [id, e] of Object.entries(p.fields)) {
          expect([1, 2, 3]).toContain(e.stars);
          expect(typeof e.badge).toBe('boolean');
          if (e.badge) expect(e.stars).toBe(3);
          expect(Number.isInteger(e.bestMoves) && e.bestMoves >= Math.max(1, pars.get(id) ?? 1)).toBe(true);
        }
        if (r.corrupt || r.readOnly) expect(p).toEqual(DEFAULTS);
        // Saving what was loaded and loading it again changes nothing.
        const text = serializeProgress(p);
        expect(parseProgress(text, LEVELS, ECONOMY.earn)).toEqual({ progress: p, corrupt: false, readOnly: false });
        expect(serializeProgress(parseProgress(text).progress)).toBe(text);
      }),
      { numRuns: 500 },
    );
  });
});

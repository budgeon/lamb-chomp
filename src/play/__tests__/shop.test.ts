/// <reference types="jest" />
/**
 * Pure purchase logic (AC10; the pure half of AC2, AC3, AC4, AC5, AC6).
 */
import { ECONOMY } from '../../economy/config';
import type { Cosmetic } from '../../economy/config';
import { findCosmetic } from '../../economy/catalog';
import { defaultProgress } from '../progress';
import type { Progress } from '../progress';
import { actionText, buyCosmetic, equipCosmetic, itemsIn, previewLabel, rowLabel, rowState } from '../shop';

const CATALOG = ECONOMY.catalog;
const item = (id: string): Cosmetic => findCosmetic(CATALOG, id)!;
const withCoins = (coins: number): Progress => ({ ...defaultProgress(), coins });

describe('buyCosmetic', () => {
  it('buying an affordable look charges its price once, records it as spent, owns it and equips it', () => {
    const p = withCoins(300);
    const next = buyCosmetic(p, 'fence-hedge');
    expect(next.coins).toBe(50);
    expect(next.spent).toBe(250);
    expect(next.owned).toEqual(['fence-hedge']);
    expect(next.equipped).toEqual({ 'sheep-skin': 'skin-classic', fence: 'fence-hedge', paddock: 'paddock-summer' });
    expect(next.purchased).toBe(0);
    expect(next.fields).toBe(p.fields);
    // The input is not mutated.
    expect(p).toEqual(withCoins(300));
  });

  it('keeps owned sorted', () => {
    let p = withCoins(1000);
    p = buyCosmetic(p, 'skin-golden');
    p = buyCosmetic(p, 'fence-hedge');
    p = buyCosmetic(p, 'skin-black');
    expect(p.owned).toEqual(['fence-hedge', 'skin-black', 'skin-golden']);
    expect(p.coins).toBe(1000 - 400 - 250 - 100);
    expect(p.spent).toBe(750);
  });

  it('exactly the price is enough; coins land on zero, never below', () => {
    const next = buyCosmetic(withCoins(100), 'skin-black');
    expect(next.coins).toBe(0);
    expect(next.owned).toEqual(['skin-black']);
  });

  it('insufficient coins: returns the same object', () => {
    const p = withCoins(99);
    expect(buyCosmetic(p, 'skin-black')).toBe(p);
  });

  it('already owned: returns the same object and charges nothing (a double tap on Buy charges once)', () => {
    const once = buyCosmetic(withCoins(500), 'skin-black');
    expect(once.coins).toBe(400);
    expect(buyCosmetic(once, 'skin-black')).toBe(once);
    // Owned but not equipped: still not bought again.
    const unequipped = equipCosmetic(once, 'sheep-skin', 'skin-classic');
    expect(unequipped.equipped['sheep-skin']).toBe('skin-classic');
    expect(buyCosmetic(unequipped, 'skin-black')).toBe(unequipped);
  });

  it('a starter id or an unknown id: returns the same object', () => {
    const p = withCoins(500);
    expect(buyCosmetic(p, 'skin-classic')).toBe(p);
    expect(buyCosmetic(p, 'fence-timber')).toBe(p);
    expect(buyCosmetic(p, 'paddock-summer')).toBe(p);
    expect(buyCosmetic(p, 'skin-cream')).toBe(p);
    expect(buyCosmetic(p, '')).toBe(p);
  });
});

describe('equipCosmetic', () => {
  it('equips an owned look and charges nothing', () => {
    const bought = buyCosmetic(withCoins(500), 'skin-black');
    const classic = equipCosmetic(bought, 'sheep-skin', 'skin-classic');
    const back = equipCosmetic(classic, 'sheep-skin', 'skin-black');
    expect(back.equipped['sheep-skin']).toBe('skin-black');
    expect(back.coins).toBe(bought.coins);
    expect(back.spent).toBe(bought.spent);
    expect(back.owned).toEqual(bought.owned);
  });

  it('equipping a look that is not owned: returns the same object', () => {
    const p = withCoins(500);
    expect(equipCosmetic(p, 'sheep-skin', 'skin-black')).toBe(p);
  });

  it('equipping into the wrong slot: returns the same object', () => {
    const p = buyCosmetic(withCoins(500), 'skin-black');
    expect(equipCosmetic(p, 'fence', 'skin-black')).toBe(p);
    expect(equipCosmetic(p, 'paddock', 'fence-timber')).toBe(p);
  });

  it('an unknown id, or the look already equipped: returns the same object', () => {
    const p = withCoins(500);
    expect(equipCosmetic(p, 'sheep-skin', 'skin-cream')).toBe(p);
    expect(equipCosmetic(p, 'fence', 'fence-timber')).toBe(p);
  });

  it('a starter is always owned, so it can always be re-equipped', () => {
    let p = withCoins(1000);
    p = buyCosmetic(p, 'skin-golden');
    p = buyCosmetic(p, 'fence-picket');
    p = buyCosmetic(p, 'paddock-moonlit');
    expect(p.equipped).toEqual({ 'sheep-skin': 'skin-golden', fence: 'fence-picket', paddock: 'paddock-moonlit' });
    p = equipCosmetic(p, 'sheep-skin', 'skin-classic');
    p = equipCosmetic(p, 'fence', 'fence-timber');
    p = equipCosmetic(p, 'paddock', 'paddock-summer');
    expect(p.equipped).toEqual({ 'sheep-skin': 'skin-classic', fence: 'fence-timber', paddock: 'paddock-summer' });
    expect(p.coins).toBe(1000 - 400 - 150 - 350);
  });
});

describe('Shop rows (AC2, AC5, AC6)', () => {
  it('a starter on a new save is equipped', () => {
    const s = rowState(defaultProgress(), item('skin-classic'));
    expect(s).toEqual({ kind: 'equipped' });
    expect(rowLabel(item('skin-classic'), s)).toBe('Classic Wool, equipped');
    expect(actionText(s)).toBe('Equipped');
  });

  it('a starter that is not equipped is owned: Equip', () => {
    const p = buyCosmetic(withCoins(100), 'skin-black');
    const s = rowState(p, item('skin-classic'));
    expect(s).toEqual({ kind: 'owned' });
    expect(rowLabel(item('skin-classic'), s)).toBe('Classic Wool, owned');
    expect(actionText(s)).toBe('Equip');
  });

  it('an owned paid look that is not equipped: Equip; equipped: Equipped', () => {
    const bought = buyCosmetic(withCoins(250), 'fence-hedge');
    expect(rowState(bought, item('fence-hedge'))).toEqual({ kind: 'equipped' });
    const p = equipCosmetic(bought, 'fence', 'fence-timber');
    const s = rowState(p, item('fence-hedge'));
    expect(s).toEqual({ kind: 'owned' });
    expect(rowLabel(item('fence-hedge'), s)).toBe('Hawthorn Hedge, owned');
    expect(actionText(s)).toBe('Equip');
  });

  it('affordable and not owned: Buy · <price>', () => {
    const s = rowState(withCoins(250), item('fence-hedge'));
    expect(s).toEqual({ kind: 'buy', price: 250 });
    expect(rowLabel(item('fence-hedge'), s)).toBe('Hawthorn Hedge, 250 coins');
    expect(actionText(s)).toBe('Buy · 250');
  });

  it('unaffordable: Need <price - coins> more', () => {
    const s = rowState(withCoins(300), item('skin-golden'));
    expect(s).toEqual({ kind: 'need', need: 100 });
    expect(rowLabel(item('skin-golden'), s)).toBe('Golden Fleece, 400 coins, need 100 more');
    expect(actionText(s)).toBe('Need 100 more');
  });

  it('one coin short needs 1 more; a new save needs the full price', () => {
    expect(rowState(withCoins(99), item('skin-black'))).toEqual({ kind: 'need', need: 1 });
    expect(actionText(rowState(defaultProgress(), item('paddock-moonlit')))).toBe('Need 350 more');
  });

  it('previewLabel names the looks shown', () => {
    expect(previewLabel(['Black Sheep', 'Timber Rail', 'Summer Pasture'])).toBe(
      'Preview: Black Sheep, Timber Rail, Summer Pasture',
    );
  });

  it('itemsIn lists one slot, starter first, then by price', () => {
    expect(itemsIn(CATALOG, 'sheep-skin').map((c) => c.id)).toEqual(['skin-classic', 'skin-black', 'skin-golden']);
    expect(itemsIn(CATALOG, 'fence').map((c) => c.id)).toEqual(['fence-timber', 'fence-picket', 'fence-hedge']);
    expect(itemsIn(CATALOG, 'paddock').map((c) => c.id)).toEqual([
      'paddock-summer',
      'paddock-autumn',
      'paddock-moonlit',
    ]);
    // Order comes from the rule, not the catalogue order.
    const shuffled = [...CATALOG].reverse();
    expect(itemsIn(shuffled, 'fence').map((c) => c.id)).toEqual(['fence-timber', 'fence-picket', 'fence-hedge']);
  });
});

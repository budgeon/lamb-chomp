import { ECONOMY, type Cosmetic } from '../config';
import { CATEGORIES, defaultEquipped, findCosmetic, starterOf } from '../catalog';

describe('catalogue lookups', () => {
  it('lists the three slots in save order', () => {
    expect(CATEGORIES).toEqual(['sheep-skin', 'fence', 'paddock']);
  });

  it('equips the three starters on a new save', () => {
    expect(defaultEquipped(ECONOMY.catalog)).toEqual({
      'sheep-skin': 'skin-classic',
      fence: 'fence-timber',
      paddock: 'paddock-summer',
    });
  });

  it('finds a known id and returns undefined for an unknown one', () => {
    expect(findCosmetic(ECONOMY.catalog, 'fence-hedge')).toEqual({
      id: 'fence-hedge',
      name: 'Hawthorn Hedge',
      category: 'fence',
      price: 250,
    });
    expect(findCosmetic(ECONOMY.catalog, 'skin-cream')).toBeUndefined(); // parked, not in the catalogue
    expect(findCosmetic(ECONOMY.catalog, '')).toBeUndefined();
  });

  it('returns each category starter, which is free', () => {
    expect(starterOf(ECONOMY.catalog, 'sheep-skin').id).toBe('skin-classic');
    expect(starterOf(ECONOMY.catalog, 'fence').id).toBe('fence-timber');
    expect(starterOf(ECONOMY.catalog, 'paddock').id).toBe('paddock-summer');
    for (const category of CATEGORIES) expect(starterOf(ECONOMY.catalog, category).price).toBe(0);
  });

  it('follows the starter flag, not the catalogue order', () => {
    const reordered: Cosmetic[] = [...ECONOMY.catalog].reverse();
    expect(defaultEquipped(reordered)).toEqual(defaultEquipped(ECONOMY.catalog));
  });

  it('throws when a category has no starter', () => {
    const noFenceStarter = ECONOMY.catalog.filter((c) => c.id !== 'fence-timber');
    expect(() => starterOf(noFenceStarter, 'fence')).toThrow(/no starter for "fence"/);
  });
});

/**
 * Lookups over the cosmetics catalogue (D9), shared by the save parser, the
 * purchase logic and the theme so they all read one source.
 *
 * Pure: no React, React Native, Expo or storage imports.
 */
import type { Cosmetic, CosmeticCategory } from './config';

/** The cosmetic slots, in display and save order. */
export const CATEGORIES: readonly CosmeticCategory[] = Object.freeze(['sheep-skin', 'fence', 'paddock'] as const);

/** One equipped cosmetic id per slot. */
export type Equipped = Record<CosmeticCategory, string>;

/** The cosmetic with this id, or undefined if the catalogue has none. */
export function findCosmetic(catalog: readonly Cosmetic[], id: string): Cosmetic | undefined {
  return catalog.find((c) => c.id === id);
}

/**
 * The free starter look of a category. The economy gate guarantees exactly one
 * per category, so a missing starter is a programming error and throws.
 */
export function starterOf(catalog: readonly Cosmetic[], category: CosmeticCategory): Cosmetic {
  const starter = catalog.find((c) => c.category === category && c.starter === true);
  if (!starter) throw new Error(`catalogue has no starter for "${category}"`);
  return starter;
}

/** The looks a new save starts with: each category's starter. */
export function defaultEquipped(catalog: readonly Cosmetic[]): Equipped {
  return {
    'sheep-skin': starterOf(catalog, 'sheep-skin').id,
    fence: starterOf(catalog, 'fence').id,
    paddock: starterOf(catalog, 'paddock').id,
  };
}

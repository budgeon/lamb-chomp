/**
 * The Shop's purchase logic (D9): buy and equip a cosmetic, and the state and
 * text of each Shop row.
 *
 * Pure: no React, React Native, Expo or storage imports. Every change returns a
 * new `Progress`; a request that must change nothing (unaffordable, already
 * owned, a starter, an unknown id, the wrong slot) returns `p` itself, so the
 * caller can skip the save write with `next === p`.
 */
import { findCosmetic } from '../economy/catalog';
import { ECONOMY } from '../economy/config';
import type { Cosmetic, CosmeticCategory } from '../economy/config';
import type { Progress } from './progress';

/** Starters are always owned; a paid look is owned once it is in `p.owned`. */
export function isOwned(p: Progress, item: Cosmetic): boolean {
  return item.starter === true || p.owned.includes(item.id);
}

/**
 * Buys the look `id`: charges its price once, adds it to `owned` and equips it.
 * Returns `p` unchanged for an unknown id, a starter, a look already owned, or
 * one the balance cannot cover, so coins never go below zero and a second tap
 * on Buy charges nothing.
 */
export function buyCosmetic(p: Progress, id: string, catalog: readonly Cosmetic[] = ECONOMY.catalog): Progress {
  const item = findCosmetic(catalog, id);
  if (!item || item.starter) return p;
  if (p.owned.includes(id)) return p;
  if (p.coins < item.price) return p;
  return {
    ...p,
    coins: p.coins - item.price,
    spent: p.spent + item.price,
    owned: [...p.owned, id].sort(),
    equipped: { ...p.equipped, [item.category]: id },
  };
}

/**
 * Equips the look `id` in `slot`. It must be a known look of that slot that is
 * a starter or owned; equipping charges nothing. Returns `p` unchanged
 * otherwise, and when the look is already equipped.
 */
export function equipCosmetic(
  p: Progress,
  slot: CosmeticCategory,
  id: string,
  catalog: readonly Cosmetic[] = ECONOMY.catalog,
): Progress {
  const item = findCosmetic(catalog, id);
  if (!item || item.category !== slot) return p;
  if (!isOwned(p, item)) return p;
  if (p.equipped[slot] === id) return p;
  return { ...p, equipped: { ...p.equipped, [slot]: id } };
}

/** What a Shop row shows for an item. */
export type RowState =
  | { kind: 'equipped' }
  | { kind: 'owned' }
  | { kind: 'buy'; price: number }
  | { kind: 'need'; need: number };

export function rowState(p: Progress, item: Cosmetic): RowState {
  if (p.equipped[item.category] === item.id) return { kind: 'equipped' };
  if (isOwned(p, item)) return { kind: 'owned' };
  if (p.coins >= item.price) return { kind: 'buy', price: item.price };
  return { kind: 'need', need: item.price - p.coins };
}

/** The row's accessibility label (AC2). */
export function rowLabel(item: Cosmetic, s: RowState): string {
  switch (s.kind) {
    case 'equipped':
      return `${item.name}, equipped`;
    case 'owned':
      return `${item.name}, owned`;
    case 'buy':
      return `${item.name}, ${item.price} coins`;
    case 'need':
      return `${item.name}, ${item.price} coins, need ${s.need} more`;
  }
}

/** The row's action button text (AC2, AC5). */
export function actionText(s: RowState): string {
  switch (s.kind) {
    case 'equipped':
      return 'Equipped';
    case 'owned':
      return 'Equip';
    case 'buy':
      return `Buy · ${s.price}`;
    case 'need':
      return `Need ${s.need} more`;
  }
}

/** The preview's accessibility label (AC3), names in slot order sheep, fence, paddock. */
export function previewLabel(names: [string, string, string]): string {
  return `Preview: ${names.join(', ')}`;
}

/** The items of one slot in Shop order: the starter first, then by price (catalogue order on ties). */
export function itemsIn(catalog: readonly Cosmetic[], slot: CosmeticCategory): Cosmetic[] {
  return catalog
    .filter((c) => c.category === slot)
    .map((c, i) => ({ c, i }))
    .sort((a, b) => Number(b.c.starter === true) - Number(a.c.starter === true) || a.c.price - b.c.price || a.i - b.i)
    .map(({ c }) => c);
}

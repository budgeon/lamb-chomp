/**
 * Pure helpers for the coin economy: payout rules, a typical-player earn
 * simulation, and the invariant checks shared by the economy gate and tests.
 */
import { LEVELS } from '../game';
import type { Level } from '../game';
import { groupByWorld } from '../play/worlds';
import { CATEGORIES } from './catalog';
import type { Cosmetic, EconomyConfig, Stars } from './config';

/** A field's saved best rating. `{ stars: 0, badge: false }` means never cleared. */
export interface BestRating {
  stars: 0 | Stars;
  badge: boolean;
}

/** The best of a field that has never been cleared. */
export const NO_BEST: BestRating = Object.freeze({ stars: 0, badge: false });

/** Total coins a field has paid out once its best is `best`. */
function value(earn: EconomyConfig['earn'], best: BestRating): number {
  if (best.stars === 0) return 0;
  return earn.firstClearBase + earn.starBonus[best.stars] + (best.badge ? earn.shepherdsBestBonus : 0);
}

/** The better of two ratings: more stars wins; at equal stars a badge from either counts. */
function mergeBest(a: BestRating, b: BestRating): BestRating {
  if (a.stars !== b.stars) return a.stars > b.stars ? a : b;
  return { stars: a.stars, badge: a.badge || b.badge };
}

/**
 * Coins paid for a clear rated `next`, given the field's previous best.
 * Pays only the increase in the field's value: a first clear pays base + star
 * bonus (+ badge bonus), a replay pays only a rating upgrade, and the total
 * over any sequence of clears equals the value of the final best. Never
 * negative.
 */
export function coinsForClear(
  earn: EconomyConfig['earn'],
  previous: BestRating,
  next: { stars: Stars; badge: boolean },
): number {
  return value(earn, mergeBest(previous, next)) - value(earn, previous);
}

export interface EarnPoint {
  level: number; // 1-based
  world: number; // 1-based
  coins: number; // cumulative after this level (including any world bonus)
}

/** Cumulative coins for a typical player clearing each level once, in order. */
export function simulateEarnCurve(config: EconomyConfig): EarnPoint[] {
  const { worldSizes, starPattern, badgePattern } = config.simulation;
  const curve: EarnPoint[] = [];
  let coins = 0;
  let level = 0;
  worldSizes.forEach((size, w) => {
    for (let i = 0; i < size; i++) {
      const k = level % starPattern.length;
      coins += coinsForClear(config.earn, NO_BEST, { stars: starPattern[k], badge: badgePattern[k] === true });
      level++;
      if (i === size - 1) coins += config.earn.worldCompleteBonus;
      curve.push({ level, world: w + 1, coins });
    }
  });
  return curve;
}

/** First level (1-based) at which cumulative coins reach `price`, or null. */
export function levelsToAfford(curve: EarnPoint[], price: number): number | null {
  const point = curve.find((p) => p.coins >= price);
  return point ? point.level : null;
}

/** The catalogue items that cost coins (everything but the starters). */
export function paidItems(catalog: readonly Cosmetic[]): Cosmetic[] {
  return catalog.filter((c) => c.starter !== true);
}

/** Level counts of each world group of `levels`, in play order. */
export function shippedWorldSizes(levels: readonly Pick<Level, 'world'>[]): number[] {
  // groupByWorld reads only `world`, so the narrower type is safe.
  return groupByWorld(levels as readonly Level[]).map((g) => g.indices.length);
}

/**
 * Returns a list of human-readable invariant violations; empty means pass.
 * `levels` are the shipped fields the simulation must match (default: LEVELS).
 */
export function checkEconomy(config: EconomyConfig, levels: readonly Pick<Level, 'world'>[] = LEVELS): string[] {
  const errors: string[] = [];
  const isNonNegInt = (n: unknown) => typeof n === 'number' && Number.isInteger(n) && n >= 0;
  const isPosInt = (n: unknown) => typeof n === 'number' && Number.isInteger(n) && n > 0;

  // Earn rules
  const { earn } = config;
  if (!isNonNegInt(earn.firstClearBase)) errors.push(`earn.firstClearBase must be a non-negative integer`);
  if (!isNonNegInt(earn.worldCompleteBonus)) errors.push(`earn.worldCompleteBonus must be a non-negative integer`);
  else if (earn.worldCompleteBonus !== 0) {
    errors.push(
      `earn.worldCompleteBonus is ${earn.worldCompleteBonus}; must be 0: the app pays no world-complete bonus (D9)`,
    );
  }
  ([1, 2, 3] as const).forEach((s) => {
    if (!isNonNegInt(earn.starBonus[s])) errors.push(`earn.starBonus[${s}] must be a non-negative integer`);
  });
  if (!(earn.starBonus[1] <= earn.starBonus[2] && earn.starBonus[2] <= earn.starBonus[3])) {
    errors.push(`earn.starBonus must not decrease with more stars`);
  }
  if (!isNonNegInt(earn.shepherdsBestBonus)) errors.push(`earn.shepherdsBestBonus must be a non-negative integer`);
  if (earn.replay !== 'star-upgrade-only') errors.push(`earn.replay must be 'star-upgrade-only'`);

  // Catalog
  if (config.catalog.length === 0) errors.push('catalog is empty');
  const ids = new Set<string>();
  const seen = (id: string, where: string) => {
    if (ids.has(id)) errors.push(`duplicate id "${id}" (${where})`);
    ids.add(id);
  };
  for (const item of config.catalog) {
    seen(item.id, 'catalog');
    if (!item.id || !item.name) errors.push(`cosmetic ${JSON.stringify(item)} needs id and name`);
    if (!CATEGORIES.includes(item.category)) {
      errors.push(`cosmetic "${item.id}" has invalid category "${item.category}"`);
    }
    const starter = (item as { starter?: unknown }).starter;
    if (starter !== undefined && starter !== true) {
      errors.push(`cosmetic "${item.id}" starter must be true or absent`);
    }
    if (starter === true) {
      if (item.price !== 0) errors.push(`starter "${item.id}" price ${item.price} must be 0`);
    } else if (!isPosInt(item.price)) {
      errors.push(`cosmetic "${item.id}" price ${item.price} is not a positive integer`);
    }
  }
  for (const category of CATEGORIES) {
    const items = config.catalog.filter((c) => c.category === category);
    const starters = items.filter((c) => c.starter === true);
    if (starters.length !== 1) {
      errors.push(
        `category "${category}" has ${starters.length} starters` +
          (starters.length ? ` (${starters.map((c) => c.id).join(', ')})` : '') +
          `; needs exactly one`,
      );
    }
    if (items.length === starters.length) errors.push(`category "${category}" has no paid item`);
  }

  // Ads: rewarded hint only. Checked at runtime too, in case a cast slips past the type.
  for (const ad of config.ads) {
    seen(ad.id, 'ads');
    const kind = (ad as { kind: unknown }).kind;
    const purpose = (ad as { purpose: unknown }).purpose;
    if (kind !== 'rewarded' || purpose !== 'hint') {
      errors.push(
        `ad placement "${ad.id}" is ${String(kind)}/${String(purpose)}; only rewarded/hint is allowed (D6: no forced ads)`,
      );
    }
  }

  // Simulation profile sanity (D2)
  const { worldSizes, starPattern, badgePattern } = config.simulation;
  worldSizes.forEach((n, i) => {
    if (!Number.isInteger(n) || n < 15 || n > 20) errors.push(`world ${i + 1} size ${n} is outside 15-20 (D2)`);
  });
  const shipped = shippedWorldSizes(levels);
  if (worldSizes.length !== shipped.length || worldSizes.some((n, i) => n !== shipped[i])) {
    errors.push(
      `simulation.worldSizes [${worldSizes.join(', ')}] must equal the shipped levels' world sizes [${shipped.join(', ')}]`,
    );
  }
  if (starPattern.length === 0) errors.push('simulation.starPattern is empty');
  if (!Array.isArray(badgePattern) || badgePattern.length !== starPattern.length) {
    errors.push(
      `simulation.badgePattern length ${Array.isArray(badgePattern) ? badgePattern.length : 'n/a'} ` +
        `must equal simulation.starPattern length ${starPattern.length}`,
    );
  } else {
    badgePattern.forEach((b, i) => {
      if (typeof b !== 'boolean') errors.push(`simulation.badgePattern[${i}] must be a boolean`);
      else if (b && starPattern[i] !== 3) {
        errors.push(
          `simulation.badgePattern[${i}] is a badge on a ${starPattern[i]}-star entry; the badge needs 3 stars (D7)`,
        );
      }
    });
  }
  for (const key of ['firstCosmeticWithinLevels', 'eachCosmeticWithinLevels', 'wholeCatalogWithinLevels'] as const) {
    if (!isPosInt(config.thresholds[key])) errors.push(`thresholds.${key} must be a positive integer`);
  }
  if (errors.length) return errors; // curve maths below assumes valid inputs

  // Affordability
  const curve = simulateEarnCurve(config);
  const { firstCosmeticWithinLevels, eachCosmeticWithinLevels, wholeCatalogWithinLevels } = config.thresholds;
  const world1 = worldSizes[0];
  const paid = paidItems(config.catalog);
  const cheapest = [...paid].sort((a, b) => a.price - b.price)[0];
  const firstAt = levelsToAfford(curve, cheapest.price);
  if (firstAt === null || firstAt > Math.min(firstCosmeticWithinLevels, world1)) {
    errors.push(
      `cheapest cosmetic "${cheapest.id}" (${cheapest.price}) affordable at level ${firstAt ?? 'never'}; ` +
        `must be within ${Math.min(firstCosmeticWithinLevels, world1)} (world 1)`,
    );
  }
  for (const item of paid) {
    const at = levelsToAfford(curve, item.price);
    if (at === null || at > eachCosmeticWithinLevels) {
      errors.push(
        `cosmetic "${item.id}" (${item.price}) affordable at level ${at ?? 'never'}; must be within ${eachCosmeticWithinLevels}`,
      );
    }
  }
  const total = paid.reduce((sum, c) => sum + c.price, 0);
  const allAt = levelsToAfford(curve, total);
  if (allAt === null || allAt > wholeCatalogWithinLevels) {
    errors.push(
      `whole catalogue (${total}) affordable at level ${allAt ?? 'never'}; must be within ${wholeCatalogWithinLevels}`,
    );
  }
  return errors;
}

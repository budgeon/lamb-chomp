/**
 * v1 coin economy and cosmetics catalog (D6: free, ad-light, coins earned by
 * play, spent on cosmetics; rewarded ads for hints only).
 *
 * The catalogue and prices are D9 (20 Dec 2026): one free starter and two
 * paid looks per category, 1450 coins in total, all reachable by a typical
 * player from play alone. The invariants that matter (one starter per
 * category, affordability, a simulation that matches the shipped levels and
 * the payouts the app makes, no forced ads) are enforced by
 * `scripts/gates/economy.ts` and `src/economy/__tests__/config.test.ts`, so
 * retuning is safe as long as the gate stays green.
 */

export type Stars = 1 | 2 | 3;

export type CosmeticCategory = 'sheep-skin' | 'fence' | 'paddock';

export interface Cosmetic {
  id: string;
  name: string;
  category: CosmeticCategory;
  /** Coins. 0 for a starter, a positive integer otherwise. */
  price: number;
  /** The free look of its category: always owned, never stored, equipped on a new save. */
  starter?: true;
}

/**
 * The only ad format allowed in v1 is a rewarded ad the player opts into to get
 * a solver hint. Interstitials, banners and rewarded-for-coins are deliberately
 * not representable in this type (D6: "no forced interstitials").
 */
export interface AdPlacement {
  id: string;
  kind: 'rewarded';
  purpose: 'hint';
  /** Where the player can opt in. Informational. */
  surface: string;
}

export interface EarnRules {
  /** Coins for clearing a field for the first time, regardless of stars. */
  firstClearBase: number;
  /** Extra coins by star rating, paid on first clear. */
  starBonus: Record<Stars, number>;
  /**
   * Replays pay no base. They pay only the difference in star bonus when the
   * player improves their best rating, so grinding an already-3-starred field
   * earns nothing and every coin stays tied to progress.
   */
  replay: 'star-upgrade-only';
  /**
   * Extra coins for the shepherd's best badge (a clear in exactly par moves,
   * D7). Paid once per field: on a first clear that earns the badge, or as a
   * replay upgrade the first time the badge is earned.
   */
  shepherdsBestBonus: number;
  /**
   * One-off bonus for clearing every field in a world. Must be 0: the app pays
   * no world-complete bonus, and the simulation may only count what the app
   * pays (D9). Paying one is its own change, which then drops that check.
   */
  worldCompleteBonus: number;
}

export interface SimulationProfile {
  /** Levels per world, in play order. Must equal the shipped levels' worlds (D2, D8). */
  worldSizes: number[];
  /** Repeating star pattern for a typical player on first clear. */
  starPattern: Stars[];
  /**
   * Whether the typical player earns the shepherd's best badge on each clear,
   * lined up index by index with `starPattern` (same length; a badge only on
   * a 3-star entry).
   */
  badgePattern: boolean[];
}

export interface EconomyThresholds {
  /** The cheapest cosmetic must be affordable within this many levels. */
  firstCosmeticWithinLevels: number;
  /** Every individual cosmetic must be affordable within this many levels. */
  eachCosmeticWithinLevels: number;
  /** All paid cosmetics together must be affordable within this many levels (D9). */
  wholeCatalogWithinLevels: number;
}

export interface EconomyConfig {
  earn: EarnRules;
  catalog: Cosmetic[];
  ads: AdPlacement[];
  simulation: SimulationProfile;
  thresholds: EconomyThresholds;
}

export const ECONOMY: EconomyConfig = {
  earn: {
    firstClearBase: 10,
    starBonus: { 1: 0, 2: 5, 3: 10 },
    replay: 'star-upgrade-only',
    shepherdsBestBonus: 5,
    worldCompleteBonus: 0, // D9: the app pays no world-complete bonus
  },

  // D9 catalogue v1. Starters are free and always owned. Parked for a later
  // update (ids reserved): skin-cream, skin-spotted, fence-stone, paddock-spring.
  catalog: [
    { id: 'skin-classic', name: 'Classic Wool', category: 'sheep-skin', price: 0, starter: true },
    { id: 'skin-black', name: 'Black Sheep', category: 'sheep-skin', price: 100 },
    { id: 'skin-golden', name: 'Golden Fleece', category: 'sheep-skin', price: 400 },
    { id: 'fence-timber', name: 'Timber Rail', category: 'fence', price: 0, starter: true },
    { id: 'fence-picket', name: 'White Picket', category: 'fence', price: 150 },
    { id: 'fence-hedge', name: 'Hawthorn Hedge', category: 'fence', price: 250 },
    { id: 'paddock-summer', name: 'Summer Pasture', category: 'paddock', price: 0, starter: true },
    { id: 'paddock-autumn', name: 'Autumn Field', category: 'paddock', price: 200 },
    { id: 'paddock-moonlit', name: 'Moonlit Pasture', category: 'paddock', price: 350 },
  ],

  ads: [{ id: 'hint-rewarded', kind: 'rewarded', purpose: 'hint', surface: 'in-level hint button' }],

  simulation: {
    worldSizes: [20, 20, 20, 20, 20], // the shipped levels.json; the gate checks they match
    starPattern: [3, 2, 1, 2], // averages 2 stars
    badgePattern: [true, false, false, false], // the 3-star clear is at par
  },

  thresholds: {
    firstCosmeticWithinLevels: 15, // must be reachable inside world 1
    eachCosmeticWithinLevels: 100,
    wholeCatalogWithinLevels: 100, // D9: the whole set is reachable by play alone
  },
};

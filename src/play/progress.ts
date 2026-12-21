/**
 * Saved progress: each field's best result, the coin balance, and the
 * cosmetics the player owns and wears (D7, D9).
 *
 * Pure: parse, serialize, record a clear, and work out unlocks and the launch
 * field. No React, React Native, Expo or storage imports; the save adapter in
 * `src/save/` does the file IO and hands raw text in and out.
 *
 * Schema v2, stored as `progress.json`:
 *
 *   { "version": 2, "coins": 50, "spent": 250, "purchased": 0,
 *     "owned": ["fence-hedge"],
 *     "equipped": { "sheep-skin": "skin-classic", "fence": "fence-hedge", "paddock": "paddock-summer" },
 *     "fields": { "field-01": { "stars": 3, "badge": true, "bestMoves": 5 } } }
 *
 * Honest play keeps the ledger coins == value of the fields - spent + purchased.
 * Schema v1 had only version, coins and fields; MIGRATIONS[1] upgrades it.
 *
 * Unlocks are never stored. They are worked out from `fields` (see `isUnlocked`).
 */
import { LEVELS, rateClear } from '../game';
import type { Level } from '../game';
import { NO_BEST, coinsForClear } from '../economy/check';
import type { BestRating } from '../economy/check';
import { CATEGORIES, defaultEquipped, findCosmetic } from '../economy/catalog';
import type { Equipped } from '../economy/catalog';
import { ECONOMY } from '../economy/config';
import type { Cosmetic, EarnRules } from '../economy/config';

export const PROGRESS_VERSION = 2;

/** A field's saved best. `badge` is the shepherd's best badge (a clear in exactly par moves). */
export interface FieldBest {
  stars: 1 | 2 | 3;
  badge: boolean;
  /** Fewest moves of any clear so far. */
  bestMoves: number;
}

export interface Progress {
  version: 2;
  /** The spendable balance. */
  coins: number;
  /** Total coins ever spent in the Shop. */
  spent: number;
  /** Total coins ever credited by coin packs (always 0 until the IAP run). */
  purchased: number;
  /** Paid cosmetic ids, sorted, no duplicates. Starters are implied, never stored. Unknown ids are kept. */
  owned: string[];
  /** One id per slot: always that slot's starter or an owned known id of that slot. */
  equipped: Equipped;
  /** Keyed by level id. A field with no entry has never been cleared. */
  fields: Record<string, FieldBest>;
}

export interface LoadResult {
  progress: Progress;
  /** The text was there but unreadable: the adapter backs it up before overwriting it. */
  corrupt: boolean;
  /** Written by a newer app version: never overwrite it. */
  readOnly: boolean;
}

export interface ClearOutcome {
  /** This clear's rating and move count. */
  stars: 1 | 2 | 3;
  badge: boolean;
  moves: number;
  /** Coins awarded by this clear (>= 0). */
  coins: number;
  /** The field had no saved entry before this clear. */
  firstClear: boolean;
  /** A replay that raised the saved stars or earned the badge for the first time. */
  newBest: boolean;
  /** The saved best after this clear. */
  best: FieldBest;
}

export const defaultProgress = (): Progress => ({
  version: PROGRESS_VERSION,
  coins: 0,
  spent: 0,
  purchased: 0,
  owned: [],
  equipped: defaultEquipped(ECONOMY.catalog),
  fields: {},
});

type Json = Record<string, unknown>;

/**
 * MIGRATIONS[v] turns a parsed version-v object into a version-(v + 1) object.
 * When the shape changes: bump PROGRESS_VERSION, add MIGRATIONS[old], and add a
 * fixture of the old format to `__tests__/fixtures/`. Never delete a migration:
 * a player can update from any older version straight to the newest.
 *
 * A migration must not throw on any object of its version. It copies what it
 * does not change without looking at it; `parseProgress` validates afterwards.
 */
const MIGRATIONS: Readonly<Record<number, (data: Json) => Json>> = {
  // v1 -> v2 (D9): nothing spent, bought or owned yet, and the starters
  // equipped. coins and fields are copied as they are.
  1: (d) => ({ ...d, version: 2, spent: 0, purchased: 0, owned: [], equipped: defaultEquipped(ECONOMY.catalog) }),
};

const isObject = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNonNegInt = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
const has = (o: object, key: string) => Object.prototype.hasOwnProperty.call(o, key);

/**
 * A clean entry, or null when it must be dropped. `par` is undefined for an unknown id.
 * For a known id, stars and badge are re-derived from bestMoves (`rateClear`, D7),
 * since honest play always stores that rating (#36).
 */
function cleanEntry(raw: unknown, par: number | undefined): FieldBest | null {
  if (!isObject(raw)) return null;
  const { stars, badge, bestMoves } = raw;
  if (stars !== 1 && stars !== 2 && stars !== 3) return null;
  if (!isNonNegInt(bestMoves) || bestMoves < 1) return null;
  if (par !== undefined && bestMoves < par) return null;
  if (par !== undefined) return { ...rateClear(par, bestMoves), bestMoves };
  // Unknown id, no par: a badge needs 3 stars (D7). A non-boolean badge is treated as not earned.
  return { stars, badge: badge === true && stars === 3, bestMoves };
}

/**
 * Cleans `owned`: sorted, no duplicates, no starters, unknown string ids kept
 * (forward compatibility). `lost` when it is not an array or holds a non-string.
 */
function cleanOwned(raw: unknown, catalog: readonly Cosmetic[]): { owned: string[]; lost: boolean } {
  if (!Array.isArray(raw)) return { owned: [], lost: true };
  let lost = false;
  const kept = new Set<string>();
  for (const id of raw) {
    if (typeof id !== 'string') {
      lost = true;
      continue;
    }
    if (findCosmetic(catalog, id)?.starter) continue; // always owned, never stored
    kept.add(id);
  }
  return { owned: [...kept].sort(), lost };
}

/** Each slot's saved id if it is a known id of that slot that is a starter or owned; else the starter. */
function cleanEquipped(raw: unknown, owned: readonly string[], catalog: readonly Cosmetic[]): Equipped {
  const equipped = defaultEquipped(catalog);
  if (!isObject(raw)) return equipped;
  for (const slot of CATEGORIES) {
    const id = has(raw, slot) ? raw[slot] : undefined;
    if (typeof id !== 'string') continue;
    const item = findCosmetic(catalog, id);
    if (item && item.category === slot && (item.starter || owned.includes(id))) equipped[slot] = id;
  }
  return equipped;
}

function invalid(corrupt: boolean, readOnly: boolean): LoadResult {
  return { progress: defaultProgress(), corrupt, readOnly };
}

/**
 * Reads saved text. Never throws.
 * - null (no file): defaults.
 * - not JSON, not an object, or no integer `version`: defaults, `corrupt`.
 * - a version newer than this app knows: defaults, `readOnly`.
 * - older versions run through MIGRATIONS.
 * - bad entries are dropped (or their badge cleared), a known field's stars and
 *   badge are corrected to the rating of its bestMoves (#36), and unknown field
 *   ids are kept.
 * - `purchased` missing or malformed: 0. `owned` not an array: []. A non-string
 *   owned id is dropped; starters and duplicates are dropped silently; unknown
 *   ids are kept. `spent` missing or malformed: rebuilt as the current prices of
 *   the known owned items. Each of these counts as lost.
 * - an equipped id that is unknown, of another slot, or not owned: that slot's
 *   starter (no coin effect, so not lost).
 * - coins: with available = max(0, value of the kept entries - spent + purchased),
 *   an invalid balance becomes `available`; a valid one is kept, unless anything
 *   was lost (or `fields` is missing), when it is capped at `available`. So a
 *   repair never refunds spent coins, never wipes bought ones, never pays a
 *   dropped field twice (#12), and a load never adds coins.
 */
export function parseProgress(
  raw: string | null,
  levels: readonly Level[] = LEVELS,
  earn: EarnRules = ECONOMY.earn,
  catalog: readonly Cosmetic[] = ECONOMY.catalog,
): LoadResult {
  if (raw === null) return invalid(false, false);

  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return invalid(true, false);
  }
  if (!isObject(data) || !Number.isInteger(data.version)) return invalid(true, false);

  let version = data.version as number;
  if (version > PROGRESS_VERSION) return invalid(false, true);
  while (version < PROGRESS_VERSION) {
    const migrate = MIGRATIONS[version];
    if (!migrate) return invalid(true, false);
    data = migrate(data as Json);
    version++;
  }
  const doc = data as Json;

  const pars = new Map(levels.map((l) => [l.id, l.par]));
  const fields: Record<string, FieldBest> = {};
  // Something that may have paid into (or been paid from) the balance was
  // dropped or cleaned (#12).
  let lost = !isObject(doc.fields);
  if (isObject(doc.fields)) {
    for (const id of Object.keys(doc.fields)) {
      const rawEntry = doc.fields[id];
      const entry = cleanEntry(rawEntry, pars.get(id));
      const dropped = !entry;
      const starsCorrected = !!entry && (rawEntry as Json).stars !== entry.stars;
      const badgeCorrected = !!entry && (rawEntry as Json).badge !== entry.badge;
      if (dropped || starsCorrected || badgeCorrected) lost = true;
      // defineProperty, not assignment, so an id such as "__proto__" stays plain data.
      if (entry) Object.defineProperty(fields, id, { value: entry, enumerable: true, writable: true, configurable: true });
    }
  }

  let purchased = 0;
  if (isNonNegInt(doc.purchased)) purchased = doc.purchased;
  else lost = true;

  const cleanedOwned = cleanOwned(doc.owned, catalog);
  const owned = cleanedOwned.owned;
  if (cleanedOwned.lost) lost = true;

  let spent: number;
  if (isNonNegInt(doc.spent)) {
    spent = doc.spent; // never cross-checked against today's prices
  } else {
    spent = owned.reduce((sum, id) => sum + (findCosmetic(catalog, id)?.price ?? 0), 0);
    lost = true;
  }

  const equipped = cleanEquipped(doc.equipped, owned, catalog);

  // The value of the kept entries, less what was spent, plus what was bought.
  // Clamped so the result is always a non-negative safe integer.
  const rebuilt = Object.values(fields).reduce((sum, e) => sum + coinsForClear(earn, NO_BEST, e), 0);
  const available = Math.min(Number.MAX_SAFE_INTEGER, Math.max(0, rebuilt - spent + purchased));
  const coins = !isNonNegInt(doc.coins) ? available : lost ? Math.min(doc.coins, available) : doc.coins;

  return {
    progress: { version: PROGRESS_VERSION, coins, spent, purchased, owned, equipped, fields },
    corrupt: false,
    readOnly: false,
  };
}

/**
 * Text to save. Byte-stable: keys in the order version, coins, spent,
 * purchased, owned, equipped, fields; `owned` sorted and unique; equipped slots
 * in the order sheep-skin, fence, paddock; field ids sorted; entry keys in the
 * order stars, badge, bestMoves; two-space indent and a trailing newline.
 */
export function serializeProgress(p: Progress): string {
  const fields: Record<string, FieldBest> = {};
  for (const id of Object.keys(p.fields).sort()) {
    const e = p.fields[id];
    Object.defineProperty(fields, id, {
      value: { stars: e.stars, badge: e.badge, bestMoves: e.bestMoves },
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  const equipped = Object.fromEntries(CATEGORIES.map((slot) => [slot, p.equipped[slot]]));
  return (
    JSON.stringify(
      {
        version: p.version,
        coins: p.coins,
        spent: p.spent,
        purchased: p.purchased,
        owned: [...new Set(p.owned)].sort(),
        equipped,
        fields,
      },
      null,
      2,
    ) + '\n'
  );
}

/**
 * Records a clear of `level` in `moves` moves. Pays only the rise in the
 * field's value (`coinsForClear` against the saved best), so repeating a clear,
 * or undoing and clearing again, pays nothing. Idempotent: recording the same
 * clear again returns the same progress object and 0 coins. Everything other
 * than coins and this field's entry (spent, purchased, owned, equipped) is
 * carried over unchanged.
 *
 * `moves` is at least `level.par`, which the level gate proves is the minimum.
 */
export function recordClear(
  p: Progress,
  level: Pick<Level, 'id' | 'par'>,
  moves: number,
  earn: EarnRules,
): { progress: Progress; outcome: ClearOutcome } {
  const rating = rateClear(level.par, moves);
  const saved = has(p.fields, level.id) ? p.fields[level.id] : undefined;
  const previous: BestRating = saved ? { stars: saved.stars, badge: saved.badge } : NO_BEST;
  const coins = coinsForClear(earn, previous, rating);

  const best: FieldBest = saved
    ? {
        stars: Math.max(saved.stars, rating.stars) as FieldBest['stars'],
        badge: saved.badge || rating.badge,
        bestMoves: Math.min(saved.bestMoves, moves),
      }
    : { stars: rating.stars, badge: rating.badge, bestMoves: moves };

  const outcome: ClearOutcome = {
    stars: rating.stars,
    badge: rating.badge,
    moves,
    coins,
    firstClear: !saved,
    newBest: !!saved && (rating.stars > saved.stars || (rating.badge && !saved.badge)),
    best,
  };

  const unchanged =
    saved && coins === 0 && saved.stars === best.stars && saved.badge === best.badge && saved.bestMoves === best.bestMoves;
  if (unchanged) return { progress: p, outcome };

  return {
    progress: { ...p, coins: p.coins + coins, fields: { ...p.fields, [level.id]: best } },
    outcome,
  };
}

const cleared = (p: Progress, level: Level | undefined) => level !== undefined && has(p.fields, level.id);

/** Field 1 is always open; field n is open once field n - 1 or field n itself is cleared. */
export function isUnlocked(p: Progress, levels: readonly Level[], index: number): boolean {
  if (!Number.isInteger(index) || index < 0 || index >= levels.length) return false;
  return index === 0 || cleared(p, levels[index]) || cleared(p, levels[index - 1]);
}

/**
 * Which field the app opens on, and whether the field list opens over it.
 * - The `startField` test hook wins (even for a locked field).
 * - Otherwise the first field not yet cleared.
 * - With every field cleared, field 1 under the open field list.
 */
export function launchIndex(
  p: Progress,
  levels: readonly Level[],
  startField: number | null,
): { index: number; list: boolean } {
  if (startField !== null) return { index: startField, list: false };
  const first = levels.findIndex((l) => !cleared(p, l));
  return first === -1 ? { index: 0, list: true } : { index: first, list: false };
}

/** The field after `index`, or null on the last field. */
export function nextIndex(index: number, count: number): number | null {
  return index + 1 < count ? index + 1 : null;
}

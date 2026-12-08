/**
 * Worlds in the field list (issue #18).
 *
 * Each level may carry an optional `world` (1-5) in `levels.json`. The field
 * list groups levels into runs of the same `world`, in play order; levels with
 * no `world` (prototype fields not yet moved into a built world) form a last
 * group, "More fields". Grouping never depends on position or a fixed size.
 *
 * `worldProblems` is the layout check the level gate runs. It is kept out of
 * `validateLevel` on purpose: `world` is display metadata, so a bad value fails
 * the gate instead of crashing the app at import.
 *
 * Pure: no React, React Native, Expo or storage imports.
 */
import type { Level } from '../game';
import type { Progress } from './progress';

/** Display names for the worlds (spec section 2). */
export const WORLDS: Readonly<Record<number, { subtitle: string }>> = {
  1: { subtitle: 'Rocks' },
  2: { subtitle: 'Tall grass' },
  3: { subtitle: 'Mud' },
  4: { subtitle: 'Flowerbeds' },
  5: { subtitle: 'Two sheep' },
};

/** Worlds are integers 1..MAX_WORLD. */
export const MAX_WORLD = 5;
/** Levels per world (D2). */
export const WORLD_MIN = 15;
export const WORLD_MAX = 20;

/** One run of levels sharing a `world` (null: no world). `indices` index into the levels, in play order. */
export interface WorldGroup {
  world: number | null;
  indices: number[];
}

/** Splits the levels into runs of equal `world ?? null`, in play order. */
export function groupByWorld(levels: readonly Level[]): WorldGroup[] {
  const groups: WorldGroup[] = [];
  levels.forEach((level, i) => {
    const world = level.world ?? null;
    const last = groups[groups.length - 1];
    if (last !== undefined && last.world === world) {
      last.indices.push(i);
    } else {
      groups.push({ world, indices: [i] });
    }
  });
  return groups;
}

const has = (o: object, key: string) => Object.prototype.hasOwnProperty.call(o, key);

/**
 * Stars earned in a group out of the most it can hold (3 per field). Walks the
 * group's levels, never `progress.fields`, so saved entries for ids that are
 * not in the levels count toward nothing.
 */
export function groupStars(
  progress: Progress,
  levels: readonly Level[],
  group: WorldGroup,
): { stars: number; total: number } {
  let stars = 0;
  for (const i of group.indices) {
    const id = levels[i].id;
    if (has(progress.fields, id)) stars += progress.fields[id].stars;
  }
  return { stars, total: 3 * group.indices.length };
}

const subtitle = (world: number) => WORLDS[world]?.subtitle;

/** Visible header title: 'World 1 · Rocks', or 'More fields' for the world-less group. */
export function worldTitle(world: number | null): string {
  if (world === null) return 'More fields';
  const name = subtitle(world);
  return name === undefined ? `World ${world}` : `World ${world} · ${name}`;
}

/** Visible header stars: '★ 41 / 60'. */
export function worldStarsText(stars: number, total: number): string {
  return `★ ${stars} / ${total}`;
}

/** Accessibility label: 'World 1, Rocks, 41 of 60 stars' or 'More fields, 3 of 15 stars'. */
export function worldHeaderLabel(world: number | null, stars: number, total: number): string {
  let name: string;
  if (world === null) {
    name = 'More fields';
  } else {
    const sub = subtitle(world);
    name = sub === undefined ? `World ${world}` : `World ${world}, ${sub}`;
  }
  return `${name}, ${stars} of ${total} stars`;
}

/** Header testID: 'world-header-1', or 'world-header-more' for the world-less group. */
export function worldHeaderTestID(world: number | null): string {
  return `world-header-${world === null ? 'more' : world}`;
}

const isWorld = (v: unknown): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= MAX_WORLD;

/**
 * Checks the world layout of the levels in play order. Returns [] when valid,
 * otherwise one message per problem, each naming the level (or, for a size
 * problem, the world and its first and last level):
 *   1. `world` present but not an integer from 1 to MAX_WORLD;
 *   2. a level with a world straight after a level with none (world-less levels come last);
 *   3. a world that appears again after a different world came in between;
 *   4. a new world lower than the one before it (worlds ascend);
 *   5. a world with fewer than WORLD_MIN or more than WORLD_MAX levels.
 */
export function worldProblems(levels: readonly { id: string; world?: unknown }[]): string[] {
  const problems: string[] = [];
  /** The previous valid level's world (null: none); undefined before the first. */
  let prev: number | null | undefined = undefined;
  /** The highest world seen so far. */
  let highest = 0;
  const closed = new Set<number>();
  const sizes = new Map<number, { count: number; first: string; last: string }>();

  for (const level of levels) {
    const w = level.world;
    if (w === undefined) {
      if (typeof prev === 'number') closed.add(prev);
      prev = null;
      continue;
    }
    if (!isWorld(w)) {
      problems.push(`${level.id}: world must be an integer from 1 to ${MAX_WORLD} (got ${JSON.stringify(w)})`);
      continue;
    }

    if (w !== prev) {
      if (prev === null) {
        problems.push(`${level.id}: has world ${w} but comes after a level with no world`);
      } else if (closed.has(w)) {
        problems.push(`${level.id}: world ${w} is not contiguous`);
      }
      if (!sizes.has(w) && w < highest) {
        problems.push(`${level.id}: world ${w} comes after world ${highest} (worlds must ascend)`);
      }
      if (typeof prev === 'number') closed.add(prev);
    }

    const size = sizes.get(w);
    if (size === undefined) sizes.set(w, { count: 1, first: level.id, last: level.id });
    else {
      size.count++;
      size.last = level.id;
    }
    highest = Math.max(highest, w);
    prev = w;
  }

  for (const [w, { count, first, last }] of sizes) {
    if (count < WORLD_MIN || count > WORLD_MAX) {
      problems.push(`world ${w} (${first} … ${last}): has ${count} levels, expected ${WORLD_MIN}–${WORLD_MAX}`);
    }
  }
  return problems;
}

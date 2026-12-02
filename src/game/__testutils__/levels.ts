/**
 * Test helpers for finding shipped levels by id. Ids are permanent save keys;
 * positions in levels.json can change when worlds are added, so tests should
 * not index LEVELS by position unless position is what they test.
 */
import { LEVELS } from '../levels';
import type { Level } from '../types';

/** The eight prototype fields, in prototype order (prototype LEVELS[i] is PROTOTYPE_IDS[i]). */
export const PROTOTYPE_IDS = [
  'field-01',
  'field-02',
  'field-03',
  'field-04',
  'field-05',
  'field-06',
  'field-07',
  'field-08',
] as const;

/** Index of a level in LEVELS (play order). Throws for an unknown id. */
export function levelIndex(id: string): number {
  const i = LEVELS.findIndex((l) => l.id === id);
  if (i < 0) throw new Error(`no level with id ${id}`);
  return i;
}

/** The shipped level with this id. Throws for an unknown id. */
export function levelById(id: string): Level {
  return LEVELS[levelIndex(id)];
}

/**
 * Per-finger gesture classification for the paddock.
 *
 * Pure: no React, React Native, gesture-runtime or clock imports. The caller passes
 * points and timestamps in; nothing here reads the time.
 *
 * Each finger is its own gesture, measured from its own touch-down point (so a
 * resting finger never decides another finger's direction or sheep). On lift:
 * - 16 pt or more from its touch-down: a swipe, direction from `swipeBetween`.
 *   Swipes have no time limit.
 * - under 16 pt and held `TAP_MAX_MS` or less: a tap.
 * - anything else (a long press under 16 pt, non-finite input, a cancelled finger):
 *   nothing.
 */
import type { Dir } from '../game';
import { SWIPE_MIN_DISTANCE, swipeBetween, type Point } from './swipe';

/** Longest hold that still counts as a tap, in ms (assumption A3; RNGH Tap's default). */
export const TAP_MAX_MS = 500;

export type Gesture = { kind: 'tap' } | { kind: 'swipe'; dir: Dir };

/** null = nothing (a long press under 16 pt, or non-finite input). */
export function classifyGesture(start: Point, end: Point, heldMs: number): Gesture | null {
  if (
    !Number.isFinite(start.x) ||
    !Number.isFinite(start.y) ||
    !Number.isFinite(end.x) ||
    !Number.isFinite(end.y) ||
    !Number.isFinite(heldMs)
  ) {
    return null;
  }
  const dir = swipeBetween(start, end, SWIPE_MIN_DISTANCE);
  if (dir !== null) return { kind: 'swipe', dir };
  if (heldMs > TAP_MAX_MS) return null;
  return { kind: 'tap' };
}

export interface FingerTrack {
  start: Point;
  last: Point;
  downAt: number;
  startSheep: number | null;
}

export interface TrackedGesture {
  gesture: Gesture;
  startSheep: number | null;
}

/**
 * Tracks each finger by its pointer id from touch-down to lift or cancel. Every
 * finger is classified on its own lift against its own touch-down, whatever the
 * other fingers are doing.
 */
export class FingerTracker {
  private readonly tracks = new Map<number, FingerTrack>();

  /** Starts a fresh track for `id`, replacing any earlier track with the same id. */
  down(id: number, p: Point, now: number, startSheep: number | null): void {
    this.tracks.set(id, {
      start: { x: p.x, y: p.y },
      last: { x: p.x, y: p.y },
      downAt: now,
      startSheep,
    });
  }

  /** Records the latest position of `id`. An unknown id is ignored. */
  move(id: number, p: Point): void {
    const t = this.tracks.get(id);
    if (t) t.last = { x: p.x, y: p.y };
  }

  /** Ends `id` and classifies it. An unknown (or cancelled) id gives null. */
  up(id: number, p: Point, now: number): TrackedGesture | null {
    const t = this.tracks.get(id);
    if (!t) return null;
    this.tracks.delete(id);
    const gesture = classifyGesture(t.start, p, now - t.downAt);
    return gesture ? { gesture, startSheep: t.startSheep } : null;
  }

  /** Drops `id` without classifying it. */
  cancel(id: number): void {
    this.tracks.delete(id);
  }

  /** Drops every track without classifying. */
  clear(): void {
    this.tracks.clear();
  }

  /** Number of fingers currently tracked. */
  get size(): number {
    return this.tracks.size;
  }

  /** A copy of the track for `id`, if any. */
  get(id: number): FingerTrack | undefined {
    const t = this.tracks.get(id);
    return t
      ? { start: { ...t.start }, last: { ...t.last }, downAt: t.downAt, startSheep: t.startSheep }
      : undefined;
  }
}

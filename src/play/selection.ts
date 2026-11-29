/**
 * Gesture resolver for two-sheep selection. Pure, no platform code.
 *
 * The paddock resolves the sheep a finger starts on at touch-down (`sheepAt`
 * on the committed state: during a run a sheep "is" on its end cell, A4) and
 * classifies the finger on lift (`classifyGesture`). `gestureAction` turns the
 * two into a session action:
 * - tap: selects the sheep under the finger on a two-sheep field. Taps on the
 *   selected sheep, on no sheep, or anywhere on a one-sheep field do nothing.
 * - swipe: moves the sheep it started on, otherwise the selected one. On a
 *   one-sheep field that is always sheep 0.
 */
import type { State } from '../game';
import type { Gesture } from '../input/gesture';
import type { SessionAction } from './session';

/** Index of the sheep standing on `cell` in the committed state, or `null`. */
export function sheepAt(state: State, cell: number | null): number | null {
  if (cell === null) return null;
  const i = state.sheep.indexOf(cell);
  return i === -1 ? null : i;
}

/** The session action for a classified gesture, or `null` when it does nothing. */
export function gestureAction(
  game: State,
  selected: number,
  startSheep: number | null,
  g: Gesture,
): SessionAction | null {
  if (g.kind === 'tap') {
    if (game.sheep.length < 2 || startSheep === null || startSheep === selected) return null;
    return { type: 'select', sheep: startSheep };
  }
  return { type: 'swipe', sheep: startSheep ?? selected, dir: g.dir };
}

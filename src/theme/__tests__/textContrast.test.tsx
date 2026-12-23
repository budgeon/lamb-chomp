/// <reference types="jest" />
/**
 * Text on solid colours (AC14): every text of the cleared card against the nearest
 * background behind it, read from the rendered styles. The card stands on the drawn
 * page, so its background must be solid. The Undo and Restart buttons are measured
 * in `FieldScreen.controls.test.tsx`, text on the page in `pageContrast.test.ts`.
 */
import { act } from 'react';
import { StyleSheet } from 'react-native';
import type { TextStyle } from 'react-native';
import { createRoot } from 'test-renderer';
import type { Root, TestInstance } from 'test-renderer';

import { ClearedCard } from '../../components/ClearedCard';
import type { ClearOutcome } from '../../play/progress';
import { contrast } from '../__testutils__/colour';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const TEXT_FLOOR = 4.5;
const OUTCOME: ClearOutcome = {
  stars: 2,
  badge: true,
  moves: 7,
  coins: 25,
  firstClear: true,
  newBest: true,
  best: { stars: 2, badge: true, bestMoves: 7 },
};

let root: Root;
beforeEach(() => {
  root = createRoot({ textComponentTypes: ['Text', 'RCTText'] });
});
afterEach(() => {
  act(() => root.unmount());
});

const style = (n: TestInstance) => StyleSheet.flatten(n.props.style) as TextStyle | undefined;
const isText = (n: TestInstance) => n.children.length > 0 && n.children.every((c) => typeof c === 'string');

/** The nearest background at or behind a view. Fails on anything see-through. */
function backgroundOf(text: TestInstance): string {
  let found: string | undefined;
  for (let n: TestInstance | null = text; n && !found; n = n.parent) {
    expect(style(n)?.opacity ?? 1).toBe(1);
    found = style(n)?.backgroundColor as string | undefined;
  }
  if (!found) throw new Error('no background behind the text');
  return found;
}

it.each([
  ['with a next field', () => {}, 8],
  ['on the last field', undefined, 7],
] as const)('every text of the cleared card is at least 4.5:1, %s', (_name, onNext, count) => {
  act(() => root.render(<ClearedCard outcome={OUTCOME} par={7} onNext={onNext} onOpenFields={() => {}} />));
  const texts = root.container.queryAll(isText);
  expect(texts).toHaveLength(count);
  const weak = texts
    .map((n) => ({ text: n.children.join(''), ratio: contrast(String(style(n)?.color), backgroundOf(n)) }))
    .filter(({ ratio }) => ratio < TEXT_FLOOR);
  expect(weak).toEqual([]);
});

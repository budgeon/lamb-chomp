/// <reference types="jest" />
/**
 * The field list scrolls (45 fields, twelve rows, overflow an iPhone SE): the
 * grid is inside a ScrollView under the fixed header, every tile renders, the
 * bottom safe-area padding is on the scroll content, and on open the list
 * scrolls just far enough to show the row of the last open field.
 *
 * What this models: FieldList alone with the RN jest ScrollView mock (its
 * `scrollTo` is a jest.fn on the prototype) and layout events sent by hand.
 * What it cannot model: real layout or a real scroll. Maestro covers those
 * (`field-list.yaml` scrolls to tile 45 on the SE).
 */
import { act } from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { createRoot } from 'test-renderer';
import type { Root, TestInstance } from 'test-renderer';

import { LEVELS } from '../../game';
import { defaultProgress } from '../../play/progress';
import type { Progress } from '../../play/progress';
import { FieldList } from '../FieldList';

// The real SafeAreaProvider renders nothing until it has native window metrics;
// the mock reports zero insets.
jest.mock('react-native-safe-area-context', () =>
  jest.requireActual('react-native-safe-area-context/jest/mock').default,
);

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;

const query = (id: string): TestInstance[] => root.container.queryAll((n) => n.props.testID === id);

function byTestID(id: string): TestInstance {
  const found = query(id);
  if (found.length === 0) throw new Error(`no element with testID ${id}`);
  return found[0];
}

function isInside(node: TestInstance, ancestor: TestInstance): boolean {
  for (let p: TestInstance | null = node.parent; p; p = p.parent) {
    if (p === ancestor) return true;
  }
  return false;
}

/** The host scroll view: the outermost host node with testID `field-list-scroll`. */
function scrollHost(): TestInstance {
  const all = query('field-list-scroll');
  const host = all.find((n) => typeof n.type === 'string');
  if (!host) throw new Error('no host scroll view');
  return host;
}

/** A progress with fields 1..n cleared (1 star, no badge). */
function cleared(n: number): Progress {
  const p = defaultProgress();
  for (let i = 0; i < n; i++) p.fields[LEVELS[i].id] = { stars: 1, badge: false, bestMoves: 99 };
  return p;
}

function render(progress: Progress) {
  act(() => {
    root = createRoot();
    root.render(
      <FieldList levels={LEVELS} progress={progress} onOpenField={() => {}} onBack={() => {}} />,
    );
  });
}

const layoutEvent = (y: number, height: number) => ({
  nativeEvent: { layout: { x: 0, y, width: 358, height } },
});

/** The row (direct child of the content) holding tile `n`. */
function rowOf(n: number): TestInstance {
  const tile = byTestID(`field-tile-${n}`);
  let node: TestInstance | null = tile.parent;
  while (node && !(typeof node.props.onLayout === 'function' || StyleSheet.flatten(node.props.style)?.flexDirection === 'row')) {
    node = node.parent;
  }
  if (!node) throw new Error(`no row for tile ${n}`);
  return node;
}

let scrollTo: jest.SpyInstance;

beforeEach(() => {
  scrollTo = jest.spyOn(ScrollView.prototype as unknown as { scrollTo: () => void }, 'scrollTo');
  scrollTo.mockClear();
});

afterEach(() => {
  act(() => root.unmount());
  scrollTo.mockRestore();
});

describe('FieldList scrolling', () => {
  it('has 45 fields, all rendered inside the scroll view, with the header outside it', () => {
    expect(LEVELS.length).toBe(45);
    render(defaultProgress());
    const scroll = scrollHost();
    // A native scroll view (the RN mock renders RCTScrollView), not a plain View.
    expect(scroll.type).toBe('RCTScrollView');
    for (let n = 1; n <= LEVELS.length; n++) {
      expect(isInside(byTestID(`field-tile-${n}`), scroll)).toBe(true);
    }
    expect(query(`field-tile-${LEVELS.length + 1}`)).toHaveLength(0);
    expect(byTestID('field-tile-45').props.accessibilityLabel).toBe('Field 45, locked');
    // The header stays fixed: Back and the coins are not in the scroll view.
    expect(isInside(byTestID('field-list-back'), scroll)).toBe(false);
    expect(isInside(byTestID('coin-balance'), scroll)).toBe(false);
  });

  it('puts the bottom safe-area padding on the scroll content, not the root', () => {
    render(defaultProgress());
    const content = StyleSheet.flatten(scrollHost().props.contentContainerStyle);
    expect(content.paddingBottom).toBe(16);
    const rootStyle = StyleSheet.flatten(byTestID('field-list').props.style);
    expect(rootStyle.paddingBottom).toBeUndefined();
  });

  it('on open scrolls so the row of the last open field is on screen', () => {
    // Fields 1..24 cleared: field 25 is the last open one, in row 7 (index 6).
    render(cleared(24));
    expect(byTestID('field-tile-25').props.accessibilityLabel).toBe('Field 25, not cleared');
    const row = rowOf(25);
    expect(typeof row.props.onLayout).toBe('function');
    // Rows of 100 pt with 12 pt gaps: row 7 spans 672..772. Viewport 500 pt.
    act(() => row.props.onLayout(layoutEvent(672, 100)));
    expect(scrollTo).not.toHaveBeenCalled();
    act(() => scrollHost().props.onLayout(layoutEvent(0, 500)));
    expect(scrollTo).toHaveBeenCalledTimes(1);
    // Row bottom 772 + bottom padding 16 - viewport 500.
    expect(scrollTo).toHaveBeenCalledWith({ y: 288, animated: false });
    // Only once per open: a later layout does not scroll again.
    act(() => scrollHost().props.onLayout(layoutEvent(0, 400)));
    expect(scrollTo).toHaveBeenCalledTimes(1);
  });

  it('does not scroll when the last open field is already on screen', () => {
    render(defaultProgress());
    const row = rowOf(1);
    act(() => scrollHost().props.onLayout(layoutEvent(0, 500)));
    act(() => row.props.onLayout(layoutEvent(0, 100)));
    expect(scrollTo).not.toHaveBeenCalled();
    // Only the target row reports layout.
    expect(rowOf(5).props.onLayout).toBeUndefined();
  });
});

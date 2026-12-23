/// <reference types="jest" />
/**
 * The field list grouped by world (issue #18, AC4-AC7): one header per world
 * (and a "More fields" header for levels with no world; every shipped level now
 * has a world, so that group is tested with a synthetic tail), with the stars earned
 * out of the group's total, the header accessibility role and label, tiles in
 * play order under their own header, rows that never mix two groups, and the
 * headers' child indices passed to the ScrollView for pinning.
 *
 * What this models: FieldList alone with the RN jest ScrollView mock. What it
 * cannot model: real pinning (the mock does not wrap sticky children) or layout.
 * Maestro covers those (`field-list.yaml`, `field-list-worlds.yaml`).
 */
import { Children, act, isValidElement } from 'react';
import type { ComponentType, ReactElement, ReactNode } from 'react';
import { Animated, StyleSheet } from 'react-native';
import { createRoot } from 'test-renderer';
import type { Root, TestInstance } from 'test-renderer';

import { LEVELS } from '../../game';
import type { Level } from '../../game';
import { defaultProgress } from '../../play/progress';
import type { Progress } from '../../play/progress';
import { textOf } from '../__testutils__/glyphs';
import { FieldList, tileLabel } from '../FieldList';

// The real SafeAreaProvider renders nothing until it has native window metrics;
// the mock reports zero insets.
jest.mock('react-native-safe-area-context', () =>
  jest.requireActual('react-native-safe-area-context/jest/mock').default,
);

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;

const isHost = (n: TestInstance) => typeof n.type === 'string';

const query = (id: string): TestInstance[] => root.container.queryAll((n) => n.props.testID === id);

/** The host node with testID `id`. */
function hostByTestID(id: string): TestInstance {
  const host = query(id).find(isHost);
  if (!host) throw new Error(`no host element with testID ${id}`);
  return host;
}

function isInside(node: TestInstance, ancestor: TestInstance): boolean {
  for (let p: TestInstance | null = node.parent; p; p = p.parent) {
    if (p === ancestor) return true;
  }
  return false;
}

/** Host children of a node, looking through composite wrappers. */
function hostChildren(node: TestInstance): TestInstance[] {
  const out: TestInstance[] = [];
  for (const c of node.children) {
    if (typeof c === 'string') continue;
    if (isHost(c)) out.push(c);
    else out.push(...hostChildren(c));
  }
  return out;
}

/** Host testIDs under `node` in document order. */
function testIDsInOrder(node: TestInstance): string[] {
  const out: string[] = [];
  const walk = (n: TestInstance) => {
    for (const c of hostChildren(n)) {
      if (typeof c.props.testID === 'string') out.push(c.props.testID);
      walk(c);
    }
  };
  walk(node);
  return out;
}

/** The host row (flexDirection row) holding tile `n`. */
function rowOf(n: number): TestInstance {
  let node: TestInstance | null = hostByTestID(`field-tile-${n}`).parent;
  while (node && !(isHost(node) && StyleSheet.flatten(node.props.style)?.flexDirection === 'row')) {
    node = node.parent;
  }
  if (!node) throw new Error(`no row for tile ${n}`);
  return node;
}

/** What a row holds: tile numbers, and 'gap' for each padding cell. */
function rowContents(n: number): (number | 'gap')[] {
  return hostChildren(rowOf(n)).map((c) => {
    const id = c.props.testID;
    if (typeof id === 'string' && id.startsWith('field-tile-')) return Number(id.slice('field-tile-'.length));
    return 'gap';
  });
}

/**
 * FieldList's children exactly as passed to the ScrollView. test-renderer
 * exposes host nodes only. The RN ScrollView mock renders
 * <RCTScrollView {...props}>{refreshControl}<View>{children}</View></RCTScrollView>,
 * so the host carries the ScrollView's props, and the inner View element
 * carries the children as elements, not flattened host nodes, so a Fragment per
 * group would show up here.
 */
function scrollChildren(): ReturnType<typeof Children.toArray> {
  const scroll = hostByTestID('field-list-scroll');
  const inner = Children.toArray(scroll.props.children as ReactNode).find(isValidElement) as
    | { props: { children: ReactNode } }
    | undefined;
  if (!inner) throw new Error('no content element in the scroll view');
  return Children.toArray(inner.props.children);
}

function render(progress: Progress, levels: readonly Level[] = LEVELS) {
  act(() => {
    root = createRoot();
    root.render(
      <FieldList levels={levels} progress={progress} onOpenField={() => {}} onBack={() => {}} />,
    );
  });
}

/** The whole text of every view, with drawn stars as `★` and `☆` (`textOf`). */
const visibleTexts = (): string[] => root.container.queryAll(() => true).map(textOf);

afterEach(() => {
  act(() => root.unmount());
});

const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, k) => from + k);

/**
 * Every shipped level has a world (World 5 closed the list), so the world-less "More fields" group is covered with
 * the shipped levels plus two synthetic levels without a world (real boards, unique ids), as tiles 101-102.
 */
const WITH_MORE: Level[] = [
  ...LEVELS,
  ...[0, 1].map((i): Level => {
    const { world: _w, ...board } = LEVELS[i];
    return { ...board, id: `syn-more-${i + 1}` };
  }),
];

describe('FieldList world groups', () => {
  it('renders a header per world with role header and its label (AC4)', () => {
    render(defaultProgress());
    const scroll = hostByTestID('field-list-scroll');
    const expected: [string, string][] = [
      ['world-header-1', 'World 1, Rocks, 0 of 60 stars'],
      ['world-header-2', 'World 2, Tall grass, 0 of 60 stars'],
      ['world-header-3', 'World 3, Mud, 0 of 60 stars'],
      ['world-header-4', 'World 4, Flowerbeds, 0 of 60 stars'],
      ['world-header-5', 'World 5, Two sheep, 0 of 60 stars'],
    ];
    for (const [id, label] of expected) {
      const header = hostByTestID(id);
      expect(isInside(header, scroll)).toBe(true);
      expect(header.props.accessibilityRole).toBe('header');
      expect(header.props.accessible).toBe(true);
      expect(header.props.accessibilityLabel).toBe(label);
    }
    const texts = visibleTexts();
    expect(texts).toEqual(
      expect.arrayContaining([
        'World 1 · Rocks',
        'World 2 · Tall grass',
        'World 3 · Mud',
        'World 4 · Flowerbeds',
        'World 5 · Two sheep',
      ]),
    );
    expect(texts).toEqual(expect.arrayContaining(['★ 0 / 60']));
    // Every shipped level has a world: no "More fields" group.
    expect(query('world-header-more')).toEqual([]);
    expect(texts).not.toContain('More fields');
  });

  it('renders a "More fields" header for levels with no world, after the worlds (AC4, synthetic tail)', () => {
    render(defaultProgress(), WITH_MORE);
    const header = hostByTestID('world-header-more');
    expect(isInside(header, hostByTestID('field-list-scroll'))).toBe(true);
    expect(header.props.accessibilityRole).toBe('header');
    expect(header.props.accessible).toBe(true);
    expect(header.props.accessibilityLabel).toBe('More fields, 0 of 6 stars');
    expect(hostByTestID('world-header-5').props.accessibilityLabel).toBe('World 5, Two sheep, 0 of 60 stars');
    expect(visibleTexts()).toEqual(expect.arrayContaining(['More fields', '★ 0 / 6']));
  });

  it('puts every tile under its own header, in play order (AC5)', () => {
    render(defaultProgress());
    const ids = testIDsInOrder(hostByTestID('field-list-scroll')).filter(
      (id) => id.startsWith('world-header-') || id.startsWith('field-tile-'),
    );
    const tiles = (from: number, to: number) => range(from, to).map((n) => `field-tile-${n}`);
    expect(ids).toEqual([
      'world-header-1',
      ...tiles(1, 20),
      'world-header-2',
      ...tiles(21, 40),
      'world-header-3',
      ...tiles(41, 60),
      'world-header-4',
      ...tiles(61, 80),
      'world-header-5',
      ...tiles(81, 100),
    ]);
    // Tiles keep their testIDs and labels.
    expect(hostByTestID('field-tile-1').props.accessibilityLabel).toBe(tileLabel(1, undefined, true));
    expect(hostByTestID('field-tile-2').props.accessibilityLabel).toBe('Field 2, locked');
    expect(hostByTestID('field-tile-100').props.accessibilityLabel).toBe('Field 100, locked');
  });

  it('puts world-less tiles under "More fields" after the last world (AC5, synthetic tail)', () => {
    render(defaultProgress(), WITH_MORE);
    const ids = testIDsInOrder(hostByTestID('field-list-scroll')).filter(
      (id) => id.startsWith('world-header-') || id.startsWith('field-tile-'),
    );
    expect(ids.slice(ids.indexOf('world-header-5'))).toEqual([
      'world-header-5',
      ...range(81, 100).map((n) => `field-tile-${n}`),
      'world-header-more',
      'field-tile-101',
      'field-tile-102',
    ]);
    expect(rowContents(101)).toEqual([101, 102, 'gap', 'gap']);
  });

  it('never mixes two groups in a row (AC5, synthetic 18 / 15 / 3 levels)', () => {
    // Real boards with unique ids; only the world layout is synthetic.
    const levels: Level[] = Array.from({ length: 36 }, (_, i) => {
      const { world: _w, ...board } = LEVELS[i];
      return { ...board, id: `syn-${i + 1}`, ...(i < 18 ? { world: 1 } : i < 33 ? { world: 2 } : {}) };
    });
    render(defaultProgress(), levels);
    expect(rowContents(18)).toEqual([17, 18, 'gap', 'gap']);
    expect(rowContents(19)).toEqual([19, 20, 21, 22]);
    // World 2 is tiles 19..33 (15): rows 19-22, 23-26, 27-30, then 31-33 and a gap.
    expect(rowContents(33)).toEqual([31, 32, 33, 'gap']);
    expect(rowContents(34)).toEqual([34, 35, 36, 'gap']);
    const ids = testIDsInOrder(hostByTestID('field-list-scroll')).filter(
      (id) => id.startsWith('world-header-') || id.startsWith('field-tile-'),
    );
    expect(ids.indexOf('world-header-1')).toBe(ids.indexOf('field-tile-1') - 1);
    expect(ids.indexOf('world-header-2')).toBe(ids.indexOf('field-tile-19') - 1);
    expect(ids.indexOf('world-header-more')).toBe(ids.indexOf('field-tile-34') - 1);
    expect(hostByTestID('world-header-1').props.accessibilityLabel).toBe('World 1, Rocks, 0 of 54 stars');
    expect(hostByTestID('world-header-2').props.accessibilityLabel).toBe('World 2, Tall grass, 0 of 45 stars');
    expect(hostByTestID('world-header-more').props.accessibilityLabel).toBe('More fields, 0 of 9 stars');
  });

  it('sums the saved stars per group (AC6)', () => {
    const p = defaultProgress();
    p.fields[LEVELS[0].id] = { stars: 3, badge: true, bestMoves: LEVELS[0].par };
    p.fields[LEVELS[1].id] = { stars: 2, badge: false, bestMoves: 99 };
    p.fields[LEVELS[20].id] = { stars: 1, badge: false, bestMoves: 99 };
    p.fields[LEVELS[42].id] = { stars: 3, badge: true, bestMoves: LEVELS[42].par };
    p.fields[LEVELS[62].id] = { stars: 2, badge: false, bestMoves: 99 };
    p.fields[LEVELS[81].id] = { stars: 1, badge: false, bestMoves: 99 };
    p.fields[LEVELS[99].id] = { stars: 3, badge: true, bestMoves: LEVELS[99].par };
    p.fields['ghost-id'] = { stars: 3, badge: true, bestMoves: 1 };
    render(p);
    expect(hostByTestID('world-header-1').props.accessibilityLabel).toBe('World 1, Rocks, 5 of 60 stars');
    expect(hostByTestID('world-header-2').props.accessibilityLabel).toBe('World 2, Tall grass, 1 of 60 stars');
    expect(hostByTestID('world-header-3').props.accessibilityLabel).toBe('World 3, Mud, 3 of 60 stars');
    expect(hostByTestID('world-header-4').props.accessibilityLabel).toBe('World 4, Flowerbeds, 2 of 60 stars');
    expect(hostByTestID('world-header-5').props.accessibilityLabel).toBe('World 5, Two sheep, 4 of 60 stars');
    expect(visibleTexts()).toEqual(
      expect.arrayContaining(['★ 5 / 60', '★ 1 / 60', '★ 3 / 60', '★ 2 / 60', '★ 4 / 60']),
    );
  });

  it('sums the saved stars of the "More fields" group (AC6, synthetic tail)', () => {
    const p = defaultProgress();
    p.fields[WITH_MORE[81].id] = { stars: 1, badge: false, bestMoves: 99 };
    p.fields[WITH_MORE[101].id] = { stars: 2, badge: false, bestMoves: 99 };
    render(p, WITH_MORE);
    expect(hostByTestID('world-header-5').props.accessibilityLabel).toBe('World 5, Two sheep, 1 of 60 stars');
    expect(hostByTestID('world-header-more').props.accessibilityLabel).toBe('More fields, 2 of 6 stars');
    expect(visibleTexts()).toEqual(expect.arrayContaining(['★ 1 / 60', '★ 2 / 6']));
  });

  it('pins exactly the header children of the scroll view (AC7)', () => {
    render(defaultProgress());
    const scroll = hostByTestID('field-list-scroll');
    expect(scroll.props.stickyHeaderIndices).toEqual([0, 6, 12, 18, 24]);
    const children = scrollChildren();
    const childID = (k: number): unknown => {
      const c = children[k];
      return isValidElement<{ testID?: string }>(c) ? c.props.testID : undefined;
    };
    expect(childID(0)).toBe('world-header-1');
    expect(childID(6)).toBe('world-header-2');
    expect(childID(12)).toBe('world-header-3');
    expect(childID(18)).toBe('world-header-4');
    expect(childID(24)).toBe('world-header-5');
    // Header + 5 rows for each of worlds 1-5: 30 direct children, none of them a
    // Fragment, and no other one is a header.
    expect(children).toHaveLength(30);
    children.forEach((_, k) => {
      if (![0, 6, 12, 18, 24].includes(k)) expect(String(childID(k) ?? '')).not.toMatch(/^world-header-/);
    });
  });

  it('pins the "More fields" header too (AC7, synthetic tail)', () => {
    render(defaultProgress(), WITH_MORE);
    expect(hostByTestID('field-list-scroll').props.stickyHeaderIndices).toEqual([0, 6, 12, 18, 24, 30]);
    const children = scrollChildren();
    const childID = (k: number): unknown => {
      const c = children[k];
      return isValidElement<{ testID?: string }>(c) ? c.props.testID : undefined;
    };
    expect(childID(30)).toBe('world-header-more');
    // Worlds 1-5 (30 children), then header + 1 row (2 fields).
    expect(children).toHaveLength(32);
    children.forEach((_, k) => {
      if (![0, 6, 12, 18, 24, 30].includes(k)) expect(String(childID(k) ?? '')).not.toMatch(/^world-header-/);
    });
  });

  it('keeps each header on one row inside the real sticky wrapper (title left, stars right)', () => {
    // On device, ScrollView wraps each sticky child in ScrollViewStickyHeader,
    // which moves the child's `style` onto its own Animated.View and gives the
    // child only `flex: 1`. The jest ScrollView mock does not wrap, so this
    // renders each header element FieldList passes to the ScrollView inside the
    // real wrapper, then checks the title and stars share a row container.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const StickyHeader = (require('react-native/Libraries/Components/ScrollView/ScrollViewStickyHeader') as {
      default: ComponentType<Record<string, unknown>>;
    }).default;
    // Shipped levels plus the synthetic world-less tail, so all six header kinds are checked.
    render(defaultProgress(), WITH_MORE);
    const headers = scrollChildren().filter(
      (c): c is ReactElement<{ testID?: string }> =>
        isValidElement<{ testID?: string }>(c) && String(c.props.testID ?? '').startsWith('world-header-'),
    );
    expect(headers).toHaveLength(6);
    act(() => root.unmount());
    const scrollValue = new Animated.Value(0);
    act(() => {
      root = createRoot();
      root.render(
        <>
          {headers.map((h) => (
            <StickyHeader
              key={h.key}
              nextHeaderLayoutY={null}
              onLayout={() => {}}
              scrollAnimatedValue={scrollValue}
              inverted={false}
              scrollViewHeight={null}
            >
              {h}
            </StickyHeader>
          ))}
        </>,
      );
    });
    for (const [id, title, stars] of [
      ['world-header-1', 'World 1 · Rocks', '★ 0 / 60'],
      ['world-header-2', 'World 2 · Tall grass', '★ 0 / 60'],
      ['world-header-3', 'World 3 · Mud', '★ 0 / 60'],
      ['world-header-4', 'World 4 · Flowerbeds', '★ 0 / 60'],
      ['world-header-5', 'World 5 · Two sheep', '★ 0 / 60'],
      ['world-header-more', 'More fields', '★ 0 / 6'],
    ]) {
      const header = hostByTestID(id);
      // The wrapper took the header's style; the header itself keeps its role and label.
      expect(header.props.accessibilityRole).toBe('header');
      expect(StyleSheet.flatten(header.props.style)).toEqual({ flex: 1 });
      // The star is a picture, so the stars text is a view: the outermost with exactly this text.
      const texts = header.queryAll(() => true);
      const titleText = texts.find((n) => textOf(n) === title);
      const starsText = texts.find((n) => textOf(n) === stars);
      if (!titleText || !starsText) throw new Error(`missing header texts in ${id}`);
      const titleRow = titleText.parent;
      expect(titleRow).toBe(starsText.parent);
      expect(titleRow && isHost(titleRow)).toBe(true);
      const rowStyle = StyleSheet.flatten(titleRow?.props.style);
      expect(rowStyle).toEqual(
        expect.objectContaining({ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }),
      );
      expect(hostChildren(titleRow as TestInstance)).toEqual([titleText, starsText]);
    }
  });
});

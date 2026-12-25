/// <reference types="jest" />
/**
 * The field list scrolls (100 fields in five world groups, overflow an iPhone
 * SE): the groups are inside a ScrollView under the fixed header, every tile
 * renders, the bar under the list has the bottom safe area, and on open
 * the list scrolls once so the header of the last open field's world is at the
 * top (issue #18), falling back to just showing that field's row when the world
 * is taller than the viewport, and never past the end of the content.
 *
 * What this models: FieldList alone with the RN jest ScrollView mock (its
 * `scrollTo` is a jest.fn on the prototype) and layout events sent by hand.
 * What it cannot model: real layout, a real scroll or RN's sticky-header
 * wrapper (the mock does not wrap children, so a header gets its onLayout
 * directly). Maestro covers those (`field-list.yaml`, `field-list-worlds.yaml`).
 */
import { Profiler, act } from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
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
  it('has 100 fields, all rendered inside the scroll view, with the header outside it', () => {
    expect(LEVELS.length).toBe(100);
    render(defaultProgress());
    const scroll = scrollHost();
    // A native scroll view (the RN mock renders RCTScrollView), not a plain View.
    expect(scroll.type).toBe('RCTScrollView');
    for (let n = 1; n <= LEVELS.length; n++) {
      expect(isInside(byTestID(`field-tile-${n}`), scroll)).toBe(true);
    }
    expect(query(`field-tile-${LEVELS.length + 1}`)).toHaveLength(0);
    expect(byTestID('field-tile-100').props.accessibilityLabel).toBe('Field 100, locked');
    // The header stays fixed: Back and the coins are not in the scroll view.
    expect(isInside(byTestID('field-list-back'), scroll)).toBe(false);
    expect(isInside(byTestID('coin-balance'), scroll)).toBe(false);
  });

  it('pads the scroll content by 16 whatever the bottom safe area, which is not on the root either', () => {
    act(() => {
      root = createRoot();
      root.render(
        <SafeAreaInsetsContext.Provider value={{ top: 62, right: 0, bottom: 34, left: 0 }}>
          <FieldList levels={LEVELS} progress={defaultProgress()} onOpenField={() => {}} onBack={() => {}} />
        </SafeAreaInsetsContext.Provider>,
      );
    });
    const content = StyleSheet.flatten(scrollHost().props.contentContainerStyle);
    expect(content.paddingBottom).toBe(16);
    const rootStyle = StyleSheet.flatten(byTestID('field-list').props.style);
    expect(rootStyle.paddingBottom).toBeUndefined();
  });

  // Rewritten for issue #18 (approved spec, AC9-AC11): the open-time target is
  // the world header, no longer the row bottom, so the expected offsets change.
  // The old guarantees are kept: no call until every input has arrived (now
  // checked after each event, in every order), exactly one call with an exact
  // offset, no second call on a later layout, no call when already in place,
  // and only the target row (and now the target header) reports layout. The old
  // row rule lives on in the AC10 test.

  /** Layout events by name. Rows of 100 pt with 12 pt gaps, headers of 44 pt. */
  type Ev = 'viewport' | 'content' | 'header' | 'row';
  interface Scene {
    viewport: number;
    content: number;
    header: { id: string; y: number };
    row: { tile: number; y: number; height: number };
  }

  function send(ev: Ev, scene: Scene) {
    act(() => {
      if (ev === 'viewport') scrollHost().props.onLayout(layoutEvent(0, scene.viewport));
      else if (ev === 'content') scrollHost().props.onContentSizeChange(358, scene.content);
      else if (ev === 'header') byTestID(scene.header.id).props.onLayout(layoutEvent(scene.header.y, 44));
      else rowOf(scene.row.tile).props.onLayout(layoutEvent(scene.row.y, scene.row.height));
    });
  }

  /** Sends the four events in `order`, checking scrollTo is not called before the last one. */
  function sendLayouts(order: readonly Ev[], scene: Scene) {
    order.forEach((ev, k) => {
      send(ev, scene);
      if (k < order.length - 1) expect(scrollTo).not.toHaveBeenCalled();
    });
  }

  function permutations<T>(xs: readonly T[]): T[][] {
    if (xs.length <= 1) return [xs.slice()];
    return xs.flatMap((x, i) =>
      permutations([...xs.slice(0, i), ...xs.slice(i + 1)]).map((rest) => [x, ...rest]),
    );
  }
  const ORDERS = permutations<Ev>(['viewport', 'content', 'header', 'row']);

  // Fields 1..20 cleared: field 21 (World 2's first) is the last open one.
  // Viewport 500, content 1700, World 2's header at 600, field 21's row 656..756.
  const world2: Scene = {
    viewport: 500,
    content: 1700,
    header: { id: 'world-header-2', y: 600 },
    row: { tile: 21, y: 656, height: 100 },
  };

  it('tries all 24 orders of the four layout events', () => {
    expect(ORDERS).toHaveLength(24);
    expect(new Set(ORDERS.map((o) => o.join())).size).toBe(24);
  });

  it.each(ORDERS.map((o) => [o.join(' > '), o] as const))(
    "on open scrolls once to the header of the last open field's world (AC9), order %s",
    (_name, order) => {
      render(cleared(20));
      expect(byTestID('field-tile-21').props.accessibilityLabel).toBe('Field 21, not cleared');
      expect(typeof byTestID('world-header-2').props.onLayout).toBe('function');
      expect(typeof rowOf(21).props.onLayout).toBe('function');
      // Not called until all four have arrived (checked after each of the first three).
      sendLayouts(order, world2);
      expect(scrollTo).toHaveBeenCalledTimes(1);
      // The header at the top, not just the row in view (the row rule would give 272).
      expect(scrollTo).toHaveBeenCalledWith({ y: 600, animated: false });
      // Only once per open: later layouts do not scroll again.
      act(() => scrollHost().props.onLayout(layoutEvent(0, 400)));
      act(() => scrollHost().props.onContentSizeChange(358, 1800));
      expect(scrollTo).toHaveBeenCalledTimes(1);
    },
  );

  it('targets the world, not the row: with field 25 open it still lands on the World 2 header', () => {
    // The old scenario: fields 1..24 cleared, field 25 in World 2's second row (768..868).
    render(cleared(24));
    expect(byTestID('field-tile-25').props.accessibilityLabel).toBe('Field 25, not cleared');
    expect(rowOf(21).props.onLayout).toBeUndefined();
    sendLayouts(['row', 'viewport', 'header', 'content'], {
      ...world2,
      row: { tile: 25, y: 768, height: 100 },
    });
    expect(scrollTo).toHaveBeenCalledTimes(1);
    expect(scrollTo).toHaveBeenCalledWith({ y: 600, animated: false });
  });

  it('when the world is taller than the viewport, scrolls just far enough to show the row (AC10)', () => {
    render(cleared(20));
    sendLayouts(['viewport', 'content', 'header', 'row'], {
      viewport: 500,
      content: 3000,
      header: { id: 'world-header-2', y: 600 },
      row: { tile: 21, y: 1200, height: 100 },
    });
    expect(scrollTo).toHaveBeenCalledTimes(1);
    // Row bottom 1300 + bottom padding 16 - viewport 500.
    expect(scrollTo).toHaveBeenCalledWith({ y: 816, animated: false });
  });

  it.each([
    ['content last', ['header', 'row', 'viewport', 'content']],
    ['content first', ['content', 'viewport', 'row', 'header']],
  ] as const)('never scrolls past the end of the content (AC11), %s', (_name, order) => {
    // Fields 1..80 cleared: field 81 (field-06, first of World 5) is the last open one.
    render(cleared(80));
    expect(byTestID('field-tile-81').props.accessibilityLabel).toBe('Field 81, not cleared');
    sendLayouts(order, {
      viewport: 500,
      content: 1700,
      header: { id: 'world-header-5', y: 1400 },
      row: { tile: 81, y: 1456, height: 100 },
    });
    expect(scrollTo).toHaveBeenCalledTimes(1);
    // Clamped to content 1700 - viewport 500, not the header's 1400.
    expect(scrollTo).toHaveBeenCalledWith({ y: 1200, animated: false });
  });

  it.each([
    ['viewport first', ['viewport', 'content', 'header', 'row']],
    ['row first', ['row', 'header', 'content', 'viewport']],
  ] as const)('with default progress never scrolls (AC11), %s', (_name, order) => {
    render(defaultProgress());
    sendLayouts(order, {
      viewport: 500,
      content: 1700,
      header: { id: 'world-header-1', y: 0 },
      row: { tile: 1, y: 56, height: 100 },
    });
    expect(scrollTo).not.toHaveBeenCalled();
    // Only the target row and the target header report layout.
    expect(rowOf(5).props.onLayout).toBeUndefined();
    expect(byTestID('world-header-2').props.onLayout).toBeUndefined();
  });

  // On device the open-time scrollTo runs before RN's sticky headers have
  // attached their measured interpolations, so without this the header that
  // should be pinned (World 2's at the end of the list) is missing until the
  // player scrolls. FieldList sets the sticky headers' scroll value
  // (RN-internal, reached through getScrollResponder) to the same offset after
  // each of the next two commits; the second one comes after the headers'
  // attach commit. The mock cannot show the pin itself; the Maestro
  // two-sheep.yaml screenshot does.
  describe('sticky header sync after the open-time scroll', () => {
    let setValue: jest.Mock;
    let responder: jest.SpyInstance;

    beforeEach(() => {
      setValue = jest.fn();
      responder = jest
        .spyOn(ScrollView.prototype as unknown as { getScrollResponder: () => unknown }, 'getScrollResponder')
        .mockReturnValue({ _scrollAnimatedValue: { setValue } });
    });

    afterEach(() => {
      responder.mockRestore();
    });

    it.each([
      ['content last', ['header', 'row', 'viewport', 'content']],
      ['header last', ['content', 'viewport', 'row', 'header']],
    ] as const)('sets the sticky headers to the clamped offset after scrollTo, in two commits, %s', (_name, order) => {
      // Count FieldList commits, and note the count at each sync.
      let commits = 0;
      const commitAtSync: number[] = [];
      setValue.mockImplementation(() => commitAtSync.push(commits));
      act(() => {
        root = createRoot();
        root.render(
          <Profiler id="list" onRender={() => (commits += 1)}>
            <FieldList levels={LEVELS} progress={cleared(80)} onOpenField={() => {}} onBack={() => {}} />
          </Profiler>,
        );
      });
      sendLayouts(order, {
        viewport: 500,
        content: 1700,
        header: { id: 'world-header-5', y: 1400 },
        row: { tile: 81, y: 1456, height: 100 },
      });
      expect(scrollTo).toHaveBeenCalledWith({ y: 1200, animated: false });
      // Once after the scroll's commit and once after the next one.
      expect(setValue.mock.calls).toEqual([[1200], [1200]]);
      expect(setValue.mock.invocationCallOrder[0]).toBeGreaterThan(scrollTo.mock.invocationCallOrder[0]);
      // The second sync runs after a later commit than the first.
      expect(commitAtSync[1]).toBeGreaterThan(commitAtSync[0]);
      // Later layouts neither scroll nor sync again.
      act(() => scrollHost().props.onLayout(layoutEvent(0, 400)));
      act(() => scrollHost().props.onContentSizeChange(358, 1800));
      expect(scrollTo).toHaveBeenCalledTimes(1);
      expect(setValue).toHaveBeenCalledTimes(2);
    });

    it('does not touch the sticky headers when it does not scroll', () => {
      render(defaultProgress());
      sendLayouts(['viewport', 'content', 'header', 'row'], {
        viewport: 500,
        content: 1700,
        header: { id: 'world-header-1', y: 0 },
        row: { tile: 1, y: 56, height: 100 },
      });
      expect(scrollTo).not.toHaveBeenCalled();
      expect(setValue).not.toHaveBeenCalled();
    });

    it('still scrolls when the RN internal is missing', () => {
      responder.mockReturnValue({});
      render(cleared(20));
      sendLayouts(['viewport', 'content', 'header', 'row'], world2);
      expect(scrollTo).toHaveBeenCalledTimes(1);
      expect(scrollTo).toHaveBeenCalledWith({ y: 600, animated: false });
    });

    // Issue #24 (AC1): if the player starts dragging between the two syncs,
    // their scroll already drives the headers natively; a second setValue with
    // the open-time offset would move them back until the next scroll event.
    it('skips the second sync when the player starts dragging after the first', () => {
      // The drag begins right after the first sync, before the next commit.
      setValue.mockImplementationOnce(() => scrollHost().props.onScrollBeginDrag({ nativeEvent: {} }));
      render(cleared(80));
      sendLayouts(['header', 'row', 'viewport', 'content'], {
        viewport: 500,
        content: 1700,
        header: { id: 'world-header-5', y: 1400 },
        row: { tile: 81, y: 1456, height: 100 },
      });
      expect(scrollTo).toHaveBeenCalledTimes(1);
      expect(scrollTo).toHaveBeenCalledWith({ y: 1200, animated: false });
      expect(setValue.mock.calls).toEqual([[1200]]);
      // Later layouts add nothing.
      act(() => scrollHost().props.onLayout(layoutEvent(0, 400)));
      act(() => scrollHost().props.onContentSizeChange(358, 1800));
      expect(scrollTo).toHaveBeenCalledTimes(1);
      expect(setValue).toHaveBeenCalledTimes(1);
    });
  });

  // Icon and splash (AC9): App takes the splash away on this signal.
  describe('onReady', () => {
    let onReady: jest.Mock;
    let setValue: jest.Mock;
    let responder: jest.SpyInstance;

    const list = (progress: Progress, ready: () => void) => (
      <FieldList levels={LEVELS} progress={progress} onOpenField={() => {}} onBack={() => {}} onReady={ready} />
    );
    function open(progress: Progress) {
      act(() => {
        root = createRoot();
        root.render(list(progress, onReady));
      });
    }

    beforeEach(() => {
      onReady = jest.fn();
      setValue = jest.fn();
      responder = jest
        .spyOn(ScrollView.prototype as unknown as { getScrollResponder: () => unknown }, 'getScrollResponder')
        .mockReturnValue({ _scrollAnimatedValue: { setValue } });
    });
    afterEach(() => responder.mockRestore());

    it.each(ORDERS.map((o) => [o.join(' > '), o] as const))(
      'comes once, after the scroll and the second sync, order %s',
      (_name, order) => {
        open(cleared(20));
        order.forEach((ev) => {
          expect(onReady).not.toHaveBeenCalled();
          send(ev, world2);
        });
        expect(scrollTo).toHaveBeenCalledTimes(1);
        expect(setValue).toHaveBeenCalledTimes(2);
        expect(onReady).toHaveBeenCalledTimes(1);
        const [ready] = onReady.mock.invocationCallOrder;
        expect(ready).toBeGreaterThan(scrollTo.mock.invocationCallOrder[0]);
        expect(ready).toBeGreaterThan(setValue.mock.invocationCallOrder[1]);
        // Later layouts, and another handler, add nothing: no signal and no sync.
        act(() => scrollHost().props.onLayout(layoutEvent(0, 400)));
        const other = jest.fn();
        act(() => root.render(list(cleared(20), other)));
        expect(onReady).toHaveBeenCalledTimes(1);
        expect(other).not.toHaveBeenCalled();
        expect(setValue).toHaveBeenCalledTimes(2);
      },
    );

    it('comes once, straight after the last measurement, with nothing to scroll', () => {
      open(defaultProgress());
      const scene: Scene = {
        viewport: 500,
        content: 1700,
        header: { id: 'world-header-1', y: 0 },
        row: { tile: 1, y: 56, height: 100 },
      };
      for (const ev of ['viewport', 'content', 'header', 'row'] as const) {
        expect(onReady).not.toHaveBeenCalled();
        send(ev, scene);
      }
      expect(onReady).toHaveBeenCalledTimes(1);
      act(() => scrollHost().props.onLayout(layoutEvent(0, 400)));
      expect(onReady).toHaveBeenCalledTimes(1);
      expect(scrollTo).not.toHaveBeenCalled();
    });

    it('comes too when the player drags before the second sync', () => {
      setValue.mockImplementationOnce(() => scrollHost().props.onScrollBeginDrag({ nativeEvent: {} }));
      open(cleared(20));
      sendLayouts(['viewport', 'content', 'header', 'row'], world2);
      expect(setValue).toHaveBeenCalledTimes(1);
      expect(onReady).toHaveBeenCalledTimes(1);
    });
  });

  // Issue #24 (AC3): getScrollResponder is itself guarded. Outside the
  // describe above, so its getScrollResponder spy is not in place. Jest 30's
  // replaceProperty refuses function properties, so the method is swapped by
  // hand and put back in finally.
  it('still scrolls, without throwing, when the ScrollView has no getScrollResponder', () => {
    const proto = ScrollView.prototype as unknown as { getScrollResponder?: unknown };
    const original = proto.getScrollResponder;
    proto.getScrollResponder = undefined;
    try {
      render(cleared(20));
      sendLayouts(['viewport', 'content', 'header', 'row'], world2);
      expect(scrollTo).toHaveBeenCalledTimes(1);
      expect(scrollTo).toHaveBeenCalledWith({ y: 600, animated: false });
    } finally {
      proto.getScrollResponder = original;
    }
  });
});

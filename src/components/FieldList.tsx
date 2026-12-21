import { useEffect, useRef, useState } from 'react';
import type { ReactElement } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { LayoutChangeEvent, ScrollViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Level } from '../game';
import { isUnlocked } from '../play/progress';
import type { FieldBest, Progress } from '../play/progress';
import {
  groupByWorld,
  groupStars,
  worldHeaderLabel,
  worldHeaderTestID,
  worldStarsText,
  worldTitle,
} from '../play/worlds';
import { palette } from '../theme/palette';
import { starGlyphs } from './ClearedCard';

interface Props {
  levels: readonly Level[];
  progress: Progress;
  /** Opens field `index` (0-based) with a fresh session. Only called for open fields. */
  onOpenField: (index: number) => void;
  /** Closes the list, back to the field underneath. */
  onBack: () => void;
  /** Opens the Shop over the list (the coin pill, `shop-button`). App always passes it. */
  onOpenShop?: () => void;
  /** True while the Shop covers the list: the list is then hidden from accessibility. */
  covered?: boolean;
}

const PER_ROW = 4;

/** The tile's accessibility label (AC10). */
export function tileLabel(n: number, best: FieldBest | undefined, unlocked: boolean): string {
  if (best) {
    return `Field ${n}, ${best.stars} of 3 stars${best.badge ? ", shepherd's best" : ''}`;
  }
  return unlocked ? `Field ${n}, not cleared` : `Field ${n}, locked`;
}

/**
 * The field list (layout L2): one ScrollView of world groups in play order. Each
 * group starts with a world header (title, stars earned out of the group's
 * total) and then its tiles, four per row; a group's last row is padded with
 * gaps, so rows never mix two worlds. Levels with no `world` form a last group,
 * "More fields" (`groupByWorld`). Tiles show the field number and its best
 * stars, the shepherd's best pill, or a lock. Unlocks come from the saved
 * results (`isUnlocked`), never from stored flags.
 *
 * The top bar stays put; the groups scroll. The headers pin under the top bar
 * while their world is on screen (`stickyHeaderIndices`). That prop takes
 * indices of the scroll content's direct children, so the content is one flat
 * array `[header, row, row, ..., header, row, ...]` with no wrapper per group
 * (a wrapper View or Fragment would pin the whole group or break the indices).
 *
 * On open it scrolls once so the header of the last open field's world is at
 * the top, or, when that world is taller than the screen, just far enough to
 * show the last open field's row; never past the end of the content.
 *
 * App draws it as an opaque absolute-fill sibling over the field screen, not
 * inside the paddock's GestureDetector, so native hit-testing gives every touch
 * on the list to the list (its ScrollView included): a swipe here never reaches
 * the pan. The Shop is drawn the same way over the list, which stays mounted
 * under it (scroll position kept) and is hidden from accessibility (`covered`).
 *
 * The coin pill (AC1) is a plain container with two siblings: the `coin-balance`
 * text and, on top, an invisible full-size `shop-button`. Not nested: on iOS an
 * accessible view hides its children from the accessibility tree Maestro reads,
 * so `coin-balance` inside the button would vanish from the existing flows.
 */
export function FieldList({ levels, progress, onOpenField, onBack, onOpenShop, covered = false }: Props) {
  const insets = useSafeAreaInsets();
  const bottomPad = insets.bottom + 16;

  // The last open field: the list opens on its world.
  let lastOpen = 0;
  for (let i = levels.length - 1; i > 0; i--) {
    if (isUnlocked(progress, levels, i)) {
      lastOpen = i;
      break;
    }
  }

  // Scroll once, after the viewport, the content size, the target world's
  // header and the target row have all been laid out (their order is not
  // guaranteed). Target: the header at the top, unless the row would then fall
  // below the bottom edge; clamped in JS to the end of the content, because
  // iOS does not clamp a programmatic scrollTo past the end.
  const scrollRef = useRef<ScrollViewInstance>(null);
  // The open-time offset still to pass to the sticky headers, and how many
  // commits have run since the scroll (see the effect below).
  const [stickySync, setStickySync] = useState<{ y: number; commits: 0 | 1 } | null>(null);
  // Set when the player starts dragging the list. From then on their own
  // scroll events drive the sticky headers, so the open-time sync must not
  // move them back to the open-time offset. A ref: nothing needs to render.
  const dragged = useRef(false);
  const layout = useRef<{
    viewport: number | null;
    contentHeight: number | null;
    headerTop: number | null;
    rowBottom: number | null;
    done: boolean;
  }>({ viewport: null, contentHeight: null, headerTop: null, rowBottom: null, done: false });
  const maybeScroll = () => {
    const l = layout.current;
    if (
      l.done ||
      l.viewport === null ||
      l.contentHeight === null ||
      l.headerTop === null ||
      l.rowBottom === null
    ) {
      return;
    }
    l.done = true;
    const y = Math.min(
      Math.max(l.headerTop, l.rowBottom + bottomPad - l.viewport),
      l.contentHeight - l.viewport,
    );
    if (y > 0) {
      scrollRef.current?.scrollTo({ y, animated: false });
      setStickySync({ y, commits: 0 });
    }
  };
  // Then tell the sticky headers about that offset, after each of the next two
  // commits (see syncStickyHeaders): the first, in which the headers store
  // their layout and build their measured interpolation, and the second, in
  // which they attach it. The second sync is the one that has to come after
  // the attach. Neither runs once the player has started dragging: the drag's
  // own scroll events already set the headers, and a stale offset would move
  // them back until the next scroll event.
  useEffect(() => {
    if (stickySync === null) return;
    if (!dragged.current) syncStickyHeaders(scrollRef.current, stickySync.y);
    // One deliberate extra render, once per open: its commit is the one after
    // the headers' attach commit, so its effect can sync again.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (stickySync.commits === 0) setStickySync({ y: stickySync.y, commits: 1 });
  }, [stickySync]);
  const onViewportLayout = (e: LayoutChangeEvent) => {
    layout.current.viewport = e.nativeEvent.layout.height;
    maybeScroll();
  };
  const onContentSizeChange = (_w: number, h: number) => {
    layout.current.contentHeight = h;
    maybeScroll();
  };
  // With stickyHeaderIndices, RN wraps each header in ScrollViewStickyHeader and
  // calls the header's own onLayout with the wrapper's event (y in the scroll
  // content). So this must sit on the direct child, never on a nested View.
  const onTargetHeaderLayout = (e: LayoutChangeEvent) => {
    layout.current.headerTop = e.nativeEvent.layout.y;
    maybeScroll();
  };
  const onTargetRowLayout = (e: LayoutChangeEvent) => {
    const { y, height } = e.nativeEvent.layout;
    layout.current.rowBottom = y + height;
    maybeScroll();
  };

  const renderTile = (i: number) => {
    const level = levels[i];
    const n = i + 1;
    const best = Object.prototype.hasOwnProperty.call(progress.fields, level.id)
      ? progress.fields[level.id]
      : undefined;
    const unlocked = isUnlocked(progress, levels, i);
    return (
      <Pressable
        key={level.id}
        testID={`field-tile-${n}`}
        accessibilityRole="button"
        accessibilityLabel={tileLabel(n, best, unlocked)}
        accessibilityState={{ disabled: !unlocked }}
        disabled={!unlocked}
        onPress={() => onOpenField(i)}
        style={[styles.tile, !unlocked && styles.tileLocked]}
      >
        <Text style={[styles.number, !unlocked && styles.dim]}>{String(n)}</Text>
        {best ? (
          <Text style={styles.stars}>{starGlyphs(best.stars)}</Text>
        ) : (
          <Text style={styles.status}>{unlocked ? 'Play' : 'Locked'}</Text>
        )}
        {best?.badge ? <Text style={styles.badge}>Best!</Text> : null}
      </Pressable>
    );
  };

  // One flat list of direct scroll children: each group's header, then its
  // rows. headerIndices collects the headers' child indices for pinning.
  const children: ReactElement[] = [];
  const headerIndices: number[] = [];
  for (const group of groupByWorld(levels)) {
    const isTarget = group.indices.includes(lastOpen);
    const { stars, total } = groupStars(progress, levels, group);
    headerIndices.push(children.length);
    children.push(
      <View
        key={`header-${group.world ?? 'more'}`}
        testID={worldHeaderTestID(group.world)}
        accessible
        accessibilityRole="header"
        accessibilityLabel={worldHeaderLabel(group.world, stars, total)}
        style={styles.worldHeader}
        onLayout={isTarget ? onTargetHeaderLayout : undefined}
      >
        {/* The row layout lives on this inner View: RN's sticky-header wrapper
            moves the header's own style onto the wrapper and gives the header
            only `flex: 1`, so a row style on the header would be lost. */}
        <View style={styles.worldHeaderRow}>
          <Text style={styles.worldTitle} numberOfLines={1}>
            {worldTitle(group.world)}
          </Text>
          <Text style={styles.worldStars}>{worldStarsText(stars, total)}</Text>
        </View>
      </View>,
    );
    for (let k = 0; k < group.indices.length; k += PER_ROW) {
      const row = group.indices.slice(k, k + PER_ROW);
      children.push(
        <View
          key={`row-${row[0]}`}
          style={styles.row}
          onLayout={row.includes(lastOpen) ? onTargetRowLayout : undefined}
        >
          {row.map(renderTile)}
          {/* Keep the group's last row's tiles the same size as the others. */}
          {Array.from({ length: PER_ROW - row.length }, (_, g) => (
            <View key={`gap-${g}`} style={styles.tileGap} />
          ))}
        </View>,
      );
    }
  }

  return (
    <View
      testID="field-list"
      accessibilityViewIsModal
      accessibilityElementsHidden={covered}
      importantForAccessibility={covered ? 'no-hide-descendants' : 'auto'}
      style={[
        styles.root,
        { paddingTop: insets.top + 14 },
      ]}
    >
      <View style={styles.header}>
        <Pressable
          testID="field-list-back"
          accessibilityRole="button"
          accessibilityLabel="Back"
          onPress={onBack}
          hitSlop={8}
          style={styles.back}
        >
          <Text style={styles.backText}>‹ Back</Text>
        </Pressable>
        <Text style={styles.title} accessibilityRole="header">
          Fields
        </Text>
        <View style={styles.coinPill}>
          <Text
            testID="coin-balance"
            accessibilityLabel={`${progress.coins} coins`}
            style={styles.coins}
            numberOfLines={1}
          >
            {`${progress.coins} coins`}
          </Text>
          <Pressable
            testID="shop-button"
            accessibilityRole="button"
            accessibilityLabel={`Shop, ${progress.coins} coins`}
            onPress={onOpenShop}
            hitSlop={8}
            style={styles.shopButton}
          />
        </View>
      </View>

      <ScrollView
        ref={scrollRef}
        testID="field-list-scroll"
        style={styles.scroll}
        contentContainerStyle={[styles.grid, { paddingBottom: bottomPad }]}
        stickyHeaderIndices={headerIndices}
        onLayout={onViewportLayout}
        onContentSizeChange={onContentSizeChange}
        onScrollBeginDrag={() => {
          dragged.current = true;
        }}
      >
        {children}
      </ScrollView>
    </View>
  );
}

/**
 * Tells RN's sticky headers about the open-time scroll, so the right world
 * header is pinned at once rather than on the player's first scroll (RN
 * 0.88.1 ScrollView.js and ScrollViewStickyHeader.js; checked on the SE).
 *
 * The sticky headers move by an Animated value (`_scrollAnimatedValue`) that
 * the ScrollView's scroll events drive natively. The open-time scrollTo runs
 * in the layout pass that measures the headers, so its one scroll event
 * arrives before each header has built and attached its measured
 * interpolation. On iOS, attaching a node does not evaluate it, and the
 * scrollTo command and the animated ops travel on different queues, so no
 * timing of scrollTo fixes this. The headers keep translateY 0 until the next
 * scroll event: at the end of the list World 2's header is missing from the top.
 *
 * `setValue` with the same offset fixes it. Its JS value feeds the headers'
 * next render, and it is a flushed native op on the same queue as the
 * headers' attach ops, so once it is issued after their attach commit it
 * re-evaluates the new nodes (and RN's own listener then takes over, as after
 * a real scroll). Later scrolls drive the value natively as before. The value
 * is RN-internal, reached through `getScrollResponder()` (the ScrollView
 * component) and guarded, `getScrollResponder` itself included: if a future
 * RN renames or drops either, this does nothing and only the immediate pin is
 * lost. The caller skips the sync once the player has started dragging
 * (`onScrollBeginDrag`), so the second sync never undoes their scroll.
 */
function syncStickyHeaders(scroll: ScrollViewInstance | null, y: number): void {
  const responder = scroll?.getScrollResponder?.() as
    | { _scrollAnimatedValue?: { setValue?: (value: number) => void } }
    | null
    | undefined;
  responder?._scrollAnimatedValue?.setValue?.(y);
}

/** Prototype `.controls .btn` background, as in FieldScreen. */
const BUTTON_BG = '#1f4d41';

const styles = StyleSheet.create({
  root: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: palette.page,
    paddingHorizontal: 16,
    gap: 18,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  back: {
    minHeight: 44,
    minWidth: 72,
    justifyContent: 'center',
  },
  backText: {
    color: palette.butter,
    fontSize: 17,
    fontWeight: '700',
  },
  title: {
    color: palette.butter,
    fontSize: 28,
    fontWeight: '900',
  },
  // The coin pill: a button-like shape around the balance. Its full-size
  // invisible `shop-button` takes the taps (see the component comment).
  coinPill: {
    minWidth: 72,
    minHeight: 36,
    borderRadius: 999,
    paddingHorizontal: 12,
    justifyContent: 'center',
    backgroundColor: BUTTON_BG,
  },
  shopButton: {
    ...StyleSheet.absoluteFill,
    borderRadius: 999,
  },
  coins: {
    textAlign: 'center',
    color: palette.wool,
    fontSize: 15,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  scroll: {
    flex: 1,
  },
  grid: {
    gap: 12,
  },
  // The sticky child. With stickyHeaderIndices RN applies this style to the
  // sticky wrapper (ScrollViewStickyHeader), not to the header View itself.
  worldHeader: {
    minHeight: 44,
    // Opaque, so a pinned header hides the tiles scrolling under it.
    backgroundColor: palette.page,
  },
  worldHeaderRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  worldTitle: {
    flexShrink: 1,
    color: palette.butter,
    fontSize: 17,
    fontWeight: '800',
  },
  worldStars: {
    flexShrink: 0,
    color: palette.wool,
    fontSize: 15,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  row: {
    flexDirection: 'row',
    gap: 12,
  },
  tile: {
    flex: 1,
    aspectRatio: 1,
    borderRadius: 14,
    backgroundColor: BUTTON_BG,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  tileLocked: {
    opacity: 0.45,
  },
  tileGap: {
    flex: 1,
  },
  number: {
    color: palette.wool,
    fontSize: 24,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  dim: {
    color: palette.woolDim,
  },
  stars: {
    color: palette.butter,
    fontSize: 14,
    letterSpacing: 1,
  },
  status: {
    color: palette.woolDim,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  badge: {
    color: palette.ink,
    backgroundColor: palette.butter,
    borderRadius: 999,
    overflow: 'hidden',
    paddingHorizontal: 6,
    fontSize: 10,
    fontWeight: '800',
  },
});

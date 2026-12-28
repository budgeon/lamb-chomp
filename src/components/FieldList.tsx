import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ReactElement } from 'react';
import { Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import type { LayoutChangeEvent, ScrollViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Level } from '../game';
import { LIST, listMargin, tileWidth } from '../play/columns';
import { isUnlocked } from '../play/progress';
import type { FieldBest, Progress } from '../play/progress';
import { WORLD_TITLE_LIMIT } from '../play/textLayout';
import { PANEL_SAFE } from '../play/uiArt';
import {
  groupByWorld,
  groupStars,
  worldHeaderLabel,
  worldHeaderTestID,
  worldStarsText,
  worldTitle,
} from '../play/worlds';
import { palette, panelInk } from '../theme/palette';
import { starGlyphs } from './ClearedCard';
import { Rule } from './Drawing';
import { GlyphText } from './GlyphText';
import { InkButton } from './InkButton';
import { InkText, useTextScale } from './InkText';
import { PRESSED_STYLE, Panel } from './Panel';
import { TopBar } from './TopBar';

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
  /** Whether sound is on: what its switch under the list says. */
  soundOn?: boolean;
  /** Turns sound off or on. Keep it the same function, as `onToggleHaptics`. */
  onToggleSound?: () => void;
  /** Whether haptics are on: what their switch under the list says. */
  hapticsOn?: boolean;
  /** Turns haptics off or on. Keep it the same function, so the bar does not render for nothing. */
  onToggleHaptics?: () => void;
  /** Called once, when the list stands where it opens: scrolled, with its header pinned. */
  onReady?: () => void;
}

/** Heights and font sizes in a tile at the default text size; the heights follow the text size. */
const TILE = {
  /** A tile is square, but never lower than its content needs. */
  min: 76,
  /** Room above a cleared tile's number (as `PANEL_SAFE`), and above an open or locked one's. */
  above: { cleared: 8, other: 13 },
  /** In a tile higher than this (iPad) the content moves down, towards the middle. */
  roomy: 100,
  number: { cleared: 24, other: 30 },
  status: 16,
  pill: 17.5,
} as const;
/** Height of a world header at the default text size: at least a 44 pt row. */
const WORLD_HEADER = 44;
/** The middle of the line under a world's title, above the header's bottom edge. */
const RULE_ABOVE = 4;
/** Room under the last row. The bar below the list keeps clear of the home indicator. */
const BOTTOM_PAD = 16;
/** Room above and below the switches in the bar under the list. */
const BAR_PAD = 5;
/** Room between the two switches. They fit a 320 pt window at the largest text size; a third would not. */
const SWITCH_GAP = 12;
/** Font size on the switches: at the largest text size the tail of the "p" still clears its outline. */
const SWITCH_TEXT = 22;

/** The tile's accessibility label (AC10). */
export function tileLabel(n: number, best: FieldBest | undefined, unlocked: boolean): string {
  if (best) {
    return `Field ${n}, ${best.stars} of 3 stars${best.badge ? ", shepherd's best" : ''}`;
  }
  return unlocked ? `Field ${n}, not cleared` : `Field ${n}, locked`;
}

/** One field. Memoised: the list renders again on opening and under the Shop, the 100 tiles only when they change. */
const Tile = memo(function Tile({
  index,
  best,
  unlocked,
  onOpen,
}: {
  index: number;
  best: FieldBest | undefined;
  unlocked: boolean;
  onOpen: (index: number) => void;
}) {
  const { width } = useWindowDimensions();
  const k = useTextScale();
  const grown = Math.max(1, k);
  const height = Math.max(tileWidth(width), TILE.min * grown);
  const n = index + 1;
  const kind = best ? 'cleared' : 'other';
  const variant = best ? 'tile-cream' : unlocked ? 'tile-butter' : 'tile-locked';
  const color = panelInk(variant);
  const above = TILE.above[kind] * grown + Math.max(0, height - TILE.roomy * grown) / 2;
  return (
    <InkButton
      testID={`field-tile-${n}`}
      accessibilityLabel={tileLabel(n, best, unlocked)}
      accessibilityState={{ disabled: !unlocked }}
      disabled={!unlocked}
      onPress={() => onOpen(index)}
      variant={variant}
      style={{ flex: 1, height, justifyContent: 'flex-start' }}
      contentStyle={[styles.tileContent, { paddingTop: above }]}
    >
      <View style={[styles.line, { height: TILE.number[kind] * k }]}>
        <InkText font="brush" size={variant === 'tile-butter' ? 32 : 28} color={color} numberOfLines={1}>
          {String(n)}
        </InkText>
      </View>
      {best ? (
        <GlyphText text={starGlyphs(best.stars)} font="hand" size={14.5} />
      ) : (
        <View style={[styles.line, { height: TILE.status * k }]}>
          <InkText font="hand" size={unlocked ? 14 : 12.5} color={color} numberOfLines={1}>
            {unlocked ? 'Play' : 'Locked'}
          </InkText>
        </View>
      )}
      {best?.badge ? (
        <View style={[styles.line, styles.badge, { height: TILE.pill * grown }]}>
          <Panel variant="pill" />
          <InkText font="brush" size={13.5} numberOfLines={1}>
            Best!
          </InkText>
        </View>
      ) : null}
    </InkButton>
  );
});

/** The balance and the way to the Shop. Its pressed look is its own state, so a press does not render the list. */
function CoinPill({ coins, onOpenShop }: { coins: number; onOpenShop?: () => void }) {
  const [pressed, setPressed] = useState(false);
  return (
    <View style={styles.coinPill}>
      <Panel variant="butter" pressed={pressed} />
      <InkText
        testID="coin-balance"
        accessibilityLabel={`${coins} coins`}
        font="brush"
        size={19}
        style={[styles.coins, pressed && PRESSED_STYLE]}
        numberOfLines={1}
      >
        {`${coins} coins`}
      </InkText>
      <Pressable
        testID="shop-button"
        accessibilityRole="button"
        accessibilityLabel={`Shop, ${coins} coins`}
        onPress={onOpenShop}
        onPressIn={() => setPressed(true)}
        onPressOut={() => setPressed(false)}
        hitSlop={8}
        style={StyleSheet.absoluteFill}
      />
    </View>
  );
}

interface SwitchBarProps {
  soundOn: boolean;
  onToggleSound?: () => void;
  hapticsOn: boolean;
  onToggleHaptics?: () => void;
}

/**
 * The bar under the list, with the sound and haptics switches. It takes the bottom safe area
 * over from the list. Memoised: scrolling on opening renders the list again, not this.
 */
const SwitchBar = memo(function SwitchBar({ soundOn, onToggleSound, hapticsOn, onToggleHaptics }: SwitchBarProps) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  return (
    <View style={[styles.bar, { paddingHorizontal: listMargin(width), paddingBottom: Math.max(BAR_PAD, insets.bottom) }]}>
      {/* As wide as the column, so the line is too: it is placed absolutely, which ignores padding. */}
      <View style={styles.barColumn}>
        <Rule y={-BAR_PAD} />
        <InkButton
          testID="sound-switch"
          accessibilityRole="switch"
          accessibilityLabel="Sound"
          accessibilityState={{ checked: soundOn }}
          text={soundOn ? 'Sound: On' : 'Sound: Off'}
          size={SWITCH_TEXT}
          onPress={onToggleSound}
        />
        <InkButton
          testID="haptics-switch"
          accessibilityRole="switch"
          accessibilityLabel="Haptics"
          accessibilityState={{ checked: hapticsOn }}
          text={hapticsOn ? 'Haptics: On' : 'Haptics: Off'}
          size={SWITCH_TEXT}
          onPress={onToggleHaptics}
        />
      </View>
    </View>
  );
});

/**
 * The field list (layout L2): one ScrollView of world groups in play order. Each
 * group starts with a world header (title, stars earned out of the group's
 * total) and then its tiles, four per row; a group's last row is padded with
 * gaps, so rows never mix two worlds. Levels with no `world` form a last group,
 * "More fields" (`groupByWorld`). Tiles show the field number and its best
 * stars, the shepherd's best pill, or a lock. Unlocks come from the saved
 * results (`isUnlocked`), never from stored flags.
 *
 * Headers and tiles share one column in the middle of the window, at most `LIST_MAX`
 * wide: past that the drawings of the tiles and of the line would have a hole.
 *
 * The top bar and the bar with the two switches stay put; the groups scroll between
 * them. The bottom safe area belongs to that bar, not to the scroll content. The headers pin under the top bar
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
export function FieldList({ levels, progress, onOpenField, onBack, onOpenShop, covered = false, soundOn = true, onToggleSound, hapticsOn = true, onToggleHaptics, onReady }: Props) {
  const { width } = useWindowDimensions();
  // The headers' and rows' own padding, so that a pinned header still covers the window's whole width.
  const column = { paddingHorizontal: listMargin(width) };
  // Set here and not by the font, so a pinned header always hides the same strip.
  const headerHeight = WORLD_HEADER * Math.max(1, useTextScale(WORLD_TITLE_LIMIT));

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
  // Read by the sync effect below, which must not run again for a new `onReady`.
  const onReadyRef = useRef(onReady);
  useLayoutEffect(() => {
    onReadyRef.current = onReady;
  });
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
      Math.max(l.headerTop, l.rowBottom + BOTTOM_PAD - l.viewport),
      l.contentHeight - l.viewport,
    );
    if (y > 0) {
      scrollRef.current?.scrollTo({ y, animated: false });
      setStickySync({ y, commits: 0 });
    } else {
      onReady?.();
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
    else onReadyRef.current?.();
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
    const { id } = levels[i];
    return (
      <Tile
        key={id}
        index={i}
        best={Object.prototype.hasOwnProperty.call(progress.fields, id) ? progress.fields[id] : undefined}
        unlocked={isUnlocked(progress, levels, i)}
        onOpen={onOpenField}
      />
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
        style={[styles.worldHeader, column, { height: headerHeight }]}
        onLayout={isTarget ? onTargetHeaderLayout : undefined}
      >
        {/* The row layout lives on this inner View: RN's sticky-header wrapper
            moves the header's own style onto the wrapper and gives the header
            only `flex: 1`, so a row style on the header would be lost. */}
        <View style={styles.worldHeaderRow}>
          <InkText font="brush" size={24} max={WORLD_TITLE_LIMIT} style={styles.worldTitle} numberOfLines={1}>
            {worldTitle(group.world)}
          </InkText>
          <GlyphText text={worldStarsText(stars, total)} font="hand" size={16} style={styles.worldStars} />
        </View>
        <Rule y={headerHeight - RULE_ABOVE} />
      </View>,
    );
    for (let k = 0; k < group.indices.length; k += LIST.perRow) {
      const row = group.indices.slice(k, k + LIST.perRow);
      children.push(
        <View
          key={`row-${row[0]}`}
          style={[styles.row, column]}
          onLayout={row.includes(lastOpen) ? onTargetRowLayout : undefined}
        >
          {row.map(renderTile)}
          {/* Keep the group's last row's tiles the same size as the others. */}
          {Array.from({ length: LIST.perRow - row.length }, (_, g) => (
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
      style={styles.root}
    >
      <TopBar heading="fields" backTestID="field-list-back" onBack={onBack}>
        <CoinPill coins={progress.coins} onOpenShop={onOpenShop} />
      </TopBar>

      <ScrollView
        ref={scrollRef}
        testID="field-list-scroll"
        style={styles.scroll}
        contentContainerStyle={styles.grid}
        stickyHeaderIndices={headerIndices}
        onLayout={onViewportLayout}
        onContentSizeChange={onContentSizeChange}
        onScrollBeginDrag={() => {
          dragged.current = true;
        }}
      >
        {children}
      </ScrollView>
      <SwitchBar soundOn={soundOn} onToggleSound={onToggleSound} hapticsOn={hapticsOn} onToggleHaptics={onToggleHaptics} />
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

const styles = StyleSheet.create({
  root: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: palette.paperGreen,
  },
  coinPill: {
    height: 40,
    minWidth: 96,
    paddingHorizontal: PANEL_SAFE.butter.x,
    justifyContent: 'center',
  },
  coins: {
    textAlign: 'center',
  },
  // As wide as the window: it cuts off what leaves it, and the tiles' ink and shadow
  // reach a little outside their boxes. It starts below the ink line of the top bar
  // (`STRIP_LINE_REACH`), so a pinned header never covers that line.
  scroll: {
    flex: 1,
    marginTop: 8,
  },
  grid: {
    gap: LIST.gap,
    paddingBottom: BOTTOM_PAD,
  },
  // Opaque, and drawn after the list: the tiles' ink never shows on it.
  bar: {
    backgroundColor: palette.paperGreen,
    paddingTop: BAR_PAD,
  },
  barColumn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SWITCH_GAP,
  },
  // The sticky child. With stickyHeaderIndices RN applies this style to the
  // sticky wrapper (ScrollViewStickyHeader), not to the header View itself.
  worldHeader: {
    // Opaque, so a pinned header hides the tiles scrolling under it; as wide as the
    // window, so it hides their ink in the margins too.
    backgroundColor: palette.paperGreen,
  },
  worldHeaderRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  worldTitle: {
    flexShrink: 1,
  },
  worldStars: {
    flexShrink: 0,
  },
  row: {
    flexDirection: 'row',
    gap: LIST.gap,
  },
  tileContent: {
    flexDirection: 'column',
    justifyContent: 'flex-start',
    gap: 2,
  },
  tileGap: {
    flex: 1,
  },
  // A row of set height. The font's own line is higher; it is centred and loses no ink.
  line: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    paddingHorizontal: PANEL_SAFE.pill.x,
  },
});

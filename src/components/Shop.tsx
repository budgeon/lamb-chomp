import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { findCosmetic } from '../economy/catalog';
import { ECONOMY } from '../economy/config';
import type { Cosmetic, CosmeticCategory } from '../economy/config';
import { FULL_WIDTH } from '../play/layout';
import type { Progress } from '../play/progress';
import { actionText, itemsIn, previewLabel, rowLabel, rowState } from '../play/shop';
import type { RowState } from '../play/shop';
import {
  PREVIEW_POSES,
  SWATCH,
  confirmCellSize,
  previewBoard,
  previewCellSize,
  shownLooks,
  shownNames,
} from '../play/shopPreview';
import { CONTROLS_ROW } from '../play/textLayout';
import { PANEL_FAMILY, PANEL_SAFE } from '../play/uiArt';
import { FENCE_LOOKS, PADDOCK_LOOKS, SHEEP_LOOKS, resolveLook } from '../theme/cosmetics';
import { palette } from '../theme/palette';
import { Board } from './Board';
import { Drawing } from './Drawing';
import { FenceSwatch } from './Fence';
import { Icon } from './GlyphText';
import { InkButton } from './InkButton';
import { InkText } from './InkText';
import { Panel } from './Panel';
import { SheepThumbnail } from './SheepPicture';
import { TopBar } from './TopBar';

interface Props {
  progress: Progress;
  /** Confirmed purchase of look `id`. App charges, owns, equips and saves (`buyCosmetic`). */
  onBuy: (id: string) => void;
  /** Equip an owned or starter look (`equipCosmetic`). */
  onEquip: (slot: CosmeticCategory, id: string) => void;
  /** Closes the Shop, back to the field list. */
  onBack: () => void;
}

/** The three tabs, in slot order. `key` names the testID (`shop-tab-<key>`). */
const TABS: readonly { slot: CosmeticCategory; key: string; title: string }[] = [
  { slot: 'sheep-skin', key: 'sheep', title: 'Sheep' },
  { slot: 'fence', key: 'fence', title: 'Fence' },
  { slot: 'paddock', key: 'paddock', title: 'Paddock' },
];

/** Built once: the preview is static, so the same views serve every render. */
const PREVIEW_BOARD = previewBoard('shop-preview-');
const CONFIRM_BOARD = previewBoard('shop-confirm-preview-');
const noRunEnd = () => {};

/**
 * The Shop (spec 2.2–2.3, layout S1): top bar, a live preview paddock, the
 * Sheep / Fence / Paddock tabs and one row per look of the chosen slot.
 *
 * Try-on, the tab and the confirm panel are local state, so they reset when
 * App unmounts the Shop (leaving it). Tapping a row only tries the look on;
 * coins, ownership and the equipped looks change only through `onBuy` and
 * `onEquip`, which App applies to its single progress (`progressRef`).
 *
 * The preview reuses `Board` with `run={null}` and `playable={false}`: no
 * animation runs and it sits in no GestureDetector. Its cells and sheep have
 * their own `shop-preview-…` testIDs and are hidden from accessibility behind
 * the one accessible `shop-preview` view, whose label names the looks shown.
 *
 * Rows and their actions are siblings, not nested: on iOS an accessible view
 * hides its children from the accessibility tree Maestro reads. No ScrollView:
 * three rows fit on an iPhone SE at every text size (`Shop.look.test.tsx`).
 */
export function Shop({ progress, onBuy, onEquip, onBack }: Props) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const cell = previewCellSize(width, height);

  const [tab, setTab] = useState<CosmeticCategory>('sheep-skin');
  const [tryOn, setTryOn] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);

  const shown = useMemo(() => shownLooks(progress.equipped, tryOn), [progress.equipped, tryOn]);
  const look = useMemo(() => resolveLook(shown), [shown]);
  const label = previewLabel(shownNames(shown));

  const items = itemsIn(ECONOMY.catalog, tab);
  const confirmItem = confirmId === null ? undefined : findCosmetic(ECONOMY.catalog, confirmId);

  const pickTab = (slot: CosmeticCategory) => {
    setTab(slot);
    setTryOn(null);
  };

  const renderAction = (item: Cosmetic, s: RowState) => {
    const text = actionText(s);
    const id = `shop-action-${item.id}`;
    switch (s.kind) {
      case 'equipped':
        return (
          <View testID={id} accessible accessibilityLabel={text} style={[styles.action, styles.equipped]}>
            <Icon name="tick" />
            <InkText font="hand" size={15} numberOfLines={1}>
              {text}
            </InkText>
          </View>
        );
      case 'owned':
        return (
          <InkButton
            testID={id}
            accessibilityLabel={text}
            onPress={() => onEquip(item.category, item.id)}
            text={text}
            size={ACTION_TEXT}
            style={styles.action}
          />
        );
      case 'buy':
        return (
          <InkButton
            testID={id}
            accessibilityLabel={text}
            onPress={() => {
              setTryOn(item.id);
              setConfirmId(item.id);
            }}
            variant="butter"
            text={text}
            size={ACTION_TEXT}
            style={styles.action}
          />
        );
      case 'need':
        return (
          <InkButton
            testID={id}
            accessibilityLabel={text}
            accessibilityState={{ disabled: true }}
            disabled
            text={text}
            size={ACTION_TEXT}
            style={styles.action}
          />
        );
    }
  };

  const covered = confirmItem !== undefined;

  return (
    <View testID="shop" accessibilityViewIsModal style={[styles.root, { paddingBottom: insets.bottom + 16 }]}>
      <View
        style={styles.content}
        accessibilityElementsHidden={covered}
        importantForAccessibility={covered ? 'no-hide-descendants' : 'auto'}
      >
        <TopBar heading="shop" backTestID="shop-back" onBack={onBack}>
          <View style={styles.coins}>
            <Panel variant="thin" />
            <InkText
              testID="shop-coins"
              accessibilityLabel={`${progress.coins} coins`}
              font="brush"
              size={19}
              numberOfLines={1}
            >
              {`${progress.coins} coins`}
            </InkText>
          </View>
        </TopBar>

        <View testID="shop-preview" accessible accessibilityLabel={label} style={styles.preview}>
          <Board
            board={PREVIEW_BOARD}
            cell={cell}
            run={null}
            onRunEnd={noRunEnd}
            playable={false}
            poses={PREVIEW_POSES}
            look={look}
            testID="shop-preview-board"
          />
        </View>

        <View style={styles.looks}>
          <View style={styles.tabs} accessibilityRole="tablist">
            {TABS.map((t) => {
              const selected = t.slot === tab;
              return (
                <InkButton
                  key={t.key}
                  testID={`shop-tab-${t.key}`}
                  accessibilityRole="tab"
                  accessibilityLabel={t.title}
                  accessibilityState={{ selected }}
                  onPress={() => pickTab(t.slot)}
                  variant={selected ? 'butter' : 'thin'}
                  text={t.title}
                  size={width < FULL_WIDTH ? TAB_TEXT.narrow : TAB_TEXT.full}
                  style={styles.tab}
                />
              );
            })}
          </View>

          <View style={styles.rows}>
            {items.map((item) => {
              const s = rowState(progress, item);
              const trying = tryOn === item.id;
              return (
                <View key={item.id} style={styles.row}>
                  <Panel variant={trying ? 'row-trying' : 'row'} />
                  <Pressable
                    testID={`shop-item-${item.id}`}
                    accessibilityRole="button"
                    accessibilityLabel={rowLabel(item, s)}
                    accessibilityHint="Shows this look in the preview"
                    accessibilityState={{ selected: trying }}
                    onPress={() => setTryOn(item.id)}
                    style={styles.rowMain}
                  >
                    <Swatch item={item} />
                    <InkText font="hand" size={17} numberOfLines={2} style={styles.rowName}>
                      {item.name}
                    </InkText>
                  </Pressable>
                  {renderAction(item, s)}
                </View>
              );
            })}
          </View>
        </View>
      </View>

      {confirmItem ? (
        <ConfirmPanel
          item={confirmItem}
          coins={progress.coins}
          cell={confirmCellSize(cell)}
          onBuy={() => {
            onBuy(confirmItem.id);
            setConfirmId(null);
          }}
          onCancel={() => setConfirmId(null)}
          equipped={progress.equipped}
        />
      ) : null}
    </View>
  );
}

interface ConfirmProps {
  item: Cosmetic;
  coins: number;
  cell: number;
  equipped: Progress['equipped'];
  onBuy: () => void;
  onCancel: () => void;
}

/**
 * The buy confirmation (spec 2.3): a centred card over the dimmed Shop, styled
 * like `ClearedCard`. Modal for VoiceOver. It shows the look being bought on a
 * small preview, the price and the balance after buying.
 *
 * Its status bar is light, for the dimmed sky. The last one mounted wins, so App's
 * own dark one applies again as soon as the panel closes.
 */
function ConfirmPanel({ item, coins, cell, equipped, onBuy, onCancel }: ConfirmProps) {
  const shown = shownLooks(equipped, item.id);
  const look = resolveLook(shown);
  return (
    <View testID="shop-confirm" accessibilityViewIsModal style={styles.backdrop}>
      <StatusBar style="light" />
      <View style={styles.card}>
        <Panel variant="card" />
        <View
          testID="shop-confirm-preview"
          accessible
          accessibilityLabel={previewLabel(shownNames(shown))}
          style={styles.confirmPreview}
        >
          <Board
            board={CONFIRM_BOARD}
            cell={cell}
            run={null}
            onRunEnd={noRunEnd}
            playable={false}
            poses={PREVIEW_POSES}
            look={look}
            testID="shop-confirm-preview-board"
          />
        </View>
        <InkText testID="shop-confirm-question" font="brush" size={23}>
          {`Buy ${item.name} for ${item.price} coins?`}
        </InkText>
        <InkText testID="shop-confirm-after" font="hand" size={15.5} style={styles.after}>
          {`Balance after: ${coins - item.price} coins`}
        </InkText>
        <View style={styles.buttons}>
          <InkButton
            testID="shop-confirm-cancel"
            accessibilityLabel="Cancel"
            onPress={onCancel}
            text="Cancel"
            style={styles.button}
          />
          <InkButton
            testID="shop-confirm-buy"
            accessibilityLabel="Buy"
            onPress={onBuy}
            variant="butter"
            text="Buy"
            style={styles.button}
          />
        </View>
      </View>
    </View>
  );
}

/** A small drawing of the look: a sheep, a piece of fence or the paddock's three tiles. */
function Swatch({ item }: { item: Cosmetic }) {
  if (item.category === 'sheep-skin') {
    const s = SHEEP_LOOKS[item.id] ?? SHEEP_LOOKS['skin-classic'];
    return (
      <View style={styles.swatch}>
        <Drawing part="swatch-sheep" />
        <SheepThumbnail skin={s} cell={SWATCH} />
      </View>
    );
  }
  if (item.category === 'fence') {
    const f = FENCE_LOOKS[item.id] ?? FENCE_LOOKS['fence-timber'];
    return <FenceSwatch id={f.id} size={SWATCH} />;
  }
  const p = PADDOCK_LOOKS[item.id] ?? PADDOCK_LOOKS['paddock-summer'];
  return (
    <View style={[styles.swatch, styles.swatchPaddock]}>
      <View style={[styles.swatchStripe, { backgroundColor: p.grass }]} />
      <View style={[styles.swatchStripe, { backgroundColor: p.tall }]} />
      <View style={[styles.swatchStripe, { backgroundColor: p.soil }]} />
    </View>
  );
}

/** Text on a row's button, at the default text size. */
const ACTION_TEXT = 18;
/** Text on the tabs: "Paddock" fits a third of the window at every text size. */
const TAB_TEXT = { full: 20.5, narrow: 19 } as const;

const styles = StyleSheet.create({
  root: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: palette.paperGreen,
  },
  content: {
    flex: 1,
  },
  coins: {
    height: 34,
    minWidth: 96,
    paddingHorizontal: PANEL_SAFE.thin.x,
    alignItems: 'center',
    justifyContent: 'center',
  },
  preview: {
    alignItems: 'center',
    // The top bar has 10 pt of the 12 pt gap under its row.
    marginTop: 2,
    // With the board's own 6 pt, room for the fence's 26 pt reach (`FENCE_REACH`).
    paddingVertical: 24,
  },
  looks: {
    paddingHorizontal: 16,
    marginTop: 12,
    gap: 12,
    alignItems: 'center',
  },
  tabs: {
    flexDirection: 'row',
    gap: 8,
    width: '100%',
    maxWidth: 2 * PANEL_FAMILY.row.arm.width,
  },
  tab: {
    flex: 1,
    height: 44,
  },
  rows: {
    gap: 8,
    width: '100%',
    maxWidth: 2 * PANEL_FAMILY.row.arm.width,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
    paddingLeft: 12,
    paddingRight: 8,
  },
  rowMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    minHeight: 44,
  },
  rowName: {
    flexShrink: 1,
    // Part of the room above and below the font's letters, so that rows with two lines
    // stay low enough for three of them. The letters keep clear of the row's outline.
    marginVertical: -4,
  },
  action: {
    height: 44,
    minWidth: 118,
  },
  equipped: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  swatch: {
    width: SWATCH,
    height: SWATCH,
  },
  swatchPaddock: {
    flexDirection: 'row',
    borderRadius: 8,
    overflow: 'hidden',
  },
  swatchStripe: {
    flex: 1,
    alignSelf: 'stretch',
  },
  backdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(28, 35, 51, 0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  card: {
    width: '100%',
    maxWidth: 2 * PANEL_FAMILY.card.arm.width,
    padding: 14,
  },
  confirmPreview: {
    alignItems: 'center',
    // As `preview`; the card's padding adds the rest.
    paddingVertical: 20,
    marginBottom: 8,
  },
  after: {
    marginTop: 5,
  },
  buttons: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 12,
  },
  button: {
    flex: 1,
    height: CONTROLS_ROW,
  },
});

import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { findCosmetic } from '../economy/catalog';
import { ECONOMY } from '../economy/config';
import type { Cosmetic, CosmeticCategory } from '../economy/config';
import type { Progress } from '../play/progress';
import { actionText, itemsIn, previewLabel, rowLabel, rowState } from '../play/shop';
import type { RowState } from '../play/shop';
import { previewBoard, previewCellSize, shownLooks, shownNames } from '../play/shopPreview';
import { FENCE_LOOKS, PADDOCK_LOOKS, SHEEP_LOOKS, resolveLook } from '../theme/cosmetics';
import { palette } from '../theme/palette';
import { Board } from './Board';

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
 * three rows fit on an iPhone SE (AC8).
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
          <View testID={id} accessible accessibilityLabel={text} style={[styles.action, styles.actionEquipped]}>
            <Text style={styles.actionTextEquipped}>✓</Text>
            <Text style={styles.actionTextEquipped}>{text}</Text>
          </View>
        );
      case 'owned':
        return (
          <Pressable
            testID={id}
            accessibilityRole="button"
            accessibilityLabel={text}
            onPress={() => onEquip(item.category, item.id)}
            style={styles.action}
          >
            <Text style={styles.actionText}>{text}</Text>
          </Pressable>
        );
      case 'buy':
        return (
          <Pressable
            testID={id}
            accessibilityRole="button"
            accessibilityLabel={text}
            onPress={() => {
              setTryOn(item.id);
              setConfirmId(item.id);
            }}
            style={[styles.action, styles.actionPrimary]}
          >
            <Text style={[styles.actionText, styles.actionTextPrimary]}>{text}</Text>
          </Pressable>
        );
      case 'need':
        return (
          <Pressable
            testID={id}
            accessibilityRole="button"
            accessibilityLabel={text}
            accessibilityState={{ disabled: true }}
            disabled
            style={[styles.action, styles.actionDisabled]}
          >
            <Text style={[styles.actionText, styles.actionTextDisabled]}>{text}</Text>
          </Pressable>
        );
    }
  };

  const covered = confirmItem !== undefined;

  return (
    <View
      testID="shop"
      accessibilityViewIsModal
      style={[styles.root, { paddingTop: insets.top + 14, paddingBottom: insets.bottom + 16 }]}
    >
      <View
        style={styles.content}
        accessibilityElementsHidden={covered}
        importantForAccessibility={covered ? 'no-hide-descendants' : 'auto'}
      >
        <View style={styles.header}>
          <Pressable
            testID="shop-back"
            accessibilityRole="button"
            accessibilityLabel="Back"
            onPress={onBack}
            hitSlop={8}
            style={styles.back}
          >
            <Text style={styles.backText}>‹ Back</Text>
          </Pressable>
          <Text style={styles.title} accessibilityRole="header">
            Shop
          </Text>
          <Text
            testID="shop-coins"
            accessibilityLabel={`${progress.coins} coins`}
            style={styles.coins}
            numberOfLines={1}
          >
            {`${progress.coins} coins`}
          </Text>
        </View>

        <View testID="shop-preview" accessible accessibilityLabel={label} style={styles.preview}>
          <Board
            board={PREVIEW_BOARD}
            cell={cell}
            run={null}
            onRunEnd={noRunEnd}
            playable={false}
            look={look}
            testID="shop-preview-board"
          />
        </View>

        <View style={styles.tabs} accessibilityRole="tablist">
          {TABS.map((t) => {
            const selected = t.slot === tab;
            return (
              <Pressable
                key={t.key}
                testID={`shop-tab-${t.key}`}
                accessibilityRole="tab"
                accessibilityLabel={t.title}
                accessibilityState={{ selected }}
                onPress={() => pickTab(t.slot)}
                style={[styles.tab, selected && styles.tabSelected]}
              >
                <Text style={[styles.tabText, selected && styles.tabTextSelected]}>{t.title}</Text>
              </Pressable>
            );
          })}
        </View>

        <View style={styles.rows}>
          {items.map((item) => {
            const s = rowState(progress, item);
            const trying = tryOn === item.id;
            return (
              <View key={item.id} style={[styles.row, trying && styles.rowTrying]}>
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
                  <Text style={styles.rowName} numberOfLines={1}>
                    {item.name}
                  </Text>
                </Pressable>
                {renderAction(item, s)}
              </View>
            );
          })}
        </View>
      </View>

      {confirmItem ? (
        <ConfirmPanel
          item={confirmItem}
          coins={progress.coins}
          cell={Math.max(20, Math.round(cell * 0.7))}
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
 */
function ConfirmPanel({ item, coins, cell, equipped, onBuy, onCancel }: ConfirmProps) {
  const shown = shownLooks(equipped, item.id);
  const look = resolveLook(shown);
  return (
    <View testID="shop-confirm" accessibilityViewIsModal style={styles.backdrop}>
      <View style={styles.card}>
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
            look={look}
            testID="shop-confirm-preview-board"
          />
        </View>
        <Text testID="shop-confirm-question" style={styles.question}>
          {`Buy ${item.name} for ${item.price} coins?`}
        </Text>
        <Text testID="shop-confirm-after" style={styles.after}>
          {`Balance after: ${coins - item.price} coins`}
        </Text>
        <View style={styles.buttons}>
          <Pressable
            testID="shop-confirm-cancel"
            accessibilityRole="button"
            accessibilityLabel="Cancel"
            onPress={onCancel}
            style={styles.button}
          >
            <Text style={styles.buttonText}>Cancel</Text>
          </Pressable>
          <Pressable
            testID="shop-confirm-buy"
            accessibilityRole="button"
            accessibilityLabel="Buy"
            onPress={onBuy}
            style={[styles.button, styles.buttonPrimary]}
          >
            <Text style={[styles.buttonText, styles.buttonTextPrimary]}>Buy</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const SWATCH = 32;

/** A small drawing of the look: a sheep, a fence ring or the paddock's three tiles. */
function Swatch({ item }: { item: Cosmetic }) {
  if (item.category === 'sheep-skin') {
    const s = SHEEP_LOOKS[item.id] ?? SHEEP_LOOKS['skin-classic'];
    return (
      <View style={styles.swatch}>
        <View style={[styles.swatchWool, { backgroundColor: s.wool }]} />
        <View style={[styles.swatchFace, { backgroundColor: s.face }]} />
      </View>
    );
  }
  if (item.category === 'fence') {
    const f = FENCE_LOOKS[item.id] ?? FENCE_LOOKS['fence-timber'];
    return <View style={[styles.swatch, styles.swatchFence, { borderColor: f.fence }]} />;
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

/** Prototype `.controls .btn` background, as in FieldScreen and ClearedCard. */
const BUTTON_BG = '#1f4d41';
/** Above the 44 pt minimum touch target, as the Undo / Restart buttons. */
const BUTTON_HEIGHT = 48;

const styles = StyleSheet.create({
  root: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: palette.page,
  },
  content: {
    flex: 1,
    paddingHorizontal: 16,
    gap: 12,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  back: {
    minHeight: 44,
    minWidth: 80,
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
  coins: {
    minWidth: 80,
    textAlign: 'right',
    color: palette.wool,
    fontSize: 15,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  preview: {
    alignItems: 'center',
    paddingVertical: 4,
  },
  tabs: {
    flexDirection: 'row',
    gap: 8,
  },
  tab: {
    flex: 1,
    minHeight: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: BUTTON_BG,
  },
  tabSelected: {
    backgroundColor: palette.butter,
  },
  tabText: {
    color: palette.wool,
    fontSize: 15,
    fontWeight: '700',
  },
  tabTextSelected: {
    color: palette.ink,
  },
  rows: {
    gap: 8,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 56,
    paddingHorizontal: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: BUTTON_BG,
    backgroundColor: palette.pageDeep,
  },
  rowTrying: {
    borderColor: palette.butter,
  },
  rowMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 44,
  },
  rowName: {
    flexShrink: 1,
    color: palette.wool,
    fontSize: 16,
    fontWeight: '700',
  },
  action: {
    minHeight: 40,
    minWidth: 96,
    paddingHorizontal: 12,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: BUTTON_BG,
  },
  actionPrimary: {
    backgroundColor: palette.butter,
  },
  actionEquipped: {
    flexDirection: 'row',
    gap: 6,
    backgroundColor: 'transparent',
  },
  actionDisabled: {
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: BUTTON_BG,
  },
  actionText: {
    color: palette.wool,
    fontSize: 14,
    fontWeight: '700',
  },
  actionTextPrimary: {
    color: palette.ink,
  },
  actionTextDisabled: {
    color: palette.woolDim,
  },
  actionTextEquipped: {
    color: palette.butter,
    fontSize: 14,
    fontWeight: '700',
  },
  swatch: {
    width: SWATCH,
    height: SWATCH,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: palette.grass,
  },
  swatchWool: {
    width: 22,
    height: 19,
    borderRadius: 11,
  },
  swatchFace: {
    position: 'absolute',
    width: 10,
    height: 12,
    borderRadius: 5,
    top: 6,
    left: 19,
  },
  swatchFence: {
    borderWidth: 6,
  },
  swatchPaddock: {
    flexDirection: 'row',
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
    backgroundColor: 'rgba(12, 38, 32, 0.8)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  card: {
    alignSelf: 'stretch',
    backgroundColor: palette.pageDeep,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: BUTTON_BG,
    padding: 14,
    gap: 10,
  },
  confirmPreview: {
    alignItems: 'center',
  },
  question: {
    color: palette.butter,
    fontSize: 18,
    fontWeight: '800',
  },
  after: {
    color: palette.wool,
    fontSize: 15,
    fontVariant: ['tabular-nums'],
  },
  buttons: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  button: {
    flex: 1,
    height: BUTTON_HEIGHT,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: BUTTON_BG,
  },
  buttonPrimary: {
    backgroundColor: palette.butter,
  },
  buttonText: {
    color: palette.wool,
    fontSize: 15,
    fontWeight: '700',
  },
  buttonTextPrimary: {
    color: palette.ink,
  },
});

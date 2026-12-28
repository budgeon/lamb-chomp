/// <reference types="jest" />
/**
 * Every word, `testID`, accessibility label, role, state and hint on every screen (art run
 * 4: AC17). `BEFORE` was printed by this same test on the screens of origin/main
 * 35370e6, so new drawings cannot change what players read or VoiceOver and Maestro find.
 * Drawn stars and ticks are read as the `★ ☆ ✓` they replaced (`textOf`).
 *
 * The board's cells and sheep are left out: `boardView` names them, with its own tests.
 */
import 'react-native-gesture-handler/jestSetup';

import { act } from 'react';
import type { ReactElement } from 'react';
import { StyleSheet } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import type { TestInstance } from 'test-renderer';

import { LEVELS } from '../../game';
import { levelById, levelIndex } from '../../game/__testutils__/levels';
import type { Progress } from '../../play/progress';
import type { Session } from '../../play/session';
import { textOf } from '../__testutils__/glyphs';
import { byTestID, render, unmount } from '../__testutils__/render';
import { ClearedCard } from '../ClearedCard';
import { FieldList } from '../FieldList';
import { FieldScreen } from '../FieldScreen';
import { Shop } from '../Shop';

jest.mock('../Finish');
jest.mock('../TilePops');
jest.mock('../Sheep', () => ({ Sheep: () => null, SheepThumbnail: () => null }));
// Sets the state a field starts in, so that a failed one can be shown without playing.
let mockStart: Session | null = null;
jest.mock('../../play/session', () => {
  const actual = jest.requireActual('../../play/session');
  return { ...actual, initialSession: (level: unknown) => mockStart ?? actual.initialSession(level) };
});

afterEach(() => {
  unmount();
  mockStart = null;
});

const never = () => {
  throw new Error('nothing is played or bought here');
};

/** One line for each element a player, VoiceOver or Maestro can find, in order. */
function found(root: TestInstance): string[] {
  const lines: string[] = [];
  const walk = (n: TestInstance) => {
    const { testID, accessibilityLabel: label, accessibilityState: state, accessibilityHint: hint } = n.props;
    // A `Text` is `text` by itself; the views that draw its stars now have to say so.
    const role = n.props.accessibilityRole === 'text' ? undefined : n.props.accessibilityRole;
    if (/preview-|cell-|-board$/.test(testID ?? '') || n.props.importantForAccessibility === 'no-hide-descendants') return;
    // A tile of each kind stands for the hundred.
    if (Number(/^field-tile-(\d+)$/.exec(testID ?? '')?.[1] ?? 0) > 4) return;
    if ([testID, label, role, state, hint].some((v) => v !== undefined)) {
      const parts = { label, role, state: state && JSON.stringify(state), hint };
      const said = Object.entries(parts).flatMap(([name, value]) => (value === undefined ? [] : [`${name}=${value}`]));
      // The text of the elements inside belongs to them, unless this one speaks for them.
      const own = n.queryAll((c) => c.props.testID !== undefined).length === 0;
      const text = own ? textOf(n) : '';
      lines.push([testID ?? '-', ...said, ...(text ? [`"${text}"`] : [])].join(' | '));
    }
    n.children.forEach((c) => typeof c !== 'string' && walk(c));
  };
  root.children.forEach((c) => typeof c !== 'string' && walk(c));
  return lines;
}

/** All text on a screen: what stands outside every element with a `testID` too. */
const words = (root: TestInstance) => textOf(root);

const fieldScreen = (id: string, best?: { stars: 1 | 2 | 3; badge: boolean; bestMoves: number }): ReactElement => (
  <GestureHandlerRootView style={StyleSheet.absoluteFill}>
    <FieldScreen level={levelById(id)} index={levelIndex(id)} best={best} onClear={never} onOpenFields={never} />
  </GestureHandlerRootView>
);

const progress: Progress = {
  version: 2,
  spent: 150,
  purchased: 0,
  coins: 300,
  fields: {
    [LEVELS[0].id]: { stars: 3, badge: true, bestMoves: LEVELS[0].par },
    [LEVELS[1].id]: { stars: 1, badge: false, bestMoves: 30 },
  },
  owned: ['fence-picket'],
  equipped: { 'sheep-skin': 'skin-classic', fence: 'fence-timber', paddock: 'paddock-summer' },
};

function press(root: TestInstance, id: string) {
  const host = byTestID(root, id);
  act(() => host.props.onClick({ currentTarget: host, target: host, nativeEvent: {} }));
}

const shop = () => render(<Shop progress={progress} onBuy={never} onEquip={never} onBack={never} />);

const SCREENS: Record<string, () => TestInstance> = {
  field: () => render(fieldScreen('field-01', { stars: 2, badge: false, bestMoves: 7 })),
  'field, failed': () => {
    const { initialSession } = jest.requireActual<typeof import('../../play/session')>('../../play/session');
    const session = initialSession(levelById('field-05'));
    mockStart = { ...session, game: { ...session.game, failed: true, moves: 1 }, history: [session.start], movers: [0] };
    return render(fieldScreen('field-05'));
  },
  'cleared card, every line': () =>
    render(
      <ClearedCard
        outcome={{ moves: 10, stars: 3, badge: true, coins: 25, firstClear: false, newBest: true, best: { stars: 3, badge: true, bestMoves: 10 } }}
        par={10}
        onNext={never}
        onOpenFields={never}
      />,
    ),
  'cleared card, one star on the last field': () =>
    render(<ClearedCard outcome={{ moves: 30, stars: 1, badge: false, coins: 0, firstClear: false, newBest: false, best: { stars: 1, badge: false, bestMoves: 30 } }} par={17} onOpenFields={never} />),
  'field list': () => render(<FieldList levels={LEVELS} progress={progress} onOpenField={never} onBack={never} onOpenShop={never} />),
  'shop, sheep': shop,
  'shop, fence': () => {
    const root = shop();
    press(root, 'shop-tab-fence');
    return root;
  },
  'shop, paddock': () => {
    const root = shop();
    press(root, 'shop-tab-paddock');
    return root;
  },
  'buy confirm': () => {
    const root = shop();
    press(root, 'shop-action-skin-black');
    return byTestID(root, 'shop-confirm');
  },
};

const BEFORE: Record<string, { words: string; found: string[] }> = {
  'field': {
    words: `Lamb ChompField 1›0MOVES5SHEPHERD'S BEST3★ ≤ 6 · 2★ ≤ 8Best ★★☆ in 7Swipe to send the sheep running. It eats every grass tile it crosses and stops at the fence.UndoRestart`,
    found: [
      'app-root',
      'fields-button | label=Fields, Field 1 | role=button | state={}',
      'field-title | "Field 1"',
      'moves-count | "0"',
      'par-value | "5"',
      `par-caption | "SHEPHERD'S BEST"`,
      'star-targets | label=Three stars in 6 moves or fewer, two stars in 8 or fewer | "3★ ≤ 6 · 2★ ≤ 8"',
      'field-best | label=Your best: 2 of 3 stars in 7 moves | "Best ★★☆ in 7"',
      'paddock',
      'field-hint | "Swipe to send the sheep running. It eats every grass tile it crosses and stops at the fence."',
      'controls',
      'undo-button | label=Undo | role=button | state={"disabled":true} | "Undo"',
      'restart-button | label=Restart field | role=button | state={"disabled":true} | "Restart"',
    ],
  },
  'field, failed': {
    words: `Lamb ChompField 61›1MOVES10SHEPHERD'S BEST3★ ≤ 12 · 2★ ≤ 14Flowers trampled\nUndo that run or restart the field.UndoRestart`,
    found: [
      'app-root',
      'fields-button | label=Fields, Field 61 | role=button | state={}',
      'field-title | "Field 61"',
      'moves-count | "1"',
      'par-value | "10"',
      `par-caption | "SHEPHERD'S BEST"`,
      'star-targets | label=Three stars in 12 moves or fewer, two stars in 14 or fewer | "3★ ≤ 12 · 2★ ≤ 14"',
      'paddock',
      'field-failed | "Flowers trampled\nUndo that run or restart the field."',
      'controls',
      'undo-button | label=Undo | role=button | state={"disabled":false} | "Undo"',
      'restart-button | label=Restart field | role=button | state={"disabled":false} | "Restart"',
    ],
  },
  'cleared card, every line': {
    words: `Field cleared★★★Shepherd's best!New best10 moves · Shepherd's best 10+25 coinsNext fieldFields`,
    found: [
      'cleared-card',
      'field-cleared | "Field cleared"',
      'clear-stars | label=3 of 3 stars | "★★★"',
      `clear-badge | "Shepherd's best!"`,
      'clear-new-best | "New best"',
      `clear-moves | "10 moves · Shepherd's best 10"`,
      'clear-coins | "+25 coins"',
      'next-field-button | label=Next field | role=button | state={} | "Next field"',
      'clear-fields-button | label=Fields | role=button | state={} | "Fields"',
    ],
  },
  'cleared card, one star on the last field': {
    words: `Field cleared★☆☆30 moves · Shepherd's best 17Fields`,
    found: [
      'cleared-card',
      'field-cleared | "Field cleared"',
      'clear-stars | label=1 of 3 stars | "★☆☆"',
      `clear-moves | "30 moves · Shepherd's best 17"`,
      'clear-fields-button | label=Fields | role=button | state={} | "Fields"',
    ],
  },
  'field list': {
    words: '‹ BackFields300 coinsWorld 1 · Rocks★ 4 / 601★★★Best!2★☆☆3Play4Locked5Locked6Locked7Locked8Locked9Locked10Locked11Locked12Locked13Locked14Locked15Locked16Locked17Locked18Locked19Locked20LockedWorld 2 · Tall grass★ 0 / 6021Locked22Locked23Locked24Locked25Locked26Locked27Locked28Locked29Locked30Locked31Locked32Locked33Locked34Locked35Locked36Locked37Locked38Locked39Locked40LockedWorld 3 · Mud★ 0 / 6041Locked42Locked43Locked44Locked45Locked46Locked47Locked48Locked49Locked50Locked51Locked52Locked53Locked54Locked55Locked56Locked57Locked58Locked59Locked60LockedWorld 4 · Flowerbeds★ 0 / 6061Locked62Locked63Locked64Locked65Locked66Locked67Locked68Locked69Locked70Locked71Locked72Locked73Locked74Locked75Locked76Locked77Locked78Locked79Locked80LockedWorld 5 · Two sheep★ 0 / 6081Locked82Locked83Locked84Locked85Locked86Locked87Locked88Locked89Locked90Locked91Locked92Locked93Locked94Locked95Locked96Locked97Locked98Locked99Locked100LockedSound: OnHaptics: On',
    found: [
      'field-list',
      'field-list-back | label=Back | role=button | state={} | "‹ Back"',
      '- | role=header | "Fields"',
      'coin-balance | label=300 coins | "300 coins"',
      'shop-button | label=Shop, 300 coins | role=button | state={}',
      'field-list-scroll',
      'world-header-1 | label=World 1, Rocks, 4 of 60 stars | role=header | "World 1 · Rocks★ 4 / 60"',
      `field-tile-1 | label=Field 1, 3 of 3 stars, shepherd's best | role=button | state={"disabled":false} | "1★★★Best!"`,
      'field-tile-2 | label=Field 2, 1 of 3 stars | role=button | state={"disabled":false} | "2★☆☆"',
      'field-tile-3 | label=Field 3, not cleared | role=button | state={"disabled":false} | "3Play"',
      'field-tile-4 | label=Field 4, locked | role=button | state={"disabled":true} | "4Locked"',
      'world-header-2 | label=World 2, Tall grass, 0 of 60 stars | role=header | "World 2 · Tall grass★ 0 / 60"',
      'world-header-3 | label=World 3, Mud, 0 of 60 stars | role=header | "World 3 · Mud★ 0 / 60"',
      'world-header-4 | label=World 4, Flowerbeds, 0 of 60 stars | role=header | "World 4 · Flowerbeds★ 0 / 60"',
      'world-header-5 | label=World 5, Two sheep, 0 of 60 stars | role=header | "World 5 · Two sheep★ 0 / 60"',
      // Added with sound and haptics; the lines above are as before.
      'sound-switch | label=Sound | role=switch | state={"checked":true} | "Sound: On"',
      'haptics-switch | label=Haptics | role=switch | state={"checked":true} | "Haptics: On"',
    ],
  },
  'shop, sheep': {
    words: '‹ BackShop300 coinsSheepFencePaddockClassic Wool✓EquippedBlack SheepBuy · 100Golden FleeceNeed 100 more',
    found: [
      'shop',
      'shop-back | label=Back | role=button | state={} | "‹ Back"',
      '- | role=header | "Shop"',
      'shop-coins | label=300 coins | "300 coins"',
      'shop-preview | label=Preview: Classic Wool, Timber Rail, Summer Pasture',
      '- | role=tablist',
      'shop-tab-sheep | label=Sheep | role=tab | state={"selected":true} | "Sheep"',
      'shop-tab-fence | label=Fence | role=tab | state={"selected":false} | "Fence"',
      'shop-tab-paddock | label=Paddock | role=tab | state={"selected":false} | "Paddock"',
      'shop-item-skin-classic | label=Classic Wool, equipped | role=button | state={"selected":false} | hint=Shows this look in the preview | "Classic Wool"',
      'shop-action-skin-classic | label=Equipped | "✓Equipped"',
      'shop-item-skin-black | label=Black Sheep, 100 coins | role=button | state={"selected":false} | hint=Shows this look in the preview | "Black Sheep"',
      'shop-action-skin-black | label=Buy · 100 | role=button | state={} | "Buy · 100"',
      'shop-item-skin-golden | label=Golden Fleece, 400 coins, need 100 more | role=button | state={"selected":false} | hint=Shows this look in the preview | "Golden Fleece"',
      'shop-action-skin-golden | label=Need 100 more | role=button | state={"disabled":true} | "Need 100 more"',
    ],
  },
  'shop, fence': {
    words: '‹ BackShop300 coinsSheepFencePaddockTimber Rail✓EquippedWhite PicketEquipHawthorn HedgeBuy · 250',
    found: [
      'shop',
      'shop-back | label=Back | role=button | state={} | "‹ Back"',
      '- | role=header | "Shop"',
      'shop-coins | label=300 coins | "300 coins"',
      'shop-preview | label=Preview: Classic Wool, Timber Rail, Summer Pasture',
      '- | role=tablist',
      'shop-tab-sheep | label=Sheep | role=tab | state={"selected":false} | "Sheep"',
      'shop-tab-fence | label=Fence | role=tab | state={"selected":true} | "Fence"',
      'shop-tab-paddock | label=Paddock | role=tab | state={"selected":false} | "Paddock"',
      'shop-item-fence-timber | label=Timber Rail, equipped | role=button | state={"selected":false} | hint=Shows this look in the preview | "Timber Rail"',
      'shop-action-fence-timber | label=Equipped | "✓Equipped"',
      'shop-item-fence-picket | label=White Picket, owned | role=button | state={"selected":false} | hint=Shows this look in the preview | "White Picket"',
      'shop-action-fence-picket | label=Equip | role=button | state={} | "Equip"',
      'shop-item-fence-hedge | label=Hawthorn Hedge, 250 coins | role=button | state={"selected":false} | hint=Shows this look in the preview | "Hawthorn Hedge"',
      'shop-action-fence-hedge | label=Buy · 250 | role=button | state={} | "Buy · 250"',
    ],
  },
  'shop, paddock': {
    words: '‹ BackShop300 coinsSheepFencePaddockSummer Pasture✓EquippedAutumn FieldBuy · 200Moonlit PastureNeed 50 more',
    found: [
      'shop',
      'shop-back | label=Back | role=button | state={} | "‹ Back"',
      '- | role=header | "Shop"',
      'shop-coins | label=300 coins | "300 coins"',
      'shop-preview | label=Preview: Classic Wool, Timber Rail, Summer Pasture',
      '- | role=tablist',
      'shop-tab-sheep | label=Sheep | role=tab | state={"selected":false} | "Sheep"',
      'shop-tab-fence | label=Fence | role=tab | state={"selected":false} | "Fence"',
      'shop-tab-paddock | label=Paddock | role=tab | state={"selected":true} | "Paddock"',
      'shop-item-paddock-summer | label=Summer Pasture, equipped | role=button | state={"selected":false} | hint=Shows this look in the preview | "Summer Pasture"',
      'shop-action-paddock-summer | label=Equipped | "✓Equipped"',
      'shop-item-paddock-autumn | label=Autumn Field, 200 coins | role=button | state={"selected":false} | hint=Shows this look in the preview | "Autumn Field"',
      'shop-action-paddock-autumn | label=Buy · 200 | role=button | state={} | "Buy · 200"',
      'shop-item-paddock-moonlit | label=Moonlit Pasture, 350 coins, need 50 more | role=button | state={"selected":false} | hint=Shows this look in the preview | "Moonlit Pasture"',
      'shop-action-paddock-moonlit | label=Need 50 more | role=button | state={"disabled":true} | "Need 50 more"',
    ],
  },
  'buy confirm': {
    words: 'Buy Black Sheep for 100 coins?Balance after: 200 coinsCancelBuy',
    found: [
      'shop-confirm-preview | label=Preview: Black Sheep, Timber Rail, Summer Pasture',
      'shop-confirm-question | "Buy Black Sheep for 100 coins?"',
      'shop-confirm-after | "Balance after: 200 coins"',
      'shop-confirm-cancel | label=Cancel | role=button | state={} | "Cancel"',
      'shop-confirm-buy | label=Buy | role=button | state={} | "Buy"',
    ],
  },
};

it.each(Object.keys(SCREENS))('%s: words, names and states are as before', (name) => {
  const root = SCREENS[name]();
  expect({ words: words(root), found: found(root) }).toEqual(BEFORE[name]);
});

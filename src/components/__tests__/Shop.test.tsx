/// <reference types="jest" />
/**
 * The Shop component and its confirm panel (coin-shop plan T5a: AC2, AC3, the
 * UI halves of AC4, AC5 and AC6, and the structure of AC8).
 *
 * What this models: the real `Shop`, `Board`, `Cell` and `Sheep` rendered with
 * `test-renderer`, a progress passed in as props, and `onBuy` / `onEquip` /
 * `onBack` as spies. Reanimated gets the same thin mock as Board.look.test.tsx;
 * safe-area insets are the library's zero mock. Not modelled: App applying the
 * purchase and saving (T5b, App.shop.test.tsx), real layout and pixels (Maestro
 * screenshots on the SE and the Pro Max).
 */
import { act } from 'react';
import { StyleSheet } from 'react-native';
import { createRoot } from 'test-renderer';
import type { Root, TestInstance } from 'test-renderer';

import { defaultProgress } from '../../play/progress';
import type { Progress } from '../../play/progress';
import { SHEEP_LOOKS } from '../../theme/cosmetics';
import { palette } from '../../theme/palette';
import { Shop } from '../Shop';

jest.mock('react-native-safe-area-context', () =>
  jest.requireActual('react-native-safe-area-context/jest/mock').default,
);
// jest.mock calls are hoisted above the imports by babel-jest. Same Reanimated
// 4.7.1 source paths as Sheep.runEnd.test.tsx.
jest.mock('react-native-worklets', () => jest.requireActual('react-native-worklets/src/mock'));
jest.mock('react-native-reanimated/src/mutables.native.ts', () =>
  jest.requireActual('react-native-reanimated/src/mutables.ts'),
);
jest.mock('react-native-reanimated', () => {
  const { View } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: { View },
    Easing: jest.requireActual('react-native-reanimated/src/Easing.ts').Easing,
    withTiming: jest.requireActual('react-native-reanimated/src/animation/timing.ts').withTiming,
    useSharedValue: jest.requireActual('react-native-reanimated/src/hook/useSharedValue.ts')
      .useSharedValue,
    useAnimatedStyle: () => ({}),
    withRepeat: jest.fn(() => 0),
    useReducedMotion: jest.fn(() => false),
    cancelAnimation: jest.fn(),
  };
});

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let onBuy: jest.Mock;
let onEquip: jest.Mock;
let onBack: jest.Mock;

const isHost = (n: TestInstance) => typeof n.type === 'string';
const query = (id: string) => root.container.queryAll((n) => n.props.testID === id && isHost(n));
const present = (id: string) => query(id).length > 0;

function byTestID(id: string): TestInstance {
  const found = query(id);
  if (found.length === 0) throw new Error(`no host element with testID ${id}`);
  return found[0];
}

function textOf(id: string): string {
  const parts: string[] = [];
  const walk = (n: TestInstance | string) => {
    if (typeof n === 'string') parts.push(n);
    else n.children.forEach(walk);
  };
  walk(byTestID(id));
  return parts.join('');
}

const label = (id: string): string => byTestID(id).props.accessibilityLabel;

/** Activates a button the way Pressability handles a click (target is the button itself). */
function press(id: string) {
  const host = byTestID(id);
  act(() => host.props.onClick({ currentTarget: host, target: host, nativeEvent: {} }));
}

/** The `shop-item-<id>` rows of the current tab, in screen order. */
const rowIds = () =>
  root.container
    .queryAll((n) => isHost(n) && typeof n.props.testID === 'string' && n.props.testID.startsWith('shop-item-'))
    .map((n) => (n.props.testID as string).slice('shop-item-'.length));

/** The preview sheep's wool colour (first child of the accessible sheep view). */
function previewWool(prefix = 'shop-preview-'): string {
  const sheep = byTestID(`${prefix}sheep`);
  const body = sheep.children.find((c): c is TestInstance => typeof c !== 'string')!;
  return StyleSheet.flatten(body.props.style).backgroundColor as string;
}

function progressWith(over: Partial<Progress>): Progress {
  return { ...defaultProgress(), ...over };
}

function render(progress: Progress) {
  act(() => root.render(<Shop progress={progress} onBuy={onBuy} onEquip={onEquip} onBack={onBack} />));
}

beforeEach(() => {
  jest.useFakeTimers();
  root = createRoot();
  onBuy = jest.fn();
  onEquip = jest.fn();
  onBack = jest.fn();
});

afterEach(() => {
  act(() => root.unmount());
  jest.useRealTimers();
});

describe('listing (AC2)', () => {
  it('shows the balance, the preview and three tabs with Sheep selected first', () => {
    render(progressWith({ coins: 300 }));
    expect(present('shop')).toBe(true);
    expect(textOf('shop-coins')).toBe('300 coins');
    expect(label('shop-coins')).toBe('300 coins');
    expect(present('shop-preview')).toBe(true);
    const tabs = ['sheep', 'fence', 'paddock'].map((k) => byTestID(`shop-tab-${k}`));
    expect(tabs.map((t) => t.props.accessibilityRole)).toEqual(['tab', 'tab', 'tab']);
    expect(tabs.map((t) => t.props.accessibilityState?.selected)).toEqual([true, false, false]);
    expect(tabs.map((t) => t.props.accessibilityLabel)).toEqual(['Sheep', 'Fence', 'Paddock']);
  });

  it('each tab lists its items, starter first, then by price', () => {
    render(progressWith({ coins: 300 }));
    expect(rowIds()).toEqual(['skin-classic', 'skin-black', 'skin-golden']);
    press('shop-tab-fence');
    expect(byTestID('shop-tab-fence').props.accessibilityState.selected).toBe(true);
    expect(byTestID('shop-tab-sheep').props.accessibilityState.selected).toBe(false);
    expect(rowIds()).toEqual(['fence-timber', 'fence-picket', 'fence-hedge']);
    press('shop-tab-paddock');
    expect(rowIds()).toEqual(['paddock-summer', 'paddock-autumn', 'paddock-moonlit']);
  });

  it('labels and action texts for equipped, owned, buy and need', () => {
    render(progressWith({ coins: 300, spent: 100, owned: ['skin-black'] }));
    expect(label('shop-item-skin-classic')).toBe('Classic Wool, equipped');
    expect(textOf('shop-action-skin-classic')).toBe('✓Equipped');
    expect(label('shop-action-skin-classic')).toBe('Equipped');
    expect(label('shop-item-skin-black')).toBe('Black Sheep, owned');
    expect(textOf('shop-action-skin-black')).toBe('Equip');
    expect(label('shop-item-skin-golden')).toBe('Golden Fleece, 400 coins, need 100 more');
    expect(textOf('shop-action-skin-golden')).toBe('Need 100 more');
    press('shop-tab-fence');
    expect(label('shop-item-fence-hedge')).toBe('Hawthorn Hedge, 250 coins');
    expect(textOf('shop-action-fence-hedge')).toBe('Buy · 250');
    expect(byTestID('shop-action-fence-hedge').props.accessibilityRole).toBe('button');
  });

  it('rows and their actions are siblings, not nested (iOS accessibility)', () => {
    render(progressWith({ coins: 300 }));
    const row = byTestID('shop-item-skin-black');
    const action = byTestID('shop-action-skin-black');
    for (let p = action.parent; p; p = p.parent) expect(p).not.toBe(row);
    expect(row.props.accessibilityRole).toBe('button');
  });
});

describe('try-on (AC3)', () => {
  it('tapping a row shows that look in the preview and calls nothing', () => {
    render(progressWith({ coins: 300 }));
    expect(label('shop-preview')).toBe('Preview: Classic Wool, Timber Rail, Summer Pasture');
    expect(previewWool()).toBe(palette.wool);
    press('shop-item-skin-black');
    expect(label('shop-preview')).toBe('Preview: Black Sheep, Timber Rail, Summer Pasture');
    expect(previewWool()).toBe(SHEEP_LOOKS['skin-black'].wool);
    expect(onBuy).not.toHaveBeenCalled();
    expect(onEquip).not.toHaveBeenCalled();
    expect(textOf('shop-coins')).toBe('300 coins');
    expect(label('shop-item-skin-classic')).toBe('Classic Wool, equipped');
  });

  it('an unaffordable row can still be tried on', () => {
    render(progressWith({ coins: 0 }));
    press('shop-item-skin-golden');
    expect(label('shop-preview')).toBe('Preview: Golden Fleece, Timber Rail, Summer Pasture');
  });

  it('switching tab resets the preview to the equipped looks', () => {
    render(progressWith({ coins: 300 }));
    press('shop-item-skin-black');
    press('shop-tab-fence');
    expect(label('shop-preview')).toBe('Preview: Classic Wool, Timber Rail, Summer Pasture');
    expect(previewWool()).toBe(palette.wool);
  });

  it('leaving the Shop (unmount) and coming back shows the equipped looks on the Sheep tab', () => {
    render(progressWith({ coins: 300 }));
    press('shop-tab-paddock');
    press('shop-item-paddock-moonlit');
    act(() => root.unmount());
    root = createRoot();
    render(progressWith({ coins: 300 }));
    expect(label('shop-preview')).toBe('Preview: Classic Wool, Timber Rail, Summer Pasture');
    expect(byTestID('shop-tab-sheep').props.accessibilityState.selected).toBe(true);
  });

  it('back calls onBack', () => {
    render(progressWith({ coins: 300 }));
    press('shop-back');
    expect(onBack).toHaveBeenCalledTimes(1);
  });
});

describe('buying (AC4, UI half)', () => {
  it('Buy opens the confirm panel with the question, the balance after and the look', () => {
    render(progressWith({ coins: 300 }));
    expect(present('shop-confirm')).toBe(false);
    press('shop-action-skin-black');
    expect(present('shop-confirm')).toBe(true);
    expect(textOf('shop-confirm-question')).toBe('Buy Black Sheep for 100 coins?');
    expect(textOf('shop-confirm-after')).toBe('Balance after: 200 coins');
    expect(label('shop-confirm-preview')).toBe('Preview: Black Sheep, Timber Rail, Summer Pasture');
    expect(previewWool('shop-confirm-preview-')).toBe(SHEEP_LOOKS['skin-black'].wool);
    // The main preview tries the look on too.
    expect(label('shop-preview')).toBe('Preview: Black Sheep, Timber Rail, Summer Pasture');
    expect(onBuy).not.toHaveBeenCalled();
  });

  it('Cancel closes the panel and buys nothing', () => {
    render(progressWith({ coins: 300 }));
    press('shop-action-skin-black');
    press('shop-confirm-cancel');
    expect(present('shop-confirm')).toBe(false);
    expect(onBuy).not.toHaveBeenCalled();
    expect(onEquip).not.toHaveBeenCalled();
  });

  it('Buy calls onBuy with the id once and closes the panel', () => {
    render(progressWith({ coins: 300 }));
    press('shop-action-skin-black');
    press('shop-confirm-buy');
    expect(onBuy).toHaveBeenCalledTimes(1);
    expect(onBuy).toHaveBeenCalledWith('skin-black');
    expect(present('shop-confirm')).toBe(false);
  });

  it('while the panel is open, the Shop behind it is hidden from accessibility', () => {
    render(progressWith({ coins: 300 }));
    const content = byTestID('shop-back').parent!.parent!;
    expect(content.props.accessibilityElementsHidden).toBe(false);
    press('shop-action-skin-black');
    expect(content.props.accessibilityElementsHidden).toBe(true);
    expect(content.props.importantForAccessibility).toBe('no-hide-descendants');
  });
});

describe('insufficient coins (AC5)', () => {
  it('the action is disabled, reads "Need N more" and opens nothing', () => {
    render(progressWith({ coins: 300 }));
    const action = byTestID('shop-action-skin-golden');
    expect(action.props.accessibilityState?.disabled).toBe(true);
    expect(textOf('shop-action-skin-golden')).toBe('Need 100 more');
    press('shop-action-skin-golden');
    expect(present('shop-confirm')).toBe(false);
    expect(onBuy).not.toHaveBeenCalled();
    expect(onEquip).not.toHaveBeenCalled();
  });
});

describe('equipping (AC6, UI half)', () => {
  it('an owned look shows Equip and equips into its slot', () => {
    render(progressWith({ coins: 0, spent: 100, owned: ['skin-black'] }));
    press('shop-action-skin-black');
    expect(onEquip).toHaveBeenCalledTimes(1);
    expect(onEquip).toHaveBeenCalledWith('sheep-skin', 'skin-black');
    expect(onBuy).not.toHaveBeenCalled();
    expect(present('shop-confirm')).toBe(false);
  });

  it('a starter shows Equip when another look is equipped, and equips', () => {
    render(
      progressWith({
        spent: 250,
        owned: ['fence-hedge'],
        equipped: { ...defaultProgress().equipped, fence: 'fence-hedge' },
      }),
    );
    press('shop-tab-fence');
    expect(textOf('shop-action-fence-timber')).toBe('Equip');
    expect(textOf('shop-action-fence-hedge')).toBe('✓Equipped');
    press('shop-action-fence-timber');
    expect(onEquip).toHaveBeenCalledWith('fence', 'fence-timber');
  });

  it('the equipped look shows in the preview without a try-on', () => {
    render(
      progressWith({
        spent: 100,
        owned: ['skin-black'],
        equipped: { ...defaultProgress().equipped, 'sheep-skin': 'skin-black' },
      }),
    );
    expect(label('shop-preview')).toBe('Preview: Black Sheep, Timber Rail, Summer Pasture');
    expect(previewWool()).toBe(SHEEP_LOOKS['skin-black'].wool);
  });
});

describe('structure and accessibility (AC8)', () => {
  it('the Shop and the confirm panel are modal for VoiceOver', () => {
    render(progressWith({ coins: 300 }));
    expect(byTestID('shop').props.accessibilityViewIsModal).toBe(true);
    press('shop-action-skin-black');
    expect(byTestID('shop-confirm').props.accessibilityViewIsModal).toBe(true);
  });

  it('preview ids carry their own prefixes; no field screen id appears', () => {
    render(progressWith({ coins: 300 }));
    press('shop-action-skin-black');
    const ids = root.container
      .queryAll((n) => isHost(n) && typeof n.props.testID === 'string')
      .map((n) => n.props.testID as string);
    expect(ids.filter((id) => /^(cell-|sheep-|board$)/.test(id))).toEqual([]);
    const main = ids.filter((id) => id.startsWith('shop-preview-'));
    const confirm = ids.filter((id) => id.startsWith('shop-confirm-preview-'));
    // 12 cells, the sheep and the board in each preview.
    expect(main).toHaveLength(14);
    expect(confirm).toHaveLength(14);
    expect(main).toContain('shop-preview-sheep');
    expect(main).toContain('shop-preview-board');
    expect(confirm).toContain('shop-confirm-preview-sheep');
  });

  it('each preview is one accessible element, so its cells are hidden behind its label', () => {
    render(progressWith({ coins: 300 }));
    const preview = byTestID('shop-preview');
    expect(preview.props.accessible).toBe(true);
    const cell = byTestID('shop-preview-cell-0-0');
    let inside = false;
    for (let p = cell.parent; p; p = p.parent) if (p === preview) inside = true;
    expect(inside).toBe(true);
  });

  it('the Shop has no ScrollView (it fits an iPhone SE)', () => {
    render(progressWith({ coins: 300 }));
    expect(root.container.queryAll((n) => n.type === 'RCTScrollView')).toHaveLength(0);
  });
});

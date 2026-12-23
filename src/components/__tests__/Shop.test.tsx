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

import { FENCE_REACH, fenceLayout, fenceSwatch } from '../../play/fenceArt';
import type { FenceId } from '../../play/fenceArt';
import { defaultProgress } from '../../play/progress';
import type { Progress } from '../../play/progress';
import { PADDOCK_LOOKS } from '../../theme/cosmetics';
import { textOf as textIn } from '../__testutils__/glyphs';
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

/** The tick is a picture; it reads as the character it was. */
const textOf = (id: string): string => textIn(byTestID(id));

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

/** Whether a picture shows: neither it nor a view around it is hidden. */
const shows = (image: TestInstance) => {
  for (let n: TestInstance | null = image; n; n = n.parent) {
    if (StyleSheet.flatten(n.props.style)?.opacity === 0) return false;
  }
  return true;
};
/** The sheep pictures shown inside a view, back to front. */
const sheepIn = (n: TestInstance) =>
  n
    .queryAll((c) => ([c.props.source].flat()[0] as { testUri?: string } | undefined)?.testUri?.includes('assets/sheep/') === true)
    .filter(shows);
const sheepFilesIn = (n: TestInstance) =>
  sheepIn(n).map(
    (c) => ([c.props.source].flat()[0] as { testUri: string }).testUri.split('assets/sheep/')[1],
  );

/** The pictures of a preview's sheep: its shadow, body and head. */
const previewSheep = (prefix = 'shop-preview-') => sheepFilesIn(byTestID(`${prefix}sheep`).parent!);
const halfFull = (fleece: string) => [
  'shadow-half.png',
  `${fleece}-half-body.png`,
  `${fleece}-half-head.png`,
];

/** Every mirror or scale on a picture and the views around it. */
const scalesOn = (image: TestInstance) => {
  const scales: number[] = [];
  for (let n: TestInstance | null = image; n; n = n.parent) {
    const transform = (StyleSheet.flatten(n.props.style)?.transform ?? []) as Record<string, number>[];
    for (const t of transform) if ('scaleX' in t) scales.push(t.scaleX);
  }
  return scales;
};

/** The picture files a cell shows, bottom first. */
const tileFiles = (cell: TestInstance) =>
  cell
    .queryAll((n) => n.props.source !== undefined)
    .map((n) => ([n.props.source].flat()[0] as { testUri: string }).testUri.split('assets/tiles/')[1]);

/** The preview's 12 cells in one paddock, row by row, as `cell-x-y` and its pictures. */
const previewFiles = (paddock: string) => [
  ['cell-0-0', `${paddock}-grass-0.png`],
  ['cell-1-0', `${paddock}-tall-0.png`],
  ['cell-2-0', `${paddock}-soil-2.png`],
  ['cell-3-0', `${paddock}-soil-0.png`, 'rock-1.png'],
  ['cell-0-1', `${paddock}-grass-2.png`],
  ['cell-1-1', `${paddock}-soil-1.png`],
  ['cell-2-1', `${paddock}-soil-0.png`, 'mud.png'],
  ['cell-3-1', `${paddock}-grass-2.png`],
  ['cell-0-2', `${paddock}-soil-2.png`],
  ['cell-1-2', `${paddock}-grass-2.png`],
  ['cell-2-2', `${paddock}-tall-0.png`],
  ['cell-3-2', `${paddock}-soil-1.png`],
];
const shownFiles = (prefix: string) =>
  previewFiles('').map(([cell]) => [cell, ...tileFiles(byTestID(`${prefix}${cell}`))]);

/** testID and label of every element that has a testID, in tree order. */
const identities = () =>
  root.container
    .queryAll((n) => isHost(n) && typeof n.props.testID === 'string')
    .map((n) => [n.props.testID, n.props.accessibilityLabel ?? null]);

/**
 * What the Shop with 300 coins had before the tiles were drawn (AC12): the part
 * above the rows, the same on every tab, then each tab's rows.
 */
const TOP_IDENTITIES = [
  ['shop', null],
  ['shop-back', 'Back'],
  ['shop-coins', '300 coins'],
  ['shop-preview', 'Preview: Classic Wool, Timber Rail, Summer Pasture'],
  ['shop-preview-board', null],
  ['shop-preview-cell-0-0', 'grass, column 1, row 1'],
  ['shop-preview-cell-1-0', 'tall grass, column 2, row 1'],
  ['shop-preview-cell-2-0', 'soil, column 3, row 1'],
  ['shop-preview-cell-3-0', 'rock, column 4, row 1'],
  ['shop-preview-cell-0-1', 'grass, column 1, row 2'],
  ['shop-preview-cell-1-1', 'soil, column 2, row 2'],
  ['shop-preview-cell-2-1', 'mud, column 3, row 2'],
  ['shop-preview-cell-3-1', 'grass, column 4, row 2'],
  ['shop-preview-cell-0-2', 'soil, column 1, row 3'],
  ['shop-preview-cell-1-2', 'grass, column 2, row 3'],
  ['shop-preview-cell-2-2', 'tall grass, column 3, row 3'],
  ['shop-preview-cell-3-2', 'soil, column 4, row 3'],
  ['shop-preview-sheep', 'Sheep, column 2, row 2'],
  ['shop-tab-sheep', 'Sheep'],
  ['shop-tab-fence', 'Fence'],
  ['shop-tab-paddock', 'Paddock'],
];
const ROW_IDENTITIES = {
  sheep: [
    ['shop-item-skin-classic', 'Classic Wool, equipped'],
    ['shop-action-skin-classic', 'Equipped'],
    ['shop-item-skin-black', 'Black Sheep, 100 coins'],
    ['shop-action-skin-black', 'Buy · 100'],
    ['shop-item-skin-golden', 'Golden Fleece, 400 coins, need 100 more'],
    ['shop-action-skin-golden', 'Need 100 more'],
  ],
  fence: [
    ['shop-item-fence-timber', 'Timber Rail, equipped'],
    ['shop-action-fence-timber', 'Equipped'],
    ['shop-item-fence-picket', 'White Picket, 150 coins'],
    ['shop-action-fence-picket', 'Buy · 150'],
    ['shop-item-fence-hedge', 'Hawthorn Hedge, 250 coins'],
    ['shop-action-fence-hedge', 'Buy · 250'],
  ],
  paddock: [
    ['shop-item-paddock-summer', 'Summer Pasture, equipped'],
    ['shop-action-paddock-summer', 'Equipped'],
    ['shop-item-paddock-autumn', 'Autumn Field, 200 coins'],
    ['shop-action-paddock-autumn', 'Buy · 200'],
    ['shop-item-paddock-moonlit', 'Moonlit Pasture, 350 coins, need 50 more'],
    ['shop-action-paddock-moonlit', 'Need 50 more'],
  ],
};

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
    expect(previewSheep()).toEqual(halfFull('classic'));
    press('shop-item-skin-black');
    expect(label('shop-preview')).toBe('Preview: Black Sheep, Timber Rail, Summer Pasture');
    expect(previewSheep()).toEqual(halfFull('black'));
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
    expect(previewSheep()).toEqual(halfFull('classic'));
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
    expect(previewSheep('shop-confirm-preview-')).toEqual(halfFull('black'));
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
    const content = byTestID('shop').children[0] as TestInstance;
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
    expect(previewSheep()).toEqual(halfFull('black'));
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

describe('drawn sheep (D10, AC1, AC19)', () => {
  it('both previews show the half-full sheep facing left, in the fleece being bought', () => {
    render(progressWith({ coins: 500 }));
    expect(previewSheep()).toEqual(halfFull('classic'));
    press('shop-action-skin-golden');
    for (const prefix of ['shop-preview-', 'shop-confirm-preview-']) {
      expect(previewSheep(prefix)).toEqual(halfFull('golden'));
      for (const image of sheepIn(byTestID(`${prefix}sheep`).parent!)) {
        expect(scalesOn(image)).toEqual([1]);
      }
    }
  });

  it('each sheep swatch shows its half-full sheep facing left, on a 32 pt grass square', () => {
    render(progressWith({ coins: 300 }));
    for (const fleece of ['classic', 'black', 'golden']) {
      const row = byTestID(`shop-item-skin-${fleece}`);
      expect(sheepFilesIn(row)).toEqual(halfFull(fleece));
      const swatch = row.children[0] as TestInstance;
      expect(StyleSheet.flatten(swatch.props.style)).toMatchObject({ width: 32, height: 32 });
      for (const image of sheepIn(row)) {
        expect(image.parent === swatch).toBe(true);
        expect(scalesOn(image)).toEqual([]);
        const { left, top, width, height } = StyleSheet.flatten(image.props.style);
        // The 92 x 86 pt picture of a 76 pt cell, at 32 pt.
        const k = 32 / 76;
        expect([left, top, width, height]).toEqual([-8 * k, -4 * k, 92 * k, 86 * k]);
      }
    }
  });
});

describe('drawn tiles (D10)', () => {
  it('trying on Autumn Field shows the Autumn pictures, and leaving the tab the equipped ones (AC18)', () => {
    render(progressWith({ coins: 300 }));
    expect(shownFiles('shop-preview-')).toEqual(previewFiles('summer'));
    press('shop-tab-paddock');
    press('shop-item-paddock-autumn');
    expect(shownFiles('shop-preview-')).toEqual(previewFiles('autumn'));
    press('shop-tab-sheep');
    expect(shownFiles('shop-preview-')).toEqual(previewFiles('summer'));
  });

  it('the buy-confirm preview shows the pictures of the paddock being bought (AC18)', () => {
    render(progressWith({ coins: 300 }));
    press('shop-tab-paddock');
    press('shop-action-paddock-autumn');
    expect(shownFiles('shop-confirm-preview-')).toEqual(previewFiles('autumn'));
  });

  it('each paddock swatch has its grass, tall grass and soil colours (AC18)', () => {
    render(progressWith({ coins: 300 }));
    press('shop-tab-paddock');
    const hosts = (n: TestInstance) =>
      n.children.filter((c): c is TestInstance => typeof c !== 'string');
    for (const id of ['paddock-summer', 'paddock-autumn', 'paddock-moonlit']) {
      const stripes = hosts(hosts(byTestID(`shop-item-${id}`))[0]);
      const { grass, tall, soil } = PADDOCK_LOOKS[id];
      expect(stripes.map((s) => StyleSheet.flatten(s.props.style).backgroundColor)).toEqual([
        grass,
        tall,
        soil,
      ]);
    }
  });

  it.each(['sheep', 'fence', 'paddock'] as const)(
    'the %s tab has the same testIDs and labels in the same order as before (AC12)',
    (tab) => {
      render(progressWith({ coins: 300 }));
      press(`shop-tab-${tab}`);
      expect(identities()).toEqual([...TOP_IDENTITIES, ...ROW_IDENTITIES[tab]]);
    },
  );
});

describe('drawn fences (D10, art run 3)', () => {
  const FENCES: readonly FenceId[] = ['fence-timber', 'fence-picket', 'fence-hedge'];
  const fenceFiles = (n: TestInstance) =>
    n
      .queryAll((c) => c.props.source !== undefined)
      .map((c) => ([c.props.source].flat()[0] as { testUri: string }).testUri.split('assets/fences/')[1])
      .filter((file) => file !== undefined);
  const flat = (n: TestInstance) => StyleSheet.flatten(n.props.style);
  /** The whole fence round the 4 x 3 preview, far layer first. */
  const expected = (id: FenceId, cell: number) => {
    const { back, front } = fenceLayout(id, 4 * cell, 3 * cell, 2);
    return [...back, ...front].map((p) => `${p.part}.png`);
  };
  /** Cells as they were before the fence was drawn, for Jest's 750 x 1334 pt window. */
  const [CELL, CONFIRM_CELL] = [64, 45];

  it('trying a fence on shows all of it round the preview, and leaving the tab the equipped one (AC18)', () => {
    render(progressWith({ coins: 300 }));
    const board = () => fenceFiles(byTestID('shop-preview-board'));
    expect(board()).toEqual(expected('fence-timber', CELL));
    press('shop-tab-fence');
    for (const id of FENCES) {
      press(`shop-item-${id}`);
      expect(board()).toEqual(expected(id, CELL));
    }
    press('shop-tab-sheep');
    expect(board()).toEqual(expected('fence-timber', CELL));
  });

  it('the buy-confirm preview shows the fence being bought (AC18)', () => {
    render(progressWith({ coins: 300 }));
    press('shop-tab-fence');
    press('shop-action-fence-hedge');
    expect(fenceFiles(byTestID('shop-confirm-preview-board'))).toEqual(expected('fence-hedge', CONFIRM_CELL));
  });

  it('the whole fence shows: both previews leave its reach clear, clip nothing and keep their cells (AC18)', () => {
    render(progressWith({ coins: 300 }));
    press('shop-action-skin-black');
    for (const [prefix, cell] of [
      ['shop-preview', CELL],
      ['shop-confirm-preview', CONFIRM_CELL],
    ] as const) {
      const board = byTestID(`${prefix}-board`);
      const { padding, width, height } = flat(board);
      expect({ width, height }).toEqual({ width: 4 * cell + 12, height: 3 * cell + 12 });
      expect(flat(byTestID(`${prefix}-cell-0-0`))).toMatchObject({ width: cell, height: cell });
      const around = flat(byTestID(prefix)).paddingVertical as number;
      expect(around + (padding as number)).toBeGreaterThanOrEqual(FENCE_REACH.end);
      for (let n: TestInstance | null = board; n; n = n.parent) {
        expect(flat(n)?.overflow).not.toBe('hidden');
      }
    }
  });

  it('each fence row shows a piece of its own fence in a clipped 32 pt square (AC20)', () => {
    render(progressWith({ coins: 300 }));
    press('shop-tab-fence');
    for (const id of FENCES) {
      const row = byTestID(`shop-item-${id}`);
      const swatch = row.children[0] as TestInstance;
      expect(flat(swatch)).toEqual({
        width: 32,
        height: 32,
        borderRadius: 8,
        overflow: 'hidden',
        backgroundColor: '#5d9b43',
        pointerEvents: 'none',
      });
      expect(fenceFiles(swatch)).toEqual(fenceSwatch(id, 32).map((p) => `${p.part}.png`));
    }
  });
});

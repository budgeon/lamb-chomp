/// <reference types="jest" />
/**
 * App with the Shop (coin-shop plan T5b): the coin pill and the Shop overlay
 * (AC1, AC8), buying and equipping through App's single progress (the App
 * halves of AC4 and AC6), the equipped looks reaching the field (AC7), a clear
 * and a purchase in one session both persisting (AC20), and a read-only save
 * (spec 2.5).
 *
 * What this models: the real App, FieldScreen, FieldList, Shop, Board, Cell,
 * session reducer and RNGH v3 paddock gesture pipeline, with the save file
 * replaced by a real `createProgressStore` over an in-memory IO (harness copied
 * from App.progress.test.tsx). Sheep is a plain view that records its props, and
 * each run is ended by hand. What it cannot model: the run animation, native
 * hit-testing (that the overlays keep touches off the paddock), real layout,
 * pixels and the real file. Maestro covers those on device (T6).
 */
import 'react-native-gesture-handler/jestSetup';

import { readFileSync } from 'fs';
import { join } from 'path';
import { act } from 'react';
import { Settings } from 'react-native';
import { createRoot } from 'test-renderer';
import type { Root, TestInstance } from 'test-renderer';
import type { TouchData, useManualGesture as UseManualGesture } from 'react-native-gesture-handler';
import { createGestureController } from 'react-native-gesture-handler/jest-utils';

import App from '../../../App';
import { LEVELS, solve } from '../../game';
import type { Dir } from '../../game';
import { defaultProgress, parseProgress, serializeProgress } from '../../play/progress';
import type { Progress } from '../../play/progress';
import type { Run } from '../../play/session';
import { SHEEP_LOOKS, STARTER_LOOK } from '../../theme/cosmetics';
import type { SheepLook } from '../../theme/cosmetics';

// jest-expo registers no native SettingsManager, so `Settings` (Settings.ios.js)
// can't load. Give it an empty NSUserDefaults; each test then stubs `Settings.get`.
jest.mock('react-native/Libraries/Settings/NativeSettingsManager', () => ({
  __esModule: true,
  default: { getConstants: () => ({ settings: {} }), setValues: jest.fn(), deleteValues: jest.fn() },
}));

// The fonts are ready on the first render.
jest.mock('../../theme/useInkFonts');

// The real SafeAreaProvider renders nothing until it has native window metrics.
jest.mock('react-native-safe-area-context', () =>
  jest.requireActual('react-native-safe-area-context/jest/mock').default,
);

// The save file: a fresh store per test over `mockFile`, so `expo-file-system`
// never loads. The getter is read when App uses the store, after beforeEach.
const mockFile: { text: string | null; writes: string[]; store: unknown } = {
  text: null,
  writes: [],
  store: null,
};
jest.mock('../../save/settingsFile');
jest.mock('../../save/progressFile', () => ({
  get progressStore() {
    return mockFile.store;
  },
}));

// Capture the paddock gesture FieldScreen creates, without changing it (as in
// App.progress.test.tsx; the test sends the FAILED state itself).
const mockGestureStateManager = { activate: jest.fn(), deactivate: jest.fn(), fail: jest.fn() };
let capturedPan: ReturnType<typeof UseManualGesture> | null = null;
jest.mock('react-native-gesture-handler', () => {
  const actual = jest.requireActual('react-native-gesture-handler');
  const useManualGesture = (config: unknown) => {
    const g = actual.useManualGesture(config) as ReturnType<typeof UseManualGesture>;
    capturedPan = g;
    return g;
  };
  return new Proxy(actual, {
    get: (target, key) =>
      key === 'useManualGesture'
        ? useManualGesture
        : key === 'GestureStateManager'
          ? mockGestureStateManager
          : target[key],
  });
});

// Every sheep by testID (the field's `sheep-0` and the Shop previews' sheep):
// its latest run, end callback and skin.
const mockSheep: Record<string, { run: Run | null; onRunEnd: (id: number) => void; skin: SheepLook }> =
  {};
// The finish's Jest stand-in (Reduce Motion on by default: the card shows at once).
jest.mock('../Finish');
jest.mock('../TilePops');
jest.mock('../Sheep', () => {
  const { View } = jest.requireActual('react-native');
  return {
    Sheep: ({
      view,
      run,
      onRunEnd,
      skin,
    }: {
      view: { testID: string; label: string };
      run: Run | null;
      onRunEnd: (id: number) => void;
      skin: SheepLook;
    }) => {
      mockSheep[view.testID] = { run, onRunEnd, skin };
      return <View testID={view.testID} accessibilityLabel={view.label} />;
    },
  };
});

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;

function queryTestID(id: string, under?: TestInstance): TestInstance[] {
  return (under ?? root.container).queryAll((n) => n.props.testID === id);
}

function byTestID(id: string): TestInstance {
  const found = queryTestID(id);
  if (found.length === 0) throw new Error(`no element with testID ${id}`);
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
const present = (id: string) => queryTestID(id).length > 0;
/** The picture files a cell shows, bottom first. */
const tileFiles = (cell: TestInstance) =>
  cell
    .queryAll((n) => n.props.source !== undefined)
    .map((n) => ([n.props.source].flat()[0] as { testUri: string }).testUri.split('assets/tiles/')[1]);

// TouchEventType values from RNGH: DOWN 1, MOVE 2, UP 3.
const TOUCHES_DOWN = 1;
const TOUCHES_MOVE = 2;
const TOUCHES_UP = 3;

function finger(id: number, absoluteX: number, absoluteY: number): TouchData {
  return { id, x: absoluteX, y: absoluteY, absoluteX, absoluteY };
}

function touches(eventType: number, changedTouches: TouchData[], allTouches: TouchData[]) {
  const handler = capturedPan!.detectorCallbacks.jsEventHandler as (e: unknown) => void;
  handler({
    handlerTag: capturedPan!.handlerTag,
    numberOfTouches: allTouches.length,
    state: 0,
    eventType,
    allTouches,
    changedTouches,
    pointerType: 0,
  });
}

const VECTOR: Record<Dir, [number, number]> = {
  up: [0, -1],
  down: [0, 1],
  left: [-1, 0],
  right: [1, 0],
};

/** A one-finger 40 pt swipe through the field screen's paddock gesture. */
function swipe(dir: Dir) {
  const [dx, dy] = VECTOR[dir];
  const pan = createGestureController(capturedPan!);
  const at = (d: number) => finger(0, 200 + dx * d, 300 + dy * d);
  act(() => {
    touches(TOUCHES_DOWN, [at(0)], [at(0)]);
    pan.begin();
    touches(TOUCHES_MOVE, [at(16)], [at(16)]);
    touches(TOUCHES_MOVE, [at(40)], [at(40)]);
    touches(TOUCHES_UP, [at(40)], [at(40)]);
    pan.fail();
  });
}

/** Ends the field sheep's run, as Sheep's animation callback would. */
function endRun() {
  const s = mockSheep['sheep-0'];
  if (!s?.run) throw new Error('no run to end');
  const run = s.run;
  act(() => s.onRunEnd(run.id));
}

const LETTER: Record<string, Dir> = { U: 'up', D: 'down', L: 'left', R: 'right' };

function play(moves: string) {
  for (const m of moves) {
    swipe(LETTER[m]);
    endRun();
  }
}

/** Activates a button the way Pressability handles a click (target is the button itself). */
function click(host: TestInstance) {
  host.props.onClick({ currentTarget: host, target: host, nativeEvent: {} });
}

function press(id: string) {
  const host = byTestID(id);
  act(() => click(host));
}

/** Gives the (newly mounted) paddock a size, so the board renders. */
function layoutPaddock() {
  act(() => {
    byTestID('paddock').props.onLayout({
      nativeEvent: { layout: { x: 0, y: 0, width: 375, height: 400 } },
    });
  });
}

/** Mounts App over a save holding `saved` (null: no file). */
function launch(saved: string | null) {
  mockFile.text = saved;
  jest.spyOn(Settings, 'get').mockImplementation(() => undefined);
  act(() => {
    root.render(<App />);
  });
  if (present('paddock')) layoutPaddock();
}

const savedProgress = (): Progress => parseProgress(mockFile.text).progress;

/** A v2 save with `coins`, no fields and the starters equipped, plus `extra`. */
const save = (coins: number, extra: Partial<Progress> = {}) =>
  serializeProgress({ ...defaultProgress(), coins, ...extra });

/** From the field screen: Fields, then the coin pill. */
function openShop() {
  press('fields-button');
  press('shop-button');
  expect(present('shop')).toBe(true);
}

/** From the Shop: its Back, then the list's Back, to the field. */
function backToField() {
  press('shop-back');
  press('field-list-back');
}

/** Buys `id` through the row action and the confirm panel's Buy. */
function buy(id: string) {
  press(`shop-action-${id}`);
  expect(present('shop-confirm')).toBe(true);
  press('shop-confirm-buy');
  expect(present('shop-confirm')).toBe(false);
}

/** testID and label of everything with a testID under the field view. */
function fieldIdentities(): [string, string | null][] {
  return byTestID('field-view')
    .queryAll((n) => typeof n.props.testID === 'string')
    .map((n) => [n.props.testID, n.props.accessibilityLabel ?? null]);
}

/** The field view's host cell `cell-x-y` (field 1, cell 0,0 is grass). */
function fieldCell(id: string): TestInstance {
  const found = queryTestID(id, byTestID('field-view')).filter((n) => typeof n.type === 'string');
  expect(found).toHaveLength(1);
  return found[0];
}

beforeEach(() => {
  capturedPan = null;
  for (const k of Object.keys(mockSheep)) delete mockSheep[k];
  mockFile.text = null;
  mockFile.writes = [];
  const { createProgressStore, SAVE_NAME } = jest.requireActual('../../save/progressStore');
  // Only progress.json is modelled: `writes` records each text that replaced it.
  let temp: string | null = null;
  mockFile.store = createProgressStore({
    read: (name: string) => (name === SAVE_NAME ? mockFile.text : null),
    write: (_name: string, text: string) => {
      temp = text;
    },
    replace: (_from: string, to: string) => {
      if (to === SAVE_NAME && temp !== null) {
        mockFile.writes.push(temp);
        mockFile.text = temp;
      }
      temp = null;
    },
    copy: () => {},
  });
  root = createRoot({ textComponentTypes: ['Text', 'RCTText'] });
});

afterEach(() => {
  act(() => root.unmount());
  jest.restoreAllMocks();
});

describe('the coin pill and the Shop overlay (AC1, AC8)', () => {
  it('shop-button opens the Shop; its Back returns to the list, and the list\'s Back to the same session', () => {
    launch(null);
    play('U');
    expect(textOf('moves-count')).toBe('1');
    const sheepAfterOne = label('sheep-0');
    const boardAfterOne = fieldIdentities();

    press('fields-button');
    // The pill: the balance text unchanged, and the button over it as a sibling.
    expect(textOf('coin-balance')).toBe('0 coins');
    expect(label('coin-balance')).toBe('0 coins');
    const button = byTestID('shop-button');
    expect(button.props.accessibilityRole).toBe('button');
    expect(button.props.accessibilityLabel).toBe('Shop, 0 coins');
    expect(queryTestID('coin-balance', button)).toHaveLength(0);

    press('shop-button');
    expect(present('shop')).toBe(true);
    expect(textOf('shop-coins')).toBe('0 coins');

    press('shop-back');
    expect(present('shop')).toBe(false);
    expect(present('field-list')).toBe(true);

    press('field-list-back');
    expect(present('field-list')).toBe(false);
    expect(textOf('field-title')).toBe('Field 1');
    expect(textOf('moves-count')).toBe('1');
    expect(label('sheep-0')).toBe(sheepAfterOne);
    expect(fieldIdentities()).toEqual(boardAfterOne);
    expect(mockFile.writes).toHaveLength(0);

    // And the field plays on.
    play('L');
    expect(textOf('moves-count')).toBe('2');
  });

  it('opening and closing the Shop does not remount the field list (its scroll position is kept)', () => {
    launch(null);
    press('fields-button');
    const list = byTestID('field-list');
    press('shop-button');
    expect(byTestID('field-list')).toBe(list);
    press('shop-back');
    expect(byTestID('field-list')).toBe(list);
  });

  it('while the Shop is open, the field list and the field view are hidden from accessibility', () => {
    launch(null);
    press('fields-button');
    expect(byTestID('field-list').props.accessibilityElementsHidden).toBe(false);
    press('shop-button');
    expect(byTestID('field-list').props.accessibilityElementsHidden).toBe(true);
    expect(byTestID('field-list').props.importantForAccessibility).toBe('no-hide-descendants');
    expect(byTestID('field-view').props.accessibilityElementsHidden).toBe(true);
    expect(byTestID('field-view').props.importantForAccessibility).toBe('no-hide-descendants');
    press('shop-back');
    expect(byTestID('field-list').props.accessibilityElementsHidden).toBe(false);
    expect(byTestID('field-view').props.accessibilityElementsHidden).toBe(true);
  });

  it('opening a field from the list closes the Shop state: the next list open shows the list, not the Shop', () => {
    launch(null);
    press('fields-button');
    press('shop-button');
    // On device the Shop covers the tiles (native hit-testing); the test renderer
    // has none, so this presses a tile with the Shop open to check the state rule.
    press('field-tile-1');
    expect(present('shop')).toBe(false);
    layoutPaddock();
    press('fields-button');
    expect(present('field-list')).toBe(true);
    expect(present('shop')).toBe(false);
  });
});

describe('buying and equipping through App (AC4, AC6)', () => {
  it('buying Black Sheep with 300 coins charges 100 once, updates both balances and writes the save', () => {
    launch(save(300));
    openShop();
    buy('skin-black');
    expect(textOf('shop-coins')).toBe('200 coins');
    expect(textOf('shop-action-skin-black')).toContain('Equipped');
    expect(mockFile.writes).toHaveLength(1);
    expect(savedProgress()).toEqual({
      ...defaultProgress(),
      coins: 200,
      spent: 100,
      owned: ['skin-black'],
      equipped: { ...defaultProgress().equipped, 'sheep-skin': 'skin-black' },
    });

    press('shop-back');
    expect(textOf('coin-balance')).toBe('200 coins');
    expect(label('shop-button')).toBe('Shop, 200 coins');
  });

  it('two quick taps on Buy charge once', () => {
    launch(save(300));
    openShop();
    press('shop-action-skin-black');
    const buyButton = byTestID('shop-confirm-buy');
    // Both taps land before React re-renders: the second still sees the open panel.
    act(() => {
      click(buyButton);
      click(buyButton);
    });
    expect(textOf('shop-coins')).toBe('200 coins');
    expect(savedProgress().coins).toBe(200);
    expect(savedProgress().spent).toBe(100);
    expect(mockFile.writes).toHaveLength(1);
  });

  it('cancel changes nothing and writes nothing', () => {
    launch(save(300));
    openShop();
    press('shop-action-skin-black');
    press('shop-confirm-cancel');
    expect(textOf('shop-coins')).toBe('300 coins');
    expect(mockFile.writes).toHaveLength(0);
  });

  it('equipping the starter back charges nothing, moves "Equipped" and writes once', () => {
    launch(
      save(50, {
        spent: 100,
        owned: ['skin-black'],
        equipped: { ...defaultProgress().equipped, 'sheep-skin': 'skin-black' },
      }),
    );
    openShop();
    expect(textOf('shop-action-skin-black')).toContain('Equipped');
    expect(textOf('shop-action-skin-classic')).toBe('Equip');

    press('shop-action-skin-classic');
    expect(textOf('shop-action-skin-classic')).toContain('Equipped');
    expect(textOf('shop-action-skin-black')).toBe('Equip');
    expect(textOf('shop-coins')).toBe('50 coins');
    expect(mockFile.writes).toHaveLength(1);
    expect(savedProgress().equipped['sheep-skin']).toBe('skin-classic');
    expect(savedProgress().coins).toBe(50);
    expect(savedProgress().owned).toEqual(['skin-black']);
  });
});

describe('equipped looks reach the field (AC7)', () => {
  it('after equipping Black Sheep and Moonlit Pasture, the field shows them; testIDs and labels are unchanged', () => {
    launch(save(0, { spent: 450, owned: ['paddock-moonlit', 'skin-black'] }));
    const starterIdentities = fieldIdentities();
    expect(mockSheep['sheep-0'].skin).toBe(STARTER_LOOK.sheep);
    expect(tileFiles(fieldCell('cell-0-0'))).toEqual(['summer-grass-0.png']);

    openShop();
    press('shop-action-skin-black');
    press('shop-tab-paddock');
    press('shop-action-paddock-moonlit');
    backToField();

    expect(mockSheep['sheep-0'].skin).toBe(SHEEP_LOOKS['skin-black']);
    expect(tileFiles(fieldCell('cell-0-0'))).toEqual(['moonlit-grass-0.png']);
    expect(fieldIdentities()).toEqual(starterIdentities);
    expect(mockFile.writes).toHaveLength(2);
  });
});

describe('a clear and a purchase in one session both persist (AC20)', () => {
  it('buy, then the run under the Shop clears: the save has the purchase and the +25', () => {
    launch(save(300));
    play('ULDR');
    swipe('up'); // the final run, still going
    expect(mockSheep['sheep-0'].run).not.toBeNull();

    openShop();
    buy('skin-black');
    backToField();
    endRun();

    expect(textOf('clear-coins')).toBe('+25 coins');
    expect(savedProgress()).toEqual({
      ...defaultProgress(),
      coins: 225,
      spent: 100,
      owned: ['skin-black'],
      equipped: { ...defaultProgress().equipped, 'sheep-skin': 'skin-black' },
      fields: { 'field-01': { stars: 3, badge: true, bestMoves: 5 } },
    });
  });

  it('clear, then buy: the save has the +25 and the purchase', () => {
    launch(save(300));
    play('ULDRU');
    expect(savedProgress().coins).toBe(325);

    press('clear-fields-button');
    press('shop-button');
    buy('skin-black');

    expect(savedProgress()).toEqual({
      ...defaultProgress(),
      coins: 225,
      spent: 100,
      owned: ['skin-black'],
      equipped: { ...defaultProgress().equipped, 'sheep-skin': 'skin-black' },
      fields: { 'field-01': { stars: 3, badge: true, bestMoves: 5 } },
    });
  });
});

describe('a read-only save (spec 2.5)', () => {
  it('a newer-version save: buying and equipping work in memory and nothing is written', () => {
    const v3 = readFileSync(join(__dirname, '../../play/__tests__/fixtures/progress-v3.json'), 'utf8');
    launch(v3);
    // Read-only loads as defaults: earn 100 coins in memory by clearing fields 1 to 4 at par.
    for (let i = 0; i < 4; i++) {
      const solution = solve(LEVELS[i])!.solution;
      expect(solution.every((m) => m.sheep === 0)).toBe(true);
      play(solution.map((m) => m.dir[0].toUpperCase()).join(''));
      expect(textOf('clear-coins')).toBe('+25 coins');
      if (i < 3) {
        press('next-field-button');
        layoutPaddock();
      }
    }

    press('clear-fields-button');
    expect(textOf('coin-balance')).toBe('100 coins');
    press('shop-button');
    buy('skin-black');
    expect(textOf('shop-coins')).toBe('0 coins');
    expect(textOf('shop-action-skin-black')).toContain('Equipped');
    press('shop-action-skin-classic');
    expect(textOf('shop-action-skin-classic')).toContain('Equipped');

    expect(mockFile.writes).toHaveLength(0);
    expect(mockFile.text).toBe(v3);
  });
});

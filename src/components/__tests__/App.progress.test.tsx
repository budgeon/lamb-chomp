/// <reference types="jest" />
/**
 * App with saved progress (AC7, AC10, AC11, and the App half of AC6/AC8): the
 * launch rule, Next, the field list (L1) over the field screen, and saving after
 * each clear.
 *
 * What this models: the real App, FieldScreen, FieldList, session reducer and
 * RNGH v3 paddock gesture pipeline (harness from FieldScreen.progress.test.tsx), with the
 * save file replaced by a real `createProgressStore` over an in-memory IO whose
 * starting text each test sets, and `Settings.get` stubbed for `startField`.
 * What it cannot model: the run animation (Sheep is a plain view and each run is
 * ended by hand), native hit-testing (that the list's overlay keeps touches off
 * the paddock; the `active` guard is what is proved here), real layout and the
 * real file. Maestro covers those on device.
 */
import 'react-native-gesture-handler/jestSetup';

import { act } from 'react';
import { Settings } from 'react-native';
import { createRoot } from 'test-renderer';
import type { Root, TestInstance } from 'test-renderer';
import type { TouchData, useManualGesture as UseManualGesture } from 'react-native-gesture-handler';
import { createGestureController } from 'react-native-gesture-handler/jest-utils';

import App from '../../../App';
import { LEVELS } from '../../game';
import { levelIndex } from '../../game/__testutils__/levels';
import type { Dir } from '../../game';
import { buildBoardView } from '../../play/boardView';
import { defaultProgress, parseProgress, serializeProgress } from '../../play/progress';
import type { Progress } from '../../play/progress';

import { initialSession } from '../../play/session';
import type { Run } from '../../play/session';
import { textOf as drawnTextOf } from '../__testutils__/glyphs';

/** 1-based field numbers (startField and titles) of the prototype fields used here, found by id. */
const F5_NUMBER = levelIndex('field-05') + 1;
const F6_NUMBER = levelIndex('field-06') + 1;
const F7_NUMBER = levelIndex('field-07') + 1;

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

// Capture the paddock gesture FieldScreen creates, without changing it. FieldScreen
// fails the gesture through GestureStateManager once no finger is down (the native
// Manual handler never ends on its own, spike G5). Jest has no native state setter,
// so the call is recorded here; the test sends the FAILED state itself (`pan.fail()`).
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

// The latest props Board gave sheep 0: its run (null when idle) and the end callback.
const mockSheep: { run: Run | null; onRunEnd: ((id: number) => void) | null } = {
  run: null,
  onRunEnd: null,
};
// The same for every sheep, by testID (two-sheep fields run sheep 1 too).
const mockSheepRuns: Record<string, { run: Run | null; onRunEnd: (id: number) => void }> = {};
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
    }: {
      view: { testID: string; label: string };
      run: Run | null;
      onRunEnd: (id: number) => void;
    }) => {
      if (view.testID === 'sheep-0') {
        mockSheep.run = run;
        mockSheep.onRunEnd = onRunEnd;
      }
      mockSheepRuns[view.testID] = { run, onRunEnd };
      return <View testID={view.testID} accessibilityLabel={view.label} />;
    },
  };
});

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;

function queryTestID(id: string): TestInstance[] {
  return root.container.queryAll((n) => n.props.testID === id);
}

function byTestID(id: string): TestInstance {
  const found = queryTestID(id);
  if (found.length === 0) throw new Error(`no element with testID ${id}`);
  return found[0];
}

/** The text of an element, with drawn stars read back as characters. */
const textOf = (id: string): string => drawnTextOf(byTestID(id));

const label = (id: string): string => byTestID(id).props.accessibilityLabel;
const present = (id: string) => queryTestID(id).length > 0;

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

function endRun() {
  const run = mockSheep.run;
  if (!run) throw new Error('no run to end');
  act(() => mockSheep.onRunEnd!(run.id));
}

const LETTER: Record<string, Dir> = { U: 'up', D: 'down', L: 'left', R: 'right' };

function play(moves: string) {
  for (const m of moves) {
    swipe(LETTER[m]);
    endRun();
  }
}

/** Activates a button the way Pressability handles a click (target is the button itself). */
function press(id: string) {
  const host = byTestID(id);
  act(() => host.props.onClick({ currentTarget: host, target: host, nativeEvent: {} }));
}

/** Gives the (newly mounted) paddock a size, so the board renders. */
function layoutPaddock() {
  act(() => {
    byTestID('paddock').props.onLayout({
      nativeEvent: { layout: { x: 0, y: 0, width: 375, height: 400 } },
    });
  });
}

/** Mounts App over a save holding `saved` (null: no file) with `startField` as given. */
function launch(saved: string | null, startField?: unknown) {
  mockFile.text = saved;
  jest.spyOn(Settings, 'get').mockImplementation((key: string) =>
    key === 'startField' ? startField : undefined,
  );
  act(() => {
    root.render(<App />);
  });
  if (present('paddock')) layoutPaddock();
}

const savedProgress = (): Progress => parseProgress(mockFile.text).progress;
const startLabel = (index: number) =>
  buildBoardView(initialSession(LEVELS[index]).game, 0).sheep[0].label;

const FIELD_1_CLEARED: Progress = {
  ...defaultProgress(),
  coins: 25,
  fields: { 'field-01': { stars: 3, badge: true, bestMoves: 5 } },
};

beforeEach(() => {
  capturedPan = null;
  mockSheep.run = null;
  mockSheep.onRunEnd = null;
  for (const k of Object.keys(mockSheepRuns)) delete mockSheepRuns[k];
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

describe('App launch (AC11)', () => {
  it('with no save, opens field 1', () => {
    launch(null);
    expect(textOf('field-title')).toBe('Field 1');
    expect(present('field-list')).toBe(false);
  });

  it('with field 1 cleared, opens field 2', () => {
    launch(serializeProgress(FIELD_1_CLEARED));
    expect(textOf('field-title')).toBe('Field 2');
    expect(textOf('moves-count')).toBe('0');
    expect(label('sheep-0')).toBe(startLabel(1));
  });

  it('with every field cleared, opens the field list (field 1 under it)', () => {
    const all: Progress = { ...defaultProgress(), coins: 0, fields: {} };
    for (const l of LEVELS) all.fields[l.id] = { stars: 1, badge: false, bestMoves: l.par * 4 };
    launch(serializeProgress(all));
    expect(present('field-list')).toBe(true);
    press('field-list-back');
    expect(present('field-list')).toBe(false);
    expect(textOf('field-title')).toBe('Field 1');
  });

  it('startField on field-05 with no save opens that locked field and writes nothing until a clear', () => {
    launch(null, F5_NUMBER);
    expect(textOf('field-title')).toBe(`Field ${F5_NUMBER}`);
    expect(textOf('moves-count')).toBe('0');
    play('U');
    expect(textOf('moves-count')).toBe('1');
    expect(mockFile.writes).toHaveLength(0);
    expect(mockFile.text).toBeNull();
  });
});

describe('App clear, save and Next (AC6, AC7, AC8)', () => {
  it('a clear is saved; Next opens field 2 with a fresh session', () => {
    launch(null);
    play('ULDRU');
    expect(textOf('clear-coins')).toBe('+25 coins');
    expect(mockFile.writes).toHaveLength(1);
    expect(savedProgress()).toEqual(FIELD_1_CLEARED);

    press('next-field-button');
    layoutPaddock();
    expect(textOf('field-title')).toBe('Field 2');
    expect(textOf('moves-count')).toBe('0');
    expect(present('field-cleared')).toBe(false);
    expect(label('sheep-0')).toBe(startLabel(1));
  });

  it('undo and the same clear again pays nothing; the saved coins stay 25', () => {
    launch(null);
    play('ULDRU');
    press('undo-button');
    play('U');
    expect(present('field-cleared')).toBe(true);
    expect(present('clear-coins')).toBe(false);
    expect(savedProgress()).toEqual(FIELD_1_CLEARED);
  });

  it('field-07 (via startField) cleared at par: Next opens w4-16, and the save records field-07', () => {
    launch(null, F7_NUMBER);
    play('LDRURDLRUDLD');
    expect(label('clear-stars')).toBe('3 of 3 stars');
    expect(present('clear-badge')).toBe(true);
    expect(savedProgress().fields).toEqual({ 'field-07': { stars: 3, badge: true, bestMoves: 12 } });

    press('next-field-button');
    layoutPaddock();
    expect(textOf('field-title')).toBe(`Field ${F7_NUMBER + 1}`);
    expect(levelIndex('w4-16')).toBe(F7_NUMBER); // w4-16 follows field-07 (World 4, slot 16)
    expect(textOf('moves-count')).toBe('0');
    expect(label('sheep-0')).toBe(startLabel(F7_NUMBER)); // fresh: the sheep is on its starting cell
    expect(textOf('star-targets')).toBe('3★ ≤ 17 · 2★ ≤ 20'); // par 14
  });
});

describe('App field list (AC10)', () => {
  it('opens from fields-button over a field in progress; locked tiles are disabled; swipes do nothing; Back keeps the session', () => {
    launch(null);
    play('U');
    expect(textOf('moves-count')).toBe('1');
    const sheepAfterOne = label('sheep-0');

    press('fields-button');
    expect(present('field-list')).toBe(true);
    expect(label('field-tile-1')).toBe('Field 1, not cleared');
    expect(byTestID('field-tile-1').props.accessibilityState).toMatchObject({ disabled: false });
    expect(label('field-tile-2')).toBe('Field 2, locked');
    expect(byTestID('field-tile-2').props.accessibilityState).toMatchObject({ disabled: true });
    expect(textOf('coin-balance')).toBe('0 coins');
    // The covered field screen is hidden from accessibility (Maestro, VoiceOver).
    expect(byTestID('field-view').props.accessibilityElementsHidden).toBe(true);
    expect(byTestID('field-view').props.importantForAccessibility).toBe('no-hide-descendants');

    // A locked tile does not open.
    press('field-tile-2');
    expect(present('field-list')).toBe(true);

    // A swipe reaching the paddock gesture while the list is open changes nothing.
    swipe('left');
    expect(mockSheep.run).toBeNull();
    expect(textOf('moves-count')).toBe('1');

    press('field-list-back');
    expect(present('field-list')).toBe(false);
    expect(textOf('field-title')).toBe('Field 1');
    expect(textOf('moves-count')).toBe('1');
    expect(label('sheep-0')).toBe(sheepAfterOne);
    expect(byTestID('field-view').props.accessibilityElementsHidden).toBe(false);

    // And the field plays on after Back.
    play('L');
    expect(textOf('moves-count')).toBe('2');
  });

  it('with field 1 saved: tile labels and coins come from the save, and an open tile opens its field', () => {
    launch(serializeProgress(FIELD_1_CLEARED));
    press('fields-button');
    expect(label('field-tile-1')).toBe("Field 1, 3 of 3 stars, shepherd's best");
    expect(label('field-tile-2')).toBe('Field 2, not cleared');
    expect(byTestID('field-tile-2').props.accessibilityState).toMatchObject({ disabled: false });
    expect(label('field-tile-3')).toBe('Field 3, locked');
    expect(label('coin-balance')).toBe('25 coins');
    expect(textOf('coin-balance')).toBe('25 coins');

    press('field-tile-1');
    layoutPaddock();
    expect(present('field-list')).toBe(false);
    expect(textOf('field-title')).toBe('Field 1');
    expect(textOf('moves-count')).toBe('0');
  });

  it("the card's Fields button opens the list, which shows the new clear and coins", () => {
    launch(null);
    play('ULDRU');
    press('clear-fields-button');
    expect(label('field-tile-1')).toBe("Field 1, 3 of 3 stars, shepherd's best");
    expect(label('field-tile-2')).toBe('Field 2, not cleared');
    expect(textOf('coin-balance')).toBe('25 coins');
  });

  it("tapping the current field's tile restarts it with a fresh session", () => {
    launch(null);
    play('UL');
    expect(textOf('moves-count')).toBe('2');
    press('fields-button');
    press('field-tile-1');
    layoutPaddock();
    expect(present('field-list')).toBe(false);
    expect(textOf('moves-count')).toBe('0');
    expect(label('sheep-0')).toBe(startLabel(0));
  });

  it('nothing is written by opening the list or tiles', () => {
    launch(serializeProgress(FIELD_1_CLEARED));
    press('fields-button');
    press('field-tile-2');
    expect(mockFile.writes).toHaveLength(0);
  });
});

// Field 6 (6 x 6) in the 375 x 400 paddock: cell 60, grid origin (7.5, 20). The
// harness's fingers use the same numbers for paddock x/y and window absoluteX/Y.
type P = [number, number];
const f6 = (c: number, r: number): P => [37.5 + 60 * c, 50 + 60 * r];
const F6_GRASS = f6(3, 2);

/** A one-finger tap (down and up in the same place) at paddock point `at`. */
function tapAt(at: P) {
  const pan = createGestureController(capturedPan!);
  const f = finger(0, at[0], at[1]);
  act(() => {
    touches(TOUCHES_DOWN, [f], [f]);
    pan.begin();
    touches(TOUCHES_UP, [f], [f]);
    pan.fail();
  });
}

/** A one-finger 40 pt swipe starting at paddock point `from`. */
function swipeFrom(from: P, dir: Dir) {
  const [dx, dy] = VECTOR[dir];
  const pan = createGestureController(capturedPan!);
  const at = (d: number) => finger(0, from[0] + dx * d, from[1] + dy * d);
  act(() => {
    touches(TOUCHES_DOWN, [at(0)], [at(0)]);
    pan.begin();
    touches(TOUCHES_MOVE, [at(40)], [at(40)]);
    touches(TOUCHES_UP, [at(40)], [at(40)]);
    pan.fail();
  });
}

/** Ends whichever sheep's run is playing. */
function endAnyRun() {
  const running = Object.values(mockSheepRuns).find((s) => s.run !== null);
  if (!running) throw new Error('no run to end');
  act(() => running.onRunEnd(running.run!.id));
}

/** Centre of the field 6 cell a sheep stands on, read from its label (1-based column, row). */
function f6SheepCentre(id: string): P {
  const m = /column (\d+), row (\d+)$/.exec(label(id));
  if (!m) throw new Error(`no position in ${label(id)}`);
  return f6(Number(m[1]) - 1, Number(m[2]) - 1);
}

describe('App two-sheep field 6 (AC17, AC18, AC20)', () => {
  it('par through the UI: 0R 0U from grass, then U D R U D L U R started on sheep 1, clears with 3 stars; taps write nothing', () => {
    launch(null, F6_NUMBER);
    expect(textOf('field-title')).toBe(`Field ${F6_NUMBER}`);
    expect(label('sheep-0')).toBe('Sheep 1, selected, column 2, row 5');

    // Selection only: tap sheep 1, then sheep 0 again. Nothing is saved.
    tapAt(f6SheepCentre('sheep-1'));
    expect(label('sheep-1')).toBe('Sheep 2, selected, column 3, row 6');
    tapAt(f6SheepCentre('sheep-0'));
    expect(label('sheep-0')).toBe('Sheep 1, selected, column 2, row 5');
    expect(textOf('moves-count')).toBe('0');
    expect(mockFile.writes).toHaveLength(0);

    for (const m of 'RU') {
      swipeFrom(F6_GRASS, LETTER[m]);
      endAnyRun();
    }
    expect(label('sheep-0')).toBe('Sheep 1, selected, column 6, row 1');
    for (const m of 'UDRUDLUR') {
      swipeFrom(f6SheepCentre('sheep-1'), LETTER[m]);
      expect(label('sheep-1')).toMatch(/^Sheep 2, selected, /);
      endAnyRun();
    }

    expect(textOf('moves-count')).toBe('10');
    expect(label('clear-stars')).toBe('3 of 3 stars');
    expect(present('clear-badge')).toBe(true);
    expect(textOf('clear-coins')).toBe('+25 coins');
    expect(mockFile.writes).toHaveLength(1);
    expect(savedProgress()).toEqual({
      ...defaultProgress(),
      coins: 25,
      fields: { 'field-06': { stars: 3, badge: true, bestMoves: 10 } },
    });

    press('clear-fields-button');
    expect(label(`field-tile-${F6_NUMBER + 1}`)).toBe(`Field ${F6_NUMBER + 1}, not cleared`);
    expect(byTestID(`field-tile-${F6_NUMBER + 1}`).props.accessibilityState).toMatchObject({ disabled: false });
    expect(mockFile.writes).toHaveLength(1);
  });

  it('opening the field list and pressing Back keeps the selection (AC17)', () => {
    launch(null, F6_NUMBER);
    tapAt(f6SheepCentre('sheep-1'));
    expect(label('sheep-1')).toBe('Sheep 2, selected, column 3, row 6');

    press('fields-button');
    expect(present('field-list')).toBe(true);
    press('field-list-back');
    expect(present('field-list')).toBe(false);
    // A remounted screen would need a new layout before its sheep render; give it
    // one, so a lost selection (not a missing board) is what fails.
    if (!present('sheep-1')) layoutPaddock();
    expect(label('sheep-1')).toBe('Sheep 2, selected, column 3, row 6');
    expect(label('sheep-0')).toBe('Sheep 1, column 2, row 5');
    expect(mockFile.writes).toHaveLength(0);
  });
});

describe('App finish: the save is written before the celebration ends (AC10, App half)', () => {
  // The finish's Jest stand-in, with Reduce Motion off: the card waits for the
  // wash's clock (`finishProbe.onDone()`), as on device at about 0.9 s.
  const { finishProbe } = jest.requireMock<typeof import('../__mocks__/Finish')>('../Finish');

  beforeEach(() => {
    finishProbe.reset();
    finishProbe.reduced = false;
  });

  afterEach(() => {
    finishProbe.reset();
  });

  it('field 1 par: progress.json holds the clear while the card is absent; the card then shows it, with no second write', () => {
    launch(null);
    play('ULDRU');
    expect(mockFile.writes).toHaveLength(1);
    expect(savedProgress()).toEqual(FIELD_1_CLEARED);
    expect(present('cleared-card')).toBe(false);
    expect(present('finish-skip')).toBe(true);

    act(() => finishProbe.onDone());
    expect(present('cleared-card')).toBe(true);
    expect(textOf('clear-coins')).toBe('+25 coins');
    expect(present('finish-skip')).toBe(false);
    expect(mockFile.writes).toHaveLength(1);
  });
});

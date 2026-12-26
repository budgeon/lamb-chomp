/// <reference types="jest" />
/**
 * Haptics through the whole app (AC5, AC14, AC16): the switch and its saved choice, the
 * field list and another field during a run, and the app leaving the foreground.
 *
 * What this models: the real App, FieldScreen, FieldList, reducer, paddock gesture and
 * haptics player on Jest's fake clock (harness of App.progress.test.tsx), over a recording
 * device and in-memory files. Sheep is a plain view that records what Board gives it, so
 * each run is ended by hand. The field's own timing is in FieldScreen.haptics.test.tsx.
 */
import 'react-native-gesture-handler/jestSetup';

import { act } from 'react';
import { AppState, Settings } from 'react-native';
import type { AppStateStatus } from 'react-native';
import { createRoot } from 'test-renderer';
import type { Root, TestInstance } from 'test-renderer';
import type { TouchData, useManualGesture as UseManualGesture } from 'react-native-gesture-handler';
import { createGestureController } from 'react-native-gesture-handler/jest-utils';

import App from '../../../App';
import type { Dir } from '../../game';
import type { PulseKind } from '../../play/haptics';
import { defaultProgress, parseProgress, serializeProgress } from '../../play/progress';
import type { Blocked, Run } from '../../play/session';
import { settingsStore } from '../../save/settingsFile';
import { textOf } from '../__testutils__/glyphs';

// jest-expo registers no native SettingsManager (see App.progress.test.tsx).
jest.mock('react-native/Libraries/Settings/NativeSettingsManager', () => ({
  __esModule: true,
  default: { getConstants: () => ({ settings: {} }), setValues: jest.fn(), deleteValues: jest.fn() },
}));
jest.mock('../../theme/useInkFonts');
jest.mock('react-native-safe-area-context', () =>
  jest.requireActual('react-native-safe-area-context/jest/mock').default,
);
jest.mock('../../haptics/device');
jest.mock('../../save/settingsFile');
const { deviceProbe } = jest.requireMock<typeof import('../../haptics/__mocks__/device')>('../../haptics/device');
const { settingsProbe } = jest.requireMock<typeof import('../../save/__mocks__/settingsFile')>('../../save/settingsFile');

const mockFile: { text: string | null; writes: number; store: unknown } = { text: null, writes: 0, store: null };
jest.mock('../../save/progressFile', () => ({
  get progressStore() {
    return mockFile.store;
  },
}));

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
      key === 'useManualGesture' ? useManualGesture : key === 'GestureStateManager' ? mockGestureStateManager : target[key],
  });
});

jest.mock('../Finish');
jest.mock('../TilePops');
const { finishProbe } = jest.requireMock<typeof import('../__mocks__/Finish')>('../Finish');
interface MockSheepProps {
  view: { testID: string };
  run: Run | null;
  blocked: Blocked | null;
  onRunEnd: (id: number) => void;
}
const mockSheep: { props: MockSheepProps | null } = { props: null };
jest.mock('../Sheep', () => {
  const { View } = jest.requireActual('react-native');
  return {
    Sheep: (props: MockSheepProps) => {
      mockSheep.props = props;
      return <View testID={props.view.testID} />;
    },
  };
});

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let start: number;
/** The app's listener for the foreground, or null when there is none. */
let appState: ((state: AppStateStatus) => void) | null;

const log = (): [number, PulseKind][] => deviceProbe.pulses.map(({ at, kind }) => [Math.round(at - start), kind]);
const mark = () => {
  start = performance.now();
  deviceProbe.reset();
};
const wait = (ms: number) => act(() => jest.advanceTimersByTime(ms));

const query = (id: string) => root.container.queryAll((n) => n.props.testID === id);
const present = (id: string) => query(id).length > 0;
function byTestID(id: string): TestInstance {
  const [found] = query(id);
  if (!found) throw new Error(`no element with testID ${id}`);
  return found;
}
function press(id: string) {
  const host = byTestID(id);
  act(() => host.props.onClick({ currentTarget: host, target: host, nativeEvent: {} }));
}
const layoutPaddock = () =>
  act(() => byTestID('paddock').props.onLayout({ nativeEvent: { layout: { x: 0, y: 0, width: 375, height: 400 } } }));

const LETTER: Record<string, Dir> = { U: 'up', D: 'down', L: 'left', R: 'right' };
const VECTOR: Record<Dir, [number, number]> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
const [DOWN, MOVE, UP] = [1, 2, 3];
function swipe(dir: Dir) {
  const [dx, dy] = VECTOR[dir];
  const pan = createGestureController(capturedPan!);
  const touch = (eventType: number, d: number) => {
    const [x, y] = [200 + dx * d, 300 + dy * d];
    const finger: TouchData = { id: 0, x, y, absoluteX: x, absoluteY: y };
    (capturedPan!.detectorCallbacks.jsEventHandler as (e: unknown) => void)({
      handlerTag: capturedPan!.handlerTag,
      numberOfTouches: 1,
      state: 0,
      eventType,
      allTouches: [finger],
      changedTouches: [finger],
      pointerType: 0,
    });
  };
  act(() => {
    touch(DOWN, 0);
    pan.begin();
    touch(MOVE, 40);
    touch(UP, 40);
    pan.fail();
  });
}
function endRun() {
  const { run, onRunEnd } = mockSheep.props!;
  if (!run) throw new Error('no run to end');
  act(() => onRunEnd(run.id));
}
/** Swipes and ends each run when it would end. */
function play(moves: string) {
  for (const m of moves) {
    swipe(LETTER[m]);
    wait(mockSheep.props!.run!.cells * 70);
    endRun();
  }
}

/** Starts the app over these files, on field 1 unless the save says otherwise. */
function launch(settings: string | null = null) {
  settingsProbe.restart(settings);
  act(() => root.render(<App />));
  layoutPaddock();
  mark();
}
function relaunch() {
  act(() => root.unmount());
  root = createRoot({ textComponentTypes: ['Text', 'RCTText'] });
  launch(settingsProbe.text());
}

/** Field 1 is ggggg / g##gg / g..Sg / g#..g / ggggg; its best is U L D R U. Up: two bites. */
const FIRST: [number, PulseKind][] = [[42, 'light'], [112, 'light']];

beforeEach(() => {
  jest.useFakeTimers();
  jest.spyOn(Settings, 'get').mockReturnValue(undefined);
  appState = null;
  jest.mocked(AppState.addEventListener).mockImplementation(((event: string, listener: typeof appState) => {
    if (event === 'change') appState = listener;
    return { remove: () => void (appState = null) };
  }) as never);
  mockSheep.props = null;
  Object.assign(mockFile, { text: null, writes: 0 });
  const { createProgressStore, SAVE_NAME } = jest.requireActual('../../save/progressStore');
  let temp: string | null = null;
  mockFile.store = createProgressStore({
    read: (name: string) => (name === SAVE_NAME ? mockFile.text : null),
    write: (_: string, text: string) => void (temp = text),
    replace: (_: string, to: string) => {
      if (to !== SAVE_NAME) return;
      mockFile.text = temp;
      mockFile.writes += 1;
    },
    copy: () => {},
  });
  finishProbe.reset();
  finishProbe.reduced = false;
  root = createRoot({ textComponentTypes: ['Text', 'RCTText'] });
});
afterEach(() => {
  act(() => root.unmount());
  expect(appState).toBeNull(); // no longer listening
  finishProbe.reset();
  jest.restoreAllMocks();
  jest.useRealTimers();
});

describe('the switch (AC14)', () => {
  it('first launch: on, and no file is written', () => {
    launch();
    swipe('up');
    wait(400);
    expect(log()).toEqual(FIRST);
    press('fields-button');
    expect(textOf(byTestID('haptics-switch'))).toBe('Haptics: On');
    expect(settingsProbe.writes).toEqual([]);
  });

  it('off: nothing of any kind plays, and the sheep still gets its nudge; on: one tap, then as before', () => {
    launch();
    press('fields-button');
    press('haptics-switch');
    expect(textOf(byTestID('haptics-switch'))).toBe('Haptics: Off');
    expect(JSON.parse(settingsProbe.text()!)).toEqual({ version: 1, haptics: false });
    press('field-list-back');

    play('U');
    swipe('up');
    expect(mockSheep.props!.blocked).toMatchObject({ dir: 'up' });
    wait(300);
    play('LDRU');
    expect(present('finish-skip')).toBe(true);
    wait(1000);
    expect(log()).toEqual([]);
    act(() => finishProbe.onDone());

    press('clear-fields-button');
    mark();
    press('haptics-switch');
    expect(textOf(byTestID('haptics-switch'))).toBe('Haptics: On');
    wait(1000);
    // One tap, and the clear is not made up for.
    expect(log()).toEqual([[0, 'light']]);
    press('field-list-back');
    press('undo-button');
    mark();
    swipe('up');
    wait(100);
    expect(log()[0]).toEqual([42, 'light']);
  });

  it('a saved "off" holds from the first swipe, also after a relaunch', () => {
    launch('{"version":1,"haptics":false}');
    swipe('up');
    wait(400);
    relaunch();
    swipe('up');
    wait(400);
    expect(log()).toEqual([]);
    press('fields-button');
    expect(textOf(byTestID('haptics-switch'))).toBe('Haptics: Off');
    expect(settingsProbe.writes).toEqual([]);
  });

  it('never touches the progress file, also when a write fails; the choice still holds (AC16)', () => {
    const saved = serializeProgress({
      ...defaultProgress(),
      coins: 25,
      fields: { 'field-01': { stars: 3, badge: true, bestMoves: 5 } },
    });
    mockFile.text = saved;
    launch();
    press('fields-button');
    press('haptics-switch');
    jest.spyOn(settingsStore, 'saveHaptics').mockReturnValueOnce(false);
    press('haptics-switch');
    expect(textOf(byTestID('haptics-switch'))).toBe('Haptics: On');
    press('haptics-switch');
    expect(textOf(byTestID('haptics-switch'))).toBe('Haptics: Off');
    expect(settingsProbe.writes.map((t) => JSON.parse(t).haptics)).toEqual([false, false]);
    expect(mockFile).toMatchObject({ text: saved, writes: 0 });
  });
});

describe('leaving the field during a run (AC5)', () => {
  it('the list opened mid-run: silent, the clear is still saved, and nothing plays on return', () => {
    launch();
    play('ULDR');
    mark();
    swipe('up');
    wait(20);
    press('fields-button');
    wait(400);
    endRun();
    wait(1000);
    expect(parseProgress(mockFile.text).progress.coins).toBe(25);
    press('field-list-back');
    wait(1000);
    expect(log()).toEqual([]);
  });

  it('the switch turned on over a run that goes on under the list: its own tap and no more', () => {
    launch('{"version":1,"haptics":false}');
    swipe('up');
    press('fields-button');
    press('haptics-switch');
    wait(200);
    endRun();
    wait(500);
    expect(log()).toEqual([[0, 'light']]);
  });

  it('another field opened from the list: silent, and the new field plays its own', () => {
    launch();
    swipe('up');
    wait(60);
    press('fields-button');
    press('field-tile-1');
    layoutPaddock();
    wait(500);
    expect(log()).toEqual([FIRST[0]]);
    mark();
    swipe('up');
    wait(400);
    expect(log()).toEqual(FIRST);
  });
});

describe.each<AppStateStatus>(['inactive', 'background'])('the app goes %s (AC5)', (state) => {
  const leave = () => act(() => appState?.(state));
  const comeBack = () => act(() => appState?.('active'));

  it('mid-run: silent, and nothing on return; the next run plays', () => {
    launch();
    swipe('up');
    wait(60);
    leave();
    wait(400);
    comeBack();
    wait(400);
    expect(log()).toEqual([FIRST[0]]);
    endRun();
    mark();
    swipe('left');
    wait(100);
    expect(log()[0]).toEqual([42, 'light']);
  });

  it('during the wait for the clear: silent, also on return', () => {
    launch();
    play('ULDRU');
    mark();
    wait(100);
    leave();
    wait(100);
    comeBack();
    wait(600);
    expect(log()).toEqual([]);
  });

  it('a celebration that starts after the return has its pulse', () => {
    launch();
    play('ULDR');
    swipe('up');
    leave();
    comeBack();
    wait(200);
    mark();
    endRun();
    wait(1000);
    expect(log()).toEqual([[350, 'success']]);
  });
});

/// <reference types="jest" />
/**
 * Sound through the whole app (sound spec, AC7 to AC10, AC12, AC14, AC17): the switch and
 * its saved choice beside the haptics one, the app leaving the foreground, and a device
 * that plays nothing.
 *
 * What this models: the harness of App.haptics.test.tsx, with a recording sound device that
 * starts each planned sound at its time. Not modelled: the engine and what is heard
 * (`src/sound/__tests__/device.test.ts` and the owner's phone).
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
import type { Call, FakeDevice } from '../../sound/__testutils__/fakeDevice';
import type { SoundDevice } from '../../sound/player';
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
// Not a manual mock: Jest warns when two `__mocks__` folders hold a `device.ts`.
jest.mock('../../sound/device', () => ({
  device: jest
    .requireActual<typeof import('../../sound/__testutils__/fakeDevice')>('../../sound/__testutils__/fakeDevice')
    .createFakeDevice(),
}));
jest.mock('../../save/settingsFile');
const { deviceProbe } = jest.requireMock<typeof import('../../haptics/__mocks__/device')>('../../haptics/device');
const { device: soundDevice } = jest.requireMock<{ device: FakeDevice }>('../../sound/device');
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

/** The function the list was given at each render. */
const mockToggles: unknown[] = [];
jest.mock('../FieldList', () => {
  const { FieldList } = jest.requireActual<typeof import('../FieldList')>('../FieldList');
  return {
    FieldList: (props: React.ComponentProps<typeof FieldList>) => {
      mockToggles.push(props.onToggleSound);
      return <FieldList {...props} />;
    },
  };
});

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let start: number;
/** The app's listener for the foreground, or null when there is none. */
let appState: ((state: AppStateStatus) => void) | null;

/** What sounded, or was stopped or readied, since `mark`, as [ms, call]. */
const heard = (): [number, Call][] => soundDevice.log.map(({ at, call }) => [Math.round(at - start), call]);
/** The batches planned since `mark`. */
const planned = () => soundDevice.asked.filter((a) => typeof a !== 'string');
/** The pulses since `mark`, as [ms, kind]. */
const felt = (): [number, PulseKind][] => deviceProbe.pulses.map(({ at, kind }) => [Math.round(at - start), kind]);
const mark = () => {
  start = performance.now();
  deviceProbe.reset();
  soundDevice.reset();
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

/** Starts the app over these files, on field 1 unless the save says otherwise. Its own calls are recorded. */
function launch(settings: string | null = null) {
  settingsProbe.restart(settings);
  mark();
  act(() => root.render(<App />));
  layoutPaddock();
}
function relaunch() {
  act(() => root.unmount());
  root = createRoot({ textComponentTypes: ['Text', 'RCTText'] });
  launch(settingsProbe.text());
}

/** Field 1 is ggggg / g##gg / g..Sg / g#..g / ggggg; its best is U L D R U. Up: two bites. */
const BITES: [number, Call][] = [[42, 'bite'], [112, 'bite']];
const PULSES: [number, PulseKind][] = [[42, 'light'], [112, 'light']];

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

describe('the switch (AC8, AC9)', () => {
  it('first launch: on, the engine is readied once, and no file is written', () => {
    launch();
    swipe('up');
    wait(400);
    expect(heard()).toEqual([[0, 'wake'], ...BITES]);
    press('fields-button');
    expect(textOf(byTestID('sound-switch'))).toBe('Sound: On');
    expect(textOf(byTestID('haptics-switch'))).toBe('Haptics: On');
    expect(settingsProbe.writes).toEqual([]);
  });

  it('off: no event asks for a sound; on: ready, then one bite, then as before', () => {
    launch();
    press('fields-button');
    mark();
    press('sound-switch');
    expect(textOf(byTestID('sound-switch'))).toBe('Sound: Off');
    expect(heard()).toEqual([[0, 'sleep']]);
    expect(JSON.parse(settingsProbe.text()!)).toEqual({ version: 1, sound: false });
    press('field-list-back');

    play('U');
    swipe('up');
    expect(mockSheep.props!.blocked).toMatchObject({ dir: 'up' });
    wait(300);
    play('LDRU');
    expect(present('finish-skip')).toBe(true);
    wait(1000);
    expect(planned()).toEqual([]);
    act(() => finishProbe.onDone());

    press('clear-fields-button');
    mark();
    press('sound-switch');
    expect(textOf(byTestID('sound-switch'))).toBe('Sound: On');
    wait(1000);
    // The clear is not made up for.
    expect(heard()).toEqual([[0, 'wake'], [0, 'bite']]);
    press('field-list-back');
    press('undo-button');
    mark();
    swipe('up');
    wait(100);
    expect(heard()).toEqual([[42, 'bite']]);
  });

  it('a saved "off" holds from the first swipe, also after a relaunch, and the engine is never readied', () => {
    launch('{"version":1,"sound":false}');
    swipe('up');
    wait(400);
    expect([heard(), planned()]).toEqual([[[0, 'sleep']], []]);
    relaunch();
    swipe('up');
    wait(400);
    expect([heard(), planned()]).toEqual([[[0, 'sleep']], []]);
    expect(felt()).toEqual(PULSES);
    press('fields-button');
    expect(textOf(byTestID('sound-switch'))).toBe('Sound: Off');
    expect(settingsProbe.writes).toEqual([]);
  });
});

it('the switch gets the same function at every render, so its memo holds', () => {
  mockToggles.length = 0;
  launch();
  press('fields-button');
  press('sound-switch');
  press('haptics-switch');
  press('sound-switch');
  expect(mockToggles.length).toBeGreaterThanOrEqual(4);
  expect(new Set(mockToggles).size).toBe(1);
});

describe('beside the haptics switch (AC10, AC12)', () => {
  it.each([
    [true, true],
    [true, false],
    [false, true],
    [false, false],
  ])('sound %s, haptics %s: each keeps to its own, also after a relaunch', (sound, haptics) => {
    const word = (on: boolean) => (on ? 'On' : 'Off');
    const swipeUp = () => {
      mark();
      swipe('up');
      wait(400);
    };
    const check = () => {
      swipeUp();
      expect(heard()).toEqual(sound ? BITES : []);
      expect(felt()).toEqual(haptics ? PULSES : []);
      press('fields-button');
      expect(textOf(byTestID('sound-switch'))).toBe(`Sound: ${word(sound)}`);
      expect(textOf(byTestID('haptics-switch'))).toBe(`Haptics: ${word(haptics)}`);
    };
    // From the opposite of both, so each choice is made with its switch.
    launch(JSON.stringify({ version: 1, sound: !sound, haptics: !haptics }));
    press('fields-button');
    mark();
    press('sound-switch');
    expect(felt()).toEqual([]);
    expect(heard()).toEqual(sound ? [[0, 'wake'], [0, 'bite']] : [[0, 'sleep']]);
    // Haptics go on as they were.
    press('field-list-back');
    swipeUp();
    expect(heard()).toEqual(sound ? BITES : []);
    expect(felt()).toEqual(haptics ? [] : PULSES);
    press('undo-button');
    press('fields-button');
    mark();
    press('haptics-switch');
    expect(heard()).toEqual([]);
    expect(felt()).toEqual(haptics ? [[0, 'light']] : []);
    expect(JSON.parse(settingsProbe.text()!)).toEqual({ version: 1, sound, haptics });
    press('field-list-back');
    check();
    relaunch();
    check();
  });

  it('never touches the progress file, also when a write fails; the choice still holds (AC14)', () => {
    const saved = serializeProgress({
      ...defaultProgress(),
      coins: 25,
      fields: { 'field-01': { stars: 3, badge: true, bestMoves: 5 } },
    });
    mockFile.text = saved;
    launch();
    press('fields-button');
    press('sound-switch');
    jest.spyOn(settingsStore, 'saveSound').mockReturnValueOnce(false);
    press('sound-switch');
    expect(textOf(byTestID('sound-switch'))).toBe('Sound: On');
    press('sound-switch');
    expect(textOf(byTestID('sound-switch'))).toBe('Sound: Off');
    expect(settingsProbe.writes.map((t) => JSON.parse(t).sound)).toEqual([false, false]);
    expect(mockFile).toMatchObject({ text: saved, writes: 0 });
  });
});

describe.each<AppStateStatus>(['inactive', 'background'])('the app goes %s (AC7)', (state) => {
  const leave = () => act(() => appState?.(state));
  const comeBack = () => act(() => appState?.('active'));

  it('mid-run: cut at once, nothing on return but the engine; the next run sounds', () => {
    launch();
    mark();
    swipe('up');
    wait(60);
    leave();
    wait(400);
    comeBack();
    wait(400);
    expect(heard()).toEqual([BITES[0], [60, 'cut'], [460, 'wake']]);
    endRun();
    mark();
    swipe('left');
    wait(100);
    expect(heard()).toEqual([[42, 'bite']]);
  });

  it('during the wait for the clear: cut, and nothing on return', () => {
    launch();
    play('ULDRU');
    mark();
    wait(100);
    leave();
    wait(100);
    comeBack();
    wait(600);
    expect(heard()).toEqual([[100, 'cut'], [200, 'wake']]);
  });

  it('with sound off, the return does not start the engine', () => {
    launch('{"version":1,"sound":false}');
    mark();
    leave();
    comeBack();
    expect(heard()).toEqual([[0, 'cut']]);
  });
});

it('without an audio module: a field is cleared, haptics play, and the switch works (AC17)', () => {
  // The real device, which finds no native module under Jest, in place of the recording one.
  const { device: silent } = jest.requireActual<{ device: SoundDevice }>('../../sound/device');
  const calls = (Object.keys(silent) as (keyof SoundDevice)[]).map((key) =>
    jest.spyOn(soundDevice, key).mockImplementation(silent[key] as () => void),
  );
  launch();
  play('ULDRU');
  wait(1000);
  expect(felt().at(-1)?.[1]).toBe('success');
  expect(parseProgress(mockFile.text).progress.coins).toBe(25);
  act(() => finishProbe.onDone());
  press('clear-fields-button');
  press('sound-switch');
  press('sound-switch');
  expect(textOf(byTestID('sound-switch'))).toBe('Sound: On');
  // The app did ask it, and nothing was recorded.
  expect(calls[0]).toHaveBeenCalled();
  expect(heard()).toEqual([]);
});

/// <reference types="jest" />
/**
 * The dawn page behind the field screen, and the status bar over it (art run 3:
 * AC10, AC12, AC23; art run 4: AC19).
 *
 * What this models: the real App, Page, FieldScreen, FieldList, Shop and session
 * reducer over an in-memory save, with the paddock's gesture driven as in
 * App.shop.test.tsx. On a device the paddock's own `layout.y` is always 0, because
 * the GestureDetector's native view takes its place, so FieldScreen measures the
 * paddock against the screen; here `measureLayout` answers with `paddockY`. What it
 * cannot model: real layout, pixels and the frames of a cold launch (Verify).
 */
import 'react-native-gesture-handler/jestSetup';

import { Profiler, act } from 'react';
import { Settings, StyleSheet, View } from 'react-native';
import { createRoot } from 'test-renderer';
import type { Root, TestInstance } from 'test-renderer';
import type { TouchData, useManualGesture as UseManualGesture } from 'react-native-gesture-handler';
import { createGestureController } from 'react-native-gesture-handler/jest-utils';

import App from '../../../App';
import { LEVELS } from '../../game';
import type { Dir } from '../../game';
import { pageLayout } from '../../play/pageArt';
import { defaultProgress, serializeProgress } from '../../play/progress';
import type { Run } from '../../play/session';

jest.mock('react-native/Libraries/Settings/NativeSettingsManager', () => ({
  __esModule: true,
  default: { getConstants: () => ({ settings: {} }), setValues: jest.fn(), deleteValues: jest.fn() },
}));
jest.mock('react-native-safe-area-context', () =>
  jest.requireActual('react-native-safe-area-context/jest/mock').default,
);

// The fonts are ready on the first render.
jest.mock('../../theme/useInkFonts');

const mockSave: { text: string | null; store: unknown } = { text: null, store: null };
jest.mock('../../save/settingsFile');
jest.mock('../../save/progressFile', () => ({
  get progressStore() {
    return mockSave.store;
  },
}));

// Every style a status bar was given, in order, and the mounted ones: as in React
// Native, the one mounted last wins, and a new style keeps its place.
const mockBars: string[] = [];
const mockBarStack: { style: string }[] = [];
jest.mock('expo-status-bar', () => ({
  StatusBar: ({ style }: { style: string }) => {
    const { useLayoutEffect, useRef } = jest.requireActual<typeof import('react')>('react');
    const entry = useRef({ style });
    mockBars.push(style);
    useLayoutEffect(() => {
      entry.current.style = style;
    }, [style]);
    useLayoutEffect(() => {
      const mine = entry.current;
      mockBarStack.push(mine);
      return () => void mockBarStack.splice(mockBarStack.indexOf(mine), 1);
    }, []);
    return null;
  },
}));

// Counts the page's renders: it works out its layout once per render.
jest.mock('../../play/pageArt', () => {
  const actual = jest.requireActual('../../play/pageArt');
  return { ...actual, pageLayout: jest.fn(actual.pageLayout) };
});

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

const mockSheep: { run: Run | null; onRunEnd: ((id: number) => void) | null } = { run: null, onRunEnd: null };
jest.mock('../Finish');
jest.mock('../TilePops');
jest.mock('../Sheep', () => {
  const { View: MockView } = jest.requireActual('react-native');
  return {
    Sheep: ({ view, run, onRunEnd }: { view: { testID: string }; run: Run | null; onRunEnd: (id: number) => void }) => {
      if (view.testID === 'sheep-0') Object.assign(mockSheep, { run, onRunEnd });
      return <MockView testID={view.testID} />;
    },
  };
});

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** On the iPhone SE the paddock starts 147 pt from the top. */
const SE_PADDOCK = 147;
let paddockY = SE_PADDOCK;
let root: Root;
/** After each commit: whether the page and the board are on the screen. */
let commits: { page: boolean; board: boolean }[] = [];

const query = (id: string): TestInstance[] =>
  root.container.queryAll((n) => n.props.testID === id && typeof n.type === 'string');
const present = (id: string) => query(id).length > 0;
function host(id: string): TestInstance {
  const found = query(id);
  expect(found).toHaveLength(1);
  return found[0];
}

/** The page's pictures on the screen. */
const pagePictures = () =>
  root.container.queryAll((n) => {
    const [source] = [n.props.source].flat() as ({ testUri?: string } | undefined)[];
    return source?.testUri?.includes('assets/page/') === true;
  });

function launch({ coins = 0, allCleared = false } = {}) {
  const fields = allCleared
    ? Object.fromEntries(LEVELS.map((l) => [l.id, { stars: 3 as const, badge: true, bestMoves: l.par }]))
    : {};
  mockSave.text = serializeProgress({ ...defaultProgress(), coins, fields });
  act(() => {
    root.render(
      <Profiler
        id="app"
        onRender={() => commits.push({ page: pagePictures().length > 0, board: present('board') })}
      >
        <App />
      </Profiler>,
    );
  });
}

/** The paddock's layout event as iOS sends it: its own `y` is always 0. */
function layoutPaddock() {
  act(() => {
    host('paddock').props.onLayout({ nativeEvent: { layout: { x: 0, y: 0, width: 343, height: 396 } } });
  });
}

function press(id: string) {
  const button = host(id);
  act(() => button.props.onClick({ currentTarget: button, target: button, nativeEvent: {} }));
}

const VECTOR: Record<Dir, [number, number]> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };

/** A one-finger 40 pt swipe on the paddock, and the end of its run. */
function play(...dirs: Dir[]) {
  // TouchEventType values from RNGH: DOWN 1, MOVE 2, UP 3.
  const touches = (eventType: number, at: TouchData) =>
    (capturedPan!.detectorCallbacks.jsEventHandler as (e: unknown) => void)({
      handlerTag: capturedPan!.handlerTag,
      numberOfTouches: 1,
      state: 0,
      eventType,
      allTouches: [at],
      changedTouches: [at],
      pointerType: 0,
    });
  for (const dir of dirs) {
    const [dx, dy] = VECTOR[dir];
    const pan = createGestureController(capturedPan!);
    const at = (d: number): TouchData => {
      const [x, y] = [200 + dx * d, 300 + dy * d];
      return { id: 0, x, y, absoluteX: x, absoluteY: y };
    };
    act(() => {
      touches(1, at(0));
      pan.begin();
      touches(2, at(40));
      touches(3, at(40));
      pan.fail();
    });
    const { run, onRunEnd } = mockSheep;
    if (!run) throw new Error(`no run after ${dir}`);
    act(() => onRunEnd!(run.id));
  }
}

beforeEach(() => {
  paddockY = SE_PADDOCK;
  commits = [];
  mockBars.length = 0;
  capturedPan = null;
  Object.assign(mockSheep, { run: null, onRunEnd: null });
  jest.mocked(pageLayout).mockClear();
  jest.spyOn(Settings, 'get').mockImplementation(() => undefined);
  // The preset gives every View the same `measureLayout` stub.
  const { measureLayout } = (View as unknown as { prototype: { measureLayout: jest.Mock } }).prototype;
  measureLayout.mockImplementation((_root: unknown, ok: (x: number, y: number, w: number, h: number) => void) =>
    ok(16, paddockY, 343, 396),
  );
  const { createProgressStore, SAVE_NAME } = jest.requireActual('../../save/progressStore');
  mockSave.store = createProgressStore({
    read: (name: string) => (name === SAVE_NAME ? mockSave.text : null),
    write: () => {},
    replace: () => {},
    copy: () => {},
  });
  root = createRoot({ textComponentTypes: ['Text', 'RCTText'] });
});

afterEach(() => {
  act(() => root.unmount());
  jest.restoreAllMocks();
});

const horizons = () => jest.mocked(pageLayout).mock.calls.map(([, hz]) => hz);

describe('a clean start (AC12)', () => {
  it('the page appears with the board: plain sky before, both in one commit', () => {
    launch();
    expect(pagePictures()).toEqual([]);
    expect(present('board')).toBe(false);
    expect(StyleSheet.flatten(host('field-view').props.style).backgroundColor).toBe('#8ec9cb');
    expect(StyleSheet.flatten(host('app-root').props.style).backgroundColor).toBeUndefined();

    layoutPaddock();
    expect(pagePictures().length).toBeGreaterThan(0);
    expect(present('board')).toBe(true);
    expect(commits).toContainEqual({ page: false, board: false });
    expect(commits.filter(({ page, board }) => page !== board)).toEqual([]);
  });

  it('the page is behind the field screen', () => {
    launch();
    layoutPaddock();
    const [page, screen] = host('field-view').children as TestInstance[];
    expect(pagePictures().every((picture) => picture.parent?.parent === page)).toBe(true);
    expect(screen).toBe(host('app-root'));
  });
});

describe('the horizon (AC10)', () => {
  it('is 2 pt below the top of the paddock, measured on the screen', () => {
    launch();
    layoutPaddock();
    expect(horizons()).toEqual([149]);
  });

  it('a taller header moves the horizon', () => {
    launch();
    layoutPaddock();
    paddockY = 190.5;
    layoutPaddock();
    expect(horizons()).toEqual([149, 192.5]);
  });
});

describe('the page stays still in play (AC10, AC23)', () => {
  it('no move, undo, restart, clear, list or Shop renders it again', () => {
    launch({ coins: 300 });
    layoutPaddock();
    const before = pagePictures();
    play('up', 'left');
    press('undo-button');
    press('restart-button');
    play('up', 'left', 'down', 'right', 'up');
    expect(present('cleared-card')).toBe(true);
    press('clear-fields-button');
    press('shop-button');
    press('shop-back');
    press('field-list-back');
    expect(pagePictures()).toEqual(before);
    expect(pageLayout).toHaveBeenCalledTimes(1);
  });

  it('the page is kept on the next field', () => {
    launch();
    layoutPaddock();
    const before = pagePictures();
    play('up', 'left', 'down', 'right', 'up');
    press('next-field-button');
    // Before the new paddock is measured as well as after.
    const during = pagePictures();
    layoutPaddock();
    expect(host('field-title').children).toEqual(['Field 2']);
    expect(during).toHaveLength(before.length);
    during.forEach((picture, i) => expect(picture).toBe(before[i]));
    pagePictures().forEach((picture, i) => expect(picture).toBe(before[i]));
    expect(pageLayout).toHaveBeenCalledTimes(1);
  });
});

describe('the status bar (AC19)', () => {
  it('is dark on the field, the list and the Shop', () => {
    launch();
    layoutPaddock();
    expect(new Set(mockBars)).toEqual(new Set(['dark']));
    press('fields-button');
    press('shop-button');
    expect(present('shop')).toBe(true);
    press('shop-back');
    press('field-list-back');
    press('fields-button');
    press('field-tile-1');
    expect(present('field-list')).toBe(false);
    expect(new Set(mockBars)).toEqual(new Set(['dark']));
  });

  it.each(['shop-confirm-cancel', 'shop-confirm-buy'])('is light while the buy confirm is open, dark after %s', (close) => {
    const bar = () => mockBarStack[mockBarStack.length - 1].style;
    launch({ coins: 300 });
    layoutPaddock();
    press('fields-button');
    press('shop-button');
    expect(bar()).toBe('dark');
    press('shop-action-skin-black');
    expect(bar()).toBe('light');
    press(close);
    expect(present('shop-confirm')).toBe(false);
    expect(bar()).toBe('dark');
  });

  it('is dark from the first frame of a launch into the list', () => {
    launch({ allCleared: true });
    expect(present('field-list')).toBe(true);
    press('field-list-back');
    expect(new Set(mockBars)).toEqual(new Set(['dark']));
  });
});

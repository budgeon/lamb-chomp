/// <reference types="jest" />
/**
 * The splash and the first screen (icon and splash: AC9 to AC12, AC19): App reports ready
 * on both launch paths only when that screen stands, in its final font, with its pictures.
 * Until the splash leaves, the screen under it takes no input.
 *
 * What this models: the real App, screens, `useInkFonts` and `createLaunch` over an
 * in-memory save, with a native splash of three stubs. Layout and picture events are
 * sent by hand, on fake timers. What it cannot model: real layout, decoding, and the
 * frames of the dissolve (Verify: recordings), or a touch: that a view with
 * `pointerEvents: 'none'` gets none, from Gesture Handler either, was read in their sources.
 */
import 'react-native-gesture-handler/jestSetup';

import { act } from 'react';
import { ScrollView, Settings, View } from 'react-native';
import { createRoot } from 'test-renderer';
import type { Root, TestInstance } from 'test-renderer';

import App from '../../../App';
import { LEVELS } from '../../game';
import { MIN_MS, createLaunch } from '../../launch/launch';
import type { Launch } from '../../launch/launch';
import { defaultProgress, serializeProgress } from '../../play/progress';
import { INK_FAMILY } from '../../theme/inkFamily';
import { pictures, styleOf, texts } from '../__testutils__/render';

type Answer = [loaded: boolean, error: Error | null];
const mockFonts: { first: Answer; answer: ((next: Answer) => void) | null } = { first: [false, null], answer: null };
jest.mock('expo-font', () => ({
  useFonts: () => {
    const { useState } = jest.requireActual<typeof import('react')>('react');
    const [answer, setAnswer] = useState(mockFonts.first);
    mockFonts.answer = setAnswer;
    return answer;
  },
}));

jest.mock('react-native/Libraries/Settings/NativeSettingsManager', () => ({
  __esModule: true,
  default: { getConstants: () => ({ settings: {} }), setValues: jest.fn(), deleteValues: jest.fn() },
}));
jest.mock('react-native-safe-area-context', () =>
  jest.requireActual('react-native-safe-area-context/jest/mock').default,
);
jest.mock('expo-status-bar', () => ({ StatusBar: () => null }));

// A fresh store and a fresh launch per test: each does its work once.
const mockSave: { store: unknown } = { store: null };
jest.mock('../../save/settingsFile');
jest.mock('../../save/progressFile', () => ({
  get progressStore() {
    return mockSave.store;
  },
}));
const mockLaunch: { launch: Launch | null } = { launch: null };
jest.mock('../../launch/launch', () => ({
  createLaunch: jest.requireActual('../../launch/launch').createLaunch,
  MIN_MS: jest.requireActual('../../launch/launch').MIN_MS,
  get launch() {
    return mockLaunch.launch;
  },
}));

// Native Reanimated does not load in Jest.
jest.mock('../Finish');
jest.mock('../TilePops');
const mockSheepRender = jest.fn();
jest.mock('../Sheep', () => ({
  Sheep: () => {
    mockSheepRender();
    return null;
  },
}));

let root: Root;
/** What was on the screen at each `hide`: the fonts of its texts. */
let hides: Set<string>[];
let scrollTo: jest.SpyInstance;

const query = (id: string): TestInstance[] =>
  root.container.queryAll((n) => n.props.testID === id && typeof n.type === 'string');
const present = (id: string) => query(id).length > 0;
function host(id: string): TestInstance {
  const [found] = query(id);
  if (!found) throw new Error(`no element with testID ${id}`);
  return found;
}

/** The families of the texts on the screen; `system` for a text with none. */
const fontsShown = () =>
  new Set(
    texts(root.container).map((n) => {
      let family: string | undefined;
      for (let at: TestInstance | null = n; at && !family; at = at.parent) family = styleOf(at).fontFamily;
      return family ?? 'system';
    }),
  );
const INK = new Set<string>([INK_FAMILY.brush, INK_FAMILY.hand]);
const SYSTEM = new Set(['system']);

/**
 * Opens App on field 4, or on the list when every field is cleared. It renders `after` ms
 * after the splash started: by default the minimum time no longer keeps the splash.
 */
async function open({ fonts = [true, null] as Answer, allCleared = false, after = MIN_MS, start = true } = {}) {
  mockFonts.first = fonts;
  const fields = Object.fromEntries(
    allCleared ? LEVELS.map((l) => [l.id, { stars: 3 as const, badge: true, bestMoves: l.par }]) : [],
  );
  const text = serializeProgress({ ...defaultProgress(), fields });
  const { createProgressStore, SAVE_NAME } = jest.requireActual('../../save/progressStore');
  mockSave.store = createProgressStore({
    read: (name: string) => (name === SAVE_NAME ? text : null),
    write: () => {},
    replace: () => {},
    copy: () => {},
  });
  jest.spyOn(Settings, 'get').mockImplementation(() => (allCleared ? undefined : 4));
  if (start) {
    mockLaunch.launch!.start({
      preventAutoHideAsync: async () => true,
      setOptions: () => {},
      hide: () => hides.push(fontsShown()),
    });
    await wait(after);
  }
  await act(async () => root.render(<App />));
}
const answer = (next: Answer) => act(async () => mockFonts.answer!(next));
const wait = (ms: number) => act(async () => jest.advanceTimersByTime(ms));

const layout = (y: number, height: number) => ({ nativeEvent: { layout: { x: 0, y, width: 343, height } } });
const layoutPaddock = () => act(async () => host('paddock').props.onLayout(layout(0, 396)));

/** Sends the events iOS sends for a picture that shows, or that cannot be read. */
const load = (which: TestInstance[]) =>
  act(async () =>
    which.forEach((n) => {
      n.props.onLoad?.({ nativeEvent: {} });
      n.props.onLoadEnd?.();
    }),
  );
const fail = (which: TestInstance[]) =>
  act(async () =>
    which.forEach((n) => {
      n.props.onError?.({ nativeEvent: {} });
      n.props.onLoadEnd?.();
    }),
  );
const all = () => pictures(root.container);

/** The list's four layout events: it opens on the last world, with `content` points of it. */
async function layoutList(content = 1700) {
  await act(async () => {
    host('field-list-scroll').props.onLayout(layout(0, 500));
    host('world-header-5').props.onLayout(layout(content - 300, 44));
    let row = host('field-tile-100').parent;
    while (row && typeof row.props.onLayout !== 'function') row = row.parent;
    row!.props.onLayout(layout(content - 200, 100));
  });
  expect(scrollTo).not.toHaveBeenCalled();
  await act(async () => host('field-list-scroll').props.onContentSizeChange(343, content));
}

async function press(id: string) {
  const button = host(id);
  await act(async () => button.props.onClick({ currentTarget: button, target: button, nativeEvent: {} }));
}

beforeEach(() => {
  jest.useFakeTimers();
  mockSheepRender.mockClear();
  // React Native's Jest preset has frames of 0 ms.
  jest.spyOn(globalThis, 'requestAnimationFrame').mockImplementation((frame) => Number(setTimeout(() => frame(0), 16)));
  hides = [];
  mockLaunch.launch = createLaunch();
  scrollTo = jest.spyOn(ScrollView.prototype as unknown as { scrollTo: () => void }, 'scrollTo');
  scrollTo.mockClear();
  const { measureLayout } = (View as unknown as { prototype: { measureLayout: jest.Mock } }).prototype;
  measureLayout.mockImplementation((_root: unknown, ok: (x: number, y: number, w: number, h: number) => void) =>
    ok(16, 147, 343, 396),
  );
  root = createRoot({ textComponentTypes: ['Text', 'RCTText'] });
});
afterEach(async () => {
  await act(async () => root.unmount());
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('a launch into a field', () => {
  it('waits for the fonts, the paddock and every picture, then hides once', async () => {
    await open({ fonts: [false, null] });
    await wait(400);
    expect(hides).toEqual([]);

    await answer([true, null]);
    // The buttons' pictures are in; the page and board are not on the screen yet.
    await load(all());
    await wait(400);
    expect(present('board')).toBe(false);
    expect(hides).toEqual([]);

    await layoutPaddock();
    expect(present('board')).toBe(true);
    const [last, ...others] = all();
    await load(others);
    await wait(400);
    expect(hides).toEqual([]);

    await load([last]);
    await wait(100);
    expect(hides).toEqual([INK]);
    await wait(5000);
    expect(hides).toHaveLength(1);
  });

  it('a picture that cannot be read does not keep the splash', async () => {
    await open();
    await layoutPaddock();
    const [broken, ...others] = all();
    await load(others);
    await fail([broken]);
    await wait(100);
    expect(hides).toHaveLength(1);
  });

  it('the paddock is never measured: hides 3 s after the start', async () => {
    await open({ after: 0 });
    await load(all());
    await wait(2999);
    expect(hides).toEqual([]);
    await wait(1);
    expect(hides).toHaveLength(1);
  });

  it('nothing opened later hides it again', async () => {
    await open();
    await layoutPaddock();
    await load(all());
    await wait(100);
    expect(hides).toHaveLength(1);

    await press('fields-button');
    await load(all());
    await wait(100);
    await press('shop-button');
    await load(all());
    await wait(100);
    await press('shop-back');
    await press('field-tile-1');
    await layoutPaddock();
    await load(all());
    await wait(5000);
    expect(present('field-list')).toBe(false);
    expect(hides).toHaveLength(1);
  });
});

describe('a launch into the list', () => {
  it('waits for its opening scroll, not for the field under it', async () => {
    await open({ allCleared: true });
    expect(present('field-list')).toBe(true);
    await layoutPaddock();
    expect(present('board')).toBe(true);
    await load(all());
    await wait(1000);
    expect(hides).toEqual([]);

    await layoutList();
    expect(scrollTo).toHaveBeenCalledTimes(1);
    expect(hides).toEqual([]);
    await wait(100);
    expect(hides).toEqual([INK]);
    await wait(5000);
    expect(hides).toHaveLength(1);
  });

  it('waits for its pictures', async () => {
    await open({ allCleared: true });
    await layoutList();
    const [last, ...others] = all();
    await load(others);
    await wait(500);
    expect(hides).toEqual([]);
    await load([last]);
    await wait(100);
    expect(hides).toHaveLength(1);
  });

  it('does not wait for the field under it to be measured, nor for a scroll it does not need', async () => {
    await open({ allCleared: true });
    await load(all());
    await layoutList(400);
    await wait(100);
    expect(present('board')).toBe(false);
    expect(scrollTo).not.toHaveBeenCalled();
    expect(hides).toHaveLength(1);
  });

  it('left before it was ready: the field reports instead', async () => {
    await open({ allCleared: true });
    await layoutPaddock();
    await load(all());
    await press('field-list-back');
    await wait(100);
    expect(hides).toHaveLength(1);
  });
});

describe('fonts that fail (AC10)', () => {
  it.each([
    ['after an error', () => answer([false, new Error('no font')])],
    ['after 1 s without an answer', () => wait(1000)],
  ])('%s, the first screen is in the system font before the splash leaves', async (_name, settle) => {
    await open({ fonts: [false, null] });
    await wait(100);
    expect(hides).toEqual([]);
    await settle();
    expect(fontsShown()).toEqual(SYSTEM);
    expect(hides).toEqual([]);
    await layoutPaddock();
    await load(all());
    await wait(100);
    expect(hides).toEqual([SYSTEM]);
  });
});

describe('the minimum time (AC12)', () => {
  it.each([false, true])('a screen that is ready early waits for 1500 ms (launch into the list: %s)', async (allCleared) => {
    await open({ allCleared, after: 0 });
    await layoutPaddock();
    if (allCleared) await layoutList();
    await load(all());
    await wait(1499);
    expect(hides).toEqual([]);
    await wait(101);
    expect(hides).toEqual([INK]);
  });
});

describe('under the splash (AC19)', () => {
  const chain = (id: string) => {
    const views: TestInstance[] = [];
    for (let at: TestInstance | null = host(id); at; at = at.parent) views.push(at);
    return views;
  };
  /** Whether a touch on it can arrive. All in a `none` or `box-only` view is skipped; `box-none` skips only the view itself. */
  const touchable = (id: string) =>
    chain(id).every((n, i) => {
      const takes = n.props.pointerEvents ?? styleOf(n).pointerEvents ?? 'auto';
      return takes === 'auto' || takes === (i === 0 ? 'box-only' : 'box-none');
    });
  /** Whether VoiceOver and Maestro find it (iOS), and TalkBack (Android). */
  const found = (id: string) => ({
    ios: chain(id).every((n) => !n.props.accessibilityElementsHidden),
    android: chain(id).every((n) => n.props.importantForAccessibility !== 'no-hide-descendants'),
  });
  const YES = { ios: true, android: true };
  const NO = { ios: false, android: false };

  function expectInput(ids: string[], on: boolean) {
    for (const id of ids) {
      expect([id, touchable(id)]).toEqual([id, on]);
      expect([id, found(id)]).toEqual([id, on ? YES : NO]);
    }
  }
  const FIELD = ['paddock', 'board', 'fields-button', 'undo-button', 'app-root'];
  const LIST = ['field-list', 'field-list-scroll', 'field-tile-100', 'field-list-back', 'shop-button'];

  it('a field takes no input until hide, and all of it after; nothing in it is made again', async () => {
    await open({ after: 0 });
    expectInput(['paddock', 'fields-button'], false);
    await layoutPaddock();
    await load(all());
    await wait(1499);
    expect(hides).toEqual([]);
    expectInput(FIELD, false);

    const before = FIELD.map(host);
    const renders = mockSheepRender.mock.calls.length;
    expect(renders).toBeGreaterThan(0);
    await wait(101);
    expect(hides).toHaveLength(1);
    expectInput(FIELD, true);
    FIELD.forEach((id, i) => expect(host(id)).toBe(before[i]));
    expect(mockSheepRender).toHaveBeenCalledTimes(renders);
  });

  it('the list takes no input until hide; after it the field under the list stays hidden', async () => {
    await open({ allCleared: true, after: 0 });
    await layoutPaddock();
    await layoutList();
    await load(all());
    await wait(1499);
    expect(hides).toEqual([]);
    expectInput([...LIST, 'paddock'], false);
    await wait(101);
    expect(hides).toHaveLength(1);
    expectInput(LIST, true);
    expect(found('paddock')).toEqual(NO);
    await press('field-list-back');
    expectInput(FIELD, true);
  });

  it.each([false, true])('after the safety limit it takes input too (launch into the list: %s)', async (allCleared) => {
    await open({ allCleared, after: 0 });
    const ids = allCleared ? LIST : ['paddock', 'fields-button', 'app-root'];
    await wait(2999);
    expectInput(ids, false);
    await wait(1);
    expect(hides).toHaveLength(1);
    expectInput(ids, true);
  });

  it('nothing is blocked when the splash was never started', async () => {
    await open({ start: false });
    await layoutPaddock();
    expectInput(FIELD, true);
  });

  it('its own native view stays when the splash leaves, so that no view under it is moved', async () => {
    await open({ after: 0 });
    const cover = () => host('field-view').parent!;
    expect(cover().props.collapsable).toBe(false);
    expect(styleOf(cover())).toEqual({ flex: 1, pointerEvents: 'none' });
    await wait(3000);
    expect(cover().props.collapsable).toBe(false);
    expect(styleOf(cover())).toEqual({ flex: 1, pointerEvents: 'auto' });
  });
});

/// <reference types="jest" />
/**
 * App and its fonts (art run 4, AC2): nothing but the sky before they settle, then
 * the full app, in the ink fonts or in the system font, for the whole launch.
 *
 * What this models: the real App, screens and `useInkFonts` over an in-memory save,
 * with `expo-font`'s own `useFonts` replaced by a hook the test answers for. What it
 * cannot model: loading the real files and the frames of a cold launch (Verify).
 */
import 'react-native-gesture-handler/jestSetup';

import { act } from 'react';
import { Settings } from 'react-native';
import type { TextStyle } from 'react-native';
import { createRoot } from 'test-renderer';
import type { Root, TestInstance } from 'test-renderer';

import App from '../../../App';
import { LEVELS } from '../../game';
import { defaultProgress, serializeProgress } from '../../play/progress';
import { INK_FAMILY } from '../../theme/inkFamily';
import { FONT_WAIT_MS } from '../../theme/useInkFonts';
import { byTestID, pictures, styleOf, texts } from '../__testutils__/render';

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

// A fresh store per test: a store reads its file once and keeps the answer.
const mockSave: { store: { load: jest.Mock } | null } = { store: null };
jest.mock('../../save/settingsFile');
jest.mock('../../save/progressFile', () => ({
  get progressStore() {
    return mockSave.store;
  },
}));

// Every style the status bar was given, in order.
const mockBars: string[] = [];
jest.mock('expo-status-bar', () => ({
  StatusBar: ({ style }: { style: string }) => {
    mockBars.push(style);
    return null;
  },
}));

// Native Reanimated does not load in Jest.
jest.mock('../Finish');
jest.mock('../TilePops');
jest.mock('../Sheep', () => ({ Sheep: () => null }));

let root: Root;

/** Opens App on field 4, or on the list when every field is cleared. */
async function launch({ first = [false, null] as Answer, allCleared = false } = {}) {
  mockFonts.first = first;
  const fields = Object.fromEntries(
    allCleared ? LEVELS.map((l) => [l.id, { stars: 3 as const, badge: true, bestMoves: l.par }]) : [],
  );
  const text = serializeProgress({ ...defaultProgress(), fields });
  const { createProgressStore, SAVE_NAME } = jest.requireActual('../../save/progressStore');
  const store = createProgressStore({
    read: (name: string) => (name === SAVE_NAME ? text : null),
    write: () => {},
    replace: () => {},
    copy: () => {},
  });
  mockSave.store = { ...store, load: jest.fn(store.load) };
  jest.spyOn(Settings, 'get').mockImplementation(() => (allCleared ? undefined : 4));
  await act(async () => root.render(<App />));
}
const answer = (next: Answer) => act(async () => mockFonts.answer!(next));
const wait = (ms: number) => act(async () => jest.advanceTimersByTime(ms));

const views = (): TestInstance[] => root.container.queryAll((n) => typeof n.type === 'string');

/** The screen is one flat sky view: no words, pictures, buttons or labels. */
function expectOnlySky() {
  expect(texts(root.container)).toEqual([]);
  expect(pictures(root.container)).toEqual([]);
  expect(views().filter((n) => n.props.testID || n.props.accessible || n.props.accessibilityLabel)).toEqual([]);
  const filled = views().filter((n) => styleOf(n).backgroundColor !== undefined);
  expect(filled.map(styleOf)).toEqual([{ flex: 1, backgroundColor: '#8ec9cb' }]);
  expect(filled[0].children).toEqual([]);
}

/** The font of every text on the screen: a family, or `system` for the bold system font. */
function fontsShown(): Set<string> {
  const shown = texts(root.container).map((n) => {
    // A text inside another text takes the font of the one around it.
    const chain: TestInstance[] = [];
    for (let at: TestInstance | null = n; at; at = at.parent) chain.unshift(at);
    const { fontFamily, fontWeight } = Object.assign({}, ...chain.filter((c) => c.type === 'Text').map(styleOf)) as TextStyle;
    return fontFamily ?? (fontWeight === '700' ? 'system' : `system at weight ${fontWeight}`);
  });
  return new Set(shown);
}
const INK = new Set<string>([INK_FAMILY.brush, INK_FAMILY.hand]);
const SYSTEM = new Set(['system']);

beforeEach(() => {
  jest.useFakeTimers();
  mockBars.length = 0;
  root = createRoot({ textComponentTypes: ['Text', 'RCTText'] });
});
afterEach(async () => {
  await act(async () => root.unmount());
  jest.useRealTimers();
  jest.restoreAllMocks();
});

const title = () => byTestID(root.container, 'field-title').children;

it.each([false, true])('no text before the fonts: only the sky (launch into the list: %s)', async (allCleared) => {
  await launch({ allCleared });
  expectOnlySky();
  await wait(FONT_WAIT_MS - 1);
  expectOnlySky();
  expect(new Set(mockBars)).toEqual(new Set(['dark']));
});

it('loads the save and the first field without waiting, and only once', async () => {
  await launch();
  expect(mockSave.store!.load).toHaveBeenCalledTimes(1);
  expect(Settings.get).toHaveBeenCalledTimes(1);
  await answer([true, null]);
  expect(title()).toEqual(['Field 4']);
  expect(mockSave.store!.load).toHaveBeenCalledTimes(1);
  expect(Settings.get).toHaveBeenCalledTimes(1);
});

it('opens the full app in the ink fonts once they load', async () => {
  await launch();
  await answer([true, null]);
  expect(title()).toEqual(['Field 4']);
  expect(fontsShown()).toEqual(INK);
});

it('shows the app on the first render when the fonts are already loaded', async () => {
  await launch({ first: [true, null] });
  expect(title()).toEqual(['Field 4']);
});

it('opens the full app in the system font after 1 s, and a late load does not switch', async () => {
  await launch();
  await wait(1000);
  expect(title()).toEqual(['Field 4']);
  expect(fontsShown()).toEqual(SYSTEM);
  await answer([true, null]);
  await wait(1000);
  expect(fontsShown()).toEqual(SYSTEM);
});

it('opens the full app in the system font at once after an error', async () => {
  await launch();
  await answer([false, new Error('no font')]);
  expect(title()).toEqual(['Field 4']);
  expect(fontsShown()).toEqual(SYSTEM);
});

it('the list opens in the chosen font too', async () => {
  await launch({ allCleared: true });
  await wait(1000);
  expect(byTestID(root.container, 'field-list')).toBeTruthy();
  expect(fontsShown()).toEqual(SYSTEM);
});

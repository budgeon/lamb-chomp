/// <reference types="jest" />
/**
 * Equipped cosmetics on the board (coin-shop plan T4, AC7).
 *
 * What this models: the real `Board`, `Cell` and `Sheep` components rendered with
 * `test-renderer` from a hand-built board view that holds every cell kind on both
 * checkerboard shades, plus two sheep (one selected, so the ring renders).
 * Reanimated gets the same thin mock as Sheep.runEnd.test.tsx. Colours are read
 * from the host views' flattened styles. Not modelled: real pixels (the Verify
 * screenshot `cmp` covers the starter's pixel identity on device).
 */
import { act } from 'react';
import { StyleSheet } from 'react-native';
import { createRoot } from 'test-renderer';
import type { Root, TestInstance } from 'test-renderer';

import type { BoardView, CellKind } from '../../play/boardView';
import { FENCE_LOOKS, PADDOCK_LOOKS, SHEEP_LOOKS, STARTER_LOOK } from '../../theme/cosmetics';
import type { Look } from '../../theme/cosmetics';
import { palette } from '../../theme/palette';
import { Board } from '../Board';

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

const CELL = 40;
const KINDS: CellKind[] = [
  'grass',
  'tall grass',
  'soil',
  'rock',
  'mud',
  'flowerbed',
  'trampled flowerbed',
];

/** 7 × 2: row 0 holds every kind once, row 1 repeats it on the other checker shade. */
function makeBoard(): BoardView {
  const width = KINDS.length;
  const cells = [0, 1].flatMap((y) =>
    KINDS.map((kind, x) => ({
      p: y * width + x,
      x,
      y,
      kind,
      testID: `cell-${x}-${y}`,
      label: `${kind}, column ${x + 1}, row ${y + 1}`,
    })),
  );
  const sheep = [
    { i: 0, p: 2, x: 2, y: 0, selected: true },
    { i: 1, p: 9, x: 2, y: 1, selected: false },
  ].map((s) => ({
    ...s,
    testID: `sheep-${s.i}`,
    label: `Sheep ${s.i + 1}${s.selected ? ', selected' : ''}, column ${s.x + 1}, row ${s.y + 1}`,
    selectable: true,
  }));
  return { width, height: 2, cells, sheep };
}

const BOARD = makeBoard();

/** A paid look in every slot: Black Sheep, Hawthorn Hedge, Autumn Field. */
const THEMED: Look = {
  sheep: SHEEP_LOOKS['skin-black'],
  fence: FENCE_LOOKS['fence-hedge'],
  paddock: PADDOCK_LOOKS['paddock-autumn'],
};

let root: Root;

async function render(look?: Look) {
  await act(async () =>
    root.render(
      <Board board={BOARD} cell={CELL} run={null} onRunEnd={() => {}} {...(look ? { look } : {})} />,
    ),
  );
}

const one = (id: string): TestInstance => {
  const found = root.container.queryAll((n) => n.props.testID === id);
  expect(found).toHaveLength(1);
  return found[0];
};
const style = (n: TestInstance) => StyleSheet.flatten(n.props.style);
const hostChildren = (n: TestInstance) =>
  n.children.filter((c): c is TestInstance => typeof c !== 'string');
const cellId = (kind: CellKind, alt: boolean) => {
  const x = KINDS.indexOf(kind);
  // alt = (x + y) odd
  const y = (x % 2 === 1) === alt ? 0 : 1;
  return `cell-${x}-${y}`;
};
const cellBg = (kind: CellKind, alt: boolean) => style(one(cellId(kind, alt))).backgroundColor;
/** Every non-tile colour inside a cell: its marker or trampled fragments. */
const cellMarks = (kind: CellKind, alt: boolean) =>
  hostChildren(one(cellId(kind, alt))).map((c) => style(c).backgroundColor);
const wool = (id: string) => style(hostChildren(one(id))[0]).backgroundColor;
const face = (id: string) => style(hostChildren(one(id))[1]).backgroundColor;

/** testID and accessibility label of every element that has a testID, in tree order. */
const identities = () =>
  root.container
    .queryAll((n) => typeof n.props.testID === 'string')
    .map((n) => [n.props.testID, n.props.accessibilityLabel ?? null]);

/** The marker and trampled colours, which no look may change. */
function fixedMarks() {
  return {
    rock: [cellMarks('rock', false), cellMarks('rock', true)],
    mud: [cellMarks('mud', false), cellMarks('mud', true)],
    flowerbed: [cellMarks('flowerbed', false), cellMarks('flowerbed', true)],
    trampled: [
      cellBg('trampled flowerbed', false),
      cellBg('trampled flowerbed', true),
      cellMarks('trampled flowerbed', false),
    ],
  };
}

const EXPECTED_FIXED = {
  rock: [[palette.rock], [palette.rock]],
  mud: [[palette.mud], [palette.mud]],
  flowerbed: [[palette.petal], [palette.petal]],
  trampled: [
    palette.trampled,
    palette.trampledAlt,
    [
      palette.petalPale,
      palette.petalTrampled,
      palette.petalTrampled,
      palette.petalTrampled,
      palette.petalTrampled,
      palette.petalPale,
      palette.petalPale,
    ],
  ],
};

beforeEach(() => {
  jest.useFakeTimers();
  root = createRoot();
});

afterEach(async () => {
  await act(async () => root.unmount());
  jest.useRealTimers();
});

describe('Board with no look renders today\'s palette (AC7)', () => {
  it('fence, soil, tiles, markers and sheep are the palette colours', async () => {
    await render();
    const fence = style(one('board'));
    expect(fence.borderColor).toBe(palette.fence);
    expect(fence.backgroundColor).toBe(palette.soil);
    expect([cellBg('grass', false), cellBg('grass', true)]).toEqual([palette.grass, palette.grassAlt]);
    expect([cellBg('flowerbed', false), cellBg('flowerbed', true)]).toEqual([
      palette.grass,
      palette.grassAlt,
    ]);
    expect([cellBg('tall grass', false), cellBg('tall grass', true)]).toEqual([
      palette.tall,
      palette.tallAlt,
    ]);
    for (const k of ['soil', 'rock', 'mud'] as const) {
      expect([cellBg(k, false), cellBg(k, true)]).toEqual([palette.soil, palette.soilAlt]);
    }
    expect(fixedMarks()).toEqual(EXPECTED_FIXED);
    for (const id of ['sheep-0', 'sheep-1']) {
      expect([wool(id), face(id)]).toEqual([palette.wool, palette.sheepFace]);
    }
    expect(style(one('sheep-0-selected')).borderColor).toBe(palette.butter);
  });

  it('passing STARTER_LOOK explicitly renders the same tree as no look', async () => {
    await render();
    const before = root.container.queryAll(() => true).map((n) => StyleSheet.flatten(n.props.style));
    await render(STARTER_LOOK);
    const after = root.container.queryAll(() => true).map((n) => StyleSheet.flatten(n.props.style));
    expect(after).toEqual(before);
  });

  it('a custom testID replaces "board"; the default is "board"', async () => {
    await act(async () =>
      root.render(
        <Board board={BOARD} cell={CELL} run={null} onRunEnd={() => {}} testID="shop-preview" />,
      ),
    );
    expect(root.container.queryAll((n) => n.props.testID === 'board')).toHaveLength(0);
    expect(one('shop-preview')).toBeTruthy();
  });
});

describe('Board with Autumn Field, Hawthorn Hedge and Black Sheep (AC7)', () => {
  it('renders the themed grass, tall grass, soil, fence and sheep colours', async () => {
    await render(THEMED);
    const p = PADDOCK_LOOKS['paddock-autumn'];
    const fence = style(one('board'));
    expect(fence.borderColor).toBe(FENCE_LOOKS['fence-hedge'].fence);
    expect(fence.backgroundColor).toBe(p.soil);
    expect([cellBg('grass', false), cellBg('grass', true)]).toEqual([p.grass, p.grassAlt]);
    expect([cellBg('flowerbed', false), cellBg('flowerbed', true)]).toEqual([p.grass, p.grassAlt]);
    expect([cellBg('tall grass', false), cellBg('tall grass', true)]).toEqual([p.tall, p.tallAlt]);
    for (const k of ['soil', 'rock', 'mud'] as const) {
      expect([cellBg(k, false), cellBg(k, true)]).toEqual([p.soil, p.soilAlt]);
    }
    const skin = SHEEP_LOOKS['skin-black'];
    for (const id of ['sheep-0', 'sheep-1']) {
      expect([wool(id), face(id)]).toEqual([skin.wool, skin.face]);
    }
  });

  it('keeps rock, mud, flowerbed, trampled and ring colours at the palette', async () => {
    await render(THEMED);
    expect(fixedMarks()).toEqual(EXPECTED_FIXED);
    expect(style(one('sheep-0-selected')).borderColor).toBe(palette.butter);
  });

  it('every testID and label equals the starter render\'s', async () => {
    await render();
    const starter = identities();
    expect(starter.length).toBe(1 + BOARD.cells.length + BOARD.sheep.length + 1);
    await render(THEMED);
    expect(identities()).toEqual(starter);
  });
});

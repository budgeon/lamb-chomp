/// <reference types="jest" />
/**
 * Equipped cosmetics on the board (coin-shop plan T4, AC7).
 *
 * What this models: the real `Board`, `Cell` and `Sheep` components rendered with
 * `test-renderer` from a hand-built board view that holds every cell kind on two
 * rows, plus two sheep (one selected, so the ring renders).
 * Reanimated gets the same thin mock as Sheep.runEnd.test.tsx. Colours are read
 * from the host views' flattened styles, and tiles and sheep from the picture files
 * their images point to (Jest turns `require('x.png')` into `{ testUri: '…/x.png' }`).
 * Not modelled: real pixels (screenshots on the device).
 */
import { act } from 'react';
import type { ComponentProps } from 'react';
import { StyleSheet, View } from 'react-native';
import { createRoot } from 'test-renderer';
import type { Root, TestInstance } from 'test-renderer';

import type { BoardView, CellKind } from '../../play/boardView';
import { fenceLayout } from '../../play/fenceArt';
import type { FenceId } from '../../play/fenceArt';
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

/** 7 × 2: row 0 holds every kind once, row 1 repeats it, mostly with other variants. */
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

async function render(look?: Look, more: Partial<ComponentProps<typeof Board>> = {}) {
  await act(async () =>
    root.render(
      <Board
        board={BOARD}
        cell={CELL}
        run={null}
        onRunEnd={() => {}}
        {...(look ? { look } : {})}
        {...more}
      />,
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
/** The board's layers, in paint order: far fence, paper, near fence, grid (tiles, sheep, overlay). */
const layers = () => {
  const all = hostChildren(one('board'));
  expect(all).toHaveLength(4);
  const [back, paper, front, grid] = all;
  return { back, paper, front, grid };
};
/** The paper behind the tiles: it shows between them and 2 pt round the grid. */
const paper = () => {
  const { backgroundColor, borderRadius } = style(layers().paper);
  return { backgroundColor, borderRadius };
};
/** The pictures inside a view, in paint order. */
const images = (n: TestInstance) => n.queryAll((c) => c.props.source !== undefined);
const fileOf = (image: TestInstance) => {
  const { testUri } = [image.props.source].flat()[0] as { testUri: string };
  return testUri.split(/assets\/(?:tiles|sheep|fences)\//)[1];
};
const isFrom = (folder: string) => (image: TestInstance) =>
  ([image.props.source].flat()[0] as { testUri: string }).testUri.includes(`assets/${folder}/`);
const isTile = isFrom('tiles');
const isSheep = isFrom('sheep');
/** The files of a fence round the test board, as its layout orders them. */
const fenceFiles = (id: FenceId) => {
  const { back, front } = fenceLayout(id, BOARD.width * CELL, BOARD.height * CELL, 2);
  return { back: back.map((p) => `${p.part}.png`), front: front.map((p) => `${p.part}.png`) };
};
const shownFence = () => {
  const { back, front } = layers();
  return { back: images(back).map(fileOf), front: images(front).map(fileOf) };
};
/** Whether a picture shows: neither it nor a view around it is hidden. */
const shows = (image: TestInstance) => {
  for (let n: TestInstance | null = image; n; n = n.parent) {
    if (StyleSheet.flatten(n.props.style)?.opacity === 0) return false;
  }
  return true;
};
const filesIn = (id: string) => images(one(id)).map(fileOf);
/** Every cell's pictures, by testID. */
const allFiles = () => Object.fromEntries(BOARD.cells.map((c) => [c.testID, filesIn(c.testID)]));

/** Every kind on both rows of the test board: the ground picture, then the piece over it. */
const expectedFiles = (paddock: string) => ({
  'cell-0-0': [`${paddock}-grass-0.png`],
  'cell-1-0': [`${paddock}-tall-0.png`],
  'cell-2-0': [`${paddock}-soil-2.png`],
  'cell-3-0': [`${paddock}-soil-0.png`, 'rock-1.png'],
  'cell-4-0': [`${paddock}-soil-0.png`, 'mud.png'],
  'cell-5-0': [`${paddock}-soil-0.png`, 'flowerbed.png'],
  'cell-6-0': [`${paddock}-soil-0.png`, 'trampled-flowerbed.png'],
  'cell-0-1': [`${paddock}-grass-2.png`],
  'cell-1-1': [`${paddock}-tall-1.png`],
  'cell-2-1': [`${paddock}-soil-1.png`],
  'cell-3-1': [`${paddock}-soil-0.png`, 'rock-0.png'],
  'cell-4-1': [`${paddock}-soil-0.png`, 'mud.png'],
  'cell-5-1': [`${paddock}-soil-0.png`, 'flowerbed.png'],
  'cell-6-1': [`${paddock}-soil-0.png`, 'trampled-flowerbed.png'],
});
/** A view's style and, for a tile picture, its source. */
const drawn = (n: TestInstance) => [style(n), n.props.source];
/** The pictures a sheep shows, back to front: shadow, ring (when selected), body, head. */
const sheepFiles = (id: string) => images(one(id).parent!).filter(shows).map(fileOf);
/** No flat oval is left: nothing in a sheep has a colour, border or rounded corner. */
const flatParts = (id: string) =>
  one(id)
    .parent!.queryAll(() => true)
    .filter((n) => {
      const { backgroundColor, borderWidth, borderRadius } = style(n) ?? {};
      return [backgroundColor, borderWidth, borderRadius].some((v) => v !== undefined);
    });

/** testID and accessibility label of every element that has a testID, in tree order. */
const identities = () =>
  root.container
    .queryAll((n) => typeof n.props.testID === 'string')
    .map((n) => [n.props.testID, n.props.accessibilityLabel ?? null]);

/**
 * What `identities()` gave for this board before the tiles were drawn (AC12). The
 * pictures must not add, rename or reorder anything VoiceOver or Maestro reads.
 */
const IDENTITIES = [
  ['board', null],
  ['cell-0-0', 'grass, column 1, row 1'],
  ['cell-1-0', 'tall grass, column 2, row 1'],
  ['cell-2-0', 'soil, column 3, row 1'],
  ['cell-3-0', 'rock, column 4, row 1'],
  ['cell-4-0', 'mud, column 5, row 1'],
  ['cell-5-0', 'flowerbed, column 6, row 1'],
  ['cell-6-0', 'trampled flowerbed, column 7, row 1'],
  ['cell-0-1', 'grass, column 1, row 2'],
  ['cell-1-1', 'tall grass, column 2, row 2'],
  ['cell-2-1', 'soil, column 3, row 2'],
  ['cell-3-1', 'rock, column 4, row 2'],
  ['cell-4-1', 'mud, column 5, row 2'],
  ['cell-5-1', 'flowerbed, column 6, row 2'],
  ['cell-6-1', 'trampled flowerbed, column 7, row 2'],
  ['sheep-0-selected', null],
  ['sheep-0', 'Sheep 1, selected, column 3, row 1'],
  ['sheep-1', 'Sheep 2, column 3, row 2'],
];

beforeEach(() => {
  jest.useFakeTimers();
  root = createRoot();
});

afterEach(async () => {
  await act(async () => root.unmount());
  jest.useRealTimers();
});

describe('Board with no look renders the starter look (AC7)', () => {
  it('fence, paper, tile pictures and sheep are the starter ones', async () => {
    await render();
    expect(shownFence()).toEqual(fenceFiles('fence-timber'));
    expect(paper()).toEqual({ backgroundColor: palette.paper, borderRadius: 6 });
    expect(allFiles()).toEqual(expectedFiles('summer'));
    // With no poses, a sheep is thin.
    expect(sheepFiles('sheep-0')).toEqual([
      'shadow-thin.png',
      'ring.png',
      'classic-thin-body.png',
      'classic-thin-head.png',
    ]);
    expect(sheepFiles('sheep-1')).toEqual([
      'shadow-thin.png',
      'classic-thin-body.png',
      'classic-thin-head.png',
    ]);
    for (const id of ['sheep-0', 'sheep-1']) expect(flatParts(id)).toEqual([]);
  });

  it('no flat tile colour is left: cells have no background', async () => {
    await render();
    for (const c of BOARD.cells) {
      const views = [one(c.testID), ...one(c.testID).queryAll(() => true)];
      expect(views.map((n) => style(n)?.backgroundColor)).toEqual(views.map(() => undefined));
    }
  });

  it('passing STARTER_LOOK explicitly renders the same tree as no look', async () => {
    await render();
    const before = root.container.queryAll(() => true).map(drawn);
    await render(STARTER_LOOK);
    const after = root.container.queryAll(() => true).map(drawn);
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
  it('renders the Autumn pictures and paper, and the themed fence and sheep', async () => {
    await render(THEMED);
    expect(shownFence()).toEqual(fenceFiles('fence-hedge'));
    expect(paper()).toEqual({ backgroundColor: PADDOCK_LOOKS['paddock-autumn'].paper, borderRadius: 6 });
    // Rock, mud and flowerbed pictures are the same in every paddock, on themed soil.
    expect(allFiles()).toEqual(expectedFiles('autumn'));
    expect(sheepFiles('sheep-0')).toEqual([
      'shadow-thin.png',
      'ring.png',
      'black-thin-body.png',
      'black-thin-head.png',
    ]);
    expect(sheepFiles('sheep-1')).toEqual([
      'shadow-thin.png',
      'black-thin-body.png',
      'black-thin-head.png',
    ]);
  });

  it('keeps the same ring', async () => {
    await render(THEMED);
    expect(filesIn('sheep-0-selected')).toEqual(['ring.png']);
  });

  it('every testID and label equals the starter render\'s', async () => {
    await render();
    const starter = identities();
    expect(starter).toEqual(IDENTITIES);
    await render(THEMED);
    expect(identities()).toEqual(starter);
  });
});

describe('tile pictures (D10)', () => {
  /** The test board with other kinds in some cells. */
  const withKinds = (kinds: Record<string, CellKind>): BoardView => ({
    ...BOARD,
    cells: BOARD.cells.map((c) => ({ ...c, kind: kinds[c.testID] ?? c.kind })),
  });

  it('a grazed cell and its undo give the same pictures as a fresh board (AC3), on the same views (AC16)', async () => {
    await render();
    const before = allFiles();
    const views = ['cell-0-0', 'cell-1-1'].map((id) => images(one(id))[0]);

    await render(undefined, { board: withKinds({ 'cell-0-0': 'soil', 'cell-1-1': 'grass' }) });
    expect(allFiles()).toEqual({
      ...before,
      'cell-0-0': ['summer-soil-0.png'],
      'cell-1-1': ['summer-grass-0.png'],
    });
    // iOS keeps showing the old picture until the new one is ready only if the view is kept.
    expect(images(one('cell-0-0'))[0] === views[0]).toBe(true);
    expect(images(one('cell-1-1'))[0] === views[1]).toBe(true);

    await render();
    expect(allFiles()).toEqual(before);
    expect(images(one('cell-0-0'))[0] === views[0]).toBe(true);

    await act(async () => root.unmount());
    root = createRoot();
    await render();
    expect(allFiles()).toEqual(before);
  });

  it('trampling a flowerbed and undoing it changes only the piece (AC15)', async () => {
    await render();
    const [ground, piece] = images(one('cell-5-0'));
    const same = () => {
      const now = images(one('cell-5-0'));
      return now.length === 2 && now[0] === ground && now[1] === piece;
    };
    await render(undefined, { board: withKinds({ 'cell-5-0': 'trampled flowerbed' }) });
    expect(filesIn('cell-5-0')).toEqual(['summer-soil-0.png', 'trampled-flowerbed.png']);
    expect(same()).toBe(true);
    await render();
    expect(filesIn('cell-5-0')).toEqual(['summer-soil-0.png', 'flowerbed.png']);
    expect(same()).toBe(true);
  });

  it('cells are drawn row by row from the top, then every sheep (AC4)', async () => {
    await render();
    const { grid } = layers();
    const drawnIds = hostChildren(grid).map((child) => {
      const own = [child, ...child.queryAll(() => true)].map((n) => n.props.testID);
      return own.find((id) => /^(cell-\d+-\d+|sheep-\d+)$/.test(id ?? ''));
    });
    expect(drawnIds).toEqual([
      ...[0, 1, 2, 3, 4, 5, 6].map((x) => `cell-${x}-0`),
      ...[0, 1, 2, 3, 4, 5, 6].map((x) => `cell-${x}-1`),
      'sheep-0',
      'sheep-1',
    ]);
    // Nothing overrides that order.
    const all = root.container.queryAll(() => true);
    expect(all.filter((n) => style(n)?.zIndex !== undefined)).toEqual([]);
  });

  it.each([
    [76, { left: -8, top: -19, width: 92, height: 99 }],
    [38, { left: -4, top: -9.5, width: 46, height: 49.5 }],
  ])('at %i pt a picture covers its cell plus the margins, never fades, and is silent (AC12, AC16)', async (cell, box) => {
    await render(undefined, { cell });
    const pictures = images(root.container).filter(isTile);
    expect(pictures).toHaveLength(14 + 8);
    for (const image of pictures) {
      const { position, left, top, width, height } = style(image);
      expect({ position, left, top, width, height }).toEqual({ position: 'absolute', ...box });
      expect(image.props).toMatchObject({ fadeDuration: 0, accessible: false, resizeMode: 'stretch' });
      for (const prop of ['testID', 'accessibilityLabel', 'alt']) {
        expect(image.props[prop]).toBeUndefined();
      }
    }
  });

  it.each([
    [76, { left: -8, top: -4, width: 92, height: 86 }],
    [38, { left: -4, top: -2, width: 46, height: 43 }],
  ])('at %i pt a sheep picture covers its cell plus the margins, never fades, and is silent (AC20)', async (cell, box) => {
    await render(undefined, { cell });
    const pictures = images(root.container).filter(isSheep);
    // Per sheep: shadow, body, head and closed-eye head in three sizes. One ring.
    expect(pictures).toHaveLength(2 * 12 + 1);
    for (const image of pictures) {
      const { position, left, top, width, height } = style(image);
      expect({ position, left, top, width, height }).toEqual({ position: 'absolute', ...box });
      expect(image.props).toMatchObject({ fadeDuration: 0, accessible: false, resizeMode: 'stretch' });
      for (const prop of ['testID', 'accessibilityLabel', 'alt']) {
        expect(image.props[prop]).toBeUndefined();
      }
    }
  });

  it('the fence and cells do not clip; the overlay is clipped to the inside corners (AC8, AC17)', async () => {
    await render(undefined, { overlay: <View testID="probe-overlay" /> });
    const board = one('board');
    const { back, paper: sheet, front, grid } = layers();
    for (const n of [board, back, sheet, front, grid, ...BOARD.cells.map((c) => one(c.testID))]) {
      expect(style(n).overflow).toBeUndefined();
    }
    const clip = one('probe-overlay').parent!;
    expect(hostChildren(grid).at(-1) === clip).toBe(true);
    expect(style(clip)).toEqual({
      position: 'absolute',
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
      overflow: 'hidden',
      borderRadius: 4, // the paper's 6, less its 2 pt rim
      pointerEvents: 'none',
    });
  });
});

describe('drawn fence (D10, art run 3)', () => {
  it('the grid sits 6 pt inside the board, and the board keeps its size (AC1)', async () => {
    await render();
    const { back, paper: sheet, front, grid } = layers();
    expect(style(one('board'))).toEqual({ padding: 6, width: 7 * CELL + 12, height: 2 * CELL + 12 });
    expect(style(grid)).toEqual({ flexDirection: 'row', flexWrap: 'wrap', width: 7 * CELL, height: 2 * CELL });
    // Absolute views start at the board's corner, not inside its padding.
    for (const layer of [back, front]) {
      expect(style(layer)).toMatchObject({ position: 'absolute', left: 6, top: 6, width: 7 * CELL, height: 2 * CELL });
    }
    expect(style(sheet)).toMatchObject({ position: 'absolute', left: 4, top: 4, width: 7 * CELL + 4, height: 2 * CELL + 4 });
  });

  it('the fence is behind the tiles: far fence, paper, near fence, then the grid with the overlay last (AC9)', async () => {
    await render(undefined, { overlay: <View testID="probe-overlay" /> });
    const { back, paper: sheet, front, grid } = layers();
    expect(images(back).filter(isFrom('fences')).length).toBeGreaterThan(0);
    expect(images(back).every(isFrom('fences'))).toBe(true);
    expect(images(sheet)).toEqual([]);
    expect(style(sheet).backgroundColor).toBe(palette.paper);
    expect(images(front).filter(isFrom('fences')).length).toBeGreaterThan(0);
    expect(images(front).every(isFrom('fences'))).toBe(true);
    expect(images(grid).some(isFrom('fences'))).toBe(false);
    expect(hostChildren(grid).at(-1) === one('probe-overlay').parent).toBe(true);
  });
});

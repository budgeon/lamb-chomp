/// <reference types="jest" />
/**
 * FieldScreen passes its `look` to the board (coin-shop plan T4/T5b, AC7), and each
 * sheep's size and side (art run 2, AC2, AC3) and its munches (AC8 to AC10).
 *
 * What this models: the real FieldScreen, Board and Cell rendered with
 * `test-renderer` inside the gesture and safe-area providers; Sheep is a plain
 * view that records the skin, pose, run and munch it was given, so a test ends runs by
 * hand. Swipes go through the real RNGH callback pipeline and buttons through
 * `onClick`, as in FieldScreen.controls.test.tsx. Colours are read from the host
 * views' flattened styles, and tiles from the picture files. Not modelled: pixels
 * (Verify screenshots).
 */
import 'react-native-gesture-handler/jestSetup';

import { act } from 'react';
import { StyleSheet } from 'react-native';
import { createRoot } from 'test-renderer';
import type { Root, TestInstance } from 'test-renderer';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import type { TouchData, useManualGesture as UseManualGesture } from 'react-native-gesture-handler';
import { createGestureController } from 'react-native-gesture-handler/jest-utils';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import type { Dir } from '../../game';
import { levelById } from '../../game/__testutils__/levels';
import { fenceLayout } from '../../play/fenceArt';
import type { Munch, Run } from '../../play/session';
import type { SheepPose } from '../../play/sheepPose';
import { FENCE_LOOKS, PADDOCK_LOOKS, SHEEP_LOOKS, STARTER_LOOK } from '../../theme/cosmetics';
import type { Look, SheepLook } from '../../theme/cosmetics';
import { FieldScreen } from '../FieldScreen';

// Capture the paddock gesture, and record GestureStateManager calls, as in
// FieldScreen.controls.test.tsx.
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

// The skin each sheep was last rendered with, by testID.
const mockSkins: Record<string, SheepLook> = {};
// Sheep 0's latest pose, run and munch.
const mockSheep: {
  pose: SheepPose | null;
  run: Run | null;
  munch: Munch | null;
  busy: boolean;
  onRunEnd: ((id: number) => void) | null;
} = {
  pose: null,
  run: null,
  munch: null,
  busy: false,
  onRunEnd: null,
};
// Counts the fence's renders: each layer works out its layout once per render.
jest.mock('../../play/fenceArt', () => {
  const actual = jest.requireActual('../../play/fenceArt');
  return { ...actual, fenceLayout: jest.fn(actual.fenceLayout) };
});
// The finish's Jest stand-in (Reduce Motion on by default: the card shows at once).
jest.mock('../Finish');
jest.mock('../TilePops');
jest.mock('../Sheep', () => {
  const { View } = jest.requireActual('react-native');
  return {
    Sheep: ({
      view,
      skin,
      size,
      side,
      run,
      munch,
      busy,
      onRunEnd,
    }: SheepPose & {
      view: { testID: string; label: string };
      skin: SheepLook;
      run: Run | null;
      munch: Munch | null;
      busy: boolean;
      onRunEnd: (id: number) => void;
    }) => {
      mockSkins[view.testID] = skin;
      if (view.testID === 'sheep-0') {
        Object.assign(mockSheep, { pose: { size, side }, run, munch, busy, onRunEnd });
      }
      return <View testID={view.testID} accessibilityLabel={view.label} />;
    },
  };
});

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const metrics = {
  frame: { x: 0, y: 0, width: 375, height: 667 },
  insets: { top: 20, left: 0, right: 0, bottom: 0 },
};

/** Black Sheep, Hawthorn Hedge and Moonlit Pasture. */
const THEMED: Look = {
  sheep: SHEEP_LOOKS['skin-black'],
  fence: FENCE_LOOKS['fence-hedge'],
  paddock: PADDOCK_LOOKS['paddock-moonlit'],
};

let root: Root;

function host(id: string): TestInstance {
  const found = root.container.queryAll((n) => n.props.testID === id && typeof n.type === 'string');
  expect(found).toHaveLength(1);
  return found[0];
}
/** The colour behind the tiles: the paper, over the far fence. */
const paper = () =>
  StyleSheet.flatten((host('board').children[1] as TestInstance).props.style).backgroundColor;
/** The kinds of fence picture round the board: `timber`, `picket` or `hedge`. */
const fenceKinds = () => [
  ...new Set(
    host('board')
      .queryAll((n) => n.props.source !== undefined)
      .map((n) => ([n.props.source].flat()[0] as { testUri: string }).testUri.split('assets/fences/')[1])
      .filter((file) => file !== undefined)
      .map((file) => file.split('-')[0]),
  ),
];
/** The picture files a cell shows, bottom first. */
const tileFiles = (cell: TestInstance) =>
  cell
    .queryAll((n) => n.props.source !== undefined)
    .map((n) => ([n.props.source].flat()[0] as { testUri: string }).testUri.split('assets/tiles/')[1]);

/** Mounts field 1 (cells 0,0 and 1,0 are grass, two different drawings) and lays out the paddock. */
function mount(look?: Look) {
  const level = levelById('field-01');
  act(() => {
    root.render(
      <GestureHandlerRootView style={{ flex: 1 }}>
        <SafeAreaProvider initialMetrics={metrics}>
          <FieldScreen
            level={level}
            index={0}
            best={undefined}
            onClear={jest.fn()}
            onOpenFields={() => {}}
            {...(look ? { look } : {})}
          />
        </SafeAreaProvider>
      </GestureHandlerRootView>,
    );
  });
  act(() => {
    host('paddock').props.onLayout({ nativeEvent: { layout: { x: 0, y: 0, width: 375, height: 400 } } });
  });
}

function finger(id: number, absoluteX: number, absoluteY: number): TouchData {
  return { id, x: absoluteX, y: absoluteY, absoluteX, absoluteY };
}

// TouchEventType values from RNGH.
const [TOUCHES_DOWN, TOUCHES_MOVE, TOUCHES_UP] = [1, 2, 3];

function touches(eventType: number, at: TouchData) {
  const handler = capturedPan!.detectorCallbacks.jsEventHandler as (e: unknown) => void;
  handler({
    handlerTag: capturedPan!.handlerTag,
    numberOfTouches: 1,
    state: 0,
    eventType,
    allTouches: [at],
    changedTouches: [at],
    pointerType: 0,
  });
}

const VECTOR: Record<Dir, [number, number]> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };

/** A one-finger 40 pt swipe on the paddock. */
function swipe(dir: Dir) {
  const [dx, dy] = VECTOR[dir];
  const pan = createGestureController(capturedPan!);
  const at = (d: number) => finger(0, 200 + dx * d, 300 + dy * d);
  act(() => {
    touches(TOUCHES_DOWN, at(0));
    pan.begin();
    touches(TOUCHES_MOVE, at(40));
    touches(TOUCHES_UP, at(40));
    pan.fail();
  });
}

/** Ends the run sheep 0 is playing, as Sheep's animation callback would. */
function endRun() {
  const run = mockSheep.run;
  if (!run) throw new Error('no run to end');
  act(() => mockSheep.onRunEnd!(run.id));
}

function press(id: string) {
  const button = host(id);
  act(() => button.props.onClick({ currentTarget: button, target: button, nativeEvent: {} }));
}

beforeEach(() => {
  jest.mocked(fenceLayout).mockClear();
  Object.assign(mockSheep, { pose: null, run: null, munch: null, busy: false, onRunEnd: null });
  for (const k of Object.keys(mockSkins)) delete mockSkins[k];
  root = createRoot();
});

afterEach(() => {
  act(() => root.unmount());
});

describe('FieldScreen look (AC7)', () => {
  it('with no look, the board renders the starter look', () => {
    mount();
    expect(fenceKinds()).toEqual(['timber']);
    expect(paper()).toBe(STARTER_LOOK.paddock.paper);
    expect(tileFiles(host('cell-0-0'))).toEqual(['summer-grass-0.png']);
    expect(tileFiles(host('cell-1-0'))).toEqual(['summer-grass-1.png']);
    expect(mockSkins['sheep-0']).toBe(STARTER_LOOK.sheep);
  });

  it('a look passed in reaches the board: fence, paddock tiles and sheep skin', () => {
    mount(THEMED);
    expect(fenceKinds()).toEqual(['hedge']);
    expect(paper()).toBe(THEMED.paddock.paper);
    expect(tileFiles(host('cell-0-0'))).toEqual(['moonlit-grass-0.png']);
    expect(tileFiles(host('cell-1-0'))).toEqual(['moonlit-grass-1.png']);
    expect(mockSkins['sheep-0']).toBe(THEMED.sheep);
  });
});

describe('the fence stays still in play (AC23)', () => {
  it('the fence does not re-render on a run, move, blocked swipe, undo or restart', () => {
    mount();
    const renders = jest.mocked(fenceLayout);
    // The far and the near layer, once each.
    expect(renders).toHaveBeenCalledTimes(2);
    for (const dir of ['up', 'left'] as const) {
      swipe(dir);
      expect(mockSheep.run).not.toBeNull();
      endRun();
    }
    swipe('left');
    expect(mockSheep.run).toBeNull();
    press('undo-button');
    press('restart-button');
    expect(host('moves-count').children.join('')).toBe('0');
    expect(renders).toHaveBeenCalledTimes(2);
  });
});

describe('FieldScreen passes each sheep its size and side (AC2, AC3)', () => {
  it('they follow swipe, run end, undo and restart', () => {
    mount();
    const pose = () => mockSheep.pose;
    expect(pose()).toEqual({ size: 'thin', side: 'left' });

    for (const dir of ['up', 'left', 'down'] as const) {
      swipe(dir);
      expect(mockSheep.run).not.toBeNull();
      endRun();
    }
    expect(pose()).toEqual({ size: 'half', side: 'left' });

    // It turns when the run starts, and grows when the run ends.
    swipe('right');
    expect(mockSheep.run).not.toBeNull();
    expect(pose()).toEqual({ size: 'half', side: 'right' });
    endRun();
    expect(pose()).toEqual({ size: 'full', side: 'right' });

    press('undo-button');
    expect(pose()).toEqual({ size: 'half', side: 'left' });
    press('restart-button');
    expect(pose()).toEqual({ size: 'thin', side: 'left' });
  });
});

describe('FieldScreen passes the munches on (AC8, AC9, AC10)', () => {
  it('none during a run, set when it ends, and gone with the next swipe, undo or restart', () => {
    mount();
    expect(mockSheep).toMatchObject({ munch: null, busy: false });
    swipe('up');
    const first = mockSheep.run!;
    expect(first.bites.length).toBeGreaterThan(0);
    expect(mockSheep).toMatchObject({ munch: null, busy: true });
    endRun();
    const munch = { id: first.id, sheep: 0, bites: first.bites.length };
    expect(mockSheep).toMatchObject({ run: null, munch, busy: false });

    swipe('left');
    expect(mockSheep).toMatchObject({ munch: null, busy: true });
    endRun();
    expect(mockSheep.munch).not.toBeNull();
    press('undo-button');
    expect(mockSheep).toMatchObject({ munch: null, busy: false });

    swipe('left');
    endRun();
    expect(mockSheep.munch).not.toBeNull();
    press('restart-button');
    expect(mockSheep).toMatchObject({ munch: null, busy: false });
  });
});

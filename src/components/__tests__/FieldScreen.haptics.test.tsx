/// <reference types="jest" />
/**
 * When the field plays its haptics (AC1 to AC5, AC7): real swipes, and every pulse with
 * its time.
 *
 * What this models: the real FieldScreen, Board, Sheep, TilePops, Finish, reducer, paddock
 * gesture and haptics player, with a recording device. Reanimated's own timing runs on
 * Jest's fake clock (the harness of Sheep.nudge.test.tsx), so a run ends, is cut short by a
 * resize, and starts the celebration by itself, and all effects run in their real order.
 * Frames come every 1 ms. Not modelled: a busy JavaScript thread (`player.test.ts` has late
 * timers) and what the phone makes of a pulse (the owner's check).
 */
import 'react-native-gesture-handler/jestSetup';

import { act } from 'react';
import type { ComponentProps } from 'react';
import { StyleSheet } from 'react-native';
import { createRoot } from 'test-renderer';
import type { Root, TestInstance } from 'test-renderer';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import type { TouchData, useManualGesture as UseManualGesture } from 'react-native-gesture-handler';
import { createGestureController } from 'react-native-gesture-handler/jest-utils';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import type { Dir, Level } from '../../game';
import { createHaptics } from '../../haptics/player';
import type { Haptics } from '../../haptics/player';
import type { PulseKind } from '../../play/haptics';
import type { ClearOutcome } from '../../play/progress';
import { FieldScreen } from '../FieldScreen';

jest.mock('react-native-worklets', () => jest.requireActual('react-native-worklets/src/mock'));
jest.mock('react-native-reanimated/src/mutables.native.ts', () =>
  jest.requireActual('react-native-reanimated/src/mutables.ts'),
);
jest.mock('react-native-reanimated', () => {
  const { View } = jest.requireActual('react-native');
  const animation = (file: string) => jest.requireActual(`react-native-reanimated/src/animation/${file}.ts`);
  return {
    __esModule: true,
    default: { View, createAnimatedComponent: (c: unknown) => c },
    Easing: jest.requireActual('react-native-reanimated/src/Easing.ts').Easing,
    ReduceMotion: jest.requireActual('react-native-reanimated/src/commonTypes.ts').ReduceMotion,
    withTiming: animation('timing').withTiming,
    withDelay: animation('delay').withDelay,
    withSequence: animation('sequence').withSequence,
    withRepeat: animation('repeat').withRepeat,
    cancelAnimation: animation('util').cancelAnimation,
    useSharedValue: jest.requireActual('react-native-reanimated/src/hook/useSharedValue.ts').useSharedValue,
    // Read at any moment, not only while rendering (as in TilePops.test.tsx).
    useAnimatedStyle: (f: () => Record<string, unknown>) => {
      const live = {};
      for (const key of Object.keys(f())) Object.defineProperty(live, key, { enumerable: true, get: () => f()[key] });
      return live;
    },
    useReducedMotion: jest.fn(() => false),
    // What the gesture library asks of Reanimated. The paddock's gesture runs on JS and uses none of it.
    useHandler: () => ({ context: {}, doDependenciesDiffer: false }),
    useEvent: () => () => {},
    useComposedEventHandler: () => () => {},
    isSharedValue: () => false,
    setGestureState: () => {},
  };
});
jest.requireActual('react-native-reanimated/src/ConfigHelper.ts').configureReanimatedLogger({ strict: false });

const reanimated = jest.requireMock('react-native-reanimated') as { useReducedMotion: jest.Mock };
/** Reanimated's own record of the phone's setting: when on, it ends animations at once. */
const { ReducedMotionManager } = jest.requireActual('react-native-reanimated/src/ReducedMotion') as {
  ReducedMotionManager: { setEnabled: (on: boolean) => void };
};
const setReduced = (on: boolean) => {
  reanimated.useReducedMotion.mockReturnValue(on);
  ReducedMotionManager.setEnabled(on);
};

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

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const synthetic = (...rows: string[]): Level => ({ id: 'synthetic', rows, par: 1 });
/** Right: bites on steps 0, 1 and 3 of four. Then right is blocked, and down and left are free. */
const OPEN = synthetic('SgG.g', 'g....');
const BITES: [number, PulseKind][] = [[42, 'light'], [112, 'light'], [252, 'light']];
/** Right clears it, with a bite on each of the two steps. */
const CLEAR = synthetic('Sgg');
/** Right: two bites, then a flowerbed. */
const FLOWERBED = synthetic('Sggf', 'g...');

const OUTCOME: ClearOutcome = {
  stars: 3,
  badge: true,
  moves: 1,
  coins: 0,
  firstClear: false,
  newBest: false,
  best: { stars: 3, badge: true, bestMoves: 1 },
};

let root: Root;
let haptics: Haptics;
let pulses: { at: number; kind: PulseKind }[];
let onPulse: () => void;
/** When `timed` began counting. */
let start: number;
/** Every recorded clear, as ms since `start`. */
let clears: number[];
let props: ComponentProps<typeof FieldScreen>;
let fieldKey: number;

const now = () => Math.round(performance.now() - start);
/** The pulses since `start`, as [ms, kind]. */
const log = (): [number, PulseKind][] => pulses.map(({ at, kind }) => [Math.round(at - start), kind]);
const mark = () => {
  start = performance.now();
  pulses = [];
  clears = [];
};

const query = (id: string) => root.container.queryAll((n) => n.props.testID === id);
const present = (id: string) => query(id).length > 0;
function byTestID(id: string): TestInstance {
  const [found] = query(id);
  if (!found) throw new Error(`no element with testID ${id}`);
  return found;
}

async function update(change: Partial<ComponentProps<typeof FieldScreen>> = {}) {
  props = { ...props, ...change };
  const screen = (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider
        initialMetrics={{ frame: { x: 0, y: 0, width: 375, height: 667 }, insets: { top: 20, left: 0, right: 0, bottom: 0 } }}
      >
        <FieldScreen key={fieldKey} {...props} />
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
  await act(async () => root.render(screen));
}
const layout = (width: number, height: number) =>
  act(async () => byTestID('paddock').props.onLayout({ nativeEvent: { layout: { x: 0, y: 0, width, height } } }));

async function open(level: Level) {
  await update({ level });
  await layout(375, 400);
  mark();
}

/** Time passes, one frame at a time, so what a frame reports reaches React before the next. */
async function wait(ms: number) {
  for (let t = 0; t < ms; t++) {
    await act(async () => {
      jest.advanceTimersByTime(1);
      await Promise.resolve();
    });
  }
}
/** Waits until `ms` after `start`. */
const until = (ms: number) => wait(ms - now());

const VECTOR: Record<Dir, [number, number]> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
const [DOWN, MOVE, UP] = [1, 2, 3];
/** A one-finger 40 pt swipe on the paddock, away from any sheep. */
async function swipe(dir: Dir) {
  const [dx, dy] = VECTOR[dir];
  const pan = createGestureController(capturedPan!);
  const touch = (eventType: number, d: number) => {
    const [x, y] = [200 + dx * d, 380 + dy * d];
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
  await act(async () => {
    touch(DOWN, 0);
    pan.begin();
    touch(MOVE, 40);
    touch(UP, 40);
    pan.fail();
  });
}
const press = (id: string) =>
  act(async () => {
    const host = byTestID(id);
    host.props.onClick({ currentTarget: host, target: host, nativeEvent: {} });
  });

/** How far right the sheep has run, in cells. */
function column(): number {
  const outer = StyleSheet.flatten(byTestID('sheep-0').parent!.props.style);
  return outer.transform[0].translateX / outer.width;
}

const realFrame = globalThis.requestAnimationFrame;
beforeEach(() => {
  jest.useFakeTimers();
  globalThis.requestAnimationFrame = (f) => setTimeout(() => f(performance.now()), 1) as unknown as number;
  setReduced(false);
  onPulse = () => {};
  haptics = createHaptics(
    {
      pulse: (kind) => {
        pulses.push({ at: performance.now(), kind });
        onPulse();
      },
    },
    { now: () => performance.now(), set: (fn, ms) => setTimeout(fn, ms), clear: (h) => clearTimeout(h as never) },
  );
  fieldKey = 0;
  props = {
    level: OPEN,
    index: 0,
    best: undefined,
    haptics,
    onClear: () => {
      clears.push(now());
      return OUTCOME;
    },
    onOpenFields: () => {},
  };
  root = createRoot({ textComponentTypes: ['Text', 'RCTText'] });
  mark();
});
afterEach(async () => {
  await act(async () => root.unmount());
  jest.useRealTimers();
  globalThis.requestAnimationFrame = realFrame;
});

describe('bites (AC1)', () => {
  it('one tap per bite, as the sheep is 0.6 of the way into the tile', async () => {
    await open(OPEN);
    const columns: number[] = [];
    onPulse = () => columns.push(column());
    await swipe('right');
    await wait(600);
    expect(log()).toEqual(BITES);
    [0.6, 1.6, 3.6].forEach((at, i) => expect(Math.abs(columns[i] - at)).toBeLessThan(0.05));
  });

  it('planned once: a re-render and a swipe buffered mid-run plan nothing again', async () => {
    const play = jest.spyOn(haptics, 'play');
    await open(OPEN);
    await swipe('right');
    await until(20);
    await update({ onOpenFields: () => {} });
    await swipe('left'); // buffered
    expect(play).toHaveBeenCalledTimes(1);
    await until(270);
    expect(log()).toEqual(BITES);
  });
});

describe('a flowerbed (AC2)', () => {
  it('nothing at the swipe; after the bites, the error waits out the 100 ms and outlives the run', async () => {
    await open(FLOWERBED);
    await swipe('right');
    expect(log()).toEqual([]);
    await wait(600);
    expect(log()).toEqual([[42, 'light'], [112, 'light'], [212, 'error']]);
    expect(present('field-failed')).toBe(true);
    await swipe('left'); // ignored on a failed field
    await wait(300);
    expect(pulses).toHaveLength(3);
  });
});

describe('a blocked swipe (AC4)', () => {
  it('idle: at once and 110 ms later, and once only', async () => {
    await open(OPEN);
    await swipe('left');
    await wait(20);
    await update({ onOpenFields: () => {} });
    await wait(400);
    expect(log()).toEqual([[0, 'rigid'], [110, 'rigid']]);
  });

  it('buffered: silent until the run ends, then no sooner than 100 ms after the last bite', async () => {
    await open(OPEN);
    await swipe('right');
    await until(100);
    await swipe('right');
    await wait(700);
    expect(log()).toEqual([...BITES, [352, 'rigid'], [462, 'rigid']]);
  });

  it('repeated: each starts the pattern again and drops the rest of the last one', async () => {
    await open(OPEN);
    await swipe('left');
    await until(50);
    await swipe('up');
    await wait(400);
    expect(log()).toEqual([[0, 'rigid'], [50, 'rigid'], [160, 'rigid']]);
  });

  it('a new run drops the rest of it and plays its own bites', async () => {
    await open(OPEN);
    await swipe('left');
    await until(60);
    await swipe('right');
    await wait(600);
    expect(log()).toEqual([[0, 'rigid'], ...BITES.map(([at, kind]) => [at + 60, kind])]);
  });

  it('undo drops the rest of it', async () => {
    await open(OPEN);
    await swipe('right');
    await wait(600);
    mark();
    await swipe('right');
    await until(50);
    await press('undo-button');
    await wait(300);
    expect(log()).toEqual([[0, 'rigid']]);
  });
});

describe('undo and restart (AC5)', () => {
  it.each(['undo-button', 'restart-button'])('%s mid-run: silence', async (button) => {
    await open(OPEN);
    await swipe('right');
    await until(60);
    await press(button);
    await wait(600);
    expect(log()).toEqual([BITES[0]]);
    // And the next run has all of its own.
    mark();
    await swipe('right');
    await wait(600);
    expect(log()).toEqual(BITES);
  });

  it('undo before a flowerbed pulse: it never plays', async () => {
    await open(FLOWERBED);
    await swipe('right');
    await until(150);
    await press('undo-button');
    await wait(400);
    expect(log()).toEqual([[42, 'light'], [112, 'light']]);
  });
});

describe('a clear (AC3)', () => {
  /** Runs right on `CLEAR` and waits until the clear is recorded. */
  async function clearField() {
    await swipe('right');
    while (clears.length === 0) await wait(1);
    expect(clears[0]).toBeGreaterThanOrEqual(140);
    expect(log()).toEqual([[42, 'light'], [112, 'light']]);
    pulses = [];
    return clears[0];
  }

  it('350 ms after the run, once; undo and clear again plays it once more', async () => {
    await open(CLEAR);
    for (let round = 0; round < 2; round++) {
      mark();
      const cleared = await clearField();
      await wait(1500);
      expect(present('cleared-card')).toBe(true);
      expect(log()).toEqual([[cleared + 350, 'success']]);
      await press('undo-button');
      await wait(100);
    }
    expect(clears).toHaveLength(1);
  });

  it('skipped at 100 ms: now, and not again', async () => {
    await open(CLEAR);
    const cleared = await clearField();
    await wait(100);
    await press('finish-skip');
    expect(present('cleared-card')).toBe(true);
    await wait(600);
    expect(log()).toEqual([[cleared + 100, 'success']]);
  });

  it('skipped at 500 ms: nothing more', async () => {
    await open(CLEAR);
    const cleared = await clearField();
    await wait(500);
    await press('finish-skip');
    await wait(600);
    expect(log()).toEqual([[cleared + 350, 'success']]);
  });

  it('undone during the wait (VoiceOver reaches Undo under the skip layer): silent', async () => {
    await open(CLEAR);
    await clearField();
    await wait(100);
    await press('undo-button');
    await wait(600);
    expect(log()).toEqual([]);
  });
});

describe('a run cut short by a resize (AC5)', () => {
  it('the bites still ahead are silent, and the next swipe plays as usual', async () => {
    await open(OPEN);
    await swipe('right');
    await until(60);
    await layout(300, 400);
    expect(column()).toBe(4);
    await wait(600);
    expect(log()).toEqual([BITES[0]]);
    mark();
    await swipe('right');
    await wait(300);
    expect(log()).toEqual([[0, 'rigid'], [110, 'rigid']]);
  });

  it('a clearing run: the clear still comes 350 ms after its early end', async () => {
    await open(CLEAR);
    await swipe('right');
    await until(60);
    await layout(150, 400); // the cells of a wider paddock are at their largest already
    await wait(2); // the sheep reports on the next frame
    expect(clears[0]).toBeLessThanOrEqual(62);
    await wait(600);
    expect(log()).toEqual([[42, 'light'], [clears[0] + 350, 'success']]);
  });
});

describe('the field list over the field (AC5)', () => {
  it('opened mid-run: silent, the clear is still recorded, and nothing plays on return', async () => {
    await open(CLEAR);
    await swipe('right');
    await until(60);
    await update({ active: false });
    await wait(600);
    expect(clears).toHaveLength(1);
    await update({ active: true });
    await wait(600);
    expect(log()).toEqual([[42, 'light']]);
  });

  it('opened during the wait for the clear: silent, also on return', async () => {
    await open(CLEAR);
    await swipe('right');
    await until(250);
    expect(clears).toHaveLength(1);
    await update({ active: false });
    await wait(50);
    await update({ active: true });
    await wait(600);
    expect(log()).toEqual([[42, 'light'], [112, 'light']]);
  });

  it('closed again before the run ends: the bites stay silent, the celebration has its pulse', async () => {
    await open(CLEAR);
    await swipe('right');
    await until(60);
    await update({ active: false });
    await until(80);
    await update({ active: true });
    await wait(700);
    expect(log()).toEqual([[42, 'light'], [clears[0] + 350, 'success']]);
  });

  it('a buffered swipe applied under the list is silent, also on return', async () => {
    await open(OPEN);
    await swipe('right');
    await until(60);
    await swipe('right'); // will be blocked
    await update({ active: false });
    await wait(400);
    await update({ active: true });
    await wait(400);
    expect(log()).toEqual([BITES[0]]);
  });
});

it('another field opened mid-run: silent (AC5)', async () => {
  await open(OPEN);
  await swipe('right');
  await until(60);
  fieldKey = 1;
  await update({ level: CLEAR });
  await wait(600);
  expect(log()).toEqual([BITES[0]]);
});

describe('Reduce Motion: at most one event for a run, at the swipe (AC7)', () => {
  beforeEach(() => setReduced(true));

  it.each<[string, Level, PulseKind]>([
    ['a run that eats', OPEN, 'light'],
    ['a flowerbed', FLOWERBED, 'error'],
  ])('%s', async (_, level, kind) => {
    await open(level);
    await swipe('right');
    await wait(800);
    expect(log()).toEqual([[0, kind]]);
  });

  it('a clear: with the card', async () => {
    await open(CLEAR);
    await swipe('right');
    while (!present('cleared-card')) await wait(1);
    const [at] = clears;
    expect(at).toBeLessThan(20);
    await wait(800);
    expect(log()).toEqual([[at, 'success']]);
  });

  it('a run over bare soil: nothing', async () => {
    await open(synthetic('S..', 'g..'));
    await swipe('right');
    await wait(400);
    expect(log()).toEqual([]);
  });
});

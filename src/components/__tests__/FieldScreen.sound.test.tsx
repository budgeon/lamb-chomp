/// <reference types="jest" />
/**
 * When the field asks for its sounds (sound spec, AC1, AC3, AC5, AC6, AC10): real
 * swipes, and every call to the sound device with its time. The haptics are recorded
 * beside them, because sound must not change them.
 *
 * What this models: as in FieldScreen.haptics.test.tsx, whose harness this is. The real
 * screen, reducer, gesture and both players run on Jest's fake clock, with recording
 * devices; the sound device starts each planned sound at its time. Not modelled: which file plays and what is heard (`src/sound/voices.ts` and
 * the owner's check).
 */
import 'react-native-gesture-handler/jestSetup';

import { act } from 'react';
import type { ComponentProps } from 'react';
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
import { createFakeDevice } from '../../sound/__testutils__/fakeDevice';
import type { Call, FakeDevice } from '../../sound/__testutils__/fakeDevice';
import { createSounds } from '../../sound/player';
import type { Sounds } from '../../sound/player';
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
const BITES: [number, Call][] = [[42, 'bite'], [112, 'bite'], [252, 'bite']];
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
let sounds: Sounds;
let pulses: { at: number; kind: PulseKind }[];
let soundDevice: FakeDevice;
/** When `timed` began counting. */
let start: number;
/** Every recorded clear, as ms since `start`. */
let clears: number[];
let props: ComponentProps<typeof FieldScreen>;
let fieldKey: number;

const now = () => Math.round(performance.now() - start);
/** What sounded, or was silenced, since `start`, as [ms, call]. */
const log = (): [number, Call][] => soundDevice.log.map(({ at, call }) => [Math.round(at - start), call]);
/** The pulses since `start`, as [ms, kind]. */
const felt = (): [number, PulseKind][] => pulses.map(({ at, kind }) => [Math.round(at - start), kind]);
const mark = () => {
  start = performance.now();
  pulses = [];
  soundDevice.reset();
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

const realFrame = globalThis.requestAnimationFrame;
beforeEach(() => {
  jest.useFakeTimers();
  globalThis.requestAnimationFrame = (f) => setTimeout(() => f(performance.now()), 1) as unknown as number;
  setReduced(false);
  const clock = {
    now: () => performance.now(),
    set: (fn: () => void, ms: number) => setTimeout(fn, ms),
    clear: (h: unknown) => clearTimeout(h as never),
  };
  haptics = createHaptics({ pulse: (kind) => void pulses.push({ at: performance.now(), kind }) }, clock);
  soundDevice = createFakeDevice();
  sounds = createSounds(soundDevice, () => performance.now());
  fieldKey = 0;
  props = {
    level: OPEN,
    index: 0,
    best: undefined,
    haptics,
    sounds,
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

/** Runs right on `CLEAR` and waits until the clear is recorded. Returns when. */
async function clearField() {
  await open(CLEAR);
  await swipe('right');
  while (clears.length === 0) await wait(1);
  return clears[0];
}

describe('playing (AC1, AC3)', () => {
  it('one bite sound for each bite, none for soil, and none again on a re-render', async () => {
    await open(OPEN);
    await swipe('right');
    await until(60);
    await update({ onOpenFields: () => {} });
    await wait(600);
    expect(log()).toEqual(BITES);
  });

  it('mud has no sound', async () => {
    await open(synthetic('S.gmg'));
    await swipe('right');
    await wait(600);
    expect(log()).toEqual([[112, 'bite']]);
  });

  it('a flowerbed: its bites, then the bed 100 ms after the last', async () => {
    await open(FLOWERBED);
    await swipe('right');
    await wait(600);
    await update({ onOpenFields: () => {} });
    await wait(300);
    expect(log()).toEqual([[42, 'bite'], [112, 'bite'], [212, 'flowerbed']]);
  });

  it('a blocked swipe: once, at once, and again when repeated', async () => {
    await open(OPEN);
    await swipe('left');
    await until(120);
    await update({ onOpenFields: () => {} });
    await swipe('up');
    await wait(400);
    expect(log()).toEqual([[0, 'blocked'], [120, 'blocked']]);
  });

  it('a buffered blocked swipe: after the run, 100 ms after the last bite', async () => {
    await open(OPEN);
    await swipe('right');
    await until(100);
    await swipe('right');
    await wait(700);
    expect(log()).toEqual([...BITES, [352, 'blocked']]);
  });

  it('a clear: 350 ms after the run, once, and the card does not stop it', async () => {
    const cleared = await clearField();
    await wait(1500);
    expect(present('cleared-card')).toBe(true);
    await update({ onOpenFields: () => {} });
    await wait(300);
    expect(log()).toEqual([[42, 'bite'], [112, 'bite'], [cleared + 350, 'clear']]);
  });

  it.each([
    ['before the clear sounds: now', 100, 100],
    ['after it: it carries on', 500, 350],
  ])('celebration skipped %s', async (_, skipAt, soundsAt) => {
    const cleared = await clearField();
    await wait(skipAt);
    await press('finish-skip');
    await wait(900);
    expect(log().slice(2)).toEqual([[cleared + soundsAt, 'clear']]);
  });
});

describe('stopping (AC6)', () => {
  it.each(['undo-button', 'restart-button'])('%s mid-run: silence at once, and no more bites', async (button) => {
    await open(OPEN);
    await swipe('right');
    await until(60);
    await press(button);
    await wait(600);
    expect(log()).toEqual([BITES[0], [60, 'silence']]);
  });

  it.each(['undo-button', 'restart-button'])('%s silences a ringing flowerbed', async (button) => {
    await open(FLOWERBED);
    await swipe('right');
    await until(300);
    await press(button);
    await wait(600);
    expect(log().slice(2)).toEqual([[212, 'flowerbed'], [300, 'silence']]);
  });

  it('undo silences a ringing clear', async () => {
    const cleared = await clearField();
    await wait(400);
    await press('finish-skip');
    await press('undo-button');
    await wait(600);
    expect(log().slice(2)).toEqual([[cleared + 350, 'clear'], [cleared + 400, 'silence']]);
  });

  it('opening the field list: silence once, also for what the field does under it and on return', async () => {
    await open(CLEAR);
    await swipe('right');
    await until(60);
    await update({ active: false });
    await wait(600);
    expect(clears).toHaveLength(1);
    await update({ active: true });
    await wait(600);
    expect(log()).toEqual([[42, 'bite'], [60, 'silence']]);
  });

  it('a blocked swipe and a clear are not heard again when the list closes', async () => {
    await open(OPEN);
    await swipe('left');
    await until(60);
    await update({ active: false });
    await update({ active: true });
    await wait(300);
    expect(log()).toEqual([[0, 'blocked'], [60, 'silence']]);

    fieldKey = 1;
    const cleared = await clearField();
    await wait(900);
    await update({ active: false });
    await update({ active: true });
    await wait(600);
    expect(log().slice(2)).toEqual([[cleared + 350, 'clear'], [cleared + 900, 'silence']]);
  });

  it('opening another field: silence, and nothing from the old one', async () => {
    const cleared = await clearField();
    await wait(400);
    fieldKey = 1;
    await update({ level: OPEN });
    await wait(600);
    expect(log().slice(2)).toEqual([[cleared + 350, 'clear'], [cleared + 400, 'silence']]);
  });
});

describe('Reduce Motion: at most one sound for a run, at the swipe (AC5)', () => {
  beforeEach(() => setReduced(true));

  it.each<[string, Level, [number, Call][]]>([
    ['a run that eats', OPEN, [[0, 'bite']]],
    ['a flowerbed', FLOWERBED, [[0, 'flowerbed']]],
    ['bare soil', synthetic('S..', 'g..'), []],
  ])('%s', async (_, level, expected) => {
    await open(level);
    await swipe('right');
    await wait(800);
    expect(log()).toEqual(expected);
  });

  it('a clear: with the card', async () => {
    const cleared = await clearField();
    expect(cleared).toBeLessThan(20);
    await wait(800);
    expect(log()).toEqual([[cleared, 'clear']]);
  });

  it('a blocked swipe keeps its sound', async () => {
    await open(OPEN);
    await swipe('left');
    await wait(400);
    expect(log()).toEqual([[0, 'blocked']]);
  });
});

describe('sound and haptics are independent (AC10)', () => {
  const FELT = [
    [[42, 'light'], [112, 'light'], [252, 'light'], [352, 'rigid'], [462, 'rigid']],
    [[42, 'light'], [112, 'light'], [212, 'error']],
    [[42, 'light'], [112, 'light'], ['+350', 'success']],
  ];
  const HEARD = [
    [...BITES, [352, 'blocked']],
    [[42, 'bite'], [112, 'bite'], [212, 'flowerbed']],
    [[42, 'bite'], [112, 'bite'], ['+350', 'clear']],
  ];

  it.each<[string, boolean, boolean | 'absent']>([
    ['both on', true, true],
    ['sound off', true, false],
    ['no sound player', true, 'absent'],
    ['haptics off', false, true],
    ['both off', false, false],
  ])('%s: a blocked swipe after a run, a flowerbed and a clear', async (_, hapticsOn, soundOn) => {
    haptics.setEnabled(hapticsOn);
    if (soundOn === 'absent') await update({ sounds: undefined });
    else sounds.setEnabled(soundOn);
    /** Times after the clear was recorded count from there. */
    const fromClear = <K,>(entries: [number, K][]) =>
      entries.map(([at, kind]) => [clears.length > 0 && at > clears[0] ? `+${at - clears[0]}` : at, kind]);
    const feltAll: unknown[] = [];
    const heardAll: unknown[] = [];
    for (const [level, blockedToo] of [[OPEN, true], [FLOWERBED, false], [CLEAR, false]] as const) {
      fieldKey++;
      await open(level);
      await swipe('right');
      if (blockedToo) {
        await until(100);
        await swipe('right');
      }
      await until(900);
      feltAll.push(fromClear(felt()));
      heardAll.push(fromClear(log()));
    }
    expect(feltAll).toEqual(hapticsOn ? FELT : [[], [], []]);
    expect(heardAll).toEqual(soundOn === true ? HEARD : [[], [], []]);
  });
});

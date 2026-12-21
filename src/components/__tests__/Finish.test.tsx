/// <reference types="jest" />
/**
 * The cleared-field finish components (`Finish.tsx`): the wash and its clock, and
 * the card fade.
 *
 * Reanimated's native entry cannot load in Jest, so `react-native-reanimated` is
 * replaced by a thin module that re-exports Reanimated 4.7.1's own source for
 * the animation behaviour under test: `withTiming`, `withSequence`, `withDelay`,
 * `cancelAnimation`, `useSharedValue` (cancels on unmount) and the single-runtime
 * `makeMutable` (assignments go through the real `valueSetter`). `Animated.View`
 * is a plain View and `useAnimatedStyle` runs its worklet at render, so a
 * re-render shows the shared value at that time. `react-native-worklets` uses
 * its official Jest mock. Frames come from Jest's fake timers.
 */
import { act, cloneElement } from 'react';
import { StyleSheet, Text } from 'react-native';
import { createRoot } from 'test-renderer';
import type { Root } from 'test-renderer';

import { FINISH } from '../../play/finish';
import { FinishCard, FinishWash } from '../Finish';

// jest.mock calls are hoisted above the imports by babel-jest. The `src/` paths
// target react-native-reanimated 4.7.1 (see Sheep.runEnd.test.tsx).
jest.mock('react-native-worklets', () => jest.requireActual('react-native-worklets/src/mock'));
jest.mock('react-native-reanimated/src/mutables.native.ts', () =>
  jest.requireActual('react-native-reanimated/src/mutables.ts'),
);
jest.mock('react-native-reanimated', () => {
  const { View } = jest.requireActual('react-native');
  const anim = (f: string) => jest.requireActual(`react-native-reanimated/src/animation/${f}`);
  return {
    __esModule: true,
    default: { View },
    Easing: jest.requireActual('react-native-reanimated/src/Easing.ts').Easing,
    ReduceMotion: jest.requireActual('react-native-reanimated/src/commonTypes.ts').ReduceMotion,
    withTiming: anim('timing.ts').withTiming,
    withSequence: anim('sequence.ts').withSequence,
    withDelay: anim('delay.ts').withDelay,
    cancelAnimation: anim('util.ts').cancelAnimation,
    useSharedValue: jest.requireActual('react-native-reanimated/src/hook/useSharedValue.ts')
      .useSharedValue,
    useAnimatedStyle: (f: () => object) => f(),
    useReducedMotion: jest.fn(() => false),
  };
});

const reducedMotion = () =>
  jest.requireActual('react-native-reanimated/src/ReducedMotion').ReducedMotionManager as {
    setEnabled: (on: boolean) => void;
  };

let root: Root;
let element: React.ReactElement;

const render = (el: React.ReactElement) => {
  element = el;
  return act(async () => root.render(el));
};

/** Advance fake time (UI frames), let scheduleOnRN microtasks settle, then re-render. */
async function flush(ms = 0) {
  await act(async () => {
    jest.advanceTimersByTime(ms);
    await Promise.resolve();
  });
  await act(async () => {
    await Promise.resolve();
  });
  await act(async () => root.render(cloneElement(element)));
}

function styleOf(testID: string | null) {
  const node =
    testID === null
      ? root.container.children[0]
      : root.container.queryAll((n) => n.props.testID === testID && typeof n.type === 'string')[0];
  if (!node || typeof node === 'string') throw new Error(`no host node ${testID}`);
  return StyleSheet.flatten(node.props.style) as Record<string, unknown>;
}
const opacity = (testID: string | null) => styleOf(testID).opacity as number;

beforeAll(() => {
  // The stand-in `useAnimatedStyle` reads shared values during render, which
  // Reanimated's strict mode warns about on every re-render. Only the stand-in
  // does this (on device the worklet runs on the UI thread), so mute strict-only logs.
  const log = jest.requireActual('react-native-reanimated/src/common/logger.ts');
  log.updateLoggerConfig(log.getLoggerConfig(), { strict: false });
});

beforeEach(() => {
  jest.useFakeTimers();
  root = createRoot();
});

afterEach(async () => {
  await act(async () => root.unmount());
  reducedMotion().setEnabled(false);
  jest.useRealTimers();
});

describe('FinishWash', () => {
  it('reports done exactly once, after the full celebration (about 0.9 s)', async () => {
    const onDone = jest.fn();
    await render(<FinishWash onDone={onDone} />);
    await flush(850);
    expect(onDone).not.toHaveBeenCalled();
    await flush(100);
    expect(onDone).toHaveBeenCalledTimes(1);
    await flush(2000);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('rises to about the peak near 200 ms, falls back to 0 by 400 ms, never above the peak', async () => {
    await render(<FinishWash onDone={jest.fn()} />);
    expect(styleOf('finish-wash').pointerEvents).toBe('none');
    let max = 0;
    let atPeak = 0;
    for (let t = 16; t <= 960; t += 16) {
      await flush(16);
      const o = opacity('finish-wash');
      max = Math.max(max, o);
      if (t >= 192 && t <= 208) atPeak = o;
      if (t >= 420) expect(o).toBeCloseTo(0, 5);
    }
    expect(atPeak).toBeGreaterThan(FINISH.washPeak * 0.9);
    expect(max).toBeLessThanOrEqual(FINISH.washPeak + 1e-9);
  });

  it('never reports done when unmounted before the end (skip or leaving the screen)', async () => {
    const onDone = jest.fn();
    await render(<FinishWash onDone={onDone} />);
    await flush(500);
    await act(async () => root.render(<></>));
    element = <></>;
    await flush(1000);
    expect(onDone).not.toHaveBeenCalled();
  });
});

describe('FinishCard', () => {
  it('fades in over about 200 ms even with system Reduce Motion on', async () => {
    reducedMotion().setEnabled(true);
    await render(
      <FinishCard>
        <Text>card</Text>
      </FinishCard>,
    );
    await flush(100);
    const mid = opacity(null);
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(1);
    await flush(150);
    expect(opacity(null)).toBe(1);
  });

  it('is a touch-transparent absoluteFill wrapper that renders its children', async () => {
    await render(
      <FinishCard>
        <Text testID="inside">card</Text>
      </FinishCard>,
    );
    const style = styleOf(null);
    expect(style).toMatchObject({
      position: 'absolute',
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
      pointerEvents: 'box-none',
    });
    expect(root.container.queryAll((n) => n.props.testID === 'inside')).not.toHaveLength(0);
  });
});

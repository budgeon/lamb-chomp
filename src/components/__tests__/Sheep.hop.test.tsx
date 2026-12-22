/// <reference types="jest" />
/**
 * The cleared-field hop and the Board's `celebrate` and `overlay` props (plan T4,
 * AC17 Jest half).
 *
 * What this models: the real `Board` + `Sheep` components from the real board view
 * model, with the Reanimated harness of Sheep.chew.test.tsx (Reanimated 4.7.1's own
 * `withTiming`, `withSequence`, `withDelay`, `cancelAnimation`, `useSharedValue` and
 * single-runtime mutables; frames from fake timers). `useAnimatedStyle` runs its
 * worklet during render and every sample re-renders the board, so the inner
 * `sheep-N` view's translateY shows bob + hop at that moment. `withDelay` is spied
 * on. Not modelled: real UI-thread frames, the easing's look and real fence
 * clipping (the verifier checks a field-06 recording frame on device).
 */
import { act } from 'react';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { createRoot } from 'test-renderer';
import type { Root, TestInstance } from 'test-renderer';

import { parseLevel } from '../../game';
import { levelById } from '../../game/__testutils__/levels';
import { buildBoardView } from '../../play/boardView';
import { FINISH } from '../../play/finish';
import { Board } from '../Board';

// jest.mock calls are hoisted above the imports by babel-jest. Same Reanimated
// 4.7.1 source paths as Sheep.runEnd.test.tsx.
jest.mock('react-native-worklets', () => jest.requireActual('react-native-worklets/src/mock'));
jest.mock('react-native-reanimated/src/mutables.native.ts', () =>
  jest.requireActual('react-native-reanimated/src/mutables.ts'),
);
jest.mock('react-native-reanimated', () => {
  const { View: RNView } = jest.requireActual('react-native');
  const actualDelay = jest.requireActual('react-native-reanimated/src/animation/delay.ts').withDelay;
  return {
    __esModule: true,
    default: { View: RNView },
    Easing: jest.requireActual('react-native-reanimated/src/Easing.ts').Easing,
    withTiming: jest.requireActual('react-native-reanimated/src/animation/timing.ts').withTiming,
    // The real withDelay, wrapped so a test can see whether a hop started.
    withDelay: jest.fn((...a: unknown[]) => actualDelay(...a)),
    withSequence: jest.requireActual('react-native-reanimated/src/animation/sequence.ts').withSequence,
    cancelAnimation: jest.requireActual('react-native-reanimated/src/animation/util.ts').cancelAnimation,
    useSharedValue: jest.requireActual('react-native-reanimated/src/hook/useSharedValue.ts')
      .useSharedValue,
    useAnimatedStyle: (f: () => object) => f(),
    withRepeat: jest.fn(() => 0),
    useReducedMotion: jest.fn(() => false),
  };
});

const reanimated = jest.requireMock('react-native-reanimated') as { withDelay: jest.Mock };

// This harness reads shared values while rendering (the useAnimatedStyle stub
// above), which Reanimated's strict logger warns about. On device the worklet
// runs on the UI thread, so the warning is about the harness, not Sheep.
jest
  .requireActual('react-native-reanimated/src/ConfigHelper.ts')
  .configureReanimatedLogger({ strict: false });

const CELL = 50;
const PEAK = FINISH.hopLift * CELL;
const FIELD6 = levelById('field-06');

let root: Root;
let props: { celebrate?: boolean; overlay?: ReactNode } = {};

/** Render (or re-render with fresh props, so useAnimatedStyle re-reads the shared values). */
const render = () =>
  act(async () =>
    root.render(
      <Board
        board={buildBoardView(parseLevel(FIELD6), 0)}
        cell={CELL}
        run={null}
        onRunEnd={() => {}}
        playable={false}
        {...props}
      />,
    ),
  );

/** Advance fake time (UI frames), then re-render. */
async function flush(ms = 0) {
  await act(async () => {
    jest.advanceTimersByTime(ms);
    await Promise.resolve();
  });
  await render();
}

const hostChildren = (n: TestInstance): TestInstance[] =>
  n.children.filter((c): c is TestInstance => typeof c !== 'string');

const one = (id: string): TestInstance => {
  const found = root.container.queryAll((n) => n.props.testID === id);
  expect(found).toHaveLength(1);
  return found[0];
};

/** The inner sheep view's translateY in points (bob + hop). */
function lift(i: number): number {
  const style = StyleSheet.flatten(one(`sheep-${i}`).props.style);
  const transform = (style.transform ?? []) as { translateY?: number }[];
  const ys = transform.filter((t) => t.translateY !== undefined).map((t) => t.translateY!);
  expect(ys).toHaveLength(1);
  return ys[0];
}

/** Sample both sheep every 16 ms from now for `ms`: [time, sheep 0, sheep 1]. */
async function sample(ms: number): Promise<[number, number, number][]> {
  const out: [number, number, number][] = [[0, lift(0), lift(1)]];
  for (let t = 16; t <= ms; t += 16) {
    await flush(16);
    out.push([t, lift(0), lift(1)]);
  }
  return out;
}

beforeEach(() => {
  jest.useFakeTimers();
  reanimated.withDelay.mockClear();
  props = {};
  root = createRoot();
});

afterEach(async () => {
  await act(async () => root.unmount());
  jest.useRealTimers();
});

describe('every sheep hops on the clear (AC17)', () => {
  it('field 6 celebrate: both sheep lift by about 600 ms, never past hopLift, and land by 900 ms', async () => {
    props = { celebrate: true };
    await render();
    const samples = await sample(1000);
    const near600 = samples.filter(([t]) => t >= 560 && t <= 640);
    expect(near600.length).toBeGreaterThan(0);
    for (const [t, y0, y1] of near600) {
      expect([t, y0 < 0, y1 < 0]).toEqual([t, true, true]);
    }
    for (const [, y0, y1] of samples) {
      expect(y0).toBeGreaterThanOrEqual(-PEAK - 1e-6);
      expect(y1).toBeGreaterThanOrEqual(-PEAK - 1e-6);
      expect(y0).toBeLessThanOrEqual(0);
      expect(y1).toBeLessThanOrEqual(0);
    }
    // A real hop, not a twitch.
    expect(Math.min(...samples.map(([, y0]) => y0))).toBeLessThan(-PEAK / 2);
    for (const [t, y0, y1] of samples.filter(([time]) => time > 900)) {
      expect([t, y0, y1]).toEqual([t, 0, 0]);
    }
    expect(reanimated.withDelay).toHaveBeenCalledTimes(2);
  });

  it('celebrate turning off mid-hop lands both sheep at once and they stay down', async () => {
    props = { celebrate: true };
    await render();
    await sample(500);
    expect(lift(0)).toBeLessThan(0);
    expect(lift(1)).toBeLessThan(0);

    props = { celebrate: false };
    await render(); // the effect assigns hopV = 0 after this render's style read
    await render(); // no time passes
    expect(lift(0)).toBe(0);
    expect(lift(1)).toBe(0);
    const after = await sample(500);
    expect(after.every(([, y0, y1]) => y0 === 0 && y1 === 0)).toBe(true);
  });

  it('without celebrate, neither sheep moves and no hop starts', async () => {
    await render();
    const samples = await sample(1000);
    expect(samples.every(([, y0, y1]) => y0 === 0 && y1 === 0)).toBe(true);
    expect(reanimated.withDelay).not.toHaveBeenCalled();
  });
});

describe('the overlay', () => {
  it('renders inside the board, as the last child of the grid', async () => {
    props = { overlay: <View testID="probe-overlay" /> };
    await render();
    const board = one('board');
    const overlay = one('probe-overlay');
    // Far fence, paper, near fence, grid.
    expect(hostChildren(board)).toHaveLength(4);
    const grid = hostChildren(board)[3];
    // The overlay sits in the Board's clipping wrapper.
    expect(overlay.parent!.parent).toBe(grid);
    expect(hostChildren(grid).at(-1)).toBe(overlay.parent);
  });

  it('no overlay by default: the grid ends with the sheep', async () => {
    await render();
    const grid = hostChildren(one('board'))[3];
    const last = hostChildren(grid).at(-1)!;
    expect(hostChildren(last).some((c) => c.props.testID === 'sheep-1')).toBe(true);
  });
});

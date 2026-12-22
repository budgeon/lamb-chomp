/// <reference types="jest" />
/**
 * The two-sheep selection marker, the bob and the sheep's accessibility (plan T7).
 *
 * What this models: the real `Board` + `Sheep` components rendered with
 * `test-renderer`, from the real board view model (`buildBoardView`). Reanimated
 * gets the same thin mock as Sheep.runEnd.test.tsx (its own `withTiming`,
 * `useSharedValue` and single-runtime mutables; `Animated.View` is a plain View,
 * `useAnimatedStyle` an empty style), plus `withRepeat`, `useReducedMotion` and
 * `cancelAnimation` as Jest mocks, so a test can choose Reduce Motion and see
 * whether the bob was started. Not modelled: what the bob looks like, real UI
 * thread frames and the native accessibility tree (the sibling structure that
 * keeps `sheep-N-selected` visible to XCUITest is asserted on the host tree).
 */
import { act } from 'react';
import { createRoot } from 'test-renderer';
import type { Root, TestInstance } from 'test-renderer';

import { LEVELS, parseLevel } from '../../game';
import { levelById } from '../../game/__testutils__/levels';
import { buildBoardView } from '../../play/boardView';
import { Board } from '../Board';

// jest.mock calls are hoisted above the imports by babel-jest. Same Reanimated
// 4.7.1 source paths as Sheep.runEnd.test.tsx.
jest.mock('react-native-worklets', () => jest.requireActual('react-native-worklets/src/mock'));
jest.mock('react-native-reanimated/src/mutables.native.ts', () =>
  jest.requireActual('react-native-reanimated/src/mutables.ts'),
);
jest.mock('react-native-reanimated', () => {
  const { View } = jest.requireActual('react-native');
  const actualWithTiming = jest.requireActual('react-native-reanimated/src/animation/timing.ts').withTiming;
  return {
    __esModule: true,
    default: { View },
    Easing: jest.requireActual('react-native-reanimated/src/Easing.ts').Easing,
    // The real withTiming, wrapped so a test can see the bob's settle (#15).
    withTiming: jest.fn((...a: unknown[]) => actualWithTiming(...a)),
    useSharedValue: jest.requireActual('react-native-reanimated/src/hook/useSharedValue.ts')
      .useSharedValue,
    useAnimatedStyle: () => ({}),
    withRepeat: jest.fn(() => 0),
    useReducedMotion: jest.fn(() => false),
    cancelAnimation: jest.fn(),
  };
});

const reanimated = jest.requireMock('react-native-reanimated') as {
  withTiming: jest.Mock;
  withRepeat: jest.Mock;
  useReducedMotion: jest.Mock;
  cancelAnimation: jest.Mock;
};

const FIELD1 = LEVELS[0];
const FIELD6 = levelById('field-06');
const CELL = 50;

let root: Root;

async function render(
  level: typeof FIELD1,
  selected: number,
  extra: { onSelect?: (i: number) => void; playable?: boolean } = {},
) {
  await act(async () =>
    root.render(
      <Board
        board={buildBoardView(parseLevel(level), selected)}
        cell={CELL}
        run={null}
        onRunEnd={() => {}}
        {...extra}
      />,
    ),
  );
}

const all = (id: string, under?: TestInstance): TestInstance[] =>
  (under ?? root.container).queryAll((n) => n.props.testID === id);
const one = (id: string): TestInstance => {
  const found = all(id);
  expect(found).toHaveLength(1);
  return found[0];
};

beforeEach(() => {
  jest.useFakeTimers();
  reanimated.withRepeat.mockClear();
  reanimated.withTiming.mockClear();
  reanimated.cancelAnimation.mockClear();
  reanimated.useReducedMotion.mockReset();
  reanimated.useReducedMotion.mockReturnValue(false);
  root = createRoot();
});

afterEach(async () => {
  await act(async () => root.unmount());
  jest.useRealTimers();
});

describe('one-sheep field (AC1, AC23)', () => {
  it('field 1: today\'s label only, no role, state, hint or actions, and no marker', async () => {
    await render(FIELD1, 0);
    const sheep = one('sheep-0');
    expect(sheep.props.accessible).toBe(true);
    expect(sheep.props.accessibilityLabel).toBe('Sheep, column 4, row 3');
    for (const prop of [
      'accessibilityRole',
      'accessibilityState',
      'accessibilityHint',
      'accessibilityActions',
      'onAccessibilityAction',
    ]) {
      expect(sheep.props[prop]).toBeUndefined();
    }
    expect(all('sheep-0-selected')).toHaveLength(0);
    // Sheep 0 is "selected" in the session, but a one-sheep field never bobs.
    expect(reanimated.withRepeat).not.toHaveBeenCalled();
  });
});

describe('two-sheep field (AC2, AC21, AC23)', () => {
  it('field 6, sheep 0 selected: roles, states, hint and labels; the marker only on sheep 0', async () => {
    await render(FIELD6, 0);
    const s0 = one('sheep-0');
    const s1 = one('sheep-1');
    expect(s0.props.accessibilityLabel).toBe('Sheep 1, selected, column 2, row 5');
    expect(s1.props.accessibilityLabel).toBe('Sheep 2, column 3, row 6');
    for (const s of [s0, s1]) {
      expect(s.props.accessible).toBe(true);
      expect(s.props.accessibilityRole).toBe('button');
      expect(s.props.accessibilityHint).toBe('Tap to choose this sheep');
      expect(s.props.accessibilityActions).toEqual([{ name: 'activate' }]);
    }
    expect(s0.props.accessibilityState).toEqual({ selected: true });
    expect(s1.props.accessibilityState).toEqual({ selected: false });
    one('sheep-0-selected');
    expect(all('sheep-1-selected')).toHaveLength(0);
  });

  it('the marker follows the selection to sheep 1', async () => {
    await render(FIELD6, 1);
    one('sheep-1-selected');
    expect(all('sheep-0-selected')).toHaveLength(0);
    expect(one('sheep-1').props.accessibilityState).toEqual({ selected: true });
    expect(one('sheep-0').props.accessibilityState).toEqual({ selected: false });
  });

  it('the activate accessibility action on sheep 2 calls onSelect(1)', async () => {
    const onSelect = jest.fn();
    await render(FIELD6, 0, { onSelect });
    await act(async () =>
      one('sheep-1').props.onAccessibilityAction({ nativeEvent: { actionName: 'activate' } }),
    );
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith(1);
  });

  it('the marker is a sibling of the accessible sheep under the run-moved container, not inside it', async () => {
    await render(FIELD6, 0);
    const sheep = one('sheep-0');
    const ring = one('sheep-0-selected');
    // Not a descendant of the accessible view (iOS would hide it from XCUITest).
    expect(all('sheep-0-selected', sheep)).toHaveLength(0);
    // Same parent: the outer container that carries the run translation. It is
    // neither an accessibility element nor a testID target itself.
    const outer = ring.parent!;
    expect(outer).toBe(sheep.parent);
    expect(outer.props.accessible).toBeFalsy();
    expect(outer.props.testID).toBeUndefined();
    // Drawn from the ground up: the shadow, the ring, then the sheep, and nothing else.
    const shadow = outer.children[0] as TestInstance;
    expect(outer.children).toEqual([shadow, ring, sheep]);
    const files = shadow
      .queryAll((n) => n.props.source !== undefined)
      .map((n) => ([n.props.source].flat()[0] as { testUri: string }).testUri.split('assets/sheep/')[1]);
    expect(files).toEqual(['shadow-thin.png', 'shadow-half.png', 'shadow-full.png']);
    expect(shadow.props.accessible).toBeFalsy();
    expect(shadow.props.testID).toBeUndefined();
    expect(ring.props.accessible).toBeFalsy();
  });
});

describe('the bob (AC22, A5)', () => {
  it('selected and playable, Reduce Motion off: the bob starts with withRepeat (positive control)', async () => {
    await render(FIELD6, 0);
    expect(reanimated.withRepeat).toHaveBeenCalledTimes(1);
    expect(reanimated.withRepeat).toHaveBeenCalledWith(expect.anything(), -1, true);
  });

  it('Reduce Motion on: no bob, the ring stays', async () => {
    reanimated.useReducedMotion.mockReturnValue(true);
    await render(FIELD6, 0);
    expect(reanimated.withRepeat).not.toHaveBeenCalled();
    one('sheep-0-selected');
  });

  it('failed or cleared field (playable false): no bob, the ring stays', async () => {
    await render(FIELD6, 0, { playable: false });
    expect(reanimated.withRepeat).not.toHaveBeenCalled();
    one('sheep-0-selected');
  });

  it('the bob stops when the field stops being playable', async () => {
    await render(FIELD6, 0);
    expect(reanimated.withRepeat).toHaveBeenCalledTimes(1);
    reanimated.cancelAnimation.mockClear();
    await render(FIELD6, 0, { playable: false });
    expect(reanimated.cancelAnimation).toHaveBeenCalled();
    expect(reanimated.withRepeat).toHaveBeenCalledTimes(1);
    one('sheep-0-selected');
  });

  /** The withTiming calls that ease the lift to the ground: to 0 over 200 ms. */
  const settles = () =>
    reanimated.withTiming.mock.calls
      .map((args, k) => ({ args, order: reanimated.withTiming.mock.invocationCallOrder[k] }))
      .filter(({ args }) => args[0] === 0 && (args[1] as { duration?: number })?.duration === 200);

  // Issue #15: the sheep eases down instead of dropping up to 6% of a cell in one frame.
  it('when the field stops being playable, the sheep eases back to the ground', async () => {
    await render(FIELD6, 0);
    expect(reanimated.withRepeat).toHaveBeenCalledTimes(1);
    reanimated.cancelAnimation.mockClear();
    reanimated.withTiming.mockClear();
    await render(FIELD6, 0, { playable: false });
    expect(reanimated.cancelAnimation).toHaveBeenCalled();
    const eased = settles();
    expect(eased).toHaveLength(1);
    // The repeat is cancelled first, then the ease starts from where it stopped.
    expect(eased[0].order).toBeGreaterThan(reanimated.cancelAnimation.mock.invocationCallOrder[0]);
    // The bob's own sine in-out easing (not exported, so compared by behaviour):
    // inOut(sin) is symmetric, so f(0.25) = 1 - f(0.75) and f(0.5) = 0.5.
    const easing = (eased[0].args[1] as { easing: (t: number) => number }).easing;
    const sinInOut = (t: number) => (1 - Math.cos(Math.PI * t)) / 2;
    for (const t of [0.25, 0.5, 0.75]) expect(easing(t)).toBeCloseTo(sinInOut(t), 6);
    expect(reanimated.withRepeat).toHaveBeenCalledTimes(1);
  });

  it('when the selection moves to the other sheep, the first eases down and the second starts', async () => {
    await render(FIELD6, 0);
    expect(reanimated.withRepeat).toHaveBeenCalledTimes(1);
    reanimated.cancelAnimation.mockClear();
    reanimated.withTiming.mockClear();
    await render(FIELD6, 1);
    // Only sheep 0's bob turned off; sheep 1's effect starts a new bob.
    expect(settles()).toHaveLength(1);
    expect(reanimated.cancelAnimation).toHaveBeenCalledTimes(1);
    expect(reanimated.withRepeat).toHaveBeenCalledTimes(2);
  });
});

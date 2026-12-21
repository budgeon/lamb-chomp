/// <reference types="jest" />
/**
 * The chew (plan T2: AC2, AC3, AC4, AC7, AC8): the moving sheep's head dips once
 * per bite, in a finite sequence, and is at rest otherwise.
 *
 * What this models: the real `Board` + `Sheep` components and the real
 * `sessionReducer`, with the Reanimated harness of Sheep.runEnd.test.tsx
 * (Reanimated 4.7.1's own `withTiming`, `useSharedValue` and single-runtime
 * mutables; `scheduleOnRN` from the official worklets mock; frames from fake
 * timers), plus Reanimated's own `withSequence`, `withDelay` and
 * `cancelAnimation`. `useAnimatedStyle` runs its worklet during render, and every
 * sample re-renders the board, so the head's style shows the shared value at
 * that moment. `withSequence` and `withRepeat` are spied on. Not modelled: real
 * UI-thread frames and the easing's look.
 */
import { act, useCallback, useEffect, useReducer } from 'react';
import { StyleSheet } from 'react-native';
import { createRoot } from 'test-renderer';
import type { Root, TestInstance } from 'test-renderer';

import { LEVELS } from '../../game';
import type { Level } from '../../game';
import { levelById } from '../../game/__testutils__/levels';
import { buildBoardView } from '../../play/boardView';
import { CHEW_DEPTH } from '../../play/chew';
import { STEP_MS, initialSession, sessionReducer } from '../../play/session';
import type { Session, SessionAction } from '../../play/session';
import { Board } from '../Board';

// jest.mock calls are hoisted above the imports by babel-jest. Same Reanimated
// 4.7.1 source paths as Sheep.runEnd.test.tsx.
jest.mock('react-native-worklets', () => jest.requireActual('react-native-worklets/src/mock'));
jest.mock('react-native-reanimated/src/mutables.native.ts', () =>
  jest.requireActual('react-native-reanimated/src/mutables.ts'),
);
jest.mock('react-native-reanimated', () => {
  const { View } = jest.requireActual('react-native');
  const actualSequence = jest.requireActual('react-native-reanimated/src/animation/sequence.ts').withSequence;
  return {
    __esModule: true,
    default: { View },
    Easing: jest.requireActual('react-native-reanimated/src/Easing.ts').Easing,
    withTiming: jest.requireActual('react-native-reanimated/src/animation/timing.ts').withTiming,
    withDelay: jest.requireActual('react-native-reanimated/src/animation/delay.ts').withDelay,
    // The real withSequence, wrapped so a test can see whether a chew started.
    withSequence: jest.fn((...a: unknown[]) => actualSequence(...a)),
    cancelAnimation: jest.requireActual('react-native-reanimated/src/animation/util.ts').cancelAnimation,
    useSharedValue: jest.requireActual('react-native-reanimated/src/hook/useSharedValue.ts')
      .useSharedValue,
    useAnimatedStyle: (f: () => object) => f(),
    withRepeat: jest.fn(() => 0),
    useReducedMotion: jest.fn(() => false),
  };
});

const reanimated = jest.requireMock('react-native-reanimated') as {
  withSequence: jest.Mock;
  withRepeat: jest.Mock;
  useReducedMotion: jest.Mock;
};

// This harness reads shared values while rendering (the useAnimatedStyle stub
// above), which Reanimated's strict logger warns about. On device the worklet
// runs on the UI thread, so the warning is about the harness, not Sheep.
jest
  .requireActual('react-native-reanimated/src/ConfigHelper.ts')
  .configureReanimatedLogger({ strict: false });

const CELL = 50;
const DEPTH = CHEW_DEPTH * CELL;
const FIELD1 = LEVELS[0];
const FIELD6 = levelById('field-06');
const synthetic = (rows: string[]): Level => ({ id: 'synthetic', rows, par: 1 });

const probe: {
  session: Session | null;
  send: ((a: SessionAction) => void) | null;
} = { session: null, send: null };

function Harness({ level }: { level: Level; frame: number }) {
  const [session, dispatch] = useReducer(sessionReducer, level, initialSession);
  useEffect(() => {
    probe.session = session;
    probe.send = dispatch;
  });
  const onRunEnd = useCallback((runId: number) => dispatch({ type: 'runEnd', runId }), []);
  return (
    <Board
      board={buildBoardView(session.game, session.selected)}
      cell={CELL}
      run={session.run}
      onRunEnd={onRunEnd}
    />
  );
}

let root: Root;
let level: Level;
let frame = 0;

const latest = (): Session => probe.session!;
/** Re-render with the same level, so useAnimatedStyle re-reads the shared values. */
const rerender = () => act(async () => root.render(<Harness level={level} frame={++frame} />));
const send = (a: SessionAction) => act(async () => probe.send!(a));

async function open(l: Level) {
  level = l;
  await rerender();
}

/** Advance fake time (UI frames), let scheduleOnRN microtasks settle, then re-render. */
async function flush(ms = 0) {
  await act(async () => {
    jest.advanceTimersByTime(ms);
    await Promise.resolve();
  });
  await act(async () => {
    await Promise.resolve();
  });
  await rerender();
}

const hostChildren = (n: TestInstance): TestInstance[] =>
  n.children.filter((c): c is TestInstance => typeof c !== 'string');

/** The head's dip in points: translateY of the second child of `sheep-N`. */
function head(i = 0): number {
  const sheep = root.container.queryAll((n) => n.props.testID === `sheep-${i}`);
  expect(sheep).toHaveLength(1);
  const style = StyleSheet.flatten(hostChildren(sheep[0])[1].props.style);
  const transform = (style.transform ?? []) as { translateY?: number }[];
  const ys = transform.filter((t) => t.translateY !== undefined).map((t) => t.translateY!);
  expect(ys).toHaveLength(1);
  return ys[0];
}

/** Sample the head(s) every 16 ms from now for `ms`; returns [time since start, dip] per sample. */
async function sample(ms: number, i = 0): Promise<[number, number][]> {
  const out: [number, number][] = [[0, head(i)]];
  for (let t = 16; t <= ms; t += 16) {
    await flush(16);
    out.push([t, head(i)]);
  }
  return out;
}

beforeEach(() => {
  jest.useFakeTimers();
  reanimated.withSequence.mockClear();
  reanimated.withRepeat.mockClear();
  reanimated.useReducedMotion.mockReset();
  reanimated.useReducedMotion.mockReturnValue(false);
  probe.session = null;
  probe.send = null;
  root = createRoot();
});

afterEach(async () => {
  await act(async () => root.unmount());
  jest.useRealTimers();
});

describe('the chew (AC2)', () => {
  it('Sg.Gm right: two separate dips, one per bite, none past the depth, at rest after the run', async () => {
    await open(synthetic(['Sg.Gm']));
    expect(head()).toBe(0);
    await send({ type: 'swipe', sheep: 0, dir: 'right' });
    const run = latest().run!;
    expect(run.bites).toEqual([0, 2]);
    expect(run.cells * STEP_MS).toBe(280);

    const samples = await sample(400);
    const down = samples.filter(([, y]) => y > 0).map(([t]) => t);
    // Dip 1 is planned at 42-112 ms and dip 2 at 182-252 ms; the first frame
    // starts the animation, so allow one frame of lag on each side.
    const inFirst = down.filter((t) => t >= 42 && t <= 128);
    const inSecond = down.filter((t) => t >= 182 && t <= 268);
    expect(inFirst.length).toBeGreaterThan(0);
    expect(inSecond.length).toBeGreaterThan(0);
    expect(down).toEqual([...inFirst, ...inSecond]);
    // At rest between the dips and after the run.
    for (const [t, y] of samples) {
      if ((t >= 144 && t <= 176) || t >= 280) expect([t, y]).toEqual([t, 0]);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(y).toBeLessThanOrEqual(DEPTH + 1e-9);
    }
    expect(Math.max(...samples.map(([, y]) => y))).toBeGreaterThan(DEPTH / 2);
    expect(latest().run).toBeNull();
    expect(reanimated.withSequence).toHaveBeenCalledTimes(1);
    expect(reanimated.withRepeat).not.toHaveBeenCalled();
  });
});

describe('no bites, no chew (AC3)', () => {
  it('S.. right: the run eats nothing, so the head stays still', async () => {
    await open(synthetic(['S..', '..g']));
    await send({ type: 'swipe', sheep: 0, dir: 'right' });
    expect(latest().run!.bites).toEqual([]);
    const samples = await sample(250);
    expect(samples.every(([, y]) => y === 0)).toBe(true);
    expect(latest().run).toBeNull();
    expect(reanimated.withSequence).not.toHaveBeenCalled();
  });

  it('a swipe into the fence makes no run and no chew', async () => {
    await open(synthetic(['S..', '..g']));
    await send({ type: 'swipe', sheep: 0, dir: 'left' });
    expect(latest().run).toBeNull();
    const samples = await sample(150);
    expect(samples.every(([, y]) => y === 0)).toBe(true);
    expect(reanimated.withSequence).not.toHaveBeenCalled();
  });
});

describe('only the moving sheep chews (AC4)', () => {
  it('field 6: sheep 0 runs right over grass; sheep 1 keeps its head still', async () => {
    await open(FIELD6);
    await send({ type: 'swipe', sheep: 0, dir: 'right' });
    const run = latest().run!;
    expect(run.sheep).toBe(0);
    expect(run.bites.length).toBeGreaterThan(0);

    const both: [number, number, number][] = [[0, head(0), head(1)]];
    for (let t = 16; t <= run.cells * STEP_MS + 100; t += 16) {
      await flush(16);
      both.push([t, head(0), head(1)]);
    }
    // Sheep 0 does chew (so the check on sheep 1 is not vacuous) ...
    expect(both.some(([, y0]) => y0 > 0)).toBe(true);
    // ... and sheep 1 never does.
    expect(both.filter(([, , y1]) => y1 !== 0)).toEqual([]);
    expect(latest().run).toBeNull();
  });
});

describe('undo and restart mid-chew put the head back at once (AC7)', () => {
  it.each(['undo', 'restart'] as const)('%s', async (type) => {
    await open(FIELD1);
    await send({ type: 'swipe', sheep: 0, dir: 'up' });
    expect(latest().run!.bites).toEqual([0, 1]);
    await flush(60);
    expect(head()).toBeGreaterThan(0);

    await send({ type });
    expect(latest().run).toBeNull();
    await rerender(); // no time passes
    expect(head()).toBe(0);
    // And it stays there: the cancelled sequence does not resume.
    const samples = await sample(250);
    expect(samples.every(([, y]) => y === 0)).toBe(true);
  });
});

describe('Reduce Motion: no chew (AC8)', () => {
  it('field 1 swipe up: no sequence starts and the head stays still', async () => {
    reanimated.useReducedMotion.mockReturnValue(true);
    await open(FIELD1);
    await send({ type: 'swipe', sheep: 0, dir: 'up' });
    const run = latest().run!;
    expect(run.bites.length).toBeGreaterThan(0);
    const samples = await sample(run.cells * STEP_MS + 100);
    expect(samples.every(([, y]) => y === 0)).toBe(true);
    expect(latest().run).toBeNull();
    expect(reanimated.withSequence).not.toHaveBeenCalled();
  });
});

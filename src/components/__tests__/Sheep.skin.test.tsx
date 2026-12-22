/// <reference types="jest" />
/**
 * Changing the sheep skin, size or side mid-run (coin-shop plan T4, spec 8, AC7; art
 * run 2, AC5): they are render-only, so a re-render while a run plays must neither end
 * the run early (the run effect re-running into its snap branch would cancel the
 * withTiming, whose callback then reports runEnd at once) nor restart it.
 *
 * What this models: the real `Board` + `Sheep` components and the real
 * `sessionReducer`, with the Reanimated harness of Sheep.runEnd.test.tsx
 * (Reanimated's own `withTiming`, `useSharedValue` and single-runtime mutables;
 * `scheduleOnRN` from the official worklets mock; frames from fake timers).
 * Not modelled: real UI-thread frames.
 */
import { act, useCallback, useEffect, useReducer } from 'react';
import { StyleSheet } from 'react-native';
import { createRoot } from 'test-renderer';
import type { Root, TestInstance } from 'test-renderer';

import { LEVELS } from '../../game';
import { buildBoardView } from '../../play/boardView';
import { STEP_MS, initialSession, sessionReducer } from '../../play/session';
import type { Session, SessionAction } from '../../play/session';
import type { SheepPose } from '../../play/sheepPose';
import { SHEEP_LOOKS, STARTER_LOOK } from '../../theme/cosmetics';
import type { Look } from '../../theme/cosmetics';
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
    // Sheep's chew (a sequence of delayed dips), from the same 4.7.1 sources.
    withSequence: jest.requireActual('react-native-reanimated/src/animation/sequence.ts').withSequence,
    withDelay: jest.requireActual('react-native-reanimated/src/animation/delay.ts').withDelay,
    useSharedValue: jest.requireActual('react-native-reanimated/src/hook/useSharedValue.ts')
      .useSharedValue,
    useAnimatedStyle: () => ({}),
    withRepeat: jest.fn(),
    useReducedMotion: jest.fn(() => false),
    cancelAnimation: jest.fn(),
  };
});

const FIELD1 = LEVELS[0];
const GOLDEN: Look = { ...STARTER_LOOK, sheep: SHEEP_LOOKS['skin-golden'] };

const probe: {
  session: Session | null;
  send: ((a: SessionAction) => void) | null;
  /** Every run id Sheep reported, with the fake-clock time it arrived. */
  ends: { id: number; at: number }[];
} = { session: null, send: null, ends: [] };

function Harness({ look, poses }: { look: Look; poses?: readonly SheepPose[] }) {
  const [session, dispatch] = useReducer(sessionReducer, FIELD1, initialSession);
  useEffect(() => {
    probe.session = session;
    probe.send = dispatch;
  });
  const onRunEnd = useCallback((runId: number) => {
    probe.ends.push({ id: runId, at: Date.now() });
    dispatch({ type: 'runEnd', runId });
  }, []);
  return (
    <Board
      board={buildBoardView(session.game, 0)}
      cell={40}
      run={session.run}
      onRunEnd={onRunEnd}
      look={look}
      poses={poses}
    />
  );
}

let root: Root;

const latest = (): Session => probe.session!;
const render = (look: Look, poses?: readonly SheepPose[]) =>
  act(async () => root.render(<Harness look={look} poses={poses} />));
const send = (a: SessionAction) => act(async () => probe.send!(a));

async function flush(ms = 0) {
  await act(async () => {
    jest.advanceTimersByTime(ms);
    await Promise.resolve();
  });
  await act(async () => {
    await Promise.resolve();
  });
}

/** Whether a picture shows: neither it nor a view around it is hidden. */
const shows = (image: TestInstance) => {
  for (let n: TestInstance | null = image; n; n = n.parent) {
    if (StyleSheet.flatten(n.props.style)?.opacity === 0) return false;
  }
  return true;
};
/** The picture files `sheep-0` shows: body, then head. */
const files = () => {
  const sheep = root.container.queryAll((n) => n.props.testID === 'sheep-0');
  expect(sheep).toHaveLength(1);
  return sheep[0]
    .queryAll((n) => n.props.source !== undefined)
    .filter(shows)
    .map((n) => ([n.props.source].flat()[0] as { testUri: string }).testUri.split('assets/sheep/')[1]);
};

beforeEach(async () => {
  jest.useFakeTimers();
  probe.session = null;
  probe.send = null;
  probe.ends = [];
  root = createRoot();
  await render(STARTER_LOOK);
});

afterEach(async () => {
  await act(async () => root.unmount());
  jest.useRealTimers();
});

describe('a new look mid-run (spec 8, AC7)', () => {
  it.each([
    [
      'skin',
      () => render(GOLDEN),
      ['classic-thin-body.png', 'classic-thin-head.png'],
      ['golden-thin-body.png', 'golden-thin-head.png'],
    ],
    [
      'size and side',
      () => render(STARTER_LOOK, [{ size: 'full', side: 'right' }]),
      ['classic-thin-body.png', 'classic-thin-head.png'],
      ['classic-full-body.png', 'classic-full-head.png'],
    ],
  ] as const)('a new %s changes the pictures without ending or restarting the run', async (_what, change, before, after) => {
    const start = Date.now();
    await send({ type: 'swipe', sheep: 0, dir: 'up' });
    const run = latest().run!;
    expect(run).not.toBeNull();
    const duration = run.cells * STEP_MS;
    expect(run.cells).toBeGreaterThanOrEqual(2);

    await flush(STEP_MS);
    expect(files()).toEqual(before);
    await change();
    await flush();
    expect(files()).toEqual(after);
    // Not ended by the re-render: no cancel callback, the run is still busy.
    expect(probe.ends).toEqual([]);
    expect(latest().run).toEqual(run);

    // Not restarted: it ends on the original schedule (start + duration, give or
    // take a frame), not STEP_MS later, and exactly once.
    await flush(duration - STEP_MS - 20);
    expect(probe.ends).toEqual([]);
    await flush(40);
    expect(probe.ends).toHaveLength(1);
    expect(probe.ends[0].id).toBe(run.id);
    expect(probe.ends[0].at - start).toBeLessThanOrEqual(duration + 20);
    expect(latest().run).toBeNull();

    await flush(duration);
    expect(probe.ends).toHaveLength(1);
  });
});

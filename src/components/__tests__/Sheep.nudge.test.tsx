/// <reference types="jest" />
/**
 * The nudge at an obstacle (AC9, AC11, AC12, AC13): how far, how long and which way;
 * what cuts it short; what it leaves alone; and the closed eyes under Reduce Motion.
 *
 * What this models: the real `Board` + `Sheep` and the real session reducer, wired as
 * FieldScreen does, on the Reanimated harness of Sheep.munch.test.tsx (Reanimated
 * 4.7.1's own timing, sequence, delay, repeat and mutables; styles read while
 * rendering). Frames come every 1 ms here instead of every 16, so the moments below are
 * exact. On a phone each step ends on the next frame, so the whole can run a frame or
 * two over. Not modelled: real UI-thread frames and pixels.
 */
import { act, useCallback, useEffect, useReducer } from 'react';
import { StyleSheet } from 'react-native';
import { createRoot } from 'test-renderer';
import type { Root, TestInstance } from 'test-renderer';

import type { Dir, Level } from '../../game';
import { buildBoardView } from '../../play/boardView';
import { NUDGE } from '../../play/nudge';
import { initialSession, sessionReducer } from '../../play/session';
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
  const animation = (file: string) => jest.requireActual(`react-native-reanimated/src/animation/${file}.ts`);
  const { cancelAnimation } = animation('util');
  const { withRepeat } = animation('repeat');
  return {
    __esModule: true,
    default: { View },
    Easing: jest.requireActual('react-native-reanimated/src/Easing.ts').Easing,
    ReduceMotion: jest.requireActual('react-native-reanimated/src/commonTypes.ts').ReduceMotion,
    withTiming: animation('timing').withTiming,
    withDelay: animation('delay').withDelay,
    withSequence: animation('sequence').withSequence,
    // The real ones, wrapped so a test can count them.
    withRepeat: jest.fn((...a: unknown[]) => withRepeat(...a)),
    cancelAnimation: jest.fn((...a: unknown[]) => cancelAnimation(...a)),
    useSharedValue: jest.requireActual('react-native-reanimated/src/hook/useSharedValue.ts')
      .useSharedValue,
    useAnimatedStyle: (f: () => object) => f(),
    useReducedMotion: jest.fn(() => false),
  };
});

const reanimated = jest.requireMock('react-native-reanimated') as {
  withRepeat: jest.Mock;
  cancelAnimation: jest.Mock;
  useReducedMotion: jest.Mock;
};

// Shared values are read while rendering (see Sheep.chew.test.tsx).
jest
  .requireActual('react-native-reanimated/src/ConfigHelper.ts')
  .configureReanimatedLogger({ strict: false });

/** Reanimated's own record of the phone's setting: when on, it ends animations at once. */
const { ReducedMotionManager } = jest.requireActual('react-native-reanimated/src/ReducedMotion') as {
  ReducedMotionManager: { setEnabled: (on: boolean) => void };
};
const setReduced = (on: boolean) => {
  reanimated.useReducedMotion.mockReturnValue(on);
  ReducedMotionManager.setEnabled(on);
};

const CELL = 50;
const PEAK = NUDGE.lean * CELL;
const synthetic = (rows: string[]): Level => ({ id: 'synthetic', rows, par: 1 });
/** Rocks on all four sides. */
const PENNED = synthetic(['.#.', '#S#', '.#g']);
/** Right eats two; then right and up are blocked, and down and left are free. */
const ONE_SHEEP = synthetic(['Sgg', '...', 'g..']);
/** Sheep 0 as above; sheep 1 is blocked left. */
const TWO_SHEEP = synthetic(['Sgg', 'S..', 'g..']);

const probe: { session: Session | null; send: ((a: SessionAction) => void) | null } = {
  session: null,
  send: null,
};

interface HarnessProps {
  level: Level;
  frame: number;
  cell: number;
  /** False takes the board away but keeps the session, as an empty layout does. */
  board: boolean;
}

function Harness({ level, cell, board }: HarnessProps) {
  const [session, dispatch] = useReducer(sessionReducer, level, initialSession);
  useEffect(() => {
    probe.session = session;
    probe.send = dispatch;
  });
  const onRunEnd = useCallback((runId: number) => dispatch({ type: 'runEnd', runId }), []);
  if (!board) return null;
  return (
    <Board
      board={buildBoardView(session.game, session.selected)}
      cell={cell}
      run={session.run}
      onRunEnd={onRunEnd}
      munch={session.munch}
      blocked={session.blocked}
    />
  );
}

let root: Root;
const shown = { level: ONE_SHEEP, frame: 0, cell: CELL, board: true };

const latest = (): Session => probe.session!;
/** Re-render, so the styles re-read the shared values. No time passes. */
const rerender = (change: Partial<HarnessProps> = {}) =>
  act(async () => {
    Object.assign(shown, change, { frame: shown.frame + 1 });
    root.render(<Harness {...shown} />);
  });
const swipe = (dir: Dir, sheep = 0): SessionAction => ({ type: 'swipe', sheep, dir });
async function send(...actions: SessionAction[]) {
  await act(async () => actions.forEach((a) => probe.send!(a)));
  await rerender();
}
async function flush(ms: number) {
  await act(async () => {
    jest.advanceTimersByTime(ms);
    await Promise.resolve();
  });
  await rerender();
}

type Transform = Record<string, number | string>[];
const styleOf = (n: TestInstance) =>
  (StyleSheet.flatten(n.props.style) ?? {}) as {
    opacity?: number;
    overflow?: string;
    borderTopLeftRadius?: number;
    transform?: Transform;
  };
const all = (id: string) => root.container.queryAll((n) => n.props.testID === id);
const one = (id: string): TestInstance => {
  const found = all(id);
  expect(found).toHaveLength(1);
  return found[0];
};

/** Where a view stands on the grid: every translation from it up to the grid. */
function place(n: TestInstance): { x: number; y: number } {
  const at = { x: 0, y: 0 };
  for (let v: TestInstance | null = n; v && v.props.testID !== 'board'; v = v.parent) {
    for (const t of styleOf(v).transform ?? []) {
      at.x += Number(t.translateX ?? 0);
      at.y += Number(t.translateY ?? 0);
    }
  }
  return at;
}
/** The inner sheep view's own shift: bob, hop and nudge. */
function shift(i = 0): { x: number; y: number } {
  const transform = styleOf(one(`sheep-${i}`)).transform!;
  expect(transform.map((t) => Object.keys(t)[0])).toEqual(['translateX', 'translateY']);
  return { x: Number(transform[0].translateX), y: Number(transform[1].translateY) };
}
const REST = { x: 0, y: 0 };

function eyes(i = 0): 'open' | 'closed' | string {
  const opacityOf = (layer: string) => {
    const [picture] = one(`sheep-${i}`).queryAll((n) =>
      [n.props.source].flat()[0]?.testUri?.endsWith(`-${layer}.png`),
    );
    return styleOf(picture.parent!).opacity;
  };
  const [open, closed] = [opacityOf('head'), opacityOf('munch')];
  return open === 1 && closed === 0 ? 'open' : open === 0 && closed === 1 ? 'closed' : `${open}/${closed}`;
}

async function open(level: Level) {
  await rerender({ level, cell: CELL, board: true });
}
/** Runs right, then waits until the munches are over. */
async function openMoved(level: Level) {
  await open(level);
  await send(swipe('right'));
  await flush(1000);
  expect(latest().run).toBeNull();
  expect(latest().history).toHaveLength(1);
}
/** A moved field with sheep 0 leaning right, 40 ms into its nudge. */
async function openLeaning(level: Level) {
  await openMoved(level);
  await send(swipe('right'));
  expect(latest().blocked).toEqual({ id: 1, sheep: 0, dir: 'right' });
  await flush(40);
  expect(shift().x).toBeGreaterThan(PEAK / 2);
}
async function expectStaysAtRest(i = 0, ms = 300) {
  for (let t = 0; t <= ms; t += 10) {
    expect({ t, ...shift(i) }).toEqual({ t, ...REST });
    await flush(10);
  }
}

const realFrame = globalThis.requestAnimationFrame;
beforeEach(() => {
  jest.useFakeTimers();
  globalThis.requestAnimationFrame = (f) => setTimeout(() => f(performance.now()), 1) as unknown as number;
  setReduced(false);
  Object.assign(probe, { session: null, send: null });
  root = createRoot();
});

afterEach(async () => {
  await act(async () => root.unmount());
  jest.useRealTimers();
  globalThis.requestAnimationFrame = realFrame;
});

describe('a blocked swipe nudges its sheep once (AC9)', () => {
  it.each([
    ['up', 'y', -1],
    ['down', 'y', 1],
    ['left', 'x', -1],
    ['right', 'x', 1],
  ] as const)('%s: 10%% of a cell at 51 ms, the other axis still, at rest by 220 ms', async (dir, axis, sign) => {
    await open(PENNED);
    await send(swipe(dir));
    const other = axis === 'x' ? 'y' : 'x';
    const samples: number[] = [];
    for (let t = 0; t < 220; t++) {
      expect(shift()[other]).toBe(0);
      samples.push(shift()[axis] * sign);
      await flush(1);
    }
    expect(samples[0]).toBeCloseTo(0, 9);
    expect(samples[51]).toBeCloseTo(PEAK, 9);
    expect(Math.max(...samples)).toBeCloseTo(PEAK, 9);
    // Out all the way, then back all the way: one lean, never past rest.
    for (let t = 1; t < 220; t++) {
      expect(Math.sign(samples[t] - samples[t - 1])).toBe(t <= 51 ? 1 : -1);
      expect(samples[t]).toBeGreaterThan(0);
    }
    await expectStaysAtRest();
  });

  it('a swipe buffered during a run: the nudge starts when the run ends', async () => {
    await open(ONE_SHEEP);
    await send(swipe('right'));
    await send(swipe('up'));
    while (latest().run) {
      expect(shift()).toEqual(REST);
      await flush(1);
    }
    await flush(NUDGE.upMs);
    expect(shift().y).toBeLessThan(-PEAK * 0.9);
    await flush(NUDGE.backMs + 5);
    await expectStaysAtRest();
  });
});

describe('what the nudge is added to', () => {
  it('the shadow and the ring stay on the ground, and only the swiped sheep moves', async () => {
    await openMoved(TWO_SHEEP);
    const ring = () => one('sheep-0-selected');
    const shadow = () => ring().parent!.children[0] as TestInstance;
    const before = [place(shadow()), place(ring()), place(one('sheep-1'))];
    const x = place(one('sheep-0')).x;
    await send(swipe('right'));
    await flush(NUDGE.upMs);
    expect(place(one('sheep-0')).x - x).toBeCloseTo(PEAK, 9);
    expect([place(shadow()), place(ring()), place(one('sheep-1'))]).toEqual(before);
  });

  it('a bob in progress goes on, with the nudge on top, and is neither stopped nor restarted (AC12)', async () => {
    /** Sheep 0's height every 10 ms, with or without a blocked swipe at the start. */
    const heights = async (action: SessionAction | null) => {
      await openMoved(TWO_SHEEP);
      await flush(200); // the bob is now halfway up, where it moves fastest
      const calls = () => [reanimated.withRepeat, reanimated.cancelAnimation].map((f) => f.mock.calls.length);
      const before = calls();
      if (action) await send(action);
      const out: number[] = [];
      for (let t = 0; t <= 250; t += 10) {
        out.push(shift().y);
        await flush(10);
      }
      expect(calls()).toEqual(before);
      await act(async () => root.unmount());
      root = createRoot();
      return out;
    };
    const bob = await heights(null);
    expect(Math.max(...bob) - Math.min(...bob)).toBeGreaterThan(1);
    const both = await heights(swipe('up'));
    const nudge = both.map((y, k) => y - bob[k]);
    expect(Math.min(...nudge)).toBeLessThan(-PEAK * 0.99);
    expect(Math.min(...nudge)).toBeGreaterThanOrEqual(-PEAK - 1e-9);
    expect(nudge[0]).toBeCloseTo(0, 9);
    for (const n of nudge.slice(22)) expect(n).toBeCloseTo(0, 9);
  });

  it('munches in progress go on, with their eyes closed', async () => {
    await open(ONE_SHEEP);
    await send(swipe('right'));
    while (latest().run) await flush(1);
    await flush(50);
    expect(eyes()).toBe('closed');
    await send(swipe('right'));
    await flush(NUDGE.upMs);
    expect(shift().x).toBeCloseTo(PEAK, 1);
    expect(eyes()).toBe('closed');
    await flush(250);
    expect(shift()).toEqual(REST);
    expect(eyes()).toBe('closed'); // 350 of the munches' 560 ms
    await flush(300);
    expect(eyes()).toBe('open');
  });
});

describe('what ends or restarts the nudge (AC11)', () => {
  it('a repeat in a new direction starts from where the sheep is', async () => {
    await open(PENNED);
    await send(swipe('right'));
    await flush(59);
    const samples = [shift()];
    await flush(1);
    samples.push(shift());
    await send(swipe('up'));
    samples.push(shift());
    for (let k = 0; k < 3; k++) {
      await flush(1);
      samples.push(shift());
    }
    expect(samples[1].x).toBeGreaterThan(PEAK * 0.8);
    // The fastest the nudge ever moves is 2 × PEAK / 51 ms, about 4% of the lean per ms.
    for (let k = 1; k < samples.length; k++) {
      expect(Math.abs(samples[k].x - samples[k - 1].x)).toBeLessThan(PEAK * 0.05);
      expect(Math.abs(samples[k].y - samples[k - 1].y)).toBeLessThan(PEAK * 0.05);
    }
    await flush(NUDGE.upMs - 3);
    expect(shift().x).toBeCloseTo(0, 9);
    expect(shift().y).toBeCloseTo(-PEAK, 9);
    await flush(NUDGE.backMs);
    await expectStaysAtRest();
  });

  it('a repeat in the same direction leans all the way out again', async () => {
    await open(PENNED);
    await send(swipe('right'));
    await flush(150);
    const before = shift().x;
    await send(swipe('right'));
    expect(shift().x).toBeCloseTo(before, 9);
    await flush(NUDGE.upMs);
    expect(shift().x).toBeCloseTo(PEAK, 9);
    await flush(NUDGE.backMs);
    await expectStaysAtRest();
  });

  it.each([
    ['the same sheep', ONE_SHEEP, swipe('down')],
    ['the other sheep', TWO_SHEEP, swipe('right', 1)],
  ])('a new run of %s starts in the same update; at rest by 30 ms', async (_who, level, action) => {
    await openLeaning(level);
    const before = shift().x;
    await send(action);
    expect(latest().run).not.toBeNull();
    expect(shift().x).toBeCloseTo(before, 9); // it eases, it does not jump
    await flush(NUDGE.restMs);
    expect(shift().x).toBe(0);
    await flush(300);
    expect(shift().x).toBe(0);
  });

  it.each(['undo', 'restart'] as const)('%s: at rest at once', async (type) => {
    await openLeaning(ONE_SHEEP);
    await send({ type });
    await expectStaysAtRest();
  });

  it('a resize: at rest at once, and the nudge is not repeated', async () => {
    await openLeaning(ONE_SHEEP);
    await rerender({ cell: 60 });
    await rerender();
    expect(latest().blocked).not.toBeNull();
    await expectStaysAtRest();
  });

  it('the other sheep blocked: the first is at rest by 30 ms and the other nudges', async () => {
    await openLeaning(TWO_SHEEP);
    const before = shift(0).x;
    await send(swipe('left', 1));
    expect(shift(0).x).toBeCloseTo(before, 9);
    await flush(NUDGE.restMs);
    expect(shift(0).x).toBe(0);
    await flush(NUDGE.upMs - NUDGE.restMs);
    expect(shift(0).x).toBe(0);
    expect(shift(1).x).toBeCloseTo(-PEAK, 9);
  });

  it('a board taken away and shown again plays nothing', async () => {
    await openLeaning(ONE_SHEEP);
    await rerender({ board: false });
    await flush(20);
    await rerender({ board: true });
    expect(latest().blocked).not.toBeNull();
    await rerender();
    await expectStaysAtRest();
    // The next one plays.
    await send(swipe('right'));
    await flush(NUDGE.upMs);
    expect(shift().x).toBeCloseTo(PEAK, 9);
  });
});

describe('Reduce Motion: the eyes close and nothing moves (AC13)', () => {
  beforeEach(() => setReduced(true));
  afterEach(() => setReduced(false));

  /** Every transform on the board, in order. */
  const transforms = () => JSON.stringify(root.container.queryAll((n) => !!styleOf(n).transform).map((n) => styleOf(n).transform));

  it('shut at once and at 270 ms, open by 300, with every transform unchanged', async () => {
    await openMoved(TWO_SHEEP);
    const before = transforms();
    await send(swipe('right'));
    for (let t = 0; t <= 270; t += 10) {
      expect({ t, eyes: eyes() }).toEqual({ t, eyes: 'closed' });
      expect(eyes(1)).toBe('open');
      expect(transforms()).toBe(before);
      await flush(10);
    }
    await flush(20);
    expect(eyes()).toBe('open');
    expect(transforms()).toBe(before);
  });

  it('a repeat keeps them shut for its own 280 ms', async () => {
    await openMoved(ONE_SHEEP);
    await send(swipe('right'));
    await flush(200);
    await send(swipe('up'));
    await flush(270);
    expect(eyes()).toBe('closed');
    await flush(30);
    expect(eyes()).toBe('open');
  });

  it.each<[string, SessionAction]>([
    ['a new run', swipe('down')],
    ['undo', { type: 'undo' }],
    ['restart', { type: 'restart' }],
    ['the other sheep blocked', swipe('left', 1)],
  ])('%s: open at once and they stay open', async (_what, action) => {
    await openMoved(synthetic(['Sgg', 'S..', 'g..', '...']));
    await send(swipe('right'));
    await flush(100);
    expect(eyes()).toBe('closed');
    await send(action);
    for (let t = 0; t <= 300; t += 20) {
      expect({ t, eyes: eyes() }).toEqual({ t, eyes: 'open' });
      await flush(20);
    }
  });
});

describe('drawing order', () => {
  it('sheep are painted after the fence, every tile and the clippings, and nothing up to the board clips', async () => {
    await open(TWO_SHEEP);
    await send(swipe('right'));
    await flush(60); // the first bite's clippings are in the air
    const board = one('board');
    const parts = (n: TestInstance) => n.children.filter((c): c is TestInstance => typeof c !== 'string');
    const grid = parts(board).at(-1)!; // after both fence layers and the paper
    const kinds = parts(grid).map((part) => {
      const has = (test: (n: TestInstance) => boolean) => part.queryAll(test).length > 0;
      if (has((n) => /^sheep-\d$/.test(n.props.testID ?? ''))) return 'sheep';
      if (has((n) => styleOf(n).borderTopLeftRadius !== undefined)) return 'clippings';
      return 'tile';
    });
    expect(kinds).toEqual([...Array(9).fill('tile'), 'clippings', 'sheep', 'sheep']);
    for (const i of [0, 1]) {
      let v: TestInstance = one(`sheep-${i}`);
      while (v !== board) {
        expect(styleOf(v).overflow).toBeUndefined();
        v = v.parent!;
      }
    }
    expect(styleOf(board).overflow).toBeUndefined();
  });
});

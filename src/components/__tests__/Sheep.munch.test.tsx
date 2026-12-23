/// <reference types="jest" />
/**
 * The munches after a run that ate, and the head's two movements together (art run
 * 2, AC7 to AC10, AC12): count, depth, nod and closed eyes; what cuts them short and
 * what does not; and that the head never shows a wrong position when runs change.
 *
 * What this models: the real `Board` + `Sheep`, the real session reducer and poses,
 * wired as FieldScreen does, on the Reanimated harness of Sheep.chew.test.tsx
 * (Reanimated 4.7.1's own timing, sequence and mutables, frames from fake timers).
 * Styles are read in one of two ways:
 * - By default `useAnimatedStyle` runs its worklet during render, and every sample
 *   re-renders the board.
 * - With `mockUi.real`, Reanimated's own `useAnimatedStyle` and mappers run and every
 *   head position they compute is recorded. Work for the UI thread runs at once and in
 *   order, so a mapper can run between any two assignments, which is stricter than the
 *   device (there one batch runs whole, and the mappers once per frame).
 * Not modelled: real UI-thread frames, 60 fps frame boundaries, pixels, and whether
 * the functions are valid worklets on the device.
 */
import { act, useCallback, useEffect, useReducer } from 'react';
import { StyleSheet } from 'react-native';
import { createRoot } from 'test-renderer';
import type { Root, TestInstance } from 'test-renderer';

import type { Dir, Level } from '../../game';
import { buildBoardView } from '../../play/boardView';
import { CHEW_DEPTH, MUNCH } from '../../play/chew';
import { initialSession, sessionReducer } from '../../play/session';
import type { Munch, Session, SessionAction } from '../../play/session';
import { HEAD_CENTRE, SHEEP_SIZES } from '../../play/sheepArt';
import { sheepPoses } from '../../play/sheepPose';
import type { SheepPose } from '../../play/sheepPose';
import { Board } from '../Board';

/** A worklet as the Babel plugin leaves it. */
type MockUpdater = (() => { transform?: Record<string, unknown>[] }) & {
  __closure: object;
  __workletHash: number;
};
const mockUi = { real: false, dips: [] as number[] };

// jest.mock calls are hoisted above the imports by babel-jest. Same Reanimated
// 4.7.1 source paths as Sheep.runEnd.test.tsx.
jest.mock('react-native-worklets', () => ({
  ...jest.requireActual('react-native-worklets/src/mock'),
  // Used by the mappers only (`mockUi.real`): at once, so it keeps its order with the
  // shared values, which this harness also sets at once.
  scheduleOnUI: (f: (...a: unknown[]) => void, ...a: unknown[]) => f(...a),
}));
jest.mock('react-native-reanimated/src/mutables.native.ts', () =>
  jest.requireActual('react-native-reanimated/src/mutables.ts'),
);
// The web mappers run in Jest as soon as a value changes; the native ones need the
// device's frame loop. Used only with `mockUi.real`.
jest.mock('react-native-reanimated/src/mappers.native.ts', () =>
  jest.requireActual('react-native-reanimated/src/mappers.ts'),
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
    // The real withSequence, wrapped so a test can see whether munches started.
    withSequence: jest.fn((...a: unknown[]) => actualSequence(...a)),
    cancelAnimation: jest.requireActual('react-native-reanimated/src/animation/util.ts').cancelAnimation,
    useSharedValue: jest.requireActual('react-native-reanimated/src/hook/useSharedValue.ts')
      .useSharedValue,
    useAnimatedStyle: (f: MockUpdater) => {
      if (!mockUi.real) return f();
      const recording = Object.assign(
        () => {
          const style = f();
          // The head's style is the one that also nods.
          if (style.transform?.some((t) => 'rotate' in t)) {
            mockUi.dips.push(style.transform.find((t) => 'translateY' in t)!.translateY as number);
          }
          return style;
        },
        { __closure: f.__closure, __workletHash: f.__workletHash },
      );
      return jest
        .requireActual('react-native-reanimated/src/hook/useAnimatedStyle.ts')
        .useAnimatedStyle(recording);
    },
    withRepeat: jest.fn(() => 0),
    useReducedMotion: jest.fn(() => false),
  };
});

const reanimated = jest.requireMock('react-native-reanimated') as {
  withSequence: jest.Mock;
  useReducedMotion: jest.Mock;
};

// Shared values are read while rendering (see Sheep.chew.test.tsx).
jest
  .requireActual('react-native-reanimated/src/ConfigHelper.ts')
  .configureReanimatedLogger({ strict: false });

const CELL = 50;
const synthetic = (rows: string[]): Level => ({ id: 'synthetic', rows, par: 1 });

/** Two bites to the right, then room to go down, back left, or be blocked going right. */
const TWO_BITES = synthetic(['Sgg', '...', 'g..']);
const THREE_BITES = synthetic(['Sggg', 'g...']);
/** Right eats 2 passes, left eats again and ends on the starting cell. */
const THERE_AND_BACK = synthetic(['SGG', 'g..']);
/** Sheep 0 eats 2 to the right; sheep 1 can then run right without eating. */
const TWO_SHEEP = synthetic(['Sgg', 'S..', 'g..']);
const TWO_MUNCHES_MS = 560;
const THREE_MUNCHES_MS = 820;

const probe: {
  session: Session | null;
  send: ((a: SessionAction) => void) | null;
} = { session: null, send: null };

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
      poses={sheepPoses(session)}
    />
  );
}

let root: Root;
const shown = { level: TWO_BITES, frame: 0, cell: CELL, board: true };

const latest = (): Session => probe.session!;
/** Re-render, so the styles re-read the shared values. No time passes. */
const rerender = (change: Partial<HarnessProps> = {}) =>
  act(async () => {
    Object.assign(shown, change, { frame: shown.frame + 1 });
    root.render(<Harness {...shown} />);
  });
const send = (...actions: SessionAction[]) => act(async () => actions.forEach((a) => probe.send!(a)));
const swipe = (dir: Dir, sheep = 0): SessionAction => ({ type: 'swipe', sheep, dir });

/** Time passes without a re-render from outside; run ends reach the session. */
async function advance(ms: number) {
  await act(async () => {
    jest.advanceTimersByTime(ms);
    await Promise.resolve();
  });
  await act(async () => {
    await Promise.resolve();
  });
}
async function flush(ms = 0) {
  await advance(ms);
  await rerender();
}

interface Head {
  /** How far down, as a share of the cell. */
  down: number;
  nod: number;
  eyes: 'open' | 'closed' | string;
}

const styleOf = (n: TestInstance) =>
  (StyleSheet.flatten(n.props.style) ?? {}) as {
    opacity?: number;
    transform?: Record<string, number | string>[];
    transformOrigin?: number[];
  };
const isShown = (n: TestInstance, layer: string) =>
  [n.props.source].flat()[0]?.testUri?.endsWith(`-${layer}.png`) && styleOf(n).opacity !== 0;

/** The head layer of sheep `i`: the one view that nods. */
function headLayer(i = 0): TestInstance {
  const layers = root.container
    .queryAll((n) => n.props.testID === `sheep-${i}`)[0]
    .queryAll((n) => styleOf(n).transform?.some((t) => 'rotate' in t) ?? false);
  expect(layers).toHaveLength(1);
  return layers[0];
}

function head(i = 0): Head {
  const layer = headLayer(i);
  const transform = styleOf(layer).transform!;
  // Slides down first, then turns about its own centre, as in the approved pictures.
  expect(transform.map((t) => Object.keys(t)[0])).toEqual(['translateY', 'rotate']);
  const opacityOf = (which: string) => {
    const pictures = layer.queryAll((n) => isShown(n, which));
    expect(pictures).toHaveLength(1);
    return styleOf(pictures[0].parent!).opacity;
  };
  const [open, closed] = [opacityOf('head'), opacityOf('munch')];
  return {
    down: Number(transform[0].translateY) / shown.cell,
    nod: parseFloat(String(transform[1].rotate)),
    eyes: open === 1 && closed === 0 ? 'open' : open === 0 && closed === 1 ? 'closed' : `${open}/${closed}`,
  };
}

const REST: Head = { down: 0, nod: 0, eyes: 'open' };

/** The head every `every` ms from now for `ms`. */
async function sample(ms: number, i = 0, every = 16): Promise<(Head & { t: number })[]> {
  const out = [{ t: 0, ...head(i) }];
  for (let t = every; t <= ms; t += every) {
    await flush(every);
    out.push({ t, ...head(i) });
  }
  return out;
}

/** How many separate times the head was at (nearly) its lowest. */
const lowPoints = (samples: Head[]) =>
  samples.filter((s, k) => s.down > 0.2 && !(k > 0 && samples[k - 1].down > 0.2)).length;

async function open(level: Level) {
  await rerender({ level, cell: CELL, board: true });
}
/** Plays the run now on and stops on the commit where it ends. */
async function finishRun() {
  const id = latest().run!.id;
  for (let t = 0; latest().run?.id === id; t++) {
    if (t > 2000) throw new Error('the run never ended');
    await advance(1);
  }
  await rerender();
}
/** Opens a field, runs right and stops 100 ms into the munches, head down and eyes closed. */
async function openMunching(level: Level, sheep = 0) {
  await open(level);
  await send(swipe('right', sheep));
  await finishRun();
  expect(latest().munch).not.toBeNull();
  await flush(100);
  expect(head(sheep).down).toBeGreaterThan(CHEW_DEPTH);
  expect(head(sheep).eyes).toBe('closed');
}
async function expectStaysAtRest(ms = 1000) {
  for (const { t: _t, ...h } of await sample(ms)) expect(h).toEqual(REST);
}

beforeEach(() => {
  jest.useFakeTimers();
  reanimated.withSequence.mockClear();
  reanimated.useReducedMotion.mockReset();
  reanimated.useReducedMotion.mockReturnValue(false);
  Object.assign(probe, { session: null, send: null });
  Object.assign(mockUi, { real: false, dips: [] });
  root = createRoot();
});

afterEach(async () => {
  await act(async () => root.unmount());
  jest.useRealTimers();
});

describe('munches after a run that ate (AC7)', () => {
  it.each([
    [1, 2, synthetic(['Sg', 'g.']), TWO_MUNCHES_MS],
    [2, 2, TWO_BITES, TWO_MUNCHES_MS],
    [3, 3, THREE_BITES, THREE_MUNCHES_MS],
  ])('%i bites: %i munches with closed eyes, then rest with open eyes', async (bites, count, level, total) => {
    await open(level);
    await send(swipe('right'));
    expect(latest().run!.bites).toHaveLength(bites);
    // Eyes stay open for the whole run.
    while (latest().run) {
      expect(head().eyes).toBe('open');
      await flush(4);
    }
    const samples = await sample(total + 200, 0, 4);
    const ended = samples.findIndex((s) => s.eyes === 'open');
    expect(ended).toBeGreaterThan(0); // they do open again
    // Each step ends on a frame, so the whole may run a few frames over.
    expect(samples[ended].t).toBeGreaterThanOrEqual(total - 8);
    expect(samples[ended].t).toBeLessThanOrEqual(total + 40);
    // Closed from the first moment to the last, then open and at rest for good.
    const munching = samples.slice(0, ended);
    expect(munching.every((s) => s.eyes === 'closed')).toBe(true);
    for (const { t: _t, ...h } of samples.slice(ended)) expect(h).toEqual(REST);

    expect(lowPoints(munching)).toBe(count);
    const low = Math.max(...munching.map((s) => s.down));
    expect(low).toBeGreaterThan(MUNCH.depth - 0.005);
    expect(low).toBeLessThanOrEqual(MUNCH.depth + 1e-9);
    expect(Math.max(...munching.map((s) => s.nod))).toBeGreaterThan(MUNCH.nodDegrees - 0.6);
    // Between the munches the head comes up to 10%, where it does not nod.
    const first = munching.findIndex((s) => s.down > 0.2);
    const last = munching.length - 1 - [...munching].reverse().findIndex((s) => s.down > 0.2);
    const between = Math.min(...munching.slice(first, last).map((s) => s.down));
    expect(between).toBeCloseTo(MUNCH.between, 2);
    expect(munching.filter((s) => s.down <= CHEW_DEPTH).every((s) => s.nod === 0)).toBe(true);
    expect(reanimated.withSequence).toHaveBeenCalledTimes(1);
  });

  it('the size grown by the run shows with the first munch, and the head turns about its own centre', async () => {
    // Half the grass in one run: thin during it, half full from the munch on.
    await open(synthetic(['Sgg', '...', 'gg.']));
    const origin = () => styleOf(headLayer()).transformOrigin;
    const centre = (size: (typeof SHEEP_SIZES)[number]) => [
      ...HEAD_CENTRE[size].map((share) => expect.closeTo((share / 100) * CELL, 6)),
      0,
    ];
    await send(swipe('right'));
    await rerender();
    expect(origin()).toEqual(centre('thin'));
    await finishRun();
    expect(head().eyes).toBe('closed');
    expect(origin()).toEqual(centre('half'));
  });

  it('only the sheep that ate munches', async () => {
    await openMunching(TWO_SHEEP);
    expect(head(1)).toEqual(REST);
  });

  it('a new munch that replaces a running one keeps its eyes closed to its own end', async () => {
    const poses: SheepPose[] = [{ size: 'thin', side: 'left' }];
    const show = (munch: Munch | null) =>
      act(async () =>
        root.render(
          <Board
            board={buildBoardView(initialSession(TWO_BITES).game, 0)}
            cell={CELL}
            run={null}
            onRunEnd={() => {}}
            munch={munch}
            poses={poses}
          />,
        ),
      );
    const eyesFor = async (munch: Munch, ms: number) => {
      const seen = new Set<string>();
      for (let t = 0; t <= ms; t += 16) {
        await show({ ...munch });
        seen.add(head().eyes);
        await advance(16);
      }
      return [...seen];
    };
    const first = { id: 1, sheep: 0, bites: 2 };
    const second = { id: 2, sheep: 0, bites: 3 };
    await show(null);
    await show(first);
    await advance(300);
    await show(first);
    expect(head().eyes).toBe('closed');
    await show(second);
    // Past the first one's own end (260 ms from now), up to just before the second's.
    expect(await eyesFor(second, 700)).toEqual(['closed']);
    await advance(200);
    await show(second);
    expect(head()).toEqual(REST);
  });
});

describe('a new swipe cuts the munches short (AC8)', () => {
  it.each([
    ['the same sheep', TWO_BITES, swipe('down')],
    ['the other sheep', TWO_SHEEP, swipe('right', 1)],
  ])('%s: the run starts at once, eyes open at once, at rest within 32 ms', async (_who, level, action) => {
    await openMunching(level);
    await send(action);
    expect(latest().run).not.toBeNull();
    await rerender(); // no time passes
    expect(head().eyes).toBe('open');
    expect(head().down).toBeGreaterThan(0); // it eases, it does not jump
    await flush(32);
    expect(head()).toEqual(REST);
  });

  it('the new run\'s own dips play in full, and its munches after it', async () => {
    await openMunching(synthetic(['Sggg.', '...g.', '...g.', 'g....']));
    await send(swipe('left')); // eats nothing on the way back
    await finishRun();
    await expectStaysAtRest(100);
    await send(swipe('down'));
    expect(latest().run!.bites).toEqual([2]);
    const samples = await sample(latest().run!.cells * 70 - 10, 0, 2);
    expect(Math.max(...samples.map((s) => s.down))).toBeCloseTo(CHEW_DEPTH, 2);
    expect(samples.every((s) => s.eyes === 'open' && s.nod === 0)).toBe(true);
  });

  it('a swipe buffered during the run: no munch between the runs, and no stray frame', async () => {
    await open(synthetic(['Sgg.', '...g', 'g..g']));
    await send(swipe('right'));
    const firstRun = latest().run!.id;
    await flush(50);
    await send(swipe('down'));
    expect(latest().queued).toBe('down');
    // Read before any extra re-render, so the commit that starts the second run is
    // seen as well: its props are new while the sheep still stands where the first ended.
    const seen: (Head & { run: number })[] = [];
    let secondRunMs = 0;
    while (latest().run) {
      await advance(1);
      if (!latest().run) break;
      if (latest().run!.id !== firstRun) secondRunMs++;
      seen.push({ run: latest().run!.id, ...head() });
      await rerender();
      seen.push({ run: latest().run!.id, ...head() });
      if (secondRunMs > 0 && secondRunMs < 40) expect(head()).toEqual(REST);
    }
    expect(seen.every((s) => s.eyes === 'open')).toBe(true);
    const second = seen.filter((s) => s.run !== firstRun);
    expect(second[0]).toEqual({ run: second[0].run, ...REST });
    expect(Math.max(...second.map((s) => s.down))).toBeCloseTo(CHEW_DEPTH, 2);
    // Only the second run's munch ever starts.
    await rerender();
    expect(head().eyes).toBe('closed');
    expect(reanimated.withSequence).toHaveBeenCalledTimes(1);
  });

  it('a buffered swipe that turns out to be blocked: the munches play', async () => {
    await open(TWO_BITES);
    await send(swipe('right'));
    await send(swipe('right'));
    await finishRun();
    expect(latest().run).toBeNull();
    expect(lowPoints(await sample(700))).toBe(2);
    expect(head()).toEqual(REST);
  });
});

describe('undo, restart and resize: at rest with open eyes at once (AC9)', () => {
  it.each(['undo', 'restart'] as const)('%s', async (type) => {
    await openMunching(TWO_BITES);
    await send({ type });
    await rerender(); // no time passes
    await expectStaysAtRest();
  });

  it('a restart that leaves the sheep on the same cell', async () => {
    await open(THERE_AND_BACK);
    await send(swipe('right'));
    await finishRun();
    await send(swipe('left'));
    await finishRun();
    expect(latest().game.sheep).toEqual(latest().start.sheep);
    await flush(100);
    expect(head().eyes).toBe('closed');
    expect(head().down).toBeGreaterThan(CHEW_DEPTH);
    await send({ type: 'restart' });
    await rerender();
    await expectStaysAtRest();
  });

  it('a resize during the munches ends them for good', async () => {
    await openMunching(TWO_BITES);
    await rerender({ cell: 60 });
    await rerender();
    await expectStaysAtRest();
    expect(reanimated.withSequence).toHaveBeenCalledTimes(1);
  });

  it('a resize during the run: the head is at rest at once, the run reports its end and the munches play', async () => {
    await open(THREE_BITES);
    await send(swipe('right'));
    await flush(75);
    expect(head().down).toBeGreaterThan(0);
    await rerender({ cell: 60 });
    await rerender();
    // The run's end may already have reached the session, and the first munch started.
    expect(head().down).toBeLessThan(0.01);
    await flush();
    expect(latest().run).toBeNull();
    expect(lowPoints(await sample(1000))).toBe(3);
    expect(head()).toEqual(REST);
  });

  it('a board taken away mid-munch and shown again: open eyes, and the munch is not repeated', async () => {
    await openMunching(TWO_BITES);
    await rerender({ board: false });
    await advance(50);
    await rerender({ board: true });
    expect(latest().munch).not.toBeNull();
    await rerender();
    await expectStaysAtRest();
    expect(reanimated.withSequence).toHaveBeenCalledTimes(1);
  });
});

describe('what does not stop the munches', () => {
  it.each([
    ['a blocked swipe', swipe('right')],
    ['selecting the other sheep', { type: 'select', sheep: 1 } as const],
    ['a blocked swipe of the other sheep', swipe('left', 1)],
  ])('%s', async (_what, action) => {
    await openMunching(TWO_SHEEP);
    const before = head();
    await send(action);
    expect(latest().run).toBeNull();
    await rerender();
    expect(head()).toEqual(before);
    expect(lowPoints(await sample(600))).toBe(2);
    expect(head()).toEqual(REST);
    expect(reanimated.withSequence).toHaveBeenCalledTimes(1);
  });

  it('the app in the background: frames stop, and on return the munches finish', async () => {
    await openMunching(TWO_BITES);
    const real = globalThis.requestAnimationFrame;
    const held: FrameRequestCallback[] = [];
    globalThis.requestAnimationFrame = (f) => held.push(f);
    try {
      await flush(10_000);
      // The munch, and the clock of the last tile pop, which outlasts its run (`play/pop.ts`).
      expect(held).toHaveLength(2);
      expect(head().eyes).toBe('closed');
    } finally {
      globalThis.requestAnimationFrame = real;
    }
    held.forEach((f) => real(f));
    await flush(TWO_MUNCHES_MS);
    await expectStaysAtRest(200);
    // And the field still plays.
    await send(swipe('down'));
    await finishRun();
    expect(latest().run).toBeNull();
  });
});

describe('which runs are followed by munches (AC10)', () => {
  it.each([
    ['clears the field', synthetic(['Sgg'])],
    ['enters a flowerbed', synthetic(['Sggf', 'g...'])],
    ['eats nothing', synthetic(['S..', 'g..'])],
  ])('none after a run that %s', async (_what, level) => {
    await open(level);
    await send(swipe('right'));
    await finishRun();
    await expectStaysAtRest();
    expect(reanimated.withSequence).not.toHaveBeenCalled();
  });

  it('they play after a run that ate and ended in mud', async () => {
    await open(synthetic(['Sgm.', 'g...']));
    await send(swipe('right'));
    await finishRun();
    expect(latest().game.sheep[0]).toBe(2);
    expect(lowPoints(await sample(700))).toBe(2);
    expect(head()).toEqual(REST);
  });
});

describe('Reduce Motion (AC12)', () => {
  it('the head stays still with open eyes and nothing starts, while size and side still change', async () => {
    reanimated.useReducedMotion.mockReturnValue(true);
    await open(TWO_BITES);
    const pose = () => {
      const sheep = root.container.queryAll((n) => n.props.testID === 'sheep-0')[0];
      const body = sheep.queryAll((n) => isShown(n, 'body'))[0];
      const file = [body.props.source].flat()[0].testUri.split('/').pop();
      return [file, styleOf(body.parent!).transform![0].scaleX];
    };
    expect(pose()).toEqual(['classic-thin-body.png', 1]);
    await send(swipe('right'));
    await rerender();
    while (latest().run) {
      expect(head()).toEqual(REST);
      await flush(8);
    }
    expect(latest().munch).not.toBeNull();
    await expectStaysAtRest();
    expect(pose()).toEqual(['classic-full-body.png', -1]);
    expect(reanimated.withSequence).not.toHaveBeenCalled();
  });
});

describe('every head position Reanimated computes when runs change (AC6, AC9)', () => {
  /** Positions computed since the last call, as shares of the cell. */
  const taken = (cell = CELL) => mockUi.dips.splice(0).map((y) => y / cell);
  /** Three bites to the right; three down from the same cell. */
  const CORNER = synthetic(['Sggg', 'g...', 'g...', 'g..g']);

  async function openMidDip() {
    mockUi.real = true;
    await open(CORNER);
    await send(swipe('right'));
    await advance(75);
    const dips = taken();
    // The recording works: the head is on its way down for the first bite.
    expect(dips[dips.length - 1]).toBeGreaterThan(0.05);
  }

  it('undo and a new swipe in one commit: at rest until the new run\'s first dip', async () => {
    await openMidDip();
    await send({ type: 'undo' }, swipe('down'));
    expect(latest().run!.id).toBe(2);
    await advance(35);
    const dips = taken();
    expect(dips.length).toBeGreaterThan(0);
    expect(dips.filter((d) => d !== 0)).toEqual([]);
    await advance(40);
    expect(Math.max(...taken())).toBeGreaterThan(0.05);
  });

  it('undo mid-dip: at rest at once', async () => {
    await openMidDip();
    await send({ type: 'undo' });
    const dips = taken();
    expect(dips.length).toBeGreaterThan(0);
    expect(dips.filter((d) => d !== 0)).toEqual([]);
  });

  it('a resize mid-dip: at rest at once', async () => {
    await openMidDip();
    await rerender({ cell: 60 });
    const dips = taken(60);
    expect(dips.length).toBeGreaterThan(0);
    // The munch may take its first step (well under a point) in the same moment.
    expect(Math.max(...dips)).toBeLessThan(0.01);
  });

  it('a buffered swipe: nothing but the two runs\' dips, and none past their depth', async () => {
    mockUi.real = true;
    await open(CORNER);
    await send(swipe('right'));
    await advance(20);
    await send(swipe('down'));
    taken();
    while (latest().run?.id === 1) await advance(1);
    taken();
    await advance(35);
    expect(taken().filter((d) => d !== 0)).toEqual([]);
    const second: number[] = [];
    while (latest().run) {
      await advance(1);
      if (latest().run) second.push(...taken());
    }
    const lowest = Math.max(...second);
    expect(lowest).toBeCloseTo(CHEW_DEPTH, 2);
    expect(lowest).toBeLessThanOrEqual(CHEW_DEPTH + 1e-9);
  });
});

/// <reference types="jest" />
/**
 * The tile pop on the board (tile pop spec, AC1 to 15 and 17): which pictures and
 * clippings show at each moment of a run, and that nothing else changes.
 *
 * What this models: the real `Board`, `Cell`, `Sheep` and `TilePops` with the real
 * `sessionReducer`, and the Reanimated harness of Sheep.chew.test.tsx (4.7.1's own
 * `withTiming` and `useSharedValue`, frames from fake timers). One difference:
 * `useAnimatedStyle` returns an object whose `opacity` and `transform` are getters that
 * run the worklet, because memoised cells do not render again while they animate. So a
 * style read here is always the style at that moment. Not modelled: real UI-thread
 * frames, and pictures that load late (recordings on the simulator).
 */
import { act, useCallback, useEffect, useReducer } from 'react';
import { StyleSheet, View } from 'react-native';
import type { ViewStyle } from 'react-native';
import { createRoot } from 'test-renderer';
import type { Root, TestInstance } from 'test-renderer';

import type { Dir, Level } from '../../game';
import { buildBoardView } from '../../play/boardView';
import type { CellKind } from '../../play/boardView';
import { CLIPPINGS, CLIPPING_BOX, POP, clippingAt, shrinkAt } from '../../play/pop';
import { STEP_MS, initialSession, sessionReducer } from '../../play/session';
import type { Session, SessionAction } from '../../play/session';
import { tileArt } from '../../play/tiles';
import { PADDOCK_LOOKS, STARTER_LOOK } from '../../theme/cosmetics';
import type { Look, PaddockLook } from '../../theme/cosmetics';
import { palette } from '../../theme/palette';
import { Board } from '../Board';

// jest.mock calls are hoisted above the imports by babel-jest. Same Reanimated
// 4.7.1 source paths as Sheep.runEnd.test.tsx.
jest.mock('react-native-worklets', () => {
  const actual = jest.requireActual('react-native-worklets/src/mock');
  // Wrapped so a test can count the reports to JS.
  return { ...actual, scheduleOnRN: jest.fn((...a: unknown[]) => actual.scheduleOnRN(...a)) };
});
jest.mock('react-native-reanimated/src/mutables.native.ts', () =>
  jest.requireActual('react-native-reanimated/src/mutables.ts'),
);
jest.mock('react-native-reanimated', () => {
  const { View: RNView } = jest.requireActual('react-native');
  const actualTiming = jest.requireActual('react-native-reanimated/src/animation/timing.ts').withTiming;
  return {
    __esModule: true,
    default: { View: RNView },
    Easing: jest.requireActual('react-native-reanimated/src/Easing.ts').Easing,
    // Wrapped so a test can see which animations started.
    withTiming: jest.fn((...a: unknown[]) => actualTiming(...a)),
    withDelay: jest.requireActual('react-native-reanimated/src/animation/delay.ts').withDelay,
    withSequence: jest.requireActual('react-native-reanimated/src/animation/sequence.ts').withSequence,
    cancelAnimation: jest.requireActual('react-native-reanimated/src/animation/util.ts').cancelAnimation,
    useSharedValue: jest.requireActual('react-native-reanimated/src/hook/useSharedValue.ts')
      .useSharedValue,
    useAnimatedStyle: (f: () => object) => {
      const live = {};
      for (const key of Object.keys(f())) {
        Object.defineProperty(live, key, { enumerable: true, get: () => (f() as Record<string, unknown>)[key] });
      }
      return live;
    },
    withRepeat: jest.fn(() => 0),
    useReducedMotion: jest.fn(() => false),
  };
});
// Wrapped so a test can count how often each cell rendered.
jest.mock('../../play/tiles', () => {
  const actual = jest.requireActual('../../play/tiles');
  return { ...actual, tileArt: jest.fn(actual.tileArt) };
});

const reanimated = jest.requireMock('react-native-reanimated') as {
  withTiming: jest.Mock;
  useReducedMotion: jest.Mock;
};
const { scheduleOnRN } = jest.requireMock('react-native-worklets') as { scheduleOnRN: jest.Mock };
const realTileArt = (jest.requireActual('../../play/tiles') as { tileArt: typeof tileArt }).tileArt;

// The styles are read outside the UI thread here (see Sheep.chew.test.tsx).
jest
  .requireActual('react-native-reanimated/src/ConfigHelper.ts')
  .configureReanimatedLogger({ strict: false });

const CELL = 50;
/** One frame of the fake animation clock, and the sampling step. */
const FRAME = 17;
const TICK = 2;
const level = (...rows: string[]): Level => ({ id: 'synthetic', rows, par: 1 });
/** Grass, then tall grass; room to go on in every direction afterwards. */
const BOTH = level('SgG', '...', 'g..');

const probe: { session: Session | null; send: ((a: SessionAction) => void) | null } = { session: null, send: null };

interface HarnessProps {
  level: Level;
  cell: number;
  look: Look;
  overlay: boolean;
  /** False takes the board away but keeps the session. */
  board: boolean;
}

function Harness({ level: field, cell, look, overlay, board }: HarnessProps) {
  const [session, dispatch] = useReducer(sessionReducer, field, initialSession);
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
      look={look}
      overlay={overlay ? <View testID="probe-overlay" /> : null}
    />
  );
}

let root: Root;
let shown: HarnessProps;
/** Fake time since the field opened, in ms. */
let now = 0;

const latest = (): Session => probe.session!;
const update = (change: Partial<HarnessProps>) =>
  act(async () => {
    shown = { ...shown, ...change };
    root.render(<Harness {...shown} />);
  });

/** Open `field` and let the animations that start with the board finish. */
async function open(field: Level, change: Partial<HarnessProps> = {}) {
  shown = { level: field, cell: CELL, look: STARTER_LOOK, overlay: false, board: true };
  await update(change);
  await flush(400);
  now = 0;
  reanimated.withTiming.mockClear();
  scheduleOnRN.mockClear();
}

const send = (a: SessionAction) => act(async () => probe.send!(a));
const swipe = (dir: Dir, sheep = 0) => send({ type: 'swipe', sheep, dir });

async function flush(ms: number) {
  await act(async () => {
    jest.advanceTimersByTime(ms);
    await Promise.resolve();
  });
  await act(async () => {
    await Promise.resolve();
  });
  now += ms;
}

/** Let time pass in small steps up to `until`, calling `look` after each. */
async function watch(until: number, look: () => void = () => {}) {
  while (now < until) {
    await flush(TICK);
    look();
  }
}

const one = (id: string): TestInstance => {
  const found = root.container.queryAll((n) => n.props.testID === id);
  expect(found).toHaveLength(1);
  return found[0];
};
const kids = (n: TestInstance) => n.children.filter((c): c is TestInstance => typeof c !== 'string');
const style = (n: TestInstance) => StyleSheet.flatten(n.props.style) as ViewStyle & Record<string, unknown>;
const move = (n: TestInstance, key: string) =>
  (style(n).transform as unknown as Record<string, number>[] | undefined)?.find((t) => key in t)?.[key];
const pictures = (n: TestInstance) => n.queryAll((c) => c.props.source !== undefined);
const file = (image: TestInstance) =>
  ([image.props.source].flat()[0] as { testUri: string }).testUri.split('assets/tiles/')[1].replace('.png', '');

interface Shown {
  files: string[];
  opacity: number;
  sx: number;
  sy: number;
}
const cellId = (x: number, y: number) => `cell-${x}-${y}`;
/** A cell's layers now, bottom first. */
const layers = (x: number, y = 0): Shown[] =>
  kids(one(cellId(x, y))).map((n) => ({
    files: pictures(n).map(file),
    opacity: style(n).opacity as number,
    sx: move(n, 'scaleX')!,
    sy: move(n, 'scaleY')!,
  }));

/** The picture files of a tile of `kind`, as on main. */
const art = (kind: CellKind, x: number, y = 0, paddock = 'summer') => {
  const { ground, piece } = realTileArt(kind, x, y);
  return [`${paddock}-${ground}`, ...(piece ? [piece] : [])];
};
const whole = (kind: CellKind, x: number, y = 0, paddock?: string): Shown => ({
  files: art(kind, x, y, paddock),
  opacity: 1,
  sx: 1,
  sy: 1,
});

const grid = () => one(cellId(0, 0)).parent!;
/** The clippings on the board: every view with their outline. */
const clippings = () => grid().queryAll((n) => style(n)?.borderColor === palette.pageInk);

/** Every tile shows exactly its committed picture, whole, and no clipping is left. */
function expectSettled(paddock?: string) {
  const { cells } = buildBoardView(latest().game, 0);
  for (const { x, y, kind } of cells) {
    expect([cellId(x, y), layers(x, y)]).toEqual([cellId(x, y), [whole(kind, x, y, paddock)]]);
  }
  expect(clippings()).toHaveLength(0);
}

/** How far a sheep's head is down, in points: the one view that also nods. */
const head = (i = 0) => {
  const [n] = one(`sheep-${i}`).queryAll((c) => move(c, 'rotate') !== undefined);
  return move(n, 'translateY')!;
};
const bite = (k: number) => (k + 0.6) * STEP_MS;

beforeEach(() => {
  jest.useFakeTimers();
  reanimated.useReducedMotion.mockReturnValue(false);
  probe.session = null;
  probe.send = null;
  root = createRoot();
});

afterEach(async () => {
  await act(async () => root.unmount());
  jest.useRealTimers();
});

describe('when a tile changes (AC1, AC3)', () => {
  it('each old picture is whole until its bite moment and changes within one frame of the dip', async () => {
    // Soil between the bites, so each has a dip of its own.
    await open(level('Sg.G.', 'g....'));
    await swipe('right');
    expect(latest().run!.bites).toEqual([0, 2]);
    const before = { 1: whole('grass', 1), 3: whole('tall grass', 3) };
    const changed: Record<number, number> = {};
    const dips: number[] = [];
    let down = false;
    const look = () => {
      for (const x of [1, 3] as const) {
        if (changed[x] !== undefined) continue;
        const [next, old] = layers(x);
        if (next.opacity === 0) expect(old).toEqual(before[x]);
        else {
          changed[x] = now;
          // The new picture is there, whole, in the very frame the old one starts to go.
          expect([next.opacity, next.sx, next.sy]).toEqual([1, 1, 1]);
          expect(old.sy).toBeGreaterThanOrEqual(shrinkAt(FRAME).sy);
        }
      }
      if (head() > 0 && !down) dips.push(now);
      down = head() > 0;
    };
    look();
    expect(changed).toEqual({});
    await watch(4 * STEP_MS - TICK, look);
    expect(dips).toHaveLength(2);
    [1, 3].forEach((x, i) => {
      const at = bite([0, 2][i]);
      expect(changed[x]).toBeGreaterThanOrEqual(at);
      expect(changed[x]).toBeLessThanOrEqual(at + FRAME + TICK);
      expect(Math.abs(changed[x] - dips[i])).toBeLessThanOrEqual(FRAME);
    });
  });

  it('is over 340 ms after the last bite: one layer, the pictures of main and no clippings', async () => {
    await open(BOTH);
    const count = pictures(grid()).length;
    await swipe('right');
    expect(pictures(grid())).toHaveLength(count + 2);
    await watch(bite(1) + POP.clippingMs - FRAME);
    expect(layers(2)).toHaveLength(2);
    expect(clippings()).toHaveLength(8);
    await watch(bite(1) + POP.clippingMs + 2 * FRAME);
    expectSettled();
    expect(pictures(grid())).toHaveLength(count);
  });
});

describe('what shows (AC2, AC9, AC10, AC11)', () => {
  it.each(Object.values(PADDOCK_LOOKS))('$id: both kinds of bite, in its own pictures and colours', async (paddock: PaddockLook) => {
    const name = paddock.id.replace('paddock-', '');
    await open(BOTH, { look: { ...STARTER_LOOK, paddock } });
    await swipe('right');
    expect(layers(1).map((l) => l.files)).toEqual([art('soil', 1, 0, name), art('grass', 1, 0, name)]);
    expect(layers(2).map((l) => l.files)).toEqual([art('grass', 2, 0, name), art('tall grass', 2, 0, name)]);
    const { grass, tall } = paddock;
    // Four for the grass, then four for the tall grass, of which the first two are tall blades.
    expect(clippings().map((n) => style(n).backgroundColor)).toEqual([grass, grass, grass, grass, tall, tall, grass, grass]);
    await watch(700);
    expectSettled(name);
  });

  it('the old picture shrinks to its roots and four clippings fly, as the mock-up has it', async () => {
    await open(BOTH);
    await swipe('right');
    const [, old] = kids(one(cellId(1, 0)));
    expect(style(old).transformOrigin).toEqual([0.5 * CELL, (66 / 76) * CELL, 0]);
    expect(style(old)).toMatchObject({ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 });
    const flying = clippings().slice(0, 4);
    flying.forEach((n, i) => {
      expect(style(n)).toMatchObject({
        left: (1 + CLIPPINGS[i].left) * CELL,
        top: CLIPPING_BOX.top * CELL,
        width: CLIPPING_BOX.width * CELL,
        height: CLIPPING_BOX.height * CELL,
        opacity: 0,
      });
    });
    let compared = 0;
    await watch(bite(0) + 330, () => {
      // The clock moves once a frame, so find the moment this frame shows from the first clipping.
      const at = [...Array(FRAME + 1).keys()].map((back) => now - bite(0) - back);
      const same = (a: number, b: number) => Math.abs(a - b) < 1e-6;
      const ms = at.find((t) => same(move(flying[0], 'translateX')!, clippingAt(0, t).x * CELL) && same(style(flying[0]).opacity as number, clippingAt(0, t).opacity));
      if (ms === undefined || ms < 0) return;
      compared++;
      const { opacity, sx, sy } = shrinkAt(ms);
      const shownOld = layers(1)[1];
      expect(shownOld.opacity).toBeCloseTo(opacity, 6);
      expect(shownOld.sx).toBeCloseTo(sx, 6);
      expect(shownOld.sy).toBeCloseTo(sy, 6);
      flying.forEach((n, i) => {
        const fly = clippingAt(i, ms);
        expect(style(n).opacity).toBeCloseTo(fly.opacity, 6);
        expect(move(n, 'translateX')).toBeCloseTo(fly.x * CELL, 6);
        expect(move(n, 'translateY')).toBeCloseTo(fly.y * CELL, 6);
        expect(parseFloat(String(move(n, 'rotateZ')))).toBeCloseTo(fly.turn, 6);
      });
    });
    expect(compared).toBeGreaterThan(20);
  });

  it('no picture that shows is ever replaced by a new view', async () => {
    await open(BOTH);
    const image = (layer: number) => pictures(kids(one(cellId(1, 0)))[layer])[0];
    const old = image(0);
    await swipe('right');
    const next = image(0);
    expect(image(1) === old).toBe(true);
    await watch(700, () => {
      const all = kids(one(cellId(1, 0)));
      expect(image(0) === next).toBe(true);
      if (all.length > 1) expect(image(1) === old).toBe(true);
      // Something whole is always there.
      expect(layers(1).some((l) => l.opacity === 1 && l.sx === 1 && l.sy === 1)).toBe(true);
    });
    expect(kids(one(cellId(1, 0)))).toHaveLength(1);
    // Undo afterwards changes the picture on the same view, as on main.
    await send({ type: 'undo' });
    expect(image(0) === next).toBe(true);
    expect(layers(1)).toEqual([whole('grass', 1)]);
  });

  it('paints the tiles row by row, then the clippings, the sheep and the overlay', async () => {
    await open(level('SgG', 'S..', 'g..'), { overlay: true });
    const names = () =>
      kids(grid()).map((child) => {
        const ids = [child, ...child.queryAll(() => true)].map((n) => n.props.testID as string | undefined);
        const id = ids.find((t) => /^(cell-\d+-\d+|sheep-\d+|probe-overlay)$/.test(t ?? ''));
        return id ?? (kids(child).length > 0 && kids(child).every((n) => clippings().includes(n)) ? 'clippings' : '?');
      });
    const cells = [0, 1, 2].flatMap((y) => [0, 1, 2].map((x) => cellId(x, y)));
    const over = ['sheep-0', 'sheep-1', 'probe-overlay'];
    expect(names()).toEqual([...cells, ...over]);
    await swipe('right');
    expect(names()).toEqual([...cells, 'clippings', ...over]);
    await watch(200);
    expect(names()).toEqual([...cells, 'clippings', ...over]);
    expect(root.container.queryAll((n) => style(n)?.zIndex !== undefined)).toEqual([]);
    // Neither the clippings nor their layer take touches.
    expect(style(clippings()[0].parent!).pointerEvents).toBe('none');
    await watch(700);
    expect(names()).toEqual([...cells, ...over]);
  });
});

describe('nothing waits for a pop (AC4, AC5, AC7, AC13)', () => {
  /** Swipe right and at once left; the times of every change of run, and the last picture. */
  async function thereAndBack() {
    await open(level('S.G.', '...g'));
    const log: [number, number | null][] = [];
    const look = () => {
      const id = latest().run?.id ?? null;
      if (log.at(-1)?.[1] !== id) log.push([now, id]);
    };
    await swipe('right');
    await swipe('left');
    look();
    await watch(1000, look);
    expect(latest().game.sheep[0]).toBe(0);
    expectSettled();
    expect(layers(2)).toEqual([whole('soil', 2)]);
    return log;
  }

  it('a buffered run starts at the same time as with pops off, and a tall tile eaten twice ends on soil', async () => {
    const withPops = await thereAndBack();
    expect(withPops.map(([, id]) => id)).toEqual([1, 2, null]);
    await act(async () => root.unmount());
    root = createRoot();
    reanimated.useReducedMotion.mockReturnValue(true);
    expect(await thereAndBack()).toEqual(withPops);
  });

  it('a run that starts during earlier pops does not disturb them', async () => {
    await open(level('Sgg', '..g', '..g', 'g..'));
    await swipe('right');
    await swipe('down');
    const biteAt = bite(1);
    let during = 0;
    await watch(biteAt + POP.shrinkMs - FRAME, () => {
      const all = layers(2);
      if (now < biteAt + 2 * FRAME) return;
      if (latest().run?.id === 2) during++;
      // Where the shrink should be, give or take the frame the clock is behind.
      expect(all[1].sy).toBeLessThanOrEqual(shrinkAt(now - biteAt - 2 * FRAME).sy + 1e-6);
      expect(all[1].sy).toBeGreaterThanOrEqual(shrinkAt(now - biteAt).sy - 1e-6);
    });
    expect(during).toBeGreaterThan(20);
    await watch(1200);
    expectSettled();
  });

  it('a tall tile eaten twice: the grass picture takes over at the second bite', async () => {
    await open(level('S.G.', '...g'));
    await swipe('right');
    await swipe('left');
    await watch(3 * STEP_MS + 2 * FRAME);
    expect(latest().run!.id).toBe(2);
    expect(layers(2).map((l) => l.files)).toEqual([art('soil', 2), art('grass', 2), art('tall grass', 2)]);
    // Before the second bite the tall picture still shrinks over the grass.
    expect(layers(2).map((l) => l.opacity > 0)).toEqual([false, true, true]);
    await watch(3 * STEP_MS + bite(0) + 3 * FRAME);
    expect(layers(2).map((l) => l.opacity > 0)).toEqual([true, true, false]);
    expect(layers(2)[1].sy).toBeLessThan(1);
  });

  it('labels, testIDs and what VoiceOver reads follow the committed state at the swipe', async () => {
    await open(BOTH);
    await swipe('right');
    const board = buildBoardView(latest().game, latest().selected);
    const expected = [...board.cells, ...board.sheep].map((c) => [c.testID, c.label]);
    const read = () =>
      root.container.queryAll((n) => n.props.accessible === true).map((n) => [n.props.testID, n.props.accessibilityLabel]);
    expect(read()).toEqual(expected);
    expect(root.container.queryAll((n) => n.props.testID !== undefined).map((n) => n.props.testID)).toEqual([
      'board',
      ...expected.map(([id]) => id),
    ]);
    await watch(200);
    expect(read()).toEqual(expected);
  });

  it('a clearing run reports each clock once and leaves nothing running 350 ms after its end', async () => {
    await open(level('SG.'));
    await swipe('right');
    await swipe('left'); // buffered: eats the rest of the tall tile, which clears the field
    const reports = new Map<unknown, number[]>();
    // Each run may end a frame late.
    await watch(4 * STEP_MS + 2 * FRAME);
    expect(latest().run).toBeNull();
    expect(latest().game.grass.every((g) => g === 0)).toBe(true);
    await flush(350);
    for (const [fn, id] of scheduleOnRN.mock.calls) reports.set(fn, [...(reports.get(fn) ?? []), id as number]);
    // Run ends and pop ends, each once per run and in order.
    expect([...reports.values()]).toEqual([
      [1, 2],
      [1, 2],
    ]);
    // An animation asks for a frame on every frame; now none does.
    const frames = jest.spyOn(globalThis, 'requestAnimationFrame');
    await flush(100);
    expect(frames).not.toHaveBeenCalled();
    frames.mockRestore();
    expectSettled();
  });
});

describe('undo and restart (AC6)', () => {
  const moments: [string, number][] = [
    ['before the first bite', 20],
    ['during the pops', 100],
    ['after the run has ended', 240],
  ];
  it.each(moments.flatMap(([what, at]) => (['undo', 'restart'] as const).map((type) => [type, what, at] as const)))(
    '%s %s settles every tile at once, for good',
    async (type, _what, at) => {
      await open(BOTH);
      await swipe('right');
      await watch(at);
      expect(latest().run === null).toBe(at > 2 * STEP_MS);
      expect(layers(2)).toHaveLength(2);
      await send({ type });
      expect(latest().game.grass).toEqual(latest().start.grass);
      expectSettled();
      await watch(at + 500, expectSettled);
    },
  );
});

describe('resize, new paddock and a new board (AC8)', () => {
  const AUTUMN = { ...STARTER_LOOK, paddock: PADDOCK_LOOKS['paddock-autumn'] };
  it.each([
    ['resize', { cell: 40 }, 'summer'],
    ['new paddock', { look: AUTUMN }, 'autumn'],
  ] as [string, Partial<HarnessProps>, string][])('%s during a pop settles every tile', async (_what, change, paddock) => {
    await open(BOTH);
    await swipe('right');
    await watch(80);
    await update(change);
    expectSettled(paddock);
    expect(style(one(cellId(1, 0))).width).toBe(shown.cell);
    await watch(700, () => expectSettled(paddock));
  });

  it('a board that appears during a run does not play it', async () => {
    await open(BOTH);
    await update({ board: false });
    await swipe('right');
    expect(latest().run).not.toBeNull();
    await update({ board: true });
    expectSettled();
    await watch(500, expectSettled);
  });
});

describe('which tiles take part (AC12, AC15)', () => {
  it('two sheep: only the tiles the running sheep ate', async () => {
    await open(level('Sgg', '...', 'Sg.'));
    await swipe('right', 1);
    const popping = () =>
      buildBoardView(latest().game, 0)
        .cells.filter(({ x, y }) => layers(x, y).length > 1)
        .map((c) => c.testID);
    expect(popping()).toEqual(['cell-1-2']);
    expect(clippings()).toHaveLength(4);
    // They fly from that tile.
    for (const n of clippings()) expect(Math.floor((style(n).top as number) / CELL)).toBe(2);
    await watch(700);
    await swipe('right', 0);
    expect(popping()).toEqual(['cell-1-0', 'cell-2-0']);
  });

  it('a tile that is not eaten does not render again during a run', async () => {
    await open(BOTH);
    const spy = jest.mocked(tileArt);
    spy.mockClear();
    await swipe('right');
    await watch(700);
    expectSettled();
    const rendered = new Set(spy.mock.calls.map(([, x, y]) => cellId(x, y)));
    expect([...rendered].sort()).toEqual(['cell-1-0', 'cell-2-0']);
  });
});

describe('Reduce Motion (AC14)', () => {
  it('every tile changes in the swipe\'s own commit: no layer, clipping or clock', async () => {
    reanimated.useReducedMotion.mockReturnValue(true);
    await open(BOTH);
    await swipe('right');
    expect(latest().run).not.toBeNull();
    expect(layers(1)).toEqual([whole('soil', 1)]);
    expectSettled();
    await watch(500, expectSettled);
    // Clock values start at 10 000; the sheep's own animations stay far below.
    expect(reanimated.withTiming.mock.calls.length).toBeGreaterThan(0);
    expect(reanimated.withTiming.mock.calls.filter(([to]) => (to as number) >= 10_000)).toEqual([]);
  });

  it('with it off, one clock runs per run', async () => {
    await open(BOTH);
    await swipe('right');
    await watch(700);
    expect(reanimated.withTiming.mock.calls.filter(([to]) => (to as number) >= 10_000)).toHaveLength(1);
  });
});

describe('the fatal flowerbed (AC17)', () => {
  it('looks untouched until the sheep arrives, then trampled, without a pop; undo restores it at once', async () => {
    await open(level('Sg.f', 'g...'));
    /** What shows on top, and that nothing is ever scaled. */
    const top = () => {
      const all = layers(3);
      for (const l of all) expect([l.sx, l.sy]).toEqual([1, 1]);
      return all.filter((l) => l.opacity > 0).at(-1)!.files;
    };
    await swipe('right');
    expect(latest().game.failed).toBe(true);
    expect(clippings()).toHaveLength(4); // the grass only
    const at = (3 - 0.4) * STEP_MS;
    let trampled = 0;
    expect(top()).toEqual(art('flowerbed', 3));
    await watch(700, () => {
      if (top()[1] === 'trampled-flowerbed') trampled ||= now;
      else {
        expect(trampled).toBe(0);
        expect(top()).toEqual(art('flowerbed', 3));
      }
    });
    expect(trampled).toBeGreaterThanOrEqual(at);
    expect(trampled).toBeLessThanOrEqual(at + FRAME + TICK);
    expectSettled();
    await send({ type: 'undo' });
    expectSettled();
    expect(top()).toEqual(art('flowerbed', 3));

    // Also while it still looks untouched.
    await swipe('right');
    await flush(100);
    await send({ type: 'undo' });
    expectSettled();
  });
});

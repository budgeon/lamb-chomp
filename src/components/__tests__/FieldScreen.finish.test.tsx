/// <reference types="jest" />
/**
 * The cleared-field finish on the field screen (AC10-AC17): the clear is recorded
 * before any celebration frame, the card waits for the celebration (or a skip
 * tap), the skip layer only skips, swipes do nothing meanwhile, Reduce Motion
 * keeps today's immediate card, and a fail never celebrates.
 *
 * What this models: the real FieldScreen, Board, session reducer and RNGH v3
 * paddock gesture pipeline (harness copied from FieldScreen.progress.test.tsx),
 * with `onClear` wired the way App wires it (the real `recordClear` over progress
 * held in a parent's state). `../Finish` is its Jest stand-in: `finishProbe.reduced`
 * is the Reduce Motion setting, and `finishProbe.onDone()` ends the celebration
 * the way the wash's UI-thread clock does at about 0.9 s (its timing is covered
 * in Finish.test.tsx). Sheep is a plain view that records its run and `hop` prop.
 * What it cannot model: the animations themselves, native hit-testing (that the
 * skip layer is on top is proved by its place and style, not by a real touch),
 * real layout and file IO.
 */
import 'react-native-gesture-handler/jestSetup';

import { act, useState } from 'react';
import { StyleSheet } from 'react-native';
import { createRoot } from 'test-renderer';
import type { Root, TestInstance } from 'test-renderer';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import type { TouchData, useManualGesture as UseManualGesture } from 'react-native-gesture-handler';
import { createGestureController } from 'react-native-gesture-handler/jest-utils';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ECONOMY } from '../../economy/config';
import { LEVELS } from '../../game';
import type { Dir, Level } from '../../game';
import { levelById, levelIndex } from '../../game/__testutils__/levels';
import { defaultProgress, recordClear } from '../../play/progress';
import type { ClearOutcome, Progress } from '../../play/progress';
import type { Run } from '../../play/session';
import { FieldScreen } from '../FieldScreen';

jest.mock('../Finish');
jest.mock('../TilePops');
const { finishProbe } = jest.requireMock<typeof import('../__mocks__/Finish')>('../Finish');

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
      key === 'useManualGesture'
        ? useManualGesture
        : key === 'GestureStateManager'
          ? mockGestureStateManager
          : target[key],
  });
});

// The latest props Board gave each sheep (by testID), plus every `hop` value it
// was ever rendered with.
const mockSheep: Record<
  string,
  { run: Run | null; onRunEnd: (id: number) => void; hop: boolean | undefined; hops: (boolean | undefined)[] }
> = {};
jest.mock('../Sheep', () => {
  const { View } = jest.requireActual('react-native');
  return {
    Sheep: ({
      view,
      run,
      onRunEnd,
      hop,
    }: {
      view: { testID: string; label: string };
      run: Run | null;
      onRunEnd: (id: number) => void;
      hop?: boolean;
    }) => {
      const hops = mockSheep[view.testID]?.hops ?? [];
      hops.push(hop);
      mockSheep[view.testID] = { run, onRunEnd, hop, hops };
      return <View testID={view.testID} accessibilityLabel={view.label} />;
    },
  };
});

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const metrics = {
  frame: { x: 0, y: 0, width: 375, height: 667 },
  insets: { top: 20, left: 0, right: 0, bottom: 0 },
};

let root: Root;

function queryTestID(id: string, under?: TestInstance): TestInstance[] {
  return (under ?? root.container).queryAll((n) => n.props.testID === id);
}

function byTestID(id: string): TestInstance {
  const found = queryTestID(id);
  if (found.length === 0) throw new Error(`no element with testID ${id}`);
  return found[0];
}

function textOf(id: string): string {
  const parts: string[] = [];
  const walk = (n: TestInstance | string) => {
    if (typeof n === 'string') parts.push(n);
    else n.children.forEach(walk);
  };
  walk(byTestID(id));
  return parts.join('');
}

const label = (id: string): string => byTestID(id).props.accessibilityLabel;
const present = (id: string) => queryTestID(id).length > 0;

const TOUCHES_DOWN = 1;
const TOUCHES_MOVE = 2;
const TOUCHES_UP = 3;

function finger(id: number, absoluteX: number, absoluteY: number): TouchData {
  return { id, x: absoluteX, y: absoluteY, absoluteX, absoluteY };
}

function touches(eventType: number, changedTouches: TouchData[], allTouches: TouchData[]) {
  const handler = capturedPan!.detectorCallbacks.jsEventHandler as (e: unknown) => void;
  handler({
    handlerTag: capturedPan!.handlerTag,
    numberOfTouches: allTouches.length,
    state: 0,
    eventType,
    allTouches,
    changedTouches,
    pointerType: 0,
  });
}

const VECTOR: Record<Dir, [number, number]> = {
  up: [0, -1],
  down: [0, 1],
  left: [-1, 0],
  right: [1, 0],
};

type P = [number, number];

/** A one-finger 40 pt swipe on the paddock starting at `from` (paddock = window coordinates). */
function swipe(dir: Dir, from: P = [200, 300]) {
  const [dx, dy] = VECTOR[dir];
  const pan = createGestureController(capturedPan!);
  const at = (d: number) => finger(0, from[0] + dx * d, from[1] + dy * d);
  act(() => {
    touches(TOUCHES_DOWN, [at(0)], [at(0)]);
    pan.begin();
    touches(TOUCHES_MOVE, [at(16)], [at(16)]);
    touches(TOUCHES_MOVE, [at(40)], [at(40)]);
    touches(TOUCHES_UP, [at(40)], [at(40)]);
    pan.fail();
  });
}

/** Ends whichever sheep's run is playing, as Sheep's animation callback would. */
function endRun() {
  const running = Object.values(mockSheep).find((s) => s.run !== null);
  if (!running) throw new Error('no run to end');
  act(() => running.onRunEnd(running.run!.id));
}

/** Activates a host element the way Pressability handles a click. */
function press(id: string) {
  const host = byTestID(id);
  act(() => host.props.onClick({ currentTarget: host, target: host, nativeEvent: {} }));
}

/** The wash's clock reporting done, as at about 0.9 s on device. */
function finishClock() {
  act(() => finishProbe.onDone());
}

let clears: ClearOutcome[];
let saved: Progress;

interface HarnessProps {
  level: Level;
  index: number;
  initial: Progress;
  onNext?: () => void;
  onOpenFields: () => void;
}

function Harness({ level, index, initial, onNext, onOpenFields }: HarnessProps) {
  const [progress, setProgress] = useState(initial);
  const onClear = (moves: number) => {
    const { progress: next, outcome } = recordClear(progress, level, moves, ECONOMY.earn);
    clears.push(outcome);
    saved = next;
    setProgress(next);
    return outcome;
  };
  return (
    <FieldScreen
      level={level}
      index={index}
      best={progress.fields[level.id]}
      onClear={onClear}
      onNext={onNext}
      onOpenFields={onOpenFields}
    />
  );
}

function element(props: HarnessProps) {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider initialMetrics={metrics}>
        <Harness {...props} />
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

function mount(level: Level, index: number, extra: Partial<HarnessProps> = {}) {
  const props: HarnessProps = {
    level,
    index,
    initial: defaultProgress(),
    onNext: () => {},
    onOpenFields: () => {},
    ...extra,
  };
  act(() => {
    root.render(element(props));
  });
  act(() => {
    byTestID('paddock').props.onLayout({
      nativeEvent: { layout: { x: 0, y: 0, width: 375, height: 400 } },
    });
  });
  return props;
}

const LETTER: Record<string, Dir> = { U: 'up', D: 'down', L: 'left', R: 'right' };

function play(moves: string) {
  for (const m of moves) {
    swipe(LETTER[m]);
    endRun();
  }
}

/** The host children of `id` that are elements (not text). */
const hostChildren = (id: string) =>
  byTestID(id).children.filter((c): c is TestInstance => typeof c !== 'string');

/** Index of the child of `parent` that is, or contains, `id`. */
function childIndexHolding(parent: string, id: string): number {
  return hostChildren(parent).findIndex((c) => c.props.testID === id || queryTestID(id, c).length > 0);
}

beforeEach(() => {
  capturedPan = null;
  for (const k of Object.keys(mockSheep)) delete mockSheep[k];
  clears = [];
  saved = defaultProgress();
  finishProbe.reset();
  finishProbe.reduced = false;
  root = createRoot({ textComponentTypes: ['Text', 'RCTText'] });
});

afterEach(() => {
  act(() => root.unmount());
  finishProbe.reset();
});

describe('FieldScreen finish: record first, card after the celebration (AC10, AC12)', () => {
  it('field 1 par: the clear is saved before the card exists; the card shows only when the clock reports done', () => {
    mount(LEVELS[0], 0);
    play('ULDRU');

    // Recorded and saved in the same commit as the final runEnd, card not yet mounted.
    expect(clears).toHaveLength(1);
    expect(clears[0]).toMatchObject({ stars: 3, badge: true, moves: 5, coins: 25 });
    expect(saved.coins).toBe(25);
    expect(saved.fields['field-01']).toEqual({ stars: 3, badge: true, bestMoves: 5 });
    expect(present('finish-skip')).toBe(true);
    expect(present('finish-wash')).toBe(true);
    expect(queryTestID('finish-wash', byTestID('board'))).toHaveLength(1); // inside the fence
    expect(present('cleared-card')).toBe(false);

    finishClock();
    expect(present('cleared-card')).toBe(true);
    expect(label('clear-stars')).toBe('3 of 3 stars');
    expect(textOf('clear-coins')).toBe('+25 coins');
    expect(present('clear-badge')).toBe(true);
    expect(present('finish-skip')).toBe(false);
    expect(present('finish-wash')).toBe(false);
    expect(clears).toHaveLength(1);
  });
});

describe('FieldScreen finish: never records the same clear twice (AC11)', () => {
  it('a second done, a re-render with a new onClear, and undo + re-clear each record at most once per State', () => {
    const props = mount(LEVELS[0], 0);
    play('ULDRU');
    finishClock();
    expect(clears).toHaveLength(1);

    finishClock(); // a late or repeated report
    expect(clears).toHaveLength(1);
    expect(present('cleared-card')).toBe(true);

    act(() => root.render(element({ ...props }))); // a new onClear identity
    expect(clears).toHaveLength(1);
    expect(present('cleared-card')).toBe(true);
    expect(textOf('clear-coins')).toBe(`+${clears[0].coins} coins`);

    // Undo from the card, then the same clear again: a new State, so it celebrates
    // again and is recorded once more (paying nothing).
    press('undo-button');
    expect(present('cleared-card')).toBe(false);
    swipe('up');
    endRun();
    expect(clears).toHaveLength(2);
    expect(present('finish-skip')).toBe(true);
    expect(present('cleared-card')).toBe(false);
    finishClock();
    expect(clears).toHaveLength(2);
    expect(present('cleared-card')).toBe(true);
    expect(label('clear-stars')).toBe(`${clears.at(-1)!.stars} of 3 stars`);
    expect(textOf('clear-moves')).toBe(`${clears.at(-1)!.moves} moves · Shepherd's best 5`);
    expect(present('clear-coins')).toBe(clears.at(-1)!.coins > 0);
    expect(saved.coins).toBe(25);
  });
});

describe('FieldScreen finish: the skip layer only skips (AC13)', () => {
  it('a tap on finish-skip mounts the card and does nothing else; Undo works afterwards', () => {
    const onNext = jest.fn();
    const onOpenFields = jest.fn();
    mount(LEVELS[0], 0, { onNext, onOpenFields });
    play('ULDRU');
    expect(present('cleared-card')).toBe(false);

    press('finish-skip');
    expect(present('cleared-card')).toBe(true);
    expect(present('finish-skip')).toBe(false);
    expect(present('finish-wash')).toBe(false);
    expect(onNext).not.toHaveBeenCalled();
    expect(onOpenFields).not.toHaveBeenCalled();
    expect(textOf('moves-count')).toBe('5');
    expect(clears).toHaveLength(1);

    // The wash's clock reporting late (it was unmounted, so on device it never
    // would) still changes nothing.
    finishClock();
    expect(clears).toHaveLength(1);
    expect(present('cleared-card')).toBe(true);

    press('undo-button');
    expect(textOf('moves-count')).toBe('4');
    expect(present('cleared-card')).toBe(false);
  });

  it('finish-skip is the last child of app-root, after the paddock and the controls, full-screen and not accessible', () => {
    mount(LEVELS[0], 0);
    play('ULDRU');
    const kids = hostChildren('app-root');
    const skipAt = kids.findIndex((c) => c.props.testID === 'finish-skip');
    expect(skipAt).toBe(kids.length - 1);
    expect(skipAt).toBeGreaterThan(childIndexHolding('app-root', 'controls'));
    expect(skipAt).toBeGreaterThan(childIndexHolding('app-root', 'paddock'));
    expect(childIndexHolding('app-root', 'paddock')).toBeGreaterThanOrEqual(0);

    const skip = byTestID('finish-skip');
    const s = StyleSheet.flatten(skip.props.style);
    expect(s).toMatchObject({ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 });
    expect(skip.props.accessible).toBe(false);
  });
});

describe('FieldScreen finish: swipes during the celebration change nothing (AC14)', () => {
  it('all four swipe directions leave the moves, the sheep and the card as they were', () => {
    mount(LEVELS[0], 0);
    play('ULDRU');
    const sheepLabel = label('sheep-0');
    for (const dir of ['up', 'down', 'left', 'right'] as Dir[]) {
      swipe(dir);
      expect(mockSheep['sheep-0'].run).toBeNull();
      expect(textOf('moves-count')).toBe('5');
      expect(label('sheep-0')).toBe(sheepLabel);
      expect(present('cleared-card')).toBe(false);
      expect(present('finish-skip')).toBe(true);
    }
    expect(clears).toHaveLength(1);
  });
});

describe('FieldScreen finish under Reduce Motion (AC15)', () => {
  it('the card mounts with the clear; no skip layer, no wash, no hop', () => {
    finishProbe.reduced = true;
    mount(LEVELS[0], 0);
    play('ULDRU');
    expect(present('cleared-card')).toBe(true);
    expect(clears).toHaveLength(1);
    expect(present('finish-skip')).toBe(false);
    expect(present('finish-wash')).toBe(false);
    expect(Object.keys(mockSheep)).toEqual(['sheep-0']);
    expect(mockSheep['sheep-0'].hops.length).toBeGreaterThan(0);
    expect(mockSheep['sheep-0'].hops.every((h) => h === false)).toBe(true);
  });
});

describe('FieldScreen finish on a fail (AC16)', () => {
  it('Sgf: eating the last grass and ending on the flowerbed fails, with no celebration and no record', () => {
    const level: Level = { id: 'synthetic-sgf', rows: ['Sgf'], par: 1, hint: 'h' };
    mount(level, 0);
    swipe('right');
    endRun();
    expect(textOf('field-failed')).toContain('Flowers trampled');
    expect(clears).toHaveLength(0);
    expect(present('finish-skip')).toBe(false);
    expect(present('finish-wash')).toBe(false);
    expect(present('cleared-card')).toBe(false);
    expect(mockSheep['sheep-0'].hops.every((h) => h === false)).toBe(true);
  });
});

// Field 6 (6 x 6) in the 375 x 400 paddock: cell 60, grid origin (7.5, 20).
const f6 = (c: number, r: number): P => [37.5 + 60 * c, 50 + 60 * r];
const F6_GRASS = f6(3, 2);

function f6SheepCentre(id: string): P {
  const m = /column (\d+), row (\d+)$/.exec(label(id));
  if (!m) throw new Error(`no position in ${label(id)}`);
  return f6(Number(m[1]) - 1, Number(m[2]) - 1);
}

describe('FieldScreen finish on two sheep (AC17 wiring)', () => {
  it('field-06 par: both sheep hop during the celebration and stop on the skip', () => {
    mount(levelById('field-06'), levelIndex('field-06'));
    for (const m of 'RU') {
      swipe(LETTER[m], F6_GRASS);
      endRun();
    }
    for (const m of 'UDRUDLUR') {
      swipe(LETTER[m], f6SheepCentre('sheep-1'));
      endRun();
    }
    expect(textOf('moves-count')).toBe('10');
    expect(clears).toHaveLength(1);
    expect(present('finish-skip')).toBe(true);
    expect(mockSheep['sheep-0'].hop).toBe(true);
    expect(mockSheep['sheep-1'].hop).toBe(true);

    press('finish-skip');
    expect(mockSheep['sheep-0'].hop).toBe(false);
    expect(mockSheep['sheep-1'].hop).toBe(false);
    expect(present('cleared-card')).toBe(true);
  });
});

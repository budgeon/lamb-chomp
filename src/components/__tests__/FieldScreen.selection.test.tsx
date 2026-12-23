/// <reference types="jest" />
/**
 * Two-sheep selection and per-finger input through the field screen (#11, #6):
 * taps select, a swipe moves the sheep it starts on (else the selected one), the
 * 16 pt / 500 ms tap rule, resting fingers, touch cancel, the `active` guard and
 * the accessibility `onSelect` wiring.
 *
 * What this models: the real FieldScreen, session reducer, finger tracker, hit test
 * and RNGH v3 `useManualGesture` callback pipeline (harness from
 * FieldScreen.multitouch.test.tsx). Touch events carry paddock-relative `x/y` (the
 * hit test) and window `absoluteX/Y` (distances), offset as on the iPhone SE
 * (paddock at 16, 147). The JS clock (`performance.now`) is stubbed, so tap times
 * are exact.
 * What it cannot model: native hit-testing, real layout, the run animation (Sheep is
 * a plain view and runs are ended by hand) and the native recognizer's timing.
 * Maestro covers the one-finger cases on device; resting fingers are MANUAL.
 *
 * Geometry: the paddock is laid out at 375 x 400. Field 6 (6 x 6): cell 60, grid
 * origin (7.5, 20), so the grid ends at y 380 and the fence at 386. Field 8 (6 x 7):
 * cell 53, origin (28.5, 14.5). Cell centres are hard-coded below.
 */
import 'react-native-gesture-handler/jestSetup';

import { act } from 'react';
import { createRoot } from 'test-renderer';
import type { Root, TestInstance } from 'test-renderer';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import type { TouchData, useManualGesture as UseManualGesture } from 'react-native-gesture-handler';
import { createGestureController } from 'react-native-gesture-handler/jest-utils';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { levelById, levelIndex } from '../../game/__testutils__/levels';
import type { ClearOutcome } from '../../play/progress';
import type { Run } from '../../play/session';
import { FieldScreen } from '../FieldScreen';

// Capture the paddock gesture FieldScreen creates, without changing it, and record
// GestureStateManager calls (Jest has no native state setter; see multitouch test).
const mockGestureStateManager = { activate: jest.fn(), deactivate: jest.fn(), fail: jest.fn() };
let capturedPan: ReturnType<typeof UseManualGesture> | null = null;
jest.mock('react-native-gesture-handler', () => {
  const actual = jest.requireActual('react-native-gesture-handler');
  const useManualGesture = (config: unknown) => {
    const g = actual.useManualGesture(config) as ReturnType<typeof UseManualGesture>;
    capturedPan = g;
    return g;
  };
  // A proxy, not a spread, so deprecated getters on the module are not touched.
  return new Proxy(actual, {
    get: (target, key) =>
      key === 'useManualGesture'
        ? useManualGesture
        : key === 'GestureStateManager'
          ? mockGestureStateManager
          : target[key],
  });
});

// The latest props Board gave each sheep, by testID: its run (null when idle), the
// run-end callback and the accessibility select callback.
type SheepProps = {
  view: { testID: string; label: string };
  run: Run | null;
  onRunEnd: (id: number) => void;
  onSelect?: (i: number) => void;
};
const mockSheep: Record<string, SheepProps> = {};
// The finish's Jest stand-in (Reduce Motion on by default: the card shows at once).
jest.mock('../Finish');
jest.mock('../TilePops');
jest.mock('../Sheep', () => {
  const { View } = jest.requireActual('react-native');
  return {
    Sheep: (props: SheepProps) => {
      mockSheep[props.view.testID] = props;
      return <View testID={props.view.testID} accessibilityLabel={props.view.label} />;
    },
  };
});

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const metrics = {
  frame: { x: 0, y: 0, width: 375, height: 667 },
  insets: { top: 20, left: 0, right: 0, bottom: 0 },
};

let root: Root;
let clock = 0;

function queryTestID(id: string): TestInstance[] {
  return root.container.queryAll((n) => n.props.testID === id);
}

function byTestID(id: string): TestInstance {
  const found = queryTestID(id);
  if (found.length === 0) throw new Error(`no element with testID ${id}`);
  return found[0];
}

const label = (id: string): string => byTestID(id).props.accessibilityLabel;
const textOf = (id: string): string => String(byTestID(id).children.join(''));
const disabled = (id: string): boolean => byTestID(id).props.accessibilityState?.disabled === true;

/** Every cell and sheep label on the board, to show a tap changed nothing. */
function boardLabels(): string[] {
  return root.container
    .queryAll((n) => typeof n.props.testID === 'string' && /^(cell|sheep)-/.test(n.props.testID))
    .map((n) => `${n.props.testID}=${n.props.accessibilityLabel}`);
}

// TouchEventType values from RNGH: DOWN 1, MOVE 2, UP 3, CANCEL 4.
const TOUCHES_DOWN = 1;
const TOUCHES_MOVE = 2;
const TOUCHES_UP = 3;
const TOUCHES_CANCEL = 4;

/** The paddock's window offset on the iPhone SE (spike G3). */
const OFFSET = { x: 16, y: 147 };

/** A finger at paddock point (x, y). */
function finger(id: number, x: number, y: number): TouchData {
  return { id, x, y, absoluteX: x + OFFSET.x, absoluteY: y + OFFSET.y };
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

type P = [number, number];

/** One finger: down at `from` at the current clock, up at `to` `heldMs` later. */
function gesture(from: P, to: P, heldMs: number) {
  const pan = createGestureController(capturedPan!);
  const a = finger(0, from[0], from[1]);
  const b = finger(0, to[0], to[1]);
  act(() => {
    touches(TOUCHES_DOWN, [a], [a]);
    pan.begin();
    clock += heldMs;
    touches(TOUCHES_MOVE, [b], [b]);
    touches(TOUCHES_UP, [b], [b]);
    pan.fail();
  });
  clock += 1000;
}

const tap = (at: P) => gesture(at, at, 50);

const VECTOR = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] } as const;

/** A one-finger swipe of `dist` pt (default 40) starting at `from`, held 150 ms. */
function swipe(from: P, dir: keyof typeof VECTOR, dist = 40) {
  const [dx, dy] = VECTOR[dir];
  gesture(from, [from[0] + dx * dist, from[1] + dy * dist], 150);
}

function endRun() {
  const running = Object.values(mockSheep).find((s) => s.run !== null);
  if (!running) throw new Error('no run to end');
  act(() => running.onRunEnd(running.run!.id));
}

/** Mount-only prop: these tests never clear the field. */
const stubOnClear = (moves: number): ClearOutcome => {
  throw new Error(`unexpected clear in ${moves} moves`);
};

function tree(id: string, active: boolean) {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider initialMetrics={metrics}>
        <FieldScreen
          level={levelById(id)}
          index={levelIndex(id)}
          best={undefined}
          onClear={stubOnClear}
          onOpenFields={() => {}}
          active={active}
        />
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

function mount(id: string) {
  act(() => root.render(tree(id, true)));
  act(() => {
    byTestID('paddock').props.onLayout({
      nativeEvent: { layout: { x: 0, y: 0, width: 375, height: 400 } },
    });
  });
}

// Field 6 cell centres (column, row 0-based): x = 37.5 + 60c, y = 50 + 60r.
const f6 = (c: number, r: number): P => [37.5 + 60 * c, 50 + 60 * r];
const F6_SHEEP_0 = f6(1, 4);
const F6_SHEEP_1 = f6(2, 5);
const F6_GRASS = f6(3, 2);
const F6_ROCK = f6(1, 0);
// Field 8: x = 55 + 53c, y = 41 + 53r.
const f8 = (c: number, r: number): P => [55 + 53 * c, 41 + 53 * r];
const F8_SHEEP_1 = f8(4, 3);

const S0_START_SELECTED = 'Sheep 1, selected, column 2, row 5';
const S0_START = 'Sheep 1, column 2, row 5';
const S1_START = 'Sheep 2, column 3, row 6';
const S1_START_SELECTED = 'Sheep 2, selected, column 3, row 6';

beforeEach(() => {
  capturedPan = null;
  for (const k of Object.keys(mockSheep)) delete mockSheep[k];
  clock = 1000;
  jest.spyOn(performance, 'now').mockImplementation(() => clock);
  root = createRoot({ textComponentTypes: ['Text', 'RCTText'] });
});

afterEach(() => {
  act(() => root.unmount());
  jest.restoreAllMocks();
});

describe('FieldScreen two-sheep selection (field 6)', () => {
  it('opens with sheep 0 selected (AC2)', () => {
    mount('field-06');
    expect(label('sheep-0')).toBe(S0_START_SELECTED);
    expect(label('sheep-1')).toBe(S1_START);
  });

  it('a tap on the unselected sheep selects it, with no move (AC3)', () => {
    mount('field-06');
    const cellsBefore = boardLabels().filter((l) => l.startsWith('cell-'));
    tap(F6_SHEEP_1);
    expect(label('sheep-1')).toBe(S1_START_SELECTED);
    expect(label('sheep-0')).toBe(S0_START);
    expect(textOf('moves-count')).toBe('0');
    expect(boardLabels().filter((l) => l.startsWith('cell-'))).toEqual(cellsBefore);
    expect(disabled('undo-button')).toBe(true);
    expect(disabled('restart-button')).toBe(true);
    expect(Object.values(mockSheep).every((s) => s.run === null)).toBe(true);
  });

  it('taps on grass, a rock, the fence and the empty paddock change nothing (AC5)', () => {
    mount('field-06');
    const before = boardLabels();
    tap(F6_GRASS);
    tap(F6_ROCK);
    // Below sheep 1 (bottom row): the fence (grid ends at y 380, fence to 386) and
    // the empty paddock under the board.
    tap([F6_SHEEP_1[0], 383]);
    tap([F6_SHEEP_1[0], 395]);
    // Beside the board, left of the grid (x < 7.5) on sheep 0's row.
    tap([3, F6_SHEEP_0[1]]);
    expect(boardLabels()).toEqual(before);
    expect(label('sheep-0')).toBe(S0_START_SELECTED);
    expect(textOf('moves-count')).toBe('0');
  });

  it('a swipe from grass moves the selected sheep and keeps the selection (AC6)', () => {
    mount('field-06');
    tap(F6_SHEEP_1);
    swipe(F6_GRASS, 'right');
    // Sheep 1 runs right from column 3 to the rock at column 6: stops on column 5.
    expect(textOf('moves-count')).toBe('1');
    expect(label('sheep-1')).toBe('Sheep 2, selected, column 5, row 6');
    expect(label('sheep-0')).toBe(S0_START);
    expect(mockSheep['sheep-1'].run).not.toBeNull();
  });

  it('after 0R 0U, a swipe up starting on sheep 1 moves and selects it (AC7)', () => {
    mount('field-06');
    swipe(F6_GRASS, 'right');
    endRun();
    swipe(F6_GRASS, 'up');
    endRun();
    expect(label('sheep-0')).toBe('Sheep 1, selected, column 6, row 1');
    swipe(F6_SHEEP_1, 'up');
    expect(label('sheep-1')).toBe('Sheep 2, selected, column 3, row 1');
    expect(label('sheep-0')).toBe('Sheep 1, column 6, row 1');
    expect(textOf('moves-count')).toBe('3');
  });

  it('starting on sheep 1: 15.9 pt selects it with no move, 16 pt moves it (AC9)', () => {
    mount('field-06');
    swipe(F6_SHEEP_1, 'left', 15.9);
    expect(label('sheep-1')).toBe(S1_START_SELECTED);
    expect(textOf('moves-count')).toBe('0');
    swipe(F6_SHEEP_1, 'left', 16);
    expect(label('sheep-1')).toBe('Sheep 2, selected, column 1, row 6');
    expect(textOf('moves-count')).toBe('1');
  });
});

describe('FieldScreen per-finger input on field 6 (#6)', () => {
  it('F2: a thumb swipe from sheep 1 moves it while a finger rests on grass; the resting finger then does nothing (AC10, AC12)', () => {
    mount('field-06');
    const pan = createGestureController(capturedPan!);
    const rest = finger(0, ...F6_GRASS);
    const thumbDown = finger(1, ...F6_SHEEP_1);
    const thumbUp = finger(1, F6_SHEEP_1[0], F6_SHEEP_1[1] - 20);
    act(() => {
      touches(TOUCHES_DOWN, [rest], [rest]);
      pan.begin();
      clock += 100;
      touches(TOUCHES_DOWN, [thumbDown], [rest, thumbDown]);
      clock += 100;
      touches(TOUCHES_MOVE, [thumbUp], [rest, thumbUp]);
      touches(TOUCHES_UP, [thumbUp], [rest, thumbUp]);
    });
    // The thumb's own 20 pt swipe moved sheep 1 while the resting finger is down.
    expect(textOf('moves-count')).toBe('1');
    expect(label('sheep-1')).toBe('Sheep 2, selected, column 3, row 1');
    expect(label('sheep-0')).toBe(S0_START);
    endRun();

    // The resting finger lifts 800 ms after its touch-down, where it landed.
    act(() => {
      clock += 600;
      touches(TOUCHES_UP, [rest], [rest]);
      pan.fail();
    });
    expect(textOf('moves-count')).toBe('1');
    expect(label('sheep-1')).toBe('Sheep 2, selected, column 3, row 1');
    expect(Object.values(mockSheep).every((s) => s.run === null)).toBe(true);
  });

  it('P1: two thumb swipes during one hold make two moves, the second buffered until the run ends (AC11)', () => {
    mount('field-06');
    const pan = createGestureController(capturedPan!);
    const rest = finger(0, ...F6_ROCK);
    const t1 = finger(1, ...F6_SHEEP_1);
    const t1Up = finger(1, F6_SHEEP_1[0], F6_SHEEP_1[1] - 40);
    // The second thumb swipe starts on grass, so it goes to the selected sheep (1).
    const t2 = finger(2, ...F6_GRASS);
    const t2Up = finger(2, F6_GRASS[0] + 40, F6_GRASS[1]);
    act(() => {
      touches(TOUCHES_DOWN, [rest], [rest]);
      pan.begin();
      clock += 100;
      touches(TOUCHES_DOWN, [t1], [rest, t1]);
      clock += 100;
      touches(TOUCHES_MOVE, [t1Up], [rest, t1Up]);
      touches(TOUCHES_UP, [t1Up], [rest, t1Up]);
    });
    expect(textOf('moves-count')).toBe('1');
    expect(label('sheep-1')).toBe('Sheep 2, selected, column 3, row 1');
    act(() => {
      clock += 100;
      touches(TOUCHES_DOWN, [t2], [rest, t2]);
      clock += 100;
      touches(TOUCHES_MOVE, [t2Up], [rest, t2Up]);
      touches(TOUCHES_UP, [t2Up], [rest, t2Up]);
    });
    // Buffered behind the first run: nothing more yet.
    expect(textOf('moves-count')).toBe('1');
    endRun();
    // From column 3, row 1 right: column 4 is bare, column 5 a rock.
    expect(textOf('moves-count')).toBe('2');
    expect(label('sheep-1')).toBe('Sheep 2, selected, column 4, row 1');
    act(() => {
      clock += 100;
      touches(TOUCHES_UP, [rest], [rest]);
      pan.fail();
    });
    expect(textOf('moves-count')).toBe('2');
  });

  // Issue #15: one TOUCHES_UP can carry several fingers. onTouchesUp resolves
  // each against the session as the previous ones left it, so a tap on sheep 2
  // and a swipe on grass lifting together act in order: the tap selects sheep
  // 2, then the swipe moves it. Both sheep can move right, so resolving the
  // swipe against the pre-tap session (sheep 1 selected) would move sheep 1.
  it('a tap on sheep 2 and a swipe on grass lifting in one event: the swipe moves sheep 2', () => {
    mount('field-06');
    const pan = createGestureController(capturedPan!);
    const tapDown = finger(0, ...F6_SHEEP_1);
    const swipeDown = finger(1, ...F6_GRASS);
    const swipeUp = finger(1, F6_GRASS[0] + 40, F6_GRASS[1]);
    act(() => {
      touches(TOUCHES_DOWN, [tapDown], [tapDown]);
      pan.begin();
      clock += 20;
      touches(TOUCHES_DOWN, [swipeDown], [tapDown, swipeDown]);
      clock += 100;
      touches(TOUCHES_MOVE, [swipeUp], [tapDown, swipeUp]);
      // Both lift together, the tap first.
      touches(TOUCHES_UP, [tapDown, swipeUp], [tapDown, swipeUp]);
      pan.fail();
    });
    // Sheep 2 runs right from column 3 to the rock at column 6: stops on column 5.
    expect(textOf('moves-count')).toBe('1');
    expect(label('sheep-1')).toBe('Sheep 2, selected, column 5, row 6');
    expect(label('sheep-0')).toBe(S0_START);
    expect(mockSheep['sheep-1'].run).not.toBeNull();
    expect(mockSheep['sheep-0'].run).toBeNull();
    endRun();
    expect(textOf('moves-count')).toBe('1');
    expect(label('sheep-1')).toBe('Sheep 2, selected, column 5, row 6');
    expect(label('sheep-0')).toBe(S0_START);
  });

  it('a finger resting on sheep 1 and lifted after 800 ms under 16 pt selects nothing (AC12)', () => {
    mount('field-06');
    gesture(F6_SHEEP_1, [F6_SHEEP_1[0] + 5, F6_SHEEP_1[1]], 800);
    expect(label('sheep-0')).toBe(S0_START_SELECTED);
    expect(label('sheep-1')).toBe(S1_START);
    expect(textOf('moves-count')).toBe('0');
  });

  it('a touch cancel mid-swipe on sheep 1 dispatches nothing; the next gesture starts fresh (AC25)', () => {
    mount('field-06');
    const pan = createGestureController(capturedPan!);
    const down = finger(0, ...F6_SHEEP_1);
    const moved = finger(0, F6_SHEEP_1[0] - 30, F6_SHEEP_1[1]);
    act(() => {
      touches(TOUCHES_DOWN, [down], [down]);
      pan.begin();
      clock += 100;
      touches(TOUCHES_MOVE, [moved], [moved]);
      touches(TOUCHES_CANCEL, [moved], [moved]);
      pan.cancel();
    });
    expect(textOf('moves-count')).toBe('0');
    expect(label('sheep-0')).toBe(S0_START_SELECTED);
    expect(label('sheep-1')).toBe(S1_START);

    // A new gesture with the same id, from grass: measured from its own touch-down,
    // it moves the selected sheep 0 right (column 2 to 6 on row 5).
    clock += 1000;
    swipe(F6_GRASS, 'right');
    expect(textOf('moves-count')).toBe('1');
    expect(label('sheep-0')).toBe('Sheep 1, selected, column 6, row 5');
    expect(label('sheep-1')).toBe(S1_START);
  });

  it('with active={false} a tap does not select; back to active the selection is unchanged (AC17)', () => {
    mount('field-06');
    act(() => root.render(tree('field-06', false)));
    tap(F6_SHEEP_1);
    expect(label('sheep-0')).toBe(S0_START_SELECTED);
    expect(label('sheep-1')).toBe(S1_START);
    act(() => root.render(tree('field-06', true)));
    expect(label('sheep-0')).toBe(S0_START_SELECTED);
    expect(label('sheep-1')).toBe(S1_START);
    // And taps work again once active.
    tap(F6_SHEEP_1);
    expect(label('sheep-1')).toBe(S1_START_SELECTED);
  });

  it("the sheep's onSelect (accessibility activate) selects it (AC23)", () => {
    mount('field-06');
    expect(typeof mockSheep['sheep-1'].onSelect).toBe('function');
    act(() => mockSheep['sheep-1'].onSelect!(1));
    expect(label('sheep-1')).toBe(S1_START_SELECTED);
    expect(label('sheep-0')).toBe(S0_START);
    expect(textOf('moves-count')).toBe('0');
  });
});

describe('FieldScreen taps on field 8 obstacles (AC5)', () => {
  it('taps on a flowerbed and mud change nothing; a tap on sheep 1 still selects', () => {
    mount('field-08');
    const before = boardLabels();
    expect(label('sheep-0')).toBe('Sheep 1, selected, column 5, row 3');
    tap(f8(2, 4)); // flowerbed
    tap(f8(3, 1)); // mud
    expect(boardLabels()).toEqual(before);
    expect(textOf('field-hint')).toBe(levelById('field-08').hint);
    // Positive control: the same geometry hits sheep 1.
    tap(F8_SHEEP_1);
    expect(label('sheep-1')).toBe('Sheep 2, selected, column 5, row 4');
  });
});

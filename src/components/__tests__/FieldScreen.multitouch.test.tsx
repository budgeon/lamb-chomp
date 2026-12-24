/// <reference types="jest" />
/**
 * Regression test: a second finger landing mid-swipe must not misdirect the swipe.
 *
 * React Native Gesture Handler reports a handler's `absoluteX/absoluteY` as the
 * centroid of all pointers (iOS: UIKit `locationInView:`; Android:
 * `lastAbsolutePositionX` averages every pointer). FieldScreen once measured the swipe
 * from the pan's `onBegin` position to its `onDeactivate` position, so a second pointer
 * moved the end point toward itself. The paddock gesture is now a Manual gesture that
 * never activates, and every finger is its own gesture (#6): measured by touch id from
 * its own touch-down to its own lift, and classified when it lifts.
 *
 * What this models: the real FieldScreen and the real RNGH v3 `useManualGesture`
 * callback pipeline. Each case sends the per-finger touch events the native handler
 * sends (`onTouchesDown/Move/Up/Cancel`) through the gesture's real JS event handler
 * (RNGH's controller has no touch-event method, hence `touches()` below), plus the
 * state events RNGH's Jest controller drives: BEGAN on the first touch, then FAILED
 * after the last finger lifts (FieldScreen fails the never-activated Manual handler
 * through GestureStateManager, which is stubbed here), or CANCELLED. FieldScreen
 * reads no position from state events, so they carry none.
 * What it cannot model: the native recognizer itself (real pointer timing, the exact
 * order of touch and state events). That order is checked on the device (spike G5).
 */
import 'react-native-gesture-handler/jestSetup';

import { act } from 'react';
import { createRoot } from 'test-renderer';
import type { Root, TestInstance } from 'test-renderer';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import type { TouchData, useManualGesture as UseManualGesture } from 'react-native-gesture-handler';
import { createGestureController } from 'react-native-gesture-handler/jest-utils';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { LEVELS } from '../../game';
import type { ClearOutcome } from '../../play/progress';
import { FieldScreen } from '../FieldScreen';

// Capture the paddock gesture FieldScreen creates, without changing it. FieldScreen
// fails the gesture through GestureStateManager once no finger is down (the native
// Manual handler never ends on its own, spike G5). Jest has no native state setter,
// so the call is recorded here; the test sends the FAILED state itself (`pan.fail()`).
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

// The sheep's run animation (Reanimated) is not under test. Replace it with a plain
// view that keeps the committed position in its accessibility label.
// The finish's Jest stand-in (Reduce Motion on by default: the card shows at once).
jest.mock('../Finish');
jest.mock('../TilePops');
jest.mock('../Sheep', () => {
  const { View } = jest.requireActual('react-native');
  return {
    Sheep: ({ view }: { view: { testID: string; label: string } }) => (
      <View testID={view.testID} accessibilityLabel={view.label} />
    ),
  };
});

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const metrics = {
  frame: { x: 0, y: 0, width: 375, height: 667 },
  insets: { top: 20, left: 0, right: 0, bottom: 0 },
};

let root: Root;

function byTestID(id: string): TestInstance {
  const found = root.container.queryAll((n) => n.props.testID === id);
  if (found.length === 0) throw new Error(`no element with testID ${id}`);
  return found[0];
}

function sheepLabel(): string {
  return byTestID('sheep-0').props.accessibilityLabel;
}

function textOf(id: string): string {
  return String(byTestID(id).children.join(''));
}

// TouchEventType values from RNGH: DOWN 1, MOVE 2, UP 3, CANCEL 4.
const TOUCHES_DOWN = 1;
const TOUCHES_MOVE = 2;
const TOUCHES_UP = 3;
const TOUCHES_CANCEL = 4;

function finger(id: number, absoluteX: number, absoluteY: number): TouchData {
  return { id, x: absoluteX, y: absoluteY, absoluteX, absoluteY };
}

// Sends one native touch event (the shape RNGH's native side emits) to the paddock
// gesture's JS event handler, which routes it to onTouchesDown/Move/Up/Cancel.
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

/** Mount-only prop: these tests never clear the field. */
const stubOnClear = (moves: number): ClearOutcome => {
  throw new Error(`unexpected clear in ${moves} moves`);
};

beforeEach(() => {
  capturedPan = null;
  root = createRoot({ textComponentTypes: ['Text', 'RCTText'] });
  act(() => {
    root.render(
      <GestureHandlerRootView style={{ flex: 1 }}>
        <SafeAreaProvider initialMetrics={metrics}>
          <FieldScreen
            level={LEVELS[0]}
            index={0}
            best={undefined}
            onClear={stubOnClear}
            onOpenFields={() => {}}
          />
        </SafeAreaProvider>
      </GestureHandlerRootView>,
    );
  });
  // Give the paddock a size so the board (and the sheep's label) render.
  act(() => {
    byTestID('paddock').props.onLayout({
      nativeEvent: { layout: { x: 0, y: 0, width: 375, height: 400 } },
    });
  });
});

afterEach(() => {
  act(() => root.unmount());
});

// Field 1: the sheep starts on column 4, row 3. Right runs it to column 5;
// down would run it to row 5 ('Sheep, column 4, row 5').
const START = 'Sheep, column 4, row 3';
const AFTER_RIGHT = 'Sheep, column 5, row 3';
const AFTER_DOWN = 'Sheep, column 4, row 5';

describe('FieldScreen paddock gesture with a second pointer', () => {
  it('control: a one-finger 40 pt right swipe moves the sheep right', () => {
    expect(sheepLabel()).toBe(START);
    const pan = createGestureController(capturedPan!);
    act(() => {
      touches(TOUCHES_DOWN, [finger(0, 200, 400)], [finger(0, 200, 400)]);
      pan.begin();
      touches(TOUCHES_MOVE, [finger(0, 216, 400)], [finger(0, 216, 400)]);
      touches(TOUCHES_MOVE, [finger(0, 240, 400)], [finger(0, 240, 400)]);
      touches(TOUCHES_UP, [finger(0, 240, 400)], [finger(0, 240, 400)]);
      pan.fail();
    });
    expect(textOf('moves-count')).toBe('1');
    expect(sheepLabel()).toBe(AFTER_RIGHT);
  });

  it('a second finger landing 200 pt below mid-swipe does not turn a right swipe into down', () => {
    expect(sheepLabel()).toBe(START);
    const pan = createGestureController(capturedPan!);
    act(() => {
      // Finger 1 touches down and swipes 40 pt right.
      touches(TOUCHES_DOWN, [finger(0, 200, 400)], [finger(0, 200, 400)]);
      pan.begin();
      touches(TOUCHES_MOVE, [finger(0, 216, 400)], [finger(0, 216, 400)]);
      touches(TOUCHES_MOVE, [finger(0, 240, 400)], [finger(0, 240, 400)]);
      // Finger 2 lands at (200, 600); it never moves, so it is a tap (nothing on a
      // one-sheep field).
      touches(TOUCHES_DOWN, [finger(1, 200, 600)], [finger(0, 240, 400), finger(1, 200, 600)]);
      // Both fingers lift together.
      touches(
        TOUCHES_UP,
        [finger(0, 240, 400), finger(1, 200, 600)],
        [finger(0, 240, 400), finger(1, 200, 600)],
      );
      pan.fail();
    });
    // Finger 1 swiped right, so the sheep should have run right.
    expect(sheepLabel()).toBe(AFTER_RIGHT);
  });

  it('finger 1 lifting first while finger 2 stays down still swipes right', () => {
    const pan = createGestureController(capturedPan!);
    act(() => {
      touches(TOUCHES_DOWN, [finger(0, 200, 400)], [finger(0, 200, 400)]);
      pan.begin();
      touches(TOUCHES_MOVE, [finger(0, 216, 400)], [finger(0, 216, 400)]);
      touches(TOUCHES_MOVE, [finger(0, 240, 400)], [finger(0, 240, 400)]);
      touches(TOUCHES_DOWN, [finger(1, 200, 600)], [finger(0, 240, 400), finger(1, 200, 600)]);
      // Finger 1 lifts: its own 40 pt right swipe moves the sheep at once.
      touches(TOUCHES_UP, [finger(0, 240, 400)], [finger(0, 240, 400), finger(1, 200, 600)]);
      // Finger 2 then swipes 40 pt down: its own swipe, buffered behind the run
      // (the mocked Sheep never ends it), so the committed position stays right.
      touches(TOUCHES_MOVE, [finger(1, 200, 640)], [finger(1, 200, 640)]);
      touches(TOUCHES_UP, [finger(1, 200, 640)], [finger(1, 200, 640)]);
      pan.fail();
    });
    expect(sheepLabel()).toBe(AFTER_RIGHT);
  });

  it('a later finger reusing finger 1\'s id after it lifted does not move the end point', () => {
    const pan = createGestureController(capturedPan!);
    act(() => {
      touches(TOUCHES_DOWN, [finger(0, 200, 400)], [finger(0, 200, 400)]);
      pan.begin();
      touches(TOUCHES_MOVE, [finger(0, 216, 400)], [finger(0, 216, 400)]);
      touches(TOUCHES_MOVE, [finger(0, 240, 400)], [finger(0, 240, 400)]);
      touches(TOUCHES_DOWN, [finger(1, 200, 600)], [finger(0, 240, 400), finger(1, 200, 600)]);
      touches(TOUCHES_UP, [finger(0, 240, 400)], [finger(0, 240, 400), finger(1, 200, 600)]);
      // A new finger lands far below and gets id 0 again (Android reuses pointer ids).
      // It is a fresh track: its 20 pt down swipe is its own, buffered behind the run.
      touches(TOUCHES_DOWN, [finger(0, 240, 700)], [finger(1, 200, 600), finger(0, 240, 700)]);
      touches(TOUCHES_MOVE, [finger(0, 240, 720)], [finger(1, 200, 600), finger(0, 240, 720)]);
      touches(
        TOUCHES_UP,
        [finger(1, 200, 600), finger(0, 240, 720)],
        [finger(1, 200, 600), finger(0, 240, 720)],
      );
      pan.fail();
    });
    expect(sheepLabel()).toBe(AFTER_RIGHT);
  });

  it('a finger already resting on the paddock does not capture a thumb swipe', () => {
    const pan = createGestureController(capturedPan!);
    act(() => {
      // Finger 0 rests at (200, 600) first and never moves.
      touches(TOUCHES_DOWN, [finger(0, 200, 600)], [finger(0, 200, 600)]);
      pan.begin();
      // The thumb (finger 1) lands at (200, 400) and swipes 40 pt right.
      touches(TOUCHES_DOWN, [finger(1, 200, 400)], [finger(0, 200, 600), finger(1, 200, 400)]);
      touches(TOUCHES_MOVE, [finger(1, 240, 400)], [finger(0, 200, 600), finger(1, 240, 400)]);
      touches(
        TOUCHES_UP,
        [finger(0, 200, 600), finger(1, 240, 400)],
        [finger(0, 200, 600), finger(1, 240, 400)],
      );
      pan.fail();
    });
    expect(textOf('moves-count')).toBe('1');
    expect(sheepLabel()).toBe(AFTER_RIGHT);
  });

  it('two fingers landing in one event, still one listed first, swipes with the moving one', () => {
    const pan = createGestureController(capturedPan!);
    act(() => {
      // Both land in the same touch-down event; changedTouches[0] is the still one.
      touches(
        TOUCHES_DOWN,
        [finger(0, 200, 600), finger(1, 200, 400)],
        [finger(0, 200, 600), finger(1, 200, 400)],
      );
      pan.begin();
      touches(TOUCHES_MOVE, [finger(1, 240, 400)], [finger(0, 200, 600), finger(1, 240, 400)]);
      touches(
        TOUCHES_UP,
        [finger(0, 200, 600), finger(1, 240, 400)],
        [finger(0, 200, 600), finger(1, 240, 400)],
      );
      pan.fail();
    });
    expect(textOf('moves-count')).toBe('1');
    expect(sheepLabel()).toBe(AFTER_RIGHT);
  });

  it('a cancelled gesture dispatches nothing, and the next swipe starts fresh', () => {
    const pan = createGestureController(capturedPan!);
    act(() => {
      touches(TOUCHES_DOWN, [finger(0, 200, 400)], [finger(0, 200, 400)]);
      pan.begin();
      touches(TOUCHES_MOVE, [finger(0, 240, 400)], [finger(0, 240, 400)]);
      // The native pointer tracker cancels every tracked finger before the state.
      touches(TOUCHES_CANCEL, [finger(0, 240, 400)], [finger(0, 240, 400)]);
      pan.cancel();
    });
    expect(textOf('moves-count')).toBe('0');
    expect(sheepLabel()).toBe(START);

    // A new one-finger down swipe with a different id must be measured on its own,
    // not from the cancelled gesture's leftover finger (which had moved right).
    act(() => {
      touches(TOUCHES_DOWN, [finger(5, 100, 300)], [finger(5, 100, 300)]);
      pan.begin();
      touches(TOUCHES_MOVE, [finger(5, 100, 340)], [finger(5, 100, 340)]);
      touches(TOUCHES_UP, [finger(5, 100, 340)], [finger(5, 100, 340)]);
      pan.fail();
    });
    expect(textOf('moves-count')).toBe('1');
    expect(sheepLabel()).toBe(AFTER_DOWN);
  });

  it('the gesture is failed once no finger is down, not while one still rests', () => {
    const pan = createGestureController(capturedPan!);
    mockGestureStateManager.fail.mockClear();
    act(() => {
      // Finger 0 rests; the thumb (finger 1) swipes 40 pt right and lifts.
      touches(TOUCHES_DOWN, [finger(0, 200, 600)], [finger(0, 200, 600)]);
      pan.begin();
      touches(TOUCHES_DOWN, [finger(1, 200, 400)], [finger(0, 200, 600), finger(1, 200, 400)]);
      touches(TOUCHES_MOVE, [finger(1, 240, 400)], [finger(0, 200, 600), finger(1, 240, 400)]);
      touches(TOUCHES_UP, [finger(1, 240, 400)], [finger(0, 200, 600), finger(1, 240, 400)]);
    });
    expect(textOf('moves-count')).toBe('1');
    expect(mockGestureStateManager.fail).not.toHaveBeenCalled();
    act(() => {
      touches(TOUCHES_UP, [finger(0, 200, 600)], [finger(0, 200, 600)]);
      pan.fail();
    });
    expect(mockGestureStateManager.fail).toHaveBeenCalledTimes(1);
    expect(mockGestureStateManager.fail).toHaveBeenCalledWith(capturedPan!.handlerTag);

    // A cancelled last finger ends the gesture too.
    mockGestureStateManager.fail.mockClear();
    act(() => {
      touches(TOUCHES_DOWN, [finger(2, 100, 300)], [finger(2, 100, 300)]);
      pan.begin();
      touches(TOUCHES_CANCEL, [finger(2, 100, 300)], [finger(2, 100, 300)]);
      pan.fail();
    });
    expect(mockGestureStateManager.fail).toHaveBeenCalledTimes(1);
    expect(textOf('moves-count')).toBe('1');
  });
});

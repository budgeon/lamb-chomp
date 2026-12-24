/// <reference types="jest" />
/**
 * The Undo / Restart bar and the flowerbed fail message (layout A).
 *
 * What this models: the real FieldScreen, the real session reducer and the real
 * RNGH v3 `useManualGesture` callback pipeline, driven by RNGH's Jest controller plus
 * the per-finger touch events (same setup as FieldScreen.multitouch.test.tsx).
 * Buttons are pressed through the host view's `onClick`, the Pressability handler
 * an accessibility activation goes through; it honours `disabled` like a tap does.
 * What it cannot model: the run animation (Sheep is replaced by a plain view that
 * records the run it was given, so a test ends the run by hand), the native touch
 * system and real layout.
 */
import 'react-native-gesture-handler/jestSetup';

import { act } from 'react';
import { Dimensions, StyleSheet } from 'react-native';
import type { ImageStyle, TextStyle } from 'react-native';
import { createRoot } from 'test-renderer';
import type { Root, TestInstance } from 'test-renderer';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import type { TouchData, useManualGesture as UseManualGesture } from 'react-native-gesture-handler';
import { createGestureController } from 'react-native-gesture-handler/jest-utils';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { LEVELS } from '../../game';
import type { Dir, Level } from '../../game';
import { levelById, levelIndex } from '../../game/__testutils__/levels';
import type { ClearOutcome, FieldBest } from '../../play/progress';
import type { Run } from '../../play/session';
import { headerRows, textScale } from '../../play/textLayout';
import { INK_FAMILY } from '../../theme/inkFamily';
import { panelInk } from '../../theme/palette';
import { panelBehind, uiPart } from '../__testutils__/glyphs';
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
  return new Proxy(actual, {
    get: (target, key) =>
      key === 'useManualGesture'
        ? useManualGesture
        : key === 'GestureStateManager'
          ? mockGestureStateManager
          : target[key],
  });
});

// The latest props Board gave sheep 0: its run (null when idle) and the end callback.
const mockSheep: { run: Run | null; onRunEnd: ((id: number) => void) | null } = {
  run: null,
  onRunEnd: null,
};
// The finish's Jest stand-in (Reduce Motion on by default: the card shows at once).
jest.mock('../Finish');
jest.mock('../TilePops');
jest.mock('../Sheep', () => {
  const { View } = jest.requireActual('react-native');
  return {
    Sheep: ({
      view,
      run,
      onRunEnd,
    }: {
      view: { testID: string; label: string };
      run: Run | null;
      onRunEnd: (id: number) => void;
    }) => {
      if (view.testID === 'sheep-0') {
        mockSheep.run = run;
        mockSheep.onRunEnd = onRunEnd;
      }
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
const flatStyle = (id: string) => StyleSheet.flatten(byTestID(id).props.style);
/** The first view under a button that holds text of its own. */
const textIn = (id: string): TestInstance =>
  byTestID(id).queryAll((n) => n.children.length > 0 && n.children.every((c) => typeof c === 'string'))[0];
/** The variant of the panel drawn behind a button's text. */
const variantOf = (id: string) => panelBehind(textIn(id)).variant;

// TouchEventType values from RNGH: DOWN 1, MOVE 2, UP 3.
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

/** A one-finger 40 pt swipe on the paddock (copied from the multitouch test's control case). */
function swipe(dir: Dir) {
  const [dx, dy] = VECTOR[dir];
  const pan = createGestureController(capturedPan!);
  const at = (d: number) => finger(0, 200 + dx * d, 300 + dy * d);
  act(() => {
    touches(TOUCHES_DOWN, [at(0)], [at(0)]);
    pan.begin();
    touches(TOUCHES_MOVE, [at(16)], [at(16)]);
    touches(TOUCHES_MOVE, [at(40)], [at(40)]);
    touches(TOUCHES_UP, [at(40)], [at(40)]);
    pan.fail();
  });
}

/** Ends the run sheep 0 is playing, as Sheep's animation callback would. */
function endRun() {
  const run = mockSheep.run;
  if (!run) throw new Error('no run to end');
  act(() => mockSheep.onRunEnd!(run.id));
}

/** Activates a button the way Pressability handles a click (target is the button itself). */
function press(id: string) {
  const host = byTestID(id);
  act(() => host.props.onClick({ currentTarget: host, target: host, nativeEvent: {} }));
}

/**
 * Both halves of "disabled": what VoiceOver and Maestro read (`accessibilityState`)
 * and whether Pressability ignores presses (its config's `disabled`, read through
 * React Native's test-only hook on the host view).
 */
function expectDisabled(id: string, disabled: boolean) {
  const host = byTestID(id);
  expect(host.props.accessibilityState?.disabled === true).toBe(disabled);
  const config = host.props.onStartShouldSetResponder.testOnly_pressabilityConfig();
  expect(config.disabled === true).toBe(disabled);
}

/** Mount-only prop: these tests never clear the field. */
const stubOnClear = (moves: number): ClearOutcome => {
  throw new Error(`unexpected clear in ${moves} moves`);
};

function mount(level: Level, index: number, best?: FieldBest) {
  act(() => {
    root.render(
      <GestureHandlerRootView style={{ flex: 1 }}>
        <SafeAreaProvider initialMetrics={metrics}>
          <FieldScreen
            level={level}
            index={index}
            best={best}
            onClear={stubOnClear}
            onOpenFields={() => {}}
          />
        </SafeAreaProvider>
      </GestureHandlerRootView>,
    );
  });
  act(() => {
    byTestID('paddock').props.onLayout({
      nativeEvent: { layout: { x: 0, y: 0, width: 375, height: 400 } },
    });
  });
}

beforeEach(() => {
  capturedPan = null;
  mockSheep.run = null;
  mockSheep.onRunEnd = null;
  root = createRoot({ textComponentTypes: ['Text', 'RCTText'] });
});

afterEach(() => {
  act(() => root.unmount());
});

describe('FieldScreen controls', () => {
  it('AC10: Undo and Restart are disabled at launch, enabled after a move; Undo steps back; Restart disables both', () => {
    mount(LEVELS[0], 0);
    expectDisabled('undo-button', true);
    expectDisabled('restart-button', true);
    expect(byTestID('undo-button').props.accessibilityRole).toBe('button');
    expect(label('undo-button')).toBe('Undo');
    expect(label('restart-button')).toBe('Restart field');

    // A press on a disabled button does nothing.
    press('undo-button');
    press('restart-button');
    expect(textOf('moves-count')).toBe('0');

    swipe('up');
    endRun();
    expect(textOf('moves-count')).toBe('1');
    expectDisabled('undo-button', false);
    expectDisabled('restart-button', false);

    press('undo-button');
    expect(textOf('moves-count')).toBe('0');
    expect(label('sheep-0')).toBe('Sheep, column 4, row 3');
    expect(label('cell-3-1')).toBe('grass, column 4, row 2');
    expectDisabled('undo-button', true);
    expectDisabled('restart-button', true);

    swipe('up');
    endRun();
    expectDisabled('restart-button', false);
    press('restart-button');
    expect(textOf('moves-count')).toBe('0');
    expect(label('sheep-0')).toBe('Sheep, column 4, row 3');
    expectDisabled('undo-button', true);
    expectDisabled('restart-button', true);
  });

  it('AC4: the fail message replaces the hint only after the fatal run ends, and Undo turns primary', () => {
    mount(levelById('field-05'), levelIndex('field-05'));
    swipe('right');
    endRun();
    swipe('up');
    // The fatal move is committed but the sheep is still running into the flowerbed.
    expect(textOf('moves-count')).toBe('2');
    expect(mockSheep.run).not.toBeNull();
    expect(queryTestID('field-failed')).toHaveLength(0);
    expect(queryTestID('field-hint')).toHaveLength(1);
    expect(variantOf('undo-button')).toBe('cream');

    endRun();
    expect(queryTestID('field-failed')).toHaveLength(1);
    expect(textOf('field-failed')).toContain('Flowers trampled');
    expect(textOf('field-failed')).toContain('Undo that run or restart the field.');
    expect(queryTestID('field-hint')).toHaveLength(0);
    expect(variantOf('undo-button')).toBe('butter');
    expect(variantOf('restart-button')).toBe('cream');

    // Undo leaves the fail state: the hint is back and Undo is no longer primary.
    press('undo-button');
    expect(textOf('moves-count')).toBe('1');
    expect(queryTestID('field-failed')).toHaveLength(0);
    expect(queryTestID('field-hint')).toHaveLength(1);
    expect(variantOf('undo-button')).toBe('cream');
  });

  it('AC14: each button is at least 44 pt tall', () => {
    mount(LEVELS[0], 0);
    for (const id of ['undo-button', 'restart-button']) {
      const s = flatStyle(id);
      expect(Math.max(Number(s.height ?? 0), Number(s.minHeight ?? 0))).toBeGreaterThanOrEqual(44);
    }
  });

  it('AC15: the bar is outside the swipe area, and pressing a button mid-run never starts a run', () => {
    mount(LEVELS[0], 0);
    const paddock = byTestID('paddock');
    for (const id of ['controls', 'undo-button', 'restart-button']) {
      expect(queryTestID(id)).toHaveLength(1);
      expect(queryTestID(id, paddock)).toHaveLength(0);
    }

    swipe('up'); // the run is still going
    expect(textOf('moves-count')).toBe('1');
    expect(mockSheep.run).not.toBeNull();
    press('undo-button');
    expect(textOf('moves-count')).toBe('0');
    expect(mockSheep.run).toBeNull();
    press('restart-button');
    expect(textOf('moves-count')).toBe('0');
    expect(mockSheep.run).toBeNull();

    // The same mid-run case with Restart.
    swipe('up');
    expect(mockSheep.run).not.toBeNull();
    press('restart-button');
    expect(textOf('moves-count')).toBe('0');
    expect(mockSheep.run).toBeNull();
    expect(label('sheep-0')).toBe('Sheep, column 4, row 3');
  });
});

/**
 * Every piece of text under a view with its colour and font, a nested text on its own.
 * Colours are inherited from the text around, as React Native does.
 */
function colouredTexts(under: TestInstance): { text: string; colour: unknown; font: unknown }[] {
  const found: { text: string; colour: unknown; font: unknown }[] = [];
  const walk = (n: TestInstance, around: TextStyle) => {
    const own = { ...around, ...StyleSheet.flatten(n.props.style) };
    for (const child of n.children) {
      if (typeof child === 'string') found.push({ text: child.trim(), colour: own.color, font: own.fontFamily });
      else walk(child, own);
    }
  };
  walk(under, {});
  return found;
}

// A literal: `pageContrast.test.ts` measures this same colour on the real page, so the
// two must not drift apart.
const INK = '#1c2333';

describe('text on the dawn page (AC13)', () => {
  const colours = (id: string) => colouredTexts(byTestID(id)).map(({ colour }) => colour);

  it('the title, Field N, numbers and captions', () => {
    mount(LEVELS[0], 0);
    expect(colouredTexts(byTestID('app-root'))[0]).toMatchObject({ text: 'Lamb Chomp', colour: INK });
    expect(colouredTexts(byTestID('fields-button'))).toMatchObject([
      { text: 'Field 1', colour: INK, font: INK_FAMILY.brush },
      { text: '\u203a', colour: INK, font: INK_FAMILY.brush },
    ]);
    expect(colouredTexts(byTestID('app-root')).find(({ text }) => text === 'MOVES')).toMatchObject({
      colour: INK,
      font: INK_FAMILY.hand,
    });
    expect(colours('moves-count')).toEqual([INK]);
    expect(colours('par-value')).toEqual([INK]);
    expect(colours('par-caption')).toEqual([INK]);
  });

  it('star targets use the darkest ink, and so does the best result', () => {
    mount(LEVELS[0], 0, { stars: 2, badge: false, bestMoves: 7 });
    for (const id of ['star-targets', 'field-best']) {
      expect(colours(id).length).toBeGreaterThan(0);
      expect(new Set(colours(id))).toEqual(new Set([INK]));
    }
  });

  it('the hint, and the fail message with its first line in the heading font', () => {
    mount(levelById('field-05'), levelIndex('field-05'));
    expect(colours('field-hint')).toEqual([INK]);
    for (const dir of ['right', 'up'] as const) {
      swipe(dir);
      endRun();
    }
    expect(colouredTexts(byTestID('field-failed'))).toEqual([
      { text: 'Flowers trampled', colour: INK, font: INK_FAMILY.brush },
      { text: 'Undo that run or restart the field.', colour: INK, font: INK_FAMILY.hand },
    ]);
  });

  it('the rows are spaced as the contrast test places its text boxes', () => {
    mount(LEVELS[0], 0);
    // The row heights and text sizes are in FieldScreen.rows.test.tsx.
    expect(flatStyle('app-root')).toMatchObject({ paddingTop: metrics.insets.top + 14, gap: 10, paddingBottom: 16 });
    expect(flatStyle('fields-button').minHeight).toBe(44);
    expect(StyleSheet.flatten(byTestID('star-targets').parent!.props.style).marginTop).toBe(-6);
    expect(flatStyle('undo-button').height).toBe(48);
  });
});

describe('the star row near the fence (AC8)', () => {
  const setWindow = (width: number, fontScale: number) => {
    const window = { width, height: 667, scale: 2, fontScale };
    jest.mocked(Dimensions.get).mockReturnValue(window);
    act(() => Dimensions.set({ window, screen: window }));
  };
  const row = () => StyleSheet.flatten(byTestID('star-targets').parent!.props.style);
  /** Everything in the row's style but the lift. */
  const place = () => ({ ...row(), transform: undefined });

  beforeEach(() => {
    jest.spyOn(Dimensions, 'get').mockReturnValue({ width: 375, height: 667, scale: 2, fontScale: 1 });
  });
  afterEach(() => jest.restoreAllMocks());

  it('is drawn 2 pt higher with small text or in a narrow window, also when that changes in play', () => {
    mount(LEVELS[0], 0);
    const before = place();
    expect(row()).not.toHaveProperty('transform');
    for (const [width, size] of [[375, 0.823], [320, 1]]) {
      setWindow(width, size);
      expect(row().transform).toEqual([{ translateY: -2 }]);
      // Only the drawing moves: the row's height follows the text size, as set, and
      // nothing else in the layout changes, so the lift never moves the paddock.
      expect(place()).toEqual({ ...before, height: headerRows(textScale(width, size), 2).stars });
      setWindow(375, 1);
      expect(row()).not.toHaveProperty('transform');
    }
  });
});

describe('the buttons on the dawn page (AC14, AC15)', () => {
  /** A button's panel, icon, and icon and text colour; its size and opacity must never change. */
  function look(id: string) {
    const { height, opacity, flex } = flatStyle(id);
    expect({ height, opacity, flex }).toEqual({ height: 48, opacity: undefined, flex: 1 });
    const variant = variantOf(id);
    const [{ colour }] = colouredTexts(byTestID(id));
    // At least 4.5:1 on every pixel of the panel (`panelContrast.test.ts`).
    expect(colour).toBe(panelInk(variant));
    const [icon] = byTestID(id).queryAll((n) => uiPart(n)?.startsWith('icon-') ?? false);
    expect((StyleSheet.flatten(icon.props.style) as ImageStyle).tintColor).toBe(colour);
    return [variant, colour, uiPart(icon)];
  }
  const ENABLED = ['cream', '#1c2333'];
  const DISABLED = ['dull', '#33443f'];
  const PRIMARY = ['butter', '#1c2333'];
  const both = (undo: string[], restart: string[]) => [[...undo, 'icon-undo'], [...restart, 'icon-restart']];

  it('disabled label and panel are solid, and every state is readable', () => {
    mount(levelById('field-05'), levelIndex('field-05'));
    expectDisabled('undo-button', true);
    expect([look('undo-button'), look('restart-button')]).toEqual(both(DISABLED, DISABLED));

    swipe('right');
    endRun();
    expectDisabled('undo-button', false);
    expect([look('undo-button'), look('restart-button')]).toEqual(both(ENABLED, ENABLED));

    swipe('up');
    endRun();
    expect([look('undo-button'), look('restart-button')]).toEqual(both(PRIMARY, ENABLED));

    press('restart-button');
    expect([look('undo-button'), look('restart-button')]).toEqual(both(DISABLED, DISABLED));
  });
});

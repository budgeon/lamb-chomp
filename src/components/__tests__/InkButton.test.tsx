/// <reference types="jest" />
/**
 * The drawn button (art run 4: AC10, AC17, AC18, AC20): its look in every state, and
 * that a press changes only what is drawn. Touches go through the host view's responder
 * handlers, as React Native's own do; real ones are Maestro's.
 */
import { act } from 'react';
import { Text } from 'react-native';
import type { TestInstance } from 'test-renderer';

import { HAS_SHADOW, PANEL_SAFE, PANEL_SHADOW } from '../../play/uiArt';
import { palette } from '../../theme/palette';
import { panelBehind, textOf, uiPart } from '../__testutils__/glyphs';
import { byTestID, pictures, render, styleOf, texts, unmount } from '../__testutils__/render';
import { InkButton } from '../InkButton';
import { InkText } from '../InkText';

beforeEach(() => jest.useFakeTimers());
afterEach(() => {
  unmount();
  jest.useRealTimers();
});

const touch = (button: TestInstance) => ({
  persist() {},
  // Asked for its place on the screen, which only matters when the finger moves.
  currentTarget: { measure() {} },
  target: button,
  nativeEvent: { pageX: 10, pageY: 10, timestamp: 0, touches: [], changedTouches: [] },
});
const down = (button: TestInstance) => act(() => button.props.onResponderGrant(touch(button)));
const up = (button: TestInstance) =>
  act(() => {
    button.props.onResponderRelease(touch(button));
    jest.runAllTimers();
  });

/** What is drawn: the panel, its shadow, and how far panel and content are moved. */
function look(button: TestInstance) {
  const [text] = texts(button);
  const { variant, panel, box } = panelBehind(text);
  expect(box).toBe(button);
  const content = (button.children as TestInstance[])[1];
  return {
    variant,
    colour: styleOf(text).color,
    shadow: (panel.children as TestInstance[]).some((n) => styleOf(n).backgroundColor === PANEL_SHADOW.colour),
    moved: [panel, content].map((n) => styleOf(n).transform),
  };
}

const LOWER = [{ translateY: 2 }];

describe('pressed (AC18, AC20)', () => {
  it('panel and text are drawn 2 pt lower without the shadow; box, touch area and accessibility stay', () => {
    const onPress = jest.fn();
    const button = byTestID(
      render(
        <InkButton testID="b" text="Restart" icon="restart" accessibilityLabel="Restart field" accessibilityHint="h" hitSlop={8} onPress={onPress} style={{ flex: 1, height: 48 }} />,
      ),
      'b',
    );
    const kept = () => ({
      style: styleOf(button),
      hitSlop: button.props.hitSlop,
      accessible: button.props.accessible,
      label: button.props.accessibilityLabel,
      role: button.props.accessibilityRole,
      state: button.props.accessibilityState,
      hint: button.props.accessibilityHint,
    });
    const before = kept();
    expect(before).toMatchObject({ hitSlop: 8, accessible: true, label: 'Restart field', role: 'button', hint: 'h' });
    expect(before.style).toMatchObject({ flex: 1, height: 48, minHeight: 44 });
    expect(look(button)).toEqual({ variant: 'cream', colour: palette.pageInk, shadow: true, moved: [undefined, undefined] });

    down(button);
    expect(look(button)).toEqual({ variant: 'cream', colour: palette.pageInk, shadow: false, moved: [LOWER, LOWER] });
    expect(kept()).toEqual(before);
    expect(onPress).not.toHaveBeenCalled();

    up(button);
    expect(look(button)).toEqual({ variant: 'cream', colour: palette.pageInk, shadow: true, moved: [undefined, undefined] });
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});

describe('disabled', () => {
  it('is dull, flat and solid, and ignores presses (AC10)', () => {
    const onPress = jest.fn();
    const button = byTestID(render(<InkButton testID="b" text="Undo" icon="undo" disabled onPress={onPress} />), 'b');
    expect(look(button)).toEqual({ variant: 'dull', colour: palette.dullInk, shadow: false, moved: [undefined, undefined] });
    for (const n of [button, ...button.queryAll(() => true)]) expect(styleOf(n).opacity ?? 1).toBe(1);
    const icon = pictures(button).find((n) => uiPart(n) === 'icon-undo')!;
    expect(styleOf(icon).tintColor).toBe(palette.dullInk);
    expect(button.props.accessibilityState).toMatchObject({ disabled: true });
    expect(button.props.onStartShouldSetResponder.testOnly_pressabilityConfig().disabled).toBe(true);
    act(() => button.props.onClick({ currentTarget: button, target: button, nativeEvent: {} }));
    expect(onPress).not.toHaveBeenCalled();
  });

  it('a variant that is given stays', () => {
    const button = byTestID(render(<InkButton testID="b" text="14" disabled variant="tile-locked" />), 'b');
    expect(look(button)).toMatchObject({ variant: 'tile-locked', colour: palette.dullInk });
  });
});

it('the text stays inside the room of its panel, unless the style says otherwise', () => {
  for (const variant of ['cream', 'butter', 'dull', 'thin', 'tile-cream'] as const) {
    const button = byTestID(render(<InkButton testID="b" text="Buy · 100" variant={variant} />), 'b');
    const { inset } = panelBehind(texts(button)[0]);
    expect([inset.left, inset.right]).toEqual([PANEL_SAFE[variant].x, PANEL_SAFE[variant].x]);
    expect(look(button).shadow).toBe(HAS_SHADOW[variant]);
  }
  const bare = byTestID(render(<InkButton testID="b" text="Buy" style={{ paddingHorizontal: 0 }} />), 'b');
  expect(panelBehind(texts(bare)[0]).inset.left).toBe(0);
});

it('takes content of its own, and any role and state', () => {
  const button = byTestID(
    render(
      <InkButton testID="b" variant="butter" accessibilityRole="tab" accessibilityState={{ selected: true }} contentStyle={{ gap: 5 }}>
        <InkText testID="field-title" font="brush" size={20}>Field 4</InkText>
        <Text>›</Text>
      </InkButton>,
    ),
    'b',
  );
  expect(button.props).toMatchObject({ accessibilityRole: 'tab', accessibilityState: { selected: true } });
  expect(textOf(button)).toBe('Field 4›');
  expect(styleOf(byTestID(button, 'field-title').parent!)).toMatchObject({ flexDirection: 'row', gap: 5 });
});

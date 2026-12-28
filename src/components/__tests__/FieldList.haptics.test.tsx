/// <reference types="jest" />
/**
 * The haptics switch in the bar under the field list (AC17, AC18): what it says, that
 * pressing it calls the handler, that the Shop hides it, and that it fits and stays
 * clear of the home indicator at every text size.
 *
 * Laid out from the rendered styles (`layout.ts`). Not modelled: real layout and
 * VoiceOver itself, which Verify checks on the simulator.
 */
import { act } from 'react';
import type { ComponentProps } from 'react';
import { StyleSheet } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import type { TestInstance } from 'test-renderer';

import { LEVELS } from '../../game';
import { defaultProgress } from '../../play/progress';
import { textScale } from '../../play/textLayout';
import { PANEL_SAFE } from '../../play/uiArt';
import { TEXT_SIZES } from '../../play/__testutils__/fieldRows';
import { FONTS } from '../../theme/__testutils__/font';
import { palette } from '../../theme/palette';
import { panelBehind, textOf, uiPart } from '../__testutils__/glyphs';
import { layoutOf } from '../__testutils__/layout';
import { byTestID, render, styleOf, texts, unmount } from '../__testutils__/render';
import { FieldList } from '../FieldList';

afterEach(unmount);

const noop = () => {};
const progress = defaultProgress();
type Window = NonNullable<Parameters<typeof render>[1]>;

/** The list with a safe area of `bottom` points under it. */
const open = (props: Partial<ComponentProps<typeof FieldList>> = {}, bottom = 0, window: Window = {}) =>
  render(
    <SafeAreaInsetsContext.Provider value={{ top: 20, left: 0, right: 0, bottom }}>
      <FieldList levels={LEVELS} progress={progress} onOpenField={noop} onBack={noop} onOpenShop={noop} {...props} />
    </SafeAreaInsetsContext.Provider>,
    window,
  );
const switchIn = (root: TestInstance) => byTestID(root, 'haptics-switch');
/** The bar: round the column the switch stands in. */
const barIn = (root: TestInstance) => switchIn(root).parent!.parent!;
/** Sizes that are added up are not whole numbers. */
const ERROR = 1e-6;

describe('the switch (AC17)', () => {
  it.each([
    [true, 'Haptics: On'],
    [false, 'Haptics: Off'],
  ])('haptics %s: reads "%s", and VoiceOver finds a switch', (hapticsOn, text) => {
    const at = switchIn(open({ hapticsOn }));
    expect(textOf(at)).toBe(text);
    expect(at.props).toMatchObject({ accessible: true, accessibilityLabel: 'Haptics', accessibilityRole: 'switch' });
    expect(at.props.accessibilityState).toMatchObject({ checked: hapticsOn });
    expect(at.props.accessibilityHint).toBeUndefined();
  });

  it('is on unless told otherwise', () => {
    expect(textOf(switchIn(open()))).toBe('Haptics: On');
  });

  it('a press calls the handler once', () => {
    const onToggleHaptics = jest.fn();
    const at = switchIn(open({ onToggleHaptics }));
    act(() => at.props.onClick({ currentTarget: at, target: at, nativeEvent: {} }));
    expect(onToggleHaptics).toHaveBeenCalledTimes(1);
  });

  it('is hidden from VoiceOver with the rest of the list while the Shop covers it', () => {
    const hidden = (covered: boolean) => {
      for (let n: TestInstance | null = switchIn(open({ covered })); n; n = n.parent) {
        if (n.props.accessibilityElementsHidden && n.props.importantForAccessibility === 'no-hide-descendants') return true;
      }
      return false;
    };
    expect([hidden(false), hidden(true)]).toEqual([false, true]);
  });
});

describe('the bar (AC18)', () => {
  it.each([
    [0, 5],
    [34, 34],
  ])('a safe area of %d pt: the bar pads %d, the list content always 16', (bottom, pad) => {
    const root = open({}, bottom);
    const bar = barIn(root);
    expect(styleOf(bar)).toMatchObject({ paddingTop: 5, paddingBottom: pad });
    const scroll = byTestID(root, 'field-list-scroll');
    expect(StyleSheet.flatten(scroll.props.contentContainerStyle).paddingBottom).toBe(16);
  });

  const SIZES = [
    { width: 320, height: 568, bottom: 0 },
    { width: 375, height: 667, bottom: 0 },
    { width: 440, height: 956, bottom: 34 },
  ].flatMap((window) => TEXT_SIZES.map((fontScale) => ({ ...window, fontScale })));

  it.each(SIZES)('the text fits the button, below the list, $width pt wide at text size $fontScale', ({ width, height, bottom, fontScale }) => {
    for (const hapticsOn of [true, false]) {
      const root = open({ hapticsOn }, bottom, { width, height, fontScale });
      const frames = layoutOf(root);
      const at = (n: TestInstance) => frames.get(n)!;
      const button = at(switchIn(root));
      const [text] = texts(switchIn(root));
      const { variant, box } = panelBehind(text);
      expect([variant, box]).toEqual(['cream', switchIn(root)]);

      // The touch area is the button's own box.
      expect(Math.min(button.width, button.height)).toBeGreaterThanOrEqual(44);
      const { x, y } = PANEL_SAFE.cream;
      expect(at(text).width).toBeLessThanOrEqual(button.width - 2 * x + ERROR);
      // The whole line is in the button, and its ink in the readable part of the panel.
      expect(at(text).height).toBeLessThanOrEqual(button.height);
      const size = Number(styleOf(text).fontSize) * textScale(width, fontScale);
      const { natural, ascent } = FONTS.brush;
      const ink = FONTS.brush.ink(textOf(text), size)!;
      const baseline = button.height / 2 - (natural * size) / 2 + ascent * size;
      expect(baseline - ink.top).toBeGreaterThanOrEqual(y);
      expect(baseline - ink.bottom).toBeLessThanOrEqual(button.height - y);
      // The pair with the sound switch stands in the middle.
      expect((at(byTestID(root, 'sound-switch')).left + button.left + button.width) / 2).toBeCloseTo(width / 2);
      expect(button.left).toBeGreaterThanOrEqual(16);

      // The list ends where the bar starts, and the bar where the window ends.
      const [scroll, bar] = [byTestID(root, 'field-list-scroll'), barIn(root)].map(at);
      expect(scroll.top + scroll.height).toBeCloseTo(bar.top);
      expect(bar).toMatchObject({ left: 0, width });
      expect(bar.top + bar.height).toBeCloseTo(height);
      expect(button.top).toBeCloseTo(bar.top + 5);
      expect(button.top + button.height).toBeLessThanOrEqual(height - bottom + ERROR);
    }
  });

  it('is opaque, with an ink line along its top edge, as wide as the tiles', () => {
    const root = open();
    const bar = barIn(root);
    expect(styleOf(bar)).toMatchObject({ backgroundColor: palette.paperGreen });
    const frames = layoutOf(root);
    const rule = bar.queryAll((n) => uiPart(n) === 'rule')[0].parent!.parent!;
    const { left, top, width, height } = frames.get(rule)!;
    expect([left, width]).toEqual([16, 375 - 32]);
    expect(top + height / 2).toBeCloseTo(frames.get(bar)!.top);
  });
});

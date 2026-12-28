/// <reference types="jest" />
/**
 * The sound switch, and the bar it shares with the haptics switch (AC8, AC15, AC16): what
 * it says, that pressing it calls its own handler, that the Shop hides both, and that the
 * pair stands on one row, whole, at every text size.
 *
 * Laid out from the rendered styles (`layout.ts`). Not modelled: real layout and
 * VoiceOver itself, which Verify checks on the simulator.
 */
import { act } from 'react';
import type { ComponentProps } from 'react';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import type { TestInstance } from 'test-renderer';

import { LEVELS } from '../../game';
import { defaultProgress } from '../../play/progress';
import { PANEL_SAFE } from '../../play/uiArt';
import { TEXT_SIZES } from '../../play/__testutils__/fieldRows';
import { textOf } from '../__testutils__/glyphs';
import { layoutOf } from '../__testutils__/layout';
import { byTestID, render, texts, unmount } from '../__testutils__/render';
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
const SWITCHES = ['sound-switch', 'haptics-switch'];
const press = (at: TestInstance) => act(() => at.props.onClick({ currentTarget: at, target: at, nativeEvent: {} }));

/** All four combinations: sound, haptics. */
const CHOICES = [
  [true, true],
  [true, false],
  [false, true],
  [false, false],
];
/** Sizes that are added up are not whole numbers. */
const ERROR = 1e-6;

describe('the switch (AC8, AC16)', () => {
  it.each(CHOICES)('sound %s, haptics %s: each switch says its own', (soundOn, hapticsOn) => {
    const root = open({ soundOn, hapticsOn });
    const [sound, haptics] = SWITCHES.map((id) => byTestID(root, id));
    expect(textOf(sound)).toBe(soundOn ? 'Sound: On' : 'Sound: Off');
    expect(sound.props).toMatchObject({ accessible: true, accessibilityLabel: 'Sound', accessibilityRole: 'switch' });
    expect(sound.props.accessibilityState).toMatchObject({ checked: soundOn });
    expect(textOf(haptics)).toBe(hapticsOn ? 'Haptics: On' : 'Haptics: Off');
    expect(haptics.props.accessibilityState).toMatchObject({ checked: hapticsOn });
  });

  it('both are on unless told otherwise', () => {
    const root = open();
    expect(SWITCHES.map((id) => textOf(byTestID(root, id)))).toEqual(['Sound: On', 'Haptics: On']);
  });

  it('a press calls the handler of that switch once, and not the other', () => {
    const [onToggleSound, onToggleHaptics] = [jest.fn(), jest.fn()];
    const root = open({ onToggleSound, onToggleHaptics });
    const calls = () => [onToggleSound.mock.calls.length, onToggleHaptics.mock.calls.length];
    press(byTestID(root, 'sound-switch'));
    expect(calls()).toEqual([1, 0]);
    press(byTestID(root, 'haptics-switch'));
    expect(calls()).toEqual([1, 1]);
  });

  it.each(SWITCHES)('%s is hidden from VoiceOver while the Shop covers the list', (id) => {
    const hidden = (covered: boolean) => {
      for (let n: TestInstance | null = byTestID(open({ covered }), id); n; n = n.parent) {
        if (n.props.accessibilityElementsHidden && n.props.importantForAccessibility === 'no-hide-descendants') return true;
      }
      return false;
    };
    expect([hidden(false), hidden(true)]).toEqual([false, true]);
  });
});

describe('the pair in the bar (AC15)', () => {
  const SIZES = [
    { width: 320, height: 568, bottom: 0 },
    { width: 375, height: 667, bottom: 0 },
    { width: 440, height: 956, bottom: 34 },
  ].flatMap((window) => TEXT_SIZES.map((fontScale) => ({ ...window, fontScale })));

  it.each(SIZES)('one row, 12 pt apart, in the middle, $width pt wide at text size $fontScale', ({ width, height, bottom, fontScale }) => {
    for (const [soundOn, hapticsOn] of CHOICES) {
      const root = open({ soundOn, hapticsOn }, bottom, { width, height, fontScale });
      const frames = layoutOf(root);
      const at = (n: TestInstance) => frames.get(n)!;
      const switches = SWITCHES.map((id) => byTestID(root, id));
      const [sound, haptics] = switches.map(at);

      expect(haptics.top).toBeCloseTo(sound.top);
      expect(haptics.left - (sound.left + sound.width)).toBeCloseTo(12);
      // Equal margins, at least those of the tiles.
      expect(sound.left).toBeCloseTo(width - (haptics.left + haptics.width));
      expect(sound.left).toBeGreaterThanOrEqual(16);

      for (const button of switches) {
        const box = at(button);
        expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
        const [text] = texts(button).map(at);
        const { x } = PANEL_SAFE.cream;
        expect(text.left).toBeGreaterThanOrEqual(box.left + x - ERROR);
        expect(text.left + text.width).toBeLessThanOrEqual(box.left + box.width - x + ERROR);
        expect(text.top).toBeGreaterThanOrEqual(box.top - ERROR);
        expect(text.top + text.height).toBeLessThanOrEqual(box.top + box.height + ERROR);
      }

      // As high as with the haptics switch alone: 5 pt, a 44 pt button, and 5 pt or the safe area.
      const bar = at(switches[0].parent!.parent!);
      expect(bar.height).toBeCloseTo(5 + 44 + Math.max(5, bottom));
      expect(bar.top + bar.height).toBeCloseTo(height);
      expect(sound.top).toBeCloseTo(bar.top + 5);
    }
  });
});

/// <reference types="jest" />
/**
 * The cleared card on its own (layout C2): which buttons it shows, which one is
 * primary, when "+N coins" and the badge appear, and the button sizes.
 * Buttons are pressed through the host view's `onClick` (as in the controls test).
 */
import { act } from 'react';
import { StyleSheet } from 'react-native';
import { createRoot } from 'test-renderer';
import type { Root, TestInstance } from 'test-renderer';

import type { ClearOutcome } from '../../play/progress';
import { TEXT_SIZES } from '../../play/__testutils__/fieldRows';
import { CONTROLS_ROW, textScale } from '../../play/textLayout';
import { PANEL_FAMILY, PANEL_SAFE } from '../../play/uiArt';
import { FONTS } from '../../theme/__testutils__/font';
import { panelBehind, textOf as readText } from '../__testutils__/glyphs';
import { byTestID as find, pictures, render as renderAt, styleOf, texts, unmount } from '../__testutils__/render';
import { ClearedCard } from '../ClearedCard';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;

const query = (id: string): TestInstance[] => root.container.queryAll((n) => n.props.testID === id);
const present = (id: string) => query(id).length > 0;

function byTestID(id: string): TestInstance {
  const found = query(id);
  if (found.length === 0) throw new Error(`no element with testID ${id}`);
  return found[0];
}

const textOf = (id: string) => readText(byTestID(id));

/** The drawn panel behind a button's text. */
const variant = (id: string) => panelBehind(texts(byTestID(id))[0]).variant;

function press(id: string) {
  const host = byTestID(id);
  act(() => host.props.onClick({ currentTarget: host, target: host, nativeEvent: {} }));
}

const outcome = (o: Partial<ClearOutcome> = {}): ClearOutcome => ({
  stars: 3,
  badge: true,
  moves: 5,
  coins: 25,
  firstClear: true,
  newBest: false,
  best: { stars: 3, badge: true, bestMoves: 5 },
  ...o,
});

function render(props: { outcome: ClearOutcome; onNext?: () => void; onOpenFields?: () => void }) {
  act(() => {
    root.render(
      <ClearedCard
        outcome={props.outcome}
        par={5}
        onNext={props.onNext}
        onOpenFields={props.onOpenFields ?? (() => {})}
      />,
    );
  });
}

beforeEach(() => {
  root = createRoot({ textComponentTypes: ['Text', 'RCTText'] });
});

afterEach(() => {
  act(() => root.unmount());
});

describe('ClearedCard', () => {
  it('with onNext: Next field is the primary button and Fields is secondary', () => {
    const onNext = jest.fn();
    const onOpenFields = jest.fn();
    render({ outcome: outcome(), onNext, onOpenFields });
    expect(present('next-field-button')).toBe(true);
    expect(byTestID('next-field-button').props.accessibilityLabel).toBe('Next field');
    expect(variant('next-field-button')).toBe('butter');
    expect(variant('clear-fields-button')).toBe('cream');
    press('next-field-button');
    press('clear-fields-button');
    expect(onNext).toHaveBeenCalledTimes(1);
    expect(onOpenFields).toHaveBeenCalledTimes(1);
  });

  it('without onNext (the last field): no Next button, and Fields is primary', () => {
    render({ outcome: outcome() });
    expect(present('next-field-button')).toBe(false);
    expect(present('clear-fields-button')).toBe(true);
    expect(variant('clear-fields-button')).toBe('butter');
  });

  it('"+N coins" shows only when the clear paid coins', () => {
    render({ outcome: outcome({ coins: 10 }), onNext: () => {} });
    expect(textOf('clear-coins')).toBe('+10 coins');
    render({ outcome: outcome({ coins: 0 }), onNext: () => {} });
    expect(present('clear-coins')).toBe(false);
  });

  it('the badge pill and New best show only when set', () => {
    render({ outcome: outcome({ badge: true, newBest: true }), onNext: () => {} });
    expect(textOf('clear-badge')).toBe("Shepherd's best!");
    expect(textOf('clear-new-best')).toBe('New best');
    render({ outcome: outcome({ stars: 2, badge: false, moves: 7, newBest: false }), onNext: () => {} });
    expect(present('clear-badge')).toBe(false);
    expect(present('clear-new-best')).toBe(false);
    expect(textOf('clear-stars')).toBe('★★☆');
    expect(byTestID('clear-stars').props.accessibilityLabel).toBe('2 of 3 stars');
    expect(textOf('clear-moves')).toBe("7 moves · Shepherd's best 5");
  });

  it('each button is a button at least 44 pt tall', () => {
    render({ outcome: outcome(), onNext: () => {} });
    for (const id of ['next-field-button', 'clear-fields-button']) {
      expect(byTestID(id).props.accessibilityRole).toBe('button');
      const s = StyleSheet.flatten(byTestID(id).props.style);
      expect(Math.max(Number(s.height ?? 0), Number(s.minHeight ?? 0))).toBeGreaterThanOrEqual(44);
    }
  });
});

describe('the size of the card (AC9)', () => {
  afterEach(unmount);

  /** The longest texts and every row. */
  const FULL = outcome({ stars: 3, badge: true, moves: 120, coins: 25, newBest: true });
  const at = (width: number, fontScale: number) =>
    find(
      renderAt(<ClearedCard outcome={FULL} par={30} onNext={() => {}} onOpenFields={() => {}} />, { width, fontScale }),
      'cleared-card',
    );
  const SPARE = 3; // the font reader can be about a point off on each text

  it.each([320, 375, 440].flatMap((width) => TEXT_SIZES.map((size) => ({ width, size }))))(
    'every row fits, and the card ends under the title row: $width pt, text size $size',
    ({ width, size }) => {
      const k = textScale(width, size);
      const outer = at(width, size);
      const [card] = outer.children as TestInstance[];
      const s = styleOf(card);
      const inside = width - 32 - 2 * Number(s.paddingHorizontal);
      const wide = (id: string) => {
        const text = find(outer, id);
        const { fontSize, fontFamily } = styleOf(text);
        const font = fontFamily === 'Kalam-Bold' ? FONTS.hand : FONTS.brush;
        return font.width(readText(text), Number(fontSize) * (id === 'field-cleared' ? 1 : k));
      };

      const stars = find(outer, 'clear-stars');
      const starsWide = pictures(stars).reduce((sum, n) => {
        const { width: w, margin, marginLeft } = styleOf(n);
        return sum + Number(w) + Number(margin) + Number(marginLeft);
      }, 0);
      const head = styleOf(stars.parent!);
      expect(Number(head.paddingLeft) + wide('field-cleared') + Number(head.gap) + starsWide + SPARE).toBeLessThanOrEqual(inside);

      const badge = styleOf(find(outer, 'clear-badge').parent!);
      const pill = wide('clear-badge') + 2 * Number(badge.paddingHorizontal);
      expect(pill + SPARE).toBeLessThanOrEqual(2 * PANEL_FAMILY.pill.arm.width);
      expect(Number(badge.height)).toBeLessThanOrEqual(2 * PANEL_FAMILY.pill.arm.height);

      expect(wide('clear-moves') + SPARE).toBeLessThanOrEqual(inside);
      const info = styleOf(find(outer, 'clear-moves').parent!);
      const oneLine = wide('clear-moves') + Number(info.columnGap) + wide('clear-coins') + SPARE <= inside;
      expect(info.flexWrap).toBe('wrap');

      const buttons = styleOf(find(outer, 'next-field-button').parent!);
      const button = (inside - Number(buttons.gap)) / 2;
      const [label] = texts(find(outer, 'next-field-button'));
      const labelWide = FONTS.brush.width('Next field', Number(styleOf(label).fontSize) * k);
      expect(labelWide + 2 * PANEL_SAFE.butter.x + SPARE).toBeLessThanOrEqual(button);

      const line = Number(styleOf(find(outer, 'clear-moves')).minHeight);
      const height =
        Number(s.paddingTop) + Number(head.height) +
        Number(s.gap) + Number(badge.marginTop) + Number(badge.height) +
        Number(s.gap) + Number(styleOf(find(outer, 'clear-new-best')).minHeight) +
        Number(s.gap) + (oneLine ? 1 : 2) * line +
        Number(s.gap) + Number(buttons.marginTop) + CONTROLS_ROW + Number(s.paddingBottom);
      if (width === 375 && size === 1) expect(height).toBe(198);
      expect(height).toBeLessThanOrEqual(2 * PANEL_FAMILY.card.arm.height);
      // The shortest window of each width: 568 pt, or the SE's 667. The title row ends at 20 + 14 + 44.
      const top = (width === 320 ? 568 : 667) - 16 - CONTROLS_ROW - 10 - height;
      expect(top).toBeGreaterThanOrEqual(78);
    },
  );

  it('is never wider than its pictures reach, in the middle of its place', () => {
    const outer = at(1032, 1);
    const [card] = outer.children as TestInstance[];
    expect(styleOf(card)).toMatchObject({ width: '100%', maxWidth: 2 * PANEL_FAMILY.card.arm.width });
    expect(styleOf(outer).alignItems).toBe('center');
    expect(panelBehind(find(outer, 'field-cleared'))).toMatchObject({ variant: 'card', box: card });
  });
});

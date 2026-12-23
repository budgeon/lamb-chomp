/// <reference types="jest" />
/**
 * The widest the drawn parts of a screen get (Review 1, AC16). That the screens use these
 * widths is `panelLimits.test.tsx`'s.
 */
import { BUTTON_MAX, CARD_MAX, CONTROLS_GAP, CONTROLS_MAX, LIST, LIST_MAX, LOOKS_MAX, listMargin, tileWidth } from '../columns';
import { TEXT_LIMIT } from '../textLayout';
import { panelProblem, ruleProblem } from '../uiArt';

const WIDTHS = Array.from({ length: 2 * (3000 - 320) + 1 }, (_, i) => 320 + i / 2);

it('are what the drawings reach', () => {
  expect({ BUTTON_MAX, CARD_MAX, LOOKS_MAX, CONTROLS_MAX, LIST_MAX }).toEqual({
    BUTTON_MAX: 512,
    CARD_MAX: 560,
    LOOKS_MAX: 560,
    CONTROLS_MAX: 1034,
    LIST_MAX: 1008,
  });
  expect(panelProblem('card', CARD_MAX, 200)).toBeNull();
  expect(panelProblem('row', LOOKS_MAX, 60)).toBeNull();
  for (const width of [BUTTON_MAX, (CONTROLS_MAX - CONTROLS_GAP) / 2]) expect(panelProblem('dull', width, 48)).toBeNull();
});

it('a column of the list fits its tiles and its line in every window', () => {
  const wrong = WIDTHS.filter((w) => {
    const tile = tileWidth(w);
    // Square, or as high as its text needs at the largest size.
    return panelProblem('tile-cream', tile, Math.max(tile, 76 * TEXT_LIMIT)) ?? ruleProblem(w - 2 * listMargin(w));
  });
  expect(wrong).toEqual([]);
});

it('a row of tiles is as wide as the column, which stands in the middle', () => {
  for (const w of WIDTHS) {
    const row = LIST.perRow * tileWidth(w) + (LIST.perRow - 1) * LIST.gap;
    expect(row).toBeCloseTo(Math.min(w - 32, LIST_MAX), 6);
    expect(2 * listMargin(w) + row).toBeCloseTo(w, 6);
  }
});

it('nothing changes up to a 1032 pt window: a margin of 16 pt', () => {
  for (const w of WIDTHS.filter((width) => width <= 1032)) {
    expect(listMargin(w)).toBe(16);
    expect(tileWidth(w)).toBe((w - 68) / 4);
  }
});

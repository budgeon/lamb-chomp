/**
 * How wide the drawn parts of a screen may get. A panel is four corners and a rule two
 * halves (`uiArt.ts`); past the length of those the outline has a hole. So in a wide
 * window, an iPad on its side, they stop at these widths and stand in the middle.
 *
 * Pure, in points. Every limit comes from the drawings; up to a 1032 pt window only
 * the cards and the Shop's column are narrower than their screen.
 */
import { PANEL_FAMILY, RULE_MAX } from './uiArt';

const widest = (variant: keyof typeof PANEL_FAMILY) => 2 * PANEL_FAMILY[variant].arm.width;

/** The cleared card and the buy confirm. */
export const CARD_MAX = widest('card');
/** The Shop's rows, and the tabs above them. */
export const LOOKS_MAX = widest('row');

/** One button. Alone in a row of the widest card it would be wider. */
export const BUTTON_MAX = widest('cream');
/** Room between Undo and Restart. */
export const CONTROLS_GAP = 10;
/** The row of Undo and Restart, two equal buttons. */
export const CONTROLS_MAX = 2 * BUTTON_MAX + CONTROLS_GAP;

/** The field list: four tiles in a row, the least margin at the sides, and the gap between tiles and rows. */
export const LIST = { perRow: 4, side: 16, gap: 12 } as const;
/** The list's column: as wide as the line under a world's title and a row of tiles both reach. */
export const LIST_MAX = Math.min(RULE_MAX, LIST.perRow * widest('tile-cream') + (LIST.perRow - 1) * LIST.gap);

/** Room at each side of the list's column, which stands in the middle of the window. */
export function listMargin(windowWidth: number): number {
  return Math.max(LIST.side, (windowWidth - LIST_MAX) / 2);
}

/** Width of a tile in the field list. */
export function tileWidth(windowWidth: number): number {
  return (windowWidth - 2 * listMargin(windowWidth) - (LIST.perRow - 1) * LIST.gap) / LIST.perRow;
}

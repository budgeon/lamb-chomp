/**
 * The strip of dawn sky behind the top bar of the field list and the Shop: the
 * page's own sky, cut off by an ink line. Under it the page is flat green.
 *
 * Pure: the app and the tests use this module. In points, 0,0 at the window's corner.
 */
import { PAGE_PARTS } from './pageArt';
import type { Placed } from './pictureParts';
import { STRIP_WIDTH, UI_PARTS } from './uiArt';

/**
 * The top bar: room above its row, the row itself (a full touch target) and room under
 * it; the margins at its sides and the smallest gap between two things in the row.
 */
export const TOP_BAR = { above: 14, row: 44, below: 10, side: 16, gap: 12 } as const;
/** The headings in Caveat Brush at 32 pt, which never grow (`topBarContrast.test.ts`). */
export const HEADING_WIDTH = { fields: 67, shop: 54 } as const;
/** The line's picture reaches this far below the strip. Start anything opaque lower than that. */
export const STRIP_LINE_REACH = UI_PARTS['strip-line'].height + UI_PARTS['strip-line'].y;
/** The strip shows the sky down to this far above the horizon, where the far hills begin. */
const ABOVE_HORIZON = 14;

/** Height of the top bar with the safe area above it: the ink line's middle. */
export function topBarHeight(safeTop: number): number {
  return safeTop + TOP_BAR.above + TOP_BAR.row + TOP_BAR.below;
}

/**
 * The strip in paint order, the sky first. Pictures stand in the middle of the
 * window and are repeated to both sides, every second one mirrored.
 */
export function skyStrip(windowWidth: number, stripHeight: number, scale: number): Placed<'page-sky' | 'strip-line'>[] {
  const px = (points: number) => Math.round(points * scale) / scale;
  const width = Math.ceil(windowWidth * scale) / scale;
  const height = px(stripHeight);
  const middle = px((width - STRIP_WIDTH) / 2);
  const each = Math.ceil(Math.max(0, middle, width - middle - STRIP_WIDTH) / STRIP_WIDTH);

  const across = <N extends 'page-sky' | 'strip-line'>(part: N, y: number, picture: number, from: number, to: number) =>
    Array.from({ length: 2 * each + 1 }, (_, n): Placed<N> => {
      const i = n - each;
      const x = middle + i * STRIP_WIDTH;
      const [left, right] = [Math.max(0, x), Math.min(width, x + STRIP_WIDTH)];
      const top = Math.max(from, y);
      return {
        part,
        left,
        top,
        width: right - left,
        height: Math.min(to, y + picture) - top,
        dx: x - left,
        dy: y - top,
        ...(i % 2 ? { flipX: true } : {}),
      };
    }).filter((p) => p.width > 0);

  const { y: skyY, height: sky } = PAGE_PARTS['page-sky'];
  const { y: lineY, height: line } = UI_PARTS['strip-line'];
  return [
    ...across('page-sky', height + ABOVE_HORIZON + skyY, sky, 0, height),
    ...across('strip-line', height + lineY, line, 0, height + lineY + line),
  ];
}

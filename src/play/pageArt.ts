/**
 * The dawn page behind the field screen: flat colours and five pictures exported
 * from `docs/art/ink-and-wash` by `npm run art:page`, all in points.
 *
 * The horizon follows the paddock and the foreground follows the buttons; the
 * flat meadow fills whatever is between them. Pictures are never scaled. A
 * window narrower than a picture crops it about its centre; a wider one repeats
 * it, every second copy mirrored, so neighbours always meet at the same edge.
 *
 * Pure: the export script, the app and the tests use this module.
 */
import { FULL_WIDTH, TEXT_SIZE_TOLERANCE } from './layout';
import type { PartCanvas, Placed } from './pictureParts';

export type PagePart = 'page-sky' | 'page-sun' | 'page-trees' | 'page-shade' | 'page-foreground';

/** Width of the pictures that go right across. Covers every phone with one copy. */
const ACROSS = 480;

/**
 * Canvas of each picture. y = 0 is the horizon for the sky and trees, the middle
 * of the sun, the top of the shade, and the buttons' lower edge for the foreground.
 */
export const PAGE_PARTS: Readonly<Record<PagePart, PartCanvas>> = {
  'page-sky': { width: ACROSS, height: 264, x: 0, y: -240, bleed: ['left', 'top', 'right', 'bottom'] },
  'page-sun': { width: 52, height: 52, x: -26, y: -26, bleed: [] },
  'page-trees': { width: 80, height: 40, x: -40, y: -24, bleed: [] },
  'page-shade': { width: ACROSS, height: 40, x: 0, y: 0, bleed: ['left', 'right', 'bottom'] },
  'page-foreground': { width: ACROSS, height: 235, x: 0, y: -185, bleed: ['left', 'right', 'bottom'] },
};

/** Flat colours, each the exact colour of the picture edge it continues. */
export const PAGE_FILLS = {
  skyTop: '#8ec9cb',
  meadow: '#8cc4a4',
  shade: '#84be9d',
  ground: '#57a07a',
} as const;

/** A plain view of one flat colour. */
export interface Fill {
  fill: keyof typeof PAGE_FILLS;
  left: number;
  top: number;
  width: number;
  height: number;
}

/** The window in points. `bottom` is the safe area under the buttons. */
export interface PageWindow {
  width: number;
  height: number;
  bottom: number;
}

/** Space between the buttons and the safe area. `FieldScreen` pads its bottom by it. */
export const BUTTON_GAP = 16;
/** The horizon's distance below the top of the paddock area: behind the far fence. */
export const HORIZON_BELOW = 2;
/** Middle of the sun: from the right edge, and above the horizon. */
const SUN_RIGHT = 48;
const SUN_UP = 52;
/** Where the trees stand, as a part of the window's width: between the two texts above. */
const TREES_AT = 0.53;
/** The darker stretch of meadow, as parts of the way from the horizon to the bottom. */
const SHADE_FROM = 0.2;
const SHADE_TO = 0.6;

/**
 * The page in paint order, clipped to the window. `hz` is the horizon's distance
 * from the top. `fontScale` is the system text size.
 *
 * The sun shows only where it stands clear of the text: at the default text size,
 * in a window at least as wide as an iPhone SE's. With larger text or in a narrower
 * window "SHEPHERD'S BEST" reaches it; with smaller text the horizon rises and takes
 * it up into "Field N". The trees stay clear in all of these.
 */
export function pageLayout(win: PageWindow, hz: number, scale: number, fontScale = 1): (Placed<PagePart> | Fill)[] {
  const px = (points: number) => Math.round(points * scale) / scale;
  // A fraction of a point here would leave a hairline of the window's own colour.
  const width = Math.ceil(win.width * scale) / scale;
  const height = Math.ceil(win.height * scale) / scale;
  const horizon = px(hz);
  const buttons = px(height - win.bottom - BUTTON_GAP);
  const items: (Placed<PagePart> | Fill)[] = [];

  const flat = (fill: Fill['fill'], from: number, to: number) => {
    const top = Math.max(0, from);
    const bottom = Math.min(height, to);
    if (bottom > top) items.push({ fill, left: 0, top, width, height: bottom - top });
  };
  /** The whole picture at (x, y), cut to the window. */
  const picture = (part: PagePart, x: number, y: number, flip: Pick<Placed<PagePart>, 'flipX' | 'flipY'> = {}) => {
    const size = PAGE_PARTS[part];
    const [left, top] = [Math.max(0, x), Math.max(0, y)];
    const [right, bottom] = [Math.min(width, x + size.width), Math.min(height, y + size.height)];
    if (right <= left || bottom <= top) return;
    items.push({ part, left, top, width: right - left, height: bottom - top, dx: x - left, dy: y - top, ...flip });
  };
  /** Copies side by side from the middle out, every second one mirrored. */
  const across = (part: PagePart, y: number, flipY?: true) => {
    const middle = px((width - ACROSS) / 2);
    const each = Math.ceil(Math.max(0, middle, width - middle - ACROSS) / ACROSS);
    for (let i = -each; i <= each; i++) {
      picture(part, middle + i * ACROSS, y, { ...(i % 2 ? { flipX: true } : {}), ...(flipY ? { flipY } : {}) });
    }
  };

  // The fills meet at the horizon, under the opaque sky, so the page has its
  // colours even in a frame before the pictures are decoded.
  flat('skyTop', 0, horizon);
  flat('meadow', horizon, height);
  across('page-sky', horizon + PAGE_PARTS['page-sky'].y);

  const { height: edge } = PAGE_PARTS['page-shade'];
  const from = px(horizon + (height - horizon) * SHADE_FROM);
  const to = px(horizon + (height - horizon) * SHADE_TO);
  if (to - from >= 2 * edge) {
    across('page-shade', from);
    flat('shade', from + edge, to - edge);
    across('page-shade', to - edge, true);
  }

  if (win.width >= FULL_WIDTH && Math.abs(fontScale - 1) < TEXT_SIZE_TOLERANCE) {
    const { x: sunX, y: sunY } = PAGE_PARTS['page-sun'];
    picture('page-sun', px(width - SUN_RIGHT) + sunX, px(hz - SUN_UP) + sunY);
  }
  const { x: treesX, y: treesY } = PAGE_PARTS['page-trees'];
  picture('page-trees', px(width * TREES_AT) + treesX, horizon + treesY);

  const front = PAGE_PARTS['page-foreground'];
  across('page-foreground', buttons + front.y);
  flat('ground', buttons + front.y + front.height, height);
  return items;
}

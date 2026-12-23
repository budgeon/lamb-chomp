/**
 * The drawn panels, heading swashes, stars, icons and lines (`assets/ui`, written
 * by `npm run art:ui`): the canvas of every picture, and where they go. In points.
 *
 * A panel is four pictures, one for each corner, with long arms. Each quarter of
 * the panel is a window onto one of them, so a panel of any size is cut in the
 * middle and never stretched. Two neighbours are drawn alike at the same distance
 * from their corners, so they meet wherever the cut falls.
 *
 * Pure: the export script, the app and the tests use this module.
 */
import type { PartCanvas, Placed } from './pictureParts';

export const CORNERS = ['tl', 'tr', 'bl', 'br'] as const;
export type Corner = (typeof CORNERS)[number];

/** Room round a panel for ink that leaves its box. The windows reach this far outside it. */
export const PANEL_MARGIN = 3;

/** How far text must stay from the left and right edges (`x`) and the top and bottom (`y`). */
export interface Inset {
  readonly x: number;
  readonly y: number;
}

interface PanelFamily {
  /** How far a corner's picture reaches. A panel is at most twice as wide and high. */
  readonly arm: { readonly width: number; readonly height: number };
  /** The smallest panel: its corners are whole, and its lower wash stays in the lower half. */
  readonly min: { readonly width: number; readonly height: number };
  /** Corner radius, for the shadow. */
  readonly radius: number;
}

const BUTTON: PanelFamily = { arm: { width: 256, height: 32 }, min: { width: 36, height: 34 }, radius: 13 };
const TILE: PanelFamily = { arm: { width: 124, height: 124 }, min: { width: 60, height: 64 }, radius: 13 };
const CARD: PanelFamily = { arm: { width: 280, height: 224 }, min: { width: 72, height: 72 }, radius: 18 };
const ROW: PanelFamily = { arm: { width: 280, height: 48 }, min: { width: 44, height: 48 }, radius: 13 };
const PILL: PanelFamily = { arm: { width: 90, height: 18 }, min: { width: 17, height: 17 }, radius: 7 };

/** `cream`, `butter`, `dull` and `thin` are buttons, tabs and coin pills; `row` is a look in the Shop. */
const FAMILY = {
  cream: BUTTON,
  butter: BUTTON,
  dull: BUTTON,
  thin: BUTTON,
  'tile-cream': TILE,
  'tile-butter': TILE,
  'tile-locked': TILE,
  card: CARD,
  row: ROW,
  'row-trying': ROW,
  pill: PILL,
} as const satisfies Record<string, PanelFamily>;

export type PanelVariant = keyof typeof FAMILY;
export const PANEL_VARIANTS = Object.keys(FAMILY) as PanelVariant[];
export const PANEL_FAMILY: Readonly<Record<PanelVariant, PanelFamily>> = FAMILY;

/** Inside these insets there is no ink, and every wash is light enough for the panel's text. */
export const PANEL_SAFE: Readonly<Record<PanelVariant, Inset>> = {
  cream: { x: 12, y: 4 },
  butter: { x: 12, y: 4 },
  dull: { x: 12, y: 4 },
  thin: { x: 12, y: 4 },
  'tile-cream': { x: 6, y: 8 },
  'tile-butter': { x: 6, y: 8 },
  'tile-locked': { x: 6, y: 8 },
  card: { x: 10, y: 10 },
  row: { x: 10, y: 8 },
  'row-trying': { x: 10, y: 8 },
  pill: { x: 7, y: 3 },
};

/**
 * The shadow is a plain rounded view behind the panel, `PANEL_FAMILY[variant].radius`
 * round, with these offsets from the panel's edges. The picture's line runs a little
 * inside the panel's box, so the shadow does too. A pressed panel has none.
 */
export const PANEL_SHADOW = {
  colour: 'rgba(28,35,51,0.24)',
  left: 3,
  top: 4,
  right: -1,
  bottom: -2,
} as const;
export const HAS_SHADOW: Readonly<Record<PanelVariant, boolean>> = {
  cream: true,
  butter: true,
  dull: false,
  thin: false,
  'tile-cream': true,
  'tile-butter': true,
  'tile-locked': false,
  card: true,
  row: false,
  'row-trying': false,
  pill: false,
};

/**
 * The panel's body: a plain rounded view behind the pictures, in the panel's own paper
 * colour. It is all there is until the pictures are decoded, so text and shadow never
 * stand alone. This far inside the panel's edges the pictures hide it completely.
 */
export const BODY_INSET = 3;
const [CREAM, BUTTER, ROW_PAPER] = ['#fff8e6', '#ffd23f', '#fffaf0'];
export const PANEL_BODY: Readonly<Record<PanelVariant, string>> = {
  cream: CREAM,
  butter: BUTTER,
  dull: '#cfdcd0',
  thin: CREAM,
  'tile-cream': CREAM,
  'tile-butter': BUTTER,
  'tile-locked': '#c3d6cb',
  card: CREAM,
  row: ROW_PAPER,
  'row-trying': ROW_PAPER,
  pill: BUTTER,
};

export type PanelPart = `${PanelVariant}-${Corner}`;

/** Stars are drawn at each of these sizes and never scaled. */
export const STAR_SIZES = [12, 14, 16, 19, 22, 26, 32] as const;
export type StarSize = (typeof STAR_SIZES)[number];
export type StarPart = `star-${'on' | 'off'}-${StarSize}`;

/** The largest drawn star that is not larger than `wanted`, or the smallest there is. */
export function starSize(wanted: number): StarSize {
  // Text sizes are not whole numbers: 14 x 1 must not come out as 13.999.
  return STAR_SIZES.findLast((size) => size <= wanted + 1e-6) ?? STAR_SIZES[0];
}

const canvas = (x: number, y: number, width: number, height: number, bleed: PartCanvas['bleed'] = []): PartCanvas => ({
  x,
  y,
  width,
  height,
  bleed,
});

/** 0,0 is the corner of the panel. */
function cornerCanvas(corner: Corner, { arm }: PanelFamily): PartCanvas {
  const [top, left] = [corner[0] === 't', corner[1] === 'l'];
  return canvas(
    left ? -PANEL_MARGIN : -arm.width,
    top ? -PANEL_MARGIN : -arm.height,
    arm.width + PANEL_MARGIN,
    arm.height + PANEL_MARGIN,
    [left ? 'right' : 'left', top ? 'bottom' : 'top'],
  );
}

const PANEL_PARTS = Object.fromEntries(
  PANEL_VARIANTS.flatMap((variant) =>
    CORNERS.map((corner) => [`${variant}-${corner}`, cornerCanvas(corner, FAMILY[variant])]),
  ),
) as Record<PanelPart, PartCanvas>;

/** 0,0 is the top left of the star's box: the picture has 1 pt of room round it. */
const STAR_PARTS = Object.fromEntries(
  STAR_SIZES.flatMap((size) => (['on', 'off'] as const).map((on) => [`star-${on}-${size}`, canvas(-1, -1, size + 2, size + 2)])),
) as Record<StarPart, PartCanvas>;

/** Width of the line under the strip of sky: one copy covers every phone, as `page-sky` does. */
export const STRIP_WIDTH = 480;
const RULE_LENGTH = 504;
/** The longest line under a world's title: its two halves. */
export const RULE_MAX = 2 * RULE_LENGTH;

const OTHER_PARTS = {
  // 0,0 is the left end of the heading's text, at the middle of its height.
  'swash-title': canvas(-15, -19, 193, 42),
  'swash-title-narrow': canvas(-15, -17, 176, 38),
  'swash-fields': canvas(-15, -18, 97, 36),
  'swash-shop': canvas(-15, -18, 84, 36),
  'swash-cleared': canvas(-11, -16, 140, 34),
  // 0,0 is the top left of a 21 pt box.
  'icon-undo': canvas(0, 0, 21, 21),
  'icon-restart': canvas(0, 0, 21, 21),
  'icon-tick': canvas(0, 0, 21, 21),
  // y = 0 is the middle of the line.
  'strip-line': canvas(0, -4, STRIP_WIDTH, 8, ['left', 'right']),
  rule: canvas(0, -3, RULE_LENGTH, 6, ['right']),
  // 0,0 is the top left of the Shop's 32 pt swatch.
  'swatch-sheep': canvas(-3, -3, 38, 38),
} as const satisfies Record<string, PartCanvas>;

export type UiPart = PanelPart | StarPart | keyof typeof OTHER_PARTS;

/** The canvas of each picture. */
export const UI_PARTS: Readonly<Record<UiPart, PartCanvas>> = { ...PANEL_PARTS, ...STAR_PARTS, ...OTHER_PARTS };

/** A whole number of pixels, for sizes that are already whole up to rounding. */
const toPixels = (points: number, scale: number) => Math.round(points * scale) / scale;

/** What is wrong with a panel of `w` x `h`, or null. `slack` is for sizes already rounded to pixels. */
export function panelProblem(variant: PanelVariant, w: number, h: number, slack = 0): string | null {
  const { arm, min } = PANEL_FAMILY[variant];
  const fits =
    w <= 2 * arm.width + slack && h <= 2 * arm.height + slack && w >= min.width - slack && h >= min.height - slack;
  return fits ? null : `${variant} cannot be ${w} x ${h} pt: ${min.width} x ${min.height} to ${2 * arm.width} x ${2 * arm.height}`;
}

/** What is wrong with a rule `w` wide, or null. */
export function ruleProblem(w: number, slack = 0): string | null {
  return w <= RULE_MAX + slack ? null : `the rule is at most ${RULE_MAX} pt long, not ${w}`;
}

/**
 * The four quarters of a `w` x `h` panel with its top left at 0,0, cut on the pixel
 * nearest the middle. The windows include `PANEL_MARGIN` outside the panel.
 *
 * The app needs no numbers for this: windows 50% wide and high in a view that
 * reaches `PANEL_MARGIN` outside the panel, each picture fixed to its own corner.
 */
export function panelWindows(variant: PanelVariant, w: number, h: number, scale: number): Placed<PanelPart>[] {
  const problem = panelProblem(variant, w, h);
  if (problem) throw new Error(problem);
  const [width, height] = [toPixels(w, scale), toPixels(h, scale)];
  const [midX, midY] = [toPixels(width / 2, scale), toPixels(height / 2, scale)];
  return CORNERS.map((corner) => {
    const part: PanelPart = `${variant}-${corner}`;
    const c = UI_PARTS[part];
    const [top, isLeft] = [corner[0] === 't', corner[1] === 'l'];
    const [left, right] = isLeft ? [-PANEL_MARGIN, midX] : [midX, width + PANEL_MARGIN];
    const [from, to] = top ? [-PANEL_MARGIN, midY] : [midY, height + PANEL_MARGIN];
    return {
      part,
      left,
      top: from,
      width: right - left,
      height: to - from,
      dx: isLeft ? 0 : width + c.x - left,
      dy: top ? 0 : height + c.y - from,
    };
  });
}

/** The line under a world's title, `w` wide, its middle at y = 0: one half and its mirror image. */
export function ruleWindows(w: number, scale: number): Placed<'rule'>[] {
  const { width: length, height, y } = UI_PARTS.rule;
  const problem = ruleProblem(w);
  if (problem) throw new Error(problem);
  const width = toPixels(w, scale);
  const mid = toPixels(width / 2, scale);
  return [
    { part: 'rule', left: 0, top: y, width: mid, height, dx: 0, dy: 0 },
    { part: 'rule', left: mid, top: y, width: width - mid, height, dx: width - length - mid, dy: 0, flipX: true },
  ];
}

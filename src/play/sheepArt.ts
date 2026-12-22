/**
 * The shape and names of the exported sheep pictures (`assets/sheep`, written
 * by `npm run art:sheep`).
 *
 * Pure: no images are loaded here, because the export script and the tests use
 * this module too.
 */

/**
 * A sheep picture in points: a 76 pt cell plus margins for ears, tail and wool
 * that reach outside it. The canvas is 92 x 86. The side margins are equal, so a
 * mirrored picture turns about the middle of the cell.
 */
export const SHEEP = { cell: 76, left: 8, right: 8, top: 4, bottom: 6 } as const;

export const SHEEP_FLEECES = ['classic', 'black', 'golden'] as const;
/** From hungry to well fed. */
export const SHEEP_SIZES = ['thin', 'half', 'full'] as const;
/** `munch` is the head with its eyes closed. */
export const SHEEP_LAYERS = ['body', 'head', 'munch'] as const;

/** The point each head turns about, in % of the cell from its left and top. */
export const HEAD_CENTRE = { thin: [36, 41], half: [29, 47], full: [27, 50] } as const;

/** Every drawing: 27 fleece layers, a shadow for each size, and the selection ring. */
export const SHEEP_DRAWINGS: readonly string[] = [
  ...SHEEP_FLEECES.flatMap((fleece) =>
    SHEEP_SIZES.flatMap((size) => SHEEP_LAYERS.map((layer) => `${fleece}-${size}-${layer}`)),
  ),
  ...SHEEP_SIZES.map((size) => `shadow-${size}`),
  'ring',
];

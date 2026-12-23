/**
 * `page` and `pageDeep` are still the prototype's (prototype/index.html `:root`),
 * not final art: the field list, the Shop and the cleared card use them, with
 * `wool` as their text colour. The field screen stands on the drawn dawn page
 * (`pageArt.ts`) and uses the `pageInk` colours. The sheep's own wools are in
 * `cosmetics.ts`. The tile colours are the signature colours of the drawn Ink and
 * wash tiles (D10), checked against `assets/tiles/manifest.json`; the board itself
 * shows the pictures (`tileImages.ts`).
 */
export const palette = {
  page: '#12342c',
  pageDeep: '#0c2620',
  wool: '#f6f1e4',
  woolDim: '#b9c9bf',
  butter: '#f4c542',
  /** Text on butter. */
  ink: '#23211f',
  /** Text on the dawn page: at least 4.5:1 on every pixel behind it (`pageContrast.test.ts`). */
  pageInk: '#1c2333',
  /** Softer text on the page. Too weak for the row over the hills' edge, just above the paddock. */
  pageInkSoft: '#2f3a52',
  /** A disabled button on the page, and its text: solid, so the page never shows through. */
  buttonDisabled: '#8fb39f',
  buttonDisabledText: '#1f3d2e',
  grass: '#7fc043',
  tall: '#2f7430',
  soil: '#bd8250',
  /** Bare paper around and between the tiles. */
  paper: '#f3dfb4',
  mud: '#4b2d22',
  rock: '#aebdc4',
  /** The flowerbed's two reds. */
  petal: '#ee4430',
  petalAlt: '#ff6a45',
} as const;

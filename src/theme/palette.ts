/**
 * The page and fence colours are still the prototype's (prototype/index.html
 * `:root`), not final art. `wool` is the text colour; the sheep's own wools are in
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
  ink: '#23211f',
  fence: '#7a5230',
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

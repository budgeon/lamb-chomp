import type { PanelVariant } from '../play/uiArt';

/**
 * `pageInk` is the text colour of every screen, on the drawn dawn page
 * (`pageArt.ts`), the flat green page and the drawn panels (`panelInk` has the
 * exception). The sheep's own wools are in `cosmetics.ts`. The tile colours are the
 * signature colours of the drawn Ink and wash tiles (D10), checked against
 * `assets/tiles/manifest.json`; the board itself shows the pictures (`tileImages.ts`).
 */
export const palette = {
  butter: '#f4c542',
  /** Text on the dawn page: at least 4.5:1 on every pixel behind it (`pageContrast.test.ts`). */
  pageInk: '#1c2333',
  /** The flat page of the field list and the Shop, under the strip of sky. */
  paperGreen: '#dfe9cf',
  /** Text on the dull panels: disabled buttons and locked tiles (`panelInk`). Too weak on the others. */
  dullInk: '#33443f',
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

/** The text colour that is at least 4.5:1 everywhere a panel's text may stand (`panelContrast.test.ts`). */
export function panelInk(variant: PanelVariant): string {
  return variant === 'dull' || variant === 'tile-locked' ? palette.dullInk : palette.pageInk;
}

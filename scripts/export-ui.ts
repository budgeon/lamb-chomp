/**
 * Exports the parts of the buttons, tiles, cards and headings from the drawing
 * script to `assets/ui`.
 *
 *   npm run art:ui
 *
 * Runs `docs/art/ink-and-wash/export_ui.py` and photographs its 69 drawings with
 * headless Chrome (`scripts/artExport.ts`): four corners for each of 11 panels,
 * heading swashes, stars, icons and lines, on the canvases of `src/play/uiArt.ts`.
 *
 * Needs Python 3 and Google Chrome (`CHROME_PATH` overrides the macOS path), so
 * it runs on a developer's Mac only. CI and Jest never run it: they compare the
 * committed files with the manifest (`scripts/__tests__/exportedUi.test.ts`).
 */
import { UI_PARTS } from '../src/play/uiArt';
import { exportArt } from './artExport';

exportArt({
  command: 'npm run art:ui',
  python: 'docs/art/ink-and-wash/export_ui.py',
  sources: [
    'docs/art/ink-and-wash/ink_gen.py',
    // Its line that runs level at both ends.
    'docs/art/ink-and-wash/page.py',
    'docs/art/ink-and-wash/ui.py',
    'scripts/artExport.ts',
    'scripts/export-ui.ts',
  ],
  canvases: UI_PARTS,
  namesFrom: 'src/play/uiArt.ts',
  out: 'assets/ui',
});

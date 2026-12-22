/**
 * Exports the page behind the field screen from the drawing script to `assets/page`.
 *
 *   npm run art:page
 *
 * Runs `docs/art/ink-and-wash/export_page.py` and photographs its 5 drawings
 * with headless Chrome (`scripts/artExport.ts`): sky, sun, trees, the edge of
 * the darker meadow, and the foreground.
 *
 * Needs Python 3 and Google Chrome (`CHROME_PATH` overrides the macOS path), so
 * it runs on a developer's Mac only. CI and Jest never run it: they compare the
 * committed files with the manifest (`scripts/__tests__/exportedPage.test.ts`).
 */
import { PAGE_PARTS } from '../src/play/pageArt';
import { exportArt } from './artExport';

exportArt({
  command: 'npm run art:page',
  python: 'docs/art/ink-and-wash/export_page.py',
  sources: [
    'docs/art/ink-and-wash/ink_gen.py',
    'docs/art/ink-and-wash/page.py',
    'scripts/artExport.ts',
    'scripts/export-page.ts',
  ],
  canvases: PAGE_PARTS,
  namesFrom: 'src/play/pageArt.ts',
  out: 'assets/page',
});

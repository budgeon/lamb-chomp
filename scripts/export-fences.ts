/**
 * Exports the fences from the drawing script to `assets/fences`.
 *
 *   npm run art:fences
 *
 * Runs `docs/art/ink-and-wash/export_fences.py` and photographs its 23 drawings
 * with headless Chrome (`scripts/artExport.ts`): the strips, posts and corners
 * of the three fences, each on the canvas `src/play/fenceArt.ts` gives it.
 *
 * Needs Python 3 and Google Chrome (`CHROME_PATH` overrides the macOS path), so
 * it runs on a developer's Mac only. CI and Jest never run it: they compare the
 * committed files with the manifest (`scripts/__tests__/exportedFences.test.ts`).
 */
import { FENCE_PARTS } from '../src/play/fenceArt';
import { exportArt } from './artExport';

exportArt({
  command: 'npm run art:fences',
  python: 'docs/art/ink-and-wash/export_fences.py',
  sources: [
    'docs/art/ink-and-wash/fences.py',
    'docs/art/ink-and-wash/ink_gen.py',
    'scripts/artExport.ts',
    'scripts/export-fences.ts',
  ],
  canvases: FENCE_PARTS,
  namesFrom: 'src/play/fenceArt.ts',
  out: 'assets/fences',
});

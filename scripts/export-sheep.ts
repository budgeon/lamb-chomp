/**
 * Exports the sheep from the drawing script to `assets/sheep`.
 *
 *   npm run art:sheep
 *
 * Runs `docs/art/ink-and-wash/export_sheep.py` and photographs its 31 drawings
 * with headless Chrome (`scripts/artExport.ts`): body, head and closed-eye head
 * for each fleece and size, the shadows, and the selection ring.
 *
 * Needs Python 3 and Google Chrome (`CHROME_PATH` overrides the macOS path), so
 * it runs on a developer's Mac only. CI and Jest never run it: they compare the
 * committed files with the manifest (`scripts/__tests__/exportedSheep.test.ts`).
 */
import { SHEEP, SHEEP_DRAWINGS } from '../src/play/sheepArt';
import { exportArt } from './artExport';

exportArt({
  command: 'npm run art:sheep',
  python: 'docs/art/ink-and-wash/export_sheep.py',
  sources: ['docs/art/ink-and-wash/ink_gen.py', 'scripts/artExport.ts', 'scripts/export-sheep.ts'],
  geometry: SHEEP,
  names: SHEEP_DRAWINGS,
  namesFrom: 'src/play/sheepArt.ts',
  out: 'assets/sheep',
});

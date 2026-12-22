/**
 * Exports the board tiles from the drawing script to `assets/tiles`.
 *
 *   npm run art:tiles
 *
 * Runs `docs/art/ink-and-wash/export_tiles.py` and photographs its 32 drawings
 * with headless Chrome (`scripts/artExport.ts`).
 *
 * Needs Python 3 and Google Chrome (`CHROME_PATH` overrides the macOS path), so
 * it runs on a developer's Mac only. CI and Jest never run it: they compare the
 * committed files with the manifest (`scripts/__tests__/exportedTiles.test.ts`).
 */
import { GROUND_KEYS, PIECE_KEYS, TILE } from '../src/play/tiles';
import { exportArt } from './artExport';

const PADDOCKS = ['summer', 'autumn', 'moonlit'];

exportArt({
  command: 'npm run art:tiles',
  python: 'docs/art/ink-and-wash/export_tiles.py',
  sources: ['docs/art/ink-and-wash/ink_gen.py', 'scripts/artExport.ts', 'scripts/export-tiles.ts'],
  geometry: TILE,
  names: [...PADDOCKS.flatMap((p) => GROUND_KEYS.map((k) => `${p}-${k}`)), ...PIECE_KEYS],
  namesFrom: 'src/play/tiles.ts',
  out: 'assets/tiles',
});

/// <reference types="jest" />
/**
 * Save seeds for Maestro flows (coin-shop T6, AC18). A flow with a
 * `# seed: <file>` line gets `.maestro/seeds/<file>` copied into the app's
 * Documents folder as progress.json by scripts/maestro-flow.sh before each
 * attempt. The flows assert the balance they expect after the app loads it, so
 * each seed must be an honest save: its coins must survive `parseProgress`
 * unchanged and equal what its cleared fields paid out.
 */
import { existsSync, readdirSync, readFileSync } from 'fs';
import { join } from 'path';

import { LEVELS } from '../../src/game';
import { ECONOMY } from '../../src/economy/config';
import { NO_BEST, coinsForClear } from '../../src/economy/check';
import { parseProgress } from '../../src/play/progress';

const MAESTRO = join(__dirname, '..', '..', '.maestro');
const SEEDS = join(MAESTRO, 'seeds');
const SEED_LINE = /^#\s*seed:\s*(\S+)\s*$/;

/** [flow file, seed name] for every `# seed:` line in `.maestro/*.yaml`. */
function seedRefs(): [string, string][] {
  const refs: [string, string][] = [];
  for (const flow of readdirSync(MAESTRO).filter((f) => f.endsWith('.yaml'))) {
    for (const line of readFileSync(join(MAESTRO, flow), 'utf8').split('\n')) {
      const m = SEED_LINE.exec(line);
      if (m) refs.push([flow, m[1]]);
    }
  }
  return refs;
}

const seedFiles = readdirSync(SEEDS).filter((f) => f.endsWith('.json'));

describe('Maestro save seeds', () => {
  it('every seed a flow names exists in .maestro/seeds/', () => {
    const refs = seedRefs();
    expect(refs.length).toBeGreaterThan(0);
    for (const [flow, seed] of refs) {
      expect({ flow, seed, exists: existsSync(join(SEEDS, seed)) }).toEqual({ flow, seed, exists: true });
    }
  });

  it('there is at least one seed', () => {
    expect(seedFiles).toContain('v1-300-coins.json');
  });

  describe.each(seedFiles)('%s', (file) => {
    const raw = readFileSync(join(SEEDS, file), 'utf8');
    const saved = JSON.parse(raw) as { version: number; coins: number; fields: Record<string, unknown> };

    it('is a version-1 save', () => {
      expect(saved.version).toBe(1);
    });

    it('loads with its coins unchanged, equal to what its fields paid (honest ledger)', () => {
      const { progress, corrupt, readOnly } = parseProgress(raw);
      expect(corrupt).toBe(false);
      expect(readOnly).toBe(false);
      // Every saved entry is kept as it is: nothing dropped or re-rated.
      expect(progress.fields).toEqual(saved.fields);
      const paid = Object.values(progress.fields).reduce(
        (sum, e) => sum + coinsForClear(ECONOMY.earn, NO_BEST, e),
        0,
      );
      expect(progress.coins).toBe(saved.coins);
      expect(paid).toBe(saved.coins);
    });

    it('migrates to v2 with nothing spent, bought or owned', () => {
      const { progress } = parseProgress(raw);
      expect(progress.version).toBe(2);
      expect(progress.spent).toBe(0);
      expect(progress.purchased).toBe(0);
      expect(progress.owned).toEqual([]);
    });

    it('names only shipped fields', () => {
      const ids = new Set(LEVELS.map((l) => l.id));
      for (const id of Object.keys(saved.fields)) expect(ids.has(id)).toBe(true);
    });
  });
});

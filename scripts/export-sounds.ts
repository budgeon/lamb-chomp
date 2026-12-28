/**
 * Makes the game's sounds from the recordings and writes them to `assets/sounds`.
 *
 *   npm run art:sounds
 *
 * Reads the ten recordings in `docs/sound/recorded` and writes eight WAVs and
 * `manifest.json`, which gives the origin and licence of each one. The sounds
 * themselves are described in `scripts/soundMaker.ts`.
 *
 * Needs nothing but Node. Jest makes the sounds again and compares them with the
 * committed files (`scripts/__tests__/exportedSounds.test.ts`).
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { RATE, RECORDINGS, SOUNDS, makeSound } from './soundMaker';
import type { RecordingName, SoundName } from './soundMaker';

const ROOT = resolve(__dirname, '..');
const RECORDED = 'docs/sound/recorded';
const OUT = 'assets/sounds';

const sha256 = (data: Buffer) => createHash('sha256').update(data).digest('hex');
const read = (path: string) => readFileSync(join(ROOT, path));

const names = Object.keys(SOUNDS) as SoundName[];
const sounds = names.map((name) => ({
  name,
  data: makeSound(name, (recording) => read(`${RECORDED}/${recording}.wav`)),
}));

const sources = [
  'scripts/export-sounds.ts',
  'scripts/soundMaker.ts',
  ...Object.keys(RECORDINGS).map((recording) => `${RECORDED}/${recording}.wav`),
].sort();

const manifest = {
  command: 'npm run art:sounds',
  note: 'Made from converted copies of the recordings, not the original downloads. See docs/sound/README.md.',
  sources: Object.fromEntries(sources.map((source) => [source, sha256(read(source))])),
  files: Object.fromEntries(
    sounds.map(({ name, data }) => {
      const recordings: readonly RecordingName[] = SOUNDS[name].from;
      return [
        `${name}.wav`,
        {
          sha256: sha256(data),
          bytes: data.length,
          ms: Math.round(((data.length - 44) / 2 / RATE) * 1000),
          recordings,
          // Every recording of one sound comes from the same place; the test checks it.
          ...RECORDINGS[recordings[0]],
        },
      ];
    }),
  ),
};

mkdirSync(join(ROOT, OUT), { recursive: true });
for (const { name, data } of sounds) writeFileSync(join(ROOT, OUT, `${name}.wav`), data);
writeFileSync(join(ROOT, OUT, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
const bytes = sounds.reduce((sum, { data }) => sum + data.length, 0);
console.log(`Wrote ${sounds.length} WAVs (${(bytes / 1e3).toFixed(1)} KB) and manifest.json to ${OUT}.`);

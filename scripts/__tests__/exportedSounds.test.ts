/// <reference types="jest" />
/**
 * The committed sounds in `assets/sounds` (AC21, AC28): they are the ones the
 * owner heard and chose, they can be made again from the recordings in the
 * repo, and each one has a recorded origin.
 */
import { createHash } from 'crypto';
import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';

import manifest from '../../assets/sounds/manifest.json';
import { RECORDINGS, SOUNDS, makeSound, readRecording } from '../soundMaker';
import type { Origin, RecordingName, SoundName } from '../soundMaker';

const ROOT = join(__dirname, '..', '..');
const SOUNDS_DIR = join(ROOT, 'assets', 'sounds');
const RECORDED = join(ROOT, 'docs', 'sound', 'recorded');
const FIX = 'out of date: run `npm run art:sounds` and commit assets/sounds';

/** SHA-256 of the files on the audition page the owner chose from (27 Dec 2026). */
const CHOSEN: Record<SoundName, string> = {
  bite1: 'b52bdf9e56834ac4d87b52442ce048b933e3df9934bf11eaedaf6d2e7081d589',
  bite2: '1439a27563914710767e9eebbe1ad1e050b1805de717f8b1e3280e2108a3939a',
  bite3: '1b06d52a8b7e9cabc92a95c3e7c2006cb3b6fd75437d7c60eda5b508375fb592',
  bite4: '7bf8e96fc9d5a9b5b3bf4b1049b25ec1afb440c5561110e8c59038aaaac0643b',
  bite5: '6b74adb14e900ff7798c4b068db8a8d185262091f6e1612748d78e1a9d937356',
  blocked: '34703c777aabe02aacf9b771c400973a5abbf7a6f7a1cfb681135f7de4ee28e9',
  flowerbed: '1796328aa8872d8af48e7cb8480a8acdccc8edc8a81f48950aaef6f51d9fa84e',
  clear: 'e4f80ff46b7d1aad05b7e89b15ac50290694297497bbab17d32e275d739e38e4',
};
const names = Object.keys(CHOSEN) as SoundName[];
const recordingNames = Object.keys(RECORDINGS) as RecordingName[];

const sha256 = (data: Buffer) => createHash('sha256').update(data).digest('hex');
const committed = (name: SoundName) => readFileSync(join(SOUNDS_DIR, `${name}.wav`));
const recording = (name: RecordingName) => readFileSync(join(RECORDED, `${name}.wav`));
// .DS_Store is macOS litter, ignored by git.
const filesIn = (dir: string) => readdirSync(dir).filter((f) => f !== '.DS_Store').sort();

describe('the sounds are the ones the owner chose (AC28)', () => {
  it('every committed file is the one from the audition', () => {
    const wrong = names.filter((name) => sha256(committed(name)) !== CHOSEN[name]).map((name) => `${name}.wav`);
    expect(wrong).toEqual([]);
  });

  it('the recordings in the repo still make the same files', () => {
    expect(Object.keys(SOUNDS).sort()).toEqual([...names].sort());
    const wrong = names.filter((name) => !makeSound(name, recording).equals(committed(name))).map((n) => `${n}.wav`);
    expect(wrong).toEqual([]);
  });
});

describe('the files and the manifest agree (AC21)', () => {
  it('there are exactly eight sounds, on disk and in the manifest, each the one that was exported', () => {
    const expected = names.map((name) => `${name}.wav`).sort();
    expect(expected).toHaveLength(8);
    expect(Object.keys(manifest.files).sort()).toEqual(expected);
    expect(filesIn(SOUNDS_DIR)).toEqual([...expected, 'manifest.json'].sort());
    const wrong = Object.entries(manifest.files)
      .filter(([file, entry]) => {
        const data = readFileSync(join(SOUNDS_DIR, file));
        return sha256(data) !== entry.sha256 || data.length !== entry.bytes;
      })
      .map(([file]) => `${file} is ${FIX}`);
    expect(wrong).toEqual([]);
  });

  it('neither the scripts nor the recordings have changed since the export', () => {
    expect(Object.keys(manifest.sources).sort()).toEqual(
      [
        'scripts/export-sounds.ts',
        'scripts/soundMaker.ts',
        ...recordingNames.map((name) => `docs/sound/recorded/${name}.wav`),
      ].sort(),
    );
    const stale = Object.entries(manifest.sources)
      .filter(([source, hash]) => sha256(readFileSync(join(ROOT, source))) !== hash)
      .map(([source]) => `${source} changed, so the sounds are ${FIX}`);
    expect(stale).toEqual([]);
  });

  it('the sounds total at most 500 KB', () => {
    const bytes = names.reduce((sum, name) => sum + committed(name).length, 0);
    expect(bytes).toBeLessThanOrEqual(500_000);
  });
});

describe('every sound has a recorded origin (AC21)', () => {
  it('each file in the manifest has the title, author, page and licence of all its recordings', () => {
    const wrong = names.filter((name) => {
      const entry: Partial<Origin> & { recordings: string[] } = manifest.files[`${name}.wav`];
      const complete =
        entry.title && entry.author && entry.page?.startsWith('https://') && entry.licence === 'CC0' && entry.recordings.length;
      const { title, author, page, licence } = entry;
      return (
        !complete ||
        entry.recordings.join() !== SOUNDS[name].from.join() ||
        SOUNDS[name].from.some((from) => {
          const origin: Origin = RECORDINGS[from];
          return [title, author, page, licence].join() !== [origin.title, origin.author, origin.page, origin.licence].join();
        })
      );
    });
    expect(wrong.map((name) => `${name}.wav`)).toEqual([]);
  });

  it('the repo holds exactly the recordings that are used and have an origin', () => {
    const used = new Set<RecordingName>(names.flatMap((name) => [...SOUNDS[name].from]));
    expect([...used].sort()).toEqual([...recordingNames].sort());
    expect(filesIn(RECORDED)).toEqual(recordingNames.map((name) => `${name}.wav`).sort());
  });

  it('docs/sound/README.md lists every recording with its title, author, page and licence', () => {
    const rows = readFileSync(join(ROOT, 'docs', 'sound', 'README.md'), 'utf8').split('\n').filter((l) => l.startsWith('|'));
    const missing = recordingNames.filter((name) => {
      const { title, author, page, licence } = RECORDINGS[name];
      return !rows.some((row) => [`\`${name}\``, title, author, page, licence].every((part) => row.includes(part)));
    });
    expect(missing).toEqual([]);
  });
});

describe('a recording in the wrong format is refused', () => {
  const good = recording('cucumber_c4');
  const change = (edit: (file: Buffer) => void) => {
    const file = Buffer.from(good);
    edit(file);
    return file;
  };

  it.each([
    ['not a WAV', change((f) => f.write('JUNK', 0)), 'Not a WAV file'],
    ['another sample rate', change((f) => f.writeUInt32LE(48000, 24)), 'Not a mono 44100 Hz 32-bit float WAV'],
    ['cut short', good.subarray(0, good.length - 4), 'cut short'],
  ])('%s', (_what, file, message) => {
    expect(() => readRecording(file)).toThrow(message);
  });
});

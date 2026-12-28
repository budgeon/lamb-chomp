/**
 * Makes the game's sounds from the recordings in `docs/sound/recorded`.
 * Pure: recordings in, the bytes of a WAV file out. `scripts/export-sounds.ts`
 * does the reading and writing.
 *
 * The owner chose these sounds by ear, so the numbers and the order of the
 * steps are part of the result: changing either changes every file.
 */

/** Samples per second, of the recordings and of the sounds. One channel throughout. */
export const RATE = 44100;

type Samples = Float32Array<ArrayBuffer>;

export interface Origin {
  title: string;
  author: string;
  page: string;
  licence: string;
  /** Where the copy we used was posted, if not on the author's own page. */
  repost?: { by: string; page: string };
}

const CUCUMBER: Origin = {
  title: 'Crunch sounds (cucumber)',
  author: 'cogitollc',
  page: 'https://opengameart.org/content/crunch-sounds-cucumber',
  licence: 'CC0',
};
const FOOTSTEPS: Origin = {
  title: "Fantozzi's Footsteps (Grass/Sand & Stone)",
  author: 'Fantozzi',
  page: 'https://opengameart.org/content/fantozzis-footsteps-grasssand-stone',
  licence: 'CC0',
};
const BAA: Origin = {
  title: 'Sheep bleat.wav',
  author: 'mikewest',
  page: 'https://freesound.org/s/414342/',
  licence: 'CC0',
  repost: { by: 'AntumDeluge', page: 'https://opengameart.org/content/sheep-baa' },
};

/** Every recording in `docs/sound/recorded`, without `.wav`, and where it came from. */
export const RECORDINGS = {
  cucumber_c0: CUCUMBER,
  cucumber_c1: CUCUMBER,
  cucumber_c2: CUCUMBER,
  cucumber_c4: CUCUMBER,
  cucumber_c6: CUCUMBER,
  step_SandL1: FOOTSTEPS,
  step_SandR2: FOOTSTEPS,
  step_StoneL2: FOOTSTEPS,
  step_StoneR2: FOOTSTEPS,
  baa_baa: BAA,
} satisfies Record<string, Origin>;
export type RecordingName = keyof typeof RECORDINGS;

interface Sound {
  /** The recordings it is made from, in the order `make` takes them. */
  from: readonly RecordingName[];
  /** How loud its loudest 30 ms are (RMS, 1 = full scale). */
  loudness: number;
  make(...recordings: Samples[]): Samples;
}

const silence = (ms: number): Samples => new Float32Array(Math.round((ms * RATE) / 1000));

/** `ms` of a recording from 6 ms before `at`, with a 2 ms fade in and a fade out over the last `fadeMs`. */
function cut(recording: Samples, at: number, ms: number, fadeMs: number): Samples {
  const start = Math.max(0, Math.round(((at - 6) * RATE) / 1000));
  const out = silence(ms);
  const fadeLength = (fadeMs * RATE) / 1000;
  for (let i = 0; i < out.length; i++) {
    const tail = Math.min(1, (out.length - i) / fadeLength);
    out[i] = (recording[start + i] ?? 0) * Math.min(1, i / 88) * tail * tail;
  }
  return out;
}

/** Mixes `sound` into `out`, starting at `atMs`. */
function add(out: Samples, sound: Samples, atMs: number, gain: number): void {
  const start = Math.round((atMs * RATE) / 1000);
  for (let i = 0; i < sound.length && start + i < out.length; i++) out[start + i] += sound[i] * gain;
}

/** Fades the last `ms` out to silence, in place. */
function fade(out: Samples, ms: number): Samples {
  const length = (ms * RATE) / 1000;
  for (let i = 0; i < length && i < out.length; i++) out[out.length - 1 - i] *= i / length;
  return out;
}

/** Sets the loudness by the loudest 30 ms, with no peak above 0.89. */
function level(sound: Samples, loudness: number): Samples {
  const window = 1323;
  let loudest = 0;
  for (let i = 0; i < Math.max(1, sound.length - window); i += 441) {
    let sum = 0;
    for (let j = 0; j < window; j++) sum += (sound[i + j] ?? 0) ** 2;
    loudest = Math.max(loudest, Math.sqrt(sum / window));
  }
  let peak = 0;
  for (const v of sound) peak = Math.max(peak, Math.abs(v));
  const gain = Math.min(loudness / loudest, 0.89 / peak);
  return sound.map((v) => v * gain);
}

const bite = (recording: RecordingName, at: number): Sound => ({
  from: [recording],
  loudness: 0.1,
  make: (crunch) => cut(crunch, at, 120, 70),
});

/** Every sound in `assets/sounds`, without `.wav`. */
export const SOUNDS = {
  bite1: bite('cucumber_c0', 600),
  bite2: bite('cucumber_c1', 600),
  bite3: bite('cucumber_c2', 550),
  bite4: bite('cucumber_c4', 160),
  bite5: bite('cucumber_c6', 180),
  /** Two knocks, 110 ms apart. */
  blocked: {
    from: ['step_StoneL2', 'step_StoneR2'],
    loudness: 0.12,
    make(first, second) {
      const out = silence(250);
      add(out, cut(first, 10, 110, 70), 0, 1);
      add(out, cut(second, 10, 110, 70), 110, 0.85);
      return out;
    },
  },
  /** A rustle: two steps in sand, overlapping. */
  flowerbed: {
    from: ['step_SandL1', 'step_SandR2'],
    loudness: 0.16,
    make(first, second) {
      const out = silence(430);
      add(out, cut(first, 20, 380, 200), 0, 1);
      add(out, cut(second, 140, 190, 120), 130, 0.6);
      return out;
    },
  },
  clear: {
    from: ['baa_baa'],
    loudness: 0.17,
    make: (baa) => fade(cut(baa, 6, 865, 60), 10),
  },
} satisfies Record<string, Sound>;
export type SoundName = keyof typeof SOUNDS;

/** The samples of a mono 44.1 kHz 32-bit float WAV, the format of the recordings. */
export function readRecording(file: Buffer): Samples {
  if (file.toString('latin1', 0, 4) !== 'RIFF' || file.toString('latin1', 8, 12) !== 'WAVE') {
    throw new Error('Not a WAV file.');
  }
  let floats = false;
  for (let at = 12; at + 8 <= file.length; ) {
    const id = file.toString('latin1', at, at + 4);
    const size = file.readUInt32LE(at + 4);
    const body = at + 8;
    if (id === 'fmt ') {
      const [format, channels] = [file.readUInt16LE(body), file.readUInt16LE(body + 2)];
      const [rate, bits] = [file.readUInt32LE(body + 4), file.readUInt16LE(body + 14)];
      floats = format === 3 && channels === 1 && rate === RATE && bits === 32;
    }
    if (id === 'data') {
      if (!floats) throw new Error(`Not a mono ${RATE} Hz 32-bit float WAV.`);
      if (body + size > file.length) throw new Error('The WAV file is cut short.');
      return Float32Array.from({ length: size / 4 }, (_, i) => file.readFloatLE(body + i * 4));
    }
    at = body + size + (size % 2);
  }
  throw new Error('The WAV file has no samples.');
}

/** A mono 44.1 kHz 16-bit WAV file. */
function wav(sound: Samples): Buffer {
  const file = Buffer.alloc(44 + sound.length * 2);
  file.write('RIFF', 0);
  file.writeUInt32LE(36 + sound.length * 2, 4);
  file.write('WAVEfmt ', 8);
  file.writeUInt32LE(16, 16);
  file.writeUInt16LE(1, 20); // PCM
  file.writeUInt16LE(1, 22); // channels
  file.writeUInt32LE(RATE, 24);
  file.writeUInt32LE(RATE * 2, 28);
  file.writeUInt16LE(2, 32);
  file.writeUInt16LE(16, 34);
  file.write('data', 36);
  file.writeUInt32LE(sound.length * 2, 40);
  sound.forEach((v, i) => file.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), 44 + i * 2));
  return file;
}

/** One finished sound file. `read` gives the bytes of a recording. */
export function makeSound(name: SoundName, read: (recording: RecordingName) => Buffer): Buffer {
  const { from, loudness, make }: Sound = SOUNDS[name];
  return wav(level(make(...from.map((recording) => readRecording(read(recording)))), loudness));
}

/**
 * An audio context for tests, whose clock runs with Jest's. It records every source and
 * what is asked of it, ends each one when the real engine would, and tells which ones sound.
 *
 * Not modelled: samples, the steps in which the real clock moves, and its drift.
 */
import type { SoundFile } from '../../play/sound';
import type { VoiceContext, VoiceGain, VoiceSource } from '../voices';

export interface FakeBuffer {
  file: SoundFile;
  ms: number;
}

export interface FakeGain extends VoiceGain {
  /** What was asked of the volume: [value, ms on the audio clock]. */
  steps: ['set' | 'ramp', number, number][];
  connected: boolean;
}

export interface FakeSource extends VoiceSource<FakeBuffer> {
  /** ms on the audio clock. */
  when: number;
  /** When it is stopped, if it is: never before the moment `stop` was called. */
  stopAt: number;
  to: FakeGain | null;
}

export interface FakeContext extends VoiceContext<FakeBuffer> {
  outputLatency: number;
  /** Every source that was started, oldest first. */
  sources: FakeSource[];
  gains: FakeGain[];
}

const LENGTHS: Record<SoundFile, number> = {
  bite1: 120,
  bite2: 120,
  bite3: 120,
  bite4: 120,
  bite5: 120,
  blocked: 250,
  flowerbed: 430,
  clear: 865,
};

export const fakeBuffer = (file: SoundFile): FakeBuffer => ({ file, ms: LENGTHS[file] });

export const fakeBuffers = () =>
  Object.fromEntries((Object.keys(LENGTHS) as SoundFile[]).map((file) => [file, fakeBuffer(file)])) as Record<
    SoundFile,
    FakeBuffer
  >;

/** The sources that begin to sound, also those that fade right after. */
export const sounding = (ctx: FakeContext) => ctx.sources.filter((s) => s.stopAt > s.when);

/** `latencyMs` is what the context reports. Its clock is at 0 when it is made. */
export function createFakeContext(latencyMs = 0): FakeContext {
  const from = performance.now();
  const clock = () => performance.now() - from;

  const ctx: FakeContext = {
    get currentTime() {
      return clock() / 1000;
    },
    outputLatency: latencyMs / 1000,
    destination: {},
    sources: [],
    gains: [],
    createGain() {
      const gain: FakeGain = {
        steps: [],
        connected: false,
        gain: {
          setValueAtTime: (value, at) => void gain.steps.push(['set', value, at * 1000]),
          linearRampToValueAtTime: (value, at) => void gain.steps.push(['ramp', value, at * 1000]),
        },
        connect: () => void (gain.connected = true),
        disconnect: () => void (gain.connected = false),
      };
      ctx.gains.push(gain);
      return gain;
    },
    createBufferSource() {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const source: FakeSource = {
        buffer: null,
        onended: null,
        when: NaN,
        stopAt: Infinity,
        to: null,
        connect: (to) => void (source.to = to as FakeGain),
        start(when) {
          if (!(when >= 0)) throw new RangeError(`when: ${when}`);
          // As the engine does: a start in the past is a start now.
          source.when = Math.max(when * 1000, clock());
          ctx.sources.push(source);
          endAt(source.when + source.buffer!.ms);
        },
        stop(when) {
          if (Number.isNaN(source.when)) throw new Error('stop before start');
          source.stopAt = Math.max(when * 1000, clock());
          endAt(Math.min(source.stopAt, source.when + source.buffer!.ms));
        },
      };
      const endAt = (at: number) => {
        clearTimeout(timer);
        timer = setTimeout(() => (source.onended as (() => void) | null)?.(), Math.max(0, at - clock()));
      };
      return source;
    },
  };
  return ctx;
}

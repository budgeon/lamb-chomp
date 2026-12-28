/**
 * A sound device for tests. It starts each cue at its time on Jest's fake clock, as
 * the audio engine does on its own, and records what starts and what is asked.
 *
 * Not modelled: latency, files, fading, and skipping what is late (`src/sound/voices.ts`).
 */
import type { SoundKind } from '../../play/sound';
import type { Cue, SoundDevice } from '../player';

/** What a listener could notice: a sound starts, or the sounds are stopped or readied. */
export type Call = SoundKind | 'silence' | 'cut' | 'wake' | 'sleep';

export interface FakeDevice extends SoundDevice {
  /** Every `Call` so far with its time on `performance.now()`'s clock, oldest first. */
  log: { at: number; call: Call }[];
  /** Every call to the device by name, oldest first, `play` with its cues. */
  asked: (Exclude<keyof SoundDevice, 'play'> | readonly Cue[])[];
  /** Forgets both records. What is planned stays planned. */
  reset(): void;
}

export function createFakeDevice(): FakeDevice {
  let waiting: { cue: Cue; timer: ReturnType<typeof setTimeout> }[] = [];

  const note = (call: Call) => void fake.log.push({ at: performance.now(), call });

  function drop(which: (cue: Cue) => boolean = () => true) {
    for (const { cue, timer } of waiting) if (which(cue)) clearTimeout(timer);
    waiting = waiting.filter(({ cue }) => !which(cue));
  }

  function plan(cue: Cue) {
    const wait = Math.round(cue.due - performance.now());
    if (wait <= 0) return note(cue.kind);
    const entry = {
      cue,
      timer: setTimeout(() => {
        waiting = waiting.filter((w) => w !== entry);
        note(cue.kind);
      }, wait),
    };
    waiting.push(entry);
  }

  const fake: FakeDevice = {
    log: [],
    asked: [],
    reset() {
      fake.log = [];
      fake.asked = [];
    },
    play(cues) {
      fake.asked.push(cues);
      cues.forEach(plan);
    },
    drop() {
      fake.asked.push('drop');
      drop();
    },
    dropBites() {
      fake.asked.push('dropBites');
      drop((cue) => cue.bite);
    },
    silence() {
      fake.asked.push('silence');
      drop();
      note('silence');
    },
    cut() {
      fake.asked.push('cut');
      drop();
      note('cut');
    },
    wake() {
      fake.asked.push('wake');
      note('wake');
    },
    sleep() {
      fake.asked.push('sleep');
      drop();
      note('sleep');
    },
  };
  return fake;
}

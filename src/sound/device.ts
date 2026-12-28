/**
 * The phone's sound: the audio session, the engine and the files. This is the only module
 * that imports `react-native-audio-api`. `voices.ts` turns the plans into sounds.
 *
 * - The library throws when it loads on a build without its native module, and an error from
 *   a `require` after startup is fatal. So the module is looked for first, both while this file loads.
 * - iOS can close the app when the engine starts at a bad moment (the library's issue #1238).
 *   So it is started in one place only (`run`), seldom, and never while it stops. A source
 *   starts the engine too when it is not running, so nothing is planned until it is.
 * - Whatever fails, the game plays on in silence.
 */
import { AppState, Platform, TurboModuleRegistry } from 'react-native';
import type * as AudioApi from 'react-native-audio-api';

import { LATE_MS } from '../play/haptics';
import { SOUND_FILES } from '../play/sound';
import type { SoundFile } from '../play/sound';
import type { Cue, SoundDevice } from './player';
import { FADE_MS, createVoices } from './voices';

const FILES: Record<SoundFile, number> = {
  bite1: require('../../assets/sounds/bite1.wav'),
  bite2: require('../../assets/sounds/bite2.wav'),
  bite3: require('../../assets/sounds/bite3.wav'),
  bite4: require('../../assets/sounds/bite4.wav'),
  bite5: require('../../assets/sounds/bite5.wav'),
  blocked: require('../../assets/sounds/blocked.wav'),
  flowerbed: require('../../assets/sounds/flowerbed.wav'),
  clear: require('../../assets/sounds/clear.wav'),
};

/** A single sound that waited for the engine may be this late: the bite that proves the switch. */
const ALONE_LATE_MS = 300;
/** The engine failed by itself or its start was refused: tried once more after this long. */
const RETRY_MS = 500;

const NO_SOUND: SoundDevice = {
  play() {},
  drop() {},
  dropBites() {},
  silence() {},
  cut() {},
  wake() {},
  sleep() {},
};

function quietly(fn: () => void) {
  try {
    fn();
  } catch {
    // No sound, or it rings on.
  }
}

const pause = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

function createDevice({ AudioContext, AudioManager }: typeof AudioApi): SoundDevice {
  // First: with the library's own settings the engine would stop the player's music.
  AudioManager.setSystemOptions({
    ios: { category: 'ambient', mode: 'default', options: ['mixWithOthers'], notifyOthersOnDeactivation: false },
  });
  const ctx = new AudioContext({ latencyHint: 'interactive' });

  const buffers: Partial<Record<SoundFile, AudioApi.AudioBuffer>> = {};
  const loaded = Promise.all(
    SOUND_FILES.map(async (file) => {
      try {
        buffers[file] = await ctx.decodeAudioData(FILES[file]);
      } catch {
        // This one stays silent.
      }
    }),
  );
  const voices = createVoices(ctx, buffers, () => performance.now());

  /** What the engine should do. `keep`: the app is not in front, so start nothing. */
  let target: 'run' | 'keep' | 'stop' = 'stop';
  /** Starts and stops wait for each other here. Never rejects. */
  let work: Promise<void> = Promise.resolve();
  let starting = false;
  /** Asked to start while starting. */
  let again = false;
  /** The engine failed, was refused or was interrupted since the last start began. */
  let broken = false;
  /** An interruption began, and neither its end nor a good start came since. */
  let interrupted = false;
  /** `resume` was called and no `suspend` since. */
  let started = false;
  /** Sounds may be planned. The context's own state still says `running` in an interruption. */
  let ready = false;
  /** One retry for each `wake`, whatever failed. */
  let mayRetry = true;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  /** The newest batch asked for while the engine starts. */
  let held: readonly Cue[] | null = null;

  function start() {
    ready = false;
    if (starting) {
      again = true;
      return;
    }
    starting = true;
    work = work.then(run);
  }

  async function run() {
    let refused: boolean;
    try {
      await loaded;
      // `again` comes from outside, or once from the retry, so refusals alone cannot loop.
      do {
        clearTimeout(retryTimer);
        again = broken = refused = false;
        if (target !== 'run') return;
        try {
          await AudioManager.setAudioSessionActivity(true);
          if (target !== 'run') return;
          started = true;
          await ctx.resume();
        } catch {
          // Already broken: the end of the interruption, or `onerror`, sees to the next start.
          refused = !broken;
          broken = true;
        }
      } while (broken && again);
      if (refused) retry();
      if (broken) return;
      interrupted = false;
      if (target !== 'run') return;
      ready = true;
      const cues = held;
      if (cues) plan(cues, cues.length === 1 ? ALONE_LATE_MS : LATE_MS);
    } finally {
      starting = false;
      held = null;
    }
  }

  function retry() {
    if (!mayRetry) return;
    mayRetry = false;
    retryTimer = setTimeout(() => {
      if (target === 'run') start();
    }, RETRY_MS);
  }

  function stop(afterMs: number) {
    target = 'stop';
    ready = false;
    held = null;
    work = work.then(async () => {
      if (target !== 'stop' || !started) return;
      try {
        if (afterMs > 0) await pause(afterMs);
        if (target !== 'stop') return;
        quietly(voices.halt);
        // The library would not stop it now, but would believe it had: when it starts the engine
        // again at the end of the interruption, no `suspend` would work. So it is stopped then.
        if (interrupted) return;
        await ctx.suspend();
        started = false;
      } catch {
        // It runs on, with nothing to play.
      }
    });
  }

  function plan(cues: readonly Cue[], lateMs: number) {
    quietly(() => {
      if (ctx.state === 'running') voices.play(cues, lateMs);
    });
  }

  /** The engine stopped by itself. Its clock stands still, so what is left would sound later. */
  function onBroken() {
    ready = false;
    broken = true;
    held = null;
    quietly(voices.halt);
  }

  quietly(() => {
    ctx.onerror = () => {
      onBroken();
      retry();
    };
  });
  // Not on Android, where this call takes the audio focus and so stops the player's music.
  if (Platform.OS === 'ios') {
    quietly(() => {
      AudioManager.observeAudioInterruptions(true);
      AudioManager.addSystemEventListener('interruption', ({ type }) => {
        interrupted = type === 'began';
        if (interrupted) {
          clearTimeout(retryTimer);
          onBroken();
        } else if (target === 'run') start();
        // The library has started the engine again by itself.
        else if (target === 'stop') stop(0);
      });
    });
  }
  // At once: what sounded was faded when the app went inactive, and iOS may soon stop all timers.
  AppState.addEventListener('change', (state) => {
    if (state !== 'background') return;
    quietly(voices.halt);
    stop(0);
  });

  return {
    play(cues) {
      if (cues.length === 0) return;
      if (ready) plan(cues, LATE_MS);
      else if (starting) held = cues;
    },
    drop() {
      held = null;
      quietly(voices.drop);
    },
    dropBites() {
      held = held?.filter((cue) => !cue.bite) ?? null;
      quietly(voices.dropBites);
    },
    silence() {
      held = null;
      quietly(voices.silence);
    },
    cut() {
      if (target === 'run') target = 'keep';
      held = null;
      quietly(voices.cut);
    },
    wake() {
      target = 'run';
      mayRetry = true;
      start();
    },
    sleep() {
      quietly(voices.cut);
      stop(FADE_MS + 20);
    },
  };
}

function load(): SoundDevice {
  try {
    if (!TurboModuleRegistry.get('AudioAPIModule')) return NO_SOUND;
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return createDevice(require('react-native-audio-api') as typeof AudioApi);
  } catch {
    return NO_SOUND;
  }
}

export const device: SoundDevice = load();

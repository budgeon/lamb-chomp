/// <reference types="jest" />
/**
 * The adapter over `react-native-audio-api` (sound spec, AC4, AC7, AC17, AC18): what is asked
 * of the library and in which order, when its engine runs, and that no failure gets out.
 * The library is replaced by a recording one, over the fake context.
 *
 * What it cannot show: what is heard, silent mode, other apps' music, a real interruption,
 * and Metro's own handling of a package that throws while it loads.
 */
import type { SoundFile } from '../../play/sound';
import { createFakeContext, fakeBuffer, sounding } from '../__testutils__/fakeContext';
import type { FakeBuffer, FakeContext } from '../__testutils__/fakeContext';
import type * as Device from '../device';
import type { Cue, SoundDevice } from '../player';

const BITES = [42, 112, 182];
const MODULE = 'AudioAPIModule';

const mockPhone = {
  os: 'ios',
  modules: [] as string[],
  appState: [] as ((state: string) => void)[],
  library: () => ({}) as unknown,
};
jest.mock('react-native', () => ({
  Platform: {
    get OS() {
      return mockPhone.os;
    },
  },
  TurboModuleRegistry: { get: (name: string) => (mockPhone.modules.includes(name) ? {} : null) },
  AppState: {
    addEventListener: (_: string, fn: (state: string) => void) => {
      mockPhone.appState.push(fn);
      return { remove() {} };
    },
  },
}));
jest.mock('react-native-audio-api', () => mockPhone.library());
// Each file's own name in place of Metro's number.
for (const file of ['bite1', 'bite2', 'bite3', 'bite4', 'bite5', 'blocked', 'flowerbed', 'clear']) {
  jest.doMock(`../../../assets/sounds/${file}.wav`, () => file);
}

/** Calls that can be made slow or made to fail. */
type Step = 'options' | 'context' | 'decode' | 'session' | 'resume' | 'suspend' | 'source' | 'observe';

let ctx: FakeContext & { state: string; onerror: (() => void) | null };
/** Every call to the library, oldest first. */
let log: string[];
/** The options the session was given. */
let options: unknown;
/** ms each call takes. */
let slow: Partial<Record<Step, number>>;
/** What a call does instead. */
let fail: Partial<Record<Step, () => unknown>>;
let interruption: ((event: { type: 'began' | 'ended' }) => void) | null;
let start: number;
/** Starts of a source while the engine did not run: each could start the engine by itself. */
let unsafeStarts: number;

const rejections: unknown[] = [];
const onRejection = (reason: unknown) => void rejections.push(reason);

const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

function library() {
  const call = (step: Step, name: string = step) => {
    log.push(name);
    return fail[step]?.();
  };
  const later = async (step: Step, name?: string) => {
    call(step, name);
    if (slow[step]) await wait(slow[step]);
  };
  class AudioContext {
    constructor(settings: unknown) {
      call('context', `context ${JSON.stringify(settings)}`);
      const fake = createFakeContext();
      const makeSource = fake.createBufferSource;
      ctx = Object.assign(Object.defineProperties({}, Object.getOwnPropertyDescriptors(fake)) as FakeContext, {
        state: 'suspended',
        onerror: null,
        createBufferSource: () => {
          fail.source?.();
          const source = makeSource();
          const { start: begin } = source;
          source.start = (when: number) => {
            if (ctx.state !== 'running') unsafeStarts += 1;
            begin(when);
          };
          return source;
        },
        decodeAudioData: async (file: SoundFile): Promise<FakeBuffer> => {
          await later('decode', `decode ${file}`);
          return fakeBuffer(file);
        },
        resume: async () => {
          await later('resume');
          ctx.state = 'running';
        },
        suspend: async () => {
          await later('suspend');
          ctx.state = 'suspended';
        },
      });
      return ctx as unknown as AudioContext;
    }
  }
  return {
    AudioContext,
    AudioManager: {
      setSystemOptions: (given: unknown) => {
        options = given;
        call('options');
      },
      setAudioSessionActivity: (on: boolean) => later('session', `session ${on}`),
      observeAudioInterruptions: (on: boolean) => void call('observe', `observe ${on}`),
      addSystemEventListener: (_: string, fn: typeof interruption) => {
        interruption = fn;
        return { remove() {} };
      },
    },
  };
}

/** The adapter as it loads on this phone. */
function load(): SoundDevice {
  let loaded!: typeof Device;
  jest.isolateModules(() => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    loaded = require('../device') as typeof Device;
  });
  return loaded.device;
}

const now = () => performance.now() - start;
const pass = (ms: number) => jest.advanceTimersByTimeAsync(ms);
const appState = (state: string) => mockPhone.appState.forEach((fn) => fn(state));
const cue = (inMs: number, kind: Cue['kind'] = 'bite'): Cue => ({ kind, bite: kind === 'bite', due: performance.now() + inMs });
const engine = () => log.filter((call) => /^(session|resume|suspend)/.test(call));
const played = () => sounding(ctx).map((s) => [Math.round(s.when), s.buffer!.file]);

/** A loaded device with its engine running and the log empty. */
async function awake() {
  const device = load();
  device.wake();
  await pass(0);
  log = [];
  return device;
}

beforeEach(() => {
  jest.useFakeTimers({ doNotFake: ['setImmediate', 'nextTick', 'queueMicrotask'] });
  start = performance.now();
  Object.assign(mockPhone, { os: 'ios', modules: [MODULE], appState: [], library });
  log = [];
  slow = {};
  fail = {};
  interruption = null;
  options = undefined;
  unsafeStarts = 0;
  rejections.length = 0;
  process.on('unhandledRejection', onRejection);
});
afterEach(async () => {
  await pass(2000);
  jest.useRealTimers();
  // Node reports an unhandled rejection once the current step and its promises are done.
  await new Promise((done) => setImmediate(done));
  process.off('unhandledRejection', onRejection);
  expect(rejections).toEqual([]);
  expect(unsafeStarts).toBe(0);
});

const FILES = ['bite1', 'bite2', 'bite3', 'bite4', 'bite5', 'blocked', 'flowerbed', 'clear'];

describe('getting ready (AC18)', () => {
  it('options, context and files at launch, then the session and the engine, in that order', async () => {
    const device = load();
    device.wake();
    await pass(0);
    expect(log).toEqual([
      'options',
      'context {"latencyHint":"interactive"}',
      ...FILES.map((file) => `decode ${file}`),
      'observe true',
      'session true',
      'resume',
    ]);
    // Silent mode mutes, and other apps' music plays on.
    expect(options).toEqual({
      ios: { category: 'ambient', mode: 'default', options: ['mixWithOthers'], notifyOthersOnDeactivation: false },
    });
  });

  it('the engine waits for the files', async () => {
    slow.decode = 80;
    load().wake();
    await pass(79);
    expect(engine()).toEqual([]);
    await pass(1);
    expect(engine()).toEqual(['session true', 'resume']);
  });

  it('sound off at launch: the files, but no session and no engine', async () => {
    const device = load();
    device.sleep();
    await pass(5000);
    expect(log.filter((call) => call.startsWith('decode'))).toHaveLength(FILES.length);
    expect(engine()).toEqual([]);
  });

  it('on Android it does not take the audio focus, which would stop other apps’ music', async () => {
    mockPhone.os = 'android';
    const device = await awake();
    expect(interruption).toBeNull();
    device.play([cue(0)]);
    expect(played()).toEqual([[0, 'bite1']]);
  });
});

describe('nothing is planned while the engine does not run', () => {
  it('a run that waited follows the late rule: the bite 78 ms late is skipped, the rest keeps its gaps', async () => {
    slow.resume = 120;
    const device = load();
    device.wake();
    device.play(BITES.map((ms) => cue(ms)));
    await pass(119);
    expect(ctx.sources).toEqual([]);
    await pass(1);
    expect(played()).toEqual([[120, 'bite1'], [190, 'bite2']]);
  });

  it.each([
    [300, [[300, 'bite1']]],
    [301, []],
  ])('the one bite that proves the switch, after a start of %i ms', async (ms, expected) => {
    slow.resume = ms;
    const device = load();
    device.wake();
    device.play([cue(0)]);
    await pass(ms);
    expect(played()).toEqual(expected);
  });

  it('only the newest batch waits', async () => {
    slow.resume = 20;
    const device = load();
    device.wake();
    device.play(BITES.map((ms) => cue(ms)));
    device.drop();
    device.play([cue(100, 'blocked')]);
    await pass(20);
    expect(played()).toEqual([[100, 'blocked']]);
  });

  it.each([
    ['drop', []],
    ['silence', []],
    ['cut', []],
    ['sleep', []],
    ['dropBites', [[182, 'flowerbed']]],
  ] as const)('%s reaches a batch that waits', async (call, expected) => {
    slow.resume = 20;
    const device = load();
    device.wake();
    device.play([cue(42), cue(182, 'flowerbed')]);
    device[call]();
    if (call === 'cut' || call === 'sleep') device.wake();
    await pass(100);
    expect(played()).toEqual(expected);
  });

  it('without a start under way a batch is gone', async () => {
    const device = load();
    device.play([cue(0)]);
    device.wake();
    await pass(0);
    expect(played()).toEqual([]);
  });

  it('nothing is planned when the context says it does not run', async () => {
    const device = await awake();
    ctx.state = 'suspended';
    device.play([cue(0)]);
    expect(ctx.sources).toEqual([]);
  });
});

describe('few starts, one at a time (#1238)', () => {
  it('five quick wakes share one start', async () => {
    slow.resume = 30;
    const device = load();
    for (let i = 0; i < 5; i += 1) device.wake();
    await pass(10);
    device.wake();
    await pass(1000);
    expect(engine()).toEqual(['session true', 'resume']);
  });

  it('a wake while it stops waits for the stop', async () => {
    slow.suspend = 40;
    const device = await awake();
    appState('background');
    await pass(10);
    device.wake();
    await pass(29);
    expect(log).toEqual(['suspend']);
    await pass(1);
    expect(log).toEqual(['suspend', 'session true', 'resume']);
    device.play([cue(0)]);
    expect(played()).toHaveLength(1);
  });

  it('a stop while it starts waits for the start', async () => {
    slow.resume = 40;
    const device = load();
    device.wake();
    await pass(10);
    device.sleep();
    await pass(29);
    expect(engine()).toEqual(['session true', 'resume']);
    await pass(100);
    expect(engine()).toEqual(['session true', 'resume', 'suspend']);
  });

  it('turned off and on again before the engine stopped: it runs on, and the proof bite sounds', async () => {
    const device = await awake();
    device.sleep();
    device.wake();
    device.play([cue(0)]);
    await pass(1000);
    expect(log).not.toContain('suspend');
    expect(played()).toHaveLength(1);
  });
});

describe('leaving and coming back (AC7)', () => {
  it('sleep fades first and then stops the engine, once', async () => {
    const device = await awake();
    device.play([cue(0, 'clear')]);
    await pass(100);
    device.sleep();
    device.sleep();
    expect(ctx.gains[0].steps).toHaveLength(2);
    await pass(30);
    expect(log).toEqual([]);
    await pass(1000);
    expect(log).toEqual(['suspend']);
  });

  it('inactive (cut) keeps the engine; background stops it at once, also when the app cuts again after', async () => {
    const device = await awake();
    device.play([cue(0, 'clear')]);
    await pass(100);
    device.cut();
    appState('inactive');
    await pass(1000);
    expect(log).toEqual([]);
    appState('background');
    device.cut();
    await pass(0);
    expect(log).toEqual(['suspend']);
    appState('active');
    await pass(1000);
    expect(log).toEqual(['suspend']);
  });

  it('nothing is left that could sound on return, even without inactive before background', async () => {
    const device = await awake();
    device.play([cue(0, 'clear'), cue(500, 'flowerbed')]);
    await pass(100);
    appState('background');
    expect(ctx.sources.every((s) => s.stopAt === 100)).toBe(true);
  });

  it('an interruption: silent at once, nothing planned, and the engine starts again when it ends', async () => {
    const device = await awake();
    device.play([cue(0, 'clear')]);
    await pass(100);
    interruption!({ type: 'began' });
    expect(ctx.sources[0].stopAt).toBe(100);
    device.play([cue(0)]);
    await pass(500);
    expect(log).toEqual([]);
    interruption!({ type: 'ended' });
    await pass(0);
    expect(log).toEqual(['session true', 'resume']);
    expect(ctx.sources).toHaveLength(1);
    device.play([cue(0)]);
    expect(ctx.sources).toHaveLength(2);
  });

  it.each([
    ['the app away', (device: SoundDevice) => device.cut()],
    ['the app in the background', () => appState('background')],
    ['sound off', (device: SoundDevice) => device.sleep()],
  ])('an interruption that ends with %s starts nothing', async (_, leave) => {
    const device = await awake();
    interruption!({ type: 'began' });
    leave(device);
    await pass(1000);
    log = [];
    interruption!({ type: 'ended' });
    await pass(1000);
    expect(log).toEqual([]);
    device.wake();
    await pass(0);
    expect(log).toEqual(['session true', 'resume']);
  });

  it('an interruption during a start: started again when it ends', async () => {
    slow.resume = 50;
    const device = load();
    device.wake();
    await pass(10);
    interruption!({ type: 'began' });
    interruption!({ type: 'ended' });
    await pass(1000);
    expect(engine()).toEqual(['session true', 'resume', 'session true', 'resume']);
    device.play([cue(0)]);
    expect(played()).toHaveLength(1);
  });
});

describe('the engine fails by itself', () => {
  it('nothing is planned; one more try after 500 ms, and no loop', async () => {
    const device = await awake();
    ctx.onerror!();
    device.play([cue(0)]);
    await pass(499);
    expect(log).toEqual([]);
    await pass(1);
    expect(log).toEqual(['session true', 'resume']);
    device.play([cue(0)]);
    expect(ctx.sources).toHaveLength(1);
    ctx.onerror!();
    await pass(10000);
    expect(log).toHaveLength(2);
    // Coming back to the app is a new chance.
    device.wake();
    await pass(0);
    expect(log).toHaveLength(4);
  });

  it('no try when sound was turned off meanwhile', async () => {
    const device = await awake();
    ctx.onerror!();
    device.sleep();
    await pass(10000);
    expect(log).not.toContain('resume');
  });
});

describe('no error and no unhandled rejection (AC17)', () => {
  /** Everything the app can ask, twice. */
  async function useIt() {
    const device = load();
    for (let i = 0; i < 2; i += 1) {
      device.wake();
      await pass(100);
      device.play([cue(0), cue(200, 'flowerbed')]);
      device.play([cue(0, 'blocked')]);
      await pass(50);
      device.dropBites();
      device.silence();
      device.drop();
      if (mockPhone.appState.length > 0 && interruption) {
        interruption({ type: 'began' });
        interruption({ type: 'ended' });
      }
      ctx?.onerror?.();
      device.cut();
      appState('background');
      device.wake();
      await pass(1000);
      device.sleep();
      await pass(1000);
    }
    return device;
  }

  it('the module is missing: the library is not even loaded', async () => {
    mockPhone.modules = [];
    const loaded = jest.fn(library);
    mockPhone.library = loaded;
    await useIt();
    expect(loaded).not.toHaveBeenCalled();
    expect(mockPhone.appState).toEqual([]);
  });

  it('the library throws while it loads', async () => {
    mockPhone.library = () => {
      throw new Error('no library');
    };
    await useIt();
  });

  const STEPS: Step[] = ['options', 'context', 'decode', 'session', 'resume', 'suspend', 'source', 'observe'];
  it.each(STEPS)('%s fails', async (step) => {
    const failed = jest.fn(() => {
      throw new Error(`no ${step}`);
    });
    fail[step] = failed;
    await useIt();
    expect(failed).toHaveBeenCalled();
    // The engine never starts without its session.
    if (step === 'options' || step === 'session') expect(log).not.toContain('resume');
  });

  it('a source that cannot be stopped', async () => {
    const device = await awake();
    device.play([cue(0, 'clear'), cue(400, 'flowerbed')]);
    for (const source of ctx.sources) {
      source.stop = () => {
        throw new Error('no stop');
      };
    }
    for (const call of ['drop', 'dropBites', 'silence', 'cut', 'sleep'] as const) expect(() => device[call]()).not.toThrow();
    expect(() => appState('background')).not.toThrow();
    await pass(1000);
    expect(log).toEqual(['suspend']);
  });

  it('one file does not decode: the others sound', async () => {
    fail.decode = () => {
      if (log.at(-1) === 'decode blocked') throw new Error('no file');
    };
    const device = await awake();
    device.play([cue(0, 'blocked')]);
    device.play([cue(0, 'clear')]);
    expect(played()).toEqual([[now(), 'clear']]);
  });
});

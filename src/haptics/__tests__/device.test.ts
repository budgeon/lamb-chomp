/// <reference types="jest" />
/**
 * The adapter over `expo-haptics` (haptics spec, AC8): the call each pulse
 * makes, and that a phone without haptics never gives an error. The package is
 * real; only its native module is replaced.
 *
 * What it cannot show: how a pulse feels (AC26).
 */
import type { PulseKind } from '../../play/haptics';
import type * as Device from '../device';
import type * as App from '../haptics';

const mockPhone = { os: 'ios', module: null as null | Record<string, (arg?: string) => Promise<void>> };
jest.mock('react-native', () => ({
  Platform: {
    get OS() {
      return mockPhone.os;
    },
  },
}));
jest.mock('expo', () => ({
  requireOptionalNativeModule: () => mockPhone.module,
  Platform: {
    get OS() {
      return mockPhone.os;
    },
  },
  UnavailabilityError: Error,
}));

const KINDS: PulseKind[] = ['light', 'medium', 'heavy', 'soft', 'rigid', 'selection', 'success', 'warning', 'error'];

const rejections: unknown[] = [];
const onRejection = (reason: unknown) => void rejections.push(reason);
/** Node reports an unhandled rejection once the current step and its promises are done. */
const settled = () => new Promise((done) => setImmediate(done));

/** The adapter as it loads on this phone. */
function load(): typeof Device {
  let loaded!: typeof Device;
  jest.isolateModules(() => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    loaded = require('../device') as typeof Device;
  });
  return loaded;
}

/** A native module that writes down its calls; `fail` replaces what each one does. */
function nativeModule(log: string[], fail?: () => Promise<void>) {
  const call = (name: string) => (arg?: string) => {
    log.push(arg === undefined ? name : `${name} ${arg}`);
    return fail ? fail() : Promise.resolve();
  };
  return {
    impactAsync: call('impact'),
    notificationAsync: call('notification'),
    selectionAsync: call('selection'),
    performHapticsAsync: call('android'),
  };
}

beforeEach(() => {
  mockPhone.os = 'ios';
  mockPhone.module = null;
  rejections.length = 0;
  process.on('unhandledRejection', onRejection);
});
afterEach(() => {
  process.off('unhandledRejection', onRejection);
  jest.dontMock('expo-haptics');
  jest.useRealTimers();
});

const IOS = [
  'impact light',
  'impact medium',
  'impact heavy',
  'impact soft',
  'impact rigid',
  'selection',
  'notification success',
  'notification warning',
  'notification error',
];

it.each([
  ['ios', IOS],
  ['android', IOS.map((call) => (call === 'impact light' || call === 'selection' ? 'android clock-tick' : call))],
])('%s: each pulse makes its own call', async (os, expected) => {
  const log: string[] = [];
  mockPhone.os = os;
  mockPhone.module = nativeModule(log);
  const { device } = load();
  for (const kind of KINDS) device.pulse(kind);
  await settled();
  expect(log).toEqual(expected);
});

describe('no error and no unhandled rejection (AC8)', () => {
  async function pulseAll() {
    const { device } = load();
    for (const kind of KINDS) expect(() => device.pulse(kind)).not.toThrow();
    await settled();
    expect(rejections).toEqual([]);
  }

  it.each(['ios', 'android'])('%s: the native module is missing', async (os) => {
    mockPhone.os = os;
    await pulseAll();
  });

  it('the native calls reject', async () => {
    const log: string[] = [];
    mockPhone.module = nativeModule(log, () => Promise.reject(new Error('no engine')));
    await pulseAll();
    expect(log).toEqual(IOS);
  });

  it('the native calls throw', async () => {
    const log: string[] = [];
    mockPhone.module = nativeModule(log, () => {
      throw new Error('no engine');
    });
    await pulseAll();
    expect(log).toEqual(IOS);
  });

  it('the package itself throws', async () => {
    const fail = jest.fn(() => {
      throw new Error('no package');
    });
    jest.doMock('expo-haptics', () => ({
      AndroidHaptics: {},
      ImpactFeedbackStyle: {},
      NotificationFeedbackType: {},
      impactAsync: fail,
      notificationAsync: fail,
      selectionAsync: fail,
      performAndroidHapticsAsync: fail,
    }));
    await pulseAll();
    expect(fail).toHaveBeenCalledTimes(KINDS.length);
  });
});

it("the app's haptics play a plan on the device, on the real clock", () => {
  jest.useFakeTimers();
  const log: string[] = [];
  mockPhone.module = nativeModule(log);
  let app!: typeof App;
  jest.isolateModules(() => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    app = require('../haptics') as typeof App;
  });
  app.haptics.play([{ at: 42, kind: 'light', bite: true }, { at: 112, kind: 'light', bite: true }]);
  jest.advanceTimersByTime(41);
  expect(log).toEqual([]);
  jest.advanceTimersByTime(1);
  expect(log).toEqual(['impact light']);
  app.haptics.stop();
  jest.advanceTimersByTime(1000);
  expect(log).toHaveLength(1);
});

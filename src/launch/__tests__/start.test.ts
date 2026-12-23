/// <reference types="jest" />
/**
 * The app's entry, `index.ts` (icon and splash: AC9, AC11, AC19): the splash is held before
 * App's modules load, and the app still opens when that is not possible.
 *
 * What it cannot model: iOS showing the storyboard (Verify).
 */
import type * as Launch from '../launch';

const mockLog: string[] = [];
const mockNative = {
  module: null as null | { preventAutoHideAsync: () => Promise<unknown>; setOptions: (o: unknown) => void; hide: () => void },
};
jest.mock('expo', () => ({
  registerRootComponent: () => mockLog.push('register'),
  // What `expo-splash-screen` itself uses.
  requireOptionalNativeModule: () => mockNative.module,
  isRunningInExpoGo: () => false,
}));
jest.mock('../../../App', () => {
  mockLog.push('App loads');
  return { __esModule: true, default: () => null };
});

const rejections: unknown[] = [];
const onRejection = (reason: unknown) => void rejections.push(reason);
/** Node reports an unhandled rejection once the current step and its promises are done. */
const settled = () => new Promise((done) => setImmediate(done));

/** Opens the app. Returns whether it is under the splash. */
function open(): () => boolean {
  let covering = () => false;
  jest.isolateModules(() => {
    /* eslint-disable @typescript-eslint/no-require-imports */
    require('../../../index');
    covering = (require('../launch') as typeof Launch).launch.covering;
    /* eslint-enable @typescript-eslint/no-require-imports */
  });
  return covering;
}

beforeEach(() => {
  // Not the safety limit's 3 s.
  jest.useFakeTimers({ doNotFake: ['setImmediate'] });
  mockLog.length = 0;
  rejections.length = 0;
  process.on('unhandledRejection', onRejection);
});
afterEach(() => {
  process.off('unhandledRejection', onRejection);
  jest.useRealTimers();
});

it('holds the splash once, with a 200 ms fade, before App loads', async () => {
  mockNative.module = {
    preventAutoHideAsync: async () => {
      mockLog.push('prevent');
      return true;
    },
    setOptions: (options) => mockLog.push(`options ${JSON.stringify(options)}`),
    hide: () => mockLog.push('hide'),
  };
  const covering = open();
  expect(covering()).toBe(true);
  await settled();
  expect(covering()).toBe(true);
  expect(mockLog).toEqual(['prevent', 'options {"fade":true,"duration":200}', 'App loads', 'register']);
});

it('opens the app without the native module', async () => {
  mockNative.module = null;
  const covering = open();
  await settled();
  expect(covering()).toBe(false);
  expect(mockLog).toEqual(['App loads', 'register']);
  expect(rejections).toEqual([]);
});

it('opens the app when the splash cannot be held', async () => {
  mockNative.module = {
    preventAutoHideAsync: () => Promise.reject(new Error('no splash')),
    setOptions: () => {},
    hide: () => {},
  };
  const covering = open();
  await settled();
  expect(covering()).toBe(false);
  expect(mockLog).toEqual(['App loads', 'register']);
  expect(rejections).toEqual([]);
});

/// <reference types="jest" />
/**
 * When the splash leaves (icon and splash: AC9, AC11, AC12, AC19). Pictures and "laid out"
 * are reported by hand, on fake timers and frames (one frame is 16 ms).
 */
import { FADE_MS, MIN_MS, SAFETY_MS, createLaunch } from '../launch';
import type { Launch } from '../launch';

let launch: Launch;
const splash = {
  preventAutoHideAsync: jest.fn(() => Promise.resolve<unknown>(true)),
  setOptions: jest.fn(),
  hide: jest.fn(),
};
const wait = (ms: number) => jest.advanceTimersByTime(ms);
/** Starts it `MIN_MS` ago, so the minimum no longer keeps the splash. */
const startEarlier = () => {
  launch.start(splash);
  wait(MIN_MS);
};
const hides = () => splash.hide.mock.calls.length;

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  // React Native's Jest preset has frames of 0 ms.
  jest.spyOn(globalThis, 'requestAnimationFrame').mockImplementation((frame) => Number(setTimeout(() => frame(0), 16)));
  launch = createLaunch();
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

it('start keeps the splash up and sets a 200 ms fade, once', () => {
  launch.start(splash);
  launch.start(splash);
  expect(splash.preventAutoHideAsync).toHaveBeenCalledTimes(1);
  expect(splash.setOptions.mock.calls).toEqual([[{ fade: true, duration: 200 }]]);
  expect(FADE_MS).toBe(200);
  expect(hides()).toBe(0);
});

it('hides once, within 100 ms of ready, and not in the same step', () => {
  startEarlier();
  wait(500);
  expect(hides()).toBe(0);
  launch.screenReady();
  expect(hides()).toBe(0);
  wait(100);
  expect(hides()).toBe(1);
  wait(2 * SAFETY_MS);
  expect(hides()).toBe(1);
});

it('waits for every held picture, whichever comes last', () => {
  startEarlier();
  const [a, b] = [launch.hold(), launch.hold()];
  a();
  launch.screenReady();
  wait(1000);
  expect(hides()).toBe(0);
  b();
  wait(100);
  expect(hides()).toBe(1);
});

it('pictures alone do not hide it', () => {
  startEarlier();
  launch.hold()();
  wait(1000);
  expect(hides()).toBe(0);
});

it('a second release of one picture does not count for another', () => {
  startEarlier();
  const [a, b] = [launch.hold(), launch.hold()];
  launch.screenReady();
  a();
  a();
  wait(1000);
  expect(hides()).toBe(0);
  b();
  wait(100);
  expect(hides()).toBe(1);
});

it('a picture that mounts while the screen settles is waited for', () => {
  startEarlier();
  launch.screenReady();
  wait(16);
  const release = launch.hold();
  wait(1000);
  expect(hides()).toBe(0);
  release();
  // The two frames start again.
  wait(16);
  expect(hides()).toBe(0);
  wait(84);
  expect(hides()).toBe(1);
});

it('never ready: hides at 3000 ms from start, not at 2999', () => {
  launch.start(splash);
  wait(1000);
  launch.hold();
  wait(1999);
  expect(hides()).toBe(0);
  wait(1);
  expect(hides()).toBe(1);
  expect(SAFETY_MS).toBe(3000);
});

it('a picture that never loads: hides at 3000 ms, and a late release adds nothing', () => {
  launch.start(splash);
  const release = launch.hold();
  launch.screenReady();
  wait(2999);
  expect(hides()).toBe(0);
  wait(1);
  expect(hides()).toBe(1);
  release();
  launch.screenReady();
  wait(SAFETY_MS);
  expect(hides()).toBe(1);
});

it('leaves no timer or frame behind, and later reports start none', () => {
  startEarlier();
  launch.screenReady();
  wait(100);
  expect(jest.getTimerCount()).toBe(0);
  launch.hold()();
  launch.screenReady();
  launch.start(splash);
  expect(jest.getTimerCount()).toBe(0);
  expect(hides()).toBe(1);
});

it('does nothing before start', () => {
  const release = launch.hold();
  launch.screenReady();
  release();
  expect(jest.getTimerCount()).toBe(0);
  expect(hides()).toBe(0);
});

describe('the minimum time (AC12)', () => {
  it('ready early: still there at 1499 ms, hidden within 100 ms of 1500', () => {
    launch.start(splash);
    launch.screenReady();
    wait(1499);
    expect(hides()).toBe(0);
    wait(101);
    expect(hides()).toBe(1);
    expect(MIN_MS).toBe(1500);
  });

  it('ready at 2000 ms: hidden within 100 ms, with no further wait', () => {
    launch.start(splash);
    wait(2000);
    expect(hides()).toBe(0);
    launch.screenReady();
    wait(100);
    expect(hides()).toBe(1);
  });

  it('a picture that mounts during the wait is waited for', () => {
    launch.start(splash);
    launch.screenReady();
    wait(1000);
    const release = launch.hold();
    wait(1000);
    expect(hides()).toBe(0);
    release();
    wait(100);
    expect(hides()).toBe(1);
  });
});

describe('covering the app (AC19)', () => {
  /** What `covering` was at each `hide`, and at each call of a listener. */
  const seen: string[] = [];
  beforeEach(() => {
    seen.length = 0;
    splash.hide.mockImplementation(() => void seen.push(`hide ${launch.covering()}`));
    launch.subscribe(() => seen.push(`listener ${launch.covering()}`));
  });
  afterEach(() => splash.hide.mockReset());

  it.each([
    ['ready', () => launch.screenReady()],
    ['the safety limit', () => {}],
  ])('lasts from start until hide, by %s, and tells its listeners once', async (_name, report) => {
    expect(launch.covering()).toBe(false);
    launch.start(splash);
    report();
    await Promise.resolve();
    wait(MIN_MS);
    expect(launch.covering()).toBe(true);
    expect(seen).toEqual([]);
    wait(MIN_MS);
    expect(seen).toEqual(['listener false', 'hide false']);
    launch.screenReady();
    launch.start(splash);
    wait(2 * SAFETY_MS);
    expect(launch.covering()).toBe(false);
    expect(seen).toHaveLength(2);
  });

  it('a listener that has left is not told', () => {
    const gone = jest.fn();
    launch.subscribe(gone)();
    launch.start(splash);
    wait(SAFETY_MS);
    expect(launch.covering()).toBe(false);
    expect(gone).not.toHaveBeenCalled();
  });

  it.each([
    ['there is no native splash', () => Promise.resolve(undefined)],
    ['it cannot be held', () => Promise.reject(new Error('no splash'))],
  ])('covers nothing when %s', async (_name, prevent) => {
    launch.start({ ...splash, preventAutoHideAsync: prevent });
    await Promise.resolve();
    await Promise.resolve();
    expect(launch.covering()).toBe(false);
    expect(seen).toEqual(['listener false']);
  });
});

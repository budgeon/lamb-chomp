/// <reference types="jest" />
/**
 * The sound player (sound spec, AC3, AC4, AC6, AC7, AC9): what is planned and with
 * which times, what is dropped, what is asked to stop, and when the device is told to
 * get ready. On Jest's fake clock, with a device that starts each cue at its time.
 */
import type { Plan } from '../../play/haptics';
import { SOUND_PLANS } from '../../play/sound';
import type { SoundKind } from '../../play/sound';
import { createFakeDevice } from '../__testutils__/fakeDevice';
import type { Call, FakeDevice } from '../__testutils__/fakeDevice';
import { createSounds } from '../player';
import type { Sounds } from '../player';

let fake: FakeDevice;
let sounds: Sounds;
/** When the test began. */
let start: number;

const now = () => Math.round(performance.now() - start);
/** Time passes until `ms` after the start. */
const to = (ms: number) => void jest.advanceTimersByTime(ms - now());
/** What started, or was asked to stop or get ready, as [ms, call]. */
const log = (): [number, Call][] => fake.log.map(({ at, call }) => [Math.round(at - start), call]);
/** Every call to the device; a `play` as its cues, [ms, kind]. */
const asked = () =>
  fake.asked.map((a) =>
    typeof a === 'string' ? a : a.map(({ due, kind }): [number, SoundKind] => [Math.round(due - start), kind]),
  );

beforeEach(() => {
  jest.useFakeTimers();
  start = performance.now();
  fake = createFakeDevice();
  sounds = createSounds(fake, () => performance.now());
});
afterEach(() => void jest.useRealTimers());

const run = (bites: number[], cells: number, end: 'open' | 'failed' | 'cleared' = 'open') =>
  SOUND_PLANS.run({ id: 1, sheep: 0, from: 0, to: cells, cells, bites }, end, false);

const PLANS: [string, Plan<SoundKind>][] = [
  ['bites', run([0, 1, 2], 3)],
  ['a flowerbed', run([0], 3, 'failed')],
  ['a blocked swipe', SOUND_PLANS.blocked],
  ['a clear', SOUND_PLANS.clear(false)],
];

describe('playing (AC3, AC4)', () => {
  it('a run is handed over whole, each sound with its time; a stall afterwards changes nothing', () => {
    sounds.play(run([0, 1, 2], 4, 'failed'));
    const whole = ['drop', [[42, 'bite'], [112, 'bite'], [182, 'bite'], [282, 'flowerbed']]];
    expect(asked()).toEqual(whole);
    expect(fake.asked[1]).toMatchObject([{ bite: true }, { bite: true }, { bite: true }, { bite: false }]);
    // Its only timers are the device's own, one for each cue: the player waits for nothing.
    expect(jest.getTimerCount()).toBe(4);
    to(200);
    to(1000);
    expect(asked()).toEqual(whole);
    expect(log()).toEqual([[42, 'bite'], [112, 'bite'], [182, 'bite'], [282, 'flowerbed']]);
  });

  it('a blocked sound comes 100 ms after the last bite, also when stop came between', () => {
    sounds.play(run([0, 1], 2));
    to(140);
    sounds.dropBites();
    sounds.play(SOUND_PLANS.blocked);
    expect(asked().slice(-1)).toEqual([[[212, 'blocked']]]);
    to(300);
    sounds.play(SOUND_PLANS.bite);
    to(310);
    sounds.stop();
    sounds.play(SOUND_PLANS.blocked);
    expect(asked().slice(-1)).toEqual([[[400, 'blocked']]]);
  });

  it('bites dropped before their time do not hold a blocked sound back', () => {
    sounds.play(run([0, 1], 2));
    to(30);
    sounds.dropBites();
    sounds.play(SOUND_PLANS.blocked);
    to(5000);
    expect(log()).toEqual([[30, 'blocked']]);
  });

  it('a new swipe replaces what waits and lets what sounds finish', () => {
    sounds.play(run([0, 1, 2], 3));
    to(50);
    sounds.play(SOUND_PLANS.blocked);
    to(200);
    sounds.play(SOUND_PLANS.blocked);
    to(5000);
    expect(log()).toEqual([[42, 'bite'], [142, 'blocked'], [200, 'blocked']]);
  });

  it('an empty plan only drops', () => {
    sounds.play(run([0, 1], 3, 'failed'));
    to(50);
    fake.reset();
    sounds.play([]);
    expect(asked()).toEqual(['drop']);
    to(5000);
    expect(log()).toEqual([]);
  });

  it('dropBites keeps the flowerbed', () => {
    sounds.play(run([0, 1], 3, 'failed'));
    to(50);
    sounds.dropBites();
    to(5000);
    expect(log()).toEqual([[42, 'bite'], [212, 'flowerbed']]);
  });

  it.each([
    ['250 ms away: planned for now', 100, 100],
    ['just over 50 ms away: planned for now', 299, 299],
    ['50 ms away: left', 300, 350],
    ['already started: left', 400, 350],
  ])('skipWait with a clear %s', (_, skipAt, soundsAt) => {
    sounds.play(SOUND_PLANS.clear(false));
    to(skipAt);
    fake.asked = [];
    sounds.skipWait();
    expect(asked()).toEqual(skipAt === soundsAt ? ['drop', [[soundsAt, 'clear']]] : []);
    sounds.skipWait();
    to(5000);
    expect(log()).toEqual([[soundsAt, 'clear']]);
  });
});

describe('stopping (AC6, AC7, AC9)', () => {
  const STOPS: [string, Call, () => void][] = [
    ['stop', 'silence', () => sounds.stop()],
    ['the switch', 'sleep', () => sounds.setEnabled(false)],
    ['leaving the app', 'cut', () => sounds.setForeground(false)],
  ];
  const cases = STOPS.flatMap(([name, call, stop]) =>
    PLANS.flatMap(([what, plan]) =>
      // While most of it waits, and once it has all started.
      [30, 400].map((at) => [name, what, at, call, stop, plan] as const),
    ),
  );

  it.each(cases)('%s during %s, at %i ms: the one call at once, and nothing after it', (_name, _what, at, call, stop, plan) => {
    sounds.play(plan);
    to(at);
    fake.reset();
    stop();
    expect(asked()).toEqual([call]);
    expect(log()).toEqual([[at, call]]);
    sounds.skipWait();
    to(5000);
    expect(asked()).toEqual([call]);
    expect(log()).toEqual([[at, call]]);
  });

  it.each([
    ['sound off', (on: boolean) => sounds.setEnabled(on)],
    ['the app away', (on: boolean) => sounds.setForeground(on)],
  ])('%s: nothing is planned, and nothing is made up for later', (_, set) => {
    set(false);
    fake.reset();
    for (const [, plan] of PLANS) {
      sounds.play(plan);
      to(now() + 1000);
    }
    sounds.skipWait();
    expect(asked()).toEqual([]);
    set(true);
    to(9000);
    expect(asked()).toEqual(['wake']);
    expect(log()).toEqual([[4000, 'wake']]);
    sounds.play(SOUND_PLANS.bite);
    expect(log().slice(1)).toEqual([[9000, 'bite']]);
  });
});

it('wakes the device only with sound on and the app in front', () => {
  sounds.setEnabled(false);
  sounds.setForeground(false);
  sounds.setForeground(true);
  sounds.setForeground(false);
  sounds.setEnabled(true);
  expect(asked()).not.toContain('wake');
  sounds.setForeground(true);
  expect(asked().filter((call) => call === 'wake')).toHaveLength(1);
});

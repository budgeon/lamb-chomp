/// <reference types="jest" />
/**
 * From planned sounds to sources on the audio clock (sound spec, AC2, AC4, AC6), over a fake
 * context on Jest's clock. The last part puts the real player on top, because only the two
 * together show that a skipped clear sounds once.
 *
 * What it cannot show: what is heard, and whether a fade clicks.
 */
import * as fc from 'fast-check';

import { SOUND_PLANS } from '../../play/sound';
import type { SoundKind } from '../../play/sound';
import { createFakeContext, fakeBuffers, sounding } from '../__testutils__/fakeContext';
import type { FakeContext } from '../__testutils__/fakeContext';
import { createSounds } from '../player';
import type { Cue, SoundDevice } from '../player';
import { FADE_MS, createVoices } from '../voices';
import type { Voices } from '../voices';

/** A stopped sound is silent within this many ms. */
const SILENCE_MS = 100;

let ctx: FakeContext;
let voices: Voices;
/** When the test began: ms 0 of the audio clock too. */
let start: number;

const now = () => performance.now() - start;
const to = (ms: number) => void jest.advanceTimersByTime(ms - now());

function setUp(latencyMs: number, buffers: Parameters<typeof createVoices>[1] = fakeBuffers()) {
  start = performance.now();
  ctx = createFakeContext(latencyMs);
  voices = createVoices(ctx, buffers as ReturnType<typeof fakeBuffers>, () => performance.now());
}

/** A sound due `at` ms after the start of the test. */
const cue = (at: number, kind: SoundKind = 'bite'): Cue => ({ kind, bite: kind === 'bite', due: start + at });
const round = (ms: number) => Math.round(ms * 1000) / 1000;
/** What sounds, as [ms on the audio clock, file]. */
const played = () => sounding(ctx).map((s) => [round(s.when), s.buffer!.file]);
const times = () => sounding(ctx).map((s) => round(s.when));
const files = () => sounding(ctx).map((s) => s.buffer!.file);

beforeEach(() => {
  jest.useFakeTimers();
  setUp(0);
});
afterEach(() => void jest.useRealTimers());

describe('when it plays (AC4)', () => {
  it('any run keeps its gaps, at any latency', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 500 }),
        // The first may be late, but not so late that it is skipped.
        fc.integer({ min: -70, max: 600 }),
        fc.array(fc.integer({ min: 1, max: 400 }), { maxLength: 12 }),
        fc.boolean(),
        (latency, first, gaps, bed) => {
          setUp(latency);
          const at = gaps.reduce((all, gap) => [...all, all[all.length - 1] + gap], [first]);
          voices.play(at.map((ms, i) => cue(ms, bed && i > 0 && i === at.length - 1 ? 'flowerbed' : 'bite')));
          const got = times();
          expect(got).toHaveLength(at.length);
          got.forEach((ms, i) => expect(ms - got[0]).toBeCloseTo(at[i] - first, 2));
        },
      ),
    );
  });

  it.each([
    ['15.0 ms, all of it', 15, [27, 97, 167]],
    ['33.7 ms, all of it', 33.7, [8.3, 78.3, 148.3]],
    ['200 ms, the 34 ms there are', 200, [8, 78, 148]],
    ['none', 0, [42, 112, 182]],
    ['not a number, so none', NaN, [42, 112, 182]],
    ['below zero, so none', -5, [42, 112, 182]],
  ])('makes up for the latency: %s', (_, latency, expected) => {
    setUp(latency);
    voices.play([cue(42), cue(112), cue(182)]);
    expect(times()).toEqual(expected);
  });

  it('reads the latency again for each batch', () => {
    setUp(15);
    voices.play([cue(42)]);
    ctx.outputLatency = 0.03;
    voices.play([cue(1042)]);
    expect(times()).toEqual([27, 1012]);
  });

  it('a clear has notice enough for 200 ms', () => {
    setUp(200);
    voices.play([cue(350, 'clear')]);
    expect(played()).toEqual([[150, 'clear']]);
  });

  it('a sound due now starts now', () => {
    setUp(33.7);
    to(500);
    voices.play([cue(500, 'blocked')]);
    expect(played()).toEqual([[500, 'blocked']]);
  });

  it('with 200 ms, a blocked sound still comes 100 ms after the last bite', () => {
    setUp(200);
    voices.play([cue(42), cue(112)]);
    to(130);
    voices.drop();
    voices.play([cue(212, 'blocked')]);
    expect(times()).toEqual([8, 78, 178]);
  });

  it('a bite that was dropped does not hold a blocked sound back', () => {
    setUp(200);
    voices.play([cue(300), cue(370)]);
    voices.drop();
    voices.play([cue(20, 'blocked')]);
    expect(played()).toEqual([[8, 'blocked']]);
  });

  it('skips what is more than 70 ms late, whatever it is, and never plays a burst', () => {
    to(200);
    voices.play([cue(61), cue(131), cue(201), cue(271, 'flowerbed')]);
    expect(played()).toEqual([[200, 'bite1'], [270, 'bite2'], [340, 'flowerbed']]);
    voices.play([cue(129, 'clear')]);
    voices.play([cue(-101, 'clear')], 300);
    expect(files()).not.toContain('clear');
    voices.play([cue(-100, 'clear')], 300);
    expect(files()).toContain('clear');
  });
});

describe('bites (AC2)', () => {
  it('never the same one twice in a row, also across runs and after a drop', () => {
    voices.play([42, 112, 182, 252, 322, 392].map((ms) => cue(ms)));
    expect(files()).toEqual(['bite1', 'bite2', 'bite3', 'bite4', 'bite5', 'bite1']);
    to(1000);
    voices.play([1042, 1112, 1182, 1252, 1322].map((ms) => cue(ms)));
    to(1060);
    // Only the first of the five has started.
    voices.drop();
    voices.play([cue(1200)]);
    expect(files().slice(6)).toEqual(['bite2', 'bite3']);
  });

  it('a file that did not decode is skipped: the other bites take turns, and no other sound changes', () => {
    const { bite2: _bite, clear: _clear, ...whole } = fakeBuffers();
    setUp(0, whole);
    voices.play([cue(42), cue(112), cue(400, 'flowerbed')]);
    voices.play([cue(900, 'clear')]);
    expect(files()).toEqual(['bite1', 'bite3', 'flowerbed']);
    expect(() => setUp(0, {})).not.toThrow();
    voices.play([cue(42), cue(400, 'flowerbed')]);
    expect(files()).toEqual([]);
  });

  it('a new bite stops nothing', () => {
    voices.play([cue(42), cue(112)]);
    to(130);
    voices.play([cue(130)]);
    to(5000);
    expect(ctx.sources).toHaveLength(3);
    expect(ctx.sources.every((s) => s.stopAt === Infinity)).toBe(true);
    expect(ctx.gains.every((g) => g.steps.length === 0)).toBe(true);
  });
});

describe('stopping (AC6)', () => {
  /** Two bites and a flowerbed sound, and a third bite and a clear wait. */
  function ringing() {
    voices.play([cue(10), cue(80, 'flowerbed')]);
    voices.play([cue(90), cue(300)]);
    voices.play([cue(400, 'clear')]);
    to(100);
  }
  const FADE = [
    ['set', 1, 100],
    ['ramp', 0, 100 + FADE_MS],
  ];
  /** What sounds, with the steps of its volume. */
  const volumes = () => sounding(ctx).map((s) => [s.buffer!.file, s.to!.steps.map(([a, b, at]) => [a, b, round(at)])]);

  it('drop stops only what has not started', () => {
    ringing();
    voices.drop();
    expect(volumes()).toEqual([['bite1', []], ['flowerbed', []], ['bite2', []]]);
    expect(sounding(ctx).every((s) => s.stopAt === Infinity)).toBe(true);
  });

  it('dropBites leaves a waiting clear', () => {
    ringing();
    voices.dropBites();
    expect(files()).toEqual(['bite1', 'flowerbed', 'bite2', 'clear']);
  });

  it('silence fades what rings and lets bites finish', () => {
    ringing();
    voices.silence();
    // Again changes nothing: the fade does not start over.
    to(110);
    voices.silence();
    expect(volumes()).toEqual([['bite1', []], ['flowerbed', FADE], ['bite2', []]]);
    const bed = sounding(ctx)[1];
    expect(bed.stopAt).toBeGreaterThanOrEqual(100 + FADE_MS);
    expect(bed.stopAt).toBeLessThan(100 + SILENCE_MS);
  });

  it('cut fades the bites too', () => {
    ringing();
    voices.cut();
    expect(volumes()).toEqual([['bite1', FADE], ['flowerbed', FADE], ['bite2', FADE]]);
    expect(sounding(ctx).every((s) => s.stopAt < 100 + SILENCE_MS)).toBe(true);
  });

  it('halt leaves nothing that could sound when the engine starts again', () => {
    ringing();
    voices.cut();
    voices.halt();
    expect(ctx.sources.every((s) => s.stopAt === 100 && s.onended === null)).toBe(true);
    expect(ctx.gains.every((g) => !g.connected)).toBe(true);
  });

  it.each(['drop', 'dropBites'] as const)('%s lets through what starts within 12 ms, because a stop could click', (call) => {
    voices.play([cue(112), cue(182)]);
    to(100);
    voices[call]();
    expect(times()).toEqual([112]);
  });

  it('silence fades another sound that starts within 12 ms', () => {
    voices.play([cue(112, 'blocked')]);
    to(100);
    voices.silence();
    expect(volumes()).toEqual([['blocked', FADE]]);
  });

  it('a blocked swipe again fades the blocked sound before it, and nothing else', () => {
    voices.play([cue(0), cue(50, 'flowerbed')]);
    voices.play([cue(50, 'blocked')]);
    to(100);
    voices.play([cue(100, 'blocked')]);
    expect(volumes()).toEqual([['bite1', []], ['flowerbed', []], ['blocked', FADE], ['blocked', []]]);
  });

  it('with nothing sounding, every call does nothing', () => {
    for (const call of ['drop', 'dropBites', 'silence', 'cut', 'halt'] as const) voices[call]();
    voices.play([]);
    expect([ctx.sources, ctx.gains]).toEqual([[], []]);
  });
});

it('finished batches are forgotten: handlers cleared, volumes disconnected', () => {
  voices.play([cue(42), cue(112), cue(300, 'flowerbed')]);
  expect(ctx.gains.map((g) => g.connected)).toEqual([true, true]);
  // The first bite is over, the second is not.
  to(200);
  expect(ctx.sources.map((s) => s.onended === null)).toEqual([true, false, false]);
  expect(ctx.gains.map((g) => g.connected)).toEqual([true, true]);
  to(400);
  expect(ctx.gains.map((g) => g.connected)).toEqual([false, true]);
  to(5000);
  expect(ctx.sources.every((s) => s.onended === null)).toBe(true);
  expect(ctx.gains.map((g) => g.connected)).toEqual([false, false]);
  // A dropped one ends too.
  voices.play([cue(6000)]);
  voices.drop();
  to(5001);
  expect(ctx.gains[2].connected).toBe(false);
});

describe('with the player: a skipped sound sounds exactly once, whatever the latency (AC3)', () => {
  function player() {
    const device: SoundDevice = { ...voices, wake() {}, sleep() {} };
    return createSounds(device, () => performance.now());
  }
  /** A field with one cell of grass before the bed. */
  const failed = SOUND_PLANS.run({ id: 1, sheep: 0, from: 0, to: 5, cells: 5, bites: [0] }, 'failed', false);

  it.each([
    ['clear, early: moved to the skip', SOUND_PLANS.clear(false), 100, [100, 'clear']],
    // Started at 150 to be heard at 350. The player still sees it waiting.
    ['clear, already started: left', SOUND_PLANS.clear(false), 250, [150, 'clear']],
    ['clear, about to start: left', SOUND_PLANS.clear(false), 140, [150, 'clear']],
    ['flowerbed, early: moved to the skip', failed, 120, [120, 'flowerbed']],
    ['flowerbed, about to start: left', failed, 280, [288, 'flowerbed']],
    ['flowerbed without bites, already started: left', [{ at: 322, kind: 'flowerbed', bite: false } as const], 200, [122, 'flowerbed']],
  ])('200 ms, %s', (_, plan, skipAt, expected) => {
    setUp(200);
    const sounds = player();
    sounds.play(plan);
    to(skipAt);
    sounds.skipWait();
    sounds.skipWait();
    to(5000);
    const others = sounding(ctx).filter((s) => s.buffer!.file !== 'bite1');
    expect(others.map((s) => [round(s.when), s.buffer!.file])).toEqual([expected]);
    expect(others[0].to!.steps).toEqual([]);
  });

  it('any latency, any moment', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 500 }),
        fc.integer({ min: 0, max: 900 }),
        fc.constantFrom(SOUND_PLANS.clear(false), failed),
        (latency, skipAt, plan) => {
          setUp(latency);
          const sounds = player();
          sounds.play(plan);
          to(skipAt);
          sounds.skipWait();
          to(5000);
          const others = sounding(ctx).filter((s) => s.buffer!.file !== 'bite1');
          expect(others).toHaveLength(1);
          expect(others[0].to!.steps).toEqual([]);
        },
      ),
    );
  });

  it('after Undo and a new clear, the new one sounds', () => {
    setUp(200);
    const sounds = player();
    sounds.play(SOUND_PLANS.clear(false));
    to(200);
    sounds.stop();
    sounds.play(SOUND_PLANS.clear(true));
    expect(played()).toEqual([[150, 'clear'], [200, 'clear']]);
    expect(sounding(ctx).map((s) => s.stopAt < Infinity)).toEqual([true, false]);
  });
});

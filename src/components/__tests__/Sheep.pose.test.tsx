/// <reference types="jest" />
/**
 * A sheep's size and side on the board (art run 2, AC2, AC5): the size swaps
 * pictures and never stretches them, and facing right mirrors the sheep and its
 * shadow but not the ring.
 *
 * What this models: the real `Board` + `Sheep` rendered with `test-renderer`, with
 * the thin Reanimated mock of Sheep.selection.test.tsx, except that
 * `useAnimatedStyle` runs its worklet during render, so transforms and opacity set
 * by animated styles count too. Not modelled: real pixels, and whether the native
 * views swap in one frame (a screen recording on the simulator).
 */
import { act } from 'react';
import { StyleSheet } from 'react-native';
import { createRoot } from 'test-renderer';
import type { Root, TestInstance } from 'test-renderer';

import { parseLevel } from '../../game';
import { levelById } from '../../game/__testutils__/levels';
import { buildBoardView } from '../../play/boardView';
import { SHEEP_SIZES } from '../../play/sheepArt';
import type { SheepPose } from '../../play/sheepPose';
import { Board } from '../Board';

// jest.mock calls are hoisted above the imports by babel-jest. Same Reanimated
// 4.7.1 source paths as Sheep.runEnd.test.tsx.
jest.mock('react-native-worklets', () => jest.requireActual('react-native-worklets/src/mock'));
jest.mock('react-native-reanimated/src/mutables.native.ts', () =>
  jest.requireActual('react-native-reanimated/src/mutables.ts'),
);
jest.mock('react-native-reanimated', () => {
  const { View } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: { View },
    Easing: jest.requireActual('react-native-reanimated/src/Easing.ts').Easing,
    withTiming: jest.requireActual('react-native-reanimated/src/animation/timing.ts').withTiming,
    useSharedValue: jest.requireActual('react-native-reanimated/src/hook/useSharedValue.ts')
      .useSharedValue,
    useAnimatedStyle: (f: () => object) => f(),
    withRepeat: jest.fn(() => 0),
    useReducedMotion: jest.fn(() => false),
    cancelAnimation: jest.fn(),
  };
});

// The stub above reads shared values while rendering, which Reanimated's strict
// logger warns about (see Sheep.chew.test.tsx).
jest
  .requireActual('react-native-reanimated/src/ConfigHelper.ts')
  .configureReanimatedLogger({ strict: false });

const FIELD6 = levelById('field-06');
const THIN_LEFT: SheepPose = { size: 'thin', side: 'left' };

let root: Root;

/** Field 6 with sheep 0 selected, so its ring shows. */
const render = (first: SheepPose, second: SheepPose = THIN_LEFT) =>
  act(async () =>
    root.render(
      <Board
        board={buildBoardView(parseLevel(FIELD6), 0)}
        cell={50}
        run={null}
        onRunEnd={() => {}}
        poses={[first, second]}
      />,
    ),
  );

const one = (id: string): TestInstance => {
  const found = root.container.queryAll((n) => n.props.testID === id);
  expect(found).toHaveLength(1);
  return found[0];
};
const style = (n: TestInstance) => StyleSheet.flatten(n.props.style) ?? {};
const fileOf = (image: TestInstance) =>
  ([image.props.source].flat()[0] as { testUri: string }).testUri.split('assets/sheep/')[1];

/** All pictures of sheep `i`, back to front, with the ring if it has one. */
const pictures = (i: number) => one(`sheep-${i}`).parent!.queryAll((n) => n.props.source !== undefined);
const picturesOf = (i: number, layer: string) =>
  pictures(i).filter((p) => new RegExp(`(^|-)${layer}[-.]`).test(fileOf(p)));

/** The picture itself and every view around it, inside the board. */
const chain = (image: TestInstance) => {
  const out: TestInstance[] = [];
  for (let n: TestInstance | null = image; n; n = n.parent) out.push(n);
  return out;
};
const transforms = (image: TestInstance) =>
  chain(image).flatMap((n) => (style(n).transform ?? []) as Record<string, number>[]);
const mirror = (image: TestInstance) =>
  transforms(image).reduce((product, t) => product * (t.scaleX ?? 1), 1);

/** The files that show in a layer, by the pictures' own opacity. */
const showing = (i: number, layer: string) =>
  picturesOf(i, layer)
    .filter((p) => style(p).opacity !== 0)
    .map(fileOf);

beforeEach(() => {
  jest.useFakeTimers();
  root = createRoot();
});

afterEach(async () => {
  await act(async () => root.unmount());
  jest.useRealTimers();
});

describe('size (AC5)', () => {
  it.each(SHEEP_SIZES)('%s: shadow, body and both heads all show that size and no other', async (size) => {
    await render({ size, side: 'left' });
    expect({
      shadow: showing(0, 'shadow'),
      body: showing(0, 'body'),
      head: showing(0, 'head'),
      munch: showing(0, 'munch'),
    }).toEqual({
      shadow: [`shadow-${size}.png`],
      body: [`classic-${size}-body.png`],
      head: [`classic-${size}-head.png`],
      munch: [`classic-${size}-munch.png`],
    });
    // Per sheep: the other one is still thin.
    expect(showing(1, 'body')).toEqual(['classic-thin-body.png']);
  });

  it('at rest the eyes are open: the closed-eye heads are hidden', async () => {
    await render({ size: 'half', side: 'left' });
    const visible = pictures(0).filter((p) => chain(p).every((n) => style(n).opacity !== 0));
    expect(visible.map(fileOf)).toEqual([
      'shadow-half.png',
      'ring.png',
      'classic-half-body.png',
      'classic-half-head.png',
    ]);
  });

  it('a new size keeps the same 12 image views and changes no source, so nothing is decoded again', async () => {
    await render(THIN_LEFT);
    const before = pictures(1);
    const sources = before.map((p) => p.props.source);
    expect(before).toHaveLength(12);
    for (const size of ['half', 'full', 'thin'] as const) {
      await render(THIN_LEFT, { size, side: 'right' });
      expect(showing(1, 'body')).toEqual([`classic-${size}-body.png`]);
      const now = pictures(1);
      expect(now).toHaveLength(12);
      expect(now.every((p, k) => p === before[k] && p.props.source === sources[k])).toBe(true);
    }
  });
});

describe('side (AC2, AC5)', () => {
  it('right mirrors the sheep and its shadow, not the ring; the other sheep keeps its side', async () => {
    const mirrors = () => ({
      shadow: picturesOf(0, 'shadow').map(mirror),
      body: picturesOf(0, 'body').map(mirror),
      head: picturesOf(0, 'head').map(mirror),
      munch: picturesOf(0, 'munch').map(mirror),
      ring: picturesOf(0, 'ring').map(mirror),
    });
    const all = (m: 1 | -1) => ({
      shadow: [m, m, m],
      body: [m, m, m],
      head: [m, m, m],
      munch: [m, m, m],
      ring: [1],
    });
    await render(THIN_LEFT);
    expect(mirrors()).toEqual(all(1));
    await render({ size: 'full', side: 'right' });
    expect(mirrors()).toEqual(all(-1));
    expect(pictures(1).map(mirror)).toEqual(Array(12).fill(1));
  });

  it('no picture is ever stretched: one width and height, and no scale but the mirror', async () => {
    const boxes = new Set<string>();
    for (const size of SHEEP_SIZES) {
      for (const side of ['left', 'right'] as const) {
        await render({ size, side });
        const all = [...pictures(0), ...pictures(1)];
        expect(all).toHaveLength(12 + 1 + 12);
        for (const p of all) {
          const { left, top, width, height } = style(p);
          boxes.add([left, top, width, height].map((v) => Number(v).toFixed(3)).join(' '));
          const scales = transforms(p).flatMap((t) =>
            Object.entries(t).filter(([key]) => /scale|matrix/.test(key)),
          );
          // One mirror at most, and only ever scaleX 1 or -1.
          expect(scales.length).toBeLessThanOrEqual(1);
          for (const [key, value] of scales) {
            expect([key, Math.abs(value)]).toEqual(['scaleX', 1]);
          }
        }
      }
    }
    // 92 x 86 pt around a 76 pt cell, at 50 pt.
    expect([...boxes]).toEqual(['-5.263 -2.632 60.526 56.579']);
  });
});

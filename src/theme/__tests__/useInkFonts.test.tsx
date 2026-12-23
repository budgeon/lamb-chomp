/// <reference types="jest" />
/**
 * The font hook (art run 4, AC2): it settles once, on the ink fonts or the system
 * font, and never changes its mind. `expo-font`'s own `useFonts` is replaced by a
 * hook the test answers for; loading real files needs a device (Verify).
 */
import { act } from 'react';
import { createRoot } from 'test-renderer';
import type { Root } from 'test-renderer';

import { FONT_WAIT_MS, useInkFonts } from '../useInkFonts';
import type { InkFonts } from '../useInkFonts';

type Answer = [loaded: boolean, error: Error | null];
const mockFonts: { first: Answer; answer: ((next: Answer) => void) | null; map: Record<string, unknown> } = {
  first: [false, null],
  answer: null,
  map: {},
};
jest.mock('expo-font', () => ({
  useFonts: (map: Record<string, unknown>) => {
    const { useState } = jest.requireActual<typeof import('react')>('react');
    const [answer, setAnswer] = useState(mockFonts.first);
    mockFonts.map = map;
    mockFonts.answer = setAnswer;
    return answer;
  },
}));

// Jest turns every font file into the same number, so each gets its own name here.
jest.mock('../../../assets/fonts/CaveatBrush-Regular.ttf', () => 'CaveatBrush-Regular.ttf');
jest.mock('../../../assets/fonts/Kalam-Bold.ttf', () => 'Kalam-Bold.ttf');

/** Every value a render was committed with, in order, without repeats. */
let shown: InkFonts[];
function Probe() {
  const fonts = useInkFonts();
  return <Shown fonts={fonts} />;
}
/** A child only renders once the hook's own render has settled. */
function Shown({ fonts }: { fonts: InkFonts }) {
  if (shown[shown.length - 1] !== fonts) shown.push(fonts);
  return null;
}

let root: Root;
async function open(first: Answer = [false, null]) {
  shown = [];
  mockFonts.first = first;
  root = createRoot();
  await act(async () => root.render(<Probe />));
}
const answer = (next: Answer) => act(async () => mockFonts.answer!(next));
const wait = (ms: number) => act(async () => jest.advanceTimersByTime(ms));

beforeEach(() => jest.useFakeTimers());
afterEach(async () => {
  await act(async () => root.unmount());
  jest.useRealTimers();
});

it('asks for both fonts by their PostScript names', async () => {
  await open();
  expect(mockFonts.map).toEqual({
    'CaveatBrush-Regular': 'CaveatBrush-Regular.ttf',
    'Kalam-Bold': 'Kalam-Bold.ttf',
  });
});

it('waits, then opens in the ink fonts once they load', async () => {
  await open();
  expect(shown).toEqual(['pending']);
  await wait(FONT_WAIT_MS - 1);
  expect(shown).toEqual(['pending']);
  await answer([true, null]);
  expect(shown).toEqual(['pending', 'ink']);
  await wait(10 * FONT_WAIT_MS);
  expect(shown).toEqual(['pending', 'ink']);
});

it('never shows pending when the fonts are ready on the first render', async () => {
  await open([true, null]);
  expect(shown).toEqual(['ink']);
});

it('opens in the system font at once after an error', async () => {
  await open();
  await answer([false, new Error('no font')]);
  expect(shown).toEqual(['pending', 'system']);
});

it('opens in the system font after 1 s', async () => {
  await open();
  await wait(1000);
  expect(shown).toEqual(['pending', 'system']);
});

it('a late load does not switch', async () => {
  await open();
  await wait(1000);
  await answer([true, null]);
  await wait(1000);
  expect(shown).toEqual(['pending', 'system']);
});

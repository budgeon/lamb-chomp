/**
 * Jest stand-in for `../Finish` (enable with `jest.mock('../Finish')` next to the
 * test). The real module imports Reanimated, whose native entry throws in Jest.
 *
 * - `useFinishReducedMotion` returns `finishProbe.reduced`, which defaults to true:
 *   suites that only add the mock line see the card straight after the clear,
 *   exactly as before the finish existed.
 * - `FinishWash` renders a plain `finish-wash` view and never finishes on its own;
 *   call `finishProbe.onDone()` to end the celebration as the real clock would.
 * - `FinishCard` is a plain absoluteFill, `box-none` view around its children (no fade).
 *
 * Reach the probe through the mocked module, not by importing this file directly
 * (a direct import is a separate module instance):
 *   const { finishProbe } = jest.requireMock<typeof import('../__mocks__/Finish')>('../Finish');
 */
import { useEffect } from 'react';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import type * as Real from '../Finish';

interface FinishProbe {
  /** What `useFinishReducedMotion` returns. Default true. */
  reduced: boolean;
  /** Calls the `onDone` of the most recently rendered `FinishWash`, if any. */
  onDone: () => void;
  /** Back to the defaults (reduced on, no wash seen). */
  reset: () => void;
}

let latestDone: (() => void) | null = null;

export const finishProbe: FinishProbe = {
  reduced: true,
  onDone: () => latestDone?.(),
  reset: () => {
    finishProbe.reduced = true;
    latestDone = null;
  },
};

export const useFinishReducedMotion: typeof Real.useFinishReducedMotion = () => finishProbe.reduced;

export const FinishWash: typeof Real.FinishWash = ({ onDone }) => {
  useEffect(() => {
    latestDone = onDone;
  });
  return <View testID="finish-wash" accessible={false} style={StyleSheet.absoluteFill} />;
};

export const FinishCard: typeof Real.FinishCard = ({ children }: { children: ReactNode }) => (
  <View style={[StyleSheet.absoluteFill, { pointerEvents: 'box-none' }]}>{children}</View>
);

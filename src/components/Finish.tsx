import { useCallback, useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { StyleSheet } from 'react-native';
import Animated, {
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { FINISH } from '../play/finish';
import { palette } from '../theme/palette';

/**
 * The cleared-field finish: every piece of Reanimated code `FieldScreen` needs, so
 * `FieldScreen` itself never imports Reanimated (its Jest suites use the manual
 * mock in `__mocks__/Finish.tsx`). All animations are finite `withTiming`s on the
 * UI thread; nothing repeats.
 */

/**
 * Whether the system Reduce Motion setting was on at launch (Reanimated reads it
 * once). Under Reduce Motion `FieldScreen` skips the wash and the hop and shows
 * the card straight away.
 */
export function useFinishReducedMotion(): boolean {
  return useReducedMotion();
}

interface WashProps {
  /**
   * Called once, on the JS thread, when the celebration has run its full
   * `FINISH.cardAtMs`. Never called if the wash unmounts first (skip, leaving the
   * screen): unmounting cancels the animation with `finished === false`.
   */
  onDone: () => void;
}

/**
 * Butter wash over the grid, and the celebration's clock. Render it as the
 * Board's `overlay`, which clips it to the fence's inside corners. On mount one sequence raises the wash to
 * `FINISH.washPeak`, lowers it to 0, then holds 0 until `FINISH.cardAtMs` and
 * reports `onDone`.
 */
export function FinishWash({ onDone }: WashProps) {
  const opacity = useSharedValue(0);
  // Always call the latest onDone, while the animation keeps one stable callback.
  const latest = useRef(onDone);
  useEffect(() => {
    latest.current = onDone;
  });
  const report = useCallback(() => latest.current(), []);

  // A plain effect (not a layout effect), so the parent's onClear layout effect
  // has always run first.
  useEffect(() => {
    // The hold is a 0-to-0 timing inside the sequence: it waits its full duration
    // (a top-level timing to the current value would finish at once).
    const holdMs = FINISH.cardAtMs - FINISH.washUpMs - FINISH.washDownMs;
    opacity.set(
      withSequence(
        withTiming(FINISH.washPeak, { duration: FINISH.washUpMs }),
        withTiming(0, { duration: FINISH.washDownMs }),
        withTiming(0, { duration: holdMs }, (finished) => {
          'worklet';
          if (finished) scheduleOnRN(report);
        }),
      ),
    );
  }, [opacity, report]);

  const wash = useAnimatedStyle(() => ({ opacity: opacity.get() }));
  return (
    <Animated.View
      testID="finish-wash"
      accessible={false}
      style={[StyleSheet.absoluteFill, styles.wash, wash]}
    />
  );
}

/**
 * Full-screen, touch-transparent wrapper that fades the cleared card in over
 * `FINISH.cardFadeMs`. The fade ignores Reduce Motion (`ReduceMotion.Never`): it
 * is the one gentle motion kept for everyone. It is a standalone `withTiming`, not
 * part of a sequence, so no sequence mixes Reduce Motion modes.
 */
export function FinishCard({ children }: { children: ReactNode }) {
  const opacity = useSharedValue(0);
  useEffect(() => {
    opacity.set(
      withTiming(1, { duration: FINISH.cardFadeMs, reduceMotion: ReduceMotion.Never }),
    );
  }, [opacity]);
  const fade = useAnimatedStyle(() => ({ opacity: opacity.get() }));
  return (
    <Animated.View style={[StyleSheet.absoluteFill, styles.passThrough, fade]}>
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wash: { backgroundColor: palette.butter, pointerEvents: 'none' },
  // Touches outside the card reach Undo, Restart and the rest of the screen.
  passThrough: { pointerEvents: 'box-none' },
});

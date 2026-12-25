/**
 * The phone's haptics. This is the only module that imports `expo-haptics`.
 *
 * The calls reject when the native module is missing (new JavaScript on an old
 * build). A tap that cannot play is skipped: the game never waits for one.
 *
 * On Android a light impact and a selection are the same 50 ms buzz, and bites
 * 70 ms apart would run together, so both use the short clock tick there.
 */
import {
  AndroidHaptics,
  ImpactFeedbackStyle,
  NotificationFeedbackType,
  impactAsync,
  notificationAsync,
  performAndroidHapticsAsync,
  selectionAsync,
} from 'expo-haptics';
import { Platform } from 'react-native';

import type { PulseKind } from '../play/haptics';
import type { HapticDevice } from './player';

type Calls = Record<PulseKind, () => Promise<void>>;

const CALLS: Calls = {
  light: () => impactAsync(ImpactFeedbackStyle.Light),
  medium: () => impactAsync(ImpactFeedbackStyle.Medium),
  heavy: () => impactAsync(ImpactFeedbackStyle.Heavy),
  soft: () => impactAsync(ImpactFeedbackStyle.Soft),
  rigid: () => impactAsync(ImpactFeedbackStyle.Rigid),
  selection: () => selectionAsync(),
  success: () => notificationAsync(NotificationFeedbackType.Success),
  warning: () => notificationAsync(NotificationFeedbackType.Warning),
  error: () => notificationAsync(NotificationFeedbackType.Error),
};

const tick = () => performAndroidHapticsAsync(AndroidHaptics.Clock_Tick);
const calls: Calls = Platform.OS === 'android' ? { ...CALLS, light: tick, selection: tick } : CALLS;

export const device: HapticDevice = {
  pulse(kind) {
    try {
      calls[kind]().catch(() => {});
    } catch {
      // No haptics on this build.
    }
  },
};

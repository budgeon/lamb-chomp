import { useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { launch } from '../launch/launch';

/**
 * Everything the splash covers at launch. The splash lets touches through, so until it
 * leaves this takes none (Gesture Handler skips it too) and is hidden from VoiceOver and
 * Maestro. A finger that is already down then stays without effect: iOS and Android
 * choose what a touch belongs to when it starts.
 *
 * Only this view renders again when the splash leaves, not the screens in it.
 * `collapsable` keeps the native view in place: with nothing special left to do, it would
 * otherwise be taken out, and every view in it moved.
 */
export function UnderSplash({ children }: { children: ReactNode }) {
  const covered = useSyncExternalStore(launch.subscribe, launch.covering);
  return (
    <View
      collapsable={false}
      accessibilityElementsHidden={covered}
      importantForAccessibility={covered ? 'no-hide-descendants' : 'auto'}
      style={covered ? styles.covered : styles.open}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  open: { flex: 1, pointerEvents: 'auto' },
  covered: { flex: 1, pointerEvents: 'none' },
});

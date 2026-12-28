import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AppState, Platform, Settings, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider, initialWindowMetrics } from 'react-native-safe-area-context';

import { FieldList } from './src/components/FieldList';
import { FieldScreen } from './src/components/FieldScreen';
import { Page } from './src/components/Page';
import { Shop } from './src/components/Shop';
import { UnderSplash } from './src/components/UnderSplash';
import { LEVELS } from './src/game';
import { ECONOMY } from './src/economy/config';
import type { CosmeticCategory } from './src/economy/config';
import { haptics } from './src/haptics/haptics';
import { launch } from './src/launch/launch';
import { BITE_PLAN } from './src/play/haptics';
import { HORIZON_BELOW, PAGE_FILLS } from './src/play/pageArt';
import { launchIndex, nextIndex, recordClear } from './src/play/progress';
import type { Progress } from './src/play/progress';
import { buyCosmetic, equipCosmetic } from './src/play/shop';
import { SOUND_PLANS } from './src/play/sound';
import { parseStartFieldOrNull } from './src/play/startField';
import { progressStore } from './src/save/progressFile';
import { settingsStore } from './src/save/settingsFile';
// Keep it a plain import at the top: a missing audio module must be found while the app starts (`device.ts`).
import { sounds } from './src/sound/sounds';
import { resolveLook } from './src/theme/cosmetics';
import { InkFontContext } from './src/theme/inkFontContext';
import { useInkFonts } from './src/theme/useInkFonts';

/**
 * Hidden test hook: `startField` (1-based) from the iOS launch arguments, read once.
 * Missing or invalid values give null, so the normal launch rule applies. Never
 * written (no `Settings.set`). The `Platform` check keeps the Android `Settings`
 * stub, which warns, from being called.
 */
function readStartField(): number | null {
  const raw: unknown = Platform.OS === 'ios' ? Settings.get('startField') : undefined;
  return parseStartFieldOrNull(raw, LEVELS.length);
}

/** Loads the save and the settings once and applies the launch rule (`launchIndex`). Nothing is written here. */
function initialState() {
  const { progress } = progressStore.load();
  const launch = launchIndex(progress, LEVELS, readStartField());
  return {
    progress,
    index: launch.index,
    listOpen: launch.list,
    hapticsOn: settingsStore.loadHaptics(),
    soundOn: settingsStore.loadSound(),
  };
}

/**
 * Three views without a navigation library (owner decision Q5: the overlay
 * pattern; Expo Router is its own later run): the field screen, the field list
 * drawn over it, and the Shop drawn over the list. Each stays mounted under the
 * one above it, so the Shop's Back returns to the list at the same scroll
 * position and the list's Back returns to the same field session.
 *
 * FieldScreen is keyed by the level id plus an open counter: a new field, or
 * reopening the current one from the list, mounts a fresh session (its reducer
 * only reads `level` for its first state).
 *
 * The dawn page is drawn once, here, behind the keyed FieldScreen, so opening the
 * next field never reloads or moves it. It appears in the same commit as the first
 * board, once the paddock has been measured; until then the view is plain sky.
 *
 * Nothing but that sky is drawn until `useInkFonts` has settled, so no text ever
 * changes font on the screen. The save and the first field do not wait for it.
 *
 * At launch the splash covers all of this until the first screen is in place
 * (`launch.ts`): the field once its page and board are committed, or the list once it
 * has scrolled. It stays at least `MIN_MS`, and `UnderSplash` takes no input until it
 * leaves. After that, reporting ready again does nothing.
 */
export default function App() {
  const fonts = useInkFonts();
  const [initial] = useState(initialState);
  const [progress, setProgress] = useState<Progress>(initial.progress);
  const [index, setIndex] = useState(initial.index);
  const [listOpen, setListOpen] = useState(initial.listOpen);
  const [openCount, setOpenCount] = useState(0);
  const [shopOpen, setShopOpen] = useState(false);
  const [hapticsOn, setHapticsOn] = useState(initial.hapticsOn);
  const [soundOn, setSoundOn] = useState(initial.soundOn);
  // The paddock's distance from the top, reported by FieldScreen. The same on every field.
  const [paddockY, setPaddockY] = useState<number | null>(null);

  // The latest progress, the single owner read and replaced by onClear, onBuy
  // and onEquip, so a clear and a purchase always build on each other (AC20),
  // even before React re-renders with the last change.
  const progressRef = useRef(progress);

  // The page and board are in this commit, and their pictures' own layout effects have
  // already run. A field under the list says nothing: the list reports for itself.
  const fieldShown = paddockY !== null && !listOpen;
  useLayoutEffect(() => {
    if (fieldShown) launch.screenReady();
  }, [fieldShown]);

  const level = LEVELS[index];
  // Stable while the equipped ids are: resolveLook returns the constant look
  // objects, so the board's memo'd cells skip re-rendering on ordinary moves.
  const look = useMemo(() => resolveLook(progress.equipped), [progress.equipped]);

  const onClear = useCallback(
    (moves: number) => {
      const { progress: next, outcome } = recordClear(progressRef.current, level, moves, ECONOMY.earn);
      progressRef.current = next;
      setProgress(next);
      // After every recorded clear, so a failed write is retried at the next one.
      progressStore.save(next);
      return outcome;
    },
    [level],
  );

  // Buy and equip build on progressRef like onClear. A request that changes
  // nothing (already owned, unaffordable, already equipped) returns the same
  // object: nothing is stored or written, so a second tap on Buy charges nothing.
  const onBuy = useCallback((id: string) => {
    const next = buyCosmetic(progressRef.current, id);
    if (next === progressRef.current) return;
    progressRef.current = next;
    setProgress(next);
    progressStore.save(next);
  }, []);

  const onEquip = useCallback((slot: CosmeticCategory, id: string) => {
    const next = equipCosmetic(progressRef.current, slot, id);
    if (next === progressRef.current) return;
    progressRef.current = next;
    setProgress(next);
    progressStore.save(next);
  }, []);

  // The saved choices hold from the first swipe. The audio engine starts here, and only when sound is on.
  useEffect(() => haptics.setEnabled(initial.hapticsOn), [initial.hapticsOn]);
  useEffect(() => sounds.setEnabled(initial.soundOn), [initial.soundOn]);

  // The latest choice, for the same reason as progressRef. The callback stays the
  // same function, so the memo'd bar with the switch renders only when it changes.
  const hapticsRef = useRef(initial.hapticsOn);
  const onToggleHaptics = useCallback(() => {
    const on = !hapticsRef.current;
    hapticsRef.current = on;
    settingsStore.saveHaptics(on);
    haptics.setEnabled(on);
    // One tap to show that it works.
    if (on) haptics.play(BITE_PLAN);
    setHapticsOn(on);
  }, []);

  const soundRef = useRef(initial.soundOn);
  const onToggleSound = useCallback(() => {
    const on = !soundRef.current;
    soundRef.current = on;
    settingsStore.saveSound(on);
    sounds.setEnabled(on);
    // One bite to show that it works.
    if (on) sounds.play(SOUND_PLANS.bite);
    setSoundOn(on);
  }, []);

  // Nothing plays while the app is not in front, and nothing is made up for later.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      haptics.setForeground(state === 'active');
      sounds.setForeground(state === 'active');
    });
    return () => subscription.remove();
  }, []);

  const openField = useCallback((i: number) => {
    setIndex(i);
    setOpenCount((c) => c + 1);
    setListOpen(false);
    setShopOpen(false);
  }, []);

  const next = nextIndex(index, LEVELS.length);
  const onNext = next === null ? undefined : () => openField(next);
  const onOpenFields = useCallback(() => setListOpen(true), []);
  const onBack = useCallback(() => {
    setListOpen(false);
    setShopOpen(false);
  }, []);
  const onOpenShop = useCallback(() => setShopOpen(true), []);
  const onCloseShop = useCallback(() => setShopOpen(false), []);

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider initialMetrics={initialWindowMetrics}>
        {/* Dark on every screen. The Shop's buy confirm mounts a light one, which wins until it closes. */}
        <StatusBar style="dark" />
        {fonts === 'pending' ? (
          <View style={{ flex: 1, backgroundColor: PAGE_FILLS.skyTop }} />
        ) : (
          <InkFontContext value={fonts}>
            <UnderSplash>
              {/* Hidden from VoiceOver and Maestro while the list (and the Shop over it) covers it. */}
              <View
                testID="field-view"
                style={{ flex: 1, backgroundColor: PAGE_FILLS.skyTop }}
                accessibilityElementsHidden={listOpen}
                importantForAccessibility={listOpen ? 'no-hide-descendants' : 'auto'}
              >
                {paddockY === null ? null : <Page horizon={paddockY + HORIZON_BELOW} />}
                <FieldScreen
                  key={`${level.id}#${openCount}`}
                  level={level}
                  index={index}
                  best={progress.fields[level.id]}
                  onClear={onClear}
                  onNext={onNext}
                  onOpenFields={onOpenFields}
                  onHorizon={setPaddockY}
                  active={!listOpen}
                  look={look}
                  haptics={haptics}
                  sounds={sounds}
                />
              </View>
              {listOpen ? (
                <FieldList
                  levels={LEVELS}
                  progress={progress}
                  onOpenField={openField}
                  onBack={onBack}
                  onOpenShop={onOpenShop}
                  covered={shopOpen}
                  soundOn={soundOn}
                  onToggleSound={onToggleSound}
                  hapticsOn={hapticsOn}
                  onToggleHaptics={onToggleHaptics}
                  onReady={launch.screenReady}
                />
              ) : null}
              {listOpen && shopOpen ? (
                <Shop progress={progress} onBuy={onBuy} onEquip={onEquip} onBack={onCloseShop} />
              ) : null}
            </UnderSplash>
          </InkFontContext>
        )}
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

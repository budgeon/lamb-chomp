import { useCallback, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react';
import type { HostInstance, LayoutChangeEvent } from 'react-native';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { GestureDetector, GestureStateManager, useManualGesture } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { isCleared, starLimits } from '../game';
import type { Level, State } from '../game';
import { FingerTracker } from '../input/gesture';
import { buildBoardView } from '../play/boardView';
import { cellAt } from '../play/hitTest';
import { cellSize, starRowLift } from '../play/layout';
import { BUTTON_GAP } from '../play/pageArt';
import type { ClearOutcome, FieldBest } from '../play/progress';
import { gestureAction, sheepAt } from '../play/selection';
import { initialSession, sessionReducer } from '../play/session';
import { sheepPoses } from '../play/sheepPose';
import { STARTER_LOOK } from '../theme/cosmetics';
import type { Look } from '../theme/cosmetics';
import { palette } from '../theme/palette';
import { Board } from './Board';
import { ClearedCard, starGlyphs } from './ClearedCard';
import { FinishCard, FinishWash, useFinishReducedMotion } from './Finish';

interface Props {
  level: Level;
  /** Position of the level in LEVELS (0-based), shown as "Field {index + 1}". */
  index: number;
  /** This field's saved best, shown as `field-best`; undefined until it is cleared. */
  best: FieldBest | undefined;
  /**
   * Records a clear in `moves` moves and returns its outcome (App: recordClear and
   * save). Called once per clearing state, when the final run has ended.
   */
  onClear: (moves: number) => ClearOutcome;
  /** Opens the next field. Undefined on the last field. */
  onNext?: () => void;
  onOpenFields: () => void;
  /**
   * Called with the paddock's distance from the top of this screen whenever it is
   * laid out, in the same event as the board's size. App hangs the page from it.
   */
  onHorizon?: (paddockY: number) => void;
  /** False while the field list covers this screen: taps and swipes are then ignored. */
  active?: boolean;
  /** Equipped cosmetics, passed to the board. Default: the starters. */
  look?: Look;
}

/**
 * Field screen, layout Option A: title row, stats strip, paddock (swipe area with
 * the board centred), hint, then the Undo / Restart bar. State logic lives in the
 * pure session reducer; this component only renders it and forwards taps, swipes
 * and button presses. The bar sits outside the GestureDetector, so a button press
 * is never seen by the paddock gesture and never becomes a swipe or a tap.
 * The screen has no background: App draws the dawn page behind it (`Page.tsx`).
 */
export function FieldScreen({
  level,
  index,
  best,
  onClear,
  onNext,
  onOpenFields,
  onHorizon,
  active = true,
  look = STARTER_LOOK,
}: Props) {
  const insets = useSafeAreaInsets();
  const { width, fontScale } = useWindowDimensions();
  const lift = starRowLift(width, fontScale);
  const [session, dispatch] = useReducer(sessionReducer, level, initialSession);
  const [area, setArea] = useState<{ w: number; h: number } | null>(null);

  const board = useMemo(
    () => buildBoardView(session.game, session.selected),
    [session.game, session.selected],
  );
  // Works through every counted move, so it is not repeated on other re-renders
  // (a layout, the card).
  const poses = useMemo(() => sheepPoses(session), [session]);
  const cleared = isCleared(session.game);
  // The fail message waits for the fatal run to finish, so the player sees the
  // sheep reach the flowerbed first.
  const showFailed = session.game.failed && session.run === null;
  const canStepBack = session.history.length > 0;
  // A clear counts once its final run has ended (the same timing as the fail
  // message), so an Undo during that run never pays for a clear the player didn't
  // see. The ref holds the State last recorded: each clearing State is recorded
  // exactly once, even when this effect runs again because App passed a new
  // `onClear` after saving. An undo and re-clear makes a new State through
  // `slide`, so it is recorded again, and recordClear pays only an improvement.
  const clearDone = cleared && session.run === null;
  const recordedFor = useRef<State | null>(null);
  const [outcome, setOutcome] = useState<ClearOutcome | null>(null);
  // A layout effect, so the card never paints a previous clear's outcome.
  useLayoutEffect(() => {
    if (!clearDone || recordedFor.current === session.game) return;
    recordedFor.current = session.game;
    setOutcome(onClear(session.game.moves));
  }, [clearDone, session.game, onClear]);
  // The finish (Reduce Motion off): once the clear is recorded, a short
  // celebration (butter wash over the grid, every sheep hops) plays before the
  // card. `finishedFor` holds the clearing State whose celebration has ended (the
  // wash's clock reported done, or the player tapped the skip layer), so an undo
  // and re-clear (a new State) celebrates again. Under Reduce Motion there is no
  // celebration: the card mounts in the same commit as the clear, as before.
  // Recording does not wait for any of this (the layout effect above).
  const reduced = useFinishReducedMotion();
  const [finishedFor, setFinishedFor] = useState<State | null>(null);
  const celebrating = clearDone && !reduced && finishedFor !== session.game;
  const endCelebration = useCallback(() => setFinishedFor(session.game), [session.game]);
  const showCard = clearDone && outcome !== null && !celebrating;
  const limits = starLimits(level.par);
  const cell = area ? cellSize(area.w, area.h, board.width, board.height) : 0;

  const rootRef = useRef<HostInstance>(null);
  const paddockRef = useRef<HostInstance>(null);
  const onLayout = useCallback((e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    // `layout.y` is always 0 here: the GestureDetector's own native view takes the
    // paddock's place. measureLayout answers at once, so App's page and this board
    // are drawn in the same commit.
    const root = rootRef.current;
    if (root) paddockRef.current?.measureLayout(root, (_x, y) => onHorizon?.(y));
    setArea((prev) => (prev && prev.w === width && prev.h === height ? prev : { w: width, h: height }));
  }, [onHorizon]);

  const onRunEnd = useCallback((runId: number) => dispatch({ type: 'runEnd', runId }), []);
  const onUndo = useCallback(() => dispatch({ type: 'undo' }), []);
  const onRestart = useCallback(() => dispatch({ type: 'restart' }), []);

  // The gesture callbacks read the latest committed values through refs, so a
  // touch that started before a re-render still sees the current session, paddock
  // size and cell size when it lifts. Synced after every commit.
  const sessionRef = useRef(session);
  const layoutRef = useRef({ area, cell, cols: board.width, rows: board.height });
  const activeRef = useRef(active);
  useLayoutEffect(() => {
    sessionRef.current = session;
    layoutRef.current = { area, cell, cols: board.width, rows: board.height };
    activeRef.current = active;
  });

  // Each finger is its own gesture (#6): measured from its own touch-down to its
  // own lift, in window coordinates (absoluteX/Y), and classified when it lifts
  // (`classifyGesture`: 16 pt or more is a swipe, a short hold under 16 pt a tap).
  // The sheep it starts on is resolved at touch-down from the paddock-relative
  // x/y, against the committed state (A4). A cancelled finger never dispatches.
  const tracker = useRef(new FingerTracker());

  // VoiceOver `activate` on a two-sheep field's sheep: the same `select` a tap
  // dispatches (the reducer ignores it on a failed or cleared field).
  const onSelect = useCallback((sheep: number) => {
    if (activeRef.current) dispatch({ type: 'select', sheep });
  }, []);

  // The native Manual recognizer never leaves BEGAN on its own: after the last
  // finger lifts it stays in UIKit's Possible state (spike G5). Fail it once no
  // finger is tracked, so each gesture ends (FAILED, onFinalize) and the next touch
  // starts a fresh one with BEGAN. Called after the lift has been dispatched.
  const endIfIdle = (handlerTag: number) => {
    if (tracker.current.size === 0) GestureStateManager.fail(handlerTag);
  };

  // A Manual gesture that never activates (plan 1.1). The native recognizer sends
  // BEGAN on the first touch and forwards every touch event in that state; it ends
  // FAILED when `endIfIdle` fails it. So `onFinalize`'s `canceled` is true for
  // every normal lift and says nothing about cancellation; only `onTouchesCancel`
  // does. TouchData has no timestamp, so tap timing uses the JS receipt time.
  const paddockGesture = useManualGesture({
    runOnJS: true,
    onTouchesDown: (e) => {
      const now = performance.now();
      const { area: a, cell: c, cols, rows } = layoutRef.current;
      const game = sessionRef.current.game;
      for (const t of e.changedTouches) {
        const at = a ? cellAt({ x: t.x, y: t.y }, a.w, a.h, cols, rows, c) : null;
        tracker.current.down(t.id, { x: t.absoluteX, y: t.absoluteY }, now, sheepAt(game, at));
      }
    },
    onTouchesMove: (e) => {
      for (const t of e.allTouches) tracker.current.move(t.id, { x: t.absoluteX, y: t.absoluteY });
    },
    onTouchesUp: (e) => {
      const now = performance.now();
      // Several fingers can lift in one event. Each is resolved against the session
      // as the previous ones left it (the reducer is pure), so a tap and a swipe
      // lifting together act in order, as they would in two events.
      let s = sessionRef.current;
      for (const t of e.changedTouches) {
        const ended = tracker.current.up(t.id, { x: t.absoluteX, y: t.absoluteY }, now);
        if (!ended) continue;
        const action = gestureAction(s.game, s.selected, ended.startSheep, ended.gesture);
        // `active` is false while the field list covers the screen (defence in
        // depth: the list's own hit-testing already keeps touches off the paddock).
        if (!action || !activeRef.current) continue;
        s = sessionReducer(s, action);
        dispatch(action);
      }
      sessionRef.current = s;
      endIfIdle(e.handlerTag);
    },
    onTouchesCancel: (e) => {
      for (const t of e.changedTouches) tracker.current.cancel(t.id);
      endIfIdle(e.handlerTag);
    },
    // Never dispatches. Drops any finger still tracked when the gesture ends.
    onFinalize: () => tracker.current.clear(),
  });

  return (
    <View
      ref={rootRef}
      testID="app-root"
      style={[styles.root, { paddingTop: insets.top + 14, paddingBottom: insets.bottom + BUTTON_GAP }]}
    >
      <View style={styles.top}>
        <Text style={styles.title}>Lamb Chomp</Text>
        <Pressable
          testID="fields-button"
          accessibilityRole="button"
          accessibilityLabel={`Fields, Field ${index + 1}`}
          onPress={onOpenFields}
          style={styles.fieldsButton}
        >
          <Text testID="field-title" style={styles.field}>
            {`Field ${index + 1}`}
          </Text>
          <Text style={[styles.field, styles.chevron]}>›</Text>
        </Pressable>
      </View>

      <View style={styles.strip}>
        <View style={styles.stat}>
          <Text testID="moves-count" style={styles.statValue}>
            {String(session.game.moves)}
          </Text>
          <Text style={styles.statCaption}>MOVES</Text>
        </View>
        <View style={styles.stat}>
          <Text testID="par-value" style={styles.statValue}>
            {String(level.par)}
          </Text>
          <Text testID="par-caption" style={styles.statCaption} numberOfLines={1}>
            SHEPHERD&apos;S BEST
          </Text>
        </View>
      </View>

      {/* A transform, so the paddock, its cells and the horizon stay where they are. */}
      <View style={[styles.subStrip, lift > 0 && { transform: [{ translateY: -lift }] }]}>
        <Text
          testID="star-targets"
          accessibilityLabel={`Three stars in ${limits.three} moves or fewer, two stars in ${limits.two} or fewer`}
          style={styles.subText}
          numberOfLines={1}
        >
          {`3★ ≤ ${limits.three} · 2★ ≤ ${limits.two}`}
        </Text>
        {best ? (
          <Text
            testID="field-best"
            accessibilityLabel={`Your best: ${best.stars} of 3 stars in ${best.bestMoves} moves`}
            style={styles.subText}
            numberOfLines={1}
          >
            {`Best ${starGlyphs(best.stars)} in ${best.bestMoves}`}
          </Text>
        ) : null}
      </View>

      <GestureDetector gesture={paddockGesture}>
        <View ref={paddockRef} testID="paddock" style={styles.paddock} onLayout={onLayout}>
          {cell > 0 ? (
            <Board
              board={board}
              cell={cell}
              run={session.run}
              onRunEnd={onRunEnd}
              munch={session.munch}
              onSelect={onSelect}
              playable={!session.game.failed && !cleared}
              poses={poses}
              look={look}
              celebrate={celebrating}
              overlay={celebrating ? <FinishWash onDone={endCelebration} /> : null}
            />
          ) : null}
        </View>
      </GestureDetector>

      <View style={styles.hintArea}>
        {cleared ? null : showFailed ? (
          <Text testID="field-failed" style={styles.hint}>
            <Text style={styles.failedTitle}>Flowers trampled</Text>
            {'\nUndo that run or restart the field.'}
          </Text>
        ) : (
          <Text testID="field-hint" style={styles.hint}>
            {level.hint}
          </Text>
        )}
      </View>

      <View testID="controls" style={styles.controls}>
        <Pressable
          testID="undo-button"
          accessibilityRole="button"
          accessibilityLabel="Undo"
          accessibilityState={{ disabled: !canStepBack }}
          disabled={!canStepBack}
          onPress={onUndo}
          style={[
            styles.button,
            showFailed && styles.buttonPrimary,
            !canStepBack && styles.buttonDisabled,
          ]}
        >
          <Text
            style={[
              styles.buttonText,
              showFailed && styles.buttonTextPrimary,
              !canStepBack && styles.buttonTextDisabled,
            ]}
          >
            Undo
          </Text>
        </Pressable>
        <Pressable
          testID="restart-button"
          accessibilityRole="button"
          accessibilityLabel="Restart field"
          accessibilityState={{ disabled: !canStepBack }}
          disabled={!canStepBack}
          onPress={onRestart}
          style={[styles.button, !canStepBack && styles.buttonDisabled]}
        >
          <Text style={[styles.buttonText, !canStepBack && styles.buttonTextDisabled]}>Restart</Text>
        </Pressable>
      </View>

      {showCard ? (
        // FinishCard fades the card in. It is a touch-transparent absoluteFill of
        // app-root, so the card's own absolute insets place it as before.
        <FinishCard>
          <ClearedCard
            outcome={outcome}
            par={level.par}
            onNext={onNext}
            onOpenFields={onOpenFields}
            style={[styles.card, { bottom: insets.bottom + BUTTON_GAP + BUTTON_HEIGHT + 10 }]}
          />
        </FinishCard>
      ) : null}

      {/* The skip layer, last so it is on top: during the celebration it takes
          every touch on the screen (paddock, Undo, Restart, Fields), and a tap
          only ends the celebration. onPress fires on release, so the card mounts
          after the finger has lifted. Not an accessibility element. */}
      {celebrating ? (
        <Pressable
          testID="finish-skip"
          accessible={false}
          onPress={endCelebration}
          style={StyleSheet.absoluteFill}
        />
      ) : null}
    </View>
  );
}

const HINT_LINE = 20;
/** At least the 44 pt minimum touch target (AC14); the prototype's `.btn` height. */
const BUTTON_HEIGHT = 48;
/** Prototype `.controls .btn` background. */
const BUTTON_BG = '#1f4d41';

const styles = StyleSheet.create({
  root: {
    flex: 1,
    paddingHorizontal: 16,
    gap: 10,
  },
  top: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 12,
  },
  title: {
    color: palette.pageInk,
    fontSize: 32,
    fontWeight: '900',
    letterSpacing: -0.3,
  },
  field: {
    color: palette.pageInkSoft,
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: 1.1,
    paddingBottom: 4,
  },
  fieldsButton: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    minHeight: 44,
    gap: 6,
  },
  chevron: {
    color: palette.pageInk,
  },
  strip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 18,
  },
  stat: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 6,
  },
  statValue: {
    color: palette.pageInk,
    fontSize: 24,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  statCaption: {
    color: palette.pageInkSoft,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1,
  },
  subStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    marginTop: -6,
  },
  subText: {
    color: palette.pageInk,
    fontSize: 13,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  paddock: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hintArea: {
    minHeight: HINT_LINE * 2,
    justifyContent: 'center',
  },
  hint: {
    color: palette.pageInk,
    fontSize: 15,
    lineHeight: HINT_LINE,
    textAlign: 'center',
  },
  failedTitle: {
    fontWeight: '700',
  },
  card: {
    position: 'absolute',
    left: 16,
    right: 16,
  },
  controls: {
    flexDirection: 'row',
    gap: 10,
  },
  button: {
    flex: 1,
    height: BUTTON_HEIGHT,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: BUTTON_BG,
  },
  buttonPrimary: {
    backgroundColor: palette.butter,
  },
  buttonDisabled: {
    backgroundColor: palette.buttonDisabled,
  },
  buttonText: {
    color: palette.wool,
    fontSize: 15,
    fontWeight: '700',
  },
  buttonTextPrimary: {
    color: palette.ink,
  },
  buttonTextDisabled: {
    color: palette.buttonDisabledText,
  },
});

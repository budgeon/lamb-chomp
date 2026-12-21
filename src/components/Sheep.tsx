import { useCallback, useEffect, useRef } from 'react';
import type { AccessibilityActionEvent } from 'react-native';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import type { SheepView } from '../play/boardView';
import { CHEW_DEPTH, chewPlan } from '../play/chew';
import { FINISH } from '../play/finish';
import { STEP_MS } from '../play/session';
import type { Run } from '../play/session';
import type { SheepLook } from '../theme/cosmetics';
import { palette } from '../theme/palette';

interface Props {
  view: SheepView;
  /**
   * Wool and face colours of the equipped skin. Render-only: deliberately in no
   * effect's dependency list, so changing it mid-run never restarts or ends the run.
   */
  skin: SheepLook;
  /** Cell side in points. */
  cell: number;
  /** Board width in cells (to turn `run.from` into a column and row). */
  cols: number;
  /** The active run if it belongs to this sheep, otherwise null. */
  run: Run | null;
  onRunEnd: (runId: number) => void;
  /**
   * Whether the selected sheep bobs: true only for the selected sheep of a
   * two-sheep field that is neither failed nor cleared (A5). Off with Reduce Motion.
   * When it turns off, the sheep eases back to the ground (BOB_SETTLE_MS).
   */
  bob?: boolean;
  /** VoiceOver `activate` on a two-sheep field chooses this sheep. */
  onSelect?: (i: number) => void;
  /**
   * The cleared-field celebration: true starts one finite hop (FINISH timeline),
   * false puts the sheep straight back on the ground. The caller never sets it
   * under Reduce Motion, so there is no separate guard here.
   */
  hop?: boolean;
}

/** One full bob (up and back down) takes 2 × BOB_MS, as the prototype's 1.1 s. */
const BOB_MS = 550;
/** The bob lifts the sheep by this share of the cell (prototype: 6%). */
const BOB_LIFT = 0.06;
const BOB_EASING = Easing.inOut(Easing.sin);
/** When the bob turns off, the sheep eases back to the ground over this long (#15). */
const BOB_SETTLE_MS = 200;
/** Ink (`palette.ink`) at about 35%: the ring's thin dark under-stroke. */
const RING_EDGE = 'rgba(35, 33, 31, 0.35)';
const ACTIVATE = [{ name: 'activate' }] as const;
const NO_BITES: readonly number[] = [];
const HOP_UP = { duration: FINISH.hopUpMs, easing: Easing.out(Easing.quad) };
const HOP_DOWN = { duration: FINISH.hopDownMs, easing: Easing.in(Easing.quad) };

/**
 * A sheep on the board. The committed position comes from the view model; while a
 * run plays, the on-screen position is a Reanimated shared value animated with
 * `withTiming` on the UI thread (no per-frame React state). When the animation
 * ends, finished or interrupted, it hops to JS once with `runEnd(run.id)`.
 *
 * Structure (plan section 1): an outer view carries the run translation and holds
 * two siblings, the selection ring (two-sheep fields only) and the accessible sheep
 * (`sheep-N`), which bobs on its own shared value. The ring is a sibling, not a
 * child, because iOS hides the children of an accessible view from the
 * accessibility tree that Maestro reads. It travels with the run and stays on the
 * ground while the sheep bobs above it, as in the prototype.
 */
export function Sheep({
  view,
  skin,
  cell,
  cols,
  run,
  onRunEnd,
  bob = false,
  onSelect,
  hop = false,
}: Props) {
  const tx = useSharedValue(view.x * cell);
  const ty = useSharedValue(view.y * cell);
  const startedRun = useRef<number | null>(null);

  const runId = run ? run.id : null;
  const runFrom = run ? run.from : -1;
  const runCells = run ? run.cells : 0;
  const runBites = run ? run.bites : NO_BITES;

  // Read once at launch by Reanimated, so a Reduce Motion change applies after
  // a relaunch. Turns off the bob and the chew.
  const reduced = useReducedMotion();
  // The chew: the head's dip as a share of the cell (0 at rest, CHEW_DEPTH down).
  const chew = useSharedValue(0);

  useEffect(() => {
    const toX = view.x * cell;
    const toY = view.y * cell;

    if (runId !== null && runId !== startedRun.current) {
      startedRun.current = runId;
      const id = runId;
      const fromX = (runFrom % cols) * cell;
      const fromY = Math.floor(runFrom / cols) * cell;
      const config = { duration: Math.max(1, runCells) * STEP_MS, easing: Easing.linear };
      const done = () => {
        'worklet';
        scheduleOnRN(onRunEnd, id);
      };
      // A run is along one axis: animate that axis (with the end callback) and
      // place the other directly, so runEnd fires exactly once.
      if (fromY === toY) {
        ty.set(toY);
        tx.set(fromX);
        tx.set(withTiming(toX, config, done));
      } else {
        tx.set(toX);
        ty.set(fromY);
        ty.set(withTiming(toY, config, done));
      }
      // The chew: one finite sequence with a head dip per bite, all ending by the
      // run end (src/play/chew.ts). No bites, or Reduce Motion: the head stays still.
      if (!reduced && runBites.length > 0) {
        const dips = chewPlan(runBites, runCells, STEP_MS).flatMap((d) => [
          withDelay(d.wait, withTiming(CHEW_DEPTH, { duration: d.down })),
          withTiming(0, { duration: d.up }),
        ]);
        chew.set(0);
        chew.set(withSequence(...dips));
      }
      return;
    }

    // No new run (idle, or the board was resized mid-run): snap to the committed
    // cell. Assigning cancels a running animation, whose callback still reports runEnd.
    // The head goes back to rest by plain assignment, never cancelAnimation
    // (Sheep.selection counts those calls).
    tx.set(toX);
    ty.set(toY);
    chew.set(0);
  }, [
    runId, runFrom, runCells, runBites, reduced, cell, cols, view.x, view.y, onRunEnd, tx, ty, chew,
  ]);

  const animated = useAnimatedStyle(() => ({
    transform: [{ translateX: tx.get() }, { translateY: ty.get() }],
  }));

  const chewed = useAnimatedStyle(() => ({ transform: [{ translateY: chew.get() * cell }] }));

  // The bob: a repeating withTiming on the UI thread, never JS timers. On every
  // bob-off (fail, clear, the selection moving to the other sheep) the repeat is
  // cancelled where it is and the sheep eases back to the ground, also on the UI
  // thread, instead of dropping in one frame (#15). A bob that starts again
  // mid-ease starts from the ground, as before. A sheep that never bobs runs a
  // 0-to-0 ease at mount: invisible, and simpler than tracking the previous value.
  const lift = useSharedValue(0);
  const bobbing = bob && !reduced;
  useEffect(() => {
    if (bobbing) {
      lift.set(0);
      lift.set(
        withRepeat(
          withTiming(-BOB_LIFT * cell, { duration: BOB_MS, easing: BOB_EASING }),
          -1,
          true,
        ),
      );
    } else {
      cancelAnimation(lift);
      lift.set(withTiming(0, { duration: BOB_SETTLE_MS, easing: BOB_EASING }));
    }
  }, [bobbing, cell, lift]);

  // The celebration hop: its own shared value, added to the bob's, so the bob
  // stopping on the clear (cancelAnimation(lift)) never cancels the hop. One
  // finite up-and-down after FINISH.hopDelayMs. At most hopLift (12%) of a cell:
  // the head's top sits at 20% of the cell, so a top-row sheep stays inside the
  // fence. Off: plain assignment cancels a running hop and lands the sheep at once.
  const hopV = useSharedValue(0);
  useEffect(() => {
    if (hop) {
      hopV.set(0);
      hopV.set(
        withDelay(
          FINISH.hopDelayMs,
          withSequence(withTiming(-FINISH.hopLift * cell, HOP_UP), withTiming(0, HOP_DOWN)),
        ),
      );
    } else {
      hopV.set(0);
    }
  }, [hop, cell, hopV]);
  const bobbed = useAnimatedStyle(() => ({ transform: [{ translateY: lift.get() + hopV.get() }] }));

  const { i, selectable, selected } = view;
  const onAction = useCallback(
    (e: AccessibilityActionEvent) => {
      if (e.nativeEvent.actionName === 'activate') onSelect?.(i);
    },
    [onSelect, i],
  );
  // Two-sheep fields only; a one-sheep field keeps exactly its earlier props.
  const choose = selectable
    ? {
        accessibilityRole: 'button' as const,
        accessibilityState: { selected },
        accessibilityHint: 'Tap to choose this sheep',
        accessibilityActions: ACTIVATE,
        onAccessibilityAction: onAction,
      }
    : null;

  // Ground ring: about 75% x 25% of the cell, its bottom at 92% of the cell, so the
  // fence's `overflow: hidden` never clips it, even on the bottom row.
  const ringW = cell * 0.75;
  const ringH = cell * 0.25;
  const ringStroke = Math.max(3, cell * 0.06);

  const body = Math.round(cell * 0.62);
  const head = Math.round(cell * 0.3);
  return (
    <Animated.View style={[styles.sheep, { width: cell, height: cell }, animated]}>
      {selectable && selected ? (
        <View
          testID={`${view.testID}-selected`}
          style={[
            styles.ring,
            {
              width: ringW,
              height: ringH,
              left: (cell - ringW) / 2,
              top: cell * 0.92 - ringH,
              borderRadius: ringH / 2,
              borderWidth: ringStroke,
            },
          ]}
        >
          <View style={[styles.ringEdge, { borderRadius: Math.max(0, ringH / 2 - ringStroke) }]} />
        </View>
      ) : null}
      <Animated.View
        testID={view.testID}
        accessible
        accessibilityLabel={view.label}
        {...choose}
        style={[styles.inner, bobbed]}
      >
        <View
          style={{ width: body, height: body * 0.85, borderRadius: body / 2, backgroundColor: skin.wool }}
        />
        <Animated.View
          style={[
            styles.head,
            {
              width: head,
              height: head * 1.15,
              borderRadius: head / 2,
              top: cell * 0.2,
              left: cell * 0.6,
              backgroundColor: skin.face,
            },
            chewed,
          ]}
        />
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  sheep: {
    position: 'absolute',
    left: 0,
    top: 0,
  },
  inner: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ring: { position: 'absolute', borderColor: palette.butter, pointerEvents: 'none' },
  ringEdge: {
    ...StyleSheet.absoluteFill,
    borderWidth: 1,
    borderColor: RING_EDGE,
  },
  head: { position: 'absolute' },
});

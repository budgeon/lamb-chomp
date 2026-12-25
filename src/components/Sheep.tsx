import { useCallback, useEffect, useMemo, useRef } from 'react';
import type { AccessibilityActionEvent } from 'react-native';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  ReduceMotion,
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
import { MUNCH, chewPlan, dipAt, munchPlan, nodDegrees } from '../play/chew';
import { FINISH } from '../play/finish';
import { NUDGE, leanOf } from '../play/nudge';
import { STEP_MS } from '../play/session';
import type { Blocked, Munch, Run } from '../play/session';
import { HEAD_CENTRE, SHEEP_SIZES } from '../play/sheepArt';
import type { SheepPose } from '../play/sheepPose';
import type { SheepLook } from '../theme/cosmetics';
import { RING_IMAGE, SHADOW_IMAGES, SHEEP_IMAGES } from '../theme/sheepImages';
import { SheepPicture } from './SheepPicture';

interface Props {
  view: SheepView;
  /**
   * The equipped fleece. Render-only, like `size` and `side`: deliberately in no
   * effect's dependency list, so changing them mid-run never restarts or ends the run.
   */
  skin: SheepLook;
  /** How round the sheep is: which of the three drawn sizes shows. */
  size: SheepPose['size'];
  /** Which way it faces. The pictures face left; right is the same picture mirrored. */
  side: SheepPose['side'];
  /** Cell side in points. */
  cell: number;
  /** Board width in cells (to turn `run.from` into a column and row). */
  cols: number;
  /** The active run if it belongs to this sheep, otherwise null. */
  run: Run | null;
  onRunEnd: (runId: number) => void;
  /** Set while this sheep's last run ate and nothing has moved since: it munches once per id. */
  munch?: Munch | null;
  /**
   * The last blocked swipe, of any sheep, until the next move, undo or restart. This
   * sheep nudges once per id of its own; another sheep's id ends its nudge.
   */
  blocked?: Blocked | null;
  /** Whether any sheep is running. A new run cuts the munches and the nudge short. */
  busy?: boolean;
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
const ACTIVATE = [{ name: 'activate' }] as const;
const NO_BITES: readonly number[] = [];
const NUDGE_OUT = { duration: NUDGE.upMs, easing: Easing.out(Easing.quad) };
const NUDGE_BACK = { duration: NUDGE.backMs, easing: Easing.out(Easing.quad) };
const HOP_UP = { duration: FINISH.hopUpMs, easing: Easing.out(Easing.quad) };
const HOP_DOWN = { duration: FINISH.hopDownMs, easing: Easing.in(Easing.quad) };

/**
 * A sheep on the board. The committed position comes from the view model; while a
 * run plays, the on-screen position is a Reanimated shared value animated with
 * `withTiming` on the UI thread (no per-frame React state). When the animation
 * ends, finished or interrupted, it hops to JS once with `runEnd(run.id)`.
 *
 * Structure: an outer view carries the run translation and holds, back to front, the
 * shadow, the selection ring (two-sheep fields only) and the accessible sheep
 * (`sheep-N`), which bobs, hops and nudges. The shadow and ring travel with the run but stay
 * on the ground. The ring is a sibling, not a child, because iOS hides the children
 * of an accessible view from the accessibility tree that Maestro reads.
 *
 * All three sizes stay mounted and only their opacity changes, in one commit, so
 * body, head and shadow always change together and no frame waits for a picture to
 * decode. Nothing is ever scaled except to mirror it.
 *
 * The head is its own layer: it dips for each bite during a run and munches with its
 * eyes closed after a run that ate. Nothing waits for either, and neither calls back
 * to JS.
 */
export function Sheep({
  view,
  skin,
  size,
  side,
  cell,
  cols,
  run,
  onRunEnd,
  munch = null,
  blocked = null,
  busy = false,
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
  // a relaunch. Turns off the bob, the dips, the munches and the nudge.
  const reduced = useReducedMotion();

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
      return;
    }

    // No new run (idle, or the board was resized mid-run): snap to the committed
    // cell. Assigning cancels a running animation, whose callback still reports runEnd.
    tx.set(toX);
    ty.set(toY);
  }, [runId, runFrom, runCells, cell, cols, view.x, view.y, onRunEnd, tx, ty]);

  const animated = useAnimatedStyle(() => ({
    transform: [{ translateX: tx.get() }, { translateY: ty.get() }],
  }));

  // The munches: how far down the head is, as a share of the cell, and whether the
  // eyes are closed (1) or open (0). The munch already set when the sheep mounts
  // counts as played, so a remounted board does not replay it.
  const munchV = useSharedValue(0);
  const shut = useSharedValue(0);
  const munchId = munch ? munch.id : null;
  const munchBites = munch ? munch.bites : 0;
  const startedMunch = useRef<number | null>(munchId);
  useEffect(() => {
    if (munchId !== null && munchId !== startedMunch.current) {
      startedMunch.current = munchId;
      if (reduced) return;
      const steps = munchPlan(munchBites);
      // Reanimated calls this when the last step ends and also when any later
      // assignment to `munchV` cancels the sequence (also on unmount), so the eyes
      // are never left closed.
      const open = () => {
        'worklet';
        shut.set(0);
      };
      munchV.set(
        withSequence(
          ...steps.map(({ to, ms }, k) =>
            withTiming(to, { duration: ms }, k === steps.length - 1 ? open : undefined),
          ),
        ),
      );
      // After the sequence starts: replacing an older one opens the eyes first.
      shut.set(1);
      return;
    }
    // Everything below cancels a running munch by plain assignment, never
    // cancelAnimation (Sheep.selection counts those calls).
    if (busy) {
      // A new run, of either sheep: at rest before its first dip (42 ms at the earliest).
      munchV.set(withTiming(0, { duration: MUNCH.cutMs }));
    } else {
      // Undo, restart or a resize (`cell`): at rest at once.
      munchV.set(0);
    }
  }, [munchId, munchBites, busy, reduced, cell, munchV, shut]);

  // The dips have no animation of their own: they follow from how far the sheep has
  // run, so they cannot drift from it, and with no run there are none. This hook must
  // stay below the run effect. When the run changes, Reanimated then stops the old
  // style, the effect moves `tx`/`ty` to the new start, and only after that does the
  // new style start, so it never sees the new run with the old position.
  const dips = useMemo(
    () => chewPlan(reduced ? NO_BITES : runBites, runCells, STEP_MS),
    [reduced, runBites, runCells],
  );
  const startX = (runFrom % cols) * cell;
  const startY = Math.floor(runFrom / cols) * cell;
  const chewed = useAnimatedStyle(() => {
    const cells = (Math.abs(tx.get() - startX) + Math.abs(ty.get() - startY)) / cell;
    const down = munchV.get();
    return {
      transform: [
        { translateY: (dipAt(dips, cells * STEP_MS) + down) * cell },
        { rotate: `${nodDegrees(down)}deg` },
      ],
    };
  });
  const eyesOpen = useAnimatedStyle(() => ({ opacity: 1 - shut.get() }));
  const eyesShut = useAnimatedStyle(() => ({ opacity: shut.get() }));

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
  // the drawing's top sits at 4.8% to 8.8% of the cell for a full sheep, so in the
  // top row the wool may cover part of the fence's rail, never more. Off: plain
  // assignment cancels a running hop and lands the sheep at once.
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

  // The nudge at an obstacle: two more values of their own, added to the bob and the
  // hop. A repeat starts from wherever the sheep is, so it never jumps. Every ending
  // is a plain assignment, never cancelAnimation. Under Reduce Motion nothing moves
  // and the eyes close instead; otherwise the eyes belong to the munch. The mark
  // already set when the sheep mounts counts as played, as with the munch.
  const nudgeX = useSharedValue(0);
  const nudgeY = useSharedValue(0);
  const blockedId = blocked ? blocked.id : null;
  const blockedDir = blocked && blocked.sheep === view.i ? blocked.dir : null;
  const startedNudge = useRef<number | null>(blockedId);
  useEffect(() => {
    const fresh = blockedId !== null && blockedId !== startedNudge.current;
    if (fresh) startedNudge.current = blockedId;
    if (fresh && blockedDir !== null) {
      if (reduced) {
        shut.set(1);
        // ReduceMotion.Never: this is a wait, which Reanimated would otherwise skip.
        const open = withTiming(0, { duration: 0, reduceMotion: ReduceMotion.Never });
        shut.set(withDelay(NUDGE.shutMs, open, ReduceMotion.Never));
        return;
      }
      const lean = leanOf(blockedDir);
      nudgeX.set(withSequence(withTiming(lean.x * cell, NUDGE_OUT), withTiming(0, NUDGE_BACK)));
      nudgeY.set(withSequence(withTiming(lean.y * cell, NUDGE_OUT), withTiming(0, NUDGE_BACK)));
      return;
    }
    if (reduced) shut.set(0);
    if (fresh || (blockedId === null && busy)) {
      // The other sheep was blocked, or a new run: at rest before its first dip.
      nudgeX.set(withTiming(0, { duration: NUDGE.restMs }));
      nudgeY.set(withTiming(0, { duration: NUDGE.restMs }));
    } else {
      // Undo, restart or a resize (`cell`): at rest at once.
      nudgeX.set(0);
      nudgeY.set(0);
    }
  }, [blockedId, blockedDir, busy, reduced, cell, nudgeX, nudgeY, shut]);
  const bobbed = useAnimatedStyle(() => ({
    transform: [{ translateX: nudgeX.get() }, { translateY: lift.get() + hopV.get() + nudgeY.get() }],
  }));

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

  // The canvas has equal side margins, so this turns about the middle of the cell.
  const facing = { transform: [{ scaleX: side === 'right' ? -1 : 1 }] };
  const images = SHEEP_IMAGES[skin.id];
  // The nod turns about the head's centre. The head layer is exactly the cell (its
  // pictures reach outside it), so shares of the cell need no canvas margins.
  const [headX, headY] = HEAD_CENTRE[size];
  const neck = { transformOrigin: [(headX / 100) * cell, (headY / 100) * cell, 0] };
  return (
    <Animated.View style={[styles.sheep, { width: cell, height: cell }, animated]}>
      <View style={[styles.fill, facing]}>
        {SHEEP_SIZES.map((s) => (
          <SheepPicture key={s} source={SHADOW_IMAGES[s]} cell={cell} visible={s === size} />
        ))}
      </View>
      {selectable && selected ? (
        <View testID={`${view.testID}-selected`} style={styles.ring}>
          <SheepPicture source={RING_IMAGE} cell={cell} />
        </View>
      ) : null}
      <Animated.View
        testID={view.testID}
        accessible
        accessibilityLabel={view.label}
        {...choose}
        style={[styles.fill, bobbed]}
      >
        <View style={[styles.fill, facing]}>
          {SHEEP_SIZES.map((s) => (
            <SheepPicture key={s} source={images[s].body} cell={cell} visible={s === size} />
          ))}
          <Animated.View style={[styles.fill, neck, chewed]}>
            <Animated.View style={[styles.fill, eyesOpen]}>
              {SHEEP_SIZES.map((s) => (
                <SheepPicture key={s} source={images[s].head} cell={cell} visible={s === size} />
              ))}
            </Animated.View>
            {/* Eyes closed: hidden until the munches show it. */}
            <Animated.View style={[styles.fill, styles.hidden, eyesShut]}>
              {SHEEP_SIZES.map((s) => (
                <SheepPicture key={s} source={images[s].munch} cell={cell} visible={s === size} />
              ))}
            </Animated.View>
          </Animated.View>
        </View>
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
  fill: { ...StyleSheet.absoluteFill },
  ring: { ...StyleSheet.absoluteFill, pointerEvents: 'none' },
  hidden: { opacity: 0 },
});

import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import type { SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import type { BoardView } from '../play/boardView';
import {
  CLIPPINGS,
  CLIPPING_BOX,
  CLOCKS,
  SHRINK_ORIGIN,
  advancePops,
  clippingAt,
  clockBase,
  endPops,
  shrinkAt,
  startPops,
} from '../play/pop';
import type { LiveRun, Pops, TileLayer } from '../play/pop';
import type { Run } from '../play/session';
import type { PaddockLook } from '../theme/cosmetics';
import { palette } from '../theme/palette';

/**
 * The tile pop: all of its Reanimated code, so that `Cell` and `Board` have none of
 * their own (suites without Reanimated use the stand-in in `__mocks__/TilePops.tsx`).
 * What pops when is decided in `play/pop.ts`.
 *
 * One clock per run drives everything on the UI thread: a single `withTiming` that
 * every layer and clipping of that run reads. It reports to JS once, at its end.
 */

/** The run clocks, one per slot (`CLOCKS`). The array never changes. */
export type Clocks = readonly SharedValue<number>[];

interface BoardPops {
  tiles: Pops['tiles'];
  live: Pops['live'];
  clocks: Clocks;
}

/**
 * The pops of one board. The state moves on during render, so the commit that shows
 * a swipe's result already has the old pictures on top. Under Reduce Motion there are
 * no pops and no clock runs. Reanimated reads that setting once, at launch.
 */
export function useTilePops(board: BoardView, run: Run | null, cell: number, paddock: string): BoardPops {
  const enabled = !useReducedMotion();
  const input = { board, run, cell, paddock, enabled };
  const [kept, setPops] = useState(() => startPops(input));
  const pops = advancePops(kept, input);
  if (pops !== kept) setPops(pops);
  const { tiles, live } = pops;

  // CLOCKS of them.
  const a = useSharedValue(0);
  const b = useSharedValue(0);
  const c = useSharedValue(0);
  const d = useSharedValue(0);
  const e = useSharedValue(0);
  const f = useSharedValue(0);
  const clocks = useMemo(() => [a, b, c, d, e, f], [a, b, c, d, e, f]);

  const shown = useRef(board);
  useEffect(() => {
    shown.current = board;
  });
  const onDone = useCallback((runId: number) => {
    const now = shown.current;
    setPops((p) => endPops(p, runId, now));
  }, []);

  // Runs in the same commit as the sheep's run effect, so both animations reach the
  // UI thread together and count from the same frame. `live` can shrink back to an
  // older run, whose clock must not start again; run ids only grow.
  const started = useRef(-1);
  const newest = live.at(-1);
  useEffect(() => {
    if (!newest || newest.id <= started.current) return;
    const { id, end } = newest;
    started.current = id;
    const clock = clocks[id % CLOCKS];
    const base = clockBase(id);
    clock.set(base);
    clock.set(
      withTiming(base + end, { duration: end, easing: Easing.linear }, (finished) => {
        'worklet';
        if (finished) scheduleOnRN(onDone, id);
      }),
    );
  }, [newest, clocks, onDone]);

  return { tiles, live, clocks };
}

interface LayerProps {
  layer: TileLayer;
  clocks: Clocks;
  /** Cell size in points. */
  size: number;
  children: ReactNode;
}

/**
 * One layer of a cell: exactly the cell, around its pictures. With no cues it is still
 * and whole. It takes only the clocks its cues use, so a still layer's style does not
 * run on every frame of every run.
 */
export function TileLayerView({ layer, clocks, size, children }: LayerProps) {
  const inAt = layer.in?.at ?? 0;
  const outAt = layer.out?.at ?? 0;
  const cutAt = layer.cut?.at ?? 0;
  const inClock = layer.in && clocks[layer.in.slot];
  const outClock = layer.out && clocks[layer.out.slot];
  const cutClock = layer.cut && clocks[layer.cut.slot];
  const style = useAnimatedStyle(() => {
    const unseen =
      (inClock !== undefined && inClock.get() < inAt) || (cutClock !== undefined && cutClock.get() >= cutAt);
    // Before 0 the picture is whole.
    const { opacity, sx, sy } = shrinkAt(outClock === undefined ? -1 : outClock.get() - outAt);
    return { opacity: unseen ? 0 : opacity, transform: [{ scaleX: sx }, { scaleY: sy }] };
  });
  const roots = { transformOrigin: [SHRINK_ORIGIN.x * size, SHRINK_ORIGIN.y * size, 0] };
  return <Animated.View style={[styles.layer, roots, style]}>{children}</Animated.View>;
}

interface ClippingProps {
  /** Which of `CLIPPINGS`. */
  i: number;
  /** The cell's column and row. */
  x: number;
  y: number;
  cell: number;
  color: string;
  clock: SharedValue<number>;
  /** The bite moment on `clock`. */
  at: number;
}

function Clipping({ i, x, y, cell, color, clock, at }: ClippingProps) {
  const style = useAnimatedStyle(() => {
    const fly = clippingAt(i, clock.get() - at);
    return {
      opacity: fly.opacity,
      transform: [{ translateX: fly.x * cell }, { translateY: fly.y * cell }, { rotateZ: `${fly.turn}deg` }],
    };
  });
  const box = {
    left: (x + CLIPPINGS[i].left) * cell,
    top: (y + CLIPPING_BOX.top) * cell,
    width: CLIPPING_BOX.width * cell,
    height: CLIPPING_BOX.height * cell,
    borderWidth: CLIPPING_BOX.outline * cell,
    borderTopLeftRadius: CLIPPING_BOX.radius * cell,
    borderBottomRightRadius: CLIPPING_BOX.radius * cell,
    backgroundColor: color,
  };
  return <Animated.View style={[styles.clipping, box, style]} />;
}

interface ClippingsProps {
  live: readonly LiveRun[];
  clocks: Clocks;
  cell: number;
  /** Board width in cells. */
  cols: number;
  paddock: PaddockLook;
}

/**
 * The cut blades that hop out of each bite: one layer over the whole grid, which `Board`
 * puts after the last tile and before the first sheep. It is there only while a run's
 * pops play. Never takes a touch.
 */
export const Clippings = memo(function Clippings({ live, clocks, cell, cols, paddock }: ClippingsProps) {
  if (live.length === 0) return null;
  return (
    <View style={styles.clippings}>
      {live.flatMap(({ id, bites }) =>
        bites.flatMap(({ p, tall, at }) =>
          CLIPPINGS.map((c, i) => (
            <Clipping
              key={`${id}-${p}-${i}`}
              i={i}
              x={p % cols}
              y={Math.floor(p / cols)}
              cell={cell}
              color={tall && c.tall ? paddock.tall : paddock.grass}
              clock={clocks[at.slot]}
              at={at.at}
            />
          )),
        ),
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  layer: { ...StyleSheet.absoluteFill },
  clippings: { ...StyleSheet.absoluteFill, pointerEvents: 'none' },
  clipping: { position: 'absolute', borderColor: palette.pageInk },
});

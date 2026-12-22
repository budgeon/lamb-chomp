import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import type { BoardView } from '../play/boardView';
import { FENCE } from '../play/layout';
import type { Munch, Run } from '../play/session';
import type { SheepPose } from '../play/sheepPose';
import { STARTER_LOOK } from '../theme/cosmetics';
import type { Look } from '../theme/cosmetics';
import { Cell } from './Cell';
import { Sheep } from './Sheep';

interface Props {
  board: BoardView;
  cell: number;
  run: Run | null;
  onRunEnd: (runId: number) => void;
  /** The session's munch mark: the sheep that just ate munches. Default: none. */
  munch?: Munch | null;
  /** VoiceOver `activate` on a two-sheep field's sheep: choose that sheep. */
  onSelect?: (i: number) => void;
  /** False once the field is failed or cleared: the selected sheep stops bobbing (A5). */
  playable?: boolean;
  /** Size and side of each sheep, in scan order. Default: thin and facing left. */
  poses?: readonly SheepPose[];
  /** Equipped sheep, fence and paddock looks. Default: the starters. */
  look?: Look;
  /** Default `board`; the shop preview gives its own. */
  testID?: string;
  /** The cleared-field celebration: every sheep hops once (never set under Reduce Motion). */
  celebrate?: boolean;
  /** Drawn over the tiles and sheep, clipped to the fence's rounded inside corners. */
  overlay?: ReactNode;
}

/** The fence's outer corner radius, and the radius inside its rail. */
const FENCE_RADIUS = 14;
const INNER_RADIUS = FENCE_RADIUS - FENCE;
/** How every sheep starts a field. */
const START_POSE: SheepPose = { size: 'thin', side: 'left' };

/**
 * The fenced grid. Tiles render from the committed state, row by row from the top,
 * so tall grass overlaps the cell above it; sheep are positioned absolutely over
 * every tile. The fence does not clip: seed heads in the top row cross its rail.
 * Not an accessibility element itself, so every cell and sheep stays visible to
 * Maestro.
 */
export function Board({
  board,
  cell,
  run,
  onRunEnd,
  munch = null,
  onSelect,
  playable = true,
  poses,
  look = STARTER_LOOK,
  testID = 'board',
  celebrate = false,
  overlay = null,
}: Props) {
  const innerW = board.width * cell;
  const innerH = board.height * cell;
  return (
    <View
      testID={testID}
      style={[
        styles.fence,
        {
          width: innerW + 2 * FENCE,
          borderColor: look.fence.fence,
          // The rail's own colour, so nothing paler shows in its rounded corners' edge pixels.
          backgroundColor: look.fence.fence,
        },
      ]}
    >
      <View
        style={[styles.grid, { width: innerW, height: innerH, backgroundColor: look.paddock.paper }]}
      >
        {board.cells.map((c) => (
          <Cell
            key={c.p}
            kind={c.kind}
            x={c.x}
            y={c.y}
            paddock={look.paddock}
            size={cell}
            testID={c.testID}
            label={c.label}
          />
        ))}
        {board.sheep.map((s) => {
          const { size, side } = poses?.[s.i] ?? START_POSE;
          return (
            <Sheep
              key={s.i}
              view={s}
              skin={look.sheep}
              size={size}
              side={side}
              cell={cell}
              cols={board.width}
              run={run && run.sheep === s.i ? run : null}
              onRunEnd={onRunEnd}
              munch={munch && munch.sheep === s.i ? munch : null}
              busy={run !== null}
              bob={s.selected && playable}
              onSelect={onSelect}
              hop={celebrate}
            />
          );
        })}
        {overlay ? <View style={styles.overlay}>{overlay}</View> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fence: {
    borderWidth: FENCE,
    borderRadius: FENCE_RADIUS,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    borderRadius: INNER_RADIUS,
  },
  overlay: {
    ...StyleSheet.absoluteFill,
    borderRadius: INNER_RADIUS,
    overflow: 'hidden',
    pointerEvents: 'none',
  },
});
